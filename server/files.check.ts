import { createHmac } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import pg from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, inject, it, vi } from 'vitest'
import { MAX_COMPANY, MAX_FILE, MAX_STORE } from '../src/domain/files.ts'
import { seed } from '../src/domain/seed.ts'
import type { State } from '../src/domain/types.ts'
import { createWorkApi, type Reply } from './api.ts'
import { addCompany, load, locked, save } from './data.ts'
import { createFileApi, type Started } from './files.ts'
import { blobCopies, blobStorage, diskStorage, disposition, type Upload } from './storage.ts'

const site = 'http://localhost:5173'
const today = '2026-06-15'
const PDF = 'application/pdf', ZIP = 'application/zip'
let now = Date.parse(`${today}T16:00:00Z`)
const folder = mkdtempSync(join(tmpdir(), 'nevora-field-check-'))
const disk = diskStorage(folder, `${site}/api/disk`, 'secret', () => now)
const put = (to: Upload, body: string | Uint8Array<ArrayBuffer>, headers: Record<string, string> = to.headers) => disk.open(new Request(to.url, { method: to.method, headers, body }))
const see = (url: string) => disk.open(new Request(url))
beforeEach(() => { now = Date.parse(`${today}T16:00:00Z`) })
afterAll(() => rmSync(folder, { recursive: true }))

