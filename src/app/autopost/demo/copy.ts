import type { MarketLocale } from '../market-locales';

const en = {
  title: 'Try the video scheduler', intro: 'Plan a week with sample videos. Your changes stay in this tab and nothing is published.',
  signIn: 'Open my studio', week: 'Publishing week', chooseDay: 'Choose a day', newVideo: 'Schedule a video',
  edit: 'Edit a scheduled video', clip: 'Sample video', day: 'Publishing day', time: 'Time', add: 'Add to schedule',
  save: 'Save changes', cancel: 'Cancel editing', remove: 'Remove from schedule', saved: 'Schedule updated.', removed: 'Video removed.',
  conflict: 'This channel already has a video at that time. Choose another time.', invalid: 'Check the selected video, day and time.',
  empty: 'No videos scheduled for this day.', loading: 'Loading your sample week', local: 'Local time', range: 'From {start} to {end}',
};
export type DemoWords = typeof en;
export const demoCopy = {
  en,
  ru: {
    title: 'Попробуйте планировщик видео', intro: 'Составьте расписание на неделю из готовых примеров. Изменения останутся в этой вкладке. Ролики никуда не публикуются.',
    signIn: 'Открыть мою студию', week: 'Неделя публикаций', chooseDay: 'Выберите день', newVideo: 'Запланировать ролик',
    edit: 'Изменить публикацию', clip: 'Пример ролика', day: 'День публикации', time: 'Время', add: 'Добавить в расписание',
    save: 'Сохранить изменения', cancel: 'Закрыть без изменений', remove: 'Убрать из расписания', saved: 'Расписание обновлено.', removed: 'Ролик убран.',
    conflict: 'У этого канала уже есть ролик на это время. Выберите другое время.', invalid: 'Проверьте ролик, день и время.',
    empty: 'На этот день пока нет роликов.', loading: 'Загружаем демо-расписание', local: 'Местное время', range: 'От {start} до {end}',
  },
  es: {
    title: 'Prueba el planificador de vídeos', intro: 'Organiza una semana con vídeos de ejemplo. Los cambios se guardan en esta pestaña y no se publica nada.',
    signIn: 'Abrir mi estudio', week: 'Semana de publicaciones', chooseDay: 'Elige un día', newVideo: 'Programar un vídeo',
    edit: 'Editar el vídeo programado', clip: 'Vídeo de ejemplo', day: 'Día de publicación', time: 'Hora', add: 'Añadir al calendario',
    save: 'Guardar cambios', cancel: 'Cancelar edición', remove: 'Quitar del calendario', saved: 'Calendario actualizado.', removed: 'Vídeo eliminado del calendario.',
    conflict: 'Ya hay un vídeo de este canal a esa hora. Elige otra hora.', invalid: 'Comprueba el vídeo, el día y la hora.',
    empty: 'No hay vídeos programados para este día.', loading: 'Cargando la semana de ejemplo', local: 'Hora local', range: 'Del {start} al {end}',
  },
  'pt-br': {
    title: 'Experimente o agendador de vídeos', intro: 'Planeje uma semana com vídeos de exemplo. As alterações ficam nesta aba e nada é publicado.',
    signIn: 'Abrir meu estúdio', week: 'Semana de publicações', chooseDay: 'Escolha um dia', newVideo: 'Agendar vídeo',
    edit: 'Editar vídeo agendado', clip: 'Vídeo de exemplo', day: 'Dia da publicação', time: 'Horário', add: 'Adicionar à agenda',
    save: 'Salvar alterações', cancel: 'Cancelar edição', remove: 'Remover da agenda', saved: 'Agenda atualizada.', removed: 'Vídeo removido da agenda.',
    conflict: 'Este canal já tem um vídeo nesse horário. Escolha outro horário.', invalid: 'Confira o vídeo, o dia e o horário.',
    empty: 'Nenhum vídeo agendado para esse dia.', loading: 'Carregando a semana de exemplo', local: 'Horário local', range: 'De {start} a {end}',
  },
  de: {
    title: 'Probiere den Videoplaner aus', intro: 'Plane eine Woche mit Beispielvideos. Deine Änderungen bleiben in diesem Tab. Es wird nichts veröffentlicht.',
    signIn: 'Mein Studio öffnen', week: 'Veröffentlichungswoche', chooseDay: 'Tag auswählen', newVideo: 'Video einplanen',
    edit: 'Geplantes Video bearbeiten', clip: 'Beispielvideo', day: 'Veröffentlichungstag', time: 'Uhrzeit', add: 'Zum Zeitplan hinzufügen',
    save: 'Änderungen speichern', cancel: 'Bearbeitung abbrechen', remove: 'Aus dem Zeitplan entfernen', saved: 'Zeitplan aktualisiert.', removed: 'Video aus dem Zeitplan entfernt.',
    conflict: 'Für diesen Kanal ist zu dieser Zeit schon ein Video geplant. Wähle eine andere Uhrzeit.', invalid: 'Prüfe das Video, den Tag und die Uhrzeit.',
    empty: 'Für diesen Tag ist noch kein Video geplant.', loading: 'Beispielwoche wird geladen', local: 'Ortszeit', range: 'Vom {start} bis {end}',
  },
  fr: {
    title: 'Essayez le calendrier vidéo', intro: 'Planifiez une semaine avec des vidéos d’exemple. Vos modifications restent dans cet onglet. Rien ne sera publié.',
    signIn: 'Ouvrir mon studio', week: 'Semaine de publication', chooseDay: 'Choisir un jour', newVideo: 'Programmer une vidéo',
    edit: 'Modifier la vidéo programmée', clip: 'Vidéo d’exemple', day: 'Jour de publication', time: 'Heure', add: 'Ajouter au calendrier',
    save: 'Enregistrer les modifications', cancel: 'Annuler la modification', remove: 'Retirer du calendrier', saved: 'Calendrier mis à jour.', removed: 'Vidéo retirée du calendrier.',
    conflict: 'Une vidéo de cette chaîne est déjà prévue à cette heure. Choisissez un autre horaire.', invalid: 'Vérifiez la vidéo, le jour et l’heure.',
    empty: 'Aucune vidéo prévue ce jour-là.', loading: 'Chargement de la semaine d’exemple', local: 'Heure locale', range: 'Du {start} au {end}',
  },
  kk: {
    title: 'Бейне жоспарлағышты қолданып көріңіз', intro: 'Үлгі бейнелерден бір апталық кесте құрыңыз. Өзгерістер осы қойындыда сақталады. Бейнелер жарияланбайды.',
    signIn: 'Студиямды ашу', week: 'Апталық жариялау кестесі', chooseDay: 'Күнді таңдаңыз', newVideo: 'Бейнені жоспарлау',
    edit: 'Жоспарланған бейнені өзгерту', clip: 'Үлгі бейне', day: 'Жариялау күні', time: 'Уақыт', add: 'Кестеге қосу',
    save: 'Өзгерістерді сақтау', cancel: 'Өзгертуден бас тарту', remove: 'Кестеден алып тастау', saved: 'Кесте жаңартылды.', removed: 'Бейне кестеден алынды.',
    conflict: 'Бұл арнада осы уақытқа бейне жоспарланған. Басқа уақытты таңдаңыз.', invalid: 'Бейнені, күнді және уақытты тексеріңіз.',
    empty: 'Бұл күнге жоспарланған бейнелер жоқ.', loading: 'Үлгі кесте жүктелуде', local: 'Жергілікті уақыт', range: '{start} бастап {end} дейін',
  },
} satisfies Record<MarketLocale, DemoWords>;
