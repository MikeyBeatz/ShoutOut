# Registrace – řízené dokončení v DEV18.12.

[Stav](../PROJECT_STATUS.md) · [Priority](../TODO.md) ·
[Schválený rozsah](REGISTRATION_GUARD_CLOUD_2026-12-17.md#dev-pilot-proposal)

## Hranice a aktuální výsledek

Vlastník18.12. schválil celý DEV přechod: přípravu/testy, commit/push a úplné CI,
jediný nový runtime účet, omezenou Cloud IAM roli a32B secret, novou Function,
dva existující workery, kompatibilní web a nejvýše2 skutečně klientem založené
dočasné účty. Přesný cíl je pouze `shoutout-dev-46c81` / `696035472864`.
Nativní reCAPTCHA/App Check Auth zůstávají OFF/OFF. Google/Apple po MVP,
žádné jiné Functions, Rules, indexy, TTL, Scheduler, produkce/main/tagy.

Připravený operátor není důkaz cloudového nasazení. Dosud v tomto balíku
neproběhl živý zápis, IAM/secret, nový Auth účet ani aktivace. Aktuální
ověřený cloudový výchozí stav je [čtení18.12.00:06 SEČ](REGISTRATION_GUARD_CLOUD_2026-12-17.md#read-only-dev).
Další fáze se zapíší až podle skutečných výsledků.

## Místní operátor

- `registration_guard_setup.mjs` vytváří přesné nové zdroje s otiskem
  schváleného plánu. Role má jen4 schválená oprávnění a podmínku výchozí DB.
  IAM zápisy mají čerstvý etag a zachovávají všechny cizí vazby. Cizí objekt,
  širší grant nebo nesoulad důkazu znamená zastavení.
- Jediná verze nového klíče obsahuje base64 náhodných32B. Hodnota se nevypisuje
  a neukládá do plánu/journalu. Jen při ztraceném potvrzení addVersion smí
  operátor znovu přečíst tuto jedinou vlastní verzi, ověřit uložený fingerprint
  v RAM a hodnotu zahodit. Běžný čtecí transport tuto schopnost nemá.
- `registration_guard_dev.mjs` propojuje skutečné CLI přihlášení, serverový
  SDK a selektivní nasazení. Default je bez změn; zápisy potřebují explicitní
  příkaz a apply, přesný čistý zdroj a úplné CI. Oprávnění získává z existující
  CLI identity, bez privátních JSON klíčů.
- Trvalé plány/potvrzení leží v privátním ignorovaném
  `docs/local/registration-guard-window/` hlavní kopie. Všechny Git worktree
  sdílejí tentýž zámek; Flutter build je nesmaže. Artefakty/dependencies
  zůstávají v build, odkud lze vše znovu sestavit z ověřeného zdroje.
- Dva workery mají vlastní checkpointy v `*-workers.json`. Jejich CLI výsledek
  se při ztraceném potvrzení pouze smíří čtením přesného zdroje/revize;
  nejisté nasazení se neopakuje. Prerekvizita není vydávána za atomický zápis
  nového guardu. Neodeslaný guard tak nezablokuje odpojení Auth.
- `registration_guard_workers.mjs` porovnává archiv zdroje, prostředky,
  identity, secrets, spouštěče, původní přepínače, invoker, oboje Rules a joby.
  Před arm/attach vyžaduje100% traffic nové revize, RETIRED staré revize
  a skutečný záznam omezeného minutového čištění z nové revize.

## Okno, přijetí a návrat

Zřízení zdrojů a instalace závislostí neotevírají pilotní okno. Příkaz begin
vyžaduje připravený klient i výhradní administrativní okno; původní30minutová
mez se nezvyšuje. Samostatný proces dohledu musí být živý a čerstvě potvrzený
před install/stage/arm/attach. Startovat jej ve Windows skrytě.

Postup: install paused → aktualizace/proof obou workerů → stage endpointu →
arm → attach. Pro negativní pilot následně pause, jediný klientský pokus
o registraci bez vytvoření účtu, znovu arm. Dvě povolené registrace a jejich
e-mail/reset/přihlášení/vlastní úklid teprve při dostupném klientu; žádné
automatické právní souhlasy, admin ověření e-mailů či umělé plnění kvót.

`registration_guard_lifecycle.mjs` předá provoz pouze při výslovném přijetí
obou průchodů vlastníkem, serverovém důkazu a opětovném ověření aktivního
scope/workerů. Zápisy prepared → uzavřené okno → active jsou obnovitelné.
Předání neprovádí další Auth PATCH a neobnovuje kvóty. Přerušení před uzavřením
neznamená souhlas; po uzavření lze pouze doložit již skutečně aktivní stav.

Bez přijetí dohled při konci okna odpojí výhradně vlastní beforeCreate URI,
se zachováním ostatní Auth konfigurace; neznámou mutaci neopakuje.
Odpojení zůstává dostupné i po předání, bez GitHubu, DB, ZIPu a secret metadat.
Úplný výpadek hosta neznamená garantovaný autonomní návrat; záložní postup
je z ověřené kopie provést pouze detach. Bez doloženého návratu hook nepřipojit.

Při neúspěchu nejdřív detach, potom pause/seal/remove-endpoint podle skutečného
stavu. Nové zdroje lze uklidit až po prokázání nepoužívání a odstranění výhradně
vlastních IAM vazeb; cizí zdroje ani běžná retenční potvrzení se nemažou.
Odpojené/retired scope ponechá původní údržbě2h dokladů; žádné resetování.

## Ověření a otevřená část

Místní testy pokrývají ztracená potvrzení zřízení, souběh IAM, oddělené/částečné
aktualizace workerů, kontrolu zdroje/prostředků/doběhnutí, STOP/časový konec,
obnovu předání a pozdější odpojení. Úplná místní regrese prošla **1207/1207**
nástrojovými testy, dále **19+14** skutečnými Chrome scénáři proti simulovaným
RPC, s nulou živých Auth/assessment volání. Místní doba tools200,8s není
časem cloudového CI. Finální45 cílených kontrol zřízení/workerů/transportu,
7 kontrol předání a Functions lint prošly. Kontrola dokumentace/progress
prošla bez chyb. Původní neúspěšný místní záznam testu rozšířeného návratu
zůstává v build logu; příčinou byl neúplný testovací adaptér pro seal/remove,
po doplnění prochází i celá regrese. Skutečné cloudové oprávnění, signed Auth
obálka, studený start a živé čištění tím nejsou potvrzené. Výsledky úplného CI
a následujícího zřízení se doplní až po provedení; celé registrační kritérium
zůstává otevřené, váhy se nemění.

Skutečná čtecí zkouška následně odhalila odmítnutí obecného tokenového
credentialu metodou Admin getFirestore(app). Adaptér nyní používá stejný
serverový Firestore/OAuth2 vzor jako existující feedový operátor, s obnovením
krátkodobého CLI tokenu pouze v RAM. Nový test pracuje se skutečnými SDK
konstruktory a ověřuje i cache/obnovu/expiraci; všech11 setup kontrol prošlo.
Skutečné čtení nepřítomného syntetického technického scope pak prošlo,
bez zápisu či instalace. Nová inventura znovu potvrdila38 ACTIVE Functions,
3 servisní účty,2 joby, OFF/OFF a chybějící hook/secret/endpoint. CI50192653385
původního6083edb bylo zastavené před použitím zdroje; navazující přesný zdroj
potřebuje nové úplné CI. Žádné prostředky se kvůli této chybě nevytvořily.

[CI50193312589 zdrojece83bf9](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50193312589)
provedlo1208/1208 nástrojových testů za117,9s, ale celý krok překročil120s
před dokončením navazujícího Chrome bloku. Celé CI je **neúspěšné**, žádné
nasazení/zřízení. Odstraněné opakované spouštění Gitu v ne-Git testovacích
adresářích a opakované zakládání stejné read-only Git fixture nemění kontroly,
workflow ani časové limity. Současná oprava IAM porovnává v1/v3 bezpodmínkových
odpovědí podle skutečných vazeb, s povinnou v3 pro podmínky a zachováním etagu;
[Google dokumentuje návrat v1 bez podmínek](https://docs.cloud.google.com/resource-manager/reference/rest/Shared.Types/GetIamPolicyRequest).
Zřizovací fixture nyní tento skutečný protokol napodobuje.

Závěrečná kontrola orchestrace doplnila obnovu celého setup příkazu: nejdřív
se čtením vyřeší skutečný čekající krok, až pak se znovu ověří starší zdroje.
Test všech6 pozdějších ztracených potvrzení dokládá jediný původní zápis,
žádný druhý POST a dokončených7 potvrzení.12 setup kontrol prošlo.
CI50195089374 kandidáta608e4ad bylo před použitím zdroje zastavené; živé
prostředky stále nevznikly. Finální zdroj vyžaduje nové úplné CI.

API podklady: [vlastní role](https://docs.cloud.google.com/iam/docs/reference/rest/v1/projects.roles/create),
[servisní účet](https://docs.cloud.google.com/iam/docs/reference/rest/v1/projects.serviceAccounts/create),
[Secret metadata](https://docs.cloud.google.com/secret-manager/docs/reference/rest/v1/projects.secrets),
[přidání verze](https://docs.cloud.google.com/secret-manager/docs/reference/rest/v1/projects.secrets/addVersion).
