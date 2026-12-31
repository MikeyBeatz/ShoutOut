# ShoutOut – interní role, oprávnění a moderace

## Veřejné flairy a Founder entitlement

Veřejné flairy jsou pouze odvozené prezentační štítky a samy neudělují žádné
oprávnění. Zobrazují se jako `Business`, `Moderátor`, `Admin` a `Owner`;
`seniorModerator` používá veřejný štítek `Moderátor`. Founder je obchodní
entitlement oddělený od interních rolí a veřejných flairů.

Moderátorský účet bez `moderationScope` nemá implicitní globální oprávnění.
Globální zásah mají role 5–6 nebo role s explicitním `moderationScope.global`;
ostatní zásahy se porovnávají se seznamem zemí a subdivision.

Tento dokument je hlavním interním zdrojem pravidel pro role, postihy a
moderátorské postupy. Není určen jako veřejný právní dokument. Veřejná pravidla
komunity a zásady ochrany soukromí musí odpovídat skutečně nasazenému chování,
ale mají vlastní text a schvalovací proces.

## Stav dokumentu

V DEV jsou aktivní společná approve/escalate/resolve rozhodnutí, veřejné
i soukromé odstranění bez postihu, sankce/revokace a Business posuzování.
Server atomicky ověřuje aktéra, roli, rozsah, skupinu, audit a potvrzení.
Klientské piloty i jejich schválené úklidy jsou doložené v
[serverovém plánu](../MVP_SERVER_PLAN.md#moderation-business-dev-results).
Archivní podklad zůstává pro oprávněnou moderaci čitelný i po smazání originálu;
kontaktní dohledání je omezené na admin/owner.

Celý milník dosud není uzavřený. [Revize 27.11.2026](../operations/MVP_COMPLETED_WORK_REVIEW_2026-11-27.md)
potvrdila rozdíl některých privilegovaných přímých čtení při banu F-01,
který je po úplném CI [opravený v DEV](../operations/MVP_AUTHORITY_READ_FIX_2026-11-28.md).
F-04 má [uzavřený DEV přechod, pilot a úklid](../plans/MODERATION_QUEUE_COMPLETENESS.md#dev-pilot-complete):
stránky 50→52, společné vyřízení dvou hlášení, TestModerator/TestAdmin,
filtr CZ/DE a návrat po pauze v otevřené kartě. Zdroj 9df1b1b má úplné CI 46137813905.
Q-01 vlastník 28.11. rozhodl: způsobilá
moderace vidí metadata a důvody globálně, s volitelným filtrem místa/geohashe.
Výběr města využívá obalovou oblast poskytovatele a veřejný geohash; nejde
o přesný správní polygon ani nové oprávnění. Přesný ISO filtr země/kraje
je dostupný samostatně. Serverová rozhodnutí a přístup k archivnímu tělu mají
samostatné regionální ochrany. Živé sankční průchody přijaté jako TestAdmin
nejsou důkazem regionálního moderátora; tam trvají automatické testy a otevřená
společná ruční regrese.

Implementováno/testováno, nasazeno v DEV a produkčně přijato jsou oddělené
stavy. Produkční aktivace vyžaduje startovní bránu a kontrolu rolí, dat,
právních textů a kompatibilního návratu.

## Úrovně účtů

| Úroveň | Interní role | Účel | Stav |
|---:|---|---|---|
| 0 | návštěvník | Pouze přihlášení nebo registrace, bez veřejného náhledu | Implementováno |
| 1 | `user` | Běžný komunitní účet | Implementováno |
| 2 | `business` | Firemní profil, provozovny a publikování za pobočku | Schválení/zamítnutí/oprava/pozastavení/reaktivace mají serverový DEV průchod; předplatné a statistiky jsou pozdější plán |
| 3 | `moderator` | Každodenní moderace a dočasné postihy | Implementováno částečně |
| 4 | `seniorModerator` | Vedení moderace, dlouhé a trvalé bany, odvolání | Implementováno částečně |
| 5 | `administrator` | Správa systému, rolí, business účtů a dohled | Role implementována, technický dohled nasazen v DEV |
| 6 | `owner` | Nejvyšší bezpečnostní a organizační pravomoc | Role implementována, technický dohled nasazen v DEV |

Role jsou uložené v `accountRoles/{uid}`. Přihlášený klient může číst vlastní
roli, způsobilá moderace také jednotlivé role jiných účtů. Přímé klientské
zápisy rolí v DEV blokují [pravidla Firestore](../../firestore.rules).
Interní role spravuje nástroj Admin SDK `tools/set_role.mjs`. Business roli
přiděluje server při schválení žádosti. Kolekce `moderators` je pouze
dočasná kompatibilita se staršími vývojovými účty a považuje se za úroveň 3.

Stav účtu, například aktivní ban, omezení tvorby nebo čekající smazání, není
role a nesmí se ukládat jako role.

## Geografický rozsah moderace

- Země používají ISO 3166-1 alpha-2 (`CZ`, `DE`, `US`).
- Hlavní správní oblasti používají ISO 3166-2 (`CZ-10`, `US-CA`).
- V DEV doplňuje region server přes [Geoapify](../plans/GEOGRAPHY_DEV_ROLLOUT.md#dev-rollout-results).
  Při chybějícím ISO kódu kraje nelze příslušnost ke kraji odvodit z názvu
  města ani identifikátoru místa. [Výsledek pilotu](../plans/GEOGRAPHY_DEV_ROLLOUT.md#dev-pilot-complete).
- Moderátor a senior pracují v zemích a oblastech uvedených v
  `accountRoles/{uid}.moderationScope`.
- Admin a owner mají globální náhled; admin ho používá primárně pro dohled.
- [Server při rozhodnutí](../../functions/moderation_case_decision.js)
  [ověří rozsah](../../functions/remove_reported_private_reply.js) nezávisle
  na filtru fronty. Role 3 a 4 bez platného `moderationScope` nemohou
  chybějící oprávnění nahradit pouhým členstvím ve staré kolekci.
- Shout bez dokončeného serverového obohacení nemůže moderátor s omezeným
  rozsahem postihnout. Admin a owner mohou globálně řešit chybu obohacení.

Webová sekce **Shouty** nabízí přidělené regiony. Admin a owner mohou zadat
libovolnou zemi, ISO 3166-2 oblast nebo zobrazit celý svět.
V [náhledu polohy](../operations/WEB_REGRESSION_2026-12-13.md#staff-region-search-dec30)
rozhoduje právě zvolená oblast. Při výběru `CZ-42` musí mít návrh doložený
Ústecký kraj, i když má pracovník přidělené také celé Česko. Teprve samostatná
volba `CZ` dovolí hledat ve všech krajích. Výběr jiného regionu zruší ruční
bod a návrhy. Vzdálenost dále zužuje seznam Shoutů uvnitř regionu.
Ruční poloha nemění polohu ve feedu ani při publikaci.

Webová sekce **Hlášení** je jedna společná pracovní fronta. Umožňuje filtrovat
Shouty, komentáře a soukromé odpovědi a řadit podle počtu hlášení, nejnovějších
nebo nejstarších případů. Více otevřených hlášení stejného obsahu se seskupí;
po úspěšném rozhodnutí se uzavřou všechna hlášení daného obsahu. Zrušené nebo
neúspěšné rozhodnutí je nesmí uzavřít.

Přehled pracovního prostoru odkazuje na stejné sekce jako boční navigace:
**Hlášení**, **Postihy**, **Hlášení chyb** a pro administrátora nebo ownera
také **Business ověření**. Hlášení chyb jsou uživatelské zprávy z
`bugReports`; nejsou smíchána s interními technickými logy klienta.

Detail případu obsahuje jednu roletku rozhodnutí. Vedle odstranění obsahu a
postihů dostupných dané roli nabízí také tyto výsledky:

- **Bez postihu – obsah je v pořádku** uzavře všechna seskupená hlášení a vytvoří
  neměnný záznam v `moderationClearances`. Stejný shout, komentář nebo soukromou
  odpověď potom nelze znovu nahlásit.
- **Odeslat senior moderátorovi** změní otevřená hlášení na `escalated`, uloží
  autora a čas eskalace a předá případ do fronty senior moderátorů. Běžnému
  moderátorovi se takový případ už ve frontě nezobrazuje.

Rozhodnutí může obsahovat interní poznámku. U velkých případů server
[dokončuje vyřízení po dávkách](../plans/MODERATION_QUEUE_COMPLETENESS.md)
nejvýše 50 hlášení. Pokračování zachová původní rozhodnutí a neudělí postih podruhé.

## Matice oprávnění

Legenda: **Ano** – běžná pravomoc, **Dohled** – kontrola bez běžného zpracování,
**Nouzově** – pouze mimořádný zásah s povinným důvodem a auditem, **Návrh** –
role může případ eskalovat, ale ne dokončit.

| Oprávnění | User 1 | Business 2 | Moderátor 3 | Senior 4 | Admin 5 | Owner 6 |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Používat komunitní funkce | Ano | Ano | Ano | Ano | Ano | Ano |
| Spravovat vlastní business profil | Ne | Ano | Ne | Ne | Dohled | Dohled |
| Prohlížet moderátorskou frontu | Ne | Ne | Ano | Ano | Dohled | Dohled |
| Uzavřít hlášení | Ne | Ne | Ano | Ano | Nouzově | Nouzově |
| Skrýt závadný obsah | Ne | Ne | Ano | Ano | Nouzově | Nouzově |
| Obnovit skrytý obsah | Ne | Ne | Navrženo | Ano | Nouzově | Nouzově |
| Udělit varování | Ne | Ne | Ano | Ano | Nouzově | Nouzově |
| Omezit tvorbu do 30 dnů | Ne | Ne | Ano | Ano | Nouzově | Nouzově |
| Omezit tvorbu do 90 dnů | Ne | Ne | Ne | Ano | Nouzově | Nouzově |
| Ban do 30 dnů | Ne | Ne | Ano | Ano | Nouzově | Nouzově |
| Ban do 90 dnů | Ne | Ne | Ne | Ano | Nouzově | Nouzově |
| Trvalý ban | Ne | Ne | Návrh | Ano | Nouzově | Nouzově |
| Zrušit zásah jiného moderátora | Ne | Ne | Ne | Navrženo | Nouzově | Nouzově |
| Řešit odvolání | Ne | Ne | Ne | Navrženo | Dohled | Dohled |
| Kontrolovat práci moderátorů | Ne | Ne | Ne | Navrženo | Ano | Ano |
| Prohlížet technické chyby aplikace | Ne | Ne | Ne | Ne | Ano | Ano |
| Pozastavit moderátorskou roli | Ne | Ne | Ne | Ne | Navrženo | Ano |
| Přidělit moderátora | Ne | Ne | Ne | Ne | Navrženo | Ano |
| Přidělit administrátora | Ne | Ne | Ne | Ne | Ne | Navrženo |
| Měnit auditní historii | Ne | Ne | Ne | Ne | Ne | Ne |

Administrátor není běžný supermoderátor. Jeho hlavní odpovědností je provozní
dohled, nastavení systému, role, business účty, monitoring a řešení zneužití
moderátorských pravomocí. Přímá moderace administrátorem je nouzová operace.

Administrátor a owner mají v DEV [samostatnou sekci](../../lib/src/moderation.dart)
pro žádosti (`pending_email`, `checking`), aktivní a pozastavené Business
účty. [Server](../../functions/business_review.js) před schválením ověří
skutečný stav e-mailu v Auth. Zobrazení žádosti ve frontě samo ověření
nenahrazuje. Schválení atomicky vytvoří roli úrovně 2, aktivní profil,
první pobočku a audit. Místo působení může být i celé město podle volby firmy.

Zamítnutí i pozastavení vyžadují důvod. Zamítnutou žádost může žadatel
opravit a znovu podat ze stejného účtu. Pozastavení zachová roli a firemní
údaje, zablokuje nové publikování a propagaci. Účet může znovu aktivovat
administrátor nebo owner. [Pravidla ručního posouzení](BUSINESS_VERIFICATION.md)
a [výsledky DEV](../MVP_SERVER_PLAN.md#moderation-business-dev-results).

## Webové pracovní prostředí

Všichni používají stejné Firebase přihlášení. Pojmenovaná trasa `/admin`
(ve výchozím Flutter web režimu `/#/admin`) po
přihlášení načte `accountRoles/{uid}` a podle role sestaví pracovní navigaci.
Běžný uživatel ani business účet do pracovní části přístup nemají.

- Moderátor vidí přehled, hlášení a historii postihů.
- Senior moderátor používá stejné prostředí s vyššími pravomocemi postihů.
- Administrátor a owner mají navíc Business ověření a při aktivním
  archivu také Neveřejný archiv. [Systémový dohled](../operations/WEB_REGRESSION_2026-12-13.md#moderation-repair-dec30)
  je [v DEV](../operations/WEB_ENVIRONMENTS.md#technical-logs-dev) dostupný jen těmto dvěma rolím.
  Vyžaduje potvrzený audit otevření a novou kontrolu role a účtu pro každou stránku.
  Hlášení chyb od uživatelů jsou samostatná sekce.
- Business rozhodnutí volají v DEV chráněnou funkci `reviewBusinessApplication`.
  Správa interních rolí je samostatný proces.
- Sekce Uživatelé umožňuje vyhledat přesné UID nebo přezdívku a zobrazit roli,
  aktivní ban či omezení, historii, snímky obsahu a audit zrušení.

Na široké obrazovce se používá postranní navigace, na úzké
[výsuvná nabídka v záhlaví](../../lib/staff_navigation.dart).
Mobilní moderátorský vstup zůstává dostupný pro rychlé zásahy.

## Typy postihů

### Varování

Varování je zaznamenané upozornění bez automatického omezení účtu.
[Server](../../functions/moderation_sanctions.js) ukládá do `warnings` pouze
`userId`, `moderatorId`, `reason`, `sanctionId` a `createdAt`. Příjemce tedy
může získat identifikátor moderátora. [Moje varování](../../lib/src/moderation.dart)
zobrazuje důvod. Odkaz na zdrojové hlášení je v interním záznamu `sanctions`.
Při varování z fronty obsahuje `reports.moderatorNote` stejný důvod určený
příjemci. Rozepsaná poznámka jiné volby do něj nesmí přejít.
[Ověření rozsahu přístupu](../operations/WEB_REGRESSION_2026-12-13.md#regional-warning-dec28).

Stav: **implementováno**.

### Omezení tvorby obsahu

Jedno společné omezení blokuje:

- vytváření Shoutů,
- vytváření komentářů a odpovědí v komentářích,
- vytváření soukromých odpovědí.

Omezený uživatel může dál číst obsah, reagovat, ukládat, hlásit obsah a
spravovat svůj profil. V aplikaci vidí důvod a datum konce omezení.

Předvolby moderátora jsou 1, 7 a 30 dní. Senior moderátor má v serverovém
režimu také předvolbu 90 dní při [přímém zásahu](../../lib/src/moderation_sanctions.dart)
i při [rozhodnutí o hlášení](../../lib/src/staff_reports.dart).

Stav: **implementováno částečně**.

### Ban účtu

Ban úplně uzamkne účet. Po otevření aplikace se místo obsahu zobrazí:

- informace, že účet byl zablokován,
- důvod,
- konec blokace nebo informace o trvalém banu,
- číslo moderátorského rozhodnutí,
- možnost odhlášení.

Kontrola aktivního dokumentu `bans/{uid}` je součástí společného autentizačního
vstupu aplikace, takže platí pro běžné rozhraní i trasu `/admin` a reaguje na
zrušení postihu bez nového přihlášení. Dočasný ban se po uplynutí `expiresAt`
už neuplatní; dokument bez konce platnosti se považuje za trvalý. Pokud klient
stav banu nedokáže bezpečně načíst, nepustí účet dál a nabídne pouze odhlášení.

Moderátor může udělit ban na 1, 7 nebo 30 dní. Senior moderátor navíc na 90 dní
nebo trvale. Možnost podat odvolání ještě není implementována.

Stav: **implementováno částečně**.

## Povinný záznam postihu

Každý nový postih vytvořený moderátorským rozhraním má dokument
`sanctions/{sanctionId}` s následujícími údaji:

- postižený uživatel,
- typ postihu,
- důvod,
- čas vytvoření,
- konec platnosti nebo příznak trvalého banu,
- moderátor,
- zdrojové hlášení,
- počet dřívějších dohledaných postihů,
- stav postihu,
- plánované datum odstranění `purgeAt`.

Postih může vzniknout z uživatelského hlášení (`sourceType: report`) nebo z
vlastního zjištění moderátora (`sourceType: moderatorObservation`). Přímá
moderace je dostupná přes tlačítko se štítem v detailu Shoutu a u komentáře.
Moderátor musí vybrat druh postihu a ručně uvést konkrétní důvod.

Záznam uchovává také `sourceContentType`, `sourceContentId` a `contentSnapshot`.
[Server](../../functions/moderation_sanctions.js) při dostupném archivním důkazu
ukládá do snímku identifikátory a odkaz na důkaz. Jinak může snímek obsahovat
i samotný obsah. Pole snímku zaniká se záznamem postihu. Odkaz neprodlužuje
vlastní retenční lhůtu archivního důkazu.

Podle [pravidel MVP-21 v DEV](../plans/MVP_21_LEGAL_REVIEW.md#dev-release) čte
`sanctions/{id}` jen oprávněná moderace. I identifikátor `sourceReportId`
může obsahovat UID oznamovatele. Dotčený uživatel čte vlastní varování
z `warnings/{id}` nebo údaje o aktivním omezení či zákazu z dokumentů níže.
Odůvodnění vidí i dotčený uživatel. Neuvádět v něm totožnost oznamovatele
ani interní poznámky. V DEV zbývá ověřit oddělení uživatelského oznámení
od interního záznamu při skutečném přihlášení.

V [úpravě z 27. prosince](../plans/MVP_21_LEGAL_REVIEW.md#owner-history-and-reasons)
má rozhodovací formulář oddělené texty. Při přepínání mezi akcemi zůstává
interní poznámka v příslušném poli. Do důvodu postihu napiš vlastní
vysvětlení určené dotčenému uživateli. Při zrušení postihu je důvod také
čitelný dotčeným účtem. Při nejistém výsledku se opakuje původní žádost
se stejným textem. Opakování nepoužívej ke změně rozhodnutí.

Aktivní omezení je současně uloženo v `contentRestrictions/{uid}` a aktivní ban
v `bans/{uid}`. Zápis historie a případná změna aktivního postihu jsou
součástí stejné serverové transakce. Přímé zápisy klienta v DEV pravidla
odmítnou.

Vlastník 23. listopadu schválil ochranu silnějšího aktivního postihu. Nové
rozhodnutí se vždy zaznamená do historie, ale kratší nebo stejně dlouhý postih
nepřepíše delší či trvalý aktivní ban/omezení. Ban a omezení tvorby se posuzují
samostatně; zrušení je výslovná auditovaná akce a neobnovuje automaticky starší
historické postihy. [Serverové vynucení](../../functions/moderation_sanctions.js)
ověřil [pilot v DEV](../MVP_SERVER_PLAN.md#moderation-business-dev-results)
pod TestAdmin. Regionální oprávnění se posuzují zvlášť.

### Zrušení aktivního postihu

Zrušení je implementováno jako dokument
`sanctionRevocations/{sanctionId}`. Ve stejné atomické operaci se odstraní
pouze aktivní dokument z `bans/{uid}` nebo `contentRestrictions/{uid}`.
Původní dokument v `sanctions` zůstává beze změny.

- Moderátor může zrušit pouze svůj vlastní dočasný aktivní postih.
- Senior moderátor může zrušit i aktivní postih jiného moderátora
  nebo trvalý zákaz, pokud splňuje [hierarchii vůči cílovému účtu](../../functions/moderation_sanctions.js).
- Zrušení vyžaduje povinný důvod.
- Nelze vytvořit druhé zrušení stejného rozhodnutí.
- Hierarchii při rozhodnutí kontroluje server. Přímý zápis klienta blokují Rules.

## Četnost a opakování

Moderátor má při rozhodování znát počet dřívějších postihů a jejich typy.
Současná implementace ukládá `previousSanctionsCount` do nového postihu a při
výpočtu čte nejvýše 50 dostupných záznamů uživatele.

Moderátorské rozhraní v DEV [stránkuje historii](../../lib/src/moderation_queue.dart)
po nejvýše 50 postizích napříč účty i pro konkrétní účet. V detailu účtu
zobrazuje aktivní postihy nahoře, i když jsou starší než první stránka.
Před novým varováním, omezením nebo banem ukáže potvrzení s cílovým účtem,
důvodem a počtem dřívějších postihů.

Navržený serverový stav bude udržovat klouzavé počty za 30, 180 a 365 dní.
Počet postihů může doporučit eskalaci, ale nesmí bez lidského posouzení
automaticky udělit trvalý ban.

## Retence

Aktuální pracovní retenční lhůty:

| Typ | Plánované odstranění detailu |
|---|---|
| Varování | 180 dní od vytvoření |
| Omezení tvorby | 365 dní po skončení |
| Dočasný ban | 730 dní po skončení |
| Trvalý ban | Po dobu blokace a následně podle procesu smazání účtu |

U varování počítá server `purgeAt` na interním záznamu `sanctions`.
Navázaná kopie `warnings` vlastní `purgeAt` nemá. Test termínu nedokládá
fyzické smazání obou dokumentů. [Úklid při mazání účtu](../../functions/moderation_retention.js)
řeší odstranění důvodu z navázané kopie samostatně. Po odstranění osobní
historie lze dlouhodobě uchovat pouze anonymní souhrnné statistiky bez vazby na
konkrétní účet. Lhůty musí být před produkcí právně posouzeny a sladěny s
veřejnými dokumenty.

## Povinný postup moderátora

1. Ověřit obsah hlášení a související kontext.
2. Zkontrolovat historii postihů a případné opakování.
3. Zvolit nejmírnější postih, který přiměřeně chrání komunitu.
4. Uvést konkrétní a srozumitelný důvod.
5. U dlouhého nebo trvalého banu znovu potvrdit cílový účet a důkazy.
6. Neřešit případ, ve kterém je moderátor osobně zainteresovaný.
7. Eskalovat nejasný, závažný nebo právně citlivý případ senior moderátorovi.

## Bezpečnostní zásady

- Moderátor nesmí udělit postih sobě ani účtu se stejnou nebo vyšší
  správcovskou úrovní. [Server](../../functions/moderation_sanctions.js)
  ověřuje cílový účet při provedení postihu. [Ochrana zámku ve frontě](../plans/MODERATION_QUEUE_COMPLETENESS.md#target-lock-dec31)
  kontroluje také zahájení rozhodnutí.
- Nikdo nesmí upravovat nebo mazat auditní historii z klienta.
- Každý nouzový zásah administrátora nebo vlastníka musí mít důvod a zvláštní
  auditní označení; nouzové rozhraní ještě není implementováno.
- Citlivé moderátorské operace mají být v produkci přesunuty do důvěryhodné
  serverové brány.
- Admin a owner účty mají před produkcí povinně používat vícefaktorové ověření.

## Změna těchto pravidel

Každá změna rolí, pravomocí, délky postihu nebo retence musí současně upravit:

1. tento dokument,
2. Firestore Rules a jejich negativní i pozitivní testy,
3. klientské nebo webové rozhraní,
4. `../TODO.md`, pokud část procesu ještě vyžaduje server,
5. veřejné právní nebo komunitní dokumenty, pokud se jich změna týká.
