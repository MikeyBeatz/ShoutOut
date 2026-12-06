import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'feed_distance.dart';
import 'l10n/text.dart';
import 'live_data.dart';

class FeedDistanceSetting extends StatefulWidget {
  const FeedDistanceSetting({
    super.key,
    required this.userId,
    this.watch,
    this.save,
    this.currentUserId,
  });
  final String userId;
  final Stream<int>? watch;
  final Future<void> Function(int)? save;
  final String? Function()? currentUserId;
  @override
  State<FeedDistanceSetting> createState() => _FeedDistanceSettingState();
}

class _FeedDistanceSettingState extends State<FeedDistanceSetting> {
  late Stream<int> _values;
  bool _busy = false;
  int _revision = 0;
  String? get _viewer => widget.currentUserId != null
      ? widget.currentUserId!()
      : Firebase.apps.isEmpty
      ? null
      : FirebaseAuth.instance.currentUser?.uid;
  @override
  void initState() {
    super.initState();
    _bind();
  }

  @override
  void didUpdateWidget(FeedDistanceSetting oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.userId != widget.userId || oldWidget.watch != widget.watch) {
      _revision++;
      _busy = false;
      _bind();
    }
  }

  void _bind() {
    _values =
        widget.watch ??
        (Firebase.apps.isEmpty
            ? const Stream<int>.empty()
            : FirebaseFirestore.instance
                  .doc('users/${widget.userId}')
                  .liveSnapshots(includeMetadataChanges: true)
                  .where(
                    (doc) =>
                        !doc.metadata.isFromCache &&
                        !doc.metadata.hasPendingWrites,
                  )
                  .map(
                    (doc) =>
                        feedMaximumDistance(doc.data()?[feedDistanceField]),
                  ));
  }

  Future<void> _select(int current) async {
    if (_busy || _viewer != widget.userId) return;
    final uid = widget.userId, revision = _revision;
    bool valid() =>
        mounted &&
        revision == _revision &&
        widget.userId == uid &&
        _viewer == uid;
    final selected = await showDialog<int>(
      context: context,
      builder: (context) => SimpleDialog(
        title: Text(tr(context, 'Maximální vzdálenost příspěvků')),
        children: [
          for (final km in feedDistanceOptions)
            ListTile(
              title: Text('$km km'),
              trailing: current == km ? const Icon(Icons.check) : null,
              onTap: () => Navigator.pop(context, km),
            ),
        ],
      ),
    );
    if (!valid() || selected == null || selected == current) return;
    setState(() => _busy = true);
    try {
      if (widget.save != null) {
        await widget.save!(selected);
      } else {
        await FirebaseFirestore.instance.doc('users/$uid').update({
          feedDistanceField: selected,
        });
      }
    } catch (_) {
      if (mounted && valid()) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              tr(context, 'Nastavení se nepodařilo uložit. Zkus to znovu.'),
            ),
          ),
        );
      }
    } finally {
      if (valid()) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => StreamBuilder<int>(
    key: ValueKey(widget.userId),
    stream: _values,
    builder: (context, snapshot) => Card(
      child: ListTile(
        leading: const Icon(Icons.location_on_outlined),
        title: Text(tr(context, 'Maximální vzdálenost příspěvků')),
        subtitle: Text(
          snapshot.hasError
              ? tr(context, 'Nastavení se nepodařilo načíst. Zkus to znovu.')
              : snapshot.hasData
              ? '${snapshot.data} km'
              : tr(context, 'Načítání…'),
        ),
        trailing: _busy
            ? const SizedBox.square(
                dimension: 20,
                child: CircularProgressIndicator(strokeWidth: 2),
              )
            : const Icon(Icons.chevron_right_rounded),
        onTap: !_busy && snapshot.hasData && _viewer == widget.userId
            ? () => _select(snapshot.data!)
            : null,
      ),
    ),
  );
}
