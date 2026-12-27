import 'package:flutter/foundation.dart';
import 'read_state_store.dart';

ReadStateStore createReadStateStore(ReadScope scope) =>
    MemoryReadStateStore(scope);
Future<void> maintainReadNamespaces() async {}
ValueListenable<bool> get browserReadActivity => _activity;
ValueListenable<bool> get browserPageVisibility => _activity;
bool get browserReportsOffline => false;
final _activity = ValueNotifier(true);
