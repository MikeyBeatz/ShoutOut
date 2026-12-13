# Dokončení historického Business pilotu

[Priority](../TODO.md) · [Serverový plán](../MVP_SERVER_PLAN.md)

## Schválený rozsah

Vlastník13.12.2026 schválil cílenou opravu tří záznamů starého dočasného
účtu `mvp_modbiz_f794f930926a31d2`, automatické testy, commit/push a úplné CI,
potom opravu pouze v `shoutout-dev-46c81` a smazání účtu běžnou účtovou cestou.
Archiv, audity, potvrzení a původní retenční lhůty zůstanou zachované.
Nejde o nové pravidlo registrace ani další pilot identity.

## Ověřený výchozí stav

Čtecí inventura13.12. potvrdila existující původní Auth a Business profil,
nula zdrojových Shoutů/původních potomků a tři archivní podklady. Společný
obsahový termín zůstává31.1.2027 ve13:40:55 SEČ; odstranění účtu jej neprodlouží.
Aktuální oficiální identita je původní název, syntetické registrační číslo,
revize2. Přijaté logo, pobočkové limity, prémium a identitní průchody neopakujeme.

Původní fixture má přezdívku s mezerami, chybí jí `nicknameLower` i rezervace.
Dnešní veřejné maskování při smazání tyto údaje oprávněně vyžaduje. Běžná
registrace již správnou strukturu vytváří; nález není důkaz chyby registrace.
Původní úklidový nástroj očekává prošlá potvrzení a nemá dnešní archivní a
identitní návaznost. Nespouští se a jeho ochrany se neoslabují.

Soukromé podklady jsou v ignorovaném `build/business-mvp-review/`:
inventura má digest `0f9d06a94d8be8b726a15a10eaee2bb50ae665de0efc75bc0af036ddcc04cfa5`,
termín vlákna `d78625d549be288c528e73a0ebe5818e6ba803779d05032af35b1d9bc4353dc1`.
Obsah a přihlašovací údaje se do protokolu nekopírují.

## Cílená oprava a ochrany

[Operátor](../../tools/business_pilot_completion.mjs) dovolí jen tento UID a DEV.
Plán ověří původní manifest, inkarnaci Auth, původní SDK createTime/updateTime
a hashe profilů, žádosti, role a claimu. Současné větve, nároky, kvóty, audity,
potvrzení, archiv, termíny a případné kontaktní vazby zmrazí pouze metadaty/hashí.
Nula vlastních zdrojů, dostupná přezdívka a nepřítomná žádost o smazání jsou
podmínkou. Změna mezi plánem a zápisem zastaví transakci.

Jedna transakce změní pouze soukromou/veřejnou přezdívku na
`MVP_Business_926a31d2`, doplní její lowercase a založí odpovídající
`nicknames` rezervaci s `uid` a skutečným současným serverovým časem.
SDK stáří původních profilů se zachová; nic se nezpětně nedatuje.
Oficiální název firmy, žádost, role ani obsah se nemění.

Plán je vázaný na digest, ověřeného operátora, čistý přesný commit a úspěšné
úplné CI. První zápis je možný do30 minut od plánu. Opakování po ztracené
odpovědi ověří všechny výsledné hodnoty i stejné transakční časy, nic nepřepíše.
CLI po opravě zkontroluje právě tuto cestu opakování. Kolize, nová inkarnace,
souběžná změna profilu, kvót, nároků, archivních dat nebo smazání zastaví zápis.

Příkazy z kořene používají Node22 a již přihlášený Firebase CLI účet:

```text
node tools/business_pilot_completion.mjs plan --project shoutout-dev-46c81 --confirm-project shoutout-dev-46c81 --ci-run RUN --baseline build/business-mvp-review/old-pilot-inventory.json --output build/business-mvp-review/completion-plan.json
node tools/business_pilot_completion.mjs apply --project shoutout-dev-46c81 --confirm-project shoutout-dev-46c81 --ci-run RUN --baseline build/business-mvp-review/old-pilot-inventory.json --plan build/business-mvp-review/completion-plan.json --approved-digest DIGEST --output build/business-mvp-review/completion-result.json
```

