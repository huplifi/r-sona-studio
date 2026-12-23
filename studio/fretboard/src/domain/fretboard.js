import { mod, noteIndex } from "./theory.js";

export function displayStrings(notes) {
  return notes.map((note, lowIndex) => ({ note, lowIndex })).reverse();
}

export function stringPitches(notes) {
  let previous = -Infinity;
  return notes.map((note) => {
    let pitch = noteIndex(note);
    while (pitch <= previous) pitch += 12;
    previous = pitch;
    return pitch;
  });
}

export function positionsForNote(note, tuning, maxFret) {
  const targetPc = noteIndex(note);
  const pitches = stringPitches(tuning);
  const positions = [];

  tuning.forEach((stringNote, string) => {
    for (let fret = 0; fret <= maxFret; fret += 1) {
      if (mod(noteIndex(stringNote) + fret, 12) !== targetPc) continue;
      positions.push({
        string,
        fret,
        pitch: pitches[string] + fret
      });
    }
  });

  return positions.sort((a, b) => a.pitch - b.pitch || a.string - b.string || a.fret - b.fret);
}

export function formatPosition(position, stringCount = 6) {
  return `Kieli ${stringCount - position.string} · nauha ${position.fret}`;
}

export function matchingPosition(position, other) {
  return Boolean(position && other && position.string === other.string && position.fret === other.fret);
}

export function nearestNotePositions(note, tuning, anchor = null, limit = 6, maxFret = 12) {
  const positions = positionsForNote(note, tuning, maxFret);
  if (!anchor) return positions.slice(0, limit);
  const anchorMatch = positions.find((position) => matchingPosition(position, anchor));
  if (!anchorMatch) return positions.slice(0, limit);

  return positions
    .filter((position) => !matchingPosition(position, anchorMatch))
    .sort((a, b) => {
      const aDistance = Math.abs(a.pitch - anchorMatch.pitch) + Math.abs(a.string - anchorMatch.string) * 0.7;
      const bDistance = Math.abs(b.pitch - anchorMatch.pitch) + Math.abs(b.string - anchorMatch.string) * 0.7;
      return aDistance - bDistance || a.fret - b.fret;
    })
    .slice(0, limit);
}
