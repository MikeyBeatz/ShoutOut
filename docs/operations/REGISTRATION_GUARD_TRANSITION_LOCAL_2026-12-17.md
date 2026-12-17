# Registrace – místní jádro řízeného přechodu

[Stav](../PROJECT_STATUS.md) · [Priority](../TODO.md) ·
[Návrh přechodu](REGISTRATION_GUARD_DEV_ACTIVATION_PLAN.md)

## Rozsah

Pokyn vlastníka17.12. pokračovat podle připraveného plánu navázal místní
implementací profilu, instalace, operátorského jádra, návratu a testů.
Výhradně paměť/emulátor a neaktivní továrny. Žádné cloudové RPC/inventura,
nasazení, skutečný secret/IAM, nová Auth identita nebo nový provider.
Google/Apple funkční dokončení je podle vlastníka po MVP.

## Připravené části

- `registration_guard_profile.js` vymezuje jediný přesný kandidát DEV:
  projekt/účel, unikátní scope a otisk klíče,100/h globálně,10/h/IP,
  stáří události15min, tolerance30s, doklady2h a rozpočet4s. Jde o hodnoty
  neaktivního kandidáta pro místní ověření, nikoli nasazené provozní limity.
  Libovolná změna hodnot nebo záměna laboratorního/DEV účelu se odmítne.
- `registration_guard_installation.js` atomicky založí manifest, pozastavený
  control a nulový čítač. Prověří známé podkolekce; osiřelý starý stav se
  nepřevezme. Opakování téhož plánu nic nevynuluje, jiný plán/klíč odmítne.
  Změna režimu ověří očekávaný stav v transakci. Ukončení zachová trvalý
  technický marker; restart starého plánu scope znovu neaktivuje.
- Kandidát údržby je výchozí vypnutý a bez zápisů/čtení. Po výslovném místním
  zapnutí ověří vazby a použije dosavadní úklid nejvýše50 položek jedné
  kolekce. Expirace je v transakci znovu ověřená. Manifest/control/globální
  čítač se nemažou; údržba zatím není připojená k živému pracovníku.
- `registration_guard_transition.mjs` nabízí kroky install/stage/arm/attach,
  pause/detach/seal/remove-endpoint. Plán váže zdroj, doklad úplného CI,
  artefakt, operátora, provider seznam, otisk klíče, prostředky a30min okno.
  Před zápisem uloží pending checkpoint přes stávající zamčený/fsync journal.
  STOP uprostřed zápisu se neztratí při pozdním dokončení. Opakování nejprve
  ověřuje skutečný poststav a neposílá nejistou operaci znovu.
- Chybějící hook po ztraceném potvrzení není důkaz, že později nepřibude.
  Dokud výsledek není doložený, návrat se nevydává za dokončený. Cizí hook
  se neodstraňuje. Bezpečné odebrání vlastního hooku zachová i novější změny
  jiných nastavení. Nejdřív odpojit, pak pozastavit/uzavřít, teprve potom
  odstranit endpoint. Návrat nepřepisuje historii ani počty.

## Oddělení nasazení od registrace hooku

Přesný místní Firebase CLI15.31.0 v `deploy/functions/services/auth.js`
automaticky registruje Auth hook při nasazení blocking endpointu. Oddělené
nasazení tedy nelze doložit jen slovním pořadím příkazů.

`registration_guard_dev_host.js` proto připravuje obyčejný HTTPS endpoint s
privátním vnořeným `beforeUserCreated` handlerem Firebase Functions SDK.
SDK zůstává zodpovědné za ověření podepsaného blocking tokenu; přes HTTP se
nevolá jeho testovací `.run()`. Veřejná discovery metadata mají pouze
`httpsTrigger`, nikoli `blockingTrigger`. Debug/token-verification bypass,
emulátorové směrování a cizí projekt jsou odmítnuté. Default vrací null.

Ani tato továrna, profil, instalační kód či jádro nejsou importované dnešními
vydávanými entry pointy. Skutečné závislostní uzávěry obou existujících
artefaktů mají regresní kontrolu. Nová Function nevznikla. Místní negativní
HTTP test skutečného SDK odmítl chybějící/neplatný požadavek bez transakce;
neprokazuje autentický cloudový podpis, audience nebo splnění7s v cloudu.

## Ověření a jeho hranice

