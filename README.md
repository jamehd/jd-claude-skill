# jd-claude-skill

Personal Claude Code marketplace by **jamehd**. Houses the `jd` plugin and any future plugins under one namespace.

## What's inside

### Plugin `jd`

A growing library of personal engineering skills that work across projects: project specifics live in `<repo>/project-board/project.yaml` (reference: `plugins/jd/shared/project-config.md`). After install, every skill is namespaced `jd:<name>` and every command is invoked as `/jd:<name>`.

| Skill | Description |
|-------|-------------|
| `jd:ui-design-audit` | UI audit against `DESIGN_SYSTEM.md` / `design-theme-*.html` or a built-in default checklist. Reports severity-grouped, file+line-anchored findings. |
| `jd:error-audit` | Error-handling audit across code patterns, logging, notification routing, and user messages. Supports Node.js/TypeScript, Go, Frontend (React/Vue/Next.js) and Flutter/Dart, including monorepos that mix them. Conformance mode enforces an adopted `error-standard.yaml` (from `jd:architect-error-system-design`): unknown codes, ad-hoc errors on covered paths, HTTP-status mismatch, hardcoded messages, registry drift. Outputs severity-classified report + per-finding fix files. Read-only. |
| `jd:db-audit` | Layered database audit. A static layer over the Prisma schema (missing FK indexes, timezone-naive timestamps, cascade and type review) and a runtime layer over the live PostgreSQL database (performance, security, schema, configuration, operations). Per-project scope, auto-detected or from `db-audit.config.json`. The runtime layer needs a read-only DB connection. Outputs a unified severity-classified report plus reviewable schema and SQL fixes (never executed). |
| `jd:architect-error-system-design` | Design and scaffold a unified, project-wide error system. Produces a language-agnostic error contract (`error-standard.yaml`: codes, HTTP mapping, localized messages, log/alert policy) plus idiomatic code per language. Adapters: TypeScript (Node/Next.js App Router) and Go; pluggable for more. Writes code behind human-gated decisions. The architect counterpart to `jd:error-audit`, which enforces the contract. |
| `jd:start-conversation` | Baseline working conventions applied to every conversation: English-only docs and source code, no code comments by default (only a constraint, gotcha or reason the code cannot express; restating code, section banners, change history, empty docstrings and commented-out code are always forbidden), and mirror the user's conversation language (reply in Vietnamese when the user writes Vietnamese). Auto-loaded each session via a SessionStart hook; the user's explicit instructions always take precedence. |
| `jd:auto` | Autonomous end-to-end delivery: brainstorm, spec, plan, worktree, subagent TDD, review with domain audits, then integration per `git.integration` (PR by default), stopping only for architectural, hard-to-reverse or destructive decisions. Models, audits, design system and e2e notes come from `project.yaml`; runs on defaults without it. Board mode is commit-only. |
| `jd:plan-batch` | Morning planning pass for the project board: shapes rough intents and backlog items into agent-ready tasks (scope, `needsE2e`, requirement IDs, locked decisions), promoting to `ready` only on explicit operator OK. Requires `project.yaml`. |
| `jd:project-board` | Sets up and runs the Project Board dashboard (LAN web board that tracks tasks as markdown and dispatches them to headless Claude Code) for a repository, on Windows or Linux. Requires `project-board/project.yaml` and creates it from a template. |
| `jd:feature-flow` | Feature lifecycle for AI-built projects: the owner gives requirements and accepts, the AI drafts briefs with numbered acceptance scenarios (Gate A), builds with subagents test-first, verifies in proportion to risk (tiers `low` / `medium` / `high`: fast `gate` scenarios and a short fail-fast soak every build; `nightly` scenarios and the full soak gate the release, not the merge; reviews finish before long runs) with numeric quality budgets (crashes, leaks, performance) plus `jd:error-audit` / `jd:ui-design-audit`, records time and token use per build (`tools/usage-report`), records plugin version and a reason category per correction, rework and stop and reports metrics (`tools/flow-metrics`), prepares a dev environment for acceptance (Gate B) and merges only after acceptance. Hard limits (3 failed test-fix attempts and 3 review rounds per task, 2 rework rounds, one active feature by default; configurable in `limits.*`) with stop reports instead of loops. `git.integration` chooses pull-request or merge-after-acceptance. Every step change appends a timestamped event (`tools/flow-event`) that the `/flow` pane draws as a timeline. Each task reruns the scenarios of other features it may break (`tools/impact`, `Modules` column), agents queue for shared devices through `tools/resource-lock`, an optional `env_check` turns an unhealthy machine into an environment blocker instead of scenario failures, new device or real-provider test harnesses are proven first, and every suite run and lock wait is timed. Build verification runs the whole gate suite while it fits its time budget, then switches to the feature's and the branch's impacted scenarios (`quality.gate_selection`), with the whole suite nightly and at release. Every subagent gets an explicit model by task risk, briefs show the design options for existing systems, Gate B guides are written in the owner's language, and credentials never go through the conversation. Project values in `project-board/project.yaml`, state in `project-board/data/`. |

