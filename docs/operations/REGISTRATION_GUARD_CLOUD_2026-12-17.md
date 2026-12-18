# Registrace – cloudové adaptéry a oddělený vstup

[Stav](../PROJECT_STATUS.md) · [Priority](../TODO.md) ·
[Schválený rozsah](REGISTRATION_GUARD_WINDOW_LOCAL_2026-12-17.md#navazující-společná-cloudová-kompletace--návrh)

## Hranice balíku

Vlastník17.12. schválil společnou implementaci, testy, revizi, commit/push,
úplné CI a následnou **čtecí** inventuru pouze `shoutout-dev-46c81` /
`696035472864`. Tento balík neschvaluje živý klíč, IAM, databázové zápisy,
Auth účty, nasazení ani ENFORCE. Google/Apple zůstávají po MVP. Původní
STOP/claim a jejich historie se neotevírají.

## Připravený kód

- `registration_guard_entry.js` je samostatný výchozí vynechaný HTTPS export,
  mimo běžný content/účtový artefakt. SDK discovery nečte `.value()`,
  neinicializuje Admin aplikaci a nevytváří blocking trigger. Aktivní režim
  teprve při prvním požadavku načte kanonický base64 klíč32B a vytvoří
  stávající podepsaný SDK handler. Neověřená obálka se nestává oprávněním.
- `registration_guard_configuration.js` validuje přesný DEV profil, scope,
  důkaz plánu/zdroje, runtime účet/inkarnaci a konkrétní číselnou verzi klíče.
  Konfigurace se dodá až odvozeným prostředím; nevzniká cyklus digestu plánu
  závislého na vlastním commitu. Údržba má samostatný vypnutý přepínač.
- `registration_guard_cloud.mjs` čte skutečná metadata Function, prostředky,
  celou runtime politiku, servisní účet a jeho uniqueId, metadata verze
  klíče a Cloud Run invoker politiku. Stahuje konkrétní verzovaný zdrojový
  ZIP z doložené provenance a ověřuje všechny bajty/sadu souborů. Žádné
  `versions:access`, tokeny ani hodnoty klíče. Cizí projekt, scope, zdroj,
  další modul, preload nebo změněné prostředky nejsou hotový stage.
- Instalační port používá skutečné transakční jádro. Nová volitelná kontrola
  rozliší prázdný scope od osiřelých či neodpovídajících záznamů; nic
  nepřepíše. Předem odmítnutá autorizace je prokazatelně neodeslaná,
  nejistá chyba po transakci zůstane k vyrovnání čtením.
- `registration_guard_cloud_transport.mjs` používá existující ověřený CLI
  OAuth účet. Výchozí živá továrna je pouze čtecí. Povolené trasy jsou
  přesné a jen DEV; Run/Storage reference získá z důvěryhodné odpovědi
  Functions. Odmítá přesměrování, staré hodiny, velké odpovědi, secret-value
  endpointy a jiné projekty. Inventura ukládá jen omezená metadata a otisky,
  nikoli libovolné prostředí, kontakty nebo provider secrets.

## Selektivní příprava a návrat

`registration_guard_deployment.mjs` znovu používá stávající builder.
Základní kandidát obsahuje9 statických souborů; odvozený nasazovací balík
přidá pouze projektový `.env`. Přesný selektor je
`functions:registration-guard:registrationCreateGuardDev`, samostatný
codebase `registration-guard`. Zůstává Node22/europe-west3/CPU1/min0/max1/
concurrency1/256MiB/7s, bez nového plánovače. Klíč je referencovaný, nikoli
uložený v souboru; `FIREBASE_SECRET_REF_…=název:verze` připíná konkrétní
verzi v používaném CLI15.31.0. Lokální test používá skutečný CLI ZIP builder
i skutečné zpracování secret bindingu, nikoli jen napodobený archiv.

Výchozí deploy port odmítne mutaci před spuštěním CLI. Aktivní port potřebuje
výslovné apply a autorizační kontrolu operátoru, hotové závislosti a platné
časové okno. Po spuštění CLI je chyba nejistá, bez automatického opakování.
Odstranění má jediný přesný název/region/projekt. Funkce se sama nepřipojuje
k Auth; připojení/odpojení zůstává samostatný chráněný PATCH.

Příprava údržby zachová stávající SHOUTOUT volby, připnuté secret reference,
prostředky a codebase obou existujících účtových workerů. Nevydává nový
request host v jejich artefaktu. Zdroje i příslušné provozní metadata musí
před případným živým přechodem projít přesným release plánem a kontrolou.

Odpojení vlastního přesného Auth URI funguje i při nedostupném Firestore,
Storage či secret metadatech. Pozorování těchto prostředků je výslovně
**neprovedené**, nikoli označené za prázdné/ověřené. Tato větev smí pouze
odpojit vlastní Auth hook, zachová ostatní triggery a čerstvě porovná Auth
konfiguraci. Nevyřídí nejasný stage/DB zápis a nedovolí arm či odstranění
prostředků. Pro jejich úklid je stále povinná úplná inventura. Místní zámek
nevylučuje cizí konzolový zápis; administrativně výhradní okno není Auth CAS.

## Místní ověření

Prošlo91 cílených testů běhu, metadat, skutečného ZIP/CLI, přechodu, zámků
a Git/CI brány. Skutečný SDK loader prošel vypnutý i zapnutý cold discovery
bez čtení klíče/DB aplikace. Emulátor provedl16 případů včetně skutečného
DEV-svázaného instalačního portu proti výslovně místnímu Firestore, ztracené
ACK, osiřelého stavu a Rules soukromí; žádné živé databázové volání.

Širší místní sada1172 nástrojových testů prošla před posledními dvěma
regresemi Auth-only návratu; finální cílené kontroly je zahrnují. Skutečný
loopback HTTP přijal jeden PATCH, ztratil odpověď a následující krok pouze
potvrdil výsledek čtením, bez druhého PATCH. Prošlo344
provedených Functions testů,1100 bez emulátoru výslovně přeskočených a lint.
Samostatně prošlo19+14 skutečných Chrome scénářů se SDK12.19.0 nad
simulovanými RPC, bez živého Auth/assessment. První sandboxový pokus Chrome
skončil před výsledkem; izolované spuštění poté prošlo. Emulátor používá
oddělenou místní konfiguraci CLI; běžný CLI config se neměnil.

Úplné CI a skutečná čtecí inventura jsou doložené níže. Není provedeno
živé připojení, studený cloudový start ani skutečná
Identity Platform chybová obálka. Dokončení kódu není živá akceptace;
celé kritérium registrace/ENFORCE a jeho váhy zůstávají otevřené.

<a id="ci-result"></a>

## Úplné CI a skutečný zdrojový důkaz

Zdroj **5366e9a23331bc8c294f2f7c704b2d9ebbec70b3** je commitnutý/pushnutý ve
větvi `feature/registration-guard-cloud`.
[Úplné CI50174444231](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50174444231)
skončilo **success**, bez opakování. Skutečná release brána znovu ověřila
head SHA, workflow a všech29 předepsaných kontrol včetně buildu. Finální
tools sada1174 testů a19+14 Chrome scénářů prošla; tools111s v původním120s.
CI limity ani workflow se neměnily.

Potom brána na čistém přesném zdroji ověřila9 statických souborů kandidáta,
18 operátorských zdrojů a shodný offline návratový otisk. Skutečný CLI
packager ověřil všech10 souborů odvozeného ZIPu. Otisk artefaktu:
`eed42711263838a0b6fb855bf2e2506f1ed43e3d5853455105a07ec61e4881c6`.
Otisk operátora:
`6fc3a6084fffab428986412ee4a03891512ac40dbd62953541fb04e1b1a6ab2e`.
Privátní důkaz je `build/registration-cloud-real-release-proof.json`.
Inventurní vstup i runtime kontext tohoto zdrojového testu byly výslovně
syntetické; plán se neuložil, okno nevzniklo a nebyl proveden cloudový zápis.

<a id="read-only-dev"></a>

## Skutečná čtecí inventura DEV

Po výše uvedeném CI a zdrojové kontrole proběhlo18.12.2026 v **00:06:39 SEČ**
(17.12.23:06:39 UTC) skutečné čtení přes schválenou CLI identitu:

- Přesný projekt `shoutout-dev-46c81` / `696035472864`,38 Functions, všechny
  ACTIVE. Registrační endpoint ani `SHOUTOUT_REGISTRATION_GUARD_KEY` neexistují.
- IAM list obsahuje3 běžné servisní účty, všechny aktivní. Navrhovaný
  samostatný registrační runtime účet dosud neexistuje.
- Oba účtové workery jsou Node22/CPU1/256Mi/min0/max1/concurrency1/60s,
  pod původní compute identitou. Revize jsou `accountdeletionrequestcreateddev-00027-xeg`
  a `resumeaccountdeletionjobsdev-00032-niy`. Nový runtime účet se na ně nepřevádí.
- Auth je IDENTITY_PLATFORM, email režim OFF, App Check Auth OFF, beforeCreate
  hook chybí. Aktivní poskytovatelé jsou password/Google; seznam je úplný.
  Tenant stav je doložené `disabled-unlisted`, počet **neznámý**, nikoli nula.

Privátní omezená metadata: `build/registration-cloud-readiness-2026-12-18.json`.
Nečetly se hodnoty secretů ani seznam/údaje Auth uživatelů. Žádné vytvoření
klíče, IAM změna, instalace scope, Auth PATCH, nasazení nebo nový účet.
Schválený přípravný balík je tím uzavřený; živý přechod není provedený.

<a id="dev-pilot-proposal"></a>

## Další společný DEV balík – schválený rozsah

Výsledkem má být ověřená a po živé akceptaci aktivní ochrana vytváření
účtů v DEV. Nativní reCAPTCHA/App Check Auth zůstanou OFF/OFF; jejich ENFORCE
ani noví OAuth poskytovatelé nejsou součástí tohoto návrhu.

1. Doplnit řízené založení nových prostředků, skutečné CLI/SDK vazby operátoru,
   dohled nad30minutovým administrativním oknem a výslovné předání do běžného
   aktivního režimu pouze po doloženém pilotu. Toto předání v dosavadním
   operátoru ještě není implementované. Neúspěch/časový konec vede k návratu
   vlastního Auth hooku; nejisté zápisy se neopakují. Staré STOP a claimy zůstanou.
2. Založit jediný účet
   `shoutout-registration-guard@shoutout-dev-46c81.iam.gserviceaccount.com`.
   Navrhovaná vlastní Cloud IAM role `shoutoutRegistrationGuardRuntime`
   obsahuje jen `datastore.databases.get`, `datastore.entities.get`,
   `datastore.entities.create`, `datastore.entities.update`, potřebné pro
   použité dokumentové transakce. Bez delete/list/index/admin oprávnění.
   Vazba se omezí podmínkou na výchozí databázi tohoto projektu. Jde o
   Cloud IAM, nikoli novou aplikační roli. Podmínka omezuje databázi, nikoli
   jednotlivou kolekci; cestu scope vynucuje kód.
   [Metody a oprávnění](https://docs.cloud.google.com/firestore/native/docs/security/iam),
   [databázová IAM podmínka](https://firebase.google.com/docs/firestore/manage-databases#configure-per-database-access-permissions).
3. Vytvořit jediný `SHOUTOUT_REGISTRATION_GUARD_KEY`, novou32B náhodnou hodnotu
   uloženou jako base64, s replikou v europe-west3 a připnutou verzí.
   `secretAccessor` jen novému runtime účtu na tomto secretu. Případné chybějící
   `serviceAccountUser` pro nasazujícího aktéra jen na tomto novém účtu.
   Žádný privátní JSON klíč, kopie jiných DEV secrets ani záznam hodnoty v Git/logu.
4. Po cílených testech, revizi, společném commitu/pushi a úplném CI přesných
   zdrojů jen v DEV nasadit jednu novou `registrationCreateGuardDev`
   (Node22/europe-west3/CPU1/min0/max1/concurrency1/256MiB/7s), aktualizovat
   `accountDeletionRequestCreatedDev` a `resumeAccountDeletionJobsDev` se
   zachováním jejich60s/prostředků, identit a plánovačů a kompatibilní DEV web.
   HTTPS invoker bude veřejný jen na novém endpointu; přístup k operaci nadále
   ověřuje podepsaná SDK obálka. Před připojením doložit zdroj/prostředky,
   doběhnutí starých workerů a zapojení omezeného čištění.
5. Použít kandidátní pravidla:100 nových create rezervací za pevnou UTC hodinu
   společně,10 za hodinu/IP, sdílené pro password/Google; běžné přihlášení
   tato create kvóta neomezuje. NAT sdílí IP strop. HMAC/IP a receipt doklady
   jsou způsobilé k úklidu po2h, událost nejvýše15min, skew30s, vnitřní
   rozpočet4s. Nový scope se instaluje atomicky; žádné resetování starých kvót.
   Zdravá první rezervace používá4 dokumentová čtení a3 zápisy před případným
   transakčním opakováním; nejde o měření účtu ani tvrdý finanční strop.
6. Živý pilot až při dostupném klientu: nejvýše2 nové dočasné účty skutečnou
   registrací (osobní/Business), ověření e-mailů, reset osobního hesla,
   přihlášení/odhlášení a vlastní smazání/zrušení žádosti. Jedno odmítnutí při
   pauze nevytvoří účet a ověří skutečnou limitní obálku bez výroby dalších
   identit. Žádné Shouty, umělé naplnění či nulování kvóty, automatická právní
   potvrzení nebo administrátorské ověření e-mailu. Plný IP/globální strop
   zůstává doložený emulátorem, nikoli záměrnou výrobou11 živých účtů.
7. Při úspěchu a akceptaci předat ověřený scope do aktivního DEV režimu,
   s doloženým běžným minutovým čištěním a připraveným bezpečným odpojením.
   Při neúspěchu obnovit původní Auth konfiguraci a uklidit pouze nové
   prostředky podle plánu. Testovací účty se odstraní vlastní cestou;
   jejich běžné právní/účtové termíny a technická potvrzení se nezkracují.

Přípravu, testy a zřizovací část provést autonomně; čerstvý časovaný plán
a připojení hooku až při připraveném klientu. Ruční průchod seskupit na konec.
Žádné změny původních uživatelů/obsahu, Rules, indexů/TTL, nového Scheduleru,
ostatních Functions, aplikačních rolí, produkce, main nebo tagů. Zachovat
dosavadní provozní rozpočet; rozpočtové upozornění není tvrdý strop.

Vlastník18.12.2026 celý navazující balík výslovně schválil a následně potvrdil
pokračování. [Provedení a důkazy](REGISTRATION_GUARD_DEV_2026-12-18.md) oddělují
místní přípravu, zřízení prostředků a skutečnou aktivaci. Časované okno ani
Auth hook se neotevírají bez připraveného klientu.

Podklady: [Function/BuildConfig/ServiceConfig API](https://docs.cloud.google.com/functions/docs/reference/rest/v2/projects.locations.functions)
pro pole ověřovaná sběračem;
[Firebase runtime konfigurace](https://firebase.google.com/docs/functions/config-env?gen=2nd)
pro oddělení discovery a použití hodnot. Verze secret bindingu je navíc
doložená skutečným instalovaným CLI a jeho místním testem.
