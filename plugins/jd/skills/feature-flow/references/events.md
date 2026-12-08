# Flow events

The `flow-view` pane (`/flow`) and the status line draw the timeline from
`<paths.data>/flow-events.jsonl`. It holds one JSON line per event and new lines are only
ever appended. Every event is written by the tool, never by hand, so the timestamps are real:

```bash
node <plugin>/tools/flow-event/event.mjs --repo <repository root> \
  --feature <ID> --phase <phase> --event <event> [--step "<text>"] [--note "<text>"]
```

`<plugin>` is two folders above this skill. A failing call is reported in the reply and never
stops the flow. The file is state like the others: commit it with the feature's other files.

| Phase | Covers |
|---|---|
| `brief` | `feature.md`: drafting the brief and scenarios, and owner corrections |
| `build` | `build.md` steps 1-6 and 8-10 |
| `verify` | `build.md` step 7, and step 9 when it repeats step 7 |
| `acceptance` | waiting for the owner's verdict, the PR and a long soak |
| `rework` | a verdict with notes, until the rework build starts |
| `stopped` | a stop report is open |
| `done` | the feature is `done` |

| Event | When |
|---|---|
| `start` | a phase or a step starts (`--step "build 5"`, `--step "T-012"`) |
| `pass` / `fail` | a task, a review or a verification ends; `fail` carries the counter in `--note` |
| `wait` | the flow waits for a person (Gate A, Gate B, PR merge, an owner action) |
| `resume` | a person answered and the flow continues |
| `stop` | a stop report was written; `--note` holds its reason slug |
| `done` | the feature was accepted and integrated |

The pane draws the full roadmap (brief, Gate A, build steps 1-10, Gate B, done), so `--step`
follows fixed spellings: `build <n>` for each step of `build.md` (a fix inside step 7 keeps
`build 7`), the task ID (`T-012`) for task events in step 5, and no step for `brief`,
`acceptance` and `done` events.

Write an event at each of these points, in the same step that updates the status file:

- Every time "Current step" changes: `start` with that step.
- Every status change in `feature.md`: `start` of the matching phase (`stopped` writes `stop`;
  `done` writes `done`).
- Every task in `build.md` step 5: `start` when it is set `ai_running`, `pass` when it is set
  `review`, `fail` on each counted attempt.
- Gate A and Gate B: `wait` when the reply asks the owner, `resume` when the explicit answer
  arrives.

## Test run events

Every scenario-suite run appends one `run` event when it ends, so run time comes from data:
implementers for their own and impacted scenarios, fix-cycle reruns, `--only` reruns, gate suite
runs, and `jd:qa-runner` in every mode. Start every suite command through `--wrap`, so the event
cannot be forgotten:

```bash
node <plugin>/tools/flow-event/event.mjs --repo <repository root> --event run \
  --kind <own | impact | targeted | gate | nightly | release> --selection "<IDs or suite>" \
  [--feature <ID>] [--step <task ID or "build 7">] --wrap -- <suite command and its arguments>
```

`--wrap` runs the command with its output untouched, then appends the `run` event with `start`,
`end`, `duration_ms`, `exit_code` and `result` (`pass` on exit 0, `fail` otherwise, `env-blocker`
when the command cannot start), and exits with the command's exit code. Several words after `--`
run without a shell; one quoted string runs through the shell (needed for pipes, `&&`, or `.cmd`
wrappers such as `npx` on Windows).

When a run cannot be wrapped (it was started by another tool, or already ran), note the start time
before it (`date -Iseconds`, or `Get-Date -Format o` in PowerShell) and record it afterwards:

```bash
node <plugin>/tools/flow-event/event.mjs --repo <repository root> --event run \
  --kind <own | impact | targeted | gate | nightly | release> --selection "<IDs or suite>" \
  --start <ISO time> [--end <ISO time, default now>] \
  --result <pass | fail | env-blocker | blocked | empty> --passed <n> --failed <n> --skipped <n> \
  [--feature <ID>] [--step <task ID or "build 7">]
```

`--feature` is left out only for nightly and release runs. `env-blocker` records a run stopped by
`env_check` or reclassified as an environment fault (`build.md`, "Environment check"). Like the
lock events, `run` events stay out of the pane's roadmap. `tools/usage-report` and
`tools/flow-metrics` sum them into "Test runs" (count, total and longest duration, per feature)
and the lock events into "Resource waits" (total wait per resource and per feature).

## Resource lock events

`tools/resource-lock` appends these itself (never by hand). They carry `resource` and `who`, plus
`feature` and `step` when the caller passed `--feature` and `--step`, and no phase. The pane keeps
them out of the roadmap and lists them under Recent.

| Event | When | Extra fields |
|---|---|---|
| `lock-wait` | a request has to queue behind a holder or earlier waiters | `note`: waiters ahead |
| `lock-acquire` | the lock is taken | `wait_ms` |
| `lock-release` | the lock is given back | `held_ms` |
| `lock-timeout` | `--timeout` ran out before the lock was free | `wait_ms` |
| `lock-clear` | a stale lock was cleared (holder process gone, or past its stale limit) | `who`: the old holder, `note`: why |

By hand, for a tool that keeps its own lock: `event.mjs --event lock-acquire --resource <name> --who
<label> [--wait-ms <n>] [--held-ms <n>] [--feature <ID>]`.
