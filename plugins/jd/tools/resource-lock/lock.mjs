#!/usr/bin/env node
// Shared-resource lock with a FIFO queue, so agents on one machine take turns on a device or service.
// Usage: node lock.mjs acquire <resource> --who <label> [--timeout <dur>] [--stale <dur>] [--pid <pid>]
//        node lock.mjs release <resource> --who <label> [--force]
//        node lock.mjs status [<resource>] [--format md|json]
//        node lock.mjs run <resource> --who <label> [--timeout <dur>] [--stale <dur>] -- <command...>
// Common options: [--repo <path>] [--dir <lock dir>] [--feature <ID>] [--step <text>]
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { loadProjectConfig, RESOURCE_NAME } from '../../shared/project-config.mjs';
import { appendEvent, buildEvent } from '../flow-event/event.mjs';

export const COMMANDS = ['acquire', 'release', 'status', 'run'];
export const DEFAULT_STALE_MS = 2 * 3600e3;
export const TICKET_STALE_MS = 60e3;
const HEARTBEAT_MS = 30e3;
const VALUE_OPTIONS = ['who', 'repo', 'dir', 'timeout', 'stale', 'pid', 'feature', 'step', 'format', 'poll'];
const FLAG_OPTIONS = ['force'];

export class LockTimeoutError extends Error {
  constructor(message) {
    super(message);
    this.name = 'LockTimeoutError';
  }
}

const UNITS = { ms: 1, s: 1e3, m: 60e3, h: 3600e3, d: 86400e3 };

export function parseDuration(text) {
  const s = String(text ?? '').trim();
  if (/^\d+$/.test(s)) return Number(s) * 1e3;
  const parts = [...s.matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h|d)/g)];
  if (!parts.length || parts.map((p) => p[0]).join('') !== s) throw new Error(`invalid duration "${text}" (use e.g. 90s, 30m, 2h, 1h30m)`);
  return parts.reduce((ms, p) => ms + Number(p[1]) * UNITS[p[2]], 0);
}

