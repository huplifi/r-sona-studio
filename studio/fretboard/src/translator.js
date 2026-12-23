import { displayStrings } from "./domain/fretboard.js";
import { baseMidiForTuning } from "./audio.js";
import { noteIndex, noteName } from "./domain/theory.js";

export function translateTab({ input, source, target, targetMidi = baseMidiForTuning(target) }) {
  const parsed = parseTabLines(input, source.length);

  if (!parsed.lines.length) {
    return {
      output: "",
      translated: 0,
      missed: 0,
      empty: true,
      warnings: ["No ASCII tab lines with pipe characters were found."]
    };
  }

  const width = Math.max(...parsed.lines.map(line => line.content.length), 16);
  const bases = baseMidiForTuning(source);
  const columns = Array.from({length: width}, () => []);
  const output = displayStrings(target).map(({note, lowIndex}) => ({note, lowIndex, chars: []}));
  let translated = 0;
  let missed = 0;

  parsed.lines.forEach((line, highLineIndex) => {
    const string = source.length - 1 - highLineIndex;
    for (const match of line.content.matchAll(/\d+/g)) {
      const fret = Number(match[0]);
      columns[match.index].push({string, fret, pitch: bases[string] + fret});
    }
  });

  // Preserve the octave. Notes struck together need distinct strings, and
  // a two-digit target fret must not overwrite the next attack.
  for (const column of columns) {
    const used = new Map();
    const available = hit => findTargetPitchPosition(hit.pitch, targetMidi, hit.string, hit.fret, used);
    for (const hit of column.sort((a,b) => available(a).length - available(b).length)) {
      const [best] = available(hit);
      if (!best) { missed++; continue; }
      used.set(best.string, String(best.fret));
      translated++;
    }
    const size = Math.max(1, ...Array.from(used.values(), n => n.length));
    for (const row of output) row.chars.push((used.get(row.lowIndex) || "").padEnd(size, "-"));
  }

  return {
    output: output
      .map((row) => `${noteName(noteIndex(row.note)).padEnd(2, " ")}|${row.chars.join("")}|`)
      .join("\n"),
    translated,
    missed,
    empty: false,
    warnings: missed ? [`${missed} notes were outside the current fret search.`] : []
  };
}

export function parseTabLines(input, stringCount) {
  const lines = input
    .split(/\r?\n/)
    .map((line) => {
      const pipe = line.indexOf("|");
      if (pipe === -1) return null;
      return {
        label: line.slice(0, pipe).trim(),
        content: line.slice(pipe + 1).replace(/\|$/, "")
      };
    })
    .filter(Boolean)
    .slice(0, stringCount);
  return { lines };
}

function findTargetPitchPosition(sourcePitch, targetMidi, sourceLowIndex, sourceFret, used) {
  const options = [];
  targetMidi.forEach((base, string) => {
    const fret = sourcePitch - base;
    if (used.has(string) || fret < 0 || fret > 17) return;
    const score = Math.abs(string - sourceLowIndex) * 1.8 + Math.abs(fret - sourceFret) * 0.34 + fret * 0.12;
    options.push({string, fret, score});
  });
  return options.sort((a,b) => a.score - b.score);
}