| Command | Description |
|---------|-------------|
| `/jd:auto <request>` | Deliver a defined change autonomously, from brainstorm to PR (or merge after acceptance). |
| `/jd:plan-batch [intents]` | Shape the day's intents and backlog into agent-ready board tasks. |
| `/jd:project-board [path\|action]` | Set up, build, run or restart the Project Board for a repository. |
| `/jd:ui-design-audit [scope]` | Run the UI design audit. Optional `scope` argument restricts to a path. |
| `/jd:error-audit [scope\|stack\|conformance\|dry-run]` | Run the error-handling audit. Optional argument: scope path, stack filter (`nodejs`/`go`/`frontend`/`flutter`), `conformance` to check only against `error-standard.yaml`, or `dry-run` to list checks. |
| `/jd:db-audit [layer\|category\|url\|dry-run]` | Run the layered database audit. Optional argument: layer (`prisma`/`runtime`), category filter (`performance`/`security`/`schema`/`configuration`/`operations`), connection URL, or `dry-run`. |
| `/jd:architect-error-system-design [language\|path]` | Design and scaffold the unified error system. Optional argument: a language (`typescript`/`go`) to restrict the adapter, or a path to scope discovery. |
| `/jd:start-conversation` | Re-apply the baseline working conventions on demand (also auto-loaded each session via a SessionStart hook). |
| `/jd:status` | Feature flow: short summary of the active feature, items waiting for the owner, the queue and done features. |
| `/jd:next` | Feature flow: continue from the status file until the next gate or stop. |
| `/jd:feature <ID\|text>` | Feature flow: check needs and draft the brief and acceptance scenarios for owner approval (Gate A). |
| `/jd:build <ID>` | Feature flow: build an approved feature, re-run all accepted scenarios, audit, prepare dev acceptance (stops at Gate B). |
| `/jd:accept <ID> ok\|notes` | Feature flow: record the verdict — merge on ok, or start a rework round with notes. |
| `/flow [repo path]` | Toggle the feature-flow pane beside the chat (stepper, timeline, waiting items, queue); a path watches another repository, `.` returns to the working directory. Registered by the `flow-view` hooks module, so it has no `jd:` prefix. |

| Agent | Description |
|-------|-------------|
| `jd:qa-runner` | Read-only tester (Sonnet). Runs the acceptance scenario suite and verification actions from `project.yaml`, retries a failing test once to flag flakes, reports pass/fail per scenario with evidence. Never edits or fixes. Used by `jd:feature-flow` builds and for nightly regression runs. Complements the audits: audits read code, `qa-runner` runs the product. |
| `jd:security-reviewer` | Independent, read-only security review (Opus) of a git range: authentication, authorization, injection, secrets, personal data, payment integrity, uploads, client storage, dependencies. Severity-graded findings with exploit steps and fixes; verdict `BLOCK` on Critical/High. Used by `jd:feature-flow` when auth, personal data, payment or uploads change. |

Agents ship in `plugins/jd/agents/` as subagent types `jd:<name>` and are available to any session that has the plugin installed.

## Upgrading to 0.45.2

From the first feature built on 0.45.1. All new keys are optional.

