# ShoutOut – aktuální stav pro navázání práce

## MVP-19 a MVP-20 · Ruční kontrola 22. 12. 2026

[Safari na iPhonu a Chrome na počítači](operations/WEB_REGRESSION_2026-12-13.md#manual-dec22)
doplnily ověření rozložení a přístupnosti na DEV `23ed716`. Uživatel
potvrdil VoiceOver, ovládání klávesnicí, čitelnost potvrzovacího tlačítka
a oba motivy soukromých odpovědí. MVP-19 je uzavřený. V MVP-20 uživatel
hlásil, že při Slow 4G obnova feedu stále běžela. Síťovou část ponechat
otevřenou do ověření chování při výpadku i návratu online.

## MVP-15 · Nouzový návrat 22. 12. 2026

[Místní zkouška](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#local-emergency-return)
ověřila předání obnovy z druhé kopie při ztrátě disku a CI, souběh
pracovních kopií i pozdní účinek zápisu. Prošlo 349/349 testů registrace
a 26/26 scénářů v izolovaném Chromu. Web s přednačtením se místně sestavil.
Zdroj `355866c` prošel [úplným CI 51099746911](https://github.com/MikeyBeatz/ShoutOut/actions/runs/51099746911)
včetně všech 29 povinných kontrol.
DEV zůstává na `23ed716`. Další krok je schválení přesného vydání a
[jednoho pilotu](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#native-pilot-proposal)
po ověření nezávislé zálohy. Bez živé změny nebo nové registrace.

## Načítání účtu a obsahu 22. 12. 2026

[DEV web 23ed716](operations/WEB_REGRESSION_2026-12-13.md#loading-logo-dev)
používá [animované logo při vstupu](operations/WEB_REGRESSION_2026-12-13.md#account-loading-logo)
i při [načítání obsahu](operations/WEB_REGRESSION_2026-12-13.md#content-loading-logo).
Běžné čekání na účet už nenabízí „Log out“. Prošla analýza, 200 cílených
testů, 63 kontrol v Chromu a úplné CI. V DEV souhlasilo 68/68 souborů.
[V Safari na iPhonu](operations/WEB_REGRESSION_2026-12-13.md#manual-dec22)
prošel start bez „Log out“, omezení pohybu i první otevření moderace po
změně jazyka na angličtinu, francouzštinu a češtinu. Nativní aplikace se nevydávala.

## Vstup do moderace na mobilním webu 22. 12. 2026

Na DEV ve verzi `f9d1934` se moderace na iPhonu otevřela se zpožděním.
V místním WebKitu se potvrzení odběru profilu zdrželo i při změně motivu.
[Cílená úprava přenosu a návratu](operations/WEB_REGRESSION_2026-12-13.md#safari-firestore)
prošla analýzou, 87 klientskými testy, 9 kontrolami v Chromu a 17 vstupy
v místním WebKitu bez P1 a bez hromadění domovských stránek.
Po [vydání 4b2516b](operations/WEB_REGRESSION_2026-12-13.md#safari-firestore-dev)
uživatel potvrdil zlepšení v Safari. Změnu přenosu zachovává i nové vydání.

## MVP-15 · Ochrana registrací 21. 12. 2026

[Příprava dalšího auditu](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#native-audit-preview)
prošla 154 testy nástrojů a 26 scénáři v Chrome. Čtecí náhled ověřil
stávající Identity Platform v DEV. Režimy e-mailové reCAPTCHA a App Check
pro Auth a Firestore jsou OFF. Při neúplných datech se sběr zastaví.
[Tři pravidla v DEV](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#notification-deferred)
jsou vypnutá. Doručení je odložené do zřízení adresy.

[Místní příprava](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md)
zahrnuje přednačtení reCAPTCHA, diagnostiku rozhodnutí bez údajů o účtu
a tři vypnuté návrhy upozornění. Prošlo 66 Flutter testů, 24 scénářů
v Chrome, 33 serverových testů, 116 testů nástrojů, analýza, lint a sestavení.
DEV zůstává na vlastní ochraně bez nativního vynucení.
[Úplné CI 50772395869](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50772395869)
na zdroji `470514e` prošlo napoprvé.
Bez nových účtů, zaslaných upozornění a nasazení.

## Evidence limitů obsahu 21. 12. 2026

[AU-03](MVP_SERVER_PLAN.md#au03-dev) je v DEV uzavřený. Prošlo 171 místních
regresí a úplné CI. Ověřená pravidla uzavírají zbývající přímé zápisy
do obsahových limitů. V MVP-16 zbývá produkční přijetí až po dokončení
aplikace a optimalizace.

## Hlášky nad dialogy 21. 12. 2026

[Oprava klienta fcc3720](operations/WEB_REGRESSION_2026-12-13.md#dialog-feedback-dev)
je na DEV. Prošly analýza, 60 cílených testů, 5 scénářů v Chrome a úplné CI.
[Kontrola na iPhonu](operations/WEB_REGRESSION_2026-12-13.md#manual-dec22)
potvrdila červenou chybu i po uložení a přístupnost dialogu s VoiceOver.
Českou výslovnost značky a „Shoutů“ prověřit po MVP.

## Serverová správa přezdívek je v DEV aktivní od 21. 12. 2026

[Přechod ec95c9a](operations/NICKNAME_GUARD_INTEGRATION.md#dev-activation)
po [úplném CI](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50689362594)
zahrnul čtyři Functions, Firestore Rules a web. Ověřeno 9 převzatých
profilů, 9 potvrzení a 16 chráněných rezervací. Všechny tři kolekce
souhlasí, stav je `ready`. [Pilot jednoho osobního účtu](operations/NICKNAME_GUARD_INTEGRATION.md#dev-pilot)
potvrdil kolizi, změnu, omezení na 30 dní a vlastní smazání. Účet už není
v Auth, veřejný profil je anonymizovaný a úloha dosáhla `content-archived`.
Výmaz je naplánovaný na 19. 2. 2027. AU-01 a AU-02 jsou v DEV
vyřešené. Při pilotu byla hláška o obsazeném jménu špatně čitelná pod dialogem.

Zdroj 3b68d23 prošel místní sadou 15/15 a [úplným CI 50677928890](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50677928890).
V DEV skončilo všech deset úloh ve stavu `content-archived`. Účty v Auth
chybějí, veřejné profily jsou anonymní a rezervace zůstávají chráněné
do řádného výmazu 18. 2. 2027. [Výchozí inventura](operations/NICKNAME_GUARD_INTEGRATION.md#dev-transition-proposal)
doložila 9 profilů k převzetí, 15 držených a 1 doložený listopadový nález.

## Společná příprava přezdívek a registrace 20. 12.

[Integrovaný zdroj a kontroly](operations/NICKNAME_GUARD_INTEGRATION.md)
spojují 41b1577 s 9c7e135. Místní Flutter 934/934, Chrome 21/21, Firestore
90/90 a doplněná sada inventury 9/9. Zdroj c9ff668 prošel
[úplným CI 50653515742](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50653515742).
První inventura z 25 profilů označila 9 k převzetí, 4 držené při mazání
a 12 k prověření výše. MVP-15/16 zůstávají otevřené.

## Registrace 20. 12. – ochrana je v DEV aktivní

[6aab1a2](https://github.com/MikeyBeatz/ShoutOut/commit/6aab1a2ffaf98766d731777161e1e2d49c90d144) má [úspěšné úplné CI 50557488016](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50557488016).
Po [srovnání pěti verzí](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-denial-local)
prošel [pilot c90](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-c90-result).
Pauza zobrazila správnou hlášku bez spotřeby kvóty. Po otevření prošly obě
registrace, ověření e-mailů, reset osobního hesla, přihlášení a vlastní úklid.
Oba účty v Auth chybí. Po předání zůstal v DEV aktivní globální a IP limit.
Nativní režimy Auth zůstávají OFF/OFF. MVP-15 a MVP-16 jsou otevřené.

[Opravy klienta po pilotu](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#c90-client-dev-result)
z `9c7e135` obsahuje i web `ec95c9a`. Synchronizace čeká na přístup
k feedu, mazání pozastaví odběry a web zachová fokus při zobrazení hesla.
Prošlo 934 Flutter testů, izolované testy Chrome a kontrola 68/68 souborů.
Registrační pilot se neopakoval.

## Přezdívky – místní adopce a přechod mají úplné CI

[Schválený namespace balík](operations/NICKNAME_NAMESPACE_LOCAL_2026-12-19.md)
je ve větvi `feature/nickname-namespace-preparation`. Připravené jsou tři
auditní průchody, adopce pouze doložené shodné identity, atomická invalidace
pokrytí při změně namespace a kompatibilní pauza bez uvolnění rezervací.
Samostatné cílené sady prošly:21 jednotkových,20 transakčních a13 Rules testů.
Společná Business/přezdívková regrese263/263, účtová regrese75/75 a nástroje25/25
prošly bez vynechání; lint a dokumentace čisté. Základní Functions374 provedených
bez chyby,1152 emulátorových bez prostředí vynechaných; cílené emulátorové sady
jsou doložené zvlášť. Zdroj **41b1577130180b2dd84b09e51d8d6753339aaab5** je
pushnutý a má [úplné CI50488177133 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50488177133),
všech29 povinných kontrol/build ověřených proti přesnému SHA a workflow.
Příprava přezdívek proběhla místně bez skutečných Auth účtů.
Starý klient ani účtové úlohy nejsou návratovou verzí nové autority.

Následující starší zápisy zachycují stav v době jednotlivých kontrol.
Aktuální je [ověřené nasazení](#posledni-overene-nasazeni).

## Registrační pilot – zjednodušení má úplné CI, připraveno bez časového okna

[Dokončená příprava19.12.12:36 SEČ](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#simplified-preparation-complete)
zdroje **3941f166abf411ac8a8b823508e59dc69e85a299** má
[úplné CI50478888853 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50478888853),
všech29 kontrol/build. Místní unit1300, finálních140 cílených, izolované Chrome19+14,
lint a revize prošly; původní složený tools příkaz selhal na Chrome v sandboxu.
Kompaktní datový attempt nahrazuje další speciální recovery kód a čekání na
maintenance už neopakuje celé source/IAM proof. Arm/attach vyžadují zvláštní
potvrzení klienta, čerstvé ověření a původní30min mez; nejisté zápisy nemají retry.
Čistý release, artefakt/operátor a3 instalační balíčky jsou ověřené. Čtecí DEV
potvrdil stejných38 Functions, oba staré workery, web/Rules/job, OFF/OFF, bez
hooku/endpointu, staré retired/nepoužité scope a2 volné adresy. Nový místní
attempt298436d68b819d36234dbf02b74d52c7 má window null; původní globální okno closed.
0 cloudových zápisů/nasazení/nových Auth. Vlastník odložil ruční test; další
je navázat z čisté kopie3941f16 až při jeho dostupnosti. MVP-15/16 otevřené.

## Registrační pilot19.12. – workery nasazené, okno uzavřené po Logging429

[Nový pokus19.12.07:27–07:35 SEČ](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#log-recovery-stopped-rate)
nasadil oba workery zdroje **2d3ed8af16b93393d492df310e8ddba9d1faa8f7** /
[úplného CI50407912510 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50407912510),
všech29 kontrol/build. CLI exit0, zdroj, obě revize, prostředky/IAM a drain
jsou potvrzené. Čekání na maintenance zastavila Logging429; endpoint ani hook
nevznikly. Bezpečné detach/pause/seal/remove-endpoint dokončené, okno uzavřené,
scope retired/nepoužitý a dohled zastavený až po potvrzení. Čtení07:34 SEČ:
38 ACTIVE Functions, stejné web/Rules/oba joby, OFF/OFF a2 nepoužité adresy.
Nové revize accountdeletionrequestcreateddev-00029-pun / resumeaccountdeletionjobsdev-00034-zib.
Po pauze čtení07:36 SEČ vrátilo200 a skutečný maintenance budget16/count0.
To není zpětná živá akceptace.0 nových Auth účtů a0 ručních průchodů.
Skutečný Logging limit je60/min na projekt i projekt/uživatele, bez override;
náš cyklus mohl provést nejvýše8 čtení. Přesná příčina vyčerpání není doložená.
Původní záznamy a obě předchozí historie jsou zachované. Neotevírat další okno
automaticky; [konkrétní návrh čtecího čekání](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#bounded-read-recovery-proposal)
vyžaduje souhlas. MVP-15/16 zůstávají otevřené. Předchozí příprava je doložená v plánu.

## Registrační pilot18.12. – workery ověřené, pokus uzavřený před klientem

[Nový pokus](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#followup-stopped-log-proof)
po připravenosti vlastníka nasadil oba workery zdroje dae2480 /úplné
CI50397093344 success. CLI exit0, nové revize, zdroj, zachované prostředky/IAM
a doběhnutí jsou doložené. Pokračování se zastavilo na
`registration-workers-maintenance-log`: Logging API400 INVALID_ARGUMENT.
Čtecí diagnóza potvrdila neplatný výběr polí uvnitř `jsonPayload`; mezi tím
jedno čtení dostalo429, jeho přesná kvóta se nezjišťovala. Endpoint/hook nevznikly.
Detach/pause beze změny, seal dokončený, remove-endpoint potvrdil uzavření.
Čtení18.12.23:51 SEČ:38 ACTIVE Functions, obě nové worker revize, stejný
Hosting/Rules/job, OFF/OFF, scope paused/retired/nepoužitý a obě adresy volné.
Dohled byl zastavený až po tomto potvrzení.0 nových Auth účtů/ručních registrací.
Původní setup/7 potvrzení i první nejistý worker pending zůstaly zachované;
nový worker ledger má skutečné potvrzení skupiny a pending null.
Nové okno se automaticky neotvírá. Připravený [navazující konkrétní návrh](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#log-proof-recovery-proposal)
vyžaduje souhlas; MVP-15/16 zůstávají otevřené. Níže je předchozí příprava.

## Nový registrační pokus – předchozí dokončená příprava

[Navazující balík](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#followup-local-result)
je ve větvi `fix/registration-guard-followup`. Pevný nový `followup.json`
zachovává původní setup/7 potvrzení, retired scope a nevyřešený worker pending;
nic z původního pokusu se nepřepíše na úspěch. Cílené sady60/60 a56/56,
emulátorové instalační/Rules12/12, unit1243/1243 a lint prošly. Po selhání
Chrome v sandboxu prošly samostatné izolované Chrome sady19+14; původní
složený příkaz zůstává neúspěšný. Zdroj **dae2480c9b5c927b4fde584337b31122a6d64e7a**
je pushnutý a má [úplné CI50397093344 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50397093344),
všech29 povinných kontrol/build. Release brána potvrdila čistý přesný zdroj,
artefakt a operátor. Čtecí inventura18.12.23:32–23:35 SEČ prokázala nezměněný
DEV, paused/retired starý scope s počtem0 bez IP/receipt a dvě nepoužité adresy.
Místní `followup.json` je připravený; všechny3 instalační balíčky mají závislosti.
Původní JSON doklady zůstaly zachované, nová window null,0 cloudových zápisů,
nasazení i nových účtů. Další krok až s nově připraveným vlastníkem:
`begin --followup`, dohled a již schválený DEV přechod s ručním pilotem.
Nejde o další schválení autorizovaného rozsahu. MVP-15/16 zůstávají otevřené.
Níže jsou předchozí dokončené etapy a poslední ověřený skutečný DEV stav.

## Diagnostika registračního nasazení – místní balík má úplné CI

[Místní balík](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#worker-diagnostics-local-result)
je ve větvi `fix/registration-guard-worker-diagnostics`. Přidává oddělené
bezpečné záznamy fází procesu, návratového kódu a následného worker proof.
Původní pending/historie ani30min mez se nemění; exit0 bez nové revize stále
zastaví pokračování. Cílené místní testy92/92, celý nástrojový unit běh1231/1231,
finální worker sada22/22 a samostatné Chrome19+14 prošly. První složený
tools příkaz skončil až na ukončeném Chrome procesu; jeho unit úspěch a
následné samostatné Chrome ověření jsou doložené zvlášť. Zdroj
**c93cd98993d40aa2a4d7bc0d5680ecccd3b10068** je pushnutý a má
[úplné CI50382813516 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50382813516),
všech29 povinných kontrol/build. Skutečná místní release brána znovu ověřila
čistý přesný zdroj, nový artefakt i otisk operátoru. Příčina prvního zastavení
zůstává nedoložená; nový živý pokus se neotevírá. Pro ruční test je nutné
nejprve připravit [nové oddělené okno](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#next-pilot-after-diagnostics-proposal),
nikoli znovupoužít uzavřené. Níže uvedené uzavření původního pilotu dál platí.

## Registrační pilot18.12. – zastavený před klientskými registracemi

Po připravenosti vlastníka se otevřelo původní30min okno z čistého ba97cff /
CI50233753792. Instalace pozastaveného scope prošla, stage workerů skončil
bez prokázaného nového prostředí; smíření hlásí `registration-workers-worker-environment`.
Obě revize i jejich úplná metadata zůstaly původní, údržbové přepínače chybí.
Příčina prvního ukončení CLI není doložená; následný dry-run prošel.
Nejde o úspěšný pilot ani důkaz funkční nové ochrany.

[Uzavření a další postup](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#pilot-stopped-before-client):
detach/pause beze změny, seal dokončený, endpoint nepřítomný, okno uzavřené.
Čtení18.12.21:08 SEČ potvrdilo38 ACTIVE Functions, oba původní workery,
Hosting/oboje Rules/oba joby, OFF/OFF a chybějící hook. Scope paused/retired;
jeho doklady se nemažou ani neresetují. Obě testovací adresy nepoužité,
žádný nový Auth/obsah. Dohled zastavený až po ověřeném uzavření.
Další krok je zpřesnit diagnostiku nasazovacího procesu a určit příčinu;
nejistý worker krok se neopakuje a toto uzavřené okno se znovu nepoužije.

## Nedokončená registrace – místní balík dokončený s úplným CI

[Schválený navazující balík](operations/NICKNAME_SERVER_LOCAL_2026-12-18.md#propojení-nedokončené-registrace-s-retencí--místní-implementace)
je ve větvi `fix/incomplete-registration-retention`. Připravený server zachovává
60d účtový požadavek a7d potvrzení; job6 výslovně pracuje bez dosud nevzniklé
profilové identity a dokončení sdílí existující purge. Původní joby1–5 se
nepřevádějí. Právní obrazovka má vypnuté zapojení vlastního smazání před profilem.
Celý místní purge174/174 a Flutter909/909 prošly. Finální cílený běh posledních
změn má40/40 transakčních/Rules testů; analyzátor/lint čisté. Známá schválená
firma bez osobního profilu je v dokladu vázaná na obě Business inkarnace a
použije dosavadní firemní purge. Implementace/revize i společný push jsou
dokončené. Zdroj **122beb42944d06214c778edb42a3ba45b720ee99** má
[úplné CI50368799595 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50368799595),
všech29 povinných kontrol/build ověřených proti přesnému SHA. Žádné nasazení, živé
zápisy/účty, Rules, nové prostředky, role či lhůty. Původní registrační pilot
zůstává připravený (7 potvrzení, pending/window null). Nejbližší krok s pomocí
vlastníka je tento původní společný registrační pilot; před živým zapojením
přezdívek nadále zbývá namespace audit a konkrétní kompatibilní přechod.
Celé AU-01/MVP-16 tím zatím není uzavřené.

## Souběh registrace/profilu – navazující místní oprava

[První schválený navazující bod](operations/NICKNAME_SERVER_LOCAL_2026-12-18.md#navazující-místní-souběh-registrace-a-profilu)
je ve větvi `fix/registration-profile-cancellation`. Připravené zrušení nejprve
transakčně uzavře vznik profilu, teprve potvrzený klient smaže vlastní Auth.
Pokud vznik profilu vyhraje, rušící cesta dokončený účet nesmaže. Neověřený
uživatel může zrušení použít bez právního souhlasu; nároky na tvorbu se nemění.
Prošlo29 emulátorových,28 cílených klientských a8 kontraktových testů; analyzátor
a lint jsou čisté. Celý Flutter905/905 a základní Functions349 provedených/0 chyb,
1117 bez emulátoru vynechaných. Zdroj b61f14a má
[úplné CI50351377484 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50351377484),
všech29 povinných kontrol/build ověřených proti přesnému SHA.
Žádné živé zápisy/nasazení/nové účty; přepínač vypnutý. Před DEV dále ověřit
staré klienty a retenční dočištění nedokončené registrace. Registrační pilot
zůstává v původní připravené kopii, AU-01/MVP-16 nadále otevřené.
Navazující kontrola potvrdila, že technické zrušení neplánuje běžný účtový
úklid a obecné smazání odmítá účet před vytvořením profilu. Je připravený
[konkrétní místní návrh](operations/NICKNAME_SERVER_LOCAL_2026-12-18.md#incomplete-retention-local-proposal)
propojení s původní60d lhůtou a výslovné absence přezdívky. Vlastník tento návrh
schválil; místní implementace a její ověření jsou oddělené výše.

## Serverové přezdívky – místní balík má úspěšné úplné CI

[Nový balík](operations/NICKNAME_SERVER_LOCAL_2026-12-18.md) je schválený a
probíhá ve větvi `fix/nickname-server-authority`. Vypnuté serverové jádro,
izolovaný wrapper, klient a Rules kandidát jsou uložené; kontrola po výpadku
nenašla poškození ani chybějící původní soubor. Kontrolní commit f3f64f5 chrání WIP.
Prošlo901 klientských testů,147 společných emulátorových,7 finálních kontraktových
a7 finálních transakčních scénářů; upravené verze klíčů prošly6 cílenými retenčními
scénáři včetně restartu po smazání profilu. Základní Functions:348 provedených
success/1111 bez emulátoru vynechaných, lint/analyzátor čisté. Povinné přezdívkové
sady jsou v existujícím účtovém CI kroku; workflow/limity se nemění. Finální revize
a společný push jsou hotové. Zdroj **60ed042a979f4766faea9bc710d04af9efa3183c** má
[úplné CI 50336969645 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50336969645),
všech 29 povinných kontrol/build ověřených proti přesnému SHA.
Další krok: konkrétní návrh DEV přechodu, audit starých rezervací a ověření
souběhu s rušením nedokončené registrace před aktivací.
Nic nebylo nasazené a žádná živá data/účty nebyly změněné. Registrační pilot
zůstává odložený; celé AU-01/MVP-16 zatím neuzavírat. Níže je předchozí dokončená etapa.

## Přezdívky – místní oprava rezervací, Unicode autorita zůstává otevřená

[Audit18.12.](operations/NICKNAME_RESERVATION_AUTHORITY_2026-12-18.md) potvrdil
dvě mezery. AU-02 má místní Rules opravu atomického uvolnění původní rezervace
a novou regresní sadu. AU-01 zatím otevřený: jednoduchý Rules `lower()`
neprošel podporovanými Unicode jmény, proto byl odstraněn. Úplné řešení
potřebuje [samostatně schválený serverový zápis](operations/NICKNAME_RESERVATION_AUTHORITY_2026-12-18.md#následující-konkrétní-návrh-k-samostatnému-schválení).
Prošlo 245 místních Rules regresí, z toho 81 nových, a 22 testů metrik/výběru CI.
Zdroj **cf0b62ae7a901c709f6cb3301949692ec4b2f084** má
[úplné CI 50307081002 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50307081002),
všech 29 povinných kontrol/build ověřených proti přesnému SHA. Zdroj je pushnutý,
závěrečný dokumentační commit doplňuje Unicode analýzu a tento výsledek.
Žádné nové Rules ani web se nenasazují,
živá data/účty zůstávají beze změny. Registrační pilot níže je dál odložený.
Tehdy otevřený bod MVP-16/content-remaining-authority uzavřelo [vydání AU-03](MVP_SERVER_PLAN.md#au03-dev).

## Registrace – příprava dokončená, živá aktivace čeká na společný pilot

[Dokončení přípravy](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#dev-preparation-complete):
zdroj **ba97cfff485d85785013dddbc8a76637f71a15bb** má
[úplné CI 50233753792 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50233753792),
všech 29 povinných kontrol/build. Prošlo 1 214 nástrojových testů, 19+14 Chrome
scénářů, 344 provedených základních Functions testů a všechny navazující
emulátorové sady. Jediná schválená změna workflow je limit tools kroku 2 → 5 minut;
krok skutečně dokončil za 116 s. Předchozí neúspěchy zůstávají doložené.

Skutečná release brána a čtecí dokončení svázaly tento zdroj se stejným původním
zřizovacím plánem: **7/7 potvrzení**, pending null, bez nového klíče nebo grantu.
Všechny tři místní instalační balíčky mají závislosti připravené. Čtecí inventura
**18.12.07:17 SEČ** potvrdila 38 původních ACTIVE Functions, oba joby, stejné
Rules/prostředky a Hosting **4649c83d389dd72d**. Web zůstává zdroje **1fc57b0** /
[CI 50196273109](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50196273109),
s dříve ověřenými 68 veřejnými hashi včetně hudby. Nová omezená role, servisní
účet a secret/verze 1 existují; guard endpoint ani Auth hook dosud nevznikly.

Obě plánované testovací adresy jsou nepoužité. Žádné nové Auth účty, e-maily,
obsah nebo časované okno; nativní režimy OFF/OFF. Přesná kopie pro pokračování je
`docs/local/releases/registration-guard-ba97cff`, soukromé podklady zůstávají
v `docs/local/registration-guard-window/`. Další krok až při připraveném klientu:
nové 30minutové okno, dva stávající workery a nový endpoint, malý schválený pilot
a výslovné přijetí před předáním do běžného DEV režimu. Celé registrační kritérium
zůstává otevřené; produkce a Google/Apple se nezahajují. Níže jsou předchozí etapy.

## Registrace – schválená cloudová kompletace

[Balík17.–18.12.](operations/REGISTRATION_GUARD_CLOUD_2026-12-17.md) dokončil
samostatný výchozí vypnutý vstup, skutečné cloudové/instalační adaptéry,
zdrojový ZIP audit, selektivní CLI a připnutou verzi klíče. Návrat vlastního
Auth hooku nevyžaduje dostupný zdrojový ZIP/DB/secret metadata a neoznačuje je za
ověřená. Prošlo91 cílených,16 emulátorových a344 provedených Functions
testů, lint a19+14 Chrome scénářů. Zdroj **5366e9a23331bc8c294f2f7c704b2d9ebbec70b3** /
[úplné CI50174444231 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50174444231)
prošel všech29 kontrol/build, finální1174 tools/111s ze120. Skutečná brána
ověřila9 statických souborů,18 operátorských zdrojů,10 souborů CLI ZIPu
a offline návrat; její inventurní vstup zůstal syntetický, bez živého okna.
[Čtení DEV18.12.00:06 SEČ](operations/REGISTRATION_GUARD_CLOUD_2026-12-17.md#read-only-dev)
potvrdilo38 aktivních Functions/3 runtime účty, chybějící nový endpoint,
secret i Auth hook, IDENTITY_PLATFORM a OFF/OFF. Tenant počet neznámý,
stav disabled-unlisted. Žádné živé zápisy, klíče, IAM, účty nebo nasazení.
Přípravný balík uzavřený; registrace/ENFORCE otevřené, Google/Apple po MVP.
[Další konkrétní DEV návrh](operations/REGISTRATION_GUARD_CLOUD_2026-12-17.md#dev-pilot-proposal)
obsahuje nový omezený runtime/klíč a nejvýše2 dočasné účty; nyní schválený,
provedení a nové důkazy jsou oddělené výše.

## Registrace – místní operátor výhradního okna

[Schválený navazující balík17.12.](operations/REGISTRATION_GUARD_WINDOW_LOCAL_2026-12-17.md)
připravil v2 plán, skutečný Auth GET/PATCH protokol, společný diskový zámek,
nezávislé ověřování CI/zdroje i návrat bez závislosti na GitHubu. Prokazatelně neodeslaná
mutace zapíše STOP; ztracené potvrzení se neopakuje. Vypnutá multi-tenancy
má vlastní stav s neznámým počtem. Omezená údržba je zapojená výchozí vypnutá
ve stávajícím workeru, bez nového plánovače. Prošly68 finální cílené a26 emulátorové
kontroly,1152 nástrojových testů a19+14 Chrome scénářů,338 provedených Functions
testů a lint. Zdroj **cf79ee2fe59defabdf85b008a1b930444e6fed66** /
[úplné CI50160674159 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50160674159)
prošel všech29 předepsaných kontrol a build, finální1153 tools/92s ze120.
Potom skutečná brána ověřila artefakt i jedenáct operátorských zdrojů proti
Git/CI a shodný návratový otisk bez GitHubu. Inventurní vstup byl syntetický,
plán se neuložil a Auth okno nevzniklo. Místní balík uzavřený.
Žádné živé Firebase/Google Cloud RPC, klíče, IAM, účty či nasazení.
Zůstává přesná cloudová kompletace/živý plán a pilot; konzolový zápis místní
zámek technicky nevylučuje. Nové OAuth poskytovatele ani ENFORCE nezapíná.

## Registrace – navazující plán aktivace a externích poskytovatelů

Vlastník17.12. souhlasil s další přípravou a požádal zařadit Google/Apple.
[Plán přihlášení](plans/SOCIAL_SIGN_IN.md) doložil existující Google tok,
chybějící Apple a nutnost rozšířit explicitní create provider seznam před
jeho aktivací. Následné výslovné rozhodnutí vlastníka přesouvá dokončení
Google i rozšíření o Apple **po MVP**. Fáze již není otevřená; současný
kód se nemění. Ochrana stávající registrace/aktivních cest zůstává v MVP,
nikoli nové dokončování OAuth poskytovatelů. Žádné body hotovo navíc.
[Konkrétní DEV návrh](operations/REGISTRATION_GUARD_DEV_ACTIVATION_PLAN.md)
odděluje živý profil/operátor od nasazení/připojení hooku a nativního ENFORCE.
Tato předchozí příprava byla pouze dokumentační: žádná nová cloudová inventura, zápis,
provider, klíč, Auth účet, nasazení ani změna aplikace. Hodnoty živého profilu
a implementace přechodu potřebují konkrétní schválení; staré STOP zůstává.

## Registrace – místní kompatibilita e-mailových akcí dokončená

[Navazující balík17.12.](operations/REGISTRATION_AUTH_COMPATIBILITY_2026-12-17.md)
připravil App Check a SDK12.19.0 v samostatné e-mailové stránce, bezpečné
chybové/opakovací stavy a verzované hlášky neaktivní create pojistky ve všech
10 jazycích. Prošlo894 klientských testů, analýza bez nálezů a finální1089
nástrojových testů;19+14 skutečných Chrome scénářů používá simulované RPC,
žádné živé Auth/hodnocení. [Úplné CI49930666241](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49930666241)
zdroje **7cf40d445b22b544eff5062f2f9cbbdfd083df20** prošlo včetně všech
předepsaných sad/buildu; tools91s/120. První časové překročení je zachované,
opakování stejného zdroje úspěšné bez změny limitů. Místní balík uzavřený.
Žádné nasazení/aktivace/nové účty či klíče. Následuje konkrétní DEV profil
a řízený přechod; autentický cloudový formát odmítnutí a nativní ENFORCE
zůstávají otevřené. Váhy a celé kritérium registrace se nemění.

## Registrace – schválené místní dokončení pojistky

[Nové jádro a webové testy](operations/REGISTRATION_GUARDS_LOCAL_2026-12-16.md)
jsou připravené, pouze pro emulátor a bez exportu do vydávaných artefaktů.
Atomický globální/IP strop pro password/Google, HMAC vazby, replay po ztraceném
potvrzení, pauza, bounded úklid a bezpečné odmítnutí poškozeného stavu.
Prošly14 jednotkové,4 SDK loader,10 emulátorové/Rules a14 Chrome scénářů.
Chrome používá skutečný webový SDK12.19.0; dosavadní Node stub má12.16.0.
Celková místní regrese1084 nástrojových a327 provedených Functions testů
prošla, lint a dokumentační kontroly také. [Úplné CI49919712261](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49919712261)
zdroje **8df92fdaf28bdad76aec5dac2cfdcd9048640c90** prošlo včetně předepsaných
sad/buildu; tools86s/120. Místní balík je uzavřený. Žádné nasazení ani nový účet,
secret, živý limit či změna lhůt. Registrace/ENFORCE stále otevřené, váhy stejné.
Původní mez SDK12.0.0 bez App Check a chybové hlášky místně řeší navazující
balík výše; tento původní výsledek ji sám neověřoval. Živý přenos zůstává otevřený.

## Registrace – DEV pilot dokončený, oba režimy opět OFF

[Výsledek jediného pokračování16.12.](operations/REGISTRATION_AUDIT_RETRY_2026-12-16.md#dev-result):
AUDIT/UNENFORCED běžel od21:44:32 SEČ, automatický návrat obou režimů
**OFF** potvrzený ve22:14:46 SEČ. Monitor skončil úspěšně; journal je STOP,
jednorázová rezervace spotřebovaná a okno se neobnovuje. Vznikly právě dva
dočasné účty: běžná i Business registrace a ověření e-mailů prošly klientem.
Business přihlášení/odhlášení a zrušení čekající žádosti prošly; osobní reset,
přihlášení novým heslem a vlastní smazání byly dokončené po OFF. Vlastník
potvrdil, že nedoručený reset původně zadal na jiný e-mail; po opravě vše prošlo.
Oba nové Auth účty jsou závěrečným čtením nepřítomné, Business žádost cancelled;
osobní žádost o smazání má potvrzené odstranění Auth a původní retenční termín,
její následný worker zůstává běžnou údržbou. Ve22:50:56 SEČ znovu ověřené OFF
a zachování chráněné konfigurace. Žádný nový obsah ani další účet.

Nativní metriky obsahují5 tokenových událostí (4 valid,1 missing),4 verdikty
(3 passed,1 failed_in_audit),3 body skóre a12 App Check ALLOW/VALID.
Nejde o úplné pokrytí ani o důkaz připravenosti ENFORCE; Google a reset uvnitř
auditu nebyly ověřené. [Původní neúspěšný pokus14.12.](operations/REGISTRATION_AUDIT_METADATA_2026-12-14.md)
a jeho no-data metriky zůstávají zachované, bez zpětné změny výsledku.
Zdroj **d6086404846efe87b4932ddca772ce31b2964a7b**
má [úspěšné úplné CI49889529229](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49889529229),
tools84s/120 a všechny předepsané sady/build prošly. Nový kandidát má stejných
68 veřejných hashů i konfiguraci jako živý web; Hosting se neměnil.
Registrace jako celek a ENFORCE zůstávají otevřené, stupnice se nemění.

DEV Hosting **84c28ff7331df646** zůstává na a12b7c4/úplném CI49358324484,
68 veřejných hashů znovu ověřených; operátor992900c má úplné CI49367987580.
[Důkazy přípravy](operations/REGISTRATION_PROTECTION_DEV_ROLLOUT.md#dev-preparation-complete)
zachovávají celé SHA a výsledky. Auth zůstává IDENTITY_PLATFORM, jediná servisní
role potvrzená, ostatní IAM stejné; upgrade/generování se neopakovaly.
38 Functions, oba joby a oboje Rules byly čtením ověřené jako zachované,
backend c51fe72. Měna CZK, rámec5 000 Kč/měsíc není tvrdý strop a upgrade/MAU
model přetrvává po OFF; skutečná MAU/faktura a sdílené bezplatné pásmo neznámé.
Samostatný místní Chrome smoke nebyl dokončený a není úspěšným důkazem.

## Bezpečnost – schválená oprava hlášení účtů a chybových logů

[Kontrola14.12. a konkrétní místní návrh](operations/SECURITY_WRITE_REVIEW_2026-12-14.md):
9 diagnostických kontrol v emulátoru potvrdilo přijetí neexistujícího cíle
hlášení a zápisy accountReports/clientErrorLogs bez rezervace četnostního limitu.
Vlastník opravu schválil. [Místní výsledek](operations/SECURITY_WRITE_REVIEW_2026-12-14.md#local-result):
existující cíl + atomický společný report limit20/24h/1min, oddělené technické
logy120/h/1s, stabilní ID a zachovaný důvod/chyby dialogu. 33 nových klientských,
129 souvisejících Rules/emulátorových a63 cílených nástrojových testů prošlo.
Celková klientská regrese864/864 a analýza bez nálezů prošly; finální dialog
ověřený na320px/2× písmo. Zdroj **61ed8da31ddb23f19617f59a534be547773bcdb2**
má [úspěšné úplné CI49284390688](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49284390688).
[Ověřený DEV výsledek](operations/SECURITY_WRITE_REVIEW_2026-12-14.md#dev-result):
Hosting **65562f3983548847**,68+4 veřejných hashů a Rules
**bcb18188-7c87-4343-b495-ede8456d515d** odpovídají artefaktům. Všech38 Functions,
oba joby, Storage Rules a klientské přepínače zachované, backend c51fe72.
Žádné nové Auth/živé fixture, role či lhůty. Kompatibilní web stejného zdroje
je připravený; ruční dialog/cancel je odložený, nezapisuje nové hlášení.
Registrace a celý audit autority zůstávají otevřené, produkce odložená.
Váhy a dokončovací příznaky beze změny.

## Priorita14.12. – nejdřív hotová aplikace a optimalizace v DEV

Vlastník výslovně určil pořadí: dokončit aplikaci v DEV, včetně právních,
bezpečnostních a funkčních kontrol, optimalizace a závěrečné regrese; teprve
potom produkční instalace a zveřejnění na vlastní doméně. Produkční instalační
balík se nyní nezahajuje. Hotový místní profil a inventura zůstávají podkladem
pro pozdější přechod; neoznačují se za veřejné vydání ani akceptaci.
Aktuálně navazuje dokončení otevřených aplikačních kritérií a společného
DEV regresního bloku MVP-19/20, právního minima a závěrečné optimalizace.
Produkční ověření a startovní brána pak zůstávají povinné před vydáním;
váhy, dokončovací příznaky a již přijaté piloty se nemění.

## Produkce – čtecí inventura hotová, backend čeká na přípravu

[Inventura14.12. a konkrétní návrh](operations/PRODUCTION_READINESS_2026-12-14.md):
projekt/SDK/site/domény a připojená fakturace ověřené. Aplikační Hosting nemá
žádný release; samostatná prezentace funguje. API Firestore/Functions/secrets
jsou vypnutá, takže jejich prostředky/data nelze označit za prázdné. Auth vrací
CONFIGURATION_NOT_FOUND, bucketů0, Rules release0, App Check bez poskytovatele;
alert policies/kanály/uptime checks0. Operátor má owner, runtime IAM ještě chybí
v přesném instalačním návrhu. Nečetly se obsahové dokumenty ani Auth uživatelé.
Žádné živé zápisy/nasazení/API/IAM/billing změny. Produkční profil zůstává off.
Návrh instalačního manifestu/indexů/control/IAM a přechodu/návratu je rozhodnutím
vlastníka odložen až po dokončení aplikace včetně optimalizace. Živý region,
prostředky, klíče a provoz se rozhodnou před zřízením; právní minimum se připraví
v rámci dokončení aplikace.
DEV zůstává na posledním ověřeném webu61ed8da/backendu c51fe72; ruční blok
MVP-19/20 odložený. Produkční úseky a startovní brána zůstávají otevřené.

## Produkční profil – schválená místní příprava, výchozí vypnutí zachované

Vlastník 14.12. schválil [místní balík](operations/PRODUCTION_RUNTIME_PROFILE.md).
Klient/build/server mají explicitní profil s úplnými závislostmi, přesným
projektem, fází a digestem plánu. Produkční konfigurace zůstává `off`; vypnutý
profil nesmí být vydán jako produkční release. Návrat zachovává archivní
zápisy/čtení/retenci, pobočkové limity a úklid starých log; nové opravy identity
a kompaktní přenos vypíná. DEV profily a oprávnění/kvóty/lhůty jsou zachované.
Místních 831 klientských a 313 serverových jednotkových testů prošlo;
1088 emulátorových případů se bez emulátoru nepovažuje za ověřené.
Také 994 testů nástrojů, analýza/lint a diagnostický prod debug build prošly.
Zdroj **85285544a50bd52d35a77ffc5d18620647ba20f8** je commitnutý/pushnutý a má
[úspěšné úplné CI49237307125](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49237307125) včetně emulátorových sad.
Místní balík je dokončený; navazující čtecí inventura je zapsaná výše.
Samotný místní balík neprováděl nasazení, živou inventuru, nové Auth/data/klíče
nebo IAM/Rules změny. Instalační/provozní/právní rozhodnutí zůstávají otevřená.
Skutečný DEV zůstává na webu a1e9f49/backendu c51fe72. Ruční blok MVP-19/20
zůstává odložený, produkční/startovní podmínky otevřené; váhy beze změny.

## MVP-19/20 – popisky a regresní matice dokončené v DEV

Schválený [společný balík](operations/WEB_REGRESSION_2026-12-13.md#dev-result)
má úplné zalomitelné popisky identity a sémantické názvy vstupů. Zdroj
**a1e9f49d4c032d938b8daaf597798bce77933db5** má [úspěšné úplné CI49172092278](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49172092278):
828 klientských testů, prohlížečové/serverové/emulátorové sady a build prošly.
Nová trvalá regrese zahrnuje240 variant skutečných motivů/deseti jazyků,
kontrast z vykreslených stylů, klávesnici, chybové stavy a stejné retry hodnoty.
Nasazený pouze DEV Hosting **a53e2f54cf44548c**;68+4 veřejných hashů
a stejná release konfigurace ověřené. Všech38 Functions, Rules a2 joby
zůstaly zachované; backend je c51fe72. Žádné nové fixture/Auth ani datové zápisy.
Návratový web je d7c53bb92540969c. Matice přebírá přijaté piloty;
zbývá jeden společný ruční blok a výslovně neprokázané scénáře.
Živá přístupnost/rozložení a společná regrese zůstávají otevřené, váhy beze změny.
Produkce/main/tagy a zrušená kapacitní kampaň nejsou součástí tohoto úseku.

## Historický Business pilot – vlastní smazání a DEV akceptace dokončené

Vlastník13.12. schválil [cílený balík](plans/BUSINESS_PILOT_COMPLETION.md):
opravit pouze tři záznamy přezdívky původní dočasné fixture, po testech/pushi
a přesném úplném CI použít běžné smazání účtu a ověřit účtovou retenci.
Čtecí inventura potvrdila0 zdrojů a3 zachované archivní podklady; jejich
původní termín31.1.2027 se neprodlužuje. Chybějící nicknameLower/rezervace je
vada staré fixture, běžná registrace správnou strukturu již vytváří.
Zdroj **a3a5226c4ec596b8e83c9b16d026860d650cc858** má
[úspěšné úplné CI49152965421](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49152965421),
včetně991 nástrojových a123 Business testů. [Živý výsledek](plans/BUSINESS_PILOT_COMPLETION.md#dev-result):
nový digestovaný plán, jediná transakce3 zápisů ve20:59 SEČ a následné ověření0 zápisů.
Archiv,8 auditů,3 potvrzení, claim, nároky, kvóty i původní SDK stáří zůstaly.
Čtení potvrdilo stejný Hosting d7c53bb92540969c,38 ACTIVE Functions, Rules a2 joby;
žádný runtime rollout ani Auth zápis nástrojem. Vlastník následně účet smazal
přes klienta a potvrdil návrat na přihlášení. [Konečné ověření](plans/BUSINESS_PILOT_COMPLETION.md#owner-deletion-complete)
13. 12. ve21:34 SEČ: Auth neexistuje, profil je maskovaný, job `content-archived`,
purge `scheduled` přesně na původní požadavek +60 dní, tedy11.2.2027 ve21:25 SEČ.
Archivy/audity/potvrzení i dřívější obsahový termín31.1.2027 zůstaly zachované.
Čtecí kontrola měla0 zápisů. Historický pilot a související DEV akceptace
sankcí, osiřelých hlášení a Business rozhodování/toku jsou uzavřené.
Kontrolní bod tohoto pilotu byl web c55d3ac/backend c51fe72. Přijaté piloty neopakujeme,
společná/produkční akceptace zůstává otevřená; kapacitní kampaně jsou zrušené.
Následuje společná webová regrese MVP-19/20 podle aktuální matice výše
a potřebné produkční/startovní podmínky, se zachováním již přijatých průchodů.

## Business texty a ruční posouzení – dokončené a ověřené v DEV

Vlastník13.12. schválil [společný balík](plans/BUSINESS_REVIEW_GUIDANCE.md#dev-result).
Registrace uvádí ruční posouzení a stav v aplikaci, profil adminskou opravu
oficiální identity. Pokyny v rozhodovacím dialogu jsou rozbalovací a nepřidávají
potvrzovací bránu. Katalogy všech10 jazyků jsou sladěné; cílených19 klientských
testů včetně320px/2× písma a obou motivů prošlo. Hlavička registrace se přizpůsobí
šířce i při větším písmu. Analýza, audit10 jazyků, rozložení1 520 a klávesnice60
kombinací prošly; [důkazy a meze](plans/BUSINESS_REVIEW_GUIDANCE.md#local-result).
Zdroj **c55d3acfdae43e135ded1f04c6caf7d928085480** má
[úspěšné úplné CI49142775288](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49142775288).
Nasazený pouze DEV Hosting **d7c53bb92540969c**, všech68+4 veřejných hashů
ověřených; release konfigurace je přesně shodná s předchozím aktivním webem.
Všech38 Functions, Rules a oba joby jsou zachované, backend je stále c51fe72.
Žádné nové fixture/Auth ani datové zápisy. Návratový web je00bd486390eb9de6.
Uzavřená je implementační část business-endtoend; celková živá/produkční
akceptace, historický modbiz úklid a společná regrese zůstávají samostatné.
Další práce: vymezit bezpečné dokončení starého pilotního úklidu a souhrnné
Business akceptace; přijaté identitní, logo a pobočkové testy se neopakují.

## Business identita – DEV pilot a návrat otevřeného klienta dokončené

13.12. uživatel pod TestAdmin ověřil odmítnutou duplicitu a opravu/vrácení
oficiálního názvu. Server potvrdil revize1 a2, právě dva atomické audity
a sedmidenní potvrzení; původní žádost, claim, inkarnace a všech18 chráněných
záznamů cílové firmy zůstaly zachované. Firma má opět původní název.

Uživatel potvrdil očekávaný nejasný výsledek při pauze; server potvrdil,
že nepřibyla změna identity ani audit. Ve druhé kartě potvrdil i chybějící
tlačítko opravy v kompatibilním rollbacku. Nyní je pět vybraných Functions
i web znovu **active**, ze stejného c51fe72 s úspěšným úplným CI. Skutečné ZIPy,
prostředky, Rules,401 ochrany a RETIRED předchozí revize jsou ověřené.
Hosting **00bd486390eb9de6** má ověřených68+4 veřejných hashů, claimy i opravy
zapnuté a celou serverovou konfiguraci zachovanou. Control je active/coverageAudited.
Čtení potvrdilo původní název/revizi2, právě2 korekční audity/potvrzení a18
chráněných záznamů beze změny. Uživatel následně potvrdil přesnou hlášku
duplicity po opakování původního čekajícího požadavku v neobnovené první kartě.
Závěrečné transakční čtení13.12. v18:22 SEČ potvrdilo stejnou revizi2,
právě2 audity/potvrzení s původními7 dny a všech18 chráněných záznamů.
Žádná třetí oprava, nové Auth účty ani obsah nevznikly; nic se neuklízí mazáním
auditů či claimů. Další ruční test identity není potřeba.
[Výsledek a meze akceptace](plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#client-pilot-complete).
Další práce je souhrnná kontrola zbývajících Business kritérií pro veřejný web,
zejména pravidel ruční kontroly žádostí a sporů; celou Business/produkční bránu
tento dílčí pilot neuzavírá. Kapacitní kampaně zůstávají zrušené.
Níže uvedené první aktivní vydání je historický výchozí stav tohoto pilotu.

## První aktivace Business identity – historický výchozí stav pilotu

[Výsledek a meze](plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#dev-result):
zdroj **c51fe72f5fe40566f0c7db8afd93f5207c0a22e2** má
[úspěšné úplné CI49052966778](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49052966778),
včetně987 nástrojových a109 Business/Rules testů. DEV Hosting **d7a59ef39b686f3b**,
68+4 veřejných hashů, pět vybraných Functions active; skutečné ZIPy, Rules,
HTTP401 ochrany, prostředky a RETIRED předchozí revize ověřené.

Oba existující testovací profily mají platné oddělené claimy, control active
a coverageAudited. Převzetí a aktivace měly celkem10 zápisů: zachovaly původní
časy/žádosti a změnily pouze schválené syntetické číslo a vazby identity.
Všech41 chráněných zdrojových záznamů,3 původní žádosti o smazání a2 Business
žádosti jsou beze změny. Dvě nová technická potvrzení mají původních7 dní.
Inventura:2 již navázané profily,0 kolizí, blokovaných nebo osiřelých vazeb.
Žádné nové Auth účty, obsah, role, indexy, secrets ani změny retenčních lhůt.

Místně jsou ověřené i návratové artefakty a samostatný rollback web ze stejného
zdroje; nejsou vydávané za živou klientskou akceptaci. Zbývá jeden společný
pilot pod TestAdmin: odmítnutí duplicity, oprava a vrácení oficiálního názvu,
pauza/kompatibilní návrat/obnova otevřeného klienta. Předchozí pobočkové piloty
se neopakují. Business milník a produkční brána zůstávají otevřené; kapacitní
kampaně jsou zrušené. Provozní odchylky CLI/API a bezpečné obnovení původního
plánu jsou doložené v protokolu, bez oslabení kontrol nebo resetu dat.

## Business identita – společná integrace, úplné CI a čtecí inventura dokončené

[Výsledek a důkazy](plans/BUSINESS_IDENTITY_CORRECTIONS.md#integrated-ci-inventory-result):
zdroj **aec07ba3018caa2ab5f4be83c2981824241ccf53** má
[úspěšné úplné CI49037144156](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49037144156).
Obsahuje vydanou opravu polohy a kvóty poboček, zachovává aktuální CI a vypnutou
identitu. Nová společná regrese potvrzuje zachování nároků, čítačů a obsahu.
Místně 91 Business/Rules, 26 purge, 822 Flutter, 977 nástrojových a 4 jednotkové
testy prošly; také analýza/formát/lint. Chrome prošel v CI, místní Windows
CanvasKit404 je doložené omezení testovacího SDK.

Čtecí inventura 13.12. potvrdila stejné 2 kolidující testovací profily, 0 claimů,
žádný control a žádné osiřelé role/aktivní žádosti. Firebase/Auth zápisy 0/0.
Místní balík je hotový; [další konkrétní návrh](plans/BUSINESS_IDENTITY_CORRECTIONS.md#dev-transition-proposal)
řeší nové doložené legacy převzetí, jedno syntetické číslo a živý operátor/DEV
přechod. Tento rozsah byl 13.12. schválen; aktuální postup je v úvodu. DEV zůstává na cca3c53;
celá Business akceptace a MVP brána jsou otevřené. Ruční kontrola až na konec
případného schváleného DEV přechodu, předchozí pobočkové testy se neopakují.

## Pobočkové prémium a publikační limity – DEV akceptace i úklid dokončené

Každá Business pobočka má vlastních50 Shoutů za24 hodin a odstup2 minuty;
dvě promo místa zůstávají společná pro firmu. Zdroj **cca3c5367ed6293b4dc83faf402c039061e3ccf6** /
[úplné CI49005929755](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49005929755) success,
DEV Hosting **7c4fee13720cc646**, createShout **createshout-00019-yoz** active,
jeden index READY. Skutečné ZIPy,401 ochrany, RETIRED staré revize a68+4
veřejných hashů ověřené; ostatních36 Functions, oboje Rules a oba joby zachované.

[Prémiový A/B pilot](plans/BUSINESS_BRANCH_PREMIUM.md#branch-pilot-complete) i
[nový funkční průchod C/D/E](plans/BUSINESS_BRANCH_PUBLICATION_LIMITS.md#functional-pilot-complete)
jsou klientsky/serverově přijaté a uklizené. Různé pobočky publikovaly po3 274 ms,
E správně odmítnutý s konkrétní hláškou, původní formulář zachovaný a po odstupu
jediné úspěšné opakování. Všech5 testů je deleted a v historii; archivy,7+60 dní
a potvrzení vytvoření/smazání se7denní lhůtou jsou ověřené. Čítače po mazání
zůstaly Litoměřice2/Ústí3/souhrn5. Obě pobočky bez prémia, promo obsazení0.

V tomto úseku už nezbývá ruční test ani úklid. Celý Business milník/identita
a produkční brána zůstávají otevřené. Další plánovaný balík je
[připravený návrh DEV identity](plans/BUSINESS_IDENTITY_CORRECTIONS.md#dev-transition-proposal),
jehož konkrétní rozsah byl 13.12. schválen.
Nevydaná identita již místně převzala schválené opravy polohy i kvót
a nové CI bez zrušených kapacitních měření; stav společného ověření je v úvodu.

## První povolení polohy – DEV oprava a potvrzení vlastníka

[Oprava a vydání](https://github.com/MikeyBeatz/ShoutOut/blob/56ac3c6069300ae095aba553ed9f662d1d25de38/docs/operations/FEED_LOCATION_STARTUP_2026-12-12.md), zdroj **6ee2bb2bccfa8df75e365ed3ae85d7ef39da78ad**,
[úplné CI48979722063](https://github.com/MikeyBeatz/ShoutOut/actions/runs/48979722063) success v obou úlohách.
Místních806 klientských testů/analýza i prohlížečové regrese v CI prošly.
DEV Hosting **9ab6bfb7c8c29caf**: 68+4 veřejných hashů souhlasí;
všech37 Functions, Firestore/Storage Rules a oba joby proti čtecí kontrole zachované.
Web používá první získanou polohu a rozlišuje odmítnutí/timeout/nedostupnost.
Nebyly vytvořeny fixture/Auth ani změněny termíny, nároky či prostředky serveru.
Vlastník12.12.2026 odpověděl „dobrý, pokračujeme“ na závěrečnou kontrolu
prvního startu; potvrzení opravy tím přijímáme. Samostatná celá mobilní/desktopová
akceptace polohy se neuzavírá. Navazující pobočkový pilot už vytvořil A i B;
aktuální nález a další postup shrnuje následující část.

**Rozdělení větví:** vydání je z `fix/feed-location-startup`; neobsahuje
neaktivovanou Business identitu. Nová místní integrační větev identity již
zdrojovou opravu polohy převzala. Společný přesný zdroj musí projít vlastním
ověřením; samotné starší identitní CI tuto opravu nedokládá.


## Business identita – úplné CI a čtecí inventura dokončené, bez nasazení

Zdroj **7356d1179ccd6f2df2b898402640c8e0cefb7f94** má
[úspěšné úplné CI48651806742](https://github.com/MikeyBeatz/ShoutOut/actions/runs/48651806742).
Opravy identity, místní převzetí, klient a návrat jsou připravené za vypnutými
volbami; prošly i společné Business/Rules sady, původní retence a build webu.
[Čtecí inventura a další návrh](plans/BUSINESS_IDENTITY_CORRECTIONS.md#ci-inventory-result)
potvrdily potřebu dořešit kolizi původních testovacích identit a legacy původ.
Firebase/Auth zápisy při inventuře:0/0. Podrobné identifikátory, časy a auditní
podklady zůstávají pouze v místním ignorovaném plánu; veřejný přehled uvádí souhrn.

[Navazující balík ke schválení](plans/BUSINESS_IDENTITY_CORRECTIONS.md#dev-transition-proposal)
zahrnuje nové auditované převzetí, oddělení syntetické identity a řízené DEV
zapojení. Současný místní/čtecí balík je dokončený. Živé změny a nasazení
neproběhly, pobočkový pilot zůstává odložený. První neúspěšný CI pokus a
oprava testovacího úklidu jsou doložené v plánu.


## Ruční prémium po pobočkách – nasazené DEV, společný pilot otevřený

Níže jsou původní kontrolní body. Aktuální A/B již existují; stav a zbývající
kroky uvádí úvod tohoto přehledu. Starší odklad není současný stav.

**Vlastník odložil další ruční test a požádal o nezávislé pokračování.**
[Přesný stav odkladu](plans/BUSINESS_BRANCH_PREMIUM.md#branch-pilot-deferred):
Ústí zůstává active/revize1, Litoměřice bez nároku; žádný plánovaný A/B Shout
neexistuje. Nevytvářet fixture, nepřepínat grant ani nerestartovat pilot bez
dostupného klienta. Poslední potvrzený grant je z6.12.2026; při návratu k pilotu
znovu ověřit čerstvý stav. Nová inventura identity nepřepínala nároky ani nezaložila A/B.
Místní pojistka a navazující opravy identity mají vlastní aktuální stav v úvodu;
ani jeden přípravný balík sám neuzavírá celý Business milník.

**Dialog po opravě potvrzený; Ústí má zapnuté prémium revize1.**
[Živý stav a další krok](plans/BUSINESS_BRANCH_PREMIUM.md#branch-pilot-grant):
TestAdmin skutečně zapnul pouze Ústí, Litoměřice jsou dál bez nároku/revize0,
globální nárok zůstává neaktivní/revize2. Audit i7denní potvrzení ověřené čtením.
Další krok jsou dva schválené Shouty48h/72h a2min odmítnutí/opakování;
pak kompatibilita, vypnutí Ústí a vlastní smazání. Grant zatím nevypínat.
[Potvrzená příčina a vydání](plans/BUSINESS_BRANCH_PREMIUM.md#admin-branch-read-fix):
admin/owner smí číst pobočky jen při zapnuté bráně a existujícím rodiči;
zápisy a ostatní role zachované. Místní10/10 Rules a56/56 nástrojových testů,
[úplné CI47693644698](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47693644698)
zdroje387f6419e6a51dac755735aaadd3318c1779b91f včetně57 Business prošly.
Pouze DEV Rules e8a08902-d07f-40e9-bc5d-7ddcb8f37b4f jsou vydané a obsahově
ověřené; všech37 Functions/web/Storage Rules/dva joby zachované. Žádné nové
fixture/Auth, resety nebo změny retence. Čtení i první grant už jsou potvrzené výše.

[Nové rozhodnutí a kontrakt](plans/BUSINESS_BRANCH_PREMIUM.md): Business základ
zdarma, nárok jednotlivých poboček, formulář Nadpis/Text/Kategorie/Pobočka/Prémium.
Vlastník výslovně sjednotil všechny účty na50 Shoutů za24 hodin a odstup2 minuty.
Limit dvou propagací zůstává společný pro celou firmu. Server kontroluje
obě inkarnace rodičů, revize, souběh a7denní potvrzení. Starý globální nárok se
nekopíruje na pobočky. Syrová konfigurace zůstává vypnutá; výslovný DEV profil
je aktivovaný. Zdroj **e48e30e443216e3cb1bcdbc9d21db12504298997** má
[úspěšné úplné CI47673478900](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47673478900).
[Skutečný DEV přechod](plans/BUSINESS_BRANCH_PREMIUM.md#dev-result):
Hosting0bac1e9d45633de6, aktuální Rules po opravě e8a08902-d07f-40e9-bc5d-7ddcb8f37b4f,
createShout00017-sis a setBusinessPremium00006-maf. Ostatních35 Functions,
Storage Rules a oba joby zachované; prostředky obou Functions nezměněné.
Všechny čtyři serverové fáze včetně návratu mají ověřený skutečný zdrojový
ZIP,401 ochrany a RETIRED předchozí revize;68+4 veřejné hashe webu souhlasí.
První CI pokus zastavila kolize testovacího portu; místní14/14 i opakované
celé CI stejného nezměněného commitu prošly. Podmínky testů se neměnily.
Při automatické etapě byly původní neaktivní globální nárok revize2 i rodiče
zachované; pobočkové nároky, nové Shouty ani Auth tehdy nevznikly. Bez resetů,
migrace či indexů. Aktuální pilotní grant Ústí je doložený výše. Zbývají
nejvýše dva Shouty48h/72h a2min odmítnutí/opakování, starší web a otevřený
klient, vypnutí nároku a vlastní smazání. Celý pilot není živě akceptovaný.
Stripe/karta, měsíční cena za vybrané pobočky a faktura ke každé měsíční platbě
jsou [po MVP](plans/roadmap/BUSINESS_MONETIZATION.md); cena a účetní detaily otevřené.
Místní pojistka duplicity je schválená; spory a změny identity čekají na návrh.
MVP-18, váhy a aktuální produkční hranice se tím neuzavírají.

## Vzdálenost v nastavení účtu – nasazené a automaticky ověřené v DEV

[Schválený úsek](operations/FEED_DISTANCE_SETTINGS_2026-12-06.md) přesouvá dosah
z feedu do Profil → Systém. Výchozí50 km, menší strop zůstane i při prázdném
feedu; propagace nejvýše min(osobní limit,20 km). Soukromá preference se ukládá
k účtu, první feed čeká na potvrzený profil. Změna zahodí staré relace/důkazy,
ale zachová čtení, cache, kartu a filtry. Náhled vlastní publikace se nemění.
Místní Rules24 testů a souběžná klientská sada19 prošly. Přesný zdroj
4d8d733aa4fca4de8f8eb46203cc0b964288bca2 má úspěšné
[úplné CI47654143682](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47654143682),
včetně792 Flutter testů. [DEV vydání je nasazené a ověřené](operations/FEED_DISTANCE_SETTINGS_2026-12-06.md#dev-result):
Hosting360471ea8ae4e014, Rules606a325f-5245-414e-9172-d1bee8f6df79,
68+4 veřejných hashů a pět nepřihlášených POST odmítnutých401.
Všech37 Functions, Storage Rules a oba joby zachované; bez nových indexů,
fixture/účtů, obsahových či automatických preferenčních zápisů nebo retencí.
[Vlastník potvrdil kontrolu telefonu bez závady](operations/FEED_DISTANCE_SETTINGS_2026-12-06.md#phone-accepted).
Samostatný test druhého zařízení ani skutečné čtečky tím nejsou doložené;
celé MVP-19 a startovní brána zůstávají otevřené. Následuje společný návrh
zbývajících Business pravidel: duplicita, spor a změny identity firmy.
Váhy a počítání se nemění.

## Business regrese a mobilní přístupnost – 6. prosince

[Souhrnná revize](operations/BUSINESS_ACCESSIBILITY_REVIEW_2026-12-06.md):
47 serverových/Rules, 26 logo/Storage a 45 klientských testů prošlo.
Opětovná kontrola rozložení má 1 520 kombinací bez selhání a klávesnice 60.
Business piloty loga a prémia zůstávají uzavřené; společné produktové podmínky
(duplicita, spor, změna identifikačních údajů) a celé MVP-18 zůstávají otevřené.

Mobilní oprava je připravená a nasazená v DEV: filtry a reakce mají alespoň 48px cíle,
akce se zalamují bez zmenšování, reakce mají přeložené sémantické popisky
a stavy. Zdrojově ověřené slabé barvy jsou opravené. Nová sada ověřila
240 kombinací telefonních šířek, velkého písma, jazyků a obou motivů;
související reakce/soukromé odpovědi prošly 22 cílenými testy.
[Úplné CI 47584932119](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47584932119)
pro přesný zdroj 99253cd87b34c05918cc823f41754fec24732908 prošlo, včetně 785 Flutter testů.
[DEV vydání je nasazené a ověřené](operations/BUSINESS_ACCESSIBILITY_REVIEW_2026-12-06.md#dev-result):
Hosting 1a3e409b1b1c0810, 68+4 veřejných hashů a pět nepřihlášených POST odmítnutých 401.
Všech 37 Functions, oboje Rules a oba plánovače zachované; žádné obsahové zápisy.
Telefonní prohlídku vlastník následně potvrdil bez závady; skutečná čtečka
a společná závěrečná regrese zůstávají otevřené. Celé MVP-19 ani produkci
tato místní sada neuzavírá. Váhy a počítání zůstávají stejné.

## Pevných48 hodin a ruční Business prémium: DEV pilot i úklid dokončené

Pouze shoutout-dev-46c81 běží na připravené nové variantě. Runtime Functions
598b87fd279ecff71aa37f8be2752a2036dc8f0c má [úspěšné úplné CI47533217341](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47533217341).
Web bbe4b37ac70f717ab4a4dd879df628cee3ea8ae6 má úspěšné [úplné CI 47569614951](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47569614951).
Nové běžné i základní Business Shouty mají pevně48 hodin. Business s ručním
nárokem může zvolit celkem3–7 dní a společné zvýraznění/carousel. Administrátor
a owner nárok spravují odděleně od role; již publikovaný obsah doběhne.

[DEV přechod a důkazy](plans/BUSINESS_PREMIUM_48H.md#dev-rollout-results): jedna nová
setBusinessPremium a aktualizace createShout/cleanupOperationReceipts, celkem37
ACTIVE Functions. Skutečné balíčky i ukončení starých/kompatibilních revizí
ověřené;34 ostatních Functions se nezměnilo. Zachované prostředky a oba
minutové plánovače. Přidáno jen8 řádků Firestore Rules, Storage Rules beze změny.
Hosting 8a7ec9e894e88766:68 veřejných hashů +5 druhé DEV domény a401 Auth ochrany ověřené.

TestBusiness má po dokončeném pilotním vypnutí prémium neaktivní (revize 2).
Server ověřil oba audity od TestAdmin; žádný nárok se automaticky nezapnul.
[Základní Business pilot B](plans/BUSINESS_PREMIUM_48H.md#pilot-basic-business-confirmed)
potvrdil neaktivní kartu a publikaci přesně na 48 hodin, archiv i potvrzení.
[Běžný účet A](plans/BUSINESS_PREMIUM_48H.md#pilot-personal-confirmed) potvrdil
48 hodin a okamžitý horní náhled; server ověřil archiv i potvrzení.
[Prémiový C](plans/BUSINESS_PREMIUM_48H.md#pilot-premium-confirmed) potvrdil
přesně 72 hodin, obě promo funkce, archiv i okamžitý horní náhled.
Původních 13 Shoutů má nezměněná kontrolovaná metadata.
[Vypnutí i zachování voleb C jsou potvrzené](plans/BUSINESS_PREMIUM_48H.md#pilot-revocation-confirmed).
[Vlastní úklid A/B/C je dokončený a serverově ověřený](plans/BUSINESS_PREMIUM_48H.md#dev-pilot-complete).
Všechny tři jsou deleted, historie/archiv i potvrzení zůstaly zachované.
Jediná původní aktivní propagace „Promo carusel“ a její jedno místo zůstaly.
[Rozbalovací propagační karta je nasazená v DEV](plans/BUSINESS_PREMIUM_48H.md#collapsible-card-dev-result).
Výchozí stav je zavřený; sbalení zachová volby, bez nároku se neotevře.
40 cílených testů, analýza a [úplné CI 47569614951](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47569614951) prošly.
Klientská kontrola karty i uzamčení po vypnutí prošla; další ruční test tohoto úseku nezbývá.
Oprava okamžitého zobrazení vlastní publikace je schválená a
[nasazená a automaticky ověřená](plans/BUSINESS_PREMIUM_48H.md#post-publication-dev-result):
70 cílených testů, analýza a [úplné CI 47555551884](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47555551884) prošly.
DEV web b9e9f8d / Hosting 90cb9b1d4975a2b1 je ověřený 68+5 veřejnými hashi.
Všech 37 Functions, Rules, oba joby a konfigurace zůstaly zachované.
Živá kontrola nové návaznosti na A i prémiovém C prošla.
Placené předplatné, ceny, nové Auth účty, retence, produkce/main i odložené
kapacitní testy jsou mimo tento úsek. Celé MVP-18 zůstává otevřené, váhy beze změny.

Čtecí ověřovač2c897c5 opravil dvě platformní reprezentace;7 cílených regresí
prošlo. Jeho [samostatné úplné CI47539010323](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47539010323) úspěšně prošlo.
Vydávaný aplikační zdroj598b87f se touto opravou nezměnil.

<a id="local-git-reconciliation"></a>

## Sjednocení místní dokumentace a Git historie

Vlastník5.12.2026 schválil uložení a zveřejnění zbývající místní práce.
Aktuální dokumentace vychází z dokončeného Business pilotu9dc9c7d; procesní
pravidla a [zadání fotografií po MVP](plans/roadmap/SHOUT_PHOTOS_R2.md) jsou zachované.
[Původní znění všech74 místních dokumentů a poznámek](archive/LOCAL_DOCUMENTS_2026-12-05.txt)
je samostatný neměnný historický podklad, nikoli aktuální provozní pokyn.
Starší poznámky o odložení feedového pilotu neotevírají již dokončené testy.
Samostatné staré commity optimalizace Firestore se ukládají ve své větvi;
nepřipojují se k nynějšímu runtime. Tato organizace nemění aplikaci, prostředí,
retenci, main ani dokončení MVP; nedělá žádné nasazení nebo cloudový test.

## Business promo BL-026: DEV pilot i úklid dokončené

Backend 7fbea3bb7e7119573c2b24aefc08cfc204332ebc má [úspěšné úplné CI 47383021430](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47383021430).
Tři selektivní indexy READY, skutečné dotazy a zdrojové hashe sedmi Functions
i doběhnutí starých revizí jsou [ověřené](plans/BUSINESS_PROMO_LIMIT.md#dev-rollout-results).
Promo fáze active; prostředky, IAM/secrets, ostatních29 Functions, Rules a oba
plánovače zachované. Jediná doložená platformní HTTP odchylka je v protokolu.

Web 7590b3c757f1401e038dab6ec05eb4f1700e14d5 /[úplné CI47436464802 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47436464802),
Hosting ebde8d2d04ad0e27. Oprava rozpoznává přesně oba známé tvary promo odmítnutí,
včetně business-promo-active-limit [429], a ostatní kvóty/chyby nemění.
Regrese nejprve selhala, po opravě17 cílených testů, všech deset jazyků,
analýza/formát a celé CI prošly. [Výsledek a důkazy](plans/BUSINESS_PROMO_LIMIT.md#web-429-result).
68 veřejných hashů web.app +5 firebaseapp.com souhlasí; všech5 kontrolovaných
callables odmítá nepřihlášený POST. Všech36 Functions, Rules a oba joby po
webovém vydání beze změny. Konfigurace, právní verze a hra/hudba zachované.

[DEV pilot a úklid dokončené 5. prosince 2026](plans/BUSINESS_PROMO_LIMIT.md#dev-pilot-complete).
TestBusiness potvrdil správnou hlášku limitu. Po zavření formuláře a novém
otevření byl prázdný, což uživatel přijal; stav polí bezprostředně po odmítnutí
v tomto posledním průchodu samostatně nepopsal. Zachování požadavku doložené
regresí a dřívějším úspěšným opakováním C po uvolnění místa.
Všechny tři testy A/B/C jsou deleted, žádný čtvrtý nevznikl. Ověřená vlastní
historie7 dní, následný archiv60 dní a původní7denní create/delete potvrzení.
Osm původních Shoutů včetně updateTime beze změny; při kontrole zůstalo jediné
aktivní promo místo obsazené původní propagací. Žádné cloudové zápisy při
závěrečném ověření, žádné nové Auth nebo změny prostředí. Web/backend/Rules
i oba joby zachované. Další ruční test tohoto promo pilotu není otevřený.
Celé MVP-18 a společná Business/startovní akceptace zůstávají otevřené;
váhy beze změny. Produkce/main nebyly měněné.

## Zátěžová kampaň zrušená; optimalizace na konci MVP

Vlastník 12.12.2026 dosavadní zátěžové testování zrušil a výslovně schválil
vyřazení obou kapacitních měření z běžného CI. Nepokračovat v generátoru,
nových rezervacích/kreditech ani cloudových bězích. Historické důkazy zůstávají;
neúspěšný pokus ani kapacita 5 000 relací nejsou označené za úspěšné.
[Závěrečný optimalizační blok](operations/MVP_FINAL_OPTIMIZATION.md) navazuje
na dokončení funkcí a předchází finální regresi/startovní bráně. Nedokončené
kapacitní podúseky mají tento nový rozsah, stejné váhy a zůstávají otevřené.
CI změna je místně ověřená:22 testů a strukturální porovnání všech43 zachovaných
kroků. [Důkazy a větev](operations/MVP_FINAL_OPTIMIZATION.md#ověření-této-změny).
Zdroj54253ad má [úspěšné úplné CI49013049612](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49013049612);
jediný job verify prošel včetně všech zachovaných sad a buildu, obě kapacitní
měření neběžela. Žádné cloudové prostředky nebo aplikace se tímto úsekem neměnily.

Samostatný úklid původního kapacitního projektu není obnovením kampaně.
Poslední důkaz je historický: vypnutý billing a nedokončené odstavení; tato
změna projektu se nedotýká. Níže uvedené kapacitní checkpointy jsou historické,
nejsou aktuálním dalším krokem.

## Kapacitní pokus 100 relací: zastavený při připojení billing

[Skutečný výsledek a důkazy](operations/CAPACITY_K6_PROTOCOL_2026-12-04.md#live100-continuation-attempt).
Zdroj cf4897aca465fe583afcd5a0a909b6965b6276f5 má
[úspěšné úplné CI 47335880173](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47335880173).
Větev feature/capacity-live100-continuation v build/reviews/capacity-seed-diagnostics.
949 nástrojových testů, celé CI, revize i vazba 3 artefaktů /4 reportů /20 hashů prošly.
Jednorázový settlement a nový ACK vznikly přesně jednou; původních 13 důkazů
ani čtyři finanční soubory se nezměnily. Nejde o potvrzení skutečné útraty.

Živý run capacity-live100-1796390395774 obnovil pouze původní projekt
shoutout-capacity-20261201 /256947301604. Následující připojení billing
Google odmítl 403 /PERMISSION_DENIED. Nevznikly Auth, profily, Shouty,
nasazení ani feedové požadavky. Kapacita aplikace tím není změřená.

Čerstvý cleanup prokázal absenci databází a Auth. Audit Artifact Registry
ale blokuje 403 /BILLING_DISABLED, také při přesném point GET původního
repozitáře. Poslední metadata potvrzují ACTIVE a billing vypnutý/bez účtu.
Úklid je tedy zatím nedokončený: 22 management požadavků, jediná přijatá
mutace undelete, 634 z 650 cleanup slotů zbývá a žádný nejistý výsledek.
[Návrh úzkého odstavení](operations/CAPACITY_K6_PROTOCOL_2026-12-04.md#live100-restore-only-shutdown-proposal)
čeká na konkrétní souhlas před implementací; chybějící audit se nebude
vydávat za ověřený. Zátěž ani původní běh se znovu nespustí.

DEV, produkce, main, limity 1 000 Kč /330 Kč, retence a role beze změny.
Stupnice nezapočítávají neúspěšný cloudový pokus jako dokončené ověření.
Cíl 5 000 relací i celý MVP-22 zůstávají otevřené. Ruční test aplikace není potřeba.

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

[Firestore Rules d8939ee](MVP_SERVER_PLAN.md#au03-dev) na
`shoutout-dev-46c81`, 21. 12. 2026 v 09:52 SEČ. Obsah vydaných pravidel
odpovídá ověřenému sestavení. Web a Functions zůstaly beze změny.

[DEV web fcc3720](operations/WEB_REGRESSION_2026-12-13.md#dialog-feedback-dev)
na `shoutout-dev-46c81`, 21. 12. 2026 v 01:45 SEČ. Hosting
`b5bd63e380392cb2` odpovídá sestavení v 68/68 souborech.
Server a pravidla zůstaly při tomto vydání beze změny.

[Správa přezdívek v DEV](operations/NICKNAME_GUARD_INTEGRATION.md#dev-activation)
z `ec95c9a` na `shoutout-dev-46c81`, 21. 12. 2026 v Praze.
Hosting `fd71f3f75eff63c0` odpovídá sestavení v 68/68 souborech.
Ověřeny Firestore Rules, nová funkce `setNickname`, tři aktualizované
funkce a stav po převodu. Produkce se nezměnila.

[Web DEV po opravách klienta](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#c90-client-dev-result)
byl vydán 20. 12. 2026 v 16:20 UTC na `shoutout-dev-46c81`. Verze
`363865e7968b809b` má 68/68 ověřených souborů. Změnil se pouze `main.dart.js`.
[`9c7e135`](https://github.com/MikeyBeatz/ShoutOut/commit/9c7e135f643c1f6bfc1611a344537d250384baf6) · [úplné CI 50646441425](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50646441425).

[Kontrola po předání 20. 12. 2026](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-c90-result)
potvrdila DEV `shoutout-dev-46c81`, Hosting `ef7de855e2a1eefa` z 6aab1a2,
68/68 souborů, 39 aktivních Functions, připojenou ochranu `beforeCreate`
a běh údržby. [Přesné revize](operations/WEB_ENVIRONMENTS.md).
Následující tabulka zachovává starší stav při přechodu Business identity.

| Vrstva | Historický DEV stav 13. 12. 2026 |
|---|---|
| Projekt / Hosting | shoutout-dev-46c81 / d7a59ef39b686f3b /68+4 veřejných hashů |
| Web | c51fe72f5fe40566f0c7db8afd93f5207c0a22e2 / úplné CI49052966778 success; Business claims/corrections aktivní |
| Vybrané Functions | Tentýž přesný c51fe72,5 vybraných identity/údržbových Functions dočasně paused pro živý klientský pilot; skutečné ZIPy,401 ochrany, RETIRED staré revize |
| Business fáze | Správa identity paused, control active/coverageAudited; publikování48h, prémium a kvóty poboček zachované |
| Functions |38 ACTIVE; ostatních33 při serverovém přechodu zachovaných, všech38 při webovém vydání zachovaných |
| Čtení feedu | getfeedpage-00014-zaw; v tomto přechodu nezměněné |
| Firestore / Storage Rules | 0476469f-e83d-46a6-9124-1d2cb0f69a22 / 012b8e9c-e015-4a63-afac-fe092766a520;9 řádků soukromých identity deny bloků, Storage zachované |
| Plánovače | Obě původní minutové úlohy: plán/časová zóna/stav/cíl zachované |
| Prémium / kvóty | Pobočkové piloty uzavřené;41 zdrojových záznamů včetně nároků a čítačů hashově zachovaných |
| Retence / původní údaje | Původní lhůty,3 žádosti o smazání i2 Business žádosti zachované;2 nové technické receipts přesně7 dní |
| Jiné prostředí | Main/produkce/tagy i kapacitní projekt se neměnily |

[Podklady k přechodu Business identity](plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#dev-result).
Historické protokoly nepopisují současné revize Functions.

<a id="serverova-brana"></a>

## Stav implementace a otevřené části

| Oblast | Potvrzené dokončení | Co ještě zbývá |
|---|---|---|
| Feed | B1–B4 mají [uzavřenou DEV akceptaci](plans/feed/B4_DEV_ROLLOUT.md#feed-final-acceptance-complete); čtecí ochrana starých pending autorů F-06 nasazená. | Společná závěrečná regrese, optimalizace na konci MVP a produkční brána; kapacitní kampaně jsou zrušené. |
| Obsahová brána | DEV serverová tvorba, reakce, uložení, hlášení a mazání včetně idempotence; klientský writer event oznámení F-02 uzavřený. | Souřadnice poboček F-05 a zbylá autorita; celý mvp-16 není uzavřený. |
| Moderace / Business | Moderační/logo/pobočkové piloty uzavřené;48h, prémium a kvóty po pobočkách v DEV. Identita má nyní auditované DEV převzetí i aktivaci. | Společný klientský pilot identity včetně návratu, celková Business regrese a produkční brána; celý MVP-18 zůstává otevřený. |
| Archiv / životnost | Platnost → 7 dní vlastní historie → 60 dní archivu, dohledání admin/ownerem, podklad hlášení po smazání a omezený purge v DEV přijaty. | Produkční aktivace a společná regrese; původní termíny a otevřený povinný úklid respektovat. |
| Mazání účtu | Příprava/finalizace, Auth, archivace, původní purge a smazání bez přijetí nových podmínek ověřené v DEV. | Produkční brána a dohled nad potřebou ručního řešení; neplést naplánovaný purge s již provedeným. |
| Geografie | MVP-13 DEV dokončený: API, cache A/B, fallback, archivní moderace a úklid ověřené. | Produkční provozní/startovní brána a společná regrese. |
| Provoz / produkce | Oddělený app site a SDK konfigurace mají starší přípravné důkazy. | Monitoring, rozpočty, obnova, Auth/App Check, právní údaje a první release gate; závěrečná optimalizace bez obnovení zrušené zátěžové kampaně. |

## Poslední ověření a jeho hranice

Následující odstavce jsou historický kontrolní bod revize27.–28. listopadu.
Aktuální vydání a otevřený test určuje úvod a tabulka výše; staré nálezy zde
nejsou důkazem současné chyby nebo neprovedené pozdější opravy.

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
  Zátěžová kampaň je zrušená; na konci MVP zůstává závěrečná optimalizace.
- Android/iOS, monetizace a další schválené položky po MVP zůstávají v backlogu;
  revize je nepřesunula před MVP. Nové implementační/provozní volby schválit
  konkrétně; rutinní rollouty mají podmínky v RELEASING.

## Údržba

Tento soubor má jeden současný stav a další krok. Nový výsledek nahradí
předchozí souhrn; unikátní historii zachovat v plánu nebo registrovaném
[archivu](archive/README.md). Stupnice generuje
[progress.json](progress.json), nikdy ji ručně nepřepisovat.
