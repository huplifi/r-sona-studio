import assert from "node:assert/strict";
import { chordVoicings } from "../src/domain/chord-voicings.js";
import { INTERVALS } from "../src/domain/intervals.js";
import { intervalFor, noteIndex, noteName, scaleTriads } from "../src/domain/theory.js";

// The original synesthesia mapping, including the theme-dependent root outline.
const minor = ["triangle-down", "#4CE6D0", "#4CE6D0", "#19B49D"];
const major = ["triangle-up", "#AFE64C", "#AFE64C", "#7EB519"];
const perfect = ["circle", "#834CE6", "#B494F0", "#4F19B4"];
const root = ["square", { dark: "#F1F1F1", light: "#1D1D1D" }, "#FFFFFF", "#000000"];
const tritone = ["pentagon-up", "#E64C62", "#EC7A8B", "#B61931"];
const identity = [root, minor, major, minor, major, perfect, tritone, perfect, minor, major, minor, major];
assert.equal(INTERVALS.length, 12);
identity.forEach((expected, i) => {
  const { semitone, shape, stroke, text } = intervalFor(i);
  assert.equal(semitone, i);
  assert.deepEqual([shape, stroke, text.dark, text.light], expected);
});

const openC = [36, 43, 48, 55, 60, 64];
const openF = [36, 41, 48, 53, 57, 60];
const standard = [40, 45, 50, 55, 59, 64];
const cMajor = scaleTriads("Major (Ionian)", "C")[0];
const get = (pitches, family, chord = cMajor, options = {}) =>
  chordVoicings(chord, pitches.map(noteName), { pitches, family, limit: 16, ...options });
const frets = (v) => v.positions.map((p) => p.fret);
assert.deepEqual(frets(get(openC, "power")[0]), [0, 0, 0]);
assert.deepEqual(frets(get(openF, "power")[0]), [0, 2, 0]);
assert.deepEqual(frets(get(openC, "power", { root: "D" })[0]), [2, 2, 2]);
assert.deepEqual(frets(get(standard, "power")[0]), [3, 5, 5]);
assert.deepEqual(get(standard, "power")[0].positions.map((p) => p.finger), [1, 3, 4]);
assert.deepEqual(frets(get(openC, "strum")[0]), [0, 0, 0, 0, 0, 0]);
assert.deepEqual(frets(get(standard, "strum")[0]), [3, 2, 0, 1, 0]);
assert.equal(get(openF, "strum", cMajor, { maxFret: 0 }).length, 0);
assert.equal(get(openC, "strum", cMajor, { limit: 0 }).length, 0);
const preferredPositions = [0, 1, 2].map((string) => ({ string, fret: 12 }));
assert.equal(get(openC, "power", cMajor, { preferredPositions })[0].preferredCount, 3);
assert.equal(chordVoicings(cMajor, [..."CGCGCE"], { pitches: openF }).length, 0);
assert.equal(chordVoicings(cMajor, [..."CGCGCE"], { pitches: [36, 43, 36, 55, 60, 64] }).length, 0);
assert.equal(chordVoicings(cMajor, [..."CGCGCE"], { pitches: [36] }).length, 0);
assert.equal(get(openC.map((n) => n - 12), "power")[0].lowestPitch, 24);

let checked = 0;
for (const pitches of [openC, openF, standard]) {
  for (const chord of scaleTriads("Major (Ionian)", "C")) {
    for (const family of ["power", "dyad", "triad", "tetrad", "octave", "strum"]) {
      const result = get(pitches, family, chord, { inversion: "any", maxFret: 20 });
      assert(result.length > 0 && result.length <= 16);
      const keys = new Set();
      for (const v of result) {
        checked++;
        assert(!keys.has(v.positionLabel));
        keys.add(v.positionLabel);
        assert.equal(v.type, family);
        const shape = v.positions;
        const pcs = new Set(shape.map((p) => p.pc));
        const pressed = shape.filter((p) => p.fret > 0);
        const fingers = new Set(pressed.map((p) => p.finger));
        assert.equal(fingers.size, v.fingerCount);
        assert.equal(v.fretSpan, pressed.length ? Math.max(...pressed.map((p) => p.fret)) - Math.min(...pressed.map((p) => p.fret)) : 0);
        assert(v.fretSpan <= 4);
        assert.equal(new Set(shape.map((p) => p.string)).size, shape.length);
        for (const p of shape) {
          assert.equal(p.pitch, pitches[p.string] + p.fret);
          assert.equal(p.pc, p.pitch % 12);
          assert(p.fret >= 0 && p.fret <= 20);
          assert(p.fret ? p.finger >= 1 && p.finger <= 4 : p.finger === 0);
        }
        for (const f of fingers) {
          const stops = shape.filter((p) => p.finger === f);
          assert(stops.every((p) => p.fret === stops[0].fret));
          const strings = stops.map((p) => p.string);
          assert(shape.every((p) => p.string < Math.min(...strings) || p.string > Math.max(...strings) || p.fret >= stops[0].fret));
        }
        if (family === "power") {
          assert.equal(v.inversion, "root position");
          assert.equal(shape[0].pc, noteIndex(chord.root));
          assert.deepEqual(shape.map((p) => p.pitch - v.lowestPitch), shape.length === 2 ? [0, 7] : [0, 7, 12]);
          assert.equal(v.stringSpan, shape.length - 1);
          assert.equal(v.missing.length, 0);
        } else if (family === "strum" || family === "triad" || family === "tetrad") {
          assert.deepEqual(pcs, new Set((family === "tetrad" ? chord.tetradNotes : chord.notes).map(noteIndex)));
          if (family === "strum") assert.equal(v.stringSpan, shape.length - 1);
        }
      }
    }
  }
}
for (const [i, inversion] of ["root position", "first inversion", "second inversion", "third inversion"].entries()) {
  const result = get(standard, "tetrad", cMajor, { inversion });
  assert(result.length > 0 && result.every((v) => v.bass === cMajor.tetradNotes[i]));
}
console.log(`Checked ${checked} voicings and all 12 original interval shapes and colors.`);
