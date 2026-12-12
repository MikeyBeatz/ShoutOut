# Publikační limity poboček – 12. prosince 2026

## Zadání a aktuální hranice

Vlastník upřesnil dvouminutový odstup: každá pobočka má svůj, publikace
z Litoměřic nesmí sama zablokovat Ústí. Schválil společnou opravu serveru,
konkrétních klientských zpráv, bezpečného přechodu, testů, dokumentace,
commit/push/úplného CI a potřebného DEV vydání. Rozsah denního limitu50/24h
zůstává v samostatné otázce: po pobočkách, nebo společně pro celou firmu.
Dokud vlastník neodpoví, současný denní limit se nemění a společné vydání čeká.
Cena, role, nároky, retence a dvě společná promo místa firmy se nemění.

Původní pilot má oba Shouty: A v Litoměřicích48h bez propagace a B v Ústí72h
s oběma promo funkcemi. Vznikly za původního společného odstupu. B původně
skončil obecnou klientskou chybou a následně byl publikovaný. Čtení potvrdilo
obě platnosti, správné pobočky a právě dva záznamy v publikačním čítači.
Není to živá akceptace budoucí nezávislosti poboček. Žádné další fixture,
nové Auth ani nulování kvót tento balík nepovoluje.

## Připravená část

`functions/business_branch_cooldown.js` přidává výchozí vypnutou DEV volbu
`SHOUTOUT_BUSINESS_BRANCH_COOLDOWN_PHASE` s off/compatibility/active/rollback.
Nový dotaz načte pouze `createdAt` posledního Shoutu stejného autora a pobočky,
nejvýše jeden dokument. Nemá filtr stavu: vlastní i moderátorské odstranění
nesmí vymazat odstup; mladý Shout zůstává v dosavadní historii/metadatech.
Dotaz zahrnuje i obsah vytvořený před aktivací. Nový samostatný čítač odstupu
ani jeho migrace nejsou potřeba.

`createShoutOperation` při zapnuté volbě použije tento čas namísto posledního
Shoutu libovolné pobočky. Stávající denní dokument nadále validuje, čte a zapisuje
v téže transakci. Jeho sdílený zápis zajišťuje souběh i se starším writerem;
opakovaná dokončená operace se vrací před kvótou a nic znovu nezapočítá.
Běžný účet i výchozí vypnutá cesta zůstávají zachované. Denní změna není
v této připravené části implementovaná, závisí na odpovědi vlastníka.

Dotaz má jeden nový složený index Shoutů: `authorId ASC`,
`businessLocationId ASC`, `createdAt DESC`. Definice je v centrální konfiguraci
a odpovídá kontrolovanému dotazu. Žádná field výjimka ani TTL změna.
Emulátor sám dostupnost složeného indexu nedokazuje; živá aktivace vyžaduje READY.
Přírůstek současné cesty je nejvýše jeden načtený metadatový dokument na pokus
Business publikace, plus případná transakční opakování. Celé texty se nepřenášejí.

Klient rozpozná přesně známé `resource-exhausted` důvody i jejich doložený
webový obal `[429]`; libovolný prefix nebo jiný HTTP kód se za kvótu nevydává.
Nová zpráva říká, že2min odstup platí pro tuto pobočku, ve všech10 jazycích.
Stejná klasifikace se používá ve formuláři, Home i náhradní chybové cestě.
Rozpracovaný formulář a původní neměnný požadavek se při odmítnutí zachovají.

## Místní ověření

- 60/60 celé Business emulátorové sady, včetně tří nových transakčních regresí:
  dvě pobočky současně, jedna pobočka současně, ztracená odpověď/opakování,
  přesná hranice120 sekund, starý a odstraněný obsah, původní denní čítač.
  Dodatečný samostatný test skutečného content-lifecycle databázového adaptéru
  také prošel; nenahrazuje se jím celá sada.
- 7/7 cílených serverových jednotkových testů: konfigurace, původní limity,
  validace poškozených dat, přesný dotaz a shoda indexu.
- 811/811 celé klientské sady; cílených14 zahrnuje nové zprávy všech10 jazyků,
  odmítnutí cizích chyb a zachování původní žádosti při opakování.
- Flutter analýza a Functions lint bez nálezů. Dvě původní stylové připomínky
  byly opravené. Neproběhlo úplné CI ani nasazení tohoto balíku.

## Další postup

Nejprve získat odpověď k50/24h a podle ní dokončit denní část, přechod a regrese.
Potom jeden společný push a úplné CI přesného zdroje, předem připravený DEV
index/artefakt, kompatibilní a aktivní nasazení pouze createShout a potřebného
webu v `shoutout-dev-46c81`; ostatní Functions, Rules a joby zachovat.
Prostředky createShout se nemění: Node22/europe-west3/CPU1/256MiB/min0/max1/
concurrency1/15s. Nejprve ověřit index READY a kompatibilní zdroj, poté aktivaci
a skutečné doběhnutí revizí. Backendové žádosti ani cíle nasazení se neodhadují.

Větev `fix/business-branch-publication-limits` vychází ze současného vydaného
klienta včetně opravy polohy6ee2bb2; neobsahuje nevydanou Business identitu.
Dosavadní DEV zůstává Hosting9ab6bfb7c8c29caf. Nová volba nebyla živě zapnutá.
Při návratu zachovat současné čítače; návrat starého serveru obnovuje přísnější
společný odstup a nelze jej vydávat za zachování nového chování.
