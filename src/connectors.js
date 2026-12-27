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

// A call to connectors with a fresh token for this visitor. Throws when connectors cannot answer.
async function call(env, login, scopes, method, path, fetchImpl, now, body) {
  const token = await mintAppToken(env.CONNECTORS_APP_SECRET, login, scopes, now);
  const res = await fetchImpl(`${connectorsOrigin(env)}${path}`, {
    method,
    headers: { authorization: `App ${token}`, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return res;
}
const text = (v, max) => String(v ?? '').slice(0, max);
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);

// The outside agents the visitor signed in (ADR 0128): name, connectors, last use, calls today and recent calls.
export async function listAgents(env, login, fetchImpl = fetch, now = Date.now()) {
  const res = await call(env, login, ['read'], 'GET', '/api/agents', fetchImpl, now);
  if (!res.ok) throw new Error(`connectors answered ${res.status}`);
  const data = await res.json();
  if (!data || !Array.isArray(data.agents)) throw new Error('connectors answered without a list');
  return data.agents.map((a) => ({
    id: text(a.id, 64),
    name: text(a.name, 80),
    connectors: (Array.isArray(a.connectors) ? a.connectors : []).map((c) => text(c, 64)),
    created: num(a.created),
    lastUsed: num(a.last_used),
    callsToday: Number(a.calls_today) || 0,
    recent: (Array.isArray(a.recent) ? a.recent : []).map((r) => ({ at: num(r.at), connector: text(r.connector, 64), action: text(r.action, 64), code: num(r.code) })),
  }));
}

// The changes an agent waits to make (scope approve): { id, connector, action, summary, expires }.
export async function listWaiting(env, login, fetchImpl = fetch, now = Date.now()) {
  const res = await call(env, login, ['approve'], 'GET', '/api/pending', fetchImpl, now);
  if (!res.ok) throw new Error(`connectors answered ${res.status}`);
  const data = await res.json();
  if (!data || !Array.isArray(data.waiting)) throw new Error('connectors answered without a list');
  return data.waiting.map((w) => ({ id: text(w.id, 64), connector: text(w.connector, 64), action: text(w.action, 64), summary: text(w.summary, 500), expires: num(w.expires) }));
}

// Approves one waiting change. { status } is connectors' own answer: 200 done, 410 too late, 404 not yours.
export async function approveWaiting(env, login, id, fetchImpl = fetch, now = Date.now()) {
  const res = await call(env, login, ['approve'], 'POST', `/api/pending/${encodeURIComponent(id)}/approve`, fetchImpl, now);
  return { status: res.status };
}

// Refuses one waiting change, so that it never runs (connectors ADR 0156). 200 refused, 410 too late, 404 not yours.
export async function refuseWaiting(env, login, id, fetchImpl = fetch, now = Date.now()) {
  const res = await call(env, login, ['approve'], 'POST', `/api/pending/${encodeURIComponent(id)}/refuse`, fetchImpl, now);
  return { status: res.status };
}

// Disconnects one agent by id, or every agent with { all: true }. Returns how many were disconnected.
export async function disconnectAgents(env, login, target, fetchImpl = fetch, now = Date.now()) {
  const res = await call(env, login, ['manage'], 'POST', '/api/agents/disconnect', fetchImpl, now, target);
  if (!res.ok) throw new Error(`connectors answered ${res.status}`);
  const data = await res.json();
  if (!data || typeof data.disconnected !== 'number') throw new Error('connectors answered without a count');
  return data.disconnected;
}

// What the page "Let Claude also use Ship?" shows (connectors ADR 0165). null when it is not this person's agent, or no connector they can add.
export async function askAgentConnector(env, login, id, connector, fetchImpl = fetch, now = Date.now()) {
  const res = await call(env, login, ['read'], 'GET', `/api/agents/connectors?${new URLSearchParams({ agent: id, connector })}`, fetchImpl, now);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`connectors answered ${res.status}`);
  const { agent: a, connector: c } = await res.json();
  if (!a?.id || !c?.name) throw new Error('connectors answered without an agent');
  const list = (v) => (Array.isArray(v) ? v : []).map((x) => text(x, 120));
  return {
    agent: { id: text(a.id, 64), name: text(a.name, 80), connectors: list(a.connectors), created: Number(a.created) || 0, local: a.local === true },
    connector: { name: text(c.name, 64), title: text(c.title, 80), about: text(c.about, 300), othersData: text(c.others_data, 300), others: list(c.others) },
  };
}

// One connector more ({ id, add, others }) or less ({ id, remove }) for one agent. { status } is connectors' own answer: 200 done,
// 404 not yours or not offered, 409 the last one, or changed at the same moment.
export async function changeAgentConnector(env, login, change, fetchImpl = fetch, now = Date.now()) {
  const res = await call(env, login, ['manage'], 'POST', '/api/agents/connectors', fetchImpl, now, change);
  return { status: res.status };
}
