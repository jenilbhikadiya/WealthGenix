import 'package:flutter/material.dart';
import '../../core/format.dart';
import '../../core/i18n.dart';
import '../../core/state.dart';
import '../theme.dart';
import '../widgets/advisor_cta.dart';
import '../widgets/common.dart';
import '../../core/api.dart';

/// Goal-based investing: the user describes one goal; the backend's rules
/// engine (POST /api/v1/goal, a port of goalPlan in web/js/engine.js) returns
/// the cost by then, the SIP needed, an asset mix by horizon and risk, and
/// fund categories. Schemes are picked with an NJ advisor (the goal
/// becomes a lead); the app never pushes NJ's own schemes or sample funds.
class GoalScreen extends StatefulWidget {
  const GoalScreen({super.key});
  @override
  State<GoalScreen> createState() => _GoalScreenState();
}

const goalNames = {
  'education': "Child's education", 'retirement': 'Retirement', 'house': 'Buying a home', 'car': 'Buying a car',
  'wedding': 'Wedding', 'emergency': 'Emergency fund', 'travel': 'Travel', 'other': 'Something else',
};
const goalInflation = {'education': 10, 'retirement': 6, 'house': 7, 'car': 5, 'wedding': 7, 'emergency': 6, 'travel': 6, 'other': 6};

class _GoalScreenState extends State<GoalScreen> {
  String type = 'education', risk = 'moderate';
  final cost = TextEditingController(text: '2500000'), years = TextEditingController(text: '10'), inflation = TextEditingController(text: '10');
  final saved = TextEditingController(text: '300000'), sip = TextEditingController(text: '15000'), stepUp = TextEditingController(text: '10');
  Map<String, dynamic>? plan;
  bool busy = false;

  @override
  void dispose() {
    for (final c in [cost, years, inflation, saved, sip, stepUp]) { c.dispose(); }
    super.dispose();
  }

  double _n(TextEditingController c) => double.tryParse(c.text.replaceAll(',', '').trim()) ?? 0;

  Future<void> _run() async {
    if (_n(cost) <= 0) return toast(context, t('Cost today (₹)'));
    final s = AppScope.of(context);
    setState(() => busy = true);
    try {
      final r = await s.api.goal({
        'type': type, 'cost': _n(cost), 'years': _n(years), 'inflation': _n(inflation), 'saved': _n(saved), 'sip': _n(sip), 'stepUp': _n(stepUp), 'risk': risk,
      });
      if (mounted) setState(() => plan = r);
    } catch (e) {
      if (mounted) toast(context, t('Something went wrong. Please try again.'));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    AppScope.of(context); // rebuild on language change
    Widget field(TextEditingController c, String label) => TextField(controller: c, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: t(label)));
    return Scaffold(
      appBar: AppBar(title: Text(t('Goal-based investing'))),
      body: ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 32), children: [
        Text(t('Tell us about one goal. We work out what it will cost by then, how much to invest each month, and an asset mix and fund categories that suit the time you have.'),
            style: ts(14, c: p.muted, h: 1.45)),
        const SizedBox(height: 14),
        Glass(
          padding: const EdgeInsets.all(16),
          child: Column(children: [
            DropdownButtonFormField<String>(
              initialValue: type, isExpanded: true,
              decoration: InputDecoration(labelText: t('Goal')),
              items: [for (final e in goalNames.entries) DropdownMenuItem(value: e.key, child: Text(t(e.value)))],
              onChanged: (v) => setState(() { type = v!; inflation.text = '${goalInflation[type] ?? 6}'; }),
            ),
            const SizedBox(height: 12),
            Row(children: [Expanded(child: field(cost, 'Cost today (₹)')), const SizedBox(width: 12), Expanded(child: field(years, 'Years to goal'))]),
            const SizedBox(height: 12),
            field(saved, 'Already saved for it (₹)'),
            const SizedBox(height: 12),
            field(inflation, 'Inflation for this goal (% a year)'),
            const SizedBox(height: 12),
            field(sip, 'Monthly SIP you can invest (₹)'),
            const SizedBox(height: 12),
            field(stepUp, 'Yearly SIP step-up (%)'),
            const SizedBox(height: 14),
            Align(alignment: Alignment.centerLeft, child: Text(t('Risk appetite'), style: ts(12.5, w: FontWeight.w600, c: p.muted))),
            const SizedBox(height: 6),
            SegmentedButton<String>(
              segments: [for (final r in const [('low', 'Low'), ('moderate', 'Moderate'), ('high', 'High')]) ButtonSegment(value: r.$1, label: Text(t(r.$2)))],
              selected: {risk},
              showSelectedIcon: false,
              onSelectionChanged: (v) => setState(() => risk = v.first),
            ),
          ]),
        ),
        const SizedBox(height: 14),
        GradientButton(t('Show my goal plan'), icon: Icons.flag_rounded, busy: busy, onTap: _run),
        if (plan != null) ...[const SizedBox(height: 8), _Plan(plan: plan!, goal: t(goalNames[type] ?? 'My goal'))],
      ]),
    );
  }
}

