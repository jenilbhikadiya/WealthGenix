import 'dart:convert';
import 'dart:typed_data';
import 'package:http/http.dart' as http;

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

  Future<Map<String, dynamic>> post(String path, Map<String, dynamic> body, {Duration timeout = const Duration(seconds: 90)}) async =>
      _decode(await http.post(_u(path), headers: {'Content-Type': 'application/json'}, body: jsonEncode(body)).timeout(timeout));

  Future<Map<String, dynamic>> health() => get('/health');
  Future<Map<String, dynamic>> bootstrap(bool demo) => get('/bootstrap', {'demo': '$demo'});

  Future<Map<String, dynamic>> xray({Map<String, dynamic>? input, String? sampleId, required String lang, bool demo = true, bool explain = true, List<dynamic>? funds}) =>
      post('/xray', {'input': ?input, 'sampleId': ?sampleId, 'lang': lang, 'demo': demo, 'explain': explain, 'funds': ?funds});

  Future<Map<String, dynamic>> family(List<Map<String, dynamic>> members, {required String lang, bool demo = true}) =>
      post('/xray/family', {'members': members, 'lang': lang, 'demo': demo});

  Future<Map<String, dynamic>> chat(Map<String, dynamic> analysis, List<Map<String, String>> messages, String lang) =>
      post('/chat', {'analysis': analysis, 'messages': messages, 'lang': lang});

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
