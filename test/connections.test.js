import { describe, expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { sessionCookie } from './session.js';
import { mintAppToken } from '../src/connectors.js';

const SECRET = 'app-secret-for-tests';
const base = { PUBLIC_ORIGIN: 'https://account.flisk.si', LOGIN_ORIGIN: 'https://login.flisk.si', SESSION_SECRET: 'long-secret', CONNECTORS_APP_SECRET: SECRET };
const NOW = Date.UTC(2026, 11, 1);
const LIST = {
  connections: [
    { name: 'thor', kind: 'oauth', title: 'Thor', status: 'connected', actions: 3 },
    { name: 'github', kind: 'oauth', title: 'GitHub', status: 'needs_reconnect', actions: 5 },
    { name: 'linear', kind: 'oauth', title: 'Linear', status: 'not_connected', actions: 2 },
    { name: 'fleet', kind: 'platform', title: 'Fleet', status: 'available', actions: 1 },
    { name: 'openai', kind: 'user-key', title: 'OpenAI', status: 'not_connected', actions: 4 },
  ],
};
const b64uDecode = (s) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));

// A fetch stub: the login key for login.flisk.si, the given answer for connectors.flisk.si, and a log of every call.
function stub(answer) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (String(url).startsWith('https://connectors.flisk.si')) return answer();
    return new Response('not-a-real-key');
  };
  return { fetchImpl, calls };
}
const json = (body, status = 200) => () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const cookieFor = async (login = 'odykyi') => await sessionCookie(login, NOW);
async function home(env, fetchImpl) {
  const cookie = await cookieFor();
  const res = await handle(new Request('https://account.flisk.si/', { headers: { cookie } }), env, { fetch: fetchImpl, now: NOW });
  return { status: res.status, html: await res.text() };
}

describe('mintAppToken', () => {
  test('makes a verifiable fa1 token with the account app, login, scopes and a short expiry', async () => {
    const token = await mintAppToken(SECRET, 'odykyi', ['read', 'manage'], NOW);
    const [head, payload, sig] = token.split('.');
    expect(head).toBe('fa1');
    const claims = b64uDecode(payload);
    expect(claims).toEqual({ app: 'account', login: 'odykyi', exp: Math.floor(NOW / 1000) + 120, scopes: ['read', 'manage'] });
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const good = await crypto.subtle.verify('HMAC', key, Uint8Array.from(atob(sig.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)), new TextEncoder().encode(`fa1.${payload}`));
    expect(good).toBe(true);
    expect(token).not.toMatch(/=/);
  });
  test('refuses to mint without a secret', async () => {
    await expect(mintAppToken('', 'odykyi', ['read'], NOW)).rejects.toThrow();
  });
});