describe('the storage on this computer', () => {
  it('takes one file, once, with its type and no more than its size', async () => {
    const to = await disk.uploadUrl('a/one', PDF, 5)
    expect((await put(to, '123456')).status).toBe(413)
    expect((await put(to, '12345', { 'content-type': 'text/html' })).status).toBe(415)
    expect(await disk.exists('a/one', PDF)).toBeNull()
    expect((await put(to, '12345')).status).toBe(200)
    expect((await put(to, '54321')).status).toBe(409)
    expect(await (await see(await disk.downloadUrl('a/one', 'x.pdf', PDF))).text()).toBe('12345')
    expect(await disk.exists('a/one', PDF)).toBe(5)
    await disk.remove('a/one')
    await disk.remove('a/one')
    expect(await disk.exists('a/one', PDF)).toBeNull()
  })
  it('refuses an address that somebody changed, uses for something else or kept too long', async () => {
    const to = await disk.uploadUrl('a/two', PDF, 5)
    for (const [name, value] of [['key', 'b/two'], ['size', '500'], ['type', 'text/html'], ['until', '9999999999999'], ['can', 'GET']]) {
      const url = new URL(to.url)
      url.searchParams.set(name, value)
      expect((await put({ ...to, url: url.href }, '12345', { 'content-type': name === 'type' ? value : PDF })).status).toBe(403)
    }
    expect((await see(to.url)).status).toBe(403)
    now += 31 * 60_000
    expect((await put(to, '12345')).status).toBe(403)
    const link = await disk.downloadUrl('a/two', 'x.pdf', PDF)
    now += 6 * 60_000
    expect((await see(link)).status).toBe(403)
  })
  it('keeps any name inside its own header', async () => {
    const name = 'Piñata "ñ" d\'été; filename=x.html\r\nSet-Cookie: a=b \ud800.zip'
    await put(await disk.uploadUrl('a/three', ZIP, 5), '12345')
    const r = await see(await disk.downloadUrl('a/three', name, ZIP))
    const header = r.headers.get('content-disposition')!
    expect(r.headers.get('set-cookie')).toBeNull()
    expect(r.headers.get('x-content-type-options')).toBe('nosniff')
    expect(header).toMatch(/^attachment; filename="[^"\\]*"; filename\*=UTF-8''[\w.%~!-]+$/)
    expect(decodeURIComponent(header.split("UTF-8''")[1])).toMatch(/^Piñata "ñ" d'été; filename=x\.html__Set-Cookie: a=b .\.zip$/)
    expect(disposition('Plano.pdf', PDF)).toMatch(/^inline/)
    for (const type of ['image/vnd.dwg', 'text/plain', 'text/csv', 'image/svg+xml', 'text/html']) expect(disposition('x', type)).toMatch(/^attachment/)
  })
})

describe('Vercel Blob', () => {
  // Stands in for the live store. It signs and checks the way the library documents, and forgets nothing.
  const hmac = (key: string, text: string) => createHmac('sha256', key).update(text).digest('base64url')
  const kept = new Map<string, { size: number; type: string; body?: Buffer }>()
  const calls: { path: string; headers: Headers; body: string }[] = []
  const fail = (code: string, status: number) => Response.json({ error: { code, message: code } }, { status })
  function allowed(url: URL, operation: string, pathname: string) {
    const delegation = url.searchParams.get('vercel-blob-delegation')!
    const scope = JSON.parse(Buffer.from(delegation.split('.')[0], 'base64url').toString()) as { pathname: string; operations: string[]; validUntil: number }
    const lines = [`operation=${operation}`, `pathname=${pathname}`, ...[...url.searchParams].filter(([k]) => k.startsWith('vercel-blob-') && !/delegation|signature/.test(k)).map(([k, v]) => `${k}=${v}`)].sort()
    return hmac(hmac('store', delegation), lines.join('\n')) === url.searchParams.get('vercel-blob-signature') && scope.pathname === pathname && scope.operations.includes(operation) && scope.validUntil > Date.now()
  }
  const store = async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init), url = new URL(request.url)
    const body = request.method === 'POST' ? await request.text() : ''
    if (request.headers.has('authorization')) calls.push({ path: url.pathname, headers: request.headers, body })
    if (url.pathname.endsWith('/signed-token')) {
      const delegationToken = `${Buffer.from(JSON.stringify({ storeId: 'store1', ...JSON.parse(body) })).toString('base64url')}.x`
      return Response.json({ delegationToken, clientSigningToken: hmac('store', delegationToken), validUntil: JSON.parse(body).validUntil })
    }
    if (url.pathname.endsWith('/delete')) {
      for (const path of JSON.parse(body).urls) kept.delete(path)
      return Response.json(null)
    }
    if (url.hostname.endsWith('.private.blob.vercel-storage.com') && request.headers.has('authorization')) {
      const found = kept.get(url.pathname.slice(1))
      return found ? new Response(new Uint8Array(found.body!)) : new Response(null, { status: 404 })
    }
    if (request.method === 'PUT' && request.headers.has('authorization')) {
      const pathname = url.searchParams.get('pathname')!, body = Buffer.from(await request.arrayBuffer())
      if (request.headers.get('x-vercel-blob-access') !== 'private') return fail('bad_request', 400)
      kept.set(pathname, { size: body.length, type: request.headers.get('x-content-type')!, body })
      return Response.json({ pathname })
    }
    if (url.searchParams.has('prefix')) {
      // Two pages, as a full store answers.
      const all = [...kept].filter(([name]) => name.startsWith(url.searchParams.get('prefix')!)), second = url.searchParams.get('cursor') === 'more'
      return Response.json({ blobs: all.filter((_, i) => second === i > 0).map(([pathname, { size }]) => ({ pathname, size, uploadedAt: new Date().toISOString() })), hasMore: !second, ...(!second && { cursor: 'more' }) })
    }
    if (url.hostname.endsWith('.private.blob.vercel-storage.com')) return allowed(url, 'get', url.pathname.slice(1)) ? new Response('x') : fail('forbidden', 403)
    if (request.method === 'PUT') {
      const pathname = url.searchParams.get('pathname')!, size = (await request.arrayBuffer()).byteLength, type = request.headers.get('x-content-type')!
      if (!allowed(url, 'put', pathname)) return fail('forbidden', 403)
      if (type !== url.searchParams.get('vercel-blob-allowed-content-types') || size > Number(url.searchParams.get('vercel-blob-maximum-size-in-bytes'))) return fail('bad_request', 400)
      if (kept.has(pathname) && url.searchParams.get('vercel-blob-allow-overwrite') !== 'true') return fail('bad_request', 400)
      kept.set(pathname, { size, type })
      return Response.json({ pathname })
    }
    const found = kept.get(url.searchParams.get('url')!)
    return found ? Response.json({ ...found, uploadedAt: new Date().toISOString() }) : fail('not_found', 404)
  }
  beforeEach(() => { kept.clear(); calls.length = 0; vi.stubGlobal('fetch', store) })
  afterEach(() => { vi.unstubAllGlobals() })
  const blob = blobStorage({ BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_store1_secret' })!
  const send = (to: Upload, body: string, headers = to.headers) => fetch(to.url, { method: to.method, headers, body })

  it('is off until a store is connected', () => {
    expect(blobStorage({})).toBeNull()
    expect(blobStorage({ BLOB_STORE_ID: 'store_1' })).toBeNull()
    expect(blobStorage({ BLOB_STORE_ID: 'store_1', VERCEL: '1' })).not.toBeNull()
  })
  it('signs one file with its type and size, and never replaces it', async () => {
    const to = await blob.uploadUrl('a/one', PDF, 5)
    expect(to.url).not.toContain('secret')
    expect((await send(to, '123456')).ok).toBe(false)
    expect((await send(to, '12345', { ...to.headers, 'x-content-type': 'text/html' })).ok).toBe(false)
    for (const [name, value] of [['pathname', 'b/one.pdf'], ['vercel-blob-maximum-size-in-bytes', '500'], ['vercel-blob-allow-overwrite', 'true'], ['vercel-blob-allowed-content-types', 'text/html']]) {
      const url = new URL(to.url)
      url.searchParams.set(name, value)
      expect((await send({ ...to, url: url.href }, '12345')).status).toBe(403)
    }
    expect(await blob.exists('a/one', PDF)).toBeNull()
    expect((await send(to, '12345')).ok).toBe(true)
    expect((await send(to, '54321')).ok).toBe(false)
    expect(await blob.exists('a/one', PDF)).toBe(5)
    expect([...kept.keys()]).toEqual(['a/one.pdf'])
    await blob.remove('a/one')
    expect(kept.size).toBe(0)
  })
  it('opens for a few minutes, and only a pdf or a picture in the browser', async () => {
    const pdf = new URL(await blob.downloadUrl('a/one', 'x.pdf', PDF)), zip = new URL(await blob.downloadUrl('a/two', 'x.zip', ZIP))
    expect([pdf.href.split('?')[0], pdf.searchParams.get('download')]).toEqual(['https://store1.private.blob.vercel-storage.com/a/one.pdf', null])
    expect(zip.searchParams.get('download')).toBe('1')
    expect((await fetch(pdf)).status).toBe(200)
    expect((await fetch(zip)).status).toBe(200)
    pdf.pathname = '/a/two.zip'
    expect((await fetch(pdf)).status).toBe(403)
    const { operations, validUntil } = JSON.parse(calls[0].body)
    expect(operations).toEqual(['get'])
    expect(validUntil - Date.now()).toBeLessThanOrEqual(5 * 60_000)
  })
  it('keeps and reads what our server has, always private', async () => {
    const data = Buffer.from([0xff, 0xd8, 0xff, 0, 10])
    await blob.write('a/photo-1', 'image/jpeg', data)
    expect([...kept].map(([name, { type }]) => [name, type])).toEqual([['a/photo-1.jpg', 'image/jpeg']])
    expect([await blob.read('a/photo-1', 'image/jpeg'), await blob.read('a/photo-2', 'image/jpeg')]).toEqual([data, null])
    await blob.remove('a/photo-1')
    expect(kept.size).toBe(0)
  })
  it('keeps the daily copies apart from the companies, and lists all of them', async () => {
    const copies = blobCopies({ BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_store1_secret' })!
    expect(blobCopies({})).toBeNull()
    await blob.write('a/photo-1', 'image/jpeg', Buffer.from('x'))
    for (const n of [1, 2, 3]) await copies.write(`copies/${n}`, Buffer.from('one'))
    expect(await copies.list()).toEqual([1, 2, 3].map((n) => ({ name: `copies/${n}`, size: 3 })))
    expect([await copies.read('copies/2'), await copies.read('copies/9')]).toEqual([Buffer.from('one'), null])
    await copies.remove(['copies/1', 'copies/3'])
    expect([...kept.keys()]).toEqual(['a/photo-1.jpg', 'copies/2'])
  })
  it('speaks the same version as the installed library', async () => {
    const to = await blob.uploadUrl('a/one', PDF, 5)
    expect(to.headers['x-api-version']).toBe(calls[0].headers.get('x-api-version'))
  })
})

describe('/api/file', () => {
  const pool = new pg.Pool({ connectionString: inject('url') })
  const auth = { site, emailOf: async (h: Headers) => h.get('x-email') }
  const files = createFileApi(pool, auth, disk, () => now)
  const work = createWorkApi(pool, auth, () => now, disk)
  const elena = 'elena@example.com', marta = 'marta@example.com', ivan = 'ivan@example.com', otra = 'otra@example.com'
  type As = string | [email: string, company: string]
  const call = (as: As, method: string, query = '', body?: unknown, api = files, headers = {}) => {
    const [email, company] = typeof as === 'string' ? [as] : as
    return api(new Request(`${site}/api/file${query}`, { method, headers: { ...(email && { 'x-email': email }), ...(company && { 'x-company': company }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers }, ...(body !== undefined && { body: JSON.stringify(body) }) }))
  }
  const paper = { id: 'f1', job: 'o1', folder: 'plans', name: 'Plano.pdf', type: PDF, size: 5, private: false }
  const start = async (as: As, change: object = {}) => (await (await call(as, 'POST', '', { ...paper, ...change })).json()) as Started
  const confirm = (as: As, id = 'f1') => call(as, 'PUT', `?id=${id}`)
  const open = (as: As, id = 'f1') => call(as, 'GET', `?id=${id}`)
  const add = async (as: As, change: object = {}) => {
    const { upload } = await start(as, change)
    await put(upload!, '12345')
    return confirm(as, (change as { id?: string }).id)
  }
  const stored = async (company = 'main') => (await load(pool, company)).files
  const rows = async (...ids: string[]) => (await stored()).filter((f) => ids.includes(f.id)).map((f) => f.id)
  /** A company of its own, with the ids of the example and an owner nobody else knows. */
  const other = (s = seed(today)): State => ({ ...s, people: s.people.map((p) => ({ ...p, email: p.id === 'elena' ? otra : null })), files: [], notes: [], links: [] })

  beforeEach(async () => {
    await pool.query('truncate companies cascade')
    for (const [id, state] of Object.entries<State>({ main: { ...seed(today), files: [] }, two: other() })) {
      await addCompany(pool, { id, name: id })
      await locked(pool, id, async (db) => save(db, id, await load(db, id), state))
      for (const f of ['f1', 'f2', 'f3']) await disk.remove(`${id}/${f}`)
    }
  })
  afterAll(() => pool.end())

  it('keeps a file, and only then shows it', async () => {
    const { upload } = await start(marta)
    expect((await stored())[0]).toMatchObject({ id: 'f1', name: 'Plano.pdf', type: PDF, size: 5, by: 'marta', ready: false })
    expect((await confirm(marta)).status).toBe(409)
    expect((await open(marta)).status).toBe(404)
    await put(upload!, '12345')
    expect((await open(elena)).status).toBe(404)
    const reply = (await (await confirm(marta)).json()) as Reply
    expect(reply.view.files).toMatchObject([{ id: 'f1', ready: true }])
    const r = await open(elena)
    expect([r.status, r.headers.get('cache-control')]).toEqual([302, 'no-store'])
    expect(await (await see(r.headers.get('location')!)).text()).toBe('12345')
  })
  it('saves once when the phone repeats every step', async () => {
    const [a, b] = await Promise.all([start(marta), start(marta)])
    await put(a.upload!, '12345')
    expect((await put(b.upload!, '12345')).status).toBe(409)
    await Promise.all([confirm(marta), confirm(marta)])
    expect(await start(marta)).toEqual({ upload: null })
    const s = await load(pool, 'main')
    expect(s.files).toHaveLength(1)
    expect(s.notes.filter((n) => n.data?.code === 'file' && n.data.file === 'f1')).toHaveLength(1)
  })
  it('does not accept half a file, and lets it begin again', async () => {
    const { upload } = await start(marta)
    await put(upload!, '123')
    expect((await confirm(marta)).status).toBe(409)
    await put((await start(marta)).upload!, '12345')
    expect((await confirm(marta)).status).toBe(200)
  })
  it('refuses the crew of another job, private folders and files of the business', async () => {
    expect(await start(ivan, { job: 'o6' })).toEqual({ upload: null, problem: 'notAllowed' })
    for (const change of [{ folder: 'contracts' }, { private: true }, { job: null }, { job: 'nothing' }]) expect((await start(marta, change)).problem).toBe('notAllowed')
    expect(await stored()).toEqual([])
  })
  it('does not let anybody else finish, replace or open it', async () => {
    const { upload } = await start(marta, { job: 'o6' })
    await put(upload!, '12345')
    for (const who of [ivan, elena]) expect(((await (await confirm(who)).json()) as Reply).problem).toBe('gone')
    expect((await start(ivan, { job: 'o6' })).problem).toBe('gone')
    await confirm(marta)
    expect((await open(ivan)).status).toBe(404)
    expect((await open('')).status).toBe(401)
    await add(elena, { id: 'f2', folder: 'contracts', private: true })
    expect((await open(elena, 'f2')).status).toBe(302)
    expect((await open(marta, 'f2')).status).toBe(404)
  })
  it('hides from the crew what an owner sends about money, whatever the phone says', async () => {
    await add(elena, { id: 'f2', name: 'Receipt.jpg', type: 'image/jpeg', folder: 'photos' })
    expect((await stored()).find((f) => f.id === 'f2')).toMatchObject({ private: true })
    expect([(await open(elena, 'f2')).status, (await open(marta, 'f2')).status]).toEqual([302, 404])
  })
  it('keeps two companies apart, even with the same id', async () => {
    await add(marta)
    expect((await open(otra)).status).toBe(404)
    expect((await open([otra, 'main'])).status).toBe(401)
    expect((await confirm([marta, 'two'])).status).toBe(401)
    expect(((await (await confirm(otra)).json()) as Reply).problem).toBe('gone')
    const { upload } = await start(otra)
    expect((await put(upload!, 'other')).status).toBe(200)
    await confirm(otra)
    const text = async (who: string) => (await see((await open(who)).headers.get('location')!)).text()
    expect([await text(marta), await text(otra)]).toEqual(['12345', 'other'])
    await call(otra, 'POST', '', { do: 'removeFile', id: 'f1' }, work)
    expect([await disk.exists('two/f1', PDF), await disk.exists('main/f1', PDF)]).toEqual([null, 5])
  })
  it('refuses a page, a drawing with a program, an empty file and one that is too big', async () => {
    for (const name of ['a.html', 'a.svg', 'a.pdf.svg', 'a.exe', 'pdf']) expect((await start(elena, { name, type: PDF })).problem).toBe('fileType')
    for (const size of [0, MAX_FILE + 1]) expect((await start(elena, { size })).problem).toBe('fileSize')
    for (const change of [{ name: 'a\r\nb.pdf' }, { name: '../a.pdf' }, { size: 1.5 }, { size: -1 }, { folder: 'x' }, { id: '../x' }, { ready: true }]) expect((await call(elena, 'POST', '', { ...paper, ...change })).status).toBe(400)
  })
  it('takes the type from the name, whatever the phone says', async () => {
    const { upload } = await start(elena, { name: 'Página.pdf', type: 'text/html' })
    expect(upload!.headers['content-type']).toBe(PDF)
    expect((await put(upload!, '<svg>', { 'content-type': 'image/svg+xml' })).status).toBe(415)
  })
  it('holds the limit of the company with two uploads at once', async () => {
    await start(elena, { id: 'f3' })
    await pool.query(`update files set size = $1 where id = 'f3'`, [MAX_COMPANY - 9])
    const both = await Promise.all([start(elena), start(elena, { id: 'f2' })])
    expect(both.map((r) => r.problem).sort()).toEqual(['full', undefined])
    expect(await stored()).toHaveLength(2)
    expect((await start(otra)).problem).toBeUndefined()
  })
  it('counts the photos of visits and the other companies in the same limit', async () => {
    const photo = (company: string, size: number) => pool.query(`insert into photos (company, id, visit, size, key, stored) values ($1, 'p', 'v3', $2, 'x', now())`, [company, size])
    await photo('main', MAX_COMPANY - 9)
    expect([(await start(elena)).problem, (await start(elena, { id: 'f2' })).problem]).toEqual([undefined, 'full'])
    await photo('two', MAX_STORE - MAX_COMPANY)
    expect((await start(otra)).problem).toBe('full')
  })
  it('forgets what never arrived after a day, and leaves the rest', async () => {
    const { upload } = await start(marta)
    await put(upload!, '12345')
    await add(marta, { id: 'f2' })
    now += 25 * 3600_000
    expect(((await (await confirm(marta)).json()) as Reply).problem).toBe('gone')
    await start(marta, { id: 'f3' })
    expect(await rows('f1', 'f2', 'f3')).toEqual(['f2', 'f3'])
    expect([await disk.exists('main/f1', PDF), await disk.exists('main/f2', PDF)]).toEqual([null, 5])
  })
  it('removes the stored file with its row', async () => {
    await add(marta)
    await call(ivan, 'POST', '', { do: 'removeFile', id: 'f1' }, work)
    expect(await disk.exists('main/f1', PDF)).toBe(5)
    await call(marta, 'POST', '', { do: 'removeFile', id: 'f1' }, work)
    expect([await disk.exists('main/f1', PDF), (await stored()).length]).toEqual([null, 0])
  })
  it('refuses another website and an unknown method', async () => {
    for (const method of ['POST', 'PUT']) expect((await call(elena, method, '?id=f1', paper, files, { origin: 'https://evil.example' })).status).toBe(403)
    expect((await call(elena, 'DELETE', '?id=f1')).status).toBe(405)
  })
  it('says when there is no storage, and the rest keeps working', async () => {
    const off = createFileApi(pool, auth, null, () => now)
    expect(await (await call(marta, 'GET')).json()).toEqual({ on: true })
    expect(await (await call(marta, 'GET', '', undefined, off)).json()).toEqual({ on: false })
    expect((await call('', 'GET', '', undefined, off)).status).toBe(401)
    expect((await call(marta, 'POST', '', paper, off)).status).toBe(503)
    expect(await stored()).toEqual([])
  })
  it('says nothing about a storage that fails', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    const down = { ...disk, uploadUrl: () => Promise.reject(new Error('SECRET')) }
    const r = await call(marta, 'POST', '', paper, createFileApi(pool, auth, down, () => now))
    expect([r.status, await r.text()]).toEqual([500, '{"error":"server"}'])
    quiet.mockRestore()
    expect((await start(marta)).upload).not.toBeNull()
  })
})
