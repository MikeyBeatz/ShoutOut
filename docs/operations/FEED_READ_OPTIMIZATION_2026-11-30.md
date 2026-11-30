# Místní optimalizace čtení feedu – 30. listopadu 2026

Navazuje na [současné kapacitní měření](CAPACITY_CURRENT_STACK_2026-11-30.md).
Vlastník schválil celý konkrétní místní balík: společnou kontrolu autorů,
volitelný menší přenos, skutečný místní HTTP přenos s kompresí, úplnější
pohybový průchod a audit tří generací. Bez nasazení, živých dat, Auth účtů,
Rules, retence či změny prostředků. Nové serverové i klientské volby jsou
výchozí **false**. Tento dokument není souhlas s jejich aktivací.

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

Průběžné cílené testy prošly; společná sada včetně Chrome a závěrečné
zdrojové měření/úplné CI se dokončují. Konečné důkazy budou doplněny níže.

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

Dokončit tento vypnutý balík, doložit společné úplné CI a přesné výsledky.
Podle nich předložit konkrétní DEV aktivaci s návratem a pilotem. Cloudový
test5 000 relací, produkční škálování, rozpočet, monitoring a startovní brána
zůstávají otevřené. Váhy ani dokončené stavy stupnic se nemění; přidají se
ověřené podklady k již existujícím místním kapacitním položkám.
