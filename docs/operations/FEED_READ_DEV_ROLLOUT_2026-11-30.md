# DEV zapojení optimalizovaného čtení – 30. listopadu 2026

Navazuje na [dokončený místní balík a předložený DEV postup](FEED_READ_OPTIMIZATION_2026-11-30.md#future-dev-proposal).
Po jeho předložení vlastník zadal „můžeš pokračovat v práci“. Navazujeme přesně
tímto DEV rozsahem a trvale schválenými rollouty po úplném CI přesného zdroje.
Žádná produkce, main, nové Auth účty, Rules, indexy, klíče, služby, plánovače,
změna prostředků, kvót, generací nebo retenčních lhůt.

## Výchozí skutečný stav

Čtecí kontrola30.11.: Firestore **STANDARD**,36 Functions, `getFeedPage`
revize `getfeedpage-00011-fov`, Node22, min0/max1,concurrency1,256 MiB,15 s.
Skutečný geografický environment této Function je `compatibility`, nikoli `active`;
vydání jej přebírá z ověřené baseline beze změny. Ostatní archivní/moderační/logo
fáze jsou active. Nová read fáze je jediná změna aplikačního environmentu.
Reader feed-v3, writery feed-v1/v2/v3. Čtyři původní zdroje a tři účtové žádosti.
Žádná živá data se při této inventuře nezapisovala. Soukromý snapshot je
`build/feed-opt-dev-before.json`; neobsahuje texty původního obsahu ani credentials.

Základ nové kompatibility je e0789ac /
[úplné CI46363909690 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46363909690).
Jeho server dekóduje f1/f2 a při vypnuté emisi odpovídá legacy JSON i otevřenému
novému klientovi. Výchozí hranice hodiny a transakční kontroly se zachovávají.

## Připravená konfigurace a pojistky

- [Serverový profil](../../functions/feed_read_deployment.js) aktivuje společné
  kontroly/kompaktní odpovědi pouze v instalovaném DEV, nikdy v produkci nebo
  emulátoru. `SHOUTOUT_FEED_READ_RELEASE_PHASE=compatibility` vypne emisi,
  dekódování f1/f2 ponechá. Neplatná fáze či nejednoznačný projekt se odmítne.
- `serverCompactFeed` je nový volitelný veřejný DEV přepínač. Chybějící pole
  znamená false; true vyžaduje DEV delta feed. Produkční config se nemění.
  Nový klient stále přijme starý JSON. Starý klient nový formát nevyžaduje.
- [Release kontrakt](../../tools/feed_read_dev_release.mjs) vyžaduje čistý
  přesný commit a skutečně úspěšné úplné CI, včetně nové čtecí matice/Chrome.
  Artefakt sleduje skutečný importní graf a vydává jediný selektor
  `functions:default:getFeedPage`. Zachová přesné dosavadní archivní, moderační,
  Business logo a geografické environment profily i provozní účet z baseline;
  odmítne neznámý aplikační klíč nebo vložený nový řádek. Žádné plošné přepnutí fází.
- [Čtecí operátor](../../tools/feed_read_dev.mjs) pořídí baseline, materializuje
  artefakt a ověří skutečný zdrojový ZIP/hashe, prostředky, IAM/secret reference,
 100% provozu a RETIRED staré revize. Všech35 ostatních Functions, Rules a oba
  joby porovná přesně. Control/generační inkarnace se také nesmějí změnit.
  Operátor sám nic nenasazuje ani nemění živá data.

Aktivační web se sestaví/nasadí dosavadním `tools/web_environment.mjs`
v release režimu `dev --archive`, s explicitním projektem shoutout-dev-46c81.
Před a po vydání se ověří konkrétní commit, CI a veřejné hashe artefaktu,
včetně zachování hry/hudby. Nespoléhat na pouhý návratový kód deploy příkazu.

## Pořadí

1. Dokončit společný push/úplné CI aktivačního zdroje. Připravit čistý release
   checkout pro skutečné nasazení a pilotní operátor; dokumentační uzavírání
   nesmí změnit jeho zdrojový commit. Uchovat samostatný čistý kompatibilní
   checkout/web e0789ac s jeho úspěšným úplným CI.
2. Čerstvá baseline cíle, prostředků, Rules/jobů a generací. Připravit aktuální
   aktivní i kompatibilní serverový artefakt; oba z téhož ověřeného zdroje,
   liší se pouze povolenou read fází v environmentu. Cizí změna přechod zastaví.
3. Nasadit pouze getFeedPage, ověřit obsah balíčku/traffic/drain a nezměněné
   okolí. Potom DEV web, veřejné hashe a jedinou změnu konfigurace
   serverCompactFeed. Žádný migrační nebo indexový krok.
4. Až při dostupném skutečném klientu založit/převzít právě dva24h Shouty
   pod Bright_Otter_182/TestBusiness. Provést pilot a ověřit návrat; pak
   obnovit stejný aktivní server/web a znovu ověřit skutečné artefakty.
5. Vlastní smazání obou Shoutů běžným klientem; ověřit historii7 dní,
   archiv dalších60 dní a sedmidenní potvrzení. Žádný Admin hard-delete nebo
   reset kvót. Až poté uzavřít živou akceptaci, nikoli kapacitní/cloudovou bránu.

## Pilotní nástroj a skutečné ověření

[Pilotní CLI](../../tools/feed_read_pilot.mjs) a [jádro](../../functions/feed_read_pilot.js)
mají jen plan/status/adopt/finish. **Nemají create/seed/delete/cleanup mutaci**.
Manifest obsahuje právě2 neměnné sloty A/B, schválené identity,24h dobu a
digest. Plán čte pouze omezená metadata původních zdrojů/žádostí; neprodlužuje
jejich lhůty. Adopt vyžaduje konkrétní novou publikaci, její inkarnaci, obsah,
autora, čas a archiv. Opakování ji nesmí změnit nebo přijmout původní obsah.
Finální stav vyžaduje obě vlastní serverová potvrzení deleteShout a zachovaný
archiv/historii. Technická potvrzení se nemažou před sedmidenní lhůtou.

Příklad příkazů v čistém ověřeném release checkoutu (CI/digest jsou skutečné hodnoty):

```text
node tools/feed_read_dev.mjs baseline --project shoutout-dev-46c81 --output build/read-baseline.json
node tools/feed_read_dev.mjs artifact --project shoutout-dev-46c81 --phase active --baseline build/read-baseline.json --ci-run CI --output build/read-active.json
node tools/feed_read_dev.mjs verify --project shoutout-dev-46c81 --baseline build/read-baseline.json --manifest build/read-active.json --ci-run CI --output build/read-active-proof.json
node tools/feed_read_pilot.mjs plan --project shoutout-dev-46c81 --actors build/read-actors.json --state build/read-pilot.json
node tools/feed_read_pilot.mjs adopt --project shoutout-dev-46c81 --state build/read-pilot.json --label A --ci-run CI --confirm-project shoutout-dev-46c81 --approved-digest DIGEST
node tools/feed_read_pilot.mjs status --project shoutout-dev-46c81 --state build/read-pilot.json
node tools/feed_read_pilot.mjs finish --project shoutout-dev-46c81 --state build/read-pilot.json --ci-run CI --confirm-project shoutout-dev-46c81 --approved-digest DIGEST --clients-complete yes
```

Skutečný klient musí ověřit cold/warm/chybějící tělo, čtení/přečtení a reakce,
starý i nový otevřený klient při kompatibilním návratu a poté aktivní návrat.
Skutečné HTTP vyjednání/Content-Encoding se nesmí odvodit z místní gzip laboratoře
ani z Admin simulace jádra. Bez tohoto důkazu zůstane tento bod otevřený.

## Dosavadní ověření a zbývající krok

Místně17/17 emulátorových testů bez skipů, včetně skutečných serverových operací
publikování/vlastního smazání, kontrol dědičných lhůt a odmítnutí záměny/
neplánované publikace.650 klientských a199 nástrojových testů prošlo; následných
5 cílených release testů ověřilo i převzetí geografického compatibility režimu.
Serverové unit264/264 a lint prošly;1002 emulátorových testů bez hostu se v této
unit sadě přeskočilo (nenahrazuje17 testů skutečně provedených s emulátorem).
Release unit
ověřuje přesné CI, odmítnutí produkce, změn jiných Functions/prostředků/Rules/jobů
a absenci datových mutací pilotního CLI. Celé aktivační CI a nasazení zatím čekají.

Ovládání nativního Chrome zastavila automatická kontrola kvůli neověřitelné URL.
Žádné další UI ovládání v tomto tahu; ruční průchod a fixture až po samostatných
automatických krocích. Nezaměnit připravený kód, skutečné nasazení a živou akceptaci.
Váhy/stavy stupnic ani cíl100 000 účtů/5 000 relací se tím nemění.
