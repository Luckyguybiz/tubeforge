import type { HelpCopy } from './en-ru';
import { deAppGuides } from './app-networks/de';

export const de: HelpCopy = {
  title: 'Hilfecenter',
  lead: 'So verbindest du jedes Netzwerk mit Auto Post Scheduler, was du vorher brauchst und was du tun kannst, wenn etwas nicht klappt.',
  metaDescription: 'Schritt-für-Schritt-Anleitungen, um YouTube, Instagram, TikTok, Facebook-Seiten, Telegram, X, LinkedIn und weitere Netzwerke mit Auto Post Scheduler zu verbinden.',
  labels: {
    need: 'Was du brauchst', steps: 'So verbindest du', check: 'Prüfe, ob es geklappt hat', errors: 'Wenn etwas nicht klappt',
    disconnect: 'Trennen', openStudio: 'Studio öffnen', allGuides: 'Alle Anleitungen', general: 'Bevor du anfängst',
    getApp: 'App herunterladen', appClosed: '{name} nimmt gerade keine neuen Verbindungen an. Diese Anleitung gilt, sobald das Netzwerk wieder offen ist.',
    appTesters: 'In der Handy-App ist {name} vorerst nur für Tester geöffnet.',
    support: 'Es klappt immer noch nicht?', supportLead: 'Schreib an support@tubeforge.co oder nutze das Support-Formular. Nenne uns das Netzwerk und die genaue Meldung, die du gesehen hast.',
  },
  general: [
    'Du verbindest Konten im Studio: Kanäle, dann das gewünschte Netzwerk. Das Netzwerk öffnet sein eigenes Anmeldefenster, und verbunden wird das Konto, bei dem du dort angemeldet bist. Wenn du mehrere Konten verwaltest, prüfe vor dem Weitermachen, welches gerade aktiv ist.',
    'Einige Netzwerke verbindest du in der Handy-App. Telegram lässt sich im Studio und in der App verbinden. X, Tumblr, Discord, WordPress, Blogger, Ghost, Misskey, Pixelfed, Viber, LINE, VK und OK verbindest du nur in der App: Öffne dort den Tab Kanäle und wähle das Netzwerk. Die jeweilige Anleitung sagt das gleich am Anfang.',
    'Der kostenlose Tarif enthält 3 verbundene Kanäle. Ist er voll, zeigt das Studio: Dein Tarif hat keinen Platz für einen weiteren Kanal. Trenne einen Kanal oder wähle unter Tarife einen größeren Tarif.',
    'Videos können MP4, MOV oder WebM sein, bis zu 2 GB. Danach gelten die Grenzen des jeweiligen Netzwerks, die du in seiner Anleitung findest.',
    'Ein geplanter Zeitpunkt muss mindestens 15 Minuten in der Zukunft liegen. Nächster freier Termin nutzt den Zeitplan des Kanals, den du mit Zeitplan bearbeiten festlegst.',
    'Wir veröffentlichen nur, was du selbst planst. Wenn du einen Kanal trennst, entfernen wir unseren Zugriff und seine geplanten Videos aus dem Studio. Was schon veröffentlicht ist, bleibt im Netzwerk.',
  ],
  networks: {
    youtube: {
      name: 'YouTube',
      summary: 'Lade Videos und Shorts auf einen YouTube-Kanal hoch, der dir gehört oder den du verwaltest.',
      need: [
        'Ein Google-Konto mit einem YouTube-Kanal. Ein Google-Konto ohne Kanal lässt sich nicht verbinden.',
        'Inhaber- oder Manager-Zugriff auf den Kanal, wenn er zu einem Markenkonto gehört.',
      ],
      steps: [
        'Öffne im Studio Kanäle und wähle YouTube (oder Weiteren hinzufügen, wenn du schon einen Kanal hast).',
        'Melde dich mit Google an und wähle den Kanal, den du nutzen willst. Auf den Google-Seiten heißt die App TubeForge: Das ist der Dienst hinter Auto Post Scheduler.',
        'Erlaube beide angefragten Berechtigungen: deine YouTube-Videos verwalten und dein YouTube-Konto ansehen. Ohne sie können wir weder hochladen noch den Kanal anzeigen.',
        'Du kommst zurück ins Studio, und der Kanal erscheint unter Meine Kanäle mit dem Status Verbunden.',
      ],
      check: [
        'Name und Bild des Kanals unter Meine Kanäle stimmen mit deinem YouTube-Kanal überein.',
        'Video hinzufügen öffnet den Editor mit diesem Kanal.',
      ],
      errors: [
        { problem: 'Verbinde YouTube erneut und erlaube das Hochladen von Videos.', fix: 'Auf dem Google-Bildschirm war die Berechtigung zum Hochladen nicht angehakt. Verbinde erneut und lass beide Häkchen gesetzt.' },
        { problem: 'Verbinde YouTube erneut und erlaube den Zugriff auf deine Kanalinformationen.', fix: 'Die Berechtigung zum Ansehen wurde nicht erteilt. Verbinde erneut und erlaube sie.' },
        { problem: 'Im ausgewählten Konto wurde kein unterstützter Kanal gefunden.', fix: 'Das Google-Konto hat keinen YouTube-Kanal. Erstelle einen auf youtube.com oder melde dich mit dem Google-Konto an, dem der Kanal gehört.' },
        { problem: 'Der Kanal ist bereits mit einem anderen TubeForge-Profil verbunden.', fix: 'Ein Kanal kann nur mit einem Profil verbunden sein. Melde dich in diesem Profil an und trenne den Kanal dort zuerst.' },
        { problem: 'Ein Video ist wegen des Tageslimits auf den nächsten Termin gerückt.', fix: 'YouTube begrenzt, wie viele Uploads Apps pro Tag machen dürfen. Das Studio behält das Video und veröffentlicht es im nächsten freien Termin.' },
      ],
      disconnect: [
        'Kanäle, Trennen neben dem Kanal. Den Zugriff kannst du auch in deinem Google-Konto entziehen, im Bereich Sicherheit unter den Apps von Drittanbietern mit Kontozugriff (security.google.com/settings/security/permissions), dort heißt die App TubeForge.',
      ],
    },
    instagram: {
      name: 'Instagram',
      summary: 'Veröffentliche Reels in einem professionellen Instagram-Konto.',
      need: [
        'Ein professionelles Instagram-Konto: Business oder Creator. Private Konten können nicht über Apps veröffentlichen. Den Wechsel kannst du kostenlos in der Instagram-App machen: Einstellungen, Kontotyp und Tools, Zu professionellem Konto wechseln.',
      ],
      steps: [
        'Öffne im Studio Kanäle und wähle Instagram.',
        'Melde dich im geöffneten Fenster bei Instagram an und erlaube den angefragten Zugriff.',
        'Du kommst zurück ins Studio, und das Konto erscheint unter Meine Kanäle.',
      ],
      check: [
        'Der Kontoname unter Meine Kanäle stimmt mit deinem Instagram-Nutzernamen überein.',
        'Video hinzufügen öffnet den Editor mit diesem Konto.',
      ],
      errors: [
        { problem: 'Verbinde ein professionelles Instagram-Konto, um Reels zu veröffentlichen.', fix: 'Das Konto ist privat. Stelle es in der Instagram-App auf Business oder Creator um und verbinde erneut.' },
        { problem: 'Verbinde die Plattform erneut, wähle das gewünschte Konto und erteile die angeforderten Berechtigungen.', fix: 'Auf dem Instagram-Bildschirm wurden einige Berechtigungen ausgeschaltet. Verbinde erneut und lass sie eingeschaltet.' },
        { problem: 'Es wurde das falsche Konto verbunden.', fix: 'Instagram verbindet das Konto, bei dem du in diesem Browser angemeldet bist. Trenne es, wechsle auf instagram.com das Konto und verbinde dann erneut.' },
      ],
      disconnect: [
        'Kanäle, Trennen neben dem Konto. Die App kannst du auch in Instagram entfernen, in den Einstellungen unter den Apps und Websites.',
      ],
    },
    tiktok: {
      name: 'TikTok',
      summary: 'Poste Videos auf deinem TikTok-Profil mit den Optionen, die TikTok verlangt.',
      need: [
        'Ein TikTok-Konto, bei dem du dich in diesem Browser anmelden kannst.',
      ],
      steps: [
        'Öffne im Studio Kanäle und wähle TikTok.',
        'Melde dich bei TikTok an und erlaube den angefragten Zugriff.',
        'Du kommst zurück ins Studio, und das Profil erscheint unter Meine Kanäle.',
      ],
      check: [
        'Beim Hinzufügen eines Videos zeigt der Editor deinen TikTok-Namen und die längste Videodauer, die TikTok für dein Konto erlaubt.',
      ],
      errors: [
        { problem: 'Das Video ist länger, als TikTok erlaubt.', fix: 'Der Editor zeigt die Grenze, die TikTok für dein Konto vorgibt. Kürze das Video oder wähle ein anderes.' },
        { problem: 'Der Beitrag erscheint nicht sofort.', fix: 'TikTok verarbeitet jedes Video einige Minuten, bevor es auf deinem Profil auftaucht.' },
        { problem: 'Wer den Beitrag sehen darf, Kommentare, Duette und die Kennzeichnung für Markeninhalte.', fix: 'TikTok verlangt, dass du das für jeden Beitrag auswählst. Der Editor fragt danach, bevor du veröffentlichst.' },
      ],
      disconnect: [
        'Kanäle, Trennen neben dem Profil. Den Zugriff kannst du auch in TikTok entziehen, in den Einstellungen unter Datenschutz und Sicherheit, bei den App-Berechtigungen.',
      ],
    },
    facebook: {
      name: 'Facebook-Seiten',
      summary: 'Veröffentliche Reels auf Facebook-Seiten, die du verwaltest.',
      need: [
        'Eine Facebook-Seite, auf der du volle Kontrolle hast (Facebook-Zugriff mit dem Recht, Inhalte zu erstellen). Persönliche Profile lassen sich nicht verbinden, nur Seiten.',
      ],
      steps: [
        'Öffne im Studio Kanäle und klicke auf Continue with Facebook.',
        'Facebook fragt, welche Seiten freigegeben werden sollen. Wähle die Option, nur die aktuellen Seiten zuzulassen, und hake die gewünschten Seiten an, oder erlaube alle Seiten.',
        'Prüfe die Zugriffsanfrage: Inhalte auf deiner Seite erstellen und verwalten, auf der Seite veröffentlichte Inhalte lesen, eine Liste der Seiten anzeigen, die du verwaltest. Klicke auf Speichern.',
        'Du kommst zurück ins Studio, und jede gewählte Seite erscheint unter Meine Kanäle.',
      ],
      check: [
        'Alle gewählten Seiten sind unter Meine Kanäle mit Name und Bild zu sehen.',
        'Vor dem Planen bittet dich der Editor zu bestätigen, dass das Reel auf der gewählten Seite öffentlich sein wird.',
      ],
      errors: [
        { problem: 'Keine Facebook-Seite gefunden. Verbinde erneut und wähle mindestens eine Seite aus, die du verwaltest.', fix: 'Auf dem Facebook-Bildschirm wurde keine Seite ausgewählt, oder du verwaltest noch keine. Erstelle eine Seite oder verbinde erneut und hake sie an.' },
        { problem: 'Nach dem Verbinden fehlt eine Seite.', fix: 'Verbinde erneut, wähle auf dem Facebook-Bildschirm Einstellungen bearbeiten und hake diese Seite an.' },
        { problem: 'Das Veröffentlichen funktioniert nicht mehr.', fix: 'Deine Rolle auf der Seite hat sich geändert, oder der Zugriff wurde in Facebook entfernt. Verbinde die Seite unter Kanäle erneut.' },
      ],
      disconnect: [
        'Kanäle, Trennen neben der Seite. Auto Post Scheduler kannst du auch in Facebook entfernen, unter Einstellungen und Privatsphäre, Einstellungen, Business-Integrationen.',
      ],
    },
    bluesky: {
      name: 'Bluesky',
      summary: 'Poste Videos auf deinem Bluesky-Konto.',
      need: [
        'Ein Bluesky-Konto. Konten auf anderen Servern funktionieren auch: Du brauchst dein vollständiges Handle, zum Beispiel name.example.com.',
        'Die Regeln von Bluesky verlangen, bezahlte, gesponserte oder werbliche Beiträge klar als solche zu kennzeichnen, zum Beispiel im Text.',
      ],
      steps: [
        'Öffne im Studio Kanäle und wähle Bluesky. Für ein Konto auf einem anderen Server öffne Bluesky-Konto auf einem anderen Server? und gib dein Handle ein.',
        'Melde dich auf deinem Bluesky-Server an und erlaube den Zugriff.',
        'Du kommst zurück ins Studio, und das Konto erscheint unter Meine Kanäle.',
      ],
      check: [
        'Das Handle unter Meine Kanäle ist deins.',
      ],
      errors: [
        { problem: 'Für dieses Handle wurde kein Bluesky-Konto gefunden. Prüfe es, zum Beispiel name.bsky.social.', fix: 'Prüfe, ob das Handle richtig geschrieben ist, zum Beispiel name.bsky.social, und versuche es erneut.' },
        { problem: 'Du hast dich bei einem anderen Bluesky-Konto angemeldet als angegeben. Verbinde erneut und melde dich bei diesem Konto an.', fix: 'Der Server hat dich bei einem anderen Konto angemeldet als dem Handle, das du eingegeben hast. Melde dich dort ab oder gib das Handle des Kontos ein, das du benutzt hast.' },
        { problem: 'Bluesky akzeptiert Videos bis 300 MB und bis 10 Minuten.', fix: 'Das Video liegt über dieser Grenze. Kürze oder komprimiere es und lade es erneut hoch.' },
      ],
      disconnect: [
        'Kanäle, Trennen neben dem Konto. Damit endet auch unsere Sitzung auf deinem Bluesky-Server.',
      ],
    },
    threads: {
      name: 'Threads',
      summary: 'Videos mit Text in deinem Threads-Profil veröffentlichen.',
      need: [
        'Ein Threads-Profil. Du erstellst es in der Threads-App mit deinem Instagram-Konto.',
      ],
      steps: [
        'Öffne im Studio Kanäle und wähle Threads.',
        'Melde dich im geöffneten Fenster bei Threads an und erlaube den Zugriff auf dein Profil und das Veröffentlichen.',
        'Du kehrst ins Studio zurück und das Profil erscheint unter Meine Kanäle als @Name mit Bild.',
      ],
      check: [
        'Der @Name unter Meine Kanäle ist deiner.',
        'Wenn du ein Video hinzufügst, zählt der Editor den Text bis 500 Zeichen und bittet dich zu bestätigen, dass der Beitrag öffentlich ist.',
        'Nach dem Veröffentlichen steht im Verlauf ein Link zum Beitrag auf Threads.',
      ],
      errors: [
        { problem: 'Erneut verbinden', fix: 'Threads akzeptiert unseren Zugriff nicht mehr: Er ist abgelaufen oder die App wurde in den Threads-Einstellungen entfernt. Klicke neben dem Profil auf Erneut verbinden und melde dich wieder an.' },
        { problem: 'Threads akzeptiert MP4- und MOV-Videos bis 1 GB und bis 5 Minuten.', fix: 'Kürze oder komprimiere das Video oder exportiere es als MP4 und wähle es erneut.' },
        { problem: 'Der Text ist länger als 500 Zeichen.', fix: 'Threads erlaubt 500 Zeichen pro Beitrag, der Zähler unter dem Text zeigt, wie viele übrig sind. Kürze Titel und Beschreibung.' },
      ],
      disconnect: [
        'Kanäle, Trennen neben dem Profil. Du kannst die App auch in Threads entfernen: Einstellungen, Konto, Website-Berechtigungen.',
      ],
    },
    linkedin: {
      name: 'LinkedIn',
      summary: 'Videos mit Text in deinem persönlichen LinkedIn-Profil veröffentlichen.',
      need: [
        'Ein persönliches LinkedIn-Profil. Unternehmensseiten lassen sich noch nicht verbinden.',
      ],
      steps: [
        'Öffne im Studio Kanäle und wähle LinkedIn.',
        'Melde dich im geöffneten Fenster bei LinkedIn an und erlaube den Zugriff auf Name und Foto und das Posten in deinem Namen.',
        'Du kehrst ins Studio zurück und das Profil erscheint unter Meine Kanäle mit deinem Namen und Foto.',
      ],
      check: [
        'Der Name unter Meine Kanäle ist deiner.',
        'Wenn du ein Video hinzufügst, zählt der Editor den Text bis 3000 Zeichen und bittet dich zu bestätigen, dass der Beitrag in deinem Profil öffentlich ist.',
        'Nach dem Veröffentlichen steht im Verlauf ein Link zum Beitrag auf LinkedIn.',
      ],
      errors: [
        { problem: 'Erneut verbinden', fix: 'Der LinkedIn-Zugriff gilt 60 Tage und läuft dann ab. Er endet auch, wenn du die App in den LinkedIn-Einstellungen entfernst. Klicke neben dem Profil auf Erneut verbinden und melde dich wieder an.' },
        { problem: 'LinkedIn akzeptiert MP4-Videos von 75 KB bis 500 MB und von 3 Sekunden bis 30 Minuten.', fix: 'Exportiere das Video als MP4, kürze oder komprimiere es auf diese Grenzen und wähle es erneut.' },
        { problem: 'Der Text ist länger als 3000 Zeichen.', fix: 'LinkedIn erlaubt 3000 Zeichen pro Beitrag, der Zähler unter dem Text zeigt, wie viele übrig sind. Kürze Titel und Beschreibung.' },
      ],
      disconnect: [
        'Kanäle, Trennen neben dem Profil. Du kannst die App auch in LinkedIn auf der Seite der erlaubten Dienste entfernen: linkedin.com/psettings/permitted-services.',
      ],
    },
    pinterest: {
      name: 'Pinterest',
      summary: 'Videos als Pins auf einer öffentlichen Pinnwand deines Pinterest-Unternehmenskontos veröffentlichen.',
      need: [
        'Ein Pinterest-Unternehmenskonto. Pinterest gibt Apps wie unserer keinen Zugriff auf die Pinnwände persönlicher Konten, verbinde also ein Unternehmenskonto. Es ist kostenlos, und du kannst in den Pinterest-Einstellungen dazu wechseln.',
        'Mindestens eine öffentliche Pinnwand. Der Pin mit dem Video erscheint auf der Pinnwand, die du für jedes Video wählst, und die Liste zeigt nur öffentliche Pinnwände.',
        'Pinterest lässt sich im Web-Studio und in der Handy-App verbinden. Diese Anleitung folgt dem Studio, in dem du für jedes Video die Pinnwand wählst.',
      ],
      steps: [
        'Öffne im Studio Kanäle und wähle Pinterest.',
        'Melde dich im geöffneten Fenster bei Pinterest an und erlaube den Zugriff. Wir erhalten deine Konto-ID, deinen Nutzernamen und dein Profilbild und lesen deine Pinnwände, damit du für jedes Video eine wählen kannst.',
        'Du kehrst ins Studio zurück und das Profil erscheint unter Meine Kanäle.',
      ],
      check: [
        'Unter Meine Kanäle steht das Profil, mit dem du dich bei Pinterest angemeldet hast.',
        'Wenn du ein Video hinzufügst, zeigt das Formular deine öffentlichen Pinnwände. Wähle eine und bestätige, dass ein Pin mit diesem Video darauf veröffentlicht wird.',
        'Nach dem Veröffentlichen steht im Verlauf ein Link zum Pin.',
      ],
      errors: [
        { problem: 'Dein Pinterest-Profil hat keine öffentliche Pinnwand. Erstelle eine auf Pinterest und verbinde dich erneut.', fix: 'Pins landen nur auf öffentlichen Pinnwänden, geheime zählen nicht. Erstelle auf Pinterest eine öffentliche Pinnwand oder mache eine bestehende öffentlich und wähle dann unter Kanäle erneut Pinterest.' },
        { problem: 'Kanal nicht verbunden. Prüfe die Kontoberechtigungen und versuche es erneut.', fix: 'Eine bekannte Ursache: Das Pinterest-Konto ist ein persönliches Konto. Wandle es in den Pinterest-Einstellungen in ein Unternehmenskonto um und verbinde es erneut. Prüfe auch, ob du im Pinterest-Fenster den Zugriff erlaubt hast.' },
        { problem: 'Pinterest akzeptiert MP4- und MOV-Videos von 4 Sekunden bis 15 Minuten.', fix: 'Das Formular lässt keine andere Datei durch. Exportiere das Video als MP4, kürze es auf diese Grenzen und wähle es erneut.' },
        { problem: 'Kürze die Beschreibung für diese Plattform.', fix: 'Pinterest erlaubt 500 Zeichen in der Beschreibung und 100 im Titel, getrennt gezählt. Der Zähler unter dem Text zeigt, wie viele übrig sind.' },
        { problem: 'Verbinde das Pinterest-Profil erneut.', fix: 'Das Studio konnte deine Pinnwände mit dem aktuellen Zugriff nicht laden, zum Beispiel weil die App in den Pinterest-Einstellungen entfernt wurde. Klicke unter Meine Kanäle neben dem Profil auf Erneut verbinden und melde dich wieder an.' },
      ],
      disconnect: [
        'Kanäle, Trennen neben dem Profil. Das Studio löscht seinen Zugriff auf das Profil und die dafür geplanten Videos. Bereits veröffentlichte Pins bleiben auf Pinterest.',
        'Pinterest kann die App danach weiter in deinem Konto anzeigen. Um sie auch dort zu entfernen, öffne die Pinterest-Einstellungen und den Bereich Sicherheit, in dem die verbundenen Apps stehen.',
      ],
    },
    mastodon: {
      name: 'Mastodon',
      summary: 'Videos mit Text für dein Konto auf mastodon.social planen.',
      need: [
        'Ein Konto auf mastodon.social. Konten auf anderen Mastodon-Servern verbindet das Studio nicht.',
        'Ein Video in MP4, MOV oder WebM bis 2 GB. mastodon.social hat zusätzlich eigene Grenzen für Größe und Format von Videos.',
        'Die Handy-App verbindet auch Konten auf anderen Mastodon-Servern und veröffentlicht jedes Video aus der App als Öffentlich. Halte dich an die Regeln des Servers, auf dem dein Konto liegt.',
        'Halte dich an die Regeln des Servers mastodon.social, kennzeichne KI-generierte Medien und nenne die Urheber fremder Inhalte.',
      ],
      steps: [
        'Öffne im Studio Kanäle und klicke im Bereich Mastodon auf Verbinden.',
        'Melde dich auf mastodon.social an und erlaube den Zugriff auf dein Profil, das Hochladen von Medien und das Veröffentlichen von Beiträgen.',
        'Du kehrst ins Studio zurück und das Konto erscheint im Bereich Mastodon mit seinem Namen, zum Beispiel @name@mastodon.social.',
        'Zum Posten öffnest du unter dem Konto Video planen. Wähle das Video, schreibe den Beitragstext (bis 500 Zeichen) und die Videobeschreibung (bis 1500 Zeichen), lege einen Zeitpunkt mindestens 5 Minuten in der Zukunft fest und wähle die Sichtbarkeit: Follower, Nicht gelistet oder Öffentlich. Anfangs ist Follower ausgewählt.',
        'Klicke auf Video vorbereiten und warte, bis der Upload fertig ist. Klicke danach auf Planung bestätigen. Zwischen beiden Schritten hast du 30 Minuten Zeit.',
      ],
      check: [
        'Im Bereich Mastodon steht eine Zeile mit dem Namen des Kontos, zum Beispiel @name@mastodon.social. Das Studio fragt den Namen bei mastodon.social ab, sobald du Kanäle öffnest. Kommt keine Antwort, zeigt die Zeile mastodon.social · # und die Nummer des Kontos.',
        'Nach Planung bestätigen zeigt das Studio Geplant mit dem Datum und der Nummer des geplanten Beitrags.',
        'Den Zeitplan speichert mastodon.social selbst, deshalb erscheint das Video weder im Kalender noch im Verlauf des Studios. Zum Absagen klickst du auf Geplantes Video absagen. Für ein weiteres Video klickst du auf Neu beginnen: Videos, die noch warten, wandern in die Liste Geplant unter dem Formular und bleiben dort auch nach dem Neuladen der Seite. Die Liste wird in diesem Browser gespeichert, ein auf einem anderen Gerät geplantes Video sagst du deshalb direkt auf mastodon.social ab.',
      ],
      errors: [
        { problem: 'Der Kanal ist bereits mit einem anderen TubeForge-Profil verbunden.', fix: 'Dieses mastodon.social-Konto ist mit einem anderen TubeForge-Profil verbunden. Trenne es dort und verbinde es danach hier.' },
        { problem: 'Wähle ein Video und einen Zeitpunkt mindestens fünf Minuten in der Zukunft.', fix: 'Das Studio nimmt MP4-, MOV- und WebM-Dateien bis 2 GB und einen Zeitpunkt, der mindestens 5 Minuten in der Zukunft liegt. Dieselbe Meldung erscheint, wenn seit Video vorbereiten mehr als 30 Minuten vergangen sind oder bis zum gewählten Zeitpunkt weniger als 5 Minuten bleiben: Bereite das Video erneut vor und wähle bei Bedarf einen späteren Zeitpunkt.' },
        { problem: 'Das Video wird verarbeitet. Prüfe es erneut, um die Planung abzuschließen.', fix: 'mastodon.social verarbeitet das Video noch. Warte kurz und klicke erneut auf Planung bestätigen.' },
        { problem: 'Bestätigung fehlgeschlagen. Versuche es erneut.', fix: 'mastodon.social hat den Schritt nicht bestätigt. Der Server lehnt Videos ab, die seine Grenzen für Größe und Format überschreiten, und jeden Schritt, wenn du der App in deinem Mastodon-Konto den Zugriff entzogen hast. Versuche es erneut. Kommt die Meldung wieder, komprimiere das Video oder verbinde das Konto über Weiteren hinzufügen neu. Außerdem nimmt das Studio höchstens 10 Videos in 10 Minuten zur Vorbereitung an.' },
        { problem: 'Aufhebung unbestätigt. Prüfe deine geplanten Beiträge auf Mastodon.', fix: 'mastodon.social hat nicht bestätigt, dass der Beitrag aus dem Zeitplan entfernt wurde. Das Video kann also noch erscheinen. Klicke erneut auf Geplantes Video absagen.' },
        { problem: 'Die Trennung konnte nicht bestätigt werden. Lade die Seite neu und versuche es erneut.', fix: 'Das Studio entfernt das Konto erst, wenn mastodon.social bestätigt, dass unser Zugriff beendet ist. Diesmal kam keine Bestätigung, deshalb steht das Konto weiter in der Liste. Lade die Seite neu und klicke erneut auf Trennen.' },
      ],
      disconnect: [
        'Kanäle, Trennen neben dem Konto im Bereich Mastodon. Das Studio beendet zuerst seinen Zugriff auf mastodon.social und entfernt das Konto erst danach aus der Liste.',
        'Das Trennen sagt bereits geplante Videos nicht ab. Soll ein Video nicht erscheinen, sage es vor dem Trennen ab.',
      ],
    },
    vimeo: {
      name: 'Vimeo',
      summary: 'Videos direkt aus dem Studio in dein Vimeo-Konto hochladen und festlegen, wer sie ansehen darf.',
      need: [
        'Ein Vimeo-Konto. Uploads belegen seinen Speicherplatz und sein wöchentliches Upload-Kontingent, beides legt dein Vimeo-Tarif fest.',
        'Ein Video im Format MP4, MOV oder M4V bis 2 GB.',
        'Vimeo funktioniert nur im Web-Studio, und das Video erscheint, sobald du es veröffentlichst: Das Studio plant keine Vimeo-Uploads.',
      ],
      steps: [
        'Öffne im Studio Kanäle und scrolle zum Vimeo-Block unter den Netzwerken. Klicke auf Verbinden.',
        'Melde dich im geöffneten Fenster bei Vimeo an und erlaube den Zugriff. Wir erhalten deine Konto-ID, deinen Namen und ein Zugriffstoken für Uploads.',
        'Du kehrst ins Studio zurück und das Konto erscheint im Vimeo-Block mit seiner Nummer, zum Beispiel Vimeo · #12345.',
      ],
      check: [
        'Öffne unter dem Konto Video veröffentlichen, wähle die Datei und gib einen Titel mit bis zu 128 Zeichen und auf Wunsch eine Beschreibung mit bis zu 5000 Zeichen ein.',
        'Wähle unter Wer darf es ansehen Alle, Alle mit dem Link oder Nur ich, klicke auf Video vorbereiten, sieh dir die Zusammenfassung des Studios an und klicke auf Auf Vimeo veröffentlichen.',
        'Das Studio meldet, dass das Video hochgeladen ist, und zeigt Auf Vimeo öffnen. Der Link funktioniert, sobald Vimeo die Verarbeitung beendet hat, meist nach einigen Minuten.',
      ],
      errors: [
        { problem: 'Wähle ein Video im Format MP4, MOV oder M4V bis 2 GB.', fix: 'Exportiere das Video in einem dieser Formate oder komprimiere es auf unter 2 GB und wähle es erneut.' },
        { problem: 'In deinem Vimeo-Konto ist kein Speicherplatz oder kein wöchentliches Upload-Kontingent mehr frei.', fix: 'Beides legt dein Vimeo-Tarif fest. Gib auf Vimeo Speicher frei, warte auf das neue Wochenkontingent oder wechsle in einen größeren Tarif.' },
        { problem: 'Dein Vimeo-Tarif erlaubt keine Videos, die nur über den Link sichtbar sind. Wähle eine andere Option.', fix: 'Alle mit dem Link gibt es nicht in jedem Vimeo-Tarif. Wähle Alle oder Nur ich und bereite das Video erneut vor.' },
        { problem: 'Vimeo hat den Upload nicht bestätigt. Prüfe deine Videos auf Vimeo, bevor du es erneut versuchst.', fix: 'Das Video ist womöglich trotzdem bei Vimeo angekommen. Öffne deine Videos auf Vimeo: Ist es da, veröffentliche es nicht noch einmal, sonst entsteht eine Kopie.' },
        { problem: 'Zu viele Versuche. Versuche es in ein paar Minuten erneut.', fix: 'Das Studio begrenzt, wie oft ein Konto Videos vorbereitet und veröffentlicht. Warte ein paar Minuten und klicke erneut.' },
        { problem: 'Verbinde Vimeo erneut.', fix: 'Vimeo akzeptiert den Zugriff des Studios nicht mehr, zum Beispiel weil die App in den Vimeo-Einstellungen entfernt wurde. Klicke neben dem Konto auf Vom Studio trennen, dann auf Verbinden, und melde dich wieder an.' },
      ],
      disconnect: [
        'Klicke im Vimeo-Block neben dem Konto auf Vom Studio trennen und bestätige. Das Studio löscht sein Zugriffstoken. Veröffentlichte Videos bleiben auf Vimeo.',
        'Vimeo zeigt die App danach weiter in deinem Konto an. Entfernen kannst du sie unter vimeo.com/settings/apps; dorthin führt auch der Link Zugriff bei Vimeo verwalten unter dem Block, solange das Konto verbunden ist.',
      ],
    },
    ...deAppGuides,
  },
};
