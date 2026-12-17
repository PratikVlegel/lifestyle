/* Advies en analyses. Offline regels + optionele AI-analyse via eigen API-sleutel.
   Regels: geen diagnose, geen oordeel, nooit aansporen tot eten overslaan of compenseren,
   gewicht nooit als reden om minder te eten. Verbanden zijn geen oorzaken. */
'use strict';

function daysWith(n, endKey) {
  return rangeKeys(endKey || todayKey(), n).map(k => ({ k, d: DB.days[k] })).filter(x => x.d);
}
function pairs(n, fx, fy, shiftY) {
  const out = [];
  for (const k of rangeKeys(todayKey(), n)) {
    const dx = DB.days[k], dy = DB.days[shiftY ? addDays(k, shiftY) : k];
    const x = dx ? fx(dx) : null, y = dy ? fy(dy) : null;
    if (isNum(x) && isNum(y)) out.push({ k, x, y });
  }
  return out;
}
function splitCompare(pts, threshold) {
  const lo = pts.filter(p => p.x < threshold).map(p => p.y), hi = pts.filter(p => p.x >= threshold).map(p => p.y);
  if (lo.length < 3 || hi.length < 3) return null;
  return { lo: avg(lo), hi: avg(hi), nlo: lo.length, nhi: hi.length };
}
function slotKcal(day, slots) {
  let s = 0, any = false;
  for (const m of day.meals || []) if (slots.includes(m.slot) && isNum(m.kcal)) { s += m.kcal; any = true; }
  return any ? s : 0;
}

