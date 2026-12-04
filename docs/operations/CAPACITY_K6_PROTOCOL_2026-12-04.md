# Místní protokolový most k6 → Node → Firebase kontrakt

## Schválený rozsah

Vlastník schválil celý místní balík v odpovědi na
`call_5c51d15e3ddf4a16a88363654624b545`. Navazuje na
[dokončený generátor](CAPACITY_K6_LOCAL_2026-12-03.md), jehož tempo,
financování a původní místní režim se nemění. Nejde o nové ladění generátoru.

Výsledek: oddělený Node most, skutečný Firebase klientský SDK a protokol
Auth/App Check/callable proti dvěma vlastněným HTTP serverům na 127.0.0.1.
Žádný Firebase/provider transport nemá výchozí implementaci ani síťový fallback.
Logické Google adresy se kontrolují, ale fyzicky nikdy nejsou cílem socketu.
Pevný namespace `shoutout-capacity-20261201` a testovací App ID neznamenají
existenci aplikace či účtů v cloudu.

## Kontrakt a bezpečnost

- Nový descriptor sváže původní profil, přesný zdroj/runId, 100 UID, 200 ID
  obsahu a genuine předplacení včetně trvalého claimu/ACK. Kontrola jednou
  přečte oba finanční doklady, další autorizace používá paměťové vazby.
  JSON kopie není spustitelná capability. Původní živá autorizace se nefalšuje.
- Firebase Auth používá paměťovou persistenci a custom token, App Check
  sdílený omezený provider. Všechny SDK přenosy jsou pozorované, předem
  financované a omezené na známé trasy. Tokeny jsou pouze v paměti Node.
  K6 zná jen syntetický účet, slot a neměnné veřejné scope/digesty.
- Identity, most, upstream a financování musí patřit témuž běhu přes přesné
  privátní reference. Po ukončení scope nelze identity znovu použít.
- Node sám sestaví `delta-v1` / `feed-packed-v1`, kontext Nejblíž/50 km/
  všechny kategorie/confirmed-v1 a správné `expectedUserId`. Volající nemůže
  přidat kurzor, vlastní kontext, hlavičky ani token.
- Každý skutečně zamýšlený upstream pokus získá RAM lístek před přenosem.
  Ověřují se zdroj/projekt/App hlavičky a celočíselné čtecí, zápisové
  a indexové jednotky proti existujícím mezím endpointu.
- Studená první stránka musí obsahovat 50 jedinečných známých ID a 50 těl;
  teplá 50 metadat se známými verzemi a žádné tělo. `preparing`, chybný
  scope či neznámé tělo ukončí běh. Žádné retry, pokračování, další stránka
  ani samostatné doplnění těl. Preflight nezahřívá paměť měřeného VU.
- Nejistý přenos zůstává započtený, STOP brání dalším požadavkům. Restart
  předplacení dovoluje pouze úklid, nikdy refundaci či nový workload.

Podepsaný feedový důkaz není Auth/App Check token. Protokol jej může mít
dočasně v odpovědi/paměti k6; jeho hodnota, texty a credentials se neukládají
do souhrnů, konfigurace ani k6 metrického výstupu.

## Příprava, měření a úklid

100 mockovaných účtů/profilů a kontrola připravenosti mají předplacené
přípravné lístky. Jde o ohraničenou lokální obdobu pevné kohorty; živý
instalační/inventurní operátor se nespouští ani se za něj nevydává.
200 publikací prochází dnešním `validateCreateShout`, skutečnou callable
obálkou a SDK identitou, sériově ve dvou kolech. Plný průchod zachovává
120sekundový odstup kol. Jen krátké automatické fault testy používají
výslovný rychlý profil a tento přípravný odstup přeskočí.

Následuje 100 samostatných studených kontrol, 120s náběh na 100 relací
a 600s souvislé aktivity, jedna první stránka za 15 s: přesně 4 448
měřených příležitostí, 100 studených a 4 348 teplých. Zachováno 5 000
financovaných feedových slotů; zbývajících 452 nelze utratit opakováním.
Celková syntetická maximální rezervace 259,785743 Kč není skutečný výdaj.
Původní rozpočet 1 000 Kč, staré STOP/doklady a živé meze se nemění.

