/* Persoonlijke doelverkenner en voortgang. Alle berekeningen blijven lokaal en zijn schattingen. */
'use strict';

const GOAL_KCAL_PER_KG = 7700;
const GOAL_MAX_DEFICIT = 750;   // kcal per dag
const GOAL_MAX_WEEKLY_KG = 0.9;
const GOAL_EASY_DEFICIT = 500;  // voorstel voor een haalbare datum
const GOAL_WALK_CHOICES = [0, 15, 30, 45, 60];
/* 1,2 g/kg: ondergrens van het bereik dat bij afvallen helpt om vetvrije massa te behouden
   (Kim e.a. 2016, https://pmc.ncbi.nlm.nih.gov/articles/PMC4892287). */
const GOAL_PROTEIN_PER_KG = 1.2;

const goalDayDiff = (from, to) => Math.round((Date.parse(to + 'T12:00:00Z') - Date.parse(from + 'T12:00:00Z')) / 86400000);
/* Extra wandelen: (3 MET - 1 MET rust) x kg x uur. */
function goalWalkKcal(weight, minutes) { return Math.round((3 - 1) * weight * minutes / 60); }
function goalFormulaMaintenance(weight, profile) {
  const bmr = 10 * weight + 6.25 * profile.heightCm - 5 * profile.age + (profile.sex === 'v' ? -161 : 5);
  return Math.round(bmr * ({ zittend: 1.2, licht: 1.375, matig: 1.55, actief: 1.725 }[profile.activity] || 1.2));
}

/* Werkelijk verbruik uit eigen gegevens: gemiddelde inname min wat het gewicht deed.
   Wijkt het meer dan 25% af van de formule, dan is de registratie waarschijnlijk onvolledig. */
function goalMeasuredMaintenance(formula) {
  const end = completeKey(), trend = weightTrend(end, 35);
  if (!trend || trend.n < 6) return null;
  const kcal = rangeKeys(end, 35).map(k => DB.days[k] && dayNutr(DB.days[k], 'kcal')).filter(r => r && !r.lb && !r.approx).map(r => r.v);
  if (kcal.length < 14) return null;
  const est = Math.round((avg(kcal) - trend.perDay * GOAL_KCAL_PER_KG) / 10) * 10;
  return Math.abs(est - formula) / formula <= 0.25 ? est : null;
}

function goalPlannerEstimate(weight, target, date, profile, opts) {
  opts = opts || {};
  const days = goalDayDiff(todayKey(), date);
  if (!Number.isFinite(weight) || weight < 20 || weight > 500 || !Number.isFinite(target) || target < 20 || target >= weight || target > 500 || !isDateKey(date) || days < 7 || days > 3650) return { error: 'Kies een lager streefgewicht en een datum tussen 1 week en 10 jaar vanaf nu.' };
  const { age, heightCm, sex } = profile;
  if (!Number.isFinite(age) || age < 18 || age > 120 || !Number.isFinite(heightCm) || heightCm < 100 || heightCm > 250 || !['m', 'v'].includes(sex)) return { error: 'Vul eerst een volwassen profiel met leeftijd, lengte en geslacht in via de intake.' };
  const h2 = (heightCm / 100) ** 2;
  const bmi = target / h2;
  const weeklyKg = (weight - target) * 7 / days;
  const deficit = (weight - target) * GOAL_KCAL_PER_KG / days;
  const measured = Number.isFinite(opts.maintenance);
  const maintenance = measured ? opts.maintenance : goalFormulaMaintenance(weight, profile);
  const walkMin = GOAL_WALK_CHOICES.includes(opts.walkMin) ? opts.walkMin : 0;
  const walkKcal = goalWalkKcal(weight, walkMin);
  // Extra beweging neemt een deel van het tekort over, zodat je minder hoeft te minderen met eten.
  const intake = Math.round(maintenance + walkKcal - deficit);
  const floor = sex === 'v' ? 1200 : 1500;
  const safe = bmi >= 18.5 && weeklyKg <= GOAL_MAX_WEEKLY_KG && deficit <= GOAL_MAX_DEFICIT && intake >= floor;
  const level = !safe ? 'te-zwaar' : deficit <= GOAL_EASY_DEFICIT ? 'rustig' : 'stevig';
  // Eiwit: op een begrensd referentiegewicht (BMI 27,5), en een hoger eigen doel nooit verlagen.
  const refWeight = Math.min(weight, 27.5 * h2);
  const proteinNeed = Math.round(GOAL_PROTEIN_PER_KG * refWeight / 5) * 5;
  const proteinCap = Math.floor(intake * 0.35 / 4);
  const protein = Math.max(proteinNeed, Math.min(Number.isFinite(opts.proteinGoal) ? opts.proteinGoal : 0, proteinCap));
  const fat = Math.round(intake * 0.3 / 9);
  const carbs = Math.max(0, Math.round((intake - protein * 4 - fat * 9) / 4));
  const fiber = Math.max(25, Number.isFinite(opts.fiberGoal) ? opts.fiberGoal : 0);
  // Vroegste datum die binnen de grenzen valt, en een rustiger voorstel.
  const dateFor = maxDeficit => {
    const limit = Math.min(maxDeficit, maintenance + walkKcal - floor, GOAL_MAX_WEEKLY_KG * GOAL_KCAL_PER_KG / 7);
    if (bmi < 18.5 || limit < 50) return '';
    const need = Math.max(7, Math.ceil((weight - target) * GOAL_KCAL_PER_KG / limit));
    return need <= 3650 ? addDays(todayKey(), need) : '';
  };
  return { days, weeklyKg, deficit, maintenance, measured, intake, bmi, safe, level, floor, protein, proteinNeed, fat, carbs, fiber, walkMin, walkKcal, earliest: dateFor(GOAL_MAX_DEFICIT), easy: dateFor(GOAL_EASY_DEFICIT) };
}

