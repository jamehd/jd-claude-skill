import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFrontmatter, parseTable, parseFeature, parseReportUsage, parseTokens } from './parse.mjs';

const feature039 = `---
id: FND-3
title: "Wallet top-up"
status: done
approvedAt: 2026-11-01
featureFixAttempts: 2
pluginVersion: 0.39.0
---

Summary.

## Brief revisions

| Round | Date | Owner correction | Reason |
|---|---|---|---|
| 1 | 2026-11-02 | Add refund | missed-requirement |
| 2 | 2026-11-03 | Crash budget | quality-budget |

## Stops

| Date | Step | Reason | Counter |
|---|---|---|---|
| 2026-11-04 | build | environment | 1 |
`;

const brief = `| Field | Value |
|---|---|
| Risk tier | high — money |
`;

const report = `# Report

Rework history:

| Round | Date | Notes from owner | Reason | Change made |
|---|---|---|---|---|
| 1 | 2026-11-05 | Fix label | ux-wording | Reworded |
`;

test('parses a 0.39 feature', () => {
  const row = parseFeature({ feature: feature039, brief, report });
  assert.equal(row.id, 'FND-3');
  assert.equal(row.title, 'Wallet top-up');
  assert.equal(row.pluginVersion, '0.39.0');
  assert.equal(row.tier, 'high');
  assert.equal(row.featureFixAttempts, 2);
  assert.equal(row.briefRevisions.length, 2);
  assert.deepEqual(row.briefRevisions[0], { date: '2026-11-02', reason: 'missed-requirement' });
  assert.deepEqual(row.stops[0], { date: '2026-11-04', step: 'build', reason: 'environment' });
  assert.deepEqual(row.reworks[0], { round: '1', date: '2026-11-05', reason: 'ux-wording' });
});

test('tolerates a pre-0.39 feature', () => {
  const row = parseFeature({ feature: '---\nid: FND-1\ntitle: Old\nstatus: done\napprovedAt:\n---\nBody\n' });
  assert.equal(row.pluginVersion, 'before-0.39');
  assert.equal(row.tier, '');
  assert.equal(row.featureFixAttempts, 0);
  assert.deepEqual(row.briefRevisions, []);
  assert.deepEqual(row.reworks, []);
  assert.deepEqual(row.stops, []);
});

test('reads the rework table from the old template', () => {
  const old = 'Rework history:\n\n| Round | Date | Notes from owner | Change made |\n|---|---|---|---|\n| 1 | 2026-10-01 | Wrong colour | Fixed |\n';
  const row = parseFeature({ feature: '---\nid: X\n---\n', report: old });
  assert.deepEqual(row.reworks, [{ round: '1', date: '2026-10-01', reason: '' }]);
});

test('skips empty placeholder rows only', () => {
  const text = '## Stops\n\n| Date | Step | Reason | Counter |\n|---|---|---|---|\n|  |  |  |  |\n| 2026-01-01 | build | defect | 1 |\n';
  assert.equal(parseTable(text, 'Stops').length, 1);
});

test('parseFrontmatter strips quotes and parseTable returns [] when absent', () => {
  assert.equal(parseFrontmatter('---\ntitle: "A: b"\n---\n').title, 'A: b');
  assert.deepEqual(parseTable('nothing', 'Stops'), []);
});

const timeAndCost = (rows) => `## Time and cost

From \`tools/usage-report\`.

| Step | Wall time | Agent time | Tokens in (cache read) | Tokens out |
|---|---|---|---|---|
${rows}
`;

test('reads report usage from a plain Total row', () => {
  const report = timeAndCost('| Plan and implement | | 19.1 h | 472.8M | 1.6M |\n| Total | 120.4 h | 163.0 h | 854.6M | 3.0M |');
  assert.deepEqual(parseReportUsage(report), { tokensIn: null, tokensCacheRead: 854.6e6, tokensOut: 3.0e6 });
});

test('reads fresh input tokens from the (+N fresh) note', () => {
  const report = timeAndCost('| Plan and implement (coordinator) | 16.6 h (whole window) | 16.5 h | 59.7M | 0.1M |\n| Total | 16.6 h | 20.9 h | 62.2M (+1.4M fresh) | 0.1M |');
  assert.deepEqual(parseReportUsage(report), { tokensIn: 1.4e6, tokensCacheRead: 62.2e6, tokensOut: 0.1e6 });
});

test('reads a Total row with whole-hour wall time', () => {
  const report = timeAndCost('| Total | 36 h | 33.3 h | 154.4M | 0.5M |');
  assert.deepEqual(parseReportUsage(report), { tokensIn: null, tokensCacheRead: 154.4e6, tokensOut: 0.5e6 });
});

test('parseFeature carries report usage; no table gives null', () => {
  const report = timeAndCost('| Total | 13.0 h | 27.3 h | 434.9M (+8.8M fresh) | 1.6M |');
  assert.deepEqual(parseFeature({ feature: '---\nid: OP-02\n---\n', report }).usage, { tokensIn: 8.8e6, tokensCacheRead: 434.9e6, tokensOut: 1.6e6 });
  assert.equal(parseFeature({ feature: '---\nid: X\n---\n', report: '# Report\n' }).usage, null);
  assert.equal(parseReportUsage(timeAndCost('| Plan | | 1 h | 2M | 0.1M |')), null);
});

test('parseTokens handles k, M, B and plain numbers', () => {
  assert.equal(parseTokens('12.5k'), 12500);
  assert.equal(parseTokens('1.2B'), 1.2e9);
  assert.equal(parseTokens('1,234'), 1234);
  assert.equal(parseTokens(''), null);
});
