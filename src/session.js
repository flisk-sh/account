// The session is a cookie "<login>.<id>.<expiry seconds>.<hmac>". Nothing is stored on a server: the signature is the proof.
// __Host-: only this host can set it, so another flisk.si site cannot put its own session in a visitor's browser.
export const COOKIE = '__Host-flisk_account';
// Set by /signin and checked by /auth, so only a sign-in this browser started can finish here.
export const STATE_COOKIE = '__Host-flisk_account_state';
export const stateCookie = (value, age) => `${STATE_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
export const SESSION_SECONDS = 30 * 24 * 3600;
const enc = new TextEncoder();
async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function makeSession(secret, { login, id }, now = Date.now()) {
  const body = `${login}.${id}.${Math.floor(now / 1000) + SESSION_SECONDS}`;
  return `${body}.${await hmac(secret, body)}`;
}
// { login, id } when the cookie is genuine and not expired; otherwise null.
export async function readSession(secret, req, now = Date.now()) {
  const raw = new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`).exec(req.headers.get('cookie') || '')?.[1];
  if (!raw || !secret) return null;
  const at = raw.lastIndexOf('.');
  const body = raw.slice(0, at);
  if ((await hmac(secret, body)) !== raw.slice(at + 1)) return null;
  const [login, id, exp] = body.split('.');
  if (!/^[A-Za-z0-9-]{1,39}$/.test(login) || !Number.isSafeInteger(Number(id)) || !(Number(exp) * 1000 > now)) return null;
  return { login, id: Number(id) };
}
export const sessionCookie = (value, age) => `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
