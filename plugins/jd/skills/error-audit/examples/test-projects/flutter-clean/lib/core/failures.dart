import 'package:dio/dio.dart';

class AppFailure implements Exception {
  const AppFailure(this.userMessage, {this.statusCode});

  factory AppFailure.fromDio(DioException e) {
    final status = e.response?.statusCode;
    if (e.type == DioExceptionType.connectionTimeout || e.type == DioExceptionType.connectionError) {
      return const AppFailure('No connection. Check your network and try again.');
    }
    if (status == 401) {
      return const AppFailure('Your session expired. Please sign in again.', statusCode: 401);
    }
    if (status == 402) {
      return const AppFailure('Your card was declined.', statusCode: 402);
    }
    return AppFailure('Something went wrong. Please try again.', statusCode: status);
  }

  final String userMessage;
  final int? statusCode;
}

String userMessageFor(Object error) =>
    error is AppFailure ? error.userMessage : 'Something went wrong. Please try again.';
