# Registrace – zastavený DEV audit a oprava porovnávání

[Původní schválený přechod](REGISTRATION_PROTECTION_DEV_ROLLOUT.md) ·
[Stav](../PROJECT_STATUS.md) · [Priority](../TODO.md)

## Skutečný živý výsledek

Pouze `shoutout-dev-46c81 /696035472864`. Čistý zdroj
`992900ccd1ea47b631cb44b4e8b27ec5025e94f0` měl
[úspěšné úplné CI49367987580](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49367987580),
odpovídající artefakt a před pokusem znovu ověřených68 veřejných hashů
Hostingu84c28ff7331df646. Obě vlastní adresy se přesným čtením ověřily jako
nepoužité, bez čtení hesel nebo exportu účtů.

Audit začal **14.12.2026 v22:15:38 SEČ** (21:15:38.201Z). Oba zápisy
AUDIT/UNENFORCED prošly, ale závěrečná kontrola skončila `protected-state-drift`.
Stejná kontrola zastavila také automatický návrat. Schválený ruční fallback
se zachovanou kontrolou přesného zdroje, CI, vlastníka a projektu změnil pouze
oba režimy na OFF; readback potvrdil **22:17:32 SEČ** (21:17:32.408Z).
Ostatní konfigurace se nekopírovala z původního snapshotu.

**Žádný nový účet, obsah nebo právní souhlas nevznikl; userSteps0.** Následné
přesné čtení obou adres potvrdilo nepřítomnost. Monitor skončil, neběží.
Journal `identity-continuation.json` je STOP, pending null, completed
upgrade/identity/restore; původní začátek a plánovaný konec zůstávají.
Původní `transition.json`, plány, chybový výsledek i důkaz návratu jsou zachované.
Pokus není klientskou akceptací ani potvrzením funkční ochrany registrace.

## Potvrzená příčina

Kontrolní nástroj zahrnoval `passwordPolicyConfig.lastUpdateTime` do hashe
chráněných pravidel. Google jej změnil i při PATCH samotného pozorovacího
režimu. Pole je výstupní metadata podle
[PasswordPolicyConfig](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v2/projects.tenants).
Pozorovaná heslová pravidla se shodují s původní inventurou, včetně minima10
znaků, maxima4096 a ENFORCE; původní neprůhledný hash ale nelze zpětně
normalizovat bez původní úplné vstupní hodnoty.

Navíc se začala výslovně vracet telefonní hodnota
`RECAPTCHA_PROVIDER_ENFORCEMENT_STATE_UNSPECIFIED` místo vynechaného pole.
Obě znamenají nenastaveno; explicitní OFF/AUDIT/ENFORCE jsou odlišné stavy.
Telefonní provider zůstává vypnutý. Ostatní pozorované poskytovatelské,
kvótové, App Check a IAM otisky se shodují s plánem. Google vytvořil tři vlastní
spravované Auth klíče WEB/IOS/ANDROID; při OFF se nemažou. Jejich přítomnost
není důkazem klientského verdiktu.

## Místní oprava

Ve větvi `fix/registration-audit-metadata`, bez dalších živých zápisů:

- Nové sanitizované Auth schéma2 vypouští z bezpečnostního hashe pouze výstupní
  `lastUpdateTime`; všechna heslová pravidla včetně neznámých budoucích polí
  zachovává. Jednotlivé části mají diagnostické hashe bez tajných hodnot.
- Nenastavená telefonní ochrana má jednotný UNSET význam; explicitní OFF se
  za nenastaveno nevydává. Staré neprůhledné hashe se nepřepisují ani nevykládají
  jako nové schéma. Běžná aktivace přes různé schéma je odmítnutá.
- OFF odděluje bezpečné ukončení pozorování od úspěchu pilotu. Vyžaduje přesný
  cíl, vlastní zahájené okno při aktivních režimech a povolené pozorovací stavy;
  odmítá cizí projekt, ENFORCE/ENFORCED i neznámé režimy. Mění jen oba režimy,
  chráněnou změnu zachová a zaznamená ji jako nesoulad, pilot neuzavírá.
- Ztracená odpověď se ověří čtením; doplní se pouze zbývající OFF, bez nového
  okna. Zdrojové/CI/vlastnické/artefaktové pojistky zůstávají stejné. Výpadek
  hosta či metadat může stále vyžadovat ruční fallback.

