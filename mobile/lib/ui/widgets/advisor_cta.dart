import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/i18n.dart';
import '../theme.dart';
import 'common.dart';

/// "Contact an NJ advisor for free and grow your portfolio": the section that
/// ends every feature (findings, what-if, switch ideas, goal plan). Book a free
/// call, or call the advisor now. Investing then happens through the advisor
/// and their app, so there are no direct invest buttons.
class AdvisorCta extends StatelessWidget {
  final String sub;
  final String name;
  final String phone;
  final VoidCallback onBook;
  const AdvisorCta({super.key, required this.sub, required this.name, required this.phone, required this.onBook});

  static String label(String ph) {
    final d = ph.replaceAll(RegExp(r'[^\d+]'), '');
    final m = RegExp(r'^\+91(\d{5})(\d{5})$').firstMatch(d);
    return m != null ? '+91 ${m[1]} ${m[2]}' : d;
  }

  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: 14),
      child: Glass(
        border: p.primary.withValues(alpha: .4),
        tint: p.primary.withValues(alpha: .08),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Container(
              width: 40, height: 40,
              decoration: BoxDecoration(color: p.primary, borderRadius: BorderRadius.circular(12)),
              child: const Icon(Icons.support_agent_rounded, color: Colors.white, size: 22),
            ),
            const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(t('Contact an NJ advisor for free and grow your portfolio'), style: ts(15.5, w: FontWeight.w700, c: p.ink, head: true)),
              const SizedBox(height: 4),
              Text('${t(sub)} $name', style: ts(13, c: p.muted, h: 1.4)),
            ])),
          ]),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: GradientButton(t('Book a free call'), icon: Icons.event_available_rounded, onTap: onBook)),
            if (phone.isNotEmpty) ...[
              const SizedBox(width: 8),
              Expanded(child: OutlinedButton.icon(
                onPressed: () => launchUrl(Uri.parse('tel:${phone.replaceAll(RegExp(r'\s'), '')}'), mode: LaunchMode.externalApplication),
                icon: const Icon(Icons.call_rounded, size: 18),
                label: Text('${t('Call now')} · ${label(phone)}', overflow: TextOverflow.ellipsis),
              )),
            ],
          ]),
        ]),
      ),
    );
  }
}
