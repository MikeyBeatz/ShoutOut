# Bezplatný Business a ruční prémium po pobočkách

## Aktuální doplnění – 12. prosince 2026

<a id="branch-pilot-complete"></a>

**Vymezený A/B pilot prémia je dokončený.** Vlastník potvrdil po vypnutí
zašedlé prémiové funkce a pevných48 hodin u Ústí i Litoměřic. Oba vlastní
Shouty smazal a potvrdil jejich umístění v Expirovaných. Čtecí transakce
12.12. ve21:01 UTC doložila oba zdroje jako deleted, zachovaná původní těla
archivu a vazby/hashe, sedmidenní vlastní historii a dalších60 dní neveřejné
retence. Původní createdAt/expiresAt se nezměnily. Každý Shout má po jednom
potvrzení vytvoření i smazání s původními7 dny; žádné potvrzení se nepřepsalo.
Prázdný promo registr společný writer odstranil, aktivní propagace jsou0.
Souhrnný publikační čítač zůstal2 s původním lastAt, tedy bez resetu po mazání.
Ústí zůstává bez prémia/revize2, Litoměřice bez nároku/revize0.
Ověření mělo0 cloudových zápisů/0 Auth volání; místní důkaz je
`build/branch-premium/pilot-cleanup-check.json`.

