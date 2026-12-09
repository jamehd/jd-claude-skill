import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import {
  acceptanceStartActions,
  loadProjectConfig,
  ProjectConfigError,
  requirementIdRegex,
  resolveMainBranch,
  RESOURCE_NAME,
  SCENARIO_SUITES
} from './project-config.mjs'

const NL = String.fromCharCode(10)

function makeRepo(yaml, dirName = 'repo') {
  const root = path.join(mkdtempSync(path.join(tmpdir(), 'pc-')), dirName)
  mkdirSync(path.join(root, 'project-board'), { recursive: true })
  if (yaml !== undefined) writeFileSync(path.join(root, 'project-board', 'project.yaml'), yaml)
  return root
}

test('missing file returns found:false with all defaults', () => {
  const root = makeRepo(undefined, 'my-proj')
  const r = loadProjectConfig(root)
  assert.equal(r.found, false)
  assert.equal(r.path, path.join(root, 'project-board', 'project.yaml'))
  const c = r.config
  assert.equal(c.project, 'my-proj')
  assert.equal(c.git.integration, 'pull-request')
  assert.equal(c.git.remote_name, 'origin')
  assert.equal(c.git.branch_pattern, 'feat/<ID>-<slug>')
  assert.equal(c.git.release, 'release')
  assert.deepEqual(c.quality, { heavy_measurements: 'build', gate_selection: 'auto' })
  assert.equal(c.limits.review_rounds, 3)
  assert.equal(c.board.branch_prefix, 'board/')
  assert.equal(c.board.port, 4400)
  assert.equal(c.board.data_dir, 'project-board/data')
  assert.equal(c.tasks.id_prefix, 'TASK')
  assert.equal(c.requirements.dir, 'docs/requirements')
  assert.deepEqual(c.requirements.subdirs, ['components', 'capabilities'])
  assert.equal(c.requirements.map, '.component-map.json')
  assert.equal(c.requirements.id_pattern, '[A-Z]{2,6}-R\\d+')
  assert.deepEqual(c.requirements.headings, { description: 'Description', acceptance: 'Acceptance criteria' })
  assert.deepEqual(c.models, { large_task: 'opus', small_task: 'sonnet' })
  assert.deepEqual(c.audits, { always: ['jd:error-audit'], when_ui: ['jd:ui-design-audit'], when_schema: ['jd:db-audit'] })
  assert.deepEqual(c.hooks, { req_check: true, conventions: true })
  assert.deepEqual(c.limits, { fix_attempts: 3, review_rounds: 3, rework_rounds: 2, features_active: 1 })
  assert.equal(c.language.docs, 'en')
  assert.deepEqual(c.resources, [])
  assert.deepEqual(c.impact, { shared_paths: [], always_full: [], full_exclude: [], full_on_additions: true })
})

test('NetbarBox-shaped partial file keeps P1 values and defaults new keys', () => {
  const root = makeRepo([
    'project: netbarbox_platform',
    'language: { owner: vi, docs: en }',
    'audits:',
    '  always: [jd:error-audit, jd:ui-design-audit]',
    '  when_schema: [jd:db-audit]',
    '  ui_design_source: mobile/DESIGN_SYSTEM.md',
    'limits: { fix_attempts: 3, rework_rounds: 2, features_active: 1 }',
    'git:',
    '  main: main',
    '  branch_pattern: "feat/<ID>-<slug>"',
    'actions:',
    '  test_all: { run: "task test", pending: true }',
    ''
  ].join('\n'))
  const r = loadProjectConfig(root)
  assert.equal(r.found, true)
  const c = r.config
  assert.equal(c.project, 'netbarbox_platform')
  assert.equal(c.language.owner, 'vi')
  assert.deepEqual(c.audits.always, ['jd:error-audit', 'jd:ui-design-audit'])
  assert.deepEqual(c.audits.when_ui, ['jd:ui-design-audit'])
  assert.equal(c.audits.ui_design_source, 'mobile/DESIGN_SYSTEM.md')
  assert.equal(c.limits.fix_attempts, 3)
  assert.equal(c.limits.review_rounds, 3)
  assert.equal(c.git.main, 'main')
  assert.equal(c.git.integration, 'pull-request')
  assert.equal(c.board.port, 4400)
  assert.equal(c.tasks.id_prefix, 'TASK')
  assert.deepEqual(c.actions.test_all, { run: 'task test', pending: true })
})

test('the real NetbarBox project.yaml loads when NETBAR_ROOT is set', { skip: !process.env.NETBAR_ROOT }, () => {
  const r = loadProjectConfig(process.env.NETBAR_ROOT)
  assert.equal(r.found, true)
  assert.equal(r.config.limits.fix_attempts, 3)
})