52 cílených testů operátoru a všech77 registračních testů prošlo, včetně materializace nativních metadat,
skutečné změny heslové politiky, odmítnutí cizího/enforced stavu, starého
schématu, ztracené OFF odpovědi a opakování bez druhého zápisu. Celá místní
sada nástrojů **1071/1071** prošla za193,8s, syntaxe obou změněných modulů,
revize diffu, odkazy a generované metriky také prošly. Váhy a příznaky se nemění
(MVP66,61 %). Přesné úplné CI se musí doložit samostatně před živým použitím;
místní výsledek jej nenahrazuje. [Konečný výsledek CI](#ci-result) je doložený níže.
Klient, Functions, Rules, role, kvóty, retence a prostředky
se touto místní opravou nemění. Žádné nové testovací účty ani okno.

<a id="ci-result"></a>

## Konečný výsledek opravy a čtecí kontroly

Zdroj **5e5f3c5b323bb0c639a9a94a990280143975425f** je commitnutý a pushnutý,
[úplné CI49399122702](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49399122702)
má konečný stav **success**. Ověřené přesné SHA a všechny předepsané kroky,
včetně aplikačních/prohlížečových sad, serveru/Rules/transakcí, archivu,
retenčního úklidu, Storage a webového buildu. Nástroje98s v původním120s limitu;
workflow ani limity se neměnily. Nejde pouze o dokumentační CI.

Čtecí kontrola **14.12.22:38:22 SEČ** novým schématem2 opět potvrdila oba
režimy OFF a stejné ostatní sledované projektové, providerové, App Check,
kvótové a IAM otisky proti důkazu po návratu. Žádný nový cloudový zápis,
nasazení, upgrade, generování agenta či auditní okno. Hosting zůstává
84c28ff7331df646; oprava operátoru se nevydává za nový živý audit.

Jednorázové čtení metrik ve22:39:05 SEČ za skutečné ukončené okno
21:15:38.201Z–21:17:32.408Z vrátilo tokeny, verdikty, skóre i Authentication
App Check jako **no-data**. Není to potvrzená nulová spotřeba ani přijetí pilotu.
Soukromé adresy, raw konfigurace s tajnými hodnotami a hesla nejsou v Gitu.
Registrace jako celek/ENFORCE zůstávají otevřené, metriky66,61 %/72,21 % stejné.

<a id="bounded-audit-retry-proposal"></a>

## Návrh dalšího úseku – schválený16.12.

Připravit a otestovat jediné nové auditní pokračování výslovně navázané na
zastavený pokus, jeho původní časy a ověřený návrat OFF. Starý STOP, doklady
a počítadla zachovat; staré okno neobnovovat. Nový sémantický baseline musí
být čerstvě ověřený, staré hashové schéma se nesmí beze svědectví převést.
Žádný opakovaný upgrade, generování agenta či IAM zápis.

Zahrnout testy původu, jediného pokračování, souběhu/restartu/ztracené odpovědi,
STOP a návratu, dokumentaci, commit/push a úplné CI přesného zdroje. Teprve
potom při dostupném skutečném klientu pouze v původním DEV jedno nové okno
nejvýše30 minut/20 kroků/STOP100/nejvýše1 metrické čtení za minutu, návrat OFF.
Nejvýše původní dva nové účty celkem, stejné vlastní adresy, skutečné založení
klientem a vlastní smazání; žádné automatické právní souhlasy. Předem znovu
ověřit nepřítomnost adres. Bez Functions/Rules/indexů/jobů/produkce, změny
rolí, kvót, retenčních lhůt či prostředků. Rámec5 000 Kč/měsíc se nezvyšuje
a nadále není tvrdým stropem; upgrade/MAU model přetrvává i po OFF.

Nové pokračování a nové okno po STOP vyžadují konkrétní souhlas podle
[AGENTS.md](../../AGENTS.md), oddíl Práce se změnami: „při podstatném rozšíření
si vyžádej nový souhlas“. Dosavadní souhlas nepovoluje automatické nové okno.
Vlastník16.12. tento přesný balík výslovně schválil. [Příprava a výsledek](REGISTRATION_AUDIT_RETRY_2026-12-16.md)
se evidují samostatně; tento původní neúspěšný pokus zůstává uzavřený.
