import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/flavor.dart';
import '../../core/format.dart';
import '../../core/i18n.dart';
import '../../core/state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/robot.dart';
import 'chat.dart';
import 'lead.dart';

/// The "My X-Ray" tab: the latest report, or a prompt to run one.
class ReportTab extends StatelessWidget {
  const ReportTab({super.key});
  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    if (s.report == null) {
      final p = Palette.of(context);
      return SafeArea(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(32),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              const Robot(size: 96),
              const SizedBox(height: 20),
              Text(t('No X-Ray yet'), style: ts(22, w: FontWeight.w700, c: p.ink, head: true)),
              const SizedBox(height: 8),
              Text(t('Run a free X-Ray or tap a sample investor on the Home tab.'), textAlign: TextAlign.center, style: ts(14, c: p.muted)),
              const SizedBox(height: 20),
              GradientButton(t('Run free X-Ray'), icon: Icons.arrow_forward_rounded, onTap: () => s.goTab(0)),
            ]),
          ),
        ),
      );
    }
    return ReportView(key: ValueKey(s.report.hashCode ^ s.lang.hashCode), report: s.report!);
  }
}

/// Full-screen report route (pushed from other screens).
class ReportScreen extends StatelessWidget {
  const ReportScreen({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(body: AuroraBackground(child: ReportView(report: AppScope.of(context).report!, standalone: true)));
}

const _checkIcons = {
  'cost': Icons.currency_rupee_rounded, 'overlap': Icons.join_inner_rounded, 'performance': Icons.trending_up_rounded,
  'allocation': Icons.pie_chart_rounded, 'goal': Icons.flag_rounded, 'fixedIncome': Icons.savings_rounded,
  'concentration': Icons.candlestick_chart_rounded, 'tax': Icons.receipt_long_rounded,
};
const _sevLabel = {'high': 'High impact', 'medium': 'Worth fixing', 'low': 'Minor', 'good': 'Healthy'};
const kindLabel = {'mf': 'Mutual fund', 'stock': 'Stock', 'ipo': 'IPO', 'bond': 'Bond', 'fd': 'FD', 'gold': 'Gold'};

String appLink(Map<String, dynamic>? links) {
  final l = links ?? {};
  if (kIsWeb) return (l['web'] ?? 'https://www.njwealth.in/') as String;
  return ((defaultTargetPlatform == TargetPlatform.iOS ? l['ios'] : l['android']) ?? l['web'] ?? 'https://www.njwealth.in/') as String;
}

Future<void> openUrl(String url) => launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);

class ReportView extends StatefulWidget {
  final Report report;
  final bool standalone;
  const ReportView({super.key, required this.report, this.standalone = false});
  @override
  State<ReportView> createState() => _ReportViewState();
}

class _ReportViewState extends State<ReportView> {
  final _compact = ValueNotifier(false);
  final _section = ValueNotifier(0);
  final _scroll = ScrollController();
  final _keys = List.generate(5, (_) => GlobalKey());
  bool _jumping = false;

  static const _sections = ['Overview', 'Findings', 'Holdings', 'Plan', 'Partner'];

  @override
  void dispose() { _compact.dispose(); _section.dispose(); _scroll.dispose(); super.dispose(); }

  /// Highlights the chip of the section under the pinned bars.
  void _spy() {
    if (_jumping) return;
    final top = MediaQuery.paddingOf(context).top + kToolbarHeight + 64;
    // Anchors that scrolled far away are no longer built, so work from the
    // ones that are: the last one above the line wins; if none is above it,
    // we are in the section before the first visible anchor.
    int? above, firstBelow;
    for (var i = 0; i < _keys.length; i++) {
      final box = _keys[i].currentContext?.findRenderObject() as RenderBox?;
      if (box == null || !box.attached) continue;
      if (box.localToGlobal(Offset.zero).dy <= top + 8) {
        above = i;
      } else {
        firstBelow ??= i;
      }
    }
    var cur = above ?? (firstBelow != null ? (firstBelow - 1).clamp(0, _keys.length - 1) : _section.value);
    if (_scroll.hasClients && _scroll.position.extentAfter < 40) cur = _keys.length - 1;
    _section.value = cur;
  }

  Future<void> _jump(int i) async {
    final line = MediaQuery.paddingOf(context).top + kToolbarHeight + 56;
    _section.value = i;
    _jumping = true;
    // Sections far from the screen are not built yet (the list is lazy), so
    // step towards the target a screen at a time until its anchor exists.
    for (var n = 0; n < 30 && _keys[i].currentContext == null && _scroll.hasClients; n++) {
      final pos = _scroll.position;
      int? firstBuilt;
      for (var k = 0; k < _keys.length; k++) { if (_keys[k].currentContext != null) { firstBuilt = k; break; } }
      final down = firstBuilt == null || i > firstBuilt;
      final to = (pos.pixels + (down ? 1 : -1) * pos.viewportDimension * .9).clamp(pos.minScrollExtent, pos.maxScrollExtent);
      if (to == pos.pixels) break;
      _scroll.jumpTo(to);
      await WidgetsBinding.instance.endOfFrame;
    }
    final c = _keys[i].currentContext;
    final box = c != null && c.mounted ? c.findRenderObject() as RenderBox? : null;
    if (box != null && box.attached && _scroll.hasClients) {
      // Land the section heading just under the pinned app bar and chip row.
      final pos = _scroll.position;
      final to = (pos.pixels + box.localToGlobal(Offset.zero).dy - line + (i == 0 ? -8 : 4)).clamp(pos.minScrollExtent, pos.maxScrollExtent);
      await _scroll.animateTo(to, duration: const Duration(milliseconds: 450), curve: Curves.easeInOutCubic);
    }
    _jumping = false;
  }

