import 'package:flutter/material.dart';
import '../../core/flavor.dart';
import '../../core/format.dart';
import '../../core/i18n.dart';
import '../../core/state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/robot.dart';
import 'aa_consent.dart';
import 'family.dart';
import 'manual.dart';
import 'scan.dart';
import 'upload.dart';

/// Home tab: a large collapsing app bar, one brand card with the main action,
/// the ways to start as a native list, sample investors (NJ flavor), the eight
/// checks as an icon grid and the four steps.
class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    final p = Palette.of(context);
    return CustomScrollView(slivers: [
      SliverAppBar.large(
        pinned: true,
        titleSpacing: 16,
        title: Semantics(label: 'NJ WealthGenix', child: Image.asset('assets/brand/logo-banner.png', height: 32, filterQuality: FilterQuality.medium, excludeFromSemantics: true)),
        actions: const [_LangButton(), _ThemeButton()],
      ),
      SliverPadding(
        padding: EdgeInsets.fromLTRB(16, 0, 16, bottomGap(context)),
        sliver: SliverList.list(children: [
          if (s.bootError != null) _Offline(error: s.bootError!),
          if (s.report != null) Reveal(dy: 12, child: _LastReport(report: s.report!)) else Reveal(dy: 12, child: _Hero()),
          const SizedBox(height: 12),
          Reveal(delayMs: 80, dy: 12, child: _Trust()),
          SectionTitle(t('Scan your portfolio'), sub: t('Pick how to bring your portfolio')),
          Reveal(delayMs: 140, dy: 12, child: const _Ways()),
          if (isNj && s.samples.isNotEmpty) ...[
            SectionTitle(t('Sample investors'), sub: t('Tap one to see a full scan')),
            SizedBox(
              height: 156,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                clipBehavior: Clip.none,
                itemCount: s.samples.length,
                separatorBuilder: (_, __) => const SizedBox(width: 12),
                itemBuilder: (_, i) => Reveal(delayMs: 180 + i * 70, dy: 0, child: _SampleCard(sample: s.samples[i])),
              ),
            ),
          ],
          SectionTitle(t('What the scan checks'), sub: t('Every asset. Eight checks.')),
          const _Checks(),
          SectionTitle(t('How it works')),
          const _Steps(),
          const SizedBox(height: 20),
          Text(t('Insights, not advice. SEBI/AMFI disclaimers apply.'), textAlign: TextAlign.center, style: ts(12, c: p.muted)),
        ]),
      ),
    ]);
  }
}

class _LangButton extends StatelessWidget {
  const _LangButton();
  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    final p = Palette.of(context);
    return PopupMenuButton<String>(
      tooltip: t('Language'),
      position: PopupMenuPosition.under,
      onSelected: (l) async {
        s.setLang(l);
        if (s.report != null) { try { await s.retranslate(); } catch (_) {} }
      },
      itemBuilder: (_) => [for (final l in I18n.langs) CheckedPopupMenuItem(value: l, checked: l == s.lang, child: Text(I18n.names[l]!))],
      child: Container(
        height: 40,
        margin: const EdgeInsets.symmetric(horizontal: 4),
        padding: const EdgeInsets.symmetric(horizontal: 12),
        decoration: BoxDecoration(color: p.card, borderRadius: BorderRadius.circular(20), border: Border.all(color: p.line)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(Icons.translate_rounded, size: 18, color: p.primary),
          const SizedBox(width: 6),
          Text(I18n.short[s.lang]!, style: ts(13.5, w: FontWeight.w700, c: p.ink)),
        ]),
      ),
    );
  }
}

class _ThemeButton extends StatelessWidget {
  const _ThemeButton();
  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    final p = Palette.of(context);
    return IconButton(
      tooltip: t('Light / dark'),
      onPressed: () => s.setTheme(p.dark ? ThemeMode.light : ThemeMode.dark),
      icon: AnimatedSwitcher(
        duration: const Duration(milliseconds: 300),
        transitionBuilder: (c, a) => RotationTransition(turns: Tween(begin: .75, end: 1.0).animate(a), child: FadeTransition(opacity: a, child: c)),
        child: Icon(p.dark ? Icons.light_mode_outlined : Icons.dark_mode_outlined, key: ValueKey(p.dark)),
      ),
    );
  }
}

