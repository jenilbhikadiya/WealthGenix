import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../core/format.dart';
import '../theme.dart';

/// Frosted card used across the app.
class Glass extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final Color? tint;
  final Color? border;
  final double radius;
  final Gradient? gradient;
  const Glass({super.key, required this.child, this.padding = const EdgeInsets.all(18), this.tint, this.border, this.radius = 22, this.gradient});

  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    return Container(
      padding: padding,
      decoration: BoxDecoration(
        color: gradient == null ? (tint ?? (p.dark ? const Color(0xC80D1A31) : Colors.white)) : null,
        gradient: gradient,
        borderRadius: BorderRadius.circular(radius),
        border: Border.all(color: border ?? p.line),
        boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: p.dark ? .28 : .06), blurRadius: 30, offset: const Offset(0, 14))],
      ),
      child: child,
    );
  }
}

/// Slowly drifting colour blobs behind every screen.
class AuroraBackground extends StatefulWidget {
  final Widget child;
  const AuroraBackground({super.key, required this.child});
  @override
  State<AuroraBackground> createState() => _AuroraBackgroundState();
}

class _AuroraBackgroundState extends State<AuroraBackground> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(seconds: 18))..repeat();
  @override
  void dispose() { _c.dispose(); super.dispose(); }
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final op = p.dark ? .30 : .14;
    return Stack(children: [
      Positioned.fill(child: ColoredBox(color: p.bg)),
      Positioned.fill(
        child: AnimatedBuilder(
          animation: _c,
          builder: (_, __) {
            final a = _c.value * 2 * math.pi;
            Widget blob(Color c, double x, double y, double r) => Align(
                  alignment: Alignment(x, y),
                  child: Container(width: r, height: r, decoration: BoxDecoration(shape: BoxShape.circle,
                      gradient: RadialGradient(colors: [c.withValues(alpha: op), c.withValues(alpha: 0)]))),
                );
            return Stack(children: [
              blob(p.primary, -1.1 + .25 * math.sin(a), -1.0 + .15 * math.cos(a), 420),
              blob(p.primary2, 1.2 + .2 * math.cos(a), -.2 + .2 * math.sin(a), 380),
              blob(p.violet, -.6 + .3 * math.cos(a + 1), 1.1 + .1 * math.sin(a), 360),
            ]);
          },
        ),
      ),
      widget.child,
    ]);
  }
}

/// Fades and slides a child in, with an optional stagger delay.
class Reveal extends StatefulWidget {
  final Widget child;
  final int delayMs;
  final double dy;
  const Reveal({super.key, required this.child, this.delayMs = 0, this.dy = 24});
  @override
  State<Reveal> createState() => _RevealState();
}

class _RevealState extends State<Reveal> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 650));
  @override
  void initState() {
    super.initState();
    Future.delayed(Duration(milliseconds: widget.delayMs), () { if (mounted) _c.forward(); });
  }
  @override
  void dispose() { _c.dispose(); super.dispose(); }
  @override
  Widget build(BuildContext context) {
    final a = CurvedAnimation(parent: _c, curve: Curves.easeOutCubic);
    return AnimatedBuilder(
      animation: a,
      builder: (_, child) => Opacity(opacity: a.value, child: Transform.translate(offset: Offset(0, widget.dy * (1 - a.value)), child: child)),
      child: widget.child,
    );
  }
}

/// Scales down slightly while pressed, with a light haptic tap.
class Pressable extends StatefulWidget {
  final Widget child;
  final VoidCallback? onTap;
  const Pressable({super.key, required this.child, this.onTap});
  @override
  State<Pressable> createState() => _PressableState();
}

class _PressableState extends State<Pressable> {
  bool _down = false;
  @override
  Widget build(BuildContext context) => GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTapDown: (_) => setState(() => _down = true),
        onTapCancel: () => setState(() => _down = false),
        onTapUp: (_) => setState(() => _down = false),
        onTap: widget.onTap == null ? null : () { HapticFeedback.selectionClick(); widget.onTap!(); },
        child: AnimatedScale(scale: _down ? .965 : 1, duration: const Duration(milliseconds: 120), child: widget.child),
      );
}

/// Counts up to a number.
class CountUp extends StatelessWidget {
  final num value;
  final TextStyle style;
  final String Function(num v)? format;
  final int ms;
  const CountUp({super.key, required this.value, required this.style, this.format, this.ms = 1600});
  @override
  Widget build(BuildContext context) => TweenAnimationBuilder<double>(
        tween: Tween(begin: 0, end: value.toDouble()),
        duration: Duration(milliseconds: ms),
        curve: Curves.easeOutCubic,
        builder: (_, v, __) => Text(format != null ? format!(v) : v.round().toString(), style: style),
      );
}

/// Types text out character by character.
class TypeText extends StatefulWidget {
  final String text;
  final TextStyle style;
  final int charMs;
  const TypeText(this.text, {super.key, required this.style, this.charMs = 22});
  @override
  State<TypeText> createState() => _TypeTextState();
}

