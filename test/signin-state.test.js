import { expect, test } from 'bun:test';
import { handle } from '../src/index.js';

const env = { PUBLIC_ORIGIN: 'https://account.flisk.si', LOGIN_ORIGIN: 'https://login.flisk.si', SESSION_SECRET: 'long-secret' };
const b64u = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
const pub = b64u(await crypto.subtle.exportKey('raw', pair.publicKey));
const get = (path, headers = {}) => handle(new Request(`https://account.flisk.si${path}`, { headers }), env, { fetch: async () => new Response(pub) });
async function token() {
  const now = Math.floor(Date.now() / 1000);
  const payload = b64u(new TextEncoder().encode(JSON.stringify({ login: 'odykyi', id: 4242, aud: env.PUBLIC_ORIGIN, iat: now, exp: now + 60 })));
  return `${payload}.${b64u(await crypto.subtle.sign('Ed25519', pair.privateKey, new TextEncoder().encode(payload)))}`;
}
async function start() {
  const res = await get('/signin');
  const back = new URL(new URL(res.headers.get('location')).searchParams.get('return'));
  return { res, state: back.searchParams.get('s'), cookie: res.headers.get('set-cookie').split(';')[0] };
}

test('/signin sends the visitor to login with a state this browser also holds', async () => {
  const { res, state, cookie } = await start();
  expect(res.status).toBe(302);
  expect(cookie).toBe(`__Host-flisk_account_state=${state}`);
  expect(state.length).toBeGreaterThan(20);
});

test('a sign-in this browser started makes a host-only session', async () => {
  const { state, cookie } = await start();
  const res = await get(`/auth?s=${state}&flisk_token=${await token()}`, { cookie });
  expect(res.status).toBe(302);
  const cookies = res.headers.getSetCookie();
  expect(cookies.some((c) => c.startsWith('__Host-flisk_account=odykyi.'))).toBe(true);
  expect(cookies.some((c) => c.startsWith('__Host-flisk_account_state=;'))).toBe(true);
});

test('a sign-in link this browser did not start is refused', async () => {
  const { state, cookie } = await start();
  for (const [query, headers] of [['', {}], [`s=${state}&`, {}], ['', { cookie }], ['s=other&', { cookie }]]) {
    const res = await get(`/auth?${query}flisk_token=${await token()}`, headers);
    expect(res.status).toBe(400);
    expect(res.headers.get('set-cookie')).toBe(null);
  }
});