function goalLatestWeight() {
  const latest = Object.keys(DB.days).sort().reverse().find(k => isNum(DB.days[k].weight));
  return latest ? DB.days[latest].weight : DB.profile.startWeight;
}

/* ---------- voortgang ---------- */
function goalPlan() {
  const p = DB.goals.plan;
  if (!p || !isDateKey(p.startDate) || !isDateKey(p.date) || !isNum(p.startWeight) || !isNum(p.target) || p.target >= p.startWeight || p.date <= p.startDate) return null;
  return p;
}
/* Gemiddelde van de wegingen van de laatste 7 dagen: dagschommelingen door vocht vallen zo weg. */
function goalCurrentWeight(plan) {
  const recent = rangeKeys(todayKey(), 7).filter(k => k >= plan.startDate).map(k => DB.days[k] && DB.days[k].weight).filter(isNum);
  return recent.length ? avg(recent) : null;
}
function goalProgress() {
  const plan = goalPlan(); if (!plan) return null;
  const total = goalDayDiff(plan.startDate, plan.date), elapsed = Math.max(0, goalDayDiff(plan.startDate, todayKey()));
  const expected = plan.startWeight - (plan.startWeight - plan.target) * Math.min(1, elapsed / total);
  const current = goalCurrentWeight(plan);
  const lost = current === null ? null : plan.startWeight - current;
  const pct = lost === null ? 0 : Math.max(0, Math.min(100, Math.round(lost / (plan.startWeight - plan.target) * 100)));
  let status = 'geen-weging';
  if (current !== null) {
    if (current <= plan.target) status = 'bereikt';
    else if (todayKey() > plan.date) status = 'voorbij';
    else if (elapsed < 7) status = 'start';
    else if (current - expected > 0.6) status = 'achter';
    else if (expected - current > 1.5) status = 'snel';
    else status = 'op-schema';
  }
  return { plan, expected, current, lost, pct, status, daysLeft: Math.max(0, goalDayDiff(todayKey(), plan.date)) };
}
const GOAL_STATUS_TEXT = {
  'geen-weging': 'Geen weging in de laatste 7 dagen. Weeg je even om je voortgang te zien.',
  start: 'De eerste week schommelt het gewicht vooral door vocht. Blijf gewoon wegen.',
  'op-schema': 'Je zit op schema.',
  achter: 'Je loopt wat achter op de lijn. Dat gebeurt vaak; kies desnoods een latere datum in plaats van strenger te eten.',
  snel: 'Het gaat sneller dan gepland. Eet gerust wat meer: te snel afvallen kost ook spiermassa.',
  bereikt: 'Streefgewicht bereikt. Sterk gedaan!',
  voorbij: 'De streefdatum is voorbij. Kies een nieuwe datum om verder te gaan.'
};
function goalProgressBody(p) {
  return '<div class="meter" role="img" aria-label="' + p.pct + '%"><i style="width:' + Math.max(1, p.pct) + '%"></i></div>' +
    '<p class="small"><b>' + (p.current === null ? '–' : fmtNum(p.current, 1) + ' kg') + '</b> · ' + trf('doel {target} kg op {date}', { target: fmtNum(p.plan.target, 1), date: fmtDay(p.plan.date) }) +
    (p.status === 'voorbij' || p.status === 'bereikt' ? '' : ' · ' + trf('nog {count} dagen', { count: p.daysLeft })) + '</p>' +
    (p.current !== null && p.status !== 'bereikt' && p.status !== 'voorbij' ? '<p class="muted small">' + trf('Verwacht vandaag: {expected} kg (gemiddelde van je laatste 7 dagen: {current} kg).', { expected: fmtNum(p.expected, 1), current: fmtNum(p.current, 1) }) + '</p>' : '') +
    '<p class="small">' + tr(GOAL_STATUS_TEXT[p.status]) + '</p>';
}
function goalHomeCard() {
  const p = goalProgress(); if (!p) return '';
  return '<a class="card" href="#/doelplanner"><b>' + tr('Jouw gewichtsdoel') + '</b>' + goalProgressBody(p) + '</a>';
}
function goalProgressSection() {
  const p = goalProgress(); if (!p) return '';
  return '<h2 class="sec">' + tr('Jouw gewichtsdoel') + '</h2><div class="card">' + goalProgressBody(p) + '<a class="link" href="#/doelplanner">' + tr('Doel aanpassen ›') + '</a></div>';
}

