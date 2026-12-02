// Server-to-server calls from this Worker to connectors.flisk.si, the one service that owns every connector.
// This Worker mints an "fa1" app token (HMAC-SHA256 with CONNECTORS_APP_SECRET) that says who the visitor is.
// The token goes only in an Authorization header or a hidden form field: never in a URL, never in a script.
const enc = new TextEncoder();
const DEFAULT_CONNECTORS_ORIGIN = 'https://connectors.flisk.si';
const TOKEN_SECONDS = 120; // connectors accepts at most 300 seconds ahead
const TIMEOUT_MS = 5000;

const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const connectorsOrigin = (env) => env.CONNECTORS_ORIGIN || DEFAULT_CONNECTORS_ORIGIN;

// "fa1." + b64url(payload) + "." + b64url(HMAC-SHA256(secret, "fa1." + b64url(payload)))
export async function mintAppToken(secret, login, scopes, now = Date.now()) {
  if (!secret) throw new Error('CONNECTORS_APP_SECRET is not set');
  const payload = b64u(enc.encode(JSON.stringify({ app: 'account', login, exp: Math.floor(now / 1000) + TOKEN_SECONDS, scopes })));
  const body = `fa1.${payload}`;
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return `${body}.${b64u(await crypto.subtle.sign('HMAC', key, enc.encode(body)))}`;
}

// The visitor's connections as { name, kind, title, status, actions }. Throws when connectors cannot answer.
export async function listConnections(env, login, fetchImpl = fetch, now = Date.now()) {
  const token = await mintAppToken(env.CONNECTORS_APP_SECRET, login, ['read', 'manage'], now);
  const res = await fetchImpl(`${connectorsOrigin(env)}/api/connections`, {
    method: 'GET',
    headers: { authorization: `App ${token}`, accept: 'application/json' },
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`connectors answered ${res.status}`);
  const data = await res.json();
  if (!data || !Array.isArray(data.connections)) throw new Error('connectors answered without a list');
  return data.connections.map((c) => ({
    name: String(c.name ?? ''),
    kind: String(c.kind ?? ''),
    title: String(c.title ?? c.name ?? ''),
    status: String(c.status ?? ''),
    actions: Number(c.actions) || 0,
  }));
}

// Revokes every grant of the visitor (POST /api/revoke-all, scope manage). Returns how many grants were revoked.
// Throws when connectors cannot answer; nothing is revoked then as far as this Worker knows.
export async function revokeAllConnections(env, login, fetchImpl = fetch, now = Date.now()) {
  const token = await mintAppToken(env.CONNECTORS_APP_SECRET, login, ['manage'], now);
  const res = await fetchImpl(`${connectorsOrigin(env)}/api/revoke-all`, {
    method: 'POST',
    headers: { authorization: `App ${token}`, accept: 'application/json' },
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`connectors answered ${res.status}`);
  const data = await res.json();
  if (!data || typeof data.revoked !== 'number') throw new Error('connectors answered without a count');
  return data.revoked;
}
