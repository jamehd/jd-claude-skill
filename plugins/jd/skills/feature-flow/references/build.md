# /jd:build <ID>

Stop immediately for anything on the stop list in SKILL.md; never touch `acceptance.forbidden`.
Stay on the feature branch: do **not** run superpowers:finishing-a-development-branch or
superpowers:using-git-worktrees, and never merge here. Merging happens only in `accept.md`.

## Preconditions — stop and report if one fails

- Status: the feature is `brief-review` (first build), or `building` (resume or rework).
  `idea` → run `feature.md` instead and stop. `stopped` → resume only through `next.md`.
- Approval: `approvedAt` in `feature.md` is set. If it is empty, the status is `brief-review`, and
  the owner typed `/jd:build <ID>` themselves, that is the approval: set `approvedAt`, write
  `Approved by owner: <date>` in the brief, set its scenarios to `approved`. Otherwise ask and stop.
- `acceptance.md` exists and has at least one scenario.
- Fewer than `limits.features_active` other features are in `building` or `stopped`, and fewer than
  `limits.features_waiting` are in `acceptance`, none of which this feature `needs`
  (`tiers.md`, "Pipelining features").
- Every `needs` ID is done.
- An action with `pending: true` is allowed only when the brief's "Delivers" section names it.

## Counters

- A task's `attempts` counts failed fix cycles for that task; its limit is `attemptLimit` in the
  task file (default `limits.fix_attempts`).
- `featureFixAttempts` in `feature.md` counts fix-and-verify cycles in steps 6, 7 and 11 (one per
  cycle, however many findings it fixes); its limit is `featureFixLimit` (default
  `limits.fix_attempts`).
- Counters are never reset. When a counter reaches its limit: write a stop report
  (`templates/stop-report.md`) into the task file or report and into `paths.status`, set
  `stoppedFrom` to the current status, set `stopped`, append a `stop` flow event, tell the person
  named in it, and end.
- Every stop report follows `templates/stop-report.md`, including its `## Stops` row.

## Environment check

`actions.env_check` (optional; skipped when missing or pending) checks the machine before a
scenario suite runs: whatever the project defines, for example memory headroom, the container
engine up, ports free, a freshly booted device. It exits non-zero and prints the reason when the
machine is not fit to run scenarios.

- Run it right before every scenario-suite run: an implementer's own and impacted scenarios in
  step 5, fix-cycle reruns through `actions.test_scenarios_only`, and every `jd:qa-runner` run
  (gate, targeted, nightly, release), which runs it itself.
- A failing check is an **ENVIRONMENT BLOCKER**, not a scenario failure: run no scenario, fix the
  environment (start the container engine, free the port, cold-boot the device), run the check
  again, then run the suite. When the fix needs the owner (hardware, their machine, an account),
  stop for an owner step (`templates/owner-action.md`) with reason `environment` instead.
- A scenario failure whose evidence shows an environment fault (device not responding, a process
  killed for memory, a container, port, device or lock left over by an earlier run) is reclassified
  the same way; write the evidence into the task file or the report before fixing the environment.
- Environment blockers never count against a task's `attempts` or `featureFixAttempts`. The report
  lists each one ("Environment blockers"). The same blocker again right after its fix, or a third
  blocker in one step, stops the build with reason `environment`.
- A fault that `env_check` did not catch becomes a follow-up task to extend the check.

## Shared resources

`resources` in `project.yaml` names what agents on this machine share, for example one emulator.
Implementers, fixers and `jd:qa-runner` take a declared resource through the lock tool before
using it, and never through an ad hoc lock file:

```bash
node <plugin>/tools/resource-lock/lock.mjs run <resource> --who <task ID or qa-runner> --feature <ID> --repo <repository root> -- <command>
```

- `run` waits its turn in a first-in, first-out queue, runs the command, always releases and
  returns the command's exit code. For a few commands in a row, use `acquire` before and
  `release` after with the same `--who`, and `--stale` longer than the work.
- An action that lists `resources` runs this way; so does any other command that uses a declared
  resource (a single device test, a real-provider check). Several resources are taken in the
  order of `resources`, by nesting `run`.
- Hold a resource only while the command runs: never across code edits, reviews or waits for
  other work. `env_check` runs inside the lock when it checks the resource.
- `lock.mjs status` shows the holder, how long it has held the lock, and the queue. Locks live in
  `<git common dir>/jd-locks/`, shared by every worktree and never committed (`--dir` or
  `JD_LOCK_DIR` when several repositories share a device). A holder whose process is gone, or
  with no sign of life past its stale limit, is cleared with a warning.
- Every wait, acquire and release is a flow event (`events.md`), so the report shows time lost
  queueing.

## Steps

Write "Current step: build <n>" to `paths.status` as each step starts, and append the matching flow
event (`events.md`: phase `build`, or `verify` for step 7).

