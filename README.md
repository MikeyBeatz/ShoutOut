# ShoutOut

ShoutOut je komunitní aplikace pro sdílení časově omezených příspěvků z okolí.
Shouty lze řadit podle vzdálenosti, popularity, konce platnosti nebo sledovaných
autorů. Uživatelé mohou komentovat, odpovídat soukromě, ukládat příspěvky,
sledovat nebo blokovat účty a hlásit obsah.

## Kde začít

- [Aktuální stav](docs/PROJECT_STATUS.md) uvádí ověřená vydání a další krok.
- [TODO](docs/TODO.md) ukazuje priority a postup k MVP. [Backlog](docs/BACKLOG.md)
  obsahuje požadavky. Oba přehledy čerpají ze [společné evidence](docs/PROGRESS.md).
- [Rozcestník dokumentace](docs/README.md) vede k plánům, technickým podkladům
  a [pravidlům údržby](docs/DOCUMENTATION_MAINTENANCE.md).

## Aktuálně podporované platformy

Cílem MVP je web včetně mobilních prohlížečů. Pro vývoj lze použít také
Android. iOS má připravenou konfiguraci Firebase. Sestavení na macOS a test
nativní aplikace na iPhonu zbývají. Windows, macOS a Linux mají pouze základní
kostru Flutteru. [Vydání pro Android a iOS](docs/plans/roadmap/MOBILE_DISTRIBUTION_PLAN.md)
následuje po webovém MVP.

