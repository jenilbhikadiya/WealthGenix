import 'package:flutter/material.dart';
import '../../core/flavor.dart';
import '../../core/format.dart';
import '../../core/i18n.dart';
import '../../core/state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'aa_consent.dart';
import 'family.dart';
import 'manual.dart';
import 'scan.dart';
import 'upload.dart';

/// Landing screen: hero, the ways to start, sample investors (NJ flavor), what we check.
class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    final p = Palette.of(context);
    return CustomScrollView(slivers: [
      SliverSafeArea(
        bottom: false,
        sliver: SliverToBoxAdapter(child: _TopBar()),
      ),
      SliverPadding(
        padding: const EdgeInsets.fromLTRB(18, 6, 18, 120),
        sliver: SliverList.list(children: [
          if (s.bootError != null) _Offline(error: s.bootError!),
          Reveal(child: _Hero()),
          SectionTitle(t('Run your X-Ray'), sub: t('Pick how to bring your portfolio')),
          Reveal(delayMs: 120, child: _Ways()),
          if (isNj) SectionTitle(t('Sample investors'), sub: t('Tap one to see a full X-Ray')),
          if (isNj) SizedBox(
            height: 196,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              clipBehavior: Clip.none,
              itemCount: s.samples.length,
              separatorBuilder: (_, __) => const SizedBox(width: 12),
              itemBuilder: (_, i) => Reveal(delayMs: 150 + i * 90, dy: 0, child: _SampleCard(sample: s.samples[i])),
            ),
          ),
          SectionTitle(t('What the X-Ray checks'), sub: t('Every asset. Eight checks.')),
          Reveal(delayMs: 200, child: _Checks()),
          SectionTitle(t('How it works')),
          _Steps(),
          const SizedBox(height: 18),
          Center(child: Text(t('Insights, not advice. SEBI/AMFI disclaimers apply.'), textAlign: TextAlign.center, style: ts(12, c: p.muted))),
        ]),
      ),
    ]);
  }
}

class _TopBar extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    final p = Palette.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(18, 10, 10, 6),
      child: Row(children: [
        Container(
          width: 38, height: 38,
          decoration: BoxDecoration(gradient: p.brand, borderRadius: BorderRadius.circular(12)),
          child: const Icon(Icons.blur_on_rounded, color: Color(0xFF02141A)),
        ),
        const SizedBox(width: 10),
        Expanded(child: Text('NJ WealthGenix', style: ts(18, w: FontWeight.w800, c: p.ink, head: true))),
        PopupMenuButton<String>(
          tooltip: t('Language'),
          onSelected: (l) async {
            s.setLang(l);
            if (s.report != null) { try { await s.retranslate(); } catch (_) {} }
          },
          itemBuilder: (_) => [for (final l in I18n.langs) CheckedPopupMenuItem(value: l, checked: l == s.lang, child: Text(I18n.names[l]!))],
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(color: p.surface2, borderRadius: BorderRadius.circular(30), border: Border.all(color: p.line)),
            child: Row(children: [Icon(Icons.translate_rounded, size: 16, color: p.primary), const SizedBox(width: 6), Text(I18n.short[s.lang]!, style: ts(13, w: FontWeight.w700, c: p.ink))]),
          ),
        ),
        IconButton(
          tooltip: t('Light / dark'),
          onPressed: () => s.setTheme(p.dark ? ThemeMode.light : ThemeMode.dark),
          icon: Icon(p.dark ? Icons.light_mode_rounded : Icons.dark_mode_rounded, color: p.ink),
        ),
      ]),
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
      padding: const EdgeInsets.only(bottom: 14),
      child: Glass(
        tint: p.bad.withValues(alpha: .1),
        border: p.bad.withValues(alpha: .4),
        child: Row(children: [
          Icon(Icons.cloud_off_rounded, color: p.bad),
          const SizedBox(width: 12),
          Expanded(child: Text(isNj ? '${t('Cannot reach the WealthGenix server.')} ${s.api.baseUrl}' : t('Cannot reach the WealthGenix server.'), style: ts(13, c: p.ink))),
          TextButton(onPressed: s.loadBoot, child: Text(t('Retry'))),
        ]),
      ),
    );
  }
}