- **`tools/impact`: fewer false whole-suite runs.** New keys `impact.full_exclude` (globs under `always_full` that never select the whole gate suite, e.g. `**/*_test.go`) and `impact.full_on_additions` (default `true`; `false` lets an `always_full` file that only gained lines, such as a new scenario-registry entry, select only its impacted scenarios). The tool prints which files selected the whole suite and which were skipped and why. `always_full` should list shared test runtime, not files every feature edits to register scenarios; seed data usually belongs in `shared_paths`.
- **`sleep-guard` hook.** A PreToolUse hook refuses Bash and PowerShell commands that poll with a sleep loop or sleep 30 s or more, in repositories with `project-board/project.yaml`; it points to `run_in_background` or Monitor. Turn it off with `hooks.conventions: false`.
- **Quiet machine for step 7.** Build verification starts only after every subagent of the build finished and `env_check` passes; a gate run beside running agents ran out of memory and was lost.
- **Checked Gate B commands.** Every command in the try-it guide is run or its programs, paths, branches and task names are checked before it goes into the guide; install and deploy commands name their target and how to see the new version.
- **Process decisions in the repository.** A standing owner decision about acceptance, environments, CI or schedules goes into `project.yaml` or `CLAUDE.md`, not only into the assistant's memory.

## Upgrading to 0.45.1

No configuration change. `quality.gate_selection: impact` now means the whole gate suite runs only for a release: `/jd:accept` no longer starts a background full run after the merge (that remains for `auto` without a nightly run). `jd:qa-runner` release mode runs `test_scenarios` when `test_scenarios_nightly` does not exist, so projects with a single suite get the whole gate suite checked before every release.

## Upgrading to 0.45.0

Changes from the usage data of a month-long project (8 features, 72 tasks, 249 transcripts). All new keys are optional; without them a project behaves as in 0.44.1, except where noted.

- **Explicit models for every subagent.** `jd:feature-flow` and `jd:auto` pass `model` on every Agent dispatch: implementers, fixers and reviewers of `low` and `medium` tasks use `models.small_task`, `high` tasks `models.large_task`, audits and exploration `models.small_task` (`references/tiers.md`, "Agents and cost"). Before, an omitted model inherited the coordinator's, so most subagent work ran on the largest model. A task's risk now comes from its own diff, with the reason in the task file (`Risk reason:`).
- **Subagent working rules.** Implementer and fixer prompts require the Edit and Write tools for file changes (no heredocs, `sed -i` or patch scripts, which failed often and are refused in worktrees) and background runs or Monitor instead of `sleep`.
- **Gate selection.** New key `quality.gate_selection` (`auto` default, `full`, `impact`). With `auto`, build step 7 runs the whole gate suite while the last full run fit `quality.gate_suite_minutes`, and the feature's scenarios plus `tools/impact` over the whole branch once it did not; the whole gate suite then runs in `jd:qa-runner` nightly or release mode, or once in the background after the merge. `gate_suite_minutes: 0` keeps the whole suite every build. Reports add "Gate suite growth". `jd:qa-runner` gate mode takes a gate scope.
- **Review rounds counted apart.** New task fields `reviewRounds` / `reviewLimit` and key `limits.review_rounds` (default 3): Critical/High review findings no longer use up `attempts`, which now count only failed test-fix cycles. Limits are checked before a new round starts. Existing task files without the fields start at 0.
- **Owner-facing acceptance.** The try-it guide and "How to start the environment" are written in `language.owner`, as numbered steps with exact commands and expected results, and the whole guide is pasted into the Gate B reply. The status file adds started time, progress and a time-left estimate from recorded runs; the owner gets short progress messages at task done, step 7, stops and Gate B (push notifications when available).
- **Existing systems in the brief.** New brief section "Existing systems and design options": for a feature that touches a system already in use, two or three integration options with the change in that system, added load, behaviour when the new system is down, and rollback.
- **Credentials.** Never requested or repeated in the conversation: an owner action names the git-ignored file and variables (new "Secrets" section in `templates/owner-action.md`); a pasted credential is stored there and flagged for rotation.
- **Audits table.** Reports list only configured audit skills (no more "not available" rows).
- **`jd:error-audit` Flutter/Dart.** Seven new patterns (`patterns/flutter/`: future and stream errors, swallowed exceptions, global handlers, raw errors shown to users, `print` in error paths, HTTP/Dio error mapping) with broken/clean fixtures; stack detection finds `pubspec.yaml` apps, also nested in monorepos. Needs ripgrep with PCRE2.
- **Tools.** `tools/flow-event` gains `--wrap -- <command>`, which runs a suite command and records its `run` event (start, end, exit code, result) itself; `jd:qa-runner` and implementers use it. `tools/flow-metrics` reads token totals from each report's "Time and cost" table when the feature branch is gone (it was empty for merged features). `tools/flow-eval` stops with exit 2 and the first error when no case finished, instead of writing an all-`incomplete` comparison.

