/** Streaming reader for the one executable regular file in a gzipped tar release asset (Goose and other single-binary archives). */

import { once } from 'node:events'
import { createReadStream, createWriteStream } from 'node:fs'
import { chmod } from 'node:fs/promises'
import { finished } from 'node:stream/promises'
import { createGunzip } from 'node:zlib'

const BLOCK = 512
const MAX_LONG_NAME = 64 * 1024

function cString(bytes: Uint8Array): string {
  const end = bytes.indexOf(0)
  return Buffer.from(end === -1 ? bytes : bytes.subarray(0, end)).toString('utf8')
}

function parseOctal(bytes: Uint8Array): number {
  const text = cString(bytes).trim()
  if (text === '') return 0
  if (!/^[0-7]+$/u.test(text)) throw new Error('the tar header has an invalid size')
  return Number.parseInt(text, 8)
}

function memberName(name: string): string {
  return name.replace(/^(?:\.\/)+/u, '')
}

/** Pulls exact header/long-name bytes and streams skipped or selected member bytes without keeping the archive in memory. */
class TarReader {
  private readonly iterator: AsyncIterator<Uint8Array>
  private buffer: Buffer = Buffer.alloc(0)
  private ended = false

  constructor(chunks: AsyncIterable<Uint8Array>) {
    this.iterator = chunks[Symbol.asyncIterator]()
  }

  private async pull(): Promise<boolean> {
    if (this.ended) return false
    const next = await this.iterator.next()
    if (next.done === true) {
      this.ended = true
      return false
    }
    if (next.value.length === 0) return true
    const chunk = Buffer.isBuffer(next.value) ? next.value : Buffer.from(next.value)
    this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk])
    return true
  }

  /** A 512-byte header block, or null at a clean end of stream. */
  async readBlock(): Promise<Buffer | null> {
    if (this.buffer.length === 0 && !await this.pull()) return null
    return await this.readExact(BLOCK)
  }

  async readExact(count: number): Promise<Buffer> {
    while (this.buffer.length < count) {
      if (!await this.pull()) throw new Error('the tar archive is truncated')
    }
    const bytes = this.buffer.subarray(0, count)
    this.buffer = this.buffer.subarray(count)
    return bytes
  }

  async readAtMost(max: number): Promise<Buffer> {
    while (this.buffer.length === 0) {
      if (!await this.pull()) return Buffer.alloc(0)
    }
    const bytes = this.buffer.subarray(0, Math.min(max, this.buffer.length))
    this.buffer = this.buffer.subarray(bytes.length)
    return bytes
  }

  async skip(count: number): Promise<void> {
    let left = count
    while (left > 0) {
      if (this.buffer.length === 0 && !await this.pull()) throw new Error('the tar archive is truncated')
      const take = Math.min(left, this.buffer.length)
      this.buffer = this.buffer.subarray(take)
      left -= take
    }
  }
}

async function writeMember(reader: TarReader, size: number, padding: number, destinationPath: string): Promise<void> {
  const output = createWriteStream(destinationPath, { flags: 'wx', mode: 0o600 })
  const completion = finished(output)
  completion.catch(() => {})
  try {
    await once(output, 'open')
    let remaining = size
    while (remaining > 0) {
      const chunk = await reader.readAtMost(remaining)
      if (chunk.length === 0) throw new Error('the tar archive is truncated')
      remaining -= chunk.length
      if (!output.write(chunk)) await once(output, 'drain')
    }
    if (padding > 0) await reader.skip(padding)
    output.end()
    await completion
    await chmod(destinationPath, 0o600)
  } catch (cause) {
    output.destroy()
    await completion.catch(() => {})
    throw cause
  }
}

async function streamMember(input: AsyncIterable<Uint8Array>, wanted: string, destinationPath: string): Promise<void> {
  const reader = new TarReader(input)
  let longName: string | undefined
  while (true) {
    const header = await reader.readBlock()
    if (header === null) break
    if (header.every(byte => byte === 0)) break
    const name = cString(header.subarray(0, 100))
    const prefix = cString(header.subarray(345, 500))
    const size = parseOctal(header.subarray(124, 136))
    const padded = Math.ceil(size / BLOCK) * BLOCK
    const type = String.fromCharCode(header[156] ?? 0)
    if (type === 'L') {
      if (size > MAX_LONG_NAME) throw new Error('the tar long name is too long')
      const data = await reader.readExact(size)
      await reader.skip(padded - size)
      longName = cString(data)
      continue
    }
    const raw = longName ?? (prefix === '' ? name : `${prefix}/${name}`)
    longName = undefined
    const isRegularFile = type === '0' || type === '\0'
    if (isRegularFile && memberName(raw) === wanted) {
      await writeMember(reader, size, padded - size, destinationPath)
      return
    }
    if (padded > 0) await reader.skip(padded)
  }
  throw new Error(`the archive does not contain ${wanted}`)
}

/**
 * Extract one regular file `member` from a `.tar.gz` archive on disk into `destinationPath` (0600), streaming both the gzip
 * decompression and the tar member bytes. Only that regular file is written; links, directories and other members are skipped.
 * @throws Error when the archive is not gzip/tar, is truncated, or has no such regular file.
 */
export async function unpackTarGz(sourcePath: string, member: string, destinationPath: string): Promise<void> {
  const wanted = memberName(member)
  if (wanted === '' || wanted.split('/').includes('..')) throw new Error(`invalid archive member: ${member}`)
  const source = createReadStream(sourcePath)
  const gunzip = createGunzip()
  source.on('error', error => { gunzip.destroy(error) })
  source.pipe(gunzip)
  try {
    await streamMember(gunzip as AsyncIterable<Uint8Array>, wanted, destinationPath)
  } finally {
    source.destroy()
    gunzip.destroy()
  }
}
