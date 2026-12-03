# Skutečné hodiny po optimalizaci kodéru – 3. prosince 2026

Celý místní průchod **neprošel**: 200 seedů, 298/2 113 akcí, 297,216 s,
metrics-oversight-lost. Úklid a odstranění syntetické fixture dokončené.
Jde o místní generátor, nikoli výsledek kapacity aplikace.

Všech 13 zdrojových hashů se ověřilo proti surovým Git souborům zdroje
500f7246255ebcf51f795ec540dd3d3799e3978b. sourceCommit v původním reportu zůstává working-tree, protože
měření začalo před commitem; níže uvedené bajty reportu se nepřepisují.
Původní JSON report SHA256: 80974d9e9a846b683e45a3679038b8925bc48fc1cc5a462d707e8e0a7986933c.

failure:null znamená strukturovaný STOP místo neobsloužené výjimky.
Bankovní manual-stop je obecné předání AbortSignal po ztrátě dohledu,
nikoli zásah vlastníka. Max. zaznamenané zpoždění event loopu 10 247 ms
není úplný důkaz každé nepozorované prodlevy. ChecksumMillis je podmnožina
digestMillis; nelze je sčítat. 6 357 056 447 B znamená kumulativní místní
přepisy, nikoli konečnou velikost uložených dat nebo síťový přenos.