- 27 nových místních testů:4 profil/HTTP/default továrny a23 přechodových,
  včetně skutečného zamčeného diskového journalu, ztracených potvrzení každé
  operace, STOP, expirace, nechtěného automatického hooku, změny cíle/zdroje,
  prostředků, souběžné cizí změny a postupujícího času při asynchronním
  čtení/persistenci. Jednou pozorovaná expirace je trvalý STOP i při návratu
  hodin. Spolu s původním jádrem41
  cílených testů prošlo;4 kontroly artefaktů také.
- 14 emulátorových/Rules testů prošlo ve finální verzi:5 původních guard,
  4 nové transakční instalace/marker/úklid a5 rolí s rozšířenými kontrolami
  manifestu. Projekt pouze `shoutout-rules-test`, loopback127.0.0.1:8080.
- Úplná místní Functions regrese331 provedených/1097 přeskočených testů
  prošla (integrace bez spuštěného emulátoru jsou výslovně přeskočené).
  Nástrojová regrese1107 prošla před posledními pěti přechodovými regresemi;
  ty následně prošly cíleně. Finální společnou sadu1112 poté ověřilo CI níže.
  19+14 skutečných Chrome scénářů prošlo bez živých Auth/assessment RPC.
- Functions lint prošel. Klientský zdroj, pravidla, právní verze a obsahová
  retence se neměnily; celé kritérium registrace/ENFORCE zůstává otevřené.

## Co není dokončený živý operátor

Tento balík má testovatelný model/adaptérový kontrakt a diskové řízení, ale
**neobsahuje skutečný cloudový transport ani spustitelný živý deploy příkaz**.
Doklad CI/artefaktu zde validuje vazby; samotný zadaný JSON není nezávislé
ověření aktuálního GitHubu, souborů, IAM či Secret Manageru. To musí doplnit
autorizovaná integrační brána před prvním použitím v cloudu.

Transport musí vynutit předpoklad načteného stavu současně se zápisem.
Místní model to dělá a regrese doložila, že nepřepíše cizí hook. Ve veřejném
[projects.updateConfig](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v2/projects/updateConfig)
je doložený `updateMask`, nikoli požadovaná podmínka verze; ve schématu
[Config](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v2/Config)
není doložený etag. Samotné GET + nepodmíněný PATCH proto neimplementujeme
jako splnění silnějšího kontraktu. Před živou integrací je nutné doložit
podporovaný mechanismus, případně výslovně projednat změnu provozních
předpokladů. Bez toho live adaptér/aktivace zůstávají zastavené.

Není připojený Scheduler/worker ani zavedené nezávislé cloudové odstavení.
30min operátorské okno není autonomní návrat při výpadku hosta. Zůstává
čerstvá inventura, konkrétní IAM/secret a artefakt, podporovaný živý transport,
řízené ověření podepsaného požadavku, rollback a potom pilot. Nativní ENFORCE
je stále zvláštní úsek; Google/Apple po MVP se nevracejí do tohoto balíku.

<a id="ci-result"></a>

## Úplné CI a dokončení místního jádra

Zdroj **99dd1a8006a566ca062e82948356d64ad86a64fd** je commitnutý/pushnutý ve
větvi `feature/registration-guard-transition`.
[Úplné CI50043009320](https://github.com/MikeyBeatz/ShoutOut/actions/runs/50043009320)
skončilo **success**, pokus2 stejného zdroje. Ověřená shoda head SHA,
dokončený stav a všech29 předepsaných testovacích/analytických/build kontrol.
Finální1112 nástrojových testů a19+14 skutečných Chrome scénářů prošly;
nástrojový krok112s v původním120s limitu. Prošly klientské, serverové,
Rules/emulátorové, prohlížečové a retenční sady i sestavení webu.

První pokus stejného zdroje zůstává neúspěšný: všech1112 Node testů i oba
Chrome bloky prošly, ale nástrojový krok překročil2min limit. Node část
vykázala117,55s; opakování proběhlo bez změny zdrojů, workflow nebo limitů.
Původní běh50042435629 zdroje9276ad4 byl zrušený po potvrzení chyby porovnání
času před/po asynchronním čtení a také není úspěšným důkazem. Opravu a
její regrese ověřil až finální zdroj výše. Žádné cloudové zátěžové testování
se neobnovilo a časový rozptyl CI není výsledek kapacitního měření aplikace.

**Místní instalační/přechodové jádro je dokončené a ověřené.** Nezaměňovat
za dokončenou živou integraci: výše uvedený cloudový transport, brána,
údržbové zapojení, skutečný podepsaný pilot a nativní ENFORCE jsou otevřené.
Žádné nasazení nebo živá změna neproběhly. Dokumentační uzavření nemění
ověřený aplikační zdroj ani váhy MVP.
