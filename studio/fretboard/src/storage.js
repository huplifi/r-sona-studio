import { baseMidiForTuning } from "./audio.js";
import { SCALES } from "./domain/scales.js";
import { STYLE_PROFILES } from "./domain/styles.js";
import { TUNINGS } from "./domain/tunings.js";
import { mod, normalizeNote, noteIndex } from "./domain/theory.js";

export const STORAGE_KEYS = {
  savedRiffs: "tuning-forge-riffs",
  theme: "tuning-forge-theme"
};

export const SAVED_RIFF_STORAGE_VERSION = 1;
export const SAVED_RIFF_LIMIT = 24;

export function persistSavedRiffs(riffs, storage) {
  storage.setItem(STORAGE_KEYS.savedRiffs, JSON.stringify({
    version: SAVED_RIFF_STORAGE_VERSION,
    riffs: riffs.map(normalizeSavedRiff).filter(Boolean)
  }));
}

export function savedRiffSignature(riff) {
  return JSON.stringify({
    style: riff.style,
    root: riff.root,
    scale: riff.scale || STYLE_PROFILES[riff.style]?.scale || "",
    tuning: riff.tuning,
    midi: riff.midi || baseMidiForTuning(riff.tuning),
    instrument: riff.instrument || "guitar",
    tempo: riff.tempo,
    register: riff.register || "Style default",
    bars: riff.bars || Math.max(1, Math.round((riff.steps || []).length / 16)),
    steps: riff.steps.map(normalizeRiffStep)
  });
}

export function loadSavedRiffs(storage) {
  const parsed = JSON.parse(storage.getItem(STORAGE_KEYS.savedRiffs) || "[]");
  const riffs = Array.isArray(parsed) ? parsed : parsed?.riffs;
  if (!Array.isArray(riffs)) return [];
  return riffs.map(normalizeSavedRiff).filter(Boolean).slice(0, SAVED_RIFF_LIMIT);
}

export function normalizeSavedRiff(riff) {
  if (!riff || !Array.isArray(riff.steps) || !riff.steps.length) return null;
  const style = STYLE_PROFILES[riff.style] ? riff.style : "Doom";
  const parsedTuning = Array.isArray(riff.tuning) ? riff.tuning.map(normalizeNote) : [];
  const tuning = parsedTuning.length >= 4 && parsedTuning.length <= 8 && parsedTuning.every(Boolean)
    ? parsedTuning
    : [...TUNINGS["Open C"].notes];

  return {
    style,
    root: normalizeNote(riff.root) || "C",
    scale: SCALES[riff.scale] ? riff.scale : STYLE_PROFILES[style].scale,
    tuning,
    midi: Array.isArray(riff.midi) && riff.midi.length === tuning.length &&
      riff.midi.every((n,i) => Number.isInteger(n) && n >= 0 && n <= 127 && n % 12 === noteIndex(tuning[i]))
      ? riff.midi : undefined,
    instrument: ["guitar", "clean", "fuzz", "bass", "synth", "click"].includes(riff.instrument) ? riff.instrument : "guitar",
    difficulty: ["Easy", "Medium", "Hard"].includes(riff.difficulty) ? riff.difficulty : "Medium",
    drone: [0.25, 0.55, 0.82].includes(riff.drone) ? riff.drone : 0.55,
    dissonance: [0.25, 0.55, 0.85].includes(riff.dissonance) ? riff.dissonance : 0.55,
    palmMute: Number.isFinite(riff.palmMute) ? clamp(riff.palmMute, 0, 100) : undefined,
    tempo: clamp(Number(riff.tempo) || STYLE_PROFILES[style].tempo, 40, 240),
    register: ["Style default", "Low", "Middle", "High", "Full"].includes(riff.register) ? riff.register : "Style default",
    bars: clamp(Math.round(Number(riff.bars) || Math.max(1, Math.round(riff.steps.length / 16))), 1, 8),
    steps: riff.steps.map(normalizeRiffStep).filter(Boolean),
    savedAt: riff.savedAt || null
  };
}

export function normalizeRiffStep(step, index) {
  if (!step || step.rest) {
    const rest = { rest: true, step: Number(step?.step) || index };
    if (step?.held) rest.held = true;
    return rest;
  }
  const base = {
    rest: false,
    step: Number(step.step) || index,
    interval: mod(Number(step.interval) || 0, 12),
    string: Math.max(0, Math.round(Number(step.string) || 0)),
    fret: Math.max(0, Math.round(Number(step.fret) || 0)),
    palmMuted: Boolean(step.palmMuted),
    accent: Boolean(step.accent)
  };

  if (step.durationSteps > 1) base.durationSteps = clamp(Math.round(Number(step.durationSteps)), 1, 16);
  if (Array.isArray(step.notes) && step.notes.length) {
    base.notes = step.notes
      .map((note) => ({
        string: Math.max(0, Math.round(Number(note.string) || 0)),
        fret: Math.max(0, Math.round(Number(note.fret) || 0)),
        interval: mod(Number(note.interval ?? base.interval) || 0, 12)
      }))
      .filter((note) => note.fret <= 24);
    if (!base.notes.length) delete base.notes;
  }

  if (step.kind) base.kind = String(step.kind);
  return base;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
