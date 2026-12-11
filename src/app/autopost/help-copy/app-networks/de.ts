import type { AppHelpNetwork, HelpGuide } from '../en-ru';

export const deAppGuides: Record<AppHelpNetwork, HelpGuide> = {
  telegram: {
    name: 'Telegram',
    summary: 'Poste Videos über unseren Bot in deinem Telegram-Kanal.',
    need: [
      'Telegram lässt sich im Web-Studio und in der Handy-App verbinden.',
      'Ein Telegram-Kanal, der dir gehört oder den du mit Posting-Recht verwaltest. Gruppen lassen sich nicht verbinden.',
      'Unser Bot als Administrator im Kanal, mit dem Recht, Nachrichten zu posten. Den Link zum Bot findest du auf dem Verbindungsbildschirm.',
    ],
    steps: [
      'Öffne im Studio Kanäle und gehe zum Abschnitt Telegram. In der Handy-App öffnest du den Tab Kanäle und wählst Telegram: Die Verbindungsseite öffnet sich im Browser.',
      'Tippe auf Mit Telegram anmelden und bestätige die Anmeldung. Telegram bestätigt, dass du es bist. Dein Telegram-Passwort sehen wir nie.',
      'Folge dem Link zum Bot und füge ihn deinem Kanal als Administrator mit dem Recht hinzu, Nachrichten zu posten.',
      'Gib den Kanal als @name oder t.me-Link an und tippe auf Kanal verbinden.',
      'Der Kanal erscheint in der Liste. In der Handy-App meldet die Seite Kanal verbunden und bringt dich zurück zur App.',
    ],
    check: [
      'Der Kanal steht in der Liste unter dem Namen, den er in Telegram hat.',
      'In Telegram gehört der Bot zu den Administratoren des Kanals und darf Nachrichten posten.',
    ],
    errors: [
      { problem: 'Kanal nicht gefunden. Prüfe den Namen und ob der Bot schon im Kanal ist.', fix: 'Füge zuerst den Bot zum Kanal hinzu und gib den Kanal dann noch einmal als @name oder t.me-Link an.' },
      { problem: 'Mache den Bot zum Administrator mit dem Recht, Nachrichten zu posten.', fix: 'Der Bot ist im Kanal, darf aber nicht posten. Öffne in Telegram die Administratoren des Kanals und gib dem Bot das Recht, Nachrichten zu posten.' },
      { problem: 'Nur ein Administrator mit Posting-Recht kann den Kanal verbinden.', fix: 'Melde dich mit dem Telegram-Konto an, dem der Kanal gehört oder das ihn mit Posting-Recht verwaltet.' },
      { problem: 'Der Link ist abgelaufen. Starte die Verbindung in der App neu.', fix: 'Die Verbindungsseite aus der Handy-App gilt 30 Minuten. Geh zurück in die App und wähle Telegram noch einmal.' },
      { problem: 'Das Video ist größer als 50 MB', fix: 'Telegram nimmt von Bots Videos bis 50 MB an. Komprimiere das Video oder wähle ein anderes. Titel und Beschreibung dürfen zusammen bis zu 1024 Zeichen lang sein.' },
      { problem: 'Im Kanal erscheinen keine Beiträge mehr.', fix: 'Vor jedem Beitrag prüfen wir, ob du den Kanal noch verwaltest und ob der Bot posten darf. Gib dem Bot wieder Administratorrechte zum Posten von Nachrichten und verbinde den Kanal erneut.' },
    ],
    disconnect: [
      'Im Studio: Kanäle, Trennen neben dem Kanal im Abschnitt Telegram. In der Handy-App: Öffne den Kanal und tippe auf Kanal trennen. Der Bot bleibt im Kanal, bis du ihn in Telegram entfernst.',
    ],
  },
  x: {
    name: 'X',
    summary: 'Poste Videos mit Text auf deinem X-Konto. X ist in den Tarifen Solo und Studio enthalten.',
    need: [
      'Die App Auto Post Scheduler auf deinem Handy. X lässt sich nur in der App verbinden, im Web-Studio gibt es X nicht.',
      'Der Tarif Solo oder Studio. In Free trägt die X-Kachel den Hinweis Solo und öffnet die Tarife statt der Anmeldung.',
      'Ein X-Konto, bei dem du dich auf dem Handy anmelden kannst.',
    ],
    steps: [
      'Öffne in der Handy-App den Tab Kanäle und wähle X unter Verbindungen. Falls du es nicht siehst, tippe auf Alle Netzwerke.',
      'X öffnet die Anmeldeseite. Melde dich an, falls du gefragt wirst, und erlaube das Posten.',
      'Du kommst zurück in die App, und das Konto erscheint in deiner Liste.',
    ],
    check: [
      'Die App meldet Kanal verbunden, und unter Meine Kanäle steht das Konto, mit dem du dich bei X angemeldet hast.',
    ],
    errors: [
      { problem: 'X ist in Solo und Studio enthalten', fix: 'Beiträge auf X gehen nur mit einem bezahlten Tarif raus. Dein X-Kanal bleibt verbunden: Wechsle zu Solo oder Studio und tippe beim Beitrag auf Erneut versuchen.' },
      { problem: 'Deine X-Beiträge für diesen Monat sind aufgebraucht', fix: 'Solo enthält 150 X-Beiträge im Monat, Studio 600, und ein Beitrag mit Link zählt als 10. Das Limit erneuert sich zu Beginn des nächsten Monats: Tippe dann auf Erneut versuchen.' },
      { problem: 'Der Text passt nicht in einen Beitrag.', fix: 'X erlaubt 280 Zeichen für Titel und Beschreibung zusammen und zählt auf seine Weise: Ein Link zählt 23 Zeichen, ein Emoji 2. Kürze den Text.' },
      { problem: 'Das Video ist länger, als dieses Netzwerk annimmt', fix: 'X nimmt Videos bis 20 Minuten an. Kürze das Video oder wähle ein anderes.' },
    ],
    disconnect: [
      'Öffne das Konto im Tab Kanäle und tippe auf Kanal trennen. Es verschwindet mit seinen Videos und seinem Zeitplan aus der App. Bereits Veröffentlichtes bleibt auf X.',
    ],
  },
  tumblr: {
    name: 'Tumblr',
    summary: 'Poste Videos mit Text über die Tumblr-API im Hauptblog deines Tumblr-Kontos.',
    need: [
      'Die App Auto Post Scheduler auf deinem Handy. Tumblr lässt sich nur in der App verbinden, im Web-Studio gibt es Tumblr nicht.',
      'Ein Tumblr-Konto. Beiträge erscheinen in seinem Hauptblog, und dieser Blog darf nicht privat sein.',
    ],
    steps: [
      'Öffne in der Handy-App den Tab Kanäle und wähle Tumblr unter Verbindungen. Falls du es nicht siehst, tippe auf Alle Netzwerke.',
      'Tumblr öffnet die Anmeldeseite. Melde dich an, falls du gefragt wirst, und erlaube den Zugriff.',
      'Du kommst zurück in die App, und der Blog erscheint in deiner Liste.',
    ],
    check: [
      'Die App meldet Kanal verbunden, und der Kanal unter Meine Kanäle trägt den Namen deines Hauptblogs.',
    ],
    errors: [
      { problem: 'Der Dienst hat die Verbindung nicht bestätigt', fix: 'Eine bekannte Ursache: Das Konto hat keinen Hauptblog, in dem wir posten können, zum Beispiel weil dieser Blog privat ist. Stelle den Hauptblog in Tumblr auf öffentlich und verbinde ihn erneut. Ist der Blog öffentlich, versuche es in einer Minute noch einmal.' },
      { problem: 'Das Video ist größer, als Tumblr annimmt', fix: 'Tumblr nimmt Videos bis 500 MB und 10 Minuten an. Komprimiere oder kürze das Video.' },
      { problem: 'Der Text passt nicht in einen Beitrag.', fix: 'Jeder Absatz von Titel und Beschreibung darf bis zu 4096 Zeichen lang sein. Teile den langen Absatz in zwei.' },
      { problem: 'Tumblr hat den Beitrag wegen des Tageslimits abgelehnt.', fix: 'Tumblr begrenzt, wie viele Beiträge und Uploads ein Konto pro Tag hat. Veröffentliche das Video am nächsten Tag.' },
    ],
    disconnect: [
      'Öffne den Blog im Tab Kanäle und tippe auf Kanal trennen. Er verschwindet mit seinen Videos und seinem Zeitplan aus der App. Bereits Veröffentlichtes bleibt auf Tumblr.',
    ],
  },
  discord: {
    name: 'Discord',
    summary: 'Poste Videos über einen Webhook in einem Discord-Kanal.',
    need: [
      'Die App Auto Post Scheduler auf deinem Handy. Discord lässt sich nur in der App verbinden, im Web-Studio gibt es Discord nicht.',
      'Ein Discord-Server, auf dem du die Servereinstellungen öffnen und einen Webhook erstellen kannst, und ein Textkanal für die Videos.',
      'Der Link dieses Webhooks. Er wirkt wie ein Passwort: Wer ihn hat, kann im Kanal posten. Deshalb blendet die App ihn nach dem Einfügen aus.',
    ],
    steps: [
      'Öffne in der Handy-App den Tab Kanäle und wähle Discord unter Verbindungen. Falls du es nicht siehst, tippe auf Alle Netzwerke.',
      'Öffne in Discord die Servereinstellungen, dann Integrationen.',
      'Wähle Webhooks und tippe auf Neuer Webhook. Lege den Kanal fest, in dem die Videos erscheinen sollen.',
      'Tippe auf Webhook-URL kopieren, geh zurück in die App, füge den Link ein und tippe auf Verbinden.',
    ],
    check: [
      'Die App meldet Kanal verbunden, und der Kanal unter Meine Kanäle trägt den Namen des Webhooks.',
    ],
    errors: [
      { problem: 'Dieser Webhook-Link funktioniert nicht', fix: 'Discord kennt diesen Webhook nicht. Kopiere den Link erneut in den Servereinstellungen: Integrationen, Webhooks. Er beginnt mit https://discord.com/api/webhooks/' },
      { problem: 'Discord braucht einen neuen Webhook-Link', fix: 'Der Webhook wurde in Discord gelöscht. Trenne diesen Kanal und verbinde Discord erneut mit einem neuen Link aus den Servereinstellungen.' },
      { problem: 'Das Video ist zu groß für Discord.', fix: 'Ein Webhook nimmt Dateien bis 20 MB an. Ein größeres Video komprimieren wir selbst, wenn es höchstens 3 Minuten dauert. Ein längeres komprimierst oder kürzt du, bevor du es hinzufügst.' },
      { problem: 'Der Text passt nicht in eine Nachricht.', fix: 'Eine Discord-Nachricht enthält Titel und Beschreibung zusammen, bis zu 2000 Zeichen. Kürze den Text.' },
    ],
    disconnect: [
      'Öffne den Kanal im Tab Kanäle und tippe auf Kanal trennen. Der Webhook selbst bleibt in Discord: Um ihn ganz zu schließen, lösche ihn in den Servereinstellungen unter Integrationen, Webhooks oder direkt im Kanal unter Kanal bearbeiten, Integrationen, Webhooks.',
    ],
  },
  wordpress: {
    name: 'WordPress',
    summary: 'Veröffentliche Videos als Beiträge auf deiner WordPress.com-Website.',
    need: [
      'Die App Auto Post Scheduler auf deinem Handy. WordPress lässt sich nur in der App verbinden, im Web-Studio gibt es WordPress nicht.',
      'Eine Website auf WordPress.com, auf der du Beiträge veröffentlichen und Dateien hochladen darfst. Eine private Website lässt sich nicht verbinden.',
      'Ein bezahlter WordPress.com-Tarif mit Video-Uploads für diese Website. Ohne ihn lehnt WordPress.com das Video ab, und der Beitrag erscheint nicht.',
    ],
    steps: [
      'Öffne in der Handy-App den Tab Kanäle und wähle WordPress unter Verbindungen. Falls du es nicht siehst, tippe auf Alle Netzwerke.',
      'WordPress.com öffnet die Anmeldeseite. Melde dich an, wähle auf dem Freigabebildschirm die Website aus und erlaube den Zugriff.',
      'Du kommst zurück in die App, und die Website erscheint in deiner Liste.',
    ],
    check: [
      'Die App meldet Kanal verbunden, und der Kanal unter Meine Kanäle trägt den Namen der Website.',
      'Eine Anmeldung verbindet eine Website. Für eine weitere wählst du WordPress noch einmal und dann diese Website.',
      'Ein veröffentlichter Beitrag enthält den Titel, das Video und die Beschreibung als Text.',
    ],
    errors: [
      { problem: 'Dieser WordPress.com-Tarif nimmt keine Videos an', fix: 'Dein Kanal ist in Ordnung. Stelle die Website auf einen WordPress.com-Tarif mit Video-Uploads um und tippe auf Erneut versuchen.' },
      { problem: 'Kein unterstütztes Konto gefunden', fix: 'Die gewählte Website ist privat, oder deine Rolle dort darf keine Beiträge veröffentlichen oder keine Dateien hochladen. Wähle eine Website, auf der du beides darfst, und verbinde sie erneut.' },
      { problem: 'Das Video ist größer, als WordPress annimmt', fix: 'Jede Website gibt ihr eigenes Upload-Limit an, und wir prüfen die Datei dagegen. Komprimiere das Video oder wähle ein anderes.' },
    ],
    disconnect: [
      'Öffne die Website im Tab Kanäle und tippe auf Kanal trennen. Sie verschwindet mit ihren Videos und ihrem Zeitplan aus der App. Bereits veröffentlichte Beiträge bleiben auf der Website.',
    ],
  },
  blogger: {
    name: 'Blogger',
    summary: 'Veröffentliche zu jedem Video einen Textbeitrag in deinem Blogger-Blog. Das Video selbst kommt von YouTube oder als Link.',
    need: [
      'Die App Auto Post Scheduler auf deinem Handy. Blogger lässt sich nur in der App verbinden, im Web-Studio gibt es Blogger nicht.',
      'Ein Google-Konto mit mindestens einem Blog bei Blogger.',
      'Blogger nimmt keine Video-Uploads an. Der Beitrag bettet den YouTube-Player ein, wenn dasselbe Video über die App auf deinem YouTube-Kanal erscheint, oder verlinkt das Video in einem anderen Netzwerk. Gibt es beides nicht, zeigt der Beitrag ein Standbild aus dem Video.',
    ],
    steps: [
      'Öffne in der Handy-App den Tab Kanäle und wähle Blogger unter Verbindungen. Falls du es nicht siehst, tippe auf Alle Netzwerke.',
      'Google öffnet die Anmeldeseite. Wähle das Konto, dem der Blog gehört, und erlaube den Zugriff auf deine Blogger-Blogs. Auf der Google-Anmeldeseite erscheint die App als tubeforge.co: TubeForge ist der Dienst hinter Auto Post Scheduler.',
      'Du kommst zurück in die App. Eine Anmeldung verbindet alle Blogs des Kontos, jeden als eigenen Kanal.',
    ],
    check: [
      'Die App meldet, wie viele Kanäle verbunden wurden, und jeder Blog steht unter Meine Kanäle.',
      'Ein veröffentlichter Beitrag enthält Titel und Beschreibung als Text, die Hashtags als Labels und das Video als YouTube-Player oder Link.',
    ],
    errors: [
      { problem: 'Dieses Google-Konto hat keinen Blog', fix: 'Erstelle einen Blog auf blogger.com oder stelle den gelöschten wieder her und verbinde Blogger erneut.' },
      { problem: 'Der Beitrag erschien mit einem Bild und ohne Video.', fix: 'Dasselbe Video wurde weder auf YouTube noch in einem anderen Netzwerk veröffentlicht, also gab es nichts einzubetten oder zu verlinken. Plane dieselbe Datei ungefähr zur gleichen Zeit für YouTube ein: Der Blogger-Beitrag wartet bis zu 2 Stunden darauf.' },
      { problem: 'Der Kanal wurde getrennt', fix: 'Der Google-Zugriff auf Blogger wurde entzogen oder deckt deine Blogs nicht mehr ab. Verbinde Blogger erneut und erlaube den Zugriff.' },
    ],
    disconnect: [
      'Öffne den Blog im Tab Kanäle und tippe auf Kanal trennen. Trennst du den letzten Blog des Kontos, beenden wir den Zugriff auch bei Google. Du kannst ihn außerdem selbst in deinem Google-Konto entziehen, im Bereich Sicherheit unter den Apps von Drittanbietern mit Kontozugriff (security.google.com/settings/security/permissions). Such in dieser Liste den Eintrag, in dessen Zugriffsdetails Blogger steht.',
    ],
  },
  ghost: {
    name: 'Ghost',
    summary: 'Veröffentliche Videos als Beiträge auf deiner Ghost-Website.',
    need: [
      'Die App Auto Post Scheduler auf deinem Handy. Ghost lässt sich nur in der App verbinden, im Web-Studio gibt es Ghost nicht.',
      'Eine Ghost-Website, die über https erreichbar ist, und Zugang zu ihrem Adminbereich.',
      'Der Admin-API-Schlüssel einer eigenen Integration auf dieser Website. Der Content API key funktioniert nicht.',
    ],
    steps: [
      'Öffne in der Handy-App den Tab Kanäle und wähle Ghost unter Verbindungen. Falls du es nicht siehst, tippe auf Alle Netzwerke.',
      'Öffne den Ghost-Adminbereich: Settings, dann Integrations.',
      'Tippe auf Add custom integration und gib ihr einen Namen, zum Beispiel Auto Post Scheduler.',
      'Kopiere die API URL in das Feld Adresse der Website und den Admin API key in das Schlüsselfeld und tippe auf Verbinden.',
    ],
    check: [
      'Die App meldet Kanal verbunden, und die Website steht unter Meine Kanäle.',
      'Der Beitrag wird sofort veröffentlicht: Titel, Beschreibung als Text und das Video, hochgeladen auf deine Ghost-Website.',
    ],
    errors: [
      { problem: 'Keine Ghost-Website gefunden', fix: 'Prüfe die Adresse der Website. Du kannst sie aus dem Feld API URL der Integration kopieren.' },
      { problem: 'Dieser Admin-API-Schlüssel funktioniert nicht', fix: 'Kopiere ihn erneut in Ghost: Settings, Integrations, deine Integration, Admin API key. Er hat zwei Teile mit einem Doppelpunkt dazwischen.' },
      { problem: 'Die Ghost-Website hat nicht geantwortet', fix: 'Prüfe, ob sich die Website im Browser öffnet, und versuche es erneut.' },
      { problem: 'Das Video ist größer, als deine Ghost-Website annimmt', fix: 'Das Upload-Limit hängt vom Tarif deiner Ghost-Website ab. Komprimiere das Video oder wähle ein anderes.' },
      { problem: 'Deine Ghost-Website hat das Videoformat nicht angenommen', fix: 'Ghost nimmt MP4 und WebM an. Speichere das Video als MP4 und lade es erneut hoch.' },
    ],
    disconnect: [
      'Öffne die Website im Tab Kanäle und tippe auf Kanal trennen. Die Integration bleibt auf deiner Ghost-Website, bis du sie unter Settings, Integrations löschst.',
    ],
  },
  misskey: {
    name: 'Misskey',
    summary: 'Poste Videos als Notizen von deinem Konto auf einem beliebigen Misskey-Server.',
    need: [
      'Die App Auto Post Scheduler auf deinem Handy. Misskey lässt sich nur in der App verbinden, im Web-Studio gibt es Misskey nicht.',
      'Ein Konto auf einem Misskey-Server und die Adresse dieses Servers. Sie steht am Ende deines vollständigen Namens: @name@misskey.io.',
    ],
    steps: [
      'Öffne in der Handy-App den Tab Kanäle und wähle Misskey unter Verbindungen. Falls du es nicht siehst, tippe auf Alle Netzwerke.',
      'Gib den Server deines Kontos ein oder wähle einen unter Beliebte Server. Du kannst einen Profillink oder deinen vollständigen Namen einfügen, die App nimmt die Adresse daraus.',
      'Tippe auf Weiter. Die Anmeldung öffnet sich auf deinem Server: Melde dich an und erlaube das Posten.',
      'Du kommst zurück in die App, und das Konto erscheint in deiner Liste.',
    ],
    check: [
      'Die App meldet Kanal verbunden, und das Konto steht unter Meine Kanäle.',
      'Die Grenzen für Text und Datei gibt dein Server vor. Die App prüft ein Video dagegen, wenn du es hinzufügst.',
    ],
    errors: [
      { problem: 'Die Serveradresse sieht nicht richtig aus', fix: 'Gib nur die Adresse des Servers ein, zum Beispiel misskey.io.' },
      { problem: 'Unter dieser Adresse wurde kein Server gefunden', fix: 'Prüfe die Adresse: Diesen Server gibt es nicht, oder er antwortet gerade nicht.' },
      { problem: 'Dieser Server lässt sich nicht verbinden', fix: 'Unter dieser Adresse läuft ein anderes Netzwerk oder eine zu alte Version. Prüfe die Adresse oder wähle einen Server aus den Vorschlägen.' },
      { problem: 'Das Video ist größer, als Misskey annimmt', fix: 'Das Limit legen dein Server und deine Rolle dort fest. Komprimiere das Video oder wähle ein anderes.' },
      { problem: 'Der Text passt nicht in eine Notiz.', fix: 'Jeder Server legt die Länge einer Notiz selbst fest. Nennt er keine, gelten 3000 Zeichen. Kürze Titel und Beschreibung.' },
    ],
    disconnect: [
      'Öffne das Konto im Tab Kanäle und tippe auf Kanal trennen. Der Misskey-Zugriff läuft nicht von selbst ab: Du kannst ihn auch in deinen Misskey-Einstellungen widerrufen.',
    ],
  },
  pixelfed: {
    name: 'Pixelfed',
    summary: 'Poste Videos von deinem Konto auf einem beliebigen Pixelfed-Server.',
    need: [
      'Die App Auto Post Scheduler auf deinem Handy. Pixelfed lässt sich nur in der App verbinden, im Web-Studio gibt es Pixelfed nicht.',
      'Ein Konto auf einem Pixelfed-Server und die Adresse dieses Servers. Sie steht am Ende deines vollständigen Namens: @name@pixelfed.social.',
    ],
    steps: [
      'Öffne in der Handy-App den Tab Kanäle und wähle Pixelfed unter Verbindungen. Falls du es nicht siehst, tippe auf Alle Netzwerke.',
      'Gib den Server deines Kontos ein oder wähle einen unter Beliebte Server. Du kannst einen Profillink oder deinen vollständigen Namen einfügen, die App nimmt die Adresse daraus.',
      'Tippe auf Weiter. Die Anmeldung öffnet sich auf deinem Server: Melde dich an und erlaube das Posten.',
      'Du kommst zurück in die App, und das Konto erscheint in deiner Liste.',
    ],
    check: [
      'Die App meldet Kanal verbunden, und das Konto steht unter Meine Kanäle.',
      'Die Grenzen für Text und Datei gibt dein Server vor. Die App prüft ein Video dagegen, wenn du es hinzufügst.',
    ],
    errors: [
      { problem: 'Die Serveradresse sieht nicht richtig aus', fix: 'Gib nur die Adresse des Servers ein, zum Beispiel pixelfed.social.' },
      { problem: 'Unter dieser Adresse wurde kein Server gefunden', fix: 'Prüfe die Adresse: Diesen Server gibt es nicht, oder er antwortet gerade nicht.' },
      { problem: 'Dieser Server lässt sich nicht verbinden', fix: 'Unter dieser Adresse läuft ein anderes Netzwerk oder eine zu alte Version. Prüfe die Adresse oder wähle einen Server aus den Vorschlägen.' },
      { problem: 'Das Video ist größer, als Pixelfed annimmt', fix: 'Das Limit legt dein Server fest. Komprimiere das Video oder wähle ein anderes.' },
      { problem: 'Der Text passt nicht in einen Beitrag.', fix: 'Jeder Server legt die Länge der Bildunterschrift selbst fest. Nennt er keine, gelten 2000 Zeichen. Kürze Titel und Beschreibung.' },
    ],
    disconnect: [
      'Öffne das Konto im Tab Kanäle und tippe auf Kanal trennen. Es verschwindet mit seinen Videos und seinem Zeitplan aus der App. Bereits Veröffentlichtes bleibt auf deinem Server.',
    ],
  },
  viber: {
    name: 'Viber',
    summary: 'Poste Videos in deinem Viber-Kanal.',
    need: [
      'Die App Auto Post Scheduler auf deinem Handy. Viber lässt sich nur in der App verbinden, im Web-Studio gibt es Viber nicht.',
      'Ein Viber-Kanal und sein Token. Nur der Super-Admin des Kanals sieht die Entwickler-Tools und kann das Token kopieren.',
      'Videos im MP4-Format, bis 50 MB und 3 Minuten. Größere oder längere nimmt Viber nicht an.',
    ],
    steps: [
      'Öffne in der Handy-App den Tab Kanäle und wähle Viber unter Verbindungen. Falls du es nicht siehst, tippe auf Alle Netzwerke.',
      'Öffne deinen Kanal in Viber und tippe auf seinen Namen.',
      'Wähle Entwickler-Tools und tippe auf Token kopieren.',
      'Geh zurück in die App, füge das Token ein und tippe auf Verbinden.',
    ],
    check: [
      'Die App meldet Kanal verbunden, und der Kanal steht unter Meine Kanäle.',
      'Ein Beitrag kommt als zwei Nachrichten an: zuerst das Video, dann Titel und Beschreibung als Text, bis zu 7000 Zeichen.',
    ],
    errors: [
      { problem: 'Dieses Viber-Token funktioniert nicht', fix: 'Kopiere es erneut in Viber: Kanalinfo, Entwickler-Tools, Token kopieren.' },
      { problem: 'Das Token muss vom Super-Admin des Kanals stammen', fix: 'Nur der Super-Admin kann das Token kopieren. Bitte ihn, es dir zu schicken, oder öffne Viber mit seinem Konto.' },
      { problem: 'Dieser Viber-Kanal ist gesperrt', fix: 'Viber hat diesen Kanal eingeschränkt. Prüfe ihn in der Viber-App.' },
      { problem: 'Das Video ist größer, als Viber annimmt', fix: 'Viber nimmt MP4-Videos (H.264) bis 50 MB und 3 Minuten an. Komprimiere oder kürze das Video.' },
      { problem: 'Viber erneut verbinden', fix: 'Das Token funktioniert nicht mehr. Öffne Kanäle, wähle Viber und füge ein neues Token ein. Die Videos des Kanals bleiben erhalten.' },
    ],
    disconnect: [
      'Öffne den Kanal im Tab Kanäle und tippe auf Kanal trennen. Er verschwindet mit seinen Videos und seinem Zeitplan aus der App. Bereits Veröffentlichtes bleibt in Viber.',
    ],
  },
  line: {
    name: 'LINE',
    summary: 'Sende Videos an die Freunde deines offiziellen LINE-Kontos.',
    need: [
      'Die App Auto Post Scheduler auf deinem Handy. LINE lässt sich nur in der App verbinden, im Web-Studio gibt es LINE nicht.',
      'Ein offizielles LINE-Konto mit Messaging API. Gibt es keinen Messaging-API-Kanal, aktiviere ihn im LINE Official Account Manager: Settings, Messaging API.',
      'Jeder Beitrag ist ein Broadcast: Er geht an alle Freunde des Kontos, und jeder erreichte Freund verbraucht das monatliche Nachrichtenkontingent des Kontos.',
    ],
    steps: [
      'Öffne in der Handy-App den Tab Kanäle und wähle LINE unter Verbindungen. Falls du es nicht siehst, tippe auf Alle Netzwerke.',
      'Öffne LINE Developers und melde dich mit deinem LINE-Konto an.',
      'Wähle den Provider und den Messaging-API-Kanal deines offiziellen Kontos.',
      'Suche im Tab Messaging API nach Channel access token (long-lived), tippe auf Issue und kopiere das Token.',
      'Geh zurück in die App, füge das Token ein und tippe auf Verbinden.',
    ],
    check: [
      'Die App meldet Kanal verbunden, und der Kanal unter Meine Kanäle trägt den Namen deines offiziellen Kontos.',
      'Freunde erhalten das Video und danach Titel und Beschreibung als Text, bis zu 5000 Zeichen.',
    ],
    errors: [
      { problem: 'Dieses LINE-Token funktioniert nicht', fix: 'Erstelle in LINE Developers ein neues langfristiges Kanal-Token: Messaging API, Channel access token, Issue.' },
      { problem: 'Deine LINE-Nachrichten für diesen Monat sind aufgebraucht', fix: 'Dein Kanal ist in Ordnung. Das Nachrichtenlimit deines offiziellen Kontos erneuert sich am Monatsanfang, oder du erhöhst es mit einem LINE-Tarif. Tippe danach auf Erneut versuchen.' },
      { problem: 'Das Video ist größer, als LINE annimmt', fix: 'LINE nimmt MP4-Videos bis 200 MB an. Komprimiere das Video oder wähle ein anderes.' },
      { problem: 'LINE erneut verbinden', fix: 'Das Token wurde neu ausgestellt oder widerrufen. Öffne Kanäle, wähle LINE und füge ein neues Token ein. Die Videos des Kanals bleiben erhalten.' },
    ],
    disconnect: [
      'Öffne das Konto im Tab Kanäle und tippe auf Kanal trennen. Das Token selbst bleibt in LINE gültig: Damit es nicht mehr funktioniert, stelle es in LINE Developers neu aus.',
    ],
  },
  vk: {
    name: 'VK',
    summary: 'Veröffentliche Videos mit Titel und Beschreibung im Videobereich deines VK-Profils.',
    need: [
      'Die App Auto Post Scheduler auf deinem Handy. VK lässt sich nur in der App verbinden, im Web-Studio gibt es VK nicht.',
      'Ein VK-ID-Konto, mit dem du dich bei VK anmeldest. Videos erscheinen in deinem persönlichen Profil, Communitys lassen sich nicht verbinden.',
      'Ein Video im Format MP4, MOV, M4V oder WebM.',
    ],
    steps: [
      'Öffne in der Handy-App den Tab Kanäle und wähle VK unter Verbindungen. Falls du es nicht siehst, tippe auf Alle Netzwerke.',
      'VK ID öffnet die Anmeldeseite. Melde dich an, falls du gefragt wirst, und erlaube den Zugriff auf Profil und Videos. Wir erhalten deine Nutzer-ID, deinen Vor- und Nachnamen, dein Foto und die Gerätekennung, die VK ID bei der Anmeldung vergibt.',
      'Du kommst zurück in die App, und das Profil erscheint mit deinem Namen in deiner Liste.',
    ],
    check: [
      'Die App meldet Kanal verbunden, und der Kanal unter Meine Kanäle trägt deinen Vor- und Nachnamen aus VK.',
      'Ein veröffentlichtes Video erscheint in den Videos deines Profils und ist für alle sichtbar. Einen eigenen Beitrag auf deiner Pinnwand gibt es nicht.',
    ],
    errors: [
      { problem: 'Verbindung abgebrochen', fix: 'Das VK-ID-Fenster wurde geschlossen, bevor du den Zugriff erlaubt hast. Wähle VK erneut und schließe die Anmeldung ab.' },
      { problem: 'Veröffentlichung nicht erlaubt', fix: 'VK ID hat Zugriff ohne die Berechtigung für Videos gegeben. Verbinde das Konto erneut und erlaube den Zugriff auf deine Videos.' },
      { problem: 'Der Kanal wurde getrennt', fix: 'VK akzeptiert unseren Zugriff nicht mehr, zum Beispiel weil die App in VK ID entfernt wurde. Verbinde den Kanal erneut, dann erscheint das Video zum nächsten freien Termin.' },
      { problem: 'Die Beschreibung hat mehr als 5000 Zeichen', fix: 'VK erlaubt bis zu 5000 Zeichen in der Videobeschreibung. Kürze den Text.' },
      { problem: 'Die Plattform hat das Video abgelehnt', fix: 'VK hat die Datei nicht angenommen. Prüfe Länge, Dateiformat und die Regeln von VK und wähle ein anderes Video.' },
    ],
    disconnect: [
      'Öffne das Profil im Tab Kanäle und tippe auf Kanal trennen. Es verschwindet mit seinen Videos und seinem Zeitplan aus der App, und unser Zugriff wird auch bei VK ID widerrufen. Bereits Veröffentlichtes bleibt auf VK.',
    ],
  },
  ok: {
    name: 'OK',
    summary: 'Veröffentliche Videos mit Titel und Beschreibung im Bereich Videos deines OK-Profils.',
    need: [
      'Die App Auto Post Scheduler auf deinem Handy. OK lässt sich nur in der App verbinden, im Web-Studio gibt es OK nicht.',
      'Ein OK-Konto. Videos erscheinen in deinem eigenen Profil, Gruppen lassen sich nicht verbinden.',
      'Eine Videodatei bis 1 GB.',
    ],
    steps: [
      'Öffne in der Handy-App den Tab Kanäle und wähle OK unter Verbindungen. Falls du es nicht siehst, tippe auf Alle Netzwerke.',
      'OK öffnet die Anmeldeseite. Melde dich an, falls du gefragt wirst, und erlaube den Zugriff auf dein Profil, den dauerhaften Zugriff und das Hochladen von Videos. Wir erhalten deine OK-Nutzer-ID, deinen Namen und dein Profilfoto.',
      'Du kommst zurück in die App, und das Profil erscheint mit deinem Namen in deiner Liste.',
    ],
    check: [
      'Die App meldet Kanal verbunden, und der Kanal unter Meine Kanäle trägt deinen Namen aus OK.',
      'Ein veröffentlichtes Video erscheint mit Titel und Beschreibung im Bereich Videos deines Profils und ist für alle sichtbar.',
    ],
    errors: [
      { problem: 'Verbindung abgebrochen', fix: 'Das OK-Fenster wurde geschlossen, bevor du den Zugriff erlaubt hast. Wähle OK erneut und schließe die Anmeldung ab.' },
      { problem: 'Veröffentlichung nicht erlaubt', fix: 'OK hat Zugriff ohne die Berechtigung zum Hochladen von Videos gegeben. Verbinde das Konto erneut und erlaube den Zugriff auf deine Videos. Passiert das wieder, hat OK das Hochladen von Videos für unsere App vielleicht noch nicht freigeschaltet.' },
      { problem: 'Der Kanal wurde getrennt', fix: 'OK akzeptiert unseren Zugriff nicht mehr: Er wurde unter ok.ru/settings/oauth entzogen, das OK-Passwort wurde geändert, oder der Kanal war 30 Tage lang ungenutzt. Verbinde den Kanal erneut, dann erscheint das Video zum nächsten freien Termin.' },
      { problem: 'Die Beschreibung hat mehr als 5000 Zeichen', fix: 'Für OK darf eine Videobeschreibung bis zu 5000 Zeichen haben. Kürze den Text.' },
      { problem: 'Das Video ist größer, als OK annimmt', fix: 'OK nimmt Dateien bis 1 GB an. Komprimiere das Video oder wähle ein anderes.' },
      { problem: 'OK hat den Text abgelehnt.', fix: 'Der Filter von OK hat Titel oder Beschreibung nicht angenommen. Ändere den Text und versuche es erneut.' },
      { problem: 'OK bittet dich, dein Konto zu bestätigen.', fix: 'OK nimmt keine Uploads an, solange du dein Konto dort nicht bestätigt hast. Öffne OK, folge den Hinweisen dort und tippe dann beim Beitrag auf Erneut versuchen.' },
    ],
    disconnect: [
      'Öffne das Profil im Tab Kanäle und tippe auf Kanal trennen. Es verschwindet mit seinen Videos und seinem Zeitplan aus der App. Bereits Veröffentlichtes bleibt auf OK. Um unseren Zugriff auch bei OK zu widerrufen, entferne die App unter ok.ru/settings/oauth.',
    ],
  },
};