/* Gewichtstrend via lineaire regressie: robuuster dan eerste vs laatste weging. */
function weightTrend(endKey, days) {
  const keys = rangeKeys(endKey, days), pts = [];
  keys.forEach((k, i) => { const w = DB.days[k] && DB.days[k].weight; if (isNum(w)) pts.push({ x: i, y: w, k }); });
  if (pts.length < 5) return null;
  const span = pts[pts.length - 1].x - pts[0].x;
  if (span < 13) return null;
  const fit = linFit(pts); if (!fit) return null;
  const last = fit.a + fit.b * pts[pts.length - 1].x;
  return { perDay: fit.b, perWeek: fit.b * 7, pctWeek: fit.b * 7 / last * 100, n: pts.length, span, now: last, from: pts[0].k, to: pts[pts.length - 1].k };
}
function buildInsights(n) {
  n = n || 30;
  const out = [];
  const G = DB.goals;
  const recent = daysWith(n, completeKey());
  const add = (cat, title, text, evidence, tone) => out.push({ cat, title, text, evidence, tone: tone || 'info' });

  /* --- Voeding --- */
  const kc = recent.map(x => ({ k: x.k, r: dayNutr(x.d, 'kcal') })).filter(x => x.r);
  const kcFull = kc.filter(x => !x.r.lb);
  if (kcFull.length >= 3) {
    const a = avg(kcFull.map(x => x.r.v));
    const diff = a - G.kcal;
    const wt = weightTrend(completeKey(), 28);
    if (diff < -250 && wt && wt.perWeek < -0.1) add('voeding', 'Onder je richtpunt, gewicht daalt',
      trf('Op volledig geregistreerde dagen eet je gemiddeld ≈ {average} kcal, {difference} onder je richtpunt van {target} kcal. Je gewicht daalt intussen met ongeveer {rate} kg per week ({pct}% van je gewicht).', { average: fmtNum(a), difference: fmtNum(-diff), target: fmtNum(G.kcal), rate: fmtNum(-wt.perWeek, 1), pct: fmtNum(-wt.pctWeek, 1) }) + ' ' +
      (wt.pctWeek < -1 ? tr('Dat is sneller dan de ongeveer 0,5–1% per week die vaak als haalbaar tempo wordt genoemd. Bij snel gewichtsverlies verlies je makkelijker ook spiermassa en houd je het moeilijker vol; bespreek je tempo met je diëtist of huisarts.') : tr('Dat tempo ligt binnen wat vaak als haalbaar wordt gezien. Let vooral op genoeg eiwit en of je honger en energie goed blijven.')),
      kcFull.length + ' volledige dagen · ' + wt.n + ' wegingen', wt.pctWeek < -1 ? 'tip' : 'good');
    else if (diff < -250) add('voeding', 'Gemiddeld onder je richtpunt',
      trf('Op volledig geregistreerde dagen eet je gemiddeld ≈ {average} kcal, ongeveer {difference} onder je richtpunt van {target} kcal. Als dit langere tijd zo is, kun je later op de dag of ’s nachts meer honger krijgen. Een eiwitrijke snack in de namiddag, zoals skyr, kwark of noten, kan helpen het verschil kleiner te maken.', { average: fmtNum(a), difference: fmtNum(-diff), target: fmtNum(G.kcal) }),
      kcFull.length + ' volledige dagen', 'tip');
    else if (diff > 300) add('voeding', 'Gemiddeld boven je richtpunt',
      trf('Op volledig geregistreerde dagen gemiddeld ≈ {average} kcal, {difference} boven je richtpunt. Bekijk in de kcal-grafiek wanneer je het meest eet; daar vind je vaak een haalbare kleine aanpassing. Compenseer niet door de volgende dag minder te eten.', { average: fmtNum(a), difference: fmtNum(diff) }),
      kcFull.length + ' volledige dagen', 'tip');
    else add('voeding', 'Rond je richtpunt',
      trf('Volledig geregistreerde dagen zitten gemiddeld op ≈ {average} kcal, dicht bij je richtpunt van {target} kcal.', { average: fmtNum(a), target: fmtNum(G.kcal) }), kcFull.length + ' volledige dagen', 'good');
  }
  /* Verdeling over de dag: weinig overdag, veel 's avonds/'s nachts */
  const dist = recent.filter(x => (x.d.meals || []).some(m => isNum(m.kcal)) && !x.d.kcalOverride).map(x => {
    const day = slotKcal(x.d, ['ontbijt', 'tussen1', 'lunch', 'tussen2']);
    const eve = slotKcal(x.d, ['avond', 'na']);
    return { k: x.k, day, eve, tot: day + eve };
  }).filter(x => x.tot > 0);
  if (dist.length >= 4) {
    const share = avg(dist.map(x => x.eve / x.tot));
    if (share > 0.5) add('voeding', 'Het grootste deel komt \'s avonds',
      trf('Gemiddeld {percent}% van je geregistreerde kcal komt bij of na het avondeten. Als ontbijt en lunch klein zijn, kan je later meer honger krijgen. Een stevigere lunch of een geplande snack rond 16 uur kan je eten beter over de dag spreiden.', { percent: Math.round(share * 100) }),
      dist.length + ' dagen', 'tip');
    const nightDays = recent.filter(x => (x.d.meals || []).some(m => m.slot === 'na' && !m.nothing));
    if (nightDays.length >= 2) {
      const lowDay = nightDays.filter(x => slotKcal(x.d, ['ontbijt', 'tussen1', 'lunch', 'tussen2']) < 800).length;
      add('voeding', 'Eten na het avondeten',
        trf(lowDay ? 'Op {days} van de {total} dagen at je na het avondeten nog iets. Op {lowDays} van die dagen was er vóór 19 uur minder dan 800 kcal geregistreerd. Dit is een patroon om eventueel met je diëtist te bespreken, geen fout.' : 'Op {days} van de {total} dagen at je na het avondeten nog iets. Dit is een patroon om eventueel met je diëtist te bespreken, geen fout.', { days: nightDays.length, total: recent.length, lowDays: lowDay }),
        nightDays.length + ' dagen', 'info');
    }
  }
  const pr = recent.map(x => dayNutr(x.d, 'protein')).filter(r => r && !r.lb);
  if (pr.length >= 3) {
    const a = avg(pr.map(r => r.v));
    if (a < G.protein * 0.85) add('voeding', 'Eiwit onder je doel', trf('Gemiddeld ≈ {average} g eiwit per dag; je doel is {target} g. Er ontbreekt dus ongeveer {gap} g per dag, of ≈ {perMeal} g per hoofdmaaltijd. Voorbeelden van ±20 g eiwit: 200 g skyr of magere platte kaas, 3 eieren, 100 g kipfilet of 150 g tofu. Kies de maaltijd waar het het makkelijkst past.', { average: fmtNum(a), target: G.protein, gap: fmtNum(G.protein - a), perMeal: fmtNum((G.protein - a) / 3) }), pr.length + ' dagen', 'tip');
    else add('voeding', 'Eiwit op niveau', trf('Gemiddeld ≈ {average} g eiwit per dag (doel {target} g).', { average: fmtNum(a), target: G.protein }), pr.length + ' dagen', 'good');
  }
  const fb = recent.map(x => dayNutr(x.d, 'fiber')).filter(r => r && !r.lb);
  if (fb.length >= 3) {
    const a = avg(fb.map(r => r.v));
    if (a < G.fiber * 0.8) add('voeding', 'Vezels', trf('Gemiddeld ≈ {average} g vezels (doel {target} g). Peulvruchten, volkoren granen en groenten zijn eenvoudige manieren om meer vezels toe te voegen.', { average: fmtNum(a), target: G.fiber }), fb.length + ' dagen', 'tip');
  }

  /* --- Drinken, cafeïne, alcohol --- */
  const wat = recent.map(x => dayWaterMl(x.d)).filter(isNum);
  if (wat.length >= 3) {
    const a = avg(wat);
    if (a < G.waterMl * 0.85) add('voeding', 'Water', trf('Gemiddeld ≈ {average} l per dag (doel {target} l). Een glas water bij een check-in kan een eenvoudige herinnering zijn.', { average: fmtNum(a / 1000, 1), target: fmtNum(G.waterMl / 1000, 1) }), wat.length + ' dagen', 'tip');
  }
  const cafSleep = pairs(n, d => d.caffeine, d => d.sleepH, 1);
  const cs = splitCompare(cafSleep, 3);
  if (cs && cs.hi < cs.lo - 0.4) add('slaap', 'Cafeïne en de nacht erna',
    trf('Na dagen met 3 of meer cafeïneporties sliep je gemiddeld {higher} uur; na dagen met minder porties {lower} uur. Cafeïne kan nog uren doorwerken. Als jij een verband vermoedt, probeer dan eens je laatste portie eerder te nemen.', { higher: fmtNum(cs.hi, 1), lower: fmtNum(cs.lo, 1) }), cs.nhi + ' + ' + cs.nlo + ' dagen', 'tip');
  const alcNext = pairs(n, d => d.alcohol, d => isValidDailyRating(d.energy) ? d.energy : null, 1);
  const ae = splitCompare(alcNext, 1);
  if (ae && ae.hi < ae.lo - 0.5) add('stemming', 'Alcohol en de dag erna',
    trf('De dag na een dag met alcoholregistratie was je energie gemiddeld {after}/10, tegenover {without}/10 na dagen met expliciet nul alcohol. Dit laat samen voorkomen zien, geen oorzaak.', { after: fmtNum(ae.hi, 1), without: fmtNum(ae.lo, 1) }), ae.nhi + ' + ' + ae.nlo + ' dagen', 'info');

  /* --- Activiteit --- */
  const st = recent.map(x => ({ k: x.k, v: x.d.steps })).filter(x => isNum(x.v));
  if (st.length >= 3) {
    const last7 = st.filter(x => x.k > addDays(todayKey(), -7)).map(x => x.v);
    const prev7 = st.filter(x => x.k <= addDays(todayKey(), -7) && x.k > addDays(todayKey(), -14)).map(x => x.v);
    const a7 = avg(last7.length ? last7 : st.map(x => x.v));
    let t = trf('Gemiddeld over de laatste 7 dagen: {average} stappen (doel {minimum}–{maximum}).', { average: fmtNum(a7), minimum: fmtNum(G.stepsMin), maximum: fmtNum(G.stepsMax) });
    if (prev7.length >= 3) t += ' ' + tr('De week ervoor:') + ' ' + fmtNum(avg(prev7)) + '.';
    let tone = 'good';
    if (a7 < G.stepsMin) { t += ' ' + tr('Een korte wandeling van 10 minuten na de lunch of het avondeten levert ≈ 1.000 stappen op en helpt ook je bloedsuiker na de maaltijd.'); tone = 'tip'; }
    else if (a7 > G.stepsMax) t += ' ' + tr('Boven je doel. Fijn, en geen reden om op andere dagen te compenseren.');
    else t += ' ' + tr('Mooi binnen je doel; geen extra compensatiestappen nodig.');
    add('activiteit', 'Stappen', t, st.length + ' dagen', tone);
    const wk = [0, 1, 2, 3, 4, 5, 6].map(w => avg(st.filter(x => parseKey(x.k).getDay() === w).map(x => x.v)));
    const valid = wk.map((v, i) => ({ v, i })).filter(x => isNum(x.v));
    if (valid.length >= 5) {
      const low = valid.reduce((a, b) => (b.v < a.v ? b : a));
      add('activiteit', 'Rustigste dag', trf('Op {day} zet je gemiddeld het minst stappen ({steps}). Een vaste wandeling op die dag plannen kan een haalbare volgende stap zijn.', { day: tr(WD[low.i]), steps: fmtNum(low.v) }), valid.length + ' weekdagen', 'info');
    }
  }
  if (DB.settings.moodInsights === true) {
    const stMood = pairs(n, d => d.steps, d => isValidDailyRating(d.mood) ? d.mood : null);
    const rs = pearson(stMood);
    if (rs !== null && rs > 0.35 && stMood.length >= 14) add('stemming', 'Bewegen en stemming', tr('Op dagen met meer stappen lag je stemmingsscore gemiddeld samen hoger. Dit beschrijft je registraties en zegt niet wat de oorzaak is.'), stMood.length + ' dagen', 'info');
  }

  /* --- Slaap en stemming --- */
  const slEn = pairs(n, d => d.sleepH, d => isValidDailyRating(d.energy) ? d.energy : null);
  const se = splitCompare(slEn, G.sleepH - 0.5);
  if (se && Math.abs(se.hi - se.lo) >= 0.7) add('slaap', 'Slaap en energie',
    trf('Na nachten van {threshold} uur of meer was je energie gemiddeld {long}/10. Na kortere nachten was die {short}/10. Dit zijn persoonlijke registraties; slaap en energie kunnen ook door andere omstandigheden veranderen.', { threshold: fmtNum(G.sleepH - 0.5, 1), long: fmtNum(se.hi, 1), short: fmtNum(se.lo, 1) }), se.nhi + ' + ' + se.nlo + ' dagen', se.hi > se.lo ? 'tip' : 'info');
  if (DB.settings.moodInsights === true) {
    const slMood = pairs(n, d => d.sleepH, d => isValidDailyRating(d.mood) ? d.mood : null);
    const sm = pearson(slMood);
    if (sm !== null && Math.abs(sm) > 0.3 && slMood.length >= 14) add('stemming', 'Slaap en stemming', (sm > 0 ? tr('Na langere nachten gaf je jezelf meestal een hogere stemmingsscore, na kortere nachten een lagere.') : tr('Opvallend: na langere nachten was je stemmingsscore eerder lager.')) + ' ' + trf('Samenhang: {strength} (r = {r}).', { strength: tr(Math.abs(sm) >= 0.5 ? 'duidelijk' : 'matig'), r: fmtNum(sm, 2) }) + ' ' + tr('Meer details per factor vind je bij Stemming en gewoontes. Dit is een beschrijving, geen bewijs van oorzaak.'), slMood.length + ' dagen', 'info');
  }
  const cp = recent.filter(x => x.d.cpap && isValidDailyRating(x.d.energy));
  const cpFull = cp.filter(x => /hele|ja/i.test(x.d.cpap) && !/deels|vanaf|nee/i.test(x.d.cpap)).map(x => x.d.energy);
  const cpNot = cp.filter(x => /nee|deels|vanaf/i.test(x.d.cpap)).map(x => x.d.energy);
  if (cpFull.length >= 2 && cpNot.length >= 2) add('slaap', 'CPAP', trf('Op dagen waarop je CPAP de hele nacht gebruikte, was je energie gemiddeld {full}/10. Zonder CPAP of bij gebruik gedurende een deel van de nacht was dit {partial}/10. Volg het plan van je slaapteam en pas de instellingen niet zelf aan.', { full: fmtNum(avg(cpFull), 1), partial: fmtNum(avg(cpNot), 1) }), cpFull.length + ' + ' + cpNot.length + ' dagen', 'info');

  /* --- Gewicht --- */
  const w = recent.map(x => ({ k: x.k, v: x.d.weight })).filter(x => isNum(x.v));
  if (w.length >= 2) {
    const a1 = avg(w.slice(-7).map(x => x.v));
    let t = trf('Het gemiddelde over je laatste {count} wegingen is ongeveer {average} kg.', { count: Math.min(7, w.length), average: fmtNum(a1, 1) });
    if (w.length >= 10) { const a0 = avg(w.slice(-14, -7).map(x => x.v)); if (isNum(a0)) t += ' ' + trf('Het gemiddelde van de 7 wegingen daarvoor was {average} kg.', { average: fmtNum(a0, 1) }); }
    const wt = weightTrend(completeKey(), Math.max(28, n));
    if (wt) {
      const dir = Math.abs(wt.perWeek) < 0.1 ? tr('stabiel') : wt.perWeek < 0 ? trf('−{rate} kg per week', { rate: fmtNum(-wt.perWeek, 2) }) : trf('+{rate} kg per week', { rate: fmtNum(wt.perWeek, 2) });
      t += ' ' + trf('Trend over {days} dagen ({count} wegingen): {direction}, dat is {pct}% van je gewicht per week.', { days: wt.span + 1, count: wt.n, direction: dir, pct: fmtNum(Math.abs(wt.pctWeek), 1) });
      if (wt.perWeek < -0.1) t += ' ' + trf('Houd je dit tempo aan, dan is dat ongeveer {month} kg per maand.', { month: fmtNum(-wt.perWeek * 4.35, 1) });
    }
    t += ' ' + tr('Gewicht kan van dag tot dag 1–2 kg schommelen door vocht, zout, alcohol en restaurantmaaltijden. Kijk naar het verloop over meerdere weken.');
    add('gewicht', 'Gewichtsverloop', t, w.length + ' wegingen', 'info');
  }

  /* --- Energiebalans: wat je gewicht zegt over je werkelijke verbruik --- */
  const ebKeys = rangeKeys(completeKey(), 35);
  const wtE = weightTrend(completeKey(), 35);
  const kcE = ebKeys.map(k => DB.days[k] && dayNutr(DB.days[k], 'kcal')).filter(r => r && !r.lb && !r.approx).map(r => r.v);
  if (wtE && wtE.n >= 6 && kcE.length >= 10) {
    const eat = avg(kcE), est = Math.round((eat - wtE.perDay * 7700) / 50) * 50;
    const gap = est - G.kcal;
    let t = trf('Over de laatste 5 weken at je op volledig geregistreerde dagen gemiddeld ≈ {eat} kcal, terwijl je gewicht {trend}. Daaruit volgt een geschat werkelijk verbruik van ≈ {est} kcal per dag (1 kg lichaamsgewicht ≈ 7.700 kcal).', { eat: fmtNum(eat), trend: Math.abs(wtE.perWeek) < 0.1 ? tr('ongeveer gelijk bleef') : trf('met {rate} kg per week {dir}', { rate: fmtNum(Math.abs(wtE.perWeek), 2), dir: wtE.perWeek < 0 ? tr('daalde') : tr('steeg') }), est: fmtNum(est) });
    if (Math.abs(gap) >= 300) t += ' ' + trf('Dat ligt {gap} kcal {side} je ingestelde richtpunt van {target} kcal.', { gap: fmtNum(Math.abs(gap)), side: gap > 0 ? tr('boven') : tr('onder'), target: fmtNum(G.kcal) }) + ' ' + (gap > 0 ? tr('Mogelijk verbruik je meer dan de formule bij de start schatte, of mis je wat eten in je registratie (sauzen, drankjes, snacks).') : tr('Vaak betekent dit dat niet alles geregistreerd werd (sauzen, olie, drankjes, kleine snacks), of dat vocht je gewicht tijdelijk beïnvloedt.'));
    else t += ' ' + tr('Dat sluit goed aan bij je ingestelde richtpunt.');
    t += ' ' + tr('Dit is een ruwe schatting die betrouwbaarder wordt naarmate je langer en vollediger registreert. Gebruik ze om met je diëtist te bespreken, niet om zelf drastisch te schrappen.');
    add('voeding', 'Wat je gewicht zegt over je verbruik', t, kcE.length + ' volledige dagen · ' + wtE.n + ' wegingen', Math.abs(gap) >= 300 ? 'tip' : 'good');
  }

  /* --- Mealpreps: wat werkt voor jou --- */
  const fbs = DB.preps.filter(p => p.feedback);
  if (fbs.length) {
    const big = fbs.filter(p => p.feedback.portion === 'te groot' || p.feedback.eat === 'moeilijk');
    const hungry = fbs.filter(p => p.feedback.fullness === 'snel weer honger');
    const fav = fbs.filter(p => p.feedback.again === 'ja' && (p.feedback.taste || 0) >= 4);
    let t = '';
    if (fav.length) t += trf('Favorieten om opnieuw te maken: {names}. ', { names: fav.map(p => p.name).join(', ') });
    if (big.length) t += trf('Deze porties waren te groot of lastig op te eten: {names}. Verdeel dezelfde bereiding eventueel over meer porties, in plaats van maaltijden over te slaan.', { names: big.map(p => p.name).join(', ') }) + ' ';
    if (hungry.length) t += trf('Na deze bereidingen had je snel weer honger: {names}. Een combinatie met eiwit- en vezelrijke ingrediënten kan voor sommige mensen langer verzadigen.', { names: hungry.map(p => p.name).join(', ') });
    if (t) add('voeding', 'Wat je van je mealpreps vond', t.trim(), fbs.length + ' beoordeelde mealprep' + (fbs.length > 1 ? 's' : ''), big.length || hungry.length ? 'tip' : 'good');
  }
  /* --- Beweging --- */
  const burns = recent.map(x => ({ k: x.k, v: dayBurn(x.d, x.k) })).filter(x => isNum(x.v));
  if (burns.length >= 3) {
    const acts = recent.reduce((n, x) => n + (x.d.activities || []).length, 0);
    add('activiteit', 'Beweging', trf('Je registreerde gemiddeld ongeveer {calories} extra kcal per dag door activiteit{activities}. Dit is een ruwe schatting van je activiteit, geen hoeveelheid die je met eten hoeft te verrekenen.', { calories: fmtNum(avg(burns.map(x => x.v))), activities: acts ? trf(' (stappen en {count} andere activiteiten)', { count: acts }) : '' }), burns.length + ' dagen', 'info');
  }

  /* --- Registratie --- */
  const noMealLog = rangeKeys(completeKey(), 7).filter(k => !DB.days[k] || !(DB.days[k].meals || []).length).length;
  if (noMealLog >= 3) add('registratie', 'Maaltijden nog niet bijgehouden', trf('Op {count} van de laatste 7 dagen staan geen maaltijdregistraties. Een lege dag betekent alleen dat er niets is ingevoerd; de app kan niet weten of je toen niets at.', { count: noMealLog }), '7 dagen', 'info');

  if (typeof moreInsights === 'function') { try { moreInsights(n, recent, add); } catch (e) { console.warn('inzichten', e); } }
  return out;
}

