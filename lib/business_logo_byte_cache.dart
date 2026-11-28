import 'dart:typed_data';

const businessLogoMaximumBytes = 2 * 1024 * 1024;
final businessLogoByteCache = BusinessLogoByteCache();

class BusinessLogoByteCache {
  (String, String?)? _viewer;
  final _entries = <(String, int), Future<Uint8List?>>{};
  final _ready = <(String, int), Uint8List>{};

  void retainViewer(String appScope, String? userId) {
    final viewer = (appScope, userId);
    if (_viewer == viewer) return;
    _viewer = viewer;
    _entries.clear();
    _ready.clear();
  }

  void forgetUserLogo(String userId) {
    _entries.removeWhere(
      (key, _) => key.$1.startsWith('businessLogos/$userId/'),
    );
    _ready.removeWhere((key, _) => key.$1.startsWith('businessLogos/$userId/'));
  }

  Uint8List? peek(String path, int version) => _ready[(path, version)];

  void forget(String path, int version) {
    _entries.remove((path, version));
    _ready.remove((path, version));
  }

  Future<Uint8List?> load({
    required String path,
    required int version,
    required Future<Uint8List?> Function() download,
  }) {
    final viewer = _viewer;
    if (viewer == null || viewer.$2 == null) return Future.value(null);
    final key = (path, version);
    final cached = _entries[key];
    if (cached != null) return cached;
    late final Future<Uint8List?> request;
    request = Future<Uint8List?>.sync(download).then(
      (bytes) {
        if (_viewer != viewer || !identical(_entries[key], request)) {
          return null;
        }
        if (bytes == null ||
            bytes.isEmpty ||
            bytes.length > businessLogoMaximumBytes) {
          _entries.remove(key);
          if (bytes != null && bytes.length > businessLogoMaximumBytes) {
            throw StateError('Logo exceeds size limit');
          }
          return null;
        }
        _ready[key] = bytes;
        return bytes;
      },
      onError: (Object error, StackTrace stack) {
        if (_viewer != viewer || !identical(_entries[key], request)) {
          return null;
        }
        _entries.remove(key);
        Error.throwWithStackTrace(error, stack);
      },
    );
    _entries[key] = request;
    return request;
  }
}
