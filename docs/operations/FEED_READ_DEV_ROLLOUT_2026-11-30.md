# DEV zapojení optimalizovaného čtení – 30. listopadu 2026

## Aktuální závěr – DEV pilot živě ověřený a uzavřený

Oba směry podpisové kompatibility, cold/warm/doplnění a návrat aktivního
getfeedpage-00014-zaw jsou ověřené. Na f75259b po Ctrl+R nastala skutečná chyba,
až ruční obnova načetla obsah. [Navazující oprava](FEED_STARTUP_VISIBILITY_2026-11-30.md)
b497df2 / úplné CI46530957472 / Hostingea5d5b3621606b68 už je v DEV;
68+5 veřejných hashů a zachování všech 36 Functions, Rules, jobů a dat ověřené.
Vlastník potvrdil první načtení pod oběma účty v původním prohlížeči, další
Ctrl+R po publikaci i detail. [Živá akceptace](FEED_STARTUP_VISIBILITY_2026-11-30.md#client-accepted)
uzavírá opravu startu i celý funkční/přenosový pilot.

A/B byly vlastními autory smazány. Nezávislá data-only kontrola potvrdila
deleted, vlastní potvrzení, archivy a přesnou sedmidenní historii, původní
4 zdroje a 3 žádosti beze změny. Po dokončení všech klientských kroků byl
původní operátor znovu čtecím průchodem ověřen a uzavřen jako finished.
Vlastník schválil opravu startu/viditelnosti a nejvýše jeden nový 24h Shout
vytvořený běžným klientem při konečném průchodu. Je také vlastnicky smazaný,
archiv a přesná sedmidenní historie zachované. Všech šest předchozích zdrojů
a tři žádosti jsou beze změny. Žádné nové Auth nebo další nasazení.
Podpisy/HTTP skripty se znovu neopakovaly; odpověď byla bez Content-Encoding.
Následující checkpointy zachovávají
časový průběh; dřívější „čeká UI/úklid“ není současný stav.

## Obnovený pilot a nalezená blokace

Vlastník obnovil skutečný klientský pilot; A/B byly jednou publikované a
čtecím operátorem převzaté včetně archivů. Další fixture nevznikají.
Bright má čekající přečtení staršího deleted zdroje a původní B3
kvůli tomu odmítal celý feed i po Ctrl+R. [Schválená klientská oprava a
regrese](FEED_DEFERRED_READ_2026-11-30.md) předcházejí dokončení pilotu.
Dosavadní údaje bez fixture níže popisují původní nasazení. Opravený web
f75259b / úplné CI 46467301705 / Hosting e78997b97b033e01 je vydaný a automaticky
ověřený; při dočasném rollbacku obnovit právě jej, nikoli starší jazykové verze
uvedené v historických checkpointech níže. Serverový/pilotní zdroj zůstává 13c4212.
Bright ve stejném původně chybujícím prohlížeči potvrdil načtení feedu i A/B:
„vše funguje“. Cloudové SDK/HTTP je ověřené níže; starší web, aktivní návrat
a vlastní smazání A/B zůstávají otevřené.

Pod Bright vlastník následně potvrdil okamžité přidání/odebrání palce i záložky
u B bez chyby a přepnutí na TestBusiness. Skutečný SDK test proběhl skriptem
build/feed-cloud-check.js; klient má zůstat pod TestBusiness na Profilu
a po testu uchovat tutéž otevřenou kartu pro obě kompatibilní fáze.

Skutečné přihlášené SDK pod TestBusiness 30.11.20:39:45 UTC potvrdilo tři
požadavky: cold 2 řádky / 2 těla, warm 2 / 0, cílené doplnění 2 / 1;
vždy packed-v1 a pouze existující A/B. Původní klientská karta drží návazný
důkaz v RAM. U skutečného POST200 z 21:39:45 SEČ bylo v odpovědi Content-Length
7927 a Content-Type application/json; Content-Encoding chybí, ačkoli klient
HTTP kompresi nabízel. Pozorovaná odpověď tedy nebyla HTTP komprimovaná;
lokální gzip/Brotli kohorty nejsou důkazem cloudové komprese a provozní
rozpočet musí pro tuto cestu počítat s identity přenosem. Aktivace HTTP
komprese není součástí tohoto pilotu. Uchované jsou pouze nutné bezpečné
údaje odpovědi, žádné hodnoty přístupových hlaviček. Soukromé důkazy:
build/read-client-cloud-check-20261130.json a build/read-client-http-check-20261130.json.

Kompatibilní getFeedPage byl vydán ze stejného 13c4212 / úplného CI46375422018.
Čerstvá baseline a preflight 20:41 UTC vyloučily cizí změny. Nativní přísný
operátor potvrdil skutečný zdrojový ZIP, stejné prostředky/IAM/secrets,
revizi getfeedpage-00013-bul, 100 % jejího provozu a všech 12 starších revizí
RETIRED. Ostatních 35 Functions, Rules, oba joby, control a inkarnace generace
zůstaly zachované. Bez změny webu/dat/Auth. Soukromý důkaz:
build/releases/feed-read-13c4212/build/read-client-compat-20261130T2041Z-proof.json.
Původní otevřený TestBusiness klient v 21:58:45 SEČ potvrdil přijetí starého
packed důkazu: legacy doplnění 2 řádky / 1 tělo a následný výběr 2 / 0.
Nový legacy důkaz zůstává v RAM pro __shoutoutReadRestoreCheck(). Výstup:
build/read-client-compat-check-20261130.json. Kompatibilní fáze zatím zůstává
živá; čeká ověření starého webu ve druhé kartě stejného účtu a aktivního
návratu, první karta se nesmí obnovit. Webový krok má samostatnou čerstvou
baseline/preflight build/read-client-old-web-20261130T2100Z-*.json.

Starší web e0789ac / CI46363909690 byl vydán jako Hosting1bf95acce0bf751e:
68 veřejných hashů +5 alias kontrol, všech 36 Functions, Rules, oba joby,
control a inkarnace generace zachované. Důkazy jsou public-proof/scope-proof
v uvedené sadě 2100Z. Vlastník ve druhé TestBusiness kartě oznámil chybu
prvního načtení feedu; plovoucí obnova a detail poté fungovaly. Jde o částečný
průchod, nikoli čistý úspěch cold startu. V úplném serverovém okně 22:03:30–22:08
SEČ bylo 6 POST, všechny200, žádný serverový ERROR; konkrétní klientská příčina
nebyla prokázaná. Bez opravy zmrazeného starého artefaktu. Soukromé záznamy:
build/read-client-old-web-ui-20261130.json a sanitizovaný read-client-old-web-startup-20261130-safe-logs.json.

Aktivní getFeedPage byl následně obnoven ze stejného 13c4212 / CI46375422018.
Přísný zdrojový/resource/drain důkaz 2108Z potvrdil getfeedpage-00014-zaw,
100 % jejího provozu a všech 13 starších revizí RETIRED; ostatních 35 Functions,
Rules, oba joby, control a generace beze změny. Původní TestBusiness karta
ve 22:43:00 SEČ potvrdila legacyProofAccepted: packed-v1, 2 řádky / 1 tělo.
Oba směry podpisové kompatibility jsou tedy skutečně ověřené; soukromý výstup
je build/read-client-restore-check-20261130.json.

Po čerstvé baseline/preflight 2144Z byl vrácen čistý web f75259b / CI46467301705
na Hostingd40caca7255e80a8. Všech 68 veřejných hashů a 5 alias kontrol odpovídá;
všech 36 Functions, Rules, oba joby, control a generační inkarnace zachované.
Soukromé důkazy jsou read-client-final-web-20261130t2144z-public-proof.json
a read-client-final-web-20261130T2144Z-scope-proof.json v původním pilotním release.
Omezený status stále potvrdil 2 aktivní archivované fixture, 4 původní zdroje
a 3 žádosti bez změn, žádné Auth mutace. Zbývá jeden společný blok aktuálního
UI pod oběma účty a jejich vlastního smazání pouze A/B s normální historií/archivem.
Při první aktuální chybě zastavit bez maskování obnovou. Starý cold neúspěch
zůstává explicitně zaznamenaný; tento checkpoint neuzavírá celý klientský pilot.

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
a absenci datových mutací pilotního CLI. Aktivační zdroj
`13c4212ee8018605bd0d36f518ffe1fd0a35a459` má
[úspěšné úplné CI46375422018](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46375422018),
včetně všech požadovaných serverových/Chrome/Rules/archivních/kapacitních kontrol
a webového buildu. Nejde o dokumentační CI. [Zkrácený CI report](../benchmarks/FEED_READ_DEV_CI_2026-11-30.json)
zachovává přesný source SHA a hash původního artefaktu:16 čtecích/24 HTTP/24
pohybových měření, warm274→174 reads a loopback gzip21 270→16 267 B. Cloudová
komprese a5 000 relací tím nejsou ověřené.

## Skutečné DEV nasazení a hranice

Navazující [UI oprava soukromých odpovědí](PRIVATE_REPLY_UI_2026-11-30.md) vydala
web4f97e3a/Hosting5ffbd2f1496bc20f se stejným app-config a zachovaným serverem.
Při pozdějším pilotu vrátit po dočasném rollbacku tento aktuální aktivní web,
nikoli staré UI13c4212. Serverový operátor/jeho úplné CI zůstávají připnuté
na13c4212; klientský pilot a nové fixture zůstávají odložené vlastníkem.

Nasazený je pouze getFeedPage a web ze zdroje13c4212, projekt/site
`shoutout-dev-46c81`. Function `getfeedpage-00012-sef`:108 souborů vydaného
zdrojového ZIP shodných,100% provozu a všech11 starších revizí RETIRED.
Node22/min0/max1/concurrency1/256 MiB/15 s,IAM,secret reference a provozní účet
zachované. Ostatních35 Functions, Rules a oba joby přesně shodné s baseline;
reader feed-v3 a writery v1/v2/v3 i inkarnace zachované. Původní4 Shouty a3
účtové žádosti beze změny ID/updateTime. Žádná Auth mutace nebo nová fixture.

Hosting verze `5256713811502969`:68 veřejných souborů na web.app a5 dalších
kontrol na firebaseapp.com souhlasí s místním release. Lokální `.last_build_id`
je v69souborovém manifestu buildu, ale podle skutečných Hosting ignore pravidel
se nevydává; není započten mezi veřejné hashe. Hra i MP3 mají shodný hash.
Nepřihlášený HTTP požadavek na getFeedPage vrací401/UNAUTHENTICATED.

Při ověřování se přísné CLI zastavilo na jediné platformní změně:
`FUNCTION_SIGNATURE_TYPE=http` již není v novém cloudovém metadata environmentu.
[Oficiální Functions Framework](https://github.com/GoogleCloudPlatform/functions-framework-nodejs#configure-the-functions-framework)
stanoví při nepřítomnosti výchozí HTTP; skutečný callable handler byl ověřený401
odpovědí a funkce nemá event trigger. Aplikační environment se změnil pouze
schválenou read volbou. Samostatný důkaz **výslovně** eviduje tuto odchylku,
nezměněný skutečný snapshot i porovnávací kopii s HTTP defaultem; neskrývá ji
pod tvrzení o doslovně shodném environmentu. Přísný nástroj ani aplikace se
kvůli této normalizaci neměnily. Příští rollback vyžaduje novou baseline ze
skutečného aktuálního stavu; nevydávat starou baseline za novou.

Soukromé důkazy jsou v čistém release checkoutu
`build/releases/feed-read-13c4212/build/`: `feed-read-predeploy-baseline.json`,
`feed-read-function-proof.json`, `feed-read-web-proof.json` a
`feed-read-post-web-proof.json`. Poslední proof zachovává skutečná cloudová
metadata a porovnání původních dat, ne texty jejich obsahu nebo přihlašovací údaje.

**Zbývá jediný společný klientský blok:** dvě skutečné24h publikace pod
Bright_Otter_182/TestBusiness, cold/warm/chybějící tělo, reakce/přečtení,
skutečné HTTP vyjednání, otevřený nový i kompatibilní klient při návratu,
opětovná aktivace a vlastní smazání obou Shoutů. Návratové artefakty jsou
připravené/ověřené místně, živý návrat ani pilot se dosud neuskutečnil.
Plán/fixture se založí až při dostupném klientu. Čistý aktivační checkout
zůstává na13c4212 a e0789ac checkout s vypnutým klientem má vlastní úspěšné
úplné CI46363909690; závěrečný dokumentační commit není novým releasem.

Závěrečný zápis8a2769d mění pouze docs, včetně nového JSON souhrnu měření.
Jeho automaticky zvolený plný běh46380526783 byl zrušen jako nadbytečný;
dokumentační kontroly už prošly a tento commit se nenasazuje. Navazující
čistě textový checkpoint používá dokumentační CI. Úplná aplikační podmínka
nadále odkazuje výhradně na nasazený13c4212 /46375422018, nikoli na zelený
výsledek omezeného dokumentačního workflow.

Ovládání nativního Chrome zastavila automatická kontrola kvůli neověřitelné URL.
Žádné další UI ovládání v tomto tahu; ruční průchod a fixture až po samostatných
automatických krocích. Nezaměnit připravený kód, skutečné nasazení a živou akceptaci.
Váhy/stavy stupnic ani cíl100 000 účtů/5 000 relací se tím nemění.

## Novější jazykový web

Po [rozšíření jazyků](LANGUAGE_EXPANSION_2026-11-30.md#dev-vysledek)
je aktuální web1480ca0 / CI46413679853 / Hosting7b42e65db4d27566. Funkční serverový
a pilotní zdroj13c4212 se nemění. Po budoucím dočasném rollbacku obnovit tento
novější jazykový web s opravou soukromých odpovědí; starší cíle obnovy v tomto
datovaném protokolu jsou historické. Rules zůstávají rozšířené o it/fr/eo.

## Obnovovací web po auditu překladů

Po dočasném rollbacku odloženého pilotu obnovit web `d1abd113f6eed39a8dd99fbbff9b5787b6775d38` / [úplné CI 46441120608](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46441120608), Hosting `8aa5945f1121d836`. Server/pilot zůstává 13c4212; konfigurace, archiv a hudba jsou zachované. [Důkazy](LOCALIZATION_LAYOUT_AUDIT_2026-11-30.md).
