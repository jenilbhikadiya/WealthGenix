import 'dart:async';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../../core/api.dart';
import '../../core/flavor.dart';
import '../../core/format.dart';
import '../../core/i18n.dart';
import '../../core/state.dart';
import 'package:url_launcher/url_launcher.dart';
import 'lead.dart';
import '../theme.dart';
import '../widgets/advisor_cta.dart';
import '../widgets/common.dart';
import '../widgets/robot.dart';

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
  int _seq = 0; // bumps on Stop / a newer question, so a late answer is dropped
  http.Client? _client; // the call in progress; closing it cancels the request
  String? _failed; // the question whose answer failed, for Retry

  /// What is shown. Besides user/assistant turns it holds 'note' (Stopped)
  /// and 'error' entries, which never go to the model (the backend only
  /// forwards user and assistant roles).
  List<Map<String, String>> get msgs => widget.report.chat;

  /// The conversation for the model: a question that was stopped or failed
  /// without an answer is left out, so the model never sees two questions
  /// in a row.
  List<Map<String, String>> get _history {
    final out = <Map<String, String>>[];
    for (var i = 0; i < msgs.length; i++) {
      final m = msgs[i], role = m['role'];
      if (role != 'user' && role != 'assistant') continue;
      final next = i + 1 < msgs.length ? msgs[i + 1]['role'] : null;
      if (role == 'user' && next != null && next != 'assistant') continue;
      out.add({'role': role!, 'content': m['content']!});
    }
    return out;
  }

  @override
  void initState() {
    super.initState();
    _ctl.addListener(() { if (mounted) setState(() {}); }); // Send <-> Stop
  }

  @override
  void dispose() {
    _client?.close();
    _ctl.dispose();
    _scroll.dispose();
    super.dispose();
  }

  /// Stop button: cancel the request in progress and mark the question.
  void _stop() {
    if (!_busy) return;
    _seq++;
    _client?.close();
    _client = null;
    setState(() { msgs.add({'role': 'note', 'content': t('Stopped')}); _busy = false; });
    _down();
  }

  /// Ask a question. While an answer is still coming, a new question stops
  /// it first, so Send always works.
  Future<void> _ask(String q, {bool retry = false}) async {
    q = q.trim();
    if (q.isEmpty) return;
    if (_busy) _stop();
    final s = AppScope.read(context);
    final my = ++_seq;
    final client = _client = http.Client();
    setState(() {
      msgs.removeWhere((m) => m['role'] == 'error'); // only the latest question can be retried
      if (!retry) msgs.add({'role': 'user', 'content': q});
      _failed = null;
      _busy = true;
    });
    if (!retry) _ctl.clear();
    _down();
    try {
      final r = await Future.wait([s.api.chat(widget.report.analysis, _history, s.lang, client: client), Future.delayed(const Duration(milliseconds: 600))]);
      if (my != _seq || !mounted) return;
      final reply = ((r[0] as Map)['reply'] as String?)?.trim() ?? '';
      if (reply.isEmpty) throw ApiException('empty reply');
      setState(() { msgs.add({'role': 'assistant', 'content': reply}); _busy = false; });
    } catch (e) {
      if (my != _seq || !mounted) return; // stopped or replaced: not an error
      final slow = e is TimeoutException;
      setState(() {
        msgs.add({'role': 'error', 'content': t(slow ? 'WealthGenix is taking too long to answer. Try again in a moment.' : 'Sorry, I could not reach the AI analyst. Please try again.')});
        _failed = q;
        _busy = false;
      });
    } finally {
      client.close();
      if (identical(_client, client)) _client = null;
    }
    _down();
  }

  void _down() => WidgetsBinding.instance.addPostFrameCallback((_) {
        if (_scroll.hasClients) _scroll.animateTo(_scroll.position.maxScrollExtent + 200, duration: const Duration(milliseconds: 300), curve: Curves.easeOut);
      });

  bool get _stopMode => _busy && _ctl.text.trim().isEmpty;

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
            Container(width: 48, height: 48, alignment: Alignment.center, decoration: BoxDecoration(color: p.primaryContainer, shape: BoxShape.circle),
                child: Robot(size: 40, mood: _busy ? RobotMood.thinking : RobotMood.idle)),
            const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(t('Ask WealthGenix'), style: ts(18, w: FontWeight.w700, c: p.ink)),
              Text(isNj ? (s.aiLive ? tf('powered.by', {'m': s.aiModel}) : t('AI analyst · demo mode')) : t('AI analyst'), style: ts(12, c: p.muted)),
            ])),
          ]),
        ),
        const Divider(),
        Expanded(
          child: ListView(controller: _scroll, padding: const EdgeInsets.all(16), children: [
            _Bubble(text: tf('chat.hi', {'n': first}), me: false),
            for (final m in msgs)
              if (m['role'] == 'note')
                _Note(text: m['content']!)
              else if (m['role'] == 'error')
                _ErrorBubble(text: m['content']!, onRetry: _failed == null ? null : () => _ask(_failed!, retry: true))
              else
                ...[
                  _Bubble(text: m['content']!, me: m['role'] == 'user', animate: m == msgs.last && m['role'] == 'assistant'),
                  // A reply that suggests an NJ advisor gets direct actions: call now, or book a free call.
                  if (m['role'] == 'assistant' && !(_busy && m == msgs.last) && _advisorRe.hasMatch(m['content']!)) const _AdvisorActions(),
                ],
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
                  decoration: InputDecoration(hintText: t('Ask about your costs, returns, goal…'),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(28), borderSide: BorderSide(color: p.line)),
                      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(28), borderSide: BorderSide(color: p.line)),
                      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(28), borderSide: BorderSide(color: p.primary, width: 2)),
                      contentPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 15)))),
              const SizedBox(width: 8),
              // While an answer is coming the button is Stop; typing a new question makes it Send again.
              IconButton.filled(onPressed: _stopMode ? _stop : () => _ask(_ctl.text), icon: Icon(_stopMode ? Icons.stop_rounded : Icons.send_rounded), tooltip: t(_stopMode ? 'Stop generating' : 'Send'),
                  style: IconButton.styleFrom(backgroundColor: p.primary, foregroundColor: p.onPrimary, minimumSize: const Size(52, 52))),
            ]),
          ),
        ),
      ]),
    );
  }
}

