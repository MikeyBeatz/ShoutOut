# Publikační limity poboček – 12. prosince 2026

## Schválený balík

Vlastník upřesnil a schválil nezávislé publikační limity Business poboček:
**50 Shoutů za24 hodin a odstup2 minuty pro každou pobočku**. Prémium na tom
nic nemění. Běžný účet zůstává50/24h a2 minuty pro celý účet. Dvě současná
promo místa zůstávají společná pro firmu; role, nároky, ceny a retence se nemění.
Balík zahrnuje serverové vynucení, konkrétní klientské chyby v10 jazycích,
bezpečný přechod/opakování/úklid, dokumentaci, commit/push a úplné CI přesného
zdroje; potom pouze potřebné DEV vydání do `shoutout-dev-46c81`.

Původní pilot má oba Shouty: A v Litoměřicích48h bez propagace a B v Ústí72h
s oběma promo funkcemi. Vznikly za původního společného odstupu. B původně
ukázal obecnou chybu a následně byl publikovaný. Čtení potvrdilo správné
pobočky/platnosti/promo a právě dvě publikace ve společném čítači. Není to
živá akceptace budoucích nezávislých limitů. Další fixture, nové Auth ani
samostatné nulování kvót tento balík nepovoluje.

## Server a uložení

`functions/business_branch_publication_limits.js` zavádí výchozí vypnutou DEV
volbu `SHOUTOUT_BUSINESS_BRANCH_PUBLICATION_LIMITS_PHASE` s fázemi off,
compatibility, active a rollback. Nové soukromé čítače jsou v existujícím stromu
`rateLimits/{uid}/actions/shout_branch_{hash}`. Hash i validovaná metadata
vážou účet, pobočku a přesné inkarnace Business profilu a pobočky. Nejsou
klientsky zapisovatelné ani mazatelné; nepřidáváme čtecí oprávnění nebo Rules.

Kompatibilní fáze zachová původní společné limity, ale začne vedle nich
atomicky připravovat pobočkový čítač. První převzetí a aktivace načtou jen
časová metadata Shoutů daného autora/pobočky v původním24h okně, nejvýše51
záznamů jako kontrolu překročení. Stav odstranění se nefiltruje; smazání
nesmí uvolnit publikaci. Původní denní okno ani doložené počty se nevynulují.
Při přechodu přes obnovu starého okna se zachovají i mezilehlé publikace
staršího writeru. Neprokazatelný nebo poškozený původ skončí bez zápisů.

Po aktivaci má každá pobočka vlastní24h okno se stejným principem jako
původní kvóta, nikoliv nové časové pravidlo. Sdílený dokument zůstává
souhrnnou evidencí a transakční pojistkou souběhu, ale neomezuje jiné pobočky.
Soukromý pobočkový čítač je rozhodující pro50/24h; poslední čas se porovná
s posledním metadatovým Shoutem pro ochranu odstupu a převzetí starého obsahu.
Už aktivovaný pobočkový záznam zůstává závazný i při vypnuté nové volbě;
nelze jej obejít přepsáním starého klientsky dostupného souhrnu.

Úspěšné opakování původního požadavku se vrátí podle7denního potvrzení před
kvótami a nic znovu nezapočítá. Čítač, souhrn, Shout, archiv/index i potvrzení
se zapisují atomicky. Indexovému writeru se pro novou cestu předají tři další
zápisy (souhrn/pobočka/potvrzení), společná mez450 se zachová. Účtový purge
už rekurzivně prochází existující rateLimits strom, včetně chybějícího rodiče;
nepřidáváme job, fázi účtového běhu ani retenční lhůtu.

## Dotaz a náklady

Je potřeba jeden složený index Shoutů: `authorId ASC`,
`businessLocationId ASC`, `createdAt DESC`. Definice je v [samostatném DEV plánu](BUSINESS_BRANCH_PUBLICATION_INDEX_PLAN.json)
s jednotkovou kontrolou shody skutečného dotazu. Sdílený zmrazený katalog
a původní vypnuté instalační profily se tím nerozšiřují. Žádné field výjimky ani TTL
změna. Emulátor dostupnost složeného indexu nedokazuje; živá aktivace vyžaduje READY.

Nová běžná cesta přidává čtení malého soukromého čítače, nejvýše jednoho
metadatového Shoutu a jeden zápis čítače, plus případná transakční opakování.
Studené převzetí/capture navíc čte nejvýše51 časových metadat, ne celé texty.
Samostatná hromadná migrace nebo živé seedování čítačů není potřeba.

## Klient a chybové stavy

