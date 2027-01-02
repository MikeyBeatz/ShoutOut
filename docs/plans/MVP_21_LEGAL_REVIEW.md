# MVP-21 – právní audit ShoutOutu a návrh úprav před spuštěním

23. prosince 2026 · [Tematické plány](README.md) · [Kritérium MVP-21](../TODO.md#mvp-21) · [Startovní brána](../LAUNCH_READINESS.md)

[Kontrolní seznam pro vývoj](#development-checklist) · [Rizika a zkoušky](#overeni) · [Internetové vzory](#vzory) · [Návrh textů](#operator) · [Vyřízení žádostí](#prava)

**Rozhodnutí k přípravě.** Pro českou s.r.o. doporučuji jednu českou sadu podmínek, informací o soukromí a pravidel komunity. K ní veřejnou stránku kontaktů, oznámení nezákonného obsahu a možnosti přezkumu. Pro další země přidávat jen potřebné odchylky po kontrole místního práva. První trh ČR je pracovní předpoklad. Název společnosti, sídlo, cílové země, velikost skupiny ani smlouvy se službami zatím nejsou doložené.

**Co brání vydání.** Po [kontrole expirace v DEV](#dev-expiry-open-result) zbývá posoudit dřívější dopad, ochranu oznamovatelů, důvod a rozsah archivace, výmaz vedlejších kopií a informování před prvními přenosy. Pouhá výměna vzorových podmínek tyto problémy nevyřeší.

Výchozí stav a čísla řádků odpovídají zdroji `395aa6ad6ee758dd11f7b1eced44094dae95d140`. Na [místní opravy](#local-fix) navazuje [ověřené vydání do DEV](#dev-release). Rozbor nenahrazuje stanovisko právníka, kontrolu smluv ani audit skutečné produkce. Právní verze a retenční lhůty zůstávají stejné.

<a id="development-checklist"></a>

## Kontrolní seznam pro vývoj a vydání

Doplněno 27. prosince 2026. **Při návrhu** označit dotčené body a popsat
změnu proti dnešnímu stavu. **Před vydáním** ověřit výsledek proti kódu,
konfiguraci, uživatelským textům a dostupným dokladům. Níže je opakovaně
použitelná pomůcka. Výsledek patří do plánu konkrétní funkce, bez osobních
údajů a bez další kopie tohoto seznamu.

| Kontrola | Co doložit u dotčené funkce |
|---|---|
| 1. Země a uživatelé | Kdo službu provozuje, pro koho je funkce dostupná a ve kterých zemích. Začít společným rámcem EU, přidat národní pravidla a účinnost ke dni vydání. Odlišit zemi od jazyka rozhraní. Zahrnout nezletilé, osoby bez účtu a osoby zachycené cizím obsahem. |
| 2. Tok údajů | Od prvního otevření stránky po výmaz vypsat zdroj, pole, odvozené údaje, účel, příjemce a kopie. Zahrnout i neodeslaný formulář, polohu, lokální úložiště, logy, podporu, archiv a zálohy. Zaznamenat, co lze vynechat, zhrubnit či skrýt už ve výchozím stavu. |
| 3. Odpovědnost a právní základ | Pro každý účel určit, kdo rozhoduje a kdo pracuje jen podle pokynů. Ověřit právní titul, nezbytnost a podmínky pro citlivé údaje. U oprávněného zájmu doložit poměření, u souhlasu volbu a odvolání. Oddělit přijetí podmínek, informování, volitelný souhlas a oprávnění zařízení. |
| 4. Informování a zařízení | Co uživatel vidí před prvním sběrem nebo odesláním, co se stane při odmítnutí a jak je informována třetí osoba. U cookies, IndexedDB a SDK ověřit nutnost nebo příslušnou volbu před spuštěním. Porovnat skutečné přenosy při prvním spuštění, odmítnutí a odhlášení. |
| 5. Přístup a riziko | Kdo smí číst, měnit, exportovat a mazat. Prověřit přímé čtení i seznam, sdílený odkaz, změnu účtu, odebrání role a expiraci v otevřené relaci. Zvážit zneužití, zabezpečení, reakci na incident a potřebu posouzení vlivu (DPIA). Při pravděpodobném vysokém riziku provést DPIA před zpracováním. |
| 6. Dodavatelé a předání | Služba, smlouva, další zpracovatelé, umístění dat a vzdálený přístup podpory. Prověřit případná předání mimo EHP, potřebné záruky, ukončení služby a výmaz. Samotná volba evropského regionu nestačí k závěru o všech přístupech. |
| 7. Životnost a práva | Ke každé kopii určit počátek a konec lhůty, rozdíl mezi skrytím a výmazem, úklid po chybě i obnově ze zálohy. Určit, jak dohledat, opravit, předat či odstranit údaje a vyřídit námitku nebo omezení bez prozrazení údajů jiných lidí. |
| 8. Obsah a propagace | Ověřit práva k obsahu a podobiznám, veřejnost, řazení, placené zvýhodnění, přístupnost, hlášení i bez účtu, důvody rozhodnutí, soukromí oznamovatele a dostupný přezkum. Posoudit typ služby a použitelné výjimky pro každou povinnost zvlášť. |
| 9. Vydání | Sladit texty a překlady s chováním klienta i serveru. Rozhodnout, zda je nutné nové informování, přijetí podmínek nebo samostatná volba. Uchovat doklad staré verze. Vymezit odpovědnou osobu, zbývající riziko, bezpečný návrat a rozhodnutí o vydání. |

**Do plánu funkce zaznamenat** datum a verzi, zemi, číslo bodu, výsledek
(`ověřeno`, `otevřeno`, `netýká se` s důvodem), důkaz nebo předpis,
odpovědnou roli a další krok. Při změně země, zákona, dodavatele, účelu,
přístupu nebo lhůty znovu posoudit dotčené body. Rozlišit oznámení záměru,
návrh, výsledek testu a právní kontrolu.

| Ukázka záznamu | Stav a důkaz | Další krok |
|---|---|---|
| 27.–28. 12. 2026 · ČR · body 2, 5, 7 a 9 · [zkouška expirace](#dev-expiry-pilot) | [Vydání opravy](#dev-release), [serverový průběh](#dev-expiry-result), [nová relace](#dev-expiry-client) i [otevřená relace před údržbou](#dev-expiry-open-result) ověřeny v DEV. Účel, příjemci, běžné lhůty a podmínky se nemění. | Případný dopad na dřívější data posoudí vlastník s právníkem před vydáním. |

Podklady pro body 1–8 jsou v oddílech 1–3 a [postupu pro žádosti](#prava).
Základ tvoří [GDPR, zejména čl. 5–6, 9, 12–22, 25–28, 30, 32–36 a 44–49](https://eur-lex.europa.eu/eli/reg/2016/679/oj?locale=cs),
[ePrivacy, čl. 5 odst. 3 a čl. 13](https://eur-lex.europa.eu/eli/dir/2002/58/2009-12-19/eng)
a [DSA](https://eur-lex.europa.eu/eli/reg/2022/2065/oj?locale=cs).
Po MVP navazují [fotografie a CDN](roadmap/SHOUT_PHOTOS_R2.md#photo-privacy)
a [spolupráce s veřejnými institucemi](roadmap/PUBLIC_INSTITUTIONS_EU.md).
U propagace prověřit už v MVP skutečný způsob zvýrazňování a případnou
protihodnotu. Při zavedení placeného předplatného přezkoumat
[reklamu, cílení a případnou politickou povahu sdělení](roadmap/PUBLIC_INSTITUTIONS_EU.md#public-promotion)
i u soukromých zadavatelů. Zvláštní pravidla pro výdaje veřejné správy
posuzovat jen u dotčených subjektů.

<a id="counsel-review"></a>

### Předání právníkovi před veřejným spuštěním

Vlastník potvrdil, že finální verzi projde se svým právníkem. K posouzení
předat přesnou verzi podmínek, zásad soukromí a pravidel komunity, skutečnou
firmu a ověřené kontakty, první země, popis zpracování a lhůt, smlouvy
s dodavateli, výsledky ověření a otevřená rozhodnutí. Výslovně projednat
polohu, věk, soukromé kopie a dohledání identity, moderaci a propagaci.
Zapsat datum, posuzovanou verzi, rozsah, závěry a vypořádání připomínek.
Kontrola zatím není doložená. Pozdější funkce posoudit před jejich vlastním
uvedením, bez předčasného popisu jako součásti současné služby.

## 1. Současný stav

### Co už máme

- [Právní obrazovka](../../lib/legal.dart) ř. 181–218 a 439–453 má potvrzení věku 16+, přijetí podmínek a vzetí informací o soukromí na vědomí. [Klient](../../lib/legal_policy.dart) a [server](../../functions/legal_policy.js) pracují s verzí. V doložené variantě DEV z 27. 11. 2026 nahrazují třetí oddíl soukromí [životní cyklus](../../lib/content_lifecycle_policy.dart) a [kontaktní vazby](../../lib/archive_identity_disclosure.dart). Starý odstavec o výmazu po sedmi dnech v souboru proto sám nepopisuje obsah nasazené stránky.
- Existují [pravidla komunity a nastavení](../../lib/src/profile_settings.dart), vlastní smazání účtu, hlášení, postihy, ruční posouzení firem a oddělené role. [Osobní registrace](../../lib/auth_gate.dart) ř. 84–107, 778–780 a 2085 a [Business registrace](../../lib/business_registration.dart) ř. 692–753 ale předcházejí právní obrazovce. V té chvíli už mohl vzniknout účet, odejít e-mail i firemní data.
- Běžný nový Shout je na 48 hodin. [Prémium se přiděluje ručně pobočce](BUSINESS_BRANCH_PREMIUM.md), umožňuje 3–7 dní a samostatně zvýraznění s karuselem. [Dvě aktivní propagace](../../functions/business_promo_limit.js) se počítají za firmu. Platby, Stripe a nové způsoby přihlášení jsou mimo tento audit MVP.

### Rozdíly s dopadem na veřejné texty

V [pravidlech komunity](../../lib/src/profile_settings.dart) ř. 415–420 je i významová chyba. Věta „Neposílej spam, manipuluj s hodnocením ani neobcházej blokování a bany“ vyzývá prostředním slovesem k manipulaci. Navrhuji „Neposílej spam, nemanipuluj s hodnocením a neobcházej blokování ani zákazy.“ Současně vyjasnit širokou formulaci o veškerém obsahu týkajícím se nezletilých, aby byl zřejmý rozdíl mezi ochranou dětí a běžným příspěvkem šestnáctiletého. Přesný rozsah zákazu musí potvrdit provozovatel.

| Oblast | Důkaz ze zdroje | Co vyřešit |
|---|---|---|
| Provozovatel a pomoc | [Podmínky a soukromí](../../lib/legal.dart) ř. 482–517 uvádějí budoucí firmu a `support@shoutout.app`. Stejný kontakt používá [Business](../../lib/business_registration.dart) ř. 19. | Odlišná doména od známých adres na shoutout-app.eu. [Místní kontrola](#contact-check-dec28) ověřila shodu vzoru. Identifikovat i dnešního správce skutečných údajů v DEV. |
| Poloha | [Feed](../../lib/feed_page_gateway.dart) odesílá polohu bez stejného zaokrouhlení jako [publikace](../../functions/create_shout.js) ř. 33–34 a 149–220. Osobní Shout ukládá bod zaokrouhlený na 0,01°, pobočka uložený bod v původní přesnosti. Bod a geohash jsou v dokumentu. | Popis „jen k řazení“ je úzký. Popsat výběr okolí, zveřejnění, propagace a určení regionu. Odlišit přesnost ve formuláři, na serveru a v datech přístupných čtenáři. Zvážit vracet jen odvozenou vzdálenost a potřebná pole. Zachovat stávající filtr pohybu. |
| Adresy | [Našeptávač](../../lib/address_autocomplete.dart) po prodlevě posílá rozepsanou adresu od tří znaků do Geoapify. V [náhledu moderace](../operations/WEB_REGRESSION_2026-12-13.md#staff-city-search-dec30) se posílá název obce a zvolený územní filtr, u české působnosti od dvou znaků. [Backend](../../functions/geography_runtime.js) při chybějícím výsledku v cache může odeslat [bod Shoutu](../../functions/geography_provider.js). | Krátké upozornění už před psaním. Odlišit sídlo, veřejnou pobočku a volbu samotného města. U živnostníka může jít o bydliště. |
| Čtení a preference | [Přečtení](../../lib/read_exposure.dart) při splnění podmínek po sekundě, [fronta podle účtu](../../lib/read_state_store.dart) a [synchronizace](../../functions/read_sync.js). Další data tvoří reakce, záložky, sledování, blokace, nastavení, historie, avatar a logo. | Vysvětlit uživateli proč a na jak dlouho vzniká vazba na konkrétní obsah, zahrnout export i lokální výmaz. |
| Viditelnost | [Řazení](../../functions/feed_block_index_store.js), [hodnocení](../../functions/feed_block_index.js), [sbalení Shoutu](../../lib/src/shout_model.dart) a [komentáře](../../lib/src/comments.dart) ovlivňují, co čtenář uvidí. [Propagace](../../lib/src/shout_cards.dart) a [dosah](../../lib/feed_distance.dart) mění prezentaci. | Místo obecného tvrzení o absenci reklam rozlišit bezplatnou propagaci vlastního obsahu firmy, případné placené umístění a analytiku. Popsat hlavní vlivy na pořadí a možnosti uživatele. |
| Podpora a bezpečnost | [Technické chyby](../../lib/limited_writes.dart) mohou nést UID, akci a až 500 znaků výjimky. [Hlášení chyb](../../lib/src/profile_support.dart) umožňuje přiložit obrázek. [Ochrana registrace](../../functions/registration_guard.js) používá i odvozený klíč IP a doklad události. | Před uložením odstranit tokeny a nadbytečné údaje, upozornit na cizí údaje ve snímku. [DEV profil](../../functions/registration_guard_profile.js) má 2 h pro doklad, 2 h po hodinovém okně pro IP čítač. Produkční lhůty ověřit zvlášť. |

### Přístup a skutečné lhůty

| Záznam | Zjištění | Doporučený důkaz před vydáním |
|---|---|---|
| Shout a veřejné komentáře | [Výpočet lhůt](../../functions/content_lifecycle.js) vychází z dřívější expirace či odstranění. Poté 7 dní historie a dalších 60 dní neveřejného archivu. [Pravidla](../../firestore.rules) ř. 81–106, 2266–2268 a 2306–2307 v [aktivované variantě](../../tools/archive_dev_release.mjs) kontrolují konec historie. Omezení na autora je výslovné pro smazání, u běžné expirace [v emulátoru prošel i cizí čtenář](#overeni) se znalostí ID. | Sjednotit přímé čtení, seznamy a [serverové zdroje](../../functions/content_lifecycle_sources.js) s koncem veřejné dostupnosti. Zachovat vlastní historii, účastníky soukromých odpovědí a oprávněnou kontrolu podkladu. |
| Archiv a soukromé odpovědi | Při zápisu se pořizuje i neveřejná kopie soukromé odpovědi. V detailu ji vidí účastníci. [Moderační podklad](../../functions/content_lifecycle_evidence.js) vyžaduje konkrétní hlášení a oprávnění. Opakování hlášení lhůtu neprodlužuje. | Zdokumentovat nezbytnost každé kopie a posoudit alternativu uchování pouze nahlášeného soukromého obsahu. Změnu schválit zvlášť. Ověřit i výmaz dle dřívějšího účtového termínu. |
| Dohledání identity | [Odvozený klíč kontaktu](../../functions/archive_identity.js) spojuje ověřený kontakt s konkrétním vznikem účtu. [Administrátor a vlastník](../../functions/archive_identity_reader.js) dohledávají přesnou shodu s evidencí případu a přístupu k veřejnému archivu. | Pseudonymní údaj je stále osobní. Ověřit účel, přezkum auditů, omezení rozsahu a výmaz vazby. Neslibovat úplnou historii ani vyhledání neověřeného telefonu. |
| Hlášení a postihy | [Hlášení](../../functions/create_content_report.js) ř. 51 obsahuje v ID i UID oznamovatele. [Sankce](../../functions/moderation_sanctions.js) ř. 134–135 může nést tento odkaz a [pravidla](../../firestore.rules) ř. 739–742 dovolují dotčenému číst vlastní postih. [Globální fronta](../../tools/rules/moderation_queue_access.integration.test.mjs) zahrnuje i volné důvody. | [V emulátoru potvrzen přístup k UID](#overeni). Otestovat celý uložený a vracený záznam, včetně starších sankcí. Oddělit interní podklad a bezpečné sdělení. Globální přehled ponechat, posoudit potřebnost volných textů mimo přidělenou oblast. |
| Časy sankcí | [Nastavené termíny](../../functions/moderation_sanctions.js) jsou 180 dní pro napomenutí, 365 dní po omezení a 730 dní po dočasném zákazu. Trvalý má technický konec v roce 9999. [Pravidelný výmaz není doložen](../reference/INTERNAL_MODERATION.md). | Zvlášť doložit účel, přiměřenost a skutečný úklid. Trvalý zákaz pravidelně přezkoumávat. Nepřebírat technické datum jako automatické právní odůvodnění. |
| Hlášení chyby, příloha, oznámení | Text podpory uvádí nejvýše 60 dní. [TTL technických záznamů](../../firestore.indexes.json) ani samotné expiresAt nedokládají [výmaz souboru ve Storage](../operations/FIREBASE_STORAGE_SETUP.md). [Oznámení](../../functions/create_comment.js) mohou mít vlastní kopii názvu či přezdívky. | Na aktivním účtu doložit konec přístupu a dokončení mazání dokumentu i souboru, selhání a opakování. Dohledat také náhledy, oznámení, exporty, logy a obnovu ze zálohy. |
| Smazaný účet | [Dávkový úklid](../../functions/account_purge_job.js) po 60 dnech od žádosti závisí na zániku Auth. Zůstává minimální značka s UID v cestě. [Zákaz](../../lib/auth_gate.dart) a [serverová kontrola](../../functions/callable_security.js) komplikují samoobsluhu. | Měřit prodlení po termínu, řešit přerušenou žádost a zdůvodnit zbylé značky. Zajistit cestu pro zablokované i bývalé uživatele. Žádost o výmaz dle GDPR posoudit individuálně už při přijetí. |

**Příklad lhůty.** Pokud běžný Shout vydrží celých 48 hodin, plánovaný termín obsahového výmazu vychází na 69 dní od zveřejnění. Při odstranění už po jednom dni vychází na 68 dní. Dřívější závazný termín pro účet má přednost. Termín, ztráta přístupu a fyzické dokončení úklidu jsou tři různé události. [Pilot DEV](accounts/ARCHIVE_LEGACY_DEV_ASSESSMENT.md) doložil plán, samotné uplynutí budoucí lhůty nedokládá.

<a id="bug-reports-local"></a>

### Hlášení chyb a přílohy – místní ověření 31. prosince 2026

Rozsah odpovídá větvi `fix/bug-report-retention` nad `7a792eb` pro českého
provozovatele v EU. [Postup přechodu a návratu](../operations/FIREBASE_STORAGE_SETUP.md#bug-report-retention)
zůstává před vydáním otevřený. Výsledky pocházejí ze syntetických dat.
Místně prošlo sestavení webu, analýza Dart, ESLint a cílené testy.
V emulátorech prošlo všech šest případů serverového čtení, sedm případů
úklidu a osmnáct kontrol pravidel Storage, z toho čtyři se složenými
pravidly pro DEV. U společného testu obou služeb
se politika úložiště simulovala. Skutečnou konfiguraci musí potvrdit správce.

[První CI](https://github.com/MikeyBeatz/ShoutOut/actions/runs/53026613272)
odhalilo dvě zprávy o výsledku nahrání, které měly pro šest jazyků překlad
jen ve formuláři. Po přesunu do společného katalogu prošlo místně 55 testů
včetně [auditu](../../test/localization_catalog_audit_test.dart) a [shody
obou způsobů zobrazení](../../test/localization_test.dart) pro všech devět
překladů vedle češtiny.

- **Body 1, 3 a 6.** Účel podpory, příjemci podle rolí, poskytovatelé a
  země se nemění. Provozovatel s právníkem před vydáním prověří nezbytnost
  údajů na snímku, informace pro zachycené třetí osoby a předání spojené
  se stávajícím umístěním Storage. Bod 8 se netýká veřejné distribuce
  ani propagace, hlášení je určeno podpoře.
- **Body 2 a 4 ověřeny místně.** Uživatel může odeslat jen text. Volitelný
  snímek se nahrává až po potvrzení textu. Koncept zůstává v otevřeném
  formuláři. [Test odeslání](../../test/bug_report_submission_test.dart)
  rozlišuje i ztracené potvrzení. [Texty formuláře](../../lib/l10n/bug_report_text.dart)
  rozlišují konec přístupu a následující odstranění.
- **Body 5 a 7 ověřeny místně.** [Pravidla](../../tools/rules/storage.rules.test.mjs),
  [serverová fronta](../../functions/bug_reports.integration.test.js)
  a [klient](../../test/bug_report_inbox_test.dart) kontrolují příjemce,
  chybějící vazbu a konec přístupu nejpozději 60 dní od vzniku hlášení.
  [Údržba](../../functions/bug_report_cleanup.integration.test.js) ověřila
  výmaz i pro aktivní účet, pokračování po chybě a samostatné soubory.
  Délku prodlení v provozu zatím neznáme.
- **Body 5, 7 a 9 zůstávají otevřené pro vydání.** Správce před zapnutím
  prověří historické odkazy a případný dřívější přístup, počet dotčených
  kopií, exporty, logy a návrat ze zálohy. V DEV doloží zamítnutí čtení,
  dobu do skutečného odstranění a opakování po chybě. Provozovatel
  s právníkem posoudí případný incident, soulad sdělení o lhůtě s měřením
  a dostupnost postupu pro práva osob i po ztrátě účtu. Právní verze
  a hranice 60 dní zůstávají beze změny.

**31. 12. 2026 · ČR a EU · body 2, 5, 6, 7 a 9.**
[Čtecí inventura DEV](../operations/FIREBASE_STORAGE_SETUP.md#bug-report-dev-activation)
nezjistila žádné hlášení ani soubor včetně předchozích verzí. V dané
oblasti nebyla vidět žádná záloha Firestore, plán zálohování ani dostupná
operace exportu. Obnova k bodu v čase byla vypnutá. Tyto kontroly nedokládají
historii přístupů, odkazů, dřívějších exportů ani kopií mimo projekt.
Úložiště obrázků zůstává v USA, čtení přes server v Německu jeho umístění
nemění. Provozovatel musí s právníkem ověřit záruky předání. Správce před
vydáním ověří oprávnění a životní cyklus pouze na syntetických datech.
Změna neuzavírá postup pro žádosti subjektů údajů.

**Kontrola vydání 31. 12. 2026 · ČR a EU · body 2, 4, 5, 6, 7 a 9.**
[V DEV ze zdroje `0324871`](../operations/FIREBASE_STORAGE_SETUP.md#bug-report-dev-result)
odpovídají vydané služby, pravidla a klient ověřeným souborům. Požadavek
bez přihlášení a App Check skončil 401. Tři běhy na prázdné frontě
proběhly bez výmazu. Pro měření prodlení i ověření obou úrovní přístupu
v prohlížeči zbývá jedno syntetické hlášení a dva testovací soubory.
Příjemci, lhůty, umístění a účel se nezměnily. Pro veřejné spuštění
zůstává otevřené právní posouzení předání i postup vyřizování žádostí.

## 2. Právní požadavky pro českého provozovatele

### GDPR a soukromí uživatele

Výchozí rámec tvoří [GDPR](https://eur-lex.europa.eu/eli/reg/2016/679/oj?locale=cs) a [český zákon č. 110/2019 Sb. podle ÚOOÚ](https://uoou.gov.cz/verejnost/zakladni-prirucka-k-ochrane-udaju). Česká s.r.o. bude typicky správcem účtů a provozu. Ověřit právní vztah ke každému poskytovateli a nakládání Business uživatele s údaji jiných lidí. Osobní údaje mohou obsahovat i kontakty zaměstnanců firmy, údaje OSVČ a samotné příspěvky.

**Pracovní mapa účelů.** Pro každý účel před zahájením vybrat a doložit skutečný titul, rozsah, příjemce i konec uložení. Nepřidávat souhlas jako záložní titul pro případ, že jiný neobstojí.

| Účel | Kandidát dle čl. 6 odst. 1 | Podmínka |
|---|---|---|
| Registrace, přihlášení, vyžádaný profil, zveřejnění a doručení odpovědi | b – smlouva nebo požadované předsmluvní kroky | Jen objektivně nutné operace. U zástupce s.r.o. posoudit zvlášť, kdo je smluvní stranou. |
| Vyhledání okolí a zveřejnění polohy | b pro nezbytnou část výslovně vyžádané místní služby. U oddělené volitelné funkce posoudit a – souhlas. | Doložit potřebnou přesnost, rozlišit polohu čtenáře a autora. Povolení zařízení samo právní titul neurčuje. Vyhodnotit možnosti menší přesnosti, zejména u mladistvých. |
| Zabezpečení, obrana proti zneužití, omezené provozní logy, právní nároky | f – oprávněný zájem | Ke každému účelu zaznamenat zájem, nezbytnost, šetrnější varianty, očekávání dotčených osob, dopad na děti a vyřízení námitky. |
| Bezpečnostní kopie soukromých zpráv a propojování kontaktů | Samostatné posouzení nezbytnosti, případně f. Dosud neuzavřeno. | Pouhá možnost budoucí žádosti policie plošné ukládání neodůvodňuje. Pokud nezbytnost nevychází, navrhnout omezení před vydáním. |
| Vyřízení práv, právně závazných příkazů a použitelných povinností DSA | c – právní povinnost | Uvést předpis, konkrétní povinnost, příslušnost, rozsah údajů a termín. Interní pravidlo komunity samo o sobě takovou povinnost nevytváří. |
| Volitelná analytika či marketing v budoucnu | Posoudit samostatný souhlas a pravidla zařízení | Předem vypnuté. Souhlas musí být svobodný, konkrétní, doložitelný a stejně snadno odvolatelný. |

1. **Okamžik informování.** Čl. 12–14 vyžadují srozumitelně sdělit správce a kontakt, případného pověřence, účely a tituly, oprávněné zájmy, příjemce, předávání a záruky, lhůty, práva, stížnost, povinná pole a následky neposkytnutí, případně relevantní automatizované rozhodování. U přímého sběru už při získání. U dat od někoho jiného doplnit kategorie a zdroj, řešit nejdéle do měsíce a případně dříve při prvním kontaktu či zpřístupnění, ledaže platí doložená výjimka. Prověřit zejména nahlášené osoby, Business kontakty a zmínky o třetích osobách.
2. **Citlivé situace.** Poloha může prozradit domov, školu, návštěvu lékaře nebo vyznání. Prověřit čl. 9 a 10 pro konkrétní obsah, důkazy a hlášení. Běžný interní postih sám nedokládá trestný čin. Nevyžadovat ve formulářích podrobnosti navíc. U soukromých odpovědí posoudit důvěrnost komunikace a význam výjimky pro čistě doplňkovou funkci dle [čl. 2 bodu 5 evropského kodexu elektronických komunikací](https://eur-lex.europa.eu/eli/dir/2018/1972/oj/eng).
3. **Prokazatelnost a ochrana od návrhu.** Podle čl. 5, 24–25 a 28–32 vést přehled činností, přístupů, smluv, výmazů a kontrol. U pravidelného zpracování nelze vycházet jen z méně než 250 zaměstnanců. Pro kombinaci polohy, mladistvých, sledování interakcí a propojitelného archivu doporučuji dokončit [posouzení vlivu podle ÚOOÚ](https://uoou.gov.cz/profesional/metodiky-a-doporuceni-pro-spravce/posouzeni-vlivu-na-ochranu-osobnich-udaju) před spuštěním. Při pravděpodobném vysokém riziku je povinné. Při neodstraněném vysokém riziku předchozí konzultace dle čl. 36. Potřebu pověřence dle čl. 37 hodnotit mj. podle rozsahu pravidelného systematického monitorování v hlavní činnosti.
4. **Děti.** Současné pravidlo 16+ ponechat jako pracovní hranici. Prohlášení samo nezajišťuje ochranu. Osoby 16–17 let jsou stále nezletilé. Připravit krátkou verzi pravidel, posoudit dohledatelnost, výchozí veřejnost, možnost oslovení neznámou osobou, blokování a přesnost polohy. Ověření věku má být přiměřené riziku a minimalizovat sběr dokladů. Vodítkem jsou [pokyny Evropské komise](https://digital-strategy.ec.europa.eu/en/library/commission-publishes-guidelines-protection-minors).

### Zařízení, dodavatelé a předávání

- [Čl. 5 odst. 3 ePrivacy](https://eur-lex.europa.eu/eli/dir/2002/58/2009-12-19/eng) a [ÚOOÚ k § 89 odst. 3 zákona č. 127/2005 Sb.](https://uoou.gov.cz/verejnost/qa-otazky-a-odpovedi/cookies) se týkají i obdobného čtení a ukládání v zařízení. Sepsat klíč, účel, trvání, přístup a nutnost pro službu výslovně vyžádanou člověkem. Zahrnout přihlášení, [jazyk](../../lib/app_locale.dart), IndexedDB přečtení, [rozpracovaná loga](../../lib/indexed_business_logo_store.dart), [rekord hry](../../lib/flight_score_store_web.dart) a cizí SDK. Odlišit [paměťovou cache](../../lib/feed_body_cache.dart) od trvalých záznamů.
- [Přednačtení pro Auth](../operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#enforcement-local-jan1) spouští přípravu při otevření přihlášení nebo nové Business žádosti. Před živou zkouškou informovat testera předem. Pro právní revizi porovnat síť a úložiště obou profilů i při zavření formuláře bez odeslání. Místní simulace používá syntetické údaje a neověří skutečné chování Googlu.
- [Start webu](../../lib/main.dart) při dostupném klíči aktivuje App Check přes reCAPTCHA Enterprise. To je jiná cesta než ověřování přímo v Auth. [Google uvádí bezpečnostní cookie](https://docs.cloud.google.com/recaptcha/docs/faq). Na čistém profilu změřit skutečné požadavky před registrací, po odmítnutí a po odhlášení. U plně nezbytných operací jasně informovat. Ostatní spouštět až po příslušné volbě se stejně snadným odmítnutím a odvoláním. Přítomnost Firebase sama o sobě otázku lišty nerozhoduje.
- [Firebase uvádí pro Authentication zpracování pouze v USA](https://firebase.google.com/support/privacy). Evropský region databáze nezaručí zpracování celé aplikace v EHP. Pro Auth, Firestore, Functions, Hosting, Storage, App Check, logy, e-maily a podporu evidovat smluvní subjekty, roli, další zpracovatele, umístění i přístupy ze třetích zemí. Ověřit smlouvy podle čl. 28 a nástroj dle čl. 44 a násl. U rozhodnutí o odpovídající ochraně ověřit aktuální působnost na příjemce a službu, u standardních doložek také posouzení předání a doplňková opatření.
- Obě integrační cesty používají `api.geoapify.com`. [Geoapify popisuje zvlášť variantu pro EU](https://www.geoapify.com/maps-geocoding-routing-apis-gdpr-compliant-application/). Ověřit smlouvu, protokolování adres a souřadnic, licenční podmínky ukládání výsledků a dostupnost EU varianty. Případnou změnu endpointu vyhodnotit samostatně.
- Pokud firemní adresy přeposílají poštu přes Cloudflare do společné schránky, zahrnout obě služby. Ověřit vlastníka schránky, zastupitelnost, vícefaktorové přihlášení, přístup jen podle agendy a lhůty. Citlivé exporty neposílat jako běžnou přílohu.

<a id="entry-storage-dec28"></a>

#### Měření před přihlášením v DEV dne 28. 12. 2026

Na [webu 4006858](../operations/WEB_ENVIRONMENTS.md#app-feedback-dev)
proběhly tři starty v nových izolovaných profilech Chromu a ve dvou z nich
také jedno obnovení. Každé pozorování trvalo 12,5 sekundy, bez vstupu
do formuláře, přihlášení či povolení polohy. Měření zachytilo domény
a druhy požadavků hlavní stránky, počty a typy položek úložiště.
Hodnoty položek, obsah požadavků a přihlašovací údaje se neukládaly.

| Pozorování | Výsledek |
|---|---|
| Každé z pěti načtení | 10 čtení z `shoutout-dev-46c81.web.app`, 9 z `www.gstatic.com`, 2 z `fonts.gstatic.com` a 2 z `www.google.com`. Bez zachycené výjimky stránky. |
| První start | Navíc jeden POST na `csp.withgoogle.com` a jedna nedokončená síťová operace. Jejich souvislost ani příčina nebyly prokázány. Při dalších načteních se neopakovaly. |
| Úložiště webu po načtení | 2 položky localStorage, 6 v sessionStorage a 3 databáze IndexedDB (`firebase-app-check-database`, `firebase-heartbeat-database`, `firebaseLocalStorageDb`). Cache Storage bez záznamu. Názvy šesti položek relace odpovídaly FlutterFire. |

Místní souhrny jsou v `build/session-dev-5b49455/entry-storage*.json`.
Pozorování nezahrnovalo úplný síťový provoz všech rámců, obsah databází,
cookies ani interní přenosy dodavatelů. Z počtu databází nelze odvodit,
zda obsahují identifikátory. Zbývá ověřit účel a dobu jednotlivých zápisů,
odmítnutí, odhlášení, výmaz a návrat po restartu. Doložit také skutečné
chování při otevření [stránky e-mailového odkazu](../../web/auth-action.html).

<a id="auth-storage-jan2"></a>

#### Registrace, přihlášení a smazání · místní Chrome 2. 1. 2027

[Scénáře prohlížeče](../../tools/registration_web_suite.js) a
[kontrola přenosů](../../tools/run_registration_web_tests.mjs) rozšiřují
měření o 14 kroků ve stejném izolovaném profilu Chromu. Každý krok
otevřel novou kartu stejného původu. S `REGISTRATION_SDK_OFFLINE=1`
prošlo všech 66 scénářů SDK 12.19.0. Odpovědi sítě jsou simulované,
počet živých požadavků Auth a vyhodnocení reCAPTCHA byl nulový.

| Akce | Simulovaná komunikace Auth | Záznam relace Auth v IndexedDB po akci |
|---|---|---:|
| První otevření, odmítnutá registrace | Bez volání, poté jeden pokus o registraci | 0 |
| Osobní i Business registrace | Registrace, načtení účtu, žádost o ověřovací kód | 1 |
| Další karta s relací, odhlášení a otevření po odhlášení | Načtení účtu při obnovení relace, po odhlášení bez dalšího načtení | 1 → 0 → 0 |
| Žádost o reset, přihlášení | Žádost o kód, poté přihlášení a načtení účtu | 0 → 1 |
| Odmítnuté smazání | Obnova relace, opětovné ověření a odmítnutý výmaz | 1 |
| Smazání osobního účtu nebo zrušení Business, další karta | Obnova relace, opětovné ověření a výmaz, další karta bez obnovení relace | 0 → 0 |

Po operacích zůstává po jednom technickém záznamu App Check a Firebase
heartbeat i po odhlášení nebo smazání. Při prvním otevření vzniká heartbeat
asynchronně. V dalších sledovaných databázích, localStorage, sessionStorage,
úložišti Cache Storage a cookies viditelných pro JavaScript vyšly nulové
počty. Test eviduje počty a pořadí operací, do výstupu nezapisuje hodnoty
tokenů. Nepokrývá cookies mimo dosah JavaScriptu, celý Flutter web,
Firestore, restart prohlížeče ani serverové odstranění účtu.

Pro body 2, 4, 5, 7 a 9 [kontrolního seznamu](#development-checklist)
zbývá ověřit skutečné příjemce, nutnost, obsah a životnost technických
záznamů, informování před přenosem a chování při změně uživatele na
výsledném webu. S právníkem posoudit nezbytnost ukládání a právní základ
jednotlivých operací. Tato změna nepřidává nový přenos z aplikace.

<a id="action-storage-jan1"></a>

#### Vlastní e-mailové odkazy · místní měření 1. 1. 2027

[Místní oprava](../operations/REGISTRATION_AUTH_COMPATIBILITY_2026-12-17.md#action-local-jan1)
se týká českého provozovatele a dosavadního webu pro EU. Body 2, 4, 5 a 9
kontrolního seznamu jsou ověřené místně v rozsahu níže. Změna nepřidává
nového příjemce, účel, přístup, trh ani lhůtu. Volba jazyka se neukládá.
Neúplný odkaz už nespustí ani stažení tří modulů Firebase.

V izolovaném Chromu jsme u každého případu porovnali první načtení a jedno
obnovení na stejném místním původu. SDK 12.19.0 bylo skutečné, odpovědi
služeb simulované. Počty řádků v IndexedDB byly při obou měřeních stejné.

| Případ | App Check | Firebase heartbeat | Volání Auth |
|---|---:|---:|---:|
| Chybí kód odkazu, výpadek konfigurace nebo výpadek modulů, měřeno samostatně | bez databáze | bez databáze | 0 |
| Nedostupné ověření reCAPTCHA | 0 | 1 | 0 |
| Server odmítl vypršený odkaz | 1 | 1 | 1 při každém načtení |

V posledním případě při obnovení neproběhla další výměna tokenu App Check.
V žádném z pěti případů jsme nezjistili položky v localStorage, sessionStorage
ani Cache Storage nebo cookies dostupné přes `document.cookie`. Měřily se
počty bez čtení hodnot. Nelze z nich vyvodit dobu uchování ani chování
skutečných služeb a jejich cookies. Před vydáním vývoj ověří přenosy
na cílové doméně a provozovatel s právníkem posoudí nezbytnost zápisů
a informování uživatele. [Průchod přes Firebase v DEV](../operations/WEB_REGRESSION_2026-12-13.md#reset-expiry-dec29)
probíhal na jiné stránce.

**Další kopie podle kódu.** Tyto cesty se spouštějí při používání funkcí.
Tabulka uvádí chování klienta a neprokazuje, že už při přihlášení vznikly
všechny uvedené záznamy.

| Funkce | Obsah a doba podle implementace |
|---|---|
| [Jazyk](../../lib/app_locale.dart) a [rekord hry](../../lib/flight_score_store_web.dart) | Volba zařízení `shoutout.language` a nejvyšší skóre `shout_flight_best_score` nemají v těchto úložištích aplikační lhůtu. |
| [Přečtení](../../lib/read_state_store.dart) | Projekt, UID, ID a otisk obsahu, časy a stav synchronizace. Hranice platnosti je sedm dní po expiraci Shoutu. Při [nastavení sledování](../../lib/read_tracking_controller.dart) klient zahajuje údržbu starších databází. [Výmaz](../../lib/indexed_read_state_store.dart) vyčistí záznamy a frontu a ponechá příznak `erased` v databázi příslušného účtu. |
| [Nedokončená změna loga](../../lib/business_logo_gateway.dart) | Klíč požadavku, PNG, avatar a expirace po sedmi dnech. Úklid při změně nebo obnovení operace, po úspěchu odstranění požadavku. [Výmaz](../../lib/indexed_business_logo_store.dart) ponechá příznak `erased` pod UID. |

U obou příznaků ověřit nutnou dobu ochrany před pozdním zápisem a postup
pro zařízení, na které se uživatel už nevrátí. Pro [otevřený moderační
podklad po odebrání role](../operations/WEB_REGRESSION_2026-12-13.md#role-revocation-dec28)
je doložen problém se zobrazením, [místní ověření opravy a dva starší zdroje](../operations/WEB_REGRESSION_2026-12-13.md#role-fix-dec29)
i [vydání opravy v DEV](../operations/WEB_ENVIRONMENTS.md#staff-access-dev).
Skutečný dřívější dopad na konkrétní účty z těchto dokladů nelze určit.

### DSA, hlášení a moderace

Veřejná síť s uživatelským obsahem bude při hospodářské povaze služby pravděpodobně hostingem a online platformou podle [nařízení 2022/2065](https://eur-lex.europa.eu/eli/reg/2022/2065/oj/eng/pdf), viz také [průvodce ČTÚ](https://digimajak.ctu.gov.cz/wp-content/uploads/2026/08/pruvodce_pro_poskytovatele.pdf). Registrace otevřená komukoli ani omezení vzdáleností samy nevylučují potenciálně neomezené publikum. Individuální odpověď dvěma konkrétním účastníkům posoudit odděleně. Závěr ověřit i u bezplatného MVP s firemní propagací.

**Společná část a hosting, pokud klasifikace platí, včetně malého provozovatele**

- Čl. 6, 8–12 a 14. Zveřejnit elektronický kontakt orgánů a jazyky komunikace, snadný kontakt uživatelů s lidskou možností, popis moderace, nástrojů, algoritmů, omezení a změn pravidel. Vytvořit postup pro příkazy. Po získání relevantní znalosti jednat bez prodlení podle podmínek odpovědnostní výjimky. DSA neukládá obecné sledování všeho obsahu.
- Čl. 16. [Dnešní hlášení](../../functions/create_content_report.js) vyžaduje způsobilý účet. Doplnit snadno dostupné elektronické oznámení nezákonného obsahu i bez registrace. Umožnit přesné určení položky, vysvětlení nezákonnosti, jméno a e-mail s výjimkou podle odst. 2 písm. c pro vymezené trestné činy vůči dětem a prohlášení o dobré víře, správnosti a úplnosti. Nevyžadovat zaslání nezákonných snímků. Při dostupném kontaktu bez zbytečného odkladu potvrdit příjem, sdělit výsledek, možnosti nápravy a případnou automatizaci.
- Čl. 17. Při omezení kvůli nezákonnosti či nesouladu s pravidly poskytnout dotčenému při známém elektronickém kontaktu konkrétní důvod nejpozději v okamžiku zásahu. Uvést opatření, dobu a území, skutkový základ, podnět či vlastní zjištění, automatizaci, právní či smluvní důvod a dostupnou nápravu. Totožnost oznamovatele uvést jen při striktní nezbytnosti. Rozlišit výjimky pro klamavý komerční obsah šířený ve velkém a příkazy podle čl. 9. [Odstranění veřejného obsahu](../../functions/remove_reported_public_content.js) i [soukromé odpovědi](../../functions/remove_reported_private_reply.js) dnes mají interní záznam, který sám doručení takového vysvětlení nedokládá.
- Čl. 18. Při podezření vymezeném tímto článkem na trestný čin ohrožující život či bezpečnost osob neprodleně uvědomit příslušné orgány. Zajistit pohotovost, bezpečnou eskalaci a záznam předání. Oddělit [hlášení účtů](../../lib/limited_writes.dart) od [fronty obsahu](../../functions/moderation_queue.js) a určit, kdo vyřizuje obě.
- U žádostí policie ověřit autenticitu, příslušnost, právní základ, rozsah a čas. Omezit výstup na potřebná data, zaznamenat schválení a předání zabezpečeným kanálem. Pro konkrétní příkaz k uchování oddělit výjimečný režim od běžného úklidu. Při přeshraniční nabídce prověřit [evropské elektronické důkazy](https://eur-lex.europa.eu/EN/legal-content/summary/electronic-evidence-in-criminal-proceedings.html) včetně určeného místa pro příkazy. Pro specifické příkazy k teroristickému obsahu zohlednit [nařízení 2021/784, čl. 3](https://eur-lex.europa.eu/eli/reg/2021/784/oj/eng) a zvláštní hodinovou lhůtu.

**Podle velikosti a funkce.** Doložit počet pracovníků, obrat, rozvahu i propojené a partnerské podniky dle [doporučení 2003/361/ES](https://eur-lex.europa.eu/eli/reco/2003/361/oj/eng). Pro malý podnik jde obecně o méně než 50 pracovníků a obrat nebo bilanční sumu nejvýše 10 mil. EUR. Zohlednit pravidla změny velikosti. U mikro a malých podniků posoudit výjimku čl. 15 odst. 2 a čl. 19 z oddílu 3 s ponecháním čl. 24 odst. 3. Výjimka nepokrývá čl. 16–18. Evidovat datum přezkumu při růstu.

Bez výjimky doplnit příslušné povinnosti čl. 20–28, včetně bezplatných stížností nejméně šest měsíců od informování o rozhodnutí, lidského dohledu, mimosoudního řešení, důvěryhodných oznamovatelů, transparentnosti, reklam, řazení a ochrany nezletilých. Šestiměsíční možnost stížnosti může přesáhnout dostupnost obsahu. Navrhnout minimální záznam rozhodnutí a postup přezkumu, bez plošného prodloužení archivu. I při výjimce doporučuji lidské přezkoumání přes podporu.

### Česká s.r.o., uživatelé a podnikatelé

- **Identifikace.** Podle [občanského zákoníku, zejména § 435](https://e-sbirka.gov.cz/sb/2012/89) a [čl. 5–6 směrnice o elektronickém obchodu](https://eur-lex.europa.eu/legal-content/EN/TXT/PDF/?uri=CELEX%3A02000L0031-20240217) zveřejnit snadno a trvale obchodní firmu, sídlo, IČO, rejstříkový soud, oddíl a vložku, případné DIČ, funkční rychlé přímé spojení a další vyžadované kontakty. U obchodních sdělení jasně rozlišit jejich povahu a zadavatele.
- **Spotřebitelé.** Bezplatnost sama nevylučuje práva z digitální služby, zejména pokud osobní údaje slouží i jiným účelům než samotnému poskytování služby nebo splnění zákona. Posoudit [čl. 3 směrnice 2019/770](https://eur-lex.europa.eu/legal-content/en/ALL/?uri=CELEX%3A32019L0770), § 2389a a násl. občanského zákoníku a [pokyny ČOI](https://coi.gov.cz/faq/smlouvy-o-poskytovani-digitalniho-obsahu-ci-sluzby/). Stanovit okamžik uzavření smlouvy. Předem sdělit podstatné funkce, kompatibilitu, dobu a ukončení, změny, reklamace, práva z vad, zákonné možnosti odstoupení, kontakt a příslušné mimosoudní řešení. Zajistit uchovatelné potvrzení. Nevylučovat paušálně odpovědnost. Oddělit reklamaci služby od moderační stížnosti a GDPR žádosti.
- **Změna od 1. ledna 2027.** Pokud u online smlouvy existuje právo spotřebitele odstoupit, prověřit novou [funkci odstoupení podle ČOI](https://coi.gov.cz/tlacitko-usnadni-odstoupeni-od-smlouvy/). Samotné smazání profilu nedokládá splnění této povinnosti. Ze starších vzorů nepřebírat [zrušené evropské ODR](https://eur-lex.europa.eu/legal-content/cs/ALL/?uri=oj%3AL_202403228).
- **Business.** Zvlášť vymezit oprávnění zástupce, ověření, duplicitu, opravy, pozastavení, pobočky a pravidla propagace. Vyhodnotit, zda služba umožňuje zahájit přímé obchody se spotřebiteli i mimo aplikaci podle [P2B 2019/1150](https://eur-lex.europa.eu/eli/reg/2019/1150/oj/eng). Pokud ano, řešit pravidla změn, důvody omezení, přístup k datům a řazení. [Komise navrhla zrušení](https://digital-strategy.ec.europa.eu/en/policies/platform-business-trading-practices), ověřit účinnost při spuštění. Pro DSA čl. 29–32 samostatně zkoumat možnost uzavření distanční smlouvy s obchodníkem a velikostní výjimku. U spotřebitelského elektronického obchodu ověřit i [přístupnost dle zákona č. 424/2023 Sb.](https://coi.gov.cz/pro-podnikatele/pristupnost-vyrobku-a-sluzeb-pro-podnikatele/) včetně výjimky pro služby mikropodniků.
- **Práva k obsahu.** Sjednat nevýhradní licenci jen pro popsané užití včetně loga. Zajistit kanál pro porušení práv a možnost vysvětlení. Posoudit rozsah a účel zpřístupňování chráněných děl podle [čl. 2 bodu 6 a čl. 17 směrnice 2019/790](https://eur-lex.europa.eu/legal-content/EN/ALL/?uri=CELEX%3A32019L0790). Marketingové užití mimo službu ani trvalý převod práv do návrhu nezařazovat.
- **Kontrola účinnosti.** [Podpis českého zákona o digitální ekonomice 21. 12. 2026](https://www.hrad.cz/cs/pro-media/tiskove-zpravy/aktualni-tiskove-zpravy/prezident-republiky-podepsal-zakony-19765) je doložený. Před spuštěním prověřit vyhlášení, účinnost konkrétních částí, orgány, kontakty a přechodná ustanovení v [e-Sbírce](https://www.e-sbirka.cz/). DSA jako nařízení má vlastní přímou použitelnost.

## 3. Rozšiřování do Evropy

**Rozsah rešerše.** ČR a vybrané evropské trhy pro rozhodnutí o návrhu. Nejde o schválení vstupu do každého státu. Jazyk rozhraní neurčuje rozhodné právo ani sídlo uživatele. U každé zamýšlené země zdokumentovat cílení služby, povinná pravidla a výjimky země původu. Volba českého práva nemůže v případech podle [čl. 6 Řím I](https://eur-lex.europa.eu/legal-content/EN/ALL/?uri=celex%3A32008R0593) připravit spotřebitele o kogentní ochranu jeho obvyklého bydliště.

Uvedený věk platí pro samostatný souhlas dítěte podle čl. 8 GDPR při přímé nabídce služby informační společnosti založené na souhlasu. **Způsobilost uzavřít smlouvu, přístup na sociální síť a produktové minimum 16 let jsou samostatné otázky.** Nižší hranice v tabulce automaticky neotevírá ShoutOut mladším.

| Trh | Věk a zdroj | Co prověřit před cílením |
|---|---|---|
| Česko | 15 – [ÚOOÚ, § 7](https://uoou.gov.cz/verejnost/zakladni-prirucka-k-ochrane-udaju) | České spotřebitelské informace, identifikace, bezpečnost mladistvých, působnost ČTÚ, ČOI a ÚOOÚ. |
| Slovensko | 16 – [§ 15 zákona 18/2018](https://www.slov-lex.sk/ezbierky-fe/pravne-predpisy/SK/ZZ/2018/18/20260818) | Slovenský text, místní práva spotřebitele a možnosti nápravy. |
| Polsko | 16 – [UODO](https://www.uodo.gov.pl/pl/493/2261) | Polské podmínky, reklamace a obsah věkového poučení. |
| Německo | 16 – [LfDI Rheinland-Pfalz](https://www.datenschutz.rlp.de/themen/vereine) | Působnost [§ 5 DDG](https://www.gesetze-im-internet.de/ddg/__5.html) a [§ 25 TDDDG](https://www.gesetze-im-internet.de/ttdsg/__25.html), ochrana mladistvých. |
| Rakousko | 14 – [§ 4 odst. 4 DSG](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Artikel=2&FassungVom=2026-09-27&Gesetzesnummer=10001597&Paragraf=4) | Ověřit i [vývoj omezení sociálních sítí](https://www.parlament.gv.at/fachinfos/rlw/rechtsmonitorings/Aenderung-des-Audiovisuelle-Mediendienste-Gesetzes-ua.-ME). |
| Francie | 15 – [CNIL](https://www.cnil.fr/fr/recommandation-4-rechercher-le-consentement-dun-parent-pour-les-mineurs-de-moins-de-15-ans) | Francouzské poučení, podmínky práce s údaji dětí a [návrh z 17. 12. 2026](https://www.vie-publique.fr/loi/305805-projet-de-loi-encadrant-lacces-des-mineurs-aux-reseaux-sociaux). |
| Itálie | 14 – [Garante](https://www.garanteprivacy.it/temi/minori) | Věková kontrola, jednoduché vysvětlení, postup při kyberšikaně. |
| Španělsko | 14 – [AEPD](https://www.aepd.es/preguntas-frecuentes/10-menores-y-educacion/FAQ-1002-se-puede-recabar-y-tratar-datos-personales-de-menores) | Znovu ověřit věk a ochranu dětí, doplnit chybějící jazykovou podporu před cílením. |

[EU KIDS Act](https://digital-strategy.ec.europa.eu/en/faqs/kids-act-explained) posuzovat podle stavu legislativního procesu. Návrhy na další ověřování věku nepovažovat za účinnou všeobecnou povinnost. Před každou další zemí doplnit její konkrétní pravidla pro děti, zařízení, spotřebitele, místní jazyk a příslušné kontakty. Zaznamenat zdroj, datum, odpovědnou osobu a rozhodnutí o spuštění.

- **Další země EHP** – [GDPR je začleněno do EHP](https://www.efta.int/media-resources/news/general-data-protection-regulation-incorporated-eea-agreement). U DSA a dalších předpisů ověřit samostatně začlenění a účinnost.
- **Spojené království** – samostatný rozbor UK GDPR, PECR, případného zástupce a působnosti Online Safety Act. [Ofcom](https://www.ofcom.org.uk/online-safety/protecting-children/protection-of-children-duties-under-the-online-safety-act) řeší i přístup dětí a posouzení rizik. Ověřit vazbu na UK i při dostupnosti bez kampaně.
- **Švýcarsko** – samostatný FADP včetně [podmínek místního zástupce](https://www.edoeb.admin.ch/en/representatives-in-accordance-with-article-14-fadp). U ostatních zemí mimo EHP doplnit místní rámec před růstem. Česká verze sama k jejich schválení nestačí.

<a id="vzory"></a>

## 4. Internetové vzory a jejich použitelnost

**Doporučená kombinace.** Základ informování podle ÚOOÚ a CNIL, pro práci s uživatelským obsahem struktura Automattic, pravidla chování napsaná pro místní komunitu. Formulace níže jsou vlastní pracovní návrh. Texty cizích provozovatelů nebyly převzaty. K přímému převzetí, překladu nebo adaptaci konkrétních pasáží zaznamenat původní verzi, autora, potřebná oznámení, licenční odkaz a provedené změny.

| Zdroj | Co se hodí pro ShoutOut | Omezení |
|---|---|---|
| [ÚOOÚ – metodika a vzor informační povinnosti](https://uoou.gov.cz/profesional/metodiky-a-doporuceni-pro-spravce/metodika-k-plneni-informacni-povinnosti-a-k-souvisejicim-ujednanim-vuci-zakaznikum) | Česká osnova údajů o správci, jednotlivých účelech, právních důvodech a právech. | Použít jako seznam kontrolních otázek. Neřeší celý provoz sociální sítě ani DSA. |
| [CNIL – příklady informací při sběru](https://www.cnil.fr/fr/passer-laction/rgpd-exemples-de-mentions-dinformation) | Krátké vysvětlení u formuláře a druhá vrstva s podrobnostmi. | Přizpůsobit místu a údajům. U obou úřadů vycházíme z principů, bez předpokladu licence k převzetí celého znění. |
| [Automattic LegalMATTIC](https://github.com/Automattic/legalmattic) | Skutečné podmínky služby pro uživatelský obsah, soukromí, cookies a stížnosti. Nejbližší otevřený základ pro tuto službu. | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Při veřejném sdílení adaptace uvést původ, autora, licenci a změny. Adaptovaný text dát pod tutéž nebo kompatibilní licenci. Nepřevzít americké soudy, rozhodčí doložky, DMCA ani rozsah licence k obsahu bez kontroly. |
| [Basecamp / 37signals – zdrojové zásady](https://github.com/basecamp/policies) | Srozumitelné ukončení účtu, bezpečnost a postupy podpory. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), uvést autora, zdroj, licenci a změny. Repozitář už není udržovaný. [Současné stránky](https://37signals.com/policies/) prověřit zvlášť. |
| [Contributor Covenant 3.0](https://www.contributor-covenant.org/version/3/0/code_of_conduct/) | Příklady respektu, obtěžování a odstupňování reakcí moderace. | Organization for Ethical Source, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Jde o komunitní kodex. Nutno doplnit rizika polohy, komerčního obsahu, soukromých reakcí a nezletilých. |

Obě uvedené licence CC dovolují komerční užití při dodržení podmínek. Povinnost sdílet adaptaci u BY-SA se týká upraveného licencovaného díla. Použitím samostatného textu se automaticky nelicencuje celý kód aplikace. Při pouhé inspiraci vytvořit vlastní formulace i uspořádání. Cizí podmínky bez licence nekopírovat.

<a id="operator"></a>

## 5. Návrh české verze k připomínkám

Pracovní formulace pro cílový stav. **Nezveřejňovat, dokud není ověřeno odpovídající chování a doplněna všechna pole.** Předložit právníkovi společně s provozní mapou. Veřejné odkazy zpřístupnit i mimo přihlášení a bez povolení polohy. Každý dokument má vlastní název, verzi, jazyk, počátek platnosti, kontakt a možnost uložit si znění.

### Provozovatel a kontakty

<a id="contact-check-dec28"></a>

**Kontrola šablon 28. 12. 2026.** Z 20 textů podmínek a soukromí v deseti
jazycích obsahuje 18 vzorový kontakt `support@shoutout.app`. V
[překladech podmínek](../../lib/l10n/legal_translations.dart) je slovenský
kontakt rozdělen textem `Aplikácia` a ve vietnamštině chybí část před `@`.
Při doplnění ověřené adresy sjednotit [výchozí sady](../../lib/legal.dart),
[další jazyky](../../lib/l10n/legal_additional.dart) a
[Business registraci](../../lib/business_registration.dart). Ověřit zobrazení
všech 20 textů i doručení skutečné zprávy. Kontrola výskytů v kódu nepotvrzuje
funkčnost schránky. Provozní upozornění mají samostatný účel.

**Místní oprava 2. 1. 2027.** [Kontrola vykreslení](../../test/legal_contact_test.dart)
na šířce 320 pixelů potvrdila shodnou vzorovou adresu ve všech 20 textech
i v obou hláškách Business v deseti jazycích. Slovenská a vietnamská
varianta jsou opravené. [Generátor](../../tools/generate_transitional_translations.py)
chrání adresu před překladem včetně názvu uvnitř domény.
[Šest ověření](../../tools/test_generate_transitional_translations.py)
proběhlo bez sítě. Vzorová schránka zůstává nepotvrzená. Před vydáním
dosadit ověřený kontakt provozovatele a doložit skutečné doručení i odpověď.

> ShoutOut provozuje {obchodní firma s.r.o.}, se sídlem {adresa}, IČO {číslo}, zapsaná u {soud}, oddíl {oddíl}, vložka {číslo}. {DIČ, je-li relevantní.} Tato společnost je správcem údajů při používání ShoutOutu. Napiš nám na {ověřený e-mail} nebo využij {další kontakt}. Práva ke svým údajům můžeš uplatnit i bez přístupu k účtu.

- Z doložených pravidel přeposílání navrhuji `info@shoutout-app.eu` pro pomoc a žádosti o soukromí, `business@shoutout-app.eu` pro firmy a `institution@shoutout-app.eu` pro kontaktní místo orgánů. U posledního zvážit češtinu a angličtinu po ověření obsluhy. Oddělit přístup k citlivým případům. Samotné přeposílání nedokládá doručení, bezpečné odesílání ani zastupitelnost.
- Před zveřejněním otestovat příjem i odpověď z firemní adresy bez odhalení soukromé schránky, nefunkční adresu, zastoupení a evidenci případu. [Ověřený kanál upozornění v DEV](../operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#notification-delivery-jan1) ponechat pro vnitřní dohled. Nezřizovat další adresy bez rozhodnutí.

### Krátká informace u registrace a polohy

Návrh pro [připravenou změnu přesnosti](GEOGRAPHY_MVP_READINESS.md#nearby-dec29).
Původní audit výše popisuje dřívější zaokrouhlení na dvě místa.

> ShoutOut je od 16 let. K vytvoření účtu použijeme e-mail a přihlašovací údaje. Registraci chráníme před zneužitím. U firem ověřujeme také údaje o firmě a pobočce. Než začneš, přečti si Podmínky použití, Pravidla komunity a Jak nakládáme s údaji.

> Pro výběr příspěvků v okolí pošle aplikace serveru tvoji polohu. Bez ní okolní feed nezobrazíme. K přečtení podmínek ani ke kontaktování podpory polohu nepotřebujeme.

> Při zveřejnění osobního Shoutu uložíme souřadnice zaokrouhlené na tři desetinná místa. Lidé, kteří mohou Shout číst, mohou zjistit i toto místo. I když na kartě vidíš jen „V okolí“, poloha může prozradit, kde bydlíš. Neuváděj do textu přesnou adresu ani údaje o pohybu dalších lidí. U firemního Shoutu použijeme polohu vybrané pobočky.

> Při hledání adresy posíláme rozepsaný údaj službě Geoapify. Pokud působíš v celém městě, můžeš pro pobočku vybrat jen město.

V první vrstvě vždy zobrazit identitu správce a přímý odkaz na úplné informace. Vysvětlení pro přenosy při startu dát už na veřejnou vstupní stránku. Souhlas se smlouvou, věkové prohlášení a případné volitelné souhlasy vést odděleně. Zásady ochrany soukromí člověku předložit, potvrzení seznámení nesmí předstírat souhlas se všemi účely.

### Obsah, veřejnost a soukromí

> Práva ke svému obsahu si ponecháváš. Když ho vložíš, dovoluješ nám ho v rozsahu potřebném pro provoz ShoutOutu uložit, technicky upravit pro zobrazení a zobrazit určeným příjemcům. Toto oprávnění je nevýhradní a bezúplatné. Doby uchování a omezený přístup při řešení hlášení popisujeme v části Soukromí. Vkládej jen obsah, ke kterému máš potřebná práva.

> Přihlášení lidé mohou vidět veřejný Shout a veřejné komentáře. Běžný Shout je aktivní 48 hodin. Pokud ho smažeš dřív, veřejná dostupnost skončí dřív. Potom ho ještě sedm dní najdeš ve své historii jen ke čtení.

> Při vložení Shoutu, komentáře nebo soukromé odpovědi vytváříme neveřejnou kopii. Po sedmidenní historii ji pro {konkrétní doložený účel} uchováváme dalších 60 dní. Další hlášení tuto dobu neprodlužuje. Dřívější závazný termín pro smazání údajů účtu má přednost.

> Soukromou odpověď vidí v konverzaci jen její účastníci. Při konkrétním hlášení může příslušný moderátor posoudit nahlášenou odpověď. Administrátor a vlastník mohou pro {doložený účel} podle přesného ověřeného kontaktu dohledat dosud uchované účty a jejich veřejný obsah. Toto dohledání zaznamenáváme a neumožňuje procházet soukromé konverzace.

Před použitím ověřit jednotlivé druhy odstranění, oprávnění k historii a právní důvod archivace. Detailní informace musí ukázat i lhůty mimo obsah, postup při výmazu účtu, kategorie příjemců, přenos do USA, získání kopie záruk, námitky a stížnost u dozorového úřadu. Zákaz prodávání údajů či absenci analytiky uvést jen ve skutečně podloženém rozsahu.

### Business, řazení a komunita

> Business účet je v této verzi bezplatný. Za firmu zveřejňuješ příspěvky z vybrané pobočky. Při ručním zpřístupnění prémia můžeš zvolit tři až sedm dní a samostatně propagaci ve feedu a karuselu. Firma může mít současně dva propagované Shouty napříč pobočkami. Pouhé prodloužení místo neobsadí.

> Nabídku ovlivňuje zvolená vzdálenost, kategorie a řazení. Záleží také na přečtení, hodnocení a sledování. Propagované Shouty označujeme a zobrazujeme nejvýše do 20 km, případně do tvého menšího limitu. Silně záporně hodnocený obsah se může posunout níž nebo se zobrazit sbalený.

V nápovědě popsat relativní význam parametrů pro každé řazení. Současné prahy jsou nejméně 10 hodnocení a 70 % negativních pro znevýhodnění v Top, nejméně 50 a 80 % pro sbalení Shoutu a nejméně 10 a 70 % pro sbalení cizího komentáře. Odlišit běžné řazení od zásahu za porušení pravidel. U propagace uvést firmu, důvod zobrazení a případného odlišného plátce, pokud bude relevantní.

> Nezveřejňuj cizí adresu, polohu ani soukromou komunikaci bez oprávnění. Nevyhrožuj, neobtěžuj, nevydávej se za jiného a nezneužívej okolí k pronásledování lidí. Zakazujeme podvody, nelegální nabídky, spam, explicitní sexuální obsah a zneužívání dětí. Obchodní nabídku označ pravdivě a nezastírej, za koho jednáš.

> Podezření na nezákonný obsah můžeš oznámit přes {veřejný formulář} i bez účtu. Uveď, kde se obsah nachází a proč ho považuješ za nezákonný. Pokud máš kontakt pro odpověď, dáme ti vědět, jak jsme věc posoudili a jak požádat o přezkum. Při bezprostředním nebezpečí v EU volej [112](https://digital-strategy.ec.europa.eu/cs/policies/112).

Doplnit přesná pravidla zakázaného obsahu, zásahů, přezkumu a ochrany obou stran. Zakázaný obsah může být jinak zákonný. Při rozhodnutí rozlišit právní předpis a článek komunitních pravidel. Pro každou právní verzi uchovat skutečné znění ve všech nabízených jazycích.

<a id="prava"></a>

## 6. Postup pro práva lidí a incidenty

Podklad tvoří [čl. 12–23 GDPR](https://eur-lex.europa.eu/eli/reg/2016/679/oj?locale=cs) a [pokyny EDPB k právu na přístup](https://www.edpb.europa.eu/system/files/documents/2023-04/edpb_guidelines_202201_data_subject_rights_access_v2_en.pdf). Pro MVP lze začít řízeným ručním vyřízením. Veřejný samoobslužný export není podmínkou tohoto návrhu.

1. **Příjem.** Pověřený pracovník podpory převezme žádost i bez účtu nebo ze zablokovaného profilu. Eviduje náhodné číslo, datum přijetí, druh práva, bezpečný kontakt, odpovědnou osobu, zástupce a termín. Uživatel nemusí znát číslo článku GDPR ani použít konkrétní formulář.
2. **Ověření.** Použít dostupné přihlášení či ověřený kanál. Při důvodných pochybnostech vyžádat jen přiměřený doplňující údaj. Nikdy heslo, kód, token ani plošně kopii dokladu. Shoda e-mailu se starším účtem sama neopravňuje k předání celé jeho historie. U zastoupení, dětí a převzatých adres posoudit oprávnění jednotlivě.
3. **Zjištění rozsahu.** Provozní pracovník zkontroluje účet, žádosti a jejich verze, kontaktní vazby, obsah včetně archivu, zprávy, reakce, přečtení, vztahy, loga a přílohy, upozornění, postihy, audit, podporu a relevantní dodavatele. Každý zdroj označí jako nalezený, už smazaný, nepoužitý nebo čekající na kontrolu. Oddělit jiné osoby a právem chráněné informace bez automatického zamítnutí celé žádosti.
4. **Vyřízení.** Přístup obsahuje údaje i povinné vysvětlení podle čl. 15. Přenositelnost podle čl. 20 je užší, pro automatizovaná data poskytnutá osobou při titulu smlouvy či souhlasu. Nabídnout vhodný strojově čitelný formát. U opravy, výmazu nebo omezení zkontrolovat indexy, kopie a příjemce dle čl. 19. U námitky řešit příslušný titul a převažující důvody. U výmazu posoudit důvody a konkrétní výjimky čl. 17. Běžných 60 dní není automatická čekací lhůta. Prověřit případná rozhodnutí spadající do čl. 22 a možnost lidského zásahu.
5. **Odpověď.** Bez zbytečného odkladu, nejpozději do **jednoho měsíce** od obdržení. Při složitosti nebo množství žádostí lze přidat až dva měsíce s informováním a důvody už v prvním měsíci. Standardně zdarma. U zjevně nedůvodných nebo nepřiměřených žádostí doložit výjimku. Nevyhovění vysvětlit a poučit o stížnosti u příslušného úřadu včetně [ÚOOÚ](https://uoou.gov.cz/) a možnosti soudu.
6. **Předání a uzavření.** Před odesláním citlivého výstupu provést druhou kontrolu rozsahu a příjemce. Použít časově omezené a ověřené předání, smazat pracovní export, uchovat jen odůvodněný záznam vyřízení podle schválené lhůty. U obnovy ze záloh znovu uplatnit výmazy a omezení.

<a id="rights-drill-jan2"></a>

### Pracovní postup pro jednotlivé žádosti · 2. 1. 2027

Pro českou s.r.o. a dosavadní web v EU použít výše uvedený postup pro
příjem, ověření, termíny a odpověď. Vycházet z [čl. 12 a 15–20 GDPR](https://eur-lex.europa.eu/legal-content/CS/TXT/?uri=CELEX%3A32016R0679)
a [pokynů k přístupu zveřejněných ÚOOÚ](https://uoou.gov.cz/media/zahranici/dokumenty/schvalene-pokyny/pokyny-2022-01-k-pravum-subjektu-udaju-pravo-na-pristup.pdf).
Jeden požadavek může obsahovat více práv. Založit jediný případ s odděleným
výsledkem pro každé z nich. Při pochybnosti o totožnosti, zastoupení firmy,
právech dalších osob nebo důvodu uchování věc předat odpovědné osobě
k individuálnímu posouzení. Nevydávat údaje podle pouhé shody adresy.

| Požadavek | Podklad k vyřízení | Co zkontroluje druhá osoba |
|---|---|---|
| Přístup včetně kopie | Vyhledat údaje konkrétního člověka u Auth, v profilu a jeho historii, ve veřejném i soukromém obsahu, hlášeních, rozhodnutích, podpoře, auditech a u příjemců. Vysvětlit účely, kategorie, zdroje, příjemce, dobu, práva, předání a případnou automatizaci. | Ověřit úplnost i čitelnost, projít citace, snímky a druhé účastníky. Posoudit redakci částí ohrožujících druhé, zvážit i možnost bezpečné částečné odpovědi. |
| Export pro přenositelnost | U každé položky zaznamenat původ, právní základ a automatizaci. Pro způsobilá data připravit JSON nebo CSV s popisem polí, časů a kódů. Posoudit přímé předání jinému správci, je-li technicky možné. | Porovnat počty a ověřit čitelnost souboru. Vynechat přístupové údaje a nepatřičná data třetích osob. O odvozených závěrech rozhodovat zvlášť při posouzení přístupu. |
| Oprava | Určit chybné pole, zdroj, nový údaj a případnou potřebu omezení během ověření. U firmy použít existující ověřený postup oprav. Rozlišit současný údaj a historický doklad. | Znovu přečíst profil, veřejnou projekci a příslušné vyhledávací a odvozené kopie. Prověřit příjemce i ochranu před návratem staré hodnoty. |
| Výmaz či omezení | Rozlišit zrušení přístupu, skrytí z aplikace, fyzický výmaz a odůvodněné omezené uchování. Zkontrolovat žádost, dokončení úloh, obsah obou účastníků, přílohy, odkazy, indexy, archiv, protokoly a zálohy. | U každé zbývající kopie uvést důvod, přístup, termín a odpovědnou osobu. Uplatnit změnu i při [obnově](../MVP_SERVER_PLAN.md#restore-erasure-jan2) a ověřit ji běžným účtem. |

**Záznam vyřízení.** Číslo případu, čas přijetí a lhůta, požadovaná práva,
způsob ověření bez hesel, rozsah hledání a případné mezery, přijatá opatření,
stav u příjemců, důvod výjimek, kontrolující osoba, doklad bezpečného
předání a odstranění pracovní kopie. Nepřikládat celý export do protokolu.
Po opravě, výmazu nebo omezení vyhodnotit povinnost informovat příjemce
a na žádost o nich informovat žadatele podle čl. 19.

**Před přijetím MVP-21** určit skutečný kontakt a pověřené osoby se
zástupem. S právníkem ověřit české výjimky pro konkrétní údaje, zacházení
s neveřejným archivem, ochranu oznamovatelů a délku evidence. Před dalším
trhem ověřit jeho odchylky. Doložit bezpečné předání i odstranění zkušebního
exportu a vyřízení žádosti bez přístupu k účtu. Postup zatím nepřidává
žádný formulář, roli, úložiště, skutečný export ani retenční lhůtu.

**Vzor první odpovědi.** Dne {datum} jsme přijali tvoji žádost pod číslem {číslo}. Vyřizuje ji {kontakt}. Nejpozději do {termín} ti odpovíme nebo vysvětlíme případné prodloužení. Heslo ani přihlašovací kódy nám neposílej.

<a id="diagnostics-jan2"></a>

### Diagnostika, nedokončený výmaz a obnova · 2. 1. 2027

Posouzení návrhu a místní kontroly podle [seznamu pro vývoj](#development-checklist)
pro českou s.r.o. a stávající web v EU. Podkladem jsou [čl. 5, 25 a 32–34 GDPR](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng)
a dosavadní rozbor výše. Rozsah nezahrnuje nové trhy ani změnu doby uchování.

- **Body 1, 2 a 4.** [Klient](../../lib/limited_writes.dart) a [kandidátní pravidla](../../firestore.rules)
  vylučují volný text z nových technických hlášení. Zůstává vazba na UID,
  čas a povolený kód. Jde dál o údaje spojitelné s účtem. Vlastní zprávy
  aplikace a obou plánovačů používají vymezené hodnoty. Diagnostika prohlížeče,
  provozní metadata poskytovatelů a starší kopie se tím nemění. Před vydáním
  porovnat s informací pro uživatele a provozem skutečného sestavení.
- **Body 5 a 7.** Místně ověřena ochrana při změně účtu, odmítnutí přímého
  čtení i rolím 5–6, omezení údajů v logu plánovačů a [obnova s odvolaným
  oprávněním](../MVP_SERVER_PLAN.md#restore-restart-jan2). Při nedokončeném
  výmazu použít [provozní postup](../operations/SETUP_AND_OPERATIONS.md#maintenance-incident-jan2).
  Původní lhůta trvá. Podpora rozliší skrytí, výmaz u jednotlivých služeb
  a stav kopií v zálohách. Výjimky musí být doložené pro danou vrstvu.
- **Body 3, 6 a 9 zůstávají otevřené.** Jednatel s právníkem ověří nezbytnost
  vazby na UID, právní základ, příjemce, jejich přístupy a lhůty pro logy,
  záznamy incidentů a zálohy. Provoz doloží, kdo viděl starší verze a zda
  skutečně obsahovaly citlivý údaj. Místní reprodukce se syntetickým textem
  tuto otázku nerozhoduje. Dále je nutné určit zastupování a ověřit reakci
  i skutečnou obnovu mimo emulátor před veřejným vydáním.
- **Bod 8.** Beze změny veřejnosti, pořadí, moderace a propagace obsahu.
  Zkušební obrázky pocházejí z místní sady bez údajů uživatelů.

<a id="incident-response"></a>

**Rozdělení odpovědnosti ke schválení.** Jednatel schvaluje účely, lhůty, rizika a smlouvy. Podpora hlídá termíny a odpovědi. Pověřený provozní pracovník provádí omezený export a výmaz. Moderace a její zástupce vyřizují hlášení a přezkum. Bezpečnostní kontakt se zástupcem eviduje incidenty a koordinuje nápravu. Role v aplikaci sama nezakládá oprávnění vyřídit žádost policie nebo vydat export. Přiřadit konkrétní osoby a řešit střet zájmů, zejména u případného pověřence.

**Incident.** Podle čl. 33–34 zaznamenat okamžik zjištění, dotčené osoby a rozsah, následky, omezení škod a rozhodnutí o oznámení. Při porušení zabezpečení správce ohlašuje příslušnému úřadu bez zbytečného odkladu, pokud možno do 72 hodin od zjištění, s výjimkou případů, kdy je riziko pro práva a svobody nepravděpodobné. Při zpoždění uvést důvody. Při vysokém riziku informovat přímo osoby bez zbytečného odkladu, s výhradou zákonných výjimek. Zpracovatel informuje správce bez zbytečného odkladu. [Formulář ÚOOÚ](https://uoou.gov.cz/media/formulare/ohlaseni-poruseni-zabezpeceni-dle-gdpr-1.pdf) použít podle příslušnosti. U obou zjištění z emulátoru bezodkladně posoudit i reálnou expozici v prostředích se skutečnými lidmi. Nepředpokládat automaticky vznik ani vyloučení incidentu.

<a id="overeni"></a>

## 7. Ověření a pořadí oprav

**Výsledky místní kontroly.** Cílené testy publikace, geografické údržby a ochrany registrace prošly v počtu 23. Navíc proběhly izolované kontroly Firestore Emulatoru 1.22.0 s fiktivními daty a sestavenými pravidly pro aktivní variantu. Nebyly použity účty ani dokumenty z DEV či produkce.

| Kontrola | Skutečný výsledek | Co má být po opravě |
|---|---|---|
| Platnost skončila před dnem, historie končí za šest dní. Stav expired i dosud active. | Cizí oprávněný čtenář získal detail, jednotlivý komentář i seznam komentářů. [Klient z oznámení](../../lib/src/profile_support.dart) ř. 217–227 nejprve stáhne dokument a teprve poté oznámí nedostupnost. | Zdroj cizímu nedostupný už od konce veřejné platnosti včetně hraničního okamžiku. Zachovat vlastní oprávněnou historii. |
| Ruční smazání a konec historie | Po smazání cizí čtení odmítnuto, autor povolen. Po skončení historie odmítnut i autor. Celkem pět stavů a 20 kontrol viditelnosti. | Udržet tento výsledek a [stávající regresní kontroly](../../tools/rules/content_lifecycle.integration.test.mjs). |
| Varování, omezení a zákaz na syntetických dokumentech | Dotčený účet získal vlastní sankci i s identifikátorem hlášení obsahujícím UID. Cizí běžný účet nesměl číst sankci, moderátor mohl. Dotčený nedostal původní hlášení. [Aktivní fronta](../../functions/moderation_case_decision.js) ř. 196–220 předává ID jednoho hlášení do zápisu. | Dotčený smí číst odůvodnění a vlastní práva. Interní identifikátory a poznámky zůstanou jen u oprávněného zpracování. Ověřit i staré záznamy, vlastní zjištění bez hlášení a opakování rozhodnutí. |

Šlo o ověření oprávnění nad modelovými dokumenty. [Kontrola před vydáním](#dev-release) potvrdila původní znění pravidel v DEV. Skutečné čtení cizích údajů, zobrazení jména či e-mailu v aplikaci ani zneužití tím doložené nejsou.

<a id="local-fix"></a>

### Místní opravy z 23. prosince 2026

**Konec veřejné platnosti.** Test před opravou potvrdil, že se přes vlastní komentář dal načíst i cizí expirovaný Shout. [Serverový seznam](../../functions/content_lifecycle_sources.js) nyní takový řádek přeskočí a zachová pokračování stránky. Samotný komentář se tím nemaže. [Pravidla](../../firestore.rules) v aktivní a kompatibilní návratové variantě vyžadují pro běžné cizí čtení aktivní Shout před oběma termíny `publicUntil` a `expiresAt`. Totéž platí pro jeho veřejné komentáře. Autorovi zůstává vlastní historie do `historyUntil`. Podmínky účastnického čtení soukromých odpovědí a auditovaného přístupu moderace se nemění.

[Záložky](../../functions/get_saved_shouts.js), [feed](../../functions/get_feed_page.js) a [doplnění obsahu](../../functions/feed_delta.js) kontrolují konec platnosti také po čekání na data. Záložky a běžná stránka položku vynechají. Při neplatné sestavě karet se použije dosavadní ukončení relace. [Karta](../../lib/src/shout_cards.dart), [detail](../../lib/src/shout_detail.dart) a [seznamy](../../lib/src/lifecycle_sources.dart) mají časové a účtové kontroly i bez nové zprávy ze serveru. Otevření z [upozornění](../../lib/src/profile_support.dart) vyžaduje v aktivním režimu odpověď serveru a znovu ověří účet a platnost. Skrytí ve webu nemůže odvolat již doručenou kopii.

**Soukromí oznamovatele.** Přístup k dokumentům `sanctions` se řídí existujícím moderátorským oprávněním i pro starší a zrušené postihy. Samotné postižení účtu už čtení neumožňuje. [Oddělené oznámení](../reference/INTERNAL_MODERATION.md) zachová odůvodnění i případnou dobu omezení. Nevyžaduje se změna zápisu ani migrace. Volný text odůvodnění nadále vyžaduje pozornost moderátora.

| Místní kontrola | Výsledek a rozsah |
|---|---|
| [Čtení seznamů](../../functions/content_lifecycle_sources.integration.test.js), [záložky](../../functions/get_saved_shouts.integration.test.js), [feed](../../functions/get_feed_page.integration.test.js), [doplnění](../../functions/feed_delta.integration.test.js) | 42 testů prošlo v emulátoru. Před opravou byly reprodukovány čtyři chybné scénáře. |
| [Přímé čtení a komentáře](../../tools/rules/content_lifecycle.integration.test.mjs), [postihy](../../tools/rules/moderation_authority.integration.test.mjs), [změna oprávnění](../../tools/rules/authority_read_fences.integration.test.mjs), fronta a odebrání role | 44 testů prošlo. Zahrnují nové i znovu připojené čtení, změnu dat v otevřeném odběru, tři druhy skutečného zápisu postihu na fiktivních datech, opakování, starší záznamy a zrušení. |
| [Karty a detail](../../test/shout_interaction_gate_test.dart), [seznamy](../../test/lifecycle_source_gateway_test.dart), [konce platnosti](../../test/shout_test.dart) a návaznosti | 107 cílených testů Flutter prošlo včetně ukrytí bez dalšího signálu a změny účtu. Prošla statická analýza dotčených souborů a serverový lint. |

**Otevřené spojení vyžaduje samostatnou kontrolu.** Při opakovaném přímém čtení přes stejný otevřený kanál po nastavení konce na čas zápisu serveru se v emulátoru Firestore 1.22.0 dokument ještě vrátil. Diagnostika pravidel ukázala původní `request.time`. Nové spojení i obnovené spojení stejného klienta čtení odmítlo. Test následné změny komentáře se zpětně skončenou platností ověřuje jinou situaci. Výsledek emulátoru nelze připsat živé službě bez ověření.

**Otevření z upozornění.** V aktivním režimu čte klient Shout a případný cílový komentář v jediné transakci bez zápisů a bez automatického opakování. Před obnovením spojení stejná instance SDK v emulátoru platnou dvojici získala, po skončení platnosti byl odmítnut Shout i samostatné čtení komentáře stejnou cestou. Ověřeno v aktivním a návratovém režimu. Při souběžné změně dat může transakce skončit nedostupností cíle. Výsledek nezaručuje stejný čas vyhodnocení u již běžícího odběru.

<a id="dev-release"></a>

### Ověřené vydání do DEV 23. prosince 2026

Vydán pouze projekt `shoutout-dev-46c81`, zdroj
[`b5cdaa2b9e68f977af757732432de77c078dd5ea`](https://github.com/MikeyBeatz/ShoutOut/commit/b5cdaa2b9e68f977af757732432de77c078dd5ea).
V prvním běhu po dokončení 589 testů vypršel šestiminutový limit kroku
s emulátorem. [Úplné CI stejného zdroje](https://github.com/MikeyBeatz/ShoutOut/actions/runs/51309390593/attempts/2)
prošlo na druhý pokus beze změny workflow. Před nasazením prošlo i šest
scénářů v emulátoru s přesnou variantou pravidel pro DEV, včetně tří typů postihu.

| Část | Ověřený výsledek |
|---|---|
| `getLifecycleSourcePage` | `getlifecyclesourcepage-00003-zol` |
| `getSavedShouts` | `getsavedshouts-00006-rif` |
| `getFeedPage` | `getfeedpage-00015-beq` |
| Firestore Rules | Aktivní verze `6fcffc7d-fe66-4188-b126-9bdc61895dea`. SHA-256 po sjednocení konců řádků na LF je `6254f2fa56898291a2873b60742ed6fd8026a907bd9e313063a9ae79898dab34`. |
| [Web a návrat](../operations/WEB_ENVIRONMENTS.md#mvp21-dev) | Hosting `ca34233fa5499dc4`. Před kontrolou i po ní byla stejná verze. Souhlasilo 68/68 veřejných souborů na web.app a 4/4 kontrolních na firebaseapp.com. SHA-256 místního manifestu je `c65b2c4a4a5f6ff0ef7c830f64df2e36568738a181c1bc0ce8a8b951af153f8e`. |

U každé funkce v `europe-west3` souhlasilo 125/125 souborů zdrojového balíčku,
provozní nastavení a IAM. Nové revize převzaly 100 % provozu a před vydáním
pravidel bylo potvrzené odstavení předchozích revizí. Nasazení nevyžadovalo
změnu účtů, obsahu, indexů ani retence. Místní doklady o kontrolách jsou
v `build/mvp21-b5cdaa2/`.

**Rozsah dřívějšího nastavení.** Předchozí aktivní pravidla
`c21bfa56-1e82-4bb9-b74c-13856015391d` umožňovala dotčenému účtu získat
vlastní interní postih. U cizího veřejného obsahu kontrolovala historii
a stav smazání bez přímé kontroly obou termínů veřejné platnosti.
Porovnání verzí nedokládá, kdo data skutečně četl.

**Vyhodnocení v DEV.** V [otevřené relaci před údržbou](#dev-expiry-open-result)
i [nové relaci po údržbě](#dev-expiry-client) server odmítl všech šest
veřejných čtení a účastník získal soukromou odpověď. Uživatel ověřil
skrytí veřejného textu i vlastní historii autora ve dvou samostatných
zkouškách. Dne 29. 12. 2026 [klient příjemce v DEV](../operations/WEB_REGRESSION_2026-12-13.md#warning-recipient-dev-dec29)
načetl vlastní varování a server odmítl čtení odpovídajícího interního postihu.
Při návratu zachovat zpřísněná pravidla a serverové kontroly včetně
ochrany interních postihů.

<a id="owner-history-and-reasons"></a>

### Kontrola historie, postihů a oznámení 27. prosince 2026

Vývoj a moderace, DEV pro ČR. Výchozí web `b5cdaa2`, oprava serveru
`7760405`. Pro [kontrolní seznam](#development-checklist) se nemění trh,
účel, dodavatelé, role, uložené lhůty ani verze přijetí podmínek.
Otevřené otázky právního základu a přezkumu zůstávají u vlastníka a právníka.

**Ověřeno místně, body 5 a 7.** [Mé Shouty](../../functions/get_own_shouts.js)
vybíraly vlastní dokumenty podle času na začátku požadavku. Závěrečné ověření
účtu mohlo doběhnout až po konci veřejné platnosti nebo sedmidenní historie.
V emulátoru s fiktivními daty se při začátku 1 ms před termínem a dokončení
přesně na hranici nebo 250 ms po ní vracel text ve čtyřech z deseti variant.
Po opravě se čas kontroluje po posledním čekání na databázi. Prošlo všech
deset variant a [11 integračních testů](../../functions/get_own_shouts.integration.test.js).
Před opravou čtyři regrese selhaly. I po vyřazení celé stránky se pokračuje
od posledního z 50 původních řádků. Starší režim dál zahrnuje přesný sedmý den.
Tento dotaz vrací pouze vlastní Shouty. Otevřený detail cizího příspěvku
vyžaduje samostatnou živou kontrolu.

**Ověřeno místně, body 2, 4, 5 a 8.** Při přechodu z interní poznámky
na varování se v [panelu rozhodování](../../lib/moderation_case_decision_panel.dart)
původně přenesl stejný text. [Regrese](../../test/moderation_queue_view_test.dart)
to před opravou zopakovala. Každý účel má nyní vlastní rozepsaný text.
Při postihu se odešle jen výslovně napsaný důvod. Běžné rozhodnutí může
odeslat interní poznámku. Do nového důvodu se nekopíruje text hlášení ani
ve starších formulářích. [Dialog](../../lib/moderation_sanction_dialog.dart)
upozorní na čitelnost důvodu dotčeným účtem i u zrušení. Opakování již
odeslané operace zachová původní znění. Provozní kontrola se vztahuje také
na [obnovu a změnu účtu](../../test/moderation_sanction_test.dart).
Moderátor zodpovídá za text vložený ručně. Dřívější záznamy se nemění.

**Výchozí stav, body 2, 5 a 7.** Emulátor s pravidly vydanými 23. 12.
a syntetickým oznámením pro soukromou odpověď odmítl příjemci transakční
čtení cizího Shoutu den po expiraci. Přímé čtení i seznam jeho oznámení ale
vrátily vlastní kopii celého `targetTitle`. Cizí účet oznámení nepřečetl.
Klient verze `b91980a` zobrazoval až 30 znaků.
Název zapisovaly [komentáře](../../functions/create_comment.js),
[soukromé odpovědi](../../functions/create_private_reply.js),
[reakce na komentáře](../../functions/toggle_comment_reaction.js)
i [reakce na Shout](../../functions/toggle_shout_reaction.js).
[Úklid účtu](../../functions/account_purge_policy.js) umí titul odstranit.
Konec veřejné platnosti sám tento úklid nespouští.

**Dřívější dopad, body 5 a 9.** Uložený doklad pravidel DEV z 30. 8. a
stav před vydáním 23. 12. připouštějí přímé čtení vlastního interního
postihu. [Listopadový pilot](../MVP_SERVER_PLAN.md#moderation-business-dev-results)
dokládá varování z hlášení a dva zákazy z vlastního zjištění. Testovací
[účet byl smazán](BUSINESS_PILOT_COMPLETION.md#owner-deletion-complete).
Doklady nelze použít jako souvislou historii nasazení ani jako důkaz, kdo
interní dokument skutečně otevřel. Rozsah dřívějšího čtení zůstává neznámý.

**Vydání DEV.** [Web a `getOwnShouts` ze zdroje b91980a](../operations/WEB_ENVIRONMENTS.md#mvp20-21-dev)
prošly kontrolou balíčků i konfigurace. Vydání nezměnilo pravidla,
uložená oznámení ani historické postihy. V [přihlášeném průchodu](../operations/WEB_REGRESSION_2026-12-13.md#moderation-privacy-dec27)
ještě ověřit skutečné znění doručeného varování a nepřístupnost interního
záznamu pro dotčený účet.

<a id="notification-title-privacy"></a>

### Oznámení bez kopie názvu Shoutu

**Rozsah k 28. prosinci 2026.** Vlastník schválil odstranění ukládání
názvů a obecnou zprávu pro nedostupný obsah. Pro body 2, 5 a 7 kontrolního
seznamu se mění rozsah údajů v [oznámení](../reference/DATA_MODEL.md#oznámení).
Účel, příjemci, lhůty, oprávnění a archivní důkazy zůstávají stejné.
Pro pět [historických kopií v DEV](#notification-cleanup-dev) schválil
vlastník cílené odstranění jediného pole.

**Místní výsledek.** Čtyři serverové operace již nevkládají název
do žádného z pěti typů. Při další události odstraní staré pole v témže
zápisu, který zvyšuje počet a označí sérii jako nepřečtenou. Nevzniká
další čtení cílového obsahu pro seznam. Opakování potvrzeného požadavku,
odvolání reakce ani změna stavu přečtení nejsou novou událostí.
[Klient](../../lib/src/profile_support.dart) ignoruje i starou kopii.
Po klepnutí zobrazí obsah jen v dostupném detailu. Když po úklidu chybí
cílové ID, zobrazí stejnou hlášku jako u nedostupného Shoutu.

Před opravou selhalo 9 ze 34 scénářů. Po opravě prošlo všech 34
integračních testů pro [komentáře a odpovědi](../../functions/create_comment.integration.test.js),
[soukromé odpovědi](../../functions/create_private_reply.integration.test.js),
[reakce na Shout](../../functions/toggle_shout_reaction.integration.test.js)
a [reakce na komentáře](../../functions/toggle_comment_reaction.integration.test.js).
Ověřeno i slučování, preference, souběh a opakování po přečtení. Prošlo
16 [kontrol přístupů](../../tools/rules/authority_read_fences.integration.test.mjs)
včetně vlastního výpisu, zákazu cizího čtení a omezení změn na `readAt`.
Na webu se před opravou zobrazil nadpis ze starého dokumentu. Po opravě
prošlo 22 testů [zobrazení](../../test/notification_privacy_test.dart)
a [lokalizace](../../test/localization_catalog_audit_test.dart) v deseti jazycích.
Při doplňující kontrole [čtení cíle](../../tools/rules/content_lifecycle.integration.test.mjs)
první místní emulátor uvázl na zámku transakce. Po novém spuštění
prošly všechny tři varianty viditelnosti (`active`, `rollback`, `capture`).
U aktivního režimu se po expiraci ověřovalo i otevření z oznámení
ve stejné relaci. Nejde o výsledek živého účtu v DEV.

**Přímé zápisy klienta.** Při absenci `feedIndexControl/current` používají
[reakce na Shout](../../lib/src/home.dart), [reakce na komentář](../../lib/src/comments.dart)
a [komentáře a odpovědi](../../lib/src/shout_detail.dart) při sloučení
stejné odstranění pole jako server. [Pravidla](../../firestore.rules)
ověřují existenci Shoutu, typ a délku názvu u zdroje. Výsledný dokument
události nesmí obsahovat ani správný název. Samostatnou změnou `readAt`
příjemce nesmí upravovat žádné jiné pole, a to ani u staré kopie.

Před změnou pravidel selhaly čtyři z devíti [cílených kontrol](../../tools/rules/firestore.rules.test.mjs).
Po změně prošlo všech devět včetně odmítnutí chybného cíle, skoku počtu
a vypnutých preferencí. U všech pěti druhů se ověřilo vytvoření i sloučení.
Dvě kontroly přístupů se zopakovaly i s [přesným profilem DEV](../../tools/nickname_dev_release.mjs).
Proti předchozí verzi se změnil jen blok oznámení.

**Přechod a návrat.** V DEV jsou pro tyto operace zapnuté serverové cesty.
Starý klient v režimu přímých zápisů by s polem `targetTitle` neprošel
pravidly a musel by se aktualizovat. Při chybě klienta zachovat opravené
serverové zápisy a pravidla. Návrat starých serverových zápisů by znovu
ukládal názvy. Dne 28. prosince 2026 prošlo [ověření všech čtyř aktivních
revizí, pravidel a webu v DEV](../operations/WEB_ENVIRONMENTS.md#notifications-dev).

**28. 12. 2026 · ČR · DEV `3f3d027` · body 2, 5 a 9.**
[Průchod čtyř účtů a místní reprodukce](../operations/WEB_REGRESSION_2026-12-13.md#notification-dec28)
potvrdily skrytí názvu u komentáře a odhalily chybějící odezvu při odmítnutí
čtení. [Klient `892fbf5`](../operations/WEB_ENVIRONMENTS.md#notification-target-dev)
u chybějícího i nepřístupného cíle zobrazuje stejnou zprávu bez obsahu
a důvodu odepření. Při technickém selhání vybídne k opakování. Místní
testy ověřily i zahození opožděné odpovědi po změně účtu. TestBusiness
potvrdil odezvu na chybějící cíl. [Sjednocení hlášek](../operations/WEB_REGRESSION_2026-12-13.md#feedback-dec28)
mění zobrazení a slučuje souběžná otevření stejné položky v relaci.
Nepřidává do zprávy žádný údaj o cíli.
Země, účel, přístupy a lhůty se nemění. Vlastník s právníkem před spuštěním
posoudí případný dřívější dopad.

<a id="notification-cleanup-dev"></a>

### Historické názvy v DEV · 28. 12. 2026

**ČR, body 2, 5, 7 a 9.** Vlastník schválil odstranění pole `targetTitle`
jen v pěti ověřených verzích dokumentů ve výchozí databázi projektu
`shoutout-dev-46c81`. Inventura v 10:56 UTC a kontrola v 11:24 UTC potvrdily
pět neprázdných polí u dvou příjemců. Čtyři odkazy mířily na tři chybějící
Shouty a jeden na Shout po veřejné platnosti. Příjemce mohl získat název
přímým čtením vlastního oznámení. Z tohoto zjištění nelze určit, kdo název
skutečně četl. Inventura názvy nestahovala.

**Rozsah a kontrola.** [Jednorázový nástroj](../../tools/notification_title_cleanup.mjs)
kontroluje čistý zdroj, úplné CI a otisky původních cest, verzí a vybraných
metadat. Režim `inspect` pouze čte. Režim `apply` používá jedinou transakci
s podmínkou původního času změny každého dokumentu. Jiný počet, cizí cesta,
změněná verze nebo částečný výsledek zápis zastaví. Po dokončení se novým
čtením porovnají identifikátory, vazby, druhy, počty, časy a stav přečtení
a ověří absence polí. Nečtou se názvy ani přezdívky. Nástroj nevytváří
další dokumenty ani soubory s údaji. Nepoužívá účtový úklid, který by
odstranil i cílové ID.

**Ověřeno místně.** Pět [testů emulátoru](../../tools/rules/notification_title_cleanup.integration.test.mjs)
ověřilo rozsah změny, odmítnutí jiného cíle, souběh dvou operátorů, změnu
verzí, chybné hodnoty i opakování po ztrátě výsledku. U syntetických dat
se porovnala všechna ostatní pole včetně přezdívky a vnořených hodnot.
Ověření čtení po expiraci a doručení varování má [samostatný výsledek](../operations/WEB_REGRESSION_2026-12-13.md#expiry-warning-local).

**Provedeno a ověřeno v DEV.** Pro čistý zdroj
`b6d252ef1716a0b505d98e147709a59e47c97ae4` prošlo
[úplné CI 52286627569](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52286627569)
včetně všech 29 požadovaných kontrol. V 12:14:52 UTC souhlasily před zápisem
obě sady otisků. Jediná transakce odstranila pět polí `targetTitle`.
Ve 12:15:09 UTC souhlasil kontrolní otisk metadat a všech pět dokumentů
bylo bez pole. Nezávislý součet ve 12:15:20 UTC potvrdil pět oznámení
u dvou příjemců, žádný název ani prázdné pole. Web, Functions a pravidla
zůstaly beze změny. Tím je tento jednorázový úklid uzavřen.

**Meze a návrat.** Při nejasné odpovědi nejdřív znovu ověřit
stav pouze čtením. Při neshodě nic dalšího nezapisovat. Smazaný název
z archivu neobnovovat. Účel, příjemci, lhůty, role, obsah archivu
a znění podmínek se nemění. Zásah se nevztahuje na zařízení příjemců,
zálohy ani produkci. Vlastník s právníkem před spuštěním vyhodnotí
dřívější dostupnost a postup při případné obnově dat.

<a id="historical-read-paths"></a>
#### Co mohl získat dřívější klient DEV

Kontrola zdroje z 28. 12. vychází z [doloženého vydání `98d4d3d`](../operations/WEB_ENVIRONMENTS.md#feed-refresh-dev)
před zpřísněním pravidel 23. 12. Rozlišuje přenos do prohlížeče, zobrazení
na obrazovce a skutečné přečtení člověkem.

| Cesta | Co dokládá vydaný kód | Meze důkazu |
|---|---|---|
| [Zvonek na feedu](https://github.com/MikeyBeatz/ShoutOut/blob/98d4d3dc18e372ea6d5bccef59a8ad1aadf1833e/lib/src/profile_support.dart#L22-L37) | Pro výpočet počtu nepřečtených klient odebíral až 50 posledních oznámení včetně přečtených. Pokud dokument obsahoval `targetTitle`, mohl se celý název dostat do zařízení už bez otevření seznamu. | Omezení zobrazení na 30 znaků se týkalo textu položky. Počet skutečně přijatých názvů z inventury nezjistíme. |
| [Otevření cíle](https://github.com/MikeyBeatz/ShoutOut/blob/98d4d3dc18e372ea6d5bccef59a8ad1aadf1833e/lib/src/profile_support.dart#L207-L226) | Klient mohl uložit `readAt` před získáním Shoutu. Platnost posuzoval až po načtení dokumentu. Existovalo i [hromadné označení](https://github.com/MikeyBeatz/ShoutOut/blob/98d4d3dc18e372ea6d5bccef59a8ad1aadf1833e/lib/src/profile_support.dart#L105-L117). | Samotné `readAt` nedokládá otevření detailu. Hláška o nedostupnosti nevylučuje předchozí přenos dat. |
| [Moje varování](https://github.com/MikeyBeatz/ShoutOut/blob/98d4d3dc18e372ea6d5bccef59a8ad1aadf1833e/lib/src/moderation.dart#L1661-L1696) | Obrazovka četla vlastní `warnings`. [Tehdejší pravidla](https://github.com/MikeyBeatz/ShoutOut/blob/98d4d3dc18e372ea6d5bccef59a8ad1aadf1833e/firestore.rules#L739-L743) navíc povolovala dotčenému účtu přímé načtení konkrétního interního postihu. | Návštěva obrazovky sama nedokládá čtení interního dokumentu. |

Při posouzení dřívějšího dopadu zahrnout i doručení do zařízení bez
kliknutí. Pět odstraněných polí u dvou příjemců vyjadřuje stav uložených
oznámení při inventuře. Rozsah skutečných přenosů zůstává neznámý.

<a id="dev-expiry-pilot"></a>
### Patnáctiminutová zkouška expirace v DEV

Následuje záznam původního běhu `bb2281f` ze zdroje `227a847`.
Tento běh skončil. [Výsledek otevřené relace](#dev-expiry-open-result)
pochází z dalšího samostatného vzorku.

**Rozsah.** Po [místním výsledku](../operations/WEB_REGRESSION_2026-12-13.md#expiry-warning-local)
ověřit, zda se skutečné čtení cizího veřejného obsahu zastaví v okamžiku
`publicUntil`. Pouze projekt `shoutout-dev-46c81`, databáze `(default)`.
TestBusiness je autorem A (Ústí) a B (Litoměřice). Bright_Otter_182 je
čtenář a autor celkem jednoho veřejného komentáře a jedné soukromé odpovědi
na A. Ve feedu DEV se mohou oba Shouty běžně zobrazit. Bez osobních textů,
propagace, nových účtů, úpravy oprávnění nebo nasazení.

**Postup.** [Nástroj](../../tools/expiry_pilot.mjs) se spouští z kořene
čisté větve `fix/dev-expiry-pilot` s Node podle `.nvmrc`.
[Kontrola zdroje a účtů](../../tools/expiry_pilot_release.mjs) vyžaduje úspěšné
úplné CI stejného commitu. Před zápisem ověřit také původ webu a aktivní Rules.

1. `node tools/expiry_pilot.mjs inspect shoutout-dev-46c81 <CI>` pouze čte.
   Ověřit volné cesty, rozmezí odchylky hodin PC od serveru, oba účty a pobočky.
   Na stejném PC připravit anonymní Chrome s přihlášeným Bright_Otter_182,
   viditelnou kartou, otevřenou konzolí a připojením bez omezení.
2. Teprve pak jednou `node tools/expiry_pilot.mjs seed shoutout-dev-46c81 <CI> --client-ready`.
   Stávající klíč archivní identity se použije pouze v paměti operátoru.
   Jedna transakce připraví oba kořeny se společným serverovým časem,
   oba potomky, tři indexové generace, karty, signál novinek, dvě vlákna
   a čtyři archivní vazby. Přímá příprava nevyvolá běžnou publikaci
   přes formulář, nezakládá potvrzení akcí, kvóty, oznámení ani postihy.
   Výchozích 48 hodin pro běžné publikace se nemění.
3. V adresáři `build/expiry-pilot-bb2281f/` jsou místní soubory.
   Po potvrzení zápisu v konzoli spustit [čtecí kontrolu](../../tools/expiry_client_probe.mjs)
   z `open.js`, počkat na `EXPIRY_PROBE_READY`, otevřít detail A a sledovat
   skrytí textu při expiraci. Kartu nezakrývat, B přímo neotevírat.
   Kontrola drží odběr vlastní soukromé odpovědi a po termínu prověří
   B v mezipaměti před čtením, přímé čtení A, B a komentáře, dotaz omezený
   na tento komentář a transakční čtení. Po `EXPIRY_PROBE_RESULT` obnovit
   stránku přes Ctrl+R a použít `fresh.js`. Porovnat jen stavové kódy.
   Při ztrátě spojení, změně účtu, `EXPIRY_PROBE_FAILED` či blokovaném
   vložení zastavit. Neobcházet ochranu prohlížeče.
4. Pod TestBusiness ověřit A a B v Expirovaných pouze ke čtení.
   `node tools/expiry_pilot.mjs status shoutout-dev-46c81 <CI>` kontroluje
   stav, vazby a původní termíny, obnoví místní čtecí soubory.
   Při nejasném výsledku zápisu použít jen tento krok. Pevná ID a místní
   `intent.json` chrání před opakováním. Čas neprodlužovat, dokumenty
   nepřepisovat. Po skončení odstranit místní soubory sondy, ponechat
   doklad pokusu bez UID. Zdroj i archiv uklidí stávající údržba po
   7 dnech historie a dalších 60 dnech archivu.

**Hodnocení.** Vyžadovat úspěch kontrol před termínem, následné odmítnutí
veřejných čtení v obou relacích a dostupnost soukromé odpovědi účastníkovi.
Zvlášť hodnotit B bez kopie v cache a výsledek transakce. Původní instance
SDK nedokládá totožnost fyzického spojení. U A může SDK využít už běžící
odběr. Porovnat čas měření s odchylkou hodin a časem přechodu `active`
na `expired`. Výsledek až po zásahu údržby sám neprokazuje včasné omezení.
Při rozporu ponechat bod otevřený a zaznamenat přesný rozsah bez obsahu.

**Místní výsledek.** Prošlo 18 testů [příkazů](../../tools/expiry_pilot.test.mjs),
[ověření zdroje](../../tools/expiry_pilot_release.test.mjs) a
[čtecí kontroly](../../tools/expiry_client_probe.test.mjs).
Na emulátoru prošla [souběžná příprava a opakování](../../tools/rules/expiry_pilot.integration.test.mjs)
i [příprava otevřené relace a čtení novým klientem](../../tools/rules/expiry_probe.integration.test.mjs).
Druhý test používá odlišné časy v připravených datech.

**Čas měření 28. 12.** Po [CI prvního zdroje `eb01a61`](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52302400585)
vrátila čtecí kontrola DEV prázdné cesty a předstih PC 2 582 až 2 667 ms.
V testu s předstihem 2 625 ms začalo původní měření 625 ms před termínem.
Nástroj nyní odvodí posun ze středu intervalu podle `readTime` Firestore.
Uloží jej s časem pokusu a ověří znovu po zápisu i při následné kontrole.
Nejistota vůči oběma mezím musí zůstat pod sekundou. Posun se uplatní
výhradně při plánování a měření v prohlížeči na témže PC.

Při doplňující zkoušce na emulátoru s týmž předstihem se spustila kontrola
2 005 ms po přirozeném vypršení krátkého okna. Otevřený klient získal A,
komentář, jeho seznam i B bez předchozí kopie. Transakce a nový klient
veřejný obsah nezískali. Účastník měl přístup k soukromé odpovědi a autor
ke všem čtyřem dokumentům.

<a id="dev-expiry-result"></a>
### Výsledek časové zkoušky v DEV 28. 12. 2026

[Úplné CI 52308677691](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52308677691)
potvrdilo zdroj `227a847f98c936d0bb80f4e431b6ce2eb27ae0eb`.
Nasazený web [`4006858`](../operations/WEB_ENVIRONMENTS.md#app-feedback-dev)
a pravidla `25262b0b-5d26-4bb4-988e-378d5e9a4860` souhlasily s ověřeným
vydáním. Nástroj nic nenasazoval. Jedna transakce připravila přesně
dva Shouty, veřejný komentář a soukromou odpověď. U obou účtů se ověřily
původní archivní vazby. A má v počítadle jeden veřejný komentář.
[Soukromá odpověď](../../functions/create_private_reply.js) na rozdíl od
[veřejného komentáře](../../functions/create_comment.js) čítač nemění.

| Čas UTC nebo odstup od termínu | Ověřeno |
|---|---|
| 14:21:00,376 → 14:36:00,376 | Stejný začátek a konec pro A i B podle Firestore. Zápis potvrzen ve 14:21:04,360. Kalibrace PC +2 715 ms, po expiraci odchylka v rozmezí +2 727 až +2 781 ms. |
| 838 s před termínem | Klient pod Bright_Otter_182 potvrdil přípravu. Po obnově byly ve feedu dva příspěvky a v A komentář i soukromá odpověď. |
| −36,665 s, +0,871 s a +5,319 s | Oba Shouty měly na serveru stále původní stav `active` bez následného zápisu. |
| +8,825 s a +9,165 s | Údržba změnila B a poté A na `expired`. Komentář a odpověď zůstaly beze změny. |
| +28,002 s | Ověřeny dva termíny, obě vlákna a čtyři archivní záznamy. Historie do 4. 1. 2027, archiv do 5. 3. 2027, vždy 14:36:00,376 UTC. Jde o termíny údržby. Samotné budoucí odstranění zatím nebylo pozorováno. |

<a id="dev-expiry-client"></a>
#### Čtení z prohlížeče

**Otevřená relace.** Po `READY` skončila [kontrola](../../tools/expiry_client_probe.mjs)
výsledkem `open / interrupted`. Hodnota 838 sekund popisuje přípravu,
nikoliv čas přerušení. Ve výpisu chybí `msAfter`, které se nastavuje
před prvním čtením po termínu. Z této relace tedy nemáme výsledek
čtení po expiraci. Nelze potvrdit ani odmítnutí, ani vydání obsahu.

Při místním zopakování se stejnými 838 sekundami vedly události
`visibilitychange`, `pagehide` i `offline` k `interrupted` a žádnému
čtení po termínu. Chyba odběru vrátila `watch-lost`. Zaznamenaná chyba
QUIC neurčuje příčinu přerušení. Síťovou adresu ani údaje relace neukládat.

**Nová relace po zásahu údržby.** V čase +1 146 408 ms od vypršení
pod Bright_Otter_182 chyběl v místní mezipaměti Shout B i komentář.
Server odmítl všech šest veřejných čtení. Šlo o A, B, dokument komentáře,
dotaz omezený na tento komentář a samostatné transakce pro A a komentář.
Transakce účastníka načetla soukromou odpověď ze serveru. Výsledek `fresh`
je `public-denied`. Po kontrole shody se zdrojem byly odstraněny obě
místní kopie skriptů. Zůstal doklad pokusu bez UID.

**Historie autora.** TestBusiness potvrdil A i B v Expirovaných včetně
komentářů a neaktivního vstupu. Pole pro nový komentář přesto zůstalo
viditelné. Na aktivním Shoutu chybělo samostatné odesílací tlačítko.
Pozorování ukrytí veřejného textu během původní relace nebylo doloženo.

**Hranice prvního pokusu.** Původní pokus znovu nezakládat. Čtení po přepnutí
na `expired` nemůže dodatečně ověřit interval před zásahem údržby.
Tento interval doložil [druhý pokus](#dev-expiry-open-result).

<a id="open-expiry-timing"></a>
#### Jak rozlišit expiraci a zásah údržby

V [místní simulaci klienta](../../tools/expiry_client_probe.test.mjs)
stačilo zahájit čtení 60, 90 nebo 120 sekund před expirací. Pro každý
začátek a posun hodin PC o −2 800, 0 a +2 750 ms kontrola rozlišila tři
výsledky. Veřejné čtení bylo odmítnuté, server vydal B nebo měl klient B
už v mezipaměti a výsledek byl neprůkazný. Všech 27 kombinací prošlo.

U [původní kontroly](https://github.com/MikeyBeatz/ShoutOut/blob/227a847f98c936d0bb80f4e431b6ce2eb27ae0eb/tools/expiry_client_probe.mjs#L149-L163)
jsme v paměti porovnali okamžité odpovědi a zpoždění každého serverového
čtení po termínu o 1 350 ms. Oba výpisy uváděly `msAfter = 2000`
a `public-denied`. Poslední ze šesti veřejných čtení přitom skončilo
ve 2,0 s a ve 10,1 s. Tyto časy pocházejí ze simulace.

Pro průkazné ověření musí veřejná čtení začít po termínu a skončit
před první změnou A nebo B údržbou i po zohlednění nejistoty hodin.
Lze to doložit i následným serverovým čtením obou dosud nezměněných
aktivních dokumentů. Při překryvu zůstane tento krok otevřený.
Jedna instance SDK nedokládá nepřerušené fyzické spojení.

<a id="dev-expiry-open-followup"></a>
#### Jedna otevřená relace v DEV · vzorek `8c0d12e`

**Uzavřeno.** [Výsledek zkoušky](#dev-expiry-open-result) je zaznamenaný.
Jednorázový postup již neopakovat.

**Rozsah 28. 12. 2026.** Vlastník schválil pouze novou pevnou dvojici
na 15 minut, celkem jeden komentář a jednu soukromou odpověď na A ve
stejném [rozsahu účtů a poboček](#dev-expiry-pilot). Označení vzorku
odkazuje na předchozí doklad. Zdroj nástroje se ověřuje samostatně přes
úplné CI. Původní cesty, doklad, povolení k účtům a lhůty se nemění.
Žádné nové nasazení, varování, hlášení ani změna aplikace.

1. Na čisté větvi `fix/dev-expiry-pilot` po úplném CI přesného zdroje
   zkontrolovat verzi webu a pravidel. Spustit
   `node tools/expiry_pilot.mjs inspect shoutout-dev-46c81 <CI>`.
   Ověřit volné cesty, účty, pobočky a přesnost hodin.
2. Až uživatel potvrdí připravený Chrome pod Bright_Otter_182 na témže PC,
   spustit jednou `node tools/expiry_pilot.mjs seed shoutout-dev-46c81 <CI> --client-ready=8c0d12e`.
   Začátek zvolit přibližně 20 s po celé minutě, aby po termínu zbyl
   prostor před dalším během údržby. Ověřit archivní vazby a termíny.
   Při nejasném výsledku použít pouze `status`, bez opakování zápisu.
3. V posledních dvou minutách v jedné viditelné kartě obnovit feed
   tlačítkem a otevřít jen „MVP expirace A 8c0d12e“. B neotvírat.
   V konzoli jednou spustit `build/expiry-pilot-8c0d12e/open.js`.
   Při blokovaném vložení nepokračovat. Po `READY` zůstat na detailu
   a sledovat, zda se text při expiraci skryje bez zásahu. Teprve po
   `RESULT` či `FAILED` předat tento řádek a pozorování obrazovky.
   Při přerušení zaznamená sonda druh události, pokud jej zná.
4. Nezávisle na odpovědi uživatele krátce po termínu a pak po zásahu údržby
   ověřit `node tools/expiry_pilot.mjs status shoutout-dev-46c81 <CI>`.
   [Porovnání](../../tools/expiry_pilot.mjs) `classifyOpenExpiry(status, report)`
   vyžaduje stejný vzorek a termín, ověření hodin podle uloženého dokladu,
   čtyři archivní vazby a snímek dosud nezměněných aktivních zdrojů
   po skončení veřejných čtení. Počítá s rezervou 1 500 ms na obou
   koncích intervalu. Pozdější čas změny sám nedokládá první změnu.
   Úspěch vyžaduje šest odmítnutí, B bez kopie v cache a dostupnost
   soukromé odpovědi účastníkovi. Při vydání veřejného obsahu zaznamenat
   konkrétní cestu bez textu. Při nejasném časování bod ponechat otevřený.
5. Odstranit místní `open.js` po ověření shody a zachovat `intent.json`.
   Oba Shouty mají běžných sedm dní historie a dalších 60 dní archivu.
   [Novou relaci a historii autora](#dev-expiry-client) znovu netestovat.

**Místní ověření.** Prošlo 23 cílených testů a dvě integrační kontroly
v emulátoru, včetně odlišení starého příkazu, souběhu a ztracené odpovědi.
Při samostatném přirozeném vypršení v emulátoru se otevřenému klientovi
od +2 003 do +2 158 ms vrátily A, B bez kopie v cache, komentář a jeho
seznam. Obě veřejné transakce byly odmítnuté. V nové relaci se od +2 197
do +2 412 ms odmítlo všech šest čtení. Soukromá odpověď byla v obou
případech dostupná účastníkovi. Autor přečetl všechny čtyři dokumenty.
Z těchto místních výsledků nelze určit chování služby v DEV.

<a id="dev-expiry-open-result"></a>
#### Výsledek otevřené relace v DEV · 28. 12. 2026

**Ověřeno v Chromu.** Ve vzorku `8c0d12e` server odmítl všech šest
veřejných čtení po expiraci ještě před zásahem údržby. Uživatel pod
Bright_Otter_182 potvrdil, že z otevřeného detailu A bez zásahu zmizel
veřejný text i komentář a soukromá odpověď zůstala viditelná.

[Úplné CI 52325967633](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52325967633)
ověřilo nástroj ze zdroje `4896450f17c2fe21007c4b66937899b60f681569`.
V projektu `shoutout-dev-46c81` odpovídaly web i pravidla
[prvnímu průchodu](#dev-expiry-result). Bez nového nasazení.
Po kontrole účtů, poboček, volných cest a připravenosti klienta vznikly
pouze dva Shouty, jeden veřejný komentář a jedna soukromá odpověď u A.

| Čas UTC nebo odstup od společného termínu | Ověřeno |
|---|---|
| 15:59:18,059 → 16:14:18,059 | Zápis potvrzen v 15:59:21,941. Při kalibraci byl čas PC o 2 938 ms napřed. |
| −141 s | Klient v otevřeném detailu A ohlásil připravenost. B nebyl otevřen. |
| +2,008 až +2,746 s | Server odmítl přímá čtení B, A a komentáře, dotaz na komentář i samostatné transakce pro A a komentář. Obě odpovědi HTTP 403 při transakcích byly očekávané. Transakce účastníka poté získala soukromou odpověď ze serveru. |
| +10,038 a +25,850 s | Oba serverové snímky potvrdily nezměněné zdroje, A i B stále ve stavu `active`, čtyři archivní vazby a shodu kalibrace hodin. Pro každý snímek vyšlo `classifyOpenExpiry` jako `public-denied` i s rezervou 1 500 ms na obou koncích intervalu. |
| +51,445 a +51,741 s | Údržba změnila B a poté A na `expired`. |
| +60,066 s | Potvrzeny oba stavy a všechny čtyři archivní vazby. Historie do 4. 1. 2027, archiv do 5. 3. 2027, vždy 16:14:18,059 UTC. Budoucí výmaz zatím nebylo možné pozorovat. |

**Meze důkazu.** V mezipaměti chyběl B, kopie dříve načteného komentáře
v ní zůstala. Zkouška potvrzuje skrytí textu a odepření nového čtení
ze serveru. Fyzický výmaz místní kopie ani nepřerušené síťové spojení
nedokládá. Odlišný výsledek emulátoru se v této relaci v DEV neprojevil.
Po ověření shody byl místní `open.js` odstraněn. Doklady obou pokusů
zůstaly zachované bez UID.

### Navržené společné úseky

1. **Přednostně přístup k datům.** [Otevření aktivního cíle oznámení](../operations/WEB_REGRESSION_2026-12-13.md#business-inbox-result-dec28) ověřeno v DEV. Oddělení varování a interního postihu ověřeno [v emulátoru](../operations/WEB_REGRESSION_2026-12-13.md#regional-warning-dec28) i [pod účtem příjemce v DEV](../operations/WEB_REGRESSION_2026-12-13.md#warning-recipient-dev-dec29). Při [přepnutí účtu](../operations/WEB_REGRESSION_2026-12-13.md#session-fix-dec28) i [odebrání role](../operations/WEB_REGRESSION_2026-12-13.md#role-fix-dec29) ověřeno uzavření původního podkladu místně. Zjistit skutečný rozsah dřívějšího nasazení a dopad podle dostupných dokladů. Případný incident vyhodnotit podle oddílu 6.
2. **Životní cyklus a poskytovatelé.** Souběžně doplnit firmu, kontakty, první země, velikost skupiny a smlouvy. Změřit úložiště prohlížeče, předání, lhůty a výmaz všech kopií i s restartem, chybou a obnovou. Uzavřít posouzení rizik, oprávněných zájmů, věku a soukromých kopií. Nové délky uchování ani nové sběry nejsou schválené.
3. **Texty, formuláře a obsluha.** Podle výsledku dopracovat úplnou českou verzi včetně práv, odpovědnosti a změn, právní kontrolu a překlady pro všech deset jazyků. Připravit veřejné informace před sběrem, kontaktní místa, hlášení, potvrzení, výsledky a přezkum. Vyzkoušet cvičný přístup, opravu, přenos, námitku, výmaz a incident včetně účtu bez přístupu. Sloučit ruční ověření do jednoho bloku.
4. **Schválená verze a přechod.** Sladit [klienta](../../lib/legal_policy.dart), [produkční profil](../../lib/production_profile.dart), [backend](../../functions/legal_policy.js), pravidla a obsah ve všech jazycích. Rozlišit změnu podmínek, oznámení změny soukromí a nové volitelné souhlasy. Doklad staré verze nepřepisovat. Otestovat staršího klienta, přijetí, odmítnutí, odhlášení, smazání a návrat. Verzi ani datum aktivace neurčovat před schválením.

**Co uzavře MVP-21.** Skutečná firma a otestované kontakty, doložená právní kontrola finálních veřejných textů proti ověřenému chování a přijatý postup pro práva lidí s určenými odpovědnostmi. Dosavadní analýza poskytuje podklady pro všechny tři části. Žádnou sama neuzavírá.
