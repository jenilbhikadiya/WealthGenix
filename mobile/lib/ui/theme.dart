import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../core/i18n.dart';

/// Brand palette. Same teal and blue brand as the website, laid out as
/// Material 3 surfaces: a flat background, tonal cards and one accent colour
/// per meaning, instead of the website's glass panels and colour glows.
class Palette {
  final bool dark;
  const Palette(this.dark);

  // Surfaces, from back to front.
  Color get bg => dark ? const Color(0xFF0B111D) : const Color(0xFFF3F6FA);
  Color get bg2 => dark ? const Color(0xFF111827) : const Color(0xFFFFFFFF);
  Color get card => dark ? const Color(0xFF151E2E) : Colors.white;
  Color get cardHigh => dark ? const Color(0xFF1C2639) : const Color(0xFFEEF2F7);
  Color get surface => dark ? const Color(0xFF1A2335) : const Color(0xFFF0F3F8);
  Color get surface2 => dark ? const Color(0xFF232E44) : const Color(0xFFE6EBF2);
  Color get line => dark ? const Color(0xFF263149) : const Color(0xFFE1E6EE);

  // Text.
  Color get ink => dark ? const Color(0xFFE7ECF5) : const Color(0xFF0E1726);
  Color get muted => dark ? const Color(0xFF94A1B8) : const Color(0xFF5A6578);

  // Brand and meaning.
  Color get primary => dark ? const Color(0xFF2DD4BF) : const Color(0xFF0D9488);
  Color get primary2 => dark ? const Color(0xFF38BDF8) : const Color(0xFF0284C7);
  Color get onPrimary => dark ? const Color(0xFF00201C) : Colors.white;
  Color get primaryContainer => dark ? const Color(0xFF0F3A37) : const Color(0xFFD5F5F0);
  Color get onPrimaryContainer => dark ? const Color(0xFFA7F3E8) : const Color(0xFF00413A);
  Color get accent => dark ? const Color(0xFFF5B942) : const Color(0xFFB86E00);
  Color get bad => dark ? const Color(0xFFF87171) : const Color(0xFFDC2626);
  Color get warn => dark ? const Color(0xFFFBBF24) : const Color(0xFFB45309);
  Color get ok => dark ? const Color(0xFF34D399) : const Color(0xFF059669);
  Color get violet => dark ? const Color(0xFFA78BFA) : const Color(0xFF7C3AED);
  Color get rose => dark ? const Color(0xFFFB7185) : const Color(0xFFE11D48);
  Color get gold => dark ? const Color(0xFFFACC15) : const Color(0xFFCA8A04);

  Color scoreColor(num s) => s >= 80 ? ok : s >= 65 ? primary2 : s >= 45 ? warn : bad;
  Color sevColor(String? s) => switch (s) { 'high' => bad, 'medium' => warn, 'low' => primary2, _ => ok };

  LinearGradient get brand => LinearGradient(colors: [primary, primary2]);
  LinearGradient get goldGrad => const LinearGradient(colors: [Color(0xFFFFD36E), Color(0xFFF5A623)]);

  /// The one large brand surface on a screen (home hero, score header).
  LinearGradient get hero => LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: dark ? const [Color(0xFF0E5E58), Color(0xFF0B3F66)] : const [Color(0xFF0D9488), Color(0xFF0369A1)],
      );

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

/// Status and navigation bar colours that match the theme.
SystemUiOverlayStyle overlayStyle(Brightness b) => SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      statusBarIconBrightness: b == Brightness.dark ? Brightness.light : Brightness.dark,
      statusBarBrightness: b,
      systemNavigationBarColor: Palette(b == Brightness.dark).card,
      systemNavigationBarIconBrightness: b == Brightness.dark ? Brightness.light : Brightness.dark,
    );

