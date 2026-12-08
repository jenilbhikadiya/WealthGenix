/// Number formatting shared with the web and backend engines:
/// ₹ amounts in lakh (L) and crore (Cr), en-IN digit grouping below a lakh.
String fmt(num? n) {
  if (n == null) return '0';
  final v = n.round();
  if (v.abs() >= 1e7) return '${_fixed2(v / 1e7)} Cr';
  if (v.abs() >= 1e5) return '${_fixed2(v / 1e5)} L';
  return group(v);
}

String rupees(num? n) => '₹${fmt(n)}';

String _fixed2(double x) {
  var s = x.toStringAsFixed(2);
  if (s.contains('.')) s = s.replaceFirst(RegExp(r'\.?0+$'), '');
  return s;
}

/// Indian digit grouping: 12,34,567.
String group(int v) {
  final sign = v < 0 ? '-' : '';
  final d = v.abs().toString();
  if (d.length <= 3) return sign + d;
  var rest = d.substring(0, d.length - 3);
  final last3 = d.substring(d.length - 3);
  final parts = <String>[];
  while (rest.length > 2) {
    parts.insert(0, rest.substring(rest.length - 2));
    rest = rest.substring(0, rest.length - 2);
  }
  if (rest.isNotEmpty) parts.insert(0, rest);
  return '$sign${parts.join(',')},$last3';
}

/// A number as JavaScript prints it (54 rather than 54.0).
String jsNum(num? n) {
  if (n == null) return '';
  if (n == n.roundToDouble()) return n.round().toString();
  return n.toString();
}

double toD(dynamic v, [double fallback = 0]) {
  if (v is num) return v.toDouble();
  if (v is String) return double.tryParse(v) ?? fallback;
  return fallback;
}

String initials(String name) {
  final w = name.trim().split(RegExp(r'\s+')).where((x) => x.isNotEmpty).map((x) => x[0]).join();
  return w.substring(0, w.length < 2 ? w.length : 2).toUpperCase();
}
