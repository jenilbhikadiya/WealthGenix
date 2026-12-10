import 'dart:async';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../theme.dart';

/// The WealthGenix robot, drawn in code (same design as the website's inline
/// SVG mascot in web/js/mascot.js, 64 x 64 units). No image assets.
enum RobotMood { idle, thinking, talking, error, happy }

class Robot extends StatefulWidget {
  final double size;
  final RobotMood mood;
  /// Gentle up-and-down float. Off for small inline avatars.
  final bool float;
  const Robot({super.key, this.size = 56, this.mood = RobotMood.idle, this.float = true});
  @override
  State<Robot> createState() => _RobotState();
}

class _RobotState extends State<Robot> with TickerProviderStateMixin {
  late final AnimationController _loop = AnimationController(vsync: this, duration: const Duration(milliseconds: 2400))..repeat();
  late final AnimationController _blink = AnimationController(vsync: this, duration: const Duration(milliseconds: 160));
  late final AnimationController _hop = AnimationController(vsync: this, duration: const Duration(milliseconds: 600));
  Timer? _blinkTimer;
  final _rnd = math.Random();

  @override
  void initState() {
    super.initState();
    _scheduleBlink();
    if (widget.mood == RobotMood.happy) _hop.forward(from: 0);
  }

  void _scheduleBlink() {
    _blinkTimer = Timer(Duration(milliseconds: 2800 + _rnd.nextInt(2200)), () async {
      if (!mounted) return;
      await _blink.forward(from: 0);
      if (!mounted) return;
      await _blink.reverse();
      _scheduleBlink();
    });
  }

  @override
  void didUpdateWidget(Robot old) {
    super.didUpdateWidget(old);
    if (old.mood != widget.mood && (widget.mood == RobotMood.happy || widget.mood == RobotMood.error)) _hop.forward(from: 0);
  }

  @override
  void dispose() {
    _blinkTimer?.cancel();
    _loop.dispose();
    _blink.dispose();
    _hop.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final reduce = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    return RepaintBoundary(
      child: AnimatedBuilder(
        animation: Listenable.merge([_loop, _blink, _hop]),
        builder: (_, __) => CustomPaint(
          size: Size.square(widget.size),
          painter: _RobotPainter(
            p: p,
            mood: widget.mood,
            t: reduce ? 0 : _loop.value,
            blink: _blink.value,
            hop: reduce ? 0 : _hop.value,
            float: widget.float && !reduce,
          ),
        ),
      ),
    );
  }
}

class _RobotPainter extends CustomPainter {
  final Palette p;
  final RobotMood mood;
  final double t, blink, hop;
  final bool float;
  _RobotPainter({required this.p, required this.mood, required this.t, required this.blink, required this.hop, required this.float});

  static const _face = Color(0xFF061325);
  static const _eye = Color(0xFFC9FFF7);
  static const _eyeGlow = Color(0xFF5EEAD4);

  @override
  void paint(Canvas canvas, Size size) {
    final s = size.width / 64;
    canvas.save();
    canvas.scale(s);
    final wave = math.sin(t * 2 * math.pi);
    final dy = (float ? wave * 1.6 : 0) - math.sin(hop * math.pi) * 5;
    canvas.translate(0, dy);

    final grad = Paint()..shader = LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [p.primary, p.primary2])
        .createShader(const Rect.fromLTWH(9, 12, 46, 47));
    final limb = Paint()..color = p.primary2;
    RRect rr(double x, double y, double w, double h, double r) => RRect.fromRectAndRadius(Rect.fromLTWH(x, y, w, h), Radius.circular(r));

    // arms (the right one waves when happy)
    canvas.drawRRect(rr(13, 47, 7, 10, 3.5), limb);
    canvas.save();
    canvas.translate(47.5, 48.5);
    canvas.rotate(mood == RobotMood.happy ? -math.sin(hop * math.pi) * .9 : wave * .06);
    canvas.drawRRect(rr(-3.5, -1.5, 7, 10, 3.5), limb);
    canvas.restore();
    // body and heart light
    canvas.drawRRect(rr(20, 45, 24, 14, 7), grad);
    canvas.drawCircle(const Offset(32, 52), 2.4, Paint()..color = _face.withValues(alpha: .5));

    // head (shakes on error)
    canvas.save();
    if (mood == RobotMood.error) canvas.translate(math.sin(hop * math.pi * 6) * 2, 0);
    // antenna
    final bulb = mood == RobotMood.error ? p.bad : p.accent;
    final pulseSpeed = mood == RobotMood.thinking ? 4.0 : 1.0;
    final pulse = .5 + .5 * math.sin(t * 2 * math.pi * pulseSpeed);
    canvas.drawLine(const Offset(32, 13), const Offset(32, 6), Paint()..color = p.primary..strokeWidth = 2.4..strokeCap = StrokeCap.round);
    canvas.drawCircle(const Offset(32, 5.5), 4 + 1.5 * pulse, Paint()..color = bulb.withValues(alpha: .18 + .2 * pulse));
    canvas.drawCircle(const Offset(32, 5.5), 3, Paint()..color = bulb);
    // ears and skull
    canvas.drawRRect(rr(5, 24, 6, 12, 3), limb);
    canvas.drawRRect(rr(53, 24, 6, 12, 3), limb);
    canvas.drawRRect(rr(9, 12, 46, 36, 15), grad);
    canvas.drawRRect(rr(15, 19, 34, 23, 10), Paint()..color = _face);

