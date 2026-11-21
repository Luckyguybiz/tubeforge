import { useRef } from 'react';
import { uploadStudioVideo } from './studio-api';

export const storageFullMessage = {
  "ru": "На сервере недостаточно места. Ролик остался выбранным, попробуйте загрузить его позже.",
  "en": "Not enough space on the server. Your video is still selected. Try uploading it again later.",
  "es": "No hay suficiente espacio en el servidor. Tu vídeo sigue seleccionado. Vuelve a intentar subirlo más tarde.",
  "pt-br": "Espaço insuficiente no servidor. Seu vídeo continua selecionado. Tente enviar novamente mais tarde.",
  "de": "Nicht genug Speicherplatz auf dem Server. Dein Video ist weiterhin ausgewählt. Versuche es später erneut.",
  "fr": "Espace insuffisant sur le serveur. Votre vidéo reste sélectionnée. Réessayez de l’envoyer plus tard.",
} as const;

export function useStudioUpload() {
  const stored = useRef<{ file: File; fileId: string } | null>(null);
  async function upload(file: File, onProgress: (percent: number) => void) {
    if (stored.current?.file === file) return stored.current.fileId;
    const { fileId } = await uploadStudioVideo(file, onProgress);
    stored.current = { file, fileId };
    return fileId;
  }
  function clear() { stored.current = null; }
  return { upload, clear };
}
