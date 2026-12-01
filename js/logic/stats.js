import { suggestNext } from './progression.js';
import { weightsFor } from './muscles.js';
import { akey } from './substitution.js';
// Calendar and progress helpers. Pure functions over stored sessions.
export const dayKey = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Monday-first month grid. Each cell: {key, day, inMonth, sessions[]} */
export function monthGrid(year, month, sessions) {
  const by = new Map();
  for (const s of sessions) { const k = dayKey(s.start); if (!by.has(k)) by.set(k, []); by.get(k).push(s); }
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7; // Monday = 0
  const start = new Date(year, month, 1 - lead);
  const weeks = [];
  for (let w = 0; w < 6; w++) {
    const row = [];
    for (let d = 0; d < 7; d++) {
      const dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + d);
      const key = dayKey(dt.getTime());
      row.push({ key, day: dt.getDate(), inMonth: dt.getMonth() === month, sessions: by.get(key) || [] });
    }
    if (w >= 4 && !row.some((c) => c.inMonth)) break; // drop a trailing empty week
    weeks.push(row);
  }
  const inMonth = sessions.filter((s) => { const d = new Date(s.start); return d.getFullYear() === year && d.getMonth() === month; });
  const minutes = inMonth.reduce((n, s) => n + Math.max(0, Math.round((s.end - s.start) / 60000)), 0);
  return { weeks, count: inMonth.length, minutes };
}

export const est1rm = (w, r) => (!r || r <= 0 ? 0 : r === 1 ? w : Math.round(w * (1 + r / 30) * 10) / 10);

export function metricsFor(type) {
  if (type === 't') return [['time', 'Best time']];
  if (type === 'rr') return [['reps', 'Reps']];
  if (type === 'bw') return [['reps', 'Best reps'], ['top', 'Extra kg']];
  return [['top', 'Top weight'], ['e1rm', 'Est. 1RM'], ['volume', 'Volume']];
}

/** Ascending series [{t, v}] of one metric for an exercise at a gym (gymId null = all gyms). */
export function exerciseSeries(sessions, exerciseId, gymId, metric) {
  const out = [];
  for (const s of [...sessions].sort((a, b) => a.start - b.start)) {
    if (gymId && s.gymId !== gymId) continue;
    const e = s.entries.find((x) => x.exerciseId === exerciseId);
    if (!e) continue;
    const sets = e.sets.filter((x) => !x.warm && x.done !== false);
    if (!sets.length) continue;
    let v;
    if (metric === 'top') v = Math.max(...sets.map((x) => x.w || 0));
    else if (metric === 'e1rm') v = Math.max(...sets.map((x) => est1rm(x.w || 0, x.r || 0)));
    else if (metric === 'volume') v = sets.reduce((n, x) => n + (x.w || 0) * (x.r || 0), 0);
    else if (metric === 'time') v = Math.max(...sets.map((x) => x.t || 0));
    else v = Math.max(...sets.map((x) => x.r || 0));
    out.push({ t: s.start, v: Math.round(v * 10) / 10, sessionId: s.id });
  }
  return out;
}

/** Round axis range to tidy ticks. */
export function niceRange(min, max, ticks = 3) {
  if (min === max) { const pad = Math.max(1, Math.abs(min) * 0.1); min -= pad; max += pad; }
  const span = max - min;
  const raw = span / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const vals = [];
  for (let v = lo; v <= hi + step / 2; v += step) vals.push(Math.round(v * 100) / 100);
  return { lo, hi, step, ticks: vals };
}

