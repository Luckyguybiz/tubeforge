import type { AppHelpNetwork, HelpGuide } from '../en-ru';

export const frAppGuides: Record<AppHelpNetwork, HelpGuide> = {
  telegram: {
    name: 'Telegram',
    summary: 'Publiez des vidéos sur votre canal Telegram par l’intermédiaire de notre bot.',
    need: [
      'Telegram s’associe dans le studio web et dans l’application mobile.',
      'Un canal Telegram dont vous êtes propriétaire ou administrateur autorisé à publier. Les groupes ne peuvent pas être associés.',
      'Notre bot ajouté au canal comme administrateur autorisé à publier des messages. L’écran d’association contient un lien vers le bot.',
    ],
    steps: [
      'Dans le studio, ouvrez Chaînes et allez à la section Telegram. Dans l’application mobile, ouvrez l’onglet Chaînes et choisissez Telegram : la page d’association s’ouvre dans votre navigateur.',
      'Appuyez sur Se connecter avec Telegram et confirmez. Telegram confirme que c’est bien vous, et nous ne voyons jamais votre mot de passe Telegram.',
      'Suivez le lien vers le bot et ajoutez-le à votre canal comme administrateur autorisé à publier des messages.',
      'Indiquez le canal sous la forme @nom ou un lien t.me, puis appuyez sur Associer le canal.',
      'Le canal apparaît dans la liste. Dans l’application mobile, la page indique Canal associé et vous ramène à l’application.',
    ],
    check: [
      'Le canal figure dans la liste sous le nom qu’il porte dans Telegram.',
      'Dans Telegram, le bot fait partie des administrateurs du canal et peut publier des messages.',
    ],
    errors: [
      { problem: 'Canal introuvable. Vérifiez le nom et que le bot est déjà dans le canal.', fix: 'Ajoutez d’abord le bot au canal, puis indiquez de nouveau le canal sous la forme @nom ou un lien t.me.' },
      { problem: 'Nommez le bot administrateur avec le droit de publier des messages.', fix: 'Le bot est dans le canal, mais il ne peut pas publier. Ouvrez les administrateurs du canal dans Telegram et donnez au bot le droit de publier des messages.' },
      { problem: 'Seul un administrateur autorisé à publier peut associer le canal.', fix: 'Connectez-vous avec le compte Telegram propriétaire du canal ou qui l’administre avec le droit de publier.' },
      { problem: 'Ce lien a expiré. Recommencez l’association dans l’app.', fix: 'La page d’association ouverte depuis l’application mobile fonctionne pendant 30 minutes. Revenez dans l’application et choisissez de nouveau Telegram.' },
      { problem: 'La vidéo dépasse 50 Mo', fix: 'Telegram accepte les vidéos de bots jusqu’à 50 Mo. Compressez la vidéo ou choisissez-en une autre. Le titre et la description peuvent compter ensemble jusqu’à 1024 caractères.' },
      { problem: 'Les publications n’arrivent plus sur le canal.', fix: 'Avant chaque publication, nous vérifions que vous administrez toujours le canal et que le bot peut publier. Rendez au bot le droit d’administrateur pour publier des messages, puis associez de nouveau le canal.' },
    ],
    disconnect: [
      'Dans le studio : Chaînes, Déconnecter à côté du canal dans la section Telegram. Dans l’application mobile : ouvrez le canal et touchez Dissocier la chaîne. Le bot reste dans le canal jusqu’à ce que vous le retiriez dans Telegram.',
    ],
  },
  x: {
    name: 'X',
    summary: 'Publiez des vidéos avec du texte sur votre compte X. X est inclus dans les forfaits Solo et Studio.',
    need: [
      'L’application Auto Post Scheduler sur votre téléphone. X se connecte uniquement dans l’application : le studio web ne le propose pas.',
      'Le forfait Solo ou Studio. Avec Free, la tuile X porte la mention Solo et ouvre les forfaits à la place de la connexion.',
      'Un compte X auquel vous pouvez vous connecter depuis votre téléphone.',
    ],
    steps: [
      'Dans l’application mobile, ouvrez l’onglet Chaînes et choisissez X sous Connexions. Si vous ne le voyez pas, touchez Tous les réseaux.',
      'X ouvre sa page de connexion. Connectez-vous si on vous le demande et autorisez la publication.',
      'Vous revenez dans l’application et le compte apparaît dans votre liste.',
    ],
    check: [
      'L’application affiche Chaîne connectée, et le compte présent dans Mes chaînes est celui avec lequel vous vous êtes connecté à X.',
    ],
    errors: [
      { problem: 'X est inclus dans Solo et Studio', fix: 'Les publications sur X ne partent qu’avec un forfait payant. Votre chaîne X reste connectée : passez à Solo ou Studio, puis touchez Réessayer sur la publication.' },
      { problem: 'Vos publications X de ce mois sont épuisées', fix: 'Solo comprend 150 publications sur X par mois et Studio 600, et une publication avec un lien compte pour 10. La limite se renouvelle au début du mois suivant : touchez alors Réessayer.' },
      { problem: 'Le texte ne tient pas dans une publication.', fix: 'X accepte 280 caractères pour le titre et la description réunis et les compte à sa façon : un lien vaut 23 caractères, un emoji 2. Raccourcissez le texte.' },
      { problem: 'La vidéo est plus longue que ce qu’accepte ce réseau', fix: 'X accepte les vidéos jusqu’à 20 minutes. Raccourcissez la vidéo ou choisissez-en une autre.' },
    ],
    disconnect: [
      'Ouvrez le compte dans l’onglet Chaînes et touchez Dissocier la chaîne. Il est retiré de l’application avec ses vidéos et son calendrier. Ce qui est déjà publié reste sur X.',
    ],
  },
  tumblr: {
    name: 'Tumblr',
    summary: 'Publiez des vidéos avec du texte sur le blog principal de votre compte Tumblr via l’API Tumblr.',
    need: [
      'L’application Auto Post Scheduler sur votre téléphone. Tumblr se connecte uniquement dans l’application : le studio web ne le propose pas.',
      'Un compte Tumblr. Les publications vont sur son blog principal, et ce blog ne doit pas être privé.',
    ],
    steps: [
      'Dans l’application mobile, ouvrez l’onglet Chaînes et choisissez Tumblr sous Connexions. Si vous ne le voyez pas, touchez Tous les réseaux.',
      'Tumblr ouvre sa page de connexion. Connectez-vous si on vous le demande et autorisez l’accès.',
      'Vous revenez dans l’application et le blog apparaît dans votre liste.',
    ],
    check: [
      'L’application affiche Chaîne connectée, et la chaîne présente dans Mes chaînes porte le nom de votre blog principal.',
    ],
    errors: [
      { problem: 'Le service n’a pas confirmé la connexion', fix: 'Une cause connue : le compte n’a pas de blog principal sur lequel nous pouvons publier, par exemple parce que ce blog est privé. Rendez le blog principal public dans Tumblr et reconnectez-le. Si le blog est public, réessayez dans une minute.' },
      { problem: 'La vidéo dépasse la taille acceptée par Tumblr', fix: 'Tumblr accepte les vidéos jusqu’à 500 Mo et 10 minutes. Compressez ou raccourcissez la vidéo.' },
      { problem: 'Le texte ne tient pas dans une publication.', fix: 'Chaque paragraphe du titre et de la description peut compter jusqu’à 4096 caractères. Coupez le paragraphe trop long en deux.' },
      { problem: 'Tumblr a refusé la publication à cause de sa limite quotidienne.', fix: 'Tumblr limite le nombre de publications et d’imports d’un compte par jour. Publiez la vidéo le lendemain.' },
    ],
    disconnect: [
      'Ouvrez le blog dans l’onglet Chaînes et touchez Dissocier la chaîne. Il est retiré de l’application avec ses vidéos et son calendrier. Ce qui est déjà publié reste sur Tumblr.',
    ],
  },
  discord: {
    name: 'Discord',
    summary: 'Publiez des vidéos dans un salon Discord par l’intermédiaire d’un webhook.',
    need: [
      'L’application Auto Post Scheduler sur votre téléphone. Discord se connecte uniquement dans l’application : le studio web ne le propose pas.',
      'Un serveur Discord où vous pouvez ouvrir Paramètres du serveur et créer un webhook, et un salon textuel pour les vidéos.',
      'Le lien de ce webhook. Il fonctionne comme un mot de passe : toute personne qui le détient peut publier dans le salon, c’est pourquoi l’application le masque dès que vous l’avez collé.',
    ],
    steps: [
      'Dans l’application mobile, ouvrez l’onglet Chaînes et choisissez Discord sous Connexions. Si vous ne le voyez pas, touchez Tous les réseaux.',
      'Dans Discord, ouvrez Paramètres du serveur, puis Intégrations.',
      'Choisissez Webhooks et touchez Nouveau webhook. Indiquez le salon où les vidéos seront publiées.',
      'Touchez Copier l’URL du webhook, revenez dans l’application, collez le lien et touchez Connecter.',
    ],
    check: [
      'L’application affiche Chaîne connectée, et la chaîne présente dans Mes chaînes porte le nom du webhook.',
    ],
    errors: [
      { problem: 'Ce lien de webhook ne fonctionne pas', fix: 'Discord ne reconnaît pas ce webhook. Copiez à nouveau le lien dans Paramètres du serveur : Intégrations, Webhooks. Il commence par https://discord.com/api/webhooks/' },
      { problem: 'Discord a besoin d’un nouveau lien de webhook', fix: 'Le webhook a été supprimé dans Discord. Déconnectez cette chaîne et reconnectez Discord avec un nouveau lien depuis les paramètres du serveur.' },
      { problem: 'La vidéo est trop lourde pour Discord.', fix: 'Un webhook accepte les fichiers jusqu’à 20 Mo. Nous compressons nous-mêmes une vidéo plus lourde si elle dure 3 minutes au plus. Si elle est plus longue, compressez-la ou raccourcissez-la avant de l’ajouter.' },
      { problem: 'Le texte ne tient pas dans un message.', fix: 'Un message Discord contient le titre et la description réunis, jusqu’à 2000 caractères. Raccourcissez le texte.' },
    ],
    disconnect: [
      'Ouvrez la chaîne dans l’onglet Chaînes et touchez Dissocier la chaîne. Le webhook lui-même reste dans Discord : pour le fermer définitivement, supprimez-le dans Paramètres du serveur, Intégrations, Webhooks ou dans le salon lui-même : Modifier le salon, Intégrations, Webhooks.',
    ],
  },
  wordpress: {
    name: 'WordPress',
    summary: 'Publiez des vidéos sous forme d’articles sur votre site WordPress.com.',
    need: [
      'L’application Auto Post Scheduler sur votre téléphone. WordPress se connecte uniquement dans l’application : le studio web ne le propose pas.',
      'Un site WordPress.com sur lequel vous pouvez publier des articles et importer des fichiers. Un site privé ne peut pas être connecté.',
      'Une offre payante WordPress.com avec import de vidéos pour ce site. Sans elle, WordPress.com refuse la vidéo et l’article n’est pas publié.',
    ],
    steps: [
      'Dans l’application mobile, ouvrez l’onglet Chaînes et choisissez WordPress sous Connexions. Si vous ne le voyez pas, touchez Tous les réseaux.',
      'WordPress.com ouvre sa page de connexion. Connectez-vous, choisissez le site sur l’écran d’autorisation et autorisez l’accès.',
      'Vous revenez dans l’application et le site apparaît dans votre liste.',
    ],
    check: [
      'L’application affiche Chaîne connectée, et la chaîne présente dans Mes chaînes porte le nom du site.',
      'Une connexion associe un seul site. Pour en ajouter un autre, choisissez de nouveau WordPress et sélectionnez ce site.',
      'Un article publié contient le titre, la vidéo et la description sous forme de texte.',
    ],
    errors: [
      { problem: 'Cette offre WordPress.com n’accepte pas les vidéos', fix: 'Votre chaîne fonctionne. Passez le site à une offre WordPress.com avec import de vidéos, puis touchez Réessayer.' },
      { problem: 'Aucun compte compatible trouvé', fix: 'Le site choisi est privé, ou votre rôle sur ce site ne permet pas de publier des articles ou d’importer des fichiers. Choisissez un site où vous pouvez faire les deux et reconnectez-le.' },
      { problem: 'La vidéo dépasse la taille acceptée par WordPress', fix: 'Chaque site annonce sa propre limite d’import, et nous y comparons le fichier. Compressez la vidéo ou choisissez-en une autre.' },
    ],
    disconnect: [
      'Ouvrez le site dans l’onglet Chaînes et touchez Dissocier la chaîne. Il est retiré de l’application avec ses vidéos et son calendrier. Les articles déjà publiés restent sur le site.',
    ],
  },
  blogger: {
    name: 'Blogger',
    summary: 'Publiez un article texte pour chaque vidéo sur votre blog Blogger. La vidéo elle-même s’affiche depuis YouTube ou par un lien.',
    need: [
      'L’application Auto Post Scheduler sur votre téléphone. Blogger se connecte uniquement dans l’application : le studio web ne le propose pas.',
      'Un compte Google avec au moins un blog sur Blogger.',
      'Blogger n’accepte pas l’import de vidéos. L’article intègre le lecteur YouTube lorsque la même vidéo est publiée sur votre chaîne YouTube depuis l’application, ou renvoie par un lien vers la vidéo sur un autre réseau. Sans l’un ni l’autre, l’article affiche une image tirée de la vidéo.',
    ],
    steps: [
      'Dans l’application mobile, ouvrez l’onglet Chaînes et choisissez Blogger sous Connexions. Si vous ne le voyez pas, touchez Tous les réseaux.',
      'Google ouvre sa page de connexion. Choisissez le compte propriétaire du blog et autorisez l’accès à vos blogs Blogger. Sur la page de connexion Google, l’application apparaît sous le nom tubeforge.co : TubeForge est le service qui fait fonctionner Auto Post Scheduler.',
      'Vous revenez dans l’application. Une seule connexion associe tous les blogs du compte, chacun comme une chaîne à part.',
    ],
    check: [
      'L’application indique combien de chaînes ont été connectées, et chaque blog figure dans Mes chaînes.',
      'Un article publié contient le titre et la description sous forme de texte, les hashtags comme libellés et la vidéo sous forme de lecteur YouTube ou de lien.',
    ],
    errors: [
      { problem: 'Ce compte Google n’a pas de blog', fix: 'Créez un blog sur blogger.com ou restaurez celui qui a été supprimé, puis reconnectez Blogger.' },
      { problem: 'L’article est sorti avec une image et sans vidéo.', fix: 'La même vidéo n’a été publiée ni sur YouTube ni sur un autre réseau : il n’y avait donc rien à intégrer ni à lier. Programmez le même fichier sur YouTube à peu près à la même heure : l’article Blogger l’attend jusqu’à 2 heures.' },
      { problem: 'La chaîne a été déconnectée', fix: 'L’accès de Google à Blogger a été retiré ou ne couvre plus vos blogs. Reconnectez Blogger et autorisez l’accès.' },
    ],
    disconnect: [
      'Ouvrez le blog dans l’onglet Chaînes et touchez Dissocier la chaîne. Lorsque vous dissociez le dernier blog du compte, nous mettons aussi fin à l’accès chez Google. Vous pouvez également le retirer vous-même dans votre compte Google, dans la section sécurité, rubrique des applications tierces ayant accès au compte (security.google.com/settings/security/permissions). Dans cette liste, cherchez l’entrée dont le détail des accès mentionne Blogger.',
    ],
  },
  ghost: {
    name: 'Ghost',
    summary: 'Publiez des vidéos sous forme d’articles sur votre site Ghost.',
    need: [
      'L’application Auto Post Scheduler sur votre téléphone. Ghost se connecte uniquement dans l’application : le studio web ne le propose pas.',
      'Un site Ghost accessible en https et un accès à son administration.',
      'La clé Admin API d’une intégration personnalisée sur ce site. La Content API key ne convient pas.',
    ],
    steps: [
      'Dans l’application mobile, ouvrez l’onglet Chaînes et choisissez Ghost sous Connexions. Si vous ne le voyez pas, touchez Tous les réseaux.',
      'Ouvrez l’administration de Ghost : Settings, puis Integrations.',
      'Touchez Add custom integration et donnez-lui un nom, par exemple Auto Post Scheduler.',
      'Copiez l’API URL dans le champ Adresse du site et l’Admin API key dans le champ de la clé, puis touchez Connecter.',
    ],
    check: [
      'L’application affiche Chaîne connectée, et le site figure dans Mes chaînes.',
      'L’article est publié aussitôt : le titre, la description sous forme de texte et la vidéo, importée sur votre site Ghost.',
    ],
    errors: [
      { problem: 'Site Ghost introuvable', fix: 'Vérifiez l’adresse du site. Vous pouvez la copier depuis le champ API URL de l’intégration.' },
      { problem: 'Cette clé Admin API ne fonctionne pas', fix: 'Copiez-la à nouveau dans Ghost : Settings, Integrations, votre intégration, Admin API key. Elle a deux parties séparées par deux-points.' },
      { problem: 'Le site Ghost n’a pas répondu', fix: 'Vérifiez que le site s’ouvre dans un navigateur et réessayez.' },
      { problem: 'La vidéo dépasse la taille acceptée par votre site Ghost', fix: 'La limite d’import dépend de l’offre de votre site Ghost. Compressez la vidéo ou choisissez-en une autre.' },
      { problem: 'Votre site Ghost n’a pas accepté le format de la vidéo', fix: 'Ghost accepte le MP4 et le WebM. Enregistrez la vidéo en MP4 et importez-la à nouveau.' },
    ],
    disconnect: [
      'Ouvrez le site dans l’onglet Chaînes et touchez Dissocier la chaîne. L’intégration reste sur votre site Ghost jusqu’à ce que vous la supprimiez dans Settings, Integrations.',
    ],
  },
  misskey: {
    name: 'Misskey',
    summary: 'Publiez des vidéos sous forme de notes depuis votre compte sur n’importe quel serveur Misskey.',
    need: [
      'L’application Auto Post Scheduler sur votre téléphone. Misskey se connecte uniquement dans l’application : le studio web ne le propose pas.',
      'Un compte sur un serveur Misskey et l’adresse de ce serveur. Elle figure à la fin de votre identifiant complet : @name@misskey.io.',
    ],
    steps: [
      'Dans l’application mobile, ouvrez l’onglet Chaînes et choisissez Misskey sous Connexions. Si vous ne le voyez pas, touchez Tous les réseaux.',
      'Saisissez le serveur de votre compte ou choisissez-en un dans Serveurs populaires. Vous pouvez coller le lien de votre profil ou votre identifiant complet : l’application en tire l’adresse.',
      'Touchez Continuer. La connexion s’ouvre sur votre serveur : connectez-vous et autorisez la publication.',
      'Vous revenez dans l’application et le compte apparaît dans votre liste.',
    ],
    check: [
      'L’application affiche Chaîne connectée, et le compte figure dans Mes chaînes.',
      'Les limites de texte et de fichier sont celles qu’annonce votre serveur. L’application y compare la vidéo au moment où vous l’ajoutez.',
    ],
    errors: [
      { problem: 'L’adresse du serveur semble incorrecte', fix: 'Saisissez seulement l’adresse du serveur, par exemple misskey.io.' },
      { problem: 'Aucun serveur trouvé à cette adresse', fix: 'Vérifiez l’adresse : ce serveur n’existe pas ou ne répond pas pour le moment.' },
      { problem: 'Impossible de connecter ce serveur', fix: 'Cette adresse héberge un autre réseau ou une version trop ancienne. Vérifiez l’adresse ou choisissez un serveur parmi les suggestions.' },
      { problem: 'La vidéo dépasse la taille acceptée par Misskey', fix: 'La limite est fixée par votre serveur et par votre rôle sur celui-ci. Compressez la vidéo ou choisissez-en une autre.' },
      { problem: 'Le texte ne tient pas dans une note.', fix: 'Chaque serveur fixe la longueur de ses notes, et 3000 caractères s’appliquent lorsqu’il ne l’indique pas. Raccourcissez le titre et la description.' },
    ],
    disconnect: [
      'Ouvrez le compte dans l’onglet Chaînes et touchez Dissocier la chaîne. L’accès Misskey n’expire pas de lui-même : vous pouvez aussi le révoquer dans les paramètres de Misskey.',
    ],
  },
  pixelfed: {
    name: 'Pixelfed',
    summary: 'Publiez des vidéos depuis votre compte sur n’importe quel serveur Pixelfed.',
    need: [
      'L’application Auto Post Scheduler sur votre téléphone. Pixelfed se connecte uniquement dans l’application : le studio web ne le propose pas.',
      'Un compte sur un serveur Pixelfed et l’adresse de ce serveur. Elle figure à la fin de votre identifiant complet : @name@pixelfed.social.',
    ],
    steps: [
      'Dans l’application mobile, ouvrez l’onglet Chaînes et choisissez Pixelfed sous Connexions. Si vous ne le voyez pas, touchez Tous les réseaux.',
      'Saisissez le serveur de votre compte ou choisissez-en un dans Serveurs populaires. Vous pouvez coller le lien de votre profil ou votre identifiant complet : l’application en tire l’adresse.',
      'Touchez Continuer. La connexion s’ouvre sur votre serveur : connectez-vous et autorisez la publication.',
      'Vous revenez dans l’application et le compte apparaît dans votre liste.',
    ],
    check: [
      'L’application affiche Chaîne connectée, et le compte figure dans Mes chaînes.',
      'Les limites de texte et de fichier sont celles qu’annonce votre serveur. L’application y compare la vidéo au moment où vous l’ajoutez.',
    ],
    errors: [
      { problem: 'L’adresse du serveur semble incorrecte', fix: 'Saisissez seulement l’adresse du serveur, par exemple pixelfed.social.' },
      { problem: 'Aucun serveur trouvé à cette adresse', fix: 'Vérifiez l’adresse : ce serveur n’existe pas ou ne répond pas pour le moment.' },
      { problem: 'Impossible de connecter ce serveur', fix: 'Cette adresse héberge un autre réseau ou une version trop ancienne. Vérifiez l’adresse ou choisissez un serveur parmi les suggestions.' },
      { problem: 'La vidéo dépasse la taille acceptée par Pixelfed', fix: 'La limite est fixée par votre serveur. Compressez la vidéo ou choisissez-en une autre.' },
      { problem: 'Le texte ne tient pas dans une publication.', fix: 'Chaque serveur fixe la longueur de la légende, et 2000 caractères s’appliquent lorsqu’il ne l’indique pas. Raccourcissez le titre et la description.' },
    ],
    disconnect: [
      'Ouvrez le compte dans l’onglet Chaînes et touchez Dissocier la chaîne. Il est retiré de l’application avec ses vidéos et son calendrier. Ce qui est déjà publié reste sur votre serveur.',
    ],
  },
  viber: {
    name: 'Viber',
    summary: 'Publiez des vidéos sur votre chaîne Viber.',
    need: [
      'L’application Auto Post Scheduler sur votre téléphone. Viber se connecte uniquement dans l’application : le studio web ne le propose pas.',
      'Une chaîne Viber et son jeton. Seul le super administrateur de la chaîne voit Outils de développement et peut copier le jeton.',
      'Des vidéos en MP4, jusqu’à 50 Mo et 3 minutes. Viber n’accepte rien de plus lourd ni de plus long.',
    ],
    steps: [
      'Dans l’application mobile, ouvrez l’onglet Chaînes et choisissez Viber sous Connexions. Si vous ne le voyez pas, touchez Tous les réseaux.',
      'Ouvrez votre chaîne dans Viber et touchez son nom.',
      'Choisissez Outils de développement et touchez Copier le jeton.',
      'Revenez dans l’application, collez le jeton et touchez Connecter.',
    ],
    check: [
      'L’application affiche Chaîne connectée, et la chaîne figure dans Mes chaînes.',
      'Une publication arrive en deux messages : la vidéo d’abord, puis le titre et la description sous forme de texte, jusqu’à 7000 caractères.',
    ],
    errors: [
      { problem: 'Ce jeton Viber ne fonctionne pas', fix: 'Copiez-le à nouveau dans Viber : infos de la chaîne, Outils de développement, Copier le jeton.' },
      { problem: 'Le jeton doit venir du super administrateur de la chaîne', fix: 'Seul le super administrateur peut copier le jeton. Demandez-lui de vous l’envoyer ou ouvrez Viber avec son compte.' },
      { problem: 'Cette chaîne Viber est bloquée', fix: 'Viber a restreint cette chaîne. Vérifiez-la dans l’app Viber.' },
      { problem: 'La vidéo dépasse la taille acceptée par Viber', fix: 'Viber accepte les vidéos MP4 (H.264) jusqu’à 50 Mo et 3 minutes. Compressez ou raccourcissez la vidéo.' },
      { problem: 'Reconnectez Viber', fix: 'Le jeton ne fonctionne plus. Ouvrez Chaînes, choisissez Viber et collez un nouveau jeton. Les vidéos de la chaîne sont conservées.' },
    ],
    disconnect: [
      'Ouvrez la chaîne dans l’onglet Chaînes et touchez Dissocier la chaîne. Elle est retirée de l’application avec ses vidéos et son calendrier. Ce qui est déjà publié reste dans Viber.',
    ],
  },
  line: {
    name: 'LINE',
    summary: 'Envoyez des vidéos aux amis de votre compte officiel LINE.',
    need: [
      'L’application Auto Post Scheduler sur votre téléphone. LINE se connecte uniquement dans l’application : le studio web ne le propose pas.',
      'Un compte officiel LINE avec la Messaging API. S’il n’y a pas de chaîne Messaging API, activez-la dans LINE Official Account Manager : Settings, Messaging API.',
      'Chaque publication est une diffusion : elle part vers tous les amis du compte, et chaque ami atteint consomme le quota mensuel de messages du compte.',
    ],
    steps: [
      'Dans l’application mobile, ouvrez l’onglet Chaînes et choisissez LINE sous Connexions. Si vous ne le voyez pas, touchez Tous les réseaux.',
      'Ouvrez LINE Developers et connectez-vous avec votre compte LINE.',
      'Choisissez le fournisseur et la chaîne Messaging API de votre compte officiel.',
      'Dans l’onglet Messaging API, trouvez Channel access token (long-lived), touchez Issue et copiez le jeton.',
      'Revenez dans l’application, collez le jeton et touchez Connecter.',
    ],
    check: [
      'L’application affiche Chaîne connectée, et la chaîne présente dans Mes chaînes porte le nom de votre compte officiel.',
      'Les amis reçoivent la vidéo, puis le titre et la description sous forme de texte, jusqu’à 5000 caractères.',
    ],
    errors: [
      { problem: 'Ce jeton LINE ne fonctionne pas', fix: 'Émettez un nouveau jeton de chaîne longue durée dans LINE Developers : Messaging API, Channel access token, Issue.' },
      { problem: 'Vos messages LINE de ce mois sont épuisés', fix: 'Votre chaîne fonctionne. La limite de messages de votre compte officiel se renouvelle en début de mois, ou vous pouvez l’augmenter avec une offre LINE. Touchez ensuite Réessayer.' },
      { problem: 'La vidéo dépasse la taille acceptée par LINE', fix: 'LINE accepte les vidéos MP4 jusqu’à 200 Mo. Compressez la vidéo ou choisissez-en une autre.' },
      { problem: 'Reconnectez LINE', fix: 'Le jeton a été réémis ou révoqué. Ouvrez Chaînes, choisissez LINE et collez un nouveau jeton. Les vidéos de la chaîne sont conservées.' },
    ],
    disconnect: [
      'Ouvrez le compte dans l’onglet Chaînes et touchez Dissocier la chaîne. Le jeton lui-même reste valide dans LINE : pour qu’il cesse de fonctionner, réémettez-le dans LINE Developers.',
    ],
  },
  vk: {
    name: 'VK',
    summary: 'Publiez des vidéos avec un titre et une description dans les vidéos de votre profil VK.',
    need: [
      'L’application Auto Post Scheduler sur votre téléphone. VK se connecte uniquement dans l’application : le studio web ne le propose pas.',
      'Un compte VK ID, celui avec lequel vous vous connectez à VK. Les vidéos vont sur votre profil personnel ; les communautés ne peuvent pas être associées.',
      'Une vidéo au format MP4, MOV, M4V ou WebM.',
    ],
    steps: [
      'Dans l’application mobile, ouvrez l’onglet Chaînes et choisissez VK sous Connexions. Si vous ne le voyez pas, touchez Tous les réseaux.',
      'VK ID ouvre sa page de connexion. Connectez-vous si on vous le demande et autorisez l’accès à votre profil et à vos vidéos. Nous recevons votre identifiant d’utilisateur, vos nom et prénom, votre photo et l’identifiant d’appareil que VK ID attribue à la connexion.',
      'Vous revenez dans l’application et le profil apparaît dans votre liste sous votre nom.',
    ],
    check: [
      'L’application affiche Chaîne connectée, et la chaîne présente dans Mes chaînes porte vos prénom et nom de VK.',
      'La vidéo publiée apparaît dans les vidéos de votre profil, visible par tous. Aucune publication séparée n’est créée sur votre mur.',
    ],
    errors: [
      { problem: 'Connexion annulée', fix: 'La fenêtre VK ID s’est fermée avant que l’accès soit autorisé. Choisissez de nouveau VK et terminez la connexion.' },
      { problem: 'Autorisation de publication refusée', fix: 'VK ID a donné l’accès sans l’autorisation pour les vidéos. Reconnectez le compte et autorisez l’accès à vos vidéos.' },
      { problem: 'La chaîne a été déconnectée', fix: 'VK n’accepte plus notre accès, par exemple parce que l’application a été retirée dans VK ID. Reconnectez la chaîne et la vidéo sera publiée au prochain créneau libre.' },
      { problem: 'La description dépasse 5000 caractères', fix: 'VK autorise jusqu’à 5000 caractères dans la description d’une vidéo. Raccourcissez le texte.' },
      { problem: 'La plateforme a refusé la vidéo', fix: 'VK n’a pas accepté le fichier. Vérifiez la durée, le format et les règles de VK, puis choisissez une autre vidéo.' },
    ],
    disconnect: [
      'Ouvrez le profil dans l’onglet Chaînes et touchez Dissocier la chaîne. Il est retiré de l’application avec ses vidéos et son calendrier, et notre accès est aussi retiré dans VK ID. Ce qui est déjà publié reste sur VK.',
    ],
  },
  ok: {
    name: 'OK',
    summary: 'Publiez des vidéos avec un titre et une description dans la section Vidéos de votre profil OK.',
    need: [
      'L’application Auto Post Scheduler sur votre téléphone. OK se connecte uniquement dans l’application : le studio web ne le propose pas.',
      'Un compte OK. Les vidéos vont sur votre propre profil ; les groupes ne peuvent pas être associés.',
      'Un fichier vidéo de 1 Go au maximum.',
    ],
    steps: [
      'Dans l’application mobile, ouvrez l’onglet Chaînes et choisissez OK sous Connexions. Si vous ne le voyez pas, touchez Tous les réseaux.',
      'OK ouvre sa page de connexion. Connectez-vous si on vous le demande et autorisez l’accès à votre profil, l’accès prolongé et l’import de vidéos. Nous recevons votre identifiant d’utilisateur OK, votre nom et votre photo de profil.',
      'Vous revenez dans l’application et le profil apparaît dans votre liste sous votre nom.',
    ],
    check: [
      'L’application affiche Chaîne connectée, et la chaîne présente dans Mes chaînes porte votre nom sur OK.',
      'La vidéo publiée apparaît dans la section Vidéos de votre profil avec son titre et sa description, visible par tous.',
    ],
    errors: [
      { problem: 'Connexion annulée', fix: 'La fenêtre OK s’est fermée avant que l’accès soit autorisé. Choisissez de nouveau OK et terminez la connexion.' },
      { problem: 'Autorisation de publication refusée', fix: 'OK a donné l’accès sans l’autorisation d’importer des vidéos. Reconnectez le compte et autorisez l’accès à vos vidéos. Si cela se reproduit, OK n’a peut-être pas encore ouvert l’import de vidéos à notre application.' },
      { problem: 'La chaîne a été déconnectée', fix: 'OK n’accepte plus notre accès : il a été retiré sur ok.ru/settings/oauth, le mot de passe OK a été changé ou la chaîne n’a pas servi pendant 30 jours. Reconnectez la chaîne et la vidéo sera publiée au prochain créneau libre.' },
      { problem: 'La description dépasse 5000 caractères', fix: 'Pour OK, la description d’une vidéo peut compter jusqu’à 5000 caractères. Raccourcissez le texte.' },
      { problem: 'La vidéo dépasse la taille acceptée par OK', fix: 'OK accepte les fichiers jusqu’à 1 Go. Compressez la vidéo ou choisissez-en une autre.' },
      { problem: 'OK a refusé le texte.', fix: 'Le filtre d’OK n’a pas accepté le titre ou la description. Modifiez le texte et réessayez.' },
      { problem: 'OK vous demande de confirmer votre compte.', fix: 'OK n’accepte aucun import tant que votre compte n’y est pas confirmé. Ouvrez OK, suivez ses instructions, puis touchez Réessayer sur la publication.' },
    ],
    disconnect: [
      'Ouvrez le profil dans l’onglet Chaînes et touchez Dissocier la chaîne. Il est retiré de l’application avec ses vidéos et son calendrier. Ce qui est déjà publié reste sur OK. Pour retirer aussi notre accès chez OK, supprimez l’application sur ok.ru/settings/oauth.',
    ],
  },
};
