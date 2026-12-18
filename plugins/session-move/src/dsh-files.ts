/**
 * The files DSH keeps for one session: a folder holding one file per format generation (`session.v4.jsonl.zstd`, or `session.v4.jsonl` when
 * compression is off, older ones as `session.jsonl[.zstd]` and `session.vN.jsonl[.zstd]`). This reads the highest generation as text, read only;
 * it never writes, and it never migrates: a session that is not at the format this build moves is refused by name.
 */

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'
import { DshLogError, DSH_LOG_VERSION } from './dsh-log.ts'

/** `session.jsonl` is version 0; `session.vN.jsonl` is version N; either may end in `.zstd`. */
function generationOf(name: string): { version: number; compressed: boolean } | undefined {
  const match = /^session(?:\.v(\d+))?\.jsonl(\.zstd)?$/.exec(name)
  if (match === null) return undefined
  return { version: match[1] === undefined ? 0 : Number(match[1]), compressed: match[2] !== undefined }
}

export function readDshSessionText(folder: string): string {
  const found = readdirSync(folder).flatMap((name) => {
    const generation = generationOf(name)
    return generation === undefined ? [] : [{ name, ...generation }]
  })
  if (found.length === 0) throw new DshLogError('there is no session log in that folder')
  const newest = found.reduce((best, candidate) => (candidate.version > best.version ? candidate : best))
  if (String(newest.version) !== DSH_LOG_VERSION) {
    throw new DshLogError(`the session is stored as format version ${newest.version}; this build moves version ${DSH_LOG_VERSION}. Open the session in ACRYL once so DSH migrates it`)
  }
  const bytes = readFileSync(join(folder, newest.name))
  if (!newest.compressed) return bytes.toString('utf8')
  try {
    return zstdFrames(bytes).map((frame) => zstdDecompressSync(frame).toString('utf8')).join('')
  } catch {
    throw new DshLogError(`the session log ${newest.name} is damaged (its compressed frames do not decode)`)
  }
}

const ZSTD_MAGIC = 0xfd2fb528

/**
 * The independent frames of a concatenation of Zstandard frames, which is how DSH stores a log (one checksummed frame per batch of lines). Node's decoder
 * stops after the first frame, so the frames are cut apart here by reading each frame's header and block headers (RFC 8878 section 3.1.1); the bytes
 * of every frame are then decoded, and their checksums verified, by the decoder.
 */
export function zstdFrames(bytes: Buffer): Buffer[] {
  const frames: Buffer[] = []
  let at = 0
  while (at < bytes.length) {
    const start = at
    if (bytes.length - at < 4) throw new Error('truncated frame')
    const magic = bytes.readUInt32LE(at)
    if ((magic & 0xfffffff0) >>> 0 === 0x184d2a50) {
      // A skippable frame: 4 bytes of magic, 4 of length, then that many bytes. It holds nothing of the log.
      at += 8 + bytes.readUInt32LE(at + 4)
      continue
    }
    if (magic !== ZSTD_MAGIC) throw new Error('not a Zstandard frame')
    at += 4
    const descriptor = bytes[at++]!
    const fcsFlag = descriptor >>> 6
    const singleSegment = (descriptor & 0x20) !== 0
    const checksum = (descriptor & 0x04) !== 0
    const dictSize = [0, 1, 2, 4][descriptor & 0x03]!
    if (!singleSegment) at += 1
    at += dictSize
    at += fcsFlag === 0 ? (singleSegment ? 1 : 0) : [0, 2, 4, 8][fcsFlag]!
    for (;;) {
      if (bytes.length - at < 3) throw new Error('truncated block')
      const header = bytes[at]! | (bytes[at + 1]! << 8) | (bytes[at + 2]! << 16)
      at += 3
      const last = (header & 1) !== 0
      const type = (header >>> 1) & 3
      const size = header >>> 3
      at += type === 1 ? 1 : size
      if (last) break
    }
    if (checksum) at += 4
    if (at > bytes.length) throw new Error('truncated frame')
    frames.push(bytes.subarray(start, at))
  }
  return frames
}
