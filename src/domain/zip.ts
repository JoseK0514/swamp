// A small zip file, in the browser and on the server. Every computer and phone opens one without another program.

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n })
const crc32 = (bytes: Uint8Array) => { let c = ~0; for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0 }
const smaller = async (bytes: Uint8Array<ArrayBuffer>) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())
/** Numbers of two and four bytes, the small end first. */
const fields = (...all: [size: 2 | 4, value: number][]) => {
  const view = new DataView(new ArrayBuffer(all.reduce((n, [size]) => n + size, 0)))
  let at = 0
  for (const [size, value] of all) { if (size === 2) view.setUint16(at, value, true); else view.setUint32(at, value, true); at += size }
  return new Uint8Array(view.buffer)
}

/** `day` is the date that each file shows. Names have only plain letters. */
export async function zip(files: { name: string; text: string }[], day: string): Promise<Uint8Array<ArrayBuffer>> {
  const [y, m, d] = day.split('-').map(Number), date = ((y - 1980) << 9) | (m << 5) | d
  const parts: Uint8Array<ArrayBuffer>[] = [], list: Uint8Array<ArrayBuffer>[] = []
  const sizeOf = (all: Uint8Array[]) => all.reduce((n, p) => n + p.length, 0)
  for (const file of files) {
    const name = new TextEncoder().encode(file.name), whole = new TextEncoder().encode(file.text), data = await smaller(whole)
    // Version 2.0, names in UTF-8, deflate, midnight of that day.
    const about: [2 | 4, number][] = [[2, 20], [2, 0x800], [2, 8], [2, 0], [2, date], [4, crc32(whole)], [4, data.length], [4, whole.length], [2, name.length], [2, 0]]
    list.push(fields([4, 0x02014b50], [2, 20], ...about, [2, 0], [2, 0], [2, 0], [4, 0], [4, sizeOf(parts)]), name)
    parts.push(fields([4, 0x04034b50], ...about), name, data)
  }
  const end = fields([4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, sizeOf(list)], [4, sizeOf(parts)], [2, 0])
  return new Uint8Array(await new Blob([...parts, ...list, end]).arrayBuffer())
}