class _Offline extends StatelessWidget {
  final String error;
  const _Offline({required this.error});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final s = AppScope.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Glass(
        tint: p.bad.withValues(alpha: .1),
        border: p.bad.withValues(alpha: .35),
        padding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
        child: Row(children: [
          Icon(Icons.cloud_off_rounded, color: p.bad),
          const SizedBox(width: 12),
          Expanded(child: Text(isNj ? '${t('Cannot reach the WealthGenix server.')} ${s.api.baseUrl}' : t('Cannot reach the WealthGenix server.'), style: ts(13.5, c: p.ink))),
          TextButton(onPressed: s.loadBoot, child: Text(t('Retry'))),
        ]),
      ),
    );
  }
}

void _chooseWay(BuildContext context) => showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (c) => SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Padding(padding: const EdgeInsets.fromLTRB(4, 0, 4, 4), child: Text(t('Scan your portfolio'), style: Theme.of(c).textTheme.titleLarge)),
            Padding(padding: const EdgeInsets.fromLTRB(4, 0, 4, 16), child: Text(t('Pick how to bring your portfolio'), style: Theme.of(c).textTheme.bodySmall)),
            const _Ways(fromSheet: true),
          ]),
        ),
      ),
    );

/// The brand card: what the app does and the one main action.
class _Hero extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final s = AppScope.of(context);
    const onHero = Colors.white;
    return Glass(
      gradient: p.hero,
      radius: 28,
      padding: const EdgeInsets.fromLTRB(20, 20, 16, 20),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(color: Colors.white.withValues(alpha: .16), borderRadius: BorderRadius.circular(8)),
                child: Text(t('Free AI portfolio health check'), style: ts(12, w: FontWeight.w700, c: onHero)),
              ),
              const SizedBox(height: 14),
              Text('${t('Clear the path to your')} ${t('goals.')}', style: ts(24, w: FontWeight.w700, c: onHero, head: true, h: 1.22)),
            ]),
          ),
          const SizedBox(width: 8),
          const Padding(padding: EdgeInsets.only(top: 6), child: Robot(size: 76)),
        ]),
        const SizedBox(height: 10),
        Text(t('Connect your funds, shares, FDs and gold. Get a Wealth Health Score, what is slowing you down and a clear plan to your goals in under a minute.'),
            style: ts(14, c: onHero.withValues(alpha: .85), h: 1.45)),
        const SizedBox(height: 18),
        Row(children: [
          Expanded(
            child: FilledButton.icon(
              onPressed: () => _chooseWay(context),
              style: FilledButton.styleFrom(backgroundColor: Colors.white, foregroundColor: const Color(0xFF064E4A)),
              icon: const Icon(Icons.document_scanner_outlined, size: 20),
              label: Text(t('Scan your portfolio'), overflow: TextOverflow.ellipsis),
            ),
          ),
          if (isNj) ...[
            const SizedBox(width: 10),
            IconButton.outlined(
              tooltip: t('Watch a demo scan'),
              onPressed: s.samples.isEmpty ? null : () => runAndShow(context, () => s.runXray(sampleId: 'riya')),
              style: IconButton.styleFrom(minimumSize: const Size(52, 52), foregroundColor: onHero, side: BorderSide(color: onHero.withValues(alpha: .5))),
              icon: const Icon(Icons.play_arrow_rounded),
            ),
          ],
        ]),
      ]),
    );
  }
}

