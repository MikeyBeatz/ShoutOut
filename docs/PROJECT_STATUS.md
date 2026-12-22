# ShoutOut – aktuální stav pro navázání práce

Aktualizováno 22. prosince 2026. [Priority a milníky](TODO.md) ·
[Dokumentace](README.md) · [Podmínky vydání](LAUNCH_READINESS.md)

## Další konkrétní krok

**MVP-20 – dokončit [kontrolu obnovy feedu na pomalé síti](operations/WEB_REGRESSION_2026-12-13.md#manual-dec22).**
V Chromu pod Bright_Otter_182 uživatel při Slow 4G stále viděl načítání.
Doba čekání, výsledek požadavku ani příčina nejsou doložené. Při dalším
průchodu zaznamenat čas a výsledek jedné obnovy, chování při výpadku
a návrat online. Nakonec vrátit „No throttling“. Síťový test zůstává otevřený.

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
Při úpravě dokumentace se živé prostředí nekontrolovalo ani neměnilo.

| Část | Ověřený výsledek v DEV |
|---|---|
| Web | [23ed716, 22. 12.](operations/WEB_REGRESSION_2026-12-13.md#loading-logo-dev) · [CI 51041748133](https://github.com/MikeyBeatz/ShoutOut/actions/runs/51041748133) · Hosting `b30c0ad962d6d16c`. Při vydání souhlasilo 68/68 souborů, před ruční kontrolou znovu čtyři veřejné soubory. |
| Firestore Rules | [d8939ee, 21. 12.](MVP_SERVER_PLAN.md#au03-dev) · AU-03 uzavřel přímé zápisy do evidence čerpání limitů. |
| Functions | [ec95c9a, 21. 12.](operations/NICKNAME_GUARD_INTEGRATION.md#dev-activation) · čtyři funkce pro správu přezdívek a návazné operace. [Pilot](operations/NICKNAME_GUARD_INTEGRATION.md#dev-pilot) potvrdil kolizi, změnu, odstup i smazání účtu. |
| Registrace | [Vlastní ochrana před vytvořením účtu](operations/REGISTRATION_GUARD_DEV_2026-12-18.md#platform-guard-c90-result) prošla s osobní i Business registrací. [Poslední inventura](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#native-audit-preview) uvádí vypnutou e-mailovou reCAPTCHA a vynucení App Check pro Auth a Firestore. |

[Konfigurace a návrat webu](operations/WEB_ENVIRONMENTS.md) ·
[App Check pro obsahové operace](operations/SETUP_AND_OPERATIONS.md#4-app-check).
Produkční webová aplikace dosud nebyla vydána.

## Připravené místně

**MVP-15.** [Nástroje pro vydání, audit a nouzový návrat](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#native-pilot-operator)
včetně [zálohy ve Storage a otisku ve Firestore](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#private-recovery-local)
prošly místně 460 testy se simulovanými službami a 21 kontrolami pravidel
v emulátorech. Operátor zatím neprošel úplným CI a živý audit se nespustil.
[Z iPhonu](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#iphone-dev-access)
uživatel ověřil roli vlastníka, shodu účtu s počítačem a přístup
k údajům o aplikaci i úložišti DEV.
[Čtecí kontrola](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#private-recovery-readiness)
potvrdila volný dokument pilotu. [Čtení soukromého souboru na iPhonu a úklid](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#iphone-storage-probe)
prošly v DEV. Úložiště má ochranu `inherited`, operátor
vyžaduje `enforced`. Schválená [oddělená zkouška předání](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#dev-handover-drill)
prošla místně, živá kontrola zatím jen četla nastavení. Před [pilotem](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#native-pilot-proposal)
doložit ochranu, schválit náklady a rozsah a ověřit předání záznamu operátoru v Cloud Shellu.
[Tři pravidla upozornění](operations/REGISTRATION_OBSERVABILITY_2026-12-21.md#notification-deferred)
jsou v DEV vypnutá. Doručení čeká na zřízení a ověření `alerts@shoutout-app.eu`.

<a id="serverova-brana"></a>

## Stav implementace a otevřené části

| Oblast | Doložené chování a hranice ověření |
|---|---|
| Feed | [A0–A3 a B1–B4](plans/feed/B4_DEV_ROLLOUT.md#feed-final-acceptance-complete) včetně synchronizace přečtení, řazení, pohybu a novinek prošly v DEV. [Start po opravě](operations/FEED_STARTUP_VISIBILITY_2026-11-30.md#client-accepted) prošel na obou účtech. |
| Obsah | [Serverová brána](MVP_SERVER_PLAN.md#gateway) v DEV zajišťuje tvorbu Shoutů, komentářů a soukromých odpovědí, reakce, uložení, hlášení, mazání komentářů a Shoutů, čítače i opakování požadavků. [Uzavření přímých zápisů](MVP_SERVER_PLAN.md#au03-dev) dokončilo vývojovou část MVP-16. Zbývá produkční přijetí. |
| Moderace | [Fronta a řízené rozhodování](plans/MODERATION_QUEUE_COMPLETENESS.md) a [archivní podklad hlášení](plans/accounts/ARCHIVE_LEGACY_DEV_ASSESSMENT.md#archive-dev-pilot-results) mají DEV důkazy. Zbývá společná regrese rolí a produkční ověření. |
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
