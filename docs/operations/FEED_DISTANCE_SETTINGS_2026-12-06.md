# Maximální vzdálenost v nastavení účtu

## Schválený rozsah

Vlastník 6. prosince 2026 schválil odstranění dosahu z hlavního feedu,
uložení maximální vzdálenosti k účtu a úzkou validaci v Rules, s testy,
společným pushem/úplným CI a pouze DEV vydáním do shoutout-dev-46c81.
Bez nových Functions, živých fixture, Auth účtů, rolí nebo retenčních změn.
Databáze ověřená čtením: (default), FIRESTORE_NATIVE, STANDARD, europe-west3.

## Chování

- Feed má jen řazení a kategorii. Dosah se nastavuje v Profil → Systém →
  Maximální vzdálenost příspěvků, hodnoty 1/3/5/10/20/50 km, výchozí 50 km.
- Jde o strop současného dávkového hledání, nikoli novou smyčku opakovaných
  požadavků pro 1/5/20/50 km. Serverový kontrakt a dávka nejvýše50 se nemění.
- Prázdný feed strop sám nezvyšuje; tlačítko rozšíření na50 km bylo odstraněné.
- Náhled „Právě publikováno“ zůstává samostatným přímým výsledkem vlastní
  publikace. Jeho dosavadní výjimka z kategorií/dosahu se neruší; nejde o
  automatické hledání cizího obsahu. Regrese původního náhledu zůstávají platné.
- Propagace respektují menší z osobního stropu a dosavadních20 km. Zůstává
  původní zdroj nejvýše50 malých stavových kandidátů. Geohashová buňka se před
  požadavkem na tělo konzervativně porovná s okruhem; poté se zobrazí jen karty
  splňující přesnou vzdálenost. Hraniční buňky mohou vyžadovat načtení těla,
  aby šlo přesnou vzdálenost ověřit. Ve staré source-only návratové cestě se
  menší limit aplikuje na odpověď původního20km API; tento balík API nemění.
- Nápověda popisuje nové umístění a význam ve všech deseti jazycích.

## Stav, souběh a náklady

Soukromý volitelný integer users/{uid}.feedMaximumDistanceKm nemá veřejnou
kopii, nový dotaz, nový indexový plán nebo samostatnou retenční strukturu.
Chybějící/nepodporovaná stará hodnota znamená50. Při běžném smazání profilu
zmizí pole společně s dokumentem podle stávajících lhůt; žádný backfill neběží.

Před prvním načtením feedu se čeká na serverově potvrzenou preferenci.
Starý diskový snapshot ani lokální nepotvrzený zápis nesmějí vytvořit nový
feed s jiným stropem. Dosavadní potvrzená hodnota zůstává během výpadku;
Profilem a odhlášením lze dál procházet, aniž by se spustil nepotvrzený feed.

Potvrzená změna vytvoří novou feedovou relaci. Stará stránka, přednačtení,
kurzory, pohybový důkaz a kontext novinek se nepřevezmou. Pozdní výsledek staré
selekce nesmí doplnit novou relaci ani přepsat její důkazy. RAM cache platných
těl a samostatná prezentace detailů zůstávají; přečtení ani serverové operace
se nemažou. Zachovává se otevřená karta, řazení a kategorie stejného účtu;
tyto dočasné volby se na cizí účet nepřenášejí. Feed se pro nový strop načte
při návratu na jeho kartu. Pohyb nadále používá30s/250m pravidla a původní
ochranu scrollu. Novinky používají až baseline nové relace.

Profilový metadata odběr je sdílený s ověřením účtu. Nastavení nepřidává nový
časovač ani zápisy při GPS fixu; zápis vznikne pouze při skutečné změně volby.
Obrazovka používá potvrzenou hodnotu, blokuje opakované uložení během žádosti
a při chybě nepředstírá úspěch. Cizí účet a pozdní odpověď nesmějí změnit
aktuální obrazovku ani spustit cizí zápis.

## Rules a kontroly

Návrh mění15 řádků kořenových Rules: validátor volitelného pole při vytvoření,
povolené schéma profilu a samostatná vlastnická aktualizace pouze tohoto pole.
Ostatní pole, role, logo, právní souhlas, ban a mazání účtu zůstávají chráněné.
Pole není přístupovým oprávněním ani náhradou serverové validace radiusKm;
jde o preferenci nového klienta. Starý klient její význam nezná.

Lokálně prošlo:

- Celá klientská sada před závěrečným doplněním izolace:791 testů.
- Konečná celá klientská sada po izolaci a zachování navigace:792 testů,
  1 520 kombinací rozložení a60 klávesnicových kombinací bez selhání.
- Závěrečné souběžné testy:19, včetně zachování karty/filtrů, změny účtu,
  zamítnutí staré selekce při zachování cache a nezávislé prezentace.
- Rules sada language_selection.integration.test.mjs:24 testů. Povolené
  hodnoty, vytváření i aktualizace; zamítnuté neplatné typy/rozsahy, smazání
  pole, cizí/odhlášený/neověřený účet, kombinace s rolí/e-mailem/časem/logem,
  veřejná kopie, ban, chybějící souhlas a pending mazání.
- Nová obrazovka má20 kombinací jazyk/motiv na320px displeji s písmem2×.
  Rozložení, klávesnice, pohyb, nové publikace a překladové regrese zůstávají
  ve společné klientské sadě; neznamená to živou telefonní akceptaci.