Původní čtyři skutečné doklady a neexistence nového claimu znovu ověřeny.
Žádné nové cloudové volání, Auth, deploy či obnovení projektu.
[Souvislosti a další krok](../operations/CLOUD_CAPACITY_TEST_PREPARATION.md#canonical-real-clock-results).

## Původní redigovaný report

```json
{
  "kind": "capacity-local-real-clock-host-probe",
  "version": 1,
  "sourceCommit": "working-tree",
  "sourceInputs": [
    {
      "path": "tools/cloud_capacity_core.mjs",
      "sha256": "114a319d50c69112c798761bb6891d2866d27aab5fc10108233dec8fa18ca74f"
    },
    {
      "path": "tools/cloud_capacity_campaign.mjs",
      "sha256": "2b2769e2608e3ec706d8550a3fa272b342508698a9ae7a3c69c8e66a4615527a"
    },
    {
      "path": "tools/cloud_capacity_admission.mjs",
      "sha256": "ee42d2af15c12739bb6f53f718f966011b12a52b973ecc9c071b4d63277d2bc6"
    },
    {
      "path": "tools/cloud_capacity_stage.mjs",
      "sha256": "24eeffa8e98426fefe5a5e8585559e695cca59a4a3bbddb51e0de60d1d004ef7"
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
      "sha256": "14135ac12659fb980e0ca03872e426ba00594d7856017188928b3426cf085e7f"
    },
    {
      "path": "tools/cloud_capacity_host_probe.mjs",
      "sha256": "40a623ff7ae2315d063b6ff81efe4cd01928130b94fdc2eaf3df91096527a790"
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
    }
  ],
  "scope": "Actual Date.now/setTimeout, fixed offered scheduler and recovery/export rules, real local supervisor and durable journals. Completed synthetic I/O yields a setImmediate macrotask to model network callback fairness without excluding CPU or journal cost. Synthetic payloads, identity, transport, write registry and provider results; no network or credentials. Not a cloud readiness, billing, latency or capacity result.",
  "realClock": true,
  "executionAllowed": false,
  "physicalProviderRequests": 0,
  "registeredAccounts": 0,
  "httpRequests": 0,
  "cloudCapacityVerified": false,
  "actualInvoiceVerified": false,
  "acceptedLocalHostMeasurement": false,
  "startTime": 1796314023062,
  "elapsedMillisLocal": 297216,
  "cpuUserMicros": 154157000,
  "cpuSystemMicros": 28782000,
  "rssBytesAfter": 266248192,
  "localCheckpointIO": {
    "v": 1,
    "kind": "capacity-local-checkpoint-io",
    "digestCalls": 108928,
    "digestMillis": 84097.33580000572,
    "checkpointAttempts": 9405,
    "checkpointWrites": 9405,
    "checkpointBytes": 6357056447,
    "checkpointFailures": 0,
    "checksumMillis": 68107.50320000172,
    "payloadSerializeMillis": 25608.55790000112,
    "ioMillis": 12049.120300000599,
    "renameRetries": 0,
    "classes": {
      "stage": {
        "checkpointAttempts": 7,
        "checkpointWrites": 7,
        "checkpointBytes": 592946,
        "checkpointFailures": 0,
        "checksumMillis": 11.488499999966507,
        "payloadSerializeMillis": 1.154999999996562,
        "ioMillis": 5.349899999940817,
        "renameRetries": 0
      },
      "bank": {
        "checkpointAttempts": 6540,
        "checkpointWrites": 6540,
        "checkpointBytes": 4991465593,
        "checkpointFailures": 0,
        "checksumMillis": 56461.74930000164,
        "payloadSerializeMillis": 20371.08780000119,
        "ioMillis": 8766.959800000022,
        "renameRetries": 0
      },
      "campaign": {
        "checkpointAttempts": 2604,
        "checkpointWrites": 2604,
        "checkpointBytes": 1362393301,
        "checkpointFailures": 0,
        "checksumMillis": 11564.23539999998,
        "payloadSerializeMillis": 5224.413099999789,
        "ioMillis": 3085.0249000005406,
        "renameRetries": 0
      },
      "ownership": {
        "checkpointAttempts": 1,
        "checkpointWrites": 1,
        "checkpointBytes": 168,
        "checkpointFailures": 0,
        "checksumMillis": 0.04060000000004038,
        "payloadSerializeMillis": 0.0024000000000796717,
        "ioMillis": 0.7277999999998883,
        "renameRetries": 0
      },
      "cleanup-escrow": {
        "checkpointAttempts": 4,
        "checkpointWrites": 4,
        "checkpointBytes": 1279,
        "checkpointFailures": 0,
        "checksumMillis": 0.2910000000290438,
        "payloadSerializeMillis": 0.01110000001995104,
        "ioMillis": 2.634900000085281,
        "renameRetries": 0
      },
      "supervision": {
        "checkpointAttempts": 45,
        "checkpointWrites": 45,
        "checkpointBytes": 406019,
        "checkpointFailures": 0,
        "checksumMillis": 15.961100000036822,
        "payloadSerializeMillis": 2.0931000000346103,
        "ioMillis": 39.88110000008601,
        "renameRetries": 0
      },
      "seed": {
        "checkpointAttempts": 201,
        "checkpointWrites": 201,
        "checkpointBytes": 1759258,
        "checkpointFailures": 0,
        "checksumMillis": 46.450500000064494,
        "payloadSerializeMillis": 8.25230000008014,
        "ioMillis": 145.9989999999816,
        "renameRetries": 0
      },
      "diagnostic": {
        "checkpointAttempts": 2,
        "checkpointWrites": 2,
        "checkpointBytes": 1881,
        "checkpointFailures": 0,
        "checksumMillis": 0.20089999999618158,
        "payloadSerializeMillis": 0.012099999992642552,
        "ioMillis": 1.4765999999362975,
        "renameRetries": 0
      },
      "report": {
        "checkpointAttempts": 1,
        "checkpointWrites": 1,
        "checkpointBytes": 436002,
        "checkpointFailures": 0,
        "checksumMillis": 7.085900000005495,
        "payloadSerializeMillis": 1.5310000000172295,
        "ioMillis": 1.0663000000058673,
        "renameRetries": 0
      }
    }
  },
  "failure": null,
  "counts": {
    "seedCompleted": 200,
    "measuredCompleted": 298,
    "peak": 36,
    "seedPeak": 1,
    "cleanupRequests": 1,
    "metricCounter": 21,
    "identityCounter": 301,
    "mockPortRequests": 101,
    "mockIoMacrotaskYields": 879,
    "elapsedClockMillis": 297227,
    "endpoints": {
      "getFeedPage": 208,
      "getReadStatePage": 90,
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
      "startedAt": 1796314023144,
      "heartbeatAt": 1796314303985,
      "stopReason": "manual-stop",
      "totals": {
        "attempts": 1950,
        "measureAttempts": 298,
        "lifecycleAttempts": 1652,
        "reads": 953800,
        "indexReadBatches": 2718,
        "writes": 112980,
        "deletes": 32500,
        "cpuMillis": 7470000,
        "gibMillis": 3735000,
        "egressBytes": 1022361600,
        "logBytes": 63897600,
        "costMicros": 68493358
      },
      "admissionPhase": "cleanup",
      "admission": {
        "phase": "cleanup",
        "phaseStartedAt": 1796314320120,
        "checkedAt": 1796314320120,
        "elapsed": {
          "preparation": 72545,
          "seed": 152840,
          "seededReadiness": 5954,
          "measuring": 65637,
          "recovery": 0,
          "finalExport": 0,
          "cleanup": 0
        },
        "currentPhaseElapsedMs": 157
      },
      "operations": 1950,
      "recordedScheduleSamples": 298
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
      "lastApiAt": 1796314284333,
      "metricPolls": 21,
      "processSamples": 205,
      "maxEventLoopLagMs": 10247
    },
    "campaign": {
      "campaignDigest": "5823356ed2a5b313115a8d1666fbe2a6808423267ab49049f82da2e36cc9bce5",
      "runId": "capacity100-prepared-stage-local",
      "status": "stopped",
      "carriedOperationMicros": 16902903,
      "carriedSetupMicros": 115000000,
      "newSetupMicros": 115000000,
      "newOperationCapMicros": 330000000,
      "chargedCostMicros": 68493358,
      "reservations": 1950,
      "actualInvoiceVerified": false,
      "liveAuthorized": false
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
