/* Schermen, check-ins en interactie. */
'use strict';

const $ = s => document.querySelector(s);
const view = () => $('#view');
const ACT = {};
let CI = null;          // check-in concept
const CI_DRAFTS = new Map();
const ciDraftKey = (rid, k) => 'vd-ci-draft-' + rid + '/' + k;
function rememberCheckinDraft() {
  if (!CI) return;
  CI_DRAFTS.set(CI.rid + '/' + CI.k, CI);
  try { sessionStorage.setItem(ciDraftKey(CI.rid, CI.k), JSON.stringify(CI)); } catch (_) { /* concept blijft in geheugen */ }
}
function loadCheckinDraft(rid, k) {
  const cached = CI_DRAFTS.get(rid + '/' + k);
  if (cached) return cached;
  try {
    const draft = JSON.parse(sessionStorage.getItem(ciDraftKey(rid, k)));
    if (draft && draft.rid === rid && draft.k === k && draft.f && draft.items && draft.ans) return draft;
  } catch (_) { /* ongeldige of onbereikbare opslag */ }
  return null;
}
function clearCheckinDraft(rid, k) {
  CI_DRAFTS.delete(rid + '/' + k);
  try { sessionStorage.removeItem(ciDraftKey(rid, k)); } catch (_) { /* browseropslag niet beschikbaar */ }
}
let PREP = null;        // mealprep-concept
let PERIOD = 30;        // KPI-periode
let PICK_CB = null;     // callback van de itemkiezer
const DAY_DRAFTS = new Map(); // Niet-bewaarde velden overleven knoppen en schermwissels.
const dayDraftKey = k => 'vd-day-draft-' + k;
function clearDayDraft(k) {
  DAY_DRAFTS.delete(k);
  try { sessionStorage.removeItem(dayDraftKey(k)); } catch (_) { /* browseropslag niet beschikbaar */ }
}
function rememberDayDraft() {
  const match = location.hash.match(/^#\/dag\/(\d{4}-\d{2}-\d{2})$/);
  if (!match) return;
  const fields = [...document.querySelectorAll('#view [data-dk]')];
  if (!fields.length) return;
  const draft = {
    values: Object.fromEntries(fields.map(i => [i.dataset.dk, i.value])),
    open: [...document.querySelectorAll('#view details.diary-section')].map(section => section.open)
  };
  DAY_DRAFTS.set(match[1], draft);
  try { sessionStorage.setItem(dayDraftKey(match[1]), JSON.stringify(draft)); } catch (_) { /* concept blijft in geheugen */ }
}
function restoreDayDraft(k) {
  let draft = DAY_DRAFTS.get(k);
  if (!draft) {
    try { draft = JSON.parse(sessionStorage.getItem(dayDraftKey(k))); } catch (_) { /* ongeldige of onbereikbare opslag */ }
  }
  if (!draft || !draft.values || typeof draft.values !== 'object' || !Array.isArray(draft.open)) return;
  document.querySelectorAll('#view [data-dk]').forEach(i => {
    if (Object.hasOwn(draft.values, i.dataset.dk)) i.value = draft.values[i.dataset.dk];
  });
  document.querySelectorAll('#view details.diary-section').forEach((section, index) => {
    if (draft.open[index] !== undefined) section.open = draft.open[index];
  });
}

/* ================= router ================= */
function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
let lastRoute = location.hash, revertingRoute = false;
window.addEventListener('hashchange', () => {
  if (revertingRoute) { revertingRoute = false; return; }
  const sheet = $('#sheet');
  if (!sheet.hidden) {
    captureFreeDraft();
    const hasDraft = PICK_BASKET.length || PICK_FREE.vdesc || $('#actmin') || $('#em_desc') || document.querySelector('[data-pf="name"]');
    if (hasDraft && !confirm(tr('Je invoer is nog niet bewaard. Scherm verlaten?'))) {
      revertingRoute = true; location.hash = lastRoute || '#/'; return;
    }
    closeSheet();
  }
  lastRoute = location.hash; render();
});
function applyPersonalSettings() {
  const S = INTAKE && location.hash.startsWith('#/intake') ? INTAKE.settings : DB.settings || {};
  document.documentElement.dataset.palette = ['forest', 'ocean', 'plum', 'sunset', 'slate', 'berry', 'lavender', 'sand', 'midnight'].includes(S.palette) ? S.palette : 'forest';
  document.documentElement.dataset.textSize = ['compact', 'normal', 'large'].includes(S.textSize) ? S.textSize : 'normal';
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.content = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2F6247';
}
function render() {
  applyPersonalSettings();
  const h = location.hash.replace(/^#\/?/, '');
  const [page, a, b] = h.split('/');
  if (LOAD_FAILED) return renderRecovery();
  const inviteRequired = needsInvite();
  // Niet op invoerschermen: daar viel de knop over de plus- en bewaarknoppen.
  $('#feedbackPet').hidden = inviteRequired || ['intake', 'feedback', 'feedback-admin', 'checkin', 'dag', 'prep', 'doelplanner'].includes(page) || !DB.settings.member;
  if (inviteRequired) return renderInvite();
  if (!DB.intakeDone && page !== 'intake') return go('#/intake');
  document.querySelectorAll('nav.tabs a').forEach(el => el.classList.toggle('on', el.dataset.tab === (page || 'home') || (el.dataset.tab === 'dagboek' && page === 'dag') || (el.dataset.tab === 'preps' && ['prep', 'bieb', 'recepten', 'recept', 'lijst'].includes(page)) || (el.dataset.tab === 'inzicht' && ['week', 'experimenten', 'rapport', 'stemming', 'cycle'].includes(page)) || (el.dataset.tab === 'schemas' && ['schemas', 'schema', 'train', 'train-custom', 'train-community', 'train-shared', 'train-community-exercises', 'exercise-community', 'exercise-share', 'schema-bewerken'].includes(page)) || (el.dataset.tab === 'meer' && ['meer', 'uitnodigen', 'community-kpi', 'community-profiel', 'feedback', 'feedback-admin'].includes(page)) || (el.dataset.tab === 'home' && ['kpi', 'checkin', 'ontdek', 'omtrek'].includes(page))));
  $('nav.tabs').hidden = page === 'intake';
  window.scrollTo(0, 0);
  try {
    switch (page || 'home') {
      case 'home': return renderHome();
      case 'ontdek': return renderDiscoveryGuide();
      case 'startscherm': return renderHomeSetup();
      case 'community-profiel': return renderCommunityProfile();
      case 'kpi': return renderKpi(a);
      case 'omtrek': return renderGirth(a || 'nieuw');
      case 'checkin': return renderCheckin(a, b);
      case 'dagboek': return renderDays();
      case 'dag': return renderDay(a);
      case 'preps': return renderPreps();
      case 'prep': return renderPrep(a);
      case 'inzicht': return renderInsights();
      case 'stemming': return renderMoodModule();
      case 'cycle': return renderCycleModule();
      case 'meer': return renderMore(a);
      case 'feedback': return renderAppFeedback();
      case 'feedback-admin': return renderFeedbackAdmin();
      case 'doelplanner': return renderGoalPlanner();
      case 'train': return renderTrainingPlan();
      case 'schemas': return renderTrainingHub();
      case 'train-custom': return renderCustomTrainingBuilder();
      case 'train-community': return renderTrainingCommunity();
      case 'train-shared': return renderSharedTraining(a);
      case 'schema-bewerken': return renderSavedTrainingEditor(a);
      case 'train-community-exercises': return renderExerciseCommunity();
      case 'exercise-community': return renderSharedExercise(a);
      case 'exercise-share': return renderShareExercise(a, b);
      case 'community-kpi': return renderCommunityKpis(a, b);
      case 'intake': return renderIntake(a || '1');
      case 'bieb': return renderLibrary();
      case 'recepten': return renderRecipes();
      case 'week': return renderWeek(a);
      case 'experimenten': return renderExperiments();
      case 'lijst': return renderShop();
      case 'uitnodigen': return renderAdmin();
      case 'rapport': return renderReport();
      case 'recept': return renderRecipe(a);
      default: return renderHome();
    }
  } catch (e) {
    console.error(e);
    view().innerHTML = '<div class="card"><h2>' + tr('Er liep iets mis') + '</h2><p class="muted">' + tr('Probeer dit scherm opnieuw te openen.') + '</p><button class="btn" data-act="home">' + tr('Terug') + '</button></div>';
  }
}
ACT.home = () => go('#/');
ACT.back = () => history.length > 1 ? history.back() : go('#/');

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = ACT[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el, e); }
});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.dk) rememberDayDraft();
  if (el.dataset.ci) ciInput(el);
  if (el.dataset.pp) prepInput(el);
  if (el.id === 'inglibq') renderIngLibResults(Number(el.dataset.i), el.value);
  if (el.dataset.communityFilter === 'recipes') renderCommunityRecipes();
  if (el.dataset.communityFilter === 'plans') renderTrainingCommunityList();
  if (el.dataset.communityFilter === 'exercises' && el.dataset.filterKey === 'query') scheduleCommunityExerciseSearch();
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.change === 'openDate') ACT.openDate(el);
  if (el.dataset.change === 'dayDate') ACT.dayDate(el);
  if (el.dataset.change === 'ciDatePicker') ACT.ciDatePicker(el);
  if (el.dataset.ci && (el.type === 'checkbox' || el.tagName === 'SELECT')) ciInput(el);
  if (el.dataset.pp && el.tagName === 'SELECT') prepInput(el);
  if (el.dataset.communityFilter === 'recipes') renderCommunityRecipes();
  if (el.dataset.communityFilter === 'plans') renderTrainingCommunityList();
  if (el.dataset.communityFilter === 'exercises' && el.tagName === 'SELECT') loadCommunityExercises();
  if (el.dataset.chg && ACT[el.dataset.chg]) ACT[el.dataset.chg](el, e);
});

/* Toon of iets lukte of misliep: groen ✓ of rood !. De toon volgt uit de (Nederlandse) brontekst,
   of geef hem expliciet mee: toast(msg, 'ok' | 'err' | ''). */
const TOAST_ERR = /mislukt|niet gelukt|lukte niet|fout|ongeldig|kan niet|kon niet|geweigerd|maximaal|vul eerst|kies eerst|controleer|niet beschikbaar|offline/i;
const TOAST_OK = /bewaard|opgeslagen|toegevoegd|verwijderd|gedeeld|gekopieerd|bijgewerkt|teruggezet|ingesteld|staan aan|klaar|verstuurd|ontvangen|gemaakt/i;
function toast(msg, tone) {
  const src = String(msg), t = $('#toast');
  if (tone === undefined) tone = TOAST_ERR.test(src) ? 'err' : TOAST_OK.test(src) ? 'ok' : '';
  t.textContent = tr(src); t.className = tone || ''; t.hidden = false;
  t.setAttribute('role', tone === 'err' ? 'alert' : 'status');
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, tone === 'err' ? 4200 : 2600);
}
function header(title, sub, back) {
  return '<header class="top">' + (back ? '<button class="iconbtn" data-act="back" aria-label="' + esc(tr('Terug')) + '">‹</button>' : '') +
    '<div><h1>' + esc(tr(title)) + '</h1>' + (sub ? '<p class="muted">' + esc(tr(sub)) + '</p>' : '') + '</div></header>';
}
const SYSTEM_REMINDER_LABELS = new Map([
  ['ontbijt + weging', 'Ontbijt + weging'], ['lunch', 'Lunch'], ['avondeten', 'Avondeten'],
  ['dagopname', 'Dagopname'], ['tussendoor', 'Tussendoor']
]);
function reminderDisplayLabel(label) {
  const value = String(label || '');
  const canonical = SYSTEM_REMINDER_LABELS.get(value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('nl-BE'));
  return canonical ? tr(canonical) : value;
}

/* ================= home ================= */
const KPI_ORDER = ['kcal', 'protein', 'carbs', 'water', 'steps', 'burn', 'sleep', 'mood', 'energy', 'weight', 'fiber', 'caffeine', 'fat'];
const HOME_KPI_CHOICES = [...KPI_ORDER, 'diary'];
function homeKpiKeys() {
  const saved = DB.settings.homeKpis;
  if (Array.isArray(saved)) return [...new Set(saved.filter(k => HOME_KPI_CHOICES.includes(k)))];
  const defaults = {
    food: ['kcal', 'protein', 'carbs', 'fiber', 'water'],
    movement: ['steps', 'burn', 'sleep', 'diary'],
    wellbeing: ['mood', 'energy', 'sleep', 'diary'],
    balanced: ['kcal', 'protein', 'carbs', 'steps', 'diary']
  };
  return defaults[DB.settings.homeFocus] || defaults.balanced;
}
function renderHome() {
  const k = todayKey();
  const due = dueReminder();
  const st = reminderStatus(k);
  let h = '<div class="home-heading">' + header('Vandaag', fmtDay(k, true)) + '<a class="iconbtn guide-button" href="#/ontdek" aria-label="' + esc(tr('Ontdek wat je met de app kunt doen')) + '" title="' + esc(tr('Ontdek de app')) + '">?</a></div>';
  if (due && homeSectionOn('checkins')) {
    h += '<button class="due" data-act="openCheckin" data-id="' + due.id + '"><span class="due-t">' + tr('Check-in klaar') + '</span><span class="due-l">' + esc(reminderDisplayLabel(due.label)) + ' · ' + due.time + '</span><span class="due-go">' + tr('Invullen ›') + '</span></button>';
  }
  if (st.length && homeSectionOn('checkins')) h += '<div class="chips row">' + st.map(x => '<button class="chip ' + (x.done ? 'done' : x.due ? 'open' : '') + '" data-act="openCheckin" data-id="' + x.r.id + '">' + (x.done ? '✓ ' : '') + x.r.time + ' ' + esc(reminderDisplayLabel(x.r.label)) + '</button>').join('') + '</div>';
  // Hooguit twee kaarten tegelijk, in volgorde van belang: anders zakken je kerncijfers onder een muur van meldingen.
  const cards = [nudgeHomeCard(), backupHomeCard(), goalHomeCard(), girthHomeCard(), purposePromptCard(), homeSectionOn('training') ? activeTrainingHomeCard() : '', homeSectionOn('week') ? weekCard() : '', homeSectionOn('prepFeedback') ? feedbackCard() : ''].filter(Boolean).filter((c, i, all) => all.length === 1 || !c.includes('plan-home-empty')).slice(0, 2);
  if (cards.length) h += '<div class="home-focus-list">' + cards.join('') + '</div>';
  const quick = homeSectionOn('quick') ? homeQuickButtons() : [];
  if (quick.length) h += '<div class="quick' + (quick.length === 4 ? ' q4' : '') + '"' + (quick.length < 3 ? ' style="grid-template-columns:repeat(' + quick.length + ',1fr)"' : '') + '>' + quick.map(([act, label]) => '<button class="btn ghost" data-act="' + act + '">' + tr(label) + '</button>').join('') + '</div>';
  const visibleKpis = homeKpiKeys();
  h += '<h2 class="sec home-kpi-heading">' + tr('Kerncijfers') + '<a class="link" href="#/startscherm">' + tr('Aanpassen') + '</a></h2>' + (visibleKpis.length ? '<div class="kpis">' + visibleKpis.map(k => k === 'diary' ? diaryKpiTile() : kpiTile(k)).join('') + '</div>' : '<p class="small muted">' + tr('Er zijn geen kerncijfers gekozen.') + '</p>');
  const day = getDay(k);
  if (homeSectionOn('meals')) h += '<h2 class="sec">' + tr('Gegeten vandaag') + '</h2>' + mealsList(day, k, false);
  if (homeSectionOn('tip')) h += '<div class="card tip"><b>' + tr('Tip van de dag') + '</b><p class="small">' + esc(tipOfDay()) + '</p></div>';
  view().innerHTML = h;
}
function renderDiscoveryGuide() {
  const readiness = moodDiaryReadiness();
  let h = header('Ontdek de app', 'Snel naar logboek, inzichten, community en instellingen', true);
  h += '<a class="card fb wk" href="#/startscherm"><b>' + tr('Startscherm op maat') + '</b><p class="small">' + tr('Kies waarvoor je de app gebruikt en welke kaarten en kerncijfers je op Vandaag ziet.') + '</p></a>';
  h += '<section class="card guide-card"><span class="pill">' + tr('Begin hier') + '</span><h2>' + tr('Je dagboek is het vertrekpunt') + '</h2><p>' + tr('Je kunt per dag niet alleen maaltijden noteren, maar ook slaap, stemming, energie, stress, beweging, cafeïne, alcohol, nicotinevormen, frisdrank, zoetigheden en supplementen. Alleen ingevulde gegevens tellen mee.') + '</p><a class="btn" href="#/dag/' + todayKey() + '">' + tr('Vandaag aanvullen') + '</a><a class="link" href="#/dagboek">' + tr('Alle dagen bekijken ›') + '</a></section>';
  h += '<section class="card guide-card"><span class="pill">' + tr('Persoonlijk welzijn') + '</span><h2>' + tr('Inzichten groeien mee met je dagboek') + '</h2><p>' + trf('Je hebt {count} stemmingsdagen genoteerd in de laatste 60 dagen. Voor persoonlijke vergelijkingen zijn minstens 14 stemmingsdagen nodig; daarna vergelijkt de app alleen dagen waarop beide waarden bekend zijn.', { count: readiness.count }) + '</p><a class="btn ghost" href="#/stemming">' + tr(readiness.ready ? 'Persoonlijke vergelijkingen bekijken' : 'Uitleg over stemming en gewoontes') + '</a></section>';
  h += '<section class="card guide-card"><span class="pill">' + tr('Community') + '</span><h2>' + tr('Recepten, plannen en ervaringen') + '</h2><p>' + tr('Deel een mealprep met voedingswaarden per portie, zoek recepten en geef sterren of een reactie. Je kunt ook trainingsschema’s delen, door anderen laten beoordelen en een kopie bewaren.') + '</p><p class="small muted">' + tr('Communityrangschikkingen tonen op dit moment alleen vrijwillig gedeelde stappen en beweegminuten. Voedingswaarden en macro’s worden niet gedeeld.') + '</p><a class="link" href="#/recepten">' + tr('Gedeelde recepten ›') + '</a> · <a class="link" href="#/train-community">' + tr('Communityschema’s ›') + '</a> · <a class="link" href="#/community-kpi/weekly">' + tr('Communitycijfers ›') + '</a></section>';
  h += '<section class="card guide-card"><span class="pill">' + tr('Eenmalig instellen') + '</span><h2>' + tr('Kies je naam, taal en uitstraling') + '</h2><p>' + tr('Je communitynaam verschijnt bij recepten, beoordelingen, schema’s en cijfers die je zelf deelt. Je echte naam en dagboek worden niet met die naam gedeeld. Pas ook je taal, kleuren, tekstgrootte en startscherm aan.') + '</p><div class="inrow wrap"><a class="btn" href="#/community-profiel">' + tr('Communitynaam instellen') + '</a><a class="btn ghost" href="#/meer">' + tr('Taal en personalisatie ›') + '</a></div></section>';
  h += '<section class="card guide-card"><span class="pill">' + tr('Herinneringen') + '</span><h2>' + tr('Laat je op een handig moment herinneren') + '</h2><p>' + tr('Pas check-intijden aan in Meer. Webpush werkt per toestel nadat je meldingen inschakelt; anders kun je een agenda-export gebruiken.') + '</p><a class="link" href="#/meer">' + tr('Herinneringen instellen ›') + '</a></section>';
  view().innerHTML = h;
}
function diaryKpiTile() {
  const d = getDay(todayKey());
  const count = diaryLoggedSections(d);
  return '<a class="kpi diary-kpi" href="#/dag/' + todayKey() + '"><span class="kl">' + tr('Dagboek') + '</span><span class="kv">' + count + '<small> ' + tr('onderdelen') + '</small></span><span class="ks">' + tr('vandaag bijgehouden') + '</span><span class="diary-kpi-link">' + tr('Aanvullen ›') + '</span></a>';
}
function diaryLoggedSections(d) {
  if (!d) return 0;
  let n = 0;
  if ((d.meals || []).length) n++;
  if ((d.activities || []).length) n++;
  if (['weight', 'sleepH', 'steps', 'waterMl', 'caffeine', 'alcohol', 'softDrinkServings', 'sweetsServings'].some(k => isNum(d[k])) || ['mood', 'energy', 'stress'].some(k => isValidDailyRating(d[k]))) n++;
  if (Object.hasOwn(d, 'nicotineForms') || Object.hasOwn(d, 'vape')) n++;
  if (d.supplementsLogged || (d.supplements || []).length) n++;
  return n;
}
function homeKpiSettingsCard() {
  const selected = homeKpiKeys();
  const labels = { diary: 'Dagboek' };
  let h = '<section class="card guide-card home-kpi-settings"><span class="pill">' + tr('Startscherm') + '</span><h2>' + tr('Kies je kerncijfers') + '</h2><p>' + tr('Kies zelf welke tegels je wilt tonen; je kunt er zoveel of zo weinig kiezen als je wilt.') + '</p><div class="home-kpi-options">';
  for (const key of HOME_KPI_CHOICES) {
    const label = key === 'diary' ? labels.diary : METRICS[key].label;
    h += '<label class="toggle"><input type="checkbox" data-chg="homeKpiToggle" data-k="' + key + '" ' + (selected.includes(key) ? 'checked' : '') + '> ' + esc(tr(label)) + '</label>';
  }
  return h + '</div><p class="small muted">' + tr('De dagboektegel toont hoeveel soorten gegevens je vandaag hebt ingevuld. Tik erop om je dagboek aan te vullen.') + '</p></section>';
}
ACT.homeKpiToggle = el => {
  const selected = homeKpiKeys();
  const next = el.checked ? [...selected, el.dataset.k] : selected.filter(k => k !== el.dataset.k);
  DB.settings.homeKpis = next; DB.settings.purposePromptDone = true; save();
};
function renderCommunityProfile() {
  let h = header('Communityprofiel', 'Kies de naam die andere leden zien', true);
  h += '<div class="card"><p>' + tr('Deze naam wordt getoond bij recepten, beoordelingen, gedeelde schema’s en vrijwillig gedeelde beweegcijfers. Je echte naam, e-mailadres en dagboek worden niet getoond.') + '</p><label class="fld"><span>' + tr('Communitynaam') + '</span><input id="communityName" maxlength="40" value="' + esc(DB.settings.communityName || '') + '" placeholder="' + esc(tr('Kies een naam')) + '"></label><button class="btn" data-act="saveCommunityName">' + tr('Communitynaam opslaan') + '</button></div>';
  view().innerHTML = h;
}
function kpiTile(key) {
  const M = METRICS[key];
  const k = todayKey();
  const ser = metricSeries(key, k, 14);
  const evening = ['steps', 'burn', 'sleep', 'mood', 'energy'].includes(key);
  let cur = ser[ser.length - 1], when = tr('vandaag');
  if (!isNum(cur.v) && (evening || key === 'weight')) {
    const last = [...ser].reverse().find(x => isNum(x.v));
    if (last) { cur = last; when = last.k === addDays(k, -1) ? tr('gisteren') : fmtDay(last.k); }
  }
  const a7 = avg(statVals(key, metricSeries(key, completeKey(), 7)));
  const goal = M.goal ? M.goal() : null;
  let bar = '';
  if (goal && M.sum || key === 'water') {
    const pct = isNum(cur.v) ? Math.min(100, Math.round(cur.v / goal * 100)) : 0;
    bar = '<div class="prog"><i style="width:' + pct + '%"></i></div>';
  }
  const val = isNum(cur.v) ? (cur.lb ? '≥ ' : '') + fmtNum(cur.v, M.dec) : '–';
  return '<button class="kpi" data-act="openKpi" data-k="' + key + '">' +
    '<span class="kl">' + tr(M.label) + '</span>' +
    '<span class="kv">' + val + '<small> ' + tr(M.unit) + '</small></span>' +
    '<span class="ks">' + (isNum(cur.v) ? when : tr('nog niets')) + (goal ? ' · ' + tr('doel') + ' ' + fmtNum(goal, M.dec) + (M.goal2 ? '–' + fmtNum(M.goal2(), 0) : '') : '') + '</span>' + bar +
    sparkline(ser, M.chart) +
    '<span class="ks">' + tr('7 d gem.') + ' ' + fmtNum(a7, M.dec) + '</span></button>';
}
ACT.openKpi = el => go('#/kpi/' + el.dataset.k);
ACT.openCheckin = el => go('#/checkin/' + el.dataset.id);
ACT.quickWater = () => { const d = getDay(todayKey(), true), total = (isNum(d.waterMl) ? d.waterMl : 0) + DB.settings.glassMl; if (total > NUM_LIMITS.waterMl[1]) return toast(tr('Invoerlimiet bereikt: maximaal 30 l water per dag.')); d.waterMl = total; if (!save()) return; toast(trf('Water vandaag: {amount} l', { amount: fmtNum(dayWaterMl(d) / 1000, 2) })); render(); };
ACT.quickCoffee = () => { const d = getDay(todayKey(), true), total = (isNum(d.caffeine) ? d.caffeine : 0) + 1; if (total > NUM_LIMITS.caffeine[1]) return toast(tr('Invoerlimiet bereikt: maximaal 100 cafeïneporties per dag.')); d.caffeine = total; if (!save()) return; toast(trf('Cafeïne vandaag: {count} porties', { count: d.caffeine })); render(); };
ACT.quickEat = () => openPicker((items, chosen) => {
  const d = getDay(todayKey(), true);
  const slot = chosen || slotForNow();
  items.forEach(it => { it.slot = slot; it.time = nowTime(); d.meals.push(it); if (it.prepId) usePortion(it.prepId, prepStockUse(it)); });
  if (!save()) return; toast(tr('Genoteerd bij') + ' ' + tr(SLOTS[slot])); render();
}, { chooseSlot: true });
function slotForNow() {
  const t = nowTime();
  if (t < '10:30') return 'ontbijt'; if (t < '12:00') return 'tussen1'; if (t < '14:30') return 'lunch';
  if (t < '17:30') return 'tussen2'; if (t < '20:30') return 'avond'; return 'na';
}

