# DEV přechod Business identity

Celý rozsah [návrhu](BUSINESS_IDENTITY_CORRECTIONS.md#dev-transition-proposal)
schválil vlastník 13. prosince 2026 odpovědí „souhlasím“. Cíl je pouze
`shoutout-dev-46c81`; implementace, testy, commit/push a přesné úplné CI,
řízené převzetí dvou již existujících testovacích profilů a DEV aktivace.
Ruční pilot zůstává na konec. Produkce ani main nejsou součástí tohoto úseku.

## Datový rozsah a původ

- Integrační profil zachová název, zemi, registrační číslo, původní žádost,
  metodu resetu i přesné SDK časy. Současný doklad převzetí popisuje známé
  opačné pořadí vzniku seedované žádosti a profilu; nevydává se za staré schválení.
- Původní pilotní profil dostane jediné schválené nové syntetické registrační
  číslo. Původní žádost, schvalovací audit, název a země se nepřepisují.
- Pobočky, jejich SDK inkarnace, loga, nároky, kvóty, obsah, archiv a původní
  pending žádost se zachovají. Nevzniknou Auth účty, Shouty, komentáře ani hlášení.
- Plán obsahuje hashe, přesné časy a technického aktéra ověřeného Google OAuth,
  nikoli kopie kontaktů žadatelů. Živé cíle jsou v kódu omezené dvěma přesnými
  otisky UID; neznámý další profil nelze tímto balíkem automaticky převzít.

Soukromý claim formátu2 má neměnný doklad `adoption`: skutečný čas převzetí,
plán, typ původu, původní i převzatý hash identity, hash zdrojových důkazů
a přesný vznik profilu. Veřejný kontrakt `identityBinding` zůstává ve formátu1.
Běžné schválení dál používá původní formát1 a pořadí žádost → profil.
Oprava identity přenáší doklad do nové vazby. Purge ověřuje přesný původ
i po odstranění starého auditu/žádosti; cizí nebo novější profil nezamění.
Doklad neobsahuje odkaz na uživatelský účet technického aktéra; skutečný
Google provozní principal je v novém auditu, nikoli domyšlený historický admin.
Control neukládá další kopii e-mailu operátora: plánový digest již zahrnuje
ověřeného aktéra a nové přihlášení se znovu kontroluje před zápisem. Skutečný
principal je pouze v auditu s dosavadním účtovým úklidem a v 7denním potvrzení.
Audity mají dosavadní účtovou vazbu; potvrzení používají původních 7 dní.

## Postup a brány

1. Dokončit místní společné regrese, revizi zdrojů a dokumentace, commit/push
   a úplné CI přesného nasazovaného zdroje. Přepínače jsou výchozí vypnuté.
2. Z čistého stejného zdroje uložit nový cloudový baseline a předběžný plán.
   Ověřit Google identitu operátora, již přidělená IAM oprávnění a serverový čas.
   Žádné klíče, IAM role nebo secrets se nevytvářejí ani nemění.
3. Vytvořit přesné artefakty `paused`, nasadit pouze pět níže uvedených Functions
   a připravené soukromé Firestore Rules. Ostatní SHOUTOUT nastavení zůstávají.
   Ověřit skutečné ZIPy zdrojů, prostředky, pravidla, HTTP ochrany a RETIRED
   předchozí revize. Pouhé uplynutí timeoutu není důkaz doběhnutí writeru.
4. V řízené pauze znovu načíst oba profily a sestavit čerstvý plán. Přímé
   i serverové Business review už nesmějí vytvořit další nekontrolovaný profil.
   Změna původu, kontaktu, role, kvóty, nároku či inkarnace původní plán zastaví.
5. Explicitně použít `apply` s digestem a potvrzeným DEV projektem. Control je
   `building`; každý profil se přebírá atomicky s claimem, auditem a potvrzením.
   Restart použije původní plán a klíč. Vypršelý klíč, změněné zdroje nebo ztracené
   potvrzení nesmějí založit nové vazby. Nejvýše 50 zdrojů / 450 zápisů;
   skutečné schválené dva profily mají nejvýše 9 zápisů této fáze.
6. Nezávisle přečíst a ověřit úplné pokrytí všech profilů, rolí, aktivních žádostí
   a claimů, včetně Auth a původní žádosti. Teprve `activate-control` nastaví
   `coverageAudited:true` a `active`; nedokončený převod se neaktivuje.
7. Artefakty `active` používají přesný datový digest. Nasadit stejných pět Functions,
   znovu ověřit zdroje a doběhnutí revizí. Sestavit a ověřit DEV web s
   `--archive --business-identity=active`, potom nasadit pouze DEV Hosting.
   Vydané opravy polohy, 48 hodin, prémium a kvóty poboček se zachovávají.
8. Dokončit společný ruční pilot na existujícím pilotním profilu: odmítnutí
   kolidující identity, změna pouze oficiálního názvu a návrat k původnímu.
   Serverově ověřit audit a opakování. Zkontrolovat pauzu, kompatibilní rollback
   a návrat otevřeného klienta. Předchozí pobočkové testy se neopakují.

Předběžný digest v `paused` může předcházet čerstvému datovému plánu: review
je zastavené a nové opravy vypnuté. Převzetí používá pouze čerstvý odsouhlasený
datový digest; active/rollback Functions a control se na něm musí shodovat.
Provozní nástroj při každém zapisujícím kroku znovu ověří oprávnění, přesné CI
a shodu skutečného pozastaveného nasazení s uloženým důkazem.

## Nasazované komponenty

| Function | Změna | Meze |
|---|---|---|
| correctBusinessIdentity | nová callable | Node22, europe-west3, CPU1, min0/max1, concurrency1, 256 MiB, 15 s |
| reviewBusinessApplication | claimy, doložený původ a pauza | stejné, 15 s |
| cleanupOperationReceipts | zachování původních potvrzení | stejné, 60 s |
| accountDeletionRequestCreatedDev | kompatibilní konečný purge | stejné, 60 s |
| resumeAccountDeletionJobsDev | kompatibilní restart purge | stejné, 60 s |

Nové indexy, TTL, plánovače, limity, tarify ani role nevznikají. Storage Rules
a všechny nesouvisející Functions se porovnávají proti baseline. Firestore Rules
mají kontrolovaný zdroj, zachovají přístup k pobočkám a zakážou klientské
čtení/zápis soukromých claimů/controlu i přepis chráněných polí identity.

## Nástroje a návrat

`tools/business_identity_dev.mjs` nabízí pouze explicitní příkazy `baseline`,
`plan`, `artifact`, `verify`, `apply`, `audit` a `activate-control`. Vyžaduje
DEV, přesné úplné CI, výstup v ignorovaném build/ a u zápisu také
`--confirm-project shoutout-dev-46c81 --approved-digest …`.
`--paused-proof` je skutečně ověřený zdroj, Rules, HTTP ochrany a doběhnutí revizí.
Nástroj sám nespouští Firebase deploy, Auth mutace, reset kvót nebo automatický úklid.

Webové fáze jsou `--business-identity=off|paused|active|rollback`; jsou povolené
jen pro DEV s `--archive`. Stejná fáze musí být i v predeploy ověření buildu.
Rollback zachová nové čtení identity, claimy, cleanup a potvrzení hotových oprav,
ale schová klientskou opravu a serverem odmítne novou nepotvrzenou změnu.
Control se nemaže. Návrat na starý server bez podpory nových vazeb není přípustný.

## Stav

Schváleno 13.12.2026. Implementace je místně připravená. Společná sada prošla
109/109 Business/Rules testů včetně 18 nových migračních případů a konečného
purge obou typů původu. Prošlo 985/985 nástrojových testů; po závěrečném
doplnění ověřování zdrojových ZIPů, Rules, triggerů, HTTP a revizí prošla
cílená sada13/13. ESLint a dokumentace jsou čisté. Nová autorizace používá
jen podmnožinu již udělených přihlašovacích scopes stávajícího Firebase CLI.

Při místním vývoji byla opravená kolize názvu pomocné proměnné a fixture
účtového purge dostala platnou vlastní rezervaci přezdívky; původní retenční
kontroly se neoslabovaly. Vadný čas dokladu zachytila jednotková regrese a
validace byla zpřesněná. Všechny výsledky jsou pouze místní, záměrně oddělené
od následujícího úplného CI přesného zdroje.

První zdroj d0e8182 byl odeslán do CI. Před nasazením byla při další revizi
odstraněná zbytečná kopie e-mailu operátora z dlouhodobého controlu; digest plánu
a nová OAuth kontrola zachovávají vazbu na stejného aktéra. Regrese výslovně
ověřuje absenci této kopie. První běh CI se pro novější opravený zdroj nepoužije.

Živé zápisy, nasazení a klientská akceptace ještě neproběhly. Připravený kód
sám nezavírá Business milník ani startovní bránu MVP. Konkrétní důkazy a stav
etap budou doplněné po jejich skutečném dokončení.

<a id="presne-ci-a-oprava-prihlasovaci-hranice"></a>

### Přesné CI a oprava přihlašovací hranice

Zdroj **747d2c5c9ad184cc5deaa53025e218567e6b4e89** má
[úspěšné úplné CI49049611630](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49049611630),
včetně109 Business/Rules testů. První čtecí příkaz se přesto zastavil před
inventurou: připnuté Firebase CLI řadí předaný seznam scopes na místě, ale
operátor předával zmrazenou politiku. Nevznikl baseline, nasazení ani datový
zápis. Operátor nyní předává samostatnou měnitelnou kopii pro každé volání;
politika oprávnění zůstává neměnná. Regrese ověřuje řazení, oddělení souběžných
volání a zachování politiky, celá cílená sada10/10 prošla.

Čtecí diagnostika opravené hranice potvrdila skutečnou Google/IAM autoritu,
37 Functions a oba2 zdrojové profily; Firebase/Auth zápisy0/0. Diagnostické
výstupy jsou označené jako nevydané a nenahrazují čerstvý plán po úplném CI.
Před nasazením musí projít vlastní úplné CI opraveného zdroje.
