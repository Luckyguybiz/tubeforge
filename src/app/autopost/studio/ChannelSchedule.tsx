'use client';
import type { StudioLanguage } from '../market-locales';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CalendarDays, Pause, Plus, X } from 'lucide-react';
import { rulesKey, type Rules } from '@/lib/autopost/slots';
import { DAY, isValidTimeZone } from '@/lib/autopost/time';
import { platformLabel, StudioError, studioRequest, type StudioChannel } from './studio-api';

const copy = {
  ru: {
    title: 'Расписание канала', days: 'Дни публикации', times: 'Время выхода', add: 'Добавить время', remove: 'Убрать время',
    zone: 'Часовой пояс канала', limit: 'Роликов в день', gap: 'Мин. интервал, мин',
    scope: 'При сохранении будущие ролики этого канала будут распределены по новым правилам.',
    pause: 'Пауза публикаций', active: 'Без паузы', resume: 'Возобновить публикации', until: 'До',
    durations: ['На 24 часа', 'На 3 дня', 'На неделю'], pauseHint: 'Ролики, попавшие в паузу, перейдут на следующие свободные слоты.',
    offPauseHint: 'Расписание выключено. Ролики, запланированные на этот период, вернутся в запас.',
    resumeHint: 'Уже перенесённые ролики сохранят своё время.',
    save: 'Сохранить расписание', busy: 'Сохраняем', cancel: 'Отмена', close: 'Закрыть',
    noDays: 'Выберите хотя бы один день публикации.', badTimes: 'Укажите разное время для каждого выхода.',
    badZone: 'Выберите действующий часовой пояс, например Asia/Almaty.',
    stale: 'Расписание изменилось на другом устройстве. Загрузите его перед редактированием.',
    reload: 'Загрузить текущее расписание', fail: 'Не удалось подтвердить изменения. Попробуйте ещё раз.',
    unavailable: 'Этот канал сейчас недоступен в веб-студии.', noSlots: 'Добавьте хотя бы одно время выхода.',
    dayNames: ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'],
    shortDays: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
  },
  en: {
    title: 'Channel schedule', days: 'Publishing days', times: 'Publishing times', add: 'Add time', remove: 'Remove time',
    zone: 'Channel time zone', limit: 'Videos per day', gap: 'Minimum gap, minutes',
    scope: 'Saving these rules reschedules this channel’s upcoming videos.',
    pause: 'Publishing pause', active: 'No pause', resume: 'Resume publishing', until: 'Until',
    durations: ['For 24 hours', 'For 3 days', 'For a week'], pauseHint: 'Videos due during the pause move to the next available slots.',
    offPauseHint: 'Scheduling is off. Videos due during the pause return to stock.',
    resumeHint: 'Videos already moved keep their new times.',
    save: 'Save schedule', busy: 'Saving', cancel: 'Cancel', close: 'Close',
    noDays: 'Select at least one publishing day.', badTimes: 'Choose a different time for each slot.',
    badZone: 'Choose a valid time zone, for example America/New_York.',
    stale: 'This schedule changed on another device. Load the current rules before editing.',
    reload: 'Load current schedule', fail: 'Could not confirm the changes. Please try again.',
    unavailable: 'This channel is currently unavailable in the web studio.', noSlots: 'Add at least one publishing time.',
    dayNames: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    shortDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  },
  es: {
    title: "Calendario del canal", days: "Días de publicación", times: "Horas de publicación", add: "Añadir hora", remove: "Quitar hora",
    zone: "Zona horaria del canal", limit: "Vídeos por día", gap: "Intervalo mínimo en minutos",
    scope: "Al guardar estas reglas, los próximos vídeos del canal recibirán nuevos horarios.",
    pause: "Pausa de publicaciones", active: "Sin pausa", resume: "Reanudar publicaciones", until: "Hasta",
    durations: ["Durante 24 horas", "Tres días", "Una semana"], pauseHint: "Los vídeos previstos durante la pausa pasarán a los siguientes horarios libres.",
    offPauseHint: "La programación está desactivada. Los vídeos previstos durante la pausa volverán a la reserva.",
    resumeHint: "Los vídeos ya trasladados conservarán su nuevo horario.",
    save: "Guardar calendario", busy: "Guardando", cancel: "Cancelar", close: "Cerrar",
    noDays: "Elige al menos un día de publicación.", badTimes: "Elige una hora distinta para cada horario.",
    badZone: "Elige una zona horaria válida, por ejemplo Europe/Madrid.",
    stale: "El calendario cambió en otro dispositivo. Carga las reglas actuales antes de editar.",
    reload: "Cargar calendario actual", fail: "No se pudieron confirmar los cambios. Inténtalo de nuevo.",
    unavailable: "Este canal no está disponible en el estudio web.", noSlots: "Añade al menos una hora de publicación.",
    dayNames: ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"],
    shortDays: ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"],
  },
  "pt-br": {
    title: "Agenda do canal", days: "Dias de publicação", times: "Horários de publicação", add: "Adicionar horário", remove: "Remover horário",
    zone: "Fuso horário do canal", limit: "Vídeos por dia", gap: "Intervalo mínimo em minutos",
    scope: "Salvar estas regras redistribui os próximos vídeos do canal na agenda.",
    pause: "Pausa nas publicações", active: "Sem pausa", resume: "Retomar publicações", until: "Até",
    durations: ["Por 24 horas", "Por 3 dias", "Por uma semana"], pauseHint: "Vídeos previstos para a pausa passarão para os próximos horários livres.",
    offPauseHint: "O agendamento está desativado. Os vídeos previstos para a pausa voltam à reserva.",
    resumeHint: "Os vídeos já reagendados mantêm os novos horários.",
    save: "Salvar agenda", busy: "Salvando", cancel: "Cancelar", close: "Fechar",
    noDays: "Escolha pelo menos um dia de publicação.", badTimes: "Escolha horários diferentes para cada publicação.",
    badZone: "Escolha um fuso horário válido, por exemplo America/Sao_Paulo.",
    stale: "A agenda mudou em outro dispositivo. Carregue as regras atuais antes de editar.",
    reload: "Carregar agenda atual", fail: "Não foi possível confirmar as alterações. Tente novamente.",
    unavailable: "Este canal não está disponível no estúdio web.", noSlots: "Adicione pelo menos um horário de publicação.",
    dayNames: ["Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado", "Domingo"],
    shortDays: ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"],
  },
  de: {
    title: "Kanalzeitplan", days: "Veröffentlichungstage", times: "Uhrzeiten", add: "Uhrzeit hinzufügen", remove: "Uhrzeit entfernen",
    zone: "Zeitzone des Kanals", limit: "Videos pro Tag", gap: "Mindestabstand in Minuten",
    scope: "Beim Speichern werden die nächsten Videos dieses Kanals neu eingeplant.",
    pause: "Veröffentlichungspause", active: "Keine Pause", resume: "Veröffentlichung fortsetzen", until: "Bis",
    durations: ["Für 24 Stunden", "Für 3 Tage", "Für eine Woche"], pauseHint: "Videos, die in die Pause fallen, rücken auf die nächsten freien Termine.",
    offPauseHint: "Der Zeitplan ist ausgeschaltet. Während der Pause fällige Videos gehen zurück in den Vorrat.",
    resumeHint: "Bereits verschobene Videos behalten ihren neuen Termin.",
    save: "Zeitplan speichern", busy: "Wird gespeichert", cancel: "Abbrechen", close: "Schließen",
    noDays: "Wähle mindestens einen Veröffentlichungstag.", badTimes: "Wähle für jeden Termin eine andere Uhrzeit.",
    badZone: "Wähle eine gültige Zeitzone, etwa Europe/Berlin.",
    stale: "Der Zeitplan wurde auf einem anderen Gerät geändert. Lade vor dem Bearbeiten die aktuellen Regeln.",
    reload: "Aktuellen Zeitplan laden", fail: "Die Änderungen konnten nicht bestätigt werden. Versuche es erneut.",
    unavailable: "Dieser Kanal ist im Web-Studio derzeit nicht verfügbar.", noSlots: "Füge mindestens eine Uhrzeit hinzu.",
    dayNames: ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"],
    shortDays: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"],
  },
  fr: {
    title: "Calendrier de la chaîne", days: "Jours de publication", times: "Heures de publication", add: "Ajouter un horaire", remove: "Retirer l’horaire",
    zone: "Fuseau horaire de la chaîne", limit: "Vidéos par jour", gap: "Intervalle minimal en minutes",
    scope: "L’enregistrement de ces règles reprogramme les prochaines vidéos de cette chaîne.",
    pause: "Pause des publications", active: "Aucune pause", resume: "Reprendre les publications", until: "Jusqu’au",
    durations: ["Pendant 24 heures", "Pendant 3 jours", "Pendant une semaine"], pauseHint: "Les vidéos prévues pendant la pause seront déplacées vers les prochains créneaux libres.",
    offPauseHint: "La programmation est désactivée. Les vidéos prévues pendant la pause retournent en réserve.",
    resumeHint: "Les vidéos déjà déplacées conservent leur nouvel horaire.",
    save: "Enregistrer le calendrier", busy: "Enregistrement", cancel: "Annuler", close: "Fermer",
    noDays: "Choisissez au moins un jour de publication.", badTimes: "Choisissez une heure différente pour chaque créneau.",
    badZone: "Choisissez un fuseau horaire valide, par exemple Europe/Paris.",
    stale: "Le calendrier a été modifié sur un autre appareil. Chargez les règles actuelles avant de le modifier.",
    reload: "Charger le calendrier actuel", fail: "Impossible de confirmer les modifications. Réessayez.",
    unavailable: "Cette chaîne est actuellement indisponible dans le studio web.", noSlots: "Ajoutez au moins un horaire de publication.",
    dayNames: ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"],
    shortDays: ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"],
  },
};
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2854ec]';
const field = 'min-h-11 min-w-0 w-full rounded-lg border border-[#cbd6e6] bg-white px-3 text-base text-[#15203a] ' + focus;
const zoneSuggestions = [...new Set(['UTC', ...(Intl.supportedValuesOf?.('timeZone') ?? [])])];