/* ---------- muscle load (map of what was trained) ---------- */
export const MUSCLE_KEY = { Chest: 'chest', Shoulders: 'shoulders', 'Rear delts': 'rearDelts', 'Rotator cuff': 'rearDelts', Triceps: 'triceps', Biceps: 'biceps', Quads: 'quads', Hamstrings: 'hamstrings', Glutes: 'glutes', Calves: 'calves', Abs: 'abs', Forearms: 'forearms', Adductors: 'adductors', 'Hip flexors': 'hips', Shins: 'shins', Neck: 'neck' };
export const MUSCLE_LABEL = { chest: 'Chest', shoulders: 'Shoulders', rearDelts: 'Rear delts', biceps: 'Biceps', triceps: 'Triceps', lats: 'Lats', upperBack: 'Upper back', lowerBack: 'Lower back', abs: 'Abs', glutes: 'Glutes', quads: 'Quads', hamstrings: 'Hamstrings', calves: 'Calves', forearms: 'Forearms', adductors: 'Adductors', hips: 'Hip flexors', shins: 'Shins', neck: 'Neck' };

/** The few bars under the muscle map: the map is detailed, the list is not. */
export const MAP_GROUPS = [
  ['Chest', ['chest']], ['Back', ['lats', 'upperBack', 'lowerBack']], ['Shoulders', ['shoulders', 'rearDelts', 'neck']],
  ['Arms', ['biceps', 'triceps', 'forearms']], ['Core', ['abs']], ['Legs', ['quads', 'hamstrings', 'glutes', 'calves', 'adductors', 'hips', 'shins']],
];
/**
 * Sets per group (sorted high to low) and the busiest muscle of each, whose colour the bar uses.
 * `expected` = groups you are supposed to train: they stay in the list at 0 when untouched. Other untrained groups are left out.
 */
export function groupLoad(counts, expected = []) {
  return MAP_GROUPS.map(([name, keys]) => ({ name, total: keys.reduce((n, k) => n + (counts[k] || 0), 0), top: Math.max(0, ...keys.map((k) => counts[k] || 0)) }))
    .filter((g) => g.total > 0 || expected.includes(g.name)).sort((a, b) => b.total - a.total);
}

/** The groups your routines train: the main muscle (weight 1) of every exercise in every gym's plan. */
export function plannedGroups(routines, assignments, exercises, gyms) {
  const keys = new Set();
  for (const r of routines) for (const g of gyms) for (const b of (r.gymBlocks?.[g.id] || r.blocks || [])) for (const it of b.items) {
    const ex = exercises[assignments[akey(it.slotId, g.id)]];
    const w = weightsFor(ex) || (muscleKeyOf(ex) ? { [muscleKeyOf(ex)]: 1 } : null);
    for (const [k, v] of Object.entries(w || {})) if (v === 1) keys.add(k);
  }
  return MAP_GROUPS.filter(([, ks]) => ks.some((k) => keys.has(k))).map(([name]) => name);
}

/** Periods for the muscle map. */
export const PERIODS = [['d7', 'The last 7 days'], ['week', 'This week (Mon\u2013Fri)'], ['d14', 'The last 14 days'], ['d28', 'The last 28 days'], ['d90', 'The last 90 days'], ['year', 'This year'], ['m12', 'The last 12 months'], ['all', 'Since start'], ['custom', 'Custom period']];
/** Monday 00:00 to Friday 23:59:59.999 of the week `now` falls in (local time). */
export function weekWindow(now = Date.now()) {
  const mon = weekStart(now);
  const fri = new Date(mon); fri.setDate(fri.getDate() + 4); fri.setHours(23, 59, 59, 999);
  return { from: mon, to: fri.getTime() };
}
/** muscleLoad range for a period id. `custom` = {from, to} as YYYY-MM-DD (local days, both included). */
export function periodRange(id, now = Date.now(), custom = null) {
  const days = { d7: 7, d14: 14, d28: 28, d90: 90, m12: 365 }[id];
  if (days) return { days };
  if (id === 'week') return weekWindow(now);
  if (id === 'year') return { from: new Date(new Date(now).getFullYear(), 0, 1).getTime(), to: now };
  if (id === 'custom' && custom?.from && custom?.to) {
    const [fy, fm, fd] = custom.from.split('-').map(Number), [ty, tm, td] = custom.to.split('-').map(Number);
    return { from: new Date(fy, fm - 1, fd).getTime(), to: new Date(ty, tm - 1, td, 23, 59, 59, 999).getTime() };
  }
  return { from: 0, to: now }; // since start
}