    // eyes
    for (final ex in const [25.0, 39.0]) {
      final c = Offset(ex, 29);
      switch (mood) {
        case RobotMood.thinking:
          final arc = Paint()..color = _eye..style = PaintingStyle.stroke..strokeWidth = 2..strokeCap = StrokeCap.round;
          final a0 = t * 2 * math.pi * 3;
          canvas.drawArc(Rect.fromCircle(center: c, radius: 3.6), a0, math.pi * 1.2, false, arc);
        case RobotMood.error:
          final x = Paint()..color = const Color(0xFFFDA4AF)..strokeWidth = 2.2..strokeCap = StrokeCap.round;
          canvas.drawLine(c + const Offset(-2.8, -2.8), c + const Offset(2.8, 2.8), x);
          canvas.drawLine(c + const Offset(2.8, -2.8), c + const Offset(-2.8, 2.8), x);
        case RobotMood.happy:
          final arc = Paint()..color = _eye..style = PaintingStyle.stroke..strokeWidth = 2.2..strokeCap = StrokeCap.round;
          canvas.drawPath(Path()..moveTo(c.dx - 3.2, c.dy + 1.5)..quadraticBezierTo(c.dx, c.dy - 2.9, c.dx + 3.2, c.dy + 1.5), arc);
        case RobotMood.idle || RobotMood.talking:
          final talk = mood == RobotMood.talking ? .85 + .15 * math.sin(t * 2 * math.pi * 5) : 1.0;
          canvas.drawOval(Rect.fromCenter(center: c, width: 12, height: 13), Paint()..color = _eyeGlow.withValues(alpha: .22));
          canvas.drawOval(Rect.fromCenter(center: c, width: 7.2 * talk, height: 8.6 * talk * (1 - .88 * blink)), Paint()..color = _eye);
      }
    }
    // cheeks and smile
    final cheek = Paint()..color = const Color(0xFFFB7185).withValues(alpha: .45);
    canvas.drawCircle(const Offset(19.5, 36), 2, cheek);
    canvas.drawCircle(const Offset(44.5, 36), 2, cheek);
    if (mood != RobotMood.error) {
      final smile = Paint()..color = _eye..style = PaintingStyle.stroke..strokeWidth = 1.8..strokeCap = StrokeCap.round;
      final open = mood == RobotMood.talking ? 1.2 + 1.2 * (.5 + .5 * math.sin(t * 2 * math.pi * 5)) : 0.0;
      canvas.drawPath(Path()..moveTo(28.5, 36.2)..quadraticBezierTo(32, 38.8 + open, 35.5, 36.2), smile);
    }
    canvas.restore();
    canvas.restore();
  }

  @override
  bool shouldRepaint(_RobotPainter o) => true;
}

/// The robot as the report's floating "Ask WealthGenix" button: a round
/// robot with a label pill that tucks away while you scroll, and one
/// "Need help? Ask me!" bubble a few seconds after the report opens.
class RobotFab extends StatefulWidget {
  final String label;
  final String hint;
  final bool compact;
  final VoidCallback onTap;
  const RobotFab({super.key, required this.label, required this.hint, required this.compact, required this.onTap});
  @override
  State<RobotFab> createState() => _RobotFabState();
}

class _RobotFabState extends State<RobotFab> {
  static bool _hintShown = false; // once per app session
  bool _hint = false;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    if (!_hintShown) {
      _timer = Timer(const Duration(seconds: 4), () {
        if (!mounted) return;
        _hintShown = true;
        setState(() => _hint = true);
        _timer = Timer(const Duration(seconds: 5), () { if (mounted) setState(() => _hint = false); });
      });
    }
  }

  @override
  void dispose() { _timer?.cancel(); super.dispose(); }

  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final showLabel = !widget.compact;
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.end, children: [
      AnimatedSwitcher(
        duration: const Duration(milliseconds: 260),
        transitionBuilder: (c, a) => FadeTransition(opacity: a, child: ScaleTransition(scale: a, alignment: Alignment.bottomRight, child: c)),
        child: _hint
            ? Padding(
                key: const ValueKey('hint'),
                padding: const EdgeInsets.only(bottom: 10, right: 6),
                child: Material(
                  color: p.cardHigh,
                  elevation: 2,
                  shadowColor: Colors.black26,
                  shape: const RoundedRectangleBorder(borderRadius: BorderRadius.only(
                      topLeft: Radius.circular(16), topRight: Radius.circular(16), bottomLeft: Radius.circular(16), bottomRight: Radius.circular(4))),
                  child: Padding(padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10), child: Text(widget.hint, style: ts(13.5, w: FontWeight.w600, c: p.ink))),
                ),
              )
            : const SizedBox.shrink(key: ValueKey('none')),
      ),
      Semantics(
        button: true,
        label: widget.label,
        child: Material(
          color: p.primaryContainer,
          elevation: 3,
          shadowColor: Colors.black38,
          shape: const StadiumBorder(),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: () { HapticFeedback.lightImpact(); setState(() => _hint = false); widget.onTap(); },
            child: AnimatedSize(
              duration: const Duration(milliseconds: 240),
              curve: Curves.easeOutCubic,
              alignment: Alignment.centerRight,
              child: Padding(
                padding: EdgeInsets.fromLTRB(6, 6, showLabel ? 20 : 6, 6),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  Container(
                    width: 48, height: 48,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: p.dark ? const Color(0xFF0B2B29) : Colors.white, shape: BoxShape.circle),
                    child: const Robot(size: 42),
                  ),
                  if (showLabel) ...[
                    const SizedBox(width: 10),
                    Text(widget.label, style: ts(15, w: FontWeight.w700, c: p.onPrimaryContainer)),
                  ],
                ]),
              ),
            ),
          ),
        ),
      ),
    ]);
  }
}
