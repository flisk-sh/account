// /your-data: how to ask for a copy of your data, or for its deletion, while that is done by hand (connectors ADR 0136, step 1).
// Keep the list in step with docs/your-data-runbook.md.
export const KEEPERS = [
  ['Analytics', 'your websites and their visit counts, and your keys'],
  ['Chat', 'the sites, pictures and videos you made, your settings, and connections to GitHub and Linear'],
  ['Connectors', 'the accounts you connected, and what your agents did'],
  ['Fleet', 'your keys, your computers and your settings'],
  ['Founder', 'your businesses'],
  ['Grow', 'your sites and plans'],
  ['Host', 'your computers and keys'],
  ['Inference', 'your keys and how much you used'],
  ['Jobs', 'your agents and jobs'],
  ['Platform', 'your projects'],
  ['Ship', 'your projects, their addresses, and your keys'],
  ['Voto', 'your account and your listings'],
];
const issue = (title, body) => `https://github.com/flisk-sh/account/issues/new?${new URLSearchParams({ title, body })}`;
export const ASK_COPY = issue('Please send me a copy of my data', 'Services (or "all"):\n\nThis issue is public. Do not write private things here.');
export const ASK_DELETE = issue('Please delete my data', 'Services (or "all"):\n\nThis issue is public. Do not write private things here.');

export const yourDataPage = (head, esc) => `${head('Your data · Flisk Account')}<h1>Your data</h1><p>You can ask for a copy of what Flisk keeps about you, or ask us to delete it. For now a person does this by hand. We answer within one month.</p>
<ul><li><a href="${esc(ASK_COPY)}">Ask for a copy</a></li><li><a href="${esc(ASK_DELETE)}">Ask us to delete it</a></li></ul>
<p>Both links open a GitHub issue. Send it from the GitHub account you use on Flisk, because that is how we know it is you. <b>The issue is public</b>, so do not write private things in it. We never put your data in the issue: we agree there on a private way to send it.</p>
<h2>Do it yourself, now</h2><ul><li><a href="https://platform.flisk.si/">Platform</a>: open the account menu, then Delete my data.</li><li><a href="https://ship.flisk.si/">Ship</a>: delete a project on its page.</li><li><a href="/">Your account</a>: disconnect your connections and agents.</li></ul>
<h2>Which services keep something</h2><ul>${KEEPERS.map(([n, what]) => `<li><b>${esc(n)}</b>: ${esc(what)}</li>`).join('')}</ul>
<h2>Good to know</h2><ul><li>Deleted is deleted. There is no undo.</li><li>Copies in our provider's own backups stay until they expire.</li><li>What you published through GitHub stays in its public history there.</li></ul>
<p><a href="/">Back to your account</a></p>`;