  @override
  Widget build(BuildContext context) {
    final report = widget.report;
    final s = AppScope.of(context);
    final p = Palette.of(context);
    final a = report.analysis, ai = report.ai;
    final checks = (a['checks'] as List).cast<Map<String, dynamic>>();
    final canPop = widget.standalone;
    Widget anchor(int i) => SizedBox(key: _keys[i], height: 0);
    return Stack(children: [
      NotificationListener<ScrollUpdateNotification>(
        onNotification: (n) {
          if (n.depth == 0) {
            if ((n.scrollDelta ?? 0).abs() > 2) _compact.value = n.scrollDelta! > 0 && n.metrics.pixels > 80;
            _spy();
          }
          return false;
        },
        child: CustomScrollView(controller: _scroll, slivers: [
        SliverAppBar(
          pinned: true,
          automaticallyImplyLeading: canPop,
          title: Text(t(a['family'] != null ? 'Family X-Ray report' : 'X-Ray report')),
          actions: [
            if (isNj) IconButton(tooltip: t('Business lens'), onPressed: () => s.setLens(!s.lens),
                isSelected: s.lens,
                icon: const Icon(Icons.visibility_off_outlined), selectedIcon: Icon(Icons.visibility_rounded, color: p.accent)),
            IconButton(tooltip: t('New X-Ray'), onPressed: () { s.goTab(0); if (canPop) Navigator.pop(context); }, icon: const Icon(Icons.add_rounded)),
          ],
        ),
        SliverPersistentHeader(pinned: true, delegate: _ChipBar(
          labels: [for (final l in _sections) t(l)],
          selected: _section,
          onTap: _jump,
          bg: p.bg,
          line: p.line,
        )),
        SliverPadding(
          padding: EdgeInsets.fromLTRB(16, 8, 16, bottomGap(context, fab: true)),
          sliver: SliverList.list(children: [
            anchor(0),
            Reveal(dy: 12, child: _ScoreCard(report: report)),
            const SizedBox(height: 12),
            Reveal(delayMs: 120, dy: 12, child: _AiSummary(report: report)),
            const SizedBox(height: 12),
            Reveal(delayMs: 220, dy: 12, child: _NjBanner(report: report)),
            if (isNj && s.lens) Padding(padding: const EdgeInsets.only(top: 12), child: Reveal(delayMs: 260, child: _BusinessLens(report: report))),
            anchor(1),
            SectionTitle(t('Findings'), sub: t('Tap a finding for the AI explanation')),
            GroupCard(inset: 16, children: [
              for (var i = 0; i < checks.length; i++) _Finding(check: checks[i], ai: ai, initiallyOpen: i == 0),
            ]),
            anchor(2),
            if ((a['mix'] as List).length > 1) ...[SectionTitle(t('Your portfolio mix')), _Mix(a: a)],
            if (a['family'] != null) ...[SectionTitle(t('Family view'), sub: t('one household score, member by member')), _Family(a: a)],
            SectionTitle(t('Your holdings vs benchmark'), sub: t('% a year: 3-year for funds, since purchase for stocks and IPOs')),
            _Perf(report: report),
            SectionTitle(t('Allocation'), sub: t('yours vs suggested for your goal')),
            _Alloc(report: report),
            SectionTitle(t('Goal progress')),
            _Goal(report: report),
            anchor(3),
            SectionTitle(t('Your top 3 actions')),
            _Actions(ai: ai),
            SectionTitle(t('What-if simulator'), sub: t('move the sliders: the score and goal update live')),
            _WhatIf(report: report),
            _Switches(report: report),
            anchor(4),
            SectionTitle(t(a['status'] == 'nj_client' ? 'Your NJ partner' : 'Recommended NJ partner')),
            _Partner(report: report),
            SectionTitle(t('Data and sources')),
            _Sources(report: report),
          ]),
        ),
      ])),
      Positioned(
        right: 16,
        bottom: 16 + (canPop ? MediaQuery.paddingOf(context).bottom : 0),
        child: ValueListenableBuilder<bool>(
          valueListenable: _compact,
          builder: (context, compact, _) => RobotFab(
            label: t('Ask WealthGenix'),
            hint: t('Need help? Ask me!'),
            compact: compact,
            onTap: () => showChat(context, report),
          ),
        ),
      ),
    ]);
  }
}

/// Pinned row of section chips under the app bar; follows the scroll.
class _ChipBar extends SliverPersistentHeaderDelegate {
  final List<String> labels;
  final ValueNotifier<int> selected;
  final ValueChanged<int> onTap;
  final Color bg, line;
  _ChipBar({required this.labels, required this.selected, required this.onTap, required this.bg, required this.line});
  @override
  double get minExtent => 56;
  @override
  double get maxExtent => 56;
  @override
  Widget build(BuildContext context, double shrinkOffset, bool overlapsContent) => Container(
        decoration: BoxDecoration(color: bg, border: Border(bottom: BorderSide(color: overlapsContent || shrinkOffset > 0 ? line : Colors.transparent))),
        child: ValueListenableBuilder<int>(
          valueListenable: selected,
          builder: (context, sel, _) => ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
            itemCount: labels.length,
            separatorBuilder: (_, __) => const SizedBox(width: 8),
            itemBuilder: (_, i) => ChoiceChip(
              label: Text(labels[i]),
              selected: sel == i,
              showCheckmark: false,
              onSelected: (_) => onTap(i),
            ),
          ),
        ),
      );
  @override
  bool shouldRebuild(_ChipBar o) => o.labels.join() != labels.join() || o.bg != bg;
}

