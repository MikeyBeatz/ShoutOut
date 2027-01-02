# ShoutOut – aktuální stav pro navázání práce

Aktualizováno 2. ledna 2027. [Priority a milníky](TODO.md) ·
[Dokumentace](README.md) · [Podmínky vydání](LAUNCH_READINESS.md)

## Další konkrétní krok

**MVP-15 – ochrana registrací.** [Živý audit v DEV](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#pilot-result-jan1)
potvrdil registraci, ověření e-mailu, obnovu hesla a přihlášení.
Původní web a tři režimy OFF jsou ověřené. [Upozornění v DEV](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#notification-delivery-jan1)
jsou aktivní. [Místní model tří ochran](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#enforcement-local-jan1)
ověřil oddělené zapnutí a návrat. Prošlo 228 cílených testů a 79 scénářů
v Chromu proti simulacím. [Business registrace v Safari na iPhonu](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#safari-business-jan1)
prošla včetně obnovy hesla a zrušení čekající žádosti. Účet byl odstraněn.
[Srovnání tří auditů](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#comparison-jan1)
ukázalo devět skóre v jediném pásmu. Práh blokování podle nich nelze určit.
[Ověření Firestore](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#firestore-readiness-jan1)
prošlo místně včetně obnovy spojení, změny účtu a převzetí po pádu procesu.
[Návrat přes Cloud Shell](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#firestore-shell-jan1)
prošel 52 místními kontrolami a [úplným CI](https://github.com/MikeyBeatz/ShoutOut/actions/runs/53200976878).
Po [přerušení prvního pokusu](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#firestore-interrupt-jan1)
[nový průchod v DEV](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#firestore-retry-jan2) ověřil, že Firestore během vynucení
přijal čtení vlastního profilu s App Check a odmítl je bez něj.
Po návratu do OFF prošly obě čtení. Doklad je uzavřený, web se nezměnil.
[Vynucení App Check pro Auth v DEV](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#auth-result-jan2)
odmítlo dotaz bez App Check. Po návratu do OFF stejný dotaz ještě několik
minut selhával, potom prošel. V Chromu prošla osobní i Business registrace
a obě dočasné identity byly odstraněny. Opět běží původní web.

**Místní práce 2. ledna.** [Rozbor podle operací](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#risk-review-jan2)
porovnal tři hranice. Všech devět výsledků je stále v jednom pásmu.
[Společný čítač tvorby](MVP_SERVER_PLAN.md#content-window-jan2) jde zapnout
jen v testu. Prošlo 265 kontrol nástrojů, 12 jednotkových a 52 integračních
kontrol tvorby. [Vzorové kontakty](plans/MVP_21_LEGAL_REVIEW.md#contact-check-dec28)
souhlasí v deseti jazycích. Prošlo 18 testů Flutteru, šest variant překladače
a 66 scénářů [SDK v Chromu](plans/MVP_21_LEGAL_REVIEW.md#auth-storage-jan2).
Emulátory ověřily [úklid příloh](operations/FIREBASE_STORAGE_SETUP.md#attachment-measurement-jan2)
i [obnovu po výmazu](MVP_SERVER_PLAN.md#restore-erasure-jan2).
Bez nasazení nebo změny účtů. Další krok je určit skutečnou podporu,
odpovědnost za [žádosti](plans/MVP_21_LEGAL_REVIEW.md#rights-drill-jan2)
a podmínky reprezentativního měření. Doručení na Email.cz je odložené.

**MVP-21 a 22 – diagnostika a obnova, místně 2. ledna.**
[Ochrana záznamů a hlášení problémů údržby](MVP_SERVER_PLAN.md#maintenance-signals-jan2)
prošla 129 testy Flutteru, 58 kontrolami přístupu k diagnostice,
31 testy serveru a sedmi kontrolami údržby v emulátoru.
[Obnova po restartu](MVP_SERVER_PLAN.md#restore-restart-jan2) ověřila výmaz
příloh a odebrání přístupu. Bez nasazení nebo změny lhůt. Zbývá provozní
ověření [předání incidentu](operations/SETUP_AND_OPERATIONS.md#maintenance-incident-jan2)
a skutečné zálohy včetně návaznosti na Auth.

**MVP-11 a 21 – e-mailové odkazy v DEV.**
[Vlastní stránka](operations/REGISTRATION_AUTH_COMPATIBILITY_2026-12-17.md#action-local-jan1)
má deset jazyků, minimum deseti znaků a návrat při výpadku knihoven.
Prošlo 14 cílených kontrol a 28 scénářů v Chromu. [Úložiště](plans/MVP_21_LEGAL_REVIEW.md#action-storage-jan1)
jsme měřili se simulovanými službami. Po [úplném CI a vydání v DEV](operations/WEB_ENVIRONMENTS.md#auth-action-dev-jan1)
prošla kontrola neúplného odkazu ve všech deseti jazycích.
Skutečné e-maily v DEV dál vedou na stránku Firebase.

## Stav kontrol v DEV

**MVP-17 – moderace.** [Průchod v DEV](operations/WEB_REGRESSION_2026-12-13.md#moderation-region-dec30)
uzavřel BL-149, BL-150 a BL-152. Prošly [filtry `CZ` a `CZ-42`](plans/GEOGRAPHY_MVP_READINESS.md#report-region-dec29),
skrytí komentáře, předání seniorovi i odmítnutí dalšího hlášení po schválení.
Autor Shout smazal, historie i archiv souhlasí a fronta je prázdná.
[Průchod na dočasném účtu](operations/WEB_REGRESSION_2026-12-13.md#sanctions-dev-dec30)
uzavřel [BL-148](BACKLOG.md#bl-148) a [BL-151](BACKLOG.md#bl-151).
Obě omezení tvorby i oba zákazy účtu byly zrušeny, audit souhlasí
a po každém zákazu se vrátil feed. Autor smazal testovací Shout i účet.
Archivace skončila, fyzický výmaz má původní lhůtu.

[Matice ruční regrese](operations/WEB_REGRESSION_2026-12-13.md#moderation-matrix-dec30)
rozlišuje už doložené průchody od otevřených kontrol bez změny vah milníků.
Místně na `aa5a731` prošly [kontroly pozastavení firmy pro BL-081](operations/WEB_REGRESSION_2026-12-13.md#business-suspension-review-dec30)
včetně pobočkového prémia. Produkční průchod MVP-18 zůstává otevřený.

**[Dohled a náhled polohy](operations/WEB_REGRESSION_2026-12-13.md#moderation-repair-dec30).**
Po místních kontrolách a úplném CI je [v DEV ověřený zdroj `9b041d5`](operations/WEB_ENVIRONMENTS.md#technical-logs-dev).
Rules uzavřely přímé čtení chyb, `getTechnicalLogPage` vyžaduje audit
a web ruší zastaralé výběry místa. Společná místní zkouška použila
šest rolí a pravidla vydání. V DEV prošlo odmítnutí bez přihlášení
a kontrola obou motivů úvodní obrazovky. [Přímý odkaz](operations/WEB_REGRESSION_2026-12-13.md#moderation-entry-dec30)
odmítl role 1–2 a otevřel správu rolím 3–4. Nepřibyl audit dohledu.
[Vyhledávání obcí podle hranice kraje](operations/WEB_REGRESSION_2026-12-13.md#staff-city-search-dec30)
prošlo místně 94 testy a kontrolou 22 odpovědí Geoapify.
[Web `0c7116b` je po úplném CI ověřený v DEV](operations/WEB_ENVIRONMENTS.md#staff-city-search-dev).
[Moderátor a senior](operations/WEB_REGRESSION_2026-12-13.md#moderation-staff-dec30)
viděli šest sekcí bez dohledu. Výběr Siřejovic, zrušení bodu i přepnutí
z kraje na celé Česko prošly bez změny oprávnění a bez auditu dohledu.
Ve [společném průchodu](operations/WEB_REGRESSION_2026-12-13.md#moderation-session-dec30)
TestAdmin a TestOwner ověřili náhled, dohled i pokyny pro Business.
[Server potvrdil](operations/WEB_REGRESSION_2026-12-13.md#moderation-privileged-dec31)
sedm přístupů administrátora, dva vlastníka a nezměněná oprávnění všech čtyř rolí.
[Změnu rozměrů a obrys karty](operations/WEB_REGRESSION_2026-12-13.md#review-layout-dec31)
se podařilo zopakovat místně. [Přímý vstup TestAdmin a změna účtu ve dvou kartách](operations/WEB_REGRESSION_2026-12-13.md#moderation-switch-dec31)
prošly. Chrome nenabídl návrat přes historii.

**[Zámek odmítnutého postihu](plans/MODERATION_QUEUE_COMPLETENESS.md#target-lock-dec31).**
V emulátoru se podařilo zopakovat obě chyby. Po opravě prošlo
[67 cílených testů](operations/WEB_REGRESSION_2026-12-13.md#moderation-lock-dec31).
[V DEV z 0ede102](operations/WEB_ENVIRONMENTS.md#moderation-case-lock-dev)
je po úplném CI ověřeno pokračování i zahájení rozhodnutí.
Ve [společném průchodu](operations/WEB_REGRESSION_2026-12-13.md#moderation-lock-pilot)
se po výběru Siřejovic u všech čtyř rolí uložil bod z prohlížeče po
zaokrouhlení. TestAdmin ověřil publikaci v Drážďanech. Server uložil
`DE` bez kódu Saska. V [kontrole oprávnění](operations/WEB_REGRESSION_2026-12-13.md#moderation-boundary-dev)
senior nemohl otevřít německý podklad ani zahájit rozhodnutí. Moderátor
přečetl český podklad, ale nemohl udělit varování seniorovi. Vlastník
oba případy uzavřel bez postihu. Fronta je prázdná, role zůstaly stejné.
Po smazání všech čtyř Shoutů jejich autory souhlasila sedmidenní historie,
archivy, lhůty, obě rozhodnutí i tři audity čtení. Dva účty stejné úrovně
ověřil pouze emulátor. V MVP-17 zbývá samostatná produkční aktivace.

**[Čitelnost omezení a vysvětlení chyby](operations/WEB_REGRESSION_2026-12-13.md#restriction-feedback-dec30).**
Místně prošlo 52 testů a analýza. Po úplném CI byl vydán a ověřen
[web DEV `dfcd955`](operations/WEB_ENVIRONMENTS.md#restriction-feedback-dev).
Přihlášený test postihů proběhl na předchozí verzi `f75ae2b`.

**[MVP-12](TODO.md#mvp-12) je dokončený.** Na mobilní ověření navázal
[Chrome se simulovanou polohou v Ústí](operations/WEB_REGRESSION_2026-12-13.md#desktop-location-dec30).
Na [webu DEV `f75ae2b`](operations/WEB_ENVIRONMENTS.md#nearby-dev) uživatel
potvrdil „V okolí“. Uložený bod na tři desetinná místa byl přibližně
39,5 m od bodu feedu. Geoapify nově rozpoznalo Ústecký kraj.

**MVP-17/20/21 – společnou opravu moderace má [web DEV](operations/WEB_ENVIRONMENTS.md#staff-access-dev).**
[Odebrání role](operations/WEB_REGRESSION_2026-12-13.md#role-fix-dec29)
nyní zavře i dialog a zahodí rozepsanou poznámku. Opožděná odpověď
nevrátí podklad ani při okamžitém obnovení role. Ve Flutteru prošlo
12 scénářů se starší frontou a 16 se serverovou, v izolovaném Chromu
všech sedm scénářů se simulovanými službami.

[Oddělení účtů](operations/WEB_REGRESSION_2026-12-13.md#session-fix-dec28)
prošlo 196 cílenými klientskými testy. [Regionální oprávnění a varování](operations/WEB_REGRESSION_2026-12-13.md#regional-warning-dec28)
prošla v emulátoru (53 testů). [Dvě karty](operations/WEB_REGRESSION_2026-12-13.md#session-tabs-dec28)
ověřeny místně. [Verze `4bbd2c5`](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52417184396)
sloužila k ověření varování.
[V DEV](operations/WEB_REGRESSION_2026-12-13.md#regional-warning-dev-dec29)
TestModerator udělil jediné varování bez omezení účtu. TestAdmin ověřil
historii, server potvrdil uzavření případu. [Příjemce](operations/WEB_REGRESSION_2026-12-13.md#warning-recipient-dev-dec29)
načetl vlastní varování, přístup k internímu postihu server zamítl.
Při odhlášení z druhé karty varování zmizelo a pod jiným účtem se nevrátilo.
Po smazání Shoutu autorem zůstala zachována historie, archiv i audit.

**MVP-20 – [obnova hesla v DEV](operations/WEB_REGRESSION_2026-12-13.md#business-email-inbox-dec28).**
Na webu `4006858` po přihlášení i po obnově hesla firma čekala bez role,
profilu a předčasných požadavků na feed a přečtení. Použitý odkaz byl
odmítnut. [Business část MVP-20 je uzavřená](operations/WEB_REGRESSION_2026-12-13.md#business-inbox-result-dec28).
Po přepnutí účtů se z oznámení otevřel aktivní komentář. Server potvrdil
přečtení bez kopie názvu či textu a následný úklid komentáře a Shoutu.
[Neplatný odkaz](operations/WEB_REGRESSION_2026-12-13.md#reset-invalid-dec28)
stránka ShoutOutu odmítla. Po [ověření přirozené expirace a zrušení účtu](operations/WEB_REGRESSION_2026-12-13.md#reset-expiry-dec29)
je uzavřena i regrese běžného účtu. Firebase zobrazila hlášku anglicky.
Jazyk aplikace se při žádosti o obnovu hesla zatím nepředává.
[Upozornění Chromu u formulářů](operations/WEB_REGRESSION_2026-12-13.md#registration-autofill-dec28)
se podařilo zopakovat místně, všech pět kontrol heslových polí prošlo.

**MVP-21.** [Měření před přihlášením](plans/MVP_21_LEGAL_REVIEW.md#entry-storage-dec28)
zachytilo domény a úložiště v pěti načteních. [Kontrola kontaktů](plans/MVP_21_LEGAL_REVIEW.md#contact-check-dec28)
našla dvě chyby v pracovních překladech. Texty ani právní verze se nezměnily.

**Podpora v MVP-21.** Po [úplném CI pro `0324871`](https://github.com/MikeyBeatz/ShoutOut/actions/runs/53041584901)
je v [DEV ověřená fronta, pravidla, web a údržba](operations/FIREBASE_STORAGE_SETUP.md#bug-report-dev-result).
Emulátory ověřily šest rolí, expiraci i výmaz včetně opakování. V DEV
zbývá společný průchod s přihlášením, obrázkem a měřením výmazu.

**Expirace v DEV ověřena.** Po [úplném CI nástroje `4896450`](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52325967633)
na [stávajícím webu `4006858`](operations/WEB_ENVIRONMENTS.md#app-feedback-dev)
server odmítl všech šest veřejných čtení v [otevřené relaci před údržbou](plans/MVP_21_LEGAL_REVIEW.md#dev-expiry-open-result).
Veřejný text i komentář samy zmizely, účastník dál viděl soukromou odpověď.
Odlišné chování emulátoru se zde neprojevilo. [Nová relace po údržbě
a historie autora](plans/MVP_21_LEGAL_REVIEW.md#dev-expiry-client) prošly dříve.
Oba průchody jsou uzavřené bez nového nasazení.
[Psaní komentářů, tlačítko odeslání a skrytí pole v historii](operations/MVP_FINAL_OPTIMIZATION.md#comment-writing)
patří podle rozhodnutí vlastníka do závěrečné optimalizace před MVP.
Dřívější dopad zůstává k posouzení. Pro další změny platí
[kontrolní seznam pro vývoj](plans/MVP_21_LEGAL_REVIEW.md#development-checklist).
Finální verzi projde vlastník před spuštěním se svým právníkem.
[Fotografie](BACKLOG.md#bl-159) a [veřejné instituce](BACKLOG.md#bl-160)
zůstávají v plánu po MVP.

## Uzavřená síťová část MVP-20

**MVP-20 – [Chrome v DEV 27. 12.](operations/WEB_REGRESSION_2026-12-13.md#network-dec27).**
V prázdném feedu obnova při Slow 4G skončila po několika sekundách.
Offline se do sekundy ukázala chyba. Po návratu online se feed načetl
a při přepnutí účtu se změnil motiv. Při výpadku s jedním Shoutem zůstala
karta viditelná a po úspěšné obnově zmizela obecná hláška o chybě.
Uživatel testovací Shout smazal. Pro ověření pozice seznamu přijal
[automatický test se 70 kartami](../test/spatial_feed_view_test.dart).

Web DEV v [hláškách feedu](operations/WEB_REGRESSION_2026-12-13.md#feed-failure-messages)
rozlišuje výpadek připojení, překročení času a nedostupnost služby.
Nové texty se podle dohody samostatně ručně netestují.

## Co prošlo na webu

[MVP-19 je uzavřený](operations/WEB_REGRESSION_2026-12-13.md#manual-dec22).
Automatická kontrola pokryla deset jazyků. V Safari na iPhonu prošel start
bez „Log out“, omezení pohybu, první vstup do moderace po volbě angličtiny,
francouzštiny a češtiny i ovládání dialogu přezdívky s VoiceOver.
V Chromu prošla navigace klávesnicí při 125 % i změna účtu.
Česká výslovnost značky a návrhy vzhledu jsou zaznamenané u výsledku testu.

Uživatel potvrdil oba motivy soukromých odpovědí. Odpověď v běžném detailu
vidí účastníci. Nezúčastněný administrátor ji tam nevidí a veřejný čítač
komentářů se nezvýší. [Přístup při moderaci](reference/INTERNAL_MODERATION.md)
se posuzuje zvlášť podle hlášení.

<a id="posledni-overene-nasazeni"></a>

## Poslední ověřené nasazení

Poslední doložený stav jednotlivých částí projektu `shoutout-dev-46c81`.
Dne 22. 12. se při zkoušce předání změnila pouze ochrana úložiště DEV
a vznikla dočasná zkušební data. Po kontrole byla odstraněna.

| Část | Ověřený výsledek v DEV |
|---|---|
| Web | [2f30863, 1. 1. 2027](operations/WEB_ENVIRONMENTS.md#auth-action-dev-jan1) · [CI 53063280679](https://github.com/MikeyBeatz/ShoutOut/actions/runs/53063280679) · [Návrat 2. 1. 2027](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#auth-result-jan2) · Hosting `08c5e2f14ab64066`. Souhlasilo 68/68 veřejných souborů na web.app, 5/5 kontrolních na firebaseapp.com a cesta `/auth/action` na obou adresách. |
| Firestore Rules | [9b041d5, 30. 12.](operations/WEB_ENVIRONMENTS.md#technical-logs-dev) · Uzavřené přímé čtení chyb a zápis auditů. [Ochrana oznámení](operations/WEB_ENVIRONMENTS.md#notifications-dev), [ochrana čtení](plans/MVP_21_LEGAL_REVIEW.md#dev-release) a [AU-03](MVP_SERVER_PLAN.md#au03-dev) zůstaly zachované. |
| Functions | Dne 31. 12. ověřeno [rozhodování ve frontě z 0ede102](operations/WEB_ENVIRONMENTS.md#moderation-case-lock-dev). Dne 30. 12. ověřena [`getTechnicalLogPage` z 9b041d5](operations/WEB_ENVIRONMENTS.md#technical-logs-dev). Dne 29. 12. ověřeny [`createShout` z f75ae2b](operations/WEB_ENVIRONMENTS.md#nearby-dev) a [`enrichShoutGeography` a `cleanupOperationReceipts` z fc0a303](operations/WEB_ENVIRONMENTS.md#report-region-dev). Pro čtyři funkce oznámení platí [vydání z 28. 12.](operations/WEB_ENVIRONMENTS.md#notifications-dev), pro `getOwnShouts` [vydání z 27. 12.](operations/WEB_ENVIRONMENTS.md#mvp20-21-dev), pro `getLifecycleSourcePage`, `getSavedShouts` a `getFeedPage` [vydání z 23. 12.](plans/MVP_21_LEGAL_REVIEW.md#dev-release). |
| Storage | [Předání přes Cloud Shell](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#dev-handover-drill) · [CI 51177116926](https://github.com/MikeyBeatz/ShoutOut/actions/runs/51177116926) · `publicAccessPrevention=enforced`, verze metadat 4. Obě verze i doklad po zkoušce odstraněny. |
| Registrace | [Vlastní ochrana před vytvořením účtu](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-c90-result) zůstává aktivní. Po [ověření Firestore v DEV](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#firestore-retry-jan2) a [Auth](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#auth-result-jan2) jsou e-mailová reCAPTCHA i App Check pro Auth a Firestore v režimu OFF. |

[Konfigurace a návrat webu](operations/WEB_ENVIRONMENTS.md) ·
[App Check pro obsahové operace](operations/SETUP_AND_OPERATIONS.md#4-app-check).
Produkční webová aplikace dosud nebyla vydána.

## Stav přípravy auditu

**MVP-15.** [Převzetí v Cloud Shellu na PC](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#rehearsal-dec31)
prošlo při nácviku. [Opravu porovnávání času](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#pilot-reconciliation-jan1)
ověřilo 325 cílených testů a úplné CI zdroje `c77d57b`.
[Úklid prvního pokusu](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#cleanup-result-jan1)
zachoval původní neúspěšný výsledek. [Průchod v Chromu](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#pilot-result-jan1)
ověřil tři platné tokeny a verdikty i platná ověření App Check.
V cloudu nezůstala žádná z 25 dočasných verzí ani řídicí dokument.
Zkušební účet v Auth zanikl a jeho úklid dosáhl fáze `content-archived`.

[Tři pravidla upozornění](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#notification-delivery-jan1)
v DEV sledují za pět minut 10 požadavků, 3 odpovědi HTTP 403 a 2 odpovědi HTTP 5xx.
Vlastník potvrdil doručení zkušebního e-mailu. Dočasné pravidlo je odstraněné.

<a id="serverova-brana"></a>

## Stav implementace a otevřené části

| Oblast | Doložené chování a hranice ověření |
|---|---|
| Feed | [A0–A3 a B1–B4](plans/feed/B4_DEV_ROLLOUT.md#feed-final-acceptance-complete) včetně synchronizace přečtení, řazení, pohybu a novinek prošly v DEV. [Start po opravě](operations/FEED_STARTUP_VISIBILITY_2026-11-30.md#client-accepted) prošel na obou účtech. |
| Obsah | [Serverová brána](MVP_SERVER_PLAN.md#gateway) v DEV zajišťuje tvorbu Shoutů, komentářů a soukromých odpovědí, reakce, uložení, hlášení, mazání komentářů a Shoutů, čítače i opakování požadavků. [Uzavření přímých zápisů](MVP_SERVER_PLAN.md#au03-dev) dokončilo vývojovou část MVP-16. Zbývá produkční přijetí. |
| Moderace | [Fronta](plans/MODERATION_QUEUE_COMPLETENESS.md), [archivní podklad](plans/accounts/ARCHIVE_LEGACY_DEV_ASSESSMENT.md#archive-dev-pilot-results), [varování](operations/WEB_REGRESSION_2026-12-13.md#web-regression-complete-dec29) a [omezení i zákazy](operations/WEB_REGRESSION_2026-12-13.md#sanctions-dev-dec30) ověřeny v DEV. Zbývá uzavřít společnou regresi rolí a Business a později produkční aktivaci. |
| Business | [Ruční prémium](plans/BUSINESS_BRANCH_PREMIUM.md#branch-pilot-complete) a [50 Shoutů za 24 hodin s odstupem 2 minut](plans/BUSINESS_BRANCH_PUBLICATION_LIMITS.md#functional-pilot-complete) platí po pobočkách. [Dvě promo místa](plans/BUSINESS_PROMO_LIMIT.md) firma sdílí. [Pilot identity](plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#client-pilot-complete) je uzavřený. Celková regrese a přijetí zůstávají otevřené. |
| Geografie | MVP-12 prošel [na mobilu v Ústí včetně návratu do Litoměřic](operations/WEB_REGRESSION_2026-12-13.md#poloha-na-mobilním-webu-mimo-litoměřice) i [na počítači se simulovanou polohou](operations/WEB_REGRESSION_2026-12-13.md#desktop-location-dec30). [DEV obohacení a archivní vazby](plans/GEOGRAPHY_DEV_ROLLOUT.md#dev-pilot-complete) splnily MVP-13. |
| Životnost | [Serverová expirace](MVP_SERVER_PLAN.md#lifecycle), uzamčení interakcí a [archiv](plans/accounts/ARCHIVE_LEGACY_DEV_ASSESSMENT.md) jsou ověřené v DEV. Po skončení veřejné platnosti následuje 7 dní vlastní historie a 60 dní neveřejného archivu. Dřívější závazný termín účtu má přednost. |
| Smazání účtu | [Příprava, odstranění Auth a archivace](plans/accounts/README.md) mají vlastní kontroly. Stav `content-archived` ještě nepotvrzuje [konečný výmaz](plans/accounts/ACCOUNT_RETENTION_PURGE_PLAN.md). Zbývá produkční ověření životního cyklu. |

Závěrečná [optimalizace MVP](operations/MVP_FINAL_OPTIMIZATION.md) proběhne
před vydáním. Zátěžová kampaň je zrušená. [Odstavení starého projektu](operations/MVP_FINAL_OPTIMIZATION.md#oddělený-provozní-úklid)
nemá doložené dokončení. Produkční prostředí má vlastní [startovní bránu](LAUNCH_READINESS.md).

<a id="local-git-reconciliation"></a>

## Sjednocení místní dokumentace a Git historie

Aktuální přehledy a [evidence](progress.json) patří do [kořenového docs/](README.md).
[Místní výpočet celkového backlogu](PROGRESS.md#pevné-váhy-a-podúseky) zahrnuje
všechny úseky MVP. Test postupně ověřil přírůstky otevřených úseků v paměti.
Stavy úkolů, původní váhy a nasazení zůstaly beze změny.

[Historické podklady z 5. prosince](archive/LOCAL_DOCUMENTS_2026-12-05.txt)
a [úplné přehledy před zkrácením](archive/README.md#overview-2026-12-22)
zachovávají původní znění. Při pokračování se řiď [pravidly dokumentace](DOCUMENTATION_MAINTENANCE.md).
