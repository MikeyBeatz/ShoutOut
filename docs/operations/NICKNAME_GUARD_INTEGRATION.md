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

## Místní ověření

- Flutter 934/934, lint Functions a cílené serverové a provozní testy 154/154.
- Firestore 90/90, následně rozšířená sada řádků 9/9 včetně 51 dalších
  anonymních markerů, simulované neshody a ověření nulového zápisu.
  Osm případů se překrývá. Node 22.23.4, angličtina pouze v emulátoru.
- Webový nástroj a návaznosti 47/47. Izolovaný Chrome 21/21, bez volání
  živého Auth a vyhodnocování CAPTCHA. Starší průzkumný běh na Node 24 jednou
  vyčerpal čekání na zámek při dvojí instalaci. Pět opakování a cílová verze
  prošly. Příčina jednorázového timeoutu zůstává nejistá.

## Společný ruční blok

Použít [dosavadní matici](WEB_REGRESSION_2026-12-13.md#jeden-závěrečný-ruční-blok)
na výsledné verzi. Telefon s TestBusiness spojí motivy, klávesnici, velikost
písma a soukromou odpověď. Běžný účet spojí profil, přepnutí účtu, polohu
a návrat feedu. Na počítači přidat obnovu sítě a dialog hlášení bez odeslání,
pak TestModerator a TestAdmin včetně čtečky a navigace bez rozhodnutí.
Podle dostupnosti zařízení spojit s [BL-044](../BACKLOG.md#bl-044) mimo
Litoměřice. Zapisující zkoušky polohy a přezdívek vymezit až před pilotem.
Neopakovat c90. Zachovat závěrečnou regresi po optimalizaci.
