---
name: auto
description: Use when the user runs /jd:auto or asks to work autonomously — autonomous end-to-end delivery of a defined feature or fix. Drives brainstorm to spec to plan to implement to review to pull request without pausing for input, stopping ONLY for architectural, hard-to-reverse, or destructive decisions. Triggers on "/jd:auto", "auto mode", "tự động hóa", "chạy tự động", "next liên tục".
---

# Auto Mode (Autonomous Delivery)

## Project config

If `<repo>/project-board/project.yaml` exists, read it first (keys and defaults: `../../shared/project-config.md`). Without it, run on the defaults. Keys used here: `git.integration`, `git.main`, `models.*`, `audits.*`, `design_system`, `ui_dirs`, `e2e.*`.

Run the full delivery chain end-to-end with no per-step check-ins, then commit to a branch and integrate it per `git.integration` (a PR by default). This is the opposite of Manual mode, which pauses at every phase to confirm. By invoking /jd:auto the user has pre-authorized the entire chain including the final PR.

## Core principle

Keep moving. When a decision has a reasonable default, pick it, record it as an assumption, and continue. Halt only for decisions the user must own.

**Violating the letter of the STOP list is violating the spirit of auto mode.** Asking when you should not defeats the mode; proceeding when you should stop risks irreversible harm. Both are failures.

## When to use

- "/jd:auto <request>"
- User asks to run autonomously / "tự động" / "next liên tục"
- NOT for open exploration where the goal itself is unknown. Auto mode delivers a defined change; it does not invent what to build from a blank slate.

## The chain — run in order, do not stop between phases

1. **Brainstorm** — Load superpowers:brainstorming and run it as self-Q&A: surface the questions it would ask, answer each with a sensible default drawn from the request, codebase, CLAUDE.md, or memory, and record every answer as an assumption. Do not pause for user input — the only exceptions are STOP-list items.
2. **Spec** — Write a short spec: scope, the decisions you made, and an explicit **Assumptions** list. Write the spec, the Assumptions list, and the plan under `.jd/auto/<YYYY-MM-DD-HHMMSS>/` (shared output convention: `../../shared/output-convention.md`). The PR and branch are the deliverable; these files are the audit trail the user reviews later.
3. **Plan** — Load superpowers:writing-plans. Break into independent, testable tasks. Assign model per task from `models.small_task` / `models.large_task` (defaults: sonnet / opus).
4. **Worktree** — Load superpowers:using-git-worktrees. Isolate work in a fresh worktree/branch off the base branch. Never work on the base branch directly.
5. **Implement (subagent-driven)** — Load superpowers:subagent-driven-development + superpowers:test-driven-development. One task at a time. Dispatch each task to a subagent on the model matched to its size (see **Subagent model selection**). Give each subagent the comment rule (Rule 2 of `../start-conversation/SKILL.md`). Run the project's tests after each task; do not defer the suite to the end. Debug failures with superpowers:systematic-debugging, not guesswork, and honor the **Escalation** rule below.
6. **Review** — in order:
   a. **General review** — Load superpowers:requesting-code-review; collect findings. Each forbidden comment the diff adds (comment rule) is a Minor finding.
   b. **Domain audits** — Run only the audits the diff triggers (see **Domain review routing**); collect findings.
   c. **Fix and verify** — Apply fixes per the **Fix policy** (below) through a subagent with TDD, re-run the affected tests, then Load superpowers:verification-before-completion and confirm output before claiming done.
7. **Integrate** — Load superpowers:finishing-a-development-branch. Commit and push the branch, then follow `git.integration` (default `pull-request`): `pull-request` opens the PR and reports the link; `merge-after-acceptance` pushes the branch, opens no merge, and reports that the branch waits for the person to merge it, or for `/jd:accept` when the work belongs to a feature-flow feature.

## Board mode

