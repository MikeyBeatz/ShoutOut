# Firebase Storage – Business loga a obrázky k hlášením chyb

Firebase Storage ve vývojovém projektu `shoutout-dev-46c81` slouží pro Business
loga i obrázky přiložené k hlášením chyb. Textová hlášení zůstávají funkční i
bez přílohy. Produkční webové MVP potřebuje vlastní bucket, pravidla a nákladové
pojistky v existujícím projektu `shoutout-production-a1b34`, který aplikace
sdílí s prezentací. Samostatný je Hosting site aplikace, nikoli další projekt.

## Business loga

[Serverová správa log](../plans/BUSINESS_LOGO_SAFETY.md)
má [dokončený pilot a úklid v DEV](../plans/BUSINESS_LOGO_RUNTIME_READINESS.md#dev-pilot-complete).

1. Aktivní Business účet může i bez prémia odeslat přes `updateBusinessLogo`
   obrázek PNG 512 × 512 px do 2 MiB. [Server](../../functions/business_logo_image.js)
   dekóduje pixely, ověří rozměry a odstraní metadata.
2. Server spravuje `businessLogos/{uid}/logo-{version}.png`, odkaz v obou
   profilech, náhradu i úklid předchozí verze. [Datový model](../reference/DATA_MODEL.md#identita-a-účet)
   popisuje vazbu na profil.
3. Přihlášený uživatel s ověřeným e-mailem přes SDK přečte aktuální logo
   uvedené ve veřejném profilu, pokud majitel není označen jako smazaný.
   Při výměně nebo odebrání klient přímo do Storage nezapisuje ani nemaže.

V [základní šabloně](../../storage.rules) je přepínač správy log vypnutý.
[Aktivní varianta pravidel](../../tools/rules/business_logo_candidate.mjs)
blokuje přímé zápisy i mazání log z klienta. Při kontrole porovnej vydanou
verzi s připravenou variantou pro dané prostředí. Pro web je v DEV ověřené
CORS pro GET z obou domén vývojového Hostingu.

## Obrázky k hlášením chyb

[Formulář](../../lib/src/profile_support.dart) umožňuje vybrat a odebrat
obrázek, zobrazuje náhled i průběh nahrávání a vyžaduje potvrzení, že
příloha neobsahuje hesla ani zbytečné osobní údaje. Podporuje JPG, PNG
a WebP do 2 MiB. Při výběru požaduje šířku nejvýše 1920 px.

- Nejdřív vzniká dokument `bugReports/{reportId}` včetně metadat.
  Teprve pak klient odesílá soubor na `bugReports/{uid}/{reportId}/screenshot`.
- [Storage Rules](../../storage.rules) kontrolují vlastníka otevřeného
  hlášení a shodu cesty, typu a velikosti. Přepsání je zakázané.
  Číst může ověřený vlastník hlášení nebo oprávněný administrátor či owner.
- Při selhání nahrávání se klient pokusí odstranit soubor a vyčistit
  metadata hlášení podle [pravidel Firestore](../../firestore.rules).
  Úspěšný úklid po chybě není zaručený.

## Stav po aktivaci Blaze a postup pro nové prostředí

Blaze i vývojový Storage bucket jsou aktivní. Následující postup zůstává
zachovaný pro obnovu nebo založení dalšího prostředí; nákladové pojistky se řídí
samostatným dokumentem `docs/operations/COST_SAFETY.md`.

1. Ověřit Blaze, správný billing account a dokončený checklist nákladových
   pojistek. Samotné rozpočtové upozornění účtování nezastaví.
2. Ve Firebase Console otevřít Storage → **Get Started** a založit výchozí bucket.
   Vývojový bucket používá `US-EAST1`. Náklady posoudit pro cílové prostředí.
3. Při prvním nasazení pravidel používajících `firestore.get()` nebo
   `firestore.exists()` potvrdit výzvu Firebase CLI k přidělení role
   `roles/firebaserules.firestoreServiceAgent` Storage service agentovi. Bez této
   role se požadavky závislé na čtení Firestore mohou zamítnout.
4. Ověřit, že název bucketu odpovídá `storageBucket` ve
   `lib/firebase_options.dart`; případnou odlišnost opravit přes FlutterFire CLI.
5. Ověřit profil správy log, pravidla obou služeb a CORS pro cílové
   domény. Vydání provést podle [pravidel vydávání](RELEASING.md) s výslovným
   cílem a odpovídajícím sestavením pravidel.
6. Ověřit, že `_imageAttachmentsEnabled` v `lib/src/profile_support.dart` je `true`
   pro přílohy hlášení chyb, a samostatně ověřit upload Business loga.
7. Web sestavit s konfigurací cílového projektu; produkční aplikace patří na
   app site `shoutout-go-a1b34` pro `go.shoutout-app.eu`, nikoli na Hosting site
   statické prezentace ve stejném produkčním projektu.

## Povinné ověření před zapnutím příloh a log

- Aktivní Business účet nahraje a nahradí logo přes server. Běžný účet
  ani cizí firma logo nezapíše. Ověřený uživatel ho může zobrazit.
- Textové hlášení projde i bez obrázku.
- JPG, PNG a WebP do 2 MiB projdou a zobrazí průběh.
- Nepovolený typ, prázdný soubor a soubor nad 2 MiB jsou odmítnuté.
- Obrázek se bez potvrzení o osobních údajích neodešle.
- Cizí uživatel, moderátor ani senior moderátor přílohu nepřečtou.
- Vlastník hlášení, oprávněný administrátor a owner přílohu přečtou.
- Při zamítnutí dokumentu nahrávání nezačne. Při selhání nahrávání
  zkontrolovat výsledek pokusu o odstranění souboru i metadat.
- Doložit pravidelný úklid dokumentu i souboru po 60 dnech.
  Dokončení obecného úklidu záznamů aktivních účtů zatím není ověřené.
- Nastavit monitoring velikosti bucketu, počtu nahrání a nákladů.

## Zkouška předání pro MVP-15

Dne 22. 12. 2026 se na `shoutout-dev-46c81.firebasestorage.app` zapnula
ochrana `publicAccessPrevention=enforced` s kontrolou verze metadat 3 → 4.
[Zkouška předání v DEV](REGISTRATION_OBSERVABILITY_2026-12-21.md#dev-handover-drill)
ověřila čtení dvou soukromých verzí v Cloud Shellu z počítače.
Anonymní čtení obou verzí skončilo HTTP 401. Po úklidu souborů a dokladu
ochrana zůstala zapnutá. Pravidla, CORS ani doba uchování se nezměnily.

## Produkční poznámka

V DEV je od dokončení account purge schváleně vypnutý soft delete bucketu,
aby budoucí smazání účtových souborů po 60 dnech nepřidávalo obnovitelných
sedm dní. Produkční politika tím není rozhodnutá. Account purge je ověřený
pro vlastní businessLogos/bugReports prefix, nikoli obecný cleanup všech
hlášení aktivních účtů. [Protokol a důkazy](../plans/accounts/ACCOUNT_RETENTION_PURGE_PLAN.md).

Před veřejným spuštěním je vhodné přesunout mazání expirovaných souborů do
plánované serverové úlohy. Samotná hodnota `expiresAt` soubor ze Storage nemaže.
