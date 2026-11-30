// Translations of the existing legal draft, not a new policy/version.
// Professional legal and native-language review remains a public launch gate.
const additionalTerms = <String, List<(String, String)>>{
  'it': [
    (
      '1. Servizio ed età',
      'ShoutOut è un’app pubblica di comunità per persone dai 16 anni. Durante la preparazione il servizio opera come ShoutOut; i dati completi del gestore e il contatto funzionante support@shoutout.app saranno aggiunti prima del lancio pubblico.',
    ),
    (
      '2. Contenuti e regole',
      'L’autore è responsabile di ogni Shout e commento. Il contenuto deve rispettare le Regole della comunità: in particolare sono vietati offerte illegali, molestie, dati personali altrui, spam e contenuti sessuali espliciti. ShoutOut non è un servizio di incontri né un servizio privato per organizzare contatti.',
    ),
    (
      '3. Moderazione',
      'Contenuti e account possono essere nascosti, rimossi o limitati a seguito di una segnalazione o di un nostro accertamento. A seconda della gravità, questo può comportare un avvertimento, un ban temporaneo o permanente. Spiegheremo il motivo della limitazione, salvo impedimenti di sicurezza o legali.',
    ),
    (
      '4. Contenuti pubblici e posizione',
      'Shout e commenti sono pubblici per gli utenti autenticati. La posizione serve solo a ordinare gli Shout vicini durante l’uso dell’app; gli altri utenti devono vedere la distanza, non il punto esatto dell’autore.',
    ),
    (
      '5. Disponibilità',
      'Possiamo modificare, sospendere o terminare il servizio. Non garantiamo disponibilità ininterrotta o l’accuratezza dei contenuti degli utenti. Possiamo modificare queste condizioni e richiederemo un nuovo consenso per modifiche sostanziali.',
    ),
  ],
  'fr': [
    (
      '1. Service et âge',
      'ShoutOut est une application communautaire publique pour les personnes de 16 ans et plus. Pendant sa préparation, le service est exploité sous le nom ShoutOut ; les coordonnées complètes de l’exploitant et le contact fonctionnel support@shoutout.app seront ajoutés avant le lancement public.',
    ),
    (
      '2. Vos contenus et les règles',
      'L’auteur est responsable de chaque Shout et commentaire. Le contenu doit respecter les Règles de la communauté : notamment aucune offre illégale, aucun harcèlement, aucune donnée personnelle d’autrui, aucun spam ni contenu sexuel explicite. ShoutOut n’est ni un service de rencontres ni un service privé de mise en relation.',
    ),
    (
      '3. Modération',
      'Les contenus et comptes peuvent être masqués, supprimés ou restreints à la suite d’un signalement ou de nos propres constatations. Selon la gravité, cela peut entraîner un avertissement, un bannissement temporaire ou définitif. Nous expliquerons le motif d’une restriction, sauf si des raisons de sécurité ou juridiques l’empêchent.',
    ),
    (
      '4. Contenu public et position',
      'Les Shouts et commentaires sont publics pour les utilisateurs connectés. La position sert uniquement à classer les Shouts à proximité pendant l’utilisation de l’application ; les autres utilisateurs doivent voir une distance, pas la position exacte de l’auteur.',
    ),
    (
      '5. Disponibilité',
      'Nous pouvons modifier, suspendre ou arrêter le service. Nous ne garantissons ni sa disponibilité permanente ni l’exactitude des contenus créés par les utilisateurs. Nous pouvons modifier ces conditions et demanderons une nouvelle acceptation pour les changements importants.',
    ),
  ],
  'eo': [
    (
      '1. Servo kaj aĝo',
      'ShoutOut estas publika komunuma aplikaĵo por homoj almenaŭ 16-jaraj. Dum preparado la servo funkcias kiel ShoutOut; la plenaj datumoj de la funkciiganto kaj funkcianta kontakto support@shoutout.app estos aldonitaj antaŭ publika lanĉo.',
    ),
    (
      '2. Via enhavo kaj reguloj',
      'La aŭtoro respondecas pri ĉiu Shout kaj komento. La enhavo devas observi la Komunumajn regulojn: precipe neniuj kontraŭleĝaj ofertoj, ĉikanado, personaj datumoj de aliaj, spamo aŭ eksplicita seksa enhavo. ShoutOut ne estas rendevua servo aŭ privata servo por aranĝi kontaktojn.',
    ),
    (
      '3. Moderado',
      'Enhavo kaj kontoj povas esti kaŝitaj, forigitaj aŭ limigitaj post raporto aŭ nia propra konstato. Laŭ la graveco tio povas rezultigi averton, provizoran aŭ konstantan blokadon. Ni klarigos la kialon de limigo, krom se sekurecaj aŭ juraj kialoj malhelpas tion.',
    ),
    (
      '4. Publika enhavo kaj loko',
      'Shout-oj kaj komentoj estas publikaj por ensalutintaj uzantoj. Loko estas uzata nur por ordigi proksimajn Shout-ojn dum uzado de la aplikaĵo; aliaj uzantoj devas vidi distancon, ne la precizan lokon de la aŭtoro.',
    ),
    (
      '5. Disponeblo',
      'Ni povas ŝanĝi, suspendi aŭ ĉesigi la servon. Ni ne garantias seninterrompan disponeblon aŭ precizecon de uzantokreita enhavo. Ni povas ŝanĝi ĉi tiujn kondiĉojn kaj petos novan akcepton por gravaj ŝanĝoj.',
    ),
  ],
};

