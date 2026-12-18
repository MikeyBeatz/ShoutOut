# Serverové přezdívky – schválený místní balík 18.12.2026

## Hranice a stav

Vlastník schválil [navazující návrh](NICKNAME_RESERVATION_AUTHORITY_2026-12-18.md#následující-konkrétní-návrh-k-samostatnému-schválení):
serverové vytvoření profilu a změnu jména, jednotný webový Unicode převod,
klientské napojení za vypnutou volbou, Rules kandidát, testy, dokumentaci,
commit/push a úplné CI. Výhradně místně/emulátor; žádné nasazení, migrace,
živé Auth účty, secrets či změny rolí, intervalů nebo retence. Registrační pilot
je stále odložený a jeho připravená kopie ba97cff se nemění.

Balík je místně připravený ve větvi `fix/nickname-server-authority`; nejde ještě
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
  Sdílený modul `nickname_normalization.js` drží stejný kontrakt pro writer
  a retenční čtenáře; root/content vstup přitom neexportuje novou callable.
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
Místní konfigurační helper ponechává v aktivní i návratové fázi klientský RPC
zapnutý; rollback nevrací přímé zápisy. Připravený kompatibilní klient má při
odmítnutí staré cesty pokyn k obnovení. Již vydanému starému klientu nelze tuto
hlášku zpětně doplnit.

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

- [x] Dokončit klientské chybové stavy a kontrolu návratu staršího klienta.
- [x] Dokončit místní Rules/config matici a návaznost účtového úklidu.
- [x] Zapojit nové sady do existujícího CI kroku, bez změny workflow/časových mezí.
- [x] Finální dokumentace/evidence, společný push a úplné CI přesného zdroje.

Předběžná spuštění během vývoje nejsou úspěšným úplným ověřením konečného balíku.
Žádné živé nasazení ani ruční test se tímto zápisem neprohlašují za provedené.

## Dokončení místního kandidáta

Předběžná kontrola po výpadku je zachovaná výše; kontrolní commit
`f3f64f5f9b3edf840059bc4bfd953621e3f86c47` chrání uložený WIP stav. Novější změny
dokončují jeho schválený rozsah. Zdroj
**60ed042a979f4766faea9bc710d04af9efa3183c** je pushnutý a má
[úplné CI 50336969645 success](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50336969645).
Přesné SHA/workflow a všech29 povinných kontrol/build byly samostatně ověřené;
žádný povinný krok nebyl vynechaný. Místní doklad je v ignorovaném
`build/authority-review-2026-12-18/nickname-server-ci-proof.json`.

Finální základní Functions běh:348 provedených/0 chyb,1111 integračních testů
bez emulátoru vynechaných (nikoli vydávaných za úspěšné). Jejich relevantní
emulátorové sady zůstávají samostatně povinné. Finální nickname core7/7,
kontrakty7/7 a cílená retenční obnova6/6 prošly po poslední opravě.

- Klient předává zobrazené jméno; žádný autoritativní klíč nepočítá nativním
  lowercase. Pouze připravený webový přepínač ho zapojí do skutečných obrazovek.
  Gateway je platformově nezávislá; aktivace nativní aplikace se tím neprohlašuje
  za provedenou. Oba dosavadní vstupy mají výchozí původní vypnutou cestu.
- Nejasná odpověď ponechá původní payload a op1 klíč pro ruční opakování,
  editace se pozastaví. Po opětovném otevření dialogu zůstává žádost v RAM.
  Nezavádí se nový trvalý klientský journal: po restartu stránky rozhoduje
  autoritativní profil a serverový claim/count/receipt, nikoli odhad dokončení.
  Žádný nový token se neukládá. Hlášky pending/obnovení jsou v10 jazycích.
- Verze `web-u17-v1` zůstává u rezervace, soukromého profilu, maskovacího
  checkpointu i konečného purge. Rozšířený klíč nelze bez této verze vyložit
  jako starý formát. Purge bere klíč a verzi ze stejného zdroje; neodvozuje
  novou verzi pro starý neoznačený checkpoint. Neznámé verze se zastaví.
  Pro legacy zůstávají původní validační podmínky, 60d termín a cizí claimy.
- Ověřené krajní případy zahrnují24×İ (48znakový klíč),24 doplňkových Unicode
  písmen, maskování, přechod identity/loga, restart a purge po smazání profilu.
  Původní neúspěšný retenční běh65/67 je zachovaný v
  `build/nickname-server-retention.log`: nový test nepostoupil o existující
  retry odklad a nechal následnému globálnímu testu otevřený fixture job.
  Opravený cílený běh všech6 navazujících scénářů je success v
  `build/nickname-server-retention-final.log`; žádný limit se kvůli tomu neměnil.

Místní průběžné výsledky:901/901 Flutter testů,147/147 společných emulátorových
kontrol,222/222 účtových/Business scénářů před posledním retenčním doplněním,
7/7 aktuálních serverových/nástrojových kontraktů,25/25 nástrojových/metrických
testů, čistý projektový analyzátor a lint. Tyto počty se nesčítají na jednu sadu
a nenahrazují plné CI nad konečným commitem.

### Zařazení do stávajícího CI

Předchozí CI50307081002 mělo hlavní Rules krok5m41s ze6min a účtový/Business
krok1m33s ze4min. Všechny tři přezdívkové emulátorové soubory (včetně původních
81 kontrol) jsou proto společně v povinném `test:business-review`, nikoli navíc
v již téměř naplněném Rules kroku. Nic se nevynechává a `.github/workflows/flutter.yml`
se nemění. Místní společný účtový běh trval294,6s na tomto hostu; nelze jej vydávat
za čas GitHub runneru ani za potvrzení limitu4min. Konečné úplné CI50336969645
prošlo se stejnými workflow i časovými limity.
Retenční regrese zůstávají ve svých dosavadních povinných krocích.

### Co zůstává před živou aktivací

Samostatný konkrétní návrh DEV musí zahrnout připravený wrapper, potřebný web/Rules,
`cleanupOperationReceipts` a oba existující účtové workery s novým čtením klíčů;
prostředky a plánovače se tímto místním balíkem nemění. Nejprve ověřit runtime
Unicode17, uzavření starých writerů a úplnost namespace, poté teprve připustit
nové zápisy. Doklad/audit, řízená aktivace a pilot nejsou tímto balíkem provedené.
Připravený registrační pilot se nyní nenarušuje novým Rules rolloutem.

Před živým zapojením také výslovně ověřit souběh vytvoření prvního profilu
s rušením nedokončené registrace ve druhé kartě. Dnešní
`_cancelIncompleteRegistration` maže Auth přímo, bez Firestore deletion markeru;
ověření Auth před transakcí samo není atomické s následným Auth delete.
Tento mezislužbový souběh není vydávaný za ověřený testem běžného účtového
mazání s markerem. Místní callable zůstává uzavřená, neproběhlo živé zapojení.
Případnou úpravu této samostatné rušící cesty vymezit před její implementací.
