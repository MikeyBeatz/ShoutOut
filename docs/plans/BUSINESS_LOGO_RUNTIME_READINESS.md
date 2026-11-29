# F-03 – obnova uploadu a provozní příprava

**Aktuální stav 29.11.2026: DEV pilot je dokončený a uklizený.**
[Závěrečný důkaz a meze akceptace](#dev-pilot-complete). Následující datované
části zachovávají jednotlivé fáze přípravy; jejich někdejší „vypnuto/čeká“
není aktuální provozní stav. Celé Business/MVP tím nejsou uzavřené.

## Schválení a aktuální stav

Vlastník schválil společný místní balík: trvalá obnova stejného uploadu po
zavření prohlížeče, 10 nových uploadů za hodinu/účet, vypnuté serverové
zapojení a úklid, indexový/návratový plán, regrese, dokumentace a push/úplné CI.
Původní sedmidenní okno a účtová retence se nemění. Bez nasazení, živé
inventury/zápisů, Auth účtů nebo nových klíčů/služeb.

Místní balík je dokončený. Zdroj **e63837d904e16d961a8cfeaa5adb00ac477b92c4**
má [úspěšné úplné CI 46164824318](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46164824318)
včetně browser/klient/server/Rules/archiv/purge/Storage regresí a web buildu.
DEV zůstává nezměněné; tento úspěch nedokládá živý rollout ani cloudový závod.

## Klient a souběžné karty

[IndexedDB](../../lib/indexed_business_logo_store.dart) používá samostatný
projektový namespace a klíč účtu. Neprovádí migraci databáze přečtení.
Na účet drží nejvýše jeden PNG do 2 MiB nebo žádost o avatar, původní
logické ID, čas místního konce a vazbu časovaného požadavku. Neukládá Auth,
App Check tokeny, e-mail nebo hlavičky.

Vložení žádosti i uložení původního časovaného klíče jsou atomické
compare-and-set transakce. Dvě karty proto pro stejný payload převezmou
stejný klíč. Síť se spustí až po potvrzení místního zápisu. Při výpadku
IndexedDB se přenos neprovede. Potvrzení odstraňuje pouze vlastní klíč,
nikoli novější žádost jiné karty.

[Gateway](../../lib/business_logo_gateway.dart) obnoví frontu při přihlášení
nebo startupu, pokud je serverový přepínač zapnutý; Profil nabízí opakování.
Změna účtu obnovu pozastaví. Nejednoznačné chyby a vyčerpaná kvóta zachovají
původní payload. Jednoznačné obrazové odmítnutí, zrušení a serverová expirace
jej uvolní; nový klíč se při retry nikdy nevymýšlí.

Místní žádost platí nejvýše sedm dní od místního vytvoření. Prošlé bajty se
při další aktivitě uklízí přes časový index po nejvýše 50 záznamech; zavřený
prohlížeč nemůže sám fyzicky čistit data. Server dál nezávisle vynucuje své
původní termíny. Potvrzené mazání účtu odstraní PNG a uloží tombstone,
který zastaví opožděné zápisy. Selhání místního mazání nezmění úspěšné
serverové smazání na chybu; serverová kontrola účtu dál brání publikaci.
Také návratový klient ponechá hook pro odstranění dříve uložených bajtů.
Nativní přepínač zůstává false, místní nativní store je pouze paměťový.

## Server a provozní profil

[Jádro](../../functions/business_logo.js) rezervuje nové povolení ve stávající
první transakci kontroly účtu. Klouzavá hodina má nejvýše deset časových
značek v soukromém `businessProfiles/{uid}/logoState/quota`; je společná všem
zařízením. Obrazově neplatné nové uploady limit čerpají, stejný již
rezervovaný/potvrzený požadavek znovu ne. Odstranění loga limit nečerpá.
Neplatný dekódovaný obraz má terminální receipt, takže jeho retry opětovně
nedekóduje. Potvrzení reserved/rejected/complete/cancelled mají stále původních
sedm dní a již existující receipt/účtový úklid; quota spadá pod Business podstrom.

[Samostatný wrapper](../../functions/business_logo_host.js) není exportovaný
z aktivních content/account Functions a není uvedený v nasazovací konfiguraci.
Má připravený profil europe-west3, App Check, min0/max1, concurrency1,
256 MiB a 15 s. Výchozí false končí bez konstrukce Storage klienta.
Při zapnutí vyžaduje soukromý `businessLogoMaintenance/current`:
schemaVersion 1, kladná celočíselná revision a mode off/active/paused.
Mode/revize se ověřují také transakčně před citlivými kroky a po Storage I/O.
Tento dokument není nyní založený v DEV.

[Údržbový runtime](../../functions/business_logo_runtime.js) a
[adaptér](../../functions/business_logo_cleanup_adapter.js) jsou vypnuté a
zatím nezapojené do živého workeru. Jeden úsek má nejvýše 50 objevených řádků
a měkkých 5 s mezi kroky, lease 120 s a trvalý kurzor po každém řádku.
Studený restart bezpečně opakuje právě rozpracovaný krok; jiný vlastník
lease zastaví mazání i zápis starého checkpointu. Neplatný řádek zaznamená
needsReview a neblokuje další stránky. Prázdná aktivní cesta má jeden
control get a jeden prázdný omezený dotaz, bez lease zápisů; false nemá I/O.
Nejde o nový Scheduler job ani scan všech účtů.

Měkký rozpočet nepřerušuje probíhající databázové/Storage I/O. Zapojení do
stávající 60s úlohy musí před DEV doložit společný časový rozpočet s dosavadním
receipt/read úklidem a moderačním reaperem; samotný samostatný test jej nedokazuje.

## Index a naměřená práce

[Čistý indexový plán](../../tools/business_logo_index_plan.mjs) vyžaduje přesný
DEV projekt a úplný čerstvý snapshot jediného pole `logoState.cleanupAt`.
Přidává collection-group ASC a zachovává collection ASC/DESC. Neznámou
explicitní výjimku odmítá; PATCH maska mění pouze indexConfig, nikdy TTL.
Živý digest a READY důkaz mohou vzniknout až po samostatně schválené inventuře.

Po sloučení kvóty s první kontrolou účtu byly v emulátoru naměřeny SDK pokusy:

| Operace | Document reads | Writes | Transakční pokusy | Nové objekty |
|---|---:|---:|---:|---:|
| První upload | 57 | 8 | 7 | 1 |
| Potvrzené opakování | 10 | 0 | 1 | 0 |
| Náhrada | 61 | 8 | 8 | 1 |
| Odstranění / avatar | 40 | 7 | 6 | 0 |

Před sloučením měl nový první upload 76 reads/9 pokusů; tato meziverze se
nevydává. Původní potvrzený retry zůstal bez nových zápisů/objektů. PNG fixture
6 275 B, request JSON 8 524 B, peak dva objekty. Nejde o cloudovou latenci
ani fakturaci: čísla nezahrnují index-entry reads, GCS API/přenosy a cloudový souběh.

## Výchozí DEV postup – čtecí krok dokončený

1. Po úspěšném úplném CI přesného zdroje provést čtecí inventuru aktuálních
   logo referencí, starých objektů a indexu, bez obrázků/tokenů. Tento krok
   je již dokončený a doložený v následující části.
   Staré objekty nejsou důkazem dodržení dvou slotů. Existující osiřelý planner
   vyžaduje digest, updateTime a generace; sporné objekty se bez rozhodnutí nemažou.
2. Předložit jeden přesný živý plán: index/digest, nová Function, zapojení
   existujícího cleanupOperationReceipts s ověřeným společným rozpočtem,
   control, klient, kompatibilní návrat, kandidátní Firestore/Storage Rules
   a vymezený pilot. Scheduler, account retence a ostatní role se nemění.
3. Po samostatném souhlasu a CI aktivačních commitů nejprve připravit index,
   server a klienta; teprve po doložení kompatibility uzavřít přímé zápisy
   a zapnout control/údržbu. Staré otevřené klienty/nativní buildy s přímým
   uploadem nelze vydávat za kompatibilní.
4. Návrat po uzavření Rules musí zachovat serverovou cestu a nový formát
   potvrzení. Bezpečná pauza controlu ponechá čtení současného loga a
   reference, zastaví změny; nevrací přímé uploady a nemaže aktuální soubor.
   Starší web s vypnutou serverovou cestou není plnohodnotný návratový klient.
5. Pilot ověří restart/taby, náhradu/odstranění, SDK oprávnění, skutečné GCS
   generation preconditions, pauzu/návrat a úklid. Cloudový závod emulátor
   neprokazuje. Žádné nové živé fixture ani Auth účty tímto místním plánem
   nejsou povolené. Ruční průchod seskupit na konec.

Celé Business MVP, jeho nasazení a produkční akceptace zůstávají otevřené.

<a id="dev-read-only-inventory"></a>

## Čtecí DEV inventura – 28. listopadu 2026

Vlastník navazujícím „pokračuj“ schválil čtecí inventuru a přípravu přesného
plánu. Provedeno jen v projektu `shoutout-dev-46c81`, bez cloudových zápisů,
změn SDK konfigurace, právních přijetí nebo Auth účtů. Čteny byly vybrané
profilové reference/metadata, názvy a generace souborů, konfigurace a existující
provozní logy. Nebyly čteny obrázky, kontaktní údaje ani download tokeny.
Přihlašovací token zůstal uvnitř dosavadního CLI toku, bez uložení do inventury.

| Vrstva | Čerstvě potvrzený stav |
|---|---|
| Firestore | Standard, europe-west3; 23 uživatelských profilů, 2 Business profily |
| Loga | 0 profilových referencí, 0 objektů v `businessLogos/`, 0 neshod |
| Nový control | `businessLogoMaintenance/current` neexistuje |
| Index | 1 navržená změna pole `logoState.cleanupAt`, pouze indexConfig; bez TTL |
| Functions | 34, nová `updateBusinessLogo` dosud neexistuje |
| Údržba | cleanupOperationReceipts revize 00012-fed, 60 s, 256 MiB, max1/concurrency1 |
| Scheduler | původní 2 ENABLED minutové úlohy, žádná nová |
| Hosting | 69b6045055062848 |
| Firestore / Storage Rules | 8cbacbed-2456-48f7-9a2f-46bb66e8481b / fb4848ff-2673-482e-84df-f1c1caa74c9f |
| Bucket | dosavadní firebasestorage.app, US-EAST1; soft-delete 0 s, versioning není zapnuté |

Výchozí ACL objektů neobsahuje allUsers/allAuthenticatedUsers. Stávající
Compute service account má nepodmíněný projektový Editor; není navrženo nové
IAM oprávnění ani rozšíření rolí. Přesnou identitu nové Function ověřit po nasazení.
Region bucketu se nepřesouvá; cloudový upload/mazání se proto musí měřit
samostatně od Firestore. Prázdný prefix nyní znamená, že není navržen žádný
úklid starých log nebo zásah do původního obsahu.

Vzorek 50 skutečných posledních HTTP běhů údržby měl 50×200, medián 0,285 s,
p95 0,368 s (nearest-rank) a maximum 0,451 s. Padesát odpovídajících aplikačních souhrnů bylo
checked, bez needsReview a bez aktivního retenčního dluhu. Jde o omezený vzorek
klidného provozu, nikoli měření plného 500+500 úklidu nebo záruku 60s doběhu.

V inventuře byl TestBusiness ověřen jako stávající Business level2 s přijatou
právní verzí 2026-11-27, bez pending mazání a se shodným avatarem v obou profilech.
Je vhodný pro pilot; druhý Business účet bez současného právního přijetí se nepoužije.
Jeho souhlas, role ani data se nebudou upravovat.

Neveřejné místní důkazy v `build/`:
`business-logo-dev-inventory.json`, `business-logo-dev-readiness-actors.json`,
`business-logo-bucket-metadata.json` a `business-logo-iam-readiness.json`.
Úplná inventura má digest
`f366de9784b31f1e1673afee57b4ea559196622892fd989f59e6cc3bd69668f9`;
selektivní indexový plán
`acc1c8b44fe0abb48dd527b62b83a9a9ebf715035c13c2c0b0b09f95bd3d12e8`.
Tyto hashe neudělují oprávnění k zápisu. Před jakýmkoli přechodem se stav
znovu porovná; změněné reference, objekty, cizí override nebo control jej zastaví.

<a id="dev-rollout-proposal"></a>

## Schválený společný DEV přechod – příprava před CI

Vlastník navázal na konkrétní návrh: „pokračuj v práci dokud nebudeš potřebovat
mojí asistenci“. Tím schválil celý popsaný DEV úsek. Základ e63837d má úplné
CI 46164824318; nová implementace potřebuje vlastní úplné CI před jakýmkoli
nasazením. Živý control/index/Functions/Rules/web se zatím nezměnily.

### Společná příprava a rozpočet

- Zapojit připravený logo adaptér do existující cleanupOperationReceipts,
  zachovat dvě původní retenční fáze po max500 dokumentech/10 s a moderační reaper.
  Logo fázi spustit jen pokud od začátku celé úlohy uplynulo méně než 45 s:
  zůstane alespoň 15s rezerva do stávajícího 60s timeoutu. Logo zachová
  nejvýše 50 řádků / měkkých 5 s mezi kroky / lease120 s a trvalý checkpoint.
- Jednotlivé probíhající I/O nelze měkkým časem násilně přerušit. Prokázat
  společný rozpočet simulovaně pomalých fází, restartu, pauzy a ztráty lease;
  při nedostatku rezervy logo bezpečně odložit, nevynechat dosavadní údržbu.
- Doplnit whitelist souhrnných logů bez ID/cest/PNG. Zapnuté prázdné logo
  přidá 2 reads/běh, tedy při minutové úloze odvozených 2 880 reads/den,
  bez nových idle zápisů. Nejde o odhad celého účtu ani změnu četnosti Scheduleru.
- Připravit řízený release/pilotní operátor, digesty, originální avatarový
  baseline, kompatibilní návrat a automatické regrese. Ověřit připravený
  callable v aktivním právním profilu 2026-11-27 a explicitní DEV bucket.
  Bez nových secrets nebo IAM rolí.
- Společný push a úplné CI přesného aktivačního zdroje. Každý pozdější
  změněný vydávaný zdroj musí mít své úplné CI; starší úspěch nestačí.

### Živá vrstva jen shoutout-dev-46c81

1. Znovu ověřit inventuru, původní prostředí a čistý zdroj/artefakty. Při
   nových původních logách nepoužívat tento prázdný baseline jako povolení
   k jejich odstranění; zastavit a předložit přesný rozdíl.
2. Aplikovat jediný schválený indexový plán bez TTL a doložit READY.
   Založit soukromý control schemaVersion1/revision1/mode off, bez lease,
   PNG nebo kontaktních údajů.
3. Nasadit novou `updateBusinessLogo` (europe-west3, min0/max1,
   concurrency1, 256 MiB, 15 s, Auth/App Check) a aktualizovat pouze
   cleanupOperationReceipts se stávajícími prostředky/60 s/minutovým plánem.
   Účtové Functions nový podstrom již pokrývají a nenasazují se znovu.
4. Doložit kompatibilní serverový klient, jeho hotový návratový artefakt
   a cílené Rules. Firestore uzavře přímé změny obou logo referencí;
   Storage uzavře přímé uploady/přepisy/mazání a dovolí SDK čtení aktuálního
   loga ověřeným účtům. Ostatní pravidla včetně bug screenshotů se nemění.
   Nový control ponechat off, dokud brána není ověřená.
5. Po uzavření přímých zápisů znovu ověřit logo baseline a zapnout control,
   údržbu a kompatibilní DEV web. Staré otevřené weby vyžadují refresh;
   staré nativní buildy s přímým uploadem nejsou kompatibilní pro editaci loga.
   Nejde o mobilní distribuci ani globální změnu App Check.

### Vymezený pilot a návrat

- Použít jen existující TestBusiness. Nejvýše dvě nová syntetická 512px PNG,
  první uložení a jedna náhrada; nakonec obnovit přesně původní avatar
  serverovou cestou. Bez nového/mazaného Auth účtu, Shoutu, hlášení nebo
  automatického přijetí podmínek. Pilot založit až při dostupném klientu.
- Ověřit editor, načtení přes SDK, restart/nejednoznačné potvrzení, dvě karty,
  bezpečnou pauzu/návrat a zachování současného loga při výpadku. Kvóty
  se neresetují a všechny technické receipts zůstanou původních sedm dní.
- Nad přesně testovacím PNG provést jeden očekávaně odmítnutý create-only
  přepis stejnými bajty; ověřit skutečné GCS generation preconditions,
  HTTP412 a nezměněnou generaci. Žádný takový pokus se netýká původního souboru.
- Uklidit pouze manifestem určené testovací objekty přes společný writer,
  bez změny původní retence, nových bucketů nebo cenových parametrů.
  Pilotní kvótu, receipts a průběhová potvrzení nepřepisovat zpětně.
- Po cutoveru vracet jen klienta se serverovou cestou a čtením nových
  stavů. Bezpečná pauza zachová aktuální obrázek/reference, zastaví editaci;
  neotevírá přímé zápisy. Předběžně ověřit otevřeného klienta i obnovu po pauze.
- Ruční kontroly seskupit na konec; produkce, main, původní obsah,
  původní pending žádosti a ostatní účty se nemění. Tento DEV profil
  není důkazem produkční kapacity pro 5 000 aktivních relací.


## Ověření dokončeného místního balíku

Cíleně prošlo 21/21 Firestore/Storage emulátorových testů bez skipů,
54/54 společných Flutter testů gateway/časování/editoru/konfigurace,
2/2 testy ve skutečném Chrome IndexedDB a 150/150 nástrojových testů.
Flutter analyze, Functions lint a formát jsou čisté. Úplné CI přesného
zdroje e63837d výše navíc potvrdilo celou dosavadní společnou regresi a web build.

První běh 46164591135 zdroje 6ddb068 byl záměrně zrušen pro doplnění
kontroly velikosti PNG ještě před místním uložením. Není úspěšným důkazem;
finální zdroj tuto kontrolu i regresní test obsahuje. Samostatný logo host
má úplný připravený balíček, ale všechny aktivní content/account artefakty
jej i údržbový adaptér dál vylučují. Příprava nezakládá control, index nebo endpoint.

Důkazy doplňují otevřené business-endtoend/business-authority-final.
Jejich celé Business a produkční podmínky splněné nejsou, proto se nepřidávají
zpětné body ani nové váhy. Navazující čtecí inventura je doložená výše;
společný DEV přechod je nyní schválený a probíhá jeho příprava. Ruční test teď není potřebný.


## Aktivační příprava před vydáním

- [Společný handler](../../functions/receipt_cleanup_handler.js) zachovává
  dosavadní retenci a moderační reaper; logo připustí až poté, při čase pod 45 s.
  [Unit regrese](../../functions/receipt_cleanup_handler.test.js) ověřuje hranice
  44 999/45 000/59 000 ms, pořadí, pauzu, vypnutí a bezpečné souhrny.
- [Profil nasazení](../../functions/business_logo_deployment.js) aktivuje
  výhradně přesný DEV projekt. V emulátoru je výchozí vypnutý; aktivní testy
  volí zapojení explicitně. Rollback zachová serverového klienta, ale vypne
  nové logo mutace/údržbu. Produkční profil se nemění.
- [Release](../../tools/business_logo_dev_release.mjs) materializuje jen
  cleanupOperationReceipts a updateBusinessLogo, kandidátní Rules a klienta
  se zachovanou archivací/moderací. Nové Rules mají kanonické LF řádky.
- [Operátor](../../tools/business_logo_dev.mjs) před připojením ověřuje čistý
  přesný zdroj a úplné CI, před zápisem projekt/digest a čerstvou inventuru.
  Instalace controlu je idempotentní; aktivace/opakování ověřují revizi.
- [Cloudový důkaz](../../tools/business_logo_dev_cloud.mjs) kontroluje skutečné
  zdrojové ZIPy, prostředky/IAM, nezměněné ostatní Functions/plánovače,
  odstavení starých revizí workeru, obsah obou Rules a všechny veřejné soubory
  webu. Samotný JSON s boolean „verified“ pro aktivaci nestačí: důkaz se znovu
  porovná se skutečným prostředím.
- [Pilot](../../tools/business_logo_pilot.mjs) odmítá prepare bez dostupného
  TestBusiness klienta. Vytvoří jen místní syntetické PNG; cloudové uploady
  proběhnou klientem. Kontroluje původní avatar, dvě přesné nové barevné PNG,
  receipts/7 dní, scope generace a očekávané HTTP412 bez smazání při kompenzaci.

Předběžné porovnání správně zastavilo záměnu místního vypnutého prototypu
Rules za dnešní nasazený soubor: cloudové Rules ještě neobsahují jeho pomocné
funkce. Byl zafixován a opět skutečně přečten přesný schválený předchůdce:
Firestore SHA256 5b33f52df1832fd5d14890d0e77a76fb96866830ba8afeaf4bcf2c80a52e97f1,
Storage SHA256 d9c230499a65d2b4efb6572ac27c08e78316d4992e46ccf11f657c46cb53102c.
Rozdíly od dnešního živého zdroje jsou právě doplněné logo kontroly a brána;
nejde o jinou změnu oprávnění. Předběžná kontrola po tomto upřesnění prošla
bez cloudového zápisu.

Místně prošlo 23 emulátorových logo/Rules/údržbových testů bez skipů,
155 nástrojových testů a Functions lint. Samostatný unit běh Functions má
248 pass, 967 skip (emulátorové testy v tomto běhu nejsou zapnuté); tyto skipy
se nevydávají za ověření. Nové společné/pilotní testy jsou zahrnuté do úplného CI.
Aktuálně ještě neexistuje úspěšné úplné CI nového aktivačního commitu ani
živé nasazení F-03. Původní e63837d/46164824318 nové změny nedokládá.


## První provozní kontrola operátoru – oprava čekání

Aktivační zdroj 32f11750db607b75e46ef9180a4c8a4aa80b672b má
[úspěšné úplné CI 46172315461](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46172315461).
Čerstvý DEV plán měl digest
91c45f0269d44caac68c7e256780873ae8ce738be3ec0eea264f0bdb2256ff7b:
původní Rules i 0 logo referencí/objektů potvrzené, jedna indexová změna bez TTL.
Index byl aplikován. Při prvním pokračování po vytvoření indexu nástroj
odhalil vlastní chybu: v install/mode vracel transakční Promise bez await,
a finally předčasně ukončilo Firestore klienta. Následné skutečné čtení
potvrdilo, že control stále neexistuje. Functions, Rules ani web se nezměnily.

Obě cesty nyní čekají na dokončení transakce před terminate. Nová regrese
spouští celé CLI s odloženou transakcí a kontroluje dokončení i odmítnutí
pro instalaci i změnu režimu. Oprava nemění datové ani produktové chování.
Před dalším živým krokem vyžaduje nový čistý zdroj a jeho úplné CI;
nový plán převezme již vytvořený přesný index bez další změny či TTL.
Původní plán i neúspěšná kontrola zůstávají doložené, pilot dosud nevznikl.


<a id="dev-rollout-results"></a>

## Dokončené DEV nasazení a serverové ověření – 28. listopadu

Vydaný čistý zdroj **978bd726a1baba356c7df04406a77fee1e44ba78** má
[úspěšné úplné CI 46175782152](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46175782152)
včetně web buildu, opraveného CLI a celé dosavadní regrese. Zdroj 4480ce3
zachytil dokumentační guard kvůli nezahrnutému generovanému PROGRESS.md;
nebyl nasazený. Finální commit soubor zahrnuje a úplné CI proběhlo přes workflow_dispatch.

| Vrstva | Skutečně ověřený výsledek pouze shoutout-dev-46c81 |
|---|---|
| Čerstvý plán | 3deccf867566dab3e95237c70a246b8838507883b6a01467f7ce106fdf00178d; původní Rules/0 log potvrzené |
| Index | cleanupAt READY, přesné 3 ordered definice v jedné field výjimce; žádné TTL, nový plán už 0 změn |
| Control | businessLogoMaintenance/current, schema1 /active /revize2; instalace off1 dokončená před deploy |
| Callable | updateBusinessLogo 00001-yuy; node22/europe-west3/min0/max1/concurrency1/256 MiB/15 s |
| Údržba | cleanupOperationReceipts 00013-wof; původních 60 s a prostředky zachované |
| Ostatní prostředí | Zbývajících 33 Functions i dva ENABLED minutové joby shodné s čerstvou inventurou |
| Odstavení | 100 % provozu na nové revizi, všech 12 starších cleanup revizí infrastruktura RETIRED |
| Firestore Rules | 95af9e6a-63d6-4e07-ae76-43c940c4e0eb; SHA256 ade6f8520af99d7c2a74d9b69473cd86e3bb62e27f0f7f602e61549d866ad1dd |
| Storage Rules | 012b8e9c-e015-4a63-afac-fe092766a520; SHA256 616e2c63d60f5120ff824cb988cda274025d0fed3432f73ca93815738b1be1b4 |
| Hosting | 69d2580c61522ebc; všech 68 veřejných souborů přesně shodných s release artefaktem |
| Profilový baseline | Všechna vybraná původní pole users/publicProfiles a updateTime nezměněné; 0 logo objektů |
| Bez přihlášení | Nová callable HTTP401, bez úspěšného zápisu |
| Přirozená údržba | 18:59:02 UTC checked, logo checked/examined0/cleaned0/bez needsReview/dluhu; HTTP200 /0,260824143 s |

Nejde jen o CLI „Deploy complete“: kontrola stáhla a porovnala skutečné zdrojové ZIPy,
prostředky, IAM/identity, env profily, Rules, revize i veřejné soubory webu.
Před Rules cutoverem samostatně doložená kompatibilita Functions a odstavení;
před active2 se celé skutečné porovnání opakovalo v aktivačním operátoru.
Do soukromých důkazů ani logů se neukládají tokeny, obsah obrázků nebo kontakty.

Lokální Flutter build obsahoval interní `.last_build_id`, který stávající Hosting
ignore **/.* nepublikuje. První porovnání správně odmítlo HTML fallback místo
markeru. Původní manifest/marker byly zachované v soukromých důkazech a pouze
tento interní marker odstraněn z místního veřejného artefaktu; všech 68 veřejných
hashů zůstalo totožných. Následná kontrola release buildu i skutečných souborů prošla.
Nejde o změnu zdrojů aplikace, skrytí chybějícího veřejného souboru nebo další rollout.

Soukromé důkazy jsou v čistém release checkoutu
`build/releases/business-logo-4480ce3` (HEAD přesně 978bd72):
`build/business-logo-plan.json`, `business-logo-pre-rules-proof.json`,
`business-logo-deployment-proof.json` (digest
 d2fdafdebf40e8ff4b90fb1abce72e3081d2defb17a066bc5673457df27e83d4),
`business-logo-final-baseline.json`, `business-logo-natural-maintenance.json`
a tři nasazovací logy. Původní failed install a plán 32f1175 jsou zachované
v předchozím release checkoutu. Oprava čekání má navíc 7 cílených testů bez skipů.

**Otevřený zůstává klientský pilot a návrat**, nikoli serverové nasazení.
Nevznikly syntetické PNG ani nové cloudové logo objekty, Auth účty nebo obsah.
Browser host je nedostupný a automatická Windows kontrola zastavila pokus o Chrome,
protože nemohla dostatečně ověřit URL; další UI pokusy v tomto tahu neproběhly.
Až bude dostupný TestBusiness, použít schválený pilot prepare → A → B → podmíněný
HTTP412 → pauza/návrat → přesný původní avatar, podle stejného manifestu.
Bezpečný rollback je připravený serverový klient + vypnuté logo mutace/údržba;
nikdy nevracet přímé zápisy ani starší klientský upload. Živý návrat zatím testovaný není.
Business end-to-end a produkční podmínky proto zůstávají otevřené a váhy se nemění.
Produkce, main, role, kvóty, retence, Auth a původní obsah zůstaly beze změny.


## První klientský průchod – webové dekódování

TestBusiness se přihlásil a vybral první schválené PNG A. Editor vrátil
„Obrázek se nepodařilo načíst.“; skutečné serverové čtení potvrdilo 0 uploadů,
0 nových logo receipts a zachovaný avatar. Soubor je platné RGBA PNG 512×512.
Příčina je potvrzená v použitém Flutter Web SDK: encoded ImageDescriptor.width
ani height nejsou na webu podporované a vyhazují UnsupportedError. Dosavadní
VM testy tuto platformní odlišnost nezachytily; fallback opakoval stejnou cestu.

Oprava používá společné instantiateImageCodecWithSize s callbackem rozměrů.
Zachovává původních 512 px minimum /10 MB vstup /4096 px dekódovaný výstup;
při zamítnuté velikosti nerozbíhá zbytečnou browser normalizaci. Vlastnictví
bufferu přebírá tato Flutter API. Přidána regrese malého/velkého vstupu a celý
skutečný editor se nově spouští v Chrome v úplném CI. Místně 13 editorových
VM testů a analyze prošlo. Lokální Chrome běh zůstal při načítání a byl
ukončen; není vydáván za úspěch. Rozhodující nový Chrome průchod bude v CI.
Před jeho úspěchem se nový web nenasazuje a klientský test se neopakuje.

Příprava pilotu také zjistila, že custom Credential z pomocného Admin Auth
nelze použít v Admin Storage. Klient/Function tím nejsou dotčené. Původní
prepare selhal před vytvořením obrázků nebo cloudovou mutací. Dva schválené
místní PNG a stav poté vznikly s původními guardy (přesný čistý zdroj/CI,
projekt/digest/control, avatar/receipts, prázdný prefix), jen s čtecí REST
inventurou přes stávající CLI OAuth. Pozorování používá stejný testovaný
pixelový/digestový verifikátor, bez vymyšleného klientského požadavku.
Helper nyní používá podporovaný Storage klient se stejným OAuth2Client;
živé čtení 0 objektů prošlo bez změny Auth/IAM nebo zápisu. Sedm cílených
nástrojových testů je úspěšných. Oprava helperu patří do stejného CI balíku.

Následuje pouze opravený DEV web po úspěšném úplném CI přesného zdroje.
Živé Functions/Rules/control/index i původní fixture plán zůstávají ze zdroje 978bd72.
Vynucená serverová oprávnění, kvóty, prostředky a retence se nemění.


<a id="web-editor-fix-results"></a>

## Webová oprava editoru – vydaná pouze DEV

Čistý zdroj **ec677b0e59cabd615f0e64ba16d91e5570c4d835** má
[úspěšné úplné CI 46180094142, pokus 2](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46180094142).
Nový skutečný Chrome průchod editoru prošel v obou pokusech. První úplný běh
zastavila jediná nezměněná archivní integrace (193/194):
`content_lifecycle_staging.integration.test.js:147`, „Unbound account content
requires a proven legacy source.“ Izolovaně pak prošla 30/30 a celá místní
sada 194/194 bez skipů. Opakované úplné CI stejného commitu prošlo i archivací.
Příčina ojedinělého CI selhání není potvrzená; důkazy zůstávají v soukromých
logách. Nebyl změněn archivní kód, oslabený guard ani přeskočený test.
Při opakování navazuje cílená diagnostika jeho spolehlivosti, nikoli tiché reruny.

Vydán jen DEV Hosting **057760114d0c94ea**; všech 68 veřejných HTTP hashů
souhlasí s čistým release artefaktem. Interní Flutter marker byl opět oddělen
před konečným otiskem bez změny veřejných souborů. Nový webový checkout
`build/releases/business-logo-web-ec677b0` zůstává na přesném vydaném commitu.
`build/business-logo-web-fix-proof.json` potvrzuje oddělené vrstvy:

- Klient/source ec677b0 /úplné CI 46180094142 pokus 2.
- Server/Functions/Rules/source 978bd72 /úplné CI 46175782152, beze změny.
- Všech 35 Functions, Rules i dva plánovače jsou přesně shodné s inventurou
  před webovým rolloutem; control zůstává active2, původní plán/digest se nemění.
- Obě již připravená místní PNG zůstávají stejná; žádný nový Auth/obsah/fixture.

Klientský pilot zatím není přijatý: uživatel dostal jediný opakovaný krok A
na novém webu, zatím bez nahrání B. Po jeho výsledku pokračuje původní
schválený test a návrat avataru. Ověření případné pauzy/návratu musí výslovně
respektovat tuto dvojici zdrojů a oba skutečně ověřené artefakty; nesmí starý
serverový checkout vydávat novější klientské bajty za vlastní starý web build.
Dokumentační ani provozní záznam nesmí zaměnit Chrome CI za živou akceptaci.


<a id="authenticated-logo-read-fix"></a>

## Schválená oprava autentizovaného čtení loga – 28. listopadu

Uživatel potvrdil „logo uložené“, ale návratová karta ukazovala starý avatar.
Čtecí diagnóza potvrzuje právě jeden A objekt, PNG 512×512 se správným digestem,
shodné users/publicProfiles reference a jedno complete potvrzení s původními
7 dny. Selhání zobrazení není selhání uploadu: A neopakovat, B zatím nevkládat.
FlutterFire firebase_storage_web 3.11.12 implementuje getData pomocí
getMetadata/getDownloadURL/http; Firebase vrací správné bajty, ale bucket má
CORS [] a odpověď pro DEV web neobsahuje Access-Control-Allow-Origin.
Chybový Future byl navíc trvale ponechaný v dosavadní RAM cache.

Vlastník výslovně schválil přímý SDK getBytes a tuto CORS změnu. Webový adaptér
používá moduly inicializované FlutterFire, stejný pojmenovaný app/Auth/App Check
kontext, bez vlastní manipulace s přihlašovacími tokeny. Stahuje max. schválené
2 MiB + jeden kontrolní bajt, aby odmítl i SDK truncation. Nesahá na metadata,
nevolá getDownloadURL, neukládá/nepublikuje sdílecí URL. Nativní SDK cesta
zůstává. Cache spoléhá na path/version, odděluje projekt/app/viewer, zahazuje
chyby/prázdné výsledky a ohradí opožděné výsledky při odhlášení nebo výměně.

Firebase může samo přidat interní firebaseStorageDownloadTokens i při přímém
media čtení. Nový kontrakt tedy negarantuje neexistenci provider tokenu;
aplikace jej nevyužívá a nezveřejňuje. Ověřovací pilot nadále kontroluje digest,
pixely, rozměry a počet publikací, neodmítá samotnou přítomnost tohoto pole.
Existující účtová revokace se nemění. Test připnutého Storage emulátoru ukazuje
vydání tokenu a fail-closed odmítnutí nepotvrzené revokace; emulátor nedokládá
skutečné odstranění tokenu ani cloudové CAS preconditions.

Řízený tools/business_logo_read_dev.mjs po čistém přesném zdroji/úplném CI:

- Ověří neměnný serverový důkaz 978bd72/d2fdafde…, všech 35 Functions, oboje
  Rules a dva joby; původní control active2/plán 3deccf86… zůstává.
- Připraví soukromý digestovaný plán pro stávající A/generaci/digest a čerstvou
  bucket metageneraci. Změní pouze cors na GET pro oba přesné DEV originy
  web.app/firebaseapp.com, maxAgeSeconds 3600; nepřidává wildcard ani zápisy.
- Odstraní původní tokeny pouze jediného A, s generation/metageneration
  preconditions, bez vymazání objektu. Tokeny/URL zůstanou jen v paměti;
  důkaz obsahuje pouze počty a HTTP odmítnutí původního odkazu. Bajty zůstávají.
  Případný nový interní token pozdějšího SDK čtení není starý revokovaný token.
- Nový web se sestaví a ověří samostatně. Původní serverový a nový klientský
  zdroj se nezaměňují; pokračování pilotu vyžaduje explicitní reader-plan a
  pevný serverový důkaz. Nový prepare/seed tato výjimka nedovoluje.

Místně: cache/public profile 13/13, přímý čtecí kontrakt v Chrome 3/3,
operátor/pilot 11/11, Storage 17/17 včetně nového provider-token testu,
flutter analyze bez nálezů. Následné úplné CI a skutečné nasazení dokládá níže uvedený výsledek.
Runtime Functions, Rules, limity a retence se nezasahují; žádné nové PNG/Auth.

Podklady: [Firebase direct downloads a CORS](https://firebase.google.com/docs/storage/web/download-files#cors_configuration),
[getBytes API](https://firebase.google.com/docs/reference/js/storage#getbytes).


<a id="authenticated-logo-read-results"></a>

## SDK čtení a CORS – skutečné DEV nasazení

Zdroj **454475a7607e4e31ad4f7bbd2b54f9d707eb3d07**:
[úplné CI 46188150564 success, první pokus](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46188150564).
Prošly také celé stávající archivní, Rules, Business, feedové, B2 a retenční
sady a skutečné Chrome testy. Připravený čistý release
`build/releases/business-logo-read-454475a` má přesný HEAD, beze změn sledovaných
nebo nesledovaných neignorovaných souborů. Obsahuje původní dvě fixture pouze
odkazem na původní soubory; žádný nový obrázek, Auth nebo Shout nevznikl.

Po CI čerstvý plán **e4f1789c2e1a415be8889bee56779fe9eac103c36f2d1ffbc1136f91904b0dc9**
ověřil aktuální bucket metageneraci a přesné A/generaci/digest. Jediná bucket
konfigurační mutace změnila cors z [] na GET, dva originy
`https://shoutout-dev-46c81.web.app` a `https://shoutout-dev-46c81.firebaseapp.com`,
maxAgeSeconds 3600, s podmínkou metagenerace. Žádná změna IAM, TTL nebo Rules.
Revokace jediného původního A tokenu proběhla s podmínkou generace/metagenerace;
před ní přístup HTTP200, po ní odmítnutý. Objekt/generace/SHA zůstaly stejné.
Token ani sdílecí URL se neuložily do plánu/výsledku/logu.

Nasazen pouze DEV Hosting **206868e1964b4dec**. Všech **68** veřejných souborů
má stejné HTTP SHA jako release; také index.html, main.dart.js a app-config.json
na druhém firebaseapp.com originu souhlasí. Interní Flutter marker zůstal mimo
veřejný strom před konečným otiskem. Preflighty Firebase media API pro oba
originy HTTP200; služba vrací svůj standardní `*` a seznam metod. To není
změna bucket zápisových oprávnění: skutečná bucket konfigurace je výše uvedené
GET CORS a stávající Storage Rules dále řídí autorizaci SDK požadavků.

Po nasazení přesné srovnání potvrzuje beze změny **35 Functions**, oboje Rules,
oba minutové joby i control active2/původní serverový plán 3deccf86…/zdroj 978bd72.
Reader web/CI se nezaměňují se starším serverovým zdrojem/CI. Nový pilotní helper
s explicitním reader-plan a pevným serverovým důkazem přijal A: **phase first,
1 objekt, 1 complete potvrzení, 0 cloudových zápisů**; potvrzení drží původních
7 dní a kvóta se neresetovala. Původní chybný verifier nebyl vydáván za selhání
skutečného uploadu. Lokální pokračovací stav je nyní v reader release
`build/logo-pilot/state.json`; původní stav/source release zůstává zachovaný.

Soukromé důkazy v čistém reader releasu: `build/business-logo-read-ci.json`,
`build/business-logo-read-plan.json`, výsledky CORS/revokace/A a
`build/business-logo-read-proof.json`. Poslední obsahuje hashe, cloudovou
inventuru a CORS/preflight výsledek, nikoli tokeny. Dosavadní ec677b0 release
zůstává pro případný webový návrat; CORS oprava jeho čtení nezakazuje.

Živá vizuální akceptace ještě čeká: vlastník má obnovit web pod TestBusiness
a zkontrolovat již uložené zelené A bez nového uploadu. B, náhrada, podmíněný
cloudový zápis, pauza/návrat a obnova původního avataru jsou stále původní
otevřený pilot. Business milník ani produkční kapacita tím nejsou uzavřené.


<a id="logo-avatar-placeholder"></a>

## Schválená oprava probliknutí původního avatara

Vlastník potvrdil, že zelené A je na webu 454475a viditelné i po obnově.
Současně nalezl krátké probliknutí původního avatara. Diagnóza v
PublicIdentityAvatar: chybějící bajty ve FutureBuilder i dekódovací chyba
vracely AvatarImage původního stylu. Další počáteční náhradní avatar byl
v Profil/Upravit profil a ve veřejných hlavičkách před přijetím metadat.
Nebylo to překrytí dvou obrázků, ale dočasná záměna. Oprava je výslovně schválená.

Připravený klientský úsek:

- Načítání profilu/jeho režimu i loga používá neutrální pevnou plochu podle
  motivu; s nastaveným logem nevykreslí původní AvatarImage ani při chybě.
- BusinessLogoImage odděluje požadavek/dekódování/selhání, chybový stav nabízí
  ikonu obnovy. Opakování zneplatní jen daný path/version v klientské cache.
  Nové verze/účty nesmějí zobrazit bajty z předchozího požadavku.
- Již úspěšné RAM bajty lze převzít synchronně a sdílejí se bez další kopie
  nebo nového síťového čtení; stejné původní limity a oddělení vieweru.
- Původní styl zůstává uložený pro výslovný návrat po odebrání loga.
  Nemění se profilová data, upload, Rules ani server. Neúplná logo reference
  také nezpůsobí návrat starého avatara. Prázdná známá reference znamená
  stávající vestavěný avatar; smazaná identita zůstává anonymní.

Cílené místní testy: 24/24 (placeholder, cache, veřejný profil a Profil při
pozastavení); flutter analyze čistý. Chrome a následné úplné CI/DEV web této
nové opravy jsou zatím otevřené. A zůstává jediným existujícím testovacím logem,
bez nového uploadu/PNG/Auth/obsahu. Původní pilot B/CAS/pauza/návrat zůstává
otevřený; dokončení zdroje a nasazení není živou vizuální akceptací.


Místní Chrome běh na Windows zůstal v přípravě rendereru: izolovaný Flutter
Test Browser Host žádal `/canvaskit/chromium/canvaskit.js` a `.wasm`, server
vracel 404. Potvrzeno čtením logu této nové headless testovací instance,
nikoli uživatelského prohlížeče. Připnutý Flutter 3.44.8 má v testovacím
_localCanvasKitHandler kombinaci Windows path.fromUri a POSIX prefixu
`canvaskit/`; soubory SDK existují. To je doložené omezení místního harnessu,
ne důkaz chyby nasazované aplikace. Běh byl ukončen; SDK ani aplikace se kvůli
němu neupravují. Chrome regresi spustí stávající úplné Linux CI v obou motivech;
bez jeho úspěchu se nový web nevydá. Místní Chrome tedy zatím není vykázán
jako úspěšný.


První úplné CI zdroje **b2cb85f58edd55dc1c1fa12d8a147d694e27ef86**,
[46191769241](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46191769241),
se zastavilo na původním 3minutovém limitu Chrome kroku. Původních 13 testů
editoru prošlo; nová regrese čekala v pomocném precacheImage uvnitř runAsync.
Na webu tato kombinace čekala na fake-async frontu, kterou test nepumpoval.
Do DEV se tento commit nevydal. Limity CI, SDK ani produkční implementace se
kvůli tomu neupravují, žádný test není přeskočený.

Testovací pomocník nyní nejvýše 100× pumpuje a na 10 ms uvolní browser;
čeká na skutečný vykreslený RawImage nebo chybovou obnovu. Při nedokončení
končí konkrétní chybou, ne neomezeným čekáním. 24/24 cílených testů znovu prošlo.
Pro místní headless Chrome byl izolovanému Flutter testovacímu rámci přes CDP
předán pouze nezměněný obsah dvou původních SDK CanvasKit souborů místo jejich
lokální 404 (5 760 502 B wasm, 86 496 B js). Žádná úprava SDK, app bundle,
uživatelského prohlížeče ani vzdáleného obsahu. Poté **6/6 Chrome regresí prošlo**
včetně cold/warm, obou motivů, chyby/retry, staré odpovědi a odebrání loga.
Nejde o stock Windows harness; vydání stále podmiňuje nový úspěšný úplný
Linux CI běh přesného zdroje bez této místní pomůcky.


<a id="logo-avatar-placeholder-results"></a>

## Oprava probliknutí – skutečné DEV vydání

Konečný zdroj **74cf1afdd048417a3e32ff2385f0acf49459c828** má
[úspěšné úplné CI 46192698961](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46192698961).
Chrome krok prošel na standardním Linux runneru bez místního CanvasKit bridge,
v původním 3minutovém limitu; regrese se nepřeskakuje. Prošly i všechny
původní serverové, Rules, archivní, Business, B2, purge a Storage sady a build.
Místně 24/24 cílených testů, analýza čistá a 6/6 Chrome regresí s výše popsanou
izolovanou pomůckou. Nevydaný b2cb85f/46191769241 a jeho důkazy zůstávají
zachované; nešlo o tichý rerun bez opravy nebo o úpravu produktu kvůli testu.

Čistý detached release `build/releases/business-logo-placeholder-74cf1af`
ověřil přesný commit, všechny povinné CI kroky a matching release artefakt;
Flutter interní marker je mimo veřejný strom před jeho konečným otiskem.
Nasazen jen Hosting **b82a76166649355a** do **shoutout-dev-46c81**, bez změny
jiných služeb/dat. Ze všech 68 veřejných souborů se oproti 454475a změnil
jen **main.dart.js**, config/ostatní assety jsou shodné.

Čtecí důkaz `build/business-logo-placeholder-proof.json` potvrzuje:

- Všech 68 HTTP SHA na web.app i tři hlavní soubory druhého originu souhlasí.
- Všech 35 Functions/Rules/oba minutové joby souhlasí s pevným serverovým
  důkazem 978bd72; control zůstává active/revize2. CORS přesně stejné jako
  po schválené předchozí opravě. Žádný nový index/klíč/účet/služba/migrace.
- A je stále jediný logo objekt se stejnou generací, SHA a pixely; obě
  profilové reference i uložená čtyři avatarová pole zachované. Zůstává
  právě jedno complete potvrzení s původními 7 dny. Žádný nový upload,
  reset kvóty ani opakování zápisu.
- Použitý verifier je pouze čtecí, 0 cloudových zápisů. Předchozí reader
  release 454475a zůstává pro webový návrat; b2cb85f se nevydával.

Chování: při neznámém profilu a stahování/dekódování nastaveného loga
neutrální pevná plocha podle motivu. Chyba nabídne obnovu, úspěšná RAM cache
sdílí stejné bajty bez nového čtení/kopie. Staré požadavky nebo logo z jiné
verze/účtu se nezobrazí. AvatarImage se vrátí až při potvrzeně prázdné logo
referenci; předchozí avatar není vrstva pod logem. Uložený styl je zachovaný
pro původní výslovný návrat, žádná datová změna nebyla potřeba.

Vlastníkovi předaná jediná kontrola: Ctrl+R pod TestBusiness, Profil/Upravit
profil, stávající zelené A bez původního avatara; další otevření využije
cache. Tento nový vizuální průchod ještě čeká. A ani B znovu nenahrávat do
potvrzení; pak původní pilot B/CAS/pauza/návrat. Business/MVP ani produkční
akceptace se tím automaticky neuzavírají.


<a id="logo-avatar-placeholder-acceptance"></a>

## Živá akceptace a vlastníkem rozšířený ruční průchod

Vlastník potvrdil 74cf1af: „Zkoušel jsem avatar i změnit funguje to dobře tam
i zpět.“ Oprava zobrazení/načítání a návraty jsou tím klientsky přijaté;
žádný nový požadavek na opakování stejné vizuální kontroly nevzniká.

Následná pouze čtecí inventura **28. 11. 2026 22:08:31 UTC** potvrzuje **5**
complete updateBusinessLogo operací v pořadí logo → odstranění → logo →
odstranění → logo, všechny s původními **7 dny**, žádný reset kvóty nebo
přepis auditu. Obě aktuální profilové reference souhlasí, v bucketu je právě
jeden současný objekt s digestem původního zeleného A. Je to nová cesta/generace,
a vlastníkem vybraný uložený avatarový styl se liší od předpilotního.
Čtecí důkaz před touto ruční změnou (1 operace/starší A) zůstává platným
časovým snapshotem nasazení, ale není novým předpokladem pro další pilot.

Původní manifest/state a receipt historie se nepřepisují, žádné objekty se
v reakci na tuto odchylku nemažou. V čistém UI releasu jsou soukromé důkazy
`build/avatar-manual-return-observation.json` a připravený neaplikovaný návrh
`build/manual-avatar-reconciliation-proposal.json`, digest
**fa6a00ef5f8f6f0a106f8a35618a212430dedd972736540a0205447cf2dfa306**.
Obsahuje přesně těchto pět potvrzení, jejich lhůty, aktuální A inkarnaci a
předchozí/nový avatarový styl; neobsahuje download tokeny.

Ke schválení předložen pouze navazující ověřovací úsek: testovaný nástroj a
plán přijmou přesně tuto doloženou odchylku, zachovají všechna potvrzení,
lhůty/kvóty a pokračují původně schváleným B/CAS/pauza/návrat/úklidem.
Přijetí staré/další neznámé operace nesmí být obecnou výjimkou. Zdroj této
úpravy se do souhlasu nemění. Zvlášť je otevřená volba, zda po závěrečném
odebrání testovacího loga zachovat nový avatarový styl, nebo vrátit původní.
Žádné nové A/B, Auth účty, Functions/Rules nebo aplikační změny se nenavrhují.
Celý Business/MVP milník zůstává otevřený; samotná UI oprava je dokončená.


<a id="pilot-reconciliation-approved"></a>

## Schválené sladění pěti operací – připravený operátor

Vlastník schválil přesný návrh fa6a00ef…2dfa306 a zvolil ponechat **nově
vybraného avatara owl (sova)**, teal/navy/diagonal. Předpilotní otter a původní
manifest zůstávají historickými údaji; po pilotu se nová sova nepřepíše vydrou.
Aplikační/Functions/Rules kód ani hostingový artefakt se v tomto úseku nemění.

Nový [pilotní nástroj](../../tools/business_logo_pilot_reconcile.mjs) je oddělený
od původního striktního pilotu, který se nerozvolňuje. Hlavní CLI před přístupem
ověří explicitní DEV a pevný schválený digest, čistý přesný commit a úplné CI.
Naváže pevný původní serverový plán/důkaz 978bd72 i důkaz skutečného UI74cf1af
(hash 2fc9465e…e2d7df); aktuální Hosting, 35 Functions, Rules, joby a CORS musí
souhlasit. Aktuální databáze je čtením znovu potvrzená **STANDARD, europe-west3**.

- `accept`: pouze čtení; porovná všech 5 ID/result/createdAt/expiresAt a přesnou
  aktuální A inkarnaci i pixely/digest. Vytvoří samostatný místní navazující
  state. Původní state, priorReceiptIds, původní avatar a návrh zůstávají stejné.
- `second`: právě šesté potvrzení musí publikovat nové fialové B, s přesnou
  vazbou reference/ID/verze/generace a ověřenými PNG pixely. Sova zůstane stejná.
- `probe`: původní create-only helper smí očekávaně odmítnout jen přesné B,
  HTTP412 a beze změny generace; už uložený výsledek se může bezpečně zopakovat.
- `pause`/`resume`: pouze původní control active2 → paused3 → active4. Transakce
  znovu přečte obě reference, všechna potvrzení a původní control; cizí/nová,
  pending nebo změněná operace a přepnutí controlu zápis zastaví. Ztracená
  odpověď opakuje již dosaženou revizi bez dalšího zápisu. Jen dvě existující
  pole mode/revision, žádná změna prostředků, plánovačů nebo Functions.
- `finish`: po původním návratu do active4 musí být právě sedmá operace
  odstranění B, žádný logo objekt, obě reference prázdné a zvolená sova zachovaná.
  Všech 7 potvrzení se ověří, žádné se nemaže, neprodlužuje ani neresetuje kvótu.

Po celou dobu se znovu kontroluje původní pětice; další neznámá operace není
obecně přípustná výjimka. Před zápisy controlu probíhá kontrola v transakci,
žádná síťová/Storage mutace není uvnitř opakovatelného transakčního callbacku.
Snapshoty místního stavu se nezaměňují za změnu cloudového auditu.
Žádný nový upload nevytváří nástroj: B a poslední výběr sovy provede klient
nad dvěma původními PNG, bez dalšího seedu/Auth. Pauzu ověříme čtením loga a
návratem otevřeného klienta; při pauze neodesílat další Save, aby nevznikla
neplánovaná čekající operace. Zákaz publikace při pauze dokládá stávající
runtime/emulátorová regrese, ne neprovedený živý mutační pokus.

Místně **18/18 nástrojových testů** (7 nových) a **26/26** logo/Rules/emulátorových
integračních testů (3 nové) prošlo, bez skipů. Skutečný emulátor ověřil dva
souběžné pause workery, opakovaný resume po ztracené odpovědi, nezměněné
updateTime všech profilů/potvrzení a rollback při chybě; pending/neznámá
sedmá operace odmítla control změnu. Místní výjimka helperu přijímá jen
shoutout-rules-test na přesném localhost emulátoru; živé CLI emulátor odmítá.
Reálný soukromý návrh/UI důkaz prošel i čistou místní validací bez cloudových
zápisů. Úplné CI přesného zdroje a následné živé `accept` zatím čekají.

Navazující pořadí: po úplném CI připravit čistý operátorový checkout s kopiemi
neměnných důkazů, `accept`, klient B (jednou), `second/probe`, pauza a čtecí
kontrola B, návrat active4 a klientská obnova, poslední odebrání loga se sovou,
`finish`. Nemění se produkce/main, role, původní retence ani další prostředí.


<a id="pilot-reconciliation-accepted"></a>

## Sladění přijato – čtecí DEV accept 29. listopadu

Operátor **81e746f70050bc2b6f87de122beeaebbe914bd7f** má
[úspěšné úplné CI 46199090891](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46199090891).
Včetně nových transakčních regresí, všech dosavadních Rules/serverových/
archivních/B2/Storage sad a browserových testů; žádné přeskočení kontrol.
Čistý detached checkout `build/releases/business-logo-pilot-reconcile-81e746f`
obsahuje kopie původních důkazů a nový navazující stav mimo původní manifest.
Web zůstává 74cf1af/Hosting b82a76166649355a, Functions/Rules ani CORS se
nenasazovaly ani neměnily. Nevznikl nový obrázek ani Auth účet.

Živý `accept` po ověření přesného CI prošel: **phase first, 5 potvrzení,
1 současné zelené A, zvolená sova zachovaná, 0 cloudových zápisů**.
Ověřil přesný návrh fa6a00ef…2dfa306, všechna původní ID/result/časy,
aktuální inkarnaci a pixely A, shodu soukromé/veřejné reference, původní
serverový důkaz a skutečný UI Hosting. Původní state soubor je bajtově
shodný s uloženým reader releasem; žádné priorReceiptIds se neodstraňují.

Nový autoritativní pokračovací stav:
`build/releases/business-logo-pilot-reconcile-81e746f/build/reconciled-pilot-state.json`.
Původní state má historicky phase first/starší A a nesmí být omylem použit
jako nový jednoreceiptový baseline. V operátorovém checkoutu jsou také
`build/reconciliation-ci-proof.json`, `build/reconciliation-accept-proof.json`
a `build/reconciled-pilot-accept.log`; původní plán/návrh/oba serverové a UI
důkazy zůstávají zachované. Čtecí accept není potvrzením zbytku pilotu.

Vlastník nyní dostal jeden klientský krok: pod TestBusiness použít původní
fialový business-logo-B.png (stávající soubor v původním releasu4480ce3),
jednou uložit, ověřit po Ctrl+R a v druhé kartě téhož okna. Další změnu stylu
zatím nedělat; sova/barvy/směr zůstávají. B zatím neověřené, probe/pauza/
návrat a závěrečné odebrání jsou otevřené. Po nich nástroj vyžaduje právě
7 complete potvrzení s nezměněnou původní retenční lhůtou a nulové logo objekty.
Business/MVP se tímto dílčím přijetím neuzavírají.


<a id="pilot-b-confirmed-paused"></a>

## B potvrzené a chráněné – čtecí pauza 29. listopadu

Vlastník potvrdil fialové B po Ctrl+R i ve druhé kartě. Přesný operátor
81e746f /úplné CI46199090891 následně ověřil **second /6 complete potvrzení /1 B**.
Původních pět potvrzení, jejich výsledky a lhůty i uložená sova zůstaly stejné.
Create-only pokus nad přesnými bajty B skončil očekávaným **HTTP412**; generace
se nezměnila a úspěšných cloudových zápisů bylo **0**.

Řízená transakce potom převedla pouze control **active2 → paused3**, s novou
kontrolou obou profilových referencí a přesně šesti potvrzení. Čeká čtecí kontrola
B v klientu během pauzy; uživatel nemá ukládat ani nahrávat další logo. Po ní
návrat active4 a poslední klientské odebrání B se zachováním sovy. Žádné nové
nasazení, Functions/Rules/CORS, PNG, Auth ani kvóty se neměnily.

Důkazy v čistém operátorovém releasu: `build/reconciled-pilot-second.log`,
`build/reconciled-pilot-probe.log`, `build/reconciled-pilot-pause.log` a
`build/reconciled-pilot-state.json` (phase paused). Celý pilot není ještě hotový.


Čtecí kontrolu B po Ctrl+R během paused3 vlastník následně potvrdil bez chyby.
Stejný připnutý operátor obnovil **active4**: `phase resumed`, `changed true`,
**6 potvrzení zachovaných**. Doklad: `build/reconciled-pilot-resume.log`,
`build/reconciliation-pause-resume-acceptance.json` a nový state phase resumed.
Nyní čeká pouze výslovný klientský výběr sovy bez změny barev/směru a jedno
uložení (sedmá operace), potom obnova a serverový finish/ověření úklidu.


<a id="dev-pilot-complete"></a>

## DEV pilot dokončený a uklizený – 29. listopadu 2026

Vlastník potvrdil finální výběr sovy a její zachování po Ctrl+R. Přesný
operátor **81e746f70050bc2b6f87de122beeaebbe914bd7f** s
[úspěšným úplným CI46199090891](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46199090891)
provedl pouze závěrečné čtení a validaci, bez cloudových zápisů:

- `phase finished`, **7 complete potvrzení**, všechna s původní sedmidenní
  lhůtou; původní pětice se nezměnila, šesté je B a sedmé jeho odebrání.
- **0 logo souborů** pod vymezeným účtem; users/publicProfiles mají shodná
  avatarová pole a žádnou referenci businessLogoPath/businessLogoVersion.
- Zachovaný avatar **owl /teal /navy /diagonal**, podle výslovné volby vlastníka.
- Control **active /revize4**, původní schválený cyklus active2 → paused3 →
  active4. Čtení B během pauzy a návrat s následnou klientskou operací potvrzené.
- Doplňkový čtecí audit v **13:33:34 UTC**: journal existuje, **pending=null**,
  **cleanupAt není**, tedy žádný rozpracovaný upload/úklid. Kvóty se neresetovaly.

A/B výměna, obnova/stejný účet ve druhé kartě, neutrální načítání místo
probliknutí původního avatara, explicitní návrat na zvolenou sovu a její
obnova jsou klientsky přijaté. Create-only ochrana přesného B dříve vrátila
HTTP412 beze změny generace a bez úspěšného cloudového zápisu. Zákaz mutace
při pauze dokládají testy; živý klient během pauzy prováděl pouze čtení.
Nedokládáme tím cloudový zátěžový závod, nativní distribuci ani produkční akceptaci.

Nezměněné vrstvy se znovu porovnaly v příkazu finish: web **74cf1af**, Hosting
**b82a76166649355a**, serverový zdroj **978bd72**, všech 35 Functions a oba
minutové joby, Rules i přesný GET CORS dvou DEV originů. Žádné nové nasazení
ani Auth/PNG nad původní A/B; původní plán, state, návrh i časové důkazy jsou
zachované. Technická potvrzení zůstávají běžnému úklidu, ručně se nemažou.

Soukromé doklady v čistém release `build/releases/business-logo-pilot-reconcile-81e746f`:
`build/reconciled-pilot-finish.log`, `build/reconciled-pilot-state.json` (finished),
`build/reconciliation-final-audit.json` a předchozí second/probe/pause/resume logy.
Handoff již nepožaduje další ruční logo test. **F-03 je pro DEV uzavřený**;
zbývající obecná Business kritéria, geografie mvp-13, produkční kapacita a
společná/startovní akceptace zůstávají samostatně otevřené.