/* ---------- AI (optioneel, eigen sleutel) ---------- */
function aiContext(n) {
  n = n || 21;
  const rows = rangeKeys(todayKey(), n).map(k => {
    const d = DB.days[k];
    if (!d) return null;
    const kc = dayNutr(d, 'kcal'), pr = dayNutr(d, 'protein');
    const meals = (d.meals || []).map(m => SLOTS[m.slot] + ': ' + (m.nothing ? 'niets' : m.desc) + (isNum(m.kcal) ? ' (≈' + Math.round(m.kcal) + ' kcal)' : ' (kcal onbekend)')).join('; ');
    const nicotine = Array.isArray(d.nicotineForms) ? (d.nicotineForms.length ? d.nicotineForms.join(',') : 'geen nicotine') : d.nicotineForms === null ? '?' : d.vape ?? '?';
    return [k, kc ? (kc.lb ? '≥' : '≈') + kc.v : '?', pr ? Math.round(pr.v) : '?', d.sleepH ?? '?', d.cpap ?? '?', isValidDailyRating(d.energy) ? d.energy : '?', isValidDailyRating(d.mood) ? d.mood : '?', isValidDailyRating(d.stress) ? d.stress : '?', d.steps ?? '?', isNum(dayWaterMl(d)) ? dayWaterMl(d) : '?', d.caffeine ?? '?', d.alcohol ?? '?', nicotine, d.softDrinkServings ?? '?', d.sweetsServings ?? '?', d.weight ?? '?', [d.moodNote, d.notes].filter(Boolean).join(' · ') || '-', meals].join(' | ');
  }).filter(Boolean);
  const P = DB.profile, G = DB.goals;
  return 'PROFIEL: ' + [P.sex === 'v' ? 'vrouw' : 'man', P.age ? P.age + ' jaar' : '', P.heightCm ? P.heightCm + ' cm' : '', P.activity].filter(Boolean).join(', ') +
    '\nCONTEXT: ' + (P.notes || '-') +
    '\nDOELEN: ' + G.kcal + ' kcal, ' + G.protein + ' g eiwit, ' + G.fiber + ' g vezels, ' + G.waterMl + ' ml water, ' + G.stepsMin + '–' + G.stepsMax + ' stappen, ' + G.sleepH + ' u slaap' +
    '\nDAGEN (datum | kcal | eiwit g | slaap u (nacht ervoor) | CPAP | energie/10 | stemming/10 | stress/10 | stappen | water ml | cafeïne shots | alcohol glazen | nicotinevormen | suikerhoudende frisdrank porties | snoep/zoetigheden porties | gewicht kg | notities | maaltijden):\n' + rows.join('\n');
}
const AI_SYSTEM = 'Je bent een ondersteunende leefstijlcoach voor de gebruiker van een voedingsdagboek-app. ' + ({ 'nl-BE': 'Schrijf in het Nederlands (Vlaams, informeel, je/jij), kort en concreet', 'en-GB': 'Write in English in a friendly, concise and practical tone', 'fr-FR': 'Répondez en français avec un ton chaleureux, concis et concret', 'de-DE': 'Antworte auf Deutsch in einem freundlichen, knappen und konkreten Ton' }[currentLocale()] || 'Schrijf in het Nederlands, kort en concreet') + '. ' +
  'Strikte regels: geen diagnose (ook niet over slaap, stemming of eetgedrag); geen oordeel of schuldgevoel; nooit aansporen tot maaltijden overslaan, compenseren of extra sporten als straf; gewicht nooit als reden om minder te eten, alleen het verloop over weken benoemen; calorieën zijn ruwe schattingen, zeg dat; verbanden zijn geen oorzaken, zeg hoe zeker je bent op basis van het aantal dagen; verzin geen gegevens, wat "?" is, is onbekend. ' +
  'Verwijs bij aanhoudende somberheid, slaap- of eetproblemen vriendelijk naar diëtist, huisarts of psycholoog. ' +
  'Opbouw: 1) wat valt op (max 4 punten, met cijfers uit de data), 2) mogelijke verklaringen voor hoe de gebruiker zich voelt, 3) max 3 kleine, haalbare acties voor de komende week (voeding, stappen/activiteit, slaap). Gebruik korte alinea\'s en opsommingen met "- ".';

