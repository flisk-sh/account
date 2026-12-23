// The services account asks for a person's data, made up for the tests. They check the token like the real ones do.
import { spyOn } from 'bun:test';
import { SERVICES } from '../src/person-data.js';
import { callersWithKeys, verifyServiceJwt } from '../src/service-jwt.js';

export const ORIGIN = 'https://account.flisk.si';
export const NOW = 1_800_000_000_000;
export const KEY = 'FS1_KEY_202612221500';
const b64u = (buf) => Buffer.from(buf).toString('base64url');
const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
const pub = { FS1_PUB_ACCOUNT_202612221500: b64u(await crypto.subtle.exportKey('raw', pair.publicKey)) };
export const env = { PUBLIC_ORIGIN: ORIGIN, LOGIN_ORIGIN: 'https://login.flisk.si', SESSION_SECRET: 'long-secret', [KEY]: b64u(await crypto.subtle.exportKey('pkcs8', pair.privateKey)) };

// What each service was asked, sorted by name.
export const asked = (who, ids = SERVICES.map((s) => s.id)) => [...ids].sort((a, b) => a.localeCompare(b)).map((id) => [id, ...who]);

// They accept one method with a token for one action. answer(id) is what each says, over[id]() what one says instead.
export function fakeServices({ method, action, answer }, over = {}) {
  const seen = [];
  const fetch = async (url, init) => {
    const { origin, pathname } = new URL(url);
    const { id } = SERVICES.find((s) => s.origin === origin);
    if (init.method !== method || pathname !== '/person-data') throw new Error(`not expected: ${init.method} ${pathname}`);
    const who = await verifyServiceJwt(init.headers.authorization.replace('Bearer ', ''), { callers: callersWithKeys({ account: { actions: [action], why: ['person'] } }, pub), aud: origin, action, now: NOW / 1000 });
    seen.push([id, who.login, who.githubId]);
    return over[id] ? over[id]() : Response.json({ service: id, ...answer(id) });
  };
  return { seen, fetch };
}

export async function quiet(run) {
  const warn = spyOn(console, 'warn').mockImplementation(() => {});
  try { return await run(); } finally { warn.mockRestore(); }
}
