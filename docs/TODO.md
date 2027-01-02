# ShoutOut – priority a milníky

Aktualizováno 2. ledna 2027. Tento přehled určuje pořadí otevřené práce.
Aktuální kód a ověřené nasazení jsou v [PROJECT_STATUS](PROJECT_STATUS.md),
podrobné úkoly v [BACKLOG](BACKLOG.md), podmínky serverových milníků v
[MVP_SERVER_PLAN](MVP_SERVER_PLAN.md). Neobsahuje chronologii rolloutů.

## Postup

### Postup do MVP

<!-- progress:mvp:start -->
`██████████████████████████████░░░░░░░░░░` **75,04 %** — 180 097 / 240 000 bodů

Hotovo **271/303** úseků. Dokončeno **13/24** milníků. Rozpracováno 8.
<!-- progress:mvp:end -->

Stupnice započítává i doložené podúseky otevřených milníků. Celé milníky a
startovní brána se tím neobcházejí. [Evidence a pravidla](PROGRESS.md).

### Postup celého backlogu

<!-- progress:backlog:start -->
`██████████████████████████████░░░░░░░░░░` **76,54 %** — 1 331 998 / 1 740 288 bodů

Hotovo **385/490** úseků. Dokončeno **122/160** položek BL. Rozpracováno 6.
<!-- progress:backlog:end -->

