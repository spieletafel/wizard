// Führt sw.js mit nachgebautem Cache-Speicher aus. Wichtig: Die Apps teilen sich eine Adresse,
// deshalb darf das Aufräumen nie die Caches der anderen Apps treffen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const lies = (p) => readFileSync(join(root, p), 'utf8');

function starte(keys) {
  const handler = {};
  const geloescht = [];
  const ctx = vm.createContext({
    self: { addEventListener: (typ, fn) => { handler[typ] = fn; }, clients: { claim() {} }, skipWaiting() {} },
    caches: { keys: async () => keys, delete: async (k) => geloescht.push(k) },
  });
  vm.runInContext(`${lies('sw.js')}\nself.info = { PREFIX, CACHE, ASSETS };`, ctx);
  return { handler, geloescht, info: ctx.self.info };
}

test('Aktivieren löscht nur eigene alte Caches', async () => {
  const { PREFIX, CACHE } = starte([]).info;
  const { handler, geloescht } = starte([`${PREFIX}0`, CACHE, 'andere-app-v1']);
  let fertig;
  handler.activate({ waitUntil: (p) => { fertig = p; } });
  await fertig;
  assert.deepEqual(geloescht, [`${PREFIX}0`]);
  assert.ok(CACHE.startsWith(PREFIX));
});

test('Alle Dateien für den Offline-Betrieb existieren', () => {
  for (const pfad of starte([]).info.ASSETS) assert.ok(existsSync(join(root, pfad)), `fehlt: ${pfad}`);
});

test('Die App registriert den Service Worker', () => {
  assert.match(lies('js/app.js'), /serviceWorker\.register\('(\.\/)?sw\.js'\)/);
});
