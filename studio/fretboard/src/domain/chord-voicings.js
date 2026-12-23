import { mod, noteIndex, noteName } from "./theory.js";
import { stringPitches } from "./fretboard.js";

const chordFamilies = ["dyad", "triad", "tetrad", "octave", "strum"];
const labels = { dyad: "Dyad", triad: "Triad", tetrad: "Tetrad", octave: "Octave", strum: "Strum", power: "Power chord" };
const inversions = ["root position", "first inversion", "second inversion", "third inversion"];

export function chordVoicings(chord, tuning, {
  maxFret = 12,
  limit = 6,
  preferredPositions = [],
  family = "all",
  inversion = "root position",
  pitches = null
} = {}) {
  const root = noteIndex(chord?.root);
  if (root < 0 || !Array.isArray(tuning) || !tuning.length || !Number.isInteger(maxFret) || maxFret < 0 || limit < 1) return [];
  const open = pitches ?? stringPitches(tuning);
  if (!Array.isArray(open) || open.length !== tuning.length || !tuning.every((note, i) =>
    Number.isInteger(open[i]) && open[i] >= 0 && open[i] <= 127 &&
    mod(open[i]) === noteIndex(note) && (!i || open[i] > open[i - 1]))) return [];

  // A power chord is a deliberate substitution, even over a diminished degree.
  // Never inject a non-diatonic fifth into the normal "all" suggestions.
  const power = family === "power";
  if (!power && !Array.isArray(chord.notes)) return [];
  const pcs = (notes) => [...new Set(notes.map(noteIndex).filter((pc) => pc >= 0))];
  const triad = power ? [root, mod(root + 7)] : pcs(chord.notes);
  const tetrad = power ? [] : pcs(chord.tetradNotes || chord.notes);
  const families = family === "all" ? chordFamilies : [family];
  const preferred = new Set(preferredPositions.map(positionKey));
  const candidates = [];
  for (const type of families) {
    if (!Object.hasOwn(labels, type)) continue;
    const tones = type === "octave" ? [root] : type === "tetrad" ? tetrad : triad;
    if (!tones.includes(root) || (type === "tetrad" && tones.length !== 4)) continue;
    if ((type === "triad" || type === "strum") && tones.length !== 3) continue;
    const sizes = { dyad: [2], triad: [3], tetrad: [4], octave: [2], strum: [4, 5, 6], power: [2, 3] };
    const strings = open.map((base, string) => {
      const choices = [];
      for (let fret = 0; fret <= maxFret && base + fret <= 127; fret++) {
        const pitch = base + fret;
        const pc = mod(pitch);
        if (tones.includes(pc)) choices.push({ string, fret, pitch, pc, note: noteName(pc) });
      }
      return choices;
    });
    for (const size of sizes[type]) {
      visitShapes(strings, type, size, root, (shape) => {
        const sorted = [...shape].sort((a, b) => a.pitch - b.pitch || a.string - b.string);
        const bass = sorted[0];
        const name = bass.pc === root ? inversions[0] : inversions[tones.indexOf(bass.pc)];
        if (!power && type !== "octave" && inversion !== "any" && name !== inversion) return;
        const missing = tones.filter((pc) => !shape.some((p) => p.pc === pc)).map(noteName);
        if (missing.length && type !== "dyad") return;
        const fingering = fingerShape(shape);
        if (!fingering) return;
        const { fingers, fingerCount, fretSpan, highest, openCount, barres } = fingering;
        const stringSpan = shape.at(-1).string - shape[0].string;
        const skipped = stringSpan + 1 - size;
        const preferredCount = shape.filter((p) => preferred.has(positionKey(p))).length;
        const positions = sorted.map((p) => ({ ...p, finger: fingers.get(p.string) || 0 }));
        const crossed = shape.filter((p, i) => i && p.pitch <= shape[i - 1].pitch).length;
        const score = (missing.length ? 0 : 8) + (bass.pc === root ? 2 : 0)
          + (power ? (size === 3 ? 1.4 : 0) - shape[0].string * 0.6 : 0)
          + (type === "strum" ? (size - 3) * 1.25 : 0)
          + (type === "octave" && sorted[1].pitch - bass.pitch === 12 ? 2 : 0)
          + Math.min(openCount, 3) * 0.65
          - skipped * 1.8 - crossed * 2 - fretSpan * 0.85 - highest * 0.23
          - fingerCount * 0.35 - barres * 0.5
          + preferredCount * 2.4 + (preferredCount && preferredCount === preferred.size ? 1.4 : 0);
        candidates.push({
          type, inversion: name, bass: bass.note, notes: positions.map((p) => p.note),
          missing, positions, score, preferredCount, fretSpan, stringSpan, fingerCount,
          lowestPitch: bass.pitch, label: `${labels[type]} · ${name}`,
          positionLabel: positions.map((p) => `S${p.string + 1}F${p.fret}`).join(" ")
        });
      });
    }
  }
  candidates.sort((a, b) => b.score - a.score || a.fretSpan - b.fretSpan || a.lowestPitch - b.lowestPitch);
  if (families.length === 1) return candidates.slice(0, limit);
  const first = families.map((type) => candidates.find((candidate) => candidate.type === type)).filter(Boolean);
  return [...first, ...candidates.filter((candidate) => !first.includes(candidate))].slice(0, limit);
}

