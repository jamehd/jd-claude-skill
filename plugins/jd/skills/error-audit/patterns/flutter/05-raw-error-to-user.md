## Pattern: Raw Exception Text Shown to Users
**Severity:** Medium
**Boost rule:** if in critical_paths -> High
**Dimension:** E (User-facing Messaging)

### Detection
Multiple sub-patterns; report each as a separate finding.

#### 5a. `Text(e.toString())` and variants
- Ripgrep command(s):
- `rg -t dart --line-number '\bText\(\s*(?:\w+\.)?(?:e|err|error|ex|exception)[?!]?\.toString\(\)'`

Covers `Text(e.toString())`, `Text(error.toString())`, `Text(snapshot.error.toString())`, `Text(state.error!.toString())`.

#### 5b. Error interpolated into a `Text` string
- Ripgrep command(s):
- `rg -t dart --line-number '\bText\(\s*[\x27\x22][^\x27\x22\n]*\$\{?(?:\w+\.)?(?:e|err|error|ex|exception)\b'`

Covers `Text('$e')`, `SnackBar(content: Text('Error: $e'))`, `Text('${snapshot.error}')`, `Text('${e.message}')`. `$event` / `$errorCount` do not match (word boundary).

#### 5c. Raw exception message in a `Text`
- Ripgrep command(s):
- `rg -t dart --line-number '\bText\(\s*(?:e|err|ex|exception)[?!]?\.message\b'`

`DioException.message`, `PlatformException.message` and `FirebaseAuthException.message` are developer-facing English strings.

#### 5d. Raw exception passed to string-typed UI parameters
- Ripgrep command(s):
- `rg -t dart --line-number '\b(?:errorText|msg|title|subtitle|description|helperText|labelText)\s*:\s*(?:(?:\w+\.)?(?:e|err|error|ex|exception)[?!]?\.toString\(\)|[\x27\x22][^\x27\x22\n]*\$\{?(?:\w+\.)?(?:e|err|error|ex|exception)\b)'`

Covers `InputDecoration(errorText: e.toString())`, `Fluttertoast.showToast(msg: 'Failed: $e')`, `ListTile(title: ...)` helpers that take strings.

False-positive guards:
- Skip `test/`, `integration_test/`, generated files
- Skip debug-only screens (path contains `debug/`, `dev_tools/`) or code guarded by `kDebugMode` within the 3 previous lines (orchestrator check)
- Skip when the variable is a domain failure with a curated message (e.g. `failure.userMessage`) — these names do not match the regexes

### Why this matters
`e.toString()` renders strings like `DioException [bad response]: This exception was thrown because the response has a status code of 500...` or `type 'Null' is not a subtype of type 'String'`. Users cannot act on them, they leak endpoints, SQL fragments and internal IDs, and they are never localized. Show a mapped, localized message and log the raw error instead.

### Fix template
```before
} catch (e) {
  ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
}
```
```after
} on AppFailure catch (failure, st) {
  logger.warn('checkout.charge_failed', failure, st);
  if (!context.mounted) return;
  ScaffoldMessenger.of(context).showSnackBar(
    SnackBar(content: Text(failure.localizedMessage(context))),
  );
}
```

```before
if (snapshot.hasError) return Text(snapshot.error.toString());
```
```after
if (snapshot.hasError) {
  return ErrorView(message: context.l10n.cartLoadFailed, onRetry: _reload);
}
```

### Test cases
SHOULD match:
- `Text(e.toString())`
- `Text(snapshot.error.toString())`
- `SnackBar(content: Text('Payment failed: $e'))`
- `Text('${error.message}')`
- `Text(e.message ?? '')`
- `InputDecoration(errorText: e.toString())`

Should NOT match:
- `Text(failure.userMessage)`
- `Text('Hello $event')`
- `Text(context.l10n.genericError)`

### Reference
- `references/best-practices-per-stack.md#flutter--dart`
- `references/error-taxonomy.md`