/// Who the X-Ray is for, the gauge and the four headline numbers, in one card.
class _ScoreCard extends StatelessWidget {
  final Report report;
  const _ScoreCard({required this.report});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final a = report.analysis, inv = a['investor'] as Map;
    final status = a['status'];
    final color = status == 'nj_client' ? p.ok : status == 'mixed' ? p.primary2 : p.accent;
    final d = (a['data'] as Map?) ?? {};
    final tot = a['totals'] as Map;
    final gain = tot['gain'] as num;
    final kpis = [
      ('Portfolio value', rupees(tot['value']), p.ink),
      ('Total gain', '${gain >= 0 ? '+' : '-'}${rupees(gain.abs())}', gain >= 0 ? p.ok : p.bad),
      (a['family'] != null ? 'Members' : 'Holdings', a['family'] != null ? '${(a['family'] as List).length}' : jsNum(tot['funds']), p.ink),
      ('With NJ', '${jsNum(a['njShare'])}%', (a['njShare'] as num) >= 50 ? p.ok : p.ink),
    ];
    Widget kpi(int i) => Expanded(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(t(kpis[i].$1), maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(12.5, c: p.muted)),
              const SizedBox(height: 4),
              FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(kpis[i].$2, style: ts(19, w: FontWeight.w700, c: kpis[i].$3))),
            ]),
          ),
        );
    return Glass(
      padding: EdgeInsets.zero,
      child: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
          child: Row(children: [
            Avatar((report.input['avatar'] ?? initials('${inv['name']}')).toString(), size: 44),
            const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${inv['name']}${inv['age'] != null ? ', ${inv['age']}' : ''}', maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(17, w: FontWeight.w700, c: p.ink)),
              const SizedBox(height: 4),
              Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                Tag(status == 'nj_client' ? t('NJ client') : status == 'mixed' ? tf('pct.withnj', {'n': jsNum(a['njShare'])}) : t('Not an NJ client'), color: color),
                Tag(d['mode'] == 'live' ? tf('live.data', {'d': d['asOf']}) : t('Illustrative data'), color: d['mode'] == 'live' ? p.ok : p.muted),
              ]),
            ])),
          ]),
        ),
        const SizedBox(height: 8),
        ScoreGauge(score: a['score'] as num, grade: t(a['grade'] as String), size: 188, showGrade: false),
        Transform.translate(
          offset: const Offset(0, -18),
          child: Column(children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
              decoration: BoxDecoration(color: p.scoreColor(a['score'] as num).withValues(alpha: .15), borderRadius: BorderRadius.circular(8)),
              child: Text(t(a['grade'] as String), style: ts(13.5, w: FontWeight.w700, c: p.scoreColor(a['score'] as num))),
            ),
            const SizedBox(height: 6),
            Text(t('Wealth Health Score'), style: ts(13, w: FontWeight.w600, c: p.muted)),
          ]),
        ),
        const Divider(height: 1),
        IntrinsicHeight(child: Row(children: [kpi(0), VerticalDivider(width: 1, color: p.line), kpi(1)])),
        const Divider(height: 1),
        IntrinsicHeight(child: Row(children: [kpi(2), VerticalDivider(width: 1, color: p.line), kpi(3)])),
      ]),
    );
  }
}

/// The AI's headline and summary, signed by the robot.
class _AiSummary extends StatelessWidget {
  final Report report;
  const _AiSummary({required this.report});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final s = AppScope.of(context);
    final ai = report.ai;
    return Glass(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Container(
            width: 36, height: 36, alignment: Alignment.center,
            decoration: BoxDecoration(color: p.primaryContainer, shape: BoxShape.circle),
            child: const Robot(size: 30, float: false),
          ),
          const SizedBox(width: 10),
          Expanded(child: Text(t('AI summary'), style: ts(14, w: FontWeight.w700, c: p.primary))),
        ]),
        const SizedBox(height: 12),
        TypeText(ai['headline'] ?? '', style: ts(18, w: FontWeight.w700, c: p.ink, h: 1.35)),
        const SizedBox(height: 8),
        Reveal(delayMs: 1000, dy: 6, child: Text(ai['summary'] ?? '', style: ts(14.5, c: p.muted, h: 1.5))),
        if (ai['data_note'] != null) Padding(
          padding: const EdgeInsets.only(top: 10),
          child: Text(ai['data_note'], style: ts(12, c: p.muted.withValues(alpha: .85))),
        ),
        if (isNj) Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Text(ai['source'] == 'live' ? tf('explained.by', {'m': ai['model'] ?? s.aiModel}) : t('Explained by WealthGenix AI (demo mode)'),
              style: ts(11.5, c: p.muted)),
        ),
      ]),
    );
  }
}

class _NjBanner extends StatelessWidget {
  final Report report;
  const _NjBanner({required this.report});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final s = AppScope.of(context);
    final status = report.analysis['status'];
    final nj = status == 'nj_client';
    return Glass(
      tint: Color.alphaBlend((nj ? p.ok : p.accent).withValues(alpha: p.dark ? .10 : .07), p.card),
      border: (nj ? p.ok : p.accent).withValues(alpha: .3),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          IconBox(nj ? Icons.emoji_events_outlined : Icons.lightbulb_outline_rounded, color: nj ? p.ok : p.accent),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(t(nj ? 'Great choice. Your money is with NJ.' : status == 'mixed' ? 'Your NJ fund is working. The rest can do better.' : 'There is a better way to grow this money.'),
                style: ts(15.5, w: FontWeight.w700, c: p.ink, head: true)),
            const SizedBox(height: 6),
            Text(report.ai['nj_message'] ?? '', style: ts(13.5, c: p.muted, h: 1.45)),
          ])),
        ]),
        const SizedBox(height: 12),
        SizedBox(
          width: double.infinity,
          child: nj
              ? OutlinedButton(onPressed: () => showLead(context, report), child: Text(t('Book a review')))
              : GradientButton(t('Get NJ E-Wealth app'), gold: true, icon: Icons.open_in_new_rounded, onTap: () => openUrl(appLink(s.boot?['appLinks']))),
        ),
      ]),
    );
  }
}

