# Místní protokolový most k6 → Node → Firebase kontrakt

## Schválený rozsah

Vlastník schválil celý místní balík v odpovědi na
`call_5c51d15e3ddf4a16a88363654624b545`. Navazuje na
[dokončený generátor](CAPACITY_K6_LOCAL_2026-12-03.md), jehož tempo,
financování a původní místní režim se nemění. Nejde o nové ladění generátoru.

Výsledek: oddělený Node most, skutečný Firebase klientský SDK a protokol
Auth/App Check/callable proti dvěma vlastněným HTTP serverům na 127.0.0.1.
Žádný Firebase/provider transport nemá výchozí implementaci ani síťový fallback.
Logické Google adresy se kontrolují, ale fyzicky nikdy nejsou cílem socketu.
Pevný namespace `shoutout-capacity-20261201` a testovací App ID neznamenají
existenci aplikace či účtů v cloudu.

## Kontrakt a bezpečnost

- Nový descriptor sváže původní profil, přesný zdroj/runId, 100 UID, 200 ID
  obsahu a genuine předplacení včetně trvalého claimu/ACK. Kontrola jednou
  přečte oba finanční doklady, další autorizace používá paměťové vazby.
  JSON kopie není spustitelná capability. Původní živá autorizace se nefalšuje.
- Firebase Auth používá paměťovou persistenci a custom token, App Check
  sdílený omezený provider. Všechny SDK přenosy jsou pozorované, předem
  financované a omezené na známé trasy. Tokeny jsou pouze v paměti Node.
  K6 zná jen syntetický účet, slot a neměnné veřejné scope/digesty.
- Identity, most, upstream a financování musí patřit témuž běhu přes přesné
  privátní reference. Po ukončení scope nelze identity znovu použít.
- Node sám sestaví `delta-v1` / `feed-packed-v1`, kontext Nejblíž/50 km/
  všechny kategorie/confirmed-v1 a správné `expectedUserId`. Volající nemůže
  přidat kurzor, vlastní kontext, hlavičky ani token.
- Každý skutečně zamýšlený upstream pokus získá RAM lístek před přenosem.
  Ověřují se zdroj/projekt/App hlavičky a celočíselné čtecí, zápisové
  a indexové jednotky proti existujícím mezím endpointu.
- Studená první stránka musí obsahovat 50 jedinečných známých ID a 50 těl;
  teplá 50 metadat se známými verzemi a žádné tělo. `preparing`, chybný
  scope či neznámé tělo ukončí běh. Žádné retry, pokračování, další stránka
  ani samostatné doplnění těl. Preflight nezahřívá paměť měřeného VU.
- Nejistý přenos zůstává započtený, STOP brání dalším požadavkům. Restart
  předplacení dovoluje pouze úklid, nikdy refundaci či nový workload.

Podepsaný feedový důkaz není Auth/App Check token. Protokol jej může mít
dočasně v odpovědi/paměti k6; jeho hodnota, texty a credentials se neukládají
do souhrnů, konfigurace ani k6 metrického výstupu.

## Příprava, měření a úklid

100 mockovaných účtů/profilů a kontrola připravenosti mají předplacené
přípravné lístky. Jde o ohraničenou lokální obdobu pevné kohorty; živý
instalační/inventurní operátor se nespouští ani se za něj nevydává.
200 publikací prochází dnešním `validateCreateShout`, skutečnou callable
obálkou a SDK identitou, sériově ve dvou kolech. Plný průchod zachovává
120sekundový odstup kol. Jen krátké automatické fault testy používají
výslovný rychlý profil a tento přípravný odstup přeskočí.

Následuje 100 samostatných studených kontrol, 120s náběh na 100 relací
a 600s souvislé aktivity, jedna první stránka za 15 s: přesně 4 448
měřených příležitostí, 100 studených a 4 348 teplých. Zachováno 5 000
financovaných feedových slotů; zbývajících 452 nelze utratit opakováním.
Celková syntetická maximální rezervace 259,785743 Kč není skutečný výdaj.
Původní rozpočet 1 000 Kč, staré STOP/doklady a živé meze se nemění.

Po úspěchu i chybě následuje financovaný úklid přesného vlastněného mocku,
kontrola prázdných účtů/zdrojů, uzavření SDK/serverů a disposal testovacích
finančních fixture. Žádné skutečné Auth účty nevznikají.

