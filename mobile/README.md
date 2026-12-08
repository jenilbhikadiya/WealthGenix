# NJ WealthGenix — mobile app (Flutter)

The website, rebuilt as a native app for Android and iOS. Same features, mobile patterns:
bottom navigation, bottom sheets, swipeable cards, sliders, haptic-style press feedback,
dark and light themes, Material 3.

**Screens:** Home (four ways in + sample investors) · six-step scan · X-Ray report (animated score
gauge, AI summary, KPIs, findings, holdings vs benchmark, allocation, goal, top 3 actions,
what-if simulator, NJ switch ideas, partner) · Ask WealthGenix chat · book a partner call ·
statement upload (PDF or .zip, AI help for wrong documents) · Account Aggregator consent ·
manual entry (funds, shares, IPOs, bonds, FDs, gold) · Family X-Ray · For NJ (live funnel, lead inbox) · Settings.

**Languages:** English, हिन्दी, ગુજરાતી (app text and AI answers).

The app holds no business logic: every number comes from the Spring Boot API in `../backend`.

## Run

```bash
cd backend && mvn spring-boot:run          # API on :8081
cd mobile
flutter pub get
flutter run                                # Android emulator reaches the API at 10.0.2.2:8081
flutter run --dart-define=API_URL=https://your-api.example.com
```

The server URL can also be changed in Settings inside the app.

Web build (used to record the preview video):

```bash
flutter build web --release --no-web-resources-cdn
cd build/web && python3 -m http.server 8090   # open http://localhost:8090/?lang=hi&theme=light
```

## Layout

```
lib/
  core/   api.dart (REST client) · state.dart (app state) · i18n.dart · format.dart (₹ lakh/crore)
  ui/     theme.dart · widgets/common.dart (gauge, donut, count-up, glass cards…) · screens/
assets/   fonts (Sora, Inter, Noto Devanagari/Gujarati) · i18n phrase books · sample statements
```

`assets/i18n/phrases.json` is generated from the website by `backend/scripts/sync-from-web.mjs`.
