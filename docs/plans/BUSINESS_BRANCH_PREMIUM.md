# Bezplatný Business a ruční prémium po pobočkách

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
- Nejvýše50 Shoutů za24 hodin, odstup alespoň2 minuty, společně za celý účet
  napříč pobočkami. Prémium tento limit nezvyšuje. Jde o stávající klouzavé
  okno začínající první publikací, nikoli reset o půlnoci. Staré čítače se
  při přechodu nenulují; při vyšším již spotřebovaném počtu se čeká na reset okna.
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

## Platby a fakturace po MVP

[Produktový plán předplatného](roadmap/BUSINESS_MONETIZATION.md) zaznamenává
volbu poboček při nákupu, měsíční cenu za každou vybranou pobočku, kartu přes
Stripe a automatický doklad ke každé měsíční platbě. Konkrétní cena, měna,
změny během období, ukončení, neúspěšné platby a fakturační detaily zůstávají
k návrhu. V této přípravě nejsou žádná volání Stripe ani ukládání platebních údajů.
