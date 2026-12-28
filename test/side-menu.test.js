import { expect, test } from 'bun:test';
import { handle, sideMenu } from '../src/index.js';

test('the Flisk side menu is asked for once signed in, and not on the public page', async () => {
  const html = await (await handle(new Request('https://account.flisk.si/'), { PUBLIC_ORIGIN: 'https://account.flisk.si', SESSION_SECRET: 'long-secret' })).text();
  expect(html).not.toContain('fliskMenu');
  expect(sideMenu('ada')).toContain('window.fliskMenu=');
});
test('the menu names a change that waits for a yes, and leaves out what it was not told', () => {
  const menu = (counts) => JSON.parse(sideMenu('ada', counts).match(/fliskMenu=(\{.*?\});addEventListener/)[1]);
  expect(menu({ agents: 2, waiting: 1, connected: 0 }).alert.title).toBe('1 change waits for your yes');
  expect(menu({ agents: 2, waiting: 1, connected: 0 }).rows.map((r) => r.signal)).toEqual([undefined, '2 signed in', undefined, '1 waiting']);
  expect(menu({}).alert).toBeUndefined();
  expect(menu({ waiting: 1, isWaitingPage: true })).not.toHaveProperty('alert');
});
