# Business identita – opravy, místní převzetí a příprava přechodu

Vlastník7.12.2026 schválil [společný balík](BUSINESS_IDENTITY_CLAIMS.md#identity-followup-proposal).
Navazuje na pojistku zdrojef60f9d6. Nové zdroje, klient i wrappery zůstávají
výchozí vypnuté. Souhlas zahrnuje místní/emulátorové ověření, commit/push,
úplné CI a **až potom pouze čtecí inventuru DEV shoutout-dev-46c81**.
Nezahrnuje nasazení, živé změny dat, nové Auth účty, registry, secrets,
nové role, kvóty, retenční lhůty, produkci nebo main.

## Schválené chování

Admin/owner s povinným důvodem opraví oficiální název, zemi a registrační číslo
téhož Business účtu. Nové údaje nepřenesou účet, obsah, role ani předplatné na
jiný účet. Kolize zamítne celou opravu. Spory zatím používají současné ruční
zamítnutí/pozastavení; automatický převod ani právní ověření nevznikají.
Vlastník si oficiální identitu běžným profile update nezmění.

Původní businessApplications žádost zůstává zachovaná. Současné údaje jsou
v businessProfiles; reaktivace nesmí převzít zpátky staré hodnoty žádosti.
Veřejný název, fakturační adresa, pobočky, jejich poloha, prémium a dřívější
Shouty/komentáře se nemění. Změna země firmy nepřepisuje geografii poboček.

## Serverové jádro a důkazy původu

`functions/business_identity_correction.js` ověřuje Auth/App Check, aktuální
adminskou roli, dostupnost cíle, ověřený kontakt a přesný vznik Auth účtu,
žádosti i Business profilu. Požadavek nese6 celých čísel sekund/nanosekund,
revizi a původní neměnný klíč. Starý formulář nemůže upravit novou inkarnaci.
Pole identityProfileCreateTime vzniká při novém schválení ze serverového
commit timestampu; při místním převzetí se použije skutečné SDK createTime.
Toto pole a identityBinding/revision/operationId klient nesmí přepisovat.

Jedna transakce ověří starý claim, nový klíč a revizi, případně atomicky
odstraní starý/vytvoří nový claim, upraví pouze oficiální identitu a zapíše
audit i potvrzení. Oprava samotného názvu claim nepřepisuje. Profil se
aktualizuje, znovu se nevytváří; prémiové vazby na jeho createTime zůstávají.
Audit používá dosavadní applicationId/administratorId vazby a hashe identity,
nikoli kopie registračních čísel/názvů. Důvod má dosavadní mez500 znaků.

Další suspend/reactivate ověřuje aktuální korekční audit. Úklid aktéra může
odstranit administratorId, aniž zničí vazbu opravené identity; odstranění cíle
dál smaže příslušné audity podle původních pravidel. Finální purge nepotřebuje
již vyprázdněný audit: přesný claim odstraní atomicky s profilem. Potvrzení
correctBusinessIdentity/adoptBusinessIdentity používají původních7 dní a
existující cleanupOperationReceipts, bez nového plánovače nebo TTL.

## Návrat a provozní brány

Připravené fáze SHOUTOUT_BUSINESS_IDENTITY_PHASE jsou off/paused/active/rollback;
bez nastavení je off. Neaktivují se v jiném projektu než DEV. Každá jiná DEV
fáze vyžaduje konkrétní64místný SHOUTOUT_BUSINESS_IDENTITY_PLAN_DIGEST.
Nejde o secret a žádná hodnota se nyní do cloudu nenastavuje.

- paused blokuje nové Business review; původní pending požadavky zůstanou
  bezpečně opakovatelné. Cleanup už umí zachovat nové vazby.
- active v transakci vyžaduje soukromý control se shodným digestem,
  coverageAudited:true a odpovídajícím stavem. Samotné nastavení env nestačí.
- rollback zachová claimové review a cleanup, vypne nové opravy, ale dovolí
  potvrdit dříve dokončenou opravu pomocí jejího původního receipt.
  Nový/nepotvrzený pokus vrací unavailable; klient jej neprohlásí za neprovedený.
- Nový off wrapper odmítne přímou starou aktivaci při existujícím controlu.
  Stejně je uzavřen privilegovaný tools/business_activation.mjs. Staré binární
  writery tyto pojistky nemají; jejich doběhnutí je podmínkou živého přechodu.

Připravený callable correctBusinessIdentity má stejné existující host meze:
europe-west3, min0/max1, concurrency1,256MiB,15s, Node22. Žádné prostředky
se v tomto balíku nevytvářejí ani nemění. Příprava wire-upu review a dvou
účtových workerů není jejich nasazení.

## Obnovitelný místní operátor

`functions/business_identity_adoption.js` zpracuje nejvýše50 profilů v plánu,
po jednom atomicky. Vyžaduje původní ověřenou žádost, shodnou oficiální
identitu, platnou roli a skutečný Auth původ i schvalovací audit vytvořený ve
stejném commitu jako profil. Neznámý původ/kolize se nezachraňuje odhadem.
Plán obsahuje přesné SDK časy a hashe, bez textů firmy nebo e-mailu.

Před zápisem se kontroluje digest a aktuální role, zdroje, Auth, marker,
účtová žádost a claim. Na profil přibývá jen vazba a přesný čas jeho vzniku.
Role, původní žádost, pobočky a premium se nepřepisují. Každý dokončený řádek
má audit i7denní receipt; po ztracené odpovědi se potvrdí bez druhého zápisu.
Změna zdroje nebo již opravená identita starý plán zastaví.

Operátor je **výslovně omezený na paměť/emulátor**
shoutout-rules-test na127.0.0.1:8080; live SDK mu nestačí. Nepředstíráme,
že tento místní adaptér je hotovým oprávněním k živému backfillu. Budoucí
živý operátor, autorizace aktéra a přesný plán vzniknou až podle inventury
a samostatného schválení. Jedna dávka zapisuje nejvýše201 dokumentů včetně
prvního controlu, tedy pod dosavadním rozpočtem450; žádný nový produktový limit.
Control zůstává building: místní operátor sám neprohlásí celé pokrytí za aktivní.

## Klient a inventura

serverBusinessIdentityCorrections vyžaduje serverBusinessIdentityClaims a
dosavadní DEV review/App Check. Obě volby chybějí ve výchozích konfiguracích,
tedy jsoufalse. Fázový webový helper při rollbacku nechá aktuální identitu
čitelnou a schová její opravu. Moderace rozlišuje původní žádost a současné
oficiální údaje. Formulář má povinný důvod, průběh, deset jazyků a zachování
původního požadavku při nejasném výsledku; při změně účtu se pending vyřadí.

`tools/business_identity_inventory.mjs` nemá příkaz pro zápis. Před čtením
vyžaduje čistý přesný commit a jeho skutečné úplné CI v MikeyBeatz/ShoutOut.
Povolí jen DEV, používá stávající přihlášení a Auth pouze čte. Souhrn obsahuje
metadata/hashe, ne hesla, tokeny, e-maily nebo registrační čísla. Výstup bude
v ignorovaném build/business-identity-corrections/. Inventura zahrne i role,
žádosti a claimy bez odpovídajícího profilu; nestane se z ní tichá migrace.
Pozorování při běžících writerech není uzamčeným živým plánem: ten se před
případným zápisem musí znovu ověřit v řízené pauze.

## Stav ověření

Místní konečná sada prošla49/49 emulátorových a54/54 klientských testů,
včetně320px/2× písma v10 jazycích a obou motivech. Čistá analýza/formát/ESLint,
52 společných jednotkových a nástrojových testů. Cílená regrese Auth ověřila
chybějící účet, výpadek, změnu role/inkarnace a mazání. Při vývoji byl opraven
opakovaný klíč ve fixture a její ponechaný dialog; posouvání dlouhého německého
nadpisu prošlo po úpravě layoutu. Auth se čte po autorizaci před zámky cíle;
skutečný souběh s mazáním je ověřen oběma dovolenými pořadími commitu.
První úplné [CI47893350205](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47893350205)
zdroje8507aee selhalo ve společné Business sadě: nový test zachování obsahu
neuklízel svůj syntetický Shout. Následující původní pilot proto správně odmítl
neočekávaný počet zdrojů; další jeho pokusy narazily na již vytvořený control.
Nejde o důkaz úspěšného CI ani o zásah do živých dat. Úklid Shoutu včetně
komentáře je nyní registrovaný před jeho vytvořením. Celá stejná Business sada
prošla81/81 testů za173 sekund; původní pilot znovu ověřil přesný počet zdrojů.
Následuje nové úplné CI přesného opraveného zdroje. Workflow,
timeouty ani produkční kód se kvůli tomu nemění. Živá inventura do úspěchu
přesného CI nebyla spuštěna. Pobočkový pilot zůstává odložený.