class _BusinessLens extends StatelessWidget {
  final Report report;
  const _BusinessLens({required this.report});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final a = report.analysis;
    final status = a['status'];
    final opp = (a['totals']['value'] as num) * (1 - (a['njShare'] as num) / 100);
    final type = status == 'nj_client' ? ('Retain & grow', p.ok) : status == 'mixed' ? ('Consolidate', p.primary2) : ('Acquire', p.accent);
    final actions = (report.ai['actions'] as List?) ?? [];
    final cells = [
      ('Lead type', t(type.$1), type.$2),
      ('AUM opportunity', status == 'nj_client' ? t('SIP step-up') : rupees(opp), p.ink),
      ('NJ switch ideas', '${(a['njSuggestions'] as List).length}', p.ink),
      ('Routed to', report.partner['name'] as String, p.ink),
    ];
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: p.accent.withValues(alpha: .5), width: 1.2),
        color: p.accent.withValues(alpha: .06),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Icon(Icons.business_center_rounded, size: 16, color: p.accent),
          const SizedBox(width: 6),
          Text(t('NJ BUSINESS VIEW'), style: ts(12, w: FontWeight.w800, c: p.accent, ls: 1.2)),
        ]),
        const SizedBox(height: 4),
        Text(t('What this X-Ray means for NJ. Hidden from investors in production.'), style: ts(11.5, c: p.muted)),
        const SizedBox(height: 12),
        Wrap(spacing: 18, runSpacing: 12, children: [
          for (final (l, v, c) in cells)
            SizedBox(width: 140, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(t(l), style: ts(11.5, c: p.muted)),
              Text(v, style: ts(15, w: FontWeight.w800, c: c)),
            ])),
        ]),
        if (actions.isNotEmpty) ...[
          const SizedBox(height: 10),
          Text(t('Opening line'), style: ts(11.5, c: p.muted)),
          Text(actions.first['title'] ?? '', style: ts(13.5, w: FontWeight.w700, c: p.ink)),
        ],
      ]),
    );
  }
}

class _Finding extends StatefulWidget {
  final Map<String, dynamic> check;
  final Map<String, dynamic> ai;
  final bool initiallyOpen;
  const _Finding({required this.check, required this.ai, this.initiallyOpen = false});
  @override
  State<_Finding> createState() => _FindingState();
}

class _FindingState extends State<_Finding> {
  late bool open = widget.initiallyOpen;
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final c = widget.check;
    final key = c['key'] as String;
    final sev = c['severity'] as String;
    final color = p.sevColor(sev);
    final metric = c['metric'] as num;
    final mText = key == 'cost' || key == 'tax' ? rupees(metric) : key == 'performance' ? jsNum(metric)
        : key == 'fixedIncome' ? '${metric > 0 ? '+' : ''}${jsNum(metric)}%' : '${jsNum(metric)}%';
    final fact = (widget.ai['facts'] as Map?)?[key] ?? c['fact'];
    final insight = (widget.ai['insights'] as Map?)?[key];
    return InkWell(
      onTap: () => setState(() => open = !open),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 14, 12, 14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            IconBox(_checkIcons[key] ?? Icons.check, color: color, size: 40),
            const SizedBox(width: 14),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(t(c['title'] as String), style: ts(15.5, w: FontWeight.w600, c: p.ink)),
              const SizedBox(height: 2),
              Text.rich(TextSpan(children: [
                TextSpan(text: mText, style: ts(14, w: FontWeight.w700, c: color)),
                TextSpan(text: '  ${t(c['metricLabel'] as String)}', style: ts(12.5, c: p.muted)),
              ]), maxLines: 2, overflow: TextOverflow.ellipsis),
            ])),
            const SizedBox(width: 8),
            Tag(t(_sevLabel[sev]!), color: color),
            AnimatedRotation(turns: open ? .5 : 0, duration: const Duration(milliseconds: 250), child: Icon(Icons.expand_more_rounded, color: p.muted)),
          ]),
          AnimatedSize(
            duration: const Duration(milliseconds: 260),
            curve: Curves.easeOutCubic,
            alignment: Alignment.topCenter,
            child: !open
                ? const SizedBox(width: double.infinity)
                : Padding(
                    padding: const EdgeInsets.only(left: 54, top: 10, right: 4),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('$fact', style: ts(14, c: p.ink, h: 1.45)),
                      if (insight != null) Container(
                        width: double.infinity,
                        margin: const EdgeInsets.only(top: 10),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(color: p.primaryContainer.withValues(alpha: p.dark ? .6 : 1), borderRadius: BorderRadius.circular(14)),
                        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Icon(Icons.auto_awesome_rounded, size: 16, color: p.onPrimaryContainer),
                          const SizedBox(width: 8),
                          Expanded(child: Text('$insight', style: ts(13.5, c: p.onPrimaryContainer, h: 1.45))),
                        ]),
                      ),
                    ]),
                  ),
          ),
        ]),
      ),
    );
  }
}

