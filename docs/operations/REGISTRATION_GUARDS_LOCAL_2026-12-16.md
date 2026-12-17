# Registrace – místní serverová pojistka a webový protokol

[Stav](../PROJECT_STATUS.md) · [Priority](../TODO.md) ·
[Dokončený auditní pilot](REGISTRATION_AUDIT_RETRY_2026-12-16.md#dev-result) ·
[Kritérium MVP](../MVP_SERVER_PLAN.md#app-check)

## Schválený rozsah

Vlastník16.12. schválil společný místní balík: neaktivní serverová pojistka
pro nové účty, globální/IP strop, bezpečné opakování, soukromí, skutečné webové
SDK testy, souběh/úklid/návrat, dokumentace a společný commit/push s úplným CI.
Výhradně paměť/mock/emulátor; žádné nasazení, živé účty/data, secrets/IAM,
provider hodnocení, provozní limity či změna stávajících retenčních lhůt.
Staré auditní okno a rezervace zůstávají spotřebované. Žádné zátěžové testování.

## Implementovaný kontrakt

Následující část popisuje původní balík16.12. Navazující
[místní přechod17.12.](REGISTRATION_GUARD_TRANSITION_LOCAL_2026-12-17.md)
přidal přesný neaktivní DEV kandidát k validaci jádra; laboratorní host
zůstal výhradně laboratorní. Nová HTTPS továrna nemá nasazovaný export.
Původní důkazy a chování při tehdejším ověření se nepřepisují.

- `functions/registration_guard.js` přijímá pouze výslovnou laboratorní
  politiku pro `shoutout-rules-test`. Limity, délky oken, lhůty, časová nejistota
  i rozpočet handleru jsou povinné. Živý DEV/produkční profil zatím odmítá.
  Hodnoty z `registration_guard_lab.js` jsou syntetické, nikoli nové pravidlo.
- `registration_guard_host.js` je pouze továrna kandidáta `beforeUserCreated`.
  Výchozí stav vrací null; zapnutí povolí jen výslovný místní projekt/emulátor.
  SDK wrapper má navíc `omit:true` a není importovaný žádným nasazovaným entry
  pointem. Test skutečné závislostní uzávěry ověřuje jeho nepřítomnost v dnešních
  obsahových a účtových artefaktech. Žádná nová Function není zaregistrovaná.
- Přijme pouze ověřený serverový create kontext pro password/google.com,
  správný projekt, UID a ID/čas události. Ostatní poskytovatele, tenanty,
  beforeSignIn a neúplná metadata odmítne. Klientské hlavičky se za IP nepovažují.
  Ověření podpisu blocking tokenu před handlerem zajišťuje SDK wrapper;
  přímé místní volání `.run()` jeho cloudové ověření nenahrazuje.
- Jedna transakce čte soukromý control, potvrzení události a oba čítače.
  Oba poskytovatelé sdílejí globální i IP limit. Jsou to pevná okna počítaná
  od UTC epochy, nikoli klouzavých60 minut; na hranici mohou dvě sousední okna
  povolit dohromady až dvojnásobek limitu. Tuto vlastnost musí přijmout živý návrh.
- První instalace musí atomicky založit control a nulový globální čítač.
  Restart nic nenuluje. Chybějící/cizí/poškozený control či globální stav
  nové založení odmítne; IP je nová pouze při chybějícím IP dokumentu.
- HMAC-SHA256 používá oddělené domény pro IP, událost a fingerprint. Požaduje
  32bytový klíč svázaný s otiskem politiky. Záměna klíče se nesmí stát resetem
  limiteru. IPv6 se kanonizuje, IPv4 a její mapped IPv6 tvar sdílejí čítač.
  Přesná IPv6 adresa neřeší rotaci adres v jednom prefixu. Sdílená síť/NAT
  sdílí také IP limit; není to samostatná identita člověka či zařízení.
- Čítače neukládají syrovou IP, UID, e-mail, user-agent ani tokeny. Potvrzení
  obsahuje jen HMAC fingerprint, otisk politiky a časy. Jde o pseudonymizaci,
  nikoli anonymitu. App Check nenahrazuje stabilní zařízení; žádný fingerprinting
  zařízení ani vymyšlené risk score nevznikly.
- Opakování téže události vrací původní povolení bez nových zápisů. Změněný
  UID/provider/IP/čas se za stejné opakování nepřijme. Po ztraceném potvrzení
  či časovém limitu se rezervace nevrací: povolený pokus se může spotřebovat,
  i když účet nakonec nevznikl. Bezpečné odmítnutí není počet dokončených účtů.
- Pauza odmítne nové založení i opakované povolení během pauzy. Handler je
  pouze create cesta: existující přihlášení/reset/odhlášení/smazání nevolá.
  Nativní reCAPTCHA a App Check jsou další samostatné vrstvy.
- Handler má vlastní povinný rozpočet kratší než7s, transakce nejvýše2 pokusy.
  Časový limit nevydává nedokončený zápis za zrušený. Pozdní commit zůstane
  započtený, chyby klientovi neodhalí interní data. Studený start a síť před
  spuštěním handleru mohou spotřebovat část limitu Identity Platform; tato
  místní kontrola nedokazuje cloudové splnění7 sekund.

## Úklid, návrat a náklady operací

Kandidátní úklid zpracuje nejvýše50 dokumentů jedné kolekce `ips` nebo
`receipts`; v transakci znovu ověří expiraci před odstraněním. Zachová mezitím
obnovený čítač. Potvrzení přetrvá déle než maximální stáří přijatelné události
plus toleranci hodin, takže vypršelá událost po úklidu neobnoví rezervaci.
Control a globální agregát se tímto úklidem nikdy nemažou. TTL se nezapíná.
Žádný existující Scheduler ani údržbová Function nebyly změněné.

Bez opakované Firestore transakce má povolení4 dokumentová čtení/3 zápisy,
opakování2 čtení/0 zápisů, pauza1 čtení/0 zápisů, odmítnutí kvóty4 čtení/0
zápisů. Neplatný kontext je odmítnutý před čtením. Naměřeno jednotkovým
počítaným adaptérem; emulátor ověřuje atomické výsledky, ne fakturu. Kontence
může čtení zopakovat. Úklid přidá dotaz a kontrolní čtení každého kandidáta
a odstranění skutečně prošlého dokumentu; i prázdný dotaz může být účtovaný.

Jde o aplikační ochranu, nikoli tvrdý finanční strop: odmítnuté Auth/hook
požadavky, čtení i nativní hodnocení mohou stále stát peníze. Rozpočtový rámec
ani již zrušená kapacitní kampaň se nemění/neobnovují.

Před budoucím rollbackem je nutné odregistrovat create trigger, nikoli pouze
smazat jeho Function. Chybějící control po registraci je úmyslné odmítnutí,
nikoli návrat do nechráněného režimu. Rollback nesmí přepsat čítače, potvrzení,
klíč nebo původní auditní doklady. Místní kandidát toto živé odregistrování
dosud neprovádí; přesný operátor přechodu je další úsek.

## Webové testy bez živých poskytovatelů

Dosavadní Node protokol používá npm Firebase12.16.0 a Auth emulator transport,
který CAPTCHA obchází. Aplikace přes firebase_core_web3.12.0 používá12.19.0.
Nový `tools/run_registration_web_tests.mjs` proto spouští skutečný izolovaný
Chrome se třemi veřejnými SDK12.19.0 soubory ověřenými SHA-256. Stažení těchto
SDK assetů je běžná příprava závislosti; následné běhy mohou použít offline cache.
CDP zachytí všechny externí požadavky cílové testovací stránky, Auth i
reCAPTCHA odpovědi nahradí testovacími a neznámou externí cestu odmítne.
Nepoužívá skutečný účet, klíč projektu, uživatelský profil nebo živý token.

14 scénářů pokrývá studenou/načtenou konfiguraci, registraci, přihlášení,
reset včetně neexistující adresy, SDK doplnění tokenu, neplatný token,
opakovaně chybějící token, ztracenou odpověď, OFF, Google credential protokol,
chybějící/odmítnutý App Check a nedostupnou konfiguraci. SDK vlastní fallback
má nejvýše dva Auth pokusy v příslušném testu; aplikace nepřidává nový retry.
Přednačtení se testuje jako podporovaná možnost SDK, není přidané do aplikace.

To dokazuje chování SDK vůči našemu kontraktu, nikoli autentickou Google
identitu, platnost skutečné attestation nebo cloudový risk verdikt. Google
popup a skutečný reset uvnitř ochrany zůstávají v živé akceptační matici.
Neutralitu resetového UI již ověřují klientské testy; zde se ověřuje protokol.

Původní potvrzená mez tohoto balíku: `web/auth-action.html` tehdy měla samostatný SDK12.0.0 a
neinicializuje App Check. Testy tohoto balíku míří na přihlašovací aplikaci,
nikoli tuto externí e-mailovou stránku. Její ověření odkazu/uložení nového
hesla pod Auth enforcement není doložené; před živým zapnutím je nutná kontrola
jejího skutečného protokolu a případná konkrétní oprava. Samotná absence
inicializace ještě neprokazuje, které cloudové operace by byly odmítnuté.

Také `BLOCKING_FUNCTION_ERROR_RESPONSE` se v současném Auth SDK mapuje na
`auth/internal-error`. Samotné `HttpsError('resource-exhausted', ...)` našeho
kandidáta tedy není důkaz konkrétní klientské hlášky kvóty. Před aktivací je
nutné ověřit skutečnou obálku odmítnutí a přesné bezpečné rozlišení v osobním,
Business i Google vstupu. Nezaměňovat všechny interní chyby za vyčerpanou kvótu
a nevyhodnocovat libovolný text serverové chyby jako potvrzené odmítnutí.
Tento balík stávající klientské hlášky neměnil. Obě mezery místně řeší
[navazující schválená kompatibilita17.12.](REGISTRATION_AUTH_COMPATIBILITY_2026-12-17.md);
skutečný cloudový přenos nového handleru tím není doložený.

## Místní ověření

- 14 jednotkových testů jádra/wrapperu: limity, restart/ztracené potvrzení,
  únik dat, záměna identity/klíče, chybějící stav, pauza, časová okna a deadline.
- 5 transakčních a5 Rules kontrol v emulátoru: souběh, replay, pauza,
  úklid/restart, korupce a zákaz přímého přístupu všech klientských rolí.
- 14 Chrome scénářů na přesných SDK12.19.0 bytech a4 kontroly jejich loaderu.
- Kontrola skutečné uzávěry vydávaných artefaktů potvrzuje nepřítomnost kandidáta.
- Celá místní sada Functions:327 prošlo/0 selhalo,1093 emulátorových testů
  bez emulátoru správně přeskočených,107,5s. Nejde o1420 vykonaných testů.
- Celá sada nástrojů1084/1084 prošla za220,8s na místním hostu, potom prošlo
  všech14 Chrome scénářů. Functions lint, dokumentační odkazy a metriky prošly.
- Stávající časové limity ani workflow se nezvyšují; nové testy jsou přidané
  do dosavadních příslušných sad.

<a id="ci-result"></a>

## Úplné CI a dokončení místního balíku

Zdroj **8df92fdaf28bdad76aec5dac2cfdcd9048640c90** je commitnutý/pushnutý ve
větvi `feature/registration-guards-local`. [Úplné CI49919712261](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49919712261)
skončilo **success**. Ověřená shoda head SHA, dokončený stav a předepsané
klientské, prohlížečové, nástrojové, serverové, Rules/emulátorové a retenční
sady i webový build. Nová Chrome sada prošla také v CI; tools86s v původním
120s limitu. Tento záznam není dokumentační CI vydávané za úplný běh.

**Schválený místní balík je dokončený.** Žádné nasazení, živé účty/data,
provider hodnocení, secret, IAM či provozní změna. Nové zdrojové cesty
zůstávají neaktivní a nepřítomné v dosavadních vydávaných artefaktech.
Původní audit ani jeho doklady se neměnily; žádný nový ruční test se tímto
balíkem nevytvořil. `registration-abuse` nadále `complete:false`, stejné váhy.

<a id="dev-proposal"></a>

## Návrh dalšího DEV úseku – zatím neschválený

Samostatný e-mailový klient a hlášky mají navazující místní ověření výše.
Nejdříve po úplném CI přesného místního zdroje připravit a ověřit živý
profil/operátor s kontrolou projektu, konfigurace, klíče a odregistrování
triggeru. Výchozí místní odmítnutí živého projektu se nesmí obejít pouhým
přepínačem prostředí. Nový přechod musí být samostatně autorizovaný a testovaný.
Živou obálku odmítnutí stále ověřit konkrétním autorizovaným pilotem;
místní podporovaný kontrakt není důkaz cloudového formátu.

Pro první omezený DEV návrh k diskusi: globálně100 povolených vytvoření za
pevnou hodinu, nejvýše10 za pevnou hodinu/IP, stáří události15 minut,
tolerance hodin30s, technické IP/receipt doklady2 hodiny, rozpočet handleru4s.
Nejde o nastavené hodnoty ani doporučení pro produkční provoz; sdílené sítě
a hraniční dvojnásobný burst jsou výslovné meze. Vyhodnocení skóre nesmí
odvodit produkční hranici jen ze3 pozitivních vzorků předchozího pilotu.
Konkrétní risk práh a způsob ověření ENFORCE musejí být součástí souhlasu
před jeho zapnutím; aktuální operátor podporuje pouze původní AUDIT/OFF.

Živý návrh musí vymezit novou create Function a její7s limit, min0/max1,
concurrency1/256MiB, samostatný32bytový secret a minimální přístup k němu,
bounded úklid přes existující pracovník bez nového plánovače a celkový
rozpočet požadavků/monitoringu v původním finančním rámci. Min0 je nákladově
střídmé, ale může selhat na studeném startu; bez malého skutečného ověření
se to nevydává za splněné. Ostatní Functions a triggery se zachovají.

Klientský blok seskupit na konec: email registrace/ověření, reset pod ochranou,
Google tok pouze s vlastním vhodným účtem a výslovným souhlasem, správné
odmítnutí chybějící ochrany a návrat otevřeného klienta. Předem vymezit nejvýše
2 nové účty a jejich vlastní úklid; vhodnost Google identity nyní neznámá,
původní účet se bez souhlasu nepropojuje. Nové okno/účty nepřebírají oprávnění
spotřebovaného pilotu. Produkce, role a obsahové retenční lhůty beze změny.

Následné rozhodnutí vlastníka17.12. odložilo dokončení Google i rozšíření
o Apple po MVP. Původní návrh plného Google pilotu výše proto není současnou
MVP implementační prioritou; aktuální sekvenci a potřebnou bezpečnostní
kompatibilitu již zapnutých cest určuje
[navazující DEV plán](REGISTRATION_GUARD_DEV_ACTIVATION_PLAN.md).

Celé kritérium `registration-abuse` zůstává otevřené. Zvlášť zůstávají nativní
ENFORCE, globální ochrana zápisů mimo vytvoření účtu, příslušná provozní
metrika/alarm a produkční startovní brána. Tento balík jim nepřipisuje dokončení.

## Primární podklady pro další aktivaci

- [Blocking Functions: podporované události a7s limit](https://firebase.google.com/docs/auth/extend-with-blocking-functions).
- [Auth reCAPTCHA: režimy, podporované toky a vlastní score práh](https://docs.cloud.google.com/identity-platform/docs/recaptcha-enterprise).
- [App Check: ověření dopadů před vynucením](https://firebase.google.com/docs/app-check/enable-enforcement).