K6 běží z ověřeného binárního hashe v2.4.0, s prázdnou vlastní konfigurací,
vypnutým usage reportem a whitelistem prostředí; nepřebírá uživatelovy cloud
výstupy. Výstup musí být nový adresář pod vlastním build/, bez junction úniku.

```powershell
node tools/cloud_capacity_k6_probe_local.mjs --local-protocol <overeny-k6.exe> <novy-build-adresar>
```

Čas k6 HTTP měří celou místní proxy. Časy/JSON bajty jednotlivých navazujících
mock přenosů a SDK počty jsou oddělené. Mock work hlavičky představují
protokolovou fixture, **nikoli naměřené databázové operace**. JSON bajty
nezahrnují hlavičky, TLS ani fakturovaný přenos. Ani místní upstream latence
neprokazuje rychlost Cloud Functions/Firestore nebo kapacitu pro 5 000 lidí.

## Ověření a stav

Implementace, cílené kontroly, společná revize i celý časovaný průchod
prošly. [Naměřený výsledek a nezávislé důkazy](../benchmarks/CAPACITY_K6_PROTOCOL_2026-12-04.md):
4 448+100 bez chyb, 23 zdrojových hashů, financování i úklid ověřené.
Zdroj 5e9048a má [úspěšné úplné CI 47232186582](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47232186582), 742/742 nástrojových testů. Obě větve/webový build a ověření dvou vybraných artefaktů/tří reportů včetně 21 raw Git hashů prošly. Nová vrstva výchozí neumožňuje
živé spuštění. DEV, produkce, prostředky a retence se nemění.

## Přesný návrh následujícího živého úseku

Po místní akceptaci předložit jeden společný omezený živý balík:

1. Čtecí inventura původního cíle `shoutout-capacity-20261201` / 256947301604,
   jeho skutečného lifecycle, rozpočtu a zbývajících finančních rezervací.
   Starý STOP ani spotřebované okno se neobnovují. Založit nový jednorázový
   runId svázaný s celou původní kampaní; žádný nový celkový rozpočet.
2. Schválit a vynutit technickou obálku pro 5 000 feedových pokusů a
   nezměněných 1 883 přípravných/úklidových slotů: nejvýše 10 541 850 reads,
   12 093 indexových bloků, 164 500 writes, 32 500 deletes,
   78 150 000 CPU ms, 39 075 000 GiB ms, 3 608 674 304 egress B,
   225 542 144 log B; nový provozní strop 330 Kč z původních 1 000 Kč.
   Dosavadních 5 milionů reads /10 000 indexových bloků tento scénář
   **nepřijímá**. Nesmí se obejít změnou pouze klientského manifestu.
3. Teprve podle inventury připravit přesné obnovení/instalaci indexů,
   osmi Functions a 100 nových syntetických identit se skutečným SDK/
   App Check/signing, přesné IAM a klíče podle předchozího schváleného profilu.
   Nový přenosový adaptér vyžaduje samostatnou živou capability, source/CI,
   finanční důkazy a serverové limity; lokální descriptor ji nenahrazuje.
4. 200 normálních syntetických publikací, 100 preflightů a právě jeden
   30minutový financovaný běh stejného 100relačního čtecího scénáře, s původním
   dohledem/STOP a započtením každého identity/provozního přenosu. Žádný
   automatický přechod na vyšší počet relací či další scénář.
5. Úplný vymezený úklid, skutečné metriky Functions/Firestore, porovnání
   nabídnuté a uskutečněné zátěže, oddělené latence mostu/upstreamu a
   závěrečný nákladový přehled. Teprve podle výsledků navrhnout škálování.

Původní návrh sám nepovoloval živý běh. Vlastník jej následně výslovně schválil v odpovědi call_f459414217984b0d98c84aea5306a827; aktuální příprava je níže.
Nezbytnou novou asistenci nebo rozhodnutí předložit konkrétně po ověření
místního balíku. Ruční test aplikace pro tuto etapu není potřeba.


## Schválený živý balík – implementace a kontroly

Větev feature/capacity-k6-live100 navazuje na místní protokolový zdroj
5e9048a a jeho úplné CI. Aktivní souhlas pokrývá celý přesný návrh výše,
včetně obnovení původního projektu a následného vymezeného úklidu.
Implementace nesmí převzít lokální mock oprávnění jako živou autorizaci.

