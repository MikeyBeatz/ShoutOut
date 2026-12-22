# Soukromé odpovědi – motiv a ovládání

Vlastník schválil samostatnou opravu vzhledu a existujících akcí; ruční
kontrolu chce spojit s pozdějším společným průchodem. Cíl případného vydání
je pouze DEV web `shoutout-dev-46c81`, po úplném CI přesného zdroje.

## Příčina a změna

[Původní karta ve vydaném13c4212](https://github.com/MikeyBeatz/ShoutOut/blob/13c4212ee8018605bd0d36f518ffe1fd0a35a459/lib/src/private_replies.dart) používala pevné světlé
pozadí `_shoutAccentLight`, pevný text `_shoutText` a pevnou barvu označení
odpovědi. Tím obcházela aktivní tmavý motiv. Odpověď/hlášení byly navíc
textová tlačítka vlevo, zatímco [veřejné komentáře](../../lib/src/comments.dart)
používají kompaktní ikony vpravo.

[Zobrazovací komponenta](../../lib/private_reply_card.dart) nyní přebírá
`primaryContainer`, `onPrimaryContainer` a `outlineVariant` z aktuálního
ColorScheme. Text autora, obsah, označení i akce reagují na změnu motivu
bez opětovného otevření. Soukromé označení se zámkem zůstává čitelné.
Ikony soukromé odpovědi a hlášení mají stejnou velikost20/kompaktní styl
a spodní pravé zarovnání jako veřejné komentáře. Popisy jsou dostupné
přes stávající překládané tooltipy; nové překladové klíče nevznikly.

## Zachované podmínky akcí

| Situace | Odpovědět soukromě | Nahlásit | Vlastní mazání |
| --- | --- | --- | --- |
| Přijatá zpráva | Jen během platnosti Shoutu a s dostupným autorem | Příjemce, i po expiraci | Ne |
| Vlastní odeslaná zpráva | Ne | Pouze pokud je uživatel zároveň příjemcem, jako dosud | Ano, i po expiraci |
| Autor označený jako smazaný | Stávající AvailableAccountAction akci skryje | Podle původní podmínky příjemce | Podle vlastnictví |

Serverové operace, účtové kontroly, Rules, retence, dotazy a jejich limity
se nemění. [Mazací tlačítko](../../lib/private_reply_delete_button.dart)
zachovává průběh, blokaci dvojího kliknutí a ochranu při změně účtu.
Změna motivu nesmí rozpracované mazání resetovat ani poslat druhý požadavek.
Přesun soukromých odpovědí do Mé shouty není součást této opravy.

## Automatické ověření

- [10 nových widgetových regresí](../../test/private_reply_card_test.dart):
  světlý/tmavý motiv, kontrast textu nad4,5:1 pro použité palety, okamžité
  přepnutí motivu, dostupnost akcí podle vlastnictví/příjemce/expirace,
  skutečný přechod profilu active→deleted přes AvailableAccountAction,
  šířka280 a2× písmo, zachování rozpracovaného mazání při změně motivu.
- Společně se [7 dosavadními mazacími regresiemi](../../test/private_reply_deletion_test.dart)
  prošlo17/17. Celá klientská sada660/660 a analyzátor prošly místně.
- Čtyři vykreslené widgetové náhledy (světlý/tmavý, vlastní/přijatá zpráva)
  jsou v `build/private-reply-preview/`; vzhled byl vizuálně zkontrolovaný.
  Jde o místní render skutečné zobrazovací komponenty, nikoli živou kartu
  přihlášeného klienta. Při potřebě reprodukce nastavit
  `PRIVATE_REPLY_RENDER_DIR=build/private-reply-preview` a spustit uvedený test.
  Místní build cesty v tomto záznamu vycházejí z pracovní kopie
  `build/reviews/private-replies-ui`.

## Vydání a zbývající kontrola

Zdroj `4f97e3ae6e064c40f3ef79da0656fd9f2bfdd6b0` ve větvi
`fix/private-replies-theme-actions` má
[úspěšné úplné CI46388107260](https://github.com/MikeyBeatz/ShoutOut/actions/runs/46388107260),
včetně660 klientských testů, Chrome/Rules/serveru/archivu/B2/údržby/kapacity a buildu.
Vydání proběhlo z čistého checkoutu4f97e3a pouze na projekt/site
`shoutout-dev-46c81`: Hosting `5ffbd2f1496bc20f`. Souhlasí68 veřejných hashů
na web.app a dalších5 na firebaseapp.com. Veřejně se změnil pouze main.dart.js;
app-config, hra, MP3 a ostatní soubory jsou shodné s předchozím13c4212.
Lokální `.last_build_id` se podle ověřených Hosting ignore pravidel nevydává.

Před/po vydání jsou shodné konfigurace všech36 Functions (včetně revizí,
prostředků, IAM a secret referencí), oboje Rules, oba joby, control/inkarnace
feed-v3 a původní4 Shouty/3 žádosti včetně ID/createTime/updateTime.
Jediný původní rozdíl porovnání byl v pořadí3 event filtrů enrichShoutGeography
z Cloud API. [Firebase popisuje filtry jako společné podmínky](https://firebase.google.com/docs/reference/functions/2nd-gen/node/firebase-functions.eventhandleroptions#eventfilters);
porovnání seřadilo celé záznamy attribute/value/operator pouze v kopiích.
Původní snímky a jejich pořadí jsou zachované, žádný filtr, role nebo trigger
se neměnil. První přísné porovnání se na tomto rozdílu zastavilo; následný
důkaz zaznamenává normalizaci otevřeně.

Důkazy: `build/releases/private-replies-4f97e3a/build/` obsahuje
`private-reply-artifact-proof.json`, `private-reply-scope-proof.json`,
`private-reply-baseline.json` a `private-reply-verify.json`.
Kompatibilní návrat je předchozí web13c4212 s jeho úplným CI46375422018;
server getFeedPage00012-sef ani jeho nová čtecí cesta se při tomto kroku nemění.

Pro pozdější feedový pilot zůstává serverový/pilotní operátor připnutý na13c4212,
ale po jeho dočasném rollbacku obnovit aktuální ověřený UI web4f97e3a, aby se
nevzal zpět tento již vydaný motiv/ovládání. Klientský kontrakt a app-config
jsou mezi těmito aktivními weby stejné. Samotný pilot zůstává odložený.

### Ruční výsledek 22. 12. 2026

[Společná kontrola na DEV 23ed716](WEB_REGRESSION_2026-12-13.md#manual-dec22)
potvrdila čitelnost světlé i tmavé varianty. [Veřejný komentář](../../functions/create_comment.js)
zvýší `commentsCount`. [Soukromá odpověď](../../functions/create_private_reply.js)
se ukládá do `privateReplies` a veřejný počet nemění. V běžném detailu
ji [klient](../../lib/src/private_replies.dart) vyhledává jen pro odesílatele
a příjemce. Stejnou podmínku mají [Rules](../../firestore.rules) pro
čtení jedné zprávy i seznamu. Role administrátora sama přístup nedává.
[Moderační podklad](../../functions/content_lifecycle_evidence.js) vyžaduje
konkrétní hlášení a příslušné oprávnění. Tato cesta se zde netestovala.
