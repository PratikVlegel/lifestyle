/* Opslag, datamodel en berekeningen. Alles blijft op het toestel (localStorage). */
'use strict';

const STORE_KEY = 'vd-data-v1';
const SLOTS = {
  ontbijt: 'Ontbijt',
  tussen1: 'Voormiddag',
  lunch: 'Lunch',
  tussen2: 'Namiddag',
  avond: 'Avondeten',
  na: 'Na het avondeten'
};
const SLOT_ORDER = ['ontbijt', 'tussen1', 'lunch', 'tussen2', 'avond', 'na'];
const MAX_REMINDERS = 20;
const NUTR = ['kcal', 'protein', 'carbs', 'fat', 'fiber'];
const NUTR_LABEL = { kcal: 'kcal', protein: 'eiwit', carbs: 'koolh.', fat: 'vet', fiber: 'vezels' };

function defaultData() {
  return {
    v: 1,
    intakeDone: false,
    profile: { name: '', sex: 'm', age: null, heightCm: null, startWeight: null, activity: 'zittend', notes: '' },
    goals: { kcal: 2000, protein: 120, fiber: 30, waterMl: 2000, stepsMin: 4000, stepsMax: 5000, sleepH: 7.5, caffeineMax: 4, targetWeightKg: null, targetDate: '' },
    reminders: [
      { id: 'r1', label: 'Ontbijt + weging', time: '09:00', kind: 'ontbijt', on: true },
      { id: 'r2', label: 'Lunch', time: '13:00', kind: 'lunch', on: true },
      { id: 'r3', label: 'Avondeten', time: '19:00', kind: 'avond', on: true },
      { id: 'r4', label: 'Dagopname', time: '21:00', kind: 'dag', on: true }
    ],
    settings: { apiKey: '', model: 'claude-sonnet-5-5', appUrl: '', notify: false, pushEnabled: false, glassMl: 250, theme: 'auto', moodInsights: false, communityName: '', language: 'nl-BE', homeFocus: 'balanced', palette: 'forest', textSize: 'normal' },
    training: { category: 'general', goal: 'weight', level: 'beginner', access: 'no', equipment: 'none', days: ['ma', 'wo', 'vr'], timeOfDay: 'any', minutes: 45, nutritionFocus: 'none', activityGoal: 'none', weeklyActivityMinutes: 150, eventDate: '', eventName: '', comfortableRunKm: 0, weeklyRunKm: 0, currentRunDays: 0, rehabCleared: false, generated: null, plans: [], activePlanId: null },
    days: {},
    cycleTracking: { enabled: false, selectedDate: '', periodStarts: [], logs: {} },
    girth: { enabled: false, weekday: 6, since: '', lastDate: '', entries: [] },
    preps: [],
    foods: [],
    freeMeals: [],
    ai: []
  };
}

const UNKNOWN_NUMERIC_DAY_FIELDS = ['sleepH', 'energy', 'mood', 'stress', 'steps', 'waterMl', 'caffeine', 'alcohol', 'softDrinkServings', 'sweetsServings'];
function normalizeUnknownDailyValues(data) {
  if (!data || !data.days || typeof data.days !== 'object' || Array.isArray(data.days)) return data;
  for (const day of Object.values(data.days)) {
    if (!day || typeof day !== 'object' || Array.isArray(day)) continue;
    for (const field of UNKNOWN_NUMERIC_DAY_FIELDS) if (day[field] === '?') day[field] = null;
    // Oudere dagboeken bevatten halve scores (bv. energie 6,5); de app kent hele scores 1–10: afronden naar boven.
    for (const field of ['mood', 'energy', 'stress']) {
      const v = day[field];
      if (typeof v === 'number' && Number.isFinite(v) && !Number.isInteger(v) && v >= 1 && v <= 10) day[field] = Math.round(v);
    }
  }
  return data;
}

/* Omtrekmetingen (cm). Leeg = onbekend, nooit 0. weekday volgt Date.getDay(): 0 = zondag … 6 = zaterdag. */
const GIRTH_FIELDS = ['waist', 'chest', 'thigh', 'arm', 'hips', 'neck'];
const GIRTH_RANGE = [10, 300];
const GIRTH_MAX_ENTRIES = 1000;
function isDateKey(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const date = new Date(v + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === v;
}
function girthValue(v) { return typeof v === 'number' && Number.isFinite(v) && v >= GIRTH_RANGE[0] && v <= GIRTH_RANGE[1] ? Math.round(v * 10) / 10 : null; }
function cleanGirth(g) {
  const src = g && typeof g === 'object' && !Array.isArray(g) ? g : {};
  const ids = new Set();
  const entries = (Array.isArray(src.entries) ? src.entries : []).filter(e => e && typeof e === 'object' && !Array.isArray(e) && isDateKey(e.date)).map(e => {
    let id = typeof e.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(e.id) && !ids.has(e.id) ? e.id : uid();
    ids.add(id);
    const out = { id, date: e.date };
    for (const f of GIRTH_FIELDS) out[f] = girthValue(e[f]);
    return out;
  }).filter(e => GIRTH_FIELDS.some(f => e[f] !== null)).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0).slice(-GIRTH_MAX_ENTRIES);
  const last = entries.length ? entries[entries.length - 1].date : '';
  return {
    enabled: src.enabled === true,
    weekday: Number.isInteger(src.weekday) && src.weekday >= 0 && src.weekday <= 6 ? src.weekday : 6,
    since: isDateKey(src.since) ? src.since : '',
    lastDate: last || (isDateKey(src.lastDate) ? src.lastDate : ''),
    entries
  };
}

/* Kon het opgeslagen dagboek niet gelezen worden, dan mag niets het nog overschrijven:
   anders wist de eerste save() jaren aan gegevens. Zie renderRecovery() in safety.js. */
const RESCUE_KEY = 'vd-data-v1-herstel';
let LOAD_FAILED = false;
let DB = load();

