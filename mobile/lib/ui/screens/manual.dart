import 'package:flutter/material.dart';
import '../../core/flavor.dart';
import '../../core/format.dart';
import '../../core/i18n.dart';
import '../../core/state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'report.dart' show kindLabel;
import 'scan.dart';

/// Enter my holdings: profile, goal, tax and a list of holdings of any kind.
class ManualScreen extends StatefulWidget {
  final List<Map<String, dynamic>>? holdings;
  final String? name;
  final List<dynamic> funds;
  const ManualScreen({super.key, this.holdings, this.name, this.funds = const []});
  @override
  State<ManualScreen> createState() => _ManualScreenState();
}

class _ManualScreenState extends State<ManualScreen> {
  late final name = TextEditingController(text: widget.name ?? '');
  final age = TextEditingController(text: '34');
  final city = TextEditingController(text: isNj ? 'Surat' : '');
  final sip = TextEditingController(text: '20000');
  final goalName = TextEditingController(text: 'Child\'s education');
  final goalAmount = TextEditingController(text: '2500000');
  final goalYears = TextEditingController(text: '8');
  final used80C = TextEditingController(text: '0');
  double slab = 30;
  String regime = 'new';
  // NJ flavor: a ready-made demo portfolio. Real users start from one holding.
  late List<Map<String, dynamic>> holdings = widget.holdings ?? (isUser
      ? [{'fund': 'apex-blue', 'invested': 100000, 'value': 100000, 'years': 1}]
      : [
    {'fund': 'apex-blue', 'invested': 300000, 'value': 360000, 'years': 3},
    {'kind': 'fd', 'name': 'SBI FD', 'rating': 'Bank', 'rate': 6.5, 'maturity': 2, 'invested': 300000, 'value': 320000, 'years': 1},
    {'fund': 'zenith-value', 'invested': 200000, 'value': 212000, 'years': 3},
    {'fund': 'nj-flexi', 'invested': 150000, 'value': 215000, 'years': 3},
        ]);

  String _label(Map<String, dynamic> h) {
    final k = h['kind'] ?? 'mf';
    if (k == 'mf') {
      final s = AppScope.read(context);
      return (s.fund(h['fund'])?['name'] ?? widget.funds.firstWhere((f) => f['id'] == h['fund'], orElse: () => {'name': h['fund']})['name']).toString();
    }
    return (h['name'] ?? kindLabel[k]).toString();
  }

  Map<String, dynamic> _input() {
    final nm = name.text.trim().isEmpty ? t('Investor') : name.text.trim();
    return {
      'id': 'manual', 'name': nm, 'age': int.tryParse(age.text) ?? 0, 'city': city.text.trim(), 'avatar': initials(nm),
      'goal': {'name': goalName.text.trim().isEmpty ? t('My goal') : goalName.text.trim(), 'amount': toD(goalAmount.text), 'years': toD(goalYears.text)},
      'sip': toD(sip.text), 'taxSlab': slab, 'taxRegime': regime, 'used80C': toD(used80C.text),
      'holdings': holdings,
    };
  }