/** Which back muscle an exercise trains: lower back (deadlifts, extensions), upper back (rows, shrugs) or lats (pulls, pulldowns, hangs). */
export function muscleKeyOf(ex) {
  if (!ex) return null;
  if (ex.muscle !== 'Back') return MUSCLE_KEY[ex.muscle] || null;
  const n = `${ex.id || ''} ${ex.name || ''}`.toLowerCase();
  if (/deadlift|good.?morning|hyperext|back.?extension|superman/.test(n)) return 'lowerBack';
  if (/\brow\b|shrug|face.?pull|upright|rack.?pull/.test(n)) return 'upperBack';
  return 'lats';
}

/**
 * Working sets per muscle over a rolling window.
 * range: {days:n} (rolling, ends now) or {workouts:n} (latest n sessions that have lifting entries).
 */
export function muscleLoad(sessions, exercises, range, now = Date.now()) {
  let used = [...sessions].filter((s) => s.entries.length).sort((a, b) => b.start - a.start);
  if (range.workouts) used = used.slice(0, range.workouts);
  else if (range.from != null) used = used.filter((s) => s.start >= range.from && s.start <= (range.to ?? now));
  else used = used.filter((s) => s.start > now - range.days * 86400000 && s.start <= now);
  // counts: weighted sets per muscle (see muscles.js); sets: plain working sets, each counted once
  const counts = {}, last = {};
  let sets = 0;
  for (const s of used) for (const e of s.entries) {
    const ex = exercises[e.exerciseId];
    const own = muscleKeyOf(ex);
    const w = weightsFor(ex) || (own ? { [own]: 1 } : null);
    if (!w) continue;
    const n = e.sets.filter((x) => !x.warm && x.done !== false).length;
    if (!n) continue;
    sets += n;
    for (const [key, weight] of Object.entries(w)) { counts[key] = (counts[key] || 0) + n * weight; last[key] = Math.max(last[key] || 0, s.start); }
  }
  return { counts, last, sets, sessions: used.length, from: used.length ? used.at(-1).start : null };
}

/** Sets with at most one decimal: 7, 7.5, 3.3 */
export const fmtSets = (n) => String(Math.round(n * 10) / 10);

let END = [255, 107, 31];
/** The colour the heat ramp ends in (the second accent). */
export function setHeatRamp(mid) { END = mid; }

/** Mix grey -> accent by intensity 0..1 (returns #rrggbb). */
export function heat(count, full = 10, end = END) {
  const t = count > 0 ? 0.3 + 0.7 * Math.min(1, count / full) : 0;
  const a = [45, 45, 51];
  return `#${a.map((c, i) => Math.round(c + (end[i] - c) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** Muscle map colour: idle grey when untrained, otherwise from the light accent (few sets) to the full accent (`full` sets or more). */
export function mapHeat(count, light = '#ffc9a2', strong = '#ff6b1f', full = 10, idle = '#2d2d33') {
  if (!(count > 0)) return idle;
  const t = Math.min(1, count / full);
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = rgb(light), b = rgb(strong);
  return `#${a.map((c, i) => Math.round(c + (b[i] - c) * t).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * How long today's workout will probably take, from how long your past workouts took (median, so a long outlier does not skew it).
 * 1) the same routine at the same gym, 2) workouts with about as many exercises, 3) your pace per exercise, 4) a rough guess.
 */
