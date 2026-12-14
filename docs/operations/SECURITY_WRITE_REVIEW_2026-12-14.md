# Kontrola zbývajících přímých zápisů a registrace

[Stav](../PROJECT_STATUS.md) · [Priority](../TODO.md) ·
[Serverová brána](../MVP_SERVER_PLAN.md#authority-audit)

## Rozsah a výsledek

14. prosince2026 vlastník požádal pokračovat dokončením aplikace v DEV před
optimalizací a produkční instalací. Proběhla čtecí kontrola klienta, Rules,
existujících testů a malá diagnostika výhradně v lokálním Firestore emulátoru
`shoutout-rules-test` / `127.0.0.1:8080`. Výchozí zdroj je
`aef985389d35bf7a4c7f40f8e0ac266f864a264d`; změny dokumentace v pracovní kopii
nemění auditovaný aplikační kód. Nebyly změněny zdroje aplikace, Rules, živá
data/Auth, konfigurace cloudu ani schválené limity. Produkce se neinstaluje.

Použitý skill `firebase:firebase-security-rules-auditor` byl aplikován na
úzké Rules cesty: identita vlastníka, rozdíl create/update, oprávnění,
validace a možnost zbytečných zápisů. Není to úplný penetrační test projektu.
Registrační tok byl zkoumán samostatně, mimo hodnoticí rozsah tohoto skillu.

## Doložené nálezy

| ID | Potvrzený stav | Dopad |
|---|---|---|
| SW-01 | `accountReports` přijímá hlášení neexistujícího cíle a nevyžaduje rezervaci report limitu | Upravený oprávněný klient může vytvářet hlášení pro libovolná nová ID; deterministické ID brání opakování stejné dvojice, ale ne množství smyšlených cílů |
| SW-02 | `clientErrorLogs` vyžaduje oprávněného vlastníka a omezuje velikost, nikoli četnost zápisů | Upravený oprávněný klient může vytvářet další dokumenty, které zůstávají do retenčního termínu; limit velikosti jednoho logu to neřeší |

Nejde o získání cizí role nebo o přečtení soukromých údajů. Anonymní create,
podvržení reporterId a přepsání existujícího hlášení se v diagnostice správně
odmítly. Zásadní obsahové operace již používají spravovanou serverovou cestu;
staré validační větve ve zdrojové šabloně se nepovažují samy o sobě za chybu
aktivního profilu.

### Reprodukce a její hranice

Diagnostika použila `branchPremiumRulesCandidate` nad současnou šablonou,
tedy aktivní archivní/logo/pobočkový profil s aktuálním právním dokumentem.
Hash připravených Rules je
`1bcd7577fe07d040a17f71e980c24faedef40ce7a686813dbd61148bd16f5b74`, shodný s
místně zachovaným `build/business-identity-release-active/firestore.rules`.
Tato shoda není nové stažení či ověření skutečně nasazeného DEV rulesetu.

Prošlo **9 diagnostických kontrol**: odmítnutí anonymního a podvrženého
odesílatele; přijetí platného hlášení bez limiteru; odmítnutí jeho přepsání;
přijetí dvou různých neexistujících cílů; přijetí dvou logů bez limiteru;
potvrzení, že report limiter vůbec nevznikl. Přijetí útočného požadavku zde
znamená reprodukovanou mezeru, nikoli úspěšně opravenou ochranu.

Místní doklady jsou `build/security-review-2026-12-14/probe.mjs`,
`probe-results.json`, `probe-repeat.log`, `runner-result.json` a
`assessment.json`. Syntetická data byla v `finally` odstraněna. První spuštění
zablokoval sandbox na čtení lokálního CLI configstore; po rozšíření oprávnění
proběhl test pouze v emulátoru. První shellový log skončil nejasným kódem1 při
úspěšném vnitřním skriptu; opakování s přímým záznamem návratového kódu Node
potvrdilo skript i emulátor **exit0**. Dva běhy se nesčítají na18 různých testů.

## Registrace – ověřený kód a otevřené provozní podmínky

Navazující schválená [čtecí inventura14.12.](REGISTRATION_SECURITY_2026-12-14.md)
už doložila skutečný DEV Auth/App Check/kvóty a návrh dalšího místního balíku.
Následující text popisuje původní hranici prvního zdrojového auditu, nikoli
tvrzení, že ani později živá konfigurace nebyla přečtená. Ochrana registrace
je stále otevřená; inventura nic nezapínala.

Oba formuláře (`auth_gate.dart`, `business_registration.dart`) používají
`FirebaseAuth.createUserWithEmailAndPassword`. Vlastní obsahové limity neomezují
tuto Auth operaci; Firestore Rules nemohou zastavit samotné vytvoření Auth účtu.
Z kódu nelze odvodit skutečné živé nastavení Identity Platform/reCAPTCHA nebo
účtové kvóty. V tomto úseku se žádný nový Auth účet ani živá inventura nevytvářely.

Nainstalovaný `firebase_auth6.5.6` a `firebase_auth_web6.2.5` již poskytují
`initializeRecaptchaConfig`. Samostatný vlastní server pro přenos hesel tedy
není automaticky potřebnou součástí řešení. Podle aktuální
[dokumentace Identity Platform](https://docs.cloud.google.com/identity-platform/docs/recaptcha-enterprise)
existuje ochrana e-mail/heslo v režimech AUDIT a ENFORCE, která pokrývá také
registraci. AUDIT žádosti neblokuje; ENFORCE vyžaduje podporované klienty a
platné reCAPTCHA hodnocení. Google doporučuje nejprve sledovat auditní metriky.
Zapojení používá Identity Platform a reCAPTCHA Enterprise a může mít nákladové
dopady. Pouhé doplnění klientského volání ani App Check pro obsahové Functions
se nesmí vykázat jako hotová ochrana registrace.

Konkrétní DEV konfigurace, oprávnění, kvóty, finanční meze a případné další
serverové ochrany potřebují samostatný návrh po čtecí inventuře. Nyní se nic
nezapíná, nezřizuje a nevymýšlí se nový limit registrací nebo zařízení.

<a id="local-fix-proposal"></a>

## Návrh jednoho společného opravného balíku

1. U hlášení účtu vyžadovat existující veřejný profil cíle a zachovat ochranu
   smazaného/pending účtu, zákaz hlášení sebe a jediný dokument na dvojici.
   Zapojit dosavadní společný report limit **20/24h s odstupem1 minuta**;
   obsahová hlášení a bug reporty již stejný limiter používají. Rezervace a
   hlášení musí být atomické, odmítnuté hlášení kvótu nespotřebuje.
2. Pro technické chyby navrhnout oddělený limit na uživatele
   **120 logů/hodinu s odstupem1 sekunda**. To je nový navrhovaný technický
   limit, nikoli dnešní vynucené pravidlo. Oddělit jej od report a reakčních
   kvót; log a jeho rezervaci zapisovat atomicky. Selhání logování nesmí
   nahradit původní chybu uživatele ani spustit rekurzivní logování.
3. Upravit příslušné klientské cesty: průběh a čitelná chyba hlášení, zachování
   důvodu při odmítnutí a zákaz duplicitního odesílání. Nejistá odpověď se
   nevydá za jistý úspěch; opakování nevytváří další ID hlášení.
4. Ověřit Rules i skutečné klientské transakce: platný/neexistující/smazaný
   cíl, anonymní/neověřený/zakázaný účet, podvržení, souběh, hrany limitů,
   ztracenou odpověď, změnu účtu a zachování ostatních profilových oprávnění.
   Doplnit potřebné překlady, dokumentaci, evidenci, společný commit/push a CI.
   Po úspěchu přesného zdroje nasadit pouze DEV web a Firestore Rules v
   `shoutout-dev-46c81`; ověřit pořadí web → Rules a kompatibilní návrat,
   který znovu neotevře opravené zápisy. Ruční kontrolu seskupit na konec.

Vlastník14.12. tento balík výslovně schválil. Implementace a automatické
testy poběží místně/emulátor; následné nasazení jen DEV web/Rules. Bez nových
živých fixture/Auth, Functions, služeb, secrets, změn rolí či retence. Dnešní
diagnostika nic nenasadila. Registrační infrastruktura není součástí této opravy.
`content-remaining-authority` ani `registration-abuse` se průzkumem neuzavírají;
procenta a pevné váhy zůstávají stejné. Nálezy mají být opravené před závěrečnou
optimalizací a regresí, které následně předcházejí produkční instalaci.

<a id="local-result"></a>

## Schválená oprava – místní příprava

[LimitedWrites](../../lib/limited_writes.dart) používá skutečnou Firestore
transakci pro hlášení i technický log. Hlášení zachovává původní deterministické
ID, ověřuje aktuální účet před čtením/i po čekání a čte dostupný veřejný profil.
Rules současně vyžadují existenci profilu, dosavadní target deletion guard
a přesnou rezervaci `account_<reportId>` v report limiteru. Nový technický
action `clientError` používá vlastní120/h a1s, bez čerpání report/reakčních kvót.
Rate dokumenty ani jejich hodnoty se nepřevádějí/resetem; vznikají jen při
oprávněné skutečné akci. Konečné rozhodnutí o čase a kvótě mají Rules.

[Dialog](../../lib/account_report_dialog.dart) zachová důvod při chybě,
zablokuje dvojí odeslání, ukáže průběh a konkrétní známý limit. Nejisté
potvrzení se nevydává za úspěch. Existující hlášení nejde přepsat ani druhým
pokusem a odmítnutá transakce nespotřebuje další místo. Selhání logu včetně
inicializace SDK zůstává best effort bez rekurze; nevytváří automatický retry
s jiným ID. Retence zůstává60 dní, stejně jako ostatní role/oprávnění/kvóty.

33 nových klientských testů prošlo: oddělení kvót, účtová změna při čekání,
lost ack/stejné ID, atomické odmítnutí, poškozený limiter, hrany oken,
zachování formuláře a20 variant dialogu (10 jazyků ×2 motivy).
129 souvisejících emulátorových testů prošlo bez skipů: nová Rules matice,
dosavadní základní Rules a autorizační čtecí ochrany. Dále63 cílených testů
nástrojů prošlo. Cílené sady se nesčítají s budoucím úplným CI jako unikátní testy.
Celková klientská sada864/864 a analýza bez nálezů prošly. Finální dialog
znovu prošel ve všech20 variantách také na320px s2× písmem; formát je ověřený.
Přesné CI a skutečné DEV nasazení jsou doložené [níže](#dev-result);
pouhé zařazení nových testů do CI skriptu není úspěšný běh.

Základní pozitivní Rules fixture nyní rezervují legitimní akce. Rozšířená
existující purge regrese ověřuje odstranění také clientError/report limiteru
i bez rodičovského rateLimits dokumentu; produkční worker se nemění.
Nová integrační sada je součástí dosavadního `test:rules`; žádný workflow,
kapacitní scénář nebo provozní job nepřibyl. První běh nové matice odhalil
chybu čtecího testovacího helperu (vracel void), opravená matice129/129 prošla.
Katalogový test zachytil poškozené kódování jediného přesouvaného popisku;
původní český řetězec byl obnoven před pushem a nasazením.

DEV rollout bude web → Rules. Kompatibilní návrat používá web stejného
opravného zdroje, který zachovává nové rezervace; starší web ani otevření
nezajištěných Rules nejsou vhodným rollbackem této opravy. Skutečné nasazení
vyžaduje čistý přesný commit, úspěšné úplné CI a doložené hashe artefaktů.
Bezpečná ruční prohlídka dialogu bez odeslání se přidává k odloženému společnému
bloku; nové živé hlášení, logovací fixture ani Auth účet nejsou tímto plánem
založené. Kompletní autorita/registrace i živá akceptace zůstávají otevřené.

<a id="dev-result"></a>

## Úplné CI a ověřené DEV nasazení –14. prosince2026

Zdroj **61ed8da31ddb23f19617f59a534be547773bcdb2** je commitnutý/pushnutý ve
větvi `fix/account-report-log-limits` a má [úspěšné úplné CI49284390688](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49284390688).
Klientské/prohlížečové, nástrojové, serverové i všechny předepsané emulátorové
sady a závěrečný build prošly. V CI prošla také rozšířená purge regrese pro
report/clientError ledger pod neexistujícím rodičem. Lokální864 klientských,
129 souvisejících Rules a63 cílených nástrojových testů jsou uvedené výše;
jejich počty se nepřičítají znovu k celkovým CI sadám.

Po ověření čistého přesného zdroje, CI, konfigurace a artefaktů proběhl postup
**web → veřejné hashe → Firestore Rules → čtecí audit** pouze v
`shoutout-dev-46c81`. Výsledek ve13:50 SEČ:

- Hosting **65562f3983548847**, konfigurace přesně shodná s původním aktivním
  webem; všech68 veřejných souborů +4 kontrolní soubory na druhé Firebase
  doméně odpovídají release manifestu.
- Firestore Rules **bcb18188-7c87-4343-b495-ede8456d515d**, SHA-256
  `75b5bbb6fa23ee5566b92786753fc18d1fd235759b922c6034065bfd5a9fb624`.
  Obrácení přesně tří schválených editací obnoví původní nasazený text s hashem
  `1bcd7577fe07d040a17f71e980c24faedef40ce7a686813dbd61148bd16f5b74`.
- Všech38 Functions, oba minutové joby, Storage Rules
  `012b8e9c-e015-4a63-afac-fe092766a520` a všechny klientské přepínače jsou
  proti čerstvé přednasazovací inventuře zachované. Backend zůstává c51fe72.
  Nenasazovaly se Functions, indexy, TTL, Storage Rules, IAM ani nové prostředky.
- Aktivní i kompatibilní návratový web byly sestavené ze stejného zdroje.
  Návratový profil vypíná pouze nové opravy Business identity, zachovává novou
  transakční cestu hlášení/logů. Nebyl živě nasazován ani uživatelsky zkoušen.
  Staré otevřené karty je před použitím opravy potřeba obnovit; jejich původní
  zápis bez rezervace nová pravidla odmítnou. Nebyl proveden živý zapisující pilot.

Release fingerprint obsahuje69 lokálních souborů; `.last_build_id` je lokální
Flutter marker vyloučený dosavadním Hosting pravidlem `**/.*`. První HTTP
diagnostika tento interní marker mylně požadovala jako veřejný soubor a dostala
SPA index. Po doložení Hosting ignore a shodného indexového hashe se ověřilo
všech68 skutečně publikovaných assetů, žádná veřejná neshoda se nepřeskočila.
Nebylo kvůli tomu měněno zdrojové chování ani Hosting konfigurace.

Doklady jsou v `build/security-review-2026-12-14/`: `ci-proof.json`,
`rollout-gate.json`, `rules-artifact.json`, `before-cloud.json`,
`predeploy-cloud.json`, `after-cloud.json`, `public-proof.json`, oba release
manifesty, zachované `active-web/` a `rollback-web/` a logy nasazení.
Vypnutá produkce, původní obsah/účty a jejich retenční termíny jsou beze změny;
žádná nová živá fixture/Auth. Ruční kontrola dialogu bez odeslání zůstává ve
[společném odloženém bloku](WEB_REGRESSION_2026-12-13.md). Celkový bezpečnostní
audit, ochrana registrace a produkční akceptace zůstávají otevřené. Váhy a
dokončovací příznaky se nepřepisují za částečnou opravu.
