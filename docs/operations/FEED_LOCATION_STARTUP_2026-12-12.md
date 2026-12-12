# První získání polohy na webu – 12. prosince 2026

## Schválený rozsah

Vlastník potvrdil opravu po nálezu: po povolení polohy při prvním spuštění
zůstává výzva „Pro zobrazení okolí povol polohu.“; ruční obnova již funguje.
Balík zahrnuje klienta, regrese, dokumentaci, commit/push, úplné CI přesného
zdroje a pouze DEV Hosting `shoutout-dev-46c81`. Nezahrnuje Functions, Rules,
datové zápisy, Auth účty, nové fixture ani změnu retence. Ruční kontrola je
poslední krok. Odložený pobočkový pilot zůstává samostatný.

## Potvrzená diagnóza

V připnutém `geolocator_web 4.1.4` volá `requestPermission()` již samo
`getCurrentPosition()`, získanou polohu zahodí a při libovolné výjimce vrací
`deniedForever`. Původní Home následně požadoval polohu podruhé s Dart limitem
8 sekund. Prázdná poloha v prostorovém feedu vždy zobrazila výzvu k povolení,
bez ohledu na skutečný důvod. Tyto cesty jsou potvrzené v kódu; konkrétní
výjimka z uživatelova původního zařízení zaznamenaná není.

Nativní časový limit webového Geolocation API nezahrnuje čekání na svolení
ani viditelnost dokumentu, viz [specifikace W3C](https://www.w3.org/TR/geolocation/).
Proto jej nelze zaměnit za Dart časovač od začátku požadavku.

## Implementace a bezpečné hranice

- `lib/location_acquisition.dart`: na webu jediný `getCurrentPosition()`
  s nativním limitem 8 sekund. Samostatná žádost o oprávnění se neprovádí.
  Úspěšný výsledek se rovnou použije v Home.
- Pouze rozpracované požadavky stejného účtu, přesnosti a limitu se sdílejí.
  Dokončené polohy se v této vrstvě neukládají. Osobní publikace má nadále
  nový požadavek s vysokou přesností a limitem 15 sekund.
- Pozdní výsledek po změně účtu nebo zániku obrazovky se nepoužije.
  Stávající kontrola pokusu prostorového feedu brání přijetí zastaralé relace.
- Odmítnutí, timeout a jiná nedostupnost mají odlišné existující zprávy,
  již přeložené do deseti jazyků. Poslední známá poloha má původní chování.
- Nativní cesta zachovává kontrolu služby/oprávnění a původní časový limit
  po udělení oprávnění. Prahy pohybu, čtení ani serverové smlouvy se nemění.

## Ověření

Osm cílených lokálních testů prošlo: zpožděné svolení, společný požadavek,
čerstvá přesná publikace, timeout/nový pokus, rozlišení odmítnutí a chyby,
změna účtu, zánik vrstvy a nativní oprávnění/timeout. Analýza bez nálezů.
Rozšířený explicitní Chrome test obsahuje dvě regrese fokusu/viditelnosti
a změny účtu; místní Chrome zatím nepostoupil přes načítání testu, výsledek
není vykazován jako úspěch; lokální běh byl ukončen. Úplná klientská sada
prošla: **806 testů**, včetně všech osmi nových. [Úplné CI48979722063](https://github.com/MikeyBeatz/ShoutOut/actions/runs/48979722063)
přesného zdroje `6ee2bb2bccfa8df75e365ed3ae85d7ef39da78ad` prošlo v obou úlohách,
včetně všech prohlížečových regresí.
Žádný z těchto testů nevolá živý Firebase ani skutečnou GPS.

## Vydání a návrat

Samostatná větev `fix/feed-location-startup` vychází z vydaného klienta,
bez neaktivované práce Business identity v jiné větvi. Před nasazením musí
projít úplné CI přesného commitu. Sestavení musí zachovat dosavadní aktivní
DEV konfiguraci včetně pobočkového prémia, archivu, feedu, hry a jazyků.
Pouze DEV Hosting byl vydán: **9ab6bfb7c8c29caf**. Ověřeno
68+4 veřejných hashů; všech37 Functions, Firestore/Storage Rules a oba joby
jsou zachované. Bez živých obsahových/Auth zápisů. Předchozí web pro návrat je `e48e30e443216e3cb1bcdbc9d21db12504298997`,
Hosting `0bac1e9d45633de6`; jde i o kompatibilní návrat bez datové migrace.

## Ruční kontrola a potvrzení vlastníka

V původním problémovém prohlížeči použít opravený DEV web a stav oprávnění
polohy „Zeptat se“. Povolit polohu a nechat doběhnout první feed bez stisku
plovoucí obnovy. Prázdný úspěšně načtený feed je v pořádku. Není potřeba mazat
data webu, místní přečtení, jiné souhlasy ani vytvářet Shout. Vlastník12.12.2026 odpověděl „dobrý, pokračujeme“;
potvrzení opravy tím přijímáme. Samostatná celá mobilní/desktopová akceptace
polohy zůstává otevřená. Následuje odložený pobočkový pilot.