## Upgrading to 0.44.1

No configuration change. `tools/impact` selects only `gate` and `nightly` scenarios (release budgets are measured by load, soak or bench, which a targeted scenario run cannot execute) and treats `—`, `–`, `-`, `none` and `n/a` in the Modules column as empty.

## Upgrading to 0.44.0

Five process changes from a retrospective of a long, device-heavy build. All new `project.yaml` keys are optional and backward compatible: without them a project behaves as in 0.43.0.

- **Environment check.** New optional action `actions.env_check: { run: "<command>" }`: checks the machine (memory headroom, container engine up, ports free, a freshly booted device; the project defines it) and exits non-zero with the reason. It runs before every scenario-suite run (implementer inner loop, fix reruns, every `jd:qa-runner` mode). A failing check, or a scenario failure whose evidence shows an environment fault, is an ENVIRONMENT BLOCKER (`QA RESULT: ENVIRONMENT BLOCKER`, scenario result `ENVIRONMENT`): the environment is fixed and the run repeated, and it never counts against `attempts` or `featureFixAttempts`. Reports list environment blockers.
- **Shared-resource lock.** New key `resources: [<name>, ...]` (for example `[emulator]`) and optional `actions.<name>.resources: [<name>, ...]` on actions that use one. New `tools/resource-lock` (`acquire`, `release`, `status`, `run <resource> --who <label> -- <command>`): a first-in, first-out lock in `<git common dir>/jd-locks/`, shared by every worktree; dead or stale holders are cleared with a warning. Implementers, fixers and `jd:qa-runner` take declared resources only through it. Each wait, acquire and release is a `lock-*` flow event.
- **Impact regression.** New `Modules` column in `acceptance.md` and the scenario catalogue (comma-separated paths or globs of the code a scenario exercises), and keys `impact.shared_paths` and `impact.always_full` (lists of paths or globs). New `tools/impact --task <ID>` prints the IDs of active scenarios whose modules a task changed, for `actions.test_scenarios_only`; a change under a shared path selects every scenario listing anything inside it, one under `always_full` the whole gate suite. Implementers run them before a task goes to review and fix failures in the task.
- **Timed test runs.** Every scenario-suite run appends a `run` flow event (kind, selection, start, end, result, passed/failed/skipped). `tools/usage-report` and `tools/flow-metrics` add "Test runs" and "Resource waits" sections, and the report's "Time and cost" includes them.
- **Test harness first.** Tooling for a real device or a real external provider is planned before the product tasks that depend on it and is done only after a known-good path check, recorded in the task file. While a harness is new or changed, each failure of its scenarios gets a `harness` / `product` / `environment` verdict with evidence under "Failure verdicts" in the task file before a fix. New reason slug `test-harness`.

To adopt: add `actions.env_check` with a check script; list the shared devices under `resources` and add `resources: [...]` to the actions that use them, then drop any hand-made lock files in favour of `tools/resource-lock`; add a `Modules` column to the scenario catalogue and `acceptance.md` files (empty cells are allowed: such scenarios are selected only with the whole gate suite, and `tools/impact` lists them), fill it for active scenarios, and set `impact.shared_paths` (shared test helpers, seed data, authentication, rate limits) and `impact.always_full`. Run events need no setup. Existing task files keep working; new ones get "Known-good path" and "Failure verdicts" sections.

## Upgrading to 0.43.0

