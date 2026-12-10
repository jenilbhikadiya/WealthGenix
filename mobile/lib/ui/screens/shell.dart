import 'package:flutter/material.dart';
import '../../core/flavor.dart';
import '../../core/i18n.dart';
import '../../core/state.dart';
import '../widgets/common.dart';
import 'home.dart';
import 'report.dart';
import 'for_nj.dart';
import 'settings.dart';

/// Bottom navigation: Home, My X-Ray, For NJ (NJ flavor only), Settings.
class Shell extends StatelessWidget {
  const Shell({super.key});
  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    final pages = [const HomeScreen(), const ReportTab(), if (isNj) const ForNjScreen(), const SettingsScreen()];
    final tab = s.tab.clamp(0, pages.length - 1);
    return Scaffold(
      body: AuroraBackground(
        child: AnimatedSwitcher(
          duration: const Duration(milliseconds: 300),
          switchInCurve: Curves.easeOutCubic,
          switchOutCurve: Curves.easeInCubic,
          // Material 3 "fade through" between top-level destinations.
          transitionBuilder: (c, a) => FadeTransition(opacity: a, child: ScaleTransition(scale: Tween(begin: .985, end: 1.0).animate(a), child: c)),
          child: KeyedSubtree(key: ValueKey('$tab-${s.lang}'), child: pages[tab]),
        ),
      ),
      bottomNavigationBar: NavigationBar(
        animationDuration: const Duration(milliseconds: 400),
        selectedIndex: tab,
        onDestinationSelected: s.goTab,
        destinations: [
          NavigationDestination(icon: const Icon(Icons.home_outlined), selectedIcon: const Icon(Icons.home_rounded), label: t('Home')),
          NavigationDestination(
              icon: Badge(isLabelVisible: s.report != null, smallSize: 8, child: const Icon(Icons.monitor_heart_outlined)),
              selectedIcon: const Icon(Icons.monitor_heart_rounded), label: t('My X-Ray')),
          if (isNj) NavigationDestination(icon: const Icon(Icons.insights_outlined), selectedIcon: const Icon(Icons.insights_rounded), label: t('For NJ')),
          NavigationDestination(icon: const Icon(Icons.tune_outlined), selectedIcon: const Icon(Icons.tune_rounded), label: t('Settings')),
        ],
      ),
    );
  }
}