function positionKey({ string, fret }) {
  return `${string}-${fret}`;
}

// Search in physical string order. Prune impossible stretches before exploring
// the higher strings, so positions beyond fret 12 remain available too.
function visitShapes(strings, type, size, root, accept) {
  const picked = [];
  const contiguous = type === "strum" || type === "power";
  const distinct = type === "triad" || type === "tetrad" || type === "dyad";
  function visit(start, low, high) {
    const n = picked.length;
    if (n === size) return accept(picked);
    let last = strings.length - (size - n);
    if (n) last = Math.min(last, contiguous ? start : picked[0].string + 4);
    for (let s = start; s <= last; s++) {
      for (const p of strings[s]) {
        if (distinct && picked.some((q) => p.pc === q.pc)) continue;
        if (type === "power" && (n === 0 ? p.pc !== root : p.pitch - picked[0].pitch !== (n === 1 ? 7 : 12))) continue;
        if (type === "octave" && n && Math.abs(p.pitch - picked[0].pitch) < 12) continue;
        const min = p.fret ? Math.min(low, p.fret) : low;
        const max = Math.max(high, p.fret);
        if (max - min > (type === "power" ? 3 : min < 5 ? 3 : 4)) continue;
        picked.push(p);
        visit(s + 1, min, max);
        picked.pop();
      }
    }
  }
  visit(0, Infinity, 0);
}

// A barre can cross higher frets, but never a lower fret or an open string.
// Preserve individual fingers where possible, e.g. x02210 and 133211.
function fingerShape(shape) {
  const fretted = shape.filter((p) => p.fret);
  const frets = [...new Set(fretted.map((p) => p.fret))].sort((a, b) => a - b);
  const groups = [];
  for (const fret of frets) {
    let group;
    for (const p of shape) {
      if (p.fret < fret) group = null;
      if (p.fret !== fret) continue;
      if (!group) {
        group = [];
        groups.push(group);
      }
      group.push(p);
    }
  }
  if (groups.length > 4) return null;
  let spare = 4 - groups.length;
  // Split short, adjacent upper stops first. Leave a low barre intact if
  // otherwise we would need to bend a finger across several higher notes.
  const presses = [];
  for (const group of groups.reverse()) {
    const adjacent = group.at(-1).string - group[0].string + 1 === group.length;
    if (frets.length > 1 && adjacent && group.length - 1 <= spare) {
      spare -= group.length - 1;
      presses.unshift(...group.map((p) => [p]));
    } else {
      presses.unshift(group);
    }
  }
  const fingers = new Map();
  let barres = 0;
  let finger = 0;
  presses.forEach((group, i) => {
    // Stretch to 1–3 or 1–4 where possible, reserving remaining fingers.
    const wanted = group[0].fret - frets[0] + 1;
    finger = Math.max(finger + 1, Math.min(wanted, 5 - (presses.length - i)));
    if (group.length > 1) barres++;
    group.forEach((p) => fingers.set(p.string, finger));
  });
  const highest = frets.at(-1) || 0;
  return { fingers, fingerCount: presses.length, fretSpan: highest - (frets[0] || 0),
    highest, openCount: shape.length - fretted.length, barres };
}