New scenario suite `owner` (besides `gate` and `nightly`): scenarios that need the acceptance environment's real data (for example a read-only clone of production). The owner checks them at Gate B; they need no automated test (`owner check`), and `jd:qa-runner` never runs them in any mode and lists them as `OWNER (checked at acceptance)`, never as `NO TEST` or a failure. Optional `project.yaml` actions `acceptance_up`, `acceptance_seed`, `acceptance_run`: when `acceptance_run` is set, build step 9 (also after rework) starts `acceptance.environment` with them instead of `dev_up` / `dev_seed` / `dev_run`. The try-it guide in `acceptance.md` and `report.md` is written for `acceptance.environment` with the owner's own accounts, lists `owner` scenarios first and names the scenarios one owner account cannot cover there; the Gate B request names the environment and how to start it. `shared/project-config.mjs` exports `SCENARIO_SUITES` and `acceptanceStartActions`, and validates the `acceptance_*` actions. Existing projects need no changes; to adopt, add the actions and tag real-data scenarios `owner`.

## Upgrading to 0.42.0

New `project.yaml` key `quality.heavy_measurements`: `build` (default, unchanged behaviour) or `release`. With `release`, build step 7 and `jd:qa-runner` gate and nightly modes no longer run `test_load`, `test_soak_short` or `test_soak`; budgets measured by them are reported as `MEASURED AT RELEASE`, and no nightly load or soak is required. New `jd:qa-runner` `release` mode runs `test_scenarios_nightly` (when present), `test_load` and `test_soak` on a given commit or branch and reports pass/fail per budget; the release gate (`references/tiers.md`) then needs a passing release run on the commit of the new key `git.release` (default `release`). The owner may ask for a release run at any time on the current source. Both keys are parsed and validated by `shared/project-config.mjs`. Existing projects need no changes; to adopt, set `quality.heavy_measurements: release` and `git.release`, and add "Last release run" under "Release readiness" in the status file.

## Upgrading to 0.41.1

The `/flow` pane's Recent card lists the six newest events first, sorted by timestamp rather than file order; without `flow-events.jsonl` it sorts the status file's log by date the same way. No project changes needed.

## Upgrading to 0.41.0

`jd:feature-flow` now records a timestamped event at every step change in `<paths.data>/flow-events.jsonl` (`tools/flow-event`), and the plugin ships a hooks module, `flow-view`: type `/flow` (or `/flow <repo path>`) in any Claude Code session to toggle a pane beside the chat with the active feature's lifecycle stepper (idea → brief → build → accept → done), current step with a live spinner and elapsed clock, fix and rework counters, a full-roadmap timeline (brief, Gate A, build steps 1-10, Gate B, done) with durations, failures and an animated bar on the running step, items waiting for people, recent events and the queue. The status line shows a one-line summary while the pane is closed. The pane needs a Claude Code build with hooks modules (`modules` in `hooks/hooks.json`); older builds ignore it and keep the classic hooks. Projects need no changes: without `flow-events.jsonl` the pane falls back to the status file's log, and the file appears with the next feature-flow step.

## Upgrading to 0.40.0

`jd:start-conversation` Rule 2 is stricter: no comment by default, only a constraint, gotcha or reason the code cannot express. Restating code, section banners, change history, docstrings that repeat the signature and commented-out code are always forbidden; tool directives and license headers stay allowed. Forbidden comments are removed only in the lines an edit already changes. `jd:feature-flow` gives the rule to every implementer, adds a `Comment rule` line to the task Self-check, and its task quality review reports each forbidden comment as a Minor finding (fixed without counting against `attempts`); `jd:auto` does the same in its review. No project changes needed.

## Upgrading to 0.39.1

`tools/flow-eval` compares every case that finished all its runs, even when the cost cap stopped the run; only cases with an error, missing runs or no result are `incomplete`. A case is `worse` only when its score drops by 0.34 or more (two runs in three); one flipped run stays `same`. The default cost cap is now $25 per version, and the history key includes `--runs`. No project changes needed.

## Upgrading to 0.39.0

`jd:feature-flow` records which plugin version built a feature and why it was corrected or stopped (`references/reasons.md`):