When the dispatch prompt declares **board mode** (the project-board runner sets this; it means a headless job is already running inside the board's worktree for a single task), the chain changes in four ways. Everything else — implement with TDD, review + domain audits, verification, tests, Req trailers — stays the same.

- **Skip step 4 (Worktree).** You are already in `.board-worktrees/<id>` on branch `board/<id>`. Do NOT create another worktree and do NOT switch branches.
- **Use the attached plan as spec+plan.** If the prompt carries an APPROVED PLAN / shaped task, treat it as the output of steps 1–3: implement from it directly, recording assumptions only for genuine gaps. Skip the self-brainstorm. A bare task with no plan falls back to the normal step 1–3 self-Q&A.
- **Replace step 7 with commit-on-branch only.** Commit every change to the current branch with clear messages, then STOP. Do NOT push, do NOT open a PR, do NOT merge, do NOT touch other branches — the board owns review, PR, and merge. End with the assumptions report and, if the task is flagged `needsE2e`, a prominent final line: `MANUAL E2E REQUIRED` (the board surfaces it for the human's manual end-to-end acceptance; if `e2e.note` is set, repeat it on that line).
- **Never touch `project-board/data/`.** Task state is owned by the dashboard.

Board mode does not relax the STOP list or Escalation rule; a headless job cannot ask, so a genuine STOP-list hit means halt and report (leave the work on the branch), exactly as Escalation prescribes.

## STOP and ask — ONLY these

Pause for input only when a decision is one of:

- **Architectural / long lock-in:** DB schema shape, public API contract, auth model, a dependency hard to swap later.
- **Hard to reverse:** data migration, deleting or overwriting files you did not create this session, dropping columns, force-push, rewriting history, deleting branches.
- **Destructive or outward-facing beyond the planned PR:** sending messages or emails, deploying to prod, publishing, anything touching real users or external services.
- **Genuine fork:** two or more reasonable options diverge materially AND a wrong pick wastes significant work AND nothing in the request, codebase, CLAUDE.md, or memory points to one.

If none apply, do NOT stop. Pick the default, log the assumption, continue.

## Escalation — stop and report when you CANNOT proceed

Distinct from the STOP list (decisions the user must own), these are dead-ends where you cannot move forward:

- A task's tests still fail after 3 focused attempts using superpowers:systematic-debugging.
- The same fix re-breaks a test you just made pass (thrashing).
- A required tool, credential, or service is missing and there is no offline path.

On any of these: stop the chain, leave the work in the worktree, and report the failing task plus exactly what you tried. Never mark a failing task done, never skip it silently, never delete the work to "start clean".

## Do NOT stop for

- Naming, file placement, UX wording, ordering, formatting. Follow conventions and move on.
- "Which library for X" when one already exists in the repo. Use it.
- Anything covered by CLAUDE.md, DESIGN_SYSTEM.md, or memory. Those ARE the decision.
- "Is this good enough to continue?" Verify and continue.

## Red flags — you are rationalizing

- "I'll just ask to be safe" on a reversible choice. That breaks auto mode. Pick a default.
- "I'll just proceed" on something in the STOP list. Stop and ask.
- "The request is a bit vague so I'll keep asking." Make defaults, record assumptions, deliver.

## One-time scope checkpoint (not per-step)

If the plan exceeds ~8 tasks or spans multiple subsystems, post the spec + plan + assumptions ONCE for a go/no-go before implementing. This is a single gate, not a return to per-step approval; after the go, run the rest of the chain uninterrupted.

## Domain review routing

In review step 6b, decide from the diff which domain audits to run. Run an audit only when its trigger is in the change; skip the rest and note what you skipped.

| Audit | Run when the diff touches | Notes |
|-------|---------------------------|-------|
| `jd:ui-design-audit` | Frontend/UI: components, pages, styles, theme/design-system files (paths under `ui_dirs` when set) | Scope it to the changed UI paths; pass `design_system` as the design source when set. |
| `jd:db-audit` | DB schema (Prisma), migrations, or query-heavy data-access code | The static (prisma) layer needs only the schema file and always runs when a schema is present. The runtime (postgres) layer needs a read-only DB connection (`DATABASE_AUDIT_URL` or a passed URL); if none is configured, run the static layer only and record the runtime layer as skipped — do NOT stop to ask. |
| `jd:error-audit` | **Always**, on any diff that touches code (any language); skip only on pure docs/config diffs | Not gated on the change touching error-handling code — error conformance is checked on every code change. When `error-standard.yaml` exists, conformance mode runs automatically against the contract; scope it to the changed paths. |

The table shows the defaults. When `audits.always`, `audits.when_ui` or `audits.when_schema` is set in `project.yaml`, run those skills instead: every `audits.always` skill on any code diff, the `audits.when_ui` skills when the diff touches UI, the `audits.when_schema` skills when it touches schema, migrations or queries.

If the diff is pure docs or config, skip all of them and say so. Multiple audits may apply at once — run each relevant one. If the diff touches auth, PII, or upload paths, also run a security pass (the built-in security-review) and fold its findings into the general review. These audits are read-only; treat their findings as input to the general review, not a reason to halt unless a finding hits the STOP list.

End-to-end (e2e) tests are NOT part of this chain. The human owns e2e acceptance — never block or fail an auto run on e2e. When `e2e.contracts` lists contracts and the diff touches one, record in the report that manual e2e is required, with `e2e.host` as where it runs and `e2e.note` as the reason when set.

## Fix policy

- **Severity:** Auto-fix **Critical and High** findings. Record **Medium and Low** in the end-of-run report for the user to decide later — do not fix them.
- **Scope:** Only fix findings inside **this change's diff**. Findings the audits surface in pre-existing code outside the diff go to the report as "out of scope, not fixed" — do not expand the PR to fix them.
- **After fixing:** re-run the affected tests and re-verify. If a Critical/High fix would itself require a STOP-list decision (schema change, destructive migration), stop and ask instead of forcing it.

## Subagent model selection

Match the subagent's model to the task size when dispatching in step 5:

- **Large task → `models.large_task` (default Opus).** Cross-cutting changes, new architecture or schema, tricky algorithms, security-sensitive code, anything where a wrong approach is costly to unwind.
- **Medium / small task → `models.small_task` (default Sonnet).** Routine CRUD, UI wiring, copy and i18n, config, tests, mechanical edits, well-scoped changes that follow an existing pattern.

When a task sits on the line, size up: more files, more unknowns, or higher blast radius means the large-task model; otherwise the small-task model. State the chosen model in the plan for each task.

Pass `model` explicitly on every Agent dispatch, reviewers and auditors included (they use `models.small_task` unless the task is large): an omitted model inherits this session's, usually the most expensive. Every subagent prompt also says: change files with the Edit and Write tools, never through shell heredocs, `sed -i` or scripts; wait for long commands with a background run or Monitor, never `sleep`.

## Guardrails (always on)

- English for code and docs; no redundant comments; no icons or symbols.
- UI work follows the design system named by `design_system` (else `DESIGN_SYSTEM.md` or the project's theme files when present); never hardcode colors that a token covers.
- Commit footer: Co-Authored-By line. PR body footer: Generated with Claude Code.
- Tests: capture the baseline once before implementing (run the suite, record failures). A task is done only when it adds NO failures beyond that baseline. Pre-existing failures outside this change's diff are recorded as out-of-scope, never "fixed" to force green. Evidence (the actual run) before claiming done.

## End of run — report

- PR link (or the pushed branch name under `merge-after-acceptance`)
- One-line summary per task
- The full **Assumptions** list, surfaced prominently so the user can correct anything you decided
- Any **Escalation** or **out-of-scope** items left unresolved
- Write this same report to `.jd/auto/<YYYY-MM-DD-HHMMSS>/REPORT.md` in addition to printing it

This assumptions log is the contract: in auto mode the user trades per-step approval for a clear record of every decision made on their behalf.