- Samostatná živá capability vyžaduje původní finanční doklady, celý nový
  jednorázový ACK předplacení, přesný úspěšný úplný CI zdroj, čerstvou inventuru,
  cenu a neměnné runId. Restart dovolí jen úklid, nikdy další zátěž/refundaci.
- Node drží Auth/App Check pouze v RAM. K6 stále vidí jen vlastněný loopback
  most, žádný token ani sdílený klíč. Seed odvozuje skutečné ID z účtu a
  serverového času; metadata vlastnictví jsou trvale zapsána před callable.
- Server přijímá přesně jeden preflight na účet, dvě publikace a jednotlivé
  měřené sloty. Neměnný run dokument je svázaný s kontrolou, zdrojem, projektem,
  App, kohortou a původním fundedAt/deadline. Rozpracovaná operace respektuje
  dnešní omezenou rollback cestu; nejasný pokus se nevrací do zásoby.
- Management sdílí původní ověřenou URL/IAM/CAS politiku, ale každý skutečný
  socket navíc vyžaduje jednorázový živý finanční lístek. Úklid nemůže obnovit
  projekt, připojit fakturaci ani vytvářet data. Upload a zámky se ukončují
  i při nejistém zápisu journalu. Monitoring má samostatných 101 rezervací.
- Stránkovaná instalační kontrola všech metadat nejprve využije zbývající
  již předplacené preparation/inspect sloty (z původních 40), potom bootstrap
  pool 400 požadavků. Každá stránka má nejvýše 50 čtení; dvojí placení ani
  převod feedových slotů se nepovoluje. Explain zůstává v seededReadiness
  poolu 40 požadavků po nejvýše 250 čteních.
  Původních 5 000+1 883 slotů, celková obálka i ceny se nezvyšují.
- Před zahájením zátěže se ověřuje celý zbytek okna: seed, 720s scénář,
  bounded dokončení a 240s dostupnost metrik. Instalace ani restart fundedAt
  neposouvají. Při nedostatku času/slotů následuje úklid a neúspěšný výsledek.

První čtyři čtecí management pokusy nic neměnily; ověřený projekt je
DELETE_REQUESTED s původním číslem 256947301604 a časem žádosti
2026-12-02T19:29:34.807930Z. Tři počáteční požadavky s kvótovým projektem
odmítl zrušený consumer; správný GET bez této hlavičky potvrdil lifecycle.
Před finančním claimem a živou mutací musí být inventura obnovena po úplném CI.

Zatím jde o rozpracované zdroje a cílené místní testy. Nové úplné CI, obnovení,
instalace, skutečný čtecí výsledek i jeho úklid ještě nejsou doložené.
DEV, produkce a původní finanční důkazy se nemění. Ruční test aplikace není potřeba.


### Nezávislá místní akceptace a využití původních rezerv

Zdroj a2d1504a51d5d1a063b33cbe9de188cf4d02c61b dokončil celý nový místní
průchod za 842,713 s. 4 448 přesných slotů, 100 preflightů a 200 publikací,
SDK301 a 5 049 skutečných mock HTTP požadavků; bez chyb a vynechání.
Čas seed mezery120,006 s, native k6720,978 s. Maximum odchylky spuštění27 ms;
proxy p9518,161435 ms /p9928,690368 ms. Jde výhradně o owned loopback,
nikoli latenci Firebase. Financování 259,785743 Kč je modelová rezervace,
nikoli faktura. Úklid0/0, disposal a soukromí prošly.

Nezávisle ověřeno 38 runtime hashů vůči přesnému commitu; osm CRLF rozdílů
je oddělených od raw Git hashů. Report SHA256
03121fdfd90e8c042043ca7b153eb7aac98f6364df0f5267ddc1c2c9b80ad6ee;
surové metriky SHA256
6ff577a13bbbdc084c8533d0d62dc9b37ef730f5f64578add981249a1a8df2d2.
Soukromé soubory: build/live100-native-01/report.json, engine/metrics.jsonl
(28 361 148 B,112 688 řádků) a verified.json. Provider volání0, skutečné Auth0.

