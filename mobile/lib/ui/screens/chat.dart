import 'package:flutter/material.dart';
import '../../core/flavor.dart';
import '../../core/format.dart';
import '../../core/i18n.dart';
import '../../core/state.dart';
import '../theme.dart';
import '../widgets/common.dart';

/// "Ask WealthGenix": chat with the AI analyst about this report.
void showChat(BuildContext context, Report report) => showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => FractionallySizedBox(heightFactor: .88, child: _Chat(report: report)),
    );

class _Chat extends StatefulWidget {
  final Report report;
  const _Chat({required this.report});
  @override
  State<_Chat> createState() => _ChatState();
}

class _ChatState extends State<_Chat> {
  final _ctl = TextEditingController();
  final _scroll = ScrollController();
  bool _busy = false;

  List<Map<String, String>> get msgs => widget.report.chat;

  Future<void> _ask(String q) async {
    if (q.trim().isEmpty || _busy) return;
    final s = AppScope.read(context);
    setState(() { msgs.add({'role': 'user', 'content': q.trim()}); _busy = true; });
    _ctl.clear();
    _down();
    try {
      final r = await Future.wait([s.api.chat(widget.report.analysis, msgs, s.lang), Future.delayed(const Duration(milliseconds: 600))]);
      msgs.add({'role': 'assistant', 'content': (r[0] as Map)['reply'] as String});
    } catch (e) {
      msgs.add({'role': 'assistant', 'content': t('Sorry, I could not reach the AI analyst. Please try again.')});
    }
    if (mounted) setState(() => _busy = false);
    _down();
  }

  void _down() => WidgetsBinding.instance.addPostFrameCallback((_) {
        if (_scroll.hasClients) _scroll.animateTo(_scroll.position.maxScrollExtent + 200, duration: const Duration(milliseconds: 300), curve: Curves.easeOut);
      });

  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final s = AppScope.of(context);
    final a = widget.report.analysis;
    final first = (a['investor']['name'] as String).split(' ').first;
    final chips = [tf('chip.score', {'s': jsNum(a['score'])}), t('How do my funds compare to Nifty 50?'), t('How can I save tax?'), t('Am I on track for my goal?')];
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(18, 0, 18, 8),
          child: Row(children: [
            Container(width: 40, height: 40, decoration: BoxDecoration(gradient: p.brand, borderRadius: BorderRadius.circular(13)),
                child: const Icon(Icons.auto_awesome_rounded, color: Color(0xFF02141A))),
            const SizedBox(width: 10),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(t('Ask WealthGenix'), style: ts(17, w: FontWeight.w800, c: p.ink, head: true)),
              Text(isNj ? (s.aiLive ? tf('powered.by', {'m': s.aiModel}) : t('AI analyst · demo mode')) : t('AI analyst'), style: ts(12, c: p.muted)),
            ])),
          ]),
        ),
        const Divider(),
        Expanded(
          child: ListView(controller: _scroll, padding: const EdgeInsets.all(16), children: [
            _Bubble(text: tf('chat.hi', {'n': first}), me: false),
            for (final m in msgs) _Bubble(text: m['content']!, me: m['role'] == 'user', animate: m == msgs.last && m['role'] == 'assistant'),
            if (_busy) const _Typing(),
          ]),
        ),
        SizedBox(
          height: 44,
          child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12), children: [
            for (final c in chips) Padding(padding: const EdgeInsets.only(right: 8), child: ActionChip(label: Text(c), onPressed: () => _ask(c))),
          ]),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
            child: Row(children: [
              Expanded(child: TextField(controller: _ctl, textInputAction: TextInputAction.send, onSubmitted: _ask,
                  decoration: InputDecoration(hintText: t('Ask about your costs, returns, goal…')))),
              const SizedBox(width: 8),
              IconButton.filled(onPressed: () => _ask(_ctl.text), icon: const Icon(Icons.send_rounded), tooltip: t('Send'),
                  style: IconButton.styleFrom(backgroundColor: p.primary, foregroundColor: const Color(0xFF02141A), minimumSize: const Size(50, 50))),
            ]),
          ),
        ),
      ]),
    );
  }
}

class _Bubble extends StatelessWidget {
  final String text;
  final bool me;
  final bool animate;
  const _Bubble({required this.text, required this.me, this.animate = false});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final style = ts(14, c: me ? const Color(0xFF02141A) : p.ink, h: 1.45);
    return Align(
      alignment: me ? Alignment.centerRight : Alignment.centerLeft,
      child: Reveal(
        dy: 10,
        child: Container(
          constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * .78),
          margin: const EdgeInsets.only(bottom: 10),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          decoration: BoxDecoration(
            gradient: me ? p.brand : null,
            color: me ? null : p.surface2,
            borderRadius: BorderRadius.only(topLeft: const Radius.circular(18), topRight: const Radius.circular(18),
                bottomLeft: Radius.circular(me ? 18 : 4), bottomRight: Radius.circular(me ? 4 : 18)),
          ),
          child: animate ? TypeText(text, style: style, charMs: 10) : Text(text, style: style),
        ),
      ),
    );
  }
}

class _Typing extends StatefulWidget {
  const _Typing();
  @override
  State<_Typing> createState() => _TypingState();
}

class _TypingState extends State<_Typing> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 900))..repeat();
  @override
  void dispose() { _c.dispose(); super.dispose(); }
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    return Align(
      alignment: Alignment.centerLeft,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        decoration: BoxDecoration(color: p.surface2, borderRadius: BorderRadius.circular(18)),
        child: AnimatedBuilder(
          animation: _c,
          builder: (_, __) => Row(mainAxisSize: MainAxisSize.min, children: [
            for (var i = 0; i < 3; i++)
              Container(
                margin: const EdgeInsets.symmetric(horizontal: 2.5),
                width: 7, height: 7,
                decoration: BoxDecoration(color: p.muted.withValues(alpha: .35 + .65 * (((_c.value * 3 - i) % 3) < 1 ? 1 : 0)), shape: BoxShape.circle),
              ),
          ]),
        ),
      ),
    );
  }
}
