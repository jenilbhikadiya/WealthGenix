import 'dart:math' as math;
import 'package:flutter/material.dart';
import '../../core/i18n.dart';
import '../../core/state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/robot.dart';
import 'report.dart';

/// Runs an X-Ray behind the scanning animation, then opens the report.
Future<void> runAndShow(BuildContext context, Future<Report> Function() job) async {
  final nav = Navigator.of(context);
  final state = AppScope.read(context);
  final ok = await nav.push<bool>(PageRouteBuilder(
    opaque: true,
    transitionDuration: const Duration(milliseconds: 400),
    pageBuilder: (_, __, ___) => ScanScreen(job: job),
    transitionsBuilder: (_, a, __, c) => FadeTransition(opacity: a, child: c),
  ));
  // The launching widget may be gone by now (Home swaps its hero card for the
  // new report card), so only the navigator and state captured above are used.
  if (ok == true && nav.mounted) {
    state.goTab(1);
    nav.popUntil((r) => r.isFirst);
  }
}

class ScanScreen extends StatefulWidget {
  final Future<Report> Function() job;
  const ScanScreen({super.key, required this.job});
  @override
  State<ScanScreen> createState() => _ScanScreenState();
}

class _ScanScreenState extends State<ScanScreen> with TickerProviderStateMixin {
  static const steps = ['Reading holdings', 'Checking costs vs category', 'Measuring fund overlap', 'Comparing returns with Nifty 50', 'Testing allocation and goal', 'Writing your AI report'];
  late final AnimationController _spin = AnimationController(vsync: this, duration: const Duration(seconds: 3))..repeat();
  int _step = 0;
  String? _error;

  @override
  void initState() {
    super.initState();
    _go();
  }

  Future<void> _go() async {
    setState(() { _error = null; _step = 0; });
    final fut = widget.job();
    try {
      for (var i = 0; i < steps.length; i++) {
        if (!mounted) return;
        setState(() => _step = i);
        if (i == steps.length - 1) await fut;
        await Future.delayed(const Duration(milliseconds: 520));
      }
      await fut;
      if (!mounted) return;
      setState(() => _step = steps.length);
      await Future.delayed(const Duration(milliseconds: 250));
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  @override
  void dispose() { _spin.dispose(); super.dispose(); }

  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    return Scaffold(
      body: AuroraBackground(
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(children: [
              const Spacer(),
              SizedBox(
                width: 190,
                height: 190,
                child: AnimatedBuilder(
                  animation: _spin,
                  builder: (_, __) => CustomPaint(painter: _ScanPainter(_spin.value, p), child: Center(
                    child: Robot(size: 76, mood: _error != null ? RobotMood.error : RobotMood.thinking),
                  )),
                ),
              ),
              const SizedBox(height: 28),
              Text(_error == null ? t('Scanning portfolio…') : t('Something went wrong'), style: ts(24, w: FontWeight.w700, c: p.ink, head: true)),
              const SizedBox(height: 20),
              if (_error != null) ...[
                Text(_error!, textAlign: TextAlign.center, style: ts(14, c: p.bad)),
                const SizedBox(height: 18),
                Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                  OutlinedButton(onPressed: () => Navigator.pop(context, false), child: Text(t('Back'))),
                  const SizedBox(width: 12),
                  FilledButton(onPressed: _go, child: Text(t('Try again'))),
                ]),
              ] else
                Glass(
                  padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 10),
                  child: Column(children: [
                    for (var i = 0; i < steps.length; i++)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 7),
                        child: Row(children: [
                          AnimatedSwitcher(
                            duration: const Duration(milliseconds: 250),
                            child: i < _step
                                ? Icon(Icons.check_circle_rounded, key: const ValueKey('d'), color: p.ok, size: 22)
                                : i == _step
                                    ? SizedBox(key: const ValueKey('r'), width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.4, color: p.primary))
                                    : Icon(Icons.circle_outlined, key: const ValueKey('w'), color: p.muted.withValues(alpha: .5), size: 22),
                          ),
                          const SizedBox(width: 12),
                          Expanded(child: AnimatedDefaultTextStyle(
                            duration: const Duration(milliseconds: 250),
                            style: ts(15, w: i == _step ? FontWeight.w700 : FontWeight.w500, c: i <= _step ? p.ink : p.muted),
                            child: Text(t(steps[i])),
                          )),
                        ]),
                      ),
                    const SizedBox(height: 6),
                    ClipRRect(borderRadius: BorderRadius.circular(8), child: AnimatedBar(fraction: _step / steps.length, color: p.primary, height: 6, gradient: p.brand)),
                  ]),
                ),
              const Spacer(flex: 2),
            ]),
          ),
        ),
      ),
    );
  }
}

class _ScanPainter extends CustomPainter {
  final double v;
  final Palette p;
  _ScanPainter(this.v, this.p);
  @override
  void paint(Canvas canvas, Size s) {
    final c = s.center(Offset.zero);
    for (var i = 0; i < 3; i++) {
      final phase = (v + i / 3) % 1;
      canvas.drawCircle(c, 40 + phase * 55, Paint()..style = PaintingStyle.stroke..strokeWidth = 2..color = p.primary.withValues(alpha: (1 - phase) * .55));
    }
    final rect = Rect.fromCircle(center: c, radius: 52);
    canvas.drawArc(rect, v * 2 * math.pi, math.pi * .6, false,
        Paint()..style = PaintingStyle.stroke..strokeWidth = 5..strokeCap = StrokeCap.round..shader = SweepGradient(colors: [p.primary.withValues(alpha: 0), p.primary2]).createShader(rect));
    canvas.drawCircle(c, 44, Paint()..color = p.primary.withValues(alpha: .10));
  }
  @override
  bool shouldRepaint(_ScanPainter o) => true;
}

/// Opens a report directly (used when the report tab is not visible).
void openReport(BuildContext context) => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ReportScreen()));