/* ---------- Claude API ----------
   claude-sonnet-4-5 (de oude standaard) is sinds 30 november 2026 uit dienst: elke AI-actie gaf toen een fout.
   Oude of uitgefaseerde modelnamen worden daarom vervangen door het huidige standaardmodel.
   Nieuwere modellen denken standaard eerst na; die denktokens tellen mee in max_tokens. Voor korte taken
   (etiket, import) zetten we het vooraf nadenken uit met thinking: between_tools.
   Bron: https://platform.claude.com/docs/en/claude_api_primer */
const AI_DEFAULT_MODEL = 'claude-sonnet-5-5';
const AI_MODELS = [['claude-sonnet-5-5', 'Sonnet 5.5 (aanbevolen)'], ['claude-haiku-5-5', 'Haiku 5.5 (sneller, goedkoper)'], ['claude-opus-5-5', 'Opus 5.5 (grondigst, duurder)']];
const AI_RETIRED = /^claude-(3|instant|2|sonnet-4-5|sonnet-4-2025|sonnet-4$|opus-4-1|opus-4-2025|opus-4$|opus-4-5)/;
function aiModel() {
  const m = String(DB.settings.model || '').trim();
  return !m || AI_RETIRED.test(m) ? AI_DEFAULT_MODEL : m;
}
function aiRequestBody(body, quick) {
  const model = aiModel();
  const out = Object.assign({ model }, body);
  // Alleen modellen waarvan we zeker weten dat ze between_tools kennen; andere krijgen geen thinking-veld.
  if (quick && /^claude-(sonnet|opus)-5-5/.test(model)) out.thinking = { type: 'between_tools' };
  return out;
}
async function callClaude(body, quick) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': DB.settings.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    body: JSON.stringify(aiRequestBody(body, quick))
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (j.error && j.error.message) || ('Fout ' + res.status);
    if (res.status === 404 || (res.status === 400 && /model/i.test(msg))) throw new Error(trf('Het AI-model "{model}" werkt niet (meer). Kies een ander model bij Meer → AI.', { model: aiModel() }) + ' (' + msg + ')');
    if (res.status === 401) throw new Error(tr('Je API-sleutel werd geweigerd. Controleer hem bij Meer → AI.'));
    throw new Error(msg);
  }
  if (j.stop_reason === 'max_tokens' && !(j.content || []).some(c => c.type === 'text' && c.text.trim())) throw new Error(tr('Het antwoord was te lang en werd afgebroken. Probeer het opnieuw met minder tekst.'));
  return (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n');
}

