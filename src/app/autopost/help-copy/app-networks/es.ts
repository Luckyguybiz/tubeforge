import type { AppHelpNetwork, HelpGuide } from '../en-ru';

export const esAppGuides: Record<AppHelpNetwork, HelpGuide> = {
  telegram: {
    name: 'Telegram',
    summary: 'Publica vídeos en tu canal de Telegram a través de nuestro bot.',
    need: [
      'Telegram se conecta en el estudio web y en la app móvil.',
      'Un canal de Telegram del que seas propietario o administrador con permiso para publicar. Los grupos no se pueden conectar.',
      'Nuestro bot añadido al canal como administrador con permiso para publicar mensajes. La pantalla de conexión tiene un enlace al bot.',
    ],
    steps: [
      'En el estudio abre Canales y ve a la sección Telegram. En la app móvil abre la pestaña Canales y elige Telegram: la página de conexión se abre en el navegador.',
      'Pulsa Iniciar sesión con Telegram y confirma. Telegram confirma que eres tú, y nunca vemos tu contraseña de Telegram.',
      'Sigue el enlace al bot y añádelo a tu canal como administrador con permiso para publicar mensajes.',
      'Indica el canal como @nombre o un enlace t.me y pulsa Conectar canal.',
      'El canal aparece en la lista. En la app móvil la página dice Canal conectado y te devuelve a la app.',
    ],
    check: [
      'El canal figura en la lista con el nombre que tiene en Telegram.',
      'En Telegram el bot está entre los administradores del canal y puede publicar mensajes.',
    ],
    errors: [
      { problem: 'No se encontró el canal. Revisa el nombre y que el bot ya esté en el canal.', fix: 'Añade primero el bot al canal y vuelve a indicar el canal como @nombre o un enlace t.me.' },
      { problem: 'Haz que el bot sea administrador con permiso para publicar mensajes.', fix: 'El bot está en el canal, pero no puede publicar. Abre los administradores del canal en Telegram y dale permiso para publicar mensajes.' },
      { problem: 'Solo un administrador con permiso para publicar puede conectar el canal.', fix: 'Inicia sesión con la cuenta de Telegram propietaria del canal o que lo administra con permiso para publicar.' },
      { problem: 'El enlace ha caducado. Vuelve a empezar en la app.', fix: 'La página de conexión abierta desde la app móvil funciona durante 30 minutos. Vuelve a la app y elige Telegram otra vez.' },
      { problem: 'El vídeo pesa más de 50 MB', fix: 'Telegram acepta vídeos de bots de hasta 50 MB. Comprime el vídeo o elige otro. El título y la descripción juntos pueden tener hasta 1024 caracteres.' },
      { problem: 'Las publicaciones dejaron de salir en el canal.', fix: 'Antes de cada publicación comprobamos que sigues administrando el canal y que el bot puede publicar. Devuelve al bot el permiso de administrador para publicar mensajes y vuelve a conectar el canal.' },
    ],
    disconnect: [
      'En el estudio: Canales, Desconectar junto al canal en la sección Telegram. En la app móvil: abre el canal y toca Desconectar el canal. El bot sigue en el canal hasta que lo quites en Telegram.',
    ],
  },
  x: {
    name: 'X',
    summary: 'Publica vídeos con texto en tu cuenta de X. X está disponible en los planes Solo y Studio.',
    need: [
      'La app Auto Post Scheduler en tu móvil. X se conecta solo en la app; el estudio web no lo tiene.',
      'El plan Solo o Studio. En Free, la casilla de X lleva la etiqueta Solo y abre los planes en lugar del inicio de sesión.',
      'Una cuenta de X en la que puedas iniciar sesión desde el móvil.',
    ],
    steps: [
      'En la app móvil abre la pestaña Canales y elige X en Conexiones. Si no lo ves, toca Todas las redes.',
      'X abre su página de inicio de sesión. Inicia sesión si te lo pide y permite publicar.',
      'Vuelves a la app y la cuenta aparece en tu lista.',
    ],
    check: [
      'La app dice Canal conectado, y la cuenta que aparece en Mis canales es aquella con la que iniciaste sesión en X.',
    ],
    errors: [
      { problem: 'X está disponible en Solo y Studio', fix: 'Las publicaciones en X solo salen con un plan de pago. Tu canal de X sigue conectado: pasa a Solo o Studio y toca Reintentar en la publicación.' },
      { problem: 'Ya usaste las publicaciones de X de este mes', fix: 'Solo incluye 150 publicaciones en X al mes y Studio 600, y una publicación con enlace cuenta como 10. El límite se renueva a principios del mes siguiente: toca Reintentar entonces.' },
      { problem: 'El texto no cabe en una publicación.', fix: 'X admite 280 caracteres para el título y la descripción juntos y los cuenta a su manera: un enlace son 23 caracteres y un emoji, 2. Acorta el texto.' },
      { problem: 'El vídeo dura más de lo que acepta esta red', fix: 'X acepta vídeos de hasta 20 minutos. Recorta el vídeo o elige otro.' },
    ],
    disconnect: [
      'Abre la cuenta en la pestaña Canales y toca Desconectar el canal. Se quita de la app junto con sus vídeos y su calendario. Lo que ya está publicado se queda en X.',
    ],
  },
  tumblr: {
    name: 'Tumblr',
    summary: 'Publica vídeos con texto en el blog principal de tu cuenta de Tumblr a través de la API de Tumblr.',
    need: [
      'La app Auto Post Scheduler en tu móvil. Tumblr se conecta solo en la app; el estudio web no lo tiene.',
      'Una cuenta de Tumblr. Las publicaciones van a su blog principal, y ese blog no puede ser privado.',
    ],
    steps: [
      'En la app móvil abre la pestaña Canales y elige Tumblr en Conexiones. Si no lo ves, toca Todas las redes.',
      'Tumblr abre su página de inicio de sesión. Inicia sesión si te lo pide y permite el acceso.',
      'Vuelves a la app y el blog aparece en tu lista.',
    ],
    check: [
      'La app dice Canal conectado, y el canal de Mis canales lleva el nombre de tu blog principal.',
    ],
    errors: [
      { problem: 'El servicio no confirmó la conexión', fix: 'Una causa conocida: la cuenta no tiene un blog principal en el que podamos publicar, por ejemplo porque ese blog es privado. Haz público el blog principal en Tumblr y conecta de nuevo. Si el blog es público, inténtalo de nuevo en un minuto.' },
      { problem: 'El vídeo es más grande de lo que acepta Tumblr', fix: 'Tumblr acepta vídeos de hasta 500 MB y 10 minutos. Comprime o recorta el vídeo.' },
      { problem: 'El texto no cabe en una publicación.', fix: 'Cada párrafo del título y de la descripción puede tener hasta 4096 caracteres. Divide el párrafo largo en dos.' },
      { problem: 'Tumblr rechazó la publicación por su límite diario.', fix: 'Tumblr limita cuántas publicaciones y subidas tiene una cuenta al día. Publica el vídeo al día siguiente.' },
    ],
    disconnect: [
      'Abre el blog en la pestaña Canales y toca Desconectar el canal. Se quita de la app junto con sus vídeos y su calendario. Lo que ya está publicado se queda en Tumblr.',
    ],
  },
  discord: {
    name: 'Discord',
    summary: 'Publica vídeos en un canal de Discord a través de un webhook.',
    need: [
      'La app Auto Post Scheduler en tu móvil. Discord se conecta solo en la app; el estudio web no lo tiene.',
      'Un servidor de Discord en el que puedas abrir Ajustes del servidor y crear un webhook, y un canal de texto para los vídeos.',
      'El enlace de ese webhook. Funciona como una contraseña: quien lo tenga puede publicar en el canal, así que la app lo oculta en cuanto lo pegas.',
    ],
    steps: [
      'En la app móvil abre la pestaña Canales y elige Discord en Conexiones. Si no lo ves, toca Todas las redes.',
      'En Discord, abre Ajustes del servidor y luego Integraciones.',
      'Elige Webhooks y toca Nuevo webhook. Selecciona el canal donde se publicarán los vídeos.',
      'Toca Copiar URL del webhook, vuelve a la app, pega el enlace y toca Conectar.',
    ],
    check: [
      'La app dice Canal conectado, y el canal de Mis canales lleva el nombre del webhook.',
    ],
    errors: [
      { problem: 'Este enlace de webhook no sirve', fix: 'Discord no reconoce este webhook. Vuelve a copiar el enlace en Ajustes del servidor: Integraciones, Webhooks. Empieza por https://discord.com/api/webhooks/' },
      { problem: 'Discord necesita un enlace de webhook nuevo', fix: 'El webhook se eliminó en Discord. Desconecta este canal y vuelve a conectar Discord con un enlace nuevo de los ajustes del servidor.' },
      { problem: 'El vídeo es demasiado grande para Discord.', fix: 'Un webhook admite archivos de hasta 20 MB. Si el vídeo pesa más, lo comprimimos nosotros siempre que dure hasta 3 minutos. Si dura más, comprímelo o recórtalo antes de añadirlo.' },
      { problem: 'El texto no cabe en un mensaje.', fix: 'Un mensaje de Discord lleva el título y la descripción juntos, hasta 2000 caracteres. Acorta el texto.' },
    ],
    disconnect: [
      'Abre el canal en la pestaña Canales y toca Desconectar el canal. El webhook en sí se queda en Discord: para cerrarlo del todo, elimínalo en Ajustes del servidor, Integraciones, Webhooks o en el propio canal: Editar canal, Integraciones, Webhooks.',
    ],
  },
  wordpress: {
    name: 'WordPress',
    summary: 'Publica vídeos como entradas en tu sitio de WordPress.com.',
    need: [
      'La app Auto Post Scheduler en tu móvil. WordPress se conecta solo en la app; el estudio web no lo tiene.',
      'Un sitio en WordPress.com en el que puedas publicar entradas y subir archivos. Un sitio privado no se puede conectar.',
      'Un plan de pago de WordPress.com que permita subir vídeos en ese sitio. Sin él, WordPress.com rechaza el vídeo y la entrada no se publica.',
    ],
    steps: [
      'En la app móvil abre la pestaña Canales y elige WordPress en Conexiones. Si no lo ves, toca Todas las redes.',
      'WordPress.com abre su página de inicio de sesión. Inicia sesión, elige el sitio en la pantalla de aprobación y aprueba el acceso.',
      'Vuelves a la app y el sitio aparece en tu lista.',
    ],
    check: [
      'La app dice Canal conectado, y el canal de Mis canales lleva el nombre del sitio.',
      'Cada inicio de sesión conecta un sitio. Para añadir otro, elige WordPress de nuevo y selecciona ese sitio.',
      'Una entrada publicada lleva el título, el vídeo y la descripción como texto.',
    ],
    errors: [
      { problem: 'Este plan de WordPress.com no admite vídeos', fix: 'Tu canal está bien. Cambia el sitio a un plan de WordPress.com que permita subir vídeos y toca Reintentar.' },
      { problem: 'No se encontró una cuenta compatible', fix: 'El sitio que elegiste es privado, o tu rol en él no puede publicar entradas o subir archivos. Elige un sitio donde puedas hacer ambas cosas y conecta de nuevo.' },
      { problem: 'El vídeo es más grande de lo que acepta WordPress', fix: 'Cada sitio anuncia su propio límite de subida, y comprobamos el archivo con él. Comprime el vídeo o elige otro.' },
    ],
    disconnect: [
      'Abre el sitio en la pestaña Canales y toca Desconectar el canal. Se quita de la app junto con sus vídeos y su calendario. Las entradas ya publicadas se quedan en el sitio.',
    ],
  },
  blogger: {
    name: 'Blogger',
    summary: 'Publica una entrada de texto por cada vídeo en tu blog de Blogger. El vídeo se muestra desde YouTube o con un enlace.',
    need: [
      'La app Auto Post Scheduler en tu móvil. Blogger se conecta solo en la app; el estudio web no lo tiene.',
      'Una cuenta de Google con al menos un blog en Blogger.',
      'Blogger no admite subir vídeos. La entrada inserta el reproductor de YouTube cuando el mismo vídeo sale en tu canal de YouTube a través de la app, o enlaza al vídeo en otra red. Si no hay ninguno de los dos, la entrada lleva un fotograma del vídeo.',
    ],
    steps: [
      'En la app móvil abre la pestaña Canales y elige Blogger en Conexiones. Si no lo ves, toca Todas las redes.',
      'Google abre su página de inicio de sesión. Elige la cuenta propietaria del blog y permite el acceso a tus blogs de Blogger. En la página de inicio de sesión de Google la app aparece como tubeforge.co: TubeForge es el servicio que está detrás de Auto Post Scheduler.',
      'Vuelves a la app. Un solo inicio de sesión conecta todos los blogs de la cuenta, cada uno como un canal propio.',
    ],
    check: [
      'La app dice cuántos canales se han conectado, y cada blog figura en Mis canales.',
      'Una entrada publicada lleva el título y la descripción como texto, los hashtags como etiquetas y el vídeo como reproductor de YouTube o enlace.',
    ],
    errors: [
      { problem: 'Esta cuenta de Google no tiene ningún blog', fix: 'Crea un blog en blogger.com o recupera el que eliminaste y vuelve a conectar Blogger.' },
      { problem: 'La entrada salió con una imagen y sin vídeo.', fix: 'El mismo vídeo no se publicó en YouTube ni en otra red, así que no había nada que insertar o enlazar. Programa el mismo archivo en YouTube más o menos a la misma hora: la entrada de Blogger lo espera hasta 2 horas.' },
      { problem: 'El canal se ha desconectado', fix: 'El acceso de Google a Blogger se retiró o ya no cubre tus blogs. Vuelve a conectar Blogger y permite el acceso.' },
    ],
    disconnect: [
      'Abre el blog en la pestaña Canales y toca Desconectar el canal. Cuando desconectas el último blog de la cuenta, también retiramos el acceso en Google. Además, puedes quitarlo tú mismo en tu cuenta de Google, en la sección de seguridad, apartado de aplicaciones de terceros con acceso a la cuenta (security.google.com/settings/security/permissions). En esa lista, busca la entrada cuyo detalle de acceso menciona Blogger.',
    ],
  },
  ghost: {
    name: 'Ghost',
    summary: 'Publica vídeos como entradas en tu sitio de Ghost.',
    need: [
      'La app Auto Post Scheduler en tu móvil. Ghost se conecta solo en la app; el estudio web no lo tiene.',
      'Un sitio de Ghost que se abra por https y acceso a su panel de administración.',
      'La clave Admin API de una integración propia en ese sitio. La Content API key no sirve.',
    ],
    steps: [
      'En la app móvil abre la pestaña Canales y elige Ghost en Conexiones. Si no lo ves, toca Todas las redes.',
      'Abre el panel de administración de Ghost: Settings y luego Integrations.',
      'Toca Add custom integration y ponle un nombre, por ejemplo, Auto Post Scheduler.',
      'Copia la API URL en el campo Dirección del sitio y la Admin API key en el campo de la clave, y toca Conectar.',
    ],
    check: [
      'La app dice Canal conectado, y el sitio figura en Mis canales.',
      'La entrada se publica al momento: el título, la descripción como texto y el vídeo, subido a tu sitio de Ghost.',
    ],
    errors: [
      { problem: 'No se encontró el sitio de Ghost', fix: 'Revisa la dirección del sitio. Puedes copiarla del campo API URL de la integración.' },
      { problem: 'Esta clave Admin API no funciona', fix: 'Vuelve a copiarla en Ghost: Settings, Integrations, tu integración, Admin API key. Tiene dos partes unidas por dos puntos.' },
      { problem: 'El sitio de Ghost no respondió', fix: 'Comprueba que el sitio se abre en el navegador y vuelve a intentarlo.' },
      { problem: 'El vídeo es más grande de lo que acepta tu sitio de Ghost', fix: 'El límite de subida depende del plan de tu sitio de Ghost. Comprime el vídeo o elige otro.' },
      { problem: 'Tu sitio de Ghost no aceptó el formato del vídeo', fix: 'Ghost admite MP4 y WebM. Guarda el vídeo en MP4 y súbelo de nuevo.' },
    ],
    disconnect: [
      'Abre el sitio en la pestaña Canales y toca Desconectar el canal. La integración sigue en tu sitio de Ghost hasta que la elimines en Settings, Integrations.',
    ],
  },
  misskey: {
    name: 'Misskey',
    summary: 'Publica vídeos como notas desde tu cuenta en cualquier servidor de Misskey.',
    need: [
      'La app Auto Post Scheduler en tu móvil. Misskey se conecta solo en la app; el estudio web no lo tiene.',
      'Una cuenta en un servidor de Misskey y la dirección de ese servidor. Aparece al final de tu usuario completo: @name@misskey.io.',
    ],
    steps: [
      'En la app móvil abre la pestaña Canales y elige Misskey en Conexiones. Si no lo ves, toca Todas las redes.',
      'Escribe el servidor de tu cuenta o elige uno en Servidores populares. Puedes pegar el enlace a tu perfil o tu usuario completo: la app toma la dirección de ahí.',
      'Toca Continuar. El inicio de sesión se abre en tu servidor: inicia sesión y permite publicar.',
      'Vuelves a la app y la cuenta aparece en tu lista.',
    ],
    check: [
      'La app dice Canal conectado, y la cuenta figura en Mis canales.',
      'Los límites de texto y de archivo son los que anuncia tu servidor. La app comprueba el vídeo con ellos cuando lo añades.',
    ],
    errors: [
      { problem: 'La dirección del servidor no parece correcta', fix: 'Escribe solo la dirección del servidor, por ejemplo misskey.io.' },
      { problem: 'No hay ningún servidor en esta dirección', fix: 'Revisa la dirección: ese servidor no existe o ahora no responde.' },
      { problem: 'Este servidor no se puede conectar', fix: 'En esta dirección funciona otra red o una versión demasiado antigua. Revisa la dirección o elige un servidor de las sugerencias.' },
      { problem: 'El vídeo es más grande de lo que acepta Misskey', fix: 'El límite lo fijan tu servidor y tu rol en él. Comprime el vídeo o elige otro.' },
      { problem: 'El texto no cabe en una nota.', fix: 'Cada servidor fija la longitud de sus notas, y se aplican 3000 caracteres cuando no la indica. Acorta el título y la descripción.' },
    ],
    disconnect: [
      'Abre la cuenta en la pestaña Canales y toca Desconectar el canal. El acceso de Misskey no caduca por sí solo: también puedes revocarlo en los ajustes de Misskey.',
    ],
  },
  pixelfed: {
    name: 'Pixelfed',
    summary: 'Publica vídeos desde tu cuenta en cualquier servidor de Pixelfed.',
    need: [
      'La app Auto Post Scheduler en tu móvil. Pixelfed se conecta solo en la app; el estudio web no lo tiene.',
      'Una cuenta en un servidor de Pixelfed y la dirección de ese servidor. Aparece al final de tu usuario completo: @name@pixelfed.social.',
    ],
    steps: [
      'En la app móvil abre la pestaña Canales y elige Pixelfed en Conexiones. Si no lo ves, toca Todas las redes.',
      'Escribe el servidor de tu cuenta o elige uno en Servidores populares. Puedes pegar el enlace a tu perfil o tu usuario completo: la app toma la dirección de ahí.',
      'Toca Continuar. El inicio de sesión se abre en tu servidor: inicia sesión y permite publicar.',
      'Vuelves a la app y la cuenta aparece en tu lista.',
    ],
    check: [
      'La app dice Canal conectado, y la cuenta figura en Mis canales.',
      'Los límites de texto y de archivo son los que anuncia tu servidor. La app comprueba el vídeo con ellos cuando lo añades.',
    ],
    errors: [
      { problem: 'La dirección del servidor no parece correcta', fix: 'Escribe solo la dirección del servidor, por ejemplo pixelfed.social.' },
      { problem: 'No hay ningún servidor en esta dirección', fix: 'Revisa la dirección: ese servidor no existe o ahora no responde.' },
      { problem: 'Este servidor no se puede conectar', fix: 'En esta dirección funciona otra red o una versión demasiado antigua. Revisa la dirección o elige un servidor de las sugerencias.' },
      { problem: 'El vídeo es más grande de lo que acepta Pixelfed', fix: 'El límite lo fija tu servidor. Comprime el vídeo o elige otro.' },
      { problem: 'El texto no cabe en una publicación.', fix: 'Cada servidor fija la longitud del texto, y se aplican 2000 caracteres cuando no la indica. Acorta el título y la descripción.' },
    ],
    disconnect: [
      'Abre la cuenta en la pestaña Canales y toca Desconectar el canal. Se quita de la app junto con sus vídeos y su calendario. Lo que ya está publicado se queda en tu servidor.',
    ],
  },
  viber: {
    name: 'Viber',
    summary: 'Publica vídeos en tu canal de Viber.',
    need: [
      'La app Auto Post Scheduler en tu móvil. Viber se conecta solo en la app; el estudio web no lo tiene.',
      'Un canal de Viber y su token. Solo el superadministrador del canal ve Herramientas para desarrolladores y puede copiar el token.',
      'Vídeos en MP4, de hasta 50 MB y 3 minutos. Viber no admite nada más pesado ni más largo.',
    ],
    steps: [
      'En la app móvil abre la pestaña Canales y elige Viber en Conexiones. Si no lo ves, toca Todas las redes.',
      'Abre tu canal en Viber y toca su nombre.',
      'Elige Herramientas para desarrolladores y toca Copiar token.',
      'Vuelve a la app, pega el token y toca Conectar.',
    ],
    check: [
      'La app dice Canal conectado, y el canal figura en Mis canales.',
      'La publicación llega en dos mensajes: primero el vídeo y después el título y la descripción como texto, hasta 7000 caracteres.',
    ],
    errors: [
      { problem: 'Este token de Viber no funciona', fix: 'Vuelve a copiarlo en Viber: información del canal, Herramientas para desarrolladores, Copiar token.' },
      { problem: 'El token debe venir del superadministrador del canal', fix: 'Solo el superadministrador puede copiar el token. Pídele que te lo envíe o abre Viber con su cuenta.' },
      { problem: 'Este canal de Viber está bloqueado', fix: 'Viber ha restringido este canal. Revísalo en la app de Viber.' },
      { problem: 'El vídeo es más grande de lo que acepta Viber', fix: 'Viber admite vídeos MP4 (H.264) de hasta 50 MB y 3 minutos. Comprime o recorta el vídeo.' },
      { problem: 'Vuelve a conectar Viber', fix: 'El token dejó de funcionar. Abre Canales, elige Viber y pega un token nuevo. Los vídeos del canal se conservan.' },
    ],
    disconnect: [
      'Abre el canal en la pestaña Canales y toca Desconectar el canal. Se quita de la app junto con sus vídeos y su calendario. Lo que ya está publicado se queda en Viber.',
    ],
  },
  line: {
    name: 'LINE',
    summary: 'Envía vídeos a los amigos de tu cuenta oficial de LINE.',
    need: [
      'La app Auto Post Scheduler en tu móvil. LINE se conecta solo en la app; el estudio web no lo tiene.',
      'Una cuenta oficial de LINE con Messaging API. Si no hay canal de Messaging API, actívalo en LINE Official Account Manager: Settings, Messaging API.',
      'Cada publicación es una difusión: llega a todos los amigos de la cuenta, y cada amigo al que llega consume la cuota mensual de mensajes de la cuenta.',
    ],
    steps: [
      'En la app móvil abre la pestaña Canales y elige LINE en Conexiones. Si no lo ves, toca Todas las redes.',
      'Abre LINE Developers e inicia sesión con tu cuenta de LINE.',
      'Elige el proveedor y el canal de Messaging API de tu cuenta oficial.',
      'En la pestaña Messaging API, busca Channel access token (long-lived), toca Issue y copia el token.',
      'Vuelve a la app, pega el token y toca Conectar.',
    ],
    check: [
      'La app dice Canal conectado, y el canal de Mis canales lleva el nombre de tu cuenta oficial.',
      'Los amigos reciben el vídeo y después el título y la descripción como texto, hasta 5000 caracteres.',
    ],
    errors: [
      { problem: 'Este token de LINE no funciona', fix: 'Emite un nuevo token de canal de larga duración en LINE Developers: Messaging API, Channel access token, Issue.' },
      { problem: 'Se acabaron tus mensajes de LINE de este mes', fix: 'Tu canal está bien. El límite de mensajes de tu cuenta oficial se renueva a principios de mes, o puedes ampliarlo con un plan de LINE. Después toca Reintentar.' },
      { problem: 'El vídeo es más grande de lo que acepta LINE', fix: 'LINE admite vídeos MP4 de hasta 200 MB. Comprime el vídeo o elige otro.' },
      { problem: 'Vuelve a conectar LINE', fix: 'El token se volvió a emitir o se revocó. Abre Canales, elige LINE y pega un token nuevo. Los vídeos del canal se conservan.' },
    ],
    disconnect: [
      'Abre la cuenta en la pestaña Canales y toca Desconectar el canal. El token en sí sigue siendo válido en LINE: para que deje de funcionar, vuelve a emitirlo en LINE Developers.',
    ],
  },
  vk: {
    name: 'VK',
    summary: 'Publica vídeos con título y descripción en la sección de vídeos de tu perfil de VK.',
    need: [
      'La app Auto Post Scheduler en tu móvil. VK se conecta solo en la app; el estudio web no lo tiene.',
      'Una cuenta de VK ID, la que usas para entrar en VK. Los vídeos van a tu perfil personal; las comunidades no se pueden conectar.',
      'Un vídeo en MP4, MOV, M4V o WebM.',
    ],
    steps: [
      'En la app móvil abre la pestaña Canales y elige VK en Conexiones. Si no lo ves, toca Todas las redes.',
      'VK ID abre su página de inicio de sesión. Inicia sesión si te lo pide y permite el acceso a tu perfil y a tus vídeos. Recibimos tu ID de usuario, tu nombre y apellido, tu foto y el identificador de dispositivo que VK ID asigna al iniciar sesión.',
      'Vuelves a la app y el perfil aparece en tu lista con tu nombre.',
    ],
    check: [
      'La app dice Canal conectado, y el canal de Mis canales lleva tu nombre y apellido de VK.',
      'El vídeo publicado aparece en los vídeos de tu perfil y lo puede ver cualquiera. No se crea una publicación aparte en tu muro.',
    ],
    errors: [
      { problem: 'Conexión cancelada', fix: 'La ventana de VK ID se cerró antes de permitir el acceso. Elige VK de nuevo y termina de iniciar sesión.' },
      { problem: 'No se ha concedido permiso para publicar', fix: 'VK ID dio acceso sin el permiso para vídeos. Vuelve a conectar y permite el acceso a tus vídeos.' },
      { problem: 'El canal se ha desconectado', fix: 'VK ya no acepta nuestro acceso, por ejemplo porque quitaste la app en VK ID. Vuelve a conectar el canal y el vídeo se publicará en el próximo horario libre.' },
      { problem: 'La descripción supera los 5000 caracteres', fix: 'VK permite hasta 5000 caracteres en la descripción de un vídeo. Acórtala.' },
      { problem: 'La plataforma ha rechazado el vídeo', fix: 'VK no aceptó el archivo. Comprueba la duración, el formato y las normas de VK, y elige otro vídeo.' },
    ],
    disconnect: [
      'Abre el perfil en la pestaña Canales y toca Desconectar el canal. Se quita de la app junto con sus vídeos y su calendario, y nuestro acceso se retira también en VK ID. Lo que ya está publicado se queda en VK.',
    ],
  },
  ok: {
    name: 'OK',
    summary: 'Publica vídeos con título y descripción en la sección Vídeos de tu perfil de OK.',
    need: [
      'La app Auto Post Scheduler en tu móvil. OK se conecta solo en la app; el estudio web no lo tiene.',
      'Una cuenta de OK. Los vídeos van a tu propio perfil; los grupos no se pueden conectar.',
      'Un archivo de vídeo de hasta 1 GB.',
    ],
    steps: [
      'En la app móvil abre la pestaña Canales y elige OK en Conexiones. Si no lo ves, toca Todas las redes.',
      'OK abre su página de inicio de sesión. Inicia sesión si te lo pide y permite el acceso a tu perfil, el acceso prolongado y la subida de vídeos. Recibimos tu ID de usuario de OK, tu nombre y tu foto de perfil.',
      'Vuelves a la app y el perfil aparece en tu lista con tu nombre.',
    ],
    check: [
      'La app dice Canal conectado, y el canal de Mis canales lleva tu nombre de OK.',
      'El vídeo publicado aparece en la sección Vídeos de tu perfil con su título y su descripción, y lo puede ver cualquiera.',
    ],
    errors: [
      { problem: 'Conexión cancelada', fix: 'La ventana de OK se cerró antes de permitir el acceso. Elige OK de nuevo y termina de iniciar sesión.' },
      { problem: 'No se ha concedido permiso para publicar', fix: 'OK dio acceso sin el permiso para subir vídeos. Vuelve a conectar y permite el acceso a tus vídeos. Si vuelve a pasar, puede que OK aún no haya abierto la subida de vídeos a nuestra app.' },
      { problem: 'El canal se ha desconectado', fix: 'OK ya no acepta nuestro acceso: se retiró en ok.ru/settings/oauth, se cambió la contraseña de OK o el canal no se usó durante 30 días. Vuelve a conectar el canal y el vídeo se publicará en el próximo horario libre.' },
      { problem: 'La descripción supera los 5000 caracteres', fix: 'En OK la descripción de un vídeo puede tener hasta 5000 caracteres. Acórtala.' },
      { problem: 'El vídeo es más grande de lo que acepta OK', fix: 'OK acepta archivos de hasta 1 GB. Comprime el vídeo o elige otro.' },
      { problem: 'OK rechazó el texto.', fix: 'El filtro de OK no aceptó el título o la descripción. Cambia el texto e inténtalo de nuevo.' },
      { problem: 'OK te pide que confirmes tu cuenta.', fix: 'OK no acepta subidas hasta que confirmes tu cuenta allí. Abre OK, sigue sus indicaciones y luego toca Reintentar en la publicación.' },
    ],
    disconnect: [
      'Abre el perfil en la pestaña Canales y toca Desconectar el canal. Se quita de la app junto con sus vídeos y su calendario. Lo que ya está publicado se queda en OK. Para retirar nuestro acceso también en OK, quita la app en ok.ru/settings/oauth.',
    ],
  },
};
