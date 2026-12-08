## Pattern: Swallowed Exceptions
**Severity:** Medium
**Boost rule:** if in critical_paths -> High
**Dimension:** A (Code-level), B (Observability & Logging)

### Detection
Multiple sub-patterns; report each as a separate finding.

#### 3a. Empty `catch` block (whitespace or comments only)
- Ripgrep command(s):
- `rg -t dart -U --line-number '\bcatch\s*\([^)]*\)\s*\{(?:\s|//[^\n]*)*\}'`

Covers `catch (e) {}`, `on Exception catch (_) {}` and `catch (e, st) { // ignore }`.

#### 3b. Empty `on Type` clause without `catch`
- Ripgrep command(s):
- `rg -t dart -U --line-number '\}\s*on\s+[\w<>?, ]+?\s*\{(?:\s|//[^\n]*)*\}'`

Covers `} on FormatException {}`. The leading `}` anchors the match to a `try` clause, so `extension X on Y {}` and `mixin M on Base {}` are not matched.

#### 3c. Error discarded with an underscore catch parameter
- Ripgrep command(s):
- `rg -t dart --line-number '\bcatch\s*\(\s*_\s*(?:,\s*_+\s*)?\)'`

`catch (_) { return null; }` has a body, but the error is never logged or rethrown. Report as Low outside critical_paths when the body returns an explicit fallback for a parse-style call (`int.parse`, `DateTime.parse`, `jsonDecode`).

#### 3d. `.catchError` handler that discards the error
- Ripgrep command(s):
- `rg -t dart -U --line-number '\.catchError\(\s*\([\w\s,?]*\)\s*(?:\{(?:\s|//[^\n]*)*\}|=>\s*(?:null|\{\s*\}))\s*\)'`

Covers `.catchError((_) {})`, `.catchError((e) => null)`.

False-positive guards:
- Skip `test/`, `integration_test/`, generated files (`*.g.dart`, `*.freezed.dart`, `*.mocks.dart`)
- 3a/3b: a body containing only `// ignore: <reason>` with a concrete reason may be downgraded to Low by the orchestrator, never dropped

### Why this matters
A swallowed exception turns a failure into wrong-but-plausible state: a payment that "succeeded", a cart that loads empty, a setting that silently fails to save. Nothing reaches the log, Crashlytics or Sentry, so the defect is invisible until a user reports it.

### Fix template
```before
try {
  _send(event);
} catch (e) {}
```
```after
try {
  _send(event);
} on AnalyticsException catch (e, st) {
  logger.warn('analytics.send_failed', e, st);
}
```

```before
try {
  return int.parse(raw);
} catch (_) {
  return 0;
}
```
```after
final amount = int.tryParse(raw);
if (amount == null) {
  logger.warn('amount.parse_failed', FormatException('invalid amount', raw));
  return 0;
}
return amount;
```

Catch the narrowest type (`on FormatException catch (e, st)`) instead of a bare `catch`, and always keep the stack trace.

### Test cases
SHOULD match:
- `} catch (e) {}`
- `} on Exception catch (_) {}`
- `} on FormatException {\n  // ignore\n}`
- `} catch (_) { return null; }`
- `future.catchError((_) {});`
- `future.catchError((e) => null);`

Should NOT match:
- `} on FormatException catch (e, st) { logger.warn('parse', e, st); }`
- `extension CartX on Cart {}`
- `future.catchError((Object e, StackTrace st) => logger.error('x', e, st));`

### Reference
- `references/error-taxonomy.md`
- `references/best-practices-per-stack.md#flutter--dart`
- https://dart.dev/tools/linter-rules/empty_catches
