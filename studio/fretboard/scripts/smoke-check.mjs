import { NOTE_NAMES } from "../src/domain/notes.js";
import { baseMidiForTuning, meterDefinition, midiToFrequency } from "../src/audio.js";
import { chordVoicings } from "../src/domain/chord-voicings.js";
import { customChordMatches, customScaleMatches, customUsefulnessProfile } from "../src/domain/custom-mode.js";
import { SCALES } from "../src/domain/scales.js";
import { STYLE_PROFILES } from "../src/domain/styles.js";
import { scaleStepPattern, scaleTriads } from "../src/domain/theory.js";
import { TUNINGS } from "../src/domain/tunings.js";
import { analyzeRiff, riffPassesBasicTrust, styleAnalysisTarget, styleTargetMisses } from "../src/riff-analysis.js";
import { asciiTab, generateRiff, riffEventNotes, riffEvents, scaleLockedInterval, stepNotes } from "../src/riff-engine.js";
import { generateBestRiff, scoreRiffCandidate, selectRiffCandidate } from "../src/riff-selection.js";
import { loadSavedRiffs, persistSavedRiffs } from "../src/storage.js";
import { translateTab } from "../src/translator.js";

const failures = [];

function check(condition, message) {
  if (!condition) failures.push(message);
}

function stepPattern(intervals) {
  return scaleStepPattern(intervals).map((step) => step.label);
}

Object.entries(SCALES).forEach(([name, definition]) => {
  const intervals = definition.intervals;
  const unique = new Set(intervals);
  check(Array.isArray(intervals), `${name}: intervals must be an array`);
  check(intervals[0] === 0, `${name}: first interval must be root`);
  check(unique.size === intervals.length, `${name}: intervals must be unique`);
  check(intervals.every((value) => Number.isInteger(value) && value >= 0 && value <= 11), `${name}: intervals must be 0-11 integers`);
  check(intervals.every((value, index) => index === 0 || value > intervals[index - 1]), `${name}: intervals must be sorted ascending`);
});

const expectedPatterns = {
  "Major (Ionian)": "W W H W W W H",
  Dorian: "W H W W W H W",
  Phrygian: "H W W W H W W",
  "Natural minor": "W H W W H W W",
  "Harmonic minor": "W H W W H A2 H",
  "Hungarian minor": "W H A2 H H A2 H",
  "Phrygian dominant": "H A2 H W H W W"
};

Object.entries(expectedPatterns).forEach(([name, pattern]) => {
  check(stepPattern(SCALES[name].intervals).join(" ") === pattern, `${name}: expected ${pattern}, got ${stepPattern(SCALES[name].intervals).join(" ")}`);
});

const majorTriads = scaleTriads("Major (Ionian)", "C");
check(majorTriads[0].root === "C" && majorTriads[0].quality === "major", "C major: I should be C major");
check(majorTriads[1].root === "D" && majorTriads[1].quality === "minor", "C major: ii should be D minor");
check(majorTriads[6].root === "B" && majorTriads[6].quality === "diminished", "C major: vii should be B diminished");

const naturalMinorTriads = scaleTriads("Natural minor", "C");
check(naturalMinorTriads[0].root === "C" && naturalMinorTriads[0].quality === "minor", "C natural minor: i should be C minor");
check(naturalMinorTriads[2].root === "D#" && naturalMinorTriads[2].quality === "major", "C natural minor: bIII should be D# major");
const cMinorVoicings = chordVoicings(naturalMinorTriads[0], TUNINGS["Open C"].notes, { maxFret: 12, limit: 8 });
check(cMinorVoicings.length > 0, "Chord voicing helper should find Open C shapes for C minor");
check(cMinorVoicings.some((voicing) => voicing.type === "dyad"), "Chord voicing helper should include two-note options");
check(cMinorVoicings.some((voicing) => voicing.type === "triad"), "Chord voicing helper should include full triad options");
check(cMinorVoicings.every((voicing) => voicing.positions.every((position) => position.string >= 0 && position.string < TUNINGS["Open C"].notes.length)), "Chord voicing helper should stay inside tuning strings");
check(cMinorVoicings.every((voicing) => ["root position", "first inversion", "second inversion"].includes(voicing.inversion)), "Chord voicing helper should label basic inversions");

