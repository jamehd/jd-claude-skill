import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

class Cart {
  Cart(this.summary);

  final String summary;
}

class PaymentService {
  final Dio _dio = Dio(BaseOptions(baseUrl: 'https://api.example.com'));
  final _events = StreamController<String>.broadcast();

  Stream<String> get paymentEvents => _events.stream;

  Future<Cart> loadCart() async {
    final response = await _dio.get<Map<String, dynamic>>('/cart');
    return Cart(response.data!['summary'] as String);
  }

  Future<void> charge(int amount) async {
    // VIOLATION flutter/07: DioException caught without status or type mapping
    try {
      await _dio.post<void>('/payments', data: {'amount': amount});
    } on DioException catch (e) {
      throw Exception(e.message);
    }
  }

  void requestRefund(String paymentId) {
    // VIOLATION flutter/01: fire-and-forget future with no error handler
    unawaited(_dio.post<void>('/refunds', data: {'paymentId': paymentId}));
  }

  int parseAmount(String raw) {
    // VIOLATION flutter/03: error discarded through an underscore catch parameter
    try {
      return int.parse(raw);
    } catch (_) {
      return 0;
    }
  }

  void track(String event) {
    // VIOLATION flutter/03: empty catch
    try {
      _send(event);
    } catch (e) {}
  }

  void trackLegacy(String event) {
    // VIOLATION flutter/03: empty on-clause
    try {
      _send(event);
    } on FormatException {
      // ignore
    }
  }

  void ping() {
    // VIOLATION flutter/03: catchError that swallows
    _dio.get<void>('/ping').catchError((_) {});
  }

  void warmUp() {
    // VIOLATION flutter/06: debugPrint in an onError callback
    _dio.get<void>('/warm-up').then(
          (_) {},
          onError: (Object e) => debugPrint('warm-up failed: $e'),
        );
  }

  void _send(String event) {}
}
