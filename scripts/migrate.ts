import 'dotenv/config'
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import pg from 'pg'

if(!process.env.DATABASE_URL)throw new Error('Set DATABASE_URL before running migrations.')
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,...(process.env.DATABASE_SSL==='true'?{ssl:{rejectUnauthorized:true}}:{})})
try {
  await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations(version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())')
  const folder=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../migrations')
  const versions=(await readdir(folder)).filter(name=>/^\d+_.*\.sql$/.test(name)).sort()
  for(const version of versions){
    const done=await pool.query('SELECT 1 FROM schema_migrations WHERE version=$1',[version])
    if(done.rowCount){console.log(`Migration ${version} already applied.`);continue}
    const sql=await readFile(path.join(folder,version),'utf8'),client=await pool.connect()
    try{await client.query('BEGIN');await client.query(sql);await client.query('INSERT INTO schema_migrations(version) VALUES($1)',[version]);await client.query('COMMIT');console.log(`Applied ${version}.`)}catch(error){await client.query('ROLLBACK');throw error}finally{client.release()}
  }
}finally{await pool.end()}
