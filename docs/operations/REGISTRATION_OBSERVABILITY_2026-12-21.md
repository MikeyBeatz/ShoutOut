# MVP-15 · Přednačtení a sledování registrací, 21. 12. 2026

[Stav](../PROJECT_STATUS.md) · [Kritéria](../MVP_SERVER_PLAN.md#app-check) ·
[Audit 16. 12.](REGISTRATION_AUDIT_RETRY_2026-12-16.md#dev-result) ·
[Předání 20. 12.](REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-c90-result)

Na [živé ověření DEV 1. 1. 2027](#pilot-result-jan1) navazuje
[místní příprava vynucení po službách](#enforcement-local-jan1),
[ověření Business registrace v Safari](#safari-business-jan1) a
[srovnání auditů s návrhem pořadí ochran](#comparison-jan1).
Následuje [místní ověření klientů Firestore](#firestore-readiness-jan1),
[samostatný návrat přes Cloud Shell](#firestore-shell-jan1),
[výsledek přerušení v DEV](#firestore-interrupt-jan1),
[porovnání čtení během vynucení](#firestore-retry-jan2),
[místní příprava App Check pro Auth](#auth-readiness-jan2),
[nástroj pro samostatné ověření Auth](#auth-window-jan2)
a [výsledek v DEV](#auth-result-jan2). [Rozbor podle operací](#risk-review-jan2)
porovnává tři hranice bez dalšího volání živé služby.
Níže uvedený původní rozsah popisuje přípravu z 21. 12.

Vlastník schválil místní přípravu, ověření, dokumentaci, commit, push a CI.
Živá aktivace, vytváření účtů, změna kvót a odesílání zpráv zůstávají mimo
tento úsek. Všechny nové funkce jsou ve výchozím stavu vypnuté.

## Co se podařilo ověřit čtením v DEV

V projektu `shoutout-dev-46c81` byl před implementací připojen vlastní
registrační handler. E-mailová reCAPTCHA byla OFF a služba App Check pro
Auth neměla nastavený režim vynucení. V Cloud Monitoring bylo 0 pravidel
upozornění a 0 kanálů. Výsledek platí pro tento projekt a čas kontroly.

Opakované čtení stejného okna 16. 12. od 20:44:32,790 do 21:14:46,879 UTC
přes [sběr metrik](../../tools/registration_protection_audit.mjs) odpovídalo
uloženým souhrnům ve všech čtyřech skupinách. Žádný interval nepřekročil
hranici okna.

| Tok | Tokeny | Verdikty | Pozorování skóre |
|---|---|---|---|
| Registrace heslem | 2 platné, 1 chybějící | 2 úspěšné, 1 `failed_in_audit` | 2 |
| Přihlášení heslem | 2 platné | 1 úspěšný | 1 |

App Check pro Auth má samostatně 12 výsledků ALLOW/VALID. V prvním shluku
kolem 20:48 UTC se překrývají intervaly chybějícího i platného tokenu,
úspěšného i nepříznivého verdiktu. Agregace neumožňuje přiřadit tyto
čtyři údaje jedné akci ani určit viníka. [Dokumentace metrik](https://docs.cloud.google.com/identity-platform/docs/recaptcha-metrics)
váže verdikt na přítomnost tokenu. Přednačtení může vysvětlit rozdíl
v počtu požadavků, příčinu `failed_in_audit` nechává otevřenou.

Další kontrola nad odděleným pilotem 20. 12. od 11:26:20,790 do
11:56:20,790 UTC potvrdila na revizi `registrationcreateguarddev-00001-qot`
dvě odpovědi HTTP 200 a jednu HTTP 403 při známé pauze. Tento pilot
proběhl s nativní ochranou vypnutou. Reset uvnitř AUDIT ověřil až [lednový pilot](#pilot-result-jan1).

## Klient

Přihlašovací obrazovka i nová Business registrace využívají
[společné přednačtení](../../lib/auth_protection.dart) pro výchozí Auth
instanci. Oprava již podané Business žádosti ho nespouští. Web zavolá
[initializeRecaptchaConfig](https://firebase.google.com/docs/reference/js/auth#initializerecaptchaconfig)
při otevření formuláře. Souběžné vstupy sdílejí jednu operaci. Po úspěchu
zůstává konfigurace v paměti stránky. Po chybě je možný nový pokus při
dalším otevření obrazovky. Aplikace sama znovu neodesílá přihlašovací údaje.
Rychlé odeslání před dokončením přípravy může stále využít běžný postup SDK.
Příprava nečeká na heslo a neblokuje přihlášení ani reset.

Příkaz připraví pouze oddělený místní soubor
`build/environments/dev.registration-preload.defines.json`.

```powershell
node tools/web_environment.mjs prepare dev --archive --business-identity=active --registration-protection=compatible --nickname=active --technical-logs --registration-preload
```

Přepínač vyžaduje chráněný webový profil DEV. Běžné vydání, produkční profil
a mobilní aplikace jej nepřebírají. Pro návrat stačí použít původní konfiguraci
a novou instanci stránky. Profil míří do DEV, pro místní ověření použít
izolovanou sadu se simulovanými odpověďmi. Samostatnou e-mailovou stránku
ani poskytovatele Google a Apple tento úsek nemění.

## Rozhodnutí serveru

[Handler](../../functions/registration_guard_dev_host.js) připravuje volitelný
jednořádkový JSON jen pro přesnou hodnotu
`SHOUTOUT_REGISTRATION_GUARD_DIAGNOSTICS=true`. Provozní konfigurace ji
neobsahuje. Zápis nastává po výsledku ověřeného callbacku mimo transakci.
Obsahuje jen `message=registration-guard-decision`, `version=1` a výsledek.

| Výsledek | Význam |
|---|---|
| `reserved` | Nová rezervace. Samotné dokončení účtu tím není doložené. |
| `replay` | Dříve povolená událost bez další spotřeby. |
| `ip_limit`, `global_limit` | Dosažená kvóta. Při souběhu obou rozhoduje první kontrolovaný globální limit. |
| `paused` | Záměrná pauza. |
| `unavailable` | Chyba včetně časového limitu. Případný pozdní commit se automaticky nevrací. |

Diagnostika nepřebírá IP, UID, kontakty, otisky, požadavek, tokeny ani
výjimky. Při chybě výstupu pokračuje původní rozhodnutí. Události před
ověřením podpisu a chyby startu handleru se neposuzují jako platná rozhodnutí.
Výpis může chybět a nepoužívá se k účtování. Před případným zapnutím ověřit
také metadata a retenci systémových logů. Vypnutí vynecháním volby.

## Upozornění

[Místní generátor](../../tools/registration_alerts.mjs) vrací tři vypnuté
návrhy bez kanálů. Nepoužívá přihlášení, síť ani systémové logy. Ukázková
čísla jsou pouze pro test hranic.

```powershell
node tools/registration_alerts.mjs 10 3 2
```

Každý vstup určuje první počet, který má za pět minut vyvolat upozornění.
V pořadí jde o všechny požadavky, HTTP 403 a HTTP 5xx. Druhé dvě skupiny
jsou podmnožiny první. Filtry zahrnují pouze `registrationcreateguarddev`
v `europe-west3` daného DEV projektu. [Cloud Run request_count](https://docs.cloud.google.com/monitoring/api/metrics_gcp_p_z#run)
měří požadavky doručené revizím. Zahrnuje opakování a nemusí zachytit
odmítnutí před kontejnerem. [Prahové podmínky](https://docs.cloud.google.com/monitoring/api/ref_v3/rest/v3/projects.alertPolicies)
sčítají série napříč revizemi. Místní náhled z úplného pětiminutového
souhrnu vrátí pro prázdný vstup `no-data`. Opožděné nebo chybějící
vzorky samy o sobě nepotvrzují klid. Tyto prahy neslouží k blokování.

Při upozornění ověřit revizi, čas pauzy, podíl opakování a druh odmítnutí.
Prověřit také dostupnost služby včetně chyb před spuštěním callbacku.
Neobnovovat kvóty ani automaticky nevypínat ochranu. Případný návrat
upozornění omezit na deaktivaci vlastních nových pravidel.

## Ověření a zbývající podmínky

Místně prošlo 66 Flutter testů, analýza dotčených souborů, sestavení webu
s přednačtením, 24 [scénářů v izolovaném Chrome](../../tools/run_registration_web_tests.mjs)
na SDK 12.19.0, 33 serverových testů, lint změněných Functions a 116 testů
nástrojů. V Chrome simulace studené chráněné registrace potřebovala dva
požadavky, po dokončené přípravě jeden. Při chybě přednačtení se ověřil
běžný postup SDK. Žádný živý Auth požadavek ani hodnocení. Testy dále
ověřily souběh, opakování, nedostupnost, obě kvóty, pauzu, selhání
diagnostiky, filtrování služby a prahové hodnoty.

Před živým krokem vybrat provozní prahy, příjemce a způsob bezpečného
ověření doručení. Prověřit náklady a dostupnost metrik. Samostatně připravit
řízené ověření nativní ochrany včetně resetu, přihlášení a rizikových
pokusů s podmínkami návratu. Ověřit i App Check pro Firestore. Trvalé
vynucení a produkční část zůstávají otevřené. Váhy MVP se nemění.

[Implementace 470514e](https://github.com/MikeyBeatz/ShoutOut/commit/470514ed8de75da47c7a3ea17a94d70a188beeb6)
prošla [úplným CI 50772395869](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50772395869)
na první pokus. Ověřena shoda zdroje, větve a všech 29 povinných kroků.
Běžný CI build ponechal přednačtení vypnuté. Sestavení se zapnutou volbou
bylo místní a neslouží k nasazení.

<a id="notification-proposal"></a>

## Návrh dalšího kroku ke schválení

Pro samostatnou kontrolu v DEV lze použít existující metriky Cloud Run bez
nového nasazení aplikace a bez dalších registrací. Zkušební prahy 10 požadavků,
3 odpovědi 403 a 2 odpovědi 5xx za pět minut jsou kandidáti pro uzavřený DEV.
Dosavadní krátký pilot nedává podklad pro produkční prahy. Nejprve posoudit
delší běžný provoz, cenu a zvolený kanál. Vyžádat souhlas k přesným prahům,
příjemci a testovací zprávě. Adresu neukládat do repozitáře.

Před aktivací porovnat filtry se skutečnými časovými řadami. Připravit
vypnuté zásady a ověřit jejich načtené nastavení, identitu projektu a kanál.
Ověřit doručení odděleně od místní simulace podmínek. Pokud nelze vyvolat
bezpečný koncový test bez nových účtů, ponechat ověření skutečného incidentu
otevřené. Při odchylce zastavit aktivaci a vrátit pouze vlastní změny.
Vlastní diagnostika a změny režimu Auth nejsou k této kontrole potřebné.

<a id="notification-deferred"></a>

## Stav upozornění v DEV po schválení 21. 12.

Vlastník vybral příjemce a odložil zřízení adresy a doručovací test.
Kontrola 12:26 UTC v `shoutout-dev-46c81` potvrdila tři vypnutá pravidla
ze zdroje `470514e` po [úplném CI 50772395869](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50772395869).
Prahy jsou 10 požadavků, 3 odpovědi 403 a 2 odpovědi 5xx za pět minut.
Kanálů bylo nula. Na tato pravidla navázala [zkouška doručení a aktivace](#notification-delivery-jan1).
Kontaktní adresu do repozitáře neukládat.

<a id="notification-delivery-jan1"></a>

## Doručení upozornění v DEV · 1. 1. 2027

Vlastník potvrdil přesměrování přes Cloudflare a schválil doručovací zkoušku
i následné zapnutí po potvrzení příjmu. Časy níže jsou v UTC. Projekt
`shoutout-dev-46c81` byl aktivní a jeho číslo souhlasilo. Před změnou měl
tři vypnutá pravidla a žádný kanál. Jejich filtry, podmínky, agregace a pokyny
odpovídaly [původním návrhům](../../tools/registration_alerts.mjs) ze zdroje
`470514e` s [úspěšným CI](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50772395869).

| Signál registrační ochrany | Práh za 5 minut | Nejvyšší pozorovaná hodnota za předchozích 14 dní |
|---|---:|---:|
| Všechny požadavky | 10 | 4 |
| HTTP 403 | 3 | 1 |
| HTTP 5xx | 2 | Bez kladného vzorku |

Porovnání použilo pětiminutové součty dostupných řad Cloud Run. Počty zahrnují
opakované požadavky. Chybějící vzorek nedokládá nulovou chybovost. Výsledky
nestačí k určení prahů pro produkci.

V 16:51:21 kontrola potvrdila jediný e-mailový kanál a jeho připojení ke všem
třem původním vypnutým pravidlům. Změnilo se jen pole `notificationChannels`.
Podle [postupu Google pro test kanálu](https://docs.cloud.google.com/monitoring/support/notification-options)
vzniklo jedno dočasné pravidlo nad úspěšnými požadavky na Monitoring API v DEV.
Sčítalo odpovědi HTTP 200 za posledních 30 minut. Upozorňovalo pouze při
otevření incidentu. Test nevyžadoval registraci, výpadek ani změnu prahů.

- V 16:55:04 Monitoring otevřel jeden zkušební incident. Vlastník ve schránce
  potvrdil zprávu `MVP15 email delivery check` pro správný projekt a službu.
- V 16:56:26 po odstranění dočasného pravidla jeho přímé načtení vrátilo 404.
  V projektu zůstala právě tři původní vypnutá pravidla a jeden kanál.
- Do 16:56:51 se na těchto pravidlech změnilo pouze `enabled` na `true`.
  Po každém zápisu proběhla kontrola daného pravidla a nakonec celého seznamu.
  Souhlasily identifikátory, kanál, filtry, podmínky, pokyny i prahy.

Zkouška ověřuje cestu z Monitoringu přes Cloudflare do provozní schránky.
Skutečný incident u registrační ochrany jsme nevyvolávali. Pro návrat vypnout
jen tři vlastní pravidla v DEV a ověřit jejich stav. Při chybě doručování
prověřit kanál, přesměrování a spam. Neměnit kvóty ani ochranu registrací.

Podle [kontrolního seznamu MVP-21](../plans/MVP_21_LEGAL_REVIEW.md#development-checklist)
jde o interní provozní upozornění nad souhrnnými počty. Do podmínek ani pokynů
nevkládat adresy uživatelů, IP, obsah nebo výpisy požadavků. Před produkcí
ověřit přístup ke schránce a uchovávání zpráv. Web, účty, režimy reCAPTCHA
a App Check, role, retenční lhůty aplikace i produkce zůstaly beze změny.

<a id="enforcement-local-jan1"></a>

## Samostatné vynucení ochran · místní příprava 1. 1. 2027

**Výchozí stav před průchodem v Safari.** [Audit v Chromu](#pilot-result-jan1)
prokázal tři toky hesla u jednoho osobního účtu. Nevysvětlil prosincové
`failed_in_audit` a neposkytl vzorek z Business registrace ani ze Safari.
Tři součty Firestore se mohou překrývat. Zatím ponechat poslední ověřené
OFF ve všech třech službách. [Registrační pojistka](REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-c90-result)
a [provozní upozornění](#notification-delivery-jan1) zůstávají aktivní.

### Co lze zopakovat bez cloudu

[Místní model](../../tools/registration_enforcement.mjs) používá pevné
prostředky DEV a [dvojici profilů webu](WEB_ENVIRONMENTS.md#registration-audit-web).
Přijímá jen čtecí výsledek ve formátu `native-report` bez překryvu hranic
intervalu. Hodnotí příslušnou službu samostatně. Chybějící nebo jiné výsledky
v dané řadě vyžadují kontrolu. U hesla se kontroluje i přítomnost vzorků
rizika a shoda počtů tokenů a verdiktů v každém toku. Ani příznivý souhrn
nepovoluje živou změnu.

| Zvolená ochrana | Jediné měněné pole | Zapnutí v modelu | Možný výchozí režim pro návrat |
|---|---|---|---|
| Firestore App Check | `firestore.googleapis.com` → `enforcementMode` | ENFORCED | OFF nebo UNENFORCED |
| Heslo v Identity Platform | `recaptchaConfig.emailPasswordEnforcementState` | ENFORCE | OFF nebo AUDIT |
| Auth App Check | `identitytoolkit.googleapis.com` → `enforcementMode` | ENFORCED | OFF nebo UNENFORCED |

Model vyžaduje samostatný plán, výhradní správu, kontrolu před zápisem
a nový odečet po změně. U [App Check](https://firebase.google.com/docs/reference/appcheck/rest/v1/projects.services)
použije aktuální `etag`. U hesla ověří existující pravidlo BLOCK proti
předloženému pravidlu. Prázdné `managedRules` v poslední inventuře DEV
nevyhoví. Žádný práh se tím nenastavuje. Při porovnání registrační funkce se
ignoruje pouze [ověřený čas změny](#pilot-reconciliation-jan1). Změna adresy
funkce kontrolou neprojde.

Záznam předchází oběma zápisům. Po přerušení lze jen ověřit nebo vrátit
vlastní změnu. Při nejasném výsledku se nejdřív čte stav. Pokud nelze
vyloučit dosud probíhající zápis, záznam zůstane otevřený bez dalšího
pokusu. Změny jiné služby se nepřepisují. Neshoda při závěrečné kontrole
brání uzavření. Režimy vynucení jsou mimo dosah původní obnovy auditu.
Nový modul nemá cloudový přenos ani příkaz pro živý zápis.

```powershell
node --test tools/registration_enforcement.test.mjs tools/registration_firestore_sdk.test.mjs
$env:REGISTRATION_SDK_OFFLINE = '1'
node tools/run_registration_web_tests.mjs
node tools/run_auth_action_tests.mjs
```

Vyžaduje nainstalované závislosti nástrojů, Chrome a pro poslední dvě
sady [ověřenou místní kopii SDK](../../tools/registration_web_sdk.mjs).
Na Node 22.23.4 prošlo 228 cílených testů režimů, původní obnovy, balíčku
a webových profilů včetně 21 [zkoušek nového modelu](../../tools/registration_enforcement.test.mjs).
Ty pokryly STOP, souběh, výpadek, změnu nastavení během zápisu, ztracené
odpovědi, opětovné otevření záznamu i odmítnutí cizího dokladu.

| Místní Chrome | Ověřeno proti simulovaným službám |
|---|---|
| [Auth SDK 12.19.0](../../tools/run_registration_web_tests.mjs) · 44 scénářů | Registrace, přihlášení a žádost o reset s přípravou i bez ní. Chybějící a neplatné tokeny obou ochran. Při ztrátě odpovědi po přijetí žádná druhá přijatá operace, včetně ověřovacího e-mailu. |
| [Stránka e-mailových akcí](../../tools/run_auth_action_tests.mjs) · 32 scénářů | U pěti odmítnutí App Check až výslovné opakování s novým tokenem. Právě jedna provedená změna. Odkazy v doručených zprávách stále obsluhuje výchozí stránka Firebase. |
| [Firestore SDK z npm 12.16.0](../../tools/registration_firestore_sdk.test.mjs) · 3 scénáře | Při platném Auth prošlo čtení i zápis se správným tokenem App Check. Při chybějícím či neplatném tokenu simulovaná služba odmítla obě operace. SDK se liší od webu 12.19.0. |

Testy ověřují požadavky SDK a reakce klienta. Skutečné rozhodnutí Googlu,
pravidla Firestore, výkon sítě a četnost mylných odmítnutí se tím neměří.

Podmínky dalšího kroku po testu v Safari shrnuje
[srovnání auditů](#comparison-jan1).

[MVP-21](../plans/MVP_21_LEGAL_REVIEW.md#development-checklist) se týká i
okamžiku přednačtení. Místní testy používají syntetické údaje. Před živou
zkouškou informovat testera ještě před otevřením formuláře. Před vydáním
ověřit komunikaci se službami Google a zápisy v zařízení i bez odeslání
formuláře a s právníkem posoudit nezbytnost a informování. Tento krok nemění
příjemce dat, retenční lhůty, role, kvóty, nastavení projektu ani produkci.

<a id="safari-business-jan1"></a>

## Business registrace v Safari na iPhonu · DEV 1. 1. 2027

**Výsledek.** V anonymní kartě Safari prošly registrace, ověření e-mailu,
obnova hesla a přihlášení ke stejné čekající žádosti. Po návratu původního
webu tester žádost zrušil. Firma nebyla schválena. Tento průchod doplňuje
[osobní účet v Chromu](#pilot-result-jan1). Dva úspěšné účty nestačí
k určení prahu pro hesla ani k posouzení všech klientů. Prosincové
`failed_in_audit` zůstává nevysvětlené.

### Průběh a návrat v UTC

- Cílem byl výhradně `shoutout-dev-46c81`. PC a Cloud Shell shodně
  ověřily výchozí stav a po vydání i [auditní web](WEB_ENVIRONMENTS.md#registration-audit-web).
  Předchozí uzavřený doklad zůstal v místním archivu. Ověření jeho úklidu
  proběhlo před založením nového běhu.
- Okno začalo v 18:41:35.737. V 18:42:25.974 byly po 50,237 s potvrzeny
  režimy AUDIT pro e-mail a UNENFORCED pro App Check u Auth i Firestore.
  Stávající registrační ochrana zůstala aktivní. Proběhlo osm kroků z dvaceti.
- Server potvrdil ověřený kontakt, údaje firmy a jedné navržené pobočky
  ve stavu žádosti `checking`. Po odhlášení a obnově hesla se u téhož
  účtu změnily časy změny hesla a přihlášení. Poslední přihlášení bylo
  v 18:50:33.637. Žádost dál čekala na schválení.
- Operátor ukončil měření v 18:51:10.212. V 18:51:56.704 byl doklad
  uzavřen s výsledkem `operator-stop`, `protectedStateMatched=true`
  a `outputLost=false`. Obě kopie verze 25 se shodovaly. Přímé čtení
  v 18:52:16.494 potvrdilo tři OFF. Od 18:52:40.239 běží [původní web](WEB_ENVIRONMENTS.md#auth-action-dev-jan1).
- Tester se po obnovení stránky a zrušení registrace vrátil na přihlášení.
  Žádost má od 18:53:40.768 stav `cancelled`. Kontrola v Auth podle
  adresy i identifikátoru potvrdila nepřítomnost účtu. Nevznikl osobní ani
  firemní profil. Zůstává záznam o žádosti o odstranění s potvrzenou absencí
  profilu podle stávajících lhůt.
- Úklid odstranil 25 verzí a řídicí dokument. V 18:56:41.496 kontrola
  nenašla žádnou generaci v adresáři běhu a čtení dokumentu vrátilo 404.
  Tři provozní upozornění zůstala aktivní. Na PC je uzavřený doklad.

### Jak vyhodnotit interval přihlášení

Opakované odečty [souhrnu](../../tools/registration_native_audit.mjs) od
18:41:35.737 do 18:51:10.212 se shodovaly. Registrace a žádost o obnovu
hesla měly každá jeden platný token a jeden úspěšný verdikt. Přihlášení
mělo jeden úspěšný verdikt, ale pro počet tokenů v tomto výřezu vyšlo
`no-data`. Všechny tři vzorky rizika byly v posledním intervalu histogramu.

Samostatná kontrola až do návratu webu v 18:52:40.239 našla jeden platný
token pro `signInWithPassword`. Jeho interval od 18:50:30.001 do 18:51:30
přesahuje konec měření o 19,788 s. Interval verdiktu skončil už v 18:51:10.
V obou odečtech chyběly jiné nebo nezařazené výsledky. Agregáty samy
nedokládají přiřazení ke konkrétnímu účtu. Úspěch přihlášení potvrzuje
také změna času v Auth a návrat na stejnou žádost.

| Platná a povolená ověření App Check | Do ukončení měření | Do návratu webu |
|---|---:|---:|
| Auth | 7 | 9 |
| Firestore podle služby | 206 | 222 |
| Firestore podle prostředku | 206 | 222 |
| Firestore podle verdiktu | 203 | 222 |

Žádná z těchto řad neobsahovala jiné výsledky. Sloupce mají stejný
začátek. Řady Firestore se mohou překrývat. Hodnoty nesčítat.
U dalšího měření porovnat přesný výřez se samostatným odečtem přes
nejbližší dokončené intervaly. Kvůli odečtu neprodlužovat aktivaci.

**Náklady a MVP-21.** Předem schválený rámec byl 10 USD před daní.
Lednový součet `assessment_count` projektu vzrostl ze šesti na deset.
Skutečnou cenu je třeba ověřit ve fakturaci. Podle [kontrolního seznamu](../plans/MVP_21_LEGAL_REVIEW.md#development-checklist)
tester před otevřením formuláře dostal informaci o vyhodnocování signálů
Googlem a vyhledání testovací adresy přes Geoapify. Před vydáním zbývá
posoudit s právníkem přednačtení i bez odeslání formuláře. Účel, příjemci,
retence, role, kvóty, Rules, Functions a produkce se nezměnily.

<a id="comparison-jan1"></a>

## Srovnání auditů a návrh pořadí ochran · 1. 1. 2027

**Doporučení pro DEV.** Připravit jako první samostatnou zkoušku App Check
pro Firestore. Zatím žádné vynucení nezapínat. Přímé čtení v 19:07 UTC
potvrdilo u `shoutout-dev-46c81` tři režimy OFF. Vlastní omezení registrací
a tři provozní upozornění zůstávají v platnosti. Srovnání použilo existující
souhrnné metriky a místní simulaci bez nového účtu nebo zápisu do DEV.

### Co zachytily původní intervaly

Podkladem jsou [prosincový audit](REGISTRATION_AUDIT_RETRY_2026-12-16.md#dev-result),
[osobní účet v Chromu](#pilot-result-jan1) a [Business v Safari](#safari-business-jan1).
Tabulka uvádí počty platných tokenů / kladných verdiktů / pozorování skóre
pro jednotlivá webová volání s heslem. Pomlčka znamená chybějící řadu.
`getOobCode` zachycuje žádost o kód. Dokončení změny hesla ověřil tester.

| Okno v UTC | Registrace | Přihlášení | Žádost o kód | Další výsledek |
|---|---:|---:|---:|---|
| 16. 12. 20:44:32,790–21:14:46,879 | 2 / 2 / 2 | 2 / 1 / 1 | — | U registrace navíc 1 `missing` a 1 `failed_in_audit` |
| 1. 1. Chrome 16:00:29,123–16:09:42,047 | 1 / 1 / 1 | 1 / 1 / 1 | 1 / 1 / 1 | Žádný další |
| 1. 1. Safari 18:41:35,737–18:51:10,212 | 1 / 1 / 1 | — / 1 / 1 | 1 / 1 / 1 | Platný token přihlášení až v delším odečtu |

Při opakovaném čtení [metrik Identity Platform](https://docs.cloud.google.com/identity-platform/docs/recaptcha-metrics)
jsme pro každé `api_name` sečetli hodnoty `token_count`, `verdict_count`
a počet pozorování v `risk_scores`. Součet četností všech pásem vždy
odpovídal `count`. Všech devět pozorování (4 + 3 + 2 podle operace)
spadalo do stejného nejvyššího konečného pásma histogramu. Počet časových
intervalů s daty v [běžném souhrnu](../../tools/registration_protection_plan.mjs)
sám o sobě neudává počet pozorování. Souhrny nelze párovat podle účtu.

Přesahující intervaly jsme vyhodnotili odděleně. Dne 16. 12. při čtení
do 21:15:46,879 přibyly kladný verdikt a skóre přihlášení s koncem
intervalu v 21:15:10. Prosincové selhání **registrace** zůstává nevysvětlené.
U Safari skončil interval platného tokenu přihlášení v 18:51:30.
Chybějící řada v kratším výřezu tedy není důkazem chybějícího tokenu.
Ani v jednom případě dodatečné hodnoty nepřičítáme k původnímu výsledku.

App Check pro Auth měl ve stejných oknech postupně 12, 8 a 7 platných
povolených ověření. U Firestore vyšly v lednu řady podle služby,
prostředku a verdiktu v Chromu 116 / 113 / 110 a v Safari 206 / 206 / 203,
vždy jen platné a povolené. Řady se mohou překrývat, proto je nesčítáme. [Místní model](../../tools/registration_enforcement.mjs)
přijal oba lednové výřezy pro náhled obou služeb App Check. U e-mailů
zastavila Chrome kontrola chybějícího pravidla a Safari už kontrola vzorku.
Stejná konfigurace bez pravidla platí pro oba. Náhled žádný zápis nepovoluje.

<a id="risk-review-jan2"></a>

### E-mailová reCAPTCHA podle operace · 2. 1. 2027

Dříve stačilo prohodit nízká a vysoká skóre registrace a přihlášení a
souhrn zůstal stejný. [Sběr](../../tools/registration_protection_audit.mjs)
teď před sloučením pásem zvlášť třídí webové operace s heslem. Neznámé
kombinace zůstávají v `unclassified`. Celková kontrola objemu je počítá dál.
[Zpráva](../../tools/registration_native_audit.mjs) zachovává původní součet,
přidává `risk.byFlow` a nevypisuje volné štítky. Řady s přesahem zůstávají
označené v `overlap`. Nepřičítat je podruhé v sousedním okně.

[Místní přehrání](../../tools/registration_risk.test.mjs) používá počty
z [výše uvedených auditů](#comparison-jan1) se syntetickými intervaly.
Tabulka udává rozsah počtu odmítnutí **jen mezi výsledky se skóre**.
Bez skóre je seznam odhadů prázdný.

| Operace | Skóre | 0,1 | 0,3 | 0,5 | Co v součtech nesouhlasí |
|---|---:|---:|---:|---:|---|
| Registrace | 4 | 0–0 | 0–0 | 0–0 | V prosinci navíc chybějící token a záporný verdikt v auditu |
| Přihlášení | 3 | 0–0 | 0–0 | 0–0 | V prosinci o jeden platný token víc než verdiktů, u Safari token až v delším odečtu |
| Žádost o kód | 2 | 0–0 | 0–0 | 0–0 | V prosinci bez dat |

Počet vzorků je součtem četností, jeden bod může nést více výsledků.
U [histogramů Monitoring](https://docs.cloud.google.com/monitoring/api/ref_v3/rest/v3/TypedValue)
se vynechaný nulový konec nedopočítává z průměru. Dolní odhad zahrnuje
jen pásma celá pod prahem, horní i pásmo obsahující hranici. Při vadném
tvaru, neplatném součtu nebo nemožném pásmu s daty vyhodnocení končí chybou.
Tokeny, verdikty a skóre nelze spárovat s konkrétním uživatelem.

**Rozhodnutí zůstává otevřené.** Všech devět výsledků spadá do jediného
vysokého pásma. Chybí podklad pro volbu hranice i odhad chybných zamítnutí.
Žádný další stejný test účtu teď neplánovat. Pro další rozhodnutí odděleně
posoudit povolený sběr z různých běžných zařízení a sítí, pokrytí všech
tří operací, nízká pásma, chybějící tokeny a skutečný význam rovnosti na
hranici. Předem vymezit dobu, náklady, soukromí i podmínky zastavení.
Zpráva ani dosavadní místní simulace nepovolují změnu služby.

### Co nastavit a co nejdřív prokázat

1. **Firestore App Check.** Ponechat stávající [práh webové aplikace](https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider)
   0,5 a životnost tokenu jednu hodinu. [Test transakcí](../../tools/registration_firestore_sdk.test.mjs)
   prošel v izolovaném Chromu se SDK 12.16.0 z nástrojů i s ověřenou kopií
   12.19.0 z [webového profilu](../../tools/registration_web_sdk.mjs).
   V obou případech simulace s platným tokenem povolila čtení i zápis,
   s chybějícím či neplatným obojí odmítla. Druhé spuštění bylo jednorázové.
   [Navazující sada](#firestore-readiness-jan1) ověřuje i průběžné odběry,
   obnovu relace a přepnutí účtu na webové verzi SDK.
2. **App Check pro Auth.** Posoudit zvlášť, protože
   [seznam dotčených operací](https://docs.cloud.google.com/identity-platform/docs/admin/app-check-integration)
   zahrnuje i ověření kódu, dokončení obnovy, změny údajů a smazání.
   Ověřit skutečnou stránku z e-mailu i návrat do aplikace, opětovné
   ověření hesla, zrušení čekající žádosti a odstranění účtu včetně
   přerušeného dokončení. V lednu úklid účtů proběhl až po návratu OFF.
   U aktivního poskytovatele Google prověřit existující použití v DEV.
   [Rozšíření přihlášení](../plans/SOCIAL_SIGN_IN.md) zůstává po MVP.
3. **E-mailová reCAPTCHA.** V DEV chybí `managedRules`. Hodnota 0,5
   z App Check se sem nepřenáší. [Místní porovnání](#risk-review-jan2)
   vyhodnotilo hodnoty `endScore` 0,1, 0,3 a 0,5 bez blokování.
   Žádná z těchto hranic nerozdělí devět vysokých skóre. Chybí vzorek
   v nízkých pásmech a podklad pro odhad mylných odmítnutí i účinnosti.
   [Příklad nastavení](https://docs.cloud.google.com/identity-platform/docs/recaptcha-enterprise)
   u hranice 0,6 uvádí odmítnutí skóre 0,5 a nižších, zatímco
   [REST popis](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v2/projects.tenants#RecaptchaManagedRule)
   zahrnuje i koncovou hodnotu. Před schválením pravidla ověřit rovnost
   na hranici, pokrytí všech tří operací a příčinu chybějících tokenů.
   [Skóre z testovacího prostředí](https://docs.cloud.google.com/recaptcha/docs/interpret-assessment-website)
   nelze bez dalšího přenést do produkce.

### Podmínky prvního živého kroku

Oba lednové průchody používaly web s přednačtením reCAPTCHA. Běžný DEV web
má přednačtení vypnuté. Před přepnutím ověřit konkrétní profil a stav klientů
podle [metrik App Check](https://firebase.google.com/docs/app-check/monitor-metrics).
U Firestore nejprve doložit návrat dostupný i při odmítnutí klientských čtení.
[Původní obnova auditu](../../tools/registration_native_window.mjs) odmítá
režim ENFORCED a [její doklad](../../tools/registration_native_transport.mjs)
využívá Firestore. Pro samostatný návrat ověřit přístup správce, shodu
projektu a revize, výpadek při zápisu i znovunačtení stavu z druhé relace.

Potom předložit ke schválení konkrétní rozsah DEV, čas na ověření účinku
i návratu, náklady a podmínky zastavení. Při [zapnutí App Check](https://firebase.google.com/docs/app-check/enable-enforcement)
může propagace trvat až 15 minut. Každou službu ověřit samostatně běžnou
operací a řízeným odmítnutím. Při potížích vrátit jen vlastní změnu,
ověřit klienta a zastavit další postup. Produkční profil a [kontrola přednačtení
podle MVP-21](../plans/MVP_21_LEGAL_REVIEW.md#development-checklist) zůstávají otevřené.

<a id="firestore-readiness-jan1"></a>

## Klienti Firestore a převzetí při výpadku · místně 1. 1. 2027

**Výsledek.** Na [zdroji 284ed28](https://github.com/MikeyBeatz/ShoutOut/commit/284ed2830db04ced67b454a4bdf1686176e21bef)
prošlo v Node 22 všech 40 kontrol včetně podtestů. Z toho bylo 27 kontrol
režimů a převzetí, 4 kontroly podkladů SDK a dvě skupiny se sedmi scénáři
v izolovaném Chromu. Balík nepřidává živý přepínač. Žádné účty, údaje
ani režimy v DEV nebo produkci se v tomto kroku nezměnily.

```powershell
node --test tools/registration_enforcement.test.mjs tools/registration_web_sdk.test.mjs tools/registration_firestore_sdk.test.mjs
```

Stávající sada CI spouští i nové scénáře. [Načtení SDK](../../tools/registration_web_sdk.mjs)
kontroluje otisky veřejných souborů z gstatic. Pro spuštění bez sítě musí
být v mezipaměti i `firebase-firestore.js` a v prostředí
`REGISTRATION_SDK_OFFLINE=1`. [Prohlížeč](../../tools/registration_firestore_browser.mjs)
má přístup pouze k místnímu serveru. Používáme skutečné SDK 12.19.0
a simulujeme autentizační službu, poskytovatele App Check i server Firestore.

### Co přibylo vůči prvnímu srovnání

- [Transakce](../../tools/registration_firestore_suite.js) prošly při zahájení
  a po posunu hodin stránky o 30 minut se stejnými tokeny. Po posunu za
  jednu hodinu server odmítal původní údaje. Další operace proběhly s novým
  ID tokenem i tokenem App Check. Při výpadku poskytovatele App Check
  čtení i zápis selhaly i přes platné přihlášení. Po obnovení služby
  uspěly ve stejné relaci. Test sleduje obnovu při požadavku.
- [Průběžné odběry](../../tools/registration_firestore_streams.js) prošly
  s výchozím spojením i s vynuceným dlouhým dotazováním pro Safari a iOS.
  Záznam profilu z mezipaměti po odpojení nestačil k úspěchu. Po vynucené
  obnově tokenu musel přijít nový serverový snímek. Po odpojení odběru
  a změně účtu přišla pouze žádost druhého účtu ve stavu `checking`.
  Po chybě `UNAVAILABLE` obnovilo SDK odběr samo. [Simulovaný server](../../tools/registration_firestore_streams.mjs)
  ověřil přihlašovací údaje, cílový dokument i použití značky pro pokračování.
  Oba režimy běžely v Chromu. Test nepokrývá WebKit, vykreslení Flutteru
  ani skutečné vydávání tokenů Googlem.
- [Převzetí správcem](../../tools/registration_firestore_recovery.mjs)
  využívá místní soubor a samostatné rozhraní správce. Původní model mohl
  po ztrátě potvrzení přepsat cizí zapnutí stejného režimu. Při ztrátě
  spojení těsně před návratem také mohl nesprávně považovat dosud neodeslaný
  příkaz za rozpracovaný. [Opravený postup](../../tools/registration_enforcement.mjs)
  uloží otisk potvrzené revize před čtením výsledku a záměr návratu až
  po poslední kontrole stavu. [Regrese](../../tools/registration_enforcement.test.mjs)
  zahrnují ukončení procesu, převzetí druhou relací bez klientského čtení,
  návrat do původního OFF či UNENFORCED, souběh a poškozený záznam.
  Chybějící potvrzení aktivace nebo cizí revize zastaví automatický návrat.
  Nejasný zápis se neopakuje. Opakované ověření dokončeného návratu jen čte.

### Kompatibilita a hranice dalšího rozhodnutí

| Cesta | Zjištění a zbývající kontrola |
|---|---|
| Web DEV | [Start](../../lib/main.dart) aktivuje App Check při nastaveném klíči. Před vynucením ověřit [oba režimy spojení](../../lib/firestore_transport_web.dart) u skutečného webu včetně již otevřené karty. [Přechod účtu](../../lib/auth_gate.dart) řídí aplikace. |
| Další klienti | [Android a iOS](../../lib/firebase_options.dart) používají stejný projekt. Kód vybírá podle sestavení vývojový nebo nativní způsob ověření. Před testem zjistit, zda se skutečně používají. Vydání mobilních aplikací zůstává po MVP. |
| Diagnostika | [Přímá REST kontrola moderátora](../../tools/verify_moderator_client_access.mjs) posílá pouze ID token. Po zapnutí nepoužívat její odmítnutí jako důkaz funkce Rules. [Kontrola expirace](../../tools/expiry_client_probe.mjs) používá relaci otevřené aplikace. Správcovský přístup nedokládá funkčnost klienta. |
| Návrat | Místní převzetí vyžaduje čitelný soubor, identifikátor běhu, otisky původního plánu a správce, zastavenou původní relaci a výhradní správu. Ztrátu disku nepokrývá. Před živou změnou ověřit dostupnost dokladu i správce nezávisle na zařízení a klientském přístupu k Firestore. |

**Návaznost.** [Návrh pro samotný Firestore v DEV](#firestore-shell-jan1) vychází
z [podmínek živého kroku](#comparison-jan1). Předem ověřit výchozí
režim, správcovskou cestu zpět a aktivní klienty. Při neshodě nic nezapínat.
Auth a e-mailová reCAPTCHA zůstávají mimo tento krok.
Podle [MVP-21](../plans/MVP_21_LEGAL_REVIEW.md#development-checklist)
místní testy pracují jen se syntetickými údaji. Nevzniká nové zpracování
uživatelských dat ani změna retence.

<a id="firestore-shell-jan1"></a>

## Samostatný návrat App Check pro Firestore · místně 1. 1. 2027

**Stav.** Prošlo 52 cílených kontrol na Node 22.23.4 včetně podtestů.
Síť, přihlašovací údaje a odpovědi služeb byly simulované. Test balení
ověřil i spuštění z rozbaleného archivu bez npm a bez konfigurace PC.
Tato příprava neměnila DEV. Skutečné přepnutí, účinek na aplikaci a návrat
v Cloud Shellu musí potvrdit samostatný pilot.

```powershell
node --test tools/registration_firestore_transport.test.mjs tools/registration_enforcement.test.mjs tools/registration_native_pack.test.mjs tools/registration_native_session.test.mjs
```

**Co využíváme z minula.** Přebíráme kontrolu správce, projektu, webu,
metrik a revizí. Nástroj čte oba [lednové výřezy](#comparison-jan1)
a ověřuje tři hodnoty každého zvlášť. Žádné opakování registrace, resetu
hesla ani předání zkušebních souborů. Původní návrat z auditu přijímá
u Firestore jen pozorování. Nový [příkaz](../../tools/registration_firestore_cli.mjs)
rozlišuje vlastní potvrzené zapnutí `ENFORCED` od změny cizího správce.
[Správcovský přístup](../../tools/registration_firestore_transport.mjs)
používá pouze `shoutout-dev-46c81` / `696035472864` a vlastníka projektu.
Změnit lze jedině `enforcementMode` služby `firestore.googleapis.com`,
vždy přes [PATCH](https://firebase.google.com/docs/reference/appcheck/rest/v1/projects.services/patch)
s [aktuálním etag](https://firebase.google.com/docs/reference/appcheck/rest/v1/projects.services).

### Postup pro jeden DEV pilot ke schválení

1. Po schválení společného pushe a úspěchu úplného CI přesného zdroje
   použít z čisté kopie [balení](../../tools/registration_native_pack.mjs)
   s volbami `--firestore --project=shoutout-dev-46c81 --source-commit=<SHA> --ci-run=<běh>`.
   Nahrát archiv do běžného [Cloud Shellu s trvalým domovským adresářem](https://docs.cloud.google.com/shell/docs/how-cloud-shell-works)
   vlastníka na PC. Použít vrácený `shellCommand`, který před rozbalením ověří otisk.
   Z druhého terminálu téhož účtu ověřit dostupnost stejné složky a čtecí
   `inspect`. Dočasný režim bez zachování domovského adresáře nepoužívat.
2. V rozbalené složce použít `node tools/registration_firestore_cli.mjs --help`.
   Pro všechny operace platí `--project=shoutout-dev-46c81 --persistent-home`.
   Nejdřív `preflight`. Ověřit vlastníka, běžný web `e2ebc91716f3bfd0`,
   tři režimy OFF, oba souhrny a nepoužitý doklad. Zkontrolovat aktuální
   metriky a [aktivní klienty](#firestore-readiness-jan1) včetně případných
   nativních sestavení. Potvrdit výhradní správu, dostupný návrat,
   náklady a připravený prohlížeč. Při nejasnosti zůstat OFF.
3. Použít jeden existující testovací účet a pouze jeho vlastní profil.
   Před změnou, při vynucení a po návratu porovnat vždy jedno čtení
   s platným App Check a jedno se stejným přihlášením bez App Check.
   Očekávaná dvojice výsledků je povoleno/povoleno, povoleno/odmítnuto,
   povoleno/povoleno. Vyžadovat odpověď serveru. Samotné odmítnutí,
   mezipaměť ani čtení správce nestačí. Nepřenášet tokeny do chatu, souboru
   ani výpisu. Zahrnout běžné načtení existujícího profilu na webu.
4. Výhradně po samostatném souhlasu použít jednou `pilot` s otiskem
   a časem náhledu starého nejvýše 10 minut. Příprava před odesláním
   smí trvat nejvýše minutu. Přepnutí ovlivní všechny klienty DEV.
   [Propagace](https://firebase.google.com/docs/app-check/enable-enforcement)
   může trvat až 15 minut. Po potvrzení aktivní revize ověřit ve druhém
   terminálu shodu přes `inspect`. Při neshodě, selhání běžného čtení
   nebo po dokončení kontroly ihned zahájit návrat klávesou Enter.
   Přerušení terminálu, signál nebo uplynutí 24 minut od spuštění příkazu
   vyvolá pokus o návrat, pokud proces stále běží. Dokončení propagace
   tím není zaručené. Čekání na ověření OFF neprodlužuje zapnutí.
5. Ověřit `closed`, shodu všech tří režimů a webu, poté chování klienta po
   návratu. Zaznamenat odděleně výsledek kontrol a výsledek návratu.
   Bez automatického opakování. Další zapnutí vyžaduje nové rozhodnutí.

**Rozsah a náklady.** Nejvýše dvě změny režimu, šest cílených čtení vlastního
profilu plus běžná činnost klienta, kontrola správce a metrik. Počítat
s běžným účtováním projektu včetně případného vydání tokenu. Před startem
potvrdit limit nákladů. Žádná nová služba, změna rozpočtu, webu, Rules,
Functions, účtu, dat aplikace, Auth ani e-mailové reCAPTCHA. Produkce je
mimo rozsah. Podle [MVP-21](../plans/MVP_21_LEGAL_REVIEW.md#development-checklist)
místní testy pracují jen s umělými údaji. Doklad obsahuje režimy, identifikátory
běhu a otisky včetně otisku správce. Neobsahuje přístupové údaje ani profil.
Zachovat uzavřený doklad jako pojistku proti opakování. Zkušební kopie nástroje
uklidit podle pravidel po potvrzení návratu. Retence aplikace se nemění.

### Přerušení nebo ztráta PC

- [Doklad](../../tools/registration_firestore_recovery.mjs) leží v soukromé
  složce `$HOME/.shoutout-firestore-dev/firestore-window-v1.json` mimo archiv.
  Stejný vlastník může otevřít Cloud Shell z jiného počítače a použít stejnou
  ověřenou verzi. Výpadek celého Cloud Shellu, ztrátu domovského adresáře
  či oprávnění vlastníka tento postup nepokrývá.
- Nejdřív `inspect`. Po ověření zastavení původního procesu, výhradní správy,
  shody běhu, otisku plánu a aktivní revize lze použít jen `restore` podle
  nápovědy. Návrat ke stavu OFF funguje přes správu App Check bez čtení
  dokumentů Firestore. Výpadek Auth může oddálit závěrečnou kontrolu.
  Ve stavu `restored` se dokončí kontrola bez dalšího zápisu.
- [Testy](../../tools/registration_firestore_transport.test.mjs) rozlišují
  prokazatelně neodeslanou změnu a nejasný výsledek po odeslání. Při chybějícím
  potvrzení aktivace, nejasném rozpracovaném návratu, cizí revizi nebo
  neprokázaném vlastnictví zámku zastavit a ověřit stav se správcem projektu.
  Nemazat zámek ani doklad, neopakovat zapnutí a nepřepisovat cizí změnu.

<a id="firestore-interrupt-jan1"></a>

## Firestore v DEV po přerušení terminálu · 1. 1. 2027

**Návrat prošel. Účinek na čtení bez App Check tento pokus neověřil.**
V projektu `shoutout-dev-46c81` / `696035472864` proběhlo jedno dočasné
přepnutí App Check pro Firestore. Operátor přerušil druhý terminál ještě
před plánovaným porovnáním za vynucení. Tím tento pokus skončil.

- [Zdroj 39da2cc](https://github.com/MikeyBeatz/ShoutOut/commit/39da2cc39ccf5346f6d93e95008ae101f38785bb)
  a [úplné CI 53200976878](https://github.com/MikeyBeatz/ShoutOut/actions/runs/53200976878)
  prošly kontrolou všech 29 povinných kroků. Z čisté kopie vznikl balíček
  s 29 soubory a SHA-256 `92671629de6990ae8880f043bd4e00754e53da91b0a8681b76e0552b5f351ee2`.
  Pomocné kontroly čtení prošly místně ve 12 scénářích před pokusem
  a 10 scénářích pro návrat z přerušeného průchodu.
- Vlastník potvrdil výhradní správu DEV a používání pouze webu.
  Předběžné metriky ve 21:11–21:41 UTC byly prázdné. První terminál
  potvrdil původní OFF, druhý přečetl shodný balíček a vystavil plán.
  Přihlášený tester ověřil stávající osobní účet v Profilu. Četla se
  pouze přezdívka vlastního účtu, vždy se stejným přihlášením v rámci dvojice.
- Časy v tabulce jsou nezávislé odečty správcovského rozhraní v UTC.
  Neurčují přesnou dobu změny ani okamžik jejího rozšíření na klienty.

| Kontrola | Správcovský stav Firestore | Vlastní profil s App Check | Stejné čtení bez App Check |
|---|---|---|---|
| Před přepnutím, 21:19:40 a následná kontrola v Cloud Shellu | OFF | Úspěch | Úspěch |
| Zapnuto, 22:01:04 | ENFORCED, doklad `active`, revize souhlasí | Neprovedeno | Neprovedeno |
| Po přerušení, 22:02:45 | OFF, stejný běh a plán, doklad `closed`, revize souhlasí | Úspěch | Úspěch |

Běžný web zůstal `e2ebc91716f3bfd0`. E-mailová ochrana a App Check pro
Auth zůstaly při všech odečtech OFF. Původní čtečka auditu režim
ENFORCED odmítla podle svého kontraktu. Stav při aktivaci doložilo přímé
čtení správy App Check a kontrola z prvního terminálu. Doklad v trvalém
domovském adresáři zůstal uzavřený. Ruční opravný zápis nebyl potřeba.

**Metriky.** Odečet po přerušení za 21:59–22:05 UTC zachytil ve třech
řadách Firestore 31 / 31 / 32 platných a povolených ověření, bez jiných
výsledků. Řady se překrývají, zahrnují běžný provoz a mohou mít zpoždění.
Nelze z nich odvodit výsledek neprovedeného porovnání. Měsíční součet
`assessment_count` projektu před zkouškou byl 10. Cenu z něj určit nelze.
Podle [MVP-21](../plans/MVP_21_LEGAL_REVIEW.md#development-checklist)
zůstaly účel, přístupy a retence beze změny. Bez registrace, obnovy hesla,
zápisu testovacího obsahu, změny Rules, nasazení nebo změny rozpočtu.

Chybějící porovnání proběhlo v [samostatně schváleném novém běhu](#firestore-retry-jan2).

<a id="firestore-retry-jan2"></a>

## Ověření App Check pro Firestore v DEV · noc z 1. na 2. 1. 2027

**Vynucení a návrat prošly.** Přihlášený uživatel v Chromu četl vždy jen přezdívku
z vlastního profilu. Oba požadavky v každé dvojici měly stejné přihlášení.
Lišily se přítomností tokenu App Check. Čtení šlo přímo na server bez
použití mezipaměti. Při vynucení se profil s tokenem načetl. Na požadavek
bez tokenu server odpověděl HTTP 403 `PERMISSION_DENIED`.
Před zapnutím i po vypnutí server přijal oba požadavky.

**Příprava.** Vlastník potvrdil výhradní správu a provoz pouze na webu
v `shoutout-dev-46c81` / `696035472864`. V obou terminálech Cloud Shellu
souhlasil otisk archivu i obsah 29 souborů z [původního balíčku a CI](#firestore-interrupt-jan1).
Před archivací skript ověřil správce, uzavření předchozího běhu,
vypršení jeho plánu a shodu revize OFF. Pod oběma zámky přesunul původní doklad
do nového soukromého adresáře podle ID běhu a porovnal jeho obsah.
Místní simulace ověřila přesun a zastavení při změně revize, obsazeném
zámku nebo existujícím archivu. Nový běh `6a73…0462` použil odlišný
plán než přerušený běh `a01c…818b`. Aktivace proběhla jednou.

| Fáze | Režim Firestore | S App Check | Bez App Check |
|---|---|---|---|
| Před zapnutím | OFF ve 22:52:07 | Profil | Profil |
| Během vynucení | ENFORCED ve 22:54:38, 23:11:04 a 23:13:10 | Profil | Odmítnuto |
| Po ukončení | OFF ve 23:14:08 | Profil | Profil |

Časy označují nezávislé odečty nastavení z PC dne 1. 1. v UTC.
Pokyn k měření při vynucení odešel po 23:10 UTC, po uplynutí
[15 minut na rozšíření změny](https://firebase.google.com/docs/app-check/enable-enforcement).
Přesné časy požadavků klienta neznáme. Cloud Shell potvrdil
`active` a následně `closed` pro tentýž nový běh a plán, vždy se shodou
revize. Uzavřené doklady obou pokusů zůstaly oddělené. Web `e2ebc91716f3bfd0`,
e-mailová reCAPTCHA (OFF) a App Check pro Auth (OFF) se při kontrolách
nezměnily. Bez nasazení, změny Rules, registrace nebo zápisu obsahu.

**Metriky.** Odečet ve 23:17 UTC za období 22:50–23:15 UTC zahrnuje
vynucení i návrat do OFF a končí před poslední kontrolou v Chromu.
Řady Firestore podle služby, prostředku a verdiktu ukázaly 122 / 120 / 141
platných povolených ověření. Každá řada obsahovala právě jedno odmítnutí
`DENY` s `MISSING_UNKNOWN_ORIGIN`. Jde o překrývající se souhrny
včetně běžného provozu. Nesčítáme je ani z nich neurčujeme identitu
žadatele. Důkaz o konkrétním čtení poskytla odpověď serveru v Chromu.
Měsíční součet `assessment_count` projektu před zkouškou byl 13.
Počet vyhodnocení neurčuje cenu pokusu. Rozpočet se neměnil.

**[MVP-21](../plans/MVP_21_LEGAL_REVIEW.md#development-checklist), ČR / EU.**
Vlastník DEV ověřil body 2 a 5 v rozsahu šesti čtení stávajícího
testovacího profilu a návratu. Výstupy kontroly neobsahují přezdívku,
e-mail ani tokeny. U bodu 7 se lhůty nemění. Účel a příjemci zůstávají
stejní. Právní kontrola před veřejným vydáním zůstává otevřená.
Dalším krokem je posouzení
[App Check pro Auth a podkladů k e-mailové ochraně](#comparison-jan1).
Trvalé vynucení ani produkce nebyly předmětem tohoto průchodu.

<a id="auth-readiness-jan2"></a>

## App Check pro Auth · místní příprava 2. 1. 2027

**Rozsah.** Po [kontrole Firestore](#firestore-retry-jan2) zůstávají všechny
tři ochrany v OFF. Čtení konfigurace DEV potvrdilo původní obsluhu
e-mailových odkazů u Firebase. [Vlastní stránku](REGISTRATION_AUTH_COMPATIBILITY_2026-12-17.md#action-local-jan1)
proto nelze zaměnit za ověření skutečného e-mailu při vynucení.
Ladicí sestavení chráněného profilu DEV prošlo místně.
Žádný nový účet, e-mail, nasazení ani změna režimu.

### Zjištění a místní důkazy

- [Model návratu](../../tools/registration_enforcement.mjs) před prvním
  kontrolním čtením zaznamená revizi potvrzenou službou. Původně se u Auth
  mohl návrat opřít o později přečtenou cizí revizi. Nově při jiné revizi
  zastaví zápis. Při ztrátě potvrzení aktivace ponechá otevřený doklad
  `starting`. Správce musí ověřit skutečný stav a původ změny. Nikdy
  neopakovat aktivaci. Při výpadku ostatních služeb lze s dostupným
  `readAuth` vrátit vlastní potvrzenou revizi. Po potvrzení návratu
  zůstává stav `restored` až do shody všech tří služeb. Šest z devíti
  [vybraných zkoušek](../../tools/registration_enforcement.test.mjs)
  před opravou selhalo. Po ní prošlo všech devět i celé sady modelu,
  přenosu a balení Firestore (33 + 12 + 8). Živý přenos pro vynucení
  Auth tím nevznikl.
- [Start webu](../../lib/main.dart) v chráněném profilu připraví před
  inicializací Firebase typ Enterprise a veřejný klíč výchozí aplikace.
  [FlutterFire](../../test/app_check_bootstrap_test.dart) načítá poskytovatele
  z úložiště před obnovením účtu. Explicitní aktivace po návratu z
  `initializeApp` by byla pro první `accounts:lookup` pozdě. Při neúplném
  zápisu nebo chybě inicializace web nabídne lokalizované opakování.
  Přeskočení kontroly není náhradní cesta. Vypnutý profil a mobilní
  aplikace nemění pořadí inicializace.
- V [izolovaném Chromu](../../tools/run_registration_web_tests.mjs)
  prošlo 52 scénářů se skutečným SDK 12.19.0 a místními odpověďmi.
  Včasné ověření obnovilo relaci z IndexedDB jedním dotazem. Při
  obráceném pořadí stejný dotaz bez App Check dostal simulované
  odmítnutí 403. SDK odstranilo relaci a další načtení ji už neobnovilo.
  Samostatně prošla [kontrola úložiště v Chromu](../../test/app_check_bootstrap_browser.dart)
  i 35 kontrol startu a konfigurace. Při aktualizaci FlutterFire ověřit
  názvy klíčů, pořadí inicializace a možnost nahradit přípravu veřejným API.
- [Hlášky](../../lib/auth_protection.dart) rozlišují bezpečnostní
  ověření, síť, kvótu a chybné heslo. Kontrolu hesla má smysl
  doporučit jen po chybě přihlašovacích údajů při ověřování. Po
  přijetí žádosti o smazání může zůstat stav čekající na dokončení.
  [Zrušení registrace](../../lib/registration_cancellation.dart) sdílí
  stejné rozlišení. Opraveno také předčasné uvolnění vstupního pole
  během zavírání dialogu. Prošlo 89 cílených testů správy účtu včetně
  [kontrol chyb a překladů](../../test/account_auth_feedback_test.dart).

```powershell
node --test tools/registration_enforcement.test.mjs
$env:REGISTRATION_SDK_OFFLINE = '1'
node tools/run_registration_web_tests.mjs
dart test --platform chrome test/app_check_bootstrap_browser.dart
flutter test test/app_check_bootstrap_test.dart test/web_environment_test.dart test/account_auth_feedback_test.dart test/account_deletion_attempt_test.dart
```

### Návrh jediného společného průchodu v DEV

1. **Předpoklady.** Použít [samostatný nástroj Auth](#auth-window-jan2)
   s podmíněným návratem a převzetím po výpadku. Ověřit shodu
   vydání a návratového webu, přesné CI, výhradní správu, dostupnost
   druhého terminálu, platnost plánu, časovou rezervu a výchozí OFF.
   Prověřit přihlašování používané v DEV. Místní test přihlášení pomocí
   údajů Google nepokrývá volání `signInWithProvider` z aplikace.
   [Rozšíření přihlášení](../plans/SOCIAL_SIGN_IN.md) zůstává po MVP.
2. **Jeden termín, dvě odlišné cesty.** Po schválení živého rozsahu
   zapnout jen App Check pro Auth. V Chromu ověřit dočasný osobní účet,
   skutečný ověřovací e-mail, opětovné načtení přihlášené karty, změnu
   hesla v profilu, odhlášení, obnovu z e-mailu a přihlášení novým
   heslem. Na čekající dočasné Business žádosti ověřit její zrušení.
   Pro oba případy porovnat potvrzení odstranění a návrat na přihlášení.
   Nevyvolávat úmyslně přerušení mazání živého účtu. Tento výpadek
   zůstává v místních testech.
3. **Zastavení a úklid.** Při první odchylce nebo nedostatku času
   zastavit nové kroky. Vrátit jen vlastní potvrzenou revizi, ověřit
   všechna nastavení i přístup po návratu. Při nejistém výsledku
   nejprve ověřit stav žádosti na serveru. Zaznamenat zvlášť, co
   proběhlo až po vypnutí. Nesdílet odkazy, hesla, tokeny ani údaje
   z úložiště. Firestore, e-mailová reCAPTCHA, šablony a produkce
   zůstávají mimo tento návrh.

**[MVP-21](../plans/MVP_21_LEGAL_REVIEW.md#development-checklist), ČR / EU.**
U bodů 2, 4–7 se mění okamžik přípravy stávající ochrany. Do
`localStorage` před startem přistupuje [pomocná funkce](../../lib/app_check_bootstrap.dart)
pouze pro dva stávající klíče konfigurace FlutterFire. Neukládá nový
identifikátor uživatele, heslo ani token. Účel, příjemci, oprávnění
a lhůty se nemění. Místní náhrady neměří skutečnou síť Googlu. Před
vydáním porovnat přenosy a úložiště při čistém startu i obnovení účtu
a s právníkem ověřit nezbytnost a popis okamžiku spuštění ochrany.

<a id="auth-window-jan2"></a>

## Samostatné ověření Auth · místní nástroj 2. 1. 2027

**Stav MVP-15.** Prošlo 80 cílených testů na Node 22 s místními náhradami
služeb. Zahrnují [plán a návrat](../../tools/registration_enforcement.test.mjs),
[přenos Auth](../../tools/registration_auth_transport.test.mjs),
[oba terminály](../../tools/registration_auth_window.test.mjs),
[ověření sestavení](../../tools/registration_native_release.test.mjs),
[archiv](../../tools/registration_native_pack.test.mjs) a
[původní postup Firestore](../../tools/registration_firestore_transport.test.mjs).
Příprava nezměnila DEV, nevytvořila účet ani neodeslala e-mail.
Po samostatném schválení následoval [průchod v DEV](#auth-result-jan2).

### Příprava na PC

1. V čisté kopii opraveného zdroje vytvořit release webu DEV s volbami
   `--archive --business-identity=active --registration-protection=compatible --nickname=active --technical-logs`.
   [Ověřovač](../../tools/registration_native_release.mjs) kontroluje původ
   opravy startu, úplné CI přesných zdrojů, stejný profil i soubory obou
   sestavení proti manifestům. Návrat vyžaduje samostatnou čistou kopii
   `2f30863` ve stejném repozitáři s původním ověřeným manifestem.
2. Po úplném CI použít z kořene kandidáta Git s podporou
   `archive --add-virtual-file` a [balení](../../tools/registration_native_pack.mjs).

```text
node tools/registration_native_pack.mjs --auth --project=shoutout-dev-46c81 --source-commit=<SHA> --ci-run=<běh> --rollback-root=<absolutní-cesta-k-návratové-kopii>
```

Uchovat zvlášť `sha256` archivu a `release` veřejného dokladu webu.
Balík obsahuje nástroj Auth a `auth-release.json`. Web se nasazuje zvlášť.
Změna sestavení ruší platnost původní přípravy.

### Jeden společný termín po samostatném schválení

1. Ověřit výhradní správu, rozpočet, všechny používané klienty DEV,
   aktuální metriky a návratový web. Při nejasnosti zůstat OFF. Vlastník
   nahraje archiv na PC do trvalého domovského adresáře Cloud Shellu.
   Výstupní `shellCommand` ověří otisk před rozbalením. Otevřít dva
   terminály téhož účtu ve stejné složce `AUTH_DIR`. V prvním zkontrolovat
   `inspect` a ponechat jej pro obnovu. Ve druhém řídit průchod.
   [Vstup Auth](../../tools/registration_auth_cli.mjs) vypíše přesné volby
   přes `node tools/registration_auth_cli.mjs --help`. U všech čtyř operací
   vyžaduje `--project=shoutout-dev-46c81 --persistent-home`.
2. Po schváleném nasazení kandidáta a úplné [kontrole webu](WEB_ENVIRONMENTS.md#auth-action-dev-jan1)
   spustit `preflight` s `--release=<otisk-z-PC>`. Kontroluje tři režimy
   OFF, dvě historická měření Auth (8 a 7 platných požadavků), vlastníka
   a aktuální verzi Hostingu. Na obou doménách DEV porovnává
   [čtyři soubory, kořen a cestu /auth/action](../../tools/registration_auth_web.mjs).
   Starý web `e2ebc91716f3bfd0` pro zapnutí nepřijme.
3. Pro jediný `pilot` použít stejný otisk, přesné `issued` a `planDigest`
   z přípravy a pouze skutečně splněná potvrzení podle nápovědy. Platnost
   plánu je deset minut, příprava před zápisem nejvýše minuta. Před
   zapnutím se znovu kontroluje obsah a verze webu i zámek Firestore.
   Z `PREPARED` si odděleně uložit `runId` a otisk plánu. Po
   `RETURN_ON_ENTER` už nic nepsat do druhého terminálu. V prvním ověřit
   přes `inspect` stav `active`, `ENFORCED` a `revisionMatches: true`.
4. Spojit [osobní účet a čekající Business žádost](#auth-readiness-jan2)
   do jednoho průchodu v Chromu. Předem rozlišit úspěch běžného klienta
   od důkazu vynucení. Podle [Firebase](https://firebase.google.com/docs/app-check/enable-enforcement)
   se změna může projevovat až 15 minut. Co nelze spolehlivě ověřit
   včas, označit jako neověřené. Při první odchylce, nedostatku času
   nebo po dokončení stisknout ve druhém terminálu jednou Enter.
   Ztráta terminálu, signál nebo 24 minut od spuštění příkazu vyvolají
   pokus o návrat, pokud proces stále běží.
5. Ověřit `closed`, `OFF`, shodu revize a ostatních služeb. Vrátit
   původní web, porovnat soubory, přístup a úklid obou účtů. Zaznamenat
   případné dokončení po vypnutí samostatně. Žádné automatické opakování.

### Převzetí po přerušení

V prvním terminálu nejprve jen `inspect`. Pokud je původní proces
prokazatelně zastavený a správce má výhradní přístup, může s původním
`--run-id` a `--plan` použít `restore --exclusive --original-stopped --apply`
se společnými volbami. [Návrat](../../tools/registration_firestore_recovery.mjs)
potřebuje dostupnou službu Auth a ověření správce. Není závislý na webu
ani metrikách. Při nedostupnosti ostatních režimů zůstane po potvrzeném OFF
stav `restored` do ověření celé trojice. Při nejasném výsledku zápisu
nebo cizí revizi zastavit a ověřit skutečný stav a původ změny. Nikdy
neopakovat aktivaci, nepřepisovat cizí změnu ani nemazat zámky.
Uchovat uzavřený doklad `$HOME/.shoutout-auth-dev/auth-window-v1.json`.
Doklad Firestore se pouze kontroluje. Balík nemění Firestore ani e-mailovou
reCAPTCHA a nevolí jejich prahy.

**[MVP-21](../plans/MVP_21_LEGAL_REVIEW.md#development-checklist), ČR / EU.**
Do dokladu patří identifikátor běhu, režimy a otisky plánu, správce
a revizí. Nezapisovat hesla, kódy, přístupové tokeny ani údaje profilů.
Přenosy veřejného webu nepoužívají přihlášení správce. Účel, příjemci
a lhůty se nemění. Před vydáním ověřit skutečné přenosy podle
[předchozího rozboru](#auth-readiness-jan2). Po ověřeném návratu uklidit
pomocné kopie podle pravidel projektu.

<a id="auth-result-jan2"></a>

## App Check pro Auth · průchod v DEV 2. 1. 2027

**Rozsah.** Pouze `shoutout-dev-46c81`, anonymní Chrome na PC,
dva dočasné účty a tři vyžádané e-maily. Časy níže jsou v UTC.
[Úplné CI](https://github.com/MikeyBeatz/ShoutOut/actions/runs/53226913668)
prošlo pro [zdroj 103717c](https://github.com/MikeyBeatz/ShoutOut/commit/103717c0f4f17fd0360bff0f186bc68eb71b637d).
[Balík Auth](#auth-window-jan2) obsahoval 32 souborů včetně dokladu webu.
Otisk archivu SHA-256 byl
`40e285f9fd55b2e5df20339aef1e520be0876005f20d078e170d7bfd493961f2`.
Otisk veřejného dokladu webu byl
`882c6b7153a9e2fa8e78373753eb857e53d33a6a6ec4a004b2b8f0ef66e4ecac`.
Před změnou oba terminály potvrdily `empty` a OFF. Vlastník potvrdil
výhradní správu DEV. Rozsah byl omezený na web a rozpočtový rámec
10 USD před daní. Test nezahrnoval nativní klienty.

- Web `ac79ba9f9feb112e` prošel ve 02:34:51 všemi 77 kontrolami.
  Všechny tři režimy byly OFF. Plán z 02:35:34 odpovídal právě tomuto
  vydání. Cloud Shell potvrdil `active` se shodou revize. Ve 02:39:06
  nezávislé čtení potvrdilo ENFORCED jen pro Auth.
- U osobního účtu tester ověřil e-mail, dokončil profil, obnovil
  přihlášenou kartu, změnil heslo v profilu a po odhlášení ho obnovil
  z e-mailu. Přihlášení novým heslem vedlo ke stejné přezdívce. Server
  potvrdil soukromý i veřejný profil. Ve 02:42:34 přijal žádost o smazání.
  Tester potvrdil návrat na přihlášení a pokračoval Business registrací.
  Při kontrole ve 02:51 už úloha dosáhla fáze `content-archived`.
- U Business účtu server potvrdil ověřený e-mail, žádost `checking`
  a návrh první české pobočky. Po obnovení přihlášené karty zůstala správná
  žádost. Tester ji zrušil heslem a aplikace se vrátila na přihlášení.
  Žádost skončila jako `cancelled`, úloha jako `registration-closed`.
  Firma nebyla schválena. U obou účtů bylo potvrzené odstranění z Auth,
  vlastní žádost i ukončení úlohy bez dalšího pokusu. Konečný výmaz
  po uplynutí retenčních lhůt je samostatný krok.

### Účinek ochrany a návrat do OFF

[Firebase uvádí až 15 minut od zapnutí do účinnosti](https://firebase.google.com/docs/app-check/enable-enforcement).
Osobní část proběhla během této doby. Pro ověření odmítnutí jsme použili
[dotaz na přihlašovací metody](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v1/accounts/createAuthUri)
bez App Check, bez hesla a bez odeslání e-mailu. Odpověď HTTP 401 výslovně
odkazovala na App Check. Výsledek platí pro [tuto operaci Auth](https://docs.cloud.google.com/identity-platform/docs/admin/app-check-integration).
Po zrušení žádosti zůstal dotaz stejný, účet už v Auth neexistoval.

| Čas UTC | Stav nebo událost | Výsledek |
|---|---|---|
| 02:54:23 | Kontrola konfigurace a webu | Pouze Auth ENFORCED, původní verze pilotu |
| 02:54:39 | Dotaz bez App Check | HTTP 401 |
| 02:56:17 | Samostatné čtení po neprůkazné první kontrole návratu | Všechny tři režimy OFF |
| 02:56:36 | Dotaz bez App Check | Stále HTTP 401 |
| 02:57:20 | Původní web, nová verze `08c5e2f14ab64066` | 77/77 kontrol, všechny tři režimy OFF |
| 03:00:05 | Dotaz bez App Check | Stále HTTP 401 |
| 03:11:38 | Opětovné čtení konfigurace | Tři režimy OFF, stejná verze webu |
| 03:11:45 | Dotaz bez App Check | HTTP 200 |

Cloud Shell uzavřel stejný běh a plán s `closed`, `OFF` a shodou revize.
Po návratu [původního webu 2f30863](WEB_ENVIRONMENTS.md#auth-action-dev-jan1)
s [úspěšným CI](https://github.com/MikeyBeatz/ShoutOut/actions/runs/53063280679)
souhlasily i vstupní stránky a `/auth/action` na obou doménách.
[Ověření smyšleného kódu pro obnovu hesla](https://firebase.google.com/docs/reference/rest/auth#section-verify-password-reset-code)
vrátilo před zapnutím, během vynucení i po návratu HTTP 400 `INVALID_OOB_CODE`.
Samo o sobě tedy nedokládá účinek ochrany.

**Metriky.** Odečet za interval 02:35–03:02 UTC zachytil
19 povolených kontrol s platným App Check pro naši aplikaci a tři
odmítnutí `DENY` s `MISSING_UNKNOWN_ORIGIN`. Souhrn zahrnuje i dobu
po vypnutí. Neurčuje uživatele ani přesnou chvíli změny chování.
Poslední úspěšný dotaz ve 03:11 je mimo toto období. Při dalším návratu
ověřit samostatně stav konfigurace i skutečnou dostupnost služby.

**Dopad na MVP-15 a [MVP-21](../plans/MVP_21_LEGAL_REVIEW.md#development-checklist).**
Ověření proběhlo jen v DEV s e-mailovými odkazy Firebase. Údaje z formulářů,
adresy, hesla, kódy a tokeny do záznamu nepatří. Zkouška nezměnila
účel, přístupy ani retenční lhůty. Před vydáním zůstává k ověření rozsah
přenosů a úložišť při startu a obnovení relace podle
[místního rozboru](#auth-readiness-jan2). Zkouška neměřila skóre e-mailové
reCAPTCHA ani produkční provoz. [Devět skóre v jednom pásmu](#comparison-jan1)
stále nestačí pro výběr prahu. Cena se z počtu kontrol určit nedá.

<a id="native-audit-preview"></a>

## Příprava auditu nad existující Identity Platform

Původní `plan` připravuje prvotní přechod z Firebase Auth a `retry-plan`
navazuje na konkrétní prosincové pokusy. Původní souhlasy, záznamy o zastavení
a podmínky návratu zůstávají uzavřené. Pro současnou Identity Platform použít
tyto dva [čtecí příkazy](../../tools/registration_protection_dev.mjs).
Vyžadují stávající přihlášení Firebase CLI. Druhý příkaz uvádí historický
příklad s časy v UTC.

```powershell
node tools/registration_protection_dev.mjs native-plan
node tools/registration_protection_dev.mjs native-report 2026-12-16T20:44:32.790Z 2026-12-16T21:14:32.790Z
```

[Náhled](../../tools/registration_native_audit.mjs) kontroluje přesný DEV projekt,
stávající `beforeCreate`, poskytovatele, tenanty, e-mailovou ochranu, roli
služby, spravovaný webový klíč, dostupné metriky a původní režimy.
Výstup nemůže spustit změnu prostředí. Oba příkazy odmítají `--apply`,
nečtou účty, nezapisují pilotní relaci ani neposílají zprávy.

[Sběr](../../tools/registration_protection_audit.mjs) kontroluje každou
[stránku Cloud Monitoring](https://docs.cloud.google.com/monitoring/api/ref_v3/rest/v3/ListTimeSeriesResponse).
I při HTTP 200 neúplné výsledky s `executionErrors` či `unreachable` ukončí
sběr bez vydání dílčího součtu. V dosavadním běžícím auditu se tak uplatní
větev `monitor-failed` a pokus o návrat. Prázdná úspěšná odpověď JSON
`{}` znamená `no-data`. Ověřit i opožděné vzorky. Přesahy intervalů jsou
ve výstupu `overlap`. Výsledky Firestore podle služby, zdroje a verdiktu
se mohou překrývat, proto je nesčítat.

### Ověřené výsledky

- 21. 12. ve 13:03 UTC náhled nad DEV potvrdil stávající Identity Platform
  a registrační ochranu. E-mailová reCAPTCHA, App Check pro Auth i pro
  Firestore byly OFF. V týdnu do 21. 12. 12:38 UTC měl Auth 81 ověření
  ALLOW/VALID cílového webu. Žádná ze tří metrik Firestore nevrátila vzorek.
- Při přehrání prvních 30 minut auditu 16. 12. výše vyšlo pět tokenů,
  čtyři verdikty, tři pozorování rizika a 12 platných ověření App Check
  pro Auth. Bez přesahu intervalů. U registrací byl jeden chybějící token
  a jeden nepříznivý verdikt. Jejich vzájemnou vazbu nelze určit.
  [Žádost o reset](https://docs.cloud.google.com/identity-platform/docs/recaptcha-enterprise)
  se sleduje samostatně jako `getOobCode`. V tomto okně chybí.
  Počty žádostí samy nedokládají doručení e-mailu nebo úspěch změny hesla.
- 154 cílených testů nástrojů prošlo v Node 22.23.4. Zahrnují záměnu
  projektu, chybějící ochranu, staré oprávnění, vady první i další stránky,
  rozlišení chybějících dat a součet 99 + 1 přes dvě stránky.
  [Izolovaný Chrome](../../tools/run_registration_web_tests.mjs) prošel 26/26
  scénářů s SDK 12.19.0. Při simulovaném AUDIT po přednačtení proběhly
  registrace, přihlášení a žádost o reset každá jedním požadavkem s oběma
  tokeny. Bez skutečných hodnocení, živých registrací a změn konfigurace.

### Další krok před samostatným živým souhlasem

1. Připravit přesný zdroj a ověřené sestavení s přednačtením, samostatný
   záznam nového běhu a bezpečný návrat všech tří režimů. [Nácvik převzetí](#rehearsal-dec31)
   ověřil přenos a simulovaný návrat. Náhled žádnou změnu nepovoluje.
2. Navržené pozorování je AUDIT pro e-mail a UNENFORCED pro App Check
   u Auth a Firestore. Zachovat stávající registrační ochranu, bez změn IAM,
   limitů a pravidel. Předem vymezit cílový účet, úklid a náklady.
3. V jednom klientském bloku ohraničeném 30 minutami ověřit registraci,
   ověření e-mailu, reset v okně, přihlášení novým heslem a oprávněné čtení
   Firestore. Zachovat mez 20 kroků, zastavení při 100 pozorovaných tokenech
   nebo verdiktech a při chybě monitoringu. Zaznamenat časy bez údajů účtu.
4. Potvrdit návrat výchozího stavu i při přerušení. Po doběhnutí metrik
   zvlášť posoudit chybějící, zamítnuté a nepřiřazené výsledky a kontrolu
   rizikových pokusů. Před vynucením je nutná další revize a rozhodnutí.
   MVP-15 zůstává otevřené.

<a id="local-native-window"></a>

## Místní ověření návratu tří nastavení

Příprava navazuje na [úplné CI zdroje fd33cb0](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50807703179).
Původní postup pro přechod na Identity Platform mění pouze dvě hodnoty.
Pro nové okno se třemi režimy se nesmí použít. V simulaci by v osmi z 27
kombinací potvrdil návrat i s Firestore mimo OFF.

[Nový postup](../../tools/registration_native_window.mjs) přijímá v testech
místní transport a hodiny. V této fázi ještě neměl živý vstup.
Původní příkazy `native-plan` a `native-report` zůstaly pouze čtecí.

- Předpokladem je výchozí OFF pro všechna tři nastavení, připojená
  registrační ochrana a přesný zdroj s úplným CI. Kontrola vydání porovná
  soubory včetně `app-config.json`, manifest a očekávaný profil s přednačtením,
  zapnutým archivem, správou firem a přezdívek. Test používá vzorový artefakt.
  Tehdejší přepínač pro přednačtení umožňoval jen místní přípravu.
- Od prvního záměru běží jediné 30minutové okno. Před každou změnou se
  uloží záměr, po ní se čte výsledek. Po ověření AUDIT / UNENFORCED /
  UNENFORCED lze otevřít novou stránku. Úspěšně načtená konfigurace vydrží
  v paměti stránky. Ve třech simulovaných akcích s přednačteným OFF chyběl
  token reCAPTCHA, s AUDIT byl třikrát přítomný. To nevysvětluje jednotlivý
  historický verdikt a nenahrazuje živé měření.
- Kontrola sedmi skupin metrik každých 60 sekund končí také při neúplných
  datech, zpoždění, STOP, 20 krocích nebo 100 pozorovaných tokenech či
  verdiktech. Metriky mohou přicházet se zpožděním. Dosažený práh je signál
  pro zastavení, nikoli pevná kvóta služby.
- Návrat čte samostatně každé nastavení, mění pouze zaznamenané režimy
  tohoto běhu úzkou maskou a po ztrátě odpovědi čte skutečný stav. Cizí
  vynucení ponechá. Dokončení vyžaduje tři potvrzené OFF. Změnu chráněné
  konfigurace eviduje zvlášť. Výsledek vždy vyžaduje posouzení člověkem.
- Při výpadku počítače se obnova sama nespustí. Po návratu přístupu lze
  otevřít původní záznam s výhradním zámkem pouze pro úklid. Nedostupný
  disk, CI, účet správce nebo API mohou obnovu zdržet. Před živým souhlasem
  připravit nezávislý nouzový postup a výhradní přístup napříč pracovními
  kopiemi. API nezajišťuje atomický zápis všech tří změn.

V Node 22.23.4 prošlo 337 testů registrace včetně 12 nových v
[sadě nástrojů](../../tools/registration_protection_dev.test.mjs). Pokryto
27 kombinací návratu, přerušení před a po každém zapínacím zápisu,
ztráta šesti odpovědí jednotlivě, opětovné otevření záznamu, odmítnutí
cizího zdroje a 29 kontrol po sedmi skupinách za simulovaných 30 minut.
DEV zůstává beze změny. Až po zvláštním schválení živého přechodu plánovat
jednu osobní registraci, ověření, reset a přihlášení uvnitř okna spolu
s oprávněným čtením vlastního profilu a dohodnutým úklidem.
V době přípravy čekala upozornění na [ověření doručení](#notification-delivery-jan1).

<a id="local-emergency-return"></a>

## Nouzový návrat a příprava vydání 22. 12. 2026

Ověřeno místně a v CI. Žádné zapnutí sledování, nové účty, odeslání
e-mailu, změna vlastní ochrany ani nasazení. Příkazy `native-plan` a
`native-report` zůstávají čtecí. Přechod se dvěma hodnotami z 16. 12.
nepoužívat. Nevrací nastavení Firestore.

V Node 22.23.4 prošlo 349/349 testů registrace v 19 souborech. Nové
[regrese](../../tools/registration_protection_dev.test.mjs) zahrnují pozdní
aktivaci, změnu role i režimu během zápisu, obnovu po restartu s jednou
nedostupnou službou, poškozenou druhou kopii, dva pracovní stromy, souběh
při přebírání zámku i odmítnutí staré kopie po návratu. V izolovaném
Chromu prošlo 26/26 scénářů SDK 12.19.0 včetně registrace, přihlášení
a resetu, bez živého volání Auth či hodnocení reCAPTCHA.

### Zdroj a kontrola sestavení

[Zdroj 355866c](https://github.com/MikeyBeatz/ShoutOut/commit/355866cabde7be3dc8cc31c8902439a969d380c6)
na větvi `feature/registration-native-recovery` prošel
[úplným CI 51099746911](https://github.com/MikeyBeatz/ShoutOut/actions/runs/51099746911).
Ověřena shoda SHA a workflow `.github/workflows/flutter.yml` i úspěch
všech 29 povinných kroků v jedné úloze `verify`. Před vydáním bude třeba
samostatně doložit konkrétní release sestavení a nezávislou zálohu.

Místní release náhled v `build/mvp15-recovery-preview` má stejné vstupy
aplikace jako [DEV 23ed716](WEB_REGRESSION_2026-12-13.md#loading-logo-dev).
V porovnání s profilem DEV se mění jediná volba
`registrationRecaptchaPreload=true`. Prošel překlad Flutter webu a kontrola
69 souborů včetně místního `.last_build_id`. Otisk konfigurace je
`b1099ed5f895b41da56ba693a1f4fa9987fb3ab4e1300c7c7bd53eb82f9f9ac7`.
Tento náhled není určen k nasazení. V době jeho sestavení byl k dispozici
jen příkaz `prepare`. [Navazující příprava](#native-pilot-operator) doplňuje
kontroly vydání a samostatný nástroj pro audit.

[Kontrola kandidáta](../../tools/registration_native_release.mjs) vyžaduje
čistý přesný commit, manifest režimu release, shodu konfigurace i všech
souborů před a po načtení důkazu CI a přítomnost `auth-action.html` pro
e-mailové akce. Ověřuje adresu běhu a cestu workflow z daného commitu
i všech 29 požadovaných kontrol v jediné úspěšné úloze `verify`.
Místní testy používají simulované odpovědi GitHubu. Před živou akcí
zaznamenat skutečný SHA, číslo úplného CI, otisk sestavení, nasazenou verzi
a poslední ověřený návratový web bez přednačtení. Před použitím ověřit
[aktuální DEV web](../PROJECT_STATUS.md#posledni-overene-nasazeni), aby
návrat zachoval i pozdější opravy feedu.

### Postup při výpadku

1. Předem zajistit správu jediným operátorem, nezávislé úložiště záznamu,
   oddělené potvrzení jeho aktuálního otisku a přístup ke stejnému účtu
   vlastníka i z náhradního počítače. Bez těchto podmínek nezačínat.
   [Zámek](../../tools/registration_native_store.mjs) spojuje pracovní kopie
   jednoho repozitáře přes společný adresář Git. Nekryje samostatné klony,
   další stroje ani ruční změny z konzole. Místní zkouška použila dva
   dočasné repozitáře na jednom počítači. Živý přenos dokladů mezi zařízeními
   dosud ověřený není.
2. Před každou změnou ověřit uložení záměru do obou kopií, vlastníka,
   aktuální režim a zámek. Primární záznam je jen srovnávací kopie.
   Soubor `docs/local/registration-guard-window/native-window.json` v druhém
   úložišti je podkladem pro předání. Otisk sám nezaručuje původ souboru.
   Poškození nebo ztráta zámku zastaví další změny. Při pádu uvnitř otevírání
   se pomocný zámek `native-open.json.lock` automaticky nepřebírá.
3. Při výpadku zastavit klientské kroky. Potvrdit ukončení původního procesu
   a výhradní správu včetně konzole. Neobnovovat běh na původním počítači.
   Porovnat poslední důvěryhodný doklad, ID běhu a otisk. Neodstraňovat
   zámek na základě samotného času nebo PID jiného počítače.
4. [Nouzová obnova](../../tools/registration_native_window.mjs) ověřuje
   původního vlastníka a přesný DEV cíl. V testu obejde nedostupnost CI a
   sestavení jen při explicitním předání k návratu. Pro každou doloženou
   změnu znovu přečíst stav, uložit záměr OFF a těsně před zápisem ověřit
   oprávnění a režim. Vrátit postupně Firestore a Auth pouze z UNENFORCED
   přes [App Check enforcementMode](https://firebase.google.com/docs/reference/appcheck/rest/v1/projects.services/patch)
   a e-mail pouze z AUDIT přes
   [Identity Platform updateMask](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v2/projects/updateConfig)
   `recaptchaConfig.emailPasswordEnforcementState`. Nepřepisovat celý objekt,
   přísnější režim ani neznámou změnu. API neposkytuje jednu transakci pro
   všechny tři hodnoty. Výhradní správa je nutná i mezi posledním čtením a zápisem.
5. Nedostupnou službu ponechat otevřenou, ostatní dořešit samostatně.
   Po dílčí obnově znovu ověřit aktuální otisk z důvěryhodné druhé kopie
   proti samostatnému záznamu postupu. Starý otisk neplatí. Bez shody,
   přístupu vlastníka nebo průkazného zastavení původního procesu
   nepokračovat v zápisech. Při nedoložené aktivaci ani okamžité OFF
   nestačí k uzavření. Vyšetřit čas a výsledek původního požadavku,
   nikdy jej znovu neposílat. Při pozdním přechodu dokončit pouze návrat.
6. Potvrdit všechna tři OFF, původní konfiguraci a vlastní ochranu.
   Odchylku posoudit samostatně, ponechat oba záznamy. Uzavřený běh
   nemůže znovu zapínat ani měnit pozdější nastavení. Obnova po výpadku
   vyžaduje zásah správce. Samotné uplynutí 30 minut režimy nevypne.

<a id="native-pilot-proposal"></a>

### Návrh jednoho společného pilotu k samostatnému schválení

- Použít [postup se dvěma relacemi a rozpočet](#live-audit-preparation).
  Původní varianta se dvěma disky není pro tento průchod určená.
- Pouze `shoutout-dev-46c81` / `696035472864`. Předem schválit náklady
  a rozsah, ověřit dostupnost zálohy, čerstvou inventuru OFF/OFF/OFF
  a přesné vydání s přednačtením. Zachovat stávající ochranu registrace,
  kvóty, IAM, Rules a Functions. Upozornění a trvalé vynucení zůstanou vypnuté.
- Nejvýše 30 minut od prvního záměru, 20 kroků, kontrola sedmi skupin
  metrik po minutě. STOP při 100 pozorovaných tokenech nebo verdiktech,
  chybě či zpoždění sběru a při nesrovnalosti. Při nedokončeném nastavení
  do první minuty další aktivace nepokračuje. Ověřit náklady předem,
  opožděné metriky neposkytují pevný limit spotřeby.
- Až po potvrzení AUDIT/UNENFORCED/UNENFORCED otevřít nový anonymní web.
  Vytvořit jediný osobní testovací účet, ověřit e-mail, dokončit profil
  a odhlásit se. V témže okně sledování vyžádat
  [reset hesla](https://docs.cloud.google.com/identity-platform/docs/recaptcha-enterprise),
  skutečně změnit heslo, přihlásit se novým heslem a potvrdit serverové
  čtení vlastního profilu. Neutrální zpráva o odeslání ani samotné
  `getOobCode` úspěšný reset nedokládají.
- Zaznamenat pouze časy v UTC a výsledky. Po návratu režimů a webu
  smazat vlastní pilotní účet standardním postupem a ověřit Auth i fázi
  `content-archived` při zachování retence. Po doběhu metrik vyhodnotit
  tok registrace, resetu a přihlášení i App Check cílového webu.
  Tři řady Firestore nesčítat. Chybějící data ani agregáty nedokládají
  výsledek konkrétního pokusu. Rozhodnutí o vynucení zůstává samostatné.

<a id="native-pilot-operator"></a>

## Místní příprava řízeného auditu 22. 12. 2026

[Operátor](../../tools/registration_native_pilot.mjs), [adaptér DEV](../../tools/registration_native_cloud.mjs)
a [kontroly sestavení](../../tools/web_environment.mjs) jsou připravené místně.
[Úplné CI](https://github.com/MikeyBeatz/ShoutOut/actions/runs/51177116926) prošlo na [zdroji dde2104](https://github.com/MikeyBeatz/ShoutOut/commit/dde210488169585425cc66d9ade02da31d62278f).
Místní testy proběhly bez spojení s projektem, nasazení, změny režimů,
registrace či odeslání e-mailu. Živá [zkouška předání](#dev-handover-drill)
měla samostatný rozsah. [Rozsah pilotu](#native-pilot-proposal)
a náklady vyžadují zvláštní souhlas.

### Původní varianta se dvěma disky

K dispozici je jediný počítač. Dva místní disky nezajistí obnovu při jeho
výpadku. [Zkouška úložiště](../../tools/registration_native_backup.mjs)
pracuje s náhodným zkušebním souborem. Ověří odlišné svazky, zápis, čtení
a kontrolní součet. Fyzickou nezávislost zařízení a přístup vlastníka musí
potvrdit správce. Záložní složkou může být samostatný prázdný repozitář Git.
Nekopírovat do něj projekt, přihlašovací údaje ani pracovní dokumentaci.

1. Na hlavním zařízení použít `node tools/registration_native_backup.mjs prepare <kořen> <záloha>`.
   Otisk předat jinou důvěryhodnou cestou. Z jiného prostředí se stejnou
   zálohou ověřit `verify <záloha> <otisk>` a přístup stejného vlastníka.
   Až poté lze přes `cleanup <záloha> <otisk>` odstranit výhradně shodnou sondu.
2. V [Cloud Shellu](https://docs.cloud.google.com/shell/docs/auth) z jiného počítače
   ověřit dostupnost nástroje pro návrat, posledního záznamu i nezávislého
   otisku bez přístupu k hlavnímu počítači.
   [Omezení Cloud Shellu](https://docs.cloud.google.com/shell/docs/quotas-limits)
   vylučují spoléhání na trvale běžící proces. Bez prokázaného návratu audit nespouštět.

<a id="iphone-dev-access"></a>

### Ověření přístupu z iPhonu

Při ruční kontrole v Cloud Shellu uživatel potvrdil číslo projektu DEV
`696035472864`, přímou nepodmíněnou roli vlastníka v `gcloud`, Node.js
26.15.0 a Git 2.43.0. Po přihlášení do Firebase CLI potvrdil výsledek
`FIREBASE_DEV_OK`. Výchozí účet Firebase CLI odpovídal aktivnímu účtu
`gcloud` a [seznam aplikací](https://firebase.google.com/docs/cli#app_management)
projektu `shoutout-dev-46c81` obsahoval přesné ID webu z
[konfigurace nástroje](../../tools/registration_protection_state.mjs).
Kontrola pouze četla údaje projektu. Audit se nespustil.

Při navazující zkoušce uživatel na telefonu potvrdil `PHONE_OK`.
Jednorázová kontrola porovnala aktivní účet v Cloud Shellu s ověřeným
vlastníkem na počítači a přečetla název [úložiště DEV](#private-recovery-readiness).
Zbývá ověřit v náhradním prostředí samotný nástroj se závislostmi
a převzetí aktuální zálohy. Místní soubory se do Cloud Shellu automaticky
nepřenášejí.

<a id="private-recovery-local"></a>

### Obnova bez původního počítače

[Operátor](../../tools/registration_native_pilot.mjs) s volbou
`--private-recovery` používá místo druhého disku [společný postup obnovy](../../tools/registration_native_recovery.mjs).
[Postup pro Cloud Shell](#portable-recovery) popisuje oddělený nácvik
a nouzový návrat. Provedení živého auditu tím není schválené.

1. [Formát záznamu](../../tools/registration_native_record.mjs) povoluje
   jen identifikátory běhu a projektu, otisky, pořadí a náhodnou značku
   zápisu, časové údaje, režimy, stav obnovy a souhrnné počty. Nepřenáší
   e-mail, heslo, přístupové údaje ani původní konfiguraci. Místní kopie
   slouží ke kontrole vlastnictví zápisu.
2. [Storage](../../tools/registration_native_objects.mjs) používá výhradně
   `shoutout-dev-46c81.firebasestorage.app` a cestu
   `registrationNativeRecovery/v1/<runId>/<pořadí>-<otisk>.json`.
   [Podmínka vytvoření](https://docs.cloud.google.com/storage/docs/request-preconditions)
   chrání existující objekt před přepsáním. Po zápisu nástroj ověřuje generaci,
   metadata a přesnou shodu bajtů. Vyžaduje `private, no-store`, žádný
   sdílecí token a výslovné [zabránění veřejnému přístupu](https://docs.cloud.google.com/storage/docs/public-access-prevention)
   v režimu `enforced`. Pro [jednotný přístup](https://docs.cloud.google.com/storage/docs/uniform-bucket-level-access)
   kontroluje prázdný seznam ACL, u samostatného ACL pouze vlastníka.
3. Teprve potom se v [Firestore](../../tools/registration_native_pins.mjs)
   aktualizuje jediný dokument `registrationNativeRecovery/pilotV1` v databázi
   `(default)` téhož DEV projektu. Obsahuje ID běhu, pořadí, SHA-256 záznamu
   a generaci objektu. [Podmínka zápisu](https://firebase.google.com/docs/firestore/reference/rest/v1/Precondition)
   vyžaduje pro první zápis neexistenci dokumentu a poté přesné `updateTime`.
   Ani uzavřený běh nelze přepsat dalším pilotem. Při ztrátě odpovědi se
   výsledek ověřuje čtením. Přerušení před potvrzením ve Firestore může
   zanechat objekt bez odkazu. Takový objekt neopravňuje ke změně režimu.
4. Před změnou režimu se ověří obsah objektu mezi dvěma čteními dokladu,
   znovu vlastník a současný režim a nakonec verze dokladu. Při chybě čtení
   před odesláním lze odvolat neodeslaný záměr jen proti téže verzi.
   Nejistý zápis zastaví původní proces. Zápisy mezi službami netvoří
   společnou transakci. Stále platí výhradní správa a zastavení původního
   procesu před převzetím.
5. Po výpadku `inspectNativeRecovery` ověří aktuální dvojici a vrátí jen
   ID, pořadí, otisk a údaj o uzavření. [Předání](#local-emergency-return)
   ověří stejnou identitu a aktuální otisk znovu. Může dokončit pouze
   návrat do OFF, bez přístupu k původnímu disku a CI. Stará kopie,
   poškozený obsah ani záznam z této cesty vložený do souborové obnovy
   neprojdou. Nejasný výsledek aktivace vyžaduje vyšetření i při čtení OFF.

Při původní simulaci celých 30 minut bez výpadku a bez stránkování proběhlo 29
sběrů metrik. Samotná záloha vyžádala 45 vytvoření objektu a po 96 čteních
nastavení úložiště, metadat a obsahu. Ve Firestore šlo o 45 zápisů a 199
čtení. Jde o počty volání v testu. Nezahrnují ostatní operace auditu,
ověřování vlastníka ani mimořádnou obnovu. Živou cenu a dobu odezvy neznáme.

<a id="private-recovery-readiness"></a>

### Kontrola připravenosti předání 22. 12. 2026

Z počítače se v DEV ověřila přímá role vlastníka projektu. Firestore
vrátil pro `registrationNativeRecovery/pilotV1` odpověď 404 s přesným
jménem dokumentu. [Kontrola dokladu](../../tools/registration_native_pins.mjs)
správně rozpoznala volné místo. Zkouška ho musí ponechat volné pro pilot.

Úložiště `shoutout-dev-46c81.firebasestorage.app` patří projektu
`696035472864`. Veřejné oprávnění nebylo v IAM přímo na úložišti ani ve
výchozím seznamu přístupů nových souborů. Kontrola nepokrývala jednotlivé
soubory uživatelů. Verze a výchozí pozastavení mazání nebyly zapnuté,
retenční zásada nebyla nastavená a doba měkkého smazání byla nulová.
[Ochrana před veřejným přístupem](https://docs.cloud.google.com/storage/docs/public-access-prevention)
měla hodnotu `inherited` a účinná zásada projektu nepotvrdila vynucení.
Tento stav nesplňoval podmínky pro skutečnou zálohu. Jednotný přístup byl
vypnutý. [Test oprávnění](https://docs.cloud.google.com/storage/docs/json_api/v1/buckets/testIamPermissions)
potvrdil čtení nastavení, vytvoření a smazání objektu. Nevrátil
`storage.objects.get`. Čtení konkrétního soukromého objektu jeho
[vlastníkem](https://docs.cloud.google.com/storage/docs/access-control/lists)
ověřuje samostatná [zkouška předání](#iphone-storage-probe).
Při inventuře zápisy ani změny oprávnění neproběhly.

Ve dvou místních procesech se po ukončení prvního podařilo přečíst
druhou verzi simulovaného záznamu, odmítnout první verzi i poškozený obsah
a určit nedokončený krok. Předání použilo data ze simulace v paměti.
Tři cílené testy nouzového návratu prošly.

<a id="iphone-storage-probe"></a>

### Zkouška čtení jednoho souboru z iPhonu 22. 12. 2026

V DEV vznikl po schválení jeden 98bajtový soubor v oddělené cestě
`registrationNativeProbe/v1/`. Obsahoval značku zkoušky a náhodný údaj.
Vytvoření vyžadovalo neobsazenou cestu. Z počítače se ověřila přesná
generace, velikost, SHA-256, jediná položka ACL pro vlastníka, zákaz
ukládání do mezipaměti a nepřítomnost sdílecího tokenu v metadatech.
Soubor nemá formát záznamu obnovy. Jeho čtení nemůže spustit změnu
režimů. Zkouška nepoužívá dokument `registrationNativeRecovery/pilotV1`.

Uživatel v Cloud Shellu na iPhonu potvrdil `PROBE_OK`. Stažení generace
`1797974079919805` prošlo a SHA-256 se shodoval s hodnotou z počítače.
Po opětovné kontrole obsahu a metadat se smazala jen tato generace
s podmínkou nezměněné verze metadat. Úložiště vrátilo HTTP 204.
Obě následná čtení, podle generace i podle jména, vrátila HTTP 404.

Zkouška prokázala přístup stejného vlastníka k soukromému souboru
z obou zařízení. Neověřila spuštění operátoru v Cloud Shellu ani
převzetí skutečného záznamu přes Firestore. Nastavení úložiště, přístupy
a režimy registrací se nezměnily. Žádná skutečná obnova neproběhla.

**Před živým použitím** znovu ověřit na počítači v Cloud Shellu dostupnost
operátoru, závislostí a aktuální zálohy i bez souborů z původního počítače.
Telefon se už pro nouzový postup nepoužívá. Obě služby sdílejí projekt,
takže výpadek projektu ani ztrátu přístupu vlastníka tato varianta nepokrývá.
[Nácvik](#rehearsal-dec31) se vešel do jedné minuty. Stejná mez platí
i pro skutečnou přípravu. Schválit připojení ke službám, náklady
a úklid včetně objektů bez odkazu. Automatické mazání není zapnuté.

<a id="dev-handover-drill"></a>

### Oddělená zkouška předání v DEV

Vlastník schválil trvalé vynucení ochrany před veřejným přístupem na
`shoutout-dev-46c81.firebasestorage.app` a jednu zkoušku přes dvě služby
v běžné kvótě DEV. [Operátor](../../tools/registration_native_drill.mjs)
nemá příkazy ke změnám registrací, obnově ani nasazení.
[Transport](../../tools/registration_native_drill_transport.mjs) ověřuje
přímého vlastníka. Do `registrationNativeRecovery/pilotV1` nesmí zapisovat.
Při obsazeném místě pilotu další kroky zastaví.

1. Spustit `node tools/registration_native_drill.mjs check --project=shoutout-dev-46c81`.
   [Kontrola](../../tools/registration_native_bucket.mjs) čte nastavení,
   přímé IAM, výchozí ACL a vydaná Storage Rules včetně aktivní správy log.
   Nekontroluje ACL jednotlivých starších souborů ani cizí aplikace.
2. Na čistém zdroji použít stejný příkaz s akcí `plan` místo `check`.
   Od této chvíle ke každé akci přidat `--source-commit=<SHA> --ci-run=<běh>`.
   [Kontrola zdroje](../../tools/registration_native_release.mjs) vyžaduje
   úspěch úplného CI na daném SHA. Do místní evidence mimo Git v
   `docs/local/registration-guard-window/native-drill-v1.json` se uloží
   nový identifikátor, otisk vlastníka, zdroj a výchozí stav. Další akce
   vyžadují i `--plan=<otisk>`. Zápisové akce navíc vyžadují `--apply`.
3. Použít `enforce` se zápisem. Jedinou změnou úložiště je
   `publicAccessPrevention=enforced` s [podmínkou verze metadat](https://docs.cloud.google.com/storage/docs/json_api/v1/buckets/patch).
   Znovu ověřit konfiguraci i oprávnění. Při ztrátě potvrzení použít
   `confirm` pouze ke čtení v cloudu. Další PATCH se neodesílá.
   [Účinek ochrany](https://docs.cloud.google.com/storage/docs/public-access-prevention)
   může naběhnout až za deset minut. Týká se i starších veřejných oprávnění.
   Neodvolává podepsaná URL. Návrat na původní `inherited` by vyžadoval
   nové posouzení, zkouška ochranu ponechá.
4. Po deseti minutách použít jednou `prepare` se zápisem. Vzniknou dvě
   soukromé verze `dev-handover-drill-v1` v `registrationNativeDrill/v1/`
   a jeden dokument `registrationNativeDrill/handoverV1`, postupně pro
   první a druhou verzi. Dokument obsahuje ID, pořadí, otisk a generaci.
   Přerušení neumožňuje nové vytvoření. V obou souborech chybí údaje
   potřebné ke spuštění jakéhokoli návratu.
5. Na počítači otevřít [Cloud Shell pro DEV](https://shell.cloud.google.com/?project=shoutout-dev-46c81)
   pod stejným vlastníkem. Před kontrolou ověřit přihlášení příkazem
   `gcloud projects describe shoutout-dev-46c81 --format='value(projectNumber)'`.
   Pokračovat pouze při výsledku `696035472864`. Vložit vygenerovanou
   [čtecí kontrolu](../../tools/registration_native_drill_phone.mjs).
   Příkaz lze znovu získat akcí `phone`, která si ponechala původní název.
   Kontrola ověří účet, obě konkrétní
   generace a před čtením i po něm stejný druhý doklad včetně času změny.
   Stará verze jako aktuální neprojde. Obsah stažených souborů se nespouští.
   Předat jen `HANDOVER_OK` nebo `HANDOVER_CHECK`.
6. Po výsledku nebo přerušení použít `cleanup` se zápisem. Ověřit obsah
   před smazáním, podmínit smazání přesným časem změny dokumentu,
   generací a verzí metadat souboru. Vyžadovat potvrzenou nepřítomnost
   i podle jména. Při možném opožděném zápisu zopakovat jen úklid,
   nepotvrzený stav ponechat otevřený. Po doloženém pádu původního procesu
   je u `plan`, `confirm` a `cleanup` dostupné `--recover` pro místní zámek.

Při čtecí kontrole 22. prosince v DEV prošel výchozí stav `inherited`
s verzí metadat 3, oba dokumenty chyběly. Na náhodné neobsazené cestě
odpovídal skutečný formát obou chyb 404 kontrole úklidu. Místní testy
ověřily [ochranu](../../tools/registration_native_bucket.test.mjs),
[data](../../tools/registration_native_drill_data.test.mjs),
[přenos](../../tools/registration_native_drill_transport.test.mjs) a
[celý průchod s přerušením](../../tools/registration_native_drill.test.mjs).

**Výsledek DEV.** Pro [dde2104](https://github.com/MikeyBeatz/ShoutOut/commit/dde210488169585425cc66d9ade02da31d62278f) prošlo
[úplné CI 51177116926](https://github.com/MikeyBeatz/ShoutOut/actions/runs/51177116926) po opakování na stejném zdroji.
První pokus skončil při přípravě testu SDK. Operátor ověřil 29 povinných
kontrol. Dne 22. 12. 2026 ve 22:22 UTC se na úložišti DEV změnila ochrana
z `inherited` na `enforced` a verze metadat ze 3 na 4. Otisk ostatních
kontrolovaných nastavení, přístupů a Storage Rules zůstal shodný.
Po deseti minutách vznikly dvě soukromé verze a doklad ve Firestore
postoupil z první na druhou. Oba anonymní pokusy o čtení vrátily HTTP 401.

Při zkoušce na telefonu neměl `gcloud` v dané relaci aktivní účet.
Uživatel zvolil pro další práci Cloud Shell v prohlížeči počítače.
V tomto prostředí potvrdil `HANDOVER_OK`. Účet souhlasil, obě verze prošly
kontrolou obsahu a doklad před čtením i po něm odpovídal druhé verzi.

Úklid odstranil obě ověřené generace a zkušební dokument. Operátor
potvrdil stav `clean` a nulový počet zbývajících souborů zkoušky.
Obě místa ve Firestore byla volná. Ochrana zůstala `enforced` s verzí
metadat 4. Nastavení registrace se nezměnilo. Živý audit ani obnova
neproběhly. Převzetí skutečné zálohy při výpadku původního počítače
zůstává neověřené.

<a id="portable-recovery"></a>

### Přenosný nástroj pro Cloud Shell na PC · 23. 12. 2026

**Příprava 31. prosince 2026.** Z čistého zdroje `b5124681a0b4bf2636c69dd708301fdb7bb4e204`
po ověření všech 29 požadovaných kontrol [úplného CI](https://github.com/MikeyBeatz/ShoutOut/actions/runs/51196699895)
vznikl shodný archiv 35 modulů (78 143 bajtů). Při čtecí kontrole
DEV odpovídal vlastník, stávající ochrana registrací i výchozí režimy
`OFF/OFF/OFF` pro e-mailovou reCAPTCHA, App Check pro Auth a App Check
pro Firestore. Nebyl otevřený záznam obnovy ani nácviku. Předchozí
`HANDOVER_OK` dokládá čtení dvou verzí. Zkušební záznam vytvořit až
po ověření druhé relace v Cloud Shellu a výhradní správy.

<a id="shell-quota-dec31"></a>

**Zastavení před zápisem 31. prosince.** V Cloud Shellu na PC souhlasil
otisk archivu, číslo projektu i vlastník. Čtení výchozích režimů skončilo
hlášením `native-mode-unproven`. Místní simulace ukázala, že tento kód
nerozliší HTTP 403 od neúplné odpovědi. Porovnání přímo v Cloud Shellu
ověřilo samostatně e-mailovou ochranu a App Check pro Auth i Firestore.
U všech tří GET Google vrátil HTTP 403 s důvodem `SERVICE_DISABLED`
a jiným projektem pro kvótu. Po přidání `x-goog-user-project` s hodnotou
`shoutout-dev-46c81` ke stejným čtením prošla kontrola všech tří režimů OFF.
Zkušební záznam ani jeho verze nevznikly. Konfigurace služeb zůstala stejná.

**Místní oprava.** [Klient požadavků z Cloud Shellu](../../tools/registration_protection_cloud.mjs)
po kontrole cílové adresy výslovně určuje
[projekt pro kvótu podle dokumentace Googlu](https://docs.cloud.google.com/docs/quotas/set-quota-project).
Pro čtení nastavení, inventury, vlastníka a verze webu používá vždy
`shoutout-dev-46c81`. Po odmítnutí požadavek neopakuje. Práce s tokenem,
doklady, místní Firebase CLI a zápisy nastavení zůstaly beze změny.
Nácvik nemá oprávnění odeslat změnu režimů. Před živým auditem samostatně
ověřit podmínky skutečné obnovy včetně projektu pro kvótu při zápisu.

**Ověření.** Na původním klientu se v simulaci všechna tři čtení zastavila
na chybě 403. S opravou prošlo 180 cílených testů a doplňkový test změny
inventury těsně před první verzí. Patří sem čtení s projektem DEV, odmítnutí
bez opakování, neshoda verzí webu, obsazený doklad, přerušení, převzetí
a úklid.

**Ověřený balíček 31. prosince.** Pro commit
`1e7b83812b636555d21db405f4d90ba71520edb5` prošlo při druhém pokusu
[úplné CI](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52967641063)
včetně všech 29 požadovaných kontrol. První pokus po 1 526 úspěšných testech
nástrojů skončil v přípravě testu registračního SDK s chybou
`local-child-operation-failed`. Příčinu nelze z výstupu určit. Místní běh
s ověřenou kopií SDK prošel ve 30 scénářích bez vnějších požadavků.
Kontrola Git objektů potvrdila 35 modulů v archivu o velikosti 78 997 bajtů
s SHA-256 `3b7d2c181433fe531a5b4e6438ecb7bd10e2c8ee6c0e1dea3c53f546e2744c79`.

<a id="rehearsal-dec31"></a>

**Nácvik v DEV 31. prosince.** Vlastník potvrdil výhradní správu.
Cloud Shell na PC vrátil `SHELL_READY`. Obě relace tedy ověřily shodný
výchozí stav. Původní proces vytvořil sedm verzí za 53 801 ms z povolených
60 000 ms (`ready=true`). Rezerva činila 6 199 ms. Poté proces skončil
a uvolnil zámek. Tento čas nezahrnuje odezvu skutečných změn ochrany.

Cloud Shell ověřil sedmou verzi a potvrdil `RESTORE_OK sequence=12`.
Nezávislé čtení z původního PC ověřilo uzavřený doklad stejného běhu,
vlastníka, shodnou inventuru, všechny tři obnovené položky a skutečné
režimy `OFF/OFF/OFF`. Zápisy do nastavení proběhly pouze v simulaci.

Úklid skončil výsledkem `CLEAN_OK files=12`. Původní PC nezávisle
ověřilo nepřítomnost zkušebního dokladu, nulový počet souborů v cestě
tohoto běhu, shodu otisku s výchozí kontrolou a nezměněnou verzi webu.
Původní sedmá verze zůstala v místní evidenci mimo Git bez aktivního zámku.
Nácvik je uzavřený. Skutečné přepnutí režimů, jejich odezva a návrat
při výpadku počítače tím ověřené nejsou.

**Příprava před testem.** Ze stejného čistého commitu, který prošel úplným
CI, spustit v kořeni projektu [sestavení balíčku](../../tools/registration_native_pack.mjs).
Dosadit celé SHA zdroje a číslo běhu. Program ověří zdroj, kontroly CI
a shodu všech 35 modulů s Gitem. Výstup v `build/` neobsahuje konfiguraci
uživatele, doklady, instalované závislosti ani přihlašovací údaje.

```text
node tools/registration_native_pack.mjs --project=shoutout-dev-46c81 --source-commit=<SHA> --ci-run=<běh>
```

1. Ještě před založením dat přenést pouze výsledný archiv pod původním
   názvem do domovské složky [Cloud Shellu](https://shell.cloud.google.com/?project=shoutout-dev-46c81)
   na PC. Odděleně uchovat otisk SHA-256 a příkaz `shellCommand` ze sestavení.
   Příkaz prověří soukromou kopii před rozbalením a vypíše nápovědu.
   Ověřit Node 22 nebo novější, [autorizaci Cloud Shellu](https://docs.cloud.google.com/shell/docs/auth)
   a přihlášení stejného vlastníka v `gcloud`. Obnova nepotřebuje přístup
   k původnímu počítači, GitHubu, Firebase CLI ani instalaci npm.
2. Na původním PC a v nově rozbaleném balíčku v Cloud Shellu spustit
   [čtecí kontrolu](../../tools/registration_native_recovery_cli.mjs).
   V Cloud Shellu přidat `--cloud-shell`.

```text
node tools/registration_native_recovery_cli.mjs preflight --project=shoutout-dev-46c81 --rehearsal
```

   Musí být volný živý i zkušební doklad, ověřený vlastník, chráněné
   úložiště, verze webu, tři režimy OFF a úplná inventura potřebná
   při obnově. Porovnat `proof` z obou relací. Otisk vychází ze stejné
   inventury jako obnova a vylučuje čas odečtu. Shoda sama nedokládá
   přítomnost druhé relace ani oprávnění k zápisu. Při chybě či rozdílu
   zastavit před vytvořením dat. Starý balíček pro nácvik nepoužívat.
3. Teprve při potvrzené druhé relaci a výhradní správě spustit **jednou**
   [nácvik](../../tools/registration_native_rehearsal.mjs) z původního počítače
   s přihlášeným vlastníkem ve Firebase CLI, shodným otiskem a stejným
   zdrojem a CI. Před zápisem nástroj znovu porovná stav a ověří také
   definice metrik.

```text
node tools/registration_native_rehearsal.mjs --project=shoutout-dev-46c81 --source-commit=<SHA> --ci-run=<běh> --preflight=<proof> --exclusive --apply
```

Nácvik čte konfiguraci a simuluje tři změny jen v paměti. Zapisuje oddělený
doklad `registrationNativeDrill/recoveryV1` ve Firestore a soukromé verze pod
`registrationNativeDrill/recoveryV1/<runId>/` ve Storage. Původní místní
doklad `native-rehearsal.json` zůstává u provozních záznamů mimo Git.
Uchovat `runId`, `checksum` a `elapsedMs`. Vyžadovat `ready=true`, pořadí 7
a přípravu kratší než 60 000 ms. Měří se od zahájení zápisu do dokončení
kontrol před sledováním. Odezva skutečných změn nastavení v tom není.
Při výpadku, překročení limitu ani při chybě nespouštět nový běh.

**Převzetí.** V rozbalené složce v Cloud Shellu použít
[příkazy obnovy](../../tools/registration_native_recovery_cli.mjs).
Při nácviku ponechat u všech příkazů `--rehearsal`. Zápis povolit až
po potvrzení zastavení původního procesu a výhradní správy.

```text
node tools/registration_native_recovery_cli.mjs inspect --project=shoutout-dev-46c81 --cloud-shell --rehearsal
node tools/registration_native_recovery_cli.mjs restore --project=shoutout-dev-46c81 --cloud-shell --rehearsal --exclusive --original-stopped --apply --run-id=<ID> --checksum=<aktuální otisk>
node tools/registration_native_recovery_cli.mjs cleanup --project=shoutout-dev-46c81 --cloud-shell --rehearsal --exclusive --original-stopped --apply --run-id=<ID> --checksum=<otisk po uzavření>
```

- `inspect` pouze čte. Porovnat běh, pořadí a otisk s posledním potvrzením.
  Při nesouladu zjistit původ rozdílu. Nepřebírat libovolnou starší verzi.
- `restore` po přerušení vyžaduje čerstvý otisk. U nácviku nesmí nastavení
  zapisovat. Ověřit `closed=true` a `protectedStateMatched=true`, uchovat
  **nový** otisk a opakovat `inspect` před úklidem.
- [Úklid](../../tools/registration_native_cleanup.mjs) kontroluje vlastníka,
  všechny tři režimy OFF, seznam verzí, identitu záznamů a podmínky mazání.
  Při přerušení opakovat jen `cleanup` se stejným ID a otiskem uzavřeného
  záznamu. Výsledek vyžaduje `clean=true`. Pád po prvním nahrání před
  prvním dokladem může zanechat objekt bez odkazu. Bez dokladu jej nástroj
  nesmaže. Vyžaduje samostatné doložení původu a cílený úklid.

**Skutečná obnova.** Pouze pro samostatně schválený pilot v DEV s privátní
zálohou. Stejné příkazy bez `--rehearsal` pracují výhradně s dokladem
`registrationNativeRecovery/pilotV1`. Návrat smí vracet jen doložené změny
do OFF. Při nejasném výsledku aktivace může původní požadavek ještě dorazit.
Samotné čtení OFF pak nestačí k uzavření. Nácvik tuto výjimku nemá, protože
jeho změna nikdy neopustí paměť. Obě varianty vyžadují dostupnost projektu
a přístup vlastníka. Balíček a otisk musí být dostupné mimo původní PC
už před případným zahájením auditu.

V Node 22.23.4 prošlo 226 cílených testů. Pokryly [připojení a účet](../../tools/registration_native_session.test.mjs),
[přenos a ztracené odpovědi](../../tools/registration_native_transport.test.mjs),
[balení a poškození souboru](../../tools/registration_native_pack.test.mjs),
[přerušený úklid](../../tools/registration_native_cleanup.test.mjs) i
[převzetí v nové relaci](../../tools/registration_protection_dev.test.mjs)
po přerušení u všech tří režimů. Služby byly simulované.

<a id="live-audit-preparation"></a>

### Místní příprava živého auditu 31. 12. 2026

**Stav.** Pouze místní příprava. V Node 22.23.4 prošlo 233 cílených testů.
Následující postup, výdaje i změny v DEV čekají na samostatný souhlas.
Dosavadní [nácvik](#rehearsal-dec31) měl rezervu 6 199 ms a skutečné
nastavení neměnil. Zrychlení v DEV ani úspěšný zápis OFF zatím nemáme změřené.

**Ověřené sestavení.** [Zdroj `73a91a32674bf688abee1440f0ebebcddcdc08da`](https://github.com/MikeyBeatz/ShoutOut/commit/73a91a32674bf688abee1440f0ebebcddcdc08da)
prošel [úplným CI 52978403857](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52978403857)
ve druhém pokusu bez změny zdroje, workflow či limitů. První pokus překročil
šest minut u testů pravidel Firestore po 525 dokončených testech.
Ověřovač vydání potvrdil 29 požadovaných kontrol pro kandidáta a zvlášť
i pro [návratový zdroj](WEB_ENVIRONMENTS.md#staff-city-search-dev).
Tyto otisky platily před změnou podpory. Pro další práci použít
[aktuální dvojici webů](#action-baseline-jan1), pokud jí stále odpovídá živý DEV.

| Místní výstup | Důkaz |
|---|---|
| Web kandidáta | 69/69 souborů, SHA-256 souboru manifestu `c9cd95cd54de67ea4736631cde51cd8d708c0ce3f643d6cb52778636fd6f8008` |
| Otisk normalizovaného manifestu pro `--artifact-digest` | `bc44e42a30b0c5b6d2236cd5929a522148ac819dad7f8d54c4278bcc9c1ab623` |
| Archiv obnovy | 35 modulů, 79 447 bajtů, SHA-256 `45441d54f2a87e343a9afa8935b95ff95e1029b176a0564a1c263a8f6db45d65` |

Oba weby prošly kontrolou `check` ze svých čistých pracovních složek.
U obou se ověřily i čtyři vstupní soubory přes místní odpovědi.
Kontrola staršího webu z jiné revize správně skončila
`registration-release-source-mismatch`. Rozbalený archiv odpovídal seznamu
modulů a spustil nápovědu bez spojení se službami. Do Cloud Shellu se nepřenášel.

- [Cloud Shell](../../tools/registration_protection_cloud.mjs) u tří
  připravených požadavků na návrat do OFF nastavuje
  [projekt pro kvótu](https://docs.cloud.google.com/docs/quotas/set-quota-project)
  na `shoutout-dev-46c81`. Simulace ověřila přesné masky pro
  [e-mail](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v2/projects/updateConfig)
  a [obě služby App Check](https://firebase.google.com/docs/reference/appcheck/rest/v1/projects.services/patch).
  Odmítnutí 403 nevyvolá opakování. Platí kontrola vlastníka, záměru,
  verze a oprávnění těsně před odesláním. Výběr projektu v gcloud sám nestačí.
- [Inventura](../../tools/registration_protection_cloud.mjs) souběžně načte
  tři nezávislé stavy API. Zápisy, kontroly verzí a potvrzení zůstaly
  postupné. Při 59 999 ms lze přejít do sledování. V testu při 60 000
  i 60 001 ms následovalo zastavení a návrat do OFF. Kontroly pokryly
  také STOP před zápisem, výpadek po aktivaci, převzetí z nové relace
  a přerušení úklidu. Nedošlo k novému ručnímu nácviku.
- Místní kopie [tehdejšího návratového webu](WEB_ENVIRONMENTS.md#staff-city-search-dev)
  odpovídala manifestu verze `3ca3eb9d05908dbd` ze zdroje `0c7116b`
  včetně všech 69 souborů. Profil kandidáta zachovává Systémový dohled.
  V konfiguraci se mění jen `registrationRecaptchaPreload` na `true`.
  [Kontrola vydání](../../tools/registration_native_release.mjs) odmítá starý
  profil bez dohledu i s přepočteným otiskem.

<a id="support-baseline"></a>

#### Nový výchozí stav po změně podpory 31. 12. 2026

Po [vydání podpory v DEV](FIREBASE_STORAGE_SETUP.md#bug-report-dev-result)
už verze `3ca3eb9d05908dbd` neodpovídá vydaným pravidlům. Z čistého
zdroje `0324871227846ffaae7ddfa2e114bd2a5a25e89a` po [úplném CI](https://github.com/MikeyBeatz/ShoutOut/actions/runs/53041584901)
ověřeno 69 souborů každého webu. Konfigurace se liší jen přednačtením
reCAPTCHA. Systémový dohled zůstává zapnutý v obou verzích.

| Výstup | SHA-256 |
|---|---|
| Návratový web, manifest verze `313fcf99b52c958c` | `dcae55e9d15c2c0860491bc506d08ee7e6e389d98284e448877da277d2e8905a` |
| Místní kandidát auditu, soubor manifestu | `da2290a5532de12deb60e662bf8c4a0bbe58ed61bfdcc72717027e23ab751284` |
| Kandidát, normalizovaný manifest pro `--artifact-digest` | `dd97519377a04ecef9795d91e14a31ee9bea241d1ba1e488904e5c6ca602b695` |
| Archiv obnovy, 35 modulů a 79 446 bajtů | `1f419c7a2c0c82924af97b6175b046963f20fa7a2b9d7905fc93356e8ab672dc` |

Ověřovač balíčku potvrdil soubory vůči Gitu a rozbalená kopie spustila
nápovědu. [Čtecí kontrola](../../tools/registration_native_bucket.mjs)
potvrdila shodu vydaných pravidel i vynucenou ochranu před veřejným
přístupem. Archiv se nepřenášel do Cloud Shellu. Kandidát se nenasazoval
a audit se nespustil. Před pilotem obnovit kontrolu vydání a obou relací.

<a id="action-baseline-jan1"></a>

#### Výchozí stav po změně stránky e-mailových odkazů 1. 1. 2027

Po [vydání webu DEV](WEB_ENVIRONMENTS.md#auth-action-dev-jan1) nahrazuje
tato sada [otisky z 31. prosince](#support-baseline). Z čistého zdroje
`2f30863d94eaeb6f8dbdd35fff47116d7e580213` jsme porovnali 69 souborů
v každém sestavení. Jediným rozdílem konfigurace je přednačtení reCAPTCHA.
Systémový dohled je v obou zapnutý. Po [úplném CI](https://github.com/MikeyBeatz/ShoutOut/actions/runs/53063280679)
ověřovač potvrdil 29 povinných kontrol, otisk kandidáta a obsah archivu
obnovy vůči Gitu. Nápověda rozbalené kopie funguje.

| Výstup | SHA-256 |
|---|---|
| Návratový web, manifest verze `80093de8f284caac` | `2696d443c2484722ff9b3ad4e0365e47ec7efe3398b5c1472acad12b36f88ba4` |
| Místní kandidát auditu, soubor manifestu | `ef71ffd104f5a0fca6b2c05582f28cb0e2b1082ea618f78e2c65d402f26eb823` |
| Kandidát, normalizovaný manifest pro `--artifact-digest` | `8ce78ad577858a6720e24b388ccc8aa47540cbe7e154a19ff599ada1ebc5afe5` |
| Archiv obnovy, 35 modulů a 79 451 bajtů | `bde736bbc54b305c8305d9d4855ebecf7602983788b29506c86dce40e12d108a` |

V čisté kopii kandidáta na PC prošel `web_environment.mjs check dev`
s normalizovaným otiskem z tabulky. [Místní závislosti](SETUP_AND_OPERATIONS.md)
je potřeba připravit také v této kopii. Před instalací chyběly oba moduly
pro přístup z PC. Po instalaci z místní mezipaměti podle uzamčených verzí
Node 22.23.4 načetl `firebase-tools` 15.31.0 z `tools` a `google-auth-library`
11.3.1 z `functions`. [Obsluha terminálu](../../tools/registration_native_pilot.mjs)
při místní zkoušce přijala jeden krok a zastavení. Zkouška nepoužila
přihlášení ani neměřila odezvu služeb.

Na tuto přípravu navázal [jeden pokus v DEV](#pilot-stop-jan1).

<a id="pilot-stop-jan1"></a>

#### DEV 1. 1. 2027 · zastavení před registrací

Všechny časy jsou v UTC. PC i Cloud Shell potvrdily shodné otisky před
vydáním i po něm. Na `shoutout-dev-46c81` byl od 14:37:19 do 14:41:32
web `6363fe4a75e127c4` s přednačtením. [Návratový web](WEB_ENVIRONMENTS.md#auth-action-dev-jan1)
měl verzi `4925804cb78161d8` ze stejného zdroje a původního manifestu.
U obou vydání souhlasila konfigurace, živý kanál, 68 souborů na `web.app`,
pět na `firebaseapp.com` a cesta `/auth/action` na obou adresách.

- Okno začalo v 14:39:35.845. Po přepnutí e-mailové reCAPTCHA do
  `AUDIT` se příprava v 14:39:55.063 zastavila s `observation-failed`.
  Obě služby App Check zůstaly OFF. Operátor vrátil e-mailovou ochranu
  do OFF a v 14:40:12.591 uzavřel doklad. Samostatná kontrola potvrdila
  třikrát OFF a původní registrační funkci.
- [Správní protokol Identity Platform](https://docs.cloud.google.com/identity-platform/docs/audit-logging)
  dokládá jen dvě změny s maskou `recaptchaConfig.emailPasswordEnforcementState`.
  Po návratu se odpověď proti poslední změně z 20. 12. lišila pouze v
  `passwordPolicyConfig.lastUpdateTime` a `blockingFunctions.triggers.beforeCreate.updateTime`.
  [Kontrola](../../tools/registration_protection_state.mjs) už vylučuje čas
  heslové politiky. [Čas spouštěče](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v2/Config#Trigger)
  se při obou zápisech změnil i při zachování adresy funkce. Pouhé dosazení
  původního doloženého času do kopie v paměti přesně obnovilo výchozí
  otisk inventury. Žádné datum jsme do služby nezapisovali.
- Nula kroků uživatele. Ověřena nepřítomnost testovacího účtu v Auth.
  Pro okno 19,218 s hlásí `native-report` chybějící vzorky. Registraci,
  ověření e-mailu, reset, přihlášení a App Check ověřil až [nový průchod](#pilot-result-jan1).
- PC a vzdálený doklad se shodují na uzavřené verzi 8. Při
  `protectedStateMatched=false` [úklid](../../tools/registration_native_cleanup.mjs)
  mazání zakazuje. Do [samostatného úklidu](#cleanup-result-jan1) zůstalo
  osm soukromých objektů o celkové velikosti 5 440 bajtů a jejich řídicí
  dokument ve Firestore. Nespouštět další aktivaci nad touto relací.

<a id="pilot-reconciliation-jan1"></a>

#### Porovnání konfigurace a úklid zastaveného pokusu

Uživatel schválil opravu, jednorázový úklid a následný nový průchod za
stejných podmínek a ve stejném celkovém rozpočtu. [Inventura](../../tools/registration_protection_cloud.mjs)
nových oken vynechá v otisku platný čas aktualizace `beforeCreate`.
Dál kontroluje adresu, ostatní parametry spouštěče i zbytek konfigurace.
Čas v odpovědi služby se nemění. Běžný úklid stále vyžaduje shodu otisků.

Pouze pro [tento pokus](#pilot-stop-jan1) použít na původním PC z čistého
zdroje po úplném CI [samostatný příkaz](../../tools/registration_native_retire.mjs).
Identifikátor i otisk vzít z místního uzavřeného dokladu.

```text
node tools/registration_native_retire.mjs check --project=shoutout-dev-46c81 --source-commit=<SHA> --ci-run=<CI> --run-id=<id> --checksum=<otisk>
```

1. Náhled pouze čte cloud. Před prvním úklidem musí doložit všech osm verzí.
   [Kontrola](../../tools/registration_native_reconciliation.mjs) váže celý původní
   doklad, vlastníka, návratový web, tři režimy OFF a přesné generace a otisky.
   Po návratu vyžaduje čas `2027-01-01T14:40:03.864Z`. Jen při rekonstrukci
   původního otisku v paměti dosadí `2026-12-20T11:41:23.158Z`.
2. Po ověření výhradní správy a ukončení původního procesu nahradit `check`
   volbou `retire` a připojit `--exclusive --original-stopped --apply`.
   Před každou změnou zopakovat živou kontrolu. Mazání je nevratné.
   Při přerušení nejprve zopakovat náhled. Pokračovat lze pouze nad
   doloženým zbytkem téhož úklidu. Při neshodě zastavit bez ručních zásahů.
3. Po ověření úklidu se pod zámky zachová původní neúspěšný doklad
   v soukromém `native-window-<id>.json` bez přepsání existujícího souboru.
   Ověřit shodu archivu, nepřítomnost vzdálených verzí a řídicího dokumentu
   a připravenost volné relace přes `preflight`. Další průchod začíná od nuly
   s novým identifikátorem a ověřením obou relací.

Místně prošlo 325 cílených testů včetně změn konfigurace, ztracené odpovědi,
přerušení po jednotlivých zápisech a kolizí při archivaci.
Podle [MVP-21](../plans/MVP_21_LEGAL_REVIEW.md#development-checklist) zůstávají
účel, přístupy a lhůty stejné. Do zdroje patří jen kontrolní otisky a technické
údaje o konfiguraci. Přihlašovací údaje ani obsah soukromého dokladu se neukládají do Gitu.

<a id="cleanup-result-jan1"></a>

#### Dokončený úklid prvního pokusu 1. 1. 2027

Zdroj `c77d57b` prošel [úplným CI 53157282216](https://github.com/MikeyBeatz/ShoutOut/actions/runs/53157282216).
Nástroj potvrdil 29 povinných kontrol. Náhled našel všech osm očekávaných
verzí. Po potvrzení výhradní správy příkaz `retire` odstranil osm objektů
a jejich řídicí dokument. Následný výpis včetně generací byl prázdný,
čtení dokumentu vrátilo 404 a místní archiv měl shodný otisk všech bajtů
jako původní soubor. Původní neúspěšný výsledek zůstal zachovaný.
V 15:53 UTC byla obě místa pro doklady volná a všechny tři režimy OFF.
Testovací adresa zůstala nepoužitá. Úklid nezměnil služby ani Hosting.

<a id="pilot-result-jan1"></a>

#### Živé ověření DEV 1. 1. 2027

Po [úklidu prvního pokusu](#cleanup-result-jan1) proběhl právě jeden nový
průchod v `shoutout-dev-46c81`. Časy jsou v UTC. PC a Cloud Shell ověřily
shodný stav před vydáním i po něm. Archiv obnovy měl 36 souborů z téhož
čistého [zdroje](https://github.com/MikeyBeatz/ShoutOut/commit/c77d57b83d0007723b076cf75cf0050cc01305ec)
jako [dočasný web](WEB_ENVIRONMENTS.md#registration-audit-web).
Převzetí v nouzi nebylo potřeba. Při prvním kopírování v Cloud Shellu nebyl
archiv v domovské složce. Druhý příkaz ověřil soubor podle SHA-256 před
rozbalením, bez změny nastavení projektu.

| Výstup nového průchodu | SHA-256 |
|---|---|
| Archiv obnovy pro Cloud Shell | `40ce28a7db5c20119477b66376015d69287e5ef5a54d8612464cfb771e62ad7a` |
| Soubor manifestu auditního webu | `1a70def193a99d3ebd746bdb55f62be5e3632245370efde80c543bdbb57e11fe` |

- Okno začalo v 16:00:29.123. V 16:01:16.005 po 46,882 s byly potvrzeny
  režimy AUDIT pro e-mail a UNENFORCED pro App Check u Auth i Firestore.
  Stávající registrační ochrana zůstala zapnutá. Proběhlo osm kroků z dvaceti.
- Uživatel v anonymním Chromu ověřil vytvoření jednoho osobního účtu,
  ověření e-mailu, vlastní profil a odhlášení. Poté vyžádal obnovu hesla,
  heslo změnil a přihlásil se novým heslem. Server potvrdil ověřený profil
  a změnu posledního přihlášení z 16:02:48.854 na 16:08:15.757 u téhož účtu.
- Měření skončilo v 16:09:42.047 přes `operator-stop`. Návrat v pořadí
  Firestore, Auth, e-mail skončil v 16:10:25.709. Uzavřený doklad verze 25
  má `protectedStateMatched=true` a `outputLost=false`. Samostatné čtení
  ověřilo shodu obou dokladů a v 16:10:43.513 všechny tři režimy OFF.
- Po návratu původního webu v 16:11:02.860 běžný úklid odstranil 25 verzí
  a řídicí dokument. Následná kontrola nenašla ani jednu vzdálenou generaci
  a čtení dokumentu vrátilo 404. Na PC zůstal uzavřený doklad.
- Uživatel smazal jen vlastní zkušební účet a vrátil se na přihlášení.
  Auth potvrdil jeho nepřítomnost. Žádost uchovává čas potvrzení 16:13:16.359.
  Úloha svázaná se stejnou žádostí podle času vytvoření dosáhla v 16:22:08.931
  fáze `content-archived` bez dalšího naplánovaného kroku. Retenční záznamy
  zůstávají pod původními lhůtami.

Oba odečty `native-report` ohraničené začátkem a koncem měření se shodují.
Žádný vzorek nepřekročil hranici okna. U všech tří webových toků hesla
byl jeden platný token a jeden úspěšný verdikt. Jiných ani nezařazených
výsledků nebylo. Týká se to `signUpPassword`, `getOobCode` a
`signInWithPassword`. Skutečnou změnu hesla dokládá také klientský průchod.

| App Check pro cílovou aplikaci | Platné a povolené | Ostatní |
|---|---:|---:|
| Auth | 8 | 0 |
| Firestore podle služby | 116 | 0 |
| Firestore podle prostředku | 113 | 0 |
| Firestore podle verdiktu | 110 | 0 |

Tři řady Firestore se mohou překrývat. Nesčítat je. Všechny tři vzorky
hodnocení rizika spadly do posledního intervalu histogramu. Agregáty nelze
přiřadit jednotlivým požadavkům. Jeden úspěšný účet neověřuje chybné nebo
chybějící tokeny ani vhodnost prahů pro širší provoz.

Měsíční metrika projektu `assessment_count` k 16:15 UTC uváděla šest
vyhodnocení. Tento počet neudává spotřebu celé organizace ani cenu pilotu.
[Rozpočet](#live-audit-preparation) se nezvyšoval. Skutečné náklady ověřit
s odstupem ve fakturaci. Podle [MVP-21](../plans/MVP_21_LEGAL_REVIEW.md#development-checklist)
byl tester před registrací informován o vyhodnocování signálů u Googlu.
Žádné změny pravidel, rolí, účelu zpracování, retenčních lhůt ani produkce.
Po [ověření doručení upozornění](#notification-delivery-jan1) zbývá posoudit
reprezentativnost vzorku a samostatně rozhodnout o vynucení.

#### Provozní postup po schválení

1. Z čistého zdroje s úplným CI ověřit [balíček obnovy](#portable-recovery)
   a [auditní web](WEB_ENVIRONMENTS.md#registration-audit-web). Přenést
   balíček do Cloud Shellu na počítači, ověřit otisk a připravenost vlastníka.
   Před změnou ověřit náklady, výhradní správu, přístup k návratovému vydání,
   jeho otisk a shodu živého webu. Při změně výchozí verze zastavit a znovu
   posoudit návrat. Nasadit jen schválený DEV Hosting a ověřit nový web
   [kontrolou vydání a kanálu](#audit-release-inputs).
2. Na obou místech po nasazení kandidáta spustit čtecí příkaz níže.
   Jen v Cloud Shellu přidat `--cloud-shell`. Použít stejný zdroj,
   projekt a vlastníka. Zkontrolovat, že jsou oba doklady volné,
   režimy OFF a oba otisky `proof` shodné. Žádné účty před `ready`.

   ```text
   node tools/registration_native_recovery_cli.mjs preflight --project=shoutout-dev-46c81 --pilot
   ```

3. Pouze na PC použít jednou [start](../../tools/registration_native_pilot.mjs)
   se všemi [potvrzeními](#audit-release-inputs), `--private-recovery`
   a `--preflight=<shodný otisk>`. Vynechat `--backup-root`. Otisk je
   vázaný na účel, projekt, vlastníka, režim přístupu k úložišti, verzi
   webu a chráněnou inventuru. Sám nedokládá čas ani původ. Správce ověřuje
   obě relace před potvrzením `--handover-verified`. Start znovu ověří
   shodu a před první verzí porovná inventuru. Otisk nácviku neprojde.
4. Dodržet [jeden průchod](#native-pilot-proposal) a [obsluhu](#audit-controls).
   Při výpadku nejdřív potvrdit zastavení původního procesu. Použít
   `inspect`, podle potřeby `restore`, znovu `inspect` a až po ověřeném
   uzavření `cleanup` podle [předání](#portable-recovery). Vynechat
   `--rehearsal`, `--pilot` i vstupní otisk. Rozhoduje aktuální uzavřený
   doklad pro úklid, při obnově poslední potvrzená verze. Nejasný stav
   vyšetřit, nikdy znovu nespouštět aktivaci. Potvrdit všechny tři OFF,
   vrátit původní web, porovnat soubory, ověřit úklid dokladu i objektů
   a dokončit smazání testovacího účtu a vyhodnocení metrik.
   Při zastavení před prvním zápisem vrátit také již nasazený web.

#### Návrh nákladů na jeden průchod

Navržený rámec je **10 USD před daní** pro přírůstek nákladů DEV. Při
dostatku bezplatných kvót a malém provozu očekáváme částku pod 1 USD.
Nejde o zjištěnou cenu ani technický strop. Před spuštěním ověřit aktuální
tarif, souhrnnou měsíční spotřebu, dostupné kvóty, oblast a souběžný provoz.
Pokud se nelze s rezervou vejít, nespouštět. Žádná změna fakturace.

- [reCAPTCHA](https://cloud.google.com/security/products/recaptcha)
  v běžném účtování zahrnuje 10 000 vyhodnocení měsíčně za organizaci.
  Přechod do pásma 10 001 až 100 000 může přidat paušál 8 USD, nad pásmem
  stojí další tisíc vyhodnocení 1 USD. Nelze zaměnit počet kroků, tokenů
  či verdiktů s počtem účtovaných vyhodnocení. U [Identity Platform](https://cloud.google.com/identity-platform/pricing)
  jde o jeden nový e-mailový účet, v první měsíční úrovni do 50 000
  aktivních uživatelů bez poplatku za uživatele.
- [Simulace](../../tools/registration_protection_dev.test.mjs) zahrnula
  dvě vstupní kontroly, celý běh s 45 verzemi, jednu kontrolu výsledku
  a úklid se dvěma stránkami seznamu objektů. Pro doklady naměřila
  265 GET, 46 PATCH a 1 DELETE ve [Firestore](https://cloud.google.com/firestore/pricing)
  a 666 GET, 45 POST a 45 DELETE ve [Storage](https://cloud.google.com/storage/pricing).
  Jde o počty požadavků, nikoli fakturačních jednotek. Nezahrnují ostatní
  operace, přenos webu, přihlášení, mimořádný návrat ani zpožděný report.
  Simulace bez stránkování metrik měla 29 × 7 dotazů.
  [Monitoring](https://cloud.google.com/products/observability/pricing)
  účtuje podle počtu vrácených časových řad. Závěrečný odečet provést
  po doběhu metrik a náklady ověřit s odstupem.

**Kontrola MVP-21.** Podle [kontrolního seznamu](../plans/MVP_21_LEGAL_REVIEW.md#development-checklist)
se při místním vývoji použily simulované účty a odpovědi. Účel, příjemci,
přístup k datům a lhůty se nemění. Do evidence výsledků neukládat adresu,
tokeny, resetovací odkazy ani heslo. Před živou zkouškou znovu ověřit
informování testera a zpracování signálů pro ochranu proti zneužití u Googlu.
Právní posouzení povinného ověřování a zveřejnění zůstává otevřené.

<a id="audit-release-inputs"></a>

### Vydání a vstupy operátoru

- Stejný profil jako u [přípravy webu](WEB_ENVIRONMENTS.md) použít pro
  `build dev --archive --business-identity=active --registration-protection=compatible --nickname=active --technical-logs --registration-preload`.
  Jen čistý release zdroj. U `check` a `deploy` přidat
  `--project=shoutout-dev-46c81 --source-commit=<SHA> --ci-run=<běh>`.
  Náhled vypíše otisk manifestu. Nasazení vyžaduje navíc `--apply`
  a `--artifact-digest=<otisk>`. Tytéž kontroly proběhnou i v predeploy.
  Ověřit dostupnost předchozího webu bez přednačtení a samostatně zaznamenat jeho verzi.
- `node tools/registration_native_pilot.mjs preflight` používá přesné
  argumenty projektu, zdroje, CI a otisku výše a `--hosting-version=<verze>`.
  Ověří vlastníka, vydání, [kanál live](https://firebase.google.com/docs/reference/hosting/rest/v1beta1/sites.channels/get),
  veřejné bajty `index.html`, `app-config.json`, `main.dart.js` a
  `auth-action.html`, tři výchozí OFF a dostupnost popisů metrik.
  Nevytvoří záznam pro změnu nastavení. Skutečné odpovědi služeb čekají na kontrolu.
- `start` zopakuje ověření. K argumentům z `preflight` vyžaduje
  `--apply --exclusive --client-ready --cost-approved --handover-verified`
  a `--rollback-version=<původní verze>`. Pro [Cloud Shell](#live-audit-preparation)
  navíc `--private-recovery --preflight=<proof>`. Původní varianta se dvěma
  disky místo této dvojice vyžaduje `--backup-root=<absolutní cesta>`.
  Tyto volby potvrzují skutečně splněné podmínky. Návratovou verzi kontroluje
  jen podle formátu a odlišnosti. Nasazení i návrat webu se provádějí samostatně.
  Zkouška svazků se opakuje jen u původní varianty se dvěma disky.

<a id="audit-controls"></a>

### Obsluha a nouzový návrat

V interaktivním terminálu průběžně uchovávat mimo hlavní počítač
`runId` a poslední `checksum` z výstupu `receipt` odděleně od zálohy.
Teprve po `ready` zahájit klientský průchod. Před každým krokem zadat
`step` a po ukončení `stop`. Při dosažení limitu už nepokračovat.
Předčasný či neznámý vstup, ztráta vstupu a Ctrl+C vyvolají zastavení.
Kontroly času i zastavení probíhají také mezi stránkami metrik a před
odesláním změny. Už odeslaný požadavek může doběhnout později.

Změna verze Hostingu zastaví sledování. K návratu původního procesu stačí
původní ověřený doklad vydání a opakovaná kontrola vlastníka a režimů.
Při výpadku postupovat podle [předání](#local-emergency-return).
`restore` vyžaduje `--project=shoutout-dev-46c81 --apply --exclusive --original-stopped`,
`--backup-root=<absolutní cesta>`, `--run-id=<ID>` a `--checksum=<poslední otisk>`.
Před převzetím zámku i pod ním ověří vlastníka a shodu dokladu.
Přijme pouze záložní záznam `dev-native-window-v1` a dovolí jen
návrat doložených změn na OFF. Při přerušení vždy vyžaduje aktuální otisk.

Vyhodnotit `reason`, `closed`, `protectedStateMatched` a `outputLost`.
Uzavření režimů samo nepotvrzuje úspěch registrace ani úklidu.
Pro `native-report` použít doložený interval `startedAt` až `observationEnd`
v UTC. Čas dokončení úklidu `closedAt` může ležet za koncem měření.
Chybějící nebo prázdný interval se nesmí vydávat za platný průchod.

### Důkaz místní kontroly

V Node 22.23.4 prošlo 460 ze 460 testů ve 25 souborech registrace a vydání webu.
[Společné testy](../../tools/registration_protection_dev.test.mjs) ověřily odmítnutí
neúplného souhlasu, záměny webu, starého otisku a změny záznamu během návratu.
Prošel STOP před odesláním, přerušení mezi stránkami metrik, ztracené potvrzení
a samostatné dokončení jedné nedostupné služby. [Zkoušky zálohy](../../tools/registration_native_backup.test.mjs)
použily simulaci různých svazků. [Adaptér](../../tools/registration_native_cloud.test.mjs)
i [kontroly vydání](../../tools/web_environment.test.mjs) používaly simulované služby.
[Testy předání](../../tools/registration_native_recovery.test.mjs),
[objektů](../../tools/registration_native_objects.test.mjs) a
[dokladů](../../tools/registration_native_pins.test.mjs) pokryly také souběh
dvou obnov, výpadek mezi zápisy a zastaralou verzi. V emulátorech prošlo
21 z 21 testů [Firestore](../../tools/rules/registration_guard.integration.test.mjs)
a [Storage](../../tools/rules/storage.rules.test.mjs). Šest nových případů
potvrdilo zákaz přístupu z aplikace pro nepřihlášeného klienta, uživatele
i roli owner. Testy pravidel nekontrolují cloudové IAM ani již vydané odkazy.
[Čtení z telefonu](#iphone-dev-access) prošlo samostatně. [Skutečné vydání
a návrat v DEV](#pilot-result-jan1) byly ověřeny 1. 1. 2027 s Cloud Shellem na PC.
