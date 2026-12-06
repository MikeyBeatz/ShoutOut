# Pevných 48 hodin a ručně spravované Business prémium

Navazující rozhodnutí6.12.2026: [nárok po pobočkách a jednotné limity](BUSINESS_BRANCH_PREMIUM.md)
je místně připravovaný nástupce tohoto účtového kontraktu. Následující DEV
důkazy a původní cesta entitlements/premium zůstávají skutečným vydaným stavem;
nový pobočkový přechod ani Stripe tímto záznamem aktivované nejsou.

## Schválený rozsah – 5. prosince 2026

Vlastník schválil celý místní balík odpovědí na
call_c00b1222eafd4de5a54a20991653f312. Zahrnuje server, klienta, kandidátní
Rules, účtový úklid, kompatibilní přechod/návrat, překlady, testy, dokumentaci,
společný commit/push a úplné CI. Nové cesty zůstávají vypnuté. Bez nasazení,
živých změn účtů/obsahu, plateb, cen nebo změn retenčních lhůt. Ruční test
patří až do dalšího konkrétně schváleného DEV přechodu.

## Produktová pravidla

| Účet | Základní platnost | Prémiové volby |
|---|---|---|
| Běžný, včetně ostatních ne-Business rolí | Pevně 48 hodin | Nedostupné |
| Business bez ručního nároku | Pevně 48 hodin | Karta viditelná, zašedlá a neaktivní |
| Aktivní Business s ručním nárokem | Pevně 48 hodin | Prodloužení a propagace |

V kartě **Propagační funkce** jsou dvě nezávislé kombinovatelné volby:

- **Publikovat déle než 48 hodin**: celková platnost přesně3,4,5,6 nebo7 dní,
  tedy72/96/120/144/168 hodin. Bez této volby se čas nevybírá.
- **Propagovat Shout**: zároveň zvýraznění ve feedu a zařazení do carouselu.
  Jednotlivé dvě staré volby v novém formuláři nejsou.

Administrátor/owner podle dosavadních úrovní5/6 nárok ručně zapne či vypne
v Business administraci. Platí do ručního vypnutí. Schválení nebo opětovná
aktivace Business účtu samy prémium nevytvářejí. Role se kvůli prémii nemění.
Vypnutí zablokuje nové použití, ale již publikované Shouty doběhnou s původní
platností a propagací. Souběžné rozhodnutí a publikování mají transakční pořadí.

Limit dvou současných propagací na firmu napříč pobočkami zůstává.
Spojená propagace spotřebuje jedno místo; samotné prodloužení žádné.
Dosavadní intervaly a denní počty publikací zůstávají, stejně jako pobočky,
geografie, logo, feed, moderace a účtová retence. Staré Shouty se nepřepisují.

## Serverový nárok a operace

`businessProfiles/{uid}/entitlements/premium` obsahuje pouze schemaVersion1,
userId, active:boolean, revision:bezpečné celé číslo, updatedAt:Timestamp a
profileCreateTime:Timestamp pro přesnou vazbu na inkarnaci Business profilu.
Chybějící dokument znamená neaktivní nárok s revizí0. Poškozený nárok
nepovolí prémiové použití; nárok po náhradě rodiče nepřejde na nový účet.
Běžná48h publikace jej vůbec nečte, takže chyba
tohoto dokumentu nezablokuje běžný Shout ani nepřidá čtení navíc.

`setBusinessPremium` ověřuje Auth/App Check, aktuální způsobilost a úroveň
administrátora a Business identitu cíle včetně smazání. Aktivace vyžaduje
aktivní Business; vypnutí jde i při pozastavení. Porovnává expectedRevision.
Nárok, audit a potvrzení operace zapisuje v jedné transakci, celkem3 zápisy.
Audit používá dosavadní businessActivationAudits s applicationId cíle,
administratorId aktéra, action=setPremium, before/after.active a revision.
Do čtecího nároku se identita administrátora nekopíruje.

Sedmidenní potvrzení v serverOperations používá timed key, otisk normalizovaného
požadavku a createTime Business profilu. Opakování historického zapnutí vrátí
původní potvrzení, ale nikdy znovu nezapne později odebraný nárok. Nový účet
pod stejným UID nesmí převzít původní potvrzení. Dva správci nemohou oba
úspěšně změnit stejnou očekávanou revizi. Klient při nejasném výsledku drží
stejný požadavek; změna účtu ruší jeho místní oprávnění k opakování.

Při publikování jsou délka, obě spojené promo volby a případný nárok ověřené
ve stejné transakci jako zdroj, limity, indexový writer a potvrzení. Nárok
je tedy potřeba číst jen při skutečném prémiovém použití. Již úspěšný
createShout požadavek lze potvrdit i po odebrání nároku, bez nové publikace.

