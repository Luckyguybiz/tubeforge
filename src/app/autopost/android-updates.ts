import release from './android-build.json';

// Compare Android version codes so a new build of the same version is still found.
const settings = {
  customLinkFilterRegex: '^https://tubeforge\\.co/downloads/autopost/AutoPost-[0-9]+(?:\\.[0-9]+)*-[0-9]+\\.apk$',
  versionExtractionRegEx: '-([0-9]+)\\.apk$',
  matchGroupToUse: '$1',
  useVersionCodeAsOSVersion: true,
  allowedSigningCertHashes: release.signerSha256.toUpperCase().match(/.{2}/g)!.join(':'),
};

const app = {
  id: 'co.tubeforge.autopost',
  url: 'https://tubeforge.co/autopost',
  author: 'TubeForge',
  name: 'Auto Post Scheduler',
  additionalSettings: JSON.stringify(settings),
};

export const obtainiumImportUrl = 'obtainium://app/' + encodeURIComponent(JSON.stringify(app));
