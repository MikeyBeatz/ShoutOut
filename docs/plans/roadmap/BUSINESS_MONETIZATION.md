# ShoutOut – Business monetizace

Tento dokument je zdrojem produktových rozhodnutí o budoucí Business
monetizaci. Technické úkoly jsou v `../../TODO.md`; ruční kontrola firmy je popsaná
v `../../reference/BUSINESS_VERIFICATION.md`.

## Platné rozhodnutí a současný stav

Dne 20. října 2026 byl dřívější model nákupu a čerpání Business tokenů
zrušen. Business tokeny, jejich balíčky, zůstatky ani účetní kniha nebudou
součástí produktu. Budoucí monetizace Business účtů bude založená na
**předplatném**. Vlastník6.12.2026 upřesnil měsíční předplatné za konkrétní
pobočky a platbu kartou přes Stripe. Konkrétní cena, měna a další tarifní
podmínky zatím stanovené nejsou.

### Upřesnění vlastníka – 6. prosince2026

- Základní Business účet zůstane zdarma, s běžným48h publikováním a vlastním
  logem. Placené je až odemčení prémiových funkcí konkrétní pobočky.
- Při nákupu se vybírá počet i přesná sada poboček. Ústí a Litoměřice lze
  předplatit obě, nebo jen jednu; nárok jedné neodemkne druhou.
- Účtování je měsíční, cena za každou vybranou pobočku. Ke každé měsíční
  platbě se má automaticky vystavit faktura. Jde o požadavek na budoucí
  implementaci, nikoli důkaz současné fakturace.
- Stripe a platby zůstávají po MVP. Už pro MVP je schválená
  [místní příprava ručního nároku po pobočkách](../BUSINESS_BRANCH_PREMIUM.md).
  Současný DEV stále používá dosavadní účtový nárok, dokud neproběhne přechod.
- Vlastník zároveň sjednotil publikování na50 Shoutů za24 hodin a odstup2 minuty;
  limit dvou propagací zůstává společný pro celou firmu, bez násobení pobočkami.

Placené předplatné a platební rozhraní zůstávají po MVP. Vlastník5.12.2026
schválil [nová pravidla publikace a ruční prémiový nárok](../BUSINESS_PREMIUM_48H.md):
běžný i základní Business Shout má pevně48 hodin; administrátor/owner může
odemknout celé3–7 dní a společnou propagaci (zvýraznění i carousel). Bez nároku
zůstává karta viditelná a neaktivní. Schválení Business účtu prémium nezapíná.
Ruční nárok platí do vypnutí; existující publikace se zpětně nezkracují.

