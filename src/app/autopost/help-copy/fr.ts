import type { HelpCopy } from './en-ru';
import { frAppGuides } from './app-networks/fr';

export const fr: HelpCopy = {
  title: 'Centre d’aide',
  lead: 'Comment associer chaque réseau à Auto Post Scheduler, ce qu’il faut prévoir avant de commencer et que faire en cas de problème.',
  metaDescription: 'Guides pas à pas pour associer YouTube, Instagram, TikTok, les Pages Facebook, Telegram, X, LinkedIn et d’autres réseaux à Auto Post Scheduler.',
  labels: {
    need: 'Ce dont vous avez besoin', steps: 'Comment associer', check: 'Vérifiez que ça a marché', errors: 'En cas de problème',
    disconnect: 'Déconnecter', openStudio: 'Ouvrir le studio', allGuides: 'Tous les guides', general: 'Avant de commencer',
    getApp: 'Télécharger l’application', appClosed: 'Les nouvelles connexions à {name} sont fermées pour le moment. Ce guide s’appliquera à la réouverture.',
    appTesters: 'Dans l’application mobile, {name} n’est ouvert pour l’instant qu’aux testeurs.',
    support: 'Toujours bloqué ?', supportLead: 'Écrivez à support@tubeforge.co ou utilisez le formulaire d’assistance. Indiquez-nous le réseau et le message exact que vous avez vu.',
  },
  general: [
    'Vous associez vos comptes dans le studio : Chaînes, puis le réseau voulu. Le réseau ouvre sa propre fenêtre de connexion, et c’est le compte auquel vous y êtes connecté qui est associé. Si vous gérez plusieurs comptes, vérifiez lequel est actif avant de continuer.',
    'Certains réseaux se connectent dans l’application mobile. Telegram s’associe dans le studio comme dans l’application. X, Tumblr, Discord, WordPress, Blogger, Ghost, Misskey, Pixelfed, Viber, LINE, VK et OK se connectent uniquement dans l’application : ouvrez-y l’onglet Chaînes et choisissez le réseau. Leur guide le précise dès le début.',
    'Le forfait gratuit inclut 3 chaînes associées. Quand il est plein, le studio affiche : Votre forfait n’a plus de place pour une autre chaîne. Déconnectez une chaîne ou choisissez un forfait plus grand dans Forfaits.',
    'Les vidéos peuvent être au format MP4, MOV ou WebM, jusqu’à 2 Go. Ensuite, chaque réseau applique ses propres limites, indiquées dans son guide.',
    'L’heure programmée doit se situer au moins 15 minutes plus tard. Prochain créneau libre utilise le calendrier de la chaîne que vous définissez avec Modifier le calendrier.',
    'Nous ne publions que ce que vous programmez vous-même. Si vous déconnectez une chaîne, nous retirons notre accès et ses vidéos programmées du studio. Ce qui est déjà publié reste sur le réseau.',
  ],
  networks: {
    youtube: {
      name: 'YouTube',
      summary: 'Mettez en ligne des vidéos et des Shorts sur une chaîne YouTube qui vous appartient ou que vous gérez.',
      need: [
        'Un compte Google avec une chaîne YouTube. Un compte Google sans chaîne ne peut pas être associé.',
        'Un accès de propriétaire ou de gestionnaire à la chaîne si elle appartient à un compte de marque.',
      ],
      steps: [
        'Dans le studio, ouvrez Chaînes et choisissez YouTube (ou Ajouter une chaîne si vous en avez déjà une).',
        'Connectez-vous avec Google et choisissez la chaîne à utiliser. Sur les écrans de Google, l’application s’affiche sous le nom TubeForge, le service qui fait fonctionner Auto Post Scheduler.',
        'Autorisez les deux accès demandés : gérer vos vidéos YouTube et consulter votre compte YouTube. Sans eux, nous ne pouvons ni mettre en ligne de vidéos ni afficher la chaîne.',
        'Vous revenez dans le studio et la chaîne apparaît dans Mes chaînes avec le statut Connectée.',
      ],
      check: [
        'Le nom et l’image de la chaîne dans Mes chaînes correspondent à votre chaîne YouTube.',
        'Ajouter une vidéo ouvre l’éditeur avec cette chaîne sélectionnée.',
      ],
      errors: [
        { problem: 'Reconnectez YouTube et autorisez la mise en ligne de vidéos.', fix: 'Sur l’écran Google, l’autorisation de mise en ligne n’était pas cochée. Associez de nouveau la chaîne et laissez les deux cases cochées.' },
        { problem: 'Reconnectez YouTube et autorisez la consultation des informations de votre chaîne.', fix: 'L’autorisation de consultation n’a pas été accordée. Associez de nouveau la chaîne et accordez-la.' },
        { problem: 'Aucune chaîne compatible trouvée dans le compte sélectionné.', fix: 'Le compte Google n’a pas de chaîne YouTube. Créez-en une sur youtube.com ou connectez-vous avec le compte Google propriétaire de la chaîne.' },
        { problem: 'La chaîne est déjà associée à un autre profil TubeForge.', fix: 'Une chaîne ne peut être associée qu’à un seul profil. Connectez-vous à ce profil et déconnectez d’abord la chaîne à cet endroit.' },
        { problem: 'Une vidéo a été décalée au créneau suivant à cause de la limite quotidienne.', fix: 'YouTube limite le nombre de mises en ligne que les applications peuvent faire par jour. Le studio conserve la vidéo et la publie au prochain créneau libre.' },
      ],
      disconnect: [
        'Chaînes, Déconnecter à côté de la chaîne. Vous pouvez aussi retirer l’accès dans votre compte Google, dans la section sécurité, rubrique des applications tierces ayant accès au compte (security.google.com/settings/security/permissions), où l’application figure sous le nom TubeForge.',
      ],
    },
    instagram: {
      name: 'Instagram',
      summary: 'Publiez des reels sur un compte Instagram professionnel.',
      need: [
        'Un compte Instagram professionnel : Entreprise ou Créateur. Les comptes personnels ne peuvent pas publier via des applications. Vous pouvez changer gratuitement dans l’application Instagram : Paramètres, Type de compte et outils, Passer à un compte professionnel.',
      ],
      steps: [
        'Dans le studio, ouvrez Chaînes et choisissez Instagram.',
        'Connectez-vous à Instagram dans la fenêtre qui s’ouvre et autorisez l’accès demandé.',
        'Vous revenez dans le studio et le compte apparaît dans Mes chaînes.',
      ],
      check: [
        'Le nom du compte dans Mes chaînes correspond à votre nom d’utilisateur Instagram.',
        'Ajouter une vidéo ouvre l’éditeur avec ce compte sélectionné.',
      ],
      errors: [
        { problem: 'Connectez un compte Instagram professionnel pour publier des reels.', fix: 'Le compte est personnel. Passez-le en Entreprise ou Créateur dans l’application Instagram, puis associez-le de nouveau.' },
        { problem: 'Reconnectez la plateforme, sélectionnez le compte souhaité et accordez les autorisations demandées.', fix: 'Certaines autorisations ont été désactivées sur l’écran Instagram. Associez de nouveau le compte et laissez-les activées.' },
        { problem: 'Ce n’est pas le bon compte qui a été associé.', fix: 'Instagram associe le compte auquel vous êtes connecté dans ce navigateur. Déconnectez-le, changez de compte sur instagram.com, puis recommencez.' },
      ],
      disconnect: [
        'Chaînes, Déconnecter à côté du compte. Vous pouvez aussi retirer l’application dans Instagram, dans les paramètres, rubrique des applications et sites web.',
      ],
    },
    tiktok: {
      name: 'TikTok',
      summary: 'Publiez des vidéos sur votre profil TikTok avec les options exigées par TikTok.',
      need: [
        'Un compte TikTok auquel vous pouvez vous connecter dans ce navigateur.',
      ],
      steps: [
        'Dans le studio, ouvrez Chaînes et choisissez TikTok.',
        'Connectez-vous à TikTok et autorisez l’accès demandé.',
        'Vous revenez dans le studio et le profil apparaît dans Mes chaînes.',
      ],
      check: [
        'Quand vous ajoutez une vidéo, l’éditeur affiche votre pseudo TikTok et la durée maximale que TikTok autorise pour votre compte.',
      ],
      errors: [
        { problem: 'La vidéo est plus longue que ce que TikTok autorise.', fix: 'L’éditeur affiche la limite fixée par TikTok pour votre compte. Raccourcissez la vidéo ou choisissez-en une autre.' },
        { problem: 'La publication n’apparaît pas tout de suite.', fix: 'TikTok traite chaque vidéo pendant quelques minutes avant qu’elle s’affiche sur votre profil.' },
        { problem: 'Qui peut voir la publication, les commentaires, les duos et la déclaration de contenu de marque.', fix: 'TikTok exige de les choisir pour chaque publication. L’éditeur vous les demande avant de publier.' },
      ],
      disconnect: [
        'Chaînes, Déconnecter à côté du profil. Vous pouvez aussi retirer l’accès dans TikTok, dans les paramètres de confidentialité et de sécurité, rubrique des autorisations des applications.',
      ],
    },
    facebook: {
      name: 'Pages Facebook',
      summary: 'Publiez des reels sur les Pages Facebook que vous gérez.',
      need: [
        'Une Page Facebook sur laquelle vous avez le contrôle total (accès Facebook avec le droit de créer du contenu). Les profils personnels ne peuvent pas être associés, seulement les Pages.',
      ],
      steps: [
        'Dans le studio, ouvrez Chaînes et cliquez sur Continue with Facebook.',
        'Facebook demande quelles Pages partager. Choisissez l’option qui n’autorise que les Pages actuelles et cochez celles que vous voulez, ou autorisez toutes les Pages.',
        'Vérifiez la demande d’accès : créer et gérer du contenu sur votre Page, lire le contenu publié sur la Page, afficher la liste des Pages que vous gérez. Cliquez sur Enregistrer.',
        'Vous revenez dans le studio et chaque Page choisie apparaît dans Mes chaînes.',
      ],
      check: [
        'Toutes les Pages que vous avez choisies figurent dans Mes chaînes avec leur nom et leur image.',
        'Avant de programmer, l’éditeur vous demande de confirmer que le reel sera public sur la Page sélectionnée.',
      ],
      errors: [
        { problem: 'Aucune Page Facebook trouvée. Reconnectez-vous et sélectionnez au moins une Page que vous gérez.', fix: 'Aucune Page n’a été cochée sur l’écran Facebook, ou vous ne gérez pas encore de Page. Créez une Page ou associez de nouveau le compte et cochez-la.' },
        { problem: 'Une Page manque après l’association.', fix: 'Associez de nouveau le compte, choisissez Modifier les paramètres sur l’écran Facebook et cochez cette Page.' },
        { problem: 'La publication ne fonctionne plus.', fix: 'Votre rôle sur la Page a changé ou l’accès a été retiré dans Facebook. Reconnectez la Page depuis Chaînes.' },
      ],
      disconnect: [
        'Chaînes, Déconnecter à côté de la Page. Vous pouvez aussi retirer Auto Post Scheduler dans Facebook, dans Paramètres et confidentialité, Paramètres, Intégrations professionnelles.',
      ],
    },
    bluesky: {
      name: 'Bluesky',
      summary: 'Publiez des vidéos sur votre compte Bluesky.',
      need: [
        'Un compte Bluesky. Les comptes sur d’autres serveurs fonctionnent aussi : il vous faut votre pseudo complet, par exemple name.example.com.',
        'Les règles de Bluesky demandent d’indiquer clairement qu’une publication est payée, sponsorisée ou promotionnelle, par exemple dans le texte.',
      ],
      steps: [
        'Dans le studio, ouvrez Chaînes et choisissez Bluesky. Pour un compte sur un autre serveur, ouvrez Compte Bluesky sur un autre serveur ? et saisissez votre pseudo.',
        'Connectez-vous sur votre serveur Bluesky et autorisez l’accès.',
        'Vous revenez dans le studio et le compte apparaît dans Mes chaînes.',
      ],
      check: [
        'Le pseudo affiché dans Mes chaînes est le vôtre.',
      ],
      errors: [
        { problem: 'Aucun compte Bluesky ne correspond à ce pseudo. Vérifiez-le, par exemple name.bsky.social.', fix: 'Vérifiez l’orthographe du pseudo, par exemple name.bsky.social, puis réessayez.' },
        { problem: 'Vous vous êtes connecté à un autre compte Bluesky que celui indiqué. Reconnectez-vous avec ce compte.', fix: 'Le serveur vous a connecté à un autre compte que le pseudo saisi. Déconnectez-vous à cet endroit ou saisissez le pseudo du compte que vous avez utilisé.' },
        { problem: 'Bluesky accepte les vidéos jusqu’à 300 Mo et 10 minutes.', fix: 'La vidéo dépasse cette limite. Raccourcissez-la ou compressez-la, puis mettez-la de nouveau en ligne.' },
      ],
      disconnect: [
        'Chaînes, Déconnecter à côté du compte. Cela met aussi fin à notre session sur votre serveur Bluesky.',
      ],
    },
    threads: {
      name: 'Threads',
      summary: 'Publiez des vidéos avec du texte sur votre profil Threads.',
      need: [
        'Un profil Threads. Il se crée dans l’app Threads avec votre compte Instagram.',
      ],
      steps: [
        'Dans le studio, ouvrez Chaînes et choisissez Threads.',
        'Connectez-vous à Threads dans la fenêtre qui s’ouvre et autorisez l’accès à votre profil et à la publication.',
        'Vous revenez au studio et le profil apparaît dans Mes chaînes sous la forme @nom, avec sa photo.',
      ],
      check: [
        'Le @nom dans Mes chaînes est bien le vôtre.',
        'Quand vous ajoutez une vidéo, l’éditeur compte le texte jusqu’à 500 caractères et vous demande de confirmer que la publication sera publique.',
        'Après la publication, l’Historique affiche un lien vers la publication sur Threads.',
      ],
      errors: [
        { problem: 'Reconnexion nécessaire', fix: 'Threads n’accepte plus notre accès : il a expiré ou l’app a été retirée dans les paramètres de Threads. Cliquez sur Reconnecter à côté du profil et reconnectez-vous.' },
        { problem: 'Threads accepte les vidéos MP4 et MOV jusqu’à 1 Go et 5 minutes.', fix: 'Raccourcissez ou compressez la vidéo, ou exportez-la en MP4, puis choisissez-la à nouveau.' },
        { problem: 'Le texte dépasse 500 caractères.', fix: 'Threads autorise 500 caractères par publication, et le compteur sous le texte indique combien il en reste. Raccourcissez le titre et la description.' },
      ],
      disconnect: [
        'Chaînes, Déconnecter à côté du profil. Vous pouvez aussi retirer l’app dans Threads : Paramètres, Compte, Autorisations des sites web.',
      ],
    },
    linkedin: {
      name: 'LinkedIn',
      summary: 'Publiez des vidéos avec du texte sur votre profil LinkedIn personnel.',
      need: [
        'Un profil LinkedIn personnel. Les pages d’entreprise ne peuvent pas encore être associées.',
      ],
      steps: [
        'Dans le studio, ouvrez Chaînes et choisissez LinkedIn.',
        'Connectez-vous à LinkedIn dans la fenêtre qui s’ouvre et autorisez l’accès à votre nom et à votre photo ainsi que la publication en votre nom.',
        'Vous revenez au studio et le profil apparaît dans Mes chaînes avec votre nom et votre photo.',
      ],
      check: [
        'Le nom dans Mes chaînes est bien le vôtre.',
        'Quand vous ajoutez une vidéo, l’éditeur compte le texte jusqu’à 3000 caractères et vous demande de confirmer que la publication sera publique sur votre profil.',
        'Après la publication, l’Historique affiche un lien vers la publication sur LinkedIn.',
      ],
      errors: [
        { problem: 'Reconnexion nécessaire', fix: 'L’accès LinkedIn dure 60 jours, puis expire. Il s’arrête aussi si vous retirez l’app dans les paramètres de LinkedIn. Cliquez sur Reconnecter à côté du profil et reconnectez-vous.' },
        { problem: 'LinkedIn accepte les vidéos MP4 de 75 Ko à 500 Mo et de 3 secondes à 30 minutes.', fix: 'Exportez la vidéo en MP4, raccourcissez-la ou compressez-la dans ces limites, puis choisissez-la à nouveau.' },
        { problem: 'Le texte dépasse 3000 caractères.', fix: 'LinkedIn autorise 3000 caractères par publication, et le compteur sous le texte indique combien il en reste. Raccourcissez le titre et la description.' },
      ],
      disconnect: [
        'Chaînes, Déconnecter à côté du profil. Vous pouvez aussi retirer l’app dans LinkedIn, sur la page des services autorisés : linkedin.com/psettings/permitted-services.',
      ],
    },
    pinterest: {
      name: 'Pinterest',
      summary: 'Publiez des vidéos en épingles sur un tableau public de votre compte professionnel Pinterest.',
      need: [
        'Un compte professionnel Pinterest. Pinterest n’ouvre pas les tableaux des comptes personnels aux applications comme la nôtre : associez donc un compte professionnel. Il est gratuit, et vous pouvez y passer dans les paramètres de Pinterest.',
        'Au moins un tableau public. L’épingle avec la vidéo est publiée sur le tableau que vous choisissez pour chaque vidéo, et la liste ne montre que les tableaux publics.',
        'Pinterest s’associe dans le studio web comme dans l’application mobile. Ce guide suit le studio, où vous choisissez le tableau de chaque vidéo.',
      ],
      steps: [
        'Dans le studio, ouvrez Chaînes et choisissez Pinterest.',
        'Connectez-vous à Pinterest dans la fenêtre qui s’ouvre et autorisez l’accès. Nous recevons l’identifiant de votre compte, votre nom d’utilisateur et votre photo de profil, et nous lisons vos tableaux pour que vous en choisissiez un pour chaque vidéo.',
        'Vous revenez au studio et le profil apparaît dans Mes chaînes.',
      ],
      check: [
        'Le profil affiché dans Mes chaînes est celui avec lequel vous vous êtes connecté à Pinterest.',
        'Quand vous ajoutez une vidéo, le formulaire affiche vos tableaux publics. Choisissez-en un et confirmez qu’une épingle avec cette vidéo y sera publiée.',
        'Après la publication, l’Historique affiche un lien vers l’épingle.',
      ],
      errors: [
        { problem: 'Votre profil Pinterest n’a aucun tableau public. Créez-en un sur Pinterest, puis reconnectez-vous.', fix: 'Les épingles ne vont que sur des tableaux publics, les tableaux secrets ne comptent pas. Créez un tableau public ou rendez public un tableau existant sur Pinterest, puis choisissez de nouveau Pinterest dans Chaînes.' },
        { problem: 'Chaîne non connectée. Vérifiez les autorisations du compte et réessayez.', fix: 'Une cause connue : le compte Pinterest est personnel. Passez-le en compte professionnel dans les paramètres de Pinterest et associez-le de nouveau. Vérifiez aussi que vous avez autorisé l’accès dans la fenêtre de Pinterest.' },
        { problem: 'Pinterest accepte les vidéos MP4 et MOV de 4 secondes à 15 minutes.', fix: 'Le formulaire ne laisse pas passer un autre fichier. Exportez la vidéo en MP4, raccourcissez-la dans ces limites et choisissez-la à nouveau.' },
        { problem: 'Raccourcissez la description pour cette plateforme.', fix: 'Pinterest autorise 500 caractères pour la description et 100 pour le titre, comptés séparément. Le compteur sous le texte indique combien il en reste.' },
        { problem: 'Reconnectez le profil Pinterest.', fix: 'Le studio n’a pas pu charger vos tableaux avec l’accès actuel, par exemple parce que l’application a été retirée dans les paramètres de Pinterest. Cliquez sur Reconnecter à côté du profil dans Mes chaînes et reconnectez-vous.' },
      ],
      disconnect: [
        'Chaînes, Déconnecter à côté du profil. Le studio supprime son accès au profil et les vidéos programmées pour lui. Les épingles déjà publiées restent sur Pinterest.',
        'Pinterest peut continuer à afficher l’application dans votre compte. Pour la retirer aussi là-bas, ouvrez les paramètres de Pinterest, section Sécurité, où figurent les applications connectées.',
      ],
    },
    mastodon: {
      name: 'Mastodon',
      summary: 'Programmez des vidéos avec du texte sur votre compte mastodon.social.',
      need: [
        'Un compte sur mastodon.social. Le studio n’associe pas les comptes des autres serveurs Mastodon.',
        'Une vidéo en MP4, MOV ou WebM de 2 Go maximum. mastodon.social applique en plus ses propres limites de taille et de format vidéo.',
        'L’application mobile associe aussi des comptes d’autres serveurs Mastodon et publie chaque vidéo de l’application pour Tout le monde. Respectez les règles du serveur où se trouve votre compte.',
        'Respectez les règles du serveur mastodon.social, signalez les médias générés par IA et créditez les contenus d’autres personnes.',
      ],
      steps: [
        'Dans le studio, ouvrez Chaînes et cliquez sur Associer dans la section Mastodon.',
        'Connectez-vous sur mastodon.social et autorisez l’accès à votre profil, à l’envoi de médias et à la publication.',
        'Vous revenez au studio et le compte apparaît dans la section Mastodon sous son nom, par exemple @nom@mastodon.social.',
        'Pour publier, ouvrez Programmer une vidéo sous le compte. Choisissez la vidéo, rédigez le texte (500 caractères maximum) et la description de la vidéo (1500 caractères maximum), indiquez un horaire au moins 5 minutes dans le futur et choisissez l’audience : Abonnés, Non répertoriée ou Tout le monde. L’option Abonnés est sélectionnée au départ.',
        'Cliquez sur Préparer la vidéo et attendez la fin de l’envoi, puis cliquez sur Confirmer la programmation. Vous disposez de 30 minutes entre les deux étapes.',
      ],
      check: [
        'La section Mastodon contient une ligne avec le nom du compte, par exemple @nom@mastodon.social. Le studio demande ce nom à mastodon.social chaque fois que vous ouvrez Chaînes. Sans réponse, la ligne affiche mastodon.social · # et le numéro du compte.',
        'Après Confirmer la programmation, le studio affiche Programmée avec la date et le numéro de la publication programmée.',
        'La programmation est conservée par mastodon.social lui-même : la vidéo n’apparaît donc ni dans le calendrier ni dans l’Historique du studio. Pour l’annuler, cliquez sur Annuler la vidéo programmée. Pour programmer une autre vidéo, cliquez sur Recommencer : les vidéos encore en attente passent dans la liste Programmée, sous le formulaire, et y restent après le rechargement de la page. La liste est conservée dans ce navigateur : une vidéo programmée depuis un autre appareil s’annule donc sur mastodon.social.',
      ],
      errors: [
        { problem: 'La chaîne est déjà associée à un autre profil TubeForge.', fix: 'Ce compte mastodon.social est associé à un autre profil TubeForge. Déconnectez-le là-bas, puis associez-le ici.' },
        { problem: 'Choisissez une vidéo et un horaire au moins cinq minutes dans le futur.', fix: 'Le studio accepte les fichiers MP4, MOV et WebM de 2 Go maximum et un horaire situé au moins 5 minutes dans le futur. Le même message apparaît si plus de 30 minutes se sont écoulées depuis Préparer la vidéo ou s’il reste moins de 5 minutes avant l’horaire choisi : préparez de nouveau la vidéo et, si nécessaire, indiquez un horaire plus tardif.' },
        { problem: 'Traitement en cours. Vérifiez à nouveau pour terminer.', fix: 'mastodon.social traite encore la vidéo. Patientez un peu, puis cliquez de nouveau sur Confirmer la programmation.' },
        { problem: 'Confirmation impossible. Réessayez.', fix: 'mastodon.social n’a pas confirmé l’étape. Le serveur refuse les vidéos qui dépassent ses limites de taille et de format, ainsi que toute étape si vous avez révoqué l’accès de l’app dans votre compte Mastodon. Réessayez. Si le message revient, compressez la vidéo ou associez de nouveau le compte avec Ajouter une chaîne. Par ailleurs, le studio accepte au plus 10 vidéos à préparer en 10 minutes.' },
        { problem: 'Annulation non confirmée. Vérifiez vos publications programmées sur Mastodon.', fix: 'mastodon.social n’a pas confirmé que la publication a été retirée de sa programmation : la vidéo peut donc encore être publiée. Cliquez de nouveau sur Annuler la vidéo programmée.' },
        { problem: 'La déconnexion n’a pas pu être confirmée. Actualisez la page et réessayez.', fix: 'Le studio ne retire le compte qu’une fois que mastodon.social a confirmé la fin de notre accès. Cette fois, la confirmation n’est pas arrivée : le compte reste donc dans la liste. Rechargez la page et cliquez de nouveau sur Déconnecter.' },
      ],
      disconnect: [
        'Chaînes, Déconnecter à côté du compte dans la section Mastodon. Le studio met d’abord fin à son accès sur mastodon.social, puis retire le compte de la liste.',
        'La déconnexion n’annule pas les vidéos déjà programmées. Si une vidéo ne doit pas être publiée, annulez-la avant de déconnecter le compte.',
      ],
    },
    vimeo: {
      name: 'Vimeo',
      summary: 'Envoyez une vidéo sur votre compte Vimeo directement depuis le studio et choisissez qui peut la regarder.',
      need: [
        'Un compte Vimeo. Les envois utilisent son espace de stockage et son quota d’envoi hebdomadaire, deux limites fixées par votre offre Vimeo.',
        'Une vidéo MP4, MOV ou M4V de 2 Go maximum.',
        'Vimeo fonctionne uniquement dans le studio web, et la vidéo part dès que vous la publiez : le studio ne programme pas les envois vers Vimeo.',
      ],
      steps: [
        'Dans le studio, ouvrez Chaînes et descendez jusqu’au bloc Vimeo, sous les réseaux. Cliquez sur Associer.',
        'Connectez-vous à Vimeo dans la fenêtre qui s’ouvre et autorisez l’accès. Nous recevons l’identifiant de votre compte, votre nom et un jeton d’accès pour les envois.',
        'Vous revenez au studio et le compte apparaît dans le bloc Vimeo avec son numéro, par exemple Vimeo · #12345.',
      ],
      check: [
        'Sous le compte, ouvrez Publier une vidéo, choisissez le fichier, saisissez un titre de 128 caractères maximum et, si vous le souhaitez, une description de 5000 caractères maximum.',
        'Sous Qui peut regarder, choisissez Tout le monde, Personnes ayant le lien ou Moi uniquement, cliquez sur Préparer la vidéo, relisez le résumé affiché par le studio et cliquez sur Publier sur Vimeo.',
        'Le studio indique que la vidéo est envoyée et affiche Ouvrir sur Vimeo. Le lien fonctionne quand Vimeo a fini le traitement, généralement en quelques minutes.',
      ],
      errors: [
        { problem: 'Choisissez une vidéo MP4, MOV ou M4V de 2 Go maximum.', fix: 'Exportez la vidéo dans l’un de ces formats ou compressez-la sous 2 Go, puis choisissez-la à nouveau.' },
        { problem: 'Votre compte Vimeo n’a plus d’espace ou de quota d’envoi hebdomadaire.', fix: 'Votre offre Vimeo fixe ces deux limites. Libérez de l’espace sur Vimeo, attendez le renouvellement du quota hebdomadaire ou passez à une offre supérieure.' },
        { problem: 'Votre offre Vimeo ne permet pas les vidéos accessibles uniquement par lien. Choisissez une autre option.', fix: 'L’option Personnes ayant le lien n’existe pas dans toutes les offres Vimeo. Choisissez Tout le monde ou Moi uniquement et préparez la vidéo de nouveau.' },
        { problem: 'Vimeo n’a pas confirmé l’envoi. Vérifiez vos vidéos sur Vimeo avant de réessayer.', fix: 'La vidéo est peut-être quand même arrivée sur Vimeo. Ouvrez vos vidéos sur Vimeo : si elle y est, ne la publiez pas une seconde fois, sinon vous aurez une copie.' },
        { problem: 'Trop de tentatives. Réessayez dans quelques minutes.', fix: 'Le studio limite la fréquence à laquelle un compte prépare et publie des vidéos. Attendez quelques minutes et cliquez de nouveau.' },
        { problem: 'Reconnectez Vimeo.', fix: 'Vimeo n’accepte plus l’accès du studio, par exemple parce que l’application a été retirée dans les paramètres de Vimeo. Cliquez sur Déconnecter du studio à côté du compte, puis sur Associer, et reconnectez-vous.' },
      ],
      disconnect: [
        'Dans le bloc Vimeo, cliquez sur Déconnecter du studio à côté du compte et confirmez. Le studio supprime son jeton d’accès. Les vidéos publiées restent sur Vimeo.',
        'Vimeo continue ensuite d’afficher l’application dans votre compte. Vous pouvez la retirer sur vimeo.com/settings/apps ; le lien Gérer l’accès sur Vimeo, sous le bloc, y mène tant que le compte est associé.',
      ],
    },
    ...frAppGuides,
  },
};
