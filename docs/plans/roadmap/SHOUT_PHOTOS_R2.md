# Fotografie Shoutů přes Cloudflare R2 – po MVP

[Hlavní rozcestník](../../README.md) · [TODO](../../TODO.md#práce-po-mvp) ·
[Položka bl-159](../../BACKLOG.md#bl-159)

## Stav a hranice práce

Požadavek vlastníka z 26. listopadu 2026. **Naplánováno po MVP, k podrobnému
projednání; implementace není schválená ani zahájená.** Nejde o podmínku
aktuálního MVP. Tento zápis zachovává zadání, není výsledkem technické analýzy
ani důkazem existujícího zapojení R2/CDN. Práce k MVP pokračuje podle
[PROJECT_STATUS](../../PROJECT_STATUS.md).

Nejdřív po MVP analyzovat skutečný kód a architekturu, potom předložit návrh
a získat souhlas s řešením. Zapsání plánu nepovoluje změny aplikace, Firebase,
Cloudflare, tarifů, klíčů, oprávnění ani živých dat.

## 1. Architektura

- Zachovat Firebase jako hlavní backend: Firebase Authentication, Firestore
  a Cloud Functions.
- Fotografie ukládat do Cloudflare R2; k distribuci využít Cloudflare CDN
  a cache. Konkrétní zapojení určit v technickém návrhu.
- Do Firestore ukládat pouze identifikátory souborů, odkazy a potřebná metadata,
  nikoli fotografie samotné.
- Zachovat princip fungování aplikace i geografické řazení Shoutů.

## 2. Fotografie v příspěvcích

- Nejvýše jedna volitelná fotografie ke každému Shoutu.
- Text zůstává hlavním formátem obsahu ShoutOutu.
- Zachovat kompatibilitu se stávajícími čistě textovými Shouty.

## 3. Optimalizace fotografií

- Před uložením fotografii automaticky zmenšit a komprimovat.
- Výchozí formát WebP; nejvýše 1280 px na delší straně při zachování poměru stran.
- Cílová velikost přibližně 300 kB při přijatelné kvalitě; jde o cíl komprese,
  nikoli zde nově určený pevný limit přijímaného souboru.
- Původní nekomprimovanou fotografii neukládat.
- Odstraňovat EXIF metadata, zejména GPS souřadnice a informace o zařízení.
- Zabránit zbytečnému opakovanému stahování fotografií.

## 4. Zabezpečení

- Nahrávání povolit pouze autentizovaným uživatelům s příslušným oprávněním;
  identitu ověřovat přes Firebase Authentication.
- Přístupové klíče R2 nesmí být součástí klientské aplikace.
- Nahrávat přes zabezpečený backend nebo časově omezené podepsané URL;
  variantu vybrat a odůvodnit v návrhu.
- Také serverově ověřovat skutečný formát, velikost a rozlišení souboru.
- Zabránit neoprávněnému přepisování a mazání cizích fotografií.
- Navrhnout limity nahrávání a ochranu proti zneužití; konkrétní hodnoty
  předložit ke schválení, nyní je neurčovat.
- R2 musí mít vlastní řízení přístupu a autorizaci: Firebase Security Rules
  jeho soubory automaticky nechrání.

## 5. Načítání fotografií

- Využít CDN a vhodnou cache; minimalizovat počet požadavků na R2.
- Načítat až v blízkosti viditelné části obrazovky (lazy loading),
  nestahovat předem fotografie všech Shoutů.
- Zachovat plynulé scrollování feedu a ošetřit chybu načtení fotografie.
- Zabránit zbytečným opakovaným přenosům při návratu, obnově nebo stránkování.

## 6. Správa a mazání

- Při odstranění Shoutu zajistit také odstranění související fotografie z R2
  a případné zneplatnění CDN cache.
- Ošetřit neúspěšný upload i nedokončené vytváření Shoutu.
- Pravidelně kontrolovat osiřelé soubory bez odpovídajícího záznamu ve Firestore.
- Zohlednit odstranění účtu i jeho obsahu.
- Neúspěšné operace bezpečně opakovat bez vytváření duplicit.

**Otevřená návaznost:** před implementací sladit odstranění fotografie se
[životním cyklem Shoutu, vlastní historií a neveřejným archivem](../../MVP_SERVER_PLAN.md#content-lifecycle-local-foundation)
a jeho plánovanou revizí po MVP. Výslovně rozhodnout, zda a jak bude existovat
neveřejný obrazový podklad pro moderaci, jaký bude jeho termín a kdy nastane
fyzické smazání. Tento plán žádnou novou retenční lhůtu ani další kopii fotografie
neschvaluje. Odstraněný závadný obsah nesmí zůstávat veřejně dostupný.

## 7. Moderování

- Rozšířit nahlašování Shoutů také na fotografie.
- Umožnit skrytí či odstranění závadného obrazového obsahu.
- Připravit architekturu na budoucí automatickou moderaci fotografií;
  konkrétní službu nyní nevybírat ani neaktivovat.
- Zajistit, aby odstraněný závadný obsah nebyl nadále veřejně dostupný přes CDN.

<a id="photo-privacy"></a>

### Co prověřit před zavedením fotografií v jednotlivých zemích

Součást návrhu po MVP podle [kontrolního seznamu](../MVP_21_LEGAL_REVIEW.md#development-checklist).
Otevřené otázky předložit právníkovi ještě před zpřístupněním fotografií.

- **Autor a vyobrazené osoby.** Oddělit oprávnění autora ke zveřejnění,
  úpravě a distribuci přes CDN od práv lidí na snímku. Uvést, jak nahlásit
  cizí snímek i bez účtu. Ověřit místní ochranu podoby, výjimky a ochranu dětí
  včetně školních a obecních akcí. Prověřit soulad s pravidly komunity.
  Viz [směrnice 2001/29/ES, čl. 2–5](https://eur-lex.europa.eu/legal-content/CS/TXT/?uri=CELEX%3A32001L0029)
  a pro ČR [občanský zákoník, § 84–90](https://e-sbirka.gov.cz/sb/2012/89).
  Podle skutečného rozsahu a účelu sdílení posoudit i
  [směrnici 2019/790, čl. 2 bod 6 a čl. 17](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A32019L0790).
- **Soukromí už při výběru.** Před odesláním vysvětlit publikum snímku,
  vazbu na polohu Shoutu a riziko dalšího sdílení. Ověřit na vzorku, že ani
  náhledy či metadata neobsahují původní GPS, identifikátory zařízení nebo
  jméno souboru s osobními údaji. I po odstranění EXIF mohou osobu nebo místo
  prozradit obličeje, značky aut, čísla domů a listiny přímo v obraze.
- **Citlivý obsah.** Posoudit údaje o třetích osobách a obsah odhalující
  například zdravotní stav. Běžná fotka obličeje sama o sobě neznamená
  biometrickou identifikaci. Případné rozpoznávání osob nebo automatickou
  moderaci posoudit zvlášť před zapojením, včetně účelu, dodavatele a rizik
  podle [GDPR, bod 51 odůvodnění a čl. 4, 9, 14 a 35](https://eur-lex.europa.eu/eli/reg/2016/679/oj?locale=cs).
- **Přístup a výmaz.** Popsat, kdo se dostane k souboru v R2, náhledům,
  CDN, logům a případnému moderačnímu podkladu. Na zkušebním obrázku
  prověřit starou URL i již naplněnou cache bez přihlášení, z jiného účtu,
  po skrytí, expiraci, smazání a při selhání úklidu. Obrázek nesmí obejít
  oprávnění Shoutu. Rozlišit zákaz nového stažení od kopií již uložených
  příjemcem. Doložit zneplatnění cache i skutečný výmaz podle schválených lhůt.
- **Přístupnost.** Podstatná informace má být dostupná i v textu. V návrhu
  vyřešit popis fotografie pro čtečku a jeho stejnou ochranu při mazání.

## 8. Provozní náklady

- Minimalizovat uložená data, čtecí/zápisové operace R2 a přenosy.
- Maximálně využít cache tam, kde je bezpečná vzhledem k přístupu a mazání.
- Umožnit sledování spotřeby úložiště a počtu požadavků.
- Vyhnout se zbytečnému přenosu fotografií přes Firebase Cloud Functions.
- Odhad nákladů vypracovat až z ověřeného návrhu, aktuálních cen a výslovných
  předpokladů používání. Tento zápis cenu ani úsporu neslibuje.

## 9. Kompatibilita a rozvoj

- Flutter Web, Android i iOS.
- Oddělit správu fotografií od ostatní aplikační logiky.
- Umožnit budoucí změnu poskytovatele bez rozsáhlého přepisování aplikace.
- Zachovat dosavadní funkce běžných i Business účtů.

## 10. Analýza a návrh před implementací

Nejprve ověřit aktuální kód a konfiguraci, zejména využití Firebase Storage
a vytváření, načítání a mazání Shoutů. Prověřit také stávající serverová
oprávnění, účtový úklid, moderaci, archivaci a přenosy/cache feedu.
Vycházet z tehdejšího skutečného stavu, ne z předpokladu, že dnešní implementace
zůstala beze změn. K dohledání slouží
[architektura](../../reference/ARCHITECTURE.md),
[současný účel Firebase Storage](../../operations/FIREBASE_STORAGE_SETUP.md)
a [serverový plán](../../MVP_SERVER_PLAN.md).

Na základě analýzy předložit společně:

1. Technickou architekturu včetně uploadu, validace, distribuce a cache.
2. Potřebné změny aplikace, datových metadat a backendu.
3. Potřebnou konfiguraci Firebase a Cloudflare včetně správy tajných údajů.
4. Bezpečnostní rizika a ochrany, moderaci, mazání, návaznost retence
   a [posouzení soukromí a práv ke snímkům](#photo-privacy).
5. Odhad nákladů s předpoklady a ověřenými cenami v době návrhu.
6. Implementační etapy, testování, nasazení a postup návratu.

**Samotnou implementaci zahájit až po schválení tohoto návrhu vlastníkem.**
Etapy i případný podrobný rozpad váhy bl-159 určit až podle projednaného řešení.
Nyní je položka celá otevřená; uložení zadání nepřidává implementační kredit.
