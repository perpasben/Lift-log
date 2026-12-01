import * as db from './db.js';
import { BIG_PLAN, bigVariant, bigSlots, bigAssignments, CATALOG, ADDED_IN_4, ADDED_IN_5 } from './seed.js';
import { akey } from './logic/substitution.js';

/** No supersets: every exercise is its own block of normal sets. */
export function flattenBlocks(blocks) {
  const out = [];
  for (const b of blocks) {
    if (b.items.length <= 1) { out.push(b); continue; }
    b.items.forEach((it, i) => out.push({ ...b, id: `${b.id}${i + 1}`, items: [it] }));
  }
  return out;
}

/** One-time upgrades of stored data. Safe to run on every start. */
export async function migrate() {
  const v = await db.kvGet('schema', 1);
  if (v < 2) {
    const hasBig = !!(await db.get('gyms', 'big'));
    for (const r of await db.all('routines')) {
      r.blocks = flattenBlocks(r.blocks);
      if (hasBig && BIG_PLAN[r.id]) r.gymBlocks = { ...(r.gymBlocks || {}), big: bigVariant(r.id) };
      await db.put('routines', r);
    }
    if (hasBig) { await db.putMany('slots', bigSlots()); await db.putMany('assignments', bigAssignments()); }
  }
  if (v < 3) { // the big gym is called Sportrade
    const g = await db.get('gyms', 'big');
    if (g && g.name === 'Big gym') { g.name = 'Sportrade'; await db.put('gyms', g); }
  }
  if (v < 4) { // new built-in exercises for forearms, adductors, hip flexors, shins and neck
    for (const ex of CATALOG) if (ADDED_IN_4.includes(ex.id) && !(await db.get('exercises', ex.id))) await db.put('exercises', ex);
  }
  if (v < 5) { // Office: no face pull warm-up on Pull (the normal face pull block stays) and a cable hammer curl instead of dumbbells
    for (const ex of CATALOG) if (ADDED_IN_5.includes(ex.id) && !(await db.get('exercises', ex.id))) await db.put('exercises', ex);
    const pull = await db.get('routines', 'pull');
    if (pull) { pull.blocks = pull.blocks.filter((b) => !(b.kind === 'warmup' && b.items.some((i) => i.slotId === 'face-pull'))); await db.put('routines', pull); }
    const a = await db.get('assignments', akey('hammer', 'office'));
    if (a && a.exerciseId === 'dumbbell-hammer-curl') await db.put('assignments', { ...a, exerciseId: 'cable-hammer-curl' });
  }
  await db.kvSet('schema', 5);
}
