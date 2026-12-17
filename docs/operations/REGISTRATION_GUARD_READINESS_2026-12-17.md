# Registrace – čtecí transport, release brána a podepsaný SDK test

## Rozsah a hranice

Navazující schválená místní příprava17.12.2026 ve větvi
`feature/registration-guard-readiness`. Žádný nový klíč, IAM, Auth účet,
nasazení, připojení hooku ani změna Auth konfigurace. Google/Apple zůstávají
po MVP. Dosavadní STOP a spotřebované pilotní doklady se neobnovují.

## Připravený kód

- [Čtecí adaptér](../../tools/registration_guard_auth_read.mjs) používá pouze
  GET konfigurace, výchozích/OIDC/SAML providerů a tenantů. Neúplná stránka,
  nepodporovaný zapnutý provider, tenant nebo HTTP chyba nevytvoří doklad
  úplné připravenosti. Výstup neobsahuje kontakty, client secret ani API key.
  Otisk chrání i neznámé položky konfigurace; pouze zamýšlená create URI a její
  výstupní updateTime jsou oddělené. Datum dokončení čtení kontroluje stáří.
- [Kandidátní release brána](../../tools/registration_guard_release.mjs)
  odvozuje místní JS moduly z přesného čistého Git zdroje, porovnává jejich
  obsah a lockfile, odmítá další soubory/symlinky a kontroluje skutečný GitHub run.
  Vyžaduje všech29 povinných sad/analýz/buildu z workflow přesného commitu;
  zelený dokumentační běh nestačí. Po externím čtení kontroluje vstupy znovu.
  Manifest je výslovně `inactive-candidate`, `deployable:false` – neuděluje
  oprávnění k nasazení a nenahrazuje budoucí konfiguraci entry pointu.
  Instalované `node_modules` do tohoto otisku nepatří; živý build bude muset
  samostatně doložit instalaci podle ověřeného lockfile.
- [Podepsaný HTTP test](../../functions/registration_guard_signed_http.test.js)
  prochází skutečným Functions SDK a Admin SDK až do registračního čítače.
  Dočasný RSA klíč vzniká jen v paměti; nahrazený je pouze zdroj veřejného
  certifikátu, nikoli ověřovač podpisu. Password/Google sdílejí čítač a přesné
  opakování nezabere další místo. Cizí podpis, issuer, projekt, expirace,
  nepodporovaný algoritmus/kid jsou odmítnuté před databází.
- Test odhalil, že SDK audience kontroluje vazbu na projekt, ale samo
  nevyžaduje přesnou URI daného endpointu. Kandidátní HTTPS továrna proto
  navíc vyžaduje přesný řetězec `registrationCreateGuardDev`; jiná Function
  stejného projektu, query suffix a pole audience jsou odmítnuté. Čtení
  neověřené audience může pouze odmítnout; povolený tvar stále musí projít
  podpisem/issuerem/expirací skutečného SDK.

Kandidát stále není importovaný vydávanými entry pointy. Žádné současné
registrace, klientské obrazovky nebo uložené účty se tímto balíkem nemění.

## Skutečné čtecí ověření DEV

Stávající inventura provedla17.12.2026 ve12:27:43 UTC pouze čtení projektu
`shoutout-dev-46c81` / `696035472864`. Potvrdila Identity Platform a režimy
e-mailové ochrany **OFF**, Auth App Check **OFF**. Privátní místní doklad:
`build/registration-protection-dev/guard-readiness-2026-12-17.json`.
Není součástí Gitu; sdílený dokument neobsahuje identitu operátora ani secrets.

Nový pětidotazový adaptér však **nevydal úplný doklad**: seznam tenantů na
veřejně dokumentované v2 trase vrátil HTTP400 `INVALID_PROJECT_ID` pro ID
i číslo tohoto projektu. Původní pokus s admin/v2 cestou skončil404; cesta
byla opravena podle dokumentace. Žádná z těchto chyb není důkaz nulového
počtu tenantů a není obcházena. Příčina odmítnutí správné trasy není zatím
prokázaná. Ostatní odpovědi nesmí tuto chybějící část nahradit.
Neplatné ne-JSON chybové tělo se nově nevypisuje v parserové výjimce.

