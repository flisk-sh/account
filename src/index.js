import { agentConnectorPages, nameOf, removeButtons } from './agent-connectors.js';
import { auth } from './auth.js';
import { BUTTON_JS } from './button.js';
import { DOCS_BODY } from './docs.js';
import { END, esc, HEAD, WIDE } from './look.js';
import { listSites, sitesSection } from './sites.js';
import { withSecurityHeaders } from './security-headers.js';
import { BY_HAND, deletedPage, deletePage, partPage, yourDataPage } from './your-data.js';
import { askCopy, askDelete, canAsk, copyFile } from './person-data.js';
import { changeTeam, readTeams } from './teams.js';
import { TEAMS_PAGE } from './teams-shell.js';
import { approveWaiting, connectorsOrigin, disconnectAgents, listAgents, listConnections, listWaiting, mintAppToken, refuseWaiting, revokeAllConnections } from './connectors.js';

const ok = (body, status = 200, type = 'text/html; charset=utf-8', cache = 'no-store') => new Response(type.startsWith('text/html') ? body + END : body, { status, headers: { 'content-type': type, 'cache-control': cache, 'x-robots-tag': 'noindex' } });

const agentPages = agentConnectorPages({ HEAD, esc, ok, auth });

// What a signed-in person finds here, said to one who is not. The grey shapes stand for their picture and name.
const LANDING = `${WIDE('Flisk Account')}<div class="wrap"><div class="big">
<h1>One account. <span class="px">Every Flisk site.</span></h1>
<p class="lede">See who you are on Flisk, and what may act for you. For now you sign in with GitHub.</p>
<p class="acts"><a class="btn main" href="/auth/start">Sign in with Flisk</a></p>
</div>
<div class="card"><div class="who" aria-hidden="true"><span class="face"></span><span><span class="bar"></span><span class="bar"></span></span></div>
<ul>
<li><h3>Agents</h3><span class="dim">Which AI agents may act for you, and what each one did. Disconnect any of them.</span></li>
<li><h3>Waiting changes</h3><span class="dim">What an agent wants to change. Nothing runs until you approve it.</span></li>
<li><h3>Connections</h3><span class="dim">The accounts you connected to Flisk, such as GitHub.</span></li>
<li><h3>Teams</h3><span class="dim">Who else sees your team's things on Flisk.</span></li>
<li><h3><a href="/your-data">Your data</a></h3><span class="dim">Get a copy or delete it.</span></li>
</ul></div></div>
<div class="plain"><div class="wrap"><div><h2>Use it on your own site</h2><p class="dim">People sign in to your site with their Flisk Account. You write no OAuth app and hold no secret.</p><p><a class="btn" href="/docs">Read how</a></p></div>
<pre tabindex="0"><code>${esc('<script src="https://account.flisk.si/button.js"\n        defer></script>\n<a data-flisk-signin\n   data-return="https://app.acme.com/auth"></a>')}</code></pre></div></div>`;

// "Your connections": the list comes from connectors.flisk.si, fetched here server side. The page never holds an app
// token: a token lives 120 seconds, and a page can sit open longer. The Connect button posts to /connect/<name> here, and
// that route mints a fresh token at click time (see connectPage).
const STATUS = { connected: 'connected', needs_reconnect: 'connect it again', not_connected: 'not connected', available: 'ready' };
const part = (html) => `<section class="card">${html}</section>`;
async function connectionsSection(env, s, fetchImpl, now) {
  const unavailable = { html: part('<h2 id="connections">Your connections</h2><p>Connections are not available right now.</p>') };
  let list;
  try {
    list = await listConnections(env, s.login, fetchImpl, now);
  } catch {
    return unavailable;
  }
  const row = (c) => {
    const button = canConnect(c) ? `<form method="post" action="${esc(`/connect/${encodeURIComponent(c.name)}`)}"><button aria-label="Connect ${esc(c.title)}">Connect</button></form>` : '';
    return `<li><span><b>${esc(c.title)}</b> · ${esc(STATUS[c.status] ?? c.status)}</span>${button}</li>`;
  };
  const rows = (some) => (some.length ? `<ul class="rows">${some.map(row).join('')}</ul>` : '');
  // What is connected comes first. What needs no connecting is folded away: there is nothing to do there.
  const yours = list.filter(isConnected);
  const open = list.filter((c) => !isConnected(c) && c.status !== 'available');
  const ready = list.filter((c) => c.status === 'available');
  const more = ready.length ? `<details><summary>${ready.length} more work${ready.length === 1 ? 's' : ''} without connecting</summary>${rows(ready)}</details>` : '';
  // "Disconnect all" posts to this Worker, which asks for a confirmation before it calls connectors.
  const connected = yours.length;
  const disconnect = connected ? `<form method="post" action="/disconnect"><button>Disconnect all</button></form>` : '';
  return { connected, html: part(`<h2 id="connections">Your connections</h2>${connected ? '' : '<p>No connections yet.</p>'}${rows(yours)}${disconnect}${rows(open)}${more}`) };
}

