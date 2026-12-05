# Pevných 48 hodin a ručně spravované Business prémium

## Schválený rozsah – 5. prosince 2026

Vlastník schválil celý místní balík odpovědí na
call_c00b1222eafd4de5a54a20991653f312. Zahrnuje server, klienta, kandidátní
Rules, účtový úklid, kompatibilní přechod/návrat, překlady, testy, dokumentaci,
společný commit/push a úplné CI. Nové cesty zůstávají vypnuté. Bez nasazení,
živých změn účtů/obsahu, plateb, cen nebo změn retenčních lhůt. Ruční test
patří až do dalšího konkrétně schváleného DEV přechodu.

## Produktová pravidla

| Účet | Základní platnost | Prémiové volby |
|---|---|---|
| Běžný, včetně ostatních ne-Business rolí | Pevně 48 hodin | Nedostupné |
| Business bez ručního nároku | Pevně 48 hodin | Karta viditelná, zašedlá a neaktivní |
| Aktivní Business s ručním nárokem | Pevně 48 hodin | Prodloužení a propagace |

V kartě **Propagační funkce** jsou dvě nezávislé kombinovatelné volby:

- **Publikovat déle než 48 hodin**: celková platnost přesně3,4,5,6 nebo7 dní,
  tedy72/96/120/144/168 hodin. Bez této volby se čas nevybírá.
- **Propagovat Shout**: zároveň zvýraznění ve feedu a zařazení do carouselu.
  Jednotlivé dvě staré volby v novém formuláři nejsou.

Administrátor/owner podle dosavadních úrovní5/6 nárok ručně zapne či vypne
v Business administraci. Platí do ručního vypnutí. Schválení nebo opětovná
aktivace Business účtu samy prémium nevytvářejí. Role se kvůli prémii nemění.
Vypnutí zablokuje nové použití, ale již publikované Shouty doběhnou s původní
platností a propagací. Souběžné rozhodnutí a publikování mají transakční pořadí.

Limit dvou současných propagací na firmu napříč pobočkami zůstává.
Spojená propagace spotřebuje jedno místo; samotné prodloužení žádné.
Dosavadní intervaly a denní počty publikací zůstávají, stejně jako pobočky,
geografie, logo, feed, moderace a účtová retence. Staré Shouty se nepřepisují.

## Serverový nárok a operace

`businessProfiles/{uid}/entitlements/premium` obsahuje pouze schemaVersion1,
userId, active:boolean, revision:bezpečné celé číslo, updatedAt:Timestamp a
profileCreateTime:Timestamp pro přesnou vazbu na inkarnaci Business profilu.
Chybějící dokument znamená neaktivní nárok s revizí0. Poškozený nárok
nepovolí prémiové použití; nárok po náhradě rodiče nepřejde na nový účet.
Běžná48h publikace jej vůbec nečte, takže chyba
tohoto dokumentu nezablokuje běžný Shout ani nepřidá čtení navíc.

`setBusinessPremium` ověřuje Auth/App Check, aktuální způsobilost a úroveň
administrátora a Business identitu cíle včetně smazání. Aktivace vyžaduje
aktivní Business; vypnutí jde i při pozastavení. Porovnává expectedRevision.
Nárok, audit a potvrzení operace zapisuje v jedné transakci, celkem3 zápisy.
Audit používá dosavadní businessActivationAudits s applicationId cíle,
administratorId aktéra, action=setPremium, before/after.active a revision.
Do čtecího nároku se identita administrátora nekopíruje.

Sedmidenní potvrzení v serverOperations používá timed key, otisk normalizovaného
požadavku a createTime Business profilu. Opakování historického zapnutí vrátí
původní potvrzení, ale nikdy znovu nezapne později odebraný nárok. Nový účet
pod stejným UID nesmí převzít původní potvrzení. Dva správci nemohou oba
úspěšně změnit stejnou očekávanou revizi. Klient při nejasném výsledku drží
stejný požadavek; změna účtu ruší jeho místní oprávnění k opakování.

Při publikování jsou délka, obě spojené promo volby a případný nárok ověřené
ve stejné transakci jako zdroj, limity, indexový writer a potvrzení. Nárok
je tedy potřeba číst jen při skutečném prémiovém použití. Již úspěšný
createShout požadavek lze potvrdit i po odebrání nároku, bez nové publikace.

Kandidátní Rules dovolují jen přesné get vlastního nároku způsobilému Business
a administrátorovi/ownerovi. List, ostatní názvy entitlementů a veškeré klientské
zápisy včetně administrátorských jsou odmítnuté. Uživatelský profil nebo role
nedokážou nárok udělit. Audit se řídí stávajícími čtecími pravidly.
Jde o místní kandidátní Rules s emulátorovým ověřením, nikoli nové nasazení.

## Retence a účtový úklid

Platí původní konec veřejné platnosti →7 dní vlastní historie →60 dní archivu.
U nového48h Shoutu je konečný termín69 dní od vytvoření; u7denního nadále74.
Dřívější odstranění nebo závazný účtový termín mají původní přednost.
Nemění se právní verze ani přijetí podmínek.

Nárok patří do již rekurzivně procházeného Business podstromu. Existující
úklid vlastníka odstraní audit podle applicationId a potvrzení podle authorId;
úklid administrátora odstraní jeho potvrzení a scrubne administratorId podle
dosavadních etap. Nepřidáváme etapu ani nepřečíslováváme staré checkpointy.
Žádný nový TTL nebo Scheduler. Stávající úklid potvrzení zná setBusinessPremium
a zachovává původních7 dní. Nové složené indexy nejsou pro bodový nárok potřeba.

## Přechod a návrat – příprava

