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

Úplné CI přesného uloženého zdroje a následná skutečná čtecí inventura zatím
čekají. Není provedeno živé připojení, studený cloudový start ani skutečná
Identity Platform chybová obálka. Dokončení kódu není živá akceptace;
celé kritérium registrace/ENFORCE a jeho váhy zůstávají otevřené.

## Další výstup balíku

Po úplném CI doložit skutečný DEV počet/verze Functions, runtime identity,
Auth/App Check a přítomnost/nepřítomnost kandidátního klíče. Z těchto čtení
teprve odvodit konkrétní nový živý návrh: nový scope/okno, přesné IAM a klíč,
nasazovací selektory, údržba, návrat a malý pilot. Nic z toho se tímto
dokumentem živě nezapíná.

Podklady: [Function/BuildConfig/ServiceConfig API](https://docs.cloud.google.com/functions/docs/reference/rest/v2/projects.locations.functions)
pro pole ověřovaná sběračem;
[Firebase runtime konfigurace](https://firebase.google.com/docs/functions/config-env?gen=2nd)
pro oddělení discovery a použití hodnot. Verze secret bindingu je navíc
doložená skutečným instalovaným CLI a jeho místním testem.
