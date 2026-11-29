# Geoapify – společná údržba a připravený DEV přechod

<a id="dev-rollout-results"></a>
## Skutečný DEV přechod 29. listopadu 2026

Pouze **shoutout-dev-46c81**. Compatibility zdroj
**68f790855a8094f4b0a3b5901ee1d20e4a6baed7** má
[úplné CI46306410611 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46306410611),
active **28aa66a85c3d7e0d7ff04b9c38ed5ea25b07d053** má
[úplné CI46306433947 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46306433947).
Původní neúspěšné/nahrazené zdroje uvedené níže nebyly nasazené.

- Všech 9 field změn je READY, TTL se neměnilo. Secret
  GEOAPIFY_SERVER_KEY v1 ENABLED; montovaný pouze do cleanupOperationReceipts
  a enrichShoutGeography, existující sdílená runtime identita. Hodnota nebyla
  vypsaná, zapsaná do Gitu ani přidána do webu. Projekt ShoutOut/Free/popisek
  ShoutOut DEV backend/žádná další omezení potvrdil vlastník, nikoli provider API.
- 25 existujících Functions aktualizováno a nový enrichShoutGeography nasazen:
  celkem 36 ACTIVE. Skutečné ZIPy všech 26 vybraných Functions, prostředky,
  IAM/DEV secret v1 a doběhnutí starých revizí ověřené. Oba původní minutové
  plánovače a Firestore/Storage Rules zůstaly shodné. Nový soukromý trigger
  bez identity vrací 403, createShout bez Auth/App Check vrací 401, bez zápisu.
- Web ze zdroje 68f7908 je Hosting **b218143807db4d9e**. Všech 68 veřejných
  aplikačních souborů má shodné HTTP hashe; klientské volby a hra/hudba zachované.
  Původní fingerprint obsahoval navíc neveřejný Flutter helper .last_build_id,
  který Hosting podle stávajícího **/.* ignore nenahrává. Helper se zachoval
  mimo webový adresář a manifest byl opraven na 68 veřejných souborů; porovnání
  prokázalo, že žádný aplikační bajt se nezměnil. Druhý web deploy nebyl potřeba.
- Plán digest **876bcfcad0f9b35b13b62959d0d7d3cf9f198f0951266aa635640adc46cca0c1**;
  inventura 1 vyloučený zdroj /0 aktivních /0 způsobilých. Catalogue digest
  **539a81fd5548de4eafcdc133b6319769d0bea37c5f4fabc8c62fa0e0de343d12**,
  1 prázdná stránka. Control **active revize2**, journal **complete**,
  pages/queued/audited **1/1/1**, obsahových zápisů0. Jde o dokončený kontrolovaný
  backfill prázdné způsobilé množiny, nikoli důkaz živého obohacení obsahu.
- Skutečné minutové běhy 21:28–21:31 UTC vracejí checked, bez chyb, steps0,
  providerCalls0. Jobs/cache/usage prázdné. Původní vyloučený zdroj má stejné
  metadata. Zjištěné tři původní pending žádosti nemají Auth účet; dvě odpovídají
  již dokončenému právnímu pilotu. Předchozí F-04 dokládá existenci tří žádostí.
  Tento přechod neprováděl Auth mutace; současné čtení samo není důkazem jejich
  dřívějšího Auth stavu ani změny. Žádostem ani termínům se nic nepřepisovalo.

Při konstrukci lokálního queue adaptéru nalezen chybějící požadovaný Auth
kontrakt: prázdný objekt nestačí pro společný feed runtime. Nasazená factory
používá skutečný Auth a tuto chybu nemá. Lokální oprava poskytuje výslovně
zakázané Auth/provider schopnosti; 24/24 geografických emulátorových testů
včetně pozitivního enqueue prošlo bez skipů. Celá archivační regrese 194/194
a 186 tool testů prošly před vydáním. Nové CI opravy nástroje se dokládá samostatně.
Prázdná živá stránka byla potvrzena nezměněným testovaným transakčním jádrem,
po přesné CI/cloud/index/source/digest kontrole; pomocník před zápisem odmítá
jakýkoli neprázdný katalog. Nevolal Auth/provider, neměnil obsah ani guardy.