export function estimateMinutes(sessions, { routineId, gymId, count, sets = 0 }) {
  const mins = (s) => Math.round((s.end - s.start) / 60000);
  const med = (a) => { const v = [...a].sort((x, y) => x - y), m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
  const lifting = sessions.filter((s) => s.entries?.length && mins(s) >= 15 && mins(s) <= 150).sort((a, b) => b.start - a.start);
  const same = lifting.filter((s) => s.routineId === routineId && s.gymId === gymId).slice(0, 6);
  if (same.length >= 2) return { minutes: Math.round(med(same.map(mins))), basis: 'routine' };
  const alike = lifting.filter((s) => Math.abs(s.entries.length - count) <= 1).slice(0, 8);
  if (alike.length >= 3) return { minutes: Math.round(med(alike.map(mins))), basis: 'size' };
  if (lifting.length >= 3 && count) return { minutes: Math.round(med(lifting.map((s) => mins(s) / s.entries.length)) * count), basis: 'pace' };
  return { minutes: Math.round((sets || count * 3) * 3), basis: 'guess' };
}

/** "today", "yesterday", "3 days ago" */
export function ago(ms, now = Date.now()) {
  const d = Math.floor((now - ms) / 86400000);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
}

/* ---------- "Tip": what got a lot of work and what was neglected ---------- */
export const TIP_GROUPS = { chest: ['chest'], back: ['lats', 'upperBack', 'lowerBack'], shoulders: ['shoulders', 'rearDelts'], arms: ['biceps', 'triceps'], legs: ['quads', 'hamstrings', 'glutes', 'calves'] };
const TIP_COVERS = { push: ['chest', 'shoulders', 'arms'], pull: ['back', 'arms', 'shoulders'], leg: ['legs'] };
const TIP_NEXT = { push: 'Push', pull: 'Pull', leg: 'Leg' };
const listWords = (a) => (a.length === 2 ? `${a[0]} and ${a[1]}` : a[0]);

/**
 * One or two plain sentences, or null when there is nothing useful to say.
 * counts: working sets per muscle over the last two weeks (see muscleLoad).
 */
export function trainingTip(counts, nextRoutineId) {
  const g = Object.fromEntries(Object.entries(TIP_GROUPS).map(([k, keys]) => [k, keys.reduce((n, m) => n + (counts[m] || 0), 0)]));
  const total = Object.values(g).reduce((a, b) => a + b, 0);
  if (total < 8) return null; // not enough recent training to say anything
  const avg = total / Object.keys(g).length;
  const asc = Object.entries(g).sort((a, b) => a[1] - b[1]);
  const much = [...asc].reverse().filter(([, n]) => n >= Math.max(10, avg * 1.2)).slice(0, 2).map((e) => e[0]);
  const little = asc.filter(([k, n]) => n <= Math.max(2, avg * 0.35) && !much.includes(k)).slice(0, 2).map((e) => e[0]);
  if (!much.length && !little.length) return null;
  let text;
  if (much.length && little.length) text = `You trained ${listWords(much)} a lot in the past two weeks and neglected ${listWords(little)}.`;
  else if (little.length) text = `You haven't trained ${listWords(little)} much in the past two weeks.`;
  else text = `You trained ${listWords(much)} the most in the past two weeks. Nothing is falling behind.`;
  if (little.length && TIP_COVERS[nextRoutineId]?.some((k) => little.includes(k))) text += ` ${TIP_NEXT[nextRoutineId]} is up next, which helps.`;
  return text;
}

/* ---------- carousel insights ---------- */
/** Workouts per rolling 7-day bucket, oldest first; the last bucket is "the last 7 days". */
export function weeklyCounts(sessions, now = Date.now(), weeks = 6) {
  const out = Array(weeks).fill(0);
  for (const s of sessions) {
    if (!s.entries?.length) continue;
    const age = now - s.start;
    if (age < 0) continue;
    const i = Math.floor(age / (7 * 86400000));
    if (i < weeks) out[weeks - 1 - i]++;
  }
  return out;
}

const WEEK = 7 * 86400000;
/** Monday 00:00 (local) of the week a timestamp falls in. */
export const weekStart = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };

