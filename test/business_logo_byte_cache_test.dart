import 'dart:async';
import 'dart:typed_data';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/business_logo_byte_cache.dart';

void main() {
  const path = 'businessLogos/owner/logo-1.png';
  Future<Uint8List?> read(
    BusinessLogoByteCache c,
    Future<Uint8List?> Function() load, {
    int version = 1,
  }) => c.load(path: path, version: version, download: load);
  test('coalesces in-flight reads and caches success per version', () async {
    final c = BusinessLogoByteCache()..retainViewer('project/app', 'viewer');
    final pending = Completer<Uint8List?>();
    var calls = 0;
    Future<Uint8List?> download() {
      calls++;
      return pending.future;
    }

    final first = read(c, download), second = read(c, download);
    expect(identical(first, second), isTrue);
    expect(calls, 1);
    pending.complete(Uint8List.fromList([1]));
    await first;
    expect((await read(c, download))!.single, 1);
    expect(calls, 1);
    expect(
      (await read(c, () async {
        calls++;
        return Uint8List.fromList([2]);
      }, version: 2))!.single,
      2,
    );
    expect(calls, 2);
  });
  test('a failed, empty or null request never poisons the next open', () async {
    final c = BusinessLogoByteCache()..retainViewer('p', 'v');
    await expectLater(
      read(c, () async => throw StateError('offline')),
      throwsStateError,
    );
    expect(await read(c, () async => null), isNull);
    expect(await read(c, () async => Uint8List(0)), isNull);
    expect((await read(c, () async => Uint8List.fromList([3])))!.single, 3);
  });
  test(
    'logout, account and project changes fence late replies and old cache',
    () async {
      final c = BusinessLogoByteCache()..retainViewer('p', 'a'),
          pending = Completer<Uint8List?>();
      final old = read(c, () => pending.future);
      c.retainViewer('p', null);
      var requested = false;
      expect(
        await read(c, () async {
          requested = true;
          return Uint8List(1);
        }),
        isNull,
      );
      expect(requested, isFalse);
      c.retainViewer('p', 'a');
      final current = read(c, () async => Uint8List.fromList([4]));
      pending.complete(Uint8List.fromList([1]));
      expect(await old, isNull);
      expect((await current)!.single, 4);
      c.retainViewer('p', 'b');
      expect((await read(c, () async => Uint8List.fromList([5])))!.single, 5);
      c.retainViewer('other-project', 'b');
      expect((await read(c, () async => Uint8List.fromList([6])))!.single, 6);
    },
  );
  test(
    'forgetting a logo fences pending results without harming other owners',
    () async {
      final c = BusinessLogoByteCache()..retainViewer('p', 'v'),
          pending = Completer<Uint8List?>();
      final old = read(c, () => pending.future);
      await c.load(
        path: 'businessLogos/peer/logo-1.png',
        version: 1,
        download: () async => Uint8List.fromList([2]),
      );
      c.forgetUserLogo('owner');
      pending.complete(Uint8List.fromList([1]));
      expect(await old, isNull);
      expect(
        (await c.load(
          path: 'businessLogos/peer/logo-1.png',
          version: 1,
          download: () => throw StateError('cached'),
        ))!.single,
        2,
      );
      expect((await read(c, () async => Uint8List.fromList([3])))!.single, 3);
    },
  );
  test(
    'oversized data is rejected and may be retried; a stale failure cannot evict a newer read',
    () async {
      final c = BusinessLogoByteCache()..retainViewer('p', 'v');
      await expectLater(
        read(c, () async => Uint8List(businessLogoMaximumBytes + 1)),
        throwsStateError,
      );
      final pending = Completer<Uint8List?>(),
          old = read(c, () => pending.future);
      c.forgetUserLogo('owner');
      await read(c, () async => Uint8List.fromList([8]));
      pending.completeError(StateError('late'));
      expect(await old, isNull);
      expect(
        (await read(c, () => throw StateError('must remain cached')))!.single,
        8,
      );
    },
  );
  test(
    'warm bytes are shared without copying and evicted by retry and viewer changes',
    () async {
      final c = BusinessLogoByteCache()..retainViewer('app', 'viewer');
      final bytes = Uint8List.fromList([4]);
      expect(c.peek(path, 1), isNull);
      await read(c, () async => bytes);
      expect(c.peek(path, 1), same(bytes));
      c.forget(path, 1);
      expect(c.peek(path, 1), isNull);
      await read(c, () async => bytes);
      c.forgetUserLogo('owner');
      expect(c.peek(path, 1), isNull);
      await read(c, () async => bytes);
      c.retainViewer('app', null);
      expect(c.peek(path, 1), isNull);
      c.retainViewer('other-app', 'viewer');
      expect(c.peek(path, 1), isNull);
    },
  );
}