function mealsList(day, k, editable) {
  if (!day || !(day.meals || []).length) return '<p class="muted card">' + tr('Nog niets genoteerd.') + '</p>';
  let h = '<div class="card list">';
  for (const s of SLOT_ORDER) {
    const ms = day.meals.filter(m => m.slot === s);
    if (!ms.length) continue;
    h += '<div class="slot"><div class="slot-h">' + tr(SLOTS[s]) + '</div>';
    for (const m of ms) {
      h += '<div class="meal"><div class="mt">' + (m.time ? '<span class="tm">' + esc(m.time) + '</span>' : '') + (m.nothing ? '<em>' + tr('niets gegeten') + '</em>' : esc(m.desc)) + '</div>' +
        '<div class="mn">' + (m.nothing ? '' : nutrLine(m)) + '</div>' +
        (editable ? '<details class="meal-actions"><summary>' + tr('Meer') + '</summary><div class="ma">' + (m.nothing ? '' : '<button class="link" data-act="mealExtra" data-k="' + k + '" data-id="' + m.id + '">+ ' + tr('erbij') + '</button>') + '<button class="link" data-act="editMeal" data-k="' + k + '" data-id="' + m.id + '">' + tr('Wijzig') + '</button><button class="link danger" data-act="delMeal" data-k="' + k + '" data-id="' + m.id + '">' + tr('Verwijder') + '</button></div></details>' : '') + '</div>';
    }
    h += '</div>';
  }
  const kc = dayNutr(day, 'kcal');
  if (kc) h += '<div class="total">' + tr('Totaal') + ' ' + (kc.lb ? '≥ ' : '≈ ') + fmtNum(kc.v) + ' kcal' + (day.kcalOverride ? ' ' + tr('(schatting)') : '') + '</div>';
  return h + '</div>';
}
function nutrLine(m) {
  const p = [];
  p.push(isNum(m.kcal) ? '≈ ' + fmtNum(m.kcal) + ' kcal' : 'kcal onbekend');
  if (isNum(m.protein)) p.push(fmtNum(m.protein) + ' g ' + tr('eiwit'));
  if (isNum(m.carbs)) p.push(fmtNum(m.carbs) + ' g ' + tr('koolh.'));
  if (isNum(m.fat)) p.push(fmtNum(m.fat) + ' g ' + tr('vet'));
  if (isNum(m.fiber)) p.push(fmtNum(m.fiber) + ' g ' + tr('vezels'));
  if (isNum(m.fluidMl) && m.fluidMl > 0) p.push('💧 ' + fmtNum(m.fluidMl) + ' ml ' + tr('vocht'));
  return p.join(' · ');
}

/* ================= KPI-detail ================= */
const KPI_CAT = { kcal: 'voeding', protein: 'voeding', carbs: 'koolhydraten', fiber: 'voeding', water: 'voeding', steps: 'activiteit', burn: 'activiteit', fat: 'voeding', sleep: 'slaap', mood: 'stemming', energy: 'stemming', weight: 'gewicht', caffeine: 'slaap' };
function renderKpi(key) {
  const M = METRICS[key]; if (!M) return go('#/');
  const ser = metricSeries(key, todayKey(), PERIOD);
  const vals = statVals(key, ser);
  const goal = M.goal ? M.goal() : null;
  let h = header(M.label, trf('Laatste {count} dagen', { count: PERIOD }), true);
  h += '<div class="seg">' + [7, 30, 90].map(p => '<button class="' + (p === PERIOD ? 'on' : '') + '" data-act="period" data-p="' + p + '">' + p + ' ' + tr('dagen') + '</button>').join('') + '</div>';
  h += '<div class="stats">' +
    stat(tr('Gemiddeld'), fmtNum(avg(vals), M.dec) + ' ' + tr(M.unit)) +
    stat(tr('Laagste'), vals.length ? fmtNum(Math.min(...vals), M.dec) : '–') +
    stat(tr('Hoogste'), vals.length ? fmtNum(Math.max(...vals), M.dec) : '–') +
    stat(tr(M.sum ? 'Dagen met volledige waarden' : 'Dagen met data'), vals.length + '/' + PERIOD) + '</div>' +
    (M.sum || key === 'water' ? '<p class="muted small">' + tr('Voor voedingswaarden tellen alleen dagen waarop deze waarde bij alle genoteerde maaltijden bekend is. De lopende dag telt pas na de dagcheck-in. Water gebruikt de geregistreerde waarde; een lege waarde is onbekend.') + '</p>' : '');
  const opts = { goal, goal2: M.goal2 ? M.goal2() : null, goalIsMax: M.goalIsMax, dec: M.dec, unit: tr(M.unit), label: tr(M.label), ma: M.ma, min: M.min, max: M.max };
  h += '<div class="card"><h3>' + trf('{metric} per dag', { metric: tr(M.label) }) + '</h3>' + (M.chart === 'bar' ? barChart(ser, opts) : lineChart(ser, opts)) +
    '<p class="muted small">' + (goal ? trf('Stippellijn = {target} {value}{range}.', { target: M.goalIsMax ? tr('maximum') : tr('doel'), value: fmtNum(goal, M.dec), range: M.goal2 ? '–' + fmtNum(M.goal2()) : '' }) + ' ' : '') + (M.sum ? tr('Lichtere staaf = ondergrens (een deel is onbekend).') + ' ' : '') + (M.ma ? tr('Dikke lijn = 7-daags gemiddelde.') : '') + '</p></div>';

  if (key === 'kcal') {
    const rows = rangeKeys(todayKey(), Math.min(PERIOD, 30)).map(k => {
      const d = DB.days[k], parts = {};
      if (d && !d.kcalOverride) for (const m of d.meals || []) if (isNum(m.kcal)) parts[m.slot] = (parts[m.slot] || 0) + m.kcal;
      return { k, parts };
    });
    h += '<div class="card"><h3>' + tr('Wanneer komen je kcal binnen?') + '</h3>' + stackChart(rows, { goal, label: tr('kcal per maaltijdmoment') }) + slotAverages(rows) + '</div>';
  }
  if (key === 'mood' || key === 'energy') {
    const pts = pairs(PERIOD, d => d.sleepH, d => M.get(d));
    h += '<div class="card"><h3>' + trf('{metric} tegenover slaap', { metric: tr(M.label) }) + '</h3>' + scatterChart(pts, { xLabel: tr('slaap (u, nacht ervoor)'), yLabel: tr(M.label).toLowerCase() + ' /10', ymin: 0, ymax: 10 }) + '</div>';
    const pts2 = pairs(PERIOD, d => d.steps, d => M.get(d));
    h += '<div class="card"><h3>' + trf('{metric} tegenover stappen', { metric: tr(M.label) }) + '</h3>' + scatterChart(pts2, { xLabel: tr('stappen'), yLabel: tr(M.label).toLowerCase() + ' /10', ymin: 0, ymax: 10 }) + '</div>';
  }
  if (key === 'sleep') {
    const pts = pairs(PERIOD, d => d.sleepH, d => d.energy);
    h += '<div class="card"><h3>' + tr('Slaap en energie') + '</h3>' + scatterChart(pts, { xLabel: tr('slaap (u)'), yLabel: tr('energie') + ' /10', ymin: 0, ymax: 10 }) + '</div>';
  }
  if (key === 'caffeine') {
    const pts = pairs(PERIOD, d => d.caffeine, d => d.sleepH, 1);
    h += '<div class="card"><h3>' + tr('Cafeïne en de nacht erna') + '</h3>' + scatterChart(pts, { xLabel: tr('shots cafeïne'), yLabel: tr('slaap volgende nacht (u)') }) + '</div>';
  }
  if (key === 'burn') {
    h += '<div class="card"><h3>' + tr('Vandaag') + '</h3>' + activitiesHtml(getDay(todayKey()), todayKey(), true) + '<button class="btn ghost" data-act="quickAct">' + tr('+ activiteit') + '</button>' +
      '<p class="muted small">' + trf('Geschat extra verbruik bovenop rust, op basis van je gewicht ({weight} kg). Stappen: ≈ 0,5 kcal per kg per km. Activiteiten: MET-waarden. Het is een ruwe schatting en geen reden om meer of minder te eten.', { weight: fmtNum(currentWeight(), 1) }) + '</p></div>';
  }
  if (key === 'steps') {
    const wk = [1, 2, 3, 4, 5, 6, 0].map(w => ({ w, v: avg(ser.filter(x => parseKey(x.k).getDay() === w).map(x => x.v)) }));
    const mx = Math.max(1, ...wk.map(x => x.v || 0));
    h += '<div class="card"><h3>' + tr('Gemiddeld per weekdag') + '</h3><div class="hbars">' + wk.map(x => '<div class="hb"><span>' + new Date(2021, 7, 1 + x.w).toLocaleDateString(currentLocale(), { weekday: 'short' }) + '</span><i style="width:' + ((x.v || 0) / mx * 100) + '%"></i><b>' + fmtNum(x.v) + '</b></div>').join('') + '</div></div>';
  }
  if (key === 'steps' || key === 'burn') h += '<a class="card community-kpi-cta" href="#/community-kpi/weekly/' + (key === 'steps' ? 'steps' : 'activity_minutes') + '"><b>' + tr('Community vergelijken') + '</b><span>' + tr('Bekijk gedeelde cijfers van communityleden, met ieders eigen kleur.') + ' ›</span></a>';
  const ins = buildInsights(Math.max(PERIOD, 14)).filter(i => i.cat === KPI_CAT[key]);
  if (ins.length) h += '<h2 class="sec">' + tr('Wat valt op') + '</h2>' + ins.map(insightCard).join('');
  h += '<h2 class="sec">' + tr('Per dag') + '</h2><div class="card table">' + [...ser].reverse().filter(x => DB.days[x.k]).map(x => {
    const d = DB.days[x.k];
    const extra = (key === 'mood' && d.moodNote) ? ' <span class="muted">' + esc(d.moodNote) + '</span>' : (key === 'sleep' && d.cpap) ? ' <span class="muted">CPAP: ' + esc(d.cpap) + '</span>' : '';
    return '<a class="tr" href="#/dag/' + x.k + '"><span>' + fmtDay(x.k, true) + '</span><b>' + (isNum(x.v) ? (x.lb ? '≥ ' : '') + fmtNum(x.v, M.dec) : '–') + '</b>' + extra + '</a>';
  }).join('') + '</div>';
  if (key === 'weight') h += goalProgressSection() + girthWeightSection();
  view().innerHTML = h;
}
function stat(l, v) { return '<div class="stat"><span>' + l + '</span><b>' + v + '</b></div>'; }
function slotAverages(rows) {
  const used = rows.filter(r => Object.keys(r.parts).length);
  if (!used.length) return '';
  const tot = used.reduce((s, r) => s + Object.values(r.parts).reduce((a, b) => a + b, 0), 0);
  return '<div class="hbars">' + SLOT_ORDER.map((s, si) => {
    const v = used.reduce((a, r) => a + (r.parts[s] || 0), 0);
    const pct = tot ? v / tot * 100 : 0;
    return '<div class="hb"><span>' + tr(SLOTS[s]) + '</span><i class="s' + si + '" style="width:' + pct + '%"></i><b>' + Math.round(pct) + '%</b></div>';
  }).join('') + '</div>';
}
ACT.period = el => { PERIOD = Number(el.dataset.p); render(); };

/* ================= check-in ================= */
function renderCheckin(rid, dateKey) {
  const r = DB.reminders.find(x => x.id === rid) || { id: 'vrij', label: 'Iets noteren', time: nowTime(), kind: 'vrij' };
  const k = dateKey || (new Date().getHours() < 4 ? addDays(todayKey(), -1) : todayKey());
  if (!CI || CI.rid !== r.id || CI.k !== k) {
    if (CI) rememberCheckinDraft();
    CI = loadCheckinDraft(r.id, k) || newCheckin(r, k);
  }
  const day = getDay(k);
  let h = header(reminderDisplayLabel(r.label), fmtDay(k, true) + ' · ' + r.time, true);
  if (day && day.done && day.done[r.id]) h += '<p class="note">' + tr('Deze check-in is vandaag al ingevuld. Wat je nu bewaart, komt erbij.') + '</p>';
  h += '<div class="seg small">' + [addDays(todayKey(), -1), todayKey()].map(x => '<button class="' + (x === k ? 'on' : '') + '" data-act="ciDate" data-k="' + x + '">' + tr(x === todayKey() ? 'Vandaag' : 'Gisteren') + '</button>').join('') + '</div>';
  h += '<label class="fld checkin-date"><span>' + tr('Andere datum') + '</span><input type="date" value="' + esc(k) + '" data-change="ciDatePicker" aria-label="' + esc(tr('Kies een dag')) + '"></label>';
  const kind = r.kind;
  if (kind === 'ontbijt') {
    h += field('weight', 'Gewicht vóór het ontbijt', 'number', { unit: 'kg', step: '0.1', unknown: 'niet gewogen' });
    h += slotBlock('ontbijt', 'Wat at je als ontbijt?');
    h += drinks();
  } else if (kind === 'lunch') {
    h += slotBlock('tussen1', 'Tussen ontbijt en lunch?');
    h += slotBlock('lunch', 'Wat at je als lunch?');
    h += drinks();
  } else if (kind === 'avond') {
    h += slotBlock('tussen2', 'Tussen lunch en avondeten?');
    h += slotBlock('avond', 'Wat at je als avondeten?');
    h += drinks();
  } else if (kind === 'dag') {
    const miss = ['ontbijt', 'lunch', 'avond'].filter(s => !(day && day.meals.some(m => m.slot === s)));
    if (miss.length) h += '<p class="note">' + tr('Nog niet ingevuld vandaag:') + ' ' + miss.map(s => tr(SLOTS[s]).toLowerCase()).join(', ') + '. <a href="#/dag/' + k + '">' + tr('Aanvullen in het dagboek') + '</a></p>';
    h += '<div class="card"><h3>' + tr('Slaap (afgelopen nacht)') + '</h3>' +
      field('sleepH', 'Hoeveel uur geslapen?', 'number', { unit: 'u', step: '0.25', unknown: 'onbekend', bare: true }) +
      choice('sleepQ', 'Hoe uitgerust?', ['slecht', 'matig', 'uitgerust', 'goed uitgerust']) +
      choice('cpap', 'CPAP?', ['hele nacht', 'deel van de nacht', 'nee']) + '</div>';
    h += '<div class="card"><h3>' + tr('Hoe was je dag?') + '</h3>' + scale('mood', 'Stemming') + scale('energy', 'Energie') + scale('stress', 'Stress / spanning', true) +
      '<label class="fld"><span>' + tr('Waarom zo? (werk, mensen, honger, slaap…)') + '</span><input type="text" maxlength="1000" data-ci="moodNote" value="' + esc(CI.f.moodNote || '') + '" placeholder="' + tr('bv. drukke dag, ruzie op het werk') + '"></label></div>';
    h += '<div class="card"><h3>' + tr('Beweging en drinken') + '</h3>' +
      field('steps', 'Stappen', 'number', { unit: '', step: '1', unknown: 'onbekend', bare: true }) +
      field('waterL', 'Water vandaag in totaal', 'number', { unit: 'l', step: '0.25', unknown: 'onbekend', bare: true, hint: trf('Al genoteerd: {amount}', { amount: day && isNum(day.waterMl) ? fmtNum(day.waterMl / 1000, 2) + ' l' : tr('niets') }) + (day && mealFluidMl(day) ? ' · ' + trf('alleen drinken: {amount} ml uit soep/eten telt er al automatisch bij', { amount: fmtNum(mealFluidMl(day)) }) : '') }) +
      field('caffeine', 'Koffie / espresso / energiedrank (shots)', 'number', { unit: 'shots', step: '1', unknown: 'onbekend', bare: true }) +
      nicotineFormChoice() +
      field('softDrinkServings', tr('Frisdrank'), 'number', { unit: tr('glazen of blikjes'), step: '0.5', unknown: tr('onbekend'), bare: true, optional: true }) +
      field('sweetsServings', tr('Snoep of zoetigheden'), 'number', { unit: tr('porties'), step: '0.5', unknown: tr('onbekend'), bare: true, optional: true }) +
      field('alcohol', 'Alcohol (glazen)', 'number', { unit: 'glazen', step: '1', unknown: 'onbekend', bare: true }) +
      (Number(CI.f.alcohol) > 0 ? '<label class="fld"><span>' + tr('Wat gedronken?') + '</span><input type="text" maxlength="200" data-ci="alcoholNote" value="' + esc(CI.f.alcoholNote || '') + '"></label>' : '') + '</div>';
    h += expQuestionHtml();
    h += '<div class="card"><h3>' + tr('Andere activiteiten vandaag?') + '</h3><p class="muted small">' + tr('Fietsen, fitness, zwemmen, padel… Wandelen telt al mee via je stappen.') + '</p>' + activitiesHtml(getDay(CI.k), CI.k, true) + '<button class="chip add" data-act="ciAct">+ ' + tr('activiteit') + '</button></div>';
    h += slotBlock('na', 'Iets gegeten of gedronken na het avondeten?');
    h += '<label class="fld card"><span>' + tr('Notitie voor vandaag (optioneel)') + '</span><textarea data-ci="notes" rows="2" maxlength="4000">' + esc(CI.f.notes || '') + '</textarea></label>';
  } else {
    h += '<label class="fld card"><span>' + tr('Moment') + '</span><select data-ci="slot">' + SLOT_ORDER.map(s => '<option value="' + s + '"' + (CI.f.slot === s ? ' selected' : '') + '>' + tr(SLOTS[s]) + '</option>').join('') + '</select></label>';
    h += slotBlock(CI.f.slot || slotForNow(), 'Wat at of dronk je?');
    h += drinks();
  }
  h += '<div class="err" id="cierr" hidden></div><button class="btn big" data-act="ciSave">' + tr('Bewaren') + '</button>';
  view().innerHTML = h;
}
function newCheckin(r, k) {
  const day = getDay(k);
  const f = {};
  if (r.kind === 'dag') {
    if (day) {
      for (const x of ['sleepH', 'sleepQ', 'cpap', 'energy', 'mood', 'stress', 'moodNote', 'steps', 'vape', 'nicotineForms', 'softDrinkServings', 'sweetsServings', 'alcohol', 'alcoholNote', 'notes', 'caffeine']) if (day[x] !== undefined && day[x] !== null) f[x] = day[x];
      if (day.nicotineForms === null) f.nicotineForms = '?';
      if (f.nicotineForms === undefined && Object.hasOwn({ 'niet': 0, 'paar keer': 1, 'om de 3 u': 2, 'om de 2 u': 3, 'elk uur': 4 }, day.vape)) f.nicotineForms = day.vape === 'niet' ? [] : ['vape'];
      if (isNum(day.waterMl)) f.waterL = Math.round(day.waterMl / 250) / 4;
    }
  }
  if (r.kind === 'vrij') f.slot = slotForNow();
  return { rid: r.id, kind: r.kind, k, time: r.kind === 'vrij' ? nowTime() : r.time, f, items: {}, ans: {}, glasses: 0, shots: 0, hunger: Object.assign({}, (day && day.hunger) || {}) };
}
ACT.ciAct = () => openActivitySheet(CI.k, a => {
  const d = getDay(CI.k, true);
  d.activities = (d.activities || []).concat(a);
  if (!save()) { d.activities.pop(); return false; }
  rerenderCI();
});
ACT.ciDate = el => { go('#/checkin/' + CI.rid + '/' + el.dataset.k); };
ACT.ciDatePicker = el => { if (/^\d{4}-\d{2}-\d{2}$/.test(el.value)) go('#/checkin/' + CI.rid + '/' + el.value); };

