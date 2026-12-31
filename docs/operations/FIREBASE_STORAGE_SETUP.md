# Firebase Storage – Business loga a obrázky k hlášením chyb

Firebase Storage ve vývojovém projektu `shoutout-dev-46c81` slouží pro Business
loga i obrázky přiložené k hlášením chyb. Textová hlášení zůstávají funkční i
bez přílohy. Produkční webové MVP potřebuje vlastní bucket, pravidla a nákladové
pojistky v existujícím projektu `shoutout-production-a1b34`, který aplikace
sdílí s prezentací. Samostatný je Hosting site aplikace, nikoli další projekt.

## Business loga

[Serverová správa log](../plans/BUSINESS_LOGO_SAFETY.md)
má [dokončený pilot a úklid v DEV](../plans/BUSINESS_LOGO_RUNTIME_READINESS.md#dev-pilot-complete).

1. Aktivní Business účet může i bez prémia odeslat přes `updateBusinessLogo`
   obrázek PNG 512 × 512 px do 2 MiB. [Server](../../functions/business_logo_image.js)
   dekóduje pixely, ověří rozměry a odstraní metadata.
2. Server spravuje `businessLogos/{uid}/logo-{version}.png`, odkaz v obou
   profilech, náhradu i úklid předchozí verze. [Datový model](../reference/DATA_MODEL.md#identita-a-účet)
   popisuje vazbu na profil.
3. Přihlášený uživatel s ověřeným e-mailem přes SDK přečte aktuální logo
   uvedené ve veřejném profilu, pokud majitel není označen jako smazaný.
   Při výměně nebo odebrání klient přímo do Storage nezapisuje ani nemaže.

V [základní šabloně](../../storage.rules) je přepínač správy log vypnutý.
[Aktivní varianta pravidel](../../tools/rules/business_logo_candidate.mjs)
blokuje přímé zápisy i mazání log z klienta. Při kontrole porovnej vydanou
verzi s připravenou variantou pro dané prostředí. Pro web je v DEV ověřené
CORS pro GET z obou domén vývojového Hostingu.

<a id="bug-report-retention"></a>

## Hlášení chyb a jejich obrázky

**Místní verze z 31. prosince 2026.** Změny fronty, čtení i úklidu jsou
připravené pouze ve vývojové větvi. V DEV zůstává dřívější přímé čtení.
Původní klient načetl 50 hlášení a až pak je seřadil. V emulátoru tak
chybělo nejnovější z 51 hlášení. Autor a správce mohli se znalostí cesty
číst obrázek i po odstranění dokumentu, pokud soubor zůstal v úložišti.
Tento výsledek nepopisuje skutečný obsah úložiště v DEV.

[Formulář](../../lib/src/profile_support.dart) umožňuje vybrat a odebrat
obrázek, zobrazuje náhled i průběh nahrávání a vyžaduje potvrzení, že
příloha neobsahuje hesla ani zbytečné osobní údaje. Podporuje JPG, PNG
a WebP do 2 MiB. Při výběru požaduje šířku nejvýše 1920 px.

1. [Zápis textu](../../lib/limited_writes.dart) a původní rezervace limitu
   tvoří jednu transakci. Otevřený formulář při nejasné odpovědi zachová
   ID a ověří vlastní poslední událost. Po zavření formuláře se koncept
   neukládá. Teprve po potvrzení dokumentu `bugReports/{reportId}` klient
   nahrává soubor na `bugReports/{uid}/{reportId}/screenshot`.
2. [Kontrola nahrání](../../lib/bug_report_submission.dart) rozliší shodu
   metadat, potvrzené chybění a neurčitý výsledek. Pouze při potvrzeném
   chybění může autor zrušit vazbu na obrázek. Při ztrátě potvrzení klient
   soubor naslepo nemaže. Uživatel se dozví, zda se k uloženému textu
   podařilo připojit obrázek. Nové soubory požadují `private, no-store`.
3. [Pravidla Firestore](../../firestore.rules) uzavírají přímé čtení
   textů a seznamů. [Pravidla Storage](../../storage.rules) nechávají přímé
   nahrání a čtení jen ověřenému autorovi při shodě otevřeného hlášení,
   termínů, cesty a parametrů souboru. Přepsání je zakázané. Vlastní
   odstranění souboru je možné i po ztrátě vazby.
4. [Fronta](../../lib/bug_report_inbox.dart) volá
   [getBugReports](../../functions/bug_reports.js). Server ověřuje App Check,
   způsobilost účtu a roli. Od moderátora lze číst text, obrázek může
   načíst pouze administrátor nebo owner. Server odděleně ověří přístup
   před stažením konkrétní verze i po něm. Do klienta vrátí bajty bez
   odkazu ke stažení. Přímé čtení cizího souboru přes Storage je zavřené
   i pro ownera. [Pravidla Storage](https://firebase.google.com/docs/storage/security/rules-conditions)
   sama nemohou současně číst tři dokumenty pro roli, zákaz a hlášení.
5. Stránka projde nejvýše 50 záznamů sestupně podle serverového času
   vytvoření a ID. Vrací jen otevřené a platné položky. Po prázdné
   mezistránce může následovat další. Fronta se načítá při otevření,
   návratu z pozadí a ruční obnově. Změny jiných uživatelů se v otevřené
   kartě neodebírají průběžně. Vypršení skryje text i náhled. Skrytí karty
   nebo ztráta relace zahodí načtená data.

### Konec přístupu a ověřený výmaz

[Společná hranice](../../functions/bug_report_policy.js) je dřívější
z `expiresAt` a serverového `createdAt` plus 60 dní. Odchylka klientských
hodin tedy neprodlouží přístup. Fyzické odstranění je následné. Jeho
prodlení závisí na objemu, běhu údržby a úspěchu mazání.

[Údržba](../../functions/receipt_cleanup_handler.js) sdílí závěrečný čas
s geografií bez nového Scheduleru. [Úklid](../../functions/bug_report_cleanup.js)
vyžaduje aktivní `maintenanceState/retentionControl`. V jednom průchodu
zpracuje nejvýše deset dokumentů pro každý ze dvou časových dotazů
a jednu stránku nejvýše deseti souborů z vyhrazeného prefixu. Kontroluje
vazbu, verzi dokumentu a generaci souboru. Po smazání souboru ověří
jeho nepřítomnost a až potom odstraní příslušné prošlé hlášení. Samostatně
dohledává soubory po ztrátě vazby. Přerušený průchod využívá soukromé
kurzory v `maintenanceState/bugReportCleanup`, po dokončení je odstraní.
Jiná generace, neznámý formát nebo trvalá chyba vyžadují kontrolu správce.
Do provozního výstupu patří jen stav a počty. Úklid smazaných účtů
zůstává samostatný.

<a id="bug-report-dev-preparation"></a>

### Příprava přechodu v DEV

Dne 31. prosince 2026 prošel [zdroj `629f468`](https://github.com/MikeyBeatz/ShoutOut/commit/629f46808f092ad0aa8f4be2d61a39e4ba570b9e)
[úplným CI](https://github.com/MikeyBeatz/ShoutOut/actions/runs/53027574895)
včetně všech 29 požadovaných kontrol, 1 189 testů Flutteru a 38 testů
společného běhu Firestore a Storage. Místní sestavení release sloužilo
jen ke kontrole kompilace. DEV se nezměnil.

Při místním porovnání souhlasilo 69 souborů [návratového webu](WEB_ENVIRONMENTS.md#staff-city-search-dev)
a 85 souborů předchozí údržby ze zdroje `fc0a303` bez souboru prostředí.
Kontrola nových závislostí našla 128 modulů pro `content.js` a 87 pro
`receipt_cleanup_schedule.js`. Otisky původních pravidel odpovídají
[Firestore](WEB_ENVIRONMENTS.md#technical-logs-dev) a [Storage](../plans/BUSINESS_LOGO_RUNTIME_READINESS.md)
z posledních doložených vydání. Čerstvá živá kontrola zbývá.

| Složená pravidla při normalizaci LF | SHA-256 pro zdroj `629f468` |
|---|---|
| Firestore | `1cd07ffa1cfcc04fdd4d2c0a14f549a861c95b96664abc5fc98631b3e13f283c` |
| Storage | `1ddaac21be6b37c2f4ff9f68837a7dc45b0030461be70ce61584d719f3f6234f` |

Lokálně prošly [čtyři scénáře příloh](../../tools/rules/storage.rules.test.mjs)
na obou kombinacích pravidel. Pro výchozí variantu se používá původní
právní doklad, pro DEV varianta z 27. listopadu 2026. Firestore pro DEV
skládá [stávající nástroj](../../tools/nickname_dev_release.mjs) s aktivním
archivem, logy firem, pobočkami a přezdívkami. Storage používá
[stejný přepínač pro firemní loga](../../tools/rules/business_logo_candidate.mjs).
Při znovupoužití cesty emulátory odmítly starý soubor a přijaly nový.
Server odmítne i generaci, jejíž číslo nedokáže SDK přesně reprezentovat.

Pro příští schválené vydání do `shoutout-dev-46c81` v `europe-west3`
připravit jen následující změny. Tato větev sama ještě není aktivační verzí.

| Součást | Navržený rozsah | Ověření před pokračováním |
|---|---|---|
| `getBugReports` | Nová čtecí funkce v [content.js](../../functions/content.js), Node 22, CPU 1, 256 MiB, min 0, max 1, souběh 1, timeout 15 s, App Check | Nejdřív zapnout pouze čtení, ověřit odmítnutí bez identity a rozdělení přístupů mezi role. |
| Firestore, Storage a web | Vydat složená pravidla a připravený klient v jednom okně. Zachovat [profil webu DEV](WEB_ENVIRONMENTS.md#staff-city-search-dev) včetně Systémového dohledu. | Starý otevřený klient po uzavření přímého přístupu vyžaduje obnovu. Ověřit stránkování, přílohu, ztrátu relace a konec přístupu. |
| `cleanupOperationReceipts` | Teprve po schválení rozsahu mazání zapnout [samostatný přepínač](../../functions/bug_report_cleanup.js) ve stávající minutové úloze. Zachovat geografii, limity, stávající vazby a timeout 60 s. | Zkontrolovat první průchod, prodlení, případné chyby a další průchod bez opakovaného výmazu. |

- [Serverové čtení](../../functions/bug_report_host.js) i úklid jsou
  výchozí vypnuté. Samotné vydání tohoto klienta nebo samotná změna
  pravidel by starou frontu znefunkčnily. Před nasazením ověřit starší
  ID, časy, cesty, případné dříve vydané odkazy, počet objektů, politiku
  bucketu, náklady, oprávnění a dobu pro zpracování. Starý odkaz s tokenem
  prověřit zvlášť. Zákaz čtení v pravidlech nedokládá jeho odvolání.
- Pro aktivační zdroj sladit [test výchozího stavu čtení](../../functions/bug_reports.test.js)
  se zapnutím v DEV, zachovat testy vypnutí a cizího cíle. Vyžadovat
  úplné CI přesného zdroje, shodu artefaktů a čerstvou kontrolu
  výchozích revizí služeb, pravidel i webu.
- Přechod neprovádět během otevřeného [auditu MVP-15](REGISTRATION_OBSERVABILITY_2026-12-21.md#live-audit-preparation).
  Při změně Hostingu před auditem znovu připravit a ověřit auditní
  i návratový web. Původní [zkouška předání](../../tools/registration_native_bucket.mjs)
  navíc kontroluje shodu vydaných pravidel Storage.
- Při potížích zastavit jen úklid hlášení jeho samostatnou volbou a
  zachovat kurzory. Použít kompatibilní klient a server. Při selhání čtení
  nechat frontu dočasně nedostupnou. Neobnovovat přímý přístup k prošlému
  obsahu. Dokončený výmaz je nevratný.

## Stav po aktivaci Blaze a postup pro nové prostředí

Blaze i vývojový Storage bucket jsou aktivní. Následující postup zůstává
zachovaný pro obnovu nebo založení dalšího prostředí; nákladové pojistky se řídí
samostatným dokumentem `docs/operations/COST_SAFETY.md`.

1. Ověřit Blaze, správný billing account a dokončený checklist nákladových
   pojistek. Samotné rozpočtové upozornění účtování nezastaví.
2. Ve Firebase Console otevřít Storage → **Get Started** a založit výchozí bucket.
   Vývojový bucket používá `US-EAST1`. Náklady posoudit pro cílové prostředí.
3. Při prvním nasazení pravidel používajících `firestore.get()` nebo
   `firestore.exists()` potvrdit výzvu Firebase CLI k přidělení role
   `roles/firebaserules.firestoreServiceAgent` Storage service agentovi. Bez této
   role se požadavky závislé na čtení Firestore mohou zamítnout.
4. Ověřit, že název bucketu odpovídá `storageBucket` ve
   `lib/firebase_options.dart`; případnou odlišnost opravit přes FlutterFire CLI.
5. Ověřit profil správy log, pravidla obou služeb a CORS pro cílové
   domény. Vydání provést podle [pravidel vydávání](RELEASING.md) s výslovným
   cílem a odpovídajícím sestavením pravidel.
6. Ověřit, že `_imageAttachmentsEnabled` v `lib/src/profile_support.dart` je `true`
   pro přílohy hlášení chyb, a samostatně ověřit upload Business loga.
7. Web sestavit s konfigurací cílového projektu; produkční aplikace patří na
   app site `shoutout-go-a1b34` pro `go.shoutout-app.eu`, nikoli na Hosting site
   statické prezentace ve stejném produkčním projektu.

## Povinné ověření před zapnutím příloh a log

- Aktivní Business účet nahraje a nahradí logo přes server. Běžný účet
  ani cizí firma logo nezapíše. Ověřený uživatel ho může zobrazit.
- Textové hlášení projde i bez obrázku.
- JPG, PNG a WebP do 2 MiB projdou a zobrazí průběh.
- Nepovolený typ, prázdný soubor a soubor nad 2 MiB jsou odmítnuté.
- Obrázek se bez potvrzení o osobních údajích neodešle.
- Cizí uživatel, moderátor ani senior moderátor přílohu nepřečtou.
- Vlastník hlášení, oprávněný administrátor a owner přílohu přečtou.
- Při zamítnutí dokumentu nahrávání nezačne. Při ztrátě odpovědi ověřit
  jediný zápis a zachování potvrzené přílohy.
- Doložit pravidelný úklid dokumentu i souboru po 60 dnech.
  Pro aktivní účet prošlo ověření v emulátorech. V DEV dosud chybí.
- Nastavit monitoring velikosti bucketu, počtu nahrání a nákladů.

## Zkouška předání pro MVP-15

Dne 22. 12. 2026 se na `shoutout-dev-46c81.firebasestorage.app` zapnula
ochrana `publicAccessPrevention=enforced` s kontrolou verze metadat 3 → 4.
[Zkouška předání v DEV](REGISTRATION_OBSERVABILITY_2026-12-21.md#dev-handover-drill)
ověřila čtení dvou soukromých verzí v Cloud Shellu z počítače.
Anonymní čtení obou verzí skončilo HTTP 401. Po úklidu souborů a dokladu
ochrana zůstala zapnutá. Pravidla, CORS ani doba uchování se nezměnily.

## Produkční poznámka

V DEV je od dokončení account purge schváleně vypnutý soft delete bucketu,
aby budoucí smazání účtových souborů po 60 dnech nepřidávalo obnovitelných
sedm dní. Produkční politika tím není rozhodnutá. Account purge je ověřený
pro vlastní businessLogos/bugReports prefix, nikoli obecný cleanup všech
hlášení aktivních účtů. [Protokol a důkazy](../plans/accounts/ACCOUNT_RETENTION_PURGE_PLAN.md).

Před veřejným spuštěním ověřit [pravidelný úklid hlášení](#bug-report-retention)
také pro aktivní účty. Samotná hodnota `expiresAt` soubor ze Storage nemaže.