async function askAI(question) {
  const S = DB.settings;
  const userQuestion = String(question || '').trim();
  if (userQuestion.length > 2000) { const error = new Error('AI question exceeds the limit.'); error.code = 'ai_question_too_long'; throw error; }
  if (!S.apiKey) throw new Error('Geen API-sleutel ingesteld (Meer → AI).');
  if (!navigator.onLine) throw new Error('Je bent offline. De offline adviezen hierboven werken wel.');
  const txt = await callClaude({
      max_tokens: 4000, system: AI_SYSTEM,
      messages: [{ role: 'user', content: aiContext(21) + '\n\nVRAAG: ' + (userQuestion || 'Analyseer mijn laatste 3 weken en geef advies.') }]
  });
  return txt;
}

/* AI leest een etiket-foto → voedingswaarden per 100 g. */
async function aiReadLabel(file) {
  const S = DB.settings;
  if (!S.apiKey) throw new Error('Geen API-sleutel ingesteld.');
  const b64 = await downscale(file);
  const txt = await callClaude({
      max_tokens: 1000,
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } },
        { type: 'text', text: 'Lees de voedingswaardetabel op dit etiket. Gebruik de kolom per 100 g (of 100 ml), niet de kolom per portie. Let op decimale komma\'s (bv. "2,5 g" = 2.5). Energie in kcal; staat er alleen kJ, deel dan door 4,184. "protein" = eiwitten, "carbs" = koolhydraten totaal (niet "waarvan suikers"), "fat" = vetten totaal (niet "waarvan verzadigd"), "fiber" = vezels. Antwoord ALLEEN met JSON: {"name":"productnaam of null","kcal":getal,"protein":getal,"carbs":getal,"fat":getal,"fiber":getal}. Gebruik null voor wat er niet staat. Als alleen per portie vermeld is, reken om naar 100 g als de portiegrootte vermeld is.' }
      ] }]
  }, true);
  const m = txt.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('Kon het etiket niet lezen.');
  const raw = JSON.parse(m[0]), out = { name: typeof raw.name === 'string' ? raw.name : null };
  // alleen realistische getallen per 100 g overnemen
  for (const [k, max] of [['kcal', 1000], ['protein', 100], ['carbs', 100], ['fat', 100], ['fiber', 100]]) {
    const v = typeof raw[k] === 'string' ? Number(raw[k].replace(',', '.')) : raw[k];
    out[k] = typeof v === 'number' && isFinite(v) && v >= 0 && v <= max ? Math.round(v * 10) / 10 : null;
  }
  return out;
}

