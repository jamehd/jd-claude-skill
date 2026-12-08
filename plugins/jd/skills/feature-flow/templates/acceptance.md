# <ID> — Acceptance scenarios

Scenario IDs are permanent. Changing or retiring one needs owner approval in a brief.

| ID | Given | When | Then | Timing | Suite | Modules | Automated test |
|---|---|---|---|---|---|---|---|
| <ID>-S1 | <starting state> | <action by a person or system> | <result observable in the acceptance environment> | <e.g. within 10 s> | <gate / nightly / owner> | <paths or globs of the code it exercises, comma-separated> | <test name, filled at build; `owner check` for suite owner> |

## Quality budgets

Measured by actions, not by people. Each row also goes into the scenario catalogue and is re-checked
like any other scenario once accepted.

| ID | Measure | Budget | Condition | Action | Suite | Automated test |
|---|---|---|---|---|---|---|
| <ID>-Q1 | <e.g. p95 latency of check-in API> | <e.g. < 200 ms> | <e.g. 50 sites x 100 clients> | <test_load> | <gate / nightly> | <test name, filled at build> |

## Try it yourself

Written in `language.owner`, for someone who did not follow the build: the exact command and the
window to paste it in, the labels the screen shows, what should appear and within how long.

Where: <acceptance.environment>, with your own accounts there. Start it: <acceptance_* actions, or dev_* when none>.
`owner` scenarios first: they need this environment's real data and are checked only by you.

Not coverable here with one owner account: <scenario IDs and why, e.g. needs a second role / a state the real data lacks; covered by the automated suite instead / none>.

### <ID>-S1 — <short title>

1. <which account / which screen>
2. <action>
3. Expected: <what you should see>
