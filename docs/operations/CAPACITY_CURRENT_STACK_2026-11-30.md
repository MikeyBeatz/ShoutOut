# Současná kapacita – místní měření a návrh dalšího postupu

[Navazující schválený místní optimalizační balík](FEED_READ_OPTIMIZATION_2026-11-30.md)
obsahuje vypnutou implementaci, přesné nové měření a audit generací. Původní
výsledky níže zůstávají datovanou základnou. Úplné navazující pohybové požadavky
jsou nově v samostatné projekci; tento starší model měřil pouze recenter.

<a id="scope"></a>

## Rozsah a význam výsledku

Schválený balík navazuje na dokončenou geografii MVP-13. Cíl zůstává
100 000 registrovaných účtů / 5 000 aktivních relací. Toto je model a omezené
emulátorové měření současných adaptérů, **nikoli prokázaná cloudová kapacita**.
Mění se pouze měřicí nástroje, testy, CI a dokumentace. Runtime aplikace,
Rules, retence, živé generace, prostředky, Auth a nasazení se nemění.

Zdroj měřicí implementace je `f06012a722071948602cc33440104add58bb54a2`;
závěrečná místní matice prošla **11/11, bez skipů**, za 11 min 46 s.
**Balík je dokončený:** zdroj `5e483a93651f8d95ee2d20e58d32c8df40a73bdc` má
[úspěšné úplné CI46322518531](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46322518531).
Ověřeny úspěšné plné kroky včetně kapacitní matice, Rules, archivních/účtových
regresí a webu. CI matice trvala 241 s, celý job 26 min 36 s. Strojové důkazy jsou v
[měření](../benchmarks/CAPACITY_CURRENT_STACK_2026-11-30.json).
Kód je ve větvi `feature/capacity-current-stack`, nyní v místním checkoutu
`build/reviews/content-lifecycle-0421`; příkazy níže patří do tohoto checkoutu.
Místní latence jsou diagnostika jediného počítače, nikoli vstup pro slib
produkční odezvy nebo nastavení počtu instancí.

## Co odpovídá dnešní cestě

Čtecí kontrola DEV po geografickém pilotu potvrdila 36 ACTIVE Functions,
dva stávající minutové plánovače a control indexu active/revision 12.
Reader používá feed-v3, writery udržují feed-v1/v2/v3; malý stav karet se
zapisuje pouze do v3. V1 nemá readIdentity, v2 jej má, v3 přidává projekci karet.
Novinky jsou active 6, retence active 1. Jde o datovaný čtecí snapshot, nikoli
novou aktivaci v rámci kapacitního balíku.

Měření volá skutečné getFeedDeltaOperation/createReadSyncRuntime a společný
writer s archivací, identitou autora, moderační projekcí a geografií.
Feed reader používá raw Firestore stejně jako host; writer používá společnou
transakční kompozici. Provider je výslovně syntetický a Auth/App Check pouze
místní testovací kontrakt. Žádná skutečná provider volání ani Auth účty.

Fixture má 50/200/2 000 archivovaných zdrojů, 50 odlišných autorů, a dále
samostatné fronty 1 000/10 000 skutečně dostupných syntetických zdrojů pro B2.
Porovnání writerů drží ostatní volby shodné a mění jen jednu/tři generace;
nejvýše 1/4/8/16 souběžných akcí. Rozložené publikace používají čtyři oblasti,
reakce v každé variantě záměrně míří na stejný Shout.

Počítadlo zachytí všechny SDK pokusy, prázdný dotaz jako minimum 1,
potvrzené a jen zamýšlené zápisy zvlášť, konflikty i odmítnutí. JSON bajty
oddělují dokumenty, vstup a výstup adaptérů; **nejsou síťový záznam, velikost
úložiště ani fakturační výpočet**. Příprava, následné ověření a odstranění
syntetických fixture jsou z měření akcí vyjmuté. Retenční metadata RPC jsou
samostatný počet, nepřevádějí se potichu na nulové účtované reads.

Pole `contracts` v JSON zachovává exportované výchozí konstanty knihoven.
Například `retentionRuntimePolicy.enabled=false` je výchozí stav factory,
nikoli pozorovaný živý přepínač; měřený adaptér má výslovně `enabled:true`.

## Zjištění pro další implementaci

