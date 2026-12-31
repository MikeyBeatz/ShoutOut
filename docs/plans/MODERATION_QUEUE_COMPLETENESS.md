# Úplná moderační fronta – F-04

## Schválený místní rozsah

28. listopadu 2026 vlastník schválil společné místní dokončení F-04: přesné
počty seskupených případů, serverové stránky nejvýše 50 případů, atomické
writery a úklid, obnovitelný převod starých hlášení, bezpečné velké rozhodnutí
po dávkách nejvýše 50 hlášení, oba klientské vstupy a historii postihů.
Zahrnuje testy, měření, dokumentaci/metriky, commit/push a úplné CI.

**Q-01 rozhodnuté:** metadata fronty a důvody jsou globálně dostupné způsobilé
moderaci. Filtr místa může vybrat město/oblast/stát nebo geohash. Filtr není
oprávnění: otevření archivního těla a rozhodnutí dál kontroluje dnešní roli
a přidělený geografický rozsah. Chybějící doložená geografie se neodhaduje.

Tento původní místní rozsah byl výchozí vypnutý a pouze v emulátoru, bez
živých dat/účtů a změn retence. Následný vlastníkem schválený DEV přechod
má [samostatný skutečný výsledek](#dev-rollout-results); klientský pilot čeká.

## Kontrakt

- Jedna malá hlavička na obsahový případ; neobsahuje text příspěvku, zprávy,
  důvod, e-mail ani telefon. Hlášení a archiv zůstávají původním zdrojem.
- Oddělené open/escalated počty, časové hranice a odkaz na reprezentativní
  hlášení; globální pořadí vzniká v dotazu, nikoli až z prvních 50 hlášení.
- Jeden atomický adaptér pozoruje konečné transakční zápisy hlášení za
  archivním adaptérem. Zahrne nové hlášení, moderaci, retenci a účtový purge.
  Změny zdroje/hlavičky/členství se buď uloží společně, nebo vůbec.
- Soukromé členství váže konkrétní inkarnaci původního hlášení. Neplatné
  počty, zaměněný původ nebo neúplný převod aktivní čtení zastaví.
- Filtry používají dosavadní veřejný geohash a doloženou geografii rodiče.
  Názvy míst vybírá klient přes existující vyhledávání; neposuzují oprávnění.
- Velké rozhodnutí má vlastní trvalý průběh a jedno provedení obsahového
  účinku/postihu. Další transakce nejvýše po 50 pouze bezpečně dokončí
  vyřízení stejného případu; nejde o zvýšení limitu jedné transakce.
- Změna role, rozsahu, účtu, retence nebo inkarnace znovu ověřena i při retry.
  Původní sedmidenní potvrzení se neprodlužuje opakováním.

Společný rozpočet zůstává 450 zápisů; promítnutí do fronty se do něj započítá.
Pauza nesmí otevřít starou cestu ani zastavit povinné retenční smazání.

## Místní implementace

- Soukromé `moderationCases/{targetHash}` a `members/{reportId}`, řídicí
  `moderationQueueControl/current` a přechodový checkpoint. Hlavička obsahuje
  počty fyzicky existujících pending hlášení, první/poslední čas a serverové
  filtrační tokeny. Retenčně nepřístupný reprezentant nezpřístupní důvod.
  Povinné fyzické odstranění hlášení atomicky opravuje i počty/hranice.
- Reader ověří Auth/App Check, aktuální způsobilost/roli a aktivní control.
  V jedné transakci vybere nejvýše 50 hlaviček a malé maskované podklady.
  Spravovaný obsahový archiv nevyžaduje plná těla. Výjimečný doložený starý
  účtový formát používá původní ověřovač podkladu, který může na serveru
  načíst tělo kvůli jeho původu a termínu; klientovi je nikdy nevrací.
  Kontroly účtových termínů jsou společné a dávkované.
  Prázdná nefinální stránka může pokračovat, takže hraniční geografický filtr
  ani odložený fyzický úklid nezahodí zbytek seznamu.
- Kurzory váže projekt databáze, účet, aktuální role, inkarnace/revize control,
  filtr a pořadí. Jde o živé stránkování: nově vzniklé či přeskupené případy
  se zobrazí při obnově, nikoli jako zmrazený celkový snapshot.
- Zahájení uloží `moderationCaseDecisions/{operationId}` a zamkne jednu
  inkarnaci případu. Až první krok pokračování provede účinek včetně auditu.
  Další transakce nejvýše po 50 dokončují pouze stejná hlášení. Eskalace
  pokračuje podle ID členství a sama opakovaně nevybírá již předané položky.
  Příchod nového hlášení během uzamčení skončí bez reportu, kvóty i receipt.
- Aktuální oprávnění se kontroluje při každém kroku. První účinek může provést
  jen původní aktér; dokončení již použitého účinku může převzít jiný aktuálně
  oprávněný moderátor. Účtový purge odstraňuje jeho soukromé úlohy i reference.
  Pokračování nesmí znovu zapsat identitu již odstraněného moderátora.
- Potvrzení a poznámka mají původních 7 dní. Omezený reaper po termínu odstraní
  úlohu, odemkne případ a zachová jen minimální doklad již provedeného účinku
  do úklidu zbývajících hlášení. Nový platný požadavek může dokončit pouze tento
  účinek, nikoli udělit nový postih. Částečné retenční smazání také ruší starou
  úlohu; původní počty z ní se nepoužijí pro zachovaný zbytek.
- Oba vstupy klienta sdílejí stejné seznamy a rozhodování. Lokální nejasný
  požadavek drží původní payload, serverový čas i klíč; opakování nevyvolává
  nové potvrzování sankce. Stránky seznamu i historie se připojují na konci
  bez skoku. Dřívější aktivní ban/omezení se doplní přes přesná ID i mimo
  první stránku historie; revokace se čtou dávkami nejvýše 30 ID.

Připravený kontrakt má tři obsluhy `getModerationCasePage`,
`startModerationCaseDecision`, `stepModerationCaseDecision`.
`createModerationQueueHandlers` je pouze injektovatelná továrna: nejsou
přidány žádné `onCall` exporty, funkční prostředky ani Scheduler.
`moderationQueueConfiguration.enabled` i klientská volba zůstávají false.
Připravené rozhodování vyžaduje spravovaný archivní runtime a společný writer.

Všechny nové kolekce jsou soukromé, přímé get/list/create/update/delete
odmítají současná Rules i ownerovi. Globální metadata se zpřístupní jen přes
nový autentizovaný serverový přehled. Stávající globální čtení původních
report metadat se nemění; nejde o přístup k soukromým konverzacím.

<a id="target-lock-dec31"></a>

### Odmítnutý postih a uvolnění případu · 31. prosince 2026

V emulátoru prošlo na původním kódu zahájení varování vůči účtu stejné
úrovně. Když autor získal stejnou roli mezi zahájením a prvním krokem,
server správně odmítl postih, ale případ zůstal zamčený. Další pracovník
nemohl zahájit vlastní rozhodnutí.

1. [Zahájení](../../functions/moderation_case_decision.js) po ověření
   podkladu a oblasti kontroluje před zápisem nové úlohy také autora
   z podkladu. [Stejná kontrola](../../functions/moderation_sanctions.js)
   probíhá při provedení postihu. Aktivní starší záznam moderátora
   chrání alespoň úroveň 3 i při současné nižší úrovni v profilu.
2. Když mezitím přestane být autor způsobilým cílem, původní oprávněný
   pracovník dostane odmítnutí až po potvrzení odstranění neprovedené úlohy.
   [Databázový adaptér](../../functions/moderation_queue.js) ve stejné
   transakci uvolní odpovídající zámek a zvýší revizi. Hlášení zůstane
   otevřené. Další rozhodnutí musí vycházet z aktuální revize případu.
3. Cizí požadavek, ztráta působnosti pracovníka ani obecná chyba čtení
   neodemknou cizí úlohu. Po provedení postihu lze jen dokončit zbývající
   hlášení podle původního dokladu. Opakování nepřidá další postih.
   Pravidla pro obnovu po sedmi dnech i úklid zůstávají beze změny.

[Stávající klient](../../lib/moderation_queue_client.dart) při odmítnutí
pokračování drží původní pokus, protože samotné odmítnutí neříká, zda už
postih proběhl. Po uvolnění případu může původní pracovník potřebovat
znovu načíst frontu. Změna se týká serverového zámku.

[Místní průchod](../operations/WEB_REGRESSION_2026-12-13.md#moderation-lock-dec31)
odlišuje výsledky emulátoru od přijetí změny v DEV.

### Geografické filtry

Výběr adresy znovu používá stávající autocomplete. Země/kraj lze filtrovat
přesným uloženým ISO kódem, geohash prefixem 1–7 znaků, město/oblast obalovým
obdélníkem poskytovatele. Deterministické úplné pokrytí má nejvýše 30 buněk;
hraniční buňky se ověří středem dosavadního veřejného geohashe. Obdélník
není přesná správní hranice, což klient výslovně uvádí. Bez doložené oblasti
neodvozuje dosah z jediného středu; nabídne přesný ISO/geohash filtr.
Výchozí adresa pobočky i ostatní použití autocomplete zůstávají zachované.
Podklad: [Geoapify autocomplete](https://apidocs.geoapify.com/docs/geocoding/address-autocomplete/),
[obalové oblasti](https://apidocs.geoapify.com/how-to/addresses/address-suggestions-near-user-or-city/).

### Obnovitelný převod a návrat

`moderation_queue_transition.js` je záměrně operátor **pouze pro emulátor**.
Plán váže projekt, source commit, inkarnaci, meze 50/450 a digest. Checkpoint
se uloží atomicky s převzetím hlášení. Audit po nejvýše 50 členech kontroluje
počty, inkarnaci reportu, vazbu podkladu i skutečné časové hranice. Změna
případu audit restartuje; souběžný writer jej označí jako neověřený a aktivace
zůstane blokovaná. Změněný plán, zaměněný původ či nesoulad se neopraví odhadem.

Živá verze operátoru, ověření čistého přesného commitu/úplného CI a odstavení
všech starých report writerů patří až do dalšího DEV přechodu. Současný lokální
operátor tyto cloudové pojistky nepředstírá. Návrat musí ponechat společné
writery a úklid; starý web s prvním limitem 50 nemůže být plnohodnotnou
návratovou frontou. Vypnutí nové projekce po jejím zapnutí by vyžadovalo nový
převod/audit před dalším čtením. Pouhá pauza readeru writery nevypíná.

Kandidát indexů v `tools/moderation_queue_index_plan.mjs` připravuje 3 složené
dotazy nad případy a jeden pro historii postihů uživatele. Zachovává všechny
ostatní indexy, výjimky i TTL. Živý `firestore.indexes.json` se nyní nemění.

## Ověření a stav

Přípravná kontrola nad zdrojem 97807c8 potvrdila chybu prvních 50 hlášení.
Tři hraniční emulátorové regrese prošly bez skipů: 50 se uloží společně,
opakování nezdvojí postih, 51 je dosud odmítnuto bez částečné změny.
Nejde o test nové implementace ani o živou akceptaci.

Místní sada `test:moderation-queue` prošla **32/32, bez skipů**. Podklady:
[projekce a reader](../../functions/moderation_queue.integration.test.js),
[velká rozhodnutí](../../functions/moderation_case_decision.integration.test.js),
[skutečný archiv/card writer](../../functions/moderation_queue_managed.integration.test.js),
[převod](../../functions/moderation_queue_transition.integration.test.js),
[soukromí Rules](../../tools/rules/moderation_queue_access.integration.test.mjs).
Samostatně prošel skutečný účtový purge a opakované měření (2/2 vybrané testy).
Pokryté jsou přes 50 případů, 120 hlášení jednoho cíle, souběh, restart,
ztracená odpověď, změna role/oblasti, jediné provedení účinku, příchozí hlášení,
archivní původ, částečná retence, ztráta rodičovského kontextu a rollback.

Klientské cílené testy **15/15**, kompletní Flutter sada v CI **616/616**,
analýza bez nálezů. Functions jednotkové kontroly v CI:
**237 pass /945 skip /0 fail**; vynechané emulátorové případy
nejsou vydávané za spuštěné, jejich matice má vlastní CI kroky.
Nástroje/geo/retence/balíčky místně **48/48**, lint Functions bez chyb;
úplná CI sada vývojových nástrojů **142/142**.

**Úplné CI 46131153276 success** pro přesný zdroj
`65c5b0b9ed7987039b054248f17db2b08a6b4306`:
[běh a všechny kroky](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46131153276).
Prošly i původní Rules/serverové transakce (500/500), archiv (194/194),
nová fronta (32/32), původní rozhodnutí/sankce, B2, účtový purge (156/156),
Storage (16/16), browserové kontroly, analýza/formát a DEV debug archive
webové sestavení. Jednotlivé matice mohou opakovat stejný kód, proto je
nesčítáme do údajně unikátního počtu scénářů. Nejde o živý Auth/App Check pilot,
produkční build, kapacitní zkoušku ani živou migraci.

Evidence stávajících příslušných úseků v progress.json aktualizována, pevné
váhy a hotové fáze zachovány. Nová DEV aktivace a úplná ruční regrese se
nezapočítávají jako hotové; MVP zůstává 62,26 %. Oprava dříve započteného
kritéria nepřidává stejnou implementační váhu podruhé.

### Naměřené operace

Skutečné SDK transakce nad syntetickými malými hlavičkami; založení fixture,
uložení archivních těl a úklid nejsou součástí měřeného přenosu.
Jedna existující thread hlavička, společný autor a reportér. Stránky zahrnují
i poslední prázdnou kontrolu při přesném násobku 50:

| Případy | Požadavky | SDK reads všech stránek | Nové zápisy projekce včetně původních reportů | JSON odpovědí klientovi přibližně |
|---|---:|---:|---:|---:|
| 50 | 2 | 172 | 150 | 37 kB |
| 200 | 5 | 661 | 600 | 149 kB |
| 2 000 | 41 | 6 529 | 6 000 | 1,50 MB |

Projekce 50 různých nových případů: **152 reads /150 writes /4 SDK read
volání**. Nový report přidá jedno členství a změnu jedné společné hlavičky;
více změn stejného případu v transakci se složí do jedné hlavičky. Nejde
o stejné číslo jako celý callable s původním receipt, kvótou a archivem.
Reader nečetl **žádné celé tělo**, nezapisoval. Bodová čtení i minimum jedné
položky pro prázdný dotaz jsou započtené. Indexové položky, síťová režie,
cloudové latence/ceny a různí autoři/reportéři mají jiné náklady; tabulka
neprokazuje kapacitu 5 000 současných uživatelů.

Indexový kandidát má 4 nové složené indexy, zachovaná ostatní nastavení a
digest `8f9598d59e8e43ed674beafb43a37f5f9c35df7022989832ae30c517f7fa2e34`.
Definice pořadí sdílejí skutečný reader i plán, takže nové řazení nemůže
nepozorovaně používat druhý ručně opsaný seznam indexů. Živou inventuru
a nový digest je nutné před budoucím použitím znovu ověřit.

## Navazující schválený DEV postup

Vlastník 28.11.2026 schválil celý následující DEV úsek včetně pilotu.
Živé mutace nadále podléhají úspěšnému úplnému CI přesného zdroje:

1. Připravit skutečné callable wrappery tří výše uvedených obsluh, řízený DEV
   operátor a kompatibilní návratový web. Navržený první DEV profil odpovídá
   dnešním callables: europe-west3, min0/max1, concurrency1, 256 MiB, 15 s;
   nejde o produkční kapacitu. Doplnit testy a úplné CI přesných zdrojů.
2. Čtecí inventura v `shoutout-dev-46c81`, selektivní čtyři indexy bez TTL,
   kontrolované založení building control a převodního checkpointu. Cílem je
   připravená projekce bez změny zdrojového obsahu, archivů a původních lhůt.
3. Kompatibilně aktualizovat report writery createContentReport,
   decideContentReports, removeReportedPublicContent, removeReportedPrivateReply,
   sanctionContent; dva účtové workery a cleanupOperationReceipts. Prostředky
   a stávající minutové plánovače neměnit. Zahrnout ověřené balíčky, přesné
   zdroje a prokázané doběhnutí původních revizí před živým převodem.
   Aktivovaný prázdný reaper přidá podle připraveného kódu jednu control
   a jednu prázdnou query operaci za běh; stávající interval zůstane minuta.
   Před zapnutím změřit celé spojení s dosavadním retenčním runnerem a
   ověřit časový rozpočet, nejen jeho samostatné části.
4. Převzít všechny doložené pending reporty po nejvýše 50, auditovat počty,
   členství a hranice. Chybějící důkaz či nedoběhnutý writer přechod zastaví.
   Potom aktivovat reader a nový web. Přímý přístup k soukromé projekci dál
   odmítá současná Rules; nová oprávnění, služby ani klíče nejsou potřebné.
5. Pilot pouze pod existujícími testovacími účty: navrhuje se nejvýše jeden
   nový 24h Shout, 50 veřejných komentářů a jedna soukromá odpověď s vymezenými
   syntetickými reporty (52 případů pro 50→52). Původní kvóty se neresetují;
   syntetický seed musí být předem přesně vymezený manifestem. Živé skupiny
   nad 50 různými reportéry by vyžadovaly další identity, proto jejich
   deterministická regrese zůstane v emulátoru bez nových živých Auth účtů.
   Ověřit oprávnění, pokračování, pauzu/návrat a úklid přes společné writery.
   Ruční kontrolu seskupit až na konec; žádný nynější ruční test není potřeba.

Produkce, main, nové role, obecná retence, nové Scheduler joby a dosavadní
pending žádost zůstávají mimo tento úsek. Pilot je schválen na jeden 24h
Shout, 50 komentářů, jednu soukromou odpověď a 53 hlášení (52 případů).
Další fixture ani nové provozní meze tento souhlas nepokrývá.

Původní místní vývoj proběhl ve větvi `feature/moderation-queue-completeness`.
Po něm zapojení ještě nebylo vydané; následný skutečný DEV přechod je níže
a v [aktuálním stavu](../PROJECT_STATUS.md).

<a id="dev-implementation"></a>

## Provozní balík F-04 – příprava 28.11.2026

Práce pokračuje ve větvi `feature/moderation-queue-dev`. V okamžiku této
přípravy ještě neproběhly živé zápisy; výsledek následného přechodu je níže.
Čtecí inventura DEV: 0 hlášení všech tří typů, 0 případů/journalů, žádný
queue control; 1 původní Shout a 3 původní žádosti o smazání. Nejde o souhlas
s úklidem těchto původních zdrojů. Firestore Standard, europe-west3.

- [Projektová aktivační politika](../../functions/moderation_queue_deployment.js)
  zapíná společné writery/reaper jen v přesném živém DEV projektu. Místní
  a produkční běh zůstávají vypnuté. Tři skutečné callable wrappery používají
  stejný Auth/App Check a managed runtime s archivem a indexovým writerem.
- [DEV operátor](../../tools/moderation_queue_dev.mjs) má read-only inventuru,
  neměnný digest plánu a inkarnaci. Mutace vyžadují čistý commit a úplné CI
  včetně F-04/archivních/sankčních kroků. Začátek vyžaduje READY indexy a
  shodu čerstvé inventury; nepřepisuje už instalovaný control.
- Sdílené [transakční jádro](../../functions/moderation_queue_transition_core.js)
  zachovává původní převod/audit po 50 položkách a 450 zápisech. Původní
  laboratorní vstup dál odmítá živé SDK. `run` provede nejvýše 32 kroků a
  mezi transakcemi sleduje měkkých 10 s; checkpoint umožňuje restart.
- Před adopcí a aktivací [cloudová kontrola](../../tools/moderation_queue_cloud.mjs)
  stáhne skutečné zdrojové ZIPy všech 11 vybraných Functions a porovná jejich
  soubory s čistým artefaktem. Vyžaduje nezměněné prostředky/IAM původních
  Functions, Rules a Scheduler, 100% nový provoz a RETIRED infrastrukturu
  všech předchozích revizí osmi writerů. Čekání podle hodin důkaz nenahrazuje.
- [Selektivní indexový nástroj](../../tools/moderation_queue_dev_indexes.mjs)
  umí jen čtyři schválené POST definice. Nepoužívá mazání, výjimky ani TTL;
  dokončené operace při restartu neopakuje. Další změna plánu končí odmítnutím.
- [Release balík](../../tools/moderation_queue_dev_release.mjs) zachovává
  aktivní archiv/právní verzi i vydanou hru. Aktivní i kompatibilní návratový
  profil mají úplnou novou frontu, společné writery a úklid. Starý web
  s prvním limitem 50 není návratovou frontou. Nouzová pauza control blokuje
  nové obsluhy, nikoli tvorbu projekce ani sedmidenní reaper. Návrat/resume
  jsou CAS operace s přesnou inkarnací a revizí; opakování ztracené odpovědi
  je bezpečné. Po změně revize klient obnoví neplatný kurzor od první stránky
  až po úspěšné odpovědi, původní seznam během chyby ponechá.
- [Pilot](../../tools/moderation_queue_pilot.mjs) nevytváří Auth ani role,
  nepřijímá právní souhlasy a neresetuje kvóty. Vyžaduje čtyři existující
  doložené identity a dostupného klienta. Přesný manifest váže verze profilů,
  původní zdroje, kontrolní dokumenty a 24h platnost. Syntetické zápisy jdou
  přes skutečný archiv/index/projekci; nejde o měření běžného callable ani
  jeho kvóty. Opakování doplní jen chybějící vlastní ID, po vyřízení či
  odstranění už seed odmítne. Živý pilot ještě není založený.
- Úklid nejdřív odstaví vlastní kořen skutečným indexovým writerem a odstraní
  vymezené reporty přes projekční adaptér. Samostatný plán fyzických fixture
  kontroluje přesné SDK verze, původ archivů a neznámé potomky; mazání je po
  nejvýše 40 řádcích, s indexovým writerem při odstranění zdroje. Uklidí i
  vymezené read klíče, ne technická potvrzení/journaly před sedmi dny,
  skutečné identity, původní obsah či žádosti. Není to obecný retenční purge.

Společný skutečný SDK test plánovaného retenčního runneru:
v klidu **5 reads /0 writes /3 transakce** (původní 3 +2 queue reads).
50 prošlých technických journalů bez přítomných případů: **154 reads /50
writes /3 transakce**, padesátý první zůstane do dalšího běhu. Pauza queue
reaper nevypíná. Dosavadní fáze zůstávají nejvýše 500 prohlédnutých řádků
a měkkých 10 s každá; nový reaper nejvýše 50 journalů v jedné transakci.
Jde o emulátorové operace, nikoli záruku cloudové latence pod 60 s.
Minutový plánovač stále volá Function 1 440× denně; klidná dodatečná práce
fronty je 2 880 reads/den. Produkční kapacitu tento profil neurčuje.

Před živými mutacemi: úplné CI tohoto balíku, nový plán/digest, čtyři READY
indexy, building control, 11 explicitně vybraných Functions, důkaz doběhnutí,
obnovitelná adopce/audit, aktivace, potom pouze DEV web. Neprovádět hromadný
`firebase deploy` ani nasazení Rules. Po nasazení ověřit skutečné zdroje,
anonymní odmítnutí, zachování prostředí a reálný retenční běh. Fixture založit
až po dostupnosti klienta; živou akceptaci zaznamenat zvlášť.

Místní kontroly tohoto dokončovacího balíku: F-04 emulátorová sada **34/34
bez skipů**, provozní kontrakty nástroje **6/6**, obálky Functions **2/2**,
klient fronty **10/10**, Functions lint a Flutter analyze čisté. Vývojové
nástroje před závěrečným doplněním dvou kontraktů prošly 146/146. Úplné CI
aktivačního commitu a skutečné nasazení ještě nejsou doložené. Původní
váhy metrik se nemění; živou akceptaci nepředjímáme.

Čtecí předkontrola skutečného Admin API potvrdila dvě odlišnosti od původního
mocku: seznam indexů přijímá jen výchozí velikost stránky a může vracet
indexy celého projektu i při dotazu na jednu kolekci. Nástroj proto velikost
neposílá a vybírá zdroje podle skutečného resource name; regrese vrací i cizí
projektové kolekce. Opravená živá inventura navrhuje přesně 4 vytvoření,
bez TTL či jiných indexových změn, digest indexové části
`6dc849f7038d63ae384e2fc6b6e4922dbe153d7f3dce733d5e82c54a08fe3f10`.
Zatím stále 0 živých zápisů. Původní CI 46137204776 bylo záměrně zrušeno,
aby se jako release důkaz použilo pouze úplné CI opraveného zdroje.

<a id="dev-rollout-results"></a>

## Ověřování DEV přechodu 28.11.2026

Zdroj `9df1b1bddfb4a6766a41c61732e8366a7eceadd6` má úspěšné
[úplné CI 46137813905](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46137813905).
Prošly mimo jiné nové F-04 testy 34/34 bez skipů, vývojové nástroje 148/148,
Functions jednotkové testy 239 pass/947 skip/0 fail (oddělené emulátorové
matice jsou spuštěné zvlášť), Rules/server 500/500, archiv 194/194,
účtový purge 156/156 a Storage 16/16. Analýza, formát, klientská sada,
browserové regrese i DEV debug archive sestavení jsou úspěšné.

Nasazování používá samostatný čistý release checkout tohoto commitu, nikoli
pracovní strom s právě dopisovaným výsledkem. Připravený release web má
69 souborů, aktivní archiv/právo 2026-11-27 a zachovanou hudbu hry. Web byl
sestavený nad 0de6530; mezi tímto a 9df1b1b se změnil pouze indexový
operátor, jeho test a dokumentace. Shoda všech aplikačních vstupů, konfigurace
a skutečných výstupních hashů je doložená zvlášť, opakované sestavení
nezměněného aplikačního stromu se neprovádělo.

Živý instalační plán má digest
`23b4c93909e9d16336996ea48ee06399c6a736ac302a701926a43dc3f68c8964`.
Čerstvá inventura znovu 0 hlášení, neinstalovaný control/projekce. Čtyři
schválené indexy jsou **READY**, bez TTL a bez ostatních indexových mutací.
Následovalo kontrolované building, zdrojová kontrola a skutečné odstavení
všech starých revizí osmi writerů. Převod/audit provedl čtyři kroky,
0 prohlédnutých/0 převzatých reportů, všechny tři kolekce prošel; aktivace
skončila s control **active /revize 2**, inkarnace
`4cc5219a76bc3f85ba300c1e4f2c13ae03a1a114dc809e0b7126490926854c5d`.

**Skutečné DEV nasazení a nezávislé ověření jsou dokončené:**

- 34 ACTIVE Functions, pouze schválených 8 aktualizovaných +3 nové. Všechny
  skutečné GCS zdrojové ZIPy vybraných 11 porovnané s čistým artefaktem.
  Nové case callables 0/1, concurrency1, 256 MiB, 15 s; původní prostředky,
  service accounts a IAM shodné s inventurou. Dva účtové workery revize
  `00020-riq`/`00020-jab`, cleanup `00012-fed`. Zbylých 23 Functions
  beze změny (21 zdroj 5435855, getFeedPage/getSavedShouts zdroj ec371188).
- 100% provozu na nových revizích, všechny dřívější revize skutečně RETIRED:
  createContentReport 6, decideContentReports 4, veřejné/soukromé odstranění
  a sanctionContent po 3, oba účtové workery po 19, cleanup 11. Nejde jen
  o počet sekund po nasazení či chybějící metriky.
- Hosting **69b6045055062848**, oba DEV hostname. **68 zveřejněných souborů**
  ověřených skutečným HTTP obsahem a SHA256, další čtyři kontroly hlavních
  souborů obou domén. Místní 69. soubor `.last_build_id` je úmyslně skrytý
  a standardním Hosting ignore vynechaný. Archiv/právo 2026-11-27, hra
  a hudba zachované; `serverModerationQueue` zapnutý pouze v archive DEV buildu.
- Všechny tři skutečné case indexové dotazy a historie uživatele prošly
  živým SDK; výsledky jsou prázdné. Není to důkaz živého stránkování 50+2.
  Tři nové callable endpointy skutečně odmítly anonymní požadavek
  **401 /UNAUTHENTICATED**. Úspěšný klientský Auth/App Check ještě nepředjímáme.
- Nová revize skutečného cleanup workeru doložená přirozenými minutovými
  běhy 11:36–11:42 UTC: `checked`, queue `checked`, 0 exam/0 delete,
  `needsReview=false`, původní fáze idle. Nový Scheduler nevznikl,
  dva původní minutové joby jsou nezměněné. Reálná údržba tedy není pouze
  emulátorový výsledek.
- Firestore Rules **8cbacbed-2456-48f7-9a2f-46bb66e8481b** a Storage
  **fb4848ff-2673-482e-84df-f1c1caa74c9f** beze změny, potvrzená shoda
  zdrojových hashů s předchozí opravou. Původní 1 Shout a 3 účtové žádosti
  zachované, 0 reportů/případů, 0 nových Auth účtů či pilotních dat.

První souběžná závěrečná čtecí kontrola narazila na limit Logging API 429
a jedno obnovení CLI přihlášení. Po odstupu a sekvenčním opakování prošlo
úplné zdrojové/IAM/revizní ověření i živé dotazy a logy; nové přihlášení,
změna oprávnění ani obcházení limitu nebyly nutné. Compute API zůstává
vypnuté, CLI pouze použilo již existující výchozí service account.

Před pilotem zůstávalo otevřené založení fixture při dostupném klientu,
akceptace a vymezený úklid. Výsledek je níže; předchozí prázdné inventury
jsou stavem po instalaci, nikoli aktuálními výsledky testu. Klientský průchod
provedl vlastník ručně, bez konzolového skriptu.

<a id="dev-pilot-complete"></a>

## Dokončený DEV pilot a úklid – 28.11.2026

Nasazený zdroj zůstává `9df1b1bddfb4a6766a41c61732e8366a7eceadd6`,
[úplné CI 46137813905 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46137813905).
Nový rollout při této akceptaci neproběhl. Plán fixture měl digest
`fdaebc2b58e0fb130131886fd4b7223116f6ce7b180cdf6ebf9dec3d8af120b8`,
run `472efc2ac1d16e97`: právě jeden 24h Shout, 50 veřejných komentářů,
jedna soukromá odpověď, 53 hlášení/52 případů. Vznikly až po potvrzení
dostupného TestModerator; nové Auth účty, role ani právní přijetí nevznikly.

Vlastník postupně potvrdil tyto klientské průchody:

- Stránky **50 → 52**, připojení bez skoku, konec stránkování, první skupina
  **2× nahlášeno** a čitelný podklad. Archivní audit skutečně zaznamenal
  TestModerator /úroveň 3; nejde o náhradní admin průchod.
- TestModerator schválil Shout: oba reporty `contentApproved`, stejný
  `decisionOperationId`, jedno technické potvrzení s `caseReportCount=2`.
  Dále uzavřel komentář 28 (`noAction`) a předal soukromou odpověď
  (`escalated`, `assignedRole=seniorModerator`). Všechna rozhodnutí mají
  dokončené vnější potvrzení a správného aktéra.
- TestAdmin našel předaný případ v Hlášení → Soukromé odpovědi a uzavřel
  jej (`noAction`). Server zachoval původní předání TestModerator a zaznamenal
  skutečné dokončení TestAdmin. Po těchto akcích zbývalo 49 otevřených
  případů/49 reportů; všech 52 zdrojových dokumentů bylo zachovaných.
- Filtr **CZ** obsahuje fixture, **DE** ji vyloučí; návrat na Celý svět.
  Kontrolovaná pauza `active 2 → paused 3` vyvolala v otevřené kartě očekávané
  „Hlášení se nepodařilo načíst“. Po `paused 3 → active 4` vlastník potvrdil
  úspěšné „Zkusit znovu“ ve stejné kartě bez Ctrl+R i filtr. Zachování
  neprázdného seznamu při chybě je navíc doložené klientskou regresí;
  samostatné výslovné živé potvrzení zachování řádků vlastník neposlal.

Živý pilot pokrývá dvě hlášení stejného obsahu a více než 50 případů.
Skupina nad 50 reportérů, ztracené odpovědi, souběh a všechny role/oblasti
zůstávají doložené cílenými emulátorovými/klientskými testy; tento pilot
nenahrazuje celou ruční regresi rolí, postihů ani produkční kapacitu.

Úklid nejprve odstavil vlastní Shout skutečným indexovým/archivním writerem,
poté odstranil **53 vymezených reportů** přes projekční adaptér.
Samostatný plán s přesnými SDK verzemi měl digest
`7fc3d6ad813ff7144c22374e599621ed24ccaccc13bf6d5bd2b97b768fd10393`.
Odstranil **110 dalších dokumentů**: 52 zdrojů, 52 archivních kopií,
4 testovací archivní access audity, jeden thread a jednu clearance.
Read klíče: 0 nalezených/odstraněných. Toto je výslovně schválený úklid
syntetické fixture, nikoli změna obecné obsahové nebo auditní retence.

Nezávislá SDK kontrola v **13:21:45 UTC** potvrdila 0 zdrojů/reportů/případů
této fixture, 0 zbývajících členů všech 52 případů, 0 rozpracovaných
rozhodnutí a nepřítomnost všech 110 naplánovaných dokumentů. Původní
**1 Shout a 3 účtové žádosti mají nezměněné updateTime**. Všech **8 potvrzení**
zůstalo včetně updateTime a původních termínů `createdAt +7 dní`;
žádný reset kvót ani mutace Auth. Control zůstal **active /revize 4**.

Soukromé reprodukční důkazy jsou ve vydávacím checkoutu `build/`:
`f04-pilot-first-ui-proof.json`, `f04-pilot-moderator-decisions-proof.json`,
`f04-pilot-admin-proof.json`, `f04-pilot-pause-proof.json`,
`f04-pilot-resume-proof.json`, `f04-pilot-before-cleanup-proof.json`,
`f04-pilot-cleanup.json` a `f04-pilot-final-proof.json`.
Neobsahují přihlašovací údaje a nejsou součástí webového artefaktu.

**F-04 je v DEV uzavřené.** Rules, prostředky, plánovače, produkce/main
a pevné váhy metrik se neměnily. Evidence doplňuje existující moderaci;
celé mvp-17 ani `moderation-regression` se tím neuzavírají. Další plánovaná
práce jsou F-05 (důvěryhodná pobočka), F-03 (současná Business loga),
geografie a provozní/startovní brány; nový rozsah schválit před implementací.
