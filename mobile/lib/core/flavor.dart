import 'package:flutter/services.dart' show appFlavor;

/// Build flavor.
///
/// * [Flavor.nj]   NJ presentation: everything, including the For NJ tab, the
///   business lens, Account Aggregator mock, demo shortcuts and server settings.
/// * [Flavor.user] Real users: the investor product only.
///
/// Android: `flutter run --flavor user` (productFlavors in android/app/build.gradle.kts).
/// Web and iOS: `--dart-define=FLAVOR=user`. A --dart-define wins over --flavor.
/// With neither, the app builds the NJ presentation flavor.
enum Flavor { nj, user }

const _defined = String.fromEnvironment('FLAVOR');

Flavor _resolve() {
  final name = (_defined.isNotEmpty ? _defined : (appFlavor ?? 'nj')).toLowerCase();
  return name == 'user' ? Flavor.user : Flavor.nj;
}

final Flavor flavor = _resolve();

/// True in the NJ presentation flavor: show NJ-internal and demo content.
bool get isNj => flavor == Flavor.nj;

/// True in the real-user flavor.
bool get isUser => flavor == Flavor.user;
