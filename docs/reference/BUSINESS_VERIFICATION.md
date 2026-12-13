# Ověření Business účtů

## Současný stav a hranice webového MVP

Od13.12. má DEV také [aktivní jedinečnou identitu země + registrační číslo
a auditované admin/owner opravy téhož profilu](../plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#dev-result).
Převzetí dvou existujících testovacích profilů zachovalo původní žádosti/časy,
pobočky/prémium a kvóty. [Společný klientský pilot identity a návratu je uzavřený](../plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#client-pilot-complete);
jde o pojistku duplicity a správu údajů, nikoli právní ověření oprávnění za firmu.

Klient vytváří `businessApplications/{uid}` s údaji firmy a povinnou první
provozovnou. Po ověření přihlašovacího e-mailu žádost ručně posuzuje
administrátor nebo owner. Schválení atomicky vytvoří Business roli, profil,
první pobočku a audit; vývojový projekt má také chráněný Admin SDK nástroj.
Skutečný tok je v `PRODUCT_FLOWS.md` a technický model v `DATA_MODEL.md`.

Serverový a klientský tok schválení, zamítnutí, opravy žádosti, pozastavení
a opětovné aktivace je nasazený pouze v DEV a má uzavřený klientský pilot.
[Nasazení a audit](../MVP_SERVER_PLAN.md#moderation-business-dev-results),
[aktuální revize](../operations/MVP_COMPLETED_WORK_REVIEW_2026-11-27.md).
serverBusinessReview i Business Rules brána jsou v DEV aktivní; starou přímou
aktivační cestu nelze považovat za současnou autoritu. Vlastník13.12. schválil
[stručný postup ručního posouzení a pravdivé texty](../plans/BUSINESS_REVIEW_GUIDANCE.md).
Produkční aktivace a společná regrese zůstávají otevřené. Automatické ověření
přes ARES/VIES ani jiné registry se neplánuje.

[Historický Business pilot je dokončený](../plans/BUSINESS_PILOT_COMPLETION.md#owner-deletion-complete):
13.12. vlastník smazal původní dočasný účet běžným klientem. Server potvrdil
odstranění Auth, maskování, `content-archived`, řádně naplánovaný purge a
zachování původního archivu/auditu. Tato funkční DEV akceptace nenahrazuje
produkční oprávnění ani společnou regresi všech rolí.

### Schválené a v DEV ověřené chování

Zamítnutá žádost zobrazí důvod, zachová údaje a umožní opravu/nové odeslání
na stejném účtu. Business oprávnění vzniknou až schválením. Pozastavení
zastaví nové publikování a propagaci, ponechá firemní údaje i detail důvodu
a nechá starší běžné Shouty doběhnout. Role se neodebere; reaktivuje admin/owner.
Oprava kontrastu a Profilu i reaktivace jsou potvrzené uživatelem. Živý pilot
potvrdil nové odeslání; konkrétní změnu názvu uživatel při tomto průchodu
neprovedl, proto ji nevydáváme za samostatně živě ověřenou editaci.

Vlastník 28.11. upřesnil F-05: firma si sama volí provozovnu nebo oblast
působení, včetně samotného města, bez dalšího ověřování adresy či přítomnosti.
Sídlo je samostatný fakturační údaj. Současný výběr měst funguje a zůstává;
`geocodingStatus: verified` zde neprokazuje skutečné působení firmy.
[Bezpečné ukládání současných log F-03](../plans/BUSINESS_LOGO_RUNTIME_READINESS.md#dev-rollout-results)
je nasazené a serverově ověřené pouze DEV. [Webová oprava editoru](../plans/BUSINESS_LOGO_RUNTIME_READINESS.md#web-editor-fix-results)
má úplné CI/Chrome důkaz; [společný klientský pilot i úklid jsou dokončené](../plans/BUSINESS_LOGO_RUNTIME_READINESS.md#dev-pilot-complete).

## Zásady kontroly

ShoutOut není banka ani tržiště a Business účet nedostává oprávnění nakládat s
majetkem firmy. Kontrola má přiměřeně omezit smyšlené firmy, omyly a vydávání
se za známou značku. Nemá tvrdit, že držitel účtu je statutárním orgánem nebo
ověřeným vlastníkem firmy.

Povinné ověření přihlašovacího e-mailu prokazuje přístup k této schránce.
Kontaktní e-mail může být i u veřejné služby; sám neprokazuje oprávnění jednat
za firmu. Telefon, DNS, video, poštovní dopis ani přístup do datové schránky se
v současném toku nevyžadují.

## Ruční aktivační tok

1. Žadatel zadá identifikační a kontaktní údaje firmy a samostatnou první
   provozovnu. Klient si Business roli nepřiděluje.
2. Po potvrzení přihlašovacího e-mailu zůstane na obrazovce stavu žádosti.
3. Administrátor nebo owner zkontroluje úplnost a soulad údajů žádosti.
   Chybnou nebo neúplnou žádost zamítne s konkrétním důvodem pro opravu;
   žadatel upraví stejnou žádost. Duplicitní firmu neschválí ani neobejde
   serverovou pojistku. Sporný případ řeší ručně; aktivní účet může s důvodem
   pozastavit. Nevyžaduje doložení fyzické přítomnosti na vybrané adrese/městě.
4. Současné schválení atomicky vytvoří roli 2, Business profil, první pobočku,
   stav žádosti a audit. Nasazené serverové jádro používá verzi žádosti, ověření
   skutečného Auth e-mailu a důvod zamítnutí/pozastavení. Oprava zůstane na
   stejném účtu bez Business oprávnění do nového schválení. Audit má pouze
   původní applicationId/administratorId vazby a snímky stavu/verze, nikoli
   kopie historických identit. Tento tok má doložený DEV přechod podle úvodu.

Stav a případný důvod rozhodnutí jsou v aplikaci. E-mail s výsledkem schválení
ani kontrola firem přes veřejný registr nejsou implementované. To se netýká
povinného ověřovacího e-mailu Firebase Auth.

Přidělení a odebrání role zůstává důvěryhodnou operací. Veřejný odznak nesmí
slibovat právní ověření vlastnictví firmy.

## Provozovny

Sídlo ani fakturační adresa firmy nejsou automaticky provozovnou. Registrační
formulář proto obsahuje povinnou samostatnou část **Pobočka/provozovna** s
veřejným názvem a adresou. Shodná adresa sídla a provozovny je povolená, ale
žadatel ji musí zadat nebo potvrdit samostatně. Jeden Business účet může mít
více poboček pod stejným registračním číslem.

- Současný klient přebírá souřadnice vybraného návrhu Geoapify. Firma volí
  přesnou adresu nebo oblast (například město); další dokazování se nevyžaduje.
  Oblast je pro nynější feed zastoupená vybraným mapovým bodem.
- Při tvorbě Shoutu se vybírá pobočka; pokud existuje jen jedna, vybere se
  automaticky.
- Shout nese ID pobočky a neměnný snímek její polohy pro feed a moderaci.
- Změna adresy ovlivňuje nové Shouty, nikoli historii publikovaného obsahu.

V první verzi není systém správců ani pozvánek. Business účet má jedno
přihlášení. Sdílení přihlašovacích údajů aplikace aktivně neusnadňuje a neumí
rozlišit, kdo konkrétní změnu provedl.

## Ochrana proti zneužití a spory

- Současný server dovolí jeden Business účet na dvojici země + normalizované
  registrační číslo a více poboček pod ním. Čekající žádost místo neobsadí,
  pozastavená firma si vazbu ponechá. Kolize se odmítne atomicky bez částečných
  rolí, profilu nebo pobočky; [DEV pilot je uzavřený](../plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#client-pilot-complete).
- První žadatel nemá získat neodvolatelné vlastnictví profilu. Převzetí nebo
  změna kontaktního e-mailu vyžaduje potvrzení nového kontaktu a při sporu
  ruční rozhodnutí administrátora; samotný e-mail není právním důkazem.
- Vydávání se za známou značku nebo veřejnou instituci musí mít zvýšenou ruční
  kontrolu. Samostatné hlášení podvodného Business profilu je produktový návrh,
  nikoli současné obsahové hlášení Shoutu/komentáře/soukromé odpovědi. Postup vyhodnocení,
  případný převod účtu a samostatné odvolací rozhraní nejsou novými cestami MVP.
  Pro nynější ruční řešení je k dispozici auditované zamítnutí/pozastavení a
  reaktivace adminem/ownerem; při pochybnostech se další aktivace neprovádí.
- Oficiální název firmy, veřejný název a názvy poboček zůstávají oddělené.
  Změna identifikačních údajů nebo provozovny nesmí bez kontroly převést
  oprávnění na jiný subjekt ani zpětně přepsat historii Shoutů.

## Oddělení od monetizace

Vlastník6.12.2026 upřesnil [místní přechod na nárok jednotlivých poboček](../plans/BUSINESS_BRANCH_PREMIUM.md)
a původně společný publikační limit. Dne12.12. jej upřesnil na
[50/24h a2 minuty samostatně pro každou pobočku](../plans/BUSINESS_BRANCH_PUBLICATION_LIMITS.md#dev-result);
tento kontrakt je aktivní v DEV. Promo místa zůstávají společná pro firmu. Základní Business
včetně loga je zdarma. Stripe, měsíční účtování za vybrané pobočky a faktury
ke každé měsíční platbě zůstávají po MVP. Pobočkový přechod už je vydaný pouze
v DEV, zdroj e48e30e; oprava administrátorského čtení Rules je ze zdroje387f641.
[Pobočkové piloty, klientská akceptace a úklid jsou dokončené](../plans/BUSINESS_BRANCH_PUBLICATION_LIMITS.md#functional-pilot-complete),
včetně samostatných publikačních limitů a opakování původního požadavku.
Následující účtový nárok popisuje předchozí etapu, nikoli aktuální pobočkové oprávnění.

Ruční aktivace Business účtu je oddělená od [ručního prémiového nároku](../plans/BUSINESS_PREMIUM_48H.md#dev-pilot-complete).
Základní Business i běžný účet nově publikují na pevných 48 hodin. Nárok
spravovaný adminem/ownerem odemyká celkem 3–7 dní a společnou propagaci
(zvýraznění i carousel); schválení firmy jej samo nezapne. Vypnutí nároku
nemění dříve publikované volby. Tento tok má dokončený DEV pilot.
Platby, ceny, fakturace a statistiky propagace navazují později podle
[plánu monetizace](../plans/roadmap/BUSINESS_MONETIZATION.md); Business tokeny se nezavádějí.

[Souhrnná Business regrese a otevřená kritéria z 6. prosince](../operations/BUSINESS_ACCESSIBILITY_REVIEW_2026-12-06.md)
oddělují hotové dílčí piloty od zbývající produktové a produkční akceptace.

<a id="identity-current-audit"></a>

## Výchozí kontrola identity před místním balíkem

Tabulka zachycuje výchozí zdroj53794af před schválením nového balíku.
Neproběhla živá inventura firemních identifikátorů ani nový testovací zápis.
[Současná místní opt-in implementace a úspěšné úplné CI](../plans/BUSINESS_IDENTITY_CLAIMS.md)
jsou ze zdrojef60f9d6; běžná cesta i živé prostředí zůstávají bez aktivace.

| Oblast | Co prokazoval výchozí zdroj |
|---|---|
| Schválení firmy | functions/business_review.js čte žádost, profil, roli, účtové ochrany a potvrzení konkrétního UID; nevytváří společnou vazbu země/číslo na schválený účet. |
| Normalizace | Klient registrace odstraní bílé znaky a převede registrační číslo na velká písmena. Server validateBusinessFields pro číslo provede trim; pole countryCode převede na velká písmena. |
| Změny identity | Běžný update businessProfiles nepovoluje officialName, registrationNumber, countryCode nebo status. Klient pro jejich opravu nemá samostatnou žádost. |
| Vlastní editace | lib/src/business.dart a Rules povolují veřejný název, fakturační adresu/město/PSČ/e-mail a updatedAt. Pobočky mají samostatné existující validátory. |
| Pozastavení | Existující serverový přechod zachová roli a dřívější obsah, ale zastaví nové firemní publikování. Sám nerozhoduje spor o vlastnictví firmy. |
| Úklid | account_purge_policy.js uklízí vlastní Business podstromy a audity podle příjemce/aktéra. Dosud neexistuje společný firemní index, jehož vazbu by mohl uklízet. |

Nejde o tvrzení, že v DEV existují duplicitní skutečné firmy: jejich hodnoty
se touto kontrolou nečetly. Dokončené logo/prémium a otevřená pravidla identity
jsou různé části MVP. Stav business-endtoend zůstává otevřený, bez změny vah.

<a id="identity-local-proposal"></a>

## Samostatný místní blok – schválený7.12.2026

Navrhovaný výsledek: serverová pojistka proti schválení druhého účtu stejné
firmy, připravená mimo aktivní provoz. Navazuje na již popsaný návrh jednoho
Business přihlášení na firmu s více pobočkami. Vlastník schválil místní pojistku
a testy7.12.2026; [implementace a důkazy](../plans/BUSINESS_IDENTITY_CLAIMS.md)
zůstávají oddělené od budoucí živé aktivace.

1. Jako konkrétní produktovou volbu navrhnout **jeden současný Business účet
   na dvojici země + registrační číslo**. Pobočky zůstávají pod ním. Souběžné
   schválení dvou stejných firem nemá vytvořit dvě oprávnění.
2. Sjednotit serverovou normalizaci s dnešním klientem: bílé znaky/velká písmena,
   zachovat počáteční nuly a neodstraňovat svévolně interpunkci. Neměnit původní
   historické údaje a neprovádět kontroly přes ARES/VIES nebo jiného poskytovatele.
3. Připravit soukromou serverovou vazbu firmy na účet a jeho inkarnaci. Kontrola
   a přidělení proběhnou atomicky se schválením/reaktivací; čekající žádost sama
   firmu neobsadí. Při kolizi admin dostane konkrétní výsledek a žádost zůstane
   k ručnímu dořešení, bez částečné role/profilu/pobočky nebo úniku cizích dat žadateli.
4. Pozastavený účet si vazbu ponechá, aby druhý účet neobešel pozastavení.
   Vlastní smazání a konečný purge musí vazbu bezpečně odstranit v původním
   životním cyklu, bez delší retence; starý běh ani opožděné potvrzení nesmějí
   obsadit firmu nebo smazat vazbu novější inkarnace. Nepřidávat nové kvóty nebo role.
5. Připravit kompatibilní vypnutý režim a místní audit starých profilů nad
   syntetickými daty. Nejasný původ nebo kolizi zastavit, neodhadovat vlastníka.
   Bez živého backfillu, přenosu nároků či automatického slučování účtů.
6. Ověřit souběh schválení, reaktivace, odebrání role, výpadek/ztracenou odpověď,
   opakování, restart a účtový úklid. Změnu provést v samostatné větvi,
   s klientským rozpoznáním chyby za vypnutou volbou, kandidátními Rules,
   měřením operací, dokumentací a společným commit/push s úplným CI.

Zatím pouze paměť/emulátor, bez nasazení, skutečných identifikátorů firem,
živých dat/Auth účtů, služeb, secrets, indexových či provozních změn a bez
úpravy retenčních lhůt. Ruční test není potřeba. Pobočkový DEV pilot zůstává
odložený a není závislostí místní implementace.

Převod sporného profilu na jiný účet a žádosti o změnu oficiální identity
se tím automaticky neimplementují. Před případnou živou aktivací bude potřeba
schválit konkrétní pravidla těchto postupů; první registrace se nemá stát
neodvolatelným důkazem vlastnictví. Tento místní blok neuzavře sám celé MVP-18.
Místní implementace/testy/commit/push/CI jsou výslovně schválené. Živý přechod,
inventuru a změny dat tento souhlas nepokrývá; odložený pilot nemění.

Navazující [opravy oficiální identity a místní převzetí](../plans/BUSINESS_IDENTITY_CORRECTIONS.md)
byly zvlášť schválené7.12.2026, včetně čtecí DEV inventury až po úspěšném CI.
Nejde o živé zapnutí: aktuální DEV stále používá dosavadní pravidla uvedená
v PROJECT_STATUS. Původní žádost zůstává zachovaná, administrátorská oprava
nemění běžná oprávnění vlastníka a neprovádí automatické převody účtů.

[Úplné CI a čtecí inventura](../plans/BUSINESS_IDENTITY_CORRECTIONS.md#ci-inventory-result)
jsou dokončené: zdroj7356d11 / CI48651806742 success. Běžné převzetí starých
testovacích dat potřebuje dořešit kolizi identity a legacy původ; podrobná
inventurní metadata zůstávají jen v místním ignorovaném plánu.
[Konkrétní navazující návrh](../plans/BUSINESS_IDENTITY_CORRECTIONS.md#dev-transition-proposal)
řeší nové doložené převzetí a oddělení syntetické identity. Automatická výjimka
pro skutečné spory, zpětný audit ani živá aktivace nevznikly.
