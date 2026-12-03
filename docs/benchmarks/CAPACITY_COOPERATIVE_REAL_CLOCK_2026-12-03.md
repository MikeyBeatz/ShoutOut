# Kooperativní spouštění – celý skutečně časovaný místní průchod

Zdroj 670fe0d023724a144d440607fd7e5c729cdf9419; 15 vybraných hashů reportu ověřených proti raw Git souborům.
[Implementace a hranice](../operations/CLOUD_CAPACITY_TEST_PREPARATION.md#cooperative-local-results).
CI se dokládá samostatně pro [přesný zdroj](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47189184818).

**Výsledek: odmítnutý.** 200/200 přípravných Shoutů,
1970/2 113 měřených akcí za 1133,071 s;
největší pozorovaný souběh 2, seed souběh 1.
Důvod banky: admission-phase-time-budget; dohled zaznamenal supervisor-failed. Úklid dokončený,
fixture odstraněná. Elapsed a CPU/IO zahrnují stage úklid,
ale končí před závěrečným odstraněním dočasných souborů; to má samostatný
příznak fixtureDisposed. Žádné provider/HTTP volání ani živé Auth.

Celkových 30 minut se nevyčerpalo. Oddělená kontrola fází používá
původní sdílenou 60s rezervu nad jejich rozpočty. Uložený souhrn při
vstupu do úklidu ukazuje přípravu 116,509 s proti 60 s a měření
843,833 s proti 840 s; součet jejich překročení je 60,342 s. Tento
souhrn zahrnuje i krátké zastavovací zápisy před vstupem do úklidu,
není přesným snapshotem okamžiku rozhodnutí. Bankovní důvod STOP
a zdroj kontroly fází potvrzují vyčerpání původní rezervy. Limity
se kvůli pomalejšímu hostu neposouvaly.

Banka a kampaň souhlasí: 3663 rezervací,
131340793 syntetických microCZK; kampaň
131340793. Tato částka není účet za Firebase.
Původní skutečné částky, rezervy a STOP se tím nemění ani nevracejí.

Diagnostika zaznamenala 1970 startů,
1970 zahájených a 1970 dokončených turnů,
62/62 startů/návratů metrik a
925 ticků. Chybných pozorování:
0.
Maximum tick lag 629 ms, zpoždění startu pollu
1599 ms, pozorované stáří pollu 21348 ms.
Původní 20s interval a 30s/30min brány se neposouvaly. Pozorované stáří
je údaj z definovaných míst; nevytváří novou politiku čerstvosti.

Z dochovaných startů je největší zpoždění vůči nabídce nejméně
251513 ms; jde o dolní mez,
nikoli úplné historické maximum. Při tomto běhu se zastavení týká
časového rozpočtu fází, nikoli nedostupnosti metrik. Celkový 30minutový
limit se nezvýšil. Nula chybných pozorování není totéž co splnění zátěže.

Uchovaných je posledních 1024 z 7016 událostí;
5992 starších záznamů nahradila omezená kruhová paměť.
Souhrny počtů/maxim zahrnují všechny události podle zdrojového kontraktu.
Ověřovač znovu kontroluje zachované řádky, nikoli neuchovanou historii.
Diagnostika obsahuje jen časy, pořadí, druh události a počty.

Append IO: 27574 záznamů,
19645133 B logu + 20631409 B pečetí,
82724 fsync; chyby 0.
Časy append/checkpoint pozorovačů mají překrývající se práci a nesčítají se.
Veškerý čas synchronních finančních rezervací a trvalých zápisů zůstává
součástí skutečného elapsed. Starší neúspěch 563/2 113 je zachovaný v
[předchozím reportu](CAPACITY_APPEND_REAL_CLOCK_2026-12-03.md).

Výsledek se týká místního syntetického generátoru. Skutečné identity,
provider transport, cloudová kapacita 100 000/5 000, faktura a produkční
připravenost zůstávají neověřené. Volba zůstává vypnutá a pouze mock v2;
projekt, rozpočet, host, prostředky, aplikace a retence se neměnily.

## Surový místní report

Jednotky v bank.totals jsou rezervované syntetické stropy. SourceCommit
working-tree původního reportu je doložen výše uvedenými raw Git hashi.
Žádné již odstraněné deníky se při tomto ověření znovu nepřehrávaly;
kontrolují se report a přesné zdrojové bajty.

```json
{
  "kind": "capacity-local-real-clock-host-probe",
  "version": 1,
  "sourceCommit": "working-tree",
  "sourceInputs": [
    {
      "path": "tools/cloud_capacity_core.mjs",
      "sha256": "298e4ef1cfb9daae91e4dd8f0ab6c175e11af679b764b92332fab28e354800d1"
    },
    {
      "path": "tools/cloud_capacity_campaign.mjs",
      "sha256": "cb87fc65c1377cfddf512d19f278c9e33ebb9d6673200d2ca627a8d40e86b4d7"
    },
    {
      "path": "tools/cloud_capacity_admission.mjs",
      "sha256": "784f4a9fe946007d4dc5c7705613136ea4fa6c60bb3c061e8f34ac2e65450659"
    },
    {
      "path": "tools/cloud_capacity_stage.mjs",
      "sha256": "3b28c41e7679226afdced3ae1ae74a9bd00d4cee72f3d5c438f10d219727e8bb"
    },
    {
      "path": "tools/cloud_capacity_prepared_authorization.mjs",
      "sha256": "70b1f7df5ec5ee03f12f32f0cb6d7aa77088a8b21179c44b0f1efb63e1bb533e"
    },
    {
      "path": "tools/cloud_capacity_live.mjs",
      "sha256": "4546834d5b4ab2da981401593f9acaa20e44a11a65ea376594633b036b72017b"
    },
    {
      "path": "tools/cloud_capacity_runner.mjs",
      "sha256": "adbdfbb283158b792d47934debaad6855d0c75b683247bd27090be5e32704e1f"
    },
    {
      "path": "tools/cloud_capacity_prepared_stage.test.mjs",
      "sha256": "da5b9bcacb5e9c4a807e5e81fde8bd3dc8758ea872d07f789a21ab4110ada010"
    },
    {
      "path": "tools/cloud_capacity_prepared_fixture.mjs",
      "sha256": "808c71b7420523f952cf6f9223cb76e467032a771c2d167d8f8f3012995ef605"
    },
    {
      "path": "tools/cloud_capacity_host_probe.mjs",
      "sha256": "d038213749a037cfd58fd1c937606f6d5119bc97eb443dfae090e81047a8b050"
    },
    {
      "path": "tools/cloud_capacity_schedule.mjs",
      "sha256": "0c48d2f968ce31dd42c04cc2d648cc94f17baabc721a125942561fcc01d118d7"
    },
    {
      "path": "tools/cloud_capacity_supervision.mjs",
      "sha256": "f2f13a8082fc87e66af6cffcefffd63748f61e1fd289ddaea09261a27863f4db"
    },
    {
      "path": "tools/cloud_capacity_canonical.mjs",
      "sha256": "bc60c104aaa38f64e3d32ac3ec27ad140c9aacc961bf38afc2a3916aea05d63d"
    },
    {
      "path": "tools/cloud_capacity_append_store.mjs",
      "sha256": "3a7294ea2d2709ec10d8de8c365c73dae20e5605baf7e5e0dca416da3dc93975"
    },
    {
      "path": "tools/cloud_capacity_timing.mjs",
      "sha256": "986f5d93bdadda0b4cc7ee0e6b057f4e32972546d492c64aeb1a7492ab084ecd"
    }
  ],
  "scope": "Actual Date.now/setTimeout, fixed offered scheduler and recovery/export rules, real local supervisor and durable journals. Completed synthetic I/O yields a setImmediate macrotask; opt-in cooperative launch adds a real turn between independent starts outside funding barriers. All CPU, reservation and journal cost remains measured. Synthetic payloads, identity, transport, write registry and provider results; no network or credentials. Not a cloud readiness, billing, latency or capacity result.",
  "realClock": true,
  "storageFormat": "append-v1",
  "cooperativeLaunch": true,
  "timingDiagnostics": {
    "v": 1,
    "kind": "capacity-local-scalar-timing",
    "capacity": 1024,
    "totalRecords": 7016,
    "droppedRecords": 5992,
    "counts": {
      "launch": 1970,
      "yield-start": 1970,
      "yield-end": 1970,
      "wave-start": 56,
      "tick": 925,
      "poll-start": 62,
      "poll-end": 62,
      "supervisor-stop": 1
    },
    "maxTickLagMs": 629,
    "maxPollDispatchLagMs": 1599,
    "maxPollAgeMs": 21348,
    "records": [
      {
        "seq": 5993,
        "kind": "launch",
        "at": 1796328220031,
        "plannedAtMs": 524900,
        "actualStartMs": 682202,
        "running": 2
      },
      {
        "seq": 5994,
        "kind": "yield-start",
        "at": 1796328220031,
        "running": 2
      },
      {
        "seq": 5995,
        "kind": "tick",
        "at": 1796328220405,
        "dueAt": 1796328220482,
        "lastApiAt": 1796328212879,
        "ageMs": 7526,
        "lastTick": 1796328219482
      },
      {
        "seq": 5996,
        "kind": "yield-end",
        "at": 1796328220523,
        "running": 1
      },
      {
        "seq": 5997,
        "kind": "launch",
        "at": 1796328220569,
        "plannedAtMs": 524932,
        "actualStartMs": 682740,
        "running": 2
      },
      {
        "seq": 5998,
        "kind": "yield-start",
        "at": 1796328220569,
        "running": 2
      },
      {
        "seq": 5999,
        "kind": "yield-end",
        "at": 1796328221046,
        "running": 1
      },
      {
        "seq": 6000,
        "kind": "launch",
        "at": 1796328221097,
        "plannedAtMs": 525454,
        "actualStartMs": 683268,
        "running": 2
      },
      {
        "seq": 6001,
        "kind": "yield-start",
        "at": 1796328221097,
        "running": 2
      },
      {
        "seq": 6002,
        "kind": "tick",
        "at": 1796328221506,
        "dueAt": 1796328221523,
        "lastApiAt": 1796328212879,
        "ageMs": 8627,
        "lastTick": 1796328220523
      },
      {
        "seq": 6003,
        "kind": "yield-end",
        "at": 1796328221605,
        "running": 1
      },
      {
        "seq": 6004,
        "kind": "launch",
        "at": 1796328221674,
        "plannedAtMs": 526658,
        "actualStartMs": 683845,
        "running": 2
      },
      {
        "seq": 6005,
        "kind": "yield-start",
        "at": 1796328221674,
        "running": 2
      },
      {
        "seq": 6006,
        "kind": "yield-end",
        "at": 1796328222158,
        "running": 1
      },
      {
        "seq": 6007,
        "kind": "launch",
        "at": 1796328222205,
        "plannedAtMs": 526693,
        "actualStartMs": 684376,
        "running": 2
      },
      {
        "seq": 6008,
        "kind": "yield-start",
        "at": 1796328222205,
        "running": 2
      },
      {
        "seq": 6009,
        "kind": "tick",
        "at": 1796328222580,
        "dueAt": 1796328222605,
        "lastApiAt": 1796328212879,
        "ageMs": 9701,
        "lastTick": 1796328221605
      },
      {
        "seq": 6010,
        "kind": "yield-end",
        "at": 1796328222672,
        "running": 1
      },
      {
        "seq": 6011,
        "kind": "launch",
        "at": 1796328222739,
        "plannedAtMs": 526757,
        "actualStartMs": 684910,
        "running": 2
      },
      {
        "seq": 6012,
        "kind": "yield-start",
        "at": 1796328222739,
        "running": 2
      },
      {
        "seq": 6013,
        "kind": "yield-end",
        "at": 1796328223233,
        "running": 1
      },
      {
        "seq": 6014,
        "kind": "launch",
        "at": 1796328223279,
        "plannedAtMs": 527133,
        "actualStartMs": 685450,
        "running": 2
      },
      {
        "seq": 6015,
        "kind": "yield-start",
        "at": 1796328223279,
        "running": 2
      },
      {
        "seq": 6016,
        "kind": "tick",
        "at": 1796328223657,
        "dueAt": 1796328223672,
        "lastApiAt": 1796328212879,
        "ageMs": 10778,
        "lastTick": 1796328222672
      },
      {
        "seq": 6017,
        "kind": "yield-end",
        "at": 1796328223749,
        "running": 1
      },
      {
        "seq": 6018,
        "kind": "launch",
        "at": 1796328223794,
        "plannedAtMs": 527615,
        "actualStartMs": 685965,
        "running": 2
      },
      {
        "seq": 6019,
        "kind": "yield-start",
        "at": 1796328223794,
        "running": 2
      },
      {
        "seq": 6020,
        "kind": "yield-end",
        "at": 1796328224237,
        "running": 1
      },
      {
        "seq": 6021,
        "kind": "launch",
        "at": 1796328224282,
        "plannedAtMs": 529165,
        "actualStartMs": 686453,
        "running": 2
      },
      {
        "seq": 6022,
        "kind": "yield-start",
        "at": 1796328224282,
        "running": 2
      },
      {
        "seq": 6023,
        "kind": "yield-end",
        "at": 1796328224632,
        "running": 1
      },
      {
        "seq": 6024,
        "kind": "launch",
        "at": 1796328224677,
        "plannedAtMs": 529240,
        "actualStartMs": 686848,
        "running": 2
      },
      {
        "seq": 6025,
        "kind": "yield-start",
        "at": 1796328224677,
        "running": 2
      },
      {
        "seq": 6026,
        "kind": "tick",
        "at": 1796328225034,
        "dueAt": 1796328224748,
        "lastApiAt": 1796328212879,
        "ageMs": 12155,
        "lastTick": 1796328223748
      },
      {
        "seq": 6027,
        "kind": "yield-end",
        "at": 1796328225126,
        "running": 1
      },
      {
        "seq": 6028,
        "kind": "launch",
        "at": 1796328225172,
        "plannedAtMs": 529326,
        "actualStartMs": 687343,
        "running": 2
      },
      {
        "seq": 6029,
        "kind": "yield-start",
        "at": 1796328225172,
        "running": 2
      },
      {
        "seq": 6030,
        "kind": "yield-end",
        "at": 1796328225645,
        "running": 1
      },
      {
        "seq": 6031,
        "kind": "launch",
        "at": 1796328225701,
        "plannedAtMs": 530716,
        "actualStartMs": 687872,
        "running": 2
      },
      {
        "seq": 6032,
        "kind": "yield-start",
        "at": 1796328225701,
        "running": 2
      },
      {
        "seq": 6033,
        "kind": "tick",
        "at": 1796328226068,
        "dueAt": 1796328226126,
        "lastApiAt": 1796328212879,
        "ageMs": 13189,
        "lastTick": 1796328225126
      },
      {
        "seq": 6034,
        "kind": "yield-end",
        "at": 1796328226153,
        "running": 1
      },
      {
        "seq": 6035,
        "kind": "launch",
        "at": 1796328226197,
        "plannedAtMs": 531134,
        "actualStartMs": 688368,
        "running": 2
      },
      {
        "seq": 6036,
        "kind": "yield-start",
        "at": 1796328226197,
        "running": 2
      },
      {
        "seq": 6037,
        "kind": "yield-end",
        "at": 1796328226703,
        "running": 1
      },
      {
        "seq": 6038,
        "kind": "launch",
        "at": 1796328226854,
        "plannedAtMs": 531151,
        "actualStartMs": 689025,
        "running": 2
      },
      {
        "seq": 6039,
        "kind": "yield-start",
        "at": 1796328226854,
        "running": 2
      },
      {
        "seq": 6040,
        "kind": "tick",
        "at": 1796328227257,
        "dueAt": 1796328227153,
        "lastApiAt": 1796328212879,
        "ageMs": 14378,
        "lastTick": 1796328226153
      },
      {
        "seq": 6041,
        "kind": "yield-end",
        "at": 1796328227347,
        "running": 1
      },
      {
        "seq": 6042,
        "kind": "launch",
        "at": 1796328227396,
        "plannedAtMs": 531464,
        "actualStartMs": 689567,
        "running": 2
      },
      {
        "seq": 6043,
        "kind": "yield-start",
        "at": 1796328227396,
        "running": 2
      },
      {
        "seq": 6044,
        "kind": "yield-end",
        "at": 1796328228025,
        "running": 1
      },
      {
        "seq": 6045,
        "kind": "launch",
        "at": 1796328228095,
        "plannedAtMs": 531727,
        "actualStartMs": 690266,
        "running": 2
      },
      {
        "seq": 6046,
        "kind": "yield-start",
        "at": 1796328228095,
        "running": 2
      },
      {
        "seq": 6047,
        "kind": "tick",
        "at": 1796328228470,
        "dueAt": 1796328228347,
        "lastApiAt": 1796328212879,
        "ageMs": 15591,
        "lastTick": 1796328227347
      },
      {
        "seq": 6048,
        "kind": "yield-end",
        "at": 1796328228575,
        "running": 1
      },
      {
        "seq": 6049,
        "kind": "launch",
        "at": 1796328228628,
        "plannedAtMs": 531854,
        "actualStartMs": 690799,
        "running": 2
      },
      {
        "seq": 6050,
        "kind": "yield-start",
        "at": 1796328228629,
        "running": 2
      },
      {
        "seq": 6051,
        "kind": "yield-end",
        "at": 1796328229179,
        "running": 1
      },
      {
        "seq": 6052,
        "kind": "launch",
        "at": 1796328229230,
        "plannedAtMs": 532613,
        "actualStartMs": 691401,
        "running": 2
      },
      {
        "seq": 6053,
        "kind": "yield-start",
        "at": 1796328229230,
        "running": 2
      },
      {
        "seq": 6054,
        "kind": "tick",
        "at": 1796328229638,
        "dueAt": 1796328229575,
        "lastApiAt": 1796328212879,
        "ageMs": 16759,
        "lastTick": 1796328228575
      },
      {
        "seq": 6055,
        "kind": "yield-end",
        "at": 1796328229728,
        "running": 1
      },
      {
        "seq": 6056,
        "kind": "launch",
        "at": 1796328229778,
        "plannedAtMs": 532871,
        "actualStartMs": 691949,
        "running": 2
      },
      {
        "seq": 6057,
        "kind": "yield-start",
        "at": 1796328229778,
        "running": 2
      },
      {
        "seq": 6058,
        "kind": "yield-end",
        "at": 1796328230300,
        "running": 1
      },
      {
        "seq": 6059,
        "kind": "launch",
        "at": 1796328230342,
        "plannedAtMs": 533609,
        "actualStartMs": 692513,
        "running": 2
      },
      {
        "seq": 6060,
        "kind": "yield-start",
        "at": 1796328230342,
        "running": 2
      },
      {
        "seq": 6061,
        "kind": "tick",
        "at": 1796328230710,
        "dueAt": 1796328230728,
        "lastApiAt": 1796328212879,
        "ageMs": 17831,
        "lastTick": 1796328229728
      },
      {
        "seq": 6062,
        "kind": "yield-end",
        "at": 1796328230805,
        "running": 1
      },
      {
        "seq": 6063,
        "kind": "launch",
        "at": 1796328230845,
        "plannedAtMs": 534279,
        "actualStartMs": 693016,
        "running": 2
      },
      {
        "seq": 6064,
        "kind": "yield-start",
        "at": 1796328230846,
        "running": 2
      },
      {
        "seq": 6065,
        "kind": "yield-end",
        "at": 1796328231199,
        "running": 1
      },
      {
        "seq": 6066,
        "kind": "launch",
        "at": 1796328231245,
        "plannedAtMs": 534315,
        "actualStartMs": 693416,
        "running": 2
      },
      {
        "seq": 6067,
        "kind": "yield-start",
        "at": 1796328231245,
        "running": 2
      },
      {
        "seq": 6068,
        "kind": "yield-end",
        "at": 1796328231733,
        "running": 1
      },
      {
        "seq": 6069,
        "kind": "launch",
        "at": 1796328231797,
        "plannedAtMs": 534881,
        "actualStartMs": 693968,
        "running": 2
      },
      {
        "seq": 6070,
        "kind": "yield-start",
        "at": 1796328231797,
        "running": 2
      },
      {
        "seq": 6071,
        "kind": "tick",
        "at": 1796328232213,
        "dueAt": 1796328231805,
        "lastApiAt": 1796328212879,
        "ageMs": 19334,
        "lastTick": 1796328230805
      },
      {
        "seq": 6072,
        "kind": "yield-end",
        "at": 1796328232319,
        "running": 1
      },
      {
        "seq": 6073,
        "kind": "launch",
        "at": 1796328232372,
        "plannedAtMs": 534898,
        "actualStartMs": 694543,
        "running": 2
      },
      {
        "seq": 6074,
        "kind": "yield-start",
        "at": 1796328232372,
        "running": 2
      },
      {
        "seq": 6075,
        "kind": "yield-end",
        "at": 1796328232905,
        "running": 1
      },
      {
        "seq": 6076,
        "kind": "launch",
        "at": 1796328232960,
        "plannedAtMs": 535183,
        "actualStartMs": 695131,
        "running": 2
      },
      {
        "seq": 6077,
        "kind": "yield-start",
        "at": 1796328232960,
        "running": 2
      },
      {
        "seq": 6078,
        "kind": "tick",
        "at": 1796328233359,
        "dueAt": 1796328233319,
        "lastApiAt": 1796328212879,
        "ageMs": 20480,
        "lastTick": 1796328232319
      },
      {
        "seq": 6079,
        "kind": "poll-start",
        "at": 1796328233708,
        "dueAt": 1796328232646,
        "lastApiAt": 1796328212879,
        "ageMs": 20829,
        "counter": 55
      },
      {
        "seq": 6080,
        "kind": "poll-end",
        "at": 1796328233708,
        "dueAt": 1796328232646,
        "lastApiAt": 1796328212879,
        "ageMs": 20829,
        "counter": 55
      },
      {
        "seq": 6081,
        "kind": "yield-end",
        "at": 1796328233758,
        "running": 1
      },
      {
        "seq": 6082,
        "kind": "launch",
        "at": 1796328233808,
        "plannedAtMs": 537028,
        "actualStartMs": 695979,
        "running": 2
      },
      {
        "seq": 6083,
        "kind": "yield-start",
        "at": 1796328233808,
        "running": 2
      },
      {
        "seq": 6084,
        "kind": "yield-end",
        "at": 1796328234411,
        "running": 1
      },
      {
        "seq": 6085,
        "kind": "launch",
        "at": 1796328234486,
        "plannedAtMs": 537236,
        "actualStartMs": 696657,
        "running": 2
      },
      {
        "seq": 6086,
        "kind": "yield-start",
        "at": 1796328234486,
        "running": 2
      },
      {
        "seq": 6087,
        "kind": "tick",
        "at": 1796328234872,
        "dueAt": 1796328234461,
        "lastApiAt": 1796328233708,
        "ageMs": 1164,
        "lastTick": 1796328233461
      },
      {
        "seq": 6088,
        "kind": "yield-end",
        "at": 1796328234969,
        "running": 1
      },
      {
        "seq": 6089,
        "kind": "launch",
        "at": 1796328235020,
        "plannedAtMs": 537945,
        "actualStartMs": 697191,
        "running": 2
      },
      {
        "seq": 6090,
        "kind": "yield-start",
        "at": 1796328235020,
        "running": 2
      },
      {
        "seq": 6091,
        "kind": "yield-end",
        "at": 1796328235520,
        "running": 1
      },
      {
        "seq": 6092,
        "kind": "launch",
        "at": 1796328235570,
        "plannedAtMs": 538360,
        "actualStartMs": 697741,
        "running": 2
      },
      {
        "seq": 6093,
        "kind": "yield-start",
        "at": 1796328235570,
        "running": 2
      },
      {
        "seq": 6094,
        "kind": "tick",
        "at": 1796328235961,
        "dueAt": 1796328235969,
        "lastApiAt": 1796328233708,
        "ageMs": 2253,
        "lastTick": 1796328234969
      },
      {
        "seq": 6095,
        "kind": "yield-end",
        "at": 1796328236055,
        "running": 1
      },
      {
        "seq": 6096,
        "kind": "launch",
        "at": 1796328236109,
        "plannedAtMs": 538475,
        "actualStartMs": 698280,
        "running": 2
      },
      {
        "seq": 6097,
        "kind": "yield-start",
        "at": 1796328236109,
        "running": 2
      },
      {
        "seq": 6098,
        "kind": "yield-end",
        "at": 1796328236582,
        "running": 1
      },
      {
        "seq": 6099,
        "kind": "launch",
        "at": 1796328236652,
        "plannedAtMs": 540628,
        "actualStartMs": 698823,
        "running": 2
      },
      {
        "seq": 6100,
        "kind": "yield-start",
        "at": 1796328236652,
        "running": 2
      },
      {
        "seq": 6101,
        "kind": "tick",
        "at": 1796328237056,
        "dueAt": 1796328237055,
        "lastApiAt": 1796328233708,
        "ageMs": 3348,
        "lastTick": 1796328236055
      },
      {
        "seq": 6102,
        "kind": "yield-end",
        "at": 1796328237149,
        "running": 1
      },
      {
        "seq": 6103,
        "kind": "launch",
        "at": 1796328237202,
        "plannedAtMs": 541981,
        "actualStartMs": 699373,
        "running": 2
      },
      {
        "seq": 6104,
        "kind": "yield-start",
        "at": 1796328237202,
        "running": 2
      },
      {
        "seq": 6105,
        "kind": "yield-end",
        "at": 1796328237677,
        "running": 1
      },
      {
        "seq": 6106,
        "kind": "launch",
        "at": 1796328237723,
        "plannedAtMs": 542433,
        "actualStartMs": 699894,
        "running": 2
      },
      {
        "seq": 6107,
        "kind": "yield-start",
        "at": 1796328237723,
        "running": 2
      },
      {
        "seq": 6108,
        "kind": "tick",
        "at": 1796328238112,
        "dueAt": 1796328238149,
        "lastApiAt": 1796328233708,
        "ageMs": 4404,
        "lastTick": 1796328237149
      },
      {
        "seq": 6109,
        "kind": "yield-end",
        "at": 1796328238209,
        "running": 1
      },
      {
        "seq": 6110,
        "kind": "launch",
        "at": 1796328238262,
        "plannedAtMs": 542998,
        "actualStartMs": 700433,
        "running": 2
      },
      {
        "seq": 6111,
        "kind": "yield-start",
        "at": 1796328238262,
        "running": 2
      },
      {
        "seq": 6112,
        "kind": "yield-end",
        "at": 1796328238809,
        "running": 1
      },
      {
        "seq": 6113,
        "kind": "launch",
        "at": 1796328238862,
        "plannedAtMs": 543421,
        "actualStartMs": 701033,
        "running": 2
      },
      {
        "seq": 6114,
        "kind": "yield-start",
        "at": 1796328238862,
        "running": 2
      },
      {
        "seq": 6115,
        "kind": "tick",
        "at": 1796328239265,
        "dueAt": 1796328239209,
        "lastApiAt": 1796328233708,
        "ageMs": 5557,
        "lastTick": 1796328238209
      },
      {
        "seq": 6116,
        "kind": "yield-end",
        "at": 1796328239362,
        "running": 1
      },
      {
        "seq": 6117,
        "kind": "launch",
        "at": 1796328239411,
        "plannedAtMs": 543632,
        "actualStartMs": 701582,
        "running": 2
      },
      {
        "seq": 6118,
        "kind": "yield-start",
        "at": 1796328239411,
        "running": 2
      },
      {
        "seq": 6119,
        "kind": "yield-end",
        "at": 1796328239888,
        "running": 1
      },
      {
        "seq": 6120,
        "kind": "launch",
        "at": 1796328239940,
        "plannedAtMs": 543652,
        "actualStartMs": 702111,
        "running": 2
      },
      {
        "seq": 6121,
        "kind": "yield-start",
        "at": 1796328239940,
        "running": 2
      },
      {
        "seq": 6122,
        "kind": "tick",
        "at": 1796328240340,
        "dueAt": 1796328240362,
        "lastApiAt": 1796328233708,
        "ageMs": 6632,
        "lastTick": 1796328239362
      },
      {
        "seq": 6123,
        "kind": "yield-end",
        "at": 1796328240450,
        "running": 1
      },
      {
        "seq": 6124,
        "kind": "launch",
        "at": 1796328240514,
        "plannedAtMs": 545111,
        "actualStartMs": 702685,
        "running": 2
      },
      {
        "seq": 6125,
        "kind": "yield-start",
        "at": 1796328240514,
        "running": 2
      },
      {
        "seq": 6126,
        "kind": "yield-end",
        "at": 1796328241232,
        "running": 1
      },
      {
        "seq": 6127,
        "kind": "launch",
        "at": 1796328241284,
        "plannedAtMs": 545506,
        "actualStartMs": 703455,
        "running": 2
      },
      {
        "seq": 6128,
        "kind": "yield-start",
        "at": 1796328241284,
        "running": 2
      },
      {
        "seq": 6129,
        "kind": "tick",
        "at": 1796328241767,
        "dueAt": 1796328241450,
        "lastApiAt": 1796328233708,
        "ageMs": 8059,
        "lastTick": 1796328240450
      },
      {
        "seq": 6130,
        "kind": "yield-end",
        "at": 1796328241901,
        "running": 1
      },
      {
        "seq": 6131,
        "kind": "launch",
        "at": 1796328241957,
        "plannedAtMs": 545722,
        "actualStartMs": 704128,
        "running": 2
      },
      {
        "seq": 6132,
        "kind": "yield-start",
        "at": 1796328241957,
        "running": 2
      },
      {
        "seq": 6133,
        "kind": "yield-end",
        "at": 1796328242515,
        "running": 1
      },
      {
        "seq": 6134,
        "kind": "launch",
        "at": 1796328242565,
        "plannedAtMs": 546005,
        "actualStartMs": 704736,
        "running": 2
      },
      {
        "seq": 6135,
        "kind": "yield-start",
        "at": 1796328242565,
        "running": 2
      },
      {
        "seq": 6136,
        "kind": "tick",
        "at": 1796328243026,
        "dueAt": 1796328242900,
        "lastApiAt": 1796328233708,
        "ageMs": 9318,
        "lastTick": 1796328241900
      },
      {
        "seq": 6137,
        "kind": "yield-end",
        "at": 1796328243130,
        "running": 1
      },
      {
        "seq": 6138,
        "kind": "launch",
        "at": 1796328243187,
        "plannedAtMs": 546239,
        "actualStartMs": 705358,
        "running": 2
      },
      {
        "seq": 6139,
        "kind": "yield-start",
        "at": 1796328243187,
        "running": 2
      },
      {
        "seq": 6140,
        "kind": "yield-end",
        "at": 1796328243667,
        "running": 1
      },
      {
        "seq": 6141,
        "kind": "launch",
        "at": 1796328243734,
        "plannedAtMs": 546455,
        "actualStartMs": 705905,
        "running": 2
      },
      {
        "seq": 6142,
        "kind": "yield-start",
        "at": 1796328243734,
        "running": 2
      },
      {
        "seq": 6143,
        "kind": "tick",
        "at": 1796328244139,
        "dueAt": 1796328244129,
        "lastApiAt": 1796328233708,
        "ageMs": 10431,
        "lastTick": 1796328243129
      },
      {
        "seq": 6144,
        "kind": "yield-end",
        "at": 1796328244232,
        "running": 1
      },
      {
        "seq": 6145,
        "kind": "launch",
        "at": 1796328244281,
        "plannedAtMs": 547100,
        "actualStartMs": 706452,
        "running": 2
      },
      {
        "seq": 6146,
        "kind": "yield-start",
        "at": 1796328244281,
        "running": 2
      },
      {
        "seq": 6147,
        "kind": "yield-end",
        "at": 1796328244758,
        "running": 1
      },
      {
        "seq": 6148,
        "kind": "launch",
        "at": 1796328244805,
        "plannedAtMs": 548278,
        "actualStartMs": 706976,
        "running": 2
      },
      {
        "seq": 6149,
        "kind": "yield-start",
        "at": 1796328244805,
        "running": 2
      },
      {
        "seq": 6150,
        "kind": "tick",
        "at": 1796328245189,
        "dueAt": 1796328245232,
        "lastApiAt": 1796328233708,
        "ageMs": 11481,
        "lastTick": 1796328244232
      },
      {
        "seq": 6151,
        "kind": "yield-end",
        "at": 1796328245283,
        "running": 1
      },
      {
        "seq": 6152,
        "kind": "launch",
        "at": 1796328245341,
        "plannedAtMs": 549521,
        "actualStartMs": 707512,
        "running": 2
      },
      {
        "seq": 6153,
        "kind": "yield-start",
        "at": 1796328245341,
        "running": 2
      },
      {
        "seq": 6154,
        "kind": "yield-end",
        "at": 1796328245842,
        "running": 1
      },
      {
        "seq": 6155,
        "kind": "launch",
        "at": 1796328245887,
        "plannedAtMs": 550066,
        "actualStartMs": 708058,
        "running": 2
      },
      {
        "seq": 6156,
        "kind": "yield-start",
        "at": 1796328245887,
        "running": 2
      },
      {
        "seq": 6157,
        "kind": "tick",
        "at": 1796328246264,
        "dueAt": 1796328246283,
        "lastApiAt": 1796328233708,
        "ageMs": 12556,
        "lastTick": 1796328245283
      },
      {
        "seq": 6158,
        "kind": "yield-end",
        "at": 1796328246361,
        "running": 1
      },
      {
        "seq": 6159,
        "kind": "launch",
        "at": 1796328246409,
        "plannedAtMs": 550920,
        "actualStartMs": 708580,
        "running": 2
      },
      {
        "seq": 6160,
        "kind": "yield-start",
        "at": 1796328246409,
        "running": 2
      },
      {
        "seq": 6161,
        "kind": "yield-end",
        "at": 1796328246896,
        "running": 1
      },
      {
        "seq": 6162,
        "kind": "launch",
        "at": 1796328246960,
        "plannedAtMs": 551149,
        "actualStartMs": 709131,
        "running": 2
      },
      {
        "seq": 6163,
        "kind": "yield-start",
        "at": 1796328246960,
        "running": 2
      },
      {
        "seq": 6164,
        "kind": "tick",
        "at": 1796328247379,
        "dueAt": 1796328247361,
        "lastApiAt": 1796328233708,
        "ageMs": 13671,
        "lastTick": 1796328246361
      },
      {
        "seq": 6165,
        "kind": "yield-end",
        "at": 1796328247474,
        "running": 1
      },
      {
        "seq": 6166,
        "kind": "launch",
        "at": 1796328247544,
        "plannedAtMs": 551151,
        "actualStartMs": 709715,
        "running": 2
      },
      {
        "seq": 6167,
        "kind": "yield-start",
        "at": 1796328247544,
        "running": 2
      },
      {
        "seq": 6168,
        "kind": "yield-end",
        "at": 1796328248055,
        "running": 1
      },
      {
        "seq": 6169,
        "kind": "launch",
        "at": 1796328248112,
        "plannedAtMs": 551228,
        "actualStartMs": 710283,
        "running": 2
      },
      {
        "seq": 6170,
        "kind": "yield-start",
        "at": 1796328248112,
        "running": 2
      },
      {
        "seq": 6171,
        "kind": "tick",
        "at": 1796328248523,
        "dueAt": 1796328248473,
        "lastApiAt": 1796328233708,
        "ageMs": 14815,
        "lastTick": 1796328247473
      },
      {
        "seq": 6172,
        "kind": "yield-end",
        "at": 1796328248616,
        "running": 1
      },
      {
        "seq": 6173,
        "kind": "launch",
        "at": 1796328248668,
        "plannedAtMs": 551259,
        "actualStartMs": 710839,
        "running": 2
      },
      {
        "seq": 6174,
        "kind": "yield-start",
        "at": 1796328248668,
        "running": 2
      },
      {
        "seq": 6175,
        "kind": "yield-end",
        "at": 1796328249192,
        "running": 1
      },
      {
        "seq": 6176,
        "kind": "launch",
        "at": 1796328249242,
        "plannedAtMs": 551283,
        "actualStartMs": 711413,
        "running": 2
      },
      {
        "seq": 6177,
        "kind": "yield-start",
        "at": 1796328249242,
        "running": 2
      },
      {
        "seq": 6178,
        "kind": "tick",
        "at": 1796328249663,
        "dueAt": 1796328249616,
        "lastApiAt": 1796328233708,
        "ageMs": 15955,
        "lastTick": 1796328248616
      },
      {
        "seq": 6179,
        "kind": "yield-end",
        "at": 1796328249759,
        "running": 1
      },
      {
        "seq": 6180,
        "kind": "launch",
        "at": 1796328249809,
        "plannedAtMs": 551833,
        "actualStartMs": 711980,
        "running": 2
      },
      {
        "seq": 6181,
        "kind": "yield-start",
        "at": 1796328249809,
        "running": 2
      },
      {
        "seq": 6182,
        "kind": "yield-end",
        "at": 1796328250278,
        "running": 1
      },
      {
        "seq": 6183,
        "kind": "launch",
        "at": 1796328250325,
        "plannedAtMs": 552189,
        "actualStartMs": 712496,
        "running": 2
      },
      {
        "seq": 6184,
        "kind": "yield-start",
        "at": 1796328250325,
        "running": 2
      },
      {
        "seq": 6185,
        "kind": "tick",
        "at": 1796328250778,
        "dueAt": 1796328250759,
        "lastApiAt": 1796328233708,
        "ageMs": 17070,
        "lastTick": 1796328249759
      },
      {
        "seq": 6186,
        "kind": "yield-end",
        "at": 1796328250868,
        "running": 1
      },
      {
        "seq": 6187,
        "kind": "launch",
        "at": 1796328250917,
        "plannedAtMs": 552539,
        "actualStartMs": 713088,
        "running": 2
      },
      {
        "seq": 6188,
        "kind": "yield-start",
        "at": 1796328250917,
        "running": 2
      },
      {
        "seq": 6189,
        "kind": "yield-end",
        "at": 1796328251444,
        "running": 1
      },
      {
        "seq": 6190,
        "kind": "launch",
        "at": 1796328251507,
        "plannedAtMs": 553083,
        "actualStartMs": 713678,
        "running": 2
      },
      {
        "seq": 6191,
        "kind": "yield-start",
        "at": 1796328251507,
        "running": 2
      },
      {
        "seq": 6192,
        "kind": "tick",
        "at": 1796328251939,
        "dueAt": 1796328251867,
        "lastApiAt": 1796328233708,
        "ageMs": 18231,
        "lastTick": 1796328250867
      },
      {
        "seq": 6193,
        "kind": "yield-end",
        "at": 1796328252030,
        "running": 1
      },
      {
        "seq": 6194,
        "kind": "launch",
        "at": 1796328252077,
        "plannedAtMs": 553884,
        "actualStartMs": 714248,
        "running": 2
      },
      {
        "seq": 6195,
        "kind": "yield-start",
        "at": 1796328252077,
        "running": 2
      },
      {
        "seq": 6196,
        "kind": "yield-end",
        "at": 1796328252542,
        "running": 1
      },
      {
        "seq": 6197,
        "kind": "launch",
        "at": 1796328252588,
        "plannedAtMs": 553891,
        "actualStartMs": 714759,
        "running": 2
      },
      {
        "seq": 6198,
        "kind": "yield-start",
        "at": 1796328252588,
        "running": 2
      },
      {
        "seq": 6199,
        "kind": "tick",
        "at": 1796328252956,
        "dueAt": 1796328253030,
        "lastApiAt": 1796328233708,
        "ageMs": 19248,
        "lastTick": 1796328252030
      },
      {
        "seq": 6200,
        "kind": "yield-end",
        "at": 1796328253047,
        "running": 1
      },
      {
        "seq": 6201,
        "kind": "launch",
        "at": 1796328253093,
        "plannedAtMs": 554297,
        "actualStartMs": 715264,
        "running": 2
      },
      {
        "seq": 6202,
        "kind": "yield-start",
        "at": 1796328253093,
        "running": 2
      },
      {
        "seq": 6203,
        "kind": "yield-end",
        "at": 1796328253451,
        "running": 1
      },
      {
        "seq": 6204,
        "kind": "launch",
        "at": 1796328253497,
        "plannedAtMs": 554838,
        "actualStartMs": 715668,
        "running": 2
      },
      {
        "seq": 6205,
        "kind": "yield-start",
        "at": 1796328253497,
        "running": 2
      },
      {
        "seq": 6206,
        "kind": "yield-end",
        "at": 1796328253906,
        "running": 1
      },
      {
        "seq": 6207,
        "kind": "launch",
        "at": 1796328253951,
        "plannedAtMs": 555111,
        "actualStartMs": 716122,
        "running": 2
      },
      {
        "seq": 6208,
        "kind": "yield-start",
        "at": 1796328253951,
        "running": 2
      },
      {
        "seq": 6209,
        "kind": "tick",
        "at": 1796328254332,
        "dueAt": 1796328254047,
        "lastApiAt": 1796328233708,
        "ageMs": 20624,
        "lastTick": 1796328253047
      },
      {
        "seq": 6210,
        "kind": "poll-start",
        "at": 1796328254662,
        "dueAt": 1796328253461,
        "lastApiAt": 1796328233708,
        "ageMs": 20954,
        "counter": 56
      },
      {
        "seq": 6211,
        "kind": "poll-end",
        "at": 1796328254663,
        "dueAt": 1796328253461,
        "lastApiAt": 1796328233708,
        "ageMs": 20955,
        "counter": 56
      },
      {
        "seq": 6212,
        "kind": "yield-end",
        "at": 1796328254711,
        "running": 1
      },
      {
        "seq": 6213,
        "kind": "launch",
        "at": 1796328254759,
        "plannedAtMs": 555234,
        "actualStartMs": 716930,
        "running": 2
      },
      {
        "seq": 6214,
        "kind": "yield-start",
        "at": 1796328254759,
        "running": 2
      },
      {
        "seq": 6215,
        "kind": "yield-end",
        "at": 1796328255222,
        "running": 1
      },
      {
        "seq": 6216,
        "kind": "launch",
        "at": 1796328255270,
        "plannedAtMs": 555408,
        "actualStartMs": 717441,
        "running": 2
      },
      {
        "seq": 6217,
        "kind": "yield-start",
        "at": 1796328255270,
        "running": 2
      },
      {
        "seq": 6218,
        "kind": "tick",
        "at": 1796328255646,
        "dueAt": 1796328255422,
        "lastApiAt": 1796328254663,
        "ageMs": 983,
        "lastTick": 1796328254422
      },
      {
        "seq": 6219,
        "kind": "yield-end",
        "at": 1796328255739,
        "running": 1
      },
      {
        "seq": 6220,
        "kind": "launch",
        "at": 1796328255803,
        "plannedAtMs": 557065,
        "actualStartMs": 717974,
        "running": 2
      },
      {
        "seq": 6221,
        "kind": "yield-start",
        "at": 1796328255803,
        "running": 2
      },
      {
        "seq": 6222,
        "kind": "yield-end",
        "at": 1796328256281,
        "running": 1
      },
      {
        "seq": 6223,
        "kind": "launch",
        "at": 1796328256329,
        "plannedAtMs": 557346,
        "actualStartMs": 718500,
        "running": 2
      },
      {
        "seq": 6224,
        "kind": "yield-start",
        "at": 1796328256329,
        "running": 2
      },
      {
        "seq": 6225,
        "kind": "tick",
        "at": 1796328256704,
        "dueAt": 1796328256738,
        "lastApiAt": 1796328254663,
        "ageMs": 2041,
        "lastTick": 1796328255738
      },
      {
        "seq": 6226,
        "kind": "yield-end",
        "at": 1796328256795,
        "running": 1
      },
      {
        "seq": 6227,
        "kind": "launch",
        "at": 1796328256841,
        "plannedAtMs": 557447,
        "actualStartMs": 719012,
        "running": 2
      },
      {
        "seq": 6228,
        "kind": "yield-start",
        "at": 1796328256841,
        "running": 2
      },
      {
        "seq": 6229,
        "kind": "yield-end",
        "at": 1796328257315,
        "running": 1
      },
      {
        "seq": 6230,
        "kind": "launch",
        "at": 1796328257362,
        "plannedAtMs": 557911,
        "actualStartMs": 719533,
        "running": 2
      },
      {
        "seq": 6231,
        "kind": "yield-start",
        "at": 1796328257362,
        "running": 2
      },
      {
        "seq": 6232,
        "kind": "tick",
        "at": 1796328257753,
        "dueAt": 1796328257795,
        "lastApiAt": 1796328254663,
        "ageMs": 3090,
        "lastTick": 1796328256795
      },
      {
        "seq": 6233,
        "kind": "yield-end",
        "at": 1796328257846,
        "running": 1
      },
      {
        "seq": 6234,
        "kind": "launch",
        "at": 1796328257893,
        "plannedAtMs": 557942,
        "actualStartMs": 720064,
        "running": 2
      },
      {
        "seq": 6235,
        "kind": "yield-start",
        "at": 1796328257893,
        "running": 2
      },
      {
        "seq": 6236,
        "kind": "yield-end",
        "at": 1796328258400,
        "running": 1
      },
      {
        "seq": 6237,
        "kind": "launch",
        "at": 1796328258449,
        "plannedAtMs": 558558,
        "actualStartMs": 720620,
        "running": 2
      },
      {
        "seq": 6238,
        "kind": "yield-start",
        "at": 1796328258449,
        "running": 2
      },
      {
        "seq": 6239,
        "kind": "tick",
        "at": 1796328258826,
        "dueAt": 1796328258846,
        "lastApiAt": 1796328254663,
        "ageMs": 4163,
        "lastTick": 1796328257846
      },
      {
        "seq": 6240,
        "kind": "yield-end",
        "at": 1796328258917,
        "running": 1
      },
      {
        "seq": 6241,
        "kind": "launch",
        "at": 1796328258964,
        "plannedAtMs": 558579,
        "actualStartMs": 721135,
        "running": 2
      },
      {
        "seq": 6242,
        "kind": "yield-start",
        "at": 1796328258964,
        "running": 2
      },
      {
        "seq": 6243,
        "kind": "yield-end",
        "at": 1796328259435,
        "running": 1
      },
      {
        "seq": 6244,
        "kind": "launch",
        "at": 1796328259498,
        "plannedAtMs": 559282,
        "actualStartMs": 721669,
        "running": 2
      },
      {
        "seq": 6245,
        "kind": "yield-start",
        "at": 1796328259498,
        "running": 2
      },
      {
        "seq": 6246,
        "kind": "tick",
        "at": 1796328259898,
        "dueAt": 1796328259917,
        "lastApiAt": 1796328254663,
        "ageMs": 5235,
        "lastTick": 1796328258917
      },
      {
        "seq": 6247,
        "kind": "yield-end",
        "at": 1796328259990,
        "running": 1
      },
      {
        "seq": 6248,
        "kind": "launch",
        "at": 1796328260039,
        "plannedAtMs": 559361,
        "actualStartMs": 722210,
        "running": 2
      },
      {
        "seq": 6249,
        "kind": "yield-start",
        "at": 1796328260039,
        "running": 2
      },
      {
        "seq": 6250,
        "kind": "yield-end",
        "at": 1796328260506,
        "running": 1
      },
      {
        "seq": 6251,
        "kind": "launch",
        "at": 1796328260552,
        "plannedAtMs": 559484,
        "actualStartMs": 722723,
        "running": 2
      },
      {
        "seq": 6252,
        "kind": "yield-start",
        "at": 1796328260552,
        "running": 2
      },
      {
        "seq": 6253,
        "kind": "tick",
        "at": 1796328260926,
        "dueAt": 1796328260990,
        "lastApiAt": 1796328254663,
        "ageMs": 6263,
        "lastTick": 1796328259990
      },
      {
        "seq": 6254,
        "kind": "yield-end",
        "at": 1796328261018,
        "running": 1
      },
      {
        "seq": 6255,
        "kind": "launch",
        "at": 1796328261065,
        "plannedAtMs": 559977,
        "actualStartMs": 723236,
        "running": 2
      },
      {
        "seq": 6256,
        "kind": "yield-start",
        "at": 1796328261065,
        "running": 2
      },
      {
        "seq": 6257,
        "kind": "yield-end",
        "at": 1796328261527,
        "running": 1
      },
      {
        "seq": 6258,
        "kind": "launch",
        "at": 1796328261576,
        "plannedAtMs": 560482,
        "actualStartMs": 723747,
        "running": 2
      },
      {
        "seq": 6259,
        "kind": "yield-start",
        "at": 1796328261576,
        "running": 2
      },
      {
        "seq": 6260,
        "kind": "tick",
        "at": 1796328261960,
        "dueAt": 1796328262018,
        "lastApiAt": 1796328254663,
        "ageMs": 7297,
        "lastTick": 1796328261018
      },
      {
        "seq": 6261,
        "kind": "yield-end",
        "at": 1796328262053,
        "running": 1
      },
      {
        "seq": 6262,
        "kind": "launch",
        "at": 1796328262099,
        "plannedAtMs": 560645,
        "actualStartMs": 724270,
        "running": 2
      },
      {
        "seq": 6263,
        "kind": "yield-start",
        "at": 1796328262099,
        "running": 2
      },
      {
        "seq": 6264,
        "kind": "yield-end",
        "at": 1796328262615,
        "running": 1
      },
      {
        "seq": 6265,
        "kind": "launch",
        "at": 1796328262678,
        "plannedAtMs": 560696,
        "actualStartMs": 724849,
        "running": 2
      },
      {
        "seq": 6266,
        "kind": "yield-start",
        "at": 1796328262678,
        "running": 2
      },
      {
        "seq": 6267,
        "kind": "tick",
        "at": 1796328263063,
        "dueAt": 1796328263053,
        "lastApiAt": 1796328254663,
        "ageMs": 8400,
        "lastTick": 1796328262053
      },
      {
        "seq": 6268,
        "kind": "yield-end",
        "at": 1796328263153,
        "running": 1
      },
      {
        "seq": 6269,
        "kind": "launch",
        "at": 1796328263200,
        "plannedAtMs": 560721,
        "actualStartMs": 725371,
        "running": 2
      },
      {
        "seq": 6270,
        "kind": "yield-start",
        "at": 1796328263200,
        "running": 2
      },
      {
        "seq": 6271,
        "kind": "yield-end",
        "at": 1796328263672,
        "running": 1
      },
      {
        "seq": 6272,
        "kind": "launch",
        "at": 1796328263718,
        "plannedAtMs": 561660,
        "actualStartMs": 725889,
        "running": 2
      },
      {
        "seq": 6273,
        "kind": "yield-start",
        "at": 1796328263718,
        "running": 2
      },
      {
        "seq": 6274,
        "kind": "tick",
        "at": 1796328264094,
        "dueAt": 1796328264153,
        "lastApiAt": 1796328254663,
        "ageMs": 9431,
        "lastTick": 1796328263153
      },
      {
        "seq": 6275,
        "kind": "yield-end",
        "at": 1796328264185,
        "running": 1
      },
      {
        "seq": 6276,
        "kind": "launch",
        "at": 1796328264231,
        "plannedAtMs": 562035,
        "actualStartMs": 726402,
        "running": 2
      },
      {
        "seq": 6277,
        "kind": "yield-start",
        "at": 1796328264231,
        "running": 2
      },
      {
        "seq": 6278,
        "kind": "yield-end",
        "at": 1796328264706,
        "running": 1
      },
      {
        "seq": 6279,
        "kind": "launch",
        "at": 1796328264755,
        "plannedAtMs": 562075,
        "actualStartMs": 726926,
        "running": 2
      },
      {
        "seq": 6280,
        "kind": "yield-start",
        "at": 1796328264755,
        "running": 2
      },
      {
        "seq": 6281,
        "kind": "tick",
        "at": 1796328265130,
        "dueAt": 1796328265185,
        "lastApiAt": 1796328254663,
        "ageMs": 10467,
        "lastTick": 1796328264185
      },
      {
        "seq": 6282,
        "kind": "yield-end",
        "at": 1796328265221,
        "running": 1
      },
      {
        "seq": 6283,
        "kind": "launch",
        "at": 1796328265270,
        "plannedAtMs": 562114,
        "actualStartMs": 727441,
        "running": 2
      },
      {
        "seq": 6284,
        "kind": "yield-start",
        "at": 1796328265270,
        "running": 2
      },
      {
        "seq": 6285,
        "kind": "yield-end",
        "at": 1796328265745,
        "running": 1
      },
      {
        "seq": 6286,
        "kind": "launch",
        "at": 1796328265810,
        "plannedAtMs": 562641,
        "actualStartMs": 727981,
        "running": 2
      },
      {
        "seq": 6287,
        "kind": "yield-start",
        "at": 1796328265810,
        "running": 2
      },
      {
        "seq": 6288,
        "kind": "tick",
        "at": 1796328266206,
        "dueAt": 1796328266221,
        "lastApiAt": 1796328254663,
        "ageMs": 11543,
        "lastTick": 1796328265221
      },
      {
        "seq": 6289,
        "kind": "yield-end",
        "at": 1796328266298,
        "running": 1
      },
      {
        "seq": 6290,
        "kind": "launch",
        "at": 1796328266344,
        "plannedAtMs": 563036,
        "actualStartMs": 728515,
        "running": 2
      },
      {
        "seq": 6291,
        "kind": "yield-start",
        "at": 1796328266344,
        "running": 2
      },
      {
        "seq": 6292,
        "kind": "yield-end",
        "at": 1796328266812,
        "running": 1
      },
      {
        "seq": 6293,
        "kind": "launch",
        "at": 1796328266860,
        "plannedAtMs": 563070,
        "actualStartMs": 729031,
        "running": 2
      },
      {
        "seq": 6294,
        "kind": "yield-start",
        "at": 1796328266860,
        "running": 2
      },
      {
        "seq": 6295,
        "kind": "tick",
        "at": 1796328267228,
        "dueAt": 1796328267297,
        "lastApiAt": 1796328254663,
        "ageMs": 12565,
        "lastTick": 1796328266297
      },
      {
        "seq": 6296,
        "kind": "yield-end",
        "at": 1796328267320,
        "running": 1
      },
      {
        "seq": 6297,
        "kind": "launch",
        "at": 1796328267368,
        "plannedAtMs": 563122,
        "actualStartMs": 729539,
        "running": 2
      },
      {
        "seq": 6298,
        "kind": "yield-start",
        "at": 1796328267368,
        "running": 2
      },
      {
        "seq": 6299,
        "kind": "yield-end",
        "at": 1796328267828,
        "running": 1
      },
      {
        "seq": 6300,
        "kind": "launch",
        "at": 1796328267874,
        "plannedAtMs": 563599,
        "actualStartMs": 730045,
        "running": 2
      },
      {
        "seq": 6301,
        "kind": "yield-start",
        "at": 1796328267874,
        "running": 2
      },
      {
        "seq": 6302,
        "kind": "tick",
        "at": 1796328268245,
        "dueAt": 1796328268320,
        "lastApiAt": 1796328254663,
        "ageMs": 13582,
        "lastTick": 1796328267320
      },
      {
        "seq": 6303,
        "kind": "yield-end",
        "at": 1796328268337,
        "running": 1
      },
      {
        "seq": 6304,
        "kind": "launch",
        "at": 1796328268385,
        "plannedAtMs": 563731,
        "actualStartMs": 730556,
        "running": 2
      },
      {
        "seq": 6305,
        "kind": "yield-start",
        "at": 1796328268385,
        "running": 2
      },
      {
        "seq": 6306,
        "kind": "yield-end",
        "at": 1796328268855,
        "running": 1
      },
      {
        "seq": 6307,
        "kind": "launch",
        "at": 1796328268902,
        "plannedAtMs": 563959,
        "actualStartMs": 731073,
        "running": 2
      },
      {
        "seq": 6308,
        "kind": "yield-start",
        "at": 1796328268902,
        "running": 2
      },
      {
        "seq": 6309,
        "kind": "tick",
        "at": 1796328269285,
        "dueAt": 1796328269337,
        "lastApiAt": 1796328254663,
        "ageMs": 14622,
        "lastTick": 1796328268337
      },
      {
        "seq": 6310,
        "kind": "yield-end",
        "at": 1796328269379,
        "running": 1
      },
      {
        "seq": 6311,
        "kind": "launch",
        "at": 1796328269446,
        "plannedAtMs": 564298,
        "actualStartMs": 731617,
        "running": 2
      },
      {
        "seq": 6312,
        "kind": "yield-start",
        "at": 1796328269446,
        "running": 2
      },
      {
        "seq": 6313,
        "kind": "yield-end",
        "at": 1796328269953,
        "running": 1
      },
      {
        "seq": 6314,
        "kind": "launch",
        "at": 1796328270000,
        "plannedAtMs": 564804,
        "actualStartMs": 732171,
        "running": 2
      },
      {
        "seq": 6315,
        "kind": "yield-start",
        "at": 1796328270000,
        "running": 2
      },
      {
        "seq": 6316,
        "kind": "tick",
        "at": 1796328270371,
        "dueAt": 1796328270378,
        "lastApiAt": 1796328254663,
        "ageMs": 15708,
        "lastTick": 1796328269378
      },
      {
        "seq": 6317,
        "kind": "yield-end",
        "at": 1796328270461,
        "running": 1
      },
      {
        "seq": 6318,
        "kind": "launch",
        "at": 1796328270511,
        "plannedAtMs": 564830,
        "actualStartMs": 732682,
        "running": 2
      },
      {
        "seq": 6319,
        "kind": "yield-start",
        "at": 1796328270511,
        "running": 2
      },
      {
        "seq": 6320,
        "kind": "yield-end",
        "at": 1796328270974,
        "running": 1
      },
      {
        "seq": 6321,
        "kind": "launch",
        "at": 1796328271022,
        "plannedAtMs": 565566,
        "actualStartMs": 733193,
        "running": 2
      },
      {
        "seq": 6322,
        "kind": "yield-start",
        "at": 1796328271022,
        "running": 2
      },
      {
        "seq": 6323,
        "kind": "tick",
        "at": 1796328271393,
        "dueAt": 1796328271461,
        "lastApiAt": 1796328254663,
        "ageMs": 16730,
        "lastTick": 1796328270461
      },
      {
        "seq": 6324,
        "kind": "yield-end",
        "at": 1796328271485,
        "running": 1
      },
      {
        "seq": 6325,
        "kind": "launch",
        "at": 1796328271531,
        "plannedAtMs": 566000,
        "actualStartMs": 733702,
        "running": 2
      },
      {
        "seq": 6326,
        "kind": "yield-start",
        "at": 1796328271532,
        "running": 2
      },
      {
        "seq": 6327,
        "kind": "yield-end",
        "at": 1796328271991,
        "running": 1
      },
      {
        "seq": 6328,
        "kind": "launch",
        "at": 1796328272038,
        "plannedAtMs": 566070,
        "actualStartMs": 734209,
        "running": 2
      },
      {
        "seq": 6329,
        "kind": "yield-start",
        "at": 1796328272038,
        "running": 2
      },
      {
        "seq": 6330,
        "kind": "tick",
        "at": 1796328272405,
        "dueAt": 1796328272485,
        "lastApiAt": 1796328254663,
        "ageMs": 17742,
        "lastTick": 1796328271485
      },
      {
        "seq": 6331,
        "kind": "yield-end",
        "at": 1796328272497,
        "running": 1
      },
      {
        "seq": 6332,
        "kind": "launch",
        "at": 1796328272545,
        "plannedAtMs": 566546,
        "actualStartMs": 734716,
        "running": 2
      },
      {
        "seq": 6333,
        "kind": "yield-start",
        "at": 1796328272545,
        "running": 2
      },
      {
        "seq": 6334,
        "kind": "yield-end",
        "at": 1796328273023,
        "running": 1
      },
      {
        "seq": 6335,
        "kind": "launch",
        "at": 1796328273072,
        "plannedAtMs": 566752,
        "actualStartMs": 735243,
        "running": 2
      },
      {
        "seq": 6336,
        "kind": "yield-start",
        "at": 1796328273072,
        "running": 2
      },
      {
        "seq": 6337,
        "kind": "tick",
        "at": 1796328273449,
        "dueAt": 1796328273497,
        "lastApiAt": 1796328254663,
        "ageMs": 18786,
        "lastTick": 1796328272497
      },
      {
        "seq": 6338,
        "kind": "yield-end",
        "at": 1796328273545,
        "running": 1
      },
      {
        "seq": 6339,
        "kind": "launch",
        "at": 1796328273594,
        "plannedAtMs": 566768,
        "actualStartMs": 735765,
        "running": 2
      },
      {
        "seq": 6340,
        "kind": "yield-start",
        "at": 1796328273594,
        "running": 2
      },
      {
        "seq": 6341,
        "kind": "yield-end",
        "at": 1796328274061,
        "running": 1
      },
      {
        "seq": 6342,
        "kind": "launch",
        "at": 1796328274109,
        "plannedAtMs": 567008,
        "actualStartMs": 736280,
        "running": 2
      },
      {
        "seq": 6343,
        "kind": "yield-start",
        "at": 1796328274109,
        "running": 2
      },
      {
        "seq": 6344,
        "kind": "tick",
        "at": 1796328274474,
        "dueAt": 1796328274545,
        "lastApiAt": 1796328254663,
        "ageMs": 19811,
        "lastTick": 1796328273545
      },
      {
        "seq": 6345,
        "kind": "poll-start",
        "at": 1796328274807,
        "dueAt": 1796328274422,
        "lastApiAt": 1796328254663,
        "ageMs": 20144,
        "counter": 57
      },
      {
        "seq": 6346,
        "kind": "poll-end",
        "at": 1796328274807,
        "dueAt": 1796328274422,
        "lastApiAt": 1796328254663,
        "ageMs": 20144,
        "counter": 57
      },
      {
        "seq": 6347,
        "kind": "yield-end",
        "at": 1796328274856,
        "running": 1
      },
      {
        "seq": 6348,
        "kind": "launch",
        "at": 1796328274920,
        "plannedAtMs": 567010,
        "actualStartMs": 737091,
        "running": 2
      },
      {
        "seq": 6349,
        "kind": "yield-start",
        "at": 1796328274920,
        "running": 2
      },
      {
        "seq": 6350,
        "kind": "yield-end",
        "at": 1796328275396,
        "running": 1
      },
      {
        "seq": 6351,
        "kind": "launch",
        "at": 1796328275442,
        "plannedAtMs": 567014,
        "actualStartMs": 737613,
        "running": 2
      },
      {
        "seq": 6352,
        "kind": "yield-start",
        "at": 1796328275442,
        "running": 2
      },
      {
        "seq": 6353,
        "kind": "tick",
        "at": 1796328275810,
        "dueAt": 1796328275564,
        "lastApiAt": 1796328274807,
        "ageMs": 1003,
        "lastTick": 1796328274564
      },
      {
        "seq": 6354,
        "kind": "yield-end",
        "at": 1796328275899,
        "running": 1
      },
      {
        "seq": 6355,
        "kind": "launch",
        "at": 1796328275947,
        "plannedAtMs": 567359,
        "actualStartMs": 738118,
        "running": 2
      },
      {
        "seq": 6356,
        "kind": "yield-start",
        "at": 1796328275947,
        "running": 2
      },
      {
        "seq": 6357,
        "kind": "yield-end",
        "at": 1796328276407,
        "running": 1
      },
      {
        "seq": 6358,
        "kind": "launch",
        "at": 1796328276453,
        "plannedAtMs": 567876,
        "actualStartMs": 738624,
        "running": 2
      },
      {
        "seq": 6359,
        "kind": "yield-start",
        "at": 1796328276453,
        "running": 2
      },
      {
        "seq": 6360,
        "kind": "yield-end",
        "at": 1796328276807,
        "running": 1
      },
      {
        "seq": 6361,
        "kind": "launch",
        "at": 1796328276851,
        "plannedAtMs": 567953,
        "actualStartMs": 739022,
        "running": 2
      },
      {
        "seq": 6362,
        "kind": "yield-start",
        "at": 1796328276851,
        "running": 2
      },
      {
        "seq": 6363,
        "kind": "tick",
        "at": 1796328277183,
        "dueAt": 1796328276899,
        "lastApiAt": 1796328274807,
        "ageMs": 2376,
        "lastTick": 1796328275899
      },
      {
        "seq": 6364,
        "kind": "yield-end",
        "at": 1796328277263,
        "running": 1
      },
      {
        "seq": 6365,
        "kind": "launch",
        "at": 1796328277306,
        "plannedAtMs": 568052,
        "actualStartMs": 739477,
        "running": 2
      },
      {
        "seq": 6366,
        "kind": "yield-start",
        "at": 1796328277306,
        "running": 2
      },
      {
        "seq": 6367,
        "kind": "yield-end",
        "at": 1796328277753,
        "running": 1
      },
      {
        "seq": 6368,
        "kind": "launch",
        "at": 1796328277800,
        "plannedAtMs": 568368,
        "actualStartMs": 739971,
        "running": 2
      },
      {
        "seq": 6369,
        "kind": "yield-start",
        "at": 1796328277800,
        "running": 2
      },
      {
        "seq": 6370,
        "kind": "tick",
        "at": 1796328278193,
        "dueAt": 1796328278263,
        "lastApiAt": 1796328274807,
        "ageMs": 3386,
        "lastTick": 1796328277263
      },
      {
        "seq": 6371,
        "kind": "yield-end",
        "at": 1796328278285,
        "running": 1
      },
      {
        "seq": 6372,
        "kind": "launch",
        "at": 1796328278334,
        "plannedAtMs": 568850,
        "actualStartMs": 740505,
        "running": 2
      },
      {
        "seq": 6373,
        "kind": "yield-start",
        "at": 1796328278334,
        "running": 2
      },
      {
        "seq": 6374,
        "kind": "yield-end",
        "at": 1796328278819,
        "running": 1
      },
      {
        "seq": 6375,
        "kind": "launch",
        "at": 1796328278887,
        "plannedAtMs": 568859,
        "actualStartMs": 741058,
        "running": 2
      },
      {
        "seq": 6376,
        "kind": "yield-start",
        "at": 1796328278887,
        "running": 2
      },
      {
        "seq": 6377,
        "kind": "tick",
        "at": 1796328279280,
        "dueAt": 1796328279285,
        "lastApiAt": 1796328274807,
        "ageMs": 4473,
        "lastTick": 1796328278285
      },
      {
        "seq": 6378,
        "kind": "yield-end",
        "at": 1796328279370,
        "running": 1
      },
      {
        "seq": 6379,
        "kind": "launch",
        "at": 1796328279417,
        "plannedAtMs": 569065,
        "actualStartMs": 741588,
        "running": 2
      },
      {
        "seq": 6380,
        "kind": "yield-start",
        "at": 1796328279417,
        "running": 2
      },
      {
        "seq": 6381,
        "kind": "yield-end",
        "at": 1796328279885,
        "running": 1
      },
      {
        "seq": 6382,
        "kind": "launch",
        "at": 1796328279935,
        "plannedAtMs": 569308,
        "actualStartMs": 742106,
        "running": 2
      },
      {
        "seq": 6383,
        "kind": "yield-start",
        "at": 1796328279935,
        "running": 2
      },
      {
        "seq": 6384,
        "kind": "tick",
        "at": 1796328280309,
        "dueAt": 1796328280370,
        "lastApiAt": 1796328274807,
        "ageMs": 5502,
        "lastTick": 1796328279370
      },
      {
        "seq": 6385,
        "kind": "yield-end",
        "at": 1796328280401,
        "running": 1
      },
      {
        "seq": 6386,
        "kind": "launch",
        "at": 1796328280450,
        "plannedAtMs": 569395,
        "actualStartMs": 742621,
        "running": 2
      },
      {
        "seq": 6387,
        "kind": "yield-start",
        "at": 1796328280450,
        "running": 2
      },
      {
        "seq": 6388,
        "kind": "yield-end",
        "at": 1796328280927,
        "running": 1
      },
      {
        "seq": 6389,
        "kind": "launch",
        "at": 1796328280975,
        "plannedAtMs": 569688,
        "actualStartMs": 743146,
        "running": 2
      },
      {
        "seq": 6390,
        "kind": "yield-start",
        "at": 1796328280975,
        "running": 2
      },
      {
        "seq": 6391,
        "kind": "tick",
        "at": 1796328281357,
        "dueAt": 1796328281401,
        "lastApiAt": 1796328274807,
        "ageMs": 6550,
        "lastTick": 1796328280401
      },
      {
        "seq": 6392,
        "kind": "yield-end",
        "at": 1796328281449,
        "running": 1
      },
      {
        "seq": 6393,
        "kind": "launch",
        "at": 1796328281498,
        "plannedAtMs": 569696,
        "actualStartMs": 743669,
        "running": 2
      },
      {
        "seq": 6394,
        "kind": "yield-start",
        "at": 1796328281498,
        "running": 2
      },
      {
        "seq": 6395,
        "kind": "yield-end",
        "at": 1796328281969,
        "running": 1
      },
      {
        "seq": 6396,
        "kind": "launch",
        "at": 1796328282019,
        "plannedAtMs": 569823,
        "actualStartMs": 744190,
        "running": 2
      },
      {
        "seq": 6397,
        "kind": "yield-start",
        "at": 1796328282019,
        "running": 2
      },
      {
        "seq": 6398,
        "kind": "tick",
        "at": 1796328282396,
        "dueAt": 1796328282449,
        "lastApiAt": 1796328274807,
        "ageMs": 7589,
        "lastTick": 1796328281449
      },
      {
        "seq": 6399,
        "kind": "yield-end",
        "at": 1796328282487,
        "running": 1
      },
      {
        "seq": 6400,
        "kind": "launch",
        "at": 1796328282555,
        "plannedAtMs": 570015,
        "actualStartMs": 744726,
        "running": 2
      },
      {
        "seq": 6401,
        "kind": "yield-start",
        "at": 1796328282555,
        "running": 2
      },
      {
        "seq": 6402,
        "kind": "yield-end",
        "at": 1796328283046,
        "running": 1
      },
      {
        "seq": 6403,
        "kind": "launch",
        "at": 1796328283094,
        "plannedAtMs": 570467,
        "actualStartMs": 745265,
        "running": 2
      },
      {
        "seq": 6404,
        "kind": "yield-start",
        "at": 1796328283094,
        "running": 2
      },
      {
        "seq": 6405,
        "kind": "tick",
        "at": 1796328283481,
        "dueAt": 1796328283487,
        "lastApiAt": 1796328274807,
        "ageMs": 8674,
        "lastTick": 1796328282487
      },
      {
        "seq": 6406,
        "kind": "yield-end",
        "at": 1796328283583,
        "running": 1
      },
      {
        "seq": 6407,
        "kind": "launch",
        "at": 1796328283638,
        "plannedAtMs": 570539,
        "actualStartMs": 745809,
        "running": 2
      },
      {
        "seq": 6408,
        "kind": "yield-start",
        "at": 1796328283638,
        "running": 2
      },
      {
        "seq": 6409,
        "kind": "yield-end",
        "at": 1796328284143,
        "running": 1
      },
      {
        "seq": 6410,
        "kind": "launch",
        "at": 1796328284196,
        "plannedAtMs": 570548,
        "actualStartMs": 746367,
        "running": 2
      },
      {
        "seq": 6411,
        "kind": "yield-start",
        "at": 1796328284196,
        "running": 2
      },
      {
        "seq": 6412,
        "kind": "tick",
        "at": 1796328284600,
        "dueAt": 1796328284583,
        "lastApiAt": 1796328274807,
        "ageMs": 9793,
        "lastTick": 1796328283583
      },
      {
        "seq": 6413,
        "kind": "yield-end",
        "at": 1796328284693,
        "running": 1
      },
      {
        "seq": 6414,
        "kind": "launch",
        "at": 1796328284739,
        "plannedAtMs": 570779,
        "actualStartMs": 746910,
        "running": 2
      },
      {
        "seq": 6415,
        "kind": "yield-start",
        "at": 1796328284739,
        "running": 2
      },
      {
        "seq": 6416,
        "kind": "yield-end",
        "at": 1796328285208,
        "running": 1
      },
      {
        "seq": 6417,
        "kind": "launch",
        "at": 1796328285254,
        "plannedAtMs": 571213,
        "actualStartMs": 747425,
        "running": 2
      },
      {
        "seq": 6418,
        "kind": "yield-start",
        "at": 1796328285255,
        "running": 2
      },
      {
        "seq": 6419,
        "kind": "tick",
        "at": 1796328285630,
        "dueAt": 1796328285692,
        "lastApiAt": 1796328274807,
        "ageMs": 10823,
        "lastTick": 1796328284692
      },
      {
        "seq": 6420,
        "kind": "yield-end",
        "at": 1796328285724,
        "running": 1
      },
      {
        "seq": 6421,
        "kind": "launch",
        "at": 1796328285771,
        "plannedAtMs": 572255,
        "actualStartMs": 747942,
        "running": 2
      },
      {
        "seq": 6422,
        "kind": "yield-start",
        "at": 1796328285771,
        "running": 2
      },
      {
        "seq": 6423,
        "kind": "yield-end",
        "at": 1796328286240,
        "running": 1
      },
      {
        "seq": 6424,
        "kind": "launch",
        "at": 1796328286309,
        "plannedAtMs": 572291,
        "actualStartMs": 748480,
        "running": 2
      },
      {
        "seq": 6425,
        "kind": "yield-start",
        "at": 1796328286309,
        "running": 2
      },
      {
        "seq": 6426,
        "kind": "tick",
        "at": 1796328286699,
        "dueAt": 1796328286724,
        "lastApiAt": 1796328274807,
        "ageMs": 11892,
        "lastTick": 1796328285724
      },
      {
        "seq": 6427,
        "kind": "yield-end",
        "at": 1796328286792,
        "running": 1
      },
      {
        "seq": 6428,
        "kind": "launch",
        "at": 1796328286840,
        "plannedAtMs": 572417,
        "actualStartMs": 749011,
        "running": 2
      },
      {
        "seq": 6429,
        "kind": "yield-start",
        "at": 1796328286840,
        "running": 2
      },
      {
        "seq": 6430,
        "kind": "yield-end",
        "at": 1796328287338,
        "running": 1
      },
      {
        "seq": 6431,
        "kind": "launch",
        "at": 1796328287387,
        "plannedAtMs": 572577,
        "actualStartMs": 749558,
        "running": 2
      },
      {
        "seq": 6432,
        "kind": "yield-start",
        "at": 1796328287387,
        "running": 2
      },
      {
        "seq": 6433,
        "kind": "tick",
        "at": 1796328287777,
        "dueAt": 1796328287792,
        "lastApiAt": 1796328274807,
        "ageMs": 12970,
        "lastTick": 1796328286792
      },
      {
        "seq": 6434,
        "kind": "yield-end",
        "at": 1796328287871,
        "running": 1
      },
      {
        "seq": 6435,
        "kind": "launch",
        "at": 1796328287921,
        "plannedAtMs": 572851,
        "actualStartMs": 750092,
        "running": 2
      },
      {
        "seq": 6436,
        "kind": "yield-start",
        "at": 1796328287921,
        "running": 2
      },
      {
        "seq": 6437,
        "kind": "yield-end",
        "at": 1796328288396,
        "running": 1
      },
      {
        "seq": 6438,
        "kind": "launch",
        "at": 1796328288444,
        "plannedAtMs": 573693,
        "actualStartMs": 750615,
        "running": 2
      },
      {
        "seq": 6439,
        "kind": "yield-start",
        "at": 1796328288444,
        "running": 2
      },
      {
        "seq": 6440,
        "kind": "tick",
        "at": 1796328288824,
        "dueAt": 1796328288871,
        "lastApiAt": 1796328274807,
        "ageMs": 14017,
        "lastTick": 1796328287871
      },
      {
        "seq": 6441,
        "kind": "yield-end",
        "at": 1796328288918,
        "running": 1
      },
      {
        "seq": 6442,
        "kind": "launch",
        "at": 1796328288967,
        "plannedAtMs": 574642,
        "actualStartMs": 751138,
        "running": 2
      },
      {
        "seq": 6443,
        "kind": "yield-start",
        "at": 1796328288967,
        "running": 2
      },
      {
        "seq": 6444,
        "kind": "yield-end",
        "at": 1796328289435,
        "running": 1
      },
      {
        "seq": 6445,
        "kind": "launch",
        "at": 1796328289484,
        "plannedAtMs": 575360,
        "actualStartMs": 751655,
        "running": 2
      },
      {
        "seq": 6446,
        "kind": "yield-start",
        "at": 1796328289484,
        "running": 2
      },
      {
        "seq": 6447,
        "kind": "tick",
        "at": 1796328289856,
        "dueAt": 1796328289918,
        "lastApiAt": 1796328274807,
        "ageMs": 15049,
        "lastTick": 1796328288918
      },
      {
        "seq": 6448,
        "kind": "yield-end",
        "at": 1796328289949,
        "running": 1
      },
      {
        "seq": 6449,
        "kind": "launch",
        "at": 1796328290000,
        "plannedAtMs": 575561,
        "actualStartMs": 752171,
        "running": 2
      },
      {
        "seq": 6450,
        "kind": "yield-start",
        "at": 1796328290000,
        "running": 2
      },
      {
        "seq": 6451,
        "kind": "yield-end",
        "at": 1796328290467,
        "running": 1
      },
      {
        "seq": 6452,
        "kind": "launch",
        "at": 1796328290532,
        "plannedAtMs": 576025,
        "actualStartMs": 752703,
        "running": 2
      },
      {
        "seq": 6453,
        "kind": "yield-start",
        "at": 1796328290532,
        "running": 2
      },
      {
        "seq": 6454,
        "kind": "tick",
        "at": 1796328290918,
        "dueAt": 1796328290948,
        "lastApiAt": 1796328274807,
        "ageMs": 16111,
        "lastTick": 1796328289948
      },
      {
        "seq": 6455,
        "kind": "yield-end",
        "at": 1796328291012,
        "running": 1
      },
      {
        "seq": 6456,
        "kind": "launch",
        "at": 1796328291059,
        "plannedAtMs": 576622,
        "actualStartMs": 753230,
        "running": 2
      },
      {
        "seq": 6457,
        "kind": "yield-start",
        "at": 1796328291059,
        "running": 2
      },
      {
        "seq": 6458,
        "kind": "yield-end",
        "at": 1796328291720,
        "running": 1
      },
      {
        "seq": 6459,
        "kind": "launch",
        "at": 1796328291782,
        "plannedAtMs": 577238,
        "actualStartMs": 753953,
        "running": 2
      },
      {
        "seq": 6460,
        "kind": "yield-start",
        "at": 1796328291782,
        "running": 2
      },
      {
        "seq": 6461,
        "kind": "tick",
        "at": 1796328292265,
        "dueAt": 1796328292012,
        "lastApiAt": 1796328274807,
        "ageMs": 17458,
        "lastTick": 1796328291012
      },
      {
        "seq": 6462,
        "kind": "yield-end",
        "at": 1796328292378,
        "running": 1
      },
      {
        "seq": 6463,
        "kind": "launch",
        "at": 1796328292429,
        "plannedAtMs": 577387,
        "actualStartMs": 754600,
        "running": 2
      },
      {
        "seq": 6464,
        "kind": "yield-start",
        "at": 1796328292429,
        "running": 2
      },
      {
        "seq": 6465,
        "kind": "yield-end",
        "at": 1796328292904,
        "running": 1
      },
      {
        "seq": 6466,
        "kind": "launch",
        "at": 1796328292951,
        "plannedAtMs": 577904,
        "actualStartMs": 755122,
        "running": 2
      },
      {
        "seq": 6467,
        "kind": "yield-start",
        "at": 1796328292951,
        "running": 2
      },
      {
        "seq": 6468,
        "kind": "tick",
        "at": 1796328293329,
        "dueAt": 1796328293378,
        "lastApiAt": 1796328274807,
        "ageMs": 18522,
        "lastTick": 1796328292378
      },
      {
        "seq": 6469,
        "kind": "yield-end",
        "at": 1796328293422,
        "running": 1
      },
      {
        "seq": 6470,
        "kind": "launch",
        "at": 1796328293472,
        "plannedAtMs": 578857,
        "actualStartMs": 755643,
        "running": 2
      },
      {
        "seq": 6471,
        "kind": "yield-start",
        "at": 1796328293472,
        "running": 2
      },
      {
        "seq": 6472,
        "kind": "yield-end",
        "at": 1796328293937,
        "running": 1
      },
      {
        "seq": 6473,
        "kind": "launch",
        "at": 1796328293986,
        "plannedAtMs": 579162,
        "actualStartMs": 756157,
        "running": 2
      },
      {
        "seq": 6474,
        "kind": "yield-start",
        "at": 1796328293986,
        "running": 2
      },
      {
        "seq": 6475,
        "kind": "tick",
        "at": 1796328294384,
        "dueAt": 1796328294422,
        "lastApiAt": 1796328274807,
        "ageMs": 19577,
        "lastTick": 1796328293422
      },
      {
        "seq": 6476,
        "kind": "yield-end",
        "at": 1796328294478,
        "running": 1
      },
      {
        "seq": 6477,
        "kind": "launch",
        "at": 1796328294543,
        "plannedAtMs": 579870,
        "actualStartMs": 756714,
        "running": 2
      },
      {
        "seq": 6478,
        "kind": "yield-start",
        "at": 1796328294543,
        "running": 2
      },
      {
        "seq": 6479,
        "kind": "yield-end",
        "at": 1796328295028,
        "running": 1
      },
      {
        "seq": 6480,
        "kind": "launch",
        "at": 1796328295077,
        "plannedAtMs": 580015,
        "actualStartMs": 757248,
        "running": 2
      },
      {
        "seq": 6481,
        "kind": "yield-start",
        "at": 1796328295077,
        "running": 2
      },
      {
        "seq": 6482,
        "kind": "tick",
        "at": 1796328295454,
        "dueAt": 1796328295477,
        "lastApiAt": 1796328274807,
        "ageMs": 20647,
        "lastTick": 1796328294477
      },
      {
        "seq": 6483,
        "kind": "poll-start",
        "at": 1796328295788,
        "dueAt": 1796328294564,
        "lastApiAt": 1796328274807,
        "ageMs": 20981,
        "counter": 58
      },
      {
        "seq": 6484,
        "kind": "poll-end",
        "at": 1796328295789,
        "dueAt": 1796328294564,
        "lastApiAt": 1796328274807,
        "ageMs": 20982,
        "counter": 58
      },
      {
        "seq": 6485,
        "kind": "yield-end",
        "at": 1796328295838,
        "running": 1
      },
      {
        "seq": 6486,
        "kind": "launch",
        "at": 1796328295888,
        "plannedAtMs": 580227,
        "actualStartMs": 758059,
        "running": 2
      },
      {
        "seq": 6487,
        "kind": "yield-start",
        "at": 1796328295888,
        "running": 2
      },
      {
        "seq": 6488,
        "kind": "yield-end",
        "at": 1796328296358,
        "running": 1
      },
      {
        "seq": 6489,
        "kind": "launch",
        "at": 1796328296409,
        "plannedAtMs": 581372,
        "actualStartMs": 758580,
        "running": 2
      },
      {
        "seq": 6490,
        "kind": "yield-start",
        "at": 1796328296409,
        "running": 2
      },
      {
        "seq": 6491,
        "kind": "tick",
        "at": 1796328296793,
        "dueAt": 1796328296546,
        "lastApiAt": 1796328295789,
        "ageMs": 1004,
        "lastTick": 1796328295546
      },
      {
        "seq": 6492,
        "kind": "yield-end",
        "at": 1796328296885,
        "running": 1
      },
      {
        "seq": 6493,
        "kind": "launch",
        "at": 1796328296934,
        "plannedAtMs": 582035,
        "actualStartMs": 759105,
        "running": 2
      },
      {
        "seq": 6494,
        "kind": "yield-start",
        "at": 1796328296934,
        "running": 2
      },
      {
        "seq": 6495,
        "kind": "yield-end",
        "at": 1796328297407,
        "running": 1
      },
      {
        "seq": 6496,
        "kind": "launch",
        "at": 1796328297460,
        "plannedAtMs": 582696,
        "actualStartMs": 759631,
        "running": 2
      },
      {
        "seq": 6497,
        "kind": "yield-start",
        "at": 1796328297460,
        "running": 2
      },
      {
        "seq": 6498,
        "kind": "tick",
        "at": 1796328297862,
        "dueAt": 1796328297885,
        "lastApiAt": 1796328295789,
        "ageMs": 2073,
        "lastTick": 1796328296885
      },
      {
        "seq": 6499,
        "kind": "yield-end",
        "at": 1796328297954,
        "running": 1
      },
      {
        "seq": 6500,
        "kind": "launch",
        "at": 1796328298002,
        "plannedAtMs": 583696,
        "actualStartMs": 760173,
        "running": 2
      },
      {
        "seq": 6501,
        "kind": "yield-start",
        "at": 1796328298002,
        "running": 2
      },
      {
        "seq": 6502,
        "kind": "yield-end",
        "at": 1796328298474,
        "running": 1
      },
      {
        "seq": 6503,
        "kind": "launch",
        "at": 1796328298540,
        "plannedAtMs": 583832,
        "actualStartMs": 760711,
        "running": 2
      },
      {
        "seq": 6504,
        "kind": "yield-start",
        "at": 1796328298540,
        "running": 2
      },
      {
        "seq": 6505,
        "kind": "tick",
        "at": 1796328298964,
        "dueAt": 1796328298954,
        "lastApiAt": 1796328295789,
        "ageMs": 3175,
        "lastTick": 1796328297954
      },
      {
        "seq": 6506,
        "kind": "yield-end",
        "at": 1796328299057,
        "running": 1
      },
      {
        "seq": 6507,
        "kind": "launch",
        "at": 1796328299111,
        "plannedAtMs": 583910,
        "actualStartMs": 761282,
        "running": 2
      },
      {
        "seq": 6508,
        "kind": "yield-start",
        "at": 1796328299111,
        "running": 2
      },
      {
        "seq": 6509,
        "kind": "yield-end",
        "at": 1796328299588,
        "running": 1
      },
      {
        "seq": 6510,
        "kind": "launch",
        "at": 1796328299638,
        "plannedAtMs": 584971,
        "actualStartMs": 761809,
        "running": 2
      },
      {
        "seq": 6511,
        "kind": "yield-start",
        "at": 1796328299638,
        "running": 2
      },
      {
        "seq": 6512,
        "kind": "tick",
        "at": 1796328300047,
        "dueAt": 1796328300057,
        "lastApiAt": 1796328295789,
        "ageMs": 4258,
        "lastTick": 1796328299057
      },
      {
        "seq": 6513,
        "kind": "yield-end",
        "at": 1796328300142,
        "running": 1
      },
      {
        "seq": 6514,
        "kind": "launch",
        "at": 1796328300191,
        "plannedAtMs": 585389,
        "actualStartMs": 762362,
        "running": 2
      },
      {
        "seq": 6515,
        "kind": "yield-start",
        "at": 1796328300191,
        "running": 2
      },
      {
        "seq": 6516,
        "kind": "yield-end",
        "at": 1796328300699,
        "running": 1
      },
      {
        "seq": 6517,
        "kind": "launch",
        "at": 1796328300747,
        "plannedAtMs": 585679,
        "actualStartMs": 762918,
        "running": 2
      },
      {
        "seq": 6518,
        "kind": "yield-start",
        "at": 1796328300747,
        "running": 2
      },
      {
        "seq": 6519,
        "kind": "tick",
        "at": 1796328301124,
        "dueAt": 1796328301142,
        "lastApiAt": 1796328295789,
        "ageMs": 5335,
        "lastTick": 1796328300142
      },
      {
        "seq": 6520,
        "kind": "yield-end",
        "at": 1796328301223,
        "running": 1
      },
      {
        "seq": 6521,
        "kind": "launch",
        "at": 1796328301270,
        "plannedAtMs": 586261,
        "actualStartMs": 763441,
        "running": 2
      },
      {
        "seq": 6522,
        "kind": "yield-start",
        "at": 1796328301270,
        "running": 2
      },
      {
        "seq": 6523,
        "kind": "yield-end",
        "at": 1796328301709,
        "running": 1
      },
      {
        "seq": 6524,
        "kind": "launch",
        "at": 1796328301772,
        "plannedAtMs": 587881,
        "actualStartMs": 763943,
        "running": 2
      },
      {
        "seq": 6525,
        "kind": "yield-start",
        "at": 1796328301772,
        "running": 2
      },
      {
        "seq": 6526,
        "kind": "tick",
        "at": 1796328302126,
        "dueAt": 1796328302223,
        "lastApiAt": 1796328295789,
        "ageMs": 6337,
        "lastTick": 1796328301223
      },
      {
        "seq": 6527,
        "kind": "yield-end",
        "at": 1796328302211,
        "running": 1
      },
      {
        "seq": 6528,
        "kind": "launch",
        "at": 1796328302253,
        "plannedAtMs": 588024,
        "actualStartMs": 764424,
        "running": 2
      },
      {
        "seq": 6529,
        "kind": "yield-start",
        "at": 1796328302253,
        "running": 2
      },
      {
        "seq": 6530,
        "kind": "yield-end",
        "at": 1796328302720,
        "running": 1
      },
      {
        "seq": 6531,
        "kind": "launch",
        "at": 1796328302768,
        "plannedAtMs": 588035,
        "actualStartMs": 764939,
        "running": 2
      },
      {
        "seq": 6532,
        "kind": "yield-start",
        "at": 1796328302768,
        "running": 2
      },
      {
        "seq": 6533,
        "kind": "tick",
        "at": 1796328303151,
        "dueAt": 1796328303211,
        "lastApiAt": 1796328295789,
        "ageMs": 7362,
        "lastTick": 1796328302211
      },
      {
        "seq": 6534,
        "kind": "yield-end",
        "at": 1796328303258,
        "running": 1
      },
      {
        "seq": 6535,
        "kind": "launch",
        "at": 1796328303329,
        "plannedAtMs": 591477,
        "actualStartMs": 765500,
        "running": 2
      },
      {
        "seq": 6536,
        "kind": "yield-start",
        "at": 1796328303329,
        "running": 2
      },
      {
        "seq": 6537,
        "kind": "yield-end",
        "at": 1796328303804,
        "running": 1
      },
      {
        "seq": 6538,
        "kind": "launch",
        "at": 1796328303856,
        "plannedAtMs": 594817,
        "actualStartMs": 766027,
        "running": 2
      },
      {
        "seq": 6539,
        "kind": "yield-start",
        "at": 1796328303856,
        "running": 2
      },
      {
        "seq": 6540,
        "kind": "tick",
        "at": 1796328304238,
        "dueAt": 1796328304258,
        "lastApiAt": 1796328295789,
        "ageMs": 8449,
        "lastTick": 1796328303258
      },
      {
        "seq": 6541,
        "kind": "yield-end",
        "at": 1796328304330,
        "running": 1
      },
      {
        "seq": 6542,
        "kind": "wave-start",
        "at": 1796328304476,
        "elapsedMs": 766647,
        "dueCount": 90,
        "running": 0
      },
      {
        "seq": 6543,
        "kind": "launch",
        "at": 1796328304476,
        "plannedAtMs": 537028,
        "actualStartMs": 766647,
        "running": 1
      },
      {
        "seq": 6544,
        "kind": "yield-start",
        "at": 1796328304476,
        "running": 1
      },
      {
        "seq": 6545,
        "kind": "yield-end",
        "at": 1796328304815,
        "running": 1
      },
      {
        "seq": 6546,
        "kind": "launch",
        "at": 1796328304866,
        "plannedAtMs": 537236,
        "actualStartMs": 767037,
        "running": 2
      },
      {
        "seq": 6547,
        "kind": "yield-start",
        "at": 1796328304866,
        "running": 2
      },
      {
        "seq": 6548,
        "kind": "tick",
        "at": 1796328305343,
        "dueAt": 1796328305330,
        "lastApiAt": 1796328295789,
        "ageMs": 9554,
        "lastTick": 1796328304330
      },
      {
        "seq": 6549,
        "kind": "yield-end",
        "at": 1796328305437,
        "running": 1
      },
      {
        "seq": 6550,
        "kind": "launch",
        "at": 1796328305502,
        "plannedAtMs": 537945,
        "actualStartMs": 767673,
        "running": 2
      },
      {
        "seq": 6551,
        "kind": "yield-start",
        "at": 1796328305502,
        "running": 2
      },
      {
        "seq": 6552,
        "kind": "yield-end",
        "at": 1796328305896,
        "running": 1
      },
      {
        "seq": 6553,
        "kind": "launch",
        "at": 1796328305945,
        "plannedAtMs": 538360,
        "actualStartMs": 768116,
        "running": 2
      },
      {
        "seq": 6554,
        "kind": "yield-start",
        "at": 1796328305945,
        "running": 2
      },
      {
        "seq": 6555,
        "kind": "yield-end",
        "at": 1796328306418,
        "running": 1
      },
      {
        "seq": 6556,
        "kind": "launch",
        "at": 1796328306467,
        "plannedAtMs": 538475,
        "actualStartMs": 768638,
        "running": 2
      },
      {
        "seq": 6557,
        "kind": "yield-start",
        "at": 1796328306467,
        "running": 2
      },
      {
        "seq": 6558,
        "kind": "tick",
        "at": 1796328306851,
        "dueAt": 1796328306436,
        "lastApiAt": 1796328295789,
        "ageMs": 11062,
        "lastTick": 1796328305436
      },
      {
        "seq": 6559,
        "kind": "yield-end",
        "at": 1796328306947,
        "running": 1
      },
      {
        "seq": 6560,
        "kind": "launch",
        "at": 1796328306998,
        "plannedAtMs": 540628,
        "actualStartMs": 769169,
        "running": 2
      },
      {
        "seq": 6561,
        "kind": "yield-start",
        "at": 1796328306999,
        "running": 2
      },
      {
        "seq": 6562,
        "kind": "yield-end",
        "at": 1796328307557,
        "running": 1
      },
      {
        "seq": 6563,
        "kind": "launch",
        "at": 1796328307615,
        "plannedAtMs": 541981,
        "actualStartMs": 769786,
        "running": 2
      },
      {
        "seq": 6564,
        "kind": "yield-start",
        "at": 1796328307615,
        "running": 2
      },
      {
        "seq": 6565,
        "kind": "tick",
        "at": 1796328308016,
        "dueAt": 1796328307947,
        "lastApiAt": 1796328295789,
        "ageMs": 12227,
        "lastTick": 1796328306947
      },
      {
        "seq": 6566,
        "kind": "yield-end",
        "at": 1796328308120,
        "running": 1
      },
      {
        "seq": 6567,
        "kind": "launch",
        "at": 1796328308170,
        "plannedAtMs": 542433,
        "actualStartMs": 770341,
        "running": 2
      },
      {
        "seq": 6568,
        "kind": "yield-start",
        "at": 1796328308170,
        "running": 2
      },
      {
        "seq": 6569,
        "kind": "yield-end",
        "at": 1796328308671,
        "running": 1
      },
      {
        "seq": 6570,
        "kind": "launch",
        "at": 1796328308733,
        "plannedAtMs": 542998,
        "actualStartMs": 770904,
        "running": 2
      },
      {
        "seq": 6571,
        "kind": "yield-start",
        "at": 1796328308734,
        "running": 2
      },
      {
        "seq": 6572,
        "kind": "tick",
        "at": 1796328309178,
        "dueAt": 1796328309120,
        "lastApiAt": 1796328295789,
        "ageMs": 13389,
        "lastTick": 1796328308120
      },
      {
        "seq": 6573,
        "kind": "yield-end",
        "at": 1796328309281,
        "running": 1
      },
      {
        "seq": 6574,
        "kind": "launch",
        "at": 1796328309331,
        "plannedAtMs": 543632,
        "actualStartMs": 771502,
        "running": 2
      },
      {
        "seq": 6575,
        "kind": "yield-start",
        "at": 1796328309331,
        "running": 2
      },
      {
        "seq": 6576,
        "kind": "yield-end",
        "at": 1796328309845,
        "running": 1
      },
      {
        "seq": 6577,
        "kind": "launch",
        "at": 1796328309893,
        "plannedAtMs": 543652,
        "actualStartMs": 772064,
        "running": 2
      },
      {
        "seq": 6578,
        "kind": "yield-start",
        "at": 1796328309893,
        "running": 2
      },
      {
        "seq": 6579,
        "kind": "tick",
        "at": 1796328310299,
        "dueAt": 1796328310281,
        "lastApiAt": 1796328295789,
        "ageMs": 14510,
        "lastTick": 1796328309281
      },
      {
        "seq": 6580,
        "kind": "yield-end",
        "at": 1796328310397,
        "running": 1
      },
      {
        "seq": 6581,
        "kind": "launch",
        "at": 1796328310447,
        "plannedAtMs": 544395,
        "actualStartMs": 772618,
        "running": 2
      },
      {
        "seq": 6582,
        "kind": "yield-start",
        "at": 1796328310447,
        "running": 2
      },
      {
        "seq": 6583,
        "kind": "yield-end",
        "at": 1796328310926,
        "running": 1
      },
      {
        "seq": 6584,
        "kind": "launch",
        "at": 1796328310973,
        "plannedAtMs": 545111,
        "actualStartMs": 773144,
        "running": 2
      },
      {
        "seq": 6585,
        "kind": "yield-start",
        "at": 1796328310973,
        "running": 2
      },
      {
        "seq": 6586,
        "kind": "tick",
        "at": 1796328311353,
        "dueAt": 1796328311397,
        "lastApiAt": 1796328295789,
        "ageMs": 15564,
        "lastTick": 1796328310397
      },
      {
        "seq": 6587,
        "kind": "yield-end",
        "at": 1796328311446,
        "running": 1
      },
      {
        "seq": 6588,
        "kind": "launch",
        "at": 1796328311513,
        "plannedAtMs": 545506,
        "actualStartMs": 773684,
        "running": 2
      },
      {
        "seq": 6589,
        "kind": "yield-start",
        "at": 1796328311513,
        "running": 2
      },
      {
        "seq": 6590,
        "kind": "yield-end",
        "at": 1796328312005,
        "running": 1
      },
      {
        "seq": 6591,
        "kind": "launch",
        "at": 1796328312057,
        "plannedAtMs": 545722,
        "actualStartMs": 774228,
        "running": 2
      },
      {
        "seq": 6592,
        "kind": "yield-start",
        "at": 1796328312057,
        "running": 2
      },
      {
        "seq": 6593,
        "kind": "tick",
        "at": 1796328312451,
        "dueAt": 1796328312446,
        "lastApiAt": 1796328295789,
        "ageMs": 16662,
        "lastTick": 1796328311446
      },
      {
        "seq": 6594,
        "kind": "yield-end",
        "at": 1796328312563,
        "running": 1
      },
      {
        "seq": 6595,
        "kind": "launch",
        "at": 1796328312614,
        "plannedAtMs": 546005,
        "actualStartMs": 774785,
        "running": 2
      },
      {
        "seq": 6596,
        "kind": "yield-start",
        "at": 1796328312614,
        "running": 2
      },
      {
        "seq": 6597,
        "kind": "yield-end",
        "at": 1796328313092,
        "running": 1
      },
      {
        "seq": 6598,
        "kind": "launch",
        "at": 1796328313141,
        "plannedAtMs": 546239,
        "actualStartMs": 775312,
        "running": 2
      },
      {
        "seq": 6599,
        "kind": "yield-start",
        "at": 1796328313141,
        "running": 2
      },
      {
        "seq": 6600,
        "kind": "tick",
        "at": 1796328313516,
        "dueAt": 1796328313563,
        "lastApiAt": 1796328295789,
        "ageMs": 17727,
        "lastTick": 1796328312563
      },
      {
        "seq": 6601,
        "kind": "yield-end",
        "at": 1796328313627,
        "running": 1
      },
      {
        "seq": 6602,
        "kind": "launch",
        "at": 1796328313674,
        "plannedAtMs": 546461,
        "actualStartMs": 775845,
        "running": 2
      },
      {
        "seq": 6603,
        "kind": "yield-start",
        "at": 1796328313674,
        "running": 2
      },
      {
        "seq": 6604,
        "kind": "yield-end",
        "at": 1796328314146,
        "running": 1
      },
      {
        "seq": 6605,
        "kind": "launch",
        "at": 1796328314194,
        "plannedAtMs": 547100,
        "actualStartMs": 776365,
        "running": 2
      },
      {
        "seq": 6606,
        "kind": "yield-start",
        "at": 1796328314194,
        "running": 2
      },
      {
        "seq": 6607,
        "kind": "tick",
        "at": 1796328314594,
        "dueAt": 1796328314627,
        "lastApiAt": 1796328295789,
        "ageMs": 18805,
        "lastTick": 1796328313627
      },
      {
        "seq": 6608,
        "kind": "yield-end",
        "at": 1796328314687,
        "running": 1
      },
      {
        "seq": 6609,
        "kind": "launch",
        "at": 1796328314734,
        "plannedAtMs": 548258,
        "actualStartMs": 776905,
        "running": 2
      },
      {
        "seq": 6610,
        "kind": "yield-start",
        "at": 1796328314734,
        "running": 2
      },
      {
        "seq": 6611,
        "kind": "yield-end",
        "at": 1796328315199,
        "running": 1
      },
      {
        "seq": 6612,
        "kind": "launch",
        "at": 1796328315247,
        "plannedAtMs": 548278,
        "actualStartMs": 777418,
        "running": 2
      },
      {
        "seq": 6613,
        "kind": "yield-start",
        "at": 1796328315247,
        "running": 2
      },
      {
        "seq": 6614,
        "kind": "tick",
        "at": 1796328315732,
        "dueAt": 1796328315686,
        "lastApiAt": 1796328295789,
        "ageMs": 19943,
        "lastTick": 1796328314686
      },
      {
        "seq": 6615,
        "kind": "poll-start",
        "at": 1796328316069,
        "dueAt": 1796328315546,
        "lastApiAt": 1796328295789,
        "ageMs": 20280,
        "counter": 59
      },
      {
        "seq": 6616,
        "kind": "poll-end",
        "at": 1796328316069,
        "dueAt": 1796328315546,
        "lastApiAt": 1796328295789,
        "ageMs": 20280,
        "counter": 59
      },
      {
        "seq": 6617,
        "kind": "yield-end",
        "at": 1796328316119,
        "running": 1
      },
      {
        "seq": 6618,
        "kind": "launch",
        "at": 1796328316185,
        "plannedAtMs": 549521,
        "actualStartMs": 778356,
        "running": 2
      },
      {
        "seq": 6619,
        "kind": "yield-start",
        "at": 1796328316185,
        "running": 2
      },
      {
        "seq": 6620,
        "kind": "yield-end",
        "at": 1796328316681,
        "running": 1
      },
      {
        "seq": 6621,
        "kind": "launch",
        "at": 1796328316732,
        "plannedAtMs": 549736,
        "actualStartMs": 778903,
        "running": 2
      },
      {
        "seq": 6622,
        "kind": "yield-start",
        "at": 1796328316733,
        "running": 2
      },
      {
        "seq": 6623,
        "kind": "tick",
        "at": 1796328317112,
        "dueAt": 1796328316824,
        "lastApiAt": 1796328316069,
        "ageMs": 1043,
        "lastTick": 1796328315824
      },
      {
        "seq": 6624,
        "kind": "yield-end",
        "at": 1796328317204,
        "running": 1
      },
      {
        "seq": 6625,
        "kind": "launch",
        "at": 1796328317252,
        "plannedAtMs": 550066,
        "actualStartMs": 779423,
        "running": 2
      },
      {
        "seq": 6626,
        "kind": "yield-start",
        "at": 1796328317252,
        "running": 2
      },
      {
        "seq": 6627,
        "kind": "yield-end",
        "at": 1796328317881,
        "running": 1
      },
      {
        "seq": 6628,
        "kind": "launch",
        "at": 1796328317957,
        "plannedAtMs": 550730,
        "actualStartMs": 780128,
        "running": 2
      },
      {
        "seq": 6629,
        "kind": "yield-start",
        "at": 1796328317957,
        "running": 2
      },
      {
        "seq": 6630,
        "kind": "tick",
        "at": 1796328318461,
        "dueAt": 1796328318204,
        "lastApiAt": 1796328316069,
        "ageMs": 2392,
        "lastTick": 1796328317204
      },
      {
        "seq": 6631,
        "kind": "yield-end",
        "at": 1796328318554,
        "running": 1
      },
      {
        "seq": 6632,
        "kind": "launch",
        "at": 1796328318603,
        "plannedAtMs": 550920,
        "actualStartMs": 780774,
        "running": 2
      },
      {
        "seq": 6633,
        "kind": "yield-start",
        "at": 1796328318603,
        "running": 2
      },
      {
        "seq": 6634,
        "kind": "yield-end",
        "at": 1796328319077,
        "running": 1
      },
      {
        "seq": 6635,
        "kind": "launch",
        "at": 1796328319125,
        "plannedAtMs": 551149,
        "actualStartMs": 781296,
        "running": 2
      },
      {
        "seq": 6636,
        "kind": "yield-start",
        "at": 1796328319125,
        "running": 2
      },
      {
        "seq": 6637,
        "kind": "tick",
        "at": 1796328319503,
        "dueAt": 1796328319554,
        "lastApiAt": 1796328316069,
        "ageMs": 3434,
        "lastTick": 1796328318554
      },
      {
        "seq": 6638,
        "kind": "yield-end",
        "at": 1796328319595,
        "running": 1
      },
      {
        "seq": 6639,
        "kind": "launch",
        "at": 1796328319644,
        "plannedAtMs": 551151,
        "actualStartMs": 781815,
        "running": 2
      },
      {
        "seq": 6640,
        "kind": "yield-start",
        "at": 1796328319644,
        "running": 2
      },
      {
        "seq": 6641,
        "kind": "yield-end",
        "at": 1796328320126,
        "running": 1
      },
      {
        "seq": 6642,
        "kind": "launch",
        "at": 1796328320175,
        "plannedAtMs": 551228,
        "actualStartMs": 782346,
        "running": 2
      },
      {
        "seq": 6643,
        "kind": "yield-start",
        "at": 1796328320175,
        "running": 2
      },
      {
        "seq": 6644,
        "kind": "tick",
        "at": 1796328320555,
        "dueAt": 1796328320595,
        "lastApiAt": 1796328316069,
        "ageMs": 4486,
        "lastTick": 1796328319595
      },
      {
        "seq": 6645,
        "kind": "yield-end",
        "at": 1796328320653,
        "running": 1
      },
      {
        "seq": 6646,
        "kind": "launch",
        "at": 1796328320701,
        "plannedAtMs": 551283,
        "actualStartMs": 782872,
        "running": 2
      },
      {
        "seq": 6647,
        "kind": "yield-start",
        "at": 1796328320701,
        "running": 2
      },
      {
        "seq": 6648,
        "kind": "yield-end",
        "at": 1796328321173,
        "running": 1
      },
      {
        "seq": 6649,
        "kind": "launch",
        "at": 1796328321220,
        "plannedAtMs": 551833,
        "actualStartMs": 783391,
        "running": 2
      },
      {
        "seq": 6650,
        "kind": "yield-start",
        "at": 1796328321220,
        "running": 2
      },
      {
        "seq": 6651,
        "kind": "tick",
        "at": 1796328321598,
        "dueAt": 1796328321653,
        "lastApiAt": 1796328316069,
        "ageMs": 5529,
        "lastTick": 1796328320653
      },
      {
        "seq": 6652,
        "kind": "yield-end",
        "at": 1796328321699,
        "running": 1
      },
      {
        "seq": 6653,
        "kind": "launch",
        "at": 1796328321750,
        "plannedAtMs": 552189,
        "actualStartMs": 783921,
        "running": 2
      },
      {
        "seq": 6654,
        "kind": "yield-start",
        "at": 1796328321750,
        "running": 2
      },
      {
        "seq": 6655,
        "kind": "yield-end",
        "at": 1796328322247,
        "running": 1
      },
      {
        "seq": 6656,
        "kind": "launch",
        "at": 1796328322310,
        "plannedAtMs": 553083,
        "actualStartMs": 784481,
        "running": 2
      },
      {
        "seq": 6657,
        "kind": "yield-start",
        "at": 1796328322310,
        "running": 2
      },
      {
        "seq": 6658,
        "kind": "tick",
        "at": 1796328322722,
        "dueAt": 1796328322699,
        "lastApiAt": 1796328316069,
        "ageMs": 6653,
        "lastTick": 1796328321699
      },
      {
        "seq": 6659,
        "kind": "yield-end",
        "at": 1796328322813,
        "running": 1
      },
      {
        "seq": 6660,
        "kind": "launch",
        "at": 1796328322875,
        "plannedAtMs": 553410,
        "actualStartMs": 785046,
        "running": 2
      },
      {
        "seq": 6661,
        "kind": "yield-start",
        "at": 1796328322875,
        "running": 2
      },
      {
        "seq": 6662,
        "kind": "yield-end",
        "at": 1796328323365,
        "running": 1
      },
      {
        "seq": 6663,
        "kind": "launch",
        "at": 1796328323412,
        "plannedAtMs": 553516,
        "actualStartMs": 785583,
        "running": 2
      },
      {
        "seq": 6664,
        "kind": "yield-start",
        "at": 1796328323412,
        "running": 2
      },
      {
        "seq": 6665,
        "kind": "tick",
        "at": 1796328323789,
        "dueAt": 1796328323813,
        "lastApiAt": 1796328316069,
        "ageMs": 7720,
        "lastTick": 1796328322813
      },
      {
        "seq": 6666,
        "kind": "yield-end",
        "at": 1796328323881,
        "running": 1
      },
      {
        "seq": 6667,
        "kind": "launch",
        "at": 1796328323931,
        "plannedAtMs": 553884,
        "actualStartMs": 786102,
        "running": 2
      },
      {
        "seq": 6668,
        "kind": "yield-start",
        "at": 1796328323931,
        "running": 2
      },
      {
        "seq": 6669,
        "kind": "yield-end",
        "at": 1796328324409,
        "running": 1
      },
      {
        "seq": 6670,
        "kind": "launch",
        "at": 1796328324456,
        "plannedAtMs": 554103,
        "actualStartMs": 786627,
        "running": 2
      },
      {
        "seq": 6671,
        "kind": "yield-start",
        "at": 1796328324456,
        "running": 2
      },
      {
        "seq": 6672,
        "kind": "tick",
        "at": 1796328324848,
        "dueAt": 1796328324881,
        "lastApiAt": 1796328316069,
        "ageMs": 8779,
        "lastTick": 1796328323881
      },
      {
        "seq": 6673,
        "kind": "yield-end",
        "at": 1796328324942,
        "running": 1
      },
      {
        "seq": 6674,
        "kind": "launch",
        "at": 1796328325006,
        "plannedAtMs": 554297,
        "actualStartMs": 787177,
        "running": 2
      },
      {
        "seq": 6675,
        "kind": "yield-start",
        "at": 1796328325006,
        "running": 2
      },
      {
        "seq": 6676,
        "kind": "yield-end",
        "at": 1796328325535,
        "running": 1
      },
      {
        "seq": 6677,
        "kind": "launch",
        "at": 1796328325582,
        "plannedAtMs": 554676,
        "actualStartMs": 787753,
        "running": 2
      },
      {
        "seq": 6678,
        "kind": "yield-start",
        "at": 1796328325582,
        "running": 2
      },
      {
        "seq": 6679,
        "kind": "tick",
        "at": 1796328325988,
        "dueAt": 1796328325941,
        "lastApiAt": 1796328316069,
        "ageMs": 9919,
        "lastTick": 1796328324941
      },
      {
        "seq": 6680,
        "kind": "yield-end",
        "at": 1796328326080,
        "running": 1
      },
      {
        "seq": 6681,
        "kind": "launch",
        "at": 1796328326129,
        "plannedAtMs": 554941,
        "actualStartMs": 788300,
        "running": 2
      },
      {
        "seq": 6682,
        "kind": "yield-start",
        "at": 1796328326129,
        "running": 2
      },
      {
        "seq": 6683,
        "kind": "yield-end",
        "at": 1796328326691,
        "running": 1
      },
      {
        "seq": 6684,
        "kind": "launch",
        "at": 1796328326747,
        "plannedAtMs": 555308,
        "actualStartMs": 788918,
        "running": 2
      },
      {
        "seq": 6685,
        "kind": "yield-start",
        "at": 1796328326747,
        "running": 2
      },
      {
        "seq": 6686,
        "kind": "tick",
        "at": 1796328327099,
        "dueAt": 1796328327080,
        "lastApiAt": 1796328316069,
        "ageMs": 11030,
        "lastTick": 1796328326080
      },
      {
        "seq": 6687,
        "kind": "yield-end",
        "at": 1796328327181,
        "running": 1
      },
      {
        "seq": 6688,
        "kind": "launch",
        "at": 1796328327236,
        "plannedAtMs": 556935,
        "actualStartMs": 789407,
        "running": 2
      },
      {
        "seq": 6689,
        "kind": "yield-start",
        "at": 1796328327236,
        "running": 2
      },
      {
        "seq": 6690,
        "kind": "yield-end",
        "at": 1796328327725,
        "running": 1
      },
      {
        "seq": 6691,
        "kind": "launch",
        "at": 1796328327773,
        "plannedAtMs": 557056,
        "actualStartMs": 789944,
        "running": 2
      },
      {
        "seq": 6692,
        "kind": "yield-start",
        "at": 1796328327773,
        "running": 2
      },
      {
        "seq": 6693,
        "kind": "tick",
        "at": 1796328328179,
        "dueAt": 1796328328181,
        "lastApiAt": 1796328316069,
        "ageMs": 12110,
        "lastTick": 1796328327181
      },
      {
        "seq": 6694,
        "kind": "yield-end",
        "at": 1796328328280,
        "running": 1
      },
      {
        "seq": 6695,
        "kind": "launch",
        "at": 1796328328332,
        "plannedAtMs": 557065,
        "actualStartMs": 790503,
        "running": 2
      },
      {
        "seq": 6696,
        "kind": "yield-start",
        "at": 1796328328332,
        "running": 2
      },
      {
        "seq": 6697,
        "kind": "yield-end",
        "at": 1796328328825,
        "running": 1
      },
      {
        "seq": 6698,
        "kind": "launch",
        "at": 1796328328875,
        "plannedAtMs": 557447,
        "actualStartMs": 791046,
        "running": 2
      },
      {
        "seq": 6699,
        "kind": "yield-start",
        "at": 1796328328875,
        "running": 2
      },
      {
        "seq": 6700,
        "kind": "tick",
        "at": 1796328329266,
        "dueAt": 1796328329280,
        "lastApiAt": 1796328316069,
        "ageMs": 13197,
        "lastTick": 1796328328280
      },
      {
        "seq": 6701,
        "kind": "yield-end",
        "at": 1796328329360,
        "running": 1
      },
      {
        "seq": 6702,
        "kind": "launch",
        "at": 1796328329410,
        "plannedAtMs": 557977,
        "actualStartMs": 791581,
        "running": 2
      },
      {
        "seq": 6703,
        "kind": "yield-start",
        "at": 1796328329410,
        "running": 2
      },
      {
        "seq": 6704,
        "kind": "yield-end",
        "at": 1796328330064,
        "running": 1
      },
      {
        "seq": 6705,
        "kind": "launch",
        "at": 1796328330130,
        "plannedAtMs": 558418,
        "actualStartMs": 792301,
        "running": 2
      },
      {
        "seq": 6706,
        "kind": "yield-start",
        "at": 1796328330130,
        "running": 2
      },
      {
        "seq": 6707,
        "kind": "tick",
        "at": 1796328330580,
        "dueAt": 1796328330360,
        "lastApiAt": 1796328316069,
        "ageMs": 14511,
        "lastTick": 1796328329360
      },
      {
        "seq": 6708,
        "kind": "yield-end",
        "at": 1796328330685,
        "running": 1
      },
      {
        "seq": 6709,
        "kind": "launch",
        "at": 1796328330766,
        "plannedAtMs": 559977,
        "actualStartMs": 792937,
        "running": 2
      },
      {
        "seq": 6710,
        "kind": "yield-start",
        "at": 1796328330766,
        "running": 2
      },
      {
        "seq": 6711,
        "kind": "yield-end",
        "at": 1796328331373,
        "running": 1
      },
      {
        "seq": 6712,
        "kind": "launch",
        "at": 1796328331425,
        "plannedAtMs": 560482,
        "actualStartMs": 793596,
        "running": 2
      },
      {
        "seq": 6713,
        "kind": "yield-start",
        "at": 1796328331425,
        "running": 2
      },
      {
        "seq": 6714,
        "kind": "tick",
        "at": 1796328331829,
        "dueAt": 1796328331684,
        "lastApiAt": 1796328316069,
        "ageMs": 15760,
        "lastTick": 1796328330684
      },
      {
        "seq": 6715,
        "kind": "yield-end",
        "at": 1796328331926,
        "running": 1
      },
      {
        "seq": 6716,
        "kind": "launch",
        "at": 1796328331976,
        "plannedAtMs": 560696,
        "actualStartMs": 794147,
        "running": 2
      },
      {
        "seq": 6717,
        "kind": "yield-start",
        "at": 1796328331976,
        "running": 2
      },
      {
        "seq": 6718,
        "kind": "yield-end",
        "at": 1796328332479,
        "running": 1
      },
      {
        "seq": 6719,
        "kind": "launch",
        "at": 1796328332530,
        "plannedAtMs": 560721,
        "actualStartMs": 794701,
        "running": 2
      },
      {
        "seq": 6720,
        "kind": "yield-start",
        "at": 1796328332530,
        "running": 2
      },
      {
        "seq": 6721,
        "kind": "tick",
        "at": 1796328332930,
        "dueAt": 1796328332926,
        "lastApiAt": 1796328316069,
        "ageMs": 16861,
        "lastTick": 1796328331926
      },
      {
        "seq": 6722,
        "kind": "yield-end",
        "at": 1796328333025,
        "running": 1
      },
      {
        "seq": 6723,
        "kind": "launch",
        "at": 1796328333076,
        "plannedAtMs": 561495,
        "actualStartMs": 795247,
        "running": 2
      },
      {
        "seq": 6724,
        "kind": "yield-start",
        "at": 1796328333076,
        "running": 2
      },
      {
        "seq": 6725,
        "kind": "yield-end",
        "at": 1796328333554,
        "running": 1
      },
      {
        "seq": 6726,
        "kind": "launch",
        "at": 1796328333604,
        "plannedAtMs": 562248,
        "actualStartMs": 795775,
        "running": 2
      },
      {
        "seq": 6727,
        "kind": "yield-start",
        "at": 1796328333604,
        "running": 2
      },
      {
        "seq": 6728,
        "kind": "tick",
        "at": 1796328333994,
        "dueAt": 1796328334025,
        "lastApiAt": 1796328316069,
        "ageMs": 17925,
        "lastTick": 1796328333025
      },
      {
        "seq": 6729,
        "kind": "yield-end",
        "at": 1796328334102,
        "running": 1
      },
      {
        "seq": 6730,
        "kind": "launch",
        "at": 1796328334162,
        "plannedAtMs": 562641,
        "actualStartMs": 796333,
        "running": 2
      },
      {
        "seq": 6731,
        "kind": "yield-start",
        "at": 1796328334162,
        "running": 2
      },
      {
        "seq": 6732,
        "kind": "yield-end",
        "at": 1796328334652,
        "running": 1
      },
      {
        "seq": 6733,
        "kind": "launch",
        "at": 1796328334704,
        "plannedAtMs": 562643,
        "actualStartMs": 796875,
        "running": 2
      },
      {
        "seq": 6734,
        "kind": "yield-start",
        "at": 1796328334704,
        "running": 2
      },
      {
        "seq": 6735,
        "kind": "tick",
        "at": 1796328335081,
        "dueAt": 1796328335102,
        "lastApiAt": 1796328316069,
        "ageMs": 19012,
        "lastTick": 1796328334102
      },
      {
        "seq": 6736,
        "kind": "yield-end",
        "at": 1796328335175,
        "running": 1
      },
      {
        "seq": 6737,
        "kind": "launch",
        "at": 1796328335223,
        "plannedAtMs": 562782,
        "actualStartMs": 797394,
        "running": 2
      },
      {
        "seq": 6738,
        "kind": "yield-start",
        "at": 1796328335223,
        "running": 2
      },
      {
        "seq": 6739,
        "kind": "yield-end",
        "at": 1796328335719,
        "running": 1
      },
      {
        "seq": 6740,
        "kind": "launch",
        "at": 1796328335776,
        "plannedAtMs": 563023,
        "actualStartMs": 797947,
        "running": 2
      },
      {
        "seq": 6741,
        "kind": "yield-start",
        "at": 1796328335776,
        "running": 2
      },
      {
        "seq": 6742,
        "kind": "tick",
        "at": 1796328336208,
        "dueAt": 1796328336175,
        "lastApiAt": 1796328316069,
        "ageMs": 20139,
        "lastTick": 1796328335175
      },
      {
        "seq": 6743,
        "kind": "poll-start",
        "at": 1796328336592,
        "dueAt": 1796328335824,
        "lastApiAt": 1796328316069,
        "ageMs": 20523,
        "counter": 60
      },
      {
        "seq": 6744,
        "kind": "poll-end",
        "at": 1796328336592,
        "dueAt": 1796328335824,
        "lastApiAt": 1796328316069,
        "ageMs": 20523,
        "counter": 60
      },
      {
        "seq": 6745,
        "kind": "yield-end",
        "at": 1796328336645,
        "running": 1
      },
      {
        "seq": 6746,
        "kind": "launch",
        "at": 1796328336728,
        "plannedAtMs": 563036,
        "actualStartMs": 798899,
        "running": 2
      },
      {
        "seq": 6747,
        "kind": "yield-start",
        "at": 1796328336728,
        "running": 2
      },
      {
        "seq": 6748,
        "kind": "yield-end",
        "at": 1796328337245,
        "running": 1
      },
      {
        "seq": 6749,
        "kind": "launch",
        "at": 1796328337295,
        "plannedAtMs": 563520,
        "actualStartMs": 799466,
        "running": 2
      },
      {
        "seq": 6750,
        "kind": "yield-start",
        "at": 1796328337295,
        "running": 2
      },
      {
        "seq": 6751,
        "kind": "tick",
        "at": 1796328337683,
        "dueAt": 1796328337309,
        "lastApiAt": 1796328336592,
        "ageMs": 1091,
        "lastTick": 1796328336309
      },
      {
        "seq": 6752,
        "kind": "yield-end",
        "at": 1796328337786,
        "running": 1
      },
      {
        "seq": 6753,
        "kind": "launch",
        "at": 1796328337853,
        "plannedAtMs": 563599,
        "actualStartMs": 800024,
        "running": 2
      },
      {
        "seq": 6754,
        "kind": "yield-start",
        "at": 1796328337853,
        "running": 2
      },
      {
        "seq": 6755,
        "kind": "tick",
        "at": 1796328339084,
        "dueAt": 1796328338786,
        "lastApiAt": 1796328336592,
        "ageMs": 2492,
        "lastTick": 1796328337786
      },
      {
        "seq": 6756,
        "kind": "yield-end",
        "at": 1796328339185,
        "running": 1
      },
      {
        "seq": 6757,
        "kind": "launch",
        "at": 1796328339238,
        "plannedAtMs": 564647,
        "actualStartMs": 801409,
        "running": 2
      },
      {
        "seq": 6758,
        "kind": "yield-start",
        "at": 1796328339238,
        "running": 2
      },
      {
        "seq": 6759,
        "kind": "yield-end",
        "at": 1796328339697,
        "running": 1
      },
      {
        "seq": 6760,
        "kind": "launch",
        "at": 1796328339753,
        "plannedAtMs": 564804,
        "actualStartMs": 801924,
        "running": 2
      },
      {
        "seq": 6761,
        "kind": "yield-start",
        "at": 1796328339753,
        "running": 2
      },
      {
        "seq": 6762,
        "kind": "tick",
        "at": 1796328340304,
        "dueAt": 1796328340185,
        "lastApiAt": 1796328336592,
        "ageMs": 3712,
        "lastTick": 1796328339185
      },
      {
        "seq": 6763,
        "kind": "yield-end",
        "at": 1796328340405,
        "running": 1
      },
      {
        "seq": 6764,
        "kind": "launch",
        "at": 1796328340458,
        "plannedAtMs": 565184,
        "actualStartMs": 802629,
        "running": 2
      },
      {
        "seq": 6765,
        "kind": "yield-start",
        "at": 1796328340458,
        "running": 2
      },
      {
        "seq": 6766,
        "kind": "yield-end",
        "at": 1796328340868,
        "running": 1
      },
      {
        "seq": 6767,
        "kind": "launch",
        "at": 1796328340918,
        "plannedAtMs": 565234,
        "actualStartMs": 803089,
        "running": 2
      },
      {
        "seq": 6768,
        "kind": "yield-start",
        "at": 1796328340918,
        "running": 2
      },
      {
        "seq": 6769,
        "kind": "tick",
        "at": 1796328341411,
        "dueAt": 1796328341405,
        "lastApiAt": 1796328336592,
        "ageMs": 4819,
        "lastTick": 1796328340405
      },
      {
        "seq": 6770,
        "kind": "yield-end",
        "at": 1796328341508,
        "running": 1
      },
      {
        "seq": 6771,
        "kind": "launch",
        "at": 1796328341557,
        "plannedAtMs": 565566,
        "actualStartMs": 803728,
        "running": 2
      },
      {
        "seq": 6772,
        "kind": "yield-start",
        "at": 1796328341557,
        "running": 2
      },
      {
        "seq": 6773,
        "kind": "yield-end",
        "at": 1796328341953,
        "running": 1
      },
      {
        "seq": 6774,
        "kind": "launch",
        "at": 1796328342002,
        "plannedAtMs": 566546,
        "actualStartMs": 804173,
        "running": 2
      },
      {
        "seq": 6775,
        "kind": "yield-start",
        "at": 1796328342002,
        "running": 2
      },
      {
        "seq": 6776,
        "kind": "yield-end",
        "at": 1796328342478,
        "running": 1
      },
      {
        "seq": 6777,
        "kind": "launch",
        "at": 1796328342546,
        "plannedAtMs": 566693,
        "actualStartMs": 804717,
        "running": 2
      },
      {
        "seq": 6778,
        "kind": "yield-start",
        "at": 1796328342546,
        "running": 2
      },
      {
        "seq": 6779,
        "kind": "tick",
        "at": 1796328342962,
        "dueAt": 1796328342508,
        "lastApiAt": 1796328336592,
        "ageMs": 6370,
        "lastTick": 1796328341508
      },
      {
        "seq": 6780,
        "kind": "yield-end",
        "at": 1796328343059,
        "running": 1
      },
      {
        "seq": 6781,
        "kind": "launch",
        "at": 1796328343109,
        "plannedAtMs": 566724,
        "actualStartMs": 805280,
        "running": 2
      },
      {
        "seq": 6782,
        "kind": "yield-start",
        "at": 1796328343109,
        "running": 2
      },
      {
        "seq": 6783,
        "kind": "yield-end",
        "at": 1796328343628,
        "running": 1
      },
      {
        "seq": 6784,
        "kind": "launch",
        "at": 1796328343677,
        "plannedAtMs": 566752,
        "actualStartMs": 805848,
        "running": 2
      },
      {
        "seq": 6785,
        "kind": "yield-start",
        "at": 1796328343677,
        "running": 2
      },
      {
        "seq": 6786,
        "kind": "tick",
        "at": 1796328344080,
        "dueAt": 1796328344059,
        "lastApiAt": 1796328336592,
        "ageMs": 7488,
        "lastTick": 1796328343059
      },
      {
        "seq": 6787,
        "kind": "yield-end",
        "at": 1796328344176,
        "running": 1
      },
      {
        "seq": 6788,
        "kind": "launch",
        "at": 1796328344226,
        "plannedAtMs": 566770,
        "actualStartMs": 806397,
        "running": 2
      },
      {
        "seq": 6789,
        "kind": "yield-start",
        "at": 1796328344226,
        "running": 2
      },
      {
        "seq": 6790,
        "kind": "yield-end",
        "at": 1796328344712,
        "running": 1
      },
      {
        "seq": 6791,
        "kind": "launch",
        "at": 1796328344762,
        "plannedAtMs": 567008,
        "actualStartMs": 806933,
        "running": 2
      },
      {
        "seq": 6792,
        "kind": "yield-start",
        "at": 1796328344762,
        "running": 2
      },
      {
        "seq": 6793,
        "kind": "tick",
        "at": 1796328345147,
        "dueAt": 1796328345176,
        "lastApiAt": 1796328336592,
        "ageMs": 8555,
        "lastTick": 1796328344176
      },
      {
        "seq": 6794,
        "kind": "yield-end",
        "at": 1796328345241,
        "running": 1
      },
      {
        "seq": 6795,
        "kind": "launch",
        "at": 1796328345290,
        "plannedAtMs": 567022,
        "actualStartMs": 807461,
        "running": 2
      },
      {
        "seq": 6796,
        "kind": "yield-start",
        "at": 1796328345290,
        "running": 2
      },
      {
        "seq": 6797,
        "kind": "yield-end",
        "at": 1796328345797,
        "running": 1
      },
      {
        "seq": 6798,
        "kind": "launch",
        "at": 1796328345849,
        "plannedAtMs": 567381,
        "actualStartMs": 808020,
        "running": 2
      },
      {
        "seq": 6799,
        "kind": "yield-start",
        "at": 1796328345849,
        "running": 2
      },
      {
        "seq": 6800,
        "kind": "tick",
        "at": 1796328346267,
        "dueAt": 1796328346240,
        "lastApiAt": 1796328336592,
        "ageMs": 9675,
        "lastTick": 1796328345240
      },
      {
        "seq": 6801,
        "kind": "yield-end",
        "at": 1796328346430,
        "running": 1
      },
      {
        "seq": 6802,
        "kind": "launch",
        "at": 1796328346480,
        "plannedAtMs": 567467,
        "actualStartMs": 808651,
        "running": 2
      },
      {
        "seq": 6803,
        "kind": "yield-start",
        "at": 1796328346480,
        "running": 2
      },
      {
        "seq": 6804,
        "kind": "yield-end",
        "at": 1796328347004,
        "running": 1
      },
      {
        "seq": 6805,
        "kind": "launch",
        "at": 1796328347056,
        "plannedAtMs": 568178,
        "actualStartMs": 809227,
        "running": 2
      },
      {
        "seq": 6806,
        "kind": "yield-start",
        "at": 1796328347056,
        "running": 2
      },
      {
        "seq": 6807,
        "kind": "tick",
        "at": 1796328347454,
        "dueAt": 1796328347430,
        "lastApiAt": 1796328336592,
        "ageMs": 10862,
        "lastTick": 1796328346430
      },
      {
        "seq": 6808,
        "kind": "yield-end",
        "at": 1796328347549,
        "running": 1
      },
      {
        "seq": 6809,
        "kind": "launch",
        "at": 1796328347606,
        "plannedAtMs": 568220,
        "actualStartMs": 809777,
        "running": 2
      },
      {
        "seq": 6810,
        "kind": "yield-start",
        "at": 1796328347606,
        "running": 2
      },
      {
        "seq": 6811,
        "kind": "yield-end",
        "at": 1796328348119,
        "running": 1
      },
      {
        "seq": 6812,
        "kind": "launch",
        "at": 1796328348172,
        "plannedAtMs": 568676,
        "actualStartMs": 810343,
        "running": 2
      },
      {
        "seq": 6813,
        "kind": "yield-start",
        "at": 1796328348172,
        "running": 2
      },
      {
        "seq": 6814,
        "kind": "tick",
        "at": 1796328348605,
        "dueAt": 1796328348549,
        "lastApiAt": 1796328336592,
        "ageMs": 12013,
        "lastTick": 1796328347549
      },
      {
        "seq": 6815,
        "kind": "yield-end",
        "at": 1796328348737,
        "running": 1
      },
      {
        "seq": 6816,
        "kind": "launch",
        "at": 1796328348790,
        "plannedAtMs": 568859,
        "actualStartMs": 810961,
        "running": 2
      },
      {
        "seq": 6817,
        "kind": "yield-start",
        "at": 1796328348790,
        "running": 2
      },
      {
        "seq": 6818,
        "kind": "yield-end",
        "at": 1796328349329,
        "running": 1
      },
      {
        "seq": 6819,
        "kind": "launch",
        "at": 1796328349391,
        "plannedAtMs": 569065,
        "actualStartMs": 811562,
        "running": 2
      },
      {
        "seq": 6820,
        "kind": "yield-start",
        "at": 1796328349391,
        "running": 2
      },
      {
        "seq": 6821,
        "kind": "tick",
        "at": 1796328349817,
        "dueAt": 1796328349737,
        "lastApiAt": 1796328336592,
        "ageMs": 13225,
        "lastTick": 1796328348737
      },
      {
        "seq": 6822,
        "kind": "yield-end",
        "at": 1796328349920,
        "running": 1
      },
      {
        "seq": 6823,
        "kind": "launch",
        "at": 1796328349972,
        "plannedAtMs": 569308,
        "actualStartMs": 812143,
        "running": 2
      },
      {
        "seq": 6824,
        "kind": "yield-start",
        "at": 1796328349972,
        "running": 2
      },
      {
        "seq": 6825,
        "kind": "yield-end",
        "at": 1796328350470,
        "running": 1
      },
      {
        "seq": 6826,
        "kind": "launch",
        "at": 1796328350523,
        "plannedAtMs": 569395,
        "actualStartMs": 812694,
        "running": 2
      },
      {
        "seq": 6827,
        "kind": "yield-start",
        "at": 1796328350523,
        "running": 2
      },
      {
        "seq": 6828,
        "kind": "tick",
        "at": 1796328350951,
        "dueAt": 1796328350920,
        "lastApiAt": 1796328336592,
        "ageMs": 14359,
        "lastTick": 1796328349920
      },
      {
        "seq": 6829,
        "kind": "yield-end",
        "at": 1796328351053,
        "running": 1
      },
      {
        "seq": 6830,
        "kind": "launch",
        "at": 1796328351108,
        "plannedAtMs": 569974,
        "actualStartMs": 813279,
        "running": 2
      },
      {
        "seq": 6831,
        "kind": "yield-start",
        "at": 1796328351108,
        "running": 2
      },
      {
        "seq": 6832,
        "kind": "yield-end",
        "at": 1796328351609,
        "running": 1
      },
      {
        "seq": 6833,
        "kind": "launch",
        "at": 1796328351662,
        "plannedAtMs": 570013,
        "actualStartMs": 813833,
        "running": 2
      },
      {
        "seq": 6834,
        "kind": "yield-start",
        "at": 1796328351662,
        "running": 2
      },
      {
        "seq": 6835,
        "kind": "tick",
        "at": 1796328352075,
        "dueAt": 1796328352053,
        "lastApiAt": 1796328336592,
        "ageMs": 15483,
        "lastTick": 1796328351053
      },
      {
        "seq": 6836,
        "kind": "yield-end",
        "at": 1796328352172,
        "running": 1
      },
      {
        "seq": 6837,
        "kind": "launch",
        "at": 1796328352248,
        "plannedAtMs": 571190,
        "actualStartMs": 814419,
        "running": 2
      },
      {
        "seq": 6838,
        "kind": "yield-start",
        "at": 1796328352248,
        "running": 2
      },
      {
        "seq": 6839,
        "kind": "yield-end",
        "at": 1796328352756,
        "running": 1
      },
      {
        "seq": 6840,
        "kind": "launch",
        "at": 1796328352801,
        "plannedAtMs": 571420,
        "actualStartMs": 814972,
        "running": 2
      },
      {
        "seq": 6841,
        "kind": "yield-start",
        "at": 1796328352801,
        "running": 2
      },
      {
        "seq": 6842,
        "kind": "tick",
        "at": 1796328353298,
        "dueAt": 1796328353171,
        "lastApiAt": 1796328336592,
        "ageMs": 16706,
        "lastTick": 1796328352171
      },
      {
        "seq": 6843,
        "kind": "yield-end",
        "at": 1796328353406,
        "running": 1
      },
      {
        "seq": 6844,
        "kind": "launch",
        "at": 1796328353460,
        "plannedAtMs": 571787,
        "actualStartMs": 815631,
        "running": 2
      },
      {
        "seq": 6845,
        "kind": "yield-start",
        "at": 1796328353460,
        "running": 2
      },
      {
        "seq": 6846,
        "kind": "yield-end",
        "at": 1796328354007,
        "running": 1
      },
      {
        "seq": 6847,
        "kind": "launch",
        "at": 1796328354063,
        "plannedAtMs": 572733,
        "actualStartMs": 816234,
        "running": 2
      },
      {
        "seq": 6848,
        "kind": "yield-start",
        "at": 1796328354063,
        "running": 2
      },
      {
        "seq": 6849,
        "kind": "tick",
        "at": 1796328354524,
        "dueAt": 1796328354406,
        "lastApiAt": 1796328336592,
        "ageMs": 17932,
        "lastTick": 1796328353406
      },
      {
        "seq": 6850,
        "kind": "yield-end",
        "at": 1796328354643,
        "running": 1
      },
      {
        "seq": 6851,
        "kind": "launch",
        "at": 1796328354732,
        "plannedAtMs": 572951,
        "actualStartMs": 816903,
        "running": 2
      },
      {
        "seq": 6852,
        "kind": "yield-start",
        "at": 1796328354732,
        "running": 2
      },
      {
        "seq": 6853,
        "kind": "yield-end",
        "at": 1796328355302,
        "running": 1
      },
      {
        "seq": 6854,
        "kind": "launch",
        "at": 1796328355357,
        "plannedAtMs": 573358,
        "actualStartMs": 817528,
        "running": 2
      },
      {
        "seq": 6855,
        "kind": "yield-start",
        "at": 1796328355357,
        "running": 2
      },
      {
        "seq": 6856,
        "kind": "tick",
        "at": 1796328355761,
        "dueAt": 1796328355643,
        "lastApiAt": 1796328336592,
        "ageMs": 19169,
        "lastTick": 1796328354643
      },
      {
        "seq": 6857,
        "kind": "yield-end",
        "at": 1796328355861,
        "running": 1
      },
      {
        "seq": 6858,
        "kind": "launch",
        "at": 1796328355914,
        "plannedAtMs": 573397,
        "actualStartMs": 818085,
        "running": 2
      },
      {
        "seq": 6859,
        "kind": "yield-start",
        "at": 1796328355914,
        "running": 2
      },
      {
        "seq": 6860,
        "kind": "yield-end",
        "at": 1796328356432,
        "running": 1
      },
      {
        "seq": 6861,
        "kind": "launch",
        "at": 1796328356486,
        "plannedAtMs": 573656,
        "actualStartMs": 818657,
        "running": 2
      },
      {
        "seq": 6862,
        "kind": "yield-start",
        "at": 1796328356486,
        "running": 2
      },
      {
        "seq": 6863,
        "kind": "tick",
        "at": 1796328356930,
        "dueAt": 1796328356861,
        "lastApiAt": 1796328336592,
        "ageMs": 20338,
        "lastTick": 1796328355861
      },
      {
        "seq": 6864,
        "kind": "poll-start",
        "at": 1796328357354,
        "dueAt": 1796328356309,
        "lastApiAt": 1796328336592,
        "ageMs": 20762,
        "counter": 61
      },
      {
        "seq": 6865,
        "kind": "poll-end",
        "at": 1796328357354,
        "dueAt": 1796328356309,
        "lastApiAt": 1796328336592,
        "ageMs": 20762,
        "counter": 61
      },
      {
        "seq": 6866,
        "kind": "yield-end",
        "at": 1796328357414,
        "running": 1
      },
      {
        "seq": 6867,
        "kind": "launch",
        "at": 1796328357500,
        "plannedAtMs": 574052,
        "actualStartMs": 819671,
        "running": 2
      },
      {
        "seq": 6868,
        "kind": "yield-start",
        "at": 1796328357500,
        "running": 2
      },
      {
        "seq": 6869,
        "kind": "yield-end",
        "at": 1796328358016,
        "running": 1
      },
      {
        "seq": 6870,
        "kind": "launch",
        "at": 1796328358067,
        "plannedAtMs": 574809,
        "actualStartMs": 820238,
        "running": 2
      },
      {
        "seq": 6871,
        "kind": "yield-start",
        "at": 1796328358067,
        "running": 2
      },
      {
        "seq": 6872,
        "kind": "tick",
        "at": 1796328358452,
        "dueAt": 1796328358035,
        "lastApiAt": 1796328357354,
        "ageMs": 1098,
        "lastTick": 1796328357035
      },
      {
        "seq": 6873,
        "kind": "yield-end",
        "at": 1796328358550,
        "running": 1
      },
      {
        "seq": 6874,
        "kind": "launch",
        "at": 1796328358603,
        "plannedAtMs": 575312,
        "actualStartMs": 820774,
        "running": 2
      },
      {
        "seq": 6875,
        "kind": "yield-start",
        "at": 1796328358603,
        "running": 2
      },
      {
        "seq": 6876,
        "kind": "yield-end",
        "at": 1796328359123,
        "running": 1
      },
      {
        "seq": 6877,
        "kind": "launch",
        "at": 1796328359175,
        "plannedAtMs": 576107,
        "actualStartMs": 821346,
        "running": 2
      },
      {
        "seq": 6878,
        "kind": "yield-start",
        "at": 1796328359175,
        "running": 2
      },
      {
        "seq": 6879,
        "kind": "tick",
        "at": 1796328359573,
        "dueAt": 1796328359550,
        "lastApiAt": 1796328357354,
        "ageMs": 2219,
        "lastTick": 1796328358550
      },
      {
        "seq": 6880,
        "kind": "yield-end",
        "at": 1796328359667,
        "running": 1
      },
      {
        "seq": 6881,
        "kind": "launch",
        "at": 1796328359714,
        "plannedAtMs": 576285,
        "actualStartMs": 821885,
        "running": 2
      },
      {
        "seq": 6882,
        "kind": "yield-start",
        "at": 1796328359714,
        "running": 2
      },
      {
        "seq": 6883,
        "kind": "yield-end",
        "at": 1796328360237,
        "running": 1
      },
      {
        "seq": 6884,
        "kind": "launch",
        "at": 1796328360310,
        "plannedAtMs": 576772,
        "actualStartMs": 822481,
        "running": 2
      },
      {
        "seq": 6885,
        "kind": "yield-start",
        "at": 1796328360310,
        "running": 2
      },
      {
        "seq": 6886,
        "kind": "tick",
        "at": 1796328360705,
        "dueAt": 1796328360667,
        "lastApiAt": 1796328357354,
        "ageMs": 3351,
        "lastTick": 1796328359667
      },
      {
        "seq": 6887,
        "kind": "yield-end",
        "at": 1796328360798,
        "running": 1
      },
      {
        "seq": 6888,
        "kind": "launch",
        "at": 1796328360848,
        "plannedAtMs": 577302,
        "actualStartMs": 823019,
        "running": 2
      },
      {
        "seq": 6889,
        "kind": "yield-start",
        "at": 1796328360848,
        "running": 2
      },
      {
        "seq": 6890,
        "kind": "yield-end",
        "at": 1796328361407,
        "running": 1
      },
      {
        "seq": 6891,
        "kind": "launch",
        "at": 1796328361471,
        "plannedAtMs": 577438,
        "actualStartMs": 823642,
        "running": 2
      },
      {
        "seq": 6892,
        "kind": "yield-start",
        "at": 1796328361471,
        "running": 2
      },
      {
        "seq": 6893,
        "kind": "tick",
        "at": 1796328361870,
        "dueAt": 1796328361798,
        "lastApiAt": 1796328357354,
        "ageMs": 4516,
        "lastTick": 1796328360798
      },
      {
        "seq": 6894,
        "kind": "yield-end",
        "at": 1796328361962,
        "running": 1
      },
      {
        "seq": 6895,
        "kind": "launch",
        "at": 1796328362009,
        "plannedAtMs": 578542,
        "actualStartMs": 824180,
        "running": 2
      },
      {
        "seq": 6896,
        "kind": "yield-start",
        "at": 1796328362009,
        "running": 2
      },
      {
        "seq": 6897,
        "kind": "yield-end",
        "at": 1796328362524,
        "running": 1
      },
      {
        "seq": 6898,
        "kind": "launch",
        "at": 1796328362577,
        "plannedAtMs": 578617,
        "actualStartMs": 824748,
        "running": 2
      },
      {
        "seq": 6899,
        "kind": "yield-start",
        "at": 1796328362577,
        "running": 2
      },
      {
        "seq": 6900,
        "kind": "tick",
        "at": 1796328363007,
        "dueAt": 1796328362962,
        "lastApiAt": 1796328357354,
        "ageMs": 5653,
        "lastTick": 1796328361962
      },
      {
        "seq": 6901,
        "kind": "yield-end",
        "at": 1796328363105,
        "running": 1
      },
      {
        "seq": 6902,
        "kind": "launch",
        "at": 1796328363152,
        "plannedAtMs": 579265,
        "actualStartMs": 825323,
        "running": 2
      },
      {
        "seq": 6903,
        "kind": "yield-start",
        "at": 1796328363152,
        "running": 2
      },
      {
        "seq": 6904,
        "kind": "yield-end",
        "at": 1796328363657,
        "running": 1
      },
      {
        "seq": 6905,
        "kind": "launch",
        "at": 1796328363705,
        "plannedAtMs": 580550,
        "actualStartMs": 825876,
        "running": 2
      },
      {
        "seq": 6906,
        "kind": "yield-start",
        "at": 1796328363705,
        "running": 2
      },
      {
        "seq": 6907,
        "kind": "tick",
        "at": 1796328364102,
        "dueAt": 1796328364105,
        "lastApiAt": 1796328357354,
        "ageMs": 6748,
        "lastTick": 1796328363105
      },
      {
        "seq": 6908,
        "kind": "yield-end",
        "at": 1796328364194,
        "running": 1
      },
      {
        "seq": 6909,
        "kind": "launch",
        "at": 1796328364269,
        "plannedAtMs": 580743,
        "actualStartMs": 826440,
        "running": 2
      },
      {
        "seq": 6910,
        "kind": "yield-start",
        "at": 1796328364269,
        "running": 2
      },
      {
        "seq": 6911,
        "kind": "yield-end",
        "at": 1796328364780,
        "running": 1
      },
      {
        "seq": 6912,
        "kind": "launch",
        "at": 1796328364828,
        "plannedAtMs": 580987,
        "actualStartMs": 826999,
        "running": 2
      },
      {
        "seq": 6913,
        "kind": "yield-start",
        "at": 1796328364828,
        "running": 2
      },
      {
        "seq": 6914,
        "kind": "tick",
        "at": 1796328365236,
        "dueAt": 1796328365193,
        "lastApiAt": 1796328357354,
        "ageMs": 7882,
        "lastTick": 1796328364193
      },
      {
        "seq": 6915,
        "kind": "yield-end",
        "at": 1796328365347,
        "running": 1
      },
      {
        "seq": 6916,
        "kind": "launch",
        "at": 1796328365394,
        "plannedAtMs": 581001,
        "actualStartMs": 827565,
        "running": 2
      },
      {
        "seq": 6917,
        "kind": "yield-start",
        "at": 1796328365394,
        "running": 2
      },
      {
        "seq": 6918,
        "kind": "yield-end",
        "at": 1796328365866,
        "running": 1
      },
      {
        "seq": 6919,
        "kind": "launch",
        "at": 1796328365913,
        "plannedAtMs": 581036,
        "actualStartMs": 828084,
        "running": 2
      },
      {
        "seq": 6920,
        "kind": "yield-start",
        "at": 1796328365913,
        "running": 2
      },
      {
        "seq": 6921,
        "kind": "tick",
        "at": 1796328366300,
        "dueAt": 1796328366347,
        "lastApiAt": 1796328357354,
        "ageMs": 8946,
        "lastTick": 1796328365347
      },
      {
        "seq": 6922,
        "kind": "yield-end",
        "at": 1796328366389,
        "running": 1
      },
      {
        "seq": 6923,
        "kind": "launch",
        "at": 1796328366436,
        "plannedAtMs": 581151,
        "actualStartMs": 828607,
        "running": 2
      },
      {
        "seq": 6924,
        "kind": "yield-start",
        "at": 1796328366436,
        "running": 2
      },
      {
        "seq": 6925,
        "kind": "yield-end",
        "at": 1796328366943,
        "running": 1
      },
      {
        "seq": 6926,
        "kind": "launch",
        "at": 1796328366990,
        "plannedAtMs": 581248,
        "actualStartMs": 829161,
        "running": 2
      },
      {
        "seq": 6927,
        "kind": "yield-start",
        "at": 1796328366991,
        "running": 2
      },
      {
        "seq": 6928,
        "kind": "tick",
        "at": 1796328367382,
        "dueAt": 1796328367389,
        "lastApiAt": 1796328357354,
        "ageMs": 10028,
        "lastTick": 1796328366389
      },
      {
        "seq": 6929,
        "kind": "yield-end",
        "at": 1796328367475,
        "running": 1
      },
      {
        "seq": 6930,
        "kind": "launch",
        "at": 1796328367522,
        "plannedAtMs": 581483,
        "actualStartMs": 829693,
        "running": 2
      },
      {
        "seq": 6931,
        "kind": "yield-start",
        "at": 1796328367522,
        "running": 2
      },
      {
        "seq": 6932,
        "kind": "yield-end",
        "at": 1796328368005,
        "running": 1
      },
      {
        "seq": 6933,
        "kind": "launch",
        "at": 1796328368058,
        "plannedAtMs": 582267,
        "actualStartMs": 830229,
        "running": 2
      },
      {
        "seq": 6934,
        "kind": "yield-start",
        "at": 1796328368058,
        "running": 2
      },
      {
        "seq": 6935,
        "kind": "tick",
        "at": 1796328368469,
        "dueAt": 1796328368475,
        "lastApiAt": 1796328357354,
        "ageMs": 11115,
        "lastTick": 1796328367475
      },
      {
        "seq": 6936,
        "kind": "yield-end",
        "at": 1796328368564,
        "running": 1
      },
      {
        "seq": 6937,
        "kind": "launch",
        "at": 1796328368615,
        "plannedAtMs": 582341,
        "actualStartMs": 830786,
        "running": 2
      },
      {
        "seq": 6938,
        "kind": "yield-start",
        "at": 1796328368615,
        "running": 2
      },
      {
        "seq": 6939,
        "kind": "yield-end",
        "at": 1796328369139,
        "running": 1
      },
      {
        "seq": 6940,
        "kind": "launch",
        "at": 1796328369190,
        "plannedAtMs": 582387,
        "actualStartMs": 831361,
        "running": 2
      },
      {
        "seq": 6941,
        "kind": "yield-start",
        "at": 1796328369190,
        "running": 2
      },
      {
        "seq": 6942,
        "kind": "tick",
        "at": 1796328369648,
        "dueAt": 1796328369564,
        "lastApiAt": 1796328357354,
        "ageMs": 12294,
        "lastTick": 1796328368564
      },
      {
        "seq": 6943,
        "kind": "yield-end",
        "at": 1796328369740,
        "running": 1
      },
      {
        "seq": 6944,
        "kind": "launch",
        "at": 1796328369786,
        "plannedAtMs": 582627,
        "actualStartMs": 831957,
        "running": 2
      },
      {
        "seq": 6945,
        "kind": "yield-start",
        "at": 1796328369786,
        "running": 2
      },
      {
        "seq": 6946,
        "kind": "yield-end",
        "at": 1796328370306,
        "running": 1
      },
      {
        "seq": 6947,
        "kind": "launch",
        "at": 1796328370366,
        "plannedAtMs": 582668,
        "actualStartMs": 832537,
        "running": 2
      },
      {
        "seq": 6948,
        "kind": "yield-start",
        "at": 1796328370366,
        "running": 2
      },
      {
        "seq": 6949,
        "kind": "tick",
        "at": 1796328370748,
        "dueAt": 1796328370740,
        "lastApiAt": 1796328357354,
        "ageMs": 13394,
        "lastTick": 1796328369740
      },
      {
        "seq": 6950,
        "kind": "yield-end",
        "at": 1796328370859,
        "running": 1
      },
      {
        "seq": 6951,
        "kind": "launch",
        "at": 1796328370932,
        "plannedAtMs": 582866,
        "actualStartMs": 833103,
        "running": 2
      },
      {
        "seq": 6952,
        "kind": "yield-start",
        "at": 1796328370932,
        "running": 2
      },
      {
        "seq": 6953,
        "kind": "yield-end",
        "at": 1796328371422,
        "running": 1
      },
      {
        "seq": 6954,
        "kind": "launch",
        "at": 1796328371469,
        "plannedAtMs": 583736,
        "actualStartMs": 833640,
        "running": 2
      },
      {
        "seq": 6955,
        "kind": "yield-start",
        "at": 1796328371469,
        "running": 2
      },
      {
        "seq": 6956,
        "kind": "tick",
        "at": 1796328371882,
        "dueAt": 1796328371858,
        "lastApiAt": 1796328357354,
        "ageMs": 14528,
        "lastTick": 1796328370858
      },
      {
        "seq": 6957,
        "kind": "yield-end",
        "at": 1796328371997,
        "running": 1
      },
      {
        "seq": 6958,
        "kind": "launch",
        "at": 1796328372043,
        "plannedAtMs": 584461,
        "actualStartMs": 834214,
        "running": 2
      },
      {
        "seq": 6959,
        "kind": "yield-start",
        "at": 1796328372043,
        "running": 2
      },
      {
        "seq": 6960,
        "kind": "yield-end",
        "at": 1796328372576,
        "running": 1
      },
      {
        "seq": 6961,
        "kind": "launch",
        "at": 1796328372640,
        "plannedAtMs": 586297,
        "actualStartMs": 834811,
        "running": 2
      },
      {
        "seq": 6962,
        "kind": "yield-start",
        "at": 1796328372640,
        "running": 2
      },
      {
        "seq": 6963,
        "kind": "tick",
        "at": 1796328373044,
        "dueAt": 1796328372996,
        "lastApiAt": 1796328357354,
        "ageMs": 15690,
        "lastTick": 1796328371996
      },
      {
        "seq": 6964,
        "kind": "yield-end",
        "at": 1796328373147,
        "running": 1
      },
      {
        "seq": 6965,
        "kind": "launch",
        "at": 1796328373203,
        "plannedAtMs": 586495,
        "actualStartMs": 835374,
        "running": 2
      },
      {
        "seq": 6966,
        "kind": "yield-start",
        "at": 1796328373203,
        "running": 2
      },
      {
        "seq": 6967,
        "kind": "yield-end",
        "at": 1796328373746,
        "running": 1
      },
      {
        "seq": 6968,
        "kind": "launch",
        "at": 1796328373812,
        "plannedAtMs": 586600,
        "actualStartMs": 835983,
        "running": 2
      },
      {
        "seq": 6969,
        "kind": "yield-start",
        "at": 1796328373812,
        "running": 2
      },
      {
        "seq": 6970,
        "kind": "tick",
        "at": 1796328374257,
        "dueAt": 1796328374147,
        "lastApiAt": 1796328357354,
        "ageMs": 16903,
        "lastTick": 1796328373147
      },
      {
        "seq": 6971,
        "kind": "yield-end",
        "at": 1796328374369,
        "running": 1
      },
      {
        "seq": 6972,
        "kind": "launch",
        "at": 1796328374450,
        "plannedAtMs": 587157,
        "actualStartMs": 836621,
        "running": 2
      },
      {
        "seq": 6973,
        "kind": "yield-start",
        "at": 1796328374450,
        "running": 2
      },
      {
        "seq": 6974,
        "kind": "yield-end",
        "at": 1796328374945,
        "running": 1
      },
      {
        "seq": 6975,
        "kind": "launch",
        "at": 1796328374993,
        "plannedAtMs": 587305,
        "actualStartMs": 837164,
        "running": 2
      },
      {
        "seq": 6976,
        "kind": "yield-start",
        "at": 1796328374993,
        "running": 2
      },
      {
        "seq": 6977,
        "kind": "tick",
        "at": 1796328375406,
        "dueAt": 1796328375369,
        "lastApiAt": 1796328357354,
        "ageMs": 18052,
        "lastTick": 1796328374369
      },
      {
        "seq": 6978,
        "kind": "yield-end",
        "at": 1796328375502,
        "running": 1
      },
      {
        "seq": 6979,
        "kind": "launch",
        "at": 1796328375551,
        "plannedAtMs": 587860,
        "actualStartMs": 837722,
        "running": 2
      },
      {
        "seq": 6980,
        "kind": "yield-start",
        "at": 1796328375551,
        "running": 2
      },
      {
        "seq": 6981,
        "kind": "yield-end",
        "at": 1796328376111,
        "running": 1
      },
      {
        "seq": 6982,
        "kind": "launch",
        "at": 1796328376160,
        "plannedAtMs": 588424,
        "actualStartMs": 838331,
        "running": 2
      },
      {
        "seq": 6983,
        "kind": "yield-start",
        "at": 1796328376160,
        "running": 2
      },
      {
        "seq": 6984,
        "kind": "tick",
        "at": 1796328376557,
        "dueAt": 1796328376501,
        "lastApiAt": 1796328357354,
        "ageMs": 19203,
        "lastTick": 1796328375501
      },
      {
        "seq": 6985,
        "kind": "yield-end",
        "at": 1796328376653,
        "running": 1
      },
      {
        "seq": 6986,
        "kind": "launch",
        "at": 1796328376703,
        "plannedAtMs": 588508,
        "actualStartMs": 838874,
        "running": 2
      },
      {
        "seq": 6987,
        "kind": "yield-start",
        "at": 1796328376703,
        "running": 2
      },
      {
        "seq": 6988,
        "kind": "yield-end",
        "at": 1796328377184,
        "running": 1
      },
      {
        "seq": 6989,
        "kind": "launch",
        "at": 1796328377234,
        "plannedAtMs": 589457,
        "actualStartMs": 839405,
        "running": 2
      },
      {
        "seq": 6990,
        "kind": "yield-start",
        "at": 1796328377234,
        "running": 2
      },
      {
        "seq": 6991,
        "kind": "tick",
        "at": 1796328377638,
        "dueAt": 1796328377652,
        "lastApiAt": 1796328357354,
        "ageMs": 20284,
        "lastTick": 1796328376652
      },
      {
        "seq": 6992,
        "kind": "poll-start",
        "at": 1796328377979,
        "dueAt": 1796328377035,
        "lastApiAt": 1796328357354,
        "ageMs": 20625,
        "counter": 62
      },
      {
        "seq": 6993,
        "kind": "poll-end",
        "at": 1796328377979,
        "dueAt": 1796328377035,
        "lastApiAt": 1796328357354,
        "ageMs": 20625,
        "counter": 62
      },
      {
        "seq": 6994,
        "kind": "yield-end",
        "at": 1796328378038,
        "running": 1
      },
      {
        "seq": 6995,
        "kind": "launch",
        "at": 1796328378111,
        "plannedAtMs": 589520,
        "actualStartMs": 840282,
        "running": 2
      },
      {
        "seq": 6996,
        "kind": "yield-start",
        "at": 1796328378111,
        "running": 2
      },
      {
        "seq": 6997,
        "kind": "yield-end",
        "at": 1796328378668,
        "running": 1
      },
      {
        "seq": 6998,
        "kind": "launch",
        "at": 1796328378716,
        "plannedAtMs": 590084,
        "actualStartMs": 840887,
        "running": 2
      },
      {
        "seq": 6999,
        "kind": "yield-start",
        "at": 1796328378716,
        "running": 2
      },
      {
        "seq": 7000,
        "kind": "tick",
        "at": 1796328379087,
        "dueAt": 1796328378732,
        "lastApiAt": 1796328377979,
        "ageMs": 1108,
        "lastTick": 1796328377732
      },
      {
        "seq": 7001,
        "kind": "yield-end",
        "at": 1796328379180,
        "running": 1
      },
      {
        "seq": 7002,
        "kind": "launch",
        "at": 1796328379228,
        "plannedAtMs": 590294,
        "actualStartMs": 841399,
        "running": 2
      },
      {
        "seq": 7003,
        "kind": "yield-start",
        "at": 1796328379228,
        "running": 2
      },
      {
        "seq": 7004,
        "kind": "yield-end",
        "at": 1796328379768,
        "running": 1
      },
      {
        "seq": 7005,
        "kind": "launch",
        "at": 1796328379818,
        "plannedAtMs": 590700,
        "actualStartMs": 841989,
        "running": 2
      },
      {
        "seq": 7006,
        "kind": "yield-start",
        "at": 1796328379818,
        "running": 2
      },
      {
        "seq": 7007,
        "kind": "tick",
        "at": 1796328380257,
        "dueAt": 1796328380180,
        "lastApiAt": 1796328377979,
        "ageMs": 2278,
        "lastTick": 1796328379180
      },
      {
        "seq": 7008,
        "kind": "yield-end",
        "at": 1796328380392,
        "running": 1
      },
      {
        "seq": 7009,
        "kind": "launch",
        "at": 1796328380458,
        "plannedAtMs": 591116,
        "actualStartMs": 842629,
        "running": 2
      },
      {
        "seq": 7010,
        "kind": "yield-start",
        "at": 1796328380458,
        "running": 2
      },
      {
        "seq": 7011,
        "kind": "yield-end",
        "at": 1796328380946,
        "running": 1
      },
      {
        "seq": 7012,
        "kind": "launch",
        "at": 1796328380998,
        "plannedAtMs": 591725,
        "actualStartMs": 843169,
        "running": 2
      },
      {
        "seq": 7013,
        "kind": "yield-start",
        "at": 1796328380998,
        "running": 2
      },
      {
        "seq": 7014,
        "kind": "tick",
        "at": 1796328381392,
        "dueAt": 1796328381392,
        "lastApiAt": 1796328377979,
        "ageMs": 3413,
        "lastTick": 1796328380392
      },
      {
        "seq": 7015,
        "kind": "supervisor-stop",
        "at": 1796328381497,
        "lastApiAt": 1796328377979,
        "ageMs": 3518
      },
      {
        "seq": 7016,
        "kind": "yield-end",
        "at": 1796328381501,
        "running": 1
      }
    ]
  },
  "executionAllowed": false,
  "physicalProviderRequests": 0,
  "registeredAccounts": 0,
  "httpRequests": 0,
  "cloudCapacityVerified": false,
  "actualInvoiceVerified": false,
  "acceptedLocalHostMeasurement": false,
  "startTime": 1796327250083,
  "elapsedMillisLocal": 1133071,
  "cpuUserMicros": 557453000,
  "cpuSystemMicros": 56063000,
  "rssBytesAfter": 226189312,
  "localCheckpointIO": {
    "v": 1,
    "kind": "capacity-local-checkpoint-io",
    "digestCalls": 221560,
    "digestMillis": 4432.79069999766,
    "checkpointAttempts": 343,
    "checkpointWrites": 343,
    "checkpointBytes": 9374476,
    "checkpointFailures": 0,
    "checksumMillis": 173.2150999996859,
    "payloadSerializeMillis": 47.874900001084825,
    "ioMillis": 296.19880000070816,
    "renameRetries": 0,
    "classes": {
      "stage": {
        "checkpointAttempts": 7,
        "checkpointWrites": 7,
        "checkpointBytes": 592946,
        "checkpointFailures": 0,
        "checksumMillis": 6.753999999903044,
        "payloadSerializeMillis": 1.408300000281315,
        "ioMillis": 6.017599999966706,
        "renameRetries": 0
      },
      "ownership": {
        "checkpointAttempts": 1,
        "checkpointWrites": 1,
        "checkpointBytes": 168,
        "checkpointFailures": 0,
        "checksumMillis": 0.03269999999997708,
        "payloadSerializeMillis": 0.0020999999999276042,
        "ioMillis": 0.6337000000000899,
        "renameRetries": 0
      },
      "cleanup-escrow": {
        "checkpointAttempts": 4,
        "checkpointWrites": 4,
        "checkpointBytes": 1279,
        "checkpointFailures": 0,
        "checksumMillis": 0.27830000008952993,
        "payloadSerializeMillis": 0.01279999984535607,
        "ioMillis": 3.0313000000010106,
        "renameRetries": 0
      },
      "supervision": {
        "checkpointAttempts": 127,
        "checkpointWrites": 127,
        "checkpointBytes": 6231726,
        "checkpointFailures": 0,
        "checksumMillis": 103.03869999966992,
        "payloadSerializeMillis": 33.97300000044197,
        "ioMillis": 109.1641000006639,
        "renameRetries": 0
      },
      "seed": {
        "checkpointAttempts": 201,
        "checkpointWrites": 201,
        "checkpointBytes": 1759258,
        "checkpointFailures": 0,
        "checksumMillis": 44.30590000000666,
        "payloadSerializeMillis": 9.209300000409712,
        "ioMillis": 174.70910000015283,
        "renameRetries": 0
      },
      "diagnostic": {
        "checkpointAttempts": 2,
        "checkpointWrites": 2,
        "checkpointBytes": 1895,
        "checkpointFailures": 0,
        "checksumMillis": 0.21369999996386468,
        "payloadSerializeMillis": 0.01320000016130507,
        "ioMillis": 1.4627000000327826,
        "renameRetries": 0
      },
      "report": {
        "checkpointAttempts": 1,
        "checkpointWrites": 1,
        "checkpointBytes": 787204,
        "checkpointFailures": 0,
        "checksumMillis": 18.5918000000529,
        "payloadSerializeMillis": 3.2561999999452382,
        "ioMillis": 1.180299999890849,
        "renameRetries": 0
      }
    }
  },
  "localAppendIO": {
    "v": 1,
    "kind": "capacity-local-append-io",
    "appendAttempts": 27574,
    "records": 27574,
    "logBytesWritten": 19645133,
    "sealBytesWritten": 20631409,
    "fsyncs": 82724,
    "failures": 0,
    "diffMillis": 162948.30130000348,
    "serializeMillis": 2283.180800001596,
    "ioMillis": 467933.9683999942,
    "readVerifyBytes": 124552996
  },
  "ioScope": "Checkpoint and append observers are separate. Append counters measure actual cumulative log/seal writes and fsyncs; their timing/digest counters must not be added to overlapping checkpoint measurements.",
  "failure": null,
  "counts": {
    "seedCompleted": 200,
    "measuredCompleted": 1970,
    "peak": 2,
    "seedPeak": 1,
    "cleanupRequests": 1,
    "metricCounter": 62,
    "identityCounter": 301,
    "mockPortRequests": 142,
    "mockIoMacrotaskYields": 2551,
    "elapsedClockMillis": 1133084,
    "endpoints": {
      "getFeedPage": 1392,
      "getReadStatePage": 300,
      "syncReadBatch": 100,
      "createShout": 200,
      "createComment": 1,
      "toggleShoutReaction": 131,
      "toggleShoutSave": 46,
      "createContentReport": 0
    }
  },
  "aggregate": {
    "bank": {
      "available": true,
      "status": "stopped",
      "startedAt": 1796327250164,
      "heartbeatAt": 1796328380902,
      "stopReason": "admission-phase-time-budget",
      "totals": {
        "attempts": 3663,
        "measureAttempts": 1970,
        "lifecycleAttempts": 1693,
        "reads": 3993050,
        "indexReadBatches": 6733,
        "writes": 252020,
        "deletes": 32500,
        "cpuMillis": 32550000,
        "gibMillis": 16275000,
        "egressBytes": 1920466944,
        "logBytes": 120029184,
        "costMicros": 131340793
      },
      "admissionPhase": "cleanup",
      "admission": {
        "phase": "cleanup",
        "phaseStartedAt": 1796328381563,
        "checkedAt": 1796328381563,
        "elapsed": {
          "preparation": 116509,
          "seed": 163404,
          "seededReadiness": 7653,
          "measuring": 843833,
          "recovery": 0,
          "finalExport": 0,
          "cleanup": 0
        },
        "currentPhaseElapsedMs": 1590
      },
      "operations": 3663,
      "recordedScheduleSamples": 1970
    },
    "stage": {
      "available": true,
      "phase": "cleaned",
      "failure": "capacity-stage-stopped",
      "measuredStarted": true,
      "complete": false,
      "cleanupComplete": true
    },
    "diagnostic": {
      "available": true,
      "primaryFailure": {
        "reason": "capacity-stage-incomplete-schedule",
        "errorClass": "Error"
      },
      "cleanupFailure": null,
      "cleanupComplete": true
    },
    "supervision": {
      "available": true,
      "stopped": true,
      "reason": "supervisor-failed",
      "lastApiAt": 1796328377979,
      "metricPolls": 62,
      "processSamples": 924,
      "maxEventLoopLagMs": 708,
      "timingObservationFailures": 0
    },
    "campaign": {
      "campaignDigest": "bd50ce21d588f85909987eeb962de0d7fd48e5db65e5aea9201942746e1301a6",
      "runId": "capacity100-prepared-stage-local",
      "status": "stopped",
      "carriedOperationMicros": 16902903,
      "carriedSetupMicros": 115000000,
      "newSetupMicros": 115000000,
      "newOperationCapMicros": 330000000,
      "chargedCostMicros": 131340793,
      "reservations": 3663,
      "actualInvoiceVerified": false,
      "liveAuthorized": false,
      "checkpointView": "durable-append-replay"
    }
  },
  "cleanupComplete": true,
  "differencesFromAcceleratedFixture": {
    "realOfferedPacing": true,
    "scheduleSamplesWritten": true,
    "realSupervisorCadenceAndOversight": true,
    "artificialPreparationWaits": false,
    "artificialPerSeedWait": false,
    "seedGapMillis": 120000,
    "extraSyntheticRecoveryRequests": false,
    "completedSyntheticIoMacrotaskYields": true,
    "actualSynchronousReservationBatchCostStillUnresolved": true,
    "cooperativeLaunchMacrotaskTurns": true,
    "fixedOfferedTimesRetained": true,
    "timingDiagnosticsBoundedAndVolatile": true,
    "syntheticProductionWriteRegistryOmitted": true,
    "mockPayloadAndIdentityJournalsUnderstateActualClientWork": true
  },
  "fixtureDisposed": true
}
```
