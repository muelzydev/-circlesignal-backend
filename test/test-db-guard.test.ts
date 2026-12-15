import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { safePgOptions, validateTestDatabase } from '../scripts/test-db-guard.mjs'
const local=(overrides={})=>({TEST_DATABASE_URL:'postgresql://tester:pass@localhost:5432/circlesignal_test',...overrides})
const supabase=(overrides={})=>({ALLOW_SUPABASE_TEST_DATABASE:'true',TEST_DATABASE_PROJECT_REF:'abcdefghijklmno',TEST_DATABASE_HOST:'db.abcdefghijklmno.supabase.co',TEST_DATABASE_URL:'postgresql://postgres:encoded%40pass@db.abcdefghijklmno.supabase.co:5432/postgres?sslmode=require',...overrides})
describe('PostgreSQL test database guard',()=>{
 it('accepts local circlesignal_test only',()=>expect(validateTestDatabase(local()).kind).toBe('local'))
 it('accepts explicitly identified dedicated direct Supabase project with SSL',()=>{const target=validateTestDatabase(supabase());expect(target.kind).toBe('supabase');expect(target.ssl).toBe(true);expect(target.url.password).toBe('encoded%40pass')})
 it('accepts exact-host pooler only when project ref appears in username',()=>{const env=supabase({TEST_DATABASE_HOST:'aws-0-eu-west-1.pooler.supabase.com',TEST_DATABASE_URL:'postgresql://postgres.abcdefghijklmno:p%40ss@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=verify-full'});expect(validateTestDatabase(env).kind).toBe('supabase')})
 it('configures trusted CA, hostname verification, and removes conflicting URL SSL options',()=>{const dir=mkdtempSync(join(tmpdir(),'circle-signal-ca-'));try{const caPath=join(dir,'ca.crt');const ca='-----BEGIN CERTIFICATE-----\nunit-test-certificate\n-----END CERTIFICATE-----';writeFileSync(caPath,ca);const options=safePgOptions(validateTestDatabase(supabase({TEST_DATABASE_URL:'postgresql://postgres:encoded%40pass@db.abcdefghijklmno.supabase.co:5432/postgres?sslmode=require&sslrootcert=%2Fignored.crt'})),{...supabase(),TEST_DATABASE_CA_CERT:caPath});expect(options.ssl).toEqual({ca,rejectUnauthorized:true,servername:'db.abcdefghijklmno.supabase.co'});expect(options.connectionString).not.toContain('sslmode');expect(options.connectionString).not.toContain('sslrootcert')}finally{rmSync(dir,{recursive:true,force:true})}})
 it('rejects remote connections without a CA certificate path',()=>expect(()=>safePgOptions(validateTestDatabase(supabase()),supabase())).toThrow(/TEST_DATABASE_CA_CERT/))
 it('rejects production target identity',()=>expect(()=>validateTestDatabase(local({DATABASE_URL:'postgresql://tester:other@localhost:5432/circlesignal_test'}))).toThrow())
 it('rejects production Supabase project',()=>expect(()=>validateTestDatabase(supabase({DATABASE_URL:'postgresql://postgres:prod@db.abcdefghijklmno.supabase.co:5432/postgres?sslmode=require'}))).toThrow(/matches DATABASE_URL/))
 it('rejects missing project reference',()=>expect(()=>validateTestDatabase(supabase({TEST_DATABASE_PROJECT_REF:''}))).toThrow(/PROJECT_REF/))
 it('rejects incorrect exact hostname',()=>expect(()=>validateTestDatabase(supabase({TEST_DATABASE_URL:'postgresql://postgres:pass@db.otherproject.supabase.co:5432/postgres?sslmode=require'}))).toThrow(/does not match/))
 it('rejects arbitrary remote database',()=>expect(()=>validateTestDatabase({TEST_DATABASE_URL:'postgresql://u:p@db.example.com:5432/test'})).toThrow(/ALLOW_SUPABASE_TEST_DATABASE=true/))
 it('rejects missing explicit Supabase opt-in',()=>expect(()=>validateTestDatabase(supabase({ALLOW_SUPABASE_TEST_DATABASE:'false'}))).toThrow(/ALLOW_SUPABASE/))
 it('rejects malformed connection strings',()=>expect(()=>validateTestDatabase({TEST_DATABASE_URL:'not-a-url'})).toThrow(/valid PostgreSQL URL/))
 it('rejects local database without test in its name',()=>expect(()=>validateTestDatabase(local({TEST_DATABASE_URL:'postgresql://u:p@localhost:5432/postgres'}))).toThrow(/contain/))
 it('requires SSL on remote Supabase connections',()=>expect(()=>validateTestDatabase(supabase({TEST_DATABASE_URL:'postgresql://postgres:p@db.abcdefghijklmno.supabase.co:5432/postgres'}))).toThrow(/SSL/))
})