Kandidátní Rules dovolují jen přesné get vlastního nároku způsobilému Business
a administrátorovi/ownerovi. List, ostatní názvy entitlementů a veškeré klientské
zápisy včetně administrátorských jsou odmítnuté. Uživatelský profil nebo role
nedokážou nárok udělit. Audit se řídí stávajícími čtecími pravidly.
Jde o místní kandidátní Rules s emulátorovým ověřením, nikoli nové nasazení.

## Retence a účtový úklid

Platí původní konec veřejné platnosti →7 dní vlastní historie →60 dní archivu.
U nového48h Shoutu je konečný termín69 dní od vytvoření; u7denního nadále74.
Dřívější odstranění nebo závazný účtový termín mají původní přednost.
Nemění se právní verze ani přijetí podmínek.

Nárok patří do již rekurzivně procházeného Business podstromu. Existující
úklid vlastníka odstraní audit podle applicationId a potvrzení podle authorId;
úklid administrátora odstraní jeho potvrzení a scrubne administratorId podle
dosavadních etap. Nepřidáváme etapu ani nepřečíslováváme staré checkpointy.
Žádný nový TTL nebo Scheduler. Stávající úklid potvrzení zná setBusinessPremium
a zachovává původních7 dní. Nové složené indexy nejsou pro bodový nárok potřeba.

## Přechod a návrat – příprava

Server používá SHOUTOUT_BUSINESS_PREMIUM_PHASE, výchozí off. Aktivaci dovolí
pouze přesnému DEV projektu, ne implicitně emulátoru nebo jinému projektu.
Testy aktivují jádro explicitními místními parametry. Webový
serverBusinessPremium je false a vyžaduje při zapnutí DEV, App Check,
serverové publikování a dosavadní Business administraci.

Nový klient posílá publicationPolicyVersion2. Není součástí veřejného těla
Shoutu; patří do otisku požadavku. Připravené fáze:

| Fáze | Nové požadavky V2 | Dosavadní požadavky bez verze |
|---|---|---|
| off | Odmítnutí; existující potvrzení lze zopakovat | Dosavadní pravidla |
| compatibility | Nová pravidla včetně nároku | Dosavadní pravidla do přepnutí |
| active | Nová pravidla | Také pevná48h a nové kontroly; neslučitelné staré návrhy se odmítnou |
| rollback | Nová pravidla pro již otevřeného V2 klienta | Dosavadní pravidla pro návratový web |

Ruční správa nároku je připravená ve compatibility/active/rollback. Návrat
nemění publikovaný obsah, vydaná potvrzení ani zaznamenané nároky. Úplné
vypnutí off není kompatibilní návrat pro nová podání otevřeného V2 klienta.
Starší klient nesmí při aktivním režimu nově vytvořit24h Shout nebo samostatné
zvýraznění/okénko. Nový klient rozpozná chybu pravidel a doporučí znovu otevřít
formulář; původní dříve potvrzená operace se neztratí.