class _Hero extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final s = AppScope.of(context);
    return Glass(
      padding: const EdgeInsets.fromLTRB(20, 22, 20, 20),
      gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight,
          colors: p.dark ? [const Color(0xF0102A3E), const Color(0xF00A1428)] : [Colors.white, const Color(0xFFEAF6F6)]),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
          decoration: BoxDecoration(color: p.primary.withValues(alpha: .14), borderRadius: BorderRadius.circular(30)),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Container(width: 7, height: 7, decoration: BoxDecoration(color: p.primary, shape: BoxShape.circle)),
            const SizedBox(width: 7),
            Text(t('Free AI portfolio health check').toUpperCase(), style: ts(11, w: FontWeight.w700, c: p.primary, ls: 1)),
          ]),
        ),
        const SizedBox(height: 16),
        Text.rich(TextSpan(children: [
          TextSpan(text: '${t('See what your portfolio is')} '),
          TextSpan(text: t('hiding.'), style: TextStyle(foreground: Paint()..shader = p.brand.createShader(const Rect.fromLTWH(0, 0, 200, 40)))),
        ]), style: ts(32, w: FontWeight.w800, c: p.ink, head: true, h: 1.12)),
        const SizedBox(height: 12),
        Text(t('Connect your funds, shares, FDs and gold. Get a Wealth Health Score, your biggest money leaks and a fix plan in under a minute.'),
            style: ts(15, c: p.muted, h: 1.45)),
        const SizedBox(height: 16),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final (i, l) in [(Icons.verified_user_rounded, 'Consent-first'), (Icons.dns_rounded, 'On-prem AI'), (Icons.bolt_rounded, 'No sign-up')])
            Chip(avatar: Icon(i, size: 16, color: p.primary), label: Text(t(l)), visualDensity: VisualDensity.compact),
        ]),
        const SizedBox(height: 18),
        Row(children: [
          Expanded(child: GradientButton(t('Run free X-Ray'), icon: Icons.arrow_forward_rounded, onTap: () => _chooseWay(context))),
          if (isNj) const SizedBox(width: 10),
          if (isNj) Pressable(
            onTap: s.samples.isEmpty ? null : () => runAndShow(context, () => s.runXray(sampleId: 'riya')),
            child: Container(
              height: 54, width: 54,
              decoration: BoxDecoration(color: p.surface2, borderRadius: BorderRadius.circular(18), border: Border.all(color: p.line)),
              child: Icon(Icons.play_arrow_rounded, color: p.ink, size: 28, semanticLabel: t('Watch a demo X-Ray')),
            ),
          ),
        ]),
      ]),
    );
  }

  void _chooseWay(BuildContext context) => showModalBottomSheet(
        context: context,
        isScrollControlled: true,
        builder: (c) => Padding(padding: const EdgeInsets.fromLTRB(18, 0, 18, 28), child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(t('Run your X-Ray'), style: Theme.of(c).textTheme.titleLarge),
          const SizedBox(height: 14),
          _Ways(fromSheet: true),
        ])),
      );
}

