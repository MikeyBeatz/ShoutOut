# Produktové a uživatelské toky

Dokument popisuje toky [ověřeného vývojového webu](../PROJECT_STATUS.md#posledni-overene-nasazeni).
Rozložení obrazovek doplňuje [specifikace UI](UI_SPECIFICATION.md).

## Běžná registrace

1. Už na přihlášení lze vybrat jeden z [deseti jazyků](../../lib/app_locale.dart).
   Výslovná volba na zařízení přetrvá odhlášení i restart. Bez ní se použije
   podporovaný jazyk zařízení, jinak čeština.
2. Registrace vyžaduje e-mail, heslo nejméně 10 znaků a shodné potvrzení.
3. V DEV před vytvořením účtu zasahuje [ochrana registrace](../operations/REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-c90-result).
   Během dočasného omezení zůstane formulář otevřený s vysvětlením.
   Při úspěchu Firebase Authentication vytvoří účet a aplikace odešle ověřovací e-mail.
4. Dokud `emailVerified` není pravda a není obnoven ID token, Firestore profil se
   nevytváří a aplikace zůstává na kontrole e-mailu.
5. Uživatel přijme aktuální podmínky, zásady ochrany soukromí a komunitní pravidla.
   V DEV se [souhlas](../../lib/legal_policy.dart) ukládá jako `acceptance_2026_11_27`.
   Bez přijetí se lze odhlásit nebo zvolit smazání vlastního účtu.
6. Uživatel vybere přezdívku a avatar. [Server](../../functions/nickname.js)
   odvodí normalizovaný klíč, ověří jeho dostupnost a v jedné transakci vytvoří
   rezervaci, soukromý profil i veřejný profil.
7. Uživatel vstoupí do feedu. [Automatický průvodce](../../lib/interactive_tutorial.dart)
   je vypnutý, témata nápovědy jsou dostupná z Profilu.

Právní brána rozlišuje potvrzený chybějící souhlas od prázdné offline cache.
Z prázdné cache zobrazí načítání, dokud server nepotvrdí, že aktuální souhlas
opravdu chybí. Metadata změn odebírá stejným sdíleným listenerem; změna pouze
`isFromCache` nebo `hasPendingWrites` proto nezůstane přehlédnutá. Dříve
potvrzený souhlas lze použít z cache, ale neodeslaný lokální zápis ještě
neotevře aplikaci. Chyba streamu zobrazí nedostupnost služby místo formuláře
souhlasu nebo přístupu do aplikace.

Ověřovací e-mail lze znovu odeslat. Volba **Zrušit registraci a začít znovu**
vyžaduje opětovné zadání hesla. Po odstranění nedokončeného účtu se aplikace
vrátí na přihlášení. Reset hesla vrací neutrální zprávu bez prozrazení
existence účtu. Dokončený profil používá samostatný
[postup smazání účtu](#smazání-a-retence).

## Business registrace

V DEV je aktivní serverBusinessReview a jeho autoritativní Rules brána:
[zamítnutí/opětovné podání a pozastavení](../MVP_SERVER_PLAN.md#moderation-business-dev-results).
Oprava předvyplní původní údaje bez založení dalšího Auth účtu. Pozastavený
Business zachová profil a navigaci, s důvodem a blokací nového publikování;
role zůstane Business. [Identita firmy a adminské opravy](../plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#client-pilot-complete)
mají uzavřený DEV pilot. Produkce má vlastní dosud otevřenou vydávací bránu.

Business registrace je samostatný formulář ve stejném vizuálním stylu. Obsahuje:

- zemi a lokální registrační identifikátor,
- oficiální název a fakturační adresu firmy,
- kontaktní e-mail použitý také pro Authentication,
- povinnou první pobočku/provozovnu s vlastním názvem,
- polohu pobočky vybranou ze seznamu Geoapify (adresu nebo například město
  jako oblast působnosti), z níž se uloží souřadnice a geohash,
- heslo a potvrzení.

Po odeslání vznikne Authentication účet, paralelně se uloží
`businessApplications/{uid}` ve stavu `pending_email` a odešle ověřovací e-mail.
Dokud uživatel odkaz nepotvrdí, nepokračuje stejně jako u běžné registrace. Po
potvrzení se obnoví Firebase uživatel i ID token a zobrazí se samostatný stav
čekající Business žádosti; běžný profilový onboarding se neotevře. Brána se
uvolní až po důvěryhodném přidělení role `business` a vytvoření aktivního
`businessProfiles/{uid}`. Klient si roli nikdy nepřidělí. Současná vývojová
verze aktivuje firmu až serverovým rozhodnutím administrátora/ownera; pravidla
ručního posouzení jsou v [ověření Business](BUSINESS_VERIFICATION.md).

Stav nové neaktivní Business žádosti se po potvrzení e-mailu zobrazí přímo z
`businessApplications/{uid}`. Kontroly role a Business profilu se načítají až
pro schválenou nebo pozastavenou firmu.

Po potvrzení e-mailu se [klient](../../lib/auth_gate.dart) pokusí převést žádost
z `pending_email` do `checking`. Administrátor nebo owner vidí ve frontě oba
stavy. Po ruční kontrole firmy a pobočky rozhodne o žádosti. Při schválení
server ověří e-mail v Auth a jedinečnost firmy, atomicky vytvoří Business
roli, profil, první pobočku a audit. Prémium se tím nezapne.

Expirovaný ověřovací odkaz není slepá ulička: obrazovka ověření umožňuje
odeslat nový odkaz nebo po opětovném zadání hesla registraci zrušit. Stejné
zrušení je dostupné i na obrazovce čekající Business žádosti. Žádost se
označí `cancelled`, Authentication účet se odstraní a e-mail lze znovu použít.
Při zapnuté serverové Business bráně se nenabízí staré nouzové klientské
potvrzení e-mailu. Server při schválení ověřuje skutečný ověřený Auth kontakt;
samotné pole žádosti jej nenahrazuje.

Registrace sděluje ruční posouzení a zobrazení stavu/důvodu v aplikaci.
E-mail s rozhodnutím ani kontrola přes veřejný registr nejsou implementované;
povinný ověřovací e-mail při registraci tím není dotčen. Adminský rozhodovací
dialog má zavřené rozbalovací pokyny, které nenahrazují serverové kontroly.

Ověřovací e-maily používají výslovnou návratovou adresu hlavního Hostingu.
Vlastní webový action handler ShoutOutu na `/auth/action` přečte jednorázový
`oobCode` a obsluhuje všechny režimy sdílené globální Action URL: ověření
e-mailu, reset hesla a obnovení nechtěně změněné e-mailové adresy. Pravdivě
rozliší úspěch, neplatný, použitý nebo expirovaný odkaz. Firebase šablony musí
mít nastavenou tuto vlastní action URL; `ActionCodeSettings.url` je pouze
návratová adresa po zpracování, nikoli adresa handleru. Action kód proto
zpracová Firebase právě jednou a po úspěchu nabídne návrat do aplikace; klient
jej znovu neaplikuje.
Handler je na Hostingu nasazený, ale vývojový projekt odmítá uložit výchozí
domény `web.app` i `firebaseapp.com` jako vlastní globální Action URL. Do
připojení vlastní domény proto nové e-maily nadále používají výchozí Firebase
handler; přepnutí se nesmí provést jen pro ověřovací šablonu, protože globální
URL obsluhuje také reset hesla a obnovení změněného e-mailu.

Historický vývojový nástroj `activate:business` pro `pending_email` stojí
mimo běžný tok. Dnešní administrátorské rozhraní v DEV používá
[`reviewBusinessApplication`](../../functions/business_review.js).

## Vytvoření Shoutu

Společná pole jsou nadpis (1–60 znaků), text (1–220 znaků) a jedna nebo
dvě kategorie. Počáteční malé písmeno nadpisu se při zápisu změní na velké.
Běžný účet publikuje z aktuální polohy zařízení. Do nového Shoutu se uloží
[veřejné souřadnice na tři desetinná místa](../plans/GEOGRAPHY_MVP_READINESS.md#nearby-dec29)
a geohash. Business účet vybere aktivní,
nesmazanou pobočku s mapovou polohou. Autor i poloha Shoutu odpovídají pobočce.

Při vzdálenosti menší než 100 metrů se na kartě zobrazí „V okolí“.
Od 100 metrů se zobrazí číselný údaj. Neznámá vzdálenost se vynechá.

[Základní platnost nového Shoutu je 48 hodin](../plans/BUSINESS_PREMIUM_48H.md).
[Prémium v DEV zapíná administrátor nebo owner pro každou pobočku zvlášť](../plans/BUSINESS_BRANCH_PREMIUM.md#branch-pilot-complete).
Teprve po výběru pobočky s aktivním nárokem lze rozbalit **Propagační funkce**.
Prodloužení na 3–7 celých dní lze kombinovat s volbou **Propagovat Shout**,
která současně zvýrazní kartu a zařadí ji do carouselu. Prodloužení samo
nečerpá žádné ze [dvou promo míst společných celé firmě](../plans/BUSINESS_PROMO_LIMIT.md).
Vypnutí prémia nemění už publikované Shouty.

Po úspěšném publikování [klient](../../lib/src/home.dart) zavře formulář,
ukáže vlastní Shout nahoře pod **Právě publikováno** a obnoví feed.
Při odmítnutí kvůli limitu zůstane formulář vyplněný. Po uvolnění limitu
lze odeslání zopakovat. [V DEV platí tyto publikační limity](../plans/BUSINESS_BRANCH_PUBLICATION_LIMITS.md#functional-pilot-complete).

| Akce | Běžný účet | Business účet |
|---|---:|---:|
| Odstup mezi Shouty | 2 minuty | 2 minuty na pobočku |
| Shouty za 24 hodin | 50 | 50 na pobočku |
| Komentáře | 10 sekund, 60/h | stejné |
| Soukromé odpovědi | 10 sekund, 60/h | stejné |
| Hlášení | 1 minuta, 20/den | stejné |
| Ostatní interakce | 1 sekunda, 120/h | stejné |

Pobočky si navzájem neblokují publikování. Prémium nezvyšuje publikační
limity. Server ukládá čerpání limitu a obsah atomicky. Omezení tvorby
blokuje nové Shouty, komentáře a soukromé odpovědi. Čtení zůstává dostupné.

**Historie.** Starý formulář s výchozími 2 hodinami, běžným maximem 24 hodin
a samostatnými volbami zvýraznění a okénka patří ke kompatibilnímu režimu.
Původní firemní limit 500 za 24 hodin a odstup 1 sekunda v DEV již neplatí.

## Feed a řazení

[Prostorový feed v DEV](../plans/feed/B4_DEV_ROLLOUT.md#feed-final-acceptance-complete)
načítá stránky po nejvýše 50 položkách a filtruje blokované autory. Vyžaduje
polohu. Pokud ji nezíská a nemá použitelný starší bod, zobrazí důvod
a možnost opakování. Při použití poslední známé polohy na to upozorní.

Přímo ve feedu se vybírá kategorie a řazení **Nejblíž**, **Top**, **Končící**
nebo **Sledované**. Výběr se zachová při přechodu mezi kartami.
[Maximální vzdálenost příspěvků](../../lib/feed_distance_help.dart) je
v Profilu pod **Systém** a ukládá se k účtu. Výchozí je 50 km, volby jsou
1, 3, 5, 10, 20 a 50 km. Ani prázdný feed nepřekročí zvolenou vzdálenost.
Propagační okénka respektují osobní limit a zároveň nejvýše 20 km.

Pouze **Nejblíž** řadí nepřečtené Shouty před přečtené. Příchozí novinky
signalizuje ovládání obnovy, aby samy neposouvaly rozečtený seznam.
[Přečtení](../operations/FEED_STARTUP_VISIBILITY_2026-11-30.md#client-accepted)
vyžaduje aktivní zobrazení celého obsahu po dobu alespoň jedné sekundy.
Samotný zkrácený náhled nestačí.

## Detail, komentáře a reakce

Detail používá stejné údaje a ovládání jako karta ve feedu. Uživatel může:

- like/dislike Shout nebo komentář; druhá stejná reakce ji odstraní,
- uložit Shout vlaječkou,
- napsat veřejný komentář,
- odpovědět veřejně na konkrétní komentář,
- poslat soukromou odpověď autorovi Shoutu nebo komentáře,
- nahlásit obsah nebo zablokovat autora.

Detail zapíná `showFullContent` sdílené ShoutCard, takže nadpis ani text
nemají řádkové omezení. Náhled ve feedu má nejvýše dva řádky nadpisu
a tři řádky textu. Mobilní šířku a zvětšené písmo pokrývají widget testy.

Veřejný komentář a aktualizace `commentsCount` vznikají atomicky. Totéž platí
pro reakce, uložení a jejich souhrnné čítače. Soukromá odpověď veřejný čítač
nezvyšuje. V běžném detailu ji vidí pouze účastníci. Samotná role administrátora
přístup k cizí konverzaci nedává. [Oprávněná moderace](INTERNAL_MODERATION.md) smí
otevřít konkrétní nahlášenou odpověď přes příslušné hlášení.

## Follow, ukládání a veřejný profil

Kliknutí na přezdívku otevře veřejný profil s aktuální identitou a aktivními
Shouty. Nabízí Follow/unfollow, blokaci a hlášení účtu. Blokace současně ukončí
Follow. Karta **Sledované** obsahuje dvě sekce:

- Shouty označené vlaječkou; po expiraci zmizí z aktivního seznamu,
- sledované profily a jejich aktivní Shouty.

Řazení „Sledované“ ve feedu umístí Shouty sledovaných autorů před ostatní a
uvnitř skupin zachová zvolená pravidla.

## Oznámení

Kategorie nastavení: komentáře/odpovědi, reakce, soukromé odpovědi, Shouty
sledovaných profilů a Shouty v okolí. Poslední dvě kategorie jsou připravené v
UI, ale zatím se bez serverového fan-outu nevytvářejí.

Funkční in-app události jsou reakce na Shout, komentář na vlastní Shout,
odpověď na komentář, soukromá odpověď a reakce na komentář. Vlastní aktivita
oznámení nevytváří. Opakované události stejného typu a cíle se slučují,
zvyšují počet a znovu označí souhrn jako nepřečtený. Kliknutí otevře živý detail
a u komentářové události poslední relevantní komentář. Nedostupný Shout zobrazí
srozumitelnou hlášku.

## Profil a systém

Profil zobrazuje přezdívku, aktuální avatar a datum vzniku účtu. Při první
změně přezdívky není čekací doba, poté mezi změnami musí uplynout 30 dní.
[Serverová změna](../operations/NICKNAME_GUARD_INTEGRATION.md#dev-pilot)
v jedné transakci uvolní starou rezervaci, založí novou a aktualizuje oba
profily. Při kolizi zůstane původní jméno zachované.

**Upravit profil** obsahuje změnu přezdívky, avatara a hesla i smazání účtu.
Aktivní Business může místo avatara použít [vlastní logo](../plans/BUSINESS_LOGO_RUNTIME_READINESS.md#dev-pilot-complete)
i bez prémia. **Systém** obsahuje jazyk, maximální vzdálenost příspěvků,
preference oznámení a vzhled podle systému, světlý nebo tmavý. Právní
informace jsou oddělené od uživatelské nápovědy.

## Business profil a pobočky

Dlaždice Business je viditelná pouze roli 2. Obsahuje:

- veřejný a oficiální název, registrační číslo, VAT ID a fakturační údaje,
- seznam poboček,
- historii bezplatné propagace.

Tokenová sekce je odstraněná. Klient nezobrazuje nákupy, faktury ani prázdné
statistiky. Business účet je bezplatný. [Platby a měsíční fakturace](../plans/roadmap/BUSINESS_MONETIZATION.md)
patří po MVP.

Pobočka má název, adresu z Geoapify, bod, geohash, stav geokódování a příznaky
aktivity a odstranění. Pozastavená nebo odstraněná pobočka se k publikování
nenabízí. Změnu místa je třeba znovu vybrat z našeptávače. Stav
`geocodingStatus: verified` znamená vybranou mapovou polohu. Firma může
zvolit i celé město, fyzická přítomnost na adrese se neověřuje.

## Moderace a technický dohled

Moderátorské toky, hierarchii, sankce, regionální rozsah a audit popisují
[pravidla moderace](INTERNAL_MODERATION.md). Role 3–4 řeší chování a obsah. Technické chybové logy
smějí prohlížet pouze administrator a owner. Každé otevření má vytvořit audit.
[Místní kandidát](../operations/WEB_REGRESSION_2026-12-13.md#moderation-repair-dec30)
načte chyby teprve při výběru dohledu. Obnova začíná nový audit,
další stránka a opakování po chybě používají původní. Odchod nebo skrytí
karty zruší zobrazení dat. Dohled lze zapnout jen v profilu DEV.

## Smazání a retence

[Smazání dokončeného účtu](../plans/accounts/ACCOUNT_DELETION_REMAINING_PLAN.md#aktualni-stav)
v DEV vyžaduje nové ověření uživatele. Žádost přepne účet do blokujícího
stavu. Po odstranění přihlášení v Auth se uživatel vrátí na přihlašovací
obrazovku. Server po ověření odstranění účtu v Auth pokračuje skrytím obsahu,
úklidem a anonymizací. Při nové registraci se stejným e-mailem se původní
obsah na nový účet nepřenese.

[Závěrečný úklid účtu](../plans/accounts/ACCOUNT_RETENTION_PURGE_PLAN.md)
má u nových žádostí termín 60 dní od vytvoření žádosti na serveru. Zahrnuje
profily, související data, archiv, soubory a dosud vlastněnou přezdívku.
Zůstává minimální veřejná značka odstranění a anonymní technický kontext
cizích konverzací. [Historický opravný nástroj R6b](../plans/feed/FEED_RUNTIME_PROPOSAL.md#r6b-results)
má samostatné podmínky, běžný klient jej nepoužívá.

[Životní cyklus jednotlivého Shoutu](../plans/accounts/ARCHIVE_LEGACY_DEV_ASSESSMENT.md#archive-dev-pilot-results)
začíná uložením neveřejné kopie při vytvoření. Od expirace nebo dřívějšího
odstranění běží sedm dní vlastní historie pouze ke čtení a dalších 60 dní
neveřejného archivu. Hlášení lhůtu neprodlouží. Případný dřívější závazný
termín výmazu při smazání účtu má přednost.
