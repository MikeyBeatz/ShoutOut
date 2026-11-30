# Jazyky a volba před přihlášením

## Schválený rozsah

Vlastník 30. listopadu 2026 schválil společný výběr jazyka při přihlášení
a v Profilu, místní uchování výslovné volby, italštinu, francouzštinu
a esperanto a nezbytné rozšíření jazykových seznamů v DEV Rules. Po úplném
CI přesného zdroje je schválený DEV web a tyto Rules v `shoutout-dev-46c81`.
Bez Functions, indexů, účtů, testovacího obsahu, změny právní verze,
retenčních lhůt, produkce nebo `main`.

## Implementace

- Nabídka deseti jazyků je v pravém horním rohu přihlášení, dostupná i při
  registraci. Stejný posuvný výběr používá Profil. Přepnutí zachová rozepsaný
  formulář; obnova hesla a navazující dialogy používají právě vybraný jazyk.
- Výslovná volba zařízení má přednost před výchozím jazykem účtu a přežije
  odhlášení i restart. Bez ní se použije jazyk profilu, případně systému.
  Jazyk neobsahuje přihlašovací údaje. Selhání místního úložiště neblokuje
  přihlášení ani vlastní smazání; neúspěšné uložení volby se oznámí.
- `app_locale.dart` řadí zápisy a chrání pozdní obnovení před přepsáním nové
  volby. Profil nesmí po změně přihlášeného účtu použít starou odpověď.
- Přibyly ARB/generated lokalizace `it/fr/eo`, 705 sdílených překladových
  klíčů, nápověda a překlady dosavadních právních a archivních informací.
  Parametry textu se nahrazují jediným průchodem; obsah uživatele se nepřekládá.
  Akční kódy, oprávnění, ceny, časy a samotný souhlas se nemění.
- Společný seznam delegátů je `appLocalizationDelegates` z
  `lib/l10n/delegates.dart`. Pouhé použití generovaného seznamu nestačí pro
  esperantské standardní ovládání. Flutter/intl nemají kompletní esperantská
  data; samostatné delegáty proto dodávají měsíce, dny, datumy, plurály,
  standardní akce a názvy zemí bez úprav SDK nebo globálních tabulek intl.
  Dosavadní vietnamský anglický fallback názvů zemí zůstává výslovný.
- `intl` je přiznaná přímá závislost ve stejné již uzamčené verzi 0.20.2.

## Rules a bezpečný rollout

Mění se pouze tři seznamy povolených kódů: počáteční `users.language`,
vlastní změna `language` a `legal.acceptedLanguage`. Přidané kódy jsou
`it/fr/eo`; deset dosavadních i nových voleb je testovaných stejnými
schématickými a autorizačními kontrolami.

Zdrojové Rules mají archivní a logo přepínače pro místní přípravu. Do DEV
se proto nesmí poslat přímo. Kandidát musí vzniknout přes
`archiveReleaseConfiguration(..., 'active')` a `businessLogoCandidate`.
Před nasazením se musí rovnat aktuálním živým Rules po rozšíření právě
těchto tří seznamů. Právní verze 2026-11-27 a všechny aktivní brány zůstanou.

Pořadí: úspěšné úplné CI přesného commitu → čistý release/manifest se
stejnou aktivní konfigurací → porovnání živého Rules kandidáta → pouze DEV
Rules → DEV Hosting → kontrola skutečných Rules, veřejných hashů a zachování
Functions, plánovačů, původních zdrojů a žádostí. Žádné živé testovací zápisy.
Předchozí kompatibilní web je `4f97e3ae6e064c40f3ef79da0656fd9f2bfdd6b0`,
Hosting `5ffbd2f1496bc20f`; širší seznam kódů je kompatibilní se starým webem.

## Automatické a vizuální ověření

- `test/language_selection_test.dart`: shoda deseti jazyků, perzistence,
  souběh a chyby úložiště, restart/odhlášení, formuláře, překladové parametry,
  nápověda, právní informace, esperantská data/plurály a pokrytí zemí.
- `test/language_preview_test.dart`: tři nové jazyky × světlý/tmavý motiv
  × šířky 320/840 px; přihlášení i posuvná nabídka, bez přetečení a výjimek.
  Náhled používá skutečný repozitářový Urbanist; nezávisí na volitelné cache
  fontů SDK. Jde o opakovatelné měření rozložení, nikoli finální browserovou akceptaci.
  Výstupních 24 PNG je regenerovatelný místní důkaz; náhledy francouzského
  a esperantského přihlášení a nabídky byly zkontrolované.
- `tools/rules/language_selection.integration.test.mjs`: 21 emulátorových
  testů aktuálního aktivního DEV kandidáta. Všech deset jazyků projde skutečnou
  návazností právního přijetí a inicializace profilu. Neznámé kódy, jiné typy,
  cizí profil, podvržení role/polí, neplatný souhlas, ban i mazání jsou odmítnuté.
- Místně prošlo 702/702 klientských testů, 200/200 testů nástrojů a
  21/21 cílených emulátorových Rules testů. Analyzátor a formátování bez chyb.
  Přesné úplné CI a živé nasazení budou doložené samostatně po dokončení.

## Zbývající hranice

Tento úsek nenahrazuje rodilou ani odbornou právní revizi překladů,
celkový audit všech obrazovek/deseti jazyků, nativních buildů a přístupnosti.
Příslušné části mvp-19 a startovní brány zůstávají otevřené; váhy a historicky
uzavřený sedmijazyčný základ se nemění. Odložený feedový pilot a vizuální
kontrola soukromých odpovědí zůstávají pro společný ruční blok.
