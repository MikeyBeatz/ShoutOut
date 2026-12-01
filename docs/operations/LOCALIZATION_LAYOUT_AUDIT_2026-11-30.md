# Audit překladů a rozložení deseti jazyků

## Rozsah a výsledek zdrojové revize

Vlastník schválil společnou opravu nalezených překladů, tvarů počtů,
rozložení a regresní ověření; po úplném CI přesného zdroje pouze DEV web
`shoutout-dev-46c81`. Bez změny právní verze 2026-11-27, použití aplikace,
rolí, oprávnění, limitů, Functions, Rules, indexů, retence nebo živých dat.
Pracovní větev `feature/l10n-layout-audit` navazuje na `50c07b5`;
nesouvisející změny hlavní pracovní kopie se nepřebírají.

Původní audit potvrdil české fallbacky ve starších šesti cizích jazycích,
anglický průvodce pro německé/polské/slovenské/ukrajinské/vietnamské UI,
české archivní popisky v it/fr/eo, nesprávné tvary dnů a některých počtů.
Další kontrola zahrnula i dynamické validační zprávy, Business/moderační
popisky, informace o poloze a chybové stavy. Nemění se uložené akční kódy,
uživatelská jména, obsah, skutečné důvody rozhodnutí ani odesílané payloady.

- Sdílený katalog má 782 klíčů pro it/fr/eo; doplněk starších šesti jazyků
  má 478 klíčů a zachovává jejich již existující Business/bug překlady.
  Ostatní dosavadní základní katalogy a generované ARB nadále fungují.
- Archiv rozlišuje původní zápis, pozdější přechod, účtový úklid i anonymizaci
  ve všech deseti jazycích. Překlad nepozměňuje původ důkazu ani jeho časy.
- Dny používají správné tvary; agregovaná oznámení doplňují slovanské tvary
  few a ukrajinské one (např. 21). Nahrazení parametrů neinterpretuje vložený
  uživatelský text jako další překladovou šablonu.
