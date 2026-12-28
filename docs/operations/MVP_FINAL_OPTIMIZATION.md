# Závěrečná optimalizace webového MVP

## Rozhodnutí vlastníka – 12. prosince 2026

Dosavadní zátěžová kampaň je **zrušená**, nikoli pouze odložená. Neobnovovat
její běhy, generátor, kredity, rezervace, testovací účty ani cloudový projekt.
Původní plány, nástroje, finanční doklady a výsledky zůstanou jako historické
podklady. Neúspěšný pokus se neoznačuje za úspěšný nebo za naměřenou kapacitu.

Vlastník výslovně schválil také odstranění dvou kapacitních měření z běžného
CI: jobu `capacity-prepared` a kroku `Measure current capacity adapters and
bounded contention` s jeho uploadem. Funkční, bezpečnostní, finanční a retenční
regrese se zachovají. Dřívější oprávnění ke cloudovým pokusům se pro nový běh
nepoužijí; případná budoucí zátěž by vyžadovala nové samostatné rozhodnutí.

## Pořadí práce

1. Dokončit zbývající produktové, serverové, Business, právní a bezpečnostní
   části webového MVP a uzavřít jejich konkrétní piloty.
2. Na konci MVP provést tento společný optimalizační blok.
3. Nad výsledným zdrojem dokončit společnou regresi v DEV.
4. Teprve potom produkční instalace, ověření služeb, produkční build a
   [rozhodovací brána](../LAUNCH_READINESS.md#application-before-production),
   následně veřejné vydání na vlastní doméně. Toto pořadí výslovně potvrdil
   vlastník14.12.2026; další instalační balík produkce je do té doby odložený.

Optimalizace navazuje na existující mvp-22 a bl-038. Nevzniká další milník ani
nová váha. Původní nedokončené kapacitní podúseky dostanou tento věcný rozsah;
zůstávají nedokončené. Již doložená místní práce a ostatní hotové body se nemažou.

## Společný rozsah na konci MVP

- [ ] Změřit skutečný start aplikace a feedu, další stránku, obnovu, pohyb,
  publikaci, detail a reakce; porovnat studené a teplé načtení.
- [ ] Na telefonu a desktopu prověřit plynulost scrollování, odezvu vstupů,
  paměť a zbytečné překreslování; využít profilování konkrétních obrazovek.
- [ ] Prověřit přenesená data, webové assety, cache, počet čtení/zápisů,
  opakované požadavky a duplicitní listenery. Využít existující měření.
- [ ] Zkontrolovat indexové generace, transakční konflikty a průběžnou údržbu
  archivu/retence. Ověřit, že úklid bezpečně pokračuje a nevytváří zbytečný dluh.
- [ ] Opravit doložená úzká místa v jednom konkrétně schváleném balíku;
  nepřepisovat generátor zátěže ani zavádět další architekturu bez potřeby.
- [ ] Uvést před/po, přesný zdroj a konfiguraci, zachování funkcí a bezpečnosti,
  návrat, známé provozní meze a doporučení pro spuštění.

Konkrétní cíle odezvy a potřebné změny konfigurace se určí podle tehdejšího
hotového MVP. Tento plán sám nepovoluje placené běhy, nasazení, změnu prostředků,
mazání generací/dat nebo obnovení zrušené kampaně. Běžné cílené ověření oprav
zůstává součástí vývoje a nečeká až na tento blok.

<a id="comment-writing"></a>
### Psaní komentářů a soukromých odpovědí

Vlastník 28. 12. 2026 přesunul úpravu psaní do závěrečné optimalizace
před MVP. [Při kontrole expirace](../plans/MVP_21_LEGAL_REVIEW.md#dev-expiry-client)
zůstalo v historii neaktivní pole a v aktivním detailu chybělo tlačítko
odeslání. [Přístup k obsahu po expiraci](../plans/MVP_21_LEGAL_REVIEW.md#dev-expiry-open-result)
byl v DEV ověřen samostatně.

- [ ] Na telefonu i počítači projít psaní veřejného komentáře a soukromé
  odpovědi v [detailu Shoutu](../../lib/src/shout_detail.dart). Před odesláním
  má být jasné, zda je zpráva veřejná a komu směřuje soukromá odpověď.
- [ ] Vrátit vedle vstupu tlačítko s papírovou vlaštovkou a přeloženým
  popiskem „Odeslat“. Společně ověřit ovládání dotykem i klávesnicí,
  prázdný text, nedostupného příjemce a ochranu před dvojím odesláním.
- [ ] V detailu pouze ke čtení skrýt celý formulář včetně štítku odpovědi.
  Ověřit i přechod otevřeného detailu do tohoto stavu a čitelnost historie.
- [ ] Při [mazání vlastního komentáře](WEB_REGRESSION_2026-12-13.md#business-inbox-result-dec28)
  ukázat průběh přímo na tlačítku jako u Shoutu. Ověřit pomalou odpověď,
  opakovaný stisk, obnovení tlačítka při chybě a zmizení komentáře před
  dokončením požadavku.

## Co závěr doloží

Výsledkem je optimalizovaná aplikace s ověřenými běžnými uživatelskými cestami
a popsanými provozními omezeními. Dřívějších 100 000 účtů / 5 000 souběžných
relací zůstává neprokázaným návrhovým cílem; dokončení tohoto bloku není
certifikací takové kapacity. Zrušený syntetický test není podmínkou startu MVP.
Ostatní bezpečnostní, právní, provozní a funkční podmínky vydání platí dál.

## Oddělený provozní úklid

Zrušení testu samo neodstranilo starý kapacitní projekt. Poslední doložený
stav ze 4. prosince uvádí vypnutou fakturaci a nedokončený audit/odstavení;
nejde o novou živou kontrolu. Případný vymezený úklid zůstává samostatný bod,
bez obnovy billing nebo zátěže. [Historické důkazy a původní návrh](CAPACITY_K6_PROTOCOL_2026-12-04.md#live100-restore-only-shutdown-proposal).

## Ověření této změny

Místních 22 testů výběru CI a výpočtu postupu prošlo. Strukturální porovnání
parsovaného YAML potvrdilo odstranění pouze uvedeného kapacitního jobu a dvou
kroků měření/uploadu; všech 43 zbývajících kroků `verify`, spouštěče, podmínky,
timeouty a oprávnění zůstaly totožné. Kontrola odkazů, metrik a archivních
snímků prošla; MVP 66,56 % a backlog 71,90 % se nezměnily.

Zdroj **54253ad0e06fd893883347d892e3b1bddb7a17a8** má
[úspěšné úplné CI49013049612](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49013049612).
Běžel pouze `verify`; všechny zachované funkční, bezpečnostní, retenční
a klientské sady i webový build prošly. Obě zrušená kapacitní měření neběžela.

Změna se vydává ve větvi `feature/mvp-final-optimization-plan`. Ostatní staré
pracovní větve mohou mít původní workflow; před jejich dalším použitím převzít
tuto schválenou úpravu CI. Aplikace, Functions, Rules, cloudová data a prostředky
se tímto balíkem nenasazují ani nemění.
