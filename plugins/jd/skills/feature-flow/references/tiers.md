# Risk tiers: verification in proportion to risk

Rigor goes where a mistake is expensive. Fast checks gate every change; slow checks run once per
build, nightly, or before a release. Every accepted scenario stays in the regression suite forever,
but not every scenario blocks every change.

Development is fast, production is strict: merging into `git.main` needs the fast and short checks
only; the long, slow evidence (full soak, nightly suite) gates the release, never the merge
(`## Release gate`).

`quality.heavy_measurements` sets where load and soak run (`quality.md`, "Where heavy measurements
run"): `build` (default) as in the ladder below; `release` takes `test_load`, `test_soak_short` and
`test_soak` out of builds and nightly runs and measures them only in `jd:qa-runner` release mode.

## Tiers

| Tier | Typical work | Mistake costs |
|---|---|---|
| `low` | UI copy and layout, dev tooling, test harnesses, docs | A redo |
| `medium` | Business features, APIs, sync, background processes | An incident that a fix repairs |
| `high` | Money, writes to shared or legacy data, authentication, personal data, uploads, anything in `risk.high_paths` | Lost money or data, a breach, or something hard to reverse |

- The brief states the feature's tier and why (`templates/brief.md`); the owner approves it at Gate A.
- Each task carries `risk` from what **the task itself** changes, not from the feature:
  - `high` only when its own diff touches `risk.high_paths` or a `risk.high_topics` code path
    (the handler, query, token or storage code itself, not a screen that calls it).
  - `low` when it changes only tooling, tests, harnesses, docs, copy or layout, even inside a `high`
    feature.
  - `medium` otherwise.
  - Write the reason next to `risk` in the task file ("touches `internal/auth/token.go`").
- Unsure between two tiers for a task → the higher one, with the reason written down. More than half
  of a feature's tasks at `high` means the split is wrong: move the high-risk code into its own
  tasks.

## Verification ladder

| Check | `low` | `medium` | `high` |
|---|---|---|---|
| Rules given to the implementer, self-checked before done | `CLAUDE.md` rules + comment rule + error contract | + matching security checklist rows | + every security checklist row |
| Inner loop, per task and per fix (implementer) | `test_all` + the task's own scenarios + impacted scenarios of other features (`tools/impact`) | same | same |
| Review per task | spec + quality review | same | same + `jd:security-reviewer` on the task's commits |
| Whole-branch code review (build step 6) | none | once | once + `jd:security-reviewer` on the branch |
| Verification (build step 7, `jd:qa-runner`, once) | gate suite or selection (`## Gate selection`) + feature scenarios + `test_all`, `test_integration`, `lint`, `gen_check`, `test_bench` | + `test_load` when a budget names it, + `test_soak_short` when a budget names `test_soak` (`build` only) | + conditional actions (`when`) |
| Long soak (`test_soak`) | nightly (`build`) or release mode (`release`) | same; must pass before a release | same; must pass before a release, on the release commit |
| Audits (`audits.always`, scoped to changes) | yes | yes | yes |

`quality.long_soak_gate` sets when the full soak must pass, for every tier: `release` (default),
`merge` (the old behaviour: it runs while the owner accepts and blocks the merge) or `build` (it
blocks step 7). A brief can choose `merge` for one feature; the owner approves that at Gate A.
With `heavy_measurements: release` this key and the brief's choice do not apply: the full soak
gates the release only.

## Release gate

Production is reached only through a release, and a release is strict. `git.release` (default
`release`) is the branch production is built from. A commit may be released only when all of these
hold on that exact commit, or on an earlier commit with no product code changed since:

- `heavy_measurements: build`:
  - The nightly run (`jd:qa-runner` in `nightly` mode) passed: every scenario of both suites, and
    `test_bench`, `test_load`.
  - The full `test_soak` passed for every feature merged since the last release that has a
    `test_soak` budget.
- `heavy_measurements: release`: `jd:qa-runner` in `release` mode passed on the commit of
  `git.release`: `test_scenarios_nightly` (or `test_scenarios` when it does not exist), `test_load` and the full `test_soak`,
  every `test_load` and `test_soak` budget of the accepted features within its limit. No nightly
  load or soak is required.
- No open release-blocking task (below), no feature `stopped` on a soak, nightly or release-run
  failure.

The owner may ask for a release-mode run at any time on the current source (`git.main`, a feature
branch or `git.release`); only a run on the released commit counts for the gate.

A nightly, full-soak or release-run failure creates a release-blocking fix task (priority 1,
`risk` of the failing feature, naming the failed budgets and the first failing commit); the status
file lists it under "Release readiness". The feature that introduced it stays `done`; the fix is a
normal task, and the next full soak (or release run) on its commit must pass. The owner decides when to release; the
AI never deploys (`acceptance.forbidden`).

Code that money, shared or legacy data depend on stays behind a feature flag or an off-by-default
switch until its release gate has passed, when the project has such a switch; the brief names it.

## Scenario suites

Each scenario and budget row has a `Suite`:

- `gate`: fast and deterministic; runs in `actions.test_scenarios` on every build.
- `nightly`: slow (real-time waits, real devices, long load); runs in
  `actions.test_scenarios_nightly`, which runs `gate` and `nightly` together. A build runs a
  `nightly` scenario only when it belongs to this feature.
- `owner`: checked only by the owner at Gate B in `acceptance.environment`, because it needs that
  environment's real data (for example a read-only clone of production). No automated test (the
  `Automated test` column may say `owner check`); `jd:qa-runner` never runs it and lists it as
  `OWNER (checked at acceptance)`. The AI's automated verification runs on the local or test
  stack only; behaviour an `owner` scenario relies on is also covered by `gate` or `nightly`
  scenarios on test data where it can be.

