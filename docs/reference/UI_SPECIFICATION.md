# Specifikace obrazovek a navigace

## Schválené směry příští revize UI

Nový požadavek z 31. října na nepřečtené/přečtené Shouty, stabilní scroll a
refresh s indikátorem novinek je samostatně v [návrhu feedu](../plans/feed/FEED_READ_REFRESH_PLAN.md).
Vlastník vybral celý rozsah před MVP a unread-first pouze v Nejblíž.
Technické volby a Spotlight mají vlastní brány; celé nové UI není implementované. Zkrácený text karty níže nesmí být při budoucí
detekci čtení zaměněný za skutečné zobrazení celého Shoutu.

- Autor komentáře je klikací přes avatar i přezdívku a otevře veřejný profil.
- Veřejné flairy `Business`, `Moderátor`, `Admin` a `Owner` jsou malé
  obdélníkové štítky za jménem. Business autor Shoutu má současně `Business` a
  `Autor`; dlouhé jméno se před štítky zkrátí výpustkou.
- Úvodní stránkovaný výklad nahradí interaktivní tutorial nad skutečným
  rozhraním s konkrétními akcemi, možností přeskočit a později jej zopakovat.
- Revize Shout karty zachová avatar, zvětší jméno, pod něj kompaktně umístí
  vzdálenost, vložení a expiraci a zachová snadno dostupné uložení.
- Nadpis se ověří proti skutečné šířce. Text ve feedu má nejvýše tři řádky a
  výpustku; detail zapíná plné zobrazení nadpisu i textu. A0 je lokálně ověřená
  i při dvojnásobném písmu; nasazení se eviduje zvlášť. Kategorie mohou být menší při zachování
  čitelnosti a dotykové plochy.
- Like/dislike zůstávají; je nutné ověřit práh skrytí a možnost vědomě rozbalit
  Shout skrytý kvůli negativním reakcím.

Tento dokument popisuje informační architekturu současného klienta a výslovně
označené změny před webovým MVP. Neurčuje každý pixel; přesné barvy, fonty,
logo, splash, watermark a assety jsou v
`design/README.md` a `design/brand-tokens.json`. Produktové podmínky jednotlivých
akcí jsou v `PRODUCT_FLOWS.md`.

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
- Zvoneček otevírá centrum oznámení a badge ukazuje počet nepřečtených.

## Vstupní tok

### Přihlášení a běžná registrace

Jedna značková obrazovka přepíná režim Přihlásit/Registrovat. Formulář je
vertikální: e-mail, heslo s ikonou zobrazení, při registraci potvrzení hesla,
hlavní tlačítko a textové přepnutí režimu. Přihlášení nabízí **Zapomenuté
heslo?**; registrace odkaz na samostatný Business formulář. Chyba se zobrazí u
formuláře s lokalizovanou, bezpečnou zprávou.

### Ověření e-mailu

Centrální karta ukazuje cílovou adresu a čtyři akce: **Už jsem e-mail ověřil/a**,
znovu odeslat, vrátit se a opravit e-mail, odhlásit se. Kontrola obnoví Firebase
uživatele i token; neověřený účet nepokračuje.

### Právní souhlas a profil

Právní brána zobrazí podmínky, ochranu soukromí, pravidla komunity a potvrzení
věku. Následuje obrazovka přezdívky (maximum 24 znaků, průběžná dostupnost),
výběr jednoho z 24 avatarů, dvou barev a směru pozadí. Uložení je atomické.

### Úvodní nápověda

Stránkovaný průvodce má záhlaví Nápověda, indikátor stránky, Zpět/Další a na
poslední stránce checkbox „znovu neukazovat“. Stejná nápověda je později
dostupná z Profilu bez duplikování právních textů.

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

Návrh adresy je povinné vybrat; zobrazený řádek může obsahovat diakritiku a
formát země poskytovatele. Dialog nemění šířku podle délky návrhů.

Po odeslání používá Business účet stejnou povinnou obrazovku ověření e-mailu
jako běžný účet. Po potvrzení odkazu následuje stavová karta čekající žádosti s
názvem firmy, registračním číslem, kontrolou stavu, podporou a odhlášením. Do
běžného profilového onboardingu pokračuje až po vytvoření aktivního Business
profilu a důvěryhodném přidělení role 2.

## Hlavní aplikace

Spodní `NavigationBar` je vždy ve stejném pořadí:

1. megafon **Shouty**;
2. vlaječka **Sledované**;
3. megafon **Mé shouty**;
4. osoba **Profil**.