Klient přesně rozpozná známé `resource-exhausted` důvody i doložený webový
obal `[429]`; libovolný prefix nebo jiný HTTP kód se za kvótu nevydává.
Zprávy říkají konkrétně odstup této pobočky, nebo jejích50 Shoutů za24 hodin,
v10 jazycích. Rozpracovaný formulář a původní neměnný požadavek při odmítnutí
zůstanou zachované. Klasifikace je společná pro formulář, Home a záložní cestu.
Také nápověda popisuje oddělené pobočkové limity; nevytváří druhé promo místo
za samotnou delší platnost ani nemění společný limit propagací.

## Místní ověření

- 65/65 celé Business emulátorové sady včetně nových denních limitů, souběhu,
  opakování, starého/odstraněného obsahu, samostatných24h oken a skutečného
  archivního databázového adaptéru. Samostatný test účtového purge nových
  čítačů pod chybějícím rodičem také prošel.
- Dvě dodatečné cílené regrese capture přešly, včetně obnovy starého okna
  s mezilehlou publikací legacy writeru. Celé CI tuto novou regresi teprve provede.
- 301 testů celé serverové sady bez emulátoru prošlo;1057 integračních bylo
  v tomto samostatném příkazu očekávaně přeskočeno (nenahrazuje emulátorové sady).
  Včetně8/8 cílených serverových jednotkových testů: konfigurace, původní limity,
  vazby inkarnací a validace, přesný dotaz a index. 16/16 společných testů
  nasazovacích nástrojů včetně závěrečného opakování.
- 812/812 celé klientské sady; cílených15 pro zprávy všech10 jazyků,
  odmítnutí cizích chyb a zachování původní žádosti. Analýza/lint čisté;
  po posledním doplnění nápovědy prošlo dalších30 cílených kontrol.
- Úplné CI a skutečné nasazení jsou doložené níže v DEV výsledku.

## Přesný DEV postup a návrat

Po společném pushi a úspěšném úplném CI přesného čistého zdroje:

1. Čtecí inventura DEV a zachování aktuálních37 Functions, obojích Rules,
   dvou jobů a původních dat. Chráněný plán/digest dovolí vytvořit jen výše
   uvedený jeden chybějící index. Nejdřív počkat na READY.
2. Aktualizovat pouze createShout v kompatibilní fázi. Zachovat Node22,
   europe-west3, CPU1,256MiB,min0/max1,concurrency1,15s, IAM a secret vazby.
   Ověřit skutečný ZIP proti artefaktu,401 ochrany,100% nové revize a RETIRED
   infrastrukturu všech původních revizí. Bez toho aktivaci neprovést.
3. Aktualizovat stejnou Function do active; znovu ověřit zdroj/prostředky
   a doběhnutí revizí. Přečíst plán převzetí stávajících A/B bez zápisů a bez
   vydávání čtecí simulace za skutečnou klientskou publikaci.
4. Vydat pouze odpovídající DEV web, ověřit veřejné hashe a zachování dalších
   serverových prostředků. Úklid původního pilotu dál vede běžný společný writer.

Větev `fix/business-branch-publication-limits` vychází z vydaného klienta
včetně opravy polohy6ee2bb2, neobsahuje nevydanou Business identitu. Dosavadní
Před přechodem běžel Hosting9ab6bfb7c8c29caf; aktuální stav je doložený níže.
Návrat webu je datově kompatibilní. Serverový návrat smí použít tuto novou
implementaci ve fázi rollback, která ponechá nezávislé čítače. Starý server
se společnou kvótou nelze po aktivaci vydávat za zachování nového kontraktu.
Nástroj odmítá regresi active/rollback zpět do compatibility. Další živé
fixture, Auth, Rules, TTL, Scheduler, produkce nebo main nejsou součástí balíku.

## První CI pokus – opravené oddělení indexového katalogu

Zdroj99d3325 / CI49004359824 prošel analýzou, klientem a Chrome, ale nástroje
selhaly se stejnou příčinou `capacity-installation-index-catalog-changed`.
Nový DEV index byl omylem přidaný do sdíleného zmrazeného katalogu17/26,
na který jsou navázané starší instalační plány. Oprava vrací sdílený katalog
beze změny a vede nový index samostatně, stejně jako jiné řízené DEV doplňky.
Test stále kontroluje shodu plánu se skutečným dotazem i zachování oddělení.
Pojistky původních plánů, workflow, kvóty a cloudové prostředky se nemění;
žádný kapacitní běh se neobnovuje. Po cíleném ověření následuje nové úplné CI
přesného opraveného zdroje, nikoli nasazení z neúspěšného pokusu.

