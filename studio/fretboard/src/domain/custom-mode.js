import { NOTE_NAMES } from "./notes.js";
import { SCALES } from "./scales.js";
import { intervalFor, mod, noteIndex, noteName } from "./theory.js";

const CHORD_TEMPLATES = [
  { quality: "major", intervals: [0, 4, 7] },
  { quality: "minor", intervals: [0, 3, 7] },
  { quality: "diminished", intervals: [0, 3, 6] },
  { quality: "augmented", intervals: [0, 4, 8] },
  { quality: "power", intervals: [0, 7] }
];

export function customPositionKey(position) {
  return `${position.string}-${position.fret}`;
}

export function hasCustomPosition(positions, string, fret) {
  return positions.some((position) => position.string === string && position.fret === fret);
}

export function toggleCustomPosition(positions, nextPosition, limit = 12) {
  const key = customPositionKey(nextPosition);
  const existing = positions.some((position) => customPositionKey(position) === key);
  return existing
    ? positions.filter((position) => customPositionKey(position) !== key)
    : [...positions, nextPosition].slice(-limit);
}

export function customPitchClasses(positions) {
  return [...new Set(positions.map((position) => mod(position.semitone, 12)))];
}

export function customIntervalMap(positions) {
  if (!positions.length) return [];
  const anchor = positions[0].semitone;
  return positions.map((position) => ({
    ...position,
    interval: intervalFor(position.semitone - anchor)
  }));
}

export function customRelationships(positions, limit = 8) {
  if (positions.length < 2) return [];

  const relationships = [];
  positions.forEach((from, fromIndex) => {
    positions.forEach((to, toIndex) => {
      if (fromIndex === toIndex) return;
      const interval = intervalFor(to.semitone - from.semitone);
      const pitchDelta = Number.isFinite(from.pitch) && Number.isFinite(to.pitch)
        ? to.pitch - from.pitch
        : null;
      const octaveDelta = pitchDelta && pitchDelta % 12 === 0 ? pitchDelta / 12 : 0;
      const sameClassName = interval.semitone === 0
        ? octaveDelta
          ? `${Math.abs(octaveDelta)} octave${Math.abs(octaveDelta) === 1 ? "" : "s"} ${octaveDelta > 0 ? "up" : "down"}`
          : "unison"
        : null;
      relationships.push({
        from,
        to,
        interval,
        semitone: interval.semitone,
        label: interval.label,
        name: sameClassName || interval.name
      });
    });
  });

  return relationships.slice(0, limit);
}

export function customScaleMatches(positions, context = {}, limit = 8) {
  const selected = customPitchClasses(positions);
  if (!selected.length) return [];

  const currentRoot = context.root || null;
  const currentScale = context.scale || null;
  const tuning = context.tuning || [];
  const profile = customUsefulnessProfile(positions, context);

  const matches = [];
  Object.entries(SCALES)
    .filter(([name]) => name !== "Chromatic")
    .forEach(([scaleName, definition]) => {
      NOTE_NAMES.forEach((root) => {
        const rootPc = noteIndex(root);
        const tones = definition.intervals.map((interval) => mod(rootPc + interval, 12));
        if (!selected.every((pc) => tones.includes(pc))) return;

        const rootRelativeSelected = selected.map((pc) => mod(pc - rootPc, 12));
        const openToneCount = tuning.filter((note) => tones.includes(noteIndex(note))).length;
        const currentRootBonus = root === currentRoot ? 4 : 0;
        const currentScaleBonus = scaleName === currentScale ? 3 : 0;
        const openAnchorBonus = tuning.some((note) => selected.includes(noteIndex(note))) ? 1.5 : 0;
        const droneScore = droneCompatibilityScore({ tones, rootPc, tuning });
        const tensionScore = tensionResolutionScore(rootRelativeSelected);
        const metalScore = metalColorScore(definition.intervals, rootRelativeSelected);
        const physicalScore = physicalUsefulnessScore(profile);
        const score = selected.length
          + currentRootBonus
          + currentScaleBonus
          + openAnchorBonus
          + droneScore
          + tensionScore
          + metalScore
          + physicalScore;
        matches.push({
          root,
          scaleName,
          score,
          reasons: compactReasons([
            currentRootBonus ? "current root" : null,
            currentScaleBonus ? "current scale" : null,
            openAnchorBonus ? "selected open anchor" : null,
            droneScore >= 2 ? "drone-compatible" : null,
            tensionScore >= 2 ? "tension and release" : null,
            metalScore >= 2 ? "heavy color" : null,
            physicalScore >= 2 ? "comfortable shape" : null,
            openToneCount >= Math.max(2, Math.min(3, tuning.length)) ? "open strings fit" : null
          ]),
          missing: tones.filter((pc) => !selected.includes(pc)).slice(0, 4).map(noteName)
        });
      });
    });

  return matches
    .sort((a, b) => b.score - a.score || a.missing.length - b.missing.length || a.root.localeCompare(b.root) || a.scaleName.localeCompare(b.scaleName))
    .slice(0, limit);
}

