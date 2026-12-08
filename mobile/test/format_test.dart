import 'package:flutter_test/flutter_test.dart';
import 'package:wealthgenix/core/format.dart' as f;

// Money must read the same as on the website (Indian lakh/crore grouping).
void main() {
  test('lakh and crore formatting', () {
    expect(f.rupees(1529000), startsWith('₹15.29 L'));
    expect(f.fmt(24000000), contains('Cr'));
    expect(f.group(1234567), '12,34,567');
  });
  test('initials', () => expect(f.initials('Riya Kapoor'), 'RK'));
}
