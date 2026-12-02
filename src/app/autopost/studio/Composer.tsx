'use client';
import type { StudioLanguage } from '../market-locales';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, FileUp, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { allowsPaidPartnership } from '@/lib/autopost/social/visibility';
import { SOCIAL_CAPTION_LIMIT, socialCaption } from '@/lib/autopost/social/caption';
import type { TikTokCreator } from '@/lib/autopost/social/api';
import type { MobilePost } from '@/lib/autopost/present';
import { isStudioVideo, platformLabel, StudioError, studioRequest, type StudioChannel, type ComposerStart } from './studio-api';
import { storageFullMessage, useStudioUpload } from './useStudioUpload';

const copy = {
  ru: {
    captionTotal: 'Название и описание',
    disclosure: "Ролик продвигает бренд или продукт",
    chooseBrand: "Укажите, чей бренд вы продвигаете.",
    paidAudience: "Для платного партнёрства выберите «Все» или «Взаимные подписчики».",
    processing: "После отправки в TikTok ролик может появиться в профиле через несколько минут.",
    ownHint: "Ролик получит отметку «Рекламный контент».",
    paidHint: "Ролик получит отметку «Платное партнёрство».",
    brandConsent: "Я также принимаю правила брендированного контента TikTok.",
    policy: "Правила брендированного контента",
    title: 'Новый ролик', previewLabel: 'Предпросмотр', shorten: 'Сократите описание для этой площадки.',
    close: 'Закрыть', nextField: 'Осталось заполнить', confirm: 'Подтверждение публикации',
    discardTitle: 'Закрыть черновик?', discardBody: 'Выбранное видео и введённые настройки будут сброшены.',
    keep: 'Продолжить редактирование', discard: 'Закрыть черновик', uploading: 'Загрузка видео', scheduling: 'Сохраняем публикацию',
    pick: 'Выбрать видео',
    drop: 'Перетащите видео сюда',
    formats: 'MP4, MOV или WebM, до 2 ГБ',
    replace: 'Заменить видео',
    preview: 'Предпросмотр ролика',
    channel: 'Канал',
    name: 'Название',
    description: 'Описание',
    visibility: 'Видимость',
    choose: 'Выбрать',
    public: 'Открытый доступ',
    unlisted: 'По ссылке',
    private: 'Только я',
    audience: 'Ролик предназначен для детей?',
    yes: 'Да',
    no: 'Нет',
    when: 'Время выхода',
    auto: 'Ближайший свободный слот',
    manual: 'Выбрать дату и время',
    day: 'Дата выхода',
    time: 'Время выхода',
    timezone: 'Часовой пояс',
    schedule: 'Запланировать ролик',
    loadingCreator: 'Получаем настройки TikTok',
    tryAgain: 'Повторить',
    comments: 'Разрешить комментарии',
    duet: 'Разрешить дуэты',
    stitch: 'Разрешить Stitch',
    ownBrand: 'Продвигаю свой бренд',
    paidBrand: 'Рекламирую сторонний бренд',
    maxDuration: 'Максимальная длительность, сек.',
    contentConsent: 'Подтверждаю, что могу опубликовать это видео в выбранном аккаунте.',
    youtubeTerms: 'Условия YouTube',
    instagramConsent: 'Подтверждаю, что этот Reel будет опубликован в открытом доступе.',
    tiktokConsent: 'Подтверждаю публикацию с выбранными настройками и принимаю условия использования музыки TikTok.',
    music: 'Условия использования музыки TikTok',
    invalidFile: 'Выберите видео MP4, MOV или WebM размером до 2 ГБ.',
    invalidTime: 'Выберите время в будущем.',
    tooClose: 'Выберите время не раньше чем через 15 минут.',
    privateOnly: "Пока TikTok не завершил проверку, видео можно публиковать только как приватные. Сделайте аккаунт TikTok закрытым и выберите видимость «Только я».",
    alreadyCreated: 'Для этого файла уже есть публикация с другими настройками. Проверьте её в очереди. Чтобы создать отдельную публикацию, выберите файл заново.',
    conflict: 'Время занято или недоступно по правилам канала. Выберите другое.',
    reconnection: 'Подключите канал заново и повторите попытку.',
    creatorError: 'Настройки TikTok не загрузились. Проверьте подключение канала.',
    unexpected: 'Не получилось запланировать ролик. Попробуйте снова.',
  },
  en: {
    captionTotal: 'Title and description',
    disclosure: "This video promotes a brand or product",
    chooseBrand: "Choose whose brand you are promoting.",
    paidAudience: "Paid partnerships must be visible to everyone or mutual followers.",
    processing: "Once sent to TikTok, your video may take a few minutes to appear on your profile.",
    ownHint: "TikTok will label this as promotional content.",
    paidHint: "TikTok will label this as a paid partnership.",
    brandConsent: "I also agree to the TikTok Branded Content Policy.",
    policy: "Branded Content Policy",
    title: 'New video', previewLabel: 'Preview', shorten: 'Shorten the description for this platform.',
    close: 'Close', nextField: 'Still needed', confirm: 'Publishing confirmation',
    discardTitle: 'Discard this draft?', discardBody: 'Your selected video and publishing settings will be cleared.',
    keep: 'Keep editing', discard: 'Discard draft', uploading: 'Uploading video', scheduling: 'Saving publication',
    pick: 'Choose video',
    drop: 'Drop your video here',
    formats: 'MP4, MOV or WebM, up to 2 GB',
    replace: 'Replace video',
    preview: 'Video preview',
    channel: 'Channel',
    name: 'Title',
    description: 'Description',
    visibility: 'Visibility',
    choose: 'Choose',
    public: 'Public',
    unlisted: 'Unlisted',
    private: 'Only me',
    audience: 'Is this video made for kids?',
    yes: 'Yes',
    no: 'No',
    when: 'Publishing time',
    auto: 'Next available slot',
    manual: 'Choose date and time',
    day: 'Publish date',
    time: 'Publish time',
    timezone: 'Time zone',
    schedule: 'Schedule video',
    loadingCreator: 'Getting TikTok settings',
    tryAgain: 'Try again',
    comments: 'Allow comments',
    duet: 'Allow Duet',
    stitch: 'Allow Stitch',
    ownBrand: 'Promote my own brand',
    paidBrand: 'Promote another brand',
    maxDuration: 'Maximum duration, seconds',
    contentConsent: 'I confirm I can publish this video to the selected account.',
    youtubeTerms: 'YouTube Terms',
    instagramConsent: 'I confirm this Reel will be published publicly.',
    tiktokConsent: 'I confirm these publishing settings and agree to TikTok Music Usage Confirmation.',
    music: 'TikTok Music Usage Confirmation',
    invalidFile: 'Choose an MP4, MOV or WebM video up to 2 GB.',
    invalidTime: 'Pick a future date and time.',
    tooClose: 'Choose a time at least 15 minutes away.',
    privateOnly: "Until TikTok finishes its review, videos can only be posted as private. Make the TikTok account private and choose Only me.",
    alreadyCreated: 'This upload already has a post with different settings. Check it in the queue. To create a separate post, select the file again.',
    conflict: 'This slot conflicts with the channel schedule. Pick a different time.',
    reconnection: 'Reconnect the channel and try again.',
    creatorError: 'Could not load TikTok settings. Check the channel connection.',
    unexpected: 'Could not schedule the video. Please try again.',
  },
  es: {
    captionTotal: 'Título y descripción',
    disclosure: "Este vídeo promociona una marca o un producto",
    chooseBrand: "Indica de quién es la marca que promocionas.",
    paidAudience: "Las colaboraciones pagadas deben ser visibles para todos o para seguidores mutuos.",
    processing: "Tras enviarlo a TikTok, el vídeo puede tardar unos minutos en aparecer en tu perfil.",
    ownHint: "TikTok lo marcará como contenido promocional.",
    paidHint: "TikTok lo marcará como colaboración pagada.",
    brandConsent: "También acepto la política de contenido de marca de TikTok.",
    policy: "Política de contenido de marca",
    title: "Nuevo vídeo", previewLabel: "Vista previa", shorten: "Acorta la descripción para esta plataforma.",
    close: "Cerrar", nextField: "Falta completar", confirm: "Confirmación de publicación",
    discardTitle: "¿Descartar este borrador?", discardBody: "Se quitarán el vídeo seleccionado y los ajustes de publicación.",
    keep: "Seguir editando", discard: "Descartar borrador", uploading: "Subiendo vídeo", scheduling: "Guardando publicación",
    pick: "Elegir vídeo",
    drop: "Arrastra el vídeo aquí",
    formats: "MP4, MOV o WebM, hasta 2 GB",
    replace: "Cambiar vídeo",
    preview: "Vista previa del vídeo",
    channel: "Canal",
    name: "Título",
    description: "Descripción",
    visibility: "Visibilidad",
    choose: "Elegir",
    public: "Público",
    unlisted: "Oculto",
    private: "Solo yo",
    audience: "¿Este vídeo está creado para niños?",
    yes: "Sí",
    no: "No",
    when: "Hora de publicación",
    auto: "Próximo horario libre",
    manual: "Elegir fecha y hora",
    day: "Fecha de publicación",
    time: "Hora de publicación",
    timezone: "Zona horaria",
    schedule: "Programar vídeo",
    loadingCreator: "Cargando ajustes de TikTok",
    tryAgain: "Reintentar",
    comments: "Permitir comentarios",
    duet: "Permitir Dúo",
    stitch: "Permitir Pegar",
    ownBrand: "Promocionar mi propia marca",
    paidBrand: "Promocionar otra marca",
    maxDuration: "Duración máxima en segundos",
    contentConsent: "Confirmo que puedo publicar este vídeo en la cuenta seleccionada.",
    youtubeTerms: "Condiciones de YouTube",
    instagramConsent: "Confirmo que este Reel se publicará de forma pública.",
    tiktokConsent: "Confirmo estos ajustes y acepto la confirmación de uso de música de TikTok.",
    music: "Confirmación de uso de música de TikTok",
    invalidFile: "Elige un vídeo MP4, MOV o WebM de hasta 2 GB.",
    invalidTime: "Elige una fecha y una hora futuras.",
    tooClose: "Elige una hora con al menos 15 minutos de margen.",
    privateOnly: "Hasta que TikTok termine su revisión, los vídeos solo se pueden publicar como privados. Configura la cuenta de TikTok como privada y elige Solo yo.",
    alreadyCreated: "Este vídeo ya tiene una publicación con otros ajustes. Revísala en la cola. Para crear otra, vuelve a elegir el archivo.",
    conflict: "El horario entra en conflicto con el calendario del canal. Elige otro.",
    reconnection: "Vuelve a conectar el canal e inténtalo de nuevo.",
    creatorError: "No se pudieron cargar los ajustes de TikTok. Revisa la conexión del canal.",
    unexpected: "No se pudo programar el vídeo. Inténtalo de nuevo.",
  },
  "pt-br": {
    captionTotal: 'Título e descrição',
    disclosure: "Este vídeo promove uma marca ou um produto",
    chooseBrand: "Indique de quem é a marca promovida.",
    paidAudience: "Parcerias pagas precisam estar visíveis para todos ou para seguidores mútuos.",
    processing: "Após o envio ao TikTok, o vídeo pode levar alguns minutos para aparecer no seu perfil.",
    ownHint: "O TikTok marcará o vídeo como conteúdo promocional.",
    paidHint: "O TikTok marcará o vídeo como parceria paga.",
    brandConsent: "Também concordo com a política de conteúdo de marca do TikTok.",
    policy: "Política de conteúdo de marca",
    title: "Novo vídeo", previewLabel: "Prévia", shorten: "Encurte a descrição para esta plataforma.",
    close: "Fechar", nextField: "Falta preencher", confirm: "Confirmação de publicação",
    discardTitle: "Descartar este rascunho?", discardBody: "O vídeo selecionado e as configurações de publicação serão removidos.",
    keep: "Continuar editando", discard: "Descartar rascunho", uploading: "Enviando vídeo", scheduling: "Salvando publicação",
    pick: "Escolher vídeo",
    drop: "Arraste o vídeo para cá",
    formats: "MP4, MOV ou WebM, até 2 GB",
    replace: "Substituir vídeo",
    preview: "Prévia do vídeo",
    channel: "Canal",
    name: "Título",
    description: "Descrição",
    visibility: "Visibilidade",
    choose: "Escolher",
    public: "Público",
    unlisted: "Não listado",
    private: "Somente eu",
    audience: "Este vídeo é conteúdo para crianças?",
    yes: "Sim",
    no: "Não",
    when: "Horário de publicação",
    auto: "Próximo horário livre",
    manual: "Escolher data e hora",
    day: "Data de publicação",
    time: "Hora de publicação",
    timezone: "Fuso horário",
    schedule: "Agendar vídeo",
    loadingCreator: "Carregando ajustes do TikTok",
    tryAgain: "Tentar novamente",
    comments: "Permitir comentários",
    duet: "Permitir Dueto",
    stitch: "Permitir Costura",
    ownBrand: "Promover minha marca",
    paidBrand: "Promover outra marca",
    maxDuration: "Duração máxima em segundos",
    contentConsent: "Confirmo que posso publicar este vídeo na conta selecionada.",
    youtubeTerms: "Termos do YouTube",
    instagramConsent: "Confirmo que este Reel será publicado de forma pública.",
    tiktokConsent: "Confirmo estes ajustes e concordo com a confirmação de uso de música do TikTok.",
    music: "Confirmação de uso de música do TikTok",
    invalidFile: "Escolha um vídeo MP4, MOV ou WebM de até 2 GB.",
    invalidTime: "Escolha uma data e um horário futuros.",
    tooClose: "Escolha um horário com pelo menos 15 minutos de antecedência.",
    privateOnly: "Até o TikTok concluir a revisão, os vídeos só podem ser publicados como privados. Torne a conta do TikTok privada e selecione Somente eu.",
    alreadyCreated: "Este vídeo já tem uma publicação com outros ajustes. Confira a fila. Para criar outra, escolha o arquivo de novo.",
    conflict: "O horário entra em conflito com a agenda do canal. Escolha outro.",
    reconnection: "Reconecte o canal e tente novamente.",
    creatorError: "Não foi possível carregar os ajustes do TikTok. Confira a conexão do canal.",
    unexpected: "Não foi possível agendar o vídeo. Tente novamente.",
  },
  de: {
    captionTotal: 'Titel und Beschreibung',
    disclosure: "Dieses Video bewirbt eine Marke oder ein Produkt",
    chooseBrand: "Wähle, wessen Marke du bewirbst.",
    paidAudience: "Bezahlte Partnerschaften müssen für alle oder für gegenseitige Follower sichtbar sein.",
    processing: "Nach dem Senden an TikTok kann es einige Minuten dauern, bis dein Video im Profil erscheint.",
    ownHint: "TikTok kennzeichnet das Video als Werbeinhalt.",
    paidHint: "TikTok kennzeichnet das Video als bezahlte Partnerschaft.",
    brandConsent: "Ich stimme auch der TikTok-Richtlinie für Markeninhalte zu.",
    policy: "Richtlinie für Markeninhalte",
    title: "Neues Video", previewLabel: "Vorschau", shorten: "Kürze die Beschreibung für diese Plattform.",
    close: "Schließen", nextField: "Noch erforderlich", confirm: "Veröffentlichung bestätigen",
    discardTitle: "Diesen Entwurf verwerfen?", discardBody: "Das ausgewählte Video und die Veröffentlichungseinstellungen werden aus dem Entwurf entfernt.",
    keep: "Weiter bearbeiten", discard: "Entwurf verwerfen", uploading: "Video wird hochgeladen", scheduling: "Beitrag wird gespeichert",
    pick: "Video auswählen",
    drop: "Video hier ablegen",
    formats: "MP4, MOV oder WebM, bis zu 2 GB",
    replace: "Video ersetzen",
    preview: "Videovorschau",
    channel: "Kanal",
    name: "Titel",
    description: "Beschreibung",
    visibility: "Sichtbarkeit",
    choose: "Auswählen",
    public: "Öffentlich",
    unlisted: "Nicht gelistet",
    private: "Nur ich",
    audience: "Ist dieses Video speziell für Kinder gedacht?",
    yes: "Ja",
    no: "Nein",
    when: "Zeitpunkt der Veröffentlichung",
    auto: "Nächster freier Termin",
    manual: "Datum und Uhrzeit wählen",
    day: "Veröffentlichungsdatum",
    time: "Uhrzeit der Veröffentlichung",
    timezone: "Zeitzone",
    schedule: "Video einplanen",
    loadingCreator: "TikTok-Einstellungen werden geladen",
    tryAgain: "Erneut versuchen",
    comments: "Kommentare erlauben",
    duet: "Duett erlauben",
    stitch: "Stitch erlauben",
    ownBrand: "Meine Marke bewerben",
    paidBrand: "Andere Marke bewerben",
    maxDuration: "Höchstdauer in Sekunden",
    contentConsent: "Ich bestätige, dass ich dieses Video auf dem ausgewählten Konto veröffentlichen darf.",
    youtubeTerms: "YouTube-Bedingungen",
    instagramConsent: "Ich bestätige, dass dieses Reel öffentlich erscheint.",
    tiktokConsent: "Ich bestätige diese Einstellungen und stimme TikToks Bestätigung zur Musiknutzung zu.",
    music: "TikTok-Bestätigung zur Musiknutzung",
    invalidFile: "Wähle ein MP4-, MOV- oder WebM-Video mit bis zu 2 GB.",
    invalidTime: "Wähle Datum und Uhrzeit in der Zukunft.",
    tooClose: "Wähle einen Termin mit mindestens 15 Minuten Vorlauf.",
    privateOnly: "Bis TikTok die Prüfung abgeschlossen hat, können Videos nur privat veröffentlicht werden. Stelle das TikTok-Konto auf privat und wähle „Nur ich“.",
    alreadyCreated: "Für diesen Upload gibt es bereits einen Beitrag mit anderen Einstellungen. Prüfe die Warteschlange. Für einen zweiten Beitrag wähle die Datei erneut.",
    conflict: "Dieser Termin kollidiert mit dem Kanalzeitplan. Wähle eine andere Uhrzeit.",
    reconnection: "Verbinde den Kanal erneut und versuche es noch einmal.",
    creatorError: "Die TikTok-Einstellungen konnten nicht geladen werden. Prüfe die Kanalverbindung.",
    unexpected: "Das Video konnte nicht eingeplant werden. Versuche es erneut.",
  },
  fr: {
    captionTotal: 'Titre et description',
    disclosure: "Cette vidéo fait la promotion d’une marque ou d’un produit",
    chooseBrand: "Indiquez de quelle marque vous faites la promotion.",
    paidAudience: "Les partenariats rémunérés doivent être visibles pour tout le monde ou pour les abonnés réciproques.",
    processing: "Après l’envoi à TikTok, la vidéo peut mettre quelques minutes à apparaître sur votre profil.",
    ownHint: "TikTok indiquera que cette vidéo est un contenu promotionnel.",
    paidHint: "TikTok indiquera qu’il s’agit d’un partenariat rémunéré.",
    brandConsent: "J’accepte également la politique de contenu de marque de TikTok.",
    policy: "Politique de contenu de marque",
    title: "Nouvelle vidéo", previewLabel: "Aperçu", shorten: "Raccourcissez la description pour cette plateforme.",
    close: "Fermer", nextField: "À compléter", confirm: "Confirmation de publication",
    discardTitle: "Supprimer ce brouillon ?", discardBody: "La sélection du fichier et les réglages de publication seront effacés.",
    keep: "Poursuivre la modification", discard: "Supprimer le brouillon", uploading: "Envoi de la vidéo", scheduling: "Enregistrement de la publication",
    pick: "Choisir une vidéo",
    drop: "Déposez la vidéo ici",
    formats: "MP4, MOV ou WebM, jusqu’à 2 Go",
    replace: "Remplacer la vidéo",
    preview: "Aperçu de la vidéo",
    channel: "Chaîne",
    name: "Titre",
    description: "Description",
    visibility: "Visibilité",
    choose: "Choisir",
    public: "Publique",
    unlisted: "Non répertoriée",
    private: "Moi uniquement",
    audience: "Cette vidéo est-elle conçue pour les enfants ?",
    yes: "Oui",
    no: "Non",
    when: "Horaire de publication",
    auto: "Prochain créneau libre",
    manual: "Choisir la date et l’heure",
    day: "Date de publication",
    time: "Heure de publication",
    timezone: "Fuseau horaire",
    schedule: "Programmer la vidéo",
    loadingCreator: "Chargement des réglages TikTok",
    tryAgain: "Réessayer",
    comments: "Autoriser les commentaires",
    duet: "Autoriser les Duos",
    stitch: "Autoriser les Collages",
    ownBrand: "Promouvoir ma marque",
    paidBrand: "Promouvoir une autre marque",
    maxDuration: "Durée maximale en secondes",
    contentConsent: "Je confirme avoir le droit de publier cette vidéo sur le compte sélectionné.",
    youtubeTerms: "Conditions de YouTube",
    instagramConsent: "Je confirme que ce Reel sera publié en mode public.",
    tiktokConsent: "Je confirme ces réglages et j’accepte la confirmation d’utilisation de la musique de TikTok.",
    music: "Confirmation d’utilisation de la musique de TikTok",
    invalidFile: "Choisissez une vidéo MP4, MOV ou WebM de 2 Go maximum.",
    invalidTime: "Choisissez une date et une heure à venir.",
    tooClose: "Choisissez un horaire dans au moins 15 minutes.",
    privateOnly: "Tant que TikTok n’a pas terminé sa vérification, les vidéos ne peuvent être publiées qu’en privé. Passez le compte TikTok en privé et choisissez Moi uniquement.",
    alreadyCreated: "Cet envoi possède déjà une publication avec d’autres réglages. Vérifiez la file. Pour en créer une autre, sélectionnez à nouveau le fichier.",
    conflict: "Ce créneau est incompatible avec le calendrier de la chaîne. Choisissez un autre horaire.",
    reconnection: "Reconnectez la chaîne et réessayez.",
    creatorError: "Impossible de charger les réglages TikTok. Vérifiez la connexion de la chaîne.",
    unexpected: "Impossible de programmer la vidéo. Réessayez.",
  },
};
const privacyLabels = {
  ru: { SELF_ONLY: 'Только я', PUBLIC_TO_EVERYONE: 'Все', MUTUAL_FOLLOW_FRIENDS: 'Друзья', FOLLOWER_OF_CREATOR: 'Подписчики' },
  en: { SELF_ONLY: 'Only me', PUBLIC_TO_EVERYONE: 'Everyone', MUTUAL_FOLLOW_FRIENDS: 'Friends', FOLLOWER_OF_CREATOR: 'Followers' },
  es: { SELF_ONLY: "Solo yo", PUBLIC_TO_EVERYONE: "Todo el mundo", MUTUAL_FOLLOW_FRIENDS: "Amigos", FOLLOWER_OF_CREATOR: "Seguidores" },
  "pt-br": { SELF_ONLY: "Somente eu", PUBLIC_TO_EVERYONE: "Todos", MUTUAL_FOLLOW_FRIENDS: "Amigos", FOLLOWER_OF_CREATOR: "Seguidores" },
  de: { SELF_ONLY: "Nur ich", PUBLIC_TO_EVERYONE: "Alle", MUTUAL_FOLLOW_FRIENDS: "Freunde", FOLLOWER_OF_CREATOR: "Follower" },
  fr: { SELF_ONLY: "Moi uniquement", PUBLIC_TO_EVERYONE: "Tout le monde", MUTUAL_FOLLOW_FRIENDS: "Amis", FOLLOWER_OF_CREATOR: "Abonnés" },
};
const field = 'min-h-11 w-full rounded-lg border border-[#dce3ef] bg-white px-3 text-sm outline-offset-2 focus-visible:outline-2 focus-visible:outline-[#2854ec]';
const button = 'rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2854ec]';
const defaultTik = { allowComments: false, allowDuet: false, allowStitch: false, brandOrganic: false, brandedContent: false };

