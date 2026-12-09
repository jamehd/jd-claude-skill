#!/usr/bin/env node
// Maps changed files to the acceptance scenarios that exercise them, through the Modules column of the
// scenario catalogue, and prints their IDs in the form actions.test_scenarios_only takes.
// Usage: node impact.mjs [--repo <path>] [--task <ID> | --base <rev> | --range <a..b> | --files <a,b>]
//                        [--no-worktree] [--format ids|json] [--sep <text>]
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadProjectConfig, resolveMainBranch } from '../../shared/project-config.mjs';

const VALUE_OPTIONS = ['repo', 'task', 'base', 'range', 'files', 'format', 'sep'];

export function parseArgs(argv) {
  const o = { repo: process.cwd(), format: 'ids', sep: ',', worktree: true };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i].replace(/^--/, '');
    if (k === 'no-worktree') { o.worktree = false; continue; }
    if (!VALUE_OPTIONS.includes(k)) throw new Error(`unknown option ${argv[i]}`);
    const v = argv[++i];
    if (v === undefined) throw new Error(`missing value for --${k}`);
    o[k] = v;
  }
  if (['range', 'files'].filter((k) => o[k]).length + (o.task || o.base ? 1 : 0) > 1) {
    throw new Error('use one of --range, --files, or --task/--base');
  }
  if (!['ids', 'json'].includes(o.format)) throw new Error('--format must be ids or json');
  o.repo = resolve(o.repo);
  return o;
}

const normalize = (p) => p.trim().replace(/^`|`$/g, '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');

