# Registrace – konečný protokol samostatné DEV přípravy14.12.2026

[Postup a hranice](REGISTRATION_PROTECTION_DEV_ROLLOUT.md#dev-preparation-complete) ·
[Stav projektu](../PROJECT_STATUS.md)

Následující sanitizovaný záznam je dokumentace skutečného výsledku, nikoli
spustitelný plán, přihlašovací údaje nebo důkaz dokončeného klientského pilotu.
Původní projektový IAM404 neprokazoval absenci Google spravované identity.
Potvrzené je její přesné projektové oprávnění; přímý privátní stav účtu se
nevydává za pozorovaný. Ostatní konfigurace, původní checkpoint a režimy OFF
byly porovnané čtením. Živý registrační pilot zůstává otevřený.

```json
{
  "version": 1,
  "checkedAt": "2026-12-14T19:37:11.459Z",
  "project": "shoutout-dev-46c81",
  "projectNumber": "696035472864",
  "operatorSource": "992900ccd1ea47b631cb44b4e8b27ec5025e94f0",
  "frontendDeploymentSource": "a12b7c47207dff126f396e64c66a5f16e83c3392",
  "publicArtifactSource": "992900ccd1ea47b631cb44b4e8b27ec5025e94f0",
  "hostingVersion": "84c28ff7331df646",
  "publicHashesVerified": 68,
  "hostingRedeployedForOperatorOnlyFix": false,
  "ci": {
    "id": 49367987580,
    "url": "https://github.com/MikeyBeatz/ShoutOut/actions/runs/49367987580",
    "conclusion": "success",
    "headSha": "992900ccd1ea47b631cb44b4e8b27ec5025e94f0",
    "toolsSeconds": 85
  },
  "localChecks": {
    "clientTests": 892,
    "toolTests": 1056,
    "agentTests": 37,
    "analyzerIssues": 0,
    "isolatedChromeSmoke": "NOT_COMPLETED",
    "releaseBuild": true
  },
  "auth": {
    "subtype": "IDENTITY_PLATFORM",
    "emailMode": "OFF",
    "appCheckMode": "OFF",
    "protectedHash": "8f2d5c7f88347f6ba9df856b28b11774c04850a6073735c415c49bac3475a1f1",
    "originalProtectedHash": "8f2d5c7f88347f6ba9df856b28b11774c04850a6073735c415c49bac3475a1f1",
    "protectedSettingsMatchOriginal": true,
    "ownAccountPermissions": {
      "disabledUserSignup": false,
      "disabledUserDeletion": false
    },
    "providersHash": "4472d1d837b6e0239ba0da16e19786329dccd795475433aaa2297f28f412b765",
    "appCheckKeyHash": "23d699e366764e3102eef40108cec32259443f93f3e33b0cc470629495cf7a64",
    "quotaHash": "9ad885b01b34b03c3b22baa19f16cebda525cf52b060621a2819341bb40b93d0"
  },
  "serviceAgent": {
    "email": "service-696035472864@gcp-sa-identitytoolkit.iam.gserviceaccount.com",
    "role": "roles/identitytoolkit.serviceAgent",
    "unconditionalProjectBindings": 1,
    "projectBindingConfirmed": true,
    "directIamAccountState": "NOT_DIRECTLY_OBSERVABLE",
    "otherIamBaselineHash": "227105fd9e16c2572f104d3fd951f1b0298cc47636c1a43720af4b6c8bc95656",
    "otherAgentRoles": []
  },
  "continuation": {
    "planDigest": "99b9918ec005cb786c74b1e2facd4a2ea096f83574043d9c183b9ce91487700a",
    "predecessorDigest": "1f16172400be39ab8fa14741efa7f32de3d23f591511b1fdd74349bf4a1e8d22",
    "predecessorUnchanged": true,
    "existingChildrenChecked": 1,
    "mode": "bind-existing-service-agent-only",
    "completed": [
      "upgrade",
      "identity"
    ],
    "pending": null,
    "auditStarted": false,
    "predecessorConsumptionCheck": "OPERATOR_READ_ONLY_CHECK_NOT_GLOBAL_AUTOMATED_LOCK"
  },
  "unchangedServices": {
    "functions": 38,
    "jobs": 2,
    "rules": 2,
    "eventFilterOrderNormalized": true
  },
  "pilot": {
    "newAuthUsersCreatedByThisSection": 0,
    "newContent": 0,
    "started": false,
    "authVerdictsObserved": false,
    "googleLinkedAccountProven": false
  },
  "cost": {
    "billingCurrency": "CZK",
    "monthlyBudgetCzk": 5000,
    "guaranteedSpendingCap": false,
    "actualMau": "NOT_OBSERVED",
    "actualInvoice": "NOT_OBSERVED",
    "sharedFreeAssessmentsRemaining": "NOT_OBSERVED",
    "modeledFreeRemainder": 0,
    "identityPlatformPersistsAfterOff": true
  },
  "registrationMilestoneComplete": false
}
```
