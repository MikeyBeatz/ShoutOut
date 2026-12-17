# Registrace – místní operátor výhradního administrativního okna

## Schválený rozsah

Vlastník17.12. po vysvětlení evidence potvrdil pokračování podle
[připraveného návrhu](REGISTRATION_GUARD_READINESS_2026-12-17.md#rozhodnutí-nutné-před-živým-writerem).
Tento balík zahrnuje místní Auth writer, journal/release vazbu, rozlišení
vypnuté multi-tenancy a omezenou údržbu za vypnutou volbou. Zahrnuje testy,
revizi, dokumentaci, commit/push a úplné CI. Větev `feature/registration-guard-window`.
Žádné živé RPC, nové secrets/IAM/Auth účty, nasazení nebo nativní ENFORCE.
Google/Apple nadále po MVP. Živý přechod a jeho konkrétní zdroje/pilot jsou zvlášť.

## Implementace a skutečné záruky

- [Plán a přechodové jádro](../../tools/registration_guard_transition.mjs)
  rozlišují původní atomický model v1 a explicitní v2 s výhradním oknem.
  V2 váže potvrzení administrace, operátora, původní30min okno a release.
  Zaměnění typů adaptérů se odmítá. Databázové instalační/transakční pojistky
  a původní limit50/450 ani obsahové/účtové retence se nemění.
- [Operátor](../../tools/registration_guard_window.mjs) odvozuje plán z
  reálného Git/artefaktu/úplného CI; hash operátora zahrnuje i jeho místní
  závislosti a údržbové zapojení. Při aktivačních příkazech ověřuje zdroj/CI
  znovu, nikoli pouze zelené údaje uvnitř JSON plánu. Společný fsync zámek
  serializuje spolupracující místní procesy i různé plánové journaly.
  Trvalé záznamy jsou v ignorovaném `docs/local/registration-guard-window`,
  oddělené od zahoditelných build artefaktů. Žádné tokens/secrets tam nepatří.
  Jiný plán nepřevezme dosud neuzavřené okno. Dead-owner recovery zachová
  pending/STOP; neobnovuje zátěž ani ztracené potvrzení slepým zápisem.
- [Auth wire adaptér](../../tools/registration_guard_auth_write.mjs) kóduje
  skutečný GET/PATCH protokol pro jediný DEV cíl a masku `blockingFunctions`.
  Nemá credentials, implicitní fetch, retry ani živý příkaz. Před PATCH ověří
  čerstvý vlastní hook, konfiguraci a oprávnění z drženého okna. Zachová
  ostatní triggery a forwarding; output-only updateTime neposílá zpět.
  Endpoint v2 musí doložit také celou přesnou politiku včetně scope, nikoli
  pouze stejný otisk klíče a prostředky.
  Po odpovědi čte skutečný stav. Nepotvrzený výsledek nechá pending.
- Prokazatelná chyba před zavoláním mutace vytvoří důvěryhodný vnitřní
  `RegistrationGuardNotSent`: journal zapíše zrušené odeslání a STOP.
  Umožní úklid, nikoli automatický další pokus. Chyba po předání požadavku
  transportu tuto výjimku nevytvoří. I nikdy nezahájené expirované okno lze
  uzavřít, pokud nejsou žádné nevyřešené/odeslané mutace nebo prostředky.
- Návratový config GET nemusí inventarizovat poskytovatele/tenanty: výslovně
  vrací `providerInventoryComplete:false`, `providers:null` a nulové počty
  si nevymýšlí. Jen v2 bezpečnostní příkazy smí použít tento částečný podklad.
  Cizí hook se neodstraňuje. Nový provider nebo změna nesouvisejícího nastavení
  proto nezablokuje odstranění právě našeho hooku. Zachová se aktuální stav.
- Bezpečnostní návrat používá místní ověření přesného čistého zdroje a
  artefaktu, nikoli dostupnost GitHubu. Toto ověření se nevydává za nové CI;
  aktivační cesta dál vyžaduje skutečné úspěšné úplné CI.

**Nejde o globální CAS ani technický zámek konzole.** Společný zámek platí
pro spolupracující procesy nad stejným pracovním kořenem; jiný host ani konzoli
neuzamkne. Vlastník musí při budoucím živém přechodu zajistit výhradní
administrativní okno. Regrese výslovně ukazuje, že změnu během PATCH lze
odhalit následnou kontrolou, nikoli slíbit její atomické vyloučení.
Při nejasném výsledku se nejprve smíří viditelný stav; není-li průkazný,
postup se zastaví. Tento návrat nenahrazuje nezávislý cloudový zásah při
ztrátě hosta, jeho souborů nebo přístupových oprávnění.

## Multi-tenancy

[Čtecí adaptér](../../tools/registration_guard_auth_read.mjs) akceptuje
specifický dokumentovaný HTTP400 `INVALID_PROJECT_ID` jako **vypnuté a
neinventarizované** tenanty pouze spolu s platnou konfigurací přesného
Identity Platform projektu a nezapnutým `multiTenant.allowTenants`.
Výstup `tenantState:disabled-unlisted`, `tenantCount:null` se liší od úspěšného
`listed-empty`/0. Cizí projekt, zapnutá/malformed konfigurace,403/404,
jiná chyba či její volný text tuto větev neotevřou. Živá odpověď nového
adaptéru se v tomto místním balíku znovu nevolala.
[Význam chyby](https://docs.cloud.google.com/identity-platform/docs/multi-tenancy-managing-tenants)
a [pole konfigurace](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v2/Config)
byly doložené předchozí čtecí přípravou.

## Připravená údržba, výchozí vypnutá

[Factory](../../functions/registration_guard_maintenance.js) má `enabled:false`,
policy/proof null a při vypnutí nečte databázi ani nezakládá časovač.
Jediné zapojení je do stávajícího účtového minute workeru; registrační
request hosty do jeho ani content artefaktu nevstupují. Nový Scheduler,
Function, secret ani provozní prostředky tento balík nezřizuje.

Po budoucím povolení se původní pageSize50 rozdělí na16 registračních,
17 archivních a17 zdrojových pracovních jednotek, pokud běží všechny tři
cesty. Bez archivu jde34 zdrojovým/16 registračním. Bez registrační údržby
zůstává původní cesta i rozdělení přesně zachované. Střídání `receipts`/`ips`
po UTC minutách nepotřebuje další cursor/zápis; limit čerpá z přiděleného
maxWork, nejvýše50. Zachovává manifest, globální čítač i původní2h lhůty.
Odmítnutá zdrojová operace nevynechá ostatní údržbu; chyba se ale nezamaskuje.

Pracovní jednotky nejsou počet účtovaných Firestore operací. Samotné
registrační čištění v základním průchodu přidá tři instalační dokumentové reads, dotaz do jedné
kolekce a transakční dočtení každého kandidáta; nejvýše přidělený počet
delete operací. Transakční retry může čtení opakovat; žádný nový
provozní nebo finanční limit tím není schválený. Konkrétní měření/zapojení
v živém profilu musí obsahovat jeho DEV plán.

## Ověření a zbývající hranice

Prošly68 finálních cílených nástrojových testů a26 emulátorových případů
instalace, údržbových rozpočtů, účtového úklidu a expirace. Loopback HTTP test
prošel celou attach/detach sekvencí včetně ztracené odpovědi. Skutečně ukončený
Node proces zanechal zamčený pending; obnova mrtvého vlastníka pouze potvrdila
pozdní commit, další PATCH neposlala. Ověřená expirace, STOP, cizí změna,
ztracené ACK, souběh dvou operátorů a uchování historie.

Celková nástrojová sada1152 testů a19+14 skutečných Chrome scénářů prošla;
poté finální cílená68 pokryla i dodatečnou scope kontrolu a trvalé umístění
journalů. Prošlo338 provedených Functions testů a lint;1098 případů bylo
bez emulátoru výslovně přeskočených. Původní test zákazu
všech guard importů byl zpřesněný pouze na schválenou vypnutou údržbu účtového
workeru; request hosty zůstávají zakázané. Předchozí neúspěšný místní výsledek
tohoto starého očekávání se nepovažuje za úspěšný finální důkaz.

Zůstávají neprovedené cloudové sběrače/kompletní nasazovací
entry point, secret/IAM a přesný živý plán/pilot. `mutateOther` a metadata
endpointu/instalace jsou injektované schopnosti; testovací imitace se nesmí
vydat za nasazený cloudový prostředek. Podepsané SDK testy nenahrazují skutečný
Identity Platform callback, studený start ani přijetí reálné chybové obálky.
MVP registrace/ENFORCE zůstává otevřené; váhy a procenta se nemění.

<a id="ci-result"></a>

## Úplné CI a skutečná zdrojová/operátorská brána

Zdroj **cf79ee2fe59defabdf85b008a1b930444e6fed66** je commitnutý/pushnutý ve
větvi `feature/registration-guard-window`.
[Úplné CI50160674159](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50160674159)
skončilo **success**, bez opakování. Ověřená shoda head SHA, skutečné workflow
a všech29 předepsaných testovacích/analytických/build kontrol. Finální
nástrojová sada obsahuje1153 testů; nástrojový krok92s v původním120s limitu.
Klientské, Functions, Rules/emulátorové, retenční sady a build prošly.

Potom skutečné `prepareRegistrationGuardWindowPlan` a
`verifyRegistrationGuardWindowRelease` na čistém přesném zdroji ověřily
šest kandidátních souborů a jedenáct operátorských zdrojů proti Git/živému CI.
Zdrojová návratová brána ověřila shodný operátorský otisk bez volání GitHubu.
Otisk artefaktu: `ea46a3c450a6b65e306f8942e464bce8a67c3ed06b23f1dd91fdcfcdb9445b83`.
Otisk operátora: `36bed110f8bd3f673023147fded2fef845de9e8359306d97bb340600148a4fdb`.
Privátní důkaz: `build/registration-window-real-release-proof.json`.

Inventurní vstup tohoto posledního ověření byl **syntetický**. Plán se
neuložil, journal/okno nevznikly, žádný transport do Auth nebo Firestore se
nevolal. Nejde o nový živý plán ani oprávnění k aktivaci. Příprava nad
skutečným zdrojem/CI je doložená; živá konfigurace a nasazení tím doložené nejsou.
**Místní balík je dokončený.** Dokumentační uzavření nemění ověřený aplikační
zdroj, nenasazuje kandidáta a nemění váhy či uzavření registrace.

## Navazující společná cloudová kompletace – návrh

1. Připravit skutečné sběrače endpointu/runtime, App Check a instalačního
   stavu namísto testovacích `inspectOther`/`mutateOther`. Endpoint má doložit
   zdroj, celou politiku/scope a prostředky, nikoli pouze opsané štítky.
   Databázové změny použijí již ověřené transakční jádro.
2. Doplnit samostatný výchozí vypnutý nasazovací vstup s líným načtením
   tajného klíče, bez `.value()` při SDK discovery a bez automatického Auth
   hooku. Runtime politika/proof se navážou až na ověřený plán; nebudou
   cyklicky zakompilované jako plánový digest závislý na vlastním commitu.
3. Znovu použít stávající deploy/source-audit postupy, připravit přesné
   selektory a metadata, ověřit cold/discovery start, cizí projekt/zdroj,
   nejasné výsledky, návrat a úklid. Spojit revizi, dokumentaci, commit/push
   a úplné CI. Potom pouze čtecí inventura DEV Functions, runtime identit
   a konfigurace pro konkrétní návrh živých zdrojů a malého pilotu.

V tomto navazujícím návrhu zatím žádné živé zápisy, secret hodnoty, nové
Auth účty, IAM změny, nasazení ani ENFORCE. Jde o další konkrétní implementační
rozsah nad hotovým wire operátorem, nikoli o schválení jeho živého zapnutí.
