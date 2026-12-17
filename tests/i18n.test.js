'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { load, read, ROOT } = require('./helpers');

const LOCALES = ['en-GB', 'fr-FR', 'de-DE'];
function app(language) {
  // girth.js voegt na i18n.js nog vertalingen toe; alleen die blokken laden.
  const a = load(['i18n.js'], undefined, { DB: { settings: { language } } });
  for (const block of read('js/girth.js').matchAll(/Object\.assign\(UI_EXTRA_TRANSLATIONS\[[^\]]+\], \{[\s\S]*?\n\}\);/g)) a.run(block[0]);
  a.run('trCacheReset()');
  return a;
}
const placeholders = s => [...String(s).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(',');

test('elke vaste tekst in de code heeft een Engelse, Franse en Duitse vertaling', () => {
  const keys = new Set();
  for (const file of fs.readdirSync(path.join(ROOT, 'js'))) {
    if (file === 'i18n.js' || !file.endsWith('.js')) continue;
    const src = read('js/' + file);
    for (const m of src.matchAll(/\btrf?\(\s*'((?:[^'\\]|\\.)*)'/g)) keys.add(m[1].replace(/\\'/g, "'"));
  }
  const a = app('nl-BE');
  for (const locale of LOCALES) {
    const dict = a.run(`trDictionary(${JSON.stringify(locale)})`);
    const missing = [...keys].filter(k => !(k in dict));
    assert.deepStrictEqual(missing, [], locale + ' mist vertalingen');
  }
});

test('vertalingen behouden alle {plaatshouders}', () => {
  const a = app('nl-BE');
  for (const locale of LOCALES) {
    const dict = a.run(`trDictionary(${JSON.stringify(locale)})`);
    const broken = Object.entries(dict).filter(([k, v]) => typeof v !== 'string' || placeholders(k) !== placeholders(v)).map(([k]) => k);
    assert.deepStrictEqual(broken, [], locale);
  }
});

test('tr() volgt een taalwissel meteen en trf() vult waarden in', () => {
  const a = app('en-GB');
  assert.strictEqual(a.run("tr('Vernieuwen')"), 'Refresh');
  a.run("DB.settings.language = 'de-DE'");
  assert.strictEqual(a.run("tr('Vernieuwen')"), 'Aktualisieren');
  assert.strictEqual(a.run("trf('Laatste {count} dagen', { count: 7 })"), 'Letzte 7 Tage');
  a.run("DB.settings.language = 'nl-BE'");
  assert.strictEqual(a.run("tr('Vernieuwen')"), 'Vernieuwen');
});