Po oddělení katalogu prošlo41 cílených kontrol a celá stejná místní sada
vývojových nástrojů:973 testů,0 selhání a0 přeskočených. Sdílený katalog je
obsahově totožný s vydaným základem3c4be19; nový index má vlastní plán JSON.
Tento výsledek nenahrazuje nové úplné CI přesného opravného commitu.


<a id="dev-result"></a>

## DEV výsledek

Zdroj **cca3c5367ed6293b4dc83faf402c039061e3ccf6**, [úplné CI49005929755](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49005929755) success v obou úlohách.
Prošla analýza,812 klientských testů, Chrome, všechny serverové/emulátorové
sady včetně66 Business testů, Rules, retence a finální build. Celá místní sada nástrojů
měla973 úspěšných testů; první neúspěšný pokus zůstává doložený výše.

Jeden samostatný složený index je READY, bez změny TTL:
`projects/shoutout-dev-46c81/databases/(default)/collectionGroups/shouts/indexes/CICAgLjyi5UK`. Sdílený zmrazený katalog zůstal zachovaný.
Pouze createShout přešel compatibility **createshout-00018-moc** → active
**createshout-00019-yoz**. Obě etapy mají skutečný zdrojový ZIP shodný s artefaktem,
401 ochranu,100% nové revize a RETIRED předchozí revize. Node22,CPU1,256MiB,
min0/max1,concurrency1,15s, IAM a secret vazby jsou zachované.

DEV Hosting **7c4fee13720cc646**: 68+4 veřejných hashů souhlasí.
Ostatních36 Functions, Firestore/Storage Rules a oba joby jsou nezměněné.
Web obsahuje opravu prvního povolení polohy; nevydaná Business identita
není součástí tohoto zdroje. Main a produkce se nevydávaly.

Čtecí transakce nad skutečnými A/B po aktivaci ukázala:

- Litoměřice: dosavadní počet 1, další počet 2, publikování nyní povolené v režimu active.
- Ústí: dosavadní počet 1, další počet 2, publikování nyní povolené v režimu active.

Jde o náhled převzetí bez cloudových zápisů, nikoli novou skutečnou publikaci
ani materializaci čítačů. Čítač vzniká atomicky až s prvním dalším Shoutem.
Nebyla přidaná fixture/Auth, změněné granty ani resetované kvóty.

