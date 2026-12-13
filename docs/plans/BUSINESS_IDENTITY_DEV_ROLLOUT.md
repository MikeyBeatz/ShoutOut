# DEV přechod Business identity

Celý rozsah [návrhu](BUSINESS_IDENTITY_CORRECTIONS.md#dev-transition-proposal)
schválil vlastník 13. prosince 2026 odpovědí „souhlasím“. Cíl je pouze
`shoutout-dev-46c81`; implementace, testy, commit/push a přesné úplné CI,
řízené převzetí dvou již existujících testovacích profilů a DEV aktivace.
Ruční pilot zůstává na konec. Produkce ani main nejsou součástí tohoto úseku.

## Datový rozsah a původ

- Integrační profil zachová název, zemi, registrační číslo, původní žádost,
  metodu resetu i přesné SDK časy. Současný doklad převzetí popisuje známé
  opačné pořadí vzniku seedované žádosti a profilu; nevydává se za staré schválení.
- Původní pilotní profil dostane jediné schválené nové syntetické registrační
  číslo. Původní žádost, schvalovací audit, název a země se nepřepisují.
- Pobočky, jejich SDK inkarnace, loga, nároky, kvóty, obsah, archiv a původní
  pending žádost se zachovají. Nevzniknou Auth účty, Shouty, komentáře ani hlášení.
- Plán obsahuje hashe, přesné časy a technického aktéra ověřeného Google OAuth,
  nikoli kopie kontaktů žadatelů. Živé cíle jsou v kódu omezené dvěma přesnými
  otisky UID; neznámý další profil nelze tímto balíkem automaticky převzít.

Soukromý claim formátu2 má neměnný doklad `adoption`: skutečný čas převzetí,
plán, typ původu, původní i převzatý hash identity, hash zdrojových důkazů
a přesný vznik profilu. Veřejný kontrakt `identityBinding` zůstává ve formátu1.
Běžné schválení dál používá původní formát1 a pořadí žádost → profil.
Oprava identity přenáší doklad do nové vazby. Purge ověřuje přesný původ
i po odstranění starého auditu/žádosti; cizí nebo novější profil nezamění.
Doklad neobsahuje odkaz na uživatelský účet technického aktéra; skutečný
Google provozní principal je v novém auditu, nikoli domyšlený historický admin.
Control neukládá další kopii e-mailu operátora: plánový digest již zahrnuje
ověřeného aktéra a nové přihlášení se znovu kontroluje před zápisem. Skutečný
principal je pouze v auditu s dosavadním účtovým úklidem a v 7denním potvrzení.
Audity mají dosavadní účtovou vazbu; potvrzení používají původních 7 dní.

## Postup a brány

1. Dokončit místní společné regrese, revizi zdrojů a dokumentace, commit/push
   a úplné CI přesného nasazovaného zdroje. Přepínače jsou výchozí vypnuté.
2. Z čistého stejného zdroje uložit nový cloudový baseline a předběžný plán.
   Ověřit Google identitu operátora, již přidělená IAM oprávnění a serverový čas.
   Žádné klíče, IAM role nebo secrets se nevytvářejí ani nemění.
3. Vytvořit přesné artefakty `paused`, nasadit pouze pět níže uvedených Functions
   a připravené soukromé Firestore Rules. Ostatní SHOUTOUT nastavení zůstávají.
   Ověřit skutečné ZIPy zdrojů, prostředky, pravidla, HTTP ochrany a RETIRED
   předchozí revize. Pouhé uplynutí timeoutu není důkaz doběhnutí writeru.
4. V řízené pauze znovu načíst oba profily a sestavit čerstvý plán. Přímé
   i serverové Business review už nesmějí vytvořit další nekontrolovaný profil.
   Změna původu, kontaktu, role, kvóty, nároku či inkarnace původní plán zastaví.
5. Explicitně použít `apply` s digestem a potvrzeným DEV projektem. Control je
   `building`; každý profil se přebírá atomicky s claimem, auditem a potvrzením.
   Restart použije původní plán a klíč. Vypršelý klíč, změněné zdroje nebo ztracené
   potvrzení nesmějí založit nové vazby. Nejvýše 50 zdrojů / 450 zápisů;
   skutečné schválené dva profily mají nejvýše 9 zápisů této fáze.
6. Nezávisle přečíst a ověřit úplné pokrytí všech profilů, rolí, aktivních žádostí
   a claimů, včetně Auth a původní žádosti. Teprve `activate-control` nastaví
   `coverageAudited:true` a `active`; nedokončený převod se neaktivuje.
7. Artefakty `active` používají přesný datový digest. Nasadit stejných pět Functions,
   znovu ověřit zdroje a doběhnutí revizí. Sestavit a ověřit DEV web s
   `--archive --business-identity=active`, potom nasadit pouze DEV Hosting.
   Vydané opravy polohy, 48 hodin, prémium a kvóty poboček se zachovávají.
8. Dokončit společný ruční pilot na existujícím pilotním profilu: odmítnutí
   kolidující identity, změna pouze oficiálního názvu a návrat k původnímu.
   Serverově ověřit audit a opakování. Zkontrolovat pauzu, kompatibilní rollback
   a návrat otevřeného klienta. Předchozí pobočkové testy se neopakují.

Předběžný digest v `paused` může předcházet čerstvému datovému plánu: review
je zastavené a nové opravy vypnuté. Převzetí používá pouze čerstvý odsouhlasený
datový digest; active/rollback Functions a control se na něm musí shodovat.
Provozní nástroj při každém zapisujícím kroku znovu ověří oprávnění, přesné CI
a shodu skutečného pozastaveného nasazení s uloženým důkazem.

## Nasazované komponenty

| Function | Změna | Meze |
|---|---|---|
| correctBusinessIdentity | nová callable | Node22, europe-west3, CPU1, min0/max1, concurrency1, 256 MiB, 15 s |
| reviewBusinessApplication | claimy, doložený původ a pauza | stejné, 15 s |
| cleanupOperationReceipts | zachování původních potvrzení | stejné, 60 s |
| accountDeletionRequestCreatedDev | kompatibilní konečný purge | stejné, 60 s |
| resumeAccountDeletionJobsDev | kompatibilní restart purge | stejné, 60 s |

Nové indexy, TTL, plánovače, limity, tarify ani role nevznikají. Storage Rules
a všechny nesouvisející Functions se porovnávají proti baseline. Firestore Rules
mají kontrolovaný zdroj, zachovají přístup k pobočkám a zakážou klientské
čtení/zápis soukromých claimů/controlu i přepis chráněných polí identity.

## Nástroje a návrat

`tools/business_identity_dev.mjs` nabízí pouze explicitní příkazy `baseline`,
`plan`, `artifact`, `verify`, `apply`, `audit` a `activate-control`. Vyžaduje
DEV, přesné úplné CI, výstup v ignorovaném build/ a u zápisu také
`--confirm-project shoutout-dev-46c81 --approved-digest …`.
`--paused-proof` je skutečně ověřený zdroj, Rules, HTTP ochrany a doběhnutí revizí.
Nástroj sám nespouští Firebase deploy, Auth mutace, reset kvót nebo automatický úklid.

Webové fáze jsou `--business-identity=off|paused|active|rollback`; jsou povolené
jen pro DEV s `--archive`. Stejná fáze musí být i v predeploy ověření buildu.
Rollback zachová nové čtení identity, claimy, cleanup a potvrzení hotových oprav,
ale schová klientskou opravu a serverem odmítne novou nepotvrzenou změnu.
Control se nemaže. Návrat na starý server bez podpory nových vazeb není přípustný.

## Místní kontrolní bod před nasazením

Schváleno 13.12.2026. Implementace je místně připravená. Společná sada prošla
109/109 Business/Rules testů včetně 18 nových migračních případů a konečného
purge obou typů původu. Prošlo 985/985 nástrojových testů; po závěrečném
doplnění ověřování zdrojových ZIPů, Rules, triggerů, HTTP a revizí prošla
cílená sada13/13. ESLint a dokumentace jsou čisté. Nová autorizace používá
jen podmnožinu již udělených přihlašovacích scopes stávajícího Firebase CLI.

Při místním vývoji byla opravená kolize názvu pomocné proměnné a fixture
účtového purge dostala platnou vlastní rezervaci přezdívky; původní retenční
kontroly se neoslabovaly. Vadný čas dokladu zachytila jednotková regrese a
validace byla zpřesněná. Všechny výsledky jsou pouze místní, záměrně oddělené
od následujícího úplného CI přesného zdroje.

První zdroj d0e8182 byl odeslán do CI. Před nasazením byla při další revizi
odstraněná zbytečná kopie e-mailu operátora z dlouhodobého controlu; digest plánu
a nová OAuth kontrola zachovávají vazbu na stejného aktéra. Regrese výslovně
ověřuje absenci této kopie. První běh CI se pro novější opravený zdroj nepoužije.

V tomto místním kontrolním bodu živé zápisy, nasazení a klientská akceptace
ještě neproběhly. Následující výsledek zaznamenává skutečně provedený přechod;
připravený kód sám nezavírá Business milník ani startovní bránu MVP.

<a id="presne-ci-a-oprava-prihlasovaci-hranice"></a>

### Přesné CI a oprava přihlašovací hranice

Zdroj **747d2c5c9ad184cc5deaa53025e218567e6b4e89** má
[úspěšné úplné CI49049611630](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49049611630),
včetně109 Business/Rules testů. První čtecí příkaz se přesto zastavil před
inventurou: připnuté Firebase CLI řadí předaný seznam scopes na místě, ale
operátor předával zmrazenou politiku. Nevznikl baseline, nasazení ani datový
zápis. Operátor nyní předává samostatnou měnitelnou kopii pro každé volání;
politika oprávnění zůstává neměnná. Regrese ověřuje řazení, oddělení souběžných
volání a zachování politiky, celá cílená sada10/10 prošla.

Čtecí diagnostika opravené hranice potvrdila skutečnou Google/IAM autoritu,
37 Functions a oba zdrojové profily; Firebase/Auth zápisy0/0. Diagnostické
výstupy jsou označené jako nevydané a nenahrazují čerstvý plán po úplném CI.
Před nasazením muselo projít vlastní úplné CI opraveného zdroje; jeho úspěch
a navazující živé výsledky jsou níže.

<a id="dev-result"></a>

## DEV výsledek 13. prosince 2026

Zdroj **c51fe72f5fe40566f0c7db8afd93f5207c0a22e2** má
[úspěšné úplné CI49052966778](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49052966778).
Obsahuje987 nástrojových a109 společných Business/Rules testů, analýzu,
klientské/prohlížečové regrese, transakční, retenční a Storage sady i build.
Cílená oprava přihlašovací hranice prošla10/10 testy a skutečnou Google/IAM
kontrolou před nasazením. Všechny nasazované zdroje zůstaly v čisté samostatné
kopii tohoto přesného commitu; produkce/main/tagy se neměnily.

### Data a zachování původu

Čerstvý plán v ověřené pauze měl digest
`ff112a1fa03c90a9a25d825790b30dd102f29ad91e7c93a0c9e1265a1b2c5c31`.
Převzaté jsou právě oba schválené testovací profily. Integrační seed zachoval
původní profil i žádost s opačným pořadím7,301 ms; nový technický audit
nevydává převzetí za staré administrátorské schválení. U původního pilotního
profilu se změnilo pouze současné syntetické registrační číslo a přidaly se
vazby identity; původní žádost a její číslo/země/název/audit se nepřepsaly.

Celkem10 zápisů:2 claimy,2 aktualizace profilu,2 technické audity,2 potvrzení,
vytvoření controlu a jeho následná auditovaná aktivace. Nezávislý transakční
audit potvrdil2 profily/2 claimy a přesné inkarnace. Control je active,
coverageAudited=true; jeho coverage digest je
`49241e55fd681d9f34eddb454211b123e5f8ec9d3a5f21e059175845aed2abf6`.

Závěrečné čtení potvrdilo všech41 chráněných zdrojových záznamů, nezměněná
ostatní profilová pole, původní createTime i autorské vazby, pobočky/prémium,
kvóty,3 původní žádosti o smazání a2 Business žádosti. Dvě potvrzení mají
expiresAt přesně createdAt+7 dní a skutečného ověřeného technického aktéra.
Control neobsahuje další kopii jeho e-mailu. Inventura má2 already-bound,
0 kolizí/blocked/osiřelých rolí, žádostí nebo claimů. Auth zápisy0; žádný nový
účet, Shout, komentář, hlášení, pobočka ani reset kvóty nevznikly.

### Nasazení a skutečné důkazy

| Function | Aktivní revize |
|---|---|
| reviewBusinessApplication | reviewbusinessapplication-00005-fat |
| correctBusinessIdentity | correctbusinessidentity-00002-qet |
| cleanupOperationReceipts | cleanupoperationreceipts-00019-xer |
| accountDeletionRequestCreatedDev | accountdeletionrequestcreateddev-00024-nuq |
| resumeAccountDeletionJobsDev | resumeaccountdeletionjobsdev-00026-zil |

Všech pět má Node22/europe-west3/CPU1/min0/max1/concurrency1/256 MiB;
callables15s, údržba/workery60s. Paused i active fáze mají skutečné ZIPové
hashe, entrypointy/triggery,401/UNAUTHENTICATED ochrany obou callables a100%
traffic na nové revizi. Všechny předchozí revize mají doložené RETIRED;
pouhé čekání nebo nepřítomnost provozních metrik se za důkaz nepoužilo.
Ostatních33 Functions a stávající IAM/Secret vazby se zachovaly; nová callable
má stejný invokační profil jako review. Oba původní minutové plánovače,
indexy/TTL, Storage Rules a retenční lhůty se neměnily.

Firestore Rules jsou **0476469f-e83d-46a6-9124-1d2cb0f69a22**, přesně9 přidaných
řádků soukromých deny bloků; zdrojový SHA256
`1bcd7577fe07d040a17f71e980c24faedef40ce7a686813dbd61148bd16f5b74`.
Storage zůstaly **012b8e9c-e015-4a63-afac-fe092766a520**.
DEV Hosting **d7a59ef39b686f3b**: všech68 veřejných souborů na web.app a4
kritické na firebaseapp.com souhlasí s přesným release buildem. Interní
`.last_build_id` je dle Hosting ignore nepublikovaný; jeho SPA fallback není
vydávaný za hashovou shodu. Veřejná konfigurace přesně souhlasí s buildem,
claims i corrections jsou true. Následné čtení všech serverových vrstev
potvrdilo, že Hosting rollout je nezměnil.

Podrobné místní důkazy jsou v čisté release kopii
`build/releases/business-identity-c51fe72/build/identity-ops/`: původní/paused
plány, manifesty, paused-proof, adoption, audit, control-active, active-proof,
web-proof a data-final-proof. Obsahují skutečné stavy a hashe; nejsou součástí
veřejného webu ani nahrazené odhadem.

### Skutečná zastavení a bezpečné pokračování

1. Připnuté Firebase CLI mutovalo neměnné scopes. Oprava kopie je součástí
   c51fe72 a jeho vlastního úplného CI; dřívější zdroj se k rolloutům nepoužil.
2. CLI při nasazení plánovaného resume workeru vynechalo původní explicitní
   FUNCTION_SIGNATURE_TYPE=http, protože HTTP je výchozí. Byla obnovená jen
   tato původní runtime hodnota, jednorázovým úzce maskovaným API update
   po kontrole skutečného targetu/revize/env/aktéra; ostatní hodnoty, zdroj
   a prostředky zůstaly. U paused i active jsou uložené intent/ack/complete.
   Teprve potom prošla nezměněná přísná verifikace.
3. Google API při opakovaném čtení vracelo stejné Eventarc eventFilters
   v jiném pořadí. Současný operátor porovnává i toto pořadí, a proto bezpečně
   zastavil po vytvoření building controlu, před první změnou profilu.
   Čtení potvrdilo0 claimů a stejné hodnoty/operator/database/document.
   Pokračoval přesně původní plán/klíč a všechny stejné kontroly, bez resetu
   controlu, posunutí lhůty či obejití autorizace. Audit prošel; stejný
   neškodný rozdíl jednou zastavil také aktivaci, která pak původním
   idempotentním příkazem prošla. Žádné částečné profilové změny nebo duplicity.

Nezbytné kontroly nebyly oslabené. Po MVP evidujeme neblokující sjednocení
pořadí této množiny API filtrů v provozním operátoru, se zachováním všech
hodnot/duplicitních chyb a regrese proti skutečné konfiguraci. Aplikační
runtime tento cloudový komparátor nepoužívá. Není důvod kvůli tomu měnit
schválené aplikační pravidlo nebo obnovovat kapacitní kampaně.

<a id="remaining-client-pilot"></a>

## Původní plán společného klientského pilotu

Následující seznam je původní plán již schváleného pilotu pod **TestAdmin**
na [DEV c51fe72](https://shoutout-dev-46c81.web.app/?mvp=c51fe72).
Aktuální klientské i serverové výsledky jsou v průběhu níže. Pauza, kompatibilní
rollback, obnova aktivního serveru/webu i původní čekající požadavek otevřeného
klienta jsou dokončené. Neopakovat již potvrzené změny názvu.

1. Otevření současné identity existující firmy MVP Business 926a31d2.
2. Odmítnutí kolidující země/čísla druhého stávajícího Business profilu,
   bez změny profilu. Přesné údaje před testem znovu přečíst; žádné nové firmy.
3. Změnu pouze oficiálního názvu na kontrolní název a vrácení původního názvu,
   s povinným důvodem. Veřejný název, země, číslo, pobočky a prémium neměnit.
4. Pauzu, kompatibilní rollback a návrat otevřeného klienta, se zachováním
   claimů/controlu/čtení/purge a bezpečného potvrzení původního požadavku.
   Před každou živou fází čerstvý baseline/artefakt/CI a skutečné source/drain
   důkazy; zachovat původní explicitní HTTP profil resume workeru.
5. Serverový audit obou úspěšných oprav, jednu revizi na operaci, původní
   žádost a přesné časy/role/nároky/kvóty; konečný aktivní stav DEV.

Pilot je již schválený a nevyžaduje nový běžný rolloutový souhlas. Jeho
klientská akceptace je doložená v závěru níže; celý Business milník ani startovní
brána se tímto dílčím pilotem neuzavírají. Nové Auth či obsahové fixture a reset kvót
nejsou součástí testu. Předchozí pobočkové testy se neopakují.

<a id="client-pilot-progress"></a>

## Průběh klientského pilotu 13. prosince

Uživatel potvrdil konkrétní odmítnutí duplicity a zachovaný formulář. Čtení
potvrdilo oba profily/claimy beze změny a0 korekčních auditů. Běžné čtecí
sync čítače referenčního účtu se mezitím normálně posouvaly; nejde o změnu
identity či publikačních kvót ani o reset. Následně pod skutečným TestAdmin
(it_admin,úroveň5) provedl změnu pouze oficiálního názvu na kontrolní název
a jeho vrácení. Server potvrdil právě revize1 a2, dva atomické audity/receipts,
původních7 dní, nezměněný klíč/claim a přesný vznik profilu. Původní žádost,
role, schvalovací audit, pobočky/prémium a všech18 chráněných cílových záznamů
zůstaly beze změny. Firma je opět MVP Business 926a31d2; země/číslo se nezměnily.

Pro otevřený klientský průchod byly z čerstvého baseline sestavené a nasazené
pouze již schválené paused artefakty c51fe72/CI49052966778. Původní explicitní
HTTP profil resume workeru je zachovaný. Striktní verifikace prošla po jednom
čistě čtecím opakování kvůli známému neřazenému seznamu API filtrů; podmínky
se neoslabovaly. Digest paused důkazu je
`85f577acf142b5620a89f68cda91e009b2e72b57053f88f6157b07380d62da2e`.

| Function | Dočasná paused revize |
|---|---|
| reviewBusinessApplication | reviewbusinessapplication-00006-zev |
| correctBusinessIdentity | correctbusinessidentity-00003-moy |
| cleanupOperationReceipts | cleanupoperationreceipts-00020-jos |
| accountDeletionRequestCreatedDev | accountdeletionrequestcreateddev-00025-tap |
| resumeAccountDeletionJobsDev | resumeaccountdeletionjobsdev-00028-pin |

Zdroje/entrypointy/triggery, prostředky,401 ochrany a RETIRED staré revize
jsou ověřené. Hosting d7a59ef39b686f3b, Rules, oba joby a ostatních33 Functions
zůstaly zachované. Control se nemaže ani nevrací do building: zůstává
active/coverageAudited. Následné čtení potvrdilo původní název, revizi2,
právě2 audity a žádnou další změnu profilu po návratu názvu.

Další uživatelský požadavek použil stejnou kolidující zemi/číslo, nikoli novou
úspěšnou opravu názvu. Uživatel potvrdil očekávanou hlášku nejasného výsledku
při pauze. Čtení ve12:10 UTC potvrdilo původní název/revizi2, právě2 korekční
audity a2 potvrzení s nezměněnými lhůtami, claim i18 chráněných záznamů beze změny.
Původní první karta zůstává s čekajícím požadavkem, bez obnovení či opakování.

Následně proběhl kompatibilní rollback pěti Functions ze stejného c51fe72
a CI49052966778. Explicitní HTTP signature resume workeru je zachovaná.
Striktní důkaz skutečných ZIPů, prostředků, Rules,401 ochran a RETIRED revizí má
digest `88236e0e7cd2f3ce0284281672eb081486538320cf4e7073a45d8cf12aa45983`.
Po diagnostice nezměněných API filtrů prošel druhý čistě čtecí opakovaný pokus;
kontroly se neoslabovaly. Nasazený rollback web má Hosting **f5e706e5ce346293**:
ověřeno všech68 veřejných souborů a4 na alternativní doméně, přesná konfigurace
claims=true/corrections=false a zachování celé serverové konfigurace.
Zůstává38 ACTIVE Functions, původní Rules/job/prostředky a control active.

Uživatel ve druhé kartě potvrdil chybějící tlačítko opravy návratového webu.
Původní první karta zůstala otevřená s čekajícím požadavkem.

<a id="active-restoration-proof"></a>

### Obnovení aktivního DEV po kompatibilním návratu

Čerstvý baseline před návratem active měl digest
`4903ff0cb78ab1da5f23fa904d033c2cf24998c8539214a0d23673db3a7d5f47`;
celá konfigurace odpovídala důkazu rollback webu. Aktivační artefakt má digest
`b990944ed366f8ca230c2ef19542afd9c7db59e78d6e4e578dd0215409843b5e`.
Po novém ověření čistého c51fe72/úplného CI49052966778 bylo nasazených právě5
Functions. Explicitní HTTP signature resume workeru je zachovaná; striktní
zdrojový/provozní důkaz prošel bez opakování, digest
`24c669deff18f36e33f2a953f5b449c74a3793e60404746717c1549f21101f77`.

| Function | Obnovená active revize |
|---|---|
| reviewBusinessApplication | reviewbusinessapplication-00008-gaz |
| correctBusinessIdentity | correctbusinessidentity-00005-tif |
| cleanupOperationReceipts | cleanupoperationreceipts-00022-cuj |
| accountDeletionRequestCreatedDev | accountdeletionrequestcreateddev-00027-xeg |
| resumeAccountDeletionJobsDev | resumeaccountdeletionjobsdev-00032-niy |

Skutečné ZIPy, prostředky, entrypointy/triggery,401 ochrany, Rules/IAM a RETIRED
předchozí revize jsou ověřené. Původní oba joby i ostatních33 Functions zůstaly.
Obnovený web ze stejného přesného zdroje má Hosting **00bd486390eb9de6**: všech68
veřejných souborů a4 na alternativní doméně odpovídá hashům; přesná konfigurace
claims=true/corrections=true a celá serverová konfigurace jsou zachované.

Transakční čtení před opakováním potvrdilo původní název/revizi2,2 profily/claimy,
právě2 korekční audity/potvrzení s nezměněnými7 dny a všech18 chráněných cílových
záznamů. SDK updateTime profilu stále odpovídá atomickému potvrzení druhé opravy;
od té doby nevznikla další změna. Nové Auth účty ani obsah nevznikly.

Uživatel potvrdil přesnou hlášku duplicity po jediném opakování původního
čekajícího požadavku v neobnovené první kartě. Výsledek a závěrečné čtení jsou níže.

Místní průběžné důkazy: manual-collision, manual-name-change, manual-name-restore
a client-pilot/before-pause, paused-manifest, paused-proof, paused-data-proof
v identity-ops vydávané kopie. Navazují paused-client-result, before-rollback,
rollback-manifest, rollback-proof, rollback-web-proof a signature-rollback
intent/ack/complete; dále rollback-client-confirmed, before-final-active,
final-active-manifest/proof/web-proof, final-data-before-retry a signature-final-active
intent/ack/complete. Nejsou součástí veřejného webu.

<a id="client-pilot-complete"></a>

## DEV klientský pilot identity dokončený

Vlastník13.12. potvrdil přesnou hlášku „Pro tuto zemi a registrační číslo již
existuje Business účet…“ po opakování původního čekajícího požadavku v první
neobnovené kartě. Závěrečné transakční čtení13.12. v18:22 SEČ potvrdilo:

- Původní název MVP Business 926a31d2, zemi CZ, číslo MVP-926A31D2 a revizi2.
- Právě2 profily/claimy a právě2 úspěšné korekční audity/potvrzení. Odmítnutí
  nevytvořilo třetí opravu; SDK updateTime profilu je stále commit druhé opravy.
- Všech18 chráněných cílových záznamů, původní žádost, schválení, role,
  inkarnace, pobočky/prémium a kvóty beze změny.
- Neměnné audity/potvrzení s expiresAt přesně createdAt+7 dní; opakování lhůtu
  neprodloužilo. Control zůstává active/coverageAudited a claimy se neobnovovaly.
- Závěrečná kontrola neměla žádné datové ani Auth zápisy. Nové účty ani obsah
  nebyly pro tento identitní pilot potřebné; technické doklady se nemažou.

Místní důkazy jsou client-pilot/final-data-after-retry.json a navazující
final-accepted-cloud-proof.json ve vydávané kopii. Poslední cloudová inventura
potvrdila shodu Hostingu, všech Functions, Rules a obou jobů s obnovením.
Runtime zůstává c51fe72/úplné CI49052966778, aktivní Hosting00bd486390eb9de6,
claimy i opravy zapnuté,5 vybraných Functions active a všech38 ACTIVE.
Zdrojové ZIPy, prostředky, Rules/IAM,401 ochrany, RETIRED předchozí revize
a68+4 veřejných hashů jsou doložené obnovením výše. Další rollout se kvůli
samotnému zapsání výsledku neprovádí; dokumentační commit není runtime zdroj.

Tento konkrétní DEV pilot je uzavřený: duplicita, oprava/vrácení názvu, pauza,
kompatibilní web a návrat otevřeného klienta s původním požadavkem. Formulář lze
zavřít přes Zpět a druhou testovací kartu zavřít. Další ruční test ani datový
úklid identity nezbývá. Reset kvót, nové fixture, produkce/main/tagy a obnovení
zrušené kapacitní kampaně nejsou součástí dokončení.

Úspěšný receipt replay po ztraceném ACK není tímto odmítnutým požadavkem
vydávaný za živě ověřený; má automatické regresní důkazy. Celková Business
kritéria pro veřejný web, přiměřený postup ruční kontroly a řešení sporů,
společná regrese a produkční akceptace zůstávají samostatně otevřené. Proto se
nezavírá celé business-endtoend ani business-endtoend-accept a váhy se nemění.
Další práce je jejich souhrnná kontrola a konkrétní návrh zbývajícího balíku;
již přijaté logo, pobočkové a identitní piloty se neopakují.
