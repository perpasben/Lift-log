import * as db from '../db.js';
import { h, sheet } from '../ui.js';
import { icon } from '../icons.js';
import { muscleLoad, mapHeat, groupLoad, plannedGroups, periodRange, PERIODS, fmtSets, muscleKeyOf, MUSCLE_LABEL } from '../logic/stats.js';
import { weightsFor } from '../logic/muscles.js';
import { accent2 } from '../theme.js';

import { MM } from '../mmdata.js';

const [vx, , vw] = MM.viewBox.split(' ').map(Number);
const lab = (v) => (((MM.center[v] - vx) / vw) * 100).toFixed(1);
const DAY = 86400000;
const shortDate = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const isoDay = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function figures(counts, light, full = 10) {
  const muscles = Object.entries(MM.muscles).map(([key, d]) => `<path class="mm" data-m="${key}" fill="${mapHeat(counts[key] || 0, light, '#ff6b1f', full)}" d="${d}"/>`);
  return `<path fill="#16161a" d="${MM.sil}"/><path fill="#25252b" d="${MM.inert}"/>${muscles.join('')}`;
}

/** Muscles an exercise works and how much: main (1), helps (0.5-0.75), a little (0.25). */
export function exerciseWeights(ex) {
  const w = weightsFor(ex) || (muscleKeyOf(ex) ? { [muscleKeyOf(ex)]: 1 } : null);
  return w ? Object.entries(w).sort((a, b) => b[1] - a[1]) : [];
}

/** Small body map for one exercise: the muscles it works lit by how much it works them, with a short list. null when unknown. */
export function exerciseMuscles(ex, { light = accent2().hex } = {}) {
  const list = exerciseWeights(ex);
  if (!list.length) return null;
  const counts = Object.fromEntries(list.map(([k, w]) => [k, w * 10]));
  const svg = h('div', { class: 'mm-svg mini', html: `<svg viewBox="${MM.viewBox}" role="img" aria-label="Muscles this exercise works">${figures(counts, light, 10)}</svg>` });
  const word = (w) => (w >= 1 ? 'Main' : w >= 0.5 ? 'Helps' : 'A little');
  return h('div', { class: 'ex-muscles' }, h('div', { class: 'ex-mh' }, 'Muscles worked'), svg,
    h('div', { class: 'ex-ml' }, ...list.map(([k, w]) => h('span', { class: `ex-m ${w >= 1 ? 'main' : ''}` }, h('i', { style: `background:${mapHeat(w * 10, light)}` }), `${MUSCLE_LABEL[k]}`, h('em', {}, word(w))))));
}

/** The body map with its labels, a tap readout and the colour legend. `full` = sets that give the strongest colour. */
export function mapBlock(counts, { light = accent2().hex, full = 10, text = 'Tap a muscle.' } = {}) {
  const readout = h('div', { class: 'mm-read' }, text);
  const svg = h('div', { class: 'mm-svg', html: `<svg viewBox="${MM.viewBox}" role="img" aria-label="Muscle map, front and back">${figures(counts, light, full)}</svg>` });
  svg.querySelectorAll('.mm').forEach((p) => p.addEventListener('click', () => { const k = p.dataset.m; readout.replaceChildren(h('b', {}, MUSCLE_LABEL[k]), ` \u00b7 ${fmtSets(counts[k] || 0)} set${(counts[k] || 0) === 1 ? '' : 's'}`); }));
  const el = h('div', { class: 'mm-fig' }, svg, h('div', { class: 'mm-lab' }, h('span', { style: `left:${lab('front')}%` }, 'Front'), h('span', { style: `left:${lab('back')}%` }, 'Back')), readout,
    h('div', { class: 'mm-leg' }, h('span', {}, '0'), h('i', {}), h('span', {}, `${full}+ sets`)));
  el.svg = svg; el.paintTo = (c) => { svg.querySelectorAll('.mm').forEach((p) => p.setAttribute('fill', mapHeat(c[p.dataset.m] || 0, light, '#ff6b1f', full))); };
  return el;
}

