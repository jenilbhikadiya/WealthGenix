import 'package:flutter/material.dart';
import '../core/i18n.dart';

/// Brand palette, matched to the website (web/css/styles.css).
class Palette {
  final bool dark;
  const Palette(this.dark);
  Color get bg => dark ? const Color(0xFF050A16) : const Color(0xFFF4F7FB);
  Color get bg2 => dark ? const Color(0xFF0A1428) : const Color(0xFFFFFFFF);
  Color get surface => dark ? const Color(0x0BFFFFFF) : const Color(0x090F172A);
  Color get surface2 => dark ? const Color(0x12FFFFFF) : const Color(0x0F0F172A);
  Color get line => dark ? const Color(0x2494B2E6) : const Color(0x1F0F172A);
  Color get ink => dark ? const Color(0xFFE8EEF8) : const Color(0xFF0B1526);
  Color get muted => dark ? const Color(0xFF8B9BB8) : const Color(0xFF55637A);
  Color get primary => dark ? const Color(0xFF2DD4BF) : const Color(0xFF0D9488);
  Color get primary2 => dark ? const Color(0xFF22B8F0) : const Color(0xFF0284C7);
  Color get accent => dark ? const Color(0xFFF5B942) : const Color(0xFFC27803);
  Color get bad => dark ? const Color(0xFFF87171) : const Color(0xFFDC2626);
  Color get warn => dark ? const Color(0xFFFBBF24) : const Color(0xFFB45309);
  Color get ok => dark ? const Color(0xFF34D399) : const Color(0xFF059669);
  Color get violet => const Color(0xFFA78BFA);
  Color get rose => const Color(0xFFFB7185);
  Color get gold => const Color(0xFFFACC15);
  Color get card => dark ? const Color(0xFF0D1A31) : Colors.white;

  Color scoreColor(num s) => s >= 80 ? ok : s >= 65 ? primary2 : s >= 45 ? warn : bad;
  Color sevColor(String? s) => switch (s) { 'high' => bad, 'medium' => warn, 'low' => primary2, _ => ok };

  LinearGradient get brand => LinearGradient(colors: [primary, primary2]);
  LinearGradient get goldGrad => const LinearGradient(colors: [Color(0xFFFFD36E), Color(0xFFF5A623)]);

  static Palette of(BuildContext c) => Palette(Theme.of(c).brightness == Brightness.dark);
}

const _fallback = ['NotoDeva', 'NotoGuj'];

/// Text style with the variable font's weight axis set to match.
TextStyle ts(double size, {FontWeight w = FontWeight.w400, Color? c, bool head = false, double? h, double? ls}) => TextStyle(
      fontFamily: head ? 'Sora' : 'Inter',
      fontFamilyFallback: _fallback,
      fontSize: size,
      fontWeight: w,
      fontVariations: [FontVariation('wght', w.value.toDouble())],
      color: c,
      height: h,
      // Letter spacing breaks Devanagari/Gujarati conjuncts, so it only applies in English.
      letterSpacing: I18n.lang == 'en' ? ls : null,
    );

ThemeData buildTheme(Brightness b) {
  final p = Palette(b == Brightness.dark);
  final scheme = ColorScheme.fromSeed(seedColor: p.primary, brightness: b).copyWith(
    primary: p.primary,
    secondary: p.primary2,
    tertiary: p.accent,
    surface: p.bg,
    error: p.bad,
    onPrimary: b == Brightness.dark ? const Color(0xFF02141A) : Colors.white,
    onSurface: p.ink,
    outline: p.line,
  );
  TextStyle base(double s, FontWeight w, {bool head = false}) => ts(s, w: w, c: p.ink, head: head);
  return ThemeData(
    useMaterial3: true,
    brightness: b,
    colorScheme: scheme,
    scaffoldBackgroundColor: p.bg,
    fontFamily: 'Inter',
    fontFamilyFallback: _fallback,
    textTheme: TextTheme(
      displaySmall: base(34, FontWeight.w700, head: true),
      headlineMedium: base(26, FontWeight.w700, head: true),
      headlineSmall: base(22, FontWeight.w700, head: true),
      titleLarge: base(19, FontWeight.w700, head: true),
      titleMedium: base(16, FontWeight.w600),
      titleSmall: base(14, FontWeight.w600),
      bodyLarge: base(16, FontWeight.w400),
      bodyMedium: base(14, FontWeight.w400),
      bodySmall: ts(12.5, c: p.muted),
      labelLarge: base(15, FontWeight.w600),
      labelMedium: ts(12.5, w: FontWeight.w600, c: p.muted),
    ),
    appBarTheme: AppBarTheme(backgroundColor: Colors.transparent, elevation: 0, scrolledUnderElevation: 0, foregroundColor: p.ink,
        titleTextStyle: ts(18, w: FontWeight.w700, c: p.ink, head: true), centerTitle: false),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: p.dark ? const Color(0xF0081022) : const Color(0xF2FFFFFF),
      indicatorColor: p.primary.withValues(alpha: .18),
      height: 68,
      labelTextStyle: WidgetStateProperty.resolveWith((s) => ts(12, w: s.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500,
          c: s.contains(WidgetState.selected) ? p.primary : p.muted)),
      iconTheme: WidgetStateProperty.resolveWith((s) => IconThemeData(color: s.contains(WidgetState.selected) ? p.primary : p.muted)),
    ),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(
      minimumSize: const Size(48, 52), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      textStyle: ts(15.5, w: FontWeight.w700), backgroundColor: p.primary, foregroundColor: scheme.onPrimary)),
    outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(
      minimumSize: const Size(48, 48), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      side: BorderSide(color: p.line), foregroundColor: p.ink, textStyle: ts(14.5, w: FontWeight.w600))),
    inputDecorationTheme: InputDecorationTheme(
      filled: true, fillColor: p.dark ? const Color(0x99020814) : Colors.white,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide(color: p.line)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide(color: p.line)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide(color: p.primary, width: 1.6)),
      labelStyle: ts(14, c: p.muted), hintStyle: ts(14, c: p.muted.withValues(alpha: .7)),
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14), isDense: true,
    ),
    chipTheme: ChipThemeData(backgroundColor: p.surface2, side: BorderSide(color: p.line), labelStyle: ts(13, w: FontWeight.w600, c: p.ink),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(30))),
    sliderTheme: SliderThemeData(activeTrackColor: p.primary, thumbColor: p.primary, inactiveTrackColor: p.line, trackHeight: 5,
        overlayColor: p.primary.withValues(alpha: .15)),
    bottomSheetTheme: BottomSheetThemeData(backgroundColor: p.dark ? const Color(0xFF0B1730) : Colors.white, showDragHandle: true,
        shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(28)))),
    snackBarTheme: SnackBarThemeData(behavior: SnackBarBehavior.floating, backgroundColor: p.dark ? const Color(0xFF13233F) : const Color(0xFF0B1526),
        contentTextStyle: ts(14, c: Colors.white), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
    dividerTheme: DividerThemeData(color: p.line, space: 1),
    switchTheme: SwitchThemeData(thumbColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? scheme.onPrimary : p.muted),
        trackColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? p.primary : p.surface2)),
    pageTransitionsTheme: const PageTransitionsTheme(builders: {
      TargetPlatform.android: FadeForwardsPageTransitionsBuilder(),
      TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
    }),
  );
}