function field(name, label, type, o) {
  const v = CI.f[name];
  const unk = v === '?';
  const inner = '<span>' + tr(label) + '</span><div class="inrow"><input type="' + type + '" inputmode="decimal" step="' + (o.step || 'any') + '" data-ci="' + name + '" value="' + (unk || v === undefined ? '' : esc(v)) + '"' + (unk ? ' disabled' : '') + '>' + (o.unit ? '<em>' + tr(o.unit) + '</em>' : '') +
    (['softDrinkServings', 'sweetsServings', 'alcohol'].includes(name) ? '<button type="button" class="chip sm ' + (v === 0 ? 'on' : '') + '" data-act="ciZero" data-f="' + name + '">' + tr('Geen') + '</button>' : '') + '<button class="chip sm ' + (unk ? 'on' : '') + '" data-act="ciUnknown" data-f="' + name + '">' + tr(o.unknown) + '</button></div>' + (o.hint ? '<small class="muted">' + esc(o.hint) + '</small>' : '');
  const req = o.optional ? '' : ' data-req="' + name + '"';
  return o.bare ? '<label class="fld"' + req + '>' + inner + '</label>' : '<label class="fld card"' + req + '>' + inner + '</label>';
}
ACT.ciZero = el => { CI.f[el.dataset.f] = 0; rerenderCI(); };
const NICOTINE_LABELS = { cigarette: 'Sigaretten', vape: 'Vape', nicotineGum: 'Nicotinekauwgom', nicotinePouch: 'Nicotinezakjes of snus', nicotinePatch: 'Nicotinepleister', heatedTobacco: 'Verhitte tabak', otherNicotine: 'Andere nicotinevorm' };
const NICOTINE_FORMS = Object.keys(NICOTINE_LABELS);
function nicotineFormChoice() {
  const selected = Array.isArray(CI.f.nicotineForms) ? CI.f.nicotineForms : [];
  return '<div class="fld"><span>' + tr('Nicotine gebruikt? Kies alle vormen die vandaag passen.') + '</span><div class="chips"><button class="chip ' + (Array.isArray(CI.f.nicotineForms) && !selected.length ? 'on' : '') + '" data-act="ciNicotine" data-v="none">' + tr('Geen nicotine') + '</button>' +
    NICOTINE_FORMS.map(v => '<button class="chip ' + (selected.includes(v) ? 'on' : '') + '" data-act="ciNicotine" data-v="' + v + '">' + tr(NICOTINE_LABELS[v]) + '</button>').join('') +
    '<button class="chip ' + (CI.f.nicotineForms === '?' ? 'on' : '') + '" data-act="ciNicotine" data-v="unknown">' + tr('onbekend') + '</button></div><small class="muted">' + tr('Je kunt meerdere vormen kiezen. Geen registratie blijft onbekend.') + '</small></div>';
}
function choice(name, label, opts) {
  return '<div class="fld" data-req="' + name + '"><span>' + tr(label) + '</span><div class="chips">' + opts.concat(['onbekend']).map(o => '<button class="chip ' + (CI.f[name] === (o === 'onbekend' ? '?' : o) ? 'on' : '') + '" data-act="ciChoice" data-f="' + name + '" data-v="' + esc(o === 'onbekend' ? '?' : o) + '">' + tr(o) + '</button>').join('') + '</div></div>';
}
function scale(name, label, optional) {
  const v = CI.f[name];
  let h = '<div class="fld"' + (optional ? '' : ' data-req="' + name + '"') + '><span>' + tr(label) + ' /10</span><div class="scale">';
  for (let i = 1; i <= 10; i++) h += '<button class="' + (v === i ? 'on' : '') + '" data-act="ciChoice" data-f="' + name + '" data-v="' + i + '" data-num="1">' + i + '</button>';
  return h + '</div><button class="chip sm ' + (v === '?' ? 'on' : '') + '" data-act="ciChoice" data-f="' + name + '" data-v="?">' + tr('onbekend') + '</button></div>';
}
function slotBlock(slot, q) {
  const items = CI.items[slot] || [];
  const a = CI.ans[slot];
  let h = '<div class="card slotblock" data-req="slot:' + slot + '"><h3>' + tr(q) + '</h3>';
  if (items.length) {
    h += '<div class="items">' + items.map((it, i) => '<div class="it"><div><b>' + esc(it.desc) + '</b><small>' + nutrLine(it) + '</small></div><button class="iconbtn sm" data-act="ciDelItem" data-s="' + slot + '" data-i="' + i + '" aria-label="' + tr('Verwijder') + '">✕</button></div>').join('') + '</div>';
  }
  h += '<div class="chips">' +
    '<button class="chip add" data-act="ciAdd" data-s="' + slot + '">+ ' + tr('toevoegen') + '</button>' +
    (yesterdayItems(slot).length && !items.length ? '<button class="chip" data-act="ciSame" data-s="' + slot + '">↺ ' + tr('zelfde als gisteren') + '</button>' : '') +
    (items.length ? '' : '<button class="chip ' + (a === 'niets' ? 'on' : '') + '" data-act="ciAns" data-s="' + slot + '" data-v="niets">' + tr('niets gegeten') + '</button><button class="chip ' + (a === '?' ? 'on' : '') + '" data-act="ciAns" data-s="' + slot + '" data-v="?">' + tr('weet ik niet') + '</button>') + '</div>';
  if (items.length) h += '<label class="fld"><span>' + tr('Hoe laat?') + '</span><input type="time" data-ci="time_' + slot + '" value="' + esc(CI.f['time_' + slot] || defaultTime(slot)) + '"></label>';
  if (['ontbijt', 'lunch', 'avond'].includes(slot) && a !== 'niets') h += hungerRow(slot, 'Hoeveel honger had je vlak ervoor?');
  if (slot === 'na') h += hungerRow('na', 'Hoeveel trek had je na het avondeten?');
  return h + '</div>';
}
function defaultTime(slot) { return ['tussen1', 'tussen2', 'na'].includes(slot) ? '' : CI.time; }
function drinks() {
  return '<div class="card"><h3>' + tr('Gedronken sinds de vorige check-in') + '</h3>' +
    '<div class="stepper"><span>' + tr('Glazen water') + ' (' + DB.settings.glassMl + ' ml)</span><button data-act="ciStep" data-f="glasses" data-d="-1">−</button><b>' + CI.glasses + '</b><button data-act="ciStep" data-f="glasses" data-d="1">+</button></div>' +
    '<div class="stepper"><span>' + tr('Koffie / espresso (shots)') + '</span><button data-act="ciStep" data-f="shots" data-d="-1">−</button><b>' + CI.shots + '</b><button data-act="ciStep" data-f="shots" data-d="1">+</button></div></div>';
}
function ciInput(el) {
  const f = el.dataset.ci;
  CI.f[f] = el.type === 'number' ? (el.value === '' ? undefined : Number(el.value.replace(',', '.'))) : el.value;
  rememberCheckinDraft();
  if (f === 'slot') renderCheckin(CI.rid, CI.k);
  if (f === 'alcohol') { const show = Number(el.value) > 0; if (show !== !!document.querySelector('[data-ci="alcoholNote"]')) { const y = scrollY; renderCheckin(CI.rid, CI.k); scrollTo(0, y); const n = document.querySelector('[data-ci="alcohol"]'); if (n) { n.focus(); } } }
}
function rerenderCI() { rememberCheckinDraft(); const y = scrollY; renderCheckin(CI.rid, CI.k); scrollTo(0, y); }
ACT.ciNicotine = el => {
  const v = el.dataset.v;
  if (v === 'unknown') CI.f.nicotineForms = '?';
  else if (v === 'none') CI.f.nicotineForms = Array.isArray(CI.f.nicotineForms) && !CI.f.nicotineForms.length ? undefined : [];
  else {
    const forms = new Set(Array.isArray(CI.f.nicotineForms) ? CI.f.nicotineForms : []);
    if (forms.has(v)) forms.delete(v); else forms.add(v);
    CI.f.nicotineForms = [...forms];
  }
  rerenderCI();
};
ACT.ciUnknown = el => { const f = el.dataset.f; CI.f[f] = CI.f[f] === '?' ? undefined : '?'; rerenderCI(); };
ACT.ciChoice = el => { const f = el.dataset.f; const v = el.dataset.num ? Number(el.dataset.v) : el.dataset.v; CI.f[f] = CI.f[f] === v ? undefined : v; rerenderCI(); };
ACT.ciAns = el => { const s = el.dataset.s; CI.ans[s] = CI.ans[s] === el.dataset.v ? undefined : el.dataset.v; rerenderCI(); };
ACT.ciStep = el => {
  const f = el.dataset.f, delta = Number(el.dataset.d), day = getDay(CI.k);
  const currentWater = isNum(day && day.waterMl) ? day.waterMl : 0;
  const currentCaffeine = isNum(day && day.caffeine) ? day.caffeine : 0;
  const limit = f === 'glasses'
    ? Math.max(0, Math.floor((NUM_LIMITS.waterMl[1] - currentWater) / DB.settings.glassMl))
    : Math.max(0, NUM_LIMITS.caffeine[1] - currentCaffeine);
  const next = Math.max(0, Math.min(limit, CI[f] + delta));
  if (delta > 0 && next === CI[f]) return toast(tr(f === 'glasses' ? 'Invoerlimiet bereikt: maximaal 30 l water per dag.' : 'Invoerlimiet bereikt: maximaal 100 cafeïneporties per dag.'));
  CI[f] = next; rerenderCI();
};
ACT.ciDelItem = el => { const s = el.dataset.s; CI.items[s].splice(Number(el.dataset.i), 1); rerenderCI(); };
ACT.ciAdd = el => { const s = el.dataset.s; openPicker(items => { CI.items[s] = (CI.items[s] || []).concat(items); CI.ans[s] = undefined; rerenderCI(); }); };

ACT.ciSave = () => {
  for (const [field, limit] of [['moodNote', 1000], ['alcoholNote', 200], ['notes', 4000]]) {
    const value = CI.f[field];
    if (typeof value === 'string' && value.length > limit) {
      toast(trf('Tekst mag maximaal {count} tekens bevatten.', { count: limit }));
      const input = document.querySelector('[data-ci="' + field + '"]'); if (input) input.focus();
      return;
    }
  }
  for (const f of ['weight', 'sleepH', 'waterL', 'steps', 'caffeine', 'alcohol', 'softDrinkServings', 'sweetsServings']) {
    const v = CI.f[f];
    if (typeof v === 'number') {
      const err = numericError(f, v, DB);
      if (err) { toast(err); const input = document.querySelector('[data-ci="' + f + '"]'); if (input) input.focus(); return; }
    }
  }
  if (CI.kind !== 'dag') {
    const existing = getDay(CI.k) || {};
    if (CI.glasses && (isNum(existing.waterMl) ? existing.waterMl : 0) + CI.glasses * DB.settings.glassMl > NUM_LIMITS.waterMl[1]) return toast(tr('Invoerlimiet bereikt: maximaal 30 l water per dag.'));
    if (CI.shots && (isNum(existing.caffeine) ? existing.caffeine : 0) + CI.shots > NUM_LIMITS.caffeine[1]) return toast(tr('Invoerlimiet bereikt: maximaal 100 cafeïneporties per dag.'));
  }
  const errs = [];
  document.querySelectorAll('[data-req]').forEach(n => n.classList.remove('bad'));
  document.querySelectorAll('[data-req]').forEach(n => {
    const req = n.dataset.req;
    let ok;
    if (req.startsWith('slot:')) { const s = req.slice(5); ok = (CI.items[s] || []).length || CI.ans[s]; }
    else ok = CI.f[req] !== undefined && CI.f[req] !== '' && !(typeof CI.f[req] === 'number' && isNaN(CI.f[req]));
    if (!ok) { n.classList.add('bad'); errs.push(n); }
  });
  if (errs.length) {
    const e = $('#cierr'); e.hidden = false; e.textContent = trf('Nog {count} verplichte vragen open. Vul ze in of kies “onbekend” / “weet ik niet”.', { count: errs.length });
    errs[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  const d = getDay(CI.k, true);
  const f = CI.f;
  if (CI.kind === 'ontbijt') d.weight = f.weight === '?' ? '?' : f.weight;
  for (const [slot, items] of Object.entries(CI.items)) {
    const t = f['time_' + slot] || defaultTime(slot) || '';
    for (const it of items) { it.slot = slot; it.time = t; d.meals.push(it); if (it.prepId) usePortion(it.prepId, prepStockUse(it)); }
  }
  for (const [slot, a] of Object.entries(CI.ans)) {
    if (!a || (CI.items[slot] || []).length) continue;
    d.meals.push(a === 'niets' ? { id: uid(), slot, nothing: true } : { id: uid(), slot, desc: 'onbekend (niet meer geweten)', kcal: null });
  }
  if (CI.kind === 'dag') {
    const numericFields = new Set(['sleepH', 'energy', 'mood', 'stress', 'steps', 'softDrinkServings', 'sweetsServings', 'alcohol', 'caffeine']);
    for (const x of ['sleepH', 'sleepQ', 'cpap', 'energy', 'mood', 'stress', 'moodNote', 'steps', 'vape', 'nicotineForms', 'softDrinkServings', 'sweetsServings', 'alcohol', 'alcoholNote', 'notes', 'caffeine']) if (f[x] !== undefined) d[x] = (x === 'nicotineForms' || numericFields.has(x)) && f[x] === '?' ? null : f[x];
    if (f.waterL !== undefined) d.waterMl = f.waterL === '?' ? null : Math.round(f.waterL * 1000);
  } else {
    if (CI.glasses) d.waterMl = (isNum(d.waterMl) ? d.waterMl : 0) + CI.glasses * DB.settings.glassMl;
    if (CI.shots) d.caffeine = (isNum(d.caffeine) ? d.caffeine : 0) + CI.shots;
  }
  if (CI.hunger) { d.hunger = d.hunger || {}; for (const [s, v] of Object.entries(CI.hunger)) if (isNum(v)) d.hunger[s] = v; }
  if (CI.rid !== 'vrij') d.done[CI.rid] = true;
  if (!save()) return;
  const kc = dayNutr(d, 'kcal');
  toast(kc ? trf('Bewaard. Vandaag {sign}{kcal} kcal (ruwe schatting).', { sign: kc.lb ? '≥ ' : '≈ ', kcal: fmtNum(kc.v) }) : tr('Bewaard.'));
  clearCheckinDraft(CI.rid, CI.k);
  CI = null;
  go('#/');
};

/* ================= itemkiezer (sheet) ================= */
let PICK_TAB = 'prep';
let PICK_WASTE = false;
/* Het "bord": alles wat je in één keer at (bv. boterham + surimi + kaas + soep, of mealprep + saus).
   Elk onderdeel wordt een eigen regel in het dagboek, maar je voegt ze samen toe. */
let PICK_BASKET = [];
let PICK_OPTS = {};
let PICK_SLOT = null;
let PICK_FREE = {};
function captureFreeDraft() { for (const id of ['vdesc','vkcal','vprot','vcarbs','vfat','vfib','vfl','vwater']) { const el = document.getElementById(id); if (el) PICK_FREE[id] = el.value; } }
function restoreFreeDraft() { for (const [id, value] of Object.entries(PICK_FREE)) { const el = document.getElementById(id); if (el) el.value = value; } }
function openPicker(cb, opts) {
  PICK_CB = cb; PICK_OPTS = opts || {}; PICK_BASKET = []; PICK_FREE = {}; PICK_SLOT = PICK_OPTS.chooseSlot ? slotForNow() : null; PICK_WASTE = false;
  renderPicker(); $('#sheet').hidden = false; document.body.classList.add('noscroll');
}
function pickAdd(it) {
  if (PICK_BASKET.length >= 30) return toast(tr('Maximaal 30 onderdelen per keer.'));
  PICK_BASKET.push(it); PICK_WASTE = false;
  const q = $('#libq') ? $('#libq').value : '';
  renderPicker(trf('Op je bord: {item}. Voeg nog iets toe of tik op Klaar.', { item: it.desc }));
  if (q && $('#libq')) { $('#libq').value = q; $('#libres').innerHTML = libResults(q); }
}
function basketHtml() {
  const B = PICK_BASKET;
  let h = '<div class="basket">';
  if (B.length) {
    const tot = k => B.reduce((a, it) => a + (isNum(it[k]) ? it[k] : 0), 0);
    const unknown = B.some(it => !isNum(it.kcal));
    const fl = tot('fluidMl');
    h += '<div class="basket-h"><b>' + tr('Op je bord') + ' (' + B.length + ')</b><span>' + (unknown ? '≥ ' : '≈ ') + fmtNum(tot('kcal')) + ' kcal · ' + fmtNum(tot('protein')) + ' g ' + tr('eiwit') + (fl ? ' · 💧 ' + fmtNum(fl) + ' ml' : '') + '</span></div>';
    h += '<div class="items">' + B.map((it, i) => '<div class="it"><div><b>' + esc(it.desc) + '</b><small>' + nutrLine(it) + '</small></div>' +
      '<label class="bfl" title="' + esc(tr('Hoeveel hiervan telt als water (bv. soep)?')) + '">💧<input type="number" inputmode="numeric" min="0" max="10000" step="10" placeholder="0" value="' + (isNum(it.fluidMl) && it.fluidMl > 0 ? it.fluidMl : '') + '" data-chg="pickFluid" data-i="' + i + '" aria-label="' + esc(tr('ml vocht')) + '">ml</label>' +
      '<button class="iconbtn sm" data-act="pickDel" data-i="' + i + '" aria-label="' + tr('Verwijder') + '">✕</button></div>').join('') + '</div>';
    if (!fl) h += '<p class="muted small">' + tr('💧 = hoeveel ml als water telt, bv. de bouillon of het water van je soep.') + '</p>';
  }
  const btn = '<button class="btn" data-act="pickDone">' + (B.length ? trf('Klaar · {count} toevoegen', { count: B.length }) : tr('Toevoegen')) + '</button>';
  if (PICK_OPTS.chooseSlot) h += '<div class="basket-row"><label class="fld basket-slot"><span>' + tr('Moment') + '</span><select data-chg="pickSlot">' + SLOT_ORDER.map(s => '<option value="' + s + '"' + (PICK_SLOT === s ? ' selected' : '') + '>' + tr(SLOTS[s]) + (['tussen1', 'tussen2', 'na'].includes(s) ? ' · ' + tr('snack') : '') + '</option>').join('') + '</select></label>' + btn + '</div>';
  else h += btn;
  return h + '</div>';
}
ACT.pickDel = el => { PICK_BASKET.splice(Number(el.dataset.i), 1); renderPicker(); };
ACT.pickFluid = el => {
  const it = PICK_BASKET[Number(el.dataset.i)]; if (!it) return;
  const v = el.value === '' ? null : Math.round(Number(el.value.replace(',', '.')));
  if (v !== null && !(v >= 0 && v <= 10000)) { toast(tr('Vocht: tussen 0 en 10000 ml.')); el.value = it.fluidMl || ''; return; }
  if (v) it.fluidMl = v; else delete it.fluidMl;
  renderPicker();
};
ACT.pickSlot = el => { PICK_SLOT = el.value; };
ACT.pickDone = () => {
  // Ingevuld maar nog niet op het bord gezet (vrije invoer of water)? Neem het automatisch mee.
  if ($('#vdesc') && $('#vdesc').value.trim()) { if (!freeItemFromForm(true)) return; }
  const wv = $('#vwater') ? Math.round(Number(($('#vwater').value || '').replace(',', '.'))) : 0;
  if (wv > 0) { if (wv > 10000) return toast(tr('Vul in hoeveel ml (1 tot 10000).')); PICK_BASKET.push({ id: uid(), src: 'vocht', desc: trf('Water in gerecht ({ml} ml)', { ml: fmtNum(wv) }), kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, fluidMl: wv }); }
  if (!PICK_BASKET.length) return toast(tr('Kies eerst wat je at, of vul bij Vrij in wat je at.'));
  const items = PICK_BASKET, slot = PICK_SLOT, cb = PICK_CB;
  for (const item of items.filter(x => x.src === 'vrij')) rememberFreeMeal(item);
  PICK_FREE = {}; PICK_BASKET = []; closeSheet(); cb && cb(items, slot);
};
ACT.pickWater = () => {
  const v = Math.round(Number(($('#vwater').value || '').replace(',', '.')));
  if (!(v > 0 && v <= 10000)) { toast(tr('Vul in hoeveel ml (1 tot 10000).')); $('#vwater').focus(); return; }
  pickAdd({ id: uid(), src: 'vocht', desc: trf('Water in gerecht ({ml} ml)', { ml: fmtNum(v) }), kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, fluidMl: v });
};
/* Na het eten nog iets bij een maaltijd zetten (bv. kaas of saus op je mealprep). */
ACT.mealExtra = el => {
  const k = el.dataset.k, m = getDay(k).meals.find(x => x.id === el.dataset.id); if (!m) return;
  openPicker(items => { const d = getDay(k, true); items.forEach(it => { it.slot = m.slot; it.time = m.time || ''; d.meals.push(it); if (it.prepId) usePortion(it.prepId, prepStockUse(it)); }); if (!save()) return; toast(tr('Toegevoegd')); render(); });
};
function closeSheet() { $('#sheet').hidden = true; document.body.classList.remove('noscroll'); stopScan(); }
ACT.closeSheet = () => { captureFreeDraft(); if ((PICK_BASKET.length || PICK_FREE.vdesc) || ($('#actmin') && ACT_DRAFT) || $('#em_desc')) { if (!confirm(tr('Je hebt een invoer openstaan. Sluiten zonder bewaren?'))) return; } closeSheet(); };
function renderPicker(msg) {
  let h = '<div class="sheet-h"><h2>' + tr('Eten toevoegen') + '</h2><button class="iconbtn" data-act="closeSheet" aria-label="' + tr('Sluiten') + '">✕</button></div>';
  h += '<div class="seg">' + [['vaak', 'Vaak'], ['prep', 'Mealprep'], ['lib', 'Los product'], ['vrij', 'Losse maaltijd']].map(([k, l]) => '<button class="' + (PICK_TAB === k ? 'on' : '') + '" data-act="pickTab" data-t="' + k + '">' + tr(l) + '</button>').join('') + '</div>';
  const help = { vaak: 'Kies iets dat je eerder hebt genoteerd.', prep: 'Kies een bereide mealprep; porties en voorraad worden bijgehouden.', lib: 'Kies één product en vul de gegeten hoeveelheid in. Bewaar ingrediënten hier om ze later snel terug te vinden.', vrij: 'Noteer een losse maaltijd of gerecht. Voedingswaarden zijn optioneel; onbekend blijft onbekend.' };
  h += '<p class="muted small picker-help">' + tr(help[PICK_TAB]) + '</p>';
  if (msg) h += '<p class="note">' + esc(msg) + '</p>';
  if (PICK_TAB === 'vaak') {
    h += favResults();
  } else if (PICK_TAB === 'prep') {
    const preps = DB.preps.slice().sort((a, b) => (b.left > 0) - (a.left > 0) || (b.date || '').localeCompare(a.date || ''));
    if (!preps.length) h += '<p class="muted">' + tr('Nog geen mealpreps. Maak er een in het tabblad Mealprep.') + '</p>';
    else h += '<label class="toggle"><input type="checkbox" data-chg="pickWaste"' + (PICK_WASTE ? ' checked' : '') + '> ' + tr('Rest van de portie weggegooid') + '</label>' + (PICK_WASTE ? '<p class="muted small">' + tr('Kies hoeveel je at. De hele portie gaat van je voorraad, alleen wat je at telt mee in je dagboek.') + '</p>' : '');
    h += preps.map(p => {
      const { per } = prepTotals(p);
      return '<div class="pick"><div><b>' + esc(p.name) + '</b><small>≈ ' + fmtNum(per.kcal) + ' kcal · ' + fmtNum(per.protein) + ' g ' + tr('eiwit per portie') + ' · ' + (isNum(p.left) ? fmtNum(p.left, p.left % 1 ? 2 : 0) + ' ' + tr('over') : '') + '</small></div><div class="chips">' +
        [[1, '1'], [0.75, '¾'], [2 / 3, '⅔'], [0.5, '½'], [1 / 3, '⅓'], [0.25, '¼']].map(([v, l]) => '<button class="chip" data-act="pickPrep" data-id="' + p.id + '" data-p="' + v + '">' + l + '</button>').join('') + '</div></div>';
    }).join('');
  } else if (PICK_TAB === 'lib') {
    h += '<input type="search" id="libq" placeholder="' + tr('Zoek in je bibliotheek') + '">';
    h += '<div class="chips"><button class="chip" data-act="scanFood">' + tr('Scan barcode') + '</button><label class="chip">' + tr('Foto etiket') + '<input type="file" accept="image/*" hidden data-chg="pickPhoto"></label><button class="chip add" data-act="pickNewFood">+ ' + tr('nieuw product') + '</button></div>';
    h += '<div id="libres">' + libResults('') + '</div>';
  } else {
    h += '<label class="fld"><span>' + tr('Wat?') + '</span><input id="vdesc" type="text" maxlength="2000" placeholder="' + tr('bv. croissant, mixgrill met frieten') + '"></label>' +
      '<div class="grid3"><label class="fld"><span>kcal</span><input id="vkcal" type="number" inputmode="decimal"></label><label class="fld"><span>' + tr('eiwit g') + '</span><input id="vprot" type="number" inputmode="decimal"></label><label class="fld"><span>' + tr('koolhydraten g') + '</span><input id="vcarbs" type="number" inputmode="decimal"></label><label class="fld"><span>' + tr('vet g') + '</span><input id="vfat" type="number" inputmode="decimal"></label><label class="fld"><span>' + tr('vezels g') + '</span><input id="vfib" type="number" inputmode="decimal"></label></div>' +
      '<p class="muted small">' + tr('Weet je de kcal niet? Laat leeg; dan telt de dag als ondergrens (≥).') + '</p>' +
      '<label class="fld"><span>💧 ' + tr('Waarvan vocht (ml, optioneel)') + '</span><input id="vfl" type="number" inputmode="numeric" placeholder="' + tr('bv. 330 bij een kom soep') + '"></label>' +
      '<button class="btn ghost" data-act="pickFree">+ ' + tr('Op je bord') + '</button>' +
      '<div class="card water-in-dish"><h3>💧 ' + tr('Water in een gerecht') + '</h3><p class="muted small">' + tr('Soep, thee, bouillon: het water telt mee bij je water van vandaag, zonder kcal.') + '</p><div class="inrow"><input id="vwater" type="number" inputmode="numeric" placeholder="330"><span>ml</span><button class="btn ghost" data-act="pickWater">+ ' + tr('Op je bord') + '</button></div></div>';
  }
  h += basketHtml();
  $('#sheet .sheet-in').innerHTML = h;
  if (PICK_TAB === 'vrij') restoreFreeDraft();
}
function libResults(q) {
  const list = libSearch(q, 40);
  if (!list.length) return '<p class="muted">' + tr('Niets gevonden. Scan de barcode, neem een foto van het etiket of maak een nieuw product.') + '</p>';
  return list.map(f => '<div class="pick"><div><b>' + esc(f.name) + (f.brand ? ' <span class="muted">· ' + esc(f.brand) + '</span>' : '') + '</b><small>' + fmtNum(f.per.kcal) + ' kcal · ' + fmtNum(f.per.protein, 1) + ' g ' + tr('eiwit per 100 g') + '</small></div>' + amountRow(f, 'p') + '<button class="btn" data-act="pickFood" data-id="' + f.id + '">' + tr('Toevoegen') + '</button></div>').join('');
}
ACT.libSearch = el => { $('#libres').innerHTML = libResults(el.value); };
document.addEventListener('keyup', e => { if (e.target.id === 'libq') $('#libres').innerHTML = libResults(e.target.value); });
ACT.pickTab = el => { captureFreeDraft(); PICK_TAB = el.dataset.t; renderPicker(); };
ACT.pickWaste = el => { PICK_WASTE = el.checked; renderPicker(); };
ACT.pickPrep = el => { const p = prepById(el.dataset.id); const it = itemFromPrep(p, Number(el.dataset.p)); if (PICK_WASTE) setMealWaste(it, true); pickAdd(it); };
ACT.pickFood = el => {
  const f = DB.foods.find(x => x.id === el.dataset.id); const a = readAmount(f, 'p');
  if (!a) return toast(tr('Vul een hoeveelheid in.'));
  f.used = (f.used || 0) + 1; save();
  const it = itemFromFood(f, a.g); if (a.label) it.desc = f.name + ' (' + a.label + ', ' + fmtNum(a.g, a.g % 1 ? 1 : 0) + ' g)';
  pickAdd(it);
};
ACT.pickFree = () => freeItemFromForm(false);
/* Leest het Vrij-formulier. silent = rechtstreeks in het bord zonder het venster opnieuw te tekenen. */
function freeItemFromForm(silent) {
  const desc = $('#vdesc').value.trim(); if (!desc) { toast(tr('Wat at je?')); return null; }
  const num = id => { const v = $(id).value.replace(',', '.'); return v === '' ? null : Number(v); };
  for (const [id, key] of [['#vkcal', 'kcal'], ['#vprot', 'protein'], ['#vcarbs', 'carbs'], ['#vfat', 'fat'], ['#vfib', 'fiber']]) {
    const err = numericError(key, num(id), DB);
    if (err) { toast(err); $(id).focus(); return null; }
  }
  const fl = num('#vfl');
  if (fl !== null && !(fl >= 0 && fl <= 10000)) { toast(tr('Vocht: tussen 0 en 10000 ml.')); $('#vfl').focus(); return null; }
  const it = { id: uid(), src: 'vrij', desc, kcal: num('#vkcal'), protein: num('#vprot'), carbs: num('#vcarbs'), fat: num('#vfat'), fiber: num('#vfib') };
  if (fl) it.fluidMl = Math.round(fl);
  PICK_FREE = {}; if (silent) PICK_BASKET.push(it); else pickAdd(it);
  return it;
};

/* ---------- barcode scannen (Open Food Facts, online) ---------- */
let SCAN = null;
/* Barcode scannen: ingebouwde BarcodeDetector (Android/Chrome) of ZXing als reserve (iPhone/Safari). */
let ZX = null;
async function zxingReader() {
  if (ZX) return ZX;
  await loadScript('ocr/zxing.min.js');
  const hints = new Map();
  hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13, ZXing.BarcodeFormat.EAN_8, ZXing.BarcodeFormat.UPC_A, ZXing.BarcodeFormat.UPC_E]);
  hints.set(ZXing.DecodeHintType.TRY_HARDER, true);
  const r = new ZXing.MultiFormatReader(); r.setHints(hints);
  ZX = r; return r;
}
async function scanBarcode(onCode) {
  let h = '<div class="sheet-h"><h2>' + tr('Barcode scannen') + '</h2><button class="iconbtn" data-act="closeSheet" aria-label="' + esc(tr('Sluiten')) + '">✕</button></div>';
  const native = 'BarcodeDetector' in window;
  const camera = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  h += camera ? '<div class="scanbox"><video id="scanv" playsinline muted autoplay></video><i class="scanline"></i></div><p class="muted small">' + tr('Richt de camera op de barcode en hou hem rustig, op ±15 cm.') + '</p>' : '<p class="note">' + tr('Je toestel geeft geen toegang tot de camera. Typ de barcode in.') + '</p>';
  h += '<div class="inrow"><input id="bcode" type="text" inputmode="numeric" placeholder="' + esc(tr('Of typ de cijfers onder de barcode')) + '"><button class="btn ghost" data-act="lookupCode">' + tr('Zoek') + '</button></div><div id="scanmsg"></div>';
  $('#sheet .sheet-in').innerHTML = h; $('#sheet').hidden = false;
  SCAN = { onCode };
  if (!camera) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
    if (!SCAN) { stream.getTracks().forEach(t => t.stop()); return; }
    SCAN.stream = stream;
    const v = $('#scanv'); v.srcObject = stream; await v.play();
    const found = code => { if (!SCAN || !SCAN.stream) return; $('#bcode').value = code; if (navigator.vibrate) navigator.vibrate(60); stopScan(true); SCAN.onCode(code); };
    if (native) {
      const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
      const loop = async () => {
        if (!SCAN || !SCAN.stream) return;
        try { const r = await det.detect(v); if (r.length) return found(r[0].rawValue); } catch (e) { }
        SCAN.t = setTimeout(loop, 250);
      };
      loop();
    } else {
      const reader = await zxingReader();
      const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true });
      const loop = () => {
        if (!SCAN || !SCAN.stream) return;
        if (v.videoWidth) {
          // middenstrook van het beeld: sneller en betrouwbaarder
          const w = v.videoWidth, hh = v.videoHeight, sh = Math.round(hh * 0.5);
          c.width = Math.min(w, 960); c.height = Math.round(sh * c.width / w);
          ctx.drawImage(v, 0, Math.round((hh - sh) / 2), w, sh, 0, 0, c.width, c.height);
          try {
            const bmp = new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(new ZXing.HTMLCanvasElementLuminanceSource(c)));
            const res = reader.decodeWithState(bmp);
            if (res) return found(res.getText());
          } catch (e) { /* niets gevonden in dit beeld */ }
          reader.reset && reader.reset();
        }
        SCAN.t = setTimeout(loop, 200);
      };
      loop();
    }
  } catch (e) { const m = $('#scanmsg'); if (m) { const denied = /NotAllowed|Permission/i.test(e.name + e.message); m.innerHTML = '<p class="note">' + tr(denied ? 'Cameratoegang is geblokkeerd. Geef de app toestemming in je browserinstellingen.' : 'De camera kon niet worden gestart. Je kunt de cijfers ook intypen.') + '</p>'; } }
}
function stopScan(keep) { if (SCAN && SCAN.stream) { SCAN.stream.getTracks().forEach(t => t.stop()); SCAN.stream = null; clearTimeout(SCAN.t); } if (!keep) SCAN = null; }
ACT.lookupCode = () => { const c = $('#bcode').value.trim(); if (!/^[0-9]{6,14}$/.test(c)) return toast(tr('Een barcode bestaat uit 6 tot 14 cijfers.')); stopScan(true); SCAN.onCode(c); };
function backToPicker(msg, food) {
  PICK_TAB = 'lib'; renderPicker(msg); $('#sheet').hidden = false;
  const q = $('#libq'); if (q && food) { q.value = food.name; $('#libres').innerHTML = libResults(food.name); }
}
ACT.scanFood = () => findByBarcode(food => { keepFood(food); backToPicker('Gevonden: ' + food.name + '. Kies de hoeveelheid.', food); },
  code => openFoodEditor({ id: uid(), name: '', brand: '', barcode: code, per: { kcal: null, protein: null, carbs: null, fat: null, fiber: null }, units: [], source: 'etiket' }, f => backToPicker('Bewaard: ' + f.name + '. Kies de hoeveelheid.', f)));