Rules:

- The gate suite should finish within `quality.gate_suite_minutes`. When it does not, the report
  lists the slowest scenarios; the next brief proposes speeding them up (scaled timeouts, a manual
  clock, parallel runs) or moving them to `nightly`. Moving a scenario between suites is a brief
  change approved by the owner.
- The gate suite grows with every accepted feature, so its run time does too. Build verification
  therefore follows `quality.gate_selection` (`## Gate selection`), and every report states the
  suite's growth (`templates/report.md`, "Gate suite growth").
- A timeout or wait that a scenario must observe (offline after 10 minutes, expiry after 1 hour) is
  configurable in the product, so tests run it scaled down; the real value is checked in the
  `nightly` suite.
- When `actions.test_scenarios_nightly` does not exist, `actions.test_scenarios` runs every scenario
  (old behaviour).

Missing suite tooling is process debt that slows every later build. When `test_scenarios_only` or
`test_scenarios_nightly` is still pending, or the last report's gate suite took longer than
`quality.gate_suite_minutes`, the next build plans a task that delivers the action or speeds up the
slowest scenarios (scaled waits, parallel runs, moving real-time waits to `nightly`) before its
product tasks, unless the owner defers it in the brief.

## Gate selection

What build step 7 runs as "the gate suite" (`quality.gate_selection`, default `auto`):

| Setting | Step 7 runs |
|---|---|
| `full` | every `active` `gate` scenario |
| `impact` | always the **selection**: every scenario of this feature, plus the scenarios `tools/impact` selects for the whole branch (`--base $(git merge-base <git.main> HEAD)`); the whole gate suite runs only in release mode |
| `auto` | `full` while the last recorded full gate run (the newest `run` flow event with kind `gate` whose selection starts with `gate suite`) took no longer than `quality.gate_suite_minutes`; the selection once it took longer. With `gate_suite_minutes: 0` (no budget) always `full` |

- When `tools/impact` reports the whole gate suite (`impact.always_full`), the selection is the
  whole gate suite. The report names the files that caused it (`tools/impact` prints them). A file
  that every feature edits to add its scenarios (a scenario registry, seed rows) must not force
  this: when it does, propose to the owner, in the report and once, moving it out of
  `always_full`, adding it to `impact.full_exclude`, or setting `impact.full_on_additions: false`.
- With the selection, the whole gate suite still runs, without blocking the merge: in `jd:qa-runner`
  `release` mode before every release (always), and in `nightly` mode on `git.main` when the
  project runs one. A failure there is a release-blocking fix task (`## Release gate`).
- `auto` without a nightly schedule: `/jd:accept` also dispatches one full gate run on `git.main`
  right after the merge, in the background, and the status file lists its result under "Release
  readiness". `impact` never does: the whole gate suite runs only for a release.
- The report names the setting used and why ("auto: last full run 68 min > 30 min budget").

## Order: reviews before long runs

Slow evidence is collected last, on code that every review has already seen:

1. Implement, task reviews, whole-branch review and audits (build steps 5–6); every Critical/High
   finding fixed.
2. Fast verification: gate suite, feature scenarios, unit, integration, lint, generation check.
3. Measurements, shortest first: `test_bench`, `test_load`, `test_soak_short` (the last two only
   with `heavy_measurements: build`).

A fix made after step 1 is reviewed before any measurement is repeated: code review of the fix's
diff, plus `jd:security-reviewer` on that diff when the feature or the touched task is `high`.
Never start or repeat a load or soak run on code that has an unreviewed change, and never run a
review of earlier fix cycles after a measurement has already passed on them.

