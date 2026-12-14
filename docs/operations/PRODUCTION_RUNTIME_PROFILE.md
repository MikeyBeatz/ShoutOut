# Místní příprava produkčního profilu

[Priority](../TODO.md) · [Vydávání](RELEASING.md) · [Startovní brána](../LAUNCH_READINESS.md)

Navazující [čtecí inventura14.12. a instalační návrh](PRODUCTION_READINESS_2026-12-14.md)
jsou dokončené samostatně. Níže je rozsah původního místního balíku;
produkční profil zůstává off a živá instalace není provedená.
Vlastník následně14.12. určil nejdřív dokončit aplikaci v DEV včetně
optimalizace a regrese. Další instalační příprava je do té doby odložená;
[aktuální pořadí](../LAUNCH_READINESS.md#application-before-production).

## Schválený rozsah – 14. prosince 2026

Vlastník schválil místní produkční podporu klienta, buildu a serverových
přepínačů, výchozí vypnutou, testy záměny projektů, neúplné konfigurace a návratu,
dokumentaci, commit/push a společné CI. Ruční regresní blok MVP-19/20 může počkat.
Tento balík neprovádí nasazení ani živou inventuru; nemění Auth účty, data,
Rules, IAM, secrets, plánovače, prostředky, kvóty, retence nebo právní verzi.
Kapacitní kampaň zůstává zrušená, main/tagy nejsou součástí tohoto úseku.

Výchozí zdroj je dd33a9f993412e11803f29c8bf7339d901792364. Skutečný DEV zůstává
na webu a1e9f49/Hostingu a53e2f54cf44548c a backendu c51fe72. Živý produkční
runtime ani vlastnictví přístupů nebyly touto místní prací ověřované.

## Jeden explicitní kontrakt

[Kontrakt](../../functions/production_profile_contract.js) je datový JS literál
`managed-v1`, který se přibalí dosavadním module graph balením Functions.
Dart test tentýž literál načte jako JSON bez spouštění JS a kontroluje shodu
obou seznamů funkcí. Nevzniká nový formát instalačního ani finančního nástroje.

- Přesný projekt `shoutout-production-a1b34`, app site `shoutout-go-a1b34`
  a URL `https://go.shoutout-app.eu`. Prezentace zůstává jiným Hosting site.
- Klientský profil vyžaduje všech 35 návazných přepínačů, App Check klíč,
  identifikátor plánu a současnou archivní právní verzi 2026-11-27.
  Neúplný profil se odmítne; neobnovuje staré přímé obsahové zápisy.
- [Skutečná produkční konfigurace](../../config/prod.json) i její šablona mají
  `runtimeProfile: off`. Bez profilu se nezapne žádná nová produkční funkce.
- [Build kontrola](../../tools/web_environment.mjs) odmítá produkční release
  s vypnutým profilem, debug manifest, změněnou konfiguraci/soubory či jiný projekt.
  Diagnostický debug build zůstává možný; není produkčním release kandidátem.

`productionWebConfig` pouze v paměti sestaví a ověří kandidáta z produkčního
základu a výslovných parametrů. Nekopíruje DEV SDK, klíče, účty nebo konfiguraci.
Žádný CLI aktivátor ani cloudový instalační postup nebyl tímto balíkem spuštěn.
DEV `--archive` overlay i původní Admin/seedovací nástroje dál odmítají produkci.

### Serverová volba

| Proměnná | Význam |
|---|---|
| `SHOUTOUT_PRODUCTION_PROFILE` | Výchozí `off`; jediný připravený profil je `managed-v1` |
| `SHOUTOUT_PRODUCTION_RELEASE_PHASE` | Výchozí `off`; připravené režimy `active` a `rollback` |
| `SHOUTOUT_PRODUCTION_PLAN_DIGEST` | Povinný 64znakový hex digest budoucího konkrétního plánu při aktivní volbě |

[Serverová politika](../../functions/production_profile.js) vybírá společně fáze
archivu, čtení, moderace, loga, geografie, promo limitu, prémia, pobočkových
limitů a firemní identity. Neslučitelný dílčí override se odmítne. Dva rozdílné
projektové aliasy, cizí projekt nebo emulátor nemohou aktivovat produkční profil.
Samotné produkční project ID ani aktivní DEV konstanta produkci nezapnou.

Business identity control používá tentýž digest; případný jiný explicitní
identity digest se odmítne. Syntaxe digestu není důkaz souhlasu, úspěšného CI
ani provedené migrace. Datové kontroly feedu, identity a údržby zůstávají
povinné; tento profil je nenahrazuje a nevytváří.

Produkční callable bez profilu odmítne i jinak platný Auth/App Check požadavek.
Kontrola účtových referencí, indexového runtime a vybraných workerů navíc ověřuje
shodu SDK databáze s projektem. Vypnutý produkční feed nesmí přejít na legacy
adaptér. Dosavadní vypnutý DEV adaptér dál nečte ani vlastnosti databáze.
Podpisy kurzorů a identity dál vážou projekt; test používá i stejný syntetický
klíč v obou projektech a potvrzuje rozdílné identity digesty.

Geografická runtime identita v produkčním profilu musí patřit produkčnímu
projektu/číslu. Kód žádnou identitu ani oprávnění nezřizuje a nepovažuje shodu
názvu za audit skutečných IAM rolí. Storage adaptér dál vyžaduje bucket téhož
projektu. Secrets mají být vlastní produkční hodnoty; žádné se zde nezískávají.

## Kompatibilní návrat

`off` je stav před instalací, nikoli náhrada návratu po aktivní archivaci.
Budoucí řízený návrat používá úplný `rollback` profil se stejným plánem.

| Oblast | `active` | `rollback` |
|---|---|---|
| Archivní zápisy, čtení, identity a retenční údržba | Zapnuté | Zachované, původní lhůty pokračují |
| Feed | Kompaktní přenos | Kompatibilní přenos; původní čtecí smlouvy se zachovají |
| Moderace | Spravované fronty/rozhodnutí | Spravované fronty a archivní podklady zachované |
| Business | Pobočkové nároky a limity | Pobočkové nároky/limity a dvě promo místa zachované; účetní nárok je nenahradí |
| Oprava firemní identity | Nové opravy a replay | Nové opravy vypnuté, replay a úklid zachované |
| Logo | Upload, čtení a úklid | Nové uploady vypnuté; čtení a úklid dřívějších souborů pokračují |
| Geografie | Provider a kompatibilita | Kompatibilní metadata; nové provider volání vypnuté |

Nemění se dávka 50 zdrojů, společný transakční rozpočet 450 zápisů, denní
kvóty, čekací intervaly, prostředky ani délky retenčních lhůt. Existující DEV
profily si zachovávají vlastní dosavadní fáze; produkční návrat je samostatný.

## Místní ověření

- [Klient](../../test/production_profile_test.dart): shoda kontraktů, active/rollback,
  všechny chybějící či změněné závislosti, nesprávný projekt/site/hostitel,
  chybějící App Check/digest a zachované serverové mazání.
- [Server](../../functions/production_profile.test.js): celý skutečný module graph,
  výchozí vypnutí, chybné aliasy/emulátory/fáze/digesty, odmítnutí před DB,
  SDK namespace binding, řízené worker adaptéry, vlastní runtime identita a návrat.
  SDK reference jsou místní objekty s lokálním transportem a odmítnutými datovými
  metodami; nejsou to živé produkční operace ani test skutečných identit.
- [Build a artefakty](../../tools/web_environment.test.mjs): úplný profil,
  odmítnutí legacy produkčního release, změněné hashe a nedovolené DEV overlaye.
  Dosavadní [balení Functions](../../tools/function_artifact.test.mjs) obsahuje
  celý nový modulový kontrakt a dál vylučuje piloty/lab/test moduly.

Celá klientská sada 831/831 a finální cílené kontroly prošly. Jednotkové
Functions 313 prošly; 1088 integračních testů bez emulátoru bylo přeskočených,
nikoli započtených za úspěch. Cílená sada balení/profilů má 50/50 úspěchů.
Předepsaný výběr testů nástrojů má 994/994 úspěchů, formát 312 souborů beze změny,
analýza a lint prošly. Místní `build prod --debug` prošel s vypnutým profilem
a bez produkčního Geoapify klíče; samostatný DEV release artefakt zůstal shodný.
Nejde o produkční release ani ověření poskytovatele/služeb. Výsledek úplného CI
je zapsaný [samostatně](#ci-result); tento odstavec není živá akceptace.

## Co zbývá před skutečným produkčním přechodem

1. Provést čtecí inventuru produkčních služeb a přístupů;
   zjistit skutečný region/stav databáze, indexů, Auth, App Check, Storage a IAM.
   Případná existující produkční data se nesmějí považovat za prázdná.
2. Připravit přesný instalační plán, control dokumenty a případný datový přechod,
   vlastní produkční secrets/provider klíče, účty, nákladové a provozní meze.
   DEV legacy migrační výjimky a fixture se nepřenášejí. Stávající DEV operátory
   se tímto balíkem automaticky nestaly produkčními instalačními nástroji.
3. Dokončit provozovatele, podporu a právní minimum MVP-21. Současné právní texty
   stále obsahují provizorního provozovatele/kontakt; slovenský překlad v
   [legal_translations.dart](../../lib/l10n/legal_translations.dart) má navíc
   poškozený kontaktní řetězec. Tento balík texty ani přijetí podmínek nemění.
   Konkrétní právní verze a aktivace potřebují vlastní rozhodnutí.
4. Ověřit e-mailové domény/odkazy a chybějící ruční scénáře, monitoring,
   obnovu/rollback, závěrečnou optimalizaci a celou startovní bránu.
5. Teprve ze schváleného čistého main/tagu, s přesným úplným CI a artefaktem,
   provést samostatně vymezený první produkční rollout a jeho akceptaci.

MVP-10 a živé produkční podúseky zůstávají otevřené. Váhy a dokončovací příznaky
se touto místní přípravou nemění; doplňují se pouze důkazy k existujícím úsekům.

<a id="ci-result"></a>

## Úplné CI a dokončení místního balíku

Zdroj **85285544a50bd52d35a77ffc5d18620647ba20f8** má [úspěšné úplné CI49237307125](https://github.com/MikeyBeatz/ShoutOut/actions/runs/49237307125).
831 klientských testů, prohlížečové regrese, 994 testů nástrojů, serverové
jednotkové i jednotlivé emulátorové sady, formát/analýza/lint a DEV debug build
prošly. Místní prod debug build a zachování původního DEV release artefaktu
jsou doložené výše. Produkční konfigurace stále obsahuje `runtimeProfile: off`.

Balík nebyl nasazen; neproběhla živá inventura, vytvoření účtu, dat, klíče,
služby ani změna IAM/Rules/plánovačů. Poslední ověřený DEV zůstává web
a1e9f49/Hosting a53e2f54cf44548c a backend c51fe72. Produkční služby, skutečné
Auth/App Check/IAM identity, živý návrat a první vydání zůstávají neověřené.
Doklad přesného CI je místně v `build/production-profile/ci-proof.json`;
lokální logy jsou `build/production-profile-*.log`.

Navazující čtecí inventura je dokončená; další instalační příprava byla
následným rozhodnutím vlastníka14.12. odložená až po dokončení aplikace,
optimalizace a DEV regrese. Ruční blok MVP-19/20 stále čeká na vlastníka.
Dokončovací příznaky a váhy se nemění; produkční rozhodnutí a brány zůstávají.
