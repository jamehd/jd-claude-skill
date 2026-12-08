import 'dart:developer' as developer;

class AppLogger {
  void error(String event, Object error, [StackTrace? stack]) {
    developer.log(event, name: 'app', level: 1000, error: error, stackTrace: stack);
  }

  void warn(String event, Object error, [StackTrace? stack]) {
    developer.log(event, name: 'app', level: 900, error: error, stackTrace: stack);
  }
}

final appLogger = AppLogger();
