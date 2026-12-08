import 'dart:async';
import 'dart:ui';

import 'package:flutter/material.dart';

import 'app.dart';
import 'core/app_logger.dart';

void main() {
  runZonedGuarded(() {
    WidgetsFlutterBinding.ensureInitialized();
    FlutterError.onError = (details) {
      FlutterError.presentError(details);
      appLogger.error('flutter.framework_error', details.exception, details.stack);
    };
    PlatformDispatcher.instance.onError = (error, stack) {
      appLogger.error('platform.uncaught_error', error, stack);
      return true;
    };
    runApp(const App());
  }, (error, stack) => appLogger.error('zone.uncaught_error', error, stack));
}