ACT.pickPhoto = el => { const f = el.files[0]; el.value = ''; if (f) openFoodEditor(null, food => backToPicker('Bewaard: ' + food.name + '. Kies de hoeveelheid.', food), f); };
ACT.pickNewFood = () => openFoodEditor(null, food => backToPicker('Bewaard: ' + food.name + '. Kies de hoeveelheid.', food));

/* ================= dagboek ================= */
function dayHasDiaryContent(d) {
  if (!d || typeof d !== 'object') return false;
  if ((d.meals || []).length || (d.activities || []).length || Object.values(d.done || {}).some(Boolean)) return true;
  if (d.supplementsLogged === true || Object.hasOwn(d, 'nicotineForms')) return true;
  const defaults = new Set(['meals', 'activities', 'done', 'supplements', 'supplementsLogged']);
  return Object.entries(d).some(([key, value]) => {
    if (defaults.has(key) || value === null || value === undefined || value === '' || value === false) return false;
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === 'object') return Object.keys(value).length > 0;
    return true;
  });
}
function renderDays() {
  const keys = Object.keys(DB.days).filter(k => dayHasDiaryContent(DB.days[k])).sort().reverse();
  let h = header('Dagboek', keys.length === 1 ? '1 dag geregistreerd' : keys.length + ' dagen geregistreerd');
  h += '<div class="inrow wrap"><button class="btn" data-act="newEntry">' + tr('+ Iets noteren') + '</button><div class="diary-date-control"><button class="btn ghost" data-act="chooseDiaryDate">' + tr('Andere dag') + '</button><input class="diary-date" type="date" id="pdate" aria-label="' + tr('Kies een dag') + '" value="' + (DIARY_DATE || '') + '" data-change="openDate"></div></div><p class="muted small">' + tr('Kies een datum om die dag aan te vullen. Je kunt een maaltijd of check-in ook achteraf invoeren.') + '</p>';
  const readiness = moodDiaryReadiness();
  if (DB.settings.moodInsights && readiness.ready) h += '<a class="card diary-wellbeing" href="#/stemming"><span class="pill">' + tr('Welzijn') + '</span><h3>' + tr('Persoonlijke vergelijkingen staan klaar') + '</h3><p class="small">' + tr('Bekijk stemming naast slaap, alcohol, nicotine en beweging. Jij kiest zelf of je die persoonlijke vergelijkingen inschakelt.') + '</p><span class="plan-go">' + tr('Stemming en gewoontes bekijken ›') + '</span></a>';
  else h += '<a class="card diary-wellbeing" href="#/dag/' + todayKey() + '"><span class="pill">' + tr('Dagboek') + '</span><h3>' + tr('Hoe is het met je, los van de cijfers?') + '</h3><p class="small">' + tr('Per dag kun je ook stemming, energie, stress, slaap, gewoontes en supplementen noteren. Je kunt stemmingsvergelijkingen zelf inschakelen bij Stemming en gewoontes. Vanaf 14 stemmingsdagen in de laatste 60 dagen toont de app alleen vergelijkingen met voldoende gegevens.') + '</p>' + (DB.settings.moodInsights ? '<p class="small muted">' + trf('{count} van de 14 stemmingsdagen bijgehouden.', { count: readiness.count }) + '</p>' : '') + '<span class="plan-go">' + tr('Dagboek van vandaag aanvullen ›') + '</span></a>';
  const dayRow = k => {
    const d = DB.days[k], kc = dayNutr(d, 'kcal');
    const wellbeing = [isValidDailyRating(d.mood) ? tr('Stemming') + ' ' + d.mood + '/10' : '', isValidDailyRating(d.energy) ? tr('Energie') + ' ' + d.energy + '/10' : '', isValidDailyRating(d.stress) ? tr('Stress / spanning') + ' ' + d.stress + '/10' : ''].filter(Boolean);
    const nicotine = Array.isArray(d.nicotineForms) ? (d.nicotineForms.length ? d.nicotineForms.map(v => tr(NICOTINE_LABELS[v] || String(v))) : [tr('Geen nicotine')]) : d.nicotineForms === null ? tr('Nicotine') + ': ' + tr('onbekend') : d.vape === 'niet' ? tr('Geen nicotine') : Object.hasOwn({ 'paar keer': 1, 'om de 3 u': 1, 'om de 2 u': 1, 'elk uur': 1 }, d.vape) ? tr('Vape') : '';
    const supplements = d.supplementsLogged === true
      ? (Array.isArray(d.supplements) && d.supplements.length
        ? tr('Supplementen') + ': ' + d.supplements.slice(0, 2).map(s => String(s && s.name || '')).filter(Boolean).join(', ') + (d.supplements.length > 2 ? ' +' + (d.supplements.length - 2) : '')
        : tr('Vandaag geen supplementen'))
      : '';
    const context = [isNum(d.sleepH) ? d.sleepH + ' ' + tr('u slaap') : '', isNum(d.steps) ? fmtNum(d.steps) + ' ' + tr('stappen') : '', isNum(d.weight) ? d.weight + ' kg' : '', isNum(d.alcohol) ? d.alcohol + ' ' + tr('glazen alcohol') : '', isNum(d.caffeine) ? trf('{count} koffieporties', { count: fmtNum(d.caffeine) }) : '', isNum(d.softDrinkServings) ? trf('{count} frisdrankporties', { count: fmtNum(d.softDrinkServings) }) : '', isNum(d.sweetsServings) ? trf('{count} porties zoetigheid', { count: fmtNum(d.sweetsServings) }) : '', nicotine, supplements].flat().filter(Boolean);
    const summaryChips = values => values.map(value => '<span class="diary-stat">' + esc(String(value)) + '</span>').join('');
    return '<a class="diary-day" href="#/dag/' + k + '"><div class="diary-day-head"><strong>' + fmtDay(k, true) + '</strong><span class="diary-day-kcal">' + (kc ? (kc.lb ? '≥ ' : '≈ ') + fmtNum(kc.v) + ' kcal' : tr('geen dagtotaal')) + '</span></div>' +
      '<div class="diary-day-section"><span class="diary-day-label">' + tr('Welzijn') + '</span><span class="diary-day-value ' + (wellbeing.length ? '' : 'muted') + '">' + (wellbeing.length ? '<span class="diary-day-values">' + summaryChips(wellbeing) + '</span>' : tr('Nog geen welzijnsgegevens')) + '</span></div>' +
      '<div class="diary-day-section"><span class="diary-day-label">' + tr('Gewoontes & lichaam') + '</span><span class="diary-day-value ' + (context.length ? '' : 'muted') + '">' + (context.length ? '<span class="diary-day-values">' + summaryChips(context) + '</span>' : tr('Nog geen slaap- of beweeggegevens')) + '</span></div>' +
      '<span class="diary-day-link">' + tr('Dag bekijken ›') + '</span></a>';
  };
  const recent = keys.slice(0, 7), older = keys.slice(7);
  h += recent.length ? '<div class="diary-days">' + recent.map(dayRow).join('') + '</div>' : '<div class="card muted">' + tr('Je hebt nog geen dagen genoteerd. Begin met één maaltijd, stemming of slaapmoment; je hoeft niet alles in te vullen.') + '</div>';
  // Eerdere dagen pas opbouwen bij openklappen en per 60: met drie jaar dagboek kostte dit scherm anders ~0,6 s op een gsm.
  DIARY_OLDER = { keys: older, shown: 0, row: dayRow };
  if (older.length) h += '<details class="card diary-older" id="diaryOlder"><summary>' + tr('Eerdere dagen') + ' <span class="muted">(' + older.length + ')</span></summary><div class="diary-days diary-days-older"></div><button class="btn ghost" data-act="diaryMore" hidden></button></details>';
  view().innerHTML = h;
}
let DIARY_OLDER = { keys: [], shown: 0, row: null };
const DIARY_PAGE = 60;
function diaryShowMore() {
  const box = document.querySelector('#diaryOlder .diary-days-older'), more = document.querySelector('#diaryOlder [data-act="diaryMore"]');
  if (!box || !DIARY_OLDER.row) return;
  const next = DIARY_OLDER.keys.slice(DIARY_OLDER.shown, DIARY_OLDER.shown + DIARY_PAGE);
  box.insertAdjacentHTML('beforeend', next.map(DIARY_OLDER.row).join(''));
  DIARY_OLDER.shown += next.length;
  const left = DIARY_OLDER.keys.length - DIARY_OLDER.shown;
  more.hidden = left <= 0;
  more.textContent = trf('Toon {count} oudere dagen', { count: Math.min(left, DIARY_PAGE) });
}
ACT.diaryMore = () => diaryShowMore();
document.addEventListener('toggle', e => { if (e.target.id === 'diaryOlder' && e.target.open && !DIARY_OLDER.shown) diaryShowMore(); }, true);
let DIARY_DATE = '';
ACT.newEntry = () => { const k = ($('#pdate') && $('#pdate').value) || DIARY_DATE || todayKey(); go('#/dag/' + k); };
ACT.chooseDiaryDate = () => {
  const input = $('#pdate'); if (!input) return;
  try { if (typeof input.showPicker === 'function') input.showPicker(); else { input.focus(); input.click(); } }
  catch (_) { input.focus(); input.click(); }
};
ACT.openDate = el => { DIARY_DATE = el.value || ''; };
ACT.dayDate = el => { if (/^\d{4}-\d{2}-\d{2}$/.test(el.value)) go('#/dag/' + el.value); };

function renderDay(k) {
  const d = getDay(k) || {};
  const hasWellbeing = ['mood','energy','stress'].some(n => isValidDailyRating(d[n])) || !!d.moodNote;
  const hasNumbers = ['weight','sleepH','steps','waterMl','caffeine','alcohol','softDrinkServings','sweetsServings','cpap','vape','notes'].some(n => d[n] !== undefined && d[n] !== null && d[n] !== '') || d.nicotineForms !== undefined;
  let h = header(fmtDay(k, true), 'Alles van deze dag', true);
  h += '<div class="diary-day-nav"><a class="chip" href="#/dag/' + addDays(k, -1) + '" aria-label="' + esc(tr('Vorige dag')) + '">‹</a><input type="date" value="' + esc(k) + '" data-change="dayDate" aria-label="' + esc(tr('Kies een dag')) + '"><a class="chip" href="#/dag/' + addDays(k, 1) + '" aria-label="' + esc(tr('Volgende dag')) + '">›</a></div>';
  h += mealsList(d, k, true);
  h += '<div class="day-add"><b>' + tr('Eten toevoegen') + '</b><div class="chips">' + SLOT_ORDER.map(s => '<button class="chip add" data-act="dayAdd" data-k="' + k + '" data-s="' + s + '">+ ' + tr(SLOTS[s]).toLowerCase() + '</button>').join('') + '</div></div>';
  const dayTextLimits = { moodNote: 1000, cpap: 100, notes: 4000 };
  const f = (n, l, u, step) => '<label class="fld"><span>' + l + '</span><div class="inrow">' + (step === 'textarea' ? '<textarea rows="3" maxlength="' + dayTextLimits[n] + '" data-dk="' + n + '">' + (d[n] === undefined || d[n] === null ? '' : esc(d[n])) + '</textarea>' : '<input type="' + (step === 'text' ? 'text' : 'number') + '"' + (step === 'text' ? ' maxlength="' + (dayTextLimits[n] || 200) + '"' : ' inputmode="decimal" step="' + (step || 'any') + '"') + ' data-dk="' + n + '" value="' + (d[n] === undefined || d[n] === null ? '' : esc(n === 'waterMl' && isNum(d[n]) ? d[n] / 1000 : d[n])) + '">') + (u ? '<em>' + u + '</em>' : '') + '</div></label>';
  h += '<div class="card"><h3>' + tr('Beweging') + '</h3>' + activitiesHtml(d, k, true) + '<button class="chip add" data-act="dayAct" data-k="' + k + '">' + tr('+ activiteit') + '</button></div>';
  h += supplementDiary(d, k);
  h += '<details class="card diary-wellbeing diary-section"' + (hasWellbeing ? ' open' : '') + '><summary>' + tr('Welzijn') + '</summary><p class="muted small">' + tr('Optioneel: noteer hoe je je voelde. Je hoeft niet alles in te vullen.') + '</p><div class="grid2">' +
    f('mood', tr('Stemming'), '/10', '1') + f('energy', tr('Energie'), '/10', '1') + f('stress', tr('Stress / spanning'), '/10', '1') + '</div>' +
    f('moodNote', tr('Wat droeg bij aan hoe je je voelde? (optioneel)'), '', 'textarea') +
    '<p class="muted small">' + tr('Je stemming wordt niet automatisch met andere gegevens vergeleken. Dat kan je zelf apart inschakelen bij Stemming en gewoontes.') + '</p></details>' +
    '<details class="card diary-section"' + (hasNumbers ? ' open' : '') + '><summary>' + tr('Cijfers en gewoontes') + '</summary><p class="muted small">' + tr('Laat een veld leeg als je het niet weet. Slaap = de nacht ervóór.') + '</p><div class="grid2">' +
    f('weight', tr('Gewicht'), 'kg', '0.1') + f('sleepH', tr('Slaap'), 'u', '0.25') + f('steps', tr('Stappen'), '', '1') + f('waterMl', tr('Water'), 'l', '0.25') + '</div>' +
    dayExtraFields(d, k, f) + f('notes', tr('Notitie'), '', 'textarea') +
    (d.kcalOverride ? '<p class="muted small">' + tr('Kcal van deze dag komt uit een dagschatting') + ' (' + (d.kcalOverride.lb ? '≥ ' : '≈ ') + fmtNum(d.kcalOverride.v) + '). <button class="link" data-act="dropOverride" data-k="' + k + '">' + tr('Gebruik de maaltijden') + '</button></p>' : '') +
    '<button class="btn" data-act="saveDay" data-k="' + k + '">' + tr('Cijfers bewaren') + '</button></details>';
  if (d.done && Object.keys(d.done).length) h += '<p class="muted small">' + tr('Check-ins gedaan:') + ' ' + DB.reminders.filter(r => d.done[r.id]).map(r => reminderDisplayLabel(r.label)).join(', ') + '</p>';
  h += '<button class="link danger" data-act="delDay" data-k="' + k + '">' + tr('Hele dag verwijderen') + '</button>';
  view().innerHTML = h;
  restoreDayDraft(k);
}
/* Velden die je de laatste 30 dagen niet gebruikte (CPAP, nicotine, frisdrank…) staan achter "Meer velden".
   Zo ziet iemand die alleen eet en slaapt een kort formulier; wie ze wel bijhoudt, ziet ze gewoon open. */
