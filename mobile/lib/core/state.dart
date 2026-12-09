import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'api.dart';
import 'flavor.dart';
import 'i18n.dart';

/// One finished X-Ray: what was analysed, the engine's analysis, the AI's
/// explanation and the NJ partner it is routed to.
class Report {
  final Map<String, dynamic> input;
  Map<String, dynamic> analysis;
  Map<String, dynamic> ai;
  final Map<String, dynamic> partner;
  final List<dynamic> funds; // extra fund definitions from a statement upload
  final List<Map<String, String>> chat = [];
  bool leadBooked = false;
  Report(this.input, this.analysis, this.ai, this.partner, [this.funds = const []]);

  Map<String, dynamic> check(String key) =>
      (analysis['checks'] as List).cast<Map<String, dynamic>>().firstWhere((c) => c['key'] == key, orElse: () => {});
  Map<String, dynamic> data(String key) => (check(key)['data'] as Map?)?.cast<String, dynamic>() ?? {};
}

/// Build-time override: flutter run --dart-define=API_URL=https://api.example.com
const _apiUrl = String.fromEnvironment('API_URL');

String defaultBaseUrl() {
  if (_apiUrl.isNotEmpty) return _apiUrl;
  if (kIsWeb) return '${Uri.base.scheme}://${Uri.base.host}:8081';
  if (defaultTargetPlatform == TargetPlatform.android) return 'http://10.0.2.2:8081'; // Android emulator → host machine
  return 'http://localhost:8081';
}

class AppState extends ChangeNotifier {
  late SharedPreferences _prefs;
  late Api api;
  String lang = 'en';
  ThemeMode themeMode = ThemeMode.dark;
  bool demo = isNj; // real users get live data whenever the server has it
  bool lens = isNj; // the NJ business lens only exists in the NJ flavor
  Map<String, dynamic>? boot;
  String? bootError;
  Report? report;
  int tab = 0;

  Future<void> init() async {
    _prefs = await SharedPreferences.getInstance();
    final q = Uri.base.queryParameters;
    lang = q['lang'] ?? _prefs.getString('lang') ?? 'en';
    if (!I18n.langs.contains(lang)) lang = 'en';
    I18n.lang = lang;
    themeMode = (q['theme'] ?? _prefs.getString('theme')) == 'light' ? ThemeMode.light : ThemeMode.dark;
    // Demo data and the server address are NJ-presentation settings; the
    // real-user flavor always uses the built-in server and live data.
    if (isNj) demo = _prefs.getBool('demo') ?? true;
    api = Api(isNj ? (q['api'] ?? _prefs.getString('api') ?? defaultBaseUrl()) : defaultBaseUrl());
    await loadBoot();
  }

  Future<void> loadBoot() async {
    try {
      boot = await api.bootstrap(demo);
      bootError = null;
    } catch (e) {
      bootError = e.toString();
    }
    notifyListeners();
  }

  List<Map<String, dynamic>> get funds => ((boot?['funds'] as List?) ?? []).cast<Map<String, dynamic>>();
  List<Map<String, dynamic>> get samples => ((boot?['samples'] as List?) ?? []).cast<Map<String, dynamic>>();
  Map<String, dynamic> get business => (boot?['business'] as Map?)?.cast<String, dynamic>() ?? {};
  bool get aiLive => (boot?['ai']?['live'] as bool?) ?? false;
  String? get aiModel => boot?['ai']?['model'] as String?;

  Map<String, dynamic>? fund(String? id) => funds.where((f) => f['id'] == id).firstOrNull;

  void setLang(String l) {
    lang = l;
    I18n.lang = l;
    _prefs.setString('lang', l);
    notifyListeners();
  }

  void setTheme(ThemeMode m) {
    themeMode = m;
    _prefs.setString('theme', m == ThemeMode.light ? 'light' : 'dark');
    notifyListeners();
  }

  Future<void> setDemo(bool v) async {
    demo = v;
    _prefs.setBool('demo', v);
    await loadBoot();
  }

  Future<void> setApi(String url) async {
    api.baseUrl = url;
    _prefs.setString('api', url);
    await loadBoot();
  }

  void touch() => notifyListeners();
  void setLens(bool v) { lens = isNj && v; notifyListeners(); }
  void goTab(int i) { tab = i; notifyListeners(); }

  /// Set by the scan screen's "Show my report now": the next run asks the
  /// backend for the offline writer's text instead of waiting for the model.
  bool quickAi = false;
  int _run = 0; // only the newest run may replace the report

  Report _take(int my, Map<String, dynamic> r, [List<dynamic> funds = const []]) {
    final rep = Report((r['input'] as Map).cast<String, dynamic>(), (r['analysis'] as Map).cast<String, dynamic>(),
        (r['ai'] as Map).cast<String, dynamic>(), (r['partner'] as Map).cast<String, dynamic>(), funds);
    if (my == _run) { report = rep; notifyListeners(); } // a slower, older run must not overwrite a newer one
    return rep;
  }

  /// Run an X-Ray on the backend.
  Future<Report> runXray({Map<String, dynamic>? input, String? sampleId, List<dynamic> funds = const []}) async {
    final my = ++_run, quick = quickAi;
    quickAi = false;
    return _take(my, await api.xray(input: input, sampleId: sampleId, lang: lang, demo: demo, funds: funds, quickAi: quick), funds);
  }

  Future<Report> runFamily(List<Map<String, dynamic>> members) async {
    final my = ++_run, quick = quickAi;
    quickAi = false;
    return _take(my, await api.family(members, lang: lang, demo: demo, quickAi: quick));
  }

  /// Rewrite the current report in the chosen language.
  Future<void> retranslate() async {
    final rep = report;
    if (rep == null) return;
    final r = await api.xray(input: rep.input, lang: lang, demo: demo, funds: rep.funds);
    rep.ai = (r['ai'] as Map).cast<String, dynamic>();
    rep.analysis = (r['analysis'] as Map).cast<String, dynamic>();
    notifyListeners();
  }
}

/// Makes the app state available to every widget below it.
class AppScope extends InheritedNotifier<AppState> {
  const AppScope({super.key, required AppState state, required super.child}) : super(notifier: state);
  static AppState of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<AppScope>()!.notifier!;
  static AppState read(BuildContext context) => context.getInheritedWidgetOfExactType<AppScope>()!.notifier!;
}
