import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanName, sendFile, type SendOptions } from './files'

const upload = { url: 'https://storage.example/one', method: 'PUT', headers: { 'content-type': 'application/pdf' } }
const view = { today: '2026-06-15', view: {} }
const calls: string[] = []
let answers: Record<string, () => Response | Promise<Response>>
let sent: (r: FakeRequest) => void

/** Stands in for the browser's own request to the storage. */
class FakeRequest {
  status = 0
  upload: { onprogress?: (e: object) => void } = {}
  onloadend = () => {}
  open(method: string, url: string) { calls.push(`${method} ${url}`) }
  setRequestHeader() {}
  send() { queueMicrotask(() => sent(this)) }
  end(status: number) { this.status = status; this.onloadend() }
  abort() { this.end(0) }
}
const say = (body: unknown, status = 200) => () => Response.json(body, { status })
const send = (name = 'Plano.pdf', more: Partial<SendOptions> = {}, text = '12345') => sendFile(new File([text], name), { id: 'f1', job: 'o1', folder: 'plans', ...more })

beforeEach(() => {
  calls.length = 0
  answers = { 'POST /api/file': say({ upload }), 'PUT /api/file': say(view), 'POST /api/work': say(view) }
  sent = (r) => { r.upload.onprogress!({ lengthComputable: true, loaded: 2, total: 5 }); r.end(200) }
  vi.stubGlobal('XMLHttpRequest', FakeRequest)
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push(`${init.method} ${url}${init.body ? ` ${init.body}` : ''}`)
    return answers[`${init.method} ${url.split('?')[0]}`]()
  })
})
afterEach(() => { vi.unstubAllGlobals() })

describe('sending a file', () => {
  it('asks, sends it straight to the storage and confirms', async () => {
    const parts: number[] = []
    expect(await send('Plano.pdf', { folder: 'contracts', onProgress: (n) => parts.push(n) }).done).toEqual(view)
    expect(calls).toEqual([expect.stringMatching(/^POST \/api\/file .*"private":true/), 'PUT https://storage.example/one', 'PUT /api/file?id=f1'])
    expect(parts).toEqual([0.4, 1])
  })
  it('refuses a wrong type or size before asking anybody', async () => {
    expect([await send('a.svg').done, await send('a.pdf', {}, '').done]).toEqual(['fileType', 'fileSize'])
    expect(calls).toEqual([])
  })
  it('confirms a file that had arrived while its answer was lost', async () => {
    sent = (r) => r.end(400)
    expect(await send().done).toEqual(view)
  })
  it('says why it was not saved', async () => {
    answers['PUT /api/file'] = say({}, 409)
    expect(await send().done).toBe('notSent')
    sent = (r) => r.end(0)
    expect(await send().done).toBe('offline')
    for (const [status, why] of [[401, 'signed-out'], [400, 'input'], [503, 'noStorage'], [500, 'offline']] as const) {
      answers['POST /api/file'] = say({}, status)
      expect(await send().done).toBe(why)
    }
    answers['POST /api/file'] = say({ upload: null, problem: 'full' })
    expect(await send().done).toBe('full')
  })
  it('stops, and frees the place', async () => {
    sent = () => {}
    const sending = send()
    await vi.waitFor(() => expect(calls).toHaveLength(2))
    sending.stop()
    expect(await sending.done).toBe('stopped')
    expect(calls.at(-1)).toBe('POST /api/work {"do":"removeFile","id":"f1"}')
  })
  it('does nothing when it stops after the end', async () => {
    const sending = send()
    await sending.done
    sending.stop()
    expect(calls).toHaveLength(3)
  })
})

describe('cleanName', () => {
  it('joins accents, drops hidden signs and keeps the end of a long name', () => {
    expect(cleanName(' Pin\u0303ata/\u202egnp.exe\n1.pdf ')).toBe('Piñata--gnp.exe-1.pdf')
    expect(cleanName(`${'a'.repeat(300)}.xlsx`)).toMatch(/^a{195}\.xlsx$/)
  })
})
