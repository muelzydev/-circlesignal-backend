import 'dotenv/config'
import { z } from 'zod'

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('127.0.0.1'), PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  APP_ORIGINS: z.string().default('http://localhost:3000,http://localhost:5173'),
  DATABASE_URL: z.string().optional(), DATABASE_SSL: z.enum(['true','false']).default('false'),
  AUTH_JWT_SECRET: z.string().min(32).optional(), AUTH_TOKEN_TTL_SECONDS: z.coerce.number().int().min(300).max(86400).default(3600),
  CHALLENGE_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(300),
  SOLANA_CLUSTER: z.literal('devnet').default('devnet'), SOLANA_RPC_URL: z.string().url().default('https://api.devnet.solana.com'),
  SOLANA_PUBLIC_RPC_URL: z.string().url().default('https://api.devnet.solana.com'),
  SOLANA_TEST_MINT: z.string().optional(), SOLANA_TEST_MINT_DECIMALS: z.coerce.number().int().min(0).max(18).optional(),
  SOLANA_TOKEN_PROGRAM_ID: z.string().default('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'),
  COINGECKO_API_KEY: z.string().optional(), COINGECKO_API_BASE: z.string().url().default('https://api.coingecko.com/api/v3'),
  COINGECKO_API_KEY_HEADER: z.enum(['x-cg-demo-api-key','x-cg-pro-api-key']).default('x-cg-demo-api-key'),
  COINGECKO_MARKET_COIN_ID: z.string().regex(/^[a-z0-9-]{1,64}$/).default('solana'),
  COINGECKO_ACCESS_AUTHORIZED: z.enum(['true','false']).default('false'),
  COINGECKO_CACHE_SECONDS: z.coerce.number().int().min(1).max(3600).default(60),
  COINGECKO_STALE_AFTER_SECONDS: z.coerce.number().int().min(30).max(86400).default(300),
})

export type AppConfig = ReturnType<typeof loadConfig>
export function loadConfig(source: NodeJS.ProcessEnv = process.env) {
  const parsed = envSchema.parse(source)
  if (parsed.NODE_ENV === 'production' && !parsed.DATABASE_URL) throw new Error('DATABASE_URL is required in production.')
  if (parsed.NODE_ENV === 'production' && !parsed.AUTH_JWT_SECRET) throw new Error('AUTH_JWT_SECRET is required in production.')
  const publicRpc=new URL(parsed.SOLANA_PUBLIC_RPC_URL)
  if(publicRpc.protocol!=='https:'||publicRpc.hostname!=='api.devnet.solana.com'||publicRpc.username||publicRpc.password||publicRpc.search||publicRpc.hash)throw new Error('SOLANA_PUBLIC_RPC_URL must be the credential-free official Devnet endpoint.')
  const result = {
    ...parsed,
    appOrigins: parsed.APP_ORIGINS.split(',').map(x => x.trim()).filter(Boolean),
    coingeckoEnabled: parsed.COINGECKO_ACCESS_AUTHORIZED === 'true' && Boolean(parsed.COINGECKO_API_KEY),
    authSecret: parsed.AUTH_JWT_SECRET ?? 'local-development-secret-change-before-use-00000000',
    tokenMintVerified: false as boolean,
    rpcDevnetVerified: false as boolean,
  }
  return result
}

export async function verifyConfiguredDevnetMint(config:AppConfig):Promise<boolean>{
  if(!config.rpcDevnetVerified||!config.SOLANA_TEST_MINT||config.SOLANA_TEST_MINT_DECIMALS===undefined)return false
  try {
    const response=await fetch(config.SOLANA_RPC_URL,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getAccountInfo',params:[config.SOLANA_TEST_MINT,{encoding:'jsonParsed',commitment:'confirmed'}]}),signal:AbortSignal.timeout(8000)})
    if(!response.ok)return false
    const json=await response.json() as {result?:{value?:{owner?:string;data?:{parsed?:{type?:string;info?:{decimals?:number}}}}}|null}
    const mint=json.result?.value
    return Boolean(mint&&mint.owner===config.SOLANA_TOKEN_PROGRAM_ID&&mint.data?.parsed?.type==='mint'&&mint.data.parsed.info?.decimals===config.SOLANA_TEST_MINT_DECIMALS)
  } catch {return false}
}

export const DEVNET_GENESIS_HASHES=new Set([
  'GH7ome3EiwEr7tu9JuTh2dpYWBJK3z69Xm1ZE3MEE6JC',
  'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG',
])
export async function verifyDevnetGenesis(config:AppConfig):Promise<boolean>{
  try{
    if(new URL(config.SOLANA_RPC_URL).protocol!=='https:')return false
    const response=await fetch(config.SOLANA_RPC_URL,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getGenesisHash',params:[]}),signal:AbortSignal.timeout(8000)})
    if(!response.ok)return false
    const body=await response.json() as {result?:unknown}
    return typeof body.result==='string'&&DEVNET_GENESIS_HASHES.has(body.result)
  }catch{return false}
}