/** Days you trained in each of the last `weeks` calendar weeks (Mon-Sun), oldest first: [{start, days}]. */
export function trainingDaysPerWeek(sessions, now = Date.now(), weeks = 12) {
  const first = weekStart(now) - (weeks - 1) * WEEK;
  const out = Array.from({ length: weeks }, (_, i) => ({ start: first + i * WEEK, days: new Set() }));
  for (const s of sessions) {
    if (!s.entries?.length || s.start < first || s.start > now) continue;
    const i = Math.min(weeks - 1, Math.floor((weekStart(s.start) - first) / WEEK + 0.5));
    out[i].days.add(dayKey(s.start));
  }
  return out.map((w) => ({ start: w.start, days: w.days.size }));
}

/** How strong a set was: estimated max for weight x reps, reps for bodyweight and reps-only, seconds for timed. 0 for warm-up or undone sets. */
export function setStrength(type, x) {
  if (x.warm || x.done === false) return 0;
  if (type === 'wr') return x.w > 0 && x.r > 0 ? x.w * (1 + Math.min(x.r, 12) / 30) : 0;
  if (type === 't') return x.t > 0 ? x.t : 0;
  return x.r > 0 ? x.r : 0;
}

/**
 * One number for "am I getting stronger?": for every lift you log (an exercise at a gym) take its best effort of each week
 * (weight x reps as an estimated max; reps or seconds for bodyweight and timed lifts), compare with where that lift started,
 * and take the median across your lifts. 100 = the day you started.
 * Needs 3 lifts with at least 4 weeks of data; a lift not done for 8 weeks drops out until you do it again.
 * @returns {{points: {t:number, v:number}[], lifts:number} | null}
 */
export function strengthIndex(sessions, exercises, now = Date.now()) {
  const value = setStrength;
  const lifts = new Map(); // key -> Map(weekStart -> best)
  for (const s of sessions) {
    if (!s.entries?.length || s.start > now) continue;
    const wk = weekStart(s.start);
    for (const e of s.entries) {
      const type = exercises[e.exerciseId]?.type;
      if (!type) continue;
      const best = Math.max(0, ...(e.sets || []).map((x) => value(type, x)));
      if (!best) continue;
      const key = `${e.exerciseId}@${s.gymId}`;
      if (!lifts.has(key)) lifts.set(key, new Map());
      const m = lifts.get(key); m.set(wk, Math.max(m.get(wk) || 0, best));
    }
  }
  const usable = [...lifts.values()].filter((m) => m.size >= 4).map((m) => {
    const weeks = [...m.keys()].sort((a, b) => a - b);
    return { m, weeks, base: Math.max(m.get(weeks[0]), m.get(weeks[1])) };
  });
  if (usable.length < 3) return null;
  const startW = Math.min(...usable.map((l) => l.weeks[1]));
  const points = [];
  for (let w = startW; w <= weekStart(now); w += WEEK) {
    const ratios = [];
    for (const l of usable) {
      if (w < l.weeks[1]) continue;
      let v = 0, last = 0;
      for (const k of l.weeks) if (k <= w) { v = l.m.get(k); last = k; }
      if (w - last > 8 * WEEK) continue;
      ratios.push(v / l.base);
    }
    if (ratios.length < 3) continue;
    ratios.sort((a, b) => a - b);
    const mid = ratios.length >> 1;
    points.push({ t: w, v: Math.round((ratios.length % 2 ? ratios[mid] : (ratios[mid - 1] + ratios[mid]) / 2) * 1000) / 10 });
  }
  return points.length >= 2 ? { points, lifts: usable.length } : null;
}

/**
 * The most useful progress note about one lift at one gym over the last `days`:
 *  - stall: the same top set (weight x reps, or reps for bodyweight) for 4+ workouts in a row
 *  - gain: biggest improvement since the first workout in the window
 * Returns null when nothing stands out.
 */