Čtecí simulace dnešního persistentního stromu při200 jednotlivých změnách
ukázala448 uzlů +199 retiredRoots na generaci, celkem1 947 indexových dokumentů.
Nejde o vykonání živého writeru ani horní mez. Historické skutečné nasazení
původních8 Functions spotřebovalo87 management RPC /52 pollů. Společně
s dalšími dokumenty tak může finální inventura překročit samotný bootstrap400;
vedlejší preparation/inspect40 je přitom převážně nevyužitý.
Úzké směrování read-only inspekce proto použije nejprve jeho zbytek a pak
bootstrap. Celkové předplacení, každý pool, requests/reads/cena, STOP i30min
zůstávají stejné. Nový zdroj musí před živým použitím projít vlastním úplným CI;
starší CI a2d1504 jej nenahrazuje.


### Přesné CI619 a oprava skutečných cenových vstupů

Zdroj619f23ce8bafe8312fc762ca7666d8872f45c73f má
[úspěšné úplné CI47306856099](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47306856099).
Obě úlohy včetně Build web prošly;3 artefakty/4 reporty a20 zdrojových hashů
jsou nezávisle ověřené. Druhý celý místní průchod stejného619 prošel za
842,781 s (native720,873 s), všech4 448 slotů/100 preflightů a38 runtime hashů.
Report4326cc8a103bba1677cc6a250d38fd793ddec91f27d4b91984e1b7e9d624b065,
raw metrics8031cbc437d4b1a065344d287777d73c0f37228ce60750a2327787b57af636c2.
Původní zrušené CI47302703160 zůstalo samostatným neakceptovaným archivem.

První skutečné spuštění pouze plánovacího příkazu619 skončilo na
corrupt-checkpoint ještě PŘED OAuth/GCP inventurou, vytvořením run adresáře
nebo finančním claimem. Příčina: dva vstupy cenových katalogů použily stavový
readCapacityCheckpoint místo čtení prostého veřejného JSON. Projekt se
neobnovil, žádné prostředky, Auth nebo data nevznikly a rezervace se nespotřebovala.

Nový dedikovaný loader přijímá přesné názvy osmi katalogů a ověřuje jejich
serviceId/status/date/skus. Obě cesty plan/run jej sdílejí; ověřování checksumů
stavových souborů zůstalo povinné.15 cílených testů prošlo. Na skutečných
původních souborech dvě nezávislé kontroly potvrdily osm prostých katalogů,
platné nastavení, všechny čtyři checksumy/raw hashe a shodu starých cenových
důkazů. Další nesoulad formátů nalezen nebyl. Bez providerových volání/financování.

Opravený operátor vyžaduje nové vlastní úplné CI. Historický native průchod
zůstává přesně svázaný s619; neopakuje se pro změnu výhradně v katalogovém
loaderu, který místní rehearsal neimportuje ani nespouští. Beze změny zůstává
SDK/bridge/k6/serverové jádro; jeho totožnost musí doložit samostatné porovnání
zdrojů. Tím se historický report nepřeznačuje za spuštění nového operátoru.

<a id="live100-first-attempt"></a>

### Skutečný první pokus – zastavení před obnovou projektu

Opravený katalogový zdroj e38e97563d70a3312710981c1b7c6330e434037b má
[úspěšné úplné CI47314217015](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47314217015).
Obě úlohy a všechny povinné kroky včetně Build web jsou úspěšné; nezávislé
ověření3 artefaktů/4 reportů/20 zdrojových hashů prošlo. Místní native důkaz
zůstává přiřazený619; samostatný důkaz potvrzuje totožnost vykonaného jádra,
nikoli nové spuštění nativního měření e38.

Čerstvý plán z 4.12.2026 10:51:34 UTC potvrdil přesný původní projekt
shoutout-capacity-20261201 /256947301604 v DELETE_REQUESTED. Run
capacity-live100-1796381494479, definition digest
bc845d2d2b9cbedf93c3821b69a21011a747dda3e0b856b6d655fd4fe56a44d1.
Samotný plán měl1 čtecí RPC/0 mutací; původní claim v tomto okamžiku chyběl.

V10:52:11 UTC byl původní celokampaňový claim a nový ACK trvale potvrzen.
Rezervace259785743 mikroKč, původní30min okno do11:22:11 UTC; rezervace
zůstává započtená i po STOP. Není to doklad skutečné spotřeby ani faktura.
První financovaný bootstrap GET a následný cleanup GET oba dostaly403
USER_PROJECT_DENIED: delegovaný původní policy port přidal x-goog-user-project
se smazaným cílovým projektem. Inventurní GET tuto hlavičku správně neměl,
ale tato výjimka nebyla převzatá do hlavního nového transportu. Jde o chybu
měřicího nástroje, nikoli výsledek kapacitního testu aplikace.

