// ADR 0128: the Agents list, the waiting-changes page and Disconnect.
import { describe, expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { sessionCookie } from './session.js';

const SECRET = 'app-secret-for-tests';
const env = { PUBLIC_ORIGIN: 'https://account.flisk.si', LOGIN_ORIGIN: 'https://login.flisk.si', SESSION_SECRET: 'long-secret', CONNECTORS_APP_SECRET: SECRET };
const NOW = Date.UTC(2026, 11, 22, 12, 0, 0);
const SEC = NOW / 1000;
const claimsOf = (init) => JSON.parse(atob(init.headers.authorization.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));

const AGENTS = { agents: [{ id: 'c1', name: 'Claude', connectors: ['maps', 'github'], created: SEC - 86400, last_used: SEC - 600, calls_today: 12, recent: [{ at: SEC - 600, connector: 'maps', action: 'places', code: 200 }] }] };
const WAITING = { waiting: [{ id: 'p1', connector: 'github', action: 'issue_create', summary: 'Create an issue "<b>x</b>"', created: SEC - 60, expires: SEC + 540 }] };

// Connectors, as a stub: every request is logged with the claims of its token.
function connectors({ agents = AGENTS, waiting = WAITING, approve = 200, refuse = 200, disconnected = 1 } = {}) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(String(url));
    if (u.origin !== 'https://connectors.flisk.si') return new Response('key');
    calls.push({ method: init.method, path: u.pathname, claims: claimsOf(init), body: init.body });
    const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
    if (u.pathname === '/api/agents') return json(agents);
    if (u.pathname === '/api/pending') return json(waiting);
    if (u.pathname.endsWith('/refuse')) return json({}, refuse);
    if (u.pathname.startsWith('/api/pending/')) return json({}, approve);
    if (u.pathname === '/api/agents/disconnect') return json({ disconnected });
    if (u.pathname === '/api/connections') return json({ connections: [] });
    return json({}, 404);
  };
  return { fetchImpl, calls };
}
const session = async () => sessionCookie('odykyi', NOW);
const send = async (path, { method = 'GET', form, fetchImpl, cookie } = {}) =>
  handle(new Request('https://account.flisk.si' + path + (method === 'POST' ? '?as=4242' : ''), { method, headers: { origin: 'https://account.flisk.si', cookie: cookie ?? (await session()), ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) }, body: form ? new URLSearchParams(form) : undefined }), env, { fetch: fetchImpl, now: NOW });

describe('Agents on /', () => {
  test('lists each agent with its connectors, last use, calls today and what it did', async () => {
    const { fetchImpl } = connectors();
    const html = await (await send('/', { fetchImpl })).text();
    expect(html).toContain('<h2 id="agents">Agents</h2>');
    expect(html).toContain('<b>Claude</b> · maps, github');
    expect(html).toContain('Last used 10 min ago · 12 calls today');
    expect(html).toContain('10 min ago · maps · places · 200');
    expect(html).toContain('action="/agents/disconnect?as=4242"');
    expect(html).toContain('1 change waiting for you');
  });

  test('says how to sign an agent in when there is none, and shows nothing when connectors is down', async () => {
    expect(await (await send('/', { fetchImpl: connectors({ agents: { agents: [] }, waiting: { waiting: [] } }).fetchImpl })).text()).toContain('No agent is signed in');
    const down = async (url) => (String(url).includes('connectors') ? new Response('x', { status: 500 }) : new Response('k'));
    const res = await send('/', { fetchImpl: down });
    expect(res.status).toBe(200);
    expect(await res.text()).not.toContain('<h2 id="agents">Agents</h2>');
  });

  test('escapes what an agent or connector wrote', async () => {
    const html = await (await send('/', { fetchImpl: connectors({ agents: { agents: [{ ...AGENTS.agents[0], name: '<script>alert(1)</script>' }] } }).fetchImpl })).text();
    expect(html).not.toContain('<script>alert');
    expect(html).toContain('&lt;script&gt;');
  });
});

