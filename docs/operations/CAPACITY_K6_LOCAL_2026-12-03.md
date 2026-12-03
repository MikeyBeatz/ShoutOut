# Místní čtecí scénář k6 a jednorázová finanční obálka

## Rozsah a rozhodnutí

Vlastník 3. prosince 2026 schválil společný místní balík v odpovědi na
`call_acb788d6c8de4acc8b6d2d7c4da58ae1`: standardní k6, souvislou čtecí
zátěž, rezervaci celé maximální ceny předem, testy pádů/STOP/úklidu,
dokumentaci a společný commit/push s úplným CI. Bez cloudových volání,
živých identit, obnovy projektu, nasazení nebo výdajů.

Dosavadní konečný scénář 2 113 akcí zůstává funkčním a chybovým testem.
Jeho několikaminutové mezery ani syntetické místní zástupné workflow
neprokazují souvislou aktivitu 100 relací. Nový čtecí scénář je samostatný;
staré STOP, rezervace, formáty banky, kampaň a důkazy se nepřepisují.

## Pevný měřený plán

- 100 relací, postupný náběh během 120 sekund a dalších 600 sekund v plném počtu.
- Relace `i` začíná v `600 + 1 200 × i` ms; jedna příležitost každých 15 sekund.
- Přesně 4 448 měřených příležitostí: 448 během náběhu, 4 000 během ustálené fáze.
- Samostatně 100 úvodních studených kontrol, po jedné pro každý účet.
- Financováno 5 000 feedových pokusů, 50 na účet. Zbylých 452 jsou
  nepoužitelné rezervy; neudělují právo na retry nebo další stránky.
- První měřená odpověď každé relace přenese 50 těl; zbývající odpovědi pouze
  metadata. RAM cache uchovává ID a verze. `preparing`, `reset`, neznámý
  formát, změna účtu nebo chybějící tělo test ukončí, další RPC se nevymýšlí.
- Studená/teplá cesta zde označuje klientskou cache těl, nikoli studený
  start Cloud Run instance.
- Ustálené tempo je přibližně 6,67 stránky/s. Sto relací neznamená sto
  současně probíhajících HTTP požadavků.

