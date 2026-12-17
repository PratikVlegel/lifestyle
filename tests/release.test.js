'use strict';
// Bewaakt de handmatige stappen bij een release: versies, cache-busters en de offline-lijst.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { read, ROOT } = require('./helpers');

const html = read('index.html'), sw = read('sw.js'), app = read('js/app.js');
const scripts = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map(m => m[1]);
const shell = [...sw.match(/SHELL = \[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);

test('elk script uit index.html staat met dezelfde versie in de offline-lijst van de service worker', () => {
  assert.deepStrictEqual(scripts.filter(s => !shell.includes(s)), []);
  assert.deepStrictEqual(shell.filter(s => s.startsWith('js/') && !scripts.includes(s)), []);
});

test('elk bestand in de offline-lijst bestaat', () => {
  const missing = shell.filter(s => s !== './').map(s => s.split('?')[0]).filter(f => !fs.existsSync(path.join(ROOT, f)));
  assert.deepStrictEqual(missing, []);
});

test('APP_VERSION en de cacheversie van de service worker zijn gelijk', () => {
  const version = app.match(/APP_VERSION = '([\d.]+)'/)[1];
  assert.strictEqual(sw.match(/VERSION = 'vd-([\d.]+)'/)[1], version);
  assert.ok(read('README.md').includes('vd-' + version), 'README heeft een changelog-regel voor vd-' + version);
});

test('alle scripts zijn geldige JavaScript', () => {
  for (const file of ['sw.js', ...fs.readdirSync(path.join(ROOT, 'js')).filter(f => f.endsWith('.js')).map(f => 'js/' + f)]) {
    assert.doesNotThrow(() => new Function(read(file)), file);
  }
});
