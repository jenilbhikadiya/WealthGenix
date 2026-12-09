import 'package:flutter/material.dart';
import '../../core/i18n.dart';
import '../../core/state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'scan.dart';

/// Account Aggregator consent (mocked for the demo): mobile number, then an
/// RBI-style consent card, then the X-Ray runs on the fetched holdings (Riya).
class AaConsentScreen extends StatefulWidget {
  const AaConsentScreen({super.key});
  @override
  State<AaConsentScreen> createState() => _AaConsentScreenState();
}

class _AaConsentScreenState extends State<AaConsentScreen> {
  final _mobile = TextEditingController();
  bool review = false;

  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final s = AppScope.of(context);
    final until = DateTime.now().add(const Duration(days: 1));
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    Widget node(IconData i, String l, Color c) => Column(children: [
          Container(width: 52, height: 52, decoration: BoxDecoration(color: c.withValues(alpha: .15), shape: BoxShape.circle), child: Icon(i, color: c)),
          const SizedBox(height: 6),
          Text(t(l), style: ts(11.5, w: FontWeight.w600, c: p.ink)),
        ]);
    Widget row(String l, String v) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            SizedBox(width: 110, child: Text(t(l), style: ts(12.5, c: p.muted))),
            Expanded(child: Text(t(v), style: ts(13.5, w: FontWeight.w600, c: p.ink))),
          ]),
        );
    return Scaffold(
      appBar: AppBar(title: Text(t('Account Aggregator'))),
      body: ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 40), children: [
        Glass(
          child: Column(children: [
            Row(mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: [
              node(Icons.person_rounded, 'You', p.primary),
              Icon(Icons.sync_alt_rounded, color: p.muted),
              node(Icons.hub_rounded, 'Aggregator', p.primary2),
              Icon(Icons.sync_alt_rounded, color: p.muted),
              node(Icons.account_balance_rounded, 'NSDL, CDSL, banks', p.accent),
            ]),
            const SizedBox(height: 16),
            Text(t('Fetch every holding with one consent: mutual funds, demat shares, bonds and deposits. Read-only, revocable, RBI-licensed.'),
                textAlign: TextAlign.center, style: ts(13.5, c: p.muted, h: 1.45)),
          ]),
        ),
        const SizedBox(height: 14),
        TextField(controller: _mobile, keyboardType: TextInputType.phone, maxLength: 10,
            decoration: InputDecoration(labelText: t('Mobile number linked to your PAN'), prefixText: '+91 ', counterText: '', prefixIcon: const Icon(Icons.phone_iphone_rounded))),
        const SizedBox(height: 12),
        GradientButton(t('Review consent'), icon: Icons.verified_user_rounded, onTap: () {
          if (_mobile.text.replaceAll(RegExp(r'\D'), '').length != 10) return toast(context, t('Enter a 10-digit mobile number'));
          FocusScope.of(context).unfocus();
          setState(() => review = true);
        }),
        AnimatedSize(
          duration: const Duration(milliseconds: 350),
          curve: Curves.easeOutCubic,
          child: !review ? const SizedBox(width: double.infinity) : Padding(
            padding: const EdgeInsets.only(top: 16),
            child: Reveal(
              child: Glass(
                border: p.primary.withValues(alpha: .5),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Icon(Icons.policy_rounded, color: p.primary),
                    const SizedBox(width: 8),
                    Expanded(child: Text(t('Consent request'), style: ts(17, w: FontWeight.w800, c: p.ink, head: true))),
                  ]),
                  Text(t('via RBI-licensed Account Aggregator'), style: ts(12, c: p.muted)),
                  const Divider(height: 22),
                  row('Requested by', 'NJ WealthGenix (NJ IndiaInvest)'),
                  row('Purpose', 'One-time portfolio health check'),
                  row('Data', 'Mutual funds, demat holdings, deposits'),
                  row('Period', 'Last 3 years, read-only'),
                  row('Frequency', 'Once'),
                  row('Valid until', '${until.day} ${months[until.month - 1]}, ${until.hour % 12 == 0 ? 12 : until.hour % 12}:${until.minute.toString().padLeft(2, '0')} ${until.hour < 12 ? 'AM' : 'PM'}'),
                  row('Stored at', 'NJ servers in India, deleted after 30 days'),
                  const SizedBox(height: 12),
                  Row(children: [
                    Expanded(child: OutlinedButton(onPressed: () { setState(() => review = false); toast(context, t('Consent rejected. Nothing was shared.')); }, child: Text(t('Reject')))),
                    const SizedBox(width: 10),
                    Expanded(child: FilledButton(onPressed: () {
                      toast(context, t('Consent approved · fetching statements from CAMS & KFintech'));
                      runAndShow(context, () async { await Future.delayed(const Duration(milliseconds: 600)); return s.runXray(sampleId: 'riya'); });
                    }, child: Text(t('Approve & fetch')))),
                  ]),
                ]),
              ),
            ),
          ),
        ),
      ]),
    );
  }
}