class _Plan extends StatelessWidget {
  final Map<String, dynamic> plan;
  final String goal;
  const _Plan({required this.plan, required this.goal});

  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final g = goal.toLowerCase();
    num n(String k) => (plan[k] as num?) ?? 0;
    final onTrack = plan['onTrack'] == true;
    var note = n('sip') == 0 ? tf('gp.note.start', {'s': fmt(n('needSip')), 'g': g})
        : onTrack ? tf('gp.note.ok', {'s': fmt(n('sip')), 'g': g, 'v': fmt(n('projected') - n('target'))})
        : tf('gp.note.short', {'s': fmt(n('sip')), 'g': g, 'p': n('progress'), 'x': fmt(n('extraSip'))}) + (plan['yearsNeeded'] != null ? ' ${tf('gp.note.later', {'y': plan['yearsNeeded']})}' : '');
    if (n('years') <= 3 && n('equity') < 50) note += ' ${t("Your goal is close, so most of the money stays out of equity, where a market fall can't derail it.")}';
    final mix = (plan['mix'] as List).cast<Map<String, dynamic>>();
    Widget kpi(String label, String value, String sub, [Color? c]) => Expanded(child: Glass(
          padding: const EdgeInsets.all(12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(t(label), style: ts(12, c: p.muted)),
            const SizedBox(height: 4),
            Text(value, style: ts(20, w: FontWeight.w700, c: c ?? p.ink, head: true)),
            Text(sub, maxLines: 2, style: ts(11.5, c: p.muted)),
          ]),
        ));
    final riskName = t({'low': 'Low', 'high': 'High'}[plan['risk']] ?? 'Moderate').toLowerCase();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SectionTitle(t('Your goal plan')),
      IntrinsicHeight(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        kpi('Goal cost by then', rupees(n('target')), tf('gp.infl', {'c': fmt(n('cost')), 'i': n('inflation'), 'y': n('years')})),
        const SizedBox(width: 10),
        kpi('Monthly SIP needed', rupees(n('needSip')), n('stepUp') > 0 ? tf('gp.stepup', {'n': n('stepUp')}) : t('Same amount every month')),
      ])),
      const SizedBox(height: 10),
      IntrinsicHeight(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        kpi('With your SIP you reach', '${n('progress')}%', rupees(n('projected')), onTrack ? p.ok : p.warn),
        const SizedBox(width: 10),
        kpi('Expected return', '${n('expectedReturn')}%', t('a year, long-run assumption')),
      ])),
      const SizedBox(height: 12),
      Text(note, style: ts(14, c: p.ink, h: 1.45)),
      SectionTitle(t('Suggested asset mix'), sub: tf('gp.mixfor', {'y': n('years'), 'r': riskName})),
      ClipRRect(
        borderRadius: BorderRadius.circular(99),
        child: SizedBox(height: 14, child: Row(children: [
          if (n('equity') > 0) Expanded(flex: n('equity').round(), child: Container(color: p.primary)),
          if (n('debt') > 0) Expanded(flex: n('debt').round(), child: Container(color: p.accent)),
        ])),
      ),
      const SizedBox(height: 8),
      Row(children: [
        Icon(Icons.square_rounded, size: 12, color: p.primary), const SizedBox(width: 4), Text(tf('gp.equity', {'n': n('equity')}), style: ts(12.5, c: p.muted)),
        const SizedBox(width: 16),
        Icon(Icons.square_rounded, size: 12, color: p.accent), const SizedBox(width: 4), Text(tf('gp.debt', {'n': n('debt')}), style: ts(12.5, c: p.muted)),
      ]),
      SectionTitle(t('Goal-based investing ideas'), sub: t('An NJ advisor can help you pick a scheme in each category, from any fund house.')),
      for (final m in mix)
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: Glass(
            padding: const EdgeInsets.all(14),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Container(width: 4, height: 44, decoration: BoxDecoration(color: m['asset'] == 'debt' ? p.accent : p.primary, borderRadius: BorderRadius.circular(4))),
              const SizedBox(width: 12),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: Text(t(m['category'] as String), style: ts(15, w: FontWeight.w700, c: p.ink))),
                  Text('${m['weight']}% · ${rupees(m['sip'] as num)}${t('/month')}', style: ts(12.5, c: p.muted)),
                ]),
                const SizedBox(height: 4),
                Text(t(m['why'] as String), style: ts(13, c: p.muted, h: 1.4)),
              ])),
            ]),
          ),
        ),
      const SizedBox(height: 6),
      Builder(builder: (context) {
        final s = AppScope.of(context);
        final ps = (s.boot?['partners'] as List?) ?? const [];
        final first = ps.isNotEmpty ? ps.first as Map : const {};
        final line = (s.boot?['advisorLine'] as Map?) ?? const {};
        return AdvisorCta(
          sub: 'Your NJ advisor turns this plan into SIPs, invested through them and their app.',
          name: '${first['name'] ?? line['name'] ?? ''}',
          phone: '${first['phone'] ?? line['phone'] ?? ''}',
          onBook: () => showModalBottomSheet(context: context, isScrollControlled: true, useSafeArea: true, builder: (_) => _GoalLead(plan: plan, goal: goal)),
        );
      }),
      const SizedBox(height: 14),
      Text(t('Insights, not advice. Goal costs and SIPs use long-run assumptions (equity 12%, debt 7% a year), not guaranteed returns. Funds are ranked only by past returns from AMFI data, which do not predict future returns. Mutual fund investments are subject to market risks; read all scheme-related documents carefully. Specific recommendations come only from an AMFI-registered NJ partner.'),
          style: ts(11.5, c: p.muted, h: 1.5)),
    ]);
  }
}

