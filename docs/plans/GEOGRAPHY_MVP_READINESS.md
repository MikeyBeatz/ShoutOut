# MVP-13 – geografické obohacení: připravenost a přechod

**MVP-13 je dokončený v DEV.** [Nasazení,skutečné API/cache,klientská akceptace
a vymezený úklid](GEOGRAPHY_DEV_ROLLOUT.md#dev-pilot-complete).
Následující audity a místní off fáze jsou historická příprava; nedokládají
současné přepínače. Produkční kapacita a společná/startovní brána zůstávají otevřené.

<a id="nearby-dec29"></a>

## Osobní Shouty a údaj „V okolí“ · DEV 29. 12. 2026

Větev `feature/shout-nearby-distance` vychází z `d831760`. [Vydání `f75ae2b`](../operations/WEB_ENVIRONMENTS.md#nearby-dev)
v DEV nahradilo zaokrouhlení na dvě desetinná místa.

- [Server](../../functions/create_shout.js) i [klientská cesta](../../lib/geography.dart)
  zaokrouhlují obě souřadnice nového osobního Shoutu na 0,001°. Z veřejného
  bodu počítají sedmimístný geohash. Pobočka používá svůj původní mapový bod.
  Stávající obsah, archiv a potvrzené požadavky se nepřepočítávají.
- [Karta a propagace](../../lib/src/shout_cards.dart) zobrazují pro známou
  vzdálenost pod 100 m překlad „V okolí“. [Rozhoduje údaj před zaokrouhlením](../../lib/src/shout_model.dart).
  Při 100 m už karta ukazuje „100 m“. Řazení, dosah, sledování pohybu
  a číselné vzdálenosti v odpovědích zůstávají stejné. V některých seznamech
  znamená nula také chybějící polohu. Tam se nejednoznačná nula nezobrazuje.
- [Právě publikováno](../../lib/src/home.dart) používá čerstvou polohu
  při načítání karty, dokud novou polohu nepotvrdí obnova nebo pohyb feedu.
  Dřívější střed feedu už při překreslení nepřepíše údaj nové karty.
- Pro zkušební bod 50,6607° N, 14,0323° E vychází 50,661° N, 14,032° E
  a přibližně 39,5 m. Při prvním pokusu Chrome poskytl jiný bod.
  [Navazující průchod v DEV](../operations/WEB_REGRESSION_2026-12-13.md#desktop-location-dec30)
  potvrdil souřadnice feedu, uložený bod i popisek „V okolí“.

**Místní ověření.** [Poloha](../../test/geography_test.dart),
[hranice a obě pořadí odpovědí](../../test/shout_distance_test.dart),
[model](../../test/shout_test.dart) a navazující testy prošly ve 163 případech
včetně šířky 360, deseti jazyků a obou motivů. Analýza Flutteru bez nálezu.
Přímý běh `flutter test --platform chrome` se zastavil při načítání.
V samostatném místním webovém sestavení v izolovaném Chromu při 360 × 844
prošlo 25 kontrol textu obou karet. Dvacet kombinací jazyků a motivů
ověřilo 99,99 m, dalších pět případů ověřilo nový bod, změřenou nulu,
neznámou vzdálenost, 100 m a původních 407 m. Šlo o syntetické vstupy
bez připojení k Firebase.
[Server](../../functions/create_shout.test.js) prošel v 5 případech.
V samostatných čistých emulátorech prošly [publikace](../../functions/create_shout.integration.test.js)
4/4 a [geografie](../../functions/geography.integration.test.js) 25/25.
Společná databáze obou sad ovlivnila test stránkování starých dokumentů.
Samostatný běh odpovídá [rozdělení v CI](../operations/TESTING.md).

**Dopad na soukromí podle [MVP-21](MVP_21_LEGAL_REVIEW.md#development-checklist).**

| Body | Stav a odpovědnost |
|---|---|
| 1, 3, 4, 5, 9 | Otevřeno pro českého provozovatele a právníka před vydáním. Doložit potřebnost vyšší přesnosti, informování před publikací a riziko dohledání bydliště, zejména u uživatelů 16–17 let. Zkontrolovat potřebu posouzení vlivu a změny informačních textů podle čl. 5, 13, 25 a 35 [GDPR](https://eur-lex.europa.eu/legal-content/CS/TXT/?uri=CELEX:32016R0679) a [českého rámce](https://uoou.gov.cz/verejnost/zakladni-prirucka-k-ochrane-udaju). Další státy posoudit před vstupem na jejich trh. |
| 2, 5, 6 | Ověřeno v kódu. Klient odesílá polohu serveru. Veřejný bod v dokumentu může číst oprávněný čtenář. Také [číselná vzdálenost](../../functions/feed_body_reader.js), geohash, index a [archiv](../../functions/content_lifecycle.js) vycházejí z tohoto bodu. [Geoapify](../../functions/geography_provider.js) při obnově chybějícího výsledku dostane přesnější bod. Jemnější klíč cache může zvýšit počet různých dotazů. Před vydáním ověřit dopad na kvóty a popis předání údajů. |
| 7, 8 | Beze změny přístupu, propagace, lhůt a výmazu. Vývoj nemigruje historické souřadnice. |

U Ústí je 66 m přibližná **největší** odchylka způsobená zaokrouhlením.
Může být i nulová. Popisek neskrývá bod před přímým čtením dokumentu.
Po úplném CI byly ověřeny vydané soubory `createShout` a webu v DEV.
Publikaci v prohlížeči ověřil uživatel v rámci [MVP-12](../TODO.md#mvp-12).
Při návratu ke staršímu kódu se obnoví původní přesnost dalších zápisů.
Dříve uložené body tím nezměníme.

<a id="report-region-dec29"></a>

## Region hlášení · vydání v DEV 29. 12. 2026

[Při prosincovém průchodu](../operations/WEB_REGRESSION_2026-12-13.md#regional-warning-dev-dec29)
byla v hlášení pouze země `CZ`. [Detail](../../lib/src/moderation.dart) četl
region z živého Shoutu, který při práci s archivem chybí. Po úspěšném otevření
podkladu teď ukáže [uložené kódy konkrétního hlášení](../../lib/archived_comment_target.dart),
například `CZ` nebo `CZ-42 · CZ`. U komentáře a soukromé odpovědi vyžaduje
i zachovaný kontext původního Shoutu. Nečte polohu z jiného hlášení ani z nové
verze Shoutu. Přímý detail dál zobrazuje původní popisek a uvedení zdroje.

[Geoapify](https://apidocs.geoapify.com/docs/geocoding/reverse-geocoding/)
popisuje `state_code` jako nepovinnou zkratku. [Příklad reverzní odpovědi](https://www.geoapify.com/what-is-reverse-geocoding/)
vedle ní uvádí samostatné pole `iso3166_2`. Starý převod ho ignoroval.
Původní surovou odpověď z pilotu neuchováváme. Nevíme, zda obsahovala `CZ-42`.

- [Převod pro Česko](../../functions/geography_provider.js) uzná v `iso3166_2`
  pouze celý kód jednoho ze [14 krajů](https://service.unece.org/trade/locode/2024-2%20SubdivisionCodes.htm).
  Při chybějícím či nulovém poli platí stejná kontrola celého `state_code`.
  Rozdílné plné kódy, kód okresu nebo samotný název či zkratka ponechají jen zemi.
  Převod ostatních zemí se nemění.
- [Worker](../../functions/geography_runtime.js) kontroluje kraj i u výsledku
  z původní 24hodinové cache. Zápis nadále porovná původní výsledek v transakci.
  Nezmění se obsah cache, její klíč, platnost ani počet požadavků na poskytovatele.
  Pokud cache ještě neobsahuje kraj, nová publikace může do její expirace
  dostat jen zemi.
- Žádné dopisování kódů do starých Shoutů, hlášení, fronty ani archivů.
  Filtr třídí metadata. Server ověřuje otevření podkladu a rozhodnutí samostatně.

**Rozsah ověření.** Na výchozím zdroji `d67c0a6` se podařilo zopakovat
chybějící popisek i ztrátu samostatného ISO kódu na syntetické odpovědi.
[Testy detailu](../../test/staff_role_revocation_test.dart) zahrnují volbu
konkrétního hlášení, náhradní výběr, zamítnutí i odebrání role během čtení.
[Testy převodu](../../functions/index.test.js) pokrývají všech 14 krajů.
[Emulátor](../../functions/geography.integration.test.js) používá podvrženou
odpověď poskytovatele a skutečný průchod přes archiv, frontu a rozhodnutí.
Pro případ `CZ-42` dostane moderátor `CZ-41` jen metadata, moderátor `CZ-42`
otevře podklad a dokončí rozhodnutí. Samotné `CZ` moderátorovi s pouhým
`CZ-42` nestačí.

| Místní kontrola | Výsledek |
|---|---|
| Flutter se serverovou frontou a archivem, včetně [dekódování](../../test/archived_comment_target_test.dart) | 23/23 |
| Flutter s přímým čtením, geografie a atribuce | 21/21 |
| Node, převod, filtry a údržba | 14/14 |
| `npm --prefix tools run test:geography`, Firestore a Rules | 26/26, včetně zachování platného kraje a odmítnutí okresu ze staré cache |
| Dart analýza a ESLint změněných zdrojů a testů | Bez nálezů |

**[Ověřené vydání v DEV](../operations/WEB_ENVIRONMENTS.md#report-region-dev).**
Oba [vstupy obohacení](../../functions/geography_host_runtime.js)
`enrichShoutGeography` a `cleanupOperationReceipts` používají zdroj `fc0a303`.
Na [webu `f75ae2b`](../operations/WEB_ENVIRONMENTS.md#nearby-dev) má
[nová publikace v Ústí](../operations/WEB_REGRESSION_2026-12-13.md#desktop-location-dec30)
čerstvý výsledek `CZ` i `CZ-42`. Oba kódy se přenesly do hlášení Shoutu
a komentáře. TestModerator potvrdil [oba filtry i kraj v detailu](../operations/WEB_REGRESSION_2026-12-13.md#moderation-region-dec30).
Návrat na předchozí verze nevyžaduje přepis dat
a obnoví původní omezení převodu i zobrazení.

**[Kontrolní seznam MVP-21](MVP_21_LEGAL_REVIEW.md#development-checklist) · ČR,
body 2, 5, 7 a 9.** Vývoj ověřil stávající účel, pole a rozsah přístupu.
Častěji vyplněný kód může být vidět i ve [veřejné kartě](../../functions/feed_public_body.js)
a rozhoduje o dostupnosti podkladu pro krajského moderátora. Nepřibývá
nový dodavatel, kopie adresy, role ani retenční lhůta. Archivní dvojice
ISO kódů neobsahuje poskytovatele. Před vydáním vlastník s právníkem ověří
rozsah informování a případné uvedení zdroje i u těchto kódů.

## Schválený rozsah a výsledek 29.11.2026

Vlastník schválil kontrolu existujícího kódu vůči feedu/archivu/moderaci,
přípravu společného plánu doplnění starších záznamů a nákladových pojistek.
Nejde o ověřování skutečné polohy člověka ani dokazování adresy firmy.
Firma si nadále zvolí adresu nebo oblast/město sama. Počítání postupu,
role, oprávnění, retence ani živá data se při této přípravě nemění.

**Příprava odhalila blokující integrační chybu. Starý trigger ani backfill
nelze nyní bezpečně aktivovat.** Následující návrh opravy je oddělený od
hotového průzkumu; nový datový kontrakt a změna poskytovatele čekají na souhlas.
Žádné API volání poskytovateli, vytvoření klíče, nasazení nebo migrace neproběhly.

Základ kontroly: čistý `7dd98b5b90146266c1c0d3cf261523ac02d920ca`, větev
`feature/geography-mvp-readiness`. Jde o návaznost na přijatý F-03, nikoli
sloučení do main. Zdrojové moduly aplikace a Functions se při auditu neměnily.

## Potvrzený stav při vstupním auditu 7dd98b5

Následující tabulka a diagnóza jsou historický vstup tohoto místního úseku,
nikoli popis dnešního zdroje po nahrazení poskytovatele. Současné chování
popisují výsledky místní implementace a navazující přípravy výše.

| Oblast | Důkaz a důsledek |
|---|---|
| Živý DEV | Čtecí metadata 29.11. 13:51:14 UTC: `(default)`, STANDARD, FIRESTORE_NATIVE, europe-west3; 35 Functions, `enrichShoutGeography` mezi nimi není. Neověřovalo se zapnutí Maps API, jeho kvóty, smlouva ani existence klíče. |
| Google trigger | [index.js](../../functions/index.js): Firestore create trigger, min0/max1, concurrency1, 256 MiB/15 s, retry false; limit 9 500 rezervací za měsíc. |
| Dopsání výsledku | [shout_geography_update.js](../../functions/shout_geography_update.js) kontroluje createTime, autora, stejnou polohu/geohash, aktivní neexpirovaný zdroj a smazaného autora; používá společný publisher. |
| Současný runtime | [feed_runtime.js](../../functions/feed_runtime.js) zapojuje publisher, archiv a moderační projekci. Samotná existence staršího card-state testu nedokládá souběh s archivem: v emulátoru je archiv ve výchozím deployment profilu vypnutý. |
| Archiv | Geografie je součástí [lifecycleBodyHash](../../functions/content_lifecycle.js). Obohacení tudíž vytvoří nový archivní klíč i verzi feedového těla a zachová původní textovou verzi. |
| Backfill | [backfill_shout_geography.mjs](../../tools/backfill_shout_geography.mjs) nejdřív používá legacy guard. Při spravovaném feedu se odmítne ještě před voláním poskytovatele. Tento zákaz je správný; neodstraňovat ho. Starý nástroj navíc není stránkovaný ani obnovitelný. |
| ISO | Zkratka kraje od poskytovatele není obecně ISO 3166-2. Starý normalizér správně nevydává `CA` za kanonické `US-CA`; zůstane jen doložená země. Nesmí se doplňovat odhadem. |

## Emulátorová diagnóza

Samostatný průchod nad skutečnými současnými moduly měl výslovně zapnutý
card publisher, content capture/reader a moderační queue. Pouze projekt
`shoutout-rules-test` na `127.0.0.1:8080`; syntetické zdroje bez živých Auth.

1. Nový Shout bez geografie vytvořil archiv. Dopsání CZ/CZ-42 atomicky změnilo
   zdroj, cardRevision na 2 a hlavičku archivu; vznikly dvě archivní verze.
   Původní originál a termíny zůstaly zachované.
2. Hlášení vytvořené před obohacením si správně ponechalo svůj původní
   archivní klíč a `moderationGeography=null`. Case zůstal bez regionu.
3. **Rozhodnutí nad tímto původním hlášením odmítl sdílený resolver chybou
   `The live report target changed.`**, protože současný zdroj odkazuje na
   jinou archivní verzi. Text ani autor se přitom nezměnily.
4. **Druhé hlášení po obohacení se odmítlo
   `moderation-report-evidence-conflict`**; zachovaný case má jinou identitu
   důkazu. Transakce nového hlášení se celá vrátila, nic se neztratilo napůl.
5. Opakované doplnění nezapisuje; pending smazání účtu způsobilo rollback
   a expirovaný zdroj se nepřepsal.
6. Legacy backfill je při aktivním indexu blokovaný.
7. `zeroResults` se schemaVersion1 dnes brání jakémukoli dalšímu doplnění,
   včetně pozdější úspěšné odpovědi. Je potřeba rozlišit pokus a konečné rozlišení.
8. Syntetický americký výsledek s `CA` zachoval pouze US; přidělení oprávnění
   kraje z neprokázané zkratky neproběhlo.

Audit má **10 úspěšně provedených kontrol/pozorování**, z toho pět záměrně
zachycuje omezení. To neznamená deset úspěšných akceptačních testů cílového
řešení. Doplňkových **8/8 existujících unit testů** normalizace, geografických
filtrů a admin guardu prošlo bez skipů. Výsledek navazující společné emulátorové
regrese je uveden v závěrečném checkpointu níže.

Soukromé reprodukční podklady v pracovní kopii:
`build/geography-readiness-audit.mjs`, `geography-readiness-audit.json`,
`geography-existing-unit.log`, `geography-emulator-regression.log`,
`geography-cloud-readiness.json`. Příprava emulátoru jednou zastavila na chybějící
Java cestě; po doplnění PATH běžela. První vlastní fixture měla nesprávné ID
hlášení a byla opravená; tyto neúspěchy nejsou vydávány za závadu aplikace.
Všechny přístupy do DEV byly pouze čtecí; testovací zápisy proběhly v emulátoru.

## Proč původní provozní návrh nestačí

- Google cesta nemá sdílenou cache. Jedna nová publikace bez geografie
  rezervuje požadavek, i když se nachází na stejném místě jako tisíc předchozích.
  Úspěšná nová rezervace provádí nejméně 2 dokumentová čtení a 2 zápisy před
  samotným obohacením; zamítnutí měsíčním limitem dál provádí 2 čtení.
  Jeden globální měsíční čítač je společný transakční bod souběhu.
- Limit rezervací chrání počet externích požadavků, ne počet spuštění triggeru,
  Firestore operací či celkovou útratu. Není to prokázaná kapacita pro 5 000 relací.
- HTTP fetch nemá vlastní kratší timeout/obnovitelný journal. Po rezervaci a
  výpadku s retry false nezůstává řízené pokračování. Událost opakovaná v jiném
  měsíci může mít jiný rezervovací dokument. ServiceUsage eventy nemají v této
  implementaci termín úklidu.
- Provider se volá před konečnou kontrolou živé platnosti zdroje; opožděná
  událost může spotřebovat požadavek a až potom zjistit expiraci/mazání.
- Původní `index.js` exportuje i createShout. Nový selektivní artefakt musí
  oddělit geografický endpoint, nepoužívat obecné `--only functions` z historického
  návodu a nepřenést vedlejší endpointy/neschválené runtime profily.

## Poskytovatel a náklady – ověřené veřejné podklady

Podklady ověřené 29.11.2026, nejde o konkrétní nabídku či nastavení účtu.

| Varianta | Doložená cena/omezení | Dopad na návrh |
|---|---|---|
| Připravený Google Geocoding | Globální pay-as-you-go ceník: prvních 10 000 událostí měsíčně bez poplatku, poté 5 USD/1 000 do 100 000 událostí. | Bez sdílení 30 000 volání odpovídá ilustrativně 100 USD a 100 000 volání 450 USD za tuto SKU; bez daní, Firebase a jiné spotřeby stejného billing účtu. Aplikační cap 9 500 tyto objemy zatím nepovolí. |
| Geoapify, již používané pro adresní nabídku | Reverse požadavek = 1 credit; veřejný Free profil 3 000 credits/den a nejvýše 5 req/s. Například API10 uvádí 59 USD/měsíc za 10 000 credits/den. | Kreditová kapacita se sdílí s autocomplete a ostatním použitím účtu; dostupný tarif a skutečná spotřeba neověřené. Limity nejsou záruka tvrdého finančního stropu. |

[Google ceník](https://developers.google.com/maps/billing-and-pricing/pricing),
[Geoapify ceník](https://www.geoapify.com/pricing/),
[Geoapify kredity](https://www.geoapify.com/pricing-details/).

U Googlu je potřeba posoudit také ukládání a sdílení geografických výsledků.
[Pravidla Geocoding](https://developers.google.com/maps/documentation/geocoding/policies)
odkazují na konkrétní smlouvu. [EEA podmínky, §6.2](https://cloud.google.com/terms/maps-platform/eea/maps-service-terms)
obsahují podmíněnou výjimku pro trvalé uživatelské ukládání, která současně
omezuje použití mezi různými uživateli. Neznáme smluvní profil/billing adresu;
netvrdíme porušení ani automatickou použitelnost výjimky na společný index a archiv.
Sdílenou neomezenou cache Google výsledků proto nelze prostě předpokládat.

[Geoapify dovoluje ukládání výsledků při zachování atribucí](https://www.geoapify.com/geocoding-api/)
a [podmínky](https://www.geoapify.com/terms-and-conditions/) vyžadují odpovídající
uvedení zdrojů. Jeho [reverse API](https://apidocs.geoapify.com/docs/geocoding/reverse-geocoding/)
vrací kód země a dostupné administrativní údaje; `state_code` sám není obecná
záruka ISO 3166-2. Schéma a fallback se musí ověřit na konkrétních testovaných zemích.
**Doporučení k rozhodnutí:** použít pro serverové obohacení Geoapify a přesnou
sdílenou cache, bez rozšiřování klientského klíče na serverové oprávnění.
Toto doporučení dosud nemění poskytovatele v kódu nebo konfiguraci.

<a id="local-integration-proposal"></a>

## Schválený společný místní implementační balík

1. Oddělit provider/request runtime od transakčního dokončení a od ostatních
   callable exportů. Připravit Geoapify adaptér s podvrženými odpověďmi v testech,
   striktní validací země/ISO/fallback, timeoutem a bez klíčů či URL v logách.
2. Přesná cache klíčovaná pouze verzí resolveru a již uloženými souřadnicemi
   Shoutu, nikoli uživatelskou GPS navíc. Neaproximovat přes hranice oblastí
   hrubým geohashem. Slučovat shodné požadavky a měřit cold/warm/souběh;
   žádné kontakty, texty ani autorské identity v cache. Doba platnosti/cache
   úklid a parametry omezení budou součástí konkrétního místního kontraktu,
   před živou aktivací se doloží rozpočet a profil. Bez aktivní konfigurace
   žádné externí volání, konzervativní mez 9 500 nesmí být potichu zvýšena.
3. Prokazatelnou návaznost geografických verzí zapojit do společného archivu
   a moderačního case/resolveru: pouze stejná inkarnace/autorství, identický
   původní text, poloha a všechny ostatní původní hodnoty, rozdíl jen v důvěryhodně
   doplněné geografii. Původní důkaz nesmí být přepsán ani vydáván za novější.
   Doklady návaznosti musí mít původní či dřívější účtový retenční termín.
4. Hlášení před/po doplnění nesmějí blokovat další hlášení nebo bezpečné vyřízení.
   Každému zůstane původní serverový geografický rozsah; neznámý starší region
   se zpětně nedoplní do oprávnění. Bezpečná výjimka nesmí přijmout změněný text,
   autora, polohu, novou inkarnaci nebo obnovit smazané/purgeované vazby.
5. Nahradit použití starého backfillu samostatným řízeným operátorem: plán/digest,
   přesný projekt/zdroj, nejvýše 50 zdrojů a 450 zápisů v transakci, trvalý checkpoint,
   audit a stejný společný writer. Stará legacy blokace zůstane zachovaná.
6. Ověřit restart, ztracenou odpověď, dvě instance, pauzu, neplatné/zero výsledky,
   expiraci, pending/smazání účtu, souběh hlášení a rozhodnutí, archivní návrat,
   přesné databázové operace a cache úsporu. Přidat trvalé regresní testy;
   společný commit/push a úplné CI připraveného balíku.

Pouze místně/emulátor a výchozí vypnuto; bez změny živých Rules, nasazení,
API/účtů, klíčů, kvót, Scheduleru, nových Auth účtů nebo produkce/main.
Vlastník po vysvětlení potvrdil: „v tom případě souhlasím, nahraď google geo“.
Souhlas je pro tento společný místní balík, nikoli živý klíč, migraci nebo rollout.

## Následný DEV postup po místní přípravě

- Čtecí inventura pokrytí bez textů a kontaktů; určit skutečný počet aktivních,
  historických a již nahlášených zdrojů. Vymezit migraci všech dotčených generací
  a původních archivních verzí; neodhadovat chybějící původ/geografii.
- Z přesného úplného CI připravit selektivní artefakt a plán návratu. Potvrdit
  konkrétního poskytovatele/tarif, oddělený serverový secret, kvóty a atribuce;
  novou službu/klíč ani placenou spotřebu nezapínat obecným souhlasem s rollouty.
- Aktivovat nejdřív kompatibilní writery/čtení, ověřit doběhnutí starých revizí,
  pak podle čerstvého digestu řízeně doplnit vymezená data a porovnat pokrytí.
  Nové indexy jen podle skutečných dotazů; žádné automatické TTL či prodlužování retence.
- Jeden společný pilot až na konci: report před a po doplnění, regionální scope,
  nový/archivní obsah, výpadek a návrat. Přesné fixture, Auth a nákladový limit
  budou v živém plánu; nyní není žádná nová živá fixture schválená.

MVP-13 zůstává otevřený. Výpočet ani váhy stupnic se nemění; čtecí průzkum,
reprodukce závady a návrh nejsou hotové nasazení nebo živá akceptace.


<a id="readiness-complete"></a>

## Dokončený přípravný checkpoint

- Čtecí cloudová inventura: STANDARD/europe-west3, 35 Functions, geografický
  trigger nenalezený; **0 živých zápisů/0 provider volání**.
- **8/8 unit testů**, žádný skip: index normalizace, moderační geografické filtry,
  legacy admin guard.
- **43/43 emulátorových testů** (176,174 s), žádný skip: card-state publisher,
  managed moderační queue/rozhodnutí, admin guard a moderační indexový writer.
  Samostatná reprodukce má **10 kontrol/pozorování**, včetně potvrzení dvou
  blokací po geografické změně archivní verze; nejsou označené za opravené.
- Podklady nákladů/licence porovnané pouze z oficiálních veřejných dokumentů.
  Žádná skutečná geocoding data ani API klíč se neodesílaly/nevytvářely.
- Zdrojové Functions/web/Rules ani konfigurační limity se nezměnily.
  Místní reprodukce zůstává vymezená na emulátor. Dokumentace a důkazy
  budou publikované společně s kontrolou odkazů/metrik; nejde o release artefakt.

Další krok je jediný společný místní balík výše: kompatibilita archivních
geografických verzí/moderace, úsporný provider/cache/runtime a obnovitelný
backfill. Před jeho implementací potvrdit rozšíření a volbu Geoapify.
Živý rozsah, prostředky, kvóty, datová inventura a ruční pilot následují
až z ověřeného výsledku; žádný číselný kapacitní příslib se tímto nedokládá.


<a id="local-implementation-results"></a>

## Místní implementace Geoapify – 29.11.2026

Místní balík je dokončený: zdroj **cc050ecb9ba96e81ef31ead495b5606508892c77**,
[úplné CI46283302929 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46283302929)
včetně nové geografické sady, všech ostatních sad a sestavení webu. Žádné provider
volání ani živá mutace/deploy, nový Auth, klíč nebo tarif se neprovedly.

### Provider a bezpečná příprava

- [geography_provider.js](../../functions/geography_provider.js): jediný nový
  provider je Geoapify reverse, přesné již uložené souřadnice, anglická
  normalizace a stálá verze resolveru. Žádné hrubé geohashové odhady přes hranici.
  Projekce neuchovává ulici/číslo domu/formátovanou adresu či raw payload.
  Kódy mají přísný tvar; zkratka bez prefixu země se nepovýší na ISO region.
  Nepokrýváme tím kontrolu úplného světového ISO katalogu.
- Vlastní timeout 5 s, nejvýše 64 KiB skutečně přečtené odpovědi a zákaz
  přesměrování. Chyby obsahují pouze typ; klíč, URL ani provider payload se
  nepřepisují do logu či fronty. Prázdný výsledek je odlišený od vadné odpovědi.
- [geography_host.js](../../functions/geography_host.js) deklaruje připravený
  samostatný `enrichShoutGeography`, region/prostředky původního návrhu beze změny
  (europe-west3, min0/max1, concurrency1, 256 MiB/15 s/retry false). Secret
  `GEOAPIFY_SERVER_KEY` je jen deklarace, nikde nevznikl ani nebyl čten.
- [index.js](../../functions/index.js) už neexportuje vedlejší obsahové callable;
  [příprava artefaktu](../../tools/prepare_geography_functions.mjs) tvoří pouze
  codebase geography. Artifact test dokládá uzavřený modulový graf bez content.js,
  aktivního plánovače a Google API key. Kořenový obecný deploy se nepoužívá.
- Starý `backfill:geography` končí před čtením credentials či API voláním.
  Podkladový legacy indexový guard nebyl oslabený. Google klíč/API v cloudu
  se nemaže ani nemění – nevytváříme dojem dokončeného provozního přechodu.

### Cache, trvalé pokračování a nákladové meze

[Runtime](../../functions/geography_runtime.js) má výchozí vypnuté zapojení.
Při vypnutí vůbec nekonstruuje DB ani provider. Pro místní zapnutí vyžaduje
archivní kompatibilitu a serverový control schema1, resolverVersion geoapify-v1,
kladnou revizi a off/active/paused. Revize/mode se kontrolují i po provider I/O
a před společným zdrojovým/archivním/indexovým commitem.

Laboratorní profil, zatím nikoli nastavená cloudová kvóta či produkční kapacita:

| Parametr | Hodnota a význam |
|---|---|
| Pozitivní cache | 24 hodin; klíč je digest verze + přesných uložených souřadnic + jazyka |
| Prázdný výsledek /retry | 60 s; prázdný výsledek neoznačí Shout trvale za vyřešený |
| Lease | 120 s, nový vlastník odmítne opožděný zápis starého workeru |
| Provider rezervace | zachovaný strop 9 500/měsíc; přípravný DEV profil 100/UTC den a 10/UTC minutu, podle staršího nákladového návrhu; nastavitelné a před živou aktivací znovu potvrdit |
| Runner | nejvýše 32 kroků /měkkých 10 s mezi kroky |
| Úklid | dohromady nejvýše 50 prohlédnutých technických dokumentů na volání |

Rezervace měsíce/dne/minuty sdílí jeden transakční záznam pro cache miss;
cache hit limit nezvyšuje. Tyto meze chrání serverové použití, nikoli jinou
spotřebu sdíleného Geoapify účtu. Vyčerpaná perioda posune pokus k její hranici
a neblokuje práci, která má již připravenou cache. Platný publikovaný obsah
nezávisí na tom, zda právě zbyl geografický kredit.

Soukromé collections `geographyControl`, `geographyCache`, `geographyJobs`,
`geographyUsage`, `geographyBackfills` nemají klientské oprávnění ani pro
admin/owner; ověřené nad současnými Rules bez úprav. Cache neobsahuje autory,
texty ani kontakty a uchovává potřebné atribuce. Job váže přesnou SDK inkarnaci,
původní contentHash i souřadnice; zánik či změna těla, expirace, pending účet
nebo smazaný autor nedovolí tichý zápis. Job končí nejpozději svým původním
publicUntil/expiresAt; cache a usage mají samostatný omezený technický termín.
Žádné TTL ani nový plánovač nebyly zapnuté.

Po úspěšné cache publikaci může studený restart pokračovat bez dalšího provider
volání. Při ztrátě odpovědi ještě před publikací cache nelze zaručit přesně jedno
účtované HTTP volání; další pokus má novou rezervaci v pevném limitu. Zdroj a
potvrzení jeho dokončení jsou nadále společná atomická transakce.

### Archiv a moderace

[geography_archive.js](../../functions/geography_archive.js) ověřuje zachované
originály. Nový archivní záznam nese `geographyRootKey` a přesný
`geographySourceCreateTime` pouze při serverovém transakčním potvrzení geografie.
Tato pole nejsou součástí klientského Shoutu. Ověřuje se totožný obsah kromě
geografie, autorství, poloha, časy a původní cesta/inkarnace. Vazba má životnost
svého archivního záznamu a původního originálu; nemá novou vlastní retenční lhůtu.
Neodvozuje se rovnost SDK createTime z pole serverTimestamp.

Původní hlášení, jeho archivní klíč a geografická oprávnění se nemění. Case může
po ověření originálu držet soukromý geographyIdentity; členové si zachovají
původní case identitu. Rozdílné/neznámé původní regiony nemohou povýšit
regionální oprávnění – společný případ je konzervativně bez regionu.
Admin průchod a odmítnutí country moderátora jsou ověřené ve stejné sadě.
Funguje i skupina komentářů před/po obohacení rodiče, soukromá odpověď a
již rozpracované odstranění Shoutu. Změněný text, zdrojová inkarnace nebo
chybějící archivní originál nesmějí získat tuto výjimku.

### Operátor a kompatibilní návrat

[geography_backfill.mjs](../../tools/geography_backfill.mjs) je zatím **pouze
emulátorová knihovna**, záměrně nemá živé mutační CLI. Plán po nejvýše 50
prohlédnutých zdrojích neobsahuje texty ani kontakty, váže projekt, přesný commit,
digest, createTime/contentHash/souřadnicový klíč a pokračovací pozici.
Pro každou položku používá stejný runtime/publisher a sdílený limit 450 zápisů;
jedna stránka není slib jediné atomické transakce nad všemi 50 Shouty.
Checkpoint je porovnaný v transakci; cache/job bezpečně pokryjí ztracenou
odpověď po dokončení před uložením pozice. Vadný/změněný plán nepíše.

`geographyDevDeploymentPhase` zůstává **off**. Čistá funkce profilu připravuje
DEV-only fáze off → compatibility → active. Rollback z active může vypnout
provider, ale zachová kompatibilitu čtení, case členů a již uložených těl.
Neumožňuje eskalaci off → active jen změnou prostředí ani zapnutí v produkci.
Nepoužívat po migraci starý nekompatibilní serverový balík.

Před prvním novým geotělem bude potřeba společně aktualizovat všechny dotčené
feedové čtenáře a writery i moderační/účtové writery, nikoli pouze nový trigger.
Starý publisher by jinak počítal bodyVersion bez nové veřejné atribuce.
Konkrétní seznam selektorů a důkaz doběhnutí patří do živého plánu.
V prvním místním balíku se obnova jobů nezapojovala do plánovače. Navazující
[místní příprava](GEOGRAPHY_DEV_ROLLOUT.md#local-preparation-results) už připravuje
sdílený časový rozpočet a vypnuté zapojení do stávajícího minutového workeru;
živá aktivace zůstává samostatně schvalovaná, bez nového jobu.

### Atribuce a připravené dotazy

Veřejná projekce zachovává jen whitelist Geoapify atribucí a žádná raw pole či
libovolné URL. [GeographyAttribution](../../lib/geography_attribution.dart) uvádí
Geoapify a OpenStreetMap u zobrazovaných regionů ve staff přehledu/detailu,
se dvěma pevnými bezpečnými webovými odkazy a vzhledem dle motivu. Ověřený
je Flutter Web kontrakt/widget; nativní distribuce a její otevírání odkazů
nejsou součástí webového MVP (nativní fallback zobrazí text).

Nové provozní dotazy jsou pouze samostatné collections s jedním rozsahem:
`geographyJobs` nextAttemptAt + ID a expiresAt, `geographyCache` expiresAt,
`geographyUsage` expiresAt; nejvýše 32 nebo 50. Nepotřebují navržený nový
složený index, ale před živým během se ověří skutečné single-field nastavení.
Do selektivního živého indexového plánu patří také vypnutí indexace nequeryovaných
result/location/payload polí; žádná změna TTL. Nyní se žádný index neměnil.

### Místní důkazy a zbývající brány

- 21 cílených unit/tool testů: provider, veřejná projekce, plány, bezpečný artefakt
  a oddělené release/rollback fáze.
- 14 posledních cílených emulátorových testů: runtime, archiv, scope, souběh,
  ztráta lease/restart, quota/pauza, backfill a současné Rules pro všechny role.
- 63 společných a 58 přechodových archivních/moderačních regresí prošlo bez
  skipů; tyto běhy se zčásti překrývají, jejich počty se nesčítají.
- 8 cílených Flutter testů a analyzátor bez chyb. Widget ve světlém i tmavém
  vzhledu; opravený místní přepis UTF-8 oddělovače před posledním úspěšným během.
- Měření pro jeden studený a další Shout se stejným bodem: 1 → 0 provider volání.
  Studená cesta: 4 transakce /34 čtených dokumentů /12 zápisů; další shodný bod:
  3 transakce /31 čtených dokumentů /9 zápisů. Detail je v `build/geography-local-measurements.json`;
  nezahrnují index-entry billing ani ověřovací čtení a nejsou cloudovým load testem.
- Bez živých provider callů, klíčů, nových účtů, Rules/retence/prostředků,
  Scheduleru, indexů, migrace, nasazení, main či produkce.

Úplné CI ověřuje výchozí vypnutý zdroj a emulátorové zapnutí; nedokládá
skutečný provider výsledek, živé kvóty ani provozní kapacitu.
Živý přechod potřebuje nově schválený konkrétní plán klíče/tarifu/kvót,
společného workeru, inventury dat, dávkového operátoru a malého pilotu.
MVP-13 tímto místním výsledkem není uzavřený; počítání se nepřepracovává.
