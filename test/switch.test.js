// Switching accounts (flisk-sh/connectors ADR 0133 and 0163), and the list of sites that comes from login.
import { expect, test } from 'bun:test';
import { auth } from '../src/auth.js';
import { handle } from '../src/index.js';
import { listSites } from '../src/sites.js';

const ORIGIN = 'https://account.flisk.si';
const env = { PUBLIC_ORIGIN: ORIGIN, SESSION_SECRET: 'long-secret', LOGIN_PUBLIC_KEY: 'k', CONNECTORS_APP_SECRET: 'app-secret' };
const cookieOf = async (login, id) => (await auth.cookie(env, { login, id })).split(';')[0];
const SITES = [
  { name: 'Ship', url: 'https://ship.flisk.si', signIn: '/auth/start', switching: true },
  { name: 'Learn', url: 'https://learn.flisk.si', signIn: '/auth/login', switching: false, note: 'Our <own> people only' },
  { name: 'Tools', url: 'https://tools.flisk.si', signIn: null },
  { name: 'Bad', url: 'javascript:alert(1)', signIn: '/x' },
];
function net() {
  const seen = [];
  const fetchImpl = async (url) => {
    seen.push(String(url));
    if (String(url) === 'https://login.flisk.si/sites.json') return Response.json({ sites: SITES });
    if (String(url).endsWith('/api/connections')) return Response.json({ connections: [{ name: 'linear', title: 'Linear', kind: 'oauth', status: 'connected' }] });
    return Response.json({ agents: [], waiting: [], revoked: 1 });
  };
  return { seen, fetchImpl };
}
const send = (path, cookie, fetchImpl, method = 'GET') => handle(new Request(ORIGIN + path, { method, headers: { origin: ORIGIN, cookie } }), env, { fetch: fetchImpl });

test('the page names the account and offers to switch through the account picker', async () => {
  const html = await (await send('/', await cookieOf('ana', 1), net().fetchImpl)).text();
  expect(html).toContain('<b>ana</b>');
  expect(html).toContain('<a class="btn" href="/auth/start?switch=1">Switch account</a>');
  const to = new URL((await send('/auth/start?switch=1', await cookieOf('ana', 1), net().fetchImpl)).headers.get('location'));
  expect(to.searchParams.get('prompt')).toBe('select_account');
});

test('a tab opened as ana cannot act after a switch to bob', async () => {
  const { seen, fetchImpl } = net();
  const html = await (await send('/', await cookieOf('ana', 1), fetchImpl)).text();
  const [, action] = /<form method="post" action="(\/disconnect[^"]*)"/.exec(html);
  const bob = await cookieOf('bob', 2);
  seen.length = 0;
  for (const path of [action, '/disconnect/confirm?as=1', '/disconnect/confirm', '/waiting/approve?as=1', '/agents/disconnect?as=1', '/connect/linear?as=1', '/your-data/download?as=1', '/your-data/delete?as=1']) {
    const res = await send(path, bob, fetchImpl, 'POST');
    expect(res.status).toBe(409);
    expect(await res.text()).toContain('now signed in as <b>bob</b>');
  }
  expect(seen).toEqual([]);
  // The same press as ana goes on, and signing out always works.
  expect((await send(action, await cookieOf('ana', 1), fetchImpl, 'POST')).status).toBe(200);
  expect((await send('/auth/signout', bob, fetchImpl, 'POST')).status).toBe(302);
});

test('every form of a signed-in page carries the account', async () => {
  const html = await (await send('/', await cookieOf('ana', 1), net().fetchImpl)).text();
  for (const [, action] of html.matchAll(/action="(\/[^"]*)"/g)) expect(action).toEndWith('?as=1');
});

test('the sites come from login, and a site that is not on Flisk Login or has a bad address is left out', async () => {
  const html = await (await send('/', await cookieOf('ana', 1), net().fetchImpl)).text();
  expect(html).toContain('on these 2 sites');
  expect(html).toContain('<a href="https://ship.flisk.si/">Ship</a></li>');
  expect(html).toContain('<a href="https://learn.flisk.si/">Learn</a> · Our &lt;own&gt; people only · no account switch there</li>');
  expect(html).not.toContain('javascript:');
  expect(html).not.toContain('Tools');
});

test('without an answer from login the page still opens and links to the list', async () => {
  for (const broken of [async () => { throw new Error('down'); }, async () => new Response('oops'), async () => Response.json({ sites: SITES }, { status: 500 })]) {
    expect(await listSites(broken)).toBeNull();
    const res = await send('/', await cookieOf('ana', 1), broken);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('href="https://login.flisk.si/sites"');
  }
});