export function ChannelSchedule({ channel, lang, close, saved }: {
  channel: StudioChannel; lang: StudioLanguage; close: () => void; saved: (settings: Pick<StudioChannel, 'rules' | 'pausedUntil'>) => void;
}) {
  const c = copy[lang];
  const dialog = useRef<HTMLDialogElement>(null);
  const inFlight = useRef(false);
  const [expected, setExpected] = useState(channel.rules);
  const [draft, setDraft] = useState(channel.rules);
  const [expectedPause, setExpectedPause] = useState(channel.pausedUntil ?? null);
  const [pauseChoice, setPauseChoice] = useState('current');
  const [pauseUntil, setPauseUntil] = useState(expectedPause);
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState('');
  const apiPath = '/channels/' + encodeURIComponent(channel.id) + '/rules';
  const rulesChanged = rulesKey(expected) !== rulesKey(draft);
  const pauseChanged = pauseUntil !== expectedPause;
  const dirty = rulesChanged || pauseChanged;
  const pauseTime = (date: string) => new Intl.DateTimeFormat(lang, {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZoneName: 'short', timeZone: expected.timezone,
  }).format(new Date(date));
  const duplicate = new Set(draft.slotTimes).size !== draft.slotTimes.length;

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);

  async function change(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || (!stale && !dirty)) return;
    const rules = { ...draft, timezone: draft.timezone.trim() };
    if (!stale && rulesChanged) {
      if (!rules.weekdays.length) { setError(c.noDays); return; }
      if (!rules.slotTimes.length) { setError(c.noSlots); return; }
      if (duplicate) { setError(c.badTimes); return; }
      if (!isValidTimeZone(rules.timezone)) { setError(c.badZone); return; }
    }
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await studioRequest<Pick<StudioChannel, 'rules' | 'pausedUntil'>>(apiPath, stale ? {} : {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
          ...(rulesChanged ? { rules, expected } : {}),
          ...(pauseChanged ? { pause: { until: pauseUntil, expected: expectedPause } } : {}),
        }),
      });
      if (stale) {
        setExpected(result.rules);
        setDraft(result.rules);
        setExpectedPause(result.pausedUntil);
        setPauseUntil(result.pausedUntil);
        setPauseChoice('current');
        setStale(false);
      } else {
        saved(result);
      }
    } catch (failure) {
      const code = failure instanceof StudioError ? failure.code : '';
      if (code === 'rules_changed' || code === 'pause_changed') { setStale(true); setError(c.stale); }
      else setError(code === 'platform_unavailable' || code === 'channel_not_found' ? c.unavailable : c.fail);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <dialog ref={dialog} lang={lang} aria-labelledby="studio-rules-title" onCancel={e => { e.preventDefault(); if (!inFlight.current) close(); }}
    className="studio-compose fixed inset-0 m-auto max-h-[92dvh] w-[min(94vw,550px)] overflow-y-auto rounded-2xl border border-[#dbe3f1] bg-white p-0 text-[#15203a] shadow-xl backdrop:bg-[#15203a]/40">
    <div className="flex items-start justify-between gap-4 border-b border-[#e3e9f2] px-5 py-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <CalendarDays size={22} className="shrink-0 text-[#2854ec]" aria-hidden />
        <div className="min-w-0"><h2 id="studio-rules-title" className="!text-xl font-semibold tracking-tight">{c.title}</h2>
          <p className="mt-0.5 break-words text-sm text-[#526078]">{channel.title} · {platformLabel[channel.platform]}</p>
        </div>
      </div>
      <button type="button" aria-label={c.close} disabled={busy} onClick={close} className={'grid size-9 shrink-0 place-items-center rounded-lg hover:bg-[#edf2ff] ' + focus}><X size={18} aria-hidden /></button>
    </div>
    <form onSubmit={e => void change(e)} className="px-5 pb-5 pt-4 sm:px-6">
      <fieldset disabled={busy || stale} className="min-w-0 space-y-4" onChange={() => setError('')}>
        <div className="rounded-xl bg-[#f3f6fb] p-3">
          <label className="grid gap-2 text-sm font-semibold">
            <span className="inline-flex items-center gap-2"><Pause size={15} aria-hidden />{c.pause}</span>
            <select className={field} value={pauseChoice} onChange={event => {
              const choice = event.target.value;
              setPauseChoice(choice);
              setPauseUntil(choice === 'current' ? expectedPause : choice === 'resume' ? null : new Date(Date.now() + Number(choice) * DAY).toISOString());
            }}>
              <option value="current">{expectedPause ? c.until + ' ' + pauseTime(expectedPause) : c.active}</option>
              {[1, 3, 7].map((days, i) => <option key={days} value={days}>{c.durations[i]}</option>)}
              {expectedPause && <option value="resume">{c.resume}</option>}
            </select>
          </label>
          {pauseChanged && <p role="status" className="mt-2 text-sm leading-relaxed text-[#526078]">
            {pauseUntil ? c.until + ' ' + pauseTime(pauseUntil) + '. ' + (channel.autopostEnabled === false ? c.offPauseHint : c.pauseHint) : c.resumeHint}
          </p>}
        </div>
        <fieldset className="min-w-0"><legend className="mb-2 text-sm font-semibold">{c.days}</legend>
          <div className="grid grid-cols-7 gap-1">
            {c.shortDays.map((name, i) => {
              const selected = draft.weekdays.includes(i);
              return <button key={i} type="button" aria-label={c.dayNames[i]} aria-pressed={selected}
                onClick={() => { setError(''); setDraft({ ...draft, weekdays: selected ? draft.weekdays.filter(d => d !== i) : [...draft.weekdays, i] }); }}
                className={'min-h-11 min-w-0 rounded-lg border text-xs font-semibold transition-colors motion-reduce:transition-none ' + focus + (selected ? ' border-[#2854ec] bg-[#2854ec] text-white' : ' border-[#d6dfed] bg-white text-[#526078] hover:bg-[#f3f6fb]')}>
                {name}
              </button>;
            })}
          </div>
        </fieldset>
        <fieldset className="min-w-0"><legend className="mb-2 text-sm font-semibold">{c.times}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {draft.slotTimes.map((at, i) => <div key={i} className="flex min-w-0 items-center rounded-lg border border-[#cbd6e6]">
              <input type="time" required value={at} aria-label={c.times + ' ' + (i+1)} onChange={e => setDraft({ ...draft, slotTimes: draft.slotTimes.map((v, j) => i === j ? e.target.value : v) })}
                className={'min-h-11 min-w-0 flex-1 rounded-lg bg-white pl-2 text-sm tabular-nums ' + focus} />
              <button type="button" aria-label={c.remove + ' ' + (at || String(i+1))} disabled={draft.slotTimes.length === 1}
                onClick={() => { setError(''); setDraft({ ...draft, slotTimes: draft.slotTimes.filter((_, j) => i !== j) }); }}
                className={'grid min-h-11 w-8 shrink-0 place-items-center rounded-lg text-[#526078] hover:bg-[#f3f6fb] disabled:opacity-35 ' + focus}><X size={14} aria-hidden /></button>
            </div>)}
            {draft.slotTimes.length < 12 && <button type="button" onClick={() => { setError(''); setDraft({ ...draft, slotTimes: [...draft.slotTimes, ''] }); }}
              className={'inline-flex min-h-11 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-dashed border-[#9fb5d9] px-1 text-xs sm:px-2 sm:text-sm font-semibold text-[#214bbb] hover:bg-[#edf2ff] ' + focus}><Plus size={15} aria-hidden />{c.add}</button>}
          </div>
        </fieldset>
        <label className="grid gap-1.5 text-sm font-semibold">{c.zone}
          <input required maxLength={64} list="studio-rules-zones" value={draft.timezone} autoComplete="off" spellCheck={false} onChange={e => setDraft({ ...draft, timezone: e.target.value })} className={field} />
          <datalist id="studio-rules-zones">{zoneSuggestions.map(zone => <option key={zone} value={zone} />)}</datalist>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col justify-between gap-1.5 text-sm font-semibold">{c.limit}
            <input type="number" min={1} max={10} step={1} required value={Number.isFinite(draft.postsPerDay) ? draft.postsPerDay : ''} onChange={e => setDraft({ ...draft, postsPerDay: e.target.valueAsNumber })} className={field} />
          </label>
          <label className="flex flex-col justify-between gap-1.5 text-sm font-semibold">{c.gap}
            <input type="number" min={0} max={1440} step={1} required value={Number.isFinite(draft.minGapMinutes) ? draft.minGapMinutes : ''} onChange={e => setDraft({ ...draft, minGapMinutes: e.target.valueAsNumber })} className={field} />
          </label>
        </div>
      </fieldset>
      {rulesChanged && <p className="mt-4 text-sm leading-relaxed text-[#526078]">{c.scope}</p>}
      {(error || duplicate) && <p role="alert" className="mt-2 text-sm text-rose-800">{error || c.badTimes}</p>}
      <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-[#e3e9f2] pt-4">
        <button type="button" disabled={busy} onClick={close} className={'min-h-11 rounded-lg px-3 text-sm font-semibold hover:bg-[#edf2ff] ' + focus}>{c.cancel}</button>
        <button type="submit" disabled={busy || (!stale && !dirty)} className={'min-h-11 rounded-lg bg-[#2854ec] px-4 text-sm font-semibold text-white disabled:bg-[#dce4f1] disabled:text-[#526078] ' + focus}>
          {busy ? c.busy : stale ? c.reload : c.save}
        </button>
      </div>
    </form>
  </dialog>;
}
