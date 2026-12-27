# ShoutOut – pokyny pro AI agenty

## Základní pravidlo

- Nevymýšlej si stav projektu. Nejdřív jej ověř v kódu, konfiguraci, testech,
  dokumentaci nebo dostupném prostředí.
- Jasně rozlišuj potvrzený fakt, pravděpodobnou příčinu a návrh.
- Když odpověď nelze bezpečně zjistit a volba by podstatně změnila výsledek,
  stručně se zeptej uživatele.

## Zdroje pravdy

- Za skutečné chování považuj aktuální kód a konfiguraci; dokumentace může být
  zastaralá a při rozporu ji oprav.
- Při navazování nejdřív přečti `docs/PROJECT_STATUS.md` a `docs/TODO.md`.
  Ostatní dokumenty vyhledej přes [hlavní rozcestník](docs/README.md).
  Podrobné checkboxy jsou v `docs/BACKLOG.md`, serverové požadavky a kritéria
  dokončení v `docs/MVP_SERVER_PLAN.md`. Archiv v `docs/archive/` zachovává
  historii; jeho staré stavy nejsou důkaz současného chování nebo nasazení.
  Architekturu a provozní postupy ověřuj v
  `docs/reference/ARCHITECTURE.md` a `docs/operations/SETUP_AND_OPERATIONS.md`.
- Před změnou vyhledej existující implementaci, testy a podobné vzory. Nedoplňuj
  nové role, limity, ceny, oprávnění ani produktová pravidla bez podkladu.
