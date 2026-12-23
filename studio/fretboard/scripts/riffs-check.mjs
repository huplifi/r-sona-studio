import assert from "node:assert/strict";
import { baseMidiForTuning } from "../src/audio.js";
import { NOTE_NAMES } from "../src/domain/notes.js";
import { SCALES } from "../src/domain/scales.js";
import { STYLE_PROFILES } from "../src/domain/styles.js";
import { TUNINGS } from "../src/domain/tunings.js";
import { analyzeRiff, riffPassesBasicTrust } from "../src/riff-analysis.js";
import { asciiTab, generateRiff, remixPalmMute, riffEvents, stepNotes } from "../src/riff-engine.js";
import { generateBestRiff } from "../src/riff-selection.js";
import { normalizeRiffStep, normalizeSavedRiff, savedRiffSignature } from "../src/storage.js";
import { translateTab } from "../src/translator.js";

function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const random = seeded(536);
const fretLimits = { Easy: 5, Medium: 8, Hard: 12 };
const styles = Object.values(STYLE_PROFILES);
const tuning = TUNINGS["Open F/C"].notes;
function options(profile, overrides) {
  return {
    profile, tuning, root: "C", scale: SCALES[profile.scale].intervals, registerStrings: profile.preferredStrings,
    difficulty: "Medium", dissonance: 0.55, riffBars: 2, drone: 0.55, palmMute: profile.palmMute, random,
    ...overrides
  };
}

let checked = 0;
function verify(config) {
  const { tuning, registerStrings, root, scale, difficulty, dissonance, riffBars } = config;
  const midi = config.midi || baseMidiForTuning(tuning);
  const steps = generateBestRiff(config);
  const events = riffEvents(steps);
  const analysis = analyzeRiff(steps, config);
  const label = [config.profile.stringMotion, tuning.join(""), root, difficulty, registerStrings].join(" ");
  assert.equal(steps.length, 16 * riffBars, label);
  assert.ok(riffPassesBasicTrust(analysis, { allowOutsideScale: dissonance > 0.7 }), label);
  assert.equal(analysis.heldCount + analysis.restCount + analysis.playableEventCount, steps.length);
  let heldUntil = 0;
  events.forEach((event, index) => {
    assert.equal(event.step, index);
    assert.equal(event.bar, 1 + Math.floor(index / 16));
    assert.equal(event.beat, 1 + Math.floor((index % 16) / 4));
    assert.equal(event.held, index < heldUntil, label);
    if (index % 16 === 0) {
      assert.ok(!event.rest && event.accent, label);
      const rootReachable = registerStrings.some(string => (NOTE_NAMES.indexOf(root) + 120 - midi[string]) % 12 <= fretLimits[difficulty]);
      if (rootReachable) assert.equal(event.notes[0].interval, 0, label);
    }
    if (event.held) assert.ok(event.rest && !event.notes.length);
    if (event.rest) return;
    heldUntil = index + event.durationSteps;
    assert.ok(heldUntil <= event.bar * 16);
    const pitches = event.notes.map(note => {
      assert.ok(registerStrings.includes(note.string), label);
      assert.ok(note.fret >= 0 && note.fret <= fretLimits[difficulty], label);
      const pitch = midi[note.string] + note.fret;
      assert.equal((pitch - NOTE_NAMES.indexOf(root) + 12) % 12, note.interval, label);
      if (dissonance <= 0.7) assert.ok(scale.includes(note.interval), label);
      return pitch;
    });
    if (pitches.length === 2) {
      assert.ok([7, 12].includes(pitches[1] - pitches[0]), label);
      const [a, b] = event.notes;
      assert.ok(b.string > a.string && b.string - a.string <= 2, label);
      assert.ok(!a.fret || !b.fret || Math.abs(a.fret - b.fret) <= 3, label);
    }
  });
  checked++;
  return steps;
}

// Exercise the same six-candidate selector as the UI. Narrow registers and
// short fret ranges used to leak onto forbidden strings or mislabel the pitch.
for (const profile of styles) {
  for (const { notes } of Object.values(TUNINGS)) {
    const all = notes.map((_, i) => i);
    for (const root of NOTE_NAMES) for (const difficulty of Object.keys(fretLimits)) {
      for (const registerStrings of [all.slice(0, 3), all.slice(-3)]) {
        verify(options(profile, { tuning: notes, root, difficulty, registerStrings }));
      }
    }
  }
}

