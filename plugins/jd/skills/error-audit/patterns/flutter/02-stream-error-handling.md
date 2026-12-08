## Pattern: Stream and Async Builder Without Error Handling
**Severity:** High
**Boost rule:** Critical if in critical_paths
**Dimension:** A (Code-level), E (User-facing)

### Detection
Requires ripgrep with PCRE2 (`-P`).

#### 2a. `.listen()` without `onError:`
- Ripgrep command(s):
- `rg -t dart -U -P --line-number '(?<!\bref)(?<!\bcontainer)\.listen(\((?:(?:(?!\bonError\s*:)[^()])++|(?1))*+\))(?!\s*\.\.?onError\()'`

Riverpod's `ref.listen` / `container.listen` are provider listeners, not streams, and are excluded. A subscription whose error handler is attached in the same expression with a cascade (`..onError(...)`) is also excluded.

#### 2b. `StreamBuilder` / `FutureBuilder` that never inspects the snapshot error
- Ripgrep command(s):
- `rg -t dart -U -P --line-number '\b(?:StreamBuilder|FutureBuilder)(?:<[\w<>?, ]*>)?(\((?:(?:(?!hasError|\.error\b)[^()])++|(?1))*+\))'`

Flags builder widgets whose arguments never mention `hasError` or `.error`, i.e. the error state renders as an empty or loading UI forever.

False-positive guards:
- Skip `test/`, `integration_test/`, generated files
- 2a: skip when the stream is wrapped earlier in the chain with `.handleError(...)` (orchestrator: read the receiver expression)
- 2a: skip when the subscription is stored and `sub.onError(...)` is called on the next statements (orchestrator: check 5 lines after the match)
- 2b: skip when the builder delegates to a widget that receives the whole `snapshot` (e.g. `builder: (_, s) => AsyncView(snapshot: s)`) and that widget handles `hasError`

### Why this matters
A stream error with no `onError` is rethrown into the zone as an uncaught error, and by default the subscription is cancelled: live updates (payment status, chat, location) silently stop while the UI keeps showing the last value. Async builders that ignore `snapshot.hasError` show a perpetual spinner or a blank widget instead of a retry option.

### Fix template
```before
_service.paymentEvents.listen((event) {
  setState(() => _status = event);
});
```
```after
_subscription = _service.paymentEvents.listen(
  (event) => setState(() => _status = event),
  onError: (Object e, StackTrace st) {
    logger.error('checkout.payment_events_failed', e, st);
    setState(() => _status = userMessageFor(e));
  },
);
```

```before
StreamBuilder<String>(
  stream: events,
  builder: (context, snapshot) => Text(snapshot.data ?? ''),
)
```
```after
StreamBuilder<String>(
  stream: events,
  builder: (context, snapshot) {
    if (snapshot.hasError) return ErrorView(onRetry: _reload);
    if (!snapshot.hasData) return const CircularProgressIndicator();
    return Text(snapshot.data!);
  },
)
```

### Test cases
SHOULD match (2a):
- `stream.listen((e) => update(e));`
- `FirebaseAuth.instance.authStateChanges().listen(_onUser);`

SHOULD match (2b):
- `FutureBuilder<User>(future: f, builder: (c, s) => Text(s.data?.name ?? ''))`

Should NOT match:
- `stream.listen(update, onError: (Object e) => log(e));`
- `stream.listen(update)..onError(handle);`
- `ref.listen(cartProvider, (prev, next) {});`
- `FutureBuilder(future: f, builder: (c, s) => s.hasError ? const ErrorView() : View(s.data))`

### Reference
- `references/best-practices-per-stack.md#flutter--dart`
- https://dart.dev/libraries/async/using-streams#handling-errors
