/* Appfeedback: lokale wachtrij, serverbevestiging en privé beheerinbox. */
'use strict';

const FEEDBACK_QUEUE_KEY = 'vd-feedback-queue-v1';
const FEEDBACK_RECEIPTS_KEY = 'vd-feedback-receipts-v1';
let FEEDBACK_SOURCE = '', FEEDBACK_TEXT = '', FEEDBACK_KIND = 'idee', FEEDBACK_SENDING = false;
let FEEDBACK_ADMIN_ROWS = [];
let FEEDBACK_ADMIN_VIEW = 'actief';
const feedbackQueue = () => { try { const q = JSON.parse(localStorage.getItem(FEEDBACK_QUEUE_KEY) || '[]'); return Array.isArray(q) ? q.slice(0, 20) : []; } catch (_) { return []; } };
const feedbackReceipts = () => { try { const rows = JSON.parse(localStorage.getItem(FEEDBACK_RECEIPTS_KEY) || '[]'); return Array.isArray(rows) ? rows.slice(0, 20) : []; } catch (_) { return []; } };
function saveFeedbackQueue(q) { try { localStorage.setItem(FEEDBACK_QUEUE_KEY, JSON.stringify(q)); return true; } catch (_) { toast(tr('Opslaan op dit toestel is mislukt. Kopieer je tekst en probeer opnieuw.')); return false; } }
function saveFeedbackReceipt(row) {
  try { localStorage.setItem(FEEDBACK_RECEIPTS_KEY, JSON.stringify([row, ...feedbackReceipts().filter(x => x.id !== row.id)].slice(0, 20))); return true; }
  catch (_) { return false; }
}
function feedbackPet() { return '<span class="pet-face" aria-hidden="true"><i></i><i></i><b></b></span>'; }
function feedbackStatus(s) { return tr({ ontvangen: 'Ontvangen', in_behandeling: 'In behandeling', afgehandeld: 'Afgehandeld' }[s] || 'Ontvangen'); }
function feedbackRow(row, pending) {
  return '<article class="card feedback-row"><div class="inrow wrap"><b>' + esc(tr({ vraag: 'Vraag', bug: 'Bug', idee: 'Idee' }[row.kind] || row.kind)) + '</b><span class="pill">' + (pending ? tr('Wacht op verbinding') : feedbackStatus(row.status)) + '</span></div>' +
    '<p>' + esc(row.message) + '</p><small class="muted">' + esc(new Date(row.created_at).toLocaleString(currentLocale())) + (row.page ? ' · ' + esc(row.page) : '') + '</small>' +
    (row.admin_reply ? '<p class="note"><b>' + tr('Antwoord') + ':</b> ' + esc(row.admin_reply) + '</p>' : '') + '</article>';
}
function renderAppFeedback() {
  const pending = feedbackQueue();
  let h = header('Fitnessmaatje', 'Feedback over de app', true);
  h += '<div class="card feedback-intro">' + feedbackPet() + '<div><b>' + tr('Vertel me wat er niet goed loopt.') + '</b><p class="small">' + tr('Ik verzamel je vraag, bug of idee voor de beheerder. Ik geef geen automatisch antwoord. Alleen een serverbevestiging krijgt de status Ontvangen.') + '</p></div></div>';
  h += '<div class="card"><label class="fld"><span>' + tr('Wat wil je melden?') + '</span><select id="feedbackKind">' + [['idee','Idee'],['bug','Bug'],['vraag','Vraag']].map(([value,label]) => '<option value="' + value + '"' + (FEEDBACK_KIND === value ? ' selected' : '') + '>' + tr(label) + '</option>').join('') + '</select></label>' +
    '<label class="fld"><span>' + tr('Je bericht') + '</span><textarea id="feedbackText" maxlength="2000" rows="5" placeholder="' + esc(tr('Wat gebeurde er? Wat had je verwacht?')) + '">' + esc(FEEDBACK_TEXT) + '</textarea></label>' +
    '<p class="muted small">' + tr('Schrijf geen wachtwoorden of gevoelige dagboekgegevens. Je bericht en de huidige app-pagina gaan naar Supabase; je dagboek zelf blijft lokaal.') + '</p>' +
    '<button class="btn" data-act="feedbackSend"' + (FEEDBACK_SENDING ? ' disabled' : '') + '>' + tr('Versturen') + '</button></div>';
  h += '<h2 class="sec">' + tr('Mijn meldingen') + '</h2><div id="feedbackList">' + pending.map(x => feedbackRow(x, true)).join('') + feedbackReceipts().map(x => feedbackRow(x, false)).join('') + '<p class="muted">' + tr('Laden…') + '</p></div>';
  view().innerHTML = h;
  loadFeedbackHistory();
}
ACT.feedbackOpen = () => { FEEDBACK_SOURCE = location.hash.slice(0, 120); go('#/feedback'); };
window.addEventListener('hashchange', e => {
  if (location.hash === '#/feedback' && e.oldURL) FEEDBACK_SOURCE = new URL(e.oldURL).hash.slice(0, 120);
});
document.addEventListener('input', e => { if (e.target.id === 'feedbackText') FEEDBACK_TEXT = e.target.value; });
document.addEventListener('change', e => { if (e.target.id === 'feedbackKind') FEEDBACK_KIND = e.target.value; });
ACT.feedbackSend = async el => {
  const message = ($('#feedbackText')?.value || '').trim();
  if (!message) return toast(tr('Schrijf eerst je bericht.'));
  if (message.length > 2000) return toast(tr('Je bericht is te lang.'));
  const q = feedbackQueue();
  if (q.length >= 20) return toast(tr('Er wachten al 20 meldingen op verzending. Verbind eerst met internet.'));
  const row = { id: crypto.randomUUID(), kind: FEEDBACK_KIND, message, page: FEEDBACK_SOURCE, created_at: new Date().toISOString() };
  if (!saveFeedbackQueue(q.concat(row))) return;
  FEEDBACK_TEXT = ''; el.disabled = true;
  renderAppFeedback();
  await flushFeedbackQueue();
};
async function flushFeedbackQueue() {
  if (FEEDBACK_SENDING || !navigator.onLine || !cloudReady() || !DB.settings.member) return;
  FEEDBACK_SENDING = true;
  try {
    await ensureSession();
    for (const row of feedbackQueue()) {
      const id = await sb('/rest/v1/rpc/submit_app_feedback', { method: 'POST', body: { p_id: row.id, p_kind: row.kind, p_message: row.message, p_page: row.page } });
      if (id !== row.id) throw new Error('Geen ontvangstbevestiging');
      if (!saveFeedbackReceipt({ ...row, status: 'ontvangen' })) break;
      if (!saveFeedbackQueue(feedbackQueue().filter(x => x.id !== row.id))) break;
    }
  } catch (e) { console.warn('feedback verzenden', e); }
  finally { FEEDBACK_SENDING = false; if (location.hash === '#/feedback') renderAppFeedback(); }
}
async function loadFeedbackHistory() {
  const target = $('#feedbackList'); if (!target) return;
  const pending = feedbackQueue();
  let rows = [], failed = false;
  if (navigator.onLine && cloudReady() && DB.settings.member) {
    try { await ensureSession(); rows = await sb('/rest/v1/app_feedback?select=id,kind,message,page,status,admin_reply,created_at&order=created_at.desc&limit=50', {}); }
    catch (e) { failed = true; console.warn('feedback ophalen', e); }
  }
  if (!target.isConnected) return;
  const known = new Set(rows.map(x => x.id));
  const receipts = feedbackReceipts().filter(x => !known.has(x.id));
  target.innerHTML = pending.map(x => feedbackRow(x, true)).join('') + receipts.map(x => feedbackRow(x, false)).join('') + rows.map(x => feedbackRow(x, false)).join('') +
    (failed ? '<p class="note">' + tr('De servergeschiedenis kon niet geladen worden. Probeer later opnieuw.') + '</p>' : '') +
    (!failed && !pending.length && !receipts.length && !rows.length ? '<p class="card muted">' + tr('Nog geen meldingen.') + '</p>' : '') +
    (pending.length ? '<button class="btn ghost" data-act="feedbackRetry">' + tr('Opnieuw verzenden') + '</button>' : '');
}
ACT.feedbackRetry = () => flushFeedbackQueue();