/// Book a call with an NJ advisor about this goal: the plan goes with
/// the lead as talking points (POST /leads, as from a scan report).
class _GoalLead extends StatefulWidget {
  final Map<String, dynamic> plan;
  final String goal;
  const _GoalLead({required this.plan, required this.goal});
  @override
  State<_GoalLead> createState() => _GoalLeadState();
}

class _GoalLeadState extends State<_GoalLead> {
  static const slots = ['Today, 6–8 PM', 'Tomorrow, 10 AM–12 PM', 'Tomorrow, 4–6 PM', 'This weekend'];
  final _name = TextEditingController(), _phone = TextEditingController();
  String slot = slots.first;
  bool agree = true, busy = false, done = false;

  String _partner(AppState s) {
    final ps = (s.boot?['partners'] as List?) ?? const [];
    return ps.isNotEmpty ? '${(ps.first as Map)['name']}' : 'NJ Wealth';
  }

  Future<void> _submit() async {
    final phone = _phone.text.replaceAll(RegExp(r'\D'), '');
    if (phone.length != 10) return toast(context, t('Enter a 10-digit mobile number'));
    if (!agree) return toast(context, t('Please agree to be contacted'));
    if (busy) return;
    final s = AppScope.read(context);
    final g = widget.plan;
    setState(() => busy = true);
    try {
      await s.api.lead({
        'source': 'goal-plan', 'investor': _name.text.trim(), 'phone': phone, 'slot': slot, 'partner': _partner(s), 'lang': s.lang,
        'goal': goalNames[g['type']] ?? g['type'], 'goal_cost_then': g['target'], 'years': g['years'], 'risk': g['risk'],
        'sip_needed': g['needSip'], 'sip_capacity': g['sip'], 'progress': g['progress'],
        'mix': [for (final m in (g['mix'] as List)) '${m['category']} ${m['weight']}%'],
      });
      if (mounted) setState(() { done = true; busy = false; });
    } catch (e) {
      if (!mounted) return;
      setState(() => busy = false);
      toast(context, t(friendlyError(e)));
    }
  }

