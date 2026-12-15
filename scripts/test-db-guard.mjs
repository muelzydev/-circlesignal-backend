import { readFileSync } from 'node:fs'
export class TestDatabaseGuardError extends Error { constructor(message){super(message);this.name='TestDatabaseGuardError'} }
const localHosts=new Set(['localhost','127.0.0.1','::1'])
const sameTarget=(a,b)=>a.hostname.toLowerCase()===b.hostname.toLowerCase()&&a.port===b.port&&a.pathname===b.pathname&&decodeURIComponent(a.username)===decodeURIComponent(b.username)
const fail=(message)=>{throw new TestDatabaseGuardError(message)}
export function validateTestDatabase(env){
 const raw=env.TEST_DATABASE_URL
 if(!raw)fail('TEST_DATABASE_URL is required.')
 let url;try{url=new URL(raw)}catch{fail('TEST_DATABASE_URL must be a valid PostgreSQL URL.')}
 if(!['postgres:','postgresql:'].includes(url.protocol)||!url.hostname||!url.pathname||url.pathname==='/')fail('TEST_DATABASE_URL must include a PostgreSQL host and database name.')
 let production;if(env.DATABASE_URL){try{production=new URL(env.DATABASE_URL)}catch{fail('DATABASE_URL is malformed; refusing test target validation.')}}
 if(production&&sameTarget(url,production))fail('TEST_DATABASE_URL matches DATABASE_URL; refusing to use the application database.')
 if(production&&env.TEST_DATABASE_PROJECT_REF){const prodRef=production.hostname.match(/^db\.([a-z0-9]+)\.supabase\.co$/i)?.[1]??decodeURIComponent(production.username).split('.').at(-1);if(prodRef?.toLowerCase()===env.TEST_DATABASE_PROJECT_REF.toLowerCase())fail('Test project reference matches the application Supabase project.')}
 const host=url.hostname.toLowerCase(), dbName=decodeURIComponent(url.pathname.slice(1))
 if(localHosts.has(host)){
  if(!dbName.toLowerCase().includes('test'))fail('Local PostgreSQL test database name must contain "test".')
  return {kind:'local',url,ssl:false}
 }
 if(env.ALLOW_SUPABASE_TEST_DATABASE!=='true')fail('Remote test databases require ALLOW_SUPABASE_TEST_DATABASE=true.')
 const ref=env.TEST_DATABASE_PROJECT_REF, expectedHost=env.TEST_DATABASE_HOST?.toLowerCase()
 if(!ref||!/^[a-z0-9]{8,30}$/i.test(ref))fail('TEST_DATABASE_PROJECT_REF is required and must be a valid project reference.')
 if(!expectedHost)fail('TEST_DATABASE_HOST is required.')
 if(host!==expectedHost)fail('TEST_DATABASE_URL host does not match TEST_DATABASE_HOST.')
 if(!host.endsWith('.supabase.co')&&!host.endsWith('.supabase.com'))fail('Remote test host must be a Supabase host.')
 const isDirect=host.startsWith('db.')&&host.endsWith('.supabase.co')
 const hasRefInHost=host.split('.').includes(ref.toLowerCase())
 const username=decodeURIComponent(url.username)
 if(isDirect){if(!hasRefInHost)fail('Direct Supabase hostname does not contain TEST_DATABASE_PROJECT_REF.')}
 else if(!username.toLowerCase().includes(ref.toLowerCase()))fail('Supabase pooler username does not contain TEST_DATABASE_PROJECT_REF.')
 if(dbName.toLowerCase()!=='postgres')fail('Supabase test database must use its standard postgres database.')
 if(!url.searchParams.has('sslmode')||!['require','verify-ca','verify-full'].includes(url.searchParams.get('sslmode').toLowerCase()))fail('Supabase test connection must require SSL using sslmode=require or stronger.')
 if(production&&sameTarget(url,production))fail('Test connection matches the production database.')
 return {kind:'supabase',url,ssl:true,projectRef:ref}
}
export function safePgOptions(target,env=process.env){
 const url=new URL(target.url)
 const sslParams=['sslmode','sslrootcert','sslcert','sslkey']
 for(const key of sslParams)url.searchParams.delete(key)
 if(!target.ssl)return {connectionString:url.toString()}
 const certPath=env.TEST_DATABASE_CA_CERT
 if(!certPath)fail('TEST_DATABASE_CA_CERT is required for remote Supabase connections.')
 let ca;try{ca=readFileSync(certPath,'utf8')}catch{fail('TEST_DATABASE_CA_CERT could not be read.')}
 if(!ca.includes('-----BEGIN CERTIFICATE-----'))fail('TEST_DATABASE_CA_CERT is not a PEM certificate.')
 return {connectionString:url.toString(),ssl:{ca,rejectUnauthorized:true,servername:url.hostname}}
}
