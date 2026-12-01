# Příprava cloudového kapacitního ověření

Stav 30. listopadu 2026: **místní příprava, nikoli spuštěný cloudový test**.
Vlastník schválil přípravu scénářů, měření, škálování a nákladových/stop podmínek.
Tento dokument nezakládá prostředí, účty, data, služby ani oprávnění a nemění
konfiguraci aplikace. Žádný rozpočet testu ani nové prostředky nejsou schválené.

Zdroj je v samostatné pracovní kopii `build/reviews/cloud-capacity-preparation`,
větev `feature/cloud-capacity-preparation`, aktuální základ `9ea1437`. Níže uvedené
příkazy spouštět z této kopie. Kořenový přehled pouze přebírá stav přípravy.

Schválený cíl zůstává 100 000 registrovaných účtů / 5 000 současně aktivních
relací. [Místní měření](CAPACITY_CURRENT_STACK_2026-11-30.md) a
[optimalizace čtení](FEED_READ_OPTIMIZATION_2026-11-30.md) dokazují dílčí práci
a počty operací, ne cloudovou propustnost. Optimalizace již je
[v DEV](FEED_READ_DEV_ROLLOUT_2026-11-30.md); její funkční klientský pilot včetně
[opravy startu](FEED_STARTUP_VISIBILITY_2026-11-30.md#client-accepted) je uzavřený.
Živý test stále vyžaduje samostatně schválené prostředí, identity a rozpočet.
Společná vizuální kontrola soukromých odpovědí je rovněž otevřená.

## 1. Co lze zopakovat nyní bez cloudu

`tools/cloud_capacity_plan.mjs` je čistě místní kalkulátor. Nemá transport,
Firebase SDK, přihlašování ani příkaz `apply`. Každý výstup obsahuje
`executionAllowed:false`. Není to vynucená ochrana nějakého budoucího runneru:
runner, rezervace požadavků, sběr cloudových metrik a nouzové zastavení se
musí teprve implementovat a otestovat ve schváleném prostředí.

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

## 8. Dokončení přípravy a nejbližší další krok

Připravený kalkulátor a scénář neuzavírají capacity-cloud, capacity-autoscaling
ani maintenance-capacity. Váhy/stavy hotových místních bodů zůstávají stejné,
doplňuje se jen důkaz přípravy. Aplikační kód, konfigurace a živé prostředí
se nemění. Kontroly tohoto úseku jsou místní; nejde o CI ani cloudový pilot.

Ověření: 7 nových regresí, společně19/19 cílených testů modelu/měření/pohybu
a207/207 celé nástrojové sady bez skipů. `project_progress.mjs --write` a
`check_docs.mjs` prošly, váhy/procenta beze změny. Kontroly běžely pod Node22;
záznam celé sady je místně v build/cloud-capacity-tools-test.log v této pracovní
kopii. Žádný aplikační webový build, push nebo CI tohoto úseku neproběhly.

Funkční pilot je uzavřený. Další společný kontrolní bod: místně připravit
chráněný runner a zvolit konkrétní izolované prostředí, identity/App Check a finanční
rámec. Potom připravit chráněný runner a návrat pro **jeden stupeň 100 relací**,
s přesným seznamem změn/data/resource limitů a novým souhlasem. Z jeho skutečné
spotřeby/latence odvodit maxima a cenu dalšího stupně. Nespouštět automaticky
celou tabulku ani nejprve trvale navyšovat DEV na cílových 5 000 relací.

## 9. Místní runner – návrh ke schválení

Navržený další celek ještě není implementovaný ani schválený. Připravit
společné jádro runneru pro první stupeň 100 virtuálních relací a transport
pouze k vlastním loopback fixture; jiné cíle a přesměrování odmítat.
Žádné Firebase SDK, credentials, Auth účty, cloudové prostředky nebo nasazení.

Manifest svázat s přesným zdrojem, digestem scénáře a vektory operací. Každý
pokus včetně retry nejdřív rezervovat ve společném ledgeru; oddělit logické
akce, HTTP pokusy, databázovou práci a přípravu/úklid. Zachovat identitu
opakované mutace. Neznámý rozpočet, časový či operativní limit, ruční STOP
a ztráta dohledu musí zastavit nové akce bez vydávání nejasného výsledku za úspěch.

Ověřit souběh pracovníků, restart, ztracené odpovědi, opakování, stop během
rozpracované akce a započítání skutečných transportních požadavků, včetně
promo a doplnění těl. Výstupem budou místní měření, testy, revize a společný
commit/push/CI za celý balík. Tím se neschvaluje živý adaptér ani cloudový běh;
ty budou mít konkrétní projekt, identity/App Check, prostředky a rozpočet.