Zbývá společný klientský průchod nové nezávislosti a konkrétního odmítnutí,
potom dokončení původního prémiového pilotu. [Vypnutí Ústí od TestAdmin](BUSINESS_BRANCH_PREMIUM.md#branch-pilot-grant-disabled)
už je serverově potvrzené v revizi2. Následně vlastník potvrdil zamčený formulář
a smazání A/B; [původní prémiový pilot i úklid jsou dokončené](BUSINESS_BRANCH_PREMIUM.md#branch-pilot-complete).
Server doložil historii, archiv a původní potvrzení i zachovanou kvótu.
Původní limit dvou publikovaných fixture je vyčerpaný; další testovací Shouty
vyžadují konkrétní rozšíření před jejich vytvořením. Padesát živých publikací
nepotřebujeme: denní hranice je doložená emulátorem. Kompatibilní rollback
artefakt je připravený a místně ověřený, nebyl v této etapě živě nasazený.
Celá Business akceptace a její pevné váhy zůstávají otevřené.

<a id="follow-up-functional-pilot-proposal"></a>

## Schválený krátký klientský průchod nových limitů

Původní rozsah dvou publikovaných A/B je vyčerpaný a úklid dokončený.
Vlastník12.12.2026 odpovědí „schvaluji“ povolil nejvýše tři nové běžné48h
syntetické Shouty pod stávajícím TestBusiness, bez propagace a prémia:

- C: „MVP branch C cca3c53“, Litoměřice.
- D: „MVP branch D cca3c53“, Ústí, publikovat do2 minut po C; jiná pobočka
  musí projít bez čekání na C.
- E: „MVP branch E cca3c53“, Ústí, první pokus do2 minut po D musí vrátit
  konkrétní pobočkový důvod a zachovat formulář. Po uplynutí odstupu jednou
  opakovat původní žádost bez změny polí; musí projít.

Text všech tří: „Synthetic DEV branch quota pilot. Remove after verification.“,
kategorie Dotaz, platnost48 hodin. Při nejasném výsledku neopakovat publikaci;
při neočekávaném průběhu zastavit. Server ověří účty/pobočky, časy, denní
počty, archiv a potvrzení. Potom vlastním smazáním přesunout C/D/E do historie
a ověřit úklid; nepřepisovat kvóty, retence, granty ani technická potvrzení.
Bez nových Auth/poboček, seeding skriptů, Functions/Rules/config změn nebo
nasazení. Použije se vydaný web cca3c53. Nad C/D/E není schválené vytvoření
dalších ID. Toto výslovné rozšíření navazuje na původní vyčerpaný A/B rozsah.

Předběžná čtecí kontrola po schválení porovnala skutečný DEV s ověřeným
nasazením cca3c53: Hosting7c4fee13720cc646, všechny Functions, Rules a joby
zůstaly shodné. Obě pobočky jsou dostupné bez prémia. C/D/E nejsou vytvořené;
oba původní smazané A/B se započítávají po jednom, další počty jsou2/2.
Souhrnný čítač je2. Místní plán `build/branch-premium/quota-pilot-plan.json`
má digest31d6d46c…874a7f, přesný projekt/zdroj, obě inkarnace a strop3.
Ověření mělo0 cloudových zápisů/0 Auth volání. Pro spolehlivé dodržení2 minut
připravit C/D/E ve třech kartách stejného klientského účtu před prvním odesláním;
potom postupně C a D úspěšně publikovat a E ihned zkusit, zachovat jeho formulář.

<a id="functional-pilot-publication-result"></a>

## Klientský průchod C/D/E – ověřené publikace

Vlastník potvrdil konkrétní dvouminutové odmítnutí E a zachovaný vyplněný
formulář; po povoleném odstupu jednou zopakoval publikaci a potvrdil úspěch.
Čtecí transakce 12.12.2026 doložily:

- C v Litoměřicích vznikl ve21:17:19.236 UTC a D v Ústí ve21:17:22.510 UTC,
  tedy jen3 274 ms po C. Pobočky skutečně nepoužily společný dvouminutový odstup.
- Před opakováním E neexistoval; čítače byly2/2 a souhrn4. Neúspěšný pokus
  žádnou další publikaci ani místo v kvótě nevytvořil.
- E vznikl právě jednou ve21:20:32.969 UTC,190 459 ms po D. Všechny tři
  odpovídají účtu/pobočkám, textu a kategorii plánu,48 hodinám a nulové propagaci.
- Každý Shout má validní archiv/header/hash a právě jedno potvrzení vytvoření
  s původní sedmidenní lhůtou. Aktivní soukromé čítače jsou2 pro Litoměřice
  a3 pro Ústí včetně započítaných smazaných A/B, souhrn5; poslední ID/časy souhlasí.

Ověření mělo0 cloudových zápisů/0 Auth volání. Místní důkazy:
`build/branch-premium/quota-pilot-before-retry.json` a
`build/branch-premium/quota-pilot-after-retry.json`.
Na publikace navázal níže doložený vlastní úklid. Další publikaci ani reset
tento dokončený rozsah nepovoluje.

<a id="functional-pilot-complete"></a>

## DEV akceptace i úklid C/D/E dokončené – 12. prosince 2026

Vlastník potvrdil vlastní smazání všech tří a jejich umístění v Expirovaných.
Závěrečná čtecí transakce ve21:25 UTC ověřila přesná ID plánu a u každého:
stav deleted, původní createdAt/expiresAt, validní archiv/header/hash a vlastní
historii na7 dní s dalšími60 dny neveřejné retence. Každý Shout má právě jedno
potvrzení vytvoření i jedno smazání s původní sedmidenní lhůtou.

Soukromé pobočkové čítače i jejich lastAt zůstaly po mazání shodné s kontrolou
po publikaci: Litoměřice2, Ústí3, souhrn5 včetně započítaných A/B. Smazáním
se tedy žádná kvóta neuvolnila. Obě pobočky jsou bez prémia (Ústí revize2,
Litoměřice revize0); aktivní propagace jsou0 a prázdný promo registr zůstává
odstraněný. Ověření mělo0 cloudových zápisů/0 Auth volání. Místní důkaz:
`build/branch-premium/quota-pilot-cleanup-check.json`.

Tento konkrétní DEV úsek je uzavřený: nezávislost poboček, konkrétní odmítnutí,
zachovaný formulář a úspěšné opakování, archiv/potvrzení i vlastní úklid.
Denní hranici50 dokládají emulátorové regrese; nevytvářelo se50 živých Shoutů.
Rollback artefakt zůstává připravený a místně ověřený, nebyl nově živě nasazený.
Celá Business akceptace/identita, hlavní milník a produkční startovní brána
zůstávají otevřené. Zrušená zátěžová kampaň se tím neobnovuje.
