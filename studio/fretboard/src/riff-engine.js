import { baseMidiForTuning } from "./audio.js";
import { displayStrings } from "./domain/fretboard.js";
import { mod, noteIndex, noteName } from "./domain/theory.js";

export function generateRiff({
  profile,
  registerStrings,
  difficulty,
  dissonance,
  riffBars,
  drone,
  palmMute,
  scale,
  scaleSorted = scale,
  tuning,
  midi = baseMidiForTuning(tuning),
  root,
  random = Math.random
}) {
  if (profile.alternate && random() < 0.5) profile = { ...profile, ...profile.alternate };
  const maxFret = difficulty === "Easy" ? 5 : difficulty === "Hard" ? 12 : 8;
  const density = difficulty === "Easy" ? 0.56 : difficulty === "Hard" ? 0.98 : 0.82;
  const strings = [...new Set(registerStrings)].filter(string => tuning[string]).sort((a, b) => a - b);
  const playable = interval => strings.some(string => fretForInterval(interval, tuning[string], root) <= maxFret);
  const playableScale = scaleSorted.filter(playable);
  const outsideTensions = outsideTensionIntervals(scale).filter(playable);
  const scaleTensions = [1, 2, 6, 8, 10, 11].filter(interval => playableScale.includes(interval));
  const variations = scaleAwareProfileIntervals(profile, playableScale);
  const outsideChance = Math.max(0, dissonance - 0.7);
  const tremolo = profile.stringMotion === "high-compact";
  const barCount = clamp(Math.round(Number(riffBars) || profile.bars || 2), 1, 8);
  const steps = [];

  for (let bar = 0; bar < barCount; bar += 1) {
    profile.pattern.forEach((rawInterval, patternStep) => {
      const step = bar * profile.pattern.length + patternStep;
      // Reprise the actual played motif, including its rests and fingering.
      if (bar > 0 && patternStep < profile.repeatSteps) {
        steps.push({ ...steps[patternStep], step });
        return;
      }
      if (steps[step]) return; // Continuation of a held note.
      const signature = patternStep === profile.signatureStep;
      const anchor = patternStep === 0 || signature || patternStep === 8;
      const baseInterval = anchor ? rawInterval : developInterval(rawInterval, bar, patternStep, profile, scaleSorted, random);
      const barDensity = profile.development === "drag" && bar > 0 ? density - 0.08 : density;
      if (!playableScale.length || baseInterval === null || (!anchor && random() > barDensity)) {
        steps.push({ rest: true, step });
        return;
      }

      // Tremolo picking repeats the sounding note even if the previous
      // subdivision was varied. It is a new pick stroke, never a tie.
      const previous = steps[step - 1];
      if (tremolo && rawInterval === profile.pattern[patternStep - 1] && !previous?.rest) {
        steps.push({ ...previous, step, accent: false });
        return;
      }

      // Keep the tonic and the identifying interval audible. If a genre's
      // b2 is unavailable, favor a scale neighbor over another tonic.
      const neighbors = signature ? playableScale.filter(interval => interval !== 0) : [];
      let interval = scaleLockedInterval(baseInterval, neighbors.length ? neighbors : playableScale);
      if (signature && outsideChance && outsideTensions.includes(rawInterval)) {
        interval = rawInterval;
      } else if (patternStep && !signature) {
        if (outsideTensions.length && random() < outsideChance) {
          interval = pick(outsideTensions, random);
        } else if (step % 2 === 0 && random() < drone * (tremolo ? 0.5 : 1) && playableScale.includes(0)) {
          interval = 0;
        } else if (scaleTensions.length && random() < dissonance * 0.45) {
          interval = pick(scaleTensions, random);
        } else if (random() < 0.28) {
          interval = pick(variations, random);
        }
      }

      const motionStrings = stringsForRiffStep(profile, strings, bar, patternStep);
      const position = findPositionForInterval(interval, motionStrings, maxFret, tuning, root, random, tremolo)
        || findPositionForInterval(interval, strings, maxFret, tuning, root, random);
      const event = {
        rest: false,
        step,
        interval: mod(interval, 12),
        string: position.string,
        fret: position.fret,
        accent: profile.accents ? profile.accents.includes(patternStep) : step % 8 === 0
      };
      if (wantsDyad(profile, event, patternStep, random)) {
        const fifth = mod(interval + 7, 12);
        const upper = scale.includes(fifth) ? fifth : interval;
        const companion = companionPositionForInterval(upper, position, maxFret, tuning, root, strings, midi);
        if (companion) {
          event.notes = [
            { string: position.string, fret: position.fret, interval },
            { string: companion.string, fret: companion.fret, interval: upper }
          ];
          event.kind = "dyad";
        }
      }
      steps.push(event);
      const duration = profile.durations?.[patternStep] || 1;
      if (duration > 1) event.durationSteps = duration;
      for (let i = 1; i < duration; i++) steps.push({ rest: true, step: step + i, held: true });
    });
  }

  return remixPalmMute(steps, palmMute ?? profile.palmMute);
}