Výstupní soubor musí být nový. Při nejasném výsledku se nejdřív zkontroluje
existující plán a živý stav, nevytváří se automaticky nový plán.
Nástroj nemá Auth mazání, obcházení App Check ani archivní hard-delete.

<a id="local-result"></a>

## Místní výsledek

Prošly čtyři jednotkové kontroly CLI/autority a14 emulátorových regresí
opravy: souběžné první spuštění i opakování, ztracená odpověď, kolize, nová či
smazaná Auth inkarnace, souběžná žádost o smazání, změny chráněných dat a stáří
plánu. Opravená fixture prošla skutečným `maskDeletedAccountPublicIdentity`,
se zachovanou rezervací i archivním podkladem. Celá navazující Business sada
má123 úspěšných testů, bez vynechaných nebo selhaných kontrol.
Společná sada nástrojů prošla990 kontrolami; následně přidaná jednotková
kontrola povinného Business CI kroku prošla v cílené sadě4/4. Finální
společný počet a přesný zdroj ještě musí doložit úplné CI.

První emulátorový pokus odhalil rozdílné instance SDK v nástroji/testu;
oba nyní používají stejné serverové SDK. Další diagnostika doložila, že
serverTimestamp pole může o několik ms předcházet SDK createTime dokumentu.
Opakování proto vyžaduje shodné SDK časy všech tří zápisů, nedotčenou rezervaci
a skutečný čas pole mezi vydáním plánu a commitem; neztotožňuje dva různé časy.

Čtecí preflight19:21 UTC ověřil proti DEV všechny aktuální podmínky:
18 hlaviček/hashí,1 pobočka,7 kvótových dokumentů,8 auditů,3 potvrzení,
3 archivy, žádné zdrojové Shouty/kontaktní vazby/přezdívkové rezervace.
Nula datových i Auth zápisů. Tento preflight není plán opravňující k zápisu.
Před živým provedením se vytvoří nový plán až z čistého zdroje s úspěšným
úplným CI a samostatným Business emulátorovým krokem.

<a id="dev-result"></a>

## DEV výsledek opravy – dokončeno před vlastním smazáním

Zdroj **a3a5226c4ec596b8e83c9b16d026860d650cc858** má
[úspěšné úplné CI49152965421](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49152965421).
Skutečné logy potvrzují991 nástrojových a123 Business testů, bez selhání nebo
vynechání; ostatní klientské, browserové, Rules, archivní a retenční kroky
i sestavení webu prošly. Větev je `fix/business-pilot-completion`.

Nový plán `45afc01e294c2d8bfa2cc9772d65d3677e2a300c5d9655cd95ca6bc282acb1b5`
vznikl až po tomto CI z čistého přesného zdroje, s ověřeným operátorem a původním
manifestem. Dne13.12. ve20:59:25 SEČ proběhla jediná transakce se3 zápisy:
soukromá/veřejná přezdívka a nová rezervace. Výsledek má digest
`09ce00995837b1aa2e622628391cc082fec28381f0959fe51633e5bc463d1686`.
Samostatné následné ověření opravného kroku mělo0 zápisů: všechny cílové
hodnoty, původní SDK stáří profilů, shodné transakční časy, chráněné hlavičky
a skupiny zůstaly správné. Archiv3, audity8, potvrzení3, pobočka/prémium,
kvóty a claim jsou zachované. Žádné Auth zápisy ani reset kvót.

Čtecí porovnání nasazení s posledním webovým důkazem potvrdilo nezměněný
Hosting `d7c53bb92540969c`, všech38 Functions ACTIVE, Rules a oba joby.
Porovnává se i legitimně neuspořádaná množina API event filtrů; žádná hodnota
konfigurace se tím nevynechává. Nebyl nasazen web, Functions ani Rules;
runtime zůstává C55 web/C51 backend. Doklady jsou lokálně v
`build/business-mvp-review/completion-{plan,result,cloud-proof}.json` a CI logu.

