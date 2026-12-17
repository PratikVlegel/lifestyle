/* Gegevensveiligheid: herstelscherm, meerdere tabbladen, back-upherinnering en opslagruimte. */
'use strict';

const BACKUP_EVERY_DAYS = 30, BACKUP_SNOOZE_DAYS = 7, BACKUP_MIN_DAYS = 7;

/* ---------- beschadigd dagboek ---------- */
function renderRecovery(msg) {
  $('nav.tabs').hidden = true;
  $('#feedbackPet').hidden = true;
  view().innerHTML = header('Je dagboek kon niet geladen worden', '') +
    '<div class="card"><p>' + tr('Er is niets gewist. De app schrijft niets weg tot jij kiest wat er moet gebeuren.') + '</p>' +
    (msg ? '<p class="note">' + esc(msg) + '</p>' : '') +
    '<button class="btn" data-act="rescueDownload">' + tr('1. Bewaar de ruwe gegevens') + '</button>' +
    '<p class="muted small">' + tr('Bewaar dit bestand eerst. Daarmee kunnen je gegevens later nog hersteld worden.') + '</p>' +
    '<label class="btn ghost">' + tr('2. Zet een back-up terug') + '<input type="file" accept=".json,application/json" hidden data-chg="rescueImport"></label>' +
    '<p><button class="link danger" data-act="rescueReset">' + tr('Leeg beginnen') + '</button></p></div>';
}
ACT.rescueDownload = () => {
  const raw = localStorage.getItem(RESCUE_KEY) || localStorage.getItem(STORE_KEY) || '';
  download('voedingsdagboek-ruw-' + todayKey() + '.txt', raw, 'text/plain');
};
ACT.rescueImport = async el => {
  const file = el.files[0]; if (!file) return;
  try {
    if (file.size > 20 * 1024 * 1024) throw new Error(tr('Het bestand is groter dan 20 MB.'));
    const data = JSON.parse(await file.text());
    LOAD_FAILED = false;
    try { importJSON(data, 'replace'); } catch (e) { LOAD_FAILED = true; throw e; }
    $('nav.tabs').hidden = false;
    go('#/');
  } catch (e) { console.warn('herstel', e); renderRecovery(tr('Dit bestand kon niet teruggezet worden. Kies een .json-back-up van deze app.')); }
};
ACT.rescueReset = () => {
  if (!confirm(tr('Zeker? Het onleesbare dagboek wordt vervangen door een leeg dagboek.'))) return;
  LOAD_FAILED = false; DB = defaultData(); save(); go('#/');
};

/* ---------- meerdere tabbladen ----------
   Elk tabblad houdt het hele dagboek in het geheugen. Zonder dit overschreef een ouder tabblad
   bij zijn volgende save() alles wat intussen elders was ingevuld. */
