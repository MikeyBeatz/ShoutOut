# Registrace a přihlášení přes Google a Apple – po MVP

[Priority](../TODO.md) · [Zadání](../BACKLOG.md#external-sign-in) ·
[Ochrana registrace](../MVP_SERVER_PLAN.md#app-check)

## Zadání a zařazení

Vlastník17.12.2026 požádal zařadit registraci i přihlášení přes Google a Apple.
Jde zatím o plán, nikoli schválení nových provider secrets, placeného účtu,
propojení skutečných identit nebo implementace Apple. Vlastník následně
výslovně určil dokončení/rozšíření přihlašování **po MVP**, pro oba
poskytovatele. Tento plán se proto neimplementuje v nynějším MVP úseku a
není jeho novou startovní podmínkou. Nečekáme na další rozhodnutí o fázi.
Dosavadní kód se tímto plánovacím přesunem nevypíná ani nemění.
Ochrana současné registrace a bezpečná kompatibilita již zapnutých cest
zůstávají v MVP; plný Google/Apple funkční pilot patří do tohoto pozdějšího
balíku. Váhy a dosavadní důkazy dokončení se nyní nemění.

## Ověřený stav kódu17.12.

- `lib/auth_gate.dart` má tlačítko Google a `_googleAuth()` přes
  `FirebaseAuth.instance.signInWithProvider(GoogleAuthProvider())`.
  Stejný tok obsluhuje existující účet i první příchod; ověřit celý následný
  onboarding, právní souhlas a profil, nestačí obdržet Auth token.
- Místní testy pokrývají Google credential protokol a odmítnutí registrační
  pojistkou. Není tím potvrzený skutečný popup/redirect ani Google identita
  pod aktivní ochranou. Aktuální živou konfiguraci providerů tento plán nečetl.
- Apple provider ani jeho klientská cesta nejsou v `lib/` implementované.
- `functions/registration_guard.js` nyní připouští pouze `password` a
  `google.com`. Před aktivací Apple je nezbytné rozšířit a otestovat tento
  explicitní seznam; pouhé zapnutí Apple v konzoli by nestačilo.
- Samostatná Business registrace dnes používá e-mail/heslo. Budoucí způsob
  získání Business profilu přes externí identitu musí zachovat žádost,
  administrátorské schválení a současné role; provider sám Business neudělí.

## Pořadí práce po MVP

1. **Google – dokončit existující tok.** Prověřit první registraci i opakované
   přihlášení, mobilní prohlížeč, zrušené/zablokované okno, návrat do správného
   prostředí, restart a přepnutí účtu. Zachovat stávající právní onboarding,
   případný ban/pozastavení a vlastní smazání bez znalosti lokálního hesla.
2. **Společná identita.** Prověřit kolizi s e-mailovým účtem a skutečné chování
   Firebase. Navrhnout výslovné propojení po ověření vlastníka; nepřidávat
   vlastní automatické sloučení podle pouhé shody e-mailu. Zachovat UID,
   obsah, historii, pobočky a prémium tam, kde zůstává tentýž účet.
3. **Apple – návrh a předpoklady.** Ověřit přístup vlastníka k Apple Developer
   Program, App ID/Service ID, návratové adresy, Team ID/key ID a bezpečné
   uložení klíče pro Firebase. Žádné členství neobjednávat a klíč neposílat
   do chatu nebo klienta. Předložit konkrétní implementační rozsah.
4. **Apple – implementace a místní testy až po schválení.** Doplnit tlačítko,
   bezpečný OAuth tok a podporu v registrační pojistce. Ošetřit skrytý e-mail,
   jméno/údaje dostupné jen při prvním příchodu, chybějící údaje při návratu,
   propojení, reautentizaci a smazání/odvolání oprávnění. Relay adresu nevydávat
   za znalost původní adresy uživatele ani jí nepřepisovat archivní identitu.
5. **Řízené DEV ověření.** Nejprve ověřit konfiguraci konkrétních prostředí,
   doručení e-mailů přes Apple relay, oprávnění provideru a chování Auth/App
   Check/limiteru pro každý tok. Použít pouze výslovně schválené testovací
   identity; existující Google/Apple účet nikdy automaticky nepropojovat
   ani nemazat. Ruční kontroly seskupit na konec a vymezit úklid.
6. **Regrese a mobilní návaznost.** Deset jazyků, oba motivy, malý displej,
   klávesnice/čtečka, odhlášení, restart, změna účtu a všechny podporované
   přihlašovací cesty. Android/iOS konfigurace a vydání mají vlastní pozdější
   brány; úspěšný webový tok je nenahrazuje.

## Přijetí výsledku

Uživatel se jedním poskytovatelem zaregistruje a později přihlásí ke správnému
účtu, dokončí potřebné údaje/podmínky a může účet bezpečně opustit či smazat.
Odmítnutí a zrušení nevedou k duplicitnímu profilu nebo ztrátě původního
obsahu. Ochrana registrace podporuje všechny skutečně zapnuté providery;
podpora nativní reCAPTCHA/App Check se dokládá pro každý tok zvlášť.
Změna poskytovatele autentizace sama neuděluje oprávnění.

## Primární podklady

- [Firebase Google přihlášení](https://firebase.google.com/docs/auth/web/google-signin).
- [Firebase Apple přihlášení](https://firebase.google.com/docs/auth/web/apple):
  vyžaduje konfiguraci Apple Developer Program/Service ID/klíče a pro
  anonymizované adresy také odpovídající nastavení doručování relay.
- [Blocking Functions](https://firebase.google.com/docs/auth/extend-with-blocking-functions):
  závislost providerů, limity a odregistrace triggeru před odstraněním Function.
