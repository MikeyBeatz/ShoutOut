import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/nickname_client.dart';

void main() {
  test('only Android and iOS in the DEV project use the native authority', () {
    for (final platform in TargetPlatform.values) {
      expect(
        nativeServerNickname(platform, 'shoutout-dev-46c81'),
        platform == TargetPlatform.android || platform == TargetPlatform.iOS,
      );
      for (final project in ['', 'shoutout-production-a1b34', 'other']) {
        expect(nativeServerNickname(platform, project), isFalse);
      }
    }
  });
}
