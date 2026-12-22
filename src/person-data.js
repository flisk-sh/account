// Asks every service that answers for a copy of what it keeps about the signed-in person (connectors ADR 0136).
// A service is added here once it answers GET /person-data and flisk-sh/secrets lists it for account.
import { newestKey, signServiceJwt } from './service-jwt.js';

export const SERVICES = [
  { id: 'platform', name: 'Platform', origin: 'https://platform.flisk.si' },
  { id: 'ship', name: 'Ship', origin: 'https://ship.flisk.si' },
];
const TIMEOUT_MS = 10_000;

// flisk-sh/secrets gives this Worker its key. Before that there is nothing to press.
export const canAsk = (env) => !!newestKey(env);

async function askOne(env, service, person, fetchImpl, now) {
  try {
    const { kid, privateKey } = newestKey(env);
    const token = await signServiceJwt({ iss: 'account', kid, aud: service.origin, login: person.login, githubId: person.id, action: 'person_read', why: 'person' }, privateKey, now / 1000);
    const res = await fetchImpl(`${service.origin}/person-data`, { headers: { authorization: `Bearer ${token}` }, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status !== 200) throw new Error(`answered ${res.status}`);
    const body = await res.json();
    // An answer in another shape, or from another service, is not a copy of anything.
    if (body?.service !== service.id || !body.data || typeof body.data !== 'object') throw new Error('unclear answer');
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

// The file a person gets. It says itself what is not in it, because a file outlives the page it came from.
export const copyFile = (person, { got, missing }, byHand, now) => `${JSON.stringify({
  about: 'What Flisk keeps about you, from the services that can answer by themselves today.',
  person: { github_name: person.login, github_id: person.id },
  made: new Date(now).toISOString(),
  not_in_this_file: { did_not_answer: missing.map((s) => s.name), ask_by_hand: byHand },
  services: Object.fromEntries(got.map(({ service, at, data }) => [service.id, { at, data }])),
}, null, 2)}\n`;
