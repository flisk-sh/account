import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import worker from '../src/index.js';

const LINK = '<link rel="stylesheet" href="https://flisk.si/assets/fonts/flisk-sans.css?v=1">';
const env = { PUBLIC_ORIGIN: 'https://account.flisk.si', LOGIN_ORIGIN: 'https://login.flisk.si', SESSION_SECRET: 'long-secret' };
const get = (path) => worker.fetch(new Request('https://account.flisk.si' + path), env);

describe('Flisk Sans', () => {
  // every page kind the Worker renders: landing, docs, and the "not set up" error page
  for (const [path, status] of [['/', 200], ['/docs', 200], ['/auth', 503]]) {
    test(`${path} loads the stylesheet, names Flisk Sans and has the CSP`, async () => {
      const r = await get(path);
      expect(r.status).toBe(status);
      const html = await r.text();
      expect(html).toContain(LINK);
      expect(html.indexOf(LINK)).toBeLessThan(html.indexOf('<style>'));
      expect(html).toMatch(/font:400 16px\/1\.5 "Flisk Sans",system-ui/); // Flisk Sans first, the system font only as fallback
      const csp = r.headers.get('content-security-policy');
      expect(csp).toMatch(/style-src [^;]*https:\/\/flisk\.si/);
      expect(csp).toMatch(/font-src https:\/\/raw\.githubusercontent\.com(;|$)/);
      expect(csp).not.toMatch(/font-src[^;]*(googleapis|gstatic|'self')/);
    });
  }
  test('the static privacy page loads it and tells visitors GitHub sees their IP address', () => {
    const html = readFileSync(new URL('../public/privacy/index.html', import.meta.url), 'utf8');
    expect(html).toContain(LINK);
    expect(html.indexOf(LINK)).toBeLessThan(html.indexOf('<style>'));
    expect(html).toContain('"Flisk Sans"');
    expect(html).toContain('GitHub receives your IP address');
    expect(readFileSync(new URL('../PRIVACY.md', import.meta.url), 'utf8')).toContain('GitHub receives your IP address');
  });
});
