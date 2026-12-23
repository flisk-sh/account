// Asks every service that answers for a copy of what it keeps about the signed-in person, or to delete it (connectors ADR 0136).
// A service is added here once it answers /person-data and flisk-sh/secrets lists it for account.
import { newestKey, signServiceJwt } from './service-jwt.js';

export const SERVICES = [
  { id: 'platform', name: 'Platform', origin: 'https://platform.flisk.si' },
  { id: 'ship', name: 'Ship', origin: 'https://ship.flisk.si' },
  { id: 'connectors', name: 'Connectors', origin: 'https://connectors.flisk.si' },
  { id: 'chat', name: 'Chat', origin: 'https://chat.flisk.si' },
  { id: 'fleet', name: 'Fleet', origin: 'https://fleet.flisk.si' },
];
const TIMEOUT_MS = 10_000;
// Most services stop computers before they answer a deletion.
const DELETE_TIMEOUT_MS = 60_000;

// flisk-sh/secrets gives this Worker its key. Before that there is nothing to press.
export const canAsk = (env) => !!newestKey(env);

// One call: a token for this person, this service and this action, good for 60 seconds. An answer from another service is no answer.
async function call(env, service, person, { method, action, timeout }, fetchImpl, now) {
  const { kid, privateKey } = newestKey(env);
  const token = await signServiceJwt({ iss: 'account', kid, aud: service.origin, login: person.login, githubId: person.id, action, why: 'person' }, privateKey, now / 1000);
  const res = await fetchImpl(`${service.origin}/person-data`, { method, headers: { authorization: `Bearer ${token}` }, redirect: 'manual', signal: AbortSignal.timeout(timeout) });
  if (res.status !== 200) throw new Error(`answered ${res.status}`);
  const body = await res.json();
  if (body?.service !== service.id) throw new Error('unclear answer');
  return body;
}

async function askOne(env, service, person, fetchImpl, now) {
  try {
    const body = await call(env, service, person, { method: 'GET', action: 'person_read', timeout: TIMEOUT_MS }, fetchImpl, now);
    if (!body.data || typeof body.data !== 'object') throw new Error('unclear answer');
    return { service, at: body.at, data: body.data };
  } catch (err) {
    console.warn(JSON.stringify({ person_data: 'no copy', service: service.id, error: String(err?.message || err).slice(0, 100) }));
    return { service, data: null };
  }
}

// { got: [{service, at, data}], missing: [service] }
export async function askCopy(env, person, fetchImpl, now) {
  const all = await Promise.all(SERVICES.map((s) => askOne(env, s, person, fetchImpl, now)));
  return { got: all.filter((r) => r.data), missing: all.filter((r) => !r.data).map((r) => r.service) };
}

async function deleteOne(env, service, person, fetchImpl, now) {
  try {
    const { status, stays } = await call(env, service, person, { method: 'DELETE', action: 'person_delete', timeout: DELETE_TIMEOUT_MS }, fetchImpl, now);
    if (!['completed', 'in_progress'].includes(status) || !Array.isArray(stays)) throw new Error('unclear answer');
    return { service, status, stays };
  } catch (err) {
    console.warn(JSON.stringify({ person_data: 'not deleted', service: service.id, error: String(err?.message || err).slice(0, 100) }));
    return { service, status: 'failed', stays: [] };
  }
}
// The other services stop their computers through Fleet, and Fleet writes that down. So Fleet deletes last, and only when they are done.
const LAST = 'fleet';
// [{service, status: 'completed' | 'in_progress' | 'failed' | 'waiting', stays: [{what, why, until}]}]. Asking again does no harm.
export async function askDelete(env, person, fetchImpl, now) {
  const first = await Promise.all(SERVICES.filter((s) => s.id !== LAST).map((s) => deleteOne(env, s, person, fetchImpl, now)));
  const last = SERVICES.find((s) => s.id === LAST);
  const done = first.every((r) => r.status === 'completed');
  return [...first, done ? await deleteOne(env, last, person, fetchImpl, now) : { service: last, status: 'waiting', stays: [] }];
}

// The file a person gets. It says itself what is not in it, because a file outlives the page it came from.
export const copyFile = (person, { got, missing }, byHand, now) => `${JSON.stringify({
  about: 'What Flisk keeps about you, from the services that can answer by themselves today.',
  person: { github_name: person.login, github_id: person.id },
  made: new Date(now).toISOString(),
  not_in_this_file: { did_not_answer: missing.map((s) => s.name), ask_by_hand: byHand },
  services: Object.fromEntries(got.map(({ service, at, data }) => [service.id, { at, data }])),
}, null, 2)}\n`;
