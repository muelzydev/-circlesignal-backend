import 'dotenv/config'
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import pg from 'pg'
import { safePgOptions, validateTestDatabase } from './test-db-guard.mjs'

let target
try{target=validateTestDatabase(process.env)}catch(error){const message=error instanceof Error?error.message:'configuration invalid';console.error(`TEST MIGRATIONS BLOCKED: ${message}`);process.exit(2)}
let options;try{options=safePgOptions(target,process.env)}catch(error){const message=error instanceof Error?error.message:'SSL configuration invalid';console.error(`TEST MIGRATIONS BLOCKED: ${message}`);process.exit(2)}
const pool=new pg.Pool(options)
try{
 await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations(version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())')
 const folder=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../migrations')
 const versions=(await readdir(folder)).filter(name=>/^\d+_.*\.sql$/.test(name)).sort()
 for(const version of versions){
  const exists=await pool.query('SELECT 1 FROM schema_migrations WHERE version=$1',[version])
  if(exists.rowCount){console.log(`Migration ${version} already applied.`);continue}
  const sql=await readFile(path.join(folder,version),'utf8'),client=await pool.connect()
  try{await client.query('BEGIN');await client.query(sql);await client.query('INSERT INTO schema_migrations(version) VALUES($1)',[version]);await client.query('COMMIT');console.log(`Applied ${version}.`)}catch{await client.query('ROLLBACK');throw new Error(`Migration ${version} failed; transaction rolled back.`)}finally{client.release()}
 }
 const applied=await pool.query('SELECT version FROM schema_migrations ORDER BY version')
 for(const version of ['001_initial.sql','002_loan_request_expiration.sql','003_message_idempotency.sql'])if(!applied.rows.some(row=>row.version===version))throw new Error(`Required migration ${version} is not recorded.`)
 console.log(`Test migration verification PASS (${target.kind}; ${applied.rowCount} migrations recorded).`)
}catch(error){console.error(`TEST MIGRATIONS BLOCKED: ${error instanceof Error?error.message:'database unavailable'}`);process.exitCode=2}finally{await pool.end()}
