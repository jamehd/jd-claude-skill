import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { covers, overlaps, parseArgs, parseCatalogue, parseNumstat, selectScenarios } from './impact.mjs';

const CLI = fileURLToPath(new URL('./impact.mjs', import.meta.url));

const CATALOGUE = [
  '# Scenario catalogue',
  '',
  '| Scenario | Feature | Summary | State | Suite | Modules | Automated test |',
  '|---|---|---|---|---|---|---|',
  '| A-S1 | A | login | active | gate | `backend/internal/auth/login.go`, mobile/staff_app/lib/login | t1 |',
  '| A-S2 | A | lockout | active | gate | backend/internal/auth/lockout | t2 |',
  '| B-S1 | B | tasks list | active | gate | backend/internal/task | t3 |',
  '| B-S2 | B | real push | active | nightly | backend/internal/notify/** | t4 |',
  '| B-S3 | B | owner data | active | owner | backend/internal/task | owner check |',
  '| C-S1 | C | draft | approved | gate | backend/internal/task | t5 |',
  '| D-S1 | D | report | active | gate | | t6 |',
  ''
].join('\n');

test('covers matches path prefixes on segment boundaries and globs on any ancestor', () => {
  assert.ok(covers('backend/internal/auth', 'backend/internal/auth/x.go'));
  assert.ok(covers('backend/internal/auth/', 'backend/internal/auth'));
  assert.ok(!covers('backend/internal/auth', 'backend/internal/authz/x.go'));
  assert.ok(covers('backend/*/auth', 'backend/internal/auth/x.go'));
  assert.ok(covers('**/*_test.go', 'a/b/c_test.go'));
  assert.ok(!covers('backend/*.go', 'backend/x/y.go'));
  assert.ok(covers('`./tools/e2e`', 'tools\\e2e\\main.go'));
});

test('overlaps is true when either path lies inside the other', () => {
  assert.ok(overlaps('backend/internal/auth/login.go', 'backend/internal/auth'));
  assert.ok(overlaps('backend', 'backend/internal/auth'));
  assert.ok(!overlaps('backend/internal/task', 'backend/internal/auth'));
  assert.ok(overlaps('backend/internal/auth/**', 'backend/internal/auth/tokens'));
});

test('parseCatalogue reads the Modules column and defaults the suite to gate', () => {
  const rows = parseCatalogue(CATALOGUE);
  assert.equal(rows.length, 7);
  assert.deepEqual(rows[0].modules, ['backend/internal/auth/login.go', 'mobile/staff_app/lib/login']);
  assert.deepEqual(rows[6].modules, []);
  const noSuite = parseCatalogue('| Scenario | State | Modules |\n|---|---|---|\n| X-S1 | active | a |\n');
  assert.equal(noSuite[0].suite, 'gate');
});

test('a changed file selects the active, non-owner scenarios whose modules cover it', () => {
  const r = selectScenarios(parseCatalogue(CATALOGUE), ['backend/internal/task/service.go']);
  assert.deepEqual(r.scenarios.map((s) => s.id), ['B-S1']);
  assert.equal(r.full, false);
  assert.deepEqual(r.unmapped, ['D-S1']);
  assert.deepEqual(r.scenarios[0].because, ['backend/internal/task/service.go']);
});

test('a change under a shared path selects every scenario listing anything inside it', () => {
  const scenarios = parseCatalogue(CATALOGUE);
  const plain = selectScenarios(scenarios, ['backend/internal/auth/tokens.go']);
  assert.deepEqual(plain.scenarios.map((s) => s.id), []);
  const shared = selectScenarios(scenarios, ['backend/internal/auth/tokens.go'], { shared_paths: ['backend/internal/auth'] });
  assert.deepEqual(shared.scenarios.map((s) => s.id), ['A-S1', 'A-S2']);
});

test('a change under always_full selects the whole gate suite plus other impacted scenarios', () => {
  const r = selectScenarios(parseCatalogue(CATALOGUE), ['tools/e2e/seed.sql', 'backend/internal/notify/fcm.go'], {
    always_full: ['tools/e2e/*.sql']
  });
  assert.equal(r.full, true);
  assert.deepEqual(r.fullBy, ['tools/e2e/seed.sql']);
  assert.deepEqual(r.scenarios.map((s) => s.id), ['A-S1', 'A-S2', 'B-S1', 'B-S2', 'D-S1']);
});

test('full_exclude and full_on_additions keep always_full changes from selecting the whole suite', () => {
  const cat = parseCatalogue(CATALOGUE);
  const impactCfg = { always_full: ['tools/e2e', 'tools/seed'], full_exclude: ['**/*_test.go'] };
  const files = ['tools/e2e/registry_test.go', 'tools/e2e/selection.go', 'tools/seed/fixture.go'];
  const strict = selectScenarios(cat, files, impactCfg, new Set(['tools/e2e/selection.go']));
  assert.deepEqual(strict.fullBy, ['tools/e2e/selection.go', 'tools/seed/fixture.go']);
  assert.deepEqual(strict.fullSkipped, [{ file: 'tools/e2e/registry_test.go', why: 'impact.full_exclude' }]);
  const lenient = selectScenarios(cat, files, { ...impactCfg, full_on_additions: false }, new Set(['tools/e2e/selection.go']));
  assert.deepEqual(lenient.fullBy, ['tools/seed/fixture.go']);
  assert.deepEqual(lenient.fullSkipped.map((s) => s.why), ['impact.full_exclude', 'lines added only']);
  const none = selectScenarios(cat, files.slice(0, 2), { ...impactCfg, full_on_additions: false }, new Set(['tools/e2e/selection.go']));
  assert.equal(none.full, false);
  assert.deepEqual(none.scenarios, []);
});

