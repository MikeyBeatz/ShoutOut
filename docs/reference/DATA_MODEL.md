# Datový model Firestore

Popis odpovídá aktivním cestám ve vývojovém projektu. Přesné verze nasazení
uvádí [stav projektu](../PROJECT_STATUS.md). Základní šablony Rules a starší
záznamy mohou odpovídat dřívějším etapám.

## Serverové operace a potvrzení

Aktuální [fronta v DEV](../plans/MODERATION_QUEUE_COMPLETENESS.md#dev-pilot-complete)
seskupuje hlášení do případů. Podkladové kolekce a audit vycházejí ze
[společných rozhodnutí](../MVP_SERVER_PLAN.md#moderation-basic-local-results).
`decideContentReports` používá `reports`, `commentReports`, `privateReplyReports`
a `moderationClearances`. Sedmidenní potvrzení nese kanonická `reportIds`,
`targetType`, `shoutId`, `targetId`, `authorId`, `fingerprint`, `requiredRoleLevel`
a výsledek rozhodnutí s počtem. Neobsahuje text ani poznámku. Dokončení doplňuje
`resolvedBy` a `decisionOperationId`, předání také `escalationOperationId`
vedle `escalatedBy` a `escalatedAt`. Konečný úklid účtu odstraňuje vazby
`resolvedBy` a `escalatedBy` po původní retenční lhůtě.
[Nasazení základního toku v DEV](../MVP_SERVER_PLAN.md#moderation-basic-dev-results)
a [jeho pilot](../MVP_SERVER_PLAN.md#moderation-basic-dev-complete) předcházely
seskupování případů.

Soukromá moderace má [uzavřený DEV přechod včetně Rules a pilotu](../MVP_SERVER_PLAN.md#moderation-private-dev-complete).
`removeReportedPrivateReply` atomicky odstraní živou zprávu a doplní
do původního dokumentu v `privateReplyReports` stav `resolved`, výsledek
`contentRemoved`, pole `resolvedAt`, `resolvedBy`, `decisionOperationId`
a případnou `moderatorNote` do 500 znaků. Archivní podklad, důvod a původní
identita se nepřepisují. Technické potvrzení v `serverOperations` nese UID
aktéra, `reportId`, `shoutId`, `privateReplyId`, `requiredRoleLevel`,
`fingerprint`, výsledek `removed: true` a sedmidenní časové údaje.
Text ani poznámka se do potvrzení nekopírují. Opakování znovu ověřuje
aktuální roli a rozsah. Klient nemůže přímo mazat zprávu touto cestou
ani zapsat výsledek `contentRemoved` do hlášení.

Serverová callable `createShout` používá `serverOperations/{hash}`
pro idempotenci: `userId`, `action: createShout`, `fingerprint`, `shoutId`,
`createdAt`. Hash ID je odvozen z UID a klíče požadavku. Záznam vzniká atomicky
se Shoutem a čítači [publikačních limitů](#rate-limiting). Klient k němu nemá
oprávnění. Neuchovává původní text ani přesné souřadnice. V DEV mají
potvrzení [sedmidenní lhůtu a dávkový úklid](#retence-potvrzení-operací-v-dev).

Vývojová callable `createComment` používá tutéž kolekci, s action namespace
v hash ID a poli `userId`, `action: createComment`, `fingerprint`, `shoutId`,
`commentId`, `createdAt`. Nevkládá text komentáře do receipt. Komentář,
`shouts.commentsCount`, `rateLimits/{uid}/actions/comment`, receipt a oznámení
vznikají v jediné transakci. Zůstává stávající limit 60 za hodinu a odstup 10 s.
Stejný sedmidenní protokol platí i zde; callable je nasazená pouze ve vývoji.

Vývojová `createPrivateReply` používá action namespace v hash ID a
receipt s poli `userId`, `action: createPrivateReply`, `fingerprint`, `shoutId`,
`privateReplyId`, `createdAt`. Text, přezdívky ani ID zdrojové soukromé zprávy
v něm neuchovává. Vstup obsahuje typ cíle a podle něj `parentCommentId` nebo
`parentPrivateReplyId`; příjemce si klient nevybírá nezávisle na cíli.
`parentPrivateReplyId` slouží pouze k serverovému ověření přijaté zprávy a
jejích účastníků, nepřidává nové pole do uložené soukromé odpovědi.
`parentCommentId` se při pokračování převezme z původní soukromé zprávy a
musí stále odkazovat na existující komentář, stejně jako v současných Rules.
Úložiště zpráv a pravidla jejich čtení se nemění. Callable je nasazená pouze ve vývoji.

Serverová logika `toggleShoutReactionOperation` provádí akci
`toggleShoutReaction`. Její `serverOperations/{hash}` obsahuje `userId`, `action`,
`fingerprint`, `shoutId`, `result: {type, likes, dislikes}` a `createdAt`. Typ
výsledku může být `null` při odebrání reakce. Hash odděluje UID, název akce a
klíč požadavku. Receipt vrací historický výsledek, nikoli aktuální snapshot po
dalších reakcích. Samotný záznam reakce zachovává `type` a `updatedAt` pod
`shouts/{id}/reactions/{uid}` a sdílený `rateLimits/{uid}/actions/interaction`.
Operace je nasazená jako callable pouze ve vývoji. Volitelné vstupní
`expectedUserId` pouze porovnává očekávaný účet s Auth; neurčuje identitu autora
ani cestu zápisu. Neshoda se odmítne ještě před přístupem k databázi.

Serverová `toggleCommentReaction` používá samostatný action namespace
a receipt s `userId`, `action: toggleCommentReaction`, `fingerprint`, `shoutId`,
`commentId`, `result: {type, likes, dislikes}` a `createdAt`. Text komentáře
ani přezdívka se do receipt nepřidávají. Reakce zůstává v
`shouts/{shoutId}/comments/{commentId}/reactions/{uid}` a sdílí limit
`rateLimits/{uid}/actions/interaction` s reakcemi na Shouty a ukládáním.
Mění pouze dva čítače příslušného komentáře; rodičovský Shout nepřepisuje.
Oznámení zachovává existující ID
`commentReaction_{type}_{shoutId}_{commentId}` a kanonický veřejný profil.
Tato Function je nasazená pouze ve vývoji. Klientské napojení řídí
`serverCommentReactions` (výchozí `false`); vývojová konfigurace jej po
souhlasu vlastníka zapíná, produkční nikoli.

Serverová `toggleShoutSaveOperation` používá namespace
`toggleShoutSave` a receipt s `userId`, `action`, `fingerprint`, `shoutId`,
`result: {saved, count}` a `createdAt`. Nevkládá text, polohu ani přezdívky.
Uložení zůstává v `shouts/{id}/saves/{uid}` s `createdAt`; odebrání
dokument odstraní. V jediné transakci se změní záložka, `savesCount`, sdílený
limit `interaction` a receipt; ostatní čítače i obsah Shoutu zůstávají stejné.
Opakování vrací historický výsledek. Aktuální stav záložky je třeba číst
z jejího dokumentu. Callable i klient jsou nasazené ve vývoji,
aktuální důkazy uvádí [PROJECT_STATUS](../PROJECT_STATUS.md). Retence receipt je dokončená v DEV.

Ve vývoji nasazené `deleteComment` ukládá do `serverOperations/{hash}` pole
`userId`, `action: deleteComment`, `fingerprint`, `shoutId`, `commentId`,
`authorId`, `result: {deleted: true}` a `createdAt`. Hash má oddělený jmenný
prostor účtu/operace/klíče. `authorId` pochází z mazaného dokumentu; umožňuje
ověřit oprávnění i při replay po smazání, bez textu či přezdívky v receipt.
Aktuální způsobilost účtu a u cizího komentáře také moderátorské oprávnění se
ověřují znovu před každým replay. Změna payloadu pod stejným klíčem se odmítá.
Jedna transakce smaže existující komentář, sníží `commentsCount` nejméně na 0,
zapíše společný limit `delete` a receipt. Ostatní čítače zůstanou stejné.
Samotná odpověď čítač nevrací. Nový klíč pro už neexistující komentář vrací
`not-found` bez zápisů; stejný klíč vrací uložené potvrzení bez dalšího odečtu.
Podkolekce reakcí, odpovědi, hlášení a oznámení tato operace stejně jako původní
klientská transakce nemaže. Retence timed receipt je dokončená v DEV;
ostatní obsahové životní cykly mají vlastní kritéria.

<a id="retence-potvrzení-operací--ověřený-problém-a-další-návrh"></a>

### Retence potvrzení operací v DEV

V DEV platí sedmidenní okno pro opakování. Lhůta 60 dní při smazání účtu
se tím nemění. [Plánovač](../../functions/receipt_cleanup_handler.js)
spouští kontrolu každou minutu. Při aktivním řízení údržby může nedokončený
průchod navázat v dalším běhu. Po dokončení se další průchod odloží
[o 24 hodin](../../functions/retention_runtime.js).

[Současný úklid](../../functions/retention_cleanup.js) odděluje stav potvrzení
`maintenanceState/continuingReceiptCleanup` od stavu přečtení
`maintenanceState/readRetentionCleanup`. Obě fáze ověřují řízení
`maintenanceState/retentionControl` a vlastní platnost rezervace běhu.

Důvod zachycuje zkouška z 30. října. Pouhé odstranění potvrzení a opakování
stejného `toggleShoutSave` v emulátoru znovu přepnulo záložku (1 → 0).
Proto musí server odmítnout prošlý požadavek i po úklidu potvrzení.

[Serverový protokol](../../functions/operation_retention.js) je společný
více operacím. Klíč `op1_<epoch seconds>_<32 hex>` nesmí být z
budoucnosti ani poprvé proveden po sedmi dnech. Receipt dostává `keyVersion: 1`
a `expiresAt` přesně sedm dní od skutečného serverového `createdAt`.
Platný replay se potvrzuje podle tohoto serverového deadline; po něm server
vrací `operation-expired`, i když fyzický úklid ještě neproběhl. Po úklidu
je stejný starý klíč také odmítnutý, takže se akce znovu neprovede.

První kompatibilní fáze `079d053` měla `legacyOperationKeysAccepted: true`,
zachovávala dosavadní klienty a jejich receipt nedostávaly deadline ani se
automaticky nemazaly. Po živém ověření osmi cest ji ve vývoji nahradil
cutover `9b748d7` s `false` a samostatně nasazeným denním dávkovým úklidem.

`TimedOperationGateway` navazuje původní logický klíč
klienta na neměnný `op1` payload. Epochu odvozuje z `IdTokenResult.issuedAtTime`
(bez force refresh), nikoli z hodin zařízení; nonce má 128 náhodných bitů.
Používá jej i původních osm serverových cest. Z metadat přenáší pouze
výsledný klíč a `expectedUserId`. Autoritou pro určení účtu zůstává Auth.
Volitelnou očekávanou identitu přijímají i tři publikační
endpointy a odmítnou přepnutí účtu ještě před přístupem do databáze.

Vazba původního logického klíče na payload přetrvává v paměti této relace
i po potvrzení, aby případný pozdější retry po UI chybě nezaložil novou akci.
Souběžná odeslání se slučují, změna payloadu pod stejným klíčem se odmítne.
Prošlý pokus automaticky nevygeneruje nový klíč. Rozhraní uživatele
vyzve k obnovení aplikace a kontrole skutečného výsledku. Reload tyto vazby
nezachová; klientské klíče se zatím neukládají trvale. Ve vývoji jsou Functions
i web nasazené a oba účty ověřily nové klíče. Přechod už skončil: starý klient
musí aplikaci obnovit, nové legacy požadavky server odmítá.
[Přesný stav](../operations/TESTING.md#retention-rollout).

Nasazená navazující větev přepíná `legacyOperationKeysAccepted` na `false`:
nové legacy požadavky odmítá, existující receipt dovolí přehrát jen uvnitř
jejich původního sedmidenního okna. Dávkový úklid smí běžet až po tomto cutoveru.
[Původní denní úklid](../../functions/cleanup_operation_receipts.js)
ukládal do neveřejného `maintenanceState/operationReceiptCleanup` datum,
ID a souhrnné počty. Před zápisem a smazáním ověřoval `updateTime` a
odmítal neznámé či poškozené retenční údaje. Při původním ověření v DEV
první běh odstranil jedno prošlé testovací potvrzení, opakování žádné.
Všech 14 platných zůstalo beze změny. Po úklidu se nesmí znovu povolit nové
legacy klíče, protože odstraněná potvrzení jejich původního účinku už nejsou
dostupná. [Bezpečný postup návratu](../operations/TESTING.md#retention-rollout).

## Pracovní průběh skrytí Shoutů po smazání Auth – DEV

Od 31. října je po schváleném pilotu aktivní `accountDeletionJobs/{hash}`:
hash váže projekt, UID a createTime žádosti. Záznam obsahuje identitu žádosti,
phase, attempts, atomický hiddenCount, časy, leaseToken/leaseUntil, nextAttemptAt,
lastErrorCode a retainUntil (serverová žádost + 60 dní). E-mail ani obsah se
nekopírují. LeaseToken je pouze neveřejný identifikátor vlastnictví práce.
`maintenanceState/accountDeletionShoutJobs` uchovává rotující scan cursor.
Obě cesty jsou klientům zakázané; server používá Admin SDK a vlastní kontroly.

Verze 5 v DEV přidala pro běžné mazání fázi `actor-reactions` mezi `shouts` a `private`,
actorReactionCursor (relativní cesta zdrojového dokumentu),
actorReactionsRemovedAt a removedShoutReactionCount/removedCommentReactionCount/
removedOrphanReactionCount. Vlastnické CG userId indexy jsou v DEV READY;
v5 z d0e43c5 má success CI 41493498292 a dokončený živý pilot. Starší joby se nemigrují.
Podklady jednotlivých odebraných palců jsou rooty accountContentArchive
s kind shoutReaction/commentReaction, původní žádostí a stejným pevným
retainUntil; žádná nová TTL se nezapíná. [Kontrakt](../plans/accounts/ACCOUNT_REACTION_REMOVAL_PLAN.md).

Shouts-hidden značí pouze dokončené skrytí veřejných Shoutů, nikoli celé smazání
účtu. Samotné retainUntil není aktivovaná TTL politika; pro nové DEV žádosti
už existuje samostatný konečný account purge popsaný níže.
[Schéma, limity a skutečný živý výsledek](../plans/accounts/ACCOUNT_DELETION_DEV_PROPOSAL.md).

Přímé klientské operace omezuje nasazená konfigurace Rules. Serverové zápisy
přes Admin SDK kontrolují příslušné funkce a jejich transakce.

## Konvence

- `uid` je Firebase Authentication UID a je kanonickým identifikátorem účtu.
- Bezpečnostně významné časy určuje server. Klient používá
  `FieldValue.serverTimestamp()` a Rules je porovnávají s `request.time`;
  Admin SDK operace používají `Timestamp` ze serverových hodin.
- Firestore `GeoPoint` je níže označen jako `latlng` a čas jako `timestamp`.
- Veřejné souřadnice mají sedmimístný geohash. Běžný účet ukládá zaokrouhlenou
  polohu, Business účet mapový bod vybrané pobočky nebo oblasti působení.
  [Výběr místa](BUSINESS_VERIFICATION.md#provozovny) nedokládá fyzickou přítomnost.
- Dokument obsahu může nést kopii přezdívky a avataru pro historický fallback,
  ale aktuální identita se čte z `publicProfiles/{uid}`.
- Dokumenty `accountRoles`, aktivní Business profil a serverové lifecycle změny
  nesmí vytvářet běžný klient. Patří Admin SDK nebo důvěryhodnému backendu.

## Identita a účet

DEV worker z 91d8d9b umí při potvrzení odstranění Auth atomicky přidat
`accountStatus: deleted` existujícím moderním i legacy rolím a `rolesRetiredAt`
původní žádosti; ostatní role metadata a deadline zachová. Skutečný stav
nasazení a ochrany starých tokenů jsou v [kontraktu rolí a exspirace](../plans/accounts/ACCOUNT_AUTHORITY_AND_EXPIRATION.md).

| Cesta | ID a důležitá pole | Význam a životní cyklus |
|---|---|---|
| `users/{uid}` | `nickname`, `nicknameLower`, `nicknameNormalizationVersion`, `nicknameChangedAt`, `nicknameChangeCount`, `createdAt`, `emailVerified`, `language`, `themeMode`, `showOnboardingHelp`, `avatarId`, `avatarBackgroundStart`, `avatarBackgroundEnd`, `avatarGradientDirection`, volitelně `businessLogoPath`, `businessLogoVersion`, `feedMaximumDistanceKm` | Soukromý profil a preference vlastníka. Profil vzniká po ověření e-mailu a přijetí podmínek. [Vzdálenost](../operations/FEED_DISTANCE_SETTINGS_2026-12-06.md#phone-accepted) je soukromá, v km (1, 3, 5, 10, 20 nebo 50), výchozí je 50. Starší profily nemusí mít verzi normalizace ani čítač změn. |
| `publicProfiles/{uid}` | `nickname`, avatarová pole, volitelné `publicRole`, `businessLogoPath`, `businessLogoVersion` | Minimální veřejná identita. Karty Shoutů a komentářů ji sledují realtime; důvěryhodné nástroje synchronizují veřejnou roli, zatímco klient ji nesmí měnit. |
| Storage `businessLogos/{uid}/logo-{version}.png` | PNG 512 × 512 px do 2 MiB | V DEV soubor spravuje server přes `updateBusinessLogo`. Přímé zápisy i mazání klientem jsou zakázané. Přes SDK smí přihlášený uživatel s ověřeným e-mailem číst aktuální logo uvedené ve veřejném profilu, pokud profil není označený jako smazaný. |
| `nicknames/{nicknameLower}` | `uid`, `nickname`, `nicknameLower`, `createdAt`, u verzovaných rezervací `normalizationVersion` | Globální rezervace. Klíč i atomickou změnu obou profilů řídí server. |
| `accountRoles/{uid}` | `role`, `level` a podle role moderátorský rozsah | Důvěryhodně přidělená role. Úrovně: user 1, business 2, moderator 3, seniorModerator 4, administrator 5, owner 6. |
| `moderators/{uid}` | historická/kompatibilní moderátorská metadata | Klient smí načíst jen vlastní dokument. Nové rozhodování je založené na `accountRoles`. |
| `users/{uid}/legal/acceptance_{version}` | `termsVersion`, `privacyVersion`, `communityRulesVersion`, `ageConfirmed`, `acceptedAt`, `acceptedLanguage` | Neměnný důkaz souhlasu. Aktivní DEV používá `acceptance_2026_11_27` / verzi `2026-11-27`; základní Rules šablona zachovává starší `2026-07-25`. Rozhoduje konkrétní materializovaný profil. [Aktuální DEV podklad](../operations/REGISTRATION_GUARD_DEV_2026-12-18.md#dev-preparation-complete). |
| `accountDeletionRequests/{uid}` | `userId`, `email`, `requestedAt`, `retainUntil`, `status: pending` | V DEV žádost atomicky zakládá finalizeAccountDeletion po kontrole vlastních aktivních Shoutů; klient po reauth a serverovém potvrzení odstraňuje Auth. Existující žádost se nepřepisuje. Autoritativní retence se odvozuje z createTime +60 dní. Konečný purge nových DEV jobů je implementovaný. Nasazené DEV Rules od 7ab60c8 zakazují všechny klientské zápisy žádosti včetně rollbacku; vlastní čtení pro pokračování zůstává. Závěrečný UI/serverový průchod a úklid po cutoveru dokončené 5. listopadu. |

V [aktivním režimu přezdívek v DEV](../operations/NICKNAME_GUARD_INTEGRATION.md#dev-activation)
používá zrušení nedokončené registrace bez osobního profilu
[`setNickname` v režimu `cancel-registration`](../../functions/nickname_cancellation.js).
Server v jedné transakci vytvoří žádost `accountDeletionRequests/{uid}`
s dokladem `registrationCancellation: {schemaVersion: 1, profileAbsent: true, authCreatedAtMillis}`
a sedmidenní potvrzení `serverOperations` s akcí `cancelNicknameRegistration`.
U již schválené firmy před založením osobního profilu doklad obsahuje také
`businessProfileCreateTime` a `businessRoleCreateTime`. Čekající žádost firmy
přejde do stavu `cancelled`. Smazání Auth dokončí klient po opětovném ověření.

Doklad blokuje souběžné založení profilu. Opakování neprodlouží platnost
potvrzení ani 60denní lhůtu účtové žádosti. Doklad přebírají
[`accountDeletionJobs` verze 6](../../functions/registration_cancellation_job.js)
a navazující `accountPurgeJobs`. Tato cesta nemá rezervaci přezdívky a nepřevádí
starší úlohy verzí 1–5. Úklid zahrnuje i soukromé podkolekce bez rodičovského
profilu. Příjem vyžaduje soukromý údaj `registrationCancellationVersion: 1`.

Nasazená DEV vrstva [smazané veřejné identity](../plans/accounts/ACCOUNT_PUBLIC_IDENTITY_PLAN.md) přidává
serverový tvar publicProfiles přesně `{schemaVersion: 1, accountStatus: deleted}`,
bez původních veřejných polí. Klient jej nemůže vytvořit ani přepsat zpět.
SDK přístup k logu i nový following vztah tento marker odmítnou; starý vztah
lze odebrat. Je zapojená do živého workeru, Rules i klienta; původní lokální
prototyp je historická etapa, nikoli současný stav.
Přezdívka zůstává ve stejné nicknames rezervaci do serverového deadline žádosti
+60 dní; tento helper ji neuvolňuje a nepřidává do rezervace nová pole.
Tokenové URL vyžadují samostatnou revokaci, samotná SDK Rules je neodvolají.

[Serverová změna přezdívky](../../functions/nickname.js) vyžaduje
`nicknameAuthorityControl/current` v režimu `ready`. V DEV jsou přímé
klientské zápisy přezdívek uzavřené. V režimu `create` server založí oba
profily a rezervaci. Při `rename` v jedné transakci ověří a odstraní původní
rezervaci, vytvoří novou a upraví soukromý i veřejný profil. Po první změně
platí mezi změnami odstup 30 dní. [Pilot v DEV](../operations/NICKNAME_GUARD_INTEGRATION.md#dev-pilot)
ověřil i obsazené jméno a následné smazání účtu.

Zobrazená přezdívka má 3 až 24 znaků. Server odvozuje klíč převodem na malá
písmena podle Unicode 17. Verzi
`web-u17-v1` ukládá do `users.nicknameNormalizationVersion` a
`nicknames.normalizationVersion`. Klíč může po převodu obsahovat kombinující
znak a překročit 24 jednotek UTF-16. Úklid zachovává případnou
`reservationNormalizationVersion` i po smazání soukromého profilu.
Starší rezervace bez verze se při čtení automaticky nepřepisují.
Sedmidenní potvrzení `setNickname` váže výsledek a otisk požadavku na
konkrétní účet a profil. Neobsahuje tokeny ani kontaktní e-mail.

[Původní audit rezervací](../operations/NICKNAME_RESERVATION_AUTHORITY_2026-12-18.md)
a [místní návrh serverového převodu](../operations/NICKNAME_SERVER_LOCAL_2026-12-18.md)
předcházejí aktivaci. Změny avataru nadále upravují oba profily bez
přepisování historického obsahu.

## Business účet a provozovny

Tabulka níže popisuje DEV tok. Nasazené
[Business rozhodování](../MVP_SERVER_PLAN.md#moderation-business-dev-results) používá
revision žádosti, reviewedAt/reviewReason a resubmittedAt. Audit ve stejné
businessActivationAudits nese action approve/reject/suspend/reactivate/resubmit,
revision/operationId/reason a before/after obsahující jen status a revision.
Aktér zůstane pouze v již uklízeném administratorId; nevzniká další reviewedBy.
V serverOperations jsou pouze technické vazby a výsledek s původní 7denní
lhůtou. Callable reviewBusinessApplication a spravovaná Business Rules brána
jsou v DEV aktivní. [Převzetí dvou starších profilů](../plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#dev-result)
i [klientský pilot jedinečné identity](../plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#client-pilot-complete)
jsou v DEV dokončené. Produkční aktivace zůstává samostatná.

| Cesta | Důležitá pole | Význam |
|---|---|---|
| `businessApplications/{uid}` | `countryCode`, `registrationNumber`, `submittedCompanyName`, fakturační adresa, `initialLocationName`, adresa/země první provozovny, `initialLocation`, `initialLocationGeohash`, `initialLocationProviderPlaceId`, `contactEmail`, `status`, `revision`, `submittedAt`, `reviewedAt`, `reviewReason`, `resubmittedAt`, původní `activatedAt`, `activatedBy`, `activationMethod` | `pending_email` → `checking`; admin/owner serverem schválí/zamítne/pozastaví/reaktivuje, vlastník může opravit zamítnutou žádost. Oprava již aktivní oficiální identity nepřepisuje původní žádost. |
| `businessActivationAudits/{id}` | `applicationId`, `administratorId`, `action`, `revision`, `operationId`, `reason`, `before/after`, `createdAt`; u převzetí místo domyšleného admina `technicalActor` | Neměnný audit rozhodnutí a opravy identity. Nový technický adoption audit obsahuje skutečného Google/OAuth aktéra a hashe důkazů; původní schválení se nepřepisuje. |
| `businessProfiles/{uid}` | `displayName`, `officialName`, `registrationNumber`, `vatId`, `countryCode`, `registryAddress`, `billingCity`, `billingPostalCode`, `billingEmail`, `status`, časová pole, `identityBinding`, `identityProfileCreateTime`, případně `identityRevision`, `identityOperationId` | Spravovaný server vytváří roli/profil; vlastník smí měnit jen povolené kontaktní/zobrazované údaje. Admin/owner oprava oficiální identity je transakční a auditovaná, s kontrolou kolize a přesné inkarnace. `registryAddress` není právní ověření registru. |
| `businessIdentityClaims/{sha256}` | `schemaVersion: 1` nebo `2`, `userId`, `applicationCreateTime`, `authCreatedAt`, `createdAt`; pouze u v2 `adoption` | Soukromá jedinečná vazba země+normalizované číslo v projektu. Bez kopií názvu, adresy, registračního čísla nebo kontaktů; žádný přímý klientský přístup ani pro admina. Formát2 jen pro doložené legacy převzetí; běžné schválení vytváří v1. |
| `businessIdentityControl/current` | `schemaVersion: 1`, `mode`, `planDigest`, `sourceCommit`, `coverageAudited`, `coverageDigest`, technické časy | Soukromá přechodová brána. Active až po úplném auditu. Neobsahuje principal/e-mail operátora; návrat ji nemaže. |
| `businessProfiles/{uid}/locations/{locationId}` | `displayName`, `address`, `active`, `deleted`, `geocodingStatus`, `location`, `geohash`, `providerPlaceId`, `countryCode`, `createdAt`, `updatedAt` | Firmou zvolená provozovna/oblast působení, i samotné město. `geocodingStatus: verified` označuje vybraný mapový výsledek, ne serverové dokazování adresy. Pozastavení mění `active`, odstranění je soft-delete přes `deleted`. |
| `businessProfiles/{uid}/locations/{locationId}/entitlements/premium` | `schemaVersion: 1`, `userId`, `businessLocationId`, `active`, `revision`, `updatedAt`, `profileCreateTime`, `locationCreateTime` | Soukromý nárok konkrétní pobočky a profilu. Server kontroluje oba časy vytvoření. Vlastník Business účtu, administrátor a owner mohou při splnění podmínek načíst seznam poboček i jednotlivý nárok. Výpis nároků a přímé zápisy jsou zakázané. [Pilot v DEV](../plans/BUSINESS_BRANCH_PREMIUM.md#branch-pilot-complete). |
| `businessProfiles/{uid}/logoState/current` | `version`, `pending`, `cleanupAt` | Soukromý stav náhrady loga zahrnuje operaci, otisk, cesty, generace, termíny a fázi. Neobsahuje obrázek, e-mail ani token. [Provoz a ověření v DEV](../plans/BUSINESS_LOGO_RUNTIME_READINESS.md#dev-pilot-complete). |
| `businessProfiles/{uid}/logoState/quota` | `attempts` | Časy pokusů o náhradu loga. [Server](../../functions/business_logo.js) povolí nejvýše 10 za poslední hodinu. |

Při Business Shoutu musí `businessLocationId`, zobrazované jméno, bod a geohash
přesně odpovídat aktivní, nesmazané provozovně s vybranou mapovou polohou. Sídlo firmy nikdy
automaticky nenahrazuje první provozovnu.

Ruční schválení v administrátorském rozhraní používá deterministické ID první
pobočky `initial` a `activationMethod: manual_admin`. Atomicky zapíše
`accountRoles/{uid}` s rolí 2, aktivní Business profil, jedinečnou vazbu firmy, pobočku, stav žádosti a
`businessActivationAudits/{id}`. Vývojový nástroj používá
`activationMethod: manual_development` a audit nevytváří; není současnou
klientskou autoritou. Zamítnutí/pozastavení má vydaný DEV serverový průchod.
Produkční ruční kontrola a souhrnná brána zůstávají otevřené; registry nejsou v plánu.

Vazba `identityBinding` v profilu zůstává ve verzi 1. Soukromá rezervace
identity verze 2 přidává doklad `adoption` ve verzi 1. Zahrnuje projekt,
typ původu, otisky plánu, operace a důkazů, původní i základní otisk identity,
přesný `profileCreateTime` a skutečný okamžik `adoptedAt`.
Doklad nepřepisuje časy SDK a neumožňuje převzetí znovu
vytvořeného profilu. Přežije změnu klíče a odstranění původního auditu pro
ověření konečného purge, ale neprodlužuje původní účtovou retenci. Operace
adoptBusinessIdentity/correctBusinessIdentity mají ve stávajícím serverOperations
keyVersion1 a expiresAt=createdAt+7 dní; jejich opakování lhůtu neposouvá.

Prémium se v DEV spravuje ručně po pobočkách. Starší nárok
`businessProfiles/{uid}/entitlements/premium` se na pobočky automaticky
nepřenáší ani nenahrazuje chybějící pobočkový nárok.
[Platby a měsíční fakturace za vybrané pobočky](../plans/roadmap/BUSINESS_MONETIZATION.md)
zůstávají po MVP.

## Shout a konverzace

### `shouts/{shoutId}`

Nový Shout obsahuje `authorId`, `authorNickname`, `title`, `text`, `categories`,
`location` (GeoPoint), `geohash`, `createdAt`, `expiresAt`, `status`, pole avataru
a čítače `likesCount`, `dislikesCount`, `commentsCount` a `savesCount`.
Business Shout navíc nese `businessLocationId` a `businessAuthorFormat: branch`.
Hodnota `authorNickname` pak zachycuje zobrazovaný název vybrané pobočky.
[Geografické obohacení v DEV](../plans/GEOGRAPHY_DEV_ROLLOUT.md#dev-pilot-complete)
může doplnit mapu `geography` s verzí schématu, zemí, regionem, lokalitou,
poskytovatelem, identifikátorem místa a časem určení.

[Nadpis a text](../../functions/create_shout.js) musí být neprázdné a mají
nejvýše 60 a 220 znaků. Ukládají se jedna až dvě kategorie z nabídky
Událost, Dotaz, Nabídka, Pomoc, Ztráty a nálezy, Tip, Doprava, Diskuze,
Varování! a Ostatní. Emoji kategorií doplňuje klient.

[Pravidla nových publikací v DEV](../../functions/business_premium.js)
určují pevnou platnost 48 hodin. Pobočka s aktivním prémiem může zvolit
celkem 3 až 7 celých dní (`businessExtendedDuration`) a nezávisle na tom
propagaci. Ta nastaví společně `businessHighlighted` i `businessSpotlight`.
Chybějící příznak znamená vypnutou funkci. Starší Shouty si zachovávají
původní `expiresAt` i dříve povolené kombinace příznaků.

U Shoutů zapojených do archivu určuje `publicUntil` konec veřejné platnosti
při expiraci nebo dřívějším odstranění a `historyUntil` konec vlastní historie.
[Dotaz Mé shouty](../../functions/get_own_shouts.js) proto zohledňuje kromě
`status` také čas. Historie může zahrnovat stavy `active`, `expired` a `deleted`.

| Cesta pod Shoutem | Pole | Oprávnění a invarianta |
|---|---|---|
| `comments/{commentId}` | `authorId`, `authorNickname`, `text`, `createdAt`, `likesCount`, `dislikesCount`; volitelně `replyToCommentId`, `replyToNickname` | Vytvoření/smazání musí ve stejném batchi upravit `shouts.commentsCount`. |
| `comments/{commentId}/reactions/{uid}` | `type: like\|dislike`, `updatedAt`, nově `userId` | Vlastní reakce uživatele; změna musí atomicky upravit oba čítače komentáře. |
| `privateReplies/{replyId}` | `authorId`, `authorNickname`, `recipientId`, `recipientNickname`, `participants`, `text`, `createdAt`, `targetType`; volitelně `parentCommentId` | Čtou pouze oba účastníci. `participants` je dvojice autor/příjemce, ne veřejný chat. |
| `reactions/{uid}` | `type: like\|dislike`, `updatedAt`, nově `userId` | Jedna reakce uživatele na Shout; atomicky mění `likesCount`/`dislikesCount`. |
| `saves/{uid}` | `createdAt`, nově `userId` | Vlaječka vlastněná uživatelem; atomicky mění `savesCount`. |

Do `commentsCount` se počítají jen veřejné komentáře. Soukromá odpověď
čítač nezvyšuje. [Rules](../../firestore.rules) omezují přímé čtení na
způsobilého autora a příjemce po dobu dostupnosti vlákna. Role administrátora
sama přístup ke zprávě nedává. Při hlášení kontroluje server oprávnění
k jednotlivému archivnímu podkladu.

Čítače ve feedu se mění atomicky spolu se změnou odpovídajícího
podřízeného dokumentu. Skript `tools/reconcile_counters.mjs` umí vývojová data
srovnat pouze při vypnutém indexu bez udržované generace, s transakční kontrolou
a updateTime preconditions. [R6b ochrana Admin zápisů](../plans/feed/FEED_RUNTIME_PROPOSAL.md#r6b-results).

## Sociální vazby, blokace a nastavení

| Cesta | Pole | Význam |
|---|---|---|
| `users/{uid}/following/{targetUid}` | `targetUserId`, `createdAt` | Uživatel sleduje veřejný profil. ID pole i dokumentu se musí shodovat; vlastní účet nelze sledovat. |
| `users/{uid}/blocked/{targetUid}` | `createdAt`, u nových vazeb `targetUserId` | Blokace cílového účtu. Feed jeho obsah odfiltruje a klient zruší sledování. |
| `users/{uid}/settings/notifications` | booleany `replies`, `reactions`, `privateReplies`, `followedProfiles`, `nearbyShouts` | Preference kategorií. První tři dnes ovlivňují in-app zápisy, poslední dvě čekají na serverový fan-out. |

Uložený Shout není kopie v profilu; vlastnictví je v `shouts/{id}/saves/{uid}`.
Seznam vlastníků proto nelze klientem vypsat, ale uživatel smí načíst svůj
konkrétní save.

## Oznámení

Cesta je `users/{recipientUid}/notifications/{notificationId}`. Společná pole:

- `kind`, `actorId`, `actorNickname`;
- `targetShoutId` pro otevření cíle, pokud jej neodstranil úklid účtu;
- `eventCount`, `createdAt`, `readAt`;
- podle druhu `reactionType`, `targetCommentId`, `parentCommentId` nebo
  `targetPrivateReplyId`.

| Druh | Stabilní ID série |
|---|---|
| reakce na Shout | `reaction_{like|dislike}_{shoutId}` |
| komentáře pod Shoutem | `comment_{shoutId}` |
| odpovědi na komentáře | `reply_{shoutId}` |
| soukromé odpovědi | `privateReply_{shoutId}` |
| reakce na komentář | `commentReaction_{like|dislike}_{shoutId}_{commentId}` |

První událost vytvoří `eventCount: 1`. Další událost stejné série provede merge,
zvýší počet, uloží posledního aktéra a čas a vrátí `readAt` na `null`. Oznámení
vzniká ve stejné transakci/batchi jako zdrojová akce a vlastní akce uživatele ho
nevytváří. Příjemce smí měnit pouze `readAt`.

Při [serverovém i přímém zápisu](../plans/MVP_21_LEGAL_REVIEW.md#notification-title-privacy)
se v žádné z pěti sérií neukládá název Shoutu. Pole `targetTitle` ve starém
souhrnu se při další události odstraní v téže transakci. Při opakování
již potvrzené akce se souhrn nemění. Starší dokumenty mohou toto pole stále
obsahovat. [Kontrola DEV dne 28. 12. 2026](../plans/MVP_21_LEGAL_REVIEW.md#notification-cleanup-dev)
po jednorázovém úklidu potvrdila, že žádné z pěti oznámení pole neobsahuje.
Klient ho pro zobrazení ani pro otevření cíle nepoužívá.

## Rate limiting

V `rateLimits/{uid}/actions/{action}` drží základní čítače `shout`, `comment`,
`privateReply`, `report`, `interaction` a `delete` pole `lastAt`, `lastEventId`,
`windowStartedAt` a `count`. Zápis čítače a příslušné akce probíhá atomicky.

- Pro běžný účet řídí publikování `shout`. Platí nejvýše 50 Shoutů v okně
  24 hodin od začátku čítání a odstup alespoň 2 minut.
- V [pobočkovém režimu DEV](../plans/BUSINESS_BRANCH_PUBLICATION_LIMITS.md#functional-pilot-complete)
  má každá pobočka stejné limity samostatně. Souhrnný `shout` se dál zapisuje,
  ale publikace jedné pobočky nevyčerpá kvótu druhé. Privátní
  [`shout_branch_{hash}`](../../functions/business_branch_publication_limits.js)
  přidává `schemaVersion`, `mode`, `userId`, `businessLocationId`,
  `profileCreateTime` a `locationCreateTime`. Klíč váže konkrétní profil a pobočku.
- Firma sdílí [dvě místa pro současné propagace](../plans/BUSINESS_PROMO_LIMIT.md).
  Zvýraznění a okénko téhož Shoutu spotřebují jedno místo. Samotné
  prodloužení platnosti místo neobsadí.

Limity serverových publikací vynucuje [`createShout`](../../functions/create_shout.js).
Funkce `validRateLimitWrite` a `consumedRate` v Rules se vztahují na povolené
přímé klientské zápisy. [Přehled uživatelských toků](PRODUCT_FLOWS.md).

## Hlášení, moderace a audit

| Kolekce | Účel |
|---|---|
| `reports` | Hlášení Shoutu s odkazem na cíl, důvodem a stavem zpracování. |
| `commentReports` | Hlášení komentáře. |
| `privateReplyReports` | Prioritní hlášení soukromé odpovědi, které smí založit její příjemce. |
| `accountReports` | Jedno otevřené hlášení cílového účtu na dvojici reporter–target. |
| `bugReports` | Popis chyby, stav a 60denní retence; volitelná metadata screenshotu. |
| `moderationClearances` | Audit uzavření reportu bez postihu. |
| `moderationCases/{targetHash}` a podkolekce `members` | Soukromá projekce případů, počty čekajících hlášení a podklady pro filtrování. |
| `moderationQueueControl/current` a `moderationCaseDecisions/{operationId}` | Řízení fronty a bezpečné pokračování rozhodnutí nad konkrétním případem. |
| `sanctions` | Neměnný záznam warning/contentRestriction/accountBan včetně zdroje a snapshotu. |
| `warnings` | Aktivní odvozený záznam upozornění uživatele. |
| `contentRestrictions/{uid}` | Aktivní časově omezený zákaz tvorby obsahu. |
| `bans/{uid}` | Aktivní dočasný nebo trvalý zákaz účtu. |
| `sanctionRevocations/{sanctionId}` | Neměnný audit zrušení postihu a důvodu. |
| `clientErrorLogs` | Technická chyba klienta. [Místní úprava zápisu](#diagnostic-writes-jan2) je bez nasazení. [Pravidla v DEV](../operations/WEB_ENVIRONMENTS.md#technical-logs-dev) ponechávají vytvoření s kvótou a zakazují přímé čtení. [Server](../../functions/technical_logs.js) vydá roli 5–6 po potvrzení auditu jen `createdAtMs`, `expiresAtMs`, povolenou akci a kód. Platí dřívější z `expiresAt` a `createdAt + 60 dní`. |
| `technicalLogAccessAudits` | Neměnný záznam otevření. Serverová verze 1 obsahuje `schemaVersion`, `userId`, `role`, `action`, `profileCreateTime`, `roleUpdateTime`, `createdAt` a `expiresAt`. Klíč vychází z akce, účtu a ID otevření. Opakování a stránky sdílejí stejný audit. Klient nesmí zapisovat. Čtení metadat vyžaduje způsobilou roli 5–6, platnost a stáří pod 60 dní. |

Jde o [místního kandidáta](../operations/WEB_REGRESSION_2026-12-13.md#moderation-repair-dec30).
[Předchozí stav](../operations/WEB_REGRESSION_2026-12-13.md#technical-log-review-dec30) zůstává v DEV beze změny.
Pole `expiresAt` samo nepotvrzuje fyzický výmaz.
[Aktivace TTL](../BACKLOG.md#bl-048) zůstává samostatným krokem.

[Interní moderace](INTERNAL_MODERATION.md) popisuje stavy a oprávnění.
[Fronta v DEV](../plans/MODERATION_QUEUE_COMPLETENESS.md#dev-pilot-complete)
nabízí globální přehled s filtry. Samotné zobrazení případu ve frontě
neopravňuje k otevření podkladu ani k rozhodnutí mimo přidělený rozsah.

[`createContentReport`](../../functions/create_content_report.js) zachovává ID
`{reporterUid}_{shoutId}` nebo `{reporterUid}_{shoutId}_{childId}`.
Hlášení začíná stavem `open`. Soukromou odpověď smí nahlásit jen příjemce
a takové hlášení má prioritu `high`. Při aktivním čtení z archivu
[server](../../functions/content_lifecycle.js) ověří autorství a vazbu na
rodiče, doplní `contentArchiveKey` a `shoutArchiveKey` a vynechá kopii
soukromého textu. Starší hlášení mohou obsahovat původní snímek.

Hlášení, čítač `report` a technické potvrzení vznikají v jedné transakci.
Potvrzení odkazuje na případ a nese otisk vstupu bez důvodu nebo soukromého
textu. Opakování případ znovu neotevře. Existující `clearance` brání novému
hlášení. Původní živé ověření tří typů hlášení z 29. října 2026
předcházelo dnešnímu archivu.

<a id="diagnostic-writes-jan2"></a>

### Technické chyby při publikaci · místní návrh z 2. 1. 2027

Nový [klient](../../lib/limited_writes.dart) ověří původního uživatele
a zapisuje `userId`, serverový čas, expiraci za 60 dní a jen
[povolené hodnoty](../../lib/technical_log_policy.dart) akce
(`publish_shout` nebo `unknown`) a kódu (24 známých kódů nebo `unknown`).
Pole `message` má kvůli kompatibilitě hodnotu prázdného řetězce.
[Kandidát Rules](../../firestore.rules) kontroluje navíc tvar ID
automaticky vytvořeného klientem (20 písmen ASCII či číslic).
Rezervace `clientError` a zápis zůstávají v jedné transakci, limit 120 za
hodinu s odstupem jedné sekundy a tolerance času expirace se nemění.
[Kontrola shody](../../tools/rules/limited_writes.integration.test.mjs)
porovnává slovník aplikace, pravidel a serverového čtení.

**Přechod.** Nová aplikace vyhoví i dosavadnímu formátu. Po ověření
klienta vydat úzkou změnu pravidel proti správné variantě prostředí.
Starší klient s neprázdnou zprávou při přísnějších pravidlech přijde
o zápis této diagnostiky. Odmítnutí nezmění výsledek publikace ani
nespotřebuje kvótu. Při návratu klienta ponechat zákaz volného textu
a ověřit, že selhání diagnostiky nezakryje chybu uživatele.
Nepřepisovat historické záznamy. Jejich přístup, retenci a možný dřívější
dopad řeší [provozní postup](../operations/SETUP_AND_OPERATIONS.md#maintenance-incident-jan2).

## Indexy, TTL a Storage

Základní [`firestore.indexes.json`](../../firestore.indexes.json) zahrnuje mimo jiné

- aktivní Shouty podle `status + createdAt`;
- regionální pracovní fronty podle `status + geography.countryCode + createdAt`
  a `status + geography.subdivisionCode + createdAt`;
- collection-group index komentářů podle `authorId`;
- TTL pole `expiresAt` pro technické logy a audity přístupů.

Obrázek k `bugReports/{reportId}` má cestu `bugReports/{uid}/{reportId}/screenshot`
ve Storage. Povolené typy jsou JPEG, PNG a WebP, maximum 2 MiB.
[Místní varianta](../operations/FIREBASE_STORAGE_SETUP.md#bug-report-retention)
uzavírá přímé čtení textů a cizích příloh. Server prochází nejvýše
50 dokumentů na stránku, po vynechání neplatných může být stránka prázdná
i s pokračováním. Přerušená údržba uchovává soukromé kurzory v
`maintenanceState/bugReportCleanup` do dokončení průchodu.

## Konečný úklid smazaného účtu

Soukromý `accountPurgeJobs/{hash}` váže průběh na projekt, UID a původní
serverové createTime žádosti. Obsahuje původní 60denní termín, fázi/kurzor,
zásobník potomků, verzi, lease a případnou cestu/generaci souboru čekajícího
na odstranění. Vzniká atomicky jen pro nově aktivované primární joby;
historické žádosti se nemigrují. Protokol a pořadí viz
[ACCOUNT_RETENTION_PURGE_PLAN](../plans/accounts/ACCOUNT_RETENTION_PURGE_PLAN.md).

Nové archivní kořeny mají `subjectUserIds`, `sourceShoutId` a případně
`replyToCommentId`; archivní kopie reakcí mají `actorId` a `retentionOwnerId`.
Blokace v `users/{uid}/blocked/{targetUid}` nově zapisují také `targetUserId`
shodné s ID dokumentu. To umožňuje cílený úklid příchozích vazeb.

Po purge zůstává veřejný profil pouze `{schemaVersion: 1, accountStatus:
'deleted'}`. Shout s cizími potomky zachová jen `{schemaVersion: 1, status:
'deleted', contentPurged: true}`; bez cizích potomků se odstraní i kořen.
Dočasný `authorId` při zmrazení slouží pouze dokončení vlastnického průchodu.

<a id="připravený-společný-archiv-obsahu"></a>

## Společný archiv obsahu v DEV

[Společný archiv prošel pilotem v DEV](../plans/accounts/ARCHIVE_LEGACY_DEV_ASSESSMENT.md#archive-dev-pilot-results).
`contentLifecycleThreads/{shoutId}` váže původní Shout a konec veřejné
platnosti, dalších 7 dní vlastní historie a 60 dní neveřejného archivu.
Dřívější závazný termín účtu má přednost. Hlášení lhůtu neprodlouží.
`contentLifecycleArchive/{hash}` váže tělo Shoutu, veřejného komentáře nebo
soukromé odpovědi na zdrojovou cestu a vlastníky. Klient nemůže archiv číst
ani měnit přímo.

[Serverové dohledání](../../functions/archive_identity_reader.js) umožňuje
pouze administrátorovi a ownerovi vyhledat podle přesného ověřeného kontaktu
účty a otevřít uchované veřejné Shouty a jejich komentáře. Nezpřístupňuje
soukromé konverzace. Moderace soukromé odpovědi vyžaduje konkrétní hlášení.
[`archiveIdentityAccounts`, `archiveIdentityCurrent` a `archiveIdentityBindings`](../../functions/archive_identity.js)
vážou doložený kontakt na konkrétní účet a profil bez kopie surového kontaktu.
Přístupy eviduje `archiveIdentityAccess/{uid}/accessAudits/{requestId}`.

`captureMode: atomic-write` označuje kopii v transakci vytvoření obsahu.
Hodnota `transition` označuje pozdější převzetí existujícího zdroje.
Povinné jsou původní časy SDK `sourceCreateTime` a `sourceUpdateTime`,
otisk `migrationDigest` a skutečný okamžik archivace `archivedAt`.
Původní `createdAt` obsahu se nepřepisuje. Tyto údaje zůstávají uvnitř
hlavičky a kopie a podléhají stejnému úklidu.
[Ochrany a omezení zdrojového převzetí](../MVP_SERVER_PLAN.md#content-lifecycle-source-adoption).

`legacyEvidenceBinding` na převedeném starším obsahovém hlášení obsahuje pouze
schemaVersion=1, digest převodu a jeho původní SDK reportCreateTime. Vazba na
sdílené tělo/rodiče používá dosavadní contentArchiveKey/shoutArchiveKey; původní
verze se dále ověřují přesnými SDK časy, soukromá zpráva i příjemcem a při
převodu shodou původního hlášeného textu. Samotná vazba nezakládá
nové přístupové právo ani delší retenci.
[Přechod hlášení a omezení důkazů](../MVP_SERVER_PLAN.md#content-lifecycle-report-adoption).

Převzetí starých kopií v `accountContentArchive` přidává pouze
lifecycleAccountBinding (schemaVersion, migrationDigest, archiveCreateTime,
threadCreateTime, parentCreateTime a parentCreatedAt), ordinaryRetainUntil a
contentExpired. parentCreatedAt je původní aplikační createdAt rodiče;
ostatní tři časy bindingu jsou skutečné SDK inkarnace. Zde nevzniká společná
kopie těla ani contentArchiveKey. Původní
sourceCreateTime/sourceUpdateTime, archivedAt, účastníci a účtový job zůstávají.
Termín je minimum původního účtového a prokázaného běžného konce; SDK identita
se kontroluje při čtení i úklidu. Nejde o důkaz původního hlášeného těla.
[Stav a omezení přechodu](../MVP_SERVER_PLAN.md#content-lifecycle-account-adoption).

## Co je zdroj pravdy

Prostorová vrstva používá soukromé `feedIndexControl/current`,
`feedIndexGenerations/{generation}` a `feedIndexMaintenance`. Schéma instalace,
provozních úloh, indexů a aktuální stav přepínačů jsou v
[plánu zapojení](../plans/feed/FEED_INSTALLATION_AND_ROLLOUT.md), skutečné
nasazení v [PROJECT_STATUS](../PROJECT_STATUS.md). Soukromé řízení a metadata
nečte/nepřepisuje klient; veřejné projekce mají vlastní konkrétní Rules.

Při rozporu ověřte konkrétní prostředí a cestu zápisu.

1. Přímý přístup klienta určují nasazené Firestore a Storage Rules. Základní
   šablony v repozitáři mohou mít přepínače vypnuté.
2. U serverových operací ověřte kontroly ve [Functions](../../functions/),
   včetně transakcí, aktivních přepínačů a vazeb na úklid.
3. Pro podobu dat v aplikaci rozhodují [klientské modely a volání](../../lib/).
   Plány a [priority](../TODO.md) samy nedokládají nasazení.