function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORE_KEY);
    if (raw) return migrate(JSON.parse(raw));
  } catch (e) {
    console.warn('laden mislukt', e);
    LOAD_FAILED = true;
    try { if (raw) localStorage.setItem(RESCUE_KEY, raw); } catch (_) { /* het origineel blijft onder STORE_KEY staan */ }
  }
  return defaultData();
}
function migrate(d) {
  normalizeUnknownDailyValues(d);
  const base = defaultData();
  const out = Object.assign(base, d);
  out.profile = Object.assign(defaultData().profile, d.profile || {});
  out.goals = Object.assign(defaultData().goals, d.goals || {});
  out.settings = Object.assign(defaultData().settings, d.settings || {});
  // Uitgefaseerde Claude-modellen geven alleen nog fouten (claude-sonnet-4-5 sinds 30/11/2026).
  if (typeof out.settings.model !== 'string' || /^claude-(3|instant|2|sonnet-4-5|sonnet-4-2025|sonnet-4$|opus-4-1|opus-4-2025|opus-4$|opus-4-5)/.test(out.settings.model.trim())) out.settings.model = 'claude-sonnet-5-5';
  out.training = Object.assign(defaultData().training, d.training || {});
  out.training.days = Array.isArray(out.training.days) ? out.training.days : ['ma', 'wo', 'vr'];
  out.training.plans = Array.isArray(out.training.plans) ? out.training.plans.filter(p => p && typeof p === 'object' && typeof p.id === 'string' && Array.isArray(p.weeks) && p.weeks.length > 0 && p.weeks.every(w => w && Array.isArray(w.sessions))) : [];
  if (!out.training.plans.some(p => p.id === out.training.activePlanId && p.status === 'active')) out.training.activePlanId = null;
  out.days = d.days || {};
  for (const day of Object.values(out.days)) {
    if (!day || typeof day !== 'object' || Array.isArray(day)) continue;
    day.supplementsLogged = day.supplementsLogged === true;
    day.supplements = Array.isArray(day.supplements) ? day.supplements.slice(0, 8).map(item => ({
      name: String(item && item.name || '').trim().slice(0, 80),
      dose: String(item && item.dose || '').trim().slice(0, 40)
    })).filter(item => item.name) : [];
  }
  const cycle = d.cycleTracking && typeof d.cycleTracking === 'object' && !Array.isArray(d.cycleTracking) ? d.cycleTracking : {};
  out.cycleTracking = {
    enabled: cycle.enabled === true,
    selectedDate: typeof cycle.selectedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(cycle.selectedDate) ? cycle.selectedDate : '',
    periodStarts: Array.isArray(cycle.periodStarts) ? [...new Set(cycle.periodStarts.filter(k => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k)))].sort().slice(-120) : [],
    logs: {}
  };
  if (cycle.logs && typeof cycle.logs === 'object' && !Array.isArray(cycle.logs)) {
    const allowed = ['bleeding', 'pain', 'mood', 'energy', 'cravings', 'sleep', 'bloating', 'headache'];
    for (const [key, value] of Object.entries(cycle.logs).slice(-5000)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !value || typeof value !== 'object' || Array.isArray(value)) continue;
      const clean = {};
      for (const field of allowed) if (Number.isInteger(value[field]) && value[field] >= 0 && value[field] <= 3) clean[field] = value[field];
      if (Number.isInteger(value.support) && value.support >= 0 && value.support <= 5) clean.support = value.support;
      out.cycleTracking.logs[key] = clean;
    }
  }
  out.girth = cleanGirth(d.girth);
  out.preps = Array.isArray(d.preps) ? d.preps.filter(p => p && typeof p === 'object').map(cleanPrep) : [];
  out.foods = d.foods || [];
  out.freeMeals = Array.isArray(d.freeMeals) ? d.freeMeals.filter(m => m && typeof m.desc === 'string' && m.desc.trim()).slice(0, 100) : [];
  out.ai = d.ai || [];
  const reminderKinds = new Set(['ontbijt', 'lunch', 'avond', 'dag', 'vrij']);
  const reminderIds = new Set();
  const reminders = Array.isArray(d.reminders) ? d.reminders.slice(0, MAX_REMINDERS).filter(r => {
    if (!r || typeof r !== 'object' || Array.isArray(r) || typeof r.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(r.id) || reminderIds.has(r.id) ||
        typeof r.label !== 'string' || !r.label.trim() || r.label.length > 80 || typeof r.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time) || !reminderKinds.has(r.kind)) return false;
    reminderIds.add(r.id);
    return true;
  }).map(r => ({ id: r.id, label: r.label.trim(), time: r.time, kind: r.kind, on: r.on === true })) : [];
  out.reminders = reminders.length ? reminders : defaultData().reminders;
  return out;
}
/* Een ingrediënt zonder voedingswaarden (oude back-up, handmatige import) liet het prepscherm crashen. */
function cleanPrep(p) {
  p.ingredients = (Array.isArray(p.ingredients) ? p.ingredients : []).filter(g => g && typeof g === 'object').map(g => {
    const per = g.per && typeof g.per === 'object' && !Array.isArray(g.per) ? g.per : {};
    for (const n of ['kcal', 'protein', 'carbs', 'fat', 'fiber']) if (!Object.hasOwn(per, n)) per[n] = null;
    return Object.assign(g, { per });
  });
  return p;
}
function save(quiet) {
  if (LOAD_FAILED) return false;
  try { localStorage.setItem(STORE_KEY, JSON.stringify(DB)); return true; }
  catch (e) { if (!quiet) alert(tr('Opslaan mislukt. Maak een back-up via Meer → Back-up.')); console.warn('lokale opslag mislukt', e); return false; }
}

