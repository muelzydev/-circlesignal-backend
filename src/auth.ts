import { randomBytes, timingSafeEqual } from 'node:crypto'
import { SignJWT, jwtVerify } from 'jose'
import bs58 from 'bs58'
import nacl from 'tweetnacl'
import { address } from '@solana/kit'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { AppConfig } from './config.js'
import type { Db } from './db.js'
import { authChallengeSchema, authVerifySchema, validationMessage } from './validation.js'

export type Principal = { userId: string; walletAddress: string; jti: string }
const walletPattern = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
export function verifyWalletMessage(wallet: string, message: string, signature: string): boolean {
  try { address(wallet); const key=bs58.decode(wallet), sig=bs58.decode(signature); return key.length===32 && sig.length===64 && nacl.sign.detached.verify(new TextEncoder().encode(message),sig,key) } catch { return false }
}
export function makeChallenge(wallet: string, origin: string, nonce: string, issued: Date, expires: Date): string {
  const host = new URL(origin).host
  return `${host} wants you to sign in to CircleSignal with your Solana wallet:\n${wallet}\n\nSign in to CircleSignal. This signature does not authorize a token transfer.\n\nURI: ${origin}\nVersion: 1\nChain ID: solana:devnet\nNonce: ${nonce}\nIssued At: ${issued.toISOString()}\nExpiration Time: ${expires.toISOString()}`
}
export function registerAuth(app: import('fastify').FastifyInstance, db: Db, config: AppConfig) {
  const key = new TextEncoder().encode(config.authSecret)
  app.post('/api/v1/auth/challenge', async (req, reply) => {
    const body = req.body as { walletAddress?: unknown }
    const wallet = typeof body?.walletAddress === 'string' ? body.walletAddress : ''
    if (!walletPattern.test(wallet)) return reply.code(400).send({ error: { code:'INVALID_WALLET', message:'Provide a valid Solana wallet address.' } })
    const origin = req.headers.origin
    if (!origin || !config.appOrigins.includes(origin)) return reply.code(403).send({ error:{code:'ORIGIN_NOT_ALLOWED',message:'This app origin is not allowed.'} })
    const now = new Date(), expires = new Date(now.getTime()+config.CHALLENGE_TTL_SECONDS*1000), nonce=randomBytes(24).toString('base64url')
    const message = makeChallenge(wallet,origin,nonce,now,expires)
    await db.pool.query('INSERT INTO auth_challenges(nonce,wallet_address,domain,message,expires_at) VALUES($1,$2,$3,$4,$5)',[nonce,wallet,new URL(origin).host,message,expires])
    return reply.code(201).send({ challenge:{walletAddress:wallet,domain:new URL(origin).host,nonce,message,issuedAt:now.toISOString(),expiresAt:expires.toISOString()} })
  })
  app.post('/api/v1/auth/verify', async (req, reply) => {
    const body=req.body as { walletAddress?: unknown; nonce?: unknown; signature?: unknown }
    if (typeof body?.walletAddress!=='string'||typeof body.nonce!=='string'||typeof body.signature!=='string') return reply.code(400).send({error:{code:'INVALID_REQUEST',message:'Wallet, challenge nonce and signature are required.'}})
    const candidate = await db.pool.query('SELECT message FROM auth_challenges WHERE nonce=$1 AND wallet_address=$2 AND consumed_at IS NULL AND expires_at>now()',[body.nonce,body.walletAddress])
    const challenge=candidate.rows[0] as {message:string}|undefined
    if (!challenge || !verifyWalletMessage(body.walletAddress,challenge.message,body.signature)) return reply.code(401).send({error:{code:'INVALID_SIGNATURE',message:'The wallet signature is invalid, expired or already used.'}})
    // Verify before consuming so an invalid signature cannot burn a challenge.
    // The conditional UPDATE still allows only one concurrent valid claimant.
    const claim=await db.pool.query('UPDATE auth_challenges SET consumed_at=now() WHERE nonce=$1 AND wallet_address=$2 AND consumed_at IS NULL AND expires_at>now() RETURNING nonce',[body.nonce,body.walletAddress])
    if (!claim.rowCount) return reply.code(401).send({error:{code:'INVALID_SIGNATURE',message:'The wallet signature is invalid, expired or already used.'}})
    const profile=await db.pool.query(`INSERT INTO profiles(wallet_address) VALUES($1) ON CONFLICT(wallet_address) DO UPDATE SET wallet_address=EXCLUDED.wallet_address RETURNING id,wallet_address,display_name,avatar_url,created_at`,[body.walletAddress])
    const p=profile.rows[0] as {id:string;wallet_address:string}
    const token=await new SignJWT({walletAddress:p.wallet_address}).setProtectedHeader({alg:'HS256'}).setSubject(p.id).setJti(randomBytes(18).toString('base64url')).setIssuedAt().setExpirationTime(`${config.AUTH_TOKEN_TTL_SECONDS}s`).sign(key)
    return {token,tokenType:'Bearer',expiresIn:config.AUTH_TOKEN_TTL_SECONDS,member:{id:p.id,walletAddress:p.wallet_address}}
  })
  app.post('/api/v1/auth/logout',{preHandler:authenticate(db,key)},async (req,reply)=>{
    const principal=(req as FastifyRequest & {principal:Principal}).principal
    await db.pool.query('INSERT INTO revoked_sessions(jti,expires_at) VALUES($1,to_timestamp($2)) ON CONFLICT DO NOTHING',[principal.jti,Number((req as FastifyRequest & {jwtExp:number}).jwtExp)])
    return reply.code(204).send()
  })
  app.get('/api/v1/me',{preHandler:authenticate(db,key)},async req=>{
    const principal=(req as FastifyRequest & {principal:Principal}).principal
    const r=await db.withUser(principal.userId,c=>c.query('SELECT id,wallet_address,display_name,avatar_url,created_at FROM profiles WHERE id=$1',[principal.userId]))
    return {member:r.rows[0]}
  })
  app.decorate('authenticate', authenticate(db,key))
  return authenticate(db,key)
}
export function authenticate(db:Db,key:Uint8Array) {
  return async (req:FastifyRequest,reply:FastifyReply) => {
    const raw=req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
    if (!raw) return reply.code(401).send({error:{code:'AUTH_REQUIRED',message:'Sign in with your Solana wallet to continue.'}})
    try {
      const {payload}=await jwtVerify(raw,key)
      if (!payload.sub||!payload.jti||!payload.exp||!payload.walletAddress) throw new Error('bad claims')
      const revoked=await db.pool.query('SELECT 1 FROM revoked_sessions WHERE jti=$1 AND expires_at>now()',[payload.jti])
      if (revoked.rowCount) throw new Error('revoked')
      const profile=await db.pool.query('SELECT id,wallet_address FROM profiles WHERE id=$1',[payload.sub])
      const row=profile.rows[0] as {id:string;wallet_address:string}|undefined
      if (!row || !timingSafeEqual(Buffer.from(row.wallet_address),Buffer.from(String(payload.walletAddress)))) throw new Error('profile mismatch')
      ;(req as FastifyRequest & {principal:Principal;jwtExp:number}).principal={userId:row.id,walletAddress:row.wallet_address,jti:payload.jti}
      ;(req as FastifyRequest & {jwtExp:number}).jwtExp=payload.exp
    } catch { return reply.code(401).send({error:{code:'INVALID_SESSION',message:'Your session is invalid or expired. Sign in again.'}}) }
  }
}