Přepnutí karty zachovává filtry feedu i vnitřní stav obrazovek po dobu relace.
Plovoucí tlačítko **Přidat shout** je pouze na první kartě.

### Shouty

Záhlaví obsahuje značku a zvoneček. Pod ním je v jednom kompaktním řádku:

- vzdálenost 1, 3, 5, 10, 20 nebo 50 km (výchozí 5 km);
- řazení Nejbližší, Top, Končící, Sledované;
- kategorii Vše nebo jednu z deseti kategorií.

Následuje scrollovaný seznam společných Shout karet. Bez polohy se feed načte,
ale vzdálenost je neznámá. Prázdný, načítací a chybový stav zabírá obsahovou
plochu pod záhlavím.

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


Modální dialog v pořadí obsahuje:

1. Nadpis 60 znaků a Text 220 znaků, oba s kapitalizací věty;
2. volbu nejvýše dvou kategorií přes chips;
3. pouze Business checkboxy **Zvýraznit Shout**, **Propagační okénko** a
   **Na více než 24 hodin**;
4. dvousloupcový výběr hodin/minut a souhrnnou Platnost;
5. pouze Business dropdown **Vybrat pobočku**;
6. tlačítko **Publikovat** se stavem **Publikuji…**.

Pobočka je bezprostředně nad publikováním. Chyba oprávnění, sítě nebo limitu
zobrazí zprávu nad stále otevřeným a vyplněným dialogem; tlačítko lze po
uvolnění cooldownu použít znovu.

### Detail Shoutu

Horní část opakuje plně interaktivní kartu. Pod ní jsou veřejné komentáře,
editor nového komentáře a kontextové akce odpovědět veřejně/soukromě, nahlásit,
blokovat nebo podle vlastnictví/role smazat. Odpověď na komentář jasně zobrazuje
cílovou přezdívku. Soukromé odpovědi jsou vizuálně oddělené od veřejného vlákna.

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

Samostatné záhlaví a tři segmenty:

- **Aktivní** – vlastní živé Shouty;
- **Expirované** – vlastní Shouty v sedmidenním klientském retenčním okně;
- **Komentáře** – vlastní komentáře načtené collection-group dotazem a jejich
  rodičovský Shout.

Vlastník zde může Shout smazat; reakce používají stejné sdílené callbacky jako
feed.

## Profil a nastavení

Záhlaví profilu ukazuje velký avatar, přezdívku a řádek **Členem od …**. Akce
**Upravit profil** je samostatná dlaždice pod záhlavím. Dlaždice se skládají po
řádcích maximálně po třech: jedna je uprostřed, dvě obsadí levou a prostřední
pozici a tři celý řádek. Každý další řádek začíná znovu uprostřed. Pod nimi jsou
dlaždice v tomto významu:

- **Upravit profil** – avatar, přezdívka, heslo a smazání účtu;
- **Nápověda** – seznam rozšířených témat otevíraných ve vyskakovacích oknech;
- **Nahlásit chybu** – samostatný vstup do textového hlášení a pozdější přílohy;
- **Varování** – vlastní historii upozornění/postihů;
- **Právní info** – právní dokumenty a informace, ne nápovědu;
- **Systém** – jazyk, Notifikace a Vzhled aplikace;
- **Business** – pouze role 2;
- **Moderace** – pouze role 3–6, na webu vede také do `/admin`;
- odhlášení.

### Upravit profil

Obsahuje samostatné řádky **Změnit avatar**, **Změnit přezdívku**, **Změnit
heslo** a **Smazat účet**. Změna přezdívky ukáže 30denní omezení před
potvrzením. Smazání vysvětlí skrytí obsahu a přibližně 60denní retenci.

### Systém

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

- Jazyk otevře bottom sheet se jmény jazyků a kódy CS, EN, DE, PL, SK, UK, VI.
  `UK` je ISO 639 kód ukrajinštiny; nejde o zkratku země.
- Notifikace nabízí switche Odpovědi, Reakce, Soukromé odpovědi, Shouty
  sledovaných a Shouty v okolí; poslední dvě čekají na backend.
- Vzhled vybírá Podle systému, Světlý nebo Tmavý a ukládá profil.

### Business

Současný klient role 2 nabízí pět funkčních/rezervovaných oblastí:

- **Business profil** – veřejný název, oficiální a registrační/fakturační údaje,
  ikona tužky v AppBar i tlačítko Upravit údaje;
- **Pobočky** – plus v AppBar a seznam rozbalovacích provozoven; editor má
  název, Geoapify adresu, aktivní stav, uložit a smazat. Po uložení se sbalí;
