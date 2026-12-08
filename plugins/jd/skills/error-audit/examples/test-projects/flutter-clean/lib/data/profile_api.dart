import 'dart:convert';

import 'package:http/http.dart' as http;

import '../core/failures.dart';

class ProfileApi {
  Future<Map<String, dynamic>> fetchProfile(String userId) async {
    final response = await http.get(Uri.parse('https://api.example.com/users/$userId'));
    if (response.statusCode != 200) {
      throw AppFailure('Could not load your profile.', statusCode: response.statusCode);
    }
    return jsonDecode(response.body) as Map<String, dynamic>;
  }
}
