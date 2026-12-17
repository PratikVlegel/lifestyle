/* UX-laag (vd-1.23.0): minder tekstmuren, compacte instellingen, één slimme herinnering.
   Werkt op de HTML die de schermen al maken, dus op elke taal en zonder de teksten zelf te herschrijven. */
'use strict';

/* ---------- lange alinea's inkorten ----------
   Toon de eerste zin; de rest komt achter "meer". Gebruikerstekst, formulieren, AI-antwoorden en
   het afdrukbare rapport blijven volledig. */
const CLAMP_MIN_WORDS = 30;
const CLAMP_SKIP_ROUTES = new Set(['rapport', 'intake', 'feedback', 'feedback-admin', 'uitnodigen']);
const CLAMP_SKIP = '.no-clamp, #aiout, .feedback-row, label, button, a.btn, table, .ai-disclosure, .recovery, details.ai-hist, .goal-verdict';
const CLAMP_ALLOWED_CHILDREN = new Set(['B', 'STRONG', 'EM', 'I', 'BR', 'SPAN']);

function uxRoute() { return location.hash.replace(/^#\/?/, '').split('/')[0] || 'home'; }

function clampLongText(root) {
  if (!root || CLAMP_SKIP_ROUTES.has(uxRoute()) || LOAD_FAILED) return;
  root.querySelectorAll('p, small, div.small').forEach(el => {
    if (el.dataset.clamp || el.closest(CLAMP_SKIP)) return;
    if ([...el.children].some(c => !CLAMP_ALLOWED_CHILDREN.has(c.tagName) || c.classList.contains('clamp-more'))) return;
    const words = el.textContent.trim().split(/\s+/).length;
    if (words <= CLAMP_MIN_WORDS) return;
    el.dataset.clamp = '1';
    splitAfterFirstSentence(el);
  });
}
function splitAfterFirstSentence(el) {
  // Loop over de tekstknopen tot er minstens 10 woorden staan en een zin eindigt; daar knippen.
  let count = 0;
  const nodes = [...el.childNodes];
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.nodeType !== Node.TEXT_NODE) { count += (node.textContent || '').split(/\s+/).filter(Boolean).length; continue; }
    const text = node.nodeValue;
    const re = /[.!?:;](?=\s)/g;
    let m, cut = -1, wordsBefore = count;
    while ((m = re.exec(text))) {
      const upto = wordsBefore + text.slice(0, m.index).split(/\s+/).filter(Boolean).length;
      if (upto >= 10) { cut = m.index + 1; break; }
    }
    if (cut < 0 && count + text.split(/\s+/).filter(Boolean).length > 26) {
      // Geen zinseinde gevonden: na ongeveer 22 woorden knippen.
      const parts = text.split(/(\s+)/); let w = count, pos = 0;
      for (const part of parts) { if (part.trim()) w++; pos += part.length; if (w >= 22) break; }
      cut = pos;
    }
    if (cut > 0 && cut < text.trim().length) {
      const rest = document.createElement('span');
      rest.className = 'clamp-rest'; rest.hidden = true;
      rest.appendChild(document.createTextNode(text.slice(cut)));
      node.nodeValue = text.slice(0, cut);
      for (const later of nodes.slice(i + 1)) rest.appendChild(later);
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'clamp-more'; btn.dataset.act = 'clampToggle';
      btn.textContent = tr('meer'); btn.setAttribute('aria-expanded', 'false');
      el.append(' ', btn, rest);
      return;
    }
    count += text.split(/\s+/).filter(Boolean).length;
  }
}
ACT.clampToggle = (btn, e) => {
  if (e) e.stopPropagation();
  const rest = btn.parentElement.querySelector(':scope > .clamp-rest');
  if (!rest) return;
  rest.hidden = !rest.hidden;
  btn.textContent = tr(rest.hidden ? 'meer' : 'minder');
  btn.setAttribute('aria-expanded', String(!rest.hidden));
};

/* ---------- Meer: instellingen als inklapbare groepen ----------
   De open groepen blijven open als het scherm opnieuw tekent (na elke instelling). */
const FOLD_OPEN = new Set();
function foldSettings(root) {
  if (uxRoute() !== 'meer' || !root) return;
  // Losse doorklik-kaarten bovenaan bundelen tot één compact menu.
  const links = [...root.querySelectorAll(':scope > a.card')];
  if (links.length) {
    const menu = document.createElement('nav');
    menu.className = 'card menu-list'; menu.setAttribute('aria-label', tr('Snel naar'));
    links[0].before(menu);
    for (const a of links) {
      const title = a.querySelector('b'), desc = a.querySelector('p');
      a.className = 'menu-row';
      a.innerHTML = '<span><b>' + esc(title ? title.textContent : '') + '</b>' + (desc ? '<small>' + esc(desc.textContent) + '</small>' : '') + '</span><span class="chev" aria-hidden="true">›</span>';
      menu.appendChild(a);
    }
  }
  root.querySelectorAll(':scope > .card:not(.menu-list)').forEach(card => {
    const head = card.querySelector(':scope > h3, :scope > h2');
    if (!head || card.tagName === 'DETAILS') return;
    const key = head.textContent.trim();
    const det = document.createElement('details');
    det.className = card.className + ' fold';
    det.open = FOLD_OPEN.has(key);
    const sum = document.createElement('summary');
    sum.innerHTML = '<span>' + esc(key) + '</span>';
    det.appendChild(sum);
    head.remove();
    while (card.firstChild) det.appendChild(card.firstChild);
    det.addEventListener('toggle', () => { det.open ? FOLD_OPEN.add(key) : FOLD_OPEN.delete(key); });
    card.replaceWith(det);
  });
}

