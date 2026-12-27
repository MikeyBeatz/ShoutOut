# Provoz a vydávání

[Hlavní rozcestník](../README.md) · [Aktuální stav](../PROJECT_STATUS.md)

Před změnou ověř aktuální prostředí a [pravidla vydávání](RELEASING.md).
Datované protokoly dokládají výsledek konkrétní etapy.

## Prostředí a kontrola změn

- [Vývojové prostředí a služby](SETUP_AND_OPERATIONS.md), [DEV a produkční web](WEB_ENVIRONMENTS.md) a [prezentační web](PRESENTATION_SITE.md).
- [Cílené kontroly](TESTING.md#targeted-checks), [webová regrese a síť](WEB_REGRESSION_2026-12-13.md#network-dec27) a [diagnostika konzole](CONSOLE_WARNINGS.md).
- [Nákladové pojistky](COST_SAFETY.md) a [Firebase Storage pro loga a hlášení chyb](FIREBASE_STORAGE_SETUP.md).
- [Produkční inventura](PRODUCTION_READINESS_2026-12-14.md) a [místní příprava produkčního profilu](PRODUCTION_RUNTIME_PROFILE.md).

## Registrace a přezdívky

- [Vlastní ochrana registrací v DEV](REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-c90-result) a [ověření přezdívek v DEV](NICKNAME_GUARD_INTEGRATION.md#dev-pilot).
- [Sledování registrací a upozornění](REGISTRATION_OBSERVABILITY_2026-12-21.md). [Audit nativní ochrany](REGISTRATION_OBSERVABILITY_2026-12-21.md#native-pilot-proposal) má samostatný návrh.
- [Inventura ochrany](REGISTRATION_SECURITY_2026-12-14.md), [plán přechodu](REGISTRATION_PROTECTION_DEV_ROLLOUT.md) a [výsledek přípravy](REGISTRATION_PROTECTION_DEV_RESULT_2026-12-14.md).
- [Porovnání metadat](REGISTRATION_AUDIT_METADATA_2026-12-14.md), [pokračování auditu](REGISTRATION_AUDIT_RETRY_2026-12-16.md) a [kompatibilita e-mailových akcí](REGISTRATION_AUTH_COMPATIBILITY_2026-12-17.md).
- [Serverová pojistka](REGISTRATION_GUARDS_LOCAL_2026-12-16.md), [cloudové adaptéry](REGISTRATION_GUARD_CLOUD_2026-12-17.md) a [kontroly před vydáním](REGISTRATION_GUARD_READINESS_2026-12-17.md).
- [Řízený přechod](REGISTRATION_GUARD_TRANSITION_LOCAL_2026-12-17.md), [časové okno](REGISTRATION_GUARD_WINDOW_LOCAL_2026-12-17.md) a [aktivační plán](REGISTRATION_GUARD_DEV_ACTIVATION_PLAN.md).
- [Serverové přezdívky](NICKNAME_SERVER_LOCAL_2026-12-18.md), [rezervace jmen](NICKNAME_RESERVATION_AUTHORITY_2026-12-18.md) a [kontrola jedinečnosti](NICKNAME_NAMESPACE_LOCAL_2026-12-19.md).

## Feed, rozhraní a bezpečnost

- [Optimalizace čtení](FEED_READ_OPTIMIZATION_2026-11-30.md), [ověření v DEV](FEED_READ_DEV_ROLLOUT_2026-11-30.md) a [odložená přečtení](FEED_DEFERRED_READ_2026-11-30.md).
- [Start feedu a fokus](FEED_STARTUP_VISIBILITY_2026-11-30.md#client-accepted) a [vzdálenost v nastavení](FEED_DISTANCE_SETTINGS_2026-12-06.md#phone-accepted).
- [Volba jazyka](LANGUAGE_EXPANSION_2026-11-30.md), [překlady a rozložení](LOCALIZATION_LAYOUT_AUDIT_2026-11-30.md), [Business a přístupnost](BUSINESS_ACCESSIBILITY_REVIEW_2026-12-06.md) a [soukromé odpovědi](PRIVATE_REPLY_UI_2026-11-30.md).
- [Revize MVP](MVP_COMPLETED_WORK_REVIEW_2026-11-27.md), [oprávnění ke čtení](MVP_AUTHORITY_READ_FIX_2026-11-28.md) a [přímé zápisy](SECURITY_WRITE_REVIEW_2026-12-14.md).

## Výkon a náklady

- [Audit nákladů na čtení](READ_COST_AUDIT.md) a [závěrečná optimalizace MVP](MVP_FINAL_OPTIMIZATION.md).
- Zátěžová kampaň je zrušená. Historické podklady zahrnují [model kapacity](CAPACITY_AND_SCALING.md),
  [místní měření](CAPACITY_CURRENT_STACK_2026-11-30.md), [přípravu cloudu](CLOUD_CAPACITY_TEST_PREPARATION.md),
  [scénář k6](CAPACITY_K6_LOCAL_2026-12-03.md) a [protokol pro Firebase](CAPACITY_K6_PROTOCOL_2026-12-04.md).