/* AI zet een markdown-dagboek om naar app-data. */
async function aiImportMarkdown(md) {
  const S = DB.settings;
  if (!S.apiKey) throw new Error('Geen API-sleutel ingesteld.');
  const schema = '{"profile":{"name":"","sex":"m|v","age":0,"heightCm":0,"notes":""},"goals":{"kcal":0,"stepsMin":0,"stepsMax":0},"days":{"YYYY-MM-DD":{"weight":null,"sleepH":null,"cpap":"","energy":null,"mood":null,"moodNote":"","steps":null,"waterMl":null,"caffeine":null,"alcohol":null,"nicotineForms":[],"softDrinkServings":null,"sweetsServings":null,"notes":"","kcalOverride":{"v":0,"lb":false},"meals":[{"id":"uniek","slot":"ontbijt|tussen1|lunch|tussen2|avond|na","time":"HH:MM","desc":"","kcal":null,"protein":null,"fiber":null}]}}}';
  const txt = await callClaude({
      max_tokens: 16000,
      messages: [{ role: 'user', content: 'Zet dit voedingsdagboek om naar JSON volgens dit schema: ' + schema + '\nRegels: verzin niets; onbekend = null; slaap bij een dag = de nacht ervoor; kcalOverride enkel als er een dagtotaal staat maar geen kcal per maaltijd. Antwoord ALLEEN met de JSON.\n\n' + md.slice(0, 150000) }]
  }, true);
  const m = txt.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('Geen bruikbare JSON terug gekregen.');
  return JSON.parse(m[0]);
}