/* ---------- één slimme herinnering op Vandaag ----------
   Hooguit één kaart, alleen als er echt iets ontbreekt, en wegklikbaar voor vandaag. Geen gewicht-nudges. */
function nudgeHomeCard() {
  const today = todayKey(), y = addDays(today, -1), S = DB.settings;
  const dismissed = S.nudgeDismissed && S.nudgeDismissed.date === today ? S.nudgeDismissed.keys || [] : [];
  const recentActive = rangeKeys(addDays(today, -2), 6).filter(k => dayHasDiaryContent(DB.days[k])).length;
  const todayDay = DB.days[today] || {};
  const unknown = (todayDay.meals || []).filter(m => !isNum(m.kcal) && !m.skipped).length;
  const hour = new Date().getHours();
  const options = [];
  if (recentActive >= 3 && !dayHasDiaryContent(DB.days[y]) && hour >= 9) options.push({ key: 'yesterday', text: tr('Gisteren staat nog leeg. Iets vergeten te noteren?'), act: '<a class="btn small" href="#/dag/' + y + '">' + tr('Gisteren aanvullen') + '</a>' });
  if (unknown) options.push({ key: 'kcal', text: trf(unknown === 1 ? '{count} maaltijd van vandaag heeft nog geen kcal.' : '{count} maaltijden van vandaag hebben nog geen kcal.', { count: unknown }), act: '<a class="btn small" href="#/dag/' + today + '">' + tr('Aanvullen') + '</a>' });
  const odd = implausibleEntry([today, y]);
  if (odd) options.unshift({ key: 'check-' + odd.day + '-' + odd.field, text: odd.text, act: '<a class="btn small" href="#/dag/' + odd.day + '">' + tr('Bekijken') + '</a>' });
  const n = options.find(o => !dismissed.includes(o.key));
  if (!n) return '';
  return '<div class="card nudge" role="status"><p>' + esc(n.text) + '</p><div class="inrow">' + n.act + '<button class="link" data-act="nudgeDismiss" data-k="' + n.key + '">' + tr('Niet nu') + '</button></div></div>';
}
/* "Klopt dit?": een tikfout (3500 i.p.v. 350 kcal, 8,5 i.p.v. 85 kg) vertekent weken aan gemiddelden. */
function implausibleEntry(dayKeys) {
  for (const k of dayKeys) {
    const d = DB.days[k]; if (!d) continue;
    const when = k === todayKey() ? tr('vandaag') : tr('gisteren');
    for (const m of d.meals || []) if (isNum(m.kcal) && m.kcal > 2500) return { day: k, field: 'kcal' + m.id, text: trf('Klopt {kcal} kcal voor "{meal}" ({when})?', { kcal: fmtNum(m.kcal), meal: String(m.desc || tr('maaltijd')).slice(0, 40), when }) };
    if (isNum(d.sleepH) && (d.sleepH > 14 || d.sleepH < 2)) return { day: k, field: 'sleep', text: trf('Klopt {hours} uur slaap ({when})?', { hours: fmtNum(d.sleepH, 1), when }) };
    if (isNum(d.waterMl) && d.waterMl > 6000) return { day: k, field: 'water', text: trf('Klopt {liters} liter water ({when})?', { liters: fmtNum(d.waterMl / 1000, 1), when }) };
    if (isNum(d.steps) && d.steps > 60000) return { day: k, field: 'steps', text: trf('Klopt {steps} stappen ({when})?', { steps: fmtNum(d.steps), when }) };
    if (isNum(d.weight)) {
      for (let i = 1; i <= 4; i++) {
        const prev = DB.days[addDays(k, -i)];
        if (prev && isNum(prev.weight)) { if (Math.abs(d.weight - prev.weight) > 3) return { day: k, field: 'weight', text: trf('Je weging van {when} ({kg} kg) wijkt sterk af van de vorige ({prev} kg). Tikfout?', { when, kg: fmtNum(d.weight, 1), prev: fmtNum(prev.weight, 1) }) }; break; }
      }
    }
  }
  return null;
}
ACT.nudgeDismiss = el => {
  const today = todayKey(), S = DB.settings;
  if (!S.nudgeDismissed || S.nudgeDismissed.date !== today) S.nudgeDismissed = { date: today, keys: [] };
  S.nudgeDismissed.keys.push(el.dataset.k); save(); render();
};

/* ---------- na elke schermwissel ---------- */
(function watchView() {
  const target = document.getElementById('view');
  if (!target || typeof MutationObserver === 'undefined') return;
  let busy = false;
  new MutationObserver(() => {
    if (busy) return;
    busy = true;
    queueMicrotask(() => { try { foldSettings(target); clampLongText(target); } finally { busy = false; } });
  }).observe(target, { childList: true, subtree: true });
})();

/* Fitnessmaatje schuift weg terwijl je naar beneden scrolt en komt terug bij omhoog scrollen of stilstaan,
   zodat het niet over kaarten en knoppen blijft hangen. */
(function petAutoHide() {
  let lastY = window.scrollY, timer = 0;
  window.addEventListener('scroll', () => {
    const pet = document.getElementById('feedbackPet');
    if (!pet) return;
    const y = window.scrollY;
    pet.classList.toggle('away', y > lastY + 4);
    lastY = y;
    clearTimeout(timer);
    timer = setTimeout(() => pet.classList.remove('away'), 1200);
  }, { passive: true });
})();