class _Mix extends StatelessWidget {
  final Map<String, dynamic> a;
  const _Mix({required this.a});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final colors = {'mf': p.primary, 'stock': p.primary2, 'ipo': p.violet, 'bond': p.accent, 'fd': p.rose, 'gold': p.gold};
    final mix = (a['mix'] as List).cast<Map<String, dynamic>>();
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(10),
          child: TweenAnimationBuilder<double>(
            tween: Tween(begin: 0, end: 1), duration: const Duration(milliseconds: 1200), curve: Curves.easeOutCubic,
            builder: (_, v, __) => Row(children: [
              for (final m in mix) Expanded(flex: ((m['share'] as num) * 10 * v).round().clamp(1, 1000), child: Container(height: 16, color: colors[m['kind']])),
            ]),
          ),
        ),
        const SizedBox(height: 14),
        for (final m in mix)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 5),
            child: Row(children: [
              Container(width: 10, height: 10, decoration: BoxDecoration(color: colors[m['kind']], borderRadius: BorderRadius.circular(3))),
              const SizedBox(width: 8),
              Expanded(child: Text(t(m['label'] as String), style: ts(13.5, w: FontWeight.w600, c: p.ink))),
              if ((m['njValue'] as num) > 0) Padding(padding: const EdgeInsets.only(right: 8), child: Tag('${((m['njValue'] as num) / (m['value'] as num) * 100).round()}% NJ', color: p.ok)),
              Text('${jsNum(m['share'])}% · ${rupees(m['value'])}', style: ts(13, c: p.muted)),
            ]),
          ),
      ]),
    );
  }
}

class _Family extends StatelessWidget {
  final Map<String, dynamic> a;
  const _Family({required this.a});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final fam = (a['family'] as List).cast<Map<String, dynamic>>();
    final total = a['totals']['value'] as num;
    Widget row(String av, String name, String sub, String sub2, num score, {bool home = false}) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Row(children: [
            Avatar(av, size: 42, gradient: home ? p.brand : null),
            const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(name, style: ts(14.5, w: FontWeight.w700, c: p.ink)),
              Text(sub, style: ts(12, c: p.muted)),
              Text(sub2, style: ts(12, c: p.muted)),
            ])),
            MiniRing(score),
          ]),
        );
    return Glass(
      child: Column(children: [
        for (final m in fam)
          row(m['avatar'] as String, m['name'] as String,
              '${t(m['relation'] as String)} · ${rupees(m['value'])} · ${tf('pct.ofhome', {'n': ((m['value'] as num) / total * 100).round()})}',
              m['status'] == 'nj_client' ? t('NJ client') : (m['njShare'] as num) > 0 ? tf('pct.withnj', {'n': jsNum(m['njShare'])}) : t('Not with NJ'),
              m['score'] as num),
        const Divider(),
        row('👪', t('Household'), tf('fam.total', {'n': fam.length, 'v': fmt(total)}), tf('pct.withnj', {'n': jsNum(a['njShare'])}), a['score'] as num, home: true),
      ]),
    );
  }
}

class _Perf extends StatelessWidget {
  final Report report;
  const _Perf({required this.report});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final perf = (report.data('performance')['funds'] as List).cast<Map<String, dynamic>>();
    if (perf.isEmpty) return const SizedBox.shrink();
    var max = 1.0;
    for (final f in perf) { max = [max, toD(f['cagr3']), toD(f['benchmarkCagr3'])].reduce((a, b) => a > b ? a : b); }
    max *= 1.1;
    final bm = (report.analysis['benchmarks'] as Map)['equity'] as Map;
    return Glass(
      child: Column(children: [
        for (final f in perf) ...[
          Row(children: [
            Expanded(child: Text(f['fund'] as String, maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(13.5, w: FontWeight.w600, c: p.ink))),
            if (f['nj'] == true) Padding(padding: const EdgeInsets.only(left: 6), child: Tag('NJ', color: p.ok)),
            const SizedBox(width: 8),
            Text('${jsNum(f['cagr3'])}%', style: ts(14, w: FontWeight.w800, c: _vc(p, f['verdict']))),
          ]),
          const SizedBox(height: 6),
          AnimatedBar(fraction: toD(f['cagr3']).clamp(0, 1000) / max, color: _vc(p, f['verdict']), marker: toD(f['benchmarkCagr3']) / max),
          const SizedBox(height: 12),
        ],
        Wrap(spacing: 14, runSpacing: 6, children: [
          for (final (l, c) in [('Beating', p.ok), ('In line', p.warn), ('Trailing', p.bad)])
            Row(mainAxisSize: MainAxisSize.min, children: [Container(width: 10, height: 10, decoration: BoxDecoration(color: c, borderRadius: BorderRadius.circular(3))), const SizedBox(width: 5), Text(t(l), style: ts(12, c: p.muted))]),
          Row(mainAxisSize: MainAxisSize.min, children: [Container(width: 2.5, height: 12, color: p.ink), const SizedBox(width: 5),
            Text(tf('bm.legend', {'n': bm['name'], 'v': jsNum(bm['cagr3'])}), style: ts(12, c: p.muted))]),
        ]),
      ]),
    );
  }
  Color _vc(Palette p, Object? v) => v == 'trailing' ? p.bad : v == 'in_line' ? p.warn : p.ok;
}

class _Alloc extends StatelessWidget {
  final Report report;
  const _Alloc({required this.report});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final al = report.data('allocation');
    final years = (report.analysis['investor']['goal'] as Map)['years'];
    return Glass(
      child: Column(children: [
        Row(mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: [
          Donut(pct: toD(al['equity']), label: t('Yours (equity / debt)'), color: al['verdict'] == 'ok' ? p.primary : p.bad),
          Donut(pct: toD(al['recommendedEquity']), label: tf('alloc.suggested', {'n': jsNum(years)}), color: p.primary),
        ]),
        const SizedBox(height: 10),
        Text((report.ai['insights'] as Map?)?['allocation'] ?? '', style: ts(13, c: p.muted, h: 1.45)),
      ]),
    );
  }
}