const additionalPrivacy = <String, List<(String, String)>>{
  'it': [
    (
      '1. Titolare del trattamento',
      'Prima del lancio pubblico il titolare sarà ShoutOut. Fino ad allora questo è un ambiente di sviluppo. Le richieste sulla privacy saranno gestite tramite support@shoutout.app, che dovrà essere operativo prima del lancio.',
    ),
    (
      '2. Dati e finalità',
      'Trattiamo email e identificativo tecnico dell’account per l’accesso, un nickname per la presenza pubblica, Shout, commenti, reazioni, segnalazioni, blocchi e impostazioni. Durante l’uso dell’app utilizziamo la posizione precisa per mostrare contenuti vicini; non conserviamo una cronologia degli spostamenti al di fuori dell’uso dell’app.',
    ),
    (
      '3. Archiviazione e conservazione',
      'I dati sono conservati in Google Firebase. Un account attivo viene conservato durante l’uso del servizio. Dopo l’eliminazione dell’account, il contenuto pubblico viene nascosto; dati di sicurezza, identificativo dell’account, email, segnalazioni e contenuti necessari sono conservati per 60 giorni per prevenire abusi e tutelare pretese legali, poi eliminati o anonimizzati. Uno Shout scaduto e i suoi commenti dovrebbero essere eliminati dopo 7 giorni; in questo ambiente di sviluppo la conservazione può essere più lunga fino all’attivazione delle automazioni server.',
    ),
    (
      '4. Pubblicità, analisi e diritti',
      'Pubblicità e analisi di prodotto non sono attive in questa versione. Non venderemo dati personali identificabili, posizione precisa, email o contenuti. Prima di attivare analisi o personalizzazione facoltative, mostreremo una scelta separata. Hai i diritti di accesso, rettifica, cancellazione, limitazione, opposizione e portabilità previsti dalla legge; le richieste possono essere inviate all’indirizzo di contatto.',
    ),
  ],
  'fr': [
    (
      '1. Responsable du traitement',
      'Le responsable sera ShoutOut avant le lancement public. D’ici là, il s’agit d’un environnement de développement. Les questions de confidentialité seront traitées via support@shoutout.app, qui devra être opérationnel avant le lancement.',
    ),
    (
      '2. Données et finalités',
      'Nous traitons l’e-mail et un identifiant technique de compte pour la connexion, un pseudonyme pour la présence publique, les Shouts, commentaires, réactions, signalements, blocages et paramètres. Pendant l’utilisation, nous utilisons la position précise pour afficher les contenus proches ; nous ne conservons pas d’historique des déplacements en dehors de l’utilisation de l’application.',
    ),
    (
      '3. Stockage et conservation',
      'Les données sont stockées dans Google Firebase. Nous conservons le compte actif pendant l’utilisation du service. Après sa suppression, le contenu public est masqué ; les journaux de sécurité, l’identifiant du compte, l’e-mail, les signalements et les contenus nécessaires sont conservés 60 jours pour prévenir les abus et protéger les droits en justice, puis supprimés ou anonymisés. Un Shout expiré et ses commentaires devraient être supprimés après 7 jours ; la conservation peut être plus longue dans cet environnement de développement jusqu’au déploiement des automatismes serveur.',
    ),
    (
      '4. Publicité, analyse et droits',
      'La publicité et les analyses produit ne sont pas activées dans cette version. Nous ne vendrons pas de données personnelles identifiables, de position précise, d’e-mails ou de contenus. Avant d’activer une analyse ou personnalisation facultative, nous proposerons un choix séparé. Vous disposez des droits d’accès, de rectification, d’effacement, de limitation, d’opposition et de portabilité prévus par la loi ; les demandes peuvent être adressées au contact indiqué.',
    ),
  ],
  'eo': [
    (
      '1. Kiu prilaboras datumojn',
      'La datumreganto estos ShoutOut antaŭ la publika lanĉo. Ĝis tiam ĉi tio estas evoluiga medio. Demandoj pri privateco estos traktataj per support@shoutout.app, kiu devas funkcii antaŭ lanĉo.',
    ),
    (
      '2. Datumoj kaj celoj',
      'Ni prilaboras retadreson kaj teknikan kontidentigilon por ensaluto, kromnomon por publika ĉeesto, Shout-ojn, komentojn, reagojn, raportojn, blokojn kaj agordojn. Dum uzado de la aplikaĵo ni uzas precizan lokon por montri proksiman enhavon; ni ne konservas movhistorion ekster la uzado de la aplikaĵo.',
    ),
    (
      '3. Stokado kaj konservado',
      'Datumoj estas stokataj en Google Firebase. Ni konservas aktivan konton dum la servo estas uzata. Post kontoforigo publika enhavo estas kaŝita; sekurecaj registroj, kontidentigilo, retadreso, raportoj kaj necesa enhavo estas konservataj dum 60 tagoj por malhelpi misuzon kaj protekti jurajn postulojn, poste forigitaj aŭ anonimigitaj. Eksvalida Shout kaj ĝiaj komentoj devas esti forigitaj post 7 tagoj; konservado povas esti pli longa en ĉi tiu evoluiga medio ĝis deplojo de servila aŭtomatigo.',
    ),
    (
      '4. Reklamado, analizo kaj rajtoj',
      'Reklamado kaj produktaj analizoj ne estas aktivigitaj en ĉi tiu versio. Ni ne vendos identigeblajn personajn datumojn, precizan lokon, retadreson aŭ enhavon. Antaŭ aktivigo de laŭvola analizo aŭ personigo ni montros apartan elekton. Vi havas rajtojn de aliro, korekto, forigo, limigo, kontraŭstaro kaj porteblo laŭ la leĝo; petoj povas esti senditaj al la kontakta adreso.',
    ),
  ],
};

