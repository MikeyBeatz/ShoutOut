import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/feed_body_cache.dart';
import 'package:shoutout/feed_delta_client.dart';
import 'package:shoutout/feed_wire.dart';

void main() {
  final vectors =
      jsonDecode(
            File('test/fixtures/feed_wire_vectors.json').readAsStringSync(),
          )
          as List;
  Map<String, dynamic> copy(Object value) =>
      jsonDecode(jsonEncode(value)) as Map<String, dynamic>;
  Map<String, dynamic> completeReply(Object value) {
    final reply = copy(value), page = reply['bodyPage'] as Map;
    final body = Map<String, dynamic>.from(
      (page['bodies'] as List).single as Map,
    )..['id'] = 'one';
    (page['bodies'] as List).add(body);
    // A cold server reply supplies full confirmed state for every body.
    final rows = page['rows'] as List;
    if (reply['wireFormat'] == packedFeedFormat) {
      rows[0] = [...rows[1] as List]
        ..[1] = 'one'
        ..[6] = 1.25;
    } else {
      rows[0]['state'] = Map<String, dynamic>.from(rows[1]['state'] as Map);
    }
    return reply;
  }

  test(
    'JS packed vectors preserve exact keysets, nulls and checkpoint placement',
    () {
      for (final vector in vectors) {
        expect(unpackFeedReply(vector['packed']), vector['legacy']);
        expect(
          identical(unpackFeedReply(vector['legacy']), vector['legacy']),
          isTrue,
        );
      }
      expect(compactFeedTransportEnabled, isFalse);
    },
  );
  test(
    'unknown/malformed packed messages cannot become partial body pages',
    () {
      final mutations = <void Function(Map<String, dynamic>)>[
        (r) => r['wireFormat'] = 'unknown',
        (r) => r['bodyPage']['stateSchemas'] = null,
        (r) => r['bodyPage']['stateSchemas'][0] = ['status', 'status'],
        (r) => r['bodyPage']['stateSchemas'][0] = ['bodyVersion'],
        (r) => r['bodyPage']['stateSchemas'][0] = ['__proto__'],
        (r) => r['bodyPage']['rows'][0][0] = -1,
        (r) => r['bodyPage']['rows'][0][0] = 0.5,
        (r) => (r['bodyPage']['rows'][0] as List).removeLast(),
        (r) => (r['bodyPage']['rows'] as List).add(r['bodyPage']['rows'][0]),
        (r) => (r['bodyPage'] as Map).remove('newsCheckpoint'),
      ];
      for (final mutate in mutations) {
        final bad = copy(vectors[0]['packed']);
        mutate(bad);
        expect(() => unpackFeedReply(bad), throwsFormatException);
      }
    },
  );
  for (final compact in [false, true]) {
    for (final packed in [false, true]) {
      if (!compact && packed) {
        continue; // Old clients never negotiate the packed form.
      }
      test(
        'client compact=$compact accepts packed=$packed without changing cached cards',
        () async {
          final cache = FeedBodyCache(clock: () => 1000);
          var calls = 0;
          final client = FeedDeltaClient(
            project: 'project',
            currentUserId: () => 'viewer',
            cache: cache,
            compactWire: compact,
            send: (request) async {
              calls++;
              expect(request['wireFormat'], compact ? packedFeedFormat : null);
              return completeReply(vectors[0][packed ? 'packed' : 'legacy']);
            },
          );
          final page = await client.load({'context': {}});
          expect((page['items'] as List).map((r) => r['id']), ['one', 'two']);
          expect(calls, 1);
          expect(cache.isEmpty, isFalse);
        },
      );
    }
  }
  test(
    'late packed reply after account change/erasure cannot fill a new cache',
    () async {
      for (final erase in [false, true]) {
        final pending = Completer<Object?>(),
            cache = FeedBodyCache(clock: () => 1000);
        var uid = 'viewer';
        final client = FeedDeltaClient(
          project: 'project',
          currentUserId: () => uid,
          cache: cache,
          compactWire: true,
          send: (_) => pending.future,
        );
        final load = client.load({'context': {}});
        if (erase) {
          client.eraseAccount(uid);
        } else {
          uid = 'other';
          client.retainViewer(uid);
        }
        final checked = expectLater(load, throwsStateError);
        pending.complete(completeReply(vectors[0]['packed']));
        await checked;
        expect(cache.isEmpty, isTrue);
      }
    },
  );
}
