/** Streaming reader for the one executable regular file in a gzipped tar release asset (Goose and other single-binary archives). */

import { once } from 'node:events'
import { createReadStream, createWriteStream } from 'node:fs'
import { chmod, mkdir } from 'node:fs/promises'
import { finished } from 'node:stream/promises'
import { createGunzip } from 'node:zlib'
import { dirname, isAbsolute, relative, resolve } from 'node:path'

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


/** One regular file a multi-file archive extracts; `executable` selects 0755 instead of 0644 after unpacking. */
export interface TarGzMember {
  readonly path: string
  readonly executable: boolean
}

/**
 * Extract the listed regular files from a `.tar.gz` archive on disk into `destinationDir`, streaming the archive and never
 * writing anything outside that folder. Unlisted members are ignored; link members and paths that leave the folder are refused;
 * directories are skipped; only the listed executables receive execute bits.
 * @throws Error when the archive is not gzip/tar, is truncated, has a link or unsafe path, or misses a listed member.
 */
export async function unpackTarGzMembers(sourcePath: string, members: readonly TarGzMember[], destinationDir: string): Promise<void> {
  const root = resolve(destinationDir)
  const wanted = new Map<string, TarGzMember>()
  for (const member of members) {
    const name = memberName(member.path)
    if (name === '' || name.startsWith('/') || name.split('/').some(part => part === '' || part === '.' || part === '..')) throw new Error(`invalid archive member: ${member.path}`)
    if (wanted.has(name)) throw new Error(`duplicate archive member: ${member.path}`)
    wanted.set(name, { ...member, path: name })
  }
  await mkdir(root, { recursive: true, mode: 0o755 })
  const source = createReadStream(sourcePath)
  const gunzip = createGunzip()
  source.on('error', error => { gunzip.destroy(error) })
  source.pipe(gunzip)
  const extracted = new Set<string>()
  try {
    const reader = new TarReader(gunzip as AsyncIterable<Uint8Array>)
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
      if (type === 'K') {
        if (padded > 0) await reader.skip(padded)
        continue
      }
      const raw = longName ?? (prefix === '' ? name : `${prefix}/${name}`)
      longName = undefined
      const normalized = memberName(raw)
      if (normalized.startsWith('/') || normalized.split('/').includes('..')) throw new Error(`the archive member ${raw} leaves the target folder`)
      if (type === '1' || type === '2') throw new Error(`the archive contains a link member: ${normalized}`)
      const spec = wanted.get(normalized)
      if (spec === undefined) {
        if (padded > 0) await reader.skip(padded)
        continue
      }
      const isRegular = type === '0' || type === '\0'
      if (!isRegular) throw new Error(`the archive member ${normalized} is not a regular file`)
      const destination = resolve(root, normalized)
      const offset = relative(root, destination)
      if (offset === '' || offset.startsWith('..') || isAbsolute(offset)) throw new Error(`the archive member ${normalized} leaves the target folder`)
      if (extracted.has(normalized)) throw new Error(`the archive contains ${normalized} twice`)
      await mkdir(dirname(destination), { recursive: true, mode: 0o755 })
      await writeMember(reader, size, padded - size, destination)
      extracted.add(normalized)
    }
  } finally {
    source.destroy()
    gunzip.destroy()
  }
  const missing = [...wanted.keys()].filter(name => !extracted.has(name))
  if (missing.length > 0) throw new Error(`the archive does not contain ${missing.join(', ')}`)
  for (const [name, spec] of wanted) await chmod(resolve(root, name), spec.executable ? 0o755 : 0o644)
}
