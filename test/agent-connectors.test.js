// flisk-sh/connectors ADR 0165: one connector more or less for an agent that is already connected.
import { describe, expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { sessionCookie } from './session.js';

const env = { PUBLIC_ORIGIN: 'https://account.flisk.si', LOGIN_ORIGIN: 'https://login.flisk.si', SESSION_SECRET: 'long-secret', CONNECTORS_APP_SECRET: 'app-secret-for-tests' };
const NOW = Date.UTC(2026, 11, 27, 12, 0, 0);
const HOUR = 3600_000;
const claimsOf = (init) => JSON.parse(atob(init.headers.authorization.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
const ASKED = { agent: { id: 'c1', name: 'Claude', connectors: ['weather'], created: NOW / 1000 - 3 * 86400 }, connector: { name: 'ship', title: 'Ship', about: 'Puts an app online.', others_data: null, others: [] } };
const OTHERS = { ...ASKED, connector: { name: 'analytics', title: 'Analytics', about: null, others_data: 'Includes data about the visitors of your sites.', others: ['Find stuck visitors'] } };

function connectors({ asked = ASKED, ask = 200, change = 200, agents = [] } = {}) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(String(url));
    if (u.origin !== 'https://connectors.flisk.si') return new Response('key');
    calls.push({ method: init.method, path: u.pathname + u.search, claims: claimsOf(init), body: init.body && JSON.parse(init.body) });
    const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
    if (init.method === 'POST' && change === 'away') throw new Error('timeout');
    if (u.pathname === '/api/agents/connectors') return init.method === 'GET' ? json(ask === 200 ? asked : { error: 'x' }, ask) : json({}, change);
    if (u.pathname === '/api/agents') return json({ agents });
    if (u.pathname === '/api/pending') return json({ waiting: [] });
    return json({ connections: [] });
  };
  return { fetchImpl, calls, changes: () => calls.filter((c) => c.method === 'POST') };
}
const LINK = '/agents/add?agent=c1&connector=ship';
const send = async (path, c, { form, age = 0, cookie } = {}) => {
  const res = await handle(new Request('https://account.flisk.si' + path + (form ? '?as=4242' : ''), { method: form ? 'POST' : 'GET', headers: { origin: 'https://account.flisk.si', cookie: cookie ?? (await sessionCookie('octo', NOW - age)) }, body: form && new URLSearchParams(form) }), env, { fetch: c.fetchImpl, now: NOW });
  return { status: res.status, to: res.headers.get('location'), html: await res.text() };
};
const ALLOW = { id: 'c1', connector: 'ship', decision: 'allow' };

describe('the question', () => {
  test('names the agent, when it was connected and the connector, and changes nothing', async () => {
    const c = connectors();
    const { status, html } = await send(LINK, c);
    expect(status).toBe(200);
    for (const part of ['Let Claude also use Ship?', '3 days ago', 'It may use weather now', 'Puts an app online.', 'company that runs Claude', 'waits until you approve it', 'carry what it reads', 'action="/agents/add?as=4242"', '>Allow</button>', '>Do not allow</button>']) expect(html).toContain(part);
    expect(html).not.toContain('type="checkbox"');
    expect(c.calls).toEqual([{ method: 'GET', path: '/api/agents/connectors?agent=c1&connector=ship', claims: expect.objectContaining({ app: 'account', login: 'octo', scopes: ['read'] }), body: undefined }]);
  });
  test('other people\'s data has a box that is not ticked', async () => {
    const { html } = await send('/agents/add?agent=c1&connector=analytics', connectors({ asked: OTHERS }));
    expect(html).toContain('<input type="checkbox" name="others" value="1"> Also: Find stuck visitors');
    expect(html).toContain('data about the visitors');
    expect(html).not.toMatch(/checked/);
    const more = await send('/agents/add?agent=c1&connector=analytics', connectors({ asked: { ...OTHERS, agent: { ...OTHERS.agent, connectors: ['analytics'] } } }));
    expect(more.html).toContain('Let Claude see more of Analytics?');
  });
  test('says where the answers of an app on the person\'s own computer go', async () => {
    const { html } = await send(LINK, connectors({ asked: { ...ASKED, agent: { ...ASKED.agent, name: 'An app on your computer', local: true } } }));
    expect(html).toContain('goes to that app');
    expect(html).not.toContain('company that runs An app');
  });
  test('says so when the agent has it already', async () => {
    const { html } = await send(LINK, connectors({ asked: { ...ASKED, agent: { ...ASKED.agent, connectors: ['ship'] } } }));
    expect(html).toContain('can use Ship already');
    expect(html).not.toContain('Allow</button>');
  });
  test('somebody else\'s agent is "not found", and connectors away is not a yes', async () => {
    expect((await send(LINK, connectors({ ask: 404 }))).status).toBe(404);
    expect((await send('/agents/add', connectors())).status).toBe(404);
    expect((await send(LINK, connectors({ ask: 500 }))).status).toBe(503);
  });
  test('escapes what connectors said and what the link says', async () => {
    const bad = '<script>alert(1)</script>';
    expect((await send(LINK, connectors({ asked: { agent: { ...ASKED.agent, name: bad, connectors: [bad] }, connector: { ...ASKED.connector, title: bad, about: bad } } }))).html).not.toContain('<script>alert');
    expect((await send(`/agents/add?agent=${encodeURIComponent('"><script>alert(1)</script>')}&connector=ship`, connectors(), { cookie: '' })).html).not.toContain('<script>alert');
  });
  test('signed out, or signed in long ago: sign in and come back to the same link', async () => {
    for (const [over, again] of [[{ cookie: '' }, ''], [{ age: 25 * HOUR }, 'again=1&amp;as=octo&amp;']]) {
      const c = connectors();
      const { html } = await send(LINK, c, over);
      expect(html).toContain(`href="/auth/start?${again}next=${encodeURIComponent(LINK)}"`);
      expect(c.calls).toEqual([]);
    }
  });
});

describe('the answer', () => {
  test('Allow adds that one connector, with a manage token made now', async () => {
    const c = connectors();
    const { status, html } = await send('/agents/add', c, { form: ALLOW });
    expect(status).toBe(200);
    expect(html).toContain('Claude can use Ship now');
    expect(c.changes()).toEqual([{ method: 'POST', path: '/api/agents/connectors', claims: expect.objectContaining({ login: 'octo', scopes: ['manage'] }), body: { id: 'c1', add: 'ship', others: false } }]);
  });
  test('the box counts only when it was ticked', async () => {
    const c = connectors({ asked: OTHERS });
    await send('/agents/add', c, { form: { id: 'c1', connector: 'analytics', others: '1', decision: 'allow' } });
    expect(c.changes()[0].body).toEqual({ id: 'c1', add: 'analytics', others: true });
  });
  test('Do not allow, no button, an old sign-in, no sign-in or another site change nothing', async () => {
    const c = connectors();
    expect((await send('/agents/add', c, { form: { ...ALLOW, decision: 'deny' } })).html).toContain('Nothing was changed');
    expect((await send('/agents/add', c, { form: { id: 'c1', connector: 'ship' } })).html).toContain('Nothing was changed');
    expect((await send('/agents/add', c, { form: ALLOW, age: 25 * HOUR })).status).toBe(403);
    expect((await send('/agents/add', c, { form: ALLOW, cookie: '' })).status).toBe(403);
    const other = await handle(new Request('https://account.flisk.si/agents/add?as=4242', { method: 'POST', headers: { origin: 'https://evil.test', cookie: await sessionCookie('octo', NOW) }, body: new URLSearchParams(ALLOW) }), env, { fetch: c.fetchImpl, now: NOW });
    expect(other.status).toBe(403);
    expect(c.changes()).toEqual([]);
  });
  test('a change that did not count is not called done', async () => {
    for (const [change, status] of [[404, 404], [409, 409], [500, 502], ['away', 502]]) {
      const got = await send('/agents/add', connectors({ change }), { form: ALLOW });
      expect(got.status).toBe(status);
      expect(got.html).not.toContain('<h1>Done</h1>');
      if (status === 502) expect(got.html).not.toContain('Nothing was');
    }
  });
});

describe('taking a connector away', () => {
  const agents = (list) => [{ id: 'c1', name: 'Claude', connectors: list, created: 1, last_used: 1, calls_today: 0, recent: [] }];
  test('each connector has a button, except the last one and Flisk AI', async () => {
    const home = async (list) => (await send('/', connectors({ agents: agents(list) }))).html;
    const both = await home(['weather', 'analytics', 'analytics:others', 'flisk-ai']);
    expect([...both.matchAll(/name="connector" value="([^"]+)"/g)].map((m) => m[1])).toEqual(['weather', 'analytics', 'analytics:others']);
    expect(both).toContain('weather, analytics, analytics: other people');
    expect(await home(['weather'])).not.toContain('/agents/remove');
    expect((await home(['analytics', 'analytics:others'])).match(/action="\/agents\/remove/g)).toHaveLength(1);
  });
  test('posts it with a manage token and goes back', async () => {
    const c = connectors();
    expect(await send('/agents/remove', c, { form: { id: 'c1', connector: 'ship' } })).toMatchObject({ status: 303, to: '/?removed=1' });
    expect(c.changes()[0]).toMatchObject({ claims: { scopes: ['manage'] }, body: { id: 'c1', remove: 'ship' } });
    expect((await send('/?removed=1', c)).html).toContain('cannot use it any more');
    expect((await send('/agents/remove', connectors({ change: 409 }), { form: { id: 'c1', connector: 'ship' } })).html).toContain('press Disconnect');
    expect((await send('/agents/remove', connectors({ change: 'away' }), { form: { id: 'c1', connector: 'ship' } })).status).toBe(502);
    expect((await send('/agents/remove', c)).status).toBe(405);
    expect((await send('/agents/remove', c, { form: { id: 'c1', connector: 'ship' }, cookie: '' })).to).toBe('/');
    expect(c.changes()).toHaveLength(1);
  });
});
