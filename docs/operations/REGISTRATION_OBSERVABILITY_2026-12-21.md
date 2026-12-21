# MVP-15 · Přednačtení a sledování registrací, 21. 12. 2026

[Stav](../PROJECT_STATUS.md) · [Kritéria](../MVP_SERVER_PLAN.md#app-check) ·
[Audit 16. 12.](REGISTRATION_AUDIT_RETRY_2026-12-16.md#dev-result) ·
[Předání 20. 12.](REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-c90-result)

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
proběhl s nativní ochranou vypnutou. Reset uvnitř AUDIT stále není doložený.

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
node tools/web_environment.mjs prepare dev --archive --business-identity=active --registration-protection=compatible --nickname=active --registration-preload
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