const DAY_EXTRA = [
  ['caffeine', d => d.caffeine], ['alcohol', d => d.alcohol], ['nicotine', d => Object.hasOwn(d, 'nicotineForms') || d.vape ? true : undefined],
  ['softDrinkServings', d => d.softDrinkServings], ['sweetsServings', d => d.sweetsServings], ['cpap', d => d.cpap]
];
function dayFieldUsedRecently(get, k) {
  for (let i = 0; i <= 30; i++) { const d = DB.days[addDays(k, -i)]; const v = d && get(d); if (v !== undefined && v !== null && v !== '') return true; }
  return false;
}
function dayExtraFields(d, k, f) {
  const html = {
    caffeine: () => f('caffeine', tr('Cafeïne'), 'shots', '1'), alcohol: () => f('alcohol', tr('Alcohol'), 'glazen', '1'),
    nicotine: () => dayNicotineChoice(d, k), softDrinkServings: () => f('softDrinkServings', tr('Frisdrank (glazen of blikjes)'), tr('porties'), '0.5'),
    sweetsServings: () => f('sweetsServings', tr('Snoep of zoetigheden (porties)'), tr('porties'), '0.5'), cpap: () => f('cpap', 'CPAP', '', 'text')
  };
  const shown = DAY_EXTRA.filter(([, get]) => dayFieldUsedRecently(get, k)).map(([n]) => n);
  const hidden = DAY_EXTRA.map(([n]) => n).filter(n => !shown.includes(n));
  const label = { caffeine: tr('Cafeïne'), alcohol: tr('Alcohol'), nicotine: tr('Nicotine'), softDrinkServings: tr('Frisdrank'), sweetsServings: tr('Snoep'), cpap: 'CPAP' };
  let h = shown.length ? '<p class="muted small">' + tr('Geen gebruikt? Vul 0 in; leeg betekent onbekend.') + '</p>' + shown.map(n => html[n]()).join('') : '';
  if (hidden.length) h += '<details class="day-extra"><summary>' + trf('Meer velden: {list}', { list: hidden.map(n => label[n]).join(', ') }) + '</summary>' + (shown.length ? '' : '<p class="muted small">' + tr('Geen gebruikt? Vul 0 in; leeg betekent onbekend.') + '</p>') + hidden.map(n => html[n]()).join('') + '</details>';
  return h;
}
function supplementDiary(d, k) {
  const entries = Array.isArray(d.supplements) ? d.supplements : [];
  let h = '<details class="card diary-section"' + (d.supplementsLogged || entries.length ? ' open' : '') + '><summary>' + tr('Supplementen (optioneel)') + '</summary><p class="muted small">' + tr('Noteer alleen wat je al gebruikt, met de dosis zoals op het etiket. Dit logboek geeft geen start-, stop- of doseeradvies en wordt niet naar AI verstuurd.') + ' ' + tr('Deze gegevens blijven op dit toestel; ze gaan mee in een back-up die je zelf maakt.') + '</p>';
  if (d.supplementsLogged) {
    h += entries.length ? '<ul class="supplement-list">' + entries.map((s, i) => '<li><span><b>' + esc(s.name) + '</b>' + (s.dose ? ' · ' + esc(s.dose) : '') + '</span><button class="link danger" data-act="supplementRemove" data-k="' + k + '" data-i="' + i + '" aria-label="' + esc(tr('Verwijderen')) + '">×</button></li>').join('') + '</ul>' : '<p class="muted">' + tr('Je hebt voor deze dag genoteerd dat je geen supplementen nam.') + '</p>';
  } else h += '<p class="muted">' + tr('Nog niet bijgehouden. Een lege dag is geen registratie van geen gebruik.') + '</p>';
  if (entries.length < 8) h += '<div class="grid2 supplement-fields"><label class="fld"><span>' + tr('Naam') + '</span><input type="text" maxlength="80" data-supp-name="' + k + '" placeholder="' + esc(tr('bv. vitamine D, zink')) + '"></label><label class="fld"><span>' + tr('Dosis (zoals op etiket)') + '</span><input type="text" maxlength="40" data-supp-dose="' + k + '" placeholder="' + esc(tr('bv. 25 µg, 1 tablet')) + '"></label></div><div class="inrow wrap"><button class="btn" data-act="supplementAdd" data-k="' + k + '">' + tr('Supplement toevoegen') + '</button>';
  if (!d.supplementsLogged && !entries.length) h += '<button class="btn ghost" data-act="supplementNone" data-k="' + k + '">' + tr('Vandaag geen supplementen') + '</button>';
  h += '</div>';
  if (d.supplementsLogged) h += '<button class="link" data-act="supplementClear" data-k="' + k + '">' + tr('Registratie wissen') + '</button>';
  return h + '</details>';
}
ACT.supplementAdd = el => {
  const k = el.dataset.k, nameInput = document.querySelector('[data-supp-name="' + k + '"]'), doseInput = document.querySelector('[data-supp-dose="' + k + '"]');
  const name = (nameInput && nameInput.value || '').trim().slice(0, 80), dose = (doseInput && doseInput.value || '').trim().slice(0, 40);
  if (!name) { toast(tr('Vul eerst de naam van het supplement in.')); if (nameInput) nameInput.focus(); return; }
  const d = getDay(k, true); d.supplements = Array.isArray(d.supplements) ? d.supplements.slice(0, 8) : [];
  if (d.supplements.length >= 8) return;
  d.supplements.push({ name, dose }); d.supplementsLogged = true; if (!save()) return; renderDay(k);
};
ACT.supplementRemove = el => { const d = getDay(el.dataset.k, true); d.supplements = Array.isArray(d.supplements) ? d.supplements : []; d.supplements.splice(Number(el.dataset.i), 1); if (!save()) return; renderDay(el.dataset.k); };
ACT.supplementNone = el => { const d = getDay(el.dataset.k, true); d.supplements = []; d.supplementsLogged = true; if (!save()) return; renderDay(el.dataset.k); };
ACT.supplementClear = el => { const d = getDay(el.dataset.k, true); delete d.supplements; delete d.supplementsLogged; if (!save()) return; renderDay(el.dataset.k); };
ACT.dayAdd = el => openPicker(items => { const d = getDay(el.dataset.k, true); items.forEach(it => { it.slot = el.dataset.s; it.time = ''; d.meals.push(it); if (it.prepId) usePortion(it.prepId, prepStockUse(it)); }); if (!save()) return; render(); });
ACT.saveDay = el => {
  const fields = [...document.querySelectorAll('[data-dk]')];
  for (const i of fields) {
    if (i.type !== 'number') {
      const limit = ({ moodNote: 1000, cpap: 100, notes: 4000 })[i.dataset.dk] || 200;
      if (i.value.length > limit) { toast(trf('Tekst mag maximaal {count} tekens bevatten.', { count: limit })); i.focus(); return; }
      continue;
    }
    let v = numericValue(i);
    if (i.dataset.dk === 'waterMl' && v !== null) v = Math.round(v * 1000);
    const err = numericError(i.dataset.dk, v, DB);
    if (err) { toast(err); i.focus(); return; }
  }
  const d = getDay(el.dataset.k, true);
  fields.forEach(i => {
    const n = i.dataset.dk; let v = i.value.trim();
    if (i.type === 'number') { v = v === '' ? null : Number(v.replace(',', '.')); if (n === 'waterMl' && isNum(v)) v = Math.round(v * 1000); }
    else if (v === '') v = null;
    d[n] = v;
  });
  if (!dayHasDiaryContent(d)) delete DB.days[el.dataset.k];
  if (!save()) return; clearDayDraft(el.dataset.k); toast(tr('Bewaard')); renderDay(el.dataset.k);
};
function dayNicotineChoice(d, k) {
  let selected = Array.isArray(d.nicotineForms) ? d.nicotineForms : [];
  const hasField = Object.hasOwn(d, 'nicotineForms');
  if (!hasField && Object.hasOwn({ 'niet': 0, 'paar keer': 1, 'om de 3 u': 2, 'om de 2 u': 3, 'elk uur': 4 }, d.vape)) selected = d.vape === 'niet' ? [] : ['vape'];
  const known = hasField || Object.hasOwn({ 'niet': 0, 'paar keer': 1, 'om de 3 u': 2, 'om de 2 u': 3, 'elk uur': 4 }, d.vape);
  return '<div class="fld"><span>' + tr('Nicotine gebruikt? Kies alle vormen die vandaag passen.') + '</span><div class="chips"><button class="chip ' + (known && Array.isArray(d.nicotineForms) && !selected.length || known && !hasField && d.vape === 'niet' ? 'on' : '') + '" data-act="dayNicotine" data-k="' + k + '" data-v="none">' + tr('Geen nicotine') + '</button>' + NICOTINE_FORMS.map(v => '<button class="chip ' + (selected.includes(v) ? 'on' : '') + '" data-act="dayNicotine" data-k="' + k + '" data-v="' + v + '">' + tr(NICOTINE_LABELS[v]) + '</button>').join('') + '<button class="chip ' + (d.nicotineForms === null ? 'on' : '') + '" data-act="dayNicotine" data-k="' + k + '" data-v="unknown">' + tr('onbekend') + '</button></div><small class="muted">' + tr('Je kunt meerdere vormen kiezen. Geen registratie blijft onbekend.') + '</small></div>';
}
ACT.dayNicotine = el => {
  const d = getDay(el.dataset.k, true), v = el.dataset.v;
  let existing = Array.isArray(d.nicotineForms) ? d.nicotineForms : [];
  if (!Object.hasOwn(d, 'nicotineForms') && Object.hasOwn({ 'niet': 0, 'paar keer': 1, 'om de 3 u': 2, 'om de 2 u': 3, 'elk uur': 4 }, d.vape) && d.vape !== 'niet') existing = ['vape'];
  if (v === 'unknown') d.nicotineForms = null;
  else if (v === 'none') d.nicotineForms = [];
  else {
    const forms = new Set(existing);
    if (forms.has(v)) forms.delete(v); else forms.add(v);
    d.nicotineForms = [...forms];
  }
  if (!save()) return; renderDay(el.dataset.k);
};
ACT.dropOverride = el => { delete getDay(el.dataset.k).kcalOverride; save(); render(); };
ACT.delMeal = el => { const d = getDay(el.dataset.k); const m = d.meals.find(x => x.id === el.dataset.id); if (!confirm(trf('Verwijderen: {item}?', { item: m.desc || tr('item') }))) return; if (m.prepId) usePortion(m.prepId, -prepStockUse(m)); d.meals = d.meals.filter(x => x !== m); save(); render(); };
ACT.delDay = el => { if (!confirm(trf('Hele dag {date} verwijderen?', { date: fmtDay(el.dataset.k) }))) return; delete DB.days[el.dataset.k]; clearDayDraft(el.dataset.k); save(); go('#/dagboek'); };
ACT.editMeal = el => {
  const d = getDay(el.dataset.k); const m = d.meals.find(x => x.id === el.dataset.id);
  $('#sheet .sheet-in').innerHTML = '<div class="sheet-h"><h2>' + tr('Wijzigen') + '</h2><button class="iconbtn" data-act="closeSheet" aria-label="' + esc(tr('Sluiten')) + '">✕</button></div>' +
    '<label class="fld"><span>' + tr('Omschrijving') + '</span><input id="em_desc" maxlength="2000" value="' + esc(m.desc || '') + '"></label>' +
    '<div class="grid2"><label class="fld"><span>' + tr('Tijd') + '</span><input id="em_time" type="time" value="' + esc(m.time || '') + '"></label><label class="fld"><span>' + tr('Moment') + '</span><select id="em_slot">' + SLOT_ORDER.map(s => '<option value="' + s + '"' + (m.slot === s ? ' selected' : '') + '>' + tr(SLOTS[s]) + '</option>').join('') + '</select></label></div>' +
    '<div class="grid5 meal-edit-macros">' + [['kcal', 'kcal'], ['protein', 'eiwit'], ['carbs', 'koolh.'], ['fat', 'vet'], ['fiber', 'vezels']].map(([key, label]) => '<label class="fld"><span>' + (key === 'kcal' ? 'kcal' : tr(label) + ' g') + '</span><input id="em_' + key + '" type="number" inputmode="decimal" min="0" step="0.1" value="' + (isNum(m[key]) ? m[key] : '') + '"></label>').join('') + '</div>' +
    '<label class="fld"><span>💧 ' + tr('Telt als water (ml)') + '</span><input id="em_fluid" type="number" inputmode="numeric" min="0" max="10000" step="10" value="' + (isNum(m.fluidMl) ? m.fluidMl : '') + '"></label>' +
    (m.prepId && isNum(m.portion) && m.portion < 1 ? '<label class="toggle"><input type="checkbox" id="em_waste"' + (m.wasted ? ' checked' : '') + '> ' + tr('Rest van de portie weggegooid') + '</label><p class="muted small">' + tr('Aangevinkt: de hele portie gaat van je mealprep-voorraad. Je dagboek telt alleen wat je at.') + '</p>' : '') +
    '<button class="btn" data-act="saveMeal" data-k="' + el.dataset.k + '" data-id="' + m.id + '">' + tr('Bewaren') + '</button>';
  $('#sheet').hidden = false;
};
ACT.saveMeal = el => {
  const m = getDay(el.dataset.k).meals.find(x => x.id === el.dataset.id);
  const num = id => { const v = $(id).value.replace(',', '.'); return v === '' ? null : Number(v); };
  for (const [id, key] of [['#em_kcal', 'kcal'], ['#em_protein', 'protein'], ['#em_carbs', 'carbs'], ['#em_fat', 'fat'], ['#em_fiber', 'fiber']]) {
    const err = numericError(key, num(id), DB);
    if (err) { toast(err); $(id).focus(); return; }
  }
  const fl = num('#em_fluid');
  if (fl !== null && !(fl >= 0 && fl <= 10000)) { toast(tr('Vocht: tussen 0 en 10000 ml.')); $('#em_fluid').focus(); return; }
  if (fl) m.fluidMl = Math.round(fl); else delete m.fluidMl;
  m.desc = $('#em_desc').value;
  const wasteBox = $('#em_waste');
  if (wasteBox && !!wasteBox.checked !== !!m.wasted) { const delta = setMealWaste(m, wasteBox.checked); if (delta) usePortion(m.prepId, delta); }
  m.time = $('#em_time').value; m.slot = $('#em_slot').value; m.nothing = false;
  m.kcal = num('#em_kcal'); m.protein = num('#em_protein'); m.carbs = num('#em_carbs'); m.fat = num('#em_fat'); m.fiber = num('#em_fiber'); delete m.lb;
  if (!save()) return;
  closeSheet(); render();
};