- Vietnamský výběr země už nevrací anglický seznam. Lokální názvy pocházejí
  z [Unicode CLDR](https://github.com/unicode-org/cldr-json/blob/7d2b9cb11cec08f4d333ad73209deb3df0711c3b/cldr-json/cldr-localenames-full/main/vi/territories.json),
  identifikátory poskytovatele se nemění. [Unicode licence](https://github.com/unicode-org/cldr-json/blob/7d2b9cb11cec08f4d333ad73209deb3df0711c3b/LICENSE)
  je přímo u dat a v aplikačním přehledu licencí; žádné nové runtime volání.

## Rozložení

Původních 1 360 scénářů mělo 182 případů přetečení: přihlášení, průvodce,
profilové dlaždice a Business/postihové dialogy. Po doplnění moderační fronty
odhalil test ještě dvě dlouhé jazykové varianty jejího řazení. Opravy:

- Průvodce a heslový dialog mohou posouvat obsah; přihlašovací logo se vejde
  i při velkém písmu. Validace a heslové kontroly zůstávají stejné.
- Profil má běžně tři sloupce; při větším písmu dva, se stejným pořadím.
  Výška roste s textem; názvy dlaždic a datum profilu mohou zalamovat.
- Dlouhé rozhodovací volby mají proměnnou výšku, zalamování a potřebnou šířku.
  Plné popisky hesel jsou nad vstupem a mohou zalamovat; nápověda ani další pole se s nimi nepřekrývají.
- Spodní nabídka jazyků respektuje i otevřenou softwarovou klávesnici.
  Poslední jazyk lze posunout celý do viditelné části.

## Opakovatelné kontroly

| Kontrola | Pokrytí a podmínka |
|---|---|
| `tools/localization_audit.dart` | 165 negen. Dart souborů, 812 statických odkazů, úplnost katalogů a parametrů; také pevné zprávy v proměnných a nepřeložené české widgetové literály |
| `test/localization_catalog_audit_test.dart` | Skutečné helpery ve všech 10 jazycích, parametry, dny 1/2/5/12/22, archiv, slovanské tvary oznámení |
| `test/localization_layout_audit_test.dart` | 19 scén × 10 jazyků × 2 motivy × 320/840 px × písmo 1×/2× = 1 520 variant |
| `test/localization_keyboard_audit_test.dart` | 10 jazyků × 1×/2× písmo × heslo/registrace/výběr jazyka = 60 variant, 320×640 px a klávesnice 300 px |
| Stávající funkční testy | Formuláře, opakování rozhodnutí, nejistá odpověď, změna účtu, kontrast postihů a jazyková perzistence; pouze očekávané dříve české popisky v anglických harnesses se mění na anglické |

Matice zahrnuje přihlášení, průvodce, běžný/Business profil, nastavení,
nápovědu, komunitní/právní informace, Business obrazovku, heslo, rozhodovací
dialogy, feed, kartu, soukromou odpověď, postihový stav, frontu a rozhodovací
panel. Používá pouze syntetické paměťové modely bez Firebase/Auth či nových dat.
Testovací Roboto s Apache licencí je v `test/fixtures/fonts`; není runtime asset.
Fonty tedy nezávisí na nepřenositelné lokální SDK cache.

Výstupy: `build/source-audit.json`, `build/layout-audit.json`,
`build/keyboard-audit.json`. Volitelné `LOCALIZATION_AUDIT_IMAGES=1` vytváří
jen osm vybraných PNG v `build/layout-audit-images`; CI nevytváří stovky obrázků.
Nejde o pixelové golden soubory závislé na systému. Původní chyby zachovává
místní baseline; souhrn je v [měření](../benchmarks/LOCALIZATION_LAYOUT_2026-11-30.json).

## Ručně zkontrolované zdrojové hranice

55 dynamických odkazů není vydáváno za automaticky vyhodnocené. Revize rozlišila:
pevné chybové zprávy, průvodce a tutorial, role/rozhodnutí/kategorie/řazení,
profilové a staff popisky, archiv a lokální čtecí chyby. Pevné zobrazované texty
jsou v katalogu nebo samostatných jazykových tabulkách; technické identifikátory,
uživatelské texty a skutečné serverové důvody zůstávají nezměněné.
Přímé textové literály widgetů zbývají jen názvy ShoutOut/Shout Flight.

Zkracování uživatelského jména, kompaktního shrnutí karty, horního titulku
nebo zvolené hodnoty filtru není považováno za přetečení. Matice je eviduje
odděleně; celé texty/dialogy a rozhodovací volby zůstávají dostupné.
Test zvlášť odmítá oříznutí popisků heslových polí. Tato revize není slib,
že každá kombinace libovolně dlouhého uživatelského obsahu má stejnou výšku.

## Vydání a zbývající hranice

Před vydáním musí projít celková klientská sada, analyzátor, dokumentace
a úplné CI přesného commitu. Nasadí se jen Hosting, se stejným aktivním
archivním/profilem, App Check, app-config a hudbou. Výchozí kompatibilní web:
`1480ca00eb10828badd2e4931940ba1041a4afd3`, Hosting `7b42e65db4d27566`.
Oba Rules releasy, všech 36 Functions, dva joby a původní data se porovnají
čtením; žádné nové fixture ani Auth mutace.

Technický zdrojový/překladový audit lze po těchto kontrolách uzavřít.
Rodilá jazyková a odborná právní revize, úplná přístupnost, nativní buildy
a finální živá vizuální akceptace jsou samostatné otevřené podmínky.
`web-layout-accept`, `translation-accept` a `accessibility-audit` se tímto
nezavírají. Vlastníkem odložené ruční testy budou společně až na konci.

Místní závěrečné kontroly: 717/717 klientských, 200/200 nástrojových testů,
1 520/1 520 rozložení a 60/60 klávesnicových variant; analyzátor i formát
bez chyb, 812 statických odkazů/782 sdílených klíčů bez chyb a osm náhledů
zkontrolovaných. Úplné CI a skutečný DEV výsledek ještě čekají.

Při závěrečné kontrole byla odstraněna nevhodná polská varianta osobního
počtu: také 2/22 používá dosavadní genitivní šablonu użytkowników a odpovídající
sloveso. [Pravidlo vazby číslovky a osobního podstatného jména](https://zpe.gov.pl/a/przeczytaj/DVvjiEYAM).
Regrese ji odlišuje od českého/slovenského few a ukrajinského one.

## Dokončené DEV nasazení

Zdroj `d1abd113f6eed39a8dd99fbbff9b5787b6775d38` má [úspěšné úplné CI 46441120608](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46441120608) včetně klientských,
Chrome, Rules, všech serverových/archivních/údržbových regresí a webového buildu.
Z čisté kopie `build/releases/l10n-d1abd11` byl nasazen pouze Hosting
`8aa5945f1121d836` do projektu/site `shoutout-dev-46c81`. [Aktuální web](https://shoutout-dev-46c81.web.app/?mvp=d1abd11).

Shoda všech 68 veřejných souborů a pěti kontrol druhé DEV domény je ověřená.
Všech 36 Functions (zdroje/IAM/prostředky), oba plánovače, Firestore Rules
`23c4a470-654a-4530-8b0a-25656a64fb50` a Storage Rules
`012b8e9c-e015-4a63-afac-fe092766a520` zůstaly beze změny. Zachované jsou
app-config/hudba, feed control/inkarnace a metadata čtyř původních Shoutů
a tří žádostí včetně časů. Žádné živé datové ani Auth mutace.
Event filtry se normalizovaly pouze v porovnávací kopii; raw odpovědi jsou zachované.

Místní důkazy: `build/l10n-baseline.json`, `build/l10n-predeploy.json`,
`build/l10n-verify.json` a `build/environments/dev.manifest.json` v releasu.
Tento záznam popisuje vydání d1abd11. Navazující funkční feedový pilot je
[uzavřený](FEED_STARTUP_VISIBILITY_2026-11-30.md#client-accepted) a aktuální
b497df2 zachovává celý tento audit. Další návrat kvůli pilotu se neprovádí;
aktuální vydání a návratovou verzi určuje [WEB_ENVIRONMENTS](WEB_ENVIRONMENTS.md).

První běh 46438630334 zdroje 61bf086 byl vědomě zrušen po nálezu polského
tvaru osobního počtu; nic z něj nebylo nasazeno. Důkaz vydání je pouze nové
úspěšné úplné CI 46441120608. Technický úsek translation-full-audit je doložený;
ostatní akceptační brány a váhy zůstávají zachované. Main, tagy a produkce se neměnily.

## Dokumentační checkpoint

Zápis 7ad1635 mění pouze dokumentaci a měřicí JSON. Konzervativní výběr CI
řadí obecné JSON soubory mimo zvlášť povolené progress/snapshots do plného
režimu. Nadbytečný běh 46447722645 byl proto zastaven; žádný nový rollout
z něj neproběhl. Místní kontroly dokumentace a metrik již prošly.
Navazující čistě textový checkpoint používá lehký režim. Nejde o náhradu
aplikačního ověření: skutečně vydaný d1abd11 má úspěšné úplné CI 46441120608.