## Fix cycles

A fix reruns what failed plus the scenarios of the touched area (`tools/impact` on the fix's
commits) through `actions.test_scenarios_only`, then the gate verification once. It does not rerun the whole ladder
after every edit. Without `test_scenarios_only`, run the gate suite.

`actions.env_check` runs before every scenario-suite run. A failing check, or a failure whose
evidence shows an environment fault, is an environment blocker: it is fixed and the run repeated,
and it is never a fix cycle (`build.md`, "Environment check").

A failed measurement repeats only the failed action, after the fix's review. Passed measurements are
kept when the fix does not touch the code path they measure; the report says which were kept and
why.

## Feature size

A brief with more than `limits.feature_new_scenarios` new scenarios or a plan with more than
`limits.feature_tasks` tasks is split. The brief proposes the split (each part independently
acceptable); the owner may keep it whole by saying so explicitly.

## Agents and cost

- Plan tasks small enough for one implementer session: one area, one kind of work. Test harnesses,
  load tests and soak tooling are separate tasks from product code.
- Harness first: new test tooling for a real device or a real external provider is built and proven
  before the product tasks that depend on it, so harness bugs and product bugs never share one
  failing run. Proven means a known-good path check: the harness runs a path whose correct
  behaviour is independently known (an accepted feature's flow, a provider's sample or test
  account, a step the owner or a manual run has confirmed) and reports it correctly, including
  one deliberate failure it must catch. The task file records the path, the command and the
  result under "Known-good path". While a harness is new or changed in a build, every failure of
  its scenarios gets a `harness` / `product` / `environment` verdict with evidence before a
  fix (`build.md` step 5).
- Implementers run only the inner loop. Load, soak, the gate suite and anything longer than a few
  minutes run in the coordinator or `jd:qa-runner`, never inside an implementer that waits for them.
  The one exception is a change under `impact.always_full`, for which `tools/impact` selects the
  whole gate suite.
- Cross-feature regressions are caught inside the task that causes them: each scenario lists the
  code it exercises in `Modules`, and `tools/impact` runs the scenarios of other features whose
  modules a task changed, or all that list a changed `impact.shared_paths` entry (shared test
  helpers, seed data, authentication, rate limits).
- Models: every subagent dispatch (Agent tool) passes `model` explicitly; an omitted `model`
  inherits the coordinator's, usually the largest. Choose it from this table:

  | Agent | `low` task | `medium` task | `high` task |
  |---|---|---|---|
  | Implementer, fixer | `models.small_task` | `models.small_task`; `models.large_task` when the task file says size L | `models.large_task` |
  | Task code review (spec and quality) | `models.small_task` | `models.small_task` | `models.large_task` |
  | Whole-branch code review (step 6) | — | `models.small_task` | `models.large_task` |
  | Debugger after a second failed attempt | `models.large_task` | `models.large_task` | `models.large_task` |
  | Audits (`audits.*` skills), exploration, report writing | `models.small_task` | `models.small_task` | `models.small_task` |

  `jd:security-reviewer` and `jd:qa-runner` carry their own model; do not override it. The report's
  "Time and cost" shows tokens per step, so a step that grows is visible.
- The coordinator keeps its own context small: it reads agent summaries, not their logs, and keeps
  state in files.
- A device or service the machine has only one of is a `resources` entry; agents queue for it
  through `tools/resource-lock` (`build.md`, "Shared resources"), and the report shows the time
  lost waiting. When waits grow, a second device is the fix, not more agents.
- Timing measurements (`test_bench`, `test_load`, soaks) need a machine that is otherwise idle.
  Before one starts, create `<paths.data>/measure.lock` with the feature ID, action and start time;
  delete it when the action ends. While it exists, no other build starts a measurement or a
  heavy test run on that machine; it waits or does other work. A lock older than the action's
  expected duration plus one hour is stale and may be removed, with a log line in the status file.

## Pipelining features

`limits.features_active` counts features in `building` or `stopped`. A feature in `acceptance`
(waiting for the owner, a PR merge or a soak) does not block the next feature's build, provided the
next feature does not `need` it. The next feature branches from `git.main`; whichever merges second
rebases and re-runs step 7 as usual. The owner can set `limits.features_waiting` (default 2) to cap
how many features may sit in `acceptance` at once.
- Every report records wall time and token use per step (`tools/usage-report`), so the process is
  tuned from numbers.

## Owner steps

Anything only the owner can do for this feature (accounts, credentials, devices, a real site) is
listed in the brief under "Owner steps" and requested at Gate A, not discovered during the build.
