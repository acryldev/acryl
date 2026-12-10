// Counts only, no content: over every DSH session folder under a root, how many are at the format this build moves, how many plan, and why the
// rest are refused. Prints numbers and refusal reasons (fixed wording of this package), never a message, a path inside a session or a tool result.
//   node scripts/refusal-report.ts <root> [<root> ...]
import { existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { DshLogError, parseDshLog } from '../src/dsh-log.ts'
import { readDshSessionText } from '../src/dsh-files.ts'
import { planMove } from '../src/plan.ts'

const roots = process.argv.slice(2)
if (roots.length === 0) {
  console.error('usage: node scripts/refusal-report.ts <root> [<root> ...]')
  process.exit(2)
}

const isSessionFolder = (folder: string): boolean => readdirSync(folder).some((name) => /^session(\.v\d+)?\.jsonl(\.zstd)?$/.test(name))
function* sessionFolders(folder: string, depth: number): Generator<string> {
  if (depth > 9) return
  let names: string[]
  try {
    names = readdirSync(folder)
  } catch {
    return
  }
  if (isSessionFolder(folder)) yield folder
  for (const name of names) {
    if (name === 'node_modules' || name === '.git') continue
    const child = join(folder, name)
    try {
      if (statSync(child).isDirectory()) yield* sessionFolders(child, depth + 1)
    } catch {
      // A vanished or unreadable entry is not a session.
    }
  }
}

const count = (map: Map<string, number>, key: string): void => void map.set(key, (map.get(key) ?? 0) + 1)
const notFormat = new Map<string, number>()
const reasons = new Map<string, number>()
const leftHere = new Map<string, number>()
let sessions = 0
let planned = 0
let refused = 0
let needContinue = 0
let synthesized = 0
let turns = 0

for (const root of roots) {
  if (!existsSync(root)) {
    console.error(`no such folder: ${root}`)
    continue
  }
  for (const folder of sessionFolders(root, 0)) {
    sessions += 1
    let log
    try {
      log = parseDshLog(readDshSessionText(folder))
    } catch (error) {
      count(notFormat, error instanceof DshLogError ? error.message.replace(/\d+ of the session log/, 'N of the session log').replace(/ for the session log.*/, '') : 'unreadable')
      continue
    }
    const plan = planMove(log)
    if (plan.ok) {
      planned += 1
      turns += plan.turns.length
      synthesized += plan.synthesizedResults
      if (plan.continueSuggested) needContinue += 1
      for (const [key, n] of Object.entries(plan.leftHere)) leftHere.set(key, (leftHere.get(key) ?? 0) + n)
    } else {
      refused += 1
      // One session counts once per distinct reason, so the counts say how many sessions each reason keeps from moving.
      for (const reason of new Set(plan.refusals.map((refusal) => `${refusal.type}: ${refusal.reason.replace(/\b(the tool call) \S+/, '$1 X')}`))) count(reasons, reason)
    }
  }
}

const print = (title: string, map: Map<string, number>): void => {
  if (map.size === 0) return
  console.log(`${title}:`)
  for (const [key, n] of [...map].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(5)}  ${key}`)
}
console.log(`session folders: ${sessions}; moved as they are: ${planned} (${turns} turns, ${needContinue} stopped mid-work, ${synthesized} results synthesized); refused: ${refused}; not at this format or unreadable: ${[...notFormat.values()].reduce((a, b) => a + b, 0)}`)
print('not at this format or unreadable (sessions)', notFormat)
print('why sessions are refused (sessions per reason)', reasons)
print('what stays in the local log of the sessions that move (events)', leftHere)
