import { riffEventNotes, riffEvents } from "./riff-engine.js";
import { mod, noteIndex } from "./domain/theory.js";

export function analyzeRiff(steps, { scale = [], tuning = [], registerStrings = [], root } = {}) {
  const events = riffEvents(steps);
  const playableEvents = events.filter((event) => !event.rest);
  const heldCount = events.filter(event => event.held).length;
  const restCount = events.length - playableEvents.length - heldCount;
  const notes = playableEvents.flatMap(riffEventNotes);
  const usedStrings = [...new Set(notes.map((note) => note.string))].sort((a, b) => a - b);
  const sortedRegister = [...new Set(registerStrings)].sort((a, b) => a - b);
  const registerSet = new Set(sortedRegister);
  const lowRegister = sortedRegister.slice(0, Math.min(3, sortedRegister.length));
  const highRegister = sortedRegister.slice(Math.max(0, sortedRegister.length - 3));
  const lowRegisterSet = new Set(lowRegister);
  const highRegisterSet = new Set(highRegister);
  const scaleSet = new Set(scale.map((interval) => mod(interval, 12)));
  const outsideScaleNotes = scaleSet.size
    ? notes.filter((note) => !scaleSet.has(mod(note.interval, 12)))
    : [];
  const outOfRegisterNotes = registerSet.size
    ? notes.filter((note) => !registerSet.has(note.string))
    : [];
  const outOfTuningNotes = notes.filter(note => !tuning[note.string] || note.fret < 0);
  const pitchMismatchCount = root ? notes.filter(note =>
    tuning[note.string] && mod(noteIndex(tuning[note.string]) + note.fret - noteIndex(root), 12) !== note.interval
  ).length : 0;
  const dyadEvents = playableEvents.filter((event) => riffEventNotes(event).length > 1);
  const palmMutedEvents = playableEvents.filter((event) => event.palmMuted);
  const accentedEvents = playableEvents.filter((event) => event.accent);
  const fretValues = notes.map((note) => note.fret);
  const lowStringNoteCount = registerSet.size
    ? notes.filter((note) => lowRegisterSet.has(note.string)).length
    : 0;
  const highStringNoteCount = registerSet.size
    ? notes.filter((note) => highRegisterSet.has(note.string)).length
    : 0;
  const openNoteCount = notes.filter((note) => note.fret === 0).length;

  return {
    eventCount: events.length,
    playableEventCount: playableEvents.length,
    distinctLeadIntervals: new Set(playableEvents.map(event => event.notes[0].interval)).size,
    restCount,
    heldCount,
    noteCount: notes.length,
    restRatio: ratio(restCount, events.length),
    palmMuteRatio: ratio(palmMutedEvents.length, playableEvents.length),
    accentRatio: ratio(accentedEvents.length, playableEvents.length),
    dyadEventCount: dyadEvents.length,
    dyadRatio: ratio(dyadEvents.length, playableEvents.length),
    usedStrings,
    usedStringCount: usedStrings.length,
    stringSpread: usedStrings.length ? usedStrings[usedStrings.length - 1] - usedStrings[0] : 0,
    lowStringNoteCount,
    lowStringNoteRatio: ratio(lowStringNoteCount, notes.length),
    highStringNoteCount,
    highStringNoteRatio: ratio(highStringNoteCount, notes.length),
    openNoteCount,
    openNoteRatio: ratio(openNoteCount, notes.length),
    minFret: fretValues.length ? Math.min(...fretValues) : 0,
    maxFret: fretValues.length ? Math.max(...fretValues) : 0,
    outsideScaleNoteCount: outsideScaleNotes.length,
    outsideScaleRatio: ratio(outsideScaleNotes.length, notes.length),
    outOfRegisterNoteCount: outOfRegisterNotes.length,
    outOfTuningNoteCount: outOfTuningNotes.length,
    pitchMismatchCount
  };
}

export function riffPassesBasicTrust(analysis, {
  allowOutsideScale = false,
  requirePlayableNotes = true,
  requireRegisterFit = true
} = {}) {
  if (requirePlayableNotes && analysis.noteCount <= 0) return false;
  if (analysis.outOfTuningNoteCount > 0 || analysis.pitchMismatchCount > 0) return false;
  if (requireRegisterFit && analysis.outOfRegisterNoteCount > 0) return false;
  if (!allowOutsideScale && analysis.outsideScaleNoteCount > 0) return false;
  return true;
}

export function styleAnalysisTarget(profile, registerStrings = []) {
  const registerCount = new Set(registerStrings).size;
  const availableSpread = Math.max(0, registerCount - 1);
  const motion = profile?.stringMotion || "default";
  const target = {
    stringMotion: motion,
    minUsedStringCount: 1,
    minStringSpread: 0,
    minLowStringNoteRatio: 0,
    minHighStringNoteRatio: 0,
    minRestRatio: 0,
    minDyadRatio: 0,
    maxDyadRatio: 0.45
  };

  if (motion === "low-gravity") {
    target.minLowStringNoteRatio = 0.6;
    target.minRestRatio = 0.08;
    target.maxDyadRatio = 0.28;
  } else if (motion === "drag-low") {
    target.minLowStringNoteRatio = 0.5;
    target.minRestRatio = 0.12;
    target.maxDyadRatio = 0.32;
  } else if (motion === "high-compact") {
    target.minHighStringNoteRatio = 0.45;
    target.maxDyadRatio = 0.18;
  } else if (motion === "chug") {
    target.minLowStringNoteRatio = 0.55;
    target.minRestRatio = 0.08;
    target.minDyadRatio = 0.02;
  } else if (motion === "wide-build") {
    target.minUsedStringCount = Math.min(3, registerCount || 3);
    target.minStringSpread = Math.min(availableSpread, 3);
    target.minDyadRatio = 0.02;
  }

  return target;
}

export function styleTargetMisses(analysis, target) {
  const misses = [];
  if (analysis.usedStringCount < target.minUsedStringCount) misses.push("used-string-count");
  if (analysis.stringSpread < target.minStringSpread) misses.push("string-spread");
  if (analysis.lowStringNoteRatio < target.minLowStringNoteRatio) misses.push("low-string-weight");
  if (analysis.highStringNoteRatio < target.minHighStringNoteRatio) misses.push("high-string-weight");
  if (analysis.restRatio < target.minRestRatio) misses.push("rest-space");
  if (analysis.dyadRatio < target.minDyadRatio) misses.push("dyad-presence");
  if (analysis.dyadRatio > target.maxDyadRatio) misses.push("dyad-overuse");
  return misses;
}

function ratio(count, total) {
  return total > 0 ? count / total : 0;
}
