# Geoapify – společná údržba a připravený DEV přechod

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
