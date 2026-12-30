// The Team page (flisk-sh/connectors ADR 0176): the people in a team, and the invitations. Login keeps both and checks every
// change; this Worker asks it with a call signed for this person and this one action (ADR 0129) and keeps nothing.
// No agent and no key can change a team: who is in it decides who sees what, so only a press does.
import { newestKey, signServiceJwt } from './service-jwt.js';

export const LOGIN = 'https://login.flisk.si';
const TIMEOUT_MS = 8000;
const TEAM = /^team_[0-9a-f]{32}$/;
const ROLES = ['member', 'admin'];
const CHANGES = ['invite', 'uninvite', 'role', 'remove', 'leave', 'accept', 'decline'];

// One call to login. { status, body }, or status 0 when it did not answer.
async function call(env, person, action, path, fetchImpl, now, change) {
  const { kid, privateKey } = newestKey(env);
  const token = await signServiceJwt({ iss: 'account', kid, aud: LOGIN, login: person.login, githubId: person.id, action, why: 'person' }, privateKey, now / 1000);
  try {
    const res = await fetchImpl(`${LOGIN}${path}`, {
      method: change ? 'POST' : 'GET',
      headers: { authorization: `Bearer ${token}`, ...(change && { 'content-type': 'application/json' }) },
      body: change && JSON.stringify(change),
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return { status: res.status, body: await res.json() };
  } catch (err) {
    console.warn(JSON.stringify({ teams: 'no answer', error: String(err?.message || err).slice(0, 100) }));
    return { status: 0, body: null };
  }
}

// The person's teams in full and their invitations, or null when login did not answer.
export async function readTeams(env, person, fetchImpl, now) {
  const list = await call(env, person, 'team_list', '/teams', fetchImpl, now);
  if (list.status !== 200 || !Array.isArray(list.body?.teams)) return null;
  // A team that cannot be read is named as such; the others and the invitations still show. 404: the person just left it.
  const teams = await Promise.all(list.body.teams.filter((t) => TEAM.test(t.id)).map(async (t) => {
    const one = await call(env, person, 'team_read', `/teams/${t.id}`, fetchImpl, now);
    if (one.status === 404) return null;
    return one.status === 200 ? one.body.team : { id: t.id, name: t.name, unread: true };
  }));
  return { teams: teams.filter(Boolean), invites: list.body.invites ?? [] };
}

// A press on the page. { ok: true }, or { error } in words.
export async function changeTeam(env, person, asked, fetchImpl, now) {
  const [team, what] = [String(asked?.team || ''), String(asked?.do || '')];
  if (!TEAM.test(team) || !CHANGES.includes(what)) return { error: 'That is not something you can do.' };
  const change = { do: what };
  if (what === 'invite') change.name = String(asked.name || '').trim();
  if (what === 'invite' || what === 'role') change.role = ROLES.includes(asked.role) ? asked.role : 'member';
  if (['uninvite', 'role', 'remove'].includes(what)) change.github_id = Number(asked.id);
  const { status, body } = await call(env, person, 'team_change', `/teams/${team}`, fetchImpl, now, change);
  if (status === 200) return { ok: true };
  return { error: typeof body?.error === 'string' && status < 500 ? body.error : 'Flisk Login did not answer. Reload the page to see whether it was done.' };
}