  @override
  void dispose() { _name.dispose(); _phone.dispose(); super.dispose(); }

  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final s = AppScope.of(context);
    final partner = _partner(s);
    final g = widget.plan;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.of(context).viewInsets.bottom + 24),
      child: done
          ? Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(Icons.check_circle_rounded, color: p.ok, size: 44),
              const SizedBox(height: 10),
              Text(tf('lead.done', {'n': partner, 's': t(slot)}), style: ts(15, c: p.ink, h: 1.4)),
              const SizedBox(height: 10),
              Text('${widget.goal} · ${tf('n.years', {'n': g['years']})} · ${rupees(g['target'] as num)}', style: ts(14, w: FontWeight.w700, c: p.ink)),
              Text('${t('Monthly SIP needed')}: ${rupees(g['needSip'] as num)}', style: ts(13.5, c: p.muted)),
              for (final m in (g['mix'] as List)) Text('• ${t(m['category'] as String)} ${m['weight']}%', style: ts(13.5, c: p.muted)),
              const SizedBox(height: 16),
              SizedBox(width: double.infinity, child: GradientButton(t('Done'), onTap: () => Navigator.pop(context))),
            ])
          : Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              Tag(t('Free 15-minute call').toUpperCase(), color: p.primary),
              const SizedBox(height: 10),
              Text(t('Contact an NJ advisor for free'), style: ts(22, w: FontWeight.w800, c: p.ink, head: true)),
              const SizedBox(height: 16),
              TextField(controller: _name, decoration: InputDecoration(labelText: t('Name'), prefixIcon: const Icon(Icons.person_outline_rounded))),
              const SizedBox(height: 12),
              TextField(controller: _phone, keyboardType: TextInputType.phone, maxLength: 10,
                  decoration: InputDecoration(labelText: t('Mobile'), hintText: t('10-digit mobile'), prefixText: '+91 ', counterText: '', prefixIcon: const Icon(Icons.phone_iphone_rounded))),
              const SizedBox(height: 14),
              Text(t('Best time'), style: ts(13, w: FontWeight.w600, c: p.muted)),
              const SizedBox(height: 8),
              Wrap(spacing: 8, runSpacing: 8, children: [
                for (final x in slots) ChoiceChip(label: Text(t(x)), selected: slot == x, onSelected: (_) => setState(() => slot = x),
                    selectedColor: p.primary.withValues(alpha: .22), showCheckmark: false),
              ]),
              const SizedBox(height: 8),
              CheckboxListTile(contentPadding: EdgeInsets.zero, value: agree, onChanged: (v) => setState(() => agree = v ?? false), controlAffinity: ListTileControlAffinity.leading,
                  title: Text(t('I agree to be contacted by an NJ partner about my goal.'), style: ts(13, c: p.ink))),
              const SizedBox(height: 8),
              SizedBox(width: double.infinity, child: GradientButton(t('Book my call'), icon: Icons.event_available_rounded, busy: busy, onTap: _submit)),
            ]),
    );
  }
}