Při místním vývoji testy zachytily zastaralá očekávání ovladače dosahu,
poškozené kódování nových překladů a duplicitu již existujícího textu.
Před pushem opravené; neúspěšné lokální protokoly se nevydávají za úspěšné.
Konečný přesný zdroj i skutečné vydání jsou ověřené níže.

## DEV přechod a návrat

Po úplném CI přesného zdroje nejdřív porovnat dosavadní vydané Rules se
stejným aktivním archivním/logo/premium kandidátem bez této změny. Při neshodě
nenasazovat. Pak vydat jen nový kandidát Rules a DEV web; ověřit veřejné hashe,
nepřihlášené ochrany a nezměněných37 Functions/oba joby. Bez indexových změn,
nasazení Functions, zápisů testovacího obsahu nebo automatického nastavení účtů.

Nové Rules jsou aditivní pro staré profily a klienty. Při návratu webu zachovat
nové Rules a uložené preference, dokud mohou zůstat otevřené nové klienty.
Předchozí web99253cd je technicky datově kompatibilní, ale uložený osobní limit
nepoužívá; návrat na něj není důkaz zachování nové funkce. Neodstraňovat data
nastavení ani kvůli návratu neotevírat jiné profilové zápisy.

Ruční kontrolu spojit s odloženou mobilní akceptací: nový web, změna na1 km,
prázdný feed bez rozšíření, restart, stejný účet v druhém prohlížeči, odlišný
účet a návrat testovacího účtu na50 km. Světlý/tmavý vzhled a pohodlné klepání
se zkontrolují na telefonu. Nové Shouty, účty nebo konzolové skripty nejsou potřeba.
Celé MVP-19 ani startovní brána se tím předem neuzavírají; váhy beze změny.

<a id="dev-result"></a>

## Skutečné DEV vydání – 6. prosince2026

Zdroj **4d8d733aa4fca4de8f8eb46203cc0b964288bca2**, čistá větev
feature/feed-distance-settings, [úplné CI47654143682 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47654143682).
Obě CI úlohy prošly, včetně792 Flutter testů, analýzy, serverových a Rules
regresí, lokálního měření adaptérů a webového sestavení. Nejde o nový cloudový
zátěžový test. Vydaný release artefakt byl sestavený z přesného čistého zdroje;
před nasazením ověřený manifest i nezměněné soubory.

Nejprve se čtením prokázala přesná shoda původních aktivních Rules s rodičovským
kandidátem. Následně byl vydán pouze kandidát s15 přidanými řádky validace
nastavení a ověřen jeho skutečný obsah. Teprve poté vydán web:

| Vrstva/důkaz | Skutečný výsledek |
|---|---|
| Projekt / site | shoutout-dev-46c81 /shoutout-dev-46c81 |
| Hosting | 360471ea8ae4e014 |
| Předchozí Hosting | 1a3e409b1b1c0810 /web99253cd |
| Firestore Rules | 606a325f-5245-414e-9172-d1bee8f6df79 |
| Původní Firestore Rules | 13e6f3e0-00bc-45f7-bbcf-39dfeecb0d11 |
| Kandidát Rules SHA256 | 4952d4afb2a6d38875ab1df44f267404a712acd7574dd884decaf7cfe6b792a5 |
| Release manifest SHA256 | f2d99062cda17095c003d09b4fd71ce31cde60be40f778e611f50f6443b10b07 |
| Storage Rules | 012b8e9c-e015-4a63-afac-fe092766a520, zachované |
| Functions |37 ACTIVE, přesná metadata všech37 beze změny; runtime598b87f |
| Plánovače |Oba původní joby beze změny |
| Veřejné soubory |68 hashů web.app +4 firebaseapp.com shodné s manifestem |
| Auth ochrana |getFeedPage/createShout/setBusinessPremium/syncReadBatch/reviewBusinessApplication: nepřihlášené POST401 |

.last_build_id se podle původního Hosting ignore seznamu nepublikuje.
Lokální protokoly jsou v ignorovaném build/feed-distance-settings, zejména
ci-success.json, source-proof.json, rules-plan.json, rules-verified-snapshot.json
a release-verified.json. Neobsahují uživatelský obsah ani přihlašovací tokeny.
Nasazení neměnilo Functions, indexy, Storage Rules, Scheduler, Auth účty,
obsahová data ani samo neukládalo žádnému účtu preferenci. Původní konfigurace,
retence, právní verze, logo, překlady i hra/hudba zůstaly zachované.

Při vydání zůstala otevřená společná telefonní akceptace a ověření mezi zařízeními.
Následující potvrzení rozlišuje skutečně oznámený výsledek od zbývajících kontrol.

<a id="phone-accepted"></a>

## Potvrzení telefonu vlastníkem

Dne 6. prosince2026 vlastník uvedl: „telefon jsem zkontroloval a je v pořádku
můžeme na bod 2“. Tím je potvrzená uživatelská prohlídka na telefonu bez oznámené
závady a pokračování k návrhu zbývajících Business pravidel.

Odpověď neuvádí typ telefonu/prohlížeče ani jednotlivé scénáře. Nevydáváme ji
za zvlášť doložené čtení preference na druhém zařízení, všechny jazykové/motivové
kombinace nebo test skutečného TalkBack/VoiceOver. Pro tuto prohlídku nevznikly
nové fixture, obsahové zápisy ani nasazení. Celé MVP-19, společná závěrečná
regrese, startovní brána a váhy zůstávají stejné.