Tato změna je [aktivní v DEV](../BUSINESS_PREMIUM_48H.md#dev-rollout-results),
bez automatického odemčení nebo plateb. Společný klientský pilot nových48h
pravidel, ručního nároku a vlastní úklid jsou [dokončené](../BUSINESS_PREMIUM_48H.md#dev-pilot-complete).
TestBusiness po vypnutí nemá aktivní prémium. Dosavadní limit2 promo Shoutů zůstává
serverově vynucený a jeho [předchozí pilot je uzavřený](../BUSINESS_PROMO_LIMIT.md#dev-pilot-complete).
Začátek účtování, tarif/cenu ani platební období nelze odvodit z ručního nároku.

## Business funkce pro novou variantu MVP

- Základní publikování je dostupné i Business účtu bez prémia: pevně48 hodin.
- Ruční prémium odemkne dvě nezávislé volby: celkovou platnost3–7 dní a
  propagaci se současným zvýrazněním i carouselem.
- Prémium je serverový nárok oddělený od veřejné role. Klient jej nemůže udělit.
- Nejvýše2 aktivní propagované Shouty na firmu napříč pobočkami; spojené
  zvýraznění/carousel jednoho Shoutu je jedno místo. Prodloužení samo místo nebere.
- Nynější ruční odemčení není potvrzení platby. Budoucí zavedení předplatného
  nesmí zpětně účtovat použití ani vyžadovat přestavbu Business identity.

## Otevřený návrh předplatného po MVP

Před implementací je třeba schválit zejména počet a rozsah plánů, cenu, měnu,
zkušební nebo zvýhodněnou fázi, změnu sady poboček během měsíce, zrušení,
obnovení, neúspěšnou platbu a chování po skončení nároku. Teprve potom lze
navrhnout serverově spravovaný stav předplatného, oprávnění funkcí, audit a
odpovídající testy. Klient ani změna veřejné Business role nesmí nárok
samostatně udělit.

Founder zůstává možným samostatným auditovaným zvýhodněním pro vybrané
podniky, nikoli další veřejnou rolí nebo tokenovým zůstatkem. Podmínky
přidělení, odebrání a vztah k předplatnému jsou otevřené. Kosmetická nabídka
zůstává samostatným návrhem; nesmí dávat moderátorská oprávnění ani
bezpečnostní výhodu.

Funkční rozsah ručního prémia (3–7 dní a společná propagace) je schválený.
Budoucí tarifní balení a případný větší dosah nejsou rozhodnuté. Dřívější návrh dokupování vzdálenostních pásem za
tokeny neplatí; o případném rozšíření dosahu je třeba rozhodnout znovu v
rámci předplatného. Současný místní dosah Business Shoutu se nemění.

## Současné propagační funkce a pozdější statistiky

- Nová varianta nahrazuje výběr hodin/minut pevnou základní platností48 hodin.
  **Publikovat déle než 48 hodin** nabídne pouze celé3–7 dní a vyžaduje prémium.
- **Propagovat Shout** současně zapne zvýraznění i carousel a vyžaduje prémium.
  Bez této volby vznikne standardní karta. Staré publikované volby se nemění.
- Okénko je připnuté nahoře ve feedu, po 6 sekundách se cyklicky střídá a
  uživatel může položkami listovat. Obsahuje avatar, titulek a vzdálenost od
  pobočky; otevře celý Shout. Bez aktivního okénka do 20 km se prostor
  nezobrazí. Aktivní okénka se v cyklech promíchávají.
- Důvěryhodné statistiky propagace – unikátní dosah, celková zobrazení,
  rozkliknutí a míra prokliku – se zavedou až s monetizací. Klient je nesmí
  sám určovat. Vzdálenostní pásma se ve statistikách nesledují.

## Platby a fakturace po MVP

Vlastník zvolil Stripe a platbu kartou. Konkrétní tok
předplatného, případné další metody Apple Pay a Google Pay a
zapojení budoucích mobilních klientů je nutné před implementací znovu
navrhnout a ověřit. ShoutOut nemá ukládat celé číslo karty ani CVC; stav
platby a nároku smí potvrdit jen důvěryhodná serverová událost, nikoli návrat
z platebního dialogu. Události musí být idempotentní a auditované.

Předplatné a cena se vztahují k vybraným pobočkám; odběratelem dokladu je
firma. Pobočky musí být dohledatelné v položkách nebo příslušné evidenci platby.
Pro doklady se použijí
fakturační údaje Business profilu; jejich pozdější změna nesmí přepsat již
vystavené doklady. Před spuštěním plateb je nutné rozhodnout o DPH/VAT,
měnách, číslování a retenci dokladů, refundacích a chargebacku.

Dříve navržený Stripe SetupIntent při Business registraci není součástí
webového MVP. Případné ověření karty bez účtování je otevřená pozdější volba,
nikoli důkaz oprávnění jednat za firmu ani podmínka ruční aktivace.

## Business rozhraní

Ve webovém MVP zůstává funkční sekce **Propagace** s historií bezplatných
funkcí. Nefunkční položka **Tokeny** se odstraní; **Nákupy a faktury** a
prázdné statistiky propagace se před vydáním skryjí. Tokenová sekce se
nevrátí; podobu správy předplatného, plateb a dokladů určí navazující návrh.
Rozhraní nesmí slibovat neimplementovanou platební metodu ani zobrazovat
fiktivní metriky.

## Pořadí zavedení

1. Dokončit bezplatné Business funkce, serverové limity a skrytí odložených
   částí rozhraní pro veřejné webové MVP.
2. Schválit produktový, účetní a provozní návrh předplatného bez Business
   tokenů a jeho vztah k Founder zvýhodnění i případnému většímu dosahu.
3. Navrhnout a implementovat důvěryhodné platby, stav předplatného,
   oprávnění, fakturaci, audit a automatické testy.
4. Teprve s monetizací zapojit a zobrazit důvěryhodné statistiky propagace.
