## Pattern: Missing Global Error Handlers
**Severity:** High
**Boost rule:** Critical (app-root handler gaps affect every screen)
**Dimension:** A (Code-level), C (Notification & Routing)

### Detection
Composite check (orchestrator). Requires ripgrep with PCRE2 (`-P`).

1. Is `flutter` an SDK dependency in `pubspec.yaml`? If not (pure Dart package or server), SKIP.
2. Ripgrep command(s):
- `rg -t dart -U -P --files-with-matches '\A(?![\s\S]*\bFlutterError\.onError\b)[\s\S]*?\brunApp\('`
- `rg -t dart -U -P --files-with-matches '\A(?![\s\S]*(?:\bPlatformDispatcher\.instance\.onError\b|\brunZonedGuarded\b))[\s\S]*?\brunApp\('`
3. Each listed file calls `runApp(` but never assigns `FlutterError.onError` (first command) or never installs `PlatformDispatcher.instance.onError` / `runZonedGuarded` (second command) -> FLAG per file.
4. Before flagging, the orchestrator checks whether the handler is installed in a helper that runs before `runApp` (e.g. `bootstrap()`, `setupErrorReporting()`, `SentryFlutter.init(appRunner: ...)`, `FirebaseCrashlytics` wiring): `rg -t dart --files-with-matches 'FlutterError\.onError|PlatformDispatcher\.instance\.onError|runZonedGuarded|SentryFlutter\.init'` and follow the call from `main`. If the helper is reached before `runApp`, do not flag.

The two commands are evaluated per file, so a flavor entry point (`main_dev.dart`, `main_prod.dart`) that calls `runApp` directly is flagged even when `main.dart` is correct.

False-positive guards:
- Skip `test/`, `integration_test/`, `example/` apps of packages
- `SentryFlutter.init(..., appRunner: () => runApp(...))` installs both framework and platform handlers -> treat as handled

### Why this matters
Flutter has three separate error channels:
- `FlutterError.onError` — errors thrown by the framework while building, laying out or painting widgets. Default: red/grey error screen plus console dump.
- `PlatformDispatcher.instance.onError` — uncaught asynchronous errors (unhandled futures, stream errors, platform channel failures). Default: printed to console only.
- `runZonedGuarded` — the older zone-based equivalent of the above; still needed when code runs in custom zones.

Without them, release builds lose every unexpected error: nothing reaches Crashlytics or Sentry, and the team learns about crashes from store reviews.

### Fix template
```before
void main() {
  runApp(const App());
}
```
```after
void main() {
  WidgetsFlutterBinding.ensureInitialized();
  FlutterError.onError = (details) {
    FlutterError.presentError(details);
    logger.error('flutter.framework_error', details.exception, details.stack);
  };
  PlatformDispatcher.instance.onError = (error, stack) {
    logger.error('platform.uncaught_error', error, stack);
    return true;
  };
  runApp(const App());
}
```

With Crashlytics:
```after
FlutterError.onError = FirebaseCrashlytics.instance.recordFlutterFatalError;
PlatformDispatcher.instance.onError = (error, stack) {
  FirebaseCrashlytics.instance.recordError(error, stack, fatal: true);
  return true;
};
```

Also set `ErrorWidget.builder` so release builds show a friendly fallback instead of a grey box.

### Test cases
SHOULD match:
- `void main() { runApp(const App()); }` (both commands)
- `void main() { FlutterError.onError = report; runApp(const App()); }` (second command only)

Should NOT match:
- `main` that sets `FlutterError.onError` and `PlatformDispatcher.instance.onError` before `runApp`
- `runZonedGuarded(() { FlutterError.onError = report; runApp(const App()); }, onZoneError);`
- Files that never call `runApp(`

### Reference
- `references/best-practices-per-stack.md#flutter--dart`
- https://docs.flutter.dev/testing/errors
