import 'dart:typed_data';

import 'package:flutter/material.dart';

import 'l10n/text.dart';

/// A fixed-size neutral surface, never a previous identity or avatar.
class IdentityAvatarPlaceholder extends StatelessWidget {
  const IdentityAvatarPlaceholder({
    super.key,
    required this.radius,
    this.retry,
  });

  final double radius;
  final VoidCallback? retry;

  @override
  Widget build(BuildContext context) => SizedBox.square(
    dimension: radius * 2,
    child: ClipOval(
      child: ColoredBox(
        color: Theme.of(context).colorScheme.surfaceContainerHighest,
        child: retry == null
            ? null
            : IconButton(
                tooltip: tr(context, 'Obnovit'),
                padding: EdgeInsets.zero,
                iconSize: radius,
                color: Theme.of(context).colorScheme.onSurfaceVariant,
                onPressed: retry,
                icon: const Icon(Icons.refresh),
              ),
      ),
    ),
  );
}

/// Keeps pending, decode and retry states independent of the old avatar.
class BusinessLogoImage extends StatefulWidget {
  const BusinessLogoImage({
    super.key,
    required this.requestKey,
    required this.radius,
    required this.load,
    required this.invalidate,
    this.initialBytes,
  });

  final Object requestKey;
  final double radius;
  final Future<Uint8List?> Function() load;
  final VoidCallback invalidate;
  final Uint8List? initialBytes;

  @override
  State<BusinessLogoImage> createState() => _BusinessLogoImageState();
}

class _BusinessLogoImageState extends State<BusinessLogoImage> {
  late Future<Uint8List?> _request;
  Uint8List? _initialBytes;

  void _load() {
    _initialBytes = widget.initialBytes;
    _request = Future<Uint8List?>.sync(widget.load);
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(covariant BusinessLogoImage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.requestKey != widget.requestKey) _load();
  }

  void _retry() {
    widget.invalidate();
    setState(() {
      _initialBytes = null;
      _request = Future<Uint8List?>.sync(widget.load);
    });
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<Uint8List?>(
    key: ValueKey(_request),
    future: _request,
    initialData: _initialBytes,
    builder: (context, snapshot) {
      final bytes = snapshot.data;
      final failed =
          snapshot.hasError ||
          snapshot.connectionState == ConnectionState.done &&
              (bytes == null || bytes.isEmpty);
      if (failed) {
        return IdentityAvatarPlaceholder(radius: widget.radius, retry: _retry);
      }
      if (bytes == null) {
        return IdentityAvatarPlaceholder(radius: widget.radius);
      }
      return ClipOval(
        child: Image.memory(
          bytes,
          width: widget.radius * 2,
          height: widget.radius * 2,
          fit: BoxFit.cover,
          gaplessPlayback: false,
          frameBuilder: (context, child, frame, synchronous) =>
              synchronous || frame != null
              ? child
              : IdentityAvatarPlaceholder(radius: widget.radius),
          errorBuilder: (_, _, _) =>
              IdentityAvatarPlaceholder(radius: widget.radius, retry: _retry),
        ),
      );
    },
  );
}
