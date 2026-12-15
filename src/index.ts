import Fastify, { type FastifyError } from 'fastify'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import { loadConfig, verifyConfiguredDevnetMint, verifyDevnetGenesis } from './config.js'
import { createDb } from './db.js'
import { registerAuth } from './auth.js'
import { registerRoutes } from './routes.js'

const config=loadConfig()
config.rpcDevnetVerified=await verifyDevnetGenesis(config)
config.tokenMintVerified=config.rpcDevnetVerified&&await verifyConfiguredDevnetMint(config)
if(!config.rpcDevnetVerified)console.warn('[circlesignal] RPC failed the pinned Devnet genesis check; token features are disabled.')
if(config.SOLANA_TEST_MINT&&config.rpcDevnetVerified&&!config.tokenMintVerified)console.warn('[circlesignal] Configured Devnet mint did not verify against the configured RPC; token lending is disabled.')
const db=createDb(config)
const app=Fastify({logger:true,trustProxy:false,bodyLimit:64*1024,requestTimeout:30_000})
await app.register(helmet,{contentSecurityPolicy:false})
await app.register(cors,{origin:config.appOrigins,credentials:true,methods:['GET','POST','PATCH','OPTIONS']})
await app.register(rateLimit,{max:120,timeWindow:'1 minute',keyGenerator:req=>req.ip})
const auth=registerAuth(app,db,config)
registerRoutes(app,db,config,auth)
app.setErrorHandler((error,request,reply)=>{
  request.log.error({err:error},'request failed')
  const fastifyError=error as FastifyError
  if(fastifyError.validation)return reply.code(400).send({error:{code:'INVALID_REQUEST',message:'Request body or parameters are invalid.'}})
  return reply.code(500).send({error:{code:'INTERNAL_ERROR',message:'The server could not complete this request.'}})
})
app.addHook('onClose',async()=>db.close())
await app.listen({host:config.HOST,port:config.PORT})
console.log(`[circlesignal] API listening on http://${config.HOST}:${config.PORT} (Solana ${config.SOLANA_CLUSTER}; supported token ${config.tokenMintVerified?'verified':'not configured'})`)

for(const signal of ['SIGINT','SIGTERM'] as const){process.on(signal,()=>{void app.close().finally(()=>process.exit(0))})}