/// After a scan: the score at a glance, with the way back to the report.
class _LastReport extends StatelessWidget {
  final Report report;
  const _LastReport({required this.report});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final s = AppScope.of(context);
    final a = report.analysis;
    final score = a['score'] as num;
    final inv = a['investor'] as Map;
    final leaks = (a['checks'] as List).where((c) => c['severity'] == 'high' || c['severity'] == 'medium').length;
    const onHero = Colors.white;
    return Glass(
      gradient: p.hero,
      radius: 28,
      padding: const EdgeInsets.fromLTRB(20, 18, 16, 18),
      onTap: () => s.goTab(1),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(t('Your latest scan'), style: ts(13, w: FontWeight.w600, c: onHero.withValues(alpha: .8))),
        const SizedBox(height: 12),
        Row(children: [
          SizedBox(
            width: 76, height: 76,
            child: TweenAnimationBuilder<double>(
              tween: Tween(begin: 0, end: score / 100),
              duration: const Duration(milliseconds: 1200),
              curve: Curves.easeOutCubic,
              builder: (_, v, __) => Stack(alignment: Alignment.center, children: [
                SizedBox.expand(child: CircularProgressIndicator(value: v, strokeWidth: 7, strokeCap: StrokeCap.round,
                    color: Colors.white, backgroundColor: Colors.white.withValues(alpha: .22))),
                Text('${(v * 100).round()}', style: ts(24, w: FontWeight.w700, c: onHero, head: true)),
              ]),
            ),
          ),
          const SizedBox(width: 16),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${inv['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(18, w: FontWeight.w700, c: onHero)),
            const SizedBox(height: 2),
            Text('${t(a['grade'] as String)} · ${rupees(a['totals']['value'] as num)}', style: ts(13.5, c: onHero.withValues(alpha: .85))),
            const SizedBox(height: 8),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              decoration: BoxDecoration(color: Colors.white.withValues(alpha: .16), borderRadius: BorderRadius.circular(8)),
              child: Text('$leaks ${t('Findings').toLowerCase()}', style: ts(12.5, w: FontWeight.w700, c: onHero)),
            ),
          ])),
          const Robot(size: 56),
        ]),
        const SizedBox(height: 16),
        Row(children: [
          Expanded(
            child: FilledButton(
              onPressed: () => s.goTab(1),
              style: FilledButton.styleFrom(backgroundColor: Colors.white, foregroundColor: const Color(0xFF064E4A), minimumSize: const Size(64, 48)),
              child: Text(t('Open report')),
            ),
          ),
          const SizedBox(width: 10),
          OutlinedButton(
            onPressed: () => _chooseWay(context),
            style: OutlinedButton.styleFrom(foregroundColor: onHero, side: BorderSide(color: onHero.withValues(alpha: .5)), minimumSize: const Size(64, 48)),
            child: Text(t('New scan')),
          ),
        ]),
      ]),
    );
  }
}

/// Three trust points in one quiet row.
class _Trust extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final items = [(Icons.verified_user_outlined, 'Consent-first'), (Icons.dns_outlined, 'On-prem AI'), (Icons.bolt_rounded, 'No sign-up')];
    return Glass(
      padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 4),
      child: Row(children: [
        for (var i = 0; i < items.length; i++) ...[
          if (i > 0) Container(width: 1, height: 28, color: p.line),
          Expanded(child: Column(children: [
            Icon(items[i].$1, size: 20, color: p.primary),
            const SizedBox(height: 4),
            Text(t(items[i].$2), textAlign: TextAlign.center, maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(12, w: FontWeight.w600, c: p.ink)),
          ])),
        ],
      ]),
    );
  }
}

class _Ways extends StatelessWidget {
  final bool fromSheet;
  const _Ways({this.fromSheet = false});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    // Account Aggregator (mocked: it returns a sample portfolio) and Family
    // scan (built from the sample investors) are NJ-presentation only.
    final items = [
      if (isNj) (Icons.account_balance_outlined, 'Account Aggregator', 'Fetch every holding with one consent', p.primary, () => const AaConsentScreen()),
      (Icons.upload_file_outlined, 'Upload CAS', 'PDF or .zip, checked by AI', p.primary2, () => const UploadScreen()),
      (Icons.edit_note_rounded, 'Enter my holdings', 'Funds, shares, FDs, bonds, gold', p.accent, () => const ManualScreen()),
      if (isNj) (Icons.family_restroom_rounded, 'Family scan', 'One score for the household', p.violet, () => const FamilyScreen()),
    ];
    return GroupCard(children: [
      for (final (icon, title, sub, color, page) in items)
        NavRow(
          icon: icon, color: color, title: t(title), subtitle: t(sub),
          onTap: () {
            if (fromSheet) Navigator.pop(context);
            Navigator.of(context).push(MaterialPageRoute(builder: (_) => page()));
          },
        ),
    ]);
  }
}

