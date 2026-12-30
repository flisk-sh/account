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
    return one.status === 200 ? one.body.team : { name: t.name, unread: true };
  }));
  return { teams: teams.filter(Boolean), invites: list.body.invites ?? [] };
}

// A press on the page. { ok: true }, or { error } in words.
export async function changeTeam(env, person, form, fetchImpl, now) {
  const [team, what] = [String(form.get('team') || ''), String(form.get('do') || '')];
  if (!TEAM.test(team) || !CHANGES.includes(what)) return { error: 'That is not something you can do.' };
  const change = { do: what };
  if (what === 'invite') change.name = String(form.get('name') || '').trim();
  if (what === 'invite' || what === 'role') change.role = ROLES.includes(form.get('role')) ? form.get('role') : 'member';
  if (['uninvite', 'role', 'remove'].includes(what)) change.github_id = Number(form.get('id'));
  const { status, body } = await call(env, person, 'team_change', `/teams/${team}`, fetchImpl, now, change);
  if (status === 200) return { ok: true };
  return { error: typeof body?.error === 'string' && status < 500 ? body.error : 'Flisk Login did not answer. Reload the page to see whether it was done.' };
}

const SAID = { invite: 'Invited. They accept on this page, signed in with that GitHub account.', uninvite: 'The invitation is ended.', role: 'The role is changed.', remove: 'Removed from the team.', leave: 'You left the team.', accept: 'You are in the team.', decline: 'Declined.' };
export const said = (what) => (Object.hasOwn(SAID, what) ? SAID[what] : '');

const day = (at) => String(at).slice(0, 10);

export function teamsPage(esc, data, person, notice = '') {
  const hidden = (team, what, id) => `<input type="hidden" name="team" value="${esc(team)}"><input type="hidden" name="do" value="${what}">${id === undefined ? '' : `<input type="hidden" name="id" value="${esc(id)}">`}`;
  const press = (team, what, label, who, id) => `<form method="post" action="/teams">${hidden(team, what, id)}<button aria-label="${esc(`${label} ${who}`.trim())}">${label}</button></form>`;
  const roles = (now) => ROLES.map((r) => `<option value="${r}"${r === now ? ' selected' : ''}>${r}</option>`).join('');
  const member = (t, m) => {
    const me = m.github_id === person.id;
    const admin = t.role === 'admin';
    const role = admin ? `<form method="post" action="/teams">${hidden(t.id, 'role', m.github_id)}<select name="role" aria-label="${esc(`Role of ${m.name}`)}">${roles(m.role)}</select> <button>Change</button></form>` : '';
    const out = me ? press(t.id, 'leave', 'Leave', t.name) : admin ? press(t.id, 'remove', 'Remove', m.name, m.github_id) : '';
    return `<li><span><b>${esc(m.name)}</b> · ${esc(m.role)}${me ? ' · you' : ''}</span>${role}${out}</li>`;
  };
  const team = (t) => {
    if (t.unread) return `<section class="card"><h2>${esc(t.name)}</h2><p>This team could not be read now. <a href="/teams">Try again</a>.</p></section>`;
    const invites = t.invites?.length ? `<h3>Invited</h3><ul class="rows">${t.invites.map((i) => `<li><span><b>${esc(i.name)}</b> · ${esc(i.role)} · until ${day(i.expires)}</span>${press(t.id, 'uninvite', 'End invitation', i.name, i.github_id)}</li>`).join('')}</ul>` : '';
    const invite = t.role !== 'admin' ? '' : `<h3>Invite somebody</h3><form method="post" action="/teams">${hidden(t.id, 'invite')}<p><label>GitHub name <input name="name" required maxlength="40" autocomplete="off" autocapitalize="off" spellcheck="false"></label></p><p><label>Role <select name="role">${roles('member')}</select></label></p><p><button class="main">Invite</button></p></form>`;
    const changes = t.changes?.length ? `<details><summary>Latest changes (up to 100, from the last 90 days)</summary><ul>${t.changes.map((c) => `<li>${day(c.at)} · ${esc(c.by ?? 'a deleted user')} · ${esc(c.what)} · ${esc(c.name ?? `GitHub ${c.github_id}`)}${c.role ? ` · ${esc(c.role)}` : ''}</li>`).join('')}</ul></details>` : '';
    return `<section class="card"><h2>${esc(t.name)}</h2><ul class="rows">${t.members.map((m) => member(t, m)).join('')}</ul>${invites}${invite}${changes}</section>`;
  };
  const waiting = (data.invites ?? []).map((i) => `<section class="card"><h2>You are invited to ${esc(i.name)}</h2><p>As ${esc(i.role)}, until ${day(i.expires)}. The others in the team see your GitHub name.</p>${press(i.id, 'accept', 'Accept', i.name)}${press(i.id, 'decline', 'Decline', i.name)}</section>`).join('');
  const none = !waiting && !data.teams.length ? '<p>You are in no team. An admin of a team can invite you with your GitHub name. Making a new team is not open yet.</p>' : '';
  return `<h1>Teams</h1>${notice}<p>A team lets several people see the same things on Flisk. A member sees them. An admin also changes them, and invites and removes people.</p>${none}${waiting}${data.teams.map(team).join('')}<p><a href="/">Back to your account</a></p>`;
}
