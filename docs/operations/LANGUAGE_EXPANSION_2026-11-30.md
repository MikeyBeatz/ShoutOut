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
  Původní vydání ponechalo vietnamský anglický fallback názvů zemí;
  [navazující audit](LOCALIZATION_LAYOUT_AUDIT_2026-11-30.md) jej nahrazuje místním seznamem.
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

<a id="dev-vysledek"></a>

## DEV výsledek

Zdroj `1480ca00eb10828badd2e4931940ba1041a4afd3` má [úspěšné úplné CI 46413679853](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46413679853), včetně klienta,
Chrome, celé sady Rules/serverových transakcí, archivu, údržby a webového buildu.
První běh ee10204 zastavila pouze chybějící volitelná SDK cache fontů v testu;
opravený náhled používá repozitářový Urbanist a všech 12 variant prošlo.
702 místních klientských, 200 nástrojových a 21 cílených Rules testů prošlo;
po poslední drobné úpravě 58 cílených klientských a 12 přenositelných náhledových.

Z čisté kopie `build/releases/languages-1480ca0` byly vydané pouze DEV Rules
`23c4a470-654a-4530-8b0a-25656a64fb50` a Hosting `7b42e65db4d27566` do `shoutout-dev-46c81`.
Porovnání živého pravidlového zdroje potvrdilo právě tři rozšířené seznamy
jazyků, včetně přijetí podmínek. Ostatní podmínky, aktivní archiv/logo,
právní verze, Storage Rules a indexy zůstaly zachované.

Všech 68 veřejných souborů a 5 kontrol druhé DEV domény odpovídá
release manifestu. App-config i hudební asset mají původní obsah. Všech 36
Functions včetně prostředků/IAM/zdrojů, oba plánovače, feed control/inkarnace,
4 původní Shouty a 3 původní žádosti včetně createTime/updateTime jsou shodné
s výchozím snímkem. Pořadí event filtrů z API se normalizovalo jen v porovnávací
kopii, původní odpovědi zůstaly uložené. Žádné živé datové ani Auth mutace.

Místní provozní důkazy: `build/language-baseline.json`,
`build/language-predeploy.json` a `build/language-verify.json` v čistém releasu;
manifest `build/environments/dev.manifest.json`. Náhledy jsou v
`build/reviews/languages-login/build/language-previews-final`.
Ruční živé přepnutí jazyků a celková rodilá/právní/přístupnostní revize nejsou
těmito automatickými výsledky prohlášené za dokončené.

Odložený feedový pilot dál používá serverový/pilotní zdroj 13c4212. Po jeho
budoucím dočasném návratu obnovit dnešní web `1480ca00eb10828badd2e4931940ba1041a4afd3`, nikoli starší
13c4212 nebo 4f97e3a, aby zůstala oprava soukromých odpovědí i deset jazyků.
Main, tagy ani produkce se tímto úsekem nemění.

Navazující [audit a oprava všech deseti jazyků](LOCALIZATION_LAYOUT_AUDIT_2026-11-30.md) zachovává toto vydání jako historický důkaz, nikoli aktuální úplný audit.
