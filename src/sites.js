// The Flisk sites where this account works. The list is login's (flisk-sh/connectors ADR 0163), so it is never written here.
const LIST = 'https://login.flisk.si/sites';
const isSite = (s) => typeof s?.name === 'string' && /^https:\/\/[a-z0-9.-]+$/.test(s?.url) && typeof s.signIn === 'string';

/** The sites on Flisk Login, or null when login does not answer in two seconds. */
export async function listSites(fetchImpl = fetch) {
  try {
    const res = await fetchImpl(`${LIST}.json`, { signal: AbortSignal.timeout(2000), cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 3600, '300-599': 0 } } });
    const { sites } = await res.json();
    return res.ok && Array.isArray(sites) ? sites.filter(isSite) : null;
  } catch {
    return null;
  }
}

export function sitesSection(sites, esc) {
  const all = `<p><a href="${LIST}">See every site and what works there</a></p>`;
  if (!sites?.length) return `<h2>Sites</h2>${all}`;
  const rows = sites.map((s) => `<li><a href="${esc(s.url)}/">${esc(s.name)}</a>${typeof s.note === 'string' && s.note ? ` · ${esc(s.note)}` : ''}${s.switching === true ? '' : ' · no account switch there'}</li>`).join('');
  return `<h2>Sites</h2><p>You sign in with this account on these ${sites.length} sites. Where nothing else is said, you can switch account there too.</p><ul class="sites">${rows}</ul>${all}`;
}
