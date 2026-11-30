# Místní optimalizace čtení feedu – 30. listopadu 2026

Navazuje na [současné kapacitní měření](CAPACITY_CURRENT_STACK_2026-11-30.md).
Vlastník schválil celý konkrétní místní balík: společnou kontrolu autorů,
volitelný menší přenos, skutečný místní HTTP přenos s kompresí, úplnější
pohybový průchod a audit tří generací. Bez nasazení, živých dat, Auth účtů,
Rules, retence či změny prostředků. Nové serverové i klientské volby jsou
výchozí **false**. Tento dokument není souhlas s jejich aktivací.

**Místní balík je dokončený.** Společný zdroj
`e0789acc8e7dddeaa2dc25d0359871877909594a` má
[úspěšné úplné CI46363909690](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46363909690).
Ověřeny skutečně úspěšné plné kroky včetně nové měřicí sady, Chrome, Rules,
archivu/B2/účtového úklidu, současné kapacitní matice a Build web.
Žádné nasazení nebo živé datové operace neproběhly. Konkrétní navazující
[DEV návrh](#future-dev-proposal) zůstává ke schválení.

## Kontrakt a bezpečnost

- `consolidateAuthorChecks` přesune dostupnost autorů hotové karty do stejné
  čerstvé transakce jako kontrolu aktéra, generace, R5, hlaviček a těl.
  Dostupnost se necachuje mezi požadavky. Přípravné stránky zachovají původní
  kontrolu všech autorů obsažených v kurzoru. Hotový kurzor dnes nese pouze
  hranici řazení; přípravný nese i směrovací metadata. Podpis není šifrování.
  Store dovolí přesun jen přes interní dokončovací callback, který musí
  vrátit hotovou odpověď před uvolněním metadat.
- Nový klient může žádat `wireFormat: feed-packed-v1`; host jej emituje jen
  při `compactResponsesEnabled`. Bez volby odpoví původním JSON, i když
  nový klient formát požadoval. Původní klienty i kurzory dál podporuje.
  Sloupce karty a slovník klíčů malého stavu odstraňují opakované názvy
  a dvě duplicitní identity; nezmění hodnoty, pořadí ani chybějící/null klíče.
  Opakovaný kořenový news checkpoint odkazuje na shodný checkpoint stránky.
  Dart adaptér vše rozbalí před dosavadní validací/sestavením a cache.
- Pouze vyžádaný nový formát emituje tělový důkaz `f2`: raw Deflate úrovně1
  a doménově oddělený HMAC. Každý připravený codec dekóduje f1/f2 nezávisle
  na emisi. Nejprve ověří podpis, až pak rozbaluje s pevnou mezí výstupu;
  odmítne přebytečná data. Původní dekódovaný rozpočet i hodinový termín se
  nemění. Kompaktní důkaz není nová autorita ani serverová relace.
- Návrat po budoucím zapnutí musí použít tuto **připravenou kompatibilní**
  verzi se zapnutým dekódováním f2, pouze s vypnutou emisí. Libovolný starší
  binární server bez f2 podpory není pro otevřené nové klienty ověřený návrat.

Implementace: [delta](../../functions/feed_delta.js),
[výběr](../../functions/get_feed_page.js),
[store](../../functions/feed_block_index_store.js),
[codec](../../functions/feed_cursor.js),
[wire](../../functions/feed_wire.js),
[klient](../../lib/feed_delta_client.dart), [Dart wire](../../lib/feed_wire.dart).

## Měření a ověření

Reprodukovatelné sady:

```text
npm --prefix tools run test:feed-optimization
node --test functions/feed_cursor.test.js functions/feed_wire.test.js
flutter test test/feed_wire_test.dart test/feed_delta_client_test.dart
npm --prefix tools run test:delta-client
node tools/feed_read_projection.mjs
```

Emulátor je výslovně Standard `shoutout-rules-test` na127.0.0.1:8080;
fixture tento cíl vynucuje. Testovací identity/Auth/App Check jsou syntetické,
nikdy se nevolá živý provider. SDK měřič počítá i prázdné dotazy a opakování,
HTTP měřič používá skutečné nové loopback HTTP/1.1 spojení pro každou žádost.
Měří JSON, přenesená těla a zvlášť HTTP včetně hlaviček. Odpověď je identity,
gzip6 nebo Brotli4, žádost zůstává nekomprimované JSON. To nedokládá skutečné
cloudové vyjednávání komprese, TLS, cenu, latenci ani kapacitu5 000 relací.

Matrice50/200/2 000 zdrojů používá50 různých autorů a3 zapisované generace;
rozdíl jedné hotové stránky je100 SDK čtení (dva dokumenty na autora).
Při jediném sdíleném autorovi se ověřuje rozdíl pouze2, nikoli100. Přípravné
stránky, nezměněné kontroly ani jiné aplikací vyvolané odběry se nevydávají
za ušetřené. Výsledky nejsou nové produkční nastavení.

Pohybový průchod navíc měří původně opomenuté navazující požadavky: nový
výběr50 karet, doplnění chybějících těl a kontroly dvou již načtených stránek
(100 karet). [Projekce](../../tools/feed_read_projection.mjs) vyčísluje celý
tento konkrétní průchod. Dosavadní obecný model svůj samotný recenter nyní
výslovně označuje jako neúplný pohybový vzorek.

Zdroj měřené implementace: `33bbd09ab0fb6c883448386f94e49178da4d6356`.
[Trvalý strojový výsledek](../benchmarks/FEED_READ_OPTIMIZATION_2026-11-30.json)
má39 205 bytů, SHA256 `9ad19ef2d529dba31256f621a36840529b48074a8e56ae4bdab8a967d64ea483`.
Obsahuje pouze počty/velikosti, žádné skutečné tokeny, kontakty či texty účtů.

| SDK čtení –50 odlišných autorů,3 generace | Původní | Sloučená kontrola |
| --- | ---: | ---: |
| Cold50 zdrojů,50 těl | 325 | 225 |
| Cold200 zdrojů,50 těl | 332 | 232 |
| Cold2 000 zdrojů,50 těl | 336 | 236 |
| Warm obnova50/200/2 000,0 těl | 274 | 174 |
| Další stránka u200/2 000,50 těl | 318 | 218 |

V těchto čtecích případech0 zápisů. Počet autorů určuje úsporu; současně
zůstávají všechny přípravné/R5/aktérské/účtové kontroly. Cold bloková práce
se mírně liší od staršího vzorku, proto se porovnávají páry stejné nové fixture.

| Skutečné tělo HTTP odpovědi –200 zdrojů | Původní | Nový formát |
| --- | ---: | ---: |
| Cold JSON / gzip6 | 110 140 /24 328 B | 73 172 /19 263 B |
| Warm JSON / gzip6 | 62 111 /21 309 B | 30 438 /16 271 B |
| Warm Brotli4 | 18 484 B | 15 738 B |
| Doplnění1 těla –nekomprimovaná žádost | 22 613 B | 9 045 B |

Samotná warm gzip odpověď je menší o23,64 %, nikoli o přibližně51 %,
které vychází pouze ze syrového JSON. Nová malá žádost o stránku má navíc30 B
pro vyjednání formátu. Tabulka používá gzip kohortu pro JSON; náhodné podpisy
a časy způsobují malé rozdíly délky/komprimovatelnosti mezi jednotlivými voláními.
HTTP s hlavičkami je ve strojovém výsledku zvlášť, nezaměňuje se s velikostí těla.

| Celý konkrétní pohyb –gzip kohorta | Původní | Nová cesta |
| --- | ---: | ---: |
| Recenter / refill50 / retained50 / retained50 –SDK reads | 279 /212 /111 /111 | 179 /212 /111 /111 |
| Součet SDK reads /zápisů | 713 /0 | 613 /0 |
| Žádosti HTTP včetně hlaviček | 76 308 B | 35 579 B |
| Odpovědi HTTP včetně hlaviček | 47 035 B | 36 818 B |
| Počet callable požadavků | 4 | 4 |

Při čistě aritmetickém vynásobení téhož děje5 000 relacemi je to20 000
požadavků,3 565 000 →3 065 000 SDK reads a616 715 000 →361 985 000 HTTP bytů
oběma směry. Není to nový odhad návštěvnosti ani cloudový test. Původní
samotný recenter by navazující434 reads a další3 požadavky zcela vynechal.

Cílené kontroly: source33bbd09 emulátor14/14 bez skipů za61,95 s;
společný předchozí běh delta+optimalizace26/26 bez skipů za100,29 s, včetně
Chrome se starým i kompaktním vyjednáním a přerušeného doplnění; klientské
testy18/18, codec/wire/HTTP/projekce14/14 a tools195/195. Cílený Dart analyzátor
bez nálezů, lint prošel. Ověřeny aktér/autor/blokace/R5/generace měněné mezi
výběrem a finální transakcí, buffered metadata přípravného kurzoru, pevný
termín, f1/f2/pauza, chybný komprimovaný důkaz, neplatný wire a změna/smazání
klientského účtu při opožděné odpovědi. Místní unit běh Functions má263 pass
a999 záměrně přeskočených emulátorových deklarací; ty nejsou vydávány za unit
ověření. Úplné CI výše provedlo samostatné emulátorové sady.
Stažený Linux CI artefakt má16 čtecích/24 HTTP/24 pohybových měření a potvrdil
stejné100-read úspory ve všech8 párech. Celý pohyb713→613 reads,4 požadavky
a0 zápisů; HTTP velikosti se mírně liší podle časů/podpisů. Runtime kód měření
33bbd09 a CIe0789ac je shodný (mezi nimi pouze dokumentace/evidence).
Nasazení ani živá akceptace nové cesty se tím nedokládají.

## Audit závislostí tří generací

Poslední doložená DEV inventura z29.11.2026 čte feed-v3, zapisuje feed-v1/v2/v3
a malý stav pouzev3. V tomto úseku se živá inventura ani konfigurace nemění.

| Závislost v aktuálním kódu | Důsledek pro případné budoucí ukončení starých generací |
| --- | --- |
| `feed_runtime.prepareBatch` plánuje všechny `writeGenerationIds` před apply | Vynechání writeru ušetří práci, ale starý index přestane dostávat změny. Dnešní rozpočet450 platí společně. |
| Legacy reader ověřuje marker/inkarnaci a podpis, členství starého v1 indexu mezi writery nevyžaduje | Samotné odstranění ze seznamu writerů starý kurzor nezneplatní. Hodinový termín je jen jedna podmínka přechodu. |
| B4 `feed_card_backfill` střeží přesné `initialWriters`; rollback vrací reader na původní source a writery zachová | Existující rollback závisí na průběžně udržovaných starých datech. Před vypnutím je nutný jiný kompatibilní návrat/audit. |
| `feed_early_erasure_queue.inventory` stránkuje celou kolekci generací, ne pouze writery | Vyřazení writeru neodstraní účtové mazání staré generace. Změny controlu/inkarnací přestavují doklad dokončení. |
| `feed_normal_gc` hledá collectionGroup retiredRoots/gcJobs | Staré stromy, historie a rozpracované GC se samy neztratí vyřazením writeru. |
| B3/B4 přechodové operátory mají přesné vstupní předpoklady | Nejde o obecný ověřený operátor vyřazení generace. Nesmí se za něj vydávat. |

Podklady: [runtime](../../functions/feed_runtime.js),
[legacy reader](../../functions/get_feed_page.js),
[B4 backfill](../../functions/feed_card_backfill.js),
[účtová fronta](../../functions/feed_early_erasure_queue.js),
[GC](../../functions/feed_normal_gc.js).
Statický audit nedokládá, že nikdo starého klienta nepoužívá. **Žádná generace
se nyní nevypíná ani nemaže.** Případný další návrh musí zahrnout čtenáře,
návratovou verzi, účtové doklady, dokončení GC a teprve potom vymezený úklid.

## Další krok

Úplné CI tohoto vypnutého balíku je dokončené. Další konkrétní návrh je
DEV aktivace pouze getFeedPage/webu s kompatibilním návratem a pilotem níže;
typ komprese ověřit na skutečném HTTP zvlášť. Tři generace nyní zachovat. Cloudový
test5 000 relací, produkční škálování, rozpočet, monitoring a startovní brána
zůstávají otevřené. Váhy ani dokončené stavy stupnic se nemění; přidají se
ověřené podklady k již existujícím místním kapacitním položkám.

<a id="future-dev-proposal"></a>

### Konkrétní návrh následného DEV úseku

Po předložení tohoto postupu vlastník navázal pokynem pokračovat. Konkrétní
[prováděcí stav a důkazy](FEED_READ_DEV_ROLLOUT_2026-11-30.md) odlišují místní
přípravu, skutečný DEV rollout a dosud čekající klientský pilot. Následující
body zachovávají původní předložený rozsah.

1. Připravit aktivační konfiguraci a odpovídající regresní kontroly, řízený
   měřicí/pilotní nástroj a přesné návratové artefakty. Pro nový aktivační
   commit musí projít úplné CI. Dnešní dokončená místní sada se tím neopakuje
   jako nový produktový rozsah; mění se dosud výslovně zakázaná živá aktivace.
2. Předem porovnat aktuální DEV zdroj/prostředky getFeedPage a Hosting,
   indexový control/inkarnaci a konfiguraci, bez přepisování jiných změn.
   Pouze `shoutout-dev-46c81`: nasadit stávající getFeedPage v europe-west3
   se společnou kontrolou a schopností kompaktní odpovědi, potom DEV web
   s požadavkem nového formátu. Zachovat min0/max1,concurrency1,256 MiB,15 s.
   Žádné další Functions, Rules, indexy, služby, klíče nebo plánovače.
3. Při dostupném klientu nejvýše2 nové24h syntetické Shouty pod existujícími
   Bright_Otter_182/TestBusiness. Porovnat skutečné HTTP vyjednání/kompresi,
   cold/warm/chybějící tělo, čtení/přečtení a reakce; nezaměnit DEV pilot
   na2 kartách za ověření5 000 relací. Místní fixture50/200/2 000 zůstane
   reprodukovatelným srovnáním, nevytváří se kvůli ní další živá data.
4. Ověřit starého klienta i nového otevřeného klienta při návratu: použít
   připravený server/web tohoto vypnutého balíku s dekódováním f1/f2,
   nikoli libovolnou starší verzi. Návrat vypne emisní/klientskou volbu,
   nemění generace, původní hodinové termíny ani data. Potom obnovit schválenou
   aktivaci a ověřit skutečné zdroje/artefakty.
5. Odstranit pouze2 nové testovací Shouty schválenou vlastní serverovou
   cestou; historii, archiv a potvrzení ponechat běžným lhůtám. Žádné nové
   Auth účty, reset kvót ani zásah do původního obsahu/pending žádosti.
   Případné ruční úkony seskupit až na konec při nedostupném klientském ovládání.

Tento dokument sám nic neaktivuje a nezavádí placený zátěžový test.
Cloudový kapacitní cíl, nákladový rozpočet a ukončení starých generací mají
vlastní navazující rozhodnutí; nejsou skrytou součástí tohoto DEV pilotu.