/* ================= mealprep ================= */
function renderPreps() {
  let h = header('Mealprep', 'Bereken je preps uit etiketten en hoeveelheden');
  h += '<div class="inrow wrap"><button class="btn" data-act="newPrep">+ ' + tr('Nieuwe mealprep') + '</button><a class="btn ghost" href="#/recepten">' + tr('Gedeelde recepten') + '</a><a class="btn ghost" href="#/lijst">' + tr('Boodschappenlijst') + '</a></div>';
  const list = DB.preps.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  h += list.map(p => {
    const { per } = prepTotals(p);
    return '<a class="card prepc' + (p.left > 0 ? '' : ' empty') + '" href="#/prep/' + p.id + '">' + (prepPhotoSrc(p) ? '<img class="prepthumb" src="' + esc(prepPhotoSrc(p)) + '" alt="" loading="lazy">' : '') + '<div class="pc-h"><b>' + esc(p.name) + '</b><span class="pill">' + (isNum(p.left) ? fmtNum(p.left, p.left % 1 ? 2 : 0) + ' / ' + p.portions + ' ' + tr('over') : p.portions + ' ' + tr('porties')) + '</span></div>' +
      '<div class="macro">' + ['kcal', 'protein', 'carbs', 'fat', 'fiber'].map(n => '<span><b>' + (prepKnows(p, n) ? fmtNum(per[n]) : '–') + '</b>' + (n === 'kcal' ? 'kcal' : 'g ' + tr(NUTR_LABEL[n])) + '</span>').join('') + '</div>' +
      '<small class="muted">' + tr('per portie') + ' · ' + tr('gemaakt') + ' ' + (p.date ? fmtDay(p.date) : '?') + (p.plan ? ' · ' + esc(p.plan) : '') + (p.feedback ? ' · ' + esc(feedbackSummary(p.feedback)) : '') + (isNum(p.wasted) && p.wasted > 0 ? ' · ' + trf('{count} weggegooid', { count: fmtNum(p.wasted, p.wasted % 1 ? 2 : 0) }) : '') + (p.sharedId ? ' · ' + tr('gedeeld') : '') + '</small></a>';
  }).join('');
  h += '<a class="card prepc" href="#/bieb"><div class="pc-h"><b>' + tr('Productenbibliotheek') + '</b><span class="pill">' + DB.foods.length + '</span></div><small class="muted">' + tr('Producten met etiketwaarden en eenheden. Scan, fotografeer of voeg toe, en hergebruik ze in elk recept.') + (cloudReady() && DB.settings.share !== false ? ' ' + tr('Gedeeld over je toestellen en met andere gebruikers.') : '') + '</small></a>';
  view().innerHTML = h;
}
ACT.newPrep = () => { PREP = { id: uid(), name: '', date: todayKey(), portions: 3, left: 3, plan: '', cooked: null, ingredients: [blankIng()] , isNew: true }; go('#/prep/nieuw'); };
function blankIng() { return { id: uid(), name: '', grams: null, mode: 'per100', per: { kcal: null, protein: null, carbs: null, fat: null, fiber: null } }; }
function renderPrep(id) {
  if (id !== 'nieuw' && (!PREP || PREP.id !== id)) { const p = prepById(id); if (!p) return go('#/preps'); PREP = JSON.parse(JSON.stringify(p)); }
  if (!PREP) return go('#/preps');
  const P = PREP;
  let h = header(P.isNew ? 'Nieuwe mealprep' : P.name, 'Vul per ingrediënt de hoeveelheid en het etiket in', true);
  h += '<div class="card"><label class="fld"><span>' + tr('Naam') + '</span><input maxlength="200" data-pp="name" value="' + esc(P.name) + '" placeholder="' + esc(tr('bv. Chili met bioburger en rijst')) + '"></label>' +
    '<div class="grid2"><label class="fld"><span>' + tr('Porties') + '</span><input type="number" inputmode="numeric" data-pp="portions" value="' + P.portions + '"></label><label class="fld"><span>' + tr('Nog over') + '</span><input type="number" inputmode="decimal" step="0.25" data-pp="left" value="' + (isNum(P.left) ? P.left : '') + '"></label></div><label class="fld"><span>' + tr('Gemaakt op') + '</span><input type="date" data-pp="date" value="' + esc(P.date || '') + '"></label>' +
    '<label class="fld"><span>' + tr('Planning (optioneel)') + '</span><input data-pp="plan" value="' + esc(P.plan || '') + '" placeholder="' + esc(tr('bv. lunch ma–wo')) + '"></label>' +
    '<label class="fld"><span>' + tr('Gewicht bereid, hele pot (optioneel)') + '</span><div class="inrow"><input type="number" inputmode="decimal" data-pp="cooked" value="' + (isNum(P.cooked) ? P.cooked : '') + '"><em>g</em></div></label></div>';
  if (!P.isNew) h += prepLeftoverHtml(P);
  h += prepExtrasHtml(P);
  h += '<h2 class="sec">' + tr('Ingrediënten') + '</h2>';
  h += P.ingredients.map((g, i) => '<div class="card ing" data-i="' + i + '">' +
    '<div class="inrow"><input class="grow" maxlength="200" data-pp="ing.' + i + '.name" value="' + esc(g.name) + '" placeholder="' + esc(tr('Ingrediënt')) + '" list="foodlist"><button class="iconbtn sm" data-act="delIng" data-i="' + i + '" aria-label="' + esc(tr('Verwijder')) + '">✕</button></div>' +
    '<div class="grid2"><label class="fld"><span>' + tr('Hoeveelheid (hele prep)') + '</span><div class="inrow"><input type="number" inputmode="decimal" data-pp="ing.' + i + '.grams" value="' + (isNum(g.grams) ? g.grams : '') + '"><em>g/ml</em></div></label>' +
    '<label class="fld"><span>' + tr('Waarden zijn') + '</span><select data-pp="ing.' + i + '.mode"><option value="per100"' + (g.mode !== 'totaal' ? ' selected' : '') + '>' + tr('per 100 g (etiket)') + '</option><option value="totaal"' + (g.mode === 'totaal' ? ' selected' : '') + '>' + tr('totaal voor deze hoeveelheid') + '</option></select></label></div>' +
    '<div class="grid5">' + NUTR.map(n => '<label class="fld"><span>' + tr(NUTR_LABEL[n]) + '</span><input type="number" inputmode="decimal" data-pp="ing.' + i + '.per.' + n + '" value="' + (isNum(g.per[n]) ? g.per[n] : '') + '"></label>').join('') + '</div>' +
    '<div class="chips"><button class="chip" data-act="ingLib" data-i="' + i + '">' + tr('Uit bibliotheek') + '</button><button class="chip" data-act="ingScan" data-i="' + i + '">' + tr('Scan barcode') + '</button><label class="chip">' + tr('Foto etiket') + '<input type="file" accept="image/*" hidden data-chg="ingOcr" data-i="' + i + '"></label></div>' + ingUnitChips(g, i) +
    '<small class="muted" id="ingsum_' + i + '">' + ingSummary(g) + '</small></div>').join('');
  h += '<datalist id="foodlist">' + DB.foods.map(f => '<option value="' + esc(f.name) + '">').join('') + '</datalist>';
  h += '<button class="btn ghost" data-act="addIng">+ ' + tr('ingrediënt') + '</button>';
  h += '<div class="card sticky" id="preptot">' + prepTotalsHtml() + '</div>';
  h += '<div class="inrow"><button class="btn big" data-act="savePrep">' + tr('Bewaar mealprep') + '</button>' + (P.isNew ? '' : '<button class="btn ghost" data-act="sharePrep">' + tr('Deel') + '</button>') + '</div>';
  if (!P.isNew) h += '<div class="inrow"><button class="link" data-act="dupPrep">' + tr('Opnieuw maken (kopie)') + '</button><button class="link danger" data-act="delPrep">' + tr('Verwijderen') + '</button></div>';
  view().innerHTML = h;
}
function prepLeftoverHtml(P) {
  const stored = prepById(P.id);
  const left = stored && isNum(stored.left) ? stored.left : null;
  const wasted = stored && isNum(stored.wasted) ? stored.wasted : 0;
  if (left === null || (left <= 0 && !wasted)) return '';
  let h = '<div class="card" id="prepwaste"><h3>' + tr('Restjes') + '</h3>';
  if (left > 0) {
    h += '<p class="small">' + trf('Nog {count} porties over. Iets weggegooid of niet meer goed?', { count: fmtNum(left, left % 1 ? 2 : 0) }) + '</p><div class="chips">' +
      (left > 1 ? '<button class="chip" data-act="wastePrep" data-n="1">' + tr('1 portie weggooien') + '</button>' : '') +
      (left > 0.5 ? '<button class="chip" data-act="wastePrep" data-n="0.5">' + tr('½ portie weggooien') + '</button>' : '') +
      '<button class="chip" data-act="wastePrep" data-n="all">' + trf('Alles weggooien ({count})', { count: fmtNum(left, left % 1 ? 2 : 0) }) + '</button></div>';
  }
  if (wasted) h += '<p class="muted small">' + trf('Weggegooid tot nu toe: {count}.', { count: fmtNum(wasted, wasted % 1 ? 2 : 0) }) + '</p>';
  return h + '</div>';
}
ACT.wastePrep = el => {
  const stored = prepById(PREP.id); if (!stored) return;
  const n = el.dataset.n === 'all' ? stored.left : Number(el.dataset.n);
  if (el.dataset.n === 'all' && !confirm(trf('Alle {count} overgebleven porties weggooien?', { count: fmtNum(stored.left, stored.left % 1 ? 2 : 0) }))) return;
  const done = wastePrepPortions(PREP.id, n);
  if (!done || !save()) return;
  PREP.left = stored.left; PREP.wasted = stored.wasted;
  toast(trf('Weggegooid: {count}. Nog {left} over.', { count: fmtNum(done, done % 1 ? 2 : 0), left: fmtNum(stored.left, stored.left % 1 ? 2 : 0) }));
  const y = scrollY; renderPrep(PREP.id); scrollTo(0, y);
};
function prepKnows(p, n) { return (p.ingredients || []).some(g => g.per && isNum(g.per[n])); }
function ingSummary(g) {
  const t = ingTotals(g);
  if (!isNum(t.kcal)) return tr('Nog geen kcal.');
  return isNum(t.protein)
    ? trf('Samen ≈ {kcal} kcal en {protein} g eiwit in de hele prep.', { kcal: fmtNum(t.kcal), protein: fmtNum(t.protein) })
    : trf('Samen ≈ {kcal} kcal in de hele prep.', { kcal: fmtNum(t.kcal) });
}
function prepTotalsHtml() {
  const { tot, per, missing } = prepTotals(PREP);
  const p = Math.max(1, Number(PREP.portions) || 1);
  let h = '<div class="pt-h"><b>' + tr('Per portie') + '</b><small>' + p + ' ' + tr('porties') + '</small></div><div class="macro big">' + NUTR.map(n => '<span><b>' + (prepKnows(PREP, n) ? fmtNum(per[n]) : '–') + '</b>' + (n === 'kcal' ? 'kcal' : 'g ' + tr(NUTR_LABEL[n])) + '</span>').join('') + '</div>';
  h += '<small class="muted">' + trf('Hele prep ≈ {kcal} kcal, {protein} g eiwit.', { kcal: fmtNum(tot.kcal), protein: fmtNum(tot.protein) });
  if (isNum(PREP.cooked)) h += ' ' + trf('≈ {grams} g bereid per portie.', { grams: fmtNum(PREP.cooked / p) });
  const miss = NUTR.filter(n => missing[n]).map(n => tr(NUTR_LABEL[n]));
  if (miss.length) h += ' ' + trf('Ontbreekt bij sommige ingrediënten: {nutrients} (telt als 0).', { nutrients: miss.join(', ') });
  if (per.kcal) h += ' ' + trf('Eiwit levert {percent}% van de kcal.', { percent: Math.round(per.protein * 4 / per.kcal * 100) });
  return h + '</small>';
}
function prepInput(el) {
  const path = el.dataset.pp.split('.');
  let v = el.value;
  const numeric = el.type === 'number';
  if (numeric) v = v === '' ? null : Number(v.replace(',', '.'));
  if (path[0] === 'ing') {
    const g = PREP.ingredients[Number(path[1])];
    if (path[2] === 'per') g.per[path[3]] = v; else g[path[2]] = v;
    if (path[2] === 'name') {
      const f = DB.foods.find(x => x.name.toLowerCase() === String(v).toLowerCase());
      if (f && NUTR.every(n => !isNum(g.per[n]))) { g.per = Object.assign({}, f.per); g.mode = 'per100'; g.foodId = f.id; const y = scrollY; renderPrep(PREP.id); scrollTo(0, y); return; }
    }
    const s = $('#ingsum_' + path[1]); if (s) s.textContent = ingSummary(g);
  } else {
    if (path[0] === 'portions' && isNum(v) && (PREP.isNew || PREP.left === PREP.portions)) { PREP.left = v; const l = document.querySelector('[data-pp="left"]'); if (l) l.value = v; }
    PREP[path[0]] = v;
  }
  $('#preptot').innerHTML = prepTotalsHtml();
}
ACT.addIng = () => { if (PREP.ingredients.length >= 50) return toast(tr('Een mealprep kan maximaal 50 ingrediënten bevatten.')); PREP.ingredients.push(blankIng()); const y = scrollY; renderPrep(PREP.isNew ? 'nieuw' : PREP.id); scrollTo(0, y + 200); };
ACT.delIng = el => { PREP.ingredients.splice(Number(el.dataset.i), 1); if (!PREP.ingredients.length) PREP.ingredients.push(blankIng()); const y = scrollY; renderPrep(PREP.isNew ? 'nieuw' : PREP.id); scrollTo(0, y); };
function ingUnitChips(g, i) {
  const f = g.foodId && DB.foods.find(x => x.id === g.foodId);
  if (!f || !(f.units || []).length || g.mode === 'totaal') return '';
  return '<div class="chips">' + f.units.map(u => '<button class="chip sm" data-act="ingAddUnit" data-i="' + i + '" data-g="' + u.g + '">+1 ' + esc(u.n) + ' (' + fmtNum(u.g, 1) + ' g)</button>').join('') + '</div>';
}
ACT.ingAddUnit = el => { const g = PREP.ingredients[Number(el.dataset.i)]; g.grams = Math.round(((isNum(g.grams) ? g.grams : 0) + Number(el.dataset.g)) * 10) / 10; const y = scrollY; renderPrep(PREP.isNew ? 'nieuw' : PREP.id); scrollTo(0, y); };
function fillIng(i, food) {
  const g = PREP.ingredients[i];
  if (!DB.foods.some(f => f.id === food.id)) keepFood(food);
  food.used = (food.used || 0) + 1;
  g.name = g.name || food.name; g.per = Object.assign({}, food.per); g.mode = 'per100'; g.foodId = food.id;
  closeSheet(); const y = scrollY; renderPrep(PREP.isNew ? 'nieuw' : PREP.id); scrollTo(0, y);
}
ACT.ingScan = el => { const i = Number(el.dataset.i); findByBarcode(food => fillIng(i, food), code => openFoodEditor({ id: uid(), name: PREP.ingredients[i].name || '', brand: '', barcode: code, per: { kcal: null, protein: null, carbs: null, fat: null, fiber: null }, units: [], source: 'etiket' }, f => fillIng(i, f))); };
ACT.ingOcr = el => { const i = Number(el.dataset.i), file = el.files[0]; el.value = ''; if (!file) return; openFoodEditor({ id: uid(), name: PREP.ingredients[i].name || '', brand: '', barcode: '', per: { kcal: null, protein: null, carbs: null, fat: null, fiber: null }, units: [], source: 'etiket' }, f => fillIng(i, f), file); };
ACT.ingLib = el => {
  const i = Number(el.dataset.i);
  const query = PREP.ingredients[i]?.name || '';
  $('#sheet .sheet-in').innerHTML = '<div class="sheet-h"><h2>' + tr('Uit bibliotheek') + '</h2><button class="iconbtn" data-act="closeSheet" aria-label="' + esc(tr('Sluiten')) + '">✕</button></div>' +
    (DB.foods.length ? '<input type="search" id="inglibq" data-i="' + i + '" value="' + esc(query) + '" placeholder="' + esc(tr('Zoek producten in je bibliotheek')) + '" autocomplete="off"><div id="inglibres">' + ingLibRows(i, query) + '</div>' : '<p class="muted">' + tr('Je bibliotheek is nog leeg.') + '</p>');
  $('#sheet').hidden = false;
};
function ingLibRows(i, query) {
  const foods = libSearch(query, 300);
  return foods.length ? foods.map(f => '<button class="pick wide" data-act="ingLibPick" data-i="' + i + '" data-id="' + f.id + '"><b>' + esc(f.name) + (f.brand ? ' <span class="muted">· ' + esc(f.brand) + '</span>' : '') + '</b><small>' + fmtNum(f.per.kcal) + ' kcal / 100 g</small></button>').join('') : '<p class="muted">' + tr('Geen producten gevonden.') + '</p>';
}
function renderIngLibResults(i, query) { const list = $('#inglibres'); if (list) list.innerHTML = ingLibRows(i, query); }
ACT.ingLibPick = el => fillIng(Number(el.dataset.i), DB.foods.find(f => f.id === el.dataset.id));
ACT.ingPhoto = async el => {
  const i = Number(el.dataset.i), file = el.files[0]; if (!file) return;
  toast(tr('Etiket lezen…'));
  try {
    const r = await aiReadLabel(file);
    const food = { id: uid(), name: r.name || PREP.ingredients[i].name || 'Product', per: { kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat, fiber: r.fiber } };
    if (PREP.ingredients[i].name) food.name = PREP.ingredients[i].name;
    DB.foods.push(food); save(); fillIng(i, food); toast(tr('Etiket gelezen. Controleer even de cijfers.'));
  } catch (e) { toast(trOr(e.message, 'Etiket lezen is mislukt. Probeer een scherpere foto of vul de waarden zelf in.')); }
};
ACT.savePrep = () => {
  if (!PREP.name.trim()) return toast(tr('Geef de mealprep een naam.'));
  if (PREP.name.length > 200) return toast(tr('De naam mag maximaal 200 tekens bevatten.'));
  if ((PREP.recipeNote || '').length > 2000) return toast(tr('De bereidingsnotitie mag maximaal 2000 tekens bevatten.'));
  if (!Number.isInteger(Number(PREP.portions)) || Number(PREP.portions) < 1 || Number(PREP.portions) > 200) return toast(tr('Kies 1 tot 200 porties.'));
  if (PREP.left !== null && PREP.left !== undefined && (!isNum(PREP.left) || PREP.left < 0 || PREP.left > Number(PREP.portions))) return toast(tr('Resterende porties moeten tussen 0 en het totaal liggen.'));
  if (PREP.cooked !== null && PREP.cooked !== undefined && (!isNum(PREP.cooked) || PREP.cooked < 0 || PREP.cooked > 100000)) return toast(tr('Controleer het bereid gewicht (0–100.000 g).'));
  const ingr = PREP.ingredients.filter(g => g.name || isNum(g.grams));
  if (!ingr.length) return toast(tr('Voeg minstens één ingrediënt toe.'));
  if (ingr.length > 50) return toast(tr('Een mealprep kan maximaal 50 ingrediënten bevatten.'));
  for (const g of ingr) {
    if ((g.name || '').length > 200) return toast(tr('Een ingrediëntnaam mag maximaal 200 tekens bevatten.'));
    if (g.grams !== null && g.grams !== undefined && (!isNum(g.grams) || g.grams < 0 || g.grams > 100000)) return toast(trf('Controleer de hoeveelheid van {name}.', { name: g.name || tr('het ingrediënt') }));
    if (g.mode === 'per100' && g.name && (!isNum(g.grams) || g.grams <= 0)) return toast(trf('Vul een hoeveelheid in voor {name}.', { name: g.name }));
    for (const n of NUTR) {
      const value = g.per && g.per[n], max = g.mode === 'totaal' ? (n === 'kcal' ? 20000 : 2000) : (n === 'kcal' ? 1000 : 100);
      if (value !== null && value !== undefined && (!isNum(value) || value < 0 || value > max)) return toast(trf('Controleer de {nutrient}-waarde van {name}.', { nutrient: tr(NUTR_LABEL[n]), name: g.name || tr('het ingrediënt') }));
    }
  }
  PREP.ingredients = ingr;
  for (const g of ingr) {
    if (g.mode === 'per100' && g.name && NUTR.some(n => isNum(g.per[n])) && !g.foodId && !DB.foods.some(f => f.name.toLowerCase() === g.name.toLowerCase())) { const nf = { id: uid(), name: g.name, per: Object.assign({}, g.per), units: [], source: 'eigen', dirty: true }; DB.foods.push(nf); g.foodId = nf.id; if (navigator.onLine && cloudReady()) pushFood(nf).catch(() => { }); }
  }
  const isNew = PREP.isNew; delete PREP.isNew;
  if (!isNum(PREP.left)) PREP.left = PREP.portions;
  const i = DB.preps.findIndex(p => p.id === PREP.id);
  if (i >= 0) DB.preps[i] = PREP; else DB.preps.push(PREP);
  save(); toast(tr(isNew ? 'Mealprep bewaard. Je kan hem kiezen bij elke check-in.' : 'Bewaard'));
  const id = PREP.id; PREP = null; go('#/prep/' + id);
};
ACT.dupPrep = () => { const c = JSON.parse(JSON.stringify(PREP)); c.id = uid(); c.date = todayKey(); c.left = c.portions; c.isNew = true; PREP = c; go('#/prep/nieuw'); };
ACT.delPrep = () => { if (!confirm(tr('Mealprep verwijderen? Wat je al at, blijft in je dagboek.'))) return; DB.preps = DB.preps.filter(p => p.id !== PREP.id); save(); PREP = null; go('#/preps'); };
ACT.sharePrep = () => {
  const { per, tot } = prepTotals(PREP);
  const txt = trf('{name} ({portions} porties, gemaakt op {date})', { name: PREP.name, portions: PREP.portions, date: fmtDay(PREP.date || todayKey()) }) + '\n' +
    PREP.ingredients.map(g => trf('- {name}: {amount} g', { name: g.name, amount: g.grams ?? '?' }) + (g.mode === 'per100' && isNum(g.per.kcal) ? trf(' ({kcal} kcal/100 g)', { kcal: g.per.kcal }) : '')).join('\n') +
    '\n' + trf('Per portie ≈ {kcal} kcal, {protein} g eiwit, {carbs} g koolhydraten, {fat} g vet en {fiber} g vezels.', { kcal: fmtNum(per.kcal), protein: fmtNum(per.protein), carbs: fmtNum(per.carbs), fat: fmtNum(per.fat), fiber: fmtNum(per.fiber) }) + ' ' + trf('Hele prep ≈ {kcal} kcal (ruwe schatting).', { kcal: fmtNum(tot.kcal) });
  shareText(txt, PREP.name);
};
async function shareText(txt, title) {
  if (navigator.share) { try { await navigator.share({ title, text: txt }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(txt); toast(tr('Gekopieerd naar het klembord')); } catch (e) { prompt(tr('Kopieer:'), txt); }
}

/* ================= inzicht ================= */
function aiDataDisclosure() {
  return '<div class="muted small ai-disclosure"><p>' + esc(tr('Als je “Analyseer mijn laatste 3 weken” start, stuurt de app je profiel (geslacht, leeftijd, lengte, activiteitsniveau en context), je doelen, je vraag en maximaal 21 dagen aan geregistreerde gegevens rechtstreeks naar Anthropic. Je profielnaam wordt niet meegestuurd. Dit omvat kcal- en eiwittotalen per dag. Per maaltijd stuurt de app alleen het eetmoment, de omschrijving en (als beschikbaar) de kcal-schatting. Ook gewicht, slaap/CPAP, stemming, energie, stress, stappen, water, cafeïne, alcohol, nicotinevormen, frisdrank, zoetigheden en vrije notities kunnen meegaan. Activiteitsdetails, het cyclusdagboek en supplementlogs gaan niet mee. De optionele stemmingvergelijkingen zelf blijven lokaal.')) + '</p><p>' + esc(tr('Als je een etiket laat lezen, wordt de door jou gekozen foto naar Anthropic gestuurd.')) + '</p><p>' + esc(tr('Als je Markdown-import start, wordt de door jou gekozen tekst (maximaal 150.000 tekens) naar Anthropic gestuurd om dagboekgegevens om te zetten.')) + '</p><p>' + esc(tr('Gegevens worden alleen verstuurd wanneer je zelf de betreffende AI-functie start. Je API-sleutel staat lokaal in deze browser en zit niet in back-ups. Anthropic rekent per verzoek kosten aan.')) + '</p></div>';
}
function insightCard(i) {
  return '<div class="card ins ' + i.tone + '"><div class="ins-h"><span class="tag">' + tr(i.cat) + '</span>' + (i.isNew ? '<span class="tag new">' + tr('nieuw') + '</span>' : '') + '<b>' + esc(tr(i.title)) + '</b></div><p>' + esc(tr(i.text)).replace(/\n/g, '<br>') + '</p><small class="muted">' + tr('Op basis van {evidence}').replace('{evidence}', tr(i.evidence)) + '</small></div>';
}
function renderInsights() {
  // Mood comparisons live in the explicit opt-in module; keep them out of general insights.
  const ins = buildInsights(30).filter(i => i.cat !== 'stemming' && i.cat !== 'verbanden');
  let h = header('Inzicht en advies', 'Laatste 30 dagen · offline berekend');
  h += '<div class="inrow wrap"><a class="btn ghost" href="#/week">' + tr('Weekrapport') + '</a><a class="btn ghost" href="#/experimenten">' + tr('Experimenten') + '</a><a class="btn ghost" href="#/rapport">' + tr('Rapport maken') + '</a></div>';
  const seen = new Set(DB.settings.seenIns || []);
  ins.forEach(i => { i.sig = (i.title + '|' + i.text).length + ':' + i.title; i.isNew = seen.size > 0 && !seen.has(i.sig); });
  ins.sort((a, b) => (b.isNew - a.isNew) || ({ tip: 0, info: 1, good: 2 }[a.tone] - { tip: 0, info: 1, good: 2 }[b.tone]));
  DB.settings.seenIns = ins.map(i => i.sig); save();
  // Eerst wat over jóu gaat; algemene richtlijnen pas op aanvraag.
  h += '<h2 class="sec">' + tr('Wat valt op bij jou') + '</h2>';
  h += ins.length ? ins.slice(0, 3).map(insightCard).join('') : '<p class="card muted">' + tr('Nog te weinig gegevens. Na een paar dagen check-ins verschijnen hier je eerste analyses.') + '</p>';
  if (ins.length > 3) h += '<details class="card more-insights"><summary>' + trf('Meer inzichten ({count})', { count: ins.length - 3 }) + '</summary>' + ins.slice(3).map(insightCard).join('') + '</details>';
  if (ins.length) h += '<p class="muted small">' + tr('Verbanden in je eigen cijfers, geen oorzaken of diagnose.') + '</p>';
  h += girthInsightsHtml();
  h += '<div class="card tip"><b>' + tr('Tip van de dag') + '</b><p class="small">' + esc(tr(tipOfDay())) + '</p></div>';
  h += '<nav class="card menu-list" aria-label="' + esc(tr('Meer inzicht')) + '">' +
    '<a class="menu-row" href="#/stemming"><span><b>' + tr('Stemming en gewoontes') + '</b><small>' + tr('Stemming naast slaap, beweging en leefstijl') + '</small></span><span class="chev" aria-hidden="true">›</span></a>' +
    (DB.profile.sex === 'v' ? '<a class="menu-row" href="#/cycle"><span><b>' + tr('Cyclus en menstruatie') + '</b><small>' + tr('Optioneel je eigen ervaringen bijhouden') + '</small></span><span class="chev" aria-hidden="true">›</span></a>' : '') +
    '</nav>';
  h += '<details class="card evidence-more"><summary>' + trf('Richtlijnen en achtergrond ({count})', { count: 11 }) + '</summary>' + renderEvidenceAdvice() + '</details>';
  h += '<h2 class="sec">' + tr('Diepere analyse met AI') + '</h2>';
  if (DB.settings.apiKey) {
    h += '<div class="card">' + aiDataDisclosure() + '<label class="fld"><span>' + tr('Vraag (optioneel)') + '</span><textarea id="aiq" rows="2" maxlength="2000" placeholder="' + tr('bv. Waarom voel ik me op woensdag zo moe?') + '"></textarea></label><button class="btn" data-act="runAI">' + tr('Analyseer mijn laatste 3 weken') + '</button><div id="aiout"></div></div>';
  } else {
    h += '<p class="card muted small">' + tr('Stel een eigen Claude API-sleutel in bij Meer → AI om hier op knop een diepere analyse te vragen. Zonder sleutel kan je de samenvatting delen en in een chat plakken.') + '</p>';
  }
  h += '<div class="inrow"><button class="btn ghost" data-act="shareWeek">' + tr('Deel weeksamenvatting') + '</button></div>';
  if (DB.ai.length) h += '<h2 class="sec">' + tr('Eerdere analyses') + '</h2>' + DB.ai.slice().reverse().slice(0, 5).map(a => '<details class="card"><summary>' + fmtDay(a.k, true) + (a.q ? ' · ' + esc(a.q) : '') + '</summary>' + mdLite(a.text) + '</details>').join('');
  view().innerHTML = h;
}
ACT.runAI = async el => {
  const out = $('#aiout'); const q = $('#aiq').value.trim();
  if (q.length > 2000) return toast(tr('Je vraag mag maximaal 2.000 tekens bevatten.'));
  el.disabled = true; out.innerHTML = '<p class="muted">' + tr('Bezig met analyseren…') + '</p>';
  try {
    const text = await askAI(q);
    DB.ai.push({ k: todayKey(), q, text }); if (DB.ai.length > 30) DB.ai.shift(); save();
    out.innerHTML = mdLite(text);
  } catch (e) { console.error('AI analyse mislukt', e); out.innerHTML = '<p class="note">' + tr(e && e.code === 'ai_question_too_long' ? 'Je vraag mag maximaal 2.000 tekens bevatten.' : 'De analyse is niet gelukt. Controleer je verbinding en instellingen en probeer opnieuw.') + '</p>'; }
  el.disabled = false;
};
ACT.shareWeek = () => shareText(weekSummaryText(7), 'Weeksamenvatting');
function mdLite(t) {
  const lines = esc(t).split('\n'); let h = '', inList = false;
  for (let l of lines) {
    l = l.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    if (/^\s*[-•*]\s+/.test(l)) { if (!inList) { h += '<ul>'; inList = true; } h += '<li>' + l.replace(/^\s*[-•*]\s+/, '') + '</li>'; continue; }
    if (inList) { h += '</ul>'; inList = false; }
    if (/^#+\s/.test(l)) h += '<h3>' + l.replace(/^#+\s/, '') + '</h3>';
    else if (l.trim()) h += '<p>' + l + '</p>';
  }
  return '<div class="ai">' + h + (inList ? '</ul>' : '') + '</div>';
}

/* ================= meer / instellingen ================= */
function renderMore(sub) {
  let h = header('Meer', '');
  h += '<a class="card fb wk" href="#/feedback"><b>' + tr('Fitnessmaatje') + '</b><p class="small">' + tr('Meld een vraag, bug of idee en zie of het bericht is aangekomen.') + '</p></a>';
  h += '<a class="card fb wk" href="#/doelplanner"><b>' + tr('Doelplanner') + '</b><p class="small">' + tr('Verken een streefgewicht, termijn en mogelijke dagdoelen.') + '</p></a>';
  if (DB.settings.admin) h += '<a class="card fb wk" href="#/feedback-admin"><b>' + tr('Appmeldingen beheren') + '</b><p class="small">' + tr('Lees feedback en geef een status of antwoord.') + '</p></a>';
  h += '<a class="card fb wk" href="#/community-kpi/weekly"><b>' + tr('Community-KPI’s') + '</b><p class="small">' + tr('Vergelijk vrijwillig gedeelde stappen en beweegminuten met andere leden.') + '</p></a>';
  h += '<a class="card fb wk" href="#/community-profiel"><b>' + tr('Communitynaam instellen') + '</b><p class="small">' + tr('Kies de naam die bij jouw gedeelde recepten, beoordelingen, schema’s en cijfers verschijnt.') + '</p></a>';
  const lang = currentLocale();
  h += '<div class="card"><h3>' + tr('Taal') + '</h3><p class="muted small">' + tr('De taalkeuze wordt bewaard op dit toestel.') + '</p><label class="fld"><span>' + tr('Taal') + '</span><select data-chg="language"><option value="nl-BE"' + (lang === 'nl-BE' ? ' selected' : '') + '>' + tr('Nederlands') + '</option><option value="en-GB"' + (lang === 'en-GB' ? ' selected' : '') + '>' + tr('Engels') + '</option><option value="fr-FR"' + (lang === 'fr-FR' ? ' selected' : '') + '>' + tr('Frans') + '</option><option value="de-DE"' + (lang === 'de-DE' ? ' selected' : '') + '>' + tr('Duits') + '</option></select></label></div>';
  h += personalizationCard(DB.settings);
  if (DB.settings.admin) h += '<a class="card fb wk" href="#/uitnodigen"><b>' + tr('Vrienden uitnodigen') + '</b><p class="small">' + tr('Maak een persoonlijke code en stuur de uitnodiging meteen door.') + '</p></a>';
  const G = DB.goals, P = DB.profile, S = DB.settings;
  h += '<a class="card" href="#/inzicht"><b>' + tr('Inzicht en advies') + '</b><p class="small">' + tr('Persoonlijke patronen, onderbouwde acties en weekrapport.') + '</p></a>';
  h += '<div class="card"><h3>' + tr('Herinneringen') + '</h3><p class="muted small">' + tr('Pas tijden aan of voeg er toe. Zo kan je ook op een andere dag andere tijden gebruiken.') + '</p>';
  h += DB.reminders.map((r, i) => '<div class="rem"><input type="checkbox" ' + (r.on ? 'checked' : '') + ' data-chg="remOn" data-i="' + i + '" aria-label="' + tr('aan') + '"><input type="time" value="' + r.time + '" data-chg="remTime" data-i="' + i + '" aria-label="' + esc(tr('Tijdstip')) + '"><input type="text" maxlength="80" value="' + esc(reminderDisplayLabel(r.label)) + '" data-chg="remLabel" data-i="' + i + '" aria-label="' + esc(tr('Naam')) + '"><select data-chg="remKind" data-i="' + i + '" aria-label="' + esc(tr('Soort check-in')) + '">' + [['ontbijt', 'ontbijt + weging'], ['lunch', 'lunch'], ['avond', 'avondeten'], ['dag', 'dagopname'], ['vrij', 'vrij']].map(([v, l]) => '<option value="' + v + '"' + (r.kind === v ? ' selected' : '') + '>' + tr(l) + '</option>').join('') + '</select><button class="iconbtn sm" data-act="remDel" data-i="' + i + '" aria-label="' + tr('verwijder') + '">✕</button></div>').join('');
  h += '<button class="btn ghost" data-act="remAdd">' + tr('+ herinnering') + '</button>';
  h += '<h3>' + tr('Meldingen op je gsm') + '</h3><p class="muted small">' + tr('Push gebruikt technische gegevens om herinneringen af te leveren; je dagboek blijft lokaal.') + '</p><details class="push-privacy"><summary>' + tr('Welke pushgegevens bewaart Supabase?') + '</summary><p class="muted small">' + tr('Voor push bewaart Supabase voor dit toestel het browser-eindpunt en technische encryptiesleutels, je tijdzone en app-taal, en de ID’s en tijden van actieve herinneringen. Om dubbele meldingen te voorkomen registreert Supabase ook per herinnering de lokale datum en afleverstatus; statusregels ouder dan 14 dagen worden opgeruimd. Namen, dagboek- en gezondheidsgegevens blijven lokaal; meldingen zijn algemeen.') + '</p></details>' +
    (pushPublicKey() ? (S.pushEnabled ? '<p class="small">' + tr('Push staat aan op dit toestel.') + '</p><button class="btn ghost" data-act="webPushDisable">' + tr('Push uitschakelen') + '</button>' : '<button class="btn" data-act="webPushEnable">' + tr('Push instellen op dit toestel') + '</button>') : '<p class="muted small">' + tr('Webpush wordt nog geconfigureerd. De agenda-export blijft beschikbaar.') + '</p>') +
    '<p class="muted small">' + tr('Pushmeldingen bevatten geen eet-, gezondheids- of dagboekgegevens. De agenda-export is een alternatief wanneer push niet wordt ondersteund.') + '</p>' +
    (/iPhone|iPad|iPod/.test(navigator.userAgent) && !window.navigator.standalone && !window.matchMedia('(display-mode: standalone)').matches ? '<p class="muted small">' + tr('Voeg de app toe aan je beginscherm om push op iPhone of iPad te gebruiken.') + '</p>' : '') +
    '<h4>' + tr('Agenda-export (alternatief)') + '</h4><div class="inrow"><button class="btn ghost" data-act="ics">' + tr('Download agendabestand (.ics)') + '</button></div>' +
    (/iPhone|iPad|iPod/.test(navigator.userAgent) ? '<p class="muted small">' + tr('iPhone: open het gedownloade bestand en tik op "Voeg alles toe" om de herinneringen in Agenda te zetten.') + '</p>' : '<div class="chips">' + DB.reminders.filter(r => r.on).map(r => '<a class="chip" href="' + alarmIntent(r) + '">⏰ ' + r.time + '</a>').join('') + '</div>') +
    '<label class="fld"><span>' + tr('Adres van deze app (voor de links in de agenda)') + '</span><input type="url" maxlength="2048" value="' + esc(S.appUrl || appBase()) + '" data-chg="setAppUrl"></label>' +
    '<label class="toggle"><input type="checkbox" ' + (S.notify ? 'checked' : '') + ' data-chg="setNotify"> ' + tr('Ook meldingen geven zolang de app open staat') + '</label></div>';

  h += '<div class="card"><h3>' + tr('Profiel en doelen') + '</h3><div class="grid2">' +
    gfield('profile.name', tr('Naam'), P.name, 'text') + gfield('profile.age', tr('Leeftijd'), P.age) + gfield('profile.heightCm', tr('Lengte (cm)'), P.heightCm) +
    gfield('goals.kcal', tr('Kcal per dag'), G.kcal) + gfield('goals.protein', tr('Eiwit (g)'), G.protein) + gfield('goals.fiber', tr('Vezels (g)'), G.fiber) + gfield('goals.waterMl', tr('Water (ml)'), G.waterMl) +
    gfield('goals.stepsMin', tr('Stappen min.'), G.stepsMin) + gfield('goals.stepsMax', tr('Stappen max.'), G.stepsMax) + gfield('goals.sleepH', tr('Slaap (u)'), G.sleepH) + gfield('goals.caffeineMax', tr('Max. cafeïne (shots)'), G.caffeineMax) +
    gfield('settings.glassMl', tr('Eén glas = ml'), S.glassMl) + '</div>' +
    '<label class="fld"><span>' + tr('Context voor analyses (medisch, werk, gewoontes)') + '</span><textarea rows="4" maxlength="4000" data-chg="setG" data-p="profile.notes">' + esc(P.notes || '') + '</textarea></label></div>';

  h += '<div class="card"><h3>' + tr('Gedeelde bibliotheek') + '</h3><p class="muted small">' + tr('Producten (naam, merk, barcode, etiketwaarden), gedeelde mealprep-recepten en beoordelingen zijn zichtbaar voor leden van de app. Receptfoto’s staan in openbare opslag en zijn via de afbeeldingslink bereikbaar. Je dagboek staat lokaal in deze browser. Gebruik je AI, dan gaat de invoer voor die actie naar Anthropic.') + '</p>' +
    (cloudReady() ? '<label class="toggle"><input type="checkbox" ' + (DB.settings.share !== false ? 'checked' : '') + ' data-chg="setShare"> ' + tr('Mijn productbibliotheek synchroniseren (producten delen en ophalen)') + '</label><div class="inrow wrap"><a class="btn ghost" href="#/bieb">' + tr('Bibliotheek openen') + '</a><button class="btn ghost" data-act="syncNow">' + tr('Nu bijwerken') + '</button></div>' : '<p class="note">' + tr('Niet ingesteld.') + '</p>') + '</div>';
  h += '<div class="card"><h3>' + tr('Communityprofiel') + '</h3><p class="muted small">' + tr('Kies een nickname die andere leden zien bij schema’s en communitybeoordelingen. Je dagboek, echte naam en andere gezondheidsgegevens worden hiermee niet gedeeld.') + '</p><div class="inrow wrap"><a class="btn ghost" href="#/community-profiel">' + tr(DB.settings.communityName ? 'Communitynaam wijzigen' : 'Communitynaam instellen') + '</a></div></div>';
  h += '<div class="card"><h3>' + tr('AI (optioneel)') + '</h3><p class="muted small">' + tr('With your own Claude API key (console.anthropic.com), the app can provide deeper analysis, read a food label from a photo, and import a Markdown diary.') + '</p>' + aiDataDisclosure() +
    '<label class="fld"><span>' + tr('API-sleutel') + '</span><input type="password" maxlength="512" autocomplete="off" value="' + esc(S.apiKey) + '" data-chg="setG" data-p="settings.apiKey" placeholder="sk-ant-…"></label>' +
    '<label class="fld"><span>' + tr('Model') + '</span><select data-chg="setG" data-p="settings.model">' + AI_MODELS.concat(AI_MODELS.some(([id]) => id === S.model) || !S.model ? [] : [[S.model, S.model]]).map(([id, label]) => '<option value="' + esc(id) + '"' + (id === S.model ? ' selected' : '') + '>' + esc(tr(label)) + '</option>').join('') + '</select></label></div>';

  h += '<div class="card"><h3>' + tr('Back-up en import') + '</h3><p class="muted small">' + tr('Je dagboek staat lokaal in deze browser; een back-up maak je zelf. Wie toegang heeft tot dezelfde browseropslag kan de gegevens daar ook openen. Gedeelde bibliotheekgegevens en invoer die je bewust naar AI stuurt, staan buiten die lokale opslag.') + '</p><p class="muted small">' + tr('Een back-up kan je profiel, doelen, herinneringen, dagboeknotities en stemming, cyclus- en supplementregistraties, mealpreps, producten, trainingsschema’s en eerdere AI-antwoorden bevatten. Bewaar het bestand privé; je API-sleutel en pushabonnementen zitten er niet in.') + ' ' + tr('Supabase-configuratie, communitylidmaatschap en beheerdersrechten worden ook niet in de back-up opgeslagen.') + '</p>' +
    '<div class="inrow wrap"><button class="btn" data-act="exportData">' + tr('Back-up maken') + '</button><label class="btn ghost">' + tr('Back-up of dagboek importeren') + '<input type="file" accept=".json,application/json" hidden data-chg="importFile"></label></div>' +
    '<div class="inrow wrap"><label class="btn ghost">' + tr('Markdown-dagboek inlezen (AI)') + '<input type="file" accept=".md,.txt,text/plain,text/markdown" hidden data-chg="importMd"></label><button class="btn ghost" data-act="shareWeek">' + tr('Weeksamenvatting delen') + '</button></div>' +
    '<div class="inrow wrap"><a class="btn ghost" href="#/rapport">' + tr('Rapport voor diëtist, psycholoog, coach of arts') + '</a></div>' +
    '<button class="link" data-act="redoIntake">' + tr('Intake opnieuw doen') + '</button> · <button class="link danger" data-act="wipe">' + tr('Alles wissen') + '</button></div>';
  h += storageCard();
  h += installCard();
  h += '<p class="muted small center">' + tr('Voedingsdagboek') + ' · ' + tr('werkt offline') + ' · ' + tr('versie') + ' ' + APP_VERSION + '</p>';
  view().innerHTML = h;
  runDiag();
}
function personalizationCard(S) {
  const options = (current, values) => values.map(([v, l]) => '<option value="' + v + '"' + (current === v ? ' selected' : '') + '>' + tr(l) + '</option>').join('');
  return '<div class="card"><h3>' + tr('Maak de app persoonlijk') + '</h3><p class="muted small">' + tr('Kies via Startscherm op maat welke kaarten en kerncijfers op Vandaag staan. Kleur en tekstgrootte werken door in de hele app.') + '</p>' +
    '<a class="btn ghost" href="#/startscherm">' + tr('Startscherm op maat ›') + '</a>' +
    '<label class="fld"><span>' + tr('Kleurthema') + '</span><select data-chg="personalize" data-p="palette">' + options(S.palette || 'forest', [['forest', 'Bosgroen'], ['ocean', 'Oceaanblauw'], ['plum', 'Pruim'], ['sunset', 'Zonsondergang'], ['slate', 'Leisteen'], ['berry', 'Bes'], ['lavender', 'Lavendel'], ['sand', 'Zand'], ['midnight', 'Middernachtblauw']]) + '</select></label>' +
    '<label class="fld"><span>' + tr('Tekstgrootte') + '</span><select data-chg="personalize" data-p="textSize">' + options(S.textSize || 'normal', [['compact', 'Compact'], ['normal', 'Standaard'], ['large', 'Groter']]) + '</select></label>' +
    '<small class="muted">' + tr('Je keuze verandert alleen de weergave op dit toestel.') + '</small></div>';
}
let INSTALL_EVT = null, DIAG = [];
/* Sommige toestellen of netwerkfilters halen de manifest-link uit de pagina. Dan zetten we hem er zelf terug. */
function ensureManifestLink() {
  let l = document.querySelector('link[rel=manifest]');
  if (!l) { l = document.createElement('link'); l.rel = 'manifest'; l.href = '/lifestyle/manifest.webmanifest'; document.head.appendChild(l); window.__manifestInjected = true; }
  return l;
}
ensureManifestLink();
function installCard() {
  return '<div class="card"><h3>' + tr('App installeren') + '</h3>' + (isStandalone() ? '<p class="muted small">' + tr('De app draait geïnstalleerd.') + '</p>' : (INSTALL_EVT ? '<p class="muted small">' + tr('Chrome vindt de app installeerbaar.') + '</p><button class="btn" data-act="installApp">' + tr('Installeer de app') + '</button>' : '<p class="muted small">' + tr('Chrome heeft (nog) niet gemeld dat de app installeerbaar is. Hieronder zie je wat je toestel controleert.') + '</p>')) +
    '<div id="diag" class="table small"><p class="muted">' + tr('Controleren…') + '</p></div><button class="btn ghost" data-act="copyDiag">' + tr('Kopieer controle') + '</button></div>';
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); INSTALL_EVT = e; if (/^#\/(meer|intake)/.test(location.hash)) render(); });
window.addEventListener('appinstalled', () => { INSTALL_EVT = null; toast(tr('App geïnstalleerd')); });
function isStandalone() { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; }
ACT.installApp = async () => { if (!INSTALL_EVT) return; INSTALL_EVT.prompt(); const r = await INSTALL_EVT.userChoice; INSTALL_EVT = null; toast(tr(r.outcome === 'accepted' ? 'Installeren gestart' : 'Installeren geannuleerd')); render(); };
ACT.copyDiag = () => shareText(DIAG.map(d => (d[1] ? '✓ ' : '✗ ') + d[0] + (d[2] ? ': ' + d[2] : '')).join('\n'), 'Installatiecontrole');
async function runDiag() {
  const out = [];
  const add = (label, ok, info) => out.push([tr(label), ok, tr(info || '')]);
  add('HTTPS', location.protocol === 'https:', location.origin);
  add('Geïnstalleerd (standalone)', isStandalone());
  add('Chrome meldt installeerbaar (beforeinstallprompt)', !!INSTALL_EVT);
  let link = document.querySelector('link[rel=manifest]');
  add('Manifest-link in de pagina', !!link, link ? link.getAttribute('href') : tr('ontbreekt; links:') + ' ' + [...document.querySelectorAll('link')].map(l => l.rel).join(',') + ' | head ' + document.head.children.length + ' ' + tr('elementen'));
  try { const src = await (await fetch(location.pathname, { cache: 'no-store' })).text(); add('Manifest-link in index.html van de server', src.includes('rel="manifest"'), src.length + ' ' + tr('tekens')); } catch (e) { add('index.html ophalen', false, e.message); }
  if (!link) link = ensureManifestLink();
  let man = null;
  try { const r = await fetch(link.href, { cache: 'no-store' }); man = await r.json(); add('Manifest geladen', r.ok, r.status + ' ' + (r.headers.get('content-type') || '')); }
  catch (e) { add('Manifest geladen', false, e.message); }
  if (man) {
    add('Manifest: naam, start_url, display', !!(man.name && man.start_url && man.display), [man.id, man.start_url, man.scope, man.display].join(' | '));
    for (const ic of man.icons || []) {
      const url = new URL(ic.src, link.href).href;
      const res = await new Promise(r => { const im = new Image(); im.onload = () => r(im.naturalWidth + 'x' + im.naturalHeight); im.onerror = () => r(null); im.src = url + '?d=' + Date.now(); });
      add(tr('Icoon') + ' ' + ic.sizes + ' ' + (ic.purpose || ''), !!res, res || tr('laadt niet'));
    }
  }
  if ('serviceWorker' in navigator) {
    const reg = await navigator.serviceWorker.getRegistration();
    add('Service worker geregistreerd', !!reg, reg ? reg.scope : '');
    add('Service worker actief', !!(reg && reg.active), reg && reg.active ? reg.active.state : (reg && reg.installing ? 'installeert nog' : reg && reg.waiting ? 'wacht' : ''));
    add('Pagina gecontroleerd door service worker', !!navigator.serviceWorker.controller, navigator.serviceWorker.controller ? '' : 'herlaad de pagina');
  } else add('Service worker ondersteund', false);
  if (navigator.getInstalledRelatedApps) { try { const a = await navigator.getInstalledRelatedApps(); add('Gerelateerde apps', true, String(a.length)); } catch (e) { } }
  const uad = navigator.userAgentData;
  add('Browser', true, uad ? uad.brands.map(b => b.brand + ' ' + b.version).join(', ') + (uad.mobile ? ' (mobiel)' : '') : navigator.userAgent);
  add('Manifest-link door app teruggezet', !window.__manifestInjected, window.__manifestInjected ? tr('ja, ontbrak bij het laden') : tr('niet nodig'));
  add('Versie app', true, APP_VERSION);
  DIAG = out;
  const el = $('#diag');
  if (el) el.innerHTML = out.map(d => '<div class="tr"><span>' + (d[1] ? '✓ ' : '✗ ') + esc(d[0]) + '</span><small>' + esc(d[2]) + '</small></div>').join('');
}
function gfield(p, l, v, type) { const limit = p === 'profile.name' ? 80 : 100; return '<label class="fld"><span>' + tr(l) + '</span><input type="' + (type || 'number') + '" inputmode="' + (type ? 'text' : 'decimal') + '"' + (type ? ' maxlength="' + limit + '"' : '') + ' value="' + (v === null || v === undefined ? '' : esc(v)) + '" data-chg="setG" data-p="' + p + '"></label>'; }
const NUM_LIMITS = {
  'profile.age': [1, 120], 'profile.heightCm': [50, 300], 'profile.startWeight': [20, 500], weight: [20, 500],
  'goals.kcal': [0, 15000], 'goals.protein': [0, 1000], 'goals.fiber': [0, 1000], 'goals.waterMl': [0, 30000],
  'goals.stepsMin': [0, 200000], 'goals.stepsMax': [0, 200000], 'goals.sleepH': [0, 24], 'goals.caffeineMax': [0, 100],
  'settings.glassMl': [1, 10000],
  sleepH: [0, 24], waterL: [0, 30], waterMl: [0, 30000], steps: [0, 200000],
  caffeine: [0, 100], alcohol: [0, 50], softDrinkServings: [0, 100], sweetsServings: [0, 100], mood: [1, 10], energy: [1, 10], stress: [1, 10],
  kcal: [0, 20000], protein: [0, 1000], carbs: [0, 1000], fat: [0, 1000], fiber: [0, 1000]
};
const NUM_INTEGERS = new Set(['profile.age', 'goals.kcal', 'goals.waterMl', 'goals.stepsMin', 'goals.stepsMax', 'goals.caffeineMax', 'settings.glassMl', 'steps', 'caffeine', 'alcohol', 'mood', 'energy', 'stress']);
function numericValue(el) { return el.value === '' ? null : Number(String(el.value).replace(',', '.')); }
function numericError(path, value, data) {
  if (value === null) return '';
  if (!Number.isFinite(value)) return tr('Vul een geldig getal in.');
  if (NUM_INTEGERS.has(path) && !Number.isInteger(value)) return tr('Vul een geheel getal in.');
  const limit = NUM_LIMITS[path];
  if (limit && (value < limit[0] || value > limit[1])) return trf('Kies een waarde tussen {min} en {max}.', { min: limit[0], max: fmtNum(limit[1]) });
  if (path === 'goals.stepsMin' && isNum(data.goals.stepsMax) && value > data.goals.stepsMax) return tr('Stappen minimum mag niet hoger zijn dan het maximum.');
  if (path === 'goals.stepsMax' && isNum(data.goals.stepsMin) && value < data.goals.stepsMin) return tr('Stappen maximum mag niet lager zijn dan het minimum.');
  return '';
}
ACT.setG = el => {
  const [a, b] = el.dataset.p.split('.');
  let v = el.value;
  if (el.type === 'number') {
    v = numericValue(el);
    const err = numericError(el.dataset.p, v, DB);
    if (err) { el.value = DB[a][b] ?? ''; toast(err); return; }
  } else {
    const limit = ({ 'profile.name': 80, 'profile.notes': 4000, 'settings.model': 100, 'settings.apiKey': 512, 'settings.appUrl': 2048 })[el.dataset.p];
    if (limit && v.length > limit) { toast(trf('Tekst mag maximaal {count} tekens bevatten.', { count: limit })); el.value = DB[a][b] || ''; return; }
  }
  DB[a][b] = v; save(); toast(tr('Bewaard'));
};
ACT.remOn = el => { DB.reminders[el.dataset.i].on = el.checked; save(); refreshWebPushSchedule(false); };
ACT.remTime = el => { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(el.value)) { el.value = DB.reminders[el.dataset.i].time; toast(tr('Voer een geldige tijd in.')); return; } DB.reminders[el.dataset.i].time = el.value; DB.reminders.sort((a, b) => a.time.localeCompare(b.time)); save(); refreshWebPushSchedule(false); render(); };
ACT.remLabel = el => { const label = el.value.trim(); if (!label) { el.value = DB.reminders[el.dataset.i].label; toast(tr('Vul een naam in voor deze herinnering.')); return; } DB.reminders[el.dataset.i].label = label.slice(0, 80); save(); };
ACT.remKind = el => { DB.reminders[el.dataset.i].kind = el.value; save(); refreshWebPushSchedule(false); };
ACT.remDel = el => { if (!confirm(tr('Herinnering verwijderen?'))) return; DB.reminders.splice(Number(el.dataset.i), 1); save(); refreshWebPushSchedule(false); render(); };
ACT.remAdd = () => { if (DB.reminders.length >= MAX_REMINDERS) return toast(tr('Je kunt maximaal 20 herinneringen instellen.')); DB.reminders.push({ id: 'r' + uid(), label: 'Tussendoor', time: '16:00', kind: 'vrij', on: true }); DB.reminders.sort((a, b) => a.time.localeCompare(b.time)); save(); refreshWebPushSchedule(false); render(); };
ACT.language = el => {
  if (!UI_LOCALES.includes(el.value)) { el.value = currentLocale(); return; }
  DB.settings.language = el.value; save(); applyLocale(); refreshWebPushSchedule(true); render();
};
ACT.personalize = el => {
  const choices = { homeFocus: ['balanced', 'food', 'movement', 'wellbeing'], palette: ['forest', 'ocean', 'plum', 'sunset', 'slate', 'berry', 'lavender', 'sand', 'midnight'], textSize: ['compact', 'normal', 'large'] };
  const key = el.dataset.p;
  if (!choices[key] || !choices[key].includes(el.value)) { render(); return; }
  DB.settings[key] = el.value; save(); applyPersonalSettings(); render();
};
ACT.setAppUrl = el => {
  const value = el.value.trim();
  if (value.length > 2048) { toast(trf('Tekst mag maximaal {count} tekens bevatten.', { count: 2048 })); el.value = DB.settings.appUrl || appBase(); return; }
  if (value) {
    try { const parsed = new URL(value); if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error('protocol'); }
    catch (_) { toast(tr('Voer een geldige http(s)-URL in.')); el.value = DB.settings.appUrl || appBase(); return; }
  }
  DB.settings.appUrl = value; save();
};
ACT.setShare = el => { DB.settings.share = el.checked; save(); if (el.checked) cloudSync(false); };
ACT.setNotify = async el => {
  if (el.checked) {
    if (!('Notification' in window)) { el.checked = false; return toast(tr('Meldingen niet ondersteund.')); }
    const p = await Notification.requestPermission();
    if (p !== 'granted') { el.checked = false; return toast(tr('Meldingen niet toegestaan.')); }
  }
  DB.settings.notify = el.checked; save();
};
function appBase() { return location.origin + location.pathname; }
function alarmIntent(r) {
  const [hh, mm] = r.time.split(':').map(Number);
  return 'intent:#Intent;action=android.intent.action.SET_ALARM;i.android.intent.extra.alarm.HOUR=' + hh + ';i.android.intent.extra.alarm.MINUTES=' + mm + ';S.android.intent.extra.alarm.MESSAGE=' + encodeURIComponent('Voedingsdagboek: ' + r.label) + ';end';
}
ACT.ics = () => {
  let base = appBase();
  try {
    const configured = new URL(DB.settings.appUrl || appBase());
    if (['https:', 'http:'].includes(configured.protocol)) base = configured.origin + configured.pathname;
  } catch (_) { /* Fall back to the currently running app URL. */ }
  const startKey = todayKey();
  const start = startKey.replace(/-/g, '');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const icalLine = (name, value, text = false) => {
    let content = String(value);
    if (text) content = content.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
    let line = name + ':', bytes = new TextEncoder().encode(line).length;
    for (const char of content) {
      const size = new TextEncoder().encode(char).length;
      if (bytes + size > 75) { line += '\r\n '; bytes = 1; }
      line += char; bytes += size;
    }
    return line + '\r\n';
  };
  let ics = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Voedingsdagboek//NL\r\nCALSCALE:GREGORIAN\r\n' +
    'BEGIN:VTIMEZONE\r\nTZID:Europe/Brussels\r\nBEGIN:DAYLIGHT\r\nTZOFFSETFROM:+0100\r\nTZOFFSETTO:+0200\r\nTZNAME:CEST\r\nDTSTART:19700329T020000\r\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU\r\nEND:DAYLIGHT\r\nBEGIN:STANDARD\r\nTZOFFSETFROM:+0200\r\nTZOFFSETTO:+0100\r\nTZNAME:CET\r\nDTSTART:19701025T030000\r\nRRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\n';
  for (const r of DB.reminders.filter(x => x.on)) {
    const t = r.time.replace(':', '') + '00';
    const [hh, mm] = r.time.split(':').map(Number);
    const endMinute = hh * 60 + mm + 5;
    const endDate = endMinute >= 1440 ? addDays(startKey, 1).replace(/-/g, '') : start;
    const endTime = endMinute % 1440;
    const end = pad(Math.floor(endTime / 60)) + pad(endTime % 60) + '00';
    const link = base + '#/checkin/' + r.id;
    ics += 'BEGIN:VEVENT\r\nUID:' + r.id + '-' + start + '@voedingsdagboek\r\nDTSTAMP:' + stamp + '\r\nDTSTART;TZID=Europe/Brussels:' + start + 'T' + t + '\r\nDTEND;TZID=Europe/Brussels:' + endDate + 'T' + end + '\r\nRRULE:FREQ=DAILY\r\nTRANSP:TRANSPARENT\r\nCLASS:PRIVATE\r\n' +
      icalLine('SUMMARY', tr('Check-in:') + ' ' + reminderDisplayLabel(r.label), true) +
      icalLine('DESCRIPTION', tr('Open je voedingsdagboek:') + ' ' + link, true) +
      icalLine('URL', link) +
      'BEGIN:VALARM\r\nACTION:DISPLAY\r\n' + icalLine('DESCRIPTION', reminderDisplayLabel(r.label), true) + 'TRIGGER:PT0M\r\nEND:VALARM\r\nEND:VEVENT\r\n';
  }
  ics += 'END:VCALENDAR\r\n';
  download('voedingsdagboek-herinneringen.ics', ics, 'text/calendar');
};
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
ACT.exportData = async () => {
  const name = 'voedingsdagboek-backup-' + todayKey() + '.json';
  const txt = exportJSON();
  const file = new File([txt], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); DB.settings.lastBackup = todayKey(); save(); return; } catch (e) { if (e.name === 'AbortError') return; } }
  download(name, txt, 'application/json'); DB.settings.lastBackup = todayKey(); save();
};
ACT.importFile = async el => {
  const f = el.files[0]; if (!f) return;
  try {
    if (f.size > 20 * 1024 * 1024) throw new Error(tr('Het bestand is groter dan 20 MB.'));
    const obj = JSON.parse(await f.text());
    const n = Object.keys(obj.days || {}).length;
    const mode = obj.kind === 'prep-update' ? 'merge' : Object.keys(DB.days).length && !confirm(trf('{count} dagen gevonden. OK = samenvoegen met wat er al staat, Annuleren = alles vervangen.', { count: n })) ? 'replace' : 'merge';
    if (mode === 'replace' && !confirm(tr('Zeker? Alles op deze gsm wordt vervangen.'))) return;
    importJSON(obj, mode); runMigrations(); toast(obj.kind === 'prep-update' ? trf('{count} mealpreps bijgewerkt.', { count: importJSON.lastUpdated || 0 }) : trf('{count} dagen ingelezen. Controleer even in het dagboek.', { count: n })); go(obj.kind === 'prep-update' ? '#/preps' : '#/');
  } catch (e) {
    console.warn('Import mislukt', e);
    alert(e && e.code === 'storage_quota' ? tr('Er is onvoldoende lokale opslagruimte voor deze import. Maak ruimte vrij of kies een kleinere back-up; je huidige dagboek is behouden.') : e && e.code === 'backup_validation' ? e.message : tr('Import mislukt. De back-up is ongeldig of bevat waarden buiten het toegestane bereik.'));
  }
  el.value = '';
};
ACT.importMd = async el => {
  const f = el.files[0]; if (!f) return;
  if (!DB.settings.apiKey) { el.value = ''; return alert(tr('Hiervoor is een API-sleutel nodig (Meer → AI). Zonder sleutel: importeer een .json-bestand.')); }
  if (f.size > 1024 * 1024) { el.value = ''; return alert(tr('Dit bestand is groter dan 1 MB. Splits het dagboek of gebruik een .json-back-up.')); }
  toast(tr('Dagboek wordt ingelezen… (kan een minuut duren)'));
  try { const obj = await aiImportMarkdown(await f.text()); importJSON(obj, 'merge'); toast(trf('{count} dagen ingelezen. Controleer even in het dagboek.', { count: Object.keys(obj.days || {}).length })); go('#/dagboek'); }
  catch (e) { console.warn('Markdown-import mislukt', e); alert(tr('Inlezen mislukt. Controleer het bestand en probeer opnieuw.')); }
  el.value = '';
};
ACT.redoIntake = () => go('#/intake/doel');
ACT.wipe = async () => { if (!confirm(tr('Alles op deze gsm wissen? Maak eerst een back-up.'))) return; if (!confirm(tr('Echt alles wissen?'))) return; if (DB.settings.pushEnabled && ACT.webPushDisable) await ACT.webPushDisable(); localStorage.removeItem(STORE_KEY); DB = defaultData(); go('#/intake'); };

/* ================= intake ================= */
let INTAKE = null;
function renderIntake(step) {
  if (!INTAKE) INTAKE = { profile: Object.assign({}, DB.profile), goals: Object.assign({}, DB.goals), reminders: JSON.parse(JSON.stringify(DB.reminders)), settings: { purposes: selectedPurposes() || [], homeFocus: DB.settings.homeFocus || 'balanced', palette: DB.settings.palette || 'forest', textSize: DB.settings.textSize || 'normal' }, weight: null };
  const I = INTAKE;
  let h = '';
  if (step === '1') {
    const lang = DB.settings.language || 'nl-BE';
    h = '<div class="card intake-language"><label class="fld"><span>' + tr('Kies eerst je taal') + '</span><select data-chg="language" aria-label="' + esc(tr('Taal')) + '"><option value="nl-BE"' + (lang === 'nl-BE' ? ' selected' : '') + '>' + tr('Nederlands') + '</option><option value="en-GB"' + (lang === 'en-GB' ? ' selected' : '') + '>' + tr('Engels') + '</option><option value="fr-FR"' + (lang === 'fr-FR' ? ' selected' : '') + '>' + tr('Frans') + '</option><option value="de-DE"' + (lang === 'de-DE' ? ' selected' : '') + '>' + tr('Duits') + '</option></select></label></div>' +
      '<div class="hero"><h1>' + tr('Voedingsdagboek') + '</h1><p>' + tr('Je persoonlijke dagboek wordt lokaal in deze browser bewaard en werkt ook offline. Delen met de community of AI gebeurt alleen wanneer je daar zelf voor kiest.') + '</p></div>' +
      '<div class="card"><h3>' + tr('Heb je al een dagboek?') + '</h3><p class="muted small">' + tr('Importeer het bestand dat je kreeg (.json). Dan staan je dagen, mealpreps, doelen en check-in-tijden er meteen in.') + '</p><label class="btn">' + tr('Dagboek importeren') + '<input type="file" accept=".json,application/json" hidden data-chg="importFile"></label></div>' +
      '<div class="card"><h3>' + tr('Nieuw beginnen') + '</h3><p class="muted small">' + tr('Een korte intake van 1 minuut: wie je bent, je doelen en wanneer je herinneringen wil.') + '</p><button class="btn ghost" data-act="intakeGo" data-s="doel">' + tr('Start intake') + '</button></div>' + installCard();
  } else if (step === 'doel') {
    h = header('Waarvoor gebruik je de app?', trf('Stap {n} van {total}', { n: 1, total: 5 })) + '<div class="card"><p class="small muted">' + tr('Vink aan wat voor jou belangrijk is. Vandaag toont dan alleen wat daarbij past. Je kunt dit later altijd aanpassen via Meer.') + '</p>' + purposeOptionsHtml(I.settings.purposes, 'intakePurpose') + '</div>' +
      '<button class="btn big" data-act="intakeGo" data-s="2">' + tr('Verder') + '</button><button class="link" data-act="intakeAllPurposes">' + tr('Ik weet het nog niet, toon alles') + '</button>';
  } else if (step === '2') {
    h = header('Over jou', trf('Stap {n} van {total}', { n: 2, total: 5 })) + '<div class="card"><div class="grid2">' +
      ifield('profile.name', 'Naam', I.profile.name, 'text') +
      '<label class="fld"><span>' + tr('Geslacht') + '</span><select data-chg="intakeSet" data-p="profile.sex"><option value="m"' + (I.profile.sex === 'm' ? ' selected' : '') + '>' + tr('man') + '</option><option value="v"' + (I.profile.sex === 'v' ? ' selected' : '') + '>' + tr('vrouw') + '</option></select></label>' +
      ifield('profile.age', 'Leeftijd', I.profile.age) + ifield('profile.heightCm', 'Lengte (cm)', I.profile.heightCm) + ifield('weight', 'Gewicht nu (kg, optioneel)', I.weight) +
      '<label class="fld"><span>' + tr('Activiteit') + '</span><select data-chg="intakeSet" data-p="profile.activity">' + [['zittend', 'zittend werk'], ['licht', 'licht actief'], ['matig', 'matig actief'], ['actief', 'zeer actief']].map(([v, l]) => '<option value="' + v + '"' + (I.profile.activity === v ? ' selected' : '') + '>' + tr(l) + '</option>').join('') + '</select></label></div>' +
      '<label class="fld"><span>' + tr('Wat moet de app weten? (medisch, werk, gewoontes, wat je wil bereiken)') + '</span><textarea rows="4" maxlength="4000" data-chg="intakeSet" data-p="profile.notes" placeholder="' + tr('bv. CPAP voor slaapapneu, bureauwerk, vaak honger \'s avonds') + '">' + esc(I.profile.notes || '') + '</textarea></label></div>' +
      '<button class="btn big" data-act="intakeGo" data-s="3">' + tr('Verder') + '</button>';
  } else if (step === '3') {
    const bmr = mifflin(I);
    const P = I.settings.purposes, all = !P.length, has = (...k) => all || k.some(x => P.includes(x));
    const foodish = has('food', 'mealprep');
    h = header('Je doelen', trf('Stap {n} van {total}', { n: 3, total: 5 })) + '<div class="card">' + (bmr && foodish ? '<p class="note">' + trf('Rustverbruik ≈ {rest} kcal per dag; onderhoud inclusief activiteit ≈ {bmr} kcal per dag. Dit zijn schattingen, geen metingen.', { rest: fmtNum(restingEnergy(I)), bmr: fmtNum(bmr) }) + '</p>' : '') + '<div class="grid2">' +
      (foodish ? ifield('goals.kcal', 'Kcal per dag', I.goals.kcal) + ifield('goals.protein', 'Eiwit (g)', I.goals.protein) + ifield('goals.fiber', 'Vezels (g)', I.goals.fiber) : '') + (has('food', 'wellbeing') ? ifield('goals.waterMl', 'Water (ml)', I.goals.waterMl) : '') +
      (has('movement', 'training') ? ifield('goals.stepsMin', 'Stappen min.', I.goals.stepsMin) + ifield('goals.stepsMax', 'Stappen max.', I.goals.stepsMax) : '') + (has('wellbeing') ? ifield('goals.sleepH', 'Slaap (u)', I.goals.sleepH) + ifield('goals.caffeineMax', 'Max. cafeïne (shots)', I.goals.caffeineMax) : '') + '</div>' +
      (all ? '' : '<p class="small muted">' + tr('We tonen alleen de doelen die passen bij wat je koos. De rest kun je later instellen via Meer.') + '</p>') + '</div>' +
      '<button class="btn big" data-act="intakeGo" data-s="4">' + tr('Verder') + '</button>';
  } else if (step === '4') {
    h = header('Je check-ins', trf('Stap {n} van {total}', { n: 4, total: 5 })) + '<div class="card"><p class="muted small">' + tr('Op deze momenten vraagt de app wat je at, dronk en hoe je je voelt. Je kan ze later altijd aanpassen.') + '</p>' +
      I.reminders.map((r, i) => '<div class="rem"><input type="checkbox" ' + (r.on ? 'checked' : '') + ' data-chg="intakeRem" data-f="on" data-i="' + i + '"><input type="time" value="' + r.time + '" data-chg="intakeRem" data-f="time" data-i="' + i + '"><span>' + esc(reminderDisplayLabel(r.label)) + '</span></div>').join('') + '</div>' +
      '<button class="btn big" data-act="intakeGo" data-s="5">' + tr('Verder') + '</button>';
  } else if (step === '5') {
    const S = I.settings;
    h = header('Maak de app persoonlijk', trf('Stap {n} van {total}', { n: 5, total: 5 }) + ' · ' + tr('optioneel')) + '<div class="card"><p>' + tr('Kies hoe de app eruitziet. Dit verandert alleen de weergave op dit toestel.') + '</p>' +
      '<label class="fld"><span>' + tr('Kleurthema') + '</span><select data-chg="intakePersonalize" data-p="palette">' + [['forest', 'Bosgroen'], ['ocean', 'Oceaanblauw'], ['plum', 'Pruim'], ['sunset', 'Zonsondergang'], ['slate', 'Leisteen'], ['berry', 'Bes'], ['lavender', 'Lavendel'], ['sand', 'Zand'], ['midnight', 'Middernachtblauw']].map(([v, l]) => '<option value="' + v + '"' + (S.palette === v ? ' selected' : '') + '>' + tr(l) + '</option>').join('') + '</select></label>' +
      '<label class="fld"><span>' + tr('Tekstgrootte') + '</span><select data-chg="intakePersonalize" data-p="textSize">' + [['compact', 'Compact'], ['normal', 'Standaard'], ['large', 'Groter']].map(([v, l]) => '<option value="' + v + '"' + (S.textSize === v ? ' selected' : '') + '>' + tr(l) + '</option>').join('') + '</select></label></div>' +
      '<button class="btn big" data-act="intakeDone">' + tr('Klaar, start het dagboek') + '</button><button class="link" data-act="intakeDone">' + tr('Overslaan en starten') + '</button>';
  }
  view().innerHTML = h;
  if (step === '1') runDiag();
}
function ifield(p, l, v, type) { const max = p === 'profile.name' ? 80 : null; return '<label class="fld"><span>' + tr(l) + '</span><input type="' + (type || 'number') + '" inputmode="' + (type ? 'text' : 'decimal') + '"' + (max ? ' maxlength="' + max + '"' : '') + ' value="' + (v === null || v === undefined ? '' : esc(v)) + '" data-chg="intakeSet" data-p="' + p + '"></label>'; }
ACT.intakeSet = el => {
  const parts = el.dataset.p.split('.');
  let v = el.value;
  if (el.type === 'number') {
    v = numericValue(el);
    const err = numericError(el.dataset.p, v, INTAKE);
    if (err) {
      const previous = parts.length === 1 ? INTAKE[parts[0]] : INTAKE[parts[0]][parts[1]];
      el.value = previous ?? ''; toast(err); return;
    }
  } else {
    const limit = el.dataset.p === 'profile.name' ? 80 : el.dataset.p === 'profile.notes' ? 4000 : 0;
    if (limit && v.length > limit) {
      el.value = INTAKE[parts[0]][parts[1]] || '';
      toast(trf('Tekst mag maximaal {count} tekens bevatten.', { count: limit })); return;
    }
  }
  if (parts.length === 1) INTAKE[parts[0]] = v; else INTAKE[parts[0]][parts[1]] = v;
};
ACT.intakeRem = el => {
  const r = INTAKE.reminders[el.dataset.i];
  if (el.type === 'checkbox') r.on = el.checked;
  else if (el.dataset.f === 'time' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(el.value)) { el.value = r.time; toast(tr('Voer een geldige tijd in.')); }
  else r[el.dataset.f] = el.value;
};
ACT.intakeGo = el => {
  if (el.dataset.s === '5' && INTAKE.reminders.some(r => !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time || ''))) { toast(tr('Voer een geldige tijd in.')); renderIntake('4'); return; }
  go('#/intake/' + el.dataset.s);
};
function restingEnergy(I) {
  const w = I.weight || I.profile.startWeight, hgt = I.profile.heightCm, a = I.profile.age;
  if (!w || !hgt || !a || !['m', 'v'].includes(I.profile.sex)) return null;
  return Math.round(10 * w + 6.25 * hgt - 5 * a + (I.profile.sex === 'v' ? -161 : 5));
}
function mifflin(I) {
  const w = I.weight || I.profile.startWeight, hgt = I.profile.heightCm, a = I.profile.age;
  if (!restingEnergy(I)) return null;
  const f = { zittend: 1.2, licht: 1.375, matig: 1.55, actief: 1.725 }[I.profile.activity] || 1.2;
  return Math.round(restingEnergy(I) * f / 10) * 10;
}
ACT.intakePurpose = el => {
  const set = new Set(INTAKE.settings.purposes);
  if (el.checked) set.add(el.dataset.k); else set.delete(el.dataset.k);
  INTAKE.settings.purposes = PURPOSE_KEYS.filter(k => set.has(k));
  if (INTAKE.settings.purposes.length) purposeReminders(INTAKE.reminders, INTAKE.settings.purposes);
};
ACT.intakeAllPurposes = () => { INTAKE.settings.purposes = []; for (const r of INTAKE.reminders) if (MEAL_REMINDER_KINDS.includes(r.kind) || r.kind === 'dag') r.on = true; go('#/intake/2'); };
ACT.intakePersonalize = el => { INTAKE.settings[el.dataset.p] = el.value; applyPersonalSettings(); };
ACT.intakeDone = () => {
  if (!Array.isArray(INTAKE.reminders) || INTAKE.reminders.some(r => !r || !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time || '') || typeof r.label !== 'string' || !r.label.trim())) { toast(tr('Controleer de naam en tijd van elke herinnering.')); go('#/intake/4'); return; }
  DB.profile = INTAKE.profile; DB.goals = INTAKE.goals; DB.reminders = INTAKE.reminders.sort((a, b) => a.time.localeCompare(b.time));
  applyPurposeSettings(INTAKE.settings.purposes.length ? INTAKE.settings.purposes : null); DB.settings.palette = INTAKE.settings.palette; DB.settings.textSize = INTAKE.settings.textSize;
  if (INTAKE.weight) { DB.profile.startWeight = INTAKE.weight; const d = getDay(todayKey(), true); if (!isNum(d.weight)) d.weight = INTAKE.weight; }
  DB.intakeDone = true; save(); INTAKE = null;
  toast(tr('Klaar! Zet nu je herinneringen op je gsm via Meer.'));
  go('#/');
};