1. **Delta šetří těla obsahu, dostupnost ale dál stojí reads.** První stránka
   požaduje 50 těl, warm opakování 0, doplnění jedné chybějící karty 1.
   Po restartu serverové cache klient stále nemusí dostat těla znovu.
   Kontroly účtu, blokací, autorů a archivních fence zůstávají aktuální.
   Vzorek s 50 autory je proto dražší než starší B4 vzorek s jedním autorem.
   Kandidát další optimalizace je společné načtení a odstranění opakovaných
   kontrol **uvnitř jednoho konzistentního požadavku**, s regresí blokace,
   smazání a souběhu. Necachovat oprávnění přes požadavky.
2. **Tři generace zvětšují práci writerů.** Matice měří jednu i tři se stejnými
   guardy; žádná živá generace se neruší. Před případným ukončením starých
   writerů je nutný audit klientů/kurzorů, návratu, R5/účtového úklidu a
   rozepsaných operací. Samotné stáří generace není povolení ji odstranit.
3. **Soustředěné zápisy potřebují samostatné ověření.** SDK konflikty a
   ABORTED při omezené souběžnosti jsou zaznamenané včetně neúspěchů.
   Úspěšné akce zachovaly zdroj, archiv, všechny udržované indexy a čítače;
   replay nepřidal mutaci. Přesný podíl odmítnutí v emulátoru není cloudový
   limit. Vyšší maxInstances samo neřeší soutěž o stejný kořen/čítač.
4. **Dlouhá B2 fronta je postupná práce.** Dávka zůstává nejvýše 32,
   skutečná rezerva 40 požadavků na účet a doplnění 1/s pro každý směr. U 10 000 značek
   je potřeba 313 uploadů a nejméně 273 s jen na další tokeny při plné rezervě,
   bez obsluhy a jiných zařízení. Nezvyšovat kvótu kvůli testu a nepovažovat
   všechny tyto požadavky za jedinou rychlou synchronizaci. Přečtení vzniklé
   po poslední obnově zůstává místně do další hranice.
5. **Údržba pokračuje, ale její horní mez není výkonový důkaz.** Obě fáze
   sdíleného retenčního runneru mají nejvýše 500 prohlédnutých dokumentů a
   měkkých 10 s na fázi; po úplném průchodu 24h klid. Reaper moderace, logo a
   geografie přidávají vlastní práci. Druhý minutový worker dále sdílí index,
   účetní fáze, expiraci a běžnou retenci. Měřit stáří nejstaršího dluhu a
   skutečně odstraněné záznamy, ne pouze počet úspěšných vyvolání.

### Přesné místní výsledky

50 autorů / 2 000 zdrojů / tři generace. `R` je zachycená SDK dokumentová
práce, `W` potvrzené mutace; přenos je serializovaný JSON bez HTTP rámování.

| Jedna logická akce | R / W | Celá těla | Vstup / výstup JSON B |
|---|---:|---:|---:|
| První studená stránka 50 | 334 / 0 | 50 | 220 / 110 140 |
| Další stránka 50 ve stejné relaci | 318 / 0 | 50 | 1 610 / 110 140 |
| Warm první stránka | 274 / 0 | 0 | 221 / 62 111 |
| Warm po vyprázdnění serverové cache | 284 / 0 | 0 | 221 / 62 111 |
| Doplnění jedné chybějící karty | 163 / 0 | 1 | 22 613 / 59 910 |
| B2 upload 32 / download 32 značek | 80 / 3; 15 / 1 | 0 | 4 503 / 5 135; 63 / 6 299 |
| Obnova po potvrzení 32 přečtených | 275 / 0 | 0 | 221 / 62 107 |
| Doplnění 32 skutečně chybějících těl | 194 / 0 | 32 | 23 233 / 89 688 |
| Dávková kontrola oblastních signálů v klidu | 57 / 1 | 0 | 1 561 / 640 |
| Přesný počet novinek: bez publikace / s jednou | 30 / 1; 48 / 1 | 0 | 1 553 / 1 683 |
| Přijaté přesunutí okolí | 289 / 0 | 0 | 1 712 / 62 331 |

Warm obnova šetří těla, přesto vrací přibližně 62 kB metadat a podepsaných
důkazů. U jediné doplňované karty tvoří důkaz významnou část přenosu.
Další kandidát je zmenšit opakované směrovací údaje/důkazy při zachování všech
vazeb na snapshot, účet, verzi a retenční fence; **tento balík je nemění**.

Pro srovnání writerů má fixture 50 původních zdrojů. Bez souběhu:

