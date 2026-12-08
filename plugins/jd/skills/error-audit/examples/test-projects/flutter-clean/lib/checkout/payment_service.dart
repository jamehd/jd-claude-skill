import 'dart:async';

import 'package:dio/dio.dart';

import '../core/app_logger.dart';
import '../core/failures.dart';

class Cart {
  Cart(this.summary);

  final String summary;
}

class PaymentService {
  final Dio _dio = Dio(BaseOptions(baseUrl: 'https://api.example.com'));
  final _events = StreamController<String>.broadcast();

  Stream<String> get paymentEvents => _events.stream;

  Future<Cart> loadCart() async {
    try {
      final response = await _dio.get<Map<String, dynamic>>('/cart');
      return Cart(response.data!['summary'] as String);
    } on DioException catch (e, st) {
      appLogger.error('cart.load_failed', e, st);
      throw AppFailure.fromDio(e);
    }
  }

  Future<void> charge(int amount) async {
    try {
      await _dio.post<void>('/payments', data: {'amount': amount});
    } on DioException catch (e, st) {
      appLogger.error('payment.charge_failed', e, st);
      if (e.response?.statusCode == 409) {
        throw const AppFailure('This payment was already processed.', statusCode: 409);
      }
      throw AppFailure.fromDio(e);
    }
  }

  void requestRefund(String paymentId) {
    unawaited(_postRefund(paymentId).catchError(
      (Object e, StackTrace st) => appLogger.error('refund.request_failed', e, st),
    ));
  }

  Future<void> _postRefund(String paymentId) async {
    await _dio.post<void>('/refunds', data: {'paymentId': paymentId});
  }

  int parseAmount(String raw) {
    try {
      return int.parse(raw);
    } on FormatException catch (e, st) {
      appLogger.warn('amount.parse_failed', e, st);
      return 0;
    }
  }
}
