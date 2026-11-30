# Odložené přečtení a načtení feedu

## Nález a schválený rozsah

Při skutečném pilotu [optimalizovaného čtení](FEED_READ_DEV_ROLLOUT_2026-11-30.md)
fungoval TestBusiness, zatímco Bright_Otter_182 po přepnutí i Ctrl+R
hlásil chybu feedu. Čtecí kontrola místní IndexedDB potvrdila jednu čekající
značku u Bright a žádnou u Business. Zdroj byl deleted, s dosud platnou
retencí značky a nezměněným původním dokumentem. Serverová volání feedu i
obou read Functions vracela 200. Blokace byla reprodukována místně bez zápisů.

Server správně vrací deferred pro nedostupný obsah, aby neprozrazoval shodu
neveřejného textu. Klient ale podmiňoval celý B3 feed příznakem
synchronizationComplete, který zůstává false při jediném deferred záznamu.
Příčinou nebyl požadavek na Business roli. Obecný kód unknown samotnou
příčinu nerozlišoval; report-only CSP nebylo důkazem této blokace.

Vlastník schválil klientskou opravu, regrese a po úplném CI pouze DEV web
shoutout-dev-46c81. Zachovat značky, frontu, retenci a původní dva 24h Shouty
A/B. Žádné nové fixture/Auth, změny Functions, Rules, prostředků, kvót nebo
serverového protokolu; produkce/main se nemění.

## Oprava

- [Koordinátor](../../lib/read_sync_controller.dart) ponechává dosavadní
  synchronizationComplete. Nové feedSnapshotReady potvrzuje celý stažený
  snapshot a platně obslouženou hranici fronty, také když část uploadu zůstává
  deferred. Offline, chybná odpověď a přerušená/cizí relace dál bránu zastaví.
- [Čtecí relace](../../lib/read_tracking_controller.dart) tuto hranici ověří
  před novým feedem. Odložené značky zůstávají přečtené i ve frontě;
  jejich běžné opakování a konec expirace +7 dní se nemění.
- [Stránková brána](../../lib/feed_page_gateway.dart) kontroluje validované
  nepřečtené karty před zveřejněním celé stránky, také u kompatibilního V1.
  [Home](../../lib/src/home.dart) předává přesnou identitu obsahu a platnost.
- Pouze při nedokončeném uploadu [úložiště](../../lib/read_state_store.dart)
  provede bodové lokální vyhledání nejvýše 50 vybraných identit. Sekvence
  patří do poslední dokončené hranice; novější čtení během přenosu
  nepřesouvá kartu v rozpracované relaci. Uložená syncEpoch musí stále
  odpovídat: souběžná synchronizace jiné karty zneplatní starou hranici.
- Znovu dostupný obsah se při startu/ruční obnově potvrdí dosavadním
  syncReadBatch v dávkách nejvýše 32. Potvrzení přesně odpovídá ID, hashi
  a okamžiku expirace; UTC/lokální zápis se porovnává podle epochy.
  Původní snapshot se zahodí a nejvýše jednou bezpečně obnoví v rámci
  dosavadních 32 přípravných požadavků. Další konflikt nezveřejní chybnou stránku.
- Další stránka a GPS pohyb synchronizaci nezahajují. Zjištěný návrat
  odloženého obsahu vyžádá obnovu; původní karty a scroll zůstávají.
  Hodinová hranice, řazení a serverová pravidla výběru zůstávají platné.
- [IndexedDB](../../lib/indexed_read_state_store.dart) zůstává v3 bez migrace.
  Potvrzení/opětovné odložení porovnává sekvenci fronty; opožděná odpověď
  nesmaže novější inkarnaci. Transakční ochrana smazané relace zůstává.

Běžný úspěšně synchronizovaný klient nemá nový cloudový požadavek ani bodové
vyhledávání fronty. U odloženého nedostupného obsahu přibude jen omezená místní
kontrola vybraných karet; znovu dostupný obsah používá původní účetní kvótu
a adaptivní zmenšování dávky. Nevzniká nový časovač.

## Ověření a další krok

[Regrese klientského řetězce](../../test/feed_deferred_read_test.dart) pokrývají
smazaný/skrytý/blokovaný/chybějící zdroj, návrat a řazení, novější čtení,
změnu obsahu, přetrvávající konflikt, offline/chybné/ztracené potvrzení,
50 položek jako 32+18, změnu účtu/souběh synchronizace, V1, další stránku a pohyb.
[Chrome regrese](../../test/read_state_store_browser.dart) ověřují skutečnou
IndexedDB, studený restart, hranici sekvence a ochranu novějšího/smazaného záznamu.

Místní společný průchod: 734 klientských testů. Po závěrečné revizi dalších
60 cílených regresí, 21 skutečných Chrome testů a 200 nástrojových testů;
analyzátor, formát, odkazy a metriky bez nálezů. Úpravy stávajících vah/stavů
neproběhly; přibyly pouze důkazy v existujících úsecích B2 v3/B3.
Zdroj `f75259b99c738c74746202f4e4ee559da98172e9` má
[úspěšné úplné CI 46467301705](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46467301705).
Vlastník po vydání ve stejném původně chybujícím prohlížeči pod Bright_Otter_182
potvrdil funkční feed Nejblíž / 50 km / všechny kategorie i stávající A/B:
„vše funguje“. Tím je původní klientská blokace živě ověřená jako opravená;
nejde o dokončení celého níže uvedeného přenosového/kompatibilního pilotu.

Pouze DEV Hosting `shoutout-dev-46c81` byl vydán jako `e78997b97b033e01`.
Čistý release `build/releases/feed-deferred-f75259b` má odpovídající manifest;
proti předchozímu webu se mění jen main.dart.js. Čerstvá kontrola před vydáním
a úplná kontrola po něm: 68 veřejných hashů + 5 souborů druhé DEV adresy,
všech 36 Functions, Firestore/Storage Rules, oba joby, konfigurace a hudba,
4 původní zdroje + 2 stávající A/B, 3 žádosti včetně updateTime, feed control
a inkarnace feed-v3 zachované. Tento úsek neměl živé datové ani Auth zápisy.
Soukromé důkazy v release: build/deferred-predeploy.json,
build/deferred-verify.json a build/deferred-ci-success.json. První veřejné
čtení pomocného symbols souboru nebylo úspěšné; samostatné opakování i celý
další hashový průchod prošly. Podmínky ověření nebyly zmírněné.

Původně chybující Bright feed ve stejném prohlížeči je již potvrzený; vymazání
IndexedDB nebylo součástí opravy ani testovacího postupu. Dál skutečným
přihlášeným SDK ověřit cold/warm/doplnění a HTTP Content-Encoding pouze
stávajících A/B.
Při původním kompatibilním pilotu použít pro starý e0789ac web TestBusiness
s prázdnou frontou; tato historická verze známou chybu neřeší. Nový klient
musí zůstat otevřený pod stejným TestBusiness pro důkazy kurzorů přes obě
serverové fáze; druhá karta nesmí změnit sdílený Auth účet. Po dočasném návratu
vrátit opravený f75259b web. Serverový operátor zůstává 13c4212. Potom vlastní smazání A/B
běžným klientem a ověření normálních lhůt.

Váhy/stavy stupnic se nemění: doplňujeme důkaz opravy existujícího B2/B3.
Cloudová kapacita 5 000 relací ani celý odložený pilot tím nejsou doložené.