| Akce | Jedna generace R / W | Tři generace R / W |
|---|---:|---:|
| Publikace | 33 / 10 | 41 / 16 |
| Palec na stejném Shoutu | 16 / 8 | 24 / 14 |
| Replay palce | 6 / 0 | 6 / 0 |
| Uložení | 13 / 5 | 15 / 5 |
| Komentář s archivem | 25 / 7 | 27 / 7 |
| Hlášení s projekcí | 19 / 5 | 19 / 5 |
| Geografie cold / exact cache | 36 / 14; 33 / 11 | 38 / 14; 35 / 11 |

Samostatná publikace ve 2 000 zdrojích stojí 50R/25W, proto ji základní model
bere z této větší sady. Jediný číselný výsledek z malé fixture nevydává za
univerzální cenu různé hloubky indexu. Syntetický provider byl volán jednou
v každé generační variantě; druhé zpracování použilo exact cache.

| Nabídnuto 16 akcí | Generace | Úspěšné | ABORTED | Retry | Celé R / potvrzené W |
|---|---:|---:|---:|---:|---:|
| Publikace v jedné oblasti | 1 | 8 | 8 | 50 | 1 863 / 88 |
| Publikace v jedné oblasti | 3 | 6 | 10 | 55 | 2 646 / 114 |
| Publikace ve čtyřech oblastech | 1 | 16 | 0 | 16 | 935 / 161 |
| Publikace ve čtyřech oblastech | 3 | 16 | 0 | 27 | 1 538 / 259 |
| Reakce na jeden Shout v husté sadě | 1 | 7 | 9 | 59 | 1 555 / 70 |
| Reakce na jeden Shout v husté sadě | 3 | 8 | 8 | 53 | 2 123 / 143 |

Při souběhu 1/4/8 prošly v tomto běhu všechny nabídnuté publikace a reakce.
Další dvě sady 16 reakcí jsou také v JSON, včetně jejich odmítnutí.
Nezahrnovat jen úspěšnou část do souhrnu a nepřevádět tyto místní zlomky na
produkční error rate. Retence se nezkracuje a kvóty se nerestartují.

**Linux CI ukázalo jiné dokončení:** všechny sady 16 publikací i reakcí
dokončily 16/16. V husté oblasti měly publikace retry 26/34 pro jednu/tři
generace; reakce 29/48. Ve čtyřech oblastech publikace 12/13, reakce 19/52.
Cold 334R/50 těl, další stránka 318R/50 a warm 274R/0 potvrdily stejnou čtecí práci.
CI artefakt `capacity-current-46322518531-1` má přesný zdroj `5e483a9`,
43 čtecích/40 zapisovacích měření a úplný download 10 000 značek.
Rozdíl Windows/Linux je důkaz citlivosti na prostředí, nikoli limit 16
nebo podklad pro okamžité přepsání datového modelu. Jde o souběh transakcí
napřímo; nemodeluje HTTP frontu dnešní DEV Function s max 1/concurrency 1.

B2 fronta 1 000:32 uploadů,0 odmítnutí,1 download,1 870R/249W.
Fronta 10 000:313 uploadů,273 očekávaných kvótových odmítnutí,8 downloadů,
37 197R/7 629W a 273 s virtuálního čekání na tokeny. Celkem 594 požadavků
včetně odmítnutí; všech 10 000 značek se stáhlo. Adaptér se mezi požadavky
vytváří znovu, žádný stav fronty není pouze v paměti procesu.

Úklid 1 001 prošlých potvrzení a 501 read bloků proběhl třemi studenými běhy:
celkem 1 613R/1 542W a 1 502 metadata child-probe RPC; čerstvý receipt zůstal.
Následný klidný společný worker:12R/0W (pouze tato naměřená skladba).
Druhý worker v prvním běhu 20R/3W včetně inicializace GC; po posunu virtuálního
času 74R/20W odstranil způsobilou zdrojovou kopii a zachoval stále platný archiv.
První inicializaci nevydávat za cenu každé klidné minuty.

Pohybový vzorek měří první serverovou metadatovou fázi `recenter`. Návazné
ověření zachovaných stránek (`movement-state`) a případné doplnění těl podle
skutečné klientské cache nejsou jeho součástí. Totály modelu jsou pro vybrané
měřené fáze; nejsou úplnou cenou celé klientské relace. Stejně ani JSON bajty
neurčují úsporu účtovaných přenosů bez ověření skutečné HTTP komprese.

