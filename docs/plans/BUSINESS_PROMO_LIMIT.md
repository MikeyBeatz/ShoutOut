# Business promo: dva současně aktivní Shouty

## Schválený místní rozsah

Vlastník 4. prosince 2026 schválil místní dokončení [BL-026](../BACKLOG.md#bl-026)
včetně implementace, funkčních testů, dokumentace a společného commit/push/CI.
Samotné nasazení, živá data, nové Auth účty a další zátěžové testování nejsou
součástí tohoto úseku. Kapacitní testy zůstávají odložené.

- Firma smí mít nejvýše dva aktivní propagované Shouty napříč svými pobočkami.
- Zvýraznění a propagační okénko téhož Shoutu dohromady spotřebují jedno místo.
- Samotná prodloužená platnost bez propagace místo nespotřebuje.
- Dnešní identitou firmy je Business účet / `businessProfiles/{uid}`. Nová
  identita firmy napříč více účty ani pravidla duplicitních registrací nevznikají.
- Autorizace, dosavadní interval publikování, denní limit, retence a archivace
  zůstávají zachované. Nezavádí se předplatné ani placené oprávnění.

## Serverový zápis

`functions/business_promo_limit.js` připravuje změnu soukromé evidence
`businessProfiles/{uid}/serverState/promo` ve stejné transakci jako zdroj,
index, živý stav, potvrzení operace a dosavadní limity.
Evidence drží nejvýše dvě ID Shoutů a jejich termíny, bez kopií textu nebo polohy.
Prázdná evidence se odstraní; případný zbytek pokryje existující účtový purge
Business podstromu. Firestore Rules se nemění a klientský přístup k evidenci
musí být odmítnutý i vlastníkovi účtu a staff rolím.

Společný `createFeedRuntime` plánuje evidenci v `indexWriter.prepareBatch`.
Změny se seskupí podle autora, každá firma má nejvýše jeden zápis evidence
v dávce. Čtení proběhnou před apply; zápis evidence se započítá do původního
společného rozpočtu 450 zápisů. Při překročení limitu se neprovede žádný
částečný zdrojový zápis ani rate/receipt/index změna.

Za aktivní se počítá promo zdroj se stavem `active` a termínem pozdějším než
serverový čas. Platí dřívější z `expiresAt` a doloženého `publicUntil`.
Hraniční rovnost už místo neblokuje. Obě boolean pole i podporované staré
`businessPromotion: highlighted/spotlight` se vyhodnotí stejně jako feed;
jednotlivá ID se deduplikují.

Při každém skutečném zabrání místa se autorovy zdroje znovu ověří dvěma
omezenými OR dotazy, každý nejvýše tři dokumenty. Evidence slouží současně
jako společný transakční záměr pro souběžné publikace. Proto její zastarání
během vypnuté funkce nepovolí po opětovném zapnutí překročení limitu.
Nejde o sken všech Shoutů nebo poboček. Čtení feedu, reakce a další změny,
které promo členství nemění, tím žádné nové promo dotazy nezískají.

Plná omezená stránka není důkazem úplného seznamu. Nové zabrání místa při
neprokázaném přeplnění skončí bezpečným odmítnutím. Samotné mazání nebo
uvolnění však projde a z neúplných výsledků nesmí vyrobit zdánlivě úplnou
dvoumístnou evidenci. Běžné odstranění, expirace, moderace a účtové skrytí
využívají společný writer. Samotné pozastavení Business nebo ban neuvolní
místo zdroje, který zůstává aktivní.

## Vypnutí a indexová příprava

`businessPromoLimitConfiguration.enabled` má výchozí hodnotu `false`.
Schválená DEV aktivace se vybírá pouze serverovým prostředím
`SHOUTOUT_BUSINESS_PROMO_PHASE=active` a přesným projektem shoutout-dev-46c81.
Fáze off/compatibility/rollback, chybějící volba, emulátor a ostatní projekty
limit nezapnou. Neznámá fáze nebo rozporné projektové proměnné jsou chyba.
Vypnutá cesta nečte ani nezapisuje promo evidenci. Zapnutí bez společného
feed runtime nebo skutečně zapojeného writeru musí skončit odmítnutím.

[Samostatný indexový návrh](BUSINESS_PROMO_INDEX_PLAN.json) obsahuje tři
složené indexy pro `authorId`, `status`, příslušné promo pole a `expiresAt`.
Jeden starý enum index obslouží obě hodnoty; žádná duplicitní definice není
potřeba. Neobsahuje field výjimky ani TTL změny. Globální indexový katalog
se v této vypnuté místní fázi nemění a nic se do cloudu neaplikuje.

Budoucí DEV aktivace vyžaduje samostatný přesný rozsah, ověření indexů,
stávajících aktivních promo zdrojů a všech writer hostů, které mohou měnit
jejich životní stav. Místní příprava není důkaz nasazení nebo živé akceptace.

## Klient a ověření

Přesné odmítnutí `resource-exhausted / business-promo-active-limit` dostane
srozumitelnou hlášku ve všech deseti jazycích. Ostatní chyby zachovají své
zpracování. Rozepsané hodnoty ani původní idempotentní požadavek se při
zobrazení hlášky nezahodí.

Emulátorové regrese pokrývají dvě pobočky a druhy propagace, kombinaci obou
funkcí, opakování, souběh, expiraci, vlastní/moderační odstranění a účtové
skrytí, staré aliasy, vypnutí/opětovné zapnutí a atomický zápisový rozpočet.
Jsou součástí existujícího `npm run test:business-review`; samostatný nový
CI workflow, měřicí generátor nebo cloudová služba nevzniká.
Klientské testy ověřují přesný výběr hlášky, deset překladů a zachovaný model
rozepsaného požadavku. Skutečný klientský a DEV průchod patří až k aktivaci.

<a id="local-results"></a>

## Původní místní výsledek

Implementace je připravená ve větvi `feature/business-promo-active-limit`,
pracovní kopie `build/reviews/business-promo-limit`, výchozí přepínač stále
`false`. Nezávislá čtecí revize backendu, klientské chyby a indexových tvarů
nenašla po doplnění zapisovaného fence při obnově další blokující problém.

- 10/10 nových promo regresí prošlo ve skutečném místním Firestore emulátoru,
  bez přeskočených případů. Včetně závodu bez krytí dosavadním cooldownem,
  obnovy se stejnou expirací a společného rollbacku karty, archivu a evidence.
- Souvisejících 25 Business a Rules případů v širší sadě prošlo, včetně nové
  kontroly nepřístupnosti promo evidence všem klientským rolím.
- 3/3 nové klientské testy a 26 souvisejících testů překladů a opakování prošly.
  Změna se neopírá o živý UI průchod; ten zůstává až k aktivaci.
- Analyzátor aplikace, formát pěti Dart souborů a serverový lint prošly.
  Čtyři testy sestavení funkčních balíčků ověřily i úplné runtime závislosti.

Zdroj [0e2efece98339dd9c68a4c37f7b2f2c989c8382d](https://github.com/MikeyBeatz/ShoutOut/commit/0e2efece98339dd9c68a4c37f7b2f2c989c8382d)
má [úspěšné úplné CI 47371549207](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47371549207). Celá Business/Rules sada v něm
prošla 35/35 bez přeskočení včetně nového promo modulu; prošly i ostatní
povinné projektové kontroly a sestavení webu. Výsledek patří k místnímu
vypnutému kódu. Implementace i automatické ověření jsou započítané bez změny
vah; nasazení a živá akceptace se tím nedokládají.

Z této práce neproběhlo žádné nasazení, živý zápis, vytvoření Auth účtu ani
cloudové měření. Budoucí DEV aktivace se tím nepovoluje.

## Návrh dalšího DEV kroku

Čtecí audit současného zapojení našel sedm existujících hostů, které mohou
změnit obsazení promo míst: createShout, deleteShout, prepareAccountDeletion,
removeReportedPublicContent, stepModerationCaseDecision,
accountDeletionRequestCreatedDev a resumeAccountDeletionJobsDev.
Samotné reakce, komentáře, geografie nebo změna Business stavu obsazení
aktivního Shoutu nemění. Nová Function ani Scheduler z tohoto návrhu neplynou.

Před živým zapojením bude nutné splnit přesný schválený rozsah pro DEV
shoutout-dev-46c81: ověřit tři indexy READY, stávající promo obsah, kompatibilní
přechod všech writerů a doběhnutí starých volání; připravit řízené ověření a
návrat. Původní místní souhlas sám nepovoloval živá testovací data.

<a id="dev-transition"></a>

## Schválený DEV přechod 4. prosince 2026

Vlastník výslovně schválil společný přechod a pilot (odpověď na
call_0f1f1a9e420f45bf9fb4b92c67bb2b91). Cíl je pouze shoutout-dev-46c81,
databáze (default), Standard, europe-west3; čerstvá čtecí inventura potvrdila
36 ACTIVE Functions a dva dosavadní plánovače. Sedm vybraných hostů má
min 0/max 1, concurrency 1, 256 MiB; pět callables timeout 15 s a dva účtové
hosty 60 s. Původní fáze archivu, moderace, loga a geografie se zachovají
individuálně podle současného nasazení, stejně jako IAM/secrets/prostředky.

1. Po testech, revizi a úplném CI přesného zdroje provést tři selektivní
   indexové změny podle čerstvého plánu/digestu. Bez TTL, výjimek a mazání
   ostatních indexů. Vyčkat READY a ověřit skutečné query tvary.
2. Připravit reprodukovatelné aktivní i návratové artefakty sedmi hostů.
   Nasadit pouze uvedené Functions, doložit zdrojové hashe, původní konfiguraci
   a 100% nové revize/doběhnutí starých přes stávající revision drain.
   Limit nepovažovat za provozně ověřený během smíšeného přechodu.
3. Nasadit DEV web s připravenou chybovou hláškou, zachovat dosavadní webové
   volby, právní verzi, překlady i hru/hudbu. Rules a plánovače neměnit.
4. Teprve při dostupném klientu založit nejvýše tři nové 24h promo Shouty
   pod existujícím TestBusiness. Dvě publikace obsadí dvě místa, další pokus
   má vrátit lokalizovaný limit se zachovaným formulářem a identitou požadavku.
   Po vlastním smazání prvního Shoutu zopakovat původní odmítnutý požadavek.
   Kombinace dvou promo funkcí se počítá jednou. Expirace a souběh jsou
   navíc doložené emulátorem; nové účty nebo pobočky nezakládat.
5. Testy odstranit běžnou cestou; historii, archiv a potvrzení operací ponechat
   původním lhůtám. Stávající obsah nad limitem se nemaže ani nezkracuje.

Návrat použije stejný přesně ověřený zdroj se serverovou fází rollback,
která pouze vypne promo evidenci a vynucení. Tři indexy mohou zůstat; návrat
nemění data/retence. Opětovné zapnutí vždy revaliduje skutečné zdroje.
Nesoulad projektu/CI/artefaktu/indexů/prostředků znamená zastavení přechodu.
Kapacitní testy, produkce, main, nové služby, klíče, role a Auth jsou mimo rozsah.

Stav této navazující etapy: DEV aktivace a automatické ověření jsou dokončené;
klientský pilot a jeho akceptace zůstávají otevřené. Metodika ani váhy se nemění.

Čtecí inventura před přípravou našla osm Shoutů a jednu platnou propagaci
TestBusiness, s původním koncem 5. prosince 2026 13:08:31 UTC. Tento obsah se
nezmění. Před pilotem se počet znovu ověří: pokud původní propagace ještě
zabírá místo, ověří se plný limit s ní a jedním novým testem; původní obsah
se nemaže. Celkový strop tří nových 24h Shoutů zůstává.
Indexový plán obsahuje právě tři chybějící definice, digest čtecího plánu
827e049eedd3e813d44e1cbd68b93b0347950c4844a7a887e23943c7ffb23a9a;
před aplikací se zbývající práce znovu porovná s tímto přesným plánem.
List API v tomto prostředí nepřijímá nenulový pageSize a může vrátit i jiné
kolekce. Nástroj používá výchozí stránku/kurzor, jiné kolekce téhož projektu
přeskakuje a cizí projekt odmítá; regrese to ověřuje.

Přípravné lokální ověření: Business/Rules 35/35 bez přeskočení; šest nových
konfiguračních/přechodových případů, jeden test skutečných aktivních i
návratových balíčků a čtyři existující testy závislostí, dohromady 11/11.
Serverový lint a dokumentační kontrola prošly. Následovalo úplné CI přesného
commitu; výsledek živého přechodu je doložený níže.

<a id="dev-rollout-results"></a>

## DEV výsledek – 4. prosince 2026

Zdroj [7fbea3bb7e7119573c2b24aefc08cfc204332ebc](https://github.com/MikeyBeatz/ShoutOut/commit/7fbea3bb7e7119573c2b24aefc08cfc204332ebc) /
[úplné CI 47383021430 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47383021430). Oba joby a všechny povinné kroky prošly;
Business sada35/35, tři artefakty/čtyři reporty mají ověřenou vazbu na commit.
Tři nové složené indexy jsou READY; skutečné omezené OR dotazy TestBusiness
vrátily1/0 dokumentů. Čtení ověření projektovalo pouze authorId, bez textů.
Po READY metadata se query krátce ještě odmítala kvůli budování indexů;
nasazení počkalo na skutečně úspěšné dotazy. Žádné jiné indexy/TTL se neměnily.

Sedm vybraných Functions má přesně ověřené zdrojové ZIP hashe a100% nové revize,
všechny předchozí revize RETIRED. Dosavadní prostředky/IAM/secrets, dalších29
Functions, Rules a dva joby jsou zachované. Fáze SHOUTOUT_BUSINESS_PROMO_PHASE
je active pouze v sedmi DEV hostech; jiné projekty zůstávají vypnuté.
Při místní přípravě chybělo propojení závislostí ve dvou nasazovacích balíčcích.
Všech328 existujících instalovaných verzí souhlasilo s lockfilem; doplněny
jen místní junction odkazy, bez nových verzí nebo změny zdrojového commitu.

Přísné porovnání zjistilo jednu platformní odchylku: createShout už nemá
explicitní FUNCTION_SIGNATURE_TYPE=http. [Functions Framework](https://github.com/GoogleCloudPlatform/functions-framework-nodejs#configure-the-functions-framework)
používá při nepřítomnosti výchozí HTTP. Ověřený endpoint nemá event trigger,
jeho entry point je createShout a HTTP callable odmítá nepřihlášené volání401.
Původní inventura i skutečný nový snapshot jsou zachované; samostatná
porovnávací kopie normalizuje pouze tuto jednu přesně doloženou hodnotu.
Tři kontroly potvrzují zachycení původního rozdílu, shodu po izolovaném
porovnání a odmítnutí jakékoli další změny aplikační fáze. Přísný zdrojový
nástroj zůstává beze změny. Environment není tvrzen jako doslovně identický.

DEV Hosting 6d4aa3e4ad4e6e5c:68 veřejných souborů +5 kontrol druhé domény souhlasí
s release. Lokální .last_build_id zůstává v build manifestu a podle původního
Hosting ignore se veřejně nevydává. Všech5 callables odmítá nepřihlášený POST.
Web zachovává právní verzi2026-11-27, archiv, moderaci, logo, překlady a hru.

Klientský pilot nyní probíhá. A uživatel publikoval omylem bez propagace;
je ověřený jako běžný 24h Shout s archivem a potvrzením. Promo místo
nespotřeboval, původní propagace zůstala zachovaná a jedno místo je volné.
A se započítává do celkového stropu tří nových testů. B je ověřený
s oběma promo funkcemi, archivem a potvrzením; evidence míst při prvním obsazení obsahovala právě původní propagaci a B, A se nepočítal.
C byl odmítnutý bez změny zdrojů, evidence i denního čítače. B následně
vlastně odstraněný, historie/archiv zachované a místo uvolněné. C poté prošel,
archiv a potvrzení ověřené. Uživatel potvrdil obě promo volby od prvního
pokusu beze změny před opakováním; živý C je tedy kombinovaný. Nyní2/2
(původní a C). Celkem tři nové testy; A/C čekají na běžný úklid.
Nové Auth účty nevznikly. Automatická kontrola ukončila Chrome ovládání, protože nedokázala
ověřit aktuální browser URL. Další krok je akceptace opravené hlášky při čerstvě ověřených2/2
a běžný úklid existujících A/C; strop tří nových Shoutů je již využitý.
Původní aktivní promo se nemaže. Žádné nové role, retence, prostředky,
plánovače, Rules, produkce/main nebo kapacitní testy. Celé MVP-18 není uzavřené.

## Nález při odmítnutí C

C byl serverově odmítnut: žádný nový Shout, evidence a denní čítač beze změny.
Klient ale ukázal obecnou chybu. Technický log nese resource-exhausted /
business-promo-active-limit [429]; tehdejší přesné rozpoznávání očekávalo tvar bez
HTTP suffixu. Klientská oprava byla následně schválená; backend a limity se nemění.
Původní formulář C už byl úspěšně odeslaný po vlastním smazání B.

<a id="web-429-fix"></a>

## Úzká klientská oprava skutečného webového tvaru chyby

Vlastník schválil opravu odpovědí na call_1e580308ddfd4f8396f3bbc0b275429f:
rozpoznat při resource-exhausted pouze business-promo-active-limit a skutečně
pozorovaný business-promo-active-limit [429]. Ostatní HTTP kódy, prefixy,
suffixy, nesouvisející kvóty a chyby se nesmějí změnit v promo hlášku.
Překlady se sdílejí, text [429] se uživateli nepředává. Nemění se formulář,
identita ani zmrazený požadavek; žádná automatická obnova nebo opakování.
Změna je pouze lib/l10n/operation_text.dart a odpovídající regrese.

Skutečný log TestBusiness měl resource-exhausted s business-promo-active-limit
[429]. Lokální FlutterFire převod zachovává tuto message; FirebaseException
toString k ní doplňuje jméno pluginu/kód a stack, nikoli HTTP suffix.
Regrese s tímto skutečným textem nejprve selhala na všech deseti překladech
a zprávě při opakování. Po opravě17 cílených testů PASS (3 promo +14 souvisejících
lokalizace/gateway/publication), analýza bez chyb a formát ověřený.

Revize, společný commit/push, úplné CI přesného zdroje i následný
DEV Hosting shoutout-dev-46c81 jsou dokončené; důkazy níže. Backend, Rules, IAM, indexy, retence a oba joby
zůstávají; žádné nové Auth nebo další Shouty nad existující A/B/C. Dokončení
živé klientské akceptace této hlášky zatím není doložené. Před případným
negativním ověřením znovu zjistit dvě aktivní promo místa; nepřipustit čtvrtý
testovací Shout. Do té doby A/C ponechat, B už je smazaný.

<a id="web-429-result"></a>

## Výsledek opravy hlášky – DEV

Zdroj [7590b3c757f1401e038dab6ec05eb4f1700e14d5](https://github.com/MikeyBeatz/ShoutOut/commit/7590b3c757f1401e038dab6ec05eb4f1700e14d5) /
[úplné CI47436464802 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47436464802). Oba joby a všechny povinné kroky prošly;
tři artefakty/čtyři reporty mají ověřenou vazbu na commit,36 kontrol zdrojových
hashů souhlasí. Regrese skutečného429 nejprve selhala; opravené cílené testy17/17,
analyzátor i formát prošly. Ostatní HTTP kódy a nesouvisející chyby se nerozpoznají
jako promo limit. Formulář ani identita opakované akce se nemění.

Nasazený pouze DEV web, Hosting ebde8d2d04ad0e27. Ověřeno68 veřejných souborů
web.app +5 firebaseapp.com proti manifestu a5 odmítnutých nepřihlášených
callables. Konfigurace a všechny assety včetně hry/hudby souhlasí s předchozím
release. Po nasazení všech36 Functions, Rules a oba joby doslovně souhlasí
s ověřeným snapshotem po původním7fbea3b přechodu. Backend/IAM/retence/limity,
indexy a prostředky se touto opravou neměnily; žádný nový účet nebo Shout.
Předchozí web6d4aa3e4ad4e6e5c zůstává návratový, se známou obecnou chybou429.

Místní důkazy: build/business-promo-429-full-ci-verified.json,
build/business-promo-429-web-build.json, build/business-promo-429-pipeline.json
a build/business-promo-429-web-proof.json. Původní backendové a pilotní důkazy
jsou zachované odděleně. Toto automatické ověření nenahrazuje živé přečtení
nové hlášky v klientu. Před negativním UI pokusem znovu ověřit plná2/2;
nevytvářet čtvrtý Shout. Potom zavřít odmítnutý formulář a vlastně odstranit
pouze A/C; B již odstraněný. Původní propagaci, archiv a potvrzení zachovat.
Živá akceptace, úklid a celé MVP-18 zůstávají otevřené, váhy beze změny.

<a id="dev-pilot-complete"></a>

## DEV pilot a úklid dokončené – 5. prosince 2026

Tato závěrečná kontrola uzavírá výše chronologicky otevřené pilotní kroky.
Web7590b3c/úplné CI47436464802 a backend7fbea3b/úplné CI47383021430 zůstávají
nasazené, Hosting ebde8d2d04ad0e27. Dokumentační checkpoint f3fa454 má lehké
[CI47441832298 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47441832298), které nenahrazuje aplikační CI.

Uživatel potvrdil správnou konkrétní hlášku limitu při plných dvou místech.
Po zavření formuláře, smazání testů a novém otevření „Přidat Shout“ byl formulář
prázdný; uživatel výslovně přijal toto chování. Tím není samostatně doložené
zachování polí bezprostředně po posledním odmítnutí. To zůstává ověřené místní
regresí; dřívější C navíc skutečně uspěl při opakování nezměněných obou promo
voleb po vlastním smazání B. Nové otevření formuláře není opakováním požadavku.

Závěrečné čtení DEV 2026-12-05T10:43:48.310Z potvrdilo:

- všechny tři schválené testy A/B/C mají status deleted;
- každému běží7 dní vlastní historie od dřívějšího odstranění a dalších60 dní
  archivu; původní neměnný obsah a správné archivní vazby jsou zachované;
- tři createShout i tři deleteShout potvrzení zůstala s původní7denní lhůtou;
- po začátku pilotu vznikly přesně tři Shouty účtu, žádný čtvrtý;
- soukromá evidence i skutečné omezené promo dotazy obsahují jen původní
  aktivní propagaci, A/B/C místo nedrží;
- všech osm původních Shoutů má shodná vybraná metadata i updateTime;
- všech36 Functions, Rules, oba plánovače a Hosting souhlasí s posledním
  ověřeným nasazením. Žádné prostředky, role, retence, Auth ani meze kvót se neměnily.

Čtecí závěr neprovedl žádný cloudový zápis. Důkaz je
build/business-promo-pilot-complete.json, navázaný na původní manifest
build/business-promo-pilot-7fbea3b.json a původní inventury/deployment proof.
Historické odmítnutí s obecnou chybou a oprava429 mají oddělené zachované důkazy.
Obsah nebyl fyzicky vymazán z archivu ani historie; dokončí jej běžná retence.
Další ruční promo test nezůstává. Tímto uzavíráme tento DEV podúsek, nikoli celé
MVP-18, společnou Business regresi nebo produkční/startovní bránu. Váhy a již
uzavřené implementační/ověřovací stavy se nemění; pouze doplňujeme důkazy.
Kapacitní testy nadále odložené, main a produkce nezměněné.
