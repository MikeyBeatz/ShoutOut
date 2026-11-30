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

## Navržený společný úsek – čeká na souhlas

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
„při podstatném rozšíření si vyžádej nový souhlas“. Produkční zdroje aplikace
zatím změněné nejsou; proběhl pouze průzkum a dočasná diagnostika.