Celkový postup zahrnuje všechny milníky MVP i práci po MVP.
[Společné úseky se počítají jen jednou](PROGRESS.md#započtení-mvp-do-celého-backlogu).
Malý posun je vidět v bodech, i když se zaokrouhlené procento nezmění.

## Nejbližší práce

1. **MVP-17 – oprávnění a audit.** Podle [matice kontrol](operations/WEB_REGRESSION_2026-12-13.md#moderation-matrix-dec30)
   jsou doložené filtry, návaznost rozhodnutí i historie postihů.
   [Povinný audit a oprava náhledu polohy](operations/WEB_REGRESSION_2026-12-13.md#moderation-repair-dec30)
   jsou [nasazené v DEV](operations/WEB_ENVIRONMENTS.md#technical-logs-dev).
   [Přímý vstup rolí 1–4](operations/WEB_REGRESSION_2026-12-13.md#moderation-entry-dec30)
   dopadl podle očekávání. Navazující
   [hledání obcí podle hranice kraje](operations/WEB_REGRESSION_2026-12-13.md#staff-city-search-dec30)
   je [nasazené v DEV](operations/WEB_ENVIRONMENTS.md#staff-city-search-dev).
   [Moderátor a senior](operations/WEB_REGRESSION_2026-12-13.md#moderation-staff-dec30)
   potvrdili nabídku bez dohledu a náhled místa. [Administrátor a vlastník](operations/WEB_REGRESSION_2026-12-13.md#moderation-privileged-dec31)
   ověřili náhled, dohled s auditem i pokyny. [Přímý vstup TestAdmin a změna účtu ve dvou kartách](operations/WEB_REGRESSION_2026-12-13.md#moderation-switch-dec31)
   prošly. [Opravu zamykání](plans/MODERATION_QUEUE_COMPLETENESS.md#target-lock-dec31)
   ověřil [emulátor](operations/WEB_REGRESSION_2026-12-13.md#moderation-lock-dec31).
   Po [nasazení do DEV](operations/WEB_ENVIRONMENTS.md#moderation-case-lock-dev)
   zbývá [ověřit společně](operations/WEB_REGRESSION_2026-12-13.md#moderation-lock-pilot)
   místo publikace po náhledu a hranice přístupu
   k podkladu a rozhodnutí mimo oblast i vůči stejné nebo vyšší roli.
   Produkční aktivace má samostatnou podmínku.
2. **MVP-15 – ochrana registrací.** [Ochrana úložiště a předání v DEV](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#dev-handover-drill)
   i [nácvik převzetí v Cloud Shellu](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#rehearsal-dec31)
   prošly včetně úklidu. [Místní příprava auditu](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#live-audit-preparation)
   ověřila shodu relací, cíl obnovy a zachování Systémového dohledu.
   Po [úklidu prvního pokusu](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#cleanup-result-jan1)
   prošel [živý audit](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#pilot-result-jan1)
   včetně ověření e-mailu, resetu, přihlášení a návratu webu i tří režimů.
   [Doručení v DEV](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#notification-delivery-jan1) je ověřené a tři pravidla jsou aktivní.
   [Samostatné zapnutí a návrat](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#enforcement-local-jan1)
   prošly místně. [Business registrace v Safari na iPhonu](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#safari-business-jan1)
   prošla včetně zrušení žádosti a úklidu. Na [srovnání auditů](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#comparison-jan1)
   navázalo [místní ověření Firestore](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#firestore-readiness-jan1).
   [Návrat po přerušení](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#firestore-interrupt-jan1)
   a [porovnání čtení během vynucení v DEV](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#firestore-retry-jan2) prošly.
   Všechny tři režimy jsou opět OFF.
   [Místní kontroly Auth](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#auth-readiness-jan2)
   prošly včetně [návratu po výpadku](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#auth-window-jan2).
   Po samostatném schválení v DEV společně ověřit vynucení Auth,
   e-mailové odkazy, obnovení relace a úklid účtů.
   Pro e-mailovou reCAPTCHA stále chybí podklady k volbě prahu.
3. **MVP-17 a 18 – společné průchody.** [Pokyny pro Business](operations/WEB_REGRESSION_2026-12-13.md#moderation-privileged-dec31)
   se otevřely oběma oprávněným rolím. [Zamítnutí a pozastavení firmy](operations/WEB_REGRESSION_2026-12-13.md#business-suspension-review-dec30)
   je doloženo. Produkční akceptace zůstává samostatná.
   [Regionální rozhodnutí v emulátoru](operations/WEB_REGRESSION_2026-12-13.md#regional-warning-dec28)
   prošlo. [Oprava přepínání účtů](operations/WEB_REGRESSION_2026-12-13.md#session-fix-dec28)
   prošla [ve dvou místních kartách](operations/WEB_REGRESSION_2026-12-13.md#session-tabs-dec28).
   [Uzavření dialogu a odmítnutí pozdních odpovědí po odebrání role](operations/WEB_REGRESSION_2026-12-13.md#role-fix-dec29) ověřeno místně.
   [Obě opravy jsou na webu DEV](operations/WEB_ENVIRONMENTS.md#staff-access-dev).
   [Přepínání účtů a varování](operations/WEB_REGRESSION_2026-12-13.md#web-regression-complete-dec29)
   v DEV už neopakovat. [Zrušení dočasného postihu](BACKLOG.md#bl-153)
   je doložené.
4. **MVP-21 a 22 – provozní příprava.** V DEV je ověřená expirace
   [v otevřené relaci před údržbou](plans/MVP_21_LEGAL_REVIEW.md#dev-expiry-open-result)
   i [v nové relaci po údržbě včetně historie autora](plans/MVP_21_LEGAL_REVIEW.md#dev-expiry-client).
   [Příjemce načetl vlastní varování bez přístupu k internímu postihu](operations/WEB_REGRESSION_2026-12-13.md#warning-recipient-dev-dec29).
   [Úklid pěti starších kopií názvů v DEV](plans/MVP_21_LEGAL_REVIEW.md#notification-cleanup-dev)
   je ověřený. Samostatně posoudit dřívější dopad.
   [Fronta podpory a výmaz příloh jsou v DEV](operations/FIREBASE_STORAGE_SETUP.md#bug-report-dev-result).
   V jednom průchodu ověřit přístup moderátora a administrátora, zmizení
   obrázku při expiraci a dobu do výmazu dokumentu i obou souborů.
   Navázat na [měření před přihlášením](plans/MVP_21_LEGAL_REVIEW.md#entry-storage-dec28)
   a sjednotit [kontakty v překladech](plans/MVP_21_LEGAL_REVIEW.md#contact-check-dec28).
   [Vlastní stránka odkazů v deseti jazycích je v DEV](operations/WEB_ENVIRONMENTS.md#auth-action-dev-jan1).
   V MVP-11 zbývá přepnout adresu a ověřit skutečné e-maily.
   Podle [kontrolního seznamu](plans/MVP_21_LEGAL_REVIEW.md#development-checklist)
   doplnit provozovatele, podporu a postup vyřízení žádostí. Finální verzi
   před spuštěním [projednat s právníkem](plans/MVP_21_LEGAL_REVIEW.md#counsel-review).
   Připravit dohled, rozpočet, zálohování, obnovu a návrat podle
   [startovní brány](LAUNCH_READINESS.md).
5. **Závěr vývoje.** Po dokončení funkcí a bezpečnostních kontrol provést
   [optimalizaci výkonu a nákladů](operations/MVP_FINAL_OPTIMIZATION.md)
   včetně [úpravy psaní komentářů a odpovědí](operations/MVP_FINAL_OPTIMIZATION.md#comment-writing).
   Poté společně prověřit výslednou verzi v DEV. Zátěžová kampaň je zrušená.
6. **Produkční ověření a vydání.** Teprve poté dokončit oddělení prostředí,
   doručování e-mailů, provozní ověření serveru a přijetí zbývajících
   milníků. Ověřit CI a produkční sestavení, vyřešit blokující vady
   a projít [rozhodnutí o vydání](LAUNCH_READINESS.md#application-before-production).

## Hranice MVP

Cílem je veřejný web pro osobní a Business účty včetně moderace. Patří sem
registrace, profil, feed, synchronizace přečtení, tvorba a životní cyklus
obsahu, interakce, ruční schvalování firem, pobočky a loga.
Business účet je zdarma. [Prémium](plans/BUSINESS_BRANCH_PREMIUM.md)
se v MVP odemyká ručně pro jednotlivé pobočky.

Vývoj běží v `shoutout-dev-46c81`. [Produkční cíle a oddělení webů](operations/WEB_ENVIRONMENTS.md)
rozlišují aplikaci `go.shoutout-app.eu` a prezentaci `shoutout-app.eu`.
Příprava domény sama veřejné vydání neuzavírá.

Číslování a původní kritéria zůstávají stabilní. Původních sedm jazyků
v MVP-07 rozšířil audit v [MVP-19](#mvp-19) na deset. U otevřeného milníku
lze hotové dílčí kroky dohledat v [podrobné stupnici](PROGRESS.md).

### Původní základ MVP (9 milníků)

1. ✅ <a id="mvp-01"></a> Základní registrace, ověření e-mailu, právní souhlas a profil.
2. ✅ <a id="mvp-02"></a> Lokální feed, vytvoření a životní stav Shoutu.
3. ✅ <a id="mvp-03"></a> Komentáře, odpovědi, reakce, ukládání, blokace a hlášení.
4. ✅ <a id="mvp-04"></a> Veřejné profily, Follow a oznámení uvnitř aplikace.
5. ✅ <a id="mvp-05"></a> Business registrace, pobočky a důvěryhodná ruční aktivace s auditem.
6. ✅ <a id="mvp-06"></a> Moderátorské rozhraní, role, regionální rozsahy a základní Rules ochrana.
7. ✅ <a id="mvp-07"></a> Web jako funkční vývojový cíl se sedmi jazyky.
8. ✅ <a id="mvp-08"></a> Automatické Flutter a Firestore Rules testy zapojené do CI.
9. ✅ <a id="mvp-09"></a> Připravit `go.shoutout-app.eu` a Hosting pro aplikaci odděleně od
   stávající prezentace. Ověřeno 25. října 2026: samostatný site, propojená
   webová aplikace, DNS a aktivní HTTPS. Produkční release patří do navazujících
   milníků a zatím není nasazený.

### Navazující milníky před MVP (15)

1. ⬜ <a id="mvp-10"></a> Nakonfigurovat aplikaci ve stávajícím projektu `shoutout-production-a1b34`,
   oddělit její Hosting site od vstupní stránky a bezpečně oddělit vývojová
   a produkční data i nástroje.
2. ⬜ <a id="mvp-11"></a> Ověřit doručitelnost e-mailů, produkční Auth domény, Action URL a šablony.
3. ✅ <a id="mvp-12"></a> Ověřit polohu, feed a publikování v mobilním i desktopovém prohlížeči
   mimo Litoměřice.
4. ✅ <a id="mvp-13"></a> Nasadit geografické obohacení, provést backfill a ověřit regionální data
   potřebná pro stávající moderaci.
5. ⬜ <a id="mvp-14"></a> Automatizovat expiraci Shoutů, mazání podkolekcí a dokončení 60denní
   retence účtu.
6. ⬜ <a id="mvp-15"></a> Dokončit webový App Check a ochranu registrace; vynucení zapnout až po
   ověření metrik.
7. ⬜ <a id="mvp-16"></a> Zavést důvěryhodnou serverovou bránu pro zápisy obsahu, čítače, polohu,
   idempotenci a limity proti spamu.
8. ⬜ <a id="mvp-17"></a> Dopracovat bezpečné moderátorské operace a jejich audit pro veřejný web,
   včetně zamítnutí a pozastavení Business účtů.
9. ⬜ <a id="mvp-18"></a> Serverově vynutit pravidla současných bezplatných Business funkcí a
    zachovat oddělení oprávnění od budoucí ceny.
10. ✅ <a id="mvp-19"></a> Dokončit audit překladů, přístupnosti a rozložení webu v mobilní i
    desktopové šířce pro všech deset jazyků.
11. ✅ <a id="mvp-20"></a> Projít všechny webové ruční regresní scénáře běžného, Business i
    moderačního účtu včetně pomalé nebo přerušované sítě.
12. ⬜ <a id="mvp-21"></a> Doplnit skutečného provozovatele, podporu, právní kontrolu a proces práv
    subjektů údajů.
13. ⬜ <a id="mvp-22"></a> Nastavit monitoring, rozpočty, kvóty, zálohy, obnovu, rollback a
    provozní metriky; na konci MVP dokončit cílenou optimalizaci výkonu a nákladů.
14. ⬜ <a id="mvp-23"></a> Spustit CI a produkční webový build a odstranit blokující vady.
15. ⬜ <a id="mvp-24"></a> Splnit webovou rozhodovací bránu v `docs/LAUNCH_READINESS.md` a výslovně
    přijmout nebo odstranit zbývající rizika.

### Práce po MVP

- [Omezení opakovaných výzev k povolení polohy](BACKLOG.md#bl-043)
  při dalším spuštění aplikace.
- [Registrace a přihlášení přes Google a Apple](plans/SOCIAL_SIGN_IN.md),
  ověřování telefonem a interaktivní průvodce.
- [Předplatné Business](plans/roadmap/BUSINESS_MONETIZATION.md) pro vybrané
  pobočky, platba kartou přes Stripe, měsíční fakturace a statistiky propagace.
  Větší dosah a zvýhodnění Founder zůstávají k rozhodnutí.
- [Fotografie přes Cloudflare R2](plans/roadmap/SHOUT_PHOTOS_R2.md)
  a [osobní přehled soukromých odpovědí](plans/roadmap/PRIVATE_REPLY_HISTORY.md).
- [Zapojení měst, obcí, úřadů a státních institucí v Evropě](plans/roadmap/PUBLIC_INSTITUTIONS_EU.md).
- [Vydání pro Android a iOS](plans/roadmap/MOBILE_DISTRIBUTION_PLAN.md),
  push oznámení, rozesílání sledujícím a [gamifikace](plans/roadmap/GAMIFICATION_MODEL.md).

Business tokeny ani ověřování firem přes registry se neplánují.
Podrobnosti a další schválené položky zachovává [backlog](BACKLOG.md).

## Další otevřené oblasti

- [Produkce, App Check, antispam, moderace, retence, monitoring a závěrečná kontrola](MVP_SERVER_PLAN.md).
- [Produktové, grafické, překladové a Business podúkoly včetně všech původních checkboxů](BACKLOG.md).
- [Prezentační web a www přesměrování](BACKLOG.md#prezentační-web-před-mvp).
- [Povinná předstartovní brána](LAUNCH_READINESS.md).
- [Význam štítků a historická rozhodnutí](archive/README.md).

## Údržba dokumentace

Nový požadavek zařadit do [backlogu](BACKLOG.md). Důkaz o dokončení patří
do příslušného plánu a [evidence](progress.json). V tomto přehledu ponechat
otevřené priority a milníky. [Pravidla aktualizace](DOCUMENTATION_MAINTENANCE.md)
a [původní přehledy](archive/README.md#overview-2026-12-22).
