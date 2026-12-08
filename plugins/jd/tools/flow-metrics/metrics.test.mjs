import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeProjectDir } from '../usage-report/usage.mjs';
import { statusDates, postMergeFixes, findBranch, mentionsId, parseApprovedAt, summarize, renderMarkdown, countReasons, usageTotals, windowEnd, featureUsage, buildRows } from './metrics.mjs';

let hasGit = true;
try { execFileSync('git', ['--version'], { stdio: 'ignore' }); } catch { hasGit = false; }
const gitTest = hasGit ? test : test.skip;

function git(repo, args, date) {
  const env = { ...process.env };
  if (date) { env.GIT_COMMITTER_DATE = date; env.GIT_AUTHOR_DATE = date; }
  return execFileSync('git', ['-C', repo, ...args], { env, encoding: 'utf8' });
}

function newRepo() {
  const repo = mkdtempSync(join(tmpdir(), 'flow-metrics-'));
  git(repo, ['init', '-q', '-b', 'main']);
  git(repo, ['config', 'user.email', 't@example.com']);
  git(repo, ['config', 'user.name', 't']);
  git(repo, ['config', 'commit.gpgsign', 'false']);
  return repo;
}

function commit(repo, file, content, message, date) {
  mkdirSync(join(repo, file, '..'), { recursive: true });
  writeFileSync(join(repo, file), content);
  git(repo, ['add', file]);
  git(repo, ['commit', '-q', '-m', message], date);
}

gitTest('finds acceptance and done dates', () => {
  const repo = newRepo();
  const f = 'features/FND-9/feature.md';
  commit(repo, f, '---\nstatus: building\n---\n', 'start', '2026-01-01T10:00:00+00:00');
  commit(repo, f, '---\nstatus: acceptance\n---\n', 'accept', '2026-01-02T11:00:00+00:00');
  commit(repo, f, '---\nstatus: done\n---\n', 'done', '2026-01-03T12:00:00+00:00');
  assert.deepEqual(statusDates(repo, f), {
    acceptanceAt: '2026-01-02T11:00:00Z',
    doneAt: '2026-01-03T12:00:00Z',
  });
});

gitTest('returns nulls when a status was never reached', () => {
  const repo = newRepo();
  const f = 'features/FND-9/feature.md';
  commit(repo, f, '---\nstatus: building\n---\n', 'start', '2026-01-01T10:00:00+00:00');
  assert.deepEqual(statusDates(repo, f), { acceptanceAt: null, doneAt: null });
});

gitTest('counts fix commits after merge', () => {
  const repo = newRepo();
  commit(repo, 'a.txt', '1', 'fix(x): FND-9 early', '2026-01-01T00:00:00+00:00');
  commit(repo, 'a.txt', '2', 'feat: FND-9 merge', '2026-01-02T00:00:00+00:00');
  commit(repo, 'a.txt', '3', 'fix(x): FND-9 thing', '2026-01-03T00:00:00+00:00');
  commit(repo, 'a.txt', '4', 'fix(x): FND-8 other', '2026-01-04T00:00:00+00:00');
  assert.equal(postMergeFixes(repo, 'main', 'FND-9', '2026-01-02T00:00:00+00:00'), 1);
  assert.equal(postMergeFixes(repo, 'main', 'FND-9', null), 0);
});

test('summarizes per version', () => {
  const row = (id, pluginVersion, hours, extra = {}) => ({
    id, pluginVersion, hoursToAcceptance: hours,
    briefRevisions: [{}], reworks: [{}, {}], stops: [], postMergeFixes: 1, ...extra,
  });
  const out = summarize([row('A', '0.39.0', 10), row('B', '0.39.0', 30), row('C', 'before-0.39', null)]);
  const v = out.find((s) => s.pluginVersion === '0.39.0');
  assert.equal(v.features, 2);
  assert.equal(v.medianHoursToAcceptance, 20);
  assert.equal(v.briefRevisions, 2);
  assert.equal(v.reworks, 4);
  assert.equal(v.postMergeFixes, 2);
  assert.equal(out.find((s) => s.pluginVersion === 'before-0.39').medianHoursToAcceptance, null);
});

