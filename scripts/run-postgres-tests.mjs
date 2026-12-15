import 'dotenv/config'
import pg from 'pg'
import { spawnSync } from 'node:child_process'
import { safePgOptions, validateTestDatabase } from './test-db-guard.mjs'
let target
try{target=validateTestDatabase(process.env)}catch(error){console.error(`POSTGRES TEST BLOCKED: ${error instanceof Error?error.message:'configuration invalid'}`);process.exit(2)}
let options;try{options=safePgOptions(target,process.env)}catch(error){console.error(`POSTGRES TEST BLOCKED: ${error instanceof Error?error.message:'SSL configuration invalid'}`);process.exit(2)}
const pool=new pg.Pool(options)
try{
 const db=await pool.query('SELECT current_database() AS database_name')
 if(!String(db.rows[0]?.database_name).toLowerCase().includes('test')&&target.kind==='local')throw new Error('local database name is not isolated')
 const migrations=await pool.query('SELECT version FROM schema_migrations')
 for(const required of ['001_initial.sql','002_loan_request_expiration.sql','003_message_idempotency.sql'])if(!migrations.rows.some(row=>row.version===required))throw new Error(`required migration ${required} is not applied`)
}catch(error){const code=error&&typeof error==='object'&&'code'in error?String(error.code):'DATABASE_ERROR';console.error(`POSTGRES TEST BLOCKED: database unavailable or migrations missing (${code}).`);process.exitCode=2}finally{await pool.end()}
if(process.exitCode===2)process.exit(2)
const result=spawnSync(process.execPath,['node_modules/vitest/vitest.mjs','run','test/postgres-lifecycle.test.ts','test/postgres-auth.test.ts','test/postgres-market-chat.test.ts','--no-file-parallelism','--testTimeout','30000','--hookTimeout','60000'],{stdio:'inherit',env:process.env})
if(result.error){console.error('POSTGRES TEST FAIL: Vitest could not start.');process.exit(1)}
if(result.status!==0){console.error('POSTGRES TEST FAIL: one or more integration tests failed.');process.exit(result.status??1)}
console.log('POSTGRES TEST PASS: PostgreSQL lifecycle tests executed and passed.')