test('parseNumstat reads deleted counts and marks binary files as edited', () => {
  assert.deepEqual(parseNumstat('3\t0\ta/b.go\n1\t2\tc d.go\n-\t-\timg.png\n'), [
    { file: 'a/b.go', deleted: 0 },
    { file: 'c d.go', deleted: 2 },
    { file: 'img.png', deleted: Infinity }
  ]);
});

test('the CLI skips the whole suite for an always_full file that only gained lines', () => {
  const { repo, write, git } = makeRepo();
  git('checkout', '-q', 'main');
  write('tools/e2e/selection.go', 'a\nb\n');
  write('project-board/project.yaml', 'git: { main: main }\nimpact: { always_full: [tools/e2e], full_on_additions: false }\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'harness');
  git('checkout', '-q', '-b', 'feat/Y');
  write('tools/e2e/selection.go', 'a\nb\nc\n');
  git('commit', '-q', '-am', 'T-003: register Y');
  const added = cli(repo, '--task', 'T-003', '--no-worktree');
  assert.equal(added.status, 0, added.stderr);
  assert.equal(added.stdout.trim(), '');
  assert.match(added.stderr, /not the whole gate suite for tools\/e2e\/selection\.go: lines added only/);
  write('tools/e2e/selection.go', 'a\nc\n');
  const edited = JSON.parse(cli(repo, '--format', 'json').stdout);
  assert.equal(edited.full, true);
  assert.deepEqual(edited.fullBy, ['tools/e2e/selection.go']);
});

test('parseArgs rejects mixed selections and unknown options', () => {
  assert.throws(() => parseArgs(['--range', 'a..b', '--files', 'x']), /use one of/);
  assert.throws(() => parseArgs(['--task', 'T-1', '--range', 'a..b']), /use one of/);
  assert.throws(() => parseArgs(['--colour', 'red']), /unknown option/);
  assert.throws(() => parseArgs(['--format', 'csv']), /--format/);
  assert.equal(parseArgs(['--task', 'T-1', '--base', 'main', '--no-worktree']).worktree, false);
});

function makeRepo() {
  const repo = mkdtempSync(join(tmpdir(), 'impact-'));
  const git = (...a) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { stdio: 'ignore' });
  const write = (rel, text) => {
    mkdirSync(dirname(join(repo, rel)), { recursive: true });
    writeFileSync(join(repo, rel), text);
  };
  git('init', '-q', '-b', 'main');
  write('project-board/project.yaml', 'git: { main: main }\nimpact: { shared_paths: [backend/internal/auth], always_full: [] }\n');
  write('project-board/data/scenarios.md', CATALOGUE);
  write('backend/internal/task/service.go', 'v1');
  write('backend/internal/auth/tokens.go', 'v1');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  git('checkout', '-q', '-b', 'feat/X');
  write('backend/internal/task/service.go', 'v2');
  git('commit', '-q', '-am', 'T-002: task change');
  write('backend/internal/auth/tokens.go', 'v2');
  git('commit', '-q', '-am', 'T-001: shorter tokens');
  return { repo, write, git };
}

const cli = (repo, ...args) => spawnSync(process.execPath, [CLI, '--repo', repo, ...args], { encoding: 'utf8' });

test('the CLI selects from a task\'s commits, the branch, or the working tree', () => {
  const { repo, write } = makeRepo();
  const task = cli(repo, '--task', 'T-001');
  assert.equal(task.status, 0, task.stderr);
  assert.equal(task.stdout.trim(), 'A-S1,A-S2');
  assert.match(task.stderr, /2 scenario\(s\) from 1 changed file/);
  assert.equal(cli(repo, '--task', 'T-002').stdout.trim(), 'B-S1');
  assert.equal(cli(repo, '--sep', ' ').stdout.trim(), 'A-S1 A-S2 B-S1');
  write('backend/internal/notify/fcm.go', 'new');
  assert.equal(cli(repo, '--task', 'T-002').stdout.trim(), 'B-S1,B-S2');
  assert.equal(cli(repo, '--task', 'T-002', '--no-worktree').stdout.trim(), 'B-S1');
  const json = JSON.parse(cli(repo, '--range', 'main..HEAD', '--format', 'json').stdout);
  assert.deepEqual(json.ids, ['A-S1', 'A-S2', 'B-S1']);
  assert.deepEqual(json.files, ['backend/internal/auth/tokens.go', 'backend/internal/task/service.go']);
  assert.equal(json.full, false);
});

test('the CLI fails clearly without a scenario catalogue', () => {
  const repo = mkdtempSync(join(tmpdir(), 'impact-empty-'));
  const r = cli(repo, '--files', 'a.go');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no scenario catalogue/);
});

test('release budgets are never selected and dash cells count as empty', () => {
  const cat = [
    '| Scenario | State | Suite | Modules |',
    '|---|---|---|---|',
    '| R-Q1 | active | release | backend/x |',
    '| G-S1 | active | gate | backend/x |',
    '| E-S1 | active | gate | \u2014 |'
  ].join('\n');
  const rows = parseCatalogue(cat);
  assert.deepEqual(rows[2].modules, []);
  const r = selectScenarios(rows, ['backend/x/a.go']);
  assert.deepEqual(r.scenarios.map((s) => s.id), ['G-S1']);
});
