# Přezdívky – místní audit namespace a řízený přechod19.12.2026

## Schválený rozsah a hranice

Vlastník schválil místní audit celého namespace přezdívek, převzetí pouze
jednoznačně doložených starých identit a přípravu aktivace/návratu. Balík zahrnuje
syntetická data, paměť/emulátor, testy, dokumentaci a společný Git/CI postup.
Navazuje na [serverové jádro přezdívek](NICKNAME_SERVER_LOCAL_2026-12-18.md).
Nezavádí nové role, práva k přezdívkám, publikační limity ani retenční lhůty.

Tento záznam popisuje místní implementaci a cílené kontroly, nikoli nasazení nebo
živou migraci. Žádné cloudové volání, živá data, Auth účet, secret, nasazení ani
ruční test nejsou součástí tohoto úseku. Registrační pilot z ověřeného zdroje
**3941f166abf411ac8a8b823508e59dc69e85a299** zůstává zmrazený v
[připraveném stavu](REGISTRATION_GUARD_DEV_2026-12-18.md#simplified-preparation-complete).
Jeho úplné CI nedokládá úplné CI nového namespace balíku.

## Převzetí a úplné pokrytí

`functions/nickname_namespace_rows.js` připravuje transakční kontrolu jednoho
zdrojového dokumentu. Audit projde všechny dokumenty ve třech kolekcích:

1. `users`: kanonický klíč ze zobrazeného jména, veřejný profil a vlastní claim.
2. `publicProfiles`: zpětná vazba na soukromý profil a rezervaci nebo doložený
   anonymní marker účtového úklidu.
3. `nicknames`: shoda skutečné cesty s kanonickým klíčem, jediný vlastník,
   soulad profilů a nejvýše jedna jeho rezervace.

Nejde o audit pouze předem známých UID či testovacího prefixu. Shodné jméno dvou
uživatelů, cizí či druhá rezervace, nejasný klíč, rozporné profily, smíšené verze
nebo změněný zdroj jsou nálezy. Operátor je nesloučí, nepřejmenuje uživatele ani
neuvolní cizí rezervaci. Počty a ID právě zpracované stránky jsou dostupné v
checkpointu; podrobnější příčinu lze číst samostatným řádkovým auditem.

Jednoznačná aktivní stará identita se převezme třemi zápisy: doplnění
`users.nicknameNormalizationVersion`, doplnění `nicknames.normalizationVersion`
a vytvoření potvrzení `adoptNicknameNamespace` ve stávajícím `serverOperations`.
Verze je `web-u17-v1`, se stejnou serverovou Unicode normalizací jako writer.
Nemění se zobrazené jméno, klíč, avatar, vlastník, původní časy, počet změn ani
pravidlo dalšího přejmenování. Potvrzení váže plán, UID a skutečný `createTime`
profilu, používá původní op1 kontrakt a sedmidenní retenci. Opakování potvrzené
adopce nevytvoří nové potvrzení a neprodlouží jeho životnost.

Účet v mazání se pouze ověřuje proti původní žádosti a existujícím checkpointům.
Jeho držená rezervace se neadoptuje ani neuvolňuje po pouhém uplynutí termínu;
dokončí ji příslušný účtový úklid. Chybějící profil lze uznat jen s doloženou
retenční návazností. Anonymní marker po úplném purge nemá identitu k převzetí.
Marker nedokončené registrace vyžaduje původní důkaz absence identity i obsahu.
Původních60 dní účtové retence a7 dní potvrzení zůstává zachovaných; běh auditu
ani jeho restart nezačíná novou lhůtu.

## Fence, epochy a pokračování

`functions/nickname_namespace_transition.js` poskytuje `begin`, `step`, `finish`
a `pause`. Plán pevně váže zdroj, verzi normalizace, nejvýše50 zdrojů na stránku
a společný limit450 zápisů. Tento balík povoluje pouze projekt
`shoutout-rules-test` a `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`.

`begin` před první stránkou transakčně vytvoří soukromý
`nicknameAuthorityControl/current` v režimu `paused`, se zachovanou schopností
zrušit nedokončenou registraci. Existence markeru již v připravených Rules
uzavírá přímé klientské vytváření profilů, rezervace a přejmenování. Nové
serverové vytváření a přejmenování čeká na `ready`. Preference, avatar a
oprávněné čtení tímto fence nezmizí.

Admin SDK nechrání klientská Rules. Připravený `nickname_namespace_epoch.js`
proto propojuje skutečné namespace změny s profile writerem a účtovou údržbou:
`nickname.js`, `account_public_identity.js`, `account_purge_job.js` a
`registration_cancellation_job.js`. Změna identity, její maskování nebo purge
ve stejné transakci zvýší `namespaceRevision`. Během auditu resetuje všechny
tři cursory, počty, příznaky konce i poslední výsledek na novou epochu.
Údržba se kvůli auditu nepozastavuje a její lhůty se neposouvají.

Každá stránka nejprve dokončí všechna čtení a přípravu řádků; teprve poté
aplikuje adopce a checkpoint. Nálezy se započítají bez aplikace opravy. Čtení
controlu ve stejné transakci chrání i souběh se změnou epochy. Dvě změny během
auditu nemohou ponechat hotové pokrytí z předchozího průchodu.

Pokračování vyžaduje výslovný `expectedCheckpoint`. Ztracenou odpověď lze ověřit
jen proti uloženému poslednímu výsledku stejné stránky a stejné velikosti dávky;
vrátí se výsledek bez opakované adopce. Jiný starý checkpoint se odmítne.
Restart procesu čte serverový stav, nikoli poslední místní výpis. Při přesně
plné stránce se konec kolekce dokládá následující prázdnou stránkou.

`finish` nastaví `ready` pouze po konci všech tří kolekcí v jedné aktuální epoše,
s nulou nevyřešených nálezů a po novém ověření autority. Změna mezi koncem
skenu a dokončením zneplatní starý checkpoint. Po aktivaci jsou počty uchovaným
výchozím důkazem; následné řízené změny z nich nedělají aktuální počet účtů.
Počítají se zdrojové dokumenty: jedna běžná identita představuje tři zdroje.

## Aktivace a kompatibilní návrat

Místní kandidát klienta má `serverNickname=false` pro `off/compatibility` a
`true` pro `active/rollback`. Kompatibilní návrat ponechává serverovou cestu;
neobnovuje staré přímé zápisy. `pause` zachová control, přijaté verze a data,
odstaví nové vytvoření/přejmenování a ponechá dostupné oprávněné zrušení
nedokončené registrace. Nejde o reverzi již dokončených adopcí.

Samotné opakování `begin` nezruší řízenou pauzu. Obnovení procesu uprostřed
`building` pokračuje checkpointem; pauza/rollback se nevydává za pokyn k
automatické nové aktivaci. Smazání markeru nebo návrat na Rules bez jeho
respektování není kompatibilní rollback.

Test závislostí ověřuje, že běžné artefakty `content.js` i `nickname_host.js`
obsahují potřebný epoch helper, ale nepřibalují místní adopční rows ani
migrační engine. Tento balík nenabízí živý migrační operátor.

## Náklady a doložené kontroly

Jedna skutečná adopce má3 zápisy; jedna stránka přidává1 checkpoint. Při50
adopcích má stránka151 zápisů. Aktuální, retenční, prázdné a chybové řádky
neprovádějí obsahové změny. Operátor před první aplikací řádku kontroluje celkový
limit450; nejde o navýšení běžných provozních limitů. Čtení zahrnují zdroje,
protějšky, ověření rezervací a podle potřeby retenční doklady; tento dokument
netvrdí změřenou cloudovou cenu.

Namespace změna v účtové údržbě přidává jedno transakční čtení controlu i při
jeho absenci; bez nového protokolu nic nezapisuje. Writer přezdívky již control
čte. Při aktivním protokolu skutečná změna přidává jeden atomický zápis epochy,
potvrzené opakování nikoli. Jednotlivé transakční kroky úklidu zůstávají po jednom
zdroji, stránka jich může zpracovat až50.

Zatím doložené cílené kontroly pod připnutým Node22.23.4:

| Oblast | Provedeno | Výsledek |
| --- | ---: | --- |
| Řádkové jádro – jednotkové testy | 10 | PASS |
| Přechod/checkpointy – jednotkové testy | 5 | PASS |
| Epoch helper – jednotkové testy | 6 | PASS |
| Řádkové jádro – skutečný emulátor | 8 | PASS |
| Úplný přechod – skutečný emulátor | 5 | PASS |
| Skutečné writery, maskování, purge a zrušení registrace | 7 | PASS |
| Namespace Rules a kandidátní návrat | 13 | PASS |
| Běžné artefakty a konfigurace | 3 | PASS |

Samostatné integrační ověření zahrnuje skutečné `begin → audit → finish →
create/rename → pause → cancel-registration`, maskování a oba okamžiky normálního
purge, opakování i atomické odmítnutí poškozeného controlu. Cílené výsledky
jsou doložené samostatně od společného Git/CI výsledku níže.

Společná sada registrovaná v `tools/package.json:test:business-review` prošla
263/263 za298,2s na místním Windows; žádný test nebyl vynechaný. Regrese
`account_public_identity`, `account_identity_job`, `account_purge` a
`registration_cancellation_retention` prošla75/75 za280,4s. Základní Functions
provedly374 testů bez chyby a1152 integračních bez emulátoru vynechaly; nejde o
jejich úspěšnou emulátorovou akceptaci. Cílené nástroje/CI výběr/metriky25/25,
ESLint a kontroly dokumentace/metrik prošly. Emulátor byl po testech zastavený.
Logy jsou v ignorovaných `build/nickname-namespace-*.log`. SDK během některých
lokálních inicializací vypsalo neúspěšný metadata lookup EACCES/ENOTFOUND;
Firestore testy používaly pouze explicitní emulátor127.0.0.1:8080.

`verifyAuthority` v emulátorových testech simuluje potvrzení správného projektu,
zdroje, kompatibilních writerů, uzavřené Rules brány a doběhnutí starých zápisů.
Takový callback není důkaz skutečného nasazení, Rules nebo drain v DEV. Přechodové
API odmítá živý projekt i při podvrženém kladném callbacku.

## Společný Git a CI výsledek

Zdroj **41b1577130180b2dd84b09e51d8d6753339aaab5** ve větvi
`feature/nickname-namespace-preparation` je pushnutý a má
[úplné CI50488177133 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50488177133).
Všech29 povinných kontrol/build je completed/success. Ověřen je přesný head SHA,
workflow `.github/workflows/flutter.yml` a všechny požadované kroky, nikoli jen
zelený dokumentační režim. Čtecí důkaz je uložený v ignorovaném
`build/nickname-namespace-ci-50488177133.json`.
Žádné živé Firebase čtení/zápis, nasazení nebo skutečný Auth účet nevznikly.
Místní balík je dokončený; AU-01/MVP-16 zůstávají před DEV akceptací otevřené.

## Budoucí DEV přechod – pouze návrh

Podle místních vstupů bude potřeba nová izolovaná callable `setNickname` a
aktualizace stávajících `cleanupOperationReceipts`,
`accountDeletionRequestCreatedDev` a `resumeAccountDeletionJobsDev`, dále
kompatibilní web a kandidátní Firestore Rules. To není potvrzený živý seznam:
ověří jej až povolená čerstvá inventura a přesný plán nasazení. Prostředky,
plánovače, Storage Rules a retenční lhůty se tímto návrhem nezvyšují.

[Registrační pilot](REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-c90-result)
byl dokončen 20. 12. na opraveném zdroji `6aab1a2`. Příprava přezdívek
`41b1577` sdílí s touto verzí základ `3941f16`. Při integraci zachovat
rozpoznání důvodu odmítnutí, aktivní ochranu a její údržbu v obou účtových
úlohách. Živý klient zatím zapisuje profil přímo a vydané úlohy neaktualizují
epochu rezervací. Po uzavření přímých zápisů je nelze použít jako návratovou
verzi. Ověřit i kompatibilní návrat ze společného zdroje.

Žádný z následujících kroků se tímto balíkem neprovádí. Konkrétní živý plán musí
zvlášť doložit přesný zdroj/úplné CI, cílový projekt, všechny writery, reálné
uzavření přímých zápisů a doběhnutí předchozích revizí ještě před prvním skenem.
Potom může následovat čerstvá inventura, ohraničené převzetí, úplné pokrytí,
kompatibilní aktivace a klientská akceptace podle konkrétně schváleného postupu.

Po dobu budoucího DEV auditu musí být výslovně vyloučen souběh starších ručních
Admin nástrojů, které namespace epochu neaktualizují:

- `tools/account_identity_writes.mjs` – doplnění `publicProfiles`;
- `functions/moderation_business_pilot.js` – testovací tombstone/mazání `users`;
- `tools/business_pilot_completion.mjs` – oprava tří identitních dokumentů.

Nejde o současné runtime Functions či background writery; v tomto místním
balíku se nepřepisují. Jejich vyloučení musí doložit budoucí provozní postup,
nikoli předstírané potvrzení v callbacku. Nové role, retenční lhůty, živé účty,
nasazení a další změny prostředků tento návrh neschvaluje.
