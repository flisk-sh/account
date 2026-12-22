import { beforeAll, expect, spyOn, test } from 'bun:test';
import { handle } from '../src/index.js';
import { SERVICES } from '../src/person-data.js';
import { callersWithKeys, verifyServiceJwt } from '../src/service-jwt.js';
import { BY_HAND } from '../src/your-data.js';
import { sessionCookie } from './session.js';

const ORIGIN = 'https://account.flisk.si';
const KID = '202612221500';
const NOW = 1_800_000_000_000;
const MINUTE = 60_000;
const b64u = (buf) => Buffer.from(buf).toString('base64url');
let env, pub;
beforeAll(async () => {
  const p = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  pub = b64u(await crypto.subtle.exportKey('raw', p.publicKey));
  env = { PUBLIC_ORIGIN: ORIGIN, LOGIN_ORIGIN: 'https://login.flisk.si', SESSION_SECRET: 'long-secret', [`FS1_KEY_${KID}`]: b64u(await crypto.subtle.exportKey('pkcs8', p.privateKey)) };
});
// Services that accept only a DELETE with a token for exactly that.
function services(over = {}) {
  const seen = [];
  const fetch = async (url, init) => {
    const { origin, pathname } = new URL(url);
    const id = SERVICES.find((s) => s.origin === origin).id;
    expect([init.method, pathname]).toEqual(['DELETE', '/person-data']);
    const who = await verifyServiceJwt(init.headers.authorization.replace('Bearer ', ''), { callers: callersWithKeys({ account: { actions: ['person_delete'], why: ['person'] } }, { [`FS1_PUB_ACCOUNT_${KID}`]: pub }), aud: origin, action: 'person_delete', now: NOW / 1000 });
    seen.push([id, who.login, who.githubId]);
    return over[id] ? over[id]() : Response.json({ service: id, status: 'completed', stays: [] });
  };
  return { seen, fetch };
}
async function open({ s = services(), method = 'POST', name = 'ana', age = 5 * MINUTE, signedIn = true, origin = ORIGIN, e = env } = {}) {
  const warn = spyOn(console, 'warn').mockImplementation(() => {});
  try {
    const headers = { origin, ...(signedIn && { cookie: await sessionCookie('ana', NOW - age) }), 'content-type': 'application/x-www-form-urlencoded' };
    const res = await handle(new Request(`${ORIGIN}/your-data/delete`, { method, headers, ...(method === 'POST' && { body: new URLSearchParams({ name }).toString() }) }), e, { fetch: s.fetch, now: NOW });
    return { status: res.status, to: res.headers.get('location'), html: await res.text() };
  } finally { warn.mockRestore(); }
}

test('opening the page deletes nothing, offers a copy first and says what goes', async () => {
  const s = services();
  const { status, html } = await open({ s, method: 'GET' });
  expect(status).toBe(200);
  expect(html.indexOf('/your-data/download')).toBeLessThan(html.indexOf('action="/your-data/delete"'));
  expect(html).toContain('There is no undo');
  expect(html).not.toContain('value="ana"');
  for (const n of BY_HAND) expect(html).toContain(n);
  expect(s.seen).toEqual([]);
});
test('with the right name every service deletes this GitHub id, and the page says what stays and what is not part of it', async () => {
  const s = services({ ship: () => Response.json({ service: 'ship', status: 'completed', stays: [{ what: 'The name <b>shop</b>', why: 'It is held.', until: '2027-02-14' }] }) });
  const { status, html } = await open({ s, name: ' @Ana ' });
  expect(status).toBe(200);
  expect(s.seen.sort()).toEqual([['platform', 'ana', 4242], ['ship', 'ana', 4242]]);
  expect(html).toContain('<h1>Deleted from Platform and Ship</h1>');
  expect(html).toContain('The name &lt;b&gt;shop&lt;/b&gt;');
  expect(html).toContain('until 2027-02-14');
  expect(html).toContain('Not part of this');
  expect(html).not.toMatch(/all deleted|everything is deleted<|Try again/i);
});
test.each(['', 'bob', 'an', 'ana ana'])('the name %p is not enough', async (name) => {
  const s = services();
  const { status, html } = await open({ s, name });
  expect(status).toBe(400);
  expect(html).toContain('Nothing was deleted');
  expect(s.seen).toEqual([]);
});
test('a sign-in older than an hour must be renewed first, and comes back here', async () => {
  const s = services();
  for (const method of ['GET', 'POST']) {
    const { html, status } = await open({ s, method, age: 61 * MINUTE });
    expect(status).toBe(method === 'GET' ? 200 : 403);
    expect(html).toContain('/signin?next=/your-data/delete');
    expect(html).not.toContain('<form');
  }
  expect((await open({ s, age: 59 * MINUTE })).status).toBe(200);
  expect(s.seen.length).toBe(2);
  const start = await handle(new Request(`${ORIGIN}/signin?next=/your-data/delete`), env);
  expect(decodeURIComponent(start.headers.get('set-cookie'))).toContain('./your-data/delete;');
});
test.each([
  ['an error', () => new Response('', { status: 502 }), 'could not'],
  ['no answer', () => { throw new Error('timeout'); }, 'could not'],
  ['another shape', () => Response.json({ service: 'ship', status: 'done' }), 'could not'],
  ['another service', () => Response.json({ service: 'platform', status: 'completed', stays: [] }), 'could not'],
  ['still working', () => Response.json({ service: 'ship', status: 'in_progress', stays: [] }), 'still working'],
])('%s from one service is never called deleted, and can be tried again', async (_, ship, says) => {
  const { status, html } = await open({ s: services({ ship }) });
  expect(status).toBe(502);
  expect(html).toContain('Not everything is deleted yet');
  expect(html).toContain('<b>Platform</b>: deleted');
  expect(html).toContain(`<b>Ship</b>: ${says}`);
  expect(html).toContain('<input type="hidden" name="name" value="ana"><button>Try again</button>');
});
test('signed out, without a key, or from another site: no service is asked', async () => {
  const s = services();
  expect(await open({ s, signedIn: false })).toMatchObject({ status: 303, to: '/your-data' });
  expect((await open({ s, e: { ...env, [`FS1_KEY_${KID}`]: undefined } })).status).toBe(303);
  expect((await open({ s, origin: 'https://pages.flisk.si' })).status).toBe(403);
  expect((await open({ s, method: 'PUT' })).status).toBe(405);
  expect(s.seen).toEqual([]);
});
