import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { handle } from '../src/index.js';
import { ASK_DELETE, KEEPERS } from '../src/your-data.js';

const env = { PUBLIC_ORIGIN: 'https://account.flisk.si', LOGIN_ORIGIN: 'https://login.flisk.si', SESSION_SECRET: 's' };
const get = (path) => handle(new Request(`https://account.flisk.si${path}`), env);

test('anyone can read how to ask, without signing in', async () => {
  const res = await get('/your-data');
  expect(res.status).toBe(200);
  const html = await res.text();
  expect(html).toContain('within one month');
  expect(html).toContain('The issue is public');
  expect(html).toContain(ASK_DELETE.replace(/&/g, '&amp;'));
  expect(await (await get('/')).text()).toContain('href="/your-data"');
});
test('the links open an issue here and carry nothing about the person', () => {
  const u = new URL(ASK_DELETE);
  expect(u.origin + u.pathname).toBe('https://github.com/flisk-sh/account/issues/new');
  expect([...u.searchParams.keys()]).toEqual(['title', 'body']);
});
test('the page and the runbook name the same services', () => {
  const rows = [...readFileSync(new URL('../docs/your-data-runbook.md', import.meta.url), 'utf8').matchAll(/^\| ([a-z]+) \|/gm)].map((m) => m[1]);
  expect(rows.sort()).toEqual(KEEPERS.map(([n]) => n.toLowerCase()).sort());
});
