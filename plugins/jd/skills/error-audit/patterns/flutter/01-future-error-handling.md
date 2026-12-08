## Pattern: Future Without Error Handling
**Severity:** High
**Boost rule:** Critical if in critical_paths
**Dimension:** A (Code-level)

### Detection
Multiple sub-patterns; report each as a separate finding. The `-U -P` commands need ripgrep built with PCRE2 (`rg --pcre2-version`); if PCRE2 is missing, log the pattern to `raw/skipped-patterns.json`.

#### 1a. `.then()` without `onError:` and without a chained `.catchError()` / `.onError()`
- Ripgrep command(s):
- `rg -t dart -U -P --line-number '\.then(\((?:(?:(?!\bonError\s*:)[^()])++|(?1))*+\))(?!(?:\s*\.(?!catchError\b|onError\b)\w+(?:<[\w<>?, ]*>)?(?1))*\s*\.(?:catchError|onError)\()'`

The regex balances the parentheses of the `.then(...)` call, rejects calls that pass `onError:`, and skips over further chained calls (`.then`, `.timeout`, `.whenComplete`) looking for a trailing `.catchError(` / `.onError(`.

#### 1b. `unawaited(...)` fire-and-forget without an error handler
- Ripgrep command(s):
- `rg -t dart -U -P --line-number '\bunawaited(\((?:(?:(?!\.catchError\(|\.onError\(|\bonError\s*:)[^()])++|(?1))*+\))'`

`unawaited` only silences the lint; a failure still escapes to the zone as an uncaught error with no context.

#### 1c. Unawaited-future lints disabled
- Ripgrep command(s):
- `rg -U -P --files-with-matches '\A(?![\s\S]*\bunawaited_futures\b)[\s\S]*?^(?:include|linter|analyzer):' -g 'analysis_options.yaml' -g 'pubspec.yaml'`

Any `analysis_options.yaml` listed lacks the `unawaited_futures` rule, so a `Future` dropped on the floor (`repo.save(order);` without `await`) compiles silently. Recommend also enabling `discarded_futures`. Report once per package (Low unless the package is in critical_paths). `pubspec.yaml` is searched only so ripgrep always has a file to scan (it never has top-level `include:`/`linter:`/`analyzer:` keys, so it is never listed). A package with no `analysis_options.yaml` at all is not listed by this command; the orchestrator reports it under the same finding.

False-positive guards:
- Skip `test/`, `integration_test/`, generated files (`*.g.dart`, `*.freezed.dart`, `*.mocks.dart`)
- 1a: skip when the whole statement is `await`ed inside a `try` with a `catch` (orchestrator: inspect the enclosing block)
- 1a: skip when the returned future is handed to a `FutureBuilder` that checks `snapshot.hasError`
- Lines inside comments

### Why this matters
A `Future` whose error is never observed becomes an uncaught asynchronous error. Without a zone or `PlatformDispatcher` handler it only reaches the console; with one, it arrives stripped of the business context (which order, which user). In widget code the usual symptom is a spinner that never stops, because the `then` callback that would update state never runs.

### Fix template
```before
_service.loadCart().then((cart) {
  setState(() => _status = cart.summary);
});

unawaited(_dio.post<void>('/refunds', data: {'paymentId': id}));
```
```after
_service.loadCart().then((cart) {
  setState(() => _status = cart.summary);
}).catchError((Object e, StackTrace st) {
  logger.error('checkout.cart_load_failed', e, st);
  setState(() => _status = userMessageFor(e));
});

unawaited(_postRefund(id).catchError(
  (Object e, StackTrace st) => logger.error('refund.request_failed', e, st),
));
```

Prefer `async`/`await` with `try`/`catch` over `.then` chains in new code.

```after
# analysis_options.yaml
linter:
  rules:
    - unawaited_futures
    - discarded_futures
```

### Test cases
SHOULD match (1a):
- `repo.load().then((v) { use(v); });`
- `repo.load().then((v) => use(v)).whenComplete(done);`

SHOULD match (1b):
- `unawaited(api.sync());`

Should NOT match:
- `repo.load().then((v) => use(v)).catchError((Object e) => log(e));`
- `repo.load().then((v) => use(v), onError: (Object e) => log(e));`
- `repo.load().then((v) => use(v)).timeout(d).catchError(onFail);`
- `unawaited(api.sync().catchError((Object e) => log(e)));`

### Reference
- `references/best-practices-per-stack.md#flutter--dart`
- https://dart.dev/libraries/async/futures-error-handling
- https://dart.dev/tools/linter-rules/unawaited_futures
