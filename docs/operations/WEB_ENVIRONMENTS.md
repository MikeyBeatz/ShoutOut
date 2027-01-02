# Vývojový a produkční web

<a id="auth-action-dev-jan1"></a>

## Vlastní stránka e-mailových odkazů v DEV · 1. 1. 2027

Projekt a web `shoutout-dev-46c81` dostaly v 01:36:30 UTC verzi
`80093de8f284caac` ze [zdroje `2f30863d94eaeb6f8dbdd35fff47116d7e580213`](https://github.com/MikeyBeatz/ShoutOut/commit/2f30863d94eaeb6f8dbdd35fff47116d7e580213).
Po [zastaveném auditu](REGISTRATION_OBSERVABILITY_2026-12-21.md#pilot-stop-jan1)
bylo od 14:41:32 UTC stejné sestavení pod verzí `4925804cb78161d8`.
Po [dokončeném auditu](REGISTRATION_OBSERVABILITY_2026-12-21.md#pilot-result-jan1)
bylo od 16:11:02 UTC pod verzí `468eb41ab12761c2`.
Po [ověření na iPhonu](REGISTRATION_OBSERVABILITY_2026-12-21.md#safari-business-jan1)
bylo od 18:52:40 UTC znovu nasazené pod verzí `e2ebc91716f3bfd0`.
Po [ověření Auth](REGISTRATION_OBSERVABILITY_2026-12-21.md#auth-result-jan2)
byl návrat pod verzí `08c5e2f14ab64066` potvrzen 2. 1. 2027
v 02:57:20 UTC. Všech 77 veřejných kontrol souhlasilo.
Profil zůstal `dev --archive --business-identity=active --registration-protection=compatible --nickname=active --technical-logs`.
SHA-256 manifestu je `2696d443c2484722ff9b3ad4e0365e47ec7efe3398b5c1472acad12b36f88ba4`.

- [Úplné CI](https://github.com/MikeyBeatz/ShoutOut/actions/runs/53063280679)
  prošlo na druhý pokus se stejným zdrojem. Ověřeno 29 povinných kontrol
  i dokumentace. V prvním pokusu [test souběžného úklidu názvů](../../tools/rules/notification_title_cleanup.integration.test.mjs)
  napočítal 0 místo 5 změn. V místním emulátoru se při jednom ze šesti
  pokusů přerušily obě transakce a všech pět dokumentů zůstalo beze změny.
  V ostatních pěti pokusech uspěl vždy jeden zápis. Původní test i nástroj
  zůstaly beze změny.
- Z 69 souborů sestavení se kromě interního identifikátoru změnil jen
  `auth-action.html`. CLI upozornilo na rovnítka v příkazu před nasazením.
  Kontrola prošla a konfigurace Hostingu se nezměnila. S manifestem se
  shodlo všech 68 veřejných souborů na `web.app`, pět vstupních souborů
  na `firebaseapp.com` i cesta `/auth/action` na obou adresách.
- Chrome při šířce 320 px na vydané stránce bez kódu ve všech deseti
  jazycích zobrazil neplatný požadavek a návrat do aplikace. Formulář
  zůstal skrytý a nevznikl požadavek na služby Auth. [Místní scénáře s kódem](REGISTRATION_AUTH_COMPATIBILITY_2026-12-17.md#action-local-jan1)
  používaly simulované odpovědi. Šablony ani adresa skutečných e-mailů
  se neměnily. Změna se netýká produkce.
- Pro návrat lze znovu vydat [ověřený web `313fcf99b52c958c`](#bug-report-dev-result)
  bez migrace dat. Pro budoucí audit registrací je připravená
  [nová místní dvojice webů](REGISTRATION_OBSERVABILITY_2026-12-21.md#action-baseline-jan1).

<a id="bug-report-dev-result"></a>

## Podpora a přílohy v DEV · 31. 12. 2026

[Zdroj `0324871227846ffaae7ddfa2e114bd2a5a25e89a`](https://github.com/MikeyBeatz/ShoutOut/commit/0324871227846ffaae7ddfa2e114bd2a5a25e89a)
prošel [úplným CI](https://github.com/MikeyBeatz/ShoutOut/actions/runs/53041584901)
na první pokus. Web projektu i site `shoutout-dev-46c81`, verze
`313fcf99b52c958c` z 22:14:01 UTC, používá profil
`dev --archive --business-identity=active --registration-protection=compatible --nickname=active --technical-logs`.
SHA-256 souboru manifestu je `dcae55e9d15c2c0860491bc506d08ee7e6e389d98284e448877da277d2e8905a`.

- Ověřeno 69 souborů sestavení, všech 68 veřejných souborů na
  `web.app` a čtyři vstupní soubory na `firebaseapp.com`. CLI upozornilo
  na rovnítka v příkazu kontroly. Kontrola i následné ověření uspěly.
- [Server a složená pravidla](FIREBASE_STORAGE_SETUP.md#bug-report-dev-result)
  přecházejí na stejnou frontu. U staré otevřené karty je potřeba nově
  načíst web. Předchozí [web `3ca3eb9d05908dbd`](#staff-city-search-dev)
  očekává přímé čtení, které je nyní uzavřené.
- Tomuto vydání odpovídala [místní příprava](REGISTRATION_OBSERVABILITY_2026-12-21.md#support-baseline).
  Žádná změna produkce ani aktivace auditního režimu.

<a id="moderation-case-lock-dev"></a>

## Odmítnutí postihu bez zablokování případu · DEV 31. 12. 2026

[Zdroj `0ede1020a5423a6c3ed94440f245963fe23e111e`](https://github.com/MikeyBeatz/ShoutOut/commit/0ede1020a5423a6c3ed94440f245963fe23e111e)
z větve `fix/moderation-case-lock` prošel [úplným CI 52868423289](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52868423289)
na první pokus se všemi 29 požadovanými kontrolami. Z čisté pracovní kopie
byly v projektu `shoutout-dev-46c81` v `europe-west3` vydány pouze dvě
funkce [rozhodování ve frontě](../plans/MODERATION_QUEUE_COMPLETENESS.md#target-lock-dec31).
Nejprve se aktualizovalo pokračování již zahájených rozhodnutí, po jeho
ověření pak zahájení. Formát rozpracovaných rozhodnutí se nezměnil.

| Funkce | Původní revize a zdroj | Nová revize | Odstavené starší revize |
|---|---|---|---:|
| `stepModerationCaseDecision` | `stepmoderationcasedecision-00003-zuz` · [7fbea3b](https://github.com/MikeyBeatz/ShoutOut/commit/7fbea3bb7e7119573c2b24aefc08cfc204332ebc) | `stepmoderationcasedecision-00004-jol` | 3 |
| `startModerationCaseDecision` | `startmoderationcasedecision-00002-wok` · [68f7908](https://github.com/MikeyBeatz/ShoutOut/commit/68f790855a8094f4b0a3b5901ee1d20e4a6baed7) | `startmoderationcasedecision-00003-jow` | 2 |

- Před vydáním souhlasilo 113 a 106 souborů původních archivů s příslušnými
  zdroji a konfigurací. Při návratu ověřit původní commit a jeho CI pro
  každou funkci zvlášť. Vrátit nejprve zahájení a pak pokračování.
  Návrat nebyl proveden.
- V obou nových archivech souhlasilo všech 127 souborů. Cloud Run potvrdil
  100 % provozu na každé nové revizi a stav `RETIRED` u všech předchozích.
  Obě volání bez přihlášení skončila `401 UNAUTHENTICATED`.
- Zachovány Node 22, CPU 1, 256 MiB, min 0, max 1, souběh 1 a 15 s.
  Archiv, fronta a Business logo zůstaly aktivní, geografie v režimu
  `compatibility` a Business promo aktivní jen u pokračování. Upozornění
  Firebase CLI odpovídalo 11 z 33 exportů bez vazby archivního klíče.
  Obě aktualizované funkce mají nadále ověřený odkaz na verzi 1 a stejná
  oprávnění. Hodnota klíče se nečetla.
- Ostatních 39 funkcí v regionu včetně samostatných `sanctionContent`
  a `revokeSanction` zůstalo na původních revizích. Hosting, pravidla
  Firestore i Storage a plánovače beze změny. Bez zásahu do produkce,
  testovacích účtů či obsahu. [Přihlášený průchod](WEB_REGRESSION_2026-12-13.md#moderation-lock-pilot)
  se posuzuje samostatně.

<a id="staff-city-search-dev"></a>

## Vyhledávání obcí podle hranice kraje · DEV 30. 12. 2026

[Zdroj `0c7116b4bbf722a4ce02672426b81edc53430ecc`](https://github.com/MikeyBeatz/ShoutOut/commit/0c7116b4bbf722a4ce02672426b81edc53430ecc)
z čisté větve `fix/staff-region-search` prošel [úplným CI 52783258873](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52783258873)
v prvním pokusu včetně 29 požadovaných kontrol. Vydán pouze Hosting projektu
a webu `shoutout-dev-46c81`, verze `3ca3eb9d05908dbd` dokončená v 16:13:46 UTC.
[Náhled obcí](WEB_REGRESSION_2026-12-13.md#staff-city-search-dec30)
neměnil role, data, Functions, Rules ani produkci.

- Stejný profil `dev --archive --business-identity=active --registration-protection=compatible --nickname=active --technical-logs`.
  SHA-256 manifestu `32c83c9836cd25d89ca6b673ec1a5ffdf26f3806401da48803b693b176ef47ed`.
  Ze 69 souborů se změnil jen `main.dart.js`. CLI upozornilo na rovnítka
  v parametrech. Kontrola při nasazení i samostatné ověření s explicitním
  projektem prošly. Konfigurace Hostingu je shodná s předchozí verzí.
- Na [web.app](https://shoutout-dev-46c81.web.app/?mvp=0c7116b) odpovídá
  68/68 veřejných souborů a na firebaseapp.com 4/4 kontrolních.
  V izolovaném Chromu při 390 × 844 se v obou motivech načetlo přihlášení
  bez chyb přenosu a neošetřených výjimek. Přihlášený průchod zůstává
  [ke společnému ověření](WEB_REGRESSION_2026-12-13.md#moderation-session-dec30).
- Pro návrat ověřena [předchozí verze `217bea9`](#staff-region-search-dev),
  Hosting `b61a5403d8aa2eed`, včetně manifestu, 69 souborů a porovnání obou
  domén v rozsahu 68 + 4. Místní doklady a záloha jsou v `build/staff-city-search/`.
  Návrat nebyl proveden.

<a id="staff-region-search-dev"></a>

## Nabídka míst v moderaci · DEV 30. 12. 2026

[Zdroj `217bea9fb99bde42ffb69ec39a0d373b8e21e5c8`](https://github.com/MikeyBeatz/ShoutOut/commit/217bea9fb99bde42ffb69ec39a0d373b8e21e5c8)
z čisté větve `fix/staff-region-search` prošel [úplným CI 52758604182](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52758604182)
na první pokus se všemi 29 požadovanými kontrolami. Změna se týká
[vyhledávání a rozložení v sekci Shouty](WEB_REGRESSION_2026-12-13.md#staff-region-search-dec30).
Vydán pouze Hosting projektu a webu `shoutout-dev-46c81`, verze
`b61a5403d8aa2eed` dokončená ve 13:55:32 UTC. Bez změny Functions, Rules,
účtů, působnosti, dat či produkce.

- Profil sestavení zůstal `dev --archive --business-identity=active --registration-protection=compatible --nickname=active --technical-logs`.
  Manifest SHA-256 `192d1ef030d71f42fc46bf310dcf206dad790aa1b37a4db85cff3931a5e3438e`.
  Ze 69 souborů se změnil jen `main.dart.js`. CLI upozornilo na rovnítka
  ve volbách příkazu před vydáním. Kontrola se stejnými volbami prošla
  samostatně i v průběhu nasazení.
- Na [web.app](https://shoutout-dev-46c81.web.app/?mvp=217bea9) souhlasilo
  68/68 veřejných souborů, na firebaseapp.com 4/4 kontrolních. Ověřená
  konfigurace Hostingu se nezměnila. V izolovaném Chromu při 390 × 844 se
  přihlášení ve světlém i tmavém motivu zobrazilo bez chyb přenosu a
  neošetřených výjimek. Uživatel následně potvrdil hledání a upozornil
  na [chybějící Siřejovice](WEB_REGRESSION_2026-12-13.md#staff-city-search-dec30).
- Pro návrat je ověřený [web `9b041d5`](#technical-logs-dev), Hosting
  `b60f2d2538bf039c`. Před vydáním odpovídal jeho manifest a všech 69 místních
  souborů i obě adresy v rozsahu 68 + 4. Místní doklady a záloha jsou
  v `build/staff-region-search/`. Návrat nebyl proveden.

<a id="technical-logs-dev"></a>

## Systémový dohled a náhled polohy v moderaci · DEV 30. 12. 2026

[Zdroj `9b041d560c6730ee06392f800225d2c368097c81`](https://github.com/MikeyBeatz/ShoutOut/commit/9b041d560c6730ee06392f800225d2c368097c81)
z čisté větve `feature/mvp17-regression-evidence` prošel
[úplným CI 52733483884](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52733483884)
na první pokus se všemi 29 požadovanými kontrolami. Krok Firestore Rules
a serverových transakcí trval 5 min 53 s z limitu 6 min. Nastavení CI
se nezměnilo. Projekt i web jsou `shoutout-dev-46c81`.

| Pořadí | Původní stav | Ověřený stav |
|---|---|---|
| Firestore Rules | `25262b0b-5d26-4bb4-988e-378d5e9a4860` | `674a8df4-7c58-4bcb-8d38-5f0b742c325a` |
| `getTechnicalLogPage` | Dosud chyběla | `gettechnicallogpage-00001-juq`, 11:25:55 UTC |
| Hosting | [`f109bb3d01c0ca3c`](#restriction-feedback-dev) | `b60f2d2538bf039c`, sestavení dokončené na Hostingu v 11:26:28 UTC |

- Změna složených Rules je omezená na přístup k chybám a auditům.
  SHA-256 po normalizaci LF je
  `b5ee0073ca00316c0ca2a32edb436d681e44e6239c4ce5bb480a012a27742cea`.
  Přímé čtení chyb a klientské zápisy auditů jsou uzavřené.
- Nová funkce v `europe-west3` odpovídá 127/127 souborům nasazeného ZIPu.
  První revize obsluhuje 100 % provozu této služby. Gen2, Node 22, CPU 1,
  256 MiB, 0–1 instance, souběh 1, limit 15 s. Bez přihlášení a App Check
  vrátila HTTP 401 `UNAUTHENTICATED`. Při zpracování společného balíčku
  CLI upozornilo na vazbu klíče u exportů bez tohoto parametru.
  Na nasazené funkci je ověřen jediný odkaz na `SHOUTOUT_FEED_CURSOR_KEY`
  v1. Oprávnění ke klíči jsou shodná s původním stavem. Hodnotu klíče
  kontrola nečetla. Původních 40 funkcí, Storage Rules a oba plánovače
  se při porovnání nezměnily. Indexy ani TTL se nenasazovaly.
- Do [profilu webu](WEB_REGRESSION_2026-12-13.md#moderation-repair-dec30)
  přibyl pouze `serverTechnicalLogs`. Ze 69 souborů se změnily
  `.last_build_id`, `app-config.json`, `main.dart.js` a písmo Material Icons.
  SHA-256 manifestu je
  `f4ded8721e1524689c57b0fe845d78446f0f1e6070b952f06a5c8675f633dd66`.
  Po vydání souhlasilo 68/68 veřejných souborů na [web.app](https://shoutout-dev-46c81.web.app/?mvp=9b041d5)
  a 4/4 kontrolních souborů na firebaseapp.com. Přihlášení v izolovaném
  Chromu při 390 × 844 ve světlém i tmavém motivu se zobrazilo bez chyb
  přenosu a neošetřených výjimek. [Průchod přihlášených rolí](WEB_REGRESSION_2026-12-13.md#moderation-session-dec30)
  zůstává otevřený. Kontroly vydání nečetly živé chyby.
- Návrat začíná [předchozím webem](#restriction-feedback-dev). Před vydáním
  jeho uložené sestavení a manifest v `build/mvp17-technical-logs/previous/`
  souhlasily se stejnými oběma adresami v rozsahu 68 + 4 souborů.
  Potom vypnout serverovou cestu i její vazbu klíče. Přímý přístup
  ponechat uzavřený, zachovat audity i klíč používaný feedem.

<a id="restriction-feedback-dev"></a>

## Čitelnost omezení tvorby a zprávy při odesílání · DEV 30. 12. 2026

[Zdroj `dfcd9552bbb885c4c74051224b7aacbef2338cce`](https://github.com/MikeyBeatz/ShoutOut/commit/dfcd9552bbb885c4c74051224b7aacbef2338cce)
z čisté větve `fix/content-restriction-feedback` prošel
[úplným CI 52649199365](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52649199365)
včetně všech 29 požadovaných kontrol. Pouze Firebase Hosting projektu
a webu `shoutout-dev-46c81`, vydání `f109bb3d01c0ca3c` v 01:22:35 UTC.

- [Panel aktivního omezení a zpracování chyb](WEB_REGRESSION_2026-12-13.md#restriction-feedback-dec30)
  se změnily na klientovi. Functions, pravidla a konfigurace zůstaly
  beze změny. Ze 69 souborů sestavení se změnil pouze `main.dart.js`.
  SHA-256 manifestu je
  `9759f55bfc4d0153cecdc28d65d2852fa6de528cd7ef10b67914f26dc932ba35`.
- Po vydání souhlasilo 68/68 veřejných souborů na [web.app](https://shoutout-dev-46c81.web.app/?mvp=dfcd955)
  a 4/4 kontrolních souborů na firebaseapp.com. Přihlašovací obrazovka
  v izolovaném Chromu při 390 × 844 se v obou motivech načetla bez chyb
  přenosu a neošetřených výjimek. [Přihlášený průchod](WEB_REGRESSION_2026-12-13.md#sanctions-dev-dec30)
  proběhl na předchozí verzi.
- Pro návrat je ověřený [předchozí web](#nearby-dev) `e5ff6d0552000101`.
  Kopie sestavení a manifestu v `build/restriction-dfcd955/previous/`
  před vydáním souhlasila s oběma adresami v témže rozsahu.

<a id="nearby-dev"></a>

## Poloha nových osobních Shoutů a popisek „V okolí“ · DEV 29. 12. 2026

[Zdroj `f75ae2b1a4b08caa1e5e4cf7880bc363d3205f40`](https://github.com/MikeyBeatz/ShoutOut/commit/f75ae2b1a4b08caa1e5e4cf7880bc363d3205f40)
z čisté větve `feature/shout-nearby-distance` prošel [úplným CI 52621916160](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52621916160)
na první pokus se všemi 29 požadovanými kontrolami. Projekt i web jsou
`shoutout-dev-46c81`. [Chování, hranice a dopad na soukromí](../plans/GEOGRAPHY_MVP_READINESS.md#nearby-dec29).

| Služba | Čas UTC | Předchozí verze | Ověřená verze |
|---|---|---|---|
| createShout | 22:30:52 | `createshout-00019-yoz` | `createshout-00020-piz` |
| Hosting | 22:32:03 | `9170fd4061b6c0aa` | `e5ff6d0552000101` |

- Zdrojový ZIP odpovídá 125/125 souborům balíčku. Nová revize převzala
  100 % provozu, všech 19 starších revizí má stav `RETIRED`. Volání bez
  přihlášení bylo odmítnuté s HTTP 401. Zachována jsou oprávnění služby,
  vazba na archivní klíč v1, přepínače, Node 22 v `europe-west3`, CPU 1,
  256 MiB, 0–1 instance, souběh 1 a limit 15 sekund. Zbývajících 39 funkcí,
  oboje Rules i oba plánovače zůstaly při porovnání beze změny.
- Web zachoval [původní profil](#report-region-dev). Ze 69 souborů sestavení
  se změnil pouze `main.dart.js`. SHA-256 manifestu je
  `964f9a2fa8464eca9b98c4deac786d4ba232f615e7c7c7d9c665d5cbfcf27afe`.
  Shoda obsahu po vydání je 68/68 na [web.app](https://shoutout-dev-46c81.web.app/?mvp=f75ae2b)
  a 4/4 na firebaseapp.com. Přihlášení se v izolovaném Chromu na 390 × 844
  načetlo v obou motivech bez výjimky a chyby přenosu. Při vydání nevznikl
  nový Shout. [Následná publikace v DEV](WEB_REGRESSION_2026-12-13.md#desktop-location-dec30)
  ověřila zaokrouhlení i popisek „V okolí“.
- Ověřené návratové podklady jsou v `build/nearby-f75ae2b/previous/`.
  Pro případný návrat použít [původní funkci](#publikační-limity-poboček--nasazené-a-automaticky-ověřené-v-dev)
  se stávajícími aktivními limity a [předchozí web](#report-region-dev).
  Již zapsaná poloha se návratem nepřepočítá.

<a id="report-region-dev"></a>

## Region hlášení a české kraje · DEV 29. 12. 2026

[Zdroj `fc0a30368638840e2011568871a6b6d1bfbfec07`](https://github.com/MikeyBeatz/ShoutOut/commit/fc0a30368638840e2011568871a6b6d1bfbfec07)
z čisté větve `fix/moderation-report-region` prošel [úplným CI 52540779938](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52540779938)
na první pokus se všemi 29 požadovanými kontrolami. Pouze `shoutout-dev-46c81`.
[Chování a testy převodu](../plans/GEOGRAPHY_MVP_READINESS.md#report-region-dec29).

| Služba | Čas UTC | Předchozí verze | Ověřená verze |
|---|---|---|---|
| enrichShoutGeography | 15:01:10 | `enrichshoutgeography-00001-joy` | `enrichshoutgeography-00002-caf` |
| cleanupOperationReceipts | 15:02:50 | `cleanupoperationreceipts-00023-yiv` | `cleanupoperationreceipts-00024-gej` |
| Hosting | 15:03:41 | `5bb44b8f460c48d4` | `9170fd4061b6c0aa` |

- Oba zdrojové archivy odpovídají připraveným balíčkům (59/59 a 86/86 souborů).
  Cloud Run potvrdil 100 % provozu na nových revizích a ukončení všech starších.
  V `europe-west3` zůstaly Node 22, CPU 1, 256 MiB, 0–1 instance, souběh 1,
  limity 15 a 60 sekund, oprávnění služeb, přepínače a reference na klíč
  Geoapify v1. Ostatních 38 funkcí, oboje Rules a oba minutové plánovače beze změny.
  Údržba v 15:03 a 15:04 UTC hlásila `checked` bez chyb a bez volání Geoapify.
- Sestavení `dev --archive --business-identity=active --registration-protection=compatible --nickname=active`
  zachovalo [předchozí konfiguraci](#staff-access-dev). Ze 69 souborů se změnil
  jen `main.dart.js`. SHA-256 manifestu je `d35912733eaadc7641815c68f657f566f6244a90f93fa3d0af18384be3cd3faf`.
  Po vydání se shodovalo 68/68 souborů na [web.app](https://shoutout-dev-46c81.web.app/?mvp=fc0a303)
  a 4/4 na firebaseapp.com. Izolovaný Chrome při 390 × 844 zobrazil přihlášení
  v obou motivech bez výjimky aplikace či selhání přenosu.
- Předchozí balíčky a protokoly jsou místně v `build/region-fc0a303/`.
  Pro případný návrat jsou ověřené původní zdroje pro [trigger](../plans/GEOGRAPHY_DEV_ROLLOUT.md#dev-rollout-results),
  [údržbu](NICKNAME_GUARD_INTEGRATION.md#dev-activation) a [web](#staff-access-dev).
  Bez přepisu starších záznamů, nových účtů či testovacího obsahu.
  [Geoapify doplnilo `CZ-42`](WEB_REGRESSION_2026-12-13.md#desktop-location-dec30)
  při následném testu. [Průchod frontou](WEB_REGRESSION_2026-12-13.md#moderation-region-dec30)
  potvrdil shodu filtrů s detailem hlášení.

<a id="staff-access-dev"></a>

## Zavření moderace po ztrátě přístupu · 29. 12. 2026

V 01:06:40 UTC byl vydán pouze [web DEV](https://shoutout-dev-46c81.web.app/?mvp=4bbd2c5) na Firebase Hosting.
Projekt i site `shoutout-dev-46c81`, verze `5bb44b8f460c48d4`.
[Zdroj `4bbd2c5299865a681be88286ed932f4cbbcebb17`](https://github.com/MikeyBeatz/ShoutOut/commit/4bbd2c5299865a681be88286ed932f4cbbcebb17) prošel
[úplným CI 52417184396](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52417184396) včetně 29 požadovaných kontrol
(pokus 1). Sestavení z čisté větve `feature/regional-warning-regression`.

- [Přepnutí účtů](WEB_REGRESSION_2026-12-13.md#session-fix-dec28)
  i [pokles oprávnění](WEB_REGRESSION_2026-12-13.md#role-fix-dec29)
  zneplatňují původní dialogy a čekající akce. Služby při těchto
  regresních testech byly simulované.
- Konfigurace zůstala stejná. Z 69 místních souborů se proti
  [předchozí verzi](#app-feedback-dev) změnil pouze `main.dart.js`.
  Po vydání se shodovaly součty 68/68 na web.app a 4/4 na firebaseapp.com.
  V izolovaném Chromu na 390 × 844 se v obou motivech zobrazilo
  přihlášení bez výjimky aplikace. Žádné přihlášení ani změna role.
- SHA-256 manifestu je `edb362a708a4ddc718e1c1cefb49a9452b92cfe34bf7dd428a6f991950eef17c`.
  Protokoly a předchozí sestavení jsou v `build/role-fix-4bbd2c5/`.
  Návrat na `eca227f656cddc0f` by znovu vystavil uživatele riziku
  viditelného dialogu po změně účtu či role. Bez změny Functions,
  pravidel, indexů nebo produkce.

<a id="app-feedback-dev"></a>

## Společné spodní hlášky 28. 12. 2026

V 10:40 UTC byla na webu a v projektu `shoutout-dev-46c81` ověřena verze
`eca227f656cddc0f` ze [zdroje `40068589743f4f071e287ef3dbb5927abde64980`](https://github.com/MikeyBeatz/ShoutOut/commit/40068589743f4f071e287ef3dbb5927abde64980).
[Úplné CI 52272726307](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52272726307) prošlo
na první pokus včetně 29 požadovaných kontrol.

- [Web DEV](https://shoutout-dev-46c81.web.app/?mvp=4006858) používá [společná pravidla hlášek](../reference/ARCHITECTURE.md#app-feedback).
  [Zkouška deseti klepnutí](WEB_REGRESSION_2026-12-13.md#feedback-dec28) proběhla místně s umělým oznámením.
- Oproti [předchozí verzi](#notification-target-dev) se z 69 souborů
  změnil jen `main.dart.js`. Na obou adresách souhlasily součty všech
  kontrolovaných souborů (68/68 na web.app a 4/4 na firebaseapp.com).
- V izolovaném Chromu při rozměrech 390 × 844 se v obou motivech zobrazilo
  přihlášení bez výjimky aplikace. Zkouška proběhla bez zadávání údajů
  a bez přístupu k účtu.
- SHA-256 manifestu je `b2054494392eca87668102835d82b28b5248691f09d7ecc3f7d61f1d2340c573`.
  Místní doklady a návratové sestavení jsou v `build/app-feedback-4006858/`.
- Změnil se pouze Hosting. Návrat na `d581cccd2a383424` by zachoval
  zprávu o nedostupném cíli, ale vrátil by řazení zpráv do fronty
  a samostatný požadavek při každém klepnutí.

<a id="notification-target-dev"></a>

## Odezva po otevření oznámení 28. 12. 2026

V 02:35 UTC byl v projektu a na webu `shoutout-dev-46c81` ověřen
[zdroj `892fbf599334ab06e00dca6f5fcff374e46bb50c`](https://github.com/MikeyBeatz/ShoutOut/commit/892fbf599334ab06e00dca6f5fcff374e46bb50c).
[Úplné CI 52205780460](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52205780460)
prošlo na první pokus včetně 29 požadovaných kontrol. Zůstala stejná
konfigurace a z 69 souborů se změnil jen `main.dart.js`.

- [Web DEV](https://shoutout-dev-46c81.web.app/?mvp=892fbf5) má verzi
  `d581cccd2a383424`. S vydaným sestavením souhlasilo 68/68 veřejných
  souborů na web.app a 4/4 kontrolních na firebaseapp.com.
- SHA-256 manifestu je `a98a0ac337673641672b4c286eeec5f8fde97871cc8358ba13021b2abe8a24ed`.
  Místní doklady jsou v `build/notification-target-892fbf5/`.
- Pro návrat je ověřená [předchozí verze](#notifications-dev)
  `4825a9d3a36e896f`. Zachovala by skrytí názvu, ale u chybějících
  příspěvků by se vrátilo kliknutí bez odezvy. Vydání změnilo pouze
  Hosting. [Výsledek kontrol oznámení](WEB_REGRESSION_2026-12-13.md#notification-dec28).

<a id="notifications-dev"></a>

## Oznámení bez názvu Shoutu 28. 12. 2026

V DEV `shoutout-dev-46c81` byl v 00:52 UTC ověřen
[zdroj `3f3d027e398f5adc1f1551d5fcd020172f790906`](https://github.com/MikeyBeatz/ShoutOut/commit/3f3d027e398f5adc1f1551d5fcd020172f790906).
[Úplné CI 52188701725](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52188701725)
prošlo na třetí pokus na stejném commitu včetně všech 29 požadovaných kroků.
Místní doklady o shodě balíčků, nastavení a provozu jsou v `build/notification-3f3d027/`.

| Funkce | Původní revize | Ověřená revize se 100 % provozu |
|---|---|---|
| `createComment` | `createcomment-00008-qip` | `createcomment-00009-cab` |
| `createPrivateReply` | `createprivatereply-00007-wuh` | `createprivatereply-00008-qoq` |
| `toggleShoutReaction` | `toggleshoutreaction-00013-rig` | `toggleshoutreaction-00014-dar` |
| `toggleCommentReaction` | `togglecommentreaction-00010-zoh` | `togglecommentreaction-00011-yog` |

Každý nasazený archiv odpovídá 125 očekávaným souborům včetně konfigurace.
SHA-256 společného balíčku je `94a72addeae133b22d1b4c6be25c2426a07bb2f2f481296dc02d6c0888fe61a7`.
Všechny dřívější revize mají odstavenou infrastrukturu. Zůstaly původní
provozní účty, oprávnění služeb, verze archivního klíče, Node 22 v
`europe-west3`, CPU 1, 256 MiB, min 0, max 1, souběh 1 a limit 15 s.
Při srovnání před a po se shodovaly revize ostatních 36 funkcí, oba
rozvrhy a pravidla úložiště.

- Firestore Rules `25262b0b-5d26-4bb4-988e-378d5e9a4860` mají po sjednocení konců řádků
  na LF SHA-256 `9165b405c22f91d1bcd5494bc30afc9ab61b698a7cc47aa636c529a3978802bc`.
  Proti sadě `6fcffc7d-fe66-4188-b126-9bdc61895dea` se změnila jen pravidla oznámení.
- [Web DEV](https://shoutout-dev-46c81.web.app/?mvp=3f3d027) má verzi
  `4825a9d3a36e896f`. Souhlasilo 69 místních souborů, 68/68 veřejných
  na web.app a 4/4 kontrolních na firebaseapp.com. SHA-256 manifestu
  `0b69d3f2d7145a4a13363ed7ebdeac713cd735c2a3f52aba52379bacc333acaf`. Profil vydání zůstal stejný.

**Rozsah a návrat.** [Předchozí web](#mvp20-21-dev) `905eeefa4ed0513d`
má ověřenou místní kopii. Přečte záznam bez názvu, ale může stále ukázat
historické názvy. Při vadě klienta zachovat opravené zápisy i pravidla
a vydat opravu. Starší server by znovu ukládal názvy. Návrat ani hromadná
změna uložených dat neproběhly. [Kontrola s přihlášením](WEB_REGRESSION_2026-12-13.md#notification-dec28)
odhalila chybějící odezvu na odstraněný Shout. [Úklid pěti starších kopií](../plans/MVP_21_LEGAL_REVIEW.md#notification-cleanup-dev)
proběhl samostatně ze zdroje `b6d252e` bez dalšího nasazení.

**Dvě zastavení CI.** [První běh](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52188701725/job/161383052068)
v 23:59 UTC odhalil závislost [testu úklidu](../../functions/retention_cleanup.integration.test.js)
na denní době. Přechod o minutu přes půlnoc odstranil celé dva bloky
(`deleted=2`, `pruned=0`). Mimo půlnoc odstranil dvě položky z bloků
(`deleted=0`, `pruned=2`). Emulátor v obou případech potvrdil nulu
zbývajících položek. Pro budoucí opravu testu oddělit obě varianty s pevným
časem. [Druhý běh](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52188701725/job/161392888951)
zastavil zámek emulátoru při [souběžné instalaci ochrany registrací](../../functions/registration_guard_installation.integration.test.js).
Samostatný test prošel. Testy, retence a limity CI se kvůli těmto dvěma
výsledkům neměnily.

<a id="mvp20-21-dev"></a>

## Mé Shouty, moderační důvody a hlášky feedu 27. 12. 2026

V DEV `shoutout-dev-46c81` byl v 22:15 UTC ověřen
[zdroj `b91980a0d4c9d896f60aadcd0783a412113d8ffa`](https://github.com/MikeyBeatz/ShoutOut/commit/b91980a0d4c9d896f60aadcd0783a412113d8ffa).
[Úplné CI 52175507651](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52175507651)
prošlo na první pokus. Před nasazením se ověřila shoda zdroje, pracovní
kopie a obou balíčků. Místní doklady jsou v `build/mvp20-21-b91980a/`.

| Část | Ověřený výsledek |
|---|---|
| `getOwnShouts` v `europe-west3` | `getownshouts-00005-dul` obsluhuje 100 % provozu. Starší revize jsou odstavené. Souhlasilo všech 125 souborů včetně konfigurace. SHA-256 archivu `c05f574efe4514732bb0a9821f6336dd2f06d5603e733d88484fb3ce5239b9f6`. Požadavek bez přihlášení a App Check skončil HTTP 401 bez dat. |
| Provozní nastavení | Node 22, CPU 1, 256 MiB, min 0, max 1, souběh 1, limit 15 s. Ověřené nastavení funkce, přístupy ke službě a Firestore Rules zůstaly stejné. |
| [Web DEV](https://shoutout-dev-46c81.web.app/?mvp=b91980a) | Hosting `905eeefa4ed0513d` se stejným profilem jako [23. 12.](#mvp21-dev). Z manifestu souhlasilo 69 místních souborů, veřejně 68/68 na web.app a 4/4 kontrolních na firebaseapp.com. SHA-256 manifestu `0208fdc456159993a1ec9dca6fffa84f29d2fc98ff764e9f321a921a78b40dfc`. |

**Případný návrat.** Předchozí Hosting `ca34233fa5499dc4` má ověřenou
místní kopii. U funkce `getownshouts-00004-veb` všech 103 porovnaných
modulů odpovídalo `68f7908`. Starý web může přenést interní poznámku
do důvodu a stará funkce může vrátit text po konci historie. Při vadě
zachovat obě ochrany, opravit jen dotčenou část a znovu ověřit
[hraniční časy](../plans/MVP_21_LEGAL_REVIEW.md#owner-history-and-reasons)
a [průchod moderace](WEB_REGRESSION_2026-12-13.md#moderation-privacy-dec27).
Návrat se neprováděl. Přihlášený průchod zůstává otevřený.

<a id="mvp21-dev"></a>

## Platnost veřejného obsahu a ochrana oznamovatelů 23. 12. 2026

[Vydání b5cdaa2](../plans/MVP_21_LEGAL_REVIEW.md#dev-release) na
`shoutout-dev-46c81` má verzi Hostingu `ca34233fa5499dc4`. Zachovává profil
`dev --archive --business-identity=active --registration-protection=compatible --nickname=active`.
Předchozí [web 98d4d3d](#feed-refresh-dev) a jeho manifest byly ověřeny
před změnou. Návrat samotného webu by mohl ponechat už doručený text
na obrazovce po expiraci. Zachovat nové serverové kontroly a Firestore
Rules. Při vadě klienta přednostně opravit aktuální verzi a zopakovat
kontrolu otevřeného detailu i oznámení.

<a id="feed-refresh-dev"></a>

## Obnova feedu 23. 12. 2026

[Vydání 98d4d3d](WEB_REGRESSION_2026-12-13.md#feed-refresh-dec23) na
`shoutout-dev-46c81` má verzi Hostingu `7c0099d23024bd23`. Profil
`dev --archive --business-identity=active --registration-protection=compatible --nickname=active`
zůstal stejný. Pro případ návratu se ověřilo sestavení
[23ed716](WEB_REGRESSION_2026-12-13.md#loading-logo-dev), verze
`b30c0ad962d6d16c`, i čtyři kontrolní soubory na obou adresách.
Návrat webu by obnovil také původní dlouhé čekání na polohu a chybu
souběhu se stránkováním. Změny dat, Functions ani pravidel nejsou potřeba.

<a id="registration-audit-web"></a>

## Kandidát DEV pro audit registrací

Pro [místní porovnání](REGISTRATION_OBSERVABILITY_2026-12-21.md#enforcement-local-jan1)
lze v jedné pracovní kopii připravit oba profily.

```powershell
node tools/web_environment.mjs prepare dev --registration-profile=candidate
node tools/web_environment.mjs prepare dev --registration-profile=rollback
```

V `build/environments/` vzniknou `dev.registration-preload.defines.json`
a `dev.defines.json`. Liší se pouze `registrationRecaptchaPreload`.
Zkratky platí výhradně pro `prepare` a `build` v DEV bez dalších voleb.
Obě sestavení používají stejný výstup i manifest, proto každé spustit
v jiné čisté kopii stejného commitu. Pro kontrolu vydání a nasazení zůstávají
povinné úplné přepínače a důkazy. Běžné sestavení přednačtení samo nezapne.

[První kandidát a návratový web](REGISTRATION_OBSERVABILITY_2026-12-21.md#action-baseline-jan1)
měly stejný zdroj `2f30863`. Kandidát zachovává profil
[nasazeného webu](#auth-action-dev-jan1) včetně `--technical-logs` a přidává
`--registration-preload`. Před pilotem ověřit, že aktuální vydání DEV
stále odpovídá návratové verzi a jejímu manifestu. Při neshodě zastavit
a připravit novou dvojici. Sestavovat v oddělených čistých pracovních
složkách, aby se nepřepsal návratový web ani jeho manifest.
Kontrola vydání i kontrola před nasazením vyžadují přesné úplné CI
a oba přepínače. [Příkazy](REGISTRATION_OBSERVABILITY_2026-12-21.md#audit-release-inputs)
platí jen pro DEV. [Výsledek dočasného vydání a návratu](REGISTRATION_OBSERVABILITY_2026-12-21.md#pilot-stop-jan1).

Pro [druhý průchod](REGISTRATION_OBSERVABILITY_2026-12-21.md#pilot-result-jan1)
po [CI 53157282216](https://github.com/MikeyBeatz/ShoutOut/actions/runs/53157282216)
běžel od 15:58:19 do 16:11:02 UTC 1. 1. 2027 auditní web `dd69ff69a08e5ce7`
ze zdroje `c77d57b83d0007723b076cf75cf0050cc01305ec`. Otisk artefaktu
byl `8c9b65daa6ac9dddde8da28615d214ed1284bb935762c6f93ea6779e1522053d`.
Oproti prvnímu kandidátovi se v obsahu lišil pouze neveřejný `.last_build_id`.
Oproti návratovému profilu se změnilo jediné nastavení `registrationRecaptchaPreload`.
U kandidáta i návratu se ověřil kanál live, konfigurace, 68 souborů na
`web.app`, pět na `firebaseapp.com` a cesta `/auth/action` na obou adresách.

Při [Business registraci v Safari](REGISTRATION_OBSERVABILITY_2026-12-21.md#safari-business-jan1)
od 18:39:47 do 18:52:40 UTC 1. 1. 2027 běžel stejný ověřený artefakt
`c77d57b` jako při druhém průchodu, tentokrát pod verzí `72158737a1fa679f`.
Před změnou, po nasazení i po návratu na `2f30863` prošlo vždy 77 kontrol.
Na `web.app` souhlasilo 68 veřejných souborů a na `firebaseapp.com` pět
vstupních souborů. Na obou adresách souhlasily také cesty `/` a `/auth/action`.
Kanál live se během každé z kontrol nezměnil.

## Jednotné načítání 22. 12. 2026

[Vydání 23ed716](WEB_REGRESSION_2026-12-13.md#loading-logo-dev) na
`shoutout-dev-46c81` mělo verzi Hostingu `b30c0ad962d6d16c`.
Volby `dev --archive --business-identity=active --registration-protection=compatible --nickname=active`
zůstaly stejné. Návrat na `4b2516b` (`cc1e928479b48c4c`) obnoví původní
ukazatele i tlačítko odhlášení při čekání a zachová přenos pro Safari.
Není potřeba měnit data, Functions ani pravidla.

## Čekání na profil při otevření moderace 22. 12. 2026

[Vydání 4b2516b](WEB_REGRESSION_2026-12-13.md#safari-firestore-dev) na
`shoutout-dev-46c81` má verzi Hostingu `cc1e928479b48c4c`.
Volby sestavení zůstaly stejné
`dev --archive --business-identity=active --registration-protection=compatible --nickname=active`.
Návrat webu na `f9d1934` (`1f164b850c468cbc`) vrátí výchozí přenos a staré chování návratu
z moderace. Přímé ověření profilu zůstane dostupné.
Změna nevyžaduje převod dat ani úpravu pravidel.

## Mobilní nabídka moderace 21. 12. 2026

[Ověřené vydání 4f688f5](WEB_REGRESSION_2026-12-13.md#staff-nav-dev)
má na `shoutout-dev-46c81` verzi Hostingu `53502ea2cd27e8a3`.
Předchozí verze `b5bd63e380392cb2` má stejnou konfiguraci.
Při [opravě vstupu](WEB_REGRESSION_2026-12-13.md#staff-entry) zachovat
`dev --archive --business-identity=active --registration-protection=compatible --nickname=active`.

## DEV web po opravě zpráv v dialozích 21. 12. 2026

[Ověřené vydání fcc3720](WEB_REGRESSION_2026-12-13.md#dialog-feedback-dev)
na [shoutout-dev-46c81](https://shoutout-dev-46c81.web.app/?mvp=fcc3720)
má verzi Hostingu `b5bd63e380392cb2`. Předchozí verze `fd71f3f75eff63c0`
z [aktivace přezdívek](NICKNAME_GUARD_INTEGRATION.md#dev-activation)
používá stejné volby sestavení
`dev --archive --business-identity=active --registration-protection=compatible --nickname=active`.

## DEV web po klientských opravách 20. 12. 2026

[`9c7e135`](https://github.com/MikeyBeatz/ShoutOut/commit/9c7e135f643c1f6bfc1611a344537d250384baf6) · [úplné CI 50646441425](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50646441425).
[Potvrzeno v 16:20 UTC](REGISTRATION_GUARD_DEV_2026-12-18.md#c90-client-dev-result)
na `shoutout-dev-46c81`. Hosting `363865e7968b809b` má 68/68 shodných
veřejných souborů včetně konfigurace a hudby. Předchozí Hosting
`ef7de855e2a1eefa` je návratová verze. Obě sestavení používají
`dev --archive --business-identity=active --registration-protection=compatible`.
Vrstva Auth, Functions a pravidla zůstaly při tomto vydání beze změny.

## Aktivní ochrana registrací v DEV od 20. 12. 2026

[6aab1a2](https://github.com/MikeyBeatz/ShoutOut/commit/6aab1a2ffaf98766d731777161e1e2d49c90d144) má [úspěšné úplné CI 50557488016](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50557488016).
[Po předání c90](REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-c90-result)
zůstává v `shoutout-dev-46c81` aktivní vlastní ochrana před vytvořením účtu.

| Vrstva | Ověřeno po konci okna |
|---|---|
| Hosting | `ef7de855e2a1eefa`, 68/68 souborů včetně konfigurace a hudby, serverové přezdívky vypnuté |
| Registrace | `registrationcreateguarddev-00001-qot`, vlastní `beforeCreate` v režimu `enforce`. Nativní e-mailová reCAPTCHA a Auth App Check zůstaly OFF/OFF. |
| Údržba | `accountdeletionrequestcreateddev-00034-cav` a `resumeaccountdeletionjobsdev-00039-cuc`, potvrzený běh minutové úlohy |
| Prostředí | 39 aktivních Functions, ostatní kontrolované funkce, Rules a plánovače zachované |

## Předchozí návrat po testu b43 dne 20. 12. 2026

[Průchod b43](REGISTRATION_GUARD_DEV_2026-12-18.md#platform-client-cloud-47) v
`shoutout-dev-46c81` se zastavil na obecné hlášce. Nevznikl žádný testovací účet.
Dočasná registrační funkce i vazba Auth byly odstraněny. Ověřeno 38 aktivních
funkcí, e-mailová reCAPTCHA a Auth App Check v původním stavu OFF a uzavřený nepoužitý rozsah testu.

| Vrstva | Výsledek |
|---|---|
| Web v testu | 86ad850, [CI 50546063986](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50546063986), verze `ffd15d39572668bf`, 68/68 veřejných souborů |
| Živý web po návratu | 1fc57b0, [CI 50196273109](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50196273109), původní verze `4649c83d389dd72d`, 68/68 veřejných souborů včetně konfigurace a hudby |
| Účtové úlohy | Ověřené revize `accountdeletionrequestcreateddev-00033-vez` a `resumeaccountdeletionjobsdev-00038-wiv` z průchodu b43 |
| Ostatní vrstvy | Přísné porovnání původní verze Hostingu, ostatních funkcí, pravidel a plánovačů prošlo. Serverové přezdívky jsou vypnuté. |

## Dřívější kontroly registrace

[První pozorování obecné hlášky v pokusu da3](REGISTRATION_GUARD_DEV_2026-12-18.md#platform-client-message-mismatch)
tehdy nemělo zachycenou klientskou odpověď. Výsledek b43 neurčuje zpětně přesný tvar odpovědi da3.

**Předchozí pokus19.12.19:27 UTC:** [registrační pilot zastavený na metadatech](REGISTRATION_GUARD_DEV_2026-12-18.md#platform-metadata-stop).
Oba workery3941f16 /úplné CI50478888853 jsou nasazené a potvrzené včetně drain
a maintenance; revize accountdeletionrequestcreateddev-00030-ged a
resumeaccountdeletionjobsdev-00035-mer. Nový registrationCreateGuardDev má
ACTIVE revizi registrationcreateguarddev-00001-xos.39 Functions, Auth hook none,
nativní OFF/OFF, instalace paused/unused a0 nových Auth. Původní stage je pending
a má STOP; úplný úklid zatím není dokončený. Web/Rules/indexy/joby se neměnily.
Schválená úzká oprava čtenáře a kompatibilního úklidu je ve zdroji294964b
z3941f16, bez namespace kódu. Místní kontroly prošly;
[úplné CI50532525197 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50532525197).
Následné skutečné uzavření je doložené výše; tento původní STOP není živá akceptace.

**Skutečný DEV19.12.07:34 SEČ:** [nový pilot uzavřený na Logging429](REGISTRATION_GUARD_DEV_2026-12-18.md#log-recovery-stopped-rate).
Oba workery nasazené z2d3ed8a /úplného CI50407912510 success; source/IAM/prostředky
a drain ověřené. Revize accountdeletionrequestcreateddev-00029-pun a
resumeaccountdeletionjobsdev-00034-zib.38 ACTIVE Functions, Hosting4649c83d389dd72d,
oboje Rules/oba joby a OFF/OFF zachované; žádný hook/endpoint/nový Auth.
Scope paused/retired/nepoužitý, okno uzavřené, dohled zastavený po ověření.
Pozdější čtení07:36 SEČ prokázalo skutečnou maintenance, není to přijetí pilotu.
Předchozí příprava níže už není oprávnění k dalšímu automatickému pokusu.

**Příprava19.12.00:40 SEČ:** [oprava log proof a nové oddělené pokračování](REGISTRATION_GUARD_DEV_2026-12-18.md#log-recovery-preparation-complete)
zdroje2d3ed8a má [úplné CI50407912510 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50407912510),
ověřený release a3 místní balíčky. Pouze čtecí inventura potvrdila stejný
DEV38 ACTIVE Functions, dvě přesné níže uvedené worker revize zdroje dae2480,
Hosting4649c83d389dd72d, Rules/job a OFF/OFF, bez hooku/endpointu. Opravený
dotaz prokázal skutečnou maintenance; oba staré scope retired/nepoužité,
2 adresy volné. Vznikl jen místní log-recovery.json, původních10 souborů
beze změny.0 cloudových zápisů, nasazení, nových účtů či časového okna;
další pilot až s nově připraveným vlastníkem. Níže je poslední skutečné nasazení.

**Skutečný DEV18.12.23:51 SEČ:** [nový pilot uzavřený před klientem](REGISTRATION_GUARD_DEV_2026-12-18.md#followup-stopped-log-proof).
Oba workery nasazené z dae2480 /úplného CI50397093344 success; jejich zdroj,
prostředky/IAM a drain potvrzené. Maintenance log query dostal400 kvůli
výběru polí `jsonPayload`, endpoint/hook nevznikly.38 ACTIVE Functions,
Hosting4649c83d389dd72d, oboje Rules/oba joby a OFF/OFF zachované; nový scope
paused/retired/nepoužitý, okno uzavřené, dohled zastavený,0 nových Auth.
Nové worker revize: accountdeletionrequestcreateddev-00028-hop a
resumeaccountdeletionjobsdev-00033-voj. Následující příprava je před tímto pokusem.

**Příprava18.12.23:35 SEČ:** [nový oddělený registrační pokus](REGISTRATION_GUARD_DEV_2026-12-18.md#followup-preparation-complete)
zdroje dae2480 /[úplného CI50397093344 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50397093344)
má ověřený artefakt/operátor, čtecí inventuru a3 místní instalační balíčky.
DEV zůstává beze změny:38 ACTIVE Functions, Hosting4649c83d389dd72d, stejné
Rules/job, OFF/OFF a bez hooku/endpointu. Starý scope paused/retired/nepoužitý,
obě původní adresy volné. Místní followup nemá časové okno;0 cloudových zápisů
a nových Auth. Aktivace a pilot až s nově připraveným vlastníkem.

**Pilot18.12.21:08 SEČ:** [zastavený před registracemi](REGISTRATION_GUARD_DEV_2026-12-18.md#pilot-stopped-before-client).
Nový scope byl pozastaveně založený a poté retired; okno uzavřené.38 původních
ACTIVE Functions včetně přesných obou workerů, Hosting4649c83d389dd72d, oboje
Rules a oba joby zůstaly zachované; hook/nový endpoint nepřítomné, OFF/OFF.
Žádné nové Auth účty. Následná diagnostika a příprava jsou dokončené výše;
původní příčina prvního ukončení CLI nadále není doložená.

**Aktuální DEV18.12.:** [kompatibilní registrační web](REGISTRATION_GUARD_DEV_2026-12-18.md#dev-result),
zdroj **1fc57b08635bf40306115bfafeca9dc2216b3fcd** /
[úplné CI50196273109 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50196273109).
Hosting **4649c83d389dd72d**,68 veřejných hashů včetně hudby ověřených,
stejná konfigurace.38 Functions/oba joby/oboje Rules a prostředky zachované.
Nový servisní účet/klíč existují, ale guard endpoint ani Auth hook nejsou
zapnuté; nativní OFF/OFF. [Dokončená operátorská příprava](REGISTRATION_GUARD_DEV_2026-12-18.md#dev-preparation-complete)
zdroje **ba97cfff485d85785013dddbc8a76637f71a15bb** /
[úplného CI 50233753792 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50233753792)
potvrzuje všech 7 kroků původního plánu a 3 místní instalační balíčky,
bez nového grantu nebo klíče. Čtení 18.12.07:17 SEČ potvrdilo stejný Hosting,
38 ACTIVE Functions, oba joby, Rules i prostředky. Žádný nový Auth účet,
endpoint, hook nebo časované okno. Aktivace a pilot až s připraveným klientem.
Následující14.12. je předchozí Hosting.

**Nejnovější DEV14.12.:** [registrační příprava](REGISTRATION_PROTECTION_DEV_ROLLOUT.md),
zdroj **a12b7c47207dff126f396e64c66a5f16e83c3392** /
[úplné CI49358324484 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49358324484),
Hosting **84c28ff7331df646**,68 veřejných hashů. Dva nové klientské přepínače,
ostatní konfigurace zachovaná; OFF návrat stejného zdroje připravený. Auth
upgradovaný na IDENTITY_PLATFORM, oba pozorovací režimy OFF. Servisní role
potvrzená po opravě992900c/úplném CI49367987580; generování/upgrade se neopakovaly.
Nový artefakt je veřejně byte-shodný s živým a12b7c4, nebyl potřeba další Hosting
rollout. [Příprava dokončená](REGISTRATION_PROTECTION_DEV_ROLLOUT.md#dev-preparation-complete),
tehdy bez auditu či nových Auth účtů. Následný
[pokus22:15–22:17 SEČ](REGISTRATION_AUDIT_METADATA_2026-12-14.md) se zastavil
před registracemi na výstupních metadatech; oba režimy jsou opět potvrzeně OFF.
Původní journal je STOP, žádný monitor neběží. Vlastník16.12. schválil
[jediné nové pokračování](REGISTRATION_AUDIT_RETRY_2026-12-16.md); d608640 má
úplné CI49889529229 success a všech68 veřejných hashů i konfiguraci shodných
s živým webem. Nový Hosting rollout se neprováděl.
[Pilot16.12. dokončený](REGISTRATION_AUDIT_RETRY_2026-12-16.md#dev-result):
21:44:32–22:14:46 SEČ AUDIT/UNENFORCED, potom automaticky a závěrečným čtením
potvrzené OFF/OFF. Dva nové účty prošly registrací/ověřením a vlastním úklidem,
oba Auth účty již nepřítomné. Osobní reset dokončený po OFF. Žádný monitor
neběží, jednorázová rezervace spotřebovaná; ENFORCE a celé kritérium otevřené.
Všech38 Functions, oba joby a oboje Rules release ověřeně stejné, backend c51fe72.
Následující web61ed8da je předchozí oprava, nikoli aktuální Hosting.

**Aktuální DEV14.12.:** [oprava hlášení účtů a chybových logů](SECURITY_WRITE_REVIEW_2026-12-14.md#dev-result),
zdroj **61ed8da31ddb23f19617f59a534be547773bcdb2** /
[úplné CI49284390688 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49284390688).
Hosting **65562f3983548847**,68+4 veřejných hashů a Firestore Rules
**bcb18188-7c87-4343-b495-ede8456d515d** ověřené. Všech38 Functions, oba joby,
Storage Rules a všechny přepínače jsou zachované; backend zůstává c51fe72.
Návratový web stejného opravného zdroje je připravený místně a zachovává novou
rezervaci limitů. Žádné nové Auth/obsahové fixture nebo změny retence/prostředků.
Ruční prohlídka dialogu bez odeslání je součástí společného odloženého bloku.
Produkční instalace je rozhodnutím vlastníka odložená až po dokončení aplikace
včetně optimalizace a DEV regrese; následující produkční poznámka je místní příprava.

**Místní příprava 14.12.:** [produkční managed profil](PRODUCTION_RUNTIME_PROFILE.md)
má společné klientské/serverové závislosti a testovaný návrat; skutečná
produkční konfigurace zůstává `runtimeProfile: off`. Produkční release kontrola
nově odmítá vypnutý profil. Diagnostický debug build není release kandidát.
[Úplné CI49237307125](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49237307125) zdroje8528554 prošlo včetně emulátorů.
Živý DEV níže se tímto místním balíkem nemění; první produkce ještě není vydaná.

**Aktuální DEV web13.12.:** čitelné popisky identity a regresní balík ze zdroje
**a1e9f49d4c032d938b8daaf597798bce77933db5** / [úplného CI49172092278](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49172092278) success.
Hosting **a53e2f54cf44548c**,68+4 veřejných hashů ověřených.
Konfigurace je přesně shodná s předchozím webem: archiv, pobočkové prémium,
identita, novinky/pohyb i právní verze. Všech38 Functions, Rules a oba joby
jsou zachované; backend zůstává c51fe72. Žádné nové fixture/Auth nebo datové zápisy.
[Důkazy a meze](WEB_REGRESSION_2026-12-13.md#dev-result).
Návratový web d7c53bb92540969c/c55d3ac zůstává připravený; nešlo o nový živý rollback pilot.
Níže je předchozí identitní checkpoint.

**Konečný stav pilotu13.12.:** pět identitních
Functions i web znovu active; Hosting00bd486390eb9de6 má ověřených68+4 hashů,
claimy i opravy zapnuté. Control zůstává active/coverageAudited. Pauza a chybějící
oprava v návratovém webu i opakování původního čekajícího požadavku jsou klientsky
potvrzené. Závěrečné čtení potvrdilo nezměněnou revizi2/audity/potvrzení/claimy.
[Uzavřený pilot a důkazy](../plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#client-pilot-complete).

## První aktivace Business identity – historický výchozí stav pilotu

[Přesný zdroj a důkazy](../plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#dev-result):
c51fe72f5fe40566f0c7db8afd93f5207c0a22e2 / úplné CI49052966778 success,
Hosting d7a59ef39b686f3b,68+4 veřejných hashů. Dva profily mají auditované
vazby/control active; pět vybraných Functions active, všech38 ACTIVE.
Skutečné ZIPy,401 ochrany, RETIRED revize a zachování41 zdrojových záznamů
ověřené. Firestore Rules0476469f-e83d-46a6-9124-1d2cb0f69a22, Storage i oba
joby zachované. Žádné nové Auth nebo obsahové fixture a žádná produkce/main.
Rollback web/artefakty jsou připravené místně; živý klientský návrat a opravy
identity zůstávají na společný pilot. Rutinní rollout se znovu neschvaluje.

## Publikační limity poboček – nasazené a automaticky ověřené v DEV

Každá Business pobočka má vlastních **50 Shoutů za24 hodin a odstup2 minuty**,
bez závislosti na ostatních pobočkách. Běžný účet zůstává50/24h a2 minuty;
dvě promo místa jsou společná pro firmu. Nové konkrétní chyby jsou v10 jazycích.
[Zdroj a důkazy](../plans/BUSINESS_BRANCH_PUBLICATION_LIMITS.md#dev-result):
**cca3c5367ed6293b4dc83faf402c039061e3ccf6**, [úplné CI49005929755](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49005929755) success v obou úlohách.
Jeden index READY; createShout: compatibility createshout-00018-moc → active createshout-00019-yoz
a Hosting **7c4fee13720cc646**, 68+4 veřejných hashů. Skutečné ZIPy,401 ochrany
a RETIRED staré revize ověřené. Ostatních36 Functions, oboje Rules, oba joby
a prostředky zachované.812 klientských testů a všechny serverové/emulátorové
sady prošly; také973 místních testů nástrojů.
A48h/B72h i funkční C/D/E jsou již přijaté a vlastním smazáním v historii;
[závěr a serverové důkazy](../plans/BUSINESS_BRANCH_PUBLICATION_LIMITS.md#functional-pilot-complete).
Obě pobočky jsou bez prémia, čítače po mazání zachované; další ruční test
tohoto pilotu nezbývá. Nevydaná Business identita se do DEV nezahrnula.
Její nová místní integrační větev převzala opravy polohy i kvót; před jakýmkoli
vydáním musí doložit vlastní společný přesný zdroj a úplné CI.

## První povolení polohy – oprava nasazená v DEV a potvrzená vlastníkem

[Oprava a vydání](https://github.com/MikeyBeatz/ShoutOut/blob/56ac3c6069300ae095aba553ed9f662d1d25de38/docs/operations/FEED_LOCATION_STARTUP_2026-12-12.md), zdroj **6ee2bb2bccfa8df75e365ed3ae85d7ef39da78ad**,
[úplné CI48979722063](https://github.com/MikeyBeatz/ShoutOut/actions/runs/48979722063) success v obou úlohách.
Místních806 klientských testů/analýza i prohlížečové regrese v CI prošly.
DEV Hosting **9ab6bfb7c8c29caf**: 68+4 veřejných hashů souhlasí;
všech37 Functions, Firestore/Storage Rules a oba joby proti čtecí kontrole zachované.
Web používá první získanou polohu a rozlišuje odmítnutí/timeout/nedostupnost.
Nebyly vytvořeny fixture/Auth ani změněny termíny, nároky či prostředky serveru.
Vlastník12.12. potvrdil opravu po kontrole prvního startu. Celá samostatná
mobilní/desktopová akceptace polohy zůstává otevřená; nejde o další požadavek
na opakování již přijatého pobočkového pilotu.

**Rozdělení větví:** vydání je z `fix/feed-location-startup`; neobsahuje
neaktivovanou Business identitu. Nová místní integrační větev identity opravu
polohy již převzala; stav společného ověření je v
[aktuálním přehledu](../PROJECT_STATUS.md). Samotné její starší CI opravu nedokládá.


## Historický checkpoint – ruční prémium po pobočkách

Zdroj e48e30e443216e3cb1bcdbc9d21db12504298997 má
[úspěšné úplné CI47673478900](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47673478900).
Hosting **0bac1e9d45633de6**, aktuální Rules **e8a08902-d07f-40e9-bc5d-7ddcb8f37b4f**.
[Oprava čtení poboček](../plans/BUSINESS_BRANCH_PREMIUM.md#admin-branch-read-fix)
je ze zdroje 387f6419e6a51dac755735aaadd3318c1779b91f s úspěšným úplným CI47693644698;
vydaly se pouze Rules. Všech37 Functions, Hosting, Storage Rules a oba joby
zůstaly při opravě zachované. [Dialog i zapnutí pouze Ústí jsou už potvrzené](../plans/BUSINESS_BRANCH_PREMIUM.md#branch-pilot-grant);
publikace a závěr pilotu zůstávají otevřené.
[Ověřený přechod a otevřený pilot](../plans/BUSINESS_BRANCH_PREMIUM.md#dev-result).
Pouze createShout00017-sis a setBusinessPremium00006-maf nově active po pobočkách;
Node22/CPU1/256MiB/min0/max1/concurrency1/15s zachované. Ostatních35 Functions,
Storage Rules012b8e9c-e015-4a63-afac-fe092766a520 a oba joby beze změny.
Skutečné ZIPy,401 ochrany a vyřazení starých revizí doložené pro compatibility,
active, kompatibilní rollback a návrat active. Web má68+4 shodné veřejné hashe.
Původní nároky se nemigrovaly, pobočkové granty ani pilotní Shouty zatím nevznikly.
Živá klientská akceptace a nejvýše dva schválené Shouty zůstávají na společný pilot.
Při návratu nesmí být obnovená globální autorita. Starší web4d8d733 je pouze
pro běžný feed/detail; nepodporuje správu nároků nových poboček.
Main/produkce, Stripe, indexy, retence a prostředky se neměnily.

## Historický checkpoint – maximální vzdálenost v nastavení účtu

Web4d8d733aa4fca4de8f8eb46203cc0b964288bca2 /
[úplné CI47654143682 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47654143682),
Hosting **360471ea8ae4e014**. [Výsledek a ověření](FEED_DISTANCE_SETTINGS_2026-12-06.md#dev-result).
792 Flutter testů, čistá analýza,24 cílených Rules testů a19 souběžných regresí.
Feed nemá ovladač dosahu; Profil → Systém ukládá soukromou preferenci1/3/5/10/20/50 km.
Výchozí50 km, prázdný feed strop nezvyšuje, propagace nejvýše min(limit,20 km).
Firestore Rules **606a325f-5245-414e-9172-d1bee8f6df79**, přesně15 nových řádků;
Storage Rules **012b8e9c-e015-4a63-afac-fe092766a520** zachované.
68 veřejných hashů web.app +4 firebaseapp.com souhlasí; pět nepřihlášených
POST odmítnutých401. Všech37 Functions a oba joby nezměněné, runtime598b87f.
Žádné nové indexy, fixture, Auth účty, obsahové nebo automatické preferenční zápisy.
Vlastník potvrdil kontrolu telefonu bez závady; [rozsah akceptace](FEED_DISTANCE_SETTINGS_2026-12-06.md#phone-accepted).
Samostatný druhý přístroj a skutečná čtečka tím nejsou doložené.
Předchozí Hosting1a3e409b1b1c0810 /web99253cd je datově kompatibilní, ale
uložený osobní strop nepoužívá. Při návratu zachovat nové Rules i preference;
návrat sám nedokládá zachování nové funkce. Main/produkce beze změny.

## Historický checkpoint – mobilní ovládání a přístupnost

Web 99253cd87b34c05918cc823f41754fec24732908 /
[úplné CI 47584932119 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47584932119),
Hosting **1a3e409b1b1c0810**. [Výsledek a ověření](BUSINESS_ACCESSIBILITY_REVIEW_2026-12-06.md#dev-result).
785 Flutter testů; větší dotykové cíle filtrů, reakcí a odpovědí,
zalamování bez zmenšení, čtečkové popisky/stavy a doložený kontrast.
68 veřejných hashů web.app +4 firebaseapp.com souhlasí. `.last_build_id` se nepublikuje.
Všech37 Functions, jejich metadata, Firestore/Storage Rules a oba joby zachované;
runtime nadále598b87f. Žádné obsahové zápisy, nové účty nebo fixture.
Manuální telefonní kontrola je odložená; celé MVP-19 ani startovní brána nejsou uzavřené.
Návrat pouze tohoto webu: bbe4b37 / Hosting8a7ec9e894e88766 se stejným runtime.

## Historický checkpoint – Business promo a ruční prémium

Runtime Functions 598b87fd279ecff71aa37f8be2752a2036dc8f0c /[úplné CI47533217341 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47533217341),
Web bbe4b37ac70f717ab4a4dd879df628cee3ea8ae6 / [úplné CI 47569614951](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47569614951) success, Hosting 8a7ec9e894e88766.
[Oprava zobrazení po publikaci](../plans/BUSINESS_PREMIUM_48H.md#post-publication-dev-result) má 68+5 veřejných hashů a všechny runtime kontroly zachované. [Skutečné důkazy přechodu](../plans/BUSINESS_PREMIUM_48H.md#dev-rollout-results).
Nové publikace pevně48h, ruční Business nárok, prodloužení celkem3–7 dní a
společná propagace. Nová setBusinessPremium +createShout/cleanupOperationReceipts
mají ověřené balíčky, aktivní fázi a ukončené staré/kompatibilní revize.
37 ACTIVE Functions;34 ostatních nezměněných. Min0/max1, concurrency1,256MiB,
15s callables/60s cleanup a oba dosavadní minutové plánovače zachované.
Firestore 13e6f3e0-00bc-45f7-bbcf-39dfeecb0d11, přesně8 nových řádků; Storage 012b8e9c-e015-4a63-afac-fe092766a520 zachované.
68 veřejných souborů +5 druhé domény hashově ověřených,401 Auth ochrany funkční.
.last_build_id se podle původního Hosting ignore seznamu nepublikuje.
Právní verze2026-11-27, archiv, logo, překlady i hra/hudba zachované.

[Rozbalovací propagační karta](../plans/BUSINESS_PREMIUM_48H.md#collapsible-card-dev-result) je nasazená.
Nový formulář začíná sbalený, volby se sbalením zachovají; bez nároku je karta
zamčená. Pro návrat pouze této UI úpravy je zachovaný Hosting 90cb9b1d4975a2b1
se stejným aktivním runtime a s již opravenou obnovou feedu.

Žádné automatické odemčení. [DEV pilot tří Shoutů i úklid jsou dokončené](../plans/BUSINESS_PREMIUM_48H.md#dev-pilot-complete).
Nové Auth účty nevznikly. Publikace A/B/C, rozbalovací karta a vypnutí jsou potvrzené.
TestBusiness má neaktivní prémium revize2. Vlastní A/B/C jsou deleted; historie,
archiv i potvrzení zachované. Původní „Promo carusel“ zůstal aktivní.
Produkce/main a kapacitní projekt se neměnily. Pro návrat samotné opravy po
publikaci stačí předchozí Hosting a3f8c082af30083a se stejným aktivním runtime.
Následující postup se týká návratu celého nového prémiového kontraktu:
Kompatibilní návrat používá balíčky stejného runtime598b87f s fází rollback;
zachová V2 klienty, nároky, archivní čtení i retenci. Dosavadní web7590b3c /
Hosting ebde8d2d04ad0e27 je návratový starší web až po kompatibilním serveru.
Nikdy kvůli návratu neotevírat přímé prémiové zápisy ani nevracet staré Rules.

## Historický DEV checkpoint – oprava startu feedu

Web `b497df23c77bda13e2922f84b2552588c10b1e25` /
[úplné CI 46530957472](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46530957472),
Hosting `ea5d5b3621606b68`. Pouze DEV web; 68 veřejných hashů +5 kontrol druhé
domény ověřených. Všech 36 Functions, Rules, oba joby, control/generace,
existující zdroje a žádosti zachované. Konfigurace, právní verze, jazykový audit
i hra/hudba beze změny. [Důkazy a poslední klientská kontrola](FEED_STARTUP_VISIBILITY_2026-11-30.md).
getFeedPage zůstává aktivní 13c4212 / getfeedpage-00014-zaw. Návrat webu:
f75259b / Hosting d40caca7255e80a8 se známou chybou prvního načtení.


## Historický geografický checkpoint – 29. listopadu 2026

[Dokončený přechod,pilot a úklid](../plans/GEOGRAPHY_DEV_ROLLOUT.md#dev-pilot-complete).
Web68f7908/úplné CI46306410611,Hostingb218143807db4d9e,68 veřejných hashů shodných.
36 ACTIVE Functions:25 původních aktualizováno +1 nový enrichShoutGeography.
Compatibility68f7908,aktivní cleanup/trigger28aa66a/úplné CI46306433947.
Control active4,backfill complete,9 field změn READY bez TTL,secretv1 ve 2 Functions.
Skutečné API/CZ a cache A/B při1 rezervaci,archivní moderace/TestAdmin a restart
klienta ověřené.2 testovací Shouty deleted,0 aktivních; archiv a potvrzení
zachované normálním lhůtám. Žádný další geografický ruční test.
Po pilotu znovu ověřeny zdroje/IAM/prostředky,Rules a oba původní minutové joby.
Hra/hudba zachované. Main/produkce nezměněné. Následující logo snapshot je historický.

## Historický logo checkpoint – 29. listopadu 2026

Aktuální tabulku vrstev určuje [PROJECT_STATUS](../PROJECT_STATUS.md#posledni-overene-nasazeni).
Po [DEV přechodu Business loga F-03](../plans/BUSINESS_LOGO_RUNTIME_READINESS.md#dev-rollout-results)
je po [opravě probliknutí avatara](../plans/BUSINESS_LOGO_RUNTIME_READINESS.md#logo-avatar-placeholder-results)
Hosting **b82a76166649355a**, web **74cf1afdd048417a3e32ff2385f0acf49459c828**,
[úplné CI 46192698961 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46192698961).
68 veřejných hashů + tři z druhého originu ověřené, změnil se jen main.dart.js.
Neutrální načítání a chyba loga s opakováním, bez původního avatara.
Předchozí SDK/CORS oprava 454475a je zachovaná: přesný GET pro oba DEV originy,
původní token A zneplatněný; nyní žádná další CORS/Storage konfigurace nebo upload.
35 ACTIVE Functions/dva minutové joby beze změny; updateBusinessLogo a
cleanupOperationReceipts nadále **978bd726a1baba356c7df04406a77fee1e44ba78**,
úplné CI **46175782152 success**. Rules a index beze změny; control pilotu viz níže.
[DEV pilot je dokončený a uklizený](../plans/BUSINESS_LOGO_RUNTIME_READINESS.md#dev-pilot-complete).
Operátor81e746f /úplné CI46199090891 znovu ověřil nezměněné vrstvy.
Control **active4**, 7 complete potvrzení s původními lhůtami, 0 logo souborů,
obě profilové reference bez loga a vybraná sova zachovaná; journal bez pending/cleanupAt.
Vlastník potvrdil čtení B během paused3 i finální návrat sovy po Ctrl+R.
CAS HTTP412/generace stejná, kvóty bez resetu. Další ruční logo test není otevřený.
Firestore Rules **95af9e6a-63d6-4e07-ae76-43c940c4e0eb**, Storage
**012b8e9c-e015-4a63-afac-fe092766a520**; přesné hashe ověřené.
Zbývajících 33 Functions: 10 ze zdroje 9df1b1b, 21 ze 5435855 a
getFeedPage/getSavedShouts z ec371188, beze změny.
F-04 pilot, archiv/právo 2026-11-27, feed i vydaná hra/hudba zachované.
Produkce/main se neměnily. Návrat F-03 použije připravený kompatibilní serverový
profil; nikdy znovu neotevírá přímé uploady. Schválený návrat active4 klientsky ověřený.

## Historické checkpointy DEV

Následující datované texty dokládají tehdejší stav. Jejich označení
„aktuální“, původní návratové verze a čekající kroky nejsou novým pokynem
k nasazení ani popisem současné archivní konfigurace. Před návratem použít
aktuální kompatibilní archivní profil, který zachová nové čtení a retenční fáze.

**Historický DEV web – stav a historie postihů, 24. listopadu:**
[Přehled a ověření](../MVP_SERVER_PLAN.md#moderation-user-history-ui).
Zdroj **aa43ae18e3ebd0b5ed9a0be77d2c8f00010c6a74**, úplné CI **45491348488 success**,
Hosting **f8f0b0338d6eb03d**. 67 app souborů/8 HTTP kontrol obou domén souhlasí.
Pouze web: Ban/Omezení tvorby, červený aktivní stav, priorita účinných postihů
a skutečný konec po zrušení s původní platností v detailu. Všech 27 Functions,
oba plánovače a Rules beze změny; původních 38 zdrojů/pending žádost zachované.
Fixture active/revize 5, ban už zrušený; závěrečný ruční blok potvrzený,
obě zbývající hlášení serverově vyřešená správnými aktéry. Úklid odložený
kvůli novému nálezu dostupnosti nahlášeného obsahu po smazání zdroje, viz plán.
Návratový web **2edf6b744dcbe95e**. Nezakládat další fixture, produkce/main beze změny.

**Předchozí DEV web – oprava pozastaveného Profilu, 24. listopadu:**
[Nasazení a kontrola opravy](../MVP_SERVER_PLAN.md#business-suspension-ui-repair-results).
Zdroj **3ffe71ade738f3c80cc66c70a0970bb485382052**, úplné CI **45424330633 success**,
Hosting **2edf6b744dcbe95e**; 67 app souborů a osm HTTP kontrol obou domén shodných.
Opravený avatar parser/Profil a čitelné pozastavení s dostupným odhlášením;
po samostatném souhlasu atomicky opraveny jen 3 avatarové hodnoty ve dvou
dokumentech jediného dočasného UID. Serverový zdroj stále **05fc1ed**, všech 27 Functions,
Rules/prostředky/plánovače, původních 38 Shoutů/žádost i pilotní stav suspended/revize 4
beze změny. Žádný nový účet/obsah/postih, main/produkce nezměněné.
Vlastník potvrdil ruční kontrolu opravy včetně odhlášení a krátkého stavu při
publikování. Následná reaktivace je potvrzená active/revize 5; aktuální živý
pilot a jeho sankční důkazy jsou v PROJECT_STATUS. Nezakládat nový seed.

**Předchozí DEV společná moderace a Business, 24. listopadu:**
[Nasazení a technické ověření](../MVP_SERVER_PLAN.md#moderation-business-dev-results).
Zdroj **05fc1eddf51a2594524774b3ea4857d0e6ae2d1b**, úplné CI **45375019177 success**;
Hosting **507c7a0b950b74b2**, Rules **82d8db43-d9e9-4bd1-ba3f-f530fa78da57**.
Tři nové/šest aktualizovaných Functions, celkem 27 ACTIVE; skutečné balíčky,
revize/100 % provozu i web ověřené, původní prostředky a oba plánovače zachované.
DEV serverContentSanctions/serverBusinessReview a obě Rules brány true;
účtová retenční údržba nasazená až po uzavření přímých zápisů.
Živý pilot právě začal jediným novým dočasným Auth účtem po potvrzení
připraveného TestAdmin; akceptace a úklid stále čekají. Produkce a main beze změny.
Nejstarší kompatibilní návratový web po tomto Rules cutoveru je **507c7a0b950b74b2**;
nevracet původní přímé moderační zápisy ani worker bez nových retenčních fází.
Následující datované inventury jsou historické, nikoli aktuální release.

**Předchozí DEV veřejná moderace, 23. listopadu 19:48 SEČ:**
[nasazení, živá akceptace i úklid dokončené](../MVP_SERVER_PLAN.md#moderation-public-dev-complete).
Zdroj **87d6687f17eafa670dcaf115665439bdd5597227** / úplné CI **45238613178 success**;
web **1974e34d52e2945b**, serverPublicReportRemoval true jen DEV.
Nová removeReportedPublicContent **00001-yaw**, cleanup **00008-fal**, prostředky
a 100 % provozu ověřené; oba zdrojové archivy shodné s balíčkem. 67 app souborů,
8 HTTP kontrol a 401 bez Auth/App Check ověřené. Ostatních 22 Functions,
oba plánovače, Rules, 38 původních Shoutů/pending žádost i jejich updateTime
beze změny. Žádná nová fixture/Auth, změna indexů, produkce nebo main.
Pilot dokončený 22:21 SEČ: TestModerator provedl komentář 2 → 1 a potom
Shout, oba audity a 2×POST HTTP 200 / Auth/App Check VALID ověřené. Úklid
odstranil vymezených 5 dokumentů, všech 28 receipts a 26 rate dokumentů
beze změny včetně updateTime, cizí read položky zachované. Manifest cleaned,
znovu neseedovat. Původních 38 zdrojů/pending žádost i provozní konfigurace
zachované. Další ruční test tohoto pilotu není potřeba. Browser host je
nedostupný a Windows UI kontrola zastavila pokus kvůli neověřitelné URL.
Návratový kompatibilní web **565880d4664da7b2**.
Následující datované inventury jsou starší checkpointy.

**Aktuální inventura po závěrečném feed úklidu, 23. listopadu 18:01 SEČ:**
[B4 a finální DEV akceptace uzavřené](../plans/feed/B4_DEV_ROLLOUT.md#feed-final-acceptance-complete).
Uklizeno pouze 50 restartovacích a 3 A/B/C Shouty, 54 read klíčů; zůstává
38 původních zdrojů a pending žádost, všech 21 receipts beze změny.
Žádné nové nasazení: web **565880d4664da7b2** / zdroj **33853a9**, server
nadále **44e07a5**, 23 Functions, oba minutové plánovače, Rules
**3de8f7d8-6658-4b24-951f-043eac8de297**, feed 12/news 6/active beze změny.
Úklidový zdroj **a8d13eb** / úplné CI **45218543240 success** se nenasazoval.
Následující datované počty 91 zdrojů jsou před tímto schváleným úklidem.

**Aktuální DEV společná moderace, 23. listopadu:** [uzavřená akceptace a úklid](../MVP_SERVER_PLAN.md#moderation-basic-dev-complete).
Zdroj 44e07a5d18570ef2fc416d8387ed459bd55dd853 / úplné CI 45196844737 success,
Aktuální Hosting **565880d4664da7b2** z opravného webového zdroje
33853a9d0eb6fca61368217cf053140f5c6f3de4 / úplné CI 45202922410 success;
server zůstal na 44e07a5. Opravená je dostupnost resolve v hlavním panelu,
serverContentReportDecisions true jen DEV.
decideContentReports 00001-yak, cleanup 00007-hoz, account-created 00015-viw,
recovery 00015-huw; prostředky, zdroje a 100 % provozu ověřené. 67 app souborů
a 8 HTTP odpovědí shodných, 401 bez identity/App Check. Celkem 23 Functions;
ostatních 19, oba plánovače, Rules, 91 původních zdrojů a pending žádost zachované.
Pilot **cleaned**: všechny 4 akce správných TestModerator/Admin ověřené,
4×HTTP 200 a Auth/App Check VALID. Nový Shout/komentář/soukromá odpověď,
3 hlášení, clearance a 2 oznámení uklizené, 0 potomků/cloudových read klíčů.
10 receipts a 23 rate dokumentů beze změny, 91 původních zdrojů/pending
žádost zachované. Znovu neseedovat, společný Rules cutover ještě není hotový.
Návratový web b5703cec19978454, produkce/main/Auth beze změny.

**Předchozí DEV soukromá moderace, 23. listopadu:** [uzavřená akceptace a úklid](../MVP_SERVER_PLAN.md#moderation-private-dev-complete).
Zdroj **0fa2774be634db27013e37ca511e8523c6a9f7c7**, success úplné CI **45147594322**.
Hosting **b5703cec19978454**, serverPrivateReportRemoval true pouze DEV;
nová callable **removereportedprivatereply-00001-zec**, cleanup **00006-lum**,
schválené prostředky/100 % provozu. Celkem 22 Functions, ostatních 20 a oba
minutové plánovače zachované, 67 app souborů a 8 HTTP odpovědí odpovídá artefaktu.
Samostatné Rules ze zdroje **40e127ff52f076b912179427c932a908da62d162** / success
úplné CI **45164557897**: **3de8f7d8-6658-4b24-951f-043eac8de297**.
Shoda zdroje a 16/16 serverových simulací vydané verze ověřené; managed
přímé private delete/contentRemoved uzavřené. Pilot TestAdmin vlastník přijal,
vymezená data uklizená, 5 potvrzení ponechaných +7 dní; původních 91 zdrojů
a pending žádost zachované. Regionální živý průchod se tím netvrdí.
Návratový ruleset **e16b7a3d…59271**; starší raw-delete web lze vrátit až po
odpovídajícím rollbacku Rules. Produkce/main/Auth beze změny.

**Předchozí DEV web a vlastní soukromé mazání, 23. listopadu:** [uzavřená akceptace a úklid](../MVP_SERVER_PLAN.md#private-deletion-dev-complete).
Zdroj 9c2e121706ea824d10282f06c778249b9b4a0f05, success úplné CI 45096691292.
Hosting **813f34b7555e272a**, serverPrivateReplyDeletion true; 67 veřejných app
souborů a 8 HTTP kontrol shodných s artefaktem. Nová deletePrivateReply
**deleteprivatereply-00001-koz**, cleanupOperationReceipts **00005-goh**, obě
100 % provozu, schválené prostředky. Ostatních 19 Functions, oba minutové
Scheduler joby, feed 12/news 6/active, všech 91 zdrojů a původní žádosti zachované.
Rules **e16b7a3d-f363-499c-ad40-262471059271** ze zdroje **9fee32e** /
samostatné úplné CI **45098775591 success** jsou nasazené, přesná shoda ověřena.
Oba účty prošly skutečným UI/callable mazáním s Auth/App Check VALID;
8/8 scénářů nad vydaným Rules zdrojem ověřil oficiální simulátor, nikoli
autentizovaný HTTP DELETE z klienta. Pilot uklizený: 1 Shout, 2 notifikace,
1 cloudový read klíč; 5 potvrzení ponecháno do +7 dní, žádné Auth změny.
Manifest je cleaned, znovu neseedovat. Kompatibilní návratový web
813f34b7555e272a, návratový ruleset 476d216c…a3e9. Starší web bez gateway
samostatně po cutoveru nevracet. Produkce/main beze změny;
odložený pohybový test a jeho úklid nadále otevřené.

**Předchozí DEV web – pořadí při pohybu 23. listopadu:** [důkazy a čekající kontrola](../plans/feed/B4_DEV_ROLLOUT.md#movement-order).
Zdroj **af4c3aa06fc65b7d429497cca73817d2d4529be2**, success úplné CI **45085601243**,
Hosting **37b697da10fbb5b1**. Shoda 67 app souborů a 8 HTTP odpovědí obou domén.
Všech 20 Functions zachováno včetně getFeedPage **getfeedpage-00007-moc**;
Rules 476d216c…a3e9, prostředky, plánovače, feed 12/news 6/active beze změny.
Čerstvá inventura 91 zdrojů / 38 původních a pending žádost zachované; žádné
nové fixture/Auth ani datové zápisy. Ruční řazení/kotva a úklid zůstávají
otevřené. Návratový web **2d6ae9af70840b03**, uložený původní manifest v
build/feed-movement-order-rollback-manifest.json. Produkce/main se neměnily.

**Předchozí DEV web a reader – pohyb 22. listopadu:** [důkazy a čekající akceptace](../plans/feed/B4_DEV_ROLLOUT.md#movement-integration).
Zdroj 78d6a3f3d5bbf80df7c31bebc92ea4fe45a6df88, success úplné CI 45077814590,
Hosting **2d6ae9af70840b03**, getFeedPage **getfeedpage-00007-moc**, 100 % provozu.
67 shodných app souborů / 8 HTTP kontrol. Ostatních 19 Functions, Rules,
prostředky a plánovače zachované. Feed 12 / news 6/active; DEV pohyb zapnutý,
produkční flag false a produkce nenasazená. Ruční UI akceptace čeká.
Návratový kompatibilní web **6762922852bede94**; zachovat serverové protokoly,
generace i místní fronty. Operátorský čistý checkout je
build/feed-movement-release-47720ec, skutečný HEAD **78d6a3f** (název složky není SHA důkaz).

**Předchozí DEV web a reader – obnova po pauze 22. listopadu:** [důkazy](../plans/feed/B4_DEV_ROLLOUT.md#news-pause-recovery-results).
Zdroj b57f6b9793b70530369384cb07eee7f4e56af9c4, success úplné CI 45071219942,
Hosting **6762922852bede94**, getFeedPage **getfeedpage-00006-niz**.
Shodných 67 app souborů a 8 HTTP kontrol; ostatních 19 Functions, Rules
476d216c-9208-4e5c-9143-f583cb82a3e9 a prostředky zachované. Feed control 12,
news **6/active**. Ruční dosahy 1/3/5/10/20/50 km, výchozí 50; Auto a údaj
o načteném dosahu odstraněné. Automatický geografický přesun zůstává vypnutý.
Návratový kompatibilní web **3881ef4d17f67aa8**; starší záznamy níže jsou historie.

**Předchozí DEV web – sjednocení číslovek 22. listopadu:** [důkazy](../plans/feed/B4_DEV_ROLLOUT.md#badge-and-recenter-results).
Zdroj 211471bbdb9df36fde9b233adb4149f2e45adfc8, success úplné CI 45066405533, Hosting **3881ef4d17f67aa8**.
Ověřeno 67 app souborů / 8 HTTP odpovědí. Rules a všech 20 Functions beze změny;
návrat **346ea6fb1866da8e**. Automatický geografický přesun je pouze místní,
Home/GPS jej nevolají a žádný serverový host jej nezapíná. Následující weby jsou historie.

**Aktuální DEV web – napojení novinek 22. listopadu:** [důkazy a hranice](../plans/feed/B4_DEV_ROLLOUT.md#news-ui-fix-results).
Zdroj 34268e5f2e2416f6c3e7c3f23cc4f82a4bd20d43, success úplné CI 45060709344, Hosting
**346ea6fb1866da8e**. Všech 69 souborů / 8 HTTP odpovědí odpovídá release artefaktu.
Auto/cache zůstávají součástí webu; pohybový prototyp se v aplikaci nepoužívá.
Rules 476d216c-9208-4e5c-9143-f583cb82a3e9 i 20 Functions beze změny.
Návratový web 06df6da99db68e74. Starší datované weby níže jsou historie.

**Aktuální DEV Rules k 22. listopadu:** [uzavření přímých obsahových zápisů](../MVP_SERVER_PLAN.md#authority-audit)
ze zdroje 17317e9aede8f6aa286c12365ac335d597a6867f, úplné CI 45056112263 success,
ruleset 476d216c-9208-4e5c-9143-f583cb82a3e9. Shoda zdroje ověřená; Hosting a všech
20 Functions beze změny. Žádné nové Auth účty ani živé testovací datové zápisy.
Soukromé mazání a moderace zůstávají samostatně otevřené.

**Aktuální DEV web k 22. listopadu:** [Auto dosah/max. 50 km](../plans/feed/FEED_DELTA_REFRESH_PLAN.md#automatic-radius)
ze zdroje **6bef37c5af4410a3b87da9946005c70a71bbc1b6**, success úplné
CI 45020677812, Hosting **06df6da99db68e74**. Všech 67 aplikačních souborů
i osm HTTP kontrol na obou doménách odpovídá release artefaktu. Živý UI
průchod v anonymním okně je potvrzený; problém běžného okna je odložený.
Backend/indexy/plánovače se neměnily, novější Rules cutover je uvedený výše. Návratový
web ca327f10112ef349 zůstává evidovaný. Při B4b rollback pilotu následně
obnovit nový Auto artefakt, nikoli starý web v b4b-dev-release.

**Aktuální DEV k 22. listopadu:** [B4b je aktivní, akceptace pokračuje](../plans/feed/B4_DEV_ROLLOUT.md#news-dev-rollout-results).
Zdroj 20206c4 / úplné CI 44959541907 success, Hosting ca327f10112ef349 / serverFeedNews true.
CreateShout revize createshout-00007-viz, getFeedPage getfeedpage-00005-res,
news control 2/active a feed control 12/feed-v3. Indexy i Rules ověřené,
prostředky/18 ostatních Functions/plánovače nezměněné. Pilot má A i skutečně publikovaný B;
neoznačovat celé B4 za dokončené. Produkce/main nezměněné.

**Aktuální DEV k 21. listopadu:** [B4 metadata/cache jsou nasazené](../plans/feed/B4_DEV_ROLLOUT.md#dev-rollout-results)
ze zdroje 8b1de68 / úplné CI 44935555088 success, Hosting fa20f566fc0ab82b.
DEV serverDeltaFeed je true, reader feed-v3, control revision 11 a tři writery.
Deset Functions, připravené Rules a selektivní indexy jsou ověřené; prostředky,
plánovače a produkce nezměněné. [Metadata/cache UI akceptace i úklid jsou uzavřené](../plans/feed/B4_DEV_ROLLOUT.md#delta-acceptance-complete).
Následující starší datované rollouty zůstávají historií.

Od 19. listopadu je [B3 reader a web nasazený v DEV](../plans/feed/B3_DEV_ROLLOUT.md#dev-rollout-results)
ze zdroje 1db4631 po success úplném CI 44620011513, Hosting 62bd3a157ab5342b.
B2 a serverUnreadFeed jsou true. getFeedPage-00003-tux a kompatibilní šestice
z 1a4d184 používají feed-v2 / oba writery. Po navazujících klientských opravách
je aktuální DEV web **fc795ad**, success úplné CI **44788753267**, Hosting
**5b4d711b715a85e3**. [Živá B3 akceptace a úklid](../plans/feed/B3_DEV_ROLLOUT.md#b3-acceptance-complete)
jsou od 20. listopadu uzavřené: 120 fixture / 144 read klíčů uklizeno,
původních 38 zdrojů a pending žádost zachované. Nezakládat znovu tentýž pilot.
Návratový v3 web bez B3 z 1a4d184 je ověřený; návrat
readeru vyžaduje kompatibilní rollback podle B3 plánu, nikoli starý backend.
Přesné aktuální revize určuje PROJECT_STATUS; následující starší záznamy jsou datované.

[B2 je od 17. listopadu nasazené v DEV](../plans/feed/B2_DEV_ROLLOUT.md#dev-rollout-results)
původně ze zdroje bc4a6e1. Klient používá IndexedDB v3 a aktivní cloudovou synchronizaci;
[DEV akceptace a úklid jsou od 18. listopadu uzavřené](../plans/feed/B2_DEV_ROLLOUT.md#b2-acceptance-complete).
Ověřený výpadek znamená cílenou blokaci callable a restart dokumentu/aplikace.
Upgrade místní DB není
podmíněný cloudovým přepínačem. Návratový neaktivní v3 artefakt 405be7d je
ověřený; staré v1/v2 buildy po upgradu automaticky nevracet. Při návratu
zachovat účtový i retenční read úklid a místní fronty podle plánu.

Web od 17. listopadu obsahuje také [fontovou opravu](CONSOLE_WARNINGS.md#category-font-dev-rollout):
zdroj 9e3828d, success úplné CI 44178308912, Hosting 74d0c3756884ac19.
Proti předchozímu releasu se změnil pouze main.dart.js; index/config i assety
zůstávají shodné. B2 synchronizace je zapnutá. Kopie předchozího aktivního v3
webu bc4a6e1 je ověřená v build/category-font-rollback-bc4a6e1.

Pro poslední ověřený zdroj/revize použít [PROJECT_STATUS](../PROJECT_STATUS.md#posledni-overene-nasazeni).
Tento dokument uchovává technické postupy a datované rollouty. Staré revize,
probes a tehdejší vypnuté přepínače níže nejsou současnou konfigurací.
V config/dev.json jsou nyní aktivní serverové operace včetně mazání Shoutu
a archivního lookupu; produkční přepínače tím zapnuté nejsou.

Lokální příprava oddělení prostředí je implementovaná. Od 25. října 2026
aplikace i vstupní stránka používají společný produkční Firebase projekt
`shoutout-production-a1b34`, oddělený od vývoje. Každá má vlastní Hosting web
a konfiguraci. Dne 25. října 2026 byl vytvořen app site `shoutout-go-a1b34`,
propojený s registrovanou aplikací `ShoutOut Web Production`. Veřejná SDK
konfigurace je uložená v `config/prod.json`. Doména `go.shoutout-app.eu` je
přidaná k app site a DNS CNAME na Hostingeru je nastavený; Firebase DNS uznal
a potvrzuje stav `Connected` s platným HTTPS. Na app site zatím není první
release a nastavení provozních služeb aplikace není ověřené.

| Účel | Firebase projekt | Veřejná adresa |
|---|---|---|
| Vývoj | `shoutout-dev-46c81` | `https://shoutout-dev-46c81.web.app` |
| Produkční aplikace | `shoutout-production-a1b34` | `https://go.shoutout-app.eu` |
| Prezentace | `shoutout-production-a1b34` | `https://shoutout-app.eu` |

## Registrované produkční prostředky

Opakovaná read-only kontrola 25. října 2026: Hosting API potvrdilo oba sites
a správné app ID; doména `go.shoutout-app.eu` má `HOST_ACTIVE`,
`OWNERSHIP_ACTIVE`, `CERT_ACTIVE`. DNS resolvery Google a Cloudflare vracejí
`shoutout-go-a1b34.web.app`. HTTPS spojení prošlo standardním ověřením
certifikátu pro vlastní doménu (platnost do 22. ledna 2027).
App site dosud nemá žádný release a vrací Firebase 404. Prezentace vrací 200,
její aktuální verze je `a5262058f34f0154`; odkaz do aplikace zatím neobsahuje.
Tím je dokončená příprava domény a samostatného Hostingu, nikoli konfigurace
provozních služeb nebo první produkční nasazení. Devět testů
`tools/web_environment.test.mjs` prošlo. Nebyla provedena externí změna.

Ověřeno 25. října 2026 přes Firebase CLI:

- projekt: `shoutout-production-a1b34`, číslo `391665039159`,
- vstupní Hosting site: `shoutout-production-a1b34` (výchozí site),
- app Hosting site: `shoutout-go-a1b34`,
- registrovaná webová aplikace: `ShoutOut Web Production`,
- app ID: `1:391665039159:web:ee4fea2f25a49d04ec0cb2`,
- výchozí app Hosting URL: `https://shoutout-go-a1b34.web.app`.

Vytvoření site není nasazení aplikace. Na novém site zatím není publikovaný
Flutter build. Doména `go.shoutout-app.eu` má nastavený CNAME; stav ověření
a HTTPS je popsaný v posledním záznamu níže. Hodnota
`storageBucket` převzatá z SDK konfigurace sama nepotvrzuje existenci ani
připravenost Storage služby.

## Konfigurace

### Historie přechodu operací 25.–31. října

Následující zdroje/revize popisují jednotlivé uskutečněné fáze; aktuální web
je f81eaf4 a účtové Functions 96b0782. Ostatní Functions mohou pocházet
z různých kompatibilních zdrojů. Společný stav tabulky je v PROJECT_STATUS.

Retence `op1` je ve vývoji nasazená z čistého `079d053d24fe04705d13baad7f8307bd25848094`
po CI `41136744088`: nejdřív osm kompatibilních Functions, potom web. Klient
bere čas z Auth a server určuje sedmidenní deadline; dvanáct testovacích
receipt má `keyVersion: 1` a přesný interval 604800000 ms. Legacy příjem,
Rules a stávající feature flags se touto fází nemění; úklid ještě neběží.
Hosting `02cdb989d4f18ee2`, release `1793399239632000` z
`2026-10-30T22:27:19.632Z`, má shodné otisky HTML/JS/konfigurace s release buildem.
Starší Hosting verze `8d7e3f3fed920529` používá legacy klíče. Po cutoveru
ji samostatně nevracet a nepovolovat znovu legacy příjem; bezpečný návrat
musí zachovat striktní server a timed klienta. [Postup](TESTING.md#retention-rollout).
Nové revize: createShout `00002-tug`, createComment `00002-qid`,
createPrivateReply `00002-low`, toggleShoutReaction `00002-jan`,
toggleCommentReaction `00002-yoj`, toggleShoutSave `00002-nub`,
createContentReport `00002-pas`, deleteComment `00002-cet` (s názvem služby jako prefixem).
ACTIVE, Node 22, europe-west3, min. 0 / max. 1 instance, concurrency 1,
256 MiB, 15 s a HTTP 401 bez App Check jsou ověřené. Business průchod i úklid prošly;
[aktuální důkazy](TESTING.md#retention-rollout). Produkce se neměnila.

Následný cutover `9b748d7d9698f4ef99b2ec718180f338ea979da6` prošel CI
`41139730936` a je nasazený ve vývoji: createShout `00003-vex`, createComment
`00003-vel`, createPrivateReply `00003-cit`, toggleShoutReaction `00003-gos`,
toggleCommentReaction `00003-tuc`, toggleShoutSave `00003-cet`,
createContentReport `00003-jay`, deleteComment `00003-woz` (prefix je název služby).
Všech osm ACTIVE, původní limity a 401 ověřené. Klient zůstává `079d053`.
Po těchto aktualizacích je nasazený soukromý plánovač
`cleanupoperationreceipts-00001-nuh` (Node 22, europe-west3, 256 MiB, 60 s,
min. 0 / max. 1, concurrency 1). Job je ENABLED, denně 02:15 UTC, bez retry,
nejvýše 500 receipt/běh; anonymní POST 403 a OIDC invoker ověřené. První běh
odstranil 1 prošlý testovací receipt a zachoval 14 platných, opakování 0.
Hosting, Rules a produkce se při tomto cutoveru neměnily.

Lokálně připravené mazání komentářů má volitelný boolean `serverCommentDeletion`
(výchozí `false`); při `true` musí být nastavený App Check klíč. Nová callable
`deleteComment` v `europe-west3` je po souhlasu z 30. října nasazená z `34f7cad`
(CI `41090758502`), revize `deletecomment-00001-zuc`. Parametry 256 MiB, 15 s,
min. 0 / max. 1 instance a concurrency 1 i HTTP 401 bez App Check jsou ověřené.
Aktivace `fcbc23d58bfd94498131a126059fe58b645c79a4` prošla CI `41091651584`.
Hosting `8d7e3f3fed920529`, release `1793378523613000` z
`2026-10-30T16:42:03.613Z`, je nasazený a HTML/JS/konfigurace souhlasí s lokálním
release buildem. Návratová Hosting verze je `884138efa765d64a`.
Živé mazání a úklid jsou dokončené: TestModerator, TestBusiness a běžný účet,
počet 3 → 2 → 1 → 0, právě tři receipt; dočasný parent soft-deleted a testovací
report odstraněný. Po problému s App Check pomohlo nové otevření aplikace;
ochrany se nezměnily. Důkazy jsou v [TESTING](TESTING.md).
Produkční konfigurace cestu nezapíná. Po aktivaci společný helper autora i moderátora používá
server; při chybě nepřechází na přímý zápis. Klient uchovává nejasný pokus
v paměti relace i po zániku komentářové dlaždice, souběžná kliknutí sdílí požadavek.
Obnovení stránky klíč nezachová. Odpověď neobsahuje čítač; aktuální počet
v detailu dodává živý parent stream. Výslovný souhlas zahrnuje následnou
otestovanou aktivaci a vývojové testy s úklidem.

Hlášení Shoutů, komentářů a soukromých odpovědí má volitelný boolean
`serverContentReports` (výchozí `false`), který vyžaduje App Check klíč.
Klient pak volá `createContentReport` v `europe-west3` a při chybě nepřechází
na přímý Firestore zápis. Odešle pouze cíl, důvod, očekávaný účet a klíč operace;
identitu, časy, stav a soukromý snapshot přidává server. Nejasný pokus se stejným
důvodem drží neměnný klíč po dobu otevřeného detailu; změna důvodu má nový klíč,
ale stávající deterministické ID hlášení brání přepsání již založeného případu.
Vlastník 29. října schválil vývojový rollout i testovací obsah, hlášení, moderační
frontu a úklid. Zdroj `79082d8c3796b0e5f18335be975fe9f2bbf5a576` prošel CI
`40921153845`; nasazená Function je `ACTIVE`, revize `createcontentreport-00001-yas`,
Node.js 22, 256 MiB, 15 s, min. 0 / max. 1 instance a concurrency 1. HTTP požadavek
bez App Check vrací 401. Aktivační commit `be5a88f58cbf88870ac5f90a81f088660eebbdaa`
prošel CI `40922593743` a byl nasazený pouze na dev Hosting, verze `884138efa765d64a`,
release `1793295581345000`, čas UTC `2026-10-29T17:39:41.345Z`. HTML, JS i konfigurace
mají shodné otisky s lokálním release buildem; návratová verze je `8abd91f97aada32f`.
`serverContentReports` je ve vývoji zapnutý, produkční jej nezapíná. Hlášení Shoutu
běžným účtem prošlo 20:38 UTC (200, jeden report/receipt a limit count 1).
Opakování v právě ručně ověřené kartě vrátilo 409 bez změny reportu nebo limitu.
Původní automatická karta vracela 401 s Auth VALID a App Check MISSING; příčina
starších chyb reCAPTCHA není potvrzená. Business hlášení komentáře prošlo 200,
rychlé soukromé hlášení vrátilo 429 bez zápisů a po vyčkání prošlo 200 s důvěryhodným
snapshotem. Business report bucket má count 2. TestModerator ověřil všechny tři
případy i jejich detaily bez uložení rozhodnutí. Úklid odstranil 3 reporty,
komentář, soukromou zprávu a 2 čistě testovací notifikace; dočasný Shout má
`deleted` a commentsCount 0. Tři report receipt zůstaly. Fronta se živě vyprázdnila.
Tento vývojový rollout je ověřený a uzavřený; produkce, main a Rules se nezměnily.
Hlášení účtů a technických chyb nejsou součástí této migrace. Moderační kolekce,
schémata, clearance i společný limit 20 hlášení/den s odstupem 1 minuty se zachovávají.

Ukládání Shoutů má volitelný boolean `serverShoutSaves` (výchozí `false`).
Při zapnutí vyžaduje `appCheckSiteKey` a volá `toggleShoutSave` v `europe-west3`;
chyba callable nevede k přímému zápisu do Firestore. Klient ignoruje historický
HTTP výsledek a stav záložky i čítač zobrazuje z realtime dat. Nejasný pokus
opakuje se stejným klíčem v paměti domovské obrazovky, rychlé souběžné kliknutí
slučuje. Obnovení aplikace klíč nezachová. V detailu se odběr vlastní záložky
zapíná jen pro tuto serverovou cestu a sdílí existující realtime zdroje.
Vlastník 29. října schválil vývojový rollout včetně aktivace klienta a testů.
Zdroj `5fceccb98f145174acd7917b26356d04e65604a1` prošel CI `40914821162`;
nasazená Function je `ACTIVE`, revize `toggleshoutsave-00001-fal`, Node.js 22,
256 MiB, 15 s, min. 0 / max. 1 instance a concurrency 1. Požadavek bez App Check
vrací 401; ostatních pět Functions zůstalo na předchozích revizích.
Aktivační commit `02b8b2846c6b4488188e1f58f84fb06db3320e52` prošel CI
`40916381788` a je nasazený pouze na vývojovém Hostingu: verze `8abd91f97aada32f`,
release `1793293260043000`, čas UTC `2026-10-29T17:01:00.043Z`. Otisky HTML,
JavaScriptu a konfigurace odpovídají lokálnímu release buildu. Předchozí verze
pro návrat je `a6756b787e4655de`. `serverShoutSaves` je ve vývoji zapnutý;
produkční konfigurace jej nezapíná. Běžný účet ověřil vlastní uchovaný Shout
a Business cizí aktivní Shout včetně seznamu uložených a otevřeného detailu.
Databáze potvrdila čtyři serverové receipt, kanonické časy, společné rate eventy,
počty 0 → 1 → 0 a zachování ostatních polí. Obě testovací záložky jsou odstraněné,
dočasný Shout má `deleted`, původní Test Shout je zachovaný a receipt se ponechaly.
Produkce, `main` a Rules se nezměnily; samostatný souhlas pokrýval tento rollout.

Reakce na Shouty používají volitelný boolean
`serverShoutReactions` (výchozí `false`). Vyžaduje `appCheckSiteKey` a volá
`toggleShoutReaction` v `europe-west3` bez přímého fallbacku. Vlastník schválil
26. října vývojové nasazení, aktivaci a testy včetně úklidu. Function ze zdrojů
`52627843cc1547229d7b40fb9b137b00f97336fc` je `ACTIVE`, revize
`toggleshoutreaction-00001-lek`, Node.js 22, 256 MiB, timeout 15 s,
min. 0 / max. 1 instanci a concurrency 1. Předchozí tři Functions zůstaly na
stejných revizích. `config/dev.json` zapíná schválený rollout; produkční
konfigurace jej nezapíná. Implementace prošla CI `40370550763`.
Aktivační commit `eea077a347b17d9a902f23835beb7ab6658a430e` prošel CI
`40405135293` a byl nasazen pouze na vývojový site. Hosting verze
`a03706f90b97706c`, release `1793050577697000`, čas `2026-10-26T21:36:17.697Z`.
Otisky HTML, JavaScriptu a veřejné konfigurace odpovídají lokálnímu release
buildu. Předchozí Hosting verze pro návrat je `ebede43dc57e569c`.
Požadavek bez App Check byl odmítnut 401. Automatická relace při obnovení
nejprve hlásila `appCheck/recaptcha-error`; první pokus nevytvořil receipt.
Po ručním ověření vlastníkem prošel celý cyklus nahoru → dolů → odebrání
běžným i Business účtem. Šest serverových receipt, rate eventy, čítače a
realtime stav ve feedu/detailu odpovídají. Vlastní reakce neoznámila sebe sama;
dvě Business oznámení autorovi měla kanonickou veřejnou identitu. Reakce jsou
zpět na nule, dvě čistě testovací notifikace byly odstraněné a dočasný Shout
označený `deleted`; původní Test Shout zůstal zachovaný. Ochrana se nevypínala.
Reakce na komentáře tento přepínač neovládá. Produkce, `main` a Rules se neměnily.

Nezávislý `serverCommentReactions` (výchozí `false`) volá
`toggleCommentReaction` v `europe-west3` a vyžaduje App Check klíč.
Vlastník schválil vývojové nasazení, aktivaci a testovací obsah včetně úklidu.
Function ze zdrojů `8a8d05733d00ef0e099723e2453cccf493549f17` prošla CI
`40408691708` a je ve vývoji `ACTIVE`, revize `togglecommentreaction-00001-dit`,
Node.js 22, 256 MiB, timeout 15 s, min. 0 / max. 1 instance, concurrency 1.
Předchozí čtyři Functions zůstaly na stejných revizích. Vývojová konfigurace
zapíná schválenou aktivaci, produkční ji nezapíná. Aktivační commit
`45a5d024c3cbe7c234c20793116e91d94bf51395` prošel CI `40409557055` a byl na
vývojovém Hostingu, verze `3fc2f80232d34ff3`, release `1793052566828000`
z `2026-10-26T22:09:26.828Z`. Tři hlavní otisky odpovídají release buildu;
návratová verze je `a03706f90b97706c`. Živě prošel celý cyklus palců autora
komentáře i druhého účtu: šest receipt, odpovídající limity, nezměněný text a
Shoutové čítače, žádné vlastní oznámení a dvě kanonická oznámení druhému účtu.
Komentář a dvě čistě testovací notifikace byly odstraněné, parent je `deleted`;
receipt zůstávají. Při externím úklidu se projevilo zastaralé číslo u ikony
komentářů v otevřeném detailu. Lokální oprava čte `commentsCount` ze stávajícího
odběru Shoutu a vynechává lokální inkrementy. Oprava z commitu
`987398f2f60f5375b0413402322ab829970bcff3` prošla CI `40411478509` a je nyní
nasazená pouze na vývojovém site: verze `a6756b787e4655de`, release
`1793053435595000`, čas `2026-10-26T22:23:55.595Z`. Tři hlavní otisky souhlasí
s release buildem. Návratová verze je `3fc2f80232d34ff3`. Živý test potvrdil
0 → 1 → 0 na ikoně i v hlavičce bez obnovení detailu, včetně externího smazání
komentáře. Nevznikla druhá lokální jednička. Regresní komentář byl odstraněný,
jeho dočasný Shout smazaný běžnou UI akcí, receipt zachované. Functions se
při opravě neaktualizovaly; produkce, `main` a Rules zůstaly beze změny.
Klient nemá přímý fallback, HTTP výsledek ignoruje a počty i vlastní reakci
zobrazuje z existujících realtime odběrů komentářů a vlastních reakcí.
Retry drží neměnný klíč v paměti otevřeného detailu; zavření detailu nebo
obnovení stránky jej nezachová. Souhlas platí jen pro vývojový projekt/site
`shoutout-dev-46c81`, nikoli produkci nebo Rules.

Aktuální vývojové nastavení po opravě Service Usage a IAM: uživatelská
diagnostika získala platný App Check token a callable jej přijala, pak správně
odmítla chybějící Auth. `config/dev.json` znovu aktivuje registrovaný provider
a serverové vytváření Shoutů. Přihlášený Business test úspěšně vytvořil
Shout přes callable a následně jej odstranil. Firestore potvrdil serverové ID,
kanonické údaje ověřené pobočky, čítače, geohash, idempotentní záznam a limit
se společným časem zápisu; po úklidu potvrdil stav `deleted`.
Předchozí klient již obsahoval soukromé odpovědi a opravu čítače detailu:
commit `9545946983c284a344a273aab231608677529eb5`, Hosting verze `ebede43dc57e569c`,
release `1793032800630000` z `2026-10-26T16:40:00.630Z`.
Otisky HTML, JavaScriptu a konfigurace odpovídají lokálnímu release buildu.
CI implementace `40230321972`, aktivace `40230718884` a opravy `40355266790`
prošlo; soukromé odpovědi prošly CI `40359475834` a aktivace `40360446321`.
Diagnostická stránka není součástí tohoto běžného buildu.
Produkční konfigurace se tím nemění. Starší neúspěšné pokusy a rollback níže
jsou historie, včetně tehdy vypnutého přepínače a čekajícího ověření.

Volitelný `appCheckSiteKey` nastavuje veřejný reCAPTCHA Enterprise klíč a při
startu webu aktivuje App Check. Volitelný boolean `serverShoutCreation`
přepíná vytvoření Shoutu na callable `createShout` v `europe-west3`; vyžaduje
App Check klíč. Bez přepínače zůstává současný přímý zápis. Při chybě callable
se klient nepřepne na přímý zápis. Retry stejného konceptu drží stejné ID a
původní polohu, úprava konceptu vytvoří nové ID.

Nezávislý `serverCommentCreation` připravuje stejný přechod veřejných komentářů
a odpovědí na `createComment` v `europe-west3`. Vyžaduje App Check klíč;
výchozí hodnota je `false`; `config/dev.json` jej po souhlasu vlastníka zapíná
pro vývojový rollout. Produkční konfigurace jej nezapíná. Soukromé
odpovědi tím nejsou přepnuté. Při chybě callable klient nepoužije přímý fallback.
Příprava prošla vývojovým release buildem. Dne 25. října vlastník výslovně
schválil nasazení nové Function, aktivaci klienta a živé komentářové testy
včetně úklidu pouze ve `shoutout-dev-46c81`. Function je `ACTIVE`, revize
`createcomment-00001-lep`, zdroje `4dce3d2`, Node.js 22, 256 MiB, 15 s a max.
jedna instance/souběžný požadavek. Živý test komentáře a veřejné odpovědi prošel
kontrolou databáze (autor, rodič, receipt, přesné zvýšení limitu a čítače).
Testovací komentáře byly odstraněné; původní Shout uživatele zůstává zachovaný.
`createShout` nebyla aktualizovaná. Produkce ani Rules se neměnily.

Oprava čítače z 26. října prošla automatickými kontrolami a nasazením; vlastník
následně ručně potvrdil přechod 0 → 1 → 0 ve stejném detailu bez opuštění stránky.
Nová automatizovaná relace při startu hlásila `appCheck/recaptcha-error`
a testovací komentář nevytvořila. Příčina nedokončeného odeslání není potvrzená.
API App Check bylo opakovaně ověřené jako `ENABLED`; prázdná výměna tokenu
správně vrací `400 INVALID_ARGUMENT`. Serverový provider ani jeho ochrana
se při tomto ověření neměnily.

`serverPrivateReplyCreation` připravuje přechod soukromých odpovědí
na `createPrivateReply` v `europe-west3`. Má výchozí `false`, vyžaduje platný
App Check klíč; vývojová konfigurace jej zapíná pro samostatně schválený rollout.
Produkční konfigurace jej nezapíná. Veřejné komentáře i Shouty
mají vlastní nezávislé přepínače. Nová Function vyžaduje samostatný souhlas
s vývojovým nasazením a následným živým testem mezi dvěma testovacími účty.
Vlastník dne 26. října výslovně schválil nasazení pouze nové Function
`createPrivateReply`, navazující zapnutí klienta a testy mezi dvěma testovacími
účty včetně úklidu ve vývoji. Function je `ACTIVE`, revize
`createprivatereply-00001-baw`, zdroje `113050f`, Node.js 22, 256 MiB, 15 s,
max. jedna instance/souběžný požadavek. Existující dvě Functions se neměnily.
Živý průchod dvěma účty prošel pro všechny tři cíle i přepnutí ze soukromé na
veřejnou odpověď. Metadata serverových operací a oznámení odpovídají databázi.
Pět testovacích obsahových dokumentů a čtyři čistě testovací agregáty oznámení
byly odstraněné; původní Shout zůstal zachovaný a čítač je na výchozí hodnotě.
Produkce, `main` a Firestore Rules se neměnily.

Dne 25. října 2026 byl ve vývojovém projektu po souhlasu vlastníka zapnutý
reCAPTCHA Enterprise API a registrovaný webový App Check. Registrovaný klíč
dovoluje pouze obě vývojové Firebase domény a `localhost`.
Token TTL je 3600 s, práh zůstává výchozí 0,5. Globální enforcement Firestore
ani Auth se neměnil a `serverShoutCreation` je zatím `false`.

Vývojový rollout z 25. října byl vrácen: browserový smoke test na localhostu
i skutečné vývojové doméně hlásil `appCheck/recaptcha-error`. Klíč proto není
aktivovaný v `config/dev.json` a serverové publikování zůstává vypnuté.
Hosting byl přes ověřené API vrácen na verzi `c8ec155e05b4a3b3` (release
`1792942480312000`). Callable zůstává nasazená s povinným App Check; nesmí se
obejít vypnutím její ochrany. Příčina chyby získávání reCAPTCHA tokenu zatím
není potvrzená.

Následná verze `63c6c0ab3e299be3` ve vývoji obsahuje opravenou právní bránu a
výslovně přibalenou stránku `/__dev/app-check.html`. App Check v hlavní
aplikaci ani serverové publikování nejsou zapnuté. Přestože byla doplněná
chybějící servisní identita App Check s úzkou standardní rolí, izolovaný test
na `web.app` stále selhal před výměnou tokenu. Dokončení ověření v aktivním
prohlížeči zůstává otevřené; ochrana callable nebyla vypnutá.

`config/dev.json` je společný zdroj veřejné webové Firebase konfigurace,
návratové adresy e-mailů a Hosting site ID. Produkční šablona je
`config/prod.json.example`; její prázdné SDK hodnoty ji záměrně činí
nepoužitelnou pro build. Skutečný `config/prod.json` obsahuje veřejnou SDK
konfiguraci získanou přes Firebase CLI a ověřené propojení webové aplikace
s app site. Neobsahuje serverové credentials.
Veřejná klientská konfigurace může být verzovaná, serverové klíče do ní nepatří.

Nástroj `tools/web_environment.mjs` kontroluje prostředí a projekt. Produkce
vyžaduje `shoutout-production-a1b34`, odmítá vývojové číslo projektu a jinou
návratovou doménu než `go.shoutout-app.eu`. Aplikace nesmí použít Hosting site
`shoutout-production-a1b34`, který patří vstupní stránce, ani vývojový site.
App site je `shoutout-go-a1b34`; jeho vlastnictví a vazba na produkční app ID
byly ověřené výpisem Firebase Hosting. Firebase `authDomain` zůstává
`<projectId>.firebaseapp.com`; to je jiná položka než doména aplikace nebo Auth
Action URL. Projektové číslo v `appId` musí souhlasit s `messagingSenderId`.

Výsledná definice `SHOUTOUT_CONFIG` je předaná Flutteru přes soubor a stejná
konfigurace se zapisuje do `app-config.json` pro `/auth/action`. Na webu bez
konfigurace inicializace selže před připojením Firebase. Kontrola hostitele
odmítá vývojový build na produkční doméně a opačně. Vývoj dovoluje také
`localhost`, `127.0.0.1`, IPv6 loopback a vlastní Firebase Hosting domény;
produkční aplikace je připravená pouze pro `go.shoutout-app.eu`.

Android a iOS nadále používají vývojové `lib/firebase_options.dart` a původní
návratovou URL. Produkční mobilní konfigurace není součástí webového MVP.
Produkční FlutterFire konfigurací nepřepisujte stávající mobilní soubory.

## Lokální spuštění

Z kořene repozitáře:

```powershell
node tools/web_environment.mjs prepare dev
$geoConfig = Get-Content -Raw -Encoding UTF8 .geoapify.json | ConvertFrom-Json
flutter run -d chrome --dart-define-from-file=build/environments/dev.defines.json --dart-define="GEOAPIFY_API_KEY=$($geoConfig.GEOAPIFY_API_KEY)"
```

`prepare` pouze připraví definice pro Flutter. Samostatný HTML Auth handler
potřebuje také vygenerovaný `app-config.json`, který vzniká při buildu; jeho
testování provádějte nad sestaveným webem. Ověřovací e-mail se vrací do
nasazeného vývojového webu, ne na localhost.

## Build a kontrola před nasazením

```powershell
node tools/web_environment.mjs build dev --debug
node tools/web_environment.mjs build dev
node tools/web_environment.mjs deploy dev --project=shoutout-dev-46c81
```

Poslední příkaz je jen lokální kontrola a náhled cíle. Release vyžaduje
`.geoapify.json`, produkční release samostatný `.geoapify.prod.json`; oba soubory
jsou ignorované Gitem. Debug build bez Geoapify klíče je možný, ale neověřuje
adresní formuláře. Klíče je nutné omezit na domény příslušného prostředí.

Výstupy jsou oddělené v `build/web-dev` a `build/web-prod`.
Před buildem se čistí pouze výstup právě zvoleného prostředí, aby ve vydání
nezůstaly staré soubory nebo lokální diagnostika. Druhý výstup se nemaže.
Manifest mimo
veřejný web uchovává konfiguraci, typ buildu a SHA-256 otisky všech souborů.
Neúspěšný pokus o build zneplatní předchozí manifest. Nasazovací kontrola
odmítne debug build, chybějící manifest, změněné soubory, změněnou konfiguraci
a jiný cílový projekt. CI používá stejný nástroj pro debug build.

## Nasazení až po výslovném souhlasu

Výběr schváleného kódu, větve, commitu a verze upravuje
[RELEASING.md](RELEASING.md). Níže uvedená kontrola buildu zatím automaticky
nevynucuje čistý Git strom, release tag ani vazbu artefaktu na commit.

Pro vývojový Hosting je přesný cíl projekt i site `shoutout-dev-46c81`:

```powershell
node tools/web_environment.mjs deploy dev --project=shoutout-dev-46c81 --apply
```

Nástroj vygeneruje Hosting konfiguraci s explicitním site ID a spustí pouze
`--only hosting`. Firebase predeploy hook znovu ověří projekt z `GCLOUD_PROJECT`,
adresář z `RESOURCE_DIR` a celý build. Kořenový `firebase.json` míří pouze na
vývojový build a používá stejnou kontrolu. Běžné `flutter build web` není
připravený artefakt pro nasazení tímto postupem.

Produkční příkazy používají `prod` a project ID `shoutout-production-a1b34`.
Produkční konfigurace i app site už jsou doplněné. Release navíc vyžaduje
samostatný `.geoapify.prod.json`, který zatím není připravený. Samotná lokální kontrola
neověřuje vlastnictví Hosting site, IAM, DNS ani nastavení Firebase služeb.
Kontroly jsou pojistkou proti omylu v tomto workflow; nenahrazují IAM a Rules
a lze je obejít úmyslnou změnou skriptů či jinou konfigurací CLI.

Vstupní stránka používá `presentation/firebase.json`, který má explicitní site
`shoutout-production-a1b34`. Aplikace generuje vlastní konfiguraci pouze se svým
site. Alias `web` v `.firebaserc` ukazuje na společný produkční projekt,
nevybírá však Hosting web. Pro nasazení vždy použít explicitní project ID
a odpovídající konfiguraci se site.

Oba produkční weby sdílejí projektové služby, oprávnění a kvóty. Oddělené
Hosting konfigurace rozdělují obsah a nasazování; nevytvářejí samostatné
bezpečnostní ani nákladové prostředí. Statická vstupní stránka neobsahuje
Firebase SDK a nedostává tím automaticky přístup k uživatelským datům.

## Vývojové Admin SDK nástroje

Starší skripty `enable_test_user_tutorial.mjs`, `round_shout_locations.mjs` a
`set_moderator.mjs` nově odmítají credentials jiného projektu ještě před
inicializací Admin SDK a explicitně nastavují vývojové project ID. Ostatní
existující Admin SDK nástroje už kontrolu cílového projektu obsahují.
Negativní testy používají pouze syntetické credentials a nevolají Firebase.

Od R6b čtyři opravné CLI a stará oprava geohashů navíc kontrolují stav indexu
v každé zapisující transakci a vyžadují původní updateTime zdrojů. Legacy zápis
je povolený pouze bez udržované indexové generace. `seed_test_users.mjs`,
`reset_integration_scenario.mjs` a `seed_moderation_queue.mjs` jsou zablokované
před credentials/první mutací; starý reset dry-run také. Nepoužívat je jako
aktuální postup tvorby fixture. [Kontrakt, ověření a meze](../plans/feed/FEED_RUNTIME_PROPOSAL.md#r6b-results).
Tato příprava nástrojů není povolení spustit opravu živých dat.

## Další externí kroky

Po samostatném schválení prověřit služby projektu `shoutout-production-a1b34`.
Webová aplikace i druhý Hosting web už jsou vytvořené. Před případným
vytvořením Firestore zvolit region databáze a nastavit potřebné
Authentication, Firestore, Storage a Hosting služby. Testovací účty a demo
data se nepřenášejí. CNAME pro `go.shoutout-app.eu` už odpovídá požadavku
Firebase Hostingu a HTTPS je platné; zbývá autorizovaná Auth doména. Vlastní
Auth Action URL má být `https://go.shoutout-app.eu/auth/action`.

Před veřejným provozem dokončit nákladové pojistky, IAM, pravidla, App Check,
testy e-mailů, rollback a ostatní brány v `../LAUNCH_READINESS.md` a
`COST_SAFETY.md`. Lokální příprava žádný z těchto externích kroků nepotvrzuje.

## Ověření lokální přípravy 24. října 2026

Následující záznam popisuje původní variantu před rozhodnutím o společném
produkčním projektu z 25. října; aktuální kontroly jsou uvedené níže.

Prošly Flutter testy, cílené testy webové konfigurace, 11 testů nástrojů,
`flutter analyze` i nový debug a release build vývojového webu. Lokální náhled
ověřil shodu release buildu a vývojového cíle; negativní kontroly odmítly debug
artefakt, projekt prezentace, nesprávný adresář a chybějící produkční konfiguraci.

Formát upravených Dart souborů prošel. Celorepozitářový formát má existující
nálezy v nezměněných `lib/l10n/text_sk.dart` a `lib/l10n/text_uk.dart`; tyto
soubory nebyly v této změně upravené. CI tím zatím může zůstat blokované.
Ruční test v prohlížeči, skutečné produkční služby a externí nasazení nebyly
provedené.

## Ověření společného produkčního projektu 25. října 2026

Prošlo 137 Flutter testů, 12 testů nástrojů, `flutter analyze` a debug build
vývojového webu. Testy pokrývají povolení společného produkčního projektu,
odmítnutí site vstupní stránky pro aplikaci, odmítnutí cizího projektu,
vygenerování konfigurace pouze pro vybraný app site a konfiguraci Auth handleru.
Produkční SDK hodnoty v testech jsou syntetické; služby Firebase se nevolají.

Tlačítko **Otevřít ShoutOut** bylo vizuálně ověřené v lokálním Chrome při
desktopové šířce 1440 px a mobilní šířce 390 px. Odkaz míří na
`https://go.shoutout-app.eu`; mobilní stránka nemá vodorovné přetékání.
Upravené Dart soubory a diff prošly kontrolou formátu. Dříve popsané nálezy
formátu v nezměněných překladech zůstávají mimo tuto změnu.

Tento záznam předcházel následnému zřízení prostředků níže. Dostupnost cílové
domény a provozních služeb ani externí nasazení zatím nebyly ověřené či
provedené. Tlačítko je připravené lokálně pro nasazení po zprovoznění aplikace.

## Zřízení Hosting webu a SDK konfigurace 25. října 2026

Po výslovném souhlasu uživatele byla přes Firebase CLI 15.34.1 registrována
webová aplikace `ShoutOut Web Production` a vytvořen site `shoutout-go-a1b34`
s vazbou na její app ID. Následný výpis potvrdil oba produkční Hosting weby
včetně původního výchozího site vstupní stránky. SDK konfigurace byla získána
příkazem `apps:sdkconfig WEB` a potvrzena opakovaným čtením; uložena je
v `config/prod.json`. Nový Firebase projekt se nezakládal.

Prošly lokální `prepare prod`, validace konfigurace a skutečný produkční
**debug** build `node tools/web_environment.mjs build prod --debug`, stejně
jako všech 12 testů nástrojů. Vygenerovaný `app-config.json` odpovídá zdroji
v `config/prod.json` a Hosting konfigurace vybírá pouze app site.

Release vyžaduje vlastní `.geoapify.prod.json`, který zatím chybí. Debug build
není povolený podklad pro nasazení. Žádný obsah nebyl na nový site nasazený,
DNS nebylo změněné a doména nebyla připojená. Firestore, Auth, Storage, IAM,
App Check a ostatní provozní nastavení nebyly v tomto kroku ověřené ani měněné.
Název Storage bucketu dodaný Firebase SDK není doklad jeho provisioningu.

## Připojení domény a DNS 25. října 2026

Po obnovení relace s Hostinger konektorem byla ve Firebase Console přidaná
vlastní doména `go.shoutout-app.eu` k site `shoutout-go-a1b34` v projektu
`shoutout-production-a1b34`, bez přesměrování na jinou stránku. Firebase Quick
setup vyžádal tento záznam:

| Typ | Název v DNS zóně `shoutout-app.eu` | Hodnota | TTL |
|---|---|---|---|
| CNAME | `go` | `shoutout-go-a1b34.web.app` | 300 s |

Hostinger DNS validace prošla a záznam byl přidán s `overwrite: false`.
Následné čtení potvrdilo nový záznam a zachování původních záznamů `www` CNAME,
kořenového A a ověřovacího TXT. Nameservery nebyly měněné. CNAME byl ověřen
na autoritativním serveru `aurora.dns-parking.com` i přes veřejné resolvery
Cloudflare `1.1.1.1` a Google `8.8.8.8`. Cílový Hosting web vrací DNS A
`199.36.158.100`; tato IP nebyla ručně vkládaná do zóny pro `go`.

Firebase po propagaci oznámil `Custom domain setup successfully`; průvodce
byl dokončen tlačítkem Finish. Následná kontrola potvrdila stav `Connected`,
platný TLS certifikát a HTTPS odpověď cílového webu. Odpověď je zatím očekávané
404, protože app site stále čeká na první release. Flutter build, Auth,
Firestore ani jiné služby v tomto kroku nasazené nebyly.