1. Set `building` in `feature.md` and the status file; on the first build (from `brief-review`) overwrite `pluginVersion` from
   `<plugin>/.claude-plugin/plugin.json` (`<plugin>` is two folders above this skill); rework keeps it. On rework, read the report's verdict table
   and rework history first; change only what the notes require.
2. Git: if the folder is not a repository, initialise it on `git.main`, commit the existing files,
   push to `git.remote`. Then create or switch to `git.branch_pattern`, based on `git.main`.
3. Plan with superpowers:writing-plans into task files in `paths.tasks` from `templates/task.md`
   (IDs `T-NNN`, `epic: <ID>`). Existing task files keep their counters; re-planning must
   **never reset** them, only add or amend.
   - Set `risk` on every task (`tiers.md`) and size tasks for one implementer session; test
     harnesses, load and soak tooling are their own tasks.
   - Harness first (`tiers.md`): a task that creates new test tooling for a real device or a real
     external provider (a device driver, a real-push or real-payment check, a provider sandbox
     client) is planned before the product tasks whose scenarios depend on it, and those tasks
     name it under "Depends on". It is done only after its known-good path check passes and is
     recorded under "Known-good path" in its task file.
   - More than `limits.feature_tasks` tasks → stop and propose a split to the owner, unless the
     brief records that the owner kept the feature whole.
   - Process debt first (`tiers.md`): a missing `test_scenarios_only` or `test_scenarios_nightly`,
     a gate suite slower than `quality.gate_suite_minutes`, or a soak that cannot fail fast gets
     its own task ahead of the product tasks, unless the brief records that the owner deferred it.
   Quote titles and values that contain `:` in the frontmatter, or the board skips the file.
4. Write one automated test per scenario and per quality budget in `acceptance.md` first; confirm they fail; record test
   names in `acceptance.md` and `paths.scenarios`, and correct each scenario's `Modules` to the real paths
   once the plan has fixed them. Put each test in the suite its row names
   (`gate` or `nightly`); `owner` scenarios get no test (`owner check`); waits the product must observe use scaled, configurable values in `gate`.
5. Implement with superpowers:subagent-driven-development and superpowers:test-driven-development,
   one task at a time, models per the task's `risk` and size (`tiers.md`). Set a task
   `ai_running` while it runs and `review` when its tests pass, appending a flow event for each
   (`start`, `pass`, and `fail` on every counted attempt; `--step` is the task ID).
   - Every implementer prompt carries the rules the reviews will apply, so findings are prevented
     instead of found late: the project's `CLAUDE.md` rules, the comment rule (Rule 2 of
     `../start-conversation/SKILL.md`), the error contract
     (`error-standard.yaml` when the repository has one), and for `medium` and `high` tasks the
     checklist rows of `../../agents/security-reviewer.md` that match the task's area. Before
     reporting done, the implementer checks its own diff against them and records the result
     under "Self-check" in the task file; an item it could not satisfy is written there, not hidden.
   - Implementers run the inner loop only: `actions.test_all`, the task's own scenarios and the
     impacted scenarios of other features through `actions.test_scenarios_only`, after
     `actions.env_check` ("Environment check") and through the resource lock when they use a
     declared resource ("Shared resources"). They never run or wait for the gate suite, load or
     soak, except when impact selects the whole gate suite (below).
   - Impact regression, before a task goes to `review`: run
     `node <plugin>/tools/impact/impact.mjs --repo <repository root> --task <task ID>`. It maps the
     task's changed files (its commits plus uncommitted changes; `--base <rev>` for another range)
     to `active` scenarios through the `Modules` column of `paths.scenarios` and
     `impact.shared_paths`, and prints their IDs in the form `test_scenarios_only` takes. Run them
     together with the task's own scenarios. When it reports the whole gate suite
     (`impact.always_full`), run `actions.test_scenarios` instead. A failure there is fixed in the
     task and counts against its `attempts`, like any other. Record the IDs and results under
     "Self-check"; scenarios it lists as without `Modules` are noted there, not run.
   - Every scenario-suite run (own, impacted, fix reruns) appends a `run` flow event with its kind,
     selection, start, result and counts (`events.md`, "Test run events").
   - Each task review uses superpowers:requesting-code-review for spec and quality; a `high` task
     also gets `jd:security-reviewer` on its commits. Critical/High findings are fixed within the
     task (they count against its `attempts`). The quality review also checks the diff against the
     comment rule: each forbidden comment the diff adds is a Minor finding, fixed in the task
     without counting against `attempts`.
   - On failure use superpowers:systematic-debugging and increment that task's `attempts`; check
     the limit before every new attempt. An environment blocker is not a failure here
     ("Environment check").
   - Failure verdict: when a scenario fails while its test harness is new or changed in this
     build, the debugger first writes a verdict under "Failure verdicts" in the task file, before
     any fix: `harness` (the test tooling is wrong), `product` (the product is wrong) or
     `environment` (the machine is wrong), each with the evidence that decides it (log lines,
     a rerun on the known-good path, a manual check). A `harness` fix goes to the harness task
     and counts against its `attempts`; a `product` fix to the product task; `environment`
     follows "Environment check" and counts nowhere. One failure may get two verdicts, one per
     cause, each with its own evidence.
   - When this feature creates an action named in "Delivers", run it once; if it works, set its
     `pending: false` in `project.yaml` immediately so the following steps use it. A measuring tool
     gets the short dry run in `quality.md` before its task is done.