Při dokončení opravy Auth účet ještě existoval a nebyl vytvořen požadavek na
jeho smazání. Samotná oprava nebyla dokončenou živou akceptací. Obě cesty ovládání
prohlížeče skončily chybou chybějícího pomocného programu před jakýmkoli UI
vstupem; běžné smazání proto následně provedl vlastník.

<a id="owner-deletion-complete"></a>

## Vlastní smazání a dokončení DEV akceptace

Vlastník 13. 12. potvrdil smazání přes běžného klienta a návrat na přihlášení.
Čtení v DEV ve **21:34:06 SEČ** potvrdilo všechny podmínky:

- Auth vrací `auth/user-not-found`; požadavek má potvrzené odstranění Auth.
- Veřejný profil je přesně maska `schemaVersion: 1, accountStatus: deleted`.
- Automatický job dosáhl `content-archived`, bez chyby. Předchozí průběžné
  důkazy zachovávají normální postup přes logo, Shouty, reakce a soukromé vazby.
- Purge je `scheduled` na **11. 2. 2027 ve 21:25:00 SEČ**, přesně podle
  původního SDK vzniku požadavku +60 dní. Nebyl spuštěn předčasně.
- Vlastní zdrojové Shouty jsou prázdné; všechny **3 archivní podklady, 8 auditů
  a 3 potvrzení** mají stejné SDK časy a hashe jako před opravou a smazáním.
- Původní obsahový konec **31. 1. 2027 ve 13:40:55 SEČ** zůstává dřívější
  závaznou hranicí. Rezervace přezdívky a claim zůstaly do řádného účtového purge.

Finální důkaz má digest
`79fdef5574fa9ac79ea425eb20e55a93b0f4e8f924aae6ad15d876122c0f8363`;
je uložený vedle opravného plánu v `build/business-mvp-review/` jako
`owner-deletion-proof-*.json`. Čtecí ověření provedlo0 cloudových/Auth zápisů.
Požadavek a pracovní stav vytvořil běžný klient/runtime, nikoli náhradní
administrátorský hard-delete. Existující retence zůstává beze změny.

Tím je odstraněná poslední úklidová závislost historického modbiz pilotu.
Započítávají se pouze doložené DEV akceptace, bez nových rolí nebo záměny za produkci:

| Uzavřený úsek | Podklad |
|---|---|
| Sankce a zrušení postihu | [Přijatý admin průchod](../MVP_SERVER_PLAN.md#moderation-business-observed-admin-proposal), [závěrečný klient](../MVP_SERVER_PLAN.md#moderation-business-final-client-results), nynější úklid |
| Osiřelá hlášení | Závěrečný resolve skutečným TestModerator, serverový audit a nynější úklid |
| Business rozhodování | Zamítnutí, nové podání, schválení, pozastavení, reaktivace, oprava Profilu a nynější řádné smazání |
| Funkční DEV Business tok | Předchozí [logo](BUSINESS_LOGO_RUNTIME_READINESS.md#dev-pilot-complete), [pobočkové prémium](BUSINESS_BRANCH_PREMIUM.md#branch-pilot-complete), [limity](BUSINESS_BRANCH_PUBLICATION_LIMITS.md#functional-pilot-complete), [identita](BUSINESS_IDENTITY_DEV_ROLLOUT.md#client-pilot-complete), [pokyny](BUSINESS_REVIEW_GUIDANCE.md#dev-result) a nynější uzavření původního pilotu |

Regionální sankční oprávnění zůstávají prokázaná emulátorem; původní sankce
se nevydávají za živý TestModerator průchod. Živý regionální resolve je doložený
samostatně. Produkční Business oprávnění, společná regrese rolí/MVP-20 a startovní
brána zůstávají otevřené. Retenční hranice jsou automaticky testované; plánovaný
únorový purge se nevydává za již vykonaný. Přijaté piloty se neopakují.
Kapacitní kampaň zůstává zrušená. Nebyl nasazen web, Functions ani Rules,
nevznikl nový Auth účet, obsah, role, secret nebo provozní prostředek.
