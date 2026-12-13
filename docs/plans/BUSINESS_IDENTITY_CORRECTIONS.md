# Business identita – opravy, místní převzetí a příprava přechodu

**Výsledek13.12.:** [DEV převzetí, audit, aktivace serveru/Rules/webu a jejich
automatické ověření jsou dokončené](BUSINESS_IDENTITY_DEV_ROLLOUT.md#dev-result).
Zbývá společný klientský pilot opravy identity a kompatibilního návratu.

**Aktuální souhlas 13.12.2026:** vlastník schválil celý níže uvedený DEV balík.
[Postup, datové hranice a stav](BUSINESS_IDENTITY_DEV_ROLLOUT.md) nyní zahrnují
implementaci, ověření, přesný DEV přechod i společný pilot na konci. Původní
místní souhlas a čtecí inventury níže zůstávají důkazem svých dřívějších etap.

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

<a id="ci-inventory-result"></a>

## Úplné CI a čtecí inventura – 10. prosince 2026

Přesný čistý zdroj **7356d1179ccd6f2df2b898402640c8e0cefb7f94** má
[úspěšné úplné CI48651806742](https://github.com/MikeyBeatz/ShoutOut/actions/runs/48651806742):
obě úlohy verify/capacity-prepared skončily success. Prošly Business sady,
ostatní klientské/serverové/Rules regrese, původní retence, Storage i build webu.
Zdroj se při obnovení běhu nezměnil. Starý běh47899807211 od7. prosince
nevytvořil žádné úlohy; GitHub při pokusu o jeho ukončení vracel409.
Příčina tohoto stavu nebyla prokázána a čekání není úspěšným testem.

Po úspěšném CI proběhla schválená pouze čtecí inventura a doplnění podkladů.
Firebase/Auth zápisy: **0/0**. Převzetí původních testovacích dat potřebuje
výslovné dořešení kolize identity a legacy původu. Nic se nepřevzalo,
nesmazalo ani nenasadilo. Přesné živé identifikátory, časy, hashe a auditní
podklady zůstávají pouze v ignorovaném místním adresáři
`build/business-identity-corrections/`; tento veřejný dokument uvádí souhrn.
Pozorování při běžících writerech není uzamčeným migračním plánem.

<a id="integration-readiness"></a>

## Společná místní integrace – 12.–13. prosince 2026

Vlastník po uzavření pobočkového pilotu požádal o pokračování Business identity
v co největším samostatném úseku. Místní větev `feature/business-identity-dev-readiness`
proto přebírá již schválenou a vydanou opravu prvního povolení polohy ze zdroje
6ee2bb2 a publikační limity po pobočkách ze zdroje cca3c53. Obsahuje také
aktuální CI bez dvou zrušených kapacitních měření. Tento balík nezapíná identitu,
nepřepisuje DEV profily a nepřipravuje nepovolenou výjimku z dokládání původu.

Nová společná emulátorová regrese používá skutečné operace schválení firmy,
přidělení pobočkového prémia, publikování a opravy identity. Ověřuje zachování
inkarnace profilu, pobočky, nároku, čítače i původního Shoutu. Po opravě dál
platí dvouminutový odstup téže pobočky, druhá může publikovat nezávisle
a původní prémiová pobočka po odstupu stále smí použít delší platnost.
Samostatné cílené spuštění prošlo. Společná sada má91/91 Business/Rules,
26/26 účtových purge a822/822 Flutter testů. Prošlo977/977 nástrojových
a4/4 pobočkových jednotkových testů; analýza, formát307 Dart souborů,
ESLint, diff a dokumentační kontrola jsou čisté. Váhy a procenta se nemění.

Dodatečný místní headless Chrome běh čekal při načítání. Diagnostika pouze
jeho testovací stránky potvrdila404 pro `/canvaskit/chromium/canvaskit.js`
a chybu načtení WebAssembly; soubory v místním SDK existují. Handler SDK
v tomto Windows prostředí porovnává cestu s doslovným `canvaskit/`. Běh byl
zastaven, nepočítá se jako úspěšný a SDK se neměnilo. Prohlížečový důkaz musí
dodat stejný test v úplném linuxovém CI přesného společného zdroje.

Předmětem tohoto pokračování je dokončení místní integrace a čtecí inventura
po úspěšném CI. Níže uvedená nová legacy výjimka, změna syntetického čísla,
živý operátor a migrace vyžadují konkrétní schválení. Stávající DEV běží dál
na cca3c53; starý prémiový a pobočkový pilot je již uzavřený, neopakuje se.
Případný budoucí identitní pilot ponechá aktuální 48hodinová pravidla,
prémium i kvóty poboček, archiv a opravu polohy beze změny. Ruční kontrola
identity bude společná až na konci jejího případného schváleného DEV přechodu.

<a id="integrated-ci-inventory-result"></a>

### Dokončené CI a čtecí inventura – 13. prosince 2026

Společný zdroj **aec07ba3018caa2ab5f4be83c2981824241ccf53** má
[úspěšné úplné CI49037144156](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49037144156).
Jediná úloha verify prošla včetně všech zachovaných funkčních, bezpečnostních
a retenčních sad, prohlížečových regresí a buildu webu. Zrušené samostatné
kapacitní měření generátoru a adaptérů se nevrátilo. V logu je doložené i
skutečné emulátorové spuštění nové společné regrese, 91/91 Business/Rules
a 977/977 nástrojových testů. Startovací Chrome regrese prošla v Linux CI;
místní Windows omezení tím nezaměňujeme za chybu aplikace ani za lokální úspěch.

Po dokončeném CI proběhla za čistého stejného commitu čtecí inventura DEV,
čas **2026-12-12T23:24:38.119Z** (13.12.00:24 SEČ). Potvrdila:

- 2 Business profily, jednu společnou kolidující identitu, 0 claimů a žádný control;
- 0 rolí či aktivních žádostí bez profilu a 0 nevysvětlených claimů;
- oba Auth dostupné, ověřený e-mail, bez deaktivace a bez žádosti o smazání;
- oba profily nadále blokované pro automatické převzetí; původní integrační
  profil nemá odpovídající schvalovací audit, pilotní jej má;
- sledovaná metadata obou profilů jsou shodná s inventurou zdroje7356d11;
- **Firebase/Auth zápisy0/0**. Nic se nepřevzalo ani nenasadilo.

Podklady jsou v ignorovaných souborech
`build/business-identity-corrections/inventory-1797117878119-aec07ba.json`
a `build/business-identity-readiness/local-evidence.json`; kontakty, oficiální
čísla a přesné živé identifikátory se do veřejné dokumentace nekopírují.
Pozorovaná shoda není uzamčený migrační plán. Před případným zápisem se podle
níže uvedeného návrhu znovu ověří úplný stav v řízené pauze writerů.

Místní integrační/čtecí balík je tím dokončený. Další implementace představuje
novou doloženou legacy výjimku a živý operátor, nikoli rutinní opakování tohoto
balíku. Vyžaduje konkrétní souhlas podle AGENTS.md; běžný rollout se v jeho
rámci znovu neschvaluje. Předchozí pobočkové testy jsou uzavřené, celá Business
akceptace a MVP brána zůstávají otevřené. Váhy a příznaky dokončení se nemění.

<a id="dev-transition-proposal"></a>

## Konkrétní DEV balík – schválený 13. prosince 2026

Výsledek: řízeně vyřešit vymezené staré DEV testovací identity a zapnout
připravenou pojistku/opravování. Vlastník schválil následující implementaci
i provozní zápisy 13.12.2026; běžné kroky balíku už znovu neschvalujeme.
Produkce/main a pravidla pro skutečné spory o firmy se nemění.

1. Připravit přesné, nově auditované převzetí **původního integračního profilu**.
   Zachovat jeho
   oficiální údaje, původní žádost, všechny SDK časy a metodu resetu. Doplnit
   doklad nynějšího převzetí svázaný s plánem a přesnými inkarnacemi Auth,
   profilu i žádosti. Doklad výslovně řeší známé opačné pořadí vzniku dvou
   seedovaných dokumentů; běžné schválení dál vyžaduje dosavadní pořadí.
   Následné čtení, opravy, replay a konečný purge musí tento doložený původ
   bezpečně podporovat i po vyprázdnění starých auditů. Žádné zpětné časy
   nebo domyšlený starý schvalovatel.
2. U **původního pilotního profilu** změnit pouze současné oficiální testovací
   registrační číslo na **jedinečné syntetické číslo z místního plánu** a atomicky
   přidělit nekolidující vazbu
   s auditem převzetí/opravy. Původní žádost a její číslo, země, název,
   schvalovací audit a createTime profilu zůstanou zachované. Oba účty,
   veřejné názvy, pobočky/prémium, obsah, archiv a původní pending žádost se
   ponechají. Nejde o převod firmy mezi účty ani obecné řešení reálné kolize.
3. Připravit chráněný živý operátor s plánem/digestem, přesným projektem,
   čistým zdrojem/úplným CI a ověřeným stávajícím provozním oprávněním.
   Audit zaznamená skutečný provozní typ, nynější čas a technického aktéra.
   Před každým zápisem znovu ověřit zdroje, Auth, role, kontakty, oba klíče
   a absenci mazání; změna/kolize znamená STOP. Nejvýše 50 zdrojů / 450 zápisů,
   restart a ztracená odpověď bez duplicity. Control zůstane building až do
   nezávislého auditu úplného pokrytí; historie/kvóty se neresetují.
4. Ověřit souběh, změnu role/Auth/inkarnace, dva adminy, odmítnutou kolizi,
   nové převzetí se skutečnými časy, rollback, replay, účtový purge a všechny
   dosavadní Business/Rules/klientské kontrakty. Připravit aktivační i návratové
   konfigurace, dokumentaci, evidenci, společný commit/push a úplné CI přesných
   nasazovaných zdrojů. Poté zopakovat živou čtecí inventuru v řízené pauze.
5. Pouze **shoutout-dev-46c81**: nová correctBusinessIdentity, aktualizace
   reviewBusinessApplication, cleanupOperationReceipts,
   accountDeletionRequestCreatedDev a resumeAccountDeletionJobsDev;
   potřebné soukromé Firestore Rules a DEV web. Node22/europe-west3,
   min0/max1, concurrency1,256MiB; callables15s, údržba/workery60s.
   Žádné nové indexy, TTL, plánovače, IAM role nebo secrets. Stávající env,
   Secret vazby a všechny nesouvisející Functions se zachovají. Před převodem
   doložit doběhnutí starých serverových writerů. Operátorové postupy nad
   privilegovaným SDK nadále vyžadují dodržení provozní brány.
6. Kompatibilní návrat ponechá vazby, nově doložený legacy původ, čtení,
   možnost potvrdit starý požadavek a původní purge; vypne nové opravy.
   Nevracet server, který tyto vazby neumí respektovat. Nové zdroje zůstanou
   výchozí vypnuté do schválené aktivace.
7. Společný ruční pilot až na konec pod stávajícím adminem: u existujícího pilotního
   profilu odmítnutí kolidující identity, pak změna pouze jeho oficiálního
   názvu na kontrolní název podle místního plánu a návrat k původnímu názvu.
   Přesný původní název načte čerstvý plán; veřejný název zůstane stejný.
   Ověřit serverové audity a pause/rollback/návrat se stejnými profily.
   **Bez nových Auth účtů, Shoutů, komentářů, hlášení či poboček.** Původní
   retenční lhůty a sedmidenní potvrzení se zachovají. Prémiový a pobočkový
   pilot má nyní dokončenou akceptaci i úklid; jeho fixture se neobnovují.

Při neprokazatelném původu či jiném živém stavu se návrh přepočítá z nových
podkladů před zápisem; tento text není schválením libovolné opravy dalších
legacy profilů. Samotné aktuálně úspěšné CI neschvaluje novou živou migraci.
