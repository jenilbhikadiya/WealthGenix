import 'package:flutter/material.dart';
import '../../core/flavor.dart';
import '../../core/format.dart';
import '../../core/api.dart';
import '../../core/i18n.dart';
import '../../core/state.dart';
import '../theme.dart';
import '../widgets/common.dart';

/// "Fix this with an NJ partner": book a free 15-minute call. The lead (with the
/// score and talking points) goes to the backend, as it would to the partner app.
void showLead(BuildContext context, Report report) => showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _Lead(report: report),
    );

class _Lead extends StatefulWidget {
  final Report report;
  const _Lead({required this.report});
  @override
  State<_Lead> createState() => _LeadState();
}

class _LeadState extends State<_Lead> {
  static const slots = ['Today, 6–8 PM', 'Tomorrow, 10 AM–12 PM', 'Tomorrow, 4–6 PM', 'This weekend'];
  late final _name = TextEditingController(text: widget.report.analysis['investor']['name'] as String);
  final _phone = TextEditingController();
  String slot = slots.first;
  bool agree = true, busy = false;
  Map<String, dynamic>? done;

  Future<void> _submit() async {
    final phone = _phone.text.replaceAll(RegExp(r'\D'), '');
    if (phone.length != 10) return toast(context, t('Enter a 10-digit mobile number'));
    if (!agree) return toast(context, t('Please agree to be contacted'));
    final s = AppScope.read(context);
    final a = widget.report.analysis;
    final lead = {
      'investor': _name.text.trim(), 'phone': phone, 'slot': slot, 'partner': widget.report.partner['name'],
      'score': a['score'], 'status': a['status'], 'portfolio': a['totals']['value'], 'njShare': a['njShare'],
      'top_actions': ((widget.report.ai['actions'] as List?) ?? []).take(3).map((x) => x['title']).toList(),
      'opportunity': (a['njSuggestions'] as List).map((x) => '${x['replace']} → ${x['withName']}').toList(),
      'source': 'mobile', 'lang': s.lang,
    };
    if (busy) return; // a second tap must not book twice
    setState(() => busy = true);
    try {
      await s.api.lead(lead);
      widget.report.leadBooked = true;
      s.touch();
      if (mounted) setState(() { done = lead; busy = false; });
    } catch (e) {
      if (!mounted) return;
      setState(() => busy = false);
      toast(context, t(friendlyError(e)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final a = widget.report.analysis;
    final partner = widget.report.partner['name'] as String;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.of(context).viewInsets.bottom + 24),
      child: AnimatedSize(
        duration: const Duration(milliseconds: 300),
        child: done == null ? _form(p, partner) : _done(p, a, partner),
      ),
    );
  }

  Widget _form(Palette p, String partner) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Tag(t('Free 15-minute call').toUpperCase(), color: p.primary),
        const SizedBox(height: 10),
        Text('${t('Fix this with')} $partner', style: ts(22, w: FontWeight.w800, c: p.ink, head: true)),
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
            title: Text(t('I agree to be contacted by an NJ partner about my X-Ray.'), style: ts(13, c: p.ink))),
        const SizedBox(height: 6),
        SizedBox(width: double.infinity, child: GradientButton(t('Book my call'), icon: Icons.event_available_rounded, busy: busy, onTap: _submit)),
      ]);

  Widget _done(Palette p, Map<String, dynamic> a, String partner) {
    final opp = (a['totals']['value'] as num) * (1 - (a['njShare'] as num) / 100);
    final inv = a['investor'] as Map;
    Widget row(String l, String v, [Color? c]) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: Row(children: [Expanded(child: Text(t(l), style: ts(13, c: p.muted))), Text(v, style: ts(14, w: FontWeight.w700, c: c ?? p.ink))]),
        );
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
      Center(child: TweenAnimationBuilder<double>(
        tween: Tween(begin: 0, end: 1), duration: const Duration(milliseconds: 700), curve: Curves.elasticOut,
        builder: (_, v, __) => Transform.scale(scale: v, child: Container(width: 72, height: 72, decoration: BoxDecoration(color: p.ok.withValues(alpha: .15), shape: BoxShape.circle),
            child: Icon(Icons.check_rounded, color: p.ok, size: 44))),
      )),
      const SizedBox(height: 12),
      Center(child: Text(t('Call booked'), style: ts(22, w: FontWeight.w800, c: p.ink, head: true))),
      const SizedBox(height: 6),
      Center(child: Text(tf(isNj ? 'lead.done' : 'lead.done.user', {'n': partner, 's': t(slot)}), textAlign: TextAlign.center, style: ts(13.5, c: p.muted))),
      const SizedBox(height: 14),
      // What the partner sees in the NJ Partner app: NJ presentation only.
      if (isNj) Glass(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Icon(Icons.smartphone_rounded, size: 16, color: p.accent),
            const SizedBox(width: 6),
            Text('${t('NJ Partner app')} · ${t('New lead · just now')}', style: ts(12, w: FontWeight.w700, c: p.accent)),
          ]),
          const SizedBox(height: 8),
          row('${done!['investor']}', '${inv['age'] != null ? tf('n.yrs', {'n': inv['age']}) : ''} ${inv['city'] ?? ''}'),
          row('Wealth Health Score', '${jsNum(a['score'])}/100'),
          row('Portfolio', '${rupees(a['totals']['value'])} · ${tf('pct.nj', {'n': jsNum(a['njShare'])})}'),
          row('AUM opportunity', rupees(opp), p.ok),
          row('Call slot', t(slot)),
          const SizedBox(height: 6),
          Text(t('Talking points'), style: ts(13, w: FontWeight.w700, c: p.ink)),
          for (final x in (done!['top_actions'] as List)) Text('• $x', style: ts(13, c: p.muted, h: 1.5)),
        ]),
      ),
      if (isNj) const SizedBox(height: 14),
      SizedBox(width: double.infinity, child: FilledButton(onPressed: () => Navigator.pop(context), child: Text(t('Back to my report')))),
    ]);
  }
}