// Keep the slider reversible. Mute short pedal hits before accents and
// ringing chords, dispersing equally ranked hits across the phrase.
export function remixPalmMute(steps, percentage) {
  const hits = steps.flatMap((step, index) => {
    if (step.rest) return [];
    const rank = (step.durationSteps || 1) * 4 + Number(Boolean(step.accent)) * 2
      + Number(step.interval !== 0) + (index * 7 % 16) / 16;
    return [{ index, rank }];
  });
  hits.sort((a, b) => a.rank - b.rank);
  const count = Math.round(hits.length * clamp(percentage, 0, 100) / 100);
  const muted = new Set(hits.slice(0, count).map(hit => hit.index));
  return steps.map((step, index) => step.rest ? step : { ...step, palmMuted: muted.has(index) });
}

export function stringsForRiffStep(profile, registerStrings, bar, patternStep) {
  const strings = [...new Set(registerStrings)].sort((a, b) => a - b);
  if (strings.length <= 2) return strings;
  const low = strings.slice(0, Math.min(3, strings.length));
  const high = strings.slice(Math.max(0, strings.length - 3));

  if (profile.stringMotion === "low-gravity") {
    return patternStep % 8 === 0 ? [strings[0]] : low;
  }

  if (profile.stringMotion === "drag-low") {
    if (patternStep % 5 === 0) return strings.slice(0, Math.min(2, strings.length));
    return strings.slice(0, Math.min(4, strings.length));
  }

  if (profile.stringMotion === "high-compact") {
    return high.reverse();
  }

  if (profile.stringMotion === "chug") {
    if (patternStep === 12) return high;
    if (patternStep === 4) return strings.slice(1, Math.min(4, strings.length));
    return low;
  }

  if (profile.stringMotion === "wide-build") {
    // Move by groups (3+3+2), rather than skipping across the entire
    // neck on consecutive sixteenths.
    const group = [0, 0, 0, 1, 1, 1, 2, 2][patternStep % 8];
    const anchor = strings[Math.round((patternStep < 8 ? group : 2 - group) * (strings.length - 1) / 2)];
    return [anchor, ...nearbyStrings(anchor, strings).filter(string => string !== anchor)];
  }

  return strings;
}

export function developInterval(baseInterval, bar, patternStep, profile, scale, random = Math.random) {
  if (baseInterval === null || bar === 0) return baseInterval;
  const variations = scaleAwareProfileIntervals(profile, scale);
  const chanceByMode = {
    repeat: 0.18,
    drag: 0.3,
    cycle: 0.48,
    breakdown: 0.28,
    build: 0.55
  };
  if (random() > (chanceByMode[profile.development] || 0.25)) return baseInterval;

  if (profile.development === "repeat") {
    return patternStep % 8 === 0 ? 0 : pick([baseInterval, ...variations], random);
  }

  if (profile.development === "drag") {
    if (patternStep % 5 === 0) return null;
    return pick([0, baseInterval, 3, 5, 6].map((interval) => scaleLockedInterval(interval, scale)), random);
  }

  if (profile.development === "cycle") {
    const baseIndex = Math.max(0, variations.indexOf(mod(baseInterval, 12)));
    return variations[(baseIndex + bar + patternStep) % variations.length];
  }

  if (profile.development === "breakdown") {
    if (patternStep % 4 === 2) return null;
    return patternStep % 2 === 0 ? 0 : pick([baseInterval, 1, 6, 7].map((interval) => scaleLockedInterval(interval, scale)), random);
  }

  if (profile.development === "build") {
    if (patternStep % 8 === 0) return 0;
    return variations[(patternStep + bar * 2) % variations.length];
  }

  return pick(variations, random);
}

function fretForInterval(interval, stringNote, root) {
  return mod(noteIndex(root) + interval - noteIndex(stringNote), 12);
}

export function findPositionForInterval(interval, preferredStrings, maxFret, tuning, root, random = Math.random, compact = false) {
  let best = null;

  preferredStrings.forEach((string, preferenceIndex) => {
    if (!tuning[string]) return;
    const fret = fretForInterval(interval, tuning[string], root);
    if (fret > maxFret) return;
    const openBias = fret === 0 ? -0.8 : 0;
    const score = preferenceIndex * (compact ? 0.45 : 1.2) + fret * 0.34 + openBias + random() * 0.3;
    if (!best || score < best.score) best = { string, fret, score };
  });

  return best;
}

export function companionPositionForInterval(interval, primary, maxFret, tuning, root,
  registerStrings = tuning.map((_, i) => i), midi = baseMidiForTuning(tuning)) {
  const bass = midi[primary.string] + primary.fret;
  const distance = mod(noteIndex(root) + interval - bass, 12) || 12;
  for (const string of [primary.string + 1, primary.string + 2]) {
    if (!registerStrings.includes(string)) continue;
    const fret = bass + distance - midi[string];
    if (fret < 0 || fret > maxFret) continue;
    if (fret && primary.fret && Math.abs(fret - primary.fret) > 3) continue;
    return { string, fret };
  }
  return null;
}

