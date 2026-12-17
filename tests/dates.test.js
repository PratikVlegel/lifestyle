'use strict';
// Datumsleutels (YYYY-MM-DD) moeten kloppen rond zomer- en wintertijd, ook in zones waar de klok om middernacht verspringt.
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');

const probe = `
const { load } = require(${JSON.stringify(__dirname + '/helpers')});
const a = load(['store.js'], undefined, { tr: s => s, trf: s => s, currentLocale: () => 'nl-BE' });
process.stdout.write(JSON.stringify(a.run(\`[
  rangeKeys('2027-03-30', 5).join(','), addDays('2027-03-27', 1), addDays('2026-10-25', -1),
  rangeKeys('2026-09-07', 3).join(','), addDays('2026-09-05', 1), addDays('2027-04-04', -1), keyOf(parseKey('2026-09-06'))
]\`)));`;
const expected = ['2027-03-26,2027-03-27,2027-03-28,2027-03-29,2027-03-30', '2027-03-28', '2026-10-24',
  '2026-09-05,2026-09-06,2026-09-07', '2026-09-06', '2027-04-03', '2026-09-06'];

for (const tz of ['Europe/Brussels', 'America/Santiago', 'America/Havana', 'Australia/Lord_Howe', 'Pacific/Apia', 'UTC']) {
  test('datums rond tijdwissels in ' + tz, () => {
    const out = execFileSync(process.execPath, ['-e', probe], { env: { ...process.env, TZ: tz } }).toString();
    assert.deepStrictEqual(JSON.parse(out), expected);
  });
}
