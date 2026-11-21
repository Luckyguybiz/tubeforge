import { useRef } from 'react';
import { uploadStudioVideo } from './studio-api';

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