final _advisorRe = RegExp(r'\b(advis[oe]r|partner)s?\b|सलाहकार|पार्टनर|સલાહકાર|પાર્ટનર', caseSensitive: false);

/// "Call now" (the advisor's number) and "Book a free call" under a reply
/// that suggests an NJ advisor.
class _AdvisorActions extends StatelessWidget {
  const _AdvisorActions();
  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    final r = s.report;
    final line = (s.boot?['advisorLine'] as Map?) ?? const {};
    final phone = '${r?.partner['phone'] ?? line['phone'] ?? ''}';
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Wrap(spacing: 8, runSpacing: 6, children: [
        if (phone.isNotEmpty)
          ActionChip(
            avatar: const Icon(Icons.call_rounded, size: 16),
            label: Text('${t('Call now')} · ${AdvisorCta.label(phone)}'),
            onPressed: () => launchUrl(Uri.parse('tel:${phone.replaceAll(RegExp(r'\s'), '')}'), mode: LaunchMode.externalApplication),
          ),
        if (r != null)
          ActionChip(avatar: const Icon(Icons.event_available_rounded, size: 16), label: Text(t('Book a free call')), onPressed: () => showLead(context, r)),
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
    final style = ts(14.5, c: me ? p.onPrimary : p.ink, h: 1.45);
    return Align(
      alignment: me ? Alignment.centerRight : Alignment.centerLeft,
      child: Reveal(
        dy: 10,
        child: Container(
          constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * .78),
          margin: const EdgeInsets.only(bottom: 10),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          decoration: BoxDecoration(
            color: me ? p.primary : p.cardHigh,
            borderRadius: BorderRadius.only(topLeft: const Radius.circular(18), topRight: const Radius.circular(18),
                bottomLeft: Radius.circular(me ? 18 : 4), bottomRight: Radius.circular(me ? 4 : 18)),
          ),
          child: animate ? TypeText(text, style: style, charMs: 10) : Text(text, style: style),
        ),
      ),
    );
  }
}

class _Note extends StatelessWidget {
  final String text;
  const _Note({required this.text});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    return Align(
      alignment: Alignment.center,
      child: Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(999), border: Border.all(color: p.line)),
        child: Text(text, style: ts(12, c: p.muted)),
      ),
    );
  }
}

class _ErrorBubble extends StatelessWidget {
  final String text;
  final VoidCallback? onRetry;
  const _ErrorBubble({required this.text, this.onRetry});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    return Align(
      alignment: Alignment.centerLeft,
      child: Container(
        constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * .78),
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.fromLTRB(14, 10, 8, 6),
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(18), border: Border.all(color: p.bad.withValues(alpha: .5))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(text, style: ts(14, c: p.ink, h: 1.45)),
          if (onRetry != null) TextButton.icon(onPressed: onRetry, icon: const Icon(Icons.refresh_rounded, size: 18), label: Text(t('Retry'))),
        ]),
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
        decoration: BoxDecoration(color: p.cardHigh, borderRadius: BorderRadius.circular(18)),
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
