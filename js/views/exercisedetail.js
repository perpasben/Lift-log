import { h } from '../ui.js';
import { exercisePhoto } from '../photos.js';
import { exerciseMuscles } from './musclemap.js';
import { howTo } from '../howto.js';

/** The exercise's photo as a band, its middle part showing, fading out softly at the top and bottom. null without a photo. */
export function photoBand(ex) {
  const pic = exercisePhoto(ex);
  return pic ? h('div', { class: 'pic-band', style: `background-image:url(${pic})`, role: 'img', 'aria-label': ex?.name || 'Exercise photo' }) : null;
}

/** Description, photo band and muscle map: the body of every exercise detail (workout menu, plan row, Library). */
export function exerciseBody(ex, { how = howTo(ex) } = {}) {
  return [h('p', { class: 'how' }, how || 'No description yet.'), photoBand(ex), exerciseMuscles(ex)].filter(Boolean);
}
