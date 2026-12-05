import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eventsIn, readEvents, renderRunTables, summarizeRuns, summarizeWaits } from './summary.mjs';

const EVENTS = [
  { ts: '2026-12-01T10:00:00Z', feature: 'F-1', phase: 'build', event: 'start', step: 'T-001' },
  { ts: '2026-12-01T10:30:00Z', feature: 'F-1', event: 'run', kind: 'own', selection: 'F-1-S1', start: '2026-12-01T10:20:00Z', end: '2026-12-01T10:30:00Z', result: 'pass', passed: 1, failed: 0, skipped: 0 },
  { ts: '2026-12-01T12:00:00Z', feature: 'F-1', event: 'run', kind: 'gate', selection: 'gate suite + F-1', start: '2026-12-01T11:00:00Z', end: '2026-12-01T12:00:00Z', result: 'fail', passed: 40, failed: 2, skipped: 1 },
  { ts: '2026-12-02T03:00:00Z', event: 'run', kind: 'nightly', start: '2026-12-02T01:00:00Z', end: '2026-12-02T03:00:00Z', result: 'env-blocker' },
  { ts: '2026-12-01T10:20:00Z', feature: 'F-1', event: 'lock-acquire', resource: 'emulator', who: 'T-001', wait_ms: 600000 },
  { ts: '2026-12-01T11:00:00Z', feature: 'F-2', event: 'lock-acquire', resource: 'emulator', who: 'T-009', wait_ms: 1800000 },
  { ts: '2026-12-01T11:05:00Z', feature: 'F-2', event: 'lock-timeout', resource: 'emulator', who: 'T-010', wait_ms: 300000 },
  { ts: '2026-12-01T11:06:00Z', event: 'lock-acquire', resource: 'db', who: 'qa-runner', wait_ms: 0 },
  { ts: '2026-12-01T11:07:00Z', event: 'lock-release', resource: 'db', who: 'qa-runner', held_ms: 1000 }
];

test('summarizeRuns totals duration per feature and keeps the longest run', () => {
  const r = summarizeRuns(EVENTS);
  assert.equal(r.total.runs, 3);
  assert.equal(r.total.failed, 2);
  assert.equal(r.total.ms, (10 + 60 + 120) * 60e3);
  assert.equal(r.total.longest.kind, 'nightly');
  assert.deepEqual(r.byFeature.map((f) => [f.feature, f.runs, f.ms / 60e3]), [['(no feature)', 1, 120], ['F-1', 2, 70]]);
  assert.equal(r.byFeature[1].longest.selection, 'gate suite + F-1');
});

test('summarizeWaits adds acquire and timeout waits per resource and per feature', () => {
  const w = summarizeWaits(EVENTS);
  assert.equal(w.total.waits, 4);
  assert.equal(w.total.ms, 2700000);
  assert.deepEqual(w.byResource.map((r) => [r.resource, r.waits, r.ms, r.longestMs, r.timeouts]), [
    ['emulator', 3, 2700000, 1800000, 1],
    ['db', 1, 0, 0, 0]
  ]);
  assert.deepEqual(w.byFeature.map((f) => [f.feature, f.ms]), [['F-2', 2100000], ['F-1', 600000], ['(no feature)', 0]]);
});

test('eventsIn keeps the window and readEvents skips torn lines', () => {
  assert.equal(eventsIn(EVENTS, Date.parse('2026-12-02T00:00:00Z')).length, 1);
  assert.equal(eventsIn(EVENTS, null, Date.parse('2026-12-01T10:25:00Z')).length, 2);
  const file = join(mkdtempSync(join(tmpdir(), 'summary-')), 'flow-events.jsonl');
  writeFileSync(file, `${JSON.stringify(EVENTS[1])}\n{"ts":\n`);
  assert.equal(readEvents(file).length, 1);
  assert.deepEqual(readEvents(join(file, 'missing')), []);
});

test('renderRunTables draws both sections, or says there is nothing', () => {
  const md = renderRunTables(summarizeRuns(EVENTS), summarizeWaits(EVENTS), (t) => `## ${t}`);
  assert.match(md, /## Test runs/);
  assert.match(md, /\| F-1 \| 2 \| 1 \| 70\.0 min \| 60\.0 min \(gate: gate suite \+ F-1\) \|/);
  assert.match(md, /\| Total \| 3 \| 2 \| 190\.0 min \| 120\.0 min \(nightly\) \|/);
  assert.match(md, /## Resource waits/);
  assert.match(md, /\| emulator \| 3 \| 1 \| 45\.0 min \| 30\.0 min \|/);
  assert.match(md, /\| F-2 \| 2 \| 35\.0 min \|/);
  const empty = renderRunTables(summarizeRuns([]), summarizeWaits([]));
  assert.match(empty, /^Test runs:\n\nNo run events in this window\./);
  assert.match(empty, /No lock events in this window\.$/);
});