for (const profile of styles) {
  for (const { intervals: scale } of Object.values(SCALES)) {
    for (const riffBars of [1, 2, 4, 8]) {
      for (const registerStrings of [[1, 2, 3, 4], tuning.map((_, i) => i), profile.preferredStrings]) {
        for (const dissonance of [0.25, 0.85]) verify(options(profile, { registerStrings, scale, riffBars, dissonance }));
      }
    }
  }
}

const doom = STYLE_PROFILES.Doom;
const adjacent = asciiTab([10, 3, 11, 12].map(fret => ({ string: 0, fret })), tuning);
const lines = adjacent.split("\n");
assert.ok(lines.every(row => row.length === lines[0].length));
assert.equal(lines.at(-2), "C |10-3--11-12-|");
assert.equal(lines.at(-1), "  |1  e  &  a  |");
const converted = translateTab({ input: adjacent, source: tuning, target: tuning });
assert.equal(converted.translated, 4);
assert.equal(converted.missed, 0);
verify(options(doom, { root: "F#", difficulty: "Easy", tuning: TUNINGS["Open C"].notes }));
verify(options(doom, { midi: [36, 53, 60, 65, 69, 72], random: () => 0 }));
const wrong = analyzeRiff([{ string: 0, fret: 3, interval: 0 }], options(doom));
assert.ok(!riffPassesBasicTrust(wrong));
assert.equal(wrong.pitchMismatchCount, 1);
const ex = verify(options(doom, { random: seeded(19) }));
assert.ok(ex.some(s => s.held) && ex.some(s => s.rest && !s.held));
assert.deepEqual(ex.slice(0, 12).map(stepNotes), ex.slice(16, 28).map(stepNotes));
assert.equal(riffEvents(ex.slice(0, 1))[0].durationSteps, 1);
const saved = { style: "Doom", root: "C", tuning, tempo: 72, steps: ex };
assert.deepEqual(normalizeSavedRiff(saved).steps, ex);
assert.equal(savedRiffSignature(normalizeSavedRiff(saved)), savedRiffSignature(saved));
assert.equal(normalizeRiffStep({ interval: 5, notes: [{ string: 2, fret: 0, interval: 0 }] }, 0).notes[0].interval, 0);
for (const percent of [0, 40, 100]) {
  const muted = remixPalmMute(ex, percent);
  assert.equal(muted.filter(s => s.palmMuted).length, Math.round(ex.filter(s => !s.rest).length * percent / 100));
  assert.equal(asciiTab(muted, tuning), asciiTab(ex, tuning));
  assert.deepEqual(remixPalmMute(muted, doom.palmMute), ex);
}

// Keep audible controls and stylistic differences measurable, without
// locking the generator to a single sequence of random decisions.
function sample(profile, overrides = {}) {
  const config = options(profile, { random: seeded(811), registerStrings: tuning.map((_, i) => i), ...overrides });
  const samples = Array.from({ length: 32 }, () => generateBestRiff(config));
  const hits = samples.flat().filter(s => !s.rest);
  const strings = new Set(hits.flatMap(stepNotes).map(n => n.string));
  const ratio = predicate => hits.filter(predicate).length / hits.length;
  assert.ok(new Set(samples.map(steps => asciiTab(steps, tuning))).size > 8);
  return { hits: hits.length, strings, roots: ratio(s => !s.interval), muted: ratio(s => s.palmMuted),
    outside: ratio(s => !config.scale.includes(s.interval)), dyads: ratio(s => s.notes?.length === 2) };
}
for (const profile of styles) {
  assert.ok(sample(profile, { difficulty: "Easy" }).hits < sample(profile, { difficulty: "Hard" }).hits);
  assert.ok(sample(profile, { drone: 0.25 }).roots < sample(profile, { drone: 0.82 }).roots);
  assert.ok(sample(profile, { dissonance: 0.85 }).outside > 0);
  assert.ok(generateRiff(options(profile, { random: () => 0.999 })).some(s => !s.rest));
}
const heavy = sample(doom);
const black = sample(STYLE_PROFILES["Black Metal"]);
const chug = sample(STYLE_PROFILES.Metalcore);
assert.ok(heavy.hits < chug.hits && chug.hits < black.hits);
assert.ok(heavy.dyads > 0 && chug.muted > heavy.muted && heavy.muted > black.muted);
assert.ok(Math.max(...heavy.strings) < 4 && Math.min(...black.strings) >= 3);
assert.equal(sample(STYLE_PROFILES.Progressive).strings.size, tuning.length);
assert.ok(chug.strings.size > 3);
console.log(`Verified ${checked} selected riffs plus style, control, timing, pitch, and storage checks.`);
