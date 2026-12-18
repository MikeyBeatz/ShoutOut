# Serverové přezdívky – schválený místní balík 18.12.2026

## Hranice a stav

Vlastník schválil [navazující návrh](NICKNAME_RESERVATION_AUTHORITY_2026-12-18.md#následující-konkrétní-návrh-k-samostatnému-schválení):
serverové vytvoření profilu a změnu jména, jednotný webový Unicode převod,
klientské napojení za vypnutou volbou, Rules kandidát, testy, dokumentaci,
commit/push a úplné CI. Výhradně místně/emulátor; žádné nasazení, migrace,
živé Auth účty, secrets či změny rolí, intervalů nebo retence. Registrační pilot
je stále odložený a jeho připravená kopie ba97cff se nemění.

Balík je rozpracovaný ve větvi `fix/nickname-server-authority`; nejde ještě
o dokončený audit AU-01 ani uzavření MVP-16. Metrické váhy a hotové body se nemění.

## Připravený kontrakt

- Izolovaný `functions/nickname_host.js` není exportovaný současným content/index
  vstupem, takže se nepřidá do existujícího Functions artefaktu. Fáze je výchozí
  off; přijetí žádostí je připravené jen pro explicitní DEV, Auth/App Check,
  min0/max1, concurrency1, 256MiB, 15s. Nic se neprovisionuje.
- Jedna transakce vytváří/aktualizuje claim a oba profily. Server určuje klíč
  kontraktem `web-u17-v1`, připnutým na Unicode17 runtime; klient neposílá klíč.
  Povolené znaky zobrazeného jména, délka3–24 a první/následná30denní změna
  zůstávají. Klíč může po lowercase obsahovat kombinující znak (například İ);
  klient jej nepřepočítává podle své nativní tabulky.
- Server čte aktuální Admin Auth záznam, inkarnaci, právní souhlas, ban a mazání
  účtu také před replay. Potvrzení používá stávající op1 a7d retenci, chrání
  fingerprint, účet i profil. Pozdější replay nevrací staré jméno do profilu.
- Nejasný starý klíč, chybějící/cizí rezervace či rozporné profily se neodhadují.
  Žádná oprava živých starých dat není součástí tohoto balíku.
- `serverNickname` je nepřítomný/výchozí false; klientské jádro zachová stejný
  požadavek při neurčitém výsledku a odmítne jeho editaci. Připravená webová
  aktivace vyžaduje DEV App Check. Dosavadní vypnutá cesta zůstává.

## Pojistka budoucí aktivace a návratu

Prázdný nový claim sám nedokazuje, že neexistuje staré jméno pod chybným klíčem
z AU-01. Proto server odmítne provoz bez soukromého
`nicknameAuthorityControl/current` ve stavu schemaVersion1/mode ready se stejnou
verzí normalizace. Tento záznam se nyní nikde živě nevytváří.

Konkrétní budoucí DEV přechod musí nejprve uzavřít přímé writery a úplně auditovat
namespace; nejednoznačné kolize aktivaci zastaví. Audit/operátor a živý přechod
se předloží zvlášť, bez tichého sloučení účtů či přepisu klíčů.
Připravené Rules zavřou přímé vytváření/přejmenování při výslovném přepínači
nebo přítomnosti soukromého control dokumentu. Zachovaný control tak drží
kompatibilní rollback uzavřený i s vypnutou zdrojovou volbou. Návrat na staré
Rules bez této ochrany není kompatibilní rollback. Control není dostupný
klientům ani administrátorovi přes klientské SDK. Preference/avatar zůstávají.

## Kontrola po výpadku proudu

Git objekty prošly `git fsck --no-reflogs --no-dangling`, diff nemá chyby whitespace
a syntaxe uložených JS/Dart souborů je v pořádku. Všech15 původně rozpracovaných
souborů bylo nalezeno; nebyl zjištěný uříznutý nebo chybějící soubor.
Předchozí dokončené commity cf0b62a/ea099ba jsou pushnuté a mají doložená CI.

Následně prošly3 serverové unit testy,6 emulátorových transakčních scénářů,
36 cílených klientských/validačních/config testů, cílený ESLint a přímý Dart
analyzátor. Počáteční chybná kontrola metadat wrapperu a chybějící vnitřní
logický klíč klienta byly opravované běžné nálezy rozpracovaného kódu,
nikoli důkaz poškození při výpadku. Původní logy jsou zachované.

Flutter analyze spuštěný v omezeném prostředí zůstal bez výstupu a byl ukončen;
přímý autorizovaný Dart analyzátor dokončil kontrolu bez nálezů. Flutter testy
s odpovídajícím oprávněním rovněž dokončily běh. Testy a logy jsou v ignorovaných
`build/nickname-server-*.log`; emulátor pouze `shoutout-rules-test:8080`.

## Zbývající dokončení tohoto balíku

- [ ] Dokončit klientské chybové stavy a kontrolu návratu staršího klienta.
- [ ] Dokončit finální Rules/config matici, účtový úklid a regresi nad konečným diffem.
- [ ] Zapojit nové sady do existujícího CI kroku, bez změny workflow/časových mezí.
- [ ] Finální dokumentace/evidence, společný push a úplné CI přesného zdroje.

Předběžná spuštění během vývoje nejsou úspěšným úplným ověřením konečného balíku.
Žádné živé nasazení ani ruční test se tímto zápisem neprohlašují za provedené.
