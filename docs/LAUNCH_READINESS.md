# ShoutOut – připravenost před veřejným spuštěním

## Nový právní milník

- [x] Prověřit a naplánovat registraci evropské ochranné známky ShoutOut:
  rešerši kolizí, vlastníka, relevantní třídy výrobků a služeb, rozpočet a termín
  podání u EUIPO; před podáním využít odbornou právní kontrolu.

Tento dokument je hlavní kontrolní seznam pro rozhodnutí, zda lze veřejně
spustit webové MVP pro běžné uživatele a Business účty. Nejde o marketingový
plán. Jednotlivé implementační úkoly a jejich technické podrobnosti zůstávají v
[BACKLOG](BACKLOG.md) a specializovaných plánech, pořadí je v [TODO](TODO.md);
povinné ruční scénáře jsou v [TESTING](operations/TESTING.md).

Webové MVP zahrnuje všechny současné webové funkce a dokončení rozpracovaných
toků běžného a Business účtu. Moderátorské rozhraní musí umožnit bezpečný
provoz. Mobilní vydání a placená Business monetizace následují po webovém MVP;
jejich postupy a produktová rozhodnutí zůstávají zachované v navazujících
plánech. Změna rozsahu MVP musí být zapsaná současně zde i v `docs/TODO.md`.
Checkboxy pod nadpisy **Pozdější mobilní distribuce** a **Pozdější Business
monetizace** ani produktové metriky v části 7 neblokují webové vydání.

<a id="application-before-production"></a>

**Pořadí potvrzené vlastníkem14. prosince2026:** nejdřív dokončit aplikaci
v DEV, její funkční/bezpečnostní/právní části a testy, potom závěrečnou
optimalizaci a regresi výsledného zdroje. Teprve poté připravit a ověřit
produkční instalaci, provozní pojistky a vydání aplikace na vlastní doméně.
Dosavadní místní produkční profil a čtecí inventura se zachovávají; další
instalační balík je odložený. Produkční ověření ani ostatní podmínky této
startovní brány se nevynechávají a nepovažují se za splněné dokončením DEV.

<a id="completed-work-review"></a>

## Souhrnná revize dosavadních kroků před společnou regresí

Naplánováno vlastníkem 26. listopadu a výslovně schváleno/provedeno
27. listopadu 2026 po dokončení archivního pilotu.
[Výsledný revizní protokol](operations/MVP_COMPLETED_WORK_REVIEW_2026-11-27.md) obsahuje přesný zdroj, skutečný DEV,
testy, šest nálezů a navazující regresní matici. Zaškrtnutí níže dokládá
provedení revize, nikoli opravu jejích nálezů nebo dokončení mvp-20/mvp-24.
Pevné váhy ani procenta se samotným auditem nezvyšují.

- [x] Porovnat aktuální kód, konfiguraci, skutečné DEV revize a doložené CI
  se stavem TODO/BACKLOG/PROJECT_STATUS/progress.json; odlišit místní přípravu,
  nasazení, přijatý ruční průchod a stále otevřené podmínky.
- [x] Projít společné návaznosti feedu/přečtení/cache, reakcí a komentářů,
  mazání účtu, moderace/Business a všech archivních kopií; hledat zbylé přímé
  zápisy, obcházení oprávnění, ztrátu auditu a rozpory retenčních termínů.
- [x] Přezkoumat staré i otevřené klienty, migrace/indexy, návratové verze,
  pokračování úklidu, provozní dluh a dosud neověřené kapacitní/nákladové předpoklady.
- [x] Ověřit návaznosti dokumentů a právních verzí; sepsat konkrétní nálezy,
  závažnost, důkazy a cílené opakované testy. Opravy mimo schválený rozsah
  předložit zvlášť, neoznačovat pouhý zápis nálezu za vyřešení.

