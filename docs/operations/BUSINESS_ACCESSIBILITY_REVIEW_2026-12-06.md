# Business a mobilní přístupnost – revize 6. prosince 2026

**Navázání13.12.:** níže uvedené otevřené nálezy jsou historickým stavem této
revize. [Identita a korekce](../plans/BUSINESS_IDENTITY_DEV_ROLLOUT.md#client-pilot-complete),
[ruční pokyny](../plans/BUSINESS_REVIEW_GUIDANCE.md#dev-result) a
[starý pilot včetně vlastního smazání](../plans/BUSINESS_PILOT_COMPLETION.md#owner-deletion-complete)
jsou již dokončené v DEV. Původní regionální omezení důkazů zůstávají zachovaná;
produkční aktivace, společná regrese a startovní brána zůstávají samostatné.

## Rozsah a výchozí stav

Revize navazuje na uzavřený DEV pilot pevné 48hodinové publikace a ručního
Business prémia. Výchozí zdroj je `b80ffdb6072688e6659552e348df9b21065e28fb`,
větev `feature/business-accessibility-readiness`. Vlastník požádal o pokračování
bez ruční asistence a následně zdůraznil, že ShoutOut bude především mobilní.

Balík opravuje dotykové ovládání, sémantiku reakcí a doložený kontrast.
Nemění server, oprávnění, Rules, obsah, retenci, premium nároky ani provozní
prostředky. Nové fixture a Auth účty nevznikají. Kapacitní testy zůstávají
odložené. Produkce a main nejsou součástí tohoto úseku.

## Business – potvrzené výsledky

| Kontrola | Výsledek | Opakovatelný podklad |
|---|---|---|
| Rozhodnutí, promo limit, premium, klientská autorita | 47/47 serverových a Rules testů | `npm run test:business-review` v tools |
| Logo, Storage Rules a smíření pilotu | 26/26 testů | `npm run test:business-logo` v tools |
| Business klient, pozastavení, premium, logo a rozložení | 45/45 Flutter testů | Osm souborů uvedených níže |
| Rozložení před opravou | 1 520 kombinací, bez selhání; 212 evidovaných zkrácených souhrnů | `test/localization_layout_audit_test.dart` |
| Formuláře při otevřené klávesnici | 60 kombinací, bez selhání | `test/localization_keyboard_audit_test.dart` |

Klientská sada: business_review, business_application_state,
business_suspension_profile, business_premium, business_promo_limit_text,
business_logo_gateway, localization_layout_audit a localization_keyboard_audit
(vše s příponou `_test.dart` v test/).

První pokus logové sady nemohl načíst chybějící místní závislost sharp.
`npm ci --offline --ignore-scripts` obnovilo functions/node_modules z platného
lockfile; následných 26 testů prošlo. Manifesty ani verze závislostí se neměnily.
Nejde o selhání živého loga. Všechny tyto kontroly používají paměť/emulátory,
nikoli živý Firebase nebo poskytovatele geokódování.

### Co tato regrese neuzavírá

- [Kritéria ruční kontroly firem](../reference/BUSINESS_VERIFICATION.md),
  duplicita jedné firmy, spor o profil a změna identifikačních údajů ještě
  potřebují produktové rozhodnutí. Kód dnes nemá společnou atomickou pojistku
  unikátnosti countryCode + registrationNumber napříč účty.
- Oficiální název, registrační číslo, země a stav nejsou samostatně měnitelné
  běžným vlastníkovým update businessProfiles. Adresa provozovny či oblast
  působení zůstává svobodnou volbou firmy, bez důkazu fyzické přítomnosti.
- Dokumentovaný budoucí postup hlášení podvodného Business profilu není důkaz
  hotového samostatného tlačítka „Nahlásit profil“. Současná obsahová hlášení
  řeší Shout, komentář a soukromou odpověď.
- [Historický závěrečný Business průchod](../MVP_SERVER_PLAN.md#moderation-business-final-client-results)
  obsahuje podmínku následného archivního dořešení a úklidu. Pozdější souhlas
  a odstranění tří konkrétních hlášení neprokazují smazání původního dočasného
  Auth účtu. Tato revize takové smazání neprovádí ani nepotvrzuje.
- Již uzavřené [logo](../plans/BUSINESS_LOGO_RUNTIME_READINESS.md#dev-pilot-complete)
  a [premium](../plans/BUSINESS_PREMIUM_48H.md#dev-pilot-complete) znovu
  neotevíráme. Celé MVP-18, produkční aktivace a startovní brána zůstávají otevřené.

## Mobilní nálezy a oprava

Výchozí diagnostika na šířce 320 logických pixelů použila skutečné světlé a
tmavé téma aplikace, 22 scén a 10 jazyků: 440 kombinací. Sada označila 60
kombinací s malými dotykovými plochami (stejné tři scény ve všech jazycích
a motivech). Nešlo o 60 různých závad.

| Prvek | Původní stav | Změna |
|---|---|---|
| Zavřené filtry feedu | Aktivní oblast vysoká 24 px | Celý výběr včetně ikony má alespoň 48 px a popisek typu filtru |
| Reakce a komentáře na kartě | Přibližně 32 px; sémantika obsahovala jen počet | Tlačítka alespoň 48×48; název, počet, výběr, odesílání/nejasné potvrzení |
| Akce soukromých odpovědí | 40×40 kvůli compact density | Standardní 48px ovládání včetně vlastního mazání |
| Reakce a akce veřejného komentáře | Řádky se mohly zmenšovat přes FittedBox | Zalamování bez zmenšení dotykové oblasti, původní oprávnění a callbacky |
| Vedlejší text světlého motivu | #697A84 na bílé: méně než 4,5:1 | #60717B, včetně nevybrané navigace |
| Datum vytvoření v hlavičce Profilu | Částečně průhledná bílá | Plná bílá na stejném pozadí |

Velikost ikon zůstává zachovaná. Větší počty a velké písmo mohou přesunout
akce na další řádek; řádek se už nesmí celý zmenšit. Klávesnice používá
standardní Material tlačítka, Enter a mezerník nevyvolávají dvojí akci.
Nové krátké sémantické texty mají všech deset jazykových variant.

48 logických pixelů je zde mobilní cíl, nikoli tvrzení, že každý původní
prvek porušoval WCAG AA. Webové [WCAG 2.2, 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
stanoví 24 CSS pixelů s výjimkami; Flutter má samostatná mobilní doporučení.
[Kontrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
se posuzuje podle skutečných barev, nikoli podle vzorkování vyhlazených hran písma.

Automatické vzorkování označilo 13 kontrastních scén; některé vzorky vracely
1:1 i u zdrojově kontrastního textu. Tyto výsledky nejsou samy důkazem závady.
Balík mění jen výše uvedené zdrojově doložené barvy; neprovádí plošné změny
palety, čipů nebo moderace na základě těchto nepotvrzených vzorků.

## Ověření opravy a zbývající brány

`test/mobile_accessibility_test.dart` kontroluje skutečné motivy, deset jazyků,
šířky 320/390 px a písmo 1×/2× ve třech dotčených scénách, celkem 240 kombinací.
Ověřuje 48px sémantické cíle, popisky/stavy, Tab/Enter/mezerník a zdrojové
kontrastní poměry. Související reakce, dostupnost a soukromé odpovědi prošly
22 cílenými testy. První vývojový průchod s výchozím testovacím fontem Ahem
nesprávně rozšířil nadpis; konečná sada načítá skutečné fonty Roboto/Urbanist
a Material Icons, aby tento falešný nález neopakovala.

Konečný společný průchod mobile_accessibility, localization_layout_audit
a localization_keyboard_audit prošel: 6 testů, uvnitř 240/1 520/60 kombinací.
Samostatná konečná mobilní sada má pět úspěšných testů; navíc ověřuje otevření
skutečného filtru přes Tab/Enter, návrat přes Escape a čtečkový název filtru.
Analýza je čistá, formát 293 Dart souborů beze změny. Statický jazykový audit:
172 souborů, 787 společných klíčů, 483 doplňkových klíčů, 820 statických
a 55 dynamických odkazů, žádný nález. Dokumentační kontrola prošla.
Pokus o místní PNG náhledy se zastavil při rasterizaci testovacího rendereru
a byl ukončen. Vizuální prohlídku těchto PNG ani živého telefonu proto
nevykazujeme jako hotovou; rozměry a kontrast jsou doložené uvedenými testy.

Před DEV rolloutem musí projít konečná analýza, formát, společná regrese,
dokumentační kontrola a úplné CI přesného nasazovaného commitu. Pouhé místní
testy nejsou důkazem nasazení. Aktuální nasazení určuje PROJECT_STATUS.

Ruční kontrola zůstává na konec: telefon ve světlém/tmavém režimu, změna
filtrů, palec/uložení/komentář a soukromá odpověď; zkontrolovat zalomení,
čitelnost a pohodlné klepání. Skutečný TalkBack/VoiceOver, celý průchod
klávesnicí a nativní Android/iOS build tento lokální Flutter test nenahrazuje.
Celé MVP-19 ani živou akceptaci tím předem neuzavíráme. Váhy a počítání se nemění.

<a id="dev-result"></a>

## Skutečné DEV vydání

Dne 6. prosince 2026 prošlo [úplné CI 47584932119](https://github.com/MikeyBeatz/ShoutOut/actions/runs/47584932119)
pro přesný zdroj **99253cd87b34c05918cc823f41754fec24732908**. Oba joby
verify/capacity-prepared skončily success; Flutter část má **785 úspěšných testů**.
Prošly všechny ostatní povinné serverové/Rules/Storage/regresní a build kroky.
Místní release build je ze stejného čistého commitu, s původní DEV konfigurací.

Nasazený pouze Hosting projektu/site **shoutout-dev-46c81**, verze
**1a3e409b1b1c0810**. Před nasazením a po něm porovnány čtecí cloudové inventury:
metadata všech37 Functions, oboje Rules a oba původní plánovače jsou shodné.
Žádné změny Functions, prostředků, rolí, konfigurace dat, retencí nebo obsahu.

- 68 veřejných souborů na web.app souhlasí s release manifestem; zahrnují i hru/hudbu.
- Další čtyři soubory ověřené na firebaseapp.com: index.html, main.dart.js,
  app-config.json a assets/AssetManifest.bin.
- `.last_build_id` je vynechaný podle dosavadního Hosting ignore seznamu.
- Nepřihlášené POST na getFeedPage, createShout, setBusinessPremium,
  syncReadBatch a reviewBusinessApplication byly odmítnuté HTTP401.
- Firestore Rules: 13e6f3e0-00bc-45f7-bbcf-39dfeecb0d11.
  Storage Rules: 012b8e9c-e015-4a63-afac-fe092766a520.
- SHA-256 release manifestu:
  `8877c583b7220df4393d907a087354a92e76617684d59516d63b5b7ebc82f861`.

Místní diagnostika a protokoly jsou v ignorovaném build/business-readiness-audit/;
opakovatelný test zůstává v test/mobile_accessibility_test.dart. Pro návrat
samotné UI opravy je zachovaný předchozí Hosting **8a7ec9e894e88766** ze zdroje
bbe4b37, kompatibilní se stejným aktivním serverem. Serverové fáze ani Rules
se při tomto návratu nemění. Žádný nový návratový živý průchod nebo testovací
obsah nebyl pro tuto drobnou UI opravu potřeba.

Při vydání byly telefon i TalkBack/VoiceOver odložené. Vlastník následně
[potvrdil prohlídku telefonu bez závady](FEED_DISTANCE_SETTINGS_2026-12-06.md#phone-accepted);
jednotlivé scénáře a skutečnou čtečku jeho odpověď samostatně nedokládá.
Toto vydání nedokazuje nativní Android/iOS build nebo produkční přechod
a neuzavírá otevřená pravidla Business.
