# Dokumentace ShoutOut

## Navázání práce

1. [PROJECT_STATUS](PROJECT_STATUS.md) – jeden aktuální stav, poslední ověřené nasazení a další krok.
2. [TODO](TODO.md) – priority, souhrn 24 milníků a metriky.
   [Výpočet a evidence podúseků](PROGRESS.md) – pevné váhy a automatický přepočet.
3. [BACKLOG](BACKLOG.md) – požadavky a odvozené stavy hlavních položek.
4. [MVP_SERVER_PLAN](MVP_SERVER_PLAN.md) – serverové podmínky dokončení;
   [LAUNCH_READINESS](LAUNCH_READINESS.md) – samostatná povinná brána veřejného vydání.

Kód a konfigurace dokazují chování. Testy a konkrétní provozní důkazy určují,
co bylo ověřené; samotná existence plánu není implementace ani nasazení.
Při rozporu opravovat souhrn podle podkladů, nikoli opačně. Historické piloty
platí pro uvedenou etapu, současné revize jsou pouze v PROJECT_STATUS.

[Přednačtení a sledování registrací 21. 12.](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md)
shrnuje výsledky auditu, místní změny a zbývající podmínky MVP-15.

[Aktivní ochrana registrací v DEV od 20. 12.](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-c90-result)
dokládá předání po pilotu a odděluje vlastní limity od nativních kontrol Auth.

[Audit rezervací přezdívek18.12.](operations/NICKNAME_RESERVATION_AUTHORITY_2026-12-18.md)
odděluje místní opravu uvolnění jména od otevřené serverové Unicode autority.
[Schválený serverový balík a kontrola po výpadku](operations/NICKNAME_SERVER_LOCAL_2026-12-18.md)
popisují rozpracovaný místní stav bez nasazení.
[Místní namespace audit a řízený přechod19.12.](operations/NICKNAME_NAMESPACE_LOCAL_2026-12-19.md)
popisují přesné převzetí, pokrytí tří kolekcí a kompatibilní návrat bez živé migrace.
[Společná příprava přezdívek a registrací](operations/NICKNAME_GUARD_INTEGRATION.md)
uvádí konfiguraci webu, čtecí inventuru a seskupení ručních kontrol.

## Údržba a uspořádání

- [Pravidla údržby a kontrola](DOCUMENTATION_MAINTENANCE.md) – role dokumentů, workflow a kontrolní příkaz.
- [Schválená mapa složek](DOCUMENTATION_LAYOUT_PROPOSAL.md) – provedené přesuny a dohledatelné původní cesty.
- [Archivní index](archive/README.md) – neměnné úplné snímky a kontrolní součty.
- [Původní zadání feedu](requests/FEED_READ_REFRESH_2026-10-31.md) – požadavek vlastníka, nikoli stav implementace.

## Účtový životní cyklus

[Tematické plány](plans/README.md) · [Rozcestník účtové oblasti](plans/accounts/README.md).

Serverové fáze, klientský přechod, Rules cutover i závěrečný účtový test jsou hotové v DEV. Prostorový index má vlastní integrační a retenční brány. Podrobné datované piloty zůstávají důkazy svých etap.

- [Odebrání oprávnění a materializace exspirace](plans/accounts/ACCOUNT_AUTHORITY_AND_EXPIRATION.md)
- [Archiv zpráv a komentářů smazaného účtu](plans/accounts/ACCOUNT_CONTENT_ARCHIVE_PLAN.md)
- [Mazání účtu – průběh a návrh DEV pilotu](plans/accounts/ACCOUNT_DELETION_DEV_PROPOSAL.md)
- [Dokončení mazání účtu – rozhodnutí, ochrany a pořadí](plans/accounts/ACCOUNT_DELETION_REMAINING_PLAN.md)
- [Veřejná identita a loga smazaného účtu](plans/accounts/ACCOUNT_PUBLIC_IDENTITY_PLAN.md)
- [Odebrání reakcí mazaného účtu](plans/accounts/ACCOUNT_REACTION_REMOVAL_PLAN.md)
- [Konečný 60denní úklid účtu](plans/accounts/ACCOUNT_RETENTION_PURGE_PLAN.md)

## Feed, přečtení a obnova

[Zrušená zátěžová kampaň a závěrečná optimalizace MVP](operations/MVP_FINAL_OPTIMIZATION.md).

[Historický protokol k6](operations/CAPACITY_K6_PROTOCOL_2026-12-04.md) a
[příprava cloudového kapacitního testu](operations/CLOUD_CAPACITY_TEST_PREPARATION.md)
zůstávají podklady zrušené kampaně; jejich staré návrhy a souhlasy nejsou plánem pokračování.

[Rozcestník feedu](plans/feed/README.md).

