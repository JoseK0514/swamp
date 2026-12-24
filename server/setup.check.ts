import { execFile } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { promisify } from 'node:util'
import pg from 'pg'
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest'
import { createAuthApi, siteAuth } from './site.ts'

const admin = new pg.Pool({ connectionString: inject('url') })
const url = inject('url').replace(/\/postgres$/, '/setup')
const files = readdirSync('db').sort()
/** The real commands, against an empty database of their own. */
const run = async (...args: string[]) => {
  try { return (await promisify(execFile)(process.execPath, ['server/setup.ts', ...args], { env: { PATH: process.env.PATH, DATABASE_URL: url } })).stdout } catch (error) { return `failed: ${(error as { stderr: string }).stderr}` }
}
const query = async (sql: string) => {
  const db = new pg.Client(url)
  await db.connect()
  try { return (await db.query(sql)).rows } finally { await db.end() }
}
const byHand = async (...names: string[]) => { for (const f of names) await query(readFileSync(`db/${f}`, 'utf8')) }
const record = () => query('select file from applied order by file').then((rows) => rows.map((r) => r.file))

beforeEach(async () => {
  await admin.query('drop database if exists setup')
  await admin.query('create database setup')
})
afterAll(() => admin.end())

describe('npm run db:apply', () => {
  it('runs each file once', async () => {
    expect(await run('apply')).toContain(files.at(-1))
    expect(await run('apply')).toContain('Nothing to apply')
    expect(await record()).toEqual(files)
  })
  it('stops when the first files were run by hand, until somebody says where to begin', async () => {
    await byHand(files[0], files[1])
    expect(await run('apply')).toMatch(/failed: .*--from/)
    expect(await run('apply', '--from', '003')).toContain(`already there: ${files[0]}, ${files[1]}`)
    expect(await record()).toEqual(files)
    expect(await run('apply', '--from', '003')).toMatch(/failed/)
  })
  it.each(['002', '004', '9', '0'])('changes nothing after a wrong --from %s', async (from) => {
    await byHand(files[0], files[1])
    expect(await run('apply', '--from', from)).toMatch(/failed/)
    expect(await query(`select to_regclass('applied') as t, to_regclass('estimates') as e`)).toEqual([{ t: null, e: null }])
  })
  it('refuses --from on an empty database', async () => expect(await run('apply', '--from', '003')).toMatch(/failed: .*empty/))
})

describe('npm run db:owner', () => {
  it('adds somebody who can sign in, and refuses the same email or a wrong one', async () => {
    await run('apply')
    expect(await run('owner', 'Elena Rosado', 'Elena@Example.com')).toContain('Owner added')
    expect(await query('select name, email, role, active from people')).toEqual([{ name: 'Elena Rosado', email: 'elena@example.com', role: 'owner', active: true }])
    expect(await run('owner', 'Otra', 'elena@example.com')).toMatch(/failed/)
    expect(await run('owner', 'Otra', 'no')).toMatch(/failed/)
    expect(await query('select 1 from people')).toHaveLength(1)
  })
})

describe('settings on Vercel', () => {
  const env = { AUTH_SECRET: 'k3'.repeat(20), RESEND_API_KEY: 'x', EMAIL_FROM: 'x@example.com', VERCEL: '1', VERCEL_URL: 'one.example.com', VERCEL_BRANCH_URL: 'branch.example.com', VERCEL_PROJECT_PRODUCTION_URL: 'real.example.com' }
  it('finds its own address', () => {
    expect(siteAuth(admin, env).site).toBe('https://branch.example.com')
    expect(siteAuth(admin, { ...env, VERCEL_ENV: 'production' }).site).toBe('https://real.example.com')
    expect(siteAuth(admin, { ...env, SITE_URL: 'https://mine.example.com/' }).site).toBe('https://mine.example.com')
  })
  it('names what is missing', () => expect(() => siteAuth(admin, { VERCEL: '1', VERCEL_URL: 'one.example.com' })).toThrow('missing AUTH_SECRET, RESEND_API_KEY, EMAIL_FROM'))
  it('says nothing about a database that fails', async () => {
    const gone = new pg.Pool({ connectionString: 'postgres://user:SECRET@127.0.0.1:1/x' })
    const answer = await createAuthApi(siteAuth(gone, env))(new Request('https://branch.example.com/api/auth?path=sign-in/magic-link', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://branch.example.com', 'x-real-ip': '10.1.1.1' }, body: JSON.stringify({ email: 'elena@example.com' }) }))
    expect(answer.status).toBe(500)
    expect(await answer.text()).toBe('{"error":"server"}')
  })
})
