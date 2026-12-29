// "Let Claude also use Ship?": one more connector for an agent that is already connected, or one less (flisk-sh/connectors ADR 0165).
// The link that an agent gives a person opens the page and gives no right. Only Allow, pressed here, does.
import { askAgentConnector, changeAgentConnector } from './connectors.js';

const FRESH_SECONDS = 24 * 3600; // rule 3 of connectors ADR 0132
export const FLISK_AI = 'flisk-ai';
const OTHERS = ':others';
// How a connector is written in the list of agents. The second part is the box for other people's data (connectors ADR 0134).
export const nameOf = (c) => (c === FLISK_AI ? 'Flisk AI' : c.endsWith(OTHERS) ? `${c.slice(0, -OTHERS.length)}: other people's data` : c);

// The buttons under an agent. The last connector has none, because that is Disconnect, and neither has Flisk AI: its key ends only there.
export function removeButtons(agent, esc) {
  const only = agent.connectors.filter((c) => !c.endsWith(OTHERS)).length < 2;
  const rows = agent.connectors.filter((c) => c !== FLISK_AI && (c.endsWith(OTHERS) || !only))
    .map((c) => `<li>${esc(nameOf(c))} <form method="post" action="/agents/remove" style="display:inline"><input type="hidden" name="id" value="${esc(agent.id)}"><input type="hidden" name="connector" value="${esc(c)}"><button aria-label="Remove ${esc(nameOf(c))}">Remove</button></form></li>`);
  return rows.length ? `<details><summary>Change what it may use</summary><ul>${rows.join('')}</ul></details>` : '';
}

const back = '<p><a href="/">Back to your account</a></p>';

export function agentConnectorPages({ HEAD, esc, ok, auth }) {
  const say = (title, text, status = 200) => ok(`${HEAD(`${title} · Flisk Account`)}<h1>${title}</h1>${text}`, status);
  const notFound = () => say('Not found', `<p>This link is not for an agent of yours, or the connector is not available. Nothing was changed. If you have several accounts, check that you are signed in with the one the agent uses.</p>${back}`, 404);
  const away = () => say('Not available right now', `<p>Nothing was changed. Try again in a moment.</p>${back}`, 503);
  // The change was sent, and no clear answer came: it may count.
  const unsure = () => say('We do not know if it worked', '<p>The change was sent, but no clear answer came back. <a href="/">Look under Agents on your account page</a> to see what the agent may use now.</p>', 502);
  // login: the person who is signed in and has to sign in again, at GitHub and not from login's list (flisk-sh/connectors ADR 0139).
  const signIn = (link, why, status, login = '') => say('Sign in first', `<p>${why}</p><p><a href="/auth/start?${login && `again=1&amp;as=${esc(login)}&amp;`}next=${esc(encodeURIComponent(link))}"><button>Sign in with Flisk</button></a></p>`, status);

  const question = ({ agent, connector: c }, has, now) => {
    const [who, what] = [esc(agent.name), esc(c.title)];
    const days = Math.floor((now / 1000 - agent.created) / 86400);
    const since = days < 1 ? 'less than a day ago' : days === 1 ? '1 day ago' : `${days} days ago`;
    const box = c.others.length ? `<p><label><input type="checkbox" name="others" value="1"> Also: ${esc(c.others.join(', '))}</label>${c.othersData ? `<br><small>${esc(c.othersData)}</small>` : ''}</p>` : '';
    return say(has ? `Let ${who} see more of ${what}?` : `Let ${who} also use ${what}?`, `${c.about ? `<p>${esc(c.about)}</p>` : ''}
<p>You connected ${who} ${since}. It may use ${esc(agent.connectors.map(nameOf).join(', '))} now.</p>
<p>${agent.local ? `What ${what} answers goes to that app. If it is an AI agent, the company that runs it gets it too.` : `What ${what} answers goes to the company that runs ${who}, and its AI model reads it.`} It reads at once. A change waits until you approve it here.</p>
<p>An agent with several connectors can carry what it reads in one to another.</p>
<form method="post" action="/agents/add"><input type="hidden" name="id" value="${esc(agent.id)}"><input type="hidden" name="connector" value="${esc(c.name)}">${box}
<button name="decision" value="allow">Allow</button> <button name="decision" value="deny">Do not allow</button></form>
<p>Only allow what you asked for. You can take it away on your account page at any time.</p>`);
  };

  // GET shows the question. POST is the answer.
  async function add(req, env, s, fetchImpl, now) {
    const posting = req.method === 'POST';
    const form = posting ? await req.formData().catch(() => new FormData()) : null;
    const query = new URL(req.url).searchParams;
    const id = String((posting ? form.get('id') : query.get('agent')) || '').slice(0, 64);
    const connector = String((posting ? form.get('connector') : query.get('connector')) || '').slice(0, 64);
    const link = `/agents/add?${new URLSearchParams({ agent: id, connector })}`;
    if (!s) return signIn(link, 'An agent asks to use one more connector. Sign in to see which one.', posting ? 403 : 200);
    if (posting && form.get('decision') !== 'allow') return say('Not allowed', `<p>Nothing was changed. The agent can go on without it.</p>${back}`);
    if (!auth.isFresh(s, FRESH_SECONDS, now)) return signIn(link, 'This gives an agent more access, so we ask you to sign in again when your last sign-in is more than a day old. Nothing was changed.', posting ? 403 : 200, s.login);
    if (!id || !connector) return notFound();
    let sent = false;
    try {
      const asked = await askAgentConnector(env, s.login, id, connector, fetchImpl, now);
      if (!asked) return notFound();
      const { agent, connector: c } = asked;
      const has = agent.connectors.includes(c.name);
      if (!posting) {
        const all = has && (!c.others.length || agent.connectors.includes(c.name + OTHERS));
        return all ? say(`${esc(agent.name)} can use ${esc(c.title)} already`, `<p>Go back to the conversation and ask it to try again.</p>${back}`) : question(asked, has, now);
      }
      sent = true;
      const { status } = await changeAgentConnector(env, s.login, { id, add: c.name, others: form.get('others') === '1' }, fetchImpl, now);
      if (status === 404) return notFound();
      if (status === 409) return say('Something else changed', `<p>This agent was changed at the same moment. Nothing was added. <a href="${esc(link)}">Look again</a>.</p>`, 409);
      if (status !== 200) return unsure();
      return say('Done', `<p>${esc(agent.name)} can use ${esc(c.title)} now. Go back to the conversation and ask it to go on.</p>${back}`);
    } catch {
      return sent ? unsure() : away();
    }
  }

  async function remove(req, env, s, fetchImpl, now) {
    const form = await req.formData().catch(() => new FormData());
    const [id, connector] = ['id', 'connector'].map((k) => String(form.get(k) || '').slice(0, 80));
    if (!id || !connector) return notFound();
    try {
      const { status } = await changeAgentConnector(env, s.login, { id, remove: connector }, fetchImpl, now);
      if (status === 200) return new Response(null, { status: 303, headers: { location: '/?removed=1', 'cache-control': 'no-store' } });
      if (status === 404) return notFound();
      if (status === 409) return say('Not removed', `<p>It is the last connector of this agent, or the agent was changed at the same moment. To end its access, press Disconnect on your account page.</p>${back}`, 409);
      return unsure();
    } catch {
      return unsure();
    }
  }
  return { add, remove };
}
