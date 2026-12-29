# ShoutOut – aktuální stav pro navázání práce

Aktualizováno 29. prosince 2026. [Priority a milníky](TODO.md) ·
[Dokumentace](README.md) · [Podmínky vydání](LAUNCH_READINESS.md)

## Další konkrétní krok

**[Poloha osobních Shoutů a „V okolí“](plans/GEOGRAPHY_MVP_READINESS.md#nearby-dec29)
jsou [nasazené v DEV](operations/WEB_ENVIRONMENTS.md#nearby-dev).** Po úplném
CI zdroje `f75ae2b` prošlo ověření funkce `createShout` i webu. Nové osobní
Shouty mají souřadnice na tři desetinná místa. U známé vzdálenosti pod 100 m
karta zobrazuje „V okolí“. Pobočky ani starší body se nepřepočítávají.
Při [MVP-12](TODO.md#mvp-12) zbývá na počítači ověřit polohu před publikací
a zobrazení nové karty. Při vydání nevznikl další testovací obsah.

**[Region v moderaci](plans/GEOGRAPHY_MVP_READINESS.md#report-region-dec29) je v DEV.**
[Web a obě funkce](operations/WEB_ENVIRONMENTS.md#report-region-dev) odpovídají
zdroji `fc0a303`. Detail čte kódy hlášení. Pro Česko server zohlední
i `iso3166_2`. Při dalším [společném průchodu](operations/WEB_REGRESSION_2026-12-13.md#moderation-followup-dec29)
ověřit, zda Geoapify pro nové místo skutečně poskytne `CZ-42`, a porovnat
filtr s detailem. Starší hlášení zůstává u `CZ`. Varování neopakovat.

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
| Web | [4006858, 28. 12. 2026](operations/WEB_ENVIRONMENTS.md#app-feedback-dev) · [CI 52272726307](https://github.com/MikeyBeatz/ShoutOut/actions/runs/52272726307) · Hosting `eca227f656cddc0f`. Souhlasilo 68/68 veřejných souborů na web.app a 4/4 kontrolních na firebaseapp.com. |
| Firestore Rules | [3f3d027, 28. 12.](operations/WEB_ENVIRONMENTS.md#notifications-dev) · Změnil se pouze blok oznámení. [Ochrana čtení](plans/MVP_21_LEGAL_REVIEW.md#dev-release) a [AU-03](MVP_SERVER_PLAN.md#au03-dev) zůstaly zachované. |
| Functions | [3f3d027, 28. 12.](operations/WEB_ENVIRONMENTS.md#notifications-dev) · Ověřeny čtyři funkce oznámení a odstavení starých revizí. Pro `getOwnShouts` platí [vydání z 27. 12.](operations/WEB_ENVIRONMENTS.md#mvp20-21-dev), pro `getLifecycleSourcePage`, `getSavedShouts` a `getFeedPage` [vydání z 23. 12.](plans/MVP_21_LEGAL_REVIEW.md#dev-release). |
| Storage | [Předání přes Cloud Shell](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#dev-handover-drill) · [CI 51177116926](https://github.com/MikeyBeatz/ShoutOut/actions/runs/51177116926) · `publicAccessPrevention=enforced`, verze metadat 4. Obě verze i doklad po zkoušce odstraněny. |
| Registrace | [Vlastní ochrana před vytvořením účtu](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-c90-result) prošla s osobní i Business registrací. [Poslední inventura](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#native-audit-preview) uvádí vypnutou e-mailovou reCAPTCHA a vynucení App Check pro Auth a Firestore. |

[Konfigurace a návrat webu](operations/WEB_ENVIRONMENTS.md) ·
[App Check pro obsahové operace](operations/SETUP_AND_OPERATIONS.md#4-app-check).
Produkční webová aplikace dosud nebyla vydána.

## Stav přípravy auditu

**MVP-15.** [Přenosný nástroj obnovy](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#portable-recovery)
prošel místně 226 cílenými testy včetně přerušení a úklidu. Dřívější
[zkouška dvou verzí v DEV](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#dev-handover-drill)
skončila na počítači výsledkem `HANDOVER_OK`. Telefon se pro obnovu nepoužívá.
Na společný termín je odložen nácvik se skutečným formátem záznamu v Cloud
Shellu na PC. Pro něj dosud nevznikla zkušební data. Živý audit ani obnova
neproběhly. [Pilot](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#native-pilot-proposal)
vyžaduje samostatné schválení rozsahu a nákladů.

[Tři pravidla upozornění](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#notification-deferred)
jsou v DEV vypnutá. Doručení čeká na zřízení a ověření `alerts@shoutout-app.eu`.

<a id="serverova-brana"></a>

## Stav implementace a otevřené části

| Oblast | Doložené chování a hranice ověření |
|---|---|
| Feed | [A0–A3 a B1–B4](plans/feed/B4_DEV_ROLLOUT.md#feed-final-acceptance-complete) včetně synchronizace přečtení, řazení, pohybu a novinek prošly v DEV. [Start po opravě](operations/FEED_STARTUP_VISIBILITY_2026-11-30.md#client-accepted) prošel na obou účtech. |
| Obsah | [Serverová brána](MVP_SERVER_PLAN.md#gateway) v DEV zajišťuje tvorbu Shoutů, komentářů a soukromých odpovědí, reakce, uložení, hlášení, mazání komentářů a Shoutů, čítače i opakování požadavků. [Uzavření přímých zápisů](MVP_SERVER_PLAN.md#au03-dev) dokončilo vývojovou část MVP-16. Zbývá produkční přijetí. |
| Moderace | [Fronta a řízené rozhodování](plans/MODERATION_QUEUE_COMPLETENESS.md), [archivní podklad hlášení](plans/accounts/ARCHIVE_LEGACY_DEV_ASSESSMENT.md#archive-dev-pilot-results) i [webová regrese s varováním](operations/WEB_REGRESSION_2026-12-13.md#web-regression-complete-dec29) ověřeny v DEV. Další druhy postihů a produkční ověření zůstávají otevřené. |
| Business | [Ruční prémium](plans/BUSINESS_BRANCH_PREMIUM.md#branch-pilot-complete) a [50 Shoutů za 24 hodin s odstupem 2 minut](plans/BUSINESS_BRANCH_PUBLICATION_LIMITS.md#functional-pilot-complete) platí po pobočkách. [Dvě promo místa](plans/BUSINESS_PROMO_LIMIT.md) firma sdílí. [Pilot identity](plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#client-pilot-complete) je uzavřený. Celková regrese a přijetí zůstávají otevřené. |
| Geografie | [DEV obohacení a archivní vazby](plans/GEOGRAPHY_DEV_ROLLOUT.md#dev-pilot-complete) splnily MVP-13. U MVP-12 uživatel potvrdil [publikaci na mobilu v Ústí a správnou vzdálenost po návratu](operations/WEB_REGRESSION_2026-12-13.md#poloha-na-mobilním-webu-mimo-litoměřice). Zbývá web na počítači mimo Litoměřice. |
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
