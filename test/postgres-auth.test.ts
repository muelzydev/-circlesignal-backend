import 'dotenv/config'
import Fastify from 'fastify'
import pg from 'pg'
import bs58 from 'bs58'
import nacl from 'tweetnacl'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadConfig } from '../src/config.js'
import { registerAuth } from '../src/auth.js'
import type { Db } from '../src/db.js'
import { safePgOptions, validateTestDatabase } from '../scripts/test-db-guard.mjs'

const url=process.env.TEST_DATABASE_URL
const target=url?validateTestDatabase(process.env):null
const pool=target?new pg.Pool(safePgOptions(target,process.env)):null
const db:Db|null=pool?{pool,async withUser<T>(userId:string,fn:(client:import('pg').PoolClient)=>Promise<T>){const client=await pool.connect();try{await client.query('BEGIN');await client.query("SELECT set_config('app.user_id',$1,true)",[userId]);const value=await fn(client);await client.query('COMMIT');return value}catch(error){await client.query('ROLLBACK');throw error}finally{client.release()}},async close(){await pool.end()}}:null
const enabled=Boolean(url)
const origin='http://localhost:3000'
const keypairs:nacl.SignKeyPair[]=[]
const nonces:string[]=[]
let app:ReturnType<typeof Fastify>|null=null

function keypair(){const pair=nacl.sign.keyPair();keypairs.push(pair);return pair}
function wallet(pair:nacl.SignKeyPair){return bs58.encode(pair.publicKey)}
function signature(pair:nacl.SignKeyPair,message:string){return bs58.encode(nacl.sign.detached(new TextEncoder().encode(message),pair.secretKey))}
async function challenge(address:string){const response=await app!.inject({method:'POST',url:'/api/v1/auth/challenge',headers:{origin},payload:{walletAddress:address}});expect(response.statusCode).toBe(201);const value=JSON.parse(response.body).challenge as {nonce:string;message:string};nonces.push(value.nonce);return value}

describe.skipIf(!enabled)('PostgreSQL wallet challenge authentication',()=>{
 beforeAll(async()=>{
  if(!pool||!db||!target)throw new Error('test database unavailable')
  const versions=await pool.query<{version:string}>('SELECT version FROM schema_migrations ORDER BY version')
  for(const required of ['001_initial.sql','002_loan_request_expiration.sql'])if(!versions.rows.some(row=>row.version===required))throw new Error(`Required migration ${required} has not been applied.`)
  const config=loadConfig({NODE_ENV:'test',APP_ORIGINS:origin,AUTH_JWT_SECRET:'test-only-wallet-auth-secret-'.padEnd(64,'x')})
  app=Fastify()
  registerAuth(app,db,config)
  await app.ready()
 })
 afterAll(async()=>{
  if(pool){if(nonces.length)await pool.query('DELETE FROM auth_challenges WHERE nonce=ANY($1::text[])',[nonces]);for(const pair of keypairs)await pool.query('DELETE FROM profiles WHERE wallet_address=$1',[wallet(pair)]);await pool.end()}
  if(app)await app.close()
 })
 it('authenticates a valid locally signed wallet challenge against PostgreSQL',async()=>{
  const pair=keypair(),address=wallet(pair),issued=await challenge(address)
  const response=await app!.inject({method:'POST',url:'/api/v1/auth/verify',payload:{walletAddress:address,nonce:issued.nonce,signature:signature(pair,issued.message)}})
  expect(response.statusCode).toBe(200)
  const body=JSON.parse(response.body) as {token:string;member:{walletAddress:string}}
  expect(body.member.walletAddress).toBe(address);expect(body.token).toBeTruthy()
  const persisted=await pool!.query('SELECT count(*)::int count FROM profiles WHERE wallet_address=$1',[address]);expect((persisted.rows[0] as {count:number}).count).toBe(1)
  const me=await app!.inject({method:'GET',url:'/api/v1/me',headers:{authorization:`Bearer ${body.token}`}});expect(me.statusCode).toBe(200)
 })
 it('rejects an invalid signature without consuming the challenge, then accepts the valid signature',async()=>{
  const pair=keypair(),address=wallet(pair),issued=await challenge(address)
  const invalid=await app!.inject({method:'POST',url:'/api/v1/auth/verify',payload:{walletAddress:address,nonce:issued.nonce,signature:signature(pair,issued.message+'tampered')}})
  expect(invalid.statusCode).toBe(401)
  const state=await pool!.query('SELECT consumed_at FROM auth_challenges WHERE nonce=$1',[issued.nonce]);expect((state.rows[0] as {consumed_at:Date|null}).consumed_at).toBeNull()
  const valid=await app!.inject({method:'POST',url:'/api/v1/auth/verify',payload:{walletAddress:address,nonce:issued.nonce,signature:signature(pair,issued.message)}});expect(valid.statusCode).toBe(200)
 })
 it('rejects a signature produced by a different wallet',async()=>{
  const intended=keypair(),other=keypair(),issued=await challenge(wallet(intended))
  const response=await app!.inject({method:'POST',url:'/api/v1/auth/verify',payload:{walletAddress:wallet(intended),nonce:issued.nonce,signature:signature(other,issued.message)}})
  expect(response.statusCode).toBe(401)
  const profiles=await pool!.query('SELECT count(*)::int count FROM profiles WHERE wallet_address=ANY($1::text[])',[[wallet(intended),wallet(other)]]);expect((profiles.rows[0] as {count:number}).count).toBe(0)
 })
 it('rejects an expired challenge',async()=>{
  const pair=keypair(),address=wallet(pair),issued=await challenge(address)
  await pool!.query("UPDATE auth_challenges SET expires_at=now()-interval '1 second' WHERE nonce=$1",[issued.nonce])
  const response=await app!.inject({method:'POST',url:'/api/v1/auth/verify',payload:{walletAddress:address,nonce:issued.nonce,signature:signature(pair,issued.message)}})
  expect(response.statusCode).toBe(401)
 })
 it('rejects challenge replay after one successful verification',async()=>{
  const pair=keypair(),address=wallet(pair),issued=await challenge(address),payload={walletAddress:address,nonce:issued.nonce,signature:signature(pair,issued.message)}
  const first=await app!.inject({method:'POST',url:'/api/v1/auth/verify',payload}),replay=await app!.inject({method:'POST',url:'/api/v1/auth/verify',payload})
  expect(first.statusCode).toBe(200);expect(replay.statusCode).toBe(401)
  const state=await pool!.query('SELECT consumed_at FROM auth_challenges WHERE nonce=$1',[issued.nonce]);expect((state.rows[0] as {consumed_at:Date|null}).consumed_at).not.toBeNull()
 })
 it('rejects invalid challenge and verification request bodies',async()=>{
  const badWallet=await app!.inject({method:'POST',url:'/api/v1/auth/challenge',headers:{origin},payload:{walletAddress:'not-a-wallet'}})
  const missingOrigin=await app!.inject({method:'POST',url:'/api/v1/auth/challenge',payload:{walletAddress:wallet(keypair())}})
  const missingSignature=await app!.inject({method:'POST',url:'/api/v1/auth/verify',payload:{walletAddress:wallet(keypair()),nonce:'missing-nonce'}})
  expect(badWallet.statusCode).toBe(400);expect(missingOrigin.statusCode).toBe(403);expect(missingSignature.statusCode).toBe(400)
 })
})