- `feature.md` gets `pluginVersion`, a `## Brief revisions` table and a `## Stops` table; `report.md` gets a `Plugin version` row and a Reason column in the rework history; stop reports get a `Reason category` row.
- Reasons are one of `missed-requirement`, `wrong-scope`, `wrong-assumption`, `quality-budget`, `ux-wording`, `defect`, `environment`, `other`.
- `jd:accept ok` runs `tools/flow-metrics` and commits the updated `metrics.md`.
- New tool `tools/flow-eval` replays a project's eval cases against two plugin versions: `node plugins/jd/tools/flow-eval/run.mjs --project <repo> [--old main] [--new WORKTREE] [--plugin-repo <checkout of this repo>] [--cases <dir>] [--max-cost-usd 25] [--runs 3] [--model <name>]`. `--old` defaults to `main`; `--plugin-repo` must be a checkout of the plugin repo (the default works only when run from that checkout). Exit codes: 0 no regression, 1 a case got worse, 2 error, 3 a case was incomplete.

Existing projects: add `pluginVersion:` to open `feature.md` files, the two tables to `feature.md`, and the Reason column to the rework history in `report.md` (older features without them show as `before-0.39`). Create `project-board/evals/` and git-ignore `evals/results/` and `evals/sources/`.

## Upgrading to 0.38.0

`jd:feature-flow` is fast to merge and strict to release (`references/tiers.md`, `references/quality.md`):

- The full `test_soak` gates the **release** for every tier, `high` included; merge needs the gate suite, reviews and `test_soak_short` (at least `quality.soak_short_hours`, default 2). New "Release gate" section: a release needs a passing nightly run and full soak on the release commit; failures on `git.main` become release-blocking tasks listed under "Release readiness" in the status file. A brief can still choose `merge` with the owner's approval and names the production switch for money or legacy paths.
- Soaks fail fast: budgets are checked every `quality.soak_check_minutes` (default 60) and the run stops at the first violation.
- Order is enforced: all reviews finish before load and soak runs; a fix is reviewed on its own diff before anything is re-measured, and passed measurements on untouched paths are kept.
- Measuring tools get a short dry run in the task that builds them; budgets measured above `quality.headroom_pct` (80) of their limit are raised at Gate A; a timing budget missed by at most `quality.timing_retry_pct` (10) is re-measured twice and judged by the median (`jd:qa-runner`).
- Missing `test_scenarios_only` / `test_scenarios_nightly` or a slow gate suite becomes a first task of the next build.
- Pipelining: `limits.features_active` counts only `building` and `stopped`; up to `limits.features_waiting` (2) features may wait in `acceptance` while the next one builds. Timing measurements take `<paths.data>/measure.lock` so they never run on a busy machine.

Existing projects: add the new `quality` keys and `limits.features_waiting` from `templates/project.yaml`, a "Release readiness" section to the status file, and make `test_soak_short` run for `soak_short_hours`.

## Upgrading to 0.37.0

`jd:feature-flow` verifies in proportion to risk (`references/tiers.md`):

- Briefs and tasks carry a risk tier (`low`, `medium`, `high`); the owner approves the feature's tier at Gate A. `high` tasks get `jd:security-reviewer` at task review, not only at the end.
- Implementers receive the review rules up front (`CLAUDE.md`, `error-standard.yaml`, matching `jd:security-reviewer` checklist rows) and record a "Self-check" in the task file before review; audits run before verification so findings are fixed in one cycle.
- Scenarios and budgets carry a suite: `gate` (fast, every build) or `nightly`. New optional actions `test_scenarios_nightly` (all suites) and `test_scenarios_only` (named tests, `{tests}` placeholder) let implementers and fix cycles run only what they touch; `jd:qa-runner` gains `gate`, `targeted` and `nightly` modes and verifies once per build.
- New action `test_soak_short` runs in builds; the full `test_soak` gates release (default) or merge (`quality.long_soak_gate`; `high` always merge, run while the owner accepts).
- Briefs list owner steps up front and are split above `limits.feature_new_scenarios` (8) new scenarios or `limits.feature_tasks` (6) tasks.
- Reports get a "Time and cost" section from `node plugins/jd/tools/usage-report/usage.mjs --repo <repo> --since <rev>`.

Existing projects: add `Suite` columns (missing means `gate`), `risk` and the new `quality`/`limits` keys from `templates/project.yaml`; until the new actions exist, mark them `pending: true` and the old behaviour applies (all scenarios in every build).

## Upgrading to 0.36.0