Výstup je revizní záznam s přesným zdrojem a rozhodnutím o každém nálezu,
na něj navazuje matice společné regrese. Revize patří do existujících
ověřovacích/startovních úseků; pevné váhy milníků se nezvyšují.
Samotná aktivace nového archivu v DEV má navíc užší
[integrační revizi před přechodem](MVP_SERVER_PLAN.md#content-lifecycle-integration-review).

<a id="capacity-target"></a>

## Kapacitní cíl MVP

<a id="final-optimization"></a>

### Aktuální rozhodnutí vlastníka – 12. prosince 2026

Dosavadní zátěžová kampaň a její stupně jsou **zrušené**. Její dokončení
není podmínkou startu MVP a staré souhlasy neopravňují k dalšímu běhu.
Na konec MVP patří [závěrečná optimalizace](operations/MVP_FINAL_OPTIMIZATION.md):
změřit hotové uživatelské cesty, odstranit doložená úzká místa, zbytečné
databázové operace/přenosy a ověřit plynulost a průběžnou údržbu. Nad výsledkem
provést regresi a uvést skutečně ověřené provozní meze.

Původních 100 000 účtů / 5 000 souběžných relací není naměřenou kapacitou
ani novým tvrzením o připravenosti. Tyto návrhové cíle se neoznačí za splněné.
Ostatní funkční, právní, bezpečnostní a provozní podmínky vydání se neruší;
monitoring, rozpočty, obnova a rollback nadále patří do startovní brány.

### Historický kapacitní plán před zrušením kampaně

Následující původní návrhy a důkazy se zachovávají pro dohledatelnost.
Nejsou aktuálním pokynem obnovit zátěž nebo samostatnou povinností ji dokončit.

**Schválené upřesnění vlastníka, 12. listopadu 2026:** MVP i navazující
aplikace mají podporovat 100 000 registrovaných účtů. Jde o celkový počet
účtů. V navazující odpovědi vlastník zvolil **5 000 současně aktivních
uživatelů** jako kapacitní špičku. Počet denně aktivních z toho neodvozovat.
Současná kapacita pro tento cíl není prokázaná.

**Schválený cíl:** 5 000 současně aktivních uživatelů. Postupné ověření
navrhnout přes 100 / 500 / 1 000 / 2 500 / 5 000. Volba 5 000 nahrazuje
předchozí návrh špičky 1 000; není odhadem skutečné návštěvnosti ani zárukou
kapacity současného releasu. Délky, akce a stop podmínky jsou nově
[připravené jako konkrétní návrh](operations/CLOUD_CAPACITY_TEST_PREPARATION.md),
ne jako schválené spuštění nebo dosažený výsledek.
Počítat aktivní relace provádějící dohodnuté akce, ne pouze otevřená nečinná okna.

Před tvrzením o splnění kapacity:

- Popsat zátěžový profil: četnost otevření/stránkování/obnovy feedu, čtení,
  publikování, komentářů, reakcí a synchronizace; běžný provoz i nárazový návrat
  klientů. Rozlišit geograficky rozloženou zátěž a hustou aktivitu jedné oblasti.
- Ověřit datovou velikost pro 100 000 profilů včetně souvisejících dat.
  Samotný počet účtů neurčuje objem Shoutů, historie, soukromých dat ani retence;
  tyto objemy a aktivitu zvlášť uvést v reprodukovatelném scénáři.
- Prověřit celý kritický řetězec, nejen synchronizaci B2: uživatelské Functions,
  společné indexové zápisy, čítače, listenery, plánované úlohy, Auth/App Check
  a závislé služby. Návrh musí mít kapacitu i pro průběžný úklid bez rostoucího dluhu.
- Připravit oddělené DEV/produkční parametry automatického škálování, souběhu
  a front. Konkrétní hodnoty určit měřením a kontrolou sdíleného stavu; nepřebírat
  max. 1 / concurrency 1 jako ověřenou produkční kapacitu. Limity jednoho účtu
  a celková kapacita služby jsou samostatné věci.
- Před živým zátěžovým testem schválit cíle odezvy/chybovosti a scénář, délku,
  prostředí, prostředky a nákladový rozpočet. Měřit p95/p99, studené starty,
  fronty, odmítnutí, transakční konflikty/retry, obnovu po špičce a operace
  na jednu akci. Emulátor dokládá správnost, ne kapacitu cloudové infrastruktury.
- Doložit přesný commit, konfiguraci a výsledky. Dosavadní rozpočet
  5 000 Kč/měsíc není potvrzení ceny pro tento provozní profil; požadavek na
  100 000 účtů sám neopravňuje zvýšit výdaje nebo spustit placený zátěžový test.

Tato část rozšiřuje provozní akceptaci existující startovní brány; samotný
zápis nezavírá milník. Nezakládat 100 000 skutečných Auth účtů pro pouhou
simulaci velikosti. Implementace, živé testy a případné změny infrastruktury
se předloží s konkrétním rozsahem. Nyní se žádné nastavení ani živá data nemění.

### Předběžná kontrola kódu, 12. listopadu 2026

Potvrzené hranice na zdroji 693663d, nikoli nový živý audit:

- Uživatelské callables v `functions/content.js` mají maxInstances 1 a
  concurrency 1. Jedna funkce tedy nemá povolené paralelní obsluhování více
  požadavků; výkon pro schválenou špičku se dosud neměřil.
- `functions/feed_block_index_store.js` transakčně mění společný kořen
  `cells/{cell}` dotčené oblasti. Také Shout reakce používají index writer.
  Riziko souběžného zápisu v husté oblasti je třeba změřit; z kódu nelze
  samotného určit maximální propustnost nebo nutnost rozdělení těchto zápisů.
- `cleanup_operation_receipts.js` připouští nejvýše 500 prohlédnutých potvrzení
  na běh, `receipt_cleanup_schedule.js` jej volá jednou denně. Účtový worker
  má maxJobs 1 a pageSize 50; indexová údržba má úsek 32 kroků / 10 s.
  Jde o skutečné pevné meze práce, ne ověřenou kapacitu většího provozu.
- B2 záznamy a revize jsou oddělené podle UID; nevytvářejí jeden globální
  zapisovaný read dokument. Samostatně prověřit návraty více zařízení téhož
  účtu. Navržený globální přepínač B2 je čtený guard, ne čítač všech požadavků.

Starší ilustrační výpočet (nově není cílovou politikou): pokud všech 5 000 klientů má co odeslat každých 10 s,
vzniká průměrně 500 B2 uploadů/s, ne 5 000 požadavků za sekundu. Synchronní
návrat klientů může být výrazně prudší; interval bez rozložení nezaručuje
rovnoměrnou zátěž. Toto není naměřená aktivita uživatelů ani cena.
Vlastník následně zvolil sync jen při spuštění/obnově; platí
[nová politika](plans/feed/FEED_READING_POLICY.md#refresh-boundary-policy).

<a id="capacity-local-proposal"></a>

### Schválený lokální kapacitní úsek

Před implementací dosavadního B2 runtime připravit jeden místní kapacitní
podklad pro schválený cíl: reprodukovatelný model 100 000 profilových identit
a 5 000 aktivních relací s výslovnými četnostmi akcí, potřebným počtem operací
a přírůstkem úklidového dluhu. Nezakládat pro model skutečné Auth účty.

Přidat lokální měřicí nástroj a cílené emulátorové regrese existujících jader:
více UID, společná geografická oblast, reakce na stejný Shout, oddělení B2
účtů, restart a bezpečné pokračování úklidu. Souběžnost místního generátoru
omezit podle prostředí; 5 000 simulovaných relací nemusí být 5 000 OS procesů.
Lokální výsledky označit jako důkaz správnosti/model operací, nikdy jako
cloudový test 5 000 současných uživatelů. Zatím neměnit produkční datový model
ani způsob zápisu jen na základě teoretického rizika.

Výstup: konkrétní profil, návrh podmínek odezvy/chybovosti, kapacitní tabulka
pro jednotlivé cesty, varianty automatického škálování a úklidu s omezeními,
revize B2 runtime návrhu, dokumentace, commit/push a CI. Teprve podle výsledků
předložit nezbytné zdrojové změny a samostatný nákladově omezený cloudový test.
Vlastník tento lokální úsek schválil po vysvětlení; současně upřesnil spouštěče
obnovy/synchronizace a požadavek na úsporný, škálovatelný systém. Bez nasazení, změn živých kvót,
placeného zátěžového testu, nových služeb, migrací nebo Auth účtů.
Lokální úsek je uzavřený po success CI zdroje 4024e49 (43254458838).
[Model, lokální výsledky a revize dalšího postupu](operations/CAPACITY_AND_SCALING.md).
Kapacita veřejného cloudu tím doložená není.

<a id="capacity-current-local"></a>

### Současné adaptéry – schválené místní rozšíření, 30. listopadu

Po geografii MVP-13 vlastník schválil jeden společný balík aktualizovaného
modelu B2–B4/archivu/údržby a měření skutečných adaptérů při souběhu1/4/8/16.
Porovnává jednu/tři generace bez jejich rušení, studené/teplé stránky,
novinky, B2 fronty1 000/10 000, reakce a pokračování úklidového dluhu.
[Rozsah, výsledky a další podmínky](operations/CAPACITY_CURRENT_STACK_2026-11-30.md).
SDK operace a JSON přenosy nejsou cloudový load test ani účet.

Navazující schválený [místní optimalizační balík](operations/FEED_READ_OPTIMIZATION_2026-11-30.md)
má vypnutou implementaci a skutečné HTTP měření včetně navazujícího pohybu.
Nerušit generace ani nezapočítat tento výsledek jako cloudovou kapacitu.

Čtecí inventura po geografickém pilotu potvrdila dvě minutové úlohy,
reader feed-v3 a tři udržované generace. Starý údaj500 receipt/den výše
patří pouze listopadovému historickému checkpointu. Dnešní retenční fáze mají
nejvýše500 prohlédnutých dokumentů za běh a po úplném průchodu24h klid;
skutečný odtok při špičce zůstává k cloudovému ověření.

Balík nezapíná infrastrukturu, nedělá živé zápisy ani placené zkoušky.
Před cloudovým experimentem zůstává schválení rozpočtu, profilů, SLO,
izolace a stop podmínek. Měřená produkční konfigurace a dlouhodobá kapacita
údržby zůstávají otevřené; dosavadní lokální body se nezapočítávají znovu.

## 1. Produkční prostředí a bezpečné nasazení

- [ ] Připravit existující produkční projekt `shoutout-production-a1b34`
  pro aplikaci, oddělený od vývoje; aplikace a vstupní stránka musí mít
  samostatné Hosting weby a přesné cíle nasazení.
- [ ] Přidat bezpečné přepínání vývojové a produkční konfigurace.
- [ ] Zabránit seedovacím, testovacím a migračním nástrojům zasáhnout produkci.
- [ ] Vytvořit minimálně oprávněné service accounts a uložit klíče a hesla mimo
  Git.
- [ ] Prověřit historii Gitu na privátní klíče, hesla a service-account soubory.
- [ ] Připravit a vyzkoušet nasazení, rollback, obnovu a řešení částečného
  selhání.
- [ ] Nastavit rozpočty, nákladové limity, kvóty a upozornění.
- [ ] Připojit vlastní doménu, autorizované Auth domény a správnou Action URL.
- [ ] Nastavit veřejný název, odesílatele a lokalizované e-mailové šablony.
- [ ] Omezit produkční Geoapify klíč na správné domény a nastavit kvótu.
- [ ] Nakonfigurovat App Check pro produkční web, nejprve sledovat
  metriky a až potom zapnout vynucení.
- [ ] Dokončit ochranu webového klienta a registrace proti zneužití.
- [ ] Aktivovat placené serverové služby až po dokončení bezplatných příprav a
  pouze v rozsahu nezbytném pro bezpečné webové MVP.

## 2. Webová aplikace a veřejná distribuce MVP

- [ ] Připravit `go.shoutout-app.eu` a app Hosting site ve společném
  projektu `shoutout-production-a1b34`; vstupní stránka
  na `shoutout-app.eu` má vlastní Hosting site a tlačítko do aplikace.
  Doména, DNS, HTTPS a oddělený app site jsou ověřené a přípravný milník
  v TODO je dokončený. Tento širší checkbox zůstává otevřený: tlačítko je
  připravené lokálně a zveřejní se při zprovoznění produkční aplikace.
- [ ] Sestavit a nasadit produkční web s konfigurací správného Firebase
  projektu, Auth Action URL a autorizovaných domén.
- [ ] Ověřit, že běžný účet má na webu feed a tvorbu Shoutů, Business účet své
  funkce a moderátorské cesty jsou přístupné pouze oprávněným rolím.
- [ ] Ověřit, že veřejné odkazy vedou výhradně do produkčního prostředí.

### Pozdější mobilní distribuce

Podrobný postup a časově citlivé požadavky obchodů zůstávají v plánu
[mobilního testování a distribuce](plans/roadmap/MOBILE_DISTRIBUTION_PLAN.md); před placením
nebo uploadem je znovu ověřte u Googlu a Applu.

- [ ] Dokončit podepsaný Android release a bezpečně zálohovat produkční klíč.
- [ ] Připravit Google Play záznam, ochranu dat, věkové hodnocení a materiály.
- [ ] Projít požadovaným interním nebo uzavřeným testováním Google Play.
- [ ] Připojit iOS projekt k produkčnímu Firebase a doplnit podpisy, oprávnění,
  polohu a ostatní používané služby.
- [ ] Otestovat iOS build na skutečném iPhonu.
- [ ] Připravit App Store Connect a projít schválením App Store.
- [ ] Vydat Android i iOS pro běžné i privilegované účty. Produkční web zůstává
  dostupný běžným i Business účtům.

## 3. Stabilita hlavních uživatelských cest

Aktuální [matice MVP-19/20](operations/WEB_REGRESSION_2026-12-13.md) je zdrojem
opakovatelných scénářů. [Kontrola z 22. prosince](operations/WEB_REGRESSION_2026-12-13.md#manual-dec22)
uzavřela MVP-19 včetně klávesnice a VoiceOver. [Kontrola sítě v Chromu](operations/WEB_REGRESSION_2026-12-13.md#network-dec27)
spolu s [automatickou kontrolou posunu](../test/spatial_feed_view_test.dart)
uzavřela síťovou část MVP-20 v DEV.
Níže se hodnotí výsledná verze před vydáním.
Již přijaté piloty využij jako důkazy podle rozsahu matice.

- [ ] Ověřit první otevření, přihlášení, odhlášení a návrat do webové aplikace.
- [ ] Ověřit běžnou registraci, potvrzení e-mailu, přezdívku, avatar a onboarding.
- [ ] Ověřit Business registraci, potvrzení e-mailu, čekací stav, zrušení žádosti
  a administrátorské schválení.
- [ ] Ověřit reset hesla včetně neplatného, použitého a expirovaného odkazu.
- [ ] Ověřit smazání účtu, okamžité odhlášení, opětovné použití stejného e-mailu
  a zmizení jeho obsahu z aplikace.
- [ ] Ověřit vytvoření Shoutu v mobilním i desktopovém prohlížeči mimo
  Litoměřice.
- [ ] Ověřit feed, maximum vzdálenosti v Nastavení, řazení, kategorie a navigaci.
- [ ] Ověřit Shouty, komentáře, odpovědi, reakce, ukládání a expiraci.
- [ ] Ověřit Follow, veřejné profily, blokování a hlášení.
- [ ] Ověřit oznámení uvnitř aplikace a uživatelské preference.
- [ ] Ověřit Business pobočky, jejich názvy, adresy a polohu Shoutů.
- [ ] Ověřit zvýraznění, propagační okénko a prodlouženou platnost.
- [ ] Ověřit Business ověření, hlášení chyb, postihy, jejich zrušení a audit.
- [ ] Na výsledné verzi ověřit pomalé a přerušované připojení včetně
  zápisu při výpadku. Zohlednit [přijaté výsledky z DEV](operations/WEB_REGRESSION_2026-12-13.md#network-dec27).
- [ ] Otestovat světlý, tmavý a systémový režim a všech deset jazyků.
- [ ] Doložit klávesnicový a skutečný čtečkový průchod podle matice; automatickou
  sémantiku nezaměňovat za živé čtení v prohlížeči.
- [ ] Otestovat mobilní web i desktop v podporovaných šířkách.
- [ ] Spustit webový build a relevantní CI a odstranit blokující chyby release
  kandidáta.

Testy fyzického Androidu a iPhonu zůstávají podmínkou pozdějšího mobilního
vydání podle `operations/TESTING.md` a `plans/roadmap/MOBILE_DISTRIBUTION_PLAN.md`.

## 4. Business základ pro webové MVP

- [ ] V předstartovní kontrole doložit již schválená kritéria ručního posouzení,
  duplicity, sporů a oprav podle `reference/BUSINESS_VERIFICATION.md` a navázat
  na přijaté DEV průchody. Nejde o nové rozhodování již schválených pravidel.
- [ ] Pro cílové prostředí doložit omezení oprávnění, důvod a audit při
  zamítnutí žádosti i pozastavení firmy. [Průchod v DEV](plans/BUSINESS_PILOT_COMPLETION.md#owner-deletion-complete)
  a [místní ověření publikace na pobočkách](operations/WEB_REGRESSION_2026-12-13.md#business-suspension-review-dec30)
  jsou uzavřené.
- [ ] Ověřit celý tok Business účtu od registrace a aktivace přes pobočky a
  vlastní logo až po publikování a bezplatnou propagaci.
- [ ] Doložit pro cílové prostředí [ruční prémium po pobočkách](plans/BUSINESS_BRANCH_PREMIUM.md#branch-pilot-complete),
  [samostatné publikační kvóty](plans/BUSINESS_BRANCH_PUBLICATION_LIMITS.md#functional-pilot-complete)
  a [společný limit propagací firmy](plans/BUSINESS_PROMO_LIMIT.md#dev-pilot-complete).
  Nárok a použití musí zůstat oddělené od budoucí ceny.
- [ ] Odstranit položku **Tokeny** a skrýt **Nákupy a faktury** i nefunkční
  statistiky propagace; ověřit, že web nenabízí slepé platební cesty ani
  tokenové texty.

### Pozdější Business monetizace

- [ ] Schválit podobu předplatného, ceny, období a rozsah placených Business
  oprávnění bez tokenového modelu.
- [ ] Zavést serverově řízený stav předplatného, audit a oprávnění, která si
  klient nemůže sám přiznat.
- [ ] Navrhnout a implementovat platební tok předplatného; dosavadní záměr
  Stripe, karty, Apple Pay a Google Pay ověřit pro zvolený model a platformy,
  serverové potvrzení zpracovávat idempotentně.
- [ ] Dokončit fakturaci, DPH/VAT, měny, doklady, refundace a chargebacky.
- [ ] Důvěryhodně měřit a zobrazit Business dosah, zobrazení, rozkliknutí a
  související monetizační metriky.
- [ ] Navrhnout správu předplatného a dokladů v Business rozhraní a uzavřít
  Founder zvýhodnění, případný větší dosah a kosmetickou nabídku.

## 5. Důvěryhodné serverové procesy

Pro rozhodnutí o vydání doložit níže uvedená kritéria v cílovém prostředí.
Výsledky v DEV jsou v [souhrnu serverových operací](PROJECT_STATUS.md#serverova-brana).

- [ ] Zajistit okamžité skrytí obsahu zablokovaného nebo smazaného účtu.
- [ ] Automatizovat dokončení žádosti o smazání účtu a 60denní retenci.
- [ ] Automatizovat expiraci Shoutů a odstranění jejich podkolekcí.
- [ ] Zabránit upravenému klientovi podvrhnout autora, čas, polohu nebo čítače.
- [ ] Zavést serverové limity, idempotenci a základní ochranu proti spamu.
- [ ] Přesunout citlivé moderátorské operace do serverového toku s auditem.
- [ ] Zapnout geografické obohacení pro regionální moderaci a provést backfill.
- [ ] Monitorovat selhání automatizací a bezpečně opakovat nedokončené operace.
- [ ] Před veřejným provozem výslovně schválit případná zbývající rizika.

## 6. Právní a provozní připravenost

- [ ] Doplnit skutečného provozovatele, funkční kontaktní adresu a podporu.
- [ ] Projít s právníkem [finální podklady](plans/MVP_21_LEGAL_REVIEW.md#counsel-review)
  včetně podmínek, zásad ochrany osobních údajů a pravidel komunity.
  Zaznamenat rozsah, verzi a vypořádání připomínek před veřejným vydáním.
- [ ] Sladit právní texty se skutečným zpracováním dat a retencí.
- [ ] Připravit proces pro přístup, opravu, export a odstranění osobních dat.
- [ ] Určit odpovědnost za hlášení, moderaci, Business ověřování a incidenty.
- [ ] Připravit eskalace, odvolání a reakci na právní požadavky.
- [ ] Nastavit zálohování Firestore a prakticky ověřit obnovu.
- [ ] Provést kontrolu Rules, IAM, service accounts, tajemství,
  závislostí, logů a záloh.
- [ ] Odstranit z produkce testovací účty, demo data a vývojové přístupy.

## 7. Měření pro navazující produktový rozvoj

Provozní monitoring, náklady a bezpečnostní signály jsou podmínkou webového
MVP v části 1. Následující produktové a akviziční metriky zůstávají plánované
pro navazující vyhodnocování a marketing.

- [ ] Definovat aktivního uživatele, aktivního autora a užitečnou akci.
- [ ] Měřit dokončenou registraci a první užitečnou akci během prvního dne.
- [ ] Měřit aktivní autory, nové Shouty a reakce do dvou hodin.
- [ ] Měřit návrat uživatele po týdnu a ve čtvrtém týdnu.
- [ ] Označit zdroje uživatelů a akviziční kanály.
- [ ] Připravit jednoduchý interní dashboard a týdenní výstup.
- [ ] Ověřit správnost měření a minimalizaci osobních údajů.
- [ ] Určit vlastníka dashboardu a pravidelný termín kontroly.

## 8. Historický rozsah neblokující původní omezený pilot

Následující seznam zachovává původní rozhodnutí pro dříve uvažovaný omezený
Android/web pilot. Rozšířená definice MVP z 30. srpna 2026 jej následně
nahradila. Od 20. října 2026 je platným cílem veřejné webové MVP; mobilní
distribuce a placená Business monetizace následují až po něm.

- původně zvažované Business tokeny (20. října 2026 zrušené), ceny, platby a
  Stripe; budoucí monetizace má mít podobu předplatného;
- skutečné zpoplatnění Business funkcí;
- vlastní Business logo ukládané ve Firebase Storage;
- obrázkové přílohy hlášení chyby;
- karma, achievementy a žebříčky;
- velké placené kampaně a rozšiřování do dalších měst.

## 9. Rozhodovací brána

Veřejné webové MVP lze spustit, pouze pokud:

- [ ] produkční web na dohodnuté subdoméně je veřejný a stabilní;
- [ ] produkční prostředí je oddělené a chráněné;
- [ ] hlavní uživatelské cesty prošly ručními i automatickými testy;
- [ ] proběhla závěrečná optimalizace MVP, regrese výsledného zdroje a zápis
  skutečně ověřených provozních mezí bez tvrzení o neprovedené zátěži;
- [ ] funguje právní, bezpečnostní a provozní minimum;
- [ ] funguje provozní a bezpečnostní monitoring s odpovědnou osobou;
- [ ] byly výslovně přijaty nebo odstraněny všechny známé blokující závady.

Po splnění této brány se příprava komunity, autorů, partnerů, propagačních
materiálů a samotný pilot řídí marketingovým plánem v
`docs/local/ShoutOut_marketingovy_plan_spusteni.docx`.