window.addEventListener('storage', e => {
  if (e.key !== STORE_KEY) return;
  // Gewist in een ander tabblad: niet terugschrijven wat net verwijderd is.
  if (!e.newValue) { DB = defaultData(); LOAD_FAILED = false; closeSheet(); render(); return; }
  try { DB = migrate(JSON.parse(e.newValue)); LOAD_FAILED = false; }
  catch (err) { console.warn('wijziging uit ander tabblad', err); return; }
  if (!$('#sheet').hidden) return;
  // Alleen overzichtsschermen hertekenen; op invoerschermen blijft staan wat je aan het typen bent.
  const page = location.hash.replace(/^#\/?/, '').split('/')[0];
  if (['', 'dagboek', 'inzicht', 'kpi', 'preps', 'week'].includes(page)) render();
});

/* ---------- back-upherinnering ---------- */
function daysSince(k) { return Math.round((parseKey(todayKey()) - parseKey(k)) / 86400000); }
function backupDue() {
  if (Object.keys(DB.days).length < BACKUP_MIN_DAYS) return false;
  const snoozed = DB.settings.backupSnooze;
  if (isDateKey(snoozed) && daysSince(snoozed) < BACKUP_SNOOZE_DAYS) return false;
  return !isDateKey(DB.settings.lastBackup) || daysSince(DB.settings.lastBackup) >= BACKUP_EVERY_DAYS;
}
function backupHomeCard() {
  if (!backupDue()) return '';
  const last = DB.settings.lastBackup;
  return '<div class="card"><b>' + tr('Tijd voor een back-up') + '</b><p class="small">' +
    (isDateKey(last) ? trf('Je laatste back-up is {count} dagen oud.', { count: daysSince(last) }) : tr('Je hebt nog geen back-up.')) + ' ' +
    trf('Je dagboek ({count} dagen) staat alleen in deze browser.', { count: Object.keys(DB.days).length }) +
    '</p><div class="inrow wrap"><button class="btn" data-act="backupNow">' + tr('Back-up maken') + '</button><button class="link" data-act="backupLater">' + tr('Over een week') + '</button></div></div>';
}
ACT.backupNow = async () => { await ACT.exportData(); render(); };
ACT.backupLater = () => { DB.settings.backupSnooze = todayKey(); save(); render(); };

/* ---------- opslagruimte ---------- */
const STORAGE_BUDGET_CHARS = 5 * 1024 * 1024; // gangbare localStorage-limiet per site
function storageUse() {
  let chars = 0;
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); chars += k.length + (localStorage.getItem(k) || '').length; } }
  catch (_) { return null; }
  return { chars, pct: Math.min(100, Math.round(chars / STORAGE_BUDGET_CHARS * 100)) };
}
function storageCard() {
  const use = storageUse(); if (!use) return '';
  const last = DB.settings.lastBackup;
  return '<div class="card"><h3>' + tr('Opslag op dit toestel') + '</h3><div class="meter" role="img" aria-label="' + use.pct + '%"><i style="width:' + Math.max(1, use.pct) + '%"></i></div><p class="small">' +
    trf('Ongeveer {pct}% van de beschikbare ruimte gebruikt.', { pct: use.pct }) + ' ' +
    (isDateKey(last) ? trf('Laatste back-up: {date}.', { date: fmtDay(last) }) : tr('Je hebt nog geen back-up.')) + '</p>' +
    (use.pct >= 75 ? '<p class="note">' + tr('De opslag raakt vol. Foto’s bij mealpreps nemen het meeste plaats in. Maak een back-up en verwijder foto’s die je niet meer nodig hebt.') + '</p>' : '') + '</div>';
}

/* ---------- nieuwe versie ----------
   Een geïnstalleerde app of een tabblad dat dagen openstaat bleef op de oude code draaien.
   De nieuwe service worker neemt meteen over (skipWaiting); dan tonen we een knop om te vernieuwen.
   Niet automatisch herladen: dan zou een half ingevulde check-in verloren gaan. */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  let swHadController = !!navigator.serviceWorker.controller, swLastCheck = Date.now();
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!swHadController) { swHadController = true; return; } // eerste installatie, geen update
    showUpdateBanner();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - swLastCheck < 3600000) return;
    swLastCheck = Date.now();
    navigator.serviceWorker.getRegistration().then(r => r && r.update()).catch(() => { });
  });
}
function showUpdateBanner() {
  if (document.getElementById('updateBanner')) return;
  const el = document.createElement('div');
  el.id = 'updateBanner'; el.setAttribute('role', 'status');
  el.innerHTML = '<span>' + esc(tr('Er is een nieuwe versie van de app.')) + '</span><button class="btn small" data-act="appReload">' + esc(tr('Vernieuwen')) + '</button><button class="iconbtn" data-act="appReloadLater" aria-label="' + esc(tr('Later')) + '">×</button>';
  document.body.appendChild(el);
}
ACT.appReload = () => location.reload();
ACT.appReloadLater = () => { const el = document.getElementById('updateBanner'); if (el) el.remove(); };
