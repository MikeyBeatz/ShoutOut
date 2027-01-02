# Vývojové prostředí, služby a nasazení

Tento postup popisuje přípravu vývojového prostředí. Příklady používají
PowerShell a vývojový Firebase projekt `shoutout-dev-46c81`. Produkční web
má [samostatný cíl a postup vydání](WEB_ENVIRONMENTS.md).

## Podporované cíle a ověřené verze

- Flutter 3.44.8 stable; Dart je omezený v `pubspec.yaml` na `^3.12.2`.
- Android s Java/JVM 17 pro sestavení; Firestore Emulator vyžaduje Java 21 nebo
  kompatibilní novější runtime.
- web v aktuálním Chrome.
- Node.js 22.23.4 pro lokální kontroly i CI; verzi určuje kořenový `.nvmrc`.
  Functions nadále používají spravovaný runtime Node.js 22.
- Firebase CLI 15.31.0 je přesně připnuté v `tools/package.json` a lockfilu;
  `npm run test:rules` používá tuto lokální instalaci stejně jako CI.

iOS má připravenou vývojovou Firebase konfiguraci a identitu
`cz.shoutout.app.dev`, ale build zatím nebyl sestaven ani podepsán na macOS.
Windows, macOS a Linux mají pouze Flutter kostru a nejsou podporované cíle této
verze.

Webová prostředí a přesné buildovací a nasazovací příkazy jsou v
[WEB_ENVIRONMENTS.md](WEB_ENVIRONMENTS.md). Výchozí holý webový build již není
připravený pro nasazení; vyžaduje explicitní konfiguraci prostředí.

## Lokální instalace existujícího projektu

Před instalací vyberte Node podle `.nvmrc` (např. `nvm install 22.23.4` a
`nvm use 22.23.4`, pokud máte nvm). Ověřte `node --version`.
Samotný soubor `.nvmrc` systémový Node automaticky nepřepíná.
Připnuté CLI lze z kořene spustit přes `npm --prefix tools run firebase -- --version`
a stejným způsobem s dalšími Firebase argumenty. Globální CLI se pro testy nepoužívá.

```powershell
flutter doctor
flutter pub get

Push-Location tools
npm ci
Pop-Location

Push-Location functions
npm ci
Pop-Location
```

Repozitář neobsahuje service-account JSON, podpisový klíč, hesla testovacích
účtů ani Geoapify hodnotu. Firebase klientská konfigurace v
`lib/firebase_options.dart`, `android/app/google-services.json` a
`ios/Runner/GoogleService-Info.plist` není serverové tajemství; je v Gitu
záměrně. Její zneužití omezují Authentication, App Check, Firestore Rules a
kvóty.

## iOS příprava bez Macu

Vývojová iOS aplikace je ve Firebase zaregistrovaná s bundle ID
`cz.shoutout.app.dev`. Projekt obsahuje Firebase konfiguraci, URL schéma pro
Google přihlášení, oprávnění k poloze a výběru fotografií, App Check providery,
značkovou ikonu a startovní obrazovku. Tyto části jsou připravené zdarma ve
Windows.

Sestavení, podpis a instalaci na fyzický iPhone nelze ve Windows věrohodně
ověřit. Až bude dostupný Mac, stačí nainstalovat Flutter a Xcode, otevřít
`ios/Runner.xcworkspace`, v cíli Runner vybrat vlastní Apple Personal Team a
spustit aplikaci na připojeném telefonu. Bez placeného členství je takový vývojový
podpis určený jen pro vlastní zařízení a musí se pravidelně obnovovat. Před
zapnutím App Check enforcementu je nutné zaregistrovat debug token z telefonu;
produkční App Attest se dokončí až s produkční Apple identitou.
Podrobná cesta přes cloudový Mac, TestFlight a App Store je v plánu
[mobilního testování a distribuce](../plans/roadmap/MOBILE_DISTRIBUTION_PLAN.md).

## Geoapify: našeptávání a přesná poloha adresy

<a id="geoapify-account"></a>
### Účet a oddělení klíčů

Vlastník 29.11.2026 potvrdil účet **michaelcerny93@gmail.com**, projekt
**ShoutOut**, tarif **Free**, samostatný klíč **ShoutOut DEV backend** bez
dalších omezení IP/domény. Jde o potvrzení vlastníka, nikoli kontrolu dashboardu.
Placený tarif se neobjednával. Stávající klientský autocomplete klíč zůstává
v ignorovaném .geoapify.json; nový backendový klíč je jiný.

Backendový klíč byl bezpečně předán přes ignorovaný soubor
docs/local/geoapify-server-key.txt a uložen jako **GEOAPIFY_SERVER_KEY v1 ENABLED**
pouze v shoutout-dev-46c81. Montování pouze do cleanupOperationReceipts a
enrichShoutGeography; secret-level přístup stávající sdílené runtime identity.
Nejde o izolaci servisního účtu podle jednotlivých Functions. Hodnota není
v Gitu, dokumentaci ani webu. Skutečný pilot vrátil resolved/CZ/Ústí nad Labem při jedné rezervaci;
backendový klíč je vůči reverse API funkční. DEV rezervace100/den,10/min,9500/měsíc se
netýkají souhrnu jiných klíčů účtu. Další krok nevyžaduje nový klíč.

### Stávající klientské našeptávání

Geoapify Autocomplete API používají registrační a pobočkové formuláře. Klient
volá `https://api.geoapify.com/v1/geocode/autocomplete`, po třech znacích,
s 350ms debounce, limitem pěti návrhů a volitelným filtrem země. Vybraný návrh
dodá formátovanou adresu, město, PSČ, ISO kód země, souřadnice a provider place
ID. Ručně napsaný text bez výběru návrhu není ověřená poloha.

