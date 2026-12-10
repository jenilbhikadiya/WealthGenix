import 'dart:typed_data';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import '../../core/api.dart';
import '../../core/flavor.dart';
import '../../core/format.dart';
import '../../core/i18n.dart';
import '../../core/state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'manual.dart';
import 'report.dart' show kindLabel;
import 'scan.dart';

/// Upload CAS: PDFs and/or .zip files. The backend checks every document,
/// reads the holdings statements and asks the AI to explain the rest.
class UploadScreen extends StatefulWidget {
  const UploadScreen({super.key});
  @override
  State<UploadScreen> createState() => _UploadScreenState();
}

class _UploadScreenState extends State<UploadScreen> {
  final _pass = TextEditingController();
  List<(String, Uint8List)> files = [];
  Map<String, dynamic>? res;
  bool busy = false;
  bool obscure = true;

  static const status = {
    'password': 'This PDF is password-protected. Enter its password above.',
    'wrong-password': 'That password did not open the PDF. Try your PAN in capital letters.',
    'unreadable': 'Could not read this PDF.',
    'format': 'Unsupported file type. Upload a PDF statement or a .zip of PDFs.',
    'zip-encrypted': 'This zip is password-protected. Unzip it and upload the PDFs, or zip them again without a password.',
    'zip-corrupt': 'This zip file is damaged or incomplete.',
    'zip-too-many': 'Skipped: the zip holds too many or too large files.',
    'zip-too-big': 'Skipped: the zip holds too many or too large files.',
    'zip-nested': 'Skipped: too many zips inside zips.',
    'zip-empty': 'No PDF statements found in this zip.',
  };

  Future<void> _pick() async {
    final picked = await FilePicker.pickFiles(type: FileType.custom, allowedExtensions: ['pdf', 'zip']);
    if (picked.isEmpty) return;
    final out = <(String, Uint8List)>[];
    for (final f in picked) { out.add((f.name, await f.readAsBytes())); }
    setState(() { files = out; res = null; });
  }

  Future<void> _read({String? sample}) async {
    if (sample == null && files.isEmpty) return toast(context, t('Choose your statement PDF or .zip first'));
    final s = AppScope.read(context);
    if (busy) return; // one read at a time
    setState(() { busy = true; res = null; });
    try {
      final r = sample != null ? await s.api.sampleUpload(sample, s.lang, s.demo) : await s.api.upload(files, password: _pass.text.trim(), lang: s.lang, demo: s.demo);
      if (mounted) setState(() => res = r);
    } catch (e) {
      if (mounted) toast(context, t(friendlyError(e)));
    }
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(t('Upload CAS'))),
      body: ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 40), children: [
        Pressable(
          onTap: _pick,
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: 30, horizontal: 20),
            decoration: BoxDecoration(
              color: p.primary.withValues(alpha: files.isEmpty ? .05 : .1),
              borderRadius: BorderRadius.circular(22),
              border: Border.all(color: p.primary.withValues(alpha: .5), width: 1.4),
            ),
            child: Column(children: [
              Icon(files.isEmpty ? Icons.cloud_upload_rounded : Icons.task_rounded, size: 46, color: p.primary),
              const SizedBox(height: 10),
              Text(files.isEmpty ? t('Tap to choose statement PDFs or a .zip') : files.map((f) => f.$1).join(', '),
                  textAlign: TextAlign.center, style: ts(15, w: FontWeight.w700, c: p.ink)),
              const SizedBox(height: 4),
              Text(t('CAMS / KFintech CAS for mutual funds, NSDL / CDSL CAS for shares, bonds and gold'), textAlign: TextAlign.center, style: ts(12.5, c: p.muted)),
            ]),
          ),
        ),
        const SizedBox(height: 12),
        TextField(controller: _pass, obscureText: obscure, decoration: InputDecoration(labelText: t('PDF password (usually your PAN in capitals)'),
            prefixIcon: const Icon(Icons.lock_outline_rounded),
            suffixIcon: IconButton(onPressed: () => setState(() => obscure = !obscure), icon: Icon(obscure ? Icons.visibility_rounded : Icons.visibility_off_rounded)))),
        const SizedBox(height: 12),
        GradientButton(t('Read statement'), icon: Icons.document_scanner_rounded, busy: busy, onTap: () => _read()),
        if (isNj) ...[const SizedBox(height: 14),
        Text(t('No CAS handy? Try a sample:'), style: ts(13, w: FontWeight.w600, c: p.muted)),
        const SizedBox(height: 8),
        Wrap(spacing: 8, runSpacing: 8, children: [
          ActionChip(avatar: Icon(Icons.picture_as_pdf_rounded, size: 18, color: p.ok), label: Text(t('Sample CAS')), onPressed: busy ? null : () => _read(sample: 'cas')),
          ActionChip(avatar: Icon(Icons.folder_zip_rounded, size: 18, color: p.primary2), label: Text(t('Mixed .zip')), onPressed: busy ? null : () => _read(sample: 'mixed')),
          ActionChip(avatar: Icon(Icons.block_rounded, size: 18, color: p.bad), label: Text(t('Not a statement')), onPressed: busy ? null : () => _read(sample: 'invalid')),
        ])],
        const SizedBox(height: 8),
        Row(children: [
          Icon(Icons.shield_rounded, size: 14, color: p.muted),
          const SizedBox(width: 6),
          Expanded(child: Text(t('Statements are read in memory on NJ servers and never stored. Only the document type and missing fields go to the AI.'), style: ts(11.5, c: p.muted))),
        ]),
        if (res != null) ...[const SizedBox(height: 16), Reveal(child: _Result(res: res!))],
      ]),
    );
  }
}

