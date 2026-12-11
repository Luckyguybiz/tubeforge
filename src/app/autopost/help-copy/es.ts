import type { HelpCopy } from './en-ru';
import { esAppGuides } from './app-networks/es';

export const es: HelpCopy = {
  title: 'Centro de ayuda',
  lead: 'Cómo conectar cada red a Auto Post Scheduler, qué necesitas antes de empezar y qué hacer si algo sale mal.',
  metaDescription: 'Guías paso a paso para conectar YouTube, Instagram, TikTok, páginas de Facebook, Telegram, X, LinkedIn y otras redes a Auto Post Scheduler.',
  labels: {
    need: 'Qué necesitas', steps: 'Cómo conectar', check: 'Comprueba que funcionó', errors: 'Si algo sale mal',
    disconnect: 'Desconectar', openStudio: 'Abrir el estudio', allGuides: 'Todas las guías', general: 'Antes de empezar',
    getApp: 'Descargar la app', appClosed: '{name} no admite conexiones nuevas en este momento. Esta guía servirá cuando vuelva a abrirse.',
    appTesters: 'En la app móvil, {name} está abierto por ahora solo para usuarios de prueba.',
    support: '¿Sigues atascado?', supportLead: 'Escribe a support@tubeforge.co o usa el formulario de soporte. Indícanos la red y el mensaje exacto que viste.',
  },
  general: [
    'Las cuentas se conectan en el estudio: Canales y luego la red que quieras. La red abre su propia ventana de inicio de sesión y se conecta la cuenta con la que hayas iniciado sesión allí. Si gestionas varias cuentas, comprueba cuál está activa antes de continuar.',
    'Algunas redes se conectan en la app móvil. Telegram se conecta tanto en el estudio como en la app. X, Tumblr, Discord, WordPress, Blogger, Ghost, Misskey, Pixelfed, Viber, LINE, VK y OK se conectan solo en la app: abre allí la pestaña Canales y elige la red. Su guía lo indica al principio.',
    'El plan gratuito incluye 3 canales conectados. Cuando se llena, el estudio dice: Tu plan no tiene espacio para otro canal. Desconecta un canal o elige un plan mayor en Planes.',
    'Los vídeos pueden ser MP4, MOV o WebM, de hasta 2 GB. Después, cada red aplica sus propios límites, que figuran en su guía.',
    'La hora programada debe estar al menos a 15 minutos de distancia. Próximo horario libre usa el calendario del canal que defines con Editar calendario.',
    'Solo publicamos lo que programas tú. Al desconectar un canal retiramos nuestro acceso y quitamos del estudio sus vídeos programados. Lo que ya está publicado se queda en la red.',
  ],
  networks: {
    youtube: {
      name: 'YouTube',
      summary: 'Sube vídeos y Shorts a un canal de YouTube que es tuyo o que gestionas.',
      need: [
        'Una cuenta de Google con un canal de YouTube. No se puede conectar una cuenta de Google sin canal.',
        'Acceso de propietario o administrador al canal si pertenece a una cuenta de marca.',
      ],
      steps: [
        'En el estudio abre Canales y elige YouTube (o Añadir otro si ya tienes uno).',
        'Inicia sesión con Google y elige el canal que quieres usar. En las pantallas de Google la app aparece como TubeForge, el servicio que está detrás de Auto Post Scheduler.',
        'Permite los dos accesos que se piden: gestionar tus vídeos de YouTube y ver tu cuenta de YouTube. Sin ellos no podemos subir vídeos ni mostrar el canal.',
        'Volverás al estudio y el canal aparecerá en Mis canales con el estado Conectado.',
      ],
      check: [
        'El nombre y la imagen del canal en Mis canales coinciden con tu canal de YouTube.',
        'Añadir vídeo abre el editor con este canal seleccionado.',
      ],
      errors: [
        { problem: 'Vuelve a conectar YouTube y permite que se suban vídeos.', fix: 'En la pantalla de Google no se marcó el permiso de subida. Conecta de nuevo y deja las dos casillas marcadas.' },
        { problem: 'Vuelve a conectar YouTube y permite el acceso a los datos de tu canal.', fix: 'No se concedió el permiso de lectura. Conecta de nuevo y permítelo.' },
        { problem: 'No se encontró un canal compatible en la cuenta seleccionada.', fix: 'La cuenta de Google no tiene un canal de YouTube. Crea uno en youtube.com o inicia sesión con la cuenta de Google propietaria del canal.' },
        { problem: 'El canal ya está vinculado a otro perfil de TubeForge.', fix: 'Un canal solo puede estar vinculado a un perfil. Inicia sesión en ese perfil y desconecta primero el canal allí.' },
        { problem: 'Un vídeo pasó al siguiente horario por el límite diario.', fix: 'YouTube limita cuántas subidas pueden hacer las aplicaciones al día. El estudio conserva el vídeo y lo publica en el siguiente horario libre.' },
      ],
      disconnect: [
        'Canales, Desconectar junto al canal. También puedes quitar el acceso en tu cuenta de Google, en la sección de seguridad, apartado de aplicaciones de terceros con acceso a la cuenta (security.google.com/settings/security/permissions), donde la app figura como TubeForge.',
      ],
    },
    instagram: {
      name: 'Instagram',
      summary: 'Publica reels en una cuenta profesional de Instagram.',
      need: [
        'Una cuenta profesional de Instagram: de empresa o de creador. Las cuentas personales no pueden publicar mediante aplicaciones. Puedes cambiar gratis desde la app de Instagram: Configuración, Tipo de cuenta y herramientas, Cambiar a cuenta profesional.',
      ],
      steps: [
        'En el estudio abre Canales y elige Instagram.',
        'Inicia sesión en Instagram en la ventana que se abre y permite el acceso solicitado.',
        'Volverás al estudio y la cuenta aparecerá en Mis canales.',
      ],
      check: [
        'El nombre de la cuenta en Mis canales coincide con tu usuario de Instagram.',
        'Añadir vídeo abre el editor con esta cuenta seleccionada.',
      ],
      errors: [
        { problem: 'Conecta una cuenta profesional de Instagram para publicar reels.', fix: 'La cuenta es personal. Cámbiala a cuenta de empresa o de creador en la app de Instagram y conecta de nuevo.' },
        { problem: 'Vuelve a conectar la plataforma, selecciona la cuenta que quieres usar y concede los permisos solicitados.', fix: 'En la pantalla de Instagram se desactivaron algunos permisos. Conecta de nuevo y déjalos activados.' },
        { problem: 'Se conectó otra cuenta.', fix: 'Instagram conecta la cuenta con la que has iniciado sesión en este navegador. Desconéctala, cambia de cuenta en instagram.com y conecta de nuevo.' },
      ],
      disconnect: [
        'Canales, Desconectar junto a la cuenta. También puedes quitar la aplicación desde Instagram, en Configuración, en el apartado de aplicaciones y sitios web.',
      ],
    },
    tiktok: {
      name: 'TikTok',
      summary: 'Publica vídeos en tu perfil de TikTok con las opciones que TikTok exige.',
      need: [
        'Una cuenta de TikTok en la que puedas iniciar sesión en este navegador.',
      ],
      steps: [
        'En el estudio abre Canales y elige TikTok.',
        'Inicia sesión en TikTok y permite el acceso solicitado.',
        'Volverás al estudio y el perfil aparecerá en Mis canales.',
      ],
      check: [
        'Al añadir un vídeo, el editor muestra tu nombre de usuario de TikTok y la duración máxima que TikTok permite a tu cuenta.',
      ],
      errors: [
        { problem: 'El vídeo es más largo de lo que permite TikTok.', fix: 'El editor muestra el límite que TikTok da a tu cuenta. Recorta el vídeo o elige otro.' },
        { problem: 'La publicación no aparece de inmediato.', fix: 'TikTok tarda unos minutos en procesar cada vídeo antes de que aparezca en tu perfil.' },
        { problem: 'Quién puede ver la publicación, comentarios, dúos y declaración de contenido de marca.', fix: 'TikTok obliga a elegirlos en cada publicación. El editor te los pide antes de publicar.' },
      ],
      disconnect: [
        'Canales, Desconectar junto al perfil. También puedes quitar el acceso en TikTok, en los ajustes de privacidad y seguridad, en la gestión de permisos de aplicaciones.',
      ],
    },
    facebook: {
      name: 'Páginas de Facebook',
      summary: 'Publica reels en las páginas de Facebook que administras.',
      need: [
        'Una página de Facebook sobre la que tengas control total (acceso de Facebook con permiso para crear contenido). No se pueden conectar perfiles personales, solo páginas.',
      ],
      steps: [
        'En el estudio abre Canales y pulsa Continue with Facebook.',
        'Facebook te pregunta qué páginas compartir. Elige la opción de aceptar solo las páginas actuales y marca las que quieras, o permite todas las páginas.',
        'Revisa la solicitud de acceso: crear y administrar contenido en tu página, leer el contenido publicado en la página y mostrar la lista de páginas que administras. Pulsa Guardar.',
        'Volverás al estudio y cada página elegida aparecerá en Mis canales.',
      ],
      check: [
        'Todas las páginas que elegiste están en Mis canales con su nombre y su imagen.',
        'Antes de programar, el editor te pide confirmar que el reel será público en la página seleccionada.',
      ],
      errors: [
        { problem: 'No se encontró ninguna página de Facebook. Vuelve a conectar y selecciona al menos una página que administres.', fix: 'No se marcó ninguna página en la pantalla de Facebook, o todavía no administras ninguna. Crea una página o conecta de nuevo y márcala.' },
        { problem: 'Falta una página después de conectar.', fix: 'Conecta de nuevo, pulsa Editar configuración en la pantalla de Facebook y marca esa página.' },
        { problem: 'La publicación dejó de funcionar.', fix: 'Tu rol en la página cambió o se quitó el acceso en Facebook. Vuelve a conectar la página desde Canales.' },
      ],
      disconnect: [
        'Canales, Desconectar junto a la página. También puedes quitar Auto Post Scheduler en Facebook, en Configuración y privacidad, Configuración, Integraciones comerciales.',
      ],
    },
    bluesky: {
      name: 'Bluesky',
      summary: 'Publica vídeos en tu cuenta de Bluesky.',
      need: [
        'Una cuenta de Bluesky. Las cuentas de otros servidores también sirven: necesitas tu usuario completo, por ejemplo name.example.com.',
        'Las normas de Bluesky piden indicar con claridad cuándo una publicación es pagada, patrocinada o promocional, por ejemplo en el texto.',
      ],
      steps: [
        'En el estudio abre Canales y elige Bluesky. Si tu cuenta está en otro servidor, abre ¿Cuenta de Bluesky en otro servidor? e introduce tu usuario.',
        'Inicia sesión en tu servidor de Bluesky y permite el acceso.',
        'Volverás al estudio y la cuenta aparecerá en Mis canales.',
      ],
      check: [
        'El usuario que aparece en Mis canales es el tuyo.',
      ],
      errors: [
        { problem: 'No se encontró ninguna cuenta de Bluesky con ese usuario. Revísalo, por ejemplo name.bsky.social.', fix: 'Comprueba que el usuario esté bien escrito, por ejemplo name.bsky.social, e inténtalo de nuevo.' },
        { problem: 'Iniciaste sesión en otra cuenta de Bluesky, no en la indicada. Vuelve a conectar e inicia sesión en esa cuenta.', fix: 'El servidor te inició sesión en una cuenta distinta del usuario que escribiste. Cierra sesión allí o escribe el usuario de la cuenta que usaste.' },
        { problem: 'Bluesky acepta vídeos de hasta 300 MB y 10 minutos.', fix: 'El vídeo supera ese límite. Recórtalo o comprímelo y vuelve a subirlo.' },
      ],
      disconnect: [
        'Canales, Desconectar junto a la cuenta. Así también termina nuestra sesión en tu servidor de Bluesky.',
      ],
    },
    threads: {
      name: 'Threads',
      summary: 'Publica vídeos con texto en tu perfil de Threads.',
      need: [
        'Un perfil de Threads. Se crea en la app de Threads con tu cuenta de Instagram.',
      ],
      steps: [
        'En el estudio abre Canales y elige Threads.',
        'Inicia sesión en Threads en la ventana que se abre y permite el acceso a tu perfil y a la publicación.',
        'Volverás al estudio y el perfil aparecerá en Mis canales como @usuario con su imagen.',
      ],
      check: [
        'El @usuario en Mis canales es el tuyo.',
        'Al añadir un vídeo, el editor cuenta el texto hasta 500 caracteres y te pide confirmar que el post será público.',
        'Después de publicar, en Historial aparece un enlace al post en Threads.',
      ],
      errors: [
        { problem: 'Vuelve a conectar', fix: 'Threads ya no acepta nuestro acceso: caducó o la app se eliminó en los ajustes de Threads. Pulsa Volver a conectar junto al perfil e inicia sesión de nuevo.' },
        { problem: 'Threads acepta vídeos MP4 y MOV de hasta 1 GB y 5 minutos.', fix: 'Recorta o comprime el vídeo, o expórtalo en MP4, y vuelve a elegirlo.' },
        { problem: 'El texto supera los 500 caracteres.', fix: 'Threads permite 500 caracteres por post y el contador bajo el texto muestra cuántos quedan. Acorta el título y la descripción.' },
      ],
      disconnect: [
        'Canales, Desconectar junto al perfil. También puedes quitar la app en Threads: Configuración, Cuenta, Permisos de sitios web.',
      ],
    },
    linkedin: {
      name: 'LinkedIn',
      summary: 'Publica vídeos con texto en tu perfil personal de LinkedIn.',
      need: [
        'Un perfil personal de LinkedIn. Las páginas de empresa todavía no se pueden conectar.',
      ],
      steps: [
        'En el estudio abre Canales y elige LinkedIn.',
        'Inicia sesión en LinkedIn en la ventana que se abre y permite el acceso a tu nombre y foto y la publicación en tu nombre.',
        'Volverás al estudio y el perfil aparecerá en Mis canales con tu nombre y foto.',
      ],
      check: [
        'El nombre en Mis canales es el tuyo.',
        'Al añadir un vídeo, el editor cuenta el texto hasta 3000 caracteres y te pide confirmar que el post será público en tu perfil.',
        'Después de publicar, en Historial aparece un enlace al post en LinkedIn.',
      ],
      errors: [
        { problem: 'Vuelve a conectar', fix: 'El acceso de LinkedIn dura 60 días y luego caduca. También se corta si quitas la app en los ajustes de LinkedIn. Pulsa Volver a conectar junto al perfil e inicia sesión de nuevo.' },
        { problem: 'LinkedIn acepta vídeos MP4 de 75 KB a 500 MB y de 3 segundos a 30 minutos.', fix: 'Exporta el vídeo en MP4, recórtalo o comprímelo hasta esos límites y vuelve a elegirlo.' },
        { problem: 'El texto supera los 3000 caracteres.', fix: 'LinkedIn permite 3000 caracteres por post y el contador bajo el texto muestra cuántos quedan. Acorta el título y la descripción.' },
      ],
      disconnect: [
        'Canales, Desconectar junto al perfil. También puedes quitar la app en LinkedIn, en la página de servicios permitidos: linkedin.com/psettings/permitted-services.',
      ],
    },
    pinterest: {
      name: 'Pinterest',
      summary: 'Publica vídeos como pines en un tablero público de tu cuenta de empresa de Pinterest.',
      need: [
        'Una cuenta de empresa de Pinterest. Pinterest no abre los tableros de las cuentas personales a apps como la nuestra, así que conecta una cuenta de empresa. Es gratis y puedes cambiar a ella en la configuración de Pinterest.',
        'Al menos un tablero público. El pin con el vídeo se publica en el tablero que eliges para cada vídeo, y la lista solo muestra tableros públicos.',
        'Pinterest se conecta en el estudio web y en la app móvil. Esta guía sigue el estudio, donde eliges el tablero para cada vídeo.',
      ],
      steps: [
        'En el estudio abre Canales y elige Pinterest.',
        'Inicia sesión en Pinterest en la ventana que se abre y permite el acceso. Recibimos el ID de tu cuenta, tu nombre de usuario y tu foto de perfil, y leemos tus tableros para que elijas uno para cada vídeo.',
        'Vuelves al estudio y el perfil aparece en Mis canales.',
      ],
      check: [
        'El perfil de Mis canales es el mismo con el que iniciaste sesión en Pinterest.',
        'Al añadir un vídeo, el formulario muestra tus tableros públicos. Elige uno y confirma que se publicará en él un pin con este vídeo.',
        'Después de publicar, en Historial aparece un enlace al pin.',
      ],
      errors: [
        { problem: 'Tu perfil de Pinterest no tiene ningún tablero público. Crea uno en Pinterest y vuelve a conectar.', fix: 'Los pines solo se publican en tableros públicos; los secretos no sirven. Crea un tablero público o haz público uno que ya tengas en Pinterest y vuelve a elegir Pinterest en Canales.' },
        { problem: 'El canal no se ha conectado. Comprueba los permisos de la cuenta e inténtalo de nuevo.', fix: 'Una causa conocida: la cuenta de Pinterest es personal. Cámbiala a cuenta de empresa en la configuración de Pinterest y conecta de nuevo. Comprueba también que permitiste el acceso en la ventana de Pinterest.' },
        { problem: 'Pinterest acepta vídeos MP4 y MOV de 4 segundos a 15 minutos.', fix: 'El formulario no deja pasar otro archivo. Exporta el vídeo en MP4, recórtalo hasta esos límites y vuelve a elegirlo.' },
        { problem: 'Acorta la descripción para esta plataforma.', fix: 'Pinterest permite 500 caracteres en la descripción y 100 en el título, contados por separado. El contador bajo el texto muestra cuántos quedan.' },
        { problem: 'Vuelve a conectar el perfil de Pinterest.', fix: 'El estudio no pudo cargar tus tableros con el acceso actual, por ejemplo porque quitaste la app en la configuración de Pinterest. Pulsa Volver a conectar junto al perfil en Mis canales e inicia sesión de nuevo.' },
      ],
      disconnect: [
        'Canales, Desconectar junto al perfil. El estudio borra su acceso al perfil y los vídeos programados para él. Los pines ya publicados se quedan en Pinterest.',
        'Pinterest puede seguir mostrando la app en tu cuenta. Para quitarla también allí, abre la configuración de Pinterest y la sección Seguridad, donde aparecen las apps conectadas.',
      ],
    },
    mastodon: {
      name: 'Mastodon',
      summary: 'Programa vídeos con texto en tu cuenta de mastodon.social.',
      need: [
        'Una cuenta en mastodon.social. El estudio no conecta cuentas de otros servidores de Mastodon.',
        'Un vídeo en MP4, MOV o WebM de hasta 2 GB. mastodon.social tiene además sus propios límites de tamaño y formato de vídeo.',
        'La app móvil también conecta cuentas de otros servidores de Mastodon y publica cada vídeo de la app como Público. Sigue las normas del servidor en el que está tu cuenta.',
        'Sigue las normas del servidor mastodon.social, indica qué contenido multimedia está generado con IA y cita a los autores del contenido de otras personas.',
      ],
      steps: [
        'En el estudio abre Canales y pulsa Conectar en la sección Mastodon.',
        'Inicia sesión en mastodon.social y permite el acceso a tu perfil, a la subida de archivos multimedia y a la publicación.',
        'Volverás al estudio y la cuenta aparecerá en la sección Mastodon con su nombre, por ejemplo @nombre@mastodon.social.',
        'Para publicar, abre Programar vídeo debajo de la cuenta. Elige el vídeo, escribe el texto (hasta 500 caracteres) y la descripción del vídeo (hasta 1500 caracteres), indica una hora con al menos 5 minutos de margen y elige la audiencia: Seguidores, Sin listar o Público. Al principio está seleccionada la opción Seguidores.',
        'Pulsa Preparar vídeo y espera a que termine la subida. Después pulsa Confirmar programación. Tienes 30 minutos entre un paso y otro.',
      ],
      check: [
        'En la sección Mastodon hay una línea con el nombre de la cuenta, por ejemplo @nombre@mastodon.social. El estudio pide el nombre a mastodon.social cada vez que abres Canales. Si no llega respuesta, la línea muestra mastodon.social · # y el número de la cuenta.',
        'Después de Confirmar programación, el estudio muestra Programado con la fecha y el número de la publicación programada.',
        'La programación la guarda el propio mastodon.social, por eso el vídeo no aparece en el calendario ni en Historial del estudio. Para anularla, pulsa Cancelar vídeo programado. Para programar otro vídeo, pulsa Volver a empezar: los vídeos que siguen en espera pasan a la lista Programado, debajo del formulario, y siguen ahí después de recargar la página. La lista se guarda en este navegador, así que un vídeo programado desde otro dispositivo se cancela en el propio mastodon.social.',
      ],
      errors: [
        { problem: 'El canal ya está vinculado a otro perfil de TubeForge.', fix: 'Esta cuenta de mastodon.social está conectada en otro perfil de TubeForge. Desconéctala allí y después conéctala aquí.' },
        { problem: 'Elige un vídeo y una hora con al menos cinco minutos de margen.', fix: 'El estudio acepta archivos MP4, MOV y WebM de hasta 2 GB y una hora con al menos 5 minutos de margen. El mismo mensaje aparece si han pasado más de 30 minutos desde Preparar vídeo o si faltan menos de 5 minutos para la hora elegida: prepara el vídeo otra vez y, si hace falta, indica una hora posterior.' },
        { problem: 'Procesando. Vuelve a comprobar para terminar.', fix: 'mastodon.social todavía está procesando el vídeo. Espera un poco y pulsa Confirmar programación de nuevo.' },
        { problem: 'No se pudo confirmar. Inténtalo de nuevo.', fix: 'mastodon.social no confirmó el paso. Rechaza los vídeos que superan sus límites de tamaño y formato, y cualquier paso si has revocado el acceso de la app en tu cuenta de Mastodon. Inténtalo de nuevo. Si el mensaje se repite, comprime el vídeo o vuelve a conectar la cuenta con Añadir otro. Además, el estudio acepta como máximo 10 vídeos para preparar en 10 minutos.' },
        { problem: 'Cancelación sin confirmar. Revisa la programación en Mastodon.', fix: 'mastodon.social no confirmó que la publicación saliera de su programación, así que el vídeo todavía puede publicarse. Pulsa Cancelar vídeo programado otra vez.' },
        { problem: 'No se pudo confirmar la desconexión. Actualiza la página e inténtalo de nuevo.', fix: 'El estudio quita la cuenta solo cuando mastodon.social confirma que nuestro acceso ha terminado. Esta vez no llegó la confirmación, por eso la cuenta sigue en la lista. Recarga la página y pulsa Desconectar otra vez.' },
      ],
      disconnect: [
        'Canales, Desconectar junto a la cuenta en la sección Mastodon. El estudio primero cierra su acceso en mastodon.social y solo después quita la cuenta de la lista.',
        'Desconectar no cancela los vídeos ya programados. Si un vídeo no debe publicarse, cancélalo antes de desconectar.',
      ],
    },
    vimeo: {
      name: 'Vimeo',
      summary: 'Sube un vídeo a tu cuenta de Vimeo directamente desde el estudio y elige quién puede verlo.',
      need: [
        'Una cuenta de Vimeo. Las subidas consumen su espacio y su cuota semanal de subidas, y tu plan de Vimeo fija ambos límites.',
        'Un vídeo MP4, MOV o M4V de hasta 2 GB.',
        'Vimeo funciona solo en el estudio web, y el vídeo sale en cuanto lo publicas: el estudio no programa subidas a Vimeo.',
      ],
      steps: [
        'En el estudio abre Canales y baja hasta el bloque de Vimeo, debajo de las redes. Pulsa Conectar.',
        'Inicia sesión en Vimeo en la ventana que se abre y permite el acceso. Recibimos el ID de tu cuenta, tu nombre y un token de acceso para las subidas.',
        'Vuelves al estudio y la cuenta aparece en el bloque de Vimeo con su número, por ejemplo Vimeo · #12345.',
      ],
      check: [
        'Debajo de la cuenta abre Publicar un vídeo, elige el archivo, escribe un título de hasta 128 caracteres y, si quieres, una descripción de hasta 5000.',
        'En Quién puede verlo elige Todos, Con el enlace o Solo yo, pulsa Preparar vídeo, repasa el resumen que muestra el estudio y pulsa Publicar en Vimeo.',
        'El estudio confirma que el vídeo se subió y muestra Abrir en Vimeo. El enlace funciona cuando Vimeo termina de procesarlo, normalmente en unos minutos.',
      ],
      errors: [
        { problem: 'Elige un vídeo MP4, MOV o M4V de hasta 2 GB.', fix: 'Exporta el vídeo en uno de esos formatos o comprímelo por debajo de 2 GB y vuelve a elegirlo.' },
        { problem: 'Tu cuenta de Vimeo no tiene espacio o agotó la cuota semanal de subidas.', fix: 'Tu plan de Vimeo fija ambos límites. Libera espacio en Vimeo, espera a que se renueve la cuota semanal o cambia a un plan mayor.' },
        { problem: 'Tu plan de Vimeo no permite vídeos visibles solo con enlace. Elige otra opción.', fix: 'La opción Con el enlace no está en todos los planes de Vimeo. Elige Todos o Solo yo y prepara el vídeo de nuevo.' },
        { problem: 'Vimeo no confirmó la subida. Revisa tus vídeos en Vimeo antes de volver a intentarlo.', fix: 'Puede que el vídeo haya llegado a Vimeo de todos modos. Abre tus vídeos en Vimeo: si está ahí, no lo publiques otra vez o tendrás una copia.' },
        { problem: 'Demasiados intentos. Vuelve a intentarlo en unos minutos.', fix: 'El estudio limita la frecuencia con la que una cuenta prepara y publica vídeos. Espera unos minutos y vuelve a pulsar el botón.' },
        { problem: 'Vuelve a conectar Vimeo.', fix: 'Vimeo ya no acepta el acceso del estudio, por ejemplo porque quitaste la app en la configuración de Vimeo. Pulsa Desconectar del estudio junto a la cuenta, luego Conectar, e inicia sesión de nuevo.' },
      ],
      disconnect: [
        'En el bloque de Vimeo pulsa Desconectar del estudio junto a la cuenta y confirma. El estudio borra su token de acceso. Los vídeos publicados se quedan en Vimeo.',
        'Vimeo sigue mostrando la app en tu cuenta después. Puedes quitarla en vimeo.com/settings/apps; el enlace Gestionar el acceso en Vimeo, bajo el bloque, lleva allí mientras la cuenta está conectada.',
      ],
    },
    ...esAppGuides,
  },
};