class _Goal extends StatelessWidget {
  final Report report;
  const _Goal({required this.report});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final g = report.data('goal');
    final goal = g['goal'] as Map;
    final prog = toD(g['progress']);
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Icon(Icons.flag_rounded, color: p.ok),
          const SizedBox(width: 8),
          Expanded(child: Text(t(goal['name'] as String), style: ts(15.5, w: FontWeight.w700, c: p.ink))),
          CountUp(value: prog, style: ts(24, w: FontWeight.w800, c: prog >= 100 ? p.ok : p.warn, head: true), format: (v) => '${v.round()}%'),
        ]),
        const SizedBox(height: 10),
        AnimatedBar(fraction: prog / 100, color: p.ok, height: 14, gradient: LinearGradient(colors: [p.bad, p.warn, p.ok])),
        const SizedBox(height: 8),
        Text(tf('goal.label', {'p': fmt(g['projected'] as num), 'g': fmt(goal['amount'] as num)}), style: ts(13, c: p.muted)),
      ]),
    );
  }
}

class _Actions extends StatelessWidget {
  final Map<String, dynamic> ai;
  const _Actions({required this.ai});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final actions = ((ai['actions'] as List?) ?? []).take(3).toList();
    return GroupCard(inset: 64, children: [
      for (var i = 0; i < actions.length; i++)
        Padding(
          padding: const EdgeInsets.all(16),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Container(width: 32, height: 32, alignment: Alignment.center, decoration: BoxDecoration(color: p.primaryContainer, shape: BoxShape.circle),
                child: Text('${i + 1}', style: ts(14, w: FontWeight.w700, c: p.onPrimaryContainer))),
            const SizedBox(width: 16),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(actions[i]['title'] ?? '', style: ts(15, w: FontWeight.w600, c: p.ink, h: 1.35)),
              const SizedBox(height: 4),
              Text(actions[i]['why'] ?? '', style: ts(13, c: p.muted, h: 1.4)),
            ])),
          ]),
        ),
    ]);
  }
}

/// Sliders re-run the rules engine on the backend (no AI call), like the web's simulator.
class _WhatIf extends StatefulWidget {
  final Report report;
  const _WhatIf({required this.report});
  @override
  State<_WhatIf> createState() => _WhatIfState();
}

class _WhatIfState extends State<_WhatIf> {
  late double sip, years;
  bool sw = false;
  Map<String, dynamic>? result;
  Timer? _debounce;
  int _seq = 0;

  Map<String, dynamic> get base => widget.report.analysis;
  @override
  void initState() {
    super.initState();
    sip = toD(widget.report.input['sip']);
    years = toD((widget.report.input['goal'] as Map)['years']);
  }
  @override
  void dispose() { _debounce?.cancel(); super.dispose(); }

  double get sipMax => [100000.0, ((toD(widget.report.input['sip']) * 3 / 5000).ceil() * 5000).toDouble()].reduce((a, b) => a > b ? a : b);

  void _changed() {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 220), _simulate);
  }

  Future<void> _simulate() async {
    final s = AppScope.read(context);
    final inp = Map<String, dynamic>.from(widget.report.input);
    inp['sip'] = sip;
    inp['goal'] = {...(inp['goal'] as Map), 'years': years};
    if (sw) {
      final map = {for (final x in (base['njSuggestions'] as List).where((x) => x['with'] != null)) x['replace']: x['with']};
      final merged = <Map<String, dynamic>>[];
      for (final h0 in (inp['holdings'] as List)) {
        final h = Map<String, dynamic>.from(h0 as Map);
        final kind = h['kind'] ?? 'mf';
        final nm = kind == 'mf' ? (s.fund(h['fund'])?['name'] ?? (widget.report.funds.firstWhere((f) => f['id'] == h['fund'], orElse: () => {})['name'])) : h['name'];
        final w = map[nm];
        final x = w != null ? <String, dynamic>{'fund': w, 'invested': h['invested'], 'value': h['value'], 'years': h['years'], if (h['owner'] != null) 'owner': h['owner']} : h;
        final same = (x['kind'] ?? 'mf') == 'mf' ? merged.where((m) => (m['kind'] ?? 'mf') == 'mf' && m['fund'] == x['fund']).firstOrNull : null;
        if (same != null) {
          same['invested'] = toD(same['invested']) + toD(x['invested']);
          same['value'] = toD(same['value']) + toD(x['value']);
          same['years'] = [toD(same['years']), toD(x['years'])].reduce((a, b) => a > b ? a : b);
        } else {
          merged.add(x);
        }
      }
      inp['holdings'] = merged;
    }
    final seq = ++_seq;
    try {
      final r = await s.api.xray(input: inp, lang: s.lang, demo: s.demo, explain: false, funds: widget.report.funds);
      if (mounted && seq == _seq) setState(() => result = (r['analysis'] as Map).cast<String, dynamic>());
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final x = result ?? base;
    Map g(Map a) => ((a['checks'] as List).firstWhere((c) => c['key'] == 'goal') as Map)['data'] as Map;
    final g0 = g(base), g1 = g(x);
    final s0 = base['score'] as num, s1 = x['score'] as num;
    final hasSwitch = (base['njSuggestions'] as List).any((s) => s['with'] != null);
    Widget cmp(String label, String a, String b, num va, num vb) => Expanded(
          child: Column(children: [
            Text(t(label), style: ts(12, c: p.muted)),
            const SizedBox(height: 4),
            Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              Text(a, style: ts(18, w: FontWeight.w700, c: p.muted)),
              Icon(Icons.arrow_right_alt_rounded, color: p.muted),
              AnimatedSwitcher(
                duration: const Duration(milliseconds: 250),
                transitionBuilder: (c, an) => ScaleTransition(scale: an, child: c),
                child: Text(b, key: ValueKey(b), style: ts(24, w: FontWeight.w800, c: vb > va ? p.ok : vb < va ? p.bad : p.ink, head: true)),
              ),
            ]),
          ]),
        );
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          cmp('Wealth Health Score', jsNum(s0), jsNum(s1), s0, s1),
          cmp('Goal reached', '${jsNum(g0['progress'])}%', '${jsNum(g1['progress'])}%', g0['progress'] as num, g1['progress'] as num),
        ]),
        const SizedBox(height: 14),
        Row(children: [Text(t('Monthly SIP'), style: ts(13.5, w: FontWeight.w600, c: p.ink)), const Spacer(), Text(rupees(sip), style: ts(14, w: FontWeight.w800, c: p.primary))]),
        Slider(value: sip.clamp(0, sipMax), min: 0, max: sipMax, divisions: (sipMax / 1000).round(), onChanged: (v) { setState(() => sip = v); _changed(); }),
        Row(children: [Text(t('Years to goal'), style: ts(13.5, w: FontWeight.w600, c: p.ink)), const Spacer(), Text(tf('n.years.long', {'n': years.round()}), style: ts(14, w: FontWeight.w800, c: p.primary))]),
        Slider(value: years.clamp(1, 30), min: 1, max: 30, divisions: 29, onChanged: (v) { setState(() => years = v); _changed(); }),
        if (hasSwitch)
          SwitchListTile(contentPadding: EdgeInsets.zero, value: sw, title: Text(t('Switch to the NJ options suggested below'), style: ts(13.5, w: FontWeight.w600, c: p.ink)),
              onChanged: (v) { setState(() => sw = v); _changed(); }),
        AnimatedBar(fraction: toD(g1['progress']) / 100, color: p.ok, height: 12, gradient: p.brand),
        const SizedBox(height: 8),
        Text(tf('wi.corpus', {'p': fmt(g1['projected'] as num), 'g': fmt((g1['goal'] as Map)['amount'] as num)}), style: ts(13, w: FontWeight.w600, c: p.ink)),
        Text(toD(g1['progress']) >= 100 ? tf('wi.ontrack', {'v': fmt(toD(g1['projected']) - toD((g1['goal'] as Map)['amount']))}) : tf('wi.short', {'v': fmt(g1['extraSipNeeded'] as num)}),
            style: ts(12.5, c: p.muted)),
        Align(alignment: Alignment.centerRight, child: TextButton.icon(onPressed: () {
          setState(() { sip = toD(widget.report.input['sip']); years = toD((widget.report.input['goal'] as Map)['years']); sw = false; result = null; });
        }, icon: const Icon(Icons.restart_alt_rounded, size: 18), label: Text(t('Reset')))),
      ]),
    );
  }
}

