# Přezdívky a ochrana registrace v DEV

## Společný zdroj 20. 12. 2026

Základem je 9b1a4f3 včetně [převzetí přezdívek 41b1577](NICKNAME_NAMESPACE_LOCAL_2026-12-19.md).
Z větve klienta 9c7e135 přibyly změny od společného 3941f16 mimo dokumentaci.
Zachovány jsou obě sady testů v tools/package.json, rozlišení odmítnutí 6aab1a2
a [opravy klienta po pilotu](REGISTRATION_GUARD_DEV_2026-12-18.md#c90-client-dev-result).
Schválený rozsah zahrnuje místní přípravu, úplné CI a čtecí inventuru po jeho
úspěchu. Původní web 9c7e135 nahradil [ověřený přechod](#dev-activation).

## Připravené režimy

[Webový nástroj](../../tools/web_environment.mjs) přijímá explicitní volbu
`--nickname` pouze v DEV s `--archive --business-identity=active --registration-protection=compatible`.
Bez volby se původní konfigurace nemění. Kontrola před vydáním znovu předává
stejnou volbu, ověřuje přesný čistý zdroj a porovnává manifest i soubory.
Připravená pravidla se sestavují odděleně. Změna klienta je sama neaktivuje.

| Režim | Zápis klienta | Podmínka |
|---|---|---|
| off, compatibility | Dosavadní přímý | Jen před uzavřením přímých zápisů |
| active | setNickname | Po převzetí a úplném pokrytí všech tří kolekcí |
| rollback | setNickname | Zachovat kompatibilní server, rezervace a uzavření přímých zápisů |

Při problému pozastavit změny jmen, zachovat zrušení nedokončené registrace
a ponechat řídicí dokument. Starší web a účtové workery po uzavření zápisů
nejsou bezpečnou návratovou verzí. Nepřepisovat původní důkaz instalace
registrační ochrany při změně balíčku účtových workerů. Ověřit shodu jejich
konfigurace s původním dokladem a zvlášť identitu nového kódu. [Údržba](../../functions/registration_guard_installation.js)
před úklidem porovnává zdroj, otisk původního balíčku i plánu. Nová instalace
ochrany ani vynulování počítadel není součástí tohoto přechodu.

## Čtecí inventura

V čistém zdroji s předepsaným Node spustit po úplném CI
`node tools/nickname_inventory.mjs shoutout-dev-46c81 RUN_ID`.
[Nástroj](../../tools/nickname_inventory.mjs) ověří místní HEAD, GitHub workflow
a úspěch povinných kroků. Při existenci řídicího dokumentu skončí před skenem.
Používá vždy stejný serverový čas, transakce pouze ke čtení a stránky nejvýše
50 dokumentů. Klasifikátor obdrží pouze get/getAll a nikdy se nevolá jeho
zápisová část. Nečte Auth. Výsledkem jsou počty podle kolekce a typu nálezu,
bez ID, e-mailů a přezdívek. Při chybě není výsledek úplný.

Jeden účet může být zastoupen ve všech třech kolekcích. Počet kandidátů
převzetí vychází z users, součet řádků by uživatele započítal vícekrát.
Při neshodě doložit původ před dalším krokem. Žádné automatické přejmenování.
Tento snímek nevydává oprávnění k převodu. Přechodový nástroj nadále přijímá
pouze emulátor.

## Otevřená ochrana registrací

V DEV platí 100 rezervací za pevnou hodinu UTC, z toho nejvýše 10 na IP.
[První audit](REGISTRATION_AUDIT_RETRY_2026-12-16.md#dev-result) zachytil jeden
chybějící token a jedno selhání v auditu. Izolovaný Chrome se SDK 12.19.0
ověřil první registraci se dvěma pokusy, připravenou registraci s jedním,
odmítnutí chybějícího tokenu i po druhém pokusu a přerušenou odpověď.
To podporuje možné vysvětlení prvním požadavkem SDK. Souhrnné metriky
neumožňují přiřadit tyto dvě události jednomu požadavku.

Před vynucením samostatně vyhodnotit pokrytí přihlášení, registrace a resetu,
dostupnost signálů zařízení a rizika, rozdíl mezi prvním pokusem a konečným
odmítnutím a dopad na legitimní provoz. Navržené sledování oddělí počet
pokoušejících se registrací, spotřebu rezervací, odmítnutí a selhání služby.
Ověřit dostupnost agregovaných metrik a upozornění na nárůst, dohodnout
příjemce a podmínky návratu. Nové alarmy, limity ani nativní vynucení
se tímto balíkem nezavádějí. Pro Auth zůstává OFF/OFF. Google a Apple po MVP.

| Kritérium [plánu MVP](../MVP_SERVER_PLAN.md#app-check) | Doložený stav a zbývající kontrola |
|---|---|
| Rezervace při vytvoření účtu | [Ochrana](../../functions/registration_guard.js) používá globální čítač a čítač podle IP. UID je součástí ověření shody opakované události. Samostatnou kvótu UID to nedokládá. |
| Zařízení a riziko | Vyhodnotit dostupné signály pro jednotlivé cesty. Ověřit i pokrytí přímých volání mimo formulář. |
| Sledování nárůstu | Samostatně doložit dostupný zdroj metrik, prahy, příjemce a skutečné doručení zkušebního upozornění. |
| App Check a e-mailová reCAPTCHA | Přehledy Firestore, Auth a obsahových funkcí hodnotit odděleně. Před změnou režimu doložit úspěšnost legitimních toků a možnost návratu. |

## Místní ověření

- Flutter 934/934, lint Functions a cílené serverové a provozní testy 154/154.
- Firestore 90/90, následně rozšířená sada řádků 9/9 včetně 51 dalších
  anonymních markerů, simulované neshody a ověření nulového zápisu.
  Osm případů se překrývá. Node 22.23.4, angličtina pouze v emulátoru.
- Webový nástroj a návaznosti 47/47. Izolovaný Chrome 21/21, bez volání
  živého Auth a vyhodnocování CAPTCHA. Starší průzkumný běh na Node 24 jednou
  vyčerpal čekání na zámek při dvojí instalaci. Pět opakování a cílová verze
  prošly. Příčina jednorázového timeoutu zůstává nejistá.

## Výsledek společného CI a inventury DEV

Zdroj [c9ff6684b5cb344776b38b37940a11fc00c61ca5](https://github.com/MikeyBeatz/ShoutOut/commit/c9ff6684b5cb344776b38b37940a11fc00c61ca5)
prošel [úplným CI 50653515742](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50653515742).
Inventurní nástroj ověřil všech 29 požadovaných kroků proti čistému HEAD.
Na místní konfiguraci DEV prošly všechny čtyři režimy a samostatná kompilace
Flutter Web v režimu release s aktivním přepínačem. Konfigurace návratu je
shodná s aktivní. Místní sestavení bez klíče Geoapify sloužilo jen k ověření
kompilace. Žádné vydání ani migrace neproběhly.

Firestore `shoutout-dev-46c81`, čas čtení 20. 12. 2026 17:33:37.284 UTC.
Řídicí dokument dosud neexistoval. Všechny stránky se četly ze stejného
snímku. Čísla ve sloupci „nález“ jsou počty dokumentů.

| Kolekce | Celkem | Nová verze | K převzetí | Držené při mazání | Prázdné | Nález |
|---|---:|---:|---:|---:|---:|---:|
| users | 25 | 0 | 9 | 4 | 0 | 12 |
| publicProfiles | 15 | 0 | 9 | 4 | 0 | 2 |
| nicknames | 25 | 0 | 9 | 4 | 0 | 12 |

Doplňující čtení k uvedené milisekundě ověřilo vazby podle vlastníka
bez výpisu identifikátorů. **26 nálezů se týká 12 účtových profilů.**
Není to počet existujících účtů v Auth. Auth se při inventuře nečetl.

| Nález | Profily | Doklad |
|---|---:|---|
| `identity-orphan` | 10 | Existuje soukromý profil a jedna odpovídající rezervace, chybí veřejný profil. Bez žádosti o smazání. Každý případ zachycen dvakrát. |
| `retained-identity-invalid` | 1 | Při mazání je veřejný profil anonymní a v soukromém chybí pole `createdAt`. Jeden případ ve třech kolekcích. |
| `retained-claim-invalid` | 1 | U dalšího účtu v mazání jsou systémový čas vzniku dokumentu rezervace i jeho `createdAt` pozdější než vznik žádosti o smazání. Jeden případ ve třech kolekcích. |

### Původní postup před aktivací

1. Připravit místní ověření a plán nápravy. U deseti chybějících veřejných
   profilů doložit trvající vlastnictví ze stejné registrace, vyloučit
   smazání i změnu vlastníka a určit přesně povolená veřejná pole.
   Ověřit souběh s registrací, úpravou profilu, mazáním a ztracenou odpovědí.
   Starý [nástroj](../../tools/account_identity_writes.mjs) nespouštět bez
   doplnění těchto kontrol a návaznosti na revizi přezdívek.
2. Oba případy v mazání ponechat pod původní retencí. Prověřit původ
   rezervace, stav obou úloh a pravidla konečného úklidu. Nedopočítávat
   čas vytvoření, nepřepisovat datum rezervace, neobnovovat veřejný profil
   a neuvolňovat jméno ručně. Nejasný původ dál zastaví aktivaci.
3. Teprve podle důkazů předložit k samostatnému schválení přesné opravy
   a živý přechod. Dosavadní návrh zahrnuje novou `setNickname`
   (europe-west3, min 0, max 1, souběh 1, 256 MiB, 15 s), kompatibilní
   `cleanupOperationReceipts`, `accountDeletionRequestCreatedDev` a
   `resumeAccountDeletionJobsDev`, Firestore Rules a web. Ověřit skutečné
   prostředky, zachovat plánovače a registrační ochranu.
4. Před převodem vyloučit [staré zapisující nástroje](NICKNAME_NAMESPACE_LOCAL_2026-12-19.md#budoucí-dev-přechod--pouze-návrh),
   ověřit doběhnutí starých verzí a uzavření přímých zápisů. Znovu projít
   všechny tři kolekce ve stabilní revizi. Aktivaci povolit až po úplném
   pokrytí bez nálezů. Dodržet nejvýše 50 zdrojů a 450 zápisů na dávku.
   Při neshodě zůstat v pozastaveném režimu se zachovaným úklidem.

<a id="local-reconciliation"></a>

## Místní příprava nápravy 12 nesrovnalostí

Větev `fix/nickname-reconciliation` navazuje na inventuru z 20. 12.
Čísla 10 + 1 + 1 jsou výsledkem tehdejšího snímku. Následující ověření
používá pouze syntetické dokumenty a náhradu Auth v paměti. Počet skutečně
opravitelných záznamů upřesňuje [následné čtení DEV](#dev-reconciliation).

### Deset chybějících veřejných profilů

[Místní nástroj](../../functions/nickname_reconciliation.js) pracuje pouze
v emulátoru `shoutout-rules-test` na `127.0.0.1:8080`. Nemá veřejný endpoint.
Používá [plán přechodu](../../functions/nickname_namespace_transition.js)
a ověřuje pozastavený zápis jmen během kontroly. Postup pro každý účet je
samostatný, aby jeden úspěšný zápis zneplatnil dřívější výsledky auditu.

1. Čtení ověří vlastníka, jedinou rezervaci, kanonický klíč, soukromý profil,
   platnou roli a absenci veřejného profilu, žádosti o smazání i potvrzení
   zrušené registrace. Ověřená aktivní identita v simulovaném Auth musí
   předcházet profilu a rezervaci nebo vzniknout současně. Existující
   `archiveIdentityCurrent` musí souhlasit s časy Auth i profilu.
   Logo vyžaduje zvláštní ověření. Výstup obsahuje jen otisk a stav auditu.
2. Po kontrole schváleného plánu a uzavření přímých zápisů transakce znovu
   načte podklady a porovná verze. Vytvoří výhradně chybějící veřejný profil
   se stejnou projekcí jako [registrace](../../functions/nickname.js).
   Zveřejní přezdívku, čtyři údaje avataru a případnou roli ze záznamu rolí.
   Neznámá role nebo neshoda úrovně zastaví vytvoření. Soukromá pole se
   nekopírují. Druhý zápis zvýší revizi a zahájí kontrolu všech kolekcí od začátku.
3. Opakování po ztrátě odpovědi může jen potvrdit shodný výsledek v následující
   revizi bez dalšího zápisu. Jiné verze, změněný dokument nebo chybějící
   profil po dřívější opravě vyžadují novou kontrolu. Starým plánem nelze
   profil znovu vytvořit. Dokud jsou přítomné nálezy, aktivace zůstává uzavřená.

### Dva účty v mazání

- [Kontrola držené rezervace](../../functions/nickname_namespace_rows.js)
  u starého profilu bez pole `createdAt` připouští pouze stav `retained`.
  Vyžaduje shodné údaje obou úloh se správným termínem, dokončenou archivaci
  v5 s doloženým maskováním a klíčem rezervace, plánovaný úklid před uzavřením
  příjmu a anonymní veřejný dokument. Soukromý profil ani rezervace se nesměly
  změnit po žádosti. Chybná hodnota včetně null výjimku nesplňuje. Čas se
  nedopočítává a nic se nezapisuje. Běžný účet takto posoudit nelze.
- Čas vzniku dokumentu rezervace nebo jeho `createdAt` po žádosti vyvolá
  `retained-claim-after-request` i při shodě UID a názvu. Původní inventura
  zahrnovala tento případ v `retained-claim-invalid`. Aktivace se zastaví.
  Audit rezervaci neuvolní ani po uplynutí lhůty. Samostatný stávající
  [konečný úklid](../../functions/account_purge_job.js) se nemění. Při jeho
  dokončení se kontroluje mj. shoda UID, proto je nutné včas ověřit, zda
  novější doklad opravdu patří původnímu účtu.

### Výsledky a další krok

V emulátoru prošlo 41 různých cílených scénářů. Dvě dotčené sady po opravě
časového testu prošly 21/21, zbylých 20 bylo úspěšných v prvním běhu.
Původní rozdíl jedné nanosekundy se při uložení nezachoval. Test nyní
ověřuje načtení rozdílu jedné mikrosekundy i pozdější vytvoření dokumentu
se starou hodnotou pole. Po svázání otisku s revizí a stavem auditu
prošlo znovu pět dotčených scénářů. Prošel cílený ESLint.

[Testy přechodu](../../functions/nickname_namespace_transition.integration.test.js)
ověřují deset oprav, opakování, souběh, změnu identity, role a podkladů,
zrušení registrace, mazání a zákaz aktivace při pozdější rezervaci.
[Testy řádků](../../functions/nickname_namespace_rows.integration.test.js)
pokrývají obě časové neshody, všechny tři kolekce a nulový zápis při mazání.

<a id="dev-reconciliation"></a>

## Čtecí ověření 12 případů v DEV 20. 12. 2026

[Zdroj 25a1642](https://github.com/MikeyBeatz/ShoutOut/commit/25a164208fb4f797bc239e743eb0659d8b016d20)
prošel [úplným CI 50671347543](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50671347543).
Ověřeno všech 29 požadovaných kroků proti přesnému commitu.
Ve Firestore projektu `shoutout-dev-46c81` se k 20:16:02.812 UTC shodovaly
počty 25/15/25, žádný z dokumentů tří kolekcí neměl novější verzi než při
první inventuře a řídicí dokument stále chyběl. Podle stejných znaků se
vyčlenilo 10 + 1 + 1 případů. Teprve poté následovalo jediné dávkové čtení
Auth podle těchto 12 UID. Všechna čtení Firestore měla společný čas.
Bez zápisu do DEV, exportu kontaktů, nasazení nebo změny přístupu.

### Stav deseti testovacích účtů před rozhodnutím o smazání

- Všech deset odpovídá UID a jménem [historickým testovacím účtům](../../tools/seed_test_users.mjs)
  a má příznak `isTest`. Původní nástroj vytvářel soukromý profil a rezervaci
  bez veřejného profilu. Při kontrole se četl jen jeho zdrojový kód.
- Všech deset účtů v Auth existuje, jsou povolené a mají ověřený e-mail.
  Vznik účtu nepředcházel žádný z kontrolovaných časů profilu ani rezervace.
  Každé jméno má jediného vlastníka a jedinou odpovídající rezervaci.
  Kontrola tvaru přezdívky, avataru a veřejných polí prošla u všech deseti.
- Žádná žádost o smazání, potvrzení zrušení dané registrace, Business logo,
  dokument role ani aktuální archivní vazba. Archiv tedy neposkytuje další
  nezávislý důkaz totožnosti. Následně vlastník zvolil [smazání těchto
  účtů](#seed-retirement) místo vytváření veřejných profilů.

### Dva doložené případy v mazání

Oba účty v Auth chybějí. Veřejný profil je maskovaný, hlavní úloha v5
dosáhla `content-archived` se shodným klíčem rezervace, úklid je `scheduled`.
Obě úlohy jsou svázané se stejnou žádostí a původním termínem po 60 dnech.

| Případ | Zjištění | Výsledek klasifikace a termín v SEČ |
|---|---|---|
| Chybějící pole `createdAt` | [Business pilot z 13. 12.](../plans/BUSINESS_PILOT_COMPLETION.md#owner-deletion-complete) odpovídá účtem, rezervací, verzemi žádosti i obou úloh a termínem. | `retained`, 11. 2. 2027 ve 21:25. Čas se nedoplňuje. |
| Rezervace po žádosti | [Oprava syntetického účtu z 27. 11.](../plans/accounts/ARCHIVE_LEGACY_DEV_ASSESSMENT.md#oprava-přípravy-syntetického-profilu) odpovídá plánu, jeho otisku, potvrzení i výsledkům úloh. | `retained-claim-after-request`, 26. 1. 2027 ve 22:57. Tento nález dál brání aktivaci. |

U listopadového případu dokládá místní `first-fixture-completion-plan.json`
chybějící rezervaci při již existující žádosti a úloze. Otisk přepočtený
z plánu souhlasí s `first-fixture-completed.json`. Souhlasí i původní
verze žádosti a cesty dokumentů. Žádost vznikla ve 21:57:47 UTC.
Aktualizace soukromého profilu a vytvoření rezervace mají shodný čas
22:00:54.555 UTC. Pole `createdAt` leží mezi žádostí a zápisem, což odpovídá
použití času čtení v původní transakci. Rezervace se od té doby nezměnila.
Veřejný profil byl maskován až ve 22:01:04 UTC. Doklady
`legal-final-verified.json` a `worker-completion-progress.json` potvrzují
stejný konečný termín. Současné pravidlo záměrně zastaví i tento případ.

<a id="seed-retirement"></a>

## Odstranění deseti historických účtů v DEV 20. 12. 2026

Vlastník schválil odstranění deseti testovacích identit. V projektu
`shoutout-dev-46c81` se před zápisem shodovaly UID, testovací adresa, název
v Auth, poskytovatel, přezdívka, stáří a verze dokladů i příznak `isTest`.
Výběr se nekřížil s účty integračních scénářů. Bez rolí, Business profilů
a žádostí, Shoutů, komentářů, soukromých odpovědí, reakcí, záložek, vazeb
v obou archivech obsahu a kontaktním indexu, postihů nebo hlášení na tyto
účty. Historické nástroje pro založení či reset účtů nebyly spuštěny.

Administrativní úklid vytvořil pro každý účet jednu žádost ve formátu
[finalizace smazání](../../functions/finalize_account_deletion.js).
Před zápisem se znovu ověřila verze identity, výhradní rezervace a absence
obsahu i dřívější žádosti. Firestore a Auth nesdílejí transakci. Proto
po ověření zápisu následovala ještě kontrola stejného účtu v Auth, jednotlivé
smazání a ověření nepřítomnosti. Po prvním zápisu zastavila kontrolu odchylka
13 ms mezi serverovým polem a časem vytvoření dokumentu. Před pokračováním
byla ověřena táž nezměněná žádost i obě úlohy. Termín se neobnovoval.

Ve 21:44:17 SEČ zůstalo v Auth **0 z 10** účtů. U všech deseti žádostí
server potvrdil odstranění z Auth. Každý veřejný dokument obsahoval pouze
anonymní stav smazání a verzi schématu. Kontrola soukromých profilů
vyhodnotila všech 10 rezervací jako `retained` bez přepsání přezdívek.
Úlohy v5 byly ve fázi `revoking-logos`. Další fáze běží asynchronně.
Všech deset žádostí má úlohu
konečného úklidu na 18. 2. 2027 mezi 21:33 a 21:35 SEČ. Každý termín odpovídá
vzniku příslušné žádosti + 60 dní. [Stávající pracovník](../../functions/account_deletion_dev.js)
postupuje po dávkách. Soukromé podklady a jména podléhají řádné retenci.
Nic se ručně neuvolňuje, jmenné profily se neobnovují. Dvě dřívější žádosti
z listopadu a prosince se nemění. Žádné nasazení ani změna plánovače.

### Ověření přechodu v emulátoru

[Místní plán](../../functions/nickname_namespace_transition.js) může obsahovat
jeden předem prověřený syntetický případ podle listopadové opravy.
[Kontrola](../../functions/nickname_retained_fixture.js) vyžaduje samostatně
potvrzený otisk, absenci v simulovaném Auth, původní termíny, shodné cesty
a přesné časy vzniku i poslední změny šesti dokumentů. Ověřuje také sled
potvrzení smazání, společného zápisu rezervace a klíče, maskování a archivace.
Při zahájení, každé stránce i dokončení se stav čte znovu. Lze pouze
zachovat rezervaci ve všech třech kolekcích bez zápisu do kontrolovaných
dokumentů. Běžný klasifikátor včetně čtecí inventury stále hlásí pozdější
rezervaci jako nesrovnalost. Přechod vyžaduje místní emulátor.

[Cílená sada](../../functions/nickname_namespace_transition.integration.test.js)
prošla 15/15, včetně deseti chybějících profilů při mazání, restartu,
opakování, druhého nepovoleného případu i změny úlohy během dokončení.
Při prvním běhu simulace nesprávně ponechávala klíč v soukromém profilu.
Po opravě vstupních dat odpovídá změna klíče a vznik rezervace jedinému
zápisu. Prošel cílený ESLint.

<a id="dev-transition-proposal"></a>

## Připravenost a návrh přechodu v DEV 20. 12. 2026

### Výsledek před přechodem

[Zdroj 3b68d23](https://github.com/MikeyBeatz/ShoutOut/commit/3b68d23d9e084cf700c15cdfe40d91d6785feb1c)
prošel [úplným CI 50677928890](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50677928890).
Ve 21:35:20 UTC mělo všech deset [smazaných účtů](#seed-retirement)
dokončenou úlohu v5 ve stavu `content-archived` bez chyby a dalšího pokusu.
Žádný z nich v Auth nezůstal, všech deset veřejných profilů bylo anonymních.
Rezervace jsou držené a všech deset úloh konečného výmazu čeká na původní
termíny 18. 2. 2027.

Čtecí inventura v 21:35:34 UTC ověřila přesný zdroj a všech 29 požadovaných
kroků. Řídicí dokument chyběl. V každé z kolekcí `users`, `publicProfiles`
a `nicknames` bylo 25 dokumentů. Z toho 9 bylo k převzetí, 15 držených při
mazání a 1 se stejnou nesrovnalostí. Žádné záznamy v nové verzi ani prázdné
identity. Tři nálezy představují jediný zbývající případ z původních dvanácti.

Samostatná kontrola v 21:23:12 UTC potvrdila, že oba starší účty chybějí
v Auth. U obou souhlasí historické doklady i anonymní veřejné záznamy.
U listopadové [pozdější rezervace](#dev-reconciliation) je vlastník jediný,
úloha obsahu dokončená a konečný úklid naplánovaný na původní termín.
Žádný ze šesti dokumentů se od kontroly v 20:16:02 UTC nezměnil.

| Ověřený podklad pro jedinou drženou rezervaci | SHA-256 |
|---|---|
| Původní listopadový plán potvrzený záznamem dokončení | `ae2efc03644047a2d04e53d2d0bc1d6242ce4943f93e7ddb697556adefbed9f8` |
| [Otisk cest a verzí](../../functions/nickname_retained_fixture.js) šesti dokumentů v DEV | `610be7c5c82ca818c215be6e2d3b7f3e2cc6209b9893fe6967f30391bbd6ed8c` |

Před převodem a při každém kroku doložit nepřítomnost v Auth a ověřit vazbu na
původní plán, časovou návaznost, verze a totožné termíny. Nález
`retained-claim-after-request` povolit jen pro tento přesný doklad jako
rezervaci bez zápisu. Žádné obecné výjimky. Při neshodě zastavit.
Pokud již proběhl řádný úklid, nový plán sestavit bez výjimky.

Pro stejný stav a tři stránky po 25 dokumentech by převzetí devíti profilů
vyžadovalo 27 zápisů a 5 dalších do řídicího dokumentu (zahájení, tři stránky,
dokončení). Jde o výpočet pro jeden průchod bez přerušení. Inventura
neprovedla žádný zápis. Přechod, nasazení ani pilot zatím neproběhly.

### Ověřený výchozí stav

- Projekt `shoutout-dev-46c81`, oblast `europe-west3`. Hosting má verzi
  `363865e7968b809b`. [Pravidla](../../tools/rules/business_branch_premium_candidate.mjs)
  sestavená z 61ed8da se po sjednocení konců řádků a ořezu okrajových mezer
  přesně shodují s aktivními Firestore Rules ze 14. 12. Zachovat zapnuté logo,
  archiv, právní verzi 2026-11-27 a prémium po pobočkách. Oproti živé verzi
  přibyla také ochrana cf0b62a proti ponechání rezervace po přejmenování.
  Samotný výchozí soubor `firestore.rules` neobsahuje konfiguraci DEV.
- `setNickname` zatím neexistuje. Všechny tři níže uvedené stávající Functions
  jsou aktivní a používají poslední revizi. Mají Node 22, CPU 1, 256 MiB,
  min 0, max 1, souběh 1, timeout 60 s. Oba minutové plánovače jsou zapnuté.
  Zachovat i událost vytvoření `accountDeletionRequests/{userId}`.
- Ochrana registrace je v režimu `enforce`. [Kontrola instalace](../../functions/registration_guard_installation.js)
  souhlasí s konfigurací ochrany i obou účtových úloh. Nadále doložit zvlášť
  instalaci 6aab1a2 a zvlášť nový zdroj úloh. Neměnit háček registrace,
  jeho počítadla, tajné údaje ani přístupová práva.

### Dva nálezy před zapnutím

1. **Úklid identifikátorů.** [Přechod](../../functions/nickname_namespace_transition.js)
   ukládá do `cursors` poslední ID z každé kolekce. Při dokončení i pauze je
   ponechá. [Aktualizace revize](../../functions/nickname_namespace_epoch.js)
   je při další změně rezervace zachová. Místní reprodukce se syntetickými
   stavy po jedné změně revize potvrdila 3 uložené hodnoty v `ready`,
   3 v `paused` a 0 v `building`. Jde o možnou kopii UID a přezdívky mimo
   původní úklid. V DEV řídicí dokument dosud neexistuje.
   Před zapnutím vyčistit při dokončení a pauze všechny tři hodnoty i seznam
   zdrojů poslední stránky. Upravit oba validátory. Zachovat čítače a možnost
   doložit opakování. Otestovat i pád těsně před dokončením a souběh s purge.
2. **Mobilní klienti.** [Volba klienta](../../lib/nickname_client.dart) dnes
   závisí na `kIsWeb`. Nativní [konfigurace](../../lib/firebase_options.dart)
   používá stejný projekt. Po uzavření přímých zápisů by staré instalace i
   staré otevřené webové karty nezaložily profil ani nezměnily jméno.
   Pro aktualizované nativní DEV sestavení použít stejnou serverovou cestu
   včetně zrušení nedokončené registrace. Ověřit volbu projektu, App Check
   a chování starého klienta. Pro web vyžádat načtení aktuální verze.
   Vydání do mobilních obchodů zůstává po MVP.

### Schválený společný postup

1. Vyřešit oba nálezy a doplnit samostatný DEV operátor. Zachovat omezení
   emulátoru u [místního nástroje](../../functions/nickname_namespace_transition.js).
   Ověřit přerušení a pokračování, chybějící doklad, změnu vlastníka či verze,
   smazání účtu a opakování po ztrátě odpovědi. Spojit cílené kontroly do
   jednoho úplného CI přesného zdroje před vydáním. Svázat plán s projektem,
   commitem, artefakty, verzemi dat a otiskem schváleného rozsahu.
2. Pouze v DEV připravit [setNickname](../../functions/nickname_host.js)
   s Auth a vynuceným App Check, Node 22, CPU 1, 256 MiB, min 0, max 1,
   souběh 1 a timeout 15 s. Aktualizovat jen `cleanupOperationReceipts`,
   `accountDeletionRequestCreatedDev` a `resumeAccountDeletionJobsDev`
   při zachování jejich prostředků a plánovačů. Ověřit běhy údržby,
   původní registraci i doběhnutí starých revizí. Vyloučit souběh
   [starých nástrojů](NICKNAME_NAMESPACE_LOCAL_2026-12-19.md#budoucí-dev-přechod--pouze-návrh).
3. Znovu porovnat stav s plánem. Po ověření kompatibilního serveru zavřít
   přímé zápisy [složenými Rules](../../tools/rules/nickname_candidate.mjs),
   ověřit účinnost a založit soukromé řízení v režimu `paused`.
   Po dobu převodu budou vytvoření profilu a změna jména krátce nedostupné.
   Zajistit dostupnost aktuálního klienta a ověřit, že může zrušit
   nedokončenou registraci i při pauze. Neobnovovat staré přímé zápisy.
4. Po uzavření zápisů znovu projít všechny tři kolekce. Převzít pouze
   předem doložené jednoznačné dvojice soukromého profilu a rezervace.
   Jeden převod zapíše dvě verze normalizace a sedmidenní potvrzení.
   Veřejné jméno se nemění. Žádné doplňování chybějících dat ani obnovení účtu.
   Dodržet nejvýše 50 zdrojů a 450 zápisů na dávku. Změna revize během
   převodu vyžaduje nový průchod a kontrolu rozsahu. Při nejasném výsledku
   ověřit poslední potvrzený krok před pokračováním.
5. Zapnout pouze při úplném pokrytí v jedné revizi bez nevysvětlených nálezů.
   Ověřit web `active`, klienta s otevřenou starou kartou, čtení profilu
   a kompatibilní návrat `rollback`. Při chybě ponechat pravidla zavřená,
   zachovat řídicí dokument, potvrzení a převzaté verze. Pozastavit změny
   jmen, nadále umožnit oprávněné zrušení rozpracované registrace a úklid.
   Obnovení po úmyslné pauze vyžaduje novou kontrolu pokrytí.
6. Zapisující zkoušku omezit na jeden nový dočasný osobní účet v DEV.
   V jednom ručním bloku ověřit vytvoření profilu, odmítnutí obsazeného jména,
   jednu úspěšnou změnu, původní třicetidenní omezení další změny,
   obnovení stránky a vlastní smazání. Původní účty nepřejmenovávat.
   Zkontrolovat potvrzení, rezervace a návazné úlohy. Bez resetu limitů,
   nových indexů, změny retence, úprav produkce nebo opakování pilotu c90.

<a id="dev-operator"></a>

## Provedení přechodu v DEV

Vlastník schválil společný postup výše. [Příkaz pro DEV](../../tools/nickname_dev.mjs)
je samostatný. Původní přechod dál vyžaduje místní emulátor. Dokončení i
pozastavení místního přechodu odstraní všechny tři pozice a poslední seznam
ID. Oba validátory odmítají uloženou pozici mimo rozpracovaný převod.
Aktualizovaný klient Android a iOS používá server pouze v původním projektu
DEV. Starší sestavení neumějí s uzavřenými pravidly zapisovat přezdívky.
Web vyžaduje aktualizaci stránky. Kompatibilní návrat ponechá zápisy na serveru.

### Kontroly a provozní meze

- [Ověření vydání](../../tools/nickname_dev_release.mjs) kontroluje čistou větev,
  přesné úplné CI, výchozí revize, registrace, plánovače a nasazená pravidla.
  Pro každou ze čtyř Functions vznikne oddělený balíček v ignorované složce
  build. Po vydání porovnat zdrojové archivy, parametry i přístupy původních
  služeb a vyžádat 100 % provozu na nové revizi a stav RETIRED u starých.
- Operátor vyžaduje přesný otisk vazeb vlastníků, cest, časů vytvoření
  a jmen ze schválené inventury. Při změně populace nebo dokladu zastaví.
  Zvlášť ověřuje původní plán z listopadu, potvrzení, výsledky úloh, absenci
  v Auth i otisk verzí šesti dokumentů. Tyto podklady zůstanou mimo Git.
- Každá kolekce má 25 zdrojů a vejde se do jediné stránky s limitem 50.
  Proto lze opakovat celé čtení bez ukládání ID i při pádu. Před začátkem
  převodu proběhne kontrola veřejných profilů a rezervací. V jedné transakci
  nad stránkou users se poté ověří všechny protějšky a zapíše 9 × 3 změn
  společně s pozastaveným řízením. Po ztracené odpovědi se ověří již
  převzaté verze. Žádné prodloužení potvrzení ani druhý převod.
- Po převzetí znovu projít všechny tři kolekce ve stabilní revizi. Teprve
  po ověření 9 aktuálních a 16 držených identit v každé kolekci lze přepnout
  na ready. Jediný zápis při aktivaci dává celkem 29 místo odhadovaných
  32 zápisů. Odpadly tři zápisy pozic. Při driftu prověřit příčinu, zachovat
  pravidla zavřená a kontrolu pozastavenou. Úmyslnou pauzu nelze zrušit
  opakováním aktivace. Nevydávat ji za dokončený přechod.

### Pořadí

Použít Node podle .nvmrc. Příkaz má tvar
`node tools/nickname_dev.mjs AKCE shoutout-dev-46c81 RUN_ID [OTISK] [--legacy-writers-stopped]`.
`prepare` je jediná akce bez otisku. Následuje `check`, selektivní vydání
Functions, `drain`, vydání složených Firestore Rules, `adopt`, `activate`
a `verify`. Volbu o zastavení starých nástrojů předat pouze pro adopt a
activate po ověření výhradního provozního okna. Samotné příkazy nenasazují
žádný artefakt. Web připravit před uzavřením zápisů, použít
`--archive --business-identity=active --registration-protection=compatible --nickname=active`.
Při problému použít `pause` a kompatibilní web s `--nickname=rollback`.
Po pilotu už nemá databáze výchozích 25 identit. Výsledky pilotu ověřit
samostatně a neobcházet omezení příkazů na původní populaci.

### Místní ověření

Flutter 13/13, po kontrole inicializace Firebase opakovaný test nativní
volby a analýza bez nálezu. Node 23/23 a cílený ESLint prošly.
V emulátoru prošlo 23 z 25 případů na první pokus. Dvě nové zkoušky
používaly čas požadavku předbíhající databázi. Po opravě testovacích dat
prošly obě i kontrola velikosti dávky. Emulátor doložil ztrátu odpovědi,
změnu vlastníka, přerušení kontroly novou revizí, úklid identifikátorů
a zákaz automatického obnovení po pauze. Mobilní kontrola je testem výběru
klienta, fyzická zařízení nebyla testována.

<a id="dev-activation"></a>

## Výsledek přechodu v DEV 21. 12. 2026

[Zdroj ec95c9a](https://github.com/MikeyBeatz/ShoutOut/commit/ec95c9ad003275d796febdca10798641811ad940)
prošel [úplným CI 50689362594](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50689362594)
včetně všech 29 požadovaných kontrol. Vydání cílilo pouze na
`shoutout-dev-46c81`. Časy níže jsou v Praze.

- Před přechodem operátor ověřil zdrojové archivy, parametry, spouštěče,
  přístupy původních služeb a přesměrování veškerého provozu na nové revize.
  Staré revize doběhly. Oba minutové plánovače zůstaly aktivní, ochrana
  registrace z 6aab1a2 zůstala vynucená. Volání bez přihlášení vrátilo 401.
- V 00:21 byla vydána Firestore Rules uzavírající přímé zápisy přezdívek.
  Podmínkou převodu bylo také zastavení starých administrátorských nástrojů.
  Kontrola místních procesů sama nevylučuje spuštění z jiného počítače.
- V 00:22:02 proběhl atomický převod devíti profilů a odpovídajících
  rezervací, devět potvrzení a uložení pozastaveného řízení. Žádné jméno
  ani veřejný profil se nezměnily. Po druhém průchodu se v 00:22:52
  aktivoval režim `ready` v revizi 1. Celkem 28 + 1 zápisů.
- Závěrečné čtení ověřilo v každé ze tří kolekcí 9 aktuálních a 16 držených
  záznamů, včetně původního listopadového případu. Žádný nevysvětlený
  nesoulad. Řízení neobsahuje poslední dávku ani pozice. U všech devíti
  potvrzení sedí unikátní vlastník, čas vytvoření profilu, přezdívka,
  normalizace `web-u17-v1` i sedm dní mezi vytvořením a expirací.
- Hosting `fd71f3f75eff63c0` prošel porovnáním 68/68 souborů na web.app
  a 4/4 kontrolních souborů na firebaseapp.com. Aktivní i návratová
  konfigurace prošly místní kontrolou. Živý návrat se nespouštěl.
  Starou kartu je nutné obnovit. Skutečná stará otevřená karta ani fyzický
  mobil tímto ověřeny nebyly.

| Funkce | Ověřená revize v europe-west3 |
|---|---|
| setNickname | `setnickname-00001-luf` |
| accountDeletionRequestCreatedDev | `accountdeletionrequestcreateddev-00035-dap` |
| resumeAccountDeletionJobsDev | `resumeaccountdeletionjobsdev-00040-zej` |
| cleanupOperationReceipts | `cleanupoperationreceipts-00023-yiv` |

<a id="dev-pilot"></a>

## Společný ruční blok

### Výsledek přezdívek v DEV 21. 12. 2026

Vlastník potvrdil vytvoření jednoho dočasného osobního profilu, odmítnutí
obsazeného jména, jedno úspěšné přejmenování, zachování jména po obnovení,
datum další změny za 30 dní a vlastní smazání. Hláška o kolizi byla špatně
čitelná pod ztmavením dialogu. [Klient](../../lib/src/profile_settings.dart)
ji v metodě `_showError` předává stránce pod dialogem. Čitelnost zůstává
samostatným nálezem. Testovací registraci kvůli němu neopakovat.

Kontrola pouze čtením dohledala dvě sedmidenní potvrzení `setNickname`
pro týž účet a profil. Počet změn je 1. První rezervace je volná, kontrolní
obsazená přezdívka zůstala zachovaná a poslední rezervace má verzi
`web-u17-v1`. Auth už účet neobsahuje. Veřejný profil obsahuje jen značku
smazání a verzi schématu. Obě úlohy odpovídají témuž požadavku na smazání.
V 00:58 pražského času byl ověřen konečný stav první úlohy
`content-archived` s uvolněným zámkem a navazující výmaz `scheduled`
s termínem spuštění shodným s koncem retence. Obě úlohy byly bez chyby.
Termín výmazu je 19. 2. 2027 v 00:49 pražského času, přesně po 60 dnech.
Konečný výmaz k tomuto budoucímu datu ještě nebyl ověřen.

### Vyhodnocení dvou nálezů v DEV

- **AU-01** pokrývá [přesný vstup a transakce](../../functions/nickname.js).
  Server odmítá dodaný klíč a odvodí jej ze zobrazeného jména podle
  [připnuté verze Unicode](../../functions/nickname_normalization.js).
  Přímé zápisy uzavírají nasazená pravidla.
  [Regrese starých klientů](../../tools/rules/nickname_authority.integration.test.mjs)
  ověřila zákaz v emulátoru. Skutečný pilot ověřil odmítnutí kolize.
- **AU-02** pokrývá jediná transakce, která ověří vlastníka, uvolní
  původní rezervaci, založí novou a aktualizuje oba profily. [Serverové
  regrese](../../functions/nickname.integration.test.js) pokrývají také
  chybové stavy. Stav obou rezervací odpovídá výsledku pilotu.

Oba konkrétní nálezy jsou v DEV vyřešené. Celý audit zbývajících zápisů,
fyzické mobilní ověření ani produkční aktivaci tento výsledek neuzavírá.

### Další společné kontroly

Použít [dosavadní matici](WEB_REGRESSION_2026-12-13.md#jeden-závěrečný-ruční-blok)
na výsledné verzi. Telefon s TestBusiness spojí motivy, klávesnici, velikost
písma a soukromou odpověď. Běžný účet spojí profil, přepnutí účtu, polohu
a návrat feedu. Na počítači přidat obnovu sítě a dialog hlášení bez odeslání,
pak TestModerator a TestAdmin včetně čtečky a navigace bez rozhodnutí.
Podle dostupnosti zařízení spojit s [BL-044](../BACKLOG.md#bl-044) mimo
Litoměřice. Zapisující zkoušky polohy vymezit až před pilotem.
Neopakovat c90. Zachovat závěrečnou regresi po optimalizaci.
