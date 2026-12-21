# MVP-15 · Přednačtení a sledování registrací, 21. 12. 2026

[Stav](../PROJECT_STATUS.md) · [Kritéria](../MVP_SERVER_PLAN.md#app-check) ·
[Audit 16. 12.](REGISTRATION_AUDIT_RETRY_2026-12-16.md#dev-result) ·
[Předání 20. 12.](REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-c90-result)

Vlastník schválil místní přípravu, ověření, dokumentaci, commit, push a CI.
Živá aktivace, vytváření účtů, změna kvót a odesílání zpráv zůstávají mimo
tento úsek. Všechny nové funkce jsou ve výchozím stavu vypnuté.

## Co se podařilo ověřit čtením v DEV

V projektu `shoutout-dev-46c81` byl před implementací připojen vlastní
registrační handler. E-mailová reCAPTCHA byla OFF a služba App Check pro
Auth neměla nastavený režim vynucení. V Cloud Monitoring bylo 0 pravidel
upozornění a 0 kanálů. Výsledek platí pro tento projekt a čas kontroly.

Opakované čtení stejného okna 16. 12. od 20:44:32,790 do 21:14:46,879 UTC
přes [sběr metrik](../../tools/registration_protection_audit.mjs) odpovídalo
uloženým souhrnům ve všech čtyřech skupinách. Žádný interval nepřekročil
hranici okna.

| Tok | Tokeny | Verdikty | Pozorování skóre |
|---|---|---|---|
| Registrace heslem | 2 platné, 1 chybějící | 2 úspěšné, 1 `failed_in_audit` | 2 |
| Přihlášení heslem | 2 platné | 1 úspěšný | 1 |

App Check pro Auth má samostatně 12 výsledků ALLOW/VALID. V prvním shluku
kolem 20:48 UTC se překrývají intervaly chybějícího i platného tokenu,
úspěšného i nepříznivého verdiktu. Agregace neumožňuje přiřadit tyto
čtyři údaje jedné akci ani určit viníka. [Dokumentace metrik](https://docs.cloud.google.com/identity-platform/docs/recaptcha-metrics)
váže verdikt na přítomnost tokenu. Přednačtení může vysvětlit rozdíl
v počtu požadavků, příčinu `failed_in_audit` nechává otevřenou.

Další kontrola nad odděleným pilotem 20. 12. od 11:26:20,790 do
11:56:20,790 UTC potvrdila na revizi `registrationcreateguarddev-00001-qot`
dvě odpovědi HTTP 200 a jednu HTTP 403 při známé pauze. Tento pilot
proběhl s nativní ochranou vypnutou. Reset uvnitř AUDIT stále není doložený.

## Klient

Přihlašovací obrazovka i nová Business registrace využívají
[společné přednačtení](../../lib/auth_protection.dart) pro výchozí Auth
instanci. Oprava již podané Business žádosti ho nespouští. Web zavolá
[initializeRecaptchaConfig](https://firebase.google.com/docs/reference/js/auth#initializerecaptchaconfig)
při otevření formuláře. Souběžné vstupy sdílejí jednu operaci. Po úspěchu
zůstává konfigurace v paměti stránky. Po chybě je možný nový pokus při
dalším otevření obrazovky. Aplikace sama znovu neodesílá přihlašovací údaje.
Rychlé odeslání před dokončením přípravy může stále využít běžný postup SDK.
Příprava nečeká na heslo a neblokuje přihlášení ani reset.

Příkaz připraví pouze oddělený místní soubor
`build/environments/dev.registration-preload.defines.json`.

```powershell
node tools/web_environment.mjs prepare dev --archive --business-identity=active --registration-protection=compatible --nickname=active --registration-preload
```

Přepínač vyžaduje chráněný webový profil DEV. Běžné vydání, produkční profil
a mobilní aplikace jej nepřebírají. Pro návrat stačí použít původní konfiguraci
a novou instanci stránky. Profil míří do DEV, pro místní ověření použít
izolovanou sadu se simulovanými odpověďmi. Samostatnou e-mailovou stránku
ani poskytovatele Google a Apple tento úsek nemění.

## Rozhodnutí serveru

[Handler](../../functions/registration_guard_dev_host.js) připravuje volitelný
jednořádkový JSON jen pro přesnou hodnotu
`SHOUTOUT_REGISTRATION_GUARD_DIAGNOSTICS=true`. Provozní konfigurace ji
neobsahuje. Zápis nastává po výsledku ověřeného callbacku mimo transakci.
Obsahuje jen `message=registration-guard-decision`, `version=1` a výsledek.

| Výsledek | Význam |
|---|---|
| `reserved` | Nová rezervace. Samotné dokončení účtu tím není doložené. |
| `replay` | Dříve povolená událost bez další spotřeby. |
| `ip_limit`, `global_limit` | Dosažená kvóta. Při souběhu obou rozhoduje první kontrolovaný globální limit. |
| `paused` | Záměrná pauza. |
| `unavailable` | Chyba včetně časového limitu. Případný pozdní commit se automaticky nevrací. |

Diagnostika nepřebírá IP, UID, kontakty, otisky, požadavek, tokeny ani
výjimky. Při chybě výstupu pokračuje původní rozhodnutí. Události před
ověřením podpisu a chyby startu handleru se neposuzují jako platná rozhodnutí.
Výpis může chybět a nepoužívá se k účtování. Před případným zapnutím ověřit
také metadata a retenci systémových logů. Vypnutí vynecháním volby.

## Upozornění

[Místní generátor](../../tools/registration_alerts.mjs) vrací tři vypnuté
návrhy bez kanálů. Nepoužívá přihlášení, síť ani systémové logy. Ukázková
čísla jsou pouze pro test hranic.

```powershell
node tools/registration_alerts.mjs 10 3 2
```

Každý vstup určuje první počet, který má za pět minut vyvolat upozornění.
V pořadí jde o všechny požadavky, HTTP 403 a HTTP 5xx. Druhé dvě skupiny
jsou podmnožiny první. Filtry zahrnují pouze `registrationcreateguarddev`
v `europe-west3` daného DEV projektu. [Cloud Run request_count](https://docs.cloud.google.com/monitoring/api/metrics_gcp_p_z#run)
měří požadavky doručené revizím. Zahrnuje opakování a nemusí zachytit
odmítnutí před kontejnerem. [Prahové podmínky](https://docs.cloud.google.com/monitoring/api/ref_v3/rest/v3/projects.alertPolicies)
sčítají série napříč revizemi. Místní náhled z úplného pětiminutového
souhrnu vrátí pro prázdný vstup `no-data`. Opožděné nebo chybějící
vzorky samy o sobě nepotvrzují klid. Tyto prahy neslouží k blokování.

Při upozornění ověřit revizi, čas pauzy, podíl opakování a druh odmítnutí.
Prověřit také dostupnost služby včetně chyb před spuštěním callbacku.
Neobnovovat kvóty ani automaticky nevypínat ochranu. Případný návrat
upozornění omezit na deaktivaci vlastních nových pravidel.

## Ověření a zbývající podmínky

Místně prošlo 66 Flutter testů, analýza dotčených souborů, sestavení webu
s přednačtením, 24 [scénářů v izolovaném Chrome](../../tools/run_registration_web_tests.mjs)
na SDK 12.19.0, 33 serverových testů, lint změněných Functions a 116 testů
nástrojů. V Chrome simulace studené chráněné registrace potřebovala dva
požadavky, po dokončené přípravě jeden. Při chybě přednačtení se ověřil
běžný postup SDK. Žádný živý Auth požadavek ani hodnocení. Testy dále
ověřily souběh, opakování, nedostupnost, obě kvóty, pauzu, selhání
diagnostiky, filtrování služby a prahové hodnoty.

Před živým krokem vybrat provozní prahy, příjemce a způsob bezpečného
ověření doručení. Prověřit náklady a dostupnost metrik. Samostatně připravit
řízené ověření nativní ochrany včetně resetu, přihlášení a rizikových
pokusů s podmínkami návratu. Ověřit i App Check pro Firestore. Trvalé
vynucení a produkční část zůstávají otevřené. Váhy MVP se nemění.

[Implementace 470514e](https://github.com/MikeyBeatz/ShoutOut/commit/470514ed8de75da47c7a3ea17a94d70a188beeb6)
prošla [úplným CI 50772395869](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50772395869)
na první pokus. Ověřena shoda zdroje, větve a všech 29 povinných kroků.
Běžný CI build ponechal přednačtení vypnuté. Sestavení se zapnutou volbou
bylo místní a neslouží k nasazení.

<a id="notification-proposal"></a>

## Návrh dalšího kroku ke schválení

Pro samostatnou kontrolu v DEV lze použít existující metriky Cloud Run bez
nového nasazení aplikace a bez dalších registrací. Zkušební prahy 10 požadavků,
3 odpovědi 403 a 2 odpovědi 5xx za pět minut jsou kandidáti pro uzavřený DEV.
Dosavadní krátký pilot nedává podklad pro produkční prahy. Nejprve posoudit
delší běžný provoz, cenu a zvolený kanál. Vyžádat souhlas k přesným prahům,
příjemci a testovací zprávě. Adresu neukládat do repozitáře.

Před aktivací porovnat filtry se skutečnými časovými řadami. Připravit
vypnuté zásady a ověřit jejich načtené nastavení, identitu projektu a kanál.
Ověřit doručení odděleně od místní simulace podmínek. Pokud nelze vyvolat
bezpečný koncový test bez nových účtů, ponechat ověření skutečného incidentu
otevřené. Při odchylce zastavit aktivaci a vrátit pouze vlastní změny.
Vlastní diagnostika a změny režimu Auth nejsou k této kontrole potřebné.

<a id="notification-deferred"></a>

## Stav upozornění v DEV po schválení 21. 12.

Vlastník vybral příjemce a odložil zřízení adresy a doručovací test.
Kontrola 12:26 UTC v `shoutout-dev-46c81` potvrdila tři vypnutá pravidla
ze zdroje `470514e` po [úplném CI 50772395869](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50772395869).
Prahy jsou 10 požadavků, 3 odpovědi 403 a 2 odpovědi 5xx za pět minut.
Kanálů bylo nula. Nezakládat znovu pravidla. Po zřízení adresy zkontrolovat
jejich shodu, připojit vybraný kanál a před zapnutím ověřit doručení.
Kontaktní adresu do repozitáře neukládat. Upozornění zatím nikoho nevarují.

<a id="native-audit-preview"></a>

## Příprava auditu nad existující Identity Platform

Původní `plan` připravuje prvotní přechod z Firebase Auth a `retry-plan`
navazuje na konkrétní prosincové pokusy. Původní souhlasy, záznamy o zastavení
a podmínky návratu zůstávají uzavřené. Pro současnou Identity Platform použít
tyto dva [čtecí příkazy](../../tools/registration_protection_dev.mjs).
Vyžadují stávající přihlášení Firebase CLI. Druhý příkaz uvádí historický
příklad s časy v UTC.

```powershell
node tools/registration_protection_dev.mjs native-plan
node tools/registration_protection_dev.mjs native-report 2026-12-16T20:44:32.790Z 2026-12-16T21:14:32.790Z
```

[Náhled](../../tools/registration_native_audit.mjs) kontroluje přesný DEV projekt,
stávající `beforeCreate`, poskytovatele, tenanty, e-mailovou ochranu, roli
služby, spravovaný webový klíč, dostupné metriky a původní režimy.
Výstup nemůže spustit změnu prostředí. Oba příkazy odmítají `--apply`,
nečtou účty, nezapisují pilotní relaci ani neposílají zprávy.

[Sběr](../../tools/registration_protection_audit.mjs) kontroluje každou
[stránku Cloud Monitoring](https://docs.cloud.google.com/monitoring/api/ref_v3/rest/v3/ListTimeSeriesResponse).
I při HTTP 200 neúplné výsledky s `executionErrors` či `unreachable` ukončí
sběr bez vydání dílčího součtu. V dosavadním běžícím auditu se tak uplatní
větev `monitor-failed` a pokus o návrat. Prázdná úspěšná odpověď JSON
`{}` znamená `no-data`. Ověřit i opožděné vzorky. Přesahy intervalů jsou
ve výstupu `overlap`. Výsledky Firestore podle služby, zdroje a verdiktu
se mohou překrývat, proto je nesčítat.

### Ověřené výsledky

- 21. 12. ve 13:03 UTC náhled nad DEV potvrdil stávající Identity Platform
  a registrační ochranu. E-mailová reCAPTCHA, App Check pro Auth i pro
  Firestore byly OFF. V týdnu do 21. 12. 12:38 UTC měl Auth 81 ověření
  ALLOW/VALID cílového webu. Žádná ze tří metrik Firestore nevrátila vzorek.
- Při přehrání prvních 30 minut auditu 16. 12. výše vyšlo pět tokenů,
  čtyři verdikty, tři pozorování rizika a 12 platných ověření App Check
  pro Auth. Bez přesahu intervalů. U registrací byl jeden chybějící token
  a jeden nepříznivý verdikt. Jejich vzájemnou vazbu nelze určit.
  [Žádost o reset](https://docs.cloud.google.com/identity-platform/docs/recaptcha-enterprise)
  se sleduje samostatně jako `getOobCode`. V tomto okně chybí.
  Počty žádostí samy nedokládají doručení e-mailu nebo úspěch změny hesla.
- 154 cílených testů nástrojů prošlo v Node 22.23.4. Zahrnují záměnu
  projektu, chybějící ochranu, staré oprávnění, vady první i další stránky,
  rozlišení chybějících dat a součet 99 + 1 přes dvě stránky.
  [Izolovaný Chrome](../../tools/run_registration_web_tests.mjs) prošel 26/26
  scénářů s SDK 12.19.0. Při simulovaném AUDIT po přednačtení proběhly
  registrace, přihlášení a žádost o reset každá jedním požadavkem s oběma
  tokeny. Bez skutečných hodnocení, živých registrací a změn konfigurace.

### Další krok před samostatným živým souhlasem

1. Připravit přesný zdroj a ověřené sestavení s přednačtením, samostatný
   záznam nového běhu a bezpečný návrat všech tří režimů. Dnešní zapisovací
   nástroj vrací jen dvě nastavení. Náhled žádnou změnu nepovoluje.
2. Navržené pozorování je AUDIT pro e-mail a UNENFORCED pro App Check
   u Auth a Firestore. Zachovat stávající registrační ochranu, bez změn IAM,
   limitů a pravidel. Předem vymezit cílový účet, úklid a náklady.
3. V jednom klientském bloku ohraničeném 30 minutami ověřit registraci,
   ověření e-mailu, reset v okně, přihlášení novým heslem a oprávněné čtení
   Firestore. Zachovat mez 20 kroků, zastavení při 100 pozorovaných tokenech
   nebo verdiktech a při chybě monitoringu. Zaznamenat časy bez údajů účtu.
4. Potvrdit návrat výchozího stavu i při přerušení. Po doběhnutí metrik
   zvlášť posoudit chybějící, zamítnuté a nepřiřazené výsledky a kontrolu
   rizikových pokusů. Před vynucením je nutná další revize a rozhodnutí.
   MVP-15 zůstává otevřené.

<a id="local-native-window"></a>

## Místní ověření návratu tří nastavení

Příprava navazuje na [úplné CI zdroje fd33cb0](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50807703179).
Původní postup pro přechod na Identity Platform mění pouze dvě hodnoty.
Pro nové okno se třemi režimy se nesmí použít. V simulaci by v osmi z 27
kombinací potvrdil návrat i s Firestore mimo OFF.

[Nový postup](../../tools/registration_native_window.mjs) přijímá v testech
místní transport a hodiny. Nemá živý vstup, přihlašovací údaje ani nasazení.
Původní příkazy `native-plan` a `native-report` zůstaly pouze čtecí.

- Předpokladem je výchozí OFF pro všechna tři nastavení, připojená
  registrační ochrana a přesný zdroj s úplným CI. Kontrola vydání porovná
  soubory včetně `app-config.json`, manifest a očekávaný profil s přednačtením,
  zapnutým archivem, správou firem a přezdívek. Test používá vzorový artefakt.
  Stávající přepínač pro přednačtení nadále povoluje jen místní přípravu.
- Od prvního záměru běží jediné 30minutové okno. Před každou změnou se
  uloží záměr, po ní se čte výsledek. Po ověření AUDIT / UNENFORCED /
  UNENFORCED lze otevřít novou stránku. Úspěšně načtená konfigurace vydrží
  v paměti stránky. Ve třech simulovaných akcích s přednačteným OFF chyběl
  token reCAPTCHA, s AUDIT byl třikrát přítomný. To nevysvětluje jednotlivý
  historický verdikt a nenahrazuje živé měření.
- Kontrola sedmi skupin metrik každých 60 sekund končí také při neúplných
  datech, zpoždění, STOP, 20 krocích nebo 100 pozorovaných tokenech či
  verdiktech. Metriky mohou přicházet se zpožděním. Dosažený práh je signál
  pro zastavení, nikoli pevná kvóta služby.
- Návrat čte samostatně každé nastavení, mění pouze zaznamenané režimy
  tohoto běhu úzkou maskou a po ztrátě odpovědi čte skutečný stav. Cizí
  vynucení ponechá. Dokončení vyžaduje tři potvrzené OFF. Změnu chráněné
  konfigurace eviduje zvlášť. Výsledek vždy vyžaduje posouzení člověkem.
- Při výpadku počítače se obnova sama nespustí. Po návratu přístupu lze
  otevřít původní záznam s výhradním zámkem pouze pro úklid. Nedostupný
  disk, CI, účet správce nebo API mohou obnovu zdržet. Před živým souhlasem
  připravit nezávislý nouzový postup a výhradní přístup napříč pracovními
  kopiemi. API nezajišťuje atomický zápis všech tří změn.

V Node 22.23.4 prošlo 337 testů registrace včetně 12 nových v
[sadě nástrojů](../../tools/registration_protection_dev.test.mjs). Pokryto
27 kombinací návratu, přerušení před a po každém zapínacím zápisu,
ztráta šesti odpovědí jednotlivě, opětovné otevření záznamu, odmítnutí
cizího zdroje a 29 kontrol po sedmi skupinách za simulovaných 30 minut.
DEV zůstává beze změny. Až po zvláštním schválení živého přechodu plánovat
jednu osobní registraci, ověření, reset a přihlášení uvnitř okna spolu
s oprávněným čtením vlastního profilu a dohodnutým úklidem.
Upozornění čekají na zřízení adresy a samostatné ověření doručení.
