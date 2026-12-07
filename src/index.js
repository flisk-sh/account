import { verifyToken } from './token.js';
import { COOKIE, makeSession, readSession, sessionCookie, SESSION_SECONDS, STATE_COOKIE, stateCookie } from './session.js';
import { BUTTON_JS } from './button.js';
import { DOCS_HTML } from './docs.js';
import { withSecurityHeaders } from './security-headers.js';
import { connectorsOrigin, listConnections, mintAppToken, revokeAllConnections } from './connectors.js';

const ok = (body, status = 200, type = 'text/html; charset=utf-8', cache = 'no-store') => new Response(body, { status, headers: { 'content-type': type, 'cache-control': cache, 'x-robots-tag': 'noindex' } });
const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const HEAD = (title) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="Your Flisk Account: who you are on every Flisk site, in one place. Sign in with GitHub."><title>${title}</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:34rem;margin:3rem auto;padding:0 1rem;background:#0b0b0d;color:#eee}a{color:#22c55e}button{font:inherit;padding:.5rem 1rem;border-radius:.5rem;border:1px solid #333;background:#16161a;color:#eee;cursor:pointer}img{border-radius:50%;vertical-align:middle}li{margin:.25rem 0}</style>`;
// Where a Flisk Account works today. Edit this list as sites start to take sign-in from login.flisk.si.
const SITES = [['Chat', 'https://chat.flisk.si/'], ['Grow', 'https://grow.flisk.si/'], ['Learn', 'https://learn.flisk.si/'], ['Analytics', 'https://analytics.flisk.si/']];

function landing(env) {
  return `${HEAD('Flisk Account')}<h1>Flisk Account</h1><p>One account for every Flisk site. For now you sign in with GitHub.</p><p><a href="/signin"><button>Sign in with Flisk</button></a></p><p><a href="/docs">Use Sign in with Flisk on your site</a></p>`;
}
// "Your connections": the list comes from connectors.flisk.si, fetched here server side. The page never holds an app
// token: a token lives 120 seconds, and a page can sit open longer. The Connect button posts to /connect/<name> here, and
// that route mints a fresh token at click time (see connectPage).
async function connectionsSection(env, s, fetchImpl, now) {
  const unavailable = '<h2>Your connections</h2><p>Connections are not available right now.</p>';
  let list;
  try {
    list = await listConnections(env, s.login, fetchImpl, now);
  } catch {
    return unavailable;
  }
  const rows = list.map((c) => {
    const button = canConnect(c) ? `<form method="post" action="${esc(`/connect/${encodeURIComponent(c.name)}`)}"><button>Connect</button></form>` : '';
    return `<li><b>${esc(c.title)}</b> · ${esc(c.kind)} · ${esc(c.status)} ${button}</li>`;
  }).join('');
  // "Disconnect all" posts to this Worker, which asks for a confirmation before it calls connectors.
  const connected = list.filter(isConnected).length;
  const disconnect = connected ? `<form method="post" action="/disconnect"><button>Disconnect all</button></form>` : '';
  return `<h2>Your connections</h2>${list.length ? `<ul>${rows}</ul>${disconnect}` : '<p>No connections yet.</p>'}`;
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
  return `${HEAD('Disconnect all · Flisk Account')}<h1>Disconnect all?</h1><p>Flisk will revoke every connection it holds for you. Connectors stop working on every Flisk site until you connect them again.</p>${names ? `<ul>${names}</ul>` : '<p>You have no connections.</p>'}<form method="post" action="/disconnect/confirm"><button>Yes, disconnect all</button></form><p><a href="/">Cancel</a></p>`;
}

function page(s, extra = '') {
  const sites = SITES.map(([n, u]) => `<li><a href="${esc(u)}">${esc(n)}</a></li>`).join('');
  return `${HEAD('Your Flisk Account')}<h1>Your Flisk Account</h1><p><img src="https://github.com/${esc(s.login)}.png?size=64" width="48" height="48" alt=""> <b>${esc(s.login)}</b> · GitHub id ${esc(s.id)}</p><h2>Sites</h2><ul>${sites}</ul>${extra}<h2>What Flisk keeps</h2><p>Your GitHub name and number, nothing else. This page stores no profile, no email and no password. Your session is a signed cookie on this browser.</p><form method="post" action="/signout"><button>Sign out</button></form>`;
}

