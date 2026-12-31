# Architektura ShoutOut

Tento dokument popisuje současnou implementaci aplikace. Je určen vývojáři,
který projekt nezná a potřebuje pochopit jeho hranice, odpovědnosti a tok dat.
Priority budoucí práce jsou v [TODO](../TODO.md), podrobné požadavky a plány
jsou dohledatelné z [hlavního rozcestníku](../README.md). Poslední ověřené
nasazení je pouze v [PROJECT_STATUS](../PROJECT_STATUS.md); staré zdroje níže
dokládají zavedení konkrétní vrstvy, nikoli společnou současnou verzi všech Functions.

Datové streamy klienta sdílí `lib/live_data.dart` podle uživatele, Firebase
aplikace, databáze a dotazu. Aktivní odběratelé dostávají stejná realtime data
a pozdní odběratel poslední událost. Poslední odpojení zruší zdroj a uvolní
hodnotu. Feed a veřejný profil drží vlastní reakce a uložení podle ID Shoutu;
změna čítače nerestartuje načítání všech interakcí. Podrobnosti a zbývající
nákladová rizika shrnuje [READ_COST_AUDIT.md](../operations/READ_COST_AUDIT.md).

[ShoutOutApp](../../lib/main.dart) a obě vstupní stránky [AuthGate](../../lib/auth_gate.dart)
sdílejí jeden odběr změn přihlášení. Při odhlášení nebo přímé změně UID se
vyřadí odběry předchozího uživatele, otevřené stránky, dialogy i dočasné
hlášky. Přihlášení stejného uživatele po odhlášení zakládá novou relaci,
i když mezi událostmi neproběhlo překreslení. Obnova tokenu, opětovné
ověření hesla, jazyk a motiv navigaci zachovají. První přihlášení dovolí
dokončit otevřený registrační formulář. Každá relace používá vlastní
[sledování navigace](../../lib/read_tracking_widgets.dart).

Sdílené dokumenty, dotazy a role ověřují UID také při doručování včetně
pozastavených front. Vyřazení zavře zdroj a uvolní poslední hodnotu z paměti
sdíleného odběru. [Klient rozhodnutí](../../lib/moderation_queue_client.dart)
kontroluje i totožnost relace. Po jejím ukončení nesmí výsledek starého
volání spustit další krok nebo zrušit novější pokus. Odeslaná operace může
na serveru doběhnout. Oprávněný uživatel může po novém přihlášení vědomě
pokračovat podle serverového ID. Chyby aktivního odběru dostane rozhraní,
selhání rušení se hlásí bezpečným kódem.
Oprávnění nadále vynucují serverová pravidla.

## Základní principy

- Flutter klient je společný pro Android, iOS a web.
- Web na široké obrazovce drží aplikaci uprostřed v šířce nejvýše 840 px;
  okolní plocha má jemný tyrkysový odstín odlišný od pozadí aplikace.
- Pro webové MVP zajišťuje Firebase Authentication registraci a přihlášení
  e-mailem a heslem, ověření adresy a reset hesla. V klientovi už je cesta
  pro Google. [Dokončení a ověření Google a Apple](../plans/SOCIAL_SIGN_IN.md)
  patří po MVP.
- Cloud Firestore je hlavní databáze, realtime zdroj obrazovek a současně
  serverová validační vrstva prostřednictvím `firestore.rules`.
- Důležité vícečetné zápisy jsou atomické transakce nebo batche. Klient například
  nesmí změnit veřejný počet reakcí bez odpovídající reakce a rate-limit události.
- Veřejná identita autora se načítá z `publicProfiles/{uid}`. Kopie avataru a
  přezdívky v obsahu je pouze historický fallback.
- Běžný Shout používá polohu zařízení zaokrouhlenou funkcí
  `publicLocationCoordinate`; Business Shout používá firmou zvolenou mapovou polohu pobočky/oblasti.
- Business Shout ukládá jako `authorNickname` pouze název vybrané pobočky, její
  ID a značku `businessAuthorFormat: branch`. U starších dokumentů bez značky
  klient při zobrazení odstraní historickou předponu „firma –“, takže není nutná
  migrace databáze. Avatar se dál načítá realtime z veřejného profilu firmy.
  Běžnému Shoutu se realtime mění avatar i přezdívka.
