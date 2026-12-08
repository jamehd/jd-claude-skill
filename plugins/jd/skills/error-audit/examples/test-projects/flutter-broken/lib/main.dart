import 'package:flutter/material.dart';

import 'app.dart';

// VIOLATION flutter/04: app started with no framework, platform or zone error handler
void main() {
  runApp(const App());
}
