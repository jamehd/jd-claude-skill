#!/usr/bin/env node
// PreToolUse hook for Bash and PowerShell: refuses sleep-based polling in feature-flow repositories,
// because agents waiting this way burned turns and hid the end of long runs. Exit 2 blocks the call
// and shows the reason to the model. No-op outside a repository with project-board/project.yaml or
// when hooks.conventions is false.
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const LONG_SLEEP_SECONDS = 30

export function findConfig(start) {
  let dir = path.resolve(start)
  for (;;) {
    const file = path.join(dir, 'project-board', 'project.yaml')
    if (existsSync(file)) return file
    const parent = path.dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

export function conventionsOff(yamlText) {
  const section = /^hooks:[^\n]*\n((?:[ \t]+[^\n]*\n?|[ \t]*\n)*)/m.exec(yamlText)
  return !!section && /^[ \t]+conventions:[ \t]*false\b/m.test(section[1])
}

const SLEEP = /(?:^|[\s;&|(])(?:sleep|Start-Sleep)(?:\s+-(?:Seconds|s|Milliseconds|m))?\s+([0-9.]+)/gi
const LOOP = /(?:^|[\s;&|(])(?:for|while|until|do)\b|\bforeach\s*\(|\bwhile\s*\(/i

export function sleepProblem(command) {
  if (!command) return null
  const sleeps = [...command.matchAll(SLEEP)]
  if (!sleeps.length) return null
  if (LOOP.test(command)) return 'a loop that sleeps to poll'
  const seconds = sleeps.map((m) => {
    const n = Number(m[1])
    return /Milliseconds|-m\s/i.test(m[0]) ? n / 1000 : n
  })
  const longest = Math.max(...seconds)
  if (longest >= LONG_SLEEP_SECONDS) return `a ${longest} s sleep`
  return null
}

export const MESSAGE = (problem) =>
  `Blocked by the jd sleep guard: ${problem}. Start the long command with run_in_background and ` +
  'wait for its completion notice, or use the Monitor tool with an until-loop on the condition. ' +
  'Set hooks.conventions: false in project-board/project.yaml to turn this guard off.'

export function decide(input) {
  const command = input?.tool_input?.command
  const problem = sleepProblem(command)
  if (!problem) return null
  const config = findConfig(input?.cwd || process.cwd())
  if (!config) return null
  try {
    if (conventionsOff(readFileSync(config, 'utf8'))) return null
  } catch {
    return null
  }
  return MESSAGE(problem)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let raw = ''
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', (c) => { raw += c })
  process.stdin.on('end', () => {
    let reason = null
    try {
      reason = decide(JSON.parse(raw || '{}'))
    } catch {
      reason = null
    }
    if (reason) {
      process.stderr.write(reason + '\n')
      process.exit(2)
    }
    process.exit(0)
  })
}