class _Ways extends StatelessWidget {
  final bool fromSheet;
  const _Ways({this.fromSheet = false});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    // Account Aggregator (mocked: it returns a sample portfolio) and Family
    // X-Ray (built from the sample investors) are NJ-presentation only.
    final items = [
      if (isNj) (Icons.account_balance_rounded, 'Account Aggregator', 'Fetch every holding with one consent', p.primary, () => const AaConsentScreen()),
      (Icons.upload_file_rounded, 'Upload CAS', 'PDF or .zip, checked by AI', p.primary2, () => const UploadScreen()),
      (Icons.edit_note_rounded, 'Enter my holdings', 'Funds, shares, FDs, bonds, gold', p.accent, () => const ManualScreen()),
      if (isNj) (Icons.family_restroom_rounded, 'Family X-Ray', 'One score for the household', p.violet, () => const FamilyScreen()),
    ];
    return GridView.count(
      crossAxisCount: 2,
      padding: EdgeInsets.zero,
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      mainAxisSpacing: 12,
      crossAxisSpacing: 12,
      childAspectRatio: 1.02,
      children: [
        for (final (icon, title, sub, color, page) in items)
          Pressable(
            onTap: () {
              if (fromSheet) Navigator.pop(context);
              Navigator.of(context).push(MaterialPageRoute(builder: (_) => page()));
            },
            child: Glass(
              padding: const EdgeInsets.all(16),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Container(
                  width: 44, height: 44,
                  decoration: BoxDecoration(color: color.withValues(alpha: .16), borderRadius: BorderRadius.circular(14)),
                  child: Icon(icon, color: color),
                ),
                const Spacer(),
                Text(t(title), style: ts(15.5, w: FontWeight.w700, c: p.ink, head: true)),
                const SizedBox(height: 4),
                Text(t(sub), maxLines: 2, overflow: TextOverflow.ellipsis, style: ts(12.5, c: p.muted, h: 1.3)),
              ]),
            ),
          ),
      ],
    );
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
    return Pressable(
      onTap: () => runAndShow(context, () => s.runXray(sampleId: sample['id'] as String)),
      child: SizedBox(
        width: 228,
        child: Glass(
          padding: const EdgeInsets.all(16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Avatar(sample['avatar'] as String, size: 44),
              const SizedBox(width: 10),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(sample['name'] as String, maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(15, w: FontWeight.w700, c: p.ink)),
                Text('${sample['age']} · ${sample['city']}', style: ts(12, c: p.muted)),
              ])),
              MiniRing(sample['score'] as num, size: 44),
            ]),
            const SizedBox(height: 12),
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
      ),
    );
  }
}

class _Checks extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final items = [
      (Icons.currency_rupee_rounded, 'Cost', p.accent), (Icons.join_inner_rounded, 'Overlap', p.violet), (Icons.trending_up_rounded, 'Performance', p.primary2),
      (Icons.pie_chart_rounded, 'Allocation', p.primary), (Icons.flag_rounded, 'Goal gap', p.ok), (Icons.savings_rounded, 'Fixed income', p.rose),
      (Icons.candlestick_chart_rounded, 'Stocks & IPOs', p.gold), (Icons.receipt_long_rounded, 'Tax X-Ray', p.primary2),
    ];
    return Wrap(spacing: 8, runSpacing: 8, children: [
      for (final (i, l, c) in items)
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          decoration: BoxDecoration(color: c.withValues(alpha: .1), borderRadius: BorderRadius.circular(14), border: Border.all(color: c.withValues(alpha: .3))),
          child: Row(mainAxisSize: MainAxisSize.min, children: [Icon(i, size: 18, color: c), const SizedBox(width: 8), Text(t(l), style: ts(13.5, w: FontWeight.w600, c: p.ink))]),
        ),
    ]);
  }
}

class _Steps extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final steps = [
      ('Connect', 'Account Aggregator, CAS upload or a quick form.'),
      ('Scan', 'The rules engine checks cost, overlap, returns, allocation, goal, FDs, stocks and tax.'),
      ('Understand', 'NJ\'s own AI explains every number in plain language.'),
      ('Fix', 'Book a free call with a named NJ partner.'),
    ];
    return Glass(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: Column(children: [
        for (var i = 0; i < steps.length; i++)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 10),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Container(
                width: 30, height: 30, alignment: Alignment.center,
                decoration: BoxDecoration(gradient: p.brand, shape: BoxShape.circle),
                child: Text('${i + 1}', style: ts(13, w: FontWeight.w800, c: const Color(0xFF02141A))),
              ),
              const SizedBox(width: 14),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(t(steps[i].$1), style: ts(15, w: FontWeight.w700, c: p.ink)),
                const SizedBox(height: 2),
                Text(t(steps[i].$2), style: ts(13, c: p.muted, h: 1.35)),
              ])),
            ]),
          ),
      ]),
    );
  }
}
