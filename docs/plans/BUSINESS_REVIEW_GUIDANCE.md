# Business MVP – pravdivé texty a pokyny pro ruční posouzení

## Schválený rozsah

Vlastník13.12.2026 schválil společné dokončení po
[uzavřeném identitním pilotu](BUSINESS_IDENTITY_DEV_ROLLOUT.md#client-pilot-complete):
opravit informace registrace/profilu, doplnit stručné pokyny administrátorovi,
přeložit je do všech10 jazyků, ověřit mobilní rozložení, sladit dokumentaci,
provést commit/push a úplné CI a potom pouze DEV web shoutout-dev-46c81.
Functions, Rules, oprávnění, kvóty, retence a živá data se nemění. Žádné nové
Auth účty, fixture, registry nebo jiné služby. Kapacitní kampaň se neobnovuje.

## Zjištěný nesoulad a oprava

Registrace slibovala veřejný registr a oznámení výsledku e-mailem. Současný
server provádí ruční rozhodnutí a ukládá stav/důvod do žádosti; odesílač e-mailu
s rozhodnutím není implementovaný. Ověřovací e-mail Firebase Auth je samostatná
skutečná funkce a zůstává součástí registrace.

Nový text: „Žádost posoudí administrátor. Stav a případný důvod rozhodnutí
uvidíš v aplikaci.“ Business profil vysvětluje, že oficiální název, zemi a
registrační číslo opravuje administrátor. Nevzniká nový právní subjekt,
další registrace ani automatický převod obsahu/předplatného.

Rozhodovací dialog má standardně zavřené rozbalovací „Pokyny k posouzení“:

- Zkontrolovat úplnost a soulad údajů; chybnou či neúplnou žádost zamítnout
  s konkrétním důvodem pro opravu.
- Duplicitní účet neschvalovat. Spor řešit ručně; aktivní účet lze s důvodem
  pozastavit. Jedinečnost země/čísla nadále atomicky kontroluje server.
- Firma si volí adresu nebo oblast sama; fyzická přítomnost se neověřuje.

Jde o informace pro existující admin/owner rozhodnutí, bez nových potvrzovacích
polí, oprávnění nebo blokace odeslání. Rozbalení nemění vyplněný důvod ani
zvolenou akci. Pro opravené podání vlastníka se tyto pokyny nenabízejí.

## Implementace a ověření

- [Registrace](../../lib/business_registration.dart) a [Business profil](../../lib/src/business.dart).
- [Rozbalovací pokyny](../../lib/business_review_guidance.dart) v
  [původním rozhodovacím dialogu](../../lib/business_review_dialog.dart).
- Dosavadní katalogy business_text, supplemental_translations a
  additional_translations obsahují všech10 jazyků. Staré nepravdivé klíče
  jsou odstraněné; formáty uložených dat a rozhodovacích kódů se nemění.
- [Cílená mobilní regrese](../../test/business_review_guidance_test.dart)
  prověřuje skutečnou registraci, úplné překlady, rozbalení v dialogu,
  zachovaný důvod a původní odeslání na320px s2× písmem v obou motivech.
  Dosavadní Business/identity testy ověřují i nejasný výsledek, opakování a
  změnu účtu. Nové testy nevolají Firebase/provider ani nezakládají účty.

Test320px/2× písma odhalil přetékání značky v registrační hlavičce. Používá
nyní stejné přizpůsobení přes FittedBox jako přihlášení; formulářový text se
nezmenšuje. Test načítá skutečné Roboto/Urbanist/Material Icons a konečný
průchod registrace i rozbalených pokynů prošel ve všech20 jazyk/motiv kombinacích
pro každou obrazovku. Dosavadní stavové regrese prošly s nimi, celkem19 testů.

Před tímto balíkem prošlo19 jednotkových testů serverového review/identity,
korekce, pobočkových limitů a prémia. Integrační a živé důkazy předchozího
zdroje c51fe72 jsou v identitním pilotu; samotný průzkum je znovu nespouštěl.
Výsledky nových kontrol a skutečné nasazení se doplní až po jejich dokončení.

<a id="local-result"></a>

### Dokončené místní kontroly

- 19 klientských testů: nový registrační/pokynový průchod a původní review/
identity korekce; dva nové testy zahrnují40 mobilních jazyk/motiv scén.
- Samostatná rozložení1 520 kombinací mají0 selhání, klávesnice60 kombinací
  má0 selhání. Layout audit nadále eviduje202 zkrácených souhrnných řádků;
  nejde o tvrzení, že veškeré texty aplikace nemají zkrácení.
- Flutter analyze bez nálezů; formát309 Dart souborů beze změny.
- Statický jazykový audit180 souborů/794 sdílených a490 doplňkových klíčů,
  všech10 jazyků,0 nálezů.

Protokoly jsou v ignorovaném build/business-mvp-review. Při vývoji byl
opraven úzký registrační header a dvě stylové připomínky v novém testu;
konečné uvedené průchody jsou úspěšné. Žádné cloudové/provider volání,
datový zápis nebo nové účty nebyly součástí těchto kontrol.

Souhrnná kontrola implementace BL-072 nyní zahrnuje schválené minimální
posuzování, již hotový serverový stavový automat/claimy/opravování identity,
pobočky/prémium/limity a logo s jejich předchozími důkazy. Proto se uzavírá
pouze implementační business-endtoend; celková business-endtoend-accept
zůstává otevřená kvůli samostatným níže uvedeným branám. Nejde o nové váhy
nebo změnu metodiky a neuzavírá se produkční ani celková MVP akceptace.
Úplné CI tohoto přesného zdroje a jeho DEV webový rollout ještě musí proběhnout.

## Dokončení a samostatné brány

Před pushem zkontrolovat překlady, malý displej, oba motivy, stavové/error
regrese, diff, přepínače a návrat. Po úplném CI přesného čistého commitu
zachovat současné aktivní archivní/identitní volby v DEV release buildu.
Nasadit pouze Hosting a ověřit veřejné hashe i nezměněné Functions/Rules/job.
Návratový web je poslední ověřený aktivní identitní build; backend se nevrací.

Samostatně zůstávají celková ruční regrese mvp-20, skutečný provozovatel a
podpora/právní kontrola mvp-21, produkční aktivace a startovní brána. Historický
modbiz účet není tímto balíkem mazán ani zpětně vykázán jako uklizený. Nové
hlášení profilu, automatický převod sporné firmy, nové dokazování, platby a
registry nejsou součástí tohoto úseku. Metriky používají původní váhy.
