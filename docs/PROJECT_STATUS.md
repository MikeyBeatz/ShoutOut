# ShoutOut – aktuální stav pro navázání práce

## Cloudová kapacita – izolované prostředí a schválený rozpočet

Vlastník zvolil stávající fakturaci DEV a **1 000 Kč celkem**.
Vytvořen samostatný `shoutout-capacity-20261201` / number `256947301604`,
fakturace CZK připojená a ověřená. Jen pro něj založen a GET ověřen budget
s prahy 50/70/90 %; 826,44 Kč před daní odpovídá 1 000 Kč při plánovací 21%
rezervě. Jde o upozornění, nikoli hard cap. Zátěž stále neběží: bez Functions,
Auth fixture, Firestore, podpisových klíčů nebo nasazeného webu; CLI/Firebase
automaticky vytvořily pouze prázdný identifikátor Hosting site.
[Provedení a cenové podklady](operations/CLOUD_CAPACITY_TEST_PREPARATION.md#budget-approved).
CZK Catalog podklad dává při původních množstvích 336,65 Kč před daní /
407,35 Kč s plánovací rezervou; serverové horní meze ještě nejsou doložené.
[Společný konkrétní B návrh](operations/CLOUD_CAPACITY_TEST_PREPARATION.md#live-b-proposal)
sdružuje skutečný adaptér/100 relací, vyhodnocení škálování a retenčního dluhu.
**Celý B je schválený a probíhá místní implementace.** Pojistka skutečných
SDK volání, osm napojených handlerů, HTTPS/správní a identity porty i úklidová
rezerva jsou připravené. Ověřený retenční průchod s přírůstky odhalil čekání
novějšího dluhu na další 24h průchod. [Důkazy a zbývající práce](operations/CLOUD_CAPACITY_TEST_PREPARATION.md#local-B-controls).
Nové zdrojové cesty zůstávají off, celé B ani cloud nejsou dokončené. Stávající DEV
ani produkční aplikace se neměnily; do původních účtů/dat se nezapisovalo.
Navazující společný místní checkpoint doplnil instalační/kohortní operátor,
200 publikací přes normální writer, skutečný stránkovací/pohybový workflow
a ověření osmi Functions proti čistému zdroji. Postupující čas odhalil a po
výslovném souhlasu opravil chybu movement-state; 6/6 společných a 4/4 následných
emulátorových testů prošlo. [Konkrétní hranice opravy](operations/CLOUD_CAPACITY_TEST_PREPARATION.md#movement-time-fix).
Zdroj `5cad3309561af068b51984798551e378fcc95b8d` má
[úspěšné úplné CI 46748263430](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46748263430),
včetně nových kapacitních kontrol, klientských/serverových a Rules sad i webu.
Navazující obnova instalace a zpřísnění neveřejného správního portu jsou
místně připravené (14/14 a 20/20 cílených kontrol); jejich společné aktivační CI
ještě neproběhlo. Jde o samostatné místní commity bez push/nasazení.
Před živým B zbývá spouštěcí/úklidový vstup, zapojení obnovy instalace,
dohled a přesné úplné CI aktivačního zdroje. Živé identity ani obsah nevznikly.

Navazující [společný místní operátor](operations/CLOUD_CAPACITY_TEST_PREPARATION.md#local-B-operator-checkpoint)
má ověřený deterministický deployer, evidenci vlastních zápisů, trvalý dohled,
celý pozátěžový interval a díl databázového úklidu. Prošlo **311/311 nástrojových
a 7/7 emulátorových testů**, lint bez chyb. Příkazový run/finální úklid,
skutečné nákladové meze a aktivační úplné CI ještě zbývají. Přepínač je off;
čtecí kontrola potvrdila správný projekt/number a stále vypnutá API, nikoli
živou kapacitní akceptaci. Žádné nové cloudové zápisy ani nasazení.
Příkazový deploy je navíc místně propojený s
[kontrolou buildových metadat a cen](operations/CLOUD_CAPACITY_TEST_PREPARATION.md#local-B-build-cost-checkpoint);
ověření skutečných cloudových buildů teprve následuje.

Navazující [úklid/připravenost/vyhodnocení](operations/CLOUD_CAPACITY_TEST_PREPARATION.md#local-B-teardown-checkpoint)
je místně připravený včetně CLI obnovy úklidu po STOP, úplné hierarchické
inventury a ochrany původních inkarnací. Prošlo **338/338 nástrojových + 11/11
následných cílených a 8/8 emulátorových kontrol**, lint bez chyb. Přepínač
zůstává off; zbývá finální run/nákladová brána, návrat z částečného bootstrapu
a přesné úplné CI před skutečným cloudovým během. Bez dalších živých zápisů.

[Scénář a kalkulátor](operations/CLOUD_CAPACITY_TEST_PREPARATION.md).
Přípravná větev vychází z ověřeného 9ea1437 a zachovává opravu startu,
překlady i uzavřený pilot. Schválený místní runner je připravený: 25 nových
regresí, celkem 232/232 nástrojových testů pod Node 22. Průchod 100 virtuálních
relací poslal 2 113 požadavků výhradně vlastní loopback fixture včetně promo
a doplnění těl. Obnovení po skutečném pádu procesu, stabilní opakování,
společné rezervace a STOP ověřené. Nejde o cloudovou kapacitu ani finanční strop.
Model má dva startovní read downloady + jednu obnovu: celkem 146 783 logických
požadavků / 440 349 externích pokusů v návrhu všech stupňů.
Samostatný čistý běh 739d36c skončil complete; [souhrn](benchmarks/CLOUD_CAPACITY_RUNNER_2026-12-01.json).
Zdroj `33883b50bc2dd43f0b27fe1bb83236c780e2991b` má
[úspěšné úplné CI 46616928948](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46616928948):
232/232 nástrojových testů bez skipů, klientské/browserové testy, serverové
a emulátorové sady i sestavení webu. Balík je pushnutý; tento místní úsek je
uzavřený, bez nasazení, živých dat, nových účtů či změny prostředků. Další
cloudový krok vyžaduje izolované prostředí, identity/App Check a rozpočet.

[Konkrétní první cloudový návrh](operations/CLOUD_CAPACITY_TEST_PREPARATION.md#first-cloud-proposal)
byl místně připravený: samostatný dočasný projekt, 100 syntetických Auth
identit a první API scénář; návrhová obálka 367,2725 Kč bez DPH při plánovacím
kurzu, tehdejší návrh rozpočtu 600 Kč s 30% rezervou. Tento historický návrh
nahrazuje výše uvedený schválený limit; nešlo o finální cenovou nabídku.
Schválený místní balík A je připravený: vypnutý přesný profil, společné trvalé
rezervace, časovaný adaptér a transakční intent operátor, skutečný SDK na
vlastních mock poskytovatelích a osm kontraktů v emulátoru. [Výsledky a hranice](operations/CLOUD_CAPACITY_TEST_PREPARATION.md#local-A-results).
Veřejné cloudové/identity/správní porty jsou nepřipojené; B vyžaduje samostatný
živý souhlas a doložené metadata/SKU/bounds. Balík A je uzavřený: zdroj
`94f132624bec0b3a5c0491dd477a1562c486c03f` má [úspěšné úplné CI 46711306828](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46711306828),
včetně 258 nástrojových testů, nových emulátorových kontraktů a sestavení webu.
Oba měřicí reporty odpovídají přesnému zdroji. V samotném místním A nevznikly
živé zdroje, účty, secrets ani nasazení. Následná příprava prostředí a brána B
jsou oddělené výše; finance samy nezapnuly zdrojové přepínače nebo zátěž.
Návrh ani dokumentační kontrola nemění cloudovou akceptaci nebo procenta.

## Start feedu a přenosový pilot – živě ověřeno a uzavřeno

[Diagnóza a konkrétní návrh](operations/FEED_STARTUP_VISIBILITY_2026-11-30.md).
Zdroj b497df23c77bda13e2922f84b2552588c10b1e25 má
[úspěšné úplné CI 46530957472](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46530957472).
DEV Hosting ea5d5b3621606b68; 68 veřejných hashů a 5 kontrol druhé domény sedí.
Všech 36 Functions, obě Rules, oba joby, control/generace, šest existujících
Shoutů (včetně již smazaných A/B) a tři žádosti jsou beze změny. Konfigurace,
právní verze a hudba zachované; změnil se jen veřejný main.dart.js.
737 místních klientských testů, 75 cílených, 7 Chrome scénářů a analýza/formát
prošly; nový Chrome průchod je také součástí úplného CI.
Viditelný web se načítá i bez fokusu, čtení stále vyžaduje celé aktivní
zobrazení +1 sekundu. Fokus nerestartuje přenos, skrytí ruší staré stránky.
Vlastník potvrdil první Ctrl+R s fokusem v konzoli, obnovení po publikaci,
přepnutí TestBusiness/Bright a detail bez chyby. Jediný nový 24h testovací
Shout je serverově deleted vlastním autorem, archiv a přesně 7 dní historie
zachované; šest předchozích zdrojů a tři žádosti beze změny. Původní A/B mají
také platná vlastní smazání/archivy; původní operátor je finished.
[Živá akceptace a důkazy](operations/FEED_STARTUP_VISIBILITY_2026-11-30.md#client-accepted).
getfeedpage-00014-zaw ze 13c4212, podpisová kompatibilita a skutečný HTTP přenos
bez Content-Encoding zůstávají platné. Nové Auth účty ani další nasazení nevznikly.
Navazuje provozní/kapacitní připravenost a zbývající společné vizuální regrese.

Souhrn k 1. prosinci 2026. Kód a konkrétní provozní důkazy mají přednost
před historickým plánem. [Priority](TODO.md), [úplné starší checkpointy](archive/README.md),
[výsledek právě dokončené revize](operations/MVP_COMPLETED_WORK_REVIEW_2026-11-27.md).

## Další konkrétní krok

**Technický audit překladů je dokončený a opravy jsou ověřené v DEV.**
[Opravy, důkazy a zbývající hranice](operations/LOCALIZATION_LAYOUT_AUDIT_2026-11-30.md).
Deset jazyků, 717 klientských/200 nástrojových testů, 1 520 variant rozložení
a 60 s klávesnicí; analyzátor i formát bez chyb. Zdroj d1abd11 /
[úplné CI 46441120608 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46441120608), Hosting 8aa5945f1121d836.
68 veřejných hashů + 5 kontrol druhé domény shodných. Všech 36 Functions,
Rules, oba joby, app-config/hudba a původní zdroje/žádosti zachované; bez nových dat/Auth.
Pouze DEV web shoutout-dev-46c81. Technický překladový audit se uzavírá;
rodilá/právní revize, úplná přístupnost, nativní a živá vizuální akceptace
zůstávají otevřené. Ruční scénáře budou ve společném bloku.
Aktuální b497df2 obsahuje tento audit; feedový pilot je uzavřený, další návrat se neprovádí.

**Deset jazyků a volba před přihlášením jsou nasazené v DEV.**
[Chování, testy, rozsah Rules a ověřené nasazení](operations/LANGUAGE_EXPANSION_2026-11-30.md).
Italština/francouzština/esperanto, společný posuvný výběr na přihlášení a v Profilu,
uchování výslovné volby zařízení po restartu a odhlášení. Rozpracovaný formulář
se neztrácí. Zdroj 1480ca00eb10828badd2e4931940ba1041a4afd3 / [úplné CI 46413679853 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46413679853).
Hosting 7b42e65db4d27566; Firestore Rules 23c4a470-654a-4530-8b0a-25656a64fb50, pouze tři jazykové seznamy.
68 veřejných hashů + 5 kontrol druhé domény shodných. 702 místních klientských,
200 nástrojových a 21 cílených Rules testů, analyzátor i 12 náhledových variant prošly.
Všech 36 Functions, oba joby, Storage Rules, app-config/hudba, 4 původní zdroje
a 3 žádosti včetně časů zachované. Bez Auth/fixture nebo změny retence/právní verze.
Technický jazykový audit je dokončený výše; právní/rodilá revize a živé ruční přepnutí zůstávají otevřené.
Aktuální b497df2 zachovává rozšíření jazyků i následný audit. Feedový pilot
je uzavřený, serverový zdroj zůstává 13c4212. Produkce/main nezměněné.

**Oprava soukromých odpovědí je nasazená a automaticky ověřená v DEV.**
[Rozsah, příčina, zachované podmínky a důkazy](operations/PRIVATE_REPLY_UI_2026-11-30.md).
Pevné světlé barvy nahrazené aktivním motivem, akce sjednocené s veřejnými
komentáři.17 cílených/660 celkových klientských testů a analyzátor prošly,
náhledy obou motivů zkontrolované. Zdroj4f97e3ae6e064c40f3ef79da0656fd9f2bfdd6b0 /
[úplné CI46388107260 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46388107260),
Hosting5ffbd2f1496bc20f.68 veřejných hashů +5 kontrol druhé domény shodných,
konfigurace všech36 Functions/Rules/jobů a4 původní zdroje/3 žádosti včetně časů
beze změny. Stejné event filtry se porovnaly nezávisle na pořadí z API.
Živá vizuální kontrola zůstane na pozdější společný blok. Bez nových fixture/Auth,
změn Functions/Rules, retence nebo vah. Pracovní kopie build/reviews/private-replies-ui,
větev fix/private-replies-theme-actions. Následující odložený feedový pilot
neblokuje tuto nezávislou opravu.

**Optimalizované čtení je nasazené a samostatně ověřené v DEV; klientský pilot čeká.**
[Aktivační konfigurace, přesný rollout a pilot](operations/FEED_READ_DEV_ROLLOUT_2026-11-30.md).
Zdroj13c4212ee8018605bd0d36f518ffe1fd0a35a459 /
[úplné CI46375422018 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46375422018).
getFeedPage00012-sef, Hosting5256713811502969, nový přenos pouze DEV.
108 souborů serveru,100% provozu a11 RETIRED revizí;68 veřejných webových hashů
+5 kontrol druhé domény. Ostatních35 Functions, prostředky, Rules, oba joby,
reader v3/writery v1/v2/v3 a4 původní zdroje/3 žádosti včetně updateTime zachované.
Jediná platformní odchylka: nepřítomný FUNCTION_SIGNATURE_TYPE má doložený HTTP
default; přísné CLI ji odmítlo, samostatný přesný důkaz ji výslovně eviduje.
Místně17/17 emulátorových,650 klientských,199 nástrojových +5 cílených release testů.
Žádná nová živá fixture/Auth. Čeká skutečný klient,2 publikace,HTTP komprese,
návratový průchod a vlastní smazání. Chrome zastavila automatická kontrola URL.
Vlastník tento klientský pilot odložil. Testovací Shouty nezakládat do jeho dostupnosti.

**Místní základ optimalizace čtení feedu je dokončený; jeho zdroj měl nové volby vypnuté.**
[Kontrakt, bezpečnost, měření a audit generací](operations/FEED_READ_OPTIMIZATION_2026-11-30.md).
Zdroj `e0789acc8e7dddeaa2dc25d0359871877909594a` má
[úspěšné úplné CI46363909690](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46363909690),
včetně Chrome/Rules/archivu/údržby/kapacitní matice a webu.
Společná závěrečná kontrola autorů, volitelný kompaktní přenos a úplnější
pohybové měření jsou připravené. Zdroj33bbd09:14/14 emulátorových testů,
16 čtecích/24 HTTP/24 pohybových měření; společný server/Chrome26/26 bez skipů,
Dart klient18/18,tools195/195 a analyzátor prošly. Linux CI potvrdilo stejné úspory.
Warm50 odlišných autorů:274→174 reads; gzip21 309→16 271 B. Celý měřený
pohyb má4 požadavky,713→613 reads; nejde o důkaz cloudové kapacity.
Žádné nasazení, živá data, Auth, Rules či změna retence/prostředků.
**Další krok:** dokončit výše popsaný [klientský DEV pilot a návrat](operations/FEED_READ_DEV_ROLLOUT_2026-11-30.md).
Žádná stará generace se neruší; cloudová kapacita/startovní brána zůstávají otevřené.

**Schválený místní kapacitní balík je dokončený a má úspěšné úplné CI.**
[Zdroj5e483a9 / CI46322518531 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46322518531).
[Rozsah, metodika, výsledky a návrh další práce](operations/CAPACITY_CURRENT_STACK_2026-11-30.md).
Model nyní používá současné adaptéry B2–B4, archiv, moderaci, geografii a obě
minutové úlohy. Sada porovnává jednu/tři generace bez jejich rušení a uchovává
retry i odmítnuté akce při souběhu1/4/8/16. Warm obnova nevrací těla,
dostupnost autorů dál vyžaduje reads; společné zápisy vykazují konflikty.
Dlouhé fronty i úklid se měří přes skutečné adaptéry, nikoli jen laboratorní jádra.
11/11 závěrečných emulátorových testů bez skipů (43 čtecích a 40 zapisovacích
měření), 192 tools a 10 cílených modelových/měřicích testů prošlo.
Stejná čtecí práce v Linux CI; všechny sady16 zápisů zde dokončily16/16
s retry. Místní Windows odmítnutí proto nejsou cloudový limit ani důvod
samotná o sobě přepisovat trvalé schéma.
Žádné nasazení, živé zápisy, nové Auth, Rules nebo změny prostředků/retence.
Kapacita5 000 cloudových relací není doložená. Navazující lokální
optimalizační úsek je dokončený výše; podmínky cloudového testu
se schvalují samostatně;
ruční kontrola pro tento místní balík není potřeba.

Dosavadní lokální kapacitní body už byly ve stupnici hotové; doplňují se důkazy,
váhy a metodika se nemění. Cloudová kapacita, produkční konfigurace a dlouhodobý
úklid zůstávají otevřené. Poslední ověřené DEV zůstává geografické nasazení níže.

**MVP-13: geografie má dokončenou DEV akceptaci a vymezený úklid.**
Compatibility68f7908 / [úplné CI46306410611 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46306410611),
active28aa66a / [úplné CI46306433947 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46306433947).
Web Hostingb218143807db4d9e,36 ACTIVE Functions,9 indexových změn READY bez TTL,
secretv1 pouze ve dvou Functions,control active4/journal complete. Po pilotu
znovu ověřeny zdroje26 Functions,IAM/prostředky,Rules,oba joby a68 webových hashů.
CLI oprava e5f976c má [úspěšné úplné CI46313554480](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46313554480),
24 geografických/186 tool/194 místních archivních testů a lint prošly.

Skutečné Geoapify CZ/Ústí nad Labem,bez doloženého ISO kraje bezpečný fallback
na stát. A/B použily jednu provider rezervaci (B cache hit). Vlastník potvrdil
restart/detaily/komentář,původní archivní podklad i vyřízení přes TestAdmin.
Server potvrdil resolved/noAction a **2 vlastní Shouty deleted /0 aktivních testů**.
Historie 7 dní,archiv dalších60,audit a7denní potvrzení ponechané normálním lhůtám.
Původní zdroj nezměněný,žádné Auth mutace/nové účty nebo reset kvót.
**Další ruční geografický test není otevřený.** Produkce/main,prostředky,Rules,
oba plánovače a obecné retence se neměnily; celé MVP a kapacita zůstávají otevřené.
**Další plánovaná práce:** současná kapacitní/provozní připravenost pro 100 000
účtů/5 000 relací a příprava společné regrese/startovní brány.
[Účet/projekt Free potvrzený vlastníkem](operations/SETUP_AND_OPERATIONS.md#geoapify-account).
[Podrobné důkazy a meze](plans/GEOGRAPHY_DEV_ROLLOUT.md#dev-rollout-results).

**F-03 Business logo má dokončený DEV pilot i úklid.**
[Závěrečné důkazy a meze akceptace](plans/BUSINESS_LOGO_RUNTIME_READINESS.md#dev-pilot-complete).
Vlastník potvrdil A/B, obnovu a druhou kartu, odstranění probliknutí, čtení
během pauzy a finální sovu po Ctrl+R. Serverový finish: **7 complete potvrzení
s původními 7 dny /0 logo souborů**, obě profilové reference prázdné, avatar
**owl/teal/navy/diagonal** zachovaný. Journal bez pending/cleanupAt, control
**active4**; kvóty ani audit se neresetovaly. CAS probe B odmítnut HTTP412
beze změny generace; žádné další obrázky nebo Auth účty.
Operátor **81e746f /úplné CI46199090891 success**. Žádné nové nasazení při
závěrečné kontrole: web **74cf1af /CI46192698961**, Hosting **b82a76166649355a**,
logo/cleanup Functions **978bd72 /CI46175782152**. Rules, CORS, ostatní
Functions a oba plánovače se znovu porovnaly a zůstaly stejné.
Historii oprav a původní manifesty zachovává podrobný protokol a soukromý
`build/business-logo-handoff.json`; další logo test není otevřený.
**Celé Business/MVP, produkční kapacita a společná regrese nejsou uzavřené.**
Nejbližší práce: ověřit zbylá již plánovaná Business/geografická kritéria
a podle doložených mezer vybrat další ucelený úsek, bez nových produktových odboček.
F-05 vlastník upřesnil: firma volí provozovnu či oblast/město sama, bez
dalšího ověřování adresy nebo přítomnosti; současný výběr se nemění.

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

Další stávající MVP práce: zbývající Business kritéria,
geografie, produkční kapacita a provozní/startovní brána.
Nejde o nové produktové odbočky. Společná ruční regrese mvp-20 a rozhodnutí
mvp-24 zůstávají otevřené; známé vady mají přednost před dalším ručním pilotem.

<a id="posledni-overene-nasazeni"></a>

## Poslední ověřené nasazení

| Vrstva | Ověřený DEV stav 30.11.2026 |
|---|---|
| Projekt / Hosting | shoutout-dev-46c81 / 7b42e65db4d27566 / 68 veřejných souborů hashově shodných |
| Web | 1480ca00eb10828badd2e4931940ba1041a4afd3 / úplné CI46413679853 success; deset jazyků a oprava soukromých odpovědí |
| Čtení feedu | getfeedpage-00012-sef, zdroj13c4212 / CI46375422018 success; beze změny |
| Aktivní geografie | cleanupOperationReceipts + enrichShoutGeography ze zdroje28aa66a / úplné CI46306433947 success |
| Functions | 36 ACTIVE; všechny zdroje/prostředky/IAM/konfigurace shodné s výchozím snímkem tohoto rolloutu |
| Control / backfill | active4 / complete; stránky queued/audited1/1, 0 způsobilých zdrojů |
| Secret / indexy | GEOAPIFY_SERVER_KEY v1 pouze ve dvou Functions / 9 field změn READY, TTL nezměněné |
| Firestore / Storage Rules | 23c4a470-654a-4530-8b0a-25656a64fb50 / 012b8e9c-e015-4a63-afac-fe092766a520; jen tři jazykové seznamy rozšířené |
| Plánovače | Obě původní ENABLED minutové úlohy beze změny |
| Logo / archiv / feed / hra | Dosavadní funkce, konfigurace a retence zachované; logo pilot již uzavřený |
| Otevřené | Geografický pilot dokončený; společná regrese, kapacita a startovní brána zůstávají |
| Jiné prostředí | Main/produkce/tagy se neměnily |

[Přesné důkazy a hranice](plans/GEOGRAPHY_DEV_ROLLOUT.md#dev-rollout-results).
Historické protokoly nepopisují současné revize Functions.

<a id="serverova-brana"></a>

## Stav implementace a otevřené části

| Oblast | Potvrzené dokončení | Co ještě zbývá |
|---|---|---|
| Feed | B1–B4 mají [uzavřenou DEV akceptaci](plans/feed/B4_DEV_ROLLOUT.md#feed-final-acceptance-complete); čtecí ochrana starých pending autorů F-06 nasazená. | Společná produkční regrese a kapacita; nejasné staré indexové stavy zůstávají bezpečně odmítnuté. |
| Obsahová brána | DEV serverová tvorba, reakce, uložení, hlášení a mazání včetně idempotence; klientský writer event oznámení F-02 uzavřený. | Souřadnice poboček F-05 a zbylá autorita; celý mvp-16 není uzavřený. |
| Moderace / Business | Serverová rozhodnutí, sankce/revokace a Business stav mají audit/piloty; F-01 čtení při banu opravené. F-04 nasazené v DEV s globálními metadaty a filtry. | F-04 klientský pilot 50→52 a úklid; bezpečná loga F-03 a provozní kritéria; Storage má popsanou hranici dvou autorizačních dokumentů. |
| Archiv / životnost | Platnost → 7 dní vlastní historie → 60 dní archivu, dohledání admin/ownerem, podklad hlášení po smazání a omezený purge v DEV přijaty. | Produkční aktivace a společná regrese; původní termíny a otevřený povinný úklid respektovat. |
| Mazání účtu | Příprava/finalizace, Auth, archivace, původní purge a smazání bez přijetí nových podmínek ověřené v DEV. | Produkční brána a dohled nad potřebou ručního řešení; neplést naplánovaný purge s již provedeným. |
| Geografie | MVP-13 DEV dokončený: API, cache A/B, fallback, archivní moderace a úklid ověřené. | Produkční provozní/startovní brána a společná regrese. |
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