Server používá SHOUTOUT_BUSINESS_PREMIUM_PHASE, výchozí off. Aktivaci dovolí
pouze přesnému DEV projektu, ne implicitně emulátoru nebo jinému projektu.
Testy aktivují jádro explicitními místními parametry. Webový
serverBusinessPremium je false a vyžaduje při zapnutí DEV, App Check,
serverové publikování a dosavadní Business administraci.

Nový klient posílá publicationPolicyVersion2. Není součástí veřejného těla
Shoutu; patří do otisku požadavku. Připravené fáze:

| Fáze | Nové požadavky V2 | Dosavadní požadavky bez verze |
|---|---|---|
| off | Odmítnutí; existující potvrzení lze zopakovat | Dosavadní pravidla |
| compatibility | Nová pravidla včetně nároku | Dosavadní pravidla do přepnutí |
| active | Nová pravidla | Také pevná48h a nové kontroly; neslučitelné staré návrhy se odmítnou |
| rollback | Nová pravidla pro již otevřeného V2 klienta | Dosavadní pravidla pro návratový web |

Ruční správa nároku je připravená ve compatibility/active/rollback. Návrat
nemění publikovaný obsah, vydaná potvrzení ani zaznamenané nároky. Úplné
vypnutí off není kompatibilní návrat pro nová podání otevřeného V2 klienta.
Starší klient nesmí při aktivním režimu nově vytvořit24h Shout nebo samostatné
zvýraznění/okénko. Nový klient rozpozná chybu pravidel a doporučí znovu otevřít
formulář; původní dříve potvrzená operace se neztratí.

Konkrétní DEV pořadí Functions/Rules/webu, ověření starých revizí a vymezený
pilot jsou v [samostatném návrhu níže](#dev-proposal). V tomto místním balíku nevzniká živý nárok ani fixture.
Původní nasazený web7590b3c/backend7fbea3b zůstávají nezměněné.

<a id="local-results"></a>

## Místní ověření a další krok

Základní serverové jednotkové kontroly4/4; společné Node kontroly konfigurace
a nového jádra40/40. Business emulátorová sada46/46 bez přeskočení zahrnuje
novou publikaci, souběh, opakování, oprávnění a kandidátní Rules. Skutečný
pokračující účtový purge odstranil také nárok/audit/potvrzení v cíleném testu1/1.
Flutter analýza bez nálezů a cílené regrese124/124; zahrnují oba motivy, deset
jazyků, úzkou obrazovku a zvětšené písmo, klientské opakování a změnu účtu.
Nápověda pro novou variantu má vlastní překlady a ověření ve všech jazycích.
Formát a serverový lint prošly. Zdroj
[d4d4611](https://github.com/MikeyBeatz/ShoutOut/commit/d4d4611efc2e0f06037f046973c97c1098042001)
má úspěšné [úplné CI 47523158622](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47523158622); oba povinné joby a všechny úplné
kroky prošly. Nezávislé ověření zkontrolovalo přesné SHA, nepřeskočenou
Business sadu46/46, čtyři reporty ve třech artefaktech a jejich zdrojové hashe.
Součástí běžného CI jsou i již existující místní syntetické kapacitní kontroly;
žádná nová cloudová zátěž se tím nespustila.

Nejde o živou akceptaci ani uzavření celého MVP-18. Váhy a již hotové body
zachováváme; nové podklady připisujeme ke stávajícím úsekům. Dalším krokem
je schválení konkrétního návrhu DEV přechodu a teprve pak společný ruční pilot. Placené předplatné a platební systém zůstávají po MVP.

<a id="dev-proposal"></a>

## Návrh dalšího samostatného DEV úseku

Tento oddíl sám není souhlas s nasazením ani živými zápisy. Navazuje až po
úspěšném úplném CI přesných zdrojů a čerstvé inventuře shoutout-dev-46c81.

1. Připravit přesné kompatibilní/aktivační/návratové balíčky se zachováním
   všech ostatních serverových/webových voleb, CI/digest kontrolami a testy.
2. Přidat pouze setBusinessPremium (europe-west3, min0/max1, concurrency1,
   256MiB, timeout15s, Auth/App Check) a aktualizovat createShout i dosavadní
   cleanupOperationReceipts. Jejich ostatní prostředky i minutový plánovač
   zachovat. Nový secret, Auth účet, index ani TTL nejsou pro tento kontrakt potřeba.
3. Nasadit úzce vymezená čtecí Rules a kompatibilní server. Ověřit přesný zdroj
   a doběhnutí starých createShout revizí před vynucením nové délky.
4. Zapnout nový DEV web a aktivní serverový kontrakt; doložit shodu skutečných
   artefaktů. Žádné automatické odemčení stávajících Business účtů.
5. Pilot až při dostupném klientu: nejvýše3 nové Shouty pod stávajícími
   Bright_Otter_182/TestBusiness – běžný48h, neprémiový Business48h, prémiový
   Business3denní se společnou propagací. Před propagací čerstvě ověřit volná
   místa; původní obsah nesmazat kvůli testu. Odemčení i odebrání přes TestAdmin,
   bez plateb a změny rolí. Po odebrání nová karta zamčená, publikovaný test
   ponechá původní konec a propagaci. Ověřit také kompatibilní návrat čtení.
6. Vymezené testy odstranit běžně vlastníkem; historii, archiv a potvrzení
   ponechat původním lhůtám. Testovací nárok skončí neaktivní, audit rozhodnutí
   se nemaže kvůli návratu do původního stavu. Kvóty se neresetují.

Živý rozsah bude před provedením předložen uživateli jako jeden společný balík.
Produkce/main, jiné účty, služby, retence a odložené kapacitní testy jsou mimo něj.
