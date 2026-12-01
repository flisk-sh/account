import { describe, expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { makeSession } from '../src/session.js';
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
const cookieFor = async (login = 'odykyi') => `flisk_account=${await makeSession('long-secret', { login, id: 4242 }, NOW)}`;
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
    expect(html).toContain('<h2>Your connections</h2>');
    expect(html).toContain('<b>Thor</b> · oauth · connected');
    expect(html).toContain('<b>GitHub</b> · oauth · needs_reconnect');
    expect(html).toContain('<b>Linear</b> · oauth · not_connected');
    expect(html).toContain('<b>Fleet</b> · platform · available');
    const api = calls.find((c) => c.url.startsWith('https://connectors.flisk.si'));
    expect(api.url).toBe('https://connectors.flisk.si/api/connections');
    expect(api.init.headers.authorization).toMatch(/^App fa1\./);
  });
  test('only oauth or user-key connections that are not connected get a Connect form', async () => {
    const { fetchImpl } = stub(json(LIST));
    const { html } = await home(base, fetchImpl);
    expect(html).toContain('action="https://connectors.flisk.si/connect/github/start"');
    expect(html).toContain('action="https://connectors.flisk.si/connect/linear/start"');
    expect(html).toContain('action="https://connectors.flisk.si/connect/openai/start"');
    expect(html).not.toContain('action="https://connectors.flisk.si/connect/thor/start"');
    expect(html).not.toContain('action="https://connectors.flisk.si/connect/fleet/start"');
  });
  test('the connect token sits in a hidden field with scope manage, never in the URL', async () => {
    const { fetchImpl } = stub(json(LIST));
    const { html } = await home(base, fetchImpl);
    const form = /<form method="post" action="([^"]+)">(.*?)<\/form>/.exec(html);
    expect(form).not.toBeNull();
    const [, action, inner] = form;
    expect(action).not.toContain('fa1.');
    expect(action).not.toContain('?');
    const hidden = /<input type="hidden" name="t" value="([^"]+)">/.exec(inner);
    expect(hidden).not.toBeNull();
    const claims = b64uDecode(hidden[1].split('.')[1]);
    expect(claims.scopes).toEqual(['manage']);
    expect(claims.app).toBe('account');
    expect(claims.login).toBe('odykyi');
    expect(inner).toContain('<input type="hidden" name="return" value="https://account.flisk.si/">');
    expect(html).not.toContain(`/start?t=`);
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
    expect(html).toContain('action="https://connectors.flisk.si/connect/x%22%3E%3Cscript%3E/start"');
  });
});
