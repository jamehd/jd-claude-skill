import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { conventionsOff, decide, sleepProblem } from './sleep-guard.mjs'

const HOOK = fileURLToPath(new URL('./sleep-guard.mjs', import.meta.url))

function repo(yaml = 'project: x\n') {
  const root = mkdtempSync(path.join(tmpdir(), 'sleep-guard-'))
  mkdirSync(path.join(root, 'project-board'), { recursive: true })
  mkdirSync(path.join(root, 'backend', 'cmd'), { recursive: true })
  writeFileSync(path.join(root, 'project-board', 'project.yaml'), yaml)
  return root
}

test('sleepProblem flags polling loops and long sleeps, not short pauses or other commands', () => {
  assert.equal(sleepProblem('for i in $(seq 1 115); do grep -q DONE out && break; sleep 10; done'), 'a loop that sleeps to poll')
  assert.equal(sleepProblem('until curl -s localhost:8080; do sleep 2; done'), 'a loop that sleeps to poll')
  assert.equal(sleepProblem('while ($true) { if (Test-Path x) { break }; Start-Sleep -Seconds 5 }'), 'a loop that sleeps to poll')
  assert.equal(sleepProblem('git worktree prune; sleep 120; go build ./...'), 'a 120 s sleep')
  assert.equal(sleepProblem('Start-Sleep -Milliseconds 500; Get-Process'), null)
  assert.equal(sleepProblem('sleep 1; echo waiting'), null)
  assert.equal(sleepProblem('docker compose up -d && go test ./...'), null)
  assert.equal(sleepProblem('grep -rn "sleep" internal/'), null)
  assert.equal(sleepProblem(undefined), null)
})

test('conventionsOff reads hooks.conventions only inside the hooks section', () => {
  assert.equal(conventionsOff('hooks:\n  req_check: true\n  conventions: false\n'), true)
  assert.equal(conventionsOff('hooks:\n  conventions: true\n'), false)
  assert.equal(conventionsOff('other:\n  conventions: false\nhooks:\n  req_check: false\n'), false)
  assert.equal(conventionsOff('project: x\n'), false)
})

test('decide blocks only inside a feature-flow repository with the guard on', () => {
  const on = repo()
  const cwd = path.join(on, 'backend', 'cmd')
  const loop = { tool_input: { command: 'while true; do sleep 5; done' } }
  assert.match(decide({ ...loop, cwd }), /run_in_background/)
  assert.equal(decide({ ...loop, cwd: repo('hooks:\n  conventions: false\n') }), null)
  assert.equal(decide({ ...loop, cwd: mkdtempSync(path.join(tmpdir(), 'no-board-')) }), null)
})

test('the hook exits 2 with the reason on stderr, 0 otherwise', () => {
  const root = repo()
  const run = (command) => spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ tool_name: 'Bash', cwd: root, tool_input: { command } }),
    encoding: 'utf8'
  })
  const blocked = run('sleep 200; tail -5 out.log')
  assert.equal(blocked.status, 2)
  assert.match(blocked.stderr, /a 200 s sleep/)
  assert.equal(run('go test ./...').status, 0)
  const bad = spawnSync(process.execPath, [HOOK], { input: 'not json', encoding: 'utf8' })
  assert.equal(bad.status, 0)
})
