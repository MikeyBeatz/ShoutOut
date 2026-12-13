# ShoutOut development seed users

## Historical Business pilot completion

`business_pilot_completion.mjs` is a narrowly scoped repair for the approved
legacy DEV fixture. It changes three nickname records only, after exact full CI,
an immutable source-bound plan and transactional drift checks. It does not
delete Auth or archived content. Follow the [completion plan](../docs/plans/BUSINESS_PILOT_COMPLETION.md);
the subsequent account deletion uses the ordinary owner client flow.
Unit tests run in `test:tools`, transactional regressions in `test:business-review`.

## Documentation validation

From the repository root run `node tools/check_docs.mjs`, or use
`npm --prefix tools run check:docs`. It checks local Markdown links/anchors,
index reachability, progress summaries and registered archive hashes. It also
runs in CI. It does not crawl ignored local credentials or external URLs.
[Documentation conventions](../docs/DOCUMENTATION_MAINTENANCE.md).

Progress is derived from [the shared registry](../docs/progress.json).
After recording a verified completed section run
`node tools/project_progress.mjs --write`, then `node tools/check_docs.mjs`.
`node tools/project_progress.mjs --check` rejects stale generated output;
it never grants deployment approval. [Methodology](../docs/PROGRESS.md).

Documentation/progress-only pushes use Node, documentation validation and
`node --test tools/ci_scope.test.mjs tools/project_progress.test.mjs` without
Flutter, npm installs or emulators. Application/infrastructure changes and
unknown ranges keep full checks. Manual workflow_dispatch and tag pushes
always select full checks; a green lightweight run is not release build proof.
[CI selection policy](../docs/operations/TESTING.md#dva-rezimy-ci).

## Development utilities

### Local k6 read generator and prepaid fixture

`cloud_capacity_k6_local.mjs` measures a native k6 generator against its own
`127.0.0.1` HTTP gate and a frozen 200-source RAM fixture using the current
feed response codec. It creates no real accounts and makes no Firebase,
Auth/App Check, storage or provider calls. This is local generator/protocol
evidence; it does not verify application, Firestore or cloud capacity.

From the repository root, use the SHA-256-pinned k6 binary and a **new** output
directory inside this checkout's `build/`:

```powershell
node tools/cloud_capacity_k6_local.mjs --local "C:\path\to\verified\k6.exe" build/k6-prepaid-local-NEW
```

The primary profile has 100 separate sessions, a 120-second ramp and 600-second
steady period. Each session offers one first-page `getFeedPage` request every
15 seconds, starting at `600 + 1200 * account` milliseconds. The half-open
720-second window contains exactly 4,448 measured opportunities: 100 cold
body-cache reads followed by 4,348 metadata-only warm reads. A separate 100
cold preflights run before k6 starts. The 5,000-request feed allocation includes
452 unused reserve slots; those slots do not authorize retries. Steady offered
load is about 6.67 requests/second, with at most one request in flight per
session and 100 overall. This does not mean 100 simultaneous HTTP requests.

The complete finite allocation is reserved before transport, including funded
cleanup. Prior model charges remain included, and unused or uncertain
allocations are not refunded. A claimed run is one-shot: do not resume after a
crash, reuse its output directory or overwrite rejected evidence. There are no
automatic retries, redirects, continuation or missing-body completion calls.
Preparing/reset, wrong-scope, malformed and unknown-body responses fail the run.
The wrapper supplies an empty k6 runtime configuration, isolates inherited
outputs and disables usage reporting; do not substitute `k6 cloud`.

An explicitly accelerated laboratory profile is available separately:

```powershell
node tools/cloud_capacity_k6_local.mjs --local-fast-fixture "C:\path\to\verified\k6.exe" build/k6-prepaid-fast-NEW
```

This compresses the same offered schedule 100 times into 7.2 seconds, about
667 requests/second during its steady period. It is not representative cloud
load. CPU competition can reject this profile; preserve such a failure rather
than changing the offered schedule or thresholds to make it pass.

Local acceptance requires all 4,448 measured sends and valid completions, the
exact cold/warm counts, zero native dropped iterations, missed/skipped slots,
HTTP or contract errors, and successful cleanup. Maximum dispatch lateness is
250 ms for the primary profile and 75 ms for the accelerated fixture; the
native-clock early-dispatch precision is at most 1 ms. These are laboratory
generator thresholds, not application latency SLOs. Actual lag, latency and
body-byte metrics remain recorded, including maxima and p95/p99 values.

`report.json` retains acceptance/failure, funding, gate counts, cleanup/disposal
and host observations. `engine.json`, `metrics.jsonl`, and captured engine
stdout/stderr preserve native aggregates and per-slot synthetic metrics.
`config.json` contains only local fixture identifiers, not credentials. A
rejected run still attempts its bounded cleanup and records the outcome;
inspect both `cleanupComplete` and `disposalComplete` rather than inferring
cleanup from the engine exit code. This first-page-only proof excludes real
identity, pagination, writes, movement, promo and browser rendering. It grants
no authority for a live test or different cloud read/index limits.

The profile, prepaid and local-wrapper unit tests are explicit members of
`npm --prefix tools run test:tools`. The full native k6 run is a separate,
deliberate command and is not launched by that unit-test script.

`npm --prefix tools run test:report-decisions` runs the isolated prepared
approve/escalate/resolve core for all three content report types. It verifies
complete bounded groups, concurrent reports/moderators, immutable retry,
rollback, archive and retention behavior, plus the bounded pilot. The approved
DEV transition prepares the callable export and enables only the DEV config;
the default and production remain false. Deployment is recorded separately.
[Local results and the future DEV gate](../docs/MVP_SERVER_PLAN.md#moderation-basic-local-results).

`node tools/content_report_decision_pilot.mjs plan|status|seed|cleanup` uses a
new independent manifest, explicit DEV project, approved digest, clean exact
full CI (including the decision step), and client readiness/completion flags.
The actor JSON contains projectId, actors and staff (UID/nickname only).
It creates one Shout/comment/private reply and three reports, respects report
cooldown, and requires four correctly attributed server decisions before
cleanup. Never reuse cleaned manifests. Receipts survive for seven days.
[Approved scope](../docs/MVP_SERVER_PLAN.md#moderation-basic-dev-proposal).

`npm --prefix tools run test:private-deletion` runs the prepared own-private-reply
deletion operation and a derived Rules prototype in the isolated Firestore
emulator. The candidate generator rejects unexpected source drift; it does not
write or deploy firestore.rules. The client switch stayed false and there was no
new callable export in that historical local slice. Own deletion is now in DEV;
[current acceptance](../docs/MVP_SERVER_PLAN.md#private-deletion-dev-complete).
The same test command now includes reported private removal, its controlled
pilot and derived Rules candidate. [Current preparation and DEV gate](../docs/MVP_SERVER_PLAN.md#moderation-private-dev-proposal).

`node tools/private_report_removal_pilot.mjs plan|status|seed|cleanup` reuses
the bounded one-Shout/two-message fixture and adds exactly one report.
Use an independent `--state docs/local/private-report-moderation-pilot.json`;
never reuse the cleaned deletion manifest. All commands require explicit
`--project shoutout-dev-46c81`; plan also requires `--actors` pointing to a local
JSON with projectId, actors and moderator (UID/nickname only). Mutations require
`--confirm-project`, `--ci-run`, `--approved-digest` and `--clients-ready yes`
or `--clients-complete yes`. The operator validates clean exact full CI before
opening the database, preserves existing data/roles/generations and refuses
cleanup without the actual moderator decision receipt. It never submits that
decision itself and never resets quotas or deletes seven-day receipts.
After explicit owner acceptance of the actual TestAdmin decision,
`acceptPrivateModerationDecision` can derive a separate read-only supplemental
plan. It binds the original plan digest, exact receipt/report and actor stamps;
it cannot seed data, reopen a report, rewrite a role or accept later drift.
Keep the original manifest unchanged and use only the accepted manifest/digest
for the subsequent guarded cleanup. [Accepted DEV case](../docs/MVP_SERVER_PLAN.md#moderation-private-cutover-prepared).

Local, isolated [console-warning diagnostics](diagnostics/README.md) reproduce
Flutter font warnings and inspect reCAPTCHA/CSP without modifying the app,
connecting to user browser profiles, or writing Firebase data. They are opt-in,
not part of normal CI and not a deployment tool.

The [permanent feed installation plan](../docs/plans/feed/FEED_INSTALLATION_AND_ROLLOUT.md)
describes `feed_empty_bootstrap.mjs` (`plan/status` are read-only; all other
commands require explicit project/digest approval and exact successful CI).
Install both tools and Functions dependencies first. Use an existing Firebase
CLI login or a project-matching `FIREBASE_SERVICE_ACCOUNT_PATH`; credentials
are never printed. This is an empty initial installation, not an active-data
backfill. An active source aborts it. Production additionally requires main
and the matching version tag; do not bypass the separate public-release gate.

Archive index changes have a separate read-only planner:
[`archive_index_plan.mjs`](archive_index_plan.mjs), verified by
[`archive_index_plan.test.mjs`](archive_index_plan.test.mjs).
The [archive rollout plan](../docs/plans/accounts/ACCOUNT_CONTENT_ARCHIVE_PLAN.md) describes
the exact DEV-only delta. Do not deploy the full index/TTL configuration for
that rollout: existing collection indexes must remain and TTL stays unchanged.

This tool creates ten **development-only** Firebase Authentication users with
non-deliverable `@shoutout.test` e-mails. Each user is marked as verified and
has an `isTest: true` profile field.

The Firebase service-account JSON must stay outside this repository. Do not
commit it or send it through chat.

## One-time setup

1. Firebase Console → Project settings → Service accounts.
2. Choose **Generate new private key** and save it outside this repository,
   for example `C:\Users\micha\.shoutout-dev-service-account.json`.
3. In a terminal, run `npm ci` from this `tools` folder.

## Seed accounts

In PowerShell from this folder:

```powershell
$env:FIREBASE_SERVICE_ACCOUNT_PATH = 'C:\Users\micha\.shoutout-dev-service-account.json'
$env:SHOUTOUT_TEST_PASSWORD = 'zvolene-testovaci-heslo-1'
node .\seed_test_users.mjs
```

The accounts can then sign in normally in the ShoutOut app. Never use this
tool or these accounts in a production Firebase project.

Seeded profiles receive the default teal-to-navy diagonal avatar background.

## Optional Litoměřice demo activity

Append `--with-demo-data` to create active test Shouts from approximately
0.4 km to 32 km around Litoměřice, including comments, @-style replies,
reactions and a comment that meets the automatic-hide threshold:

```powershell
node .\seed_test_users.mjs --with-demo-data
```

## Add a live test interaction

Use this while the app is open to add a new nearby test Shout, comments and
reactions under several existing demo Shouts:

```powershell
node .\seed_test_users.mjs --live-activity
```

## Ústí nad Labem demo activity

The following idempotent seed creates one active test Shout per test account in
Ústí nad Labem. Every account comments once on every other account's Shout:

```powershell
node .\seed_test_users.mjs --with-usti-data
```

The script refuses service accounts for projects other than
`shoutout-dev-46c81`.

## Reconcile development counters

Po přechodu na souhrnné čítače spusťte jednorázově následující příkaz. Skript
odvodí počty reakcí, komentářů a uložení ze skutečných podkolekcí a zároveň
zaokrouhlí veřejné souřadnice. Má pevnou pojistku a odmítne jiný projekt než
`shoutout-dev-46c81`.

```powershell
$env:FIREBASE_SERVICE_ACCOUNT_PATH = 'C:\Users\micha\.shoutout-dev-service-account.json'
npm run reconcile:data
```

## Backfill veřejných profilů

Po nasazení dynamických avatarů vytvořte jednorázově bezpečné veřejné profily
pro existující uživatele. Skript kopíruje pouze přezdívku a avatarový styl a má
pojistku proti spuštění mimo vývojový projekt:

```powershell
$env:FIREBASE_SERVICE_ACCOUNT_PATH = 'C:\Users\micha\.shoutout-dev-service-account.json'
npm run backfill:public-profiles
```

## Firestore Rules tests

Testy používají pouze lokální Firestore Emulator a projekt
`shoutout-rules-test`; žádná vzdálená data nemění:

```powershell
npm ci
npm run test:rules
```

Je potřeba Java 21 nebo kompatibilní verze v `PATH`. Pokud není instalovaná
samostatně, lze použít `jbr\bin` z Android Studia.

## Vývojové přiřazení role

Role jsou uloženy v `accountRoles/{uid}` a klient je nemůže vytvářet ani měnit.
Vývojovou roli lze nastavit pouze Admin SDK skriptem a pouze v projektu
`shoutout-dev-46c81`:

```powershell
$env:FIREBASE_SERVICE_ACCOUNT_PATH = 'C:\Users\micha\.shoutout-dev-service-account.json'
npm run set:role -- user@example.com moderator
```

Povolené hodnoty jsou `user`, `business`, `moderator`, `seniorModerator`,
`administrator` a `owner`. Nastavení `user` odstraní privilegovaný dokument role.
Skript `set_moderator.mjs` zůstává jako kompatibilní zkratka pro úroveň 3.

Moderátorské regiony se přiřazují jako ISO kódy:

```powershell
npm run set:role -- moderator@example.com moderator --countries=CZ,DE --subdivisions=CZ-10
```

Administrátor a owner dostanou globální rozsah automaticky. Moderátor a senior
moderátor bez regionu neuvidí regionální pracovní frontu.

## Aktivace čekající Business žádosti ve vývoji

Business žádosti se posuzují ručně. Ve vývojovém projektu lze registraci
dokončit jedním chráněným Admin SDK nástrojem. Nástroj odmítne jiný
projekt než `shoutout-dev-46c81`, neověřený nebo odlišný kontaktní e-mail,
neúplnou žádost a přepsání existujícího profilu či první pobočky.

Nejdřív spusťte pouze kontrolní náhled bez zápisu:

```powershell
$env:FIREBASE_SERVICE_ACCOUNT_PATH = 'C:\Users\micha\.shoutout-dev-service-account.json'
npm run activate:business -- business@example.com
```

Porovnejte vypsané UID, oficiální název, registrační číslo, pobočku a adresu s
důvěryhodným zdrojem. Teprve potom spusťte zápis s přesným UID z náhledu:

```powershell
npm run activate:business -- business@example.com --apply --confirm-project=shoutout-dev-46c81 --confirm-uid=FIREBASE_UID --confirm-location
```

Jedna Firestore transakce vytvoří roli 2, aktivní Business profil a první
pobočku `initial` a označí žádost jako aktivní. Již existující správná Business
role je zachována. Skript nikdy nepovažuje klientský Geoapify výsledek za
automaticky důvěryhodný; příznak `--confirm-location` vyjadřuje ruční kontrolu
operátorem. Jde pouze o vývojový nástroj; postup ruční kontroly a aktivace pro
veřejný web je potřeba dokončit podle
[BUSINESS_VERIFICATION.md](../docs/reference/BUSINESS_VERIFICATION.md).

Čistou transformační logiku bez přístupu k Firebase ověří:

```powershell
npm run test:tools
```

## Testovací moderátorská fronta

Příkaz `npm run seed:moderation-queue -- --confirm-project=shoutout-dev-46c81`
vytvoří vývojový obsah a hlášení pro ruční test moderace. Shouty, komentáře a
soukromé odpovědi se záměrně připisují pouze běžným nebo Business testovacím
účtům. Moderátor, senior, administrátor a owner mohou obsah hlásit či přijmout
soukromou odpověď, ale nikdy nejsou autory demonstračního závadného obsahu.

### Úplný reset integračního scénáře

`reset_integration_scenario.mjs` je destruktivní nástroj pro vývojový projekt.
Kontrolní spuštění bez potvrzení pouze vypíše rozsah. Varianta s
`--confirm-project=shoutout-dev-46c81` smaže všechny dokumenty ve vyjmenovaných
vývojových kolekcích a odpovídající Firebase Authentication účty, tedy také
ručně vytvořené demo Shouty a účty, nejen předchozí integrační scénář. Použijte
ji pouze tehdy, když je úplné vyčištění vývojových dat výslovně zamýšlené.
Reset vytvoří účty úrovní 1–6; Business účet obsahuje aktivní Business
profil a ověřenou počáteční pobočku.

Pro doplnění samotné moderátorské fronty bez plošného resetu použijte přednostně
`seed_moderation_queue.mjs`.

## Doplnění geografických údajů

Po nasazení geografického modelu doplní starší shouty:

```powershell
$env:FIREBASE_SERVICE_ACCOUNT_PATH = 'C:\secure\service-account.json'
$env:GOOGLE_MAPS_API_KEY = 'serverovy-klic'
npm run backfill:geography
```

Nástroj zapisuje `geohash` a `geography`, klíč nevypisuje a odmítne jiný projekt
než `shoutout-dev-46c81`.

## Ochrana Admin SDK zapisovačů identity

Backfill veřejných profilů, `set_role.mjs` a vývojová Business aktivace používají
`identity_write_fence.mjs`. Jakákoli accountDeletionRequests žádost nebo veřejný
marker smazání cílového UID blokuje stejnou transakci, která mění data.
Backfill účet přeskočí, ostatní dvě operace odmítnou celou změnu.
Role, jejich rozsahy a aktivační podmínky zůstávají stejné. Nástroje stále
odmítají ne-DEV credentials před inicializací SDK; testovací helpery navíc
podporují pouze explicitní emulátor. Živý backfill nebo změna dat vyžaduje
konkrétní souhlas, nikoli jen obecný souhlas s rollouty.

Backfill nově běží po účtech v transakcích a čte aktuální profil/roli; už
nepoužívá hromadný snapshot pro zápis. To přidává kontrolní čtení, není to
slib nižší ceny či rychlosti údržby. Před živým použitím přečtěte
[rozsah a náklady](../docs/plans/accounts/ACCOUNT_PUBLIC_IDENTITY_PLAN.md#admin-write-guards).
37 unit/tools a 22 integračních případů jsou v test:tools/test:rules.
Tato změna neprovádí backfill ani nasazení sama.

## Web environment workflow

Lokální identita smazaného účtu: `npm run test:storage` spustí Firestore
127.0.0.1:8080 a Storage 127.0.0.1:9199 pod shoutout-rules-test. Osm případů
ověřuje SDK logo read, marker, podvržení, starší URL a bug screenshot regresi.
Používá firebase.storage-test.json; nezapíná živé služby ani nevytváří Auth účty.
Serverové jádro je v `test:rules` a novějších účtových deploy balících;
původní lokální etapa již není současným nasazením.
[Schéma, omezení a návaznosti](../docs/plans/accounts/ACCOUNT_PUBLIC_IDENTITY_PLAN.md).


The build and Hosting preview workflow is documented in
[`docs/operations/WEB_ENVIRONMENTS.md`](../docs/operations/WEB_ENVIRONMENTS.md). Run
`node tools/web_environment.mjs build dev` from the repository root. The
`deploy` command previews the verified target unless `--apply` is explicit.
No deployment is authorized by a local configuration change.

`enable_test_user_tutorial.mjs`, `round_shout_locations.mjs` and
`set_moderator.mjs` now check the service account project before initializing
Admin SDK and pin it to `shoutout-dev-46c81`. Their guards have negative tests
with synthetic credentials; no real credentials are used.

Místní protokolový most k6: `node cloud_capacity_k6_probe_local.mjs --local-protocol <k6.exe> <novy-build-adresar>`. Skutečný SDK pouze proti vlastněnému loopback mocku; bez živých přenosů, Auth účtů, retry či obnovení cloudu. [Rozsah a důkazy](../docs/operations/CAPACITY_K6_PROTOCOL_2026-12-04.md).
