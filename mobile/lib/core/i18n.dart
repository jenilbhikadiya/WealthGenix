import 'dart:convert';
import 'package:flutter/services.dart';

/// English, Hindi and Gujarati. UI text is written in English and looked up
/// in the website's phrase book (assets/i18n/phrases.json, generated from
/// web/js/i18n.js), plus app-only phrases in assets/i18n/mobile.json.
/// AI text comes back from the backend already in the chosen language.
class I18n {
  static const langs = ['en', 'hi', 'gu'];
  static const names = {'en': 'English', 'hi': 'हिन्दी', 'gu': 'ગુજરાતી'};
  static const short = {'en': 'EN', 'hi': 'हि', 'gu': 'ગુ'};

  static final Map<String, List<String>> _dict = {};
  static final Map<String, List<String>> _tpl = {};
  static String lang = 'en';

  static Future<void> load() async {
    final p = jsonDecode(await rootBundle.loadString('assets/i18n/phrases.json')) as Map<String, dynamic>;
    final m = jsonDecode(await rootBundle.loadString('assets/i18n/mobile.json')) as Map<String, dynamic>;
    for (final src in [p['dict'] as Map<String, dynamic>, m['dict'] as Map<String, dynamic>]) {
      src.forEach((k, v) => _dict[k] = List<String>.from(v as List));
    }
    for (final src in [p['tpl'] as Map<String, dynamic>, m['tpl'] as Map<String, dynamic>]) {
      src.forEach((k, v) => _tpl[k] = List<String>.from(v as List));
    }
  }

  static String t(String s) {
    if (lang == 'en') return s;
    final e = _dict[s.replaceAll(RegExp(r'\s+'), ' ').trim()];
    if (e == null) return s;
    return e[lang == 'hi' ? 0 : 1];
  }

  static String f(String key, [Map<String, Object?> v = const {}]) {
    final e = _tpl[key];
    if (e == null) return key;
    var s = e[lang == 'en' ? 0 : lang == 'hi' ? 1 : 2];
    if (s.isEmpty) s = e[0];
    s = s.replaceAll(RegExp(r'<[^>]+>'), '');
    return s.replaceAllMapped(RegExp(r'\{(\w+)\}'), (m) => '${v[m[1]] ?? ''}');
  }
}

String t(String s) => I18n.t(s);
String tf(String key, [Map<String, Object?> v = const {}]) => I18n.f(key, v);
