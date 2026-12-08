# <ID> — Acceptance report

| Field | Value |
|---|---|
| Rework round | 0/<limits.rework_rounds> |
| Feature fix attempts | 0/<featureFixLimit> |
| Branch | feat/<ID>-<slug> |
| Plugin version | <jd version> |
| Build date | <date> |
| Environment | <from acceptance.environment in project.yaml> |

## Results

| Suite | Result |
|---|---|
| This feature's scenarios | <n>/<n> pass |
| Gate regression | <full / selection> (`quality.gate_selection`: <reason>): <n>/<n> pass, <minutes> min (target `quality.gate_suite_minutes`) |
| Last nightly regression on `git.main` | <date>: <n>/<n> pass |
| Unit / integration | pass |
| Lint, generation check | pass |
| Quality budgets | <n>/<n> within budget |
| Environment blockers | <none / n: what failed (env_check or reclassified scenario), evidence, how it was fixed> |

## Quality budgets

| ID | Budget | Measured | Result | Source |
|---|---|---|---|---|
| <ID>-Q1 | <budget> | <value> | <pass / fail / measured at release> | <action and run date> |

Benchmark comparison with `git.main`: <worst change in %, threshold `quality.bench_regression_pct`>.

Short soak: <not required / passed, <hours> h, <date> / measured at release>.
Long soak: <not required / gate: release, runs nightly after merge / measured at release / passed <date> / running, ends <time>>.
Measurements kept after a fix: <none / action: why the fix did not touch its path>.

## Time and cost

From `tools/usage-report` for this branch.

| Step | Wall time | Agent time | Tokens in (cache read) | Tokens out |
|---|---|---|---|---|
| Plan and implement | | | | |
| Reviews and audits | | | | |
| Verification and fixes | | | | |
| Total | | | | |

Test runs (`run` flow events, from `tools/usage-report`):

| Feature | Runs | Not passed | Total | Longest |
|---|---|---|---|---|
| <ID> | | | | <minutes (kind: selection)> |

Resource waits (lock flow events, from `tools/usage-report`):

| Resource | Acquires and timeouts | Timeouts | Total wait | Longest wait |
|---|---|---|---|---|
| <resource> | | | | |

Gate suite slowest scenarios: <ID: minutes, …>.

Gate suite growth: <n> active `gate` scenarios (<+n> from this feature); last full run <minutes>
min on <date>; about <minutes> min more per feature at the current rate.

## Audits

One row per skill in `audits.always` and each triggered `audits.when_*` skill; leave out a skill
the project does not configure.

| Audit | Critical | High | Medium | Low | Notes |
|---|---|---|---|---|---|
| error audit | 0 | 0 | <n> | <n> | |
| UI audit | 0 | 0 | <n> | <n> | <or "no UI surface in changes"> |

Open Medium/Low findings become follow-up rows on the board.

## Evidence

- <link to screenshot / recording / log>

## How to start the environment

Written in `language.owner` (the rest of the report is in `language.docs`).

Acceptance environment: <acceptance.environment>.

1. <which window or terminal, the exact command to paste (actions.acceptance_* when set, otherwise dev_*), what it prints when ready, how long it takes>

## Try-it guide

Written in `language.owner`, from [acceptance.md](acceptance.md), `owner` scenarios first, for the
owner's own accounts in the acceptance environment. Each row is one thing to do and one thing to
see; use the labels the screen shows.

| # | Scenario | Do | Expect (and within how long) | If not |
|---|---|---|---|---|
| 1 | <ID>-S<n> | <tap / click / paste, step by step> | <what appears> | <what to send back: screenshot, the line printed> |

Not coverable there with one owner account (covered by the automated suite instead): <scenario IDs and why / none>.

## Owner verdict

| Scenario | Verdict | Notes |
|---|---|---|
| <ID>-S1 | <ok / not ok> | |

Rework history:

| Round | Date | Notes from owner | Reason | Change made |
|---|---|---|---|---|