const when = (sec, now) => {
  if (!sec) return 'never';
  const mins = Math.max(0, Math.round((now / 1000 - sec) / 60));
  return mins < 1 ? 'just now' : mins < 90 ? `${mins} min ago` : mins < 2880 ? `${Math.round(mins / 60)} h ago` : `${Math.round(mins / 1440)} days ago`;
};

// "Agents": the outside agents the visitor signed in (ADR 0128), with when each was last used, what it did, and Disconnect.
async function agentsSection(env, s, fetchImpl, now) {
  let agents;
  let waiting;
  try {
    [agents, waiting] = await Promise.all([listAgents(env, s.login, fetchImpl, now), listWaiting(env, s.login, fetchImpl, now)]);
  } catch {
    return { html: '' };
  }
  const link = waiting.length ? `<a class="wait" href="/waiting"><b>${waiting.length} change${waiting.length === 1 ? '' : 's'} waiting for you</b></a>` : '';
  const counts = { agents: agents.length, waiting: waiting.length };
  if (!agents.length) return { ...counts, html: `${link}${part('<h2 id="agents">Agents</h2><p>No agent is signed in. Add <code>https://connectors.flisk.si/mcp</code> as a connector in Claude to sign one in.</p>')}` };
  const rows = agents.map((a) => {
    const calls = a.recent.map((r) => `<li>${esc(when(r.at, now))} · ${esc(r.connector)} · ${esc(r.action)} · ${esc(r.code)}</li>`).join('');
    return `<li><b>${esc(a.name)}</b> · ${esc(a.connectors.map(nameOf).join(', ') || 'no connectors')}<br><span class="dim">Last used ${esc(when(a.lastUsed, now))} · ${a.callsToday} call${a.callsToday === 1 ? '' : 's'} today</span>
<details><summary>What it did (30 days, no arguments)</summary><ul>${calls || '<li>Nothing yet.</li>'}</ul></details>
${removeButtons(a, esc)}
<form method="post" action="/agents/disconnect"><input type="hidden" name="id" value="${esc(a.id)}"><button>Disconnect</button></form></li>`;
  }).join('');
  // One button for every agent (ADR 0128): the one under Your connections is not shown when there are none.
  const all = agents.length > 1 ? '<form method="post" action="/agents/disconnect"><input type="hidden" name="all" value="1"><button>Disconnect all agents</button></form>' : '';
  return { ...counts, html: `${link}${part(`<h2 id="agents">Agents</h2><ul>${rows}</ul>${all}`)}` };
}

// The page of changes waiting for a yes: what the agent wants to do, in the words the connector wrote, with Approve and Refuse.
function waitingPage(list, notice = '', now = Date.now()) {
  const rows = list.map((w) => `<li><b>${esc(w.summary || `${w.connector}: ${w.action}`)}</b><br>${esc(w.connector)} · ${esc(w.action)}${w.expires ? ` · waits until ${esc(new Date(w.expires * 1000).toISOString().slice(11, 16))} UTC` : ''}
<form method="post" action="/waiting/approve"><input type="hidden" name="id" value="${esc(w.id)}"><button class="main">Approve</button> <button formaction="/waiting/refuse">Refuse</button></form></li>`).join('');
  return `${HEAD('Waiting changes · Flisk Account')}<h1>Waiting changes</h1>${notice}<p>An outside agent asked for these. Nothing runs until you approve it. A change you refuse never runs, and the agent is told. A change expires 10 minutes after it was asked for.</p>${list.length ? `<ul>${rows}</ul>` : '<p>Nothing is waiting.</p>'}<p><a href="/">Back to your account</a></p>`;
}