class _Switches extends StatelessWidget {
  final Report report;
  const _Switches({required this.report});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final s = AppScope.of(context);
    final a = report.analysis;
    final sw = (a['njSuggestions'] as List).cast<Map<String, dynamic>>();
    final held = (a['holdings'] as List).map((h) => h['id']).toSet();
    final top = a['status'] == 'nj_client' ? (a['topNJ'] as List).cast<Map<String, dynamic>>().where((f) => !held.contains(f['id'])).take(2).toList() : <Map<String, dynamic>>[];
    if (sw.isEmpty && top.isEmpty) return const SizedBox.shrink();
    final reasons = (report.ai['reasons'] as List?) ?? [];
    final link = appLink(s.boot?['appLinks']);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      SectionTitle(t(sw.isNotEmpty ? 'Better options with NJ for you' : 'Round out your NJ portfolio'), sub: sw.isNotEmpty ? '${sw.length} ${t('NJ switch ideas').toLowerCase()}' : null),
      SizedBox(
        height: 300,
        child: PageView.builder(
          controller: PageController(viewportFraction: .9),
          padEnds: false,
          itemCount: sw.length + top.length,
          itemBuilder: (_, i) {
            if (i >= sw.length) {
              final f = top[i - sw.length];
              return _SwitchCard(uplift: '${jsNum(f['cagr3'])}% 3y', kind: '${t(f['category'])} · ${t(f['risk'])}', from: null, fromVal: null,
                  to: f['name'], toVal: '${jsNum(f['cagr3'])}%', why: tf('top.why', {'r': jsNum(f['cagr5']), 't': jsNum(f['ter'])}),
                  cta: t('Invest via NJ E-Wealth'), onTap: () => openUrl(link));
            }
            final x = sw[i];
            final why = i < reasons.length && (reasons[i] as String).isNotEmpty ? reasons[i] as String
                : '${t('Why:')} ${(x['reason'] as String).replaceAll(RegExp(r'\.$'), '')}.${x['withCagr3'] != null ? ' ${x['withName']}: ${jsNum(x['withCagr3'])}% a year over 3 years, ${jsNum(x['withTer'])}% expense ratio.' : x['note'] != null ? ' ${x['note']}' : ''}';
            return _SwitchCard(
              uplift: t(x['uplift'] ?? '+${x['upliftPct']}% a year'), kind: t(kindLabel[x['kind']] ?? 'Mutual fund'),
              from: x['replace'], fromVal: x['fromVal'] ?? '${x['replaceCagr3']}%', to: t(x['withName'] as String), toVal: '${x['toVal'] ?? '${x['withCagr3']}%'}', why: why,
              cta: x['with'] != null ? tf('invest.in', {'n': (x['withName'] as String).replaceAll(RegExp(r' (Fund|Scheme)$'), '')}) : t(x['kind'] == 'ipo' ? 'Apply on NJ E-Wealth' : 'Explore on NJ E-Wealth'),
              onTap: () => openUrl(link),
            );
          },
        ),
      ),
      if (sw.length + top.length > 1) Padding(padding: const EdgeInsets.only(top: 6), child: Center(child: Text(t('Swipe for more'), style: ts(11.5, c: p.muted)))),
    ]);
  }
}