test('user values override defaults per key and unknown keys survive', () => {
  const root = makeRepo('tasks: { id_prefix: T }\nrequirements: { dir: reqs }\nextra: { a: 1 }\n')
  const c = loadProjectConfig(root).config
  assert.equal(c.tasks.id_prefix, 'T')
  assert.equal(c.requirements.dir, 'reqs')
  assert.equal(c.requirements.map, '.component-map.json')
  assert.deepEqual(c.requirements.subdirs, ['components', 'capabilities'])
  assert.deepEqual(c.extra, { a: 1 })
})

test('empty file and null sections fall back to defaults', () => {
  assert.equal(loadProjectConfig(makeRepo('')).config.board.port, 4400)
  const c = loadProjectConfig(makeRepo('board:\ngit:\n')).config
  assert.equal(c.board.port, 4400)
  assert.equal(c.git.remote_name, 'origin')
})

test('invalid YAML throws ProjectConfigError with file', () => {
  const root = makeRepo('a: [unclosed\n')
  assert.throws(() => loadProjectConfig(root), (e) => {
    assert.ok(e instanceof ProjectConfigError)
    assert.equal(e.file, path.join(root, 'project-board', 'project.yaml'))
    return true
  })
})

test('non-mapping root throws ProjectConfigError', () => {
  assert.throws(() => loadProjectConfig(makeRepo('- a\n- b\n')), ProjectConfigError)
})

test('wrong types throw with key', () => {
  const cases = [
    ['limits: { fix_attempts: "x" }', 'limits.fix_attempts'],
    ['board: { port: "4400" }', 'board.port'],
    ['requirements: { subdirs: components }', 'requirements.subdirs'],
    ['tasks: { id_prefix: 5 }', 'tasks.id_prefix'],
    ['hooks: { req_check: "yes" }', 'hooks.req_check'],
    ['git: oops', 'git'],
    ['git: { release: 3 }', 'git.release'],
    ['quality: { heavy_measurements: nightly }', 'quality.heavy_measurements'],
    ['quality: { heavy_measurements: [release] }', 'quality.heavy_measurements'],
    ['quality: { gate_selection: smoke }', 'quality.gate_selection'],
    ['limits: { review_rounds: "3" }', 'limits.review_rounds'],
    ['requirements: { id_pattern: "[" }', 'requirements.id_pattern'],
    ['actions: [a]', 'actions'],
    ['actions: { acceptance_run: "task up" }', 'actions.acceptance_run'],
    ['actions: { acceptance_up: { pending: true } }', 'actions.acceptance_up'],
    ['actions: { acceptance_seed: { run: 3 } }', 'actions.acceptance_seed'],
    ['actions: { env_check: "task env:check" }', 'actions.env_check'],
    ['actions: { env_check: { run: "" } }', 'actions.env_check'],
    ['resources: emulator', 'resources'],
    ['resources: [emulator, "two words"]', 'resources'],
    ['resources: [3]', 'resources'],
    ['impact: { shared_paths: backend/auth }', 'impact.shared_paths'],
    ['impact: { always_full: [3] }', 'impact.always_full'],
    ['impact: { full_exclude: "**/*_test.go" }', 'impact.full_exclude'],
    ['impact: { full_on_additions: "no" }', 'impact.full_on_additions'],
    ['actions: { test_scenarios: { run: "e2e", resources: [emulator] } }', 'actions.test_scenarios.resources'],
    ['resources: [emulator]' + String.fromCharCode(10) + 'actions: { test_scenarios: { run: "e2e", resources: emulator } }', 'actions.test_scenarios.resources']
  ]
  for (const [yaml, key] of cases) {
    assert.throws(() => loadProjectConfig(makeRepo(yaml)), (e) => {
      assert.ok(e instanceof ProjectConfigError, yaml)
      assert.equal(e.key, key)
      assert.ok(e.file.endsWith('project.yaml'))
      return true
    })
  }
})

test('quality.heavy_measurements and git.release take user values and keep other quality keys', () => {
  const c = loadProjectConfig(makeRepo('quality: { heavy_measurements: release, soak_short_hours: 4 }\ngit: { release: prod }\n')).config
  assert.equal(c.quality.heavy_measurements, 'release')
  assert.equal(c.quality.soak_short_hours, 4)
  assert.equal(c.git.release, 'prod')
  assert.equal(loadProjectConfig(makeRepo('quality: { gate_suite_minutes: 20 }\n')).config.quality.heavy_measurements, 'build')
  assert.equal(loadProjectConfig(makeRepo('quality: { gate_selection: impact }\n')).config.quality.gate_selection, 'impact')
})

test('path with spaces works', () => {
  const root = makeRepo('tasks: { id_prefix: SP }\n', 'dir with spaces')
  assert.equal(loadProjectConfig(root).config.tasks.id_prefix, 'SP')
})

test('requirementIdRegex is global, word-bounded and uses the configured pattern', () => {
  const re = requirementIdRegex(loadProjectConfig(makeRepo(undefined)).config)
  assert.ok(re.global)
  assert.deepEqual('see AB-R1 and XYZ-R22, not xAB-R1'.match(re), ['AB-R1', 'XYZ-R22'])
  const custom = requirementIdRegex({ requirements: { id_pattern: 'REQ-\\d+' } })
  assert.deepEqual('REQ-7 REQ-12'.match(custom), ['REQ-7', 'REQ-12'])
})

