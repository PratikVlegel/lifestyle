'use strict';
// Laadt app-scripts in een zandbak zonder browser. Alleen voor pure logica (geen DOM-rendering).
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');

function load(files, stored, globals) {
  const mem = new Map(stored === undefined ? [] : [['vd-data-v1', stored]]);
  const ctx = vm.createContext({
    console: { warn() {}, log() {}, error() {} },
    localStorage: { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) },
    document: { documentElement: {}, querySelectorAll: () => [], addEventListener() {} },
    window: {}, ACT: {}, alert() {}, structuredClone,
    ...(globals || {})
  });
  for (const file of files) vm.runInContext(read(path.join('js', file)), ctx, { filename: file });
  return { run: code => vm.runInContext(code, ctx), mem };
}
module.exports = { load, read, ROOT };
