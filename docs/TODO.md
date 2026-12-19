# ShoutOut – priority a milníky

Aktualizováno 19. prosince 2026. Tento přehled určuje pořadí otevřené práce.
Aktuální kód a ověřené nasazení jsou v [PROJECT_STATUS](PROJECT_STATUS.md),
podrobné úkoly v [BACKLOG](BACKLOG.md), podmínky serverových milníků v
[MVP_SERVER_PLAN](MVP_SERVER_PLAN.md). Neobsahuje chronologii rolloutů.

## Postup

### Postup do MVP

<!-- progress:mvp:start -->
`██████████████████████████░░░░░░░░░░░░░░` **66,61 %** — vážené dokončení podúseků

Hotové úseky: **253/294**. Celé milníky: **10/24**; rozpracované: 10.
<!-- progress:mvp:end -->

Stupnice započítává i doložené podúseky otevřených milníků. Celé milníky a
startovní brána se tím neobcházejí. [Evidence a pravidla](PROGRESS.md).

### Postup celého backlogu

<!-- progress:backlog:start -->
`████████████████████████████░░░░░░░░░░░░` **72,21 %** — vážené dokončení podúseků

Hotové úseky: **219/314**. Celé položky: **112/159**; rozpracované: 7.
<!-- progress:backlog:end -->

Původních 157 hlavních položek zůstává zachovaných; 23. listopadu přibyl
soukromý přehled a 26. listopadu fotografie přes R2, obojí po MVP, celkem nyní159.
Nižší procento po rozšíření neznamená ztrátu dokončené práce. Podúseky mají
pevné váhy a společnou [evidenci](progress.json); výpočet zahrnuje i práci po MVP.

## Nejbližší práce

