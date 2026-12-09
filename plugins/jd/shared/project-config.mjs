import { existsSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import yaml from './vendor/js-yaml.mjs'

export class ProjectConfigError extends Error {
  constructor(message, { file, key } = {}) {
    super(message)
    this.name = 'ProjectConfigError'
    this.file = file
    this.key = key
  }
}

const DEFAULTS = {
  language: { docs: 'en' },
  paths: {},
  git: { integration: 'pull-request', remote_name: 'origin', branch_pattern: 'feat/<ID>-<slug>', release: 'release' },
  tasks: { id_prefix: 'TASK' },
  requirements: {
    dir: 'docs/requirements',
    subdirs: ['components', 'capabilities'],
    map: '.component-map.json',
    id_pattern: '[A-Z]{2,6}-R\\d+',
    headings: { description: 'Description', acceptance: 'Acceptance criteria' }
  },
  e2e: { host: '', note: '', contracts: [] },
  audits: { always: ['jd:error-audit'], when_ui: ['jd:ui-design-audit'], when_schema: ['jd:db-audit'] },
  limits: { fix_attempts: 3, review_rounds: 3, rework_rounds: 2, features_active: 1 },
  quality: { heavy_measurements: 'build', gate_selection: 'auto' },
  resources: [],
  impact: { shared_paths: [], always_full: [], full_exclude: [], full_on_additions: true },
  models: { large_task: 'opus', small_task: 'sonnet' },
  board: { port: 4400, data_dir: 'project-board/data', branch_prefix: 'board/' },
  hooks: { req_check: true, conventions: true }
}

const HEAVY_MEASUREMENTS = ['build', 'release']
const GATE_SELECTIONS = ['auto', 'full', 'impact']

export const SCENARIO_SUITES = ['gate', 'nightly', 'owner']

export const RESOURCE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

const ACCEPTANCE_ACTIONS = ['acceptance_up', 'acceptance_seed', 'acceptance_run']
const OPTIONAL_ACTIONS = [...ACCEPTANCE_ACTIONS, 'env_check']
const DEV_ACTIONS = ['dev_up', 'dev_seed', 'dev_run']

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

function kindOf(v) {
  if (Array.isArray(v)) return 'a list'
  if (isPlainObject(v)) return 'a mapping'
  if (typeof v === 'number') return 'a number'
  if (typeof v === 'boolean') return 'a boolean'
  return 'a string'
}

function mergeWithDefaults(defaults, user, file, prefix) {
  const out = { ...user }
  for (const [name, def] of Object.entries(defaults)) {
    const key = prefix ? `${prefix}.${name}` : name
    const value = user[name]
    if (value === undefined || value === null) {
      out[name] = structuredClone(def)
    } else if (isPlainObject(def)) {
      if (!isPlainObject(value)) throw new ProjectConfigError(`${file}: "${key}" must be a mapping`, { file, key })
      out[name] = mergeWithDefaults(def, value, file, key)
    } else if (kindOf(value) !== kindOf(def)) {
      throw new ProjectConfigError(`${file}: "${key}" must be ${kindOf(def)}, got ${kindOf(value)}`, { file, key })
    }
  }
  return out
}

export function loadProjectConfig(repoRoot) {
  const file = path.join(repoRoot, 'project-board', 'project.yaml')
  const found = existsSync(file)
  let raw = {}
  if (found) {
    try {
      raw = yaml.load(readFileSync(file, 'utf8')) ?? {}
    } catch (err) {
      throw new ProjectConfigError(`${file}: ${err.message}`, { file })
    }
    if (!isPlainObject(raw)) throw new ProjectConfigError(`${file}: top level must be a mapping`, { file })
  }
  const config = mergeWithDefaults(DEFAULTS, raw, file, '')
  if (typeof config.project !== 'string' || !config.project) config.project = path.basename(path.resolve(repoRoot))
  if (config.git.main !== undefined && typeof config.git.main !== 'string') {
    throw new ProjectConfigError(`${file}: "git.main" must be a string`, { file, key: 'git.main' })
  }
  if (!HEAVY_MEASUREMENTS.includes(config.quality.heavy_measurements)) {
    throw new ProjectConfigError(`${file}: "quality.heavy_measurements" must be one of ${HEAVY_MEASUREMENTS.join(', ')}`, {
      file,
      key: 'quality.heavy_measurements'
    })
  }
  if (!GATE_SELECTIONS.includes(config.quality.gate_selection)) {
    throw new ProjectConfigError(`${file}: "quality.gate_selection" must be one of ${GATE_SELECTIONS.join(', ')}`, {
      file,
      key: 'quality.gate_selection'
    })
  }
  if (config.actions !== undefined && !isPlainObject(config.actions)) {
    throw new ProjectConfigError(`${file}: "actions" must be a mapping`, { file, key: 'actions' })
  }
  for (const name of OPTIONAL_ACTIONS) {
    const action = config.actions?.[name]
    if (action === undefined) continue
    if (!isPlainObject(action) || typeof action.run !== 'string' || !action.run) {
      throw new ProjectConfigError(`${file}: "actions.${name}" must be a mapping with a "run" string`, {
        file,
        key: `actions.${name}`
      })
    }
  }
  for (const name of config.resources) {
    if (typeof name !== 'string' || !RESOURCE_NAME.test(name)) {
      throw new ProjectConfigError(`${file}: "resources" entries must be names of letters, digits, ".", "_" or "-"`, {
        file,
        key: 'resources'
      })
    }
  }
  for (const key of ['shared_paths', 'always_full', 'full_exclude']) {
    if (config.impact[key].some((p) => typeof p !== 'string' || !p.trim())) {
      throw new ProjectConfigError(`${file}: "impact.${key}" must list paths or globs`, { file, key: `impact.${key}` })
    }
  }
  for (const [name, action] of Object.entries(config.actions ?? {})) {
    const uses = isPlainObject(action) ? action.resources : undefined
    if (uses === undefined) continue
    if (!Array.isArray(uses) || uses.some((r) => !config.resources.includes(r))) {
      throw new ProjectConfigError(`${file}: "actions.${name}.resources" must list names from "resources"`, {
        file,
        key: `actions.${name}.resources`
      })
    }
  }
  if (!config.design_system && config.audits.ui_design_source) config.design_system = config.audits.ui_design_source
  try {
    const groups = new RegExp(`${config.requirements.id_pattern}|`).exec('').length - 1
    if (groups > 0) {
      throw new ProjectConfigError(
        `${file}: "requirements.id_pattern" must not contain capturing groups; use (?:...) instead`,
        { file, key: 'requirements.id_pattern' }
      )
    }
  } catch (err) {
    if (err instanceof ProjectConfigError) throw err
    throw new ProjectConfigError(`${file}: "requirements.id_pattern" is not a valid regular expression`, {
      file,
      key: 'requirements.id_pattern'
    })
  }
  return { found, path: file, config }
}

export function acceptanceStartActions(config) {
  const actions = config.actions ?? {}
  const usable = (name) => actions[name] && !actions[name].pending
  const names = usable('acceptance_run') ? ACCEPTANCE_ACTIONS : DEV_ACTIONS
  return names.filter(usable)
}

export function requirementIdRegex(config) {
  return new RegExp(`\\b(?:${config.requirements.id_pattern})\\b`, 'g')
}

export function resolveMainBranch(repoRoot, config) {
  if (config.git?.main) return config.git.main
  const remote = config.git?.remote_name ?? 'origin'
  try {
    const ref = execFileSync('git', ['symbolic-ref', '--short', `refs/remotes/${remote}/HEAD`], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim()
    const name = ref.startsWith(`${remote}/`) ? ref.slice(remote.length + 1) : ref
    if (name) return name
  } catch { /* not a git repo or no remote HEAD */ }
  return 'main'
}