const additionalLifecyclePrivacy = <String, String>{
  'it':
      'I dati sono conservati in Google Firebase. Un account attivo viene conservato durante l’uso del servizio. Una copia privata di ogni Shout, commento pubblico e risposta privata viene creata al momento della pubblicazione. Uno Shout è pubblico fino alla scadenza o a un’eliminazione anticipata, poi rimane nella cronologia di sola lettura dell’autore per 7 giorni. Il contenuto rimane nell’archivio privato per altri 60 giorni, poi viene eliminato. Segnalazioni, moderazione e segnalazioni ripetute non estendono questo termine. Un moderatore può accedere a una risposta privata solo tramite una segnalazione specifica, senza esplorare le conversazioni. L’eliminazione dell’account nasconde i contenuti pubblici e conserva i dati di sicurezza necessari per 60 giorni dalla richiesta; resta valido qualsiasi termine vincolante del contenuto che scada prima.',
  'fr':
      'Les données sont stockées dans Google Firebase. Le compte actif est conservé pendant l’utilisation du service. Une copie privée de chaque Shout, commentaire public et réponse privée est créée lors de la publication. Un Shout est public jusqu’à son expiration ou sa suppression anticipée, puis reste 7 jours dans l’historique de son auteur, en lecture seule. Le contenu reste 60 jours supplémentaires dans des archives privées, puis est supprimé. Les signalements, la modération et les signalements répétés ne prolongent pas ce délai. Un modérateur ne peut accéder à une réponse privée que via un signalement précis, sans parcourir les conversations. La suppression du compte masque les contenus publics et conserve les données de sécurité nécessaires pendant 60 jours à partir de la demande ; tout délai contraignant du contenu arrivant plus tôt reste applicable.',
  'eo':
      'Datumoj estas stokataj en Google Firebase. Aktiva konto estas konservata dum uzado de la servo. Privata kopio de ĉiu Shout, publika komento kaj privata respondo estas kreata ĉe publikigo. Shout estas publika ĝis eksvalidiĝo aŭ pli frua forigo, poste restas en la nurlega historio de sia aŭtoro dum 7 tagoj. La enhavo restas en privata arkivo dum pliaj 60 tagoj kaj poste estas forigata. Raportado, moderado kaj ripetaj raportoj ne plilongigas ĉi tiun limdaton. Moderanto povas aliri privatan respondon nur per konkreta raporto, sen foliumi konversaciojn. Kontoforigo kaŝas publikan enhavon kaj konservas necesajn sekurecajn datumojn dum 60 tagoj ekde la forigpeto; ĉiu pli frua deviga limdato de enhavo restas valida.',
};

