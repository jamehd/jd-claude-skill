import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeProjectDir, flowTotals, parseArgs, render, scanTranscript, stepOf } from './usage.mjs';

test('encodes a Windows repo path like Claude Code does', () => {
  assert.equal(encodeProjectDir('D:\\XStation\\SourceCode\\netbarbox_platform'), 'D--XStation-SourceCode-netbarbox-platform');
});

test('maps agent descriptions to steps', () => {
  assert.equal(stepOf(undefined), 'Coordinator');
  assert.equal(stepOf('Implement T-030 security hardening'), 'Plan and implement');
  assert.equal(stepOf('Security review FND-2 branch'), 'Reviews and audits');
  assert.equal(stepOf('FND-2 soak fix'), 'Verification and fixes');
  assert.equal(stepOf('Write the changelog'), 'Other agents');
});

test('counts each assistant message once and only inside the window', () => {
  const msg = (id, ts, out) => JSON.stringify({
    type: 'assistant', timestamp: ts,
    message: { id, usage: { input_tokens: 1, cache_read_input_tokens: 100, cache_creation_input_tokens: 10, output_tokens: out } },
  });
  const text = [
    msg('a', '2026-01-01T00:00:00Z', 5),
    msg('b', '2026-01-02T00:00:00Z', 7),
    msg('b', '2026-01-02T00:00:01Z', 7),
    'not json',
  ].join('\n');
  const r = scanTranscript(text, Date.parse('2026-01-01T12:00:00Z'), null);
  assert.deepEqual([r.calls, r.cacheRead, r.output], [1, 100, 7]);
});

test('test runs and resource waits come from flow events inside the window', () => {
  const repo = mkdtempSync(join(tmpdir(), 'usage-'));
  mkdirSync(join(repo, 'project-board', 'data'), { recursive: true });
  writeFileSync(join(repo, 'project-board', 'project.yaml'), 'project: x');
  writeFileSync(join(repo, 'project-board', 'data', 'flow-events.jsonl'), [
    { ts: '2026-01-01T10:00:00Z', feature: 'F-1', event: 'run', kind: 'gate', start: '2026-01-01T09:00:00Z', end: '2026-01-01T10:00:00Z', result: 'pass' },
    { ts: '2026-01-01T08:00:00Z', feature: 'F-1', event: 'lock-acquire', resource: 'emulator', who: 'T-1', wait_ms: 120000 },
    { ts: '2025-12-01T08:00:00Z', feature: 'F-0', event: 'lock-acquire', resource: 'emulator', who: 'T-0', wait_ms: 999000 }
  ].map((e) => JSON.stringify(e)).join(String.fromCharCode(10)));
  const totals = flowTotals(repo, Date.parse('2026-01-01T00:00:00Z'), null);
  assert.equal(totals.runs.total.runs, 1);
  assert.equal(totals.waits.total.ms, 120000);
  const row = { first: Date.parse('2026-01-01T08:00:00Z'), last: Date.parse('2026-01-01T10:00:00Z'), calls: 1, cacheRead: 1, cacheWrite: 0, input: 0, output: 0, description: 'Coordinator', step: 'Coordinator' };
  const md = render({ since: null, rows: [row], ...totals });
  assert.match(md, /Test runs:/);
  assert.match(md, /| F-1 | 1 | 0 | 60.0 min |/);
  assert.match(md, /Resource waits:/);
  assert.match(md, /| emulator | 1 | 0 | 2.0 min | 2.0 min |/);
});

test('rejects unknown options', () => {
  assert.throws(() => parseArgs(['--nope', 'x']), /unknown option/);
});
