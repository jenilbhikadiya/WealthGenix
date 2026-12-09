import 'package:flutter/material.dart';
import '../../core/format.dart';
import '../../core/i18n.dart';
import '../../core/state.dart';
import '../theme.dart';
import '../widgets/common.dart';

/// For NJ: the funnel NJ measures, live counters and the partner lead inbox.
class ForNjScreen extends StatefulWidget {
  const ForNjScreen({super.key});
  @override
  State<ForNjScreen> createState() => _ForNjScreenState();
}

class _ForNjScreenState extends State<ForNjScreen> {
  Map<String, dynamic>? stats;
  List<Map<String, dynamic>> leads = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final s = AppScope.read(context);
    try {
      final r = await Future.wait([s.api.stats(), s.api.leads()]);
      if (!mounted) return;
      setState(() { stats = r[0]; leads = ((r[1]['leads'] as List?) ?? []).cast<Map<String, dynamic>>(); });
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final s = AppScope.of(context);
    final b = s.business;
    final xr = toD(b['xrays'], 10000), cr = toD(b['callRate'], .15), kr = toD(b['clientRate'], .2), avg = toD(b['avgAumMoved'], 800000);
    final calls = xr * cr, clients = calls * kr, aum = clients * avg;
    final rows = [
      ('X-Rays completed', group(xr.round()), '', 1.0, p.primary),
      ('Partner calls booked', group(calls.round()), tf('f.calls', {'n': (cr * 100).round()}), .78, p.primary2),
      ('New NJ clients', group(clients.round()), tf('f.clients', {'n': (kr * 100).round()}), .58, p.violet),
      ('AUM moved to NJ', rupees(aum), tf('f.per', {'v': fmt(avg)}), .42, p.accent),
    ];
    return RefreshIndicator(
      onRefresh: _load,
      child: CustomScrollView(slivers: [
        SliverSafeArea(bottom: false, sliver: SliverAppBar(title: Text(t('For NJ leadership')), floating: true)),
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 120),
          sliver: SliverList.list(children: [
            Text('${t('Built to convert.')} ${t('Openly.')}', style: ts(26, w: FontWeight.w800, c: p.ink, head: true)),
            const SizedBox(height: 6),
            Text(t('Every X-Ray is a qualified lead with a ready-made talking point for an NJ partner.'), style: ts(14, c: p.muted, h: 1.45)),
            SectionTitle(t('Live in this demo'), trailing: IconButton(onPressed: _load, icon: const Icon(Icons.refresh_rounded))),
            Row(children: [
              for (final (l, v, c, f) in [
                ('X-Rays run', toD(stats?['runs']), p.primary, (num x) => group(x.round())),
                ('partner calls booked', toD(stats?['leads']), p.ok, (num x) => group(x.round())),
                ('AUM opportunity found', toD(stats?['aum']), p.accent, (num x) => rupees(x)),
              ])
                Expanded(child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: Glass(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 14),
                    radius: 18,
                    child: Column(children: [
                      FittedBox(child: CountUp(value: v, style: ts(22, w: FontWeight.w800, c: c, head: true), format: f)),
                      const SizedBox(height: 4),
                      Text(t(l), textAlign: TextAlign.center, maxLines: 2, style: ts(11.5, c: p.muted)),
                    ]),
                  ),
                )),
            ]),
            SectionTitle(t('The funnel we measure')),
            Glass(
              child: Column(children: [
                for (var i = 0; i < rows.length; i++)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 7),
                    child: Row(children: [
                      Expanded(
                        flex: 3,
                        child: LayoutBuilder(builder: (_, box) => TweenAnimationBuilder<double>(
                          tween: Tween(begin: 0, end: rows[i].$4),
                          duration: Duration(milliseconds: 900 + i * 200),
                          curve: Curves.easeOutCubic,
                          builder: (_, v, __) => Container(
                            width: box.maxWidth * v,
                            height: 40,
                            alignment: Alignment.centerLeft,
                            padding: const EdgeInsets.symmetric(horizontal: 10),
                            decoration: BoxDecoration(color: rows[i].$5, borderRadius: BorderRadius.circular(12)),
                            child: Text(t(rows[i].$1), maxLines: 1, overflow: TextOverflow.clip, style: ts(12, w: FontWeight.w700, c: const Color(0xFF02141A))),
                          ),
                        )),
                      ),
                      const SizedBox(width: 10),
                      SizedBox(width: 92, child: Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                        Text(rows[i].$2, style: ts(16, w: FontWeight.w800, c: p.ink)),
                        if (rows[i].$3.isNotEmpty) Text(rows[i].$3, textAlign: TextAlign.end, style: ts(10.5, c: p.muted)),
                      ])),
                    ]),
                  ),
                const SizedBox(height: 6),
                Text(tf('f.note', {'x': group(xr.round()), 'c': (cr * 100).round(), 'k': (kr * 100).round(), 'v': fmt(avg)}), style: ts(11.5, c: p.muted, h: 1.4)),
              ]),
            ),
            SectionTitle(t('Partner lead inbox'), sub: t('What the NJ partner app receives')),
            if (leads.isEmpty)
              Glass(child: Text(t('No leads yet. Book a call from a report to see it here.'), style: ts(13.5, c: p.muted)))
            else
              for (final l in leads.take(8))
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Glass(
                    padding: const EdgeInsets.all(14),
                    child: Row(children: [
                      Avatar(initials('${l['investor']}'), size: 42),
                      const SizedBox(width: 12),
                      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${l['investor']}', style: ts(14.5, w: FontWeight.w700, c: p.ink)),
                        Text('${t(l['slot'] ?? '')} · ${l['partner'] ?? ''}', style: ts(12, c: p.muted)),
                        if (l['portfolio'] != null) Text('${rupees(toD(l['portfolio']))} · ${tf('pct.nj', {'n': jsNum(l['njShare'])})}', style: ts(12, c: p.muted)),
                      ])),
                      if (l['score'] != null) MiniRing(l['score'] as num, size: 42),
                    ]),
                  ),
                ),
            SectionTitle(t('Where we draw the line')),
            Glass(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                for (final (a, b) in [
                  ('Numbers come from rules, not AI.', 'The model only explains them, so it cannot inflate a finding.'),
                  ('No guaranteed returns.', 'Every comparison is labelled past performance.'),
                  ('Consent first.', 'Read-only, revocable, RBI-licensed Account Aggregator.'),
                ])
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 6),
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Icon(Icons.verified_rounded, size: 18, color: p.ok),
                      const SizedBox(width: 10),
                      Expanded(child: Text.rich(TextSpan(children: [
                        TextSpan(text: '${t(a)} ', style: ts(13.5, w: FontWeight.w700, c: p.ink)),
                        TextSpan(text: t(b), style: ts(13.5, c: p.muted)),
                      ]))),
                    ]),
                  ),
              ]),
            ),
          ]),
        ),
      ]),
    );
  }
}