async function renderFeedbackAdmin() {
  if (!DB.settings.admin) { view().innerHTML = header('Meldingen', '', true) + '<p class="note">' + tr('Alleen beheerders kunnen dit zien.') + '</p>'; return; }
  FEEDBACK_ADMIN_ROWS = [];
  view().innerHTML = header('Appmeldingen', 'Privé inbox', true) + '<div class="inrow wrap"><button class="btn ' + (FEEDBACK_ADMIN_VIEW === 'actief' ? '' : 'ghost') + '" data-act="feedbackAdminView" data-view="actief">' + tr('Actief') + '</button><button class="btn ' + (FEEDBACK_ADMIN_VIEW === 'archief' ? '' : 'ghost') + '" data-act="feedbackAdminView" data-view="archief">' + tr('Afgehandeld') + '</button><button class="btn ghost" data-act="feedbackExport">' + tr('Exporteer meldingen') + '</button></div><p class="muted small">' + tr('De export bevat de maximaal 100 getoonde meldingen. Deel het bestand alleen met iemand die deze feedback mag lezen.') + '</p><div id="feedbackAdminList"><p class="muted">' + tr('Laden…') + '</p></div>';
  const target = $('#feedbackAdminList');
  try {
    await ensureSession();
    const statusFilter = FEEDBACK_ADMIN_VIEW === 'archief' ? 'status=eq.afgehandeld' : 'status=in.(ontvangen,in_behandeling)';
    const rows = await sb('/rest/v1/app_feedback?select=id,kind,message,page,status,admin_reply,created_at&' + statusFilter + '&order=created_at.desc&limit=100', {});
    if (!target.isConnected) return;
    FEEDBACK_ADMIN_ROWS = rows;
    target.innerHTML = rows.length ? rows.map(row => '<article class="card feedback-row"><div class="inrow wrap"><b>' + esc(tr({ vraag: 'Vraag', bug: 'Bug', idee: 'Idee' }[row.kind] || row.kind)) + '</b><span class="pill">' + feedbackStatus(row.status) + '</span></div><p>' + esc(row.message) + '</p><small class="muted">' + esc(new Date(row.created_at).toLocaleString(currentLocale())) + (row.page ? ' · ' + esc(row.page) : '') + '</small><label class="fld"><span>' + tr('Status') + '</span><select data-feedback-status="' + row.id + '">' + [['ontvangen','Ontvangen'],['in_behandeling','In behandeling'],['afgehandeld','Afgehandeld']].map(([v,l]) => '<option value="' + v + '"' + (row.status === v ? ' selected' : '') + '>' + tr(l) + '</option>').join('') + '</select></label><label class="fld"><span>' + tr('Antwoord (optioneel)') + '</span><textarea maxlength="2000" rows="2" data-feedback-reply="' + row.id + '">' + esc(row.admin_reply || '') + '</textarea></label><button class="btn ghost" data-act="feedbackAdminSave" data-id="' + row.id + '">' + tr('Status bewaren') + '</button></article>').join('') : '<p class="card muted">' + tr(FEEDBACK_ADMIN_VIEW === 'archief' ? 'Nog geen afgehandelde meldingen.' : 'Geen actieve meldingen.') + '</p>';
  } catch (e) { console.warn('feedback beheer', e); if (target.isConnected) target.innerHTML = '<p class="note">' + tr('Laden is mislukt. Controleer de verbinding.') + '</p>'; }
}
ACT.feedbackAdminView = el => { if (!DB.settings.admin || !['actief', 'archief'].includes(el.dataset.view)) return; FEEDBACK_ADMIN_VIEW = el.dataset.view; renderFeedbackAdmin(); };
ACT.feedbackAdminSave = async el => {
  const id = el.dataset.id, status = document.querySelector('[data-feedback-status="' + id + '"]')?.value;
  const reply = document.querySelector('[data-feedback-reply="' + id + '"]')?.value.trim() || null;
  if (!['ontvangen','in_behandeling','afgehandeld'].includes(status) || (reply && reply.length > 2000)) return;
  el.disabled = true;
  try { const rows = await sb('/rest/v1/app_feedback?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: { status, admin_reply: reply, updated_at: new Date().toISOString() } }); if (!Array.isArray(rows) || rows.length !== 1) throw new Error('Geen bijgewerkte melding'); toast(tr('Bewaard')); renderFeedbackAdmin(); }
  catch (e) { console.warn('feedback status', e); toast(tr('Opslaan is mislukt. Probeer opnieuw.')); el.disabled = false; }
};
ACT.feedbackExport = () => {
  if (!DB.settings.admin || !FEEDBACK_ADMIN_ROWS.length) return toast(tr('Geen meldingen om te exporteren.'));
  download('appmeldingen-' + todayKey() + '.json', JSON.stringify(FEEDBACK_ADMIN_ROWS, null, 2), 'application/json');
};
window.addEventListener('online', flushFeedbackQueue);
setTimeout(() => { if (feedbackQueue().length) flushFeedbackQueue(); }, 2500);