Konkrétní DEV pořadí Functions/Rules/webu, ověření starých revizí a vymezený
pilot jsou v [samostatném návrhu níže](#dev-proposal). V tomto místním balíku nevzniká živý nárok ani fixture.
Původní nasazený web7590b3c/backend7fbea3b zůstávají nezměněné.

<a id="local-results"></a>

## Místní ověření a další krok

Základní serverové jednotkové kontroly4/4; společné Node kontroly konfigurace
a nového jádra40/40. Business emulátorová sada46/46 bez přeskočení zahrnuje
novou publikaci, souběh, opakování, oprávnění a kandidátní Rules. Skutečný
pokračující účtový purge odstranil také nárok/audit/potvrzení v cíleném testu1/1.
Flutter analýza bez nálezů a cílené regrese124/124; zahrnují oba motivy, deset
jazyků, úzkou obrazovku a zvětšené písmo, klientské opakování a změnu účtu.
Nápověda pro novou variantu má vlastní překlady a ověření ve všech jazycích.
Formát a serverový lint prošly. Zdroj
[d4d4611](https://github.com/MikeyBeatz/ShoutOut/commit/d4d4611efc2e0f06037f046973c97c1098042001)
má úspěšné [úplné CI 47523158622](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47523158622); oba povinné joby a všechny úplné
kroky prošly. Nezávislé ověření zkontrolovalo přesné SHA, nepřeskočenou
Business sadu46/46, čtyři reporty ve třech artefaktech a jejich zdrojové hashe.
Součástí běžného CI jsou i již existující místní syntetické kapacitní kontroly;
žádná nová cloudová zátěž se tím nespustila.

Nejde o živou akceptaci ani uzavření celého MVP-18. Váhy a již hotové body
zachováváme; nové podklady připisujeme ke stávajícím úsekům. Dalším krokem
je schválení konkrétního návrhu DEV přechodu a teprve pak společný ruční pilot. Placené předplatné a platební systém zůstávají po MVP.

<a id="dev-proposal"></a>

## Návrh dalšího samostatného DEV úseku

Tento oddíl sám není souhlas s nasazením ani živými zápisy. Navazuje až po
úspěšném úplném CI přesných zdrojů a čerstvé inventuře shoutout-dev-46c81.

1. Připravit přesné kompatibilní/aktivační/návratové balíčky se zachováním
   všech ostatních serverových/webových voleb, CI/digest kontrolami a testy.
2. Přidat pouze setBusinessPremium (europe-west3, min0/max1, concurrency1,
   256MiB, timeout15s, Auth/App Check) a aktualizovat createShout i dosavadní
   cleanupOperationReceipts. Jejich ostatní prostředky i minutový plánovač
   zachovat. Nový secret, Auth účet, index ani TTL nejsou pro tento kontrakt potřeba.
3. Nasadit úzce vymezená čtecí Rules a kompatibilní server. Ověřit přesný zdroj
   a doběhnutí starých createShout revizí před vynucením nové délky.
4. Zapnout nový DEV web a aktivní serverový kontrakt; doložit shodu skutečných
   artefaktů. Žádné automatické odemčení stávajících Business účtů.
5. Pilot až při dostupném klientu: nejvýše3 nové Shouty pod stávajícími
   Bright_Otter_182/TestBusiness – běžný48h, neprémiový Business48h, prémiový
   Business3denní se společnou propagací. Před propagací čerstvě ověřit volná
   místa; původní obsah nesmazat kvůli testu. Odemčení i odebrání přes TestAdmin,
   bez plateb a změny rolí. Po odebrání nová karta zamčená, publikovaný test
   ponechá původní konec a propagaci. Ověřit také kompatibilní návrat čtení.
6. Vymezené testy odstranit běžně vlastníkem; historii, archiv a potvrzení
   ponechat původním lhůtám. Testovací nárok skončí neaktivní, audit rozhodnutí
   se nemaže kvůli návratu do původního stavu. Kvóty se neresetují.

Živý rozsah bude před provedením předložen uživateli jako jeden společný balík.
Produkce/main, jiné účty, služby, retence a odložené kapacitní testy jsou mimo něj.

<a id="dev-preparation"></a>

## DEV přechod – příprava zahájená 5. prosince 2026

Vlastník po dokončení místního balíku navázal pokynem „pokračujeme“ na výše
uvedený konkrétní návrh DEV přechodu a společného pilotu. Rozsah zachováváme: jedna
nová Function, dvě aktualizace, pouze osm nových řádků čtecích Rules, DEV web,
nejvýše tři popsané Shouty a ruční aktivace/deaktivace pod TestAdmin.

Čtecí inventura potvrdila Standard Firestore v europe-west3, 36 Functions,
dva původní plánovače a Hosting ebde8d2d04ad0e27. TestBusiness je aktivní,
premium dokument chybí a jedna platná původní propagace zůstává zachovaná.
Inventura zahrnula jen metadata 13 existujících Shoutů, žádný obsah se neměnil.
Kandidátní Rules po stejném sestavení právní/archivní/logo varianty přesně
odpovídají živým Rules po odečtení osmi nových řádků. Původní SHA-256
2005d41bf9bc1b9a53f03ddbaa075432e0c31b49fc7b96c09f9f7b27c2ec3ab5, kandidát
2b625bff4aa67d52ae35c42f596e9766b4334823a2ed05464bd202c2fdf2c042.
Živá webová konfigurace se od nové liší pouze serverBusinessPremium.

Připravený operátor materializuje kompatibilní/aktivní/návratové balíčky ze
stejného přesného zdroje, chrání úplné CI a kontroluje skutečné balíčky,
prostředky, IAM, secrets, ostatní fáze, Rules, oba joby i doběhnutí starých revizí.
Nová Function používá dnešní runtime účet, veřejný callable transport s Auth/App
Check a žádný secret; existujícím Functions se vazby na secrets nemění.
Runner bez dosavadního promo přepínače jej nedostane omylem. Nová Function
smí dostat pouze své vlastní platformní FUNCTION_TARGET a EVENTARC source.

Explicitní archivní DEV build v připravovaném zdroji nastavuje
serverBusinessPremium=true přes samostatný verzovaný webový profil. Základní
config/dev.json zůstává neaktivním kontraktem, stejně jako u loga a fronty.
To zatím neznamená nasazení: kandidátní web, server a Rules čekají na cílené
kontroly, revizi a nové úplné CI přesného aktivačního commitu. Teprve poté
proběhne skutečný DEV přechod a společný ruční pilot. Žádné živé zápisy,
publikace ani nároky dosud v tomto úseku nevznikly.

Cílené místní výsledky DEV přípravy:47/47 Node testů nástrojů/konfigurace
a47/47 Business emulátorových testů, bez přeskočení; včetně sestavených
archivních/právních/logo Rules. Serverový lint bez nálezů. Následuje finální
revize diffu a nové úplné CI přesného aktivačního zdroje, nikoli nasazení
na základě předchozího místního nebo dokumentačního CI.

<a id="dev-verifier-followup"></a>

## Kompatibilní nasazení a oprava ověřovače

Runtime zdroj598b87f má úspěšné úplné CI47533217341. Tři selektivní Functions
se kompatibilně nasadily s úspěšnými návratovými kódy CLI. Nová Function
existuje; web a Rules jsou zatím původní a přísné nové publikování není zapnuté.

Čtecí porovnání se správně zastavilo na dvou předpokladech nástroje, nikoli
na chybě aplikace. Platforma u createShout výslovně doplnila
FUNCTION_SIGNATURE_TYPE=http; Functions Framework má stejný výchozí typ
při chybějící hodnotě ([primární dokumentace](https://github.com/GoogleCloudPlatform/functions-framework-nodejs#configure-the-functions-framework)).
Identifikátor EVENTARC_CLOUD_EVENT_SOURCE má u skutečných hostů podobu
projects/shoutout-dev-46c81/locations/europe-west3/services/jméno, zatímco
nástroj předpokládal functions/jméno. Skutečné původní i nové snímky zůstávají
zachované, bez změny jejich hodnot nebo přepsání živého prostředí.

Ověřovač nově podporuje skutečnou podobu services se stejným přesným projektem,
regionem a cílem; cizí identifikátory odmítá. U dvou HTTP callables porovnává
výslovné http a chybějící výchozí hodnotu jako stejný typ; jiné typy odmítá.
Před takovým závěrem navíc ověří oba skutečné entrypointy, nepřítomnost event
triggeru, přesnou revizi a HTTP401 pro nepřihlášený požadavek. Ostatní proměnné,
prostředky, IAM, secrets, hashe balíčků, Rules, oba joby a revize kontroluje dál.
Sedm cílených regresí ověřovače prošlo včetně skutečného services formátu,
HTTP defaultu, zachování původních snímků a odmítnutí jiných změn.

Jde výhradně o čtecí nástroj. Aplikační runtime, jeho přepínače, Rules ani
webový build se tím nemění. Vydávaný zdroj598b87f zůstává v čisté samostatné
pracovní kopii s jeho úspěšným úplným CI. Oprava ověřovače má vlastní commit
a následné CI; žádný nový aplikační kód se kvůli ní nenasazuje. Pokračování
DEV přechodu dál vyžaduje doložení skutečných balíčků a doběhnutí revizí.

<a id="dev-rollout-results"></a>

## Aktivní DEV přechod – 5. prosince 2026

Runtime/web598b87fd279ecff71aa37f8be2752a2036dc8f0c / [úplné CI47533217341](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47533217341)
jsou aktivní pouze v shoutout-dev-46c81. Kompatibilní server se ověřil před
Rules/webem; nový V2 web fungoval před vynucením aktivního kontraktu. Následně
se ověřily všechny tři aktivní balíčky a ukončení všech předchozích revizí.

- cleanupOperationReceipts: cleanupoperationreceipts-00017-muh; 60s, min0/max1, concurrency1, 256Mi.
- createShout: createshout-00013-bat; 15s, min0/max1, concurrency1, 256Mi.
- setBusinessPremium: setbusinesspremium-00002-sov; 15s, min0/max1, concurrency1, 256Mi.

Celkem37 ACTIVE Functions;34 původních se nezměnilo. Oba dosavadní minutové
joby mají zachovaný plán, časovou zónu, stav a cíl. Prostředky, runtime účet,
secret vazby a ostatní SHOUTOUT fáze zůstávají, nový callable nemá secret.

Firestore ruleset 13e6f3e0-00bc-45f7-bbcf-39dfeecb0d11, SHA-256 2b625bff4aa67d52ae35c42f596e9766b4334823a2ed05464bd202c2fdf2c042;
proti původním živým Rules přidává přesně8 řádků. Storage ruleset 012b8e9c-e015-4a63-afac-fe092766a520
se nezměnil. Žádné nové indexy, TTL, Scheduler, role, Auth účty nebo změny retence.
Hosting a3f8c082af30083a:68 veřejných hashů +5 z druhé DEV domény ověřeno;
.last_build_id je záměrně v původním ignorovaném seznamu a nepublikuje se.
createShout/setBusinessPremium mají ověřené entrypointy bez event triggeru
a HTTP401 pro nepřihlášené požadavky.

Kontrola používá opravený čtecí ověřovač2c897c5 se7 cílenými regresními testy;
[samostatné úplné CI47539010323](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47539010323) úspěšně prošlo.
Původní a skutečné cloudové snímky zůstávají zachované bez přepisování hodnot.
Čistá vydávací kopie má Git zdroj598b87f a přesné původní bajty balíčku;
po převodu checkoutu CRLF/LF se obnovily původní bajty business_premium.js.
Nešlo o změnu kódu ani dodatečnou změnu živého prostředí.

Při kontrole2026-12-05T16:24:33.929Z je TestBusiness stále bez nároku (revize0),
žádný testovací Shout ani setPremium audit ještě nevznikl a původním13 Shoutům
se nezměnila kontrolovaná neměnná metadata. Pilot je nadále otevřený: nejvýše
3 nové Shouty, ruční grant/revokace přes TestAdmin a vlastní úklid, bez resetu kvót.
Historie, archiv a7denní potvrzení zůstanou původním lhůtám.

Návratové kompatibilní/rollback artefakty runtime598b87f jsou připravené.
Před návratem starého webu7590b3c / Hosting ebde8d2d04ad0e27 nejprve zapnout
kompatibilní serverovou rollback fázi. Zachovat V2 požadavky otevřených klientů,
existující nároky, vydaná potvrzení i nové archivní čtení a retenci. Návrat
nevyžaduje obnovení přímých zápisů, úpravu obsahu nebo vrácení Storage Rules.

Celý MVP-18 se tím neuzavírá; placené předplatné zůstává po MVP a kapacitní
testy jsou odložené. Další krok je domluvený společný klientský pilot.

<a id="pilot-basic-business-confirmed"></a>

## Klientský pilot – základní Business potvrzený

Vlastník potvrdil neaktivní propagační kartu a úspěšnou publikaci
„MVP premium B 598b87f“. Čtecí kontrola 2026-12-05T17:13:39.433Z v DEV
ověřila ID e94c32735fbc7bfeb64ef4a340d4d0479c3f9741ecb571ddb39dba6096ab0193,
platnost přesně 48 hodin, všechny tři promo příznaky false, archiv a potvrzení
createShout. TestBusiness je nadále bez nároku, revize 0; původních 13 Shoutů
má nezměněná kontrolovaná metadata. A/C ani prémiový audit zatím nevznikly.
Zbývá běžný účet, ruční zapnutí/vypnutí, prémiová publikace a vlastní úklid.

### Nález po publikaci – klientská oprava schválená

Uživatel požaduje vlastní nový Shout ihned viditelný nahoře bez ruční obnovy.
Kód nález potvrzuje: CreateShoutSheet po úspěšném onPublish zavře dialog;
Home._publishServerShout vymaže dokončený požadavek, ale neobnoví prostorovou
relaci feedu. Stávající dávka proto nový obsah nezahrnuje do ruční obnovy.

Navržený samostatný klientský rozsah: po potvrzené publikaci obnovit feed,
vrátit jej na začátek a vlastní nový Shout dočasně zobrazit v horní oddělené
části „Právě publikováno“. Další ruční obnova obnoví běžné řazení podle filtrů;
ostatní karty zachovají dosavadní pravidla. Náhled není obcházením serverové
dostupnosti a nesmí zdvojit kartu. Selhání načtení nesmí znovu publikovat
již úspěšný Shout. Ověřit změnu účtu, souběh, filtry, ztracenou odpověď,
neúspěšné načtení, expiraci a odstranění. Implementace této nové návaznosti
byla po samostatném souhlasu vlastníka zahájena. DEV ověření použije zbývající
A/C z tohoto pilotu, bez dalších fixture.

<a id="post-publication-local-result"></a>

### Obnova po publikaci – místní výsledek

Klient po potvrzení zápisu odvodí skutečné serverové ID z dokončené časové
vazby (SHA-256 uid + nový řádek + timedKey, stejný kontrakt jako createShout).
Načte jediný vlastní dokument se Source.server, odmítne nepotvrzenou cache,
cizího autora, smazání/purge a konec veřejné platnosti. Nezobrazuje místní
odhad autora/času ani neprochází celou vlastní historii. Nad výsledky feedu
ukáže oddělené „Právě publikováno“ v deseti jazycích, bez druhé kopie v seznamu
nebo carouselu. Ostatní filtry/řazení zůstávají. Další ruční obnova či změna
filtru náhled zruší. Expirace, potvrzené smazání a změna účtu jej znepřístupní.
Poloha náhledu používá původní veřejný bod a poslední potvrzené okolí.

Obnova běží odděleně od dokončeného zápisu. Chyba načtení nevstupuje do
formulářového opakování; při ztraceném ACK zůstává původní časový klíč.
Skrytý feed odloží jedinou obnovu do návratu, bez polling/retry smyčky.
Současný přenos, ruční obnova, nový příspěvek a změna účtu mají ochranu
pozdních výsledků. Stávající dávky, serverové prostředky a Rules se nemění.

Cílená sada: 70 Flutter testů prošlo, včetně nové návaznosti, feedu/pohybu,
časových požadavků, cache, řazení a Business prémia. Analýza bez nálezů a formát
prošly. Nové dvě widgetové regrese nejprve reprodukovaly konflikt pohybové
kotvy s horním náhledem; po oddělení publikační revize prošly v obou motivech.
V tomto bodě jde pouze o místní přípravu. Zbývá společný push, úplné CI přesného
zdroje, DEV web a kontrola na původních zbývajících A/C. Backend/Rules ani další
živý obsah se kvůli této opravě nemění.

<a id="post-publication-dev-result"></a>

### Obnova po publikaci – automatické DEV ověření

Web b9e9f8dc61cc9b7d8b108af1457ca758238fc9cb / [úplné CI 47555551884](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47555551884) success, Hosting 90cb9b1d4975a2b1.
Úplné CI nezávisle ověřené pro přesný zdroj, 778 úspěšných Flutter testů,
oba joby a povinné kroky, nové
regrese publikace, Business sadu 47/47 a čtyři reporty ve třech artefaktech
včetně jejich zdrojových hashů. Release sestavený z čistého commitu; konfigurace
je přesně shodná s předchozím webem. Ze 69 místních souborů se změnil pouze
main.dart.js; ostatní bajty včetně hry/hudby a assetů zůstaly zachované.

Veřejně ověřeno 68 souborů web.app a pět firebaseapp.com. Skrytý .last_build_id
zůstává podle původního ignore seznamu pouze místní. Před nasazením a po něm
bylo všech 37 Functions, jejich skutečné balíčky/revize/prostředky, Rules a oba
Scheduler joby shodné s ověřeným aktivním runtime598b87f. createShout i
setBusinessPremium odmítají nepřihlášený POST HTTP401/UNAUTHENTICATED.

Tato etapa nevytvořila další Shout, nárok ani Auth účet. Pro živou klientskou
akceptaci zůstávají původní A/C, potom vlastní úklid všech tří příspěvků.
Ověření webových bajtů nenahrazuje tento ruční průchod. Předchozí Hosting
a3f8c082af30083a zůstává pro návrat pouze webu; runtime/Rules se kvůli návratu
této klientské opravy nepřepínají. Celý MVP-18 zůstává otevřený.

<a id="pilot-personal-confirmed"></a>

### Pilot A – běžný účet a obnova po publikaci potvrzené

Vlastník potvrdil pevnou 48hodinovou platnost bez výběru času a okamžité
zobrazení „MVP premium A 598b87f“ pod „Právě publikováno“ bez ruční obnovy.
Čtecí kontrola 2026-12-05T20:26:27.727Z potvrdila autora Bright_Otter_182,
ID 6abc92cb8f39dbd47e92bed2dfafd1ff9e41c716c09a0cfa0e91ae4e221d05c8,
přesně 48 hodin, všechny promo příznaky false, archiv a potvrzení createShout.
B je nadále aktivní na 48 hodin. Původních 13 Shoutů má nezměněná kontrolovaná
metadata. TestBusiness je stále bez prémia (revize 0), bez prémiových auditů;
C dosud nevznikl. Zbývají ruční aktivace, C, deaktivace a vlastní úklid A/B/C.

### Pilot – ruční aktivace potvrzená

Vlastník potvrdil „Prémium aktivní“. Čtecí kontrola 2026-12-05T20:31:20.950Z
ověřila aktivní nárok it_business, revizi 1 a audit
dacd6c402b11f652bde756f9ac491caeaa49a54d60d5082ec95aab4313abadb1 od it_admin:
false → true. Role Business, stav žádosti/profile active a právní přijetí se
nezměnily. Původní příspěvky mají nezměněná kontrolovaná metadata; A/B zůstávají
48hodinové. Dvě omezené inventurní promo query v 20:32:00.905Z potvrdily jednu
původní aktivní propagaci a jedno volné místo. C ještě nevznikl. Zbývá C,
ověření ručního vypnutí se zachováním publikovaných voleb a vlastní úklid.

<a id="pilot-premium-confirmed"></a>

### Pilot C – prémiová publikace potvrzená

Vlastník potvrdil aktivní propagační kartu i okamžité zobrazení nového C.
Čtecí kontrola 2026-12-05T20:53:51.443Z ověřila
9b6ef262c8f22a4e586deebe0079e524d3261036bc79954fbf799b7b5ca36b4f pod
TestBusiness, přesně 72 hodin, highlighted/spotlight/extended true, archiv
i createShout potvrzení. A/B nadále mají přesně 48 hodin. Nárok zůstává
aktivní v revizi 1 a původních 13 Shoutů má nezměněná kontrolovaná metadata.
Žádný další testovací Shout není povolený ani potřebný. Zbývají deaktivace,
ověření zachování publikovaných voleb C a vlastní úklid A/B/C.

<a id="collapsible-card-local-result"></a>

### Rozbalovací propagační karta – schválená místní úprava

Uživatel chce omezit místo zabrané ovládáním propagace. Navržené klientské UI
má standardní rozbalovací hlavičku „Propagační funkce“ se šipkou; při novém
otevření formuláře je zavřené, rozbalení zpřístupní dosavadní dvě volby.
Sbalení zachová vybranou délku i propagaci. Neaktivní, načítaný nebo nedostupný
nárok ponechá kartu zašedlou a neovladatelnou se stavovým textem. Při ztrátě
nároku zůstává dosavadní reset prémiových voleb. Návrh zahrnuje testy rozbalení,
zachování voleb, nedostupného nároku a všech jazyků/obou motivů, dokumentaci,
společný push/CI a pouze DEV web. Bez změn backendu, Rules či nových fixture;
vizuální ověření použije otevření formuláře bez dalšího publikování.
Vlastník tento konkrétní rozsah schválil. Karta používá standardní ExpansionTile
s výchozím zavřeným stavem a disabled hlavičkou bez nároku. Ztráta nároku
rozbalenou kartu zavře; běžné překreslení či průběh odesílání nepřepíše stav
rozbalení ani hodnoty vlastněné formulářem. Nový formulář opět začíná zavřený.
Serverové kontroly, limity, délky, existující publikace a retence se nemění.

Dvě nové regrese nejprve selhaly na původní trvale otevřené kartě. Po změně
prošlo 40 cílených Flutter testů (12 Business včetně 40 variant úzkého zobrazení
s velkým písmem a 28 regresí publikace). Ověřené je sbalení/rozbalení,
zachování vybraných 7 dnů a propagace, čekání na odeslání, ztráta nároku,
uzamčená/načítaná/chybná karta, deset jazyků a oba motivy. Analýza bez nálezů,
formát v pořádku. Zbývají společný push/úplné CI a pouze DEV web; zatím není
nasazená. Původní pilot pokračuje bez dalších fixture, kontrola vzhledu využije
jen otevření a zavření formuláře bez publikování; deaktivace a úklid A/B/C zbývají.

<a id="collapsible-card-dev-result"></a>

### Rozbalovací karta – automatické DEV ověření

Web bbe4b37ac70f717ab4a4dd879df628cee3ea8ae6 / [úplné CI 47569614951](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47569614951) success,
Hosting 8a7ec9e894e88766. Testy ověřily výchozí zavření, rozbalení šipkou, zachování
7 dnů/propagace po sbalení, zachování stavu během odesílání a uzamčení při
ztrátě nároku. Zahrnuté jsou všechny jazyky, oba motivy, šířka320 se zvětšeným
písmem a původní regrese publikace. Oba CI joby, všechny úplné kroky a vazby
čtyř reportů ve třech artefaktech jsou nezávisle ověřené.
Celkem prošlo 780 Flutter testů. Převzatý úspěšný job prvního pokusu měl
v kopii logu názvy kroků UNKNOWN STEP; ověřený původní log téhož commitu,
shodné časy provedení, dokončené kroky a hashe obou logů dokládají jeho původ.

První pokus zachoval neúspěšný stav: všech963 Node testů nástrojů prošlo, ale
krok trval126342ms a překročil původní120s limit. Stejná sada na předchozím
zdroji trvala84136ms. Zopakoval se pouze neúspěšný job stejného commitu;
původní timeout, jeho protokol a doklady zůstaly zachované. Workflow ani jeho
časové limity se kvůli této UI úpravě neměnily.

Release z čistého commitu má shodnou konfiguraci; proti předchozímu webu
se změnil pouze main.dart.js, dalších68 místních souborů zůstalo shodných.
68 veřejných hashů web.app +5 firebaseapp.com, Auth ochrany a všech37 Functions,
Rules i oba joby jsou ověřené. Runtime Functions zůstává598b87f. Úprava
nevytvořila další obsah, účet nebo prémiový audit. Předchozí Hosting
90cb9b1d4975a2b1 je připravený pro návrat pouze webu se zachováním opravy publikace.

Ruční kontrola nové karty, deaktivace, zachování publikovaných voleb C a vlastní
úklid A/B/C jsou stále otevřené. Žádný čtvrtý Shout se kvůli této kontrole
nevytváří. Celý MVP-18 a společná produkční/startovní brána zůstávají otevřené.

<a id="pilot-revocation-confirmed"></a>

### Rozbalovací karta a vypnutí – živá akceptace

Vlastník potvrdil celý blok: rozbalení a zachování voleb bez další publikace,
ruční vypnutí přes TestAdmin a uzamčení formuláře TestBusiness se zachováním C.
Čtecí kontrola 2026-12-05T22:25:17.180Z v shoutout-dev-46c81 ověřila
neaktivní nárok revize2. Audit 641b66e32baae13982a14d0f6f2bb5c2cb4ec87d0996b67a39a36c1e42b8e7b3
zachycuje it_admin, true → false; předchozí aktivační audit zůstává zachovaný.

C je nadále active, přesně72 hodin, highlighted/spotlight/extended true,
publicUntil1796763129232; archiv a původní createShout potvrzení zůstaly.
A/B mají původních48 hodin bez propagace. Původních13 Shoutů má nezměněná
kontrolovaná autorská/expirační/promo metadata. Kontrola neměla žádné cloudové
zápisy; nový Shout ani účet nevznikl. Zbývá vlastní smazání přesně A/B/C
přes běžného klienta a ověření historie, archivu a potvrzení operací.
Celé MVP-18 zůstává otevřené; váhy a dokončení širších kritérií se nemění.

<a id="dev-pilot-complete"></a>

### DEV pilot a vlastní úklid dokončené – 5. prosince 2026

Vlastník potvrdil smazání přesně A/B/C a jejich přesun do Expirovaných pouze
ke čtení; jediný původní aktivní „Promo carusel“ ponechal. Čtecí ověření
2026-12-05T22:35:38.020Z v shoutout-dev-46c81 potvrdilo:

- A/B/C status deleted, zachovaný obsahový thread i archiv; žádný čtvrtý Shout.
- Každé vlastní smazání má právě jedno potvrzení deleteShout od skutečného
  autora a konec přesně createdAt +7 dní. Původní createShout potvrzení mají
  stejné termíny jako před úklidem.
- publicUntil skončil vlastním odstraněním, historyUntil = publicUntil +7 dní
  a retainUntil = historyUntil +60 dní. Původní publikační délky48/48/72 hodin
  a původní volby se v metadatech nepřepisovaly.
- Oba audity TestAdmin i jejich potvrzení setBusinessPremium zůstaly;
  nárok je neaktivní revize2, bez resetu nebo opětovného udělení.
- Původní propagace 8de3d02bd61fde4129b1bc5ffc65ee931b8ed95fc46946da257313f12f96887d
  je active s nezměněným koncem1796560192979. Obě omezené inventurní query
  a slotový dokument potvrdily jedinou aktivní propagaci/jedno obsazené místo.
- Původních13 Shoutů má nezměněná kontrolovaná autorská/expirační/promo metadata.
  Kontrola nezapsala nic do cloudu, nevytvořila účet ani obsah.

| Test | Autor mazání | Potvrzení deleteShout |
|---|---|---|
| A | Ja0aoV18a7alFad5wLJlnPCSBVF3 | c2144a2b48a32f44226ea8981a27083e80e5d1fcb34283adcbf26f2cd5c8fcdc |
| B | it_business | 4dd173867f5e3e86d3375c93d9d730de1751360cf75c4fb9e13b03dd827cc90c |
| C | it_business | 868e584f1bfa2f88815e90392064a52945bde7fa20b95d97976addac79a7e43c |

Pevných48 hodin, aktivace/deaktivace, prémiová72h publikace, společná propagace,
rozbalovací karta a horní náhled vlastní publikace mají automatické ověření
i klientskou DEV akceptaci. Pro tento dílčí pilot nezbývá další ruční test.
Runtime Functions598b87f a webbbe4b37 se touto dokumentací znovu nenasazují.
Další krok je souhrnná Business regrese a kontrola širších kritérií MVP-18;
celý milník, produkční aktivace i startovní brána zůstávají otevřené.
Stávající váhy ani dokončení širších podúseků se tímto dílčím výsledkem nemění.
