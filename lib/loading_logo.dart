import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';

import 'l10n/text.dart';

/// One indicator for the main content area, including compact split views.
class ContentLoading extends StatelessWidget {
  const ContentLoading({super.key, this.label});

  final String? label;

  @override
  Widget build(BuildContext context) => Center(
    child: Semantics(
      liveRegion: true,
      label: label ?? tr(context, 'Načítání…'),
      child: const FittedBox(fit: BoxFit.scaleDown, child: LoadingLogo()),
    ),
  );
}

/// The mark stays upright while the outer stroke makes a full revolution.
class LoadingLogo extends StatefulWidget {
  const LoadingLogo({super.key});

  @override
  State<LoadingLogo> createState() => _LoadingLogoState();
}

class _LoadingLogoState extends State<LoadingLogo>
    with SingleTickerProviderStateMixin {
  static const _period = Duration(milliseconds: 2600);
  late final _turn = AnimationController(vsync: this, duration: _period);

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
      _turn.reset();
    } else if (!_turn.isAnimating) {
      // Successive loading views mount separate logos. Keep the same phase.
      final time = SchedulerBinding.instance.currentFrameTimeStamp;
      _turn.value =
          time.inMicroseconds % _period.inMicroseconds / _period.inMicroseconds;
      _turn.repeat();
    }
  }

  @override
  void dispose() {
    _turn.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return RepaintBoundary(
      child: SizedBox.square(
        dimension: 124,
        child: Stack(
          alignment: Alignment.center,
          children: [
            RotationTransition(
              turns: _turn,
              child: CustomPaint(
                size: const Size.square(124),
                painter: _OrbitPainter(dark),
              ),
            ),
            DecoratedBox(
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                gradient: const LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [Color(0xFF0A5260), Color(0xFF08252F)],
                ),
                boxShadow: [
                  BoxShadow(
                    color: dark
                        ? const Color(0x3008C2CB)
                        : const Color(0x250A6371),
                    blurRadius: 22,
                    offset: const Offset(0, 5),
                  ),
                ],
              ),
              child: SizedBox.square(
                dimension: 100,
                child: Center(
                  child: AnimatedBuilder(
                    animation: _turn,
                    child: Image.asset(
                      'assets/branding/feed_mark.png',
                      width: 88,
                      height: 88,
                      cacheWidth: 288,
                      excludeFromSemantics: true,
                      filterQuality: FilterQuality.medium,
                    ),
                    builder: (context, child) => Transform.rotate(
                      angle: 0.22 * math.sin(_turn.value * 2 * math.pi),
                      child: child,
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _OrbitPainter extends CustomPainter {
  const _OrbitPainter(this.dark);
  final bool dark;

  @override
  void paint(Canvas canvas, Size size) {
    final center = size.center(Offset.zero);
    final radius = size.shortestSide / 2 - 4;
    final color = dark ? const Color(0xFF69CBD6) : const Color(0xFF0E8EA0);
    final stroke = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.5
      ..color = color.withValues(alpha: 0.14);
    canvas.drawCircle(center, radius, stroke);
    stroke.color = color;
    stroke.shader = SweepGradient(
      colors: [color.withValues(alpha: 0), color],
      stops: const [0.35, 1],
    ).createShader(Offset.zero & size);
    canvas.drawCircle(center, radius, stroke);
    canvas.drawCircle(center + Offset(radius, 0), 3.5, Paint()..color = color);
  }

  @override
  bool shouldRepaint(_OrbitPainter oldDelegate) => oldDelegate.dark != dark;
}