Soukromé důkazy v čistých release kopiích geography-active-28aa66a a
geography-compat-0a65134: geography-combined-proof-28aa66a.json,
geography-compatible-proof-68f7908.json, geography-empty-page-proof.json,
geography-web-packaging-proof.json, geography-live-preservation.json,
geography-pending-observation.json a protokoly register/activation/audit/finish.
Příslušné hashe zdrojů a HTTP kontrol jsou uvnitř těchto ignorovaných důkazů.

**Otevřené:** skutečné reverse API/validita klíče, cache cold→warm a archivní
návaznost hlášení na nejvýše dvou schválených nových 24h testech, jednom komentáři
a jednom hlášení; společná klientská kontrola, pauza/návrat a vymezený úklid.
Žádná nová fixture ani provider požadavek zatím nevznikly. Browser host je
nedostupný, proto klientskou část provedeme společně. MVP-13, kapacita a produkce
zůstávají otevřené; prostředky, limity, Rules, main a produkce se neměnily.

Navazuje na [dokončené místní jádro](GEOGRAPHY_MVP_READINESS.md#local-implementation-results).
Vlastník po návrhu zapojit obnovu fronty do stávající údržby a připravit přesný
DEV přechod uvedl „pokračuj“. To pokrývá tento místní balík a kontroly;
nový živý klíč, provozní profil, migrační mutace a fixture tím nejsou aktivované.
Vše zůstává výchozí **off**. Produkce, main, Rules a obecná retence se nemění.

<a id="local-preparation-results"></a>
## Místní dokončení přípravy

- [Společná údržba](../../functions/receipt_cleanup_handler.js) zachovává pořadí
  retence → moderační reaper → logo. Geografii připojuje až potom a jen při
  úspěšném rodiči a uplynutí méně než 35 s. V dosavadní 60s Function se nemění
  prostředky, identita ani minutový plánovač. Při pozdním běhu se geografie
  odloží bez konstrukce runtime, provideru či čtení jeho secretu.
- [Runtime](../../functions/geography_runtime.js) sdílí nejvýše 10 s mezi
  technickým úklidem a frontou. Úklid má nejvýše polovinu tohoto času a 50
  prohlédnutých záznamů, aby trvalá fronta nezablokovala úklid; zbývající čas
  využije nejvýše 32 kroků fronty. Čas je měkká mez mezi RPC/kroky, nikoli
  záruka dokončení pomalého Firestore RPC před konkrétním časem. Nedokončený
  zdroj nebo checkpoint se znovu ověří při dalším běhu.
- Terminální nedostupné joby ztrácejí nextAttemptAt, takže neblokují další
  stránku fronty. Chybný job se automaticky nemaže: runner zaznamená agregované
  needsReview/failed a pokračuje dalšími položkami v téže omezené dávce.
  Pokus o provider se započítá i při následném odmítnutí finálního zápisu.
- [Společná factory](../../functions/geography_host_runtime.js) poskytuje stejný
  publisher/cache/limity pro trigger i údržbu. V off/compatibility fázi
  nemontuje Geoapify secret. V active jej potřebují jen nový trigger a existující
  cleanupOperationReceipts; ostatní Functions jej nepoužívají.
- [Čtecí inventura](../../tools/geography_dev_inventory.mjs) stránkuje nejvýše
  50 metadat na dotaz a nejvýše 1 000 zdrojů na průchod; při větším souboru
  vrátí complete=false a pokračovací pozici pro další část. Nejde o limit
  aplikace ani prohlášení neúplné inventury za dokončenou.
  Nečte text, titul, kontakt ani autora; výstup neobsahuje původní souřadnice.
  Obsahuje cestu/SDK verze, ověřené hashové identifikátory, původní termín,
  klasifikaci a digest. Neznámá identita není odhadnutá. To není globální
  transakční snapshot ani povolení změn; runtime znovu ověří autora, účet,
  původní inkarnaci, termín a dostupnost. Příkaz nemá mutační režim.
- [Indexový plán](../../tools/geography_index_plan.mjs) z přesných snapshotů
  připravuje devět případných field změn: čtyři explicitní COLLECTION ASCENDING
  indexy (cache.expiresAt, jobs.nextAttemptAt, jobs.expiresAt, usage.expiresAt)
  a pět wildcard výjimek pro soukromé geographyControl/Cache/Jobs/Usage/Backfills.
  Query indexy musí být READY před vypnutím zbylé indexace. Žádný nový composite.
  PATCH používá jen updateMask=indexConfig, TTL se nemění. Cizí explicitní
  výjimka či neúplný snapshot přechod zastaví; žádný index se nyní nenasadil.
- [Vydávací kontrakt](../../tools/geography_dev_release.mjs) vyžaduje čistý
  přesný schválený commit a úspěšné úplné CI včetně geografické sady. Odmítne
  dokumentační CI, produkci a eskalaci off/compatibility → active pouhou
  změnou prostředí. Připravený kompatibilní návrat zachová nové čtení.
  Kontrola seznamu pokrývá všechny současné spravované writery/čtenáře.
  [Důkaz doběhnutí](../../tools/feed_revision_drain.mjs) vyžaduje pro všech
  25 existujících selektorů 100% provozu nové revize a RETIRED starých revizí.
  Pouhé čekání nebo chybějící metriky není důkaz.

### Měření a ověření

Cílených **28 unit/nástrojových a 19 emulátorových testů** ověřuje tento balík.
Jednotlivé běhy jsou uložené v
`build/geography-preparation-unit.log` a `build/geography-preparation-emulator.log`.
Zdroj **41acbdcd976a9e51fc26ab035ae13d588c79a25a** má
[úspěšné úplné CI46288477779](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46288477779),
včetně geografické sady, všech ostatních sad a sestavení webu. Ověření zahrnuje restart,
společnou časovou mez, 32 jobů, 50 technických záznamů, vadný job, kontrolu
vypnutého/pauznutého režimu, zachování starých fází a metadatovou inventuru.

Místní měření geografické fáze bez práce: **5 reads /0 writes** (control a
čtyři prázdné query). Paused režim: **1 read /0 writes**; výchozí off přidává
0 DB/provider operací. Při každém minutovém běhu je to v klidu až **7 200 reads
za den navíc** ke stávající úloze, ne 7 200 nových Function volání. Není to
cloudové účtování: není zahrnut index-entry billing, existující rodičovská
údržba ani start instance. Důkaz je `build/geography-maintenance-measurements.json`.
Konečné cloudové náklady či kapacita 5 000 aktivních lidí tím nejsou doložené.

### Skutečná čtecí inventura 29.11.2026

Příkaz ze zdroje **41acbdcd976a9e51fc26ab035ae13d588c79a25a** provedl
v **17:14:47 UTC** pouze metadatové čtení DEV: 1 Shout, z toho **0 aktivních**,
0 k obohacení a 0 nejasných způsobilých zdrojů. Jediný záznam je vyloučený;
nevyplývá z toho oprávnění jej smazat nebo upravovat. Geography control chybí.
Úplná inventura má digest
`5923f3595d8613f7a7159cd30a5c2dddaec0decdca9679c4555b8c3f0a90f39e`.

Navazující čtení cloudových metadat: **35 ACTIVE Functions**, všech 25
navržených existujících selektorů přítomných, nový trigger stále není nasazený,
**2 stávající minutové joby**. Čerstvý indexový plán připravil **9 PATCH akcí,
0 pending indexů**, bez TTL; digest
`6a8c476ffc7eca51e0a207f0ae8172559848020733e9896e0116f4bef999bea5`.
Doklady v `build/geography-dev-inventory-41acbdc.json`,
`geography-cloud-preparation-41acbdc.json` a `geography-index-plan-41acbdc.json`.
0 cloudových zápisů a 0 provider volání. Inventura není živá migrace,
nezaručuje budoucí prázdný stav; před skutečnou změnou ji znovu obnovit.

<a id="dev-transition-proposal"></a>
## Konkrétní navazující DEV úsek ke schválení

Vlastník schválil celý tento DEV přechod a pilot. Dne 29. listopadu 2026
potvrdil také [registrační účet Geoapify](../operations/SETUP_AND_OPERATIONS.md#geoapify-account).
Přístup k němu, projekt/tarif a nový backendový klíč ještě nejsou ověřené;
hodnota klíče se předá pouze místně a nebude v tomto dokumentu.

<a id="dev-operator-local-results"></a>
### Připravený živý operátor (zatím bez provedení)

`tools/geography_dev.mjs` kontroluje přesný projekt, digest, čistý zdroj a úplné
CI ještě před získáním přihlašovacích údajů. Plan váže původních 35 Functions,
skutečný codebase `default` všech 25 měněných Functions, existující runtime
identitu, inventuru, rodičovské controly i indexy. Přechod nezakládá nový účet.

Compatibility a active jsou dva samostatné přesně ověřované commity. Mezi nimi
smí být mimo dokumentaci změněna pouze konstanta fáze; zdrojové balíčky, jejich
uzávěry modulů a nasazené revize se ověřují ze skutečných GCS archivů. Dvě
compatibility skupiny mají stejný codebase `default`, proto mají samostatné
Firebase konfigurace; vždy použít výslovné selektory jmen, nikdy celý codebase.
Před aktivací proběhne čerstvý společný důkaz všech 25 původních a nové Function,
IAM, zdrojů, secret mountů, prostředků, drain starých revizí, webu, Rules a jobů.
Pouhý dříve uložený příznak úspěchu tuto kontrolu nenahradí.

Instalace začne paused controlem. Nový trigger v pauze pouze zachová job, bez
provider volání či geografické změny zdroje. Katalog zdrojů vznikne až potom,
co je tento trigger prokazatelně nasazený: pokryje tak i publikace souběžné se
skenem. Katalog má stránky nejvýše 50 metadat; enqueue/audit nejvýše 32 kroků
a měkkých 10 s. Vložení jobu váže control/revizi v transakci. Restart a ztracená
odpověď používají stejná ID, journal se nepočítá dvakrát. Audit čte skutečný
archivní důkaz změny pouze geografie. Nejasný původ, změněný rodič či nová
inkarnace zdroje běh zastaví. Nouzová pause vyžaduje přesný zdroj/plán/revizi,
ale zůstává dostupná i při chybě cloudového důkazu.

Secret transport dovoluje pouze nový `GEOAPIFY_SERVER_KEY`, čtení metadat a
první verzi. Nedovoluje access payloadu, delete/disable, jiné secrets ani
libovolné IAM. Rozšíří pouze secret-level accessor existující runtime identity,
zachová ostatní bindings/conditions/etag. Ztracená odpověď addVersion nevede
k založení další verze. Webový klíč nelze potichu použít jako backendový.
Vlastník předal nový odlišný backendový klíč místně; jeho hodnotu neukládat do
plánu, Gitu, výpisů ani dokumentace. Živá validita klíče se ověří až providerem.

Místně prošlo 186 tool testů, z toho 8 nových provozních kontraktů; 23
emulátorových testů včetně paused ingress, ztracené odpovědi, 33 zdrojů,
restartu, archivního auditu a změny controlu; lint prošel. Doklad:
`build/geography-transition-final-emulator.log`. Nová fáze compatibility je
připravený zdroj, nikoli doklad nasazení. Úplná CI a všechny živé kroky jsou
dosud otevřené. MVP procenta, retenční lhůty a původní obsah se nemění.

CLI pořadí po úspěšných přesných CI: `artifact` (compatibility i active), `plan`,
`secret`, `indexes` (nejprve query fields READY, potom wildcard), `install`,
selektivní compatibility deploy/web a `verify-compatibility`, active deploy,
`verify`, `catalogue`, `register`, `queue` po stránkách, `activate`, `audit`,
`finish`. Všechny mutace vyžadují `--confirm-project shoutout-dev-46c81`,
`--approved-digest`, `--plan`, `--ci-run`; plán a výstup se nepřepisují.
Migrace navíc vyžaduje oba manifests a release web manifest. Pilot a vymezený
úklid zůstávají poslední samostatně ověřenou částí schváleného rozsahu.

První compatibility zdroj `0a65134b84c1c2007a2c031b5e31c9eb95507a29` neprošel
úplným CI46304070273: 192/194 v archivační sadě, dvě capture-only fixture
neprokázaly legacy podklad. Příslušný aplikační kód ani testy se proti úspěšnému
41acbdc nezměnily; stejné testy místně i v active CI prošly. Přesný mechanismus
časového selhání není potvrzený; dva místní diagnostické průchody po 100 serverových
fencích jej nevyvolaly. Testovací příprava ale skutečně neověřovala požadované
striktní serverové pořadí. Nově používá potvrzený serverový commit controlu jako
fence, uloží jej před použitím fixture a výslovně ověří pořadí zdroj < fence ≤ control.
Čtení, zdrojový guard ani retence aplikace se neoslabují a nemění.
Všech 16 staging testů prošlo; následuje celá lokální archivační sada a opravené
compatibility/active commity s vlastními úplnými CI. První active běh46304115748
se po nahrazení zdroje zastavil, aby zbytečně nedobíhal. Žádný z prvních zdrojů
není nasazený, secret ani živá data se neměnily.

Přesné compatibility/active commity a jejich úplná CI se zaznamenají před
nasazením. Navazující active commit mění proti novému compatibility pouze
konstantu zdrojové fáze a dokumentaci; nové přípravy nenahrazují živé ověření.

Jeden společný živý úsek bude používat pouze **shoutout-dev-46c81**:

1. Po přesném úplném CI připravit živý operátor nad ověřeným jádrem: plán,
   digest, předpodmínky zdrojů/controlů, pokračování a audit; tento operátor
   ještě nemá živé mutační CLI. Jeho implementaci a testy zahrnout do stejného
   schváleného úseku před první živou mutací, nikoli jej vynechat nebo obejít
   emulátorovou ochranu současného backfillu. Čtecí inventuru obnovit těsně
   před změnou a žádný neprokazatelný původ neodhadovat.
2. Zřídit **GEOAPIFY_SERVER_KEY** ze skutečného backendového klíče vlastníka;
   nepřevzít potichu veřejný klíč autocomplete. Klíč nebude v Gitu, klientu,
   Firestore ani protokolu. Přístup omezit na provozní identity dvou uvedených
   Functions, bez nových aplikačních rolí a servisních účtů. Čtecí metadata
   potvrzují, že dnešní cleanupOperationReceipts sdílí runtime identitu se všemi
   35 Functions. Montování do prostředí se omezí na dvě Functions; IAM oprávnění
   jen na tento nový secret a existující runtime identitu. Nejde o IAM izolaci
   jednotlivých Functions; tu by vyžadoval samostatný servisní účet a další
   schválené role. Doklad bez adresy účtu je v
   `build/geography-runtime-identity-preparation.json`. Skutečný Geoapify
   projekt/tarif/omezení je nutné ověřit; placený tarif není vybraný ani schválený.
3. Pro první DEV aktivaci navrhnout dosavadní připravené hodnoty: provider
   100 rezervací/UTC den, 10/UTC minutu, nejvýše 9 500/měsíc; cache 24 h,
   retry/prázdný výsledek 60 s, lease 120 s. Rezervace se sdílí mezi triggerem
   a údržbou; cache hit provider limit nezvyšuje. Jsou to serverové meze
   tohoto DEV profilu, ne záruka tarifu ani souhrnný strop jiných klíčů
   Geoapify účtu. Produkční profil z toho neodvozovat. Neresetovat kvóty.
4. Podle čerstvého digestu selektivně připravit devět indexových změn bez TTL.
   Založit validní geographyControl/current v paused režimu; žádný obsah
   není povolený změnit pouhým založením controlu.
5. Compatibility commit musí mít vlastní úplné CI. Selektivně aktualizovat
   **23 obsahových Functions +2 účtové**, podle exportovaných seznamů v
   geography_dev_release.mjs, a web s atribucí. Ověřit skutečné balíčky,
   prostředky a doběhnutí všech původních revizí před prvním geozápisem.
6. Active commit musí mít vlastní úplné CI. Nasadit nový **enrichShoutGeography**
   (europe-west3, min0/max1, concurrency1, 256 MiB/15 s, retry false) a aktivní
   cleanupOperationReceipts se stejnými dosavadními prostředky (60 s) a původním
   minutovým plánovačem. Teprve po kontrole klíče/indexů/controlu zapnout control
   a skutečné reverse API. Ostatní již kompatibilní Functions není třeba
   kvůli samotnému provider přepínači znovu aktualizovat. Celkem přibude právě
   1 Function; očekávaný výchozí počet je nutné znovu ověřit, ne předpokládat.
7. Obnovitelně doplnit jen doložené stále aktivní zdroje z čerstvého plánu,
   nejvýše 50 zdrojů na stránku a 450 pokusů zápisu v jedné zdrojové transakci.
   Nejedná se o povolení měnit historická hlášení/regionální oprávnění,
   původní pending žádost nebo prošlé archivní originály. Souběžné publikace
   již musí zachycovat aktivní trigger. Zkontrolovat úplnost/pokračování.
8. Pilot až při dostupném klientu: nejvýše 2 nové 24h syntetické Shouty pod
   Bright_Otter_182/TestBusiness, 1 veřejný komentář a 1 hlášení; žádný nový
   Auth účet. Ověřit skutečný provider výsledek a country/subdivision fallback,
   dvě publikace ve stejném bodě/cache, návaznost dřívějšího hlášení po obohacení, feed,
   archiv/moderaci, restart/pauzu/návrat a agregované provozní měření. Jeden
   společný ruční blok na konci; vymezený obsah odstranit přes společný writer.
   Potvrzení operací a jejich původní termíny ponechat, kvóty neresetovat.

### Návrat a stop podmínky

Control paused nejdřív zastaví nové geografické operace; in-flight zápis je
ohraničený kontrolou revize. Návratový serverový profil active → compatibility
vypne provider/novou údržbu, ale ponechá nové archivní vazby, čtení i writery.
Nesmazat nová geotěla nebo originály jako „rollback“. Web vrátit pouze na
ověřenou kompatibilní verzi; trvale zachovat již vydanou hru a zvuk.
Neprokázaný drain, neúplný plán, odlišný projekt/commit, chybějící klíč,
nezpůsobilý zdroj nebo problém indexu znamená zastavit příslušnou fázi.
Čerstvý skutečný stav, manifest/digest, aktivaci a živé výsledky zaznamenat
před uzavřením MVP-13; tento přípravný dokument milník nezavírá.

<a id="dev-pilot-provider-results"></a>
## První skutečné provider ověření 29. listopadu 2026

Pilot probíhá, není ještě uzavřený. Vlastník pod TestBusiness vytvořil právě
jeden 24h Shout „MVP geo A e5f976c“. Bright_Otter_182 přidal jeden veřejný
komentář a nahlásil samotný Shout. Dialog k zadaným podrobnostem standardně
přidal kategorii „Jiné:“, ověřeno v lib/src/shout_detail.dart; nejde o jiný test.

Při **paused3** se archiv i hlášení atomicky zachytily a úloha čekala bez API
volání. Po úplné čerstvé kontrole přesného zdroje28aa66a/CI46306433947,
manifestů, indexů, secretu, IAM, prostředků a drain proběhl návrat **active4**.
Původní minutový worker dokončil úlohu: **1 provider rezervace**, ready cache,
resolved/CZ, Ústí nad Labem. Provider vrátil název kraje Ústecký, nikoli platný
ISO subdivision kód; subdivisionCode=null, bezpečný fallback na stát.

Nová archivní verze má prokázaný geographyRootKey původního originálu a stejnou
inkarnaci zdroje. Původní archiv i celé hlášení včetně updateTime/geografického
rozsahu jsou nezměněné. Komentář a jeho archiv zůstaly zachované, čítač1,
původní created/expires/public/history termíny shodné. Žádné nové role či
regionální oprávnění se z názvu kraje nedoplnily. Skutečná odpověď prokazuje
funkční backendový klíč; nezaměňovat počet rezervací s přesným transportním
účtováním poskytovatele.

Soukromé důkazy v geography-active-28aa66a/build:
geography-pilot-session-e5f976c.json, geography-pilot-A-before-enrichment.json,
geography-pilot-report-before-enrichment.json, geography-pilot-resume-command.log,
geography-pilot-A-enrichment-proof.json. Kontrolní skripty pouze četly cloud;
publikaci, komentář a hlášení provedl skutečný klient.

Zbývá druhý 24h Shout B se stejnými souřadnicemi pro cache hit bez dalšího
provider volání, klientský archiv/moderace a vymezený úklid. Další komentář,
hlášení ani Auth účet se nezakládá. Jediná otevřená geografická akceptace
zůstává otevřená; source e5f976c/CI46313554480 opravy CLI následně úspěšně prošel;
aktuální dokončení pilotu dokládá poslední oddíl níže.


<a id="dev-pilot-complete"></a>
## Dokončená DEV akceptace MVP-13 a úklid 29. listopadu 2026

**Geografický milník MVP-13 je dokončený v DEV.** Vlastník potvrdil závěrečný
blok1–3: restart klienta, oba detaily a zachovaný komentář; TestAdmin otevřel
původní archivní podklad hlášení a vyřešil jej bez postihu; TestBusiness
smazal pouze vlastní A/B a ověřil jejich dostupnost jen ke čtení v Expirovaných.
Další ruční geografický test není otevřený. Produkční kapacita a startovní
brána se tím neuzavírají, produkce/main se neměnily.

Serverový finish potvrdil:

- Obě geografické úlohy complete. A skutečně resolved/CZ/Ústí nad Labem,
  subdivisionCode=null při nedoloženém ISO kódu kraje. B má totožné souřadnice,
  převzal hotový cache výsledek vytvořený před publikací B. Provider rezervace
  **1 před B → 1 po B**, bez další rezervace. Nevydáváme to za měření faktury
  poskytovatele. Regionální oprávnění/souběh doložené také emulátorem;
  tento živý moderační průchod je výslovně **TestAdmin**, ne regionální moderátor.
- Hlášení resolved/noAction skutečně od TestAdmin. Všechny původní reportové
  údaje kromě statusu zůstaly shodné, archivní reference a původní rozsah
  zachované; původní archiv má stejné updateTime/hash. Case i členové vyprázdněné.
- **2 vlastní Shouty deleted /0 aktivních testovacích Shoutů**. Dvě samostatná
  potvrzení deleteShout patří TestBusiness a mají původních7 dní. Aktuální
  stavové projekce jsou deleted nebo již chybí. Historie má7 dní od odstranění,
  neveřejný archiv dalších60. Komentář/hlášení/audit a archivní verze se
  mimořádně fyzicky nemažou; běžný schválený životní cyklus zůstává v platnosti.
  Jde o vymezený úklid přes společný serverový writer, nikoli předčasný purge.
- Původní jediný vyloučený zdroj má stejné metadata jako schválený plán.
  Celkem3 zdroje /0 aktivních (původní +2 testy), žádný nový Auth účet,
  reset kvót, zásah do původních pending žádostí nebo retenčních lhůt.
- Control **active4**, migrační journal complete. Čerstvá úplná cloudová
  kontrola po pilotu znovu potvrdila všech26 dotčených Functions, zdroje,
  IAM/prostředky/secret,9 indexových změn, obě původní minutové úlohy,
  Rules a68 veřejných webových hashů. Combined digest zůstal
  **cf66a541372f23493ae47e94c637a4b247e7b32a93cd0d1d0f84ec1d6b8bf2bc**.

Oprava lokálního queue adaptéru **e5f976cbc70aa3a2f18673ce00f13d0f84e9c463**
má [úspěšné úplné CI46313554480](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46313554480).
Místně24/24 geografických emulátorových testů,186 tool testů,194/194 archivních,
lint a dokumentační kontroly. Příslušné předchozí úplné CI obou skutečně nasazených
zdrojů zůstávají uvedené výše; CLI oprava neměnila nasazené Functions ani web.

Soukromé důkazy: geography-pilot-B-cache-proof.json,
geography-pilot-final-proof.json, geography-pilot-session-e5f976c.json,
geography-post-pilot-deployment-proof.json a odpovídající protokoly v čisté
release kopii geography-active-28aa66a/build. Obsahují přesné inkarnace,
archivní klíče, rozhodnutí a termíny potvrzení. Žádné přihlašovací údaje
ani secret se do dokumentace nepřidávají.

Další plánovaná práce: aktualizovat kapacitní/provozní připravenost současného
stacku pro 100 000 účtů/5 000 souběžných relací, společnou regresní matici a startovní
bránu; neprovádět placený load test nebo novou infrastrukturu bez konkrétního
návrhu. Žádné nové produktové rozšíření tímto uzavřením nevzniká.