## Model provozu a přenosů

`node tools/capacity_model.mjs --json` používá aktuální JSON měření.
`--json --measurements cesta.json` dovolí reprodukovat výpočet z jiného běhu.
`--legacy-json` zachovává výslovně historický model 12. listopadu.
Neznámé parametry, chybějící měření a neověřené velikosti backlogu se odmítají.

Základ je **předpoklad**, ne odhad návštěvnosti: 5 000 relací po 600 s,
příchody/obnovy rozložené do 60 s, první stránka + tři další po 50,
jedna ruční obnova,64 nových značek rovnoměrně (32 odeslaných při obnově,
32 místně čekajících), dvě reakce, jedno uložení,0,1 komentáře,0,02 publikace,
0,01 hlášení a jeden přijatý pohyb na relaci. Nové tělo při obnově není
automaticky účtováno všem kartám; volitelný podíl doplnění používá skutečný
měřený vzorek. Model záměrně neodhaduje počet denně aktivních lidí.

Varianty quiet/busy/fallback/startup backlog/nárazový návrat zůstávají zvlášť.
Základní desetiminutový model vybraných cest vychází na **10 148 025 SDK R,
197 425 potvrzených W a 2 914 379 700 výstupních JSON B**. Není v něm přirážka
za souběžné konflikty ani nevyjmenované služby. V rušné variantě s 40 ověřeními
počtu na relaci a dávkovými signály je to 53 948 025R; plný 5s fallback
38 948 025R. Tyto výrazné rozdíly určují prioritu další optimalizace novinek,
ne predikci skutečné návštěvnosti nebo faktury.
Vzniká 15 650 nových technických potvrzení; pro tento izolovaný dozrálý dluh
je třeba nejméně 32 plných retenčních dávek, bez dalšího přírůstku či poruchy.
V rušné oblasti nominální dávková kontrola po 5 s znamená 600 000 nabízených
požadavků za desetiminutové okno 5 000 relací; není to naměřená propustnost.
Jitter, adaptivní přepínání a backoff mění skutečný průběh. Samostatné ověření
čekajících novinek je po 15 s, signály se slučují po 2 s; ani tyto kontroly
nejsou zdarma. Klidný model nepočítá periodické úplné čtení obsahu.

Ústecké pokrytí 50 km má 30 oblastních heads + control, tedy 155 000 logických
odběrů pro 5 000 relací. Toto číslo **není účet za čtení**: počáteční snapshoty,
změny, znovupřipojení a závislá čtení Rules se musí změřit zvlášť. Nad 64 heads
se používá úplná serverová kontrola. Neexistuje globální head zapisovaný při
každé publikaci. Změny živého stavu karet/reakcí, Home/promo, uživatelská
metadata, oznámení, Business loga/Storage, Auth/App Check, síťové rámování a účtování indexových
položek nejsou potichu přičtené k vybraným SDK nákladům.

Cache 4 MiB je rozpočet serializovaných neměnných bloků v **jednom procesu**,
ne sdílená cache celého cloudu ani důkaz spotřeby RAM pod 256 MiB při souběhu.
Založení mnoha instancí rozředí tuto cache a může zvýšit studená čtení.
Syntetický profilový JSON vzorek ×100 000 je pouze dílčí vzorek metadat;
chybějí kontaktní vazby, indexy a obsahová aktivita. Bez její denní četnosti
a rozdělení expirací nelze spočítat trvalé úložiště, archiv a cenu.

## Návrh automatického škálování

