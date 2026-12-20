# Přezdívky a ochrana registrace v DEV

## Společný zdroj 20. 12. 2026

Základem je 9b1a4f3 včetně [převzetí přezdívek 41b1577](NICKNAME_NAMESPACE_LOCAL_2026-12-19.md).
Z větve klienta 9c7e135 přibyly změny od společného 3941f16 mimo dokumentaci.
Zachovány jsou obě sady testů v tools/package.json, rozlišení odmítnutí 6aab1a2
a [opravy klienta po pilotu](REGISTRATION_GUARD_DEV_2026-12-18.md#c90-client-dev-result).
Schválený rozsah zahrnuje místní přípravu, úplné CI a čtecí inventuru po jeho
úspěchu. Aktuální DEV web nadále vychází z 9c7e135.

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

### Doporučený další postup před aktivací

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

## Společný ruční blok

Použít [dosavadní matici](WEB_REGRESSION_2026-12-13.md#jeden-závěrečný-ruční-blok)
na výsledné verzi. Telefon s TestBusiness spojí motivy, klávesnici, velikost
písma a soukromou odpověď. Běžný účet spojí profil, přepnutí účtu, polohu
a návrat feedu. Na počítači přidat obnovu sítě a dialog hlášení bez odeslání,
pak TestModerator a TestAdmin včetně čtečky a navigace bez rozhodnutí.
Podle dostupnosti zařízení spojit s [BL-044](../BACKLOG.md#bl-044) mimo
Litoměřice. Zapisující zkoušky polohy a přezdívek vymezit až před pilotem.
Neopakovat c90. Zachovat závěrečnou regresi po optimalizaci.