const customIdea = [
  { note: "C", semitone: 0, pitch: 0, string: 0, fret: 0 },
  { note: "F#", semitone: 6, pitch: 6, string: 1, fret: 1 },
  { note: "G", semitone: 7, pitch: 7, string: 2, fret: 0 }
];
const customProfile = customUsefulnessProfile(customIdea, { tuning: TUNINGS["Open C"].notes });
check(customProfile.compactShape && customProfile.openAnchorCount >= 1, "Custom profile should detect compact open-string ideas");
const customScales = customScaleMatches(customIdea, {
  root: "C",
  scale: "Locrian",
  tuning: TUNINGS["Open C"].notes
}, 5);
check(customScales[0].root === "C", "Custom scale ranking should favor current root when it fits");
check(customScales[0].reasons.length > 0, "Custom scale matches should expose usefulness reasons");
const customChords = customChordMatches([
  { note: "C", semitone: 0, pitch: 0, string: 0, fret: 0 },
  { note: "G", semitone: 7, pitch: 7, string: 2, fret: 0 }
], {
  root: "C",
  tuning: TUNINGS["Open C"].notes
}, 5);
check(customChords[0].root === "C" && customChords[0].quality === "power", "Custom chord ranking should recognize open root-fifth power ideas");
check(customChords[0].reasons.includes("power shape"), "Custom chord matches should explain power-shape usefulness");

