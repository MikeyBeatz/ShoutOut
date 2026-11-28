import 'dart:js_interop';
import 'dart:js_interop_unsafe';
import 'dart:typed_data';
import 'package:test/test.dart';
import 'package:shoutout/business_logo_reader_web.dart';

void main() {
  JSAny? oldCore, oldStorage;
  setUp(() {
    oldCore = globalContext['firebase_core'];
    oldStorage = globalContext['firebase_storage'];
  });
  tearDown(() {
    globalContext['firebase_core'] = oldCore;
    globalContext['firebase_storage'] = oldStorage;
  });
  void install(Future<JSArrayBuffer> Function(JSObject, JSNumber) getBytes) {
    final core = JSObject(),
        storage = JSObject(),
        app = JSObject(),
        store = JSObject(),
        reference = JSObject();
    core['getApp'] = ((JSString name) {
      expect(name.toDart, 'named-app');
      return app;
    }).toJS;
    storage['getStorage'] = ((JSObject received, JSString bucket) {
      expect(received, app);
      expect(bucket.toDart, 'gs://project.firebasestorage.app');
      return store;
    }).toJS;
    storage['ref'] = ((JSObject received, JSString path) {
      expect(received, store);
      expect(path.toDart, 'businessLogos/owner/logo-1.png');
      return reference;
    }).toJS;
    storage['getBytes'] = ((JSObject ref, JSNumber maximum) {
      expect(ref, reference);
      return getBytes(ref, maximum).toJS;
    }).toJS;
    JSAny? forbidden() {
      fail('No download URL or metadata round trip is allowed');
    }

    storage['getDownloadURL'] = forbidden.toJS;
    storage['getMetadata'] = forbidden.toJS;
    globalContext['firebase_core'] = core;
    globalContext['firebase_storage'] = storage;
  }

  Future<Uint8List?> read({String path = 'businessLogos/owner/logo-1.png'}) =>
      readBusinessLogoBytes(
        appName: 'named-app',
        bucket: 'project.firebasestorage.app',
        path: path,
        maximumBytes: 3,
      );
  test(
    'uses authenticated SDK reference and ArrayBuffer result, never a sharing URL',
    () async {
      install((_, maximum) async {
        expect(maximum.toDartInt, 4);
        return Uint8List.fromList([1, 2, 3]).buffer.toJS;
      });
      expect(await read(), [1, 2, 3]);
    },
  );
  test(
    'detects SDK truncation beyond the byte cap and rejects unsafe paths before SDK access',
    () async {
      install((_, _) async => Uint8List(4).buffer.toJS);
      await expectLater(read(), throwsStateError);
      await expectLater(
        read(path: 'bugReports/other/file'),
        throwsArgumentError,
      );
    },
  );
  test(
    'SDK errors remain errors and never trigger token URL fallback',
    () async {
      install((_, _) async => throw StateError('denied'));
      await expectLater(read(), throwsA(anything));
    },
  );
}
