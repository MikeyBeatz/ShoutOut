String feedDistanceHelp(String language) => _help[language] ?? _help['cs']!;
const _help = {
  'cs':
      'Ve feedu měníš kategorii a řazení. Maximální vzdálenost příspěvků najdeš v Profil → Systém; výchozí je 50 km. Menší limit se nepřekročí ani při prázdném feedu a ukládá se k účtu i pro další zařízení. Nejblíž hledá nejbližší příspěvky po dávkách. Top zohledňuje reakce a Končící zvýrazní obsah před expirací. Propagace respektují tvůj limit, nejvýše však 20 km.',
  'en':
      'Change category and sorting in the feed. Find Maximum distance of posts in Profile → System; the default is 50 km. A smaller limit is respected even when the feed is empty and is saved to your account across devices. Nearest finds nearby posts in batches. Top considers reactions and Ending soon highlights posts nearing expiry. Promotions respect your limit, up to 20 km.',
  'de':
      'Kategorie und Sortierung änderst du im Feed. Die maximale Entfernung findest du unter Profil → System; standardmäßig sind es 50 km. Ein kleineres Limit gilt auch bei leerem Feed und wird geräteübergreifend im Konto gespeichert. Nähe lädt nahe Beiträge in Seiten. Top berücksichtigt Reaktionen, Endet zeigt bald ablaufende Inhalte. Werbung beachtet dein Limit, höchstens jedoch 20 km.',
  'pl':
      'Kategorię i sortowanie zmienisz w kanale. Maksymalną odległość wpisów znajdziesz w Profil → System; domyślnie to 50 km. Mniejszy limit obowiązuje także przy pustym kanale i jest zapisany na koncie dla wszystkich urządzeń. Najbliżej wczytuje pobliskie wpisy partiami. Top uwzględnia reakcje, a Kończące się — termin wygaśnięcia. Promocje respektują limit, maksymalnie 20 km.',
  'sk':
      'Vo feede meníš kategóriu a radenie. Maximálnu vzdialenosť príspevkov nájdeš v Profil → Systém; predvolená je 50 km. Menší limit platí aj pri prázdnom feede a ukladá sa k účtu pre ďalšie zariadenia. Najbližšie hľadá blízke príspevky po dávkach. Top zohľadňuje reakcie a Končiace obsah pred expiráciou. Propagácie rešpektujú tvoj limit, najviac však 20 km.',
  'uk':
      'У стрічці змінюються категорія та сортування. Максимальна відстань дописів доступна в Профіль → Система; типово це 50 км. Менший ліміт діє навіть для порожньої стрічки та зберігається в обліковому записі для інших пристроїв. Найближчі дописи завантажуються порціями. Топ враховує реакції, а Завершуються — строк дії. Просування враховує ваш ліміт, але не більше 20 км.',
  'vi':
      'Đổi danh mục và cách sắp xếp trong bảng tin. Khoảng cách tối đa của bài đăng nằm trong Hồ sơ → Hệ thống; mặc định là 50 km. Giới hạn nhỏ hơn vẫn được giữ khi bảng tin trống và được lưu cho tài khoản trên các thiết bị. Gần nhất tải bài đăng gần bạn theo từng đợt. Top xét phản ứng, Sắp hết hạn ưu tiên bài sắp kết thúc. Quảng bá tuân theo giới hạn của bạn, tối đa 20 km.',
  'it':
      'Nel feed cambi categoria e ordinamento. La distanza massima dei post è in Profilo → Sistema; il valore iniziale è 50 km. Un limite inferiore vale anche con il feed vuoto ed è salvato nell’account per tutti i dispositivi. Vicini carica i post più vicini a pagine. Top considera le reazioni e In scadenza evidenzia i post prossimi alla scadenza. Le promozioni rispettano il limite, fino a 20 km.',
  'fr':
      'Changez la catégorie et le tri dans le fil. La distance maximale des publications se trouve dans Profil → Système ; elle est de 50 km par défaut. Une limite plus petite reste valable même si le fil est vide et est enregistrée pour votre compte sur tous les appareils. À proximité charge les publications proches par pages. Top tient compte des réactions et Bientôt expirés de l’expiration. Les promotions respectent votre limite, au maximum 20 km.',
  'eo':
      'En la fluo vi ŝanĝas kategorion kaj ordigon. La maksimuma distanco de afiŝoj estas en Profilo → Sistemo; la defaŭlto estas 50 km. Pli malgranda limo validas ankaŭ por malplena fluo kaj konserviĝas en via konto por aliaj aparatoj. Plej proksimaj ŝargas proksimajn afiŝojn po paĝoj. Top konsideras reagojn kaj Baldaŭ finiĝontaj la eksvalidiĝon. Reklamoj respektas vian limon, maksimume 20 km.',
};