export function progressInsight(sessions, exercises, gyms, now = Date.now(), days = 120, opts = {}) {
  const since = now - days * 86400000;
  const inc = Object.fromEntries(gyms.map((g) => [g.id, g.increment || 2.5]));
  const by = new Map();
  for (const s of [...sessions].sort((a, b) => a.start - b.start)) {
    if (s.start < since) continue;
    if (opts.gymId && s.gymId !== opts.gymId) continue;
    for (const e of s.entries) {
      if (opts.filter && !opts.filter(e.exerciseId)) continue;
      const sets = e.sets.filter((x) => !x.warm && x.done !== false);
      if (!sets.length) continue;
      const key = `${e.exerciseId}|${s.gymId}`;
      if (!by.has(key)) by.set(key, []);
      by.get(key).push({ t: s.start, sets });
    }
  }
  let stall = null, gain = null;
  for (const [key, list] of by) {
    if (list.length < 4) continue;
    const [exerciseId, gymId] = key.split('|');
    const type = exercises[exerciseId]?.type || 'wr';
    if (type === 't') continue;
    const pts = list.map(({ t, sets }) => {
      const top = Math.max(...sets.map((x) => x.w || 0));
      const reps = Math.max(...sets.filter((x) => (x.w || 0) === top).map((x) => x.r || 0));
      return { t, top, reps, bestReps: Math.max(...sets.map((x) => x.r || 0)) };
    });
    const repsMode = pts.every((p) => p.top === 0);
    const val = (p) => (repsMode ? p.bestReps : p.top);
    const sig = (p) => (repsMode ? `${p.bestReps}` : `${p.top}x${p.reps}`);
    let k = 1;
    for (let i = pts.length - 2; i >= 0 && sig(pts[i]) === sig(pts.at(-1)); i--) k++;
    const series = pts.slice(-10).map((p) => ({ t: p.t, v: val(p) }));
    const base = { exerciseId, gymId, repsMode, series, increment: inc[gymId] || 2.5 };
    if (k >= 4 && (!stall || k > stall.k || (k === stall.k && pts.at(-1).t > stall.last))) {
      stall = { ...base, kind: 'stall', k, w: pts.at(-1).top, r: pts.at(-1).reps, last: pts.at(-1).t };
    }
    const d = val(pts.at(-1)) - val(pts[0]);
    const min = repsMode ? 2 : inc[gymId] || 2.5;
    if (d >= min && val(pts[0]) > 0) {
      const rel = d / val(pts[0]);
      if (!gain || rel > gain.rel) gain = { ...base, kind: 'gain', from: val(pts[0]), to: val(pts.at(-1)), since: pts[0].t, rel };
    }
  }
  return stall || gain || null;
}

/** Muscles each routine works (matches the catalog's `muscle` field). */
export const ROUTINE_MUSCLES = { push: ['Chest', 'Shoulders', 'Triceps'], pull: ['Back', 'Biceps', 'Rear delts'], leg: ['Quads', 'Hamstrings', 'Glutes', 'Calves'] };

/**
 * "Last time" note for today's workout: the first planned lift that has history at this gym.
 * planned: [{id, repMin, repMax}] in workout order.
 */
export function lastTimeNote(sessions, planned, gymId, exercises, increment = 2.5) {
  for (const p of planned) {
    const ex = exercises[p.id];
    if (!ex || ex.type === 't') continue;
    const hist = sessions.filter((s) => s.gymId === gymId).sort((a, b) => b.start - a.start);
    for (const s of hist) {
      const e = s.entries.find((x) => x.exerciseId === p.id);
      const sets = e?.sets.filter((x) => !x.warm && x.done !== false);
      if (!sets?.length) continue;
      const top = Math.max(...sets.map((x) => x.w || 0));
      const reps = Math.max(...sets.filter((x) => (x.w || 0) === top).map((x) => x.r || 0));
      const sug = suggestNext(sets, { repMin: p.repMin || 8, repMax: p.repMax || 12, increment });
      const was = top ? `${top} kg \u00d7 ${reps}` : `${reps} reps`;
      const next = sug.bumped ? `Try ${sug.weight} kg.` : `Aim for ${sug.reps} reps${top ? ` at ${top} kg` : ''}.`;
      return `${ex.name}: last time ${was}, ${new Date(s.start).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}. ${next}`;
    }
  }
  return null;
}