Doplněná primární [dokumentace chyb správy tenantů](https://docs.cloud.google.com/identity-platform/docs/multi-tenancy-managing-tenants)
uvádí stejný kód také pro projekt bez povolené multi-tenancy. Další GET
konfigurace úspěšně ověřil správný projekt/Identity Platform a přítomné
`multiTenant` bez zapnutého `allowTenants`. Vypnutá funkce je tedy doložené
pravděpodobné vysvětlení, nikoli nově zjištěná neexistence projektu.
Současný konzervativní adaptér přesto takovou odpověď nepřekládá na seznam
o nule položkách. Navazující operátor musí výslovně rozlišit doložený
vypnutý stav a úspěšně inventarizovaný prázdný seznam. Funkci nezapínat jen
kvůli seznamu; další IAM ani credentials kvůli této chybě nevznikly.

[projects.tenants.list](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v2/projects.tenants/list),
[OIDC seznam](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v2/projects.oauthIdpConfigs/list),
[SAML seznam](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v2/projects.inboundSamlConfigs/list).

## Rozhodnutí nutné před živým writerem

Veřejný [updateConfig](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v2/projects/updateConfig)
uvádí `updateMask`; [Config/Trigger](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v2/Config)
nedokládá zapisovatelný etag nebo jinou atomickou podmínku předchozí verze.
`updateTime` není taková podmínka. Místní model proto nemá být vydáván za
hotový bezpečný cloudový zápis a GET + PATCH za atomické porovnání a výměnu.

**Konkrétní navazující návrh ke schválení:** namísto nedoloženého globálního
CAS použít krátké výhradní administrativní okno DEV. Během něj vlastník
ani další správce nebude měnit Auth/blocking konfiguraci. Jediný operátor
zamkne své běhy, před každou operací znovu ověří úplný stav a mění pouze
vlastní create hook při zachování ostatních triggerů a credential forwarding.
Použije nejmenší doloženou podporovanou masku; dnešní Firebase CLI15.31.0
zapisuje celé `blockingFunctions`, nikoli doložené CAS jednoho mapového klíče.
Po odpovědi znovu ověří
skutečný stav; nejasný výsledek zastaví a smíří čtením. Pause/detach/uzavření
zachovají původní postup a nezávisle připravený návrat.

Tento postup **neblokuje cizí konzolový zápis technicky** a neslibuje takovou
záruku. Jde o změnu provozního předpokladu vůči dosavadnímu atomickému modelu,
proto ji nelze tiše aktivovat. Před živým použitím je nutná konkrétní dohoda
vlastníka, úplná inventura včetně vysvětlení tenant dotazu, přesný secret/IAM
plán, zapojení omezeného úklidu a nový malý pilot. Dokud to není splněné,
neexistuje živý writer ani aktivace. Nové OAuth poskytovatele návrh nezapíná.
Nativní reCAPTCHA/App Check ENFORCE nadále vyžaduje vlastní doloženou volbu.

**Navazující společný místní balík – následně schválený vlastníkem17.12.:**
po souhlasu s výhradním oknem připravit skutečný Auth writer a jeho vazbu na
zamčený journal/release bránu, rozlišit vypnutou multi-tenancy bez smyšleného
seznamu, doplnit omezené údržbové zapojení za vypnutou volbou. Ověřit dva
operátory, ztracenou odpověď, cizí změnu, restart, pause/detach/uzavření a
úklid. Spojit revizi, dokumentaci, commit/push a úplné CI. Stále pouze
místně/emulátor; žádné nové secrets/IAM/účty, živé zápisy ani nasazení.
Potom předložit přesný živý plán se samostatnou autorizací jeho zdrojů/pilotu.
[Implementace a ověření](REGISTRATION_GUARD_WINDOW_LOCAL_2026-12-17.md) tento
místní rozsah plní; samotné živé okno tím ještě neproběhlo.

## Ověření tohoto balíku

Místně prošlo52 finálních cílených testů čtení/release/artefaktu/přechodu,
3 podepsané SDK scénáře,334 provedených Functions testů a lint. Bez běžícího
emulátoru bylo1097 integračních případů výslovně přeskočených; úplné CI je
musí ověřit ve svém prostředí. Celková sada1137 nástrojových testů a19+14
skutečných Chrome scénářů prošla. Po posledním zpřesnění identity CI workflow
prošly znovu všechny52 cílené kontroly. Dokumentace/odkazy/metriky prošly.

<a id="ci-result"></a>

## Úplné CI a skutečná release brána

Zdroj **cdb83310cc2c750f4dc800a3f95203e81f75f5ab** je commitnutý/pushnutý ve
větvi `feature/registration-guard-readiness`.
[Úplné CI50058041279](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50058041279)
skončilo **success**, bez opakování. Ověřená shoda head SHA, skutečná cesta
workflow `.github/workflows/flutter.yml` a všech29 předepsaných úspěšných
kontrol včetně klienta, Functions, Rules/emulátorů, úklidu a buildu.
Nástrojový krok88s v původním120s limitu; workflow ani limity se neměnily.

Poté skutečný `prepareRegistrationGuardCandidate` a
`verifyRegistrationGuardCandidateRelease` na čistém přesném zdroji ověřily
šest kandidátních souborů proti Git blobům a živým GitHub metadatům.
Výsledek `candidateVerified:true`, stále `deployable:false`.
Otisk manifestu: `8e7fb9d004df78ddb9143415cf8d1bf99fb4614bf3d0106ca684222758b084f9`.
Privátní místní důkaz je `build/registration-guard-readiness-release-proof.json`.
Jde o skutečné provedení nové brány, nikoli pouze její fixture test.

**Tento místní balík je dokončený.** Zápisový transport/provozní dohoda,
kompletní použitelná inventura a údržbové zapojení jsou další úsek; podpisový
cloudový pilot a nativní ENFORCE se za dokončené nepovažují. Dokumentační
uzavření nemění ověřený aplikační zdroj ani nenasazuje kandidáta.

MVP registrace zůstává otevřené, váhy ani procenta se nemění. Podepsaný místní
SDK test neověřuje Google certifikát, živou registraci hooku, skutečnou Auth
chybovou obálku ani studený cloudový start.