- U změn práce s osobními údaji, obsahem, propagací nebo veřejnými institucemi
  projdi při návrhu i před vydáním [kontrolní seznam MVP-21](docs/plans/MVP_21_LEGAL_REVIEW.md#development-checklist).
  V příslušném plánu uveď dopady, důkazy a otevřené otázky pro právníka.
  Vycházej z pravidel EU a ověř odchylky cílového státu. Dřívější rozbor
  použij znovu, pokud se nezměnily předpisy, země, účel ani skutečné zpracování.

## Práce se změnami

- Před úpravami nejdřív ověř stav a předlož konkrétní rozsah změny uživateli
  ke schválení. Do té doby prováděj jen průzkum a kontroly bez změny zdrojů.
  Pokud uživatel konkrétní rozsah už výslovně schválil, pokračuj v něm bez
  opakovaného dotazu; při podstatném rozšíření si vyžádej nový souhlas.
- Zachovej nesouvisející uživatelské změny a upravuj jen rozsah aktuálního úkolu.
- Diagnózu bez výslovné žádosti automaticky neměň na implementaci.
- Při změně chování aktualizuj příslušný dokument a stav v `docs/TODO.md`.
  Připravený kód, výsledky kontrol, skutečné nasazení a další krok stručně
  rozlišuj v `docs/PROJECT_STATUS.md`; dlouhou historii do přehledů nepřidávej.
- Lokálně ověřuj změněné chování a přímo dotčené návaznosti podle
  [typu změny](docs/operations/TESTING.md#targeted-checks). U chyby nejprve
  zopakuj problém, pokud je to možné, a potom ověř opravu stejným scénářem.
  Celou sadu, kterou spustí CI, lokálně neopakuj bez konkrétního důvodu.
  Uveď, co prošlo a co zůstává neověřené.
- Související drobné změny spojuj do větších samostatně ověřitelných úseků.
  Předem vymez výsledek, hranici MVP a společný rozsah implementace, testů,
  dokumentace a případného již schváleného DEV ověření. Schválený balík dokonči
  bez opakovaného schvalování jeho rutinních technických kroků; nová produktová
  rozhodnutí a podstatná rozšíření nadále předlož uživateli.
  V autorizovaném rozsahu ukládej malé lokální commity. Po revizi změn,
  chybových stavů, přepínačů, úklidu a návratu spoj související commity
  do jednoho společného pushe. Před nasazením musí projít úplné CI přesného
  nasazovaného commitu. Během CI pokračuj v nezávislé schválené práci,
  pokud tím neovlivníš ověřovanou verzi. Ruční kontroly seskup podle účtu
  a zařízení. U bezpečnosti, oprávnění a dat zachovej důkladné kontroly
  včetně těch, které musí proběhnout před dalším krokem.
  Vylepšení, která neblokují schválenou funkčnost, bezpečnost nebo startovní
  bránu, eviduj po MVP. Nerozšiřuj jimi automaticky právě prováděný balík.
  Podrobnosti jsou v
  [pravidlech kontrolních bodů](docs/operations/RELEASING.md#development-checkpoints).
- Po každém dokončeném úseku aktualizuj stav a důkazy v `docs/progress.json`
  podle [metodiky stupnic](docs/PROGRESS.md). Spusť
  `node tools/project_progress.mjs --write` a `node tools/check_docs.mjs`.
  Při dělení úkolu zachovej pevnou váhu rodiče; připravený kód, ověření,
  nasazení a živou akceptaci nezaměňuj. Ručně nepřepisuj generované metriky.
- Firebase Hosting, pravidla, Functions, data ani jiné externí prostředí
  nenasazuj bez výslovného souhlasu uživatele. Vždy uveď přesný cíl nasazení.
- Od 30. října 2026 uživatel předem schvaluje další rollouty do vývoje
  `shoutout-dev-46c81` i produkční aplikace `go.shoutout-app.eu`
  (projekt `shoutout-production-a1b34`, Hosting site `shoutout-go-a1b34`),
  pokud úspěšně prošlo CI pro přesný nasazovaný commit a platná pravidla vydání.
  V tomto rozsahu se na souhlas s každým rolloutem znovu neptej. Před nasazením
  ověř commit, výsledky CI, odpovídající artefakt a přesný cíl; po nasazení
  ověř skutečný výsledek. Podrobnosti a hranice jsou v
  [RELEASING](docs/operations/RELEASING.md#trvaly-souhlas-s-rollouty).
  První veřejné vydání vyžaduje dokončené MVP a splněnou startovní bránu;
  produkci nadále vydávej z čistého označeného commitu v `main`.
  Souhlas s rolloutem sám nemění pravidla pro
  schvalování implementace, sloučení do `main` a vydávání tagů.
  Uživatel upřesnil, že nová produkční a jiná podstatná rozhodnutí chce
  nadále schvalovat. Trvalý souhlas pokrývá rutinní provedení schváleného
  postupu po úspěšných kontrolách; nové rozhodnutí jím nenahrazuj.

## Výběr změn a publikování

- Před prací s větvemi, vydáním nebo nasazením si přečti
  [docs/operations/RELEASING.md](docs/operations/RELEASING.md). Technické příkazy a prostředí ověř
  také v [docs/operations/WEB_ENVIRONMENTS.md](docs/operations/WEB_ENVIRONMENTS.md).
- Samostatné úkoly vyvíjej v samostatných větvích `feature/<nazev>` nebo
  `fix/<nazev>`. Do `main` patří jen otestované změny schválené uživatelem.
  Rozpracované a neschválené úkoly neslučuj do vydávané verze.
- Před vytvořením nebo přepnutím větve zkontroluj pracovní strom. Existující
  změny na `main` automaticky necommituj, nemaž ani nepřesouvej; jejich
  rozdělení a převod do větví nejdřív navrhni uživateli.
- Produkci sestavuj z konkrétního schváleného commitu v `main`, označeného
  verzí `vX.Y.Z`, a z čisté pracovní kopie včetně kontroly nesledovaných souborů.
  Před nasazením uveď verzi, úplný commit SHA, výsledky kontrol a přesný cíl.
- Souhlas s lokální implementací nebo vývojovým nasazením neopravňuje
  k produkčnímu nasazení. Commit, push, sloučení a vytvoření či publikování tagu
  prováděj jen v uživatelem výslovně schváleném rozsahu.
- Ověř, které pojistky jsou skutečně implementované. Dokumentované pravidlo
  není důkaz automatického vynucení v CI nebo nasazovacím skriptu.

## Komunikace

- Piš uživateli česky, stručně a konkrétně.
- Přiznej nejistotu a chybějící podklady. Pokud děláš odhad, označ jej jako odhad.
- Po dokončení shrň výsledek, ověření a případný zbývající krok.
