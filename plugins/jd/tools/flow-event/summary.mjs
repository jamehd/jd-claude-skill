// Test-run and resource-wait totals from flow events, shared by usage-report and flow-metrics.
import { existsSync, readFileSync } from 'node:fs';

export const NO_FEATURE = '(no feature)';

export function readEvents(file) {
  if (!existsSync(file)) return [];
  const out = [];
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { /* skip a torn line */ }
  }
  return out;
}

export function eventsIn(events, since = null, until = null) {
  return events.filter((ev) => {
    const t = Date.parse(ev.ts);
    return !Number.isNaN(t) && (since === null || t >= since) && (until === null || t <= until);
  });
}

function group(map, key, init) {
  if (!map.has(key)) map.set(key, init());
  return map.get(key);
}

export function summarizeRuns(events) {
  const total = { runs: 0, failed: 0, ms: 0, longest: null };
  const byFeature = new Map();
  for (const ev of events) {
    if (ev.event !== 'run') continue;
    const ms = Date.parse(ev.end) - Date.parse(ev.start);
    if (Number.isNaN(ms) || ms < 0) continue;
    const run = { ms, kind: ev.kind ?? '', selection: ev.selection ?? '', feature: ev.feature ?? NO_FEATURE, result: ev.result ?? '' };
    const f = group(byFeature, run.feature, () => ({ feature: run.feature, runs: 0, failed: 0, ms: 0, longest: null }));
    for (const t of [total, f]) {
      t.runs++;
      t.ms += ms;
      if (run.result !== 'pass') t.failed++;
      if (!t.longest || ms > t.longest.ms) t.longest = run;
    }
  }
  return { total, byFeature: [...byFeature.values()].sort((a, b) => b.ms - a.ms) };
}

export function summarizeWaits(events) {
  const total = { waits: 0, ms: 0 };
  const byResource = new Map();
  const byFeature = new Map();
  for (const ev of events) {
    if (ev.event !== 'lock-acquire' && ev.event !== 'lock-timeout') continue;
    const ms = Number(ev.wait_ms ?? 0);
    const r = group(byResource, ev.resource ?? '?', () => ({ resource: ev.resource ?? '?', waits: 0, ms: 0, longestMs: 0, timeouts: 0 }));
    const f = group(byFeature, ev.feature ?? NO_FEATURE, () => ({ feature: ev.feature ?? NO_FEATURE, waits: 0, ms: 0 }));
    for (const t of [total, r, f]) {
      t.waits++;
      t.ms += ms;
    }
    r.longestMs = Math.max(r.longestMs, ms);
    if (ev.event === 'lock-timeout') r.timeouts++;
  }
  const sorted = (m) => [...m.values()].sort((a, b) => b.ms - a.ms);
  return { total, byResource: sorted(byResource), byFeature: sorted(byFeature) };
}

export const minutes = (ms) => `${(ms / 60e3).toFixed(1)} min`;

const longestText = (l) => (l ? `${minutes(l.ms)} (${[l.kind, l.selection].filter(Boolean).join(': ')})` : '');

export function renderRunTables(runs, waits, heading = (title) => `${title}:`) {
  const out = [heading('Test runs'), ''];
  if (!runs.total.runs) out.push('No run events in this window.', '');
  else {
    out.push('| Feature | Runs | Not passed | Total | Longest |', '|---|---|---|---|---|');
    for (const f of runs.byFeature) out.push(`| ${f.feature} | ${f.runs} | ${f.failed} | ${minutes(f.ms)} | ${longestText(f.longest)} |`);
    out.push(`| Total | ${runs.total.runs} | ${runs.total.failed} | ${minutes(runs.total.ms)} | ${longestText(runs.total.longest)} |`, '');
  }
  out.push(heading('Resource waits'), '');
  if (!waits.total.waits) out.push('No lock events in this window.');
  else {
    out.push('| Resource | Acquires and timeouts | Timeouts | Total wait | Longest wait |', '|---|---|---|---|---|');
    for (const r of waits.byResource) out.push(`| ${r.resource} | ${r.waits} | ${r.timeouts} | ${minutes(r.ms)} | ${minutes(r.longestMs)} |`);
    out.push('', '| Feature | Waits | Total wait |', '|---|---|---|');
    for (const f of waits.byFeature) out.push(`| ${f.feature} | ${f.waits} | ${minutes(f.ms)} |`);
    out.push(`| Total | ${waits.total.waits} | ${minutes(waits.total.ms)} |`);
  }
  return out.join('\n');
}