ThemeData buildTheme(Brightness b) {
  final p = Palette(b == Brightness.dark);
  final scheme = ColorScheme.fromSeed(seedColor: p.primary, brightness: b).copyWith(
    primary: p.primary,
    onPrimary: p.onPrimary,
    primaryContainer: p.primaryContainer,
    onPrimaryContainer: p.onPrimaryContainer,
    secondary: p.primary2,
    tertiary: p.accent,
    surface: p.bg,
    onSurface: p.ink,
    onSurfaceVariant: p.muted,
    surfaceContainerLowest: p.bg,
    surfaceContainerLow: p.card,
    surfaceContainer: p.card,
    surfaceContainerHigh: p.cardHigh,
    surfaceContainerHighest: p.surface2,
    error: p.bad,
    outline: p.line,
    outlineVariant: p.line,
    surfaceTint: Colors.transparent,
  );
  TextStyle base(double s, FontWeight w, {bool head = false, double? h}) => ts(s, w: w, c: p.ink, head: head, h: h);
  final stadium = WidgetStatePropertyAll<OutlinedBorder>(const StadiumBorder());
  return ThemeData(
    useMaterial3: true,
    brightness: b,
    colorScheme: scheme,
    scaffoldBackgroundColor: p.bg,
    canvasColor: p.bg,
    fontFamily: 'Inter',
    fontFamilyFallback: _fallback,
    splashFactory: InkSparkle.splashFactory,
    visualDensity: VisualDensity.standard,
    materialTapTargetSize: MaterialTapTargetSize.padded,
    // Material 3 type scale: Sora for display and headlines, Inter for everything you read.
    textTheme: TextTheme(
      displaySmall: base(34, FontWeight.w700, head: true, h: 1.15),
      headlineLarge: base(30, FontWeight.w700, head: true, h: 1.2),
      headlineMedium: base(26, FontWeight.w700, head: true, h: 1.2),
      headlineSmall: base(22, FontWeight.w700, head: true, h: 1.25),
      titleLarge: base(20, FontWeight.w700, h: 1.3),
      titleMedium: base(16, FontWeight.w600, h: 1.35),
      titleSmall: base(14, FontWeight.w600, h: 1.35),
      bodyLarge: base(16, FontWeight.w400, h: 1.5),
      bodyMedium: base(14, FontWeight.w400, h: 1.45),
      bodySmall: ts(12.5, c: p.muted, h: 1.4),
      labelLarge: base(14, FontWeight.w600),
      labelMedium: ts(12, w: FontWeight.w600, c: p.muted),
      labelSmall: ts(11, w: FontWeight.w600, c: p.muted),
    ),
    appBarTheme: AppBarTheme(
      backgroundColor: p.bg,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      scrolledUnderElevation: 0,
      foregroundColor: p.ink,
      systemOverlayStyle: overlayStyle(b),
      titleTextStyle: ts(20, w: FontWeight.w700, c: p.ink),
      centerTitle: false,
      titleSpacing: 16,
      actionsPadding: const EdgeInsets.only(right: 4),
    ),
    cardTheme: CardThemeData(
      color: p.card,
      elevation: 0,
      margin: EdgeInsets.zero,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20), side: p.dark ? BorderSide.none : BorderSide(color: p.line)),
    ),
    listTileTheme: ListTileThemeData(
      contentPadding: const EdgeInsets.symmetric(horizontal: 16),
      minVerticalPadding: 12,
      iconColor: p.muted,
      titleTextStyle: ts(15.5, w: FontWeight.w600, c: p.ink),
      subtitleTextStyle: ts(13, c: p.muted, h: 1.35),
      leadingAndTrailingTextStyle: ts(13, c: p.muted),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: p.card,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      indicatorColor: p.primaryContainer,
      height: 72,
      labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
      labelTextStyle: WidgetStateProperty.resolveWith((s) => ts(12, w: s.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500,
          c: s.contains(WidgetState.selected) ? p.ink : p.muted)),
      iconTheme: WidgetStateProperty.resolveWith((s) => IconThemeData(size: 24, color: s.contains(WidgetState.selected) ? p.onPrimaryContainer : p.muted)),
    ),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(
      minimumSize: const Size(64, 52), shape: const StadiumBorder(), padding: const EdgeInsets.symmetric(horizontal: 24),
      textStyle: ts(15, w: FontWeight.w700), backgroundColor: p.primary, foregroundColor: p.onPrimary)),
    outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(
      minimumSize: const Size(64, 48), shape: const StadiumBorder(), padding: const EdgeInsets.symmetric(horizontal: 20),
      side: BorderSide(color: p.line, width: 1.2), foregroundColor: p.ink, textStyle: ts(14.5, w: FontWeight.w600))),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(
      minimumSize: const Size(48, 44), shape: const StadiumBorder(), foregroundColor: p.primary, textStyle: ts(14.5, w: FontWeight.w700))),
    iconButtonTheme: IconButtonThemeData(style: IconButton.styleFrom(minimumSize: const Size(48, 48), foregroundColor: p.ink)),
    segmentedButtonTheme: SegmentedButtonThemeData(style: ButtonStyle(
      shape: stadium,
      minimumSize: const WidgetStatePropertyAll(Size(48, 44)),
      side: WidgetStatePropertyAll(BorderSide(color: p.line)),
      textStyle: WidgetStatePropertyAll(ts(14, w: FontWeight.w600)),
      backgroundColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? p.primaryContainer : Colors.transparent),
      foregroundColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? p.onPrimaryContainer : p.ink),
    )),
    floatingActionButtonTheme: FloatingActionButtonThemeData(
      backgroundColor: p.primaryContainer, foregroundColor: p.onPrimaryContainer, elevation: 3, highlightElevation: 4,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
      extendedTextStyle: ts(15, w: FontWeight.w700),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true, fillColor: p.dark ? p.cardHigh : Colors.white,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide(color: p.line)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide(color: p.line)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide(color: p.primary, width: 2)),
      labelStyle: ts(14, c: p.muted), hintStyle: ts(14, c: p.muted.withValues(alpha: .8)),
      floatingLabelStyle: ts(14, w: FontWeight.w600, c: p.primary),
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: p.card, side: BorderSide(color: p.line), labelStyle: ts(13, w: FontWeight.w600, c: p.ink),
      selectedColor: p.primaryContainer, secondaryLabelStyle: ts(13, w: FontWeight.w700, c: p.onPrimaryContainer),
      checkmarkColor: p.onPrimaryContainer, padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
    ),
    sliderTheme: SliderThemeData(activeTrackColor: p.primary, thumbColor: p.primary, inactiveTrackColor: p.surface2, trackHeight: 6,
        overlayColor: p.primary.withValues(alpha: .15)),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: p.primary, linearTrackColor: p.surface2, circularTrackColor: p.surface2),
    bottomSheetTheme: BottomSheetThemeData(backgroundColor: p.card, surfaceTintColor: Colors.transparent, showDragHandle: true,
        dragHandleColor: p.muted.withValues(alpha: .5), dragHandleSize: const Size(36, 4),
        shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(28)))),
    dialogTheme: DialogThemeData(backgroundColor: p.card, surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)), titleTextStyle: ts(20, w: FontWeight.w700, c: p.ink)),
    popupMenuTheme: PopupMenuThemeData(color: p.cardHigh, surfaceTintColor: Colors.transparent, textStyle: ts(14.5, c: p.ink),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
    snackBarTheme: SnackBarThemeData(behavior: SnackBarBehavior.floating, backgroundColor: p.dark ? const Color(0xFFE7ECF5) : const Color(0xFF1B2433),
        contentTextStyle: ts(14, c: p.dark ? const Color(0xFF0E1726) : Colors.white), actionTextColor: p.dark ? const Color(0xFF0D9488) : const Color(0xFF5EEAD4),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
    dividerTheme: DividerThemeData(color: p.line, space: 1, thickness: 1),
    switchTheme: SwitchThemeData(
      thumbColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? p.onPrimary : p.muted),
      trackColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? p.primary : p.surface2),
      trackOutlineColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? Colors.transparent : p.muted.withValues(alpha: .5)),
    ),
    checkboxTheme: CheckboxThemeData(shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(5))),
    pageTransitionsTheme: const PageTransitionsTheme(builders: {
      TargetPlatform.android: PredictiveBackPageTransitionsBuilder(),
      TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
      TargetPlatform.linux: FadeForwardsPageTransitionsBuilder(),
      TargetPlatform.windows: FadeForwardsPageTransitionsBuilder(),
      TargetPlatform.macOS: CupertinoPageTransitionsBuilder(),
    }),
  );
}
