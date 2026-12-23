import { TUNINGS } from './fretboard/src/domain/tunings.js';
import { baseMidiForTuning } from './fretboard/src/audio.js';
import { noteName } from './fretboard/src/domain/theory.js';

export const presets = new Map([
  ...Object.entries(TUNINGS).map(([name, preset]) => [name, baseMidiForTuning(preset.notes)]),
  ['E♭ Standard', [39,44,49,54,58,63]], ['D Standard', [38,43,48,53,57,62]],
  ['C Standard', [36,41,46,51,55,60]], ['B Standard', [35,40,45,50,54,59]],
  ['Drop B', [35,42,47,52,56,61]], ['Drop A', [33,40,45,50,54,59]],
  ['Open G', [38,43,50,55,59,62]], ['Open E', [40,47,52,56,59,64]],
  ['Drop G 7', [31,38,43,48,53,57,62]], ['Drop E 8', [28,35,40,45,50,55,59,64]],
  ['Ukulele', [67,60,64,69]], ['Mandolin', [55,62,69,76]]
]);
export const pitchName = midi => noteName(midi).replace('#','♯');
export const octave = midi => Math.floor(midi / 12) - 1;
export const label = midi => pitchName(midi) + octave(midi);
export const frequency = (midi, a4) => a4 * 2 ** ((midi - 69) / 12);

export function validStrings(notes) {
  return Array.isArray(notes) && notes.length >= 1 && notes.length <= 12 &&
    notes.every(n => Number.isInteger(n) && n >= 17 && n <= 110);
}

// Short guitar notation uses the same octave choices as Fretboard. Explicit
// octaves also allow doubled strings, re-entrant tunings and other instruments.
export function parseStrings(text) {
  // Interpret a compact lower-case sequence such as eadgbe as six naturals.
  const raw = text.trim();
  const clean = /^[a-g]{4,8}$/.test(raw) ? raw.toUpperCase() :
    raw.replaceAll('♯','#').replaceAll('♭','b');
  const chunks = clean.split(/[\s,/-]+/);
  const items = chunks.length === 1 ? clean.match(/[A-Ga-g][#b]?\d?/g) : chunks;
  if (!items || (chunks.length === 1 && items.join('') !== clean)) return null;
  if (items.length >= 4 && items.length <= 8 && items.every(n => /^[a-gA-G][#b]?$/.test(n))) {
    return baseMidiForTuning(items);
  }
  const notes = items.map(token => {
    const m = /^([a-gA-G])([#b]?)(\d)$/.exec(token);
    if (!m) return NaN;
    const pc = {C:0,D:2,E:4,F:5,G:7,A:9,B:11}[m[1].toUpperCase()];
    return 12 * (Number(m[3]) + 1) + pc + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  });
  return validStrings(notes) ? notes : null;
}

export function targetFor(hz, a4, notes, lock) {
  const midi = 69 + 12 * Math.log2(hz / a4);
  let index = lock;
  if (notes.length && lock === null) {
    index = notes.reduce((best,n,i) =>
      Math.abs(n - midi) < Math.abs(notes[best] - midi) ? i : best, 0);
  }
  const target = notes[index] ?? Math.round(midi);
  return { target, index, cents:100 * (midi - target) };
}
