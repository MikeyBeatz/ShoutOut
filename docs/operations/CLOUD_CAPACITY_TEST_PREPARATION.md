# Příprava cloudového kapacitního ověření

**Aktualizace 12. prosince 2026: tato zátěžová kampaň je zrušená.**
[Rozhodnutí vlastníka a závěrečná optimalizace MVP](MVP_FINAL_OPTIMIZATION.md)
nahrazují níže uvedené návrhy dalšího testování. Tento dokument a příkazy
jsou historické podklady; stará schválení, rozpočty a přípravné stavy nejsou
oprávněním obnovit běh, fakturaci nebo generátor.

Stav 1. prosince 2026: **místní balík A dokončený; izolovaný projekt a fakturace
připravené, cloudová zátěž zatím neběžela**.
Vlastník schválil přípravu scénářů, měření, škálování a nákladových/stop podmínek.
Tento dokument nezakládá prostředí, účty, data, služby ani oprávnění a nemění
konfiguraci aplikace. Vlastník následně zvolil stávající fakturaci DEV a limit
1 000 Kč celkem; skutečné provedení a další hranice jsou v
[aktuálním finančním checkpointu](#budget-approved). Starší návrh 600 Kč níže
zůstává historickým podkladem, nikoli současným limitem.

Zdroj je v samostatné pracovní kopii `build/reviews/cloud-capacity-preparation`,
větev `feature/cloud-capacity-preparation`, aktuální základ `9ea1437`. Níže uvedené
příkazy spouštět z této kopie. Kořenový přehled pouze přebírá stav přípravy.

Schválený cíl zůstává 100 000 registrovaných účtů / 5 000 současně aktivních
relací. [Místní měření](CAPACITY_CURRENT_STACK_2026-11-30.md) a
[optimalizace čtení](FEED_READ_OPTIMIZATION_2026-11-30.md) dokazují dílčí práci
a počty operací, ne cloudovou propustnost. Optimalizace již je
[v DEV](FEED_READ_DEV_ROLLOUT_2026-11-30.md); její funkční klientský pilot včetně
[opravy startu](FEED_STARTUP_VISIBILITY_2026-11-30.md#client-accepted) je uzavřený.
Rozpočet a fakturační účet už jsou upřesněné; konkrétní zapojení identit a
oprávnění shrnuje [společný plán B](#live-b-proposal).
Společná vizuální kontrola soukromých odpovědí je rovněž otevřená.

## 1. Co lze zopakovat nyní bez cloudu

`tools/cloud_capacity_plan.mjs` je čistě místní kalkulátor. Nemá transport,
Firebase SDK, přihlašování ani příkaz `apply`. Každý výstup obsahuje
`executionAllowed:false`. Samostatný [místní runner](#local-runner) již
vynucuje vlastní loopback cíl a technické rezervace. Nemá cloudový adaptér,
cloudové ceny ani sběr skutečných cloudových metrik.

```powershell
node tools/cloud_capacity_plan.mjs plan
node --test tools/cloud_capacity_plan.test.mjs tools/capacity_model.test.mjs tools/capacity_metrics.test.mjs tools/feed_read_projection.test.mjs
```

Volitelný druhý argument `plan` je cesta k místnímu JSON souboru s parametry
`stages`, `rampSeconds`, `steadySeconds`, `recoverySeconds`,
`refreshSpreadSeconds`, `maxExternalAttempts`, `newsMode` (`quiet` nebo `busy-bound`). Neznámé parametry,
neplatné délky, sestupné/duplicitní stupně a více než 5 000 relací se odmítnou.
Změna vstupu je aritmetická varianta, ne schválení jejího spuštění.

Stávající `capacity_model.mjs` zůstává modelem měřených SDK operací,
`capacity_metrics.mjs` počítá pokusy i neúspěchy a `feed_read_projection.mjs`
porovnává úplný čtyřpožadavkový pohyb i lokální HTTP kompresi.
Tyto nástroje nenahrazují cloudové účtování ani platformní monitoring.

## 2. Návrh základního scénáře a postupných stupňů

Následující četnosti, délky a SLO jsou **návrh ke schválení**, ne nové
produktové limity nebo předpověď návštěvnosti. Relace provádí skutečné akce;
pouhá otevřená nečinná karta nestačí. Každý stupeň má vlastní novou skupinu
relací: 120 s rozložení startů, 600 s aktivního okna a nejméně 120 s sledování
zotavení. Před dalším stupněm odpojit předchozí klienty a ověřit odtok práce.
Pokud zotavení není hotové, nelze časově automaticky pokračovat.

Na relaci: první stránka a tři pokračování po nejvýše 50 kartách, jedna ruční
obnova, jeden pohyb dle měřené čtyřpožadavkové varianty, dva palce, jedna změna
záložky. Ve skupině navíc 0,1 komentáře, 0,02 publikace a 0,01 hlášení na relaci
(zaokrouhleno nahoru). Rozdělení autorů, vlastní/cizí obsah a skutečně dostupné
karty určit manifestem. Vytvořit/odebrat palec není jedna operace, pokud test
provede obojí; další kliknutí se musí rezervovat samostatně.

Vznikne 64 místních značek přečtení na relaci, 32 před obnovou odejde v jedné
dávce `syncReadBatch`; 32 po poslední obnově zůstane místně. Tři jednoduché
stránky `getReadStatePage` představují dva downloady při startu (ReadTrackingRoot
a první Home bariéra) a jeden při obnově. Skutečné dva startovní downloady
ověřuje test/feed_startup_visibility_browser.dart; nepočítáme je jako jediný.
Nejde o libovolně velkou historii účtu; backlog má vlastní scénář níže.
Pohyb ani signál novinek nesmějí potichu přidávat periodické B2 uploady.

| Relace | Logické callable požadavky, quiet | Externí pokusy nejvýše 3× | Doba stupně bez přípravy/úklidu |
|---:|---:|---:|---:|
| 100 | 1 613 | 4 839 | 14 min |
| 500 | 8 065 | 24 195 | 14 min |
| 1 000 | 16 130 | 48 390 | 14 min |
| 2 500 | 40 325 | 120 975 | 14 min |
| 5 000 | 80 650 | 241 950 | 14 min |

Součet návrhu je 146 783 logických požadavků, nejvýše 440 349 externích pokusů
a 70 minut. **Nejde o rezervovanou cloudovou kapacitu ani celkový účet.**
Neobsahuje přihlášení/obnovu tokenů, App Check, přímé Firestore odběry a jejich
Rules čtení, přípravu, retry uvnitř SDK, zotavení nad minimum ani úklid.
Limit tří externích pokusů je navrhovaný celkový počet včetně prvního, ne
další tři retry; nesmí obcházet aplikační backoff nebo spouštět duplicitní akce.
Bez prokázané idempotence se mutace po nejasném výsledku neopakuje novým ID.

Tabulka není úplný browserový trace. Další RPC pro promo kontext, doplnění
těl a pokračování musí runner zachytit a rezervovat zvlášť. Bez jejich počtu
a serverové práce nelze z tabulky odvozovat celkovou cenu živého testu.

Starty jsou rozložené, obnova v polovině aktivního okna má vlastní 60s rozptyl.
Ostatní akce mají předem deterministický seed a rozložené plánované časy;
generator nesmí při zpomalení backendu nabídnutou zátěž nepozorovaně snížit.
Měřit plánovaný i skutečný začátek. Nespuštěná akce se počítá jako vynechaná,
nikoliv jako úspěch nebo nula milisekund. Přesnou časovou řadu runner teprve
sestaví; nynější kalkulátor poskytuje součty a citlivost, ne simulaci front.

## 3. Samostatné varianty a nákladové rozdíly

| Varianta | Co musí odhalit | Omezení příštího plánu |
|---|---|---|
| Klidné rozložené oblasti | cache cold/warm, první/další stránka, žádné nové publikace v pozorovaném okolí | nezačínat před platnou Auth/App Check kontrolou |
| Jedna hustá oblast a jeden populární Shout | konflikty společných větví, reakcí/čítačů; rozdíl proti rozloženým autorům | zvlášť měřit SDK pokusy i odmítnutí, nejdřív 100 relací |
| Rušné novinky | přepínání odběrů/dávek, čekající počet, více než 64 heads a plný fallback | samostatný request/operation budget, ne automatická varianta quiet |
| Pohyb a obnova | recenter, doplnění těl, kontroly již načtených stran, cache miss/evikce | měřená varianta má 100 načtených karet; jiný počet znamená jinou práci |
| Nárazový návrat | cold start, souběžná obnova a restart procesu/klienta | samostatný náraz s rozpočtem a SLO, ne vydávat rozložený start za burst |
| B2 offline a druhé zařízení | backlog 1 000/10 000, checkpoint, fronta, retry, limit sdílený UID | začít omezenou skupinou; není součástí násobení všech 5 000 |
| Archiv a moderace | stránka 50, audit, role/oblast, zachování při odstranění zdroje | nikoliv administrátorský bypass místo běžné klientské akce |
| Údržba při nových zápisech | přírůstek/odtok dluhu, nejstarší dueAt, lease, restart a obnovení postupu | použít jen vlastní fixture s doloženými termíny, ne posouvat reálnou retenci |

Pro ústecký měřený tvar je 31 logických signálových odběrů na relaci, tedy
155 000 při 5 000 relacích. To není 155 000 TCP spojení ani účet za čtení.
Sledovat skutečné snapshoty/doručení, změny a reconnecty. Počty závisí na oblasti.
`busy-bound` vyhradí souběžně 5s kontroly a 15s ověřování čekajících novinek:
160 kontrol na relaci za 600 s. Na nejvyšším stupni je to dalších 800 000
callable požadavků (celkem 875 650 před retry). Jde o konzervativní překryv,
ne tvrzení, že klient vždy oba časovače nezávisle spustí; slučování/backoff
skutečný počet mění. Fallback a tok publikací vyžadují samostatné měření.

Výchozí quiet součet přesto zachovává modelové publikace mimo sledovaná okolí.
Pokud mají být ve stejném okolí, už nejde o scénář bez novinek a je nutné
rezervovat příslušné kontroly i doručení signálů. Nevynechat Home/promo,
živý stav karet, oznámení a profil: měřit celý klientský průchod i proti
kontrolní skupině bez feedu, aby šel náklad přiřadit konkrétní cestě.

## 4. Prostředí, identity a data před případným spuštěním

Doporučení k rozhodnutí vlastníka: oddělený kapacitní projekt se stejnou
oblastí, databázovou edicí/indexy, Rules a přesným schváleným zdrojem. Dnešní
sdílený DEV ani produkci nezatěžovat bez dalšího výslovného plánu. Nový projekt
není nyní založený ani schválený; jeho příprava, tarif, prostředky, secrets,
návrat a likvidace musí být v budoucím rozpočtu a souhlasu uvedené konkrétně.

Datový manifest oddělí 100 000 syntetických profilů/inkarnací a související
kontaktní metadata/indexy od počtu skutečně vytvořených Auth účtů. Pro 5 000
nezávislých aktivních účtů nestačí jeden UID v 5 000 oknech: zkreslil by kvóty,
cache, B2 i čítače. Pokud modeluje více zařízení jednoho účtu, vykázat to zvlášť.
Počet nových Auth účtů a způsob jejich ověření/úklidu teprve schválit.
Čtení databáze se 100 000 profily není automaticky ověření všech toků nad
100 000 skutečnými Auth registracemi. Denní aktivita/obsah, velikost archivu,
indexů i rozdělení termínů musí být výslovně zadané, ne odvozené z populace.

Každá měřená callable projde normální Auth a App Check kontrolou, bez Admin
náhrady jádra. Před zátěží prokázat legitimní získání a obnovu tokenů, 401/403
negativní průchod a přijetí testovacích podmínek. Nesnižovat globální App Check.
Případný debug provider patří jen do zvlášť schváleného izolovaného testu a
výsledek se označí jako backendová kapacita s testovací atestací; nedokazuje
5 000 produkčních atestací ani plný browserový provoz. Bez vyřešené identity
a App Check nelze end-to-end cloudový test spustit. Žádné tokeny do logů.

Rozlišit tři důkazy: API/backend, 5 000 autentizovaných SDK relací s reálnými
odběry a funkční/renderovací browserový vzorek. Samotný HTTP generátor neměří
Firestore listenery, scroll/FPS ani IndexedDB. Velikost a rozmístění generátorů
musí unést plánovanou zátěž; jejich CPU/RAM, zpoždění a vynechané akce jsou
povinná metrika. Při přetížení generátoru výsledek není průkaz backendu.

## 5. SLO, měření a rozhodnutí o postupu

Návrh k potvrzení: warm p95 ≤2 s / p99 ≤5 s, cold zvlášť p95 ≤5 s / p99 ≤10 s;
neplánované logické chyby <0,1 %. Cold klasifikovat pomocí startu instance,
ne podle pomalé odpovědi. Neznámou třídu vykázat zvlášť. Kvantily počítat
z jednotlivých pozorování, nikoliv průměrem percentilů různých generátorů.
Latence od plánovaného času zahrnuje čekání; přidat také síťovou a serverovou
dobu. Úspěšné latence nezastíní timeouty, nespuštěné a nedokončené požadavky.

Výstup má plánováno/zahájeno/úspěšně dokončeno/odmítnuto/timeout/vynecháno
a každou fyzickou externí i interní retry. Zachovat 429, ABORTED, 5xx a chyby
Auth/App Check, odlišit očekávané negativní testy. Úspěch po retry nemaže
neúspěšné pokusy. Vykázat také chybu logické akce až po celkovém deadline.
Při ztracené odpovědi ověřit uložený výsledek podle původního operation ID.

Povinné metriky po endpointu/scénáři/stupni/revizi:

- instance, fronta, souběh, cold starty, CPU, RAM včetně cache a její miss/evikce;
- dokumentová/indexová čtení, zápisy/mazání, transakční pokusy a konflikty,
  signálová doručení a závislé Rules operace; lokální SDK reads nejsou faktura;
- skutečné přenosy klient/server podle content-encoding včetně požadavků,
  kontrolní browserová data; lokální gzip není důkaz cloudové komprese;
- přírůstek/odtok/nejstarší termín úklidu a čas zotavení po odstávce,
  nejméně dva navazující běhy workeru; dlouhodobý odtok musí převyšovat přírůstek;
- správnost výsledků: žádná dvojí akce, ztracené přečtení, osiřelý archiv,
  přístup cizího účtu nebo změna původních retenčních termínů.

Krátký stupeň s malým počtem akcí nedává statistickou jistotu pro 0,1 % chyb.
Vedle podílu uvést počet vzorků a interval nejistoty. Stejný scénář musí
opakovaně projít; délku soak testu při 5 000 stanovíme až podle malého pilotu
a rozpočtu. Desetiminutové okno není důkaz celodenní údržby nebo měsíční ceny.

## 6. Automatické škálování a omezení

Počet instancí se může měnit automaticky, nikoli nutně nastavení prostředků
při každém novém účtu. Kandidáti k měření: min 0, souběh 1/8/16, oddělené
maximum každého endpointu; případné min 1 je samostatná placená varianta.
Nástroj vypisuje citlivost počtu instancí pro 250/1 000/3 000 ms a využití 60 %.
Jde o sustained aritmetiku, ne počet instancí určený k nasazení. Náraz startů,
obnova v 60s okně a rušné novinky se posuzují zvlášť. Při 5 000 relacích má
quiet feed průměr 45 000/600=75 RPC/s, ale krátké souběhy a retry mohou být vyšší.

Souběh nad 1 vyžaduje plný CPU; RAM 256 MiB nemusí pro něj stačit. V každé
variantě změřit cache/RAM a transakční konflikty, nikoli jen přidat instance.
Oficiální [řízení Functions](https://firebase.google.com/docs/functions/manage-functions)
popisuje CPU/souběh i odmítání při zaplnění kapacity. Více instancí může snížit
účinnost procesní cache. Jeden konfliktní indexový zápis další instance neopraví.
Tři udržované generace se v tomto úseku nevypínají; jedna generace zůstává jen
samostatným lokálním srovnáním, ne cloudovým kompatibilním návratem.

## 7. Nákladová rezervace a zastavení

Konkrétní částku v Kč nelze nyní doložit: chybí schválené prostředí/prostředky,
cloudové operace a cenové SKU. Dřívější měsíční limit 5 000 Kč není autorizace
této zátěže. Před spuštěním ocenit každý stupeň odděleně, přípravu, nárazové
varianty, opakování, přímé odběry a úklid/zbytkovou spotřebu. Použít aktuální
region/edici, měnu/SKU, datum, případný kurz/DPH a hrubé sazby bez spoléhání
na zbývající free tier. Žádný neznámý náklad nesmí být potichu nula.

`node tools/cloud_capacity_plan.mjs cost cesta-k-mistnimu-vstupu.json`
přijímá `budgetCzk`, `reserveFraction` a `components`: pro každý název
`quantity`, `czkPerUnit`, `basis` (jednotka, zdroj/datum a způsob rezervace).
Povinné názvy jsou documentReads/indexReadBatches/writes/deletes/cpuSeconds/
gibSeconds/invocations/egressGib/storageGibMonths/loggingGib/auth/appCheck/
provider/generator/cleanupAndTail. Poslední složka pokrývá jen práci nepokrytou
jinde, aby se úklid nezapočítal dvakrát. U pevné položky lze použít quantity 1.
Pro nepoužitou službu doložit quantity 0; neznámá hodnota je null, nikoli 0.
Při chybějící složce je totalCzk i arithmeticFits null. Úplný aritmetický
výpočet stále **nepovoluje spuštění ani negarantuje finanční strop**.

Návrh rezervy: 30 % schválené částky nepřidělit plánované práci. Budoucí runner
musí před rozesláním přidělovat omezené počty požadavků, maximální souběh,
čas a vektory operací; několik generátorů nesmí každý utratit celý limit.
Retry spotřebuje rezervaci stejně jako první pokus. U serverových transakcí
zahrnout jejich vnitřní pokusy a nejhorší povolený rozsah práce; střední lokální
počet operací není horní finanční mez. Není-li rozumná mez známá, stupeň
nepustit. Technické rezervace jsou řízení rizika, ne hard billing cap.

Návrh stop podmínek před prvním cloudovým během:

- okamžitě: nesprávný cíl/revize, porušení oprávnění/správnosti, ztráta dohledu
  nad generátorem nebo metrikami na 30 s, ruční STOP;
- před další prací: rezerva nových i rozpracovaných pokusů plus úklid/tail
  dosáhne 70 % schválené částky, operation/request limit nebo konec času;
- výkon: >1 % neplánovaných selhání v 60s okně s nejméně 100 logickými akcemi,
  opakovaně překročené SLO ve dvou úplných oknech, OOM nebo neodtékající fronta;
- správnost/stabilita: nezotavený dluh, ztracený lease, dvojí potvrzení nebo
  nekonzistentní zdroj/index/archiv znamenají konec varianty bez postupu výš.

Při STOP zastavit nové akce i retry, odpojit listenery, zrušit plánované časy,
nechat jen omezené ověření rozpracovaných výsledků a schválený úklid. Nezrušit
bez záznamu rezervace in-flight práce. Vypnutí generátoru samo nezastaví
naplánované joby, události ani archivní úložiště; zkontrolovat jejich odtok
a vrátit přesnou původní konfiguraci izolovaného testu. Upozornění Cloud Billing
ani maxInstances nejsou absolutní finanční strop:
[budgets](https://docs.cloud.google.com/billing/docs/how-to/budgets),
[omezení Cloud Run instancí](https://docs.cloud.google.com/run/docs/configuring/max-instances).
Přímé odběry, reconnecty a indexová čtení mají vlastní
[účtování Firestore](https://firebase.google.com/docs/firestore/pricing).

Upřesnění z ověření 1.12.: Google nově dokumentuje také spend-cap budgets pro
jednu vybranou službu Cloud Run / Cloud Run functions v jednom projektu.
[Podporované služby a omezení](https://docs.cloud.google.com/billing/docs/how-to/budgets-spend-caps).
To se liší od obyčejného upozorňovacího budgetu. Firestore v uvedeném seznamu
není a taková brána není limitem celého účtu; konkrétní dostupnost a příslušné
účtovací služby pro v2 Functions ověřit před použitím. Samotné min/maxInstances,
opožděná fakturace ani alert nejsou zárukou maximální ceny testu.

## 8. Dokončení přípravy a nejbližší další krok

Připravený kalkulátor a scénář neuzavírají capacity-cloud, capacity-autoscaling
ani maintenance-capacity. Váhy/stavy hotových místních bodů zůstávají stejné,
doplňuje se jen důkaz přípravy. Aplikační kód, konfigurace a živé prostředí
se nemění. Místní kontroly a následné společné CI se evidují odděleně;
nejde o cloudový pilot.

Ověření: 7 nových regresí, společně19/19 cílených testů modelu/měření/pohybu
a207/207 celé nástrojové sady bez skipů. `project_progress.mjs --write` a
`check_docs.mjs` prošly, váhy/procenta beze změny. Kontroly běžely pod Node22;
záznam celé sady je místně v build/cloud-capacity-tools-test.log v této pracovní
kopii. Původní kalkulátor měl samostatně jen místní ověření; společný kontrolní
bod s runnerem je níže. Z nástrojů nevzniká oprávnění k nasazení aplikace.

Funkční pilot je uzavřený. Po místním runneru zvolit konkrétní izolované
prostředí, identity/App Check a finanční rámec. Potom připravit cloudový adaptér
a návrat pro **jeden stupeň 100 relací**,
s přesným seznamem změn/data/resource limitů a novým souhlasem. Z jeho skutečné
spotřeby/latence odvodit maxima a cenu dalšího stupně. Nespouštět automaticky
celou tabulku ani nejprve trvale navyšovat DEV na cílových 5 000 relací.

<a id="local-runner"></a>

## 9. Schválený místní runner

Vlastník výslovně schválil místní runner a testy. Implementace je v
[cloud_capacity_runner.mjs](../../tools/cloud_capacity_runner.mjs), regrese v
[cloud_capacity_runner.test.mjs](../../tools/cloud_capacity_runner.test.mjs).
CLI nepřijímá URL, credentials ani jiné argumenty a vyžaduje čistý přesný Git
commit. Otevře pouze vlastní server na 127.0.0.1 s náhodným portem; klient
potřebuje nepřenositelnou capability stejného procesu a stejného adresáře.
Vlastní HTTP agent obchází globální fetch/proxy nastavení a nesleduje redirecty.
Žádné Firebase SDK, účty, cloudové prostředky nebo nasazení.

Manifest obsahuje SHA zdroje, digest všech parametrů i stabilní ID/hash akce.
Každý pokus včetně retry rezervuje požadavky, syntetické read/write jednotky
a kredity v jednom trvalém ledgeru před odesláním. Rezervace se nevracejí.
Samostatně se počítají požadavky skutečně přijaté fixture, aplikační bajty
žádostí/odpovědí a jedinečná potvrzení. Bajty nezahrnují HTTP/TCP hlavičky.
Výsledky nejsou skutečné Firestore operace ani cloudové náklady.

Jeden vlastník ledgeru, výlučné vlastnictví fixture a kontrolní součty chrání
restart. Oživení po pádu vyžaduje explicitní `recoverDeadOwner` a prokazatelně
neexistující původní PID. Obnovení spotřebuje původní rozpočet i čas včetně
odstávky; nejasný pokus opakuje jen se stejnou identitou a povolenou idempotencí.
Ruční STOP, ztráta dohledu, uzavření fixture, limit nebo vyčerpané pokusy běh
terminálně zastaví. Rozpracované výsledky zůstávají nejasné; zrušení klienta
nemůže odvolat práci již přijatou serverem. Před uvolněním vlastnictví se čeká
na všechny pracovníky. Jde o zotavení po pádu procesu, nikoli záruku proti
výpadku disku či ručnímu přepsání checkpointů.

Výchozí místní meze: 100 virtuálních relací, souběh 8 (povolen 1–16),
nejvýše 3 pokusy na akci, 120 s celkem, 2 s na HTTP pokus, 10 000 rezervací,
100 000 read / 100 000 write jednotek a 1 000 000 syntetických kreditů
po 1 na pokus. Neznámé/nesprávné meze se odmítají. Scénář běží zrychleně;
neimituje navržených 14 minut cloudové zátěže, skutečné souběžné uživatele,
latenci služby ani kapacitní limit. Příprava/ukončení lokálního serveru nemá
žádné cloudové operace; cloudový setup, odběry, dluh a tail bude mít samostatný plán.

První scénář má 1 613 modelových požadavků plus 100 promo a 400 doplnění těl:
**2 113 HTTP požadavků bez retry**, nejvýše 6 339 pokusů při trojím opakování.
Čtyři body-completion na relaci jsou výslovná testovací varianta; skutečné
chybějící bloky/kurzory/proměnlivé stránky musí budoucí adaptér účtovat dynamicky.
Soukromá fixture udržuje potvrzení, takže ztracená odpověď nevytvoří druhý účinek.
Tím se netvrdí idempotence neimplementovaného cloudového adaptéru.

```powershell
node --test tools/cloud_capacity_runner.test.mjs
node tools/cloud_capacity_runner.mjs
```

Druhý příkaz funguje z čisté pracovní kopie. Výstup manifest/ledger/fixture
potvrzení/report ukládá do nového `build/capacity-runner/<čas>-<id>`; není to
datová záloha aplikace a neobsahuje skutečné identity ani tokeny. API restartu
ověřují testy skutečným ukončením podprocesu; CLI zatím úmyslně spouští nový běh.
Živý adaptér ani cloudový běh nejsou schválené; vyžadují projekt,
identity/App Check, prostředky a oceněný rozpočet se samostatným souhlasem.

<a id="local-runner-results"></a>

## 10. Místní výsledek a společný kontrolní bod

[Strojový souhrn čistého běhu](../benchmarks/CLOUD_CAPACITY_RUNNER_2026-12-01.json)
váže měření na zdroj `739d36ced162817bde7e13e29f4bb5b450a97c95`, digest
manifestu a hash úplného místního reportu. Node 22.23.4, 100 virtuálních relací,
souběh 8, 2 113 rezervací / 2 113 přijatých HTTP žádostí / 2 113 potvrzených
akcí, 0 nejasných výsledků. Aplikační přenos 360 100 B žádostí a 265 015 B
odpovědí; nezahrnuje HTTP/TCP hlavičky ani skutečná těla Shoutů. Jde o
potvrzení testovacího protokolu, nikoli odhad přenosu skutečného feedu.
Syntetické jednotky 7 657 read / 750 write / 2 113 kreditů nejsou fakturované
Firestore operace. Čas 64,73 s zahrnuje synchronní checkpointy na Windows;
nelze jej přepočítat na kapacitu Functions nebo 5 000 skutečných relací.

První samostatný běh zachytil EPERM při náhradě checkpointu. Runner se
zastavil bez tvrzení úspěchu. Nová cesta opakuje jen místní atomický rename
nejvýše desetkrát po 10 ms; trvalé selhání nepovolí odeslání. Obě varianty
mají vlastní regresi. Původní neúspěšný výstup zůstává mezi místními důkazy.
Testy pokrývají také STOP před odesláním/i během něj, souběžné vlastnictví,
skutečný pád procesu/restart, odstávku v časovém rozpočtu, ztracené odpovědi
před/po potvrzení, odmítnutí redirectu/chybné odpovědi/poškozených checkpointů,
neidempotentní opakování a zavření fixture. Pozdější závěrečná revize oddělila
chybu uložení potvrzení od síťového retry a požaduje výslovné synchronní `true`
od místního dohledu; obě ochrany jsou regresně ověřené.

Celkem **232/232 nástrojových testů**, z toho 25 regresí runneru, bez skipů.
Společný zdroj `33883b50bc2dd43f0b27fe1bb83236c780e2991b` má
[úspěšné úplné CI 46616928948](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46616928948).
Prošly klientské/browserové, serverové a všechny emulátorové sady i sestavení
webu; push celého balíku je hotový. Dodatečný zápis výsledku je dokumentační
checkpoint, nikoli nová aplikace nebo další ověření cloudové kapacity.

Aplikační kód/konfigurace nemají proti ověřenému základu `9ea1437` změnu.
DEV nadále používá web b497df2 a getFeedPage 13c4212; nic se nenasazuje.
Váhy a splnění otevřených cloudových/škálovacích podmínek se nemění.

<a id="first-cloud-proposal"></a>

## 11. První cloudový krok – konkrétní návrh k rozhodnutí

Původní návrh připraven 1.12.2026 po pokynu vlastníka „jdeme na to“. Vlastník
tehdy výslovně schválil pouze místní implementační balík A; projekt a živý běh B
ani tehdejší navržený rozpočet ještě schválené nebyly. Následná finanční volba
a skutečně založený projekt jsou v oddílu 13. Žádná klíčová hodnota ani účet
nebyly převzaté z DEV.
Výsledky místního runneru z oddílu 10 nenahrazují potřebné cloudové důkazy.

### A. Prostředí a dosud chybějící profil

Navržený dočasný projekt `shoutout-capacity-20261201` (dostupnost ID zatím
neověřená), samostatná Firebase web app, Firestore `(default)` **STANDARD /
europe-west3**, Functions v europe-west3, Blaze. Billing účet určí vlastník
před založením; měna, reálné SKU, project number, app ID a IAM vstoupí do
podepsaného/digestem chráněného manifestu. Jiné projektové ID se nepoužije
automaticky. DEV `shoutout-dev-46c81` ani produkce `shoutout-production-a1b34`
nejsou cílem testu, nebudou se přejmenovávat ani sdílet secrets či identity.
Edice/region vycházejí z doložených DEV inventur například
[B4 přechodu](../plans/feed/B4_DEV_ROLLOUT.md); nová databáze se před použitím
ověří samostatně. Neměníme edici jen kvůli výchozímu nastavení nástroje.

**Potvrzená mezera v kódu:** `functions/feed_index_paths.js` odmítá nový
projekt. `feed_read_deployment.js`, `archive_deployment.js`,
`moderation_queue_deployment.js` a `geography_configuration.js` vážou aktivaci
na DEV; dnešní operátory instalace/převodu mají také konkrétní DEV pojistky.
Pouhé nasazení dnešního commitu jinam by proto neměřilo dnešní aplikaci.
Nepoužijeme podvržení GCLOUD_PROJECT, administrátorskou náhradu callable ani
globální vypnutí kontrol. Je potřeba jeden explicitní profil testovacího
projektu s regresí, že DEV/produkce/obecný cizí projekt nezmění chování.
Základ je kód z 33883b5 (úplné CI 46616928948), dokumentace 0e26512;
konkrétní nový kandidát dostane vlastní přesné SHA a úplné CI.

Profil zachová běžný indexový writer a tři současné formáty/generace,
archivaci při zápisu, aktuální právní kontrakt, pravidla oprávnění i kvóty.
Čistá instalace generací/control/indexů se provede jen nad prázdným projektem
pod plánem s digestem; nepůjde o migraci ani kopii obsahu DEV. Nevydá se celý
seznam 36 Functions. Pro první backendový scénář se navrhuje přesně osm:

| Function | CPU / RAM | min / max instancí | Souběh / timeout |
|---|---|---|---|
| getFeedPage | 1 vCPU / 512 MiB | 0 / 5 | 8 / 15 s |
| getReadStatePage, syncReadBatch | každá 1 vCPU / 512 MiB | každá 0 / 2 | 8 / 15 s |
| createShout, createComment, toggleShoutReaction, toggleShoutSave, createContentReport | každá 1 vCPU / 512 MiB | každá 0 / 2 | 8 / 15 s |

Jde o navrženou měřenou variantu, ne produkční sizing. Zachovají se v2
callable wrappery a Auth/App Check, žádné měření pouze přímým Admin SDK.
Vlastní runtime service account bude mít nezbytná oprávnění pouze k tomuto
projektu/Firestore/Auth a svým dvěma secrets; správce instalace bude oddělený
od měřeného klienta. Potřebná oprávnění a IAM signing se nejprve doloží
testem, nevytvářejí se trvalé JSON klíče service accountu.

Vznikly by pouze nové projektové 32bytové klíče SHOUTOUT_FEED_CURSOR_KEY a
SHOUTOUT_ARCHIVE_IDENTITY_KEY a jeden App Check debug secret. Provider Geoapify,
Storage loga, Hosting, Scheduler, Eventarc triggery ani automatická údržba se
v prvním scénáři nezapnou. Nenasadí se geografický trigger ani nevloží jeho
klíč. Vyloučené části nejsou tímto scénářem výkonnostně ověřené.

### B. Identity a vymezená data

Nejvýše **100 nových syntetických běžných Auth účtů**, 100 profilů a public
profiles, syntetické autorské/kontaktní vazby a přijetí aktuální právní verze
jen pro tuto skupinu. Žádné skutečné e-maily, telefony, právní souhlasy lidí
ani existující testovací účty se nekopírují. Použije se rezervovaná testovací
doména a prefix UID v manifestu; ověření adresy je výslovná Admin fixture,
nikoli měření doručení e-mailu nebo produkční registrace.

Navržené přihlášení: jednorázově vytvořit custom token pro každý vlastní UID
a v klientovi jej přes Firebase Auth SDK vyměnit za normální ID token.
[Podporovaný Auth tok](https://firebase.google.com/docs/auth/admin/create-custom-tokens).
Klient pak běžně prochází wrapperem, rolemi, ban/deletion a právními kontrolami.
Admin je pouze instalace/fixture/audit/úklid, nikdy měřená klientská akce.
Vytvoření, přihlášení, obnova tokenů i jejich API požadavky mají oddělené počty
a rezervaci; neprobíhají skryté registrace při každém opakování.

Navržený App Check: jeden registrovaný debug token **jen nové testovací app**,
bez vypínání enforceAppCheck. [Oficiální debug provider](https://firebase.google.com/docs/app-check/web/debug-provider)
umožňuje CI/testovací prostředí, ale nedokazuje reálnou atestaci zařízení.
Legitimní výměna a obnova se nejprve ověří; neúspěch test zastaví. Bez tokenu,
s cizím app ID nebo chybným Auth tokenem musí požadavek selhat před zátěží.
Stejná testovací app může sdílet atestaci; nikdy to neoznačíme za 100 nezávislých
produkčních atestací. Tokeny, authorization ani text obsahu nesmějí do reportu.

Základ: **200 aktivních 24h Shoutů**, po dvou na každého syntetického autora,
textové, bez Business propagace a obrázků. Připravit přes běžné writery, bez
resetů kvót; autor/id/text hash/geografie a archivní vazby jsou v manifestu.
Jedno husté syntetické okolí pro hlavní scénář, každý klient může načíst
čtyři stránky. Během měření přibudou nejvýše 2 běžné Shouty, 10 veřejných
komentářů a 1 hlášení, dále 200 změn palce a 100 záložek. Dvě publikace budou
mimo sledované okolí, aby quiet scénář neskrýval náklad rušných novinek.
32 místních značek na účet se synchronizuje, dalších 32 zůstane místně.
Nevzniká 100 000 Auth registrací/profilů ani dlouhá historie přečtení.

### C. Co se spustí a co výsledek znamená

První běh bude **100 autentizovaných API relací**, 120 s náběh, 600 s aktivní
okno a nejméně 120 s zotavení. Nebude to 100 celých Flutter prohlížečů ani
důkaz Firestore listenerů, vykreslování, IndexedDB, registrací, Business,
Geoapify, automatické údržby nebo celé kapacity 5 000 relací. Pozdější SDK/
browserový vzorek, rozložené oblasti, rušné signály, 100 000 profilů a retenční
dluh zůstanou samostatnými variantami s rozpočtem. V hlavním API běhu není
31 přímých listenerů na klienta; náklad novinek se nevydává za nulu v aplikaci.

Cloudový adaptér dnes neexistuje. Místní runner se pro HTTP URL neodemkne;
vznikne oddělený explicitní adaptér s kontrolou projektu/revize/app ID a
manifestu, pevným plánováním začátků i při zpomalení backendu a trvalými
rezervacemi. Každý promo/body/continuation/retry/Auth/App Check pokus je viditelný.
2 113 požadavků z místní varianty je kontrolní základ, nikoli pevně vydávaný
skutečný trace. Pro první variantu nejvýše 8 000 transportních pokusů měření,
z toho nejvýše 3 na jednu bezpečně opakovatelnou akci; setup/preflight/úklid
nejvýše dalších 2 000, společný limit 10 000. Žádný automatický druhý běh.

Měřit plánovaný/skutečný začátek, vynechanou akci, fázi/endpoint, byte count,
čas potvrzení, kód chyby, duplicity, SDK retry, konflikty, instance/CPU/RAM,
skutečné databázové operace i index entries z vybraných Query Explain kontrol.
Identitu akce zachovat při ztracené odpovědi. Stav neznámý není úspěch a
nesmí se opakovat novým idempotencyKey. Generátor poběží lokálně, bez dalšího
placeného serveru; jeho RAM/CPU a zpoždění plánování jsou součástí důkazu.

Navržená akceptace podle oddílu 5: warm p95 ≤2 s/p99 ≤5 s, cold zvlášť
p95 ≤5 s/p99 ≤10 s, neplánované logické chyby <0,1 %, žádná ztracená nebo
dvojí mutace, žádná změna mimo manifest, žádný neodtékající dluh. Malý počet
cold vzorků vykázat, nikoli prezentovat jako statistickou jistotu. Bez
splnění se nejde na 500 relací a nezmění se produkční prostředky.

### D. Nákladová obálka, nikoli faktura nebo hard cap

Ověřeno 1.12.2026 na oficiálních cenících: Frankfurt je Cloud Run **Tier 2**.
Jeho request-based řádek má CPU $0,0000336/vCPU-s, RAM $0,0000035/GiB-s,
požadavky $0,40/milion. Firestore Standard Frankfurt má read $0,039,
write $0,117 a delete $0,013 za 100 000 dokumentů; úložiště $0,117/GiB-měsíc.
Nezaměňovat s výchozím Iowa řádkem. Ceny jsou USD bez CUD/free tier/DPH;
skutečná faktura v jiné měně používá příslušná billing SKU.
[Cloud Run](https://cloud.google.com/run/pricing),
[Firestore Standard](https://cloud.google.com/firestore/pricing).

Regionální řádky byly vyčteny z veřejných vložených dat ceníku (JSON parser,
bez vykonávání jeho skriptů); běžná textová extrakce ukazovala pouze Iowa.
Místní HTML důkazy mají SHA-256: Run
`aa9a3499f0db5c1678b16296d8f063720c6913ac8cf4977b52c8d4c041669672`,
Firestore `e98135cf8e8243580997d5bc56cee1eb1f5ea1d07b15b217cec90e3461d797b3`.
Nejde o API z uživatelova billing účtu. Před živou autorizací ověřit SKU znovu.

| Složka | Návrhová rezervace | USD sazba nebo výslovná rezerva | Kč při plánovacích 25 Kč/USD |
|---|---:|---:|---:|
| Dokumentová čtení | 5 000 000 | 0,039 / 100 000 | 48,75 |
| Index read batches | 10 000 účtovaných read jednotek, bez dvojího započítání výše | 0,039 / 100 000 | 0,0975 |
| Zápisy | 500 000 | 0,117 / 100 000 | 14,625 |
| Mazání | 500 000 | 0,013 / 100 000 | 1,625 |
| CPU | 180 000 vCPU-s včetně cold startů a doběhu | 0,0000336 / vCPU-s | 151,20 |
| RAM | 90 000 GiB-s | 0,0000035 / GiB-s | 7,875 |
| Invocations | 10 000 | 0,40 / milion | 0,10 |
| Odchozí přenos | 5 GiB všech příslušných tras | návrhová horní sazba 0,30/GiB, před během doložit jednotlivé trasy/SKU | 37,50 |
| Firestore uložená data/indexy | 10 GiB-měsíců | 0,117/GiB-měsíc | 29,25 |
| Logy | 1 GiB | 0,50/GiB | 12,50 |
| Auth | 100 MAU | konzervativně 0,0055/MAU i pod bezplatným pásmem | 13,75 |
| App Check / provider / generátor | bez placené atestace, Geoapify/SMS či cloudového generátoru | 0 v tomto vymezeném scénáři | 0 |
| Deployment, secrets, artefakty, monitoring a zbytková režie | vymezená rezerva; samotné mazací operace již výše | 2 USD navíc | 50,00 |
| **Celkem** | **návrhové množství, ne naměřená spotřeba** | **14,6909 USD** | **367,2725** |

Navrhuji **600 Kč bez DPH**, z toho 30 % (=180 Kč) nepřidělit plánované práci:
alokace 420 Kč, uvedená aritmetická obálka 367,2725 Kč se do ní vejde. Původní
zkoušená varianta 500 Kč by měla alokaci jen 350 Kč a nevyhověla; nezvyšujeme
kvůli tomu odhadované výkonové kapacity. Kurz 25 je výslovný plánovací
parametr, nikoli ověřený tržní kurz či tvrzení o fakturaci v Kč. Částka není
očekávaná útrata ani již schválený limit. Po upřesnění účtu/měny/SKU a rozkladu
dvou paušálních rezerv se výpočet zopakuje; nedoložené položky zůstávají null
a spuštění se nepovolí. Rozpočet pokrývá právě jeden scénář a jeho životní cyklus.

CPU/RAM rezervace záměrně počítá konzervativně, nepředpokládá úsporu souběhem.
Opakované transakce a index entries je potřeba omezit/ocenit na serveru;
klientský limit 10 000 volání sám neomezuje jejich účet. Implementace musí
doložit maximální práci pro konkrétní dataset a přidělit ji před požadavkem.
Měřené průměry emulátoru tuto mez nenahrazují. Pokud ji nebo monitoring nelze
doložit, následuje nové přepočítání plánu, nikoli spuštění na odhad.

Rezerva 2 USD předpokládá nejvýše 8 sestavení po 10 min na e2-standard-2,
2 GiB-měsíce artefaktů, dvě nové verze secrets na nejvýše měsíc, nejvýše
10 000 secret access a žádné placené image-scanning/custom-metric/trace
balíčky. Cloud Build vyšší sazba, další buildy nebo jiné služby vyžadují
přepočet. Monitoring/systémové metriky a případné placené čtení se rozepíší
před spuštěním. Žádná neznámá složka nesmí být pro konečné schválení nula.
[Build](https://cloud.google.com/build/pricing),
[artefakty](https://cloud.google.com/artifact-registry/pricing),
[secrets](https://cloud.google.com/secret-manager/pricing),
[observability](https://cloud.google.com/products/observability/pricing),
[Auth cenové pásmo](https://cloud.google.com/identity-platform/pricing),
[App Check](https://firebase.google.com/pricing).

### E. Zastavení, úklid a rozhodovací brány

Před novou prací zastavit při nedostatku společné rezervace, 420 Kč plánované
alokace, 8 000 měřicích / 10 000 všech pokusech, 30 minutách generování nebo
ztrátě dohledu nad metrikami na 30 s. Nesprávný cíl/app/revize, bezpečnostní
chyba, duplicita, OOM, vyčerpaný lease či ruční STOP zastavují ihned. Zachovat
také výkonová okna z oddílu 7. Čas monitorovat nezávislým watchdogem; limit
instancí nebrat jako přesnou okamžitou hranici ani odvolání probíhajících volání.
Omezené ověření výsledků a úklid mají rezervaci před prvním požadavkem.

Volitelnou další vrstvu tvoří projektové spend caps zvlášť pro účtované Run/
Functions služby, pokud se potvrdí jejich dostupnost. Nenahrazují limit
Firestore a zbývajících služeb. Alert-only budget v měně účtu upozorňuje,
negarantuje maximální účet. Tento návrh neslibuje okamžitý hard billing cap.

Po jediném běhu zastavit generátor, ověřit nejvýše 202 kořenů / 10 komentářů /
1 hlášení a jejich indexy, archivy, receipts a počty proti manifestu.
Nejprve exportovat jen agregované výsledky a kontrolní hashe, bez tokenů,
kontaktů a textů. Odvolat testovací debug token, přihlášení i IAM přístupy;
smazat 100 vymezených Auth účtů a testovací zdroje, Functions, build bucket
a artefakty/secrets podle přesné inventury. Před rušením celého dočasného
projektu znovu ověřit jeho number, manifest a že v něm nejsou cizí data.
Navržené dokončení do 24 h; při selhání úklidu držet incident a kontrolovat
doběh nákladů, neoznačit samotný konec skriptu za konec účtování.
DEV/produkční data, jejich retenční termíny a původní pending žádost se nemění.

**Schválený místní implementační balík A:** místní explicitní
projektový profil, oddělený cloudový adaptér/časový plán, bootstrap/inventura/
úklid a cenový manifest za vypnutou volbou; testy záměny projektů, reálného
SDK kontraktu proti vlastním mockům/emulátorům, token lifecycle bez živých
tokenů, operation bounds, STOP/restart/duplicit a souběhu. Zachovat generace,
právní verzi, role a retence; dokumentace, evidence a jeden společný push/úplné CI.
Bez projektu, účtu, klíče, provider volání, živého SDK/Firebase zápisu a nasazení.

**Brána B:** teprve poté konkrétní schválení nového projektu/billing účtu,
ověřeného cenového manifestu a provozních parametrů, IAM/secrets/debug app,
přesného instalačního zdroje s úplným CI a živého běhu/úklidu. Dnešní plán
nemá vymyšlené budoucí SHA/digesty. Ruční klientský test není pro A potřebný;
pro B může být potřeba bezpečné připojení billing účtu či potvrzení v konzoli.

Ověření návrhu: existující `costEnvelope` spočítal 367,2725 Kč / alokaci
420 Kč, `arithmeticFits:true`, stále `executionAllowed:false`. Obě paušální
rezervy a billing SKU zůstávají výslovnými předběžnými předpoklady. Vstup a
výstup jsou místně v build/cloud-capacity-first-cost-{input,result}.json.
29/29 cílených testů kalkulátoru, CI scope a metrik prošlo; dokumentační
kontrola i přepočet stupnic bez změny vah/stavů. Změnila se jen dokumentace,
žádný zdroj aplikace/nástrojů; nové úplné CI ani webový build se nespouštěly.

<a id="local-A-results"></a>

## 12. Místní balík A – dokončený a ověřený úplným CI

V samostatné pracovní kopii je připravený profil v
`functions/capacity_profile.js`. Výchozí/commitovaná fáze je **off**; env
proměnná ji nesmí zvýšit. Kandidátní chování se testuje explicitním serverovým
parametrem. Konkrétní cílové ID, osm povolených endpointů, prostředky a zákaz
provideru/údržby jsou pevné. Propojené profily archivu/čtení/geografie/fronty,
indexové vazby a resource options wrapperů zachovávají dnešní DEV/produkci.
Nejde o přidání nového projektu na neomezený seznam povolených cílů.

`tools/cloud_capacity_core.mjs` váže zdroj, projekt/app metadata, plán,
budoucí přesné CI a horní operativní vektory digestem. Žádné výstupní pole
nepovoluje utrácení: executionAllowed/liveAuthorized jsou false; neznámé
bounds/SKU/metadata a samostatný živý souhlas jsou blokátory. Cena 600 Kč
zůstává návrhem. Známé mock vektory mají celočíselnou rezervaci včetně retry;
podhodnocenou cenu pod návrhovými jednotkovými sazbami nelze přidělit.
Nejde o nezávislé ověření horního účtu neexistující cloudové instalace.

Jediný trvalý bank/owner sdílí měření, Auth/App Check i lifecycle požadavky.
Pokus se rezervuje před odesláním, nevrací se při nejistotě; probíhající stejná
akce se nesmí pustit paralelně. Restart zachová rezervace, identitu, časový
počátek i původní plán nabídnuté zátěže. Ztracený čas potvrzené akce se uvede
jako null/missing timing, ne jako 0 ms ani důvod pro nový zápis. STOP/uzavření
či poškozený checkpoint nedovolí novou práci. Používají se ověřené společné
checkpoint/Windows rename/ownership primitivy původního místního runneru.

`cloud_capacity_adapter.mjs` má oddělený callable protokol a přísně vlastní
loopback capability. Arbitrární URL, redirect nebo falešná capability se
odmítají. Veřejný cloudový connector **není připojený**; při žádosti o něj se
skončí před síťovou operací. Budoucí B musí připojit explicitně schválené
veřejné cloudové/identity/provider porty a jejich inventory/revision důkazy;
prosté předání URL místnímu runneru nepůjde. Hlavičky vlastního testovacího
serveru jsou jen místním důkazem; netvrdíme, že dnešní živé Functions takové
hlavičky posílají nebo že byly tímto ověřené.

Časový plán ze `cloud_capacity_schedule.mjs` eviduje nabídnutý i skutečný
začátek, zpoždění fronty a vynechanou akci, souběh nejvýše 100. Pomalá závislost
neposouvá původní offered čas. Při chybě/STOP se odpojí adaptér a doběhnou
pracovníci před vrácením výsledku. Zrychlené testovací hodiny nejsou naměřenou
latencí backendu. Společný plný scénář nad živým API zatím neběžel.

`cloud_capacity_sdk_fixture.mjs` ověřuje **skutečný Firebase Auth a App Check
SDK** proti vlastním lokálním poskytovatelům; všechny ostatní fetch cíle
odmítne před odesláním a scope pak obnoví. Používá zjevně neplatné mock JWT,
nikoli Google atestaci/debug-token exchange. SDK při přihlášení posílá navíc
accounts:lookup; i tento požadavek je samostatně zahrnutý do společných
rezervací a skutečně přijatých lokálních HTTP požadavků. Ověřená je obnova,
cache/souběh, oddělení UID/projektu/app i navazující lokální callable. Neukládají
se tokeny ani texty, jen identifikátory/hashe/jednotky a časy.
Node Auth používá vlastní fetch provider, takže samotná výměna globálního
fetch nestačí. Fixture připojuje a následně obnoví i tento interní SDK port;
regrese porovnává rezervované pokusy s počty skutečně přijatých signin,
lookup, refresh a App Check požadavků. Ztracená odpověď identity i selhání
zápisu checkpointu zastaví další síťovou práci. Při aktualizaci SDK musí tyto
testy zůstat zelené; nejde o navrženou klientskou API integraci do aplikace.

`cloud_capacity_operator.mjs` vytváří pevný **resource-intent plán** a řídí
instalaci/inventuru/úklid po nejvýše 50 položkách. Zachovává celý stávající
indexový katalog a jeho hash, bez TTL změn; dvě secrets jsou pouze metadata
záměru, žádné hodnoty klíčů nevznikají. Obsah se musí zakládat běžným writerem,
ne kopií zdroje/indexu. Lokální intent installed znamená stav modelu/plánu,
nikoli existující Cloud Functions nebo Auth uživatele. Transakční store je
pouze vlastní paměť nebo výslovný Standard emulátor 127.0.0.1:8080 /
shoutout-rules-test, ve vyhrazeném capacityPreparationLocal namespace.
Ověřuje cizí/změněné položky ve stejné transakci, souběh, opakování a restart;
ukončený úklid je terminální. Připojení reálných správních API patří do B,
není to automaticky povolený apply do nového projektu.

Příkaz `node tools/cloud_capacity_prepare.mjs plan` z čistého commitu uloží
manifest, instalační intent a cenový návrh do build/capacity-preparation/SHA.
`prices` pouze vypíše návrh. Neexistují akce login/apply/deploy/run; žádné
credentials se nehledají. Nevytváří se další knihovna nebo Firebase účet.

**Místní ověření:** 258/258 nástrojových testů bez skipů (26 nových);
266/266 aktivních Functions testů, 1 004 integračních scénářů zde správně
skip bez emulátoru; lint prošel. Nová samostatná emulátorová sada má 2/2
úspěšné scénáře: skutečné Firestore transakce intent operátoru a všech osm
callable kontraktů přes lokální HTTP nad současnými jádry, archivem a třemi
generacemi. Ztracená odpověď publikace zachovala jediný zdroj/archiv/receipt;
SDK document reads a pokusy zápisů nepřekročily přidělené testovací vektory.
To neznamená znalost index-entry/SKU ceny nebo bezpečné horní meze libovolného
cloudového dotazu. Tyto blokátory se před B musí vyřešit, nikoli odhadnout.

Nový emulátorový scénář byl součástí společného úplného CI.
Aplikace se v tomto úseku nenasazuje. Ruční test ani
živé přihlášení nyní není potřeba, původní obsah/žádosti a retence se nemění.

Čistý lokální zdroj `cabbdba7b65c59979940188c8fa3df621bf759f0` ověřil také
skutečný příkaz `plan`: tři soubory pouze v ignorovaném build, digest manifestu
`72633c12011be42b5d50df3e50e7bddfcf4c55d228772c311ef548062b7e7268`.
executionAllowed i spendingAuthorized jsou false; chybějící živý souhlas,
metadata, CI, horní vektory a cenové podklady zůstaly výslovnými blokátory.
Příkaz `prices` reprodukoval návrhových 367,2725 Kč, nikoli schválenou útratu.

**Uzavření A:** společný zdroj `94f132624bec0b3a5c0491dd477a1562c486c03f`
má [úspěšné úplné CI 46711306828](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46711306828).
Prošly klientské/browserové testy, nástroje, nová samostatná kapacitní sada,
Functions lint/testy, všechny navazující emulátorové sady a sestavení webu.
Oba stažené reporty feed-read-optimization a capacity-current uvádějí přesně
toto sourceCommit; jsou výslovně místními/emulátorovými měřeními, nikoli
cloudovou kapacitou. Pracovní kopie kontrolovaného zdroje byla čistá.
Žádný cloudový projekt, účet, klíč či provider volání nevznikly, nic se
nenasadilo a main/DEV/produkce zůstaly beze změny.

**Nejbližší krok:** před B doplnit konkrétní projektová a billing metadata,
ověřené provozní/cenové vektory a přesný plán skutečných správních a identity
portů. Teprve samostatný souhlas dovolí jejich živé připojení, instalaci a
jediný vymezený běh/úklid. Tehdejší návrh 600 Kč nahrazuje schválený limit
1 000 Kč podle oddílu 13. Cíl 5 000
aktivních relací, produkční škálování i cloudová akceptace zůstávají otevřené.

<a id="budget-approved"></a>

## 13. Schválená fakturace a izolovaný projekt – 1. prosince 2026

Vlastník po vysvětlení zvolil „použij stávající DEV – limit je 1000 kč“.
Jde o stávající **fakturační účet** DEV pro oddělený projekt, nikoli zátěž
nad samotným DEV. Limit pro celý experiment bereme konzervativně jako
**1 000 Kč včetně případné daně**, ne měsíční navýšení provozu aplikace.

Skutečně provedeno a následně ověřeno:

- Přihlášení do připnutého Firebase CLI 15.31.0, Node 22.23.4. Starý neplatný
  uložený alias CLI se nepoužil; všechny mutace měly výslovný přesný cíl.
- Vytvořen projekt `shoutout-capacity-20261201`, number `256947301604`,
  display name `ShoutOut capacity 2026-12-01`; Firebase resources přidané.
  Firebase automaticky zaregistroval také prázdný identifikátor Hosting site;
  žádný web se tam nesestavoval ani nenahrával.
- Projekt byl připojen ke stejnému aktivnímu billing účtu jako DEV;
  jeho měna je **CZK**. Celé ID účtu a soukromá inventura zůstávají mimo Git.
- Jen v novém projektu zapnuté `billingbudgets.googleapis.com`.
  Založen a následným GET ověřen alert-only budget, filtrovaný výhradně
  na `projects/256947301604`, s vyloučením kreditů a prahy 50/70/90 %.
  Jeho částka je **826,44 Kč před daní**: při plánovací 21% rezervě jde
  o 999,9924 Kč. Nejde o ověření skutečného daňového profilu vlastníka.
  Kalendářní měsíční alert nesmí resetovat celkový limit experimentu.
- Zatím **0 nasazených Functions, 0 nových Auth účtů a 0 zátěžových běhů**.
  Firestore, podpisové klíče, runtime/signing účty ani testovací app ještě
  nevznikly. Výchozí zdrojové přepínače zůstávají off.

DEV/produkční aplikace ani jejich prostředky se neměnily; z DEV se jen
četla fakturační metadata. Na stávajícím účtu přibyl pouze výše vymezený
testovací projekt a jeho vlastní budget. Upozornění není hard cap a neukončí
probíhající požadavky. Technické rezervace, zastavení generátoru a vymezený
úklid musejí fungovat nezávisle.
[Budgety](https://docs.cloud.google.com/billing/docs/how-to/budgets),
[ověření billing účtu](https://docs.cloud.google.com/billing/docs/reference/rest/v1/billingAccounts/get).

### Nový cenový podklad

Čtením veřejného Cloud Billing Catalog API byly získané úplné stránky SKU
pro osm relevantních služeb v měně CZK, bez změny tarifu nebo závislosti
na bezplatných pásmech. Některé Firestore položky mají serviceRegions global,
ale správný Frankfurt v geoTaxonomy; samotný první filtr podle serviceRegions
by je chybně vynechal. Jednotky jsou ceny za count/s/GiB-s, nikoli za grafické
displayQuantity 100 000 operací.

| Složka | Ověřené SKU | Hrubá veřejná CZK sazba bez free tier |
|---|---|---:|
| Firestore Standard Frankfurt čtení | A426-F0CD-D571 | 0,000008682 / operaci |
| Zápisy | 9D00-3C45-7776 | 0,000026048 / operaci |
| Mazání | D75A-8C75-253A | 0,000002894 / operaci |
| Úložiště | 18DA-09F6-A838 | 2,604864599 / GiB-měsíc |
| Run CPU Tier 2 request billing | 085C-A237-027A | 0,000748063 / vCPU-s |
| Run RAM Tier 2 request billing | 600C-3782-6708 | 0,000077923 / GiB-s |
| Run požadavky | 2DA5-55D3-E679 | 0,000008905 / požadavek |
| Log storage | 143F-A1B0-E0BE | 11,131899999 / GiB |
| Auth Tier 1 | 25AA-EC24-EA10 | nejvyšší placené pásmo 0,122450899 / MAU |

Při původních návrhových množstvích a zachování konzervativních 7,50 Kč/GiB
za přenos a 50 Kč za sestavení/úklid/tail vychází **336,646915889 Kč před
daní / 407,342768226 Kč s plánovací 21% rezervou**. Do 70% pracovní alokace
700 Kč z celkového limitu se aritmeticky vejde. Množství nejsou naměřenou
spotřebou ani prokázanou horní mezí serverových retry/index entries. Zbývající
monitoring/tail a skutečný daňový profil je nutné odlišit od předpokladů;
výpočet sám zátěž nepovoluje. Původní technické rezervace se tím nezvyšují.
[Catalog API](https://docs.cloud.google.com/billing/docs/reference/rest/v1/services.skus/list),
[Firestore účtování](https://firebase.google.com/docs/firestore/pricing),
[Run pricing](https://cloud.google.com/run/pricing),
[plánovací podklad standardní sazby DPH](https://portal.gov.cz/en/informace/general-rules-and-vat-rates-INF-205).

Místní důkazy v pracovní kopii: build/capacity-live-setup.json,
capacity-project-create.log, cloud-capacity-billing-observation.json,
capacity-billing-permissions.json, capacity-CZK-cost-review.json a osm
capacity-skus-*-CZK.json. Žádné tokeny ani hodnoty klíčů se neukládaly do reportu.
Zátěžový manifest A zůstává nevykonatelný; finanční volba jej sama neodemkla.

<a id="live-b-proposal"></a>

## 14. Společný navazující balík B – kapacita, škálování a retenční dluh

Jeden společný implementační a ověřovací úsek nad hotovým A, s kontrolními
body uvnitř; žádné automatické vydávání dalších stupňů nebo produkce.
Rozpočet a stávající billing účet znovu neschvalujeme.

### Přesný navrhovaný rozsah

1. Připojit skutečný cloudový/identity a správní transport za dosavadní
   fail-closed brány. Svázat manifest s number 256947301604, budoucím app ID,
   přesným zdrojem/úplným CI, cenovým podkladem, povolenými RPC a jejich
   společnými rezervacemi. Doložit horní práci dotazů/retry/index entries;
   při nedoložené nebo nevyhovující obálce nezahájit zátěž.
2. Připravit čistou instalaci Standard Firestore europe-west3, tří generací,
   potřebných control dokumentů a katalogu 17 composite / 26 field override
   definic bez TTL změn; žádný obsah DEV se nekopíruje. Nejprve ověřit,
   které indexové definice patří osmi měřeným endpointům, bez vydávání
   odlišného živého katalogu bez nového plánu/digestu.
3. Vytvořit samostatné runtime a testovací signing service accounty v tomto
   jediném projektu. Runtime pouze roles/datastore.user,
   roles/firebaseauth.viewer a secretAccessor na každém ze dvou vlastních
   secrets. Generátor může podepisovat vlastní custom tokeny přes IAM
   tokenCreator jen na testovacím signer účtu; žádné JSON privátní klíče.
   Build a spravované Functions agenty zachovat oddělené od runtime,
   bez udělení obecného Editor runtime účtu. Standardní callable HTTP
   invoker zůstane veřejný jen u těchto osmi endpointů, Auth/App Check
   a dnešní aplikační oprávnění zůstanou vynucené.
4. Dva nové samostatné projektové 32bytové signing secrets a jedna testovací
   Firebase web app / registrovaný App Check debug token. Nikdy nekopírovat
   DEV secret ani nevypínat globální App Check; nevydávat debug atestaci
   za reálná zařízení.
5. Po úspěšném úplném CI přesných aktivačních zdrojů nasadit pouze osm Functions
   z oddílu 11: europe-west3, CPU 1, RAM 512 MiB, min 0, max getFeedPage 5 /
   ostatní 2, concurrency 8, timeout 15 s. Bez Scheduleru, event triggerů,
   Geoapify, Storage loga, dalšího Hosting deploy nebo změn DEV/produkce/main.
6. Právě první stupeň: nejvýše 100 nových syntetických Auth identit s profily,
   výslovně syntetickým právním fixture a vlastními autorskými vazbami;
   200 počátečních Shoutů přes běžné writery, dále nejvýše 2 publikace,
   10 komentářů, 1 hlášení, 200 reakcí a 100 záložek podle původního plánu.
   Žádné resetování kvót ani skutečné právní souhlasy lidí.
   Čas 120 s náběh / 600 s aktivita / nejméně 120 s zotavení, bez automatického
   druhého běhu a s dosavadním STOP. Následně ověřit a uklidit pouze nově
   vymezené účty/data/prostředky. Podklady pro ověření mohou obsahovat jen
   hashe a agregované statistiky; ne kontakty, texty a tokeny.
7. Současně místně připravit vyhodnocení cloudových latencí/front/CPU/RAM,
   cache a retry pro návrh škálování. Nesazovat emulátorovou latenci za
   cloudovou ani výsledek 100 relací za důkaz 5 000; další stupně a prostředky
   se schvalují podle skutečných výsledků a zbývajícího celkového rozpočtu.
8. V témže checkpointu ověřit skutečný retenční runner při pokračujících
   přírůstcích, odstávce, restartu a konečném klidu; měřit stáří a odtok dluhu.
   Bez změny dosavadních jobů, 500 prohlédnutých dokumentů/fázi, lease,
   retenčních lhůt nebo 24h klidu. Potřebná změna provozní kapacity bude
   konkrétním navazujícím rozhodnutím podle výsledku.

### Známá retenční hranice k ověření

Současný strop je 50 × 10 = **500 prohlédnutých dokumentů na fázi a běh**,
nejvýše 720 000/den při minutovém spouštění; to není garantovaný počet mazání.
Pokud by profil 5 000 relací/10 minut běžel nepřetržitě, jeho 15 650 nových
receipts na okno znamená **1 565/min**, tedy více než tento nominální strop.
Takovou trvalou zátěž dosavadní konfigurace nemůže odčerpat ani před započtením
platných/vadných položek, výpadků, času a 24h klidu. Je to podmíněná aritmetika,
nikoli předpověď návštěvnosti nebo nový počet denně aktivních lidí.
Dosavadní úspěšný odtok izolovaných 1 001 receipts + 501 read bloků sám tuto
průběžnou kapacitu nedokazuje. Výsledek společného B proto nesmí označit
maintenance-capacity nebo autoscaling za hotové pouze kvůli úspěšnému pilotu.

Vlastník výslovně schválil celý balík B odpovědí na
`call_461fe16d71564391b486d047dfbffe6d`. Ve stejném rozsahu se znovu
neptáme. Finanční limit 1 000 Kč se nezvyšuje; ruční test ani hesla nepotřebujeme.
Pět použitých předdefinovaných rolí a požadované permissions byly ověřené
čtením IAM roles API; zatím nebyly těmto budoucím účtům přidělené.

<a id="local-B-controls"></a>

### B – průběžný místní checkpoint nákladových pojistek

Práce pokračuje v izolované větvi; toto není dokončení živého B ani nové CI.
Zdrojový přepínač stále zůstává off. K dosavadnímu prázdnému projektu/budgetu
nepřibyly žádné živé Functions, identity, klíče, databáze nebo zátěžové běhy.

- Serverová pojistka je napojená do skutečných osmi handlerů; v DEV/produkci
  je průhledná. Limity celého požadavku: nejvýše 2 000 rezervovaných čtení
  (download přečtení 500), 450 pokusů zápisů (čtecí API 10 pro jejich dosavadní
  kvóty), pět pokusů transakce a dvě indexové dávky (download pět).
- Kromě proxy transakce sleduje skutečné GAPIC volání přes izolovaný kontext
  souběžné žádosti. Skryté GAX retry jsou vypnuté; další SDK stream/transaction
  pokus spotřebuje znovu obálku. Pinned Firestore SDK 9.4.0, deadline práce
  12 s a timeout jednotlivého RPC nejvýše 3 s. Odlišný SDK tvar je chyba.
- Jediný jinak neomezený adresářový dotaz má pro tento nový fixture strop
  202 buněk. Transakční soukromý ledger nepustí více než 202 publikací,
  10 komentářů a jedno hlášení; upload je omezen na 32 různých značek na účet.
  Tím se doloží velikost syntetického indexu, nikoli libovolné živé databáze.
  Před cloudem stále zbývá inventura a skutečné Query Explain; emulátor neměří
  účtované index entries. Výsledný JSON má nejvýše 256 KiB.
- Samostatný artefakt exportuje jen osm povolených callables. Opravený
  archivační profil zachovává dostupnost identity purge kontraktu i v capacity
  projektu, ale nezapíná údržbu ani nevytváří Scheduler.
- Připraven skutečný HTTPS port a pevná správní brána pro tento projekt,
  source/full CI/app/number binding, omezený IAM helper a hashový journal.
  Ztracená správní odpověď se automaticky neopakuje; nejdřív inventura.
- Úklid má 650 rezervací po nejvýše 50 čteních/50 smazáních přidělených před
  zátěží. STOP je nevrací a dovolí jen jejich vymezené dočerpání. Nejistá
  odpověď vyžaduje doloženou inventuru; není důvodem k refundaci či novému seedu.
- Skutečný Auth/App Check SDK adaptér je místně ověřený proti vlastním mockům:
  dvě podpisové žádosti, dvě přihlášení, dva lookupy, jedna sdílená App Check výměna;
  nejedná se o skutečné cloudové identity či atestaci reálného zařízení.

Dosavadní lokální kontroly: 19 cílených testů pojistek/core/live portu,
2 SDK identity regrese a tři emulátorové scénáře. Plná místní sada Functions
má 272 aktivních testů bez chyb (1 007 integračních skipů mimo emulátor),
dosavadní sada nástrojů 258/258; nové testy se přidávají do společného CI.
Lokální logy jsou v build/capacity-B-*.log. Nejsou náhradou přesného úplného CI.

Skutečný retenční runner zpracoval 4 002 syntetických receipts při přírůstcích,
odstávce a obnovování runtime. Při 600/min uklidil po 500 a dluh rostl o 100/min.
Po dokončení původního cutoffu zůstalo 2 400 novějších prošlých záznamů, které
čekaly na konec 24h klidu; pak se omezenými kroky uklidily. Nový jednotlivý
záznam během dalšího klidu rovněž zůstal do příštího průchodu. Konečný dluh 0
po zastavení přírůstků neznamená dostatečnou souběžnou kapacitu. Parametry,
retence ani oba skutečné DEV joby se neměnily; návrh jejich kapacity zůstává
součástí závěrečného vyhodnocení B, nikoli automatickou úpravou provozu.

### Navazující společný místní checkpoint B

Připravený instalační orchestrátor má přesný plán 17 složených indexů a
26 konfigurací polí. Dvě existující TTL volby ze sdíleného katalogu odstraňuje
z instalačního plánu: do nového projektu posílá pouze indexConfig. Vytváří
vlastní controls a podpisové klíče, povolené identity/IAM a testovací app.
Částečně dokončená instalační fáze zůstává zastavená do doložené inventury;
neopakujeme naslepo vytvoření klíče, app nebo indexů.

Připravený operátor kohorty zakládá přesně 100 ověřených syntetických identit
a 400 profilových/právních dokumentů. Jde výhradně o označené testovací
fixture, nikoli souhlasy skutečných uživatelů. Po nejasném importu nebo
profilovém zápisu nejprve porovná skutečnou inventuru. Správní port trvale
zaznamená jediný import a nedovolí novou kohortu ani mazání jiných UID.
Klientské registrace/mazání budou zavřené jen v tomto novém testovacím
projektu; administrativní import a vymezený úklid zůstávají dostupné.
[Kontrakt Auth permissions](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v2/Config#Permissions).

Seed připravuje 200 normálních publikací přes createShout, nejvýše osm
současně. Zachovává 120sekundový odstup dvou publikací téhož účtu, ověřuje
payload skutečným validátorem a neobchází kvóty. Ztracená odpověď zachová
stejný požadavek; obnova nevytváří nový Shout místo již dokončeného.
Obsahové dokumenty nevytváří administrativním zápisem.

Workflow nyní používá skutečné podepsané stránky, B2 přenos 32 značek,
teplou cache a čtyři pohybové požadavky. Pro dvě platné stránky po obnově
výslovně přidává další stránku na relaci: **2 113 plánovaných událostí +
100 dodatečných HTTP požadavků**, před pokračováním, retry a setupem.
Tyto požadavky mají vlastní rezervace. Journal se zapisuje po jednotlivých
relacích; neuchovává Auth/App Check tokeny ani načtené texty. Výsledky
navazujících požadavků se potvrdí trvale před bankovním potvrzením, takže
restart neztratí doplněnou stránku.

Artefakt vyžaduje skutečně čistý checkout přesného commitu, porovnává serverové
moduly/lockfile i odvozený package.json a exportuje pouze osm callables.
Ověřuje také skutečná metadata runtime účtu, prostředků, source/app/number
a konkrétní verze vlastních secrets; samotný úspěch deploy příkazu nestačí.
Čerstvá control kontrola a kontrola v každé zapisující transakci zastaví další
účinek po pauze. Případná přímá mutace mimo transakci se odmítne.

<a id="movement-time-fix"></a>

**Potvrzená a opravená chyba pohybu společného jádra:** movement-state
porovnával i now, které recenter správně posouvá. Průchod s postupujícím časem
proto odmítal již načtené karty, přestože jejich původní snapshot zůstal stejný.
Po konkrétním schválení call_30708a27f65143b28ce80deda4fea658 vyžaduje stejný
účet/projekt, generaci/inkarnaci, původní readTime, filtry, přečtení a hodinový
konec relace; nově dovoluje rozdílný **serverem podepsaný** čas okolí.
Regrese ověřuje dvě stránky/dva přesuny, odstranění expirované karty a
nepřimíchání nově publikovaného zdroje, odmítnutí cizích vazeb a konec lease.
Oprava je zatím pouze místní; v tomto B se smí nasadit pouze do capacity
projektu po úplném CI, nikoli nyní do DEV/produkce.

Aktuální místní nástrojová sada prošla **279/279**, Functions **274 aktivních /
1 010 integračních skipů mimo emulátor / 0 chyb**; lint bez chyb.
Společná emulátorová sada prošla **6/6**, následný zpřísněný pohyb/guard
průchod **4/4** bez skipů. Jeden úplný workflow nad 200 zdroji/100 autory
zpracoval 24 událostí a jednu výslovnou další stránku. Nejde o 100 cloudových
relací, skutečnou atestaci, síťovou latenci nebo finanční fakturu.
Původní emulátorová těla jsou laboratorní větší zátěž; normální seed respektuje
serverový limit textu. Měření cloudového přenosu se provede nad skutečným seedem.
[Agregované místní výsledky a kontrolní hashe](../benchmarks/CAPACITY_B_LOCAL_2026-12-01.json).

Zbývá dokončit společný spouštěcí vstup, obnovitelnou inventuru nedokončené
instalace, skutečný vymezený úklid a dohled/metriky, revizi a přesné úplné CI
aktivačního zdroje. Pak instalace/IAM/identity, skutečné Query Explain a první
cloudový běh s úklidem. **Zátěž stále neběží, zdrojový přepínač je off**;
žádný bod kapacitní akceptace tím není uzavřený. Schválený rozsah i celkový
limit 1 000 Kč zůstávají; pokračování už nevyžaduje nový souhlas.

### Navazující místní obnova instalace

Základ výše je pushnutý jako `5cad3309561af068b51984798551e378fcc95b8d`;
[úplné CI 46748263430](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46748263430)
úspěšně prošlo včetně nových B kontrol, všech předepsaných sad i webu.
Následující změny nejsou součástí tohoto CI ani živého prostředí.

Instalační checkpoint nově uchová dokončené kroky aktuální fáze. Po ztracené
odpovědi obnovovací nástroj pouze čtením ověří skutečný výsledek; při chybějícím,
nejasném či odlišném zdroji nic znovu nevytvoří. Potvrzené kroky se při návratu
nemutují podruhé. Nedokončený IAM zápis po restartu získá novou policy/etag
a zachová i souběžně doplněné vazby; dokončený CAS se znovu neposílá.
Soukromý instalační soubor může do dokončení držet původní symetrické klíče
a nevyřízené požadavky, aby nevznikl jiný klíč při opakování. Po dokončení se
dočasné klíče a kroky odstraní. Nejde o privátní JSON klíče service accountu;
hodnoty se nikdy netisknou ani nezapisují do veřejného reportu/Gitu.

Pět nových regresí a společná cílená sada **14/14** ověřily pozitivní inventuru,
odmítnutí odlišného zdroje, původní hodnotu secretu, obnovení konečného atomického
control zápisu a IAM změnu mezi procesy. Zůstává pouze místní mock transport;
skutečné provider odpovědi a zapojení do společného operátoru ještě zbývají.

U App Checku metadata výpisu neobsahují UUID tokenu. Obnova z metadat tedy
ponechá výslovný požadavek úspěšné výměny uloženého UUID přes skutečný SDK
před prvním workload požadavkem; samotný nalezený název není atestace.
[Kontrakt debugTokens.list](https://firebase.google.com/docs/reference/appcheck/rest/v1/projects.apps.debugTokens/list).
Neaktivuje se přepínač a nevzniká živý zdroj, nový účet ani nákladový běh.

Následná hranice kapacitního wrapperu ověřuje také syntetický ověřený e-mail
a přesné expectedUserId před prvním čtením controlu či mutací upload ledgeru.
Skutečný správní transport při zdrojové fázi off odmítá mutace ještě před
načtením přístupových údajů; nadále dovolí čtecí inventuru a místní mock testy.
Sada guard/správní port/obnova prošla **20/20**, lint bez chyb. Tyto doplňky
zatím mají pouze místní ověření a čekají na společný push/CI navazujícího balíku.

<a id="local-B-operator-checkpoint"></a>

### Společný místní operátor – kontrolní bod 2. prosince

Připravený REST deployer sestaví deterministický ZIP ověřeného čistého zdroje,
připne skutečnou generaci/MD5 nahraného objektu a vytvoří osm Functions postupně.
Ztracený upload ověří metadaty; nevyvolá druhý upload ani opakovaný create/PATCH.
Po každé Function vyžaduje samostatnou kontrolu buildu a nákladů před další.
Bucket, build, IAM a zdrojové vazby jsou omezené na schválený dočasný projekt.
Příkazový vstup zatím spojuje plán, instalaci, čtecí obnovu, status, artefakt
a místní STOP; živý deploy/run/finální úklid do něj ještě nejsou zapojené.

Společné jádro běhu spojuje 650 předem hrazených úklidových rezervací,
identity, seed, kontrolu připravenosti po 200 publikacích, měření a následné
pozorování. Dohled běží i během čekání při seedu; STOP a ztráta metrik zastaví
novou práci. Vlastní evidence vzniká před odesláním vytvářecí akce a uchovává
jen ID/cesty/hash, bez textů a tokenů. Emulátor ověřil její shodu se skutečnými
Shouty, komentáři, hlášeními a archivy včetně ztracené odpovědi.

Pozorování skončí nejdřív po celých 120 + 600 + 120 sekundách a současně
nejméně 120 sekund po poslední dokončené odpovědi. Samotné dokončení
naplánovaných akcí již tento interval nezkrátí. Správní práce nemůže spotřebovat
posledních 650 z celkových 1 400 správních požadavků určených pro úklid.
Metriky se čtou omezeně po jedné každých 10 sekund; ukládají původní distribuce,
prázdnost i neúplnost stránky. Dostupnost API není zaměněná za čerstvost bodů:
[Cloud Run](https://docs.cloud.google.com/monitoring/api/metrics_gcp_p_z) i
[Firestore](https://firebase.google.com/docs/firestore/monitor-usage) mohou
metriky zveřejnit se zpožděním. Místní RSS/CPU a zpoždění plánovače jsou
samostatná měření generátoru, nikoli výsledek kapacity serveru.

Instalace uchová původní UID/createTime/etag databáze; kohorta také původní
Auth inkarnace. Opětovné vytvoření stejného UID nesmí přepsat původní důkaz.
Místně je připravené pozastavení writerů přes updateTime CAS, 15s doběh,
inventurní dotazy po nejvýše 50 metadatových záznamech proti deklarovanému
schématu writerů a podmíněné odstranění pouze původní databáze. Samotné přijetí
DELETE není doklad dokončení; je nutná nová 404. Tento díl úklidu zatím není
živě zapojený a nenahrazuje závěrečnou kontrolu cizích dat/prostředků.

**Ověření:** 307/307 nástrojových testů bez skipů, 7/7 společných emulátorových
testů bez skipů a lint bez chyb. [Agregovaný důkaz a hashe zdrojů](../benchmarks/CAPACITY_B_OPERATOR_LOCAL_2026-12-02.json).
Jde o místní/mock/emulátorové výsledky, nikoli cloudovou latenci, fakturu nebo
akceptaci 5 000 relací. Zdroj zůstává off. Čtecí kontrola 1. prosince 23:11 UTC
potvrdila projekt/number ACTIVE a obě API DISABLED. Databázový/funkční výpis
vrátil 403; není vydávaný za úspěšnou inventuru s nulovým počtem prostředků.
Žádný instalační zápis ani zátěž se v tomto kroku neprovedly.

Zbývá propojit správní deploy/run/finální úklid do příkazového vstupu, doložit
skutečné build/cenové a indexové meze, ověřit úplné odstranění dočasných
prostředků, provést revizi a přesné úplné CI aktivačního zdroje. Teprve potom
schválené živé B v izolovaném projektu. Souhlas i 1 000 Kč zůstávají platné;
DEV/produkce, Auth účty a jejich původní data se nemění.

<a id="local-B-build-cost-checkpoint"></a>

### Navazující buildové ceny a příkaz deploy

Příkazový deploy je místně propojený s předchozím operátorem. Před každým
create rezervuje právě jeden nepozorovaný build; další nepustí bez skutečného
readbacku předchozího. U hotového buildu kontroluje jeho vlastnictví, stav,
typ stroje a čas, odmítá neznámý stroj/private pool či změněnou inkarnaci.
CZK cenu odvozuje z úplného čerstvého katalogu Frankfurtu bez předpokladu
volných kreditů; připočítá časovou rezervu. Po všech osmi buildech musí jejich
součet zůstat nejvýše 50 Kč z dosavadní přípravné rezervy, jinak měření nepovolí.
Bootstrap a pozdější měření jsou oddělené: dražší dokončený build nevyvolá
další build ani zátěž. Celkový schválený rozpočet 1 000 Kč se nezvyšuje.

Podklady: [ceník Cloud Build](https://cloud.google.com/build/pricing) a
[výchozí stroje/časový limit](https://docs.cloud.google.com/build/docs/build-config-file-schema).
Nejde o záruku okamžitého účetního stropu; neznámý či nesplněný kontrakt
zastaví další kroky a vyžaduje vyhodnocení/úklid. Skutečná provider odpověď
ani finální nákladové meze tím zatím nejsou živě doložené.

Navazující místní kontrola má **311/311 nástrojových testů bez skipů**, včetně
propojení příkazu s cenovým readbackem. Předchozí společných **7/7 emulátorových
testů** a lint zůstávají platné; v tomto doplňku se serverové jádro neměnilo.
[Důkaz obsahuje oba místní kontrolní body](../benchmarks/CAPACITY_B_OPERATOR_LOCAL_2026-12-02.json).
Zdroj je stále off, bez push/aktivačního CI či živého deploye a nových dat.
Zbývá finální příkazový run/úklid, úplné indexové/nákladové ověření, revize
a přesné aktivační úplné CI před schváleným cloudovým průchodem.

<a id="local-B-teardown-checkpoint"></a>

### Úplný místní úklid, připravenost a vyhodnocení

Navazující společný balík doplnil skutečné transportní adaptéry úklidu:
pozastavení writerů s doběhem, inventuru celé databázové hierarchie po 50
metadatových záznamech, kontrolu původních Auth inkarnací a podmíněné odstranění
původní databáze. Dotaz vybírá všechny vnořené kolekce, nikoli pouze seznam
předpokládaných názvů. Skrytý cizí záznam pod jinak povolenou cestou úklid
zastaví. [CollectionSelector](https://docs.cloud.google.com/firestore/docs/reference/rest/v1/StructuredQuery)
umožňuje vynechat collectionId; tento konkrétní REST průchod je ověřený také
skutečným emulátorem na 263 záznamech a přidaném nepovoleném potomku.

Samostatné fáze ověřují vlastní Functions, buildy, zdrojové ZIPy a jejich
generace/MD5, buckety a jejich projektové číslo, spravované úložiště artefaktů,
vlastní secrets, servisní účty a App Check token. Neznámý prostředek zastaví
mazání. Aktivní vlastní build se nejprve zruší. Úklid pak odpojí fakturaci
pouze testovacího projektu a požádá o jeho odstranění. Stav DELETE_REQUESTED
je výslovně odlišený od fyzického smazání a vypořádání pozdější faktury:
[životní cyklus projektu](https://docs.cloud.google.com/resource-manager/docs/delete-restore-projects).
Před vypnutím projektu se trvale uloží důkaz nepřítomnosti dat/identit;
návrat proto nevyžaduje číst již vypnutou databázi.

CLI `cleanup` používá již založený manifest/bank a původních 650 předem
rezervovaných úklidových pokusů i po STOP. Ztracený DELETE se neposílá znovu;
čerstvá inventura musí doložit jeho výsledek. Zachová se nákladová rezervace
a rozlišení neznámé původní odpovědi. Převzetí místního zámku dovolí jen
prokazatelně ukončený původní proces. Tento vstup je určen pro existující běh;
úplné zapojení návratu z částečného bootstrapu před vznikem manifestu ještě
zbývá před aktivací.

Připravenost kontroluje všech osm Functions, přesný projekt/number/databázi,
READY schémata složených indexů a explicitních výjimek bez TTL i celý obsah
po seedu. Query Explain vyžaduje skutečné provider execution counters;
emulátorové počty dokumentů se za tyto údaje nevydávají. Explain smí číst jen
ID, nejvýše 202 dokumentů; inspekční požadavek předem rezervuje 250 čtení.
Podklad běžného úklidu zůstává po 50. Aktuální kontrola běžících prostředků
a cloudový Explain zatím neproběhly.

Historické správní pokusy se před měřením přenesou do společné rezervace bez
vracení kreditu; nové správní a SDK požadavky mají tutéž banku. Vnitřní
přípravná rezerva je 115 Kč před daní, měřicí obálka zůstává 420 Kč:
součet s plánovací 21% daní je 647,35 Kč, pod 700 Kč po ponechání 30% rezervy
z již schválených 1 000 Kč. Jde o konzervativní alokaci, ne doloženou fakturu
ani dokončené ověření všech reálných nákladových mezí.

Vyhodnocení odděluje logické akce, fyzické HTTP pokusy/retry, čekání ve frontě,
časy/velikosti odpovědí a zátěž místního generátoru. Serverové distribuce se
uchovávají celé, chybějící či zkrácené metriky se nezaměňují za nulu.
Závěrečný sběr zachová dohled/STOP po dobu až čtyř minut od poslední odpovědi,
aby obsáhl [zpoždění exportu Firestore](https://firebase.google.com/docs/firestore/monitor-usage).
Průchod 100 relací sám nepotvrdí kapacitu 5 000 relací.

**Místní ověření:** 338/338 nástrojových testů v celé sadě, následně 11/11
cílených kontrol po zpřesnění inspekční rezervace; 8/8 společných emulátorových
testů, lint bez chyb. [Přesné počty, omezení a hashe](../benchmarks/CAPACITY_B_OPERATOR_LOCAL_2026-12-02.json).
První běh celé sady při souběhu s emulátorem vyvolal 14 skutečných místních
HTTP retry a porušil očekávání ideálního počtu 2 113. Test se neoslabil:
současné testovací soubory jsou omezené na čtyři; vlastní 16 souběžných akcí
fixture zůstalo zachované a celý nový běh prošel.

Zdroj zůstává off. Následuje dokončení příkazového běhu a nákladové brány,
ověření částečného bootstrapu/úklidu, společná revize a přesné úplné CI před
živou instalací a jediným schváleným API během. Žádné cloudové mutace,
nové identity či zátěž se v tomto místním úseku neprovedly. DEV/produkce
ani původní data se nemění; balík B a jeho živá akceptace zůstávají otevřené.

<a id="B-run-admission-ready"></a>

### Společný spouštěč a cenová brána – připravené k aktivačnímu CI

Předchozí zdroj `bda66034b898d071d38a3e6d11aeaef5aa91e4dd` má
[úspěšné úplné CI 46778335703](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46778335703).
Navazující implementace propojuje příkaz `run`, skutečný stage runner,
společnou rezervaci, přípravu kohorty, kontrolu před/po seedu, Query Explain,
závěrečný sběr metrik, úklid a oddělené vyhodnocení. Výstup neobsahuje tokeny.
Před založením kohorty znovu ověří fakturační vazbu, přesné prostředí,
uzavřené veřejné vytváření/mazání Auth identit a uložený objem artefaktů.
Neznámý build, nedostatečná rezerva nebo neúplná inventura běh zastaví.

Příkazový profil je nyní připravený jako `active` pouze pro projekt
`shoutout-capacity-20261201`; tato zdrojová změna sama žádný cloud nezaloží
ani nespouští. Skutečné správní kroky dál vyžadují čistý přesný commit,
jeho úspěšné úplné CI, schválený digest a explicitní projekt/number.
Negativní testy nadále samostatně ověřují explicitní `off` před načtením
přístupových údajů. DEV, produkce i jiné projekty si ponechávají svůj profil.

REST specifikace doplňuje standardní `GCLOUD_PROJECT` a `FIREBASE_CONFIG`
s jediným správným projectId, shodně s `loadFirebaseEnvs` v připnutém
Firebase CLI 15.31.0. Tyto vestavěné hodnoty nepatří do uživatelského dotenv;
readback každé Function je ověří společně se čtyřmi kapacitními vazbami,
CPU/RAM/concurrency a vlastní verzí secretu. Nezakládá se Firebase Storage.

Cenová kontrola vybírá přesná SKU z úplných CZK katalogů nejvýše sedm dní
starých, používá nejdražší sazbu bez volných kreditů a porovnává cenu každého
požadavku s jeho rezervací. Ověří také všechny nalezené evropské cíle
internetového přenosu proti konzervativní alokaci. Aktuální místní katalogy
dávají přípravu **114,34 Kč zaokrouhleně nahoru** v rámci rezervovaných
115 Kč před daní: nejvýše 50 Kč dokončených buildů, úložiště, secrets,
přístupy, další buildové logy a samostatné malé alokace zdrojových objektů
a čtení metrik. Celková obálka zůstává 420 + 115 Kč před plánovací daní;
schválených 1 000 Kč se nezvyšuje. Jde o konzervativní plán, nikoli fakturu.

Objem artefaktů se před měřením skutečně sečte ze všech stránek souborů
jediného vlastního repository, včetně buildových souborů; limit alokace je
8 GiB. Firestore počítá pro cenovou obálku i fyzické maximum dokumentu a jeho
indexových položek pro celou rezervaci zápisů, po dobu jedné hodiny a při
nejkratším 28denním měsíci. To se vejde do 10 GiB-měsíců; řízený běh má limit
30 minut. Při chybě úklidu se výslovně nehlásí nulový další náklad: je nutná
obnova úklidu z uchovaného journalu. Budget je stále upozornění, nikoli hard cap.
[Firestore limity](https://firebase.google.com/docs/firestore/quotas),
[účtování úložiště a indexů](https://cloud.google.com/firestore/pricing),
[seznam souborů artefaktů](https://docs.cloud.google.com/artifact-registry/docs/reference/rest/v1/projects.locations.repositories.files/list),
[čtení metrik](https://cloud.google.com/products/observability/pricing).

Ověřitelné přerušení instalace po založení databáze lze uklidit i před vznikem
aplikace/finálního manifestu: vznikne pouze místní úklidový manifest,
650 rezervací a inventura připouštějící výhradně původní řídicí dokumenty.
Obsah, profily či nečekaní potomci tuto cestu zastaví. Chybějící důkaz původní
databáze nebo nevyřešená odpověď se nejprve musí objasnit příkazem `recover`;
403 ani neaktivní API nejsou důkaz prázdné databáze. Nový Auth účet tato cesta
nezakládá. Funkční test spojil skutečnou banku/stage/dohled s vlastními mock
porty; žádný místní mock není vydávaný za cloudový výkon.

Místně prošlo **349/349 nástrojových testů**, **8/8 společných emulátorových
testů** a lint. Samostatně zůstává doložená aktuální cenová kontrola a
negativní testy měny, zvýšení ceny, zkrácené stránky a změněného projektu.
Po revizi následuje společný push a úplné CI přesného aktivačního zdroje;
teprve pak schválená instalace a jeden API průchod 100 relací s úklidem.
Živá instalace, Query Explain ani zátěž zatím v tomto úseku neproběhly.

Předaktivační čtecí kontrola 2. prosince potvrdila správný projekt/number,
aktivní vazbu na původní CZK fakturaci a vlastní CZK budget. Obě aplikační
API stále hlásí DISABLED. Požadavek s kvótou připsanou testovacímu projektu
odhalil `SERVICE_DISABLED` pro Cloud Billing API; instalační seznam proto
obsahuje i toto obslužné API pro již schválenou kontrolu/odpojení fakturace.
Nejde o změnu tarifu ani o nové oprávnění. Připravený běh 46822490298 byl před
nahrazujícím commitem zrušen, aby nepokračovaly duplicitní kontroly.
Navazující test také odmítá stroje N1 bez vlastního cenového podkladu; pouze
známý počet CPU není důkaz sazby E2. Cílená sada instalace/cen/příkazu/běhu
prošla 18/18. Žádné cloudové změny tato čtecí kontrola neprovedla.

<a id="live-installation-iam"></a>

### Zahájená instalace a oprava IAM adaptéru – 2. prosince

Zdroj `93388a1fe17bda4f27ab82c768bc3d8a34b5e007` prošel
[úplným CI 46823922036](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46823922036).
Plán má digest `fc7999e477c99350e5b556e3b42620336f1e2a5307d920e011cad07d3522a194`.
Pouze v `shoutout-capacity-20261201` / 256947301604 instalace povolila API,
založila Standard Firestore europe-west3, uzavřela veřejný Auth signup/delete,
založila capacity-runtime/capacity-signer, schválené IAM vazby a první vlastní
secret SHOUTOUT_FEED_CURSOR_KEY s verzí 1. Bez změny prostředků DEV/produkce.

Projektový IAM zápis dostal HTTP 409. Nové načtení politiky a podmíněný zápis
stejného schváleného datastore.user zachoval všechny aktuální vazby; kladné
čtecí ověření opravilo původní nedokončený checkpoint. Nešlo o rozšíření rolí.
Další fáze odhalila chybu operátoru: Secret Manager getIamPolicy vyžaduje
GET s prázdným tělem, nikoli POST jako projektové/service-account IAM.
POST nedal parsovatelnou JSON odpověď; správný GET vrátil 200 s etag.
[Oficiální kontrakt GET](https://docs.cloud.google.com/secret-manager/docs/reference/rest/v1/projects.secrets/getIamPolicy),
[kontrakt podmíněného zápisu](https://docs.cloud.google.com/secret-manager/docs/reference/rest/v1/projects.secrets/setIamPolicy).

Živá inventura potvrdila **0 Functions, 0 Auth uživatelů**, bez zkrácené stránky.
Indexy, web app/debug token, druhý secret, počáteční obsah ani zátěž nevznikly.
Databázová inkarnace a původní instalační journal zůstaly uložené; hodnoty
klíče, OAuth ani IAM členové se do veřejných důkazů nekopírují.

Oprava odděluje GET pro Secret Manager v instalaci, opětovném čtení po restartu
i ověření ztracené setIamPolicy odpovědi. Správní brána chybné POST čtení nově
odmítne před sítí. Starý read intent může přejít na GET pouze po čerstvém
úspěšném čtení; původní fingerprint zůstane v důkazu obnovy. 403/404/500 nejsou
důkaz prázdné politiky ani úspěšné obnovy. Regrese ověřuje i pokračování bez
další verze klíče a bez opakování dokončených vytvoření.
Místně prošlo 17/17 cílených a 353/353 celkových nástrojových testů bez skipů.
[Redigovaný důkaz a otisky](../benchmarks/CAPACITY_INSTALLATION_IAM_2026-12-02.json).

Následuje přesné úplné CI opraveného operátoru. Potom lze přes jeho exportované
rozhraní obnovit původní schválený plán: samostatně ověřit čistý commit/úplné
CI nástroje a uložený původní commit/úplné CI payloadu. Binding, source, digest,
projekt/number i inkarnace se musí shodovat; žádný nový plán nepřebírá staré
prostředky. Původní čistá pracovní kopie 93388a1 zůstává zdrojem artefaktu
Functions. Tento rozdíl verze opravného nástroje a neměnného payloadu je
provozní obnova stejné instalace, nikoli přepnutí datové generace či oprávnění.
Teprve dokončená instalace pokračuje k nasazení osmi Functions, kontrolám cen,
indexů a Query Explain, jedinému stupni 100 relací a vymezenému úklidu.
Kapacitní akceptace i skutečná faktura zůstávají otevřené.

<a id="live-deployment-iam"></a>

### Instalace dokončená, Cloud Run IAM a restart dlouhého pollu

Operátor `8ddcad188e9f48226e2776284a9111cf0c7d5b8b` prošel
[úplným CI 46829320510](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46829320510).
Původní plán/payload `93388a1` zůstal připnutý na CI 46823922036 a původním
digestu. Obnova chybného čtení Secret Manageru navázala bez nové verze klíče.
Všechny instalační fáze jsou nyní dokončené: dva vlastní secrets, aplikace a
debug token, 17 složených indexů, 26 field změn bez TTL a počáteční controls.
Při dlouhém vytváření indexu Google po 80 původních čteních stále hlásil
PROCESSING. Omezený nový GET nad stejnou registrovanou operací později vrátil
SUCCESSFUL; při obnově zůstal hash původní odpovědi i skutečný nový důkaz.
Žádné vytvoření indexu se neopakovalo.

Artefakt má manifest `ed5867b187c4c8e2f8c981c74270bb832837f268e0ee5ad2eb3a1ad64eaae15f`
a digest `82f0f297603440b2a9c56d55989d6dccc42730c3eef529bacd8871b8a880efb8`.
Jediná dosud vytvořená Function getFeedPage je ACTIVE; validační čtení
potvrdilo zdroj/aplikaci/secret i schválené prostředky. Vlastní Cloud Build
skončil SUCCESS na známém výchozím profilu; odhad s rezervou je
0,4728831 Kč před daní. Jde o konzervativní výpočet, ne skutečnou fakturu.
Výchozí build účet již měl projektovou roli Editor; operátor mu žádnou novou
roli neudělil. Runtime/signing účty zůstávají oddělené s původními vazbami.

Nasazení zastavila další chyba lokálního kontraktu: nasazovač správně požadoval
Cloud Run getIamPolicy přes GET, ale správní brána povolovala pro tento suffix
jen POST. Správný přímý GET vrátil 200 s etag a bez bindings. Oprava povoluje
výhradně GET s prázdným tělem/bez dalších parametrů pro osm již schválených
služeb v přesném projektu/regionu. Zápis zůstává původní POST s čerstvým etag
a pouze roles/run.invoker/allUsers; Auth a App Check se nemění.
[Cloud Run GET kontrakt](https://docs.cloud.google.com/run/docs/reference/rest/v2/projects.locations.services/getIamPolicy),
[POST kontrakt zápisu](https://docs.cloud.google.com/run/docs/reference/rest/v2/projects.locations.services/setIamPolicy).
Nasazovací regrese nově používá skutečný parser správní brány, nikoli pouze
volný mock; ověřuje celý průchod osmi Functions. Další test řídí skutečný
management port přes GET/POST CAS a odmítá jiné role, projekty, regiony i služby.

Ve stejném balíku je trvalá oprava restartu delšího pollu: dokončené create
intenty i historické GET odpovědi se pouze převezmou bez opakování čekání;
poslední neukončený stav pak vyžádá nové omezené GET. Pořadí dalších operací,
80 nových pollů na průchod a celkový správní/úklidový rozpočet zůstávají.
Chyba operace ani stále nedokončený průchod nesmějí spustit následující fázi.
Neznámá mutace dál vyžaduje samostatné doložení, ne opakování vytvoření.
Místně prošlo 25/25 cílených a 358/358 celkových nástrojových testů bez skipů.
[Redigované skutečné kroky a otisky](../benchmarks/CAPACITY_POLL_RUN_IAM_2026-12-02.json).
Přesné úplné CI je před dalším živým pokračováním povinné. Žádné další Functions, Auth identity, počáteční
Shouty ani zátěž tato diagnostika nespustila; DEV/produkce beze změny.

<a id="capacity-index-profile-gap"></a>

### Osm Functions připravených; návrh doplnění indexového profilu

Operátor `f54b1c8e54c03f27a18b96ba62bc916f1125f422` má
[úspěšné úplné CI 46836579685](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46836579685).
Všech osm Functions je skutečně nasazených z původního 93388a1, se shodou
zdroje/aplikace/klíče i prostředků a bez dalších Functions, Hostingu nebo jobů.
Buildy skončily SUCCESS; souhrnný horní odhad s rezervou je 3,7830648 Kč před
daní, nikoli faktura. Žádný Auth účet ani počáteční Shout zatím nevznikl.
[Redigované skutečné kroky a přesné definice doplňku](../benchmarks/CAPACITY_B_INSTALLATION_LIVE_2026-12-02.json).

Skutečný Query Explain potvrdil šest prostorových dotazů pro tři generace a
čtyři read-state dotazy. Dotaz publicStates (status ASC, createdAt DESC)
vrátil FAILED_PRECONDITION: chybí složený index. Kapacitní instalátor převzal
jen společný firestore.indexes.json (17/26), ale vynechal samostatné již
existující definice B4 a archivace. Není to nové produktové pravidlo ani změna
řazení feedu. Zátěž se proto nespouští a kapacitní akceptace zůstává otevřená.

Čerstvá úplná inventura našla přesně 17 READY indexů a dovolila připravit
samostatný doplňkový plán s digestem
`9ee9fae7f311bfafcdb143de5bbecbfd0b6f0c41d86112e3deec0229fef0b6c0`.
Původní plán/digest, databázová inkarnace, Functions a payload se nepřepisují.
**Vlastník doplnění a původní pilot výslovně schválil; aplikace čeká na přesné úplné CI operátoru.** Pouze kapacitní projekt dostane:

| Skupina | Složený index |
|---|---|
| publicStates | status ASC, createdAt DESC |
| comments | authorId ASC, createdAt DESC; COLLECTION_GROUP |
| shouts | authorId ASC, status ASC, createdAt DESC |
| contentLifecycleThreads | maintenanceState ASC, nextMaintenanceAt ASC |
| contentLifecycleArchive | authorAccountKey ASC, kind ASC |
| contentLifecycleArchive | threadId ASC, kind ASC |

K tomu 26 cílených field změn: 13 již definovaných výjimek B4, 12 výjimek
archivních map a doplnění skupinového array indexu accessAudits.subjectUserIds
se zachováním všech jeho nynějších definic. Celkem by profil měl **23 složených
indexů / 52 field definic**. Všechny původní 17/26 zůstanou, TTL se nemění.
Přesné původní field konfigurace jsou uložené v soukromém plánu; žádný text
obsahu, kontaktní údaj ani token se při této inventuře nečetl.

Předložený rozsah zahrnuje místní opravu skládání profilů a jejich regresi
proti skutečným dotazům, bezpečný doplňkový operátor s obnovou, úpravu
readiness a společné přesné úplné CI před aplikací. Kontroly zůstanou v
dosavadních provozních/finančních mezích: úplné čerstvé indexové ověření před
kohortou, skutečný Query Explain po seedu a další kontrola zdroje, databáze a
vlastnictví dat. Nevytvářet zbytečné duplicitní administrativní dotazy.
Pokud se nelze vejít do dosavadních rezerv, běh zastavit; limity nezvyšovat.
Následuje stále jediný schválený stupeň 100 relací s původními nejvýše
100 Auth / 200 počátečními Shouty a úklidem, nikoli vyšší stupeň.

Diagnostika také ověřila, že tento backend pro ListIndexes odmítá pageSize=50
(`Invalid page size. Only 0 is supported.`); bez tohoto parametru vrací úplný
očekávaný seznam. Oprava zachová limit odpovědi a kontrolu úplnosti/počtu;
neodstraní limity obsahových dotazů. Všechna tato pozorování byla jen čtecí.

Jde o konkrétní živý indexový rozsah navíc proti původnímu 17/26 plánu.
[AGENTS.md](../../AGENTS.md), oddíl Práce se změnami, vyžaduje „při podstatném
rozšíření si vyžádej nový souhlas“. Souhlas byl udělen odpovědí
„Schvaluji doplnění a původní pilot“. Žádný ruční test není potřeba.
DEV, produkce, Rules, role, prostředky, Auth limit, retence,
celkový limit 1 000 Kč a zákaz nového Scheduleru/Geoapify zůstávají zachované.

#### Obnovitelný doplňkový operátor

`tools/cloud_capacity_indexes.mjs` skládá profil z původního plánu a existujících
B4/archivních definic. Původní plán zůstává 17/26; výsledný samostatný profil
je 23/52. Každý ze 32 zápisových záměrů se uloží před síťovým požadavkem.
Po nejasném výsledku se zápis neopakuje: musí existovat právě odpovídající
index/field konfigurace. Jiná inkarnace databáze, chybějící původní index,
cizí či duplicitní index a změna původní field/TTL konfigurace běh zastaví.
Probíhající operace má nejvýše 80 nových čtení na průchod s rozestupem 15 s;
první skutečný index potřeboval přibližně osm minut, takže husté čtení by
zbytečně spotřebovalo původní správní rezervu. Ani obnovení
neobchází společný správní rozpočet 750 pracovních / 650 úklidových požadavků.

`tools/cloud_capacity_index_command.mjs` vyžaduje samostatné úplné CI a čistý
strom operátoru i původního payloadu. Explicitní projekt/číslo/digest a soukromý
adresář uvnitř původního build/ brání přesměrování do DEV. Akce `indexes`
nevytváří účty ani obsah a sama nepotvrzuje připravenost k zátěži. Akce `run`
vyžaduje dokončený doplněk a celý čerstvý profil před kohortou; po seedu
opakuje kontroly zdroje, databáze a úplného vlastnictví dat a skutečný Query
Explain. Druhé čtení 52 nezměněných field definic nenahrazuje jejich původní
důkaz novým tvrzením: výsledek odkazuje na konkrétní předchozí doklad.
Původní Functions, payload, 100 relací a všechny cenové/úklidové meze zůstávají.

Místně prošlo **24 cílených / 367 celkových nástrojových testů**, bez skipů
a chyb; dokumentační kontrola a přepočet stupnic také. Testy používají skutečný
parser správní brány a porovnávají profil s používaným Home dotazem. Ztracené
POST/PATCH, chybějící důkaz, probíhající i selhaná operace, změna databáze,
TTL, cizí/duplicitní index a zachování auditních indexů mají samostatné regrese.
To je místní ověření operátoru, nikoli provedený cloudový pilot nebo kapacita
5 000 relací. Živé doplnění a první100 zůstávají před přesným úplným CI otevřené.

<a id="capacity-preflight-recovery-proposal"></a>

### Živé doplnění hotové; první pilot zastavený před kohortou

Operátor `d13ecd78b9dc2084211b26e36e95a5a78325f1e1` má
[úspěšné úplné CI 46897720065](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46897720065).
Všech **6 create +26 field operací** podle schváleného digestu 9ee9fae7…f0b6c0
skončilo úspěšně. Výsledný samostatný profil má digest
`283e7c4e09ed18059de4d8b61be97cad7522b1475071d7f4c9f98e25fc0d6c20`.
Původní 93388a1, jeho artefakt, osm Functions, database UID i instalační plán
zůstaly zachované; TTL se neměnilo. Úplná čerstvá kontrola 23/52 zůstává
před vytvořením kohorty povinná, úspěch jednotlivých operací ji nenahrazuje.

Pokus o první100 zastavilo už úvodní čtení monitoringu: HTTP400 výslovně
odmítlo smíšené AND/OR v resource.labels. Následné čtecí ověření se stejnou
osmicí služeb a funkcí `one_of` vrátilo **200 pro všech deset metrik**;
prázdné Run řady jsou výslovně prázdné, Firestore vrátilo skutečné řady.
Odpovídá to [gramatice filtru Monitoring](https://docs.cloud.google.com/monitoring/api/v3/filters).
Žádný Auth účet ani obsah nevznikl, měřená zátěž nezačala.

Bezpečný úklid přepnul vlastní capacityControl do paused a ověřil celý
bootstrap: **12 vlastních controls, 0 publikací/komentářů/hlášení, 0 Auth**.
Před prvním DELETE pak správně zastavil na neshodném etag. Dvě další čtení
potvrdila shodné UID a createTime a změnu výhradně earliestVersionTime/etag.
Etag tedy v tomto prostředí není stabilním identifikátorem inkarnace.
[Podmíněný DELETE](https://docs.cloud.google.com/firestore/docs/reference/rest/v1/projects.databases/delete)
přitom nadále musí použít aktuální etag; tento nález neopravňuje k jeho vynechání.
Žádný DELETE se neodeslal. Functions a ostatní vlastní prostředky zatím zůstaly,
minInstances=0; hlavní práce stojí, úklid je **neúplný**, nikoli úspěšný.

Soukromé záznamy jsou v původním capacity-live-93388a1: index-supplement,
operator-index-proof, stage/bank/supervision, teardown-data/teardown-transport,
stopped-preflight-diagnostic a stopped-preflight-metric-contract.
Správní journal má **517 požadavků**. Z původních 650 úklidových slotů se
spotřebovalo 24 včetně diagnostiky, zbývá **626**; nic se nedoplňuje ani nevrací.
Bank drží původních 1 144 rezervovaných pokusů, 0 měřených, a 6,035503 Kč
rezervovaného provozního stropu. To není skutečná faktura; buildy mají dřívější
horní odhad 3,7830648 Kč před daní a zůstává původní setup/tail rezerva.

#### Konkrétní navazující rozsah ke schválení

1. Opravit filtr na doložené one_of při zachování přesného projektu, regionu,
   osmi služeb a všech deseti typů metrik. Změnit průběžné ověřování API z10s
   na20s, aby se další pokus vešel do již částečně spotřebovaného správního
   rozpočtu. Heartbeat/STOP zůstane1s, mez ztráty dohledu30s a úplné úvodní
   i závěrečné čtení všech metrik zůstanou; výpadek dohled dál zastaví.
2. Opravit doklad úklidu: mezi inventurou a mazáním porovnat UID/createTime
   a všechna ostatní metadata kromě prokazatelně pohyblivých earliestVersionTime
   a etag. Zachovat úplnou inventuru, pause/drain, vlastní Auth, původní čas
   vytvoření a **čerstvý etag v DELETE**. Pouze prokazatelně odmítnutou podmínku
   lze znovu ověřit v dosavadní mezi opakování; nejasný DELETE neopakovat.
   Jiná konfigurace nebo neprokázaná absence dál znamená zastavení.
3. Připravit výslovné jednorázové pokračování **jen této předkohortní závady**:
   prokázat nulový import/seed/měřenou akci, zachovat původní STOP i všechny
   požadavky, čítače, náklady, nejisté rezervace a zbývající úklidové sloty.
   Nevymazat ani nenahradit bank/journal novým prázdným souborem. Po přesném
   CI a nových vstupních kontrolách povolit nové30minutové okno jediného
   původního100 pilotu; protože první banka už byla zastavena, nejde o běžný
   automatický restart. Původní stopped evidence zůstane dohledatelná.
   Obnovit serverový control pouze přes kontrolu stejného zdroje/revize;
   samotné pokračování nesmí umožnit nový import, pokud by už nějaký existoval.
4. Zahrnout regresní testy těchto skutečných provider kontraktů, souběhu,
   starého STOP, změny konfigurace, chybějících rezerv, ztracené odpovědi a
   restartu; společný commit/push a přesné úplné CI před živým použitím.
   Následuje původní nejvýše100 účtů/200 seed Shoutů, stupeň100 a úklid.

Celkových1 000 Kč, původních750 pracovních/650 celkových úklidových požadavků,
všechny ostatní provozní meze, payload/Functions, role, retence a zákaz DEV/
produkčních změn se nezvyšují. Pokud zbývající rozpočet nestačí, zátěž nezačne.
Žádné nové služby, Auth nad původních100, prostředky nebo testovací projekt.
Vlastník výslovně schválil celý rozsah odpovědí **„Schvaluji opravu a vymezené
pokračování“** (`call_d5f17b5d7e9d48d29ca0eff1152f4489`). Konkrétní původní
STOP a nový časový rámec jsou tím autorizované; jiné zastavení tento souhlas
nepřebírá. Před živým použitím zůstává povinné přesné úplné CI.

#### Místní realizace schváleného pokračování

`cloud_capacity_preflight_recovery.mjs` přijímá právě původní důkaz:
1144 rezervací/0 měřených,493 již financovaných bootstrap záznamů,517 správních
požadavků,24 spotřebovaných escrow slotů, prázdnou registraci obsahu a přesný
odmítnutý Monitoring HTTP400. Původní stav uloží do neměnného snapshotu.
Před novým oknem provede financovanou čtecí kontrolu Auth, přísného bootstrap
whitelistu, celé hierarchie, osmi Functions, profilu23/52 a všech deseti metrik.
Čtení spotřebují již rezervované sloty; žádné se nevracejí ani nedoplňují.

Bank uchová původní startedAt/STOP, všechny operace a jednotkové součty.
Nový windowStartedAt platí pouze pro právě jeden schválený30min rámec.
Původní HTTP400 je explicitně zachované odmítnutí, nikoli úspěšná metrika;
jeho plná rezervace zůstane. Zastaralý důkaz (původní30s mez dohledu), ruční
STOP, jakýkoli import/seed/workflow nebo již spotřebované pokračování běh odmítne.
Supervisor pokračuje číslováním od metrics/1, zachová původní neúspěšný doklad,
udržuje1s heartbeat/30s dohled a úplné úvodní/závěrečné čtení deseti metrik.

Serverový control se vrátí do active jen přes source/revision/updateTime CAS.
Nejasná odpověď nesmí vyvolat další zápis. Čerstvé indexové ověření před CAS
má vlastní důkaz; po aktivaci se znovu ověří zdroj/databáze/hierarchie a po seedu
skutečný Query Explain. Běžné `run` neobnovuje stopped ani již jednou obnovenou
banku. Explicitní `resume-preflight` a úklidové `cleanup-preflight`/`cleanup-owned`
ověřují oba čisté zdroje a jejich samostatné úplné CI; žádný nový Functions build.

Úklid porovnává všechna metadata DB kromě doložených earliestVersionTime/etag,
zachovává UID/createTime a čerstvý etag v DELETE. Jen doložené odmítnutí etagu
(FAILED_PRECONDITION) lze znovu ověřit v původní mezi3 pokusů; nejasný DELETE
se nikdy neopakuje. Jiná konfigurace nebo cizí data zůstávají blokující.
Po již odeslaném DELETE se pouze sleduje původní inkarnace do404.
Pozdější kohorta používá samostatný dokument
úklidu/birth důkazů, takže původní doklad0 Auth zůstane zachovaný.

Místně prošlo31 cílených a379 celkových nástrojových testů bez chyb/skipů;
dokumentace a přepočet stupnic také. Skutečný původní soukromý checkpoint byl
ověřen čistě offline, bez jeho změny. Test celé durable stage zachoval493
bootstrap položek i650 původních escrow rezerv, původní STOP a čítače,
ověřil jednorázové okno a bezpečně dokončil pouze mock průchod. Živý pilot
tím není nahrazen a cílových5000 relací zůstává otevřených.

<a id="preflight-participant-contract"></a>

#### První čtecí admission a oprava skutečného integračního kontraktu

Zdroj e00dca001baf7cb539ee5bd23b667f2b3c6605b5 má
[úspěšné úplné CI46916532410](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46916532410).
Jeho první čtecí admission ověřila prázdný Auth/bootstrap a načetla všechny
indexové definice, ale skutečný metadata adaptér odmítl chybně předané
`users: []`: pro svoji vlastnickou kontrolu vyžaduje100 kanonických přípustných
ID, i když ještě žádné Auth účty neexistují. Samostatný bootstrap whitelist
dál prokazuje, že se žádný profil ani obsah nevytvořil. Test původně nahrazoval
celou readiness funkci; nová regrese prochází skutečným adaptérem, úplným
profilem23/52, metadatovou hierarchií a skutečným parserem správní brány.

Okno se **neotevřelo**: bank zůstala stopped/1144 rezervací/0 měřených,
žádný import, seed ani změna paused controlu.60 fyzických čtení se nevrací;
celkem je577 správních požadavků a84/650 escrow slotů spotřebovaných,
zbývá566. Neměnný původní snapshot517/24 zůstává zachovaný a čtecí admission
smí být zopakována pouze s dalšími skutečně rezervovanými požadavky.

Správní brána současně přesně rozlišuje původní **750 work /650 cleanup /
1400 celkem**. Požadavek je cleanup jen tehdy, když jeho konkrétní ID,
fingerprint/pořadí a kryptografický důkaz odpovídají existujícímu escrow slotu
a bankovní rezervaci; název či HTTP odpověď samy nestačí. Staré záznamy se
nemažou ani nepřečíslují, žádná finanční jednotka se nevrací. Offline provázání
skutečných577 řádků doložilo506 pracovních a71 cleanup; zbývající stará
diagnostika se do práce započítává konzervativně. Po každém novém záměru se
počty aktualizují před síťovým I/O, takže souběh nemůže překročit750. Celkový
limit1400 zůstává na raw transportu i při650 doložených cleanup požadavcích.
Je to oprava rozlišení již rezervovaných slotů, nikoli zvýšení limitu či nové
peníze. Cílené testy dokazují nezměněný journal, escrow i součty a odmítnutí
dalšího požadavku před credentials/transportem.

Pro tuto navazující opravu platí původní konkrétní souhlas. Před dalším živým
použitím je povinné přesné úplné CI nového zdroje, nikoli staršího e00dca0.
Místně prošlo29 cílených a385 celkových nástrojových testů bez chyb/skipů,
včetně skutečného readiness adaptéru a předtransportních750/1400 hranic.


<a id="debug-token-cleanup-contract"></a>

### Dokončení vlastního úklidu – skutečný formát App Check resource ID

Úplné CI46927485565 potvrdilo2a3831a a živá admission opravdu prošla
profilem23/52 i všemi deseti metrikami. Schválené jednorázové okno bylo
otevřené. Vzniklo100 Auth a20 potvrzených seed Shoutů; poté se příprava
zastavila. Scoped provider logy dokládají24 createShout HTTP požadavků:
20×200,3×500,1×504; capacity-wire-deadline a request timeout, Auth/App Check
VALID. Měřený stupeň100 nezačal, measureAttempts=0. Rozlišení příčiny
studeného startu versus souběžných zápisů vyžaduje místní diagnostiku.

Úklid potvrdil absenci všech100 Auth, databáze po inventuře719 vlastních
dokumentů/20 publikací a osmi Functions. Měnící se etag DB je vyřešený;
DELETE měl čerstvou podmínku i původní UID/createTime/configuration důkaz.
První pozorování vlastního asynchronního DELETE Function odmítalo přechodná
metadata; opakovaný cleanup-owned pouze četl do404 a každý DELETE odeslal
právě jednou. Tato kontrola nebyla oslabena.

Potom správní brána odmítla GET debug tokenu ještě před credentials/transportem:
uložené provider resource ID má48 znaků a je kanonické base64url UUID,
zatímco původní výraz připouštěl jen hex/pomlčky. Souhlas s dokončením
původního vlastního úklidu pokrývá tuto technickou opravu stejného resource;
nejde o nový token, účet, oprávnění, kvótu nebo další testovací okno.

Validace zachovává původní podporované ID a navíc přijme pouze přesný
kanonický48znakový zápis, který se dekóduje na UUID a zakódováním vrátí
stejný řetězec. Projekt/app hranice zůstávají. Regrese používá skutečný tvar
ID v celé teardown kompozici přes capacityManagementRequest, nikoli port mock
obcházející bránu. Další test odmítá cizí projekt/app, nekanonický zápis,
libovolný zakódovaný text a další části cesty před credentials/transportem.
24 cílených testů prošlo; před živým použitím je nutné úplné CI přesného zdroje.

Zbývající debug token/secrets/servisní identity/zdrojové objekty a fakturace
projektu dosud nejsou označené za odstraněné. Původní bank/journals/escrow
zůstaly, při zjištění této chyby bylo použito340/650 escrow slotů. Rezervace
odmítnutého GET se zachová a dokončí pouze čerstvým pozorováním stejné cesty.
Po dokončení úklidu doplnit skutečný konečný výsledek; fyzické odstranění
projektu a fakturu nevydávat za ověřené bez provider důkazu.


<a id="source-revision-cleanup-contract"></a>

### Dokončení úklidu – konkrétní neaktuální generace zdrojového ZIPu

5ab0f83a4d3ad52443f84b54dbdd72a43db3f088 má úspěšné úplné
[CI46933534066](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46933534066).
Jeho cleanup-owned potvrdil odstranění stejného debug tokenu, obou secrets
a obou servisních identit. Všech100 Auth, databáze a8 Functions už byly pryč.

Následně DELETE prvního zdrojového objektu vrátil definitivní404. Financované
GET stejného objektu s generation potom vrátilo200 a timeDeleted: jde o
neaktuální verzi, nikoli neznámý výsledek DELETE. Podmínka ifGenerationMatch
sama nezvolí starší verzi; musí ji adresovat také generation. To potvrzuje
[oficiální kontrakt GCS](https://docs.cloud.google.com/storage/docs/json_api/v1/objects/delete).
Původní mock omylem vyhledával objekt podle podmínky, a tím chybu nezachytil.

Oprava použije generation a ifGenerationMatch se stejnou původní hodnotou.
Brána odmítne různé hodnoty i DELETE bez podmínky. Inventura, MD5 původního
ZIPu, bucket/projekt, metadata a konkrétní objektová verze zůstávají povinné.
Starý záměr a jeho404 se zachovají. Jen pro doloženou received404 ze staré
cesty, se shodným API/resource/attempt=1, lze vést samostatný revision záměr;
před mazáním musí nově projít původní vlastnická kontrola. Obě skutečné
žádosti zůstávají rezervované, nejvýše1 stará +1 nová, pod původní mezí3.
Nejasná odpověď, jiná generace či změněné bytes opravnou cestu nedovolí.

Regresní mock nyní rozlišuje adresovanou generation od ifGenerationMatch,
stejně jako skutečné API.21 cílených testů prošlo, včetně přijatého starého404,
nejasného DELETE, změněného MD5, chybějící/odlišné podmínky a restartu po
ztracené odpovědi. Žádné původní záměry/journals ani rezervace se nemažou.
Při zjištění bylo375/650 slotů spotřebovaných; diagnostické GET použilo další.
Před živým dokončením stejného schváleného úklidu je nutné úplné CI nového
zdroje. Bez další kohorty, okna, nasazení Functions, změny retence nebo limitů.
Fakturace/projekt a zbývající zdrojové prostředky zatím nejsou uklizené.

Finalni mistni kontrola: 389/389 nastrojovych testu bez chyb/skipu,
21/21 cilenych regresi, dokumentacni odkazy a metriky v poradku.
Pred dalsim zivym pouzitim zustava povinne uplne CI presneho commitu.


<a id="repository-cleanup-contract"></a>

### Dokončení úklidu – standardní endpoint Artifact Registry

b2410aedc2a23c84bd260bc1c3d2331b39966888 má úspěšné úplné
[CI46936591229](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46936591229).
Jeho cleanup-owned potvrdil absenci všech evidovaných zdrojových generací
a obou bucketů, se zachováním starého404 a všech účtovaných požadavků.
Všech100 Auth, databáze,8 Functions, debug token, secrets a identity už byly pryč.

Repository DELETE skončil400. Kód přidával force=true, přestože
[oficiální Repository.delete API](https://docs.cloud.google.com/artifact-registry/docs/reference/rest/v1/projects.locations.repositories/delete)
tento parametr nemá a samo odstraňuje repository i její obsah. Starý mock
neověřoval podporované query parametry a chybně jej přijímal.

Oprava připouští DELETE pouze přesného gcf-artifacts endpointu bez query.
Původní received400 z unsupported force cesty zůstane v původním záměru.
Jen při shodě API/resource/path/status/attempt=1 lze po novém ověření formátu,
createTime a celého vlastnického preflightu vést samostatný standard záměr.
Obě žádosti zůstávají zachované a rezervované; jejich počet2 je pod původní3.
Nejasná odpověď neopravňuje další DELETE.23 cílených testů prošlo, včetně
odmítnutí force/cizí repository a zákazu opakování nejasného starého DELETE.
Před živým dokončením je povinné úplné CI přesného nového zdroje.

Současně byly čtením ověřeny oficiální kontrakty zbývajících dvou kroků:
[vypnutí projektové fakturace](https://docs.cloud.google.com/billing/docs/reference/rest/v1/projects/updateBillingInfo)
a [DELETE_REQUESTED projektu](https://docs.cloud.google.com/resource-manager/reference/rest/v3/projects/delete).
Jejich implementace se nemění. Fakturace ani projekt zatím nejsou označené za
vypnuté/odstraněné. Při zastavení je971 správních požadavků a434/650 escrow
slotů spotřebovaných; zbývá216. Bez další kohorty, okna, nového provideru,
nasazení Functions nebo změny limitů a retence. Jde o dokončení stejného
schváleného vlastního úklidu, nikoli nový kapacitní běh.

Závěrečná místní kontrola:391/391 nástrojových a23/23 cílených
regresí bez chyb/skipů. Odkazy a metriky v pořádku; další živý krok
až po úspěšném úplném CI přesného nového zdroje.


<a id="preflight-recovery-live-outcome"></a>

### Živý výsledek schváleného jednorázového pokračování – 2. prosince 2026

Operátor **2a3831a9ded493342b0468cd7efbc5cf99fcc938** má [úspěšné úplné CI 46927485565](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46927485565).
29 cílených / 385 nástrojových testů bez chyb a skipů. Nezměněný nasazený
payload je 93388a1fe17bda4f27ab82c768bc3d8a34b5e007 / úplné CI46823922036.
Žádné nové Functions buildy, DEV ani produkční změny.

Úplná skutečná admission tentokrát prošla: 23 složených indexů /52 field
definic, prázdný Auth a přísný bootstrap, úplná metadatová hierarchie, osm
Functions a deset metrik HTTP200. Potom source/revision/updateTime CAS vrátil
control do active a bank otevřela právě jedno schválené 30min okno. Původní
1144 rezervací, STOP i checkpoint517/24 zůstaly v neměnném snapshotu.

Vzniklo **100 syntetických Auth účtů**. Příprava po nejvýše osmi souběžných
createShout potvrdila **20 z plánovaných200 Shoutů**, pak se zastavila.
Úplný scoped CloudLogging výpis obsahuje24 HTTP požadavků createShout:
20×200,3×500 a1×504; dvě aplikační operace zůstaly rejected. Logy potvrzují
capacity-wire-deadline (12s ochrana) a15s request timeout. U všech24 ověření
jsou Auth i App Check VALID. Úspěšné seed požadavky měly latenci přibližně
0,55–10,63s; jde o přípravu fixture, nikoli výsledek měřené kapacity.
**Měřený stupeň100 ani vyšší nezačal**, measureAttempts=0, cloudCapacityVerified=false.

Potvrzená příčina zastavení je časová ochrana. Z logů nelze bezpečně určit
podíl studeného startu a transakčního soupeření. Kód dokládá společný testovací
ledger capacityWorkload/current i společné indexové zápisy; jejich skutečný
vliv se musí ověřit odděleně. Zvyšování timeoutu či kvót naslepo není součástí
provedené opravy. Finální úplné měření všech metrik po zátěži nevzniklo,
protože zátěž nezačala; úvodní úplný Monitoring prošel.

Automatický úklid ověřil719 vlastních dokumentů,20 publikací a inkarnace
100 Auth. Všechny účty i databáze mají potvrzenou absenci; DELETE DB použil
čerstvý etag a zachoval UID/createTime/configuration důkaz. První následné
pozorování odstraňované Function odmítlo přechodně chybějící metadata.
Úklid pokračoval existujícím přesně ověřeným cleanup-owned až po404;
**žádný nejasný DELETE se neopakoval** a zdrojové kontroly se neoslabovaly.
Zbývající úklid použil opravu ID stejného debug tokenu a explicitní
adresování původních neaktuálních zdrojových generací a standardní
endpoint vlastní artifact repository bez nepodporovaného force parametru
z 9360f6357fb6672e7f313c2ede8a4578dba474a4 /[úplné CI 46945297383](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46945297383), po23 cílených/391 celkových
nástrojových testech. Nový token ani oprávnění nevznikly; dřívější odmítnutý
GET zůstává rezervovaný a je vyřešený pouze čerstvým pozorováním stejné cesty.
Osm Functions, debug token, dva secrets, dvě servisní identity, zdrojové
objekty/buckety a artifact repository jsou odstraněné. Fakturace je ověřeně
vypnutá a projekt přešel do DELETE_REQUESTED. To není potvrzení fyzického
dokončení providerem ani konečné faktury; opožděné zaúčtování je možné.

Správní journal má **1012** evidovaných pokusů:
551 work a 461 přesně provázaných cleanup.
Jeden historický IAM read zůstal s neznámou odpovědí a plnou rezervací;
úklidový transport má nulový počet nejistých odpovědí a31/31
potvrzených záměrů mazání.
Z původních650 escrow slotů je použito475, zbývá175;
stará diagnostika zůstává konzervativně ve work. Limity750/650/1400 a1 000 Kč
se neměnily; žádné rezervace či historie se nevracely. Bankovní rezervovaný
provozní strop 16,902903 Kč není faktura ani celková cena projektu;
původní build/setup/tail evidence zůstává oddělená.

Soukromý důkaz preflight-recovery-outcome.json má digest
**a7bf9847b24e052065c2c7175c2170976cb6cc5375029d100014a9e9537f25fc**; váže přesné hashe teardown/transport/management/escrow/seed
a scoped provider diagnostiky. Historický stage checkpoint zůstává
cleanup-incomplete z okamžiku výjimky; dokončení samostatného úklidu dokládá
novější teardown.complete a tento výsledek, nikoli přepsání historie.

**Další návrh, dosud neprovedený:** jeden místní balík reprodukce seed timeoutů
přes skutečné SDK a testovací guard, oddělení nákladů finančního ledgeru od
běžného writeru a doplnění přesného pozorování vlastního asynchronního DELETE.
Zahrnout trvalou diagnostiku selhání i tehdy, když úklid nejprve vyhodí výjimku.
Konkrétní zdrojovou opravu předložit ke schválení; bez nového souhlasu
nezakládat kohortu ani další cloudové okno. Toto konkrétní pokračování již
bylo spotřebováno. Cíl100 000/5 000 a capacity-cloud zůstávají otevřené.


<a id="seed-diagnostics-local-results"></a>

### Místní diagnóza přípravy dat – 2. prosince 2026

Vlastník navazujícím „pokračuj“ schválil místní porovnání writeru, testovací
ochrany a sdíleného ledgeru, studeného/zahřátého SDK a zachování diagnostiky.
Výsledek je pouze místní; původní jednorázové cloudové pokračování je uzavřené.
Základ větve feature/capacity-seed-diagnostics je
5c24a8389781599d730fb7430f1367557a57ebb2. Nový balík má místní checkpoint;
push a úplné CI se spojí s navazující schválenou opravou před dalším použitím.
Nic nebylo nasazeno, projekt se neobnovoval a nevznikly živé účty ani volání.

[Úplné anonymní měření](../benchmarks/CAPACITY_SEED_DIAGNOSTICS_2026-12-02.json)
váže SHA-256 skutečně měřených souborů; sourceCommit=working-tree přiznává
měření před commitem. Sada prošla 22/22 emulátorových a 395/395 nástrojových
testů, bez skipů. YAML workflow a cesty obou měřicích artefaktů jsou ověřené.
Nová emulátorová sada je připojená k existujícímu capacity-current kroku CI;
jeho 15min timeout se nezměnil. Úplné CI tohoto nového zdroje zatím neběželo.

**Co bylo měřeno:** skutečné instalované Firestore SDK 9.4.0, dnešní writer,
archivní identita, tři indexové generace a související stav. Stejná syntetická
fixture má jeden počáteční zdroj. Porovnání raw-writer / guard-only /
guard-ledger při 1/4/8 souběžných publikacích a fresh/primed SDK dává 18
scénářů. Auth/App Check jsou laboratorní kontrakt, nikoli síťové ověření.
Čerstvý SDK klient není studený Cloud Run kontejner. Jeden lokální průchod
neprokazuje cloudovou latenci, náklady ani kapacitu 100/5 000 relací.

**Potvrzené nálezy:**

- Sekvenční guard-only účtuje 44 čtených jednotek /16 zápisů /33 GAPIC
  volání, guard-ledger 46/17/35 v obou stavech SDK. Sdílený testovací ledger
  tedy přidává 2 čtení, 1 zápis a 2 volání; není jedinou příčinou soupeření.
- Samotný writer při souběhu opakuje transakce. V tomto průchodu raw/8
  dokončil všech osm, ale až za 18,15–19,48 s, bez 12s testovací ochrany.
  Varianta s ledgerem při souběhu 8 potvrdila 2/8 a 4/8 odpovědí; varianta
  bez ledgeru měla chyby také. Zahřátí SDK potíž spolehlivě neodstranilo.
  Výsledek časově závisí na emulátoru; nelze jej vydávat za propustnost cloudu.
- Nezměněná ochrana po 12 s odmítá i best-effort rollback skutečného SDK.
  Samostatný deterministický test posune monotónní čas na 12 001 ms a
  prokáže jedno odmítnuté uvolnění transakce. Test následně uvolní pouze
  vlastní emulátorovou transakci nezávislým klientem; není to provozní bypass.
- Ve dvou souběžných scénářích byl zdroj potvrzen databází i přes chybnou
  odpověď. Samostatná cílená ztráta odpovědi po skutečném commitu to dále
  prokazuje: 0 úspěšných odpovědí, 1 konzistentní zdroj/archiv/vlákno/karta,
  ledger 2 včetně původního zdroje. Stejný požadavek vrátí stejné ID,
  nevytvoří druhý Shout a nemá další zapisované mutace.

Verifikace zdrojů a ledgeru používá samostatnou silně konzistentní čtecí
transakci. Opakování již zapsané operace má vlastní oddělené počty a není
zahrnuté do původního měření. logicalCoreSdk.committedWrites označuje
SDK potvrzené zápisy; při ztrátě odpovědi nemusí odpovídat skutečnému stavu.
gapic.commitWriteAttempts zahrnuje pokusy i opakování, nikoli fakturované
zápisy. Skutečné počty zdrojů jsou zvlášť ve verification. Původní cloudové
logy tím nejsou zpětně reinterpretované: skutečný vliv cold startu zůstává
neověřený a nový lokální nález neprokazuje, že způsobil všechny tehdejší chyby.

**Dokončená místní oprava diagnostiky:** operátor nyní uloží diagnostic.json
před spuštěním úklidu a při jeho chybě zachová původní fázi i příčinu spolu
s oddělenou chybou úklidu. Exportuje jen povolené kategorie, číselné počty,
stav HTTP a rezervace; žádné tokeny, hlavičky, URL, texty ani identifikátory
akcí. Test ověřuje existenci souboru už uvnitř úklidového callbacku a zákaz
vynulování rezervací či označení neúspěšného měření za úspěšné. Tato změna
není nový cloudový běh ani oprava původního uzavřeného journalu.

**Navazující návrh ke schválení:** v testovací ochraně povolit pouze omezené
uvolnění vlastní rozpracované transakce po 12s pracovní hranici, nejdéle
v dosavadním zbývajícím okně 15s Function, s evidencí každého RPC a bez
další práce, mutací nebo vracení rezervací. Přípravu seed dat provádět po
jednom; měřený plán 100 relací s tím nezaměňovat. Ověřit více rozpracovaných
transakcí, souběh, STOP, restart a ztracené potvrzení při zachování identity
operace; potřebné cleanup požadavky nesmějí oslabit nákladové meze.
Spojit s přesným pozorováním přechodných metadat při již potvrzeném DELETE
vlastní Function, bez druhého nejasného DELETE. Konkrétní počty cleanup RPC
určí kontrola skutečného SDK a všech transakčních pokusů před implementací.

To je nová runtime oprava, nikoli již provedená diagnóza; vyžaduje souhlas
podle AGENTS.md. Zahrnout společný push/úplné CI obou místních checkpointů.
Další živý projekt/pilot, nové identity a okno budou samostatné rozhodnutí;
původní souhlas se neobnovuje. Finanční limit 1 000 Kč, všechny čítače,
retence, DEV, produkce i main zůstávají beze změny. Ruční test není potřeba.
capacity-cloud zůstává nehotové a váhy/procenta se kvůli diagnóze nemění.


<a id="seed-repair-local-results"></a>

### Oprava seedu a úklidu – místní dokončený balík

Vlastník 2. prosince 2026 schválil navazující balík po diagnóze dbd1353:
omezené uvolňování transakcí, přípravu dat po jednom, pozorování mazání
Functions, revizi, dokumentaci a společný push/úplné CI. Hranice MVP je
spolehlivá příprava a úklid kapacitního testu. Nový cloudový běh, identity,
obnova projektu ani zvýšení rozpočtu nejsou součástí tohoto souhlasu.

[Anonymní měření a přesné hashe](../benchmarks/CAPACITY_SEED_REPAIR_2026-12-02.json).
Místně prošlo 405 nástrojových testů, 282 aktivních testů Functions
(1016 emulátorových testů v této běžné sadě správně přeskočeno),
15 cílených jednotkových testů ochrany, 4 skutečné SDK/emulátorové integrace
a 22 testů diagnostického měření včetně 18 scénářů. Emulátorové sady neměly
skipy. ESLint všech Functions prošel. Úplné CI tohoto zdroje bude doložené
po společném pushi; místní testy je nenahrazují.

**Ochrana transakcí:** běžné RPC dál končí po 12 s. Pouze rollback tokenu
skutečné vlastní read/write transakce může použít zbývající čas do dosavadní
15s hranice. Každý token se spotřebuje před jediným odesláním, také při
nejasném výsledku; potvrzený commit token zneplatní. Cizí účetní scope,
databáze, neznámý, read-only či již použitý token nedostane výjimku. Nový
begin/read/query/commit po 12 s neprojde. RPC zůstávají bez skrytých GAX retry
a s timeoutem nejvýše 3 s nebo menším zbývajícím časem. Žádné čtecí/zápisové,
transakční či finanční meze se nezvýšily a rezervace se nevracejí.

Ownership vzniká ve finally callbacku skutečného SDK pokusu z jeho
_transactionIdPromise, také při odmítnutí control/ledgeru. raw.request hook
zachytí promise fire-and-forget rollbacku; work.run počká na jeho dokončení
před vrácením původní chyby a závěrečných čítačů. Selhání úklidu ji nepřepíše.
Používá to již připnuté SDK 9.4.0; emulátorová regrese zachycuje jeho skutečný
lazy-start a rollback kontrakt. V deterministickém probe při 12 001 ms
proběhlo jedno uvolnění, žádné odmítnuté rollback RPC a žádný nezávislý
emulátorový bypass. Dvě současně otevřené transakce se také uvolnily;
nový zápis/čtení byly odmítnuté, původní obsah se nezměnil.

**Seed:** vždy nejvýše jeden rozpracovaný createShout. Zůstávají 200 zdrojů,
původní payload a idempotencyKey, dva průchody s odstupem 120 s, pokračování
z checkpointu i STOP před odesláním (včetně STOP během získání identity).
Měřený plán 100 relací a jeho souběh se nemění. Diagnostické scénáře 4/8 mají
i po opravě chyby ze soupeření transakcí; nejsou akceptací propustnosti.
Sekvenční varianty dokončily všechny své publikace. Nejasný commit nadále
zachovává jeden zdroj a při opakování stejný výsledek bez druhého zápisu.
Studený Cloud Run kontejner ani skutečný síťový provoz se tím neměřily.

**DELETE Functions:** chybějící source/createTime metadata lze tolerovat jen
u přesné dříve inventarizované inkarnace, s platným původním createTime,
neukončeným intentem a potvrzeným DELETE 2xx bez chyby, ve stavu DELETING.
Každý přítomný údaj musí souhlasit; ACTIVE, jiná inkarnace či cizí source
se odmítají. Potvrzení DELETE a přijatá odpověď vznikají atomicky v jednom
checkpointu. Regrese simuluje restart před pokračováním erase(): následuje
jen GET, ne druhý DELETE. Nejasná odpověď výjimku nezíská; dokončení stále
vyžaduje 404. Původních 40 pollů, perAction a 650 escrow slotů zůstalo.

Revize diffu, chyb, STOP, restartu a návratu proběhla před společným pushem;
nezávislá revize našla a odstranila výše uvedené dvouzápisové restartové okno.
Diagnostika před úklidem z dbd1353 zůstala zachovaná. Nové laboratorní/testovací
moduly nejsou součástí nasazovaných Functions artefaktů. Žádné přepínače,
prostředky, Scheduler, Rules, role, retence, živé údaje ani DEV/produkce/main
se nezměnily. Návrat nového místního nástroje je předchozí commit, nikoli
obnovení již uzavřeného cloudového pokusu. Ten se novým zdrojem nepřepisuje.

Další živý pokus vyžaduje vlastní schválený plán: stav projektu/fakturace,
novou inkarnaci běhu a časového okna, přesný úspěšný zdroj CI, identity,
zbývající rozpočet v původních 1 000 Kč a čerstvé nákladové důkazy. Žádné
původní čítače/STOP/rezervace se nevynulují a původní jednorázový souhlas se
znovu nepoužije. Capacity-cloud a cíl 100 000/5 000 zůstávají otevřené;
diagnóza a oprava nevytvářejí nový kredit přijetí kapacity. Ruční test není potřeba.


**Společný vzdálený checkpoint dokončen:** zdroj **d7d10f0d774bf1b015ea12683df92418e4510531** má
[úspěšné úplné CI 46980915200](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46980915200); kapacitní ochrana, regresní sady,
Rules, klientské/browserové testy, diagnostická měření a sestavení webu prošly.
Žádný cloudový pilot ani nasazení tím nebyly provedené. Diagnóza dbd1353
i oprava d7d10f0 jsou společně v otestované větvi; další živý krok
zůstává nové samostatné rozhodnutí s doložením dosavadních nákladů.


Z?v?re?n? metadatov? commit 13d7983 obsahuje tak? dopln?n? d?kaz? v m??ic?m
JSON. Selektor tyto soubory ?mysln? pos?l? do pln?ch kontrol; duplicitn?
b?h 46986866023 byl proto zastaven po zji?t?n?, aby znovu nespot?eboval
celou aplika?n? sadu. Zdroj d7d10f0 m? nad?le v??e dolo?en? ?sp??n? ?pln? CI
a metadatov? zm?ny pro?ly m?stn? kontrolou dokumentace/metrik. Tento
vysv?tluj?c? Markdown checkpoint m? samostatnou lehkou kontrolu; nen? to
n?hrada ?pln?ho CI pro jin? aplika?n? zdroj. Konfigurace selektoru se nem?n?.


<a id="next-run-readonly-proposal"></a>

### Příprava dalšího pokusu – čtecí ověření 3. prosince 2026

Vlastník navazujícím „pokračuj“ zadal přípravu nového plánu, nikoli jeho živé
spuštění. [Redigované důkazy a výpočty](../benchmarks/CAPACITY_NEXT_RUN_READINESS_2026-12-03.json).
Na ověřený zdroj d7d10f0 navazuje pouze plán ve větvi
feature/capacity-next-run-plan; zdrojový kód ani konfigurace se nemění.

Dva nové GET dotazy v 2026-12-02T23:09:29.354Z potvrdily tentýž projekt
shoutout-capacity-20261201 /256947301604 ve stavu DELETE_REQUESTED, deleteTime
2026-12-02T19:29:34.807930Z, billingEnabled=false a žádný připojený fakturační
účet. Žádné provider mutace, obnova, nové účty, secrets ani nasazení.
Původní uzavřené journaly se neotevíraly k zápisu. Tyto dva plánovací dotazy
jsou oddělené od původních 1012 evidovaných správních požadavků.

Není k dispozici skutečná faktura ani doložený billing export. Prohlížečový
host je nedostupný; alternativní přístup k oknu Chrome skončil přesně
„Computer Use app approval timed out“, bez zadání vstupu do aplikace.
Uživatel byl požádán o projektový nákladový přehled za 1.–3.12.2026 v Kč
s rozlišením kreditů. Vlastník jeho dodání výslovně odložil na konec; místní
příprava může pokračovat bez něj, živá admission se bez podkladů neotevře.
Žádné heslo, token ani číslo billing účtu nepotřebujeme.
Podle [Google Cloud Reports](https://docs.cloud.google.com/billing/docs/how-to/reports)
se náklady různých služeb doplňují se zpožděním; částka z přehledu není důvod
k odstranění rezervy na pozdější zaúčtování. Programové analýze slouží
[předem zapnutý export](https://docs.cloud.google.com/billing/docs/how-to/export-data-bigquery),
který v místních podkladech není doložený. Jeho konfigurace se neměnila.

**Potvrzená mezera:** současná nová prázdná bank vytvoří opět samostatný
420Kč provozní strop, bez odečtení starého pokusu od původních1000 Kč.
Stará bank je stopped, jednorázové preflightRecovery spotřebované a escrow
terminal. Nesmí se odemknout ani použít nová složka jako skrytý reset rozpočtu.
Samotná opakovaná 420+115 obálka se zachováním starých16,902903+115 netto
dává806,95251263 Kč včetně21% plánovací daně: pod1000, ale nad700Kč
pracovní alokací po zachování30% rezervy. **Nejde o fakturovanou částku.**

Kandidát nového provozního stropu330 Kč netto se stejnými setup/tail alokacemi
dává698,05251263 Kč včetně plánovací daně. Je to návrh k místnímu ověření,
ne nový aktivní limit ani potvrzený zůstatek. Starý setup/tail musí zůstat
konzervativně krytý, dokud nebude jeho časová/objemová obálka doložená;
staré buildy3,7830648 Kč se do115 Kč započítávají, nikoli přičítají podruhé.

**Další plánovací nález:** 2113 měřených nabídek +200 seedů po jednom pokusu,
750 work,650 cleanup,400 Auth a32 App Check rezervací stojí154,279878 Kč netto,
ale dává2032 lifecycle pokusů proti dnešním2000. Tři pokusy u všech nabídek
a seedů překračují i reads/index/writes a kandidát330 Kč. Dílčí maxima nejsou
současně garantované množství; ani původních420 Kč to neřeší. Auth/App Check
čísla jsou ilustrativní allowance, nikoli dnes vynucované komponentní kvóty.
Před novým během je nutný konečný plán jednotlivých fází pod původními stropy,
včetně vyhrazeného prostoru na opakování, dohledu a úklidu. Monitoring a
závěrečný sweep jsou uvnitř společného work budgetu, nesmějí se započítat dvakrát.
Při200 sekvenčních požadavcích po15 s by seed sám překročil30min okno;
časový plán musí zachovat prostor pro celý14min měřený/recovery scénář.
Nedostatek času nebo rozpočtu má zastavit přípravu, nikoli otevřít další okno.

**Navrhovaný společný místní implementační balík ke schválení:**

1. Jedno nové explicitní runId a nový manifest/verze evidence, bez odemykání
   starého STOP, přepisování jeho historie či kopírování starých inkarnací.
2. Společný campaign ledger původních1000 Kč s přesnými hashi starých
   dokladů a přenesením konzervativních rezervací. Nový pokus se rezervuje
   proti zbývající kampani; souběh procesů, restart či nový adresář nesmějí
   vytvořit druhé přidělení peněz. Staré v1 doklady zůstanou čitelné a neměnné.
3. Kandidát330 Kč netto pro novou provozní banku,115 Kč setup/tail a původní
   plánovací daň/30% rezerva; bez změn technických/serverových mezí.
   Předběžná admission odvodí plný základní plán100 relací s rozpočty fází
   a rezervou retry. Pokud se nevejde, výstupem je odmítnutí a doklad;
   limity, počet relací ani délka okna se automaticky nemění.
4. Testy souběhu, restartu, ztracené odpovědi, STOP, nesouladu hashů, podvržené
   ceny a celého počtu operací; místní/mock/emulátorové ověření, revize,
   dokumentace/metriky a společný commit/push s úplným CI.

Vlastník následně výslovně schválil celý tento místní balík odpovědí
„Schvaluji celý místní balík“ na call_802a93d60dc34677bf9ff031992640d4.
Tento souhlas zahrnuje implementaci, testy a společný commit/push s úplným CI;
není povolením živého pokusu. Bez živých mutací,
nových Auth/secrets, změn Rules/Scheduleru/retence nebo nasazení.

Pro pozdější živý plán doporučujeme po výslovném souhlasu obnovit tentýž
izolovaný projekt a provést úplnou čerstvou inventuru; jeho identita je již
přísně svázaná s kódem. To neobnoví staré povolení k běhu. Podle
[oficiálního postupu obnovy](https://docs.cloud.google.com/resource-manager/docs/delete-restore-projects)
existuje30denní okno, fakturace se nepřipojí automaticky a některé prostředky
se nemusejí vrátit. Nejde o schválenou ani provedenou obnovu. Nový target je
alternativa vyžadující samostatnou přesnou vazbu; DEV/produkci nepoužijeme
jako náhradu kapacitního prostředí. Živý souhlas předložíme až s úplnými
nákladovými podklady, cílem, inkarnací a úspěšným přesným CI.

<a id="next-run-local-results"></a>

### Nový jednorázový pokus – společná místní evidence a kontrola plánu

Schválený místní balík navazuje na původní výše zachované doklady. Větev
feature/capacity-next-run-plan přidává v2 manifest s runId, digestem kampaně
a digestem admission; původní v1 manifest/digest a čtení staré banky zůstávají
kompatibilní. V2 vyžaduje mock režim a připravenou místní autorizaci, kterou
živý adaptér nepřijme. Neexistuje nové živé povolení, obnovený projekt ani
aktivovaný limit. Žádné provider volání není součástí tohoto místního balíku.

**Evidence kampaně:** oddělený ledger přenáší starých16,902903 Kč rezervací,
115 Kč starého setup/tail,115 Kč nového setup/tail a nejvýše330 Kč nových
provozních rezervací. Při21% plánovací dani je celá tato obálka698,05251263 Kč,
pod700 Kč pracovní alokací původních1000 Kč po30% rezervě. Nejde o cenu na
faktuře. Nová rezervace se zapíše do kampaně před bankou a potvrzení jejich
shody musí vzniknout před odesláním. Pád mezi zápisy ponechá částku rezervovanou;
stejný pokus se může pouze sladit, nikoli odečíst nebo přidělit znovu.
Nejasné výsledky se nevracejí do rozpočtu. STOP je trvalý i po restartu.

Čtyři původní soubory se ověřují přes SHA-256 a pouze čtou. Výslovná inicializace
nové kampaně používá samostatný claim vedle kanonické původní banky, takže nový
adresář či jiná cesta k ledgeru nepřidělí další obálku. Souběžné procesy odmítne
vlastnický lock; zotavení po zaniklém procesu je výslovné. Chybějící či vrácená
nová banka po potvrzených rezervacích se nevytvoří potichu. Kontroly předpokládají
důvěryhodné lokální vstupy operátora; nejsou ochranou proti útočníkovi, který
přepíše všechny doklady a jejich hashe. Skutečné staré doklady ani claim se
v tomto balíku nemění; testy používají vlastní dočasné soubory.

**Odvozený přijatelný místní plán:**

| Skupina | Plánovaný počet nebo čas |
|---|---:|
| Základ měřených nabídek / sekvenční seed | 2113 /200 |
| Vyhrazená opakování měřených getFeedPage / seed | 40 /10 |
| Bootstrap / příprava / kontrola seed / recovery správní volání | 400 /40 /40 /10 |
| Monitoring počáteční / průběžný / závěrečný | 10 /81 /10 |
| Celý sdílený work management | 591 z750 |
| Auth sign/signin/lookup/refresh / App Check | 100 každý /32 |
| Předfinancované úklidové sloty | 650 |
| Celkem measure / lifecycle / všechny pokusy | 2153 /1883 /4036 |
| Reads / index read batches / writes | 4397850 /7299 /317750 |
| Provozní rezervace podle dnešních horních mezí | 155,036219 Kč netto |
| Pracovní plán / úklidová allowance | 27 min /3 min |

Časový plán obsahuje1 min přípravu,4 min seed work +2 min původní seed gap,
1 min kontrolu seed,14 min celý měřený/recovery scénář,4 min závěrečný export
a1 min společnou rezervu na prodlevy. Není to měření cloudové latence. Jestliže
po přípravě nezbývá celý měřený scénář +export, práce se zastaví. Počty a čas
fází se ukládají do banky; restart nepřidává nový deadline ani kvóty. Základní
trace musí obsahovat všechny2113 nabídky/200 seedů, identity,650 cleanup rezervací
a samostatné závěrečné metriky. Úspěšné bankovní settlements a kontrola seedů
jsou další samostatné podmínky, pouhá rezervace není úspěšná operace.

Plán nezaručuje tři pokusy u všech akcí: libovolné kombinace retry ani celé
nezávislé maximum750 work/400 Auth/32 App Check se nesmějí sčítat nad původní
limity. Nepřijatelný plán, neplánovaná akce nebo vyčerpaná skupina skončí STOP;
stropy ani30minutové pracovní okno se nezvyšují. Již předfinancovaný úklid může
pokračovat po STOP či pracovním deadline; jeho prodlení se přizná a nikdy
nepovolí další pracovní požadavky.

**Místní ověření dokončené:** 440 nástrojových testů a 3 samostatné trvalé scénáře
prošly bez chyby či přeskočení. [Redigovaný výsledek](../benchmarks/CAPACITY_NEXT_RUN_LOCAL_2026-12-03.json)
je nový doklad; předchozí readonly JSON zachovává tehdejší stav před implementací.
Celý test použil skutečné trvalé soubory kampaně/banky, syntetické historické
doklady a vloženou místní identitu, seed, transport a dohled s urychlenými hodinami.
To není 100 souběžných cloudových relací ani potvrzení cíle 100 000/5 000.
Všech 2 113 nabídek a 200 seedů prošlo, 650 cleanup slotů zůstalo započtených.
Celkem 3 850 rezervací, z toho 1 737 lifecycle, s částkou 138,672733 Kč netto;
nákladová evidence přesně souhlasí s bankou. Je to rezervace horních mezí,
nikoli faktura. Druhý průchod potvrdil původní diagnostiku/STOP i dokončený
předfinancovaný úklid bez refundace. Neúplné místní vstupy včetně chybějícího
mock dohledu jsou odmítnuté před transportem. Živý seed zůstává chráněný;
mock test jeho produkční ochranu neuvolnil. Nezávislá revize protokolu,
aritmetiky a rozsahu prošla; šest starších stage regresí prošlo také po
poslední změně guardu. Kontroly dokumentace/metrik pro obě pracovní kopie prošly.
Zdroj f0f92de44887b7e9b56750c94ed77585a8fbfb7a má [úspěšné úplné CI 47059555192](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47059555192).
Tři stažené kapacitní JSON ve dvou artefaktech byly ověřené proti tomuto SHA, včetně 13
otisků přesných Git objektů. Původní emulátorové matice obsahují 43 čtecích,
40 zápisových a 8 údržbových záznamů; seed diagnostika 18 případů
s rollbackem a nejasným commitem. Nový trvalý simulovaný průchod v CI trval
18 min 19,870 s a potvrdil 2 113/200/650 i dokončený STOP úklid.
Celá prepared sada trvala 18 min 48,639 s, původní kapacitní sada 6 min 3,756 s
a nástrojové testy 52,321 s. Všechny tři CI časové limity byly dodrženy.
Oba nezávislé CI joby prošly. Redigovaný capacity-prepared-ci.json vznikl
v samostatném jobu mimo Java emulátor. Ani CI artefakty nejsou
cloudovým testem nebo důkazem skutečné útraty. Následný Markdown/progress
checkpoint má pouze dokumentační kontrolu a nenahrazuje tento úplný zdroj.

První zdroj b567dec /[CI47052471651](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47052471651)
neprošel: kombinovaný kapacitní krok42 vyčerpal15 minut, celý job skončil
cancelled. Kroky1–41 prošly; nástrojová sada trvala73,400s v původním120s
limitu. Původní backendové a seed případy v kroku42 prošly po přibližně377s;
nový souborový průchod se ve zbývajícím čase nedokončil. Jeho úspěch v CI
proto netvrdíme a tento neúspěšný pokus zachováváme.

CI je opravené rozdělením odpovědností: původní verify45min a kapacitní
emulátorový krok15min zůstávají, test:capacity-current opět obsahuje pouze
původní dvě integrační sady. Stejný plný souborový test bez změny jeho osmi
zdrojových hashů má vlastní nezávislý capacity-prepared job30min /test25min,
bez Java emulátoru či Flutteru. Běží v odděleném CI prostředí souběžně s verify;
oba používají stejný konzervativní selektor rozsahu. Dokumentační push
přeskočí těžké kroky nového jobu před instalací závislostí.
Jde o organizaci již schváleného CI, nikoli změnu30minutového cloudového
okna, Functions, provozní kapacity nebo finančního limitu.

Nový job ukládá třetí redigovaný capacity-prepared-ci.json ve vlastním artefaktu;
původní dvě měření zůstávají ve svém artefaktu. Před uzavřením je potřeba
úspěch obou jobů a ověření všech tří JSON proti přesnému zdroji. Volání
providerů ani živé identity nejsou součástí tohoto místního ověření.

Celý trvalý průchod na tomto Windows hostu trval23m57,231s bez fyzických
provider požadavků; celá trojice24m40,040s. Urychlené hodiny tuto režii záměrně nezapočítávají do
simulovaného scénáře. Před živým povolením je proto nutné zvlášť doložit také
časovou režii generátoru a jeho trvalých zápisů na skutečném runner hostu.
Přijatá aritmetika27 minut ani zelený simulovaný test tuto podmínku nesplní;
cloudový plán se nesmí spustit s předpokladem, že místní zápisy jsou zdarma
z hlediska času. Tímto nálezem se neprodlužuje okno ani nesnižuje odolnost
checkpointů proti pádu.

**Navazující živá brána:** vlastník odložil skutečný nákladový přehled na konec.
Jeho absence neblokuje tuto místní práci, ale před živou aktivací musí být
doložený včetně zachované rezervy. Následně je potřeba konkrétní souhlas pro
obnovu cíle, inventuru a nový živý běh/identity/okno s vazbou na přesný zdroj a CI.
Tato implementace staré povolení ani projekt neobnovuje. DEV, produkce, main,
Functions, Rules, plánovače, secrets, retenční lhůty a skuteční uživatelé se nemění.

<a id="next-run-host-proposal"></a>

### Navržený další místní úsek – režie trvalé evidence

Před novým živým pokusem doporučujeme místně změřit počet zápisů, objem,
serializaci/hashování a čas generátoru pro celý stejný trace. Kandidáty jsou
vynechání zápisu přesně nezměněného checkpointu a atomické souhrnné uzavření
předplacených nevyužitých úklidových slotů. Vynechat se smí jen stav, jehož
poslední uložení skutečně uspělo; neúspěšný zápis zůstane nutný pro opakování.
Každý skutečný transport musí
nadále následovat až po trvalém zapsání své rezervace a finančního potvrzení;
žádný nejasný pokus se nevrací do rozpočtu. Souhrnné uzavření nevyužitých
slotů nemění jejich rezervované částky a neodesílá požadavky.

Výstupem by byly regrese pádu mezi zápisy, restartu, souběhu a STOP, stejných
2113/200/650 operací a měření se skutečnými hodinami na zvoleném hostu.
Časovou proveditelnost musí ukázat měření včetně přípravy a celého scénáře,
nikoli jen rychlejší CI. Pokud by bylo nutné změnit diskový formát nebo hosta,
předloží se tato konkrétní varianta zvlášť.

Vlastník tento místní úsek výslovně schválil odpovědí „Schvaluji místní
optimalizaci a testy“ na call_385dd97dbd304ecda150af9aca966c7a. Souhlas
zahrnuje uvedené dvě optimalizace, chybové a časové testy, dokumentaci,
commit/push a CI; živé prostředí ani diskový formát tím neměníme.

<a id="journal-overhead-local-results"></a>

### Optimalizace journalů – místní výsledek 3. prosince 2026

Schválený balík z call_385dd97dbd304ecda150af9aca966c7a je místně dokončený
ve větvi feature/capacity-journal-overhead nad 20956d0. Výsledek předchozího
balíku f0f92de/CI47059555192 se tím nepřepisuje. Zdroj 974290fa4de0389ce1f5c10556ea7a702514541d má
[úspěšné úplné CI 47076448153](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47076448153); oba nezávislé joby verify a capacity-prepared
prošly. Tři stažené reporty ve dvou artefaktech odpovídají přesnému SHA,
včetně 17 hashů Git objektů (5 seed + 12 journal/pacing zdrojů). CI potvrzuje
2 113/200/650, 3 850 rezervací/138,672733 Kč a nulovou refundaci při STOP;
plný syntetický průchod trval 908,659 s.
Aktuální emulátorové reporty obsahují 43 čtecích,
40 zápisových a 8 údržbových záznamů;
seed 18 případů s rollbackem i nejasným commitem.
I/O metriky a vazby banky/kampaně jsou rovněž ověřené. Tento úspěch
nenahrazuje níže uvedené odmítnutí místní časové brány a není živým testem. [Redigované měření](../benchmarks/CAPACITY_JOURNAL_OVERHEAD_2026-12-03.json).

- Přesně nezměněný již úspěšně uložený admission checkpoint se nepřepisuje.
  Časové kontroly běží vždy; neúspěšný zápis zůstane nutný pro další pokus.
  Obnovená instance nejdřív znovu prokáže úspěšný zápis, čas ani rezervace neresetuje.
- Pouze deterministický nevyužitý suffix již předplacených 650 slotů se uzavře
  jedním atomickým zápisem. Celý rozsah se ověří před první změnou. Skutečné
  požadavky si zachovávají jednotlivá potvrzení a nejasný výsledek se nerefunduje.
  Při nejasném zápisu se bankovní instance zavře; její stará paměť nesmí
  přepsat možný úspěšný rename. Terminální escrow se uloží až po bance.
- Volitelný místní probe měří počty, úspěšně zapsané UTF8 bajty, hashování,
  serializaci a I/O pouze v paměti. Výchozí stav je vypnutý; formát/checksum
  bajty se nemění. Do měření neukládá hodnoty, cesty, obsah ani tokeny.

**Regrese:** 462/462 nástrojových testů a 3/3 trvalé připravené
scénáře prošly; cílená dřívější sada 97/97 a konečné host testy zahrnují i zachování
skutečné částečné banky při druhé chybě úklidu. Ověřený je neúspěšný zápis,
pád před/po rename, restart, opakování, souběžný vlastník, STOP, neztracené
finanční ACK a zákaz skutečného požadavku z již uzavřeného nevyužitého slotu.
Nezávislá revize protokolu, měření a časových cest nenašla další blocker.
Skutečné staré čtyři doklady mají původní SHA; původní campaign claim nevznikl.

**Zrychlený celý průchod:** 2 113 nabídek, 200 sekvenčních seedů, 650 nabitých
úklidových slotů, celkem 3 850 rezervací/138,672733 Kč netto; přesná shoda banky
a kampaně. Jde o syntetickou rezervaci, nikoli novou skutečnou útratu. STOP
scénář dokončil předfinancovaný úklid, původní diagnostiku i všechny částky zachoval.
Celý aktuální průchod trval 1106,195 s. Probe zaznamenal
23117 úspěšných checkpoint zápisů a 24171920817 bajtů;
hashování/kanonická serializace 753,504 s, výsledná JSON serializace
107,147 s, souborové I/O 34,513 s.
Čas checkpoint checksumů je podmnožina celkového hashování, nesčítá se dvakrát.
Probe zahrnuje také závěrečné čtení důkazů. Souhrn kampaně je paměťový pohled;
banka, fáze a diagnostika jsou znovu načtené kontrolované diskové doklady.

Historický Windows plný průchod byl 1 437,231 s bez nového probe; starý CI
1 099,870 s. Nejde o opakovaný kontrolovaný benchmark se stejnými podmínkami.
Jedna skutečná operace v pevném čase nyní vyžaduje tři bankovní zápisy;
původních pět je odvozeno ze starého kódu. Závěrečný nevyužitý rozsah po
jednom skutečném úklidu nyní vyžaduje jeden bankovní zápis namísto 649 jednotlivých.
Tyto úspory nelze vydávat za stejné procento zrychlení celého běhu.

**Skutečné hodiny – odmítnutá časová brána:** jediný samostatný měřicí pokus
bez souběžných testů skončil po 30,160 s. Banka správně
zastavila práci kvůli oversight-lost během počátečního předplacení, při
616/650 rezervacích a 2903824 syntetických µKč. Supervisor ještě nebyl spuštěný.
Nevznikla kohorta, seed ani měřený transport; po chybě nedokončeného escrow je
uložená i druhá diagnostika úklidu. Dočasná místní fixture byla odstraněná.
Nula provider/HTTP volání a živých Auth účtů. Těchto 3094 zápisů
obsahovalo 447930758 bajtů a 17,054 s hashování.
Žádný deadline, 30s dohled, množství rezervací nebo hodiny se kvůli neúspěchu nezměnily.
Zrychlený test tento výsledek nenahrazuje. I úspěšný místní průchod by byl jen
dolní mez: skutečné identity, payloady a write registry jsou zde syntetické.
Cloudový cíl ani časová způsobilost runneru proto nejsou potvrzené.

Místní časový pokus lze z kořene samostatné pracovní kopie zopakovat příkazem
`node tools/cloud_capacity_host_probe.mjs --real-clock --output build/capacity-host-NEW.json`.
Výstupní název musí být nový; CLI odmítne přepis, cestu mimo místní build,
URL, projekt i jiné přepínače. Přijatý místní průchod vrací exit 0,
naměřené odmítnutí exit 2, odmítnutý příkaz či zápis reportu exit 1.
Tento příkaz nikdy nepovoluje cloudový běh; provozní cíle z CLI přijmout neumí.

Vlastník uvedl **Usage cost 0,04 Kč** pro vyžádaný projekt
shoutout-capacity-20261201 za 1.–3. 12. 2026. Údaj není nezávisle ověřený;
kredity, daň ani konečnost nebyly uvedené. Nenahrazuje staré rezervace a
neuvolňuje konzervativní obálku. Původních 1 000 Kč, 30% rezerva a staré
doklady/STOP zůstávají; nové živé povolení nevzniká. CI workflow, diskový
formát, host, DEV/produkce, Functions, Rules a retenční lhůty se nemění.

<a id="journal-preallocation-proposal"></a>

### Další návrh – příprava předplaceného úklidu a rostoucí evidence

Před novým živým plánem navrhnout a samostatně schválit omezené hromadné
předplacení pevných 650 cleanup slotů. Každý slot musí mít stejnou částku,
identitu, admission vazbu a důkaz kampaně jako dnes; teprve úplný trvalý zápis
a finanční ACK všech rezervací mohou povolit první skutečný požadavek.
Nejasné mezikroky zůstávají nabité a obnovitelné. Zachovat dnešní diskový
formát, úplnou kontrolu při znovuotevření, STOP a 30s dohled; neopravovat
výkon přidáváním falešného heartbeat, resetem hodin nebo delším limitem.

Součástí navazujícího návrhu mají být měření rostoucích validací/hashů a
testy každé hranice zápisu banky/kampaně/ACK, restartu, souběhu a nulového
transportu z neúplné přípravy. Potom opět celý lokální scénář se skutečnými
hodinami. Pokud samotné předplacení nestačí, nejdřív doložit další konkrétní
příčinu; diskový formát nebo host měnit až po samostatném rozhodnutí.
Vlastník na konkrétní návrh navázal pokynem „pokračuj v práci a udělej toho
co nejvíc najednou“. Tento pokyn přijímáme jako souhlas s popsaným společným
místním balíkem předplacení a validací, včetně regresí, časového průchodu,
dokumentace, commitu/pushe a společného CI. Místní výsledek je dokončený ve větvi
feature/capacity-preallocation nad f8b1ee1; konkrétní důkazy jsou níže. Formát, host, finance, STOP a
provozní meze zůstávají. Obnova cloudového projektu, živé identity, volání,
nasazení ani další produktové změny součástí tohoto místního pokynu nejsou.

<a id="preallocation-local-results"></a>

### Pevné předplacení a opakované validace – místní výsledek 3. prosince 2026

Dokončený společný místní balík navazuje na výslovný pokyn vlastníka
„pokračuj v práci a udělej toho co nejvíc najednou“ po konkrétním návrhu.
Větev feature/capacity-preallocation nad f8b1ee1; kód i automatické místní
ověření hotové. Zdroj dc14cbd51f323a8e85c3ff497bafcc6e8caa8d9c má
[úspěšné úplné CI 47127461395](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47127461395). Oba joby verify a capacity-prepared prošly.
Tři stažené reporty ve dvou artefaktech odpovídají přesnému SHA, včetně
17 hashů Git objektů (5 seed + 12 zdrojů protokolu/měření). CI potvrzuje
2 113/200/650, 3 850 rezervací/138,672733 Kč a nulovou refundaci při STOP.
Celý simulovaný protokol v CI trval 692,803 s;
emulátorové reporty obsahují 43 čtecích, 40 zápisových
a 8 údržbových záznamů, seed 18 případů s rollbackem
i nejasným commitem. I/O a bank/campaign vazby jsou ověřené. Tento úspěch
nenahrazuje níže uvedené odmítnutí skutečného časového měření.
[Redigované důkazy](../benchmarks/CAPACITY_PREALLOCATION_2026-12-03.json).

**Pevná dávka:** všechny staré prefixy, identity, ceny a konečné kvóty se
ověří před změnou. Následují trvalé etapy admission WAL → campaign intent
a cena → bankovní operace/proofs → campaign ACK nad čerstvě přečtenou bankou
→ escrow. Každá finanční etapa má jeden atomický zápis do svého existujícího
JSON; obnovení po pádu používá stejné řádky a důkazy. Čerstvá pevná dávka
v testu s pevným časem vyžaduje 2 bankovní a 2 campaign zápisy; dřívějších
1 300 + 1 300 je odvozeno z původního postupu po 650 slotech. Při postupujícím
čase může kontrola checkedAt uložit samostatný časový checkpoint.
Nejasný zápis zavře vlastníka do znovuotevření. STOP nedofinancuje neúplný
prefix; pouze již úplná zaplacená dávka může dokončit ACK pro úklid.

**Validace:** hash mezí každého endpointu se počítá jednou za validaci.
Soukromá instance cache může použít dříve ověřený důkaz pouze při přesném
tvaru deseti polí a shodě všech sedmi skutečně primitivních vstupů.
Stav, výsledek, bankApplied, aktuální meze, vazba běhu, součty/strop, claim
a diskové ACK se kontrolují dál. Neznámá či objektová legacy pole používají
původní úplné hashování; restart začíná prázdnou cache. Regrese zahrnuje
změnu uvnitř pole fingerprintu i String-object opId. Bankovní číselné součty
se porovnávají přes přesnou sadu klíčů a jednotlivá celá čísla; run hash zůstal.

**Regrese:** 508/508 nástrojových a 3/3 trvalé scénáře prošly.
Cílené sady ověřily všechny čtyři hranice finančního zápisu před/po chybě,
ztracené ACK, prefix/díru/foreign row, restart, dva vlastníky, STOP a escrow.
Paritní sada 31/31 navíc mění costMicros, deletes a reads po konstruktoru:
neshoda končí před prvním zápisem a zachová bajty obou evidencí i admission.
Zrychlený celý průchod obsahuje 2 113 nabídek, 200 sekvenčních seedů a 650
předplacených slotů, 3 850 rezervací/138,672733 Kč netto; banka a kampaň souhlasí.
STOP scénář zachoval původní diagnostiku i všechny částky, úklid dokončil.
Aktuální celý průchod trval 889,839 s, s 20521
checkpoint zápisy/23784629107 kumulativními bajty.
Historický Windows zdroj 974290f měl 1 106,195 s; jde o jednotlivá pozorování,
nikoli kontrolovaný benchmark ani cloudovou latenci.

**Skutečné hodiny:** první kandidát skončil po 72,964 s během synchronního
mock řetězce identit; celé předplacení již bylo hotové, původní timer ale
neměl příležitost běžet. Tento report i jeho zdrojové hashe zůstaly zachované.
Oprava věrnosti testu přidala jen realClock setImmediate po dokončených
syntetických I/O operacích. Žádné předání řízení uvnitř WAL/intent/bank/ACK,
ruční heartbeat/tick, zpoždění, změna času či limitu. Regrese 5/5 ověřila
skutečné fixture cesty a rozdíl real/accelerated; zrychlená větev žádné nové
čekání nezískala. Report model callbacků výslovně označuje.

Druhý kandidát prošel přípravou a 200 seedy, potom skončil po
380,216 s při 373/2 113 měřených akcích.
Supervision důvod je metrics-oversight-lost; bankovní manual-stop vznikl
propagací abort signálu scheduleru, ne zásahem člověka. Všech 373 dokončených
akcí má časový vzorek. Úklid dokončený, dočasná fixture odstraněná.
Naměřeno 10 061 zápisů/7 039 683 639 bajtů, bez I/O chyby či rename retry;
kontrolní součty 136,638 s jsou podmnožinou celkových 159,787 s hashování.
Serializace výsledného JSON 28,944 s, souborové I/O 13,368 s. Zaznamenaný
lag dosáhl 16,449 s; chybějící další vzorek nelze vydávat za absenci blokování.
Dominují přepisy celých rostoucích souborů. Časová brána je odmítnutá.

Po dokončení druhého měření se doplnila jen obranná shoda celého unitsDigest
a ceny před prvním zápisem, která obnovuje kontrakt původní per-slot cesty.
Je ověřená cíleně a úplným finálním protokolem; známý neúspěšný časový trace
se kvůli této kontrole neplatné konfigurace neopakoval. JSON zachovává původní
hash měřeného jádra, hash finálního jádra i přesnou vloženou kontrolu pro
rekonstrukci. Všech ostatních 11 hashů druhého měření souhlasí s finálním zdrojem.
Žádný úspěch finálního hostu tím netvrdíme.

**Hranice:** nula provider/HTTP volání a živých Auth účtů, bez deploy/main,
nových služeb, změn formátu/hostu/workflow/limitů/retence. Původní čtyři skutečné
historické doklady mají stejné SHA a claim nevznikl. Usage cost 0,04 Kč
zůstává údajem od vlastníka bez nezávislého ověření, kreditů/daně či finálnosti.
Původních 1 000 Kč a 30% rezerva se zachovávají. Syntetické částky nejsou faktura.
MVP cloudový test, skutečný plný generátor i kapacita aplikace zůstávají otevřené.

<a id="journal-encoding-next-proposal"></a>

### Další návrh – bajtově shodný kodér a omezená dávka

Navrhnout samostatný místní experiment rychlejšího kanonického kódování
a bezpečného opakovaného použití přesně nezměněných fragmentů. Výsledek musí
mít stejné kanonické bajty a SHA jako zmrazený původní kodér; uložený payload
dál zachová dosavadní pořadí klíčů a formát. Atomické zápisy, předtransportní
rezervace/ACK, STOP, kvóty a časové pojistky zůstanou.

Ověřit skutečné snapshoty banky/kampaně i Unicode/escapování, číselné klíče
(JSON enumeruje array-index klíče číselně), pole/díry/undefined, -0, NaN a nekonečná
čísla, sdílené reference a vnořené mutace. Objektová identita sama není důkaz
neměnnosti. Pro toJSON/accessory/nonplain/BigInt/cykly zachovat původní cestu,
pokud přesná shoda chování není prokázaná. Probe on/off i před/po rename musí
zachovat původní chyby a checkpoint bajty.

První skutečné časové měření omezit na dávku 100 rezervací nad realisticky
velkou evidencí 2 000 řádků; teprve podle výsledku celý místní trace. Rychlejší
kodér nemusí stačit, protože objem úplných přepisů stále roste kvadraticky.
Append-only nebo rozdělená evidence je samostatný formát/obnovovací kontrakt
a potřebuje nový konkrétní návrh a souhlas. Tento odstavec je zatím návrh,
nikoli povolení k další implementaci, obnovení projektu či živé zátěži.

<a id="canonical-encoding-local-results"></a>

### Bajtově shodný kodér – místní výsledek 3. prosince 2026

Výslovný pokyn vlastníka „dobře pokračuj“ navazuje na konkrétní
[místní návrh](#journal-encoding-next-proposal). Větev
feature/capacity-canonical-encoding nad 8be99bb. Implementace a místní
ověření hotové. Zdroj 500f7246255ebcf51f795ec540dd3d3799e3978b má [úspěšné úplné CI 47147385367](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47147385367).
[Redigované důkazy](../benchmarks/CAPACITY_CANONICAL_ENCODING_2026-12-03.json).

**Kontrakt:** kanonické bajty a SHA zachované, payload se dál zapisuje
v původním pořadí klíčů. Paměťově omezené plány klíčů a primitivní fragmenty
vždy znovu kontrolují přesné klíče i hodnoty; identita objektu nestačí.
Getter/toJSON/Proxy, nestandardní objekty, díry, BigInt a cykly použijí
původní kodér bez předčasných vedlejších účinků. Změny použitých Array metod
přepnou na původní cestu. Číselné klíče respektují nativní pořadí.
Atomický rename/retry, probe on/off, WAL → intent → bank → ACK,
STOP, finance a časové meze zůstaly. Jediný místní comparison scope
umožňuje přesné srovnání; vnoření se odmítne a starý handle neuzavře nový.
Návrat na původní kodér nevyžaduje převod souborů.

**Regrese:** 558/558 nástrojových testů,
nezávislý zmrazený oracle včetně 600 stromů a kontrol vedlejších účinků.
Přísná akceptace vyžaduje skutečné 3 finální checkpointy, úplný restart,
100 DONE +100 ACK z diskových řádků, stejné limity/čas, 650 slotů,
bank/campaign shodu, nulové IO chyby i externí přenosy a odstraněné fixture.
56 negativních mutací ověřuje odmítnutí neúplných důkazů.

**Skutečné hodiny, finální dávka:** dvě nezávislé syntetické 2 000řádkové
evidence se stejným mixem, plné původní konstruktory, 10 nově financovaných
kontrol dohledu a poté 100 synchronních reserve/ACK/read-disk/settle kroků.
Žádný yield ani heartbeat uvnitř dávky. Původní cesta dokončila
93/100 za 30,089 s, kandidát
100/100 za 24,841 s.
Kandidát je přijatý pro tuto místní dávku.
Celkový elapsed zahrnuje i studené ověření po zavření dohledu;
není tvrzením, že celý experiment trval pod 30 sekund.

První starší dávka také prošla kandidátem 100/25,674 s proti 91/30,035 s.
Následné defenzivní opravy prototypové parity a akceptace mají jiné hashe;
původních 15 hashů lze přesně rekonstruovat ze zachovaných zdrojů.
Finální dávka i celý následující průchod mají své vlastní finální hashe.

**Celý místní trace:** celý místní průchod neprošel: 200/200 seedů, 298/2 113 akcí, 297,216 s; úklid dokončený, fixture odstraněná.
Finální bankovní součty a kampaň jsou zapsané [níže](#canonical-real-clock-results).
Syntetické identity, odpovědi a registry podhodnocují skutečnou klientskou
práci; toto není cloudový test, faktura ani měření kapacity 5 000 relací.

**Hranice:** nula provider/HTTP volání a živých Auth, bez deploy/main,
obnovení projektu, nového formátu, změn hostu/workflow/limitů/retence.
Původních 1 000 Kč a 30% rezerva zůstávají; Usage cost 0,04 Kč je stále
údaj od vlastníka bez ověření konečnosti. Append-only evidence nebyla
implementovaná; případný návrh je samostatný schvalovaný kontrakt.

<a id="canonical-real-clock-results"></a>

### Celý průchod se skutečnými hodinami – bezpečně odmítnutý

[Původní report a ověřené hashe](../benchmarks/CAPACITY_CANONICAL_REAL_CLOCK_2026-12-03.md).
Finální zdroj 500f724 má 13 shodných hashů s měřením. Po 200 seedech
proběhlo 298/2 113 akcí; za 297,216 s nastal metrics-oversight-lost.
Bankovní manual-stop je předání zrušení po tomto STOP, nikoli ruční zásah.
Úklid doběhl, fixture odstraněná, 1 950 rezervací a 68 493 358 syntetických
microCZK přesně souhlasí mezi bankou a kampaní; nic se nevrátilo do rozpočtu.

9 405 checkpointů přepsalo kumulativně 6 357 056 447 B. Digest zabral
84 097 ms, jeho checksum podmnožina 68 108 ms, payload serializace
25 609 ms a IO 12 049 ms. Tyto časy nelze všechny sečíst.
Nula IO chyb/retry. To potvrzuje přetrvávající režii celého stavu;
neizoluje to každou jednotlivou příčinu načasování dohledu.
Průchod není přijatý a menší počet dokončených akcí neumožňuje tvrdit
zrychlení celého scénáře vůči předchozímu běhu.

Původní 4 skutečné doklady a neexistence nového claimu se znovu ověřily.
Původní Usage cost/rezervy/STOP zůstaly; žádný nový provider/Auth/deploy.
Úspěch omezené dávky ani případné zelené CI nenahrazují chybějící
celý skutečně časovaný průchod nebo cloudový kapacitní test.

<a id="canonical-ci-results"></a>

### Přesné úplné CI a artefakty kodéru

Zdroj 500f7246255ebcf51f795ec540dd3d3799e3978b má [úspěšné úplné CI 47147385367](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47147385367).
Oba joby dokončené úspěšně. Tři JSON reporty ve dvou artefaktech odpovídají
přesnému zdroji; 18 hashů se ověřilo proti surovým Git souborům, včetně
nového kodéru. Aktuální adaptéry: 43 čtecích,
40 zápisových a 8 údržbových případů;
18 seed případů, rollback a nejasný commit. Celý akcelerovaný protokol
dokončil 2 113 akcí, 200 seedů, 650 placených úklidových slotů a 3 850
rezervací /138 672 733 syntetických microCZK. STOP scénář zachoval původní
diagnózu, nulový refund a dokončený úklid. Žádné skutečné provider/Auth.

Akcelerovaný celý průchod na CI trval 356761 ms;
to je místní CPU/IO čas s řízenými hodinami. Skutečně časovaný průchod
výše zůstává odmítnutý při 298/2 113; zelené CI tento rozdíl nemaže.
Poslední bookkeeping mění pouze Markdown a evidenci postupu, bez sestavení
aplikace nebo nasazení. Původní váhy/stavy milníků zůstávají.


<a id="append-journal-local-proposal"></a>

### Další konkrétní návrh – pouze místní verzovaná evidence přírůstků

**Schváleno vlastníkem; implementace a dávka hotové, celý skutečný průchod odmítnutý.** Kodér snížil konstantu, ale banka
při fence/reserve/settle/sample/heartbeat dál serializuje operations,
campaignProofs, admission.requests a vzorky; kampaň při intent/ACK celý
reservations. Cena jedné akce roste s historií, celkově přibližně O(N²).

Navržený společný místní balík:

1. Připravit oddělenou novou verzi pro dva přírůstkové logy banky/admission
   a kampaně. Malé typované záznamy ponesou pořadí, předchozí hash, checksum
   a přesnou vazbu manifest/source/run. Nový požadavek bude doplňovat změnu,
   nikoli přepisovat staré řádky. Staré zapečetěné soubory/STOP/claim zachovat;
   žádný skutečný starý běh ani živý projekt nepřevádět.
2. Zachovat čtyři trvalé bariéry admission WAL → finanční rezervace →
   bankovní rezervace → campaign ACK před přenosem. ACK musí svazovat přesné
   bankovní pořadí a hash; výsledky a STOP se také uchovají. Změna nesmí
   oslabit potvrzení zápisu. Žádné refundování nejasných pokusů.
3. Studené otevření ověří oba řetězce a vazby, pak se ověřují nové přírůstky.
   Nejasný tail, poškozený střed či chybějící potvrzený záznam skončí STOP
   nebo již financovaným úklidem; potvrzená historie se tiše nezkrátí.
   Po prvním novém finančním záznamu musí být starý writer blokovaný.
   Návrat vyžaduje kompatibilní reader/export, nikoli starý neaktuální soubor.
4. Propojit skutečnou banku, kampaň, admission a mock orchestraci za vypnutou
   volbou. Ověřit každou crash/partial-write hranici, ztracené ACK, restart,
   dva vlastníky, nejasné výsledky, STOP a finanční/mechanické limity;
   následně stejnou dávku 100/2 000 řádků a celý trace se skutečnými hodinami.
5. Zahrnout dokumentaci, důkazy bez nových vah a společný commit/push/úplné CI.
   Obecná kompakce, více hostů a další služby nejsou pro tento balík nutné.

Bez změny 30s/30min dohledu, rozpočtu, identity akce, aplikace, hostu,
prostředků, retence, Scheduleru nebo CI workflow. Bez živých volání,
Auth/klíčů, obnovy projektu či nasazení. Živý pokus se rozhodne zvlášť.
Nový souhlas je nutný, protože současný schválený balík výslovně zakazoval
změnu diskového/obnovovacího formátu; [AGENTS.md](../../AGENTS.md),
Práce se změnami, vyžaduje „při podstatném rozšíření si vyžádej nový souhlas“.


<a id="append-journal-local-results"></a>

### Přírůstková evidence – místní implementace a finální dávka

[Strojové důkazy](../benchmarks/CAPACITY_APPEND_JOURNAL_2026-12-03.json).
Nový formát append-v1 je výslovná volba pouze pro místní mock v2;
výchozí checkpoint-v1 ani živý adaptér se nezapínají jinak. Banka/admission
a kampaň mají vlastní řetězený log a malou trvale potvrzenou HEAD pečeť.
Sdílený původní zámek a nový marker blokují starého writera; není zde
tichý návrat k zastaralému checkpointu, truncation ani refund nejasného pokusu.

WAL → finanční rezervace → banka → ACK zůstávají před přenosem. ACK nese
přesné bankovní pořadí/hash; studené otevření ověří celý řetězec a historický
prefix. Každý append dál provádí tři fsync. Neúplný/nejasný zápis uzavře
vlastníka. Horká cesta používá ověřený skutečný owner, stat/HEAD/tail a sdílí
jen ověřené neměnné primitivní řádky; změněné či neznámé vstupy kontroluje
znovu. Předpokladem je důvěryhodný místní filesystem, nikoli odolnost proti
útočníkovi přepisujícímu soubory i jejich metadata.

Po odstranění opakovaného načítání celého bankovního důkazu a bezpečném
sdílení neměnných řádků prošlo **608/608 nástrojových testů**, bez skipu,
za 106,025 s. Zahrnují pádové hranice, dva vlastníky, nejasný zápis,
starého writera, restart, exact-prefix ACK, COW a izolaci veřejných snapshotů.
Celý zrychlený průchod starého i nového formátu prošel přesným úplným CI
[47172064019](#append-journal-ci-results). Předběžný místní append průchod 3/3 prošel,
ale byl před finálními optimalizacemi, a proto není důkazem přesného zdroje.

| Skutečně časovaná dávka se 2 000 výchozími řádky | Dokončeno | Dávka | Výsledek |
|---|---:|---:|---|
| Původní checkpoint s dnešním kodérem | 100/100 | 26,804 s | přijata |
| Nový append-v1 | 100/100 | 25,208 s | přijata |

V témže rozsahu pozorování původní cesta zapsala 817 checkpointů /
891 478 098 B. Append zapsal 789 přírůstků / 570 288 B logu + 585 414 B
pečetí a 24 zbývajících checkpointů / 98 668 B; provedl 2 367 fsync.
Studené otevření 2,383 s a příprava 2,547 s jsou vykázané zvlášť, nejsou
součástí 25,208 s. Obě fixture jsou uklizené, chyby zápisů nulové.
Logická kanonická reprezentace je shodná; fyzické append soubory se
nezaměňují za byte-identické staré JSON soubory. Předběžné pokusy 91/100,
99/100 a 100/100 se zachovávají v důkazech včetně vlastních hashů zdrojů.

**Celý skutečně časovaný průchod neprošel:** 200 seedů, 563/2 113 akcí
za 425,904 s; metrics-oversight-lost, úklid dokončený.
[Celý report a hranice](../benchmarks/CAPACITY_APPEND_REAL_CLOCK_2026-12-03.md).
Úplné CI přesného zdroje prošlo; dávka ani řízené hodiny nepotvrzují celou
skutečnou orchestraci. [CI a artefakty](#append-journal-ci-results). Rozpočet, STOP,
30s/30min hranice, 650 financovaných úklidových slotů a staré důkazy
zůstávají. Žádné cloudové volání, Auth, obnova projektu, nasazení ani
změna prostředků nevznikly. Kapacita 100 000/5 000 není tímto přijata.



<a id="append-journal-ci-results"></a>

### Přírůstková evidence – přesné úplné CI a artefakty

Zdroj 7c516391995f90925e8b8418e32f4121c150750b má [úspěšné úplné CI 47172064019](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47172064019).
Oba joby jsou dokončené úspěšně. Ve třech JSON reportech dvou vybraných
artefaktů bylo ověřeno 20 unikátních hashů proti raw Git souborům.
Jde o vybrané vstupy měření/protokolu, nikoli celý tranzitivní graf importů.
Aktuální adaptéry: 43 čtecích, 40 zápisových,
8 údržbových případů; 18 seed případů, rollback a nejasný commit.

Legacy i append-v1 dokončily stejný zrychlený průchod: 2 113 akcí,
200 sériových zdrojů, 650 financovaných úklidových slotů, 3 850 rezervací
a 138 672 733 syntetických microCZK. Oba STOP testy zachovaly původní
diagnózu, žádný refund a dokončený úklid. Žádné skutečné provider/Auth.
Append kampaň je doložená trvalým replayem. Zrychlený append trace trval
293494 ms, legacy 543352 ms;
to je CPU/IO čas s řízenými hodinami, nikoli skutečná nabídková latence.

Append pozorovač ve fullCase: 19771 záznamů,
16335972 B logu +
14637722 B pečetí,
59315 fsync, nula chyb.
Časy append/checkpoint pozorovačů se nepřičítají přes sebe.
Celý skutečně časovaný průchod nadále zůstává odmítnutý při 563/2 113;
zelené CI jej nenahrazuje. Připravený lokální formát je uzavřený,
hostová/cloudová akceptace a další návrh plánování zůstávají otevřené.
Poslední bookkeeping mění pouze Markdown a evidenci postupu, bez buildu
aplikace nebo nasazení. Původní váhy/stavy milníků zůstávají.

<a id="append-scheduling-local-proposal"></a>

### Další návrh – pouze místní férové plánování zátěžového runneru

**Schválený místní balík uzavřený; skutečný průchod neprošel, úplné CI prošlo.** Nová přírůstková
evidence a její dávka jsou ověřené; celý skutečný průchod ukázal samostatné
omezení spouštění vln. Nejde o nový nález v nasazené aplikaci. Pevný
20s interval dotazů na metriky a naměřené zpoždění event loop 17,873 s se
mohou dostat přes dnešní 30s mez dostupnosti dohledu.

Jeden společný místní balík:

1. Přidat omezenou diagnostiku plánovaného/skutečného startu vln a splatného
   dotazu na metriky, jeho zahájení/dokončení a stáří dohledu. Pouze časy,
   pořadí a počty, bez obsahu, identity a přihlašovacích údajů.
2. Za výchozí vypnutou místní volbou rozdělit spouštění nezávislých
   splatných událostí skutečným setImmediate turnem. Zachovat původní
   offered/plannedAt, všech 2 113 akcí, závislosti a maxConcurrent 100;
   opožděné spuštění musí dál přiznaně měřit queueLag. Před dalším
   spuštěním po await znovu ověřit STOP. Žádné obnovování deadline,
   vynechání akce, umělý heartbeat ani přesunutí poll před healthy kontrolu.
3. Finanční WAL → kampaň → banka → ACK zůstane souvislou trvalou bariérou
   před přenosem. Neodstraňovat fsync, neslučovat finanční rezervace,
   neměnit formát ani vracet nejasné částky. Plánování neurčuje novou
   četnost metrik; původních 20 s / 30 s / 30 min zůstává.
4. Ověřit okamžité i opožděné místní odpovědi, maxConcurrent a závislosti,
   STOP mezi starty i během ACK, restart a poctivé časové vzorky. Spustit
   celý stejný trace se skutečnými hodinami samostatně, bez jiných těžkých
   místních testů. Pokud neprojde, ponechat negativní výsledek; další
   asynchronní diskové jádro není automaticky součástí tohoto návrhu.
5. Dokumentace, důkazy bez nových vah a společný commit/push s úplným CI;
   žádná změna workflow CI a žádný ruční test aplikace.

Pouze místní mock v2, výchozí vypnuto. Bez živých volání, Auth, klíčů,
obnovy projektu, nasazení, změny rozpočtu/hostu/prostředků, retence,
Scheduleru, DEV/produkce či main. Jde o nový kontrakt plánování spuštění,
nikoli další opravu diskového formátu. Proto jej před implementací
předkládáme podle [AGENTS.md](../../AGENTS.md), Práce se změnami:
„při podstatném rozšíření si vyžádej nový souhlas“.


<a id="cooperative-local-results"></a>

### Kooperativní spouštění – místní implementace a nástrojové ověření

[Strojové podklady](../benchmarks/CAPACITY_COOPERATIVE_LAUNCH_2026-12-03.json).
Větev feature/capacity-cooperative-launch nad badfd34. Výchozí běh zůstává
původní; nový režim vyžaduje explicitní --real-clock --append-journal
--cooperative-launch, lokální mock v2 a skutečnou diagnostickou capability.
Brány odmítají jiné kombinace před založením stage či portovým požadavkem.

Po startu nezávislé splatné akce následuje skutečný setImmediate turn,
pak znovu STOP/bank/oversight před dalším startem. Finanční WAL/charge/
bank/ACK uvnitř adapteru se nerozdělují; původní offered/plannedAt,
2 113 akcí, závislosti a souběh nejvýše 100 zůstávají. QueueLag se dál
počítá ze skutečného startu, nic se nevynechává. Není přidaný heartbeat,
poll, časová rezerva, nový Scheduler ani úprava trvanlivosti.

Diagnostika uchová posledních 1 024 skalárních událostí a souhrny všech
počtů/maxim. Tick zaznamená původní splatnost před healthy kontrolou;
poll zaznamená skutečný start po rezervaci a návrat odpovědi před
settlementem. Neplatné časy se nepřevádějí ani nenahrazují: původní
STOP pokračuje a timingObservationFailures odliší chybějící pozorování.
Přijetí hosta vyžaduje všech 2 113 launch/turn konců, 2 113 trvalých
vzorků a nula chyb pozorování vedle původních finančních/IO bran.

Prošlo **645/645 nástrojových testů**, bez skipu, za 116,590 s. Nové
regrese: 19 schedulerových případů včetně všech nabídek, skutečných
turnů a peak100 s opožděnými odpověďmi; 7 supervisor, 7 diagnostických
a 4 integrační. STOP mezi starty i během synchronní ACK bariéry,
restart a výchozí původní vlna zachované. Regrese chybných hodin
porovnává přesný původní STOP i jeho bajty bez vlivu pozorovače.

**Celý skutečný trace neprošel:** 200/200 seedů, 1970/2 113 akcí
za 1133,071 s, důvod admission-phase-time-budget; úklid dokončený.
[Celý report](../benchmarks/CAPACITY_COOPERATIVE_REAL_CLOCK_2026-12-03.md).
Úplné CI přesného zdroje a 21 vybraných hashů prošlo.
[CI a artefakty](#cooperative-ci-results). Předchozí
negativní výsledek 563/2 113 zůstává zachovaný samostatně. Nové měření
se nebude vydávat za úspěšné pouze podle zelených testů. Žádné provider
volání, živé Auth, obnova projektu, nasazení ani změna rozpočtu/hostu.


<a id="cooperative-ci-results"></a>

### Kooperativní řízení – přesné úplné CI a artefakty

Zdroj 670fe0d023724a144d440607fd7e5c729cdf9419 má [úspěšné úplné CI 47189184818](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47189184818).
Oba joby dokončené úspěšně. Tři JSON reporty ve dvou vybraných artefaktech
odpovídají 21 unikátním raw Git hashům, včetně timing modulu. Jsou to
vybrané vstupy měření/protokolu, nikoli celý tranzitivní graf importů.
Aktuální adaptéry: 43 čtecích, 40 zápisových,
8 údržbových případů; 18 seed případů, rollback a nejasný commit.

Původní i append protokol prošly pevnou zrychlenou regresí: 2 113 akcí,
200 sériových zdrojů, 650 financovaných úklidových slotů, 3 850 rezervací
a 138 672 733 syntetických microCZK. STOP zachoval diagnózu, žádný refund
a dokončený úklid. Tyto protokolové reporty používají řízené hodiny
a původní zrychlený průchod; nejsou aktivním skutečně časovaným testem
kooperativního scheduleru. Nové schedulerové/diagnostické regrese jsou
v nástrojových testech, celý aktivní režim se skutečným časem je doložen
[samostatně](../benchmarks/CAPACITY_COOPERATIVE_REAL_CLOCK_2026-12-03.md).

Nový skutečný místní průchod neprošel. Výsledek se nepřevádí
na cloudovou kapacitu ani fakturu. Výchozí volba zůstává vypnutá,
bez živých volání, Auth, obnovy projektu či nasazení. Poslední zápis
mění pouze Markdown a evidenci postupu, bez buildu aplikace.
Váhy a stavy milníků se touto místní kvalifikací nemění.


<a id="k6-prepaid-local-proposal"></a>

## Navazující schválený místní k6 balík – 3. prosince 2026

Vlastník schválil nové jednorázové celkové financování a oddělený standardní
čtecí generátor v odpovědi na call_acb788d6c8de4acc8b6d2d7c4da58ae1.
[Úplný konkrétní kontrakt a aktuální důkazy](CAPACITY_K6_LOCAL_2026-12-03.md).
Původní 2113-akční scénář, staré STOP/doklady a cloudové limity se zachovávají;
nejde o aktivaci v2 kampaně ani povolení dalšího živého běhu.

<a id="k6-prepaid-local-results"></a>

Místní balík je dokončený: 698/698 testů, skutečný průchod 4 448/4 448
měřených RPC +100 kontrol, maximum odesílacího zpoždění 42 ms, trvalé
financování a úklid nezávisle ověřené. Zdroj b6bf4bd9064625562e4fc9544b851c81254cd546
má [úspěšné úplné CI 47214662161](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47214662161).
Dva vybrané artefakty/tři reporty a 21 raw Git hashů sedí; původní negativní
průchody se zachovávají v [číselných důkazech](../benchmarks/CAPACITY_K6_LOCAL_2026-12-03.json).
Cloudová kapacita zůstává otevřená; další ladění generátoru není aktuální práce.
