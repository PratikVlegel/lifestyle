/* Persoonlijke doelverkenner. Alle berekeningen blijven lokaal en zijn schattingen. */
'use strict';

function goalPlannerEstimate(weight, target, date, profile) {
  const days = Math.round((Date.parse(date + 'T12:00:00Z') - Date.parse(todayKey() + 'T12:00:00Z')) / 86400000);
  if (!Number.isFinite(weight) || weight < 20 || weight > 500 || !Number.isFinite(target) || target < 20 || target >= weight || target > 500 || !isDateKey(date) || days < 7 || days > 3650) return { error: 'Kies een lager streefgewicht en een datum tussen 1 week en 10 jaar vanaf nu.' };
  const { age, heightCm, sex, activity } = profile;
  if (!Number.isFinite(age) || age < 18 || age > 120 || !Number.isFinite(heightCm) || heightCm < 100 || heightCm > 250 || !['m', 'v'].includes(sex)) return { error: 'Vul eerst een volwassen profiel met leeftijd, lengte en geslacht in via de intake.' };
  const bmi = target / ((heightCm / 100) ** 2);
  const weeklyKg = (weight - target) * 7 / days;
  const deficit = (weight - target) * 7700 / days;
  const bmr = 10 * weight + 6.25 * heightCm - 5 * age + (sex === 'v' ? -161 : 5);
  const maintenance = Math.round(bmr * ({ zittend: 1.2, licht: 1.375, matig: 1.55, actief: 1.725 }[activity] || 1.2));
  const intake = Math.round(maintenance - deficit);
  const floor = sex === 'v' ? 1200 : 1500;
  const safe = bmi >= 18.5 && weeklyKg <= 0.9 && deficit <= 750 && intake >= floor;
  const protein = Math.round(weight * 0.83);
  const fat = Math.round(intake * 0.3 / 9);
  const carbs = Math.max(0, Math.round((intake - protein * 4 - fat * 9) / 4));
  const walkKcalWeek = Math.round((3 - 1) * weight * 0.5 * 5);
  return { days, weeklyKg, deficit, maintenance, intake, bmi, safe, floor, protein, fat, carbs, fiber: 25, walkKcalWeek };
}

function renderGoalPlanner() {
  const latest = Object.keys(DB.days).sort().reverse().find(k => isNum(DB.days[k].weight));
  const weight = latest ? DB.days[latest].weight : DB.profile.startWeight;
  const target = DB.goals.targetWeightKg;
  const date = DB.goals.targetDate || '';
  let h = header('Doelplanner', 'Gewicht en termijn verkennen', true);
  h += '<div class="card"><p class="muted small">Deze verkenner gebruikt je laatst geregistreerde gewicht en je profiel. Berekeningen gebeuren op dit toestel.</p><div class="grid2"><label class="fld"><span>Huidig gewicht (kg)</span><input id="goalWeight" type="number" min="20" max="500" step="0.1" value="' + (isNum(weight) ? weight : '') + '"></label><label class="fld"><span>Streefgewicht (kg)</span><input id="goalTarget" type="number" min="20" max="500" step="0.1" value="' + (isNum(target) ? target : '') + '"></label><label class="fld"><span>Streefdatum</span><input id="goalDate" type="date" value="' + esc(date) + '"></label></div><div class="inrow wrap"><button class="btn" data-act="goalCalculate">Bereken schatting</button></div><div id="goalResult"></div></div>';
  h += '<p class="muted small">Een rekenkundige verkenning, geen voorspelling of medisch advies. Gewichtsverlies vertraagt vaak tijdens het traject. Bij zwangerschap, medische aandoeningen of eetproblemen: bespreek een plan met een zorgverlener.</p>';
  view().innerHTML = h;
  if (target && date) ACT.goalCalculate();
}

ACT.goalCalculate = () => {
  const out = $('#goalResult'); if (!out) return;
  const weight = Number($('#goalWeight').value), target = Number($('#goalTarget').value), date = $('#goalDate').value;
  const result = goalPlannerEstimate(weight, target, date, DB.profile);
  if (result.error) { out.innerHTML = '<p class="note">' + tr(result.error) + '</p>'; return; }
  const f = n => fmtNum(Math.round(n));
  const warning = result.bmi < 18.5 ? 'Het streefgewicht ligt onder BMI 18,5. Deze planner geeft hiervoor geen caloriedoel.' : result.weeklyKg > 0.9 || result.deficit > 750 ? 'Deze termijn vraagt om een erg snel gewichtsverlies. Kies meer tijd of een kleiner verschil.' : result.intake < result.floor ? 'De berekende energie-inname is te laag voor een automatisch dagdoel. Kies meer tijd of overleg met een zorgverlener.' : '';
  out.innerHTML = '<div class="card"><h3>Ruwe schatting</h3><p><b>' + fmtNum(result.weeklyKg, 2) + ' kg per week</b> · circa ' + f(result.deficit) + ' kcal verschil per dag gedurende ' + result.days + ' dagen.</p><p>Geschat huidig onderhoud: circa ' + f(result.maintenance) + ' kcal per dag.</p>' + (result.safe ? '<p>Mogelijke dagverdeling: circa <b>' + f(result.intake) + ' kcal</b>, minstens ' + f(result.protein) + ' g eiwit, ongeveer ' + f(result.fat) + ' g vet, ' + f(result.carbs) + ' g koolhydraten en minstens ' + result.fiber + ' g vezels.</p><button class="btn ghost" data-act="goalSave">Dit doel bewaren en kcal/eiwit/vezels toepassen</button>' : '<p class="note">' + tr(warning) + '</p>') + '<p class="muted small">Beweegvoorbeeld: 30 minuten stevig wandelen op 5 dagen per week komt bij je huidige gewicht ruwweg neer op ' + f(result.walkKcalWeek) + ' kcal extra verbruik per week. Begin rustig en bouw op. Dit is geen gegarandeerd gewichtsverlies of extra eetruimte.</p><p class="muted small">De kcal-berekening gebruikt een eenvoudige energiebalans; de werkelijke uitkomst kan sterk afwijken. Controleer je trend na enkele weken. <a href="https://www.niddk.nih.gov/bwp" target="_blank" rel="noopener noreferrer">NIH Body Weight Planner</a> geeft een nauwkeuriger model. <a href="https://www.efsa.europa.eu/en/press/news/nda100326" target="_blank" rel="noopener noreferrer">EFSA voedingsreferenties</a> · <a href="https://www.who.int/europe/publications/i/item/9789240014886" target="_blank" rel="noopener noreferrer">WHO beweging</a>.</p></div>';
};

ACT.goalSave = () => {
  const weight = Number($('#goalWeight').value), target = Number($('#goalTarget').value), date = $('#goalDate').value;
  const result = goalPlannerEstimate(weight, target, date, DB.profile);
  if (!result.safe) return ACT.goalCalculate();
  DB.goals.targetWeightKg = target;
  DB.goals.targetDate = date;
  DB.goals.kcal = result.intake;
  DB.goals.protein = result.protein;
  DB.goals.fiber = result.fiber;
  if (save()) toast(tr('Doel bewaard. Je dagdoelen zijn aangepast.'));
};
