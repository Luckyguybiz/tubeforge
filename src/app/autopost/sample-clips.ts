export const sampleClips = [
  { image: 'kitchen-2', channel: 'kitchen', time: '09:30' },
  { image: 'travel-1', channel: 'travel', time: '12:00' },
  { image: 'pets-0', channel: 'pets', time: '18:00' },
  { image: 'kitchen-3', channel: 'kitchen', time: '12:30' },
  { image: 'travel-4', channel: 'travel', time: '17:00' },
  { image: 'pets-3', channel: 'pets', time: '10:00' },
  { image: 'kitchen-1', channel: 'kitchen', time: '13:30' },
] as const;

export type SampleClip = typeof sampleClips[number]['image'];
