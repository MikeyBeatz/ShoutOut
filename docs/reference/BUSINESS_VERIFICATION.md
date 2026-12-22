# Ověření Business účtů

## Současný stav a hranice webového MVP

V DEV rozhoduje o žádosti administrátor nebo owner přes
[`reviewBusinessApplication`](../../functions/business_review.js).
Od 13. prosince platí [jedinečná vazba země a registračního čísla](../plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#dev-result).
Administrátor nebo owner může s povinným důvodem
[opravit oficiální název, zemi a registrační číslo téhož účtu](../../functions/business_identity_correction.js).
Server v jedné transakci ověří kolizi, aktualizuje vazbu a uloží audit.
Původní žádost, obsah, pobočky a jejich prémium se tím nepřevádějí.
[Pilot identity a návratu](../plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#client-pilot-complete)
ověřil přechod v DEV včetně dvou starších testovacích profilů.

Klient zakládá `businessApplications/{uid}` s údaji firmy a povinnou první
pobočkou. Posouzení následuje po ověření přihlašovacího e-mailu.
[Uživatelský tok](PRODUCT_FLOWS.md) a [datový model](DATA_MODEL.md#business-účet-a-provozovny)
popisují jednotlivé stavy a jejich uložení.

[Serverové rozhodování a pravidla v DEV](../MVP_SERVER_PLAN.md#moderation-business-dev-results)
i [pokyny k ručnímu posouzení](../plans/BUSINESS_REVIEW_GUIDANCE.md#dev-result)
jsou nasazené. Původní přímá aktivace vývojovým nástrojem není součástí
současného klientského toku. Automatická kontrola přes ARES či VIES se neplánuje.
Produkční aktivace a společná regrese zůstávají otevřené.

[Původní Business pilot](../plans/BUSINESS_PILOT_COMPLETION.md#owner-deletion-complete)
skončil 13. prosince vlastním smazáním testovacího účtu. Server potvrdil
odstranění Auth, maskování a fázi `content-archived` při zachování archivu
a auditu. Konečný výmaz měl v okamžiku kontroly naplánovaný termín.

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
4. Schválení atomicky vytvoří roli Business úrovně 2, profil, první pobočku,
   jedinečnou vazbu firmy a audit a změní stav žádosti. Server ověří revizi
   žádosti i e-mail v Auth. Zamítnutí a pozastavení vyžadují důvod.
   Do schválení opravené žádosti žadatel Business oprávnění nezíská.
   Audit rozhodnutí zachovává `applicationId`, `administratorId` a snímky
   stavu a revize žádosti. Oprava oficiální identity má vlastní audit.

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

Business účet včetně vlastního loga je zdarma. Schválení firmy samo
prémium nezapíná. V DEV ho [administrátor nebo owner spravuje ručně po pobočkách](../plans/BUSINESS_BRANCH_PREMIUM.md#branch-pilot-complete).
Vypnutí nároku neovlivní už zveřejněné Shouty.

- Běžný účet i firma standardně publikují na pevných 48 hodin. Pobočka
  s prémiem může nastavit celkem 3 až 7 dní a nezávisle zvolit propagaci,
  která spojuje zvýraznění ve feedu a zařazení do propagačního okénka.
- [Každá pobočka](../plans/BUSINESS_BRANCH_PUBLICATION_LIMITS.md#functional-pilot-complete)
  má vlastní limit 50 Shoutů za 24 hodin a odstup alespoň 2 minut.
  [Dvě místa pro propagaci](../plans/BUSINESS_PROMO_LIMIT.md) sdílí celá firma.
  Samotné prodloužení platnosti místo nezabere.
- [Platby kartou přes Stripe, měsíční předplatné vybraných poboček a faktury](../plans/roadmap/BUSINESS_MONETIZATION.md)
  jsou v plánu po MVP. Business tokeny se nezavádějí.

[Původní pilot prémia pro celý účet](../plans/BUSINESS_PREMIUM_48H.md#dev-pilot-complete)
a [revize z 6. prosince](../operations/BUSINESS_ACCESSIBILITY_REVIEW_2026-12-06.md)
zachycují stav před přechodem na jednotlivé pobočky.

<a id="identity-current-audit"></a>

## Výchozí kontrola identity před místním balíkem

Následující tabulka i místní návrh pod ní zachycují historii.
Výchozí zdroj `53794af` předcházel [místní pojistce a CI](../plans/BUSINESS_IDENTITY_CLAIMS.md)
ze zdroje `f60f9d6`. Tehdy kontrola nečetla živé identifikátory a neproběhlo
žádné nasazení. Pozdější [výsledek přechodu v DEV](../plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#client-pilot-complete)
je popsaný v úvodu.

| Oblast | Co prokazoval výchozí zdroj |
|---|---|
| Schválení firmy | functions/business_review.js čte žádost, profil, roli, účtové ochrany a potvrzení konkrétního UID; nevytváří společnou vazbu země/číslo na schválený účet. |
| Normalizace | Klient registrace odstraní bílé znaky a převede registrační číslo na velká písmena. Server validateBusinessFields pro číslo provede trim; pole countryCode převede na velká písmena. |
| Změny identity | Běžný update businessProfiles nepovoluje officialName, registrationNumber, countryCode nebo status. Klient pro jejich opravu nemá samostatnou žádost. |
| Vlastní editace | lib/src/business.dart a Rules povolují veřejný název, fakturační adresu/město/PSČ/e-mail a updatedAt. Pobočky mají samostatné existující validátory. |
| Pozastavení | Existující serverový přechod zachová roli a dřívější obsah, ale zastaví nové firemní publikování. Sám nerozhoduje spor o vlastnictví firmy. |
| Úklid | account_purge_policy.js uklízí vlastní Business podstromy a audity podle příjemce/aktéra. Dosud neexistuje společný firemní index, jehož vazbu by mohl uklízet. |

Tato kontrola kódu nedokládala duplicitu skutečných firem v DEV.

<a id="identity-local-proposal"></a>

<a id="samostatný-místní-blok--schválený7122026"></a>

## Místní zadání ze 7. prosince 2026

Vlastník 7. prosince 2026 schválil místní pojistku a testy.
[Implementace a důkazy](../plans/BUSINESS_IDENTITY_CLAIMS.md) vycházejí
z následujícího původního zadání.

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

První souhlas zahrnoval místní testy, commit, push a CI bez živých dat,
nasazení a změn retence. Pilot poboček byl tehdy odložený.
[Opravy oficiální identity a převzetí profilů](../plans/BUSINESS_IDENTITY_CORRECTIONS.md)
získaly 7. prosince samostatné schválení včetně čtecí inventury po CI.

[Inventura po úspěšném CI 48651806742 pro zdroj `7356d11`](../plans/BUSINESS_IDENTITY_CORRECTIONS.md#ci-inventory-result)
odhalila kolizi testovací identity a potřebu doložit původ starších profilů.
Podrobná inventurní metadata zůstala v místním ignorovaném plánu.
[Navazující návrh](../plans/BUSINESS_IDENTITY_CORRECTIONS.md#dev-transition-proposal)
oddělil syntetickou identitu před [skutečným přechodem v DEV](../plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#dev-result).
Nevznikla automatická výjimka pro spory ani převod účtu na jiného vlastníka.
