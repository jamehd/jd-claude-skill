import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildEvent, localIso, parseArgs } from './event.mjs';

const CLI = fileURLToPath(new URL('./event.mjs', import.meta.url));

test('localIso keeps local wall time and offset', () => {
  assert.match(localIso(new Date()), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
  const d = new Date('2026-11-24T09:12:03Z');
  assert.equal(Date.parse(localIso(d)), d.getTime());
});

test('parseArgs requires feature, phase and event and checks their values', () => {
  assert.throws(() => parseArgs(['--feature', 'F-1', '--phase', 'build']), /--event is required/);
  assert.throws(() => parseArgs(['--feature', 'F-1', '--phase', 'coding', '--event', 'start']), /--phase must be/);
  assert.throws(() => parseArgs(['--feature', 'F-1', '--phase', 'build', '--event', 'ok']), /--event must be/);
  assert.throws(() => parseArgs(['--colour', 'red']), /unknown option --colour/);
  assert.throws(() => parseArgs(['--feature']), /missing value for --feature/);
});

test('lock events need resource and who, not feature or phase', () => {
  assert.throws(() => parseArgs(['--event', 'lock-acquire', '--who', 'T-1']), /--resource is required/);
  assert.throws(() => parseArgs(['--event', 'lock-wait', '--resource', 'emu', '--who', 'T-1', '--wait-ms', '1.5']), /whole number/);
  const o = parseArgs(['--event', 'lock-acquire', '--resource', 'emu', '--who', 'T-1', '--wait-ms', '1500']);
  const ev = buildEvent(o, new Date(0));
  assert.deepEqual(Object.keys(ev), ['ts', 'event', 'resource', 'who', 'wait_ms']);
  assert.equal(ev.wait_ms, 1500);
  const withFeature = buildEvent(parseArgs(['--event', 'lock-release', '--resource', 'emu', '--who', 'T-1', '--feature', 'F-1', '--held-ms', '20']));
  assert.equal(withFeature.feature, 'F-1');
  assert.equal(withFeature.held_ms, 20);
});

test('run events carry kind, selection, start, end, result and counts', () => {
  assert.throws(() => parseArgs(['--event', 'run', '--kind', 'gate', '--result', 'pass']), /--start is required/);
  assert.throws(() => parseArgs(['--event', 'run', '--kind', 'smoke', '--start', '2026-12-01T10:00:00Z', '--result', 'pass']), /--kind must be/);
  assert.throws(() => parseArgs(['--event', 'run', '--kind', 'gate', '--start', 'noon', '--result', 'pass']), /ISO date/);
  assert.throws(() => parseArgs(['--event', 'run', '--kind', 'gate', '--start', '2026-12-01T10:00:00Z', '--result', 'green']), /--result must be/);
  const o = parseArgs(['--event', 'run', '--kind', 'impact', '--selection', 'A-S1,B-S2', '--start', '2026-12-01T10:00:00+07:00',
    '--result', 'fail', '--passed', '1', '--failed', '1', '--skipped', '0', '--feature', 'F-1', '--step', 'T-003']);
  const ev = buildEvent(o, new Date('2026-12-01T03:20:00Z'));
  assert.equal(ev.event, 'run');
  assert.equal(ev.kind, 'impact');
  assert.equal(ev.selection, 'A-S1,B-S2');
  assert.equal(Date.parse(ev.end) - Date.parse(ev.start), 20 * 60e3);
  assert.deepEqual([ev.passed, ev.failed, ev.skipped], [1, 1, 0]);
  assert.equal(ev.phase, undefined);
  const nightly = buildEvent(parseArgs(['--event', 'run', '--kind', 'nightly', '--start', '2026-12-01T01:00:00Z',
    '--end', '2026-12-01T02:00:00Z', '--result', 'env-blocker']));
  assert.equal(nightly.feature, undefined);
  assert.equal(nightly.end, '2026-12-01T02:00:00Z');
});

test('buildEvent omits empty optional fields', () => {
  const ev = buildEvent({ feature: 'F-1', phase: 'build', event: 'start' }, new Date(0));
  assert.deepEqual(Object.keys(ev), ['ts', 'feature', 'phase', 'event']);
  const full = buildEvent({ feature: 'F-1', phase: 'build', event: 'fail', step: 'build 7', note: 'gate red' });
  assert.equal(full.step, 'build 7');
  assert.equal(full.note, 'gate red');
});

test('the CLI appends one line per call under paths.data', () => {
  const repo = mkdtempSync(join(tmpdir(), 'flow-event-'));
  mkdirSync(join(repo, 'project-board'), { recursive: true });
  writeFileSync(join(repo, 'project-board', 'project.yaml'), 'paths:\n  data: board-data\n');
  const run = (...args) => execFileSync(process.execPath, [CLI, '--repo', repo, ...args], { encoding: 'utf8' });
  run('--feature', 'F-1', '--phase', 'brief', '--event', 'start');
  run('--feature', 'F-1', '--phase', 'build', '--event', 'start', '--step', 'build 1');
  const lines = readFileSync(join(repo, 'board-data', 'flow-events.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(lines.length, 2);
  assert.equal(lines[1].step, 'build 1');
});

test('the CLI defaults to project-board/data without project.yaml', () => {
  const repo = mkdtempSync(join(tmpdir(), 'flow-event-'));
  execFileSync(process.execPath, [CLI, '--repo', repo, '--feature', 'F-2', '--phase', 'done', '--event', 'done']);
  const text = readFileSync(join(repo, 'project-board', 'data', 'flow-events.jsonl'), 'utf8');
  assert.match(text, /"feature":"F-2"/);
});