Skutečně proběhly pouze2 financované management GETy.0 restore/billing změn,
0 instalací/Functions,0 Auth,0 profilů/právních dokumentů,0 Shoutů,0 k6
požadavků. Původní outcome uchovává measuredAccepted:false, původní STOP
a neúspěšný úklidový pokus. Nový workload ani změna fundedAt se nepovolují.

Oprava odstraní quota hlavičku pouze z přesných již povolených Resource
Manager metadata/restore cest a billing GET/odpojení; jiný quota consumer
se nezavádí. Testy ověřují skutečné socket headers i zachování finančního
lístku před přenosem. Pro tento nezměněný projekt se doplňuje samostatné
pouze čtecí uzavření: přesná původní inventura, historie bez jediné mutace,
shodná nová deletion inkarnace a vypnutý billing. Netvrdí se nové čtení
nedostupné databáze/Auth ani fyzické smazání projektu. Původní definition,
release/outcome a finanční doklady se nepřepisují; opravný executor má vlastní
úspěšné přesné CI a oddělené cleanup evidence.
Společná cílená sada opravy prošla116/116 testů v8 souborech; nezávislá
revize CLI/source kompatibility i nulově-mutačního úklidu nemá blokující nález.
Kontrola dokumentace a přepočet stupnic prošly, váhy/stavy se nezměnily.

Další skutečný test bude vyžadovat nový předložený plán časového okna
a celokampaňových rezervací, bez automatického opakování nebo refundace.
DEV, produkce/main, role a retence se nezměnily. Ruční test aplikace nepotřebujeme.

#### Uzavření původního běhu

Opravný zdroj11f51922e08abf70cf9634d4fff1a72e14bfb8de má
[úspěšné úplné CI47321672693](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47321672693),
včetně Build web, obou jobs a nezávislé kontroly3 artefaktů/4 reportů/20 hashů.
CI důkaz SHA25652468f601ed5fb2c7eb311ea52b178340aa659d5bc822c18415674e1af19e84b.
CLI cleanup pouze otevřelo původní rezervaci; nevytvořilo další ACK ani okno.
Původní financovaný zdroj e38 a nový opravný executor11f jsou zaznamenané odděleně.

Dva nové GETy projektu a billingInfo v11:39 UTC vrátily200. Projekt má stejný
deleteTime2026-12-02T19:29:34.807930Z a stav DELETE_REQUESTED;
billingEnabled:false, žádné připojené billingAccountName. Celkem4 financované
management GETy (2 původní403 +2 nové200),0 mutací,0 workload a0 vlastněných
prostředků tohoto běhu. Cleanup complete, finance cleaned, escrow terminal,
3/650 cleanup slotů. Rezervace259785743 mikroKč, fundedAt/deadline i původní
stopReason zůstaly stejné. Není tím potvrzená aktuální globální absence DB/Auth
ani fyzické smazání projektu. Původní outcome zůstává measuredAccepted:false.

Soukromé původní4 run soubory mají neměnné raw hashe; historický outcome
278d524e9facc2a90a5d4a53e553d116d2fc34d66aa0237bee25ce38bc3ef93d.
Nový cleanup-outcome SHA256
2f822e70873d7693698795393637a8c4079d4945b23961243eb1e1e964b5204f;
management journal0a56b08f996001b540ec50d390fbc57dc460b5aae83abfbcbc447b79c0dd6150.
Souhrny `build/live100-cloud-01/cleanup-outcome.json` a
`teardown-no-mutation-bootstrap.json` zůstávají mimo Git bez veřejných kontaktů/tokenů.

