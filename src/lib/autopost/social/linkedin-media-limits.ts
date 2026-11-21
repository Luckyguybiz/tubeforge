export function fitsLinkedInFile(ext:string, bytes:number) {
  return ext.toLowerCase() === 'mp4' && bytes >= 75_000 && bytes <= 500_000_000;
}

export function fitsLinkedInDuration(seconds:number | null) {
  return seconds !== null && seconds >= 3 && seconds <= 1800;
}
