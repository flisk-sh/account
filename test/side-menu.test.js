import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

test('the Flisk side menu is asked for once signed in, and nowhere else', () => {
  const source = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
  expect(source.split("<script id=\"side-menu\">window.fliskMenu={}</script>").length).toBe(2);
  expect(source.split(/window\.fliskMenu ?=(?!=)/).length).toBe(2);
});
