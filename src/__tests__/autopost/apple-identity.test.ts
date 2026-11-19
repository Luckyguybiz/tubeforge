// @vitest-environment node
import { generateKeyPairSync } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPair, jwtVerify, SignJWT } from 'jose';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const fixture = vi.hoisted(() => ({ publicKey: undefined as CryptoKey | undefined }));
vi.mock('jose', async importOriginal => ({
  ...await importOriginal<typeof import('jose')>(),
  createRemoteJWKSet: () => async () => fixture.publicKey,
}));
import { appleIdentity, appleSecret } from '@/lib/autopost/apple-identity';

describe('Apple sign-in signatures', () => {
  const issuer = 'https://appleid.apple.com';
  const client = 'co.tubeforge.autopost';
  const nonce = 'test-challenge';
  let privateKey: CryptoKey;
  let dir: string;
  beforeAll(async () => {
    dir=await mkdtemp(join(tmpdir(),'aps-identity-'));
    const keys=await generateKeyPair('RS256');
    fixture.publicKey=keys.publicKey;
    privateKey=keys.privateKey;
  });
  afterAll(async()=>{vi.unstubAllEnvs();await rm(dir,{recursive:true,force:true});});
  it('checks native identity and accepts verified Apple relay email',async()=>{
    const token=await new SignJWT({nonce,email:'fixture@privaterelay.appleid.com',email_verified:'true'})
      .setProtectedHeader({alg:'RS256'}).setIssuer(issuer).setAudience(client).setSubject('test-user').setIssuedAt().setExpirationTime('2m').sign(privateKey);
    expect(await appleIdentity(token,client,nonce)).toEqual({sub:'test-user',email:'fixture@privaterelay.appleid.com'});
    await expect(appleIdentity(token,client,'another-attempt')).rejects.toThrow();
    await expect(appleIdentity(token,'wrong-client',nonce)).rejects.toThrow();
  });
  it('creates a short-lived client secret with the approved team and audience',async()=>{
    const pair=generateKeyPairSync('ec',{namedCurve:'P-256'});
    const path=join(dir,'fixture.p8');
    await writeFile(path,pair.privateKey.export({format:'pem',type:'pkcs8'}),{mode:0o600});
    vi.stubEnv('AUTOPOST_APPLE_IOS_CLIENT_ID',client);
    vi.stubEnv('AUTOPOST_APPLE_TEAM_ID','LOCALTEAM');
    vi.stubEnv('AUTOPOST_APPLE_KEY_ID','LOCALKEY');
    vi.stubEnv('AUTOPOST_APPLE_KEY_PATH',path);
    const {payload,protectedHeader}=await jwtVerify(appleSecret(client),pair.publicKey,{algorithms:['ES256'],issuer:'LOCALTEAM',audience:issuer,subject:client});
    expect(protectedHeader.kid).toBe('LOCALKEY');
    expect(payload.exp!-payload.iat!).toBe(600);
  });
});
