import pg from 'pg'
import type { TestProject } from 'vitest/node'
import { startPostgres } from './postgres.ts'

declare module 'vitest' {
  interface ProvidedContext { url: string }
}

/** Gives the database checks an empty Postgres and removes it afterwards. */
export default async function setup(project: TestProject) {
  const { url, stop } = await startPostgres()
  project.provide('url', url)
  return stop
}

const SHARED = /^(auth_\w+|companies|applied|tries)$/
/** Every table that keeps the data of one company. The sign-in, the list of companies and the count of visits to the customer's page are shared. */
export async function companyTables(db: pg.Pool): Promise<string[]> {
  const { rows } = await db.query(`select tablename from pg_tables where schemaname = 'public'`)
  return rows.map((r) => r.tablename as string).filter((t) => !SHARED.test(t))
}
/** For the software under test: refuses a query that touches one of those tables and does not name the company. */
export function watchedPool(url: string, tables: string[]) {
  const touches = new RegExp(`\\b(from|into|update|join|table|only|truncate)\\s+"?(${tables.join('|')})\\b`, 'i')
  class Watched extends pg.Client {
    // The library calls query in many ways. Only the text matters here.
    query = ((...all: Parameters<pg.Client['query']>) => {
      const first = all[0] as string | { text?: string }
      const text = typeof first === 'string' ? first : first.text ?? ''
      if (touches.test(text) && !/\bcompany\b/.test(text)) throw new Error(`A query without its company: ${text}`)
      return (pg.Client.prototype.query as (...a: unknown[]) => unknown).apply(this, all)
    }) as pg.Client['query']
  }
  return new pg.Pool({ connectionString: url, Client: Watched } as pg.PoolConfig)
}