[Místní optimalizace čtení, přenosů a audit generací](operations/FEED_READ_OPTIMIZATION_2026-11-30.md)
navazuje na kapacitní měření. [Navazující DEV zapojení](operations/FEED_READ_DEV_ROLLOUT_2026-11-30.md)
už je nasazené; společný klientský pilot zůstává odložený na přání vlastníka.

Celé A0–A3/B1–B4 mají od 23. listopadu [uzavřenou finální DEV akceptaci a úklid](plans/feed/B4_DEV_ROLLOUT.md#feed-final-acceptance-complete): prostorové API/index, relace/stránkování, místní i cloudové přečtení, unread-first, delta/cache, číslovka novinek a pohyb s živým pořadím/stabilní kartou. B2 má vlastní [důkazy synchronizace/recovery](plans/feed/B2_DEV_ROLLOUT.md#b2-acceptance-complete), B3 [živou akceptaci](plans/feed/B3_DEV_ROLLOUT.md#b3-acceptance-complete). Produkční kapacita a vydání mají samostatnou startovní bránu; přesné revize a další serverovou práci určuje PROJECT_STATUS.

- [A1 – lokální kontrakt feedu a výsledky prototypu](plans/feed/FEED_A1_RESULTS.md)
- [B4 – uzavřená metadata/cache DEV akceptace a úklid](plans/feed/B4_DEV_ROLLOUT.md#delta-acceptance-complete)
- [B4b – lokální číslovka novinek a měření](plans/feed/FEED_DELTA_REFRESH_PLAN.md#b4b-local-results)
- [B4 – novinky, pohyb a uzavřená finální DEV regrese](plans/feed/B4_DEV_ROLLOUT.md#feed-final-acceptance-complete)
- [B4b – schválený provozní rozsah](plans/feed/FEED_DELTA_REFRESH_PLAN.md#b4b-runtime-proposal) a [lokální implementace/měření](plans/feed/FEED_DELTA_REFRESH_PLAN.md#b4b-runtime-results)
- [B4b – konkrétní DEV aktivace a společný závěrečný pilot](plans/feed/B4_DEV_ROLLOUT.md#news-dev-pilot-proposal)
- [B4b – ověřené DEV nasazení a otevřená společná akceptace](plans/feed/B4_DEV_ROLLOUT.md#news-dev-rollout-results)
- [Sdílený prostorový index – lokální návrh a ověření](plans/feed/FEED_BLOCK_INDEX_PLAN.md)
- [Provozní návrh indexu – náklady, plánování a migrace](plans/feed/FEED_RUNTIME_PROPOSAL.md)
- [Trvalá instalace indexu a zapojení API/klienta](plans/feed/FEED_INSTALLATION_AND_ROLLOUT.md)
- [Feed – implementační etapy a návrhy ke schválení](plans/feed/FEED_IMPLEMENTATION_STAGES.md)
- [Úsporná obnova – verze, přenos rozdílů, cache a novinky v B2–B4](plans/feed/FEED_DELTA_REFRESH_PLAN.md)
- [Retence prostorového indexu – lokální ověření R4](plans/feed/FEED_INDEX_RETENTION.md)
- [Migrační připravenost feedu a zbývající brány](plans/feed/FEED_MIGRATION_READINESS.md)
- [Přenositelný kurzor a omezený výběr stránky – lokální stav](plans/feed/FEED_PORTABLE_CURSOR.md)
- [Progresivní feed – schválený směr a doložená implementace](plans/feed/FEED_PROGRESSIVE_PLAN.md)
- [Přečtení, hodnocení a platnost klientské relace](plans/feed/FEED_READING_POLICY.md)
- [B2 – příprava DEV zapojení, indexů a návratové verze](plans/feed/B2_DEV_ROLLOUT.md)
- [Feed: přečtení, stabilní stránky a ruční obnovení](plans/feed/FEED_READ_REFRESH_PLAN.md)
- [Zápisové cesty před připojením prostorového indexu](plans/feed/FEED_WRITER_INTEGRATION.md)

## Business promo a ruční prémium

[Schválený DEV přechod Business identity](plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md).

[Publikační limity a odstup po pobočkách](plans/BUSINESS_BRANCH_PUBLICATION_LIMITS.md).

- [Pevných48 hodin, ruční nárok a společné promo – DEV pilot i úklid dokončené](plans/BUSINESS_PREMIUM_48H.md#dev-pilot-complete).

- [Dvě aktivní propagace na firmu: pravidlo, implementace, ověření a hranice aktivace](plans/BUSINESS_PROMO_LIMIT.md).

## Navazující produktové a distribuční plány

[Rozcestník navazujících plánů](plans/roadmap/README.md).

- [ShoutOut – Business monetizace](plans/roadmap/BUSINESS_MONETIZATION.md)
- [Plán evropské ochranné známky ShoutOut](plans/roadmap/EU_TRADEMARK_PLAN.md)
- [Vyhodnocení API událostí v okolí](plans/roadmap/EXTERNAL_EVENTS_EVALUATION.md)
- [Karma, achievementy a kosmetické odměny](plans/roadmap/GAMIFICATION_MODEL.md)
- [ShoutOut – plán mobilního testování a distribuce](plans/roadmap/MOBILE_DISTRIBUTION_PLAN.md)

## Současné chování a model systému

[Referenční rozcestník](reference/README.md).

- [Architektura ShoutOut](reference/ARCHITECTURE.md)
- [Ověření Business účtů](reference/BUSINESS_VERIFICATION.md)
- [Datový model Firestore](reference/DATA_MODEL.md)
- [ShoutOut – interní role, oprávnění a moderace](reference/INTERNAL_MODERATION.md)
- [Produktové a uživatelské toky](reference/PRODUCT_FLOWS.md)
- [Specifikace obrazovek a navigace](reference/UI_SPECIFICATION.md)

## Provoz, testování a vydávání

- [Jazyky a volba před přihlášením – it/fr/eo, testy a DEV postup](operations/LANGUAGE_EXPANSION_2026-11-30.md)
- [Audit a oprava překladů/rozložení všech deseti jazyků](operations/LOCALIZATION_LAYOUT_AUDIT_2026-11-30.md)

[Provozní rozcestník](operations/README.md).

- [Nákladové pojistky Firebase a Google Cloud](operations/COST_SAFETY.md)
- [Registrace – čtecí inventura DEV a návrh ochrany14.12.2026](operations/REGISTRATION_SECURITY_2026-12-14.md)
- [Registrace – místní globální/IP pojistka a webové SDK testy16.12.](operations/REGISTRATION_GUARDS_LOCAL_2026-12-16.md)
- [Registrace – e-mailové akce a bezpečné hlášky17.12.](operations/REGISTRATION_AUTH_COMPATIBILITY_2026-12-17.md)
- [Registrace – návrh řízené DEV aktivace](operations/REGISTRATION_GUARD_DEV_ACTIVATION_PLAN.md)
- [Registrace – místní instalační a přechodové jádro17.12.](operations/REGISTRATION_GUARD_TRANSITION_LOCAL_2026-12-17.md)
- [Registrace – čtecí transport, release brána a podepsané SDK ověření17.12.](operations/REGISTRATION_GUARD_READINESS_2026-12-17.md)
- [Registrace – místní operátor výhradního okna a vypnutá údržba17.12.](operations/REGISTRATION_GUARD_WINDOW_LOCAL_2026-12-17.md)
- [Registrace – cloudové adaptéry, samostatný vstup a zdrojové ověření17.12.](operations/REGISTRATION_GUARD_CLOUD_2026-12-17.md)
- [Po MVP: Google a Apple – registrace, přihlášení a návaznost ochrany](plans/SOCIAL_SIGN_IN.md)
- [Firebase Storage – Business loga a obrázky k hlášením chyb](operations/FIREBASE_STORAGE_SETUP.md)
- [Prezentační web ShoutOut](operations/PRESENTATION_SITE.md)
- [Audit načítání a nákladů](operations/READ_COST_AUDIT.md)
- [Výběr změn a publikování ShoutOut](operations/RELEASING.md)
- [Vývojové prostředí, služby a nasazení](operations/SETUP_AND_OPERATIONS.md)
- [Testovací strategie a regresní matice](operations/TESTING.md)
- [Aktuální webová regrese MVP-19/20](operations/WEB_REGRESSION_2026-12-13.md) – přijaté důkazy, oprava popisků a jeden závěrečný ruční blok.
- [Vývojový a produkční web](operations/WEB_ENVIRONMENTS.md)
- [Místní produkční profil, závislosti a návrat](operations/PRODUCTION_RUNTIME_PROFILE.md)
- [Produkční inventura a návrh instalační přípravy –14.12.2026](operations/PRODUCTION_READINESS_2026-12-14.md)

## Nahrazené návrhy

- [A2 – návrh dalšího ověřovacího úseku](archive/FEED_A2_PROPOSAL.md)

## Další rozcestníky a neveřejné podklady

- [Nástroje](../tools/README.md) – Admin SDK utility a testy.
- [Design](../design/README.md) – logo, barvy, avatary a assety.
- [Promo](../promo/README.md) – marketingové podklady a historické screenshoty.
- [iOS launch assety](../ios/Runner/Assets.xcassets/LaunchImage.imageset/README.md).

Ignorované docs/local/ obsahuje neveřejné pracovní podklady, účty a přesné
lokální migrační plány. Nikdy z něj automaticky nepřenášet údaje do veřejné
dokumentace nebo produkce; externí neversionované soubory kontrola neprochází.

## Uložené místní podklady

- [Sjednocení pracovních kopií a hranice historických podkladů](PROJECT_STATUS.md#local-git-reconciliation).
- [Neměnný původní stav74 dokumentů a poznámek](archive/LOCAL_DOCUMENTS_2026-12-05.txt).
