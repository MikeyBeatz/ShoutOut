import 'dart:async';

import 'package:flutter/foundation.dart';

/// One Home belongs to one signed-in viewer. A failed deletion can reopen the
/// same viewer without rebuilding Home, but never revive a previous callback.
class FeedSubscriptions {
  FeedSubscriptions({
    required this.uid,
    required this.access,
    required this.currentUserId,
    required this.onStart,
    required this.onStop,
  });

  final String uid;
  final ValueListenable<String?> access;
  final String? Function() currentUserId;
  final VoidCallback onStart;
  final VoidCallback onStop;
  final _subscriptions = <StreamSubscription<dynamic>>[];
  bool _active = false;
  int _generation = 0;

  bool get _eligible => access.value == uid && currentUserId() == uid;
  bool get active => _active && _eligible;
  int get generation => _generation;
  bool accepts(int generation) => active && generation == _generation;

  void attach() {
    access.addListener(_update);
    _update();
  }

  void _update() {
    if (_eligible == _active) return;
    if (_active) {
      _stop();
    } else {
      _active = true;
      onStart();
    }
  }

  void listen<T>(
    Stream<T> source,
    void Function(T) onData, {
    void Function(Object, StackTrace)? onError,
  }) {
    if (!active) return;
    final generation = _generation;
    _subscriptions.add(
      source.listen(
        (value) {
          if (accepts(generation)) onData(value);
        },
        onError: onError == null
            ? null
            : (Object error, StackTrace stack) {
                if (accepts(generation)) onError(error, stack);
              },
      ),
    );
  }

  void _stop() {
    _active = false;
    _generation++;
    for (final subscription in _subscriptions) {
      unawaited(subscription.cancel());
    }
    _subscriptions.clear();
    onStop();
  }

  void dispose() {
    access.removeListener(_update);
    if (_active) _stop();
  }
}