function nearbyStrings(anchor, strings, radius = 1) {
  const nearby = strings.filter((string) => Math.abs(string - anchor) <= radius);
  return nearby.length ? nearby : [anchor];
}

function wantsDyad(profile, event, patternStep, random = Math.random) {
  if (!event.accent && patternStep % 4 !== 0) return false;
  if (![0, 3, 5, 7, 10].includes(event.interval)) return false;
  const chance = numericConfig(profile.dyadChance, 0);
  return random() < chance;
}

export function circularIntervalDistance(a, b) {
  const up = mod(a - b, 12);
  const down = mod(b - a, 12);
  return Math.min(up, down);
}

export function nearestScaleInterval(interval, scale) {
  return scale.reduce((best, candidate) => {
    const distance = circularIntervalDistance(interval, candidate);
    const bestDistance = circularIntervalDistance(interval, best);
    if (distance < bestDistance) return candidate;
    if (distance === bestDistance && candidate < best) return candidate;
    return best;
  }, scale[0] || 0);
}

export function scaleLockedInterval(interval, scale) {
  if (interval === null || interval === undefined) return interval;
  const normalized = mod(interval, 12);
  if (scale.includes(normalized)) return normalized;
  return nearestScaleInterval(normalized, scale);
}

export function uniqueSemitones(intervals) {
  return [...new Set(intervals.map((interval) => mod(interval, 12)))];
}

export function scaleAwareProfileIntervals(profile, scale) {
  const preferred = profile.variationIntervals?.length ? profile.variationIntervals : scale;
  return uniqueSemitones(preferred.map(interval => scaleLockedInterval(interval, scale)));
}

export function outsideTensionIntervals(scale) {
  const scaleSet = new Set(scale);
  return [1, 6, 8, 10, 11, 2, 4, 9, 5, 7, 3]
    .filter((interval) => !scaleSet.has(interval));
}

export function stepNotes(step) {
  if (!step || step.rest) return [];
  if (Array.isArray(step.notes) && step.notes.length) return step.notes;
  return [{ string: step.string, fret: step.fret, interval: step.interval }];
}

export function riffEvents(steps, { stepsPerBar = 16, beatsPerBar = 4 } = {}) {
  return steps.map((step, index) => {
    const notes = stepNotes(step).map((note) => ({
      string: Number(note.string),
      fret: Number(note.fret),
      interval: mod(Number(note.interval) || 0, 12)
    })).filter((note) => Number.isInteger(note.string) && Number.isInteger(note.fret));
    const stepIndex = Number.isInteger(step.step) ? step.step : index;
    const stepInBar = mod(stepIndex, stepsPerBar);
    // A loop may end in the middle of a held note.
    const durationSteps = clamp(Math.round(Number(step.durationSteps) || 1), 1, steps.length - index);
    return {
      id: `e${stepIndex}`,
      index,
      step: stepIndex,
      bar: Math.floor(stepIndex / stepsPerBar) + 1,
      beat: Math.floor((stepInBar / stepsPerBar) * beatsPerBar) + 1,
      subdivision: stepInBar + 1,
      durationSteps,
      durationBeats: durationSteps * (beatsPerBar / stepsPerBar),
      rest: Boolean(step.rest) || notes.length === 0,
      held: Boolean(step.held),
      notes,
      palmMuted: Boolean(step.palmMuted),
      accent: Boolean(step.accent),
      technique: step.technique || (step.palmMuted ? "palm-mute" : step.kind === "dyad" ? "dyad" : "pick"),
      kind: step.kind || (notes.length > 1 ? "dyad" : "single")
    };
  });
}

export function riffEventNotes(event) {
  if (!event || event.rest) return [];
  return Array.isArray(event.notes) ? event.notes : [];
}

export function asciiTab(steps, tuning) {
  const events = riffEvents(steps);
  // Keep a dash between consecutive attacks (10-3 instead of 103).
  const width = events.some(event => event.notes.some(note => note.fret >= 10)) ? 3 : 2;
  // The riff grid has four beats per bar. Count and string columns must
  // align even when the first part of the tab has scrolled out of view.
  const row = (label, cell) => label.padEnd(2, " ") + "|" + events.map((event, index) =>
    (index && event.subdivision === 1 ? "|" : "") + cell(event)
  ).join("") + "|";
  const rows = displayStrings(tuning).map(({ note, lowIndex }) =>
    row(noteName(noteIndex(note)), event => {
      const hit = riffEventNotes(event).find(eventNote => eventNote.string === lowIndex);
      return String(hit?.fret ?? "").padEnd(width, "-").slice(0, width);
    })
  );
  const beats = row("", event =>
    [String(event.beat), "e", "&", "a"][(event.subdivision - 1) % 4].padEnd(width, " ")
  );
  return [...rows, beats].join("\n");
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function pick(items, random = Math.random) {
  return items[Math.floor(random() * items.length)];
}

function numericConfig(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}
