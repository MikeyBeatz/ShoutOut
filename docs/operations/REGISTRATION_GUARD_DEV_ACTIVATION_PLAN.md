# Registrace – příprava řízené DEV aktivace

[Stav](../PROJECT_STATUS.md) · [Priority](../TODO.md) ·
[Místní kompatibilita](REGISTRATION_AUTH_COMPATIBILITY_2026-12-17.md#ci-result) ·
[Google/Apple](../plans/SOCIAL_SIGN_IN.md)

## Rozsah této přípravy

Vlastník17.12. souhlasil s přípravou konkrétní řízené aktivace a pilotu.
Tento dokument uzavírá plánování, nikoli implementaci živého profilu nebo
povolení nových živých limitů, klíče, IAM a fixture. Žádná nová čtecí cloudová
inventura ani zápis nyní neproběhly. Zdroj7cf40d4 má úplné CI49930666241
success; následný44a6944 jen dokumentační CI49937228893 success.

Poslední doložený živý stav je návrat nativních režimů OFF/OFF16.12.
Spotřebovaný auditní claim a STOP journal se neobnovují. Příští přechod musí
mít novou identitu plánu/okna a čerstvě ověřený skutečný výchozí stav.

## Co skutečně chybí

[Navazující místní jádro17.12.](REGISTRATION_GUARD_TRANSITION_LOCAL_2026-12-17.md)
má přesný neaktivní DEV profil, transakční instalaci/uzavření, kandidátní
HTTPS továrnu a diskový přechodový model s testy. Dosavadní laboratorní
wrapper stále odmítá živý účel a má `omit:true`; žádný dnešní nasazovaný
entry point neimportuje nové továrny. [Navazující příprava](REGISTRATION_GUARD_READINESS_2026-12-17.md)
doplnila GET transport a nezávislou Git/artefakt/CI bránu; místní regrese
prošla i [úplné CI50058041279](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50058041279)
zdroje cdb8331, poté skutečná release brána ověřila kandidáta proti Git/CI.
Živý tenant dotaz selhává pravděpodobně kvůli vypnuté funkci a úplná inventura není doložená.
[Místní v2 balík](REGISTRATION_GUARD_WINDOW_LOCAL_2026-12-17.md) následně doplnil
zápisový protokol a vypnuté údržbové zapojení; zdroj cf79ee2 má
[úplné CI50160674159 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50160674159)
a skutečnou zdrojovou/operátorskou kontrolu. Pouze syntetická inventura,
žádný uložený živý plán nebo otevřené Auth okno.
[Cloudová kompletace17.–18.12.](REGISTRATION_GUARD_CLOUD_2026-12-17.md#ci-result)
má zdroj5366e9a/úplné CI50174444231 success a skutečný zdrojový důkaz.
Následné čtení potvrdilo38 aktivních Functions, chybějící endpoint/klíč/hook
a OFF/OFF. Sběrače i oddělený vstup jsou připravené, živé IAM/secret/pilot
dosud neprovedené. V2 řeší původní nedoložený CAS výslovně výhradním
administrativním oknem, nikoli tvrzením, že updateMask je podmíněný zápis.
Místní zámek stále nevylučuje konzoli. Konkrétní další rozsah je
[nový DEV návrh](REGISTRATION_GUARD_CLOUD_2026-12-17.md#dev-pilot-proposal).

- Dosavadní `registration_protection_cloud.mjs` umožňuje pouze
  `OFF/AUDIT` a `OFF/UNENFORCED`. ENFORCE zde implementovaný není.
- Chybí schválené použití kandidátního profilu, skutečný samostatný klíč,
  cloudové provedení instalace/registrace/odregistrace a zapojený bounded úklid.
- Místní testy potvrzují známé obálky odmítnutí, nikoli skutečnou odpověď
  nového handleru přes Identity Platform. Stejně chybí Google a reset pod
  skutečnou ochranou. Apple je nově naplánovaný a dosud neimplementovaný.

**Upřesnění vlastníka17.12.:** dokončení Google a rozšíření o Apple jsou
odložené po MVP. Tento návrh není jejich implementačním/pilotním úsekem.
Bezpečnostní kompatibilita již zapnutých providerů se při zásahu do Auth
musí ověřit, ale plný nový Google/Apple onboarding a funkční pilot se tím
do MVP nevracejí. Žádný nový provider se tímto návrhem nezapíná.

## Jeden navazující implementační balík – návrh ke schválení

1. Připravit explicitní DEV profil pro `shoutout-dev-46c81` / `696035472864`,
   stále výchozí vypnutý. Bez zásahu do produkce, nového projektu, zátěžového
   generátoru nebo nového Scheduleru. Oddělit nasazení kandidáta od připojení
   hooku k Auth; ověřit případné automatické chování deploy nástroje.
2. Operátor sváže přesný čistý commit, úspěšné úplné CI, otisk artefaktu,
   konfiguraci, politiku, inkarnaci scope a otisk klíče. Čerstvě ověří
   provider seznam, všechny blocking triggery, služby, IAM, metriky a návratovou
   konfiguraci. Cizí hook/provider nebo chybějící důkaz přechod zastaví.
3. Instalace založí soukromý control a nulový globální čítač atomicky pouze
   v prokazatelně novém scope. Restart nepřepíše čítače ani potvrzení.
   Samostatný32bytový secret a přístup jen pro potřebnou runtime identitu;
   konkrétní účet a nejmenší IAM oprávnění se doloží inventurou/návrhem.
4. Doplnit jeden create wrapper a bounded údržbu ve stávajícím pracovníku,
   bez změny jeho plánovače. Kandidát: europe-west3, min0/max1, concurrency1,
   256MiB, timeout7s; interní rozpočet4s. Studený start musí doložit malý
   živý pokus, nikoli emulátor nebo deklarace. Žádná záruka finančního stropu.
5. Místní testy: změna politiky/klíče, částečná instalace, restart, ztracené
   potvrzení, pauza, souběh providerů, studený handler, poškozený control,
   úklid, odregistrace a návrat při chybě operátoru. Před společným pushem
   revize, potom úplné CI přesných zdrojů; žádná změna workflow/časových mezí.

Kandidátní hodnoty převzaté z předchozího návrhu, **dosud ne živá pravidla**:
globálně100 povolených create událostí za pevnou hodinu,10 za pevnou hodinu/IP,
stáří události15min, tolerance hodin30s, IP/receipt doklady2h. Oba poskytovatelé
sdílejí čítače. NAT sdílí IP strop; hranice dvou pevných oken může umožnit
dvojnásobný burst. Limit je počet rezervovaných pokusů, ne dokončených účtů.
Obsahové/účtové retenční lhůty se nemění. Tyto konkrétní hodnoty potřebují
souhlas před implementací živého profilu a jeho použitím.

## Živá sekvence – až po schválení a úspěšném CI

1. Čtecí inventura, kontrola artefaktů a návratu; beze změny původních účtů.
2. Připravený kompatibilní DEV web a handler/údržba, kontrola skutečného
   výsledku každé operace. Registraci hooku nepovažovat za hotovou jen podle
   nasazení Function. Připojit až po připravené datové vrstvě a návratu.
3. Malé monitorované okno nejvýše30min. Bez zátěžového testu a vyčerpávání
   provozní kvóty sériovým zakládáním účtů. Přesný způsob jediného řízeného
   odmítnutí musí mít vlastní manifest a obnovu původního control; stávající
   klientské přihlášení/reset/odhlášení/vlastní smazání zachovat.
4. Ruční blok až při dostupném klientu: password registrace a ověření,
   přihlášení, reset a odmítnutí s konkrétní hláškou. Prověřit kompatibilitu
   providerů, které čerstvá inventura doloží jako zapnuté, v rozsahu této
   bezpečnostní změny. Navrhovaný strop2 nové identity celkem; původní
   skutečnou identitu nepropojovat ani nemazat. Plný Google/Apple funkční
   pilot je po MVP a není pokrytý tímto návrhem.
5. Odregistrovat právě náš create hook, ověřit původní Auth konfiguraci a
   klienta; teprve potom případně odstavit Function. Pouhé smazání Function
   nebo chybějící control je vadný návrat. Zachovat klíč/doklady po jejich
   schválené lhůty, účetní stopu a důkaz úklidu vymezených fixture.

Při nejasném výsledku se operace nejprve smíří čtením skutečného stavu,
nikoli slepým opakováním. Operátorský dohled neslibuje autonomní návrat při
úplném výpadku svého hosta; před živým zapojením musí být ověřený i nezávislý
postup odregistrace. Bez připraveného návratu se okno neotevře.

## Samostatně zůstává nativní ENFORCE

Tři pozitivní body skóre z původního pilotu nepostačují pro volbu provozního
risk prahu. Nová create pojistka neznamená automatické zapnutí nativní
reCAPTCHA/App Check enforcement. Jeho konkrétní prahy, podporované operace,
náklady a negativní testy vymezit po inventuře a výsledku tohoto kroku;
nepřenášet vlastnosti password toku na Google nebo Apple bez důkazu.
Celé kritérium registrace/ENFORCE i produkční startovní brána zůstávají otevřené.

Předchozí neschválený profil: [místní pojistka](REGISTRATION_GUARDS_LOCAL_2026-12-16.md#dev-proposal).
Provozní omezení: [blocking Functions](https://firebase.google.com/docs/auth/extend-with-blocking-functions).