Automaticky měnit počet instancí podle příchodů lze již standardním
minInstances/maxInstances/concurrency. Minimum 0 zachová možnost usnutí při
nulové zátěži; případné teplé minimum je zvláštní cenové/latencové rozhodnutí.
Souběh vyžaduje alespoň 1 CPU a vlastní ověření paměti a vláken.
[Oficiální pravidla Functions](https://firebase.google.com/docs/functions/manage-functions#allow_concurrent_requests).

| Skupina | Návrh k ověření, zatím ne konfigurace | Nutná podmínka |
|---|---|---|
| Feed/B2 čtení a novinky | min 0; cloudově porovnat souběh 1/8/16 a nezávislá maxima endpointů | RAM, cache miss, p 95/p 99, fronta a závislé reads při stejném rozsahu |
| Publikace/reakce/komentáře | další souběh vybrat po měření konfliktů a nákladů retry | správnost při retry, žádná dvojí akce, limit práce, odmítnutí/backoff |
| Archiv a moderační čtení | samostatný malý profil, stránky 50 a audit | oprávnění a geografické/identitní fence i při souběhu |
| Údržba | zachovat bounded práci, lease a pokračování; škálovat podle skutečného dluhu | nejstarší dueAt, odtok vs přírůstek, zotavení po odstávce |
| Geografie | exact cache, dosavadní DEV kvóty 100/den,10/min,9 500/měsíc | poskytovatel/kvóty/služební účet; produkční profil zvlášť |

Model ukazuje citlivost pro 250/1 000/3 000 ms a souběh 1/8/16 s využitím 60 %:
ceil(příchody za sekundu × doba obsluhy / souběh / využití). Jde o aritmetiku
pro daný endpoint, nikoli o navržený celkový počet instancí. Hodnoty z místního
emulátoru se do ní za cloudovou latenci nedosazují.

Firestore SDK po konečném počtu konfliktů odmítne transakci; neexistuje jedno
univerzální číslo bezpečných zápisů do libovolného dokumentu. To závisí na
zátěži a indexech. [Transakční konflikty](https://firebase.google.com/docs/firestore/transaction-data-contention),
[škálování jednotlivého dokumentu](https://firebase.google.com/docs/firestore/best-practices#updates_to_a_single_document).

## Podmínky dalšího kroku

Navazující místní optimalizační balík vlastník schválil a je připravený
[s konkrétními výsledky a auditem](FEED_READ_OPTIMIZATION_2026-11-30.md):
sloučené kontroly autorů, menší směrovací údaje/důkazy a skutečné komprimované
HTTP přenosy při zachování guardů. Obsahuje také dříve vynechané navazující
pohybové požadavky. Tento místní checkpoint ponechával nové cesty vypnuté.
Následná [DEV aktivace](FEED_READ_DEV_ROLLOUT_2026-11-30.md) již proběhla;
její klientský pilot je odložený. Generace se neruší, nové trvalé schéma
se nyní nezavádí. [Konkrétní příprava cloudového testu](CLOUD_CAPACITY_TEST_PREPARATION.md)
nepovoluje placenou zátěž ani navýšení prostředků.

Potom připravit samostatný cloudový experiment: izolované prostředí/fixture,
přesný commit a indexy, přírůstky 100/500/1 000/2 500/5 000 relací, rozložené
oblasti i jeden hotspot, studené návraty, porucha/retry a pokračující úklid.
Před spuštěním schválit rozpočet v Kč a délku, parametrická maxima endpointů,
monitoring a stop podmínky. Původní návrh SLO (warm p 95≤2 s/p 99≤5 s,
cold vykázat zvlášť, neplánované chyby<0,1 %) je stále **návrh**, ne schválený
výsledek. Kapacitní 429/ABORTED/5xx/timeouts do chyb započítat.

Vedle latence dodat cold/warm miss, SDK pokusy/reads/writes, doručení listenerů,
metadata RPC, CPU/RAM, reálné přenosy a přírůstek/odtok/stáří dluhu. Doložit
také úplnou velikost 100 000 profilů s kontakty/indexy a realistickou aktivitou.
Nákladový limit testu nesmí spoléhat pouze na opožděná rozpočtová upozornění.
Tento balík placené testy, nové prostředky ani novou službu nespouští.

## Reprodukce a CI

- Čistá aritmetika/instrumentace: `node --test tools/capacity_model.test.mjs tools/capacity_metrics.test.mjs`.
- Skutečné adaptéry v jediném lokálním emulátoru: `npm --prefix tools run test:capacity-current`.
- Měřicí JSON: proměnné `CAPACITY_REPORT` a `CAPACITY_SOURCE_COMMIT`;
  druhá vždy označuje přesný commit měřicího kódu.
- Úplné CI přidává samostatnou sadu s limitem 15 minut a uchovává její JSON
  jako sedmidenní artefakt. Celkový timeout jobu 45 minut zohledňuje nový test;
  stávající kontroly se nevynechávají. Není to změna cloudových prostředků.

Měření vyžaduje 127.0.0.1:8080 a projekt shoutout-rules-test. Žádný produkční
operátor ani přepínač aktivace se nepřidává. Cloudová akceptace, měřená
produkční konfigurace a kapacita dlouhodobého úklidu zůstávají otevřené.