test('resolveMainBranch prefers config, then origin/HEAD, then main', () => {
  const plain = makeRepo(undefined)
  const cfg = loadProjectConfig(plain).config
  assert.equal(resolveMainBranch(plain, cfg), 'main')
  assert.equal(resolveMainBranch(plain, { ...cfg, git: { ...cfg.git, main: 'trunk' } }), 'trunk')

  const repo = makeRepo(undefined)
  const git = (...a) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' })
  git('init', '-q')
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'x')
  git('update-ref', 'refs/remotes/origin/develop', 'HEAD')
  git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/develop')
  assert.equal(resolveMainBranch(repo, cfg), 'develop')
})

test('id_pattern with a capturing group is rejected, non-capturing is accepted', () => {
  assert.throws(
    () => loadProjectConfig(makeRepo(`requirements:\n  id_pattern: '(REQ)-\\d+'\n`)),
    (err) => err instanceof ProjectConfigError && err.key === 'requirements.id_pattern' && /capturing/.test(err.message)
  )
  const c = loadProjectConfig(makeRepo(`requirements:\n  id_pattern: '(?:REQ|FR)-\\d+'\n`)).config
  assert.equal(c.requirements.id_pattern, '(?:REQ|FR)-\\d+')
})

test('design_system falls back to audits.ui_design_source; explicit design_system wins', () => {
  const legacy = loadProjectConfig(makeRepo('audits:\n  ui_design_source: A.md\n')).config
  assert.equal(legacy.design_system, 'A.md')
  const both = loadProjectConfig(makeRepo('design_system: B.md\naudits:\n  ui_design_source: A.md\n')).config
  assert.equal(both.design_system, 'B.md')
  assert.equal(loadProjectConfig(makeRepo(undefined)).config.design_system, undefined)
})

test('paths defaults to an empty mapping and must be a mapping', () => {
  assert.deepEqual(loadProjectConfig(makeRepo(undefined)).config.paths, {})
  assert.equal(loadProjectConfig(makeRepo('paths:\n  features: docs/f\n')).config.paths.features, 'docs/f')
  assert.throws(() => loadProjectConfig(makeRepo('paths: x\n')), ProjectConfigError)
})

test('resources lists shared resource names', () => {
  assert.deepEqual(loadProjectConfig(makeRepo('resources: [emulator, android-avd.2]\n')).config.resources, ['emulator', 'android-avd.2'])
  const c = loadProjectConfig(makeRepo(['resources: [emulator]', 'actions:', '  test_scenarios: { run: "e2e", resources: [emulator] }', ''].join(String.fromCharCode(10)))).config
  assert.deepEqual(c.actions.test_scenarios.resources, ['emulator'])
  assert.ok(RESOURCE_NAME.test('db_1'))
  assert.ok(!RESOURCE_NAME.test('../x'))
})

test('impact keys take path lists and keep the other default', () => {
  const c = loadProjectConfig(makeRepo('impact:' + NL + '  shared_paths: [backend/internal/auth, "tools/e2e/**/helpers"]' + NL)).config
  assert.deepEqual(c.impact.shared_paths, ['backend/internal/auth', 'tools/e2e/**/helpers'])
  assert.deepEqual(c.impact.always_full, [])
})

test('scenario suites are gate, nightly and owner', () => {
  assert.deepEqual(SCENARIO_SUITES, ['gate', 'nightly', 'owner'])
})

test('acceptanceStartActions prefers acceptance_* when acceptance_run is set, else dev_*', () => {
  assert.deepEqual(acceptanceStartActions(loadProjectConfig(makeRepo(undefined)).config), [])
  const dev = loadProjectConfig(makeRepo([
    'actions:',
    '  dev_up: { run: "up" }',
    '  dev_seed: { run: "seed", pending: true }',
    '  dev_run: { run: "run" }',
    '  acceptance_up: { run: "acc-up" }',
    ''
  ].join('\n'))).config
  assert.deepEqual(acceptanceStartActions(dev), ['dev_up', 'dev_run'])
  const acc = loadProjectConfig(makeRepo([
    'actions:',
    '  dev_up: { run: "up" }',
    '  dev_run: { run: "run" }',
    '  acceptance_up: { run: "acc-up" }',
    '  acceptance_run: { run: "acc-run" }',
    ''
  ].join('\n'))).config
  assert.deepEqual(acceptanceStartActions(acc), ['acceptance_up', 'acceptance_run'])
  const pending = loadProjectConfig(makeRepo('actions:\n  dev_run: { run: "run" }\n  acceptance_run: { run: "acc", pending: true }\n')).config
  assert.deepEqual(acceptanceStartActions(pending), ['dev_run'])
})
