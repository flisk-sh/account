// The old addresses go on working after the move to one address for one kind of page (flisk-sh/.github docs/adr/0019).
import { expect, test } from 'bun:test';
import { handle } from '../src/index.js';

const O = 'https://account.flisk.si';
const env = { PUBLIC_ORIGIN: O, LOGIN_ORIGIN: 'https://login.flisk.si', SESSION_SECRET: 'long-secret', LOGIN_PUBLIC_KEY: 'x' };

test('/signin still starts the sign-in and /signout still signs out', async () => {
  for (const path of ['/auth/start', '/signin']) {
    expect((await handle(new Request(O + path), env)).headers.get('location')).toStartWith('https://login.flisk.si/start');
  }
  for (const path of ['/auth/signout', '/signout']) {
    const res = await handle(new Request(O + path, { method: 'POST', headers: { origin: O } }), env);
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0');
    expect((await handle(new Request(O + path), env)).status).toBe(405);
  }
});
