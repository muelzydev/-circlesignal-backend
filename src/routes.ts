import { createHash, randomBytes } from 'node:crypto'
import bs58 from 'bs58'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { PoolClient } from 'pg'
import type { AppConfig } from './config.js'
import type { Db } from './db.js'
import type { Principal } from './auth.js'
import { offerRule } from './rules.js'
import { requestAcceptsOffers, requestExpired } from './loan-lifecycle.js'
import { fetchCoinMarketContext, MarketProviderError, type CoinMarketContext } from './market-context.js'
import { routeBodySchemas, validationMessage } from './validation.js'

type Authed = FastifyRequest & { principal: Principal }
const principal=(r:FastifyRequest)=> (r as Authed).principal
const err=(code:string,message:string)=>({error:{code,message}})
const inviteHash=(code:string)=>createHash('sha256').update(code).digest('hex')
const uuid=(v:unknown)=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)
const rawAmount=(v:unknown)=>typeof v==='string'&&/^[1-9]\d{0,19}$/.test(v)

async function isMember(client:PoolClient,circleId:string,userId:string) {
  const r=await client.query("SELECT 1 FROM circle_members WHERE circle_id=$1 AND user_id=$2 AND membership_status='ACTIVE'",[circleId,userId]); return Boolean(r.rowCount)
}
async function requestCircle(client:PoolClient,id:string) {
  const r=await client.query('SELECT circle_id,borrower_id,status,amount_raw::text,token_mint,mint_decimals,due_at FROM loan_requests WHERE id=$1',[id]); return r.rows[0] as {circle_id:string;borrower_id:string;status:string;amount_raw:string;token_mint:string;mint_decimals:number;due_at:Date}|undefined
}
function memberOnly(db:Db, auth:ReturnType<typeof import('./auth.js').authenticate>) { return {preHandler:auth} }