  void _run() {
    if (holdings.isEmpty) return toast(context, t('Add at least one holding'));
    if (toD(goalAmount.text) <= 0 || toD(goalYears.text) <= 0) return toast(context, t('Enter your goal amount and years'));
    final s = AppScope.read(context);
    runAndShow(context, () => s.runXray(input: _input(), funds: widget.funds));
  }

  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final total = holdings.fold<double>(0, (a, h) => a + toD(h['value']));
    Widget field(TextEditingController c, String label, {bool num = false, String? hint}) =>
        TextField(controller: c, keyboardType: num ? TextInputType.number : TextInputType.text, decoration: InputDecoration(labelText: t(label), hintText: hint == null ? null : t(hint)));
    return Scaffold(
      appBar: AppBar(title: Text(t('Enter my holdings'))),
      body: ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 32), children: [
        Glass(child: Column(children: [
          field(name, 'Your name', hint: 'e.g. Riya'),
          const SizedBox(height: 12),
          Row(children: [Expanded(child: field(age, 'Age', num: true)), const SizedBox(width: 12), Expanded(flex: 2, child: field(city, 'City', hint: 'e.g. Surat'))]),
          const SizedBox(height: 12),
          field(sip, 'Monthly SIP (₹)', num: true),
        ])),
        SectionTitle(t('Goal')),
        Glass(child: Column(children: [
          field(goalName, 'Goal'),
          const SizedBox(height: 12),
          Row(children: [Expanded(flex: 3, child: field(goalAmount, 'Goal amount (₹)', num: true)), const SizedBox(width: 12), Expanded(flex: 2, child: field(goalYears, 'Years to goal', num: true))]),
        ])),
        SectionTitle(t('Tax')),
        Glass(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [Text(t('Tax slab (%)'), style: ts(13.5, w: FontWeight.w600, c: p.ink)), const Spacer(), Text('${slab.round()}%', style: ts(14, w: FontWeight.w800, c: p.primary))]),
          Slider(value: slab, min: 0, max: 30, divisions: 6, onChanged: (v) => setState(() => slab = v)),
          SegmentedButton<String>(
            segments: [ButtonSegment(value: 'new', label: Text(t('New regime'))), ButtonSegment(value: 'old', label: Text(t('Old regime')))],
            selected: {regime},
            onSelectionChanged: (v) => setState(() => regime = v.first),
          ),
          if (regime == 'old') ...[const SizedBox(height: 12), field(used80C, '80C already used (₹)', num: true)],
        ])),
        SectionTitle(t('Holdings'), sub: '${holdings.length} · ${rupees(total)}', trailing: TextButton.icon(onPressed: () => _edit(null), icon: const Icon(Icons.add_rounded), label: Text(t('Add')))),
        for (var i = 0; i < holdings.length; i++)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Dismissible(
              key: ObjectKey(holdings[i]),
              direction: DismissDirection.endToStart,
              background: Container(alignment: Alignment.centerRight, padding: const EdgeInsets.only(right: 20),
                  decoration: BoxDecoration(color: p.bad.withValues(alpha: .2), borderRadius: BorderRadius.circular(18)), child: Icon(Icons.delete_rounded, color: p.bad)),
              onDismissed: (_) => setState(() => holdings.removeAt(i)),
              child: Pressable(
                onTap: () => _edit(i),
                child: Glass(
                  padding: const EdgeInsets.all(14),
                  radius: 18,
                  child: Row(children: [
                    Container(width: 40, height: 40, decoration: BoxDecoration(color: _kc(p, holdings[i]['kind']).withValues(alpha: .15), borderRadius: BorderRadius.circular(12)),
                        child: Icon(_ki(holdings[i]['kind']), color: _kc(p, holdings[i]['kind']), size: 20)),
                    const SizedBox(width: 12),
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(_label(holdings[i]), maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(14, w: FontWeight.w700, c: p.ink)),
                      Text('${t(kindLabel[holdings[i]['kind'] ?? 'mf']!)} · ${t('Invested')} ${rupees(toD(holdings[i]['invested']))}${holdings[i]['viaNJ'] == true ? ' · NJ' : ''}', style: ts(12, c: p.muted)),
                    ])),
                    Text(rupees(toD(holdings[i]['value'])), style: ts(14.5, w: FontWeight.w800, c: p.ink)),
                  ]),
                ),
              ),
            ),
          ),
        if (holdings.isNotEmpty) Text(t('Swipe left to remove, tap to edit'), textAlign: TextAlign.center, style: ts(11.5, c: p.muted)),
      ]),
      bottomNavigationBar: SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(16, 8, 16, 12), child: GradientButton(t('Scan portfolio'), icon: Icons.document_scanner_rounded, onTap: _run))),
    );
  }

  IconData _ki(Object? k) => switch (k) { 'stock' => Icons.show_chart_rounded, 'ipo' => Icons.rocket_launch_rounded, 'bond' => Icons.description_rounded,
        'fd' => Icons.account_balance_rounded, 'gold' => Icons.workspace_premium_rounded, _ => Icons.pie_chart_rounded };
  Color _kc(Palette p, Object? k) => switch (k) { 'stock' => p.primary2, 'ipo' => p.violet, 'bond' => p.accent, 'fd' => p.rose, 'gold' => p.gold, _ => p.primary };

  Future<void> _edit(int? i) async {
    final r = await showModalBottomSheet<Map<String, dynamic>>(
      context: context, isScrollControlled: true, useSafeArea: true,
      builder: (_) => HoldingSheet(initial: i == null ? null : holdings[i], extraFunds: widget.funds),
    );
    if (r == null) return;
    setState(() => i == null ? holdings.add(r) : holdings[i] = r);
  }
}

/// Add or edit one holding.
class HoldingSheet extends StatefulWidget {
  final Map<String, dynamic>? initial;
  final List<dynamic> extraFunds;
  const HoldingSheet({super.key, this.initial, this.extraFunds = const []});
  @override
  State<HoldingSheet> createState() => _HoldingSheetState();
}

