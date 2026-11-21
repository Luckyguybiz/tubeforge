import {expect,it} from 'vitest';
import {fitsLinkedInFile,fitsLinkedInDuration} from '@/lib/autopost/social/linkedin-media-limits';

it.each([
  ['MP4',75_000,true], ['mp4',500_000_000,true], ['mp4',74_999,false],
  ['mp4',500_000_001,false], ['mov',80_000,false], ['webm',80_000,false],
] as const)('checks LinkedIn file %s at %i bytes', (ext,bytes,expected)=>{
  expect(fitsLinkedInFile(ext,bytes)).toBe(expected);
});
it.each([[3,true],[1800,true],[2.99,false],[1800.01,false],[null,false]] as const)(
  'checks exact duration %s', (duration,expected)=>expect(fitsLinkedInDuration(duration)).toBe(expected)
);
