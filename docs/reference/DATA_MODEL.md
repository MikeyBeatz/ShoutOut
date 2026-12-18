# Datový model Firestore

**Společná rozhodnutí – kontrakt a DEV zapojení:**
[kontrakt a výsledky](../MVP_SERVER_PLAN.md#moderation-basic-local-results).
decideContentReports používá stávající reports/commentReports/privateReplyReports
a moderationClearances, bez nové kolekce. Technická sedmidenní receipt nese
kanonická reportIds, targetType/shoutId/targetId, authorId, fingerprint,
requiredRoleLevel a result(decision,count), bez obsahu/poznámky. Dokončení
doplňuje resolvedBy/decisionOperationId; předání escalationOperationId
vedle dosavadních escalatedBy/escalatedAt. Konečný účtový purge odstraňuje
vazby resolvedBy/escalatedBy po původní retenční lhůtě. Callable, klientské
zapojení i úklid jsou [nasazené v DEV](../MVP_SERVER_PLAN.md#moderation-basic-dev-results);
pilot je [ověřený a uklizený](../MVP_SERVER_PLAN.md#moderation-basic-dev-complete),
technická potvrzení zachovávají původních 7 dní. Vydané Rules se tím neměnily.

Soukromá moderace má [uzavřený DEV přechod včetně Rules a pilotu](../MVP_SERVER_PLAN.md#moderation-private-dev-complete).
removeReportedPrivateReply atomicky odstraní jeden živý kořen zprávy a doplní
do původního privateReplyReports dokumentu status resolved, resolution
contentRemoved, resolvedAt, resolvedBy, decisionOperationId a případnou
moderatorNote do 500 znaků. Snapshot textu/důvodu a původní identity se
nepřepisuje. Technické serverOperations potvrzení nese pouze UID aktéra,
reportId/shoutId/privateReplyId, requiredRoleLevel, fingerprint, výsledek
removed: true a standardní sedmidenní createdAt/keyVersion/expiresAt.
Text ani poznámka se do potvrzení nekopírují; replay znovu ověřuje aktuální
roli a rozsah. Nová auditní pole nepovolují klientský zápis; managed přímý
delete/contentRemoved je v DEV uzavřený. Ostatní rozhodnutí se tím nemění.

Serverová callable `createShout` používá `serverOperations/{hash}`
pro idempotenci: `userId`, `action: createShout`, `fingerprint`, `shoutId`,
`createdAt`. Hash ID je odvozen z UID a klíče požadavku. Záznam vzniká atomicky
se Shoutem a existujícím `rateLimits/{uid}/actions/shout`; klient k němu nemá
oprávnění. Neuchovává původní text ani přesné souřadnice. Callable je nasazená
pouze ve vývoji; timed potvrzení mají dokončený sedmidenní protokol a denní DEV úklid.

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

Lokální serverová logika `toggleShoutReactionOperation` připravuje akci
`toggleShoutReaction`. Její `serverOperations/{hash}` obsahuje `userId`, `action`,
`fingerprint`, `shoutId`, `result: {type, likes, dislikes}` a `createdAt`. Typ
výsledku může být `null` při odebrání reakce. Hash odděluje UID, název akce a
klíč požadavku. Receipt vrací historický výsledek, nikoli aktuální snapshot po
dalších reakcích. Samotný záznam reakce zachovává `type` a `updatedAt` pod
`shouts/{id}/reactions/{uid}` a sdílený `rateLimits/{uid}/actions/interaction`.
Operace je nasazená jako callable pouze ve vývoji. Volitelné vstupní
`expectedUserId` pouze porovnává očekávaný účet s Auth; neurčuje identitu autora
ani cestu zápisu. Neshoda se odmítne ještě před přístupem k databázi.

Lokálně připravená `toggleCommentReaction` používá samostatný action namespace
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

Lokálně připravená `toggleShoutSaveOperation` používá namespace
`toggleShoutSave` a receipt s `userId`, `action`, `fingerprint`, `shoutId`,
`result: {saved, count}` a `createdAt`. Nevkládá text, polohu ani přezdívky.
Uložení zůstává v `shouts/{id}/saves/{uid}` s `createdAt`; odebrání
dokument odstraní. V jediné transakci se změní záložka, `savesCount`, sdílený
limit `interaction` a receipt; ostatní čítače i obsah Shoutu zůstávají stejné.
Replay vrací historický výsledek, nikoli aktuální stav záložky. Budoucí klient
musí zobrazovat realtime data. Callable i klient jsou nasazené ve vývoji;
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

### Retence potvrzení operací – ověřený problém a další návrh

Potvrzení se zatím automaticky nemažou. Lokální emulatorová zkouška
30. října doložila, že prosté odstranění receipt a opakování téhož
`toggleShoutSave` znovu přepne záložku (1 → 0). Není to současný výpadek
idempotence při zachovaném receipt, ale překážka zavedení samotného TTL/úklidu.

Před úklidem je potřeba zavést časově omezené identifikátory požadavků,
odmítat prošlé pokusy před mutací i po smazání receipt a bezpečně ukončit
přijímání starého formátu bez časového omezení. Návrh musí řešit nesprávný
čas zařízení, souběh, přepnutí účtu, přerušený rollout a zachování původního
potvrzení během platného okna. Klient nesmí nejistý prošlý pokus automaticky
změnit na novou akci. Vlastník 30. října schválil délku okna 7 dní;
omezení i denní dávkový úklid jsou nasazené a ověřené ve vývoji. Dosavadních 60 dní po smazání účtu
se tím nemění. Produkční změna retence vyžaduje odpovídající rozhodnutí.

První lokálně připravená kompatibilní vrstva používá `operation_retention.js`
ve všech osmi operacích. Klíč `op1_<epoch seconds>_<32 hex>` nesmí být z
budoucnosti ani poprvé proveden po sedmi dnech. Receipt dostává `keyVersion: 1`
a `expiresAt` přesně sedm dní od skutečného serverového `createdAt`.
Platný replay se potvrzuje podle tohoto serverového deadline; po něm server
vrací `operation-expired`, i když fyzický úklid ještě neproběhl. Po úklidu
je stejný starý klíč také odmítnutý, takže se akce znovu neprovede.

První kompatibilní fáze `079d053` měla `legacyOperationKeysAccepted: true`,
zachovávala dosavadní klienty a jejich receipt nedostávaly deadline ani se
automaticky nemazaly. Po živém ověření osmi cest ji ve vývoji nahradil
cutover `9b748d7` s `false` a samostatně nasazeným denním dávkovým úklidem.

Lokálně připravený `TimedOperationGateway` navazuje původní logický klíč
klienta na neměnný `op1` payload. Epochu odvozuje z `IdTokenResult.issuedAtTime`
(bez force refresh), nikoli z hodin zařízení; nonce má 128 náhodných bitů.
Používá jej všech osm serverových cest. Metadata ani tokeny se do payloadu
neukládají, pouze výsledný klíč a `expectedUserId`; identity Auth zůstává
autoritativní. Volitelnou očekávanou identitu nově přijímají i tři publikační
endpointy a odmítnou přepnutí účtu ještě před přístupem do databáze.

Vazba původního logického klíče na payload přetrvává v paměti této relace
i po potvrzení, aby případný pozdější retry po UI chybě nezaložil novou akci.
Souběžná odeslání se slučují, změna payloadu pod stejným klíčem se odmítne.
Prošlý pokus automaticky nevygeneruje nový klíč; rozhraní v sedmi jazycích
vyzve k obnovení aplikace a kontrole skutečného výsledku. Reload tyto vazby
nezachová; klientské klíče se zatím neukládají trvale. Ve vývoji jsou Functions
i web nasazené a oba účty ověřily nové klíče. Přechod už skončil: starý klient
musí aplikaci obnovit, nové legacy požadavky server odmítá.
[Přesný stav](../operations/TESTING.md#retention-rollout).

Nasazená navazující větev přepíná `legacyOperationKeysAccepted` na `false`:
nové legacy požadavky odmítá, existující receipt dovolí přehrát jen uvnitř
jejich původního sedmidenního okna. Dávkový úklid smí běžet až po tomto cutoveru.
`maintenanceState/operationReceiptCleanup` je neveřejný technický checkpoint
pro datum/ID posledního prohlédnutého receipt a souhrnné počty; neobsahuje
obsah, tokeny ani přezdívky. Chrání jej výchozí zákaz přístupu klientů v Rules.
Při souběhu používá updateTime precondition, na konci průchodu kurzor resetuje.
Mazání receipt také používá updateTime precondition a odmítne neznámé či
poškozené retenční údaje. Cutover i plánovač jsou ve vývoji nasazené a živě
ověřené: první běh odstranil jeden prošlý testovací receipt, opakování žádný;
všech 14 platných zůstalo beze změny. Po úklidu se nesmí znovu povolit nové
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

V DEV nasazená v5 přidává fázi actor-reactions mezi shouts a private,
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

Tento dokument je katalog dat současné aplikace. Popisuje význam dokumentů,
vlastnictví a vazby potřebné pro rekonstrukci. Přesný povolený seznam polí,
typy, délky a autorizační podmínky jsou vždy závazně definované v
`firestore.rules`; modely a zápisy klienta jsou v `lib/`.

## Konvence

- `uid` je Firebase Authentication UID a je kanonickým identifikátorem účtu.
- Bezpečnostně významné časy určuje server. Klient používá
  `FieldValue.serverTimestamp()` a Rules je porovnávají s `request.time`;
  Admin SDK operace používají `Timestamp` ze serverových hodin.
- Firestore `GeoPoint` je níže označen jako `latlng` a čas jako `timestamp`.
- Veřejné souřadnice mají sedmimístný geohash. Běžný účet ukládá zaokrouhlenou
  polohu, Business účet přesnou ověřenou polohu provozovny.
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
| `users/{uid}` | `nickname`, `nicknameLower`, `createdAt`, `emailVerified`, `language`, `themeMode`, `showOnboardingHelp`, `avatarId`, `avatarBackgroundStart`, `avatarBackgroundEnd`, `avatarGradientDirection`, volitelně `businessLogoPath`, `businessLogoVersion`, `feedMaximumDistanceKm` | Soukromý profil a preference vlastníka. Nová vzdálenost je integer z 1/3/5/10/20/50, chybějící znamená50; nemá veřejnou kopii. [Kontrakt a stav přechodu](../operations/FEED_DISTANCE_SETTINGS_2026-12-06.md). Profil vzniká až po ověření e-mailu a přijetí právních dokumentů. Logo smí přidat pouze aktivní Business účet. |
| `publicProfiles/{uid}` | `nickname`, avatarová pole, volitelné `publicRole`, `businessLogoPath`, `businessLogoVersion` | Minimální veřejná identita. Karty Shoutů a komentářů ji sledují realtime; důvěryhodné nástroje synchronizují veřejnou roli, zatímco klient ji nesmí měnit. |
| Storage `businessLogos/{uid}/logo-{version}.png` | PNG do 2 MiB | Veřejné logo Business účtu dostupné přihlášeným uživatelům; zapisovat a mazat ho smí pouze vlastník s aktivní Business rolí. |
| `nicknames/{nicknameLower}` | `uid`, `nickname`, `nicknameLower`, `createdAt` | Globální rezervace přezdívky. ID je normalizovaná přezdívka; změna probíhá transakcí společně s oběma profily. |
| `accountRoles/{uid}` | `role`, `level` a podle role moderátorský rozsah | Důvěryhodně přidělená role. Úrovně: user 1, business 2, moderator 3, seniorModerator 4, administrator 5, owner 6. |
| `moderators/{uid}` | historická/kompatibilní moderátorská metadata | Klient smí načíst jen vlastní dokument. Nové rozhodování je založené na `accountRoles`. |
| `users/{uid}/legal/acceptance_{version}` | `termsVersion`, `privacyVersion`, `communityRulesVersion`, `ageConfirmed`, `acceptedAt`, `acceptedLanguage` | Neměnný důkaz souhlasu. Aktivní DEV používá `acceptance_2026_11_27` / verzi `2026-11-27`; základní Rules šablona zachovává starší `2026-07-25`. Rozhoduje konkrétní materializovaný profil. [Aktuální DEV podklad](../operations/REGISTRATION_GUARD_DEV_2026-12-18.md#dev-preparation-complete). |
| `accountDeletionRequests/{uid}` | `userId`, `email`, `requestedAt`, `retainUntil`, `status: pending` | V DEV žádost atomicky zakládá finalizeAccountDeletion po kontrole vlastních aktivních Shoutů; klient po reauth a serverovém potvrzení odstraňuje Auth. Existující žádost se nepřepisuje. Autoritativní retence se odvozuje z createTime +60 dní. Konečný purge nových DEV jobů je implementovaný. Nasazené DEV Rules od 7ab60c8 zakazují všechny klientské zápisy žádosti včetně rollbacku; vlastní čtení pro pokračování zůstává. Závěrečný UI/serverový průchod a úklid po cutoveru dokončené 5. listopadu. |

Místně připravené zrušení nedokončené registrace přidává serverový
`registrationCancellation: {schemaVersion:1, profileAbsent:true, authCreatedAtMillis}`.
U známé schválené firmy před osobním profilem obsahuje také systémové
`businessProfileCreateTime/businessRoleCreateTime`, zachycené před požadavkem.
Stejný explicitní doklad je v interním `accountDeletionJobs` verze6 a jeho
`accountPurgeJobs` checkpointu. Verze6 nemá rezervaci přezdívky a nepřevádí
staré joby1–5. Sdílí původní60d termín od systémového vzniku požadavku;
technický receipt nadále7d. Dvoupoložkový veřejný tombstone není osobní profil.
Purge stále projde soukromé potomky i při neexistujícím rodičovském dokumentu.
Klientská tvorba dokladu je zakázaná. Tato nová větev zatím není nasazená.
Nový příjem vyžaduje také soukromý control údaj
`registrationCancellationVersion:1`, který potvrzuje připravené kompatibilní
workery. Jeho výchozí nepřítomnost neodstavuje úklid již přijatých požadavků.

Nasazená DEV vrstva [smazané veřejné identity](../plans/accounts/ACCOUNT_PUBLIC_IDENTITY_PLAN.md) přidává
serverový tvar publicProfiles přesně `{schemaVersion: 1, accountStatus: deleted}`,
bez původních veřejných polí. Klient jej nemůže vytvořit ani přepsat zpět.
SDK přístup k logu i nový following vztah tento marker odmítnou; starý vztah
lze odebrat. Je zapojená do živého workeru, Rules i klienta; původní lokální
prototyp je historická etapa, nikoli současný stav.
Přezdívka zůstává ve stejné nicknames rezervaci do serverového deadline žádosti
+60 dní; tento helper ji neuvolňuje a nepřidává do rezervace nová pole.
Tokenové URL vyžadují samostatnou revokaci, samotná SDK Rules je neodvolají.

Změna přezdívky musí atomicky odstranit starou rezervaci, vytvořit novou a
aktualizovat soukromý i veřejný profil. Avatar se obdobně zapisuje do obou
profilů, aby se bez přepisování historie změnil všude, kde se autor zobrazuje.
Normalizovaný klíč odpovídá klientskému Unicode převodu na malá písmena.
[Audit18.12.](../operations/NICKNAME_RESERVATION_AUTHORITY_2026-12-18.md) rozlišuje
dosavadní klientský kontrakt od skutečného vynucení: atomické uvolnění má místní
Rules opravu, přesná vazba Unicode klíče ještě potřebuje serverové uzavření.
Živá data se neopravovala a nové Rules nebyly nasazené.

[Místní serverový kandidát](../operations/NICKNAME_SERVER_LOCAL_2026-12-18.md)
přidává pouze za vypnutou volbou `users.nicknameNormalizationVersion` a
`nicknames.normalizationVersion` = `web-u17-v1`. Klíč určuje serverový Unicode17
lowercase; na rozdíl od zobrazeného jména může obsahovat kombinující znak a být
delší než24 UTF-16 jednotek. Maskovací/purge checkpoint nese případnou
`reservationNormalizationVersion` společně s klíčem, i po smazání profilu.
Legacy záznamy bez verze se neodhadují ani nepřepisují. Neveřejný technický
`nicknameAuthorityControl/current` není klientsky přístupný a jeho zachování
drží přímé writery uzavřené při kompatibilním návratu; živě zatím nevznikl.
`serverOperations` akce `setNickname` má stávající7d retenci, fingerprint,
inkarnaci Auth/profilu a výsledek; neukládá tokeny ani kontaktní e-mail.
Navazující vypnutý režim `cancel-registration` používá ve stejné kolekci akci
`cancelNicknameRegistration`: hash UID/akce/čas vzniku Auth, `userId`,
`authCreatedAtMillis`, `createdAt`, `expiresAt`, `keyVersion:1` a potvrzený
výsledek. Záznam je zároveň transakční překážkou vytvoření profilu. Opakování
ani nové op1 neprodlouží původních7 dní; tentýž úklid technických potvrzení ho
odstraní. Nejde o nový běžný účtový retenční požadavek ani kopii právního souhlasu.

## Business účet a provozovny

Tabulka níže popisuje DEV tok. Nasazené
[Business rozhodování](../MVP_SERVER_PLAN.md#moderation-business-dev-results) používá
revision žádosti, reviewedAt/reviewReason a resubmittedAt. Audit ve stejné
businessActivationAudits nese action approve/reject/suspend/reactivate/resubmit,
revision/operationId/reason a before/after obsahující jen status a revision.
Aktér zůstane pouze v již uklízeném administratorId; nevzniká další reviewedBy.
V serverOperations jsou pouze technické vazby a výsledek s původní 7denní
lhůtou. Callable reviewBusinessApplication a spravovaná Business Rules brána
jsou v DEV aktivní. Od13.12. je aktivní také [identitní brána a auditované
převzetí dvou legacy profilů](../plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#dev-result);
celý klientský identitní pilot a produkční aktivace zůstávají otevřené.

| Cesta | Důležitá pole | Význam |
|---|---|---|
| `businessApplications/{uid}` | `countryCode`, `registrationNumber`, `submittedCompanyName`, fakturační adresa, `initialLocationName`, adresa/země první provozovny, `initialLocation`, `initialLocationGeohash`, `initialLocationProviderPlaceId`, `contactEmail`, `status`, `revision`, `submittedAt`, `reviewedAt`, `reviewReason`, `resubmittedAt`, původní `activatedAt`, `activatedBy`, `activationMethod` | `pending_email` → `checking`; admin/owner serverem schválí/zamítne/pozastaví/reaktivuje, vlastník může opravit zamítnutou žádost. Oprava již aktivní oficiální identity nepřepisuje původní žádost. |
| `businessActivationAudits/{id}` | `applicationId`, `administratorId`, `action`, `revision`, `operationId`, `reason`, `before/after`, `createdAt`; u převzetí místo domyšleného admina `technicalActor` | Neměnný audit rozhodnutí a opravy identity. Nový technický adoption audit obsahuje skutečného Google/OAuth aktéra a hashe důkazů; původní schválení se nepřepisuje. |
| `businessProfiles/{uid}` | `displayName`, `officialName`, `registrationNumber`, `vatId`, `countryCode`, `registryAddress`, `billingCity`, `billingPostalCode`, `billingEmail`, `status`, časová pole, `identityBinding`, `identityProfileCreateTime`, případně `identityRevision`, `identityOperationId` | Spravovaný server vytváří roli/profil; vlastník smí měnit jen povolené kontaktní/zobrazované údaje. Admin/owner oprava oficiální identity je transakční a auditovaná, s kontrolou kolize a přesné inkarnace. `registryAddress` není právní ověření registru. |
| `businessIdentityClaims/{sha256}` | `schemaVersion: 1` nebo `2`, `userId`, `applicationCreateTime`, `authCreatedAt`, `createdAt`; pouze u v2 `adoption` | Soukromá jedinečná vazba země+normalizované číslo v projektu. Bez kopií názvu, adresy, registračního čísla nebo kontaktů; žádný přímý klientský přístup ani pro admina. Formát2 jen pro doložené legacy převzetí; běžné schválení vytváří v1. |
| `businessIdentityControl/current` | `schemaVersion: 1`, `mode`, `planDigest`, `sourceCommit`, `coverageAudited`, `coverageDigest`, technické časy | Soukromá přechodová brána. Active až po úplném auditu. Neobsahuje principal/e-mail operátora; návrat ji nemaže. |
| `businessProfiles/{uid}/locations/{locationId}` | `displayName`, `address`, `active`, `deleted`, `geocodingStatus`, `location`, `geohash`, `providerPlaceId`, `countryCode`, `createdAt`, `updatedAt` | Firmou zvolená provozovna/oblast působení, i samotné město. `geocodingStatus: verified` označuje vybraný mapový výsledek, ne serverové dokazování adresy. Pozastavení mění `active`, odstranění je soft-delete přes `deleted`. |
| `businessProfiles/{uid}/locations/{locationId}/entitlements/premium` (DEV aktivní) | `schemaVersion: 1`, `userId`, `businessLocationId`, `active`, `revision`, `updatedAt`, `profileCreateTime`, `locationCreateTime` | Soukromý nárok přesně jedné pobočky s oběma inkarnacemi rodičů. Pouze serverový zápis a cílené čtení vlastníkem/adminem; žádný globální fallback ani automatický převod. Původní audit/potvrzení a účtový podstrom zachovávají existující retenci. [Kontrakt a stav](../plans/BUSINESS_BRANCH_PREMIUM.md). |
| `businessProfiles/{uid}/logoState/current` (DEV aktivní) | `version`, `pending` (operace/fingerprint/inkarnace/cesty/generace/termíny/fáze), `cleanupAt` | Soukromý journal jedné náhrady loga; neobsahuje obrázek, e-mail ani token. [F-03 a živé důkazy](../plans/BUSINESS_LOGO_RUNTIME_READINESS.md#dev-pilot-complete). |

Při Business Shoutu musí `businessLocationId`, zobrazované jméno, bod a geohash
přesně odpovídat aktivní, nesmazané provozovně s vybranou mapovou polohou. Sídlo firmy nikdy
automaticky nenahrazuje první provozovnu.

Ruční schválení v administrátorském rozhraní používá deterministické ID první
pobočky `initial` a `activationMethod: manual_admin`. Atomicky zapíše
`accountRoles/{uid}` s rolí 2, aktivní Business profil, pobočku, stav žádosti a
`businessActivationAudits/{id}`. Vývojový nástroj používá
`activationMethod: manual_development` a audit nevytváří; není současnou
klientskou autoritou. Zamítnutí/pozastavení má vydaný DEV serverový průchod.
Produkční ruční kontrola a souhrnná brána zůstávají otevřené; registry nejsou v plánu.

Veřejný kontrakt `identityBinding` zůstává formátu1. Privátní claim v2 přidává
`adoption` formátu1: projekt, typ původu, digest plánu/operace/důkazů,
původní i základní hash identity, přesný profileCreateTime a skutečný
adoptedAt. Tento doklad nepřepisuje SDK časy a neumožňuje převzetí znovu
vytvořeného profilu. Přežije změnu klíče a odstranění původního auditu pro
ověření konečného purge, ale neprodlužuje původní účtovou retenci. Operace
adoptBusinessIdentity/correctBusinessIdentity mají ve stávajícím serverOperations
keyVersion1 a expiresAt=createdAt+7 dní; jejich opakování lhůtu neposouvá.

Současný model má ručně spravované prémiové nároky poboček, nikoli platební
předplatné. Stripe, měsíční fakturace a placený nárok za vybrané pobočky
zůstávají po MVP; Business tokeny se nezavádějí.

## Shout a konverzace

### `shouts/{shoutId}`

Povinná pole:

- `authorId`, `authorNickname`, `title`, `text`, `categories`;
- `location: latlng`, `geohash`, `createdAt`, `expiresAt`, `status`;
- `likesCount`, `dislikesCount`, `commentsCount`, `savesCount`;
- avatarová fallback pole.
- volitelné pravdivé příznaky `businessHighlighted`, `businessSpotlight` a
  `businessExtendedDuration` pouze pro aktivní Business účet; chybějící příznak
  znamená neaktivní funkci a zvýraznění s okénkem lze kombinovat.

Business Shout navíc nese `businessLocationId`. Serverová Function může po
vytvoření doplnit mapu `geography` se `schemaVersion`, `countryCode`,
`subdivisionCode`, názvem lokality, providerem, place ID a `resolvedAt`.

Stavy jsou v klientovi především `active` a `deleted`; expirace vychází z
`expiresAt`. Nadpis má 1–60 znaků, text 1–220, kategorie jsou jedna až dvě z:
Událost, Dotaz, Nabídka, Pomoc, Ztráty a nálezy, Tip, Doprava, Diskuze,
Varování! a Ostatní. Emoji je pouze součástí prezentace v klientovi, ne uložené
hodnoty. Běžná platnost je 15 minut až 24 hodin, Business až 7 dní při použití
`businessExtendedDuration`.

| Cesta pod Shoutem | Pole | Oprávnění a invarianta |
|---|---|---|
| `comments/{commentId}` | `authorId`, `authorNickname`, `text`, `createdAt`, `likesCount`, `dislikesCount`; volitelně `replyToCommentId`, `replyToNickname` | Vytvoření/smazání musí ve stejném batchi upravit `shouts.commentsCount`. |
| `comments/{commentId}/reactions/{uid}` | `type: like\|dislike`, `updatedAt`, nově `userId` | Vlastní reakce uživatele; změna musí atomicky upravit oba čítače komentáře. |
| `privateReplies/{replyId}` | `authorId`, `authorNickname`, `recipientId`, `recipientNickname`, `participants`, `text`, `createdAt`, `targetType`; volitelně `parentCommentId` | Čtou pouze oba účastníci. `participants` je dvojice autor/příjemce, ne veřejný chat. |
| `reactions/{uid}` | `type: like\|dislike`, `updatedAt`, nově `userId` | Jedna reakce uživatele na Shout; atomicky mění `likesCount`/`dislikesCount`. |
| `saves/{uid}` | `createdAt`, nově `userId` | Vlaječka vlastněná uživatelem; atomicky mění `savesCount`. |

Čítače jsou denormalizované kvůli feedu. Nejsou autoritativní samy o sobě:
pravidla dovolí změnu pouze při odpovídajícím vytvoření, změně nebo smazání
podřízeného dokumentu. Skript `tools/reconcile_counters.mjs` umí vývojová data
srovnat pouze při vypnutém indexu bez udržované generace, s transakční kontrolou
a updateTime preconditions. [R6b ochrana Admin zápisů](../plans/feed/FEED_RUNTIME_PROPOSAL.md#r6b-results).

## Sociální vazby, blokace a nastavení

| Cesta | Pole | Význam |
|---|---|---|
| `users/{uid}/following/{targetUid}` | `targetUserId`, `createdAt` | Uživatel sleduje veřejný profil. ID pole i dokumentu se musí shodovat; vlastní účet nelze sledovat. |
| `users/{uid}/blocked/{targetUid}` | `createdAt` | Blokace cílového účtu; feed jeho obsah odfiltruje a klient zruší Follow. |
| `users/{uid}/settings/notifications` | booleany `replies`, `reactions`, `privateReplies`, `followedProfiles`, `nearbyShouts` | Preference kategorií. První tři dnes ovlivňují in-app zápisy, poslední dvě čekají na serverový fan-out. |

Uložený Shout není kopie v profilu; vlastnictví je v `shouts/{id}/saves/{uid}`.
Seznam vlastníků proto nelze klientem vypsat, ale uživatel smí načíst svůj
konkrétní save.

## Oznámení

Cesta je `users/{recipientUid}/notifications/{notificationId}`. Společná pole:

- `kind`, `actorId`, `actorNickname`;
- `targetShoutId`, `targetTitle`;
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

## Rate limiting

Cesta `rateLimits/{uid}/actions/{action}` drží posuvné okno a poslední bezpečné
ID události. Klient používá akce `shout`, `comment`, `privateReply`, `report`,
`interaction` a `delete`. Každý dokument má přesně `lastAt`, `lastEventId`,
`windowStartedAt` a `count`.

Obsah/interakce a příslušná změna rate-limit dokumentu musí být atomická.
Konkrétní limity jsou v `PRODUCT_FLOWS.md`; algoritmus a konečná validace ve
funkcích `validRateLimitWrite` a `consumedRate` ve `firestore.rules`.

## Hlášení, moderace a audit

| Kolekce | Účel |
|---|---|
| `reports` | Hlášení Shoutu s odkazem na cíl, důvodem a stavem zpracování. |
| `commentReports` | Hlášení komentáře. |
| `privateReplyReports` | Prioritní hlášení soukromé odpovědi, které smí založit její příjemce. |
| `accountReports` | Jedno otevřené hlášení cílového účtu na dvojici reporter–target. |
| `bugReports` | Popis chyby, stav a 60denní retence; volitelná metadata screenshotu. |
| `moderationClearances` | Audit uzavření reportu bez postihu. |
| `sanctions` | Neměnný záznam warning/contentRestriction/accountBan včetně zdroje a snapshotu. |
| `warnings` | Aktivní odvozený záznam upozornění uživatele. |
| `contentRestrictions/{uid}` | Aktivní časově omezený zákaz tvorby obsahu. |
| `bans/{uid}` | Aktivní dočasný nebo trvalý zákaz účtu. |
| `sanctionRevocations/{sanctionId}` | Neměnný audit zrušení postihu a důvodu. |
| `clientErrorLogs` | Technická chyba klienta, viditelná jen rolím administrator/owner, TTL 60 dní. |
| `technicalLogAccessAudits` | Audit každého otevření technických logů, TTL 60 dní. |

Podrobné stavy, hierarchie rolí, regionální rozsah a postup zpracování jsou v
`INTERNAL_MODERATION.md`. Schémata reportů a sankcí jsou záměrně přísně
validována pravidly a nemají se reimplementovat jen podle této tabulky.

Lokálně připravená callable `createContentReport` zachovává ID
`{reporterUid}_{shoutId}` nebo `{reporterUid}_{shoutId}_{childId}` a stávající
pole těchto tří obsahových kolekcí. Privátní snapshot `authorId`/`text` čte
server z původní zprávy a dovolí jej pouze příjemci. Stav je `open`, priorita
soukromého hlášení `high`, čas je serverový. Hlášení, společný rate bucket
`report` a receipt zapisuje jedna transakce. Receipt obsahuje odkaz na případ
a hash vstupu, nikoli důvod nebo soukromý text. Jeho historický replay případ
znovu neotevře. Existence clearance brání novému hlášení. Function je po souhlasu
nasazená pouze ve vývoji a `serverContentReports` je aktivní na vývojovém Hostingu.
Produkční přepínač je vypnutý. Živé ověření všech tří typů, duplicity, cooldownu,
moderační fronty i úklidu prošlo 29. října 2026.

## Indexy, TTL a Storage

`firestore.indexes.json` definuje:

- aktivní Shouty podle `status + createdAt`;
- regionální pracovní fronty podle `status + geography.countryCode + createdAt`
  a `status + geography.subdivisionCode + createdAt`;
- collection-group index komentářů podle `authorId`;
- TTL pole `expiresAt` pro technické logy a audity přístupů.

Storage cesta připraveného screenshotu je
`bugReports/{uid}/{reportId}/screenshot`. Povolené typy jsou JPEG, PNG a WebP,
maximum 2 MiB. Aktivace a provozní omezení jsou popsané v `../operations/FIREBASE_STORAGE_SETUP.md`.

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

## Připravený společný archiv obsahu

Nový cyklus je místní příprava za vypnutou volbou, nikoli nasazená změna
retence. [Přesný stav](../MVP_SERVER_PLAN.md#content-lifecycle-local-foundation).
contentLifecycleThreads/{shoutId} váže původní inkarnaci a konec veřejné
platnosti, dalších 7 dní historie a 60 dní archivu; navazuje omezený purge.
contentLifecycleArchive/{hash} váže konkrétní tělo, zdrojovou cestu a vlastníky.
Přímé klientské čtení/zápis archivu se nepovoluje; moderace používá konkrétní hlášení.

Připravený původ captureMode=atomic-write znamená kopii v transakci zápisu;
transition znamená pozdější převzetí existujícího zdroje. U transition jsou
povinné původní SDK sourceCreateTime/sourceUpdateTime, migrationDigest a
skutečné archivedAt; původní createdAt obsahu se nepřepisuje. Tyto údaje jsou
uvnitř již uklízené hlavičky/kopie, nevzniká další trvalá kolekce potvrzení.
[Ochrany a omezení zdrojového převzetí](../MVP_SERVER_PLAN.md#content-lifecycle-source-adoption).

Připravené legacyEvidenceBinding na starém obsahovém hlášení obsahuje pouze
schemaVersion=1, digest převodu a jeho původní SDK reportCreateTime. Vazba na
sdílené tělo/rodiče používá dosavadní contentArchiveKey/shoutArchiveKey; původní
verze se dále ověřují přesnými SDK časy, soukromá zpráva i příjemcem a při
převodu shodou původního hlášeného textu. Žádné procházení archivu ani nová
retence. [Přechod hlášení a omezení důkazů](../MVP_SERVER_PLAN.md#content-lifecycle-report-adoption).

Připravené převzetí starých accountContentArchive kopií přidává pouze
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

Při rozporu použijte v tomto pořadí:

1. `firestore.rules` pro oprávnění, povinná pole a atomické invarianty;
2. `firestore.indexes.json` a `storage.rules` pro indexy, TTL a soubory;
3. zápisové operace v `lib/` a `functions/index.js` pro skutečný tok;
4. tento dokument pro význam a vazby;
5. `../TODO.md` pouze pro budoucí stav, nikoli současnou implementaci.