/* ---------- scherm ---------- */
function renderGoalPlanner() {
  const weight = goalLatestWeight();
  const target = DB.goals.targetWeightKg;
  const date = DB.goals.targetDate || '';
  const walk = goalPlan() ? goalPlan().walkMin : 0;
  const progress = goalProgress();
  let h = header('Doelplanner', 'Gewicht en termijn verkennen', true);
  if (progress) h += '<div class="card"><h3>' + tr('Jouw gewichtsdoel') + '</h3>' + goalProgressBody(progress) + '<button class="link danger" data-act="goalStop">' + tr('Stoppen met opvolgen') + '</button></div>';
  h += '<div class="card"><p class="muted small">' + tr('Deze verkenner gebruikt je laatst geregistreerde gewicht en je profiel. Berekeningen gebeuren op dit toestel.') + '</p><div class="grid2"><label class="fld"><span>' + tr('Huidig gewicht (kg)') + '</span><input id="goalWeight" type="number" inputmode="decimal" min="20" max="500" step="0.1" value="' + (isNum(weight) ? weight : '') + '"></label><label class="fld"><span>' + tr('Streefgewicht (kg)') + '</span><input id="goalTarget" type="number" inputmode="decimal" min="20" max="500" step="0.1" value="' + (isNum(target) ? target : '') + '"></label><label class="fld"><span>' + tr('Streefdatum') + '</span><input id="goalDate" type="date" min="' + addDays(todayKey(), 7) + '" value="' + esc(date) + '"></label><label class="fld"><span>' + tr('Extra wandelen per dag') + '</span><select id="goalWalk">' + GOAL_WALK_CHOICES.map(m => '<option value="' + m + '"' + (m === walk ? ' selected' : '') + '>' + (m ? trf('{count} minuten', { count: m }) : tr('Geen extra')) + '</option>').join('') + '</select></label></div><div class="inrow wrap"><button class="btn" data-act="goalCalculate">' + tr('Bereken schatting') + '</button></div><div id="goalResult" aria-live="polite"></div></div>';
  h += '<p class="muted small">' + tr('Een rekenkundige verkenning, geen voorspelling of medisch advies. Gewichtsverlies vertraagt vaak tijdens het traject. Bij zwangerschap, medische aandoeningen of eetproblemen: bespreek een plan met een zorgverlener.') + '</p>';
  view().innerHTML = h;
  if (target && date) ACT.goalCalculate();
}

function goalReadForm() {
  const weight = Number($('#goalWeight').value), target = Number($('#goalTarget').value), date = $('#goalDate').value;
  const walkMin = Number($('#goalWalk').value);
  const P = DB.profile;
  const measured = weight >= 20 && P.age && P.heightCm ? goalMeasuredMaintenance(goalFormulaMaintenance(weight, P)) : null;
  const result = goalPlannerEstimate(weight, target, date, P, { maintenance: measured === null ? undefined : measured, walkMin, proteinGoal: DB.goals.protein, fiberGoal: DB.goals.fiber });
  return { weight, target, date, walkMin, result };
}