Po úspěchu i chybě následuje financovaný úklid přesného vlastněného mocku,
kontrola prázdných účtů/zdrojů, uzavření SDK/serverů a disposal testovacích
finančních fixture. Žádné skutečné Auth účty nevznikají.

K6 běží z ověřeného binárního hashe v2.4.0, s prázdnou vlastní konfigurací,
vypnutým usage reportem a whitelistem prostředí; nepřebírá uživatelovy cloud
výstupy. Výstup musí být nový adresář pod vlastním build/, bez junction úniku.

```powershell
node tools/cloud_capacity_k6_probe_local.mjs --local-protocol <overeny-k6.exe> <novy-build-adresar>
```

Čas k6 HTTP měří celou místní proxy. Časy/JSON bajty jednotlivých navazujících
mock přenosů a SDK počty jsou oddělené. Mock work hlavičky představují
protokolovou fixture, **nikoli naměřené databázové operace**. JSON bajty
nezahrnují hlavičky, TLS ani fakturovaný přenos. Ani místní upstream latence
neprokazuje rychlost Cloud Functions/Firestore nebo kapacitu pro 5 000 lidí.

## Ověření a stav

Implementace, cílené kontroly, společná revize i celý časovaný průchod
prošly. [Naměřený výsledek a nezávislé důkazy](../benchmarks/CAPACITY_K6_PROTOCOL_2026-12-04.md):
4 448+100 bez chyb, 23 zdrojových hashů, financování i úklid ověřené.
Zdroj 5e9048a má [úspěšné úplné CI 47232186582](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47232186582), 742/742 nástrojových testů. Obě větve/webový build a ověření dvou vybraných artefaktů/tří reportů včetně 21 raw Git hashů prošly. Nová vrstva výchozí neumožňuje
živé spuštění. DEV, produkce, prostředky a retence se nemění.

## Přesný návrh následujícího živého úseku

Po místní akceptaci předložit jeden společný omezený živý balík:

1. Čtecí inventura původního cíle `shoutout-capacity-20261201` / 256947301604,
   jeho skutečného lifecycle, rozpočtu a zbývajících finančních rezervací.
   Starý STOP ani spotřebované okno se neobnovují. Založit nový jednorázový
   runId svázaný s celou původní kampaní; žádný nový celkový rozpočet.
2. Schválit a vynutit technickou obálku pro 5 000 feedových pokusů a
   nezměněných 1 883 přípravných/úklidových slotů: nejvýše 10 541 850 reads,
   12 093 indexových bloků, 164 500 writes, 32 500 deletes,
   78 150 000 CPU ms, 39 075 000 GiB ms, 3 608 674 304 egress B,
   225 542 144 log B; nový provozní strop 330 Kč z původních 1 000 Kč.
   Dosavadních 5 milionů reads /10 000 indexových bloků tento scénář
   **nepřijímá**. Nesmí se obejít změnou pouze klientského manifestu.
3. Teprve podle inventury připravit přesné obnovení/instalaci indexů,
   osmi Functions a 100 nových syntetických identit se skutečným SDK/
   App Check/signing, přesné IAM a klíče podle předchozího schváleného profilu.
   Nový přenosový adaptér vyžaduje samostatnou živou capability, source/CI,
   finanční důkazy a serverové limity; lokální descriptor ji nenahrazuje.
4. 200 normálních syntetických publikací, 100 preflightů a právě jeden
   30minutový financovaný běh stejného 100relačního čtecího scénáře, s původním
   dohledem/STOP a započtením každého identity/provozního přenosu. Žádný
   automatický přechod na vyšší počet relací či další scénář.
5. Úplný vymezený úklid, skutečné metriky Functions/Firestore, porovnání
   nabídnuté a uskutečněné zátěže, oddělené latence mostu/upstreamu a
   závěrečný nákladový přehled. Teprve podle výsledků navrhnout škálování.

Tento návrh **není schválením ani implementací živého adaptéru či běhu**.
Nezbytnou novou asistenci nebo rozhodnutí předložit konkrétně po ověření
místního balíku. Ruční test aplikace pro tuto etapu není potřeba.