class _TypeTextState extends State<TypeText> with SingleTickerProviderStateMixin {
  late AnimationController _c;
  @override
  void initState() {
    super.initState();
    _c = AnimationController(vsync: this, duration: Duration(milliseconds: widget.text.length * widget.charMs))..forward();
  }
  @override
  void didUpdateWidget(TypeText old) {
    super.didUpdateWidget(old);
    if (old.text != widget.text) { _c.duration = Duration(milliseconds: widget.text.length * widget.charMs); _c.forward(from: 0); }
  }
  @override
  void dispose() { _c.dispose(); super.dispose(); }
  @override
  Widget build(BuildContext context) => AnimatedBuilder(
        animation: _c,
        builder: (_, __) {
          final chars = widget.text.characters;
          final n = (chars.length * _c.value).round();
          return Text.rich(TextSpan(children: [
            TextSpan(text: chars.take(n).toString()),
            TextSpan(text: chars.skip(n).toString(), style: const TextStyle(color: Colors.transparent)),
          ]), style: widget.style);
        },
      );
}

/// 270° Wealth Health Score gauge.
class ScoreGauge extends StatelessWidget {
  final num score;
  final String grade;
  final double size;
  const ScoreGauge({super.key, required this.score, required this.grade, this.size = 210});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final color = p.scoreColor(score);
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: score.toDouble()),
      duration: const Duration(milliseconds: 2000),
      curve: Curves.easeOutCubic,
      builder: (_, v, __) => SizedBox(
        width: size,
        height: size,
        child: CustomPaint(
          painter: _GaugePainter(v / 100, color, p),
          child: Center(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              SizedBox(height: size * .06),
              Text(v.round().toString(), style: ts(size * .3, w: FontWeight.w800, c: p.ink, head: true, h: 1)),
              Text('/100', style: ts(14, c: p.muted)),
              const SizedBox(height: 8),
              AnimatedOpacity(
                opacity: v > score * .8 ? 1 : 0,
                duration: const Duration(milliseconds: 400),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
                  decoration: BoxDecoration(color: color.withValues(alpha: .14), borderRadius: BorderRadius.circular(30)),
                  child: Text(grade, style: ts(13, w: FontWeight.w700, c: color)),
                ),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}

class _GaugePainter extends CustomPainter {
  final double f;
  final Color color;
  final Palette p;
  _GaugePainter(this.f, this.color, this.p);
  @override
  void paint(Canvas canvas, Size s) {
    final c = s.center(Offset.zero), r = s.width * .42;
    const start = math.pi * .75, sweep = math.pi * 1.5;
    final rect = Rect.fromCircle(center: c, radius: r);
    final bg = Paint()..style = PaintingStyle.stroke..strokeWidth = 16..strokeCap = StrokeCap.round..color = p.surface2;
    canvas.drawArc(rect, start, sweep, false, bg);
    final glow = Paint()..style = PaintingStyle.stroke..strokeWidth = 22..strokeCap = StrokeCap.round
      ..color = color.withValues(alpha: .25)..maskFilter = const MaskFilter.blur(BlurStyle.normal, 10);
    canvas.drawArc(rect, start, sweep * f, false, glow);
    final fg = Paint()..style = PaintingStyle.stroke..strokeWidth = 16..strokeCap = StrokeCap.round
      ..shader = SweepGradient(startAngle: start, endAngle: start + sweep, colors: [color.withValues(alpha: .7), color], transform: const GradientRotation(0)).createShader(rect);
    canvas.drawArc(rect, start, sweep * f, false, fg);
    final tick = Paint()..color = p.muted.withValues(alpha: .45)..strokeWidth = 1.5;
    for (var i = 0; i <= 20; i++) {
      final ang = start + sweep * i / 20, r1 = r - 18, r2 = r - (i % 5 == 0 ? 28 : 23);
      canvas.drawLine(c + Offset(math.cos(ang), math.sin(ang)) * r1, c + Offset(math.cos(ang), math.sin(ang)) * r2, tick);
    }
  }
  @override
  bool shouldRepaint(_GaugePainter o) => o.f != f || o.color != color;
}

/// Small circular score ring (family members).
class MiniRing extends StatelessWidget {
  final num score;
  final double size;
  const MiniRing(this.score, {super.key, this.size = 46});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    return SizedBox(
      width: size,
      height: size,
      child: TweenAnimationBuilder<double>(
        tween: Tween(begin: 0, end: score / 100),
        duration: const Duration(milliseconds: 1200),
        builder: (_, v, __) => Stack(alignment: Alignment.center, children: [
          SizedBox.expand(child: CircularProgressIndicator(value: v, strokeWidth: 4.5, color: p.scoreColor(score), backgroundColor: p.surface2, strokeCap: StrokeCap.round)),
          Text(jsNum(score), style: ts(13, w: FontWeight.w800, c: p.ink)),
        ]),
      ),
    );
  }
}

/// Animated donut: share of equity.
class Donut extends StatelessWidget {
  final double pct;
  final String label;
  final Color color;
  const Donut({super.key, required this.pct, required this.label, required this.color});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    return Column(children: [
      SizedBox(
        width: 112,
        height: 112,
        child: TweenAnimationBuilder<double>(
          tween: Tween(begin: 0, end: pct / 100),
          duration: const Duration(milliseconds: 1400),
          curve: Curves.easeOutCubic,
          builder: (_, v, __) => Stack(alignment: Alignment.center, children: [
            SizedBox.expand(child: CircularProgressIndicator(value: v, strokeWidth: 13, color: color, backgroundColor: p.accent.withValues(alpha: .55))),
            Text('${(v * 100).round()}% / ${100 - (v * 100).round()}%', style: ts(13, w: FontWeight.w800, c: p.ink)),
          ]),
        ),
      ),
      const SizedBox(height: 8),
      SizedBox(width: 130, child: Text(label, textAlign: TextAlign.center, style: ts(12, c: p.muted))),
    ]);
  }
}