// A connection the visitor can start from this page: an OAuth or user-key one that is not connected yet.
const canConnect = (c) => (c.kind === 'oauth' || c.kind === 'user-key') && (c.status === 'not_connected' || c.status === 'needs_reconnect');

// The short page after Connect: a fresh manage token in a hidden field, minted when the visitor clicked, so it is good
// for its full 120 seconds. Still no script and no token in a URL.
function connectPage(env, c, token) {
  const origin = connectorsOrigin(env);
  return `${HEAD('Connect · Flisk Account')}<h1>Connect ${esc(c.title)}</h1><p>Flisk sends you to ${esc(c.title)} to approve the connection. If this page says the link expired, go back to your account and press Connect again.</p><form method="post" action="${esc(`${origin}/connect/${encodeURIComponent(c.name)}/start`)}"><input type="hidden" name="t" value="${esc(token)}"><input type="hidden" name="return" value="${esc(`${env.PUBLIC_ORIGIN}/`)}"><button>Continue to ${esc(c.title)}</button></form><p><a href="/">Cancel</a></p>`;
}

// Only a connection the visitor really has counts: not_connected and available entries are catalog rows, not connections.
const isConnected = (c) => c.status === 'connected' || c.status === 'needs_reconnect';

// The confirmation step before "Disconnect all": the list of what goes, and the one button that does it.
function confirmPage(list) {
  const names = list.map((c) => `<li>${esc(c.title)}</li>`).join('');
  return `${HEAD('Disconnect all · Flisk Account')}<h1>Disconnect all?</h1><p>Flisk will revoke every connection it holds for you, and sign out every outside agent (the ones under Agents). Connectors stop working on every Flisk site until you connect them again.</p>${names ? `<ul>${names}</ul>` : '<p>You have no connections.</p>'}<form method="post" action="/disconnect/confirm"><button>Yes, disconnect all</button></form><p><a href="/">Cancel</a></p>`;
}

// What the Flisk side menu shows (flisk.si/assets/side.js). A number that connectors.flisk.si did not give is left out, never shown as none.
export function sideMenu(login, { agents, waiting, connected, isWaitingPage = false } = {}) {
  const count = (n, signal = String(n)) => (n ? { signal } : {});
  const menu = {
    rows: [
      { label: 'Your account', picture: 'login', href: '/' },
      { label: 'Agents', picture: 'bot', href: '/#agents', ...count(agents, `${agents} signed in`) },
      { label: 'Connections', picture: 'connectors', href: '/#connections', ...count(connected, `${connected} connected`) },
      { label: 'Waiting changes', picture: 'checks', href: '/waiting', ...(waiting ? { signal: `${waiting} waiting`, tone: 'warn' } : {}) },
    ],
    foot: [{ label: 'Teams', picture: 'login', href: '/teams' }, { label: 'Your data', picture: 'download', href: '/your-data' }, { label: 'Docs', picture: 'doc', href: '/docs' }],
    // On the page of the changes themselves the alert would lead nowhere.
    ...(waiting && !isWaitingPage ? { alert: { title: waiting === 1 ? '1 change waits for your yes' : `${waiting} changes wait for your yes`, about: 'Nothing runs until you approve it.', action: 'See it', href: '/waiting' } } : {}),
    account: { name: login, switchTo: '/auth/start?switch=1' },
  };
  // Sign out is a form of the first page: there the menu presses it. A name in it cannot close the script tag.
  return `<script id="side-menu">window.fliskMenu=${JSON.stringify(menu).replace(/</g, '\\u003c')};addEventListener('DOMContentLoaded',()=>{const f=document.querySelector('form[action^="/auth/signout"]');if(f){fliskMenu.account.signOut=()=>f.submit();dispatchEvent(new Event('flisk:menu'))}})</script>`;
}

