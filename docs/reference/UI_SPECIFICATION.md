# Specifikace obrazovek a navigace

## Schválené směry příští revize UI

[Původní návrh feedu](../plans/feed/FEED_READ_REFRESH_PLAN.md) je historický
podklad. [V DEV už prošly](../plans/feed/B4_DEV_ROLLOUT.md#feed-final-acceptance-complete)
stabilní relace, ruční obnova s indikátorem novinek a přednost nepřečtených
pouze v řazení **Nejblíž**. Zkrácený text karty se sám nepočítá jako přečtení.

Následující směry kombinují současné chování a návrhy další revize.

- Autor komentáře je klikací přes avatar i přezdívku a otevře veřejný profil.
- Veřejné flairy `Business`, `Moderátor`, `Admin` a `Owner` jsou malé
  obdélníkové štítky za jménem. Business autor Shoutu má současně `Business` a
  `Autor`; dlouhé jméno se před štítky zkrátí výpustkou.
- [Interaktivní průvodce](../../lib/interactive_tutorial.dart) nad skutečným
  rozhraním s možností přeskočení je v kódu za vypnutou volbou.
- Revize Shout karty zachová avatar, zvětší jméno, pod něj kompaktně umístí
  vzdálenost, vložení a expiraci a zachová snadno dostupné uložení.
- Nadpis se ověří proti skutečné šířce. Text ve feedu má nejvýše tři řádky a
  výpustku. Detail zapíná plné zobrazení nadpisu i textu. A0 prošla v DEV,
  dvojnásobné písmo ověřily místní testy. Kategorie mohou být menší při zachování
  čitelnosti a dotykové plochy.
- Like/dislike zůstávají; je nutné ověřit práh skrytí a možnost vědomě rozbalit
  Shout skrytý kvůli negativním reakcím.

Popis obrazovek níže odpovídá [vývojovému webu](../PROJECT_STATUS.md#posledni-overene-nasazeni).
Přesné barvy, fonty, logo a assety jsou v [designu](../../design/README.md)
a `design/brand-tokens.json`. Podmínky jednotlivých akcí jsou v
[produktových tocích](PRODUCT_FLOWS.md).

## Globální rámec

- Aplikace je Material 3, podporuje light/dark/system a deset jazyků
  (cs/en/de/pl/sk/uk/vi/it/fr/eo). Výběr je dostupný již při přihlášení;
  výslovná volba zařízení přežije restart a odhlášení a má přednost před
  výchozím jazykem profilu. [Kontrakt a ověření](../operations/LANGUAGE_EXPANSION_2026-11-30.md).
- Android je portrait. Webový obsah je centrovaný a má maximum 840 px; okolí
  vyplňuje barva pozadí. Dialogy a formuláře mají užší stabilní šířku a při
  otevření našeptávače adres nesmějí měnit rozměr.
- Hlavní značkové záhlaví používá tyrkysový gradient, transparentní znak a
  Urbanist Medium pro logotyp. Hlavní karty sdílejí velmi jemný watermark v
  pozadí, nikoli uvnitř obsahových karet.
- Primární akce je `FilledButton`, sekundární `OutlinedButton` nebo
  `TextButton`; destruktivní akce vždy vyžaduje potvrzení.
- Asynchronní obrazovka musí rozlišit načítání, prázdný stav, chybu a obsah.
  Neúspěšný formulář zachovává už vyplněné hodnoty.
- Při startu, vstupu do moderace a prvním načtení hlavního obsahu se zobrazuje
  [logo ShoutOut](../operations/WEB_REGRESSION_2026-12-13.md#loading-logo-dev).
  Při omezení pohybu je statické. Běžné načítání při startu neukazuje
  tlačítko odhlášení. Obnova zobrazeného feedu má malý ukazatel přímo v tlačítku.
- Zvoneček otevírá centrum oznámení a badge ukazuje počet nepřečtených.

## Vstupní tok

### Přihlášení a běžná registrace

Jedna značková obrazovka přepíná režim Přihlásit/Registrovat. Formulář je
vertikální: e-mail, heslo s ikonou zobrazení, při registraci potvrzení hesla,
hlavní tlačítko a textové přepnutí režimu. Přihlášení nabízí **Zapomenuté
heslo?**; registrace odkaz na samostatný Business formulář. Chyba se zobrazí u
formuláře s lokalizovanou, bezpečnou zprávou.

### Ověření e-mailu

Centrální karta ukazuje cílovou adresu a čtyři akce **Už jsem e-mail ověřil/a**,
**Poslat ověřovací e-mail znovu**, **Zrušit registraci a začít znovu**
a **Odhlásit se**. Kontrola obnoví Firebase
uživatele i token; neověřený účet nepokračuje.

### Právní souhlas a profil

Právní brána zobrazí podmínky, ochranu soukromí, pravidla komunity a potvrzení
věku. Bez přijetí zůstává dostupné odhlášení a smazání vlastního účtu.
Následuje volba přezdívky (3–24 znaků), avatara, dvou barev a směru pozadí.
[Server](../operations/NICKNAME_GUARD_INTEGRATION.md#dev-pilot) při uložení
atomicky rezervuje přezdívku a vytvoří oba profily.

### Úvodní nápověda

Po dokončení profilu se při současném nastavení [vstupní brány](../../lib/auth_gate.dart)
automatický průvodce neotevírá. Původní stránkovaná nápověda v kódu
zůstává. Uživatel může kdykoli otevřít témata v **Profil → Nápověda**.

### Business registrace

První obrazovka ověření e-mailu používá stejnou vystředěnou kartu,
maximální šířku 480 px, vnitřní odsazení a značkovou barvu ikony jako
navazující obrazovka čekající Business žádosti. Na malé výšce je karta
scrollovatelná a nesmí se rozpadnout ani přetéct.

Samostatná scrollovatelná stránka zachovává značkový styl registrace. Pořadí:

1. země z celosvětového country pickeru;
2. registrační číslo, oficiální název, fakturační ulice/adresa, město a PSČ;
3. oddělený blok **Pobočka/provozovna** s veřejným názvem a Geoapify adresou;
4. kontaktní/přihlašovací e-mail, heslo a potvrzení;
5. hlavní registrační tlačítko;
6. text „V případě potíží kontaktujte podporu“ s kontaktní adresou.

Pro pobočku je povinný výběr návrhu Geoapify. Může jít i o celé město jako
oblast působnosti. Dialog nemění šířku podle délky návrhů.

Po odeslání následuje ověření e-mailu a stavová karta čekající žádosti.
Nabízí kontrolu stavu, podporu, odhlášení a zrušení registrace. Po schválení
a ověření role 2 a aktivního profilu pokračuje uživatel do nastavení profilu.
Při zamítnutí vidí důvod a může opravit předvyplněnou žádost a znovu ji podat.
Při pozastavení účtu zůstává přístup k profilu a navigaci. Upozornění
**Účet pozastaven** zpřístupní důvod přes **Detail** a účet do reaktivace
nemůže nově publikovat ani propagovat. [Ověřený tok](../MVP_SERVER_PLAN.md#moderation-business-dev-results).

## Hlavní aplikace

Spodní `NavigationBar` je vždy ve stejném pořadí:

1. megafon **Shouty**;
2. vlaječka **Sledované**;
3. megafon **Mé shouty**;
4. osoba **Profil**.

Přepnutí karty zachovává filtry feedu i vnitřní stav obrazovek po dobu relace.
Plovoucí tlačítko **Přidat shout** je pouze na první kartě.

### Shouty

Pod záhlavím se značkou a zvonečkem jsou dvě volby. Řazení nabízí **Nejblíž**,
**Top**, **Končící** a **Sledované**. Kategorie nabízí všechny nebo jednu
vybranou kategorii. Maximální vzdálenost se upravuje v [Systému](#systém).

Prostorový feed vyžaduje polohu. Bez použitelné polohy zobrazí vysvětlení
a možnost opakování. V seznamu se načítají další stránky. Pouze **Nejblíž**
odděluje již přečtené Shouty. Plovoucí obnova upozorní na novinky bez
samovolného přesunu seznamu. [Chování feedu](PRODUCT_FLOWS.md#feed-a-řazení).

### Společná Shout karta

Karta ve feedu, Sledovaných, Mých Shoutech a veřejném profilu má stejnou
funkčnost a vzhled:

- aktuální avatar, klikací přezdívku/Business název, vzdálenost, datum a
  zbývající platnost;
- vlaječku vpravo;
- nadpis, text a jeden/dva category chips;
- řádek like, dislike a komentáře se souhrnnými počty.

Kliknutí mimo přímá tlačítka otevře detail. Tlačítka musí realtime zobrazit
nový stav bez zavření detailu nebo profilu. Smazaný/automaticky skrytý obsah
zobrazuje odpovídající stav místo původního textu.

### Nový Shout

[Formulář](../../lib/src/create_shout.dart) používá v DEV toto pořadí.

1. **Nadpis** do 60 znaků a **Text** do 220 znaků.
2. **Kategorie**, jedna nebo dvě volby.
3. Pouze Business má **Vybrat pobočku**. Jediná dostupná pobočka se vybere sama.
4. Pouze Business má sbalenou kartu **Propagační funkce**. Bez aktivního
   prémia vybrané pobočky, při načítání nebo chybě je šedá a nelze ji otevřít.
5. Souhrn platnosti a tlačítko **Publikovat** se stavem **Publikuji…**.

Základ je pevně 48 hodin. Po rozbalení prémiové karty lze zvolit
**Publikovat déle než 48 hodin** na celé 3–7 dní a nezávisle
**Propagovat Shout** pro společné zvýraznění ve feedu a zařazení do carouselu.
Sbalení volby zachová. Změna pobočky je vynuluje a ověří nový nárok.
[Prémium po pobočkách](../plans/BUSINESS_BRANCH_PREMIUM.md#branch-pilot-complete)
a [oddělené publikační limity](../plans/BUSINESS_BRANCH_PUBLICATION_LIMITS.md#functional-pilot-complete)
mají dokončené piloty v DEV.

Při odmítnutí kvůli limitu se zobrazí příslušná zpráva a formulář zůstane
vyplněný. Po úspěchu se zavře a vlastní Shout se objeví pod **Právě
publikováno** bez ruční obnovy.

**Historický režim.** Samostatné volby **Zvýraznit Shout**, **Propagační
okénko** a **Na více než 24 hodin** s voličem hodin/minut patří k
[původnímu režimu](../plans/BUSINESS_PREMIUM_48H.md).

### Detail Shoutu

Horní část opakuje plně interaktivní kartu. Pod ní jsou veřejné komentáře,
editor nového komentáře a kontextové akce odpovědět veřejně/soukromě, nahlásit,
blokovat nebo podle vlastnictví/role smazat. Odpověď na komentář jasně zobrazuje
cílovou přezdívku. Soukromé odpovědi rozlišuje tyrkysové pozadí přizpůsobené
motivu. Vidí je jen účastníci a veřejný čítač komentářů se nezmění.
[Výsledek ruční kontroly](../operations/WEB_REGRESSION_2026-12-13.md#manual-dec22).

### Veřejný profil

Kliknutí na autora otevře větší modal/bottom sheet: avatar, přezdívku, tlačítko
Follow nebo Sledováno, overflow menu **Blokovat** a **Nahlásit**, a sekci
**Aktivní Shouty**. Každý Shout je standardní plně klikací karta. Vlastní profil
nenabízí Follow, blokaci ani hlášení.

### Sledované

Tyrkysové záhlaví s ikonou vlaječky a názvem **Sledované** obsahuje segmenty:

- **Shouty** – aktivní položky označené vlaječkou;
- **Profily** – seznam sledovaných identit, po rozkliknutí jejich aktivní Shouty.

Expirace cizí uložený Shout z aktivního seznamu odstraní. Segmentace nezmění
stav karty Mé Shouty.

### Mé shouty

Obrazovka má vlastní záhlaví a tři segmenty.

- **Aktivní** – vlastní živé Shouty.
- **Expirované** – vlastní Shouty pouze ke čtení po sedm dní od expirace nebo
  dřívějšího ručního odstranění.
- **Komentáře** – [stránkovaný seznam](../../lib/src/saved.dart) vlastních
  komentářů s odkazem na původní Shout.

Vlastník může smazat vlastní aktivní Shout. [Další uchování obsahu](PRODUCT_FLOWS.md#smazání-a-retence)
je oddělené od dostupnosti v tomto seznamu.

## Profil a nastavení

Záhlaví profilu ukazuje velký avatar, přezdívku a řádek **Členem od …**.
[Dlaždice](../../lib/src/profile.dart) se skládají běžně do tří sloupců,
při zvětšení písma nad 1,3násobek do dvou. Pořadí akcí zůstává zachované.

- **Upravit profil** – avatar, přezdívka, heslo a smazání účtu.
- **Nápověda** – seznam rozšířených témat otevíraných ve vyskakovacích oknech.
- **Nahlásit chybu** – textové hlášení s volitelným obrázkem JPG, PNG nebo WebP do 2 MiB.
- **Varování** – historie upozornění a postihů.
- **Právní info** – právní dokumenty a informace.
- **Systém** – jazyk, vzdálenost příspěvků, Notifikace a Vzhled aplikace.
- **Business** – pouze role 2.
- **Moderace** – pouze role 3–6, na webu vede také do `/admin`.
- **Odhlásit se** – ukončení relace.

### Upravit profil

Obsahuje samostatné řádky **Změnit avatar**, **Změnit přezdívku**, **Změnit
heslo** a **Smazat účet**. Po první změně přezdívky platí 30denní odstup.
Chyba formátu nebo kolize se zobrazí uvnitř dialogu červeně, nad ztmavením
pozadí. [Mobilní kontrola](../operations/WEB_REGRESSION_2026-12-13.md#manual-dec22)
zahrnula otevřenou klávesnici i VoiceOver. Smazání vysvětlí skrytí obsahu
a 60denní retenci.

### Systém

- [Výběr jazyka](../../lib/app_locale.dart) nabízí CS, EN, DE, PL, SK, UK,
  VI, IT, FR a EO. UK označuje ukrajinštinu.
- [Maximální vzdálenost příspěvků](../../lib/feed_distance.dart) nabízí 1, 3,
  5, 10, 20 a 50 km. Výchozí je 50 km. Nastavení se ukládá k účtu a platí
  i při prázdném feedu.
- Notifikace nabízí přepínače Odpovědi, Reakce, Soukromé odpovědi, Shouty
  sledovaných a Shouty v okolí. Poslední dvě čekají na backend.
- Vzhled vybírá Podle systému, Světlý nebo Tmavý a ukládá volbu do profilu.

### Shout Flight v Nápovědě

Poslední karta **Shout Flight** uvnitř dlaždice **Nápověda** otevře offline
minihru. Nemá vysvětlující popisek, aby uživatel její význam objevil sám.
Hráč klepnutím, mezerníkem nebo šipkou nahoru nadzvedává a
roztáčí megafon aplikace; každý vstup obnoví stejný předvídatelný vzestup a bez
klepání rotace zpomaluje. Tematické mrakodrapy
mohou stát zdola, viset shora nebo vytvořit různě obtížný průlet a používají
několik variant střech, fasád, oken a antén. Velké skóre
roste podle času letu a za překážku přičte bonus podle velikosti mezery.

Pocit letu podporují dvě různě rychlé vrstvy nepravidelné, plynule navazující
městské siluety a pomalejší mraky. Pozadí je procedurální, nepoužívá externí
obrázky a není součástí kolizí.

Pohyb a skóre používají skutečný počet uplynulých intervalů herní smyčky, takže
rychlost zůstává srovnatelná i při nižší snímkové frekvenci telefonu. Delší skok
po návratu aplikace z pozadí je omezený, aby nezpůsobil okamžitý náraz.

Po nárazu první kliknutí nebo stisk klávesy pouze opustí výsledek a vrátí
úvodní kartu **Klepni pro vzlet**. Nový pokus začne až dalším samostatným vstupem,
aby doznívající klikání nemohlo nechtěně spustit hru.

Grafika používá pouze odstíny aktuálního motivu. Hra nevyžaduje síť, další
oprávnění ani serverové služby. Osobní maximum se trvale ukládá jen lokálně v
zařízení, načte se i po zavření a opětovném otevření hry a nový rekord zobrazí
gratulaci; výsledek neovlivňuje účet ani karmu.

[Hudba na pozadí](../../lib/flight_music.dart) se přehrává ve smyčce.
Tlačítko reproduktoru ji ztlumí nebo znovu zapne.

### Business

[Dlaždice pro roli 2](../../lib/src/business.dart) nabízí tři oblasti.

- **Business profil** obsahuje veřejný název, oficiální a fakturační údaje.
  Oprava oficiální identity je vyhrazena [administrátorovi a ownerovi](BUSINESS_VERIFICATION.md).
- **Pobočky** obsahují seznam provozoven a editor s názvem, místem vybraným
  z Geoapify, aktivním stavem a akcemi uložení a odstranění.
- **Propagace** zobrazuje historii použitých prémiových funkcí.

Tokenová sekce byla odstraněna. Nákupy, faktury ani prázdné statistiky se
nezobrazují. [Platby a fakturace](../plans/roadmap/BUSINESS_MONETIZATION.md)
jsou plánované po MVP.

[Vlastní logo prošlo pilotem v DEV](../plans/BUSINESS_LOGO_RUNTIME_READINESS.md#dev-pilot-complete).
Business jej může používat i bez prémia. [Editor](../../lib/business_logo_editor.dart)
přijímá JPG, PNG nebo WebP do 10 MiB a nejméně 512 × 512 px.
Umožňuje posun a přiblížení ve čtvercovém
výřezu bez deformace původního poměru stran. Kruhová bezpečná zóna je vždy
vykreslená nad obrázkem a oblast určená k zahození je ztmavená. Editor vytvoří
nový PNG 512 × 512 px bez původních
metadat. Web nejprve dekóduje běžný vstup přímo ve Flutteru; pouze pokud přímé
načtení selže, překreslí jej přes nativní obrazový dekodér prohlížeče do čistého
PNG. Vložená nepovinná metadata tak nejsou překážkou a browserový převod není
společným bodem selhání všech obrázků. [Úprava avatara](../../lib/src/profile.dart)
nabízí tlačítko **Nahrát vlastní logo** pouze roli Business. Tlačítko spustí
výběr a editor. Oprávnění k uložení kontroluje také [server](../../functions/business_logo.js). Akce
**Použít výřez** pouze vrátí nový kruhový náhled do karty změny avatara; profil,
Storage ani Firestore ještě nemění. Teprve **Uložit** předá výsledek
[přes serverovou bránu](../../lib/business_logo_gateway.dart) k uložení do Storage,
atomické změně obou profilů a následnému úklidu předchozí verze.
Zavření karty bez uložení rozpracované logo zahodí a původní avatar zachová.
Pokud profil už vlastní logo používá, karta změny avatara ho zobrazí jako úvodní
náhled namísto dříve uloženého záložního systémového avatara. Náhled se přepne
až po výběru jiného avatara nebo jeho barevného stylu; samotné otevření a uložení
beze změny aktivní logo nedeaktivuje.
Logo nahrazuje systémový avatar na profilech, Shoutech, komentářích a odpovědích.
Při načítání nastaveného loga zůstává neutrální plocha bez původního avatara.
Systémový výběr souboru používá oficiální multiplatformní Flutter rozhraní
`file_selector`; případné selhání otevření dialogu zobrazí lokalizovanou chybu.
Výběr kteréhokoli vestavěného avatara vlastní Business logo deaktivuje v soukromém
i veřejném profilu a následně odstraní jeho soubor ze Storage.

Volba **Propagovat Shout** v [novém Shoutu](#nový-shout) využije jedno
ze dvou míst společných firmě. Okénko obsahuje avatar účtu, nadpis a
vzdálenost od pobočky. Klepnutí otevře detail. Carousel v horní části feedu
rotuje po 6 sekundách a lze ho posouvat do stran. Respektuje osobní
vzdálenost, nejvýše 20 km. Není-li co zobrazit, nezabírá místo.

## Centrum oznámení

Seznam je řazený nejnovější aktualizací, maximum 50. Nepřečtená karta má
zvýrazněné pozadí a tečku, text složený z typu, posledního aktéra, počtu a
zkráceného názvu cíle, plus lokalizované datum/čas. Obrazovka nabízí označení
všech jako přečtené. Kliknutí označí položku a otevře živý detail; nedostupný cíl
zobrazí hlášku bez pádu nebo prázdné navigace.

## Moderátorský pracovní prostor

Webová trasa `/#/admin` používá stejné přihlášení. [Navigace](../../lib/staff_navigation.dart)
se na široké obrazovce zobrazí po straně a na úzké se otevírá ze záhlaví.
Záhlaví a role respektují zvolený jazyk. [Ověření na iPhonu a v Chromu](../operations/WEB_REGRESSION_2026-12-13.md#manual-dec22).

- Role 3–6 mají Přehled, Shouty, Hlášení, Postihy, Hlášení chyb a Uživatele.
- Administrátor a owner mají také **Business ověření** a v DEV
  **Neveřejný archiv**. Volba [Systémový dohled](../operations/WEB_REGRESSION_2026-12-13.md#moderation-repair-dec30)
  je zapnutá pouze v DEV pro tyto dvě role. Při jejím otevření lze načíst
  až 25 chyb na stránku a filtrovat načtené řádky podle akce nebo kódu.
  Po skrytí karty se záznamy zahodí a další přístup vyžaduje volbu Obnovit.
  Hlášení chyb od uživatelů jsou samostatná sekce. V [místní verzi](../operations/FIREBASE_STORAGE_SETUP.md#bug-report-retention)
  se řadí od nejnovějšího a další stránku lze načíst ručně. Seznam se obnoví
  při otevření, návratu z pozadí nebo volbou Obnovit. Při skrytí karty se
  zahodí i otevřený náhled přílohy.
- V Shoutech ruční změna textu místa ruší souřadnice náhledu. Po změně
  území zmizí i staré návrhy. [Nabídka](../operations/WEB_REGRESSION_2026-12-13.md#staff-region-search-dec30)
  se otevírá nad nebo pod polem bez posunu tlačítek. Při úzkém zobrazení
  je volba vzdálenosti nad polem. Návrhy odpovídají právě vybranému regionu.
  Šipky mění zvýraznění, Enter potvrdí místo, Escape nabídku zavře.
- [Fronta hlášení](../plans/MODERATION_QUEUE_COMPLETENESS.md#dev-pilot-complete)
  seskupuje případy a stránkuje po nejvýše 50 položkách. Umožňuje volbu typu,
  řazení a filtrování podle místa. Metadata jsou viditelná globálně.
- Přístup k archivnímu podkladu a rozhodnutí samostatně kontroluje server
  podle role a území. Detail případu ukazuje podklad, regionální kontext,
  interní poznámku a volbu rozhodnutí. [Matice oprávnění](INTERNAL_MODERATION.md).

## Přístupnost a lokalizace

- Ikonová tlačítka mají lokalizovaný tooltip a dotykovou plochu odpovídající
  Material doporučením.
- Text respektuje systémovou velikost; dlouhé německé/ukrajinské/vietnamské
  popisky se zalomí nebo bezpečně zkrátí, nikdy nepřekryjí ovládání.
- Stav není sdělen jen barvou: selected ikony/chips, texty chyb a unread tečka
  mají další vizuální význam.
- Textová pole používají správný typ klávesnice, autofill a akci Next/Done;
  nové heslo se nesmí logovat ani ukládat do Firestore.
- Diakritika je UTF-8 v celém projektu a font pro běžné UI musí mít znaky všech
  podporovaných jazyků; Urbanist je určen hlavně logotypu.
