# Registrace – jediné nové DEV pokračování16.12.2026

[Stav](../PROJECT_STATUS.md) · [Priority](../TODO.md) ·
[Původní zastavení a schválený rozsah](REGISTRATION_AUDIT_METADATA_2026-12-14.md#bounded-audit-retry-proposal)

## Souhlas a cíl

Vlastník16.12. výslovně schválil dokončení nástroje/testů, společný commit/push
a úplné CI a potom jeden DEV pilot nejvýše dvou účtů/30 minut s návratem OFF.
Pouze `shoutout-dev-46c81 /696035472864`; žádné nové prostředky, role,
Functions/Rules/indexy/job, Auth účty nad původní dva nebo změny retence.
Upgrade, tvorba agenta a IAM se neopakují. Rámec5 000 Kč/měsíc se nezvyšuje
a nadále není tvrdým stropem; účtovací model Identity Platform přetrvává po OFF.
Celé kritérium registrace/ENFORCE zůstává otevřené.

## Připravený kontrakt

- `retry-plan` vyžaduje původní STOP journal, hash doloženého stavu po OFF,
  původní manifest bez vytvořených UID/kroků a původní metriky. Staré soubory
  se nepřepisují. Neznámé metriky zůstávají no-data; známé staré počty se
  přičítají při vyhodnocení STOP100, nenulují se.
- Jediný čerstvý Auth GET vypočte staré i nové otisky. Přesná shoda starých
  otisků s doloženým stavem po OFF propojí schémata bez odhadu původních hodnot.
  Nezměněná ostatní konfigurace, správná role a vypnuté režimy jsou povinné.
- Plán je svázaný s vlastníkem, přesným zdrojem/úplným CI, byte-ověřeným
  artefaktem, novým schématem a hashem dvou vlastních adres. Přesné Auth lookupy
  čtou pouze přítomnost těchto dvou adres, bez hesel/tokenů či exportu účtů.
- Trvalá jednorázová rezervace je v soukromém
  `build/registration-protection-control/audit-retry-2026-12-16.json`
  u hlavní pracovní kopie, odvozené z `git --git-common-dir`. Je společná pro
  propojené worktrees téhož repozitáře. Zámek/fsync/atomické uložení předcházejí
  zápisu dítěte i prvnímu síťovému zápisu. Rezervace se nikdy neuvolňuje.
  Pád či ztracené potvrzení nemůže automaticky umožnit další okno. Samostatný
  klon nebo ruční zásah vlastníka nejsou globálně zablokované cloudovou službou;
  žádný takový paralelní operátor se nespouští ani se nekopírují rezervace.
- Počáteční plán smí stárnout nejvýše1 hodinu. Před startem znovu ověřit
  nepoužití adres, zachování důkazů a jednorázově spotřebovat rezervaci.
  Pokračování dovoluje jen audit/restore. Starý STOP ani staré časy se nemění.
- Nejvýše30 minut/20 uživatelských kroků, STOP100, nejvýše1 čtení metrik za60s;
  stejný minutový monitor. Ztracená odpověď/restart dovoluje pouze ověření
  a návrat OFF. Porušení metadat či vstupů během běhu vede k OFF; při výpadku
  hosta/CI/metadata služeb může být dál nutný schválený ruční fallback.

## Místní ověření

61 testů operátoru a všech86 registračních testů prošlo. Pokrytá skutečná
hranice schémat, chráněný drift, cizí vlastník/zdroj/artefakt, expirace,
souběh více názvů, selhání zápisu dítěte, ztracené potvrzení a restart,
odmítnutí druhé spotřeby, chybné/adresně nesouvisející vstupy a přenos STOP.
Celá místní sada nástrojů1080/1080 prošla za195,5s, syntaktické kontroly,
revize diffu, odkazy a generované metriky také prošly. Váhy a příznaky
dokončení beze změny. Úplné CI přesného zdroje se doloží před živým použitím.
Klientský ani serverový aplikační kód se nemění; nový Hosting zatím nevydaný.

Čtení16.12. potvrdilo obě zapsané adresy nepoužité a režimy OFF. Ve20:40 SEČ
byla navíc ověřená přesná shoda všech tří původních Auth otisků s důkazem
po ručním návratu14.12. Následná čtecí diagnostika prošla úplnou kontrolou
historických důkazů a ověřila shodné společné umístění rezervace ze dvou
skutečných worktrees. Žádné cloudové zápisy ani nové Auth účty při přípravě.

## Postup po přesném úplném CI

1. Z čistého nasazovaného zdroje sestavit stejný DEV compatible profil
   (`--archive --business-identity=active --registration-protection=compatible`),
   uchovat manifest se SHA/čistotou a ověřit živé veřejné hashe. Při shodě
   stávajícího webu není nutný další Hosting rollout. Změny klienta/configu
   mimo schválený rozsah nepřidávat.
2. Připravit nový soukromý manifest nejvýše2 účtů s aktuálními vlastními
   adresami. Původní manifest zachovat. Znovu přečíst původní časové okno
   metrik do samostatného souboru; absence dat není potvrzená nulová spotřeba.
3. Teprve při dostupném klientu/fallbacku vytvořit jediný plán přes
   `retry-plan --session=audit-retry.json --prior=identity-continuation.json
   --restored=failed-audit-state-after.json --fixtures=pilot-manifest.json
   --metrics=stopped-audit-metrics-2026-12-16.json --addresses-controlled`
   a přesné parametry `--source`, `--ci`, `--manifest`, `--directory`.
   Příkaz zapíše pouze místní rezervaci/plán, režimy ponechá OFF.
4. `audit --session=audit-retry.json --client-ready --apply` jednou zapne
   AUDIT/UNENFORCED. Po potvrzeném startu provést původní klientské toky:
   běžný a Business účet, vlastní ověření e-mailu, přihlášení/odhlášení,
   reset pouze dočasného účtu a vlastní smazání. Souhlasy přijímá sám uživatel;
   žádný nový obsah/pobočky ani schválení Business žádosti. Google pouze na
   doloženém již propojeném účtu, jinak jeho pokrytí zůstane otevřené.
5. Zaznamenávat nejvýše20 explicitních kroků přes `record-step`. Monitor
   nevyžaduje další klikaní. Po dokončení či STOP `restore --session=audit-retry.json
   --apply`; po pádu zámku jen doložené `--recover` pro restore, ne audit.
6. Ověřit oba režimy OFF, přesné nové UID/jejich vlastní smazání, zachování
   původních účtů a skutečné tokeny/verdikty/skóre/App Check s ohledem na zpoždění.
   Úspěšné UI samo neuzavírá ochranu. Výsledek, meze a další krok zapsat
   odděleně od místního kódu a CI.

## Aktuální výsledek

Samostatná příprava je dokončená. Zdroj
**d6086404846efe87b4932ddca772ce31b2964a7b** je pushnutý a má
[úspěšné úplné CI49889529229](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49889529229),
včetně všech předepsaných sad/emulátorů a webového buildu. Tools84s v původním
120s limitu; žádné změny workflow. Kandidát z čistého d608640 má69 souborů,
stejnou konfiguraci a všech68 veřejných hashů jako dosavadní artefakt i živý
DEV web. **Hosting proto zůstává84c28ff7331df646, nový rollout nebyl potřeba.**

Závěrečná čtecí předletová kontrola ověřila přesný zdroj/úplné CI/artefakt,
vlastníka, historické důkazy, spravovaný Auth WEB klíč, dvě nepoužité adresy
a oba režimy OFF. Do samostatného souboru znovu přečtené původní metriky
zůstávají no-data; nejde o potvrzenou nulu. Vznikl jen nový soukromý manifest
dvou slotů a čtecí helper bez hesel/tokenů. Původní manifest/STOP se neměnily.
Původní vlastní účet je stále přítomný, propojení Google provideru nebylo
potvrzené; Google přihlášení se proto v tomto pilotu nepoužije.

**Živý pilot ještě nezačal.** Nová rezervace ani plán nebyly vytvořené, žádný
monitor neběží a žádný nový Auth účet, obsah, role nebo cloudový zápis nevznikl.
Vlastník potvrdil dostupnost dnes po přípravě; ještě čekáme na potvrzení
skutečné anonymní přihlašovací obrazovky. Teprve potom se vybere čistý d608640
s jeho odpovídajícím artefaktem/úplným CI a založí se jediný čerstvý plán.
Dokumentační HEAD není náhradou tohoto zdroje pro živé použití.

Další souhlas pro stejný schválený pilot není potřeba. Zůstává pouze jeho
společná klientská část, vlastní odstranění přesných nových UID a OFF readback.
Celá registrace/ENFORCE a stupnice se přípravou neuzavírají.
