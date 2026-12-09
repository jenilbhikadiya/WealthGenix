import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';
import 'package:http/http.dart' as http;

/// A short, human message for any error from a backend call.
String friendlyError(Object e) {
  if (e is ApiException) return e.message;
  if (e is TimeoutException) return 'The server is taking too long. Check your connection and try again.';
  if (e is http.ClientException) return 'Could not reach the WealthGenix server. Check your connection and try again.';
  return 'Something went wrong. Please try again.';
}

class ApiException implements Exception {
  final String message;
  ApiException(this.message);
  @override
  String toString() => message;
}

/// Client for the Spring Boot backend (backend/, /api/v1).
class Api {
  String baseUrl;
  Api(this.baseUrl);

  Uri _u(String path, [Map<String, String>? q]) => Uri.parse('${baseUrl.replaceAll(RegExp(r'/+$'), '')}/api/v1$path').replace(queryParameters: q);

  Future<Map<String, dynamic>> _decode(http.Response r) async {
    final body = utf8.decode(r.bodyBytes);
    final j = body.isEmpty ? <String, dynamic>{} : jsonDecode(body) as Map<String, dynamic>;
    if (r.statusCode >= 400) throw ApiException(j['error']?.toString() ?? 'Server error ${r.statusCode}');
    return j;
  }

  Future<Map<String, dynamic>> get(String path, [Map<String, String>? q]) async =>
      _decode(await http.get(_u(path, q)).timeout(const Duration(seconds: 30)));

  /// [client]: pass your own http.Client to be able to cancel the call;
  /// closing it aborts the request (the chat's Stop button does this).
  Future<Map<String, dynamic>> post(String path, Map<String, dynamic> body, {Duration timeout = const Duration(seconds: 90), http.Client? client}) async {
    final c = client ?? http.Client();
    try {
      return _decode(await c.post(_u(path), headers: {'Content-Type': 'application/json'}, body: jsonEncode(body)).timeout(timeout));
    } finally {
      if (client == null) c.close();
    }
  }

  Future<Map<String, dynamic>> health() => get('/health');
  Future<Map<String, dynamic>> bootstrap(bool demo) => get('/bootstrap', {'demo': '$demo'});

  /// quickAi: skip the model and get the offline writer's text at once
  /// (the scan's "Show my report now" when the model is slow).
  Future<Map<String, dynamic>> xray({Map<String, dynamic>? input, String? sampleId, required String lang, bool demo = true, bool explain = true, bool quickAi = false, List<dynamic>? funds}) =>
      post('/xray', {'input': ?input, 'sampleId': ?sampleId, 'lang': lang, 'demo': demo, 'explain': explain, 'quickAi': quickAi, 'funds': ?funds});

  Future<Map<String, dynamic>> family(List<Map<String, dynamic>> members, {required String lang, bool demo = true, bool quickAi = false}) =>
      post('/xray/family', {'members': members, 'lang': lang, 'demo': demo, 'quickAi': quickAi});

  Future<Map<String, dynamic>> chat(Map<String, dynamic> analysis, List<Map<String, String>> messages, String lang, {http.Client? client}) =>
      post('/chat', {'analysis': analysis, 'messages': messages, 'lang': lang}, timeout: const Duration(seconds: 75), client: client);

  Future<Map<String, dynamic>> upload(List<(String, Uint8List)> files, {String password = '', required String lang, bool demo = true}) async {
    final req = http.MultipartRequest('POST', _u('/statements'))
      ..fields['password'] = password
      ..fields['lang'] = lang
      ..fields['demo'] = '$demo';
    for (final (name, bytes) in files) {
      req.files.add(http.MultipartFile.fromBytes('files', bytes, filename: name));
    }
    final r = await http.Response.fromStream(await req.send().timeout(const Duration(seconds: 120)));
    return _decode(r);
  }

  Future<Map<String, dynamic>> sampleUpload(String name, String lang, bool demo) =>
      post('/statements/sample/$name?lang=$lang&demo=$demo', {});

  Future<Map<String, dynamic>> lead(Map<String, dynamic> lead) => post('/leads', lead);
  Future<Map<String, dynamic>> leads() => get('/leads');
  Future<Map<String, dynamic>> stats() => get('/stats');
}