export function Composer({ lang, channels, initial, onClose, onScheduled }: {
  initial: ComposerStart;
  lang: StudioLanguage;
  channels: StudioChannel[];
  onClose: () => void;
  onScheduled: (post: MobilePost) => void;
}) {
  const c = copy[lang];
  const available = channels.filter((channel) => channel.available && channel.connection === 'ok');
  const [channelId, setChannelId] = useState(() => available.find(ch => ch.id === initial.channelId)?.id ?? '');
  const selected = available.find((channel) => channel.id === channelId);
  const [file, setFile] = useState<File | null>(initial.file ?? null);
  const [source, setSource] = useState<{ file: File; url: string } | null>(null);
  const preview = source && source.file === file ? source.url : '';
  const [title, setTitle] = useState(() => initial.file?.name.replace(/\.[^.]+$/, '').slice(0, 100) ?? '');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'unlisted' | 'private' | ''>('');
  const [audience, setAudience] = useState('');
  const [manual, setManual] = useState(!!initial.day);
  const [publishDay, setPublishDay] = useState(initial.day ?? '');
  const [publishTime, setPublishTime] = useState('');
  const [dirty, setDirty] = useState(Boolean(initial.file));
  const discardDialog = useRef<HTMLDialogElement>(null);
  const [consent, setConsent] = useState(false);
  const [disclosure, setDisclosure] = useState(false);
  const [measured, setMeasured] = useState<{ file: File; seconds: number } | null>(null);
  const [tiktok, setTiktok] = useState(defaultTik);
  const [tikPrivacy, setTikPrivacy] = useState('');
  const [creator, setCreator] = useState<TikTokCreator | null>(null);
  const [creatorFailed, setCreatorFailed] = useState(false);
  const [creatorRetry, setCreatorRetry] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [saving, setSaving] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const storedVideo = useStudioUpload();
  const isTikTok = selected?.platform === 'tiktok';
  const isYouTube = selected?.platform === 'youtube';

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);

  useEffect(() => {
    if (!file) { setSource(null); return; }
    const url = URL.createObjectURL(file);
    setSource({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    setCreator(null);
    setCreatorFailed(false);
    if (!isTikTok) return;
    const controller = new AbortController();
    void studioRequest<{ creator: TikTokCreator }>('?creatorFor=' + encodeURIComponent(channelId), { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setCreator(result.creator); })
      .catch(() => { if (!controller.signal.aborted) setCreatorFailed(true); });
    return () => controller.abort();
  }, [channelId, creatorRetry, isTikTok]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function requestClose() {
    if (busy) return;
    if (dirty) discardDialog.current?.showModal();
    else onClose();
  }

  function pickFile(candidate: File | undefined) {
    if (!candidate) return;
    if (!isStudioVideo(candidate)) {
      setError(c.invalidFile);
      return;
    }
    setError('');
    setConsent(false);
    setDirty(true);
    setFile(candidate);
    storedVideo.clear();
    if (!title) setTitle(candidate.name.replace(/\.[^.]+$/, '').slice(0, 100));
  }

  function chooseChannel(id: string) {
    setChannelId(id);
    setVisibility('');
    setAudience('');
    setTikPrivacy('');
    setTiktok(defaultTik);
    setDisclosure(false);
    setConsent(false);
    setCreator(null);
    setCreatorFailed(false);
  }

  const validPrivacy = !!creator?.privacy_level_options.includes(tikPrivacy) && (!tiktok.brandedContent || allowsPaidPartnership(tikPrivacy));
  const validDuration = !!creator && !!measured && measured.file === file && measured.seconds > 0 && measured.seconds <= creator.max_video_post_duration_sec;
  const paidUnavailable = !!tikPrivacy && !allowsPaidPartnership(tikPrivacy);
  function changeTikTokOption(key: keyof typeof defaultTik, checked: boolean) {
    setTiktok(current => ({ ...current, [key]: checked }));
    setConsent(false);
  }
  const combinedCaption = isTikTok || selected?.platform === 'instagram';
  const countedLength = combinedCaption ? socialCaption(title, description).length : description.length;
  const captionLimit = combinedCaption ? SOCIAL_CAPTION_LIMIT : 5000;
  const captionTooLong = countedLength > captionLimit;
  const requirements: Array<[boolean, string, string]> = [
    [Boolean(file), 'video', c.pick],
    [Boolean(selected), 'channel', c.channel],
    [Boolean(title.trim()), 'title', c.name],
    [!captionTooLong, 'description', c.shorten],
    [!isYouTube || Boolean(visibility), 'visibility', c.visibility],
    [!isYouTube || Boolean(audience), 'audience', c.audience],
    [!isTikTok || Boolean(creator), 'creator', creatorFailed ? c.tryAgain : c.loadingCreator],
    [!isTikTok || validDuration, 'video', c.maxDuration + (creator ? ' · ' + creator.max_video_post_duration_sec : '')],
    [!isTikTok || validPrivacy, 'tik-privacy', c.visibility],
    [!isTikTok || !disclosure || tiktok.brandOrganic || tiktok.brandedContent, 'brand', c.chooseBrand],
    [!manual || Boolean(publishDay), 'publish-day', c.day],
    [!manual || Boolean(publishTime), 'publish-time', c.time],
    [consent, 'consent', c.confirm],
  ];
  const missing = requirements.find(([complete]) => !complete);

  function focusMissing() {
    if (!missing) return;
    const target = dialog.current?.querySelector<HTMLElement>('[data-field="' + missing[1] + '"]');
    if (!target) return;
    target.scrollIntoView({ block: 'center', behavior: 'instant' });
    target.focus({ preventScroll: true });
    if (missing[1] === 'video') target.click();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (missing || !file || !selected || busy) return;
    setError('');
    const at = manual ? new Date(publishDay + 'T' + publishTime) : null;
    if (at && (!Number.isFinite(at.getTime()) || at.getTime() <= Date.now())) { setError(c.invalidTime); return; }
    if (at && at.getTime() - Date.now() < 15 * 60_000) { setError(c.tooClose); return; }
    setBusy(true);
    setProgress(0);
    try {
      const fileId = await storedVideo.upload(file, setProgress);
      setSaving(true);
      const result = await studioRequest<{ post: MobilePost }>('', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileId,
          channelId,
          title: title.trim(),
          description: description.trim(),
          publishAt: at ? at.toISOString() : 'auto',
          visibility: isYouTube ? visibility : isTikTok && tikPrivacy === 'SELF_ONLY' ? 'private' : 'public',
          confirmPublication: true,
          madeForKids: isYouTube ? audience === 'yes' : undefined,
          tikTokOptions: isTikTok ? { ...tiktok, privacyLevel: tikPrivacy, consent: true } : undefined,
        }),
      });
      onScheduled(result.post);
    } catch (failure) {
      const code = failure instanceof StudioError ? failure.code : '';
      if (code === 'file_missing') storedVideo.clear();
      let message = c.unexpected;
      if (code === 'not_video' || code === 'too_large') message = c.invalidFile;
      else if (code === 'storage_full') message = storageFullMessage[lang];
      else if (code === 'channel_lost') message = c.reconnection;
      else if (code === 'post_already_created') message = c.alreadyCreated;
      else if (code === 'too_soon') message = c.tooClose;
      else if (code === 'tiktok_private_only') message = c.privateOnly;
      else if (['cap', 'gap', 'paused', 'past', 'horizon'].includes(code)) message = c.conflict;
      else if (lang === 'en' && failure instanceof StudioError) message = failure.message;
      setError(message);
    } finally {
      setBusy(false);
      setSaving(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="studio-compose-title" onCancel={(event) => { event.preventDefault(); requestClose(); }} className="studio-compose fixed inset-0 m-auto max-h-[94dvh] w-[min(96vw,920px)] max-w-none overflow-auto rounded-2xl border-0 bg-white p-0 text-[#15203a] shadow-xl">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-[#e5eaf4] bg-white px-5 py-4 sm:px-7">
        <h2 id="studio-compose-title" className="text-xl font-semibold tracking-tight">{c.title}</h2>
        <button type="button" aria-label={c.close} disabled={busy} onClick={requestClose} className={cn(button, 'p-2 text-slate-700 hover:bg-[#edf2ff] disabled:opacity-50')}><X size={20} aria-hidden /></button>
      </header>
      <form onChange={() => setDirty(true)} onSubmit={(event) => void submit(event)}>
        <fieldset disabled={busy} className="grid min-w-0 items-start gap-6 px-5 py-5 sm:px-7 md:grid-cols-[minmax(0,1fr)_minmax(240px,.7fr)]">
          <section aria-label={c.preview} className="min-w-0 space-y-3 md:col-start-2 md:row-start-1">
            <label onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (!busy) pickFile(event.dataTransfer.files[0]); }} className={cn('group flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-[#abbcd6] bg-[#f4f7fc] p-4 text-[#214bbb] hover:border-[#2854ec] hover:bg-[#edf2ff] focus-within:outline-2 focus-within:outline-[#2854ec]', file ? 'min-h-20' : 'min-h-28 md:min-h-44 md:flex-col md:justify-center md:text-center')}>
              <input data-field="video" type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm" aria-label={file ? c.replace : c.pick} onChange={(event) => { pickFile(event.target.files?.[0]); event.target.value = ''; }} className="sr-only" />
              <FileUp size={23} aria-hidden className="shrink-0" />
              <span className="min-w-0"><span className="block text-sm font-semibold">{file ? c.replace : c.pick}</span><span className="mt-1 block break-all text-xs text-[#465b79]">{file?.name ?? c.formats}</span>{!file && <span className="mt-2 hidden text-xs text-slate-600 [@media(pointer:fine)]:block">{c.drop}</span>}</span>
            </label>
            {preview && <figure className="overflow-hidden rounded-xl bg-[#182c49] text-white">
              <figcaption className="flex flex-wrap items-center justify-between gap-1 px-4 py-3 text-xs text-[#d4e0ef]">
                <span>{c.previewLabel}</span>{selected && <strong>{platformLabel[selected.platform]}</strong>}
              </figcaption>
              <video key={preview} src={preview} onLoadedMetadata={event => {
                if (file) setMeasured({ file, seconds: event.currentTarget.duration });
              }} controls playsInline preload="metadata" aria-label={c.preview} className="block max-h-52 w-full bg-[#101a2b] md:max-h-72" />
              <div className="space-y-1 px-4 py-3">
                {selected && <p className="break-words text-xs text-[#d4e0ef]">{selected.title}</p>}
                {title.trim() && <p className="break-words text-base font-semibold leading-tight">{title.trim()}</p>}
                {description.trim() && <p className="line-clamp-3 whitespace-pre-wrap break-words text-xs leading-relaxed text-[#d4e0ef]">{description.trim()}</p>}
              </div>
            </figure>}
          </section>
          <div className="space-y-4 md:col-start-1 md:row-start-1">
            <label className="grid gap-1.5 text-sm font-semibold">{c.channel}
              <select data-field="channel" value={channelId} onChange={(event) => chooseChannel(event.target.value)} className={field} required>
                <option value="">{c.choose}</option>
                {available.map((channel) => <option key={channel.id} value={channel.id}>{platformLabel[channel.platform]} · {channel.title}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">{c.name}
              <input data-field="title" required maxLength={100} value={title} onChange={(event) => { setTitle(event.target.value); setConsent(false); }} className={field} />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">{c.description}
              <textarea data-field="description" rows={3} aria-describedby="studio-caption-count" aria-invalid={captionTooLong} maxLength={5000} value={description} onChange={(event) => { setDescription(event.target.value); setConsent(false); }} className={cn(field, 'resize-y py-2')} />
              <span id="studio-caption-count" className="flex justify-between gap-2 text-xs font-normal tabular-nums text-slate-600"><span>{captionTooLong ? c.shorten : combinedCaption ? c.captionTotal : ''}</span><span>{countedLength} / {captionLimit}</span></span>
            </label>
            {isYouTube && <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-semibold">{c.visibility}<select data-field="visibility" required value={visibility} onChange={(event) => { setVisibility(event.target.value as typeof visibility); setConsent(false); }} className={field}><option value="">{c.choose}</option><option value="private">{c.private}</option><option value="unlisted">{c.unlisted}</option><option value="public">{c.public}</option></select></label>
              <label className="grid gap-1.5 text-sm font-semibold">{c.audience}<select data-field="audience" required value={audience} onChange={(event) => { setAudience(event.target.value); setConsent(false); }} className={field}><option value="">{c.choose}</option><option value="no">{c.no}</option><option value="yes">{c.yes}</option></select></label>
            </div>}
            {isTikTok && (creator ? <div className="space-y-3 rounded-xl bg-[#f3f6fb] p-3">
              <p className="text-sm font-semibold">{creator.creator_nickname} · {c.maxDuration} {creator.max_video_post_duration_sec}</p>
              <label className="grid gap-1.5 text-sm font-semibold">{c.visibility}
                <select data-field="tik-privacy" required value={tikPrivacy} onChange={(event) => { setTikPrivacy(event.target.value); setConsent(false); }} className={field}>
                  <option value="">{c.choose}</option>
                  {creator.privacy_level_options.map((value) => <option key={value} value={value} disabled={tiktok.brandedContent && !allowsPaidPartnership(value)}>{privacyLabels[lang][value as keyof typeof privacyLabels.ru] ?? value}</option>)}
                </select>
              </label>
              {([{ key: 'allowComments', label: c.comments, disabled: creator.comment_disabled }, { key: 'allowDuet', label: c.duet, disabled: creator.duet_disabled }, { key: 'allowStitch', label: c.stitch, disabled: creator.stitch_disabled }] as const).map(({ key, label, disabled }) => (
                <label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={disabled} checked={tiktok[key]} onChange={event => changeTikTokOption(key, event.target.checked)} className="accent-[#2854ec]" />{label}</label>
              ))}
              <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="accent-[#2854ec]" checked={disclosure} onChange={event => {
                setDisclosure(event.target.checked);
                setTiktok(current => ({ ...current, brandOrganic: false, brandedContent: false }));
                setConsent(false);
              }} />{c.disclosure}</label>
              {disclosure && <div className="space-y-2 border-s-2 border-slate-300 ps-3 text-sm">
                <label className="flex items-center gap-2"><input data-field="brand" type="checkbox" checked={tiktok.brandOrganic} onChange={event => changeTikTokOption('brandOrganic', event.target.checked)} />{c.ownBrand}</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={tiktok.brandedContent} disabled={paidUnavailable} onChange={event => changeTikTokOption('brandedContent', event.target.checked)} />{c.paidBrand}</label>
                <p aria-live="polite">{tiktok.brandedContent ? c.paidHint : tiktok.brandOrganic ? c.ownHint : c.chooseBrand}</p>
                {(paidUnavailable || tiktok.brandedContent) && <p>{c.paidAudience}</p>}
              </div>}
              <p className="text-sm text-slate-600">{c.processing}</p>
            </div> : <p tabIndex={-1} data-field={creatorFailed ? undefined : 'creator'} className="text-sm text-slate-700">{creatorFailed ? <>{c.creatorError} <button data-field="creator" type="button" className="font-semibold underline" onClick={() => setCreatorRetry((value) => value + 1)}>{c.tryAgain}</button></> : c.loadingCreator}</p>)}
            <label className="grid gap-1.5 text-sm font-semibold">{c.when}<select value={manual ? 'manual' : 'auto'} onChange={(event) => { setManual(event.target.value === 'manual'); setConsent(false); }} className={field}><option value="auto">{c.auto}</option><option value="manual">{c.manual}</option></select></label>
            {manual && <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-semibold">{c.day}
                <input data-field="publish-day" name="publish-day" type="date" value={publishDay} required onChange={event => { setPublishDay(event.target.value); setConsent(false); }} className={field} />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">{c.time}
                <input data-field="publish-time" name="publish-time" type="time" value={publishTime} required onChange={event => { setPublishTime(event.target.value); setConsent(false); }} className={field} />
              </label>
              <p className="text-xs text-slate-600 sm:col-span-2">{c.timezone} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
            </div>}
          </div>
          {selected && <div className="rounded-xl bg-[#f4f6fa] p-3 text-sm md:col-span-2">
            <label className="flex items-start gap-2"><input data-field="consent" type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} required className="mt-0.5 accent-[#2854ec]" /><span>{isTikTok ? c.tiktokConsent : isYouTube ? c.contentConsent : c.instagramConsent}{isTikTok && tiktok.brandedContent && ' ' + c.brandConsent}</span></label>
            {(isTikTok || isYouTube) && <a className="ml-6 mt-1 inline-block text-[#214bbb] underline underline-offset-2" href={isTikTok ? 'https://www.tiktok.com/legal/page/global/music-usage-confirmation/en' : 'https://www.youtube.com/t/terms'} target="_blank" rel="noreferrer">{isTikTok ? c.music : c.youtubeTerms}</a>}
            {isTikTok && tiktok.brandedContent && <a className="ml-6 mt-1 inline-block text-[#214bbb] underline" href="https://www.tiktok.com/legal/page/global/bc-policy/en" target="_blank" rel="noreferrer">{c.policy}</a>}
          </div>}
        </fieldset>
        <footer className="sticky bottom-0 border-t border-[#e5eaf4] bg-white px-5 py-4 sm:px-7">
          {error && <p role="alert" className="mb-3 rounded-lg bg-[#fcebee] p-3 text-sm text-rose-900">{error}</p>}
          {busy && <div role="status" className="mb-3 space-y-1.5 text-sm text-[#214bbb]">
            <span>{saving ? c.scheduling : c.uploading + ' · ' + progress + '%'}</span>
            <progress aria-label={saving ? c.scheduling : c.uploading} value={saving ? undefined : progress} max={100} className="block h-2 w-full accent-[#2854ec]" />
          </div>}
          <div className="flex flex-wrap items-center justify-end gap-x-5 gap-y-2">
            {!busy && missing && <div className="mr-auto flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm">
              <span className="text-slate-600">{c.nextField}</span>
              <button type="button" onClick={focusMissing} className={cn(button, 'inline-flex min-h-10 items-center gap-1.5 text-left font-semibold text-[#214bbb] hover:underline')}>
                {missing[2]}<ArrowRight size={15} aria-hidden />
              </button>
            </div>}
            <button type="submit" disabled={Boolean(missing) || busy} className={cn(button, 'min-h-11 w-full bg-[#2854ec] px-4 font-semibold text-white hover:bg-[#2048cf] disabled:bg-[#d8e1f6] disabled:text-[#475d85] sm:w-auto')}>{c.schedule}</button>
          </div>
        </footer>
      </form>
      <dialog ref={discardDialog} aria-labelledby="studio-discard-title" aria-describedby="studio-discard-body"
        onCancel={event => event.stopPropagation()}
        className="studio-compose fixed inset-0 m-auto w-[min(90vw,420px)] rounded-2xl border-0 bg-white p-6 text-[#15203a] shadow-xl">
        <h3 id="studio-discard-title" className="text-xl font-semibold tracking-tight">{c.discardTitle}</h3>
        <p id="studio-discard-body" className="mt-2 text-sm leading-relaxed text-slate-600">{c.discardBody}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" autoFocus onClick={() => discardDialog.current?.close()} className={cn(button, 'min-h-11 bg-[#2854ec] px-3 text-sm font-semibold text-white hover:bg-[#2048cf]')}>{c.keep}</button>
          <button type="button" onClick={onClose} className={cn(button, 'min-h-11 px-3 text-sm font-semibold text-rose-800 hover:bg-rose-50')}>{c.discard}</button>
        </div>
      </dialog>
    </dialog>
  );
}
