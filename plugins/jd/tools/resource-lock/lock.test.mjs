import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  acquire,
  commandLine,
  LockTimeoutError,
  lockRoot,
  parseArgs,
  parseDuration,
  paths,
  readHolder,
  release,
  renderStatus,
  status
} from './lock.mjs';

const CLI = fileURLToPath(new URL('./lock.mjs', import.meta.url));
const tmp = (prefix = 'lock-') => mkdtempSync(join(tmpdir(), prefix));

function deadPid() {
  return spawnSync(process.execPath, ['-e', '']).pid;
}

function fakeRepo(yaml = '') {
  const repo = tmp('lock-repo-');
  mkdirSync(join(repo, 'project-board'), { recursive: true });
  writeFileSync(join(repo, 'project-board', 'project.yaml'), yaml);
  return repo;
}

function events(repo) {
  const file = join(repo, 'project-board', 'data', 'flow-events.jsonl');
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
}

function runCli(args, opts = {}) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', ...opts });
}

test('parseDuration accepts units, combinations and bare seconds', () => {
  assert.equal(parseDuration('90s'), 90e3);
  assert.equal(parseDuration('1h30m'), 5400e3);
  assert.equal(parseDuration('250ms'), 250);
  assert.equal(parseDuration('45'), 45e3);
  assert.throws(() => parseDuration('soon'), /invalid duration/);
  assert.throws(() => parseDuration('5x'), /invalid duration/);
});

test('parseArgs checks commands, names and the run separator', () => {
  const o = parseArgs(['run', 'emulator', '--who', 'T-1', '--timeout', '10m', '--', 'task', 'e2e']);
  assert.equal(o.command, 'run');
  assert.equal(o.resource, 'emulator');
  assert.equal(o.timeoutMs, 600e3);
  assert.deepEqual(o.args, ['task', 'e2e']);
  assert.equal(parseArgs(['status']).resource, undefined);
  assert.equal(parseArgs(['release', 'emu', '--who', 'x', '--force']).force, true);
  assert.throws(() => parseArgs(['grab', 'emu']), /command must be one of/);
  assert.throws(() => parseArgs(['acquire', 'emu']), /--who is required/);
  assert.throws(() => parseArgs(['acquire', '--who', 'x']), /needs a resource/);
  assert.throws(() => parseArgs(['acquire', '../etc', '--who', 'x']), /invalid resource name/);
  assert.throws(() => parseArgs(['run', 'emu', '--who', 'x']), /needs a command/);
  assert.throws(() => parseArgs(['acquire', 'emu', '--who', 'x', '--', 'ls']), /only run/);
  assert.throws(() => parseArgs(['acquire', 'emu', '--who', 'x', '--pid', 'me']), /process id/);
});

test('commandLine keeps one argument as is and quotes the rest per platform', () => {
  assert.equal(commandLine(['task test:e2e -- --only A,B']), 'task test:e2e -- --only A,B');
  assert.equal(commandLine(['node', 'a b.js', '--x=1'], 'win32'), 'node "a b.js" --x=1');
  assert.equal(commandLine(['echo', "it's"], 'linux'), `echo 'it'\\''s'`);
});

test('lockRoot uses the git common dir, shared by every worktree', () => {
  const repo = tmp('lock-git-');
  execFileSync('git', ['init', '-q', repo]);
  assert.equal(lockRoot(repo), join(repo, '.git', 'jd-locks'));
  execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'x']);
  const tree = join(tmp('lock-wt-'), 'wt');
  execFileSync('git', ['-C', repo, 'worktree', 'add', '-q', tree]);
  assert.equal(lockRoot(tree), join(repo, '.git', 'jd-locks'));
  const plain = tmp('lock-plain-');
  assert.equal(lockRoot(plain), join(plain, '.jd', 'locks'));
  assert.equal(lockRoot(plain, join(plain, 'x')), join(plain, 'x'));
});

