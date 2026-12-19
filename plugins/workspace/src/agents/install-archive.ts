/** Reading the one executable member out of a gzipped tar release asset (Goose and other single-binary archives). */

import { gunzipSync } from 'node:zlib'

const BLOCK = 512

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

/**
 * Extract `member` from a `.tar.gz` archive, returning only that regular file's bytes. Supports the ustar name/prefix fields and GNU long
 * names; other members are skipped without being written anywhere.
 * @throws Error when the archive is not gzip/tar, is truncated, or has no such regular file.
 */
export function unpackTarGz(bytes: Uint8Array, member: string): Uint8Array {
  const tar = gunzipSync(bytes)
  const wanted = memberName(member)
  if (wanted === '' || wanted.split('/').includes('..')) throw new Error(`invalid archive member: ${member}`)
  let offset = 0
  let longName: string | undefined
  while (offset + BLOCK <= tar.length) {
    const header = tar.subarray(offset, offset + BLOCK)
    if (header.every(byte => byte === 0)) break
    const name = cString(header.subarray(0, 100))
    const prefix = cString(header.subarray(345, 500))
    const size = parseOctal(header.subarray(124, 136))
    const type = String.fromCharCode(header[156] ?? 0)
    const dataStart = offset + BLOCK
    if (dataStart + size > tar.length) throw new Error('the tar archive is truncated')
    const data = tar.subarray(dataStart, dataStart + size)
    offset = dataStart + Math.ceil(size / BLOCK) * BLOCK
    if (type === 'L') {
      longName = cString(data)
      continue
    }
    const raw = longName ?? (prefix === '' ? name : `${prefix}/${name}`)
    longName = undefined
    const isFile = type === '0' || type === '\0'
    if (isFile && memberName(raw) === wanted) return Uint8Array.from(data)
  }
  throw new Error(`the archive does not contain ${member}`)
}