class _HoldingSheetState extends State<HoldingSheet> {
  late Map<String, dynamic> h = Map.of(widget.initial ?? {'fund': 'nj-elss', 'invested': 100000, 'value': 120000, 'years': 2});
  late String kind = (h['kind'] ?? 'mf') as String;
  late final name = TextEditingController(text: '${h['name'] ?? ''}');
  late final invested = TextEditingController(text: jsNum(toD(h['invested'])));
  late final value = TextEditingController(text: jsNum(toD(h['value'])));
  late final years = TextEditingController(text: jsNum(toD(h['years'], 1)));
  late final rate = TextEditingController(text: jsNum(toD(h['rate'], 7)));
  late final maturity = TextEditingController(text: jsNum(toD(h['maturity'], 3)));
  late String rating = (h['rating'] ?? 'Bank') as String;
  late bool viaNJ = h['viaNJ'] == true;

  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final s = AppScope.of(context);
    final funds = [...s.funds, ...widget.extraFunds.cast<Map<String, dynamic>>()];
    Widget num(TextEditingController c, String l) => Expanded(child: TextField(controller: c, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: t(l))));
    return Padding(
      padding: EdgeInsets.fromLTRB(18, 0, 18, MediaQuery.of(context).viewInsets.bottom + 20),
      child: SingleChildScrollView(
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(t(widget.initial == null ? 'Add holding' : 'Edit holding'), style: ts(20, w: FontWeight.w800, c: p.ink, head: true)),
          const SizedBox(height: 14),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(children: [
              for (final k in kindLabel.keys)
                Padding(padding: const EdgeInsets.only(right: 8), child: ChoiceChip(label: Text(t(kindLabel[k]!)), selected: kind == k, showCheckmark: false,
                    selectedColor: p.primary.withValues(alpha: .22), onSelected: (_) => setState(() => kind = k))),
            ]),
          ),
          const SizedBox(height: 14),
          if (kind == 'mf')
            DropdownButtonFormField<String>(
              initialValue: funds.any((f) => f['id'] == h['fund']) ? h['fund'] as String : (funds.isEmpty ? null : funds.first['id'] as String),
              isExpanded: true,
              decoration: InputDecoration(labelText: t('Fund / name')),
              items: [for (final f in funds) DropdownMenuItem(value: f['id'] as String, child: Text('${f['name']}${f['nj'] == true ? '  · NJ' : ''}', overflow: TextOverflow.ellipsis))],
              onChanged: (v) => h['fund'] = v,
            )
          else
            TextField(controller: name, decoration: InputDecoration(labelText: t('Fund / name'), hintText: t('Name, e.g. HDFC Bank / SBI FD'))),
          const SizedBox(height: 12),
          Row(children: [num(invested, 'Invested (₹)'), const SizedBox(width: 10), num(value, 'Current value (₹)')]),
          const SizedBox(height: 12),
          Row(children: [
            num(years, 'Years held'),
            if (kind == 'fd' || kind == 'bond') ...[const SizedBox(width: 10), num(rate, 'Rate %'), const SizedBox(width: 10), num(maturity, 'Matures in (yrs)')],
          ]),
          if (kind == 'fd' || kind == 'bond') ...[
            const SizedBox(height: 12),
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final r in ['Bank', 'Govt', 'AAA', 'AA', 'A', 'BBB', 'Below BBB', 'Unrated'])
                ChoiceChip(label: Text(t(r)), selected: rating == r, showCheckmark: false, selectedColor: p.primary.withValues(alpha: .22), onSelected: (_) => setState(() => rating = r)),
            ]),
          ],
          SwitchListTile(contentPadding: EdgeInsets.zero, value: viaNJ, onChanged: (v) => setState(() => viaNJ = v), title: Text(t('Held via NJ'), style: ts(14, c: p.ink))),
          const SizedBox(height: 6),
          SizedBox(width: double.infinity, child: FilledButton(onPressed: _save, child: Text(t('Save')))),
        ]),
      ),
    );
  }

  void _save() {
    final inv = toD(invested.text), val = toD(value.text), yrs = toD(years.text, 1);
    if (inv <= 0 || val <= 0) return toast(context, t('Enter what you invested and what it is worth today'));
    final out = <String, dynamic>{'invested': inv, 'value': val, 'years': yrs, if (viaNJ) 'viaNJ': true};
    if (kind == 'mf') {
      final s = AppScope.read(context);
      out['fund'] = h['fund'] ?? s.funds.first['id'];
    } else {
      if (name.text.trim().isEmpty) return toast(context, t('Enter a name'));
      out.addAll({'kind': kind, 'name': name.text.trim(), 'issuer': name.text.trim()});
      if (kind == 'fd' || kind == 'bond') out.addAll({'rate': toD(rate.text), 'maturity': toD(maturity.text), 'rating': rating});
    }
    Navigator.pop(context, out);
  }
}
