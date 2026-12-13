# Místní pojistka jedné Business identity

Rozsah schválil vlastník7.12.2026 podle [návrhu](../reference/BUSINESS_VERIFICATION.md#identity-local-proposal).
Původní rozsah byl pouze místní implementace a emulátor, výchozí vypnuto. Nejde o právní ověření firmy,
nasazení, migraci ani uzavření MVP-18. Odložený [pobočkový pilot](BUSINESS_BRANCH_PREMIUM.md#branch-pilot-deferred)
zůstává nezávislý a beze změny.

**Následný stav13.12.:** [DEV převzetí, audit a aktivace jsou dokončené](BUSINESS_IDENTITY_DEV_ROLLOUT.md#dev-result).
Pobočkové piloty již mají vlastní uzavřenou akceptaci. Otevřený zůstává
společný klientský pilot identity a návratu; tento dokument zachovává původní kontrakt.

## Kontrakt a atomická cesta

`functions/business_identity.js` odvozuje klíč ze schématu, projektu, země a
registračního čísla. Normalizace odpovídá registraci: odstraní bílé znaky a
převede číslo na velká písmena. Počáteční nuly a interpunkce zůstanou.
Neplatné/neprokazatelné vstupy skončí odmítnutím. Historické žádosti se
nepřepisují; normalizuje se nový profil a opravené nové podání v zapnuté cestě.

Nově schválený profil používá dokument `businessIdentityClaims/{sha256}` formátu1: schemaVersion,
userId, přesný Firestore applicationCreateTime, doložený Auth authCreatedAt a
createdAt. Neobsahuje kopii názvu, adresy, e-mailu nebo registračního čísla.
Výslovně převzaté dva legacy DEV profily nyní mají formát2 s neměnným
`adoption` dokladem původu, přesnou inkarnací a současným časem převzetí;
[kontrakt a důkazy](BUSINESS_IDENTITY_DEV_ROLLOUT.md#dev-result). Ani tento
doklad neobsahuje kontakty nebo odhadnuté staré schválení.
Přímé čtení, seznam i zápisy jsou zakázané všem klientským rolím včetně admina.
Serverové SDK pracuje až po existujících Auth/App Check/role kontrolách.
Business profil nese identityBinding s klíčem a původem; jeho běžní oprávnění
čtenáři jej mohou vidět, ale klient jej nesmí přepisovat.

Schválení vytvoří claim, roli, profil, první pobočku, audit a sedmidenní potvrzení
v jedné transakci. Dva současní žadatelé stejné firmy nemohou oba uspět.
Čekající/zamítnutá žádost nic nerezervuje. Pozastavení vazbu ponechá;
reaktivace ověří stejný claim i inkarnaci. Chybějící či neprokazatelná vazba se
nedoplní odhadem. Fakturační úprava nemění oficiální identitu.

Kolize vrací pouze `failed-precondition / business-identity-in-use`, bez cizího
UID nebo jiných údajů. Žádost zůstane beze změny. Adminský dialog má konkrétní
hlášku v10 jazycích; jednoznačné odmítnutí uvolní pending pokus a zachová jeho
vyplněné hodnoty. Nejasný výsledek dál používá původní neměnný požadavek.

## Inkarnace, opakování a konečný úklid

Business schválení může předcházet běžnému users profilu. Proto se nepoužívá
jen UID ani jeho neexistující createTime, ale přesná inkarnace žádosti a
doložený vznik Auth účtu. Nové potvrzení nese cílovou inkarnaci; nemůže potvrdit
nově vytvořenou žádost pod stejným UID. Replay historického úspěchu nikdy
nevytváří nový claim. Nová cesta neprodlužuje7denní lhůtu potvrzení.

Vlastní smazání dál nejdřív uzavře účet. Claim zůstane do původního konečného
účtového purge, tedy60 dní od původní žádosti o smazání. Teprve existující
fencovaný journal odstraní přesný claim společně s kořenem Business profilu.
Čte jeho aktuální snapshot a porovnává vlastníka, původ i čas žádosti;
neodstraní později vytvořenou/revidovanou cizí vazbu. Claim se započítá do
počtu smazaných dokumentů. Číselné etapy starých jobů se neposunují.

Pád před transakcí ponechá oba dokumenty; úspěšný commit odstraní oba. Restart
po úspěchu je nevytvoří zpět. Chybějící/nahrazený claim nebo neprokazatelný
profil zastaví úklid k ručnímu dořešení. Nepoužívá se volné mazání dotazem
jen podle UID, které by mohlo zasáhnout jinou inkarnaci.

## Přepínače, kompatibilita a omezení

- Serverové `identityClaimsEnabled` v review má výchozífalse; wrapper jej
  nezapíná. Žádné prostředí/secret jej samo neaktivuje.
- Klientské `serverBusinessIdentityClaims` je nepřítomné, tedyfalse,
  v obou konfiguracích i sestavovacích profilech. Případnátrue vyžaduje DEV,
  spravované Business review a App Check; nejde o zapnutí serverové pojistky.
- Purge má samostatné `businessIdentityEnabled:false`. I vypnutý nový worker
  se při nalezení svázaného profilu zastaví, místo aby zanechal claim bez
  profilu. Při budoucí aktivaci musí být cleanup zapojený a zůstat kompatibilní
  při návratu. Staré binární writery/workery tuto ochranu nemají a nejsou
  bezpečným návratem po aktivaci; živý návrh musí doložit jejich doběhnutí.
- Vypnutá review cesta zachovává dosavadní kontrakt. Sama nezaručuje
  jedinečnost proti historickým profilům; ani novou cestu nelze živě zapnout
  před inventurou/převodem starých profilů a uzavřením starých writerů.
- Kontrola návazností7.12.2026 zahrnula také privilegovaný CLI vstup
  tools/activate_business_application.mjs a jeho tools/business_activation.mjs.
  Dnešní klientská Rules brána sama nezastavuje tento Admin SDK writer.
  Před budoucí aktivací je nutné jej zapojit do stejné spravované cesty nebo
  pro novou fázi výslovně uzavřít. V tomto místním balíku nebyl spuštěn ani změněn;
  samotná existence klientských Rules se nevydává za jeho automatickou ochranu.
- `auditBusinessIdentities` je čistý místní pomocník pro syntetické stránky
  nejvýše50 zdrojů. Stav přenáší hashované skupiny mezi stránkami, takže
  kolize na jejich hranici nezmizí. Výsledek bez explicitního dokončení
  není ready. Neznámý původ a legacy profil bez vazby vyžadují dořešení;
  helper nemá cloudový adaptér ani právo něco přidělit.

Změna identity, spor, převod firmy, odstranění role a následné přidělení
jinému subjektu zde nejsou nové automatické cesty. Vyžadují konkrétní návrh
před živou aktivací. ARES/VIES, Phone Auth, Stripe, nové role, kvóty, retence,
provider volání a živé indexové změny nejsou součástí tohoto balíku.

## Měření a ověření

Test `new claim adds one point read/write` instrumentuje skutečný emulátorový
transakční adaptér. Bez konfliktu schválení přidá **1 bodové čtení +1 zápis**;
replay přidá0/0, pozastavení i reaktivace po1 čtení/0 zápisech. Konečné
odstranění profilu přidá1 čtení +1 delete stejného claimu. Retry může operace
zopakovat; nejde o měření cloudové latence, přenosu ani fakturované ceny.
Žádný další celoplošný dotaz, plánovač nebo kopie obsahu nepřibývá.

Zdroje důkazů:

- [Server a syntetický audit](../../functions/business_identity.js),
  [jednotkové regrese](../../functions/business_identity.test.js).
- [Emulátorové souběhy, rollback, replay, inkarnace, měření a60denní purge](../../functions/business_identity.integration.test.js).
- [Existující purge regrese](../../functions/account_purge.integration.test.js),
  [Rules všech rolí](../../tools/rules/business_authority.integration.test.mjs).
- [Klient, deset jazyků, oba motivy, mobilní velké písmo](../../test/business_identity_test.dart),
  [validace konfigurace](../../tools/web_environment.test.mjs).

Místně prošlo62/62 emulátorových testů (nová identita, původní review, Rules
a původní účtový purge),3/3 jednotkové testy identity,38/38 nástrojových
konfiguračních testů a42/42 klientských testů. Nová mobilní regrese zahrnuje
10 jazyků ×2 motivy, šířku320 a dvojnásobné písmo. Analyzátor, formát a ESLint
jsou čisté; kontrola dokumentace/stupnic prošla beze změny vah.
První emulátorový pokus odhalil příliš dlouhý syntetický vstup v testu;
po opravě fixture prošel celý uvedený společný průchod. Analýza odhalila
chybějící závorky v testu, po doplnění je čistá. Nejde o zamaskované výpadky
ani o změnu produktových pravidel.

Zdroj **f60f9d6794691255432afb6b10e35fdfe215c248** má úspěšné
[úplné CI47858789095](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47858789095).
Obě úlohy verify/capacity-prepared skončily success; prošly klient,
prohlížeč, serverové/Rules a Business sady, původní retence, Storage i build webu.
Závěrečný stav byl ověřen proti přesnému SHA, bez opakování neúspěšného CI.
Žádné nasazení, skutečné
identifikátory, živá inventura, provider volání ani Auth zápisy neproběhly.
Další návrh má určit ruční řešení sporů a oprav oficiální identity,
teprve potom konkrétní inventuru/migraci a bezpečnou aktivaci/kompatibilní
návrat. Žádný z těchto živých kroků nynější souhlas nepokrývá.

<a id="identity-followup-proposal"></a>

## Navazující společný balík – schválený7.12.2026

Vlastník požádal o pokračování až ke společným ručním testům. Následující
rozsah byl konkrétně schválený7.12.2026. [Implementace a ověření](BUSINESS_IDENTITY_CORRECTIONS.md)
oddělují místní opravy/převzetí od budoucího živého přechodu. Čtecí inventura
DEV je schválená až po úspěšném úplném CI přesného zdroje, bez živých zápisů.

1. Připravit opravu oficiálního názvu, země a registračního čísla **téhož**
   Business účtu pouze adminem/ownerem s povinným důvodem. Atomicky ověřit
   původ, revizi i dostupnost nové identity a vyměnit vazbu; kolize nezmění nic.
   Vlastník si tuto pravomoc běžným profile update nezíská.
2. Zachovat původní žádost a historii obsahu, veřejný název, firemní údaje,
   pobočky a prémium. Návrat či reaktivace nesmějí opravu přepsat starými údaji
   původní žádosti. Audit a potvrzení použijí dosavadní účtové vazby a lhůty,
   nikoli nový nezávislý archiv s jinou retencí.
3. Pro kolize použít současné zamítnutí/pozastavení a ruční dořešení.
   Nepřevádět účty, obsah, role ani předplatné automaticky podle prvního
   žadatele či shodného čísla. Tento návrh nezavádí právní ověření vlastnictví.
4. Připravit obnovitelné **místní** převzetí pouze doložených starých profilů,
   plán, kontrolu inkarnací a současných hodnot, audit, opakování a návrat.
   Neznámý původ/kolize se zastaví. Zahrnout také starý privilegovaný CLI writer;
   samotné klientské Rules jeho zápis neomezují.
5. Klienta a související wrappery připravit za vypnutými volbami, včetně
   překladů a přístupnosti. Ověřit souběh opravy, schválení, reaktivace, odebrání
   role a účtového úklidu; ztracenou odpověď, restart i stejné původní požadavky.
   Zahrnout dokumentaci, evidenci, commit/push a společné úplné CI.
6. Až po schválení a úspěchu přesného zdroje provést pouze čtecí inventuru
   DEV shoutout-dev-46c81 a předložit konkrétní živý přechod. Žádné nasazení,
   živé zápisy, nové Auth účty, registry, secrets, nové role/kvóty/retence nebo
   změna prostředků nejsou tímto navrhovaným místním balíkem povolené.

Ruční pobočkový pilot zůstává odložený a nebyl restartován. Automatické regrese
se provedou během implementace; společné ruční průchody přijdou až po příslušné
přípravě a schválení živého přechodu. Dokud nejsou vyřešené tyto rozsahy,
nelze tvrdit, že na celém Business milníku zbývají pouze ruční testy.
