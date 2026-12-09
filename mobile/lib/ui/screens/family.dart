import 'package:flutter/material.dart';
import '../../core/format.dart';
import '../../core/i18n.dart';
import '../../core/state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'scan.dart';

/// Family X-Ray: pick members and relations, get one household score.
class FamilyScreen extends StatefulWidget {
  const FamilyScreen({super.key});
  @override
  State<FamilyScreen> createState() => _FamilyScreenState();
}

class _FamilyScreenState extends State<FamilyScreen> {
  static const rels = ['Self', 'Spouse', 'Father', 'Mother', 'Son', 'Daughter', 'Sibling'];
  final members = [('vikram', 'Self'), ('meera', 'Spouse'), ('riya', 'Daughter')].map((x) => {'sampleId': x.$1, 'relation': x.$2}).toList();

  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final s = AppScope.of(context);
    final samples = s.samples;
    final total = members.fold<double>(0, (a, m) => a + toD(samples.where((x) => x['id'] == m['sampleId']).firstOrNull?['value']));
    return Scaffold(
      appBar: AppBar(title: Text(t('Family X-Ray'))),
      body: ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 120), children: [
        Glass(
          child: Row(children: [
            const Text('👪', style: TextStyle(fontSize: 34)),
            const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(t('One household score, member by member'), style: ts(15.5, w: FontWeight.w700, c: p.ink, head: true)),
              const SizedBox(height: 4),
              Text(tf('fam.total', {'n': members.length, 'v': fmt(total)}), style: ts(13, c: p.muted)),
            ])),
          ]),
        ),
        const SizedBox(height: 12),
        for (var i = 0; i < members.length; i++)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Reveal(
              delayMs: i * 80,
              child: Glass(
                padding: const EdgeInsets.all(14),
                child: Column(children: [
                  Row(children: [
                    Expanded(child: DropdownButtonFormField<String>(
                      initialValue: members[i]['sampleId'],
                      isExpanded: true,
                      decoration: InputDecoration(labelText: t('Member')),
                      items: [for (final x in samples) DropdownMenuItem(value: x['id'] as String, child: Text('${x['name']} · ${rupees(x['value'] as num)}', overflow: TextOverflow.ellipsis))],
                      onChanged: (v) => setState(() => members[i]['sampleId'] = v!),
                    )),
                    IconButton(onPressed: () {
                      if (members.length <= 2) return toast(context, t('A family needs at least two members'));
                      setState(() => members.removeAt(i));
                    }, icon: Icon(Icons.remove_circle_outline_rounded, color: p.bad)),
                  ]),
                  const SizedBox(height: 10),
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(children: [
                      for (final r in rels)
                        Padding(padding: const EdgeInsets.only(right: 6), child: ChoiceChip(label: Text(t(r)), selected: members[i]['relation'] == r, showCheckmark: false,
                            selectedColor: p.violet.withValues(alpha: .25), onSelected: (_) => setState(() => members[i]['relation'] = r))),
                    ]),
                  ),
                ]),
              ),
            ),
          ),
        OutlinedButton.icon(onPressed: () => setState(() => members.add({'sampleId': 'arjun', 'relation': 'Sibling'})), icon: const Icon(Icons.person_add_alt_rounded), label: Text(t('+ Add member').replaceAll('+ ', ''))),
      ]),
      bottomNavigationBar: SafeArea(child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
        child: GradientButton(t('Run Family X-Ray'), icon: Icons.family_restroom_rounded, onTap: () {
          if (members.map((m) => m['sampleId']).toSet().length < 2) return toast(context, t('Pick at least two different members'));
          runAndShow(context, () => s.runFamily(members));
        }),
      )),
    );
  }
}