/* ---------- datums ---------- */
function pad(n) { return String(n).padStart(2, '0'); }
function keyOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function todayKey() { return keyOf(new Date()); }
function parseKey(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }
function addDays(k, n) { const d = parseKey(k); d.setDate(d.getDate() + n); return keyOf(d); }
function rangeKeys(endKey, n) { const out = []; for (let i = n - 1; i >= 0; i--) out.push(addDays(endKey, -i)); return out; }
const WD = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
const MO = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
function fmtDay(k, long) {
  const d = parseKey(k);
  const options = long ? { weekday: 'long', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' };
  return d.toLocaleDateString(currentLocale(), options);
}
function nowTime() { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function uid() { return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4); }

/* ---------- dagen ---------- */
function getDay(k, create) {
  if (!DB.days[k] && create) DB.days[k] = { meals: [], done: {} };
  const d = DB.days[k];
  if (d) { d.meals = d.meals || []; d.done = d.done || {}; }
  return d;
}
const isNum = v => typeof v === 'number' && isFinite(v);
/* Water uit eten (soep, bouillon, thee in een gerecht) telt mee bij het water van de dag. */
function mealFluidMl(day) {
  let s = 0;
  for (const m of (day && day.meals) || []) if (!m.nothing && isNum(m.fluidMl) && m.fluidMl > 0) s += m.fluidMl;
  return s;
}
function dayWaterMl(day) {
  if (!day) return null;
  const f = mealFluidMl(day);
  if (isNum(day.waterMl)) return day.waterMl + f;
  return f > 0 ? f : null;
}
function isValidDailyRating(v) { return Number.isInteger(v) && v >= 1 && v <= 10; }

/* Voedingssom van een dag. lb = ondergrens (een deel onbekend). */
function dayNutr(day, key) {
  if (!day) return null;
  if (key === 'kcal' && day.kcalOverride && isNum(day.kcalOverride.v)) {
    return { v: day.kcalOverride.v, lb: !!day.kcalOverride.lb, approx: true };
  }
  const meals = (day.meals || []).filter(m => !m.nothing);
  if (!meals.length) return null;
  let sum = 0, known = 0, unknown = 0;
  for (const m of meals) {
    if (isNum(m[key])) { sum += m[key]; known++; if (m.lb && m.lb.includes(key)) unknown++; } else unknown++;
  }
  if (!known) return null;
  return { v: Math.round(sum), lb: unknown > 0 };
}

/* Alle KPI-metrics op één plek. */
const METRICS = {
  kcal: { label: 'Kcal', unit: 'kcal', chart: 'bar', dec: 0, get: d => vOf(dayNutr(d, 'kcal')), lb: d => { const r = dayNutr(d, 'kcal'); return r && r.lb; }, goal: () => DB.goals.kcal, sum: true },
  protein: { label: 'Eiwit', unit: 'g', chart: 'bar', dec: 0, get: d => vOf(dayNutr(d, 'protein')), lb: d => { const r = dayNutr(d, 'protein'); return r && r.lb; }, goal: () => DB.goals.protein, sum: true },
  carbs: { label: 'Koolhydraten', unit: 'g', chart: 'bar', dec: 0, get: d => vOf(dayNutr(d, 'carbs')), lb: d => { const r = dayNutr(d, 'carbs'); return r && r.lb; }, sum: true },
  fiber: { label: 'Vezels', unit: 'g', chart: 'bar', dec: 0, get: d => vOf(dayNutr(d, 'fiber')), lb: d => { const r = dayNutr(d, 'fiber'); return r && r.lb; }, goal: () => DB.goals.fiber, sum: true },
  fat: { label: 'Vet', unit: 'g', chart: 'bar', dec: 0, get: d => vOf(dayNutr(d, 'fat')), lb: d => { const r = dayNutr(d, 'fat'); return r && r.lb; }, sum: true },
  water: { label: 'Water', unit: 'l', chart: 'bar', dec: 1, get: d => isNum(dayWaterMl(d)) ? dayWaterMl(d) / 1000 : null, goal: () => DB.goals.waterMl / 1000 },
  steps: { label: 'Stappen', unit: '', chart: 'bar', dec: 0, get: d => d && isNum(d.steps) ? d.steps : null, goal: () => DB.goals.stepsMin, goal2: () => DB.goals.stepsMax },
  sleep: { label: 'Slaap', unit: 'u', chart: 'bar', dec: 1, get: d => d && isNum(d.sleepH) ? d.sleepH : null, goal: () => DB.goals.sleepH },
  mood: { label: 'Stemming', unit: '/10', chart: 'line', dec: 0, get: d => d && isValidDailyRating(d.mood) ? d.mood : null, min: 1, max: 10 },
  energy: { label: 'Energie', unit: '/10', chart: 'line', dec: 0, get: d => d && isValidDailyRating(d.energy) ? d.energy : null, min: 1, max: 10 },
  weight: { label: 'Gewicht', unit: 'kg', chart: 'line', dec: 1, get: d => d && isNum(d.weight) ? d.weight : null, ma: true },
  caffeine: { label: 'Cafeïne', unit: 'shots', chart: 'bar', dec: 0, get: d => d && isNum(d.caffeine) ? d.caffeine : null, goal: () => DB.goals.caffeineMax, goalIsMax: true }
};
function vOf(r) { return r ? r.v : null; }
function metricSeries(key, endKey, n) {
  const M = METRICS[key];
  return rangeKeys(endKey, n).map(k => {
    const d = DB.days[k];
    return { k, v: M.get(d, k), lb: M.lb ? !!M.lb(d) : false };
  });
}
function avg(arr) { const a = arr.filter(isNum); return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null; }
function fmtNum(v, dec) {
  if (!isNum(v)) return '–';
  return v.toLocaleString(currentLocale(), { minimumFractionDigits: dec || 0, maximumFractionDigits: dec || 0 });
}

/* Laatste volledige dag: vandaag pas na de dagopname, anders gisteren. */
function completeKey() {
  const d = DB.days[todayKey()];
  const dagIds = DB.reminders.filter(r => r.kind === 'dag').map(r => r.id);
  return d && d.done && dagIds.some(id => d.done[id]) ? todayKey() : addDays(todayKey(), -1);
}
/* Waarden voor gemiddelden: bij voedingssommen enkel volledige dagen (geen ondergrens, geen lopende dag). */
function statVals(key, ser) {
  const M = METRICS[key];
  if (!M.sum && key !== 'water') return ser.map(x => x.v).filter(isNum);
  const ck = completeKey();
  return ser.filter(x => isNum(x.v) && !x.lb && x.k <= ck).map(x => x.v);
}

/* ---------- mealprep ---------- */
function ingTotals(ing) {
  const out = {};
  const g = isNum(ing.grams) ? ing.grams : 0;
  for (const n of NUTR) {
    const val = ing.per && isNum(ing.per[n]) ? ing.per[n] : null;
    if (val === null) { out[n] = null; continue; }
    out[n] = ing.mode === 'totaal' ? val : val * g / 100;
  }
  return out;
}
function prepTotals(prep) {
  const tot = {}, missing = {};
  for (const n of NUTR) { tot[n] = 0; missing[n] = 0; }
  for (const ing of prep.ingredients || []) {
    const t = ingTotals(ing);
    for (const n of NUTR) { if (t[n] === null) missing[n]++; else tot[n] += t[n]; }
  }
  const p = Math.max(1, Number(prep.portions) || 1);
  const per = {};
  for (const n of NUTR) per[n] = tot[n] / p;
  return { tot, per, missing };
}
function prepById(id) { return DB.preps.find(p => p.id === id); }

/* Een maaltijd-item met voeding uit een prep. */
function itemFromPrep(prep, portion) {
  const { per, missing } = prepTotals(prep);
  const it = { id: uid(), src: 'prep', prepId: prep.id, portion, desc: prep.name + ' (' + portionLabel(portion) + ')' };
  const lb = [];
  for (const n of NUTR) {
    const allMissing = missing[n] && missing[n] === (prep.ingredients || []).length;
    it[n] = allMissing ? null : Math.round(per[n] * portion * 10) / 10;
    if (missing[n] && !allMissing) lb.push(n);
  }
  if (lb.length) it.lb = lb;
  return it;
}
function itemFromFood(food, grams) {
  const it = { id: uid(), src: 'food', foodId: food.id, grams, desc: food.name + ' (' + grams + ' g)' };
  for (const n of NUTR) it[n] = food.per && isNum(food.per[n]) ? Math.round(food.per[n] * grams / 10) / 10 : null;
  return it;
}
function portionLabel(p) {
  const map = { 1: 'hele portie', 0.75: '¾ portie', 0.5: 'halve portie', 0.25: '¼ portie' };
  if (map[p]) return map[p];
  if (Math.abs(p - 2 / 3) < 0.01) return '⅔ portie';
  if (Math.abs(p - 1 / 3) < 0.01) return '⅓ portie';
  return Math.round(p * 100) + '% van een portie';
}
function usePortion(prepId, delta) {
  const p = prepById(prepId);
  if (!p || !isNum(p.left)) return;
  p.left = Math.max(0, Math.round((p.left - delta) * 100) / 100);
}
/* Hoeveel porties een maaltijd uit de voorraad haalt. Bij "rest weggegooid" is dat
   de hele portie (used), terwijl de voedingswaarden alleen het gegeten deel tellen. */
function prepStockUse(it) { return isNum(it.used) ? it.used : it.portion; }
/* Markeer dat de rest van deze portie weggegooid is (of zet dat terug). */
function setMealWaste(it, on) {
  if (!it || !it.prepId || !isNum(it.portion)) return;
  const before = prepStockUse(it);
  if (on && it.portion < 1) { it.used = 1; it.wasted = Math.round((1 - it.portion) * 100) / 100; }
  else { delete it.used; delete it.wasted; }
  const base = String(it.desc || '').replace(/ · rest weggegooid$/, '');
  it.desc = it.wasted ? base + ' · rest weggegooid' : base;
  return prepStockUse(it) - before;
}
/* Overgebleven porties van een mealprep weggooien. */
function wastePrepPortions(prepId, n) {
  const p = prepById(prepId);
  if (!p || !isNum(p.left) || !(n > 0)) return 0;
  const amount = Math.min(p.left, n);
  p.left = Math.round((p.left - amount) * 100) / 100;
  p.wasted = Math.round(((isNum(p.wasted) ? p.wasted : 0) + amount) * 100) / 100;
  return amount;
}

/* ---------- herinneringen ---------- */
function reminderStatus(k) {
  const day = getDay(k);
  const now = nowTime();
  return DB.reminders.filter(r => r.on).map(r => ({
    r, due: k < todayKey() || r.time <= now, done: !!(day && day.done && day.done[r.id])
  }));
}
function dueReminder() {
  const k = todayKey();
  const open = reminderStatus(k).filter(x => x.due && !x.done);
  return open.length ? open[open.length - 1].r : null;
}

/* ---------- import / export ---------- */
function exportJSON() {
  const settings = Object.assign({}, DB.settings, { apiKey: '', pushEnabled: false });
  for (const field of ['sbUrl', 'sbKey', 'member', 'admin', 'inviteCode', 'pendingCode']) delete settings[field];
  return JSON.stringify(Object.assign({}, DB, { settings }), null, 1);
}
function validateImportData(obj) {
  const record = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const fail = message => { throw new Error('Ongeldige back-up: ' + message); };
  const failLocalized = message => { const error = new Error(tr('Ongeldige back-up: ') + tr(message)); error.code = 'backup_validation'; throw error; };
  const validDate = value => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  if (!record(obj)) fail('verwacht een JSON-object.');
  for (const field of ['days', 'profile', 'goals', 'settings', 'training', 'cycleTracking', 'girth']) {
    if (obj[field] !== undefined && obj[field] !== null && !record(obj[field])) fail('het veld ' + field + ' heeft een ongeldig formaat.');
  }
  if (obj.freeMeals !== undefined && (!Array.isArray(obj.freeMeals) || obj.freeMeals.length > 100 || obj.freeMeals.some(m => !record(m) || typeof m.desc !== 'string' || !m.desc.trim() || m.desc.length > 2000 || NUTR.some(n => m[n] != null && (!isNum(m[n]) || m[n] < 0 || m[n] > 100000))))) fail('bewaarde losse maaltijden hebben een ongeldig formaat.');
  if (obj.cycleTracking) {
    const cycle = obj.cycleTracking;
    if (cycle.enabled !== undefined && typeof cycle.enabled !== 'boolean') fail('de cyclusinstelling heeft een ongeldig formaat.');
    if (cycle.selectedDate !== undefined && cycle.selectedDate !== '' && !validDate(cycle.selectedDate)) fail('de geselecteerde cyclusdatum is ongeldig.');
    if (cycle.periodStarts !== undefined && (!Array.isArray(cycle.periodStarts) || cycle.periodStarts.length > 120 || cycle.periodStarts.some(k => !validDate(k)))) fail('cyclusregistraties hebben een ongeldig formaat.');
    if (cycle.logs !== undefined) {
      if (!record(cycle.logs) || Object.keys(cycle.logs).length > 5000) fail('cyclusdagboek heeft een ongeldig formaat.');
      const fields = { bleeding: [0, 3], pain: [0, 3], mood: [0, 3], energy: [0, 3], cravings: [0, 3], sleep: [0, 3], bloating: [0, 3], headache: [0, 3], support: [0, 5] };
      for (const [date, log] of Object.entries(cycle.logs)) {
        if (!validDate(date) || !record(log)) fail('een cyclusregistratie heeft een ongeldige datum of structuur.');
        for (const [field, value] of Object.entries(log)) if (fields[field] && (!Number.isInteger(value) || value < fields[field][0] || value > fields[field][1])) fail('een cyclusregistratie bevat een waarde buiten het toegestane bereik.');
      }
    }
  }
  if (obj.girth) {
    const g = obj.girth;
    if (g.enabled !== undefined && typeof g.enabled !== 'boolean') fail('de instelling voor omtrekmetingen heeft een ongeldig formaat.');
    if (g.weekday !== undefined && (!Number.isInteger(g.weekday) || g.weekday < 0 || g.weekday > 6)) fail('de weekdag voor omtrekmetingen is ongeldig.');
    for (const field of ['since', 'lastDate']) if (g[field] !== undefined && g[field] !== '' && !validDate(g[field])) fail('een datum bij omtrekmetingen is ongeldig.');
    if (g.entries !== undefined && (!Array.isArray(g.entries) || g.entries.length > GIRTH_MAX_ENTRIES)) fail('omtrekmetingen hebben een ongeldig formaat.');
    for (const e of g.entries || []) {
      if (!record(e) || !validDate(e.date)) fail('een omtrekmeting heeft een ongeldige datum of structuur.');
      for (const f of GIRTH_FIELDS) if (e[f] !== undefined && e[f] !== null && (typeof e[f] !== 'number' || !Number.isFinite(e[f]) || e[f] < GIRTH_RANGE[0] || e[f] > GIRTH_RANGE[1])) fail('een omtrekmeting bevat een waarde buiten het toegestane bereik (10–300 cm).');
    }
  }
  if (obj.profile) {
    if (obj.profile.sex !== undefined && !['m', 'v'].includes(obj.profile.sex)) failLocalized('Back-up bevat ongeldige profiel- of appinstellingen.');
    if (obj.profile.activity !== undefined && !['zittend', 'licht', 'matig', 'actief'].includes(obj.profile.activity)) failLocalized('Back-up bevat ongeldige profiel- of appinstellingen.');
  }
  if (obj.settings) {
    const choices = {
      language: ['nl-BE', 'en-GB', 'fr-FR', 'de-DE'], homeFocus: ['balanced', 'food', 'movement', 'wellbeing'],
      palette: ['forest', 'ocean', 'plum', 'sunset', 'slate', 'berry', 'lavender', 'sand', 'midnight'], textSize: ['compact', 'normal', 'large']
    };
    for (const [field, allowed] of Object.entries(choices)) if (obj.settings[field] !== undefined && !allowed.includes(obj.settings[field])) failLocalized('Back-up bevat ongeldige profiel- of appinstellingen.');
    for (const [field, allowed] of Object.entries({ purposes: ['food', 'mealprep', 'training', 'movement', 'weight', 'wellbeing'], homeSections: ['checkins', 'training', 'prepFeedback', 'week', 'quick', 'meals', 'tip'] })) {
      const v = obj.settings[field];
      if (v !== undefined && v !== null && (!Array.isArray(v) || v.length > allowed.length || v.some(x => !allowed.includes(x)))) failLocalized('Back-up bevat ongeldige profiel- of appinstellingen.');
    }
    for (const field of ['notify', 'pushEnabled', 'moodInsights', 'share', 'purposePromptDone']) if (obj.settings[field] !== undefined && typeof obj.settings[field] !== 'boolean') failLocalized('Back-up bevat ongeldige profiel- of appinstellingen.');
    if (obj.settings.glassMl !== undefined && (typeof obj.settings.glassMl !== 'number' || !Number.isInteger(obj.settings.glassMl) || obj.settings.glassMl < 1 || obj.settings.glassMl > 10000)) failLocalized('Back-up bevat ongeldige profiel- of appinstellingen.');
    for (const [field, limit] of Object.entries({ apiKey: 512, sbUrl: 2048, sbKey: 512, model: 100, appUrl: 2048, communityName: 40 })) {
      if (obj.settings[field] !== undefined && obj.settings[field] !== null && (typeof obj.settings[field] !== 'string' || obj.settings[field].length > limit)) failLocalized('Back-up bevat ongeldige profiel- of appinstellingen.');
    }
    if (typeof obj.settings.appUrl === 'string' && obj.settings.appUrl.trim()) {
      let validAppUrl = false;
      try {
        const parsed = new URL(obj.settings.appUrl.trim());
        validAppUrl = ['https:', 'http:'].includes(parsed.protocol) && !parsed.username && !parsed.password;
      } catch (_) { /* Invalid URLs are rejected below. */ }
      if (!validAppUrl) failLocalized('Back-up bevat ongeldige profiel- of appinstellingen.');
    }
  }
  for (const field of ['preps', 'foods', 'ai', 'reminders', 'mealPatch']) {
    if (obj[field] !== undefined && obj[field] !== null && !Array.isArray(obj[field])) fail('het veld ' + field + ' moet een lijst zijn.');
    if (Array.isArray(obj[field]) && obj[field].length > 10000) fail('de lijst ' + field + ' is te groot.');
    if (Array.isArray(obj[field]) && field !== 'mealPatch' && obj[field].some(item => !record(item))) fail('de lijst ' + field + ' bevat een ongeldig item.');
  }
  if (Array.isArray(obj.ai)) {
    if (obj.ai.length > 30 || obj.ai.some(item => !validDate(item.k) || (item.q !== undefined && (typeof item.q !== 'string' || item.q.length > 2000)) || typeof item.text !== 'string' || item.text.length > 50000)) failLocalized('AI-analyses zijn ongeldig of te groot.');
  }
  if (Array.isArray(obj.reminders)) {
    if (obj.reminders.length > MAX_REMINDERS) fail('herinneringen zijn ongeldig of bevatten meer dan 20 items.');
    const ids = new Set(), kinds = new Set(['ontbijt', 'lunch', 'avond', 'dag', 'vrij']);
    for (const r of obj.reminders) {
      if (!record(r) || typeof r.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(r.id) || ids.has(r.id) ||
          typeof r.label !== 'string' || !r.label.trim() || r.label.length > 80 || typeof r.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time) ||
          !kinds.has(r.kind) || typeof r.on !== 'boolean') fail('herinneringen zijn ongeldig of bevatten meer dan 20 items.');
      ids.add(r.id);
    }
  }
  const stack = [{ value: obj, depth: 0 }];
  while (stack.length) {
    const { value, depth } = stack.pop();
    if (depth > 40) fail('de structuur is te diep genest.');
    if (!value || typeof value !== 'object') continue;
    for (const [key, child] of Object.entries(value)) {
      if (['__proto__', 'prototype', 'constructor'].includes(key)) fail('de structuur bevat een onveilige sleutel.');
      if (child && typeof child === 'object') stack.push({ value: child, depth: depth + 1 });
    }
  }
  const days = obj.days || {};
  const dayKeys = Object.keys(days);
  if (dayKeys.length > 5000) fail('er staan meer dan 5.000 dagen in.');
  const numeric = (value, bounds, label) => {
    if (value === undefined || value === null) return;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < bounds[0] || value > bounds[1]) fail(label + ' bevat een waarde buiten het toegestane bereik.');
  };
  const trainingFail = () => failLocalized('Trainingsschema’s zijn ongeldig of te groot.');
  const boundedText = (value, limit, _label, required = false) => {
    if (value === undefined || value === null) { if (required) trainingFail(); return; }
    if (typeof value !== 'string' || value.length > limit || (required && !value.trim())) trainingFail();
  };
  const trainingNumeric = (value, bounds) => { if (value !== undefined && value !== null && (typeof value !== 'number' || !Number.isFinite(value) || value < bounds[0] || value > bounds[1])) trainingFail(); };
  const validateExercises = (exercises, label, allowBlank = false) => {
    if (exercises === undefined) return;
    if (!Array.isArray(exercises) || exercises.length > 20) trainingFail();
    for (const exercise of exercises) {
      if (!record(exercise)) trainingFail();
      boundedText(exercise.name, 80, label + ' · oefeningsnaam', !allowBlank);
      boundedText(exercise.focus, 160, label + ' · focus');
      boundedText(exercise.reps, 40, label + ' · herhalingen');
      trainingNumeric(exercise.sets, [1, 10]);
      trainingNumeric(exercise.rest, [0, 600]);
      trainingNumeric(exercise.holdSeconds, [0, 60]);
      trainingNumeric(exercise.weightKg, [0, 500]);
      if ((exercise.sets !== undefined && !Number.isInteger(exercise.sets)) || (exercise.rest !== undefined && !Number.isInteger(exercise.rest)) || (exercise.holdSeconds !== undefined && exercise.holdSeconds !== null && !Number.isInteger(exercise.holdSeconds))) trainingFail();
    }
  };
  const validateSessions = (sessions, label) => {
    if (!Array.isArray(sessions) || sessions.length > 7) trainingFail();
    for (const session of sessions) {
      if (!record(session)) trainingFail();
      boundedText(session.day, 30, label + ' · dag');
      boundedText(session.title, 80, label + ' · trainingstitel');
      boundedText(session.detail, 1200, label + ' · uitleg');
      validateExercises(session.exercises, label + ' · ' + (session.title || 'training'));
    }
  };
  const validateWeeks = (weeks, label) => {
    if (!Array.isArray(weeks) || !weeks.length || weeks.length > 52) trainingFail();
    weeks.forEach((week, index) => {
      if (!record(week) || !Array.isArray(week.sessions)) trainingFail();
      if (week.number !== undefined && (!Number.isInteger(week.number) || week.number < 1 || week.number > 52)) trainingFail();
      boundedText(week.phase, 80, label + ' · trainingsfase');
      boundedText(week.focus, 300, label + ' · weekfocus');
      validateSessions(week.sessions, label + ' · week ' + (index + 1));
    });
  };
  if (obj.training) {
    const training = obj.training;
    if (training.plans !== undefined) {
      if (!Array.isArray(training.plans) || training.plans.length > 200) trainingFail();
      training.plans.forEach((plan, index) => {
        const label = 'trainingsschema ' + (index + 1);
        if (!record(plan)) trainingFail();
        boundedText(plan.id, 100, label + ' · id', true);
        boundedText(plan.name, 100, label + ' · naam');
        if (plan.weeks !== undefined) validateWeeks(plan.weeks, label);
        if (plan.currentWeek !== undefined && (!Number.isInteger(plan.currentWeek) || plan.currentWeek < 1 || plan.currentWeek > 52)) trainingFail();
        if (plan.doneSessions !== undefined && (!Array.isArray(plan.doneSessions) || plan.doneSessions.length > 1000 || plan.doneSessions.some(key => typeof key !== 'string' || key.length > 20))) trainingFail();
      });
    }
    if (training.generated !== undefined && training.generated !== null) {
      const generated = training.generated;
      if (!record(generated)) trainingFail();
      if (generated.weeks !== undefined) validateWeeks(generated.weeks, 'gegenereerd trainingsschema');
      else if (generated.sessions !== undefined) validateSessions(generated.sessions, 'gegenereerd trainingsschema');
    }
    if (training.customDraft !== undefined && training.customDraft !== null) {
      const draft = training.customDraft;
      if (!record(draft)) trainingFail();
      boundedText(draft.name, 100, 'eigen schema · naam');
      if (draft.weeks !== undefined && (!Number.isInteger(draft.weeks) || draft.weeks < 1 || draft.weeks > 24)) trainingFail();
      if (draft.days !== undefined && (!Array.isArray(draft.days) || draft.days.length > 7 || draft.days.some(day => !['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'].includes(day)))) trainingFail();
      if (draft.sessions !== undefined) {
        if (!record(draft.sessions) || Object.keys(draft.sessions).length > 7) trainingFail();
        for (const [day, session] of Object.entries(draft.sessions)) {
          if (!['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'].includes(day) || !record(session)) trainingFail();
          boundedText(session.title, 80, 'eigen schema · trainingstitel');
          boundedText(session.detail, 1200, 'eigen schema · uitleg');
          validateExercises(session.exercises, 'eigen schema · oefeningen', true);
        }
      }
    }
  }
  const profileRanges = { age: [1, 120], heightCm: [50, 300], startWeight: [20, 500] };
  const goalRanges = { kcal: [0, 15000], protein: [0, 1000], fiber: [0, 1000], waterMl: [0, 30000], stepsMin: [0, 200000], stepsMax: [0, 200000], sleepH: [0, 24], caffeineMax: [0, 100] };
  if (obj.goals && obj.goals.targetWeightKg !== undefined) numeric(obj.goals.targetWeightKg, [20, 500], 'streefgewicht');
  if (obj.goals && obj.goals.targetDate !== undefined && obj.goals.targetDate !== '' && !validDate(obj.goals.targetDate)) fail('streefdatum is ongeldig.');
  for (const [field, limit] of Object.entries({ name: 80, notes: 4000 })) {
    const value = obj.profile && obj.profile[field];
    if (value !== undefined && value !== null && (typeof value !== 'string' || value.length > limit)) fail('profiel · ' + field + ' is ongeldig of te lang.');
  }
  for (const [field, bounds] of Object.entries(profileRanges)) numeric(obj.profile && obj.profile[field], bounds, 'profiel · ' + field);
  for (const [field, bounds] of Object.entries(goalRanges)) numeric(obj.goals && obj.goals[field], bounds, 'doelen · ' + field);
  const integerFields = ['age', 'kcal', 'waterMl', 'stepsMin', 'stepsMax', 'caffeineMax'];
  for (const field of integerFields) {
    const value = field === 'age' ? obj.profile && obj.profile[field] : obj.goals && obj.goals[field];
    if (value !== undefined && value !== null && !Number.isInteger(value)) fail('profiel of doelen bevatten een waarde die geen geheel getal is.');
  }
  if (obj.goals && Number.isFinite(obj.goals.stepsMin) && Number.isFinite(obj.goals.stepsMax) && obj.goals.stepsMax < obj.goals.stepsMin) fail('het stappendoelmaximum is lager dan het minimum.');
  /* Gewicht wordt apart gecontroleerd, omdat '?' (niet gewogen) daar toegestaan is. */
  const ranges = { sleepH: [0, 24], mood: [1, 10], energy: [1, 10], stress: [1, 10], steps: [0, 200000], waterMl: [0, 30000], caffeine: [0, 100], alcohol: [0, 50], softDrinkServings: [0, 100], sweetsServings: [0, 100] };
  for (const [key, day] of Object.entries(days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !record(day)) fail('een dag heeft een ongeldige datum of structuur.');
    const date = new Date(key + 'T00:00:00Z');
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== key) fail('een dag bevat een ongeldige datum.');
    for (const [field, limit] of Object.entries({ moodNote: 1000, alcoholNote: 200, cpap: 100, notes: 4000 })) {
      if (day[field] !== undefined && day[field] !== null && (typeof day[field] !== 'string' || day[field].length > limit)) fail(key + ' · ' + field + ' is ongeldig of te lang.');
    }
    if (day.sleepQ !== undefined && day.sleepQ !== null && !['slecht', 'matig', 'uitgerust', 'goed uitgerust', '?'].includes(day.sleepQ)) fail(key + ' · slaapkwaliteit bevat een ongeldige keuze.');
    if (day.supplementsLogged !== undefined && typeof day.supplementsLogged !== 'boolean') fail(key + ' · supplementsLogged heeft een ongeldig formaat.');
    if (day.supplements !== undefined && (!Array.isArray(day.supplements) || day.supplements.length > 8 || day.supplements.some(s => !record(s) || typeof s.name !== 'string' || !s.name.trim() || s.name.length > 80 || (s.dose !== undefined && s.dose !== null && (typeof s.dose !== 'string' || s.dose.length > 40))))) fail(key + ' · supplementregistraties hebben een ongeldig formaat.');
    if (day.meals !== undefined && !Array.isArray(day.meals)) fail('de maaltijden van ' + key + ' zijn geen lijst.');
    if ((day.meals || []).length > 100) fail('er staan meer dan 100 maaltijden op ' + key + '.');
    if (day.activities !== undefined && !Array.isArray(day.activities)) fail('de activiteiten van ' + key + ' zijn geen lijst.');
    if ((day.activities || []).length > 100) fail('er staan meer dan 100 activiteiten op ' + key + '.');
    for (const activity of day.activities || []) {
      const maxSpeed = { wandelen: 12, fietsen: 80, lopen: 30, zwemmen: 8 }[activity?.type] || 0;
      if (record(activity) && activity.distanceKm !== undefined && (!maxSpeed || !isNum(activity.distanceKm) || activity.distanceKm <= 0 || activity.distanceKm > 200 || activity.distanceKm * 60 / activity.min > maxSpeed)) fail('een activiteitafstand op ' + key + ' is ongeldig.');
      if (!record(activity) || typeof activity.id !== 'string' || !activity.id || activity.id.length > 100 || !['wandelen', 'fietsen', 'lopen', 'zwemmen', 'kracht', 'cardio', 'padel', 'voetbal', 'dansen', 'yoga', 'huishouden', 'anders'].includes(activity.type) || !Number.isInteger(activity.min) || activity.min < 1 || activity.min > 1440 || !['licht', 'matig', 'zwaar'].includes(activity.int) || (activity.note !== undefined && (typeof activity.note !== 'string' || activity.note.length > 1000))) fail('een activiteit op ' + key + ' heeft een ongeldige structuur of waarde.');
    }
    if (day.done !== undefined && day.done !== null && !record(day.done)) fail('de herinneringen van ' + key + ' hebben een ongeldig formaat.');
    for (const [field, bounds] of Object.entries(ranges)) numeric(day[field], bounds, key + ' · ' + field);
    for (const field of ['mood', 'energy', 'stress']) if (day[field] !== undefined && day[field] !== null && !Number.isInteger(day[field])) fail(key + ' · ' + field + ' moet een geheel getal van 1 tot 10 zijn.');
    if (day.nicotineForms !== undefined && day.nicotineForms !== null && (!Array.isArray(day.nicotineForms) || day.nicotineForms.length > 7 || day.nicotineForms.some(v => !['cigarette', 'vape', 'nicotineGum', 'nicotinePouch', 'nicotinePatch', 'heatedTobacco', 'otherNicotine'].includes(v)) || new Set(day.nicotineForms).size !== day.nicotineForms.length)) fail(key + ' · nicotineForms bevat een ongeldige keuze.');
    if (day.weight !== undefined && day.weight !== null && day.weight !== '?' && (typeof day.weight !== 'number' || !Number.isFinite(day.weight) || day.weight < 20 || day.weight > 500)) fail(key + ' · gewicht bevat een ongeldige waarde.');
    if (day.kcalOverride !== undefined && day.kcalOverride !== null) {
      if (!record(day.kcalOverride)) fail(key + ' · kcal heeft een ongeldig formaat.');
      if (typeof day.kcalOverride.v !== 'number') fail(key + ' · kcal bevat een ongeldige waarde.');
      numeric(day.kcalOverride.v, [0, 20000], key + ' · kcal');
    }
    for (const meal of day.meals || []) {
      if (!record(meal)) fail('een maaltijd op ' + key + ' heeft een ongeldig formaat.');
      if (meal.slot !== undefined && !SLOT_ORDER.includes(meal.slot)) fail('een maaltijd op ' + key + ' heeft een onbekend eetmoment.');
      if (meal.time !== undefined && meal.time !== null && meal.time !== '' && (typeof meal.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(meal.time))) fail('een maaltijd op ' + key + ' heeft een ongeldige tijd.');
      if (meal.desc !== undefined && (typeof meal.desc !== 'string' || meal.desc.length > 2000)) fail('een maaltijdtekst op ' + key + ' is ongeldig of te lang.');
      for (const field of ['kcal', 'protein', 'carbs', 'fat', 'fiber']) numeric(meal[field], field === 'kcal' ? [0, 20000] : [0, 1000], key + ' · ' + field);
      numeric(meal.used, [0, 100], key + ' · gebruikte porties');
      numeric(meal.wasted, [0, 100], key + ' · weggegooid');
      numeric(meal.fluidMl, [0, 10000], key + ' · vocht');
    }
  }
  for (const prep of obj.preps || []) {
    if (typeof prep.id !== 'string' || !prep.id || typeof prep.name !== 'string' || prep.name.length > 200 || !Array.isArray(prep.ingredients) || prep.ingredients.length > 200) fail('een mealprep heeft een ongeldige structuur.');
    numeric(prep.portions, [0.01, 1000], 'mealprep · porties');
    numeric(prep.left, [0, 10000], 'mealprep · voorraad');
    numeric(prep.wasted, [0, 10000], 'mealprep · weggegooid');
    for (const ing of prep.ingredients) {
      if (!record(ing) || (ing.name !== undefined && (typeof ing.name !== 'string' || ing.name.length > 200)) || (ing.mode !== undefined && !['per100', 'totaal'].includes(ing.mode)) || (ing.per !== undefined && !record(ing.per))) fail('een ingrediënt heeft een ongeldige structuur.');
      numeric(ing.grams, [0, 1000000], 'ingrediënt · hoeveelheid');
      for (const field of NUTR) numeric(ing.per && ing.per[field], [0, 100000], 'ingrediënt · ' + field);
    }
  }
  for (const food of obj.foods || []) {
    if (typeof food.id !== 'string' || !food.id || typeof food.name !== 'string' || food.name.length > 200 || (food.per !== undefined && !record(food.per))) fail('een product heeft een ongeldige structuur.');
    for (const field of NUTR) numeric(food.per && food.per[field], [0, 100000], 'product · ' + field);
    if (food.units !== undefined && (!Array.isArray(food.units) || food.units.length > 100 || food.units.some(unit => !record(unit) || typeof unit.n !== 'string' || unit.n.length > 100 || typeof unit.g !== 'number' || !Number.isFinite(unit.g) || unit.g <= 0 || unit.g > 100000))) fail('een producteenheid heeft een ongeldige structuur.');
  }
  for (const patch of obj.mealPatch || []) {
    if (!record(patch) || typeof patch.desc !== 'string' || patch.desc.length > 2000 || !record(patch.set)) fail('een maaltijdcorrectie heeft een ongeldige structuur.');
    for (const [field, value] of Object.entries(patch.set)) if (!NUTR.includes(field)) fail('een maaltijdcorrectie bevat een onbekend veld.'); else numeric(value, field === 'kcal' ? [0, 20000] : [0, 1000], 'maaltijdcorrectie · ' + field);
  }
  if (obj.reminders && obj.reminders.length > 100) fail('er staan meer dan 100 herinneringen in.');
  if (obj.reminders) {
    const ids = new Set();
    for (const r of obj.reminders) {
      if (typeof r.id !== 'string' || !r.id || r.id.length > 80 || ids.has(r.id) || typeof r.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time) || typeof r.label !== 'string' || r.label.length > 120 || (r.on !== undefined && typeof r.on !== 'boolean') || (r.kind !== undefined && !['ontbijt', 'lunch', 'avond', 'dag', 'vrij'].includes(r.kind))) fail('een herinnering heeft een ongeldige naam of tijd.');
      ids.add(r.id);
    }
  }
  return obj;
}
function importJSON(obj, mode) {
  normalizeUnknownDailyValues(obj);
  validateImportData(obj);
  const previousState = JSON.stringify(DB);
  try {
  if (!obj || typeof obj !== 'object' || !(obj.days || obj.preps || obj.foods)) throw new Error('Dit lijkt geen back-up van deze app.');
  obj.days = obj.days || {};
  if (mode === 'replace') {
    const localSettings = DB.settings || {};
    const trustedSettings = { apiKey: localSettings.apiKey || '', member: localSettings.member === true, admin: localSettings.admin === true };
    for (const field of ['sbUrl', 'sbKey']) if (typeof localSettings[field] === 'string' && localSettings[field]) trustedSettings[field] = localSettings[field];
    DB = migrate(obj);
    for (const field of ['sbUrl', 'sbKey']) if (!Object.hasOwn(trustedSettings, field)) delete DB.settings[field];
    for (const field of ['inviteCode', 'pendingCode']) delete DB.settings[field];
    Object.assign(DB.settings, trustedSettings);
    DB.settings.pushEnabled = false;
  } else {
    for (const [k, d] of Object.entries(obj.days)) {
      if (!DB.days[k]) DB.days[k] = d;
      else {
        const cur = DB.days[k];
        for (const [f, v] of Object.entries(d)) if (f !== 'meals' && (cur[f] === undefined || cur[f] === null)) cur[f] = v;
        const ids = new Set((cur.meals || []).map(m => m.id));
        for (const m of d.meals || []) if (!ids.has(m.id)) cur.meals.push(m);
      }
    }
    if (obj.cycleTracking) {
      const importedCycle = migrate({ cycleTracking: obj.cycleTracking }).cycleTracking;
      DB.cycleTracking = DB.cycleTracking || defaultData().cycleTracking;
      DB.cycleTracking.enabled = DB.cycleTracking.enabled || importedCycle.enabled;
      DB.cycleTracking.selectedDate = DB.cycleTracking.selectedDate || importedCycle.selectedDate;
      DB.cycleTracking.periodStarts = [...new Set([...(DB.cycleTracking.periodStarts || []), ...importedCycle.periodStarts])].sort().slice(-120);
      DB.cycleTracking.logs = DB.cycleTracking.logs || {};
      for (const [date, log] of Object.entries(importedCycle.logs)) {
        if (!DB.cycleTracking.logs[date]) DB.cycleTracking.logs[date] = log;
        else for (const [field, value] of Object.entries(log)) if (DB.cycleTracking.logs[date][field] === undefined || DB.cycleTracking.logs[date][field] === null) DB.cycleTracking.logs[date][field] = value;
      }
    }
    if (obj.girth) {
      const imported = cleanGirth(obj.girth), cur = cleanGirth(DB.girth);
      const dates = new Set(cur.entries.map(e => e.date)), ids = new Set(cur.entries.map(e => e.id));
      for (const e of imported.entries) if (!dates.has(e.date)) { if (ids.has(e.id)) e.id = uid(); cur.entries.push(e); dates.add(e.date); ids.add(e.id); }
      if (!cur.enabled && imported.enabled) Object.assign(cur, { enabled: true, weekday: imported.weekday, since: imported.since });
      DB.girth = cleanGirth(cur);
    }
    const updated = new Set();
    for (const p of obj.preps || []) {
      const i = DB.preps.findIndex(x => x.id === p.id);
      cleanPrep(p);
      if (i < 0) DB.preps.push(p);
      else if ((p.rev || 0) > (DB.preps[i].rev || 0)) {
        const left = DB.preps[i].left;            // je huidige voorraad blijft staan
        DB.preps[i] = Object.assign({}, p, { left: isNum(left) ? left : p.left });
        updated.add(p.id);
      }
    }
    // Maaltijden uit bijgewerkte preps: ontbrekende eiwit/koolhydraten/vet/vezels aanvullen (kcal blijft zoals genoteerd).
    if (obj.recalcMeals && updated.size) {
      for (const d of Object.values(DB.days)) for (const m of d.meals || []) {
        if (!m.prepId || !updated.has(m.prepId) || !isNum(m.portion)) continue;
        const it = itemFromPrep(prepById(m.prepId), m.portion);
        for (const n of ['protein', 'carbs', 'fat', 'fiber']) if (!isNum(m[n])) m[n] = it[n];
        if (!isNum(m.kcal)) m.kcal = it.kcal;
        delete m.lb;
      }
    }
    // Losse maaltijden aanvullen met standaardwaarden (alleen velden die nog leeg zijn).
    for (const pt of obj.mealPatch || []) {
      for (const d of Object.values(DB.days)) for (const m of d.meals || []) {
        if (!m.desc || !m.desc.startsWith(pt.desc)) continue;
        for (const [k, v] of Object.entries(pt.set)) if (!isNum(m[k])) m[k] = v;
      }
    }
    importJSON.lastUpdated = updated.size;
    const names = new Set((DB.freeMeals || []).map(m => m.desc.trim().toLocaleLowerCase()));
    DB.freeMeals = DB.freeMeals || [];
    for (const m of obj.freeMeals || []) if (!names.has(m.desc.trim().toLocaleLowerCase()) && DB.freeMeals.length < 100) { DB.freeMeals.push(m); names.add(m.desc.trim().toLocaleLowerCase()); }
    const fids = new Set(DB.foods.map(f => f.id));
    for (const f of obj.foods || []) if (!fids.has(f.id)) DB.foods.push(f);
    if (obj.profile && !DB.intakeDone) DB.profile = Object.assign(DB.profile, obj.profile);
    if (obj.goals && !DB.intakeDone) DB.goals = Object.assign(DB.goals, obj.goals);
    if (obj.reminders && !DB.intakeDone) DB.reminders = obj.reminders;
  }
  DB.intakeDone = true;
  if (!save(true)) {
    const error = new Error('Onvoldoende lokale opslagruimte om de import op te slaan.');
    error.code = 'storage_quota';
    throw error;
  }
  } catch (e) {
    DB = JSON.parse(previousState);
    throw e;
  }
}
