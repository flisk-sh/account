import { expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { callersWithKeys, verifyServiceJwt } from '../src/service-jwt.js';
import { env, NOW, ORIGIN, quiet } from './services.js';
import { sessionCookie } from './session.js';

const TEAM = `team_${'a'.repeat(32)}`;
const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
const b64u = (b) => Buffer.from(b).toString('base64url');
const KID = '202612300000';
const e = { ...env, [`FS1_KEY_${KID}`]: b64u(await crypto.subtle.exportKey('pkcs8', pair.privateKey)) };
const pub = { [`FS1_PUB_ACCOUNT_${KID}`]: b64u(await crypto.subtle.exportKey('raw', pair.publicKey)) };

// A made-up login that checks the signed call like the real one.
function login({ role = 'admin', invites = [], refuse, down = false } = {}) {
  const changes = [];
  const fetch = async (url, init) => {
    if (down) throw new Error('timeout');
    const { pathname } = new URL(url);
    const action = init.method === 'POST' ? 'team_change' : pathname === '/teams' ? 'team_list' : 'team_read';
    const who = await verifyServiceJwt(init.headers.authorization.slice(7), { callers: callersWithKeys({ account: { actions: [action], why: ['person'] } }, pub), aud: 'https://login.flisk.si', action, now: NOW / 1000 });
    expect(who.githubId).toBe(4242);
    if (action === 'team_list') return Response.json({ teams: role ? [{ id: TEAM, name: 'Flisk', role }] : [], invites });
    if (action === 'team_read') {
      return Response.json({ team: { id: TEAM, name: 'Flisk', role, members: [{ github_id: 4242, name: 'ana', role }, { github_id: 8, name: '<ben>', role: 'member' }], ...(role === 'admin' && { invites: [{ github_id: 9, name: 'cat', role: 'member', expires: '2027-01-13T00:00:00.000Z' }], changes: [] }) } });
    }
    changes.push(JSON.parse(init.body));
    return refuse ? Response.json({ error: refuse, code: 'x' }, { status: 409 }) : Response.json({ done: true });
  };
  return { changes, fetch };
}
async function open(l, { method = 'GET', body, path = '/api/teams', signedIn = true, origin = ORIGIN, as = '4242', e: over = e } = {}) {
  const headers = { origin, 'x-flisk-account': as, ...(signedIn && { cookie: await sessionCookie('ana', NOW) }), ...(body && { 'content-type': 'application/json' }) };
  const res = await quiet(() => handle(new Request(ORIGIN + path, { method, headers, body: body && JSON.stringify(body) }), over, { fetch: l.fetch, now: NOW }));
  const text = await res.text();
  return { status: res.status, to: res.headers.get('location'), text, json: res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : null };
}
const post = (l, body, over) => open(l, { method: 'POST', body: { team: TEAM, ...body }, ...over });

test('the page is the app, and a visitor signs in first', async () => {
  const page = await open(login(), { path: '/teams' });
  expect(page.status).toBe(200);
  expect(page.text).toContain('src="/app/teams.js"');
  expect((await open(login(), { path: '/teams', signedIn: false })).to).toBe('/auth/start?next=/teams');
  expect((await open(login(), { path: '/api/me' })).json).toEqual({ id: 4242, login: 'ana' });
  expect((await open(login(), { path: '/api/me', signedIn: false })).json).toEqual({ id: null, login: null });
});

test('the app gets the teams and the invitations', async () => {
  const invites = [{ id: TEAM, name: 'Flisk', role: 'member', expires: '2027-01-13T00:00:00.000Z' }];
  const { status, json } = await open(login({ invites }));
  expect(status).toBe(200);
  expect(json.teams[0].members.map((m) => m.name)).toEqual(['ana', '<ben>']);
  expect(json.invites).toEqual(invites);
  expect((await open(login(), { signedIn: false })).status).toBe(401);
});

test('a press sends the one change to login', async () => {
  const l = login();
  expect((await post(l, { do: 'invite', name: ' ben ', role: 'admin' })).json).toEqual({ done: true });
  await post(l, { do: 'role', id: 8, role: 'owner' });
  await post(l, { do: 'leave' });
  expect(l.changes).toEqual([{ do: 'invite', name: 'ben', role: 'admin' }, { do: 'role', role: 'member', github_id: 8 }, { do: 'leave' }]);
});

test('what login refuses is said', async () => {
  const { status, json } = await post(login({ refuse: 'A team always has an admin.' }), { do: 'leave' });
  expect(status).toBe(409);
  expect(json.error).toBe('A team always has an admin.');
});

test('a press from another page, without a sign-in, or from a tab of another account changes nothing', async () => {
  const l = login();
  expect((await post(l, { do: 'leave' }, { origin: 'https://evil.example' })).status).toBe(403);
  expect((await post(l, { do: 'leave' }, { signedIn: false })).status).toBe(401);
  expect((await post(l, { do: 'leave' }, { as: '1' })).json.needs).toBe('reload');
  // An old tab of another account is not shown this account's teams either.
  expect((await open(l, { as: '1' })).json.needs).toBe('reload');
  expect(l.changes).toEqual([]);
});

test('without an answer from login, or without a key, the page says so', async () => {
  expect((await open(login({ down: true }))).status).toBe(503);
  const none = { ...env };
  delete none.FS1_KEY_202612221500;
  expect((await open(login(), { path: '/teams', e: none })).text).toContain('not set up');
});