describe('/waiting', () => {
  test('shows the summary, escaped, with Approve and Refuse', async () => {
    const html = await (await send('/waiting', { fetchImpl: connectors().fetchImpl })).text();
    expect(html).toContain('Create an issue &quot;&lt;b&gt;x&lt;/b&gt;&quot;');
    expect(html).toContain('action="/waiting/approve?as=4242"');
    expect(html).toContain('<button formaction="/waiting/refuse?as=4242">Refuse</button>');
    expect(html).toContain('10 minutes');
  });

  test('Approve mints an approve token at click time and calls connectors once', async () => {
    const c = connectors();
    const res = await send('/waiting/approve', { method: 'POST', form: { id: 'p1' }, fetchImpl: c.fetchImpl });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Done.');
    const post = c.calls.filter((x) => x.method === 'POST');
    expect(post.length).toBe(1);
    expect(post[0].path).toBe('/api/pending/p1/approve');
    expect(post[0].claims).toMatchObject({ app: 'account', login: 'odykyi', scopes: ['approve'] });
  });

  test('an expired or foreign change is said plainly, not as a success', async () => {
    for (const [approve, word] of [[410, 'Too late'], [404, 'Not found'], [500, 'did not work']]) {
      const res = await send('/waiting/approve', { method: 'POST', form: { id: 'p1' }, fetchImpl: connectors({ approve }).fetchImpl });
      expect(res.status).toBe(409);
      expect(await res.text()).toContain(word);
    }
  });

  test('Refuse mints an approve token at click time, calls refuse once and never approve', async () => {
    const c = connectors();
    const res = await send('/waiting/refuse', { method: 'POST', form: { id: 'p1' }, fetchImpl: c.fetchImpl });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Refused.');
    const post = c.calls.filter((x) => x.method === 'POST');
    expect(post.map((x) => x.path)).toEqual(['/api/pending/p1/refuse']);
    expect(post[0].claims).toMatchObject({ app: 'account', login: 'odykyi', scopes: ['approve'] });
  });

  test('a refusal that did not count is said plainly', async () => {
    for (const [refuse, word] of [[410, 'may have run'], [404, 'Not found'], [500, 'may still be waiting']]) {
      const res = await send('/waiting/refuse', { method: 'POST', form: { id: 'p1' }, fetchImpl: connectors({ refuse }).fetchImpl });
      expect(res.status).toBe(409);
      expect(await res.text()).toContain(word);
    }
  });

  test('signed out, or a GET, refuses nothing', async () => {
    const c = connectors();
    const out = await send('/waiting/refuse', { method: 'POST', form: { id: 'p1' }, fetchImpl: c.fetchImpl, cookie: '' });
    expect([out.status, out.headers.get('location')]).toEqual([302, '/']);
    expect((await send('/waiting/refuse', { fetchImpl: c.fetchImpl })).status).toBe(405);
    expect(c.calls.length).toBe(0);
  });

  test('signed out, or a GET on approve, changes nothing', async () => {
    const c = connectors();
    const out = await send('/waiting/approve', { method: 'POST', form: { id: 'p1' }, fetchImpl: c.fetchImpl, cookie: '' });
    expect([out.status, out.headers.get('location')]).toEqual([302, '/']);
    expect((await send('/waiting/approve', { fetchImpl: c.fetchImpl })).status).toBe(405);
    expect(c.calls.length).toBe(0);
  });
});

describe('Disconnect an agent', () => {
  test('posts the id with a manage token and goes back with the count', async () => {
    const c = connectors();
    const res = await send('/agents/disconnect', { method: 'POST', form: { id: 'c1' }, fetchImpl: c.fetchImpl });
    expect([res.status, res.headers.get('location')]).toEqual([303, '/?revoked=1']);
    expect(JSON.parse(c.calls[0].body)).toEqual({ id: 'c1' });
    expect(c.calls[0].claims.scopes).toEqual(['manage']);
  });
  test('two agents get one button for all of them, one agent does not', async () => {
    const two = { agents: [AGENTS.agents[0], { ...AGENTS.agents[0], id: 'c2' }] };
    expect(await (await send('/', { fetchImpl: connectors({ agents: two }).fetchImpl })).text()).toContain('Disconnect all agents');
    expect(await (await send('/', { fetchImpl: connectors().fetchImpl })).text()).not.toContain('Disconnect all agents');
    const c = connectors({ disconnected: 2 });
    const res = await send('/agents/disconnect', { method: 'POST', form: { all: '1' }, fetchImpl: c.fetchImpl });
    expect(res.headers.get('location')).toBe('/?revoked=2');
    expect(JSON.parse(c.calls[0].body)).toEqual({ all: true });
  });
  test('Disconnect all warns that agents go too', async () => {
    const html = await (await send('/disconnect', { method: 'POST', fetchImpl: connectors().fetchImpl })).text();
    expect(html).toContain('every outside agent');
  });
});
