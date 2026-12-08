import 'dart:convert';

import 'package:http/http.dart' as http;

class ProfileApi {
  Future<Map<String, dynamic>> fetchProfile(String userId) async {
    // VIOLATION flutter/07: http response decoded without a statusCode check
    final response = await http.get(Uri.parse('https://api.example.com/users/$userId'));
    return jsonDecode(response.body) as Map<String, dynamic>;
  }
}