- Business účet je bezplatný a běžný Shout má pevně 48 hodin. Ruční serverový
  prémiový nárok konkrétní pobočky dovolí 3–7 dní a jednu volbu propagace,
  která spojuje zvýraznění s carouselem. Dvě promo místa jsou společná firmě.
  [Limit 50 Shoutů za 24 hodin a odstup 2 minuty](../plans/BUSINESS_BRANCH_PUBLICATION_LIMITS.md#functional-pilot-complete)
  platí pro každou pobočku zvlášť. Aktivní okénka do menší z hodnot osobního
  limitu a 20 km klient promíchá a rotuje. Unikátní dosah,
  zobrazení a rozkliknutí zůstávají v budoucí serverové vrstvě.
- Business nabídka obsahuje profil, pobočky a historii bezplatné propagace.
  Tokenová sekce je odstraněná; nákupy a faktury ani prázdné metriky propagace
  se před zavedením příslušných služeb nezobrazují.
- Jedinečnou Business identitu země+registrační číslo a její admin/owner opravy
  zajišťují serverové transakce se soukromými claimy/control bránou. Původní
  žádost a přesné inkarnace zůstávají zachované; nejde o právní ověření firmy.
  [Datový model](DATA_MODEL.md#business-účet-a-provozovny),
  [uzavřený klientský pilot identity v DEV](../plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#client-pilot-complete).
- Firestore Rules jsou součást aplikační logiky. Změna klientského zápisu bez
  odpovídající změny pravidel a jejich testů je neúplná změna.

Webový build, návratová URL e-mailů a HTML Auth handler používají společnou
konfiguraci z `config/`. `WebEnvironment` kontroluje projekt a hostitele před
připojením Firebase. Vývojové a produkční artefakty a nasazovací kontroly jsou
popsané v [oddělení prostředí](../operations/WEB_ENVIRONMENTS.md). Produkce používá projekt
`shoutout-production-a1b34` společný pro vstupní stránku a aplikaci; každý web
má vlastní Hosting site a konfiguraci. Webová aplikace nesmí použít site
vstupní stránky. App site `shoutout-go-a1b34` je registrovaný a produkční
SDK konfigurace je v `config/prod.json`. Nastavení a funkčnost runtime služeb zatím nebyly ověřené;
vlastní doména je přidaná a má nastavený CNAME, DNS ověření ve Firebase proběhlo
a Firebase potvrzuje stav `Connected` s platným HTTPS. Na app site zatím není
první produkční release.

## Spouštěcí a přístupový tok

```text
main()
  └─ Firebase.initializeApp (webové prostředí / vývojová mobilní konfigurace)
     └─ App Check (DEV web reCAPTCHA Enterprise; Android/iOS podle konfigurace)
        └─ ShoutOutApp
           └─ AuthGate
              ├─ nepřihlášený → SignInPage
              ├─ neověřený e-mail → VerifyEmailPage
              └─ ověřený e-mail → BusinessApplicationGate
                 ├─ čekající Business žádost → stav ověření
                 ├─ zamítnutá žádost → důvod, oprava a nové podání
                 └─ běžný účet nebo Business profil včetně pozastaveného → ProfileGate
                    ├─ právní souhlas
                    ├─ vytvoření přezdívky, avataru a profilů
                    ├─ žádost o smazání / ban / omezení obsahu
                    ├─ úvodní nápověda
                    └─ ShoutOutHome
```

Volba jazyka je dostupná už při přihlášení. [Katalog](../../lib/l10n/app_localizations.dart)
podporuje deset jazyků (`cs`, `de`, `en`, `eo`, `fr`, `it`, `pl`, `sk`, `uk`, `vi`).
Při načtení profilu má přednost výslovná volba zařízení před jazykem z profilu.
`ProfileGate` synchronizuje také režim vzhledu.
Pořadí bran je bezpečnostně významné a odpovídá podmínkám `eligibleUser()` ve
Firestore Rules.

<a id="app-feedback"></a>

## Hlášky v aplikaci

| Situace | Způsob zobrazení |
|---|---|
| Krátké potvrzení nebo výsledek akce | Spodní `SnackBar` nad navigací, dialogem i klávesnicí. |
| Uživatel může hned něco udělat | Stejná hláška s `SnackBarAction` a možností zavření. Například otevřít nastavení polohy nebo zkusit znovu uložit logo. |
| Je nutné opravit vstup | Chyba u pole nebo `DialogFailure` uvnitř otevřeného dialogu. Používá červenou barvu motivu a zůstává u chybného údaje. |
| Stav trvá nebo brání použití obrazovky | Stav přímo na obrazovce, případně trvalý panel. Zmizí po vyřešení příčiny nebo podle pravidel příslušné obrazovky. |

Pro spodní hlášku stačí `ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)))`
s přeloženým textem. [Společný správce a vzhled](../../lib/dialog_feedback.dart)
platí pro všechny obrazovky s měřením přečtení i bez něj. Obrazovky nepřidávají
vlastní frontu, časovač ani barvy. Pozadí používá `primaryContainer`, text,
akce a zavření `onPrimaryContainer`. Změna motivu upraví i právě viditelnou zprávu.

- Stejná viditelná zpráva bez akce se neopakuje ani neprodlužuje.
  Po zmizení ji lze zobrazit znovu.
- Jiná zpráva předchozí ihned nahradí. U zprávy s akcí platí vždy poslední
  nabídnutá akce, i když má stejný popisek.
- [Měření přečtení](../../lib/read_tracking_widgets.dart) pokračuje až
  po zavření překrývajících prvků. Výměna dokončí `closed` původní zprávy.
- Požadavky na data řídí jejich původce. Například [oznámení](../../lib/src/profile_support.dart)
  sdílejí rozpracované otevření stejné položky v jedné relaci. Odezva patří
  pouze poslední volbě na aktuální obrazovce.

[Testy hlášek](../../test/dialog_feedback_test.dart) a [testy otevření oznámení](../../test/notification_target_test.dart)
ověřují tato pravidla.

## Hlavní navigace

`ShoutOutHome` drží stav hlavních záložek a sdílené callbacky pro reakce a
uložení. Spodní navigace má čtyři karty:

1. **Shouty** – lokální feed, filtry, řazení a vytvoření Shoutu.
2. **Sledované** – uložené Shouty a sledované profily.
3. **Mé Shouty** – aktivní, expirované a vlastní komentáře.
4. **Profil** – identita, systémová nastavení, pomoc, právní informace a
   role-specifické dlaždice Business nebo Moderace.

Filtry feedu žijí ve stavu `ShoutOutHome`, a proto se při přepínání karet
neztrácejí. Celá aplikace je na širokém webu centrovaná do maximální šířky
840 px; formuláře používají užší lokální limity.

## Rozdělení zdrojového kódu

| Soubor nebo oblast | Odpovědnost |
|---|---|
| `lib/web_environment.dart` | Validace webového prostředí, Firebase konfigurace, hostitele a návratové URL e-mailů. |
| `lib/main.dart` | Inicializace, téma, routing a seznam Flutter `part` modulů. |
| `lib/auth_gate.dart` | Přihlášení, běžná registrace, ověření e-mailu, právní a stavové brány, onboarding a vytvoření profilu. |
| `lib/business_registration.dart` | Samostatný registrační formulář Business účtu a zápis žádosti. |
| `lib/business_logo_editor.dart` | Lokální výběr a bezpečný 512px výřez vlastního Business loga; profil následně ukládá PNG do Firebase Storage a atomicky aktualizuje cestu loga ve veřejném i soukromém profilu. |
| `lib/address_autocomplete.dart` | Geoapify autocomplete a převod výsledku na adresu, souřadnice a provider place ID. |
| `lib/public_profile.dart` | Realtime načtení aktuální přezdívky a avataru. |
| `lib/live_data.dart` | Sdílení a replay aktivních Firestore streamů bez duplicitních listenerů. |
| `lib/help_content.dart` | Osm témat Nápovědy v deseti jazycích; it/fr/eo v `lib/l10n/help_additional.dart`. |
| `lib/easter_egg_game.dart` | Offline minihra Shout Flight, fyzika megafonu nezávislá na snímkové frekvenci, obtížnost překážek, skóre, překlady a tematické vykreslení bez externích assetů. |
| `lib/flight_score_store*.dart` | Platformní úložiště osobního rekordu: webový `LocalStorage` a nativní `SharedPreferences`, vždy pouze vyšší výsledek. |
| `lib/profile_tile_layout.dart` | Deterministické skládání viditelných profilových dlaždic do řádků po třech. |
| `lib/geography.dart` | Geohash, veřejné zaokrouhlení souřadnic a geografický model. |
| `lib/src/home.dart` | Realtime feed, poloha, publikování, ukládání a reakce na Shout. |
| `lib/src/feed.dart` | Vykreslení feedu, filtrů, řazení a společných záhlaví. |
| `lib/src/create_shout.dart` | Formulář Shoutu, délka, kategorie a výběr Business pobočky. |
| `lib/src/shout_model.dart` | Doménový model Shoutu, stav, retence, vzdálenost a časové popisky. |
| `lib/src/shout_cards.dart` | Karty Shoutů a vstup do detailu. |
| `lib/src/shout_detail.dart` | Detail, komentáře, odpovědi, soukromé odpovědi, hlášení a mazání. |
| `lib/src/comments.dart` | Komentářová karta, reakce, veřejná identita a moderátorské akce. |
| `lib/src/private_replies.dart` | Soukromé odpovědi viditelné jen účastníkům. |
| `lib/src/following.dart` | Follow/unfollow, veřejný profil, aktivní Shouty, blokace a hlášení účtu. |
| `lib/src/saved.dart` | Karty Sledované a Mé Shouty. |
| `lib/src/profile*.dart` | Profil, systémová nastavení, změna hesla, avatar, jazyk, nápověda, bug report a oznámení. |
| `lib/src/business.dart` | Business profil, fakturační údaje a CRUD poboček. |
| `lib/src/account_roles.dart` | Realtime načítání role a moderátorského rozsahu. |
| `lib/src/moderation.dart` | Moderace dostupná také v mobilním klientovi. |
| `lib/src/staff_*.dart` | Webový pracovní prostor rolí 3–6 pro uživatele, Shouty, hlášení a postihy. Ruční náhled polohy je vázaný na účet, roli a rozsah. |
| [`lib/technical_log_page.dart`](../../lib/technical_log_page.dart) | Dohled rolí 5–6 v [DEV](../operations/WEB_ENVIRONMENTS.md#technical-logs-dev). Při výběru sekce zavolá [`getTechnicalLogPage`](../../functions/technical_logs.js) a počká na potvrzení transakce s auditem. [Chování a kontroly](../operations/WEB_REGRESSION_2026-12-13.md#moderation-repair-dec30). |
| `lib/src/firestore_security.dart` | Limity, bezpečné ID událostí, technické logování a sdílené atomické operace. |
| `lib/legal.dart` | Právní souhlasy, podmínky a zásady ochrany soukromí. |
| `lib/l10n/` | Generované ARB překlady a přechodové slovníky `tr` / `businessTr`. |
| `functions/callable_security.js` | Společná serverová brána pro Auth, App Check, profil, právní souhlas, ban, žádost o smazání a omezení tvorby. Přijímá také Firestore transakci jako reader, aby budoucí kontrola a zápis mohly být atomické. |
| `functions/index.js` / `geography_host.js` | V DEV aktivní trigger `enrichShoutGeography` pro doplnění regionu přes Geoapify. |
| `functions/create_shout.js` | Vývojový web volá `createShout`. Server určí polohu a identitu, kontroluje limity a bezpečné opakování. |
| `firestore.rules` | Autorizace, schéma zápisů, rate limiting a integrita čítačů. |
| `storage.rules` | Pravidla Firebase Storage pro Business loga a screenshoty bug reportů. |

## Stav a realtime aktualizace

Aplikace zatím nepoužívá externí state-management knihovnu. Stav je rozdělen do:

- `StatefulWidget` pro stav obrazovky nebo formuláře,
- Firestore `snapshots()` pro data, která se mají měnit napříč zařízeními,
- `ValueNotifier` pro aktuální jazyk a téma,
- sdílené callbacky z `ShoutOutHome` pro změny Shoutu.

Vývojový web načítá stránky přes `getFeedPage`, sleduje novinky, blokované
a sledované účty. [Přijatý průchod feedem](../plans/feed/B4_DEV_ROLLOUT.md#feed-final-acceptance-complete).
Veřejný profil a
detail sledovaného profilu používají realtime stream, aby se avatar a reakce
změnily i při zásahu na jiném zařízení.

## Identita a role

Hierarchie je pevná: user 1, business 2, moderator 3, seniorModerator 4,
administrator 5 a owner 6. Interní role spravuje důvěryhodný nástroj Admin SDK.
Business roli v DEV přidělí server při schválení žádosti. Klient dokument
`accountRoles` přímo měnit nesmí. [Pravomoci rolí 3–6](INTERNAL_MODERATION.md).

Soukromý profil `users/{uid}` obsahuje nastavení účtu. Veřejný profil obsahuje
jen přezdívku a avatar. Rezervace v `nicknames/{lowercase}` zajišťuje globální
unikátnost a změna přezdívky atomicky aktualizuje všechny tři dokumenty.
Přezdívka má 3–24 písmen nebo číslic. Podporuje Unicode písmena, takže lze
použít znaky všech jazyků aplikace včetně ukrajinské cyrilice a české,
slovenské, německé, polské a vietnamské diakritiky. Pomlčka a podtržítko jsou
povolené pouze mezi částmi; mezery povolené nejsou. Formulář průběžně odlišuje
červenou chybu formátu nebo obsazenou přezdívku od zeleného potvrzení
dostupnosti.

## Poloha

- Prostorový feed vyžaduje polohu. Bez dostupného bodu klient místo dotazu
  zobrazí důvod a možnost opakování. Při obnově může použít poslední známou
  polohu s upozorněním. [Načtení feedu](../../lib/src/home.dart).
- Publikování běžného Shoutu polohu vyžaduje.
- Do Shoutu se ukládá zaokrouhlený veřejný bod a sedmimístný geohash, ne historie
  pohybu.
- Business účet musí vybrat aktivní, nesmazanou pobočku s vybranou mapovou polohou. Klient ani
  pravidla nedovolí přepsat její polohu při publikování.
- Role 3–6 mohou v pracovním prostoru změnit bod náhledu, ale náhradní poloha
  nesmí ovlivnit publikování ani moderátorský rozsah.

Geoapify klientovi našeptává adresy. V DEV po vytvoření Shoutu
[`enrichShoutGeography`](../../functions/geography_host.js) doplňuje region
pro moderaci přes reverzní geokódování Geoapify se samostatným serverovým
klíčem. Shodné uložené souřadnice mohou využít sdílenou mezipaměť.
[Nasazení a převod](../plans/GEOGRAPHY_DEV_ROLLOUT.md#dev-rollout-results)
a [klientský pilot](../plans/GEOGRAPHY_DEV_ROLLOUT.md#dev-pilot-complete)
jsou doložené pro vývojové prostředí.

## Oznámení

Oznámení uvnitř aplikace vznikají atomicky se zdrojovou událostí. Slučují se
podle typu a cíle: každý Shout má vlastní série reakcí, komentářů, odpovědí a
soukromých odpovědí; každý komentář má vlastní série like/dislike. Další událost
zvýší `eventCount`, změní posledního aktéra, čas a vrátí záznam mezi nepřečtené.

Seznam [oznámení](DATA_MODEL.md#oznámení) zobrazuje druh
události, aktéra nebo počet a čas. Nadpis z příspěvku se do seznamu nepřebírá.
Kliknutí načte živý Shout, otevře detail a případně zvýrazní poslední komentář.
Pokud už cíl není dostupný, aplikace zobrazí hlášku o nedostupnosti.
Push mimo otevřenou aplikaci a fan-out sledujícím zatím nejsou implementované;
jsou v `../TODO.md` a vyžadují Cloud Functions/FCM.

Společnou callable bránu používá endpoint `createShout`, nasazený pouze ve
vývoji v codebase `content`. Vývojový web jej používá přes zapnutý přepínač
`serverShoutCreation`; produkční konfigurace jej zatím nezapíná.
Ověřuje vstup a ve stejné transakci
vytváří obsah, spotřebuje limit a uloží `serverOperations/{hash}` s otiskem
požadavku a ID výsledku. Záznam neobsahuje text ani přesné souřadnice. Stejný
klíč se stejným obsahem vrátí původní ID, s jiným obsahem se odmítne.
Při aktivním řízení indexu feedu [Firestore Rules](../../firestore.rules)
odmítnou přímé klientské vytvoření Shoutu, komentáře i soukromé odpovědi.

Vývojové `toggleShoutReaction` a `toggleCommentReaction` přepínají like/dislike
ve společném limitu `interaction`. Transakce zapisuje reakci, cílové čítače,
limit, receipt a případné oznámení. Každá akce má vlastní namespace receipt;
replay vrací historické čítače a nepřepíná znovu. Klient používá
`ReactionGateway` s klíčem UID/Shout/volitelný komentář, drží nejasný retry
a nemá přímý fallback. UI se řídí realtime daty. Detail při serverových
cestách Shoutů nebo komentářů používá sdílený dokument Shoutu a vlastní
reakci; `LiveShoutState` přebírá i plný `commentsCount`. Tím funguje změna
počtu z jiné relace i při stránkování a nezávisí na dokončení lokálního zápisu.

## Bezpečnostní model

Pro veřejné komentáře a odpovědi používá vývojový web stejný tok přes
`createComment`. Webový přepínač `serverCommentCreation` je ve vývoji zapnutý.
Server načítá rodiče pouze pod
daným Shoutem, odvozuje autora i příjemce oznámení a atomicky zapisuje komentář,
čítač, limit, idempotentní receipt a oznámení podle preferencí. Retry má stejný
výsledek a neobnovuje fyzicky smazaný komentář. Endpoint je nasazený pouze ve
vývoji a prošel živým testem komentáře i veřejné odpovědi. Produkce se neměnila.

Mazání komentáře vrací potvrzený zbývající počet z téže Firestore transakce.
Detail jej předá do své karty, i když realtime odběr mezitím odstranil widget
komentáře. Nevzniká další dotaz ani odhad počtu z nejvýše 50 načtených komentářů.

Pro soukromé odpovědi používá vývojový web `createPrivateReply`. Přepínač
`serverPrivateReplyCreation` je ve vývoji zapnutý. Cíl je Shout, komentář nebo přijatá
soukromá zpráva; server z něj odvodí příjemce a ověří aktuální profily. U přijaté
zprávy ověří, že volající je skutečně příjemce a uložená dvojice účastníků
odpovídá autorovi a příjemci. Typ cíle ani UID příjemce nelze použít pro
pokračování cizí soukromé konverzace. Úspěšná transakce vytvoří zprávu, receipt,
spotřebuje stávající limit a podle preferencí sloučí oznámení bez privátního textu.
Veřejné čítače se nemění. Soukromé cílení se v klientovi při přepnutí na veřejnou
odpověď vyčistí; klíč retry zahrnuje typ a ID cíle. Function je nasazená pouze
ve vývoji; všechny tři cíle a přepnutí na veřejnou odpověď prošly živým
průchodem Business a běžného účtu.

V DEV je od 31. října aktivní oddělená codebase account-deletion: Firestore
událost založí soukromý pracovní průběh, plánovač po minutě obnovuje nejvýše
jednu žádost/50 Shoutů. Auth účet musí být odstraněný; zámek a průběh se ověřují
při každé zdrojové transakci. V3 zahrnuje vlastní nepotřebné soukromé položky
a neveřejný 60denní archiv všech zahrnutých zpráv/komentářů a jejich reakcí.
Od e4dd199 worker před novou destruktivní dávkou ukládá po Auth user-not-found
serverový authDeletionConfirmedAt do původní žádosti ve stejné transakci jako
kontrolu lease. Nasazený DEV cutover 7ab60c8 odmítá klientské create/update/delete
žádosti i přímé skrytí Shoutu; rollback žádosti není dostupný ani před konfirmací.
Vlastní čtení zůstává pro bezpečné pokračování. DeletionWritePolicy vybírá v DEV server pro web i nativní kód
nezávisle na starých přepínačích, mimo DEV přepínače zachovává. Podmínky přechodu
a návratu jsou v [účtovém plánu](../plans/accounts/ACCOUNT_DELETION_REMAINING_PLAN.md#dev-deletion-cutover).
Status, createTime a původní retenční termín se
nemění. Dokončené joby se znovu neotevírají.
Od b685ac4 nové v4 joby před Shouty vytvoří minimální veřejný marker a zachytí
klíč vlastní přezdívky, potom stránkují vlastní businessLogos prefix a odvolají
download tokeny. Cursor/fronta a potvrzení každého objektu jsou trvalé, hlídané
stejnou žádostí, konfirmací a lease. Rezervace se nepřepisuje ani neuvolňuje;
deadline zůstává původní. Staré v1/v2/v3 joby se nemigrují. Storage Rules blokují
SDK čtení/zápisy loga po markeru a klient zobrazuje neutrální smazanou identitu.
Navazující v5 odebere role a vlastní palce u cizího obsahu. Nové DEV joby
z 96b0782 mají také samostatný purge v původním termínu createTime +60 dní;
ten odstraní osobní/Business potomky, archivní kopie, soubory a stále vlastní
rezervaci. Minimální veřejný marker a anonymní Shout kontext pro cizí
konverzace zůstávají. Staré přímé klienty DEV Rules odmítnou; web potřebuje obnovu
a mobilní build aktualizaci. Společný pozitivní UI/serverový test po cutoveru
a úklid jsou v DEV uzavřené 5. listopadu; produkční aktivace zůstává samostatná.
[Aktuální rozsah a provoz](../plans/accounts/ACCOUNT_DELETION_REMAINING_PLAN.md),
[konfirmace a její hranice](../plans/accounts/ACCOUNT_PUBLIC_IDENTITY_PLAN.md#auth-deletion-confirmation).

Klient je považován za nedůvěryhodný. Základní pravidla:

- e-mail musí být ověřený,
- musí existovat profil a aktuální právní souhlas,
- nesmí být aktivní ban ani žádost o smazání,
- tvorbu navíc blokuje aktivní `contentRestrictions`,
- seznamové dotazy mají povinný limit,
- veřejné čítače lze změnit pouze společně se zdrojovým dokumentem,
- identita autora musí odpovídat kanonickému profilu,
- časové údaje zásadních zápisů musí být serverový `request.time`,
- moderátor smí zasahovat pouze proti nižší roli a v přiděleném území.

Přímé klientské přístupy řídí nasazená pravidla Firestore. U operací přes
Functions ověřuje oprávnění také samotný server. [Serverový plán](../MVP_SERVER_PLAN.md).

## Co dnes není dokončené pro produkci

- [Produkční aktivace a společná regrese Business](BUSINESS_VERIFICATION.md).
  V DEV server zajišťuje schválení, zamítnutí, opravu a nové podání,
  pozastavení i opětovnou aktivaci. Při pozastavení zůstává role i profil,
  nové publikování a propagace jsou zablokované.
- Platby.
- Push notifikace a oznámení sledujícím.
- Fyzické TTL mazání. Konfigurace je připravená, aktivace čeká na kontrolu
  objemu a nákladů.
- Produkční aktivace [archivu obsahu](../plans/accounts/ARCHIVE_LEGACY_DEV_ASSESSMENT.md#archive-dev-pilot-results)
  a mazání účtů. V DEV po skončení veřejné platnosti následuje 7 dní vlastní
  historie a 60 dní neveřejného archivu. Dřívější závazný termín při smazání
  účtu má přednost. [Oprava MVP-21 v DEV](../plans/MVP_21_LEGAL_REVIEW.md#dev-release)
  váže veřejný detail a komentáře na konec veřejné platnosti rodiče.
  Vlastní komentář neuděluje přístup k historii cizího Shoutu.
  Soukromé odpovědi mají samostatnou kontrolu účastníků.
  Přechod přes konec platnosti s otevřeným spojením zbývá ověřit v DEV.
- V DEV je aktivní [serverová fronta a pravidelný úklid](../operations/FIREBASE_STORAGE_SETUP.md#bug-report-dev-result)
  i pro aktivní účty. Text může přes `getBugReports` číst moderátor
  a vyšší role, obrázek ve frontě jen administrátor a owner. Konec
  přístupu se vynucuje nezávisle na rychlosti úklidu.

Tyto hranice musí při rekonstrukci zůstat zřetelně označené; jejich návrh je v
`../TODO.md`, `BUSINESS_VERIFICATION.md`, `../plans/roadmap/BUSINESS_MONETIZATION.md` a
`../operations/FIREBASE_STORAGE_SETUP.md` a `../operations/COST_SAFETY.md`.
