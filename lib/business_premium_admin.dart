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
    this.locationId,
    this.states,
    this.client,
    this.currentUserId,
    this.onPendingChanged,
  });
  final String businessId;
  final String? locationId;
  final Stream<BusinessPremiumState>? states;
  final BusinessReviewGateway? client;
  final String? Function()? currentUserId;
  final VoidCallback? onPendingChanged;
  @override
  State<BusinessPremiumAdminPanel> createState() =>
      _BusinessPremiumAdminPanelState();
}

class _BusinessPremiumAdminPanelState extends State<BusinessPremiumAdminPanel> {
  late final _stream =
      widget.states ??
      FirebaseFirestore.instance
          .doc(
            businessPremiumDocument(
              widget.businessId,
              locationId: widget.locationId,
            ),
          )
          .snapshots(includeMetadataChanges: true)
          .where(
            (s) =>
                widget.locationId == null ||
                !s.metadata.isFromCache && !s.metadata.hasPendingWrites,
          )
          .map(
            (snapshot) => BusinessPremiumState.parse(
              snapshot.data(),
              widget.businessId,
              locationId: widget.locationId,
            ),
          );
  late final _client =
      widget.client ??
      (widget.locationId == null
          ? businessPremiumClient
          : businessBranchPremiumClient);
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
      final otherBranchPending =
          pending != null &&
          widget.locationId != null &&
          pending.payload['businessLocationId'] != widget.locationId;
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
              if (otherBranchPending)
                Text(premiumTr(context, 'otherBranchPending')),
              FilledButton.icon(
                onPressed:
                    _busy ||
                        otherBranchPending ||
                        uid == null ||
                        (state == null && pending == null)
                    ? null
                    : () async {
                        setState(() {
                          _busy = true;
                          _error = null;
                        });
                        try {
                          if (pending != null) {
                            final flight = _client.retry(pending);
                            widget.onPendingChanged?.call();
                            await flight;
                          } else {
                            final flight = _client.execute(
                              userId: uid,
                              applicationId: widget.businessId,
                              payload: {
                                if (widget.locationId != null)
                                  'businessLocationId': widget.locationId,
                                'active': !state!.active,
                                'expectedRevision': state.revision,
                              },
                            );
                            widget.onPendingChanged?.call();
                            await flight;
                          }
                        } catch (_) {
                          if (mounted) setState(() => _error = 'failed');
                        } finally {
                          if (mounted) setState(() => _busy = false);
                          widget.onPendingChanged?.call();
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

class BusinessBranchPremiumAdminPanel extends StatefulWidget {
  const BusinessBranchPremiumAdminPanel({super.key, required this.businessId});
  final String businessId;
  @override
  State<BusinessBranchPremiumAdminPanel> createState() =>
      _BusinessBranchPremiumAdminPanelState();
}

class _BusinessBranchPremiumAdminPanelState
    extends State<BusinessBranchPremiumAdminPanel> {
  late final _stream = FirebaseFirestore.instance
      .collection('businessProfiles')
      .doc(widget.businessId)
      .collection('locations')
      .snapshots();
  @override
  Widget build(BuildContext context) =>
      StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
        stream: _stream,
        builder: (context, snapshot) {
          if (snapshot.hasError) {
            return Text(premiumTr(context, 'statusUnavailable'));
          }
          if (!snapshot.hasData) return Text(premiumTr(context, 'loading'));
          return Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              for (final branch in snapshot.data!.docs)
                Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      branch.data()['displayName'] is String
                          ? branch.data()['displayName'] as String
                          : branch.id,
                    ),
                    BusinessPremiumAdminPanel(
                      key: ValueKey((widget.businessId, branch.id)),
                      businessId: widget.businessId,
                      locationId: branch.id,
                      onPendingChanged: () {
                        if (mounted) setState(() {});
                      },
                    ),
                  ],
                ),
            ],
          );
        },
      );
}