[Schválená klientská oprava registrační hlášky](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#platform-client-error-local-result):
parser, bezpečný DEV log a skutečná SDK/HTTP/Dart regrese jsou připravené.
33 cílených/913 všech Flutter testů,92 Node testů,11 skutečných SDK případů
a analýza prošly. Dokončit čistý build a úplné CI přesného zdroje; potom pouze
DEV web a původní pilot se stejnými2 nepoužitými adresami/jedním odmítnutím navíc.
Staré pokusy jsou uklizené, žádný nový časový plán zatím neběží. MVP-15/16 otevřené.

Starší registrační záznamy níže zachovávají dílčí důkazy; jejich tehdejší další
kroky nahrazuje výše uvedený schválený klientský balík a jeho přesné pořadí.

[Registrační pilot – platformová metadata](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#platform-metadata-stop):
workery a endpoint byly nasazené, Auth hook nikoli. Vlastník schválil úzký
reader fix a kompatibilní úklid původního STOP/pending plánu; pracuje se ve větvi
`fix/registration-guard-platform-metadata` z3941f16. Dokončit testy, revizi,
společný push/úplné CI, teprve poté přesný úklid a nový datový plán pro původní2
dosud nepoužité adresy. Původní okno se neprodlužuje; MVP-15/16 otevřené.
[Schválené zjednodušení registračního pilotu](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#simplified-pilot):
kompaktní datové pokusy bez dalšího speciálního recovery kódu, oddělené čekání
na maintenance a potvrzení klienta až po technické přípravě. Místní unit1300,
finálních140 cílených, izolované Chrome19+14 a revize prošly; následuje přesné CI.
Potom čtecí příprava a již schválený DEV průchod; nové okno ani Auth zatím
nevznikly. Tím se nahrazuje níže uvedený návrh další zvláštní recovery cesty.
MVP-15/16 zůstávají otevřené, skutečná akceptace se nepřeskakuje.


[Schválená oprava Logging proof a převzetí známých workerů](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#log-recovery-local-result):
unit1270/1270 a samostatné Chrome19+14 prošly. Zdroj2d3ed8a má
[úplné CI50407912510 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50407912510),
všech29 kontrol/build. [Pilot19.12.](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#log-recovery-stopped-rate)
nasadil/ověřil workery, ale skončil před endpointem na Logging429 a je bezpečně
uzavřený bez registrací. Po pauze čtení200 potvrdilo maintenance. Další je
[schválit omezené čekání na přechodné chyby čtení](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#bounded-read-recovery-proposal),
nikoli znovuotevřít uzavřené okno. MVP-15/16 otevřené.

[Nový registrační pokus skončil před klientem](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#followup-stopped-log-proof):
oba workery jsou nasazené a zdroj/revize/doběhnutí potvrzené. Logging API
odmítlo výběr polí `jsonPayload`; maintenance proof chybí, endpoint/hook
nevznikly a žádný ruční test se nezapočítává. Okno je uzavřené, scope retired,
dohled zastavený,2 adresy nepoužité. Další je schválit a dokončit
[opravu čtení logu a bezpečnou návaznost](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#log-proof-recovery-proposal).
Uzavřený pokus se neopakuje; níže je jeho předchozí příprava.

[Nový oddělený registrační pokus](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#followup-local-result):
celý navazující rozsah je schválený. Místní operátor zachovává původní
uzavřenou historii a připravil právě jeden nový záznam bez časového okna.
Cílené testy60/60 a56/56, emulátor12/12, unit1243/1243, samostatné
Chrome19+14 a lint prošly. Zdrojdae2480 má [úplné CI50397093344 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50397093344),
všech29 kontrol/build. Čtecí inventura a3 místní instalační balíčky jsou hotové.
Nově připravený vlastník → otevřít `--followup` okno a společný ruční pilot.
Zatím žádné nasazení/živé zápisy/účty. Registrační kritérium zůstává otevřené.

[Diagnostika registračního nasazení](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#worker-diagnostics-local-result):
vlastníkem schválená místní oprava je připravená, cílená sada92/92, celý
nástrojový unit běh1231/1231 a samostatné Chrome19+14 prošly. Zdrojc93cd98
je pushnutý, [úplné CI50382813516 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50382813516)
má všech29 kontrol/build. Místní balík dokončený; první ukončený Chrome proces
zůstává doložený v reportu. Další je [samostatný návrh nového pilotního okna](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#next-pilot-after-diagnostics-proposal).
Bez Firebase volání, živého okna, nových účtů či změny původního pending.

[Registrační pilot18.12. – zastavený před klientem](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#pilot-stopped-before-client):
pozastavený scope vznikl, ale nové prostředí workerů nebylo doložené. Okno je
uzavřené, scope retired, hook/endpoint nevznikly, původní38 Functions a obě
testovací adresy zachované. Ruční průchod se nezapočítává jako úspěšný.
Nejdřív doložit příčinu první chyby a zpřesnit diagnostiku operátoru;
neopakovat nejistý worker krok ani znovuotevřít uzavřené okno.

[Retence nedokončené registrace](operations/NICKNAME_SERVER_LOCAL_2026-12-18.md#propojení-nedokončené-registrace-s-retencí--místní-implementace):
celý místní balík včetně Git/CI dokončený. Připravený doklad absence identity,
interní job6, zachování60d/7d a klientské smazání před profilem jsou ve větvi
`fix/incomplete-registration-retention`; místní purge174/174, Flutter909/909 a
finální cílené transakce/Rules40/40 prošly. Zdroj122beb4 je pushnutý a má
[úplné CI50368799595 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50368799595),
všech29 kontrol/build proti přesnému SHA. Nejbližší ruční krok je původní
společný registrační pilot až při dostupném vlastníkovi; před živým zapojením
přezdívek ještě namespace audit a konkrétní kompatibilní přechod.
Bez živého přechodu, nové Auth fixture nebo změny původního registračního pilotu.

[Souběh registrace a profilu](operations/NICKNAME_SERVER_LOCAL_2026-12-18.md#navazující-místní-souběh-registrace-a-profilu):
vlastník schválil navazující místní opravu. Vypnutá cesta a cílené regrese jsou
připravené (29 emulátorových/28 cílených klientských/8 kontraktových), širší
Flutter905/905 a základní Functions349 provedených/0 chyb prošly.
Přesné CI zdroje b61f14a prošlo:
[50351377484 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50351377484).
Před DEV vyřešit kompatibilitu starých klientů a doložit
úklid nedokončených registrací; odložený registrační pilot zachovat.
Kontrola potvrzuje chybějící naplánování tohoto úklidu a odmítnutí obecného
smazání před prvním profilem. [Společný místní návrh](operations/NICKNAME_SERVER_LOCAL_2026-12-18.md#incomplete-retention-local-proposal)
byl schválený; aktuální místní výsledek je oddělený výše.

[Serverové přezdívky](operations/NICKNAME_SERVER_LOCAL_2026-12-18.md): navazující
místní balík je schválený a připravený, nové cesty zůstávají vypnuté. Kontrola
po výpadku potvrdila uložené soubory;901 klientských,147 emulátorových a finální
kontraktové/retenční kontroly prošly. Zdroj60ed042 je pushnutý a má
[úplné CI 50336969645 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50336969645),
všech29 povinných kontrol/build. Další krok je konkrétní návrh DEV přechodu,
audit namespace a souběh vytvoření profilu/rušení registrace před aktivací.
Bez nasazení nebo živé migrace; AU-01 a společný audit zatím otevřené.

[Přezdívky – audit18.12.](operations/NICKNAME_RESERVATION_AUTHORITY_2026-12-18.md):
AU-02 místně vyžaduje atomické uvolnění staré rezervace; prošlo 245 regresí
(81 nových), zdroj cf0b62a má [úplné CI 50307081002 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50307081002).
AU-01 otevřený kvůli přesnému Unicode klíči, schválený navazující serverový
zápis probíhá podle nového balíku výše. Nasazení není součástí místního balíku;
odložený registrační pilot a jeho přesné připravené prostředí se nemění.
Celkový audit autority tím ještě uzavřený není.

**Pořadí výslovně určené vlastníkem14.12.: nejdřív dokončit aplikaci v DEV,
včetně optimalizace; teprve potom produkce a vlastní doména.** Dokončit otevřená
aplikační/bezpečnostní/právní kritéria, společné DEV testy a
[závěrečnou optimalizaci](operations/MVP_FINAL_OPTIMIZATION.md); nad výsledkem
provést regresi. Produkční instalace a její ověření následují až poté, před
veřejným vydáním a [startovní bránou](LAUNCH_READINESS.md#application-before-production).
Ruční blok níže se neopakuje za již přijaté Business/feed piloty.

**Nejbližší bezpečnostní úsek:** [lokální kontrola14.12.](operations/SECURITY_WRITE_REVIEW_2026-12-14.md)
potvrdila dvě mezery: hlášení neexistujících účtů a chybějící rezervace limitu
u hlášení účtů/chybových logů. Vlastník schválil [společnou opravu](operations/SECURITY_WRITE_REVIEW_2026-12-14.md#local-fix-proposal);
[kód a regrese](operations/SECURITY_WRITE_REVIEW_2026-12-14.md#local-result)
jsou dokončené. Zdroj61ed8da/úplné CI49284390688 success a
[DEV web/Rules](operations/SECURITY_WRITE_REVIEW_2026-12-14.md#dev-result)
ověřené: Hosting65562f3983548847,68+4 veřejných hashů,38 Functions/oba joby/
Storage Rules a přepínače zachované. Ruční dialog/cancel se spojí s existujícím
blokem bez nových hlášení. Další otevřenou částí je ochrana registrace a
dokončení zbývajícího auditu autority; produkce se nezahajuje.

[Čtecí inventura registrace14.12.](operations/REGISTRATION_SECURITY_2026-12-14.md)
je hotová: základní Auth, reCAPTCHA pro Auth nenakonfigurovaná, App Check Auth
výchozí OFF, API/billing zapnuté. Nenahrazuje živé ověření ochrany. Další
[společný místní balík](operations/REGISTRATION_SECURITY_2026-12-14.md#local-proposal)
klienta/protokolu, plánování auditní integrace a nákladů je schválený a
[místně připravený](operations/REGISTRATION_SECURITY_2026-12-14.md#local-result):
nová cesta výchozí false,890 klientských a18+7 nástrojových/SDK kontrol prošlo.
[Úplné CI49329418550](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49329418550)
přesného zdroje159992f prošlo včetně serveru/emulátorů a buildu; místní balík
je uzavřený. Upgrade, IAM, živé účty a aktivace nebyly součástí tohoto balíku;
další konkrétní DEV přechod musí vymezit změnu služby, náklady a pilot.
[Celý přechod je schválený](operations/REGISTRATION_PROTECTION_DEV_ROLLOUT.md):
jen DEV upgrade/IAM/web,30min AUDIT+UNENFORCED a nejvýše2 dočasné účty,
návrat pozorovacích režimů OFF. Samotný upgrade a účtování zůstávají;
zdroj a12b7c4/úplné CI49358324484 prošly; Hosting84c28ff7331df646 a upgrade
IDENTITY_PLATFORM ověřené, oba režimy OFF. Oprava992900c/úplné CI49367987580
prošly, navázané doplnění jediné servisní role potvrzené, bez opakování
upgradu/generování;37 cílených a1056 místních nástrojových testů prošlo.
[Samostatná příprava dokončená](operations/REGISTRATION_PROTECTION_DEV_ROLLOUT.md#dev-preparation-complete),
ruční pilot a skutečné verdikty tehdy zůstávaly otevřené.38 Functions/oba joby/oboje
Rules zachované. [Pokus22:15–22:17 SEČ](operations/REGISTRATION_AUDIT_METADATA_2026-12-14.md)
se zastavil na výstupních metadatech před vytvořením účtů; oba režimy jsou
potvrzeně OFF, původní pokračování STOP a nepoužije se znovu. Místní oprava
porovnávání a návratu prošla77 registračními a1071 nástrojovými testy;
zdroj5e5f3c5 má úplné CI49399122702 success včetně sestavení. Čtení znovu
potvrdilo OFF; metriky ukončeného okna jsou no-data, nikoli důkaz nuly či
funkční ochrany. [Nové jediné pokračování](operations/REGISTRATION_AUDIT_RETRY_2026-12-16.md)
vlastník16.12. schválil: operátor,86 registračních a1080 nástrojových kontrol
prošly, d608640 má úplné CI49889529229 success včetně sestavení.68 veřejných
hashů i konfigurace souhlasí s živým webem, další Hosting rollout se neprováděl.
[Živý výsledek16.12.](operations/REGISTRATION_AUDIT_RETRY_2026-12-16.md#dev-result):
pilot dvou účtů a jejich e-mailové ověření prošly; Business zrušení žádosti
i osobní reset/přihlášení/vlastní smazání dokončené. Oba nové Auth účty jsou
nepřítomné. Reset proběhl až po OFF; původní nedoručení vlastník vysvětlil
jinou zadanou adresou. Automatický návrat OFF ve22:14:46 SEČ a závěrečné čtení
ve22:50:56 SEČ potvrdily zachování chráněné konfigurace. Monitor neběží,
rezervace je spotřebovaná a STOP/historie se nepřepisují. Skutečné metriky
obsahují i1 missing token a1 failed_in_audit; ENFORCE se nezapíná.
[Schválené místní dokončení](operations/REGISTRATION_GUARDS_LOCAL_2026-12-16.md)
připravilo neaktivní globální/IP create pojistku a skutečné Chrome testy
SDK12.19.0, s emulátorovým ověřením transakcí i soukromí kolekcí. Celková
místní regrese i [úplné CI49919712261 přesného8df92fd](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49919712261)
prošly včetně sestavení; tento místní balík je dokončený, bez nasazení.
[Kompatibilita e-mailové stránky a hlášky blocking Function](operations/REGISTRATION_AUTH_COMPATIBILITY_2026-12-17.md)
jsou místně dokončené:894 klientských/1089 nástrojových testů, analýza a19+14
Chrome scénářů prošly; zdroj7cf40d4 má
[úplné CI49930666241 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49930666241),
včetně sestavení. Následuje konkrétní DEV profil/aktivace, včetně
schválených živých limitů/lhůt, resetu pod ochranou, kompatibility již
zapnutých cest a ENFORCE. Plné dokončení Google/Apple je odložené po MVP.
Celé kritérium i váhy zůstávají otevřené/beze změny, starý pilot se neopakuje.
Vývoj aplikace/optimalizace nadále předchází produkci a vlastní doméně.

**Navazující příprava17.12. je zapsaná:**
[řízená DEV aktivace registrační pojistky](operations/REGISTRATION_GUARD_DEV_ACTIVATION_PLAN.md)
vymezuje chybějící operátor, nový živý profil, návrat a malý pilot. Není to
provedené nasazení ani souhlas s kandidátními limity/secretem/IAM či novými
účty. Nativní ENFORCE je oddělený krok.
[Dokončení Google a rozšíření o Apple](plans/SOCIAL_SIGN_IN.md) vlastník
výslovně odložil **po MVP**; nepatří do této implementační priority.
Ochrana již zapnutých přihlašovacích cest se zachová. Plánování nemění váhy
ani nezavírá otevřená kritéria.

[Místní jádro přechodu](operations/REGISTRATION_GUARD_TRANSITION_LOCAL_2026-12-17.md)
je nyní připravené: pozastavená transakční instalace, marker ukončení,
oddělená HTTPS továrna a zamčený operátor/model s kontrolami restartu/STOP.
Lokální regrese i [úplné CI50043009320](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50043009320)
přesného99dd1a8 prošly včetně finální1112 nástrojové sady a sestavení.
Místní jádro uzavřené; nejde o zapnutý živý profil.
[Navazující příprava](operations/REGISTRATION_GUARD_READINESS_2026-12-17.md)
doplnila skutečnou Git/artefakt/CI bránu, čtecí transport a podepsaný SDK test;
nová celková místní regrese i [úplné CI50058041279](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50058041279)
zdroje cdb8331 prošly. Skutečná brána poté ověřila kandidáta proti Git/CI,
stále neaktivního; místní balík uzavřený. Živé čtení potvrdilo OFF/OFF,
tenant dotaz ale selhává pravděpodobně kvůli vypnuté multi-tenancy a není
vydáván za úplnou inventuru. Vlastník následně schválil místní pokračování
pro výhradní administrativní okno místo nedoloženého Auth CAS.
[Nový balík](operations/REGISTRATION_GUARD_WINDOW_LOCAL_2026-12-17.md) má
v2 operátor, wire writer, explicitně vypnuté tenanty a vypnutou údržbu;
cílené/emulátorové, Functions i celkové nástrojové kontroly a
[úplné CI50160674159](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50160674159)
zdroje cf79ee2 prošly. Skutečná brána poté ověřila artefakt/operátorský zdroj;
inventurní vstup zůstal syntetický a živé okno nevzniklo. Místní balík uzavřený.
[Schválená cloudová kompletace](operations/REGISTRATION_GUARD_CLOUD_2026-12-17.md)
je uzavřená: zdroj5366e9a/úplné CI50174444231 success, skutečný Git/ZIP důkaz
a čtení DEV18.12.00:06 SEČ.38 aktivních Functions, nový endpoint/klíč/hook
chybějí, nativní režimy OFF/OFF. Žádné živé zápisy či nasazení.
Následuje [konkrétní DEV přechod/pilot](operations/REGISTRATION_GUARD_CLOUD_2026-12-17.md#dev-pilot-proposal)
se samostatným omezeným runtime, klíčem a nejvýše2 účty; vlastník18.12.
schválil celý rozsah. [Implementace operátoru a aktuální důkazy](operations/REGISTRATION_GUARD_DEV_2026-12-18.md)
oddělují přípravu/CI, zřízení a aktivaci. Časované okno až při připraveném
klientu; žádné nové živé Auth účty ani hook nyní nevznikly.
[DEV příprava je dokončená](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#dev-preparation-complete):
ba97cff/úplné CI 50233753792 success, všech 29 kontrol, 1 214 tools a 19+14 Chrome
scénářů. Schválený tools limit je 5 minut, všechny testy zachované. Stejný původní
plán má všech 7 potvrzení a všechny 3 instalační balíčky připravené. Čtení
18.12.07:17 SEČ potvrdilo původní backend/Rules/job a web 1fc57b0/CI 50196273109.
Žádné nové Auth účty, endpoint, hook nebo časované okno. Další krok je společný
pilot při připraveném klientu, potom živé přijetí a předání do běžného DEV režimu.
Google/Apple po MVP, celé registrační kritérium nadále otevřené.

**Produkční příprava je odložená.** Hotový
[místní profil](operations/PRODUCTION_RUNTIME_PROFILE.md) a
[čtecí inventuru14.12.](operations/PRODUCTION_READINESS_2026-12-14.md) zachovat.
Další instalační nástroje ani živé zřizování teď nezahajovat. Produkční profil
zůstává `off`; doména/site/SDK existují, aplikace ještě nebyla vydaná a
produkční podmínky zůstávají otevřené. Dosavadní váhy a doložený postup se nemění.

**MVP-19/20: společný balík je dokončený a nasazený v DEV.**
[Výsledek a matice](operations/WEB_REGRESSION_2026-12-13.md#dev-result):
a1e9f49/úplné CI49172092278 success,828 klientských testů a240 nových variant;
DEV Hosting a53e2f54cf44548c a 68+4 veřejných hashů ověřených.
Popisky identity jsou celé a sémanticky navázané; serverová konfigurace je zachovaná.
Následuje jeden společný ruční blok; již přijaté Business/feed piloty se neopakují.
Živá přístupnost/rozložení a společná regrese se nezavírají místními testy.
Žádné nové účty/obsah nebo serverové změny; váhy zůstávají stejné.

**Business identita má dokončený DEV pilot včetně pauzy a návratu klienta.**
[Výsledek a důkazy](plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#client-pilot-complete):
c51fe72/úplné CI49052966778 success, Hosting00bd486390eb9de6,68+4 veřejných hashů
a pět vybraných Functions active. Uživatel potvrdil odmítnutí duplicity,
opravu/vrácení názvu, pauzu, skrytou opravu v návratovém webu a definitivní
odmítnutí původního čekajícího požadavku po obnově. Závěrečné čtení potvrdilo
revizi2, právě2 korekční audity/potvrzení s původními7 dny,2 claimy a18 chráněných
záznamů beze změny. Žádné nové Auth/obsah a žádný další ruční test této části.

**Business texty a pokyny jsou dokončené v DEV.**
[Výsledek a důkazy](plans/BUSINESS_REVIEW_GUIDANCE.md#dev-result): c55d3ac,
úplné CI49142775288 success, Hostingd7c53bb92540969c a68+4 veřejných hashů.
Pravdivá registrace/stav v aplikaci, adminská oprava identity a zavřené
rozbalovací pokyny jsou ve všech10 jazycích; mobilní/layout/klávesnicové
regrese prošly. Všech38 Functions, oboje Rules, oba joby a runtime přepínače
jsou zachované; žádné nové fixture/Auth nebo datové zápisy.

**Historický Business pilot a související DEV akceptace jsou dokončené.** Vlastník13.12. schválil
[cílenou opravu staré fixture a běžné smazání účtu](plans/BUSINESS_PILOT_COMPLETION.md).
[Oprava je hotová](plans/BUSINESS_PILOT_COMPLETION.md#dev-result): a3a5226 má
úspěšné úplné CI49152965421,991 nástrojových/123 Business testů; v DEV proběhly
přesně3 zápisy a kontrolní opakování0 zápisů. Archiv, audity a původní lhůty
jsou zachované; nasazení se nezměnilo. [Vlastní smazání i serverová kontrola](plans/BUSINESS_PILOT_COMPLETION.md#owner-deletion-complete)
prošly13.12.: Auth neexistuje, job je `content-archived`, purge je plánovaný
na původní +60 dní. Tři archivy a audit zůstaly v původních lhůtách.
Uzavřené jsou příslušné DEV akceptační podúseky; celé MVP-17/18 se tím neuzavírá.
**Další práce:** jeden společný ruční blok podle aktuální matice MVP-19/20;
potom vymezit dosud neprokázané scénáře a jejich konkrétní bezpečné cíle.
Společná regrese a produkční brána zůstávají samostatné.
Neopakovat přijaté logo, pobočkové a identitní piloty. Zrušenou kapacitní
kampaň neobnovovat; závěrečná optimalizace zůstává na konci MVP.

Následující dokončené kontrolní body jsou historické podklady. Aktuální
další krok je zbývající akceptace výše, nikoli opakování příprav.

**Společná místní integrace Business identity je dokončená.**
[Přesný zdroj aec07ba, úplné CI49037144156 a čtecí inventura](plans/BUSINESS_IDENTITY_CORRECTIONS.md#integrated-ci-inventory-result):
oprava polohy i kvóty poboček převzaté a společně ověřené; 2 původní kolidující
testovací profily zůstaly beze změny. Firebase/Auth zápisy 0/0, bez nasazení.
Další práce je [konkrétní DEV balík schválený 13.12.](plans/BUSINESS_IDENTITY_CORRECTIONS.md#dev-transition-proposal):
nová doložená legacy výjimka, změna jediného syntetického čísla, chráněný
živý operátor a zapojení. Ruční identitní kontrola až na jeho konec; uzavřené
pobočkové testy se neopakují. Kapacitní měření zůstávají zrušená, váhy beze změny.

**Místní Business identita, úplné CI a čtecí inventura jsou dokončené.**
[Výsledek a přesný zdroj7356d11](plans/BUSINESS_IDENTITY_CORRECTIONS.md#ci-inventory-result)
mají [úspěšné úplné CI48651806742](https://github.com/MikeyBeatz/ShoutOut/actions/runs/48651806742).
Inventura potvrdila potřebu dořešit kolizi původních testovacích identit a
legacy původ. Nic se nepřevzalo ani nenasadilo; přesné podklady jsou jen místně.
[Další konkrétní balík, schválený 13.12.](plans/BUSINESS_IDENTITY_CORRECTIONS.md#dev-transition-proposal):
nové auditované převzetí, oddělení syntetické identity, chráněný operátor
a řízené DEV zapojení. Bez nových Auth nebo obsahu; ruční průchody až na konec.
Původní etapa končila čtením; 13.12. byl samostatně schválen přechod uvedený v úvodu.


**Pobočkové prémium a limity mají uzavřenou DEV akceptaci i úklid.**
[A/B](plans/BUSINESS_BRANCH_PREMIUM.md#branch-pilot-complete) a
[C/D/E](plans/BUSINESS_BRANCH_PUBLICATION_LIMITS.md#functional-pilot-complete):
48h/72h a nároky poboček, odebrání, nezávislý odstup, konkrétní odmítnutí E
a opakování přijaté; všech5 vlastním smazáním v historii, archiv a potvrzení
ověřené. Čítače2/3 a souhrn5 zachované. V tomto úseku další ruční test není.
Další práce je Business identita; místní integrace vydaných oprav je v úvodu,
schválené živé převzetí navazuje v úvodu.

**První povolení polohy: DEV oprava potvrzená, navazuje pobočkový pilot.**
[Ověření a nasazení](https://github.com/MikeyBeatz/ShoutOut/blob/56ac3c6069300ae095aba553ed9f662d1d25de38/docs/operations/FEED_LOCATION_STARTUP_2026-12-12.md):806 testů/analýza a úplné CI48979722063 prošly,
Hosting9ab6bfb7c8c29caf, 68+4 hashů a zachování serverového stavu doložené.
Vlastník12.12. potvrdil pokračování po kontrole opravy. Pobočkový pilot již
vytvořil A a narazil na upřesnění limitů; aktuální priorita je v úvodu.
Před budoucím vydáním Business identity doložit společné přesné ověření opravy
z `fix/feed-location-startup`; nová integrační větev ji již ve zdrojích má.
Živý přechod identity má vlastní rozsah schválený 13.12. a uvedený v úvodu.



**Nastavení maximální vzdálenosti je nasazené a automaticky ověřené v DEV.**
[Kontrakt, testy a skutečné vydání](operations/FEED_DISTANCE_SETTINGS_2026-12-06.md#dev-result).
Na feedu zůstanou jen řazení/kategorie; výchozí50 km a menší zvolený strop se
ukládají k účtu. Prázdný feed strop nezvyšuje, propagace respektují také20km mez.
24 Rules a19 souběžných klientských regresí prošlo. Zdroj4d8d733 má úspěšné
[úplné CI47654143682](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47654143682)
včetně792 Flutter testů; Hosting360471ea8ae4e014 a úzké Rules ověřené,
68+4 veřejných hashů a401 ochrany. Vlastník potvrdil telefon bez závady;
[rozsah potvrzení](operations/FEED_DISTANCE_SETTINGS_2026-12-06.md#phone-accepted)
nenahrazuje samostatný test druhého zařízení nebo skutečné čtečky.
Žádné nové Functions/indexy, fixture, účty nebo retenční změny;
stávající váhy a počítání zůstávají.

**Business regrese prošla, mobilní oprava je nasazená a automaticky ověřená v DEV.**
[Výsledky, skutečné mezery a zbývající brány](operations/BUSINESS_ACCESSIBILITY_REVIEW_2026-12-06.md).
47 serverových/Rules +26 logo/Storage +45 klientských testů; rozložení 1 520
kombinací a klávesnice 60 bez selhání. Mobilní ovládání: 48px cíle,
popisky/stavy pro čtečku, zalamování místo zmenšování a doložený kontrast.
240 kombinací 320/390 px, písmo 1×/2×, deset jazyků a oba motivy prošlo.
[Úplné CI 47584932119](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47584932119)
prošlo (785 Flutter testů); [web 99253cd je nasazený a ověřený v DEV](operations/BUSINESS_ACCESSIBILITY_REVIEW_2026-12-06.md#dev-result).
Hosting 1a3e409b1b1c0810, 68+4 souborů ověřených, server/Rules/joby zachované.
Telefonní prohlídku vlastník potvrdil; skutečná čtečka a společná závěrečná regrese
zůstávají otevřené. Místní pojistka duplicity má vlastní dokončený balík
uvedený v úvodu; další krok je návrh sporů, oprav identity a podmínek jejího
živého přechodu. Business produktové podmínky a produkční brány
zůstávají otevřené, stejně jako celá MVP-18/MVP-19. Počítání ani váhy se nemění.

**48hodinová publikace a ruční Business prémium: DEV pilot i úklid dokončené.**
[Přechod a skutečné ověření](plans/BUSINESS_PREMIUM_48H.md#dev-rollout-results).
Runtime Functions598b87f / [úplné CI47533217341 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47533217341).
Web bbe4b37 / [úplné CI 47569614951](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47569614951) success, Hosting 8a7ec9e894e88766.
Nová setBusinessPremium +2 aktualizace, pouze8 řádků Rules;37 ACTIVE Functions,
staré/kompatibilní revize ukončené,68+5 veřejných hashů a Auth ochrany ověřené.
TestBusiness prémium po ručním vypnutí neaktivní (revize 2), oba audity TestAdmin ověřené.
A/B potvrdily 48 hodin a archiv, B před aktivací neaktivní kartu.
Původní data zachovaná. Schválená obnova feedu a dočasné „Právě publikováno“
mají [70 cílených testů a čistou analýzu](plans/BUSINESS_PREMIUM_48H.md#post-publication-local-result).
Oprava je nasazená pouze v DEV; klientský test A potvrdil okamžité zobrazení nahoře.
Prémiový C potvrdil přesně 72 hodin, obě promo funkce, archiv i horní náhled.
Rozbalovací karta je nasazená v DEV po 40 cílených testech, čisté analýze a úplném CI.
Klientská kontrola karty, její uzamčení a zachování publikovaných voleb C prošly.
[Úklid A/B/C je dokončený](plans/BUSINESS_PREMIUM_48H.md#dev-pilot-complete): deleted,
historie/archiv/potvrzení zachované; původní „Promo carusel“ aktivní, jedno promo místo.
Další krok je souhrnná Business regrese a kontrola zbývajících kritérií MVP-18;
žádný další ruční test tohoto dílčího pilotu není otevřený. Samostatné úplné CI čtecího ověřovače2c897c5 také úspěšně prošlo.
Celé MVP-18 zůstává otevřené; váhy a již hotové body se nemění.

**Business promo BL-026: DEV, klientský pilot i úklid dokončené.**
[Akceptace a serverové důkazy 5. prosince](plans/BUSINESS_PROMO_LIMIT.md#dev-pilot-complete). Web7590b3c /
úplné CI47436464802 success, Hosting ebde8d2d04ad0e27; backend7fbea3b /
úplné CI47383021430. Správná hláška, kombinace obou promo voleb jako jedno
místo a opakování C po uvolnění ověřené. Všechny tři A/B/C deleted,
žádný čtvrtý Shout. Historie, archiv a potvrzení operací zachované.
Původních osm Shoutů a veškeré provozní nastavení beze změny; žádné nové Auth.
Další ruční test tohoto pilotu není otevřený. Následuje společná Business
regrese a kontrola zbývajících kritérií MVP-18; celý milník zůstává otevřený.
Váhy se nemění, dokončené implementační/ověřovací podúseky dostaly nové důkazy.

**Zátěžová kampaň je zrušená; optimalizace patří na konec MVP.**
[Rozhodnutí a závěrečný blok](operations/MVP_FINAL_OPTIMIZATION.md):
neobnovovat cloudový test, generátor, kredity ani rezervace. Z běžného CI
vyřadit obě samostatná kapacitní měření; zachovat funkční, bezpečnostní a
retenční regrese. Po dokončení funkcí provést profilování a cílenou optimalizaci
aplikace, přenosů, databázových operací a údržby; potom společnou regresi a
startovní bránu. Již hotové části a pevné váhy zůstávají zachované.
Samostatný nedokončený úklid kapacitního projektu není obnovením kampaně.

**Kapacitní pokus se 100 relacemi skončil před zátěží na odmítnutém billing.**
[Skutečný výsledek](operations/CAPACITY_K6_PROTOCOL_2026-12-04.md#live100-continuation-attempt).
cf4897a /[úplné CI 47335880173 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47335880173).
Settlement a jediný nový ACK jsou ověřené, staré doklady zachované. Obnovení
původního kapacitního projektu prošlo, připojení billing vrátilo 403.
Žádné nové účty, Shouty, nasazení ani měřená zátěž nevznikly.
Cleanup prokázal absenci DB/Auth, ale Artifact Registry blokuje audit bez billing.
Projekt je ACTIVE, billing vypnutý; úklid není dokončený. Zbývá 634 původních
cleanup slotů. [Úzký návrh odstavení](operations/CAPACITY_K6_PROTOCOL_2026-12-04.md#live100-restore-only-shutdown-proposal)
nebyl schválen. Jde o poslední historický stav, nikoli novou živou kontrolu.
Kampaň je nyní zrušená; staré souhlasy a rozpočty se pro další běh nepoužijí.
Místní příprava zůstává doložená, cloudové ověření 100 ani 5 000 relací není
hotové a neoznačí se za splněné. Otevřená váha navazuje na závěrečnou optimalizaci.

**Start feedu a DEV přenosový pilot jsou živě ověřené a uzavřené.**
[Potvrzená chyba, reprodukce a konkrétní rozsah](operations/FEED_STARTUP_VISIBILITY_2026-11-30.md).
b497df2 / [úplné CI 46530957472 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46530957472),
DEV Hosting ea5d5b3621606b68. Prošlo 737 klientských, 75 cílených a 7 Chrome testů,
analýza/formát; 68+5 veřejných hashů a zachování backendu/dat ověřené.
Viditelnost pro načítání je oddělená od fokusu pro přečtení, bez nových časovačů.
Vlastník potvrdil první Ctrl+R bez pomocné obnovy, oba účty a nový testovací
Shout. Jeho vlastní smazání, archiv a přesná sedmidenní historie jsou serverově
ověřené; předchozích šest zdrojů a tři žádosti zachované. Původní A/B i nový
test jsou deleted a původní pilot je finished. [Důkazy](operations/FEED_STARTUP_VISIBILITY_2026-11-30.md#client-accepted).
Další ruční test tohoto úseku není otevřený. Kapacitní cloudový plán je
odložený; nyní pokračuje vývoj Business promo a zbývající MVP regrese.
Cloudový test 5 000 relací, produkce a celé MVP tím nejsou přijaté.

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

**Deset jazyků a výběr před přihlášením jsou v DEV.**
[Rozsah a důkazy](operations/LANGUAGE_EXPANSION_2026-11-30.md). 1480ca0 / úplné CI 46413679853 success,
Hosting 7b42e65db4d27566. Rules mění pouze tři seznamy jazyků; server a původní data zachované.
Technický audit je dokončený výše; odložené ruční a odborné revize zůstávají otevřené.

**Soukromé odpovědi: oprava je v DEV, vizuální kontrola odložená.**
[Příčina, implementace a ověření](operations/PRIVATE_REPLY_UI_2026-11-30.md).
Místně17 cílených/660 celkových klientských testů a analyzátor prošly.
4f97e3a / úplné CI46388107260 success, Hosting5ffbd2f1496bc20f; veřejné hashe
a zachování serveru/dat ověřené. Ruční vizuální kontrola až ve společném bloku.
Feedový pilot je uzavřený; tato vizuální kontrola zůstává ve společném bloku.

**DEV pilot optimalizovaného čtení je uzavřený.**
[Souhrn a původní checkpointy](operations/FEED_READ_DEV_ROLLOUT_2026-11-30.md).
Skutečné SDK 2/0/1, oba směry podpisové kompatibility, HTTP bez Content-Encoding,
opravený první start a vlastní smazání všech tří testů jsou doložené.
Server getfeedpage-00014-zaw/13c4212, web b497df2. Cloudová kapacita zůstává otevřená.

**Místní optimalizační balík čtení je dokončený včetně úplného CI46363909690.**
[Vypnutá implementace a audit](operations/FEED_READ_OPTIMIZATION_2026-11-30.md):
závěrečná transakční kontrola autorů, menší kompatibilní přenos, skutečný
loopback HTTP přenos s kompresí a celý navazující pohybový průchod.
Zdrojové měření33bbd09 a společný CI zdroje e0789ac jsou ověřené. Žádná generace se neruší.
Další krok je dokončit výše uvedenou [DEV aktivaci a pilot](operations/FEED_READ_DEV_ROLLOUT_2026-11-30.md).
Cloudová kapacita tím není doložená; váhy/stavy stupnic se nemění.

**Současný místní kapacitní balík je dokončený včetně úplného CI46322518531.**
[Měření B2–B4/archivu/údržby a návrh škálování](operations/CAPACITY_CURRENT_STACK_2026-11-30.md).
Navazující schválená implementace výše měří opakovaná čtení ve stejném
požadavku, menší metadata/důkazy a audit kompatibilních generací.
Neaktivovat infrastrukturu ani nerušit generace bez samostatného souhlasu.
Cloudový test5 000 relací, měřená produkční konfigurace a kapacita dlouhodobého
úklidu zůstávají otevřené. Již započtené lokální body získávají nové důkazy;
váhy/metodika a procenta se tím nemění. Pro tento balík není ruční test potřeba.

**MVP-13 geografie je dokončený v DEV.** Skutečné API, cache A/B bez další
provider rezervace, ISO fallback, původní archivní podklad i rozhodnutí
TestAdmin potvrzené. Oba testovací Shouty deleted,0 aktivních testů; historie,
archiv a potvrzení mají normální schválené termíny. Další ruční geo test není otevřený.
[Důkazy a hranice](plans/GEOGRAPHY_DEV_ROLLOUT.md#dev-pilot-complete).
**Následuje:** dokončení zbývajících funkcí a otevřených vad; závěrečná
optimalizace až na konci MVP před společnou regresí a startovní akceptací.
Bez nového produktu, placeného load testu či změny infrastruktury tímto zápisem.

**Souhrnná revize je dokončená.** [Nálezy, důkazy a navazující matice](operations/MVP_COMPLETED_WORK_REVIEW_2026-11-27.md).
DEV feed a archivní pilot jsou uzavřené; celé MVP, produkce a společná ruční
regrese zůstávají otevřené. Aplikace ani živé prostředí se při revizi neměnily.

**Navazující oprava F-01/F-02/F-06 je hotová v DEV.**
[Úplné CI přesného zdroje, skutečné nasazení a jeho meze](operations/MVP_AUTHORITY_READ_FIX_2026-11-28.md#dokončené-dev-nasazení-a-ověření).
Pouze dvě čtecí Functions a Firestore/Storage Rules; žádné nové fixture/účty,
změny webu, prostředků či plánovačů. Celé otevřené milníky tím uzavřené nejsou.

**F-04 má uzavřený DEV pilot i úklid.**
[Důkazy a meze akceptace](plans/MODERATION_QUEUE_COMPLETENESS.md#dev-pilot-complete):
50→52 bez skoku, dvě hlášení jednoho Shoutu, TestModerator/TestAdmin,
filtr CZ/DE a pauza/návrat otevřené karty; control active 4. Testovací
obsah odstraněný, původní obsah/žádosti a 8 sedmidenních potvrzení zachované.
Celá společná regrese moderace zůstává otevřená; pevné váhy se nemění.

[Dokončená geografická DEV akceptace](plans/GEOGRAPHY_DEV_ROLLOUT.md#dev-rollout-results).

1. **F-03 Business logo má uzavřený DEV pilot i úklid.**
   [Důkazy](plans/BUSINESS_LOGO_RUNTIME_READINESS.md#dev-pilot-complete): A/B, obnova/druhá karta,
   neutrální načítání, CAS HTTP412, pauza/čtení/návrat a finální sova potvrzené.
   Server finished: 7 complete potvrzení s původními 7 dny, 0 logo souborů,
   obě profilové reference prázdné, journal bez pending/cleanupAt; control active4.
   Operátor81e746f /úplné CI46199090891; web74cf1af a server978bd72 zachované.
   Žádný další ruční logo test, kvóty se neresetovaly. Nyní ověřit zbývající
   již plánovaná Business/geografická kritéria a připravit další ucelený úsek.
   F-05: firma si volí přesnou adresu nebo oblast/město sama bez dalšího ověření.
   Geografie mvp-13 je uzavřená v DEV; celé Business/MVP a společná regrese zůstávají otevřené.
2. Dokončit provozní pojistky a právní/UX/překladové minimum. Na konci MVP
   provést [závěrečnou optimalizaci](operations/MVP_FINAL_OPTIMIZATION.md),
   potom společný ruční blok mvp-20 a startovní bránu mvp-24. Zrušenou
   zátěžovou kampaň neobnovovat. Ruční testy seskupit až po opravách.

Známé menší body: oprava motivu/akcí soukromých odpovědí je v DEV, živá kontrola čeká;
reprodukované blokace odloženého přečtení a prvního startu feedu jsou uzavřené.
Ostatní nálezy nejsou automaticky schválenou implementací. Žádné nové Auth/fixture
se pro revizi ani opravu nevytvářely, produkce/main zůstaly beze změny.

Pracovat po [ucelených schválených úsecích](operations/RELEASING.md#development-checkpoints):
cílené místní kontroly průběžně, společný push/CI na konci celku před
nasazením. Nezaměňovat dokumentaci, test, nasazení a živou akceptaci.
Souhrnná revize nezvyšuje pevné váhy ani nezavírá zbývající implementaci.
Úplné starší checkpointy zůstávají v [archivu](archive/README.md).

## Hranice MVP

Dřívější cíl 100 000 účtů / 5 000 současně aktivních uživatelů není prokázanou
kapacitou vydání. Zátěžová kampaň je zrušená; před startem platí
[závěrečná optimalizace a popis provozních mezí](LAUNCH_READINESS.md#capacity-target).

MVP je pro tento projekt **produkčně provozovatelná veřejná webová aplikace
ShoutOut pro běžné uživatele a Business účty**. Obě části stávajícího webového
rozhraní musí být dokončené a funkční: registrace a správa účtu, feed a tvorba
Shoutů, interakce, veřejné profily, Business registrace a aktivace, pobočky,
loga a dosavadní bezplatné propagační funkce. Současné webové moderační
rozhraní musí umožnit bezpečný provoz této veřejné aplikace. Všechny
rozpracované toky, které tyto funkce potřebují, se dokončí před vydáním.

Webová aplikace bude na `go.shoutout-app.eu` ve stávajícím produkčním projektu
`shoutout-production-a1b34`, který sdílí se vstupní stránkou na `shoutout-app.eu`.
Každá část bude mít vlastní Hosting site, obsah a nasazování. Vývojový web a
data zůstávají v projektu `shoutout-dev-46c81`. Produkční SDK konfigurace je
v `config/prod.json`; app Hosting site `shoutout-go-a1b34` je vytvořený a
propojený s registrovanou webovou aplikací. Vlastní doména je `Connected` a má
platné HTTPS; runtime služby a první nasazení aplikace ještě zbývají.

Android a iOS, jejich distribuce a Business monetizace formou předplatného
zůstávají v plánu po webovém MVP. Již při webovém MVP musí mít bezplatné
Business funkce bezpečná oprávnění a datový základ oddělený od ceny, aby
pozdější předplatné, platby a fakturace nevyžadovaly zásadní změnu účtů. Veřejné
vydání webu nadále vyžaduje produkční, bezpečnostní, právní, testovací a
provozní minimum v `docs/LAUNCH_READINESS.md`.

### Původní základ MVP (9 milníků)

1. ✅ <a id="mvp-01"></a> Základní registrace, ověření e-mailu, právní souhlas a profil.
2. ✅ <a id="mvp-02"></a> Lokální feed, vytvoření a životní stav Shoutu.
3. ✅ <a id="mvp-03"></a> Komentáře, odpovědi, reakce, ukládání, blokace a hlášení.
4. ✅ <a id="mvp-04"></a> Veřejné profily, Follow a oznámení uvnitř aplikace.
5. ✅ <a id="mvp-05"></a> Business registrace, pobočky a důvěryhodná ruční aktivace s auditem.
6. ✅ <a id="mvp-06"></a> Moderátorské rozhraní, role, regionální rozsahy a základní Rules ochrana.
7. ✅ <a id="mvp-07"></a> Web jako funkční vývojový cíl se sedmi jazyky.
8. ✅ <a id="mvp-08"></a> Automatické Flutter a Firestore Rules testy zapojené do CI.
9. ✅ <a id="mvp-09"></a> Připravit `go.shoutout-app.eu` a Hosting pro aplikaci odděleně od
   stávající prezentace. Ověřeno 25. října 2026: samostatný site, propojená
   webová aplikace, DNS a aktivní HTTPS. Produkční release patří do navazujících
   milníků a zatím není nasazený.

### Navazující milníky před MVP (15)

1. ⬜ <a id="mvp-10"></a> Nakonfigurovat aplikaci ve stávajícím projektu `shoutout-production-a1b34`,
   oddělit její Hosting site od vstupní stránky a bezpečně oddělit vývojová
   a produkční data i nástroje.
2. ⬜ <a id="mvp-11"></a> Ověřit doručitelnost e-mailů, produkční Auth domény, Action URL a šablony.
3. ⬜ <a id="mvp-12"></a> Ověřit polohu, feed a publikování v mobilním i desktopovém prohlížeči
   mimo Litoměřice.
4. ✅ <a id="mvp-13"></a> Nasadit geografické obohacení, provést backfill a ověřit regionální data
   potřebná pro stávající moderaci.
5. ⬜ <a id="mvp-14"></a> Automatizovat expiraci Shoutů, mazání podkolekcí a dokončení 60denní
   retence účtu.
6. ⬜ <a id="mvp-15"></a> Dokončit webový App Check a ochranu registrace; vynucení zapnout až po
   ověření metrik.
7. ⬜ <a id="mvp-16"></a> Zavést důvěryhodnou serverovou bránu pro zápisy obsahu, čítače, polohu,
   idempotenci a limity proti spamu.
8. ⬜ <a id="mvp-17"></a> Dopracovat bezpečné moderátorské operace a jejich audit pro veřejný web,
   včetně zamítnutí a pozastavení Business účtů.
9. ⬜ <a id="mvp-18"></a> Serverově vynutit pravidla současných bezplatných Business funkcí a
    zachovat oddělení oprávnění od budoucí ceny.
10. ⬜ <a id="mvp-19"></a> Dokončit audit překladů, přístupnosti a rozložení webu v mobilní i
    desktopové šířce pro všech deset jazyků.
11. ⬜ <a id="mvp-20"></a> Projít všechny webové ruční regresní scénáře běžného, Business i
    moderačního účtu včetně pomalé nebo přerušované sítě.
12. ⬜ <a id="mvp-21"></a> Doplnit skutečného provozovatele, podporu, právní kontrolu a proces práv
    subjektů údajů.
13. ⬜ <a id="mvp-22"></a> Nastavit monitoring, rozpočty, kvóty, zálohy, obnovu, rollback a
    provozní metriky; na konci MVP dokončit cílenou optimalizaci výkonu a nákladů.
14. ⬜ <a id="mvp-23"></a> Spustit CI a produkční webový build a odstranit blokující vady.
15. ⬜ <a id="mvp-24"></a> Splnit webovou rozhodovací bránu v `docs/LAUNCH_READINESS.md` a výslovně
    přijmout nebo odstranit zbývající rizika.

### Práce po MVP

Dokončení a rozšíření registrace/přihlášení přes **Google a Apple** patří
podle rozhodnutí vlastníka17.12. výslovně sem:
[plán poskytovatelů a propojení identit](plans/SOCIAL_SIGN_IN.md).
Současná ochrana registrace tím není odložená.

Po MVP patří vydání Androidu a iOS, kompletní placená Business monetizace,
interaktivní tutorial, telefonní ověření, FCM push a fan-out sledujícím a
obecné žebříčky či gamifikace. Tyto plány se neruší; zůstávají v detailním
backlogu v [BACKLOG.md](BACKLOG.md) se štítkem **Po MVP**.

Nově po MVP: [soukromé odpovědi v Mé shouty → Komentáře](plans/roadmap/PRIVATE_REPLY_HISTORY.md)
podle [bl-158](BACKLOG.md#bl-158). Jde o osobní přehled se zachováním soukromí;
do aktuálního dokončování MVP tuto implementaci nezařazovat.

Osobní přečtení, synchronizace zařízení, unread-first v Nejblíž a číslovaný
indikátor novinek (B1–B4) sem nepatří: vlastník je vybral před MVP.

Navazující mobilní etapa zachovává fyzické testování Androidu, Play Integrity,
podpis a Google Play, stejně jako sestavení iOS na Macu, App Attest, fyzický
iPhone, TestFlight a App Store. Úplný postup je v
`docs/plans/roadmap/MOBILE_DISTRIBUTION_PLAN.md`. Navazující Business etapa zachovává
záměr předplatného, otevřené rozhodnutí o placeném dosahu a Founder
zvýhodnění, platební integraci, fakturaci a důvěryhodné statistiky propagace
podle `docs/plans/roadmap/BUSINESS_MONETIZATION.md`. Business tokeny ani jejich nákup a
čerpání se neplánují. Ověření firmy přes
registry bylo naopak výslovně zrušeno; webové MVP počítá s ruční aktivací.

## Další otevřené oblasti

- [Produkce, App Check, antispam, moderace, retence, monitoring a závěrečná kontrola](MVP_SERVER_PLAN.md).
- [Produktové, grafické, překladové a Business podúkoly včetně všech původních checkboxů](BACKLOG.md).
- [Prezentační web a www přesměrování](BACKLOG.md#prezentační-web-před-mvp).
- [Povinná předstartovní brána](LAUNCH_READINESS.md).
- [Význam štítků a historická rozhodnutí](archive/README.md).

## Údržba dokumentace

Dokončený podkrok vyřadit z nejbližší práce a ponechat odkaz na výsledek v
PROJECT_STATUS nebo příslušném plánu. Nepoužívat názvy „bod 1/2“ bez kontextu.
Nový požadavek nejdřív zařadit do BACKLOG, nikoli do historie TODO.
Role dokumentů a kontrolní příkaz: [DOCUMENTATION_MAINTENANCE](DOCUMENTATION_MAINTENANCE.md).
Úplný předchozí obsah je zachovaný v [archivním indexu](archive/README.md).
