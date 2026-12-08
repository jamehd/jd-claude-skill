---
id: T-NNN
type: task
title: "<title>"
status: backlog
priority: P2
component: <area>
epic: <feature ID>
risk: <low / medium / high>
attempts: 0
attemptLimit: 3
reviewRounds: 0
reviewLimit: 3
created: <YYYY-MM-DD>
updated: <YYYY-MM-DD>
---

Risk reason: <the path or topic in this task's own diff that sets `risk` (`tiers.md`)>
Size / model: <S, M or L> / <model passed to the implementer, from `tiers.md` "Agents and cost">
Depends on: <task IDs>
Design refs: <docs>

## Goal

## Scope

In:

Out:

## Acceptance criteria

- [ ] <technical check, with the test or command that proves it>

## Notes for the agent

## Known-good path

Only for a task that creates or changes test tooling for a real device or a real external provider:
the harness run on a path whose correct behaviour is independently known, before product tasks
depend on it.

- Path and why its behaviour is known: <accepted scenario / provider sample / owner-confirmed step>
- Command: <exact command>
- Result: <date, what the harness reported, and the deliberate failure it caught>

## Failure verdicts

One row per failure of a scenario whose harness is new or changed in this build, written before the fix.

| Date | Scenario | Verdict (harness / product / environment) | Evidence | Fixed in |
|---|---|---|---|---|

## Self-check

Filled by the implementer against the rules it was given (`CLAUDE.md`, comment rule, error
contract, security checklist rows for this task's area): each item ok, or what is still open and why.

- [ ] Impact regression: `tools/impact` IDs <list / whole gate suite / none>, result <pass / fixed: what>, scenarios without Modules <list / none>
- [ ] Comment rule: no forbidden comment added (restating code, banners, change history, empty docstrings, commented-out code): <ok / open: reason>
- [ ] <rule or checklist row>: <ok / open: reason>

## Result

- Summary:
- Assumptions:
- Audits:
- Follow-ups:
