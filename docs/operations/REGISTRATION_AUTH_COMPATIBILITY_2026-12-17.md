# Registrace – kompatibilita e-mailových akcí a odmítnutí

[Stav](../PROJECT_STATUS.md) · [Priority](../TODO.md) ·
[Předchozí místní pojistka](REGISTRATION_GUARDS_LOCAL_2026-12-16.md)

## Rozsah a výsledek

Navazující schválený místní balík ověřuje samostatnou stránku z e-mailových
odkazů a bezpečné klientské rozlišení odmítnutí připravené registrační pojistky.
Zahrnuje implementaci, testy, revizi, dokumentaci a společný commit/push s CI.
Žádné nasazení, živé volání Firebase, nový účet, klíč, IAM, provozní profil ani
aktivace nejsou součástí tohoto úseku. Staré auditní okno/claim zůstávají STOP
a spotřebované. Celé kritérium `registration-abuse` zůstává otevřené, váhy stejné.

## E-mailové akce

`web/auth-action.html` používá skutečný SDK12.19.0 stejně jako aplikace,
ověřenou konfiguraci svého prostředí a App Check před ověřením odkazu i
uložením nového hesla. Chybějící klíč v chráněném profilu akci zastaví.
Kompatibilní vypnutý profil bez klíče zůstává podporovaný; neobchází server.
Samostatná pojmenovaná Auth instance používá pouze paměťovou persistenci,
neobnovuje ani nepřepisuje přihlášení hlavní aplikace. Hodnoty apiKey a
continueUrl z odkazu nejsou konfigurací ani cílem návratu.

Neplatný/expirující odkaz, chybějící konfigurace, slabé heslo, kvóta,
bezpečnostní ověření a transportní výpadek mají oddělené stavy. Ztracená
odpověď během zápisu je nepotvrzený výsledek: bez automatického opakování a
bez tvrzení, že se nic nestalo. Probíhající akci nelze zdvojit; při bezpečně
opakovatelném odmítnutí zůstane formulář zachovaný. Čekání na App Check má
20s mez; pozdní token po této mezi sám nespustí Auth zápis. Následné RPC mají
síťové chování SDK, nikoli nově zavedený aplikační timeout.

Stránka zachovává dosavadní češtinu/angličtinu a jazykový fallback. Původní
URL je použitelná po výslovném znovunačtení, `no-referrer` chrání kód odkazu
při požadavcích na SDK/provider. Technické zprávy, hesla ani kódy se nevypisují.
Výpadek samotného načtení vzdáleného ES modulu není těmito UI stavy pokrytý.

## Odmítnutí nové registrace

Neaktivní laboratorní wrapper vydává přesný verzovaný JSON marker pouze pro
`limited` a `unavailable`. Klient přijme jen omezený známý formát přímo nebo
v jediné konzistentní obálce `error.message/status`, když SDK vrátí
`internal-error`. Cizí text, neznámá verze/důvod, přidaná pole, rozporný status
a příliš dlouhá zpráva zůstávají obecnou chybou. Technický obsah se nezobrazuje.
Osobní, Business i Google vstup předává zprávu jen tomuto klasifikátoru za
stávajícím klientským přepínačem. Dvě nové hlášky mají překlady všech10 jazyků.
Pravidla registrace, formuláře, běžné kvóty a stávající ochrany se nemění.

Čtyři sdílené syntetické fixture používají `HttpsError.toJSON()` a ověřují
skutečné mapování SDK12.19.0 i odstranění jeho prefixu/suffixu Flutter adaptérem.
To dokládá podporovaný kontrakt, nikoli dosud neprovedený cloudový přenos
nového handleru. Jiný skutečný Google formát se nesmí zpětně vydávat za ověřený.
Nový helper i wrapper zůstávají mimo závislostní uzávěry vydávaných Functions.

## Místní ověření

- 894 klientských testů prošlo; analýza bez nálezů. Cílená sada29 zahrnuje
  parser a oba motivy/deset jazyků na320px s2× písmem.
- Úplná nástrojová regrese1088 testů prošla před posledním zpřesněním
  konfigurace. Poté prošlo46 cílených VM/environment testů včetně nové
  regrese chybějícího klíče; úplné CI musí ověřit finální součet1089.
- 19 Chrome scénářů skutečného registračního SDK včetně5 odmítnutí pojistky
  a14 scénářů skutečné e-mailové HTML stránky prošlo. Tato stránka se ověřila
  znovu po poslední změně. Všechny externí RPC jsou zachycené/simulované,
  neznámé externí požadavky odmítnuté; žádné živé Auth požadavky/hodnocení.
- 22 cílených kontrol jádra/SDK loaderu a vynechání z artefaktů prošlo;
  Functions lint také. Nová logika nemění Firestore transakce ani Rules.

<a id="ci-result"></a>

## Úplné CI a dokončení

Zdroj **7cf40d445b22b544eff5062f2f9cbbdfd083df20** je commitnutý/pushnutý ve
větvi `fix/auth-protection-compatibility`.
[Úplné CI49930666241](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49930666241)
skončilo **success**, pokus2 stejného zdroje. Ověřená shoda head SHA,
dokončený stav a všech29 předepsaných testovacích/analytických/build kontrol.
Finální sada má1089 nástrojových testů a19+14 Chrome scénářů; všechny prošly.
Nástrojový krok91s v původním120s limitu. Klientské, serverové, Rules,
emulátorové, retenční a prohlížečové sady i sestavení webu úspěšné.

První pokus je zachovaný jako neúspěšný: všech1089 Node testů prošlo, ale
sada překročila dvouminutovou mez při závěrečných Chrome scénářích. Samotná
Node část tehdy vykázala125,5s, nejpomalejší byly dosavadní místní testy
měřicích nástrojů. Opakování proběhlo bez změny zdrojů, workflow či limitů;
neúspěch se nevymazal ani nevydává za úspěšné ověření.

**Místní balík je dokončený.** Žádné nasazení ani aktivace neproběhly;
autentické provider hodnocení a cloudové odmítnutí nového handleru nejsou
doložené. Dokumentační uzavření nemění ověřený aplikační zdroj.

## Nejbližší další krok

Místní profil a přechodové jádro následně doplnil
[navazující balík17.12.](REGISTRATION_GUARD_TRANSITION_LOCAL_2026-12-17.md).
Níže uvedená živá aktivace tím není provedena; konkrétní další integrační
mez určuje jeho část „Co není dokončený živý operátor“.

Připravit konkrétní autorizovaný DEV přechod podle
[dosud neschváleného návrhu](REGISTRATION_GUARDS_LOCAL_2026-12-16.md#dev-proposal):
živý profil, řízená registrace/odregistrace triggeru, klíč a minimální IAM,
úklid, rozpočet, rollback a malý pilot. Kandidátní limity/lhůty dosud nejsou
schválené provozní hodnoty. Nativní ENFORCE, reset pod skutečnou ochranou
a autentická obálka blocking odmítnutí potřebují živý důkaz. Následné
rozhodnutí vlastníka17.12. odložilo plné dokončení Google/Apple po MVP;
v bezpečnostním přechodu zůstává kompatibilita již zapnutých cest.
Ruční průchod se seskupí na konec; již přijatý auditní pilot se neopakuje.

Podklady: [vlastní e-mailový handler](https://firebase.google.com/docs/auth/custom-email-handler),
[App Check Enterprise](https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider),
[blocking Functions a mapování odmítnutí](https://firebase.google.com/docs/auth/extend-with-blocking-functions).