`jd:feature-flow` briefs gain a "Quality budgets" section: numeric budgets for crashes, leaks and performance, each a `<ID>-Q<n>` scenario measured by new optional actions `test_bench`, `test_load`, `test_soak` and checked by `jd:qa-runner` (`references/quality.md`). New key `quality.bench_regression_pct` (default 10). Existing projects: add the three actions as `pending: true` until a feature delivers them.

## Upgrading to 0.35.0

Adds the `jd:qa-runner` and `jd:security-reviewer` agents. `jd:feature-flow` build step 6 dispatches `jd:security-reviewer` for security-sensitive changes and step 7 runs verification through `jd:qa-runner`. No configuration change is needed.

## Upgrading to 0.34.0

Every skill, hook and the board now read per-project settings from `<repo>/project-board/project.yaml` (keys: `plugins/jd/shared/project-config.md`).

- The board refuses to start without `project-board/project.yaml`; create it with `jd:project-board`. Add it before updating an existing project. For a GameSync-style project, copy the values from the old behaviour (ports, requirement headings, id pattern, e2e host); a worked example is `plugins/jd/tools/project-board/server/src/fixtures/gamesync.project.yaml`.
- The `.env` file in the tool folder is no longer loaded automatically; point `BOARD_ENV_FILE` at it (real environment variables still win).
- The `req-check-stop` hook stays silent until `project.yaml` exists.
- The board's `/api/info` is unauthenticated and returns only the project name.

## Hooks

Registered in `plugins/jd/hooks/hooks.json`. Shell hooks run through `hooks/run-hook.cmd` (works on Windows and Unix); `sleep-guard.mjs` runs with `node`; `flow-view.tsx` is a hooks module loaded by Claude Code itself.

| Hook | Event | Behaviour |
|------|-------|-----------|
| `session-start` | SessionStart | Injects the `jd:start-conversation` conventions. Skipped when env `JD_CONVENTIONS=off` or `project.yaml` sets `hooks.conventions: false`. `language.*` in `project.yaml` takes precedence over the language rule. |
| `sleep-guard` | PreToolUse (Bash, PowerShell) | Refuses a command that polls with a sleep loop or sleeps 30 s or more, pointing to `run_in_background` or Monitor. Active only inside a repository with `project-board/project.yaml` and `hooks.conventions` not `false`. |
| `req-check-stop` | Stop | Advisory reminder when code mapped to a component changed without a matching requirement. Active only when `project.yaml` exists and `hooks.req_check` is not `false`; never blocks. |
| `flow-view` | hooks module | Registers `/flow`, which toggles a feature-flow pane beside the chat: lifecycle stepper, current step, counters, phase timeline from `flow-events.jsonl`, waiting items, recent events and queue. Polls the project files every 2 s and mirrors a summary in the status line. Read-only; shows an empty state outside a `project-board/project.yaml` repository. |

## Tools

