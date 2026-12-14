# Registrace – čtecí inventura DEV a návrh ochrany

[Stav](../PROJECT_STATUS.md) · [Priority](../TODO.md) ·
[Serverová kritéria](../MVP_SERVER_PLAN.md#app-check) ·
[Předchozí kontrola zápisů](SECURITY_WRITE_REVIEW_2026-12-14.md)

## Rozsah a důkazy

Vlastník schválil pouze čtecí inventuru a návrh. Dne14.12.2026 v15:43 SEČ
byla přes stávající OAuth přihlášení Firebase CLI ověřena metadata výhradně
projektu **shoutout-dev-46c81 /696035472864**. Výchozí čistý zdroj
**7ff6d6589693ef44fd28a75f26ff352af56ab5ff**. Použitý skill
`firebase:firebase-auth-basics`; žádný provisioning ani deployment z jeho
obecného návodu se v tomto čtecím rozsahu neprováděl.

[Redigovaný snímek](REGISTRATION_SECURITY_DEV_2026-12-14.json) obsahuje14
úspěšných odpovědí200:13 GET a jedno čtecí `getIamPolicy` metodou POST.
Seznamy neměly další stránku. Původní sanitizovaný záznam a diagnostický skript
jsou v ignorovaném `build/registration-security-2026-12-14/`; snímek ukládá
jeho SHA-256. Tokeny, osobní identita operátora, SMTP/OAuth secrets, fakturační
ID, obsah dokumentů a seznam Auth uživatelů se neukládaly do důkazů.
Nevznikl účet, e-mail, CAPTCHA assessment ani jiný testovací obsah; nebyly
měněny API, IAM, billing, kvóty, Auth, Rules, Functions či Hosting.

## Potvrzený stav

| Oblast | Skutečně přečtený výsledek | Význam |
|---|---|---|
| Auth | `subtype: FIREBASE_AUTH`, e-mail/heslo a Google povolené | Nejde o aktivovaný tarif Firebase Authentication with Identity Platform |
| Hesla | `ENFORCE`, minimum10 znaků, maximum4096 | Server již kontroluje tuto sílu hesla; další skladba znaků se nevynucuje |
| E-mailové soukromí | `enableImprovedEmailPrivacy: true` | Již zapnutá ochrana proti zjišťování existence e-mailů; klientské chyby ji nesmějí oslabit |
| Auth reCAPTCHA | Pole `recaptchaConfig` chybí, žádné blocking triggery | Nativní ochrana e-mailových toků není nakonfigurovaná |
| API | Identity Toolkit, reCAPTCHA Enterprise a Firebase App Check `ENABLED` | Potřebná API existují; jejich dostupnost sama nezapíná ochranu |
| Web App Check | Enterprise provider, TTL3600s; jediný SCORE klíč „ShoutOut Dev Web App Check“ | Klíč slouží App Checku, není to spravovaný Auth integrační klíč |
| Domény | Obě DEV Firebase domény a localhost v Auth i klíči; `allowAllDomains: false` | Doložený současný DEV rozsah, žádné nové domény nepřidány |
| App Check pro Auth | Seznam service konfigurací prázdný; přímý GET identitytoolkit vrací pouze jméno bez `enforcementMode` | Nenakonfigurovaný režim je dle API výchozí `OFF`, nikoli zapnuté sledování nebo vynucení |
| IAM | App Check service agent má svou roli; role `identitytoolkit.serviceAgent` v projektové policy chybí | Před Auth integrací bude potřeba ověřit/zřídit příslušnou servisní identitu a její přesnou roli; absence bindingu není důkaz neexistujícího účtu |
| Fakturace | Připojená a aktivní | Nové hodnocení může vytvářet náklady, nejde o bezplatný neplacený projekt |
| Auth reCAPTCHA metriky | `verdict_count` a `token_count`,7 dní do14.12., žádné série | Nepotvrzují zapojení ochrany; nejsou důkazem nulového provozu či neexistence zneužití |

Výchozí `OFF` a rozdíl proti sledovacímu `UNENFORCED` uvádí
[App Check API](https://firebase.google.com/docs/reference/appcheck/rest/v1/EnforcementMode).
Pro App Check s Authentication Google požaduje
[upgrade na Identity Platform](https://firebase.google.com/docs/auth/faq-and-troubleshooting#how_can_i_prevent_sms_abuse_when_using_phone_authentication).
Z této inventury se nevyvozuje vypnutí ochrany obsahových callable Functions:
jejich stávající serverová kontrola App Check je samostatná cesta.

### Kvóty a co se nepodařilo zjistit

Auth konfigurace neobsahuje dočasnou `signUpQuotaConfig`. Service Usage vrátil
všech9 dostupných metrik bez override, ale **nevrátil per-IP signup limiter**.
Například180000 queries/min/projekt je obecná API kvóta, nikoli povolený počet
registrací. Nelze ji vykázat jako naši registrační pojistku.

Google zveřejňuje výchozích **100 nových účtů/hodinu/IP**, uvádí možnost změn
bez upozornění a vlastní dodatečnou ochranu proti zneužití.
[Zdroj: limity Auth](https://firebase.google.com/docs/auth/limits).
Tato hodnota není živým měřením skutečného limiteru DEV; žádný limit nebyl
zkoušen hromadnou registrací. IP limit také nenahrazuje globální pojistku.
Skutečné měsíční MAU, vyúčtování, společná spotřeba reCAPTCHA ostatních projektů
a úplný tok App Check tokenů do Auth nebyly touto metadatovou inventurou změřené.

## Porovnání s klientem

- `lib/auth_gate.dart` a `lib/business_registration.dart` zakládají účet přímo
  `FirebaseAuth.createUserWithEmailAndPassword`. Firestore limity tuto operaci
  neřídí; případná pozdější chyba uložení profilu již založený Auth účet nevrátí.
- `lib/main.dart` aktivuje webový Enterprise App Check před spuštěním aplikace.
  To samo neaktivuje Auth enforcement ani hodnocení každé registrace.
- `pubspec.lock` a nainstalované balíky potvrzují firebase_auth6.5.6,
  firebase_auth_web6.2.5 a firebase_core_web3.12.0 s výchozím JS SDK12.19.0.
  Existuje `initializeRecaptchaConfig`; vlastní kód ho nyní nevolá. Podporovaný
  SDK si ale konfiguraci načítá i automaticky, takže absence explicitního
  volání není samostatnou příčinou chybějící serverové ochrany.
- Oba formuláře dnes pro příliš mnoho pokusů a reCAPTCHA odmítnutí používají
  obecné chyby. Je potřeba sjednotit srozumitelné hlášky, zachovat formulář a
  nevytvářet automatický nový registrační pokus při nejasném výsledku.
- Google přihlášení může založit účet také. Ochrana pouze e-mail/heslo se
  nesmí označit za pokrytí všech poskytovatelů. Google zůstává zapnutý;
  konkrétní pokrytí jeho toků se musí ověřit samostatně.

SDK chování a režimy popisuje
[nativní integrace](https://docs.cloud.google.com/identity-platform/docs/recaptcha-enterprise).
Není potřeba zavádět vlastní server, kterému by aplikace posílala hesla.

## Nákladový rámec, nikoli schválené nové výdaje

Aktuálně ověřené veřejné ceníky k14.12.2026:

- Po případném upgradu jsou e-mail a sociální přihlášení v prvním pásmu
  Identity Platform do50000 měsíčně aktivních uživatelů bez poplatku za MAU;
  další pásmo do100000 je0,0055USD/MAU. Počet uložených neaktivních účtů není
  totéž co MAU. [Ceník Identity Platform](https://cloud.google.com/identity-platform/pricing).
- reCAPTCHA má společných 10 000 hodnocení/měsíc zdarma, další pásmo do 100 000
  za 8 USD paušálně a nad 100 000 za 0,001 USD/hodnocení. Bezplatné pásmo se sdílí
  napříč účty a projekty organizace; nelze přislíbit nových10000 jen tomuto
  klíči. Připojená fakturace umožňuje další zpoplatněná hodnocení.
  [Ceník a sdílení spotřeby](https://docs.cloud.google.com/recaptcha/docs/billing-information).

Jde o ceny v USD, nikoli aktuální útratu v Kč. Hodnocení se mohou týkat také
přihlášení/obnovy hesla a dosavadního App Checku; nelze počítat jen nové účty.
Auditní režim může hodnocení účtovat také. Vlastní budget/metriky a plán
reakce proto musejí být součástí konkrétního živého návrhu; rozpočtový alert
sám není tvrdý finanční strop. Předchozí kapacitní rozpočet se nepoužívá ani
neobnovuje. Žádné nové výdaje nebo upgrade se touto inventurou nepovolují.

<a id="local-proposal"></a>

## Společný místní balík – schválený14.12.2026

Výsledek: připravený kompatibilní klient, ověřený plán spravované ochrany
registrace a přesný DEV přechod. **Pouze lokálně/mock/emulátor**, vše výchozí
vypnuté; bez živého upgradu, IAM, změn kvót, vytváření klíčů/účtů, hodnocení
nebo nasazení. Součástí rozsahu by byl společný commit/push a úplné CI.

1. Připravit sdílenou obsluhu Auth chyb pro běžnou i Business registraci,
   přihlášení a obnovu hesla: throttling, CAPTCHA/App Check odmítnutí,
   výpadek a nejasná odpověď. Zachovat ochranu existence e-mailu, vyplněné
   údaje pouze v paměti, běžné právní kroky a žádné automatické zakládání účtu
   znovu po timeoutu. Případná proaktivní inicializace nesmí blokovat celý start.
2. Připravit oddělený verzovaný plán pro upgrade, servisní identitu, Auth
   **AUDIT** a App Check **UNENFORCED**. Vstupy ověřovat proti přesnému DEV
   projektu a čerstvé konfiguraci; nezměnit poskytovatele, sílu hesla, domény,
   e-mailové soukromí ani kvóty. Auth má používat vlastní automaticky spravovaný
   integrační klíč, nikoli přepis současného App Check klíče.
3. Připravit anonymní agregované metriky hodnocení, chyb a četnosti a konkrétní
   nákladový návrh. Hranice pro blokování a případný globální/per-IP serverový
   limiter se doloží daty a předloží zvlášť; žádné nové počty se nevymyslí.
4. Ověřit klienta a skutečný SDK protokol proti místním stubům: oba druhy
   registrace, existující přihlášení, Google, reset/ověření e-mailu, návrat,
   výpadek, změnu účtu a zachování smazání/odhlášení. Emulátor nedokazuje
   cloudový reCAPTCHA verdikt; taková živá akceptace zůstane otevřená.
5. Zahrnout překlady, dokumentaci, revizi návratu a úplné CI. Návrat z ENFORCE
   do AUDIT bude samostatně ověřovaná změna; vypnutí přepínače se nesmí vydávat
   za prokázaný downgrade samotné služby. Živý přechod včetně upgrade/ceny/IAM
   se předloží až nad připraveným výsledkem. Ruční kontroly seskupit na konec.

Google doporučuje nejdřív audit a kontrolu metrik; teprve poté ENFORCE.
Samotné AUDIT nebo UNENFORCED **nezavírá** kritérium ochrany registrace ani
startovní bránu. Zbývající serverové a globální pojistky z MVP plánu nejsou
tímto návrhem vynechané. Produkce a závěrečná optimalizace mají původní pořadí.

<a id="local-result"></a>

## Místní výsledek14.12.2026

Vlastník po vysvětlení rozdílu mezi App Check a registrací schválil pokračování
v celém místním balíku výše, včetně společného commit/push a úplného CI.
Samostatná větev `feature/registration-security-preparation`, základ7ff6d65.

- `lib/auth_protection.dart`: společná klasifikace technických Auth chyb a
  zámek mezi běžnou i Business obrazovkou. Timeout ukončí čekání obrazovky,
  nezruší SDK požadavek; další odeslání se odmítne do jeho skutečného dokončení.
  Pozdní chyba je obsloužená, žádný automatický nový signup nevzniká. Síťová
  chyba při registraci se nepovažuje za jistotu, že účet nevznikl.
- Oba formuláře používají novou cestu pouze s compile-time volbou
  `SHOUTOUT_AUTH_PROTECTION_CLIENT=true`; **výchozí je false**. Stávající DEV
  konfigurace a produkční off profil se nemění. To je místní kandidátní volba,
  nikoli doklad serverové ochrany či již zapojeného vydávacího profilu.
  Před budoucím vydáním ji musí přesný aktivační build/manifest zahrnout.
- Business si před čekáním zachytí původní formulář pouze v paměti. Kandidát
  drží jeden celý běh vytvoření a uložení žádosti i po40s čekacím timeoutu,
  kontroluje původní UID před zápisem a zavírá jen vlastní aktuální route.
  Při vypnuté volbě zůstávají původní20s limity jednotlivých kroků. Pozdní
  selhání se nevydává za úspěch. Pomocná vrstva heslo nepřidává do vlastního
  úložiště ani logů; původní browser autofill se nemění.
- Přihlášení/Google/reset používají stejný zámek, soukromé neutrální odpovědi
  resetu zůstaly zachované. Nezměnily se podmínky, ověření e-mailu, vlastní
  smazání ani odhlášení. Proaktivní načítání reCAPTCHA nebylo přidáno do startu:
  podporovaný SDK si konfiguraci načítá sám a nový čekací bod by nic nechránil.
- Pět nových textů má překlady všech9 cizích jazyků. Testovaná úzká plocha
  320px,2× písmo, světlý/tmavý motiv. Formulář se při technickém odmítnutí
  nečistí; neznámé chyby nejsou vydávané za CAPTCHA verdict.
- `tools/registration_protection_plan.mjs`: čisté místní funkce nad
  redigovanou inventurou. Pevný DEV cíl, přesný40znakový zdroj, čerstvost1h,
  úplnost pozorování a digest chrání plán před záměnou či driftováním.
  Návrh čtyř fází upgrade → servisní identita → AUDIT → UNENFORCED obsahuje
  `authorization:false` a `NO_CLOUD_EXECUTOR`. Nemá cloudový zapisující adaptér,
  nezavádí blokovací práh a nelze ho vydávat za oprávnění k živému zásahu.
- Metrické dotazy jsou omezené na3 dokumentované typy a7 dní. Agregátor
  rozlišuje žádná data od skutečné nuly, odmítá neúplné stránky a sčítá
  int64 přesně; histogramy slučuje po stejných koších bez exportu labels.
  Cenový model vyžaduje explicitní MAU/počty hodnocení a zbylé společné
  bezplatné pásmo. Vrací USD v celočíselných mikrojednotkách, ne finanční
  autorizaci. Konzervativní horní odhad reCAPTCHA přičítá8USD i cenu každého
  zpoplatnitelného hodnocení; není to skutečná faktura ani přesná nabídka.

### Ověření a omezení

- **26 nových klientských testů**, včetně20 jazykových/motivových případů,
  prošlo; společně s katalogovým auditem38 cílených kontrol.
- **890/890 celé klientské regrese** prošlo se zapnutou místní kandidátní
  volbou. Nové souběhové testy zahrnují timeout, pozdní úspěch/chybu, pokračování
  Business pipeline s původním snímkem a uvolnění zámku po selhání.
- **18 místních nástrojových testů** plánu/čerstvosti/digestu, cílů, metrik,
  histogramů a nákladů prošlo.
- **7 skutečných SDK protokolových kontrol** prošlo proti vlastnímu HTTP
  loopback stubu; ne-loopback fetch je v testu zakázaný. Použitý tools Firebase
  JS SDK je12.16.0 dle stávající instalace, Flutter web používá12.19.0.
  Společný email/password protokol, reset/ověření e-mailu, Google credential
  endpoint, odhlášení, vlastní smazání a odmítnutí/throttling/výpadek jsou
  ověřené místně. Nejde o oba kompletní registrační UI průchody ani o
  prohlížečový Google popup. Emulátorový transport reCAPTCHA záměrně obchází,
  takže tyto testy **neprokazují** cloudové hodnocení ani App Check pokrytí.
  Nové testy jsou součástí dosavadního `test:tools`, workflow se nemění.
- Místně prošlo také **1019/1019 všech testů nástrojů** a diagnostický JS
  webový build se zapnutou kandidátní volbou (samostatný `candidate-web/`,
  žádný release/nasazení). První úplné CI
  [49327490724](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49327490724)
  zdroje7f3cf71351d2c7d9121b5b05b827ea200819f028 doběhlo klientské/prohlížečové
  sady a všech1019 nástrojových testů bez funkční chyby, ale nástrojový krok
  překročil2min limit (121,1s), takže celé CI **neprošlo** a serverové sady
  se nespustily. V Node SDK12.16 zůstával po odmítnutém fetch aktivní30s
  `NetworkTimeout`, který se v jeho catch větvi nečistí. Test nyní sleduje
  pouze tento SDK časovač a uklidí ho až po dokončení operace/asercí. Jeho
  dobu ani testovací/CI limity nemění, nezkracuje čekání běžící operace
  a nevynucuje ukončení procesu. Nových25 cílených Node kontrol pak prošlo
  za0,26s místo původního30,5s. Produkční SDK ani aplikace se kvůli tomu nemění.

Logy jsou v ignorovaném `build/registration-security-2026-12-14/`.
Úplné CI přesného zdroje je doložené níže. Nenásleduje žádné
nasazení; živá konfigurace zůstává stavem inventury. Nové účty/klíče, IAM,
upgrade, hodnocení, quota nebo budget změny se neprováděly. Při revizi se opravila
  jedna analyzátorová připomínka na chybějící blok if; finální analýza je bez nálezů.

<a id="ci-result"></a>

### Úplné CI – místní balík uzavřený

Zdroj **159992ff5a73f5c4d560b8878e44b57ff0226fb3** je commitnutý/pushnutý
ve větvi `feature/registration-security-preparation` a má
[úspěšné úplné CI49329418550](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49329418550).
Klientské/prohlížečové, nástrojové, serverové i předepsané emulátorové sady
a závěrečný build prošly. Nástrojový krok po úklidu SDK časovače trval96s
v původním120s limitu. Nepřeskočil se žádný potřebný test a workflow ani
časové limity se neměnily. `ci-proof.json` v místních podkladech ověřuje
úspěch přesného SHA i povinných kroků; původní neúspěšný běh zůstává zachovaný.

Výsledkem je **ověřená místní příprava**, nikoli zapnutá ochrana registrace.
DEV zůstává na webu61ed8da/Hosting65562f3983548847, backendu c51fe72 a původním
Auth/App Check nastavení inventury. Žádné cloudové změny, nasazení ani živý
zapisující pilot neproběhly. Stupnice se kvůli této části nepřeznačuje za hotovou.

### Následující brána

[Konkrétní DEV postup a celý navrhovaný balík](REGISTRATION_PROTECTION_DEV_ROLLOUT.md)
vlastník14.12. celý schválil. Stav nové implementace a skutečného provedení
je v uvedeném DEV protokolu; tento starší místní výsledek se tím nemění.

Po úplném CI předložit konkrétní DEV změnu služby: upgrade a jeho fakturaci,
přesnou servisní identitu/roli, pozorovací režimy, ověření skutečně vytvořeného
spravovaného klíče, aktivační build a měření pokrytí tokenů včetně Google.
Před živým pilotem určit jeho účetní/datovou obálku, nákladovou reakci a návrat.
Původní místní příprava sama živé výdaje nebo účty nepovolovala. ENFORCE, jeho skóre a
další globální/IP ochrany zůstávají samostatně otevřené; tímto se kritérium
`registration-abuse` neuzavírá ani nepřiděluje zpětně větší váha.
