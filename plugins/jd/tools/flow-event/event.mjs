#!/usr/bin/env node
// Appends one timestamped feature-flow event to <paths.data>/flow-events.jsonl for the flow-view pane.
// Usage: node event.mjs --feature <ID> --phase <phase> --event <event> [--step <text>] [--note <text>] [--repo <path>]
//        node event.mjs --event lock-<kind> --resource <name> --who <label> [--wait-ms <n>] [--held-ms <n>] [--feature <ID>]
//        node event.mjs --event run --kind <kind> --selection <text> --start <ISO> [--end <ISO>] --result <result>
//                       [--passed <n>] [--failed <n>] [--skipped <n>] [--feature <ID>] [--phase <phase>] [--step <text>]
//        node event.mjs --event run --kind <kind> --selection <text> [--feature <ID>] [--step <text>] --wrap -- <command...>
import { appendFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { constants } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProjectConfig } from '../../shared/project-config.mjs';

export const PHASES = ['idea', 'brief', 'build', 'verify', 'acceptance', 'rework', 'done', 'stopped'];
export const EVENTS = ['start', 'pass', 'fail', 'wait', 'resume', 'stop', 'done'];
export const LOCK_EVENTS = ['lock-wait', 'lock-acquire', 'lock-release', 'lock-timeout', 'lock-clear'];
export const RUN_KINDS = ['own', 'impact', 'targeted', 'gate', 'nightly', 'release'];
export const RUN_RESULTS = ['pass', 'fail', 'env-blocker', 'blocked', 'empty'];
const RUN_TEXT = ['kind', 'selection', 'start', 'end', 'result'];
const COUNTS = ['wait-ms', 'held-ms', 'passed', 'failed', 'skipped'];
const OPTIONS = ['repo', 'feature', 'phase', 'step', 'event', 'note', 'resource', 'who', ...RUN_TEXT, ...COUNTS];

export function localIso(date = new Date()) {
  const p = (n) => String(Math.abs(Math.trunc(n))).padStart(2, '0');
  const off = -date.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}T${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}${sign}${p(off / 60)}:${p(off % 60)}`;
}

export function parseArgs(argv) {
  const o = { repo: process.cwd() };
  const sep = argv.indexOf('--');
  const own = sep < 0 ? argv : argv.slice(0, sep);
  const wrap = own.includes('--wrap');
  const pairs = own.filter((a) => a !== '--wrap');
  for (let i = 0; i < pairs.length; i += 2) {
    const k = pairs[i].replace(/^--/, '');
    const v = pairs[i + 1];
    if (!OPTIONS.includes(k)) throw new Error(`unknown option --${k}`);
    if (v === undefined) throw new Error(`missing value for --${k}`);
    o[k] = v;
  }
  if (!o.event) throw new Error('--event is required');
  const all = [...EVENTS, ...LOCK_EVENTS, 'run'];
  if (!all.includes(o.event)) throw new Error(`--event must be one of ${all.join(', ')}`);
  if (sep >= 0 && !wrap) throw new Error('a command after -- needs --wrap');
  if (wrap) {
    if (o.event !== 'run') throw new Error('--wrap works only with --event run');
    o.command = argv.slice(sep + 1);
    if (sep < 0 || !o.command.length) throw new Error('--wrap needs a command after --');
    for (const k of ['start', 'end', 'result']) if (o[k] !== undefined) throw new Error(`--${k} is measured by --wrap; leave it out`);
  }
  const required = LOCK_EVENTS.includes(o.event) ? ['resource', 'who'] : o.event === 'run' ? (wrap ? ['kind'] : ['kind', 'start', 'result']) : ['feature', 'phase'];
  for (const k of required) if (!o[k]) throw new Error(`--${k} is required`);
  if (o.kind && !RUN_KINDS.includes(o.kind)) throw new Error(`--kind must be one of ${RUN_KINDS.join(', ')}`);
  if (o.result && !RUN_RESULTS.includes(o.result)) throw new Error(`--result must be one of ${RUN_RESULTS.join(', ')}`);
  for (const k of ['start', 'end']) {
    if (o[k] !== undefined && Number.isNaN(Date.parse(o[k]))) throw new Error(`--${k} must be an ISO date and time`);
  }
  if (o.phase && !PHASES.includes(o.phase)) throw new Error(`--phase must be one of ${PHASES.join(', ')}`);
  for (const k of COUNTS) {
    if (o[k] !== undefined && !/^\d+$/.test(o[k])) throw new Error(`--${k} must be a whole number`);
  }
  o.repo = resolve(o.repo);
  return o;
}

export function eventsFile(repo, config) {
  return join(repo, config.paths?.data || 'project-board/data', 'flow-events.jsonl');
}

export function buildEvent(o, now = new Date()) {
  const ev = { ts: localIso(now) };
  if (o.feature) ev.feature = o.feature;
  if (o.phase) ev.phase = o.phase;
  ev.event = o.event;
  if (o.step) ev.step = o.step;
  if (o.note) ev.note = o.note;
  if (o.resource) ev.resource = o.resource;
  if (o.who) ev.who = o.who;
  for (const k of RUN_TEXT) if (o[k]) ev[k] = o[k];
  if (o.event === 'run' && !ev.end) ev.end = localIso(now);
  for (const k of COUNTS) if (o[k] !== undefined && o[k] !== null) ev[k.replace('-', '_')] = Number(o[k]);
  return ev;
}

export function appendEvent(repo, config, ev) {
  const file = eventsFile(repo, config);
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${JSON.stringify(ev)}\n`);
  return file;
}

function launch(command) {
  if (command.length === 1) return spawnSync(command[0], { stdio: 'inherit', shell: true });
  return spawnSync(command[0], command.slice(1), { stdio: 'inherit' });
}

export function exitCodeOf(r) {
  if (r.error) return 127;
  if (r.status !== null && r.status !== undefined) return r.status;
  return 128 + (constants.signals[r.signal] ?? 0);
}

export function runWrapped(o, config, { spawn = launch, now = () => new Date() } = {}) {
  const started = now();
  const r = spawn(o.command);
  const ended = now();
  const exitCode = exitCodeOf(r);
  const result = r.error ? 'env-blocker' : exitCode === 0 ? 'pass' : 'fail';
  const note = o.note ?? (r.error ? `could not start ${o.command[0]}: ${r.error.message}` : undefined);
  const ev = buildEvent({ ...o, start: localIso(started), end: localIso(ended), result, note }, ended);
  ev.exit_code = exitCode;
  ev.duration_ms = ended - started;
  appendEvent(o.repo, config, ev);
  return { ev, exitCode };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const o = parseArgs(process.argv.slice(2));
    const { config } = loadProjectConfig(o.repo);
    if (o.command) {
      const { ev, exitCode } = runWrapped(o, config);
      console.error(`flow-event: ${JSON.stringify(ev)}`);
      process.exit(exitCode);
    }
    const ev = buildEvent(o);
    appendEvent(o.repo, config, ev);
    console.log(JSON.stringify(ev));
  } catch (e) {
    console.error(`flow-event: ${e.message}`);
    process.exit(1);
  }
}
