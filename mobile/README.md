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
flutter run --flavor nj                    # Android emulator reaches the API at 10.0.2.2:8081
flutter run --flavor nj --dart-define=API_URL=https://your-api.example.com
```

The server URL can also be changed in Settings inside the app (NJ flavor).

On a real phone, `10.0.2.2` and `localhost` do not reach your laptop. Put the phone
on the same Wi-Fi and pass the laptop's LAN address, for example
`flutter run --flavor user --dart-define=API_URL=http://192.168.1.20:8081`
(the user flavor has no server setting, so it needs `API_URL`).

Web build (used to record the preview video):

```bash
flutter build web --release --no-web-resources-cdn
cd build/web && python3 -m http.server 8090   # open http://localhost:8090/?lang=hi&theme=light
```

## Flavors: NJ presentation and real users

| | NJ presentation (`nj`, default) | Real users (`user`) |
|---|---|---|
| Tabs | Home, My X-Ray, For NJ, Settings | Home, My X-Ray, Settings |
| Ways to start | Account Aggregator (mock), Upload CAS, Enter holdings, Family X-Ray | Upload CAS, Enter holdings |
| Sample investors, demo play button, sample statement chips | Yes | No |
| Report business lens (lead type, AUM opportunity) | Yes | No |
| Partner-app lead card after booking a call | Yes | No |
| Settings: demo data, business lens, backend URL, AI status | Yes | No (live data when the server has it, built-in server URL) |
| "demo mode" AI labels | Yes | No |
| Manual form | Demo portfolio pre-filled | One holding to start |
| Android app | `com.njwealth.wealthgenix.njdemo`, "WealthGenix NJ Demo" | `com.njwealth.wealthgenix`, "NJ WealthGenix" |

The flavor is read in `lib/core/flavor.dart`: `--dart-define=FLAVOR` if given,
otherwise Android's `--flavor`, otherwise `nj`.

```bash
# Android (productFlavors in android/app/build.gradle.kts, both install side by side)
flutter run --flavor user
flutter run --flavor nj
flutter build apk --release --flavor user
flutter build appbundle --release --flavor user

# iOS and web (no native flavors there yet): use the define
flutter run -d ios --dart-define=FLAVOR=user
flutter build web --release --no-web-resources-cdn --dart-define=FLAVOR=user
flutter build web --release --no-web-resources-cdn --dart-define=FLAVOR=nj
```

With productFlavors, a plain `flutter run` on Android asks for a flavor: pass
`--flavor nj` or `--flavor user`.

After a statement upload, the found holdings are shown for review; **Confirm and
see my X-Ray** (or **Run X-Ray** on the manual form) runs the scan and opens the
report with the score, AI summary and findings.

## Layout

```
lib/
  core/   api.dart (REST client) · state.dart (app state) · i18n.dart · format.dart (₹ lakh/crore)
  ui/     theme.dart · widgets/common.dart (gauge, donut, count-up, glass cards…) · screens/
assets/   fonts (Sora, Inter, Noto Devanagari/Gujarati) · i18n phrase books · sample statements
```

`assets/i18n/phrases.json` is generated from the website by `backend/scripts/sync-from-web.mjs`.
