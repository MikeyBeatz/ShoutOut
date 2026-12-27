# Dokumentace ShoutOut

## Navázání práce

Aktuální dokumentace je v `docs/` v hlavní složce projektu.
[Kořenové README](../README.md) popisuje první spuštění aplikace.
[Pokyny pro agenty](../AGENTS.md) určují postup práce v projektu.

1. [Stav projektu](PROJECT_STATUS.md) uvádí poslední ověřené nasazení,
   místně připravené změny a jeden další krok.
2. [TODO](TODO.md) určuje priority a pořadí milníků.
   [Metodika](PROGRESS.md) vysvětluje obě stupnice a [evidenci podúseků](progress.json).
3. [Backlog](BACKLOG.md) obsahuje požadavky a jejich akceptační podmínky.
4. [Serverový plán](MVP_SERVER_PLAN.md) stanovuje kritéria dokončení.
   [Startovní brána](LAUNCH_READINESS.md) určuje podmínky veřejného vydání.

Chování ověřuj v kódu a konfiguraci. Výsledky testů a nasazení vztahuj ke
konkrétní verzi. Datované protokoly popisují stav v době kontroly.

## Údržba a uspořádání

- [Pravidla dokumentace](DOCUMENTATION_MAINTENANCE.md) a [mapa složek](DOCUMENTATION_LAYOUT_PROPOSAL.md).
- [Archiv](archive/README.md) obsahuje neměnné snímky včetně [přehledů před zkrácením](archive/README.md#overview-2026-12-22).
- [Tematické plány](plans/README.md) propojují rozhodnutí, implementaci a výsledky.

## Soukromí a pravidla pro vývoj

- [Kontrolní seznam pro změny funkcí](plans/MVP_21_LEGAL_REVIEW.md#development-checklist)
  v právním auditu MVP-21 a [podklady pro právníka před spuštěním](plans/MVP_21_LEGAL_REVIEW.md#counsel-review).
- Po MVP doplnit [ochranu lidí na fotografiích](plans/roadmap/SHOUT_PHOTOS_R2.md#photo-privacy)
  a [podmínky spolupráce s obcemi a úřady v Evropě](plans/roadmap/PUBLIC_INSTITUTIONS_EU.md).

## Účtový životní cyklus

- [Registrace v DEV](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-c90-result)
  a [příprava auditu a upozornění](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md).
- [Správa přezdívek v DEV](operations/NICKNAME_GUARD_INTEGRATION.md#dev-activation)
  a [ověření změny a smazání](operations/NICKNAME_GUARD_INTEGRATION.md#dev-pilot).
- [Účty, anonymizace a výmaz](plans/accounts/README.md) a
  [ověření společného archivu a dohledání v DEV](plans/accounts/ARCHIVE_LEGACY_DEV_ASSESSMENT.md#archive-dev-pilot-results).

## Feed, přečtení a obnova

- [Původní zadání](requests/FEED_READ_REFRESH_2026-10-31.md) a [plány feedu](plans/feed/README.md).
- [Dokončený průchod A0–A3 a B1–B4](plans/feed/B4_DEV_ROLLOUT.md#feed-final-acceptance-complete),
  [start viditelné stránky](operations/FEED_STARTUP_VISIBILITY_2026-11-30.md#client-accepted)
  a [vzdálenost v nastavení](operations/FEED_DISTANCE_SETTINGS_2026-12-06.md#phone-accepted).
- [Webová regrese a kontrola výpadku připojení](operations/WEB_REGRESSION_2026-12-13.md#network-dec27).
- [Závěrečná optimalizace](operations/MVP_FINAL_OPTIMIZATION.md) a [historie zrušené zátěžové kampaně](operations/README.md#výkon-a-náklady).

## Business promo a ruční prémium

- [Ověření identity firmy](plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#client-pilot-complete) a [správa poboček](reference/BUSINESS_VERIFICATION.md).
- [Prémium po pobočkách](plans/BUSINESS_BRANCH_PREMIUM.md#branch-pilot-complete),
  [publikační limity poboček](plans/BUSINESS_BRANCH_PUBLICATION_LIMITS.md#functional-pilot-complete)
  a [společný limit propagací](plans/BUSINESS_PROMO_LIMIT.md#dev-pilot-complete).

## Navazující produktové a distribuční plány

[Plány po MVP](plans/roadmap/README.md) zahrnují mobilní vydání, placené
předplatné, soukromé odpovědi a fotografie. Rozšíření přihlášení popisuje
[plán pro Google a Apple](plans/SOCIAL_SIGN_IN.md).

## Současné chování a model systému

[Referenční rozcestník](reference/README.md).

- [Architektura ShoutOut](reference/ARCHITECTURE.md)
- [Ověření Business účtů](reference/BUSINESS_VERIFICATION.md)
- [Datový model Firestore](reference/DATA_MODEL.md)
- [ShoutOut – interní role, oprávnění a moderace](reference/INTERNAL_MODERATION.md)
- [Produktové a uživatelské toky](reference/PRODUCT_FLOWS.md)
- [Specifikace obrazovek a navigace](reference/UI_SPECIFICATION.md)

## Provoz, testování a vydávání

- [Provozní rozcestník](operations/README.md) a [nastavení služeb](operations/SETUP_AND_OPERATIONS.md).
- [Testovací strategie](operations/TESTING.md), [cílené kontroly](operations/TESTING.md#targeted-checks) a [regresní matice](operations/WEB_REGRESSION_2026-12-13.md).
- [Pravidla vydávání](operations/RELEASING.md) a [vývojový a produkční web](operations/WEB_ENVIRONMENTS.md).

## Nahrazené návrhy

- [A2 – návrh dalšího ověřovacího úseku](archive/FEED_A2_PROPOSAL.md)

## Další rozcestníky a neveřejné podklady

- [Nástroje](../tools/README.md) – Admin SDK utility a testy.
- [Design](../design/README.md) – logo, barvy, avatary a assety.
- [Promo](../promo/README.md) – marketingové podklady a historické screenshoty.
- [iOS launch assety](../ios/Runner/Assets.xcassets/LaunchImage.imageset/README.md).

Ignorovaná složka `docs/local/` obsahuje neveřejné podklady a lokální migrační
plány. Její obsah do sdílené dokumentace ani produkce nepřenášej. Kontrola
odkazů tuto složku vynechává.

## Uložené místní podklady

- [Sjednocení pracovních kopií a hranice historických podkladů](PROJECT_STATUS.md#local-git-reconciliation).
- [Neměnný původní stav 74 dokumentů a poznámek](archive/LOCAL_DOCUMENTS_2026-12-05.txt).
