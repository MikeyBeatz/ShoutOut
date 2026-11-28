import 'dart:js_interop';
import 'dart:typed_data';

// Reuse the modules initialized by FlutterFire and the same named app/Auth/
// App Check context. No download URL, metadata call or manual token handling.
@JS('firebase_core.getApp')
external JSObject _app(JSString name);
@JS('firebase_storage.getStorage')
external JSObject _storage(JSObject app, JSString bucket);
@JS('firebase_storage.ref')
external JSObject _ref(JSObject storage, JSString path);
@JS('firebase_storage.getBytes')
external JSPromise<JSArrayBuffer> _bytes(JSObject ref, JSNumber maximum);

Future<Uint8List?> readBusinessLogoBytes({
  required String appName,
  required String bucket,
  required String path,
  required int maximumBytes,
}) async {
  if (maximumBytes < 1 ||
      !RegExp(
        r'^businessLogos/[A-Za-z0-9_-]{1,128}/logo-[0-9]+\.png$',
      ).hasMatch(path)) {
    throw ArgumentError('Invalid logo read');
  }
  final reference = _ref(
    _storage(_app(appName.toJS), 'gs://$bucket'.toJS),
    path.toJS,
  );
  // getBytes can truncate at the supplied limit. One extra byte lets us reject
  // an oversized object rather than cache a silently truncated image.
  final data = (await _bytes(
    reference,
    (maximumBytes + 1).toJS,
  ).toDart).toDart.asUint8List();
  if (data.length > maximumBytes) throw StateError('Logo exceeds size limit');
  return data;
}
