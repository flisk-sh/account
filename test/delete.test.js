import { expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { SERVICES } from '../src/person-data.js';
import { BY_HAND } from '../src/your-data.js';
import { asked, env, fakeServices, KEY, NOW, ORIGIN, quiet } from './services.js';
import { sessionCookie } from './session.js';

const MINUTE = 60_000;
const services = (over) => fakeServices({ method: 'DELETE', action: 'person_delete', answer: () => ({ status: 'completed', stays: [] }) }, over);
async function open({ s = services(), method = 'POST', name = 'ana', age = 5 * MINUTE, signedIn = true, origin = ORIGIN, e = env } = {}) {
  const headers = { origin, ...(signedIn && { cookie: await sessionCookie('ana', NOW - age) }), 'content-type': 'application/x-www-form-urlencoded' };
  const body = method === 'POST' ? new URLSearchParams({ name }).toString() : undefined;
  const res = await quiet(() => handle(new Request(`${ORIGIN}/your-data/delete${method === 'POST' ? '?as=4242' : ''}`, { method, headers, body }), e, { fetch: s.fetch, now: NOW }));
  return { status: res.status, to: res.headers.get('location'), html: await res.text() };
}

test('opening the page deletes nothing, offers a copy first and says what goes', async () => {
  const s = services();
  const { status, html } = await open({ s, method: 'GET' });
  expect(status).toBe(200);
  expect(html.indexOf('/your-data/download')).toBeLessThan(html.indexOf('action="/your-data/delete?as=4242"'));
  expect(html).toContain('There is no undo');
  expect(html).not.toContain('value="ana"');
  for (const n of BY_HAND) expect(html).toContain(n);
  expect(s.seen).toEqual([]);
});
test('with the right name every service deletes this GitHub id, and the page says what stays and what is not part of it', async () => {
  const s = services({ ship: () => Response.json({ service: 'ship', status: 'completed', stays: [{ what: 'The name <b>shop</b>', why: 'It is held.', until: '2027-02-14' }] }) });
  const { status, html } = await open({ s, name: ' @Ana ' });
  expect(status).toBe(200);
  expect(s.seen.slice(-3).map(([id]) => id)).toEqual(['fleet', 'host', 'login']);
  expect(s.seen.sort()).toEqual(asked(['ana', 4242]));
  expect(html).toContain('<h1>Deleted from Platform, Ship, Connectors, Chat, Host, Inference, Search, Usage, Fleet and Login</h1>');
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
    expect(html).toMatch(/href="\/auth\/start\?again=1&amp;as=\w+&amp;next=\/your-data\/delete"/); // at GitHub, as this person, not from login's list
    expect(html).not.toContain('<form');
  }
  expect((await open({ s, age: 59 * MINUTE })).status).toBe(200);
  expect(s.seen.length).toBe(SERVICES.length);
  const start = await handle(new Request(`${ORIGIN}/signin?next=/your-data/delete`), env);
  expect(decodeURIComponent(start.headers.get('set-cookie'))).toContain('./your-data/delete;');
});
test.each([
  ['an error', () => new Response('', { status: 502 }), 'could not'],
  ['no answer', () => { throw new Error('timeout'); }, 'could not'],
  ['another shape', () => Response.json({ service: 'ship', status: 'done' }), 'could not'],
  ['another service', () => Response.json({ service: 'platform', status: 'completed', stays: [] }), 'could not'],
  ['still working', () => Response.json({ service: 'ship', status: 'in_progress', stays: [] }), 'not finished'],
])('%s from one service is never called deleted, and can be tried again', async (_, ship, says) => {
  const s = services({ ship });
  const { status, html } = await open({ s });
  expect(status).toBe(502);
  expect(html).toContain('Not everything is deleted yet');
  expect(html).toContain('<b>Platform</b>: deleted');
  expect(html).toContain(`<b>Ship</b>: ${says}`);
  expect(html).toContain('<b>Fleet</b>: not started');
  expect(html).toContain('<b>Login</b>: not started');
  expect(s.seen.map(([id]) => id)).not.toContain('fleet');
  expect(s.seen.map(([id]) => id)).not.toContain('login');
  expect(html).toContain('<input type="hidden" name="name" value="ana"><button>Try again</button>');
});
test('Login is not asked when Fleet, which goes before it, could not delete', async () => {
  const s = services({ fleet: () => new Response('', { status: 502 }) });
  const { status, html } = await open({ s });
  expect(status).toBe(502);
  expect(html).toContain('<b>Login</b>: not started');
  expect(s.seen.map(([id]) => id)).not.toContain('login');
});
test('Host is not asked while Fleet still has computers to stop on its machines', async () => {
  const s = services({ fleet: () => Response.json({ service: 'fleet', status: 'in_progress', stays: [] }) });
  const { status, html } = await open({ s });
  expect(status).toBe(502);
  expect(html).toContain('<b>Host</b>: not started');
  expect(s.seen.map(([id]) => id)).not.toContain('host');
});
test('signed out, without a key, or from another site: no service is asked', async () => {
  const s = services();
  expect(await open({ s, signedIn: false })).toMatchObject({ status: 303, to: '/your-data' });
  expect((await open({ s, e: { ...env, [KEY]: undefined } })).status).toBe(303);
  expect((await open({ s, origin: 'https://pages.flisk.si' })).status).toBe(403);
  expect((await open({ s, method: 'PUT' })).status).toBe(405);
  expect(s.seen).toEqual([]);
});