test('renders both tables', () => {
  const rows = [{
    id: 'FND-9', title: 'T', status: 'done', pluginVersion: '0.39.0', tier: 'low',
    hoursToAcceptance: 5, briefRevisions: [], reworks: [], stops: [], postMergeFixes: 0,
    featureFixAttempts: 0, usage: null,
  }];
  const md = renderMarkdown({ rows, summary: summarize(rows) });
  assert.match(md, /\| FND-9 \|/);
  assert.match(md, /\| 0\.39\.0 \|/);
  assert.match(md, /## Test runs/);
  assert.match(md, /No run events/);
});

test('renders test runs and resource waits per feature from flow events', () => {
  const events = [
    { ts: '2026-01-01T10:00:00Z', feature: 'FND-9', event: 'run', kind: 'gate', selection: 'gate suite', start: '2026-01-01T09:00:00Z', end: '2026-01-01T10:00:00Z', result: 'fail' },
    { ts: '2026-01-01T08:00:00Z', feature: 'FND-9', event: 'lock-acquire', resource: 'emulator', who: 'T-1', wait_ms: 360000 }
  ];
  const md = renderMarkdown({ rows: [], summary: [], events });
  assert.match(md, /## Test runs/);
  assert.match(md, /\| FND-9 \| 1 \| 1 \| 60\.0 min \| 60\.0 min \(gate: gate suite\) \|/);
  assert.match(md, /## Resource waits/);
  assert.match(md, /\| FND-9 \| 1 \| 6\.0 min \|/);
});

gitTest('does not match a longer id in post-merge fixes', () => {
  const repo = newRepo();
  commit(repo, 'a.txt', '1', 'feat: merge', '2026-01-01T00:00:00+00:00');
  commit(repo, 'a.txt', '2', 'fix: FND-10 other', '2026-01-02T00:00:00+00:00');
  assert.equal(postMergeFixes(repo, 'main', 'FND-1', '2026-01-01T00:00:00+00:00'), 0);
  assert.equal(mentionsId('fix(x): FND-1 thing', 'FND-1'), true);
});

gitTest('picks the exact feature branch', () => {
  const repo = newRepo();
  commit(repo, 'a.txt', '1', 'init', '2026-01-01T00:00:00+00:00');
  git(repo, ['branch', 'feat/FND-10-y']);
  git(repo, ['branch', 'feat/FND-1-x']);
  assert.equal(findBranch(repo, 'FND-1'), 'feat/FND-1-x');
  assert.equal(findBranch(repo, 'FND-2'), null);
});

test('treats a date-only approvedAt as local midnight', () => {
  assert.equal(parseApprovedAt('2026-11-13'), new Date(2026, 10, 13).getTime());
});

test('counts reasons per slug, splitting comma-separated cells', () => {
  const counts = countReasons([{
    briefRevisions: [{ reason: 'wrong-scope' }],
    reworks: [{ reason: 'missed-requirement, ux-wording' }, { reason: '' }],
    stops: [{ reason: 'environment' }, { reason: 'mystery' }],
  }]);
  assert.equal(counts['wrong-scope'], 1);
  assert.equal(counts['missed-requirement'], 1);
  assert.equal(counts['ux-wording'], 1);
  assert.equal(counts.environment, 1);
  assert.equal(counts.other, 1);
  assert.equal(counts.defect, 0);
});

test('renders reasons by version and hours to done', () => {
  const rows = [
    { id: 'A', title: 'T', status: 'done', pluginVersion: '0.39.0', tier: '', hoursToAcceptance: 5, hoursToDone: 10, briefRevisions: [{ reason: 'defect' }], reworks: [], stops: [], postMergeFixes: 0, featureFixAttempts: 0, usage: null },
    { id: 'B', title: 'T', status: 'done', pluginVersion: '0.39.0', tier: '', hoursToAcceptance: 5, hoursToDone: 20, briefRevisions: [], reworks: [{ reason: 'defect,wrong-scope' }], stops: [], postMergeFixes: 0, featureFixAttempts: 0, usage: null },
  ];
  const summary = summarize(rows);
  assert.equal(summary[0].medianHoursToDone, 15);
  const md = renderMarkdown({ rows, summary });
  assert.match(md, /## Reasons by plugin version/);
  assert.match(md, /\| Plugin \| missed-requirement \| wrong-scope \| wrong-assumption \| quality-budget \| ux-wording \| defect \| environment \| test-harness \| other \|/);
  assert.match(md, /\| 0\.39\.0 \| 0 \| 1 \| 0 \| 0 \| 0 \| 2 \| 0 \| 0 \| 0 \|/);
  assert.match(md, /Hours to done/);
  assert.match(md, /\| 10\.0 \|/);
});

test('usage totals split fresh input from cache reads like usage-report', () => {
  const t = usageTotals([{ input: 10, cacheWrite: 5, cacheRead: 100, output: 7 }, { input: 1, cacheWrite: 0, cacheRead: 50, output: 3 }]);
  assert.deepEqual(t, { tokensIn: 16, tokensCacheRead: 150, tokensOut: 10 });
});

test('usage window ends at done, else at the last branch commit', () => {
  assert.equal(windowEnd('2026-01-03T00:00:00Z', '2026-01-02T00:00:00Z'), '2026-01-03T00:00:00Z');
  assert.equal(windowEnd(null, '2026-01-02T00:00:00Z'), '2026-01-02T00:00:00Z');
});

gitTest('featureUsage ends the window at doneAt and splits fresh input from cache reads', () => {
  const repo = newRepo();
  commit(repo, 'a.txt', '0', 'init', '2026-01-01T00:00:00+00:00');
  git(repo, ['checkout', '-q', '-b', 'feat/FND-7-x']);
  commit(repo, 'a.txt', '1', 'work', '2026-01-02T00:00:00+00:00');
  commit(repo, 'a.txt', '2', 'more', '2026-01-04T00:00:00+00:00');
  const projectsDir = mkdtempSync(join(tmpdir(), 'flow-metrics-proj-'));
  const dir = join(projectsDir, encodeProjectDir(repo));
  mkdirSync(dir, { recursive: true });
  const msg = (id, ts, usage) => JSON.stringify({ type: 'assistant', timestamp: ts, message: { id, usage } });
  writeFileSync(join(dir, 's.jsonl'), [
    msg('m1', '2026-01-02T12:00:00Z', { input_tokens: 10, cache_creation_input_tokens: 5, cache_read_input_tokens: 100, output_tokens: 7 }),
    msg('m2', '2026-01-03T12:00:00Z', { input_tokens: 1, cache_creation_input_tokens: 2, cache_read_input_tokens: 50, output_tokens: 3 }),
    msg('m3', '2026-01-03T20:00:00Z', { input_tokens: 1000, cache_creation_input_tokens: 1000, cache_read_input_tokens: 1000, output_tokens: 1000 }),
  ].join(String.fromCharCode(10)) + String.fromCharCode(10));
  assert.deepEqual(featureUsage(repo, 'main', 'FND-7', projectsDir, '2026-01-03T13:00:00Z'), { tokensIn: 18, tokensCacheRead: 150, tokensOut: 10 });
  const open = featureUsage(repo, 'main', 'FND-7', projectsDir, null);
  assert.equal(open.tokensIn, 2018);
});

gitTest('a merged feature whose branch is gone takes tokens from the report Total row', () => {
  const repo = newRepo();
  commit(repo, 'features/OP-05/feature.md', '---\nid: OP-05\nstatus: done\napprovedAt: 2026-01-01\n---\n', 'done', '2026-01-02T00:00:00+00:00');
  commit(repo, 'features/OP-05/report.md', '## Time and cost\n\n| Step | Wall time | Agent time | Tokens in (cache read) | Tokens out |\n|---|---|---|---|---|\n| Total | 36 h | 33.3 h | 154.4M | 0.5M |\n', 'report', '2026-01-02T00:00:00+00:00');
  const projectsDir = mkdtempSync(join(tmpdir(), 'flow-metrics-proj-'));
  const [row] = buildRows(repo, { paths: { features: 'features' }, git: { main: 'main' } }, projectsDir);
  assert.deepEqual(row.usage, { tokensIn: null, tokensCacheRead: 154.4e6, tokensOut: 0.5e6 });
  assert.match(renderMarkdown({ rows: [{ ...row, briefRevisions: [], reworks: [], stops: [] }], summary: [] }), /\|  \| 154\.4M \| 0\.5M \|/);
});