function page(s, sites, extra = '', counts = {}) {
  return `${WIDE('Your Flisk Account')}${sideMenu(s.login, counts)}<div class="wrap"><div class="stay"><h1>Your Flisk Account</h1>
<div class="who"><img src="https://github.com/${esc(s.login)}.png?size=112" width="56" height="56" alt=""><div><b>${esc(s.login)}</b><span class="dim">GitHub id ${esc(s.id)}</span></div></div>
<div class="acts"><a class="btn" href="/auth/start?switch=1">Switch account</a><form method="post" action="/auth/signout"><button>Sign out</button></form></div></div>
<div>${extra}${part('<h2>Teams</h2><p>Let other people see the same things on Flisk. <a href="/teams">Your teams and invitations</a></p>')}${part(sitesSection(sites, esc))}${part('<h2>What Flisk keeps</h2><p>This page keeps your GitHub name and number in a signed cookie on this browser, and nothing on a server. Other Flisk services keep what you make there. <a href="/your-data">See what, get a copy or delete it</a>.</p>')}</div></div>`;
}

// A tab opened as one account must not act for another that was switched to later (flisk-sh/connectors ADR 0133, rule 3). Every
// form of a signed-in page carries the GitHub id it was drawn for, and a change with another id, or none, is refused.
// Signing out is let through: it can only end the session.
const FORMS = /((?:<form method="post" |<button form)action="\/[^"?]*)"/g;
// /signin and /signout are the old addresses.
const isSignOut = (path) => path === '/auth/signout' || path === '/signout';
const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
export async function handle(req, env, deps = {}) {
  const url = new URL(req.url);
  const s = await auth.read(req, env, deps.now ?? Date.now());
  if (s && req.method === 'POST' && !isSignOut(url.pathname) && url.pathname !== '/api/teams' && auth.fromOurPages(req, env) && url.searchParams.get('as') !== String(s.id)) {
    return ok(`${HEAD('Flisk Account')}<h1>You switched account</h1><p>This browser is now signed in as <b>${esc(s.login)}</b>, and the page you used was opened before that. Nothing was changed.</p><p><a href="/">Go on as ${esc(s.login)}</a></p>`, 409);
  }
  const res = await route(req, env, deps);
  if (!s || !res.headers.get('content-type')?.startsWith('text/html') || res.headers.get('cache-control') !== 'no-store') return res;
  return new Response((await res.text()).replace(FORMS, `$1?as=${s.id}"`), res);
}

