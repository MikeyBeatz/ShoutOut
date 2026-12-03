# Přijatý místní k6 průchod

**Místní balík je dokončený. Cloudová kapacita zatím není ověřená.**

Zdroj `b6bf4bd9064625562e4fc9544b851c81254cd546`, větev
feature/capacity-prepaid-k6, k6 2.4.0, syntetický server pouze na 127.0.0.1.
[Úspěšné úplné CI 47214662161](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47214662161).
[Kontrakt, financování a další hranice](../operations/CAPACITY_K6_LOCAL_2026-12-03.md).
[Podrobný neměnný JSON výsledků](CAPACITY_K6_LOCAL_2026-12-03.json).

| Pozorování | Výsledek |
|---|---:|
| Model relací | 100, jedna stránka za 15 s |
| Náběh / ustálená fáze | 120 s / 600 s |
| Měřené požadavky | 4 448 / 4 448 |
| Oddělené úvodní kontroly | 100 / 100 |
| Studené / teplé odpovědi | 100 / 4 348 |
| Drop / chybějící slot / chyba kontraktu | 0 / 0 / 0 |
| Odesílací zpoždění maximum / p95 / p99 | 42 / 3 / 5 ms |
| Místní HTTP p95 / p99 | 13,901225 / 20,819212 ms |
| Celý průchod s přípravou a úklidem | 721 428 ms |
| Nezávisle ověřené slotové skupiny metrik | 12 × 4 448 |
| Runtime hashe ověřené také proti Git | 15 |
| Nástrojové testy | 698 / 698, žádný přeskočený |
| Úklid a odstranění fixture | dokončeno |

Všechny požadavky následovaly až po trvalém claimu a úplném finančním ACK.
Zachováno 259 785 743 microCZK provozní rezervace a původní model limitu
1 000 Kč. Vyřízeno 4 548 pracovních lístků, nejasných nula; jeden trvale
spotřebovaný úklidový lístek. Žádné živé Auth účty ani provider požadavky.
Rezervace jsou model, nikoli nová faktura.

Tři prázdné koncové callbacky byly zaznamenané odděleně a nic neodeslaly.
První plný negativní běh i neúspěšná zrychlená varianta zůstávají v JSONu;
jejich výsledky se nezaměňují za přijatý finální průchod.

Raw metriky finálního běhu mají SHA-256
`277a3807162f9f6ceaa2860100e36e493cb559699832a0c7db64a7769078aaf7`;
report SHA-256 `1e4d0b9aed4ce73acc7ff5b5c9faaff7ecd49eec6cf4bdb774a901fabf74f2db`.
Souhrnné čítače i jednotlivé sloty/bajty znovu ověřil samostatný místní
ověřovač. Dva CI artefakty/tři reporty mají proti stejnému commitu ověřených
21 raw Git hashů.

Tyto latence patří RAM testovacímu cíli. Nejsou latencí Firebase ani důkazem
100 současných HTTP požadavků nebo 5 000 uživatelů aplikace. Následuje
samostatná příprava Node cloudového mostu a omezeného skutečného běhu.

Další výsledkové aktualizace patří do Markdownu, aby je stávající CI
správně vyhodnotilo jako dokumentaci. JSON výše zůstává snímkem tohoto běhu.