Object.entries(TUNINGS).forEach(([name, tuning]) => {
  check(tuning.notes.length >= 4 && tuning.notes.length <= 8, `${name}: tuning must have 4-8 strings`);
  check(tuning.notes.every((note) => NOTE_NAMES.includes(note)), `${name}: tuning has unknown note`);
  check(tuning.label.replace(/#/g, "").length >= tuning.notes.length, `${name}: label should describe the tuning`);
});

const stringMotions = new Set(["low-gravity", "drag-low", "high-compact", "chug", "wide-build"]);
Object.entries(STYLE_PROFILES).forEach(([name, profile]) => {
  check(Boolean(SCALES[profile.scale]), `${name}: default scale must exist`);
  check(profile.pattern.length === 16, `${name}: pattern should be 16 steps`);
  check(profile.preferredStrings.every((string) => Number.isInteger(string) && string >= 0 && string <= 5), `${name}: preferred strings should use six-string reference indexes`);
  check(stringMotions.has(profile.stringMotion), `${name}: unknown stringMotion`);
  check(profile.dyadChance >= 0 && profile.dyadChance <= 1, `${name}: dyadChance must be 0-1`);
});

const phrygian = SCALES.Phrygian.intervals;
check(scaleLockedInterval(2, phrygian) === 1, "Phrygian: outside major second should lock to nearby flat second");
check(scaleLockedInterval(null, phrygian) === null, "Scale locking should preserve rests");

const dyadStep = { notes: [{ string: 0, fret: 0, interval: 0 }, { string: 1, fret: 2, interval: 7 }] };
check(stepNotes(dyadStep).length === 2, "Dyad step should expose both notes");
const normalizedDyad = riffEvents([dyadStep])[0];
check(normalizedDyad.bar === 1 && normalizedDyad.beat === 1 && normalizedDyad.durationSteps === 1, "Riff event should expose timing metadata");
check(riffEventNotes(normalizedDyad).length === 2 && normalizedDyad.kind === "dyad", "Riff event should preserve dyad notes");

const renderedTab = asciiTab([
  { string: 0, fret: 0, interval: 0 },
  { rest: true },
  dyadStep
], TUNINGS["Open C"].notes);
check(renderedTab.includes("C |0---0-"), "ASCII tab should render low-string hits");
check(renderedTab.includes("G |----2-"), "ASCII tab should render dyad companion hits");

const twoBars = asciiTab(Array(32).fill({ rest: true }), TUNINGS["Open C"].notes).split("\n");
const count = "1 e & a 2 e & a 3 e & a 4 e & a ";
check(twoBars.at(-1) === `  |${count}|${count}|`, "The beat count should restart at each bar");
check(twoBars.every(line => line.length === twoBars[0].length && line[35] === "|"), "Barlines should line up with the count");

const generated = generateRiff({
  profile: STYLE_PROFILES.Progressive,
  registerStrings: [0, 1, 2, 3, 4, 5],
  difficulty: "Medium",
  dissonance: 0.55,
  riffBars: 2,
  drone: 0.4,
  palmMute: 50,
  scale: SCALES.Dorian.intervals,
  scaleSorted: [...SCALES.Dorian.intervals].sort((a, b) => a - b),
  tuning: TUNINGS["Open C"].notes,
  root: "C",
  random: () => 0.24
});
check(generated.length === STYLE_PROFILES.Progressive.pattern.length * 2, "Generated riff should honor requested bar count");
check(generated.every((step) => step.rest || (step.string >= 0 && step.string < TUNINGS["Open C"].notes.length)), "Generated riff strings should fit tuning");
const generatedEvents = riffEvents(generated);
check(generatedEvents.every((event) => event.rest || riffEventNotes(event).every((note) => note.string >= 0 && note.string < TUNINGS["Open C"].notes.length)), "Normalized riff events should fit tuning");
check(generatedEvents.some((event) => event.notes.length > 1) || generatedEvents.some((event) => event.notes.length === 1), "Normalized riff events should expose playable notes");
const generatedAnalysis = analyzeRiff(generated, {
  scale: SCALES.Dorian.intervals,
  tuning: TUNINGS["Open C"].notes,
  registerStrings: [0, 1, 2, 3, 4, 5]
});
check(generatedAnalysis.eventCount === generatedEvents.length, "Riff analysis should preserve event count");
check(generatedAnalysis.noteCount > 0, "Riff analysis should count playable notes");
check(generatedAnalysis.outOfTuningNoteCount === 0, "Riff analysis should catch tuning-safe generated notes");
check(riffPassesBasicTrust(generatedAnalysis, { allowOutsideScale: true }), "Generated riff should pass basic trust when outside scale is allowed");
const progressiveTarget = styleAnalysisTarget(STYLE_PROFILES.Progressive, [0, 1, 2, 3, 4, 5]);
check(progressiveTarget.minStringSpread >= 3, "Progressive target should expect wider string spread");
check(Array.isArray(styleTargetMisses(generatedAnalysis, progressiveTarget)), "Style target misses should be inspectable");
const doomTarget = styleAnalysisTarget(STYLE_PROFILES.Doom, [0, 1, 2]);
const doomLikeAnalysis = analyzeRiff([
  { string: 0, fret: 0, interval: 0, palmMuted: true },
  { rest: true },
  { string: 1, fret: 1, interval: 1 },
  { string: 0, fret: 0, interval: 0 }
], {
  scale: SCALES.Phrygian.intervals,
  tuning: TUNINGS["Open C"].notes,
  registerStrings: [0, 1, 2]
});
check(!styleTargetMisses(doomLikeAnalysis, doomTarget).includes("low-string-weight"), "Doom-like analysis should satisfy low-string weight");
const badAnalysis = analyzeRiff([{ string: 99, fret: 0, interval: 0 }], {
  scale: SCALES.Dorian.intervals,
  tuning: TUNINGS["Open C"].notes,
  registerStrings: [0, 1, 2]
});
check(!riffPassesBasicTrust(badAnalysis), "Riff trust should reject out-of-tuning notes");
check(scoreRiffCandidate(generatedAnalysis, [], { allowOutsideScale: true }) > scoreRiffCandidate(badAnalysis, [], { allowOutsideScale: true }), "Riff candidate scoring should prefer trusted analysis");
const selectedRiff = generateBestRiff({
  profile: STYLE_PROFILES.Progressive,
  registerStrings: [0, 1, 2, 3, 4, 5],
  difficulty: "Medium",
  dissonance: 0.55,
  riffBars: 2,
  drone: 0.4,
  palmMute: 50,
  scale: SCALES.Dorian.intervals,
  scaleSorted: [...SCALES.Dorian.intervals].sort((a, b) => a - b),
  tuning: TUNINGS["Open C"].notes,
  root: "C",
  random: () => 0.24
});
const selectedAnalysis = analyzeRiff(selectedRiff, {
  scale: SCALES.Dorian.intervals,
  tuning: TUNINGS["Open C"].notes,
  registerStrings: [0, 1, 2, 3, 4, 5]
});
check(selectedRiff.length === generated.length, "Best riff selector should preserve requested riff length");
check(riffPassesBasicTrust(selectedAnalysis, { allowOutsideScale: true }), "Best riff selector should return a trusted candidate");
const selectedCandidate = selectRiffCandidate({
  profile: STYLE_PROFILES.Progressive,
  registerStrings: [0, 1, 2, 3, 4, 5],
  difficulty: "Medium",
  dissonance: 0.55,
  riffBars: 2,
  drone: 0.4,
  palmMute: 50,
  scale: SCALES.Dorian.intervals,
  scaleSorted: [...SCALES.Dorian.intervals].sort((a, b) => a - b),
  tuning: TUNINGS["Open C"].notes,
  root: "C",
  random: () => 0.24
}, { attempts: 3 });
check(selectedCandidate.steps.length === generated.length, "Selected riff candidate should include steps");
check(selectedCandidate.analysis.noteCount > 0, "Selected riff candidate should include analysis");
check(selectedCandidate.attempts === 3 && selectedCandidate.rejected.length === 2, "Selected riff candidate should expose compact attempt diagnostics");
check(!("steps" in selectedCandidate.rejected[0]), "Rejected riff diagnostics should not include raw steps");

const translatedTab = translateTab({
  input: "E|--0--3--|\nA|--3-----|",
  source: TUNINGS.Standard.notes,
  target: TUNINGS["Open C"].notes
});
check(translatedTab.translated === 3, "Translator should count parsed fret hits");
check(translatedTab.output.includes("|"), "Translator should return ASCII tab output");

const lowC = translateTab({
  input: ["E|---|", "C|---|", "G|---|", "C|---|", "G|---|", "C|-0-|"].join("\n"),
  source: TUNINGS["Open C"].notes,
  target: TUNINGS.Standard.notes
});
check(lowC.missed === 1 && lowC.translated === 0, "C2 cannot be silently raised to C3 in standard tuning");
const simultaneous = translateTab({
  input: "E|--0--|\nB|--5--|",
  source: TUNINGS.Standard.notes,
  target: TUNINGS["Open C"].notes
});
check(simultaneous.translated === 2 && simultaneous.output.split("\n").filter(row => /[0-9]/.test(row)).length === 2,
  "Two unison notes played together need two distinct strings");
check(baseMidiForTuning(TUNINGS["Bass 5 Standard"].notes)[0] === 23, "A five-string bass starts on B0");
check(baseMidiForTuning(["C","F","C","F","A","D"]).join() === "36,41,48,53,57,62", "Alternate tuning should use Studio MIDI octaves");

const fakeStorage = new Map();
const storage = {
  getItem: (key) => fakeStorage.get(key) || null,
  setItem: (key, value) => fakeStorage.set(key, value)
};
persistSavedRiffs([{
  style: "Doom",
  root: "C",
  scale: "Phrygian",
  tuning: TUNINGS["Open C"].notes,
  tempo: 72,
  register: "Low",
  bars: 1,
  steps: [{ string: 0, fret: 0, interval: 0 }]
}], storage);
const saved = loadSavedRiffs(storage);
check(saved.length === 1 && saved[0].style === "Doom", "Saved riff storage should round-trip normalized riffs");

const sevenEight = meterDefinition("7/8");
check(sevenEight.beats === 7 && sevenEight.beatMultiplier === 0.5, "7/8 meter should have seven eighth-note beats");
check(sevenEight.secondaryAccents.join(",") === "4,6", "7/8 meter should expose 3+2+2 accents");
check(baseMidiForTuning(TUNINGS["Open C"].notes).length === TUNINGS["Open C"].notes.length, "MIDI base pitches should match tuning string count");
check(Math.round(midiToFrequency(69)) === 440, "MIDI 69 should map to A440");

if (failures.length) {
  console.error("Smoke check failed:");
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}

console.log("Smoke check passed: scales, steps, triads, tunings, and style profiles look coherent.");
