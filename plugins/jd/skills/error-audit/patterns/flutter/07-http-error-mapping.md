## Pattern: HTTP / Dio Errors Not Mapped
**Severity:** Medium
**Boost rule:** if in critical_paths -> High
**Dimension:** A (Code-level), E (User-facing)

### Detection
Requires ripgrep with PCRE2 (`-P`).

#### 7a. `on DioException catch` without status or type mapping
- Ripgrep command(s):
- `rg -t dart -U -P --line-number '\bon\s+Dio(?:Exception|Error)\s+catch\s*\([^)]*\)\s*(\{(?:(?:(?!statusCode|\.type\b|DioExceptionType|DioErrorType|\.from\w*\(|\brethrow\b)[^{}])++|(?1))*+\})'`

Flags a catch block (braces balanced) that never reads `response?.statusCode`, never switches on `e.type` / `DioExceptionType`, never delegates to a mapper (`AppFailure.fromDio(e)`, `ApiError.fromException(e)`), and does not `rethrow`. `DioError` is the Dio 4 name and is matched too.

#### 7b. `package:http` response decoded without a status check
- Ripgrep command(s):
- `rg -t dart -U -P --line-number '\bhttp\.(?:get|post|put|patch|delete)\((?:(?!statusCode)[\s\S]){0,400}?jsonDecode\(\s*\w+\.body'`

`package:http` does not throw on 4xx/5xx; without a `statusCode` check the error body is decoded as if it were the success payload.

False-positive guards:
- Skip `test/`, `integration_test/`, generated files (Retrofit `*.g.dart`)
- 7a: skip when a Dio `Interceptor.onError` in the same package already converts every `DioException` into a typed failure (orchestrator: `rg -t dart --files-with-matches 'extends\s+(?:Queued)?Interceptor'` then inspect `onError`); downgrade to Low instead of dropping
- 7b: the 400-character window can miss a `statusCode` check placed in a helper; verify manually

### Why this matters
A connection timeout, a 401 (session expired), a 409 (duplicate payment) and a 500 need different handling: retry, re-login, show "already processed", or report and show a generic message. Collapsing them into `Exception(e.message)` forces the UI to show raw text or one generic error, breaks auth refresh flows, and makes dashboards unable to tell network flakiness from server bugs.

### Fix template
```before
try {
  await _dio.post<void>('/payments', data: {'amount': amount});
} on DioException catch (e) {
  throw Exception(e.message);
}
```
```after
try {
  await _dio.post<void>('/payments', data: {'amount': amount});
} on DioException catch (e, st) {
  logger.error('payment.charge_failed', e, st);
  throw AppFailure.fromDio(e);
}

factory AppFailure.fromDio(DioException e) => switch (e.type) {
      DioExceptionType.connectionTimeout ||
      DioExceptionType.receiveTimeout ||
      DioExceptionType.connectionError => const AppFailure.network(),
      DioExceptionType.cancel => const AppFailure.cancelled(),
      _ => switch (e.response?.statusCode) {
          401 => const AppFailure.unauthorized(),
          409 => const AppFailure.conflict(),
          final code? when code >= 500 => AppFailure.server(code),
          _ => AppFailure.unknown(e),
        },
    };
```

```before
final response = await http.get(uri);
return jsonDecode(response.body) as Map<String, dynamic>;
```
```after
final response = await http.get(uri);
if (response.statusCode != 200) {
  throw AppFailure.http(response.statusCode);
}
return jsonDecode(response.body) as Map<String, dynamic>;
```

### Test cases
SHOULD match (7a):
- `} on DioException catch (e) { throw Exception(e.message); }`
- `} on DioError catch (e) { showError(e.toString()); }`

SHOULD match (7b):
- `final r = await http.get(uri);\nreturn jsonDecode(r.body);`

Should NOT match:
- `} on DioException catch (e) { if (e.response?.statusCode == 401) { ... } }`
- `} on DioException catch (e) { throw AppFailure.fromDio(e); }`
- `} on DioException catch (e, st) { logger.error('x', e, st); rethrow; }`
- `http.get(uri)` followed by `if (r.statusCode != 200) throw ...;` before `jsonDecode`

### Reference
- `references/best-practices-per-stack.md#flutter--dart`
- https://pub.dev/documentation/dio/latest/dio/DioExceptionType.html
