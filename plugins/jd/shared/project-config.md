# project.yaml reference

`<repo>/project-board/project.yaml` is the single per-project config read by every jd skill and tool.
Node code uses `project-config.mjs` (`loadProjectConfig`, `requirementIdRegex`, `resolveMainBranch`,
`acceptanceStartActions`, `SCENARIO_SUITES`, `RESOURCE_NAME`).
Skills that read the YAML directly apply the defaults below.

Behaviour: a missing file yields all defaults (`found: false`); sections may be partial; user values
override defaults per key (lists replace, mappings merge); unknown keys are kept. A wrong type for a
key that has a default, invalid YAML, an invalid `requirements.id_pattern`, or an `actions.acceptance_*`
or `actions.env_check` entry without a `run` string throws
`ProjectConfigError` with `file` and `key`. Hooks swallow the error; the board refuses to start.

Required by: `feature-flow`, `plan-batch`, board. Everything else runs on defaults.

| Key | Default | Used by |
|---|---|---|
| `project` | repo folder name | prompts, UI title |
| `git.main` | `origin/HEAD` target, else `main` (`resolveMainBranch`) | board, auto, feature-flow |
| `git.remote_name` | `origin` | board |
| `git.integration` | `pull-request` (or `merge-after-acceptance`) | auto, feature-flow, board |
| `git.branch_pattern` | `feat/<ID>-<slug>` | auto, feature-flow |
| `git.release` | `release` (the branch production is built from; the release gate applies to its commits) | feature-flow, qa-runner |
| `tasks.id_prefix` | `TASK` | board, plan-batch, feature-flow |
| `requirements.dir` | `docs/requirements` | board, req-check, Stop hook |
| `requirements.subdirs` | `[components, capabilities]` | board, req-check, shared lib |
| `requirements.map` | `.component-map.json` (inside `requirements.dir`) | req-check, Stop hook |
| `requirements.id_pattern` | `[A-Z]{2,6}-R\d+` | shared lib, board, req-check |
| `requirements.id_example` | empty (optional) | board task prompt (`Req: <example>` hint) |
| `requirements.headings.description` | `Description` | candidates parser, rescan prompt |
| `requirements.headings.acceptance` | `Acceptance criteria` | candidates parser, rescan prompt |
| `e2e.host` / `e2e.note` / `e2e.contracts` | empty string / empty string / `[]` | board routing, plan-batch, auto |
| `audits.always` | `[jd:error-audit]` | auto, feature-flow, board prompt |
| `audits.when_ui` | `[jd:ui-design-audit]` | auto, feature-flow, board prompt |
| `audits.when_schema` | `[jd:db-audit]` | auto, feature-flow, board prompt |
| `design_system` | none; `audits.ui_design_source` is read as a fallback when empty | auto, feature-flow, ui-design-audit |
| `ui_dirs` | none (detected) | ui-design-audit |
| `language.owner` | none (asked at setup) | all replies, board text |
| `language.docs` | `en` | docs, rescan output |
| `models.large_task` / `models.small_task` | `opus` / `sonnet` | auto, feature-flow |
| `limits.fix_attempts` / `review_rounds` / `rework_rounds` / `features_active` | `3` / `3` / `2` / `1` | feature-flow |
| `limits.feature_new_scenarios` / `feature_tasks` / `features_waiting` | `8` / `6` / `2` | feature-flow (read by the skill, not the shared lib) |
| `quality.heavy_measurements` | `build` (load and soak in builds and nightly) or `release` (only in `jd:qa-runner` release mode); other values throw | feature-flow, qa-runner |
| `quality.gate_suite_minutes` / `long_soak_gate` | `15` (`0` means no budget) / `release` (all tiers) | feature-flow (read by the skill) |
| `quality.gate_selection` | `auto`: the build's verification runs the whole gate suite while its last run fit `gate_suite_minutes`, otherwise the feature's scenarios plus the branch's impacted ones (the whole gate suite then runs nightly and at release, or once in the background after each merge when there is no nightly run); `full` always the whole gate suite; `impact` always the selection, with the whole gate suite only in `jd:qa-runner` release mode. Other values throw | feature-flow, qa-runner |
| `quality.soak_short_hours` / `soak_check_minutes` | `2` / `60` | feature-flow (read by the skill) |
| `quality.headroom_pct` / `timing_retry_pct` | `80` / `10` | feature-flow, qa-runner (read by the skill) |
| `risk.high_paths` / `risk.high_topics` | `[]` / money, authentication, personal data, uploads, writes to shared or legacy data | feature-flow (read by the skill) |
| `actions.acceptance_run` / `acceptance_up` / `acceptance_seed` | none (optional). When `acceptance_run` is set and not pending, Gate B starts `acceptance.environment` with these instead of `dev_up` / `dev_seed` / `dev_run` (`acceptanceStartActions`); never run by `jd:qa-runner` | feature-flow |
| `actions.env_check` | none (optional). Run before every scenario-suite run (implementer inner loop, fix reruns, every `jd:qa-runner` mode); a non-zero exit is an ENVIRONMENT BLOCKER, not a scenario failure, and counts against no attempt counter | feature-flow, qa-runner |
| `resources` | `[]`. Names (letters, digits, `.`, `_`, `-`) of resources one machine shares between agents, for example `emulator`. Agents take a declared resource only through `tools/resource-lock`, which then refuses undeclared names; other entries throw | feature-flow, qa-runner, resource-lock |
| `actions.<name>.resources` | none (optional). The resources from `resources` an action uses; `jd:qa-runner`, implementers and fixers run that action through `tools/resource-lock`. A name not in `resources` throws | feature-flow, qa-runner |
| `impact.shared_paths` | `[]`. Paths or globs of shared behaviour (test helpers, seed data, auth, rate limits). A change anywhere under one selects every `active` scenario whose `Modules` lists that path or anything inside it (`tools/impact`) | feature-flow, impact |
| `impact.always_full` | `[]`. Paths or globs whose change selects the whole gate suite (`tools/impact`). List shared test runtime, not files every feature edits to register its scenarios | feature-flow, impact |
| `impact.full_exclude` | `[]`. Paths or globs under `always_full` whose change never selects the whole gate suite, for example `**/*_test.go` | feature-flow, impact |
| `impact.full_on_additions` | `true`. `false`: an `always_full` file whose diff only adds lines (a new registry entry, a new seed row) does not select the whole gate suite; edits and deletions still do | feature-flow, impact |
| Scenario `Modules` column (in `acceptance.md` and `paths.scenarios`) | empty. Comma-separated paths or globs (repository-relative) of the code each scenario exercises; `tools/impact` maps changed files to scenarios through it | feature-flow, impact |
| Scenario `Suite` column (in `acceptance.md` and `paths.scenarios`, not in this file) | `gate`, `nightly` or `owner` (`SCENARIO_SUITES`); `owner` scenarios are checked by the owner at Gate B, never by `jd:qa-runner` | feature-flow, qa-runner |
| `board.port` | `4400` | board |
| `board.data_dir` | `project-board/data` | board |
| `board.branch_prefix` | `board/` | board |
| `hooks.req_check` | `true` | hooks |
| `hooks.conventions` | `true`. Also turns the `sleep-guard` PreToolUse hook on (refuses Bash and PowerShell commands that poll with a sleep loop or sleep 30 s or more in this repository) | hooks |

`paths.*` (feature-flow folders and files, relative to the repo root; `paths` defaults to an empty
mapping): the board reads `paths.features` for feature folders (default `<board.data_dir>/features`)
and logs a start-up warning when `paths.tasks` differs from `<board.data_dir>/tasks`, because the board
only reads and writes that folder.

Validation at board start: `git.main` and `board.branch_prefix` must be valid branch names
(`git check-ref-format --branch`), `git.remote_name` must match `^[A-Za-z0-9._][A-Za-z0-9._-]*$`;
`requirements.id_pattern` must not contain capturing groups (use `(?:...)`).

The board's `/api/info` endpoint is unauthenticated (even with a password) and returns only the
project name.

Other keys (`actions` other than `acceptance_*` and `env_check`, `acceptance`, `quality.bench_regression_pct`, `git.remote`, `git.commit_footer`) are feature-flow
settings with no defaults; see the feature-flow `templates/project.yaml`.
