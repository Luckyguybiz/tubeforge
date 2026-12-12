'use client';
import type { StudioLanguage } from '../market-locales';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, FileUp, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { allowsPaidPartnership } from '@/lib/autopost/social/visibility';
import { BLUESKY_TEXT_LIMIT, blueskyTextProblem, characters, graphemes, LINKEDIN_COMMENTARY_LIMIT, PINTEREST_DESCRIPTION_LIMIT, SOCIAL_CAPTION_LIMIT, socialCaption, THREADS_TEXT_LIMIT } from '@/lib/autopost/social/caption';
import { fitsLinkedInFile } from '@/lib/autopost/social/linkedin-media-limits';
import { PinterestBoardField } from './PinterestBoardField';
import type { TikTokCreator } from '@/lib/autopost/social/api';
import type { MobilePost } from '@/lib/autopost/present';
import { BLUESKY_UPLOAD_BYTES, BLUESKY_UPLOAD_SECONDS, FACEBOOK_REEL_SECONDS, fitsFacebookReelFrame, INSTAGRAM_UPLOAD_BYTES, INSTAGRAM_UPLOAD_SECONDS, isStudioVideo, LINKEDIN_UPLOAD_SECONDS, PINTEREST_UPLOAD_SECONDS, THREADS_UPLOAD_BYTES, THREADS_UPLOAD_SECONDS, platformLabel, StudioError, studioRequest, type StudioChannel, type ComposerStart } from './studio-api';
import { storageFullMessage, useStudioUpload } from './useStudioUpload';

