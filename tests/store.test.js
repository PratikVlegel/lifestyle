'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./helpers');

const T = { tr: s => s, trf: s => s, currentLocale: () => 'nl-BE' };
const fresh = stored => load(['store.js'], stored, T);

test('een prep zonder voedingswaarden wordt hersteld in plaats van te crashen', () => {
  const app = fresh(JSON.stringify({ v: 1, preps: [{ id: 'p1', name: 'Chili', portions: 4, ingredients: [{ name: 'bonen', grams: 400 }, null] }] }));
  const ing = app.run('DB.preps[0].ingredients');
  assert.strictEqual(ing.length, 1);
  assert.deepStrictEqual(Object.keys(ing[0].per).sort(), ['carbs', 'fat', 'fiber', 'kcal', 'protein']);
});

test('ongeldige herinneringen vallen weg, zonder herinneringen komen de standaard terug', () => {
  const app = fresh(JSON.stringify({ v: 1, reminders: [{ id: 'x', label: 'Lunch', time: '25:00', kind: 'lunch' }] }));
  assert.ok(app.run('DB.reminders.length') > 0);
  assert.ok(app.run("DB.reminders.every(r => /^([01]\\d|2[0-3]):[0-5]\\d$/.test(r.time))"));
});

test('import weigert een kapotte back-up en laat het dagboek ongemoeid', () => {
  const app = fresh();
  app.run("getDay('2026-12-01', true).weight = 80; save();");
  const before = app.mem.get('vd-data-v1');
  assert.throws(() => app.run("importJSON({ days: { '2026-12-02': { meals: [{ kcal: 'veel' }] } } }, 'merge')"));
  assert.throws(() => app.run("importJSON({ preps: [{ id: 'p', name: 'x', ingredients: 'geen lijst' }] }, 'merge')"));
  assert.strictEqual(app.run("DB.days['2026-12-01'].weight"), 80);
  assert.strictEqual(app.mem.get('vd-data-v1'), before);
});

test('samenvoegen behoudt bestaande waarden en je huidige prepvoorraad', () => {
  const app = fresh();
  app.run(`getDay('2026-12-01', true).weight = 80;
    DB.preps.push({ id: 'p1', name: 'Curry', portions: 4, left: 1, rev: 1, ingredients: [] });`);
  app.run(`importJSON({
    days: { '2026-12-01': { weight: 99, sleepH: 7, meals: [] }, '2026-12-02': { weight: 81, meals: [] } },
    preps: [{ id: 'p1', name: 'Curry v2', portions: 4, left: 4, rev: 2, ingredients: [] }]
  }, 'merge')`);
  assert.strictEqual(app.run("DB.days['2026-12-01'].weight"), 80, 'eigen weging blijft');
  assert.strictEqual(app.run("DB.days['2026-12-01'].sleepH"), 7, 'lege velden worden aangevuld');
  assert.strictEqual(app.run("DB.days['2026-12-02'].weight"), 81);
  assert.strictEqual(app.run("DB.preps[0].name"), 'Curry v2');
  assert.strictEqual(app.run("DB.preps[0].left"), 1, 'voorraad blijft');
});

test('vervangen neemt geen toegangscodes of serverinstellingen over uit een bestand', () => {
  const app = fresh();
  app.run("DB.settings.member = true; DB.settings.apiKey = 'eigen';");
  app.run(`importJSON({ days: {}, settings: { member: false, admin: true, apiKey: 'vreemd', sbUrl: 'https://kwaad.example', inviteCode: 'X' } }, 'replace')`);
  assert.strictEqual(app.run('DB.settings.member'), true);
  assert.strictEqual(app.run('DB.settings.admin'), false);
  assert.strictEqual(app.run('DB.settings.apiKey'), 'eigen');
  assert.strictEqual(app.run('DB.settings.sbUrl'), undefined);
  assert.strictEqual(app.run('DB.settings.inviteCode'), undefined);
});

test('een uitgefaseerd Claude-model wordt vervangen, een eigen gekozen model blijft', () => {
  assert.strictEqual(fresh(JSON.stringify({ v: 1, settings: { model: 'claude-sonnet-4-5' } })).run('DB.settings.model'), 'claude-sonnet-5-5');
  assert.strictEqual(fresh(JSON.stringify({ v: 1, settings: { model: 'claude-3-5-sonnet-latest' } })).run('DB.settings.model'), 'claude-sonnet-5-5');
  assert.strictEqual(fresh(JSON.stringify({ v: 1, settings: { model: 'claude-haiku-5-5' } })).run('DB.settings.model'), 'claude-haiku-5-5');
  assert.strictEqual(fresh().run('DB.settings.model'), 'claude-sonnet-5-5');
});
