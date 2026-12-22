import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';

import 'l10n/text.dart';
import 'loading_logo.dart';
import 'visible_page_activity.dart';

bool confirmedProfile(SnapshotMetadata metadata) =>
    !metadata.isFromCache && !metadata.hasPendingWrites;

/// Only used for a delayed or explicitly retried web staff entry. A new
/// listener can still see the same cached snapshot after a language write.
/// Race the listener against one independent, read-only transaction.
Stream<T> recoverStaffProfile<T>({
  required Stream<T> live,
  required Future<T> Function() readServer,
  required bool Function(T) matchesViewer,
  required bool Function(T) confirmed,
  required bool Function() isCurrent,
}) => Stream<T>.multi((output) {
  if (!isCurrent()) {
    output.close();
    return;
  }
  var active = true;
  var watchDecided = false;
  var serverConfirmed = false;
  final subscription = live.listen(
    (doc) {
      if (!active || !isCurrent() || !matchesViewer(doc)) return;
      if (confirmed(doc)) {
        watchDecided = true;
        serverConfirmed = false;
      } else if (serverConfirmed) {
        // The nested deletion/legal gates may still be mounting. A delayed
        // cache replay must not replace the independently verified profile.
        return;
      }
      output.add(doc);
    },
    onError: (Object error, StackTrace stack) {
      watchDecided = true;
      if (active && isCurrent()) output.addError(error, stack);
    },
    onDone: () {
      active = false;
      output.close();
    },
  );
  output.onCancel = () {
    active = false;
    return subscription.cancel();
  };

  Future<void> check() async {
    try {
      final doc = await readServer().timeout(const Duration(seconds: 6));
      if (!active || watchDecided || !isCurrent()) return;
      if (!matchesViewer(doc) || !confirmed(doc)) return;
      serverConfirmed = true;
      output.add(doc);
    } catch (_) {
      // The live listener can still confirm the profile. Keep the existing
      // deadline and P1 retry UI, without logging any account details.
      if (active && !watchDecided && isCurrent()) {
        debugPrint('Account entry: stage=profile event=server-read-failed');
      }
    }
  }

  unawaited(check());
}).where((_) => isCurrent());

enum AccountCheck {
  profile('P1'),
  deletion('D1');

  const AccountCheck(this.code);
  final String code;
}

/// Only the waiting view starts a timer. An already admitted page keeps its
/// live subscription during ordinary profile writes and language changes.
class AccountEntryStream<T> extends StatefulWidget {
  const AccountEntryStream({
    super.key,
    required this.check,
    required this.stream,
    required this.reconnect,
    this.autoReconnect = true,
    required this.isCurrent,
    required this.signOut,
    required this.builder,
  });

  final AccountCheck check;
  final Stream<T> stream;
  final Stream<T> Function() reconnect;
  final bool autoReconnect;
  final bool Function() isCurrent;
  final VoidCallback signOut;
  final Widget Function(BuildContext, AsyncSnapshot<T>, Widget waiting) builder;

  @override
  State<AccountEntryStream<T>> createState() => _AccountEntryStreamState<T>();
}

class _AccountEntryStreamState<T> extends State<AccountEntryStream<T>> {
  Stream<T>? _fresh;
  int _attempt = 0;

  void _retry(int attempt) {
    if (!mounted || attempt != _attempt || !widget.isCurrent()) return;
    final next = widget.reconnect();
    setState(() {
      _fresh = next;
      _attempt++;
    });
  }

  @override
  Widget build(BuildContext context) {
    final attempt = _attempt;
    return StreamBuilder<T>(
      stream: _fresh ?? widget.stream,
      builder: (context, snapshot) => widget.builder(
        context,
        snapshot,
        AccountLoadingPage._check(
          key: ValueKey((widget.check, attempt)),
          check: widget.check,
          autoReconnect: widget.autoReconnect,
          failed:
              snapshot.hasError &&
                  snapshot.connectionState == ConnectionState.active ||
              snapshot.connectionState == ConnectionState.done,
          first: attempt == 0,
          retry: () => _retry(attempt),
          signOut: widget.signOut,
        ),
      ),
    );
  }
}

class AccountLoadingPage extends StatefulWidget {
  const AccountLoadingPage({super.key})
    : check = null,
      failed = false,
      first = true,
      autoReconnect = false,
      retry = null,
      signOut = null;

  const AccountLoadingPage._check({
    super.key,
    required this.check,
    required this.failed,
    required this.first,
    required this.autoReconnect,
    required this.retry,
    required this.signOut,
  });

  final AccountCheck? check;
  final bool failed;
  final bool first;
  final bool autoReconnect;
  final VoidCallback? retry;
  final VoidCallback? signOut;

  @override
  State<AccountLoadingPage> createState() => _AccountLoadingPageState();
}

class _AccountLoadingPageState extends State<AccountLoadingPage> {
  late final VisiblePageActivity _visible;
  Timer? _timer;
  bool _checking = false;
  bool _expired = false;

  @override
  void initState() {
    super.initState();
    _checking = !widget.first;
    _visible = VisiblePageActivity()..addListener(_schedule);
    _schedule();
  }

  @override
  void didUpdateWidget(AccountLoadingPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.failed != oldWidget.failed) _schedule();
  }

  void _schedule() {
    _timer?.cancel();
    if (!_visible.value || _expired || widget.failed) return;
    if (_checking && widget.check == null) return;
    _timer = Timer(Duration(seconds: _checking ? 6 : 3), () {
      if (!mounted || !_visible.value) return;
      if (!_checking && widget.autoReconnect) {
        debugPrint(
          'Account entry: stage=${widget.check!.name} event=reconnect',
        );
        widget.retry!();
      } else if (!_checking) {
        // Ordinary startup keeps listening without an automatic second read.
        setState(() => _checking = true);
        _schedule();
      } else {
        debugPrint('Account entry: stage=${widget.check!.name} event=timeout');
        setState(() => _expired = true);
      }
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _visible.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      child: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (_expired || widget.failed) ...[
                Text(
                  tr(context, 'Stav účtu se nepodařilo ověřit.'),
                  textAlign: TextAlign.center,
                ),
                Text(
                  widget.check!.code,
                  style: Theme.of(context).textTheme.bodySmall,
                ),
                const SizedBox(height: 12),
                FilledButton(
                  onPressed: widget.retry,
                  child: Text(tr(context, 'Zkusit znovu')),
                ),
                const SizedBox(height: 12),
                TextButton(
                  onPressed: widget.signOut,
                  child: Text(tr(context, 'Odhlásit se')),
                ),
              ] else ...[
                ContentLoading(
                  label: tr(
                    context,
                    _checking ? 'Ověřujeme účet…' : 'Načítání…',
                  ),
                ),
                const SizedBox(height: 18),
                Visibility(
                  visible: _checking,
                  maintainState: true,
                  maintainAnimation: true,
                  maintainSize: true,
                  child: ExcludeSemantics(
                    child: Text(
                      tr(context, 'Ověřujeme účet…'),
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.bodyMedium,
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    ),
  );
}