class _SwitchCard extends StatelessWidget {
  final String uplift, kind, to, toVal, why, cta;
  final String? from, fromVal;
  final VoidCallback onTap;
  const _SwitchCard({required this.uplift, required this.kind, this.from, this.fromVal, required this.to, required this.toVal, required this.why, required this.cta, required this.onTap});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    Widget side(String label, String name, String val, Color c) => Expanded(
          child: Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(color: c.withValues(alpha: .08), borderRadius: BorderRadius.circular(14), border: Border.all(color: c.withValues(alpha: .25))),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(t(label), style: ts(11, c: p.muted)),
              const SizedBox(height: 3),
              Text(name, maxLines: 2, overflow: TextOverflow.ellipsis, style: ts(12.5, w: FontWeight.w700, c: p.ink, h: 1.25)),
              const SizedBox(height: 4),
              Text(val, maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(17, w: FontWeight.w800, c: c, head: true)),
            ]),
          ),
        );
    return Padding(
      padding: const EdgeInsets.only(right: 12),
      child: Glass(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [Tag(uplift, color: p.ok), const SizedBox(width: 6), Tag(kind, color: p.primary2), const Spacer()]),
          const SizedBox(height: 10),
          Row(children: [
            if (from != null) ...[side('You hold', from!, fromVal ?? '', p.bad), Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: Icon(Icons.arrow_forward_rounded, color: p.muted, size: 18))],
            side('Consider', to, toVal, p.ok),
          ]),
          const SizedBox(height: 10),
          Expanded(child: Text(why, overflow: TextOverflow.fade, style: ts(12.5, c: p.muted, h: 1.4))),
          SizedBox(width: double.infinity, child: FilledButton.icon(onPressed: onTap, icon: const Icon(Icons.open_in_new_rounded, size: 18), label: Text(cta, maxLines: 1, overflow: TextOverflow.ellipsis))),
        ]),
      ),
    );
  }
}

class _Partner extends StatelessWidget {
  final Report report;
  const _Partner({required this.report});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final pt = report.partner;
    final first = (pt['name'] as String).split(' ').first;
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Avatar(initials(pt['name'] as String), size: 52, gradient: p.brand),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(pt['name'] as String, style: ts(17, w: FontWeight.w800, c: p.ink, head: true)),
            Text('${pt['firm']} · ${pt['city']}', style: ts(12.5, c: p.muted)),
            Text('${pt['arn']}', style: ts(11.5, c: p.muted)),
          ])),
        ]),
        const SizedBox(height: 14),
        Container(
          padding: const EdgeInsets.symmetric(vertical: 10),
          decoration: BoxDecoration(color: p.cardHigh, borderRadius: BorderRadius.circular(14)),
          child: Row(children: [
            for (final (v, l) in [('★ ${pt['rating']}', 'rating'), ('${pt['clients']}+', 'families'), ('${pt['years']} ${t('yrs')}', 'experience')])
              Expanded(child: Column(children: [Text(v, style: ts(16, w: FontWeight.w700, c: p.ink)), Text(t(l), style: ts(11.5, c: p.muted))])),
          ]),
        ),
        const SizedBox(height: 12),
        Text(report.ai['partner_pitch'] ?? '', style: ts(13.5, c: p.muted, h: 1.45)),
        const SizedBox(height: 14),
        report.leadBooked
            ? Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: p.ok.withValues(alpha: .12), borderRadius: BorderRadius.circular(14)),
                child: Row(children: [Icon(Icons.check_circle_rounded, color: p.ok), const SizedBox(width: 8), Expanded(child: Text(t('Call booked'), style: ts(14, w: FontWeight.w700, c: p.ok)))]),
              )
            : SizedBox(width: double.infinity, child: GradientButton(t('Fix this with an NJ partner'), icon: Icons.arrow_forward_rounded, onTap: () => showLead(context, report))),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(child: OutlinedButton.icon(onPressed: () => openUrl('tel:${pt['phone']}'), icon: const Icon(Icons.call_rounded, size: 18), label: Text(t('Call')))),
          const SizedBox(width: 10),
          Expanded(child: OutlinedButton.icon(
            onPressed: () => openUrl('https://wa.me/${pt['whatsapp']}?text=${Uri.encodeComponent(tf('wa.text', {'n': first, 's': jsNum(report.analysis['score'])}))}'),
            icon: const Icon(Icons.chat_rounded, size: 18), label: Text(t('WhatsApp')))),
        ]),
      ]),
    );
  }
}

class _Sources extends StatelessWidget {
  final Report report;
  const _Sources({required this.report});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final d = (report.analysis['data'] as Map?) ?? {};
    final sources = ((d['sources'] as List?) ?? []).cast<Map>();
    final illus = ((d['illustrativeFunds'] as List?) ?? []).cast<String>();
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        for (final x in sources)
          InkWell(
            onTap: () => openUrl(x['url'] as String),
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 5),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Icon(Icons.link_rounded, size: 16, color: p.primary),
                const SizedBox(width: 8),
                Expanded(child: Text('${t(x['name'] as String)}${x['asOf'] != null ? ' · ${tf('as.of', {'d': x['asOf']})}' : ''}', style: ts(12.5, c: p.ink, h: 1.35))),
              ]),
            ),
          ),
        const SizedBox(height: 8),
        Text(t('Returns are trailing 3-year annualised (CAGR) from NAV history.'), style: ts(12, c: p.muted)),
        if (illus.isNotEmpty) Text(tf('src.illus', {'list': illus.join(', ')}), style: ts(12, c: p.muted)),
        const SizedBox(height: 10),
        Text(t('Insights, not advice. Mutual fund investments are subject to market risks; read all scheme-related documents carefully. Past performance is not a guarantee of future returns. Specific recommendations come only from a registered NJ partner.'),
            style: ts(11.5, c: p.muted, h: 1.4)),
      ]),
    );
  }
}
