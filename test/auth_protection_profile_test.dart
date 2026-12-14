import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/auth_protection.dart';

void main() {
  test('configured release flag takes priority over diagnostic define', () {
    const raw = String.fromEnvironment('SHOUTOUT_CONFIG');
    const diagnostic = bool.fromEnvironment('SHOUTOUT_AUTH_PROTECTION_CLIENT');
    final expected = raw.isEmpty
        ? diagnostic
        : (jsonDecode(raw)
                  as Map<String, dynamic>)['registrationProtectionClient'] ==
              true;
    expect(useAuthProtectionClient, expected);
  });
}