describe('My connections on /', () => {
  test('renders every connection with its status', async () => {
    const { fetchImpl, calls } = stub(json(LIST));
    const { status, html } = await home(base, fetchImpl);
    expect(status).toBe(200);
    expect(html).toContain('<h2 id="connections">Your connections</h2>');
    expect(html).toContain('<b>Thor</b> · oauth · connected');
    expect(html).toContain('<b>GitHub</b> · oauth · needs_reconnect');
    expect(html).toContain('<b>Linear</b> · oauth · not_connected');
    expect(html).toContain('<b>Fleet</b> · platform · available');
    const api = calls.find((c) => c.url === 'https://connectors.flisk.si/api/connections');
    expect(api).toBeTruthy();
    expect(api.init.headers.authorization).toMatch(/^App fa1\./);
  });
  test('only oauth or user-key connections that are not connected get a Connect form', async () => {
    const { fetchImpl } = stub(json(LIST));
    const { html } = await home(base, fetchImpl);
    expect(html).toContain('action="/connect/github?as=4242"');
    expect(html).toContain('action="/connect/linear?as=4242"');
    expect(html).toContain('action="/connect/openai?as=4242"');
    expect(html).not.toContain('action="/connect/thor?as=4242"');
    expect(html).not.toContain('action="/connect/fleet?as=4242"');
  });
  test('the home page holds no app token: Connect posts to this Worker', async () => {
    const { fetchImpl } = stub(json(LIST));
    const { html } = await home(base, fetchImpl);
    expect(html).not.toContain('fa1.');
    expect(html).not.toContain('name="t"');
    expect(html).not.toContain('connectors.flisk.si/connect');
  });
  test('Connect mints a fresh manage token and renders it in a hidden field, never in the URL', async () => {
    const { fetchImpl } = stub(json(LIST));
    const res = await handle(new Request('https://account.flisk.si/connect/linear?as=4242', { method: 'POST', headers: { origin: 'https://account.flisk.si', cookie: await cookieFor() } }), base, { fetch: fetchImpl, now: NOW });
    expect(res.status).toBe(200);
    const html = await res.text();
    const form = /<form method="post" action="([^"]+)">(.*?)<\/form>/.exec(html);
    expect(form).not.toBeNull();
    const [, action, inner] = form;
    expect(action).toBe('https://connectors.flisk.si/connect/linear/start');
    expect(action).not.toContain('fa1.');
    expect(action).not.toContain('?');
    const hidden = /<input type="hidden" name="t" value="([^"]+)">/.exec(inner);
    expect(hidden).not.toBeNull();
    const claims = b64uDecode(hidden[1].split('.')[1]);
    expect(claims.scopes).toEqual(['manage']);
    expect(claims.app).toBe('account');
    expect(claims.login).toBe('odykyi');
    expect(inner).toContain('<input type="hidden" name="return" value="https://account.flisk.si/">');
  });
  test('Connect still works after the home page sat open for 125 seconds (regression: 401 expired)', async () => {
    const { fetchImpl } = stub(json(LIST));
    // The page is rendered at NOW; the visitor clicks Connect 125 seconds later.
    await handle(new Request('https://account.flisk.si/', { headers: { cookie: await cookieFor() } }), base, { fetch: fetchImpl, now: NOW });
    const later = NOW + 125_000;
    const res = await handle(new Request('https://account.flisk.si/connect/github?as=4242', { method: 'POST', headers: { origin: 'https://account.flisk.si', cookie: await cookieFor() } }), base, { fetch: fetchImpl, now: later });
    expect(res.status).toBe(200);
    const hidden = /name="t" value="([^"]+)"/.exec(await res.text());
    expect(hidden).not.toBeNull();
    const claims = b64uDecode(hidden[1].split('.')[1]);
    expect(claims.exp).toBeGreaterThan(Math.floor(later / 1000));
    expect(claims.exp).toBe(Math.floor(later / 1000) + 120);
  });
  test('Connect refuses unknown, connected and signed-out cases by going back to /', async () => {
    const { fetchImpl, calls } = stub(json(LIST));
    const cookie = await cookieFor();
    for (const path of ['/connect/nope', '/connect/thor', '/connect/fleet']) {
      const res = await handle(new Request(`https://account.flisk.si${path}?as=4242`, { method: 'POST', headers: { origin: 'https://account.flisk.si', cookie } }), base, { fetch: fetchImpl, now: NOW });
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe('/');
    }
    const signedOut = await handle(new Request('https://account.flisk.si/connect/linear?as=4242', { method: 'POST', headers: { origin: 'https://account.flisk.si' } }), base, { fetch: fetchImpl, now: NOW });
    expect(signedOut.status).toBe(302);
    const get = await handle(new Request('https://account.flisk.si/connect/linear', { headers: { cookie } }), base, { fetch: fetchImpl, now: NOW });
    expect(get.status).toBe(405);
    expect(calls.every((c) => c.url.startsWith('https://connectors.flisk.si/api/connections'))).toBe(true);
  });
  test('nothing is shown and connectors is not called when the secret is unset', async () => {
    const { fetchImpl, calls } = stub(json(LIST));
    const env = { ...base, CONNECTORS_APP_SECRET: undefined };
    const { status, html } = await home(env, fetchImpl);
    expect(status).toBe(200);
    expect(html).toContain('Your Flisk Account</h1>');
    expect(html).not.toContain('Your connections');
    expect(calls.some((c) => c.url.startsWith('https://connectors.flisk.si'))).toBe(false);
  });
  test('a failed call shows the unavailable message and the rest of the page still renders', async () => {
    for (const answer of [json({ error: 'boom' }, 500), () => { throw new Error('network down'); }, json({ nope: true })]) {
      const { fetchImpl } = stub(answer);
      const { status, html } = await home(base, fetchImpl);
      expect(status).toBe(200);
      expect(html).toContain('Connections are not available right now.');
      expect(html).not.toContain('Connect</button>');
      expect(html).toContain('What Flisk keeps');
    }
  });
  test('a signed-out visitor gets no connections section', async () => {
    const { fetchImpl, calls } = stub(json(LIST));
    const res = await handle(new Request('https://account.flisk.si/'), base, { fetch: fetchImpl, now: NOW });
    expect(await res.text()).not.toContain('Your connections');
    expect(calls.length).toBe(0);
  });
  test('every value from connectors is HTML-escaped', async () => {
    const evil = {
      connections: [
        { name: 'x"><script>', kind: 'oauth', title: '<img src=x onerror=alert(1)>', status: 'not_connected', actions: 1 },
        { name: 'odd', kind: 'none', title: 'Odd', status: '<b>weird</b>', actions: 1 },
      ],
    };
    const { fetchImpl } = stub(json(evil));
    const { html } = await home(base, fetchImpl);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&lt;b&gt;weird&lt;/b&gt;');
    expect(html).not.toContain('<b>weird</b>');
    expect(html).toContain('action="/connect/x%22%3E%3Cscript%3E?as=4242"');
  });
});

