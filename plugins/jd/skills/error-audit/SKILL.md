---
name: error-audit
description: Use when user wants to audit error handling, error logging, error notification routing, or user-facing error messages in a codebase. Triggers on phrases like "audit error handling", "review error coverage", "check error logging", "audit lỗi", "kiểm tra error handling", "audit Flutter error handling", "audit Dart errors". Supports Node.js/TypeScript, Go, Frontend (React/Vue/Next.js), and Flutter/Dart (mobile apps, Dio/http clients), including polyglot monorepos (e.g. Go backend + Flutter apps). Outputs Markdown report + fix files classified by severity. Read-only — never modifies code or calls external APIs.
---

# Error Handling Audit

Audit error handling across four dimensions and produce a classified Markdown report + per-finding fix files.

## When to use
- "audit error handling"
- "review error coverage"
- "check error logging"
- "audit error notification routing"
- "kiểm tra error handling" / "audit lỗi"
- Pre-release error system review
- Post-incident review to find gaps

## What this skill does
1. Detects project stacks (Node/Go/Frontend/Flutter-Dart, per workspace in monorepos) and critical paths (payment/auth/...)
2. Runs pattern checks across 4 dimensions: Code (A), Logging (B), Routing (C), User Messaging (E)
3. Conformance mode (when `error-standard.yaml` is present): also checks the code against the project's adopted error contract — see `references/conformance-mode.md`
4. Classifies findings Critical/High/Medium/Low (boosted in critical paths)
5. Outputs `AUDIT-REPORT.md` + `EXECUTIVE-SUMMARY.md` + per-finding fix files + raw scan output
6. Read-only — does NOT modify code, does NOT call external APIs, does NOT edit the contract

## Workflow

### Step 1 — Preflight
- Verify `ripgrep` available: `rg --version`. If missing, abort with install instructions.
- Verify target project: there must be at least one of `package.json`, `go.mod`, `pubspec.yaml`, or a `src/` / `lib/` directory, at the root or in a nested workspace (see `detectors/stack-detection.md#monorepo--polyglot-repo`).
- If a Flutter/Dart workspace is present, verify PCRE2 support: `rg --pcre2-version`. If missing, warn that `patterns/flutter/*` multi-line checks will be skipped.
- Look for `error-audit.config.yaml` at project root.
- Look for `error-standard.yaml` at project root. If present, enable conformance mode (load the contract per `references/conformance-mode.md`). If the invocation is `conformance`, run conformance checks only; if no contract is found in that case, stop and point the user at `jd:architect-error-system-design`.

### Step 2 — Stack Detection
- Follow rules in `detectors/stack-detection.md`.
- Output a structured list of detected stacks (and workspaces for monorepos).

### Step 3 — Critical Path Auto-Detection
- Scan directory + file paths for keywords listed in `references/critical-path-keywords.md`.
- Output a list of matched paths.

### Step 4 — User Confirmation Gate
- If `error-audit.config.yaml` exists: load it, skip the gate.
- Otherwise: present detected stacks + critical paths to the user and ask for confirmation or override.
- The user may also opt to save the confirmed config for re-runs.

### Step 5 — Pattern Execution
- Always run `patterns/_common/*`.
- Run `patterns/<stack>/*` for each detected stack (per mapping in `detectors/stack-detection.md`): `nodejs/`, `go/`, `frontend/`, `flutter/`. In a monorepo, run each workspace's stack patterns with that workspace as the ripgrep working directory, so a Go backend and each Flutter app are scanned with their own pattern set.
- In conformance mode, also run `patterns/_conformance/*` with the loaded `error-standard.yaml` registry as input. If the invocation was `conformance`, run ONLY `patterns/_conformance/*`.
- Fail-safe: a single pattern's failure logs an error in `raw/skipped-patterns.json` and DOES NOT abort the audit.
- For each pattern: read the `Ripgrep command(s):` block, execute, collect output. Apply false-positive guards described in the pattern file.

### Step 6 — Classify Findings
- Each match becomes a Finding with the pattern's base severity.
- Apply the boost rule from `references/severity-classification.md`: if file path matches any `critical_paths` entry, severity = base + 1 (capped at Critical).
- Cross-check with `references/severity-classification.md` rubric for any composite checks.

### Step 7 — Generate Output
Create `<project_root>/<output_dir>/<YYYY-MM-DD-HH-MM-SS>/` (default `output_dir`: `.jd/error-audit`, per the shared output convention `../../shared/output-convention.md`) with:
- `AUDIT-REPORT.md` (filled-in `templates/report-template.md`)
- `EXECUTIVE-SUMMARY.md` (filled-in `templates/executive-summary-template.md`)
- `fixes-critical/`, `fixes-high/`, `fixes-medium/`, `fixes-low/` — one `.md` per finding (filled-in `templates/fix-template.md`)
- `raw/detected-stacks.json`, `raw/critical-paths-used.json`, `raw/config-effective.yaml`, `raw/grep-<pattern>.txt`, `raw/skipped-patterns.json`

Display summary to user:
```
Audit complete. Findings:
  Critical: 3
  High: 12
  Medium: 28
  Low: 41
Report: ./.jd/error-audit/2026-05-25-14-30-00/AUDIT-REPORT.md
```

## Edge cases
1. Stack not supported → `_common/` only + warning
2. Monorepo → per-workspace + aggregate
3. Empty `critical_paths` → no boosting; mention in report
4. Large codebase (>10k files) → cap raw output, full list in `raw/`
5. Multiple keywords match → highest severity wins
6. Config file syntax error → fail fast with clear error
7. No findings → "clean" report + recommend manual review
8. Repeat runs → timestamped output folders
9. Custom logger → respect `log_function_names` in config
10. Test files → skipped by default (Dart: `test/`, `integration_test/`, plus generated `*.g.dart`, `*.freezed.dart`, `*.mocks.dart`)

## Output safety
- Output dir is git-ignored by default (skill ensures `.jd/` is in `.gitignore` if not present).
- Snippets in fix files use the smallest necessary context — no full file dumps.
- Stack traces are NOT included in the report.

## Non-goals
- Does NOT audit business-logic coverage (that's `business-flow-coverage` skill, planned v2)
- Does NOT auto-apply fixes
- Does NOT call Sentry/Datadog APIs (filesystem-only in v1)
- Does NOT execute project code

## References
- Conformance mode: `references/conformance-mode.md`
- Severity rubric: `references/severity-classification.md`
- Error taxonomy: `references/error-taxonomy.md`
- Routing matrix: `references/notification-routing-guide.md`
- Best practices: `references/best-practices-per-stack.md`
- Critical-path keywords: `references/critical-path-keywords.md`
- Sensitive-data patterns: `references/sensitive-data-patterns.md`