| Tool | Description |
|------|-------------|
| `plugins/jd/tools/project-board` | Fastify + React board server used by `jd:project-board`; needs `project-board/project.yaml`; configured by `board.*` and `BOARD_*` env vars (`BOARD_ENV_FILE` for an env file). |
| `plugins/jd/tools/flow-metrics` | Zero-dependency Node CLI: reads every feature folder and writes `metrics.json` and `metrics.md` (rework, stops, brief revisions by reason and plugin version, test runs and resource waits per feature from `flow-events.jsonl`) under `paths.data`. Run by `jd:accept` after each accepted feature. |
| `plugins/jd/tools/flow-eval` | Zero-dependency Node CLI: replays a project's private eval cases (`project-board/evals/`) against two versions of the plugin through `claude plugin eval` and compares scores. See `plugins/jd/tools/flow-eval/README.md`. |
| `plugins/jd/tools/flow-event` | Zero-dependency Node CLI: appends one timestamped event (`--feature`, `--phase`, `--event`, optional `--step`, `--note`) to `<paths.data>/flow-events.jsonl`. Called by `jd:feature-flow` at every step change; read by the `/flow` pane. Also takes the resource-lock events (`--event lock-*`, `--resource`, `--who`, `--wait-ms`, `--held-ms`) and one `run` event per scenario-suite run (`--kind`, `--selection`, `--start`, `--end`, `--result`, `--passed`, `--failed`, `--skipped`); `summary.mjs` totals them for `usage-report` ("Test runs", "Resource waits") and `flow-metrics`. |
| `plugins/jd/tools/impact` | Zero-dependency Node CLI: maps changed files to `active` scenarios through the `Modules` column of the scenario catalogue (plus `impact.shared_paths` and `impact.always_full`) and prints their IDs, comma-separated, as `actions.test_scenarios_only` takes them. `[--task <ID> \| --base <rev> \| --range <a..b> \| --files <a,b>] [--no-worktree] [--format ids\|json] [--sep <text>] [--repo <path>]`; default range: the branch since `git.main` plus uncommitted changes. Run by implementers before a task goes to review. |
| `plugins/jd/tools/resource-lock` | Zero-dependency Node CLI: a first-in, first-out lock for resources one machine shares between agents (`resources` in `project.yaml`, e.g. an emulator). `acquire <resource> --who <label> [--timeout <dur>] [--stale <dur>] [--pid <pid>]`, `release <resource> --who <label> [--force]`, `status [<resource>] [--format md\|json]`, `run <resource> --who <label> -- <command...>` (acquire, run, always release, pass the exit code through); common `--repo`, `--dir`, `--feature`, `--step`. Create-exclusive lock files in `<git common dir>/jd-locks/` (shared by every worktree, never committed; `--dir` or `JD_LOCK_DIR` to share across repositories); a dead holder process or one past its stale limit (default 2h) is cleared with a warning. Each wait, acquire and release is a flow event. Exit codes: 3 timeout, 2 error. |
| `plugins/jd/tools/req-check` | Zero-dependency Node CLI behind the Stop hook; verifies the `Req:` commit trailer against the requirements map. |

## Output convention

All skills follow one rule so a project stays tidy (full spec: `plugins/jd/shared/output-convention.md`):

- Transient reports, fix files, raw scans, and plans go under a single namespaced, git-ignored root: `.jd/<skill-name>/<timestamp>/`.
- Contracts and config that are the source of truth stay at the repo root and are committed: `error-standard.yaml`, `db-audit.config.json`, `error-audit.config.yaml`.
- Scaffolded source code goes where the project's code lives, never under `.jd/`.

## Install

In Claude Code, register this repo as a marketplace once, then install the plugin.

```text
/plugin marketplace add https://github.com/jamehd/jd-claude-skill.git
/plugin install jd@jd-claude-skill
```

After Claude Code restarts, the skills appear in the available-skills list with the `jd:` prefix and the commands appear in the slash menu.

To update later:

```text
/plugin marketplace update jd-claude-skill
```

## Local development

If you're editing the plugin on your own machine and want changes to take effect without re-pushing:

```bash
git clone git@github.com:jamehd/jd-claude-skill.git ~/jd-claude-skill
```

Then in Claude Code, add it as a local marketplace:

```text
/plugin marketplace add ~/jd-claude-skill
```

This mode reads files directly from your working tree — every edit is live after a session restart.

## Layout

```
jd-claude-skill/
├── .claude-plugin/
│   └── marketplace.json
├── plugins/
│   └── jd/
│       ├── .claude-plugin/
│       │   └── plugin.json
│       ├── skills/          one folder per skill, each with SKILL.md
│       ├── commands/        one markdown file per /jd:<name> command
│       ├── agents/          subagent definitions (qa-runner, security-reviewer)
│       ├── hooks/           hooks.json, run-hook.cmd, session-start, req-check-stop, flow-view.tsx
│       ├── types/           state contract of the flow-view hooks module
│       ├── shared/          project-config (reader + docs), requirements parser, output convention
│       └── tools/
│           ├── flow-eval/
│           ├── flow-event/
│           ├── impact/
│           ├── resource-lock/
│           ├── flow-metrics/
│           ├── project-board/
│           └── req-check/
├── README.md
└── LICENSE
```

Adding a new skill: drop a folder under `plugins/jd/skills/<new-skill-name>/` with a `SKILL.md`. Bump the `version` in `plugins/jd/.claude-plugin/plugin.json` and push.

Adding a new plugin (different namespace, e.g. `jd-frontend`): add another folder under `plugins/` and another entry in `marketplace.json`.

## License

MIT. See [LICENSE](./LICENSE).
