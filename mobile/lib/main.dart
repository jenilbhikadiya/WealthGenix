import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'core/flavor.dart';
import 'core/i18n.dart';
import 'core/state.dart';
import 'ui/theme.dart';
import 'ui/screens/shell.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await I18n.load();
  final state = AppState();
  await state.init();
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(statusBarColor: Colors.transparent));
  runApp(WealthGenixApp(state: state));
}

class WealthGenixApp extends StatelessWidget {
  final AppState state;
  const WealthGenixApp({super.key, required this.state});

  @override
  Widget build(BuildContext context) => AppScope(
        state: state,
        child: ListenableBuilder(
          listenable: state,
          builder: (context, _) => MaterialApp(
            title: isNj ? 'NJ WealthGenix (NJ demo)' : 'NJ WealthGenix',
            debugShowCheckedModeBanner: false,
            theme: buildTheme(Brightness.light),
            darkTheme: buildTheme(Brightness.dark),
            themeMode: state.themeMode,
            locale: Locale(state.lang, 'IN'),
            supportedLocales: const [Locale('en', 'IN'), Locale('hi', 'IN'), Locale('gu', 'IN')],
            localizationsDelegates: const [DefaultMaterialLocalizations.delegate, DefaultWidgetsLocalizations.delegate],
            localeResolutionCallback: (_, __) => const Locale('en', 'IN'),
            home: const Shell(),
          ),
        ),
      );
}