async function route(req, env, deps) {
  const fetchImpl = deps.fetch || fetch;
  const now = deps.now ?? Date.now();
  const url = new URL(req.url);
  // Every change must come from a page of this site.
  if (req.method === 'POST' && !auth.fromOurPages(req, env)) return ok(`${HEAD('Flisk Account')}<p>This request did not come from this site. <a href="/">Back to your account</a>.</p>`, 403);

  if (url.pathname === '/') {
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method Not Allowed', { status: 405, headers: { allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8' } });
    const s = await auth.read(req, env, now);
    if (!s) return ok(LANDING);
    const sites = listSites(fetchImpl);
    const [agents, connections] = env.CONNECTORS_APP_SECRET ? await Promise.all([agentsSection(env, s, fetchImpl, now), connectionsSection(env, s, fetchImpl, now)]) : [{ html: '' }, { html: '' }];
    // After "Disconnect all" the redirect carries only the count, and only a plain number is shown.
    const revoked = url.searchParams.get('revoked');
    const notice = /^\d{1,4}$/.test(revoked ?? '') ? `<p class="said" role="status">Disconnected ${Number(revoked)} connection${Number(revoked) === 1 ? '' : 's'}.</p>` : '';
    const removed = url.searchParams.get('removed') === '1' ? '<p class="said" role="status">Removed. The agent cannot use it any more. A change it asked for before still waits for your yes.</p>' : '';
    return ok(page(s, await sites, notice + removed + agents.html + connections.html, { ...agents, ...connections }));
  }
  if (url.pathname.startsWith('/connect/')) {
    if (req.method !== 'POST') return ok('Method Not Allowed', 405, 'text/plain');
    const s = await auth.read(req, env, now);
    if (!s) return new Response(null, { status: 302, headers: { location: '/', 'cache-control': 'no-store' } });
    if (!env.CONNECTORS_APP_SECRET) return ok(`${HEAD('Flisk Account')}<p>Connections are not set up here.</p>`, 503);
    let name;
    try {
      name = decodeURIComponent(url.pathname.slice('/connect/'.length));
    } catch {
      return new Response(null, { status: 302, headers: { location: '/', 'cache-control': 'no-store' } });
    }
    let list;
    try {
      list = await listConnections(env, s.login, fetchImpl, now);
    } catch {
      return ok(`${HEAD('Flisk Account')}<p>Connections are not available right now. <a href="/">Back to your account</a>.</p>`, 503);
    }
    const c = list.find((x) => x.name === name);
    if (!c || !canConnect(c)) return new Response(null, { status: 302, headers: { location: '/', 'cache-control': 'no-store' } });
    return ok(connectPage(env, c, await mintAppToken(env.CONNECTORS_APP_SECRET, s.login, ['manage'], now)));
  }
  if (url.pathname === '/agents/add' || url.pathname === '/agents/remove') {
    const adding = url.pathname === '/agents/add';
    if (req.method !== 'POST' && !(adding && req.method === 'GET')) return ok('Method Not Allowed', 405, 'text/plain');
    if (!env.CONNECTORS_APP_SECRET) return ok(`${HEAD('Flisk Account')}<p>Connections are not set up here.</p>`, 503);
    const s = await auth.read(req, env, now);
    if (adding) return agentPages.add(req, env, s, fetchImpl, now);
    if (!s) return new Response(null, { status: 302, headers: { location: '/', 'cache-control': 'no-store' } });
    return agentPages.remove(req, env, s, fetchImpl, now);
  }
  if (url.pathname === '/waiting' || url.pathname === '/waiting/approve' || url.pathname === '/waiting/refuse' || url.pathname === '/agents/disconnect') {
    const posting = url.pathname !== '/waiting';
    if (req.method !== (posting ? 'POST' : 'GET')) return ok('Method Not Allowed', 405, 'text/plain');
    const s = await auth.read(req, env, now);
    if (!s) return new Response(null, { status: 302, headers: { location: '/', 'cache-control': 'no-store' } });
    if (!env.CONNECTORS_APP_SECRET) return ok(`${HEAD('Flisk Account')}<p>Connections are not set up here.</p>`, 503);
    const unavailable = ok(`${HEAD('Flisk Account')}<p>Connections are not available right now. <a href="/">Back to your account</a>.</p>`, 503);
    const form = posting ? await req.formData().catch(() => new FormData()) : new FormData();
    const id = String(form.get('id') || '');
    const waitingHere = (list, notice) => waitingPage(list, notice, now).replace('<h1>', () => `${sideMenu(s.login, { waiting: list.length, isWaitingPage: true })}<h1>`);
    const every = url.pathname === '/agents/disconnect' && form.get('all') === '1';
    try {
      if (url.pathname === '/waiting') return ok(waitingHere(await listWaiting(env, s.login, fetchImpl, now), ''));
      if (url.pathname === '/agents/disconnect') {
        if (!id && !every) return new Response(null, { status: 302, headers: { location: '/', 'cache-control': 'no-store' } });
        const n = await disconnectAgents(env, s.login, every ? { all: true } : { id }, fetchImpl, now);
        return new Response(null, { status: 303, headers: { location: `/?revoked=${Math.min(n, 9999)}`, 'cache-control': 'no-store' } });
      }
      // Approve or refuse: the token is minted now, for this one click.
      if (!id) return new Response(null, { status: 302, headers: { location: '/waiting', 'cache-control': 'no-store' } });
      if (url.pathname === '/waiting/refuse') {
        const { status } = await refuseWaiting(env, s.login, id, fetchImpl, now);
        const notice = status === 200 ? '<p><b>Refused.</b> Nothing was changed, and the agent is told.</p>' : status === 410 ? '<p><b>Too late.</b> It expired, or it was already approved and may have run.</p>' : status === 404 ? '<p><b>Not found.</b> It may have been disconnected.</p>' : '<p><b>It did not work.</b> The change may still be waiting. Try again.</p>';
        return ok(waitingHere(await listWaiting(env, s.login, fetchImpl, now).catch(() => []), notice), status === 200 ? 200 : 409);
      }
      const { status } = await approveWaiting(env, s.login, id, fetchImpl, now);
      const notice = status === 200 ? '<p><b>Done.</b> The change was made.</p>' : status === 410 ? '<p><b>Too late.</b> It expired or was already used. Ask the agent again.</p>' : status === 404 ? '<p><b>Not found.</b> It may have been disconnected.</p>' : '<p><b>It did not work.</b> Nothing was changed that you can rely on; check the connector before trying again.</p>';
      return ok(waitingHere(await listWaiting(env, s.login, fetchImpl, now).catch(() => []), notice), status === 200 ? 200 : 409);
    } catch {
      return unavailable;
    }
  }
  if (url.pathname === '/disconnect' || url.pathname === '/disconnect/confirm') {
    if (req.method !== 'POST') return ok('Method Not Allowed', 405, 'text/plain');
    const s = await auth.read(req, env, now);
    if (!s) return new Response(null, { status: 302, headers: { location: '/', 'cache-control': 'no-store' } });
    if (!env.CONNECTORS_APP_SECRET) return ok(`${HEAD('Flisk Account')}<p>Connections are not set up here.</p>`, 503);
    if (url.pathname === '/disconnect') {
      try {
        return ok(confirmPage((await listConnections(env, s.login, fetchImpl, now)).filter(isConnected)));
      } catch {
        return ok(`${HEAD('Flisk Account')}<p>Connections are not available right now. <a href="/">Back to your account</a>.</p>`, 503);
      }
    }
    try {
      const revoked = await revokeAllConnections(env, s.login, fetchImpl, now);
      return new Response(null, { status: 303, headers: { location: `/?revoked=${Math.min(Math.max(0, Math.trunc(revoked)), 9999)}`, 'cache-control': 'no-store' } });
    } catch {
      return ok(`${HEAD('Flisk Account')}<p>Could not disconnect. <a href="/">Back to your account</a> and try again.</p>`, 502);
    }
  }
  if (url.pathname === '/auth/start' || url.pathname === '/signin') return auth.start(req, env);
  if (url.pathname === '/auth') {
    if (!auth.ready(env)) return ok(`${HEAD('Flisk Account')}<p>This site is not set up yet.</p>`, 503);
    const { user, next } = await auth.done(req, env, now);
    if (!user) return ok(`${HEAD('Flisk Account')}<p>Sign-in did not work. <a href="/auth/start">Try again</a>.</p>`, 400);
    return auth.finish(env, user, next, now);
  }
  if (isSignOut(url.pathname)) {
    if (req.method !== 'POST') return ok('Method Not Allowed', 405, 'text/plain');
    return new Response(null, { status: 302, headers: { location: '/', 'set-cookie': auth.signOut(env), 'cache-control': 'no-store' } });
  }
  if (url.pathname === '/button.js') return ok(BUTTON_JS, 200, 'text/javascript; charset=utf-8', 'public, max-age=3600');
  if (url.pathname === '/docs') return ok(`${HEAD('Sign in with Flisk: docs', 'Use Flisk Account as single sign-on on your own site: register an origin, add the button, check one signed token.')}${DOCS_BODY}`, 200, 'text/html; charset=utf-8', 'public, max-age=300');
  // The Team page is an app (web/): the Worker serves the page around it, and answers its two calls.
  if (url.pathname === '/teams') {
    if (req.method !== 'GET' && req.method !== 'HEAD') return ok('Method Not Allowed', 405, 'text/plain');
    const s = await auth.read(req, env, now);
    if (!s) return new Response(null, { status: 302, headers: { location: '/auth/start?next=/teams', 'cache-control': 'no-store' } });
    // The calls to login are signed with the key that flisk-sh/secrets gives this Worker.
    if (!canAsk(env)) return ok(`${HEAD('Teams · Flisk Account')}<h1>Teams</h1><p>Teams are not set up here.</p>`, 503);
    return ok(TEAMS_PAGE);
  }
  if (url.pathname === '/api/me') {
    const s = await auth.read(req, env, now);
    return json({ id: s?.id ?? null, login: s?.login ?? null });
  }
  if (url.pathname === '/api/teams') {
    if (req.method !== 'GET' && req.method !== 'POST') return ok('Method Not Allowed', 405, 'text/plain');
    const s = await auth.read(req, env, now);
    if (!s) return json({ error: 'Sign in first.' }, 401);
    if (!canAsk(env)) return json({ error: 'Teams are not set up here.' }, 503);
    // The page says which account it was opened with, so an old tab cannot show or change the teams of another one. A press always says it.
    const openedAs = req.headers.get('x-flisk-account');
    if (openedAs !== String(s.id) && (openedAs !== null || req.method === 'POST')) return json({ error: `This browser is now signed in as ${s.login}. Nothing was changed.`, needs: 'reload' }, 409);
    if (req.method === 'POST') {
      const done = await changeTeam(env, s, await req.json().catch(() => null), fetchImpl, now);
      return done.ok ? json({ done: true }) : json({ error: done.error }, 409);
    }
    const data = await readTeams(env, s, fetchImpl, now);
    return data ? json(data) : json({ error: 'Flisk Login did not answer.' }, 503);
  }
  // Never cached: the page is different for a signed-in person.
  if (url.pathname === '/your-data') {
    const s = canAsk(env) ? await auth.read(req, env, now) : null;
    return ok(yourDataPage(HEAD, esc, canAsk(env) ? (s ? 'ready' : 'signin') : null));
  }
  if (url.pathname === '/your-data/download') {
    if (req.method !== 'POST') return ok('Method Not Allowed', 405, 'text/plain');
    const s = canAsk(env) ? await auth.read(req, env, now) : null;
    if (!s) return new Response(null, { status: 303, headers: { location: '/your-data', 'cache-control': 'no-store' } });
    const part = (await req.formData().catch(() => new FormData())).get('part') === '1';
    const copy = await askCopy(env, s, fetchImpl, now);
    if (!copy.got.length || (copy.missing.length && !part)) return ok(partPage(HEAD, copy), 502);
    return new Response(copyFile(s, copy, BY_HAND, now), {
      headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="flisk-data-${new Date(now).toISOString().slice(0, 10)}.json"`, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
    });
  }
  // Deleting cannot be undone, so it needs a sign-in from the last hour and the person's GitHub name typed by hand.
  if (url.pathname === '/your-data/delete') {
    if (req.method !== 'GET' && req.method !== 'POST') return ok('Method Not Allowed', 405, 'text/plain');
    const s = canAsk(env) ? await auth.read(req, env, now) : null;
    if (!s) return new Response(null, { status: 303, headers: { location: '/your-data', 'cache-control': 'no-store' } });
    if (!auth.isFresh(s, 3600, now)) return ok(`${HEAD('Delete your data · Flisk Account')}<h1>Sign in again first</h1><p>Deleting cannot be undone, so we ask you to sign in again when your last sign-in is more than an hour old. Nothing was deleted.</p><p><a href="/auth/start?again=1&amp;as=${esc(s.login)}&amp;next=/your-data/delete"><button>Sign in with Flisk</button></a></p><p><a href="/your-data">Cancel</a></p>`, req.method === 'GET' ? 200 : 403);
    if (req.method === 'GET') return ok(deletePage(HEAD, esc, s.login));
    const typed = String((await req.formData().catch(() => new FormData())).get('name') || '').trim().replace(/^@/, '');
    if (typed.toLowerCase() !== s.login.toLowerCase()) return ok(deletePage(HEAD, esc, s.login, true), 400);
    const results = await askDelete(env, s, fetchImpl, now);
    return ok(deletedPage(HEAD, esc, results, s.login), results.every((x) => x.status === 'completed') ? 200 : 502);
  }
  if (url.pathname === '/robots.txt') return ok('User-agent: *\nDisallow: /\n', 200, 'text/plain');
  return ok('not found', 404, 'text/plain');
}

export default { fetch: async (req, env) => withSecurityHeaders(await handle(req, env)) };