Samostatný [náhled Shoutů v moderaci](WEB_REGRESSION_2026-12-13.md#staff-city-search-dec30)
hledá obce. Pro český kraj používá společně filtr země a [hranice kraje](../../lib/staff_region_boundaries.dart).
Při údržbě identifikátorů ověřit v Geoapify `/v1/geocode/search` název kraje,
`lang=cs`, `filter=countrycode:cz` a `type=state` (Praha má `type=city`).
Převzít `place_id` jen při jednoznačné shodě `country_code` a
`other_names['ISO3166-2']` s kódem kraje. Ověřit obec uvnitř i vně hranice.
Neplatný identifikátor neopravovat rozšířením hledání na celou zemi.

1. V Geoapify vytvořte projekt a klíč pro Geocoding/Autocomplete.
2. Zkopírujte verzovanou šablonu do ignorovaného souboru a doplňte hodnotu:

   ```powershell
   Copy-Item .geoapify.json.example .geoapify.json
   ```

   Výsledný lokální soubor má formát:

   ```json
   {
     "GEOAPIFY_API_KEY": "replace-me"
   }
   ```

3. Načtěte klíč jen do příkazu spuštění:

   ```powershell
   $geoConfig = Get-Content -Raw -Encoding UTF8 .geoapify.json | ConvertFrom-Json
   node tools/web_environment.mjs prepare dev
   flutter run -d chrome --dart-define-from-file=build/environments/dev.defines.json --dart-define="GEOAPIFY_API_KEY=$($geoConfig.GEOAPIFY_API_KEY)"
   ```

4. Release web sestavte stejně:

   ```powershell
   node tools/web_environment.mjs build dev
   ```

`String.fromEnvironment` vloží hodnotu do výsledného klientského JavaScriptu;
Geoapify klíč tedy není tajemství schopné zůstat skryté. Nikdy ho ale necommitujte
a v Geoapify nastavte povolené webové domény/aplikace, rozumnou denní kvótu a
sledování spotřeby. Chybějící klíč má zobrazit řízenou chybu a nesmí dovolit
uložit Business pobočku bez vybrané mapové polohy. Firma může zvolit i město
jako oblast působnosti. Tím se neověřuje fyzická přítomnost na adrese.

## Firebase projekt od nuly

### Režim před veřejným pilotem

Vývojové prostředí slouží k uzavřenému testování. Tester dostává odkaz
individuálně. Úklid dočasných účtů se řídí rozsahem daného scénáře.
Vývojové účty ani testovací data do produkce nepřenášejte.

V DEV funguje [vlastní ochrana registrací](REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-c90-result).
Rozlišujte [App Check pro obsahové operace](#4-app-check) a
[připravovaný audit Auth](REGISTRATION_OBSERVABILITY_2026-12-21.md#native-audit-preview).
O případném vynucení na dalších službách rozhodnou výsledky metrik.
Před veřejným provozem doložte [nákladové pojistky](COST_SAFETY.md)
a [podmínky vydání](../LAUNCH_READINESS.md). Ověření poskytovatelů Androidu
a iOS patří k pozdější mobilní distribuci.

### 1. Založení a registrace aplikací

1. Vývoj používá `shoutout-dev-46c81`, produkce `shoutout-production-a1b34`.
   Produkční projekt je společný pro vstupní stránku a aplikaci; ta potřebuje
   druhý Hosting web. Před vytvořením Firestore ověřte existující služby a
   zvolte region databáze, protože ho později nelze jednoduše změnit.
2. Zapněte Authentication provider **Email/Password**. Klient vyžaduje heslo
   nejméně 10 znaků a před vytvořením profilu ověření e-mailu.
3. Pro webové MVP zaregistrujte webovou aplikaci. Android aplikaci s package
   name `cz.shoutout.app` a iOS aplikaci se správným bundle ID připravte pro
   pozdější mobilní vydání.
4. Nainstalujte Firebase CLI a FlutterFire CLI a přihlaste se. Produkční
   klientskou konfiguraci získejte pro webovou aplikaci v produkčním projektu.
   Následující FlutterFire příkaz je pouze příklad pro samostatnou pracovní kopii;
   v této kopii by přepsal vývojové `lib/firebase_options.dart`:

   ```powershell
   npm install --global firebase-tools@15.31.0
   dart pub global activate flutterfire_cli
   firebase login
   flutterfire configure --project your-project-id --platforms web
   ```

5. Produkční webové hodnoty doplňte do `config/prod.json` podle
   `WEB_ENVIRONMENTS.md`. Flutter, HTML Auth handler a návratová URL používají
   tento společný zdroj. Stávající `lib/firebase_options.dart` a mobilní
   konfigurace zůstávají vývojové; produkčním generováním je nepřepisujte.

Repozitář obsahuje `.firebaserc` s aliasem `web` pro společný produkční projekt
`shoutout-production-a1b34`. Výchozí projekt (`default`)
nastavený není. Každý nasazovací příkaz proto musí obsahovat `--project` a musí
být spuštěný ze správného adresáře podle příslušného `firebase.json`.

Webové MVP bude na `go.shoutout-app.eu` ve společném produkčním projektu
`shoutout-production-a1b34`, ale na jiném Hosting site než vstupní stránka
`shoutout-app.eu`. Alias `web` sám neurčuje Hosting site. App site je
`shoutout-go-a1b34`, propojený s webovou aplikací `ShoutOut Web Production`;
produkční SDK konfigurace je uložená v `config/prod.json`.

### 2. Firestore, pravidla a indexy

Pro nové prostředí připravte Firestore v režimu Native. Před nasazením
porovnejte cílovou konfiguraci, aktivní pravidla a indexy s plánem změn.
[Základní konfigurace](../../firebase.json) odkazuje na šablony. Plošné
vydání z kořene by mohlo přepsat aktivní volby pro [pobočky a přezdívky](../MVP_SERVER_PLAN.md#au03-dev)
nebo [správu log](FIREBASE_STORAGE_SETUP.md#business-loga). Použijte ověřené
artefakty pro dané prostředí podle [pravidel vydání](RELEASING.md).

První data vznikají registrací. V DEV po ověření e-mailu posoudí administrátor
nebo owner žádost a první pobočku podle [postupu Business](../reference/BUSINESS_VERIFICATION.md).
Rozhodnutí zpracuje `reviewBusinessApplication`. Schválení atomicky vytvoří roli,
profil, první pobočku a audit. Přímý zápis klienta blokují Rules. Zamítnutí
i pozastavení vyžadují důvod. Zamítnutou žádost lze opravit a znovu podat.
Pozastavený účet si zachová roli i profil, do opětovné aktivace nemůže nově
publikovat ani propagovat. Viz [ověření v DEV](../MVP_SERVER_PLAN.md#moderation-business-dev-results).

Nástroj Admin SDK `activate:business` je určen jen pro vymezené vývojové
scénáře podle [dokumentace nástrojů](../../tools/README.md). Případná demo data
vytvářejte jen důvěryhodnými nástroji. Přesný katalog kolekcí je v
[datovém modelu](../reference/DATA_MODEL.md).

### 3. Authentication a e-maily

- Přidejte všechny Hosting a vlastní domény mezi autorizované domény Auth.
- Nastavte veřejný název projektu, adresu odesílatele a šablony ověření e-mailu
  a resetu hesla pro zamýšlené jazyky. [Deset jazyků klienta](../reference/ARCHITECTURE.md)
  samo o sobě nedokládá překlad ani doručení e-mailů v každém z nich.
- Ověřte, že odkaz z mobilního e-mailu otevře správné prostředí. Aplikace po
  návratu obnovuje uživatele i ID token; dlouhé čekání může být síť/Firebase Auth,
  ale nesmí vytvořit profil před `emailVerified == true`.
- Reset hesla vrací neutrální hlášku a nesmí prozradit, zda e-mail existuje.

### 4. App Check

Před registrací provideru ověřit přes Service Usage stav **obou** API v cílovém
projektu: `recaptchaenterprise.googleapis.com` i
`firebaseappcheck.googleapis.com` musí být `ENABLED`. Úspěšné administrátorské
čtení konfigurace provideru tento stav nedokládá: používá jiný kvótový kontext
než webový klient s Firebase API klíčem. Dne 25. října uživatelský test přesně
odhalil `SERVICE_DISABLED` u App Check API projektu `696035472864`; Service
Usage následně potvrdilo `DISABLED`. Služba byla v rámci schváleného vývojového
nastavení zapnutá a stav `ENABLED` ověřený opakovaným čtením. Negativní klientský
požadavek na výměnu s prázdným tokenem pak správně vrátil `400 INVALID_ARGUMENT`
(`The recaptcha_enterprise_token cannot be empty.`), nikoli blokaci API.
Úspěšnou výměnu platného tokenu je nutné ověřit zvlášť. Po opravě konfigurace
obnovit diagnostickou stránku, aby nepoužívala lokální backoff po předchozí 403.

Registrace reCAPTCHA Enterprise přes REST sama nemusí vytvořit servisní
identitu App Check. Ve vývojovém projektu byl 25. října ověřen chybějící účet
`service-696035472864@gcp-sa-firebaseappcheck.iam.gserviceaccount.com` a chybějící
role `roles/firebaseappcheck.serviceAgent`. Po schválené registraci App Check
byla identita zřízena přes Service Usage `generateServiceIdentity` a standardní
role přidaná pouze této identitě, s kontrolou IAM etagu a zachováním ostatních
vazeb. Role obsahuje jen `recaptchaenterprise.assessments.create`,
`recaptchaenterprise.assessments.annotate` a `serviceusage.services.use`.
Nevztahuje se na uživatelská data Firestore. Při zřizování dalších prostředí
existenci a roli ověřit; role servisních agentů se nepřidělují lidem ani běžným
aplikačním účtům.

Pro izolované ověření na skutečné vývojové doméně lze sestavit
`node tools/web_environment.mjs build dev --app-check-probe`. Jen tento
vývojový build obsahuje `/__dev/app-check.html`; běžný build ji odstraní a
produkční příkaz tento přepínač odmítne. Stránka přijímá veřejný site key,
nepoužívá přihlášení, nezapisuje obsah a token nikdy nevypisuje. Ověří získání
App Check tokenu a jeho přijetí callable před očekávaným odmítnutím chybějícího
Auth. Případnou chybu výměny zobrazí bez tokenů. Diagnostika není dokladem
úspěšného publikování Shoutu; to vyžaduje navazující přihlášený test.

Android debug používá debug provider a release Play Integrity. iOS debug používá
debug provider a release App Attest s fallbackem na DeviceCheck. Postup:

1. Zaregistrujte Android aplikaci pro Play Integrity ve Firebase App Check.
2. Pro lokální debug přidejte pouze token vypsaný vlastním zařízením/emulátorem.
3. Nejdřív sledujte App Check metriky; enforcement zapínejte po jedné službě až
   po ověření legitimního provozu.
4. [Web DEV](../../lib/main.dart) s nastaveným klíčem používá pro App Check
   reCAPTCHA Enterprise. [Přednačtení pro Auth](WEB_ENVIRONMENTS.md#registration-audit-web)
   má vlastní přepínač. [Vynucení pro jednotlivé služby](REGISTRATION_OBSERVABILITY_2026-12-21.md#enforcement-local-jan1)
   vyžaduje samostatné ověření i rozhodnutí.
5. Na iPhonu zaregistrujte debug token vypsaný aplikací; produkční App Attest
   nakonfigurujte až pro konečný bundle ID a Apple tým.

### 5. Cloud Function pro geografii

V projektu `shoutout-dev-46c81` je od [29. 11. 2026 aktivní Geoapify](../plans/GEOGRAPHY_DEV_ROLLOUT.md#dev-rollout-results)
(aktivační zdroj `28aa66a`). Po vytvoření `shouts/{shoutId}` zařadí
[`enrichShoutGeography`](../../functions/geography_host.js) v `europe-west3`
úlohu do fronty a u nové úlohy spustí první krok. Trigger má `retry: false`.
Samostatný serverový secret `GEOAPIFY_SERVER_KEY` je připojen jen k tomuto
triggeru a k údržbě `cleanupOperationReceipts`. Do klienta nepatří.

Převod starších dat nenašel žádný způsobilý Shout. [Následný pilot](../plans/GEOGRAPHY_DEV_ROLLOUT.md#dev-pilot-complete)
ověřil dvě nové publikace na stejných souřadnicích s jedinou rezervací u
poskytovatele. Druhá použila cache. Chybějící ISO kód kraje zůstal `null`.
Tento výsledek platí pro DEV, produkční nasazení nedokládá.

`node tools/prepare_geography_functions.mjs` pouze sestaví
`build/functions-geography` a `build/firebase-geography.json` (codebase
`geography`). Výpis příkazu stále používá slovo `inactive`. Skutečnou fázi
určuje [konfigurace](../../functions/geography_configuration.js) podle prostředí.
Při vydání dodržujte [pravidla nasazení](RELEASING.md) a [cílové prostředí](WEB_ENVIRONMENTS.md).
Nepoužívejte obecné `--only functions`.

**Oddělená příprava obsahových funkcí.** Níže uvedené příklady výběru
jednotlivých funkcí a záznamy starších nasazení slouží pro orientaci.
Konkrétní revizi a přepínače vždy ověřte pro cílové prostředí.

Obsahové callable mají oddělený vstup `functions/content.js`. Pro jejich
samostatnou přípravu spustit `node tools/prepare_content_functions.mjs` a
`npm --prefix build/functions-content ci`. Vznikne konfigurace
`build/firebase-content.json` s codebase `content`, která nevyžaduje
`GEOAPIFY_SERVER_KEY`. Příkladem cíleného vývojového příkazu je
`firebase deploy --config build/firebase-content.json --only functions:content:createShout --project shoutout-dev-46c81`.
Pro samostatné schválené nasazení veřejných komentářů použít stejný postup
s `--only functions:content:createComment`. Obě callable jsou nasazené ve
vývoji; klient je řídí nezávislými přepínači `serverShoutCreation` a
`serverCommentCreation`. Nepoužívat obecné `--only functions`, pokud souhlas
platí jen pro jeden endpoint.
`createPrivateReply` se vybírá samostatně přes
`--only functions:content:createPrivateReply`; je nasazená pouze ve vývoji.
Přepínač `serverPrivateReplyCreation` má výchozí hodnotu `false`, ve vývoji
je samostatně schválený rollout zapnutý; živé ověření všech tří druhů cíle,
přepnutí na veřejný komentář a úklid dvěma účty prošly.
Při nasazení 26. října jednou vypršel lokální desetisekundový discovery limit.
Samostatný import artefaktu prošel za přibližně 0,824 s; další nasazení prošlo
s jednorázovým `$env:FUNCTIONS_DISCOVERY_TIMEOUT='30'`. Jde pouze o limit CLI,
nikoli provozní `timeoutSeconds: 15`. Tento postup popisuje
[oficiální dokumentace](https://firebase.google.com/docs/functions/tips#avoid_deployment_timeouts_during_initialization).
Příprava nic nenasazuje. Vždy připravovat z čistého schváleného commitu.
Připravený endpoint ukládání `toggleShoutSave` se po samostatném souhlasu vybírá
pouze přes `--only functions:content:toggleShoutSave` v projektu
`shoutout-dev-46c81`. Má stejné limity jako reakce (max. 1 instance, concurrency 1,
256 MiB, 15 s). Dne 29. října byl po souhlasu nasazený z `5fceccb`, revize
`toggleshoutsave-00001-fal`; App Check odmítnutí 401 je ověřené. Přepínač
`serverShoutSaves` je výchozí vypnutý; schválená vývojová aktivace `02b8b28`
prošla CI `40916381788` a je nasazená jako Hosting `8abd91f97aada32f`.
Živý cyklus uložení/odebrání prošel běžným i Business účtem včetně úklidu;
podrobnosti a návratová verze jsou v [WEB_ENVIRONMENTS](WEB_ENVIRONMENTS.md).
Pro obsahová hlášení se `createContentReport` po samostatném souhlasu vybírá pouze
`--only functions:content:createContentReport` v projektu `shoutout-dev-46c81`.
Používá společné Auth/App Check ověření, `europe-west3`, max. 1 instanci,
concurrency 1, 256 MiB a 15 s. `serverContentReports` zůstává výchozí vypnutý;
aktivace vyžaduje otestovanou Function a zvlášť schválený vývojový rollout.
Schválená Function byla 29. října nasazená z `79082d8`, revize
`createcontentreport-00001-yas`; parametry i HTTP odmítnutí bez App Check 401
jsou ověřené. Aktivace `be5a88f` prošla CI `40922593743` a běží na dev Hostingu
jako `884138efa765d64a`. Živé testy tří typů, duplicity, cooldownu, moderační
fronty i úklidu prošly; omezení a důkazy jsou v TESTING.md a PROJECT_STATUS.md.

Lokálně připravené mazání komentářů se po samostatném souhlasu vybírá pouze
`--only functions:content:deleteComment` v projektu `shoutout-dev-46c81`.
Obsahový artefakt zahrnuje nový endpoint s Auth/App Check, `europe-west3`,
min. 0 / max. 1 instancí, concurrency 1, 256 MiB a 15 s. Po výslovném souhlasu
byl 30. října nasazený z `34f7cad` (CI `41090758502`), revize
`deletecomment-00001-zuc`; skutečné limity a odmítnutí bez App Check 401 ověřené.
Přepínač `serverCommentDeletion` zůstává výchozí vypnutý; vývojová aktivace
`fcbc23d` je po úspěšném CI `41091651584` nasazená ve vývoji jako Hosting
`8d7e3f3fed920529`. Živé testy tří rolí i úklid prošly; počet se snížil
3 → 2 → 1 → 0, právě tři receipt a rate eventy zůstaly zachované.
nevypínat přímé zápisy v Rules před schváleným rolloutem a živými testy.
Limit používá dosavadní bucket `delete` (120/hodinu, 1 s), nikoli `interaction`.
Oprávnění podle Rules zůstává autor nebo moderátor (důvěryhodný level >= 3
nebo existující legacy membership); nejde o novou regionální politiku.
Nová operace neuzavírá report a nepřidává moderační audit, sankce ani rekurzivní
úklid. Tyto navazující kroky patří do stávajících samostatných milníků.

Reakce na Shouty mají samostatný selektor
`--only functions:content:toggleShoutReaction`. Vývojová Function byla po
souhlasu vlastníka nasazená ze zdrojů `5262784` a je `ACTIVE`, revize
`toggleshoutreaction-00001-lek`, Node.js 22, 256 MiB, timeout 15 s, max. jedna
instance/concurrency 1. Vývojovou aktivaci řídí `serverShoutReactions`;
produkce a reakce na komentáře se tím neaktivují. Klient ignoruje historický
HTTP výsledek a UI se řídí realtime daty; po nejasném selhání stejné kliknutí
opakuje se stejným klíčem v rámci otevřené relace.

`toggleCommentReaction` má samostatný selektor
`--only functions:content:toggleCommentReaction` a stejné malé provozní limity.
Po souhlasu vlastníka je ve vývoji `ACTIVE`, revize
`togglecommentreaction-00001-dit`, zdroje `8a8d057`, Node.js 22, 256 MiB,
timeout 15 s, max. jedna instance/concurrency 1. Klient ji používá pouze po
zapnutí nezávislého `serverCommentReactions`, který vývojová konfigurace po
souhlasu zapíná; produkční zůstává vypnutá. Příprava přes
`tools/prepare_content_functions.mjs` ji pouze přibalí; neznamená souhlas
s jejím nasazením ani s aktualizací ostatních Functions.

**Historický návrh geografie, nepoužívat při nasazení.** Původní postup
počítal s Google Geocoding API, `GOOGLE_MAPS_API_KEY`, regionem `europe-west1`
a dávkovým doplněním dat před aktivací TTL. [Revize MVP-13](../plans/GEOGRAPHY_MVP_READINESS.md#readiness-complete)
odhalila konflikt s archivními hlášeními a blokaci starého postupu při
aktivním feedu. [Původní nástroj](../../tools/backfill_shout_geography.mjs)
`backfill:geography` končí před načtením přihlašovacích údajů a voláním API.
Pro případný další převod vycházejte z [plánu řízeného přechodu](../plans/GEOGRAPHY_DEV_ROLLOUT.md)
a [nákladových kontrol](COST_SAFETY.md).

### 6. Storage pro screenshoty

V DEV funguje nahrávání příloh do 2 MiB. [Vydání podpory](FIREBASE_STORAGE_SETUP.md#bug-report-dev-result)
propojilo čtení přes `getBugReports` s pravidly a stávající minutovou
údržbou. Kontrolovat stav `bugReports` ve výsledku `retention-maintenance`,
počty selhání, nutnost pokračování a dobu do výmazu. [Lhůta přístupu
a postup úklidu](FIREBASE_STORAGE_SETUP.md#bug-report-retention) platí
i pro aktivní účty.

## Spuštění

Web s adresním našeptáváním:

```powershell
$geoConfig = Get-Content -Raw -Encoding UTF8 .geoapify.json | ConvertFrom-Json
node tools/web_environment.mjs prepare dev
flutter run -d chrome --dart-define-from-file=build/environments/dev.defines.json --dart-define="GEOAPIFY_API_KEY=$($geoConfig.GEOAPIFY_API_KEY)"
```

Android na vybraném zařízení:

```powershell
flutter devices
$geoConfig = Get-Content -Raw -Encoding UTF8 .geoapify.json | ConvertFrom-Json
flutter run -d DEVICE_ID --dart-define="GEOAPIFY_API_KEY=$($geoConfig.GEOAPIFY_API_KEY)"
```

Bez `--dart-define` lze procházet části aplikace, které adresu nepotřebují, ale
Business registrace ani vytvoření/změna pobočky se nesmí považovat za otestované.

## Automatické kontroly

Retence operací má kompatibilní fázi `079d053` nasazenou ve vývoji a živě
ověřenou všemi osmi cestami. Navazující cutover `9b748d7` prošel CI `41139730936`:
nejdřív aktualizovaných všech osm callable Functions, API ověřilo ACTIVE/revize,
pak samostatně nasazený `functions:content:cleanupOperationReceipts` ze stejné
čisté pracovní kopie. Nespouštět úklid proti starým Functions.
Schválený DEV plán je 02:15 UTC, nejvýše 500 receipt/běh; min. 0 / max. 1,
concurrency 1, 256 MiB, timeout 60 s, bez retry. Soukromý IAM endpoint/403
i první dva běhy jsou ověřené: odstraněn 1 prošlý testovací receipt, pak 0;
14 platných zachováno. Po zahájení úklidu se nesmí znovu povolit nový legacy
formát: pozastavení plánovače samo neobnoví již odstraněná potvrzení. Návrat
musí zachovat striktní server a timed klienta `079d053`. Produkční frekvence není
tímto rozhodnutá. Stav a důkazy: [TESTING](TESTING.md#retention-rollout).

Lokálně spusťte stejné kontroly jako CI:

```powershell
dart format --output=none --set-exit-if-changed lib test
flutter analyze
flutter test

Push-Location tools
npm ci
npm run test:tools
npm run test:rules
Pop-Location

Push-Location functions
npm ci
npm run lint
npm test
npm audit --omit=dev
Pop-Location

node tools/web_environment.mjs build dev --debug
```

Pokud Firestore Emulator v PowerShellu nenajde Java 21, použijte runtime Android
Studia pouze pro daný proces, například:

```powershell
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
Push-Location tools
npm run test:rules
Pop-Location
```

GitHub Actions v `.github/workflows/flutter.yml` čte Node.js z `.nvmrc` a kontroluje
formát, analyzátor, Flutter testy, čisté testy vývojových nástrojů, Firestore
Rules, Functions lint a unit testy i debug web build při pushi a pull requestu.
Npm cache obsahuje stažené balíčky, nikoli `node_modules`; `npm ci` zůstává
povinné pro oba lockfily. Firestore binárky jsou v cache
`~/.cache/firebase/emulators`, s klíčem podle OS a tools lockfilu bez fallbacku
na jinou verzi. Flutter cache zůstává zapnutá. První běh cache teprve naplní.
Každý krok má timeout 2–5 minut, celý job nadále 20 minut; žádná kontrola
nemá `continue-on-error`. Při chybě nebo zrušení se krok pokusí uložit pouze
Firebase/Firestore debug logy z kořene a `tools/` jako artifact
`emulator-diagnostics-<run_id>-<attempt>` na 7 dní. Emulatorový krok má zapnutý
debug výpis. Při úplném ukončení runneru není upload garantovaný.
Tato změna nepřidává automatické nasazování ani neuvolňuje pravidla vydání.
`npm audit --omit=dev` zůstává povinná lokální kontrola při změně Functions
závislostí; automatický `npm audit fix --force` se nepoužívá.
Povinné ruční scénáře pro dva účty, Business pobočky, realtime oznámení,
moderaci a různá zařízení jsou v `TESTING.md`.

## Nasazení webového dema

Hosting označený jako demo není samostatná Flutter build varianta. Jde o běžný
release web připojený k vývojovému Firebase projektu; po povolení používá
skutečnou polohu prohlížeče. Pevná poloha Litoměřice se do buildu nevkládá.
Produkční app Hosting site a SDK konfigurace už jsou připravené. Doména a
nastavení provozních služeb aplikace zatím nebylo ověřené. Buildy mají oddělené konfigurace a výstupy podle `WEB_ENVIRONMENTS.md`.

1. Ověřte čistý pracovní strom a cílový projekt.
2. Sestavte release s Geoapify hodnotou.
3. Nasaďte Hosting s explicitním project ID:

```powershell
git status --short
node tools/web_environment.mjs build dev
node tools/web_environment.mjs deploy dev --project=shoutout-dev-46c81 --apply
```

`firebase.json` nastavuje SPA rewrite na `index.html` a zakazuje dlouhou cache pro
bootstrap, `main.dart.js` a `version.json`. Tím se omezuje stav, kdy prohlížeč po
nasazení stále ukazuje starou verzi. CLI může upozornit na FlutterFire sekci
`flutter`; tato metadata používá FlutterFire CLI a Hosting konfigurace je vedle
ní samostatná.

Pravidla, indexy, Functions a Storage nenasazujte automaticky spolu s demem.
Každá část se nasazuje explicitním `--only` až po příslušných testech.

## Produkční webové MVP

Cílem je `go.shoutout-app.eu` ve stávajícím projektu `shoutout-production-a1b34`,
odděleném od vývoje. Webová aplikace `ShoutOut Web Production`, site
`shoutout-go-a1b34` a `config/prod.json` jsou připravené. Před nasazením
prověřit služby podle `WEB_ENVIRONMENTS.md`, připravit vlastní doménu Hostingu,
Auth Action URL a autorizované domény, nasadit pravidla, indexy a potřebné
služby a projít bránu v `../LAUNCH_READINESS.md`.

Kořenový `firebase.json` nasazuje ověřený vývojový Flutter build z `build/web-dev`;
`presentation/firebase.json` nasazuje statický web. Při budoucím nasazení je
třeba explicitně určit project ID, app Hosting site a pracovat v kořeni repozitáře. ID
projektu `shoutout-production-a1b34` je společné; rozdílný je Hosting site.
Výchozí site `shoutout-production-a1b34` patří vstupní stránce a app build
jej odmítá. Tlačítko na vstupní stránce má být veřejně nasazené až po
zprovoznění cílové aplikace.

## Android release

Účty, testovací kanály, fyzické ověření zařízení a cesta do produkce jsou
podrobně popsané v plánu
[mobilního testování a distribuce](../plans/roadmap/MOBILE_DISTRIBUTION_PLAN.md).

1. Vytvořte vlastní upload keystore a bezpečně ho zálohujte mimo repozitář.
2. Zkopírujte `android/key.properties.example` na ignorovaný
   `android/key.properties` a vyplňte `storeFile`, `storePassword`, `keyAlias` a
   `keyPassword`.
3. Zvyšte `version` v `pubspec.yaml`.
4. Sestavte Play Store bundle:

   ```powershell
   $geoConfig = Get-Content -Raw -Encoding UTF8 .geoapify.json | ConvertFrom-Json
   flutter build appbundle --release --dart-define="GEOAPIFY_API_KEY=$($geoConfig.GEOAPIFY_API_KEY)"
   ```

Release bez `key.properties` je záměrně nepodepsaný; projekt nikdy nesmí použít
sdílený debug klíč pro distribuovanou verzi. Před Google Play ještě splňte
produkční bezpečnostní a právní body v `../TODO.md`.

## Tajemství a konfigurace

| Hodnota | Kde patří | V Gitu |
|---|---|---|
| Firebase web/Android/iOS client config | `config/*.json` (web), `firebase_options.dart`, `google-services.json`, `GoogleService-Info.plist` | ano; veřejná identifikace projektu |
| Geoapify API key | `.geoapify.json` → `--dart-define` | ne; ve výsledném klientu je viditelný, proto restrikce a kvóty |
| `GEOAPIFY_SERVER_KEY` | Firebase Functions secret pro `enrichShoutGeography` a `cleanupOperationReceipts` | nikdy |
| service-account JSON | lokální bezpečné úložiště / CI secret | nikdy |
| Android keystore a hesla | mimo repo + `android/key.properties` | nikdy |
| testovací e-maily a hesla | `docs/local/` | nikdy |

Před zveřejněním historie spusťte kontrolu na skutečné privátní klíče, hesla,
service-account soubory a hodnoty Geoapify. Firebase client API key sám o sobě
není důvod k odstranění z klienta, ale musí mít správné aplikační restrikce.

## Konečný účtový úklid v DEV

Pro nově aktivované žádosti vytváří účtový worker soukromý `accountPurgeJobs`
s termínem původní request createTime + 60 dní. Existující minutový Scheduler
upřednostňuje splatný purge, nejvýše 1 job / 50 kroků; nepřidává se nový job.
Stavy `needs-review`/`obsolete` vyžadují provozní kontrolu, nejsou právním holdem
ani novou retenční lhůtou. Nespouštět plošnou migraci historických žádostí.

Před aktivací ověřit přesné CI/artefakt, šest CG indexů včetně skutečných
dotazů a bucket bez versioning/retention policy/soft delete. V DEV je soft
delete schváleně vypnutý; starší již soft-deleted soubory tím nejsou zpětně
odstraněné. Produkční bucket policy se rozhoduje samostatně. Nenasazovat celý
`firestore.indexes.json` kvůli jiným dosud neschváleným TTL.
Podrobnosti, datové cesty a důkazy:
[ACCOUNT_RETENTION_PURGE_PLAN](../plans/accounts/ACCOUNT_RETENTION_PURGE_PLAN.md).

<a id="maintenance-incident-jan2"></a>

## Postup při incidentu a nedokončeném výmazu

Místní návrh z 2. 1. 2027 pro MVP-21 a MVP-22. Zprávy níže odpovídají
zdrojům ve větvi. V prostředí nejdřív ověřit konkrétní nasazenou revizi.
[Upozornění na registrace v DEV](REGISTRATION_OBSERVABILITY_2026-12-21.md#notification-delivery-jan1)
nepokrývají tyto úlohy. Zápis varování sám nikomu nepošle oznámení.

### Převzetí a omezení dopadu

1. **Provozní pracovník** založí omezeně přístupný případ. Uvede náhodné
   číslo, prostředí, službu, revizi, čas prvního příznaku a zjištění v UTC,
   druh chyby, počty, poslední doložený úspěch a čas další kontroly.
   Potvrdí převzetí. Při nedostupnosti předá případ zástupci a poté vedení.
   Chybějící potvrzení nesmí uzavřít výstrahu.
2. **Bezpečnostní kontakt** při podezření na cizí přístup, únik do logu,
   ztrátu dat nebo obnovení smazaných údajů zapojí správce údajů ihned.
   Zajistí omezení přístupu k dotčeným kopiím, uchování nezbytných důkazů
   a posouzení podle [postupu pro incidenty](../plans/MVP_21_LEGAL_REVIEW.md#incident-response).
   Do běžného hlášení, e-mailu a Gitu nepatří UID, adresy, obsah, tokeny,
   cesty příloh ani původní výjimky. Podrobnosti zkoumat u zdroje s oprávněním.
3. **Provoz** zastaví předání obnovované kopie a další rizikové kroky.
   Zjistí, co se skutečně zapsalo i při ztrátě odpovědi. Před případným
   návratem ověří oprávnění k zásahu, poslední prověřenou verzi, její
   kompatibilitu s uloženými daty a plán ověření. Nespouštět hromadný
   přepis ani návrat databáze jen kvůli chybě aplikace. Zachovat omezení
   přístupu, původní termíny, rozpracované úlohy a pozdější rozhodnutí.

### Jak odlišit čekání od chyby

| Signál | Ověření a další krok |
|---|---|
| `account-deletion-shout-job` nebo `account-deletion-job-recovery` s chybou, `failed`, `needsReview`, `purgeFailed`, `purgeNeedsReview` nebo problémem indexu | Oddělit skrytí obsahu, odebrání přístupu, archivaci a konečný výmaz. Vyhledat odpovídající soukromou úlohu jen v oprávněném prostředí. Postupovat podle kontroly níže. |
| `expirationInvalid` větší než nula | Zkontrolovat změnu platnosti mezi výběrem a transakcí, veřejnou dostupnost i index. Neprodlužovat platnost. Počítadlo zachytí jen již vybrané položky, nikoli všechny dokumenty s chybějícím či vadným časem. |
| `retention-maintenance` s varováním nebo chybou | Rozlišit selhání celé úlohy a dílčí fázi. U příloh a log ověřit dokument, konkrétní generaci souboru, skutečnou dostupnost a dokončení návazné práce. Při nejasné shodě objekt ponechat chráněný. |
| Chybí výsledek plánovaného běhu nebo úloha vrací 5xx | Porovnat poslední běh plánovače s revizí, odpovědí služby a časem posledního posunu. Nedostupnost samotného monitoringu řešit také. U obou minutových úloh se nelze spoléhat na opakování téhož volání plánovačem. |
| `deferred-budget`, `needsContinuation`, obsazená úloha či zaplněná dávka | Zkontrolovat další běh, změnu uložené verze a stáří nejstarší splatné položky. Opakování bez posunu nebo překročení termínu eskalovat i při úspěšných odpovědích. |

### Ověření konkrétního výmazu

- Porovnat projekt, UID a původní serverový čas vzniku žádosti
  s [úlohou konečného výmazu](../../functions/account_purge_guard.js).
  Zkontrolovat stav Auth a příslušnost dat ke stejnému účtu. Novou identitu
  se shodnou adresou nebo jinou žádost nepovažovat za pokračování staré.
- Zkontrolovat původní splatnost, fázi, verzi, dobu platnosti zámku
  a další pokus. Při aktivním zámku nespouštět druhého pracovníka.
  Po přechodné chybě sledovat pokračování ze známé pozice. Ověřit i výsledek
  již potvrzených transakcí a smazání generace před opakováním.
- U `needs-review`, `obsolete`, změny generace či žádosti, existujícího
  účtu Auth nebo neprokázané identity přerušit ruční zásah. Neodstraňovat
  doklad, nepřepisovat zámek ani kurzor a neposouvat termín. Provoz s druhou
  pověřenou osobou určí příčinu, doloží vlastnictví a předá přesně omezený
  návrh opravy ke schválení. Zastavená úloha bez dalšího pokusu se v příští
  dávce nemusí objevit.
- Před uzavřením druhá osoba ověří výsledek proti [rozsahu úklidu](../plans/accounts/ACCOUNT_RETENTION_PURGE_PLAN.md)
  včetně rolí, indexů, archivu, příloh, kopií u dodavatelů a povolených
  výjimek. Doloží, že zůstala zachována cizí data, vymazané údaje nelze
  načíst ani vrátit při [obnově](../MVP_SERVER_PLAN.md#restore-restart-jan2)
  a navazující běhy pokračují. Zmizení úlohy nebo samotné odhlášení nestačí.
  Podpora zaznamená výsledek každé části žádosti, naváže na původní termín
  a předá odpověď ověřeným kanálem. Zbývající kopie a nápravu dál sleduje.

**Před spuštěním** doplnit jména, zastupitelnost, dostupné kontakty,
schválené reakční časy, příjemce a prahy. Ověřit doručení i výpadek
monitoringu, skutečné převzetí, návrat a kontrolu po opravě. Návrh
nepřiděluje oprávnění ani nemění pravidla výmazu.

## Rekonstrukce stejné aplikace – kontrolní seznam

- [ ] Flutter projekt používá stejný package name, závislosti, assety, font a
  Material 3 téma.
- [ ] Android, iOS a web jsou registrované ve správném Firebase prostředí.
- [ ] Email/Password Auth, ověření e-mailu a autorizované domény fungují.
- [ ] Firestore Rules a indexy jsou nasazené a celé rules testy procházejí.
- [ ] Datové kolekce a atomické invarianty odpovídají `../reference/DATA_MODEL.md`.
- [ ] Obrazovky, navigace, breakpointy a stavy odpovídají
  `../reference/UI_SPECIFICATION.md` a značkové tokeny `design/README.md`.
- [ ] Geoapify autocomplete je předán přes `--dart-define`, omezený a otestovaný
  na Business registraci i CRUD provozoven.
- [ ] Serverové geokódování Geoapify je buď nasazené se samostatným secretem, nebo je prostředí
  zřetelně označené jako bez regionálního obohacení.
- [ ] App Check je nakonfigurovaný pro skutečné podporované klienty před
  zapnutím enforcementu.
- [ ] Business role a profily vznikají při serverovém schválení žádosti.
  Rules blokují přímou aktivaci klientem.
- [ ] Všechny kontroly z této stránky a ruční hlavní toky z
  `../reference/PRODUCT_FLOWS.md` prošly.
- [ ] Web Hosting servíruje novou verzi bez staré cache a `/admin` funguje.
- [ ] Produkční projekt, klíče, testovací účty, monitoring, zálohy a retenční
  joby jsou oddělené od dema a dokončené podle webové brány v `../TODO.md`.
  Platby patří do pozdější monetizační etapy.