const copy = {
  ru: {
    captionTotal: 'Название и описание',
    disclosure: "Раскрытие рекламного контента",
    disclosureHint: "Укажите, продвигает ли ролик вас, бренд, продукт или услугу.",
    ownBrandHint: "Вы продвигаете себя или свой бизнес.",
    paidBrandHint: "Вы продвигаете другой бренд или третью сторону.",
    declareMusic: "Публикуя ролик, вы соглашаетесь с {music} TikTok.",
    declareBrand: "Публикуя ролик, вы соглашаетесь с {policy} и {music} TikTok.",
    cannotPost: "Сейчас нельзя публиковать в TikTok. Попробуйте позже.",
    tooLong: "Ролик длиннее, чем разрешено этому аккаунту TikTok ({n} с).",
    chooseBrand: "Укажите, продвигает ли ролик вас, третью сторону или обоих.",
    paidAudience: "Брендированный контент нельзя публиковать с видимостью «Только я».",
    paidPublic: "Брендированный контент нельзя публиковать с видимостью «Только я». Выберите «Все» или «Друзья».",
    processing: "Обработка ролика может занять несколько минут, после этого он появится в вашем профиле TikTok.",
    ownHint: "Ролик получит метку «Рекламный контент».",
    paidHint: "Ролик получит метку «Платное партнёрство».",
    brandConsent: "Я также принимаю правила брендированного контента TikTok.",
    policy: "правилами брендированного контента",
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
    ownBrand: "Ваш бренд",
    paidBrand: "Брендированный контент",
    maxDuration: 'Максимальная длительность, сек.',
    contentConsent: 'Подтверждаю, что ролик соответствует Правилам сообщества и Условиям использования YouTube и не нарушает чужие авторские права и право на частную жизнь.',
    youtubeTerms: 'Условия использования YouTube',
    youtubeGuidelines: 'Правила сообщества YouTube',
    instagramConsent: 'Подтверждаю, что этот Reel будет опубликован в открытом доступе.',
    facebookConsent: 'Подтверждаю, что этот Reel будет опубликован в открытом доступе на выбранной странице Facebook и может показываться в разделе Reels на Facebook.',
    facebookTerms: 'Условия использования Facebook',
    facebookVideo: 'Facebook принимает Reels от 3 до 90 секунд, вертикальные 9:16, не меньше 540×960.',
    instagramVideo: 'Instagram принимает Reels в MP4 и MOV от 3 секунд до 15 минут и до 300 МБ.',
    titleNeeded: 'Добавьте название.',
    blueskyConsent: 'Подтверждаю, что пост с этим видео будет опубликован в открытом доступе в выбранном аккаунте Bluesky.',
    blueskyVideo: 'Bluesky принимает видео до 300 МБ и до 10 минут.',
    threadsConsent: "Подтверждаю, что пост с этим видео будет опубликован в открытом доступе в выбранном профиле Threads.",
    threadsVideo: "Threads принимает видео MP4 и MOV до 1 ГБ и до 5 минут.",
    linkedinConsent: "Подтверждаю, что пост с этим видео будет опубликован в открытом доступе в моём профиле LinkedIn.",
    linkedinVideo: "LinkedIn принимает видео MP4 от 75 КБ до 500 МБ и от 3 секунд до 30 минут.",
    pinterestConsent: "Подтверждаю, что пин с этим видео будет опубликован на выбранной доске Pinterest.",
    pinterestVideo: "Pinterest принимает видео MP4 и MOV от 4 секунд до 15 минут.",
    pinterestTrial: "Pinterest пока в пробном доступе: пины видите только вы, пока Pinterest не одобрит полный доступ.",
    tiktokConsent: 'Подтверждаю публикацию с выбранными настройками и принимаю условия использования музыки TikTok.',
    music: "подтверждением использования музыки",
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
    disclosure: "Content disclosure setting",
    disclosureHint: "Indicate whether this content promotes yourself, a brand, product or service.",
    ownBrandHint: "You are promoting yourself or your own business.",
    paidBrandHint: "You are promoting another brand or a third party.",
    declareMusic: "By posting, you agree to TikTok's {music}.",
    declareBrand: "By posting, you agree to TikTok's {policy} and {music}.",
    cannotPost: "You can't post to TikTok right now. Please try again later.",
    tooLong: "This video is longer than this TikTok account allows ({n} s).",
    chooseBrand: "You need to indicate if your content promotes yourself, a third party, or both.",
    paidAudience: "Branded content visibility cannot be set to private.",
    paidPublic: "Branded content visibility cannot be set to private. Choose Everyone or Friends.",
    processing: "It may take a few minutes for your video to process and appear on your TikTok profile.",
    ownHint: "Your video will be labeled as 'Promotional content'.",
    paidHint: "Your video will be labeled as 'Paid partnership'.",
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
    ownBrand: "Your brand",
    paidBrand: "Branded content",
    maxDuration: 'Maximum duration, seconds',
    contentConsent: 'I confirm that this video follows the YouTube Terms of Service and Community Guidelines and respects other people’s copyright and privacy rights.',
    youtubeTerms: 'YouTube Terms of Service',
    youtubeGuidelines: 'YouTube Community Guidelines',
    instagramConsent: 'I confirm this Reel will be published publicly.',
    facebookConsent: 'I confirm this Reel will be published publicly on the selected Facebook Page and can be shown in Facebook Reels.',
    facebookTerms: 'Facebook Terms of Service',
    facebookVideo: 'Facebook accepts Reels from 3 to 90 seconds long in vertical 9:16, at least 540×960.',
    instagramVideo: 'Instagram accepts Reels in MP4 and MOV from 3 seconds to 15 minutes long, up to 300 MB.',
    titleNeeded: 'Add a title.',
    blueskyConsent: 'I confirm a public post with this video will be published on the selected Bluesky account.',
    blueskyVideo: 'Bluesky accepts videos up to 300 MB and 10 minutes long.',
    threadsConsent: "I confirm a public post with this video will be published on the selected Threads profile.",
    threadsVideo: "Threads accepts MP4 and MOV videos up to 1 GB and 5 minutes long.",
    linkedinConsent: "I confirm a public post with this video will be published on my LinkedIn profile.",
    linkedinVideo: "LinkedIn accepts MP4 videos from 75 KB to 500 MB and from 3 seconds to 30 minutes long.",
    pinterestConsent: "I confirm a Pin with this video will be published on the selected Pinterest board.",
    pinterestVideo: "Pinterest accepts MP4 and MOV videos from 4 seconds to 15 minutes long.",
    pinterestTrial: "Pinterest access is still in trial: only you can see the Pins you publish until Pinterest approves full access.",
    tiktokConsent: 'I confirm these publishing settings and agree to TikTok Music Usage Confirmation.',
    music: "Music Usage Confirmation",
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
    disclosure: "Divulgación de contenido",
    disclosureHint: "Indica si este contenido te promociona a ti, a una marca, un producto o un servicio.",
    ownBrandHint: "Te promocionas a ti o a tu propio negocio.",
    paidBrandHint: "Promocionas otra marca o a un tercero.",
    declareMusic: "Al publicar, aceptas la {music} de TikTok.",
    declareBrand: "Al publicar, aceptas la {policy} y la {music} de TikTok.",
    cannotPost: "Ahora no puedes publicar en TikTok. Inténtalo más tarde.",
    tooLong: "El vídeo dura más de lo que permite esta cuenta de TikTok ({n} s).",
    chooseBrand: "Indica si tu contenido te promociona a ti, a un tercero o a ambos.",
    paidAudience: "El contenido de marca no puede tener visibilidad privada.",
    paidPublic: "El contenido de marca no puede tener visibilidad privada. Elige Todo el mundo o Amigos.",
    processing: "Tu vídeo puede tardar unos minutos en procesarse y aparecer en tu perfil de TikTok.",
    ownHint: "Tu vídeo se etiquetará como «Contenido promocional».",
    paidHint: "Tu vídeo se etiquetará como «Colaboración pagada».",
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
    ownBrand: "Tu marca",
    paidBrand: "Contenido de marca",
    maxDuration: "Duración máxima en segundos",
    contentConsent: "Confirmo que el vídeo cumple las condiciones del servicio y las normas de la comunidad de YouTube y respeta los derechos de autor y la privacidad de otras personas.",
    youtubeTerms: "Condiciones del servicio de YouTube",
    youtubeGuidelines: "Normas de la comunidad de YouTube",
    instagramConsent: "Confirmo que este Reel se publicará de forma pública.",
    facebookConsent: "Confirmo que este reel se publicará de forma pública en la página de Facebook seleccionada y podrá mostrarse en Reels de Facebook.",
    facebookTerms: "Condiciones del servicio de Facebook",
    facebookVideo: "Facebook acepta reels de 3 a 90 segundos, en vertical 9:16 y de al menos 540×960.",
    instagramVideo: "Instagram acepta reels MP4 y MOV de 3 segundos a 15 minutos y de hasta 300 MB.",
    titleNeeded: "Añade un título.",
    blueskyConsent: "Confirmo que se publicará un post público con este vídeo en la cuenta de Bluesky seleccionada.",
    blueskyVideo: "Bluesky acepta vídeos de hasta 300 MB y 10 minutos.",
    threadsConsent: "Confirmo que se publicará un post público con este vídeo en el perfil de Threads seleccionado.",
    threadsVideo: "Threads acepta vídeos MP4 y MOV de hasta 1 GB y 5 minutos.",
    linkedinConsent: "Confirmo que se publicará un post público con este vídeo en mi perfil de LinkedIn.",
    linkedinVideo: "LinkedIn acepta vídeos MP4 de 75 KB a 500 MB y de 3 segundos a 30 minutos.",
    pinterestConsent: "Confirmo que se publicará un pin con este vídeo en el tablero de Pinterest seleccionado.",
    pinterestVideo: "Pinterest acepta vídeos MP4 y MOV de 4 segundos a 15 minutos.",
    pinterestTrial: "El acceso a Pinterest aún está en prueba: solo tú verás los pines que publiques hasta que Pinterest apruebe el acceso completo.",
    tiktokConsent: "Confirmo estos ajustes y acepto la confirmación de uso de música de TikTok.",
    music: "Confirmación de uso de música",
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
    disclosure: "Divulgação de conteúdo",
    disclosureHint: "Indique se este conteúdo promove você, uma marca, um produto ou um serviço.",
    ownBrandHint: "Você está promovendo a si mesmo ou o seu negócio.",
    paidBrandHint: "Você está promovendo outra marca ou um terceiro.",
    declareMusic: "Ao publicar, você concorda com a {music} do TikTok.",
    declareBrand: "Ao publicar, você concorda com a {policy} e a {music} do TikTok.",
    cannotPost: "No momento, não é possível publicar no TikTok. Tente novamente mais tarde.",
    tooLong: "O vídeo é mais longo do que esta conta do TikTok permite ({n} s).",
    chooseBrand: "Indique se o conteúdo promove você, um terceiro ou ambos.",
    paidAudience: "Conteúdo de marca não pode ter visibilidade privada.",
    paidPublic: "Conteúdo de marca não pode ter visibilidade privada. Escolha Todos ou Amigos.",
    processing: "O vídeo pode levar alguns minutos para ser processado e aparecer no seu perfil do TikTok.",
    ownHint: "Seu vídeo será marcado como “Conteúdo promocional”.",
    paidHint: "Seu vídeo será marcado como “Parceria paga”.",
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
    ownBrand: "Sua marca",
    paidBrand: "Conteúdo de marca",
    maxDuration: "Duração máxima em segundos",
    contentConsent: "Confirmo que o vídeo segue os Termos de Serviço e as Diretrizes da Comunidade do YouTube e respeita os direitos autorais e a privacidade de outras pessoas.",
    youtubeTerms: "Termos de Serviço do YouTube",
    youtubeGuidelines: "Diretrizes da Comunidade do YouTube",
    instagramConsent: "Confirmo que este Reel será publicado de forma pública.",
    facebookConsent: "Confirmo que este reel será publicado de forma pública na Página do Facebook selecionada e poderá aparecer no Reels do Facebook.",
    facebookTerms: "Termos de Serviço do Facebook",
    facebookVideo: "O Facebook aceita reels de 3 a 90 segundos, na vertical 9:16 e com pelo menos 540×960.",
    instagramVideo: "O Instagram aceita reels MP4 e MOV de 3 segundos a 15 minutos e de até 300 MB.",
    titleNeeded: "Adicione um título.",
    blueskyConsent: "Confirmo que um post público com este vídeo será publicado na conta do Bluesky selecionada.",
    blueskyVideo: "O Bluesky aceita vídeos de até 300 MB e 10 minutos.",
    threadsConsent: "Confirmo que um post público com este vídeo será publicado no perfil do Threads selecionado.",
    threadsVideo: "O Threads aceita vídeos MP4 e MOV de até 1 GB e 5 minutos.",
    linkedinConsent: "Confirmo que um post público com este vídeo será publicado no meu perfil do LinkedIn.",
    linkedinVideo: "O LinkedIn aceita vídeos MP4 de 75 KB a 500 MB e de 3 segundos a 30 minutos.",
    pinterestConsent: "Confirmo que um Pin com este vídeo será publicado na pasta do Pinterest selecionada.",
    pinterestVideo: "O Pinterest aceita vídeos MP4 e MOV de 4 segundos a 15 minutos.",
    pinterestTrial: "O acesso ao Pinterest ainda está em teste: só você verá os Pins publicados até o Pinterest aprovar o acesso completo.",
    tiktokConsent: "Confirmo estes ajustes e concordo com a confirmação de uso de música do TikTok.",
    music: "Confirmação de uso de música",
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
    disclosure: "Offenlegung von Inhalten",
    disclosureHint: "Gib an, ob dieser Inhalt dich, eine Marke, ein Produkt oder eine Dienstleistung bewirbt.",
    ownBrandHint: "Du bewirbst dich selbst oder dein eigenes Unternehmen.",
    paidBrandHint: "Du bewirbst eine andere Marke oder einen Dritten.",
    declareMusic: "Mit dem Posten stimmst du TikToks {music} zu.",
    declareBrand: "Mit dem Posten stimmst du TikToks {policy} und {music} zu.",
    cannotPost: "Du kannst gerade nicht auf TikTok posten. Versuche es später erneut.",
    tooLong: "Das Video ist länger, als dieses TikTok-Konto erlaubt ({n} s).",
    chooseBrand: "Gib an, ob dein Inhalt dich, einen Dritten oder beide bewirbt.",
    paidAudience: "Markeninhalte können nicht auf privat gestellt werden.",
    paidPublic: "Markeninhalte können nicht auf privat gestellt werden. Wähle Alle oder Freunde.",
    processing: "Es kann einige Minuten dauern, bis dein Video verarbeitet ist und in deinem TikTok-Profil erscheint.",
    ownHint: "Dein Video wird als „Werbeinhalt“ gekennzeichnet.",
    paidHint: "Dein Video wird als „Bezahlte Partnerschaft“ gekennzeichnet.",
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
    ownBrand: "Deine Marke",
    paidBrand: "Markeninhalt",
    maxDuration: "Höchstdauer in Sekunden",
    contentConsent: "Ich bestätige, dass mein Video die YouTube-Nutzungsbedingungen und Community-Richtlinien einhält und Urheberrechte und Privatsphäre anderer achtet.",
    youtubeTerms: "YouTube-Nutzungsbedingungen",
    youtubeGuidelines: "YouTube-Community-Richtlinien",
    instagramConsent: "Ich bestätige, dass dieses Reel öffentlich erscheint.",
    facebookConsent: "Ich bestätige, dass dieses Reel öffentlich auf der ausgewählten Facebook-Seite erscheint und in Facebook Reels gezeigt werden kann.",
    facebookTerms: "Nutzungsbedingungen von Facebook",
    facebookVideo: "Facebook akzeptiert Reels von 3 bis 90 Sekunden im Hochformat 9:16 mit mindestens 540×960.",
    instagramVideo: "Instagram akzeptiert Reels als MP4 und MOV von 3 Sekunden bis 15 Minuten und bis 300 MB.",
    titleNeeded: "Füge einen Titel hinzu.",
    blueskyConsent: "Ich bestätige, dass ein öffentlicher Beitrag mit diesem Video im ausgewählten Bluesky-Konto erscheint.",
    blueskyVideo: "Bluesky akzeptiert Videos bis 300 MB und bis 10 Minuten.",
    threadsConsent: "Ich bestätige, dass ein öffentlicher Beitrag mit diesem Video im ausgewählten Threads-Profil erscheint.",
    threadsVideo: "Threads akzeptiert MP4- und MOV-Videos bis 1 GB und bis 5 Minuten.",
    linkedinConsent: "Ich bestätige, dass ein öffentlicher Beitrag mit diesem Video in meinem LinkedIn-Profil erscheint.",
    linkedinVideo: "LinkedIn akzeptiert MP4-Videos von 75 KB bis 500 MB und von 3 Sekunden bis 30 Minuten.",
    pinterestConsent: "Ich bestätige, dass ein Pin mit diesem Video auf der ausgewählten Pinterest-Pinnwand veröffentlicht wird.",
    pinterestVideo: "Pinterest akzeptiert MP4- und MOV-Videos von 4 Sekunden bis 15 Minuten.",
    pinterestTrial: "Der Pinterest-Zugang ist noch in der Testphase: Veröffentlichte Pins siehst nur du, bis Pinterest den vollen Zugang freigibt.",
    tiktokConsent: "Ich bestätige diese Einstellungen und stimme TikToks Bestätigung zur Musiknutzung zu.",
    music: "Bestätigung zur Musiknutzung",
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
    disclosure: "Divulgation du contenu",
    disclosureHint: "Indiquez si ce contenu fait votre promotion ou celle d’une marque, d’un produit ou d’un service.",
    ownBrandHint: "Vous faites votre propre promotion ou celle de votre entreprise.",
    paidBrandHint: "Vous faites la promotion d’une autre marque ou d’un tiers.",
    declareMusic: "En publiant, vous acceptez la {music} de TikTok.",
    declareBrand: "En publiant, vous acceptez la {policy} et la {music} de TikTok.",
    cannotPost: "Vous ne pouvez pas publier sur TikTok pour le moment. Réessayez plus tard.",
    tooLong: "La vidéo dépasse la durée autorisée pour ce compte TikTok ({n} s).",
    chooseBrand: "Indiquez si votre contenu fait votre promotion, celle d’un tiers ou les deux.",
    paidAudience: "Un contenu de marque ne peut pas être privé.",
    paidPublic: "Un contenu de marque ne peut pas être privé. Choisissez Tout le monde ou Amis.",
    processing: "Le traitement de votre vidéo peut prendre quelques minutes avant qu’elle n’apparaisse sur votre profil TikTok.",
    ownHint: "Votre vidéo portera la mention « Contenu promotionnel ».",
    paidHint: "Votre vidéo portera la mention « Partenariat rémunéré ».",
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
    ownBrand: "Votre marque",
    paidBrand: "Contenu de marque",
    maxDuration: "Durée maximale en secondes",
    contentConsent: "Je confirme que cette vidéo respecte les conditions d’utilisation et le règlement de la communauté YouTube, ainsi que les droits d’auteur et la vie privée d’autrui.",
    youtubeTerms: "Conditions d’utilisation de YouTube",
    youtubeGuidelines: "Règlement de la communauté YouTube",
    instagramConsent: "Je confirme que ce Reel sera publié en mode public.",
    facebookConsent: "Je confirme que ce reel sera publié en mode public sur la Page Facebook sélectionnée et pourra être affiché dans Facebook Reels.",
    facebookTerms: "Conditions de service de Facebook",
    facebookVideo: "Facebook accepte les reels de 3 à 90 secondes, au format vertical 9:16 et d’au moins 540×960.",
    instagramVideo: "Instagram accepte les reels MP4 et MOV de 3 secondes à 15 minutes, jusqu’à 300 Mo.",
    titleNeeded: "Ajoutez un titre.",
    blueskyConsent: "Je confirme qu’une publication publique avec cette vidéo sera publiée sur le compte Bluesky sélectionné.",
    blueskyVideo: "Bluesky accepte les vidéos jusqu’à 300 Mo et 10 minutes.",
    threadsConsent: "Je confirme qu’une publication publique avec cette vidéo sera publiée sur le profil Threads sélectionné.",
    threadsVideo: "Threads accepte les vidéos MP4 et MOV jusqu’à 1 Go et 5 minutes.",
    linkedinConsent: "Je confirme qu’une publication publique avec cette vidéo sera publiée sur mon profil LinkedIn.",
    linkedinVideo: "LinkedIn accepte les vidéos MP4 de 75 Ko à 500 Mo et de 3 secondes à 30 minutes.",
    pinterestConsent: "Je confirme qu’une épingle avec cette vidéo sera publiée sur le tableau Pinterest sélectionné.",
    pinterestVideo: "Pinterest accepte les vidéos MP4 et MOV de 4 secondes à 15 minutes.",
    pinterestTrial: "L’accès à Pinterest est encore en essai : vous seul voyez les épingles publiées jusqu’à ce que Pinterest approuve l’accès complet.",
    tiktokConsent: "Je confirme ces réglages et j’accepte la confirmation d’utilisation de la musique de TikTok.",
    music: "Confirmation d’utilisation de la musique",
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
/** Fills {name} placeholders with links, keeping each language's word order. */
function declaration(template: string, links: Record<string, ReactNode>): ReactNode[] {
  return template.split(/(\{[a-z]+\})/).map((part, index) => links[part.slice(1, -1)] ?? <span key={index}>{part}</span>);
}
const defaultTik = { allowComments: false, allowDuet: false, allowStitch: false, brandOrganic: false, brandedContent: false };

export function Composer({ lang, channels, initial, onClose, onScheduled, pinterestTrial = true }: {
  initial: ComposerStart;
  /** Pinterest Trial access: published Pins are visible only to their author (config.ts pinterestTrial). */
  pinterestTrial?: boolean;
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
  // The title starts empty: a file name is never put into the post text (Meta, LinkedIn, X and TikTok forbid prefilled captions).
  const [title, setTitle] = useState('');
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
  const [measured, setMeasured] = useState<{ file: File; seconds: number; width: number; height: number } | null>(null);
  const [tiktok, setTiktok] = useState(defaultTik);
  const [tikPrivacy, setTikPrivacy] = useState('');
  const [creator, setCreator] = useState<TikTokCreator | null>(null);
  const [creatorFailed, setCreatorFailed] = useState(false);
  const [creatorBlocked, setCreatorBlocked] = useState(false);
  const [creatorRetry, setCreatorRetry] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [saving, setSaving] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const storedVideo = useStudioUpload();
  const isTikTok = selected?.platform === 'tiktok';
  const isYouTube = selected?.platform === 'youtube';
  const isBluesky = selected?.platform === 'bluesky';
  const isThreads = selected?.platform === 'threads';
  const isLinkedIn = selected?.platform === 'linkedin';
  const isPinterest = selected?.platform === 'pinterest';
  const isFacebook = selected?.platform === 'facebook';
  const isInstagram = selected?.platform === 'instagram';
  const [pinBoard, setPinBoard] = useState('');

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
    setCreatorBlocked(false);
    if (!isTikTok) return;
    const controller = new AbortController();
    void studioRequest<{ creator: TikTokCreator }>('?creatorFor=' + encodeURIComponent(channelId), { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setCreator(result.creator); })
      .catch((failure) => {
        if (controller.signal.aborted) return;
        setCreatorBlocked(failure instanceof StudioError && failure.code === 'tiktok_cannot_post');
        setCreatorFailed(true);
      });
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
  }

  function chooseChannel(id: string) {
    setChannelId(id);
    setPinBoard('');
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
  const tooLong = !!creator && !!measured && measured.file === file && measured.seconds > creator.max_video_post_duration_sec;
  function changeTikTokOption(key: keyof typeof defaultTik, checked: boolean) {
    setTiktok(current => ({ ...current, [key]: checked }));
    setConsent(false);
  }
  const combinedCaption = isTikTok || isBluesky || isThreads || isLinkedIn || selected?.platform === 'instagram' || selected?.platform === 'facebook';
  // Bluesky counts graphemes (an emoji with a skin tone is one) and also caps the post at 3000 bytes.
  // Threads and LinkedIn count characters (code points), so an emoji is one, not two UTF-16 units.
  // Pinterest keeps the title (100) and the description (500) apart, so only the description is counted here.
  const countedLength = isPinterest ? characters(description) : isBluesky ? graphemes(socialCaption(title, description)) : isThreads || isLinkedIn ? characters(socialCaption(title, description))
    : combinedCaption ? socialCaption(title, description).length : description.length;
  const captionLimit = isPinterest ? PINTEREST_DESCRIPTION_LIMIT : isBluesky ? BLUESKY_TEXT_LIMIT : isThreads ? THREADS_TEXT_LIMIT : isLinkedIn ? LINKEDIN_COMMENTARY_LIMIT : combinedCaption ? SOCIAL_CAPTION_LIMIT : 5000;
  const captionTooLong = isBluesky ? blueskyTextProblem(socialCaption(title, description)) : countedLength > captionLimit;
  const blueskyVideoFits = !isBluesky || !file || (file.size <= BLUESKY_UPLOAD_BYTES
    && !(measured?.file === file && measured.seconds > BLUESKY_UPLOAD_SECONDS));
  // Threads takes MP4 and MOV only, up to 1 GB and 5 minutes (Threads API video specifications).
  const threadsVideoFits = !isThreads || !file || (/\.(mp4|mov)$/i.test(file.name) && file.size <= THREADS_UPLOAD_BYTES
    && !(measured?.file === file && measured.seconds > THREADS_UPLOAD_SECONDS));
  // LinkedIn member videos: MP4 from 75 KB to 500 MB, 3 seconds to 30 minutes (linkedin-media-limits.ts).
  const linkedinVideoFits = !isLinkedIn || !file || (fitsLinkedInFile(file.name.split('.').pop() ?? '', file.size)
    && !(measured?.file === file && (measured.seconds < LINKEDIN_UPLOAD_SECONDS[0] || measured.seconds > LINKEDIN_UPLOAD_SECONDS[1])));
  // Pinterest video Pins: MP4 or MOV (the studio upload takes no M4V) from 4 seconds to 15 minutes.
  const pinterestVideoFits = !isPinterest || !file || (/\.(mp4|mov)$/i.test(file.name)
    && !(measured?.file === file && (measured.seconds < PINTEREST_UPLOAD_SECONDS[0] || measured.seconds > PINTEREST_UPLOAD_SECONDS[1])));
  // Facebook Page Reels: 3 to 90 seconds, vertical 9:16, at least 540x960, read from the preview's metadata.
  const facebookVideoFits = !isFacebook || !file || !(measured?.file === file) || (measured.seconds >= FACEBOOK_REEL_SECONDS[0]
    && measured.seconds <= FACEBOOK_REEL_SECONDS[1] && fitsFacebookReelFrame(measured.width, measured.height));
  // Instagram Reels: MP4 or MOV, 3 seconds to 15 minutes, up to 300 MB.
  const instagramVideoFits = !isInstagram || !file || (/\.(mp4|mov)$/i.test(file.name) && file.size <= INSTAGRAM_UPLOAD_BYTES
    && !(measured?.file === file && (measured.seconds < INSTAGRAM_UPLOAD_SECONDS[0] || measured.seconds > INSTAGRAM_UPLOAD_SECONDS[1])));
  const requirements: Array<[boolean, string, string]> = [
    [Boolean(file), 'video', c.pick],
    [Boolean(selected), 'channel', c.channel],
    // Only YouTube needs a title; elsewhere the post text is the description, with the title as an optional first line.
    [!isYouTube || Boolean(title.trim()), 'title', c.name],
    [!captionTooLong, 'description', c.shorten],
    [blueskyVideoFits, 'video', c.blueskyVideo],
    [threadsVideoFits, 'video', c.threadsVideo],
    [linkedinVideoFits, 'video', c.linkedinVideo],
    [pinterestVideoFits, 'video', c.pinterestVideo],
    [facebookVideoFits, 'video', c.facebookVideo],
    [instagramVideoFits, 'video', c.instagramVideo],
    [!isPinterest || Boolean(pinBoard), 'pinterest-board', c.choose],
    [!isYouTube || Boolean(visibility), 'visibility', c.visibility],
    [!isYouTube || Boolean(audience), 'audience', c.audience],
    [!isTikTok || Boolean(creator), 'creator', creatorBlocked ? c.cannotPost : creatorFailed ? c.tryAgain : c.loadingCreator],
    [!isTikTok || validDuration, 'video', c.maxDuration + (creator ? ' · ' + creator.max_video_post_duration_sec : '')],
    [!isTikTok || validPrivacy, 'tik-privacy', c.visibility],
    [!isTikTok || !disclosure || tiktok.brandOrganic || tiktok.brandedContent, 'brand', c.chooseBrand],
    [!manual || Boolean(publishDay), 'publish-day', c.day],
    [!manual || Boolean(publishTime), 'publish-time', c.time],
    // TikTok: pressing the button under the TikTok declaration is the explicit consent (content sharing guidelines).
    [isTikTok || consent, 'consent', c.confirm],
  ];
  const missing = requirements.find(([complete]) => !complete);
  // Why the chosen file does not fit the selected network, under the picker; TikTok keeps its own duration line.
  const videoProblem = file && !isTikTok ? requirements.find(([complete, name]) => !complete && name === 'video')?.[2] : undefined;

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
          pinterestBoardId: isPinterest ? pinBoard : undefined,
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
      else if (code === 'bluesky_video_too_large' || (isBluesky && code === 'video_duration')) message = c.blueskyVideo;
      else if (code === 'threads_video_too_large' || (isThreads && code === 'video_duration')) message = c.threadsVideo;
      else if (code === 'linkedin_video_spec' || (isLinkedIn && code === 'video_duration')) message = c.linkedinVideo;
      else if (code === 'pinterest_video_format' || (isPinterest && code === 'video_duration')) message = c.pinterestVideo;
      else if (isFacebook && code === 'video_duration') message = c.facebookVideo;
      else if (isInstagram && code === 'video_duration') message = c.instagramVideo;
      else if (code === 'title_empty') message = c.titleNeeded;
      else if (code === 'description_long') message = c.shorten;
      else if (code === 'caption_too_long') message = c.shorten;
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
              <input data-field="video" type="file" accept={isLinkedIn ? "video/mp4,.mp4" : isThreads || isPinterest || isInstagram ? "video/mp4,video/quicktime,.mp4,.mov" : "video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"} aria-label={file ? c.replace : c.pick} onChange={(event) => { pickFile(event.target.files?.[0]); event.target.value = ''; }} className="sr-only" />
              <FileUp size={23} aria-hidden className="shrink-0" />
              <span className="min-w-0"><span className="block text-sm font-semibold">{file ? c.replace : c.pick}</span><span className="mt-1 block break-all text-xs text-[#465b79]">{file?.name ?? (isPinterest ? c.pinterestVideo : isLinkedIn ? c.linkedinVideo : isThreads ? c.threadsVideo : isBluesky ? c.blueskyVideo : isFacebook ? c.facebookVideo : isInstagram ? c.instagramVideo : c.formats)}</span>{!file && <span className="mt-2 hidden text-xs text-slate-600 [@media(pointer:fine)]:block">{c.drop}</span>}</span>
            </label>
            {videoProblem && <p aria-live="polite" className="text-sm text-rose-800">{videoProblem}</p>}
            {preview && <figure className="overflow-hidden rounded-xl bg-[#182c49] text-white">
              <figcaption className="flex flex-wrap items-center justify-between gap-1 px-4 py-3 text-xs text-[#d4e0ef]">
                <span>{c.previewLabel}</span>{selected && <strong>{platformLabel[selected.platform]}</strong>}
              </figcaption>
              <video key={preview} src={preview} onLoadedMetadata={event => {
                const { duration, videoWidth, videoHeight } = event.currentTarget;
                if (file) setMeasured({ file, seconds: duration, width: videoWidth || 0, height: videoHeight || 0 });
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
            {isPinterest && selected && <PinterestBoardField accountId={selected.id} lang={lang} value={pinBoard} onChange={setPinBoard} className={field} />}
            <label className="grid gap-1.5 text-sm font-semibold">{c.name}
              <input data-field="title" required={isYouTube} maxLength={100} value={title} onChange={(event) => { setTitle(event.target.value); setConsent(false); }} className={field} />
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
              {tooLong && <p role="alert" className="text-sm text-rose-800">{c.tooLong.replace('{n}', String(creator.max_video_post_duration_sec))}</p>}
              <label className="grid gap-1.5 text-sm font-semibold">{c.visibility}
                <select data-field="tik-privacy" required value={tikPrivacy} onChange={(event) => { setTikPrivacy(event.target.value); setConsent(false); }} className={field}>
                  <option value="">{c.choose}</option>
                  {creator.privacy_level_options.map((value) => <option key={value} value={value} disabled={tiktok.brandedContent && !allowsPaidPartnership(value)} title={tiktok.brandedContent && !allowsPaidPartnership(value) ? c.paidAudience : undefined}>{privacyLabels[lang][value as keyof typeof privacyLabels.ru] ?? value}</option>)}
                </select>
              </label>
              {([{ key: 'allowComments', label: c.comments, disabled: creator.comment_disabled }, { key: 'allowDuet', label: c.duet, disabled: creator.duet_disabled }, { key: 'allowStitch', label: c.stitch, disabled: creator.stitch_disabled }] as const).map(({ key, label, disabled }) => (
                <label key={key} className={cn('flex items-center gap-2 text-sm', disabled && 'cursor-not-allowed text-slate-400')}><input type="checkbox" disabled={disabled} checked={tiktok[key]} onChange={event => changeTikTokOption(key, event.target.checked)} className="accent-[#2854ec]" />{label}</label>
              ))}
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" role="switch" className="mt-0.5 accent-[#2854ec]" checked={disclosure} onChange={event => {
                setDisclosure(event.target.checked);
                setTiktok(current => ({ ...current, brandOrganic: false, brandedContent: false }));
                setConsent(false);
              }} /><span><span className="block font-semibold">{c.disclosure}</span><span className="block text-xs text-slate-600">{c.disclosureHint}</span></span></label>
              {disclosure && <div className="space-y-2 border-s-2 border-slate-300 ps-3 text-sm">
                <label className="flex items-start gap-2"><input data-field="brand" type="checkbox" className="mt-0.5" checked={tiktok.brandOrganic} onChange={event => changeTikTokOption('brandOrganic', event.target.checked)} /><span><span className="block font-semibold">{c.ownBrand}</span><span className="block text-xs text-slate-600">{c.ownBrandHint}</span></span></label>
                <label className={cn('flex items-start gap-2', paidUnavailable && 'cursor-not-allowed text-slate-400')} title={paidUnavailable ? c.paidPublic : undefined}><input type="checkbox" className="mt-0.5" checked={tiktok.brandedContent} disabled={paidUnavailable} onChange={event => changeTikTokOption('brandedContent', event.target.checked)} /><span><span className="block font-semibold">{c.paidBrand}</span><span className="block text-xs">{c.paidBrandHint}</span></span></label>
                <p aria-live="polite">{tiktok.brandedContent ? c.paidHint : tiktok.brandOrganic ? c.ownHint : c.chooseBrand}</p>
                {(paidUnavailable || tiktok.brandedContent) && <p>{c.paidPublic}</p>}
              </div>}
              <p className="text-sm text-slate-600">{c.processing}</p>
            </div> : <p tabIndex={-1} data-field={creatorFailed && !creatorBlocked ? undefined : 'creator'} className="text-sm text-slate-700">{creatorBlocked ? c.cannotPost : creatorFailed ? <>{c.creatorError} <button data-field="creator" type="button" className="font-semibold underline" onClick={() => setCreatorRetry((value) => value + 1)}>{c.tryAgain}</button></> : c.loadingCreator}</p>)}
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
          {selected && !isTikTok && <div className="rounded-xl bg-[#f4f6fa] p-3 text-sm md:col-span-2">
            <label className="flex items-start gap-2"><input data-field="consent" type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} required className="mt-0.5 accent-[#2854ec]" /><span>{isYouTube ? c.contentConsent : selected.platform === 'facebook' ? c.facebookConsent : isBluesky ? c.blueskyConsent : isThreads ? c.threadsConsent : isLinkedIn ? c.linkedinConsent : isPinterest ? c.pinterestConsent : c.instagramConsent}</span></label>
            {isPinterest && pinterestTrial && <p className="ml-6 mt-1 text-[#526078]">{c.pinterestTrial}</p>}
            {isFacebook && <p className="ml-6 mt-1">
              <a className="inline-block text-[#214bbb] underline underline-offset-2" href="https://www.facebook.com/terms.php" target="_blank" rel="noreferrer">{c.facebookTerms}</a>
            </p>}
            {isYouTube && <p className="ml-6 mt-1 flex flex-wrap gap-x-4 gap-y-1">
              <a className="inline-block text-[#214bbb] underline underline-offset-2" href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">{c.youtubeTerms}</a>
              <a className="inline-block text-[#214bbb] underline underline-offset-2" href="https://www.youtube.com/howyoutubeworks/policies/community-guidelines/" target="_blank" rel="noreferrer">{c.youtubeGuidelines}</a>
            </p>}
          </div>}
        </fieldset>
        <footer className="sticky bottom-0 border-t border-[#e5eaf4] bg-white px-5 py-4 sm:px-7">
          {error && <p role="alert" className="mb-3 rounded-lg bg-[#fcebee] p-3 text-sm text-rose-900">{error}</p>}
          {busy && <div role="status" className="mb-3 space-y-1.5 text-sm text-[#214bbb]">
            <span>{saving ? c.scheduling : c.uploading + ' · ' + progress + '%'}</span>
            <progress aria-label={saving ? c.scheduling : c.uploading} value={saving ? undefined : progress} max={100} className="block h-2 w-full accent-[#2854ec]" />
          </div>}
          {isTikTok && creator && <p data-testid="tiktok-declaration" className="mb-3 text-sm text-slate-700">{declaration(tiktok.brandedContent ? c.declareBrand : c.declareMusic, {
            music: <a key="music" className="text-[#214bbb] underline underline-offset-2" href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target="_blank" rel="noreferrer">{c.music}</a>,
            policy: <a key="policy" className="text-[#214bbb] underline underline-offset-2" href="https://www.tiktok.com/legal/page/global/bc-policy/en" target="_blank" rel="noreferrer">{c.policy}</a>,
          })}</p>}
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
