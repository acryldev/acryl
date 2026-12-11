import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { constants, zstdCompressSync } from 'node:zlib'
import { afterEach, describe, expect, test } from 'vitest'
import { readDshSessionText } from '../src/dsh-files.ts'

const cleanup: string[] = []
afterEach(() => {
  for (const folder of cleanup.splice(0)) rmSync(folder, { recursive: true, force: true })
})
const session = (files: Record<string, string | Buffer>): string => {
  const folder = mkdtempSync(join(tmpdir(), 'dsh-files-'))
  cleanup.push(folder)
  mkdirSync(folder, { recursive: true })
  for (const [name, content] of Object.entries(files)) writeFileSync(join(folder, name), content)
  return folder
}
const header = (version: number): string => `${JSON.stringify({ type: 'session', version, id: 's' })}\n`

describe('reading the session folder DSH keeps', () => {
  test('the current generation as compressed frames, one frame per line batch', () => {
    const folder = session({ 'session.v4.jsonl.zstd': Buffer.concat([zstdCompressSync(Buffer.from(header(4))), zstdCompressSync(Buffer.from('{"type":"turn/start","data":{"turn":1}}\n'))]) })
    expect(readDshSessionText(folder)).toBe(`${header(4)}{"type":"turn/start","data":{"turn":1}}\n`)
  })
  test('many frames, big and small, are all read in order (Node itself stops after the first)', () => {
    const lines = Array.from({ length: 300 }, (_, index) => `${JSON.stringify({ type: 'user/message', data: { text: `line ${index} ${'x'.repeat(index * 7)}` } })}\n`)
    const frames = [zstdCompressSync(Buffer.from(header(4))), ...lines.map((line) => zstdCompressSync(Buffer.from(line))), zstdCompressSync(Buffer.from(lines.slice(0, 50).join('')), { params: { [constants.ZSTD_c_checksumFlag]: 1 } })]
    const folder = session({ 'session.v4.jsonl.zstd': Buffer.concat(frames) })
    expect(readDshSessionText(folder)).toBe(`${header(4)}${lines.join('')}${lines.slice(0, 50).join('')}`)
  })
  test('the current generation as plain lines', () => {
    expect(readDshSessionText(session({ 'session.v4.jsonl': header(4) }))).toBe(header(4))
  })
  test('an older generation next to the current one is not read: the highest wins', () => {
    const folder = session({ 'session.v3.jsonl': header(3), 'session.v4.jsonl': header(4) })
    expect(readDshSessionText(folder)).toBe(header(4))
  })
  test('a session that only has an older generation is refused by name: ACRYL migrates it when it opens it', () => {
    expect(() => readDshSessionText(session({ 'session.v3.jsonl.zstd': zstdCompressSync(Buffer.from(header(3))) }))).toThrow(/version 3/)
  })
  test('a folder with no session log, and a damaged frame, are refused', () => {
    expect(() => readDshSessionText(session({ 'notes.txt': 'x' }))).toThrow(/no session log/)
    expect(() => readDshSessionText(session({ 'session.v4.jsonl.zstd': Buffer.from('not zstd') }))).toThrow(/damaged/)
  })
})
