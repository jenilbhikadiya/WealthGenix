import 'package:flutter/material.dart';
import '../../core/flavor.dart';
import '../../core/i18n.dart';
import '../../core/state.dart';
import '../theme.dart';
import '../widgets/common.dart';

/// Language and theme; in the NJ presentation flavor also data mode, business lens, server address and AI status.
class SettingsScreen extends StatelessWidget {
  const SettingsScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final s = AppScope.of(context);
    return CustomScrollView(slivers: [
      SliverAppBar.large(title: Text(t('Settings')), pinned: true),
      SliverPadding(
        padding: EdgeInsets.fromLTRB(16, 0, 16, bottomGap(context)),
        sliver: SliverList.list(children: [
          _Header(t('Language'), t('The whole app and the AI\'s answers switch to this language.')),
          GroupCard(inset: 68, children: [
            for (final l in I18n.langs)
              RadioListTile<String>(
                value: l,
                // ignore: deprecated_member_use
                groupValue: s.lang,
                controlAffinity: ListTileControlAffinity.trailing,
                secondary: CircleAvatar(radius: 18, backgroundColor: p.primaryContainer,
                    child: Text(I18n.short[l]!, style: ts(13, w: FontWeight.w800, c: p.onPrimaryContainer))),
                title: Text(I18n.names[l]!),
                // ignore: deprecated_member_use
                onChanged: (v) async {
                  if (v == null) return;
                  s.setLang(v);
                  if (s.report != null) {
                    toast(context, t('Rewriting your report in the new language…'));
                    try { await s.retranslate(); } catch (_) {}
                  }
                },
              ),
          ]),
          _Header(t('Appearance'), null),
          Glass(
            padding: const EdgeInsets.all(12),
            child: SizedBox(
              width: double.infinity,
              child: SegmentedButton<ThemeMode>(
                showSelectedIcon: false,
                segments: [
                  ButtonSegment(value: ThemeMode.dark, icon: const Icon(Icons.dark_mode_outlined), label: Text(t('Dark'))),
                  ButtonSegment(value: ThemeMode.light, icon: const Icon(Icons.light_mode_outlined), label: Text(t('Light'))),
                ],
                selected: {s.themeMode == ThemeMode.light ? ThemeMode.light : ThemeMode.dark},
                onSelectionChanged: (v) => s.setTheme(v.first),
              ),
            ),
          ),
          if (isNj) ...[
            _Header(t('Data'), null),
            GroupCard(inset: 16, children: [
              SwitchListTile(
                value: s.demo,
                onChanged: s.setDemo,
                title: Text(t('Illustrative demo data')),
                subtitle: Text(t('Off = live AMFI NAV returns when the server has live data on')),
              ),
              SwitchListTile(
                value: s.lens,
                onChanged: s.setLens,
                title: Text(t('Business lens')),
                subtitle: Text(t('What this X-Ray means for NJ. Hidden from investors in production.')),
              ),
            ]),
            _Header(t('Server and AI'), null),
            Glass(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  IconBox(s.bootError != null ? Icons.cloud_off_rounded : Icons.cloud_done_rounded, color: s.bootError != null ? p.bad : p.ok),
                  const SizedBox(width: 14),
                  Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(s.bootError != null ? t('Cannot reach the WealthGenix server.') : s.aiLive ? t('Connected to the hosted model') : t('No model configured: using the built-in offline writer'),
                        style: ts(14.5, w: FontWeight.w600, c: p.ink)),
                    if (s.aiModel != null) Text(s.aiModel!, style: ts(12.5, c: p.muted)),
                  ])),
                ]),
                const SizedBox(height: 16),
                _ServerField(initial: s.api.baseUrl),
              ]),
            ),
          ],
          _Header(t('About'), null),
          GroupCard(children: [
            NavRow(icon: Icons.verified_user_outlined, color: p.primary, title: t('Insights, not advice'),
                subtitle: t('SEBI/AMFI disclaimers apply. Specific recommendations come only from a registered NJ partner.'), trailing: const SizedBox.shrink()),
            NavRow(icon: Icons.info_outline_rounded, color: p.primary2, title: 'NJ WealthGenix', subtitle: '${t('Version')} 1.0.0${isNj ? ' · NJ demo' : ''}', trailing: const SizedBox.shrink()),
          ]),
        ]),
      ),
    ]);
  }
}

class _Header extends StatelessWidget {
  final String title;
  final String? sub;
  const _Header(this.title, this.sub);
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, 20, 4, 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(title, style: ts(14, w: FontWeight.w700, c: p.primary)),
        if (sub != null) Padding(padding: const EdgeInsets.only(top: 2), child: Text(sub!, style: ts(12.5, c: p.muted))),
      ]),
    );
  }
}

class _ServerField extends StatefulWidget {
  final String initial;
  const _ServerField({required this.initial});
  @override
  State<_ServerField> createState() => _ServerFieldState();
}

class _ServerFieldState extends State<_ServerField> {
  late final c = TextEditingController(text: widget.initial);
  @override
  Widget build(BuildContext context) => Row(children: [
        Expanded(child: TextField(controller: c, keyboardType: TextInputType.url, decoration: InputDecoration(labelText: t('Backend URL')))),
        const SizedBox(width: 8),
        FilledButton(onPressed: () async {
          await AppScope.read(context).setApi(c.text.trim());
          if (context.mounted) toast(context, AppScope.read(context).bootError == null ? t('Connected') : t('Cannot reach the WealthGenix server.'));
        }, child: Text(t('Save'))),
      ]);
}