export function customChordMatches(positions, context = {}, limit = 8) {
  const selected = customPitchClasses(positions);
  if (!selected.length) return [];

  const currentRoot = context.root || null;
  const tuning = context.tuning || [];
  const profile = customUsefulnessProfile(positions, context);
  const matches = [];
  NOTE_NAMES.forEach((root) => {
    const rootPc = noteIndex(root);
    CHORD_TEMPLATES.forEach((template) => {
      const tones = template.intervals.map((interval) => mod(rootPc + interval, 12));
      if (!selected.every((pc) => tones.includes(pc))) return;
      const rootRelativeSelected = selected.map((pc) => mod(pc - rootPc, 12));
      const currentRootBonus = root === currentRoot ? 3 : 0;
      const droneScore = droneCompatibilityScore({ tones, rootPc, tuning });
      const tensionScore = tensionResolutionScore(rootRelativeSelected);
      const physicalScore = physicalUsefulnessScore(profile);
      const qualityScore = template.quality === "power" ? 1.5 : template.quality === "minor" ? 1 : 0;
      matches.push({
        root,
        quality: template.quality,
        score: selected.length + currentRootBonus + droneScore + tensionScore + physicalScore + qualityScore,
        reasons: compactReasons([
          currentRootBonus ? "current root" : null,
          template.quality === "power" ? "power shape" : null,
          droneScore >= 2 ? "drone-compatible" : null,
          tensionScore >= 2 ? "tension and release" : null,
          physicalScore >= 2 ? "comfortable shape" : null
        ]),
        notes: tones.map(noteName)
      });
    });
  });

  return matches
    .sort((a, b) => b.score - a.score || a.root.localeCompare(b.root) || a.quality.localeCompare(b.quality))
    .slice(0, limit);
}

export function customUsefulnessProfile(positions, context = {}) {
  const tuning = context.tuning || [];
  const selected = customPitchClasses(positions);
  const frets = positions.map((position) => position.fret).filter(Number.isFinite);
  const strings = positions.map((position) => position.string).filter(Number.isFinite);
  const pitches = positions.map((position) => position.pitch).filter(Number.isFinite);
  const tuningPcs = tuning.map(noteIndex).filter((pc) => pc >= 0);
  const openAnchorCount = selected.filter((pc) => tuningPcs.includes(pc)).length;
  const lowStringCount = positions.filter((position) => position.string <= 2).length;
  const repeatedFretCount = repeatedValueCount(frets);

  return {
    selectedCount: positions.length,
    uniquePitchCount: selected.length,
    fretSpan: span(frets),
    stringSpan: span(strings),
    pitchSpan: span(pitches),
    openPositionCount: positions.filter((position) => position.fret === 0).length,
    openAnchorCount,
    lowStringRatio: positions.length ? lowStringCount / positions.length : 0,
    repeatedFretCount,
    compactShape: positions.length > 1 && span(frets) <= 5 && span(strings) <= 3,
    nearOpenShape: positions.some((position) => position.fret <= 2),
    repeatedShape: repeatedFretCount > 0
  };
}

function physicalUsefulnessScore(profile) {
  let score = 0;
  if (profile.compactShape) score += 1.5;
  if (profile.nearOpenShape) score += 1;
  if (profile.openPositionCount) score += Math.min(2, profile.openPositionCount);
  if (profile.openAnchorCount) score += Math.min(2, profile.openAnchorCount * 0.8);
  if (profile.repeatedShape) score += 0.8;
  if (profile.lowStringRatio >= 0.5) score += 0.8;
  if (profile.pitchSpan > 24) score -= 1.5;
  if (profile.fretSpan > 7) score -= 1;
  return score;
}

function droneCompatibilityScore({ tones, rootPc, tuning }) {
  if (!tuning.length) return 0;
  const openPcs = tuning.map(noteIndex).filter((pc) => pc >= 0);
  const openToneCount = openPcs.filter((pc) => tones.includes(pc)).length;
  const rootCount = openPcs.filter((pc) => pc === rootPc).length;
  const fifthCount = openPcs.filter((pc) => mod(pc - rootPc, 12) === 7).length;
  return Math.min(3, openToneCount * 0.35 + rootCount * 0.8 + fifthCount * 0.45);
}

function tensionResolutionScore(intervals) {
  const hasStable = intervals.some((interval) => [0, 5, 7].includes(interval));
  const tensionCount = intervals.filter((interval) => [1, 6, 8, 11].includes(interval)).length;
  const motionCount = intervals.filter((interval) => [2, 9, 10].includes(interval)).length;
  let score = Math.min(2.2, tensionCount * 0.9 + motionCount * 0.35);
  if (hasStable && tensionCount) score += 1.2;
  if (!hasStable && tensionCount > 1) score -= 0.6;
  return score;
}

function metalColorScore(scaleIntervals, selectedIntervals) {
  const scaleSet = new Set(scaleIntervals);
  const selectedSet = new Set(selectedIntervals);
  let score = 0;
  if (scaleSet.has(1) || selectedSet.has(1)) score += 1;
  if (scaleSet.has(6) || selectedSet.has(6)) score += 1;
  if (scaleSet.has(8) || selectedSet.has(8)) score += 0.6;
  if (scaleSet.has(10) || selectedSet.has(10)) score += 0.4;
  if (scaleSet.has(7) || selectedSet.has(7)) score += 0.5;
  return Math.min(3, score);
}

function span(values) {
  if (!values.length) return 0;
  return Math.max(...values) - Math.min(...values);
}

function repeatedValueCount(values) {
  const counts = new Map();
  values.forEach((value) => counts.set(value, (counts.get(value) || 0) + 1));
  return [...counts.values()].filter((count) => count > 1).reduce((sum, count) => sum + count, 0);
}

function compactReasons(reasons) {
  return reasons.filter(Boolean).slice(0, 3);
}
