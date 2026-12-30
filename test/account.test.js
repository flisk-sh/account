import { beforeAll, describe, expect, test } from 'bun:test';
import { handle } from '../src/index.js';

let pair, pub, env;
const b64u = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function token(aud, over = {}, now = Date.now()) {
  const payload = b64u(new TextEncoder().encode(JSON.stringify({ login: 'odykyi', id: 4242, aud, iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + 60, ...over })));
  return `${payload}.${b64u(await crypto.subtle.sign('Ed25519', pair.privateKey, new TextEncoder().encode(payload)))}`;
}
beforeAll(async () => {
  pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  pub = b64u(await crypto.subtle.exportKey('raw', pair.publicKey));
  env = { PUBLIC_ORIGIN: 'https://account.flisk.si', LOGIN_ORIGIN: 'https://login.flisk.si', SESSION_SECRET: 'long-secret', LOGIN_PUBLIC_KEY: pub };
});
const get = (path, init = {}, e = env) => handle(new Request('https://account.flisk.si' + path, init), e);
// /auth finishes only a sign-in this browser started: the state in the URL and in its cookie.
const auth = (query = '', init = {}, e = env) => get('/auth?s=st' + query, { ...init, headers: { cookie: '__Host-flisk_account_state=st.%2F' } }, e);
async function signedIn() {
  const r = await auth('&flisk_token=' + (await token('https://account.flisk.si')));
  return r.headers.getSetCookie().find((c) => c.startsWith('__Host-flisk_account=')).split(';')[0];
}

describe('Flisk Account', () => {
  test('a visitor sees a sign-in button that goes through login.flisk.si', async () => {
    const html = await (await get('/')).text();
    expect(html).toContain('Sign in with Flisk');
    expect(html).toContain('href="/auth/start"');
    const to = (await get('/auth/start')).headers.get('location');
    expect(to).toContain(`https://login.flisk.si/start?return=${encodeURIComponent('https://account.flisk.si/auth')}`);
  });
  test('a good token starts a session and the page shows the name', async () => {
    const r = await auth('&flisk_token=' + (await token('https://account.flisk.si')));
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toBe('/');
    expect(r.headers.get('set-cookie')).toMatch(/HttpOnly; Secure; SameSite=Lax/);
    const html = await (await get('/', { headers: { cookie: await signedIn() } })).text();
    expect(html).toContain('Your Flisk Account</h1>');
    expect(html).toContain('odykyi');
  });
  test('a token made for another site is refused', async () => {
    expect((await auth('&flisk_token=' + (await token('https://chat.flisk.si')))).status).toBe(400);
  });
  test('an expired or missing token is refused', async () => {
    expect((await auth('&flisk_token=' + (await token('https://account.flisk.si', {}, Date.now() - 3600_000)))).status).toBe(400);
    expect((await auth()).status).toBe(400);
  });
  test('a forged cookie shows the sign-in page, not the account', async () => {
    const html = await (await get('/', { headers: { cookie: '__Host-flisk_account=odykyi.4242.9999999999.bad' } })).text();
    expect(html).toContain('Sign in with Flisk');
  });
  test('a name in the cookie cannot inject markup', async () => {
    const r = await get('/', { headers: { cookie: '__Host-flisk_account=a<b.1.9999999999.x' } });
    expect(await r.text()).not.toContain('Your Flisk Account</h1>');
  });
  test('sign out clears the cookie and only works by POST', async () => {
    expect((await get('/auth/signout')).status).toBe(405);
    const r = await get('/auth/signout', { method: 'POST', headers: { origin: 'https://account.flisk.si' } });
    expect(r.status).toBe(302);
    expect(r.headers.get('set-cookie')).toContain('Max-Age=0');
  });
  test('a change that another site asks for is refused', async () => {
    const cookie = await signedIn();
    for (const path of ['/auth/signout', '/disconnect', '/disconnect/confirm', '/waiting/approve', '/agents/disconnect', '/connect/github']) {
      for (const origin of ['https://other.flisk.si', 'null']) expect((await get(path, { method: 'POST', headers: { cookie, origin } })).status).toBe(403);
      expect((await get(path, { method: 'POST', headers: { cookie } })).status).toBe(403);
    }
  });
  test('not set up without a session secret', async () => {
    expect((await auth('&flisk_token=x', {}, { ...env, SESSION_SECRET: '' })).status).toBe(503);
  });
});

describe('Sign in with Flisk for other sites', () => {
  test('button.js is served, cacheable and only links to login.flisk.si', async () => {
    const r = await get('/button.js');
    expect(r.headers.get('content-type')).toContain('javascript');
    expect(r.headers.get('cache-control')).toContain('max-age');
    const js = await r.text();
    expect(js).toContain('https://login.flisk.si/start?return=');
    expect(js).toContain('Sign in with Flisk');
  });
  test('the docs page explains registration and checking the token', async () => {
    const html = await (await get('/docs')).text();
    for (const w of ['CLIENT_ORIGINS', 'aud', 'login.flisk.si/key', 'data-flisk-signin']) expect(html).toContain(w);
  });
});
