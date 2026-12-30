import { SERVICES } from './person-data.js';

// /your-data: get a copy of your data, or ask for its deletion (connectors ADR 0136). The services in person-data.js give a copy
// or delete at once; for the others a person still does it by hand.
// Keep the list in step with docs/your-data-runbook.md.
export const KEEPERS = [
  ['Analytics', 'your websites and their visit counts, and your keys'],
  ['Business', 'your sites and plans'],
  ['Chat', 'the sites, pictures and videos you made, your settings, and connections to GitHub and Linear'],
  ['Connectors', 'the accounts you connected, and what your agents did'],
  ['Fleet', 'your keys, your computers and your settings'],
  ['Founder', 'your businesses'],
  ['Grow', 'your sites and plans'],
  ['Host', 'your computers and keys'],
  ['Inference', 'your keys and how much you used'],
  ['Jobs', 'your agents and jobs'],
  ['Learn', 'your exam results and the questions you saw'],
  ['Login', 'your Flisk user: your GitHub name and number, the day you last signed in, and your teams'],
  ['Platform', 'your projects'],
  ['Search', 'your keys, how many calls you made each day, and the sites you added'],
  ['Ship', 'your projects, their addresses, and your keys'],
  ['Usage', 'how much you used of each product and model on each day, and what it is worth'],
  ['Voto', 'your account and your listings'],
];
const issue = (title, body) => `https://github.com/flisk-sh/account/issues/new?${new URLSearchParams({ title, body })}`;
export const ASK_COPY = issue('Please send me a copy of my data', 'Services (or "all"):\n\nThis issue is public. Do not write private things here.');
export const ASK_DELETE = issue('Please delete my data', 'Services (or "all"):\n\nThis issue is public. Do not write private things here.');

const names = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list.join(''));
const READY = SERVICES.map((s) => s.name);
export const BY_HAND = KEEPERS.map(([n]) => n).filter((n) => !READY.includes(n));

// download: 'ready' shows the button, 'signin' says to sign in first, null (no key yet) shows neither.
const downloadPart = (download) => (!download ? '' : `<h2>${names(READY)}</h2><p>Get one file with what they keep about you, or delete it. The other services cannot do this yet: ask for them below.</p>${download === 'ready'
  ? '<form method="post" action="/your-data/download"><button>Download</button></form><p><a href="/your-data/delete">Delete</a></p>'
  : '<p><a href="/auth/start?next=/your-data">Sign in</a> first, so we know it is you.</p>'}`);

const LOSES = { Platform: 'your projects there. Your websites stay as they are.', Ship: 'your apps are stopped and go offline, with their addresses, secrets and saved keys.',
  Connectors: 'the accounts you connected, and what your agents did. Agents that use them stop working.',
  Chat: 'your computers there are stopped. The pages, pictures and videos you made go offline, and your settings and connections are deleted.',
  Fleet: 'your computers are stopped, and your keys and settings are deleted. Tools that use a Fleet key stop working.',
  Host: 'the computers it started are stopped, and your host keys and your keys at hosting companies are deleted.',
  Inference: 'your Flisk keys stop working, and the key of your own AI provider is deleted.',
  Search: 'your search keys stop working, and your sites and their pages leave its index. A site that somebody else added too stays.',
  Usage: 'the numbers of what you used are gone. What you use after this is counted again.',
  Login: 'your Flisk user, your place in teams and the invitations you sent. A team with only you in it is deleted too. If you are the only admin of a team with other people, first <a href="/teams">make one of them an admin</a>. If you sign in again, you get a new user.' };
// Before a deletion: what goes, a copy first, and the person's own GitHub name typed by hand. wrong: the name did not match.
export const deletePage = (head, esc, login, wrong = false) => `${head('Delete your data · Flisk Account')}<h1>Delete your data</h1><p>This deletes what ${names(READY)} keep about you, now. <b>There is no undo.</b></p>
<ul>${READY.map((n) => `<li><b>${n}</b>: ${LOSES[n]}</li>`).join('')}</ul><p>Take a copy first:</p><form method="post" action="/your-data/download"><button>Download</button></form>
<h2>Delete</h2>${wrong ? '<p role="alert"><b>That is not your GitHub name.</b> Nothing was deleted.</p>' : ''}<form method="post" action="/your-data/delete"><p><label for="name">Type your GitHub name, <b>${esc(login)}</b>, to confirm</label></p><p><input id="name" name="name" autocomplete="off" autocapitalize="off" spellcheck="false" required></p><p><button>Delete from ${names(READY)}</button></p></form>
<p>${names(BY_HAND)} are not part of this. <a href="/your-data">Ask us to delete those</a>.</p><p><a href="/your-data">Cancel</a></p>`;