function downscale(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', 0.9).split(',')[1]);
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

/* Tekstsamenvatting om te delen met diëtist of in een Claude-chat te plakken. */
function weekSummaryText(n) {
  n = n || 7;
  // Vandaag telt alleen mee als er al iets is ingevuld; anders eindigt de week gisteren.
  const end = DB.days[todayKey()] ? todayKey() : addDays(todayKey(), -1);
  const keys = rangeKeys(end, n);
  const lines = [trf('Samenvatting van de laatste {count} dagen ({start} – {end})', { count: n, start: fmtDay(keys[0]), end: fmtDay(end) })];
  // gemiddelden bovenaan, zodat de lezer meteen het overzicht heeft
  const mean = name => { const v = keys.map(k => dv(name, k)).filter(isNum); return v.length ? { v: avg(v), n: v.length } : null; };
  const avgParts = [['kcal', 'Kcal', 0, ''], ['protein', 'Eiwit', 0, ' g'], ['sleepH', 'Slaap', 1, ' ' + tr('hours')], ['mood', 'Stemming', 1, '/10'], ['steps', 'Stappen', 0, '']].map(([name, label, dec, unit]) => {
    const m = mean(name); return m ? tr(label) + ' ' + fmtNum(m.v, dec) + unit : null;
  }).filter(Boolean);
  if (avgParts.length) lines.push(tr('Gemiddeld per dag met gegevens:') + ' ' + avgParts.join(' · '));
  lines.push('');
  for (const k of keys) {
    const d = DB.days[k]; if (!d) { lines.push(fmtDay(k, true) + ': ' + tr('Geen registratie')); continue; }
    const kc = dayNutr(d, 'kcal'), pr = dayNutr(d, 'protein');
    lines.push(fmtDay(k, true) + ': ' + (kc ? (kc.lb ? '≥ ' : '≈ ') + fmtNum(kc.v) + ' kcal' + (d.kcalOverride ? ' (' + tr('eigen dagschatting') + ')' : '') : tr('Kcal onbekend')) +
      (pr ? ' · ' + (pr.lb ? '≥ ' : '') + fmtNum(pr.v) + ' g ' + tr('eiwit') : '') +
      ' · ' + tr('Slaap') + ' ' + (isNum(d.sleepH) ? fmtNum(d.sleepH, 1) : '?') + ' ' + tr('hours') + ' · ' + tr('Energie') + ' ' + (isValidDailyRating(d.energy) ? d.energy + '/10' : '?') + ' · ' + tr('Stemming') + ' ' + (isValidDailyRating(d.mood) ? d.mood + '/10' : '?') + ' · ' + (isNum(d.steps) ? fmtNum(d.steps) : '?') + ' ' + tr('Stappen').toLocaleLowerCase(currentLocale()) + ' · ' + tr('Water').toLocaleLowerCase(currentLocale()) + ' ' + (isNum(dayWaterMl(d)) ? fmtNum(dayWaterMl(d) / 1000, 1) + ' l' : '?') + (isNum(d.weight) ? ' · ' + fmtNum(d.weight, 1) + ' kg' : ''));
    const acts = (d.activities || []).map(a => tr((ACTIVITIES[a.type] || ACTIVITIES.anders).label) + (isNum(a.min) ? ' ' + a.min + ' min' : ''));
    if (acts.length) lines.push('   ' + tr('Beweging') + ': ' + acts.join(', '));
    if (isNum(d.alcohol) && d.alcohol > 0) lines.push('   ' + tr('Alcohol') + ': ' + fmtNum(d.alcohol, d.alcohol % 1 ? 1 : 0) + ' ' + tr('glasses'));
    if (d.supplementsLogged) lines.push('   ' + tr('Supplementen') + ': ' + ((d.supplements || []).length ? d.supplements.map(s => s.name + (s.dose ? ' (' + s.dose + ')' : '')).join(', ') : tr('geen supplementen genomen')));
    for (const s of SLOT_ORDER) for (const m of (d.meals || []).filter(m => m.slot === s)) lines.push('   ' + tr(SLOTS[s]) + (m.time ? ' ' + m.time : '') + ': ' + (m.nothing ? tr('niets') : m.desc) + (isNum(m.kcal) ? ' (≈ ' + Math.round(m.kcal) + ' kcal' + (isNum(m.protein) ? ', ' + fmtNum(m.protein) + ' g ' + tr('eiwit') : '') + ')' : ''));
    if (d.notes || d.moodNote) lines.push('   ' + tr('Notitie:') + ' ' + [d.moodNote, d.notes].filter(Boolean).join(' · '));
  }
  lines.push('', tr('Kcal zijn ruwe schattingen. Slaap slaat op de nacht vóór die dag.') + ' ' + tr('“≥” = niet alles is geregistreerd.'));
  return lines.join('\n');
}
