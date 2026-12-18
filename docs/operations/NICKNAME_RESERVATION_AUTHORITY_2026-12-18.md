# Přezdívky – místní audit autority a oprava rezervací 18.12.2026

## Rozsah a skutečný stav

Navazuje na [zbývající audit autority](../MVP_SERVER_PLAN.md#authority-audit),
nikoli na nový produktový milník. Vlastník po předložení konkrétního místního
balíku požádal o pokračování. Zahrnuje Rules, regresní testy, dokumentaci,
commit/push a úplné CI. Nezahrnuje nasazení, skutečné účty, přepis starých jmen,
migraci ani změnu intervalů, rolí nebo retence. Registrační pilot zůstává odložený.

Výsledek je částečný: **AU-02 má místní opravu; AU-01 zůstává otevřený**.
Pokus o jednoduché úplné řešení odhalil neslučitelný Unicode převod v emulátoru.
Tato varianta byla odstraněna, aby neblokovala běžné přezdívky.
MVP-16/content-remaining-authority proto zůstává otevřený a váhy se nemění.

## Ověřený výchozí podklad

Pracovní rodič `5298de97aea2a40faa80d0f26fea8e634277f014`,
větev `fix/nickname-reservation-authority`. Čtení DEV **18.12.10:08:20 SEČ**:

- Firestore ruleset `bcb18188-7c87-4343-b495-ede8456d515d`, SHA-256
  `75b5bbb6fa23ee5566b92786753fc18d1fd235759b922c6034065bfd5a9fb624`;
  shodný s tehdejším aktivním pobočkovým kandidátem po normalizaci LF.
- Storage ruleset `012b8e9c-e015-4a63-afac-fe092766a520`, SHA-256
  `616e2c63d60f5120ff824cb988cda274025d0fed3432f73ca93815738b1be1b4`.
- Root `firestore.rules` je šablona; její vypnuté přepínače nejsou důkazem
  vypnuté živé ochrany. Testují se i skutečně materializované kandidáty.

Čteny byly publikované Rules a veřejná konfigurace, nikoli uživatelské kolekce,
Auth seznam nebo kontakty. Podklady jsou v ignorované složce
`build/authority-review-2026-12-18/`: `read-proof.json`, stažené Rules,
`probe-results.json`, `assessment.json`, `REVIEW.md` a logy.
Nejsou součástí distribuovaného webu.

## Nálezy

| ID | Potvrzený problém | Stav |
|---|---|---|
| AU-01 | Klient může předložit jiné `nicknameLower`, než odpovídá zobrazenému jménu. Obsadí jiné ID, ale zobrazí již používanou přezdívku; při přejmenování může použít i vlastní nesouvisející původní klíč. | Otevřený, potřebuje přesnou serverovou normalizaci. |
| AU-02 | Rules nevyžadovaly odstranění staré rezervace při změně klíče, ačkoli to klient již dělá. Upravený klient mohl ponechat starý název obsazený. | Místní oprava kontroluje stav po celé transakci. |

Diagnostika původních publikovaných Rules: **17/17 očekávaných výsledků**,
včetně reprodukce obou děr, nikoli 17 bezpečnostních úspěchů. Ověřený jiný
oprávněný účet nezískal cizí soukromý profil, zápis role ani veřejné zvýšení role.
První diagnostický běh selhal na návratové hodnotě čtecího helperu; je zachovaný,
nepočítá se jako úspěch. Následné související regrese před opravou: **79/79**.
Nejde o úplný bezpečnostní audit celé aplikace.

## Místní změna AU-02

[Rules](../../firestore.rules) v `validNicknameChange` načtou dosavadní uložený
klíč. Při jeho změně musí být původní rezervace po společném zápisu nepřítomná.
Stejný klíč nemá novou povinnost mazání. Existující vlastnictví claimu,
nový claim, soukromý/veřejný profil, první změna a následný 30denní interval
zůstávají kontrolované dosavadními pravidly. Nejde o nové oprávnění k přejmenování.

Chybějící historický klíč se neodvozuje nespolehlivým Unicode převodem: přejmenování
se zastaví, ostatní dovolené preference zůstávají dostupné. Chybějící počet změn
se známým klíčem zachová dosavadní první změnu. Cizí původní claim se nesmaže.
Klientský pokus smazat chybějící claim dál nesplní jeho existující vlastnickou
podmínku; nejde o automatickou opravu historických dat.

Nová sada [nickname_reservations.integration.test.mjs](../../tools/rules/nickname_reservations.integration.test.mjs)
je zapojená do existujícího `test:rules`; workflow ani jeho časové meze se nemění.
Ověřuje deset jazykových vzorků, běžné přejmenování a převzetí uvolněného jména,
neúplné batch zápisy, souběh dvou skutečných SDK transakcí, ztracené potvrzení
a odmítnuté opakování bez druhého zvýšení počtu, role a blokace účtu, legacy stav,
typy/délky a preference. Tři profily: aktivní branch-premium, archivní rollback,
root šablona. Branch-premium rollback používá tentýž aktivní Rules kandidát.

### Výsledky ověření

Společná místní regrese: **245/245, 0 vynechaných**, 72,7 s.
Z toho nová sada **81/81** (27 scénářů ve třech profilech), dosavadní root Rules,
jazykové preference, čtecí hranice, omezené zápisy a managed-content cutover.
Podklad `build/authority-review-2026-12-18/release-regressions.log`.
Kontrola dokumentace a metrik prošla; úplné CI přesného zdroje bude doplněné.
Žádné cloudové zápisy ani
skutečné Auth účty. Testovací SDK je 12.16.0 a emulátor má projekt
`shoutout-rules-test`, host `127.0.0.1:8080`; nejde o živý klientský průchod.

## Proč se AU-01 neřeší pouhým lower nebo regexem

[Oficiální rozhraní Rules String](https://firebase.google.com/docs/reference/rules/rules.String#lower)
popisuje `lower()`, ale nedokládá shodu s Unicode převodem klienta.
Samostatný místní test s minimálními Rules potvrdil:

| Jméno → požadovaný klíč | `key == name.lower()` v emulátoru |
|---|---|
| Reader → reader | Povoleno |
| Žluťoučký → žluťoučký | Odmítnuto |
| Žluťoučký → Žluťoučký | Povoleno – neodpovídá klientskému klíči |
| Étoile → étoile, Українська → українська | Odmítnuto |

Regex bez rozlišení velikosti sice Unicode přijme, ale pro `TestΣ` přijme
oba klíče `testσ` i `testς`; neurčuje tedy jediný přesný normalizovaný klíč.
Takovou náhradu nevydáváme za integritu rezervace. Nezavádíme jiné case-folding
pravidlo, omezení na ASCII ani zákaz diakritiky.

První kombinovaný pokus skončil **60/87**, 27 neúspěchů; pravidlo s `lower()`
bylo odstraněno (24 Unicode odmítnutí, třikrát chybný předpoklad testu o legacy
stavu/chybějící rezervaci; finální test tyto stavy rozlišuje).
Log `repair-tests.log` se nepřepisuje úspěšným během.
Izolovaný důkaz `unicode-probe-results.json` obsahuje všech 14 výsledků,
včetně obou řeckých variant. Závěr je prokázaný v testovaném emulátoru;
neověřoval se pokusným zápisem do živých dat.

## Následující konkrétní návrh k samostatnému schválení

AU-01 vyžaduje rozšíření původního lokálního Rules balíku o serverové zápisy:

1. Připravit jednu callable cestu pro dokončení prvního profilu a změnu
   přezdívky. Server spočítá klíč stejným Unicode převodem jako dnešní klient,
   nikoli z hodnoty dodané klientem. Zachová přesně dnešní povolené znaky,
   délku a 30denní pravidlo, ověření e-mailu, přijetí podmínek, ban a mazání účtu.
2. V jedné transakci rezervovat jméno, uvolnit předchozí claim a zapsat oba
   profily. Stávající serverová pole role/loga se nesmějí přepsat. Nejasný starý
   stav odmítnout bez odhadu či živé migrace. Bezpečné opakování podle stávajícího
   sedmidenního kontraktu potvrzení nesmí podruhé počítat změnu jména.
3. Oba klientské vstupy napojit za vypnutou volbou; připravit výchozí vypnutou
   Rules bránu pro přímé vytváření/přejmenování a zachovat jazyk, avatar,
   nastavení i dosavadní čtení. Starý klient se po budoucím uzavření nesmí dostat
   k nechráněnému přímému zápisu; tento stav musí mít srozumitelnou chybu.
4. Ověřit shodu Unicode klíčů Dart/JS, souběh, opakování, restart, změnu účtu,
   selhání profilu a kompatibilní návrat. Doplnit wrapper, automatické testy,
   dokumentaci, commit/push a jedno úplné CI. Nezvyšovat metrické váhy.

Navrhovaný další balík je **výhradně místní/emulátor a výchozí vypnutý**,
bez nasazení, nových živých účtů, migrace, služeb nebo prostředků. Případná
živá aktivace potřebuje samostatně vymezený přechod. Tento návrh není implementace.

## Zachované odložení registrace

[Připravená registrace](REGISTRATION_GUARD_DEV_2026-12-18.md#dev-preparation-complete)
zůstává v přesné kopii `docs/local/releases/registration-guard-ba97cff`, setup7/7,
bez Auth hooku a bez časovaného okna. Nové Rules se nyní **nenasazují**: změnily
by doložený výchozí stav odloženého registračního pilotu. Jeho provozní
podklady, IAM, secrets a nepoužité adresy se tímto úsekem nemění.
