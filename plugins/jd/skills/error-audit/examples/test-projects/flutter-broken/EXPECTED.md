# Expected Findings - flutter-broken

Critical paths: `lib/checkout/` (keywords `checkout`, `payment`).

## Critical (6)
1. `flutter/04-global-error-handlers` at `lib/main.dart:7` - `runApp` with no `FlutterError.onError`
2. `flutter/04-global-error-handlers` at `lib/main.dart:7` - `runApp` with no `PlatformDispatcher.instance.onError` / `runZonedGuarded`
3. `flutter/01-future-error-handling` at `lib/checkout/checkout_page.dart:21` - `.then` without `catchError` / `onError` (boosted)
4. `flutter/01-future-error-handling` at `lib/checkout/payment_service.dart:34` - `unawaited` without an error handler (boosted)
5. `flutter/02-stream-error-handling` at `lib/checkout/checkout_page.dart:25` - `listen` without `onError` (boosted)
6. `flutter/02-stream-error-handling` at `lib/checkout/checkout_page.dart:55` - `StreamBuilder` ignores snapshot errors (boosted)

## High (9; boosted from Medium because in critical_paths)
7. `flutter/03-swallowed-exceptions` at `lib/checkout/payment_service.dart:41` - `catch (_)` discards the error
8. `flutter/03-swallowed-exceptions` at `lib/checkout/payment_service.dart:50` - empty `catch`
9. `flutter/03-swallowed-exceptions` at `lib/checkout/payment_service.dart:57` - empty `on FormatException` clause
10. `flutter/03-swallowed-exceptions` at `lib/checkout/payment_service.dart:64` - `.catchError((_) {})`
11. `flutter/05-raw-error-to-user` at `lib/checkout/checkout_page.dart:37` - `SnackBar(content: Text('$e'))`
12. `flutter/05-raw-error-to-user` at `lib/checkout/checkout_page.dart:49` - `Text(snapshot.error.toString())`
13. `flutter/06-print-in-error-paths` at `lib/checkout/checkout_page.dart:35` - `print` in `catch`
14. `flutter/06-print-in-error-paths` at `lib/checkout/payment_service.dart:71` - `debugPrint` in `onError`
15. `flutter/07-http-error-mapping` at `lib/checkout/payment_service.dart:27` - `on DioException catch` without status/type mapping

## Medium (1)
16. `flutter/07-http-error-mapping` at `lib/data/profile_api.dart:8` - `http.get` decoded without a `statusCode` check

## Low (1)
17. `flutter/01-future-error-handling` at `analysis_options.yaml` - `unawaited_futures` lint not enabled

## Total
- Critical: 6
- High: 9
- Medium: 1
- Low: 1
