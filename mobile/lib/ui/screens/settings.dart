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
      SliverSafeArea(bottom: false, sliver: SliverAppBar(title: Text(t('Settings')), floating: true)),
      SliverPadding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 120),
        sliver: SliverList.list(children: [
          SectionTitle(t('Language'), sub: t('The whole app and the AI\'s answers switch to this language.')),
          Glass(
            padding: const EdgeInsets.all(8),
            child: Column(children: [
              for (final l in I18n.langs)
                ListTile(
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  selected: s.lang == l,
                  selectedTileColor: p.primary.withValues(alpha: .1),
                  leading: CircleAvatar(backgroundColor: p.surface2, child: Text(I18n.short[l]!, style: ts(13, w: FontWeight.w800, c: p.primary))),
                  title: Text(I18n.names[l]!, style: ts(15, w: FontWeight.w600, c: p.ink)),
                  trailing: s.lang == l ? Icon(Icons.check_circle_rounded, color: p.primary) : null,
                  onTap: () async {
                    s.setLang(l);
                    if (s.report != null) {
                      toast(context, t('Rewriting your report in the new language…'));
                      try { await s.retranslate(); } catch (_) {}
                    }
                  },
                ),
            ]),
          ),
          SectionTitle(t('Appearance')),
          Glass(
            padding: const EdgeInsets.all(12),
            child: SegmentedButton<ThemeMode>(
              segments: [
                ButtonSegment(value: ThemeMode.dark, icon: const Icon(Icons.dark_mode_rounded), label: Text(t('Dark'))),
                ButtonSegment(value: ThemeMode.light, icon: const Icon(Icons.light_mode_rounded), label: Text(t('Light'))),
              ],
              selected: {s.themeMode == ThemeMode.light ? ThemeMode.light : ThemeMode.dark},
              onSelectionChanged: (v) => s.setTheme(v.first),
            ),
          ),
          if (isNj) ...[SectionTitle(t('Data')),
          Glass(
            padding: const EdgeInsets.all(6),
            child: Column(children: [
              SwitchListTile(
                value: s.demo,
                onChanged: s.setDemo,
                title: Text(t('Illustrative demo data'), style: ts(15, w: FontWeight.w600, c: p.ink)),
                subtitle: Text(t('Off = live AMFI NAV returns when the server has live data on'), style: ts(12, c: p.muted)),
              ),
              SwitchListTile(
                value: s.lens,
                onChanged: s.setLens,
                title: Text(t('Business lens'), style: ts(15, w: FontWeight.w600, c: p.ink)),
                subtitle: Text(t('What this X-Ray means for NJ. Hidden from investors in production.'), style: ts(12, c: p.muted)),
              ),
            ]),
          ),
          SectionTitle(t('Server and AI')),
          Glass(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Container(width: 10, height: 10, decoration: BoxDecoration(shape: BoxShape.circle, color: s.bootError != null ? p.bad : p.ok)),
                const SizedBox(width: 8),
                Expanded(child: Text(s.bootError != null ? t('Cannot reach the WealthGenix server.') : s.aiLive ? t('Connected to the hosted model') : t('No model configured: using the built-in offline writer'),
                    style: ts(13.5, w: FontWeight.w600, c: p.ink))),
              ]),
              if (s.aiModel != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(s.aiModel!, style: ts(12, c: p.muted))),
              const SizedBox(height: 12),
              _ServerField(initial: s.api.baseUrl),
            ]),
          )],
          const SizedBox(height: 20),
          Center(child: Text('NJ WealthGenix 1.0.0${isNj ? ' (NJ demo)' : ''} · ${t('Insights, not advice')}', style: ts(12, c: p.muted))),
        ]),
      ),
    ]);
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
