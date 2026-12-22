import { SERVICES } from './person-data.js';

// /your-data: get a copy of your data, or ask for its deletion (connectors ADR 0136). The services in person-data.js give a copy
// at once; for the others, and for every deletion, a person still does it by hand.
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

const names = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list.join(''));
const READY = SERVICES.map((s) => s.name);
export const BY_HAND = KEEPERS.map(([n]) => n).filter((n) => !READY.includes(n));

// download: 'ready' shows the button, 'signin' says to sign in first, null (no key yet) shows neither.
const downloadPart = (download) => (!download ? '' : `<h2>Download now</h2><p>One file with what ${names(READY)} keep about you. The other services cannot do this yet: ask for them below.</p>${download === 'ready'
  ? '<form method="post" action="/your-data/download"><button>Download</button></form>'
  : '<p><a href="/signin">Sign in</a> first, so we know it is you.</p>'}`);

// A service did not answer. The person decides; a file with a hole in it is never sent as if it were whole.
export const partPage = (head, { got, missing }) => `${head('Your data · Flisk Account')}<h1>Not every service answered</h1><ul>${got.map((g) => `<li><b>${g.service.name}</b>: ready</li>`).join('')}${missing.map((s) => `<li><b>${s.name}</b>: no answer</li>`).join('')}</ul>
<form method="post" action="/your-data/download"><button>Try again</button></form>${got.length ? `<form method="post" action="/your-data/download"><input type="hidden" name="part" value="1"><p><button>Download without ${names(missing.map((s) => s.name))}</button></p></form>` : ''}<p><a href="/your-data">Back</a></p>`;

export const yourDataPage = (head, esc, download = null) => `${head('Your data · Flisk Account')}<h1>Your data</h1><p>You can get a copy of what Flisk keeps about you, or have it deleted.</p>${downloadPart(download)}
<h2>Ask us</h2><p>A person does this by hand. We answer within one month.</p>
<ul><li><a href="${esc(ASK_COPY)}">Ask for a copy</a></li><li><a href="${esc(ASK_DELETE)}">Ask us to delete it</a></li></ul>
<p>Both links open a GitHub issue. Send it from the GitHub account you use on Flisk, because that is how we know it is you. <b>The issue is public</b>, so do not write private things in it. We never put your data in the issue: we agree there on a private way to send it.</p>
<h2>Do it yourself, now</h2><ul><li><a href="https://platform.flisk.si/">Platform</a>: open the account menu, then Delete my data.</li><li><a href="https://ship.flisk.si/">Ship</a>: delete a project on its page.</li><li><a href="/">Your account</a>: disconnect your connections and agents.</li></ul>
<h2>Which services keep something</h2><ul>${KEEPERS.map(([n, what]) => `<li><b>${esc(n)}</b>: ${esc(what)}</li>`).join('')}</ul>
<h2>Good to know</h2><ul><li>Deleted is deleted. There is no undo.</li><li>Copies in our provider's own backups stay until they expire.</li><li>What you published through GitHub stays in its public history there.</li></ul>
<p><a href="/">Back to your account</a></p>`;