function globToRegex(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      re += '.*';
      i++;
      if (glob[i + 1] === '/') i++;
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

export function covers(pattern, file) {
  const p = normalize(pattern);
  const f = normalize(file);
  if (!p) return false;
  if (!/[*?]/.test(p)) return f === p || f.startsWith(`${p}/`);
  const re = globToRegex(p);
  const parts = f.split('/');
  for (let n = parts.length; n > 0; n--) if (re.test(parts.slice(0, n).join('/'))) return true;
  return false;
}

export function staticPrefix(pattern) {
  const parts = normalize(pattern).split('/');
  const at = parts.findIndex((s) => /[*?]/.test(s));
  return (at < 0 ? parts : parts.slice(0, at)).join('/');
}

export function overlaps(a, b) {
  const pa = staticPrefix(a);
  const pb = staticPrefix(b);
  return (pa !== '' && covers(b, pa)) || (pb !== '' && covers(a, pb));
}

const splitRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const isSeparator = (line) => /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(line.trim());

export function parseCatalogue(text) {
  const lines = (text ?? '').split(/\r?\n/);
  const rows = [];
  let headers = null;
  for (const line of lines) {
    if (!line.trim().startsWith('|')) { headers = null; continue; }
    if (isSeparator(line)) continue;
    const cells = splitRow(line);
    if (!headers) {
      headers = cells.map((h) => h.toLowerCase());
      continue;
    }
    const at = (name) => cells[headers.indexOf(name)] ?? '';
    if (!headers.includes('scenario') && !headers.includes('id')) continue;
    const id = at('scenario') || at('id');
    if (!id) continue;
    rows.push({
      id,
      feature: at('feature'),
      state: at('state').toLowerCase(),
      suite: (at('suite') || 'gate').toLowerCase(),
      modules: at('modules').split(/[,;]/).map(normalize).filter((m) => m && !EMPTY_CELLS.has(m.toLowerCase()))
    });
  }
  return rows;
}

const EMPTY_CELLS = new Set(['-', '—', '–', 'none', 'n/a']);
// Only suites a targeted scenario run can execute; release budgets are measured by load, soak or bench.
const TARGETABLE_SUITES = new Set(['gate', 'nightly']);

export function selectScenarios(scenarios, files, impact = {}, additionsOnly = new Set()) {
  const shared = impact.shared_paths ?? [];
  const full = impact.always_full ?? [];
  const fullExclude = impact.full_exclude ?? [];
  const fullOnAdditions = impact.full_on_additions ?? true;
  const runnable = scenarios.filter((s) => s.state === 'active' && TARGETABLE_SUITES.has(s.suite));
  const picked = new Map();
  const pick = (s, why) => {
    if (!picked.has(s.id)) picked.set(s.id, { id: s.id, feature: s.feature, suite: s.suite, because: [] });
    const entry = picked.get(s.id);
    if (!entry.because.includes(why)) entry.because.push(why);
  };
  const fullBy = [];
  const fullSkipped = [];
  for (const file of files.map(normalize)) {
    if (full.some((g) => covers(g, file))) {
      if (fullExclude.some((g) => covers(g, file))) fullSkipped.push({ file, why: 'impact.full_exclude' });
      else if (!fullOnAdditions && additionsOnly.has(file)) fullSkipped.push({ file, why: 'lines added only' });
      else fullBy.push(file);
    }
    const sharedHits = shared.filter((s) => covers(s, file));
    for (const s of runnable) {
      if (s.modules.some((m) => covers(m, file) || sharedHits.some((h) => overlaps(m, h)))) pick(s, file);
    }
  }
  if (fullBy.length) for (const s of runnable.filter((x) => x.suite === 'gate')) pick(s, `always_full: ${fullBy[0]}`);
  const order = new Map(scenarios.map((s, i) => [s.id, i]));
  return {
    full: fullBy.length > 0,
    fullBy,
    fullSkipped,
    scenarios: [...picked.values()].sort((a, b) => order.get(a.id) - order.get(b.id)),
    unmapped: runnable.filter((s) => !s.modules.length).map((s) => s.id)
  };
}

function git(repo, args) {
  return execFileSync('git', ['-C', repo, '-c', 'core.quotePath=false', ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 64 * 1024 * 1024
  });
}

const lines = (text) => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

export function mentionsId(text, id) {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^A-Za-z0-9])${escaped}($|[^A-Za-z0-9])`, 'i').test(text);
}

export function parseNumstat(text) {
  const out = [];
  for (const line of lines(text)) {
    const [added, deleted, ...rest] = line.split('\t');
    if (!rest.length) continue;
    out.push({ file: normalize(rest.join('\t')), deleted: deleted === '-' ? Infinity : Number(deleted) });
  }
  return out;
}

export function changedFiles(repo, o, config) {
  if (o.files) return { base: null, files: o.files.split(',').map(normalize).filter(Boolean), additionsOnly: new Set() };
  const deleted = new Map();
  const add = (text) => {
    for (const { file, deleted: d } of parseNumstat(text)) deleted.set(file, (deleted.get(file) ?? 0) + d);
  };
  let base;
  if (o.range) {
    base = o.range;
    add(git(repo, ['diff', '--numstat', '--no-renames', o.range]));
  } else {
    base = o.base ?? git(repo, ['merge-base', resolveMainBranch(repo, config), 'HEAD']).trim();
    if (o.task) {
      const log = git(repo, ['log', '--no-merges', '--format=%H%x00%B%x01', `${base}..HEAD`]);
      for (const entry of log.split('\x01')) {
        const [sha, message] = entry.trim().split('\x00');
        if (!sha || !mentionsId(message ?? '', o.task)) continue;
        add(git(repo, ['diff-tree', '--no-commit-id', '--numstat', '--no-renames', '-r', '--root', sha]));
      }
    } else {
      add(git(repo, ['diff', '--numstat', '--no-renames', `${base}..HEAD`]));
    }
    if (o.worktree) {
      add(git(repo, ['diff', '--numstat', '--no-renames', 'HEAD']));
      for (const f of lines(git(repo, ['ls-files', '--others', '--exclude-standard']))) add(`1\t0\t${f}`);
    }
  }
  const files = [...deleted.keys()].sort();
  return { base, files, additionsOnly: new Set(files.filter((f) => deleted.get(f) === 0)) };
}

export function catalogueFile(repo, config) {
  const rel = config.paths?.scenarios ?? `${config.paths?.data ?? 'project-board/data'}/scenarios.md`;
  return join(repo, rel);
}

export function impact(o) {
  const { config } = loadProjectConfig(o.repo);
  const file = catalogueFile(o.repo, config);
  if (!existsSync(file)) throw new Error(`no scenario catalogue at ${file}`);
  const scenarios = parseCatalogue(readFileSync(file, 'utf8'));
  const { base, files, additionsOnly } = changedFiles(o.repo, o, config);
  const selected = selectScenarios(scenarios, files, config.impact, additionsOnly);
  return { base, files, ids: selected.scenarios.map((s) => s.id), ...selected };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const o = parseArgs(process.argv.slice(2));
    const r = impact(o);
    if (o.format === 'json') console.log(JSON.stringify(r, null, 2));
    else console.log(r.ids.join(o.sep));
    const notes = [`impact: ${r.ids.length} scenario(s) from ${r.files.length} changed file(s)`];
    if (r.full) notes.push(`whole gate suite selected by ${r.fullBy.join(', ')} (impact.always_full)`);
    for (const s of r.fullSkipped) notes.push(`not the whole gate suite for ${s.file}: ${s.why}`);
    if (r.unmapped.length) notes.push(`${r.unmapped.length} active scenario(s) without Modules: ${r.unmapped.join(', ')}`);
    console.error(notes.join('\n'));
  } catch (e) {
    console.error(`impact: ${e.message}`);
    process.exit(1);
  }
}