| Prostředí | Firebase projekt | Web |
|---|---|---|
| Vývoj | `shoutout-dev-46c81` | [DEV aplikace](https://shoutout-dev-46c81.web.app) |
| Produkce | `shoutout-production-a1b34` | Prezentace `shoutout-app.eu` a samostatný Hosting `shoutout-go-a1b34` pro budoucí aplikaci `go.shoutout-app.eu` |

Nejprve dokončíme vývoj, optimalizaci a regresní kontroly v DEV. Produkční
vydání aplikace vyžaduje splněnou [startovní bránu](docs/LAUNCH_READINESS.md).

## Technologie

Klient používá Flutter, Dart, Material 3 a Geolocator. Firebase zajišťuje
přihlašování, databázi Firestore, úložiště souborů, Cloud Functions,
App Check a Hosting. Geoapify slouží k vyhledávání adres a určení regionu.

## Požadavky

Pro web potřebujete Flutter podle [pubspec.yaml](pubspec.yaml), Chrome
a Node.js podle [.nvmrc](.nvmrc). Pro Android doplňte Android SDK.
[Instalace a verze nástrojů](docs/operations/SETUP_AND_OPERATIONS.md) zahrnují
také lokální Firebase CLI a Javu 21 pro emulátory.

## První spuštění

Z kořene projektu v PowerShellu připravte web pro vývojový projekt.
Příkaz `prepare` sestaví místní konfiguraci. Spuštěná aplikace komunikuje
se skutečnými službami DEV.

```powershell
flutter doctor
flutter pub get
node tools/web_environment.mjs prepare dev --archive --business-identity=active --registration-protection=compatible --nickname=active
```

Před spuštěním zkontrolujte ve výstupu `prepare` cíl `shoutout-dev-46c81`.
Volby ověřte podle [profilu vývojového webu](docs/operations/WEB_ENVIRONMENTS.md).
Základní spuštění v prohlížeči vynechává našeptávání adres.

```powershell
flutter run -d chrome --dart-define-from-file=build/environments/dev.defines.json
```

Pro Android vyberte zařízení pomocí `flutter devices` a spusťte
`flutter run -d DEVICE_ID` s jeho identifikátorem.

### Geografické regiony

Feed potřebuje známou polohu. Při prvním odmítnutí přístupu uživatel uvidí
výzvu k povolení polohy. Při potížích s obnovením může aplikace použít poslední
známou polohu. Pro osobní publikaci musí zjistit čerstvou polohu.
Business účet publikuje z vybrané pobočky.

Pro našeptávání adres při registraci firmy a správě poboček doplňte
klientskou konfiguraci podle [návodu pro Geoapify](docs/operations/SETUP_AND_OPERATIONS.md)
a [.geoapify.json.example](.geoapify.json.example). Serverová funkce
`enrichShoutGeography` používá pro [určení regionu](docs/plans/GEOGRAPHY_DEV_ROLLOUT.md)
samostatný klíč Geoapify, který do klienta nepatří.

## Firebase a data

Přihlášení používá e-mail a heslo. Firebase Authentication zajišťuje ověření
e-mailu a obnovení hesla. [Google a Apple](docs/plans/SOCIAL_SIGN_IN.md)
jsou v plánu po MVP.

Běžný Shout platí 48 hodin. Základní Business účet je zdarma a nabízí pobočky
i vlastní logo. Administrace umožňuje žádost schválit nebo zamítnout a účet
pozastavit nebo znovu aktivovat. [Prémium](docs/plans/BUSINESS_BRANCH_PREMIUM.md)
se uděluje ručně jednotlivým pobočkám. Umožňuje prodloužit platnost na 3 až 7 dní
a propagovat Shout. [Limity publikování](docs/plans/BUSINESS_BRANCH_PUBLICATION_LIMITS.md)
se vyhodnocují pro každou pobočku zvlášť. Dvě současná místa pro propagaci
sdílí celá firma.

[Moderace](docs/reference/INTERNAL_MODERATION.md) je dostupná přes Profil
nebo na trase `/#/admin`. Přístup závisí na roli a rozsahu oprávnění.
Vazby mezi účty, obsahem, hlášeními a archivem popisuje
[datový model](docs/reference/DATA_MODEL.md). Server v DEV zajišťuje také
[expiraci příspěvků a úklid při mazání účtu](docs/plans/accounts/README.md).

### Firebase App Check

Web používá podle konfigurace reCAPTCHA Enterprise. Android v režimu
`debug` používá ladicího poskytovatele, v režimu `release` Play Integrity. Vynucení
App Check se posuzuje pro každou službu zvlášť na základě metrik.
[Ochrana registrací v DEV](docs/operations/REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-c90-result)
má vlastní serverovou kontrolu.

## Kontroly před commitem

Podle [dopadu změny](docs/operations/TESTING.md#targeted-checks) ověřte
dotčené chování, chybové stavy a přímé návaznosti. Například po úpravě karty
soukromé odpovědi spusťte `flutter test test/private_reply_card_test.dart`.
Pro kontrolu dokumentace slouží `node tools/check_docs.mjs`.

### Bezpečnostní pravidla a lokální emulátor

Při změně oprávnění nebo zápisů ověřte povolené i zamítnuté operace.
Sadu pro [Firestore Rules](firestore.rules) spustíte proti emulátoru
s izolovaným projektem `shoutout-rules-test`.

```powershell
npm --prefix tools ci
npm --prefix functions ci
npm --prefix tools run test:rules
```

## Vývojová testovací data

[Administrační nástroje](tools/README.md) mohou zapisovat do skutečného
vývojového projektu. Před použitím ověřte přesný cíl a schválený rozsah.
JSON s přihlašovacími údaji servisního účtu uchovávejte mimo repozitář.

## Vydávání

Před nasazením ověřte čistý zdroj, úspěšné úplné CI přesného commitu,
odpovídající sestavení a cílové prostředí. Functions, pravidla a indexy
nasazujte jen ve schváleném rozsahu podle [pravidel vydání](docs/operations/RELEASING.md)
a [nákladových omezení](docs/operations/COST_SAFETY.md). Po nasazení ověřte
výsledek. Produkci vydávejte z označeného commitu v `main`.

### Android release podpis

Pro vydání použijte vlastní podpisový klíč a místní `android/key.properties`
podle [šablony](android/key.properties.example). Klíč i přístupové údaje
zálohujte bezpečně mimo repozitář.

## Struktura projektu

- [lib/main.dart](lib/main.dart) inicializuje klienta. [Vstup do aplikace](lib/auth_gate.dart)
  řídí přihlášení a navazující kontroly. Obrazovky jsou v `lib/src/`.
- `functions/` obsahuje serverové operace s účty, obsahem, moderací a údržbou.
  Rozhraní popisuje [architektura](docs/reference/ARCHITECTURE.md).
- `test/` obsahuje testy klienta, `tools/` provozní nástroje a testy pravidel.

## Lokalizace

[Podporované jazyky](lib/l10n/app_localizations.dart) jsou čeština, angličtina,
němčina, polština, slovenština, ukrajinština, vietnamština, italština,
francouzština a esperanto. Při změnách textu zkontrolujte soubory ARB
i doplňkové slovníky v `lib/l10n/`.

## Licence

Projekt používá [licenci MIT](LICENSE).
