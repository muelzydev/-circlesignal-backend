import pg, { type PoolClient } from 'pg'
import type { AppConfig } from './config.js'

export type Db = { pool: pg.Pool; withUser<T>(userId: string, fn: (client: PoolClient) => Promise<T>): Promise<T>; close(): Promise<void> }
export function createDb(config: AppConfig): Db {
  const pool = new pg.Pool({ connectionString: config.DATABASE_URL, ...(config.DATABASE_SSL === 'true' ? { ssl: { rejectUnauthorized: true } } : {}), max: 12, idleTimeoutMillis: 30_000 })
  return {
    pool,
    async withUser<T>(userId: string, fn: (client: PoolClient) => Promise<T>) {
      const client = await pool.connect()
      try { await client.query('BEGIN'); await client.query("SELECT set_config('app.user_id',$1,true)",[userId]); const value = await fn(client); await client.query('COMMIT'); return value }
      catch (error) { await client.query('ROLLBACK'); throw error }
      finally { client.release() }
    },
    async close() { await pool.end() },
  }
}
