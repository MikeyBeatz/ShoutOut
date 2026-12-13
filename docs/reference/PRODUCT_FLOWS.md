# Produktové a uživatelské toky

Dokument zachycuje skutečné chování současné aplikace. Je doplňkem obrazovek a
testů a má umožnit znovu sestavit stejné uživatelské cesty bez znalosti historie
projektu.

## Běžná registrace

1. Nepřihlášený uživatel otevře přihlášení; výchozí jazyk vychází z podporovaného
   jazyka zařízení, jinak se použije čeština.
2. Registrace vyžaduje e-mail, heslo nejméně 10 znaků a shodné potvrzení.
3. Firebase Authentication vytvoří účet a odešle ověřovací e-mail.
4. Dokud `emailVerified` není pravda a není obnoven ID token, Firestore profil se
   nevytváří a aplikace zůstává na kontrole e-mailu.
5. Uživatel přijme aktuální podmínky, soukromí a komunitní pravidla. Souhlas se
   uloží pod verzí `acceptance_2026_07_25`.
6. Uživatel vybere unikátní přezdívku a avatar. Jedna transakce vytvoří rezervaci
   přezdívky, soukromý profil a veřejný profil.
7. Zobrazí se úvodní nápověda s volbou další zobrazování vypnout.
8. Uživatel vstoupí do feedu.

Právní brána rozlišuje potvrzený chybějící souhlas od prázdné offline cache.
Z prázdné cache zobrazí načítání, dokud server nepotvrdí, že aktuální souhlas
opravdu chybí. Metadata změn odebírá stejným sdíleným listenerem; změna pouze
`isFromCache` nebo `hasPendingWrites` proto nezůstane přehlédnutá. Dříve
potvrzený souhlas lze použít z cache, ale neodeslaný lokální zápis ještě
neotevře aplikaci. Chyba streamu zobrazí nedostupnost služby místo formuláře
souhlasu nebo přístupu do aplikace.

Ověření e-mailu lze znovu odeslat. Volba opravit e-mail odstraní ještě
nedokončený Authentication účet a vrátí uživatele na začátek. Reset hesla vrací
neutrální zprávu bez prozrazení existence účtu.

