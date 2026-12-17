'use strict';
// Draaien met: node --test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load(stored) {
  const mem = new Map(stored === undefined ? [] : [['vd-data-v1', stored]]);
  const ctx = vm.createContext({
    console: { warn() {}, log() {}, error() {} },
    localStorage: { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) },
    ACT: {}, tr: s => s, trf: s => s, currentLocale: () => 'nl-BE', alert() {}
  });
  for (const file of ['store.js', 'charts.js', 'insights.js', 'goal-planner.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8'), ctx, { filename: file });
  }
  return { run: code => vm.runInContext(code, ctx), mem };
}
const profile = { age: 30, heightCm: 180, sex: 'm', activity: 'zittend' };
function estimate(app, weight, target, inDays, opts, prof) {
  return app.run(`goalPlannerEstimate(${weight}, ${target}, addDays(todayKey(), ${inDays}), ${JSON.stringify(prof || profile)}, ${JSON.stringify(opts || {})})`);
}

test('een beschadigd dagboek wordt nooit overschreven', () => {
  const app = load('{"days": KAPOT');
  assert.strictEqual(app.run('LOAD_FAILED'), true);
  assert.strictEqual(app.run('save()'), false);
  assert.strictEqual(app.mem.get('vd-data-v1'), '{"days": KAPOT');
  assert.strictEqual(app.mem.get('vd-data-v1-herstel'), '{"days": KAPOT');
});

test('een rustige termijn is haalbaar, een te korte niet en krijgt een haalbare datum', () => {
  const app = load();
  assert.strictEqual(estimate(app, 90, 84, 120).level, 'rustig');
  const hard = estimate(app, 90, 80, 30);
  assert.strictEqual(hard.safe, false);
  const days = app.run(`goalDayDiff(todayKey(), '${hard.earliest}')`);
  assert.strictEqual(estimate(app, 90, 80, days).safe, true);
});

test('eiwit: minstens 1,2 g/kg en een hoger eigen doel blijft staan', () => {
  const app = load();
  assert.ok(estimate(app, 90, 84, 120).protein >= 105);
  assert.strictEqual(estimate(app, 90, 84, 120, { proteinGoal: 140 }).protein, 140);
  assert.strictEqual(estimate(app, 90, 84, 120, { fiberGoal: 35 }).fiber, 35);
});

test('extra wandelen verhoogt wat je mag eten bij dezelfde termijn', () => {
  const app = load();
  const without = estimate(app, 90, 84, 120), withWalk = estimate(app, 90, 84, 120, { walkMin: 30 });
  assert.strictEqual(withWalk.intake - without.intake, 90);
  assert.strictEqual(withWalk.deficit, without.deficit);
});

test('geen caloriedoel onder BMI 18,5 of onder 18 jaar', () => {
  const app = load();
  const low = estimate(app, 70, 55, 365);
  assert.strictEqual(low.safe, false);
  assert.strictEqual(low.earliest, '');
  assert.ok(estimate(app, 70, 65, 120, {}, { ...profile, age: 17 }).error);
});

test('voortgang vergelijkt het weekgemiddelde met de lijn naar het doel', () => {
  const app = load();
  app.run(`DB.goals.plan = { startDate: addDays(todayKey(), -28), startWeight: 90, target: 84, date: addDays(todayKey(), 56), walkMin: 0 };
    getDay(todayKey(), true).weight = 88; getDay(addDays(todayKey(), -1), true).weight = 88.2;`);
  const p = app.run('goalProgress()');
  assert.strictEqual(p.status, 'op-schema');
  assert.strictEqual(Math.round(p.expected * 10) / 10, 88);
});