export function registerRoutes(app:FastifyInstance,db:Db,config:AppConfig,auth:ReturnType<typeof import('./auth.js').authenticate>,clock:()=>Date=()=>new Date()) {
  const protectedRoute=memberOnly(db,auth)
  const marketCache=new Map<string,{data:CoinMarketContext;cachedAt:number}>()
  app.addHook('preValidation',async(req,reply)=>{
    const bodySchema=routeBodySchemas.get(`${req.method} ${req.routeOptions.url}`)
    if(bodySchema){const parsed=bodySchema.safeParse(req.body);if(!parsed.success)return reply.code(400).send(err('INVALID_REQUEST',validationMessage(parsed.error)));req.body=parsed.data}
    const params=req.params as Record<string,unknown>|undefined
    for(const key of ['circleId','requestId','offerId','loanId','memberId'])if(params?.[key]!==undefined&&!uuid(params[key]))return reply.code(404).send(err('NOT_FOUND','Resource not found.'))
  })
  app.get('/api/v1/health',async()=>({ok:true,service:'circlesignal-backend',timestamp:new Date().toISOString()}))
  app.get('/api/v1/config/public',async()=>({cluster:'devnet',rpcUrl:config.SOLANA_PUBLIC_RPC_URL,rpcVerified:config.rpcDevnetVerified,token:{configured:config.tokenMintVerified,mint:config.tokenMintVerified?config.SOLANA_TEST_MINT:null,decimals:config.tokenMintVerified?config.SOLANA_TEST_MINT_DECIMALS:null,tokenProgramId:config.tokenMintVerified?config.SOLANA_TOKEN_PROGRAM_ID:null},capabilities:{walletChallengeAuth:true,circleChat:true,chatRealtime:'sse',lending:true,solanaTransfers:config.tokenMintVerified,coinGecko:config.coingeckoEnabled?'live':'unavailable'}}))

  app.patch('/api/v1/me',protectedRoute,async(req,reply)=>{
    const p=principal(req),b=req.body as {displayName?:unknown;avatarUrl?:unknown}
    if((b.displayName!==undefined&&(typeof b.displayName!=='string'||b.displayName.trim().length<1||b.displayName.trim().length>60))||(b.avatarUrl!==undefined&&b.avatarUrl!==null&&(typeof b.avatarUrl!=='string'||b.avatarUrl.length>2048||!/^https:\/\//i.test(b.avatarUrl)))) return reply.code(400).send(err('INVALID_PROFILE','Display name must be 1–60 characters; avatar must be an HTTPS URL.'))
    const r=await db.withUser(p.userId,c=>c.query('UPDATE profiles SET display_name=COALESCE($2,display_name),avatar_url=CASE WHEN $3::boolean THEN $4 ELSE avatar_url END WHERE id=$1 RETURNING id,wallet_address,display_name,avatar_url,created_at',[p.userId,b.displayName===undefined?null:(b.displayName as string).trim(),b.avatarUrl!==undefined,b.avatarUrl??null]))
    return {member:r.rows[0]}
  })
  app.get('/api/v1/circles',protectedRoute,async req=>{
    const p=principal(req);const r=await db.withUser(p.userId,c=>c.query(`SELECT c.*,cm.role,cm.joined_at FROM circles c JOIN circle_members cm ON cm.circle_id=c.id WHERE cm.user_id=$1 AND cm.membership_status='ACTIVE' ORDER BY cm.joined_at DESC`,[p.userId]));return {circles:r.rows}
  })
  app.post('/api/v1/circles',protectedRoute,async(req,reply)=>{
    const p=principal(req),b=req.body as {name?:unknown;description?:unknown}
    if(typeof b.name!=='string'||(b.name as string).trim().length<2||(b.name as string).trim().length>80||typeof (b.description??'')!=='string'||String(b.description??'').length>1000)return reply.code(400).send(err('INVALID_CIRCLE','Circle name must be 2–80 characters; description may be up to 1000.'))
    const result=await db.withUser(p.userId,async c=>{const circle=await c.query('INSERT INTO circles(name,description,creator_id) VALUES($1,$2,$3) RETURNING *',[(b.name as string).trim(),String(b.description??'').trim(),p.userId]);await c.query("INSERT INTO circle_members(circle_id,user_id,role) VALUES($1,$2,'OWNER')",[(circle.rows[0] as {id:string}).id,p.userId]);return circle.rows[0]})
    return reply.code(201).send({circle:result})
  })
  app.get('/api/v1/circles/:circleId',protectedRoute,async(req,reply)=>{
    const p=principal(req),id=(req.params as {circleId:string}).circleId;if(!uuid(id))return reply.code(404).send(err('NOT_FOUND','Circle not found.'))
    const result=await db.withUser(p.userId,async c=>{if(!await isMember(c,id,p.userId))return null;const r=await c.query(`SELECT c.*,cm.role FROM circles c JOIN circle_members cm ON cm.circle_id=c.id WHERE c.id=$1 AND cm.user_id=$2`,[id,p.userId]);return r.rows[0]??null})
    if(!result)return reply.code(404).send(err('NOT_FOUND','Circle not found.'));return {circle:result}
  })
  app.get('/api/v1/circles/:circleId/members',protectedRoute,async(req,reply)=>{
    const p=principal(req),id=(req.params as {circleId:string}).circleId
    const r=await db.withUser(p.userId,async c=>{if(!await isMember(c,id,p.userId))return null;return c.query(`SELECT p.id,p.wallet_address,p.display_name,p.avatar_url,cm.role,cm.membership_status,cm.joined_at FROM circle_members cm JOIN profiles p ON p.id=cm.user_id WHERE cm.circle_id=$1 AND cm.membership_status='ACTIVE' ORDER BY cm.joined_at`,[id])})
    if(!r)return reply.code(404).send(err('NOT_FOUND','Circle not found.'));return {members:r.rows}
  })
  app.post('/api/v1/circles/:circleId/invitations',protectedRoute,async(req,reply)=>{
    const p=principal(req),id=(req.params as {circleId:string}).circleId,b=req.body as {expiresInHours?:unknown;maxUses?:unknown}
    const hours=Number(b.expiresInHours??72),max=Number(b.maxUses??1);if(!Number.isInteger(hours)||hours<1||hours>720||!Number.isInteger(max)||max<1||max>100)return reply.code(400).send(err('INVALID_INVITATION','Invitation expiry must be 1–720 hours and uses 1–100.'))
    const code=randomBytes(24).toString('base64url')
    const r=await db.withUser(p.userId,async c=>{const member=await c.query("SELECT role FROM circle_members WHERE circle_id=$1 AND user_id=$2 AND membership_status='ACTIVE'",[id,p.userId]);if(!member.rowCount)return null;if((member.rows[0] as {role:string}).role!=='OWNER')return 'forbidden';return c.query('INSERT INTO invitations(circle_id,invite_code_hash,created_by,expires_at,max_uses) VALUES($1,$2,$3,now()+($4::text||\' hours\')::interval,$5) RETURNING id,expires_at,max_uses',[id,inviteHash(code),p.userId,hours,max])})
    if(!r)return reply.code(404).send(err('NOT_FOUND','Circle not found.'));if(r==='forbidden')return reply.code(403).send(err('OWNER_REQUIRED','Only a circle owner can create invitations.'))
    return reply.code(201).send({invitation:{...(r.rows[0] as object),inviteCode:code}})
  })
  app.post('/api/v1/invitations/:inviteCode/join',protectedRoute,async(req,reply)=>{
    const p=principal(req),code=(req.params as {inviteCode:string}).inviteCode
    const joined=await db.withUser(p.userId,async c=>{const ir=await c.query('SELECT id,circle_id,max_uses,uses FROM invitations WHERE invite_code_hash=$1 AND revoked_at IS NULL AND expires_at>now() FOR UPDATE',[inviteHash(code)]);const inv=ir.rows[0] as {id:string;circle_id:string;max_uses:number;uses:number}|undefined;if(!inv||inv.uses>=inv.max_uses)return null;await c.query("INSERT INTO circle_members(circle_id,user_id) VALUES($1,$2) ON CONFLICT(circle_id,user_id) DO UPDATE SET membership_status='ACTIVE'",[inv.circle_id,p.userId]);await c.query('UPDATE invitations SET uses=uses+1 WHERE id=$1',[inv.id]);const r=await c.query('SELECT * FROM circles WHERE id=$1',[inv.circle_id]);return r.rows[0]})
    if(!joined)return reply.code(404).send(err('INVITATION_UNAVAILABLE','This invitation is invalid, expired or used up.'));return reply.code(200).send({circle:joined})
  })

  app.get('/api/v1/circles/:circleId/messages',protectedRoute,async(req,reply)=>{
    const p=principal(req),id=(req.params as {circleId:string}).circleId,q=req.query as {cursor?:string;before?:string;after?:string;limit?:string}
    if(q.cursor&&q.before||q.after&&(q.cursor||q.before))return reply.code(400).send(err('INVALID_CURSOR','Use one of after, before, or legacy cursor.'))
    const older=q.before??q.cursor, newer=q.after, rawLimit=q.limit??'50',limit=Number(rawLimit)
    if((older!==undefined&&!/^\d+$/.test(older))||(newer!==undefined&&!/^\d+$/.test(newer))||!/^\d+$/.test(rawLimit)||limit<1||limit>100)return reply.code(400).send(err('INVALID_CURSOR','Cursor must be a message ID and limit must be 1–100.'))
    const r=await db.withUser(p.userId,async c=>{if(!await isMember(c,id,p.userId))return null;if(newer!==undefined)return c.query(`SELECT m.id,m.circle_id,m.sender_id,m.content,m.created_at,m.edited_at,p.wallet_address,p.display_name,p.avatar_url FROM messages m JOIN profiles p ON p.id=m.sender_id WHERE m.circle_id=$1 AND m.id>$2::bigint ORDER BY m.id ASC LIMIT $3`,[id,newer,limit]);return c.query(`SELECT m.id,m.circle_id,m.sender_id,m.content,m.created_at,m.edited_at,p.wallet_address,p.display_name,p.avatar_url FROM messages m JOIN profiles p ON p.id=m.sender_id WHERE m.circle_id=$1 AND ($2::bigint IS NULL OR m.id<$2::bigint) ORDER BY m.id DESC LIMIT $3`,[id,older??null,limit])})
    if(!r)return reply.code(404).send(err('NOT_FOUND','Circle not found.'));const ascending=newer!==undefined,messages=ascending?r.rows:r.rows.reverse();return {messages,nextCursor:messages.length===limit?String((ascending?messages[messages.length-1]:messages[0] as {id:string}).id):null,nextAfterCursor:ascending&&messages.length===limit?String((messages[messages.length-1] as {id:string}).id):null}
  })
  app.post('/api/v1/circles/:circleId/messages',protectedRoute,async(req,reply)=>{
    const p=principal(req),id=(req.params as {circleId:string}).circleId,b=req.body as {clientMessageId:string;content:string}
    const r=await db.withUser(p.userId,async c=>{if(!await isMember(c,id,p.userId))return null;const inserted=await c.query(`INSERT INTO messages(circle_id,sender_id,content,client_message_id) VALUES($1,$2,$3,$4) ON CONFLICT(circle_id,sender_id,client_message_id) WHERE client_message_id IS NOT NULL DO NOTHING RETURNING id,circle_id,sender_id,content,created_at,client_message_id`,[id,p.userId,b.content,b.clientMessageId]);if(inserted.rowCount)return {message:inserted.rows[0],duplicate:false};const existing=await c.query(`SELECT id,circle_id,sender_id,content,created_at,client_message_id FROM messages WHERE circle_id=$1 AND sender_id=$2 AND client_message_id=$3`,[id,p.userId,b.clientMessageId]);return {message:existing.rows[0],duplicate:true}})
    if(!r)return reply.code(404).send(err('NOT_FOUND','Circle not found.'));return reply.code(r.duplicate?200:201).send({message:r.message,duplicate:r.duplicate})
  })
  app.get('/api/v1/circles/:circleId/messages/stream',protectedRoute,async(req,reply)=>{
    const p=principal(req),id=(req.params as {circleId:string}).circleId
    if(!uuid(id)||!await db.withUser(p.userId,c=>isMember(c,id,p.userId)))return reply.code(404).send(err('NOT_FOUND','Circle not found.'))
    const client=await db.pool.connect(),raw=reply.raw;let closed=false,keep:NodeJS.Timeout|undefined
    let onNotify:(msg:import('pg').Notification)=>void=()=>{}
    const close=()=>{if(closed)return;closed=true;if(keep)clearInterval(keep);client.removeListener('notification',onNotify);void client.query('UNLISTEN circle_messages').catch(()=>undefined).finally(()=>client.release());if(!raw.writableEnded)raw.end()}
    const send=(value:string)=>{if(!raw.destroyed&&raw.writable&&!raw.write(value))close()}
    onNotify=msg=>{try{if(!msg.payload)return;const data=JSON.parse(msg.payload) as {circleId:string;id:string};if(data.circleId===id)void db.withUser(p.userId,async c=>{if(!await isMember(c,id,p.userId))return {allowed:false,row:null};const row=await c.query(`SELECT m.id,m.circle_id,m.sender_id,m.content,m.created_at,m.edited_at,p.wallet_address,p.display_name,p.avatar_url FROM messages m JOIN profiles p ON p.id=m.sender_id WHERE m.id=$1 AND m.circle_id=$2`,[data.id,id]);return {allowed:true,row:row.rows[0]}}).then(result=>{if(!result.allowed){close();return}if(result.row){const message=result.row as {id:string};send(`id: ${message.id}\nevent: message\ndata: ${JSON.stringify(result.row)}\n\n`)}}).catch(close)}catch{}}
    reply.hijack();raw.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache, no-transform','connection':'keep-alive','x-accel-buffering':'no'});send(': connected\nretry: 3000\n\n')
    if(closed)return
    client.on('notification',onNotify)
    raw.on('close',close)
    try{await client.query('LISTEN circle_messages')}catch{close();return}
    if(closed)return
    keep=setInterval(()=>{void db.withUser(p.userId,c=>isMember(c,id,p.userId)).then(allowed=>{if(!allowed)close();else send(': keepalive\n\n')}).catch(close)},15_000)
  })

  app.get('/api/v1/circles/:circleId/loan-requests',protectedRoute,async(req,reply)=>{
    const p=principal(req),id=(req.params as {circleId:string}).circleId
    const r=await db.withUser(p.userId,async c=>{if(!await isMember(c,id,p.userId))return null;return c.query(`SELECT r.*,p.display_name AS borrower_name FROM loan_requests r JOIN profiles p ON p.id=r.borrower_id WHERE r.circle_id=$1 AND r.status IN ('REQUESTED','OFFERED','ACCEPTED') ORDER BY r.created_at DESC`,[id])})
    if(!r)return reply.code(404).send(err('NOT_FOUND','Circle not found.'));return {requests:r.rows}
  })
  app.post('/api/v1/circles/:circleId/loan-requests',protectedRoute,async(req,reply)=>{
    const p=principal(req),id=(req.params as {circleId:string}).circleId,b=req.body as {amountRaw?:unknown;tokenMint?:unknown;mintDecimals?:unknown;dueAt?:unknown;description?:unknown}
    if(!rawAmount(b.amountRaw)||typeof b.tokenMint!=='string'||!Number.isInteger(b.mintDecimals)||typeof b.dueAt!=='string'||!Number.isFinite(Date.parse(b.dueAt))||Date.parse(b.dueAt)<Date.now()+60_000||typeof (b.description??'')!=='string'||String(b.description??'').length>1000)return reply.code(400).send(err('INVALID_REQUEST','Provide a positive raw amount, supported token, decimals, due date at least one minute away, and description up to 1000 characters.'))
    if(!config.tokenMintVerified||!config.SOLANA_TEST_MINT||config.SOLANA_TEST_MINT_DECIMALS===undefined)return reply.code(503).send(err('TOKEN_NOT_CONFIGURED','A Devnet test token must be configured and its mint verified on-chain.'))
    if(b.tokenMint!==config.SOLANA_TEST_MINT||b.mintDecimals!==config.SOLANA_TEST_MINT_DECIMALS)return reply.code(400).send(err('UNSUPPORTED_TOKEN','Only the configured Devnet test token is supported.'))
    const r=await db.withUser(p.userId,async c=>{if(!await isMember(c,id,p.userId))return null;return c.query(`INSERT INTO loan_requests(circle_id,borrower_id,amount_raw,token_mint,mint_decimals,due_at,description) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,[id,p.userId,b.amountRaw,b.tokenMint,b.mintDecimals,b.dueAt,String(b.description??'').trim()])})
    if(!r)return reply.code(404).send(err('NOT_FOUND','Circle not found.'));return reply.code(201).send({request:r.rows[0]})
  })
  app.get('/api/v1/loan-requests/:requestId',protectedRoute,async(req,reply)=>{
    const p=principal(req),id=(req.params as {requestId:string}).requestId
    const result=await db.withUser(p.userId,async c=>{const r=await requestCircle(c,id);if(!r||!await isMember(c,r.circle_id,p.userId))return null;const q=await c.query(`SELECT r.*,p.display_name borrower_name FROM loan_requests r JOIN profiles p ON p.id=r.borrower_id WHERE r.id=$1`,[id]);return q.rows[0]})
    if(!result)return reply.code(404).send(err('NOT_FOUND','Loan request not found.'));return {request:result}
  })
  app.post('/api/v1/loan-requests/:requestId/offers',protectedRoute,async(req,reply)=>{
    const p=principal(req),id=(req.params as {requestId:string}).requestId,b=req.body as {amountRaw?:unknown;proposedDueAt?:unknown}
    if(!rawAmount(b.amountRaw)||typeof b.proposedDueAt!=='string'||!Number.isFinite(Date.parse(b.proposedDueAt))||Date.parse(b.proposedDueAt)<Date.now()+60_000)return reply.code(400).send(err('INVALID_OFFER','Provide a positive raw amount and proposed due date in the future.'))
    const offer=await db.withUser(p.userId,async c=>{const q=await c.query('SELECT * FROM loan_requests WHERE id=$1 FOR UPDATE',[id]);const r=q.rows[0] as {circle_id:string;borrower_id:string;status:string;amount_raw:string;due_at:Date;expires_at:Date}|undefined;if(!r||!await isMember(c,r.circle_id,p.userId))return null;const operationNow=clock();if(requestExpired(r.expires_at,operationNow)){await c.query("UPDATE loan_requests SET status='EXPIRED',updated_at=now() WHERE id=$1 AND status IN ('REQUESTED','OFFERED')",[id]);await c.query("UPDATE loan_offers SET status='REJECTED' WHERE request_id=$1 AND status='PENDING'",[id]);return 'state'}const rule=offerRule({requestStatus:r.status,borrowerId:r.borrower_id,lenderId:p.userId,requestedRaw:r.amount_raw,offeredRaw:b.amountRaw as string,proposedDueAt:new Date(b.proposedDueAt as string),now:operationNow});if(rule==='self_lending')return 'self';if(rule==='closed')return 'state';if(rule==='amount')return 'amount';if(rule==='due_date')return 'due';if(new Date(r.due_at)<new Date())return 'state';const result=await c.query(`INSERT INTO loan_offers(request_id,lender_id,amount_raw,proposed_due_at) VALUES($1,$2,$3,$4) ON CONFLICT(request_id,lender_id) DO UPDATE SET amount_raw=EXCLUDED.amount_raw,proposed_due_at=EXCLUDED.proposed_due_at,status='PENDING',created_at=now() RETURNING *`,[id,p.userId,b.amountRaw,b.proposedDueAt as string]);await c.query("UPDATE loan_requests SET status='OFFERED',updated_at=now() WHERE id=$1",[id]);return result.rows[0]})
    if(!offer)return reply.code(404).send(err('NOT_FOUND','Loan request not found.'));if(offer==='self')return reply.code(403).send(err('SELF_LENDING','Borrowers cannot submit offers on their own request.'));if(offer==='state')return reply.code(409).send(err('INVALID_STATE','This request is no longer accepting offers.'));if(offer==='amount')return reply.code(400).send(err('OFFER_TOO_LARGE','Offer cannot exceed the requested amount.'));if(offer==='due')return reply.code(400).send(err('INVALID_DUE_DATE','Offer repayment date must be in the future.'));return reply.code(201).send({offer})
  })
  app.post('/api/v1/loan-requests/:requestId/cancel',protectedRoute,async(req,reply)=>{
    const p=principal(req),id=(req.params as {requestId:string}).requestId
    const result=await db.withUser(p.userId,async c=>{const q=await c.query('SELECT * FROM loan_requests WHERE id=$1 FOR UPDATE',[id]);const r=q.rows[0] as {circle_id:string;borrower_id:string;status:string}|undefined;if(!r||!await isMember(c,r.circle_id,p.userId))return null;if(r.borrower_id!==p.userId)return 'forbidden';if(!['REQUESTED','OFFERED'].includes(r.status))return 'state';await c.query("UPDATE loan_requests SET status='CANCELLED',updated_at=now() WHERE id=$1",[id]);await c.query("UPDATE loan_offers SET status='REJECTED' WHERE request_id=$1 AND status='PENDING'",[id]);return 'cancelled'})
    if(result===null)return reply.code(404).send(err('NOT_FOUND','Loan request not found.'));if(result==='forbidden')return reply.code(403).send(err('BORROWER_ONLY','Only the borrower can cancel a request.'));if(result==='state')return reply.code(409).send(err('INVALID_STATE','Only a request that is still accepting offers can be cancelled.'));return {requestId:id,status:'CANCELLED'}
  })
  app.get('/api/v1/loan-requests/:requestId/offers',protectedRoute,async(req,reply)=>{
    const p=principal(req),id=(req.params as {requestId:string}).requestId
    const r=await db.withUser(p.userId,async c=>{const reqRow=await requestCircle(c,id);if(!reqRow||!await isMember(c,reqRow.circle_id,p.userId))return null;if(reqRow.borrower_id!==p.userId)return 'forbidden';return c.query(`SELECT o.*,p.display_name lender_name FROM loan_offers o JOIN profiles p ON p.id=o.lender_id WHERE o.request_id=$1 ORDER BY o.created_at`,[id])})
    if(!r)return reply.code(404).send(err('NOT_FOUND','Loan request not found.'));if(r==='forbidden')return reply.code(403).send(err('BORROWER_ONLY','Only the borrower can view offers.'));return {offers:r.rows}
  })
  app.post('/api/v1/offers/:offerId/accept',protectedRoute,async(req,reply)=>{
    const p=principal(req),id=(req.params as {offerId:string}).offerId
    const out=await db.withUser(p.userId,async c=>{const q=await c.query(`SELECT r.*,o.id offer_id,o.lender_id,o.amount_raw offer_amount,o.proposed_due_at FROM loan_offers o JOIN loan_requests r ON r.id=o.request_id WHERE o.id=$1 FOR UPDATE OF o,r`,[id]);const x=q.rows[0] as {id:string;circle_id:string;borrower_id:string;status:string;expires_at:Date;token_mint:string;mint_decimals:number;offer_id:string;lender_id:string;offer_amount:string;proposed_due_at:Date}|undefined;if(!x||!await isMember(c,x.circle_id,p.userId))return null;if(x.borrower_id!==p.userId)return 'forbidden';if(x.lender_id===p.userId)return 'self';const operationNow=clock();if(!requestAcceptsOffers(x.status as 'REQUESTED'|'OFFERED'|'ACCEPTED'|'CANCELLED'|'EXPIRED',x.expires_at,operationNow)){if(requestExpired(x.expires_at,operationNow)){await c.query("UPDATE loan_requests SET status='EXPIRED',updated_at=now() WHERE id=$1 AND status IN ('REQUESTED','OFFERED')",[x.id]);await c.query("UPDATE loan_offers SET status='REJECTED' WHERE request_id=$1 AND status='PENDING'",[x.id])}return 'state'}const due=new Date(x.proposed_due_at);if(due<=operationNow)return 'due';const transitioned=await c.query("UPDATE loan_requests SET status='ACCEPTED',updated_at=now() WHERE id=$1 AND status='OFFERED' AND expires_at>$2 RETURNING id",[x.id,operationNow]);if(!transitioned.rowCount)return 'state';await c.query("UPDATE loan_offers SET status=CASE WHEN id=$1 THEN 'ACCEPTED' ELSE 'REJECTED' END WHERE request_id=(SELECT request_id FROM loan_offers WHERE id=$1) AND status='PENDING'",[id]);const loan=await c.query(`INSERT INTO loans(request_id,offer_id,borrower_id,lender_id,amount_raw,token_mint,mint_decimals,due_at,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'ACCEPTED') RETURNING *`,[x.id,id,x.borrower_id,x.lender_id,x.offer_amount,x.token_mint,x.mint_decimals,due]);return loan.rows[0]})
    if(!out)return reply.code(404).send(err('NOT_FOUND','Offer not found.'));if(typeof out==='string'){if(out==='forbidden')return reply.code(403).send(err('BORROWER_ONLY','Only the borrower can accept an offer.'));if(out==='self')return reply.code(409).send(err('SELF_LENDING','Borrowers cannot lend to themselves.'));if(out==='due')return reply.code(400).send(err('INVALID_DUE_DATE','Offer due date must be in the future.'));return reply.code(409).send(err('INVALID_STATE','The request has already been accepted or closed.'))}return reply.code(201).send({loan:out})
  })
  app.get('/api/v1/me/loans',protectedRoute,async(req,reply)=>{
    const p=principal(req),q=req.query as {role?:string;status?:string;cursor?:string;limit?:string};const roles=['borrower','lender','either'];const statuses=['ACCEPTED','FUNDED','REPAID','CANCELLED'];const limit=Number(q.limit??50)
    if(q.role&&!roles.includes(q.role)||q.status&&!statuses.includes(q.status)||!Number.isInteger(limit)||limit<1||limit>100)return reply.code(400).send(err('INVALID_QUERY','Invalid role, status or limit (1–100).'))
    let cursorAt:string|null=null,cursorId:string|null=null;if(q.cursor){try{const parsed=JSON.parse(Buffer.from(q.cursor,'base64url').toString());if(typeof parsed.at!=='string'||!uuid(parsed.id))throw 0;cursorAt=parsed.at;cursorId=parsed.id}catch{return reply.code(400).send(err('INVALID_CURSOR','Invalid loan cursor.'))}}
    const rows=await db.withUser(p.userId,c=>c.query(`SELECT l.*,CASE WHEN l.status='FUNDED' AND l.due_at<now() THEN 'OVERDUE' ELSE l.status END derived_status FROM loans l WHERE ($1='either' OR ($1='borrower' AND l.borrower_id=$2) OR ($1='lender' AND l.lender_id=$2) OR ($1 IS NULL AND (l.borrower_id=$2 OR l.lender_id=$2))) AND ($3::text IS NULL OR l.status=$3) AND ($4::timestamptz IS NULL OR (l.accepted_at,l.id)<($4::timestamptz,$5::uuid)) ORDER BY l.accepted_at DESC,l.id DESC LIMIT $6`,[q.role??null,p.userId,q.status??null,cursorAt,cursorId,limit+1]))
    const loans=rows.rows.slice(0,limit);const last=loans.at(-1) as {accepted_at:Date;id:string}|undefined;return {loans,nextCursor:rows.rows.length>limit&&last?Buffer.from(JSON.stringify({at:last.accepted_at,id:last.id})).toString('base64url'):null}
  })
  app.get('/api/v1/loans/:loanId',protectedRoute,async(req,reply)=>{
    const p=principal(req),id=(req.params as {loanId:string}).loanId
    const r=await db.withUser(p.userId,async c=>{const q=await c.query(`SELECT l.*,r.circle_id FROM loans l JOIN loan_requests r ON r.id=l.request_id WHERE l.id=$1`,[id]);const row=q.rows[0] as {circle_id:string;borrower_id:string;lender_id:string}|undefined;if(!row||(!await isMember(c,row.circle_id,p.userId)))return null;return q.rows[0]})
    if(!r)return reply.code(404).send(err('NOT_FOUND','Loan not found.'));const due=new Date((r as {due_at:Date}).due_at);const status=(r as {status:string}).status;return {loan:{...r,derivedStatus:status==='FUNDED'&&due.getTime()<Date.now()?'OVERDUE':status}}
  })

  app.get('/api/v1/members/:memberId/passport',protectedRoute,async(req,reply)=>{
    const p=principal(req),memberId=(req.params as {memberId:string}).memberId,circleId=(req.query as {circleId?:string}).circleId
    if(!uuid(memberId)||!circleId||!uuid(circleId))return reply.code(400).send(err('INVALID_REQUEST','A valid circleId query parameter is required.'))
    const r=await db.withUser(p.userId,async c=>{if(!await isMember(c,circleId,p.userId)||!await isMember(c,circleId,memberId))return null;return c.query(`SELECT p.id,p.wallet_address,p.display_name,p.avatar_url,cm.joined_at,
      count(l.id) FILTER(WHERE l.status='REPAID')::int completed_repayments,
      count(l.id) FILTER(WHERE l.status='FUNDED')::int outstanding_loans,
      count(l.id) FILTER(WHERE l.status='REPAID' AND l.repaid_at>l.due_at)::int late_repayments
      FROM profiles p JOIN circle_members cm ON cm.user_id=p.id AND cm.circle_id=$2 LEFT JOIN loan_requests lr ON lr.borrower_id=p.id AND lr.circle_id=$2 LEFT JOIN loans l ON l.request_id=lr.id WHERE p.id=$1 AND cm.membership_status='ACTIVE' GROUP BY p.id,cm.joined_at`,[memberId,circleId])})
    if(!r?.rowCount)return reply.code(404).send(err('NOT_FOUND','Member passport not found.'));const passport=r.rows[0] as Record<string,unknown>;return {passport:{...passport,membership:'Active',scope:'circle-specific verified repayment history'}}
  })

  app.post('/api/v1/loans/:loanId/funding/transaction',protectedRoute,async(req,reply)=>prepareTransfer(req,reply,db,config,'FUNDING'))
  app.post('/api/v1/loans/:loanId/repayment/transaction',protectedRoute,async(req,reply)=>prepareTransfer(req,reply,db,config,'REPAYMENT'))
  app.post('/api/v1/loans/:loanId/funding/verify',protectedRoute,async(req,reply)=>verifyTransfer(req,reply,db,config,'FUNDING'))
  app.post('/api/v1/loans/:loanId/repayment/verify',protectedRoute,async(req,reply)=>verifyTransfer(req,reply,db,config,'REPAYMENT'))

  app.get('/api/v1/market-context',protectedRoute,async(_req,reply)=>{
    if(!config.coingeckoEnabled)return reply.code(503).send({status:'not_configured',source:'CoinGecko',message:'Authorized CoinGecko access is not configured. No market data is available.'})
    const key=config.COINGECKO_MARKET_COIN_ID,now=Date.now(),cached=marketCache.get(key)
    if(cached&&now-cached.cachedAt<config.COINGECKO_CACHE_SECONDS*1000)return {status:'available',source:'CoinGecko',attribution:'Market data by CoinGecko.',capturedAt:cached.data.providerUpdatedAt,fetchedAt:cached.data.fetchedAt,ageSeconds:Math.max(0,Math.floor((now-cached.cachedAt)/1000)),stale:false,data:cached.data,disclaimer:'Market information is not a credit score, proof of available funds or a guarantee of repayment.'}
    try{const data=await fetchCoinMarketContext(config);marketCache.set(key,{data,cachedAt:now});return {status:'available',source:'CoinGecko',attribution:'Market data by CoinGecko.',capturedAt:data.providerUpdatedAt,fetchedAt:data.fetchedAt,ageSeconds:0,stale:false,data,disclaimer:'Market information is not a credit score, proof of available funds or a guarantee of repayment.'}}
    catch(error){if(cached&&now-cached.cachedAt<=config.COINGECKO_STALE_AFTER_SECONDS*1000)return {status:'stale',source:'CoinGecko',attribution:'Market data by CoinGecko.',capturedAt:cached.data.providerUpdatedAt,fetchedAt:cached.data.fetchedAt,ageSeconds:Math.floor((now-cached.cachedAt)/1000),stale:true,reason:error instanceof MarketProviderError?error.reason:'provider_error',data:cached.data,disclaimer:'Market information is not a credit score, proof of available funds or a guarantee of repayment.'};const reason=error instanceof MarketProviderError?error.reason:'provider_error';return reply.code(503).send({status:'unavailable',source:'CoinGecko',reason,retryable:reason!=='unsupported_token',message:'No current market data is available.'})}
  })
  app.post('/api/v1/market-context/share',protectedRoute,async(req,reply)=>{
    const p=principal(req),b=req.body as {circleId?:unknown;loanRequestId?:unknown}
    if(typeof b.circleId!=='string'||!uuid(b.circleId)||typeof b.loanRequestId!=='string'||!uuid(b.loanRequestId))return reply.code(400).send(err('INVALID_REQUEST','A circle and loan request are required for borrower-controlled disclosure.'))
    if(!config.coingeckoEnabled)return reply.code(503).send(err('COINGECKO_NOT_CONFIGURED','Authorized CoinGecko access is not configured.'))
    const key=config.COINGECKO_MARKET_COIN_ID,now=Date.now();let cached=marketCache.get(key)
    if(!cached||now-cached.cachedAt>config.COINGECKO_CACHE_SECONDS*1000){try{const data=await fetchCoinMarketContext(config);cached={data,cachedAt:now};marketCache.set(key,cached)}catch(error){const reason=error instanceof MarketProviderError?error.reason:'provider_error';return reply.code(503).send({status:'unavailable',source:'CoinGecko',reason,message:'Disclosure was not created because current market data could not be verified.'})}}
    if(now-cached.cachedAt>config.COINGECKO_STALE_AFTER_SECONDS*1000)return reply.code(409).send(err('MARKET_DATA_STALE','Refresh CoinGecko market data before sharing it.'))
    const r=await db.withUser(p.userId,async c=>{if(!await isMember(c,b.circleId as string,p.userId))return null;const request=await c.query('SELECT circle_id,borrower_id FROM loan_requests WHERE id=$1',[b.loanRequestId]);const owner=request.rows[0] as {circle_id:string;borrower_id:string}|undefined;if(!owner||owner.circle_id!==b.circleId)return null;if(owner.borrower_id!==p.userId)return 'borrower';await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[`${owner.circle_id}:${b.loanRequestId}:CoinGecko`]);const existing=await c.query('SELECT id FROM market_context_snapshots WHERE borrower_id=$1 AND circle_id=$2 AND loan_request_id=$3 AND source=$4 FOR UPDATE',[p.userId,b.circleId,b.loanRequestId,'CoinGecko']);if(existing.rowCount)return c.query(`UPDATE market_context_snapshots SET data_json=$2::jsonb,captured_at=$3,disclosed_to_circle=true,disclosed_at=now() WHERE id=$1 RETURNING id,circle_id,loan_request_id,source,captured_at,disclosed_to_circle`,[(existing.rows[0] as {id:string}).id,JSON.stringify(cached!.data),cached!.data.providerUpdatedAt]);return c.query(`INSERT INTO market_context_snapshots(borrower_id,wallet_address,circle_id,loan_request_id,data_json,source,captured_at,disclosed_to_circle,disclosed_at) VALUES($1,$2,$3,$4,$5::jsonb,'CoinGecko',$6,true,now()) RETURNING id,circle_id,loan_request_id,source,captured_at,disclosed_to_circle`,[p.userId,p.walletAddress,b.circleId,b.loanRequestId,JSON.stringify(cached!.data),cached!.data.providerUpdatedAt])})
    if(!r)return reply.code(404).send(err('NOT_FOUND','Circle or loan request not found.'));if(r==='borrower')return reply.code(403).send(err('BORROWER_ONLY','Only the borrower who owns this request may disclose market context.'));return reply.code(201).send({snapshot:r.rows[0],data:cached.data,attribution:'Market data by CoinGecko.',disclaimer:'Market information is not a credit score, proof of available funds or a guarantee of repayment.'})
  })
  app.get('/api/v1/circles/:circleId/market-context',protectedRoute,async(req,reply)=>{
    const p=principal(req),circleId=(req.params as {circleId:string}).circleId,query=req.query as {loanRequestId?:string}
    if(query.loanRequestId&&!uuid(query.loanRequestId))return reply.code(400).send(err('INVALID_REQUEST','loanRequestId must be a UUID.'))
    const result=await db.withUser(p.userId,async c=>{if(!await isMember(c,circleId,p.userId))return null;return c.query(`SELECT id,borrower_id,circle_id,loan_request_id,source,captured_at,disclosed_to_circle,data_json FROM market_context_snapshots WHERE circle_id=$1 AND disclosed_to_circle=true AND ($2::uuid IS NULL OR loan_request_id=$2) ORDER BY captured_at DESC LIMIT 100`,[circleId,query.loanRequestId??null])})
    if(!result)return reply.code(404).send(err('NOT_FOUND','Circle not found.'));return {snapshots:result.rows,attribution:'Market data by CoinGecko.',disclaimer:'Market information is not a credit score, proof of available funds or a guarantee of repayment.'}
  })
}

async function prepareTransfer(req:FastifyRequest,reply:import('fastify').FastifyReply,db:Db,config:AppConfig,type:'FUNDING'|'REPAYMENT') {
  const p=principal(req),loanId=(req.params as {loanId:string}).loanId
  if(!config.tokenMintVerified||!config.SOLANA_TEST_MINT||config.SOLANA_TEST_MINT_DECIMALS===undefined)return reply.code(503).send(err('TOKEN_NOT_CONFIGURED','A Devnet test token must be configured and its mint verified on-chain.'))
  const loan=await db.withUser(p.userId,async c=>{const q=await c.query(`SELECT l.*,r.circle_id,r.expires_at request_expires_at,borrower.wallet_address borrower_wallet,lender.wallet_address lender_wallet FROM loans l JOIN loan_requests r ON r.id=l.request_id JOIN profiles borrower ON borrower.id=l.borrower_id JOIN profiles lender ON lender.id=l.lender_id WHERE l.id=$1`,[loanId]);const x=q.rows[0] as (Record<string,unknown>&{circle_id:string;borrower_id:string;lender_id:string;status:string;token_mint:string;mint_decimals:number;borrower_wallet:string;lender_wallet:string;request_expires_at:Date})|undefined;if(!x||!await isMember(c,x.circle_id,p.userId))return null;return x})
  if(!loan)return reply.code(404).send(err('NOT_FOUND','Loan not found.'))
  if(!config.tokenMintVerified||loan.token_mint!==config.SOLANA_TEST_MINT||loan.mint_decimals!==config.SOLANA_TEST_MINT_DECIMALS)return reply.code(409).send(err('UNSUPPORTED_TOKEN','Loan token is not the configured and on-chain verified Devnet test token.'))
  const sender=type==='FUNDING'?loan.lender_wallet:loan.borrower_wallet,recipient=type==='FUNDING'?loan.borrower_wallet:loan.lender_wallet
  if(p.walletAddress!==sender)return reply.code(403).send(err('WRONG_WALLET',type==='FUNDING'?'Only the selected lender may fund this loan.':'Only the borrower may repay this loan.'))
  if((type==='FUNDING'&&loan.status!=='ACCEPTED')||(type==='REPAYMENT'&&loan.status!=='FUNDED'))return reply.code(409).send(err('INVALID_STATE',type==='FUNDING'?'Loan is not awaiting funding.':'Loan is not awaiting repayment.'))
  return {loanId,operation:type.toLowerCase(),cluster:'devnet',rpcUrl:config.SOLANA_PUBLIC_RPC_URL,fromWallet:sender,toWallet:recipient,mint:loan.token_mint,decimals:loan.mint_decimals,amountRaw:String(loan.amount_raw),memo:`CircleSignal:${loanId}:${type}`,instructions:{type:'SPL_TOKEN_TRANSFER_CHECKED',includeMemo:true},note:'Prepared instructions only. The connected wallet must build, review and sign the transaction. Loan terms are database records, not enforced by a Solana program.'}
}
async function verifyTransfer(req:FastifyRequest,reply:import('fastify').FastifyReply,db:Db,config:AppConfig,type:'FUNDING'|'REPAYMENT') {
  const p=principal(req),loanId=(req.params as {loanId:string}).loanId,b=req.body as {signature?:unknown}
  if(typeof b.signature!=='string'||b.signature.length<80||b.signature.length>100)return reply.code(400).send(err('INVALID_SIGNATURE','Provide a Solana transaction signature.'));const signature=b.signature
  const checked=await db.withUser(p.userId,async c=>{const q=await c.query(`SELECT l.*,r.circle_id,borrower.wallet_address borrower_wallet,lender.wallet_address lender_wallet FROM loans l JOIN loan_requests r ON r.id=l.request_id JOIN profiles borrower ON borrower.id=l.borrower_id JOIN profiles lender ON lender.id=l.lender_id WHERE l.id=$1 FOR UPDATE OF l`,[loanId]);const loan=q.rows[0] as (Record<string,unknown>&{circle_id:string;borrower_id:string;lender_id:string;status:string;token_mint:string;mint_decimals:number;borrower_wallet:string;lender_wallet:string;amount_raw:string})|undefined;if(!loan||!await isMember(c,loan.circle_id,p.userId))return {failure:'not_found'} as const
    const expectedSender=type==='FUNDING'?loan.lender_wallet:loan.borrower_wallet,expectedRecipient=type==='FUNDING'?loan.borrower_wallet:loan.lender_wallet
    if(p.walletAddress!==expectedSender)return {failure:'wrong_wallet'} as const
    if((type==='FUNDING'&&loan.status!=='ACCEPTED')||(type==='REPAYMENT'&&loan.status!=='FUNDED'))return {failure:'state'} as const
    if(!config.tokenMintVerified||loan.token_mint!==config.SOLANA_TEST_MINT||loan.mint_decimals!==config.SOLANA_TEST_MINT_DECIMALS)return {failure:'mint'} as const
    const dupe=await c.query('SELECT 1 FROM transaction_verifications WHERE transaction_signature=$1',[signature]);if(dupe.rowCount)return {failure:'duplicate'} as const
    let chain:ParsedTx
    try { const response=await fetch(config.SOLANA_RPC_URL,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getTransaction',params:[b.signature,{encoding:'jsonParsed',commitment:'confirmed',maxSupportedTransactionVersion:0}]}),signal:AbortSignal.timeout(12_000)});if(!response.ok)return {failure:'rpc'} as const;const json=await response.json() as {result:ParsedTx|null};if(!json.result)return {failure:'unconfirmed'} as const;chain=json.result } catch {return {failure:'rpc'} as const}
    if(!chain.meta||chain.meta.err!==null)return {failure:'failed'} as const
    const keys=(chain.transaction?.message?.accountKeys??[]).map(k=>typeof k==='string'?k:k.pubkey)
    const memoFound=(chain.transaction?.message?.instructions??[]).some(ix=>{const program=ix.programId;if(program!=='MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'&&program!=='Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo')return false;const data=ix.data??'';try{return Buffer.from(bs58.decode(data)).toString('utf8')===`CircleSignal:${loanId}:${type}`}catch{return false}})
    const target=chain.transaction?.message?.instructions?.some(ix=>{const i=ix.parsed?.info;return ix.programId===config.SOLANA_TOKEN_PROGRAM_ID&&ix.parsed?.type==='transferChecked'&&i?.mint===loan.token_mint&&i?.authority===expectedSender&&i?.tokenAmount?.amount===loan.amount_raw&&Number(i?.tokenAmount?.decimals)===loan.mint_decimals&&keys.includes(i?.source??'')&&keys.includes(i?.destination??'')})??false
    const recipientDelta=tokenDelta(chain.meta,expectedRecipient,loan.token_mint)
    const senderDelta=tokenDelta(chain.meta,expectedSender,loan.token_mint)
    if(!memoFound||!target||recipientDelta!==BigInt(loan.amount_raw)||senderDelta!== -BigInt(loan.amount_raw))return {failure:'mismatch'} as const
    const status=type==='FUNDING'?'FUNDED':'REPAID'
    const transitioned=await c.query(type==='FUNDING'?`UPDATE loans SET status='FUNDED',funding_signature=$2,funded_at=now() WHERE id=$1 AND status='ACCEPTED' AND funding_signature IS NULL RETURNING id`:`UPDATE loans SET status='REPAID',repayment_signature=$2,repaid_at=now() WHERE id=$1 AND status='FUNDED' AND repayment_signature IS NULL RETURNING id`,[loanId,signature]);if(!transitioned.rowCount)return {failure:'state'} as const
    await c.query(`INSERT INTO transaction_verifications(loan_id,transaction_signature,transaction_type,verified,details_json) VALUES($1,$2,$3,true,$4::jsonb)`,[loanId,signature,type,JSON.stringify({cluster:'devnet',slot:chain.slot,commitment:'confirmed',mint:loan.token_mint,amountRaw:loan.amount_raw,sender:expectedSender,recipient:expectedRecipient})])
    return {status,slot:chain.slot,signature} as const
  })
  if('failure'in checked){const [status,code,message]=({not_found:[404,'NOT_FOUND','Loan not found.'],wrong_wallet:[403,'WRONG_WALLET','Only the selected party may submit this transaction.'],state:[409,'INVALID_STATE','Loan state does not permit this transaction.'],mint:[409,'UNSUPPORTED_TOKEN','Loan token does not match the configured Devnet mint.'],duplicate:[409,'DUPLICATE_SIGNATURE','This signature has already been processed.'],rpc:[503,'RPC_UNAVAILABLE','Devnet RPC could not verify the transaction.'],unconfirmed:[409,'NOT_CONFIRMED','Transaction was not found at confirmed commitment.'],failed:[422,'TRANSACTION_FAILED','Solana reports that this transaction failed.'],mismatch:[422,'TRANSACTION_MISMATCH','Transaction does not match the exact loan, wallet, mint, amount and memo requirements.']} as Record<string,[number,string,string]>)[checked.failure]!;return reply.code(status).send(err(code,message))}
  return {verification:checked,loanStatus:checked.status,explorerUrl:`https://explorer.solana.com/tx/${encodeURIComponent(checked.signature as string)}?cluster=devnet`}
}
type ParsedTx={slot:number;meta:{err:unknown;preTokenBalances?:TokenBalance[];postTokenBalances?:TokenBalance[]};transaction?:{message?:{accountKeys?:Array<string|{pubkey:string}>;instructions?:Array<{programId:string;parsed?:{type:string;info:{mint?:string;authority?:string;source?:string;destination?:string;tokenAmount?:{amount:string;decimals:number}}};data?:string}>}}}
type TokenBalance={owner?:string;mint:string;uiTokenAmount:{amount:string}}
function tokenDelta(meta:ParsedTx['meta'],owner:string,mint:string){const sum=(a:TokenBalance[]|undefined)=>a?.filter(x=>x.owner===owner&&x.mint===mint).reduce((n,x)=>n+BigInt(x.uiTokenAmount.amount),0n)??0n;return sum(meta.postTokenBalances)-sum(meta.preTokenBalances)}