Při smazání uživatel znovu zadá heslo. Po úspěšném ověření se uloží
60denní retenční záznam a okamžitě se odstraní Firebase Authentication účet;
stejný e-mail je proto možné použít pro novou registraci. Archivní data
zůstávají svázaná s původním UID, nikoli s novým účtem.
Před vytvořením retenční žádosti klient v omezených dávkách označí všechny
aktivní Shouty původního UID jako `deleted`. Tím okamžitě zmizí z feedu i
propagačního okénka, zatímco jejich archivní data a informace o použité
propagaci zůstanou zachovány po dobu retence. Pokud skrytí selže, Authentication
účet se neodstraní.
Starší osiřelé Shouty po již odstraněném Authentication účtu lze skrýt pouze
důvěryhodným Admin SDK nástrojem `tools/hide_deleted_account_shouts.mjs`.
Nástroj před změnou vyžaduje retenční žádost ve stavu `pending`, ověří, že
Authentication účet už neexistuje, a po dávkovém skrytí zkontroluje nulový počet
aktivních Shoutů.
R6b navíc chrání každou opravnou dávku kontrolou vypnutého indexu bez udržované
generace ve stejné transakci a původním updateTime zdrojů. [Přesné meze nástroje](../plans/feed/FEED_RUNTIME_PROPOSAL.md#r6b-results).
Po úspěšném odstranění Authentication účtu se vyčistí celý navigační
zásobník. Přihlašovací formulář se proto zobrazí okamžitě bez ručního návratu
z obrazovky Upravit profil nebo z Business registrace.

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
- adresu pobočky vybranou ze seznamu Geoapify, souřadnice a geohash,
- heslo a potvrzení.

Po odeslání vznikne Authentication účet, paralelně se uloží
`businessApplications/{uid}` ve stavu `pending_email` a odešle ověřovací e-mail.
Dokud uživatel odkaz nepotvrdí, nepokračuje stejně jako u běžné registrace. Po
potvrzení se obnoví Firebase uživatel i ID token a zobrazí se samostatný stav
čekající Business žádosti; běžný profilový onboarding se neotevře. Brána se
uvolní až po důvěryhodném přidělení role `business` a vytvoření aktivního
`businessProfiles/{uid}`. Klient si roli nikdy nepřidělí. Současná vývojová
verze aktivuje firmu až serverovým rozhodnutím administrátora/ownera; pravidla
ručního posouzení jsou v `BUSINESS_VERIFICATION.md`.

Stav nové neaktivní Business žádosti se po potvrzení e-mailu zobrazí přímo z
`businessApplications/{uid}`. Kontroly role a Business profilu se načítají až
poté, co důvěryhodný aktivační proces nastaví žádost na `active`; registrace tak
na pomalejším připojení nečeká na zbytečný druhý Firestore dotaz.

Po potvrzení e-mailu přejde žádost z `pending_email` do `checking`. Administrátor
ji vidí v moderátorském rozhraní, zkontroluje firmu i první pobočku a jedním
atomickým zápisem vytvoří Business roli, profil, pobočku a neměnný audit
aktivace. Běžný uživatel ani moderátor aktivaci provést nemohou.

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

Ve vývojovém projektu lze po ruční kontrole údajů použít chráněný Admin SDK
nástroj `npm run activate:business`. Ve výchozím režimu pouze vypíše plán a až
po explicitním potvrzení projektu, UID a pobočky atomicky vytvoří roli 2,
Business profil a první pobočku. Tento vývojový nástroj přijímá pouze žádost ve
stavu `pending_email`, pokud je e-mail ve Firebase Authentication již ověřený.
Běžný návrat žadatele do aplikace však spouští pokus o posun žádosti do
`checking`; tu nástroj neaktivuje. Vývojový nástroj také nezapisuje audit
`businessActivationAudits/{id}`. Běžné schválení stavu `checking` proto probíhá
v administrátorském rozhraní, které audit zapisuje. Veřejné webové MVP vyžaduje
dokončený provozní postup ruční kontroly a aktivace; napojení na firemní
registry není plánované.

## Vytvoření Shoutu

Schválená nová varianta5.12.2026, aktivní v DEV; klientský pilot čeká:
[pevná48h platnost a ruční Business prémium](../plans/BUSINESS_PREMIUM_48H.md).
Základ je pevně48 hodin bez voliče času. Business má kartu Propagační funkce:
celé3–7 dní nebo společná propagace ve feedu i carouselu, obojí jen při ručně
aktivním nároku. Bez nároku je karta viditelná a neaktivní. Ostatní pole,
pobočky a limity se nemění. Nápověda rozlišuje aktivní nový a dosavadní režim.

Propagační karta je při otevření formuláře sbalená a rozbalí se šipkou.
Sbalení zachová vybranou délku i propagaci. Bez aktivního nároku, při načítání
či chybě zůstává zašedlá a nelze ji otevřít.

Následující původní popis zachovává historický režim a slouží pouze
pro kompatibilní návrat nové varianty.


Společná pole:

- nadpis 1–60 znaků, počáteční malé písmeno se při zápisu normalizuje,
- text 1–220 znaků,
- jedna nebo dvě kategorie z pevného seznamu,
- platnost nejméně 15 minut,
- výchozí délka 2 hodiny.

Běžný účet smí zvolit maximálně 24 hodin. Při publikování se získá aktuální
poloha zařízení, zaokrouhlí se veřejná souřadnice a vypočte geohash. Business
účet musí zvolit aktivní ověřenou pobočku; jméno autora se zobrazí jako
název pobočky a poloha pochází výhradně z pobočky. Checkbox **Na více než 24
hodin** dovolí Business účtu výběr po celých dnech až na 7 dní. Zvýraznění a
propagační okénko jsou dva kombinovatelné checkboxy.

Formulář zůstává otevřený při rate limitu nebo chybě zápisu. Limity:

| Akce | Běžný účet | Business účet |
|---|---:|---:|
| Shout cooldown | 2 minuty | 1 sekunda |
| Shouty za 24 hodin | 50 | 500 |
| Komentáře | 10 sekund, 60/h | stejné |
| Soukromé odpovědi | 10 sekund, 60/h | stejné |
| Hlášení | 1 minuta, 20/den | stejné |
| Ostatní interakce | 1 sekunda, 120/h | stejné |

Rate-limit zápis a obsah musí vzniknout atomicky. Při omezení tvorby obsahu jsou
zakázané Shouty, komentáře a soukromé odpovědi, nikoli čtení.

## Feed a řazení

Následuje současné chování. Budoucí unread/read skupiny, stabilní relace a
ruční obnovení s počítadlem jsou popsané v [návrhu z 31. října](../plans/feed/FEED_READ_REFRESH_PLAN.md);
vlastník vybral celý rozsah před MVP, unread-first pouze v Nejblíž. Technické
volby a nákladové limity mají brány před příslušnými etapami.

Feed načítá nejvýše 50 aktivních Shoutů a filtruje blokované autory. Uživatel
volí poloměr, kategorii a řazení: nejbližší, top, končící nebo sledované. Výběr
se zachová při přechodu mezi kartami po celou relaci. Vzdálenost se počítá vůči
aktuální poloze, ale nedostupná poloha nesmí zablokovat načtení feedu.

## Detail, komentáře a reakce

Detail používá stejné údaje a ovládání jako karta ve feedu. Uživatel může:

- like/dislike Shout nebo komentář; druhá stejná reakce ji odstraní,
- uložit Shout vlaječkou,
- napsat veřejný komentář,
- odpovědět veřejně na konkrétní komentář,
- poslat soukromou odpověď autorovi Shoutu nebo komentáře,
- nahlásit obsah nebo zablokovat autora.

A0, lokální kód 31. října 2026: detail zapíná `showFullContent` sdílené
ShoutCard, takže nadpis ani text nemají řádkové omezení. Feed zachovává náhled
2/3 řádky. Mobilní šířka a zvětšené písmo jsou ověřené widget testy;
A0 je nasazená ve vývoji z `b56fbbe` po CI; otisky release jsou ověřené.
Živý ruční průchod dlouhým Shoutem není doložený. Osobní přečtení není implementované.

Komentář a aktualizace `commentsCount` jsou jedna atomická operace. Totéž platí
pro reakce, saves a jejich souhrnné čítače. Soukromá odpověď je čitelná pouze
autorem, příjemcem a oprávněnou moderací.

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

Profil zobrazuje přezdívku, aktuální avatar a datum vzniku účtu. Identitu lze
měnit; přezdívka je po první změně omezená 30denním intervalem. Avatar se
aktualizuje realtime přes veřejný profil.

Dlaždice **Systém** obsahuje jazyk, změnu hesla, preference oznámení a vzhled
system/light/dark. Aplikace podporuje `cs`, `en`, `de`, `pl`, `sk`, `uk` a `vi`.
Právní informace jsou oddělené od uživatelské nápovědy.

## Business profil a pobočky

Dlaždice Business je viditelná pouze roli 2. Obsahuje:

- veřejný a oficiální název, registrační číslo, VAT ID a fakturační údaje,
- seznam poboček,
- historii bezplatné propagace.

Současný klient navíc ukazuje nefunkční položky **Tokeny**, **Nákupy a
faktury** a prázdné statistiky propagace. Před webovým MVP se odstraní
tokenová položka a ostatní odložené části skryjí. Budoucí správa předplatného
a firemních dokladů se teprve navrhne; současné Business funkce zůstávají
zdarma.

Pobočka má název, Geoapify adresu, bod, geohash, stav geocodingu, aktivní stav a
soft-delete. Pozastavená nebo smazaná pobočka není ve formuláři Shoutu. Změna
adresy musí být znovu vybrána z našeptávače. Faktury jsou vždy na firmu, ne na
pobočku.

## Moderace a technický dohled

Moderátorské toky, hierarchie, sankce, regionální rozsah a audit jsou popsány v
`INTERNAL_MODERATION.md`. Role 3–4 řeší chování a obsah. Technické chybové logy
smějí prohlížet pouze administrator a owner; každé otevření vytvoří audit.

## Smazání a retence

Žádost o smazání přepne účet do blokujícího stavu. DEV server po ověření
odstranění Auth skrývá obsah a provádí soukromý úklid, archivaci a anonymizaci.
Konečný purge nových jobů má pevný termín původní request createTime +60 dní;
zahrnuje profily/potomky, archiv, soubory a stále vlastní přezdívku. Trvalý
minimální veřejný marker a anonymní technický kontext cizích konverzací zůstanou.
Klientský přechod a uzavření přímých zápisů ještě nejsou dokončené.
[Stav a hranice ověření](../plans/accounts/ACCOUNT_DELETION_REMAINING_PLAN.md#aktualni-stav).

Expirovaný Shout je v klientském modelu držen sedm dní. Serverová exspirace
statusu je v DEV, sedmidenní fyzický úklid Shoutů a jejich potomků ještě hotový
není. Account purge tyto dva různé životní cykly nenahrazuje.
