import { beforeAll, expect, spyOn, test } from 'bun:test';
import { handle } from '../src/index.js';
import { SERVICES } from '../src/person-data.js';
import { callersWithKeys, verifyServiceJwt } from '../src/service-jwt.js';
import { sessionCookie } from './session.js';
import { BY_HAND, KEEPERS } from '../src/your-data.js';

const ORIGIN = 'https://account.flisk.si';
const KID = '202612221500';
const NOW = 1_800_000_000_000;
const b64u = (buf) => Buffer.from(buf).toString('base64url');
let env, pub;
beforeAll(async () => {
  const p = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  pub = b64u(await crypto.subtle.exportKey('raw', p.publicKey));
  env = { PUBLIC_ORIGIN: ORIGIN, LOGIN_ORIGIN: 'https://login.flisk.si', SESSION_SECRET: 'long-secret', [`FS1_KEY_${KID}`]: b64u(await crypto.subtle.exportKey('pkcs8', p.privateKey)) };
});
// Services that check the token like the real ones do.
function services(over = {}) {
  const seen = [];
  const fetch = async (url, init) => {
    const { origin, pathname } = new URL(url);
    const id = SERVICES.find((s) => s.origin === origin).id;
    const who = await verifyServiceJwt(init.headers.authorization.replace('Bearer ', ''), { callers: callersWithKeys({ account: { actions: ['person_read'], why: ['person'] } }, { [`FS1_PUB_ACCOUNT_${KID}`]: pub }), aud: origin, action: 'person_read', now: NOW / 1000 });
    seen.push([id, pathname, who.login, who.githubId]);
    return over[id] ? over[id]() : Response.json({ service: id, at: '2027-01-15T08:00:00.000Z', data: { projects: [`${id} shop`] } });
  };
  return { seen, fetch };
}
const cookie = () => sessionCookie('ana', NOW);
async function press({ s = services(), body, signedIn = true, method = 'POST', e = env } = {}) {
  const warn = spyOn(console, 'warn').mockImplementation(() => {});
  try {
    const headers = { origin: ORIGIN, ...(signedIn && { cookie: await cookie() }), ...(body && { 'content-type': 'application/x-www-form-urlencoded' }) };
    return await handle(new Request(`${ORIGIN}/your-data/download`, { method, headers, body }), e, { fetch: s.fetch, now: NOW });
  } finally { warn.mockRestore(); }
}
const page = async (e, signedIn) => (await handle(new Request(`${ORIGIN}/your-data`, { headers: signedIn ? { cookie: await cookie() } : {} }), e, { now: NOW })).text();

test('the button is there for a signed-in person, and only once this site has its key', async () => {
  expect(await page(env, true)).toContain('action="/your-data/download"');
  const out = await page(env, false);
  expect(out).not.toContain('/your-data/download');
  expect(out).not.toContain('/your-data/delete');
  expect(out).toContain('href="/signin?next=/your-data"');
  expect(await page({ ...env, [`FS1_KEY_${KID}`]: undefined }, true)).not.toContain('/your-data/d');
});
test('one file with every service, for this GitHub id, and what is not in it', async () => {
  const s = services();
  const res = await press({ s });
  expect(res.status).toBe(200);
  expect(res.headers.get('content-disposition')).toBe('attachment; filename="flisk-data-2027-01-15.json"');
  expect(res.headers.get('cache-control')).toBe('no-store');
  const file = await res.json();
  expect(file.services.ship.data).toEqual({ projects: ['ship shop'] });
  expect(Object.keys(file.services)).toEqual(['platform', 'ship']);
  expect(file.not_in_this_file).toEqual({ did_not_answer: [], ask_by_hand: BY_HAND });
  expect(s.seen.sort()).toEqual([['platform', '/person-data', 'ana', 4242], ['ship', '/person-data', 'ana', 4242]]);
});
test.each([
  ['an error', () => new Response('', { status: 502 })],
  ['a page instead of an answer', () => new Response('<!doctype html>')],
  ['the answer of another service', () => Response.json({ service: 'platform', data: {} })],
  ['no answer', () => { throw new Error('timeout'); }],
])('%s: the person is told which service is missing before getting a file', async (_, ship) => {
  const res = await press({ s: services({ ship }) });
  expect(res.status).toBe(502);
  const html = await res.text();
  expect(html).toContain('<b>Ship</b>: no answer');
  expect(html).toContain('<b>Platform</b>: ready');
  const file = await (await press({ s: services({ ship }), body: 'part=1' })).json();
  expect(file.not_in_this_file.did_not_answer).toEqual(['Ship']);
  expect(Object.keys(file.services)).toEqual(['platform']);
});
test('nobody answered: no empty file, also when asked for a part', async () => {
  const none = () => new Response('', { status: 500 });
  const res = await press({ s: services({ ship: none, platform: none }), body: 'part=1' });
  expect(res.status).toBe(502);
  expect(await res.text()).not.toContain('name="part"');
});
test('signed out, without a key, or with a link: no service is asked', async () => {
  const s = services();
  expect((await press({ s, signedIn: false })).headers.get('location')).toBe('/your-data');
  expect((await press({ s, e: { ...env, [`FS1_KEY_${KID}`]: undefined } })).status).toBe(303);
  expect((await press({ s, method: 'GET' })).status).toBe(405);
  expect(s.seen).toEqual([]);
});
test('every service is either in the file or in the list to ask by hand', () => {
  expect([...SERVICES.map((s) => s.name), ...BY_HAND].sort()).toEqual(KEEPERS.map(([n]) => n).sort());
});