Tento výsledek uzavírá publikace na 48 a 72 hodin, nárok konkrétní pobočky,
jeho odebrání, zamčený formulář a vlastní úklid A/B. Následně proběhl
[samostatný pilot nezávislých kvót C/D/E](BUSINESS_BRANCH_PUBLICATION_LIMITS.md#functional-pilot-complete)
i [ověření identity firmy](BUSINESS_IDENTITY_DEV_ROLLOUT.md#client-pilot-complete).
Zbývá společná regrese a produkční přijetí. Záznamy níže popisují mezistavy pilotu.

<a id="branch-pilot-grant-disabled"></a>

**Vypnutí potvrzené klientem i serverem:** TestAdmin (administrator/level5)
vypnul pouze Ústí na active=false/revizi2. Čtecí transakce 12.12. ve20:54 UTC
ověřila skutečného aktéra, odpovídající atomický audit a potvrzení operace
s původní sedmidenní lhůtou a přesnými inkarnacemi obou rodičů. Litoměřice
zůstaly bez nároku/revize0, starý globální nárok neaktivní/revize2. A/B jsou
stále active; délky48h/72h, původní expirace i promo příznaky se nezměnily.
Ověření mělo0 cloudových zápisů a0 Auth volání; místní důkaz je
`build/branch-premium/pilot-disable-check.json`. Předchozí kontrola níže
zachovává stav před rozhodnutím. Zbývá uživatelská kontrola zamčené karty pro
obě pobočky a dostupnosti B; po úspěchu vlastní smazání přesně A/B do historie.

Čerstvá čtecí kontrola 12.12. ve20:27 UTC potvrdila aktivní TestBusiness:
Ústí active/revize1, Litoměřice bez nároku/revize0; A je active48h bez propagace,
B active72h s oběma promo příznaky. Kontrola neměla cloudové/Auth zápisy.
Tehdejším dalším schváleným krokem bylo vypnutí pouze Ústí přes TestAdmin;
jeho úspěch a zbývající kontrola/úklid jsou doložené výše. Novou publikaci
bez dalšího vymezení fixture neprovádět.

[Nezávislé publikační limity jsou vydané v DEV](BUSINESS_BRANCH_PUBLICATION_LIMITS.md#dev-result):
každá pobočka má50/24h a2 minuty, promo místa jsou dál společná pro firmu.
Prémium tento limit nemění. A48h v Litoměřicích i B72h s propagací v Ústí
už vlastník publikoval a server potvrdil. Vznikly za původní společné kvóty;
novou nezávislost nevydáváme za jejich živou akceptaci. Zbývá společný
klientský závěr, vypnutí Ústí a vlastní smazání A/B do historie. Další fixture
se bez konkrétního rozšíření původního limitu2 nezakládají.
Následující časově označené etapy zachovávají původní přípravu a důkazy.

## Rozhodnutí vlastníka – 6. prosince 2026

Vlastník potvrdil přechod už pro MVP odpovědí na
call_8d9743beec83400e9c9e9553c06fb029. Prémium zatím zapíná administrátor
jednotlivým pobočkám. Následně v call_8daed5278f5e45bd8074d6335b379372
výslovně sjednotil publikační limity na50 Shoutů za24 hodin a odstup2 minuty.
Jde o místní přípravu nového kontraktu, nikoli souhlas s převodem živých
nároků nebo aktivací plateb. Duplicity firem, spory a opravy identity firmy
z předchozího návrhu tím schválené nejsou a zůstávají samostatně otevřené.

Navazující odpovědí na call_1fb82f3aeafe45d5aa01297e3af2cd35 vlastník schválil
společný commit/push a úplné CI tohoto balíku, poté pouze čtecí inventuru
shoutout-dev-46c81 pro přesný živý návrh. Nejde o schválení nasazení,
změn nároků/dat nebo nových účtů/Stripe. Nové přepínače zůstanou vypnuté.

## Produktový kontrakt

- Základní Business účet je zdarma. Bez prémia publikuje na pevných48 hodin;
  ponechává si vlastní logo a správu/výběr pobočky. Přihlašovací role se nemění.
- Prémium se vztahuje pouze ke konkrétní pobočce stejného Business účtu.
  Jedna firma může mít nárok pro Ústí, Litoměřice nebo obě pobočky nezávisle.
- Administrátor/owner podle dosavadních oprávnění ručně zapne či vypne nárok
  příslušné pobočky, s kontrolou revize, auditem a7denním potvrzením operace.
  Schválení firmy ani založení další pobočky nic automaticky neodemykají.
- Prémium odemyká dosavadní dvě volby: celkem3–7 dní a společné zvýraznění
  ve feedu i carousel. Bez nároku je karta sbalená, viditelná a neaktivní.
- Formulář má pořadí Nadpis → Text → Kategorie → Výběr pobočky → Prémiové
  funkce. Při změně pobočky se vyčistí jen prémiové volby, nikoli text nebo
  kategorie. Další nárok musí být načtený pro nově vybranou pobočku.
- Každá pobočka má vlastních50 Shoutů za24 hodin a odstup alespoň2 minuty.
  Prémium tento limit nezvyšuje; jiná pobočka její limit nečerpá. Zachovává
  se24h počítací okno, nikoli reset o půlnoci. Dosavadní publikace se při
  přechodu započítají a čítače se nenulují. Běžný účet má50/24h a2 minuty.
- Dvě současná propagační místa zůstávají společná pro celou firmu.
  Předplatné další pobočky místo nepřidává; prodloužení samo místo nebere.
- Odebrání nároku nekrátí již publikovaný obsah. Pozastavená firma nebo
  neaktivní/smazaná pobočka dál nesmí nově publikovat podle stávajících kontrol.

## Místní datový a serverový kontrakt

Připravená cesta businessProfiles/{uid}/locations/{locationId}/entitlements/premium:
schemaVersion1, userId, businessLocationId, active:boolean, revision,
updatedAt:Timestamp, profileCreateTime:Timestamp a locationCreateTime:Timestamp.
Chybějící dokument znamená neaktivní nárok/revize0. Poškozený dokument použití
odmítne. Obě inkarnace rodičů se kontrolují serverem; nárok nelze zdědit
náhradou Business profilu ani novou pobočkou pod stejným ID.

setBusinessPremium přijme nový businessLocationId pouze v nově povolené fázi.
Audit action setBranchPremium zůstává v businessActivationAudits s původními
applicationId/administratorId vazbami a přidává jen ID pobočky. Potvrzení dál
používá původní action setBusinessPremium a retenci7 dní; původní cleanup jej
již zná. Opakování vrací původní výsledek, nikdy znovu nezapíná mezitím odebraný
nárok. Nejasný klientský výsledek drží původní payload a klíč; nelze jej
omylem zopakovat jako rozhodnutí o jiné pobočce.

createShout ve stejném transakčním kroku načte profil, pobočku a pouze její
nárok. Změna role, smazání účtu, odebrání nároku a deaktivace pobočky tak
nemohou obejít kontrolu při publikaci. Bezplatná48h publikace nárok nečte.
Původní payloady/otisky a úspěšná potvrzení publikací zůstávají platné.

Původní businessProfiles/{uid}/entitlements/premium se nemaže ani automaticky
nekopíruje na pobočky. Nová aktivní cesta jej pro nové publikace ignoruje.
Dosavadní účtový purge prochází celý Business podstrom obnovitelným žurnálem,
včetně chybějících mezilehlých rodičů. Nové nároky nepotřebují další retenční
job, index, časovač nebo změnu lhůt. Audit/potvrzení používají již uklízené vazby.

## Vypnutá příprava a kompatibilita

SHOUTOUT_BUSINESS_BRANCH_PREMIUM_PHASE má výchozí off. Nový klientský
serverBusinessBranchPremium je také výchozí false; config/dev.json a vydaná
konfigurace se nemění. Kandidátní Rules jsou v běžném zdroji zavřené.
Budoucí aktivovaný kandidát dovolí pouze přesný get vlastníkovi a adminovi/ownerovi;
list, create, update a delete nároku zůstanou pro všechny klienty zakázané.

Nový klient posílá publicationPolicyVersion3. Compatibility přijímá V3
s pobočkovou kontrolou; původní V2 klienty před aktivací nepřepíná. Active
vynutí pobočkový nárok a společné limity i pro nové požadavky starších klientů.
Rollback zachová pobočkovou autoritu, V3 i nové limity. Návrat na původní
server bez této kontroly po aktivaci není bezpečný a není navrženou cestou.
Původní otevřený klient může do obnovení ukazovat starý účtový nárok,
ale nesmí tím získat serverové oprávnění pro nezaplacenou pobočku.

Živý přechod musí předem inventarizovat dosavadní nároky a pobočky bez
automatického rozšíření oprávnění. Potřebuje přesný aktivační zdroj/úplné CI,
kompatibilní Functions, cílený kandidát Rules a web, včetně ověření starého
klienta a návratu. Nynější souhlas nepovoluje nové živé fixture, nároky,
konfiguraci, Stripe účet/klíče, nasazení nebo produkci/main.

## Ověření a další krok

Připravené testy pokrývají oddělení dvou poboček, absenci globálního fallbacku,
obě inkarnace, souběh rozhodnutí a revokace/publikování, opakování a expiraci
potvrzení, společné limity a promo writer, atomický audit i účtový purge.
Klientská sada ověřuje pozdní streamy, přepnutí účtu/pobočky, nejasný výsledek,
neaktivní kartu a deset jazyků/oba motivy. Skutečné konečné výsledky se doplní
po dokončení kontrol; připravené testy samy nejsou důkaz úspěchu nebo nasazení.

<a id="local-results"></a>

### Doložené místní výsledky

- Celá Flutter sada před závěrečnou opravou obnovení panelů administrace:797
  úspěšných testů. Konečná cílená sada prémia/Business:29, včetně nové regrese,
  která po dokončení žádosti pobočky A znovu povolí pobočku B bez zavření dialogu.
- Konečná emulátorová sada prémia a Business Rules:27/27, žádný skip.
  Starší společný běh měl47/49; dvě chybná očekávání (nově platná V3 a kód
  chybějícího App Check) byla opravená a příslušné sady znovu spuštěné.
- Účtový purge v prvním společném emulátorovém běhu:25/25, včetně nároků
  zanořených pod pobočkou i chybějícím rodičem a zachování cizí firmy.
- Funkční unit sada:297 pass /1 048 integračních skip. Tyto skipy se nevydávají
  za emulátorové ověření; konkrétní emulátorové průchody jsou oddělené výše.
- Konfigurace/webové prostředí a dosavadní premium/promo operátory:50/50.
  První průchod měl49/50 kvůli příliš širokému tvrzení o absenci všech
  entitlement cest v historickém kandidátu. Konečný test rozlišuje původní
  účtový blok a novou výchozí zavřenou pobočkovou cestu.
- Analýza a Functions lint bez nálezu. Jazykový audit:176 souborů,
  deset jazyků,790 společných/486 doplňkových klíčů, žádný nález.
- Release JavaScript web kandidát s pobočkovým přepínačem prošel sestavením
  v build/branch-premium/web-candidate. Wasm dry-run hlásí dosavadní
  nepodporované webové interopy; nejde o ověřený Wasm build. Kandidát nebyl spuštěn
  proti živým datům, nemá vydávací manifest a není určený k přímému nasazení.

Protokoly jsou v ignorovaném build/branch-premium. Připravený kód a výsledky
lokálních kontrol nejsou úplné CI přesného commitu ani skutečné DEV nasazení.

Po místním ověření připravit jeden konkrétní DEV přechod a společný klientský
pilot na dvou pobočkách. Ruční test patří až na konec. Další pravidla Business
identity ani placené funkce se do tohoto balíku automaticky nepřidávají.

<a id="ci-inventory-results"></a>

## Úplné CI a čtecí inventura – dokončené

Zdroj **2c079c1c538290b445c55c64e455f411bc71317a** je commitnutý a pushnutý
ve feature/business-branch-premium. [Úplné CI47666773692](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47666773692)
skončilo success v obou jobech:798 klientských testů,56 Business/Rules,
156 retenčních a17 Storage, ostatní povinné sady i webový build prošly.
Závěrečná místní administrátorská regrese má29 úspěšných testů a čistou analýzu.

Teprve po úspěchu přesného CI proběhla schválená inventura pouze GET požadavky
do shoutout-dev-46c81. Metadata byla ověřená6.12.2026 v17:00 SEČ, doplnění
starého promo formátu v17:02 SEČ. Celkem45 čtecích API požadavků,0 Firestore
zápisů,0 Firebase Auth dotazů,0 čtení Secret Manageru. Nečetly se texty Shoutů,
kontaktní e-maily ani telefony uživatelů nebo hodnoty secrets. Projekce nároků nezkoumala další
nevybraná pole dokumentů a není potvrzením úplného schématu případné migrace.

| Oblast | Zjištěný stav |
|---|---|
| Databáze |(default), FIRESTORE_NATIVE, STANDARD, europe-west3 |
| Business metadata |2 profily,3 pobočky; žádný aktivní globální nárok, žádný pobočkový dokument nároku |
| TestBusiness |Aktivní Business role/profil; dvě aktivní nesmazané pobočky s platným mapovým bodem: Ústí a Test Business Litoměřice |
| Dosavadní globální nárok TestBusiness |Neaktivní, revize2; zůstává beze změny |
| Další Business profil |Původní MVP Business 926a31d2, jedna pobočka; beze změny. Stav jeho Auth inventura neověřovala. |
| Promo obsazenost |0 způsobilých aktuálních propagací; prověřené oba boolean příznaky i starý businessPromotion,16 metadata dokumentů Shoutů |
| Žádosti |Dva načtené Business záznamy ve stavu active; ostatní typy žádostí nebyly tímto auditem ověřované ani měněné |
| Hosting |360471ea8ae4e014, stále web4d8d733 |
| Functions /joby |37 ACTIVE /2 původní plánovače |
| Firestore /Storage Rules |606a325f-5245-414e-9172-d1bee8f6df79 /012b8e9c-e015-4a63-afac-fe092766a520 |
| Vydaná cesta |createShout a setBusinessPremium: účtové premium active, pobočkové off |

Vydané Rules přesně souhlasí s aktivním kandidátem rodičovského zdroje.
SHA256 původních Rules4952d4afb2a6d38875ab1df44f267404a712acd7574dd884decaf7cfe6b792a5;
navržený pobočkový kandidát97c9aab91f9256be607efece72cec1a110d9eedaa49ccc161833a6907a44877f.
Lokální inventura build/branch-premium/inventory.json má
SHA256 e891ea0147e129e39bb9d2f996710e7dcc08ef09ce78aabd1c9e489afd92b103.
Tento doklad nezakládá oprávnění k zápisům a před živým přechodem se musí
znovu ověřit aktuální stav. Neběžel backfill, nasazení ani úklid původního obsahu.

<a id="dev-transition-proposal"></a>

## Společný DEV přechod – schválený

Následující návrh přesahuje dokončený místní balík a čtecí inventuru. Zahrnuje
přípravu chráněného nasazovacího/pilotního postupu s manifestem, digestem,
přesným čistým zdrojem a úspěšným úplným CI potřebných kompatibilních a
aktivačních zdrojů. Nové zdrojové a lokální testovací kroky spojit před pushem;
ruční kontrola až po automatickém ověření. Vlastník6.12.2026 výslovně schválil
celý DEV přechod a pilot; rutinní kroky tohoto rozsahu znovu neschvalovat.

1. Čerstvě ověřit projekt a původní metadata, nároky, inkarnace poboček,
   obsazenost propagací a dostupnou publikační kvótu. Pokud přibude aktivní
   globální nebo pobočkový nárok, nestanovovat mapování automaticky a přechod
   zastavit k upřesnění. Žádné původní nároky nekopírovat ani nemazat.
2. Pouze v shoutout-dev-46c81 aktualizovat dvě stávající Functions:
   createShout a setBusinessPremium. Zachovat Node22, europe-west3, CPU1,
   RAM256MiB, min0/max1, concurrency1 a timeout15s, původní IAM a secrets.
   Připravit compatibility/active/rollback za původními vypnutými přepínači;
   doložit doběhnutí starých volání před ostrým přepnutím.
3. Vydat úzký pobočkový kandidát Firestore Rules a DEV web s příslušnou volbou.
   Jednotný limit50/24h a2 minuty uplatnit i na nové požadavky starých klientů,
   zachovat jejich již úspěšná potvrzení a původní čítače bez resetu.
   CleanupOperationReceipts ani účtové workery aktualizovat netřeba: stejná
   action setBusinessPremium a stávající průchod podstromu už nové záznamy uklidí.
   Žádné nové Functions, indexy, TTL nebo plánovače.
4. Pilot pouze na existujícím TestBusiness a jeho dvou nynějších pobočkách:
   v Ústí ručně zapnout nárok přes TestAdmin; Litoměřice ponechat bez nároku.
   Založit nejvýše dva nové syntetické Shouty běžným klientem: Litoměřice48h
   bez propagace a Ústí72h se společnou propagací. Mezi nimi jednou ověřit
   odmítnutí kvůli2min odstupu a po jeho uplynutí opakovat původní žádost,
   bez vzniku třetího Shoutu. Žádné další Auth účty ani pobočky.
5. Ověřit volby a pořadí formuláře, oddělení nároků, skutečné přiřazení poboček,
   časy, audit a standardní navýšení kvóty. Ověřit kompatibilní návrat,
   ve kterém zůstává pobočková autorita zachovaná, a návrat aktivního webu.
   Starý4d8d733 web je určený pro kontrolu běžného feedu/detailu, nikoli pro
   správu nového pobočkového prémia. Kvůli návratu neobnovovat globální autoritu.
6. Ústecký testovací nárok vypnout a zachovat jeho revizi/audit. Publikovaný
   72h Shout má ponechat původní volby do vlastního smazání. Uživatel pak smaže
   pouze oba nové Shouty; historii, archiv a technická potvrzení ponechat
   původním lhůtám. Dosavadní globální nárok revize2, původní obsah,
   jiné profily/žádosti i kvóty zachovat. Nevytvářet Stripe účet, klíče ani platby.

Před každou živou etapou prokázat přesný cíl a artefakt, poté veřejné hashe,
Auth/App Check ochrany, změněné dvě Functions a zachovaných35 ostatních,
Storage Rules a oba joby. Čtecí inventura není důkaz nově vydaného kódu.
Produkce, main, role, retenční lhůty, globální App Check a odložené kapacitní
testování zůstávají mimo tento návrh. Další podmínky Business identity se tím nezavádějí.

<a id="dev-preparation"></a>

## Příprava chráněného přechodu

tools/business_branch_premium_dev.mjs připravuje oddělené artefakty pouze
createShout a setBusinessPremium pro compatibility/active/rollback. Manifest
váže úplný zdroj, čistotu, digest čerstvého cloudového snímku, skutečný graf
serverových modulů a jejich hashe, původní prostředí i úzké Rules.
assertBranchPremiumArtifact vyžaduje konkrétní digest a úspěšné úplné CI
přesného commitu. Sám nepovoluje implicitní nasazení ani zápisy do databáze.

Rozšířený společný prover zachovává dosavadní účtovou variantu a v režimu
branch odmítne přidání Function, změnu cleanupOperationReceipts, ostatních
Functions, prostředků, IAM, secrets, plánovačů, Storage Rules či Hostingu.
Původní účtový přepínač musí zůstat active; mění se pouze pobočková fáze.
Prover čte skutečný vydaný zdrojový ZIP, HTTP vstupní bod a nepřihlášené401,
Cloud Run revize a jejich doložené vyřazení. Před vydáním webu ověřit active
backend a vydané Rules; běžný Hosting skript sám tuto vazbu nevynucuje.

Aktivační webový profil zapíná pobočkovou volbu pouze při výslovném DEV
archive buildu; syrové config/dev.json a ostatní prostředí zůstávají vypnuté.
Rollback serveru dál vynucuje pobočkovou autoritu. Starší web slouží pouze
kontrole běžného feedu/detailu, nikoli nových nároků.

Čtecí preflight je omezený na50 profilů/poboček, kontroluje inkarnace,
neaktivní původní nároky, oba pilotní rodiče a dostupnost účtu. Nevytváří
účty, nevypisuje kontakty, nečte secrets a nic nezapisuje. Pilotní manifest
vznikne až při dostupném klientu z nejvýše5 minut starého preflightu.
Vymezuje dva nové Shouty: MVP branch A/B a krátký SHA zdroje, první v
Litoměřicích48h bez propagace, druhý v Ústí72h s oběma promo příznaky.
Ověření kontroluje přesná ID poboček, autora, počty, časy a odstup120s.
Odmítnutí/opakování stejného požadavku, audit nároku, čítače a vlastní
smazání se doloží samostatnými skutečnými potvrzeními; správné dva výsledné
dokumenty samotné nejsou důkazem neúspěšného pokusu ani jeho identity.

Nové regresní kontroly jsou součástí existujících CI sad nástrojů a webového
prostředí. Místní společná sada má56 úspěšných testů (přechod účtu/pobočky,
promo, revize a webový profil), serverový lint a kontrola dokumentace prošly.
Tato příprava sama nedokládá skutečné nasazení ani živou akceptaci.

<a id="dev-result"></a>

## DEV přechod – nasazený a automaticky ověřený

Zdroj **e48e30e443216e3cb1bcdbc9d21db12504298997** má úspěšné
[úplné CI47673478900](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47673478900).
První pokus zastavila kolize pevného místního portu49328 v nezměněném B4
Chrome testu (EADDRINUSE). Stejná sada prošla místně14/14 včetně skutečného
Chrome; opakovaný hlavní CI job stejného nezměněného commitu prošel celý.
Podmínky testů se neoslabovaly. Business/Rules56, retenční156 a Storage17
testů prošlo; nové operátorové regrese i závěrečný webový build jsou zelené.

Teprve potom se v shoutout-dev-46c81 znovu ověřila původní metadata a vznikly
artefakty se skutečným prostředím a přesnými digesty. Proběhly compatibility,
active, kompatibilní rollback a návrat active; v každé fázi byly prokázané
skutečné zdrojové ZIPy obou Functions a401 obou nepřihlášených POST.
Cloud Run v každém kroku potvrdil100% provozu na nové revizi a RETIRED
infrastrukturu všech předchozích revizí. Není to závěr z uplynutého času.

| Skutečný cíl /oblast | Konečný stav |
|---|---|
| Projekt a Hosting site |shoutout-dev-46c81 |
| Web /Hosting verze |e48e30e /0bac1e9d45633de6 |
| createShout |createshout-00017-sis, pobočková fáze active |
| setBusinessPremium |setbusinesspremium-00006-maf, pobočková fáze active |
| Prostředky obou |Node22, europe-west3, CPU1,256MiB, min0/max1, concurrency1,15s |
| Firestore Rules |5ac7951b-233d-4837-bccb-d0c1ca59d750, přesný kandidát97c9aab9… |
| Storage Rules |012b8e9c-e015-4a63-afac-fe092766a520, zachované |
| Ostatní Functions /joby |35 Functions beze změny /2 původní joby beze změny |
| Veřejné soubory |68 hashů web.app a4 firebaseapp.com souhlasí |

Původní profilové a pobočkové inkarnace i nároky se porovnávaly s čerstvým
výchozím snímkem po každé serverové fázi. Globální nárok TestBusiness zůstal
neaktivní revize2, pobočkové nároky nevznikly. Žádné migrační či pilotní
obsahové zápisy, Auth účty, kvótové resety, indexové/TTL změny, secrets/IAM
nebo produkční zásahy nebyly provedené. Dva pilotní Shouty zatím neexistují.

Místní důkazy v build/branch-premium: release-ci.json/log, release-baseline.json,
release-preflight.json, manifesty tří fází, proof-compatibility/active/rollback/restored.json,
preflight-before/after soubory a web-proof.json. Obsahují technická metadata;
přihlašovací tokeny se do těchto manifestů neukládají. Lokální nasazovací
logy nejsou určené ke sdílení a nejsou součástí důkazového kontraktu.

**Zbývá společný živý pilot při dostupném klientu:** zapnutí pouze Ústí,
oddělení od Litoměřic,48h a72h publikace,2min odmítnutí/opakování stejné
žádosti, kontrola běžného feedu/detailu staršího webu a otevřeného klienta,
vypnutí nároku a vlastní smazání přesně dvou nových Shoutů. Automatické
ověření serverových návratových fází není živou akceptací těchto UI kroků.
První ruční krok: TestAdmin na aktuálním DEV webu, zatím nic nevytvářet.
MVP-18, celé MVP ani startovní brána se touto automatickou částí neuzavírají.

<a id="admin-branch-read-fix"></a>

## Nález pilotu – čtení seznamu poboček administrací

Vlastník při otevření TestBusiness i původní MVP Business nahlásil „Stav
prémia se nepodařilo načíst“. Reprodukce proti přesnému vydanému kandidátu
97c9aab9… potvrdila: owner/admin může číst jednotlivý dokument nároku, ale
nemůže načíst rodičovskou kolekci locations. Nový panel začíná právě tímto
neomezeným odběrem seznamu. Dosavadní regrese testovala pouze jednotlivé
nároky a tuto návaznost nepokryla. Nejde o chybějící grant nebo vadná data.
Skutečné DEV Rules5ac7951b… přesně odpovídají reprodukovanému kandidátu.
Diagnóza nezměnila zdroje, nároky ani živý obsah.

Vlastník výslovně schválil úzkou opravu a DEV ověření. Pouze při zapnuté
branchPremiumEnabled smí stávající eligibleAdministrator (level5/6) číst
get/list existujících údajů poboček pod existujícím businessProfiles rodičem.
Jde o celý dokument včetně dosavadní adresy a geografických údajů, nikoli
o novou projekci nebo veřejná data. Dosavadní přístup Business majitele a
všechny create/update/delete validátory zůstávají beze změny. Syrový zdroj
ponechává bránu vypnutou; nasazuje se pouze výslovný aktivní DEV kandidát.

Místní sada Business Rules prošla10/10 testy. Nová regrese opakuje skutečný
locations.snapshots() dotaz a navazující dokumentové odběry v obou firmách,
s existujícím i chybějícím nárokem. Ověřuje admin/ownera, vlastníka firmy a
cizí Business, vypnutou bránu, běžného uživatele/moderátora/seniora/anonymního,
neověřenou identitu, nepřijetí právní verze, odebranou roli, účtové mazání,
chybějícího rodiče, globální collectionGroup i přímé validní zápisy poboček.
Odmítnuté cizí zápisy a zachovaná vlastní editace byly ověřené, nejde o pouhý
test odmítnutí neplatného schématu. Tato úzká regrese nenahrazuje celou
bezpečnostní/startovní bránu projektu.

Zdroj **387f6419e6a51dac755735aaadd3318c1779b91f** je commitnutý/pushnutý
a má [úspěšné úplné CI47693644698](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47693644698),
včetně57 Business testů. Související místní nástroje mají56/56. Teprve potom
proběhlo vydání pouze Firestore Rules do shoutout-dev-46c81.

Skutečné Rules **e8a08902-d07f-40e9-bc5d-7ddcb8f37b4f** mají SHA256
422f716ac2ffedd3820e529c8bd3734b0a8873be8698f6a379a08662675bb8f6.
Porovnání obsahu povolilo pouze schválenou náhradu původního čtení poboček;
zbytek kandidátu je přesně shodný. Manifest má digest
4c848122b3b37af3bf96b9196c19944f11424ec221ed6162f568f0fdce9001b8.
Kompilace i skutečně vydaný obsah prošly. Zachování všech37 Functions,
Hosting0bac1e9d45633de6, původních Storage Rules a obou jobů je potvrzené
porovnáním celých provozních snímků. Nový web/server se nevydával, žádné
fixture/Auth, kvótové resety, indexy nebo retenční změny nebyly provedené.

Důkazy build/branch-premium/admin-read-ci.json/log, admin-read-manifest.json,
admin-read-baseline.json, admin-read-check.json a admin-read-prove.json
oddělují testovaný zdroj, artefakt a skutečné nasazení. Původní vydání Rules
5ac7951b… z předchozí části je tím nahrazené, web a runtime zůstávají e48e30e.
Při samotném vydání klientská akceptace ještě neproběhla; její navazující
výsledek zaznamenává následující část. Samotné nasazení neopravňuje uzavřít
pilot ani celou startovní bránu.

<a id="branch-pilot-grant"></a>

## Živý pilot – čtení a první grant potvrzené

Vlastník potvrdil funkční dialog po opravě. Čtecí ověření 6.12.2026 ve22:24 UTC
prokázalo skutečné zapnutí Ústí od **it_admin /TestAdmin, level5** ve22:21:22.914 UTC.
Ústí je active/revision1; Test Business Litoměřice zůstává bez dokumentu nároku,
activefalse/revision0. Původní globální nárok TestBusiness je dál neaktivní/revize2
a jeho obsahový digest souhlasí s výchozím snímkem. Obě inkarnace rodičů
odpovídají serverovému grantu. Vlastní aktivní grant nyní existuje pouze v Ústí;
starší výroky této přípravy o nulových pobočkových nárocích jsou historické.

Audit i serverOperations mají stejné ID
534cb62ede7cb5e6d638b57856ec3c57c7d80cdfc5774bfbb33689844fbf8f73,
akci setBranchPremium v auditu /setBusinessPremium v potvrzení, správnou
pobočku, příjemce a revizi. Potvrzení keyVersion1 expiruje13.12.2026
ve22:21:22.914 UTC, přesně7 dní po vytvoření. Kontrola pouze četla;
žádný grant, audit, potvrzení ani kvóta se jejím během nepřepisovaly.
Lokální důkaz: build/branch-premium/pilot-grant-check.json.

Původní manifest8a09cfb1… zůstává beze změny. Pokračovat nejvýše dvěma
klientskými Shouty: **MVP branch A e48e30e** v Litoměřicích48h bez propagace
a **MVP branch B e48e30e** v Ústí72h s propagací. Pro spolehlivý2min test
nejprve připravit B bez odeslání v první kartě, v druhé publikovat A a hned
odeslat připravený B. Po odmítnutí zachovat původní formulář/žádost a opakovat
ji až po původním odstupu. Pokud se B rovnou publikuje, nevytvářet třetí test.
Publikace, navazující kompatibilita, vypnutí Ústí a vlastní smazání zůstávají otevřené.

<a id="branch-pilot-deferred"></a>

## Ruční pokračování odložené vlastníkem

Vlastník6.12.2026 požádal o odklad publikací a samostatné pokračování vývoje.
Čtení ve22:43:57 UTC potvrdilo: Ústí active/revision1, Litoměřice bez nároku,
globální prémium neaktivní/revision2 a žádný Shout s vymezeným nadpisem A/B.
Žádný další test ani vypnutí grantu se samostatně neprovádí. Ústecký DEV grant
zůstává připravený pro pokračování; není tím dokončený pilot ani jeho úklid.
Před pokračováním znovu ověřit aktuální inkarnace, nároky, promo obsazenost
a kvótu. Po expiraci7denního potvrzení nevyžadovat jeho původní přítomnost
ani je znovu vytvářet; zachovaný audit a aktuální nárok mají vlastní životní cyklus.
Původní manifest, nejvýše dvě publikace a všechna omezení zůstávají platná.
Nezávislá [místní pojistka identity Business](BUSINESS_IDENTITY_CLAIMS.md)
byla schválená7.12.2026 a zdrojf60f9d6 má úspěšné úplné CI47858789095.
Zůstává vypnutá a bez nasazení. Spory, opravy oficiální identity a konkrétní
živý přechod potřebují navazující návrh; odložený pobočkový pilot tím není uzavřený.

## Pokračování pilotu 12. prosince

Vlastník se vrátil k pilotu; nalezená startovní poloha je opravená v samostatném
webu6ee2bb2, s úplným CI48979722063 a Hosting9ab6bfb7c8c29caf. Backend a Rules
zůstaly zachované. Neaktivovaná Business identita se do tohoto webu nezahrnula.
Čtecí kontrola před pokračováním potvrdila Ústí active/revize1, Litoměřice bez
nároku/revize0, globální nárok neaktivní/revize2, nulovou obsazenost propagací,
volný publikační limit a odstup. Žádné původně plánované A/B neexistují.
Manifest8a09cfb1… ani nejvýše dvě publikace se nemění. Nejprve připravit B
v první kartě, potom v druhé publikovat A a původní B odeslat ihned kvůli
2min odmítnutí; po odstupu zopakovat stejnou žádost. Starší helper vázaný na
původní web se nesmí vydávat za ověření nového artefaktu; nový web má vlastní
přesné CI a veřejné hashové důkazy. Žádné nové fixture zatím nevznikly.
Místní výsledek čtení zůstává v ignorovaném build/branch-premium; 0 cloudových zápisů.

## Nález při pokračování – závislé pobočkové limity

První A v Litoměřicích byl klientem publikovaný a serverově ověřený s48h
platností a bez propagace. B v Ústí se nepublikoval; klient zobrazil obecné
„Shout se nepodařilo publikovat. Zkuste to znovu.“. Serverový čítač je dnes
společný pro celý účet. Klient převádí kvótu na konkrétní zprávu jen při přesné
shodě důvodu; další HTTP obal může skončit obecným textem. Přesný obal tohoto
pokusu není doložený. Žádné původní potvrzení, audit ani kvóta se nepřepsaly.
Vlastník požaduje2min odstup nezávislý pro každou pobočku. Denní50/24h vyžaduje
upřesnění. Jde o nové produktové pravidlo oproti původnímu společnému limitu;
implementace zatím nezačala a vyžaduje konkrétní schválený rozsah. Původní
kritérium odmítnutí B po A v jiné pobočce se nepovažuje za finální akceptaci.
Zachovat existující A a původní rozepsanou žádost B, další fixture nevytvářet.

## Schválená oprava – místní příprava, denní rozsah otevřený

Vlastník potvrdil, že oba původní A/B jsou publikované, a schválil společný
balík oprav. Čtení ověřilo správné pobočky,48h/72h a oba promo příznaky u B;
společný čítač má právě dvě publikace. Nejde o nové živé ověření nezávislosti.
Větev `fix/business-branch-publication-limits` obsahuje lokální commit73d4b04
s odděleným odstupem, překladem konkrétních chyb a zachováním neměnného požadavku.
60 testů celé Business sady a1 cílený test skutečného archivního adaptéru prošly;
také7 serverových jednotkových,811 klientských, analýza a lint. Jeden složený
index autor/pobočka/čas je připravený místně, bez TTL. Nový kód je výchozí vypnutý,
zatím bez push/úplného CI nebo živého nasazení. Vychází z vydaného klienta
včetně opravy polohy, neobsahuje nevydanou Business identitu.
Denní50/24h zatím zůstává společný: odpověď, zda má být po pobočkách, chybí.
Po ní dokončit denní část a provést jeden společný push/CI/DEV. Nové fixture,
Auth účty, nulování kvót ani živé změny těchto čítačů samostatně nepovoleny.

## Platby a fakturace po MVP

[Produktový plán předplatného](roadmap/BUSINESS_MONETIZATION.md) zaznamenává
volbu poboček při nákupu, měsíční cenu za každou vybranou pobočku, kartu přes
Stripe a automatický doklad ke každé měsíční platbě. Konkrétní cena, měna,
změny během období, ukončení, neúspěšné platby a fakturační detaily zůstávají
k návrhu. V této přípravě nejsou žádná volání Stripe ani ukládání platebních údajů.