export function formatDuration(ms) {
  const s = Math.max(0, Math.round(ms / 1e3));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${sec}s`;
  return `${sec}s`;
}

export function parseArgs(argv) {
  const sep = argv.indexOf('--');
  const head = sep >= 0 ? argv.slice(0, sep) : argv;
  const o = { command: head[0], repo: process.cwd(), format: 'md', force: false, args: sep >= 0 ? argv.slice(sep + 1) : [] };
  if (!COMMANDS.includes(o.command)) throw new Error(`command must be one of ${COMMANDS.join(', ')}`);
  for (let i = 1; i < head.length; i++) {
    const a = head[i];
    if (!a.startsWith('--')) {
      if (o.resource) throw new Error(`unexpected argument ${a}`);
      o.resource = a;
      continue;
    }
    const k = a.slice(2);
    if (FLAG_OPTIONS.includes(k)) { o[k] = true; continue; }
    if (!VALUE_OPTIONS.includes(k)) throw new Error(`unknown option --${k}`);
    const v = head[++i];
    if (v === undefined) throw new Error(`missing value for --${k}`);
    o[k] = v;
  }
  if (o.command !== 'status' && !o.resource) throw new Error(`${o.command} needs a resource name`);
  if (o.resource && !RESOURCE_NAME.test(o.resource)) throw new Error(`invalid resource name "${o.resource}"`);
  if (['acquire', 'release', 'run'].includes(o.command) && !o.who) throw new Error('--who is required');
  if (o.command === 'run' && !o.args.length) throw new Error('run needs a command after --');
  if (o.command !== 'run' && sep >= 0) throw new Error('only run takes a command after --');
  if (!['md', 'json'].includes(o.format)) throw new Error('--format must be md or json');
  o.timeoutMs = o.timeout === undefined ? null : parseDuration(o.timeout);
  o.staleMs = o.stale === undefined ? DEFAULT_STALE_MS : parseDuration(o.stale);
  o.pollMs = o.poll === undefined ? 500 : parseDuration(o.poll);
  if (o.pid !== undefined) {
    if (!/^\d+$/.test(o.pid)) throw new Error('--pid must be a process id');
    o.pid = Number(o.pid);
  }
  o.repo = resolve(o.repo);
  return o;
}

export function lockRoot(repo, override) {
  if (override) return resolve(override);
  if (process.env.JD_LOCK_DIR) return resolve(process.env.JD_LOCK_DIR);
  try {
    const common = execFileSync('git', ['-C', repo, 'rev-parse', '--git-common-dir'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
    if (common) return join(resolve(repo, common), 'jd-locks');
  } catch { /* not a git repository */ }
  return join(repo, '.jd', 'locks');
}

export function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

const iso = (ms) => new Date(ms).toISOString();

function readJson(file) {
  try {
    return { record: JSON.parse(readFileSync(file, 'utf8')), mtimeMs: statSync(file).mtimeMs };
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    try { return { record: null, mtimeMs: statSync(file).mtimeMs }; } catch { return null; }
  }
}

function touch(file) {
  const now = new Date();
  try { utimesSync(file, now, now); } catch { /* removed meanwhile */ }
}

export function staleReason(record, mtimeMs, { now = Date.now(), host = hostname(), staleMs = DEFAULT_STALE_MS } = {}) {
  if (record?.host === host && record.pid) return pidAlive(record.pid) ? null : `process ${record.pid} is gone`;
  const age = now - mtimeMs;
  return age > staleMs ? `no sign of life for ${formatDuration(age)}` : null;
}

export function paths(root, resource) {
  const dir = join(root, resource);
  return { dir, holder: join(dir, 'holder.json'), queue: join(dir, 'queue') };
}

export function readHolder(root, resource) {
  const found = readJson(paths(root, resource).holder);
  return found?.record ? { ...found.record, mtimeMs: found.mtimeMs } : found ? { mtimeMs: found.mtimeMs } : null;
}

export function readQueue(root, resource, { now = Date.now(), host = hostname(), clear = false, warn = () => {} } = {}) {
  const { queue } = paths(root, resource);
  if (!existsSync(queue)) return [];
  const live = [];
  for (const name of readdirSync(queue).filter((n) => n.endsWith('.json')).sort()) {
    const file = join(queue, name);
    const found = readJson(file);
    if (!found) continue;
    const reason = found.record ? staleReason(found.record, found.mtimeMs, { now, host, staleMs: TICKET_STALE_MS }) : null;
    if (reason) {
      if (clear) {
        rmSync(file, { force: true });
        warn(`removed dead waiter ${found.record.who} from the ${resource} queue: ${reason}`);
      }
      continue;
    }
    live.push({ name, file, ...(found.record ?? {}), mtimeMs: found.mtimeMs });
  }
  return live;
}

export async function acquire({ root, resource, who, pid = null, staleMs = DEFAULT_STALE_MS, timeoutMs = null, pollMs = 500, emit = () => {}, warn = () => {} }) {
  const p = paths(root, resource);
  mkdirSync(p.queue, { recursive: true });
  const host = hostname();
  const started = Date.now();
  const ticket = `${String(started).padStart(15, '0')}-${process.pid}-${randomBytes(3).toString('hex')}.json`;
  const ticketFile = join(p.queue, ticket);
  writeFileSync(ticketFile, JSON.stringify({ who, pid: process.pid, host, since: iso(started) }), { flag: 'wx' });
  let announced = false;
  try {
    for (;;) {
      const now = Date.now();
      touch(ticketFile);
      const queue = readQueue(root, resource, { now, host, clear: true, warn });
      let holder = readHolder(root, resource);
      const position = queue.findIndex((t) => t.name === ticket);
      if (position < 0) {
        writeFileSync(ticketFile, JSON.stringify({ who, pid: process.pid, host, since: iso(started) }));
        continue;
      }
      if (position === 0 && holder) {
        const reason = staleReason(holder, holder.mtimeMs, { now, host, staleMs: holder.stale_ms ?? staleMs });
        if (reason) {
          rmSync(p.holder, { force: true });
          warn(`cleared stale lock on ${resource} held by ${holder.who ?? 'unknown'} since ${holder.since ?? '?'}: ${reason}`);
          emit({ event: 'lock-clear', who: holder.who ?? 'unknown', note: reason });
          holder = null;
        }
      }
      if (position === 0 && !holder) {
        const record = { resource, who, pid, host, token: randomBytes(8).toString('hex'), since: iso(now), stale_ms: staleMs };
        try {
          writeFileSync(p.holder, JSON.stringify(record, null, 2), { flag: 'wx' });
        } catch (e) {
          if (e.code !== 'EEXIST') throw e;
          await sleep(pollMs);
          continue;
        }
        rmSync(ticketFile, { force: true });
        emit({ event: 'lock-acquire', who, wait_ms: now - started });
        return { ...record, waitMs: now - started };
      }
      if (!announced) {
        announced = true;
        const ahead = holder ? `held by ${holder.who ?? 'unknown'} for ${formatDuration(now - Date.parse(holder.since))}` : 'free';
        warn(`waiting for ${resource} (${ahead}); ${position} waiter(s) ahead`);
        emit({ event: 'lock-wait', who, note: `${position} ahead` });
      }
      if (timeoutMs !== null && now - started >= timeoutMs) {
        emit({ event: 'lock-timeout', who, wait_ms: now - started });
        throw new LockTimeoutError(`timed out after ${formatDuration(now - started)} waiting for ${resource}`);
      }
      await sleep(pollMs);
    }
  } finally {
    rmSync(ticketFile, { force: true });
  }
}

export function release({ root, resource, who, token = null, force = false, emit = () => {} }) {
  const p = paths(root, resource);
  const holder = readHolder(root, resource);
  if (!holder) return null;
  const mine = token ? holder.token === token : holder.who === who;
  if (!mine && !force) throw new Error(`${resource} is held by ${holder.who ?? 'unknown'}, not ${who}`);
  rmSync(p.holder, { force: true });
  const heldMs = Date.now() - Date.parse(holder.since);
  emit({ event: 'lock-release', who: holder.who ?? who, held_ms: Number.isNaN(heldMs) ? 0 : heldMs });
  return { ...holder, heldMs };
}

export function status(root, resources, now = Date.now()) {
  const names = new Set(resources);
  if (existsSync(root)) for (const n of readdirSync(root)) if (RESOURCE_NAME.test(n)) names.add(n);
  return [...names].sort().map((resource) => {
    const holder = readHolder(root, resource);
    return {
      resource,
      holder: holder && {
        who: holder.who ?? 'unknown',
        pid: holder.pid ?? null,
        host: holder.host ?? null,
        since: holder.since ?? null,
        held_ms: holder.since ? now - Date.parse(holder.since) : null,
        stale: staleReason(holder, holder.mtimeMs, { now, staleMs: holder.stale_ms ?? DEFAULT_STALE_MS })
      },
      queue: readQueue(root, resource, { now }).map((t) => ({
        who: t.who ?? 'unknown',
        pid: t.pid ?? null,
        since: t.since ?? null,
        wait_ms: t.since ? now - Date.parse(t.since) : null
      }))
    };
  });
}

export function renderStatus(rows) {
  if (!rows.length) return 'No resources.';
  const out = [];
  for (const r of rows) {
    const h = r.holder;
    const held = h
      ? `held by ${h.who} (pid ${h.pid ?? '-'} on ${h.host ?? '?'}) for ${formatDuration(h.held_ms ?? 0)}${h.stale ? `, stale: ${h.stale}` : ''}`
      : 'free';
    out.push(`${r.resource}: ${held}`);
    r.queue.forEach((t, i) => out.push(`  ${i + 1}. ${t.who} waiting ${formatDuration(t.wait_ms ?? 0)}`));
  }
  return out.join('\n');
}

export function commandLine(args, platform = process.platform) {
  if (args.length === 1) return args[0];
  const quote = platform === 'win32'
    ? (a) => (/^[\w./:=@,+\\-]+$/.test(a) ? a : `"${a.replace(/"/g, '""')}"`)
    : (a) => (/^[\w./:=@,+-]+$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`);
  return args.map(quote).join(' ');
}

function eventSink(o, warn) {
  let config;
  try {
    config = loadProjectConfig(o.repo).config;
  } catch (e) {
    warn(`flow events off: ${e.message}`);
    return { config: { resources: [] }, emit: () => {} };
  }
  const emit = ({ wait_ms, held_ms, ...fields }) => {
    try {
      const options = { feature: o.feature, step: o.step, resource: o.resource, ...fields, 'wait-ms': wait_ms, 'held-ms': held_ms };
      appendEvent(o.repo, config, buildEvent(options));
    } catch (e) {
      warn(`could not append flow event: ${e.message}`);
    }
  };
  return { config, emit };
}

function checkDeclared(config, resource) {
  const declared = config.resources ?? [];
  if (declared.length && !declared.includes(resource)) {
    throw new Error(`"${resource}" is not in project.yaml resources (${declared.join(', ')})`);
  }
}

async function runCommand(o, root, emit, warn) {
  const held = await acquire({ root, resource: o.resource, who: o.who, pid: process.pid, staleMs: o.staleMs, timeoutMs: o.timeoutMs, pollMs: o.pollMs, emit, warn });
  const holderFile = paths(root, o.resource).holder;
  const beat = setInterval(() => touch(holderFile), HEARTBEAT_MS);
  const child = spawn(commandLine(o.args), { shell: true, stdio: 'inherit' });
  const forward = (signal) => child.kill(signal);
  process.on('SIGINT', forward);
  process.on('SIGTERM', forward);
  const code = await new Promise((done) => {
    child.on('error', (e) => { warn(`cannot start command: ${e.message}`); done(127); });
    child.on('exit', (exitCode, signal) => done(exitCode ?? (signal ? 1 : 0)));
  });
  clearInterval(beat);
  process.off('SIGINT', forward);
  process.off('SIGTERM', forward);
  try {
    release({ root, resource: o.resource, who: o.who, token: held.token, emit });
  } catch (e) {
    warn(`lock was taken over while the command ran: ${e.message}`);
  }
  return code;
}

export async function main(argv, { log = console.log, warn = (m) => console.error(`resource-lock: ${m}`) } = {}) {
  const o = parseArgs(argv);
  const root = lockRoot(o.repo, o.dir);
  const { config, emit } = eventSink(o, warn);
  if (o.resource) checkDeclared(config, o.resource);
  if (o.command === 'status') {
    const rows = status(root, o.resource ? [o.resource] : config.resources ?? []).filter((r) => !o.resource || r.resource === o.resource);
    log(o.format === 'json' ? JSON.stringify(rows, null, 2) : renderStatus(rows));
    return 0;
  }
  if (o.command === 'acquire') {
    const held = await acquire({ root, resource: o.resource, who: o.who, pid: o.pid ?? null, staleMs: o.staleMs, timeoutMs: o.timeoutMs, pollMs: o.pollMs, emit, warn });
    log(`acquired ${o.resource} for ${o.who} after ${formatDuration(held.waitMs)}`);
    return 0;
  }
  if (o.command === 'release') {
    const done = release({ root, resource: o.resource, who: o.who, force: o.force, emit });
    log(done ? `released ${o.resource} held by ${done.who} for ${formatDuration(done.heldMs)}` : `${o.resource} was not held`);
    return 0;
  }
  return runCommand(o, root, emit, warn);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e) => {
      console.error(`resource-lock: ${e.message}`);
      process.exit(e instanceof LockTimeoutError ? 3 : 2);
    }
  );
}