/// A horizontal progress bar that animates to its value.
class AnimatedBar extends StatelessWidget {
  final double fraction;
  final Color color;
  final double height;
  final double? marker;
  final Gradient? gradient;
  const AnimatedBar({super.key, required this.fraction, required this.color, this.height = 10, this.marker, this.gradient});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    return LayoutBuilder(builder: (_, box) {
      final w = box.maxWidth;
      return SizedBox(
        height: height + 6,
        child: Stack(alignment: Alignment.centerLeft, children: [
          Container(height: height, decoration: BoxDecoration(color: p.surface2, borderRadius: BorderRadius.circular(height))),
          TweenAnimationBuilder<double>(
            tween: Tween(begin: 0, end: fraction.clamp(0, 1)),
            duration: const Duration(milliseconds: 1300),
            curve: Curves.easeOutCubic,
            builder: (_, v, __) => Container(width: w * v, height: height,
                decoration: BoxDecoration(color: gradient == null ? color : null, gradient: gradient, borderRadius: BorderRadius.circular(height))),
          ),
          if (marker != null)
            Positioned(left: (w * marker!.clamp(0, 1)) - 1, child: Container(width: 2.5, height: height + 6, color: p.ink.withValues(alpha: .85))),
        ]),
      );
    });
  }
}

/// Small rounded label.
class Tag extends StatelessWidget {
  final String text;
  final Color color;
  final bool solid;
  const Tag(this.text, {super.key, required this.color, this.solid = false});
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
        decoration: BoxDecoration(color: solid ? color : color.withValues(alpha: .14), borderRadius: BorderRadius.circular(30)),
        child: Text(text, style: ts(11.5, w: FontWeight.w700, c: solid ? Colors.black : color, ls: .3)),
      );
}

/// Section heading.
class SectionTitle extends StatelessWidget {
  final String title;
  final String? sub;
  final Widget? trailing;
  const SectionTitle(this.title, {super.key, this.sub, this.trailing});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(2, 26, 2, 12),
      child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: ts(20, w: FontWeight.w700, c: p.ink, head: true)),
            if (sub != null) Padding(padding: const EdgeInsets.only(top: 3), child: Text(sub!, style: ts(12.5, c: p.muted))),
          ]),
        ),
        ?trailing,
      ]),
    );
  }
}

/// Gradient pill button for the main call to action.
class GradientButton extends StatelessWidget {
  final String label;
  final IconData? icon;
  final VoidCallback? onTap;
  final bool gold;
  final bool busy;
  const GradientButton(this.label, {super.key, this.icon, this.onTap, this.gold = false, this.busy = false});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    return Pressable(
      onTap: busy ? null : onTap,
      child: Container(
        height: 54,
        padding: const EdgeInsets.symmetric(horizontal: 22),
        decoration: BoxDecoration(
          gradient: gold ? p.goldGrad : p.brand,
          borderRadius: BorderRadius.circular(18),
          boxShadow: [BoxShadow(color: (gold ? p.accent : p.primary).withValues(alpha: .35), blurRadius: 24, offset: const Offset(0, 10))],
        ),
        child: Row(mainAxisSize: MainAxisSize.min, mainAxisAlignment: MainAxisAlignment.center, children: [
          if (busy)
            const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.4, color: Color(0xFF02141A)))
          else ...[
            Flexible(child: Text(label, overflow: TextOverflow.ellipsis, style: ts(15.5, w: FontWeight.w700, c: const Color(0xFF02141A)))),
            if (icon != null) ...[const SizedBox(width: 8), Icon(icon, size: 20, color: const Color(0xFF02141A))],
          ],
        ]),
      ),
    );
  }
}

void toast(BuildContext context, String msg) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(msg), duration: const Duration(milliseconds: 2600)));
}

/// Avatar with initials on a brand gradient.
class Avatar extends StatelessWidget {
  final String text;
  final double size;
  final Gradient? gradient;
  const Avatar(this.text, {super.key, this.size = 48, this.gradient});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(gradient: gradient ?? LinearGradient(colors: [p.primary, p.accent], begin: Alignment.topLeft, end: Alignment.bottomRight),
          borderRadius: BorderRadius.circular(size * .3)),
      child: Text(text, style: ts(size * .34, w: FontWeight.w800, c: const Color(0xFF02141A))),
    );
  }
}
