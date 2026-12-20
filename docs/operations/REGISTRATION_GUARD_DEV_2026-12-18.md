# Registrace – řízené dokončení v DEV18.12.

[Stav](../PROJECT_STATUS.md) · [Priority](../TODO.md) ·
[Schválený rozsah](REGISTRATION_GUARD_CLOUD_2026-12-17.md#dev-pilot-proposal)

## Hranice a aktuální výsledek

**20. 12. 2026** · [Pilot c90 prošel a ochrana je v DEV aktivní](#platform-guard-c90-result).
Vlastník ověřil odmítnutí během pauzy, obě registrace a vlastní úklid.
[Pozorování z konzole](#c90-client-observations) mají samostatnou diagnostiku.

[Při předchozím b43](#platform-client-cloud-47) prohlížeč dostal chybu 503
bez důvodu a proběhl návrat. Následovala [oprava](#platform-guard-denial-proposal)
a [srovnání pěti verzí](#platform-guard-denial-local).

[Předchozí pokus da3](#platform-client-message-mismatch) skončil obdobnou
hláškou bez zachycené odpovědi v prohlížeči. [Klientská oprava 86ad850](#platform-client-error-local-result)
prošla proti emulátoru. Skutečná odpověď z následujícího pilotu se od něj lišila.

**Předchozí uzavřený pokus19.12.:** [pilot ukončený po Logging429](#log-recovery-stopped-rate),
workery nasazené/ověřené, endpoint ani hook nevznikly. Okno bezpečně uzavřené,
0 registrací. Níže jsou předchozí etapy; žádná neotevírá další pokus.

**Předchozí živý pokus18.12.:** [nový pokus18.12.23:43–23:51 SEČ](#followup-stopped-log-proof)
potvrdil nasazení obou workerů, ale zastavil se na neplatném výběru polí
Logging API. Je uzavřený, bez hooku/endpointu a bez registrací.

**Předchozí pokus:** [pokus18.12.20:54–21:08 SEČ](#pilot-stopped-before-client)
se zastavil před klientskými registracemi. Scope je retired, okno uzavřené,
hook ani endpoint nevznikly. Níže uvedená dokončená příprava není živá akceptace.

**Navazující příprava:** [samostatný nový pokus připravený](#followup-preparation-complete),
zdrojdae2480/úplné CI50397093344 success a čtecí inventura prošly. Všechny3
instalační balíčky byly připravené. Následný nový pokus je uzavřený výše;
tato příprava sama není oprávnění k dalšímu automatickému pokusu.

**Nejnovější příprava19.12.:** [oprava log proof a další oddělený pokus](#log-recovery-preparation-complete)
má úspěšné přesné úplné CI, skutečnou čtecí inventuru a3 připravené balíčky.
Nové okno zatím neběží; potřebuje čerstvou připravenost vlastníka.

Vlastník18.12. schválil celý DEV přechod: přípravu/testy, commit/push a úplné CI,
jediný nový runtime účet, omezenou Cloud IAM roli a32B secret, novou Function,
dva existující workery, kompatibilní web a nejvýše2 skutečně klientem založené
dočasné účty. Přesný cíl je pouze `shoutout-dev-46c81` / `696035472864`.
Nativní reCAPTCHA/App Check Auth zůstávají OFF/OFF. Google/Apple po MVP,
žádné jiné Functions, Rules, indexy, TTL, Scheduler, produkce/main/tagy.

Připravený operátor není důkaz dokončené aktivace. [Skutečný DEV výsledek](#dev-result)
níže odděluje již zřízené prostředky/web od dosud nepřipojeného hooku.
[Čtení18.12.00:06 SEČ](REGISTRATION_GUARD_CLOUD_2026-12-17.md#read-only-dev)
zůstává původním výchozím stavem, nikoli současnou inventurou.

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
o registraci bez vytvoření účtu, potom detach → arm → attach. Arm vyžaduje
odpojený hook; samostatné arm s dosud připojeným hookem není přípustné.
Dvě povolené registrace a jejich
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

<a id="dev-result"></a>

## Ověřené CI a skutečný DEV výsledek

Zdroj **1fc57b08635bf40306115bfafeca9dc2216b3fcd** /
[úplné CI50196273109](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50196273109)
prošel všemi29 předepsanými kontrolami/buildu.1209/1209 tools,19+14 Chrome
scénářů, celý krok87s/120;344 provedených Functions testů,1100 případů této
prosté sady přeskočených bez emulátoru, navazující předepsané emulátorové sady
prošly samostatně. Skutečná release brána zřizovacího plánu ověřila přesné CI
i Git zdroj. Artefakt `5b1f85c5908c697f81d6291dc196949385cafddf0c5dfb4bc53b0c4597d5164e`,
operátor `938abce2615597af73c4769d58412bea724bcaba00c7082411070155a8185bb0`.

V DEV vznikly vlastní role se4 schválenými oprávněními, jediný servisní účet
s uniqueId `107157699547034465625`, nový secret/verze1 a přesná databázová
podmíněná vazba a secretAccessor. Hodnota klíče se nevypisovala ani neuložila
do Git/logu. Původní IAM vazby se zachovaly. Po prvním nejistém potvrzení účtu
GET doložil přesně označený účet; pokračování jej pouze smířilo, nevytvářelo
znovu. Plán `9dde69e2699b0930561104d056cb67d9e745d8603ee3d94727fac9195942eb9d`
má6/7 potvrzení, pending null, žádné časované okno. Privátní durable stav
je `docs/local/registration-guard-window/setup.json`.

Poslední krok narazil na GET404 čtení IAM účtu. Dokumentované správné
[POST getIamPolicy](https://docs.cloud.google.com/iam/docs/reference/rest/v1/projects.serviceAccounts/getIamPolicy)
vrátilo200 a etag prázdné politiky; testIamPermissions200 potvrdil již existující
actAs operátora. Další grant není potřeba. Opravený operátor nejdřív ověřuje
existující actAs a IAM účet čte správnou metodou jen při potřebě nového grantu.
Pouze čtecí dokončení po vlastním úplném CI zachová původní plán/markery,
šest potvrzení, jediný klíč i jeho verzi. Samostatný lokální `readyRelease`
váže opravený zdroj/CI na původní zřizovací doklad; nejde o další běh ani
novou kvótu. Povolí se jen před jakýmkoli pilotním oknem, po prokázaném
potomkovi zdroje1fc57b0 a kompletním opětovném čtení vlastních prostředků;
cloudové zápisy jsou v této větvi zakázané. Chybějící actAs skončí bez grantu.
Místních57 cílených kontrol transportu, dokončení, workerů a návratu prošlo;
zahrnují etag-only odpověď prázdné IAM politiky, odmítnutí nesprávného GET,
žádný grant při chybějícím actAs v čtecí větvi a nezměněný původní plán.

Kompatibilní web téhož1fc57b0 je nasazený: Hosting
**4649c83d389dd72d**, všech68 veřejných hashů včetně herní MP3 odpovídá
artefaktu. `.last_build_id` zůstává podle Hosting ignore jen místním markerem.
Ve **02:35:58 SEČ** bylo ověřeno38 původních ACTIVE Functions,4 servisní
účty, nový secret,2 joby a nezměněné oboje Rules/prostředky. Konfigurace webu
je shodná s předchozí; nativní OFF/OFF, beforeCreate null. Ověření:
`build/registration-dev-hosting-proof.json`. Žádný nový Auth účet nebo obsah,
žádný guard endpoint či jeho připojení. Functions/časovaný pilot až s klientem.

API podklady: [vlastní role](https://docs.cloud.google.com/iam/docs/reference/rest/v1/projects.roles/create),
[servisní účet](https://docs.cloud.google.com/iam/docs/reference/rest/v1/projects.serviceAccounts/create),
[Secret metadata](https://docs.cloud.google.com/secret-manager/docs/reference/rest/v1/projects.secrets),
[přidání verze](https://docs.cloud.google.com/secret-manager/docs/reference/rest/v1/projects.secrets/addVersion).

### Čtecí dokončení a nalezené pořadí filtrů

Zdroj **30883447fb007edfa59d2e249c4585f54d2b1076** má
[úplné CI 50203286640](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50203286640),
druhý pokus **success**, všech 29 předepsaných kontrol včetně sestavení.
První pokus provedl všech 1 212 nástrojových testů, ale celý krok překročil
120 sekund; zůstává zaznamenaný jako neúspěch. Druhý pokus stejného zdroje
prošel i s Chrome blokem za 118 sekund; workflow ani limity se neměnily.

Ve **03:25:17 SEČ** skutečný příkaz `complete-setup-readonly` dokončil
**7/7** potvrzení původního plánu, pending null, window null. Všechny cloudové
operace této větve byly pouze čtecí. Lokální readyRelease váže zdroj 3088344,
CI 50203286640 a původní plán; původní markery, šest starších potvrzení,
jediný klíč/verze a IAM vazby zůstaly zachované. Artefakt
`8e4f1000fa96357de9db944ddef5d0847c6ac4583ca61e465b41da96236f35c2`,
operátor `337cbd8399f7f04196a9d5f8a8ad0a82063bf249d3e3a2085b927edfdf6774b2`.

Příkaz dependencies následně správně zastavil nesoulad kontrolních metadat
před instalací nebo jakýmkoli cloudovým zápisem. Pět omezených čtení doložilo,
že API vrací stejné tři eventTrigger.eventFilters v různém pořadí; konkrétní
nepracovní Function enrichShoutGeography neměla žádnou jinou změnu. Původní
snapshot se nepřepsal. Oprava vypočte nejvýše šest přesných hashů permutací
stávajících tří filtrů a porovná je s původním hashem. Všechny ostatní bajty
metadat musí souhlasit; větší stará pole zůstávají porovnávaná přesně podle
pořadí. Při kontrole obou aktualizovaných workerů se rovněž normalizuje jen
pořadí filtrů. Nejde o nové oprávnění ani změnu spouštěče či baseline.

**59 cílených testů prošlo**, včetně všech šesti pořadí nad nezměněným starým
snapshotem a odmítnutí jiné hodnoty, operátoru, zdroje, prostředků i ostatních
metadat. Následných pět skutečných čtecích inventur s opravou prošlo proti
původnímu nezměněnému journalu, bez cloudových zápisů. Doklad je
`build/registration-dev-filter-order-readonly-proof.json`.
Oprava potřebuje vlastní úplné CI před použitím pro aktivaci.
Čtecí vzorky jsou v ignorovaném `build/registration-dev-environment-samples.json`;
nejsou dokladem nasazení nebo živého pilotu. Web a všech 38 Functions zůstávají
stejné, žádný nový Auth účet, endpoint, hook nebo časované okno nevznikly.

### Výsledek CI opravy pořadí filtrů

Zdroj **9404fe884c38a4d30fd7e831b97e1a0ad836bdcc** /
[CI 50210497438](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50210497438)
je **neúspěšný v obou pokusech**. Žádný zdroj tohoto opraveného operátoru
se nepoužil pro zřizovací mutaci, nové lokální release potvrzení ani aktivaci.
Původní zřízení 7/7 a readyRelease 3088344 zůstávají zachované.

- První pokus: všech **1 214/1 214** nástrojových testů prošlo za 119,6 s;
  dále prošlo 19 registračních a 14 auth-action Chrome scénářů. Celý krok
  přesto překročil předepsaný limit 120 s, CI proto neuspělo.
- Jediné opakování stejného zdroje: všech **1 214/1 214** prošlo za 125,7 s;
  19 registračních Chrome scénářů prošlo, auth-action blok byl přerušený
  timeoutem před svým dokončením. Následující integrační kroky se nespustily.
- Logy: `build/registration-dev-ci-9404fe8-failed.log` a
  `build/registration-dev-ci-9404fe8-attempt2-failed.log`. Časová diagnóza
  prvního pokusu je v `build/registration-dev-tools-timing-diagnostic.json`.
  Nejdelší jednotlivá lokální HTTP fixture trvala 52,7 s; nevznikl tím živý
  zátěžový provoz. Nová chyba v testované funkčnosti se v těchto sadách neprojevila.

Další opakování se nespouští. Stav není živě přijatý ani vydávaný za zelené CI.
Nativní režimy OFF/OFF, beforeCreate null, původních 38 Functions a prostředky
zůstávají zachované. Žádné nové Auth účty, e-maily nebo časované okno.
Závěrečná skutečná čtecí inventura **18.12.03:53:21 SEČ** znovu ověřila
všech 7 zřizovacích potvrzení, pending null, původní readyRelease 3088344,
38 ACTIVE Functions, oba joby, stejné Rules/prostředky i Hosting
4649c83d389dd72d. Žádný nový endpoint/hook nebo okno. Doklad:
`build/registration-dev-final-preparation-inventory.json`. Původní journal
zůstal byte-shodný, cloudové zápisy byly zakázané.

<a id="ci-time-budget-proposal"></a>

### Přesný návrh odstranění CI překážky – schválený

Změnit jedinou hodnotu v `.github/workflows/flutter.yml`: krok
**Test development tools**, `timeout-minutes: 2` → **5**. Příkaz
`npm run test:tools`, všechny testy, prohlížečové bloky, pořadí kroků,
úplná integrační sada, host i celkový 45minutový limit jobu zůstanou stejné.
Jde o maximální čas čekání kontrolního kroku, nikoli změnu aplikačních limitů.
V testech se nic nevynechá a původní neúspěchy se zachovají.

Vlastník výslovně schválil tento přesný rozsah. Provést tuto úzkou úpravu,
ověřit dosavadní kontroly
workflow/CI výběru a dokumentace, společně commit/push a nové úplné CI přesného
zdroje. Teprve při zeleném výsledku pouze čtením ověřit původní prostředky,
svázat nový ověřený zdroj se stejným zřizovacím plánem a připravit závislosti.
Potom pokračovat původním již schváleným DEV pilotem při připraveném klientu.
Další cloudové prostředky, účty nad původní dva, IAM, secrets, Rules, retence,
Scheduler, rozpočet, produkce/main/tagy se tím nerozšiřují.

[RELEASING, pravidla kontrolních bodů](RELEASING.md#development-checkpoints)
požadují: „Změnu workflow připravit a schválit jako konkrétní samostatný úsek“.
Proto jsme tuto změnu předložili zvlášť. Po souhlasu je upravená právě jedna
hodnota workflow; dosavadní neúspěchy a všechna testovací pokrytí zůstávají.
Všech **22 kontrol výběru CI a metrik** prošlo, kontrola dokumentace je bez
chyb a diff workflow obsahuje jen tuto jedinou hodnotu. Nové úplné CI
přesného zdroje je doložené níže; aktivace ochrany ještě neproběhla.

<a id="dev-preparation-complete"></a>

### Příprava dokončená – aktuální ověřený stav

Zdroj **ba97cfff485d85785013dddbc8a76637f71a15bb** má
[úplné CI 50233753792 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50233753792).
Skutečná release brána ověřila přesný Git zdroj, artefakt i všech **29**
povinných kontrol včetně sestavení. Prošlo **1 214/1 214** nástrojových testů,
**19+14** Chrome scénářů, **344** základních Functions testů a všechny předepsané
navazující emulátorové sady. V prosté základní Functions sadě bylo dalších
1 100 emulátorových případů přeskočených; jejich povinné sady proběhly samostatně.
Nástrojový krok dokončil za **116 s / 300 s**. Schválená jediná změna workflow
je limit tohoto kroku 2 → 5 minut, ostatní kroky, testy a celkových 45 minut
jobu zůstaly stejné. Původní neúspěchy 50210497438 se zachovaly.

Příkaz `complete-setup-readonly` poté znovu pouze čtením ověřil všech **7/7**
kroků původního plánu a zapsal lokální vazbu na nový ověřený zdroj/CI.
Původní plán, baseline, markery, jednotlivá potvrzení, jediný klíč/verze 1
a IAM granty se nezměnily. `dependencies` skutečně dokončil všechny tři balíčky:
nový guard a oba stávající workery; každá instalace má Firebase Functions
**7.4.0** a Admin **14.5.0** podle svého lockfile. Nejde o nové nasazení.

- Artefakt: `f1550345621321079b125140176ecb209264580bff307b2eb93788600bffbd6d`.
- Operátor: `9391900dfcea8f9034c0f25d6c822448f020723bc067e2d877e3ad6c22162aec`.
- Původní setup: `9dde69e2699b0930561104d056cb67d9e745d8603ee3d94727fac9195942eb9d`.
- Lokální readyRelease: `7f7890d9df57ffd7b7a254a76302b4abb0e10ce2c61a0f114803bb7154e99f60`.

Závěrečná čtecí inventura **18.12.2026 07:17:00 SEČ** potvrdila **38 ACTIVE**
původních Functions, oba joby, nezměněné oboje Rules/prostředky a Hosting
**4649c83d389dd72d**. Web zůstává zdroje 1fc57b0/CI 50196273109; jeho 68 veřejných
hashů včetně hudby bylo ověřeno dříve. Guard endpoint ani beforeCreate hook
neexistují, nativní režimy jsou OFF/OFF. Obě přesně plánované testovací adresy
jsou stále nepoužité. Žádné nové Auth účty, e-maily, obsah ani časované okno.
Při této dokončovací části byly cloudové zápisy zakázané.

Doklady jsou v ignorovaných `build/registration-dev-preparation-proof.json`,
`build/registration-dev-ci-ba97cff.json` a `build/registration-dev-ci-ba97cff-success.log`.
Čistá přesná kopie pro pokračování je `docs/local/releases/registration-guard-ba97cff`;
její source proof je v `build/registration-dev-source-proof.json` této kopie.
Sdílený durable setup zůstává v `docs/local/registration-guard-window/setup.json`.
Privátní `pilot-input.json` ve stejné složce má potvrzené CI a stejný původní
pilot/obě adresy; žádné heslo ani automatické právní přijetí se nepřipravovalo.

**Další krok:** až po připraveném klientu vytvořit čerstvé 30minutové okno,
spustit dohled, instalaci scope, oba workery a nový endpoint podle původního
schváleného postupu. Potom jediný odmítnutý pokus při pauze a nejvýše dvě
skutečné klientské registrace se společným e-mail/reset/přihlášení/vlastní
úklidovým průchodem. Teprve po živém přijetí vlastníkem předat do běžného
aktivního DEV režimu; při neúspěchu návrat původní Auth konfigurace.
Příprava je uzavřená, aktivace/pilot a celé registrační kritérium zůstávají otevřené.

<a id="pilot-stopped-before-client"></a>

## Pilot18.12. – zastavení před klientským průchodem

Vlastník potvrdil připravený anonymní prohlížeč. Původní čistá kopie ba97cff /
úplné CI50233753792, artefakt i operátor prošly skutečnou release bránou.
První pokusy o čtecí přípravu zastavila oddělená konfigurace CLI bez přihlášení;
po použití původních přihlášení čtení potvrdilo38 ACTIVE Functions, nepřipojený
hook, OFF/OFF a původní secret. Nic se kvůli přihlášení znovu nezřizovalo.

Nové30min okno mělo digest
`b029f05a94e55e309591bf7b825a2464d4a9535a02ce025a1a27781112d97a84`,
scope `dev-4d12db7700dc7d5145cc763bd99d23c2`, plánovaný konec21:24:01 SEČ.
Skrytý dohled byl spuštěný před první mutací. `install` vytvořil pozastavený
scope; stage uložil nejistý worker checkpoint a skončil `registration-dev-unconfirmed`.
Nové nasazení se neopakovalo. Obnova z checkpointu pouze ověřovala skutečný
poststate a skončila `registration-workers-worker-environment`.

Potvrzená fakta:

- Oba workery zůstaly ACTIVE na původních revizích, chybí nové maintenance/config
  položky. Celá jejich metadata odpovídají výchozímu stavu. Ostatní Functions,
  Rules, Hosting a oba Scheduler joby zůstaly zachované.
- Pouze validační CLI dry-run stejných dvou selektorů prošel včetně načtení
  `.env` a zdroje. Nevydává se za nasazení ani za opravu prvního pokusu.
- Čtení historie Functions operations pro období od20:50 SEČ vrátilo prázdný
  úplný výsledek bez další stránky. To neprokazuje konkrétní příčinu prvního
  zastavení; původní operátor nezachoval stdout/stderr dílčího CLI volání.
- Obě přesně plánované adresy jsou bez Auth účtu. Nový endpoint ani hook
  nevznikly, klient se k pokusu o registraci nedostal. Žádné automatické souhlasy,
  nové účty, e-maily nebo obsah.

Ukončení proběhlo původním operátorem: detach a pause již odpovídaly stavu,
seal dokončený, remove-endpoint potvrdil nepřítomnost endpointu a uzavřel okno.
Závěrečné čtení **18.12.21:06:10 SEČ** potvrdilo38 původních ACTIVE Functions,
oba workery s nezměněnými úplnými metadaty, OFF/OFF, chybějící hook a
scope paused/retired. Až poté byl zastaven konkrétní vlastní dohled.
Další potvrzení21:08:33 SEČ výslovně porovnalo i Hosting4649c83d389dd72d
a zachovaná úplná metadata obou workerů.
Nejistý worker checkpoint, původní potvrzení, klíč, IAM a technické doklady
zůstaly zachované; jejich historie ani lhůty se nepřepisovaly.

Místní podklady jsou v ignorovaných `build/registration-guard-pilot-final-proof.json`,
`build/registration-guard-pilot-final-confirmation.json`,
`build/registration-guard-pilot-worker-readonly-proof.json`,
`build/registration-guard-pilot-operations-proof.json`,
`build/registration-guard-worker-diagnostic.log` a durable scope souborech
`docs/local/registration-guard-window/`. Nezveřejňují se adresy ani tokeny.

**Další postup:** nejprve místně rozlišit selhání před spuštěním CLI, chybu
spuštěného procesu a úspěšný CLI návrat bez očekávaných cloudových metadat;
zachovat bezpečný diagnostický doklad a přidat regrese těchto tří větví.
Neměnit zákaz opakování nejistého nasazení ani znovuotevření tohoto okna.
Po ověřené diagnostice a přesném úplném CI připravit konkrétní jednorázový
návrh nového živého okna, který nepřipíše prvnímu zastavení nedoloženou příčinu.
Aktuální výsledek je zastavení, nikoli
živé přijetí ochrany; registrace/MVP-16 zůstávají otevřené.

<a id="worker-diagnostics-local-proposal"></a>

### Konkrétní místní návrh před dalším zdrojovým zásahem

- Doplnit do operátoru bezpečný doklad fází před CLI / proces spuštěn / proces
  dokončen a jeho exit statusu, se zachováním omezeného diagnostického výstupu
  bez přihlašovacích tokenů či obsahu secretů. Nekrátit první chybu jen na
  obecné unconfirmed; samotný úspěšný exit nenahrazuje cloudový worker proof.
- Automaticky ověřit preflight selhání, chybu spuštěného CLI, ztracené
  potvrzení a návrat0 s původní revizí. Zachovat checkpoint před mutací,
  zákaz slepého retry, původní30min okno i jeho uzavřenou historii.
- Připravit místní diagnostiku doloženého worker nesouladu, revizi,
  dokumentaci/evidenci, společný commit/push a úplné CI přesného zdroje.
  Příčinu bez podkladu neoznačovat za potvrzenou opravu.

Pouze místně/mock: žádné nové živé okno, nasazení, Firebase/provider volání,
Auth účty, IAM/secrets či změna prostředků/limitů/retence. Návrh neumožňuje
přepsat nejistý worker checkpoint a nový živý pokus se předloží zvlášť,
s výslovným rozlišením doložených příčin a nejistot. Jde o zpřesnění diagnostického kontraktu po tomto
zastaveném pilotu. Vlastník poté výslovně schválil pokračování v těchto krocích;
místní implementace a její ověření jsou oddělené níže.

<a id="worker-diagnostics-local-result"></a>

### Místní diagnostika worker nasazení – připravený výsledek

Větev `fix/registration-guard-worker-diagnostics` doplňuje samostatný lokální
`<scope>-worker-diagnostics.json`. Původní setup, worker checkpointy, přijatá
potvrzení a uzavřené okno se nepřevádějí ani nepřepisují. Diagnostika neumí
oprávnit nové nasazení, vymazat pending ani znovuotevřít uzavřené okno.

- Každý nový proces má původní trvalý worker checkpoint před spuštěním.
  Nový záznam rozlišuje odmítnutí preflight, uložený pending, požadované
  spuštění, skutečný OS spawn/PID, dokončení/selhání a následné ověření
  revize. Při restartu se zaznamená výsledek pouze čtecího smíření.
- Asynchronní Node `execFile` má stejné skryté okno a8MiB mez výstupu.
  Timeout se vypočítá z původního konce okna až po poslední autorizaci;
  pomalý preflight žádný čas nepřidá. Vypršení před spuštěním proces zakáže.
- Uchovávají se pouze fáze, návratový kód/signál, PID, otisk/počet bajtů
  stdout/stderr a předem určené kategorie chyb. Neukládá se raw výstup,
  argumenty, adresy, tokeny ani hodnoty prostředí/secretů. Neznámá chyba
  zůstane unclassified, nikoli odhadnutá konkrétní příčina.
- Historie má nejvýše64 technických záznamů, nic se netruncuje. Cizí plán,
  neznámé položky, vadný čas nebo podvržený úspěch zápis odmítnou. Jde jen
  o místní diagnostickou mez; žádný provozní limit/retence se nemění.
- Exit0 stále vyžaduje skutečný nový worker proof. Chybějící revize,
  ztracené potvrzení, timeout i selhání zápisu po spawn nechají původní
  pending bez automatického opakování. Společný maintenance proof má
  vlastní diagnostickou fázi, oddělenou od potvrzení jednotlivých skupin.
- CLI nyní zobrazí bezpečný konkrétní kód `registration-workers-*`,
  `registration-not-sent-*` a `registration-cli-*`, místo jeho dosavadního
  zkrácení na obecné unconfirmed. Volný text výjimky se nevypisuje.

Cílená regrese má92/92 (24s), včetně14 nových scénářů ve stávající povinné
worker sadě. Část používá skutečné krátké místní Node procesy: exit0 bez
revize, exit17 se syntetickými citlivými řetězci, chybějící executable,
timeout, ztracené potvrzení a selhání evidence po spawn. Ověřeno je i přesné
zbývající časové okno a nezměněný pending při odmítnutém opakování.
Celá nástrojová unit sada prošla1231/1231 (192s). Navazující izolovaný Chrome
se při prvním spuštění v omezeném prostředí ukončil bez výsledku; tento celý
první složený příkaz proto není vykazovaný jako úspěšný. Samostatný běh obou
Chrome sad mimo omezený sandbox prošel19/19 a14/14, se skutečným SDK12.19.0
a0 živými Auth/assessment požadavky. Finální worker sada22/22 prošla také po
zjednodušení klasifikačních regexů na hledání pevných výrazů. Workflow, jeho
limity ani povinné testy se nemění. Přesné úplné CI je doložené níže.

Původní důvod prvního zastavení18.12. nelze zpětně určit z neuchovaného
CLI výstupu; tento výsledek jej nevydává za opravený deployment. Nové zdrojové
soubory jsou zahrnuté do otisku operátoru a Git/CI brány. Zde se nedělají
žádná Firebase/provider volání, živé zápisy, nasazení ani další testovací
účty. Před novým živým pokusem je nadále nutný konkrétní schválený plán,
který zachová původní uzavřenou historii a výslovně přizná tuto nejistotu.

Zdroj **c93cd98993d40aa2a4d7bc0d5680ecccd3b10068** je pushnutý a má
[úplné CI50382813516 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50382813516).
Skutečná release brána ověřila přesný čistý Git zdroj, všech29 povinných
kontrol/build, neaktivní backendový artefakt a nový otisk operátoru.
Artefakt: `28f004f76842bc3bb7483d910701492ec872b2caf7a9c5b55b0b470afd03ee27`;
operátor: `d1bf674e7e85d602092a22ccb070608527c0fa953559fe8097891a22175cfff6`.
Místní důkaz je v ignorovaném `build/registration-worker-diagnostics-ci-proof.json`.
Dokumentační uzavření není další nasazovaný zdroj. Žádné cloudové změny,
Firebase/provider požadavky ani nové okno se v tomto místním balíku neprovedly.

<a id="next-pilot-after-diagnostics-proposal"></a>

### Navazující společný návrh – samostatný nový pilot po diagnostice

Vlastník tento celý navazující rozsah18.12. výslovně schválil. Jeho provedení
se eviduje samostatně [níže](#followup-local-result); schválení samo neotevírá okno:

1. Připravit řízené jednorázové pokračování po doloženě uzavřeném pokusu:
   zachovat původní setup/plán, všech7 potvrzení, nejistý worker checkpoint
   i retired scope. Nový pokus dostane vlastní scope, digest a30min okno;
   staré záznamy se nepřepíšou na úspěch a jejich příkazy se neodešlou znovu.
   Znovu použít jen doložené původní runtime identity a jedinou verzi klíče.
2. Doplnit testy souběhu, restartu a uzavření, dokumentaci/evidenci, společný
   commit/push a úplné CI přesných přípravných/aktivačních zdrojů. Potom nová
   pouze čtecí inventura přesného DEV cíle, původních zdrojů a obou nepoužitých
   adres. Při nesouladu neotevírat okno ani nemanipulovat s původním stavem.
3. Jen `shoutout-dev-46c81 /696035472864`: v novém hlídaném okně dva původní
   workery a jeden nový registrationCreateGuardDev, podle původního pořadí
   install paused → worker/source/drain/minutový cleanup proof → endpoint →
   arm/attach. Node22/europe-west3/CPU1/min0/max1/concurrency1/256MiB;
   endpoint7s a workery60s. Žádné nové IAM/secrets, indexy, Rules, plánovače
   či změna prostředků. Dříve připravený job6 může být ve společném worker
   zdroji, ale nový přezdívkový příjem i jeho capability zůstanou vypnuté.
4. Zachovat100 create rezervací/hod společně,10/hod/IP a původní2h technické
   lhůty, nativní OFF/OFF. Bez resetování kvót. Test předem neprohlašovat za
   opravu neznámé první chyby: pokud nasazení znovu selže, uložit nové důkazy,
   ukončit pokus a neopakovat jej automaticky.
5. Okno otevřít až s připraveným vlastníkem. Nejvýše původní2 klientské účty
   na již připravených adresách, jeden odmítnutý pokus při pauze bez Auth,
   osobní/Business registrace, skutečné e-mailové ověření, reset/přihlášení/
   odhlášení a vlastní smazání/zrušení žádosti. Bez obsahových fixture,
   automatických právních souhlasů, admin ověřování e-mailu nebo dalších účtů.
   Předání do běžného DEV až po výslovné živé akceptaci; při neúspěchu
   detach/pause/seal a ověřené uzavření, se zachováním původní historie.

Nový souhlas byl potřeba kvůli novému řízenému pokračování a živému oknu po
uzavřeném pokusu; předchozí diagnostický souhlas byl výslovně pouze místní,
bez dalšího živého pokusu. Schválený návrh nepovoluje produkci, main, nové role,
další prostředky ani změny obecných retenčních lhůt. Ruční kroky až na konec
přípravy; vlastník nyní nemusí nechávat otevřený prohlížeč.

<a id="followup-local-result"></a>

### Nový oddělený pokus – místní příprava

Větev `fix/registration-guard-followup` přidává jediný pevně vymezený
`followup.json`. Původní `setup.json`, jeho7 potvrzení, uzavřený scope a
nepotvrzený společný worker pending zůstávají beze změny. Pokračování není
zpětné potvrzení nasazení ani opakování starého příkazu. Příčina prvního
ukončení CLI dál není doložená; nová diagnostika ji má zachytit při případném
dalším selhání.

- `prepare-followup` vyžaduje čistý přesný zdroj s úplným CI, původní
  setup/digest, ukončený původní dohled a neměnné původní záznamy. Při prvním
  uložení čtecí inventura ověří všech7 původních prostředků, přesné workery,
  IAM, Hosting/Rules/job, OFF/OFF, chybějící hook/endpoint a obě nepoužité adresy.
- Transakční čtení starého scope vyžaduje paused/retired, uložený počet0
  a žádný IP ani receipt dokument. Ani změna hodinového okna nesmí skrýt
  starý nenulový počet; tato kontrola nic nemaže ani nenuluje.
- Nový místní záznam váže původní doklady, zdroje, pilotní vstup a nový
  release jejich otisky. Zámky a bezpečný replay po ztraceném místním ACK
  zachovají tentýž pokus; nevznikne třetí pokus ani nové časové okno.
- Navazující `dependencies`, `begin`, `step`, `watch` a `handover` musí
  výslovně vybrat `--followup`. Libovolný soubor/target vybrat nelze.
  Před otevřením okna proběhne znovu čerstvá inventura. `begin` navíc vyžaduje
  aktuálně připraveného vlastníka a výlučnou administraci.
- Dopředné kroky vyžadují nezměněné původní doklady. Nouzové odpojení,
  pauza/uzavření/odstranění endpointu a dohled nejsou závislé na jejich
  dostupnosti; dál ověřují vlastní plán a původní bezpečnostní brány.
- Windows již znovupoužil PID původního Node dohledu pro jiný proces.
  Čtecí ověření obrazu a času vzniku procesu rozlišuje tuto situaci;
  žádný cizí proces se neukončuje. Neprokazatelná inkarnace pokračování zastaví.

Nová sada má12 cílených testů skutečných místních journalů, souběhu,
ztraceného ACK, změny dokladů/aliasů, nouzového návratu a PID reuse.
Společná cílená sada60/60 a finální cloud/worker sada56/56 prošly.
Emulátorové instalační/Rules ověření prošlo12/12 bez vynechání; kontroluje
i nezměněný updateTime po čtecím odmítnutí použitého scope. První běh
narazil na přístup k výchozí CLI konfiguraci v sandboxu, druhý odhalil
chybu použití `updateTime` v novém testu. Obě selhání jsou zachovaná
v místních logách; finální izolovaný běh je samostatný důkaz.
Lint Functions je čistý. Celá nástrojová unit sada prošla1243/1243 (215s).
Složený příkaz poté skončil na ukončeném Chrome procesu v sandboxu; jeho
neúspěšný výsledek se zachovává. Samostatné izolované Chrome běhy mimo
sandbox prošly19/19 a14/14, SDK12.19.0,0 živých Auth/assessment požadavků.
Povinné testy a limity workflow se nemění. Přesné úplné CI ještě zbývá.

Místní ověření skutečných původních souborů potvrdilo nezměněné bajty a
platnost převzetí; použilo syntetický nový release pouze v paměti,0 cloud
požadavků, bez uložení `followup.json`. Není to živá inventura ani release
brána. Zatím žádné nasazení, nové okno, Auth účet, změna kvóty nebo DEV dat.
Další krok: dokončit společné kontroly a Git/CI, potom pouze čtecí příprava
odděleného pokusu a jeho závislostí. Živé okno až po čerstvém potvrzení
připraveného vlastníka; celé AU-01/MVP-15/16 zůstává otevřené.

<a id="followup-preparation-complete"></a>

### Dokončená příprava nového pokusu –23:35 SEČ18.12.

Zdroj **dae2480c9b5c927b4fde584337b31122a6d64e7a** je pushnutý a má
[úplné CI50397093344 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50397093344),
všech29 povinných kontrol/build. Skutečná release brána znovu ověřila přesný
čistý zdroj, artefakt `fad5a06887cd9e4a415eb4abfbcdf0944fce7ba5ae69f4f9fae54b5f75e9a593`
a operátor `8c7deb0fa8ef1cb3dd2d420b1b7300ced025fc9886f24756129feed99e255d2f`.
Doklad: ignorovaný `build/registration-followup-ci-proof.json`.

Pouze čtecí `prepare-followup` z čisté zmrazené kopie
`docs/local/releases/registration-guard-dae2480` prošel bez replaye.
Ověřil všech7 původních prostředků a nezměněný DEV:38 ACTIVE Functions
včetně původních worker metadat/IAM, Hosting4649c83d389dd72d, oboje Rules,
oba joby, OFF/OFF a chybějící hook/endpoint. Starý scope je paused/retired,
uložený počet0 a žádné IP/receipt dokumenty. Obě původní pilotní adresy
stále nepatří žádnému Auth účtu; žádná nová adresa nebyla přidána.

Vznikl pouze místní `docs/local/registration-guard-window/followup.json`:
digest `63d9b53267b361b0b1c93d3ffb5bb73613b4483dc44a9929e8d6d8e864ab98c8`,
window null. Původní setup/7 potvrzení, worker pending i uzavřený scope
zůstaly zachované. Původní malý stav společného `window.json` je navíc
uložený v původu nového záznamu; společný aktivní slot bude existující
protokol moci použít pro nový plán teprve po otevření nového okna.
Staré uzavřené příkazy se tím znovu nezpřístupňují.

`dependencies --followup` zopakovalo čtecí kontroly a připravilo všechny3
místní instalační balíčky s uzamčenými závislostmi, mimo časované okno.
Finální místní ověření23:35:20 SEČ potvrzuje čistý přesný release zdroj,
vazby všech původních souborů, zachovaný pending,3 připravené balíčky a
dosud neotevřené okno. Doklady: `build/registration-followup-readonly.log`,
`build/registration-followup-dependencies.log` a
`build/registration-followup-readiness-proof.json` (vše ignorované).

**Skutečný dopad tohoto balíku:** čtení DEV a místní příprava,0 cloudových
zápisů,0 nových Auth účtů, žádné nasazení ani nový scope/hook/časové okno.
První původní příčina nasazovacího selhání zůstává neznámá; příprava ji
nevydává za opravenou ani za úspěšný pilot. Předchozí neúspěšné logy zůstaly.

Další krok až po čerstvé připravenosti vlastníka: z téže čisté kopie
`begin --followup --client-ready --exclusive-admin`, nový samostatný dohled,
schválené install/stage/source/drain/minutový proof/endpoint/arm/attach a
ruční pilot na původních2 adresách. Předání do běžného DEV až po výslovné
živé akceptaci; při neúspěchu původní postup odpojení/pauzy/uzavření.
Další pokus se automaticky nezakládá. MVP-15/16 nadále otevřené, váhy beze změny.

<a id="followup-stopped-log-proof"></a>

### Nový pokus zastavený na log proof –18.12.23:43–23:51 SEČ

Po výslovné připravenosti vlastníka vznikl nový plán
`9f0611fe8e2795dff57d62267ed266325bd78031233105915a0207682c215939`,
scope `dev-f54836857a9c63dd77394f7686aa3aab`, původní30min mez zachovaná.
Čistý zdroj dae2480 /úplné CI50397093344 byl znovu ověřený. Samostatný skrytý
dohled byl připravený před instalací. Instalace paused scope dokončená.

Worker diagnostika prokazuje skutečný spawn, CLI exit0 s deploy-complete,
stderr0 bajtů a potvrzenou společnou skupinu obou workerů. Ledger má1 skutečné
potvrzení, pending null. Revize:

- `accountdeletionrequestcreateddev-00028-hop`
- `resumeaccountdeletionjobsdev-00033-voj`

Otisk zdroje obou je
`3d97a7903f307ab977e87520b383efea887f7ee2fbf3a74e40b5825ce4c83ab7`.
Následné čtení znovu potvrdilo zdroj, přesné prostředky/IAM, původní ostatní
přepínače a drain. První příčina starého neúspěšného CLI zůstává neznámá;
nový potvrzený deployment ji zpětně nepřepisuje.

Společná maintenance kontrola ale skončila `registration-workers-maintenance-log`.
Logging API vrátilo400 INVALID_ARGUMENT. Pozdější čtecí diagnóza23:52:30 SEČ
potvrdila BadRequest s neplatným výběrem polí uvnitř `jsonPayload` v URL
`guardWorkerLogUrl`; není to důkaz chybné worker údržby ani jejího úspěchu.
Mezi tím jedno diagnostické čtení vrátilo429 RESOURCE_EXHAUSTED; přesná
kvóta nebyla zjištěná. Žádné takové odmítnutí nebylo vydané za prázdný log
nebo maintenance proof. Raw API zprávy/logy, tokeny ani přihlašovací údaje
se neukládaly; uchovaly se bezpečné statusy/kategorie a původní neúspěšné logy.

Endpoint stage se vůbec neodeslal; arm/attach ani klientské registrace se
nezahájily. Dle schváleného postupu byl pokus ukončen bez automatického retry:
detach/pause beze změny, seal dokončený, remove-endpoint beze změny/okno uzavřené.
Poslední čtení23:51:33 SEČ prokázalo38 ACTIVE Functions, dvě uvedené nové revize,
stejný Hosting4649c83d389dd72d, oboje Rules a oba joby, OFF/OFF, žádný hook/endpoint,
nový scope paused/retired s uloženým počtem0 bez IP/receipt a2 nepoužité adresy.
Teprve poté byl zastaven konkrétní vlastní dohled PID10724 po ověření
executable a času vzniku; znovupoužitý PID prvního pokusu se neukončoval.

Původní setup/7 potvrzení a první nejistý worker pending zůstaly zachované.
Nový uzavřený plán a skutečné potvrzení workerů se nemažou ani nepřepisují.
Žádné nové Auth účty, e-maily či obsah. Dva nové worker releasy zůstaly
nasazené, nepravdivý návrat na původní worker revize se netvrdí. Nový
přezdívkový příjem/capability stále vypnuté. Současný přípravný operátor
nedovoluje třetí okno ani přepsání již přítomné guard konfigurace workerů.

Doklady (ignorované): `build/registration-followup-stage.log`, společný
scope worker ledger/worker-diagnostics, `build/registration-followup-stop-*.log`,
`build/registration-followup-closeout-proof.json`,
`build/registration-followup-maintenance-readonly.log`,
`build/registration-followup-maintenance-readonly-details.log` a
`build/registration-followup-maintenance-readonly-final.log`.
Nejde o živou akceptaci; MVP-15/16 zůstávají otevřené.

<a id="log-proof-recovery-proposal"></a>

### Navazující konkrétní návrh – oprava log proof a známých workerů

Vlastník celý navazující balík schválil. Provedení se eviduje [níže](#log-recovery-local-result);
schválení samo neotevírá další okno:

1. Opravit pouze čtecí projekci Logging API: vyžádat `jsonPayload` jako celek,
   dál vybírat jen známé technické počty v paměti. Zachovat přesný projekt,
   service/revision/message/časový filtr,5 záznamů a2MiB transportní mez.
   Žádné procházení cizích logů ani ukládání raw payloadů.400/429 zůstanou
   neúspěchem; rozlišit jejich bezpečný kód bez automatického retry mutací,
   resetování kvót či prodloužení30min okna.
2. Přidat regrese skutečně odmítnutého field selectoru, úspěšného čtení,
   prázdného/opožděného logu,400/429, cizí revize a chybných počtů. Potvrdit
   opravený dotaz pouze čtením DEV, se zachováním případné rate-limit pauzy.
3. Připravit právě jeden další oddělený plán nad nyní potvrzenými workery:
   převzít pouze přesný známý source/config/IAM a retired/nepoužitý scope
   tohoto uzavřeného pokusu, zachovat oba dosavadní plány i všechny pending/
   receipt doklady. Neznámá guard konfigurace dál odmítnutá. Aktualizovat
   pouze vlastní prokázané scope vazby, žádné implicitní znovupoužití kvóty.
   Testy souběhu, restartu, ztraceného ACK, záměny plánu a bezpečného odpojení.
4. Společná dokumentace/evidence, commit/push a úplné CI přesných zdrojů.
   Po fresh čtecí inventuře a nové připravenosti vlastníka jen jeden další
   DEV pilot v shoutout-dev-46c81 /696035472864: stejné2 workery a nový guard,
   původní prostředky/pořadí/proof/dohled/30min mez, nejvýše původní2 klientské
   účty na stále nepoužitých adresách. Bez nové role/IAM/secretu, Rules,
   indexů, Scheduleru, obsahových fixture, automatických právních potvrzení,
   změn retence nebo produkce/main. Nativní OFF/OFF a100/h +10/h/IP zachovat.
5. Handover až po skutečných ručních průchodech a výslovné akceptaci;
   při dalším neúspěchu znovu pouze bezpečné uzavření, ne automatický další pokus.

Nový souhlas vyžaduje nový jednorázový pokus po uzavření i kompatibilní
převzetí již nasazených workerů. AGENTS.md: „při podstatném rozšíření si
vyžádej nový souhlas“. Tento souhlas už byl udělen; rutinní kroky se znovu
neschvalují. Okno se otevře teprve při čerstvé připravenosti vlastníka.

<a id="log-recovery-local-result"></a>

### Oprava log proof a známých workerů – příprava19.12.

Balík ve větvi `fix/registration-guard-log-recovery` opravuje projekci na
`entries(timestamp,resource,jsonPayload),nextPageToken`. Projekt, konkrétní
service/revision/message/časový filtr,5 záznamů a2MiB mez zůstávají. V paměti
se ověří a vrátí pouze známé počty; raw payload ani raw API chyby se neukládají.
400 a429 mají odlišné bezpečné kódy a zůstávají neúspěchem bez automatického
opakování. Vadné200, více než5 záznamů, cizí revize a neplatné počty nejsou důkaz.

**Skutečné pouze čtecí ověření19.12.00:03:32 SEČ:** opravený dotaz na
resumeaccountdeletionjobsdev-00033-voj vrátil200 a skutečný záznam
18.12.23:03:05 UTC s rozpočtem16, scanned0/removed0. Proběhl právě1 požadavek,
0 cloudových zápisů, bez raw payloadu. Doklad je ignorovaný
`build/registration-log-recovery-readonly-proof.json`. Toto čtení není nový
pilot ani zpětné přijetí předchozího neúspěšného pokusu.

Nový pevný `log-recovery.json` smí převzít pouze oba doložené uzavřené
pokusy a přesné potvrzení nasazení workerů. Kopie předchozího plného okna je
součástí jeho původu, aby nouzové odpojení nebylo závislé na dostupnosti
starých souborů. Dopředné kroky vyžadují celý nezměněný původní řetězec,
zastavené oba dohledy a stejné2 adresy. Při prvním uložení a před dependencies/
begin se čtením ověří oba retired/nepoužité scope, aktuální přesné worker
revize/zdroj/config/IAM/drain, OFF/OFF, nezměněný web/Rules/job a skutečný
maintenance log. Replay vrátí stejný záznam s freshReadOnly:false, nikoli nové okno.

`--log-recovery` je výslovný selektor pevného souboru, nesmí se kombinovat
s `--followup` ani použít pro opakování setup/IAM/secret kroků. `begin` dál
vyžaduje client-ready/exclusive-admin. Nové okno má vlastní scope/digest;
původní potvrzení a historie se nemažou, kvóty se nenulují.

Převzetí prostředí workeru rozpozná jen dvě vlastní guard položky přesně
odpovídající uzavřenému plánu/contextu. Zachová jiná SHOUTOUT nastavení a
vymění pouze ověřený scope. Neznámý prefix, změněný runtime účet/klíč/secret,
neúplná konfigurace, původní scope či chybné pořadí plánů se odmítnou. Před
prvním skutečným odesláním CLI se znovu porovná aktuální worker metadata/IAM
se snapshotem begin; existující pending/receipts dál vyžadují nové source proof,
ne automatické opakování. Převzatá vazba je v novém okně uložená a kontrolovaná.

Cílené sady: Logging/worker12/12, adoption8/8, společná adoption/cloud/worker42/42,
integrační worker/followup/readiness80/80, nový journal11/11 a dev/journal14/14.
Celá nástrojová unit sada včetně později doplněné kontroly prvního odeslání
prošla1270/1270 (199s). Navazující Chrome v sandboxu skončil bez výsledku,
proto složený příkaz není vydávaný za úspěšný. Samostatné izolované Chrome
běhy mimo sandbox prošly19/19 a14/14, SDK12.19.0,0 živých Auth/assessment
požadavků. Nezávislá závěrečná revize nenašla další blokující problém.
Povinné nové sady a modul jsou součástí běžného test:tools i otisku operátoru;
workflow a jeho meze se nemění.

Převzetí skutečných soukromých parent souborů bylo ověřené pouze v RAM se
syntetickým novým releasem, bez cloud požadavků/persist. Všech10 původních
souborů byte-identických; descriptor134704B, s velikostí předchozího okna192575B,
pod mezí262144B. Nejde o skutečnou release/CI bránu. Doklad je
`build/registration-log-recovery-parent-ram-proof.json` (ignorovaný).

Zatím žádné nové okno, scope, Auth účty ani nasazení tohoto balíku. Další krok:
společný commit/push a úplné CI přesného zdroje, potom
čtecí příprava z čisté zmrazené kopie. Nový ruční pilot až s nově připraveným
vlastníkem; dřívější „připraven“ se po uzavření nepřenáší. MVP-15/16 otevřené.

<a id="log-recovery-preparation-complete"></a>

### Oprava log proof a další příprava dokončené –19.12.00:40 SEČ

Zdroj **2d3ed8af16b93393d492df310e8ddba9d1faa8f7** je pushnutý a má
[úplné CI50407912510 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50407912510),
všech29 povinných kontrol/build ověřených skutečnou release bránou. Čistá
zmrazená kopie: `docs/local/releases/registration-log-recovery-2d3ed8a`.
Artefakt `37b923033c595ee3f8336b4ca3614152cb5941bcb702646c218e73c9ab2dce1b`;
operátor `bd866effcb9a12d6d38be241b293630bafbc38fcc2851d4844a12ce7e80598b4`.
Doklad: ignorovaný `build/registration-log-recovery-ci-proof.json`.

Pouze čtecí `prepare-log-recovery` prošlo bez replaye, freshReadOnly:true.
Ověřilo původní setup/7 potvrzení, oba uzavřené retired/nepoužité scope,
skutečný zdroj/IAM/config/drain obou přesných worker revizí,38 ACTIVE
Functions, nezměněný web/Rules/oba joby, OFF/OFF, žádný hook/endpoint a2
původní nepoužité adresy. Opravené čtení prokázalo skutečný maintenance běh.
Žádné změny IAM, secretu, kvót, účtů nebo prostředí se tímto čtením neprovedly.

Vznikl pouze místní `docs/local/registration-guard-window/log-recovery.json`,
digest `3d1a0d04a124f1d1c831893d0a6a8c3da04cb0b1bd1ae58692115765c013209f`,
window null. `dependencies --log-recovery` čtecí kontroly zopakovalo a
připravilo všechny3 místní instalační balíčky s uzamčenými závislostmi.
Závěrečný doklad00:40:11 SEČ potvrdil čistý release,10 původních souborů
byte-identických proti snapshotu před přípravou, zachovaný první pending
a druhé skutečné worker potvrzení. Oba staré plány zůstávají uzavřené;
nový scope ani jeho instalace/endpoint/hook dosud nevznikly.

Doklady (ignorované): `build/registration-log-recovery-prepare.log`,
`build/registration-log-recovery-dependencies.log`,
`build/registration-log-recovery-parent-file-hashes.json` a
`build/registration-log-recovery-readiness-proof.json`.
Místní změny dokumentace po tomto zdroji nejsou další nasazovaný release.

**Další krok až po novém „připraven“ vlastníka:** z uvedené čisté kopie
`begin --log-recovery --client-ready --exclusive-admin`, nový samostatný
skrytý `watch --log-recovery --apply`, potom schválené install/stage/proof/
arm/attach a paused odmítnutí, obě klientské registrace a vlastní úklid.
Vše s původním setup digestem; bez dalších účtů/fixture,30min mez a původní
prostředky. Handover až po výslovném živém přijetí. Zatím0 cloudových zápisů,
nasazení a nových Auth účtů tohoto balíku; ruční pilot/MVP-15/16 zůstávají otevřené.

<a id="log-recovery-stopped-rate"></a>

### Pilot19.12.07:27–07:35 SEČ – bezpečně uzavřený na Logging429

Po novém „připraven“ proběhl preflight. První pouze čtecí běh dostal metadata503;
místní kontrola prokázala recovery window null a předchozí globální okno closed.
Po krátké pauze proběhlo jedno nové čtecí ověření, bez opakování mutace či
prodloužení časové meze. Oba logy jsou zachované zvlášť. Nové okno pak vzniklo
plánem `40c1d2f6270439e36be7000abee5a64972ef8dca316be3ba0f18a0ff71bba404`,
scope `dev-ec0bb3a0287551ed7db043b228fae174`, původní30min mez nezměněná.
Samostatný skrytý dohled PID5248 byl spuštěný před install/stage.

Instalace paused scope dokončená. CLI obou workerů skutečně běželo
06:28:37.361–06:30:20.632 UTC, exit0/deploy-complete, stderr0 bajtů.
06:30:23.647 UTC prošel společný source/config/IAM/resource/drain proof;
worker ledger má1 skutečné potvrzení a pending null. Revize jsou
accountdeletionrequestcreateddev-00029-pun / resumeaccountdeletionjobsdev-00034-zib,
společný otisk zdroje
`11d94fa234bcd9b62f345e47698ed919dc7b9e9fb0955235480087e5e7ba14f7`.

Následující čekání na maintenance skončilo06:31:01.290 UTC kódem
`registration-workers-maintenance-log-http-429`. Nešlo o původní chybný field
selector, ten je opravený. Od potvrzení workerů uplynulo37.643s; smyčka má
nejméně5s pauzu a mohla tedy v této fázi provést nejvýše8 Logging čtení.
Přesný počet ani provider ErrorInfo se neukládaly.429 nebyla vydána za prázdný
log nebo úspěch a žádné nasazení se automaticky neopakovalo.

Endpoint stage se neodeslal. Arm/attach, paused signup ani registrace nezačaly.
Podle schváleného postupu proběhly detach/pause beze změny, seal dokončený,
remove-endpoint beze změny a globální okno closed. Čtení06:34:36 UTC potvrdilo
38 ACTIVE Functions, oba nové workery/source/IAM/drain, stejné Rules/Hosting/
joby, OFF/OFF, žádný hook/endpoint a nový scope paused/retired/počet0 bez IP/
receipt. Obě původní adresy stále nepoužité. Teprve poté byl zastaven vlastní
Node dohled5248 s ověřením executable a času vzniku; uzavření doložené.
Staré záznamy/pending/receipt všech předchozích pokusů zůstaly zachované.

Pouze čtecí Service Usage inventura06:33:46 UTC potvrdila Logging read_requests:
default/effective60 za minutu na projekt i projekt/uživatele, bez consumer/admin
override. Tím není prokázané, který limit/consumer způsobil konkrétní429.
Statická revize CLI15.31.0 nenašla entries:list v deploy cestě Functions;
úspěšný CLI debuglog se standardně odstraní. Vyčerpání samotným deploy CLI
se netvrdí. Po více než4 minutách bez Logging čtení jediný dotaz06:36:35 UTC
vrátil200 a maintenance aktuální revize (06:36:05 UTC, budget16/scanned0/removed0).
Přechodná nedostupnost je doložená; původní okamžik selhání se nepřepisuje na úspěch.

0 nových Auth účtů, e-mailů či obsahových fixture,0 ručních průchodů. Dva nové
workery zůstaly nasazené; návrat na předchozí revize se neprovedl ani netvrdí.
Přezdívkový příjem/capability zůstávají vypnuté. MVP-15/16 nadále otevřené.

Ignorované doklady: `build/registration-log-recovery-begin.log`,
`build/registration-log-recovery-begin-read-retry.log`, live-install/live-stage,
scope worker journal/diagnostics, stop-detach/pause/seal/remove-endpoint,
`build/registration-log-recovery-closeout-proof.json`,
`build/registration-log-recovery-watcher-stopped-proof.json`,
`build/registration-logging-quota-readonly-proof.json` a
`build/registration-logging-rate-diagnosis-proof.json`.

<a id="bounded-read-recovery-proposal"></a>

### Konkrétní další návrh – omezené čekání pouze při přechodné chybě čtení

Zatím neschválený nový rozsah; žádné nové okno ani zdrojová oprava:

1. U přesně povolených čtecích požadavků rozlišit429/503 a připustit nejvýše
   dvě opakování po30s a60s. Po celou dobu zastavit dopředné mutace, zachovat
   dohled a původní konec30min okna. Před zápisem znovu ověřit čerstvý stav,
   původ, oprávnění a zbývající čas. Žádné opakování nasazení, Auth PATCH,
   registrace ani databázového zápisu; nejisté mutace dál jen smířit/odpojit.
  400,403, cizí/vadný stav nebo neúspěch vymezeného čekání dál zastaví pokus.
2. Běžné čekací čtení maintenance provádět po20s místo5s a uchovat bezpečný HTTP kód,
   počet/čas čtecích pokusů a povolené technické quota ErrorInfo při429;
   bez tokenů, raw payloadů či osobních údajů. Neměnit kvóty, účtování,
   IAM ani prostředky. Neodhadovat neznámého původce vyčerpání.
3. Připravit právě jeden další oddělený plán nad přesnými nynějšími workery
   a uzavřenými/nepoužitými scope. Zachovat všechny dosavadní soubory a vlastní
   potvrzení; pro nový journal použít kompaktní odkazy/důkazy místo dalšího
   plného vnořování historie. Zachovat limit256KiB a nezávislé nouzové odpojení.
   Neznámé metadata/source/config/IAM dál odmítat, žádné implicitní vynulování.
4. Testy čekání, konce okna, restartu, ztracené odpovědi a zákazu dvojí mutace,
   dokumentace/evidence, společný commit/push a úplné CI přesných zdrojů.
   Potom čtecí inventura a až s nově připraveným vlastníkem jediný DEV pilot
   v shoutout-dev-46c81 /696035472864: stejné2 workery a nový guard, původní
   prostředky/pořadí/proof/dohled/30min mez, nejvýše původní2 klientské účty
   na stále nepoužitých adresách.100/h +10/h/IP,2h technická retence a OFF/OFF
   beze změny. Bez nových rolí/IAM/secrets, Rules, indexů, Scheduleru, dalších
   Auth/obsahových fixture, automatických souhlasů, produkce nebo main.
5. Handover až po skutečných ručních průchodech a výslovném přijetí. Po neúspěchu
   vymezeného čekání pouze bezpečné uzavření; žádný automatický další plán.

Nové schválení vyžaduje změna dosavadního okamžitého zastavení při transientním
čtení i další jednorázové okno po uzavření. AGENTS.md: „při podstatném rozšíření
si vyžádej nový souhlas“. Dnešní „připraven“ tento nový rozsah samo neschvaluje.

<a id="simplified-pilot"></a>

### Zjednodušení schválené19.12. po revizi neúspěšných pokusů

Vlastník výslovně zvolil první doporučenou variantu: nahradit složitý způsob
pilotu krátkým skutečným průchodem. Nevynechává se živé ověření ochrany a
nezapočítávají se neprovedené registrace. Původní tři uzavřené pokusy, jejich
pending i skutečná potvrzení zůstávají neměnnou historií. Tento navazující
balík nahrazuje výše uvedený návrh dalšího zvláštního recovery modulu.

Místní změny:

- `prepare-attempt` vytvoří pojmenovaný kompaktní záznam s odkazy/otisky na
  uzavřeného předka, původní zřízení, pilot a skutečné worker doklady.
  Nevkládá celé předchozí obálky. Stejný ověřený release může připravit další
  datový plán bez nového opravného kódu či změny commitu. Každé nové živé
  provedení nadále musí mít schválený rozsah; nástroj sám další pokus nespouští.
  Před uložením vyžaduje čerstvý čtecí důkaz přesných starých workerů,
  retired/nepoužitých scope, nepřipojeného hooku a dvou nepoužitých adres.
- Technické `begin --attempt=… --exclusive-admin` již nevyžaduje čekajícího
  klienta. Poté stále následuje dohled, install paused a stage. Příprava nikdy
  sama neprovede arm/attach. Dvě předchozí pevné recovery cesty zůstávají
  kompatibilní se svými původními podmínkami a slouží historii/safety.
- Po potvrzeném source/IAM/resource/drain proof se čeká pouze na log téže
  nové revize, po20s. Již hotové plné kontroly se kvůli chybějícímu logu
  neopakují. Jejich důkaz se spolu s přesnou maintenance uloží samostatně;
  před aktivací se plný worker proof znovu čerstvě ověří a musí souhlasit.
- Jen skutečně rozlišené metadata GET/Logging read429/503 dovolují nejvýše
  dvě opakování čtení po30/60s, případně delším bezpečně načteném Retry-After.
  Rozpočet opakování je společný v dané přípravné operaci. Při čekání se
  neprovádí dopředná mutace, znovu se kontroluje původní lhůta, zdroj,
  oprávnění a dohled. 400/403, neznámý stav a nejistý zápis se neopakují.
  Diagnostika obsahuje jen technický status, čas/počet a povolené quota údaje.
- Teprve po skutečně připraveném endpointu se přizve vlastník. Příkaz
  `client-ready --attempt=… --client-ready --exclusive-admin` čtecím ověřením
  zkontroluje worker proof, přesný paused endpoint/instalaci bez hooku a
  dokončený stage bez pending/STOP. Až jeho místní potvrzení dovolí arm/attach.
  Odpojení/pause/seal/remove-endpoint ani dohled nepotřebují historické soubory.

**Hranice času zůstává stejná:**30min od technického begin, nikoli nových30min
od příchodu klienta. Serverový kontrakt a jeho vazba na planDigest se nemění.
Toto zjednodušení odděluje účast vlastníka, nepřepisuje ani neprodlužuje okno.
Pokud po technické přípravě nezbývá dost času nebo vlastník není dostupný,
provede se bezpečné uzavření; později lze vytvořit nový datový plán ze stejného
zdroje po novém ověření. Nové sdílené rámce či další provozní služby nevznikají.

Následující DEV postup pouze pro `shoutout-dev-46c81 /696035472864`:

1. Přezkoumat diff/testy, společný commit/push a úplné CI přesného zdroje;
   ověřit čistý release, artefakt i operátor. Potom pouze čtecí inventura a
   `prepare-attempt --parent=log-recovery.json --attempt=<32hex>` se stejným
   původním setup digestem a původním pilot-input. Předek zůstane closed.
2. Připravit závislosti mimo časované okno. Technický begin, skrytý dohled,
   install paused → stage obou stávajících workerů → jejich proof/maintenance
   → stage/proof endpointu. Potvrzená skupina se při pokračování jen ověří;
   neurčitá mutace se pouze smiřuje a znovu neposílá.
3. Teprve pak přizvat vlastníka a potvrdit client-ready. Arm/attach → pause →
   jeden negativní pokus bez vzniku účtu → detach → arm → attach. Potom
   původní dva osobní/Business průchody s ověřením
   e-mailu a vlastním úklidem. Již doložené nesouvisející části MVP se neopakují.
   Hesla, tokeny ani automatické přijetí podmínek se nesbírají.
4. Předat jen po skutečném přijetí vlastníkem a serverovém důkazu; jinak
   detach/pause/seal/remove-endpoint a potvrzené uzavření před zastavením dohledu.

Původní100/h +10/h/IP,2h technická retence, OFF/OFF, prostředky Functions,
účtové úlohy, Rules, IAM/secrets, dva povolené účty a hranice produkce/main
se nemění. Žádné plnění kvót, další fixture ani nový kapacitní test.

### Místní výsledek zjednodušení

Připravený kód je ve větvi `fix/registration-guard-pilot-simplification`.
Prošlo1300/1300 nástrojových unit testů, finálních140/140 cílených a lint.
Složený místní tools příkaz zůstal neúspěšný kvůli ukončení Chrome v sandboxu;
samostatné izolované Chrome sady19+14 následně prošly. Revize opravila i
nové načtení Auth po dlouhém čekání, offline STOP a hranice času. Čistě
paměťová zkouška nad skutečným starým záznamem ověřila kompaktní obálku
36 222 B místo197 271 B s13 odkazy; není to čerstvý cloudový či release důkaz.
Nasazení, nové časové okno, Auth účty a živá akceptace
tohoto balíku se zatím neprovedly. Přesný finální zdroj/CI se doplní až po
dokončení kontrol. MVP-15/16 zůstávají otevřené, váhy se nemění.

<a id="simplified-preparation-complete"></a>

### Příprava dokončená19.12.12:36 SEČ – ruční test odložený vlastníkem

Zdroj **3941f166abf411ac8a8b823508e59dc69e85a299** je pushnutý a má
[úspěšné úplné CI50478888853](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50478888853),
všech29 požadovaných kontrol/build. Čistá kopie
`build/releases/registration-pilot-simplification-3941f16` má ověřený zdroj,
artefakt `be4f4fb31dccee158e491565a1db110892b50ad25d17776002fae6df478f772b`
a operátor `3d55e727eaf4047f17912b6791b2243f2cb63b6a135fea1b1d32b58bab2e4d10`.

Čtecí inventura11:59 SEČ a čerstvá příprava12:34–12:36 SEČ prokázaly stejných
38 ACTIVE Functions, původní přesné workery/source/IAM/doběhnutí, web/Rules/
joby, OFF/OFF a chybějící guard endpoint/hook. Všechny staré scope zůstaly
retired/nepoužité a původní2 adresy nepoužité. Původní zřízení/7 potvrzení,
první historický pending a pozdější skutečná potvrzení jsou zachovaná.

Vznikl pouze místní kompaktní záznam
`docs/local/registration-guard-window/attempt-298436d68b819d36234dbf02b74d52c7.json`:
digest `ecee2bd474bc08e20b8a19b9e2829a06003de1dc71b854ad94d1019bc5969da3`,
36 222 B a13 neměnných odkazů, `window:null`. Všechny3 připravené instalační
balíčky mají závislosti a ověřené firebase-functions7.4.0. Poslední lokální
ověření12:36 SEČ potvrdilo původní globální okno closed a rodičovské doklady.
0 cloudových zápisů, nasazení, nových Auth, nových oken nebo ručních průchodů.
Ignorované technické důkazy jsou v `build/registration-pilot-simplification-*.json`
a příslušných testových/instalačních logách; neobsahují přihlašovací údaje.

Vlastník výslovně odložil ruční test. Neprovádět nyní begin, arm/attach ani
registrace. Až bude k dispozici klient, z čisté ověřené kopie3941f16 použít
existující attempt výše: po čerstvém čtecím ověření technický begin/dohled,
install/stage/proof, pak přizvání klienta a client-ready. Negativní průchod
musí použít pause → odmítnutí → detach → arm → attach; původní dvě registrace,
vlastní úklid a předání až po skutečných důkazech. Kvůli pouhému navázání se
nový opravný kód ani nové úplné CI stejného zdroje nevytvářejí. Při změně
prostředí se důkaz znovu posoudí; staré okno se neotevírá.

Aktivace nové ochrany a MVP-15/16 zůstávají otevřené. Tato příprava sama
nenahrazuje živé ověření ani nativní Auth enforcement.

<a id="platform-metadata-stop"></a>

### Pokračování19.12. večer – STOP před Auth na čtení metadat

Vlastník potvrdil pokračování. Z čisté kopie3941f16 proběhla příprava závislostí
s čerstvou čtecí inventurou; výsledek `prepared:true,timedWindowStarted:false`.
Původní attempt298436d68b819d36234dbf02b74d52c7 zahájil technické okno
19:13:06.892 UTC s původní30min mezí do19:43:06.892 UTC. PlanDigest je
`03af3f69e9d77ffd0e63abbbe367106f62fd3197dd0d9f93ec7c2d4b68c99ad2`,
scope `dev-20f57fdc6b89d77ae2de7127b58c51d9`. Skrytý dohled PID4912 byl spuštěný
19:13:27.460 UTC před install/stage; heartbeat je potvrzený. Install prošel.

Stage skutečně aktualizoval oba workery: CLI exit0, skupina potvrzená, plný
source/IAM/resource/drain proof a uložená maintenance19:18:02.934922 UTC
s rozpočtem16. Nový endpoint `registrationCreateGuardDev` je ACTIVE, Node22,
min0/max1, concurrency1, CPU1,256MiB, timeout7s; revize
`registrationcreateguarddev-00001-xos`. Kontrola poststate selhala jako
`registration-cloud-endpoint-environment`, veřejný CLI výstup ji zatím zobrazil
jen jako `registration-dev-unconfirmed`. Stage nebyl opakovaný.

Pouze čtecí diagnóza potvrdila: konfigurace canonical-equal s plánem, enabled
true, žádné chybějící vlastní proměnné a navíc dvě přesná platformová metadata:

- `FUNCTION_REGION=europe-west3`;
- `EVENTARC_CLOUD_EVENT_SOURCE=projects/shoutout-dev-46c81/locations/europe-west3/services/registrationCreateGuardDev`.

Obě generuje připnutý Firebase CLI15.31: `gcp/cloudfunctionsv2.js` doplňuje region
a `deploy/functions/prepare.js` zdroj služby. Čtenář je dosud nemá v přesném
allowlistu. Ověření guard IAM/ZIP/secret následuje až za tímto odmítnutím;
dosud proto není dokončené a nesmí se vykázat jako úspěšné.

Původní existující API zapsalo místní STOP, původní pending stage zachovalo.
Čtení19:27:39.648 UTC potvrdilo39 Functions, hook none, nativní OFF/OFF,
instalaci paused/retired false/unused true a obě2 adresy dosud nepoužité.
0 nových Auth,0 ručních průchodů, žádný arm/attach. Dohled zůstává aktivní;
samotný watchdog neumí obejít neověřený pending deployment. Běžný úklid je
blokovaný stejnou metadatovou kontrolou; stav nelze vydat za uzavřený pilot.
Technické důkazy jsou v ignorovaných `build/registration-attempt-298436d6-*`.

Navržený nový balík, zatím bez implementace: samostatná větev přímo z3941f16,
jen přesně omezené přijetí obou platformových hodnot, odmítnutí cizích hodnot,
regrese skutečného formátu a bezpečná kompatibilita úklidu původního plánu.
Nový opravný zdroj/CI a původní frozen release/plán se ověří odděleně;
pending stage lze pouze čtením skutečného poststate smířit se zachováním STOP.
Žádný další deploy nebo forward mutation v této větvi úklidu. Potom safety
detach/pause/seal/remove-endpoint, bez změny workerů, kvót, IAM nebo retencí.
Případný další pilot až z nového čistého zdroje a nového datového plánu;
původní okno ani neprovedené registrace se nepřepíšou na úspěch.

<a id="platform-metadata-local-fix"></a>

### Schválená úzká oprava – místní průběh

Větev `fix/registration-guard-platform-metadata` je odvozená přímo z3941f16.
Neobsahuje nenasazený balík namespace přezdívek. Čtenář přijme dvě volitelná
metadata pouze s přesnými hodnotami zjištěnými výše; cizí/prázdná hodnota nebo
jakákoli další neznámá proměnná zůstávají chybou. Ostatní zdrojové, konfigurační,
IAM, identitní a secret kontroly se nemění. Controller nyní zachová i bezpečný
technický kód `registration-cloud-*`; surový provider text, URL či token nikoli.

Samostatný kompatibilní cleanup má oddělené důkazy nového čistého zdroje/úplného
CI a původního frozen3941f16, manifestu, operatorDigest a plánu. Se STOP může
skutečný již nasazený endpoint pouze čtením smířit jako deployment, nikoli
vykázat ruční akceptaci. Reconcile nemá deploy/prepare/mutate capability.
Následují pouze safety operace a jejich skutečné poststates; nepřepíše se
historie, původní deadline, quota ani setup. Neznámý zápis se neopakuje.

Reader sada29/29 a controller diagnostics8/8 místně prošly. Následná čtecí
diagnostika skutečného endpointu s opraveným čtenářem prošla také včetně IAM,
runtime identity, metadat připnutého secretu a skutečného ZIPu; revize
`registrationcreateguarddev-00001-xos`, sourceDigest
`a7ba19d11dbf32d1f42ff5e65565152feb02e7b2f1ed6510bfa3bbd9a820bf87`.
Nešlo o úklid, mutaci ani nahrazení povinného úplného CI; hodnota secretu se
nečetla. Důkaz je v ignorovaném
`build/registration-platform-metadata-readonly-endpoint-proof.json` hlavní kopie.

Cleanup12/12, cílené registrační regrese169/169 a celý nástrojový unit1318/1318
prošly bez vynechaných testů. Unit část celého tools příkazu běžela samostatně;
jeho navazující Chrome část se místně neopakovala, bude součástí úplného CI.
Regrese používá i skutečný cloud adapter/reader proti místnímu mock transportu:
reconcile vyžaduje skutečné OFF, safety operace správně zachovají význam
`appCheckMode:null = nečteno`, nikoli falešné OFF. Zdroj Functions, aplikace,
konfigurace a workflow se nemění. Syntaxe, dokumentace a metriky prošly.

CLI `registration_guard_cleanup.mjs` vyžaduje explicitní nový source/CI,
původní frozen root, attempt ID, planDigest, jediný step a apply. Připouští jen
`reconcile-stage`, `detach`, `pause`, `seal`, `remove-endpoint`. Původní pending
stage se bez mutační capability smíří pouze se skutečným poststate; ztracené ACK
se přečte, deploy se neopakuje. Opakování již dokončeného úklidu neposune
`closedAt` a nemůže poškodit případný budoucí plán. Lock pořadí je původní
global window → scope transition. Vlastní nový helper a jeho testy jsou navíc
ověřené proti skutečným tracked bytes nového úspěšného CI zdroje; původní
operatorDigest ověřuje původní modul a jeho původní seznam souborů.

Nezávislá revize celého diffu prošla bez dalšího blokujícího nálezu. Zdroj
**294964b560d943fa4c1cb461123cb3e0bf480a4c** je commitnutý/pushnutý;
[úplné CI50532525197 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50532525197)
má všech29 požadovaných kontrol/build ověřených přesným gate proti SHA a workflow.
Čistá frozen kopie `build/releases/registration-platform-metadata-294964b`
má ověřený artefakt `2967cc3b8c3f6ee1029087992480d2b1ae36eb0bd05ead8434a47a6cc2bccc77`.
Operátor má otisk `651bd1a9381e053e16235888884bcfa092522be078484f3d39c4504aba206db1`.
Následný skutečný úklid je oddělený níže. Žádné nové pravidlo, provider, role,
prostředek, limit nebo retenční lhůta se tímto balíkem nemění.

<a id="platform-metadata-cleanup-complete"></a>

### Ověřené CI, kompatibilní úklid a nový datový plán –19.12.2026

Po úspěšném úplném CI50532525197 přesného opravného zdroje294964b a ověření
čisté frozen kopie `build/releases/registration-platform-metadata-294964b`
proběhl pouze vymezený úklid. Nový zdroj/CI, artefakt a operatorDigest byly
ověřené odděleně od původního3941f16 /CI50478888853 a plánu
`03af3f69e9d77ffd0e63abbbe367106f62fd3197dd0d9f93ec7c2d4b68c99ad2`.
Původní STOP, deadline19:43:06.892 UTC a historie zůstaly zachované.

`reconcile-stage` pouze čtením skutečného endpointu vrátil `reconciled:true`;
žádný deploy/prepare/forward mutation se neopakoval. `detach` a `pause` byly
beze změny, `seal` a `remove-endpoint` se dokončily. Jeden místní pokus o detach
skončil `unconfirmed` před zápisem; journal měl `pending:null`. Samostatné
místní diagnostické spuštění reprodukovalo chybějící Git v PATH. Po doplnění
explicitní procesní cesty prošel gate a teprve poté úklid pokračoval. Pro
původní `unconfirmed` není samostatný raw důkaz příčiny; zjištění PATH se proto
nevydává za jeho jistou zpětnou diagnózu ani za neúspěšný Auth zápis.

Čerstvé pouze čtecí ověření **20:28:18.754 UTC** potvrdilo38 ACTIVE Functions,
žádný `registrationCreateGuardDev` endpoint ani Auth hook, nativní OFF/OFF a
scope `dev-20f57fdc6b89d77ae2de7127b58c51d9` paused/retired/unused true.
Globální okno je closed, pending null a STOP true. Obě původní testovací adresy
zůstaly nepoužité;0 nových Auth a0 ručních průchodů. Worker revize zůstaly
`accountdeletionrequestcreateddev-00030-ged` / `resumeaccountdeletionjobsdev-00035-mer`,
společný sourceDigest
`45b47d4af92929903cadfbcc5f271314abf8f1b395b7d76acd74ae0255ee7787`.
Source/IAM/drain a ostatní prostředí, Rules, Hosting i joby zůstaly stejné;
návrat workerů na starší revize se neprovedl ani netvrdí.

Technické důkazy jsou v ignorovaných
`build/releases/registration-platform-metadata-294964b/build/platform-cleanup-*.log`
a `platform-cleanup-readonly-proof.json` v téže složce. Neobsahují souhlasy
uživatele s novými podmínkami ani doklad živé registrační akceptace.

Ze stejného opravného source294964b /CI50532525197 vznikl přes `prepare-attempt`
nový místní záznam `attempt-f54f243a0a8847529acdf042b7f1c33e.json`, navázaný na
předchozí298436d68b819d36234dbf02b74d52c7. Výsledek je
`prepared:true,replay:false,cloudWrites:0,timedWindowStarted:false`.
Následná příprava závislostí prošla jako `prepared:true,timedWindowStarted:false`.
Vlastník potvrdil dnešní dostupnost pro test, nikoli klientské `client-ready`.

Nový samostatný technický begin vytvořil plán
`98b6a82d253fe8e48554dec5157ac5e9ca869ceed1aa0dae38bcf8ea794d521f`,
scope `dev-802ec7afe918050f2a9c816edd6a3a65`, s původní30min mezí do
**2026-12-19T21:01:45.785Z /22:01:45.785 SEČ** a `clientReadyAt:null`.
Vlastní skrytý watchdog PID13472 začal20:32:06.0630446 UTC; heartbeat watching
byl před mutací ověřený jako mladší15s. Install je completed. Stage následně
prošel jako `completed:true`: worker CLI exit0, skupina potvrzená, plný
source/IAM/resource/drain proof a uložená skutečná maintenance
20:35:03.451244 UTC s budget16, scanned0/removed0. Oba workery mají revize
`accountdeletionrequestcreateddev-00031-vip` a
`resumeaccountdeletionjobsdev-00036-ton`. Guard má ACTIVE revizi
`registrationcreateguarddev-00001-yov`, Node22, CPU1/256MiB/min0/max1,
concurrency1/timeout7s, původní runtime účet. Opravený reader prošel celým
skutečným endpoint proof včetně obou přesných platformových údajů.
Čerstvé čtení20:37:35.013 UTC potvrzuje39 ACTIVE Functions, hook none,
OFF/OFF, scope paused/retired false/unused a2 nepoužité adresy.
Doklad: frozen `build/platform-next-attempt-staged-proof.json` a příslušné
install/stage logy, společný scoped readiness/worker journal.
Tehdy byl klient přizvaný, na skutečné potvrzení prohlížeče se čekalo;
`clientReadyAt:null`, žádný arm/attach ani ruční registrace se neprovedly.
Původní uzavřený plán a tento nový pokus jsou samostatné doklady.
Původní2 adresy/max2 Auth,30min meze, IAM/secrets, retence a vypnutý namespace
zůstávají zachované. MVP-15/16 a živá akceptace jsou nadále otevřené;
stupnice ani dokončení kritérií se tímto dokumentačním checkpointem nemění.

<a id="platform-ready-client-attempt"></a>

### Vypršení technického okna, běžný úklid a další datový plán – 19. 12. 2026

Pokus `f54f243a0a8847529acdf042b7f1c33e` měl úspěšný technický stage popsaný výše,
ale jeho okno do **21:01:45.785 UTC / 22:01:45.785 SEČ** vypršelo bez potvrzení
`client-ready`. Žádný arm/attach ani registrace se neprovedly, 0 nových Auth.
Vlastní watchdog PID13472 skončil se stavem `detached` a zapsal STOP.
Journal měl před následným úklidem `closed:false,pending:null`.

Čerstvé pouze čtecí ověření **21:04:58.414 UTC před úklidem** potvrdilo
39 Functions, přítomný guard endpoint, žádný Auth hook a nativní OFF/OFF.
Scope `dev-802ec7afe918050f2a9c816edd6a3a65` byl paused/retired false/unused true;
obě původní adresy nepoužité. Poté běžný existující DEV CLI dokončil
`detach` beze změny, `pause` beze změny, `seal` a `remove-endpoint` jako completed.
Původní STOP, deadline a doklady zůstaly zachované. Nebylo nutné zavádět další
opravný kód; tento pokus měl potvrzený stage a žádný nejistý pending deployment.
Logy jsou v ignorovaných
`build/releases/registration-platform-metadata-294964b/build/platform-f54-close-*.log`.

Nasazovaný zdroj zůstává **294964b560d943fa4c1cb461123cb3e0bf480a4c** /
[úplné CI50532525197 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50532525197).
Dokumentační checkpoint **23d25a9c715fb35b15c91f7c9bd6f872cd499091** má
[CI50537006317 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50537006317).
Tento dokumentační běh není novou úplnou 29krokovou release bránou ani novým
nasazovaným aplikačním zdrojem; pro rollout zůstává rozhodující úplné CI přesného
zdroje294964b.

Vlastník nyní výslovně potvrdil skutečně otevřený anonymní klient na přihlášení.
Nový místní datový záznam `attempt-da3bf0116116456e8a618e81f7bada06.json` vznikl
z rodiče f54f243a se stejným zdrojem a CI. Výsledek:
`prepared:true,replay:false,cloudWrites:0,timedWindowStarted:false`.
Závislosti následně prošly mimo časové okno. Nový begin vytvořil plán
`4485074bda5c456833868aa15cddcc374ffc2ceb5101c98ef352ebdb71207b7a`,
scope `dev-c2c72c961dbe5ce2038672d51e646ae6`, s pevným koncem
**21:40:09.370 UTC /22:40:09.370 SEČ**. Skrytý vlastní dohled PID18412 začal
21:10:39.5610746 UTC a heartbeat byl před mutací ověřený jako mladší15s.
Install i stage jsou completed; source/IAM/resources/drain proof a skutečná
maintenance21:14:03.088177 UTC, budget16/scanned0/removed0, jsou potvrzené.
Maintenance revize je `resumeaccountdeletionjobsdev-00037-tug`.
Výchozí jednorázový čtecí doklad21:16:15.414 UTC prokázal oba Auth absent,
scope paused/unused,0 scoped receipts a global count0. Použil pouze existující
CLI/Admin čtecí porty, bez adres/hesel/tokenů nebo hodnoty secretu ve výstupu.
Guard receipt se nepřiřazuje k UID: eviduje se scope/policy a časová korelace.
Skutečné `client-ready`21:16:40.980 UTC prošlo až po stage. Následující příkaz
arm byl jednou odmítnut lokální validací argumentu kvůli překlepu setup digestu,
před zápisem. Správný digest byl načtený a ověřený z původního plánu;
arm/attach/pause poté všechny completed. Žádné nové opravy kódu ani změny lhůty.
Vlastník dostal pokyn k jedinému osobnímu registračnímu pokusu s očekávaným
omezením; skutečný neúspěšný výsledek UI a následný úklid jsou oddělené
v [navazujícím checkpointu](#platform-client-message-mismatch).
Doklady jsou ve frozen `build/platform-ready-client-*.log` a
`build/platform-client-proof-baseline.json`, společný scoped readiness/watch/
transition journal zůstává autoritativní.
Booleovské kontroly prokázaly přesnou shodu obou původních adres mezi
`pilot-addresses.txt` a `pilot-input`; jejich hodnoty se zde nevypisují.
Původní dvě adresy/max. 2 Auth, 30min meze, IAM/secrets, retenční lhůty a vypnutý
namespace se nemění. Živá akceptace a MVP-15/16 zůstávají otevřené, metriky beze změny.

<a id="platform-client-message-mismatch"></a>

### Nesprávná klientská hláška, potvrzené HTTP429 a úklid – 19. 12. 2026

V pokusu `da3bf0116116456e8a618e81f7bada06` vlastník jednou ohlásil UI
„Akci se nepovedlo dokončit, zkus to znovu“, nikoli očekávané omezení registrace.
Negativní klientské kritérium tedy **neprošlo**; nejde o přijatý pilot.
Čerstvý serverový doklad **21:21:59.014 UTC před odpojením** potvrdil obě
původní Auth identity nepřítomné, vlastní připojený hook, scope
`dev-c2c72c961dbe5ce2038672d51e646ae6` paused/retired false/unused true,
0 scoped receipts a global count0. Nevznikl žádný nový Auth; pozitivní osobní
ani Business registrace, vlastní smazání nebo předání se neprovedly.

Následně byl `detach` completed, místní STOP zůstal zachovaný, `pause` unchanged,
`seal` a `remove-endpoint` completed. Čerstvý nezávislý čtecí doklad
**21:27:41.319 UTC** potvrdil 38 ACTIVE Functions, guard absent/hook none,
nativní OFF/OFF, scope paused/retired/unused true a obě původní adresy unused.
Globální okno je `STOP:true,closed:true,pending:null`, s časem uzavření
`closedAt:21:25:20.876 UTC`. `unrelatedEnvVerified:true` a worker proof ready
potvrzují ostatní prostředí i workery:
`accountdeletionrequestcreateddev-00032-lix` /
`resumeaccountdeletionjobsdev-00037-tug`, společný sourceDigest
`109209a5af89657796f402d46a761f55ac334c2ea3a8ed9d6feb0ecfcb711925`.
Doklad je ve frozen
`build/releases/registration-platform-metadata-294964b/build/platform-ready-client-failed-closeout-proof.json`.
Journal dohledu při tomto čtení stále uváděl `watching` pro vlastní PID18412.
Po potvrzení uzavřeného stavu byly ověřené jeho executable, příkaz s přesným
attempt ID i původní čas vytvoření; pouze tento vlastní proces byl zastavený
**21:30:17.4649055 UTC**. Původní watcher journal se ručně nepřepisoval na detached.
Doklad: frozen `build/platform-ready-client-watch-stop-proof.json`.
Zdroj **294964b560d943fa4c1cb461123cb3e0bf480a4c** a jeho
[úplné CI50532525197 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50532525197)
zůstávají stejné. Tento checkpoint není nová oprava kódu ani souhlas s další.

První čtení Logging skončilo HTTP429. Druhé čtení po pauze
**21:26:19.690 UTC** uspělo HTTP200 a vrátilo čtyři HTTP request záznamy
revize `registrationcreateguarddev-00001-jic`, všechny se stavem HTTP429:

- 21:19:30.793722 UTC,
- 21:19:51.729890 UTC,
- 21:19:54.383215 UTC,
- 21:20:18.844048 UTC.

Výsledek měl `more:false`. Čtyři transportní požadavky **neprokazují čtyři
uživatelská kliknutí** a s takovým závěrem se nepracuje. HTTP429 čtecího
Logging API a HTTP429 požadavků na guard jsou samostatné doložené události.

Živý GET app-config **21:25:37.594 UTC** potvrdil klientskou volbu true a fázi
`compatible`; hash
`1c40fed9c9b1206a2c050280b747afc6d3e038965cc27734b9111260d1f4b41c`
odpovídá původnímu webovému artefaktu1fc57. Ověřený frontend parser přijímá
pouze `internal-error` s raw markerem nebo přesným chybovým obalem. Místní
připnutý Auth emulátor obsahuje textový obal HTTP429, který tento parser odmítne.
To je **pravděpodobná příčina** obecné hlášky, nikoli důkaz skutečného živého
klientského `code/message`: jejich přesný tvar zatím není známý. Release
chybový log neexistuje, protože příslušný výpis je jen pod `kDebugMode`.

Vlastník potvrdil, že F12 při pokusu nebylo otevřené. Původní Network odpověď
tedy není zachycená a debug log v release tento kód neuchoval. Registrace se
kvůli diagnóze neopakuje. Pouze místní reprodukce se skutečným připnutým SDK
a lokálním Auth emulátorem proběhla bez změny sledovaných zdrojů, živých účtů
či služeb; výsledek a meze jsou doložené níže. Následuje konkrétní rozsah případné
opravy ke schválení. Žádná další aktivace ani nové
časové okno se tímto checkpointem nepřislíbují. Původní dvě adresy/max. 2 Auth,
30min meze, IAM/secrets, retence a namespace OFF zůstávají zachované;
MVP-15/16 i živá akceptace jsou otevřené a metriky se nemění.

<a id="platform-client-sdk-repro"></a>

### Doložený místní SDK formát, bez další živé registrace

Existující připnuté browser SDK12.19.0 běželo beze změny v Node22 VM module
linkeru proti lokálnímu Auth emulátoru projektu `demo-registration-wrapper`.
Lokální beforeCreate callback vrátil přesný guard HTTP429/error marker limited.
SDK vrátil `auth/internal-error` a zprávu ve tvaru
`Firebase: ((HTTP request to … returned HTTP error 429: {"error":…})) (auth/internal-error).`.
Proběhl1 lokální callback a0 externích SDK požadavků; výsledek je v ignorovaném
`build/registration-http-wrapper-repro-20261219/result.json`.

Současný parser po odstranění Firebase prefixu/suffixu předá zbytek začínající
`((HTTP request…` přímo do `jsonDecode`. Tento řetězec není JSON; catch vrací
null a UI pokračuje obecnou hláškou. Jde o přímý doložený kódový závěr pro
reprodukovaný SDK vstup, ne o zpětné zachycení přesného živého `code/message`.
Izolovaný Chrome skončil před testem. Doplňkový ignored Flutter test se
nerozběhl do výstupu a vlastní session byla přerušená/exit1; Chrome ani Dart
runtime PASS se proto **netvrdí**. Místní emulátory i callback jsou ukončené,
porty9097/9098/4407/4507 už neposlouchají. Vznikly jen ignorované diagnostické
soubory, nikoli změny sledovaného kódu či nové živé identity.

<a id="platform-client-error-fix-proposal"></a>

### Rozsah úzké klientské opravy – schválený vlastníkem

Nový samostatný balík vychází z ověřeného294964b, bez nenasazeného namespace.
Nejde o změnu registračních pravidel ani obejití odmítnutí; napravuje rozlišení
již schválených chyb a uzavírá mezeru dosavadního wire ověření.

1. Převést doložený místní průchod skutečného připnutého SDK přes Auth emulátor
   a HTTP odmítnutí do automatické regrese, nikoli pouze ruční fixture. Výsledek není
   zpětným důkazem přesného nezachyceného živého `code/message`.
2. Rozšířit klientské rozpoznání pouze o doložené obálky s přesným vlastním
   verzovaným markerem a konzistentním statusem. Zachovat délkové meze,
   odmítnutí cizího/poškozeného textu i dosavadní stavy nepotvrzeného výsledku,
   zachovaný formulář a zákaz automatického opakování.
3. Doplnit automatické SDK/klientské regrese pro limited/unavailable,
   neznámou chybu a chybné obálky. Použít stávající přeložené hlášky.
   Pro DEV doplnit bezpečný technický výpis pouze kódu a klasifikace formátu,
   bez textu zprávy, URL, kontaktů, hesel, tokenů nebo cloudové telemetrie.
4. Spojit revizi, dokumentaci, metriky, commit/push a úplné CI přesného zdroje;
   potom pouze odpovídající DEV web v shoutout-dev-46c81. Guard runtime,
   ostatní Functions, Rules, role, prostředky, kvóty a lhůty se zdrojově nemění.
5. Při skutečně připraveném klientu zopakovat jeden odmítnutý pokus navíc a
   původní dva dosud neprovedené osobní/Business průchody na stejných nepoužitých
   adresách. Nejvýše2 nové Auth celkem; žádné nové adresy, resetování kvót nebo
   prodlužování časového okna. Nový technický scope a nasazení/proof použijí
   stávající operátor a původní30min mez. Předání až po skutečných výsledcích
   a přijetí vlastníkem, jinak potvrzený bezpečný úklid.

Vlastník tento celý konkrétní balík19.12. výslovně schválil odpovědí „ano“.
Samotná příprava neotevírá další živé okno. Bez produkce, main, nových klíčů
nebo kapacitního testování; rutinní kroky tohoto schváleného balíku znovu
neschvalovat. Skutečné klientské výsledky ani předání tím nevznikají.

<a id="platform-client-error-local-result"></a>

### Schválený místní klientský balík – implementace a ověření

Větev `fix/registration-guard-client-message` vychází přímo z294964b.
`registrationGuardMessage` rozpozná celý doložený HTTP textový obal pouze pro
přesný DEV guard endpoint nebo kanonický loopback callback testu. Vyžaduje
429/RESOURCE_EXHAUSTED/limited nebo503/UNAVAILABLE/unavailable, přesné původní
JSON schéma a verzi1. Zachovává raw/legacy obálky,1024znakovou mez a opaque
fallback pro neznámé nebo rozporné odpovědi. SDK požadavky, lock, timeouty,
formulář, nejistý výsledek a opakování se nemění.

Osobní a Business FirebaseAuthException mají DEV diagnostiku pouze
v nakonfigurovaném webu s původním aktivním přepínačem. Zapisuje enum zdroje
a whitelistovaný kód/formát/reason; žádný provider text, URL, kontakt,
heslo/token ani cloudová telemetrie. Používají se stávající překlady.

Nový automatický runner použije hashově připnuté browser SDK12.19 beze změny
v NodeVM, skutečný izolovaný Auth emulátor a vlastní dynamické loopback porty.
Připraví11 skutečných HTTP případů (limited/unavailable a9 opaque) a jejich
SDK capture předá přímo produkčnímu Dart parseru v samostatném Flutter testu.
Pouze veřejná příprava dosavadní SDK cache může stahovat původní hashově
připnuté assety; provozní SDK i emulátor mají0 externích požadavků a nečtou
skutečné CLI přihlášení. Child procesy se uklidí před Dart fází; žádné nové
závislosti nebo změna workflow.

První běh runneru skončil VM timeoutem a není vykázaný jako úspěšný. Revize
odhalila blokování vlastního callbacku globálním fetch a neúplný error cleanup;
obojí opravené. Finální zmrazený běh **11 SDK případů +1 Dart contract test**
prošel,0 externích SDK požadavků. Cílené Flutter33/33, celý Flutter913/913,
Node92/92 bez vynechání a analýza bez nálezu prošly. Formátování a finální
read-only revize parseru, callsites a runneru prošly. Doklady:
`build/auth-guard-parser-tests.log`, `build/auth-guard-sdk-contract-final.log`,
`build/registration-sdk-contract/capture-1797717157279-14412.json`,
`build/client-fix-flutter-all.log`, `build/client-fix-tool-regression.log`
a `build/client-fix-analyze.log` v této pracovní kopii.

Předběžná příprava configu přes původní archive/business-identity active a
registration compatible má přesnou shodu s živým1fc57: digest
`9704562bddc397bc4f753878eebf38e7258e33da69fbb20fa7b9bf9bd8ea2931`,
serverNickname absent/false. Audit1fc57→294 potvrdil vypnuté nové přezdívkové
RPC i neúplné mazání; při false se používá původní běžné mazání. Další aktivní
drobné UI změny nevyžadují nový serverový kontrakt. Nový build musí config
znovu porovnat s původním artefaktem. Hudební assety, adresáře web/ a assets/ i pubspec/lock jsou
vůči1fc57 beze změny. Skutečné release sestavení a úplné CI jsou doložené níže;
nasazení se zatím netvrdí. Implementace Functions/Rules i původní meze/lhůty beze změny.

<a id="platform-client-error-release-ready"></a>

### Přesný klientský release86ad850 – build a úplné CI prošly

Zdroj **86ad850b7592a3a31176192e76a075aa3a04c030** je commitnutý a pushnutý.
[Úplné CI50546063986 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50546063986)
prošlo. Gate22:40:52.339 UTC ověřil přesný SHA/workflow a všech29 povinných
kontrol/build, čistý zdroj i shodu candidate bytes/manifestu. Čistá odpojená kopie
`build/releases/registration-client-message-86ad850` obsahuje ověřený release
web a neaktivní candidate backend téhož zdroje. Candidate digest
`385a9bfe422a9bb73db76bd944001baa1b5fa95291c95e9bab78cb70a504f19b`
je ověřený i release gate; sám neopravňuje k nasazení guardu.
Operator digest je `651bd1a9381e053e16235888884bcfa092522be078484f3d39c4504aba206db1`.
Doklad `build/client-fix-release-gate.json` zůstává u čisté release kopie.

Flutter release build prošel52,1s. Kontrola22:08:44.472 UTC má69 souborů,
byte shodu app-config s původním živým1fc57 a hash
`1c40fed9c9b1206a2c050280b747afc6d3e038965cc27734b9111260d1f4b41c`.
serverNickname absent/false. Nový `.last_build_id` je pouze buildový hash;
manifest.json je po dekódování shodný. Ostatní změněné webové soubory jsou
flutter_bootstrap.js, index.html a main.dart.js. Hudební asset
`assets/assets/audio/shout_flight_music.mp3` i ostatní assety mají původní hash.
Doklady `build/client-fix-release-build.log` a `build/client-fix-release-proof.json`
zůstávají u přesného zdroje. Kontrola prostředí v čisté release kopii prošla.

Poslední skutečný DEV se tím nezměnil: Hosting1fc57/verze4649c83d389dd72d,
workery294964b, uzavřený da3 bez guardu/hooku a0 nových Auth. Nové okno,
nasazení, pozitivní registrace ani předání zatím neproběhly. Připravený kód
se nevydává za splnění živé akceptace nebo MVP-15/16.

<a id="platform-client-error-preparation-complete"></a>

### Čtecí DEV příprava dokončená, žádné nové časové okno

Z čistého86ad850 po úspěšném úplném CI a přesném release gate proběhly
stávající `prepare-attempt` a `dependencies`, bez `--apply`. Nový datový attempt
**b43ad3fd7982782b2cba96a71bbeffd2** navazuje přesně na uzavřený
`attempt-da3bf0116116456e8a618e81f7bada06.json`; původní reference/STOP/receipts
nejsou přepisované. Setup digest zůstává
`9dde69e2699b0930561104d056cb67d9e745d8603ee3d94727fac9195942eb9d`.

Příprava čtením znovu ověřila38 ACTIVE Functions bez guard endpointu,
Auth hook none/OFF/OFF, skutečné workery/source/IAM, původní Hosting
`sites/shoutout-dev-46c81/versions/4649c83d389dd72d`, staré retired/nepoužité
scope i obě nepoužité adresy. Místní závislosti instalačních balíčků jsou
dokončené. Doklad `build/client-fix-readiness.json` v čisté release kopii má
checkedAt **22:42:59.084 UTC**, prepared true, cloudWrites0 a timedWindowStarted false.
Skutečný nový record má **window null**. Nevznikl nový dohled, endpoint/hook,
Auth účet, serverová aktivace nebo Hosting release. Živý web zůstává1fc57,
namespace OFF; pozitivní registrace ani předání zatím neproběhly.

Další krok až s čerstvě načteným klientem a dostupným vlastníkem: podle pořadí
níže begin/dohled/install/stage, nový DEV web a teprve po jeho skutečném načtení
client-ready/arm/attach/pause. Původní dvě adresy, nejvýše2 nové Auth a30min mez
zůstávají. Pokud vlastník není dostupný, příprava zůstane bez časového okna;
další pokus se automaticky nespouští. MVP-15/16 a živá akceptace zůstávají otevřené.

<a id="platform-client-error-dev-sequence"></a>

### Pořadí schváleného DEV průchodu s novým klientem

Stávající operátor při `prepare-attempt`, dependencies a begin porovnává
přesný původní Hosting `version.name`. Tento guard zůstává beze změny.
Read-only revize potvrdila, že po begin již client-ready, worker proof,
arm/attach i handover dovolují změnu Hostingu; jejich digest neváže původní
Hosting verzi. Proto použít toto pořadí bez nového operátoru nebo diskového formátu:

1. Připravit čistý přesný zdroj/artefakty, úspěšné úplné CI, nový webový build
   se shodným configem a podklady návratu. Žádné časové okno zatím neotevírat.
2. S připraveným vlastníkem a stále původním živým webem1fc57 provést čtecí
   přípravu nového datového attemptu z uzavřeného da3, dependencies a teprve
   potom begin/dohled/install/stage. Původní30min mez se nemění.
3. V tomto okně provést schválený DEV Hosting rollout přesného CI zdroje,
   zkontrolovat veřejné soubory/manifest i shodný app-config. Guard se zatím
   nepřipojuje. Vlastník obnoví klienta na novou verzi a potvrdí načtení.
4. Teprve pak client-ready, arm/attach/pause a jeden dodatečný odmítnutý pokus.
   Po potvrzení správné hlášky i serverového výsledku detach/arm/attach a původní
   dva pozitivní průchody s e-mailem a vlastním úklidem, nejvýše2 nové Auth.
5. Předání pouze po skutečné akceptaci a uloženém serverovém dokladu uvnitř
   stejné lhůty. Při chybě nebo nedostatku času bezpečné uzavření; žádný
   automatický další pokus, kvótový reset ani dodatečná identita.

Úklid ochrany je nezávislý na verzi Hostingu. Další pokus vyžaduje původní
`sites/shoutout-dev-46c81/versions/4649c83d389dd72d`. Nahrání stejných souborů
s jiným identifikátorem nestačí. Při návratu použít původní ověřenou verzi
bez úprav historie pokusů nebo seznamu povolených verzí.

<a id="platform-client-cloud-47"></a>

### Pilot b43 dne 20. 12. 2026 od 00:29 do 00:48 SEČ

**Výsledek.** Ochrana při pauze odmítla registraci. Negativní test uživatelské
hlášky neprošel. Žádný ze dvou účtů nevznikl. Po chybě jsme zastavili další
registrace, odpojili ochranu a vrátili původní web. K předání nedošlo.
Níže jsou časy v UTC dne 19. 12. 2026.

- Projekt `shoutout-dev-46c81`, číslo `696035472864`, region funkcí `europe-west3`.
  Pokus `b43ad3fd7982782b2cba96a71bbeffd2`, rozsah `dev-309ad1385a85c3aaf8a4f877b3a2f9af`,
  otisk plánu `a9135523cc6b6d153b07e5885168ef625cd046e60be66af9f134b882527cf9e0`.
- Čistý zdroj `86ad850b7592a3a31176192e76a075aa3a04c030` prošel
  [úplným CI 50546063986](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50546063986).
  Okno začalo 23:29:53.426 a mělo skončit nejpozději 23:59:53.426.
  Instalace proběhla 23:30:29.835, příprava skončila 23:34:32.862. Běh údržby
  ve 23:33:02.476676 měl rozpočet 16 a nic nenašel ani neodstranil.
- Hosting zveřejnil verzi `ffd15d39572668bf` ve 23:35:02.028.
  Ve 23:35:19.887 souhlasilo 68/68 veřejných souborů včetně konfigurace a hudby.
  Po potvrzení připraveného klienta ve 23:36:20.213 následovalo zapnutí
  ve 23:36:34.534, připojení ve 23:36:52.791 a pauza ve 23:37:01.151.

#### Proč klient neukázal omezení

| Vrstva | Doložený výsledek |
|---|---|
| Cloud Run | Revize `registrationcreateguarddev-00001-zim` má v době pauzy dvě odpovědi HTTP 429 ve 23:37:37.036299 a 23:38:14.181705. Dotaz na časy a stavy byl úplný. |
| Prohlížeč | Vlastník doložil odpověď `accounts:signUp` s `error.code=503`, `message=Error code: 47`, `domain=global` a `reason=backendError`. Chyběla značka `shoutout-registration-guard` i důvod `limited`. |
| Klient 86ad850 | Technický záznam osobní registrace v1 obsahoval jen `other / opaque / none`. Uživatel viděl obecné „Akci se nepodařilo dokončit…“. |
| Stav před odpojením | Ve 23:40:55.049 obě adresy bez účtu, aktivní vlastní vazba, stav `paused`, rozsah nepoužitý, 0 potvrzení, čítač 0. |

Z počtu odpovědí funkce nelze odvodit počet kliknutí ani přiřadit konkrétní
volání prohlížeči. Upozornění na duplicitní identifikátory vstupních polí
nevysvětluje chybějící důvod v odpovědi služby. Pro pokus da3 se přesný
klientský formát zpětně nedovozuje.

**Místní ověření bez síťových požadavků.** Node 22 a původní webové SDK
12.19.0 ověřené podle SHA-256 zpracovaly v paměti tři odpovědi přes veřejné
`createUserWithEmailAndPassword` s nahrazeným přenosem. Zachycená odpověď
503 dala `auth/error-code:-47` bez značky. Dvě modelové odpovědi obsahující
`BLOCKING_FUNCTION_ERROR_RESPONSE` a vlastní obálku pro 429 nebo 403 daly
`auth/internal-error` se značkou. Modelové odpovědi neprokazují, jak služba
v cloudu předá 403. Zpracování ve FlutterFire bylo zkontrolováno podle kódu
a výsledku DEV diagnostiky. Žádný z těchto tří případů nevolal Firebase.
Předchozí test s emulátorem ověřoval jinou obálku. Pouhý kód 47 není důkaz
kvóty ani bezpečný podklad pro sdělení konkrétního důvodu.

#### Úklid a ověřený návrat

1. Odpojení ve 23:41:11.188, místní STOP, potvrzená původní pauza,
   uzavření rozsahu ve 23:41:46.309, odstranění funkce ve 23:42:07.180.
   Okno skončilo 23:42:07.187 bez rozpracované operace.
2. Čtení ve 23:42:19.663 potvrdilo 38 aktivních funkcí, žádný registrační
   hook ani endpoint, původní režimy e-mailové reCAPTCHA a Auth App Check OFF,
   oba účty bez záznamu, rozsah `paused / retired / unused` a 0 potvrzení
   i čítač 0. Vlastní proces dohledu byl ukončen ve 23:42:52.106 až po
   ověření identity procesu a uzavření okna.
3. Přesná původní verze `4649c83d389dd72d` odpovídala čistému zdroji
   `1fc57b08635bf40306115bfafeca9dc2216b3fcd` s [úspěšným CI 50196273109](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50196273109).
   Před návratem ověřeno 69 místních souborů včetně neveřejného
   `.last_build_id`, 68 veřejných souborů, dvě shodné systémové položky
   `/__/firebase/init.js` a `/__/firebase/init.json` a stejná konfigurace.
   Přímá odpověď na vydání HTTP 200 neprokázala přesné jméno verze.
   Další zápis neproběhl. Nezávislé čtení seznamu vydání potvrdilo jediný
   `ROLLBACK` ve 23:47:29.548 na původní identifikátor. Ve 23:47:55.813
   souhlasilo všech 68 veřejných souborů včetně konfigurace i hudby.
4. Ve 23:48:05.032 prošla přísná kontrola prostředí včetně původní verze
   Hostingu, pravidel, plánovačů a ostatních funkcí. Ověřené účtové revize
   `accountdeletionrequestcreateddev-00033-vez` a `resumeaccountdeletionjobsdev-00038-wiv`
   zůstaly z b43. Otisk kontroly obou úloh před i po návratu byl
   `c2faac7e41d3a537285d3cf8a787886d5924c951e2aff17cc2a388c015129dd3`.

Místní doklady v `build/releases/registration-client-message-86ad850/build/`
zahrnují `b43-requests.json`, `b43-proof-closed-unused-*.json`,
`b43-local-classification.json`, `b43-live-after-return-*.json`,
`b43-return-web-proof-*.json` a `b43-return-environment.json`.
Kontakty, hesla, tokeny ani celé provozní výpisy do evidence nepatří.

<a id="platform-guard-denial-proposal"></a>

### Schválený rozsah po b43

- Pouze pro záměrné odmítnutí při pauze nebo dosažení stávajícího limitu
  ověřit `HttpsError('permission-denied', …)` s dosavadní verzovanou značkou.
  [Dokumentace Firebase](https://firebase.google.com/docs/auth/extend-with-blocking-functions#blocking_registration_or_sign-in)
  tuto chybu uvádí u blokování přístupu. Přenos značky v našem DEV se musí ověřit.
- U osobního i Business formuláře povolit hlášku o omezení pouze pro přesnou
  a konzistentní odpověď s vlastní značkou. Samotné 403, 429 ani 47 nestačí.
  Při zachycené neprůhledné chybě 47 použít neutrální informaci o nedostupnosti
  registrace. Zachovat formulář a zabránit automatickému opakování.
- Porovnat skutečnou odpověď 503 se vstupy emulátoru, otestovat zamítnutí,
  výpadek, neplatné a cizí odpovědi i úspěšný průchod. Zachovat ověření
  volajícího, pravidla, kvóty, retence a stávající bezpečnostní meze.
- Schválená oprava serveru i klienta zahrnuje společný push a úplné CI
  a jeden další negativní pokus v témže DEV. Teprve po úspěchu všech kontrol
  a potvrzení dostupnosti vlastníka otevřít nové 30minutové okno se stejnými
  dvěma nepoužitými adresami. Po správné hlášce ověřit obě registrace
  a vlastní smazání. Při nejasném výsledku zastavit, odpojit ochranu a uklidit.
  Žádné automatické další okno ani předání.

<a id="platform-guard-denial-local"></a>

### Oprava a srovnání pěti verzí 20. 12. 2026

Vlastník po uzavření b43 schválil opravu a požádal o srovnání s poslední
funkční registrací. [Oprava 6aab1a2](https://github.com/MikeyBeatz/ShoutOut/commit/6aab1a2ffaf98766d731777161e1e2d49c90d144)
vychází přímo z `86ad850`. Oba serverové adaptéry posílají při záměrné
pauze a vyčerpání limitu [permission-denied](https://firebase.google.com/docs/auth/extend-with-blocking-functions#blocking_registration_or_sign-in)
se stejnou verzovanou značkou. Ostatní selhání zůstávají nedostupností.
Oba formuláře vyžadují konzistentní značku. Z neprůhledné odpovědi 47
vyvozují pouze dočasnou nedostupnost registrace. Samotný HTTP stav
nepotvrzuje vyčerpání limitu.

Při [úspěšném testu 16. 12.](REGISTRATION_AUDIT_RETRY_2026-12-16.md#dev-result)
byly auditní režimy AUDIT a UNENFORCED. Blokovací funkce připojená při
b43 tehdy registraci neposuzovala. Obě odmítnutí b43 přišla během
**záměrné pauzy**. Z odpovědí vzdálených 37 sekund nelze určit počet
stisknutí. Žádná kladná registrace se v b43 nezkoušela.

Porovnání kódu pro osobní a Business účet potvrdilo shodné volání vytvoření
účtu, odeslání ověření, spouštění Auth akcí a uzamčené závislosti.
Změny stránky pro zpracování odkazu se uplatní až po doručení e-mailu.
Navíc proběhla stejná místní zkouška nad skutečným osobním formulářem
z pěti revizí. Vstupy byly dvojí okamžité stisknutí před dalším vykreslením,
modelová odpověď 403 se značkou, další dvojí stisknutí s chybou 47 a poslední
dvojí stisknutí s povoleným vytvořením účtu. Firebase Auth a odeslání
e-mailu zastoupily místní testovací objekty.

| Verze formuláře | 403 se značkou | Chyba 47 | Volání Auth / odeslání ověření |
|---|---|---|---|
| `a12b7c4` z úspěšného testu 16. 12. | Obecná chyba | Obecná chyba | 3 / 1 |
| `1fc57b0` před pilotem | Obecná chyba | Obecná chyba | 3 / 1 |
| `294964b` při da3 | Obecná chyba | Obecná chyba | 3 / 1 |
| `86ad850` při b43 | Obecná chyba | Obecná chyba | 3 / 1 |
| `6aab1a2` po opravě | Dočasné omezení | Dočasná nedostupnost | 3 / 1 |

Ve všech verzích zůstala pole po odmítnutí vyplněná a každá dvojice stisků
vyvolala jediný požadavek bez automatického opakování. Místní sonda
`build/denial_comparison_test.dart` v pracovní kopii opravy měla v každém běhu
SHA-256 `4b1bfb85508a14c4b12ba96df50bf5582a70b1e9b3285c2036d385ed48ef510f`.
Použila testovací přepínač klienta. Při prvním přípravném pokusu odmítl živý
profil podle očekávání neodpovídající místní host. Kontrola hostu zůstala beze změny.

Prošlo 915 Flutter testů, analýza, formát, 356 Node testů nástrojů,
35 serverových a 17 testů s Firestore emulátorem. Připnuté SDK 12.19.0
a produkční Dart parser ověřily 30 případů, z toho 18 přes místní HTTP a 12
se simulovanou odpovědí Auth. Izolovaný Chrome ověřil 21 registračních
a 14 dalších scénářů Auth. Podepsaný průchod ověřil i návrat k povolené
registraci, souběh na posledním volném místě a nulovou spotřebu při pauze.

Čistý release build obsahuje 68 veřejných souborů a místní `.last_build_id`.
Proti `86ad850` se změnil pouze `main.dart.js`. Otisk `app-config.json`
zůstal `1c40fed9c9b1206a2c050280b747afc6d3e038965cc27734b9111260d1f4b41c`,
režim compatible, správa přezdívek na serveru vypnutá. První sestavení
přerušil PowerShell při přesměrování informace o úspěchu Wasm. Nové
sestavení bez přesměrování i samostatné ověření manifestu prošly.

[6aab1a2](https://github.com/MikeyBeatz/ShoutOut/commit/6aab1a2ffaf98766d731777161e1e2d49c90d144) má [úspěšné úplné CI 50557488016](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50557488016).
Ze všech devíti souborů kandidáta serverové funkce se proti `86ad850`
změnil pouze `registration_guard_dev_host.js`. Rozdíl přesně odpovídá
změně kódu pro záměrné odmítnutí. Výpočet limitů, rozhodovací logika
a konfigurace zůstaly beze změny.

Kontrola potvrdila všech 29 požadovaných kroků. Otisk serverového balíčku
je `07a7216dd5e7c401b5ca0ef5d165e4f2614f52d4f46ed0733dc758b09fb55a45`.
Ověřena i původní verze `1fc57b0` pro případ návratu. Všech 68 veřejných
souborů souhlasí s jejím místním manifestem. S novým buildem se
64 souborů shoduje i po bajtech. Rozdíl v `index.html`, `flutter_bootstrap.js`
a `manifest.json` tvoří pouze konce řádků. Liší se sestavený `main.dart.js`.
Návrat vyžaduje původní identifikátor vydané verze Hostingu.

Připraveno v izolované čisté kopii `build/releases/registration-denial-6aab1a2`
s Node 22.23.4. Nový pokus `c90845ca95e7fc00d8f518ddb6899c40` navazuje na uzavřený b43.
Příprava ověřila přesný zdroj a CI, původní Hosting 4649c83d389dd72d,
38 aktivních funkcí bez blokovací funkce a bez vazby Auth, původní režimy
OFF/OFF, účtové úlohy i doklady o všech dřívějších použitých konfiguracích.
Obě adresy byly nadále volné. Závislosti tří balíčků jsou připravené. Okno se zatím neotevřelo.
Žádný cloudový zápis, nový účet ani změna Hostingu.

Před otevřením okna platilo [pořadí klientské kontroly](#platform-client-error-dev-sequence).
Přípravu a živé výsledky rozlišuje následující záznam.

<a id="platform-guard-c90-result"></a>

## DEV 20. 12. 2026 – ochrana nových účtů předána do provozu

Vlastník potvrdil oba průchody i návrat na přihlášení po zrušení žádosti.
V projektu `shoutout-dev-46c81` zůstal připojený vlastní `beforeCreate`
v režimu `enforce`. Nativní e-mailová reCAPTCHA a App Check pro Auth
zůstaly v původním stavu OFF/OFF. Ochrana se týká vytváření účtů.
Přihlášení ani změna hesla nespotřebovaly další rezervaci.

[Zdroj 6aab1a2](https://github.com/MikeyBeatz/ShoutOut/commit/6aab1a2ffaf98766d731777161e1e2d49c90d144)
prošel [úplným CI 50557488016](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50557488016).
Časy níže jsou v UTC. Okno začalo v 11:26:20.790 a původní mez
11:56:20.790 se neposouvala.

| Čas | Pozorování |
|---|---|
| 11:26–11:34 | Po nové vstupní kontrole proběhla instalace, ověření obou účtových úloh a příprava funkce. Hosting přešel z `4649c83d389dd72d` na `ef7de855e2a1eefa`. Kontrola veřejných souborů i načtení klienta předcházely připojení. |
| 11:35–11:39 | Po připojení a řízené pauze vrátila funkce v 11:39:29 jednou 403. Auth v prohlížeči vrátil 400, SDK předalo `internal-error` s formátem `cloud-envelope` a důvodem `limited`. Formulář ukázal dočasné omezení. Obě adresy volné, čítač 0, potvrzení 0. |
| 11:40–11:44 | Po odpojení, aktivaci a novém připojení prošla registrace ze stejného formuláře. Funkce v 11:44:40 vrátila 200. |
| 11:45–11:51 | Server potvrdil ověřený e-mail i osobní a veřejný profil. Vlastník ověřil odhlášení, obnovu hesla z e-mailu a přihlášení novým heslem. Poté testovací účet smazal. V Auth chybí, žádost o smazání je `pending` s potvrzeným odstraněním Auth a odebráním rolí. Dobíhá běžná retence. |
| 11:51–11:54 | Druhá registrace v 11:51:28 vrátila 200. Server ověřil Business e-mail a žádost `checking` bez profilu. Po novém přihlášení uživatel stále viděl čekání. Sám žádost zrušil a vrátil se na přihlášení. Server potvrdil `cancelled`, bez schválení, Business profilu a aktivní role. |
| 11:55:44 | Operátor jednou předal ověřený stav. Doklad je `active`, okno je uzavřené a otisk přijetí souhlasí. Dohled skončil jako `handed-over`. |
| 11:57–11:58 | Kontrola po původní lhůtě potvrdila aktivní vlastní vazbu, 39 aktivních Functions, 68/68 veřejných souborů včetně konfigurace a hudby, pracovní revize a běh minutové údržby. Ostatní kontrolované funkce, Rules a plánovače souhlasí s výchozím prostředím. |

Závěrečné hledání přes oba e-maily i přes identifikátory potvrdilo,
že žádný z testovacích účtů v Auth nezůstal. Zůstala **dvě technická
potvrzení a dvě rezervace**. Platí původní dvouhodinová lhůta dokladů.
Počty a časy souhlasí s kontrolovaným oknem a pravidly jeho instalace.
Samotné potvrzení nedokazuje totožnost žadatele. Kvóty jsme nenulovali.
Živě jsme nevyčerpávali strop 10 rezervací na IP ani 100 celkem za pevnou
hodinu UTC. Hranice ověřují [místní testy](REGISTRATION_GUARDS_LOCAL_2026-12-16.md).

| Doklad | Ověřená hodnota |
|---|---|
| Plán | `004df6b2e234c6a5aeed1f66768a1947f8be5a176c761b6f1b9254c543b20953` |
| Serverová kontrola před přijetím | `e13558afe0e2db1fcf723ac2174cd1ffca81bf32d37125ffa88c2a7fa9929b76` |
| Otisk přijatého pilotu | `f69434cedcb86da7014e2be35cf66abcbaf711743887e50a20699f7a039a5336` |
| Ochrana a údržba | `registrationcreateguarddev-00001-qot`, `accountdeletionrequestcreateddev-00034-cav`, `resumeaccountdeletionjobsdev-00039-cuc` |
| Kontrola prostředí v 11:58:38 | `c51c407c01b5d64e37854319fbe4d9cc1155b2535ad196fd9b765e2592293613` |

Po předání proběhla i místní kontrola návaznosti otisků a časů. V čisté
kopii 6aab1a2 s Node 22.23.4 prošlo 76/76 testů v sadách
`registration_guard_{lifecycle,workers,window,cleanup,transition}.test.mjs`.

Při dalším vydání zachovat ochranu, obě úlohy s údržbou a obsluhu hlášky ve
webu. Pro případ nouzového odpojení platí ověřený postup pro vlastní vazbu
v operátoru. Předání neopravňuje k dalšímu pilotu, vypnutí kontrol ani
změnám v produkci. Zbývá [širší ochrana registrace](../MVP_SERVER_PLAN.md#app-check)
včetně vyhodnocení metrik, sledování nárůstů a nativního vynucení.

<a id="c90-client-observations"></a>

### Samostatné nálezy z konzole

Časy Cloud Run zachycují stav služby v testovacím okně. Bez obsahu
odpovědí a identifikace jednotlivých klientů nelze s jistotou připsat
každou odpověď konkrétnímu účtu. Závěry vycházejí z kódu sestavení
[6aab1a2](https://github.com/MikeyBeatz/ShoutOut/tree/6aab1a2ffaf98766d731777161e1e2d49c90d144).

- `getReadStatePage` vrátil 403 přibližně sekundu po každém úspěšném
  vytvoření účtu a 400 v 11:52:45. V `lib/auth_gate.dart` se
  `readSessions.retainViewer` volá už při změně uživatele, před ověřením
  e-mailu, profilu a přístupu Business. Server v `functions/callable_security.js`
  neověřený e-mail či neúplný profil odmítá. Časování těmto kontrolám odpovídá.
- Po úspěšném `prepareAccountDeletion` v 11:48:43 následoval v 11:48:48
  stav 400 u `getFeedPage`. Stopa `main.dart.js` na řádcích 143282 a 135719
  ukazuje obnovu `liveContext` po odmítnutí odběru propagací. Souběžně
  aplikace hlásila odmítnuté odběry sledování a blokací. Pravidla při žádosti
  o smazání přístup ukončují. Přesná příčina `Promo context failed: code=unknown`
  není doložená.
- Výjimka `Null check operator used on a null value` na řádcích 52330, 52458
  a 52819 vede do práce Flutter Web s fokusem vstupu při automatickém
  vyplňování. Při druhém volání `focus` už chyběl prvek. Místní simulace
  se skutečnými metodami sestavení a náhradním DOM zopakovala stejné tři
  rámce při změně formuláře se synchronní ztrátou fokusu. Se stejným
  formulářem ani bez ztráty fokusu k pádu nedošlo. Konkrétní pole, skutečný
  spouštěč v Chrome a souvislost s upozorněním na duplicitní ID nejsou potvrzené.

<a id="c90-client-dev-result"></a>

### Klientské opravy vydané 20. 12. 2026

[`9c7e135`](https://github.com/MikeyBeatz/ShoutOut/commit/9c7e135f643c1f6bfc1611a344537d250384baf6) · [úplné CI 50646441425](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50646441425). [Změny a reprodukce](https://github.com/MikeyBeatz/ShoutOut/blob/9c7e135f643c1f6bfc1611a344537d250384baf6/docs/operations/REGISTRATION_GUARD_DEV_2026-12-18.md#c90-client-lifecycle).

- Synchronizace začíná po ověření e-mailu a průchodu kontrolami profilu,
  žádosti Business, podmínek a smazání účtu. Návrat z administrace ji nepřeruší.
- Před ověřením hesla pro smazání se zastaví odběry feedu. Chybné heslo
  zachová místní stav. Nejasný výsledek umožňuje samostatnou kontrolu
  žádosti bez opakování mazání. Zpožděná odpověď neobnoví zrušenou relaci.
- Původní výjimku Flutter Web při práci s heslem se podařilo zopakovat
  v izolovaném Chrome. Po opravě prošlo všech pět polí včetně přepínání
  viditelnosti, změny šířky a dalšího psaní. Spouštěč v původním pilotu
  nelze z konzole určit.

Místně prošlo 934 testů Flutteru, analýza, formát a oba typy sestavení webu.
Izolovaný prohlížeč s SDK 12.19.0 ověřil dalších 21 scénářů Auth a 14 scénářů
e-mailových odkazů bez živých požadavků na Auth. Úplné CI pro přesný zdroj
splnilo všech 29 požadovaných kontrol včetně sestavení.

V 16:20 UTC byl na `shoutout-dev-46c81` vydán pouze web z čisté větve
`fix/registration-client-lifecycle`. Hosting `363865e7968b809b` odpovídá
manifestu ve všech 68 veřejných souborech. Ověřeny i cesty `/` a
`/auth/action`. V izolovaném Chrome na DEV šlo zobrazit a skrýt syntetický
text v přihlašovacím poli, změnit šířku z 390 na 370 px a dále psát
se zachovaným kurzorem. Viditelnost ověřilo vykreslení Flutteru, typ
skrytého HTML vstupu zůstal `password`. Formulář se neodeslal. Proti návratové verzi `ef7de855e2a1eefa`
se změnil pouze `main.dart.js`. Účty, omezení, přístupová pravidla ani
server se neměnily. Živý průchod registrací a smazání se neopakoval.