ACT.goalCalculate = () => {
  const out = $('#goalResult'); if (!out) return;
  const { result: r } = goalReadForm();
  if (r.error) { out.innerHTML = '<p class="note">' + tr(r.error) + '</p>'; return; }
  const f = n => fmtNum(Math.round(n));
  const warning = r.bmi < 18.5 ? 'Het streefgewicht ligt onder BMI 18,5. Deze planner geeft hiervoor geen caloriedoel.' : r.weeklyKg > GOAL_MAX_WEEKLY_KG || r.deficit > GOAL_MAX_DEFICIT ? 'Deze termijn vraagt om een erg snel gewichtsverlies. Kies meer tijd of een kleiner verschil.' : r.intake < r.floor ? 'De berekende energie-inname is te laag voor een automatisch dagdoel. Kies meer tijd of overleg met een zorgverlener.' : '';
  const verdict = { rustig: 'Haalbaar en rustig vol te houden', stevig: 'Haalbaar, maar stevig', 'te-zwaar': 'Te zwaar' }[r.level];
  const suggest = (d, label) => d ? '<button class="btn ghost" data-act="goalUseDate" data-date="' + d + '">' + trf(label, { date: fmtDay(d) + ' ' + d.slice(0, 4) }) + '</button>' : '';
  out.innerHTML = '<div class="card"><h3 class="goal-verdict ' + r.level + '">' + tr(verdict) + '</h3><p>' +
    trf('{rate} kg per week · ongeveer {deficit} kcal per dag minder dan je verbruikt, {count} dagen lang.', { rate: '<b>' + fmtNum(r.weeklyKg, 2) + '</b>', deficit: f(r.deficit), count: r.days }) + '</p><p class="small">' +
    trf(r.measured ? 'Je huidige verbruik is ongeveer {kcal} kcal per dag, berekend uit wat jij at en woog in de laatste 5 weken.' : 'Je huidige verbruik is geschat op {kcal} kcal per dag met de standaardformule. Weeg en log een paar weken en de planner rekent met je eigen cijfers.', { kcal: f(r.maintenance) }) + '</p>' +
    (r.safe
      ? '<p>' + tr('Per dag:') + '</p><div class="stats">' + stat(tr('Energie'), f(r.intake) + ' kcal') + stat(tr('Eiwit'), f(r.protein) + ' g') + stat(tr('Vet'), '± ' + f(r.fat) + ' g') + stat(tr('Koolhydraten'), '± ' + f(r.carbs) + ' g') + stat(tr('Vezels'), f(r.fiber) + ' g') + stat(tr('Extra wandelen'), r.walkMin ? trf('{count} minuten', { count: r.walkMin }) : '–') + '</div>' +
        (r.walkKcal ? '<p class="muted small">' + trf('Het wandelen telt voor ongeveer {kcal} kcal per dag, dus je hoeft zoveel minder te minderen met eten. Sla je het over, dan gaat het trager.', { kcal: f(r.walkKcal) }) + '</p>' : '') +
        '<div class="inrow wrap"><button class="btn" data-act="goalSave">' + tr('Dit doel bewaren en opvolgen') + '</button>' + (r.level === 'stevig' ? suggest(r.easy, 'Rustiger: tegen {date}') : '') + '</div><p class="muted small">' + tr('Bewaren past je dagdoelen voor kcal, eiwit en vezels aan.') + '</p>'
      : '<p class="note">' + tr(warning) + '</p><div class="inrow wrap">' + suggest(r.easy, 'Rustig: tegen {date}') + (r.earliest !== r.easy ? suggest(r.earliest, 'Snelste haalbare: {date}') : '') + '</div>') +
    '<p class="muted small">' + tr('De kcal-berekening gebruikt een eenvoudige energiebalans; de werkelijke uitkomst kan sterk afwijken. Controleer je trend na enkele weken.') + ' <a href="https://www.niddk.nih.gov/bwp" target="_blank" rel="noopener noreferrer">NIH Body Weight Planner</a> · <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC4892287" target="_blank" rel="noopener noreferrer">' + tr('eiwit bij afvallen') + '</a> · <a href="https://www.who.int/europe/publications/i/item/9789240014886" target="_blank" rel="noopener noreferrer">' + tr('WHO beweging') + '</a></p></div>';
};
ACT.goalUseDate = el => { $('#goalDate').value = el.dataset.date; ACT.goalCalculate(); };

ACT.goalSave = () => {
  const { weight, target, date, walkMin, result } = goalReadForm();
  if (!result.safe) return ACT.goalCalculate();
  Object.assign(DB.goals, { targetWeightKg: target, targetDate: date, kcal: result.intake, protein: result.protein, fiber: result.fiber,
    plan: { startDate: todayKey(), startWeight: weight, target, date, walkMin } });
  if (save()) { toast(tr('Doel bewaard. Je dagdoelen zijn aangepast.')); renderGoalPlanner(); }
};
ACT.goalStop = () => { delete DB.goals.plan; if (save()) renderGoalPlanner(); };
