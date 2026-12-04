# Akceptace místního protokolového průchodu k6

## Zdroj a rozsah

Zdroj `5e9048a6fc3044f5890521246997cca21f24cedd`, větev
feature/capacity-k6-protocol-bridge. [Schválený rozsah a další návrh](../operations/CAPACITY_K6_PROTOCOL_2026-12-04.md).
Skutečný Firebase klientský SDK, vlastní Node most a fyzické HTTP pouze
na vlastněných 127.0.0.1 mockách. Žádné skutečné Auth účty, provider volání,
živá inventura, obnovení projektu, nasazení nebo fakturační důkaz.

## Celý skutečně časovaný průchod

První úplný průchod **prošel**: 847 976 ms včetně přípravy a úklidu.
Přípravná kola odděluje skutečných 120 015 ms. Následuje původních 720 s
nabízené zátěže: 100 VU/účtů, přesně 4 448/4 448 měřených prvních stránek
a 100 samostatných studených kontrol. Měřených 100 cold /4 348 warm;
žádný drop, chybějící slot, přeskočení ani chyba kontraktu. Čtyři prázdné
koncové callbacky jsou oddělená diagnostika bez požadavku.

Odesílací zpoždění maximum 47 ms, p95 4 ms /p99 5 ms. Místní proxy HTTP
p95 **382,86268 ms** /p99 **399,414499 ms**. Navazující mock transport z
pohledu Node má p95 **240,36358 ms** /p99 **246,95190 ms**, zatímco vlastní
mock handler má p95 2 ms /p99 3 ms. Kontrola identity z paměti p95
20,36482 ms. Tyto intervaly se překrývají, nelze jejich percentily odečíst
a vydávat rozdíl za přesnou režii. Node čekání na event loop a lokální
ověřování ovlivňují i čas přijmutí upstream odpovědi. Měření proto
**neprokazuje latenci Function**; živý test musí samostatně korelovat
serverové metriky. Scénář navzdory této režii neztratil žádný slot.

Celkem 5 049 skutečných mock HTTP požadavků: 301 identity
(100 signování, 100 přihlášení, 100 lookupů, jeden sdílený App Check),
200 sériových publikací a 4 548 feedů. Žádný refresh v tomto kratším než
hodinovém běhu, retry, další stránka nebo completion. Samostatné negativní
SDK testy ověřují refresh/expiraci a STOP. Příprava kohorty/readiness jsou
tři financované paměťové operace, ne další pozorované HTTP přenosy.

Měřená lokální JSON těla: 1 266 100 B odesláno k6 → most a 71 079 204 B
vráceno. Nejde o celkový HTTP/TLS ani účtovaný cloudový přenos. Mockové
work hlavičky jsou předem určený kontrakt, nikoli měření Firestore operací.

## Nezávislé důkazy a úklid

Samostatný verifier znovu spočítal všech 4 448 slotů ve 12 rodinách surových
metrik a porovnal každý se skutečnou obsluhou mostu. Zkontroloval 23 raw
zdrojových hashů proti souborům i přesnému Git commitu po normalizaci LF,
finanční definici/alokace, oba trvalé doklady claim/ACK a čtyři nezměněné
syntetické historické doklady. Claim předchází prvnímu upstream požadavku.

5 052 pracovních lístků vyřízeno, nejasných nula; jediný trvale čerpaný
úklidový lístek. Všech 6 883 plánovaných lístků dál kryje celková syntetická
rezervace 259,785743 Kč, bez refundace nevyužitých slotů. Doklady nejsou
důkazem skutečných starých cloudových nákladů. Původní limit 1 000 Kč se
nezvyšuje. Mock účty/zdroje jsou prázdné; SDK/server scopes uzavřené,
dočasná finanční fixture odstraněná. Výstupy prověřené bez tokenů,
textů obsahu a hodnot podepsaných page důkazů.

Surové důkazy jsou v ignorovaném build/k6-probe-real-01 samostatné pracovní
kopie. Metadata neobsahují soukromé finanční cesty ani přístupové údaje.

| Důkaz | SHA-256 |
| --- | --- |
| report.json | `03846c78e6dad112af1b8959f549c90121fb460ac4c01da30f4def1f85d4f745` |
| metrics.jsonl, 28 400 489 B | `99b3ea4ddf0bb1a5dc9f08b9ae91e7100e636c0208be00ed7ce380ab117b3e74` |
| Předplacený reservation proof | `ce4560a0e9a2fc67dcadd5138e6d4a68be51a212a2d84e0310ce781467bf6148` |
| Celkový ACK | `f3fe19b4e0cdd8b8ab2fe8769a9a7b8b413ef62f66f4d24fb5b73f4189bc7bbb` |

## Automatické kontroly

Místně společných 741/741 nástrojových testů a následně samostatná nová
kontrola okamžitého STOP v reálné 120s přípravné pauze. Nezávislá revize
potvrdila opravené přesné vazby identity a oprávnění k úklidu, další
prokázaný blocker nenašla. Dokumentační/metrické kontroly izolované pracovní
kopie prošly; váhy a stavy MVP se nemění.

[Úplné CI 47232186582](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47232186582) zdroje 5e9048a **prošlo**. 742/742 nástrojových testů v dokončeném job logu; obě větve a webový build úspěšné. Dva vybrané artefakty/tři JSON reporty zkontrolované proti přesnému zdroji včetně 21 raw Git hashů: současné adaptéry 43 čtecích/40 zápisových/8 údržbových případů, seed 18 případů včetně rollbacku/nejasného commitu. Původní finanční průchody legacy/append zůstaly úspěšné. Jde o místní/emulátorové kontroly, nikoli další cloudový test.

Schválený místní balík je tím uzavřený. Navazuje pouze uvedený konkrétní návrh živého čtení; další ladění generátoru se automaticky nezahajuje.
