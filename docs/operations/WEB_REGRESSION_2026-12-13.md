# Webová regrese MVP-19/20

[Priority](../TODO.md) · [Testovací strategie](TESTING.md) · [Startovní brána](../LAUNCH_READINESS.md)

## Poloha na mobilním webu mimo Litoměřice

Dne 22. prosince 2026 uživatel potvrdil mobilní část
[MVP-12](../TODO.md#mvp-12). V Ústí nad Labem na mobilu zveřejnil Shout.
Po návratu do Litoměřic ho ve feedu viděl se správnou vzdáleností.
Jde o uživatelské ověření publikace a zobrazení po změně místa.
Přesná verze webu ani odchylka polohy v metrech nebyly uvedeny.

Na mobilní průchod navázala [kontrola na počítači](#desktop-location-dec30).
[Opakované výzvy k povolení polohy](../BACKLOG.md#bl-043) zůstávají po MVP.

<a id="desktop-location-dec30"></a>

## Poloha a publikace na počítači · DEV 30. 12. 2026

Vlastník přijal pro [MVP-12](../TODO.md#mvp-12) a [BL-044](../BACKLOG.md#bl-044)
polohu Ústí nad Labem zadanou přes Sensors v Chromu. Na počítači se simuloval
jen vstup polohy. Načtení feedu a publikace z běžného účtu proběhly na
[webu DEV `f75ae2b`](WEB_ENVIRONMENTS.md#nearby-dev). Přesnost fyzického
určení polohy počítače se tím neměřila.

1. U předchozího pokusu z 29. prosince prohlížeč vrátil jiný bod.
   Server následně potvrdil odstranění tohoto Shoutu autorem a zachování
   archivu. Příspěvek neměl komentáře, reakce, záložky ani hlášení.
2. Při novém průchodu uživatel doložil v `getFeedPage` bod 50,6607° N,
   14,0323° E, řazení Nejblíž, dosah 50 km a všechny kategorie.
   Po publikaci potvrdil na vlastní kartě „V okolí“.
3. V 00:17:13 SEČ přijal DEV nový osobní Shout `MVP region f75ae2b`
   v kategorii Dotaz na 48 hodin. Serverová kontrola potvrdila zaokrouhlení
   na 50,661° N, 14,032° E a geohash `u31bpq9`. Rozdíl od bodu feedu byl
   přibližně 39,5 m. Souhlasí potvrzení operace i vazba obou archivních verzí.
4. Pro nový bod nebyl před publikací výsledek v cache. Čítač vzrostl o jednu
   rezervaci, záznam přešel do stavu `ready` a úloha skončila jako `complete`.
   Geoapify doplnilo `CZ` i `CZ-42`. Oba kódy souhlasí v cache, Shoutu a jeho
   archivu. [Kontrola moderační fronty](#moderation-followup-dec29) se hodnotí
   samostatně.

<a id="manual-dec22"></a>

## Společná ruční kontrola 22. 12. 2026

Na [DEV 23ed716](#loading-logo-dev) odpovídaly při této zkoušce
otisky čtyř veřejných souborů (`index.html`, `main.dart.js`,
`app-config.json`, `auth-action.html`) manifestu vydání
`23ed71675127aa8d3615fc03bb8108d3220866ad`. Výsledky doplňují
[matici](#combined-dev-check). Samostatný audit registrací se nezapínal.

- **iPhone, Safari, TestAdmin.** Uživatel potvrdil start bez „Log out“,
  omezení pohybu, první vstup do moderace bez P1 a opakování po volbě
  angličtiny, francouzštiny i češtiny, přeložené záhlaví a roli, rozložení
  mobilní nabídky a návrat přes ni. Výsledek platí pro tento průchod.
- **iPhone, Safari, TestBusiness.** Zpráva o krátké přezdívce zůstala
  červená a čitelná s otevřenou klávesnicí i po potvrzení. VoiceOver
  zpřístupnil vstup, chybu i akce. Uživatel uvedl jedinou výhradu k české
  výslovnosti značky a slova „Shouty“.
- **Počítač, Chrome.** Uživatel potvrdil průchod frontou pod TestModerator
  i administrací pod TestAdmin. V českém a francouzském dialogu opravy
  firmy prošly popisky, Tab a Shift+Tab včetně viditelného zaměření
  potvrzovacího tlačítka při zvětšení na 125 %. V této verzi se sekce
  v navigaci jmenuje „Business ověření“. Uživatel navrhl název
  „Business správa“ a tmavě tyrkysové ohraničení ve světlém motivu.
  Přechod na Bright_Otter_182 a návrat na kartu proběhly bez hlášené
  chyby. Samostatný výsledek volitelného dialogu hlášení účtu uživatel
  nerozlišil.
- **Soukromá odpověď.** Uživatel sám přidal veřejný komentář a soukromou
  odpověď. Potvrdil světlou a tmavou tyrkysovou variantu, viditelnost
  pod Bright_Otter_182 a TestBusiness, skrytí před nezúčastněným TestAdmin
  i nezměněný počet veřejných komentářů. Odpovídá to
  [použitému motivu](PRIVATE_REPLY_UI_2026-11-30.md),
  [dotazům účastníků](../../lib/src/private_replies.dart),
  [pravidlům](../../firestore.rules) a odděleným zápisům
  [komentáře](../../functions/create_comment.js) a
  [soukromé odpovědi](../../functions/create_private_reply.js).
  Přístup přes konkrétní hlášení se zde nezkoušel.
- **Síť.** Při Slow 4G uživatel hlásil nedokončenou obnovu.
  N-RECOVERY zůstalo otevřené do [ověření 27. prosince](#network-dec27).
  [Klient](../../lib/src/home.dart) u řazení Nejblíž postupně čeká na
  synchronizaci přečtení, získání polohy a stránku. Jedna obnova může zahrnovat
  [více požadavků](../../lib/feed_page_gateway.dart). Během čekání je
  [tlačítko obnovy](../../lib/src/spatial_feed.dart) nedostupné. Samotné
  pozorování neurčuje příčinu ani fázi prodlevy. Místně prošlo 57 testů
  v sadách `feed_session`, `feed_deferred_read`, `feed_page_gateway`,
  `feed_news_binding` a `private_reply_card`. Simulovaný výpadek
  v těchto sadách nenahrazuje ověření sítě v prohlížeči.
- **Po MVP.** Prověřit výslovnost „ŠautAut“ a „Mé šauty“ v českém hlasu
  při zachování viditelných názvů, srozumitelného hlasového ovládání
  a správného čtení v ostatních jazycích. [Navigace](../../lib/src/home.dart)
  i [záhlaví](../../lib/src/saved.dart) používají překlad „Mé shouty“,
  [nabídka moderace](../../lib/staff_navigation.dart) text „ShoutOut“.
  V tomto průchodu se názvy neměnily.

**Navazující DEV14.12.:** [zdroj61ed8da a úplné CI49284390688](SECURITY_WRITE_REVIEW_2026-12-14.md#dev-result)
zachovává zdejší opravy a doplňuje bezpečný dialog hlášení účtu. Pro odložený
ruční blok použít aktuální web, jednou jej obnovit; nic nového neodesílat.
Hosting65562f3983548847 a backend c51fe72 jsou ověřené. Tím není tento společný
živý blok dodatečně označený za provedený.

<a id="feed-refresh-dec23"></a>

## Obnova feedu na pomalé síti 23. 12. 2026

Při šetření [hlášení ze Slow 4G](#manual-dec22) se podařilo místně
zopakovat dvě chyby. Z původního pozorování nelze určit, na který krok
prohlížeč tehdy čekal.

- **Poloha na webu.** `geolocator_web 4.1.4` posílal mikrosekundy do
  [rozhraní v milisekundách](https://www.w3.org/TR/geolocation/#timeout-member).
  V izolovaném Chromu před opravou převzalo simulované `getCurrentPosition`
  hodnoty 8 000 000 a 15 000 000. Po opravě předává
  [jednorázové zjištění polohy](../../lib/location_fix_web.dart) 8 000 pro
  feed a 15 000 pro publikaci. V obou případech se simulovaný timeout
  vrací jako `timedOut`. Čekání na povolení řídí prohlížeč. Feed si zachoval
  střední přesnost, publikace vysokou. Sledování pohybu je beze změny.
  Tyto limity platí pro získání polohy, celá obnova může trvat déle.
- **Souběh se stránkováním.** Před opravou mohla stará stránka přibýt
  během synchronizace přečtení. V obou pořadích odpovědí zůstalo po úspěšné
  obnově spodní kolečko a neodešel další požadavek. [Obnova](../../lib/src/home.dart)
  teď vyřadí rozpracované požadavky ještě před synchronizací a polohou.
  [Relace](../../lib/feed_session.dart) odvozuje stav stránkování přímo
  z probíhajícího načtení. Při zopakování obou pořadí zůstaly při čekání
  původní karty a po obnově následoval právě jeden požadavek na další stránku.
  Při opožděné zprávě o konci staré relace se [odběr novinek](../../test/feed_news_binding_test.dart)
  řídí platností právě zobrazené stránky.
- **Výpadek.** Při chybě načtení se nad stávajícími kartami zobrazí
  [upozornění](../../lib/src/spatial_feed.dart) i po posunu seznamu.
  Poloha seznamu se zachová. Opakování zprávu skryje a až po úspěchu
  vrátí seznam nahoru. Prázdný feed dál ukazuje chybu přímo v seznamu.

Místně prošla statická analýza a 104 testů v devíti souvisejících sadách,
včetně [souběhu odpovědí](../../test/feed_page_gateway_test.dart),
[neúspěšné obnovy](../../test/feed_session_test.dart) a
[zobrazení na 320 px](../../test/spatial_feed_view_test.dart).
Parametry polohy ověřila samostatná stránka v místním Chromu bez Firebase.
[Prohlížečová sada](../../test/feed_startup_visibility_browser.dart)
navíc pokrývá čekání na povolení, souřadnice i chyby prohlížeče.

**Vydání na DEV.** Pro [zdroj 98d4d3d](https://github.com/MikeyBeatz/ShoutOut/commit/98d4d3dc18e372ea6d5bccef59a8ad1aadf1833e)
prošlo [úplné CI 51268662744](https://github.com/MikeyBeatz/ShoutOut/actions/runs/51268662744)
včetně sady v Chromu. Před nasazením bylo ověřeno všech 29 povinných
kroků, čistý zdroj, shoda konfigurace s předchozím vydáním i SHA-256 manifestu
`7baa98fa6378551dd90ebd3a469ecf0c367d681e0429d0fc0104db27130a38e4`.
Na `shoutout-dev-46c81` se změnil pouze Hosting. Verze `7c0099d23024bd23`
byla dokončená před kontrolou souborů i po ní. Na web.app souhlasilo
68/68 veřejných souborů, na firebaseapp.com také `index.html`, `main.dart.js`,
`app-config.json` a `flutter_bootstrap.js`. Místní doklady jsou v
`build/feed-refresh-98d4d3d/`. [Profil a návrat](WEB_ENVIRONMENTS.md#feed-refresh-dev).

<a id="network-dec27"></a>

## Ruční kontrola sítě 27. prosince 2026

Uživatel prošel v Chromu na počítači [DEV b5cdaa2](https://shoutout-dev-46c81.web.app/?mvp=b5cdaa2)
pod Bright_Otter_182 a poté přešel na TestBusiness. Před testem souhlasily
`index.html`, `app-config.json`, `flutter_bootstrap.js` a `main.dart.js`
s manifestem [vydané verze](../plans/MVP_21_LEGAL_REVIEW.md#dev-release).
Při prvním průchodu nebyl ve feedu žádný aktivní Shout.

| Krok | Pozorování |
|---|---|
| Slow 4G | Tlačítko obnovy se přestalo otáčet po několika sekundách. Dřívější dlouhé čekání se při tomto pokusu neopakovalo. |
| Offline | Do sekundy od stisknutí obnovy se přímo ve feedu zobrazilo „Feed se nepodařilo načíst. Zkus to znovu.“ |
| No throttling | Obnova proběhla úspěšně. Uživatel při návratu online neviděl chybu v konzoli. |
| Změna účtu | Změnil se ručně nastavený motiv a aplikace znovu načetla obsah. Uživatel nehlásil zbytky údajů předchozího účtu. |

**Výpadek s jednou kartou.** Pro druhý průchod vlastník schválil jeden
běžný 48hodinový Shout „Test připojení MVP“ pod TestBusiness. Při obnově
v režimu Offline pod Bright_Otter_182 zůstal příspěvek viditelný a zobrazila
se chyba načtení feedu. Uživatel označil text za příliš obecný.
Po návratu online chyba zmizela a uživatel potvrdil funkční obnovu.
Uživatel potvrdil i smazání testovacího Shoutu pod TestBusiness.

Ve verzi `b5cdaa2` používaly obnova a stránkování pro různé příčiny
stejnou výchozí zprávu. Synchronizace přečtení mohla předat obecnou chybu
místo příčiny uložené v [`lastError`](../../lib/read_sync_controller.dart).
Přesná fáze a chybový kód tohoto pokusu nejsou doložené.

**Posun seznamu.** Jedna karta se vešla do okna, proto se při ručním
průchodu seznam neposouval. [Automatický test se 70 kartami](../../test/spatial_feed_view_test.dart)
při simulovaném výpadku ověřil viditelnost chyby, zachování pozice seznamu
i poslední karty a návrat nahoru po úspěšné obnově.
[Výsledek z 23. prosince](#feed-refresh-dec23) pro tento krok stačí.

**Přijetí N-RECOVERY.** Vlastník 27. prosince schválil uzavření síťové
části MVP-20 na základě obou průchodů. Ruční opakování posunu není potřeba.
Při závěrečné regresi před vydáním zbývá posoudit zápis při výpadku.
[Dřívější zkouška B2](../plans/feed/B2_DEV_ROLLOUT.md#b2-acceptance-complete)
ověřila opakování čekajícího zápisu přečtení po přerušení přenosu a restartu.
Při prosincové kontrole se nový zápis během výpadku nezkoušel.
[Otevřený detail při expiraci](../plans/MVP_21_LEGAL_REVIEW.md#dev-expiry-open-result)
prošel samostatnou kontrolou v DEV.

<a id="feed-failure-messages"></a>

## Rozlišení chyb feedu 27. prosince 2026

[Obnova a stránkování](../../lib/src/home.dart) používají ve všech deseti
jazycích společné rozlišení chyb. Při neúspěšné [synchronizaci přečtení](../../lib/read_tracking_controller.dart)
se příčina předá jen pro stejnou aktivní relaci, účet a projekt.

| Příčina | Česká hláška |
|---|---|
| `network-request-failed` nebo `internal`, `unknown` či `unavailable` při hlášeném režimu offline na webu | Zkontroluj připojení k internetu. |
| `TimeoutException` nebo `deadline-exceeded` | Načítání trvá příliš dlouho. Zkus to znovu. |
| `ReadSyncUnavailable` nebo zbývající `unavailable` | Služba je dočasně nedostupná. Zkus to později. |
| Ostatní chyby bez vlastní hlášky | Feed se nepodařilo načíst. Zkus to znovu. |

[Stav prohlížeče](../../lib/read_state_platform_web.dart) pomáhá vybrat text
až po selhání požadavku. Sám obnovu nezastaví. Zprávy o poloze a vypršení
relace zůstávají samostatné. [Vydání DEV](WEB_ENVIRONMENTS.md#mvp20-21-dev)
zahrnuje nové texty. [Ruční kontrola](#network-dec27) proběhla před úpravou.
Podle rozhodnutí uživatele se kvůli změně hlášek neopakuje.

<a id="moderation-privacy-dec27"></a>

## Společná kontrola moderace a historie 27. prosince 2026

[Původní přenos rozepsané poznámky do důvodu](../../test/moderation_queue_view_test.dart)
byl zopakován před opravou. Po úpravě prošly výměna typu rozhodnutí oběma
směry, kontrola odeslaného textu, obnovení po nejistém výsledku a změna účtu.
[Samostatný dialog](../../test/moderation_sanction_test.dart) kontroluje
prázdný důvod u nového postihu a zamčený důvod při opakování zrušení.
Včetně klienta fronty, správy uživatelů a katalogu překladů prošlo 46 testů.
Matice rozložení v deseti jazycích měla 1 520 variant bez chyby vykreslení.
Ve 202 variantách ostatních obrazovek zaznamenala zkrácený text.
Ve scénářích `moderation-case` a `sanction` se žádný text nezkrátil.

Při společném průchodu na [vydaném webu](WEB_ENVIRONMENTS.md#mvp20-21-dev)
ověřit [výsledek auditu](../plans/MVP_21_LEGAL_REVIEW.md#owner-history-and-reasons).
V testovacím případu při přechodu z interní poznámky na varování musí být
důvod prázdný. Při návratu k původní volbě má poznámka zůstat rozepsaná.
Bez schváleného testovacího případu a účtu rozhodnutí neodesílat.
Prázdná fronta ani samotné otevření panelu neověří doručené varování.
Samostatné ověření dříve použitého resetu dokládá [BL-057](../BACKLOG.md#bl-057)
bez verze klienta. Pro [BL-058](../BACKLOG.md#bl-058) musí odkaz zůstat
nepoužitý a přirozeně vypršet. Nezapisovat adresu ani kód odkazu.

## Schválený balík a hranice

Vlastník 13. 12. schválil společnou opravu čitelnosti popisků firemní identity,
regrese skutečných motivů/klávesnice/deseti jazyků, sjednocení této matice,
commit/push, úplné CI a pouze DEV Hosting `shoutout-dev-46c81`.
Ruční kontrola se seskupí na konec. Bez nových Auth účtů či obsahových fixture,
změn Functions, Rules, rolí, kvót, retence, právní verze nebo provozních prostředků.
Kapacitní kampaň zůstává zrušená. Produkce/main/tagy nejsou součástí balíku.

Výchozí zdroj je `7e71906420df5cdad0cc0802743e605533fcb4cb`; jeho klientské
zdroje jsou shodné s vydaným c55d3ac, backend zůstává na c51fe72.
Výchozí Hosting je `d7c53bb92540969c`. Přesný nový zdroj/CI a skutečný rollout
jsou doložené v [DEV výsledku](#dev-result); samotný plán není živou akceptací.

<a id="dialog-feedback"></a>

## Čitelnost zpráv nad dialogy 21. 12. 2026

[Pilot přezdívek](NICKNAME_GUARD_INTEGRATION.md#dev-pilot) potvrdil,
že chyba obsazeného jména byla pod ztmavením. Dialog používal
`ScaffoldMessenger` stránky. Přesun zprávy k poli zachová vstup a oznámí
chybu přes živou oblast čtečky. Zpráva se při úpravě smaže. Zůstává
zachovaný režim opakování při neurčité odpovědi. Dvě selhání staršího
ručního potvrzení a aktivace Business se také zobrazí uvnitř okna.

[Společná vrstva](../../lib/dialog_feedback.dart) vykresluje ostatní
oznámení nad navigací a jejími dialogy i spodními panely. Stránky dostávají
původní rozměry a informaci o klávesnici. Trvalé akce pro polohu a logo
mají samostatné zavření. Stávající správce zpráv dál pozastavuje měření
přečtení. Bez změny serverových zápisů, oprávnění nebo dalších účtů.

[Regrese](../../test/dialog_feedback_test.dart) používá místní odpověď
o obsazeném jménu, opravu a úspěšné uložení ve všech deseti jazycích
a obou motivech při 360 × 640, zvětšení 140 % a simulované klávesnici.
Ověřuje také pořadí při otevření okna před i po oznámení, jeho akci,
zavření, odblokování měření přečtení a šířku na desktopu.
Místně prošlo 60 cílených testů a analýza sedmi souborů.
[Průchod s VoiceOver a klávesnicí telefonu](#manual-dec22) využil
neplatný formát jména bez potřeby založit nebo přejmenovat účet.

<a id="inline-errors"></a>

### Barvy chyb a mobilní průchod 21. 12.

Vlastník na DEV potvrdil čitelnost zprávy v dialogu přezdívky s otevřenou
klávesnicí. Po zrušení zůstalo jméno stejné. Potvrdil světlý a tmavý motiv,
reakci na systémový motiv i umístění dosahu v Nastavení. Feed byl prázdný.
Vzhled karet přijal podle předchozího průchodu. Nové zobrazení obsahu,
soukromé odpovědi a hlasový výstup čtečky tím nejsou doložené.

Při psaní používala [změna přezdívky](../../lib/src/profile_settings.dart)
i [registrace](../../lib/auth_gate.dart) pevnou červenou. Při uložení
používala hláška barvu motivu, která v tmavém režimu působila oranžově.
Oba stavy včetně ikon teď používají společnou barvu chyb v
[motivu aplikace](../../lib/main.dart). Světlý motiv používá `#C11224`,
tmavý `#FF7078`. Stejné odstíny přebírají ostatní formulářové chyby
a stavové ikony používající `colorScheme.error`. Úspěch zůstává zelený.
Spodní oznámení tehdy používala původní kontrastní dvojici barev.
Od 28. 12. je upravuje [společný standard](../reference/ARCHITECTURE.md#app-feedback).
Pozadí upozornění na omezenou tvorbu si zachovává původní odstíny.

Místně prošlo 52 testů v sedmi souborech a analýza čtyř souborů.
[Test vykreslení](../../test/dialog_feedback_test.dart) kontroluje v obou
motivech shodu barvy při psaní a po uložení, kontrast alespoň 4,5 ku 1
v dialogu, přechod `x` → `xx` → `xxx` a barvy spodního oznámení.
Mobilní průchod výše proběhl před změnou barev.

<a id="staff-navigation"></a>

### Moderace a ovládání klávesnicí 21. 12.

Na webu `fcc3720` prošlo podle vlastníka ovládání na počítači. Ve francouzštině
zůstávaly název sekce a role česky. Při Shift+Tab bylo těžké rozpoznat zaměřené
potvrzení opravy údajů firmy. Telefon skládal šest až osm položek do jedné
spodní lišty.

- [Navigace moderace](../../lib/staff_navigation.dart) vybírá stránky podle
  stabilního identifikátoru. Před vložením do záhlaví překládá název sekce
  i roli. Pod šířkou 900 logických pixelů otevírá tlačítko vpravo nahoře
  svislou nabídku v bezpečné oblasti displeje. Řádky sekcí mají alespoň
  52 bodů, aktuální sekce barvu i značku. Nabídku lze posouvat a zavřít.
  Na širším webu se posouvá boční lišta. Při ztrátě přístupu k otevřené
  sekci se zobrazí přehled. Přístupová pravidla se nemění.
- [Motiv](../../lib/main.dart) zvýrazní tlačítko při ovládání klávesnicí
  tříbodovým vnějším obrysem. Dotykové ovládání vlastní obrys nepřidává.
- Místně prošlo 74 testů v devíti souborech včetně [navigace a dialogů](../../test/web_regression_accessibility_test.dart).
  Při 320 × 568 a 180 % písma ve všech deseti jazycích a obou motivech
  prošla kontrola oddělených řádků a otevření poslední sekce. Testy ověřují
  i návrat šipkou, změnu šířky a role, francouzské záhlaví a přesun
  obrysu přes Shift+Tab s kontrastem potvrzení vůči dialogu alespoň 3 ku 1.

Při společné kontrole v DEV na telefonu pod TestAdmin otevřít nabídku,
přejít na poslední sekci, zkontrolovat označení a vrátit se šipkou.
Na počítači ve francouzštině ověřit „ShoutOut – Vue d’ensemble“ a
„Administrateur“, v opravě údajů firmy projít přes Shift+Tab potvrzení
a dialog zrušit. Neodesílat žádnou změnu. V rámci kontroly čtečky
ověřit stejný červený odstín chyby před i po neplatném uložení.

<a id="staff-nav-dev"></a>

### Vydání navigace v DEV 21. 12.

[Zdroj 4f688f5](https://github.com/MikeyBeatz/ShoutOut/commit/4f688f581283d3a960033c62f73bf0a5ba506324)
prošel [úplným CI 50901459506](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50901459506)
včetně 29/29 povinných kontrol. Verze `53502ea2cd27e8a3` na
`shoutout-dev-46c81` byla ve 21:50 UTC ve stavu FINALIZED před kontrolou
i po ní. Obsah souhlasil u 68/68 souborů na web.app a u 4/4 kontrolních
souborů na firebaseapp.com. Oproti verzi `b5bd63e380392cb2` se změnil jen
`main.dart.js`. Místní doklady jsou v `build/staffnav-release/`.

<a id="staff-entry"></a>

### Vstup po změně jazyka na telefonu

Na mobilním webu TestAdmin po výběru angličtiny či francouzštiny pozoroval
déle než deset sekund čekání s možností odhlásit se. Po návratu do profilu
druhý vstup prošel. Stejnou obrazovku mohou ukázat dvě kontroly před
moderací. Chybí důkaz, která z nich na zařízení čekala a proč.

Na trase `/admin` obnoví [čekací obrazovka](../../lib/account_entry.dart)
po třech sekundách viditelnosti jednou pouze čekající
[odběr](../../lib/live_data.dart). Nový odběr u SDK má vlastní klíč svázaný
s účtem, takže nedostane poslední událost z lokálního sdíleného odběru.
Po dalších šesti sekundách nabídne ruční opakování. Chyba odběru nabídne
opakování rovnou. Kód `P1` značí profil, `D1` stav žádosti o smazání.
Čekání pokračuje i po zobrazení chyby při překročení času, takže pozdější
potvrzení stačí. Skrytí karty ruší časovač a návrat začíná nový interval.
Počítadlo pokusů se skrytím neobnovuje.

[Vstupní kontroly](../../lib/auth_gate.dart) dál vyžadují potvrzený profil,
ověřenou absenci žádosti o smazání a původní kontroly přístupu. Časovač
nedává oprávnění. Přijaté smazání nelze přebít chybou nebo údajem z cache.
Diagnostika uvádí jen fázi a druh události. Ostatní trasy zachovávají
původní odběry. [Profil](../../lib/src/profile.dart) dovoluje jednotlivým
řádkům růst podle názvů, zachovává pořadí, minimální výšku a dva nebo tři
sloupce podle velikosti písma.

- Místně prošla analýza a 102 testů v 11 souborech včetně [časování a změny účtu](../../test/account_entry_test.dart),
  [izolace odběru](../../test/live_data_test.dart) a [mobilní mřížky](../../test/mobile_accessibility_test.dart).
- V dočasné kopii v Chromu na 360 × 740 prošlo všech 90 různých dvojic
  jazyků včetně 9/9 do angličtiny a 9/9 do francouzštiny. Zmizela dvě
  přetečení o 7 bodů v dlaždicích profilu. Test použil skutečný výběr
  jazyka a dlaždici Moderace, simulované odběry, identitu a obsah sekcí.
  V angličtině, francouzštině, němčině a češtině se po zdržení obou
  kontrol zobrazil správný kód a následné potvrzení umožnilo vstup.
  Záznam je v `build/staffnav-release/locale-phone.log`.
- V DEV na původním mobilním prohlížeči pod TestAdmin změnit jazyk na
  angličtinu a hned otevřít Moderaci. Zkontrolovat nabídku a vrátit se.
  Totéž zopakovat s francouzštinou. Při potížích zaznamenat první kód
  nebo přesnou obrazovku. Bez zásahu do cizích účtů či rozhodnutí.

<a id="staff-entry-dev"></a>

### Ověření první úpravy vstupu 21. 12.

[Zdroj fe276b2](https://github.com/MikeyBeatz/ShoutOut/commit/fe276b220fd2b98216ef3646a5da8fd64e30720a)
prošel [úplným CI 50913377669](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50913377669)
včetně 29/29 povinných kontrol. Na `shoutout-dev-46c81` byla ve 22:52 UTC
ověřena verze `d0b3f63cc19f3a0d` před kontrolou souborů i po ní.
Souhlasilo 68/68 na web.app a 4/4 na firebaseapp.com. Oproti verzi
`53502ea2cd27e8a3` se změnil pouze `main.dart.js`.
Doklady jsou v `build/language-entry-release/`.

Na původním telefonu TestAdmin v angličtině pozoroval P1. Po několika
opakováních se přehled otevřel bez dalšího klepnutí. Kód určil fázi
profilu. Nerozlišuje výpadek odběru od neúplných metadat. Pro výlučnou
souvislost s konkrétním jazykem chybí důkaz. První simulace před kliknutím
v běžných 90 dvojicích vždy dodala potvrzený profil.

<a id="staff-profile-read"></a>

### Přímé ověření profilu během ukládání jazyka 22. 12.

V [Nastavení](../../lib/src/profile.dart) se mění jen `users/{uid}.language`.
[Volba jazyka](../../lib/app_locale.dart) po zápisu ověřuje aktuální relaci
i pořadí voleb. Opožděné potvrzení po změně účtu nebo novější volbě
nepřepíše jazyk zařízení. Čekající zápis sám neurčí výchozí jazyk.
Poloha, filtr oblasti a oprávnění zůstávají beze změny.

Při čekání P1 na webové trase `/admin` po třech viditelných sekundách
nebo po výslovném opakování spustí [vstupní kontrola](../../lib/auth_gate.dart)
vedle nového odběru jedno čtení vlastního profilu v transakci bez zápisu.
Jeden pokus má limit šest sekund. Běžný rychlý vstup toto čtení neprovádí.
[Zpracování výsledku](../../lib/account_entry.dart) vyžaduje stejnou relaci,
shodné UID a potvrzení bez cache či čekajících zápisů. Potvrzená změna,
odstranění profilu nebo chyba živého odběru mají přednost před pozdní
odpovědí. Kontroly smazání účtu, zákazů, podmínek a role zůstávají
v původním pořadí. Při výpadku zůstává dostupné opakování i odhlášení.

Místně prošla analýza a 146 testů ve 12 souborech včetně
[44 nových scénářů](../../test/staff_profile_recovery_test.dart).
V dočasné kopii v Chromu na 360 × 740 prošlo 90 dvojic včetně 9/9 do
angličtiny a 9/9 do francouzštiny. Test otevřel moderaci před potvrzením
odběru. Ve 30 případech dorazilo včas, v dalších 60 pomohlo právě jedno
přímé čtení. Ve 30 z těchto 60 doběhl zápis jazyka až po zahájení
obnovy. Test používal výběr jazyka, dlaždici a navigaci aplikace,
simulovanou identitu, zápis, čtení a obsah sekcí. Doklady jsou
v `build/p1-release/`. [Zdroj f9d1934](https://github.com/MikeyBeatz/ShoutOut/commit/f9d1934ac61b93a39f584b3708fb6917ea018f17)
prošel [úplným CI 50926420337](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50926420337).
Na DEV souhlasilo 68/68 souborů web.app a 4/4 kontrolních souborů druhého
hostitele. Na iPhonu se přehled otevřel se zpožděním. Při spuštění se
krátce zobrazila i načítací stránka. Uživatel výsledek zatím nepřijal.

<a id="safari-firestore"></a>

### Potvrzení profilu ve WebKitu a návrat z moderace 22. 12.

V místním WebKitu 26.0 s Firebase JS 12.19.0 a emulátorem přišlo potvrzení
zápisu jazyka, ale odběr dál hlásil čekající změnu. V angličtině to trvalo
alespoň 21,5 s. Při zápisu tmavého motivu se stejný jev projevil i bez
změny jazyka. Při rozděleném doručení francouzské volby odešel z místního
serveru dokument a jeho potvrzení ve stejné milisekundě. Prohlížeč vydal
druhou část až s dalším provozem po 5,6 s. Při společném doručení týchž
částí se stav potvrdil 66 ms po zápisu. Doklady v `build/p1-release/`
zahrnují `exp-shape-divided-*`, `exp-shape-joined-*` a `wk-poll90-*`.
Výsledek odpovídá [chybě WebKitu 322545](https://bugs.webkit.org/show_bug.cgi?id=322545).
Skutečnou verzi enginu ani časový průběh na původním iPhonu neznáme.

[Firebase](https://firebase.google.com/docs/reference/js/firestore.firestoresettings)
popisuje vynucený long polling jako experimentální řešení zadržovaných
odpovědí s možnou režií. [Webový výběr](../../lib/firestore_transport_web.dart)
využívá detekci Flutteru pro Safari a iOS. [Při inicializaci](../../lib/main.dart)
se nastaví jen `webExperimentalForceLongPolling` před prvním čtením.
Na těchto prohlížečích se změna týká všech odběrů Firestore. Ostatní weby
ponechají výchozí automatickou detekci SDK a nativní aplikace se nemění.
Zůstávají kontroly profilu, relace, role i záložní čtení při čekání P1.

[Návrat z moderace](../../lib/staff_navigation.dart) zavře otevřenou
zásuvku a opustí aktuální trasu. Samostatná první trasa přejde na `/`.
Ve staré verzi po třech návratech přes nabídku zůstaly čtyři instance
domovské stránky. Jde o samostatný problém s navigací.

Prošla analýza a 87 testů včetně [návratů](../../test/staff_navigation_test.dart).
[Devět kontrol volby přenosu](../../test/firestore_transport_browser.dart)
prošlo v Chromu v izolované kopii s místními soubory CanvasKit z SDK.
S vynucenou volbou dorazilo potvrzení u 90/90 dvojic jazyků. Poté aplikace
v místním WebKitu s rozměry iPhonu 13 vybrala přenos sama. Na testovacím
profilu z emulátoru prošlo 17/17 vstupů přes skutečné kontroly aplikace
bez P1, po každém návratu zbyla jedna původní stránka. Čas od otevření
moderace do přehledu byl 371–902 ms. Výsledky jsou v `build/safari-check/`.

<a id="safari-firestore-dev"></a>

### Vydání pro Safari 22. 12.

[Zdroj 4b2516b](https://github.com/MikeyBeatz/ShoutOut/commit/4b2516b039198588d8adeefbadeb807d5e763437)
prošel [úplným CI 51011968771](https://github.com/MikeyBeatz/ShoutOut/actions/runs/51011968771)
včetně 29 povinných kontrol. Na `shoutout-dev-46c81` se změnil pouze
`main.dart.js`. V 10:05 SEČ byla před kontrolou i po ní aktivní dokončená
verze Hostingu `cc1e928479b48c4c`. Souhlasilo 68/68 veřejných souborů
na web.app a 4/4 na firebaseapp.com. Doklady v `build/safari-check/` jsou
`ci-verified.json`, `preflight.json` a `public-proof.json`. Předchozí
ověřená verze pro návrat je `1f164b850c468cbc`.

V [DEV](https://shoutout-dev-46c81.web.app/?mvp=4b2516b) na původním
iPhonu pod TestAdmin porovnat v Safari první otevření moderace po výběru
angličtiny, francouzštiny a kontrolního jazyka. Vracet se položkou
„Běžná aplikace“ (Main app / Application standard) a sledovat návrat do
původního Profilu. Krátké načtení při startu měřit odděleně od čekání P1
po změně jazyka. [Kontrola na 23ed716](#manual-dec22) následně prošla.

<a id="account-loading-logo"></a>

### Načítání účtu 22. 12.

Po vydání pro Safari uživatel popsal zlepšení. Při běžném startu se
stále zobrazovalo „Log out“. Bylo to tlačítko pro ruční odhlášení,
které původní obrazovka nabízela už během čekání na potvrzení účtu.

[Nová obrazovka](../../lib/account_entry.dart) při startu a vstupu do
moderace používá [logo ShoutOut](../../lib/loading_logo.dart). Megafon se
jemně natáčí, vnější oblouk se otočí za 2,6 s. Při omezení animací je
značka statická. Čtečka oznámí načítání. Po třech sekundách viditelného
čekání na stejnou kontrolu se objeví „Ověřujeme účet…“ v jazyce aplikace.

Při chybě profilu (P1) nebo kontroly smazání (D1) se zobrazí možnost
opakování a odhlášení. Při čekání bez odpovědi se tyto akce nabídnou
po dalších šesti sekundách. Pozdější potvrzení z odběru stále platí.
[Běžný vstup](../../lib/auth_gate.dart) automaticky neobnovuje odběr.
V moderaci zůstává původní obnovení po třech sekundách. U ostatních
kontrol, například souhlasu a role, se mění jen zobrazení čekání.

Vstup do moderace používá stejnou obrazovku na [webu](../../lib/src/staff_workspace.dart)
i v [nativní aplikaci](../../lib/src/moderation.dart). Při výměně kontrol
se zachová úhel otáčení loga. Ověření účtu se nezobrazuje během načítání
obsahu, například Shoutů ve feedu.

Místně prošla analýza, 108 cílených testů a 14 kontrol v Chromu.
[Testy loga](../../test/account_loading_test.dart) zahrnují omezení pohybu,
rozměry 320 × 420 při dvojnásobné velikosti textu, oba motivy, deset jazyků
a popisky pro čtečku. [Testy čekání](../../test/account_entry_test.dart)
a [kontroly smazání](../../test/account_deletion_gate_test.dart) ověřují
chyby, opakování i pozdní potvrzení. Místní náhled obou motivů je
v `build/loading-check/ShoutOut-loading.gif`.

Po vydání na iPhonu spojit první start s kontrolou vstupu do moderace
a návratu přes nabídku. Při normálním startu se nemá objevit odhlášení.
Ověřit také statickou značku při zapnutém omezení pohybu.

<a id="content-loading-logo"></a>

### Načítání hlavního obsahu 22. 12.

[Společná značka](../../lib/loading_logo.dart) při čekání na hlavní obsah
zůstává uprostřed dostupné plochy a v nízkém panelu se zmenší. Čtečka
oznámí načítání v jazyce aplikace. Text „Ověřujeme účet…“ se týká pouze
vstupních kontrol. Ve [firemním profilu](../../lib/src/business.dart)
počká informace o nedokončeném profilu na výsledek načítání.

- Ve [feedu](../../lib/src/feed.dart) ukazuje první načtení logo. Obnova
  načteného feedu ponechá malý ukazatel v tlačítku.
- Na stejném principu fungují Mé Shouty, uložené příspěvky, komentáře,
  výpisy na profilech, oznámení, pobočky a propagace. [Seznamy se stránkováním](../../lib/src/lifecycle_sources.dart)
  zachovají při pokračování posun i v případě prázdné první dávky s dalším
  kurzorem. Během prvního načítání se nad logem nezobrazuje druhý proužek.
- [Fronta moderace](../../lib/moderation_queue_view.dart) zachová filtry.
  Logo se používá také při načítání samostatné historie postihů, detailu
  uživatele a hlavního obsahu archivu. Při načítání historie pod již
  zobrazeným detailem zůstane malý ukazatel.

Tlačítka, dílčí operace v dialozích a přílohy si ponechají malé ukazatele.
Úprava se týká obrazovek běžící aplikace Flutter. Úvodní stažení webu
před spuštěním Flutteru a samostatná stránka pro odkazy z e-mailů zůstaly
beze změny. Serverové požadavky na obsah i zacházení s chybami zůstávají
stejné.

Společná kontrola prošla v 19 souborech testů (200/200), v Chromu
v devíti souborech (63/63) s místním CanvasKit v oddělené kopii.
Analýza Flutteru a formátování 37 zdrojových a testovacích souborů
prošly. [Kontrola feedu](../../test/spatial_feed_view_test.dart) rozlišuje
první načtení a obnovu. [Knihovna](../../test/lifecycle_source_gateway_test.dart)
ověřuje i prázdnou stránku s pokračováním. [Moderace](../../test/moderation_queue_view_test.dart)
zahrnuje změnu filtru po chybě a [historie](../../test/staff_history_pager_test.dart)
odlišuje samostatnou stránku od vložené části. Výsledky jsou místně
v `build/loading-check/app-test.log`, `app-chrome.log` a `app-analyze.log`.

<a id="loading-logo-dev"></a>

### Vydání společného načítání do DEV 22. 12.

[Zdroj 23ed716](https://github.com/MikeyBeatz/ShoutOut/commit/23ed71675127aa8d3615fc03bb8108d3220866ad)
prošel [úplným CI 51041748133](https://github.com/MikeyBeatz/ShoutOut/actions/runs/51041748133)
včetně 29 povinných kontrol. Na Hostingu `shoutout-dev-46c81` se změnil
jen `main.dart.js`. V 12:44 SEČ byla před kontrolou i po ní aktivní
dokončená verze `b30c0ad962d6d16c`. Souhlasilo 68/68 veřejných souborů
na web.app a 4/4 na firebaseapp.com. Návratová verze `cc1e928479b48c4c`
odpovídá `4b2516b`. Místní doklady v `build/loading-check/` zahrnují
`ci-verified.json`, `preflight.json`, `public-proof.json` a `previous.json`.

[Společný průchod v Safari na iPhonu](#manual-dec22) potvrdil start,
omezení pohybu a vstup do moderace po změně jazyka včetně návratu.

<a id="dialog-feedback-dev"></a>

### Vydání hlášek do DEV 21. 12. 2026

[Zdroj fcc3720](https://github.com/MikeyBeatz/ShoutOut/commit/fcc372073d516d6b9d2338883a80d97b503f9ef7)
prošel [úplným CI 50699013611](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50699013611)
včetně všech 29 požadovaných kontrol. V izolovaném Chrome prošlo také
5/5 scénářů. Místní testovací server vracel pro dva soubory CanvasKit
chybu 404. Testovací rámec proto dostal shodné soubory JS a WASM z SDK
a stejný font Roboto vložený do dočasné kopie testu. Vydávaná aplikace
tyto úpravy neobsahuje. Hlasový výstup na fyzickém telefonu dokládá
[pozdější kontrola](#manual-dec22).

Na `shoutout-dev-46c81` se změnil pouze `main.dart.js`. V 01:45 SEČ
byla verze Hostingu `b5bd63e380392cb2` ve stavu FINALIZED před kontrolou
i po ní. SHA-256 souhlasí u 68/68 souborů na web.app a u všech čtyř
kontrolních souborů na firebaseapp.com. Předchozí ověřená verze
`fd71f3f75eff63c0` zůstala připravena pro návrat, který nebyl potřeba.
Místní doklady jsou v `build/dialog-rollout/` v souborech
`ci-verified.json`, `deploy.log`, `public-proof.json` a `rollback.json`.

## Potvrzený nález a oprava

Paměťová diagnostika skutečných widgetů/motivů měla80 kombinací: deset jazyků,
oba motivy,320px/2× písmo, klávesnice0/300px a dva administrační vstupy.
Ve40 identity-dialog variantách byly zkrácené názvy polí; nejde o40 různých vad.
Dalších16 kontrol cs/fr potvrdilo oříznutí i po odscrollování k poli.
Formulář posouvat šel; nešlo o úplně nedostupný dialog. Kontrast, názvy
ovládacích prvků a měřené dotykové plochy prošly. Diagnostika měla0 odeslání.

[Oprava](../../lib/business_identity_admin.dart) používá zalomitelný popisek
nad vstupem, vyloučený z duplicitního čtení, a plný sémantický název pole.
Zachovává ValueKeys, controllery, maxLength, validaci, payload, busy/pending
stavy i původní požadavek při nejisté odpovědi. Nové překladové klíče nepotřebuje.

[Trvalá regrese](../../test/web_regression_accessibility_test.dart) používá
skutečné motivy aplikace, načtené fonty a skutečný dialogový route. Pokrývá:

- 160 variant identity: deset jazyků × dva motivy ×320/840px ×1×/2× písmo
  × klávesnice0/300px. Každý celý popisek musí jít přečíst a čtečka jej musí
  dostat jako název příslušného vstupu; kontroluje se kontrast i dotykové plochy.
- 80 variant administračního prémia: deset jazyků × dva motivy ×320/840px
  × aktivní/neaktivní stav, s2× písmem a pouze paměťovým stavovým streamem.
- Tab/Shift-Tab, Enter, Escape, povinný důvod, zákaz zavření během odesílání,
  oznámení nejistého výsledku, opakování stejných hodnot a neduplikovanou
  klávesnicovou akci prémia. Transport je nahrazen vlastním paměťovým modelem.

Tato regrese je součástí běžného `flutter test`. Výstup je
`build/web-regression/accessibility.json`; volitelné `WEB_REGRESSION_IMAGES=1`
uloží pouze dva francouzské náhledy úzkého dialogu. Nejde o nové runtime assety.
Úspěšné Flutter semantics/guideline testy nenahrazují skutečnou čtečku v prohlížeči.

## Aktuální kontrakt pro ruční scénáře

Platí pro vydaný aktivní DEV profil. Vypnuté kompatibilní cesty mají vlastní
automatické testy; jejich očekávání se nepřenášejí do ručního průchodu DEV.

| Oblast | Aktuální očekávání a zdroj |
|---|---|
| Jazyky | cs/en/de/pl/sk/uk/vi/it/fr/eo podle [AppLocalizations](../../lib/l10n/app_localizations.dart) |
| Platnost | Pevných48h pro základ; prémium zvolené Business pobočky dovolí celé3–7 dní, [formulář](../../lib/src/create_shout.dart) |
| Pobočky/prémium | 50/24h a2min pro každou pobočku zvlášť, dvě současné propagace na firmu, samotné prodloužení místo nezabere; [přijatý pilot](../plans/BUSINESS_BRANCH_PUBLICATION_LIMITS.md#functional-pilot-complete) |
| Dosah | Maximum v Nastavení, výchozí50km; hlavní feed má řazení/kategorii, [přijatý telefon](FEED_DISTANCE_SETTINGS_2026-12-06.md#phone-accepted) |
| Poloha | Po prvním povolení pokračovat bez druhé obnovy; odmítnutí/timeout/nedostupnost mají vlastní stav a bezpečné opakování, [acquisition](../../lib/location_acquisition.dart) |
| Historie | Mimo aktivní feed; vlastník má7 dní pouze čtení, oprávněná archivní moderace má samostatný přístup, [vlastní seznam](../../lib/src/own_shouts.dart) |
| Moderace | Globální metadata a územní filtr fronty; otevření podkladu/rozhodnutí samostatně podle role a oblasti, [reader](../../functions/moderation_queue_reader.js), [rozhodnutí](../../functions/moderation_case_decision.js) |
| Business | Ruční zamítnutí/oprava/schválení/pozastavení/reaktivace, důvěryhodná identita, bez automatického registru/plateb, [aktuální pravidla](../reference/BUSINESS_VERIFICATION.md) |

<a id="regression-evidence"></a>

## Matice důkazů a zbývajícího ověření

„Přijato“ znamená doložený konkrétní průchod. „Automatické“ znamená uvedenou
vrstvu, nikoli novou živou či fyzickou akceptaci. Prázdný feed/fronta může
prokázat prázdný stav, nikoli nepřítomné interakce. Výsledky jiné role se
nezaměňují za roli původně plánovanou.

| ID / oblast | Existující podklad | Zbývající hranice |
|---|---|---|
| G-START | [První načtení obou účtů](FEED_STARTUP_VISIBILITY_2026-11-30.md#client-accepted), [přijatá poloha](WEB_ENVIRONMENTS.md), [automatické získání polohy](../../test/location_acquisition_test.dart) | [Návrat a přepnutí účtu v DEV](#business-inbox-result-dec28) ověřeny ve stejném okně Chromu. |
| G-AUTH | [Přijetí podmínek, odhlášení a smazání](../plans/accounts/ARCHIVE_LEGACY_DEV_ASSESSMENT.md), [legal stav](../../test/legal_acceptance_state_test.dart), [vlastní smazání](../plans/BUSINESS_PILOT_COMPLETION.md#owner-deletion-complete), [osobní reset](REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-c90-result), [použitý odkaz, vstupy a čekání po opravě synchronizace](#business-email-inbox-dec28) a [neplatný odkaz v DEV](#reset-invalid-dec28) | [Odmítnutí přirozeně expirovaného odkazu a zrušení žádosti](#reset-expiry-dec29) ověřeny v DEV. |
| G-FEED | [Uzavřený A0–B4](../plans/feed/B4_DEV_ROLLOUT.md#feed-final-acceptance-complete), [cold/warm/restore pilot](FEED_READ_DEV_ROLLOUT_2026-11-30.md), [delta testy](../../test/feed_delta_client_test.dart) | [Změna sítě a účtu v DEV](#network-dec27) ověřena. Již přijaté piloty neopakovat. |
| G-PRIVATE | [Motiv a akce](PRIVATE_REPLY_UI_2026-11-30.md), [widget](../../test/private_reply_card_test.dart), [ruční výsledek](#manual-dec22) | Oba motivy a zobrazení účastníkům potvrzeny. |
| B-FLOW | [Složená DEV akceptace](../plans/BUSINESS_PILOT_COMPLETION.md#owner-deletion-complete), [ověření e-mailu a vlastní zrušení](REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-c90-result), [čekání bez předčasných požadavků po přihlášení i obnově hesla](#business-email-inbox-dec28) | [Přepnutí na schválenou firmu, načtení feedu a otevření komentáře z oznámení](#business-inbox-result-dec28) ověřeny v DEV. |
| S-ROLE | [Fronta F-04](../plans/MODERATION_QUEUE_COMPLETENESS.md#dev-pilot-complete), [sankce/resolve](../plans/BUSINESS_PILOT_COMPLETION.md#owner-deletion-complete), [autorita](MVP_AUTHORITY_READ_FIX_2026-11-28.md), [region a varování v emulátoru](#regional-warning-dec28) | V DEV přijato [rozhodnutí podle CZ a historie postihů](#regional-warning-dev-dec29), [oddělení varování a interního postihu](#warning-recipient-dev-dec29) i [přepnutí účtů a úklid](#web-regression-complete-dec29). [Odebrání role bez odhlášení](#role-fix-dec29) ověřeno místně. |
| N-RECOVERY | [Feed session](../../test/feed_session_test.dart), [news binding](../../test/feed_news_binding_test.dart), [Business retry](../../test/business_review_test.dart), [síťová perzistence](../../test/read_sync_transport_browser.dart), [Chrome 27. 12.](#network-dec27), [posun seznamu](../../test/spatial_feed_view_test.dart) | Přijato v DEV. Slow 4G, výpadek, návrat online, zachování karty a změna účtu byly ověřeny ručně. Posun pokrývá automatický test. |
| A-LAYOUT | [1520 rozložení a 60 klávesnicových variant](LOCALIZATION_LAYOUT_AUDIT_2026-11-30.md), [240 nových variant](../../test/web_regression_accessibility_test.dart), [motivy](#inline-errors), [iPhone a počítač](#manual-dec22) | Potvrzeny celé popisky a zaměření v češtině a francouzštině. Pokrytí všech deseti jazyků dokládají automatické testy. |
| A-READER | [Reakce a dotykové plochy](../../test/mobile_accessibility_test.dart), [nové vstupy a klávesnice](../../test/web_regression_accessibility_test.dart), [VoiceOver a klávesnice](#manual-dec22) | Potvrzeno na iPhonu a pomocí Tab a Shift+Tab na počítači. Českou výslovnost značky prověřit po MVP. |
| L10N | [Statický a rozměrový audit](LOCALIZATION_LAYOUT_AUDIT_2026-11-30.md), [katalog](../../test/localization_catalog_audit_test.dart) | Žádná nová rodilá/právní jazyková revize. Nula chyb katalogu není důkaz kvality libovolného právního překladu |

Produkční konfigurace, prostředky, provozovatel/právní minimum, monitoring,
optimalizace a startovní brána zůstávají vlastními MVP-21–24 kroky.
Tento balík jimi nenahrazuje MVP-19/20 a nezavírá neprovedené živé scénáře.

<a id="expiry-warning-local"></a>

## Expirace a varování · místní ověření 28. 12. 2026

Oba integrační testy používají složená pravidla se stejným otiskem jako
[vydání DEV](WEB_ENVIRONMENTS.md#notifications-dev). Běžely proti syntetickým
datům v emulátoru Firestore 1.22.0. Při místním ověření nevznikl v DEV
testovací obsah ani postih. Pozdější [časová zkouška v DEV](../plans/MVP_21_LEGAL_REVIEW.md#dev-expiry-result)
použila dva schválené Shouty bez postihu.

| Kontrola | Výsledek |
|---|---|
| [Plná karta a časová kontrola detailu](../../test/shout_content_expiry_test.dart) | Bez dalšího snímku dat zmizel název, text i ovládání cizího příspěvku. Test zahrnuje shodné termíny, dřívější `publicUntil` i starší dokument bez něj. Vlastní historie zůstala jen ke čtení do `historyUntil`. |
| [Původní spojení](../../tools/rules/content_lifecycle.integration.test.mjs) | Po přirozeném uplynutí platnosti bez zápisu vrátilo čtení přes původní kanál Listen Shout, komentář, seznam a dokonce druhý, dosud nenačtený Shout. Všechna tato čtení měla `fromCache=false`. Samostatné čtení místní kopie komentáře mělo `fromCache=true`. |
| Nové čtení | Transakce na původní instanci odmítla Shout i komentář. Nové spojení a obnovené spojení zamítly přímá čtení i seznam. Historie autora zůstala dostupná. Soukromá odpověď byla přístupná oběma účastníkům, třetí osobě byla odepřena. |
| [Rozhodnutí moderační fronty](../../tools/rules/moderation_authority.integration.test.mjs) | Od podání hlášení přes rozhodnutí i jeho opakování vzniklo jediné varování. Příjemce získal v seznamu i detailu stejný důvod, ID uživatele, moderátora a postihu a čas. Hlášení, oznamovatel a archivní obsah se do varování nepřenesly. Přímé čtení interních podkladů příjemcem bylo odmítnuto. Oznamovatel ani jiný běžný účet nezískali cizí varování. |

**Dostupnost živých dat 28. 12. v 11:37 UTC.** Souhrnné dotazy v DEV
nenašly Shout s budoucím `publicUntil`. Jediné varování nepatřilo žádnému
ze čtyř účtů společného průchodu. Obsahovalo všech pět očekávaných polí.
Pro ID oznamovatele, zdroj hlášení, interní poznámku a kontrolované odkazy
na podklady byly součty nulové. Kontrola nepřečetla obsah odůvodnění
ani neověřila čtení přihlášeným uživatelem. [Serverové knihovny](https://firebase.google.com/docs/firestore/security/rules-conditions)
ověřují oprávnění pomocí IAM. Nový živý případ ani postih
nebyly součástí tohoto úseku.

**Porovnání emulátoru a DEV.** [Úplné CI ze zdroje `b6d252e`](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52286627569/job/161699592656)
zopakovalo v emulátoru čtení po expiraci včetně dosud neotevřeného Shoutu.
[Čas pravidel](https://firebase.google.com/docs/reference/rules/rules.firestore.Request#time)
označuje přijetí požadavku službou. Samotná definice nerozhoduje, jak
služba vyhodnotí další čtení na běžícím kanálu.
Test výsledek původního spojení samostatně zaznamenává. Úspěch ostatních
kontrol nepotvrzuje odepření na tomto kanálu.
[V nové relaci na DEV](../plans/MVP_21_LEGAL_REVIEW.md#dev-expiry-client)
bylo šest veřejných čtení po zásahu údržby odmítnuto, soukromá odpověď
účastníkovi zůstala. TestBusiness potvrdil obě položky v historii
s komentáři. Neaktivní pole pro zadání komentáře tam zůstalo viditelné.
Při běžném psaní chybělo tlačítko odeslání vedle pole.
Měření v původní relaci se přerušilo. Ve [druhém vzorku v DEV](../plans/MVP_21_LEGAL_REVIEW.md#dev-expiry-open-result)
z otevřeného detailu automaticky zmizel veřejný text i komentář.
Server ještě před údržbou odmítl všech šest veřejných čtení a účastník
dál viděl soukromou odpověď. Kopie komentáře zůstala v místní mezipaměti.
Přístup příjemce dokládá [kontrola varování v DEV](#warning-recipient-dev-dec29).
Čtení názvů ve starých oznámeních řeší
[oddělený úklid](../plans/MVP_21_LEGAL_REVIEW.md#notification-cleanup-dev).

<a id="regional-warning-dec28"></a>

## Regionální rozhodnutí a soukromí varování · 28. 12. 2026

V emulátoru Firestore prošlo 53 různých testů ve čtyřech sadách.
Po opravě odkazu na ID testovacího Shoutu prošla dotčená sada 15/15.
Použité scénáře pokrývají [oprávnění a pravidla](../../tools/rules/moderation_authority.integration.test.mjs),
[rozhodnutí fronty](../../functions/moderation_case_decision.integration.test.js),
[postihy](../../functions/moderation_sanctions.integration.test.js) a
[přístup k frontě](../../tools/rules/moderation_queue_access.integration.test.mjs).

| Situace v emulátoru | Pozorování |
|---|---|
| Dva moderátoři úrovně 3, jeden pouze pro DE, druhý pouze pro CZ-42 | Oba viděli stejná metadata českého hlášení včetně důvodu. Filtr CZ prvnímu neumožnil otevřít podklad ani zahájit rozhodnutí. Případ zůstal beze změny. |
| Podklad CZ-42 | Sousední CZ-41 nestačí. CZ-42 dovolila čtení s jedním záznamem přístupu. Po změně na DE se zastavil i rozpracovaný postih, hlášení zůstalo otevřené. |
| Obnovení oprávnění pro CZ | Stejný požadavek dokončil původní rozhodnutí. Opakování po další ztrátě oprávnění bylo zamítnuto. S obnovenou CZ-42 vrátilo stejný výsledek. Vzniklo jediné varování a jediný interní postih. |
| Přihlášený příjemce | Seznam i samostatné čtení vrátily přesně [pět polí varování](../reference/INTERNAL_MODERATION.md#varování). Příjemce, oznamovatel i třetí běžný účet neměli přístup k internímu postihu, hlášení ani archivu. Oznamovatel ani třetí účet nemohli číst cizí varování. Nevznikl zákaz ani omezení tvorby. |

**Předběžná kontrola DEV bez zápisů.** Dne 28. 12. v 19:34:50 UTC byly
v `shoutout-dev-46c81` aktivní fronta, archivace i geografie. TestModerator
měl úroveň 3 a přidělené CZ i CZ-42. Ověřené profily Bright_Otter_182,
TestBusiness, TestModerator a TestAdmin neměly varování, blokaci, omezení
tvorby ani žádost o smazání. Ve frontě nebyl otevřený případ. Tento stav
je třeba ověřit znovu před případným průchodem. Chybějící údaje pro živý
test jsme nevytvářeli.

<a id="warning-session-dec28"></a>

### Otevřená obrazovka po změně účtu

Před opravou ve čtyřech klientských sadách prošlo 39 různých testů
([panel](../../test/moderation_queue_view_test.dart), [postihy](../../test/moderation_sanction_test.dart),
[klient fronty](../../test/moderation_queue_client_test.dart) a [odběry](../../test/live_data_test.dart)).
Dvě další místní diagnostiky se simulovanou autentizací však zopakovaly
chybu. V aplikaci `ShoutOutApp` otevřít nad úvodní stránkou buď
`WarningHistoryPage` s doručeným důvodem, nebo dialog s
`ModerationCaseDecisionPanel` a rozepsanou interní poznámkou. Bez zavření
odhlásit první účet a následně přihlásit druhý. V obou případech zůstal
text první relace viditelný po odhlášení i po změně uživatele.

[AuthGate](../../lib/auth_gate.dart) změnil obsah pod otevřenou obrazovkou.
Původní [odběr](../../lib/live_data.dart) varování skončil a opožděná událost
se nezobrazila. V navigaci ale zůstal předchozí obsah. Test dokládá riziko
zobrazení již načtených údajů na sdíleném zařízení. Nedokládá úspěšné nové
čtení cizích dat ze serveru ani skutečné zpřístupnění údajů v DEV.
Před živým varováním ověřit odstranění obou obrazovek včetně dialogu,
rozpracované poznámky a stavu případného opakování požadavku.

**Opožděný krok rozhodnutí.** [Test klienta](../../test/moderation_queue_client_test.dart)
zadržel odpověď na první krok. Dokud byl přihlášen jiný uživatel,
původní operace se zastavila, bez předání průběhu a bez smazání poznámky
nového uživatele. Samostatná diagnostika se simulovaným přenosem ověřila
ještě návrat stejného uživatele. Mezi odesláním a odpovědí došlo
k odhlášení, volání `forgetUser` a novému přihlášení se stejným UID.
Původní operace přesto předala průběh a zavolala další krok. Kontrola
samotného UID v [klientovi](../../lib/moderation_queue_client.dart)
obě relace nerozlišila. Žádné skutečné rozhodnutí se neodeslalo.

<a id="session-fix-dec28"></a>

### Oprava oddělení relací · místní výsledek

Po změně [životního cyklu aplikace](../reference/ARCHITECTURE.md)
prošlo **196 testů v 19 cílených sadách**. Počet zahrnuje i dříve
spuštěné sady. Všechna data v těchto testech byla místní.

- [Šest scénářů navigace](../../test/account_session_navigation_test.dart)
  běželo nad skutečným stromem aplikace se simulovanou autentizací a databází.
  Na prvním snímku po doručení odhlášení zmizel důvod varování i předchozí
  hláška se zapnutým i vypnutým sledováním přečtení. Nový účet mohl
  synchronizovat přečtení. Přímá změna účtu zavřela i moderaci a potvrzení
  postihu. Odhlášení a návrat stejného UID před vykreslením zahodily
  poznámku. Samotná aktualizace uživatele, jazyka či motivu ji zachovala.
  Formulář obnovy a přihlášení použil simulované služby. Při prvním
  přihlášení zůstala otevřena zkušební registrační stránka.
- [18 testů klienta fronty](../../test/moderation_queue_client_test.dart)
  zahrnuje odhlášení před odesláním, během zahájení i pokračování.
  Opožděný výsledek nezměnil stav další relace. Výslovné pokračování
  rozpracované serverové úlohy fungovalo i po návratu stejného uživatele.
  Dvě souběžná pokračování ve stejné relaci sdílela jeden průchod.

Bez změn backendu, pravidel, lhůt či datového formátu. Oba testovací balíčky
Firebase byly již v zámku závislostí ve stejných verzích. Oprava nemá
přepínač. Pro návrat stačí předchozí klient, který však znovu vykazuje
[popsané riziko](#warning-session-dec28). Ověření dvou karet v DEV a živý
postih zbývají. [Ztrátu role ve stejné relaci](#role-revocation-dec28)
řeší [navazující úprava](#role-fix-dec29).

<a id="session-tabs-dec28"></a>

### Dvě karty stejného prohlížeče · 28. 12. 2026

[Úplné CI 52377588739](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52377588739)
pro `5b49455448822573cd3c96f7f50d22d82ef532b8` prošlo při třetím pokusu
bez změny zdrojů. Dva předchozí běhy skončily při místní kontrole nástroje
pro DEV. Přesná příčina těchto dvou neúspěchů není potvrzena.

V samostatném testovacím sestavení [ShoutOutApp](../../lib/main.dart)
proběhlo 13 kontrolních bodů ve dvou kartách izolovaného Chromu.
Web používal přepínače DEV a [SDK Auth 12.19.0](../../tools/registration_web_sdk.mjs)
se skutečným předáváním stavu mezi kartami. Odpovědi Auth a data Firestore
byly simulované, externí přenosy stránky zablokované. Ověřoval se strom
widgetů a aktivní odběry. Vzhled písma se kvůli blokování externích fontů
nehodnotil.

- Ve druhé kartě se přihlásil účet A. První zobrazila jeho zkušební
  varování a hlášku. Po odhlášení z druhé karty se první vrátila na
  přihlášení, obě zprávy zmizely a odběr varování skončil.
- Po přihlášení B, návratu A i přímém přechodu z A na B se předchozí
  zprávy neobjevily. Interní identifikátory se nevykreslily.
- Závěrečné odhlášení vrátilo i první kartu na přihlášení. Žádné skutečné
  varování, účet ani hlášení při zkoušce nevznikly.

**Příprava vydání.** Použít profil `dev --archive --business-identity=active --registration-protection=compatible --nickname=active`.
Samotné `build dev` vynechává aktivní volby a jeho výstup byl vyřazen.
Ve správném sestavení ověřeném na čisté větvi se proti [webu 4006858](WEB_ENVIRONMENTS.md#app-feedback-dev)
změnil z 69 souborů jen `main.dart.js`. SHA-256 manifestu
`01093891f8c4f1fc39d014dc71910853a89ef3423920ec9b094574647a3d7b4f`.
U původní verze se shodovalo 68/68 veřejných souborů na web.app a 4/4
kontrolované soubory na firebaseapp.com. Nasazení neproběhlo. Místní
doklady jsou v `build/session-dev-5b49455/`. Po změně zdroje znovu sestavit
a ověřit příslušný commit.

<a id="role-revocation-dec28"></a>

### Ztráta role při otevřeném hlášení · 28. 12. 2026

**Potvrzená chyba v místním webu.** Izolovaný Chrome, stejné přepínače
DEV a stejný zdroj jako výše. Skutečné [pracoviště moderace](../../lib/src/staff_workspace.dart),
[fronta](../../lib/src/moderation_queue.dart) a [dialog](../../lib/src/moderation.dart),
simulované účty, databáze i Functions. Po celou dobu zůstalo stejné UID.

| Zkouška | Pozorování |
|---|---|
| Odebrání role po načtení | Po přechodu z moderátora (3) na uživatele (1) zmizela navigace a pod dialogem se zobrazil zámek. Archivní text, autor s ID, důvod, ID oznamovatele a rozepsaná poznámka zůstaly čitelné i po přepnutí karty a návratu. Až ruční zavření skrylo detail. |
| Odebrání role během načítání | Po výzvě k načtení podkladu zkouška pozdržela odpověď. Stejná role 3 ponechala dialog otevřený. Po změně na 1 už byl pod ním zámek. Teprve poté test uvolnil odpověď a archivní text se objevil. Obnovení role 3 ponechalo původní dialog. |
| Kontrola volání | Každá zkouška zachytila jen `getModerationCasePage` a `getLifecycleReportEvidence`, obě zahájená před odebráním role. Žádné rozhodnutí se neodeslalo. Výsledek nevypovídá o povolení nového čtení po odebrání role ani o skutečném dopadu v DEV. |

Ve Flutter testu na Dart VM navíc výběr zástupce přes `rows.docs.firstWhere`
selhal i pro odpovídající ID kvůli typu funkce `orElse`. Ve webovém release
fungoval správný výběr druhé položky i návrat k první při chybějícím ID.
Ve VM fungovala explicitně typovaná kopie. Stejný dialog otevřený ve VM
starší cestou zůstal viditelný i po 60 simulovaných sekundách.
Místní protokoly a snímky jsou v `build/role-revocation-check/`
a `build/session-dev-5b49455/late-result.json`.

<a id="role-fix-dec29"></a>

### Ochrana otevřeného případu při změně role · 29. 12. 2026

[Společná kontrola](../../lib/src/staff_workspace.dart) sleduje roli
po dobu otevření moderace i při přímém zásahu ze Shoutu nebo komentáře.
Při snížení úrovně, chybě nebo konci odběru již přiznané role zahodí
rozpracované moderační akce a [obnoví navigaci](../../lib/main.dart)
včetně dialogů. Uživatel zůstane přihlášený. Při shodné úrovni poznámka
zůstává. Změnu samotného regionu tento mechanismus nesleduje.
[Starší oprávnění](../../lib/src/account_roles.dart) se sleduje pouze při
chybějícím hlavním záznamu. Jakmile server potvrdí, že chybí i starší
oprávnění, doplňkový odběr skončí.

Po odchodu z moderace bez rozpracované akce se kontrola odpojí.
Při nejasném výsledku zůstává odběr aktivní kvůli bezpečnému opakování.
Platí to i pro pokračování serverového rozhodnutí bez místní poznámky.
Po dokončení běžící akce bez dalších požadavků se odběr uvolní.
Pokud právo mezitím zanikne, odstraní se poznámka i možnost pokračovat
ze staré relace. [Detail uživatele](../../lib/src/staff_users.dart) před
dalším čtením a obnovením stránky kontroluje také platnost relace.

[Výběr hlášení](../../lib/src/moderation_queue.dart) používá shodu ID,
při chybějící shodě první záznam a při prázdném seznamu obnovu fronty.
Kontrola před odesláním zastaví čekající akci. Již předaný požadavek
nelze odvolat. Opožděná odpověď nesmí obnovit text ani dokončit novější
pokus stejného účtu. Serverové kontroly, audit a uložená rozhodnutí
zůstávají beze změny.

| Místní ověření | Výsledek |
|---|---|
| [Otevřený případ ve Flutteru](../../test/staff_role_revocation_test.dart) | Prošlo 12/12 ve výchozí konfiguraci a 16/16 se `SERVER_MODERATION_QUEUE=true` a `SHOUTOUT_CONTENT_LIFECYCLE=true`. Včetně 4 → 3, záznamu označeného jako smazaný, starší role, změny zdroje, pozdní odpovědi a dokončení či odvolání oprávnění po zavření stránky. |
| Izolovaný Chrome, kompilovaný web s přepínači DEV, simulované služby | 7/7. Načtený podklad a návrat karty, pozdní odpověď před a po vrácení role, 3 → 1 → 3 mezi snímky, mobilní vstup `ModerationPage`, chyba a ukončení odběru. Původní navigace zmizela. Při novém vstupu bez role byl přístup uzamčen, po jejím vrácení se otevřela čistá fronta. Ověřena shoda druhé položky i náhradní výběr první. Stejné UID, žádné zápisy. |
| Odeslání a opakování | Prošlo 71 kontrol v šesti sadách včetně devíti nových zkoušek zneplatnění požadavku, 113 kontrol souvisejících obrazovek, fronty, relací a odběrů a 73 kontrol po doplnění dohledu při zavřené stránce. Sady se překrývají. Formát a analýza 19 změněných souborů bez nálezu. |

Místní výsledky jsou v `build/role-final-default.log`, `build/final-role-server.log`
a `build/role-fix-dec29/summary.json`. Chrome ověřil návrat ke kořeni
`AuthGate` bez možnosti vrátit se k detailu. Běžný feed se v této zkoušce
nenačítal. Mobilní vstup běžel v Chromu na počítači. Živé odebrání role
ani skutečný postih nebyly součástí tohoto ověření. Oprava nemá přepínač.
Předchozí web může znovu ponechat viditelná data.

V [přímé moderaci](../../lib/src/moderation.dart) ze Shoutu i komentáře
prošlo 6/6 výchozích a 8/8 serverových scénářů. Vyhledání a detail
uživatele prošly 8/8 v každém režimu. Při ztrátě role opožděná data
neotevřela dialog ani nespustila další čtení. Doplňkové sondy ve Flutteru používají
simulované služby a jsou místně v `build/role-fix-dec29/direct/`
a `build/role-fix-dec29/users/`. Samotné zrušení postihu neprováděly.

**Doložený rozsah.** [Vydání opravy v DEV](WEB_ENVIRONMENTS.md#staff-access-dev)
zahrnuje změnu účtu i role. Oddělený dialog nad stránkou sledující roli
byl už ve [zdroji 9df1b1b](https://github.com/MikeyBeatz/ShoutOut/blob/9df1b1bddfb4a6766a41c61732e8366a7eceadd6/lib/src/moderation_queue.dart#L68)
pro [vydání F-04](../plans/MODERATION_QUEUE_COMPLETENESS.md#dev-rollout-results).
U [předchozího webu DEV](WEB_ENVIRONMENTS.md#app-feedback-dev)
byly soubory [pracoviště](https://github.com/MikeyBeatz/ShoutOut/blob/40068589743f4f071e287ef3dbb5927abde64980/lib/src/staff_workspace.dart#L12)
a [dialogu](https://github.com/MikeyBeatz/ShoutOut/blob/40068589743f4f071e287ef3dbb5927abde64980/lib/src/moderation.dart#L1036)
shodné s místně testovaným `5b49455`. To dokládá přítomnost kódu
ve dvou vydáních. Skutečné zobrazení po odebrání role
u konkrétního uživatele z těchto dokladů nelze určit.

## Jeden závěrečný ruční blok

<a id="notification-privacy-check"></a>

### Společný průchod po úpravě oznámení

Po [technické kontrole vydání](WEB_ENVIRONMENTS.md#notifications-dev)
proběhl [průchod čtyř účtů v DEV](#notification-dec28). Pro MVP-20 a MVP-21 používat jeden
prohlížeč, stejnou verzi webu a existující testovací účty. Před každým
krokem zkontrolovat přezdívku v Profilu. Zaznamenat účet, verzi a výsledek
jednotlivých kontrol. Při chybě zastavit dotčenou část. Neopisovat soukromé
texty, adresy ani přihlašovací údaje.

| Pořadí | Co zkontrolovat při jednom přihlášení | Co potvrzuje úspěch |
|---|---|---|
| 1. TestBusiness | Otevřít zvonek a seznam. Je-li dostupné dříve přečtené oznámení, vyzkoušet jeho odkaz. | Seznam nezobrazuje název ani úryvek Shoutu. U dostupného cíle se otevře správný detail, případně konkrétní komentář. U chybějícího, smazaného nebo expirovaného Shoutu se zobrazí hláška o nedostupnosti. |
| 2. TestModerator | Ověřit svou frontu a oblast. Pouze u určeného testovacího případu s dostupnými volbami provést [kontrolu přepnutí důvodu](#moderation-privacy-dec27). Zavřít bez uložení. | Interní poznámka se nepřenese do důvodu varování. Při návratu k původní volbě je rozepsaná poznámka zachovaná. |
| 3. TestAdmin | Zkontrolovat vstup do moderace a oddělení účtů. Pouze u existujícího testovacího rozhodnutí ověřit interní záznam. | Oprávněný pracovník vidí správný případ. Nezakládat rozhodnutí ani neměnit stav případu. |
| 4. Bright_Otter_182 | Zkontrolovat zmizení přístupu k moderaci a oznámení předchozího účtu. Zkusit dosud neověřenou variantu odkazu. Pokud je příjemcem určeného varování, porovnat zobrazený důvod s případem z kroku 3. | Uživatel vidí vlastní seznam. Varování obsahuje jen důvod určený uživateli, bez identifikátoru oznamovatele, poznámky a textu hlášení. |

Použít jen dostupná testovací data a již přečtené položky. Klepnutí na
nepřečtenou položku ji označí za přečtenou. Chybějící typ cíle, případ nebo
roli označit jako neověřené. Bez samostatného schválení nevytvářet obsah,
hlášení, účty ani postihy. Při změně účtu vždy ověřit, že předchozí obsah
zmizel. Síťovou část, motivy a polohu na telefonu neopakovat.

**Co vyžaduje samostatný důkaz.** Viditelná hláška sama nedokládá
[odmítnutí přístupu na serveru](../plans/MVP_21_LEGAL_REVIEW.md#owner-history-and-reasons).
[Kontrola z relace příjemce](#warning-recipient-dev-dec29) toto odmítnutí potvrdila.
[Čtení přes termín v otevřené relaci](../plans/MVP_21_LEGAL_REVIEW.md#dev-expiry-open-result)
a [úklid starších kopií](../plans/MVP_21_LEGAL_REVIEW.md#notification-cleanup-dev)
byly v DEV ověřeny samostatně.
Další podmínky [G-AUTH a S-ROLE](#regression-evidence)
zůstávají v matici výše. [Desktopová část BL-044](#desktop-location-dec30)
byla dokončena při navazujícím průchodu.

<a id="moderation-followup-dec29"></a>

### Moderace po opravě regionu · výsledky v DEV

**Ověřeno dříve v DEV.** Pro [BL-153](../BACKLOG.md#bl-153) 24. listopadu
TestAdmin [zrušil sedmidenní zákaz](../MVP_SERVER_PLAN.md#moderation-business-observed-admin-proposal).
Původní konec zůstal uložený a zrušení má vlastní audit se stejnou lhůtou.
Vlastník [potvrdil historii a přístup testovacího účtu](../MVP_SERVER_PLAN.md#moderation-business-final-client-results).
[Regrese serveru](../../functions/moderation_sanctions.integration.test.js)
navíc porovnává čas poslední změny původního záznamu při zrušení omezení
tvorby a chrání novější omezení při opakování. Další postih pro BL-153 není potřeba.

U [BL-149](../BACKLOG.md#bl-149) [odstranění komentáře](../MVP_SERVER_PLAN.md#moderation-public-dev-complete)
23. listopadu ověřilo zásah moderátora, zachovaný druhý komentář a pokles počtu
ze dvou na jeden. Tehdy chybělo potvrzení následného zobrazení ve vlákně.
U [předání a schválení](../MVP_SERVER_PLAN.md#moderation-basic-dev-complete)
převzal případ administrátor.

<a id="moderation-region-dec30"></a>

#### Společný průchod v DEV 30. 12. 2026

[Publikace na počítači](#desktop-location-dec30)
ověřila čerstvé rozpoznání [regionu](../plans/GEOGRAPHY_MVP_READINESS.md#report-region-dec29).
Po doplnění kraje TestBusiness přidal jeden veřejný komentář a nahlásil
Shout. Autor Shoutu nahlásil komentář. Serverová kontrola ověřila jeden
komentář včetně dokladu o zápisu, dvě otevřená hlášení ve dvou samostatných
případech a vazbu na správné archivní verze.

1. Oba případy měly v přehledu pro úrovně 3 a 4 kódy `CZ` a `CZ-42`.
   TestModerator potvrdil oba filtry, kraj v detailu a návrat na Celý svět.
2. V 00:33:50 SEČ dokončil TestModerator skrytí komentáře bez postihu.
   Server potvrdil `contentRemoved`, prázdnou veřejnou kolekci komentářů
   a pokles počtu z 1 na 0. Původní Shout zůstal aktivní.
3. V 00:34:25 SEČ TestModerator předal Shout seniorovi. Po obnově už
   ve své frontě žádný z případů neviděl. Server potvrdil jediný případ
   ve stavu `escalated` s rolí `seniorModerator`. U obou kódů zůstalo
   zařazení pro úroveň 4 a zmizelo zařazení pro úroveň 3. Obě operace
   mají konečné potvrzení, archiv obou podkladů zůstal dostupný.
4. Bright_Otter_182 po obnově feedu otevřel aktivní Shout. Potvrdil
   nulový počet komentářů a nepřítomnost skrytého komentáře ve vlákně
   ([BL-149](../BACKLOG.md#bl-149)).
5. TestSenior našel ve své frontě správný Shout s označením „Předáno
   seniorovi“ ([BL-150](../BACKLOG.md#bl-150)). Zvolil „Bez postihu – obsah
   je v pořádku“. Případ po uložení zmizel. V 00:38:08 SEČ server potvrdil
   `contentApproved` pod rolí úrovně 4. Přes `decisionOperationId` hlášení
   odkazuje na [doklad operace](../../functions/moderation_case_decision.js)
   se stejným `caseDecisionId` jako záznam schválení. Fronta byla prázdná,
   oba archivní podklady zůstaly zachované. K tomuto Shoutu nevznikl postih.
6. TestBusiness se pokusil znovu nahlásit schválený Shout
   ([BL-152](../BACKLOG.md#bl-152)). Odpověď `createContentReport` v Chromu
   měla HTTP 400, `FAILED_PRECONDITION` a `The content was already approved.`
   [Server kontroluje schválení před duplicitou](../../functions/create_content_report.js).
   Následné čtení v DEV potvrdilo prázdnou frontu, právě dvě původní hlášení
   a dva doklady o jejich vytvoření. Časy poslední změny obou hlášení
   i záznamu schválení se proti stavu před pokusem nezměnily. Shout zůstal
   aktivní s nulovým počtem komentářů.
7. Bright_Otter_182 smazal vlastní testovací Shout. V Aktivních zmizel
   a v Expirovaných zůstal jen ke čtení. Server potvrdil jeden úspěšný
   `deleteShout` od autora, stav `deleted` a konec veřejné dostupnosti
   30. 12. 2026 v 00:44:04 SEČ. Podle [lhůt vlákna](../../functions/content_lifecycle.js)
   končí historie 6. 1. 2027 a archiv 7. 3. 2027, vždy v 00:44:04 SEČ.
   Při závěrečné kontrole zůstaly oba archivní podklady a rozhodnutí
   zachované, fronta prázdná. Budoucí fyzický výmaz se tím neověřoval.

<a id="sanctions-rehearsal-dec30"></a>

### Omezení tvorby a dlouhé zákazy · místní ověření 30. 12. 2026

Pro [BL-148](../BACKLOG.md#bl-148) a [BL-151](../BACKLOG.md#bl-151)
prošlo 19/19 cílených testů Flutteru v souborech
[account_ban_test.dart](../../test/account_ban_test.dart) a
[moderation_sanction_test.dart](../../test/moderation_sanction_test.dart).

Ve dvou samostatných jednorázových průchodech emulátorem Firestore
`shoutout-rules-test` proběhly na jediném syntetickém účtu v každém běhu
tyto operace nad jedním Shoutem s připravenou oblastí `CZ-42`.

| Rozhodnutí | Výsledek při aktivním postihu |
|---|---|
| Moderátor, `restrict1d` | Platnost 24 hodin. Kontrola přístupu účtu prošla. Vytvoření Shoutu, veřejného komentáře i soukromé odpovědi selhalo na omezení tvorby. |
| Senior, `ban90d` | Přesně 90 dní. Přístup účtu, všechny tři zápisy a příprava smazání účtu byly odmítnuté. Moderátor úrovně 3 nesměl zákaz uložit ani zrušit. |
| Senior, `banPermanent` | Konec platnosti byl `null`. Stejné blokace jako u 90denního zákazu. Senior směl zákaz zrušit. |

[Serverové operace](../../functions/moderation_sanctions.js) běžely přes
`observation`. Před dalším rozhodnutím vždy proběhlo zrušení. Opakování
po ztrátě výsledku zachovalo tři původní záznamy a tři samostatné doklady
o zrušení. Opakované zrušení staršího zákazu nesmazalo novější vazbu.
Časy změny původních rozhodnutí i lhůty auditu souhlasily. Po odmítnutých
zápisech nepřibyl obsah, nezměnilo se počítadlo komentářů ani stav
limitů Shoutů a komentářů.

V prvním běhu po posledním zrušení prošlo i nové
[publikování](../../functions/create_shout.js), [komentář](../../functions/create_comment.js)
a [soukromá odpověď](../../functions/create_private_reply.js). Druhý běh
použil [archivní vazbu](../../functions/content_lifecycle_evidence.js).
Všechny tři postihy odkazovaly na stejný archivovaný obsah bez kopie
textu ve snímku. Ověření volalo serverové operace s místními identitami.
Nezahrnovalo skutečnou registraci, nasazené služby, Firestore Rules ani
živé přepnutí obrazovky. SDK při místní detekci prostředí ohlásilo nedostupná
metadata. Oba běhy s pevně nastaveným místním připojením skončily úspěšně.

<a id="sanctions-dev-proposal"></a>

### Schválený průchod v DEV · 30. 12. 2026

Uživatel schválil [rozsah ruční kontroly](TESTING.md#povinné-ruční-scénáře).
Pouze `shoutout-dev-46c81`, jeden nový běžný účet s jedinečným aliasem
ověřovací schránky, jeden ověřovací e-mail a jeden běžný Shout na 48 hodin.
Nepoužívat stávající účty jako cíle postihů. Bez hlášení, změn rolí,
resetu limitů, mimořádného mazání, nasazení nebo změn retenčních lhůt.

V 01:12 SEČ souhlasil [web a konfigurace DEV](WEB_ENVIRONMENTS.md#nearby-dev).
Všech 11 potřebných funkcí bylo aktivních s provozem na poslední revizi.
TestModerator i TestSenior měli odpovídající role a rozsah `CZ` i `CZ-42`.
V Auth nebyl účet se zvoleným aliasem a přezdívka i název Shoutu byly volné.
Příprava proběhla bez zápisů do DEV.

1. **Příprava.** Ověřit cílový web, potřebné služby a oprávnění TestModerator
   a TestSenior. Pro testovací účet použít samostatné anonymní okno, pro
   moderaci jiný profil prohlížeče. Po ověření e-mailu a dokončení profilu
   svázat přezdívku a UID s novou registrací. Ověřit prázdnou historii,
   žádný aktivní postih ani žádost o smazání. U publikovaného Shoutu
   zkontrolovat autora, archiv a region dostupný oběma moderátorům.
2. **Omezení.** TestModerator otevře přímo tento Shout přes sekci Shouty
   a zvolí Moderovat → Omezení tvorby na 1 den. Před uložením zkontroluje
   přesné UID a uvede důvod pro příjemce. Po více než dvou minutách od
   publikace ověřit čtení, důvod a datum konce. Jednou zkusit publikaci
   dalšího Shoutu a jednou veřejný komentář u původního Shoutu.
   Obě odpovědi mají uvést `PERMISSION_DENIED` a
   `Content creation is temporarily restricted.` podle
   [kontroly účtu](../../functions/callable_security.js). Zkontrolovat obsah,
   čítač, limity a absenci dokladů úspěšných zápisů. Může vzniknout
   [diagnostický záznam](../../lib/limited_writes.dart). Zahodit rozepsané
   návrhy a vrátit se na hlavní obrazovku.
3. **Zrušení po každém zásahu.** Moderátor, který postih uložil, vyhledá
   přesnou přezdívku v Uživatelích a ověří UID. Souhrn ukazuje stav.
   Číslo rozhodnutí je až v [rozbalené kartě historie](../../lib/staff_user_enforcement.dart).
   Porovnat je s aktivní vazbou na serveru, u banu také s obrazovkou příjemce.
   Po ověření důvodu zvolit [Zrušit postih](../../lib/src/staff_users.dart)
   a uvést důvod zrušení. Zkontrolovat původní rozhodnutí, samostatný doklad zrušení,
   odstranění aktivní vazby a návrat přístupu ve stejné relaci.
4. **Dva zákazy.** TestSenior na témže Shoutu nejprve uloží Ban na 90 dnů.
   Na cílovém účtu ověřit nahrazení obsahu [obrazovkou blokace](../../lib/auth_gate.dart),
   důvod, konec, číslo rozhodnutí a možnost odhlášení. Dokončit bod 3.
   Teprve poté samostatně zopakovat s volbou Trvalý ban a údajem o trvalosti
   místo konce. Opět dokončit bod 3.
5. **Úklid.** Po potvrzení všech tří zrušení, obnovy přístupu a nepřítomnosti
   aktivních vazeb autor odstraní svůj Shout a běžnou cestou smaže dočasný účet.
   Ověřit zánik účtu v Auth a návaznost na [účtový úklid](../../functions/account_purge_policy.js).
   Zrušení postihu nemění původní rozhodnutí. Záznamy postihů a zrušení
   jsou součástí následného výmazu podle dosavadních lhůt.

Při nesouladu cíle nic neukládat. Při nejasném výsledku nejprve ověřit
skutečný stav. Nepřidávat další postih, nepokračovat smazáním účtu
a případnou aktivní vazbu nejprve vyřešit oprávněným zrušením.
Pokud by některý odmítaný zápis prošel, ukončit scénář a přesně dohledat
testovací obsah před jeho úklidem.

<a id="sanctions-dev-dec30"></a>

### Ověření cílového účtu a postihů v DEV · 30. 12. 2026

Uživatel potvrdil registraci a publikaci. V 01:19 SEČ souhlasily ověřený
e-mail, rezervace přezdívky, běžný osobní profil a záznam přijetí podmínek
webu DEV ve verzi `2026-11-27`. Ke stejnému účtu patřil jediný Shout
v kategorii Dotaz s platností 48 hodin. Text byl kratší než v zadání.
Autor, nadpis, skutečný text, archiv, potvrzení publikace i rozsah obou
moderátorů souhlasily. Před prvním zásahem účet neměl žádný postih,
zrušení ani žádost o smazání. Shout neměl komentář ani hlášení.

**Omezení tvorby.** TestModerator uložil v 01:23:40 SEČ `restrict1d`
s koncem 31. 12. ve stejný čas. Přímý zásah odkazoval na ověřený archiv
Shoutu. V době platnosti zaznamenal DEV pro `createShout` v 01:25:05
a `createComment` v 01:25:40 po jednom POST s HTTP 403. Kontrola logů
byla omezena na čas, službu a stav odpovědi. Uživatel v prohlížeči
potvrdil obě odmítnutí a v odpovědích `Content creation is temporarily restricted.`
První pokus byl přes šest minut po publikaci, tedy mimo dvouminutový
odstup. V 01:27 u dočasného účtu zůstalo jediné
potvrzení publikace, původní čas zápisu limitu a žádný zápis limitu
komentářů. Počet komentářů byl nulový a vlákno prázdné.

V 01:41:06 stejný moderátor omezení zrušil. Kontrola v 01:42 ověřila
nezměněný původní záznam, samostatné zrušení se stejnou lhůtou a obě
potvrzení serverových operací. Zmizela aktivní vazba, zákaz účtu nevznikl.
Uživatel potvrdil zmizení panelu i návrat k feedu ve stejné relaci.

**Odchylka při druhém zásahu.** V 01:46:34 uložil TestSenior na témže
Shoutu `restrict90d`. Výsledek operace, rozhodnutí i aktivní vazba
potvrdily 90denní omezení tvorby. Účet neměl aktivní ban. Případ proto
nedokládá `ban90d`. V místním testu s českým [dialogem](../../lib/moderation_sanction_dialog.dart)
a [popisky z nasazené verze](../../lib/src/moderation.dart) všechny tři volby
`restrict90d`, `ban90d` a `banPermanent` předaly odpovídající hodnotu.
Zkouška skončila u předání volby z dialogu a nezapsala nic do DEV.
Uživatel následně potvrdil výběr omezení tvorby, červený pruh a dostupný
feed. TestSenior zrušil omezení v 01:55:04. Panel v původní relaci zmizel.
V 01:57 nebylo aktivní žádné omezení ani zákaz. U obou omezení souhlasily
původní neměnné záznamy, samostatná zrušení, čtyři doklady operací a vazby
na jediný archivovaný Shout. Tím je [BL-148](../BACKLOG.md#bl-148) splněno.

**Zákazy účtu.** TestSenior použil stejný Shout a stejné UID. Obě
rozhodnutí nahradila feed [obrazovkou blokace](../../lib/auth_gate.dart).
Uživatel po každém zrušení potvrdil návrat feedu v původní relaci.

| Rozhodnutí | Uloženo 30. 12. (SEČ) | Platnost při uložení | Zrušeno (SEČ) |
|---|---|---|---|
| `ban90d` | 01:57:55 | 90 × 24 hodin do 30. 3. 2027, 00:57:55 UTC | 01:59:25 |
| `banPermanent` | 02:00:52 | `permanent: true`, `expiresAt: null`, příjemce viděl „Trvalý ban“ | 02:02:05 |

Po zrušení posledního zákazu chyběly obě aktivní vazby. Kontrola ověřila
čtyři nezměněná rozhodnutí, čtyři samostatné doklady zrušení stejnými
moderátory a osm potvrzení operací. Počty předchozích postihů byly
postupně 0, 1, 2 a 3. Při každém zásahu souhlasily oprávnění, důvod,
lhůty i odkaz na archiv. [BL-151](../BACKLOG.md#bl-151) je splněno.

**Úklid.** Autor smazal vlastní Shout, ověřil ho v Expirovaných jen
ke čtení a smazal svůj dočasný účet. Aplikace se vrátila na přihlášení.
Všechny časy níže jsou v SEČ 30. 12. 2026, pokud není uvedeno jinak.

- Ve 02:02:57 skončila veřejná dostupnost. Server potvrdil jeden úspěšný
  `deleteShout`, stav `deleted`, nulový počet komentářů a žádné hlášení.
  [Hlavička vlákna](../../functions/content_lifecycle.js) zachovala hranice
  historie 6. 1. a archivu 7. 3. 2027. Pro data autora platí i samostatná
  lhůta výmazu účtu.
- Ve 02:03:33 vznikla žádost o smazání, ve 02:03:37 bylo potvrzeno odstranění
  z Auth. Ve 02:12:10 úloha dokončila `content-archived`. Kontrola ve 02:14
  ověřila nepřítomnost v Auth, označení veřejného profilu `deleted`,
  vazbu původního archivu a všechna rozhodnutí i zrušení. Žádné omezení
  ani zákaz nezůstaly aktivní. [Výmaz po 60 dnech](../../functions/account_purge_guard.js)
  je naplánován na 28. 2. 2027 ve 02:03:33. Fyzický výmaz se zatím neověřoval.

**Zjištění v klientu na `f75ae2b`.** Uživatel popsal špatně čitelné
záhlaví s tenkým tmavým písmem na červené a obecnou chybu při odeslání
komentáře. [Panel omezení](../../lib/auth_gate.dart) nastavuje
`errorContainer` bez odpovídající barvy textu a ikony.
[Historie postihů](../../lib/staff_user_enforcement.dart) už používá
jemně podbarvený povrch a kontrastní text. [Zpracování chyb zápisů](../../lib/src/firestore_security.dart)
rozlišuje publikační limity a vypršení pokusu. Konkrétní důvod
`permission-denied` pro omezení tvorby tato verze nerozpoznala.
V DEV se zkoušel Shout a veřejný komentář. Soukromá odpověď byla
součástí [místní zkoušky](#sanctions-rehearsal-dec30).

<a id="restriction-feedback-dec30"></a>

### Čitelnost omezení a důvod odmítnutí · místní ověření 30. 12.

V [testu na skutečných motivech aplikace](../../test/dialog_feedback_test.dart)
původní záhlaví neprošlo limitem kontrastu 4,5 : 1 v obou motivech.
Text měl přibližně 2,26 : 1 ve světlém a 1,38 : 1 v tmavém motivu.
Upravené [záhlaví](../../lib/auth_gate.dart) a [aktivní záznam v historii](../../lib/staff_user_enforcement.dart)
sdílejí [jemný odstín povrchu](../../lib/app_theme.dart). U textu se ověřuje
kontrast alespoň 4,5 : 1 a váha nejméně 600, u ikony alespoň 3 : 1.
Při šířce 320, výšce 568, dvojnásobném písmu a důvodu o 500 znacích
bylo možné dočíst poslední řádek a používat feed. Ověřeno pro oba motivy
a všech deset jazyků.

Překlad se použije pouze u chyby callable `permission-denied` s přesnou
[odpovědí serveru](../../functions/callable_security.js)
`Content creation is temporarily restricted.` nebo s příponou ` [403]`.
[Testy](../../test/operation_text_test.dart) kontrolují obě podoby, deset
jazyků, jiná odmítnutí, nepřesné texty i jiný typ chyby. Zůstává
[dialog publikace](../../lib/src/create_shout.dart) a [spodní hláška](../../lib/src/shout_detail.dart)
pro komentář a soukromou odpověď. Společný správce hlášek, oprávnění,
server, doby postihů i nastavení opakování zůstaly beze změny.

Prošlo 52 testů v sedmi cílených sadách. Po rozšíření testu na oba motivy
znovu prošly tři testy záhlaví a analýza deseti dotčených souborů.
Zkoušky v přihlášeném prohlížeči na `f75ae2b` dokládají původní chování.
[Vydání `dfcd955` v DEV](WEB_ENVIRONMENTS.md#restriction-feedback-dev)
bylo ověřeno porovnáním souborů a načtením webu v obou motivech.
Nová hláška a vzhled panelu byly ověřeny v cílených testech.
Kvůli úpravě vzhledu nevznikl další účet ani postih.

<a id="moderation-remaining-dec30"></a>

### Co po průchodu postihů zbývá v MVP-17

[Scénáře pro role](TESTING.md#moderace-a-administrace) zahrnují i přímý
vstup na `/#/admin`, technické logy a místní polohu pro náhled Shoutů.
[Kontrola mobilní nabídky](#manual-dec22), [přepnutí účtů](#web-regression-complete-dec29)
a [filtry fronty](#moderation-region-dec30) tyto tři případy plně nepokrývají.

- **Technické logy.** [Změna 5d8f8de](https://github.com/MikeyBeatz/ShoutOut/commit/5d8f8de2c438854aeaf27ec5d3475e64355fa9e8)
  nahradila stránku „Systém“ stránkou „Business ověření“. Ve zdroji
  `aa5a731` chyběl vstup k logům a [audit nebyl podmínkou čtení](#technical-log-review-dec30).
  [Oprava](#moderation-repair-dec30) je [vydaná v DEV](WEB_ENVIRONMENTS.md#technical-logs-dev).
  „Hlášení chyb“ dál pracují s podněty uživatelů.
- **Společná kontrola v DEV.** Doložit přímou trasu pro role 1–6
  a [náhled polohy](../../lib/src/staff_shouts.dart) pro role 3–6 včetně
  oddělení od působnosti a polohy při publikování. S oprávněným účtem
  spojit [pokyny k posouzení Business](../plans/BUSINESS_REVIEW_GUIDANCE.md)
  v rozhodovacím dialogu a jeho zavření bez změny firmy.
  [Pilot identity](../plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#client-pilot-complete),
  varování a postihy kvůli tomu neopakovat.

<a id="moderation-matrix-dec30"></a>

### Co už dokládají společné průchody moderace

Pět bodů [ruční regrese](TESTING.md#moderace-a-administrace) má po dvou
výsledcích. Každý váží 125 bodů z původních 1 250. Pro splnění musí být
doložena celá návaznost v DEV. Role 1 až 6 v tabulce odpovídají uživateli,
firmě, moderátorovi, seniorovi, administrátorovi a vlastníkovi.

| Oblast | Co musí projít společně | Stav k 31. 12. 2026 |
|---|---|---|
| Vstup | Přímý odkaz `/#/admin` u rolí 1 a 2 neotevře žádnou pracovní sekci. | **Splněno** [odmítnutím obou účtů v DEV](#moderation-entry-dec30). |
| Vstup | Stejný odkaz u rolí 3–6 ukáže přesně jejich sekce. Při ztrátě role zmizí i otevřený detail. | **Splněno** [vstupem rolí 3–4](#moderation-entry-dec30), [kontrolou šesti sekcí](#moderation-staff-dec30), [vstupem rolí 5–6](#moderation-privileged-dec31) a [změnou účtu ve dvou kartách](#moderation-switch-dec31). [Odebrání role stejné osobě a pozdní odpovědi](#role-fix-dec29) ověřeny místně. |
| Fronta | Oba typy podkladu v globální frontě, jejich zařazení pro obě role, filtry země a kraje, návrat na celý svět a shoda s archivem. | **Splněno** [s krajem](#moderation-region-dec30) i [bez kódu kraje](#regional-warning-dev-dec29). |
| Fronta | Samostatná kontrola přístupu k podkladu a rozhodnutí mimo působnost, včetně zákazu postihu stejné nebo vyšší role. | **Splněno.** V [DEV](#moderation-boundary-dev) prošla obě územní odmítnutí, ochrana vyšší role, uzavření obou případů vlastníkem i kontrola historie a auditů po úklidu. Stejnou úroveň a změnu role během rozhodování ověřil [emulátor](#moderation-lock-dec31). |
| Rozhodnutí | Od podkladu přes varování k údajům viditelným příjemci. U druhého případu od předání seniorovi ke schválení. Po dalším pokusu o hlášení a úklidu zůstanou vazby i audit zachované. | **Splněno** [přístupem příjemce](#warning-recipient-dev-dec29), [úklidem](#web-regression-complete-dec29) a [rozhodnutími nad Shoutem a komentářem](#moderation-region-dec30). |
| Rozhodnutí | Oddělit omezení od zákazu účtu, ověřit návrat stejné relace a po smazání účtu znovu porovnat historii, zrušení a původní archiv. | **Splněno** [čtyřmi rozhodnutími, čtyřmi zrušeními a osmi potvrzeními](#sanctions-dev-dec30). Fyzický výmaz má vlastní lhůtu. |
| Technické logy | Role 3–4 nemohou otevřít ani číst systémové záznamy. Hlášení chyb uživateli zůstávají dostupná podle role. | **Splněno** [kontrolou nabídky a auditů v DEV](#moderation-staff-dec30) a [ověřením serveru a Rules v emulátoru](#moderation-repair-dec30). |
| Technické logy | Role 5 a 6 otevřou dohled, přístup má odpovídající audit a bez auditu se data nezobrazí. | **Splněno** [otevřením a obnovami v DEV](#moderation-session-dec30), [porovnáním auditů obou rolí](#moderation-privileged-dec31) a [místním ověřením odmítnutí při selhání auditu](#moderation-repair-dec30). |
| Náhled polohy | Role 3–6 mohou vybrat a zrušit místo bez změny oprávnění. Změna rozsahu nezachová starý výběr. | **Splněno** v DEV pro [moderátora a seniora](#moderation-staff-dec30), [administrátora](#moderation-session-dec30) i [vlastníka včetně porovnání všech čtyř rolí](#moderation-privileged-dec31). |
| Náhled polohy | Změna náhledu u rolí 3–6 neovlivní bod použitý při publikování. | **Splněno** [čtyřmi publikacemi v DEV](#moderation-lock-pilot). Po výběru Siřejovic souhlasil uložený bod s polohou z prohlížeče po zaokrouhlení. [Test editoru](../../test/staff_shout_preview_test.dart) ověřil oddělení náhledu. |

[BL-147 až BL-153](../BACKLOG.md#bl-147) zůstávají beze změny. Ze samotných
kliknutí nebo odpovědí serveru se další splněný výsledek neodvozuje.
Testy postihů používají nasazený zdroj `f75ae2b`, nikoli novější vzhled
[panelu omezení](#restriction-feedback-dec30).

<a id="technical-log-review-dec30"></a>

### Technické logy a audit přístupu

Místní kontrola `aa5a731` použila Firestore Emulator 1.22.0 a syntetická
data. Složená pravidla po normalizaci LF měla stejný otisk
`9165b405…78802bc` jako [zaznamenaná verze DEV](WEB_ENVIRONMENTS.md#notifications-dev).
Žádné živé logy se nečetly.

- Anonymní a neověřený klient, role 1–4 a administrátor s blokací, smazáním
  nebo žádostí o smazání nezískali aktuální záznam, stránku ani možnost
  zapsat přístup. Po snížení role selhala další stránka i nový zápis auditu.
- Administrator a owner získali aktuální chybu i bez předchozího auditu.
  Vytvořený audit klient nemohl změnit ani smazat. U obou rolí selhalo
  čtení 61 dní staré chyby. Stejně starý audit s uplynulým `expiresAt` šlo
  stále přečíst. Takový audit vrátil také dotaz na seznam.
  Tehdejší pravidla při čtení auditů nekontrolovala stáří.
  [Aktivace fyzického mazání](../BACKLOG.md#bl-048) je samostatné rozhodnutí.
- Pro zopakování stránkování použít 53 chyb se shodnými časy ve skupinách
  po čtyřech, seřadit sestupně podle `createdAt` a pokračovat za posledním
  dokumentem. Při bezpečné dolní hranici 59 dní vyšly stránky 25, 25 a 3
  bez duplicity. Prošly i tři [testy přístupu k technickým chybám](../../tools/rules/firestore.rules.test.mjs).

**Přechod přes 60 dní.** K jedné nové chybě přidat druhou, která dosáhne
hranice `createdAt + 60 dní` za 2,6 sekundy. Před hranicí se načetly obě.
Za přibližně šest sekund vracel stejný klient při opakovaném čtení
`getDocFromServer` a nezměněném dotazu i starší chybu. Čtení této chyby
transakcí ve stejném klientu už skončilo `permission-denied`. Nový klient
se stejnou rolí nedostal ani dokument, ani výsledek starého dotazu.
Dotaz s nově spočítanou mezí ve všech případech vrátil jen aktuální chybu.
Jde o místní pozorování po předchozím načtení. Přesná příčina rozdílu
ani stejné chování v cloudu tím nejsou doložené.

**Návrh před úpravou aplikace.** Pouhé vrácení staré obrazovky by spustilo
čtení i zápis auditu nezávisle
už při vytvoření widgetu. Přístup má začít výslovným otevřením. Doporučený
postup vychází z [auditovaného čtení archivu](../../functions/archive_identity_reader.js).

1. Server při otevření i pokračování ověří přihlášení, App Check, aktuální
   roli a stav účtu. Odvodí časové okno ze serverového času. Úspěšný audit
   podmíní vydání stránky. Opakování téhož otevření po ztracené odpovědi
   nesmí přidat druhý záznam.
2. Uzavřít přímé čtení chyb a přímé vytváření dokladů přístupu klientem.
   U dochovaných auditů vymezit stejnou hranici 60 dní. Ověřit stránkování
   při shodě času, přechod přes lhůtu, zamítnutý audit i odebranou roli.
   Už načtené řádky po uplynutí lhůty skrýt i v otevřené stránce.
   Nezobrazovat syrové výjimky bez posouzení obsahu.
   [Zápis chyby](../../lib/limited_writes.dart) zkracuje text na 500 znaků,
   což samo o sobě nezajišťuje odstranění osobních údajů.
3. V klientu při odchodu, změně účtu nebo ztrátě role zahodit stránky
   a ignorovat opožděné odpovědi. Ověřit, že otevření jiné sekce audit
   ani čtení nespustí. [Výsledek](#moderation-repair-dec30) zahrnuje
   [nová Rules v DEV](WEB_ENVIRONMENTS.md#technical-logs-dev) bez změny TTL.

<a id="staff-preview-review-dec30"></a>

### Náhled území a změny role

Na `aa5a731` proběhlo 13 místních diagnostických scénářů s náhradami služeb
a vypnutými serverovými přepínači. Ověřovaly skutečné [pracovní prostředí](../../lib/src/staff_workspace.dart)
a [našeptávač adres](../../lib/address_autocomplete.dart). Zahrnují reprodukci
chyb. Neprokazují vstup přes URL, aktivní archiv ani chování nasazeného webu.

- Role 1–2 se nedostaly do prostředí, 3–4 měly šest sekcí, 5–6 navíc
  Business ověření. Po snížení z 3 na 1 prostředí zmizelo.
- [Náhled](../../lib/src/staff_shouts.dart) výslovným zrušením nebo volbou
  jiného regionu po výběru adresy bod odstranil. Samotné smazání textu
  starý bod ponechalo. První editace po výběru a první vložení po zrušení
  nespustily hledání.
- Při změně regionu před výběrem adresy v poli nezůstal text, ale všech
  pět návrhů zůstalo viditelných. Po změně přiděleného rozsahu z CZ na DE
  při stejné roli přetrval starý bod a chyba až do výběru DE.
  S plochou 390 × 844, spodním odsazením klávesnice 300 a pěti návrhy
  přetekl obsah o 42 logických pixelů.
- [Serverový test](../../functions/content_lifecycle_sources.integration.test.js)
  kontroluje působnost i pro prázdnou stránku. [Test Rules a rozhodnutí](../../tools/rules/moderation_authority.integration.test.mjs)
  ověřuje, že filtr nepřidá oprávnění a ztráta působnosti zastaví i opakování
  rozhodnutí. Zjištění ve formuláři sama nedokládají přístup k cizím datům.

<a id="moderation-repair-dec30"></a>

### Povinný audit a náhled polohy v moderaci

30. prosince 2026, [vydání `9b041d5` v DEV](WEB_ENVIRONMENTS.md#technical-logs-dev).
Bez změny rolí, čtení živých chyb, volání Geoapify nebo vytvoření obsahu.

**Dohled.** [Navigace](../../lib/staff_navigation.dart) vytvoří
[obrazovku](../../lib/technical_log_page.dart) jen při výběru sekce rolí 5–6.
Při vstupu do moderace se nic z dohledu nenačítá. Otevření i ruční obnova
mají vlastní náhodné ID. Souběžné pokusy, opakování po ztracené odpovědi
a další stránky téhož otevření používají jediný neměnný audit. Chyba
při pokračování zahodí předchozí řádky. Opakování začne první stránkou
stejného otevření. Po změně účtu, odebrání role, odchodu či skrytí karty
nezůstávají výsledky v rozhraní. Po návratu ze skryté karty zvolit Obnovit.

[Server](../../functions/technical_logs.js) vyžaduje přihlášení s ověřeným
e-mailem a App Check. Při každém volání ověří v transakci účet, právní
přijetí, zákaz, mazání a shodu názvu i úrovně role. Verze role nesmí
předcházet vzniku profilu. Při opakování musí souhlasit i verze role a
vznik profilu z auditu. Na první stránce vytvoří doklad ve stejné transakci,
i když je výsledek prázdný. Před potvrzením transakce nevrátí žádné řádky.
Čte osm kontrolních dokumentů a nejvýše 25 chyb na pokus transakce.
Stránky řadí podle času a ID sestupně. Neprůhledný kurzor je vázaný na
jedno otevření. Horní mez času zůstává pevná, dolní se posouvá.

**[Tok údajů a výmaz](../plans/MVP_21_LEGAL_REVIEW.md#development-checklist).**
Do webu jdou pouze čas záznamu, konec viditelnosti, povolená akce a kód.
Neznámé hodnoty nahradí `unknown`. Zprávu výjimky ani UID autora chyby
server nevybírá. Filtr nad načtenými řádky zůstává místní. Po potvrzení
transakce i v otevřené stránce rozhoduje dřívější z `expiresAt` a 60 dní od
vzniku. Záznam bez platného konce se přeskočí. [Původní zápis](../../lib/limited_writes.dart)
včetně zkrácené zprávy a kvóty se nemění. [Audit](../reference/DATA_MODEL.md)
nově váže přístup pracovníka na časy profilu a role, zůstává v úklidu
podle `userId`. [Fyzické mazání přes TTL](../BACKLOG.md#bl-048) se nezapíná.

[Pravidla](../../firestore.rules) zakazují každému klientovi číst chyby
přímo a zapisovat audit. Metadata platného auditu smí číst způsobilá role
5–6 do 60 dní. Tato kontrola používá aktuální profil a roli, neporovnává
jejich verze jako server při přístupu k chybám. Aplikace se na seznam auditů
neptá. Pro takový dotaz v cloudu by bylo nutné ověřit složený index pro
`createdAt` a `expiresAt`. [Konfigurace](../../firestore.indexes.json)
jej neobsahuje. Čtení chyb používá dotaz podle `createdAt` a kontroluje
`expiresAt` až v serverové operaci.

**Náhled.** [Našeptávač](../../lib/address_autocomplete.dart) odliší výběr
od ruční změny a ignoruje pozdní odpovědi. Po zrušení funguje první
vložení. Tato verze posílala zadaný text a případné omezení země
po nejméně třech znacích a 350 ms prodlevy. Pro české obce nyní platí
[hledání podle hranice](#staff-city-search-dec30). [Náhled](../../lib/src/staff_shouts.dart)
při úpravě adresy zruší bod, po změně oblasti, účtu či role odstraní
i předchozí návrhy. Filtr lze posouvat nad klávesnicí. Rozsah oprávnění
a získání polohy při publikování zůstávají oddělené.

**Ověření na syntetických datech**

- [Jednotkové testy](../../functions/technical_logs.test.js) 2/2,
  [integrace v emulátoru](../../functions/technical_logs.integration.test.js) 10/10
  a [adaptér](../../functions/technical_log_host.test.js) 4/4 včetně skutečného
  exportu s profilem DEV, právní verze a vazby jediného klíče. Pokryty
  stránky 25/25/3, shodné časy, plná stránka vyřazených položek, ztracená
  odpověď, zamítnutí auditu, souběh, dřívější expirace, změna role a nový
  profil se stejným UID. Adaptér používal náhradu databáze a místní klíč.
- [Základní Rules](../../tools/rules/firestore.rules.test.mjs) 3/3 cílených
  kontrol a [složená varianta DEV](../../tools/rules/limited_writes.integration.test.mjs)
  43/43 včetně limitovaných zápisů. Před opravou selhalo pět ze šesti
  cílených kontrol.
- Společná zkouška v emulátoru použila [operaci](../../functions/technical_logs.js)
  z balíčku vydání s právním profilem `acceptance_2026_11_27`, složená
  Rules a syntetická data. Klient uložil jednu chybu s rezervací kvóty.
  Všech šest rolí mělo přímé čtení zamítnuté. Operace odmítla role 1–4.
  Role 5 a 6 každá načetla 25 + 1 řádek, opakování a druhá stránka sdílely
  původní audit. Vlastní obnova přidala každé roli právě jeden nový audit.
  Klient nemohl audit přepsat ani smazat.
- **Pozorování z emulátoru.** Při čtení metadat nového auditu přes dříve
  otevřené spojení vrátil `getDocFromServer` u obou rolí `permission-denied`.
  V diagnostice pravidel byl `request.time` o 12 ms před vznikem auditu,
  proto porovnání `createdAt <= request.time` neprošlo. Transakce ve stejném
  klientu a čtení z nového klienta uspěly u obou rolí. Aplikace tato metadata
  přímo nečte. Chování starého spojení v cloudu nebylo ověřeno.
- Flutter 115/115 cílených testů včetně [dohledu](../../test/technical_log_page_test.dart),
  [náhledu a editoru](../../test/staff_shout_preview_test.dart), ztráty role,
  navigace, obou motivů nabídky a deseti jazyků. Před opravou zůstal
  během animace odchodu viditelný výsledek i opožděná odpověď. Po opravě
  oba testy prošly. U 14 doplňkových místních scénářů pracovního prostoru
  prošel také přechod CZ → DE bez změny role a všech pět návrhů na ploše
  390 × 844 při odsazení klávesnice 300. Analýza i formát 14 souborů čisté.
- Po zapojení skutečného [prázdného seznamu](../../lib/src/lifecycle_sources.dart)
  do obou testů s pěti návrhy přesahoval obsah při stejných rozměrech o 8 px
  u regionálního a 16 px u celosvětového rozsahu. V moderaci lze nyní
  posunout samotné prázdné sdělení. Obnova zůstává na místě. Obě regrese
  po opravě prošly včetně výběru a zrušení bodu, společně se
  [zkouškami seznamu](../../test/lifecycle_source_gateway_test.dart)
  celkem 22/22. Formát a analýza obou změněných souborů prošly.

**Schválený přechod do DEV.** V `shoutout-dev-46c81` čtecí inventura potvrdila
časovou shodu obou oprávněných profilů, původní Rules, 40 funkcí a přístup
provozního účtu k verzi 1 stávajícího `SHOUTOUT_FEED_CURSOR_KEY`. Hodnota
klíče se při inventuře nečte. [Server](../../functions/technical_log_host.js)
povolí `getTechnicalLogPage` pouze v DEV mimo emulátor. Kurzor má oddělený
účel. V `europe-west3` platí limit 0–1 instance, souběh 1, 256 MiB a 15 s.
[Web](../../tools/web_environment.mjs) vyžaduje výslovný profil
`dev --archive --business-identity=active --registration-protection=compatible --nickname=active --technical-logs`.
Po úplném CI přesného zdroje se nejdřív uzavřely přímé cesty v Rules,
potom se ověřila funkce a nakonec web. [Společný průchod](#moderation-session-dec30)
porovná účty, přístup i audit. Při návratu vypnout webovou volbu a
serverovou cestu, odebrat vazbu nového čtenáře na klíč a ponechat
uzavřené přímé cesty i existující audity. Bez úprav indexů a TTL.

<a id="business-suspension-review-dec30"></a>

### Pozastavení firmy při současných pravidlech publikování

[BL-081](../BACKLOG.md#bl-081) pokrývá odmítnutí žádosti, pozastavení
a zákaz publikace i při zachované roli. [Živý průchod](../MVP_SERVER_PLAN.md#moderation-business-dev-results)
doložil posloupnost zamítnutí, nového podání, schválení, pozastavení
a obnovení se stejnou firmou, důvody a pěti záznamy auditu. Při pozastavení
zůstaly role 2, aktivní pobočka i starý Shout. [Klient](../MVP_SERVER_PLAN.md#business-suspension-ui-repair-results)
ukázal stav a důvod a nepustil uživatele do publikace. [Úklid účtu](../plans/BUSINESS_PILOT_COMPLETION.md#owner-deletion-complete)
je doložen samostatně. Oprava změněného údaje při opětovném podání a odmítnutí
přímého publikačního požadavku jsou pokryty v emulátoru.

**Místní kontrola 30. 12. na `aa5a731`.** Prošlo 20 vybraných integračních
testů Functions včetně [přechodů firmy](../../functions/business_review.integration.test.js),
[poboček a kvót](../../functions/business_premium.integration.test.js),
[náhledu](../../functions/content_lifecycle_sources.integration.test.js),
[postihů](../../functions/moderation_sanctions.integration.test.js)
a [předání případu](../../functions/moderation_case_decision.integration.test.js).
Dále prošlo sedm [kontrol Business Rules](../../tools/rules/business_authority.integration.test.mjs)
po [upřesnění jazyka emulátoru](TESTING.md#rules-emulator-locale)
a čtyři [kontroly moderace](../../tools/rules/moderation_authority.integration.test.mjs).
Opakování stejného testu se do počtů nezahrnuje.

**Doplňková zkouška v paměti.** Původní test pozastavení používá 24 hodin.
Pro současný formát `publicationPolicyVersion: 3` měl syntetický účet
schválenou první pobočku s aktivním prémiem. [Publikování](../../functions/create_shout.js)
využilo [společný zápis propagací](../../functions/feed_runtime.js)
a samostatné limity poboček.

1. Po první 48hodinové publikaci posunout čas o 125 sekund. Pozastavit
   firmu, zopakovat totéž rozhodnutí a porovnat výsledek.
2. Ověřit 48 hodin i každou z délek 3–7 dní, vždy bez propagace a s oběma
   promo příznaky. Všech 12 požadavků skončilo `business-location-unavailable`.
   Náhrada pobočky osobními souřadnicemi skončila `invalid-argument`.
   Nový Shout ani potvrzení publikace nevznikly, limit pobočky se nezměnil.
3. Obnovit firmu a dvakrát odeslat tentýž dříve odmítnutý sedmidenní
   propagovaný Shout. Vznikl právě jednou. Původní Shout, pobočka a nárok
   měly stejné časy poslední změny jako před pozastavením.

Tento doplňkový průchod je jednorázový a není součástí CI. V BL-081 se nově
dokládá blokace publikace při aktivním prémiu pobočky a odmítnutí přímých
změn klientem. Dřívější živá akceptace rozhodovacího dialogu v MVP-17
se znovu nezapočítává. Tři vybrané místní
[testy konfigurace nasazení](../../functions/production_profile.test.js)
potvrdily oddělení prostředí a výběr profilů při aktivaci i návratu.
[Předstartovní kontrola](../LAUNCH_READINESS.md#4-business-základ-pro-webové-mvp)
i produkční akceptace MVP-18 zůstávají otevřené.

**Po MVP.** [Historie propagací](../../lib/src/business.dart) při
`businessExtendedDuration` stále uvádí „Více než 24 hodin“. Pro nové
Shouty je základem 48 hodin. Při úpravě popisku zohlednit i starší
příspěvky s jinou původní platností. Ověření oprávnění to neblokuje.

<a id="moderation-entry-dec30"></a>

### Přímý vstup do moderace v DEV 30. prosince

Na [webu `9b041d5`](WEB_ENVIRONMENTS.md#technical-logs-dev) uživatel potvrdil,
že `/#/admin` pod Bright_Otter_182 a TestBusiness neotevřel správu a oba účty
viděly zprávu o nedostatečném oprávnění. TestModerator a TestSenior přes
stejný odkaz do správy vstoupili. Samotný vstup nedokládá složení nabídky
ani práci s polohou. Při kontrolách ve 12:23:54 a 12:54:07 UTC byla kolekce
`technicalLogAccessAudits` prázdná. Kontrola četla pouze metadata auditů,
bez obsahu technických chyb.

<a id="staff-region-search-dec30"></a>

### Moderace → Shouty · hledání v aktivním regionu

30. prosince 2026 uživatel na webu `9b041d5` upozornil na nabídku měst mimo
kraj a posun tlačítek. V původním náhledu se `CZ-42` při hledání zkrátilo
na `CZ`. Na sadě pěti návrhů se zobrazily všechny, i když do kraje patřil
jediný. Při načítání se výška pole zvětšila o 8 logických pixelů a po návratu
výsledků se nabídka vložila do rozložení formuláře. [Čtení Shoutů](../../functions/content_lifecycle_sources.js)
už kontrolovalo roli a filtr regionu nezávisle na našeptávání.

**Oprava klienta.** [Filtr](../../lib/address_autocomplete.dart) zachovává
jeden dotaz na Geoapify s limitem pěti návrhů. V omezeném rozsahu se dotaz
filtruje podle země. Před zobrazením a při výběru klient ověřuje aktivní
rozsah. Pro kraj vyžaduje úplné `iso3166_2` nebo úplné `state_code` bez
rozporu. Zkratka, název ani okres samy o sobě nestačí. Pokud první pětice
neobsahuje ověřitelnou shodu, nabídka může zůstat prázdná. Hledání se
automaticky nerozšíří. Bez přiřazení a bez globální působnosti je vypnuté.
Chybná kombinace země a oblasti při ručním použití ponechá předchozí filtr.

[Roletka](../../lib/staff_address_search.dart) se posouvá samostatně nad
obsahem. V úzkém okně je vzdálenost nad polem. Změna regionu, odebrání
působnosti a odchod zahodí předchozí návrhy i opožděné odpovědi.
Registrace, pobočky a filtr ve frontě Hlášení používají původní ovládání.
Bez úpravy serveru, Rules, rolí, dat nebo polohy pro publikování.

**Místní ověření.** Na původním rozhraní selhalo sedm nových scénářů.
Po opravě prošlo 80/80 cílených testů včetně [rozsahů a odpovědí služby](../../test/staff_address_scope_test.dart),
[náhledu](../../test/staff_shout_preview_test.dart), ztráty role, navigace,
Business, fronty, stránkování a deseti jazyků. Ověřen přechod `CZ-42` →
`CZ-64` při stejném textu, chyby služby, ovládání šipkami, Enter, Escape,
dotyk mimo pole, výběr na klávesnici i otočení úzkého displeje. Čtyři místní
náhledy v šířkách 320, 390 a 760 px se simulovanou klávesnicí používají
zástupná data. V doplňkové zkoušce na 320 px se zvětšením písma na 150 %
šlo v deseti jazycích pro oba rozsahy vybrat i poslední návrh (20/20).
Analýza a formát osmi souborů čisté. Výsledky skutečného Geoapify
a ruční akceptaci tím nelze potvrdit.

**[Po vydání webu 217bea9](WEB_ENVIRONMENTS.md#staff-region-search-dev)** uživatel
potvrdil funkčnost hledání, ale v nabídce chyběly Siřejovice. Nepotvrdil
tím celý průchod rolí 3–6.

<a id="staff-city-search-dec30"></a>

### Obce v náhledu moderace · 30. 12. 2026

[Siřejovice](https://vdp.cuzk.gov.cz/vdp/ruian/obce/565598) patří do okresu
Litoměřice v Ústeckém kraji. Geoapify vrátilo jedinou shodu, které chyběly
`iso3166_2` i `state_code`. Původní klient ji tedy vyřadil. Stejná pole
chyběla i při dotazu pouze na obce s limitem 20.

[Náhled](../../lib/staff_address_search.dart) používá po 350 ms jeden dotaz
`type=city`. Názvy českých obcí lze hledat od dvou znaků. U dvoupísmenného
názvu se doplní země, protože samotné „Aš“ vrátilo prázdný výsledek.
Jinde zůstávají tři znaky. [Filtr](../../lib/address_autocomplete.dart)
pro český kraj kombinuje `countrycode:cz` a [hranici kraje](../../lib/staff_region_boundaries.dart)
podle [Geoapify](https://apidocs.geoapify.com/docs/geocoding/forward-geocoding/).
Při chybě se oblast nerozšíří. Všech 14 identifikátorů bylo porovnáno se
zemí, typem a přesným ISO kódem kraje ve službě. [Postup aktualizace](SETUP_AND_OPERATIONS.md#stávající-klientské-našeptávání).

Při chybějících obou kódech smí výsledek přijmout jen dotaz s odpovídající
hranicí. Země musí souhlasit. Rozporné kódy, pouhý název kraje nebo návrh
z celostátního dotazu tuto kontrolu nesplní. Zahraniční oblasti nadále
vyžadují plný kód. Z nejvýše 20 návrhů se po ověření vybere pět, přednost
má přesný název a potom česká shoda bez diakritiky. Jde o našeptávání
Geoapify, úplnost registru obcí nezaručuje. Beze změny přístupu k Shoutům,
filtru Hlášení, registrací, poboček i skutečné polohy při publikování.

**Místní ověření.** Na starém kódu selhaly mimo jiné testy Siřejovic,
dvoupísmenné obce a shody na 20. místě. [Testy dotazů](../../test/staff_address_scope_test.dart),
[výběru](../../test/staff_shout_preview_test.dart) i návazností na role, Business,
hlášení a seznam obsahu prošly 94/94, analýza pěti souborů čistá.
Mimo CI prošlo klientem také 22/22 uložených odpovědí skutečné služby pro
veřejné názvy, včetně jedné obce z každého kraje. V `CZ-42` prošly
Siřejovice i Sirejovice, Malé Žernoseky, Litoměřice, Ústí nad Labem a Úštěk.
Brno se v `CZ-42` ani Siřejovice v `CZ-64` nenabídly. V `CZ` bylo Brno dostupné.
Čtyři místní náhledy v šířkách 320, 390 a 760 px se simulovanou klávesnicí
ověřily na uložených odpovědích výběr Siřejovic po zadání `Sirejovice`,
stabilitu pole, zrušení bodu a prázdnou nabídku pro Brno v `CZ-42`.
Po [vydání na DEV](WEB_ENVIRONMENTS.md#staff-city-search-dev)
při společném průchodu ověřit výběr Siřejovic, zrušení bodu a změnu
oblasti bez publikování. Žádné nové účty ani Shouty nejsou potřeba.

<a id="moderation-staff-dec30"></a>

### Moderátor a senior v DEV 30. prosince

Na [webu `0c7116b`](WEB_ENVIRONMENTS.md#staff-city-search-dev) se zapnutým
dohledem uživatel potvrdil u TestModerator i TestSenior šest položek nabídky
Přehled, Shouty, Hlášení, Postihy, Hlášení chyb a Uživatelé. Systémový dohled,
Business ověření ani Neveřejný archiv se nenabídly.

V Shoutech pod `CZ-42` oba účty našly po zadání `Sirejovice` obec Siřejovice.
Výběr šel zrušit zaměřovačem. Brno se v kraji nenabídlo. Přepnutí na `CZ`
zrušilo znovu vybraný bod a umožnilo najít Brno.

Čtecí kontroly v `shoutout-dev-46c81` ve 22:36:27 a 22:57:25 UTC potvrdily
stejné role a přidělení `CZ` a `CZ-42` u obou účtů. Počet záznamů
`technicalLogAccessAudits` byl před průchodem i po něm nulový u obou účtů
i u TestAdmin a TestOwner. Obsah chyb se nečetl. Odmítnutí přímého čtení
a volání serveru pod rolemi 3–4 dokládá [emulátor](#moderation-repair-dec30).
V DEV se při tomto průchodu ověřovalo rozhraní a stav auditů bez publikování.

<a id="moderation-session-dec30"></a>

### Společný klientský průchod po opravách

Místně prošlo 12 testů [navigace včetně přímé trasy](../../test/staff_navigation_test.dart),
[změny účtu](../../test/account_session_navigation_test.dart) a [pokynů pro Business](../../test/business_review_guidance_test.dart).
Navigace používá zástupné stránky. Přesné propojení s přihlášením
a rolí dokládají také [průchody v prohlížeči](#moderation-matrix-dec30).

Na [vydaném webu DEV](https://shoutout-dev-46c81.web.app/?mvp=0c7116b)
použít stávající účty. Po každé změně ověřit přezdívku a otevřít
`/#/admin` přímo. Pořadí umožní kontrolovat stejnou věc pro každou roli
bez návratu k dříve dokončeným testům. Nikomu nepřidělovat vyšší roli.

| Účty | Ověření v jednom přihlášení |
|---|---|
| Běžný a Business | Vstup do správy zůstane zamčený. Nezůstane obsah ani nabídka po předchozím účtu. |
| Moderátor a senior | Šest pracovních sekcí bez Business ověření, neveřejného archivu a technického dohledu. Ověřit výběr, editaci, zrušení bodu i změnu regionu. Při otevřené klávesnici se lze dostat ke všem návrhům i sdělení o prázdném seznamu. |
| Administrátor a owner | Stejná zkouška polohy. Zkontrolovat sekce navíc a u již aktivní firmy otevřít [Rozhodnout](../../lib/src/moderation.dart), rozbalit [Pokyny k posouzení](../../lib/business_review_guidance.dart) a zavřít bez odeslání. U každé role ověřit [audit](TESTING.md#moderace-a-administrace) při skutečném otevření dohledu. Filtrovat a případně pokračovat před skrytím karty, po návratu obnovit. |
| Přechod z vyšší role na běžný účet | Otevřený pracovní detail po změně účtu zmizí i ve druhé kartě. Kontrolovat návrat přes historii a pozdní odpovědi. |

Ověření přesné polohy při publikování a rozhodnutí mimo rozsah vyžaduje
vhodné důkazy. Bez schválených dat a postupu zůstanou příslušné řádky
[matice](#moderation-matrix-dec30) otevřené. Neměnit firmy ani role,
nezavádět další postihy a neopakovat dříve dokončené průchody.

**Průběžný výsledek 31. prosince 2026.** Uživatel pod TestAdmin potvrdil
rozšířenou nabídku a funkční náhled se Siřejovicemi a Brnem při změně
z `CZ-42` na `CZ`. Propojené nabídky země a oblasti
jsou návrhem pro období po MVP.

V Systémovém dohledu TestAdmin viděl sedm záznamů a potvrdil funkčnost
textového filtru. Návrh detailu, období a řazení podle četnosti
patří po MVP. Při čtecí kontrole metadat 30. prosince ve 23:24:03 UTC
(31. prosince 00:24:03 v Praze) přibylo od výchozí kontroly sedm auditů
TestAdmin v rozmezí 23:18:26 až 23:23:01 UTC. U všech souhlasila role,
akce a 60denní lhůta. TestOwner, TestModerator a TestSenior měli nulu.
Obsah technických chyb se při kontrole nečetl. Počty chyb a přístupů
jsou nezávislé.

Uživatel potvrdil opakované obnovení dohledu po minimalizaci okna.
[Klient](../../lib/technical_log_page.dart) při skrytí zahodí řádky, filtr
i identifikátor otevření. Obnova začíná nový auditovaný přístup. Kontrola
31. prosince v 00:29:46 pražského času potvrdila stejných sedm různých
časů přístupu TestAdmin. Přesný počet ručních obnov nebyl zaznamenán,
jednotlivá kliknutí proto nelze zpětně přiřadit. TestOwner měl před svým
průchodem nula auditů. TestAdmin otevřel také pokyny pro Business a upozornil
na [změnu velikosti dialogu a obrys karty](#review-layout-dec31).

<a id="moderation-privileged-dec31"></a>

### TestOwner a kontrola oprávnění v DEV · 31. prosince 2026

Uživatel potvrdil na [webu `0c7116b`](WEB_ENVIRONMENTS.md#staff-city-search-dev)
přímý vstup přes `/#/admin` a devět sekcí. K šesti [společným sekcím](#moderation-staff-dec30)
přibyly Business ověření, Systémový dohled a Neveřejný archiv. Prošel výběr
i zrušení bodu náhledu a změna oblasti. Pokyny v dialogu aktivní firmy šly
rozbalit a dialog zavřít bez odeslání. Tím je s [kontrolou administrátora](#moderation-session-dec30)
a [testy pokynů](../plans/BUSINESS_REVIEW_GUIDANCE.md) doložena funkční
kontrola pro Business. Obě [vady vzhledu](#review-layout-dec31) se projevily
i vlastníkovi a zůstávají v plánu po MVP.

TestOwner potvrdil otevření dohledu, filtrování, skrytí a ruční obnovu.
Čtecí kontrola v `shoutout-dev-46c81` v 00:46:41 pražského času porovnala
metadata s výchozím stavem z 30. prosince 23:36:27 a mezikontrolou
31. prosince 00:29:46. Všechny časy v tabulce jsou pražské.

| Účet | Rozsah | Audity před testy → před TestOwner → po TestOwner |
|---|---|---|
| TestModerator | CZ, CZ-42 | 0 → 0 → 0 |
| TestSenior | CZ, CZ-42 | 0 → 0 → 0 |
| TestAdmin | celý svět | 0 → 7 → 7 |
| TestOwner | celý svět | 0 → 0 → 2 |

Dva nové přístupy TestOwner v 00:43:37 a 00:44:29 odpovídají otevření
a obnově. U všech devíti auditů souhlasily verze schématu 1, čas vytvoření
profilu, poslední změna role, role, akce `view_client_error_logs`
a konec platnosti za 60 dní. Žádný ze čtyř dokumentů rolí se od výchozí
kontroly nezměnil. Kontrola nečetla obsah chyb. Další stránka výsledků
nebyla samostatně doložena, pokračování se stejným auditem pokrývá
[místní test](#moderation-repair-dec30). Publikace s náhledem a kontrola
otevřeného detailu po změně účtu mají v [matici](#moderation-matrix-dec30)
vlastní výsledky.

<a id="moderation-switch-dec31"></a>

### Přímý vstup TestAdmin a přepnutí z TestOwner na běžný účet · 31. prosince 2026

Uživatel doplnil, že také při [kontrole TestAdmin](#moderation-session-dec30)
otevřel správu přes zaslaný odkaz končící `#/admin`. Přímý vstup je tím
doložený pro všechny čtyři pracovní role.

Na [webu DEV `0c7116b`](WEB_ENVIRONMENTS.md#staff-city-search-dev) začal
průchod pod TestOwner s otevřeným detailem firmy TestBusiness. Uživatel
potvrdil, že odhlášení z druhé karty ukončilo relaci v obou kartách.
Následně se přihlásil jako Bright_Otter_182. Chrome nenabídl žádnou
předchozí stránku pro návrat. Použití tlačítka Zpět proto nešlo vyzkoušet.

[Změna účtu v aplikaci](../../lib/main.dart) nahrazuje celou navigaci.
[Test přímého přepnutí](../../test/account_session_navigation_test.dart)
ověřil odstranění trasy moderace, rozepsaného důvodu a potvrzovacího dialogu
i prázdnou historii nové navigace (`canPop() == false`). Přístup běžného
účtu přes [přímý odkaz](#moderation-entry-dec30) byl v DEV odmítnut.
[Odebrání role při stejném přihlášení](#role-fix-dec29) včetně opožděné
odpovědi má samostatný místní důkaz. V DEV se žádné role neměnily.

<a id="review-layout-dec31"></a>

### Rozbalení pokynů při rozhodování o aktivní firmě · 31. prosince 2026

Místní měření použilo [skutečný dialog](../../lib/business_review_dialog.dart)
s volbou pozastavení aktivní firmy, české texty, místní ukázkový název firmy,
písmo Roboto a oba [motivy aplikace](../../lib/main.dart). Změřil se povrch
dialogu před rozbalením, po 90 ms, po dokončení animace, při najetí myší
a po sbalení. Bez přihlášení a bez odeslání rozhodnutí.

| Plocha a měřítko textu | Zavřené pokyny | Rozbalené pokyny |
|---|---:|---:|
| 840 × 860, 100 % | 302 × 494 | 708 × 582 |
| 390 × 844, 100 % | 302 × 494 | 310 × 710 |
| 320 × 740, 200 % | 240 × 692 | 240 × 692 |

Rozměry v logických pixelech byly v obou motivech stejné. Na široké ploše
se střed tlačítka Uložit rozhodnutí posunul o 203 px doprava a 44 px dolů.
Na úzké ploše při dvojnásobném písmu už okno vyčerpalo dostupné místo.
Po sbalení se všech šest variant vrátilo k původním rozměrům.

`AlertDialog` odvozuje šířku od obsahu včetně vět přidaných při rozbalení.
[Pokyny](../../lib/business_review_guidance.dart) mají na zaoblené kartě
výchozí horní a dolní linku `ExpansionTile`. Na snímcích při najetí myší
přesahuje obdélníkové zvýraznění za horní rohy. [Dřívější test](../../test/business_review_guidance_test.dart)
ověřuje čitelnost a zachování rozhodnutí na 320 px, změnu rozměrů neměří.
Návrh úpravy
je součástí plánované revize moderace.

<a id="moderation-lock-dec31"></a>

### Odmítnutí postihu ve frontě · 31. prosince 2026

Obě [regrese na spravovaných záznamech](../../functions/moderation_queue_managed.integration.test.js)
nejprve na původním zdroji `6f4b16a` selhaly. Zahájení dovolilo varování
vůči stejně postavenému účtu a po povýšení cíle zůstalo po odmítnutí
vyplněné `activeDecision`. Po [opravě](../plans/MODERATION_QUEUE_COMPLETENESS.md#target-lock-dec31)
oba scénáře prošly. V izolovaném emulátoru Firestore na `127.0.0.1:8080`
prošlo celkem 67/67 testů v pěti přímo souvisejících sadách.

| Kontrola | Výsledek |
|---|---|
| [Oprávnění a podklady](../../tools/rules/moderation_authority.integration.test.mjs) | Role 3 i 4 s CZ a CZ-42 viděly metadata DE-SN. Čtení podkladu i zahájení rozhodnutí byly odmítnuty bez auditu přístupu, úlohy či změny případu. Administrátor podklad přečetl a případ uzavřel bez postihu. |
| [Spravovaná fronta](../../functions/moderation_queue_managed.integration.test.js) | Stejná, vyšší a starší moderátorská role ani vlastní účet nebyly přípustným cílem. Administrátor mohl dál rozhodnout. Při povýšení cíle dva souběžné pokusy uvolnily zámek jednou, starý krok nezrušil novou eskalaci. Zkouška zahrnula i žádost o smazání autora soukromé odpovědi. U 51 hlášení po prvním účinku vzniklo právě jedno varování. |
| [Rozhodnutí](../../functions/moderation_case_decision.integration.test.js), [postihy](../../functions/moderation_sanctions.integration.test.js) a [retence](../../functions/moderation_queue_retention.integration.test.js) | Prošly souběhy, odmítnutí při změně oprávnění pracovníka, opakování, dokončení předchozího účinku a odstranění podkladů ve lhůtě. |

Prošel lint tří změněných modulů ve Functions a syntaktická kontrola
testu oprávnění. [Nasazení obou funkcí do DEV](WEB_ENVIRONMENTS.md#moderation-case-lock-dev)
prošlo bez zásahu do živých účtů, obsahu či postihů.

<a id="moderation-lock-pilot"></a>

#### Společný průchod v DEV · 31. prosince 2026

**Výchozí stav.** Před prvním zápisem v `shoutout-dev-46c81` odpovídaly
čtyři přezdívky a role 3–6. Fronta byla prázdná, žádný ze čtyř testovacích
názvů neexistoval. Web používá `0c7116b`, obě [funkce rozhodování](WEB_ENVIRONMENTS.md#moderation-case-lock-dev)
byly ověřeny po vydání `0ede102`.

**TestModerator (M).** Po výběru Siřejovic v moderaci a návratu přes
horní navigaci vznikl jeden 48hodinový Shout v kategorii Dotaz.
Bod z požadavku `createShout` se po [zaokrouhlení](../../functions/create_shout.js)
shodoval s uloženým bodem i archivem. Ležel mimo vybranou obec.
Simulace Drážďan se však v požadavku neprojevila. Server uložil
`CZ-42`, takže M nelze použít jako německý případ. Autor jej smazal.
Změna stavu na `deleted`, uzavření vlákna a potvrzení vlastního smazání
proběhly v jedné transakci. Veřejná dostupnost skončila, lhůty historie
a archivu odpovídají [okamžiku uzavření](../../functions/content_lifecycle.js).
Přesné souřadnice zařízení v dokumentaci neuchováváme.

**TestSenior (S) a TestOwner (O).** Uživatel potvrdil kontrolu bodu
v `getFeedPage`, výběr Siřejovic a návrat do běžné aplikace u obou rolí.
V DEV vznikl po jednom Shoutu s platností 48 hodin. Oba uložené body
se po zaokrouhlení shodují se simulovaným Ústím nad Labem (`CZ-42`).
Čtecí kontrola potvrdila autory, obsah, kategorii Dotaz, dokončené
zpracování polohy, potvrzení publikace, shodu archivů i původní lhůty.
Při kontrole ve 02:20 UTC byly S a O aktivní bez hlášení.

**TestAdmin (A).** Po schválené změně použil administrátor simulované
Drážďany. Uživatel ověřil bod před publikací a vybral v náhledu Siřejovice.
Ve 02:28 UTC odpovídaly bod Shoutu i archiv přesně simulovaným Drážďanům.
Server evidoval `DE` a prázdný kód spolkové země. U všech čtyř
příspěvků souhlasily předpokládaný autor, platnost 48 hodin, kategorie
Dotaz, text, potvrzení vytvoření, archiv a lhůty. U žádného zatím nebylo
hlášení. Tím je doloženo oddělení náhledu od publikace pro role 3–6.

**Hranice země a spolkové země.** Geoapify pro zvolený bod Drážďan vrátilo
`state_code=SN` a `iso3166_2=DE-SN`. [Normalizace](../../functions/geography_provider.js)
mimo Česko očekává celý kód v `state_code`. Z této odpovědi převezme jen
zemi `DE`. Místní kontrola se stejnou dvojicí polí potvrdila chybějící
kód. Při `state_code=DE-SN` se Sasko rozpoznalo. Česká dvojice `UL`
a `CZ-42` nadále vrací `CZ-42`. Pro [kontrolu rozsahu](../../functions/remove_reported_private_reply.js)
českého seniora stačí země `DE`. Rozpoznání Saska ze samostatného pole ISO
zůstává otevřené. Kód pro přidělování oblastí se při testu neměnil.

**Schválená úprava po smazání M.** Německý případ využije čtvrtý
plánovaný Shout. M se neopakuje. Před každou akcí ověřit přezdívku.
Při nejasném výsledku zastavit a ověřit server. Před další publikací
nejdříve porovnat bod z nového `getFeedPage` se zadanou simulací.

1. **Místo publikace.** TestAdmin (A) se simulací Drážďan vybere v moderaci
   Siřejovice a po návratu do aplikace založí běžný 48hodinový Shout.
   U všech čtyř rolí porovnat uložený bod po zaokrouhlení na tři desetinná
   místa s bodem zařízení. Před hlášeními ověřit u A `DE` a u S `CZ-42`.
2. **Dvě hlášení.** TestAdmin bez bodu náhledu nahlásí S od TestSenior.
   S odstupem alespoň minuty TestModerator z běžného feedu v Drážďanech
   nahlásí A od TestAdmin. Ověřit oba případy, podklady a výchozí revize.
3. **Hranice oblasti.** TestSenior má vidět metadata německého případu.
   Ověřit zvlášť odmítnutí podkladu a zahájení rozhodnutí bez postihu.
   Nesmí přibýt audit přečtení podkladu, rozhodnutí ani zámek. Jiný český
   kraj nestačí, protože TestSenior má oprávnění pro celé Česko.
4. **Vyšší role.** TestModerator má přečíst český podklad TestSenior.
   Pro ověření odmítnutí varování oddělit pouze zahájení od pokračování.
   [Běžný klient](../../lib/moderation_queue_client.dart) po úspěšném
   zahájení sám pokračuje, proto tento pokus neprovádět potvrzením dialogu.
   Očekává se odmítnutí beze změny revize, zámku, úlohy, potvrzení či postihu.
   Při nečekaném přijetí zastavit před pokračováním. Pro stejnou roli je
   nutný jiný účet téže úrovně. Vlastní případ tuto kontrolu nenahrazuje.
   Bez druhého takového účtu zůstává stejná úroveň doložena jen emulátorem.
5. **Úklid.** Po ověření stavu obou případů je TestOwner uzavře bez
   postihu. Každý autor smaže pouze svůj testovací Shout. Ověřit historii,
   zachování auditů a původních lhůt, vrátit polohu prohlížeče na původní
   nastavení. Bez zakládání účtů, změny rolí nebo skutečného postihu.

<a id="moderation-boundary-dev"></a>

#### Výsledky kontroly hranic oprávnění v DEV

Obě hlášení byla svázána s původním archivem svého Shoutu. Před
kontrolami měla každá položka první revizi, jedno otevřené hlášení,
žádný zámek, čtení podkladu ani rozpracované rozhodnutí. Dočasné kontroly
ověřily projekt, účet a konkrétní verzi případu. Volaly pouze potřebné
čtení a zahájení. Metodu pro provedení rozhodnutí neobsahovaly.

**Česko.** TestAdmin nahlásil S od TestSenior. U podkladu z `CZ-42`
vznikl jediný audit `read-reported-content` pod TestModerator. Ve 02:34 UTC
server odmítl zahájení varování kvůli vyšší roli autora (`permission-denied`).
Kontrola dokumentů před a po pokusu potvrdila stejnou verzi případu
i hlášení. Nevznikla úloha, zámek, potvrzení operace ani postih.

**Německo.** TestModerator nahlásil A od TestAdmin 97 sekund po českém
hlášení. Přidělená oblast v samostatné sekci Shouty omezuje seznam obsahu.
V sekci Hlášení měl TestSenior globální přehled. U obou případů souhlasily
příznaky pro Vše i Shouty a kontrola lhůt pro zobrazení metadat.
Ve 02:37 UTC server samostatně odmítl čtení německého podkladu i zahájení
uzavření bez postihu. Obě odpovědi obsahovaly `permission-denied` kvůli
území mimo rozsah účtu. Nevznikl audit přečtení německého podkladu.

Před rozhodnutím vlastníka zůstaly oba případy otevřené v revizi 1.
Časy poslední změny obou případů i hlášení zůstaly shodné. Po pokusech
nevzniklo potvrzení zahájení ani provedení, zámek, postih či schválení
obsahu. U českého podkladu zůstal jeden audit, u německého žádný.
Hranici dvou odlišných účtů stejné úrovně ověřil pouze
[emulátor](../../functions/moderation_queue_managed.integration.test.js).

**Uzavření.** TestOwner po obou pokusech přečetl každý podklad jednou
a obě hlášení uzavřel volbou „Označit jako vyřešené“. Uživatel potvrdil
prázdnou frontu. Server doložil u obou stav `resolved` s výsledkem
`noAction`, vazbu na archiv, rozhodnutí vlastníka i potvrzení dokončení
jednoho případu na každé hlášení. Ve frontě nezbyla žádná položka ani
rozpracovaná úloha. Nevznikl postih ani schválení obsahu. Oba dočasné
kontrolní skripty byly po porovnání jejich obsahu odstraněny.

**Úklid 31. prosince 2026.** Po smazání M, S a O zůstal aktivní už jen A.
Po jeho smazání pod TestAdmin vrátil v 11:41 UTC [dotaz pro Expirované](../../functions/get_own_shouts.js)
každému ze čtyř autorů jeho příspěvek v sedmidenní historii pouze ke čtení.
Všechny čtyři Shouty měly stav `deleted`, ukončenou veřejnou dostupnost
a po jednom potvrzení [smazání autorem](../../functions/delete_shout.js).
U všech souhlasily vazby na původní archivy i [lhůty po ukončení veřejné dostupnosti](../../functions/content_lifecycle.js).

Obě rozhodnutí `noAction`, jejich potvrzení a tři audity čtení podkladů
zůstaly beze změny. U českého případu četli podklad moderátor a vlastník,
u německého pouze vlastník. Fronta byla prázdná, nezůstala žádná rozpracovaná
úloha a nevznikl postih ani schválení obsahu. Role všech čtyř účtů se nezměnily.

<a id="regional-warning-proposal"></a>

### Jeden případ pro MVP-17, 20 a 21

Vlastník schválil tento průchod pro [BL-147](../BACKLOG.md#bl-147).
[Výsledky v DEV](#regional-warning-dev-dec29) jsou uvedené níže.
[Vydání webu DEV](WEB_ENVIRONMENTS.md#staff-access-dev) je ověřené.
Souhlas zahrnoval jeden Shout, jedno hlášení
a jedno skutečné varování v `shoutout-dev-46c81`. Varování zůstane
v historii i po odstranění Shoutu. Předem ověřit účty, oprávnění,
výchozí historii a frontu. Použít jeden jedinečný kód případu a odlišné
syntetické texty pro hlášení, rozepsanou poznámku i důvod varování.

1. **Bright_Otter_182** vytvoří jeden běžný Shout na 48 hodin bez propagace.
   Ověřit jeho serverem uloženou oblast a shodu s oprávněním moderátora.
   Při neznámé nebo nepřidělené oblasti zastavit. Neměnit polohu ani role.
2. **TestBusiness** nahlásí právě tento Shout jednou. Před rozhodnutím
   ověřit jediný případ, autora a archivní vazbu.
3. **TestModerator** ověří v moderaci přidělenou oblast a otevře pouze
   určený případ v Hlášeních. Otevření podkladu se audituje.
   U volby „Bez postihu – obsah je v pořádku“ vyplní interní poznámku.
   Po přepnutí na „Udělit varování“ musí být důvod prázdný. Přepnutí
   zpět obnoví poznámku. Z druhé karty se odhlásí. V první musí zmizet dialog
   i poznámka a po přihlášení běžného účtu se nesmí vrátit. Poté se znovu
   přihlásí jako TestModerator, ověří účet a otevře stejný případ.
   Zvolí varování, zadá samostatný text pro příjemce a jednou uloží
   rozhodnutí. Žádné omezení ani zákaz.
4. **TestAdmin** v sekci Postihy ověří jediný odpovídající záznam. Serverově
   porovnat zdrojové hlášení, přístup k podkladu, rozhodnutí a důvod.
5. **Bright_Otter_182** v Profilu → Varování ověří vlastní důvod bez
   poznámky, textu hlášení či identity oznamovatele. Ve stejné přihlášené
   relaci přes klientské SDK ověřit znovu ze serveru povolenou vlastní
   kopii a odmítnutí interního `sanctions` s `permission-denied`.
   Čtení přes Admin SDK ani samotné zobrazení stránky tuto kontrolu nenahradí.
   Ve dvou kartách ověřit, že po odhlášení z druhé karty zmizí i otevřené
   varování v první a po přihlášení jiného účtu se nevrátí.

Při záměně účtu, viditelných starých údajích nebo nejasném výsledku
zastavit a ověřit skutečný stav. Žádný zápis slepě neopakovat. Po ověření
odstraní autor běžnou cestou pouze testovací Shout. Ověřit historii a archiv,
ponechat audit, varování a původní lhůty. Negativní test sousední oblasti
je místní. Tento průchod sám neuzavírá [všechny role a postihy](TESTING.md#moderace-a-administrace)
ani právní posouzení.

<a id="regional-warning-dev-dec29"></a>

### Varování v DEV 29. 12. 2026

**Před rozhodnutím.** V `shoutout-dev-46c81` se čtyři veřejné soubory
shodovaly se [sestavením `4bbd2c5`](WEB_ENVIRONMENTS.md#staff-access-dev).
Všechny čtyři testovací účty byly ověřené, fronta prázdná a autor bez postihu.
Bright_Otter_182 zveřejnil jediný běžný Shout `MVP varovani a95d96a`
na 48 hodin. TestBusiness jej jednou nahlásil. Server potvrdil autora,
obě operace, jeden otevřený případ a vazbu hlášení na archiv Shoutu.

**Oblast.** TestModerator měl přidělené CZ i CZ-42. Uživatel našel položku
pod CZ, pod CZ-42 se nezobrazila. Originál, archiv, hlášení i fronta obsahovaly
CZ bez kódu kraje. Fronta měla filtr pro CZ. Uložený název kraje sám
[neprokazuje ISO kód](../../functions/geography_provider.js).
[Oprávnění pro Česko](../../functions/remove_reported_private_reply.js) stačilo.
Tento průchod neověřil rozhodnutí na základě samotného CZ-42.

**Nález v rozhraní.** Detail zobrazil „Region není doplněný“ i při známé zemi.
V [archivním režimu](../../lib/src/moderation.dart) používá řádek Region
`details.shout`, který tato větev nastavuje na `null`. U zobrazení je třeba
rozlišit známou zemi a chybějící kraj. Kód aplikace ani rozsah oprávnění
se při testu neměnily.

**Rozhodnutí a historie.** Uživatel potvrdil přepnutí účtu ve dvou kartách
a průchod s oddělenou interní poznámkou a důvodem varování.
Po prvním otevření zůstalo jediné hlášení otevřené bez postihu.
Po návratu TestModerator uložil varování a TestAdmin je ověřil v Postizích.
Server ve 13:31 UTC potvrdil dva auditované přístupy moderátora k podkladu,
jedno vyřešené hlášení, jediný postih typu `warning` a shodu obou potvrzení
rozhodnutí. Případ byl z fronty odstraněn. Nevzniklo omezení tvorby ani zákaz.
Tím je doloženo [BL-147](../BACKLOG.md#bl-147).

<a id="warning-recipient-dev-dec29"></a>

#### Přístup příjemce k vlastnímu varování

V Chromu pod Bright_Otter_182 dne 29. 12. 2026 ve 13:34 UTC klient načetl
ze serveru jedno vlastní varování. Seznam i samostatné čtení v transakci
potvrdily přesně [pět polí](../reference/INTERNAL_MODERATION.md#varování)
a shodný důvod bez hlášení, totožnosti oznamovatele a interní poznámky.
Čtení odpovídajícího dokumentu `sanctions` ve stejné relaci server odmítl
stavem HTTP 403 a kódem `permission-denied`. Kontrola skončila výsledkem
`WARNING_OK count=1 fields=5 own=server internal=permission-denied`.
Šlo o [oprávnění klienta](../../firestore.rules) bez zápisu.

<a id="web-regression-complete-dec29"></a>

#### Přepnutí účtů, úklid a uzavření MVP-20

Uživatel potvrdil, že se v Profilu → Varování zobrazil pouze důvod
a popisek od moderace. Po odhlášení z druhé karty varování v první
kartě zmizelo. Po přihlášení TestBusiness se už neobjevilo.
Po návratu pod Bright_Otter_182 autor odstranil jediný testovací Shout
a ověřil, že je v Expirovaných pouze ke čtení.

Kontrola ve 13:38 UTC potvrdila jedno smazání autorem, stav `deleted`
u Shoutu i v archivním záznamu a ukončení veřejné platnosti.
Historie trvá sedm dní od odstranění, archiv dalších 60 dní.
Vazba na původní archiv, dva záznamy o čtení podkladu, rozhodnutí
i jediné varování zůstaly zachované. Případ zůstal uzavřený.

Tím jsou v [matici](#regression-evidence) doložené všechny čtyři části
MVP-20. K [běžnému účtu](#reset-expiry-dec29), [Business účtu](#business-inbox-result-dec28)
a [síťovým scénářům](#network-dec27) přibyla moderace. Na [nález v zobrazení
regionu a chybějící kód kraje](#regional-warning-dev-dec29) navazuje
[oprava v DEV a plán ověření](../plans/GEOGRAPHY_MVP_READINESS.md#report-region-dec29).
Další druhy postihů a právní posouzení mají vlastní kritéria.

**Spojení G-AUTH a B-FLOW.** [Průchod na webu DEV](#business-email-inbox-dec28)
spojil jednu čekající žádost a kontrolu na aktivním účtu.
[Čekající žádost i osobní reset](REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-c90-result)
už prošly před [opravou synchronizace](REGISTRATION_GUARD_DEV_2026-12-18.md#c90-client-dev-result).
Proto jsme nyní ověřili i nepřítomnost předčasných volání v čekajícím
stavu a [funkční feed po přepnutí účtu](#business-inbox-result-dec28).

[Přirozenou expiraci posledního odkazu](#reset-expiry-dec29)
jsme ověřili před zrušením žádosti.
[Přechod na vlastní doménu](../BACKLOG.md#bl-059) má samostatná kritéria.
Tento plán se nespouští při kontrole expirace Shoutů.

<a id="business-email-inbox-dec28"></a>

### Čekající žádost, obnova hesla a aktivní oznámení · 28. 12. 2026

Vlastník schválil v `shoutout-dev-46c81` jednu dočasnou Business
registraci s jednou pobočkou, jeden ověřovací e-mail a dvě žádosti
o obnovu hesla. Pro kontrolu oznámení může TestBusiness zveřejnit jeden
běžný Shout na 48 hodin a Bright_Otter_182 přidat jeden veřejný komentář.
Žadatele neschvalovat. Autoři odstraní komentář a Shout v aplikaci.
Vlastník zruší dočasnou registraci až po kontrole posledního odkazu.
Bez zásahu do rolí, postihů, nastavení Auth nebo retenčních lhůt.

**Před zahájením.** V [nasazené verzi `4006858`](WEB_ENVIRONMENTS.md#app-feedback-dev)
odpovídaly manifestu všechny kontrolované soubory včetně stránky
`/auth/action` (5/5). Testovací adresa byla v Auth volná. V DEV souhlasily
oba původní profily, aktivní pobočka Ústí a povolený příjem oznámení
o komentářích. Název nového testovacího Shoutu se dosud nevyskytoval.

**První registrace v Chromu.** Podání žádosti v 17:43:49 UTC a potvrzení
e-mailu v 17:44:46 UTC odpovídají údajům ve Firestore. V 17:56:36 UTC
byl v Auth ověřený kontakt a žádost měla stav `checking` s první pobočkou.
Nevznikla role ani Business nebo osobní profil. Uživatel viděl čekání na
ověření. Uživatel ověřil oba filtry jednotlivě v zachovaném záznamu.
Pro `getReadStatePage` i `getFeedPage` byl seznam prázdný. Při kontrole
v 18:05:02 UTC už Auth doložil přihlášení po ověření e-mailu a žádost
zůstala ve stavu `checking` bez přidělení role či vytvoření profilu.

**Návrat po ověření a změně hesla.** Při [průchodu 20. 12.](REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-c90-result)
proběhlo přihlášení k čekající firmě před [opravou synchronizace](REGISTRATION_GUARD_DEV_2026-12-18.md#c90-client-dev-result).
Při dnešní kontrole uživatel na webu `4006858` potvrdil čekání bez
požadavků na obě služby po novém přihlášení i po obnově hesla.
Přepínání viditelnosti hesla fungovalo. Opětovné otevření použitého
odkazu z pošty skončilo odmítnutím. V Auth je změna hesla v 18:04:26 UTC
a další přihlášení po ní. V 18:06:45 UTC žádost stále čekala bez role
a bez profilu. Opakování odkazu doplňuje verzi klienta k [BL-057](../BACKLOG.md#bl-057).
Přirozené vypršení dosud nepoužitého odkazu má vlastní podmínku [BL-058](../BACKLOG.md#bl-058).

<a id="business-inbox-result-dec28"></a>

#### Otevření aktivního komentáře z oznámení

**Přepnutí na schválenou firmu.** Pod TestBusiness se feed načetl.
Ve stejném okně se při filtru `getFeedPage` zobrazily tři odpovědi
HTTP 200 a úvodní požadavek `preflight` s HTTP 204. Filtr tedy při
aktivním účtu zachytil volání, která u čekající žádosti chyběla.
Tato kontrola sama neurčuje důvod počtu volání. V 18:11:58 UTC
vznikl jediný Shout `MVP Inbox 90a8`. Server v 18:13:22 UTC potvrdil
platnost 48 hodin, aktivní stav bez propagace, archivní vazbu,
nulový počet komentářů a nepřítomnost oznámení o komentáři.

**Oznámení.** Bright_Otter_182 přidal jeden veřejný komentář. Po návratu
na TestBusiness uživatel potvrdil, že v seznamu nebyl název ani úryvek
Shoutu. Po kliknutí se otevřel správný detail s komentářem a po návratu
zmizela tečka. Kontrola v 18:17:05 UTC doložila jeden komentář s vazbou
na archiv. Oznámení mělo správného autora události a odkazy na oba
dokumenty, počet událostí 1, čas vytvoření 18:15:09 UTC a čas přečtení
18:15:45 UTC. Neobsahovalo pole `targetTitle`, `text`, `body`,
`commentText` ani `targetText`.

**Úklid a výsledek B-FLOW.** Autoři odstranili nejdřív komentář a pak
Shout. Uživatel potvrdil historii pouze ke čtení. V 18:20:07 UTC chyběl původní dokument
komentáře, počítadlo bylo nulové a Shout měl stav `deleted`. Veřejná
platnost skončila, lhůta historie běžela a archiv Shoutu odpovídal
originálu. Přečtené oznámení zůstalo bez kopie obsahu. Kontrola doplňuje
[dřívější kroky Business účtu](../plans/BUSINESS_PILOT_COMPLETION.md#owner-deletion-complete)
a uzavírá Business část MVP-20 v DEV. Přirozená expirace odkazu pro
obnovu hesla patří samostatně do G-AUTH.

**Pozorování při úklidu.** Po kliknutí na smazání komentáře chyběla
odezva, dokud komentář nezmizel. [Komentář](../../lib/src/comments.dart)
používá `IconButton`. [Karta Shoutu](../../lib/src/shout_cards.dart) používá
[AsyncActionIconButton](../../lib/src/create_shout.dart), který při zapnuté
odezvě dočasně nahradí ikonu indikátorem a zablokuje další stisk.
[Klient mazání komentářů](../../lib/comment_deletion_gateway.dart) už sdílí
rozpracovaný požadavek při souběhu. Viditelnou odezvu řešit spolu s
[úpravou komentářů](MVP_FINAL_OPTIMIZATION.md#comment-writing). Aplikace se při testu neměnila.

<a id="reset-invalid-dec28"></a>

#### Neplatný a přirozeně expirovaný odkaz

**Rozlišení výsledků.** U každého doručeného odkazu zaznamenat pouze typ
obsluhy, čas a výsledek. [Firebase může stejnou chybou odmítnout neplatný,
použitý i expirovaný odkaz](https://firebase.google.com/docs/reference/rest/auth#section-verify-password-reset-code).
Proto poslední odkaz ponechat nepoužitý bez dalšího resetu, změny hesla
či zrušení účtu. Případné zobrazení formuláře znamená, že odkaz je ještě
platný. Heslo v tomto kroku neodesílat.

V izolovaném Chromu se stránka ShoutOutu `/auth/action` se syntetickým
neplatným kódem zastavila na bezpečnostním ověření. Konfigurace se
načetla, požadavek na ověření resetu neodešel. Pole pro nové heslo zůstalo
skryté a byl dostupný návrat. Tento pokus neprokazuje odmítnutí kódu
službou Auth ani výsledek [výchozí obsluhy odkazů DEV](../reference/PRODUCT_FLOWS.md).

**Chrome uživatele v DEV.** Při otevření stejného záměrně neplatného
odkazu na stránce ShoutOutu uživatel viděl hlášku o neplatnosti a tlačítko
pro návrat do aplikace. Tím je doložené chování [vlastní stránky](../../web/auth-action.html).
Skutečné e-maily v DEV nadále používají výchozí stránku Firebase.

**Druhý reset.** Uživatel potvrdil doručení nové žádosti v 19:08 SEČ
(18:08 UTC), po předchozí úspěšné změně hesla. Odkaz ponechal neotevřený.

<a id="reset-expiry-dec29"></a>

#### Vypršení odkazu a zrušení žádosti v DEV 29. 12. 2026

Uživatel poprvé otevřel odkaz z 28. 12. v 19:08 SEČ až následující den,
před zrušením registrace. Mezitím nevyžádal další odkaz ani nezměnil heslo.
Potvrdil, že stránka oznámila vypršení platnosti v angličtině. Tím je
ověřena [přirozená expirace](../BACKLOG.md#bl-058). Přesnou dobu
platnosti jsme neměřili.

**Úklid.** V 12:43 UTC byla žádost stále ve stavu `checking`. Po zrušení
uživatelem server evidoval `cancelled` ve 12:47:49 UTC a dokončenou
úlohu `registration-closed` ve 12:47:55 UTC. Čtecí kontrola potvrdila
odstranění účtu z Auth a absenci uživatelského i firemního profilu a role.
Zůstaly záznamy o zrušení a označení veřejného profilu jako smazaného.

**Jazyk.** Skutečné odkazy v [konfiguraci DEV](../reference/PRODUCT_FLOWS.md)
obsluhuje Firebase. [Klient](../../lib/auth_gate.dart) při odesílání
nepředává [jazyk aplikace do Firebase Auth](https://firebase.google.com/docs/auth/flutter/manage-users).
Z hlášky samotné nelze určit jazyk prohlížeče ani hodnotu `lang` v odkazu.
[Vlastní stránka](../../web/auth-action.html) tehdy měla české a anglické texty.
[Místní oprava pro deset jazyků](REGISTRATION_AUTH_COMPATIBILITY_2026-12-17.md#action-local-jan1)
zachovává přednost `lang` před jazykem prohlížeče. Při [přechodu na vlastní
doménu](../BACKLOG.md#bl-059) zkontrolovat shodu jazyka aplikace, e-mailu a stránky.

**MVP-20.** G-AUTH spolu s doloženými G-START, G-FEED a G-PRIVATE
uzavírá [regresi běžného účtu](#regression-evidence). Na ni navázalo
[ověření moderace](#web-regression-complete-dec29).

<a id="registration-autofill-dec28"></a>

#### Upozornění Chromu při registraci

V izolovaném Chromu 159 s Flutterem 3.44.8 jsme na
[skutečných formulářích bez Firebase](../../test/support/registration_autofill_web.dart)
zopakovali všechny čtyři typy upozornění. Zdroj formulářů souhlasil s
`4006858`. Při [místní kontrole](../../tools/run_registration_autofill.mjs)
jsme navíc v paměti zaznamenali typy upozornění a atributy vstupů při
průchodu klávesou Tab. Nepoužili jsme uložené účty ani přihlašovací údaje.

| Zjištění | Ověřené chování |
|---|---|
| Chybějící `id` a `name` | [IČO a název pobočky](../../lib/business_registration.dart) měly při zaměření `autocomplete=off` a oba identifikátory prázdné. |
| Duplicitní `id` | Flutter Web použil shodný typ automatického doplnění také jako `id` a `name`. Dvě [adresy](../../lib/address_autocomplete.dart) měly `street-address`, heslo a jeho potvrzení při osobní i Business registraci `new-password`. |
| Nestandardní `autocomplete` | U města se do HTML dostalo `addressCity`. Flutter 3.44.8 převádí `streetAddressLevel2` na [webovou hodnotu `address-level2`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/autocomplete). |
| `Intl.v8BreakIterator` | Projevilo se i na samotném přihlášení. V ověřeném sestavení volá Flutter kód pro dělení textu na řádcích 168877–168879 souboru `main.dart.js` konstruktor přes řádek 7884. |

Všech pět heslových polí prošlo psaním, přepínáním viditelnosti,
změnou šířky a kontrolou zachování textu a kurzoru. Při průchodu přes
Tab se neobjevila výjimka. Skutečné doplnění uložené adresy nebo hesla
správcem hesel zůstává neověřené. Počet hlášených prvků neurčuje počet
samostatných závad. V rámci tohoto průchodu se vstupy ani SDK nemění.

<a id="notification-dec28"></a>

### Výsledek v Chromu 28. 12. 2026

Uživatel prošel v jednom anonymním okně na počítači [web DEV ze zdroje
`3f3d027`](WEB_ENVIRONMENTS.md#notifications-dev). Zkoušel dříve přečtené položky.

| Účet | Pozorování |
|---|---|
| TestBusiness | U komentáře viděl jméno, druh události a čas bez názvu nebo úryvku Shoutu. Po kliknutí se neotevřel detail ani se neukázala hláška. Čtyři přečtená oznámení odkazovala na tři různé Shouty. V kolekci `shouts` už chyběly všechny tři dokumenty. |
| TestModerator | Fronta byla prázdná. Filtr země `CZ` a návrat na Celý svět fungovaly. V nabídce chyběly Neveřejný archiv i Business ověření. |
| TestAdmin | Obě položky v nabídce byly dostupné. Fronta neobsahovala žádná otevřená hlášení. Archiv se neotevíral. |
| Bright_Otter_182 | Po změně účtu zmizel přístup k moderaci i oznámením předchozího účtu. U existujícího neaktivního Shoutu se po kliknutí objevila zpráva o nedostupnosti. |

**Místní reprodukce před opravou.** V izolovaném Chromu s FlutterFire,
Firebase JS SDK 12.19.0 a pravidly DEV v emulátoru prošlo čtení vlastního
aktivního i expirovaného Shoutu. [Model](../../lib/src/shout_model.dart)
označil expirovaný jako nedostupný. U chybějícího a cizího expirovaného
Shoutu skončilo čtení v transakci chybou `permission-denied`. Webová knihovna
ji předala jako `Error` z JavaScriptu. [Klient](../../lib/src/profile_support.dart)
zachytával jen `FirebaseException`, takže se hláška nezobrazila. Původní
[test karty](../../test/notification_privacy_test.dart) kontroloval pouze
vyvolání akce po kliknutí.

**Místní ověření opravy.** Klient uchová kód výjimky ještě před návratem
z transakce. Zamítnutou transakci ukončí bez dalšího čtení. Chybějící
a nepřístupný cíl mají stejnou hlášku. Technická chyba vyzve k opakování.
Po změně účtu nebo ukončení obrazovky se opožděná chyba nezobrazí.
Prošla cílená analýza a 34 testů včetně [12 zkoušek otevření](../../test/notification_target_test.dart),
karet a kontroly překladů. V izolovaném Chromu nad emulátorem se po
klepnutí na skutečnou dlaždici zobrazila hláška u chybějícího Shoutu
i u vlastního a cizího expirovaného Shoutu. U aktivního proběhlo předání
správného ID do detailu. Po doplnění konfigurace pomocného sestavení
a místního přihlášení se v samostatných profilech Chromu s emulátory
Auth a Firestore potvrdily všechny čtyři případy včetně vykreslení nadpisu
a textu aktivního Shoutu. Při přerušení spojení s emulátorem po načtení
seznamu se zobrazilo „Shout se nepodařilo otevřít. Zkus to znovu.“

**Potvrzení na DEV.** Na [opraveném webu DEV](WEB_ENVIRONMENTS.md#notification-target-dev)
uživatel pod TestBusiness potvrdil zobrazení zprávy o nedostupném Shoutu.
Při rychlém klikání se hlášky řadily za sebe a barvy neodpovídaly motivu.
[Odkaz na aktivní detail](#business-inbox-result-dec28) jsme později
ověřili na novém komentáři. Bez živého ověření zůstávají regionální
rozhodnutí a porovnání interní poznámky s varováním příjemce.

<a id="feedback-dec28"></a>

### Společné spodní hlášky 28. 12. 2026

Místní zkouška v obou motivech použila deset klepnutí po 40 ms na jednu
položku před dokončením čtení. Před změnou vzniklo deset pokusů o načtení
a deset hlášek za sebou. Po změně vznikl jeden pokus a jedna hláška
v barvách aktuálního motivu. Výsledek platí pro překrývající se pokusy
u stejné položky. Po dokončení lze čtení opakovat.

[Společná pravidla](../reference/ARCHITECTURE.md#app-feedback) platí
i mimo oznámení. Místní testy pokryly výměnu zpráv, změnu motivu za běhu,
akce, zavření, klávesnici a obnovení měření přečtení. U oznámení také
změnu účtu, opětovné vykreslení položky, střídání A → B → A během čtení
a opožděnou odpověď po odchodu. Kontrola vzhledu a opakování byla automatická.

Místně prošla analýza šesti souborů a 67 cílených testů v repozitáři
spolu se dvěma zkouškami opakovaného klepnutí v obou motivech.
Přímé `flutter test --platform chrome` se zastavilo při načítání.
V samostatném webovém sestavení s umělým oznámením prošla v izolovaném
Chromu při 390 × 844 stejná série deseti klepnutí. Kontrola ověřila jeden
pokus, text zprávy, barvu pozadí i textu v obou motivech při změně za běhu
a prázdnou plochu po uplynutí času. Aplikace se při zkoušce nepřipojila
k Firebase. Po [vydání na web DEV](WEB_ENVIRONMENTS.md#app-feedback-dev)
byla ověřena shoda sestavení a načtení přihlášení v obou motivech.
Klepnutí pod přihlášeným účtem se po tomto vydání neopakovalo.

<a id="combined-dev-check"></a>

### Pořadí bez opakovaných přihlášení 21. 12.

U DEV webu před kontrolou souhlasily součty `index.html`, `main.dart.js`
a `app-config.json` s vydáním `fcc3720`. Zaznamenat zvlášť pozorovaný
výsledek, případnou chybu a nedostupné kroky. Tato příprava nedokládá
ruční akceptaci. Pro body níže stačí čtyři přihlášení.

| Zařízení a účet | Spojené kontroly |
|---|---|
| Telefon, TestBusiness | 2 + 3. [Mobilní výsledek](#inline-errors). V prázdném poli přezdívky zkusit `x` a jednou Uložit. [Místní validace](../../lib/src/profile_settings.dart) zastaví požadavek před zápisem. Zkontrolovat zprávu nad ztmavením a oznámení čtečkou. Při `xx` hláška o délce zůstane, při `xxx` zmizí. Zrušit bez uložení platného jména. Při čekající změně nebo časovém zámku přeskočit. |
| Počítač, TestModerator | 5. Zkontrolovat vstup a navigaci bez rozhodnutí. |
| Stejný prohlížeč, TestAdmin | Dokončit 5 a spojit s 1 + 3. Stejnou návštěvu využít pro Tab a Shift+Tab v českém i francouzském dialogu. |
| Stejný prohlížeč, Bright_Otter_182 | 4 + 6 + 7. Při přechodu z administrace zkontrolovat, že nezůstal přístup k předchozím údajům. Dialog hlášení jen otevřít a zrušit. Simulaci výpadku ponechat na konec a vrátit online. |

Kontrolu existující soukromé odpovědi a cizího profilu provést jen při
dostupném obsahu. Nevytvářet kvůli nim zprávu ani Shout. Samostatný časovaný
audit registrací a doručení e-mailu se v tomto bloku nezapínají.

### Podrobnosti kroků

Spustit až po skutečném DEV rolloutu této opravy. Zapsat zařízení/prohlížeč,
verzi webu, přesnou přezdívku/roli a výsledek jednotlivých ID. Při chybě
zastavit danou větev a uvést první problém. Není potřeba konzole ani tokeny.

1. **Desktop / TestAdmin:** v existujícím profilu TestBusiness otevřít opravu
   oficiálních údajů. Nic neukládat. Při větším písmu projít čtyři vstupy přes
   Tab/Shift-Tab, ověřit plné názvy a zavřít Escape. Totéž krátce ve francouzštině;
   změna jazyka nesmí změnit obsah či rozhodnutí. Zpět do původního jazyka.
2. **Telefon / TestBusiness:** světlý/tmavý a systémový motiv, velké písmo,
   otevřená klávesnice a posouvání; zkontrolovat Profil, Nastavení, hlavní feed
   a existující soukromou odpověď, pokud je dostupná. Prázdný obsah není chyba.
   V Nastavení má zůstat dosah; v hlavním feedu řazení/kategorie.
3. **Klávesnice / skutečná čtečka:** bez ukládání projít názvy vstupů a akcí;
   plný název patří ke správnému poli, zamčené akce se nehlásí jako aktivní,
   dialog se dá opustit. Zapsat použitou čtečku; neprovedené čtení neoznačit za úspěch.
4. **Běžný účet / Bright_Otter_182:** návrat po přepnutí účtu a skrytí/vrácení
   karty. Při pomalé/offline síti nevyhodnotit chybu jako úspěšné načtení,
   po návratu online ověřit čitelné obnovení. Žádné publikování, reakce ani
   odstraňování testovacího obsahu; již přijaté piloty se neopakují.
5. **TestModerator → TestAdmin:** pouze dostupnost příslušných částí a navigace
   ve frontě. Nevyřizovat původní hlášení, nedávat postihy, neměnit role ani nároky.
   Adminská přístupnost není náhradou za konkrétní regionální rozhodnutí.
6. Po [opravě hlášení účtů](SECURITY_WRITE_REVIEW_2026-12-14.md#local-result)
   otevřít u existujícího cizího profilu „Nahlásit účet“. Ověřit čitelný dialog,
   pole důvodu, klávesnici a zavření přes Zrušit. **Nic neodesílat**; nevytvářet
   nové hlášení ani záměrnou chybovou smyčku. Zapisující limity ověřuje emulátor.
7. Obnovit vlastní původní preference a připojení **online / No throttling**;
   nechat vypnuté blokování požadavků a vrátit případné Sensors na No override.

Tento původní blok měl omezený rozsah. Pozdější průchody s vlastními
testovacími daty dokládá [matice výsledků](#regression-evidence).
Zapisující síťový scénář patří do závěrečné regrese před vydáním.

## Evidence a stav

Místně prošla celá klientská sada828/828 a finální cílené4/4 testy včetně
240 variant a sémantických aktivních/neaktivních stavů polí. Analýza je bez
nálezů, formát310 souborů beze změny. Statický audit180 souborů má822 pevných
odkazů/794 sdílených/490 doplňkových klíčů a0 chyb;58 dynamických odkazů
zůstává výslovnou revizní hranicí. Francouzské světlé/tmavé náhledy potvrzují
celé zalomené popisky i s velkým písmem a klávesnicí.

První klávesnicový harness předpokládal, že vypnuté tlačítko zachová fokus,
a nedisponoval včas SemanticsHandle. Test nyní prochází skutečnou Tab navigaci
na znovu aktivní retry a používá řádný cleanup; produktové chování se kvůli
těmto testovacím předpokladům neměnilo. Původní validační/Business testy prošly
v celkové klientské sadě. Čtecí diagnostika ani paměťové transporty nevytvářejí
živé Firestore/Auth záznamy.

První úplné CI49170905267 nad ef4cb97 zastavil nový rastrový test kontrastu
(827/828). Linux u krátkého anglického „Save“ vybral dva odstíny vyhlazeného
okraje/podkladu místo skutečného tmavého písma. Místní raster tento nález neměl.
Regrese nyní počítá poměr ze skutečných vykreslených textových stylů a jejich
Material podkladů, včetně alpha a elevation tint; požaduje nejméně4,5:1,
ověřuje i vstupy a nevypnuté akce a nezávisí na histogramu antialiasingu.
Kontroly sémantiky,48px ploch a všech240 variant zůstaly; cílené4/4 testy
znovu prošly. Produktové barvy ani chování se kvůli měření nemění.
Původní neúspěšné CI nebylo podkladem pro nasazení; následovalo nové úplné CI.

Lokální diagnostika je v `build/mvp-web-regression/`, trvalé regresní výstupy
v `build/web-regression/`. Stav implementace, lokálních testů, přesného úplného CI,
nasazení a ručního výsledku se zapisuje odděleně. Váhy ani počet milníků se nemění.
[Společná kontrola](#manual-dec22) uzavřela `accessibility-audit` a
`web-layout-accept`. Čtyři části `regression-*` mají samostatná kritéria.

<a id="dev-result"></a>

## Skutečný DEV výsledek

Zdroj **a1e9f49d4c032d938b8daaf597798bce77933db5**, [úplné CI49172092278](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49172092278) **success**.
Celých 828 klientských testů včetně nové 240variantní regrese, analýza,
formát, prohlížečové/serverové/emulátorové sady i webový build prošly.
Předchozí neúspěšný rastrový test je zachovaný výše; nebyl použit k nasazení.

Nasazený pouze projekt/site **shoutout-dev-46c81**, Hosting **a53e2f54cf44548c**.
Čtecí ověření **13. 12. 2026 ve 23:59 SEČ** (doklad 2026-12-13T22:59:15.773Z):
všech 68 veřejných souborů web.app a 4 základní soubory firebaseapp.com mají
HTTP 200 a shodný SHA-256 s release artefaktem. Release konfigurace je shodná
s předchozím c55d3ac. Všech 38 Functions,
Firestore/Storage Rules, oba joby a jejich prostředky/přepínače jsou zachované;
backend zůstává c51fe72. Žádné nové Auth nebo obsahové fixture a žádné datové
zápisy. Kontrola gate/public-proof sama měla0 cloudových/Auth zápisů;
Hosting release je jedinou provedenou externí změnou.

Předchozí Hosting **d7c53bb92540969c** a čistý c55d3ac/úplné CI49142775288
jsou kompatibilní návrat; artefakt i konfigurace jsou zachované místně.
Návrat v tomto úseku nebyl živě přehráván. Doklady:
`build/mvp-web-regression/rollout-gate.json`, `public-proof.json`,
`build/environments/dev.manifest.json` a release/deploy logy.

Výsledek [společného ručního bloku](#manual-dec22) je veden odděleně.
Neprovedené e-mailové scénáře, další role, síťové testy se zápisem
a produkční akceptace zůstávají otevřené.