- **Propagace** – historie Shoutů s prodloužením, zvýrazněním nebo okénkem,
  zatím bez ceny; prázdné statistiky čekají na serverové měření;
- **Tokeny** – nefunkční placeholder dosavadního návrhu monetizace;
- **Nákupy a faktury** – nefunkční placeholder budoucích firemních dokladů.

Před veřejným webovým MVP se **Tokeny** odstraní a **Nákupy a faktury** i
prázdné statistiky v **Propagaci** skryjí. Zůstanou funkční Business profil,
pobočky a historie bezplatné propagace. Budoucí správu předplatného a dokladů
určí samostatný návrh; tokenová sekce se nevrátí.

Vlastní Business logo má připravený lokální editor: přijímá JPG, PNG nebo WebP
do 10 MB a nejméně 512 × 512 px, umožňuje posun a přiblížení ve čtvercovém
výřezu bez deformace původního poměru stran. Kruhová bezpečná zóna je vždy
vykreslená nad obrázkem a oblast určená k zahození je ztmavená. Editor vytvoří
nový PNG 512 × 512 px bez původních
metadat. Web nejprve dekóduje běžný vstup přímo ve Flutteru; pouze pokud přímé
načtení selže, překreslí jej přes nativní obrazový dekodér prohlížeče do čistého
PNG. Vložená nepovinná metadata tak nejsou překážkou a browserový převod není
společným bodem selhání všech obrázků. V úpravě avatara ho vidí pouze aktivní
Business účet. Tlačítko **Nahrát vlastní logo** spustí výběr a editor. Akce
**Použít výřez** pouze vrátí nový kruhový náhled do karty změny avatara; profil,
Storage ani Firestore ještě nemění. Teprve **Uložit** nahraje výsledek do Storage,
atomicky aktualizuje soukromý a veřejný profil a odstraní předchozí verzi.
Zavření karty bez uložení rozpracované logo zahodí a původní avatar zachová.
Pokud profil už vlastní logo používá, karta změny avatara ho zobrazí jako úvodní
náhled namísto dříve uloženého záložního systémového avatara. Náhled se přepne
až po výběru jiného avatara nebo jeho barevného stylu; samotné otevření a uložení
beze změny aktivní logo nedeaktivuje.
Logo nahrazuje systémový avatar na profilech, Shoutech, komentářích a odpovědích.
Systémový výběr souboru používá oficiální multiplatformní Flutter rozhraní
`file_selector`; případné selhání otevření dialogu zobrazí lokalizovanou chybu.
Výběr kteréhokoli vestavěného avatara vlastní Business logo deaktivuje v soukromém
i veřejném profilu a následně odstraní jeho soubor ze Storage.

Při tvorbě Business Shoutu jsou zvýraznění a okénko samostatné checkboxy, které
lze kombinovat; bez nich vznikne standardní karta. Delší platnost odemkne po
24 hodinách celé dny až do 7 dní.
Okénko obsahuje avatar účtu, titulek a vzdálenost od vybrané pobočky; až kliknutí
otevře plný detail Shoutu. Je připnuté v horní části feedu, rotuje po 6 sekundách,
lze ho posouvat do stran a cyklicky opakuje aktivní položky do 20 km. Pokud není
žádná, prostor zmizí. V zaváděcí fázi jsou všechny funkce zdarma.

## Centrum oznámení

Seznam je řazený nejnovější aktualizací, maximum 50. Nepřečtená karta má
zvýrazněné pozadí a tečku, text složený z typu, posledního aktéra, počtu a
zkráceného názvu cíle, plus lokalizované datum/čas. Obrazovka nabízí označení
všech jako přečtené. Kliknutí označí položku a otevře živý detail; nedostupný cíl
zobrazí hlášku bez pádu nebo prázdné navigace.

## Moderátorský pracovní prostor

Trasa `/#/admin` používá stejné přihlášení a globální 840px rámec. Navigace se
sestaví podle role:

- přehled a regionální náhled;
- Shouty v přiděleném území;
- společná fronta hlášení s filtrem typu a pořadím;
- uživatel/detail postihů;
- pouze administrator/owner systémový dohled a technické logy.

Detail případu zachová snapshot obsahu, kontext regionu, interní poznámku a
jednu roletku rozhodnutí. Přesná matice dostupných akcí je v
`INTERNAL_MODERATION.md`; UI nesmí zobrazit akci, kterou pravidla dané roli
stejně zamítnou.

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