test('acquire, status, timeout for a second waiter, release', async () => {
  const root = tmp();
  const seen = [];
  const held = await acquire({ root, resource: 'emu', who: 'A', emit: (e) => seen.push(e) });
  assert.equal(readHolder(root, 'emu').who, 'A');
  assert.deepEqual(seen.map((e) => e.event), ['lock-acquire']);
  await assert.rejects(
    acquire({ root, resource: 'emu', who: 'B', timeoutMs: 150, pollMs: 20, emit: (e) => seen.push(e) }),
    LockTimeoutError
  );
  assert.deepEqual(seen.map((e) => e.event), ['lock-acquire', 'lock-wait', 'lock-timeout']);
  assert.ok(seen[2].wait_ms >= 150);
  const rows = status(root, []);
  assert.equal(rows[0].holder.who, 'A');
  assert.equal(rows[0].queue.length, 0);
  assert.match(renderStatus(rows), /^emu: held by A/);
  assert.throws(() => release({ root, resource: 'emu', who: 'B' }), /held by A, not B/);
  const done = release({ root, resource: 'emu', who: 'A', emit: (e) => seen.push(e) });
  assert.equal(done.token, held.token);
  assert.equal(seen.at(-1).event, 'lock-release');
  assert.equal(readHolder(root, 'emu'), null);
  assert.equal(release({ root, resource: 'emu', who: 'A' }), null);
});

test('waiters are served in arrival order, one at a time', async () => {
  const root = tmp();
  await acquire({ root, resource: 'emu', who: 'holder' });
  const order = [];
  const take = async (who) => {
    await acquire({ root, resource: 'emu', who, pollMs: 10 });
    order.push(who);
  };
  const first = take('first');
  await new Promise((r) => setTimeout(r, 30));
  const second = take('second');
  await new Promise((r) => setTimeout(r, 30));
  const queue = status(root, [])[0].queue.map((t) => t.who);
  assert.deepEqual(queue, ['first', 'second']);
  release({ root, resource: 'emu', who: 'holder' });
  await first;
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(order, ['first']);
  release({ root, resource: 'emu', who: 'first' });
  await second;
  assert.deepEqual(order, ['first', 'second']);
});

test('a holder whose process is gone is cleared with a warning', async () => {
  const root = tmp();
  const p = paths(root, 'emu');
  mkdirSync(p.dir, { recursive: true });
  writeFileSync(p.holder, JSON.stringify({ who: 'crashed', pid: deadPid(), host: hostname(), since: new Date().toISOString() }));
  const warnings = [];
  const seen = [];
  await acquire({ root, resource: 'emu', who: 'next', pollMs: 10, warn: (m) => warnings.push(m), emit: (e) => seen.push(e) });
  assert.match(warnings.join('\n'), /cleared stale lock on emu held by crashed/);
  assert.deepEqual(seen.map((e) => e.event), ['lock-clear', 'lock-acquire']);
  assert.equal(readHolder(root, 'emu').who, 'next');
});

test('a holder without a live process expires after its own stale limit', async () => {
  const root = tmp();
  const p = paths(root, 'emu');
  mkdirSync(p.dir, { recursive: true });
  const old = new Date(Date.now() - 10 * 60e3);
  writeFileSync(p.holder, JSON.stringify({ who: 'other-host', pid: 1, host: 'elsewhere', since: old.toISOString(), stale_ms: 5 * 60e3 }));
  utimesSync(p.holder, old, old);
  await acquire({ root, resource: 'emu', who: 'next', pollMs: 10, warn: () => {} });
  assert.equal(readHolder(root, 'emu').who, 'next');

  release({ root, resource: 'emu', who: 'next' });
  writeFileSync(p.holder, JSON.stringify({ who: 'fresh', pid: null, host: 'elsewhere', since: new Date().toISOString(), stale_ms: 5 * 60e3 }));
  await assert.rejects(acquire({ root, resource: 'emu', who: 'late', timeoutMs: 100, pollMs: 10, warn: () => {} }), LockTimeoutError);
});

