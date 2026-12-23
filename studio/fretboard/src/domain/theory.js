import { INTERVALS } from "./intervals.js";
import { NOTE_ALIASES, NOTE_NAMES } from "./notes.js";
import { SCALES } from "./scales.js";

export const SCALE_ALIASES = {
  "Dorian minor": "Dorian",
  Aeolian: "Natural minor",
  Ionian: "Major (Ionian)"
};

export function mod(value, divisor = 12) {
  return ((value % divisor) + divisor) % divisor;
}

export function normalizeNote(raw) {
  const cleaned = String(raw || "")
    .trim()
    .replace("♯", "#")
    .replace("♭", "b");
  if (!cleaned) return null;
  const note = cleaned[0].toUpperCase() + cleaned.slice(1);
  const aliasKey = note.toUpperCase();
  if (NOTE_ALIASES[aliasKey]) return NOTE_ALIASES[aliasKey];
  return NOTE_NAMES.includes(note) ? note : null;
}

export function noteIndex(note) {
  const normalized = normalizeNote(note);
  return normalized ? NOTE_NAMES.indexOf(normalized) : -1;
}

export function noteName(index) {
  return NOTE_NAMES[mod(index, 12)];
}

export function intervalFor(semitone) {
  return INTERVALS.find((interval) => interval.semitone === mod(semitone, 12)) || INTERVALS[0];
}

export function parseTuningText(value, expectedCount = null) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  const parts = /[\s,/-]/.test(raw)
    ? raw.split(/[\s,/-]+/).filter(Boolean)
    : raw.match(/[A-Ga-g](?:#|b)?/g);
  if (!parts || parts.length < 4 || parts.length > 8) return null;
  if (expectedCount && parts.length !== expectedCount) return null;
  const notes = parts.map(normalizeNote);
  return notes.every(Boolean) ? notes : null;
}

export function scaleDefinition(name) {
  const scaleName = SCALE_ALIASES[name] || name;
  return SCALES[scaleName] || SCALES["Natural minor"];
}

export function scaleIntervals(name) {
  return scaleDefinition(name).intervals;
}

export function sortedScaleIntervals(name) {
  return [...scaleIntervals(name)].sort((a, b) => a - b);
}

export function scaleStepPattern(intervals) {
  return intervals.map((step, index) => {
    const next = index === intervals.length - 1 ? 12 : intervals[index + 1];
    const distance = next - step;
    if (distance === 1) return { label: "H", frets: 1, name: "half step" };
    if (distance === 2) return { label: "W", frets: 2, name: "whole step" };
    if (distance === 3) return { label: "A2", frets: 3, name: "augmented second" };
    return { label: String(distance), frets: distance, name: `${distance}-fret step` };
  });
}

export function scaleDegreeLabel(semitone, scaleName = "Natural minor") {
  const labels = {
    0: "1",
    1: "b2",
    2: "2",
    3: "b3",
    4: "3",
    5: "4",
    6: scaleName === "Lydian" || scaleName === "Hungarian minor" ? "#4" : "b5",
    7: "5",
    8: "b6",
    9: "6",
    10: "b7",
    11: "7"
  };
  return labels[semitone] || String(semitone);
}

export function romanNumeralForScaleDegree(semitone, quality, scaleName = "Natural minor") {
  const degree = scaleDegreeLabel(semitone, scaleName);
  const match = degree.match(/^([b#]?)(\d)$/);
  const accidental = match ? match[1] : "";
  const number = match ? Number(match[2]) : null;
  const upper = ["", "I", "II", "III", "IV", "V", "VI", "VII"][number] || degree.toUpperCase();
  const numeral = quality === "minor" || quality === "diminished" ? upper.toLowerCase() : upper;
  let roman = `${accidental}${numeral}`;
  if (quality === "diminished") roman += "°";
  if (quality === "augmented") roman += "+";
  return roman;
}

export function chordQuality(intervals) {
  const key = intervals.join("-");
  const qualities = {
    "0-4-7": "major",
    "0-3-7": "minor",
    "0-3-6": "diminished",
    "0-4-8": "augmented"
  };
  return qualities[key] || "color";
}

export function scaleTriads(scaleName, root) {
  const scale = sortedScaleIntervals(scaleName);
  const rootPc = noteIndex(root);

  return scale.map((degree, index) => {
    const absolute = [0, 2, 4].map((offset) => {
      const rawIndex = index + offset;
      const octave = Math.floor(rawIndex / scale.length);
      return scale[rawIndex % scale.length] + octave * 12;
    });
    const intervals = absolute.map((value) => value - degree);
    const quality = chordQuality(intervals);
    const chordRoot = noteName(rootPc + degree);
    const notes = absolute.map((value) => noteName(rootPc + value));
    const tones = absolute.map((value) => mod(value, 12));
    const seventhAbsolute = (() => {
      const rawIndex = index + 6;
      const octave = Math.floor(rawIndex / scale.length);
      return scale[rawIndex % scale.length] + octave * 12;
    })();
    const tetradNotes = [...absolute, seventhAbsolute].map((value) => noteName(rootPc + value));
    const tetradTones = [...absolute, seventhAbsolute].map((value) => mod(value, 12));
    const roman = romanNumeralForScaleDegree(degree, quality, scaleName);

    return {
      roman,
      root: chordRoot,
      quality,
      notes,
      tones,
      tetradNotes,
      tetradTones
    };
  });
}
