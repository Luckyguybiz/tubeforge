// @vitest-environment node
import {afterEach,expect,it,vi} from 'vitest';
import {exchangeLinkedInMemberCode,linkedinMemberAuthorizationUrl} from '@/lib/autopost/social/linkedin-oauth';
const client={clientId:'client',clientSecret:'fixture-only'};
const token={access_token:'access',expires_in:3600};
const grant={active:true,scope:'openid,profile,w_member_social',auth_type:'3L',client_id:'client'};
afterEach(()=>vi.unstubAllGlobals());

it('asks for member posting and identification, then reads the owner directly from LinkedIn',async()=>{
  const url=new URL(linkedinMemberAuthorizationUrl(client.clientId,'unique-state'));
  expect(url.searchParams.get('scope')).toBe('openid profile w_member_social');
  expect(url.searchParams.get('state')).toBe('unique-state');
  const req=vi.fn().mockResolvedValueOnce(Response.json(token)).mockResolvedValueOnce(Response.json(grant))
    .mockResolvedValueOnce(Response.json({sub:'member-id',name:'Demo'}));
  vi.stubGlobal('fetch',req);
  expect(await exchangeLinkedInMemberCode(client,'code')).toMatchObject({remoteId:'member-id',title:'Demo',accessToken:'access',refreshToken:null});
  expect(req.mock.calls[0][1].body.get('redirect_uri')).toBe(url.searchParams.get('redirect_uri'));
  expect(req.mock.calls[2][1]).toMatchObject({headers:{Authorization:'Bearer access'},redirect:'error'});
});
it.each([{...grant,scope:'openid,profile'}, {...grant,active:false}, {...grant,client_id:'other'}, {...grant,auth_type:'2L'}])(
  'stops before reading member data for an unsuitable token', async bad=>{
    const req=vi.fn().mockResolvedValueOnce(Response.json(token)).mockResolvedValueOnce(Response.json(bad));
    vi.stubGlobal('fetch',req);
    await expect(exchangeLinkedInMemberCode(client,'code')).rejects.toThrow();
    expect(req).toHaveBeenCalledTimes(2);
});