// A fetch stub that answers by path: the list and the revoke call can be answered differently.
function routed({ list = json(LIST), revoke = json({ revoked: 3 }) } = {}) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const u = String(url);
    if (u === 'https://connectors.flisk.si/api/connections') return list();
    if (u === 'https://connectors.flisk.si/api/revoke-all') return revoke();
    return new Response('not-a-real-key');
  };
  return { fetchImpl, calls };
}
const signedIn = async (login = 'odykyi') => ({ cookie: await sessionCookie(login, NOW) });
const post = async (path, { cookie, ...rest } = {}) => new Request(`https://account.flisk.si${path}?as=4242`, { method: 'POST', headers: { origin: 'https://account.flisk.si', ...(cookie && { cookie }) }, ...rest });

describe('Disconnect all', () => {
  test('the home page offers Disconnect all, a form that posts to /disconnect with no token in it', async () => {
    const { fetchImpl } = routed();
    const { html } = await home(base, fetchImpl);
    expect(html).toContain('<form method="post" action="/disconnect?as=4242"><button>Disconnect all</button></form>');
    const disconnectForm = /<form method="post" action="\/disconnect\?as=4242">.*?<\/form>/.exec(html)[0];
    expect(disconnectForm).not.toContain('fa1.');
    expect(disconnectForm).not.toContain('name="t"');
  });
  test('no Disconnect all when the visitor has no connections', async () => {
    const { fetchImpl } = routed({ list: json({ connections: [] }) });
    const { html } = await home(base, fetchImpl);
    expect(html).toContain('No connections yet.');
    expect(html).not.toContain('Disconnect all');
  });
  test('no Disconnect all when connectors cannot answer', async () => {
    const { fetchImpl } = routed({ list: json({ error: 'boom' }, 500) });
    const { html } = await home(base, fetchImpl);
    expect(html).toContain('Connections are not available right now.');
    expect(html).not.toContain('Disconnect all');
  });
  test('the first step only asks: it lists the connections and calls revoke-all for nobody', async () => {
    const { fetchImpl, calls } = routed();
    const res = await handle(await post('/disconnect', await signedIn()), base, { fetch: fetchImpl, now: NOW });
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('Disconnect all?');
    expect(html).toContain('<li>Thor</li>');
    expect(html).toContain('<form method="post" action="/disconnect/confirm?as=4242"><button>Yes, disconnect all</button></form>');
    expect(calls.some((c) => c.url.endsWith('/api/revoke-all'))).toBe(false);
  });
  test('no Disconnect all and an empty confirmation when every connector is not_connected or available', async () => {
    const none = { connections: [
      { name: 'linear', kind: 'oauth', title: 'Linear', status: 'not_connected', actions: 0 },
      { name: 'openai', kind: 'user-key', title: 'OpenAI', status: 'not_connected', actions: 0 },
      { name: 'maps', kind: 'platform', title: 'Maps', status: 'available', actions: 0 },
      { name: 'citable', kind: 'platform', title: 'Citable', status: 'available', actions: 0 },
    ] };
    const { fetchImpl } = routed({ list: json(none) });
    const { html } = await home(base, fetchImpl);
    expect(html).not.toContain('Disconnect all');
    const { fetchImpl: f2 } = routed({ list: json(none) });
    const confirm = await (await handle(await post('/disconnect', await signedIn()), base, { fetch: f2, now: NOW })).text();
    expect(confirm).toContain('You have no connections.');
    expect(confirm).not.toContain('Maps');
    expect(confirm).not.toContain('Citable');
  });
  test('the confirmation lists only connected and needs_reconnect connections', async () => {
    const mixed = { connections: [
      { name: 'thor', kind: 'oauth', title: 'Thor', status: 'connected', actions: 1 },
      { name: 'linear', kind: 'oauth', title: 'Linear', status: 'not_connected', actions: 0 },
      { name: 'github', kind: 'oauth', title: 'GitHub', status: 'needs_reconnect', actions: 1 },
      { name: 'maps', kind: 'platform', title: 'Maps', status: 'available', actions: 0 },
    ] };
    const { fetchImpl } = routed({ list: json(mixed) });
    const confirm = await (await handle(await post('/disconnect', await signedIn()), base, { fetch: fetchImpl, now: NOW })).text();
    expect(confirm).toContain('<li>Thor</li>');
    expect(confirm).toContain('<li>GitHub</li>');
    expect(confirm).not.toContain('Linear');
    expect(confirm).not.toContain('Maps');
  });
  test('the confirmation page escapes connector titles', async () => {
    const evil = { connections: [{ name: 'x', kind: 'oauth', title: '<img src=x onerror=alert(1)>', status: 'connected', actions: 1 }] };
    const { fetchImpl } = routed({ list: json(evil) });
    const html = await (await handle(await post('/disconnect', await signedIn()), base, { fetch: fetchImpl, now: NOW })).text();
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
  test('the confirmation step is POST only, and a signed-out POST goes home without calling connectors', async () => {
    const { fetchImpl, calls } = routed();
    expect((await handle(new Request('https://account.flisk.si/disconnect'), base, { fetch: fetchImpl, now: NOW })).status).toBe(405);
    expect((await handle(new Request('https://account.flisk.si/disconnect/confirm'), base, { fetch: fetchImpl, now: NOW })).status).toBe(405);
    const r1 = await handle(await post('/disconnect'), base, { fetch: fetchImpl, now: NOW });
    expect(r1.status).toBe(302);
    expect(r1.headers.get('location')).toBe('/');
    const r2 = await handle(await post('/disconnect/confirm'), base, { fetch: fetchImpl, now: NOW });
    expect(r2.status).toBe(302);
    expect(calls.length).toBe(0);
  });
  test('confirm calls revoke-all once with a manage-only app token, then redirects home with the count', async () => {
    const { fetchImpl, calls } = routed({ revoke: json({ revoked: 3 }) });
    const res = await handle(await post('/disconnect/confirm', await signedIn()), base, { fetch: fetchImpl, now: NOW });
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/?revoked=3');
    const revokes = calls.filter((c) => c.url.endsWith('/api/revoke-all'));
    expect(revokes.length).toBe(1);
    expect(revokes[0].url).toBe('https://connectors.flisk.si/api/revoke-all');
    expect(revokes[0].init.method).toBe('POST');
    expect(revokes[0].init.body).toBeUndefined();
    const token = revokes[0].init.headers.authorization.replace(/^App /, '');
    expect(token).toMatch(/^fa1\./);
    expect(b64uDecode(token.split('.')[1])).toEqual({ app: 'account', login: 'odykyi', exp: Math.floor(NOW / 1000) + 120, scopes: ['manage'] });
    expect(res.headers.get('location')).not.toContain('fa1.');
  });
  test('when connectors fails the visitor sees a retry page and no success notice', async () => {
    const { fetchImpl } = routed({ revoke: json({ error: 'boom' }, 500) });
    const res = await handle(await post('/disconnect/confirm', await signedIn()), base, { fetch: fetchImpl, now: NOW });
    expect(res.status).toBe(502);
    const html = await res.text();
    expect(html).toContain('Could not disconnect.');
    expect(html).not.toContain('revoked=');
  });
  test('a revoke answer without a count is a failure, not a success', async () => {
    const { fetchImpl } = routed({ revoke: json({ ok: true }) });
    const res = await handle(await post('/disconnect/confirm', await signedIn()), base, { fetch: fetchImpl, now: NOW });
    expect(res.status).toBe(502);
  });
  test('the home page shows the count after a disconnect, and ignores anything that is not a plain number', async () => {
    const { fetchImpl } = routed();
    const cookie = (await signedIn()).cookie;
    const shown = await (await handle(new Request('https://account.flisk.si/?revoked=3', { headers: { cookie } }), base, { fetch: fetchImpl, now: NOW })).text();
    expect(shown).toContain('Disconnected 3 connections.');
    const one = await (await handle(new Request('https://account.flisk.si/?revoked=1', { headers: { cookie } }), base, { fetch: fetchImpl, now: NOW })).text();
    expect(one).toContain('Disconnected 1 connection.');
    const bad = await (await handle(new Request('https://account.flisk.si/?revoked=%3Cscript%3E', { headers: { cookie } }), base, { fetch: fetchImpl, now: NOW })).text();
    expect(bad).not.toContain('Disconnected');
    expect(bad).not.toContain('<script>');
  });
  test('without the secret the disconnect routes answer 503 and call nothing', async () => {
    const { fetchImpl, calls } = routed();
    const env = { ...base, CONNECTORS_APP_SECRET: undefined };
    const res = await handle(await post('/disconnect/confirm', await signedIn()), env, { fetch: fetchImpl, now: NOW });
    expect(res.status).toBe(503);
    expect(calls.length).toBe(0);
  });
});
