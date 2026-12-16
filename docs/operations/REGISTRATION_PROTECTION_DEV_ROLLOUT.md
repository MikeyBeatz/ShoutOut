# Registrace – návrh řízeného DEV přechodu

[Stav](../PROJECT_STATUS.md) · [Priority](../TODO.md) ·
[Inventura a místní výsledek](REGISTRATION_SECURITY_2026-12-14.md) ·
[Nákladové pojistky](COST_SAFETY.md)

**Aktualizace16.12.:** [Jediné nové pokračování je dokončené](REGISTRATION_AUDIT_RETRY_2026-12-16.md#dev-result),
oba dočasné Auth účty odstraněné a režimy opět OFF. Níže uvedené přípravné
příkazy nejsou oprávněním znovu spustit již spotřebovaný pilot.

## Stav návrhu

Připraveno14.12.2026 na pokyn vlastníka pokračovat. **Vlastník celý tento
balík výslovně schválil. Celá samostatná DEV příprava je dokončená a ověřená;
klientský pokus se následně zastavil před vytvořením účtů a oba režimy jsou
opět OFF.** [Příprava](#dev-preparation-complete) ·
[zastavený pokus a oprava](REGISTRATION_AUDIT_METADATA_2026-12-14.md).
Podkladem původní místní přípravy je zdroj
`159992ff5a73f5c4d560b8878e44b57ff0226fb3` s
[úspěšným úplným CI49329418550](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49329418550).
Závěrečné podklady jsou v9b14c92 s úspěšným dokumentačním CI49336493236.
Navazující operátor a buildový kontrakt jsou ve větvi
`feature/registration-protection-dev`; výsledek kontrol a skutečné nasazení
se evidují samostatně níže. Starší úspěšné CI není souhlasem přeskočit nové CI.

Výsledek úseku: skutečně doložené auditní hodnocení podporovaných webových
Auth toků, bez blokování uživatelů; následně obnovení původních vypnutých
pozorovacích režimů. **Neuzavírá registraci proti farmám ani ENFORCE.**

## Přesný cíl a hranice

- Pouze **shoutout-dev-46c81 /696035472864**, webová aplikace
  `1:696035472864:web:744f27eac9135ba91ae785`, Hosting site stejného DEV projektu.
- Změna služby: Firebase Authentication → Firebase Authentication with
  Identity Platform. Stávající účty se nepřevádějí do nového projektu.
- Jediná případně nová servisní identita:
  `service-696035472864@gcp-sa-identitytoolkit.iam.gserviceaccount.com`.
  Jediný přidávaný projektový binding této identitě:
  `roles/identitytoolkit.serviceAgent`. Žádný nový přístup osobám/runtime účtu,
  privátní JSON klíč nebo kopie existujícího secretu.
- Auth reCAPTCHA pouze `emailPasswordEnforcementState: AUDIT`; žádný nový
  blokovací práh. App Check pouze Authentication → `UNENFORCED`.
- Kompatibilní/aktivační DEV web s připravenou obsluhou Auth chyb. Functions,
  Firestore/Storage Rules, indexy, TTL, Scheduler a jejich prostředky se nemění.
- Poskytovatelé, oprávnění k vlastnímu smazání/založení, autorizované domény,
  síla hesla, e-mailové soukromí, MFA/telefon, kvóty, právní verze a retence
  zůstávají zachované. Stávající App Check klíč a jeho TTL se nepřepisují.
- Bez produkce, main/tagů, plateb zákazníků nebo obnovení kapacitní kampaně.

### Důležitá hranice návratu

Obnovení `OFF` vypne nově zapnuté pozorování; **není downgradem služby**.
Po dokončení zůstane Identity Platform a jeho účtování podle MAU. Automaticky
se nemaže servisní identita ani spravované klíče, nemažou se účty nebo audit
a neodpojuje se billing. Zpětný přechod na základní Auth není doložený postup.
Tento trvající dopad musí být součástí výslovného souhlasu před upgradem.

## Co připravit a ověřit před prvním živým zápisem

1. Rozšířit místní plán o malý operátor s odděleným read-only/dry-run a apply.
   Pevný projekt/číslo aplikace, digest čerstvého plánu, čistý přesný commit,
   úplné CI, vazba na konkrétní artefakt a ověřený operátor jsou povinné.
   Každá fáze má původní hodnoty, výsledek a obnovitelný místní checkpoint.
   Po nejasném výsledku nejdřív GET/reconcile; neopakovat naslepo upgrade/IAM.
   Nenahrazovat tím cloudový peněžní strop ani budovat další zátěžový runner.
2. Doplnit čerstvou sanitizovanou inventuru. Vedle původních polí zahrnout
   `client.permissions.disabledUserSignup/disabledUserDeletion`, MFA/provider
   stav, přesnou servisní identitu, explicitní režimy a potřebné metrické
   deskriptory, typ/kind a intervaly čítačů/distribucí. Nepřekrývat časové
   intervaly a nesčítat kumulativní vzorky jako jednotlivé události.
   Absence hodnoty se interpretuje jen podle schématu. Inventura
   z14.12. není později platným plánem k aplikaci. Nové metadata čtení potvrdilo
   obě permissions false; plán přesto vyžaduje čerstvé pozorování před zápisem.
   Žádné exporty seznamu uživatelů, hesel nebo poštovních logů.
3. Zapojit kandidátní přepínač do kontrolovaného WebEnvironment/build kontraktu
   a manifestu. Dosavadní samostatné `SHOUTOUT_AUTH_PROTECTION_CLIENT=true`
   v diagnostickém buildu nestačí pro release. Ověřit shodu deklarovaného a
   sestaveného profilu; produkční/default profil zůstane off. Připravit návratový
   web téhož opraveného zdroje, zachovávající ostatní aktivní MVP funkce.
4. Testovat proti místním API stubům: záměnu projektu, předčasné apply, drift,
   výpadek mezi fázemi, nejasný výsledek, restart pouze k ověření/návratu,
   IAM etag/souběh, zachování ostatních bindingů a odmítnutí nového oprávnění.
   Žádný automatický souhlas s právními podmínkami. Ověřit také konec auditního
   okna a selhání metrik/úklidu; tyto situace nesmějí vytvořit úspěšný výsledek.
5. Zahrnout dokumentaci, evidenci, revizi, společný commit/push a úplné CI
   přesných zdrojů všech potřebných etap. Před upgradem prokázat připravený
   návrat pozorovacích režimů. Nová chyba mimo tento kontrakt zastaví přechod
   k vyřešení, neotevře automaticky další změny Rules nebo rolí.

## Po schválení – pořadí živého provedení

1. **Preflight bez zápisu:** čerstvý stav projektu, billing, API, Auth, IAM,
   poskytovatelů a App Check; konfigurace webu a veřejné hashe; povinné CI
   přesného zdroje. Původní běžný obsah ani kontaktní údaje se nečtou.
   Rozdíl proti schválenému plánu znamená STOP/replan, nikoli automatické
   přepisování cizí změny. Vypnutá API ani nepřipojený billing se samy neopraví.
2. **Kompatibilní DEV web:** nasadit ověřený profil a porovnat veřejné hashe.
   Nezapíná serverové blokování a nezakládá testovací účty. Stávající SDK musí
   zvládnout dosavadní přihlášení i při vypnutém reCAPTCHA nastavení.
3. **Upgrade:** `POST /v2/projects/shoutout-dev-46c81/identityPlatform:initializeAuth`,
   bez těla, následovaný čtecím potvrzením `subtype: IDENTITY_PLATFORM` a
   zachování původních kontrol. Pokud již došlo k doloženému upgradu téže fáze,
   znovu jej neposílat. [Oficiální metoda](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v2/projects.identityPlatform/initializeAuth).
4. **Servisní identita:** nejprve ověřit stav po upgradu. Chybějící identitu
   vytvořit pouze oficiální Service Usage `generateServiceIdentity` pro
   identitytoolkit v tomto projektu. Ověřit přesný výsledný e-mail. Potřebný
   binding přidat s čerstvým IAM etagem a zachováním všech ostatních částí.
   Již existující správný binding je beze změny. [Metoda identity](https://docs.cloud.google.com/service-usage/docs/reference/rest/v1beta1/services/generateServiceIdentity),
   [požadovaná role](https://docs.cloud.google.com/identity-platform/docs/recaptcha-enterprise#create_a_service_account).
5. **Audit až při dostupném klientu:** změnit pouze stav e-mail/heslo na AUDIT
   a Auth App Check na UNENFORCED. Bez zadávání vlastního blokovacího skóre;
   pokud API vyžaduje další hodnotu nebo začne blokovat, STOP/návrat, neodhadovat.
   Počkat na doložené provisionování spravovaného integračního klíče a čtením
   ověřit jeho vazbu na projekt/web. Nevyrábět vlastní náhradní klíč a neměnit
   stávající App Check klíč. Chybějící důkaz klíče není úspěšná aktivace.
6. **Krátký společný pilot a pozorování:** nejvýše30 minut od prvního
   úspěšného zapnutí auditu; přesný začátek/konec uložit předem. Nejvýše20
   výslovných uživatelských ověřovacích kroků; automatické SDK/provider
   požadavky počítat odděleně, nejde o jejich tvrdý strop. Metriky číst nejvýše
   jednou za60s; při nečitelném monitoringu pilot zastavit a vrátit režimy.
7. **Konec nebo STOP:** obnovit oba pozorovací režimy na původní OFF a ověřit
   čtením, že nejde o nejasný výsledek. Neprovádět rollback přes slepé vrácení
   celého Auth configu/IAM. Zkontrolovat přihlášení/odhlášení, stav vlastních
   fixture a metriky s ohledem na jejich zpoždění. Pokud host vypadne, nejbližší
   pokračování smí jen ověřit/obnovit režimy a dokončit vymezený úklid.

První okno nemá trvale ponechat audit bez dohledu. Místní operátor není
nezávislá cloudová automatizace: při pádu hosta nelze slíbit vypnutí přesně
ve30. minutě. Před aktivací proto musí být dostupný i ruční návrat oprávněného
operátora; jinak se okno nezahájí. Nezřizuje se nový Scheduler nebo worker.

## Pilotní data, klient a důkazy

- Nejvýše **2 nové dočasné Auth účty**: jeden běžný a jeden Business,
  vytvořené skutečným klientem až v připraveném auditním okně. Použít adresy
  nebo aliasy pod kontrolou vlastníka, aby ověření a reset neodesílaly zprávy
  cizí osobě. Adresy/hesla/odkazy se nevypisují do chatu nebo Gitu.
- Počítat s běžnými profilovými/Business/legal a technickými záznamy těchto
  přesných UID podle skutečného toku; žádné nové Shouty, komentáře, pobočky,
  propagace nebo hlášení. Před vznikem dat vymezit fixture manifest. Souhlasy
  se nezaškrtávají automaticky a Business žádost se tímto neschvaluje.
- Běžná i Business registrace, ověřovací e-mail, odhlášení, nové přihlášení,
  reset pouze dočasného účtu a vlastní smazání. Konkrétní průchod rozdělit
  podle toho, co lze dokončit automaticky a co potřebuje skutečný klient/mail.
  Tyto dva úplné registrační UI toky se místním SDK stubem zatím neověřily.
- Google pouze na **doloženém existujícím účtu s propojeným Google providerem**.
  Pokud takový účet není dostupný, jeho pokrytí zůstane otevřené; nezakládá se
  kvůli tomu třetí účet a e-mailový reCAPTCHA verdict nenahrazuje tento důkaz.
- UI úspěch a HTTP200 nestačí: vyžadovat validní tokeny a skutečné Auth
  reCAPTCHA verdikty/skóre v auditních metrikách, App Check Authentication
  pozorování a nepřerušené legitimní toky. Při chybě provisionování může Auth
  přijmout požadavek bez skutečné ochrany. [Význam metrik](https://docs.cloud.google.com/identity-platform/docs/recaptcha-metrics).
- Dočasné účty odstranit vlastní běžnou cestou. Případný nouzový zásah jen
  podle ověřeného manifestu těchto dvou nových UID a dosavadního účtového
  kontraktu; žádné změny původních účtů. Audit/potvrzení/archivní metadata
  zachovají původní lhůty, kvóty se neresetují. Neoznačovat normální retenci
  za okamžité fyzické vymazání všech stop.

## Nákladový rámec k výslovnému schválení

**Nenavyšuje se dosavadní celkový rámec5 000 Kč/měsíc pro projekt.**
Provozní cíl této malé DEV zkoušky je0 Kč v dostupných bezplatných pásmech,
nikoli záruka nuly. Původní1 000Kč kapacitní kampaň se nepoužívá ani neobnovuje.

Identity Platform má pro e-mail/sociální poskytovatele prvních50 000 MAU
zdarma a další pásmo do100 000 za0,0055 USD/MAU. Změna modelu se týká i
dosavadních aktivních účtů, trvá po vypnutí auditu; úklid fixture ji nevrátí.
[Ceník služby](https://cloud.google.com/identity-platform/pricing).

reCAPTCHA bezplatných10 000 hodnocení/měsíc sdílí napříč projekty/účty
organizace. Další pásmo do100 000 má8USD paušál, nad něj0,001USD/hodnocení.
Auditní hodnocení není automaticky zdarma. [Ceník a sdílení](https://docs.cloud.google.com/recaptcha/docs/billing-information).
Příklad místního konzervativního modelu pro100 hodnocení a nulový zbytek
bezplatného pásma je8,10USD; tento model vědomě přičítá paušál i jednotkovou
cenu, nejde o nabídku nebo přesné vyúčtování. Není to Kč limit ani finanční
rezervace. Ceny v měně fakturace a dostupné údaje o MAU/spotřebě se ověří
před živým zápisem. Nedoložené společné bezplatné pásmo se v modelu nastaví
na0; kvůli tomu se bez souhlasu nečtou ostatní projekty nebo celá organizace.
Neznámé MAU ani vyúčtování se nevydávají za skutečnou nulu. Při nesouladu
s rámcem nebo nezvládnutelném cenovém riziku se přechod nezahájí.

Navržené technické STOP: uplynutí30 minut, vyčerpání20 vlastních uživatelských
kroků, chyba/drift konfigurace, nedostupná metrika nebo neočekávaný růst.
Konkrétně při nejméně100 nových záznamech v kterémkoli ze dvou Auth čítačů
`token_count`/`verdict_count` od začátku okna pozastavit vlastní akce a obnovit
OFF. Jde o navrhovanou reakci pilotu, nikoli nový registrační limit produktu.
Čítače nejsou totéž co počet účtovaných reCAPTCHA assessments; nemají se
vydávat za zaručený cenový strop ani sčítat dohromady jako dvě různé skupiny.

Metriky a vyúčtování mají zpoždění; počet vlastních kroků neomezuje cizí provoz,
nový tarif ani samostatný klíč neoddělují společné bezplatné pásmo. Budget,
operátorský STOP a konec auditního okna **nezaručují tvrdé zastavení útraty**.
Pokud je vyžadována absolutní garance5 000 Kč nebo jiného pevného maxima,
tento návrh ji neposkytuje a upgrade se nesmí provést na základě takového
očekávání. Nedoložené alerty se neoznačí za zapnuté a vypnutí API/billingu se
nepoužije jako implicitní návrat, protože by zasáhlo další funkce.

## Jeden společný balík ke schválení

Schválení zahrne implementaci operátoru, rozšířenou čtecí inventuru,
konfigurační/buildový kontrakt, místní testy, revizi a dokumentaci, commit/push
a úplné CI. Až poté výše vymezený upgrade, servisní identitu/roli a DEV web;
auditní okno, dva klientem založené účty a úklid až při dostupném klientu.
Při nejasném API/rozpočtu/provisionování se další fáze zastaví.
Žádné ENFORCE, blokovací skóre, globální/IP produktové limity, nové Functions,
obecné změny Rules, servisních kvót, retenčních lhůt, produkce nebo main.

Po ověření tohoto úseku připravit návrh další ochrany podle získaných dat.
Krátký pozitivní pilot neposkytuje statistický důkaz pro všechny skutečné
uživatele a žádné z otevřených kritérií startovní brány se tím nevynechává.

## Operátor a provozní příkazy

`tools/registration_protection_dev.mjs` nemá implicitní apply. Cíl je pevný DEV,
identita pochází z existující ověřené CLI relace vlastníka projektu. Soukromé
plány a journal jsou pouze v ignorovaném `build/registration-protection-dev/`;
do Gitu patří sanitizované výsledky, nikoli kontakty či tokeny. Journal používá
výhradní procesní zámek, fsync souboru a atomickou výměnu. Nejde o garanci
proti ztrátě disku či napájení hosta; ruční návrat musí zůstat dostupný.

Příkazy spouštět připnutým Node22 z kořene čisté pracovní kopie přesného
schváleného zdroje, s dostupnými připnutými Flutter/Firebase CLI a gh:

```text
node tools/registration_protection_dev.mjs inventory --session=inventory.json
node tools/web_environment.mjs build dev --archive --business-identity=active --registration-protection=compatible
node tools/registration_protection_dev.mjs plan --session=transition.json --source=CELÉ_SHA --ci=ÚPLNÉ_CI --manifest=build/environments/dev.manifest.json --directory=build/web-dev
node tools/web_environment.mjs deploy dev --archive --business-identity=active --registration-protection=compatible --project=shoutout-dev-46c81 --apply
node tools/registration_protection_dev.mjs upgrade --session=transition.json --apply
node tools/registration_protection_dev.mjs identity --session=transition.json --apply
node tools/registration_protection_dev.mjs status --session=transition.json
```

Před upgrade musí být doložena shoda veřejných hashů kompatibilního webu a
zachování všech ostatních aktivních přepínačů. Build s registrační volbou
vyžaduje čistý zdroj a manifest nese SHA; operátor navíc ověřuje úspěšné úplné
CI stejného SHA, přesný artefakt, čerstvou inventuru a fingerprint operátora.
Změna dokumentace v HEAD po dokončení přípravy není záminkou obejít kontrolu:
pozdější audit se spouští z původní čisté pracovní kopie téhož zdroje/artefaktu.
Výchozí i produkční konfigurace zůstávají bez zapnutého přepínače.

Teprve při dostupném vlastníkovi/klientu a ručním návratu vytvořit místní
fixture manifest: dvě vlastní adresy/aliasy, zamýšlený běžný/Business tok,
začátek okna a později skutečná nová UID. Před registrací musí být doloženo,
že nejde o původní účty. Nepoužívá se seznam všech účtů ani administrátorské
založení. Každý skutečný krok 1–20 evidovat samostatně:

```text
node tools/registration_protection_dev.mjs audit --session=transition.json --client-ready --apply
node tools/registration_protection_dev.mjs record-step --session=transition.json --step=1
node tools/registration_protection_dev.mjs restore --session=transition.json --apply
```

Auditní příkaz zůstává běžet s nejvýše minutovým pollingem; Ctrl+C vyvolá
návrat. Návrat lze vyžádat i samostatným příkazem. Po pádu procesu nejprve
`status`, potom `restore --recover --apply`; starý zámek se odstraní pouze při
doloženě mrtvém PID. Nejasný zápis se neopakuje naslepo a nové auditní okno
se ze starého journalu nespustí. Neúspěch kteréhokoli PATCH při zapnutí spustí
pokus o OFF; úspěšný návrat nezmění neúspěšný pilot na úspěch.

Při `manualCheckRequired:true` nebo výpadku hosta musí existující oprávněný
operátor v Google Cloud Identity Platform → Settings → reCAPTCHA vrátit
e-mail/heslo na OFF a ve Firebase App Check → Authentication vypnout
pozorování (OFF), potom doložit obě hodnoty čtením. Nevypínat Auth/API/billing,
nemazat spravované klíče a nevracet celý starý config/IAM. Ztracený přístup,
nedostupné CI, drift či nečitelná metadata se netají jako úspěšné vypnutí.

## Rozšířená metadatová kontrola14.12.

Pouze čtení potvrdilo vlastní signup/deletion povolené, nepřítomnou servisní
identitu a stávající roli vlastníka. Původní stav Auth i oba režimy jsou stejné
jako při první inventuře; žádný upgrade ani živé fixture nebyly provedené.
Nativní čítače tokenů/verdictů jsou DELTA INT64, skóre DELTA DISTRIBUTION.
App Check Auth se odděluje filtrem služby `identitytoolkit.googleapis.com`
nad `firebaseappcheck.googleapis.com/services/verification_count`, DELTA INT64;
chybějící app_id se neodfiltruje, jinak by zmizely požadavky bez tokenu.
Schéma deskriptorů a `service_id` se kontrolují ještě před auditní aktivací.

Agregace používá nealignované intervaly, odmítá překryvy a kumulativní vzorky.
Interval přes hranici okna započte konzervativně a zvlášť označí; žádná série
znamená neznámé pokrytí, nikoli dokázanou nulu či validní token. Do důkazů
odcházejí pouze technické třídy a agregace, ne vstupní kontakty či tokeny.

## Místní výsledek před úplným CI

Operátor, výhradní journal, ochrana IAM etagu, návrat obou režimů a buildový
kontrakt jsou implementované. Všech892 klientských testů s kandidátní volbou
true prošlo; analýza bez nálezů. Kompletní místní sada nástrojů vykázala
1048/1050: dva nové testy odhalily odmítnutí povoleného restore při recover
a závislost testovacího importu na cwd. Obojí je opravené, následná celá cílená
sada31/31 prošla i z adresáře tools. Následná revize propojení zachytila
nesoulad GET rozhraní sběrače/cloudového adaptéru; oprava a integrační regrese
prošly, nyní32/32. Ostatních1019 testů v úplné sadě prošlo.
Výsledky nejsou vydávané za úspěšné úplné CI nového zdroje; to následuje
po společném commitu/pushi. Samostatná kontrola přepínače v místním Chrome
nedokončila načtení a byla ukončená; není úspěšným důkazem. Kandidátní release
build a jeho manifestová kontrola prošly. Předepsané serverové/emulátorové sady
a build znovu ověří úplné CI opraveného zdroje, první CI60ed7a2 se nepoužije.

[Sanitizované metadatové důkazy](REGISTRATION_PROTECTION_DEV_EVIDENCE_2026-12-14.json)
potvrzují výchozí FIREBASE_AUTH/OFF/OFF a schémata metrik. Skutečné MAU,
společná bezplatná kvóta a faktura nejsou těmito metadata čteními zjištěné
a nejsou vykazované jako nula. Žádné cloudové změny nebo nové účty zatím;
DEV web zůstává61ed8da. Váhy a otevřený registrační celek se nemění.

## DEV první fáze a oprava ověření agenta

Zdroj **a12b7c47207dff126f396e64c66a5f16e83c3392** má
[úspěšné úplné CI49358324484](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49358324484),
včetně všech předepsaných sad a buildu, nástrojový krok96s v původním120s.
Místní celá sada1051/1051 a klient892/892 prošly, analýza bez nálezů.
Kompatibilní web je nasazený v shoutout-dev-46c81 jako Hosting
**84c28ff7331df646**; všech68 veřejných hashů odpovídá artefaktu.
Jediný další buildový soubor `.last_build_id` je vyloučený Hosting ignore.
Ostatní konfigurace je shodná s předchozím webem. Návratový OFF web stejného
zdroje je připravený. První CI60ed7a2 bylo zrušené po místní opravě propojení.

Upgrade na **IDENTITY_PLATFORM je potvrzený** a původní chráněné Auth nastavení,
poskytovatelé, kvóty, klíč App Check, API i ostatní IAM bindingy se shodují.
Oba režimy jsou nadále OFF. Následující generování servisní identity skončilo
bez API chyby, ale operátor poté chybně vyložil projektové IAM404 jako absenci
a skončil `identity-not-ready`. **Generování se neopakuje**, role zatím nebyla
zapsaná, audit nebyl zahájený a dočasné Auth účty nevznikly. Původní journal
`transition.json`/digest1f161724…a1e8d22 zachovává completed upgrade/pending identity.
Původní inventurní údaj exists:false se proto nesmí používat jako důkaz
neexistence Google spravované identity; šlo o nesprávnou interpretaci čtení.
[Google rozlišuje servisní agenty od účtů vlastněných projektem](https://docs.cloud.google.com/iam/docs/service-account-types).
Přímé čtení přes wildcard vrátilo403 a není důkazem absence. Pokus přečíst
úzce vymezená operační auditní metadata skončil429; žádné potvrzení z něj
neodvozujeme a nezvyšujeme kvóty.

Následné čtení doložilo zachování38 Functions, obou jobů a obou Rules release.
První odlišný hash jediné eventové Function byl prokazatelně jen jiné pořadí
stejných event filtrů: jejich permutace reprodukují oba hashe, updateTime,
zdroj, prostředky a ostatní konfigurace jsou shodné. Žádné takové prostředí
nebylo tímto úsekem nasazováno. Měna připojené fakturace je CZK; skutečné MAU,
společná bezplatná kvóta a faktura zůstávají nezjištěné. Čtyři živé metrické
dotazy byly přijaty, zatím bez sérií; není to důkaz hodnocení uživatelů.

### Úzké dokončení stejného schváleného kroku

Oprava interpretuje neadresovatelný spravovaný účet jako **neznámý**, nikoli
neexistující. Běžné první provisionování vyžaduje přesný e-mail v úspěšné
odpovědi Service Usage a po přidání role čtecí potvrzení přesného bindingu;
nepředstírá čtení privátního stavu Google účtu. Chybějící role před auditním
oknem či během něj znamená STOP. Pět nových regresí doplňuje nyní37/37 kontrol.

Pro již provedenou první fázi vznikne po úplném CI opraveného zdroje nový
navázaný plán, odkazující na celý původní plán a digest jeho nezměněného
checkpointu. Přijme pouze potvrzený upgrade + pending identity, stejného
operátora, původní chráněná data a režimy OFF, bez jakéhokoli předchozího auditu
nebo STOP. **Smí pouze doplnit původně schválený binding existujícího agenta;
žádný upgrade nebo GenerateServiceIdentity nepošle.** Pokud IAM odmítne cílový
principal, skončí bez jeho znovuvytváření. Nejasný IAM zápis se pouze čte
a případně potvrdí, neopakuje se naslepo. Původní historie, rozsah identity,
role,30min/20 kroků/100 záznamů, rozpočet i všechny ostatní meze zůstávají.

```text
node tools/registration_protection_dev.mjs plan --session=identity-continuation.json --prior=transition.json --source=OPRAVENÉ_SHA --ci=ÚPLNÉ_CI --manifest=OPRAVENÝ_MANIFEST --directory=OPRAVENÝ_WEB
node tools/registration_protection_dev.mjs identity --session=identity-continuation.json --apply
```

Toto je dokončení již schválené servisní role po nalezené chybě operátoru,
nikoli nové oprávnění, tarif, reset kvót nebo nové auditní okno. Před živým
použitím musí projít nové úplné CI přesného zdroje a kontrola artefaktu.

<a id="dev-preparation-complete"></a>

## DEV příprava dokončená – živý pilot ještě otevřený

Opravený zdroj **992900ccd1ea47b631cb44b4e8b27ec5025e94f0** má
[úspěšné úplné CI49367987580](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49367987580),
včetně všech předepsaných sad/buildu; tools85s v původním120s. Celá místní sada
1056/1056 a cílených37/37 prošly;892 klientských a analýza zůstávají doložené
pro nezměněný klientský kód. Kandidátní release byl znovu sestavený z čistého992900c.
Jeho všech68 veřejných souborů je totožných s nasazeným a12b7c4 a znovu
ověřených na webu. **Hosting proto zůstává84c28ff7331df646**, zbytečný další
rollout se neprováděl. Zdroj operátoru992900c a původní frontend nasazení a12b7c4
se v důkazech nezaměňují. Návratový OFF frontend a původní baseline jsou zachované.

Čerstvý navázaný plán **99b9918e…487700a** zachovává původní plán/checkpoint
a všechny meze. Proběhlo pouze doplnění přesně jednoho nepodmíněného projektového
bindingu `roles/identitytoolkit.serviceAgent` přesnému Google agentovi z návrhu.
**Upgrade ani GenerateServiceIdentity se neopakovaly.** Následné čtení potvrdilo
binding i nezměněný hash ostatního IAM227105fd…95656, bez dalších rolí agenta.
To je potvrzení projektového oprávnění; stav privátního Google účtu se nevydává
za přímo pozorovaný přes IAM GET. Původní checkpoint zůstává beze změny,
jediné navázané pokračování je `identity-continuation.json`.

[Sanitizovaný konečný důkaz](REGISTRATION_PROTECTION_DEV_RESULT_2026-12-14.md):
IDENTITY_PLATFORM, email reCAPTCHA **OFF**, App Check Authentication **OFF**,
původní chráněné Auth nastavení, poskytovatelé, kvóty, klíč/TTL a ostatní IAM
shodné. Závěrečně znovu ověřeno38 Functions, oba joby a oboje Rules.
Nové dočasné Auth účty ani obsah nevznikly, audit nebyl zahájený. Upgrade/MAU
model zůstává; skutečné MAU, účet a společná bezplatná kvóta se neoznačují za0.
První zastavení a všechny původní důkazy jsou zachované. Bez produkce/main,
nových Functions, Scheduleru, obecných rolí, kvót, klíčů nebo retenčních změn.

### Tehdejší další krok – již spotřebovaný pokus

**Následující příkazy jsou historické.** Pokus14.12.22:15–22:17 SEČ je STOP,
režimy OFF a nové okno není schválené. Nepoužívat starý plán ani nevytvářet
další pokračování z původního předchůdce. Aktuální výsledek a další návrh jsou
v [reportu opravy](REGISTRATION_AUDIT_METADATA_2026-12-14.md).

Před auditním oknem ověřit dostupnost skutečného klienta, vlastnictví obou
adres/aliasů, že nejde o původní účty, a dostupný ruční návrat. Vyplnit pouze
soukromý manifest; žádná hesla ani automatické právní souhlasy. Kód už není
nutné měnit. Použít čistou pracovní kopii **992900c**, její původní úplné CI,
odpovídající artefakt a výhradně existující `identity-continuation.json`:

```text
node tools/registration_protection_dev.mjs audit --session=identity-continuation.json --client-ready --apply
node tools/registration_protection_dev.mjs record-step --session=identity-continuation.json --step=1
node tools/registration_protection_dev.mjs restore --session=identity-continuation.json --apply
```

Dokumentační commit v HEAD není náhradou ověřeného992900c; před spouštěním
se musí vybrat příslušná čistá pracovní kopie. Původní `transition.json` už
slouží pouze historii a **nesmí se použít k výrobě dalšího plánu/okna**.
Před pilotem operátor čtením ověří jediné navázané pokračování. Tato spotřeba
předchůdce není globálně automaticky zamknutá napříč novými soubory; procedurální
kontrola se nesmí vydávat za takovou pojistku. Nový pilot nebo změna obálky by
vyžadovaly nové konkrétní schválení, ne obnovu počítadel starého běhu.

Nejvýše2 nové účty/20 kroků/30 minut a STOP100 v kterémkoli čítači zůstávají.
Počkat na skutečný spravovaný Auth klíč a hodnotit skutečné tokeny/verdict/skóre
i Authentication App Check. Skutečné Google přihlášení jen na doloženém již
propojeném účtu, jinak pokrytí zůstane otevřené. Potom vlastní smazání přesných
fixture a potvrzený návrat obou režimů OFF. ENFORCE, globální ochrany a celé
kritérium registrace zůstávají otevřené; stupnice se touto přípravou nemění.