class _SampleCard extends StatelessWidget {
  final Map<String, dynamic> sample;
  const _SampleCard({required this.sample});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final s = AppScope.of(context);
    final status = sample['status'];
    return SizedBox(
      width: 260,
      child: Glass(
        padding: const EdgeInsets.all(16),
        onTap: () => runAndShow(context, () => s.runXray(sampleId: sample['id'] as String)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Avatar(sample['avatar'] as String, size: 42),
            const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(sample['name'] as String, maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(15, w: FontWeight.w700, c: p.ink)),
              Text('${sample['age']} · ${sample['city']}', style: ts(12.5, c: p.muted)),
            ])),
            MiniRing(sample['score'] as num, size: 42),
          ]),
          const SizedBox(height: 10),
          Text(t(sample['tagline'] as String), maxLines: 2, overflow: TextOverflow.ellipsis, style: ts(13, c: p.muted, h: 1.35)),
          const Spacer(),
          Row(children: [
            Tag(status == 'nj_client' ? t('NJ client') : status == 'mixed' ? t('Partly with NJ') : t('Not with NJ'),
                color: status == 'nj_client' ? p.ok : status == 'mixed' ? p.primary2 : p.accent),
            const Spacer(),
            Text(rupees(sample['value'] as num), style: ts(14, w: FontWeight.w700, c: p.ink)),
          ]),
        ]),
      ),
    );
  }
}

/// The eight checks as an app-style icon grid.
class _Checks extends StatelessWidget {
  const _Checks();
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final items = [
      (Icons.currency_rupee_rounded, 'Cost', p.accent), (Icons.join_inner_rounded, 'Overlap', p.violet), (Icons.trending_up_rounded, 'Performance', p.primary2),
      (Icons.pie_chart_outline_rounded, 'Allocation', p.primary), (Icons.flag_outlined, 'Goal gap', p.ok), (Icons.savings_outlined, 'Fixed income', p.rose),
      (Icons.candlestick_chart_outlined, 'Stocks & IPOs', p.gold), (Icons.receipt_long_outlined, 'Tax scan', p.primary2),
    ];
    return Glass(
      padding: const EdgeInsets.fromLTRB(8, 16, 8, 8),
      child: GridView.count(
        crossAxisCount: 4,
        shrinkWrap: true,
        padding: EdgeInsets.zero,
        physics: const NeverScrollableScrollPhysics(),
        childAspectRatio: .86,
        children: [
          for (final (i, l, c) in items)
            Column(children: [
              IconBox(i, color: c, size: 48),
              const SizedBox(height: 8),
              Text(t(l), textAlign: TextAlign.center, maxLines: 2, overflow: TextOverflow.ellipsis, style: ts(12, w: FontWeight.w600, c: p.ink, h: 1.2)),
            ]),
        ],
      ),
    );
  }
}

/// Four steps on a vertical timeline.
class _Steps extends StatelessWidget {
  const _Steps();
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final steps = [
      (Icons.link_rounded, 'Connect', 'Account Aggregator, CAS upload or a quick form.'),
      (Icons.document_scanner_outlined, 'Scan', 'The rules engine checks cost, overlap, returns, allocation, goal, FDs, stocks and tax.'),
      (Icons.auto_awesome_outlined, 'Understand', 'NJ\'s own AI explains every number in plain language.'),
      (Icons.handshake_outlined, 'Fix', 'Book a free call with a named NJ partner.'),
    ];
    return Glass(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
      child: Column(children: [
        for (var i = 0; i < steps.length; i++)
          IntrinsicHeight(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Column(children: [
                Container(
                  width: 36, height: 36,
                  decoration: BoxDecoration(color: p.primaryContainer, shape: BoxShape.circle),
                  child: Icon(steps[i].$1, size: 18, color: p.onPrimaryContainer),
                ),
                if (i < steps.length - 1) Expanded(child: Container(width: 2, margin: const EdgeInsets.symmetric(vertical: 4), color: p.line)),
              ]),
              const SizedBox(width: 14),
              Expanded(child: Padding(
                padding: const EdgeInsets.only(top: 6, bottom: 18),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(t(steps[i].$2), style: ts(15, w: FontWeight.w700, c: p.ink)),
                  const SizedBox(height: 2),
                  Text(t(steps[i].$3), style: ts(13, c: p.muted, h: 1.4)),
                ]),
              )),
            ]),
          ),
      ]),
    );
  }
}
