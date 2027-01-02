// Prüft, dass Startseite und Hauptmenü auf die übrigen Zähl-Apps der Spieletafel verweisen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');

test('Weitere-Zähler-Navigation ist vorhanden', () => {
  assert.match(html, /<nav class="more-apps"/);
});

for (const href of ["../","../spielblock-allgemein/","../dart/","../doppelkopf/","../kniffel/","../skat/","../triominos/"]) {
  test(`verlinkt auf ${href}`, () => {
    assert.ok(html.includes(`href="${href}"`), `Link fehlt: ${href}`);
  });
}

test('verlinkt nicht auf sich selbst', () => {
  assert.ok(!html.includes('href="../wizard/"'));
});
