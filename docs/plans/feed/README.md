# Feed, přečtení a obnova

[Hlavní rozcestník](../../README.md) · [Aktuální stav](../../PROJECT_STATUS.md)

Etapy A0–A3 a B1–B4 prošly [společnou akceptací v DEV](B4_DEV_ROLLOUT.md#feed-final-acceptance-complete).
Feed hledá příspěvky postupně do [maximální vzdálenosti v nastavení účtu](../../operations/FEED_DISTANCE_SETTINGS_2026-12-06.md#phone-accepted).
Výchozí hranice je 50 km, nižší zvolenou hranici dodrží i prázdný feed.

## Čtení a obnova

- [Progresivní načítání](FEED_PROGRESSIVE_PLAN.md), [pravidla přečtení](FEED_READING_POLICY.md) a [stabilní stránky při obnově](FEED_READ_REFRESH_PLAN.md).
- [Synchronizace přečtení B2](B2_DEV_ROLLOUT.md#b2-acceptance-complete) a [přednost nepřečtených B3](B3_DEV_ROLLOUT.md#b3-acceptance-complete).
- [Přenos změn a novinky](FEED_DELTA_REFRESH_PLAN.md), [uložení stavu](FEED_STATE_STORAGE_PROPOSAL.md) a [metadata a mezipaměť B4](B4_DEV_ROLLOUT.md#delta-acceptance-complete).
- [Úsporné čtení v DEV](../../operations/FEED_READ_DEV_ROLLOUT_2026-11-30.md), [odložená přečtení](../../operations/FEED_DEFERRED_READ_2026-11-30.md) a [start viditelné karty](../../operations/FEED_STARTUP_VISIBILITY_2026-11-30.md#client-accepted).
- [Ověření pomalé sítě a návratu online](../../operations/WEB_REGRESSION_2026-12-13.md#network-dec27) a [závěrečná optimalizace MVP](../../operations/MVP_FINAL_OPTIMIZATION.md).

## Prostorový index

- [Etapy implementace](FEED_IMPLEMENTATION_STAGES.md), [prototyp A1](FEED_A1_RESULTS.md) a [návrh sdíleného indexu](FEED_BLOCK_INDEX_PLAN.md).
- [Provoz a náklady](FEED_RUNTIME_PROPOSAL.md), [migrace](FEED_MIGRATION_READINESS.md) a [zapojení API a klienta](FEED_INSTALLATION_AND_ROLLOUT.md).
- [Zápis do indexu](FEED_WRITER_INTEGRATION.md), [kurzor a výběr stránky](FEED_PORTABLE_CURSOR.md) a [retence indexu](FEED_INDEX_RETENTION.md).
