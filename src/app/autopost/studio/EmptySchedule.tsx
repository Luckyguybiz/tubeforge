'use client';
import type { StudioLanguage } from '../market-locales';

import { useState } from 'react';
import { FileVideo, Upload } from 'lucide-react';
import { isStudioVideo } from './studio-api';

const copy = {
  ru: { title: 'Запланировать ролик', detail: 'Перетащите готовое видео сюда или выберите файл.', choose: 'Выбрать видео', formats: 'MP4, MOV или WebM, до 2 ГБ', invalid: 'Проверьте формат и размер файла. Выберите одно видео.' },
  en: { title: 'Schedule a video', detail: 'Drop a finished video here or choose a file.', choose: 'Choose video', formats: 'MP4, MOV or WebM, up to 2 GB', invalid: 'Check the file type and size, then choose one video.' },
  es: { title: "Programar un vídeo", detail: "Arrastra un vídeo terminado aquí o elige un archivo.", choose: "Elegir vídeo", formats: "MP4, MOV o WebM, hasta 2 GB", invalid: "Revisa el tipo y el tamaño del archivo y elige un vídeo." },
  "pt-br": { title: "Agendar um vídeo", detail: "Arraste um vídeo pronto para cá ou escolha um arquivo.", choose: "Escolher vídeo", formats: "MP4, MOV ou WebM, até 2 GB", invalid: "Confira o tipo e o tamanho do arquivo e escolha um vídeo." },
  de: { title: "Video einplanen", detail: "Ziehe ein fertiges Video hierher oder wähle eine Datei.", choose: "Video auswählen", formats: "MP4, MOV oder WebM, bis zu 2 GB", invalid: "Prüfe Dateityp und Größe und wähle ein Video aus." },
  fr: { title: "Programmer une vidéo", detail: "Déposez ici une vidéo prête à publier ou choisissez un fichier.", choose: "Choisir une vidéo", formats: "MP4, MOV ou WebM, jusqu’à 2 Go", invalid: "Vérifiez le type et la taille du fichier, puis choisissez une vidéo." },
};

export function EmptySchedule({ lang, create }: { lang: StudioLanguage; create: (file: File) => void }) {
  const c = copy[lang];
  const [over, setOver] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const pick = (files: FileList | null) => {
    if (!files?.length) return;
    if (files.length !== 1 || !isStudioVideo(files[0])) { setInvalid(true); return; }
    setInvalid(false); create(files[0]);
  };
  return <div className="px-4 pb-5 pt-4 sm:px-5">
    <div onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={e => { if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
      onDrop={e => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files); }}
      className={'grid min-h-44 content-center justify-items-start gap-2 rounded-xl border border-dashed px-5 py-5 transition-colors sm:grid-cols-[auto_1fr] sm:items-center sm:gap-x-5 motion-reduce:transition-none ' + (over ? 'border-[#2854ec] bg-[#e3ecff]' : 'border-[#bac8df] bg-[#f6f8fc]')}>
      <FileVideo aria-hidden size={44} strokeWidth={1.25} className="hidden text-[#6481ac] sm:row-span-3 sm:block" />
      <h3 className="!text-xl font-semibold tracking-tight">{c.title}</h3>
      <p className="text-sm leading-relaxed text-[#526078]">{c.detail}</p>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-[#2854ec] px-4 text-sm font-semibold text-white hover:bg-[#2048c6] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#2854ec]"><Upload size={16} aria-hidden />{c.choose}
          <input type="file" aria-label={c.choose} accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm" className="sr-only" onChange={e => { pick(e.target.files); e.target.value = ''; }} /></label>
        <span className="text-xs text-[#526078]">{c.formats}</span>
      </div>
    </div>
    {invalid && <p role="alert" className="mt-2 text-sm text-rose-800">{c.invalid}</p>}
  </div>;
}