const additionalIdentityDisclosure = <String, String>{
  'it':
      'Conserviamo i collegamenti documentati tra contatti verificati e incarnazioni degli account fino al termine applicabile di eliminazione dell’account. Solo gli amministratori e il proprietario possono usare un contatto esatto per trovare gli account conservati e il loro archivio di contenuti pubblici. Gli accessi sono registrati. Questo non consente un accesso generale alle conversazioni private e non permette di recuperare dati eliminati o una cronologia di contatti mai acquisita.',
  'fr':
      'Nous conservons les liens attestés entre les contacts vérifiés et les incarnations de comptes jusqu’à l’échéance de suppression du compte applicable. Seuls les administrateurs et le propriétaire peuvent utiliser une coordonnée exacte pour retrouver les comptes conservés et leurs archives de contenu public. Les accès sont audités. Cela ne donne aucun accès général aux conversations privées et ne permet pas de restaurer des données supprimées ou un historique de contacts jamais recueilli.',
  'eo':
      'Ni konservas dokumentitajn ligojn inter konfirmitaj kontaktoj kaj kontaj enkarniĝoj ĝis la aplikebla kontoforiga limdato. Nur administrantoj kaj la posedanto povas uzi precizan kontakton por trovi konservitajn kontojn kaj ilian arkivon de publika enhavo. Aliro estas aŭditata. Ĉi tio ne donas ĝeneralan aliron al privataj konversacioj kaj ne povas restarigi forigitajn datumojn aŭ kontakthistorion, kiu neniam estis konservita.',
};