6. Whole-branch review, by the feature's tier: `low` skips it (task reviews suffice); `medium`
   runs superpowers:requesting-code-review once over the branch; `high` also dispatches
   `jd:security-reviewer` with the branch range (`git merge-base <git.main> HEAD`..`HEAD`) and the
   brief. Critical/High findings must be fixed; fixing findings is a counted cycle. Run the skills
   in `audits.always` here too, so all findings are fixed in one cycle before verification.
   Every review of this feature ends here: after step 6 the code is frozen except for fixes, and
   each fix is reviewed on its own diff before anything is re-measured (`tiers.md`, "Order").
7. Rebase on `git.main`, then verify once, fast checks before measurements (`tiers.md`, "Order");
   take `measure.lock` for the measurements; all must pass:
   - Dispatch the `jd:qa-runner` agent in gate mode with this feature's ID, its tier and the `when`
     conditions that hold. It runs the gate suite plus every scenario of this feature, then
     `actions.test_all`, `actions.test_integration`, `actions.lint`, `actions.gen_check`, the
     matching conditional actions and the quality actions the tier calls for (`tiers.md`,
     `quality.md`). Only its `QA RESULT: PASS` counts; copy its tables into the report. `FLAKY`
     and `NO TEST` are failures. `QA RESULT: ENVIRONMENT BLOCKER` is not: fix the environment and
     dispatch it again ("Environment check").
   - The audits from step 6 are already done; rerun them only on code changed since.
     The UI audit uses `design_system` and records "no UI surface in changes" when there is none.
     Skills in `audits.when_schema` when schema or queries changed.
   - A failure of a scenario whose harness is new or changed in this build first gets a failure
     verdict (step 5) in the task file of the harness or product task it points to.
   - A failure (not an environment blocker) is a counted cycle: fix, review the fix's diff (code review; plus
     `jd:security-reviewer` when the feature or the touched task is `high`), rerun the failed and
     touched scenarios with `actions.test_scenarios_only`, then dispatch `jd:qa-runner` in gate mode
     once more. Measurements that passed and whose code path the fix did not touch are kept.
   - List Medium/Low findings in the report and add follow-up features or tasks.
   - A still-pending action is reported as not yet available, never as passed.
   - The full `test_soak` does not run here by default: it runs nightly on `git.main` and gates the
     release (`tiers.md`). Only when the brief chose `merge`, start it on the verified commit in the
     background and continue; its result is checked in `accept.md`.
   - `quality.heavy_measurements: release`: `test_load`, `test_soak_short` and `test_soak` do not run
     here; budgets they measure are `MEASURED AT
     RELEASE` in the report and do not block step 7 (`quality.md`, "Where heavy measurements run").
8. Commit with `git.commit_footer`; push the branch.
9. Start the acceptance environment: `actions.acceptance_up`, `actions.acceptance_seed`,
   `actions.acceptance_run` when `acceptance_run` is set and not pending, otherwise `actions.dev_up`,
   `actions.dev_seed`, `actions.dev_run` (missing or pending ones are skipped). Confirm there that the
   try-it steps work, `owner` scenarios first, without changing real data beyond what the steps
   themselves do and never touching `acceptance.forbidden`; any fix here is a counted cycle and
   repeats step 7.
10. Report: `report.md` is **created once** from the template on the first build; later builds
    update it in place and keep `Rework round` and the rework history. Fill "Time and cost" with
    `node <plugin>/tools/usage-report/usage.mjs --repo <repository root> --since <first commit of the branch>`
    (`<plugin>` is two folders above this skill), including its "Test runs" and "Resource waits"
    tables from the flow events, and the gate suite duration against `quality.gate_suite_minutes`. Fill the `Plugin version` row from `pluginVersion`. Write "How to
    start the environment" with the actions step 9 used and the try-it guide for
    `acceptance.environment`, `owner` scenarios first, including the scenarios one owner account
    cannot cover there.
11. Set `acceptance` in `feature.md` and the status file, and append the `acceptance` `wait` flow
    event (Gate B). Reply with results, the acceptance environment (`acceptance.environment`) and
    how to start it, and the try-it guide with the `owner` scenarios first; ask for `/jd:accept <ID> ok` or notes per scenario. When a
    long soak is running for this feature, say when it ends and that the merge waits for it.
    Otherwise say that the full soak runs nightly after merge and gates the release, or with
    `heavy_measurements: release` that its load and soak budgets are measured by the release run. Then, when the
    queue has a next feature whose brief is approved, continue with it (`tiers.md`, "Pipelining
    features").
