# Přírůstková evidence – celý skutečně časovaný místní průchod

Zdroj 7c516391995f90925e8b8418e32f4121c150750b; 14 vybraných hashů reportu ověřených proti raw Git souborům.
[Implementace a dávka](../operations/CLOUD_CAPACITY_TEST_PREPARATION.md#append-journal-local-results).
Úplné CI tohoto zdroje [47172064019](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47172064019)
prošlo v obou jobech; vybrané artefakty odpovídají 20 raw Git hashům.
Níže uvedený negativní reálný výsledek tím není nahrazený.

**Výsledek: odmítnutý.** 200/200 přípravných Shoutů, 563/2 113 nabízených
měřených akcí za 425,904 s. Dohled hlásí metrics-oversight-lost; největší
zaznamenané zpoždění event loop bylo 17,873 s. Bankovní manual-stop je
obecné pojmenování předaného AbortSignal v scheduleru, nikoli zásah vlastníka.
Úklid proběhl a obě fixture byly odstraněné. Smazání dočasných souborů je
potvrzené příznakem fixtureDisposed, ale jeho čas není zahrnutý do elapsed
ani do uzavřených IO pozorovačů. Žádné provider/HTTP volání či živé Auth.

Banka a trvale znovu načtená kampaň souhlasí: 2 219 rezervací,
76 955 572 syntetických microCZK. STOP ani tyto rezervace se nevracejí.
Původní skutečné částky, čtyři historické důkazy a nepřítomný starý claim
byly zvlášť ověřené beze změny. Tato syntetická suma není účet za Firebase.

Append pozorovač naměřil 11 336 záznamů, 9 640 267 B logu + 8 426 624 B
pečetí, 34 010 fsync a 187,269 s v synchronním IO. Diff trval 32,055 s,
serializace 0,948 s; IO chyby byly nulové. Zbylých 269 checkpointů zapsalo
3 475 713 B. Časy pozorovačů nejsou další časy přičítané k elapsed;
CPU user/system jsou samostatně vykázané v surovém reportu níže.

**Potvrzeno:** zápisový objem se zmenšil, ale host nedodržel původní 30s
dohled pro celý plán. **Pravděpodobná návaznost:** scheduler spouští vlnu
splatných akcí a synchronní trvalé zápisy mezi okamžitě hotovými await
zdržují časovač dohledu; zaznamenaná špička souběhu byla 82. Přesný sled
poslední vlny agregovaný report nezachovává, proto jej netvrdíme jako
časovou stopu. Zrychlené testy s řízenými hodinami tento reálný výsledek
nenahrazují. Host ani cloudová kapacita 100 000/5 000 nejsou přijaté.

Výchozí volba zůstává vypnutá a pouze v místním mock v2. Živý projekt,
aplikace, rozpočet, časové meze, prostředky ani skutečné Auth se nezměnily.
Bezpečné plánování souběžných vln je samostatný návrh před dalším během;
neprodlužujeme dohled ani nenahrazujeme skutečné hodiny řízenými.

## Surový místní report

Číselné jednotky reads/writes/CPU/egress v bank.totals jsou rezervované
syntetické stropy, nikoli naměřená cloudová spotřeba. SourceCommit
working-tree v původním reportu je doložen výše uvedenými raw Git hashi.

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
      "sha256": "b3d81046d797f0aa8e3b111d51835af57e8907b12b677d5a52934b53269883de"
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
      "sha256": "0f6417658722c13087cf24f9fa728514efe7874a6fd8a11d54a01e9a5a602edc"
    },
    {
      "path": "tools/cloud_capacity_host_probe.mjs",
      "sha256": "e9d205c3b3c9e98ecd5365e52bb577b4a290bb8198739ef159de46086ac4cbf1"
    },
    {
      "path": "tools/cloud_capacity_schedule.mjs",
      "sha256": "a1cdba138b18c8baa130b261255f24f90bc9fe48bb6344f91bd8691972a2dc89"
    },
    {
      "path": "tools/cloud_capacity_supervision.mjs",
      "sha256": "87a2137dd8e24707111c31c1963e44c5ecba025a81f1e65244b1f048f11129b0"
    },
    {
      "path": "tools/cloud_capacity_canonical.mjs",
      "sha256": "bc60c104aaa38f64e3d32ac3ec27ad140c9aacc961bf38afc2a3916aea05d63d"
    },
    {
      "path": "tools/cloud_capacity_append_store.mjs",
      "sha256": "3a7294ea2d2709ec10d8de8c365c73dae20e5605baf7e5e0dca416da3dc93975"
    }
  ],
  "scope": "Actual Date.now/setTimeout, fixed offered scheduler and recovery/export rules, real local supervisor and durable journals. Completed synthetic I/O yields a setImmediate macrotask to model network callback fairness without excluding CPU or journal cost. Synthetic payloads, identity, transport, write registry and provider results; no network or credentials. Not a cloud readiness, billing, latency or capacity result.",
  "realClock": true,
  "storageFormat": "append-v1",
  "executionAllowed": false,
  "physicalProviderRequests": 0,
  "registeredAccounts": 0,
  "httpRequests": 0,
  "cloudCapacityVerified": false,
  "actualInvoiceVerified": false,
  "acceptedLocalHostMeasurement": false,
  "startTime": 1796321653302,
  "elapsedMillisLocal": 425904,
  "cpuUserMicros": 122781000,
  "cpuSystemMicros": 21844000,
  "rssBytesAfter": 167280640,
  "localCheckpointIO": {
    "v": 1,
    "kind": "capacity-local-checkpoint-io",
    "digestCalls": 119698,
    "digestMillis": 2195.894500000938,
    "checkpointAttempts": 269,
    "checkpointWrites": 269,
    "checkpointBytes": 3475713,
    "checkpointFailures": 0,
    "checksumMillis": 73.56680000010238,
    "payloadSerializeMillis": 14.828800000291722,
    "ioMillis": 228.8064999999226,
    "renameRetries": 0,
    "classes": {
      "stage": {
        "checkpointAttempts": 7,
        "checkpointWrites": 7,
        "checkpointBytes": 592946,
        "checkpointFailures": 0,
        "checksumMillis": 5.9503000000208885,
        "payloadSerializeMillis": 1.2442000000535245,
        "ioMillis": 5.951400000024478,
        "renameRetries": 0
      },
      "ownership": {
        "checkpointAttempts": 1,
        "checkpointWrites": 1,
        "checkpointBytes": 168,
        "checkpointFailures": 0,
        "checksumMillis": 0.037299999999959255,
        "payloadSerializeMillis": 0.0022999999998774,
        "ioMillis": 0.6766000000000076,
        "renameRetries": 0
      },
      "cleanup-escrow": {
        "checkpointAttempts": 4,
        "checkpointWrites": 4,
        "checkpointBytes": 1279,
        "checkpointFailures": 0,
        "checksumMillis": 0.24330000001782537,
        "payloadSerializeMillis": 0.01229999994757236,
        "ioMillis": 2.9527999999390886,
        "renameRetries": 0
      },
      "supervision": {
        "checkpointAttempts": 53,
        "checkpointWrites": 53,
        "checkpointBytes": 629036,
        "checkpointFailures": 0,
        "checksumMillis": 15.012600000118255,
        "payloadSerializeMillis": 3.3571999999912805,
        "ioMillis": 45.10889999997016,
        "renameRetries": 0
      },
      "seed": {
        "checkpointAttempts": 201,
        "checkpointWrites": 201,
        "checkpointBytes": 1759258,
        "checkpointFailures": 0,
        "checksumMillis": 40.107899999959045,
        "payloadSerializeMillis": 8.231400000309804,
        "ioMillis": 171.74089999994612,
        "renameRetries": 0
      },
      "diagnostic": {
        "checkpointAttempts": 2,
        "checkpointWrites": 2,
        "checkpointBytes": 1885,
        "checkpointFailures": 0,
        "checksumMillis": 0.20169999997597188,
        "payloadSerializeMillis": 0.012199999997392297,
        "ioMillis": 1.3102000000653788,
        "renameRetries": 0
      },
      "report": {
        "checkpointAttempts": 1,
        "checkpointWrites": 1,
        "checkpointBytes": 491141,
        "checkpointFailures": 0,
        "checksumMillis": 12.01370000001043,
        "payloadSerializeMillis": 1.96919999999227,
        "ioMillis": 1.0656999999773689,
        "renameRetries": 0
      }
    }
  },
  "localAppendIO": {
    "v": 1,
    "kind": "capacity-local-append-io",
    "appendAttempts": 11336,
    "records": 11336,
    "logBytesWritten": 9640267,
    "sealBytesWritten": 8426624,
    "fsyncs": 34010,
    "failures": 0,
    "diffMillis": 32054.78689999893,
    "serializeMillis": 948.4493000007049,
    "ioMillis": 187268.7051999977,
    "readVerifyBytes": 58718772
  },
  "ioScope": "Checkpoint and append observers are separate. Append counters measure actual cumulative log/seal writes and fsyncs; their timing/digest counters must not be added to overlapping checkpoint measurements.",
  "failure": null,
  "counts": {
    "seedCompleted": 200,
    "measuredCompleted": 563,
    "peak": 82,
    "seedPeak": 1,
    "cleanupRequests": 1,
    "metricCounter": 25,
    "identityCounter": 301,
    "mockPortRequests": 105,
    "mockIoMacrotaskYields": 1144,
    "elapsedClockMillis": 425915,
    "endpoints": {
      "getFeedPage": 377,
      "getReadStatePage": 186,
      "syncReadBatch": 0,
      "createShout": 200,
      "createComment": 0,
      "toggleShoutReaction": 0,
      "toggleShoutSave": 0,
      "createContentReport": 0
    }
  },
  "aggregate": {
    "bank": {
      "available": true,
      "status": "stopped",
      "startedAt": 1796321653381,
      "heartbeatAt": 1796322053524,
      "stopReason": "manual-stop",
      "totals": {
        "attempts": 2219,
        "measureAttempts": 563,
        "lifecycleAttempts": 1656,
        "reads": 1340800,
        "indexReadBatches": 3540,
        "writes": 115630,
        "deletes": 32500,
        "cpuMillis": 11445000,
        "gibMillis": 5722500,
        "egressBytes": 1163395072,
        "logBytes": 72712192,
        "costMicros": 76955572
      },
      "admissionPhase": "cleanup",
      "admission": {
        "phase": "cleanup",
        "phaseStartedAt": 1796322078416,
        "checkedAt": 1796322078416,
        "elapsed": {
          "preparation": 112532,
          "seed": 160215,
          "seededReadiness": 6987,
          "measuring": 145301,
          "recovery": 0,
          "finalExport": 0,
          "cleanup": 0
        },
        "currentPhaseElapsedMs": 790
      },
      "operations": 2219,
      "recordedScheduleSamples": 563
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
      "reason": "metrics-oversight-lost",
      "lastApiAt": 1796322034928,
      "metricPolls": 25,
      "processSamples": 227,
      "maxEventLoopLagMs": 17873
    },
    "campaign": {
      "campaignDigest": "7051d57522effabd266abe61c35b47f47d540db6c18f9c15b4d5e1a3e7176d3a",
      "runId": "capacity100-prepared-stage-local",
      "status": "stopped",
      "carriedOperationMicros": 16902903,
      "carriedSetupMicros": 115000000,
      "newSetupMicros": 115000000,
      "newOperationCapMicros": 330000000,
      "chargedCostMicros": 76955572,
      "reservations": 2219,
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
    "syntheticProductionWriteRegistryOmitted": true,
    "mockPayloadAndIdentityJournalsUnderstateActualClientWork": true
  },
  "fixtureDisposed": true
}
```