test('a dead waiter ahead in the queue is skipped', async () => {
  const root = tmp();
  const p = paths(root, 'emu');
  mkdirSync(p.queue, { recursive: true });
  writeFileSync(join(p.queue, '000000000000001-1-aaaaaa.json'), JSON.stringify({ who: 'ghost', pid: deadPid(), host: hostname(), since: new Date(1).toISOString() }));
  const warnings = [];
  await acquire({ root, resource: 'emu', who: 'me', pollMs: 10, timeoutMs: 2000, warn: (m) => warnings.push(m) });
  assert.match(warnings.join('\n'), /removed dead waiter ghost/);
});

test('run holds the lock for the command, passes its exit code and always releases', () => {
  const repo = fakeRepo('resources: [emu]\n');
  const dir = join(repo, 'locks');
  const script = join(repo, 'exit7.js');
  writeFileSync(script, 'process.exit(7)');
  const r = runCli(['run', 'emu', '--who', 'T-9', '--feature', 'F-1', '--repo', repo, '--dir', dir, '--', process.execPath, script]);
  assert.equal(r.status, 7, r.stderr);
  assert.equal(readHolder(dir, 'emu'), null);
  const kinds = events(repo).map((e) => [e.event, e.resource, e.who, e.feature]);
  assert.deepEqual(kinds, [['lock-acquire', 'emu', 'T-9', 'F-1'], ['lock-release', 'emu', 'T-9', 'F-1']]);
  assert.equal(typeof events(repo)[1].held_ms, 'number');
});

test('concurrent run commands never overlap', async () => {
  const repo = fakeRepo();
  const dir = join(repo, 'locks');
  const log = join(repo, 'log.txt');
  const script = join(repo, 'work.js');
  writeFileSync(script, [
    "const fs = require('fs');",
    'const [log, who] = process.argv.slice(2);',
    "fs.appendFileSync(log, 'start ' + who + '\\n');",
    "setTimeout(() => fs.appendFileSync(log, 'end ' + who + '\\n'), 150);"
  ].join('\n'));
  const one = (who) => new Promise((done) => {
    const child = spawn(process.execPath, [CLI, 'run', 'emu', '--who', who, '--repo', repo, '--dir', dir, '--poll', '20ms', '--', process.execPath, script, log, who]);
    child.on('exit', (code) => done(code));
  });
  const codes = await Promise.all(['a', 'b', 'c'].map(one));
  assert.deepEqual(codes, [0, 0, 0]);
  const lines = readFileSync(log, 'utf8').trim().split('\n');
  assert.equal(lines.length, 6);
  for (let i = 0; i < 6; i += 2) {
    assert.match(lines[i], /^start /);
    assert.equal(lines[i + 1], lines[i].replace('start', 'end'));
  }
  assert.equal(events(repo).filter((e) => e.event === 'lock-acquire').length, 3);
});

test('the CLI refuses resources missing from project.yaml and shows status', () => {
  const repo = fakeRepo('resources: [emu]\n');
  const dir = join(repo, 'locks');
  const bad = runCli(['acquire', 'printer', '--who', 'x', '--repo', repo, '--dir', dir]);
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /not in project.yaml resources/);
  assert.equal(runCli(['acquire', 'emu', '--who', 'T-1', '--repo', repo, '--dir', dir]).status, 0);
  const shown = runCli(['status', '--repo', repo, '--dir', dir]);
  assert.match(shown.stdout, /emu: held by T-1 \(pid - on /);
  const json = JSON.parse(runCli(['status', 'emu', '--format', 'json', '--repo', repo, '--dir', dir]).stdout);
  assert.equal(json[0].holder.who, 'T-1');
  const timeout = runCli(['acquire', 'emu', '--who', 'T-2', '--timeout', '200ms', '--poll', '20ms', '--repo', repo, '--dir', dir]);
  assert.equal(timeout.status, 3);
  assert.equal(runCli(['release', 'emu', '--who', 'T-1', '--repo', repo, '--dir', dir]).status, 0);
  assert.match(runCli(['status', '--repo', repo, '--dir', dir]).stdout, /^emu: free/);
});
