# ShoutOut – aktuální stav pro navázání práce

Souhrn k 29. listopadu 2026. Kód a konkrétní provozní důkazy mají přednost
před historickým plánem. [Priority](TODO.md), [úplné starší checkpointy](archive/README.md),
[výsledek právě dokončené revize](operations/MVP_COMPLETED_WORK_REVIEW_2026-11-27.md).

## Další konkrétní krok

**F-03 Business logo je nasazené a serverově ověřené pouze v DEV.**
[Zdroj, kontroly, skutečné nasazení a otevřený pilot](plans/BUSINESS_LOGO_RUNTIME_READINESS.md#dev-rollout-results).
Zdroj **978bd726a1baba356c7df04406a77fee1e44ba78** má
[úspěšné úplné CI 46175782152](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46175782152).
Jeden index READY bez TTL, control active/revize2, nová updateBusinessLogo,
aktualizovaná cleanupOperationReceipts, cílené Firestore/Storage Rules a DEV web.
Skutečné ZIPy, prostředky/IAM, odstavení staré revize a všech 68 veřejných
souborů ověřené; ostatních 33 Functions a dva původní minutové joby nezměněné.
Přirozený běh 18:59 UTC: HTTP200 /0,261 s, logo checked bez dluhu/needsReview.
Před pilotem se původní profilová pole/updateTime nezměnily, 0 logo objektů, anonymní401.
**Webová oprava editoru je také nasazená pouze DEV.**
[Zdroj ec677b0 /úplné CI 46180094142 pokus 2 a skutečné nasazení](plans/BUSINESS_LOGO_RUNTIME_READINESS.md#web-editor-fix-results).
Používá webem podporované rozměrové API; Chrome editor i celá regrese prošly.
Hosting 057760114d0c94ea, všech 68 veřejných hashů ověřených; server/Rules/control
zůstaly 978bd72/active2. První CI měl ojedinělou archivní chybu; izolovaně 30/30,
místně 194/194 a opakovaný úplný běh prošly bez změny archivu; příčina není potvrzená.
**SDK/CORS oprava čtení je nasazená pouze v DEV.**
[Zdroj 454475a /úplné CI 46188150564 a skutečné ověření](plans/BUSINESS_LOGO_RUNTIME_READINESS.md#authenticated-logo-read-results).
Hosting 206868e1964b4dec; všech 68 HTTP hashů a tři soubory druhého originu
souhlasí. Bucket CORS má jen GET/dva schválené DEV originy; původní token A
revokovaný a přístup jím odmítnutý, generace/bajty zachované. App používá getBytes,
bez sdílecí URL; chyby se necachují, účty/projekty i pozdní výsledky jsou oddělené.
Serverových 35 Functions, Rules, oba joby a control active2 zůstaly 978bd72.
A je ověřené v původním pilotu (1 objekt/1 complete sedmidenní potvrzení).
**Oprava probliknutí je nasazená pouze v DEV.**
[Zdroj 74cf1af /úplné CI 46192698961 a skutečné ověření](plans/BUSINESS_LOGO_RUNTIME_READINESS.md#logo-avatar-placeholder-results).
Hosting b82a76166649355a; všech 68 HTTP hashů a tři z druhého originu souhlasí.
Načítání profilu/loga používá neutrální plochu; chyba loga nabízí opakování,
původní avatar až po odebrání loga. 24 cílených testů a šest Chrome regresí
prošly, nový úplný Linux CI dokončený v původním limitu. První nevydané CI
b2cb85f skončilo na čekání testu; pomocník opraven, žádný test přeskočený.
Čtecí důkaz bezprostředně po nasazení potvrdil původní A, 1 potvrzení a
nezměněné vrstvy; je zachovaný jako časový snapshot, ne aktuální pilotní baseline.
**Vlastník opravu přijal a provedl i návraty logo ↔ avatar.**
[Živá akceptace a přesný aktuální stav](plans/BUSINESS_LOGO_RUNTIME_READINESS.md#logo-avatar-placeholder-acceptance):
5 complete operací, každá původních 7 dní; nyní 1 zelené A se stejným obsahem,
novou cestou/generací a změněným uloženým stylem. Obě reference souhlasí.
Žádné potvrzení/kvóta/audit se nerušily. Vlastník schválil sladění přesně pěti
operací a ponechání nové sovy (owl). [Připravený navazující operátor](plans/BUSINESS_LOGO_RUNTIME_READINESS.md#pilot-reconciliation-approved)
prošel 18 nástrojovými a 26 emulátorovými testy. [CI a čtecí accept jsou hotové](plans/BUSINESS_LOGO_RUNTIME_READINESS.md#pilot-reconciliation-accepted):
81e746f /úplné CI46199090891 success, accept first/5 potvrzení/1 A, 0 cloudových zápisů.
[Fialové B je potvrzené](plans/BUSINESS_LOGO_RUNTIME_READINESS.md#pilot-b-confirmed-paused): 6 complete potvrzení/1 B,
CAS odmítnut HTTP412 beze změny generace. Control nyní paused3; čeká čtecí
kontrola klienta během pauzy, pak návrat active4 a finální odebrání B se sovou.
Pokračuje nový reconciled-pilot-state v čistém operátorovém releasu; starý manifest
zůstává historický. Potom původní CAS/pauza/návrat/úklid, celkem přesně 7
potvrzení s původními lhůtami; žádný reset, jiný avatar ani nový seed. UI oprava hotová; nové fixture/Auth/produkce/main se nemění.
Business milník/MVP nejsou celé uzavřené; soukromý stav `build/business-logo-handoff.json`.
F-05 vlastník upřesnil: firma si volí provozovnu nebo oblast působení
(i samotné město), bez dalšího ověřování. Současný výběr se nemění;
nepřipravuje se serverové dokazování adresy/přítomnosti firmy.

**Schválená oprava F-01/F-02/F-06 je hotová a ověřená v DEV.**
[Rozsah, testy, náklady a skutečné nasazení](operations/MVP_AUTHORITY_READ_FIX_2026-11-28.md).
Privilegované cizí Firestore gety používají existující eligibleModerator,
Storage support čtení odmítá aktivní ban, managed oznámení zapisuje server
a čtení starých pending autorů chrání společný dávkový helper. Vlastní stavové
čtení a readAt oznámení zachované. Zdroj ec371188b5aa82c04002b17210f11a1b265c317f
má úplné CI 46117687063 success; nasazeny pouze dvě čtecí Functions a
Firestore/Storage Rules v shoutout-dev-46c81. Skutečné zdroje a hashe Rules
ověřené, staré revize vybraných Functions odstavené. Web, ostatních 29 Functions,
prostředky, indexy, joby, klíče ani živé fixture se neměnily.

**F-04 je nasazené a automaticky ověřené v DEV.**
[Zdroje, indexy, doběhnutí, audit a skutečné běhy](plans/MODERATION_QUEUE_COMPLETENESS.md#dev-rollout-results).
Zdroj `9df1b1bddfb4a6766a41c61732e8366a7eceadd6` má
[úplné CI 46137813905 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46137813905).
Čtyři indexy READY, soukromá projekce/control active revize 4, tři nové
callables a osm aktualizovaných Functions, DEV web. Skutečné zdrojové ZIPy,
IAM/prostředky a odstavení všech předchozích revizí ověřené. Globální
metadata/důvody s filtrem místa; těla a zásahy dál chrání původní geografii.

**Klientský pilot F-04 a úklid jsou dokončené.**
[Ruční akceptace, serverová potvrzení a konečná inventura](plans/MODERATION_QUEUE_COMPLETENESS.md#dev-pilot-complete).
TestModerator ověřil stránky 50→52 bez skoku, skupinu se dvěma hlášeními,
schválení, uzavření a předání; TestAdmin dokončil eskalovaný případ.
Potvrzen filtr CZ/DE a návrat stejné otevřené karty po pauze 3 → active 4.
Vymezených 53 testovacích hlášení a 110 obsahových/archivních dokumentů
uklizeno, bez zbývajících případů/členů/rozpracovaných rozhodnutí.
Původní 1 Shout a 3 účtové žádosti mají nezměněné updateTime; všech 8
technických potvrzení zachováno do původního sedmidenního termínu.
Žádné nové Auth; Rules, prostředky a plánovače se neměnily.
F-03 a úplná společná regrese nejsou součástí uzavření F-04;
produktové upřesnění F-05 je uvedené výše.

Další stávající MVP práce: bezpečné Business logo,
geografie, produkční kapacita a provozní/startovní brána.
Nejde o nové produktové odbočky. Společná ruční regrese mvp-20 a rozhodnutí
mvp-24 zůstávají otevřené; známé vady mají přednost před dalším ručním pilotem.

<a id="posledni-overene-nasazeni"></a>

## Poslední ověřené nasazení

| Vrstva | Ověřený DEV stav, kontrola po opravě 28.11.2026 |
|---|---|
| Projekt / site | shoutout-dev-46c81; https://shoutout-dev-46c81.web.app |
| Web | 74cf1afdd048417a3e32ff2385f0acf49459c828 / [úplné CI 46192698961 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46192698961); skutečné hashe ověřené |
| Logo / cleanup Functions | 978bd726a1baba356c7df04406a77fee1e44ba78 / [úplné CI 46175782152 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46175782152); skutečné zdroje ověřené |
| Zbývajících 10 F-04 Functions | 9df1b1bddfb4a6766a41c61732e8366a7eceadd6 / úplné CI 46137813905 success; beze změny |
| Ostatních 21 Functions ze staršího základu | 5435855847bc81c76a05f1e6f18d5b68b636367b / [úplné CI 46013597685 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46013597685); beze změny |
| Dva účtové workery | Součást F-04 zdroje 9df1b1b; revize 00020-riq /00020-jab, prostředky zachované |
| getFeedPage / getSavedShouts | ec371188b5aa82c04002b17210f11a1b265c317f / [úplné CI 46117687063 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46117687063); revize 00010-nay /00004-biv, zdroje ověřené |
| Hosting | b82a76166649355a; všech 68 veřejných souborů shodných; změněný jen main.dart.js, hra/hudba zachované |
| Firestore Rules | 95af9e6a-63d6-4e07-ae76-43c940c4e0eb; cílená logo brána, přesný hash ověřený |
| Storage Rules | 012b8e9c-e015-4a63-afac-fe092766a520; cílená logo brána, přesný hash ověřený |
| Vlastní historie / index | 7c6a1229ced05803498a7f6f9bba7acb1045ea93 / [úplné CI 46065640727 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46065640727); nový publicUntil dotaz funkční |
| Functions / prostředky | 35 ACTIVE /Node22 /europe-west3; min0/max1, concurrency1, 256 MiB; 32 callables 15 s /3 workery 60 s |
| Business logo | Control active2; index READY bez TTL; updateBusinessLogo 00001-yuy /cleanup 00013-wof, staré revize odstavené; klientský pilot čeká |
| Moderační fronta | Control active revize 4; 4 indexy READY, klientský pilot 50→52/rozhodnutí/filtr/pauza/návrat i úklid dokončené |
| Plánovače | Dvě ENABLED minutové úlohy cleanupOperationReceipts a resumeAccountDeletionJobsDev; nezměněné |
| Archiv / právo | Capture/reader/identita/údržba a verze 2026-11-27 zapnuté; skutečné právní přijetí bez automatického potvrzení |
| Účtový pilot | Oba nové Auth pryč, primární úlohy content-archived, privátní purge scheduled na 26.01.2027 podle původních žádostí |
| Jiné prostředí | Oprava nasazena pouze do DEV; main/produkce se neměnily, první produkční app release není doložený |

Nejnovější logo hashe a doklady jsou v [protokolu F-03](plans/BUSINESS_LOGO_RUNTIME_READINESS.md#dev-rollout-results);
předchozí zdroje vrstev v
[protokolu opravy](operations/MVP_AUTHORITY_READ_FIX_2026-11-28.md#dokončené-dev-nasazení-a-ověření). Před dalším rolloutem
znovu ověřit přesný commit, jeho CI, čistý artefakt a cíl podle
[RELEASING](operations/RELEASING.md). Žádné historické označení „aktuální“
ve starém checkpointu nemá přednost před touto tabulkou.

<a id="serverova-brana"></a>

## Stav implementace a otevřené části

| Oblast | Potvrzené dokončení | Co ještě zbývá |
|---|---|---|
| Feed | B1–B4 mají [uzavřenou DEV akceptaci](plans/feed/B4_DEV_ROLLOUT.md#feed-final-acceptance-complete); čtecí ochrana starých pending autorů F-06 nasazená. | Společná produkční regrese a kapacita; nejasné staré indexové stavy zůstávají bezpečně odmítnuté. |
| Obsahová brána | DEV serverová tvorba, reakce, uložení, hlášení a mazání včetně idempotence; klientský writer event oznámení F-02 uzavřený. | Souřadnice poboček F-05 a zbylá autorita; celý mvp-16 není uzavřený. |
| Moderace / Business | Serverová rozhodnutí, sankce/revokace a Business stav mají audit/piloty; F-01 čtení při banu opravené. F-04 nasazené v DEV s globálními metadaty a filtry. | F-04 klientský pilot 50→52 a úklid; bezpečná loga F-03 a provozní kritéria; Storage má popsanou hranici dvou autorizačních dokumentů. |
| Archiv / životnost | Platnost → 7 dní vlastní historie → 60 dní archivu, dohledání admin/ownerem, podklad hlášení po smazání a omezený purge v DEV přijaty. | Produkční aktivace a společná regrese; původní termíny a otevřený povinný úklid respektovat. |
| Mazání účtu | Příprava/finalizace, Auth, archivace, původní purge a smazání bez přijetí nových podmínek ověřené v DEV. | Produkční brána a dohled nad potřebou ručního řešení; neplést naplánovaný purge s již provedeným. |
| Geografie | Serverový kód a místní ochrany existují. | enrichShoutGeography není mezi 34 Functions; bezpečný backfill a regionální akceptace mvp-13 otevřené. |
| Provoz / produkce | Oddělený app site a SDK konfigurace mají starší přípravné důkazy. | Kapacita 5 000 relací, monitoring, rozpočty, obnova, Auth/App Check, právní údaje a první release gate. |

## Poslední ověření a jeho hranice

[Archivní pilot a úklid](plans/accounts/ARCHIVE_LEGACY_DEV_ASSESSMENT.md#archive-dev-pilot-results)
uzavřené: 16 vymezených dokumentů a tři syntetické cloudové read klíče pryč,
šest technických potvrzení zachováno sedm dní. Původní obsah/pending žádost,
skutečné kontaktní vazby a termíny zůstaly zachované. První neúplný testovací
profil opravený dříve; běžná registrace rezervaci přezdívky již vytváří správně.

Revize a navazující oprava ověřily klientské/serverové regrese a protipříklady
Rules. Po opravě prošlo přesné úplné CI i deset skutečných DEV dotazů bez zápisů;
oba čtecí endpointy odmítly anonymní požadavek 401/UNAUTHENTICATED.
[Počty, výjimky a protokoly opravy](operations/MVP_AUTHORITY_READ_FIX_2026-11-28.md#dokončené-dev-nasazení-a-ověření).
Živé dotazy byly prázdné, proto nejsou důkazem stránkování většího živého
seznamu ani klientského Auth/App Check. Browserový scénář označený skip
není spuštěný test. Žádný cloudový zátěžový test ani produkční audit neproběhl.

Uživatelem odložený feed code=unknown v jednom prohlížeči zůstává bez určené
příčiny. Tmavý vzhled/odlišné akce soukromých odpovědí jsou otevřené UI nálezy.
Ovládání hudby je viditelné; poslední pilot její zvuk výslovně nepotvrdil.

## Platná rozhodnutí a omezení

- Obsah: konec veřejné platnosti +7 dní historie +60 dní archivu; při účtovém
  mazání má přednost původní případný dřívější závazný termín. Nové hlášení,
  opakování ani archivní čtení termín neprodlužují.
- Kontaktní dohledání a neveřejný archiv jen admin/owner; soukromé odpovědi
  pro běžnou moderaci přes konkrétní hlášení, ne procházením konverzací.
- Návrat po migraci musí zachovat nové archivní čtení a původní retenční
  fáze. Starý web před IndexedDB v3 ani worker bez nového úklidu automaticky
  nevracet; použít [kompatibilní návratový profil](plans/accounts/ARCHIVE_LEGACY_DEV_ASSESSMENT.md).
- 100 000 registrovaných /5 000 aktivních je schválený cíl, dosud ne ověřená
  kapacita. Rozpočet vlastníka 5 000 Kč/měsíc není automatický finanční strop.
- Android/iOS, monetizace a další schválené položky po MVP zůstávají v backlogu;
  revize je nepřesunula před MVP. Nové implementační/provozní volby schválit
  konkrétně; rutinní rollouty mají podmínky v RELEASING.

## Údržba

Tento soubor má jeden současný stav a další krok. Nový výsledek nahradí
předchozí souhrn; unikátní historii zachovat v plánu nebo registrovaném
[archivu](archive/README.md). Stupnice generuje
[progress.json](progress.json), nikdy ji ručně nepřepisovat.