export async function handle(req, env, deps = {}) {
  const fetchImpl = deps.fetch || fetch;
  const now = deps.now ?? Date.now();
  const url = new URL(req.url);

  if (url.pathname === '/') {
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method Not Allowed', { status: 405, headers: { allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8' } });
    const s = await readSession(env.SESSION_SECRET, req, now);
    if (!s) return ok(landing(env));
    const connections = env.CONNECTORS_APP_SECRET ? await connectionsSection(env, s, fetchImpl, now) : '';
    // After "Disconnect all" the redirect carries only the count, and only a plain number is shown.
    const revoked = url.searchParams.get('revoked');
    const notice = /^\d{1,4}$/.test(revoked ?? '') ? `<p>Disconnected ${Number(revoked)} connection${Number(revoked) === 1 ? '' : 's'}.</p>` : '';
    return ok(page(s, notice + connections));
  }
  if (url.pathname.startsWith('/connect/')) {
    if (req.method !== 'POST') return ok('Method Not Allowed', 405, 'text/plain');
    const s = await readSession(env.SESSION_SECRET, req, now);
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
  if (url.pathname === '/disconnect' || url.pathname === '/disconnect/confirm') {
    if (req.method !== 'POST') return ok('Method Not Allowed', 405, 'text/plain');
    const s = await readSession(env.SESSION_SECRET, req, now);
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
  if (url.pathname === '/signin') {
    const state = crypto.randomUUID();
    const back = new URL('/auth', env.PUBLIC_ORIGIN);
    back.searchParams.set('s', state);
    const location = `${env.LOGIN_ORIGIN}/start?return=${encodeURIComponent(back.href)}`;
    return new Response(null, { status: 302, headers: { location, 'set-cookie': stateCookie(state, 600), 'cache-control': 'no-store' } });
  }
  if (url.pathname === '/auth') {
    if (!env.SESSION_SECRET) return ok(`${HEAD('Flisk Account')}<p>This site is not set up yet.</p>`, 503);
    const started = new RegExp(`(?:^|;\\s*)${STATE_COOKIE}=([^;]+)`).exec(req.headers.get('cookie') || '')?.[1];
    if (!started || url.searchParams.get('s') !== started) return ok(`${HEAD('Flisk Account')}<p>Sign-in did not work. <a href="/signin">Try again</a>.</p>`, 400);
    const key = await fetchImpl(`${env.LOGIN_ORIGIN}/key`).then((r) => r.text()).catch(() => '');
    const who = key && (await verifyToken(url.searchParams.get('flisk_token'), key.trim(), env.PUBLIC_ORIGIN, now));
    if (!who) return ok(`${HEAD('Flisk Account')}<p>Sign-in did not work. <a href="/signin">Try again</a>.</p>`, 400);
    const h = new Headers({ location: '/', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
    h.append('set-cookie', sessionCookie(await makeSession(env.SESSION_SECRET, who, now), SESSION_SECONDS));
    h.append('set-cookie', stateCookie('', 0));
    return new Response(null, { status: 302, headers: h });
  }
  if (url.pathname === '/signout') {
    if (req.method !== 'POST') return ok('Method Not Allowed', 405, 'text/plain');
    return new Response(null, { status: 302, headers: { location: '/', 'set-cookie': sessionCookie('', 0), 'cache-control': 'no-store' } });
  }
  if (url.pathname === '/button.js') return ok(BUTTON_JS, 200, 'text/javascript; charset=utf-8', 'public, max-age=3600');
  if (url.pathname === '/docs') return ok(DOCS_HTML, 200, 'text/html; charset=utf-8', 'public, max-age=300');
  if (url.pathname === '/robots.txt') return ok('User-agent: *\nDisallow: /\n', 200, 'text/plain');
  return ok('not found', 404, 'text/plain');
}

export default { fetch: async (req, env) => withSecurityHeaders(await handle(req, env)) };