/** One bar per muscle group; the colour is the one the busiest muscle of the group has on the map. */
export function groupBars(rows, { light = accent2().hex, full = 10 } = {}) {
  const max = rows[0]?.total || 1;
  return h('div', { class: 'card plain', style: 'margin-top:10px' }, ...rows.map((g) => h('div', { class: 'row', style: 'min-height:44px;padding:10px 2px' }, h('div', { class: 't', style: 'width:96px' }, g.name), h('div', { class: 'mm-bar' }, g.total > 0 ? h('i', { style: `width:${Math.max(6, (g.total / max) * 100)}%;background:${mapHeat(g.top, light, '#ff6b1f', full)}` }) : null), h('div', { class: `muted mono ${g.total > 0 ? '' : 'zero'}`, style: 'width:78px;white-space:nowrap;text-align:right' }, `${fmtSets(g.total)} set${g.total === 1 ? '' : 's'}`))));
}

/** `onPeriod(id)` is called with the chosen period at start and every time it changes (the Train strip follows it). */
export async function muscleMapSection({ onPeriod } = {}) {
  const [sessions, exList, settings, routines, asgList, gyms] = await Promise.all([db.all('sessions'), db.all('exercises'), db.kvGet('settings', {}), db.all('routines'), db.all('assignments'), db.all('gyms')]);
  const exs = Object.fromEntries(exList.map((e) => [e.id, e]));
  const expected = plannedGroups(routines, Object.fromEntries(asgList.map((a) => [a.id, a.exerciseId])), exs, gyms);
  let period = PERIODS.some(([id]) => id === settings.mapPeriod) ? settings.mapPeriod : 'd7';
  let custom = settings.mapCustom || null;
  if (period === 'custom' && !custom) period = 'd7';
  const light = accent2().hex;
  const box = h('div');
  const label = h('span', {});
  const save = async () => db.kvSet('settings', { ...(await db.kvGet('settings', {})), mapPeriod: period, mapCustom: custom });
  const periodLabel = () => (period === 'custom' && custom ? `${shortDate(custom.from)} \u2013 ${shortDate(custom.to)}` : PERIODS.find(([id]) => id === period)[1]);

  const paint = () => {
    label.textContent = periodLabel();
    onPeriod?.(period);
    const { counts, sessions: n, sets: total } = muscleLoad(sessions, exs, periodRange(period, Date.now(), custom));
    const rows = groupLoad(counts, expected);
    box.replaceChildren(
      mapBlock(counts, { light, text: n ? `${total} sets across ${n} workout${n > 1 ? 's' : ''}. Tap a muscle.` : 'Nothing trained in this period.' }),
      rows.length ? groupBars(rows, { light }) : null,
      rows.length ? h('p', { class: 'mm-note' }, 'A set counts for every muscle the exercise works, weighted by how much: dips give chest the most, then triceps and shoulders.') : null);
  };

  const askCustom = () => sheet((close) => {
    const to = h('input', { type: 'date', value: custom?.to || isoDay(Date.now()), max: isoDay(Date.now()) });
    const from = h('input', { type: 'date', value: custom?.from || isoDay(Date.now() - 30 * DAY), max: isoDay(Date.now()) });
    const err = h('p', { class: 'mm-err' }, '');
    return [h('h3', {}, 'Custom period'),
      h('div', { class: 'mm-dates' }, h('label', {}, h('span', {}, 'From'), from), h('label', {}, h('span', {}, 'To'), to)), err,
      h('button', { class: 'btn pri block', style: 'margin-top:16px', onclick: async () => {
        if (!from.value || !to.value) { err.textContent = 'Pick both dates.'; return; }
        if (from.value > to.value) { err.textContent = 'The start date is after the end date.'; return; }
        custom = { from: from.value, to: to.value }; period = 'custom'; await save(); close(); paint();
      } }, 'Apply')];
  });
  const choose = () => sheet((close) => [h('h3', {}, 'Period'),
    h('div', { class: 'card', style: 'margin-top:12px' }, ...PERIODS.map(([id, text]) => h('button', { class: 'row', 'aria-pressed': String(id === period), onclick: async () => {
      close();
      if (id === 'custom') { askCustom(); return; }
      period = id; await save(); paint();
    } }, h('div', { class: 'grow t' }, id === 'custom' && period === 'custom' && custom ? `Custom period \u00b7 ${periodLabel()}` : text), id === period ? h('span', { class: 'sel-ok', html: icon('check') }) : null)))]);

  paint();
  const picker = h('button', { class: 'mm-sel', 'aria-haspopup': 'dialog', onclick: choose }, label, h('span', { class: 'mm-chev', html: icon('chev') }));
  return h('div', {}, h('div', { class: 'mm-head' }, h('h2', {}, 'Muscles trained'), picker), box);
}