Vlastník4.12. uvedl za období1.–4.12. v tomto projektu Cloud Run Functions
0,11 Kč a Artifact Registry0,00 Kč. Jde o jím čtený Usage cost, nikoli nově
ověřenou fakturu; opožděné starší náklady zůstávají možné. Nový pokus použil
jen [Resource Manager API](https://cloud.google.com/resource-manager/pricing)
a [Cloud Billing API](https://cloud.google.com/billing/v1/pricing), jejichž
samotné použití je podle oficiálních ceníků bez poplatku (ověřeno4.12.).
To se netýká předchozího provozu Functions ani jiných služeb.

<a id="live100-next-run-proposal"></a>

### Schválený navazující společný balík

Stejný profil nelze jednoduše spustit znovu: původní claim je spotřebovaný
a další259,785743Kč rezervace se vedle něj nevejde do společného330Kč rámce.
Nejde o vyčerpanou skutečnou hotovost; jde o konzervativní interní evidenci.
Vlastník4.12.2026 výslovně schválil celý následující společný úsek v odpovědi
call_247de1b0526144ba837865bbbce655c9:

1. Připravit jednorázový připojený vyrovnávací doklad pro přesně tento
   nulově-mutační běh. Vyžadovat plnou historii4 GETů, uzavřený úklid,
   původní/current source/CI a cenový důkaz; odmítnout jakoukoli vydanou
   identity/seed/feed práci či mutaci. Staré ACK, STOP, původní4 finanční
   soubory i celý neúspěšný výsledek ponechat. Jedno vyrovnání nesmí být
   použitelné dvakrát, po pádu ani souběžnými procesy.
2. Připravit novou aditivní návaznost kampaně a nový jednorázový runId,
   bez obnovy starého běhu. Doloženě neprovedenou rezervaci nezapočítávat
   podruhé; starší provozní/setup rezervy zachovat. Zachovat1 000 Kč gross,
   společných330 Kč nového provozu,30% bezpečnostní rezervu a plánovací DPH.
   Příští instalace použije dosud neprovedený115Kč setup rámec; další
   samostatný115Kč rámec se nepřidá. Převod musí být stejně jednorázový.
3. Ověřit před plným předplacením přesný projekt a konstrukci skutečných
   metadata hlaviček. Potom stejné obnovení/instalace a pouze původní profil:
   100 syntetických Auth,400 profilových/právních dokumentů,200 běžných24h
   Shoutů,100 kontrol,120s náběh+600s aktivity/4 448 prvních stránek bez retry.
   Zachovat30min celkové financované okno včetně přípravy,30s dohled,
   650 cleanup slotů, původní technickou obálku i všechny request limity.
4. Společné testy opakování/pádu/souběhu/STOP a vyrovnání bez dvojího kreditu,
   revize, commit/push a úplné CI přesných zdrojů; teprve poté jediný nový
   průchod pouze v shoutout-capacity-20261201 /256947301604 a jeho úklid.
   Stejných8 Functions,23/52 indexy bez TTL, stejné runtime/signing identity,
   vlastní2 signing secrets a test App Check; původní CPU/RAM/min/max/concurrency/
   timeout se nemění. Žádný nový Scheduler, Geoapify, DEV, produkce/main,
   role či retence. Žádný automatický vyšší stupeň nebo další pokus.

Souhlas pokrývá právě tento jeden navazující běh, nikoli libovolné další
vyrovnání, prodloužení či další zátěžový stupeň. Limit1 000 Kč zůstává;
ruční test aplikace není potřeba. Skutečné provedení se eviduje odděleně níže.

#### Místní implementace navazujícího balíku

- Připojený prepared/complete settlement má vlastní canonical cestu vedle
  původního claimu, fsync a zámek; ověřuje13 původních důkazů a staré4 finanční
  soubory. Nemění jejich bajty. Změněná evidence, nejasný zápis, cizí/copy cesta
  nebo druhý kredit se odmítnou. Samotný doklad nepovoluje cloudový přenos.
- Campaignv2 dovoluje pouze původní finanční model a jediný successor claim;
  v1 formát/chování je zachované. Původní bank/campaign writer v2 nepřijme.
  Existující prepaid ACK zůstává stejný, znovuotevření dovolí pouze úklid.
- Živá CLI připíná konkrétní původní adresář/digest i rawSHA posledního
  management/cleanup důkazu. Před novým ACK ověřuje původní billing hash,
  nezměněný plánový inventory digest a ještě dva skutečné fresh GETy se
  stejným quota-header helperem jako placený transport. Změněná deleted
  inkarnace nebo zapnutý/cizí billing skončí před rezervací; tokens se neukládají.
- Nový definition/cap/genuineScope váže přesnou původní webApp a8 dokončených
  build identit na5 neměnných archived podkladů. Čerstvá jediná přesná ACTIVE
  app se znovu použije, cizí app se odmítne. Historické SUCCESS buildy se
  nezaregistrují jako nová vlastnictví a nikdy se neruší/nemažou; nových je≤8.
- Partial-bootstrap cleanup předem prokáže úplné ticket/history pokrytí.
  Přijatá obnova s pozdějším jednoznačným odmítnutím services se uklidí přes
  fresh DB/Auth/resource audit. Nejasný mutační výsledek nebo cizí DB dál
  blokuje mazání. Původní zero-mutation důkaz i jeho formát se nemění.
- 100 přípravných kontrol probíhá po4, bez retry a s vyčkáním celé rozpracované
  skupiny při chybě; měřených4 448 požadavků/náběh/časy se nemění. Serverový
  profil, žádná retence, role, Scheduler, TTL, DEV nebo produkce se nemění.

Závěrečná čtecí revize nemá další blokující nález. Skutečné původní soubory
prošly pouze čtecí validací (settlement13 důkazů,4financial hashes, původní
billing hash a legacy8buildů). Dosud nevznikl skutečný settlement ani nový
claim/ACK nebo cloudová změna. Nové úplné CI musí ověřit přesný společný zdroj;
historické CI47321672693 a native619 se za něj nevydávají.
Celá nástrojová sada prošla949/949 testů bez skipů, samostatný nový live auth
průchod30/30 a CLI16/16. Dokumentace/metriky prošly bez chyb. Nezměněné
serverové/klientské cesty se znovu prověří společným úplným CI; místní mock
není měřením Firebase ani výsledkem kapacity5 000 relací.

<a id="live100-continuation-attempt"></a>

#### Skutečný navazující pokus: příprava zastavená, úklid nedokončený

Zdroj `cf4897aca465fe583afcd5a0a909b6965b6276f5` prošel
[úplným CI 47335880173](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47335880173).
Ověřeny oba joby, Build web, tři artefakty, čtyři reporty a všech dvacet
zdrojových hashů. [Strojový souhrn skutečného výsledku](../benchmarks/CAPACITY_LIVE100_CONTINUATION_2026-12-04.json)
odděluje tento výsledek od místních testů.

Jednorázový settlement je complete, digest
`1a3bc3ed4348880896ecdc144624a6078a38f1c3e99d782c03554a202a62897d`.
Původních třináct důkazů a čtyři finanční soubory zůstaly nezměněné.
Nový canonical claim i plný ACK vznikly právě jednou pro
`capacity-live100-1796390395774`, plán
`3eb4ca1304a1904b672b6c52f2733a6ebca8ba02bfbd8d1fc4de0f04cd8cef26`.
Před ACK prošly plánové i čerstvé metadata GETy; účtovaná interní rezervace
259,785743 Kč není potvrzená skutečná útrata a po STOP se nevrací.

Google přijal obnovení původního projektu, ale následující PUT připojení
stejného billing účtu vrátil HTTP 403 / PERMISSION_DENIED. Konkrétní příčina
tohoto odmítnutí zatím není prokázaná. Běh se zastavil před službami,
nasazením, vytvořením Auth/profilů/Shoutů i jakýmkoli feedovým požadavkem.
Z tohoto pokusu nemáme výsledek kapacity ani latencí aplikace.

Úklid po novém čtecím ověření prokázal absenci databází a Auth uživatelů.
Obecný audit prostředků ale zastavil Artifact Registry LIST 403 /
BILLING_DISABLED; stejný výsledek dal i financovaný point GET přesného
původního gcf-artifacts. Tyto odpovědi nejsou důkazem absence repozitáře.
Poslední dva financované metadata GETy potvrzují ACTIVE a billing vypnutý,
bez připojeného účtu. Projekt tedy zatím není znovu DELETE_REQUESTED.
Celkem je evidováno 22 management požadavků: šest bootstrap a šestnáct
cleanup; jediná přijatá mutace je undelete. Z 650 cleanup slotů zbývá 634,
všechny vydané odpovědi jsou doložené, bez nejistých výsledků.

DEV, produkce, main, staré doklady i schválené finanční/časové limity se
nezměnily. Žádné opětovné spuštění zátěže, nový kredit ani další Auth nejsou
povoleny. Vlastníkem hlášených 0,11 Kč Cloud Run Functions a 0,00 Kč Artifact
Registry za 1.–4. prosince není ověřená konečná faktura tohoto pokusu.

<a id="live100-restore-only-shutdown-proposal"></a>

#### Návrh úzkého odstavení po samotném obnovení

Tento nový cleanup postup zatím není implementovaný ani schválený. Cílem
je pouze dokončit odstavení konkrétního zastaveného běhu bez opětovného
připojování billing, bez zátěže a bez tvrzení, že chybějící audit uspěl.

- Připnout přesný původní projekt/inkarnaci, zdroj, nový run/digest, canonical
  claim, ACK a úplně spárovanou historii všech financovaných přenosů. Jedinou
  přijatou mutací smí být doložené undelete; billing attach musí být jednoznačně
  odmítnutý. Jakýkoli create, jiná/nejistá mutace nebo chybějící přenos odmítne větev.
- Zachovat a znovu ověřit čerstvou absenci DB/Auth, původní metadata a přesnou
  známou app/build historii, prázdné Functions ve všech oblastech a buckety
  bez další stránky či unreachable oblastí. Ověřit vypnutý billing. Výjimku
  Artifact Registry vázat jen na přesný ErrorInfo BILLING_DISABLED,
  googleapis.com a artifactregistry.googleapis.com; obecné 403 ji nepovolí.
  Původní uzavřený úklid a jeho důkazy nezaměňovat za dnešní audit.
- Po revizi, testech restartu/souběhu/změněné inkarnace/cizích prostředků a
  úplném CI přesného cleanup zdroje provést financované DELETE pouze tohoto
  projektu; potvrdit DELETE_REQUESTED a vypnutý billing. Artifact audit a
  fyzické konečné smazání zůstanou výslovně neověřené.
- Před DELETE trvale uložit kontrolované podklady a deletion intent. Nejasný
  výsledek nebo restart smí pouze znovu číst stejný projekt a rekoncilovat
  původní záměr; nesmí zopakovat DELETE ani vytvořit nový claim nebo kredit.
- Zachovat původní STOP, rezervaci, 634 zbývajících cleanup slotů, limity,
  všechny doklady a kompatibilitu starých cleanup cest. Bez nového účtu,
  billing mutace, nasazení aplikace, IAM změny nebo dalšího měření.

Jde o novou úzkou cleanup větev odlišnou od dnešního povinného úplného
resource auditu; před zdrojovou implementací vyžaduje konkrétní souhlas.

<a id="capacity-testing-cancelled"></a>

### Aktuální rozhodnutí: zátěžová kampaň zrušená – 12. prosince 2026

Vlastník výslovně ruší dosavadní zátěžové testování. Neobnovovat jeho běhy,
generátor, financování ani přípravu nového pokusu. Z běžného CI se vyřazují
job `capacity-prepared` a samostatné měření `test:capacity-current` s uploady;
funkční, bezpečnostní a retenční testy zůstávají. Staré důkazy a finanční
záznamy se zachovají. Na konec MVP patří [závěrečná optimalizace aplikace](MVP_FINAL_OPTIMIZATION.md),
nikoli automatický návrat k této kampani. Zrušení samo neprovedlo dříve
neschválené odstavení starého projektu; to zůstává oddělený provozní bod.

<a id="capacity-testing-deferred"></a>

### Rozhodnutí vlastníka: kapacitní testování odložené

Dne 4. prosince 2026 vlastník uvedl, že máme toto testování opustit a věnovat
se vývoji. V kapacitní práci se proto nyní nepokračuje: žádný další běh,
nový kredit, obnovování po STOP ani další zdrojové ladění generátoru.
Dosavadní důkazy a neúspěšný výsledek se zachovají. Z tohoto rozhodnutí
neplyne doložená kapacita 100/5 000 relací ani zrušení startovní brány.

Návrh omezeného odstavení projektu byl vysvětlen, ale nebyl schválen.
Jeho implementaci ani DELETE nyní nezahajovat. Závěrečný úklid zůstává
samostatný otevřený provozní bod; poslední čtecí důkazy potvrzují vypnutý
billing, prázdné DB/Auth a žádnou vytvořenou kohortu nebo Shouty.
Vývoj aplikace může nezávisle pokračovat podle zbývajících MVP položek;
nový konkrétní kódový rozsah se předkládá ke schválení obvyklým způsobem.
