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
async function open(l, { method = 'GET', body, path = '/teams', signedIn = true, origin = ORIGIN, e: over = e } = {}) {
  const headers = { origin, ...(signedIn && { cookie: await sessionCookie('ana', NOW) }), ...(body && { 'content-type': 'application/x-www-form-urlencoded' }) };
  const res = await quiet(() => handle(new Request(ORIGIN + path, { method, headers, body: body && new URLSearchParams(body).toString() }), over, { fetch: l.fetch, now: NOW }));
  return { status: res.status, to: res.headers.get('location'), html: await res.text() };
}
const post = (l, body, over) => open(l, { method: 'POST', path: '/teams?as=4242', body: { team: TEAM, ...body }, ...over });

test('an admin sees the people, the invitations and the forms, with names escaped', async () => {
  const { status, html } = await open(login());
  expect(status).toBe(200);
  expect(html).toContain('&lt;ben&gt;');
  expect(html).not.toContain('<ben>');
  for (const s of ['Invite somebody', 'End invitation', 'Remove', 'action="/teams?as=4242"']) expect(html).toContain(s);
});

test('a member can only leave', async () => {
  const { html } = await open(login({ role: 'member' }));
  expect(html).toContain('>Leave</button>');
  for (const s of ['Invite somebody', '>Remove</button>', '>Change</button>']) expect(html).not.toContain(s);
});

test('an invitation can be accepted or declined', async () => {
  const { html } = await open(login({ role: null, invites: [{ id: TEAM, name: 'Flisk', role: 'member', expires: '2027-01-13T00:00:00.000Z' }] }));
  expect(html).toContain('You are invited to Flisk');
  expect(html).toContain('>Accept</button>');
  expect(html).toContain('>Decline</button>');
});

test('a press sends the one change to login and comes back to the page', async () => {
  const l = login();
  expect(await post(l, { do: 'invite', name: ' ben ', role: 'admin' })).toMatchObject({ status: 303, to: '/teams?did=invite' });
  await post(l, { do: 'role', id: '8', role: 'owner' });
  await post(l, { do: 'leave' });
  expect(l.changes).toEqual([{ do: 'invite', name: 'ben', role: 'admin' }, { do: 'role', role: 'member', github_id: 8 }, { do: 'leave' }]);
  expect((await open(l, { path: '/teams?did=invite' })).html).toContain('Invited.');
});

test('what login refuses is said on the page', async () => {
  const { status, html } = await post(login({ refuse: 'A team always has an admin.' }), { do: 'leave' });
  expect(status).toBe(409);
  expect(html).toContain('A team always has an admin.');
});

test('a press from another page, or without a sign-in, changes nothing', async () => {
  const l = login();
  expect((await post(l, { do: 'leave' }, { origin: 'https://evil.example' })).status).toBe(403);
  expect((await post(l, { do: 'leave' }, { signedIn: false })).to).toBe('/auth/start?next=/teams');
  expect((await post(l, { do: 'leave' }, { path: '/teams?as=1' })).status).toBe(409);
  expect(l.changes).toEqual([]);
});

test('without an answer from login, or without a key, the page says so', async () => {
  expect((await open(login({ down: true }))).status).toBe(503);
  const none = { ...env };
  delete none.FS1_KEY_202612221500;
  expect((await open(login(), { e: none })).html).toContain('not set up');
});
