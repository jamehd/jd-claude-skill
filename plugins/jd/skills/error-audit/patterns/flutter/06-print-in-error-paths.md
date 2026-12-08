## Pattern: print / debugPrint Used as the Error Log
**Severity:** Medium
**Boost rule:** if in critical_paths -> High
**Dimension:** B (Observability & Logging)

### Detection
- Ripgrep command(s):
- `rg -t dart -U --line-number '(?:\bcatch\s*\([^)]*\)\s*\{|(?:\.catchError\(|\bonError\s*[:=]\s*)\s*\([^)]*\)\s*(?:=>|\{))[^}]*?\b(?:print|debugPrint|debugPrintStack)\('`

Matches `print(` / `debugPrint(` / `debugPrintStack(` as the first block-level statement reached inside:
- a `catch` block
- a `.catchError(...)` handler
- an `onError:` callback (`listen`, `then`) or an `onError =` assignment (`FlutterError.onError`, `PlatformDispatcher.instance.onError`)

`[^}]*?` stops at the first closing brace, so a `print` after a nested block in the same handler is not detected (accepted false negative).

Composite follow-up (orchestrator): check `analysis_options.yaml` for the `avoid_print` rule; if absent, add one Low finding per package recommending it.

False-positive guards:
- Skip `test/`, `integration_test/`, `tool/`, `bin/` scripts and generated files
- Skip when the project's configured logger wraps `debugPrint` (respect `log_function_names` in `error-audit.config.yaml`)

### Why this matters
`print` and `debugPrint` write to the device console only. In release builds nobody reads that console: errors never reach Crashlytics, Sentry or the backend log pipeline, carry no severity level, and lose the stack trace unless it is printed by hand. `debugPrint` is also throttled and may drop lines under load. Use a logger that routes `error` level to the crash reporter.

### Fix template
```before
} catch (e) {
  print('charge failed: $e');
}
```
```after
} catch (e, st) {
  logger.error('payment.charge_failed', e, st);
  rethrow;
}
```

Minimal logger that routes to the crash reporter:
```after
class AppLogger {
  void error(String event, Object error, [StackTrace? stack]) {
    developer.log(event, name: 'app', level: 1000, error: error, stackTrace: stack);
    FirebaseCrashlytics.instance.recordError(error, stack, reason: event);
  }
}
```

### Test cases
SHOULD match:
- `} catch (e) { print(e); }`
- `} on DioException catch (e) {\n  debugPrint('request failed: $e');`
- `.catchError((e) => print(e))`
- `stream.listen(onData, onError: (e) => debugPrint('$e'))`
- `FlutterError.onError = (details) { debugPrint(details.toString()); };`

Should NOT match:
- `} catch (e, st) { logger.error('x', e, st); }`
- `print('Server listening on $port');` (not inside an error handler)

### Reference
- `references/best-practices-per-stack.md#flutter--dart`
- https://dart.dev/tools/linter-rules/avoid_print
