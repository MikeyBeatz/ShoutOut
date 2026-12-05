import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'business_premium_client.dart';
import 'business_premium_text.dart';
import 'business_review_gateway.dart';

class BusinessPremiumAdminPanel extends StatefulWidget {
  const BusinessPremiumAdminPanel({
    super.key,
    required this.businessId,
    this.states,
    this.client,
    this.currentUserId,
  });
  final String businessId;
  final Stream<BusinessPremiumState>? states;
  final BusinessReviewGateway? client;
  final String? Function()? currentUserId;
  @override
  State<BusinessPremiumAdminPanel> createState() =>
      _BusinessPremiumAdminPanelState();
}

class _BusinessPremiumAdminPanelState extends State<BusinessPremiumAdminPanel> {
  late final _stream =
      widget.states ??
      FirebaseFirestore.instance
          .doc(businessPremiumDocument(widget.businessId))
          .snapshots()
          .map(
            (snapshot) =>
                BusinessPremiumState.parse(snapshot.data(), widget.businessId),
          );
  late final _client = widget.client ?? businessPremiumClient;
  bool _busy = false;
  String? _error;
  @override
  Widget build(BuildContext context) => StreamBuilder<BusinessPremiumState>(
    stream: _stream,
    builder: (context, snapshot) {
      final state = snapshot.hasError ? null : snapshot.data;
      final uid = widget.currentUserId == null
          ? FirebaseAuth.instance.currentUser?.uid
          : widget.currentUserId!();
      final pending = uid == null
          ? null
          : _client.pending(uid, widget.businessId);
      return Card(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                premiumTr(
                  context,
                  state == null
                      ? (snapshot.hasError || snapshot.hasData
                            ? 'statusUnavailable'
                            : 'loading')
                      : state.active
                      ? 'active'
                      : 'locked',
                ),
              ),
              if (_error != null)
                Text(
                  premiumTr(context, 'failed'),
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
              FilledButton.icon(
                onPressed:
                    _busy || uid == null || (state == null && pending == null)
                    ? null
                    : () async {
                        setState(() {
                          _busy = true;
                          _error = null;
                        });
                        try {
                          if (pending != null) {
                            await _client.retry(pending);
                          } else {
                            await _client.execute(
                              userId: uid,
                              applicationId: widget.businessId,
                              payload: {
                                'active': !state!.active,
                                'expectedRevision': state.revision,
                              },
                            );
                          }
                        } catch (_) {
                          if (mounted) setState(() => _error = 'failed');
                        } finally {
                          if (mounted) setState(() => _busy = false);
                        }
                      },
                icon: _busy
                    ? const SizedBox.square(
                        dimension: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.workspace_premium_outlined),
                label: Text(
                  premiumTr(
                    context,
                    pending != null
                        ? 'retry'
                        : state?.active == true
                        ? 'disable'
                        : 'enable',
                  ),
                ),
              ),
            ],
          ),
        ),
      );
    },
  );
}