const SAYS = { completed: 'deleted', in_progress: 'not finished. Something is still running or being stopped there. Try again in a few minutes.', waiting: 'not started. It goes after the others are done. Try again.', failed: 'could not. Some of your data may still be there. Try again.' };
// What happened, one line for each service. Never "all deleted" while one is not done, and never without the ones done by hand.
export const deletedPage = (head, esc, results, login) => {
  const open = results.filter((r) => r.status !== 'completed');
  const stays = results.flatMap((r) => r.stays.map((s) => ({ ...s, name: r.service.name })));
  return `${head('Delete your data · Flisk Account')}<h1>${open.length ? 'Not everything is deleted yet' : `Deleted from ${names(READY)}`}</h1><ul>${results.map((r) => `<li><b>${r.service.name}</b>: ${r.status === 'in_progress' && r.stays.length ? 'not finished. The reason is under “What stays”.' : SAYS[r.status]}</li>`).join('')}</ul>
${open.length ? `<form method="post" action="/your-data/delete"><input type="hidden" name="name" value="${esc(login)}"><button>Try again</button></form>` : ''}
${stays.length ? `<h2>What stays</h2><ul>${stays.map((s) => `<li><b>${esc(s.what)}</b> (${s.name}${s.until ? `, until ${esc(s.until)}` : ''}). ${esc(s.why)}</li>`).join('')}</ul>` : ''}
<h2>Not part of this</h2><p>${names(BY_HAND)}. <a href="/your-data">Ask us to delete those</a>.</p><p><a href="/">Back to your account</a></p>`;
};

// A service did not answer. The person decides; a file with a hole in it is never sent as if it were whole.
export const partPage = (head, { got, missing }) => `${head('Your data · Flisk Account')}<h1>Not every service answered</h1><ul>${got.map((g) => `<li><b>${g.service.name}</b>: ready</li>`).join('')}${missing.map((s) => `<li><b>${s.name}</b>: no answer</li>`).join('')}</ul>
<form method="post" action="/your-data/download"><button>Try again</button></form>${got.length ? `<form method="post" action="/your-data/download"><input type="hidden" name="part" value="1"><p><button>Download without ${names(missing.map((s) => s.name))}</button></p></form>` : ''}<p><a href="/your-data">Back</a></p>`;

export const yourDataPage = (head, esc, download = null) => `${head('Your data · Flisk Account')}<h1>Your data</h1><p>You can get a copy of what Flisk keeps about you, or have it deleted.</p>${downloadPart(download)}
<h2>Ask us</h2><p>A person does this by hand. We answer within one month.</p>
<ul><li><a href="${esc(ASK_COPY)}">Ask for a copy</a></li><li><a href="${esc(ASK_DELETE)}">Ask us to delete it</a></li></ul>
<p>Both links open a GitHub issue. Send it from the GitHub account you use on Flisk, because that is how we know it is you. <b>The issue is public</b>, so do not write private things in it. We never put your data in the issue: we agree there on a private way to send it.</p>
<h2>Do it yourself, now</h2><ul><li><a href="/">Your account</a>: disconnect your connections and agents.</li><li><a href="https://ship.flisk.si/">Ship</a>: delete one project on its page.</li></ul>
<h2>Which services keep something</h2><ul>${KEEPERS.map(([n, what]) => `<li><b>${esc(n)}</b>: ${esc(what)}</li>`).join('')}</ul>
<h2>Good to know</h2><ul><li>Deleted is deleted. There is no undo.</li><li>Copies in our provider's own backups stay until they expire.</li><li>What you published through GitHub stays in its public history there.</li></ul>
<p><a href="/">Back to your account</a></p>`;