/* ================= meldingen terwijl de app open is ================= */
const NOTIFIED = {};
function tickReminders() {
  if (!DB.settings.notify || !('Notification' in window) || Notification.permission !== 'granted') return;
  const k = todayKey(), t = nowTime(), day = getDay(k);
  for (const r of DB.reminders.filter(x => x.on)) {
    const key = k + r.id;
    if (r.time === t && !NOTIFIED[key] && !(day && day.done && day.done[r.id])) {
      NOTIFIED[key] = true;
      navigator.serviceWorker && navigator.serviceWorker.ready.then(reg => reg.showNotification(tr('Check-in:') + ' ' + reminderDisplayLabel(r.label), { body: tr('Tik om in te vullen.'), tag: key, icon: 'icons/icon-192.png', data: { url: appBase() + '#/checkin/' + r.id } }));
    }
  }
}

/* ================= start ================= */
const APP_VERSION = '1.23.0';
function boot() {
  flushPushCleanup();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').then(() => refreshWebPushSchedule(true)).catch(e => console.warn(e));
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
  const off = $('#offline');
  const upd = () => { off.hidden = navigator.onLine; };
  window.addEventListener('online', upd); window.addEventListener('offline', upd); upd();
  setInterval(tickReminders, 20000);
  window.addEventListener('online', () => cloudSync(true));
  try { runMigrations(); } catch (e) { console.warn('migratie', e); }
  try { if (dedupeLocal()) save(); } catch (e) { console.warn(e); }
  setTimeout(() => { checkMembership().then(checkAdmin); cloudSync(true); }, 1500);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && (location.hash === '' || location.hash === '#/')) render(); });
  render();
}
window.addEventListener("DOMContentLoaded", boot);