class _Result extends StatelessWidget {
  final Map<String, dynamic> res;
  const _Result({required this.res});
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final s = AppScope.of(context);
    final holdings = (res['holdings'] as List).cast<Map<String, dynamic>>();
    final docs = (res['docs'] as List).cast<Map<String, dynamic>>();
    final help = (res['help'] as Map?)?.cast<String, dynamic>();
    final funds = (res['funds'] as List?) ?? [];
    final locked = docs.where((d) => '${d['status']}'.contains('password')).toList();
    Map<String, dynamic> strip(Map<String, dynamic> h) => h['kind'] == 'mf'
        ? {'fund': h['fund'], 'invested': h['invested'], 'value': h['value'], 'years': h['years'], if (h['viaNJ'] == true) 'viaNJ': true}
        : {for (final k in ['kind', 'name', 'issuer', 'invested', 'value', 'years', 'viaNJ', 'rate', 'rating', 'maturity']) if (h[k] != null) k: h[k]};
    Map<String, dynamic> input() => {
          'id': 'cas', 'name': (res['investor'] as String?)?.isNotEmpty == true ? res['investor'] : t('Investor'),
          'avatar': initials((res['investor'] as String?)?.isNotEmpty == true ? res['investor'] : 'Investor'), 'age': 35, 'city': '',
          'goal': {'name': t('Retirement corpus'), 'amount': 10000000, 'years': 12}, 'sip': 25000, 'taxSlab': 30, 'taxRegime': 'new',
          'holdings': holdings.map(strip).toList(),
        };
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (holdings.isNotEmpty)
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Icon(Icons.check_circle_rounded, color: p.ok),
              const SizedBox(width: 8),
              Expanded(child: Text(tf('cas.found', {'n': holdings.length, 'v': fmt(res['totalValue'] as num)}), style: ts(16, w: FontWeight.w800, c: p.ink, head: true))),
            ]),
            const SizedBox(height: 4),
            Text([
              if (docs.length > 1) tf('doc.used', {'n': holdings.length, 'd': docs.where((d) => d['status'] == 'ok').length, 't': docs.length}),
              res['source'] ?? 'CAS',
              if (res['asOf'] != null) tf('as.of', {'d': res['asOf']}),
              if ((res['investor'] ?? '').toString().isNotEmpty) res['investor'],
            ].join(' · '), style: ts(12, c: p.muted)),
            const SizedBox(height: 10),
            for (final h in holdings)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 5),
                child: Row(children: [
                  Expanded(child: Text('${h['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(13.5, w: FontWeight.w600, c: p.ink))),
                  if (h['nj'] == true || h['viaNJ'] == true) Padding(padding: const EdgeInsets.only(right: 6), child: Tag('NJ', color: p.ok)),
                  Text(t(kindLabel[h['kind']] ?? ''), style: ts(12, c: p.muted)),
                  const SizedBox(width: 10),
                  Text(rupees(h['value'] as num), style: ts(13.5, w: FontWeight.w700, c: p.ink)),
                ]),
              ),
            if ((res['notes'] as List).contains('cost'))
              Text(t('Your depository statement does not show what you paid for some shares. Edit those in the form for an accurate gain.'), style: ts(12, c: p.muted)),
            const SizedBox(height: 10),
            Text(t('Check these holdings, then confirm to see your X-Ray.'), style: ts(12, c: p.muted)),
            const SizedBox(height: 10),
            Row(children: [
              Expanded(child: OutlinedButton(
                onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => ManualScreen(holdings: holdings.map(strip).toList(), name: res['investor'] as String?, funds: funds))),
                child: Text(t('Edit in the form')))),
              const SizedBox(width: 10),
              Expanded(child: FilledButton(onPressed: () => runAndShow(context, () => s.runXray(input: input(), funds: funds)), child: Text(t('Confirm and see my X-Ray'), textAlign: TextAlign.center))),
            ]),
          ]),
        )
      else
        Glass(
          tint: p.bad.withValues(alpha: .08),
          border: p.bad.withValues(alpha: .4),
          child: Row(children: [
            Icon(Icons.error_outline_rounded, color: p.bad),
            const SizedBox(width: 10),
            Expanded(child: Text(t(locked.isNotEmpty && help == null ? status(locked.first['status']) : 'None of these documents can be used for an X-Ray'), style: ts(14, w: FontWeight.w700, c: p.ink))),
          ]),
        ),
      if (docs.length > 1 || holdings.isEmpty || help != null) ...[
        const SizedBox(height: 12),
        Text(t('Documents checked').toUpperCase(), style: ts(11.5, w: FontWeight.w700, c: p.muted, ls: 1)),
        const SizedBox(height: 6),
        for (final d in docs)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(d['status'] == 'ok' ? Icons.check_circle_rounded : Icons.cancel_rounded, size: 18, color: d['status'] == 'ok' ? p.ok : p.bad),
              const SizedBox(width: 8),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${d['name']}${d['from'] != null ? '  ${tf('doc.inzip', {'z': d['from']})}' : ''}', style: ts(13, w: FontWeight.w600, c: p.ink)),
                Text(d['status'] == 'ok' ? tf('doc.holdings', {'n': d['holdings'], 's': d['source'] ?? 'CAS'}) : d['status'] == 'rejected' ? t('Not used') : t(status(d['status'])),
                    style: ts(12, c: p.muted)),
              ])),
            ]),
          ),
      ],
      if (help != null) ...[
        const SizedBox(height: 12),
        Glass(
          tint: p.primary.withValues(alpha: .07),
          border: p.primary.withValues(alpha: .35),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [Icon(Icons.auto_awesome_rounded, color: p.primary, size: 18), const SizedBox(width: 8), Text(t('WealthGenix AI'), style: ts(13, w: FontWeight.w800, c: p.primary))]),
            const SizedBox(height: 8),
            Text(help['message'] ?? '', style: ts(14, c: p.ink, h: 1.45)),
            const SizedBox(height: 12),
            Text(t('What your document must show'), style: ts(13.5, w: FontWeight.w700, c: p.ink)),
            for (final x in (help['needs'] as List)) Padding(padding: const EdgeInsets.only(top: 4), child: Text('• $x', style: ts(13, c: p.muted))),
            const SizedBox(height: 12),
            Text(t('Upload one of these instead'), style: ts(13.5, w: FontWeight.w700, c: p.ink)),
            for (final x in (help['upload'] as List)) Padding(padding: const EdgeInsets.only(top: 4), child: Text('• $x', style: ts(13, c: p.muted, h: 1.4))),
            const SizedBox(height: 10),
            Text(help['source'] == 'live' ? tf('explained.by', {'m': help['model']}) : t('Explained by WealthGenix AI (demo mode)'), style: ts(11.5, c: p.muted)),
          ]),
        ),
      ],
    ]);
  }

  String status(Object? s) => _UploadScreenState.status[s] ?? 'Could not read this PDF.';
}
