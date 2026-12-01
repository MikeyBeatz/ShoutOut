# Start feedu, viditelnost a fokus

## Potvrzený živý výsledek

Na vráceném webu f75259b / Hosting d40caca7255e80a8 uživatel po Ctrl+R
viděl „Feed se nepodařilo načíst…“. Ruční obnova potom fungovala. Tento výsledek
není čistou akceptací startu a původní klientský pilot zůstává otevřený.
Aktivní getFeedPage je ověřený 13c4212 / getfeedpage-00014-zaw.

Oba původní A/B už byly vlastními autory smazány. Samostatná kontrola dat
potvrdila deleted, vlastní deleteShout potvrzení, zachovaný archiv a přesně
7 dní historie. Čtyři původní zdroje a tři účtové žádosti jsou beze změny.
Pilotní stav nebyl označen finished; data-only kontrola nemá clients-complete.
Soukromý důkaz: build/releases/feed-read-13c4212/build/read-client-own-deletions-20261130-proof.json.

## Reprodukce a hranice diagnózy

[ReadTrackingRoot](https://github.com/MikeyBeatz/ShoutOut/blob/f75259b99c738c74746202f4e4ee559da98172e9/lib/read_tracking_widgets.dart)
pozastaví B2 při inactive; webová aktivita navíc spojuje viditelnost s hasFocus.
[ReadSessions.synchronizeForFeed](https://github.com/MikeyBeatz/ShoutOut/blob/f75259b99c738c74746202f4e4ee559da98172e9/lib/read_tracking_controller.dart)
v tomto stavu vyhodí StateError. Home jej zobrazí jako obecnou chybu feedu.
[Flutter](https://api.flutter.dev/flutter/dart-ui/AppLifecycleState.html) na webu
rozlišuje viditelnou kartu bez vstupního fokusu (inactive) od skryté (hidden).

Dočasný místní test skutečných ReadTrackingRoot + ReadSessions, paměťového
úložiště a falešného transportu reprodukoval: inactive odmítne první bránu bez
síťového požadavku; po resumed se snapshot dokončí a další ruční brána projde.
Test prošel, bez živých dat či sítě. Soukromé soubory v pracovní kopii opravy:
build/read-startup-inactive-diagnostic_test.dart a build/read-startup-inactive-diagnostic.log.

Ve vymezeném živém okně 22:47:45–23:06 SEČ bylo 18 POST, všechny200, žádný
serverový ERROR, bez další stránky logů. Uchovány jen povolené technické údaje,
žádné hlavičky, tokeny ani texty obsahu. Samotné logy ani test nedokládají
konkrétní fokus při uživatelově selhání; jde o reprodukovanou cestu odpovídající
projevu, ne o prokázání jediné možné příčiny živého pokusu.

## Schválený společný úsek

Vlastník výslovně schválil opravu a právě jeden další DEV testovací Shout.
Samostatná větev fix/feed-startup-visibility vychází z čistého 29d3039;
nesouvisející změny hlavní pracovní kopie se nepřebírají.

- Oddělit povolení načítání viditelného webu od fokusu potřebného pro měření
  přečtení. Viditelná stránka se má při startu načíst i s fokusem v DevTools;
  celá viditelnost obsahu +1 sekunda a zákaz čtení bez fokusu zůstanou stejné.
- Skrytou kartu pozastavit; po návratu bezpečně navázat. Samotné změny fokusu
  nesmějí přidávat opakované synchronizace ani nové časovače. Zachovat hranice
  fronty, epochy a účtové ochrany; skutečná síťová/datová chyba zůstane chybou.
- Ověřit start s/bez fokusu, skrytí během požadavku, návrat, změnu účtu,
  souběh a nezměněné měření přečtení. Doplnit pouze bezpečné rozlišení fáze
  klientské chyby bez identit, obsahu či tokenů; žádná nová cloudová telemetrie.
- Společný commit/push a úplné CI přesného zdroje; potom pouze DEV web
  shoutout-dev-46c81. Functions, Rules, role, prostředky, kvóty, retence a
  produkce se nemění. Dosavadní A/B se neobnovují.
- Pro živé ověření nejvýše jeden nový běžný syntetický 24h Shout pod stávajícím
  TestBusiness, vytvořený běžným klientem až před závěrečným testem; bez propagace,
  kategorie Dotaz, existující pobočka Ústí. Potom vlastní smazání a kontrola
  běžné historie/archivu, bez hard-delete nebo nových Auth účtů.

Jde o nové řízení viditelnosti/fokusu a další testovací obsah nad původními
dvěma již smazanými fixture. [AGENTS.md](../../AGENTS.md), Práce se změnami:
„při podstatném rozšíření si vyžádej nový souhlas“. Tento konkrétní souhlas
už byl udělen; další rutinní DEV rollout se znovu neschvaluje.

## Implementace a ověření

[VisiblePageActivity](../../lib/visible_page_activity.dart) odděluje viditelnou
stránku od vstupního fokusu. Na webu povolí práci i v inactive, ale hidden,
paused, detached nebo skrytý DOM práci pozastaví. Nativní inactive zůstává
pozastavený. [Platformní adaptér](../../lib/read_state_platform_web.dart) má
samostatný signál viditelnosti a původní přísný signál fokusu pro přečtení.

[ReadTrackingRoot](../../lib/read_tracking_widgets.dart) řídí B2 viditelností;
samotné ReadTrackedContent stále vyžaduje fokus, resumed, celý obsah a jednu
sekundu. [Home](../../lib/src/home.dart) používá stejnou aktivitu pro start,
novinky a pohyb. Změny fokusu hodnotu nemění, proto neruší první požadavek ani
nepřidávají nové synchronizace, časovače nebo změny dosavadních četností.
Skrytý první start počká na návrat; skutečné skrytí ruší rozpracované stránky.
Před další fází i zobrazením/scrollováním se kontroluje původní požadavek a účet.

Konzolové „Feed request failed: code=…“ nově obsahuje pouze pevnou fázi
stage=read-sync/location/page/commit. Nevypisuje identitu, polohu, text ani token.
Síťová nebo neplatná read odpověď dál zastaví novou hranici řazení, bez
automatického opakování při pouhém návratu fokusu.

[Nativní test](../../test/visible_page_activity_test.dart) kontroluje přechody
viditelnosti/fokusu, nativní pozastavení a odpojení posluchačů.
[Chrome suite](../../test/feed_startup_visibility_browser.dart) používá skutečné
ReadTrackingRoot + ReadSessions + DOM události a paměťový transport. Pokrývá
viditelný inactive start, skrytý start/návrat, přerušení během požadavku, změnu
účtu, chybnou a nedostupnou odpověď a nezměněnou sekundovou podmínku přečtení.
Je součástí úplného CI; žádná Firebase služba ani přihlašovací údaje se v ní
nepoužívají. Dosavadní regrese hranic/front/souběhu zůstávají zachované.

Místní průchod: 75 cílených nativních testů, všech 737 klientských testů a
7 Chrome scénářů prošlo. Úplná analýza i formát bez nálezů.
Zdroj b497df23c77bda13e2922f84b2552588c10b1e25 má
[úspěšné úplné CI 46530957472](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46530957472),
50 úspěšných kroků a pouze očekávaný skip uploadu chybových logů.
Nový Chrome soubor je součástí běžného prohlížečového kroku a také prošel.
Lokální Windows Flutter test server měl problém s cestou CanvasKit: přes
izolované testovací Chrome byly dodány jen dva původní soubory SDK, s ověřenými
hashi. SDK ani aplikace se kvůli tomu neměnily; Ubuntu CI použije běžný server.
Soukromé logy jsou v build/reviews/feed-startup-visibility/build/startup-*.log.

## DEV a poslední klientská kontrola

Oprava je 1. prosince 2026 nasazená pouze na projekt/site shoutout-dev-46c81
jako Hosting ea5d5b3621606b68. Čistý release build/releases/feed-startup-b497df2
odpovídá přesnému zdroji a úplnému CI. Z veřejného buildu se změnil jen
main.dart.js; navíc se změnil neveřejný .last_build_id, vyloučený ověřeným
Hosting ignore. Konfigurace, právní verze, hudba a ostatní soubory mají stejné hashe.
Návratový web zůstává f75259b / Hosting d40caca7255e80a8; zachoval by
známou dřívější chybu prvního načtení. Žádná nová změna backendu pro návrat není potřeba.

Před/po byly porovnány všechny 36 Functions, Firestore/Storage Rules, oba joby,
feed control a inkarnace generace, šest existujících zdrojů (původní čtyři a
již smazané A/B) i tři účtové žádosti. Vše zachované, žádný živý datový/Auth zápis.
getFeedPage zůstává aktivní getfeedpage-00014-zaw ze zdroje 13c4212.
68 skutečně veřejných souborů +5 kontrol druhého DEV originu odpovídá manifestu.
Soukromé důkazy: startup-ci.json, startup-artifact-proof.json, startup-baseline.json,
startup-predeploy.json a startup-verify.json v build/releases/feed-startup-b497df2/build.

Klientský blok používal právě jeden nový 24h Shout „MVP startup b497df2“,
vytvořený běžným klientem pod TestBusiness. Původní A/B nebyly obnovené,
žádný nový Auth účet nevznikl. Výsledek je uzavřený níže.

<a id="client-accepted"></a>

## Živá akceptace a uzavření

Vlastník 1. prosince 2026 potvrdil celý společný blok „Vše prošlo bez chyby“:
první Ctrl+R s fokusem v konzoli pod TestBusiness, další Ctrl+R po publikaci,
první feed a detail pod Bright_Otter_182 a vlastní smazání pod TestBusiness.
Nebyla potřeba pomocná plovoucí obnova k překrytí prvního selhání.
Jde o akceptaci nového webu; konkrétní fokus při původním selhání f75259b
nebyl zpětně zaznamenaný a jeho jedinou možnou příčinu netvrdíme.

Samostatná serverová kontrola našla přesně jeden nový zdroj s očekávaným
autorem, nadpisem/textem, inkarnací a původní platností 24 hodin. Je deleted,
má vlastní potvrzení deleteShout, validovaný archiv a historyUntil přesně
publicUntil +7 dní. Šest předchozích zdrojů, tři žádosti, control a inkarnace
generace jsou beze změny. Úklid zachovává běžné lhůty, neprovádí hard-delete.

Původní operátor read pilotu byl potom uzavřen jako finished: oba starší A/B
zůstávají vlastnicky smazané a archivované, jejich sedmidenní historie i
potvrzení jsou platné. Původní čtyři zdroje a tři žádosti se znovu ověřily.
Obě kontroly byly čtecí; změnily pouze místní důkazy/stav, bez živých zápisů
agenta, Auth mutací, resetu kvót nebo prodlužování retence.

Soukromé důkazy: build/read-startup-ui-acceptance-20261201.json,
build/read-client-final-acceptance-20261201.json a
build/releases/feed-startup-b497df2/build/startup-client-deleted-proof.json.
Původní manifest je build/releases/feed-read-13c4212/build/read-client-20261130T154430Z-pilot.json,
phase finished. SDK cold/warm/doplnění 2/0/1 i oba směry podpisové kompatibility
byly přijaty v původních průchodech a znovu se neopakovaly. Skutečná HTTP
odpověď neměla Content-Encoding; cloudový gzip/Brotli není doložený.

Tento DEV funkční/přenosový pilot a oprava startu jsou uzavřené. Zůstávají
samostatné jazykové/přístupnostní/vizuální regrese, cloudová kapacita a
produkční startovní brána. Tato akceptace nemění váhy ani rozsah těchto bodů.