Každý účet má vlastní k6 `constant-arrival-rate` scénář s jedním VU.
Pomalá odpověď nemůže posunout všechny další nabídky: native
`dropped_iterations`, chybějící sloty, vynechané iterace, transportní chyby
a nesoulad skutečných počtů způsobí neúspěch. Sloty se nedosílají.
Odesílací zpoždění se vykazuje vedle HTTP latence, nikoli místo ní.
Laboratorní tolerance je 250 ms, přesnost převodu časů 1 ms; nejde o SLO aplikace.
[Význam arrival-rate](https://grafana.com/docs/k6/latest/using-k6/scenarios/concepts/open-vs-closed/),
[vynechané iterace](https://grafana.com/docs/k6/latest/using-k6/scenarios/concepts/dropped-iterations/).

## Trvalé financování bez zápisu u každého čtení

Nový formát je výslovně místní a výchozí původní cesty nemění.
Společná kanonická vazba na čtyři nákladové doklady nedovolí novému adresáři,
runId ani druhému writeru vytvořit další rozpočet. Celá konečná obálka je
zapsaná, ověřená a potvrzená před získáním jednorázového claimu a před
prvním transportem. Claim a finanční potvrzení jsou trvalé.

Jen čerstvý vlastník může vydávat RAM lístky pro předem vyjmenovaný endpoint,
fázi a účet. Běžné čtení a jeho potvrzení neprovádí finanční diskový zápis.
Po znovuotevření je vždy povolen pouze úklid, také po pádu před měřením.
Neznámý výsledek nevrací peníze ani nepovolí nový workload nebo časové okno.
Úklidové lístky jsou naopak spotřebované trvale před každým transportem,
aby restart neobnovil jejich počet. STOP a původních 30 minut zůstávají.
V této laboratoři jsou čtyři vstupní doklady syntetické, s hodnotami původního
modelu. Skutečná kampaň se neotevírá ani nemění; živé převzetí jejího
financování není součástí tohoto místního adaptéru.

Jednotkové konzervativní meze pocházejí z dnešního `liveCapacityBounds()`.
Všechny původní lifecycle skupiny zůstávají: 1 883 pokusů včetně 650
úklidových slotů, Auth/App Check, instalace, monitoringu a seedování.
Místní RAM laboratoř netvrdí, že tyto rezervované cloudové akce provedla.

| Rezervovaný parametr | Hodnota |
|---|---:|
| Nové provozní maximum celého plánu | 259,785743 Kč |
| Dosavadní provozní rezervace | 16,902903 Kč |
| Dosavadní a nové setup rezervace | 115 + 115 Kč |
| Celá kampaň s plánovací daní 21 % | 613,09326166 Kč |
| Schválený celkový limit | 1 000 Kč |
| Provozní strop nové obálky | 330 Kč |
| Všechny rezervované pokusy | 6 883 |
| Čtení / indexové dávky | 10 541 850 / 12 093 |

Jde o konzervativní model, nikoli fakturu nebo poskytovatelem vynucený
peněžní strop. Obsahově čtecí endpoint může zapisovat kvóty/stav; zachována
je rezerva až 10 zápisů na požadavek. Původní cloudové technické meze
5 000 000 čtení a 10 000 indexových dávek tento nový profil nepokrývají.
Místní odvozená obálka je nemění. Živý přechod potřebuje vlastní konkrétní
plán, oprávnění a kapacitní meze; samotný finanční součet nestačí.

## Izolace a měřicí nástroj

Pouze `http://127.0.0.1:<vlastní port>`, syntetické identity a 200 zdrojů
v paměti. Brána před odpovědí ověřuje skutečnou jednorázovou financovanou
capability, přesný projekt/run/profile, účet, slot a souběh. Odpovědi balí
skutečný `functions/feed_wire.js`; čistý k6 decoder má paritní test.
Žádné tokeny, hesla, provider, přesměrování nebo skryté retry.

Ověřený samostatný Windows k6 **v2.4.0**, bez systémové instalace.
[Oficiální vydání](https://github.com/grafana/k6/releases/tag/v2.4.0).
ZIP SHA-256 `aaa90b3afc336faf90172c7addf45c4f41305f6f188e3d564f79466e80ac68e3`,
binárka `6b68dbae8de12ae761da8722f1a182ee3ff47fe68e829b89e74a2796ded83fcb`.
Vlastní prázdný k6 config zabrání převzetí uživatelského cloudového nastavení.
Telemetrie je vypnutá; JSON výstupy mají pouze vlastní místní cíl v `build/`.
Cesty UNC a výstup přes junction mimo vyhrazený build se odmítají.

Před během se zachytí vybrané zdrojové hashe a před přijetím se porovnají.
Souhrn se musí shodovat s runId, source, profile/manifest digestem a režimem.
Surové k6 body měření zachovávají syntetický účet/slot, čas, latenci a bajty.
Původní těla a tokeny se do těchto metrik neukládají. Report vzniká až po
uzavření serveru a odstranění místní fixture.

## Výsledky

Společná sada **698/698 nástrojových testů** prošla, bez přeskočení;
53 nových případů tohoto balíku, 115 356,4958 ms celkem.
[Číselné důkazy](../benchmarks/CAPACITY_K6_LOCAL_2026-12-03.json).
[Finální akceptace](../benchmarks/CAPACITY_K6_ACCEPTANCE_2026-12-03.md).
První skutečný
průchod dokončil všech 4 448 měřených požadavků a 100 úvodních kontrol;
žádný drop, chybějící slot ani chyba odpovědi. Odesílací maximum 165 ms,
HTTP p95 14,08245 ms, p99 21,729391 ms; pouze místní syntetický cíl.
Úklid i disposal prošly, všech 4 548 pracovních lístků je vyřízených.

Původní celkový výsledek přesto zůstává **nepřijatý**, exit 99:
native k6 vyvolalo na hranici konce čtyři další prázdné callbacky
(účty 12/37/62/87), které nic neodeslaly. Adaptér je původně zařadil mezi
chybná přeskočení. Oprava má samostatnou diagnostiku pouze pro stav
`closed` se všemi sloty již dokončenými. Chybějící sloty, drop, duplicate,
předčasný callback i původní nulové prahy zůstávají chybou. Harmonogram,
časové okno a počet RPC se nemění. Regrese ověřuje celé plné i zrychlené
schéma; finální celý průchod se doloží samostatně, první report se nepřepisuje.

Zrychlený 100× scénář se při souběžných lokálních testech přetížil a
zůstává neúspěšným laboratorním důkazem, nikoli kapacitou aplikace.

### Finální skutečný místní průchod

Zdroj **b6bf4bd9064625562e4fc9544b851c81254cd546** ve větvi
feature/capacity-prepaid-k6. Finální průchod **prošel**, bez opakování
nebo prodloužení jeho časového okna; nové syntetické jednorázové financování.
Celkem 721 428 ms včetně přípravy a úklidu, přesně 4 448 měřených RPC
a 100 úvodních kontrol. Sto studených a 4 348 teplých měřených odpovědí,
žádný drop, chybějící slot, chybné přeskočení ani chyba kontraktu.
Tři neodesílající callbacky po dokončení se vykazují odděleně.

Největší odesílací zpoždění **42 ms**, p95 **3 ms** / p99 **5 ms**.
Pouze místní HTTP p95 **13,901225 ms** / p99 **20,819212 ms**;
tyto hodnoty nejsou latencí Firebase. Čítač místní brány pozoroval nejvýše
jednu současnou financovanou obsluhu; měří dobu handleru, nikoli celý
život síťového požadavku. Sto relací není důkaz 100 současných požadavků
nebo výkonu aplikace pro 5 000 lidí.

Nezávisle znovu spočteno všech 4 448 slotů ve 12 skupinách surových metrik,
počet a bajty skutečných HTTP přenosů. Celkem 15 runtime hashů porovnáno
s přesným Git commitem také po výslovné normalizaci CRLF/LF. Trvalý claim
a celý ACK prokazatelně předcházejí prvnímu požadavku. Znovu ověřeny
definice, alokace, oba finanční snapshoty a čtyři syntetické historické
doklady. Všech 4 548 pracovních lístků vyřízeno, nejasných nula, jeden
trvale čerpaný úklidový lístek; 259,785743 Kč rezervace zůstalo beze změny.
Úklid zdrojů, uzavření serveru a odstranění fixture proběhly.

[Úplné CI přesného zdroje 47214662161](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47214662161)
**prošlo**: verify 52 úspěšných kroků /1 přeskočený výpis chybových logů,
capacity-prepared 13 úspěšných. Dva vybrané artefakty/tři JSON reporty
znovu ověřeny proti commitu včetně 21 raw Git hashů: současné adaptéry
43 čtecích/40 zápisových/8 údržbových případů, seed 18 případů včetně
rollbacku a nejasného commitu. Původní legacy/append finanční průchody
zůstaly úspěšné; nejde o další cloudové měření.
Surové reporty, metriky a původní negativní zdroje zůstávají v ignorovaném
build/k6-prepaid-{fast-01,real-01,real-02}; veřejný JSON uchovává jejich
haše a oddělené výsledky bez místních finančních cest či textů obsahu.

Schválený místní balík je tím dokončený. Další ladění generátoru se bez
nově doloženého problému nezahajuje; navazuje samostatný návrh cloudového mostu.
Změna výsledkového JSONu spustila další úplné CI dokumentačního commitu
2dc1b8c; zbytečný běh 47221107007 byl zrušen. Finální přehled a jeho další
aktualizace jsou v Markdownu, bez změny CI workflow nebo měřeného kódu.

## Další hranice

Úspěch tohoto balíku potvrzuje pouze vhodnost generátoru a čtecího kontraktu.
Neověřuje výkon Firebase, plnou aplikaci, 5 000 relací, zápisy, B2, pohyb,
další stránky ani vykreslování v prohlížeči. Následuje konkrétní návrh
omezeného cloudového čtecího běhu a jeho financovaného instalačního/úklidového
plánu. Dosavadní živé přihlášení a funkční scénáře zůstávají podkladem,
nelze je bez změny kontraktu prohlásit za hotový nový cloudový adaptér.

Nejmenší navazující návrh je oddělený Node most mezi k6 a současným
`cloud_capacity_identity/live` transportem. Auth/App Check tokeny zůstanou
v paměti Node, k6 stále komunikuje pouze s místní bránou. Nový cloudový
kontrakt musí skutečně ověřovat cloudový projekt a jeho UID; lokální
identity se nesmějí přepsáním pole vydávat za ověřené cloudové účty.
Samostatně se budou měřit místní a upstream požadavky. Reuse existující
instalace, readiness, kohorty nejvýše 100 identit, 200 seedů a úklidu;
stav dřívějšího odstraněného cíle musí doložit čerstvá inventura.
Místní přípravu tohoto mostu lze spojit do jednoho balíku s testy a
přesným živým plánem. Obnova cloudu, identity, vyšší technická obálka a
samotný běh zůstávají k výslovnému schválení; nyní se neprovádějí.
