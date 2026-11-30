# Soukromé odpovědi – motiv a ovládání

Vlastník schválil samostatnou opravu vzhledu a existujících akcí; ruční
kontrolu chce spojit s pozdějším společným průchodem. Cíl případného vydání
je pouze DEV web `shoutout-dev-46c81`, po úplném CI přesného zdroje.

## Příčina a změna

[Původní karta](../../lib/src/private_replies.dart) používala pevné světlé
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

## Vydání a zbývající kontrola

Kód je připravený ve větvi `fix/private-replies-theme-actions`, navazující
na dosud vydaný kompaktní feed. Úplné CI přesného commitu a DEV vydání čekají.
Před vydáním ověřit čistý checkout/artefakt, nezměněný app-config, Functions,
Rules, oba joby a původní data; po vydání skutečné veřejné hashe obou DEV adres.
Kompatibilní návrat je předchozí web13c4212 s jeho úplným CI46375422018;
server getFeedPage00012-sef ani jeho nová čtecí cesta se při tomto kroku nemění.

Ruční vizuální kontrola na dostupné existující odpovědi zůstává odložená
do společného klientského bloku. Touto opravou nevznikají nové živé Shouty,
soukromé zprávy, obrázky nebo Auth účty. Dříve odložený feedový pilot se
nespouští automaticky. Celý audit přístupnosti, rozložení a MVP regrese zůstávají
otevřené; k dosavadním stupnicím se doplní dílčí důkazy bez změny vah.
