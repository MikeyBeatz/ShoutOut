# Produkční inventura a návrh další přípravy

[Stav](../PROJECT_STATUS.md) · [Priority](../TODO.md) ·
[Místní profil](PRODUCTION_RUNTIME_PROFILE.md) · [Pravidla vydávání](RELEASING.md)

**Následné rozhodnutí vlastníka14.12.:** nejdřív dokončit aplikaci v DEV
včetně optimalizace a regrese, teprve potom produkce a zveřejnění na vlastní
doméně. Instalační návrh níže je odložený a není další schválenou implementací.
Inventura se zachovává jako časový snímek;
[závazné pořadí](../LAUNCH_READINESS.md#application-before-production).

## Rozsah a důkazy

Vlastník 14. prosince 2026 schválil navazující čtecí inventuru a instalační
návrh. Cíl je pouze `shoutout-production-a1b34` / `391665039159`.
Podkladem kódu je čistý commit `aef985389d35bf7a4c7f40f8e0ac266f864a264d`;
jeho aplikační příprava má [úplné CI49237307125](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49237307125)
zdroje8528554. Inventura není novým testem aplikace ani produkční akceptací.

Metadata byla přečtena 14.12. **10:49–10:52 SEČ**, pomocí existujícího OAuth
přihlášení Firebase CLI15.31.0 / Node22.23.4. Identita přihlášení byla
ověřená; tokeny, soukromé klíče, hodnoty secrets, uživatelský obsah ani seznam
Auth uživatelů se do důkazů neukládaly. Dotazy byly GET; jedinou výjimkou je
čtecí [getIamPolicy](https://docs.cloud.google.com/resource-manager/reference/rest/v3/projects/getIamPolicy),
pro který Google předepisuje POST. Nebyl použit setter IAM, automatické
zapínání API ani DEV migrační operátor.

Sanitizované místní doklady jsou v `build/production-inventory/`:

| Doklad | SHA-256 |
|---|---|
| `inventory.json` – odpovědi a stav jednotlivých metadatových dotazů | `638c22db3531b4568a4cc6b952ca23de5bdaa23aba145386db528710e39f727b` |
| `public-http.json` – veřejné HTTP odpovědi bez přihlášení | `a00cc8fe5de86a580d1c075bafe179e3fe24a520e68ea047396e15d26b949112` |
| `source-candidate.json` – statický seznam serverových vstupů a základní konfigurace indexů | `8e87d40481c2a8fb3361f9dec4f56df00ab1a0eeb98ec390bd4c44390f5d780d` |

Tyto časové snímky nejsou zárukou budoucího stavu. Před instalací je nutná
čerstvá inventura. Místní diagnostický skript není schválený instalační nástroj.

## Potvrzený živý stav

| Oblast | Zjištění | Dopad na přípravu |
|---|---|---|
| Projekt a fakturace | Projekt ACTIVE, shodné ID/číslo; billing připojený a enabled | Připojení fakturace není schválením nových výdajů ani důkazem rozpočtových pojistek |
| Webová Firebase aplikace | Jedna ACTIVE aplikace `1:391665039159:web:ee4fea2f25a49d04ec0cb2`; všech pět SDK polí souhlasí s `config/prod.json` | Není třeba zakládat další webovou aplikaci |
| Aplikační Hosting | Site `shoutout-go-a1b34`, správně připojená webová aplikace; seznam release je úplný a prázdný | První aplikace dosud nebyla vydaná |
| Doména aplikace | `go.shoutout-app.eu`: HOST_ACTIVE, OWNERSHIP_ACTIVE, CERT_ACTIVE; při kontrole certifikát do25.1.2027 | HTTPS funguje; HTTP404 „Site Not Found“ odpovídá chybějícímu release, nikoli nefunkčnímu certifikátu |
| Prezentace | Samostatný site `shoutout-production-a1b34`; poslední release24.9.2026, verze `a5262058f34f0154`; `shoutout-app.eu` HTTP200 | Příprava aplikace nesmí nasadit přes tento site ani měnit jeho doménu |
| Firestore | API `firestore.googleapis.com` není mezi enabled službami; seznam databází vrací403/SERVICE_DISABLED | Databáze, region, data, indexy, TTL a zálohy jsou **neověřené**, nikoli prokázaně prázdné |
| Functions | API `cloudfunctions.googleapis.com` vypnuté; v2 seznam vrací403/SERVICE_DISABLED | Nasazené Functions nebylo možné inventarizovat; nepovažovat za prokázaně neexistující |
| Auth | Admin GET konfigurace i providerů vrací404/CONFIGURATION_NOT_FOUND; API Identity Toolkit je enabled | Konfiguraci přihlašování je třeba připravit; žádný účet nebyl vytvořen ani vypsán |
| Storage | Úplný seznam bucketů vrací200 a0 bucketů | Bucket z SDK konfigurace není tímto řetězcem zřízený; loga ani jejich CORS/Rules nejsou připravené |
| Firestore/Storage Rules | Úplný seznam Rules release vrací200 a0 záznamů | Není doložené nasazení aplikačních pravidel |
| App Check | Seznam služeb prázdný; webové Enterprise config nemá siteKey a v3 config má siteSecretSet=false | Poskytovatel ani enforcement nejsou připravené pro aplikační provoz |
| Secrets a reCAPTCHA Enterprise | Příslušná API vypnutá; seznamy vrací403/SERVICE_DISABLED | Existenci secrets/klíčů nelze tímto čtením vyloučit; žádná hodnota se nečetla |
| IAM | Aktuální operátor má přímo roli owner; jeden účet firebase-adminsdk a příslušný Firebase service agent | Přístup pro průzkum existuje; nejde o návrh běžet s runtime owner oprávněním |
| Klíče účtu firebase-adminsdk | Metadata ukazují2 SYSTEM_MANAGED / GOOGLE_PROVIDED, žádný USER_MANAGED klíč | Žádný privátní JSON klíč není pro tento postup potřeba; nešlo o audit jiných či zrušených identit |
| Monitoring | Úplné seznamy alert policies, notification channels a uptime checks jsou prázdné | Provozní dohled a doručování upozornění ještě nejsou doložené |

Service Usage dále neuvádí enabled Cloud Run, Cloud Build, Artifact Registry,
Eventarc, Cloud Scheduler, Secret Manager a reCAPTCHA Enterprise. To je stav
API, nikoli soupis jejich prostředků. Nevypínaly se žádné jiné služby;
například přítomnost BigQuery API není sama důkazem používané databáze.

## Co čtení nepotvrdilo

Neproběhlo zapnutí API, čtení Firestore dokumentů, seznam Auth účtů, volání
aplikačních Functions, provideru ani test doručitelnosti e-mailů. Nejsou ověřené
billing budgety/skutečná útrata, efektivní omezení všech služeb, obnovitelnost
dat, retenční provoz a přenos nároků/rolí. Nebyl proveden automatický závěr,
že celý projekt neobsahuje žádná původní data. Vypnuté API se kvůli inventuře
nezapínalo. Právní provozovatel/podpora a odložený ruční blok zůstávají otevřené.

## Odložený instalační návrh – po dokončení aplikace

1. **Společná místní instalační příprava.** Z aktuálních čtecích/zápisových
   cest sestavit jediný produkční manifest služeb, indexů, control dokumentů,
   runtime účtů/oprávnění a vazeb secrets. Připravit kontrolu přesného projektu,
   commitu/CI/digestu, obnovitelné pořadí kroků, odmítnutí cizího stavu a
   kompatibilní návrat. Ověřit pamětí/emulátorem a aktualizovat dokumentaci.
   Nové nástroje mají být výchozí vypnuté; žádné nové cloudové prostředky.
2. **Před živým zřízením rozhodnout trvalé a provozní volby.** Návrh pro DB
   `(default)` je Firestore Native Standard v `europe-west3`, u Functions
   zachovat dnešní Node22/region a prostředky z kódu; region databáze ještě
   není schválený ani zjištěný. Zvlášť vymezit Storage lokalitu, soft delete/
   verze/zálohy ve vztahu ke konečným termínům mazání, IAM, produkční provider
   klíč a rozpočtové/monitorovací prahy. Dokumentovaný celkový rámec5000Kč/měsíc
   v [COST_SAFETY](COST_SAFETY.md) není oprávněním libovolně zřizovat služby;
   zrušených1000Kč kapacitní kampaně se tento plán netýká.
3. **Po konkrétním schválení infrastruktury** zapnout jen potřebná API a
   zopakovat doposud blokovanou inventuru. Novou DB/bucket vytvářet pouze při
   potvrzené nepřítomnosti. Pokud jsou nalezená původní data, předložit přesný
   datový přechod a původní stav zachovat; DEV legacy výjimky nekopírovat.
   Instalovat Rules, vlastní produkční secrets a indexy podle manifestu;
   čekat na READY. Žádné automatické vytvoření uživatelských/admin účtů.
4. **Auth/App Check a neveřejná provozní příprava.** Vymezit legitimní domény,
   produkční Auth návratové odkazy/odesílatele a webového App Check poskytovatele.
   Připravit serverový profil a control pouze proti ověřenému stavu; klientský
   produkční release zatím nezpřístupnit. Ověřit identitu služeb, odmítnutí
   neoprávněných požadavků, oba retenční joby, monitoring, úklid a rollback.
   Případná aktivace naplánovaných jobů je skutečný provozní krok, ne inventura.
5. **Nad již dokončenou a optimalizovanou aplikací** ověřit zbývající
   produkční/startovní podmínky a produkční akceptaci. Právní minimum,
   společné DEV scénáře a [závěrečná optimalizace](MVP_FINAL_OPTIMIZATION.md)
   předcházejí tomuto instalačnímu balíku. Zrušený zátěžový test se neobnovuje.
   Teprve schválený čistý main/tag s úplným CI,
   odpovídajícím artefaktem a splněnou [startovní bránou](../LAUNCH_READINESS.md)
   může být prvním veřejným releasem na `shoutout-go-a1b34`.

### Ověřené místní podklady a hranice dalšího balíku

Statické serverové vstupy obsahují **38 Functions:34 callable,2 dokumentové
triggery a2 minutové joby**. Jsou v `content.js`, `read_sync_host.js`,
`account_deletion_dev.js`, `geography_host.js`, `business_logo_host.js` a
`receipt_cleanup_schedule.js`. SufixDev u účtových vstupů není důkazem
produkční instalace; jejich názvy/mapping je třeba výslovně uzavřít v manifestu.
Callables/geo mají dnes256MiB/min0/max1/concurrency1/15s; účtové workery a
retenční job60s. Toto je zdrojový profil, nikoli změřená produkční kapacita.

Základní `firestore.indexes.json` má17 složených indexů a26 fieldOverrides,
včetně2 TTL polí pro technické logy. **Není úplným produkčním manifestem**:
navazující B2/B4, archiv, moderace, geografie, logo a promo mají samostatné
plány. Část plánovačů stále úmyslně odmítá jiný projekt než DEV. Souhrn
23/52 z dřívější kapacitní kampaně se nepřebírá jako současný cílový plán.
TTL se nesmí nově zapnout vedlejším efektem sestavení indexů.

Zdroj používá názvy `SHOUTOUT_FEED_CURSOR_KEY`, `SHOUTOUT_ARCHIVE_IDENTITY_KEY`
a `GEOAPIFY_SERVER_KEY`. Budoucí hodnoty musí být vlastní produkční; tento
dokument je nevytváří, nekopíruje z DEV ani nerozdává přístupy.

## Výsledek a další rozhodnutí

Čtecí inventura je dokončená v rozsahu dostupných metadat. Backend ještě
není připravený pro první aplikaci. Produkční profil zůstává `off`, žádné
nasazení, živé datové/Auth zápisy, klíče, IAM/Rules/API/billing ani prostředky
se touto prací nezměnily. Prezentace je zachovaná; DEV nebyl cílem dotazů.

Původně navržený balík bod1 (místní manifest a instalační příprava) vlastník
odložil až po dokončení aplikace včetně optimalizace a DEV regrese. Nyní se
nezahajuje; případná pozdější implementace a Git operace vyžadují odpovídající
souhlas. Živá instalace a nové provozní volby zůstávají samostatné.
MVP-10, produkční služby/účty a živá akceptace zůstávají otevřené. Váhy a
dokončovací příznaky se pouhou inventurou nemění.
