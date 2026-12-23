import { baseMidiForTuning, meterDefinition, midiToFrequency, playTone as sound } from "./audio.js";
import { chordVoicings as getChordVoicings } from "./domain/chord-voicings.js";
import {
  customChordMatches as getCustomChordMatches,
  customIntervalMap as getCustomIntervalMap,
  customRelationships as getCustomRelationships,
  customScaleMatches as getCustomScaleMatches,
  toggleCustomPosition as toggleCustomPositionInList
} from "./domain/custom-mode.js";
import { NOTE_NAMES } from "./domain/notes.js";
import {
  displayStrings as getDisplayStrings,
  formatPosition,
  matchingPosition,
  nearestNotePositions as getNearestNotePositions,
  positionsForNote as getPositionsForNote,
  stringPitches as getStringPitches
} from "./domain/fretboard.js";
import { SCALES } from "./domain/scales.js";
import { STYLE_PROFILES, STYLES } from "./domain/styles.js";
import {
  intervalFor,
  mod,
  normalizeNote,
  noteIndex,
  noteName,
  parseTuningText,
  scaleDefinition as getScaleDefinition,
  scaleDegreeLabel as getScaleDegreeLabel,
  scaleIntervals,
  scaleStepPattern as getScaleStepPattern,
  scaleTriads as getScaleTriads,
  sortedScaleIntervals
} from "./domain/theory.js";
import { DEFAULT_TUNING_BY_STRING_COUNT, TUNINGS } from "./domain/tunings.js";
import { phosphorIcon, renderPhosphorIcons } from "./icons.js";
import {
  asciiTab,
  companionPositionForInterval,
  remixPalmMute,
  riffEvents,
  stepNotes
} from "./riff-engine.js";
import { riffTab } from "./riff-tab.js";
import { generateBestRiff as buildRiff } from "./riff-selection.js";
import {
  loadSavedRiffs,
  persistSavedRiffs as writeSavedRiffs,
  SAVED_RIFF_LIMIT,
  savedRiffSignature,
  STORAGE_KEYS
} from "./storage.js";
import { translateTab as translateAsciiTab } from "./translator.js";

const t = window.RS.t;
const words = (fi, en) => window.RS.lang === "fi" ? fi : en;
const barCount = n => words(n + (n === 1 ? " tahti" : " tahtia"), n + (n === 1 ? " bar" : " bars"));

const MODE_NAMES = { Notes: "Sävelet", Intervals: "Intervallit", Scale: "Asteikko", Chords: "Soinnut", Custom: "Oma" };
const MODES = Object.keys(MODE_NAMES);

const DEFAULT_VISUAL_CONFIG = {
  markers: {
    sizes: {
      fretboard: 48,
      legend: 30,
      active: 60,
      mini: 34
    },
    contexts: {
      fretboard: { strokeWidth: 4, maskExtra: 6, textScale: 1 },
      legend: { strokeWidth: 4, maskExtra: 6, textScale: 1 },
      active: { strokeWidth: 4, maskExtra: 6, textScale: 1 },
      mini: { strokeWidth: 4, maskExtra: 6, textScale: 1 }
    },
    textHaloWidth: 1.15
  }
};

const VISUAL_CONFIG = mergeConfig(DEFAULT_VISUAL_CONFIG, window.TUNING_FORGE_VISUALS || {});

const MARKER_GEOMETRY = {
  square: {
    path: `<rect x="10" y="10" width="44" height="44" />`,
    textY: 33,
    textSize: 23,
    strokeWidth: 4,
    cssClass: "shape-square"
  },
  "triangle-down": {
    path: `<path d="M8 10h48L32 56Z" />`,
    textY: 28,
    textSize: 19,
    strokeWidth: 4,
    cssClass: "shape-triangle-down"
  },
  "triangle-up": {
    path: `<path d="M32 7 56 55H8Z" />`,
    textY: 40,
    textSize: 19,
    strokeWidth: 4,
    cssClass: "shape-triangle-up"
  },
  circle: {
    path: `<circle cx="32" cy="32" r="24" />`,
    textY: 34,
    textSize: 20,
    strokeWidth: 4,
    cssClass: "shape-circle"
  },
  "pentagon-up": {
    path: `<path d="M32 8 55 24 46 55H18L9 24Z" />`,
    textY: 37,
    textSize: 20,
    strokeWidth: 4,
    cssClass: "shape-pentagon-up"
  }
};

const SAMPLE_TAB = [
  "e|----------------|",
  "B|----------------|",
  "G|----------0--1--|",
  "D|--0--3--0-------|",
  "A|--3-----3-------|",
  "E|--0--0-----0----|"
].join("\n");

const FRETS = 12;
const $ = (selector) => document.querySelector(selector);

const els = {
  appShell: $(".app-shell"),
  viewTabs: document.querySelectorAll(".nav-button[data-view]"),
  viewPanels: document.querySelectorAll("[data-view-panel]"),
  tuningSelect: $("#tuning-select"),
  stringCountSelect: $("#string-count-select"),
  rootSelect: $("#root-select"),
  modeTabs: $("#mode-tabs"),
  scaleSelect: $("#scale-select"),
  customTuning: $("#custom-tuning"),
  themeSelect: $("#theme-select"),
  contextInsight: $("#context-insight"),
  styleTabs: $("#style-tabs"),
  genreTitle: $("#genre-title"),
  genreSummary: $("#genre-summary"),
  genreFacts: $("#genre-facts"),
  synesthesiaToggle: $("#synesthesia-toggle"),
  labelsToggle: $("#labels-toggle"),
  leftyToggle: $("#lefty-toggle"),
  practiceSelection: $("#practice-selection"),
  practiceNotes: $("#practice-notes"),
  fretNumbers: $("#fret-numbers"),
  fretInlays: $("#fret-inlays"),
  fretboard: $("#fretboard-grid"),
  activeTool: $("#active-tool"),
  legend: $("#legend"),
  explanationTitle: $("#explanation-title"),
  explanationBody: $("#explanation-body"),
  activeNotes: $("#active-notes"),
  targetList: $("#target-list"),
  difficultySelect: $("#difficulty-select"),
  registerSelect: $("#register-select"),
  lengthSelect: $("#length-select"),
  tempoSelect: $("#tempo-select"),
  droneSelect: $("#drone-select"),
  dissonanceSelect: $("#dissonance-select"),
  palmSlider: $("#palm-slider"),
  palmValue: $("#palm-value"),
  generateRiff: $("#generate-riff"),
  generatedTab: $("#generated-tab"),
  riffLabel: $("#riff-label"),
  riffNote: $("#riff-note"),
  practiceTempo: $("#practice-tempo"),
  metronomeToggle: $("#metronome-toggle"),
  feelSelect: $("#feel-select"),
  playRiff: $("#play-riff"),
  loopToggle: $("#loop-toggle"),
  loopStart: $("#loop-start"),
  loopEnd: $("#loop-end"),
  saveRiff: $("#save-riff"),
  makeEasier: $("#make-easier"),
  makeUglier: $("#make-uglier"),
  copyTab: $("#copy-tab"),
  clearSavedRiffs: $("#clear-saved-riffs"),
  savedList: $("#saved-list"),
  sourceTuningSelect: $("#source-tuning-select"),
  tabInput: $("#tab-input"),
  tabOutput: $("#tab-output"),
  translateTab: $("#translate-tab"),
  copyTranslatedTab: $("#copy-translated-tab"),
  translatorNote: $("#translator-note"),
  instrumentSelect: $("#instrument-select"),
  volumeSlider: $("#volume-slider")
};

const THEME_OPTIONS = ["system", "dark", "light"];
const systemThemeQuery = window.matchMedia("(prefers-color-scheme: light)");

const state = {
  view: "fretboard",
  tuningKey: "Open C",
  midi: baseMidiForTuning(TUNINGS["Open C"].notes),
  practiceNotes: [],
  nextTime: null,
  lastCustomTuning: null,
  tuning: [...TUNINGS["Open C"].notes],
  stringCount: TUNINGS["Open C"].notes.length,
  root: "C",
  selectedNote: null,
  selectedPosition: null,
  selectedChordIndex: null,
  selectedVoicingIndex: null,
  voicingSize: "triad",
  voicingInversion: "root position",
  customPositions: [],
  mode: "Notes",
  style: "Doom",
  scale: "Phrygian",
  synesthesia: true,
  labels: true,
  lefty: false,
  difficulty: "Medium",
  tempo: 72,
  drone: 0.55,
  dissonance: 0.55,
  register: "Style default",
  riffBars: STYLE_PROFILES.Doom.bars,
  palmMute: STYLE_PROFILES.Doom.palmMute,
  meter: "4/4",
  theme: loadTheme(),
  riff: [],
  saved: loadSaved(),
  loop: false,
  metronomeOn: false,
  riffPlaying: false,
  instrument: "guitar"
};

let audioContext = null;
let metronomeTimer = null;
let riffPlaybackTimer = null;
let riffBus;
const activeVoices = new Set();
const chart = riffTab(els.generatedTab, $("#riff-position"), seekStep, words);
let events = [], previousSteps, cursor = 0, anchor = 0;
const edits = [];
const embedded = window.parent !== window;
els.appShell.classList.toggle("embedded", embedded);

function tuningLabel(notes) {
  return notes.join("");
}

function displayStrings(notes = state.tuning) {
  return getDisplayStrings(notes);
}

function currentProfile() {
  return STYLE_PROFILES[state.style];
}

function currentRegisterStrings() {
  if (state.register === "Style default") return profileRegisterStrings();
  return registerRange(state.register);
}

function registerSummary(strings = currentRegisterStrings()) {
  const sorted = [...strings].sort((a, b) => a - b);
  if (sorted.join(",") === registerRange("Low").join(",")) return "matalat kielet";
  if (sorted.join(",") === registerRange("Middle").join(",")) return "keskikielet";
  if (sorted.join(",") === registerRange("High").join(",")) return "yläkielet";
  if (sorted.join(",") === registerRange("Full").join(",")) return "koko otelauta";
  return words("kielet ", "strings ") + sorted.map(string => state.stringCount - string).join(", ");
}

function profileRegisterStrings() {
  const profile = currentProfile();
  const count = state.tuning.length;
  // The profile is written for six strings. Keep each range contiguous on bass and extended guitars.
  const preferred = profile.preferredStrings;
  if (preferred.length === 6) return registerRange("Full");
  const width = Math.min(count, preferred.length);
  const first = preferred.includes(5) ? count-width : 0;
  return Array.from({length:width}, (_, i) => first+i);
}

function registerRange(range) {
  const count = state.tuning.length;
  const all = Array.from({ length: count }, (_, index) => index);
  if (range === "Full") return all;
  const span = Math.min(count, range === "Middle" ? 4 : 3);
  if (range === "Low") return all.slice(0, span);
  if (range === "High") return all.slice(-span);
  if (range === "Middle") {
    const start = Math.max(0, Math.floor((count - span) / 2));
    return all.slice(start, start + span);
  }
  return all;
}

function selectedScale() {
  return scaleIntervals(state.scale);
}

function scaleName(root = state.root, name = state.scale) {
  return root + words(" · " + t(name).toLocaleLowerCase("fi"), " " + t(name));
}

function scaleDefinition(name = state.scale) {
  return getScaleDefinition(name);
}

function validateScaleDefinitions() {
  Object.entries(SCALES).forEach(([name, definition]) => {
    const intervals = definition.intervals;
    const unique = new Set(intervals);
    const invalid = intervals.filter((value) => !Number.isInteger(value) || value < 0 || value > 11);

    if (!Array.isArray(intervals) || !intervals.length || intervals[0] !== 0 || unique.size !== intervals.length || invalid.length) {
      console.warn(`Invalid scale definition: ${name}`);
    }
  });
}

function selectedScaleSorted() {
  return sortedScaleIntervals(state.scale);
}

function stringPitches(notes = state.tuning) {
  return getStringPitches(notes);
}

function positionsForNote(note, maxFret = FRETS) {
  return getPositionsForNote(note, state.tuning, maxFret);
}

function nearestNotePositions(note, anchor = null, limit = 6) {
  return getNearestNotePositions(note, state.tuning, anchor, limit, FRETS);
}

function scaleStepPattern() {
  return getScaleStepPattern(selectedScaleSorted());
}

function scaleDegreeLabel(semitone, scaleName = state.scale) {
  return getScaleDegreeLabel(semitone, scaleName);
}

function scaleTriads() {
  return getScaleTriads(state.scale, state.root);
}

const INTERVAL_NAMES = [
  "perusääni", "pieni sekunti", "suuri sekunti", "pieni terssi", "suuri terssi", "puhdas kvartti",
  "tritonus", "puhdas kvintti", "pieni seksti", "suuri seksti", "pieni septimi", "suuri septimi"
];

const FAMILY_NAMES = {
  triad: "Kolmisointu", power: "Kvinttisointu", strum: "Komppi", tetrad: "Nelisointu",
  dyad: "Kaksi ääntä", octave: "Oktaavi", all: "Kaikki"
};
const INVERSIONS = {
  "root position": "Perusmuoto", "first inversion": "1. käännös",
  "second inversion": "2. käännös", "third inversion": "3. käännös"
};
const QUALITY_NAMES = {major:"duuri",minor:"molli",diminished:"vähennetty",augmented:"ylinouseva"};

function chordName(chord, family = state.voicingSize) {
  if (family === "power") return chord.root + "5";
  if (family === "octave") return chord.root + words(" · oktaavi", " · octave");
  if (family === "tetrad") return chord.root + words(" · nelisointu", " · seventh");
  return chord.root + words("-" + (QUALITY_NAMES[chord.quality] || chord.quality), " " + chord.quality);
}

function chordNotes(chord, family = state.voicingSize) {
  if (family === "power") return [chord.root, noteName(noteIndex(chord.root) + 7)];
  if (family === "octave") return [chord.root];
  if (family === "tetrad") return chord.tetradNotes;
  return chord.notes;
}

function prepareChords() {
  if (state.mode !== "Chords") return;
  if (selectedScaleSorted().length !== 7 && !["power","octave"].includes(state.voicingSize)) setVoicingSize("power");
  if (state.selectedChordIndex === null) state.selectedChordIndex = 0;
  if (state.selectedVoicingIndex === null) state.selectedVoicingIndex = 0;
}

function selectedChordFocus() {
  if (state.mode !== "Chords" || state.selectedChordIndex === null) return null;
  return scaleTriads()[state.selectedChordIndex] || null;
}

let cachedVoicings;
function selectedChordVoicings(limit = 14) {
  const chord = selectedChordFocus();
  if (!chord) return [];
  const key = [state.root, state.scale, state.selectedChordIndex, state.midi.join(), state.voicingSize, state.voicingInversion, limit].join("|");
  if (cachedVoicings?.key === key) return cachedVoicings.list;
  const list = getChordVoicings(chord, state.tuning, {
    pitches: state.midi,
    maxFret: FRETS,
    limit,
    family: state.voicingSize,
    inversion: state.voicingInversion
  });
  cachedVoicings = {key, list};
  return list;
}

function selectedChordVoicing() {
  if (state.selectedVoicingIndex === null) return null;
  return selectedChordVoicings(14)[state.selectedVoicingIndex] || null;
}

function selectedProjectedVoicing() {
  return selectedChordVoicing();
}

function chordToneSetForFretboard(chord, projectedVoicing = null) {
  if (!chord) return selectedScale();
  const tones = projectedVoicing?.positions.map(p => p.note) || chordNotes(chord);
  return tones.map(note => mod(noteIndex(note) - noteIndex(state.root), 12));
}

function toggleCustomPosition(position) {
  state.customPositions = toggleCustomPositionInList(state.customPositions, position);
}

function handleVoicingControlClick(event) {
  const voicingButton = event.target.closest("[data-voicing-index]");
  if (voicingButton) {
    state.selectedVoicingIndex = Number(voicingButton.dataset.voicingIndex);
    return true;
  }

  const voicingSizeButton = event.target.closest("[data-voicing-size]");
  if (voicingSizeButton) {
    setVoicingSize(voicingSizeButton.dataset.voicingSize);
    return true;
  }

  const voicingInversionButton = event.target.closest("[data-voicing-inversion]");
  if (voicingInversionButton) {
    state.voicingInversion = voicingInversionButton.dataset.voicingInversion;
    state.selectedVoicingIndex = 0;
    return true;
  }

  return false;
}

function setVoicingSize(value) {
  state.voicingSize = value;
  state.selectedVoicingIndex = 0;
  if (value === "octave" || value === "power" || (value !== "tetrad" && state.voicingInversion === "third inversion")) {
    state.voicingInversion = "root position";
  }
}

function customIntervalMap() {
  return getCustomIntervalMap(state.customPositions);
}

function customScaleMatches(limit = 8) {
  return getCustomScaleMatches(state.customPositions, {
    root: state.root,
    scale: state.scale,
    tuning: state.tuning
  }, limit);
}

function customChordMatches(limit = 8) {
  return getCustomChordMatches(state.customPositions, {
    root: state.root,
    tuning: state.tuning,
    maxFret: FRETS
  }, limit);
}

function uniqueIntervals(values) {
  const seen = new Set();
  return values.filter((interval) => {
    if (seen.has(interval.semitone)) return false;
    seen.add(interval.semitone);
    return true;
  });
}

function renderContext() {
  const scale = selectedScale();
  const root = noteIndex(state.root);
  const intervals = state.tuning.map(note => intervalFor(noteIndex(note) - root));
  const outside = uniqueIntervals(intervals.filter(interval => !scale.includes(interval.semitone)));
  const extra = state.view === "translator"
    ? "Kohdevire paksusta ohueen"
    : outside.length
      ? t("Asteikon ulkopuolella") + " " + outside.map(i => noteName(root + i.semitone) + " (" + i.label + ")").join(", ")
      : "Kaikki avoimet kielet kuuluvat asteikkoon";
  $("#compact-strings").textContent = state.stringCount + " kieltä";
  $("#compact-tuning").textContent = state.tuning.join(" ");
  $("#compact-scale").textContent = scaleName();
  els.contextInsight.innerHTML = `
    <span class="open-strings" aria-label="Avoimet kielet">
      ${state.midi.map((midi, i) => `<span class="${intervals[i].semitone ? "" : "is-root"}" title="Kieli ${state.stringCount-i} · ${intervals[i].label}">${noteName(midi)}<sub>${Math.floor(midi / 12) - 1}</sub></span>`).join("")}
    </span>
    <span>${extra}</span>`;
}

function themedValue(value, theme = "dark") {
  return typeof value === "string" ? value : value[theme];
}

function mergeConfig(base, override) {
  if (!override || typeof override !== "object") return base;
  return Object.entries(override).reduce((merged, [key, value]) => {
    if (value && typeof value === "object" && !Array.isArray(value) && base[key]) {
      merged[key] = mergeConfig(base[key], value);
    } else {
      merged[key] = value;
    }
    return merged;
  }, { ...base });
}

function numericConfig(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function markerContextFor(className = "") {
  const classes = String(className).split(/\s+/);
  if (classes.includes("legend-marker")) return "legend";
  if (classes.includes("active-marker")) return "active";
  if (classes.includes("mini-marker")) return "mini";
  return "fretboard";
}

function markerVisualsFor(className = "") {
  const context = markerContextFor(className);
  return VISUAL_CONFIG.markers.contexts[context] || VISUAL_CONFIG.markers.contexts.fretboard;
}

function applyVisualConfig() {
  const root = document.documentElement;
  const sizes = VISUAL_CONFIG.markers.sizes;
  root.style.setProperty("--marker-size-fretboard", `${numericConfig(sizes.fretboard, 48)}px`);
  root.style.setProperty("--marker-size-legend", `${numericConfig(sizes.legend, 30)}px`);
  root.style.setProperty("--marker-size-active", `${numericConfig(sizes.active, 52)}px`);
  root.style.setProperty("--marker-size-mini", `${numericConfig(sizes.mini, 34)}px`);
  root.style.setProperty("--marker-text-halo", `${numericConfig(VISUAL_CONFIG.markers.textHaloWidth, 1.15)}px`);
}

function intervalStroke(interval, theme = "dark") {
  return themedValue(interval.stroke, theme);
}

function intervalText(interval, theme = "dark") {
  return themedValue(interval.text, theme);
}

function markerSvg({ shape, label, stroke, text, className = "" }) {
  const geometry = MARKER_GEOMETRY[shape] || MARKER_GEOMETRY.circle;
  const visuals = markerVisualsFor(className);
  const strokeWidth = numericConfig(visuals.strokeWidth, geometry.strokeWidth);
  const textSize = geometry.textSize * numericConfig(visuals.textScale, 1);
  const safeLabel = escapeHtml(label || "");
  const maskWidth = strokeWidth + numericConfig(visuals.maskExtra, 6);
  const style = `--marker-stroke:${stroke};--marker-text:${text};--marker-stroke-width:${strokeWidth}px;`;
  return `
    <svg class="marker-svg ${geometry.cssClass} ${className}" viewBox="0 0 64 64" style="${style}" aria-hidden="true" focusable="false">
      <g class="marker-mask" stroke-width="${maskWidth}" stroke-linejoin="miter" stroke-linecap="square">
        ${geometry.path}
      </g>
      <g class="marker-outline" fill="none" stroke="var(--marker-stroke)" stroke-width="${strokeWidth}" stroke-linejoin="miter" stroke-linecap="square">
        ${geometry.path}
      </g>
      <text x="32" y="${geometry.textY}" fill="var(--marker-text)" text-anchor="middle" dominant-baseline="middle" font-size="${textSize}">${safeLabel}</text>
    </svg>
  `;
}

function markerForInterval(interval, label = interval.label, className = "") {
  const theme = effectiveTheme();
  const fallback = theme === "light" ? "#1D1D1D" : "#F1F1F1";
  return markerSvg({
    shape: state.synesthesia ? interval.shape : "circle",
    label,
    stroke: state.synesthesia ? intervalStroke(interval, theme) : fallback,
    text: state.synesthesia ? intervalText(interval, theme) : fallback,
    className
  });
}

function markerForNote(note, className = "") {
  const light = effectiveTheme() === "light";
  const color = light ? "#1D1D1D" : "#F1F1F1";
  const outline = state.synesthesia && note === state.selectedNote ? "var(--highlight)" : color;
  return markerSvg({
    shape: "circle",
    label: note,
    stroke: outline,
    text: outline,
    className
  });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function capitalize(value) {
  return String(value).charAt(0).toUpperCase() + String(value).slice(1);
}

function populateControls() {
  els.tuningSelect.innerHTML = [
    ...Object.entries(TUNINGS).map(([name, tuning]) => `<option value="${name}">${name} · ${tuning.label}</option>`),
    `<option value="Custom">Oma vire</option>`
  ].join("");
  els.tuningSelect.value = state.tuningKey;
  els.stringCountSelect.value = String(state.stringCount);

  els.sourceTuningSelect.innerHTML = Object.entries(TUNINGS)
    .map(([name, tuning]) => `<option value="${name}">${name} · ${tuning.label}</option>`)
    .join("");
  els.sourceTuningSelect.value = "Standard";

  els.rootSelect.innerHTML = NOTE_NAMES.map((note) => `<option value="${note}">${note}</option>`).join("");
  els.rootSelect.value = state.root;

  els.scaleSelect.innerHTML = Object.keys(SCALES).map((name) => `<option value="${name}">${name}</option>`).join("");
  els.scaleSelect.value = state.scale;
  els.themeSelect.value = state.theme;

  els.modeTabs.innerHTML = MODES.map((mode) => `<button class="tab-button${mode === state.mode ? " is-active" : ""}" type="button" data-mode="${mode}">${MODE_NAMES[mode]}</button>`).join("");
  els.styleTabs.innerHTML = STYLES.map((style) => `<button class="style-button${style === state.style ? " is-active" : ""}" type="button" data-style="${style}">${style}</button>`).join("");

  const tempoOptions = [...new Set([
    ...Array.from({ length: 33 }, (_, index) => 60 + index * 5),
    ...Object.values(STYLE_PROFILES).map((profile) => profile.tempo),
    state.tempo
  ])].sort((a, b) => a - b);

  els.tempoSelect.innerHTML = tempoOptions
    .map((tempo) => `<option value="${tempo}">${tempo} BPM</option>`)
    .join("");
  els.tempoSelect.value = String(state.tempo);

  els.customTuning.setCustomValidity("");
  els.customTuning.value = tuningLabel(state.tuning);
  els.customTuning.placeholder = tuningPlaceholder(state.stringCount);
  els.tabInput.value = SAMPLE_TAB;
  els.practiceTempo.value = state.tempo;
  els.feelSelect.value = state.meter;
  els.registerSelect.value = state.register;
  els.lengthSelect.value = String(state.riffBars);
  els.instrumentSelect.value = state.instrument;
}

function bindEvents() {
  const summary = $(".tuning-summary");
  summary.addEventListener("click", () => {
    summary.setAttribute("aria-expanded", String(summary.getAttribute("aria-expanded") !== "true"));
  });
  els.viewTabs.forEach((button) => {
    button.addEventListener("click", () => {
      if (state.view !== button.dataset.view) pauseStudio();
      const changed = state.view !== button.dataset.view;
      state.view = button.dataset.view;
      renderAll();
      if (changed) reportRoute();
    });
  });

  els.tuningSelect.addEventListener("change", () => {
    const value = els.tuningSelect.value;
    if (value === "Custom") {
      if (state.lastCustomTuning) {
        setTuning("Custom", state.lastCustomTuning);
        generateAndRender();
      } else {
        els.customTuning.focus();
        els.customTuning.select();
      }
      return;
    }
    setTuning(value, [...TUNINGS[value].notes]);
    generateAndRender();
  });

  els.stringCountSelect.addEventListener("change", () => {
    const count = Number(els.stringCountSelect.value);
    const tuningKey = DEFAULT_TUNING_BY_STRING_COUNT[count] || "Open C";
    setTuning(tuningKey, [...TUNINGS[tuningKey].notes]);
    generateAndRender();
  });

  els.customTuning.addEventListener("change", applyCustomTuning);
  els.customTuning.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      applyCustomTuning();
    }
  });

  els.rootSelect.addEventListener("change", () => {
    const previousRoot = state.root;
    state.root = els.rootSelect.value;
    state.selectedVoicingIndex = null;
    if (state.selectedNote === previousRoot) {
      state.selectedNote = state.root;
      state.selectedPosition = null;
    }
    generateAndRender();
  });

  els.scaleSelect.addEventListener("change", () => {
    const wasRestricted = selectedScaleSorted().length !== 7;
    state.scale = els.scaleSelect.value;
    if (wasRestricted && selectedScaleSorted().length === 7) setVoicingSize("triad");
    state.selectedChordIndex = null;
    state.selectedVoicingIndex = null;
    generateAndRender();
  });

  els.themeSelect.addEventListener("change", () => {
    state.theme = THEME_OPTIONS.includes(els.themeSelect.value) ? els.themeSelect.value : "system";
    persistTheme();
    applyTheme();
    renderAll();
  });

  els.modeTabs.addEventListener("click", (event) => {
    const button = event.target.closest("[data-mode]");
    if (!button) return;
    state.practiceNotes = [];
    if (button.dataset.mode === "Notes" && state.mode === "Notes") {
      state.selectedNote = null;
      state.selectedPosition = null;
      renderAll();
      return;
    }
    if (button.dataset.mode === "Chords" && state.mode === "Chords") {
      state.selectedChordIndex = null;
      state.selectedVoicingIndex = null;
      renderAll();
      return;
    }
    if (button.dataset.mode === "Custom" && state.mode === "Custom") {
      state.customPositions = [];
      renderAll();
      return;
    }
    const changed = state.mode !== button.dataset.mode;
    state.mode = button.dataset.mode;
    prepareChords();
    renderAll();
    if (changed) reportRoute();
  });

  els.fretboard.addEventListener("keydown", (event) => {
    const marker = event.target.closest(".note-marker");
    if (!marker || !["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const dx = (event.key === "ArrowRight") - (event.key === "ArrowLeft");
    const dy = (event.key === "ArrowUp") - (event.key === "ArrowDown");
    focusMarker(+marker.dataset.string + dy, +marker.dataset.fret + (state.lefty ? -dx : dx));
  });

  els.fretboard.addEventListener("click", (event) => {
    const marker = event.target.closest(".note-marker");
    if (!marker) return;
    if (state.mode === "Custom") {
      toggleCustomPosition({
        string: Number(marker.dataset.string),
        fret: Number(marker.dataset.fret),
        note: marker.dataset.note,
        semitone: Number(marker.dataset.notePc),
        pitch: Number(marker.dataset.pitch)
      });
      renderFretboard();
      renderLegend();
      return;
    }
    if (state.mode !== "Notes") return;
    state.practiceNotes = [];
    state.selectedNote = marker.dataset.note;
    state.selectedPosition = {
      string: Number(marker.dataset.string),
      fret: Number(marker.dataset.fret)
    };
    renderFretboard();
    renderLegend();
  });

  els.activeTool.addEventListener("click", (event) => {
    if (event.target.closest("[data-audition]")) {
      const current = selectedChordVoicing();
      if (!current) return;
      stopRiffPlayback();
      const now = ensureAudio().currentTime + 0.02;
      const volume = Number(els.volumeSlider.value) / (100 * Math.sqrt(current.positions.length));
      current.positions.forEach((p,i) => playTone(midiToFrequency(state.midi[p.string] + p.fret), now + i*.04, 1.65, volume, false, "clean"));
      return;
    }
    const button = event.target.closest("button");
    if (!handleVoicingControlClick(event)) return;
    renderFretboard();
    renderActiveTool();
    renderLegend();
    const attribute = button.getAttributeNames().find(name => name.startsWith("data-voicing-"));
    const selected = attribute && els.activeTool.querySelector(`[${attribute}="${button.getAttribute(attribute)}"]`);
    selected?.focus({preventScroll:true});
    const board = els.fretboard.parentElement.getBoundingClientRect();
    if (selected && board.top < 0 && selected.getBoundingClientRect().bottom - board.top < innerHeight - 8) {
      window.scrollBy(0, board.top - 4);
    }
  });

  els.legend.addEventListener("click", (event) => {
    const noteButton = event.target.closest("[data-note-choice]");
    if (noteButton) {
      state.practiceNotes = [];
      state.selectedNote = noteButton.dataset.noteChoice || null;
      state.selectedPosition = null;
      renderFretboard();
      renderLegend();
      els.legend.querySelector(`[data-note-choice="${state.selectedNote || ""}"]`)?.focus({preventScroll:true});
      return;
    }

    const clearChordButton = event.target.closest("[data-clear-chord]");
    if (clearChordButton) {
      state.selectedChordIndex = null;
      state.selectedVoicingIndex = null;
      renderFretboard();
      renderActiveTool();
      renderLegend();
      els.legend.querySelector("[data-clear-chord]")?.focus({preventScroll:true});
      return;
    }

    const voicingButton = event.target.closest("[data-voicing-index]");
    if (voicingButton) {
      state.selectedVoicingIndex = Number(voicingButton.dataset.voicingIndex);
      renderFretboard();
      renderActiveTool();
      renderLegend();
      return;
    }

    const voicingSizeButton = event.target.closest("[data-voicing-size]");
    if (voicingSizeButton) {
      setVoicingSize(voicingSizeButton.dataset.voicingSize);
      renderFretboard();
      renderActiveTool();
      renderLegend();
      return;
    }

    const voicingInversionButton = event.target.closest("[data-voicing-inversion]");
    if (voicingInversionButton) {
      state.voicingInversion = voicingInversionButton.dataset.voicingInversion;
      state.selectedVoicingIndex = 0;
      renderFretboard();
      renderActiveTool();
      renderLegend();
      return;
    }

    const clearCustomButton = event.target.closest("[data-clear-custom]");
    if (clearCustomButton) {
      state.customPositions = [];
      renderFretboard();
      renderLegend();
      return;
    }

    const chordButton = event.target.closest("[data-chord-index]");
    if (!chordButton) return;
    state.selectedChordIndex = Number(chordButton.dataset.chordIndex);
    state.selectedVoicingIndex = 0;
    state.selectedPosition = null;
    renderFretboard();
    renderActiveTool();
    renderLegend();
    els.legend.querySelector(`[data-chord-index="${state.selectedChordIndex}"]`)?.focus({preventScroll:true});
  });

  els.styleTabs.addEventListener("click", (event) => {
    const button = event.target.closest("[data-style]");
    if (!button) return;
    state.style = button.dataset.style;
    const profile = currentProfile();
    state.scale = profile.scale;
    state.selectedChordIndex = null;
    state.selectedVoicingIndex = null;
    state.palmMute = profile.palmMute;
    state.tempo = profile.tempo;
    restartMetronomeIfNeeded();
    state.riffBars = profile.bars;
    els.scaleSelect.value = state.scale;
    els.tempoSelect.value = String(state.tempo);
    els.practiceTempo.value = state.tempo;
    els.lengthSelect.value = String(state.riffBars);
    generateAndRender();
  });

  els.synesthesiaToggle.addEventListener("change", () => {
    state.synesthesia = els.synesthesiaToggle.checked;
    renderAll();
  });

  els.labelsToggle.addEventListener("change", () => {
    state.labels = els.labelsToggle.checked;
    renderAll();
  });

  els.leftyToggle.addEventListener("change", () => {
    const scroller = els.fretboard.parentElement;
    state.lefty = els.leftyToggle.checked;
    scroller.scrollLeft = scroller.scrollWidth - scroller.clientWidth - scroller.scrollLeft;
    renderFretboard();
  });

  els.difficultySelect.addEventListener("change", () => {
    state.difficulty = els.difficultySelect.value;
    generateAndRender();
  });

  els.registerSelect.addEventListener("change", () => {
    state.register = els.registerSelect.value;
    generateAndRender();
  });

  els.lengthSelect.addEventListener("change", () => {
    state.riffBars = Number(els.lengthSelect.value);
    generateAndRender();
  });

  els.tempoSelect.addEventListener("change", () => {
    setPlaybackTempo(Number(els.tempoSelect.value));
    els.practiceTempo.value = state.tempo;
  });

  els.practiceTempo.addEventListener("input", () => {
    if (els.practiceTempo.validity.valid && els.practiceTempo.value) setPlaybackTempo(Number(els.practiceTempo.value));
  });
  els.practiceTempo.addEventListener("change", () => {
    setPlaybackTempo(clamp(Math.round(Number(els.practiceTempo.value) || state.tempo), 40, 240));
    els.practiceTempo.value = state.tempo;
  });

  els.feelSelect.addEventListener("change", () => {
    state.meter = els.feelSelect.value;
    restartMetronomeIfNeeded();
  });

  els.droneSelect.addEventListener("change", () => {
    state.drone = Number(els.droneSelect.value);
    generateAndRender();
  });

  els.dissonanceSelect.addEventListener("change", () => {
    state.dissonance = Number(els.dissonanceSelect.value);
    generateAndRender();
  });

  els.palmSlider.addEventListener("input", () => {
    if (edits.at(-1)?.kind !== "palm") rememberEdit("palm");
    state.palmMute = Number(els.palmSlider.value);
    applyEdit(remixPalmMute(state.riff, state.palmMute));
  });

  $("#jump-settings").addEventListener("click", () => {
    $("#style-tabs .is-active").focus({preventScroll:true});
    $(".riff-style-panel").scrollIntoView({block:"start"});
  });
  $("#jump-saved").addEventListener("click", () => {
    els.savedList.scrollTop = 0;
    els.savedList.querySelector("[data-load-riff]")?.focus({preventScroll:true});
    $(".saved-panel").scrollIntoView({block:"start"});
  });

  function rollRiff() {
    rememberEdit("roll");
    state.riff = generateRiff();
    cursor = anchor = range().start;
    renderRiff();
    returnToRiff();
    seekStep(cursor, false, false);
  }
  els.generateRiff.addEventListener("click", rollRiff);
  $("#new-riff").addEventListener("click", rollRiff);
  els.playRiff.addEventListener("click", playRiff);
  $("#restart-riff").addEventListener("click", () => seekStep(range().start, false, false));
  $("#loop-bar").addEventListener("click", () => {
    if (state.loop) {
      state.loop = false;
      renderPracticeState();
      renderRiffMeta();
      seekStep(cursor, false, false);
      return;
    }
    const first = Math.floor(cursor / 16) * 16;
    setLoop(first, Math.min(first + 16, state.riff.length));
  });
  els.volumeSlider.addEventListener("input", () => {
    if (riffBus) riffBus.gain.setTargetAtTime(Number(els.volumeSlider.value) / 100, audioContext.currentTime, .008);
  });

  els.metronomeToggle.addEventListener("click", () => {
    state.metronomeOn = !state.metronomeOn;
    if (state.metronomeOn) startMetronome();
    else stopMetronome();
    renderPracticeState();
  });

  els.loopToggle.addEventListener("click", () => {
    state.loop = !state.loop;
    renderPracticeState();
    renderRiffMeta();
    seekStep(range().start, false, false);
  });
  const updateLoop = () => {
    syncLoopRange();
    setLoop(Number(els.loopStart.value)-1, Number(els.loopEnd.value));
  };
  els.loopStart.addEventListener("change", updateLoop);
  els.loopEnd.addEventListener("change", updateLoop);

  els.instrumentSelect.addEventListener("change", () => {
    state.instrument = els.instrumentSelect.value;
    renderPracticeState();
  });

  els.saveRiff.addEventListener("click", saveCurrentRiff);
  els.makeEasier.addEventListener("click", () => {
    // Keep at least one attack per bar, including its whole sustain.
    const simplified = [];
    let lastBar = -1, drop = false;
    state.riff.forEach((step,i) => {
      const bar = Math.floor(i / 16);
      if (step.rest) {
        simplified.push(drop && step.held ? {rest:true, step:i} : step);
        return;
      }
      drop = lastBar === bar && i % 4 !== 0 && !step.accent;
      if (drop) simplified.push({rest:true, step:i});
      else {
        const {notes, kind, ...single} = step;
        simplified.push(single);
        lastBar = bar;
      }
    });
    rememberEdit("simplify");
    applyEdit(simplified);
  });
  els.makeUglier.addEventListener("click", () => {
    rememberEdit("grit");
    state.palmMute = Math.min(100, state.palmMute + 20);
    const strings = currentRegisterStrings(), scale = selectedScale();
    const limit = {Easy:5, Medium:8, Hard:12}[state.difficulty];
    const accented = state.riff.map((step,i) => {
      if (step.rest || i % 4) return step;
      const hit = {...step, accent:true};
      const interval = (step.interval+7)%12;
      if (step.notes || !scale.includes(interval)) return hit;
      const fifth = companionPositionForInterval(interval, step, limit, state.tuning, state.root, strings, state.midi);
      if (fifth) {
        hit.notes = [...stepNotes(step), {...fifth, interval}];
        hit.kind = "dyad";
      }
      return hit;
    });
    applyEdit(remixPalmMute(accented, state.palmMute));
  });
  $("#undo-riff").addEventListener("click", () => {
    const undo = edits.pop();
    if (!undo) return;
    state.palmMute = undo.palmMute;
    applyEdit(undo.steps);
  });

  els.copyTab.addEventListener("click", copyGeneratedTab);
  els.sourceTuningSelect.addEventListener("change", translateTab);
  els.translateTab.addEventListener("click", () => {
    translateTab();
    if (!els.tabOutput.value) {
      els.tabInput.focus();
      els.tabInput.setCustomValidity(t(els.translatorNote.textContent));
      els.tabInput.reportValidity();
      return;
    }
    // Pasting leaves the caret at the end. Start both tabs at the same edge.
    els.tabInput.scrollLeft = els.tabOutput.scrollLeft = els.tabOutput.scrollTop = 0;
    if (matchMedia("(max-width: 760px)").matches) {
      els.tabOutput.focus({preventScroll:true});
      $("#target-tuning-tools").scrollIntoView({block:"start"});
    }
  });
  els.copyTranslatedTab.addEventListener("click", copyTranslatedTab);
  els.clearSavedRiffs.addEventListener("click", clearSavedRiffs);

  els.savedList.addEventListener("click", (event) => {
    const deleteButton = event.target.closest("[data-delete-riff]");
    if (deleteButton) {
      deleteSavedRiff(Number(deleteButton.dataset.deleteRiff));
      return;
    }

    const loadButton = event.target.closest("[data-load-riff]");
    if (!loadButton) return;
    const riff = state.saved[Number(loadButton.dataset.loadRiff)];
    if (!riff) return;
    pauseStudio();
    state.riff = riff.steps;
    resetPhrase();
    state.instrument = riff.instrument;
    state.difficulty = riff.difficulty;
    state.drone = riff.drone;
    state.dissonance = riff.dissonance;
    const hits = riff.steps.filter(step => !step.rest);
    state.palmMute = riff.palmMute ?? Math.round(100 * hits.filter(step => step.palmMuted).length / Math.max(1, hits.length));
    state.tempo = riff.tempo;
    els.practiceTempo.value = state.tempo;
    if (![...els.tempoSelect.options].some(option => Number(option.value) === state.tempo)) {
      els.tempoSelect.add(new Option(state.tempo + " BPM", state.tempo));
    }
    els.tempoSelect.value = String(state.tempo);
    state.root = riff.root;
    state.style = riff.style;
    state.scale = riff.scale || STYLE_PROFILES[riff.style]?.scale || state.scale;
    state.register = riff.register || "Style default";
    state.riffBars = riff.bars || Math.max(1, Math.round(riff.steps.length / 16));
    state.view = "riff-lab";
    const preset = Object.keys(TUNINGS).find(name => TUNINGS[name].notes.join() === riff.tuning.join());
    setTuning(preset || "Custom", riff.tuning, riff.midi);
    if (riff.midi) {
      if (!preset) state.lastCustomTuning = [...riff.tuning];
      sendStudio({type:"studio-tuning", notes:state.midi});
    }
    prepareChords();
    els.rootSelect.value = state.root;
    els.scaleSelect.value = state.scale;
    els.registerSelect.value = state.register;
    els.lengthSelect.value = String(clamp(state.riffBars, 1, 8));
    syncLoopRange(true);
    renderAll();
    returnToRiff();
  });
}

function returnToRiff() {
  els.generatedTab.scrollLeft = 0;
  if (els.playRiff.getBoundingClientRect().top < 0) {
    window.scrollTo(0, 0);
    els.playRiff.focus({preventScroll:true});
  }
}

function applyCustomTuning() {
  const parsed = parseTuningText(els.customTuning.value);
  if (!parsed) {
    els.customTuning.setCustomValidity(t("Anna 4–8 säveltä paksusta ohueen, esimerkiksi CGCGCE tai E A D G."));
    els.customTuning.reportValidity();
    return;
  }
  els.customTuning.setCustomValidity("");
  setTuning("Custom", parsed);
  generateAndRender();
}

// Position selections belong to a tuning. Keep each one intact while switching tools.
const customPositionsByTuning = new Map();

function setTuning(key, notes, fromStudio = null) {
  const midi = fromStudio ?? baseMidiForTuning(notes);
  const changed = state.midi.join() !== midi.join();
  if (changed) {
    customPositionsByTuning.set(state.midi.join(), state.customPositions);
    state.customPositions = customPositionsByTuning.get(midi.join()) || [];
    state.practiceNotes = [];
  }
  state.midi = [...midi];
  if (!fromStudio && key === "Custom") state.lastCustomTuning = [...notes];
  if (!fromStudio && changed) sendStudio({type: "studio-tuning", notes: midi});
  state.tuningKey = key;
  state.tuning = [...notes];
  state.stringCount = notes.length;
  state.selectedPosition = null;
  state.selectedChordIndex = null;
  state.selectedVoicingIndex = null;
  state.register = registerRangeNames().includes(state.register) ? state.register : "Style default";
  els.tuningSelect.value = "Custom";
  if (TUNINGS[key]) els.tuningSelect.value = key;
  els.stringCountSelect.value = String(state.stringCount);
  els.customTuning.setCustomValidity("");
  els.customTuning.value = tuningLabel(state.tuning);
  els.customTuning.placeholder = tuningPlaceholder(state.stringCount);
  els.registerSelect.value = state.register;
}

function registerRangeNames() {
  return ["Style default", "Low", "Middle", "High", "Full"];
}

function tuningPlaceholder(count = state.stringCount) {
  return tuningLabel(TUNINGS[DEFAULT_TUNING_BY_STRING_COUNT[count]]?.notes || state.tuning);
}

function generateAndRender() {
  stopRiffPlayback();
  prepareChords();
  state.riff = generateRiff();
  resetPhrase();
  syncLoopRange(true);
  renderAll();
}

function syncLoopRange(reset = false) {
  const riffLength = Math.max(1, state.riff.length || 16);
  els.loopStart.max = String(riffLength);
  els.loopEnd.max = String(riffLength);
  if (reset) {
    els.loopStart.value = "1";
    els.loopEnd.value = String(riffLength);
    return;
  }
  const start = clamp(Math.round(Number(els.loopStart.value)) || 1, 1, riffLength);
  const end = clamp(Math.round(Number(els.loopEnd.value)) || riffLength, start, riffLength);
  els.loopStart.value = String(start);
  els.loopEnd.value = String(end);
}

function renderAll() {
  renderViewState();
  renderControlState();
  renderFretboard();
  renderActiveTool();
  renderLegend();
  renderGenreProfile();
  renderRiff();
  renderPracticeState();
  renderSaved();
  translateTab();
  renderPhosphorIcons();
}

function renderViewState() {
  els.appShell.dataset.view = state.view;
  if (embedded) {
    const target = $({"riff-lab":".riff-links", translator:".translator-panel .compact-header", fretboard:".view-controls"}[state.view]);
    const theme = $(".top-actions");
    if (theme.parentElement !== target) target.append(theme);
  }
  const strip = $(".context-strip");
  const isConverter = state.view === "translator";
  if (isConverter && strip.parentElement === els.appShell) $("#target-tuning-tools").append(strip);
  if (!isConverter && strip.parentElement !== els.appShell) $(".tuning-summary").after(strip);
  $("#tuning-label").textContent = isConverter ? "Kohdevire" : "Vire";
  els.viewTabs.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.view === state.view);
    button.setAttribute("aria-pressed", String(button.dataset.view === state.view));
  });
  els.viewPanels.forEach((panel) => {
    panel.classList.toggle("is-active", panel.dataset.viewPanel === state.view);
  });
}

function renderControlState() {
  [...els.modeTabs.querySelectorAll("[data-mode]")].forEach((button) => {
    button.classList.toggle("is-active", button.dataset.mode === state.mode);
    button.setAttribute("aria-pressed", String(button.dataset.mode === state.mode));
  });
  [...els.styleTabs.querySelectorAll("[data-style]")].forEach((button) => {
    button.classList.toggle("is-active", button.dataset.style === state.style);
    button.setAttribute("aria-pressed", String(button.dataset.style === state.style));
  });
  els.scaleSelect.value = state.scale;
  els.rootSelect.value = state.root;
  els.stringCountSelect.value = String(state.stringCount);
  els.customTuning.placeholder = tuningPlaceholder(state.stringCount);
  els.customTuning.title = t("Sävelet paksuimmasta kielestä ohuimpaan, esim. CFCFAD");
  els.registerSelect.value = state.register;
  els.lengthSelect.value = String(state.riffBars);
  els.difficultySelect.value = state.difficulty;
  els.droneSelect.value = String(state.drone);
  els.dissonanceSelect.value = String(state.dissonance);
  els.palmSlider.value = state.palmMute;
  els.palmValue.textContent = `${state.palmMute}%`;
  renderContext();

}

function visibleFrets() {
  return state.practiceNotes.some(midi => midi > Math.max(...state.midi) + FRETS) ? 24 : FRETS;
}

// Practice uses flats in its staff, tabs and cue text. Keep the same
// spelling on highlighted frets without changing pitch or chord identities.
const practiceNames = ["C","D♭","D","E♭","E","F","G♭","G","A♭","A","B♭","B"];
function renderFretboard() {
  const practice = state.practiceNotes;
  const lastFret = visibleFrets();
  const inlays = [1, 3, 5, 7, 9, 12, 15, 17, 19, 21, 24].filter(fret => fret <= lastFret);
  const scroller = els.fretboard.parentElement;
  scroller.style.setProperty("--columns", lastFret + 1);
  els.practiceSelection.hidden = !practice.length;
  const next = state.nextTime;
  const nextLabel = Number.isFinite(next) ? words("Seuraava ote", "Next shape") + " " + Math.floor(next / 60) + ":" +
    (next % 60).toFixed(2).padStart(5,"0").replace(".", words(",", ".")) : words("Harjoitus", "Practice");
  els.practiceNotes.textContent = practice.length ? nextLabel + " · " + practice.map(midi => {
    const reachable = state.midi.some(base => midi >= base && midi - base <= lastFret);
    return practiceNames[midi % 12] + (Math.floor(midi / 12) - 1) + (reachable ? "" : words(" (alan ulkopuolella)", " (out of range)"));
  }).join(" · ") : "";
  const previous = els.fretboard.contains(document.activeElement) ? document.activeElement.dataset : null;
  const fretNumbers = ["Nauha", ...Array.from({ length: lastFret + 1 }, (_, fret) => String(fret))];
  els.fretNumbers.innerHTML = fretNumbers.map((label, index) => {
    const fret = index - 1;
    const markerFret = inlays.includes(fret);
    return `<span class="${markerFret ? "is-marker-fret" : ""}">${label}</span>`;
  }).join("");
  els.fretInlays.innerHTML = inlays.map((fret) => (
    `<span class="fret-inlay${fret % 12 === 0 ? " is-double" : ""}" style="--fret: ${fret}">${fret % 12 === 0 ? "<i></i><i></i>" : "<i></i>"}</span>`
  )).join("");
  els.fretNumbers.classList.toggle("lefty", state.lefty);
  els.fretInlays.classList.toggle("lefty", state.lefty);
  els.fretboard.classList.toggle("lefty", state.lefty);

  const scale = selectedScale();
  const chordFocus = selectedChordFocus();
  const projectedVoicing = selectedProjectedVoicing();
  const chordToneSet = chordFocus ? chordToneSetForFretboard(chordFocus, projectedVoicing) : scale;
  const voicingPositions = new Map((projectedVoicing?.positions || []).map(p => [`${p.string}-${p.fret}`,p]));
  const riffPositions = new Set(state.riff.flatMap(stepNotes).map((note) => `${note.string}-${note.fret}`));
  const rootIndex = noteIndex(state.root);
  const pitches = stringPitches();

  els.fretboard.innerHTML = displayStrings()
    .map(({ note, lowIndex }, rowIndex) => {
      const gauge = 1 + rowIndex * 0.29;
      const cells = Array.from({ length: lastFret + 1 }, (_, fret) => {
        const midi = state.midi[lowIndex] + fret;
        const isPractice = practice.includes(midi);
        const pitch = pitches[lowIndex] + fret;
        const notePc = mod(noteIndex(note) + fret, 12);
        const name = noteName(notePc);
        const displayNote = practice.length ? practiceNames[notePc] : name;
        const interval = intervalFor(notePc - rootIndex);
        const isScale = scale.includes(interval.semitone);
        const isChord = state.mode === "Chords"
          ? chordToneSet.includes(interval.semitone)
          : [0, 3, 4, 7].includes(interval.semitone);
        const isRiff = riffPositions.has(`${lowIndex}-${fret}`);
        const voicingPosition = voicingPositions.get(`${lowIndex}-${fret}`);
        const isVoicingPosition = Boolean(voicingPosition);
        const customIndex = state.mode === "Custom"
          ? state.customPositions.findIndex((position) => position.string === lowIndex && position.fret === fret)
          : -1;
        const customSelected = customIndex >= 0;
        const muted = shouldMuteMarker({ interval, isScale, isChord, isRiff });
        const selectedNote = state.mode === "Notes" && name === state.selectedNote;
        const selectedPosition = selectedNote && state.selectedPosition?.string === lowIndex && state.selectedPosition?.fret === fret;
        const dimmedNote = (state.mode === "Notes" && state.selectedNote && !selectedNote)
          || (state.mode === "Custom" && state.customPositions.length && !customSelected);
        const voicingContext = state.mode === "Chords" && projectedVoicing && isChord && !isVoicingPosition;
        const label = markerLabel({ name, interval, isScale, isChord, isRiff });
        const useNoteMarker = state.mode === "Notes" || state.mode === "Custom";
        const visibleInterval = chordFocus ? intervalFor(notePc - noteIndex(chordFocus.root)) : interval;
        const marker = useNoteMarker
          ? markerForNote(displayNote)
          : markerForInterval(visibleInterval, label);
        const where = words(`kieli ${state.stringCount - lowIndex}, nauha ${fret}`, `string ${state.stringCount - lowIndex}, fret ${fret}`);
        const finger = voicingPosition?.finger;
        const fingering = voicingPosition ? words(", ote, ", ", chord shape, ") +
          (finger ? words("sormi ", "finger ") + finger : words("vapaa kieli", "open string")) : "";
        const shape = useNoteMarker || !state.synesthesia ? "circle" : visibleInterval.shape;
        return `
          <div class="fret-cell${fret === 0 ? " nut" : ""}" style="--string-gauge:${gauge}px">
            <button
              class="note-marker${useNoteMarker && state.synesthesia && !interval.semitone ? " is-root" : ""}${isPractice ? " is-practice" : practice.length ? " is-note-dimmed" : ""}${muted ? " is-muted" : ""}${dimmedNote ? " is-note-dimmed" : ""}${voicingContext ? " is-voicing-context" : ""}${selectedNote ? " is-selected-note" : ""}${selectedPosition || isVoicingPosition ? " is-selected-position" : ""}${isVoicingPosition ? " is-voicing-position" : ""}${customSelected ? " is-custom-selected" : ""}${customIndex === 0 ? " is-custom-anchor" : ""}${isRiff ? " is-riff" : ""}${state.labels ? "" : " no-label"}"
              type="button"
              ${useNoteMarker ? `aria-pressed="${Boolean(selectedNote || customSelected || isPractice)}"` : ""}
              title="${displayNote} · ${visibleInterval.label} ${t(INTERVAL_NAMES[visibleInterval.semitone])} · ${where}"
              aria-label="${displayNote}${Math.floor(midi / 12) - 1}, ${where}${isPractice ? words(", harjoitussävel", ", practice note") : ""}${fingering}"
              tabindex="${rowIndex === 0 && fret === 0 ? 0 : -1}"
              data-marker="${useNoteMarker ? "plain" : "interval"}"
              data-midi="${midi}"
              data-note="${name}"
              data-note-pc="${notePc}"
              data-interval="${visibleInterval.label}"
              data-semitone="${visibleInterval.semitone}"
              data-pitch="${pitch}"
              data-string="${lowIndex}"
              data-fret="${fret}"
              data-shape="${shape}"
            >
              ${marker}
              ${voicingPosition ? `<span class="finger-badge" aria-hidden="true">${voicingPosition.finger ?? "·"}</span>` : ""}
            </button>
          </div>
        `;
      }).join("");

      return `
        <div class="string-row">
          <div class="string-label">${noteName(noteIndex(note))}</div>
          ${cells}
        </div>
      `;
    })
    .join("");
  if (previous) focusMarker(previous.string, previous.fret);
  if (!previous) revealFrets();
  updatePan(scroller);
}

function revealFrets() {
  const scroller = els.fretboard.parentElement;
  if (!scroller.clientWidth || scroller.scrollWidth <= scroller.clientWidth) return;
  const practice = state.practiceNotes;
  const available = scroller.clientWidth - 48;
  const start = scroller.getBoundingClientRect().left + (state.lefty ? 2 : 46);
  if (practice.length) {
    // The same pitch may occur on several strings. Choose a visible window
    // containing as many distinct requested pitches as possible, nearest the nut.
    const options = [...els.fretboard.querySelectorAll(".is-practice")].map(marker => ({
      pitch:marker.dataset.midi, fret:Number(marker.dataset.fret), box:marker.getBoundingClientRect()
    })).sort((a,b) => a.fret - b.fret);
    let count = 0, center;
    for (let i=0; i<options.length; i++) {
      const shown = new Set();
      let low = Infinity, high = -Infinity;
      for (const option of options.slice(i)) {
        low = Math.min(low, option.box.left);
        high = Math.max(high, option.box.right);
        if (high - low > available) break;
        shown.add(option.pitch);
        if (shown.size > count) {
          count = shown.size;
          center = (low + high) / 2;
        }
      }
      if (count === practice.length) break;
    }
    if (count) scroller.scrollLeft += center - available / 2 - start;
  }
  if (state.mode === "Chords") {
    // When the whole chord is wider than the screen, show the fretted
    // positions first. An open string still appears as 0 in the chart.
    const all = [...els.fretboard.querySelectorAll(".is-voicing-position")];
    if (!all.length) return;
    const held = all.filter(marker => Number(marker.dataset.fret) > 0);
    const bounds = markers => {
      const boxes = markers.map(marker => marker.getBoundingClientRect());
      return [Math.min(...boxes.map(box => box.left)), Math.max(...boxes.map(box => box.right))];
    };
    let [left, right] = bounds(all);
    if (right - left > available && held.length) [left, right] = bounds(held);
    if (left < start || right > start + available) scroller.scrollLeft += (left + right - available) / 2 - start;
  }
}

// Re-rendering these lists resets the narrow layout's horizontal scroll.
function revealChoice(list) {
  if (!list || !list.clientWidth) return;
  fitChoices(list);
  if (list.scrollWidth <= list.clientWidth) return;
  const selected = list.querySelector('[aria-pressed="true"]');
  if (selected) {
    const box = selected.getBoundingClientRect();
    const start = list.getBoundingClientRect().left;
    if (box.left < start || box.right > start + list.clientWidth) {
      list.scrollLeft += box.left - start + (box.width - list.clientWidth) / 2;
    }
  }
  updatePan(list);
}

function focusMarker(string, fret) {
  const marker = els.fretboard.querySelector(`[data-string="${string}"][data-fret="${fret}"]`);
  if (!marker) return;
  els.fretboard.querySelector('[tabindex="0"]').tabIndex = -1;
  marker.tabIndex = 0;
  marker.focus();
}

function stringValues(voicing, property) {
  return state.tuning.map((_,string) => {
    const pos = voicing.positions.find(p => p.string === string);
    return pos ? pos[property] ?? "–" : "×";
  });
}

function renderActiveTool() {
  const chord = selectedChordFocus();
  els.activeTool.hidden = !chord;
  if (!chord) {
    els.activeTool.innerHTML = "";
    return;
  }
  const voicings = selectedChordVoicings();
  const current = voicings[state.selectedVoicingIndex];
  const seven = selectedScaleSorted().length === 7;
  const movable = !["power","octave"].includes(state.voicingSize);
  const family = current?.type || state.voicingSize;
  const filter = (name, value, label, active) =>
    `<button class="info-token voicing-filter-button${active ? " is-active" : ""}" type="button" data-voicing-${name}="${value}" aria-pressed="${active}">${label}</button>`;
  const shape = current ? ["note","fret","finger"].map((key,i) => `
    <tr><th scope="row">${["Sävel","Nauha","Sormi"][i]}</th>
    ${stringValues(current,key).map(value => `<td class="${value === "×" ? "silent" : ""}">${value}</td>`).join("")}</tr>`).join("") : "";
  els.activeTool.innerHTML = `
    <div class="shape-preview">
      <div class="shape-title">
        <strong>${chordName(chord, family)}</strong>
        ${current ? `<span class="shape-frets">${stringValues(current,"fret").join(" ")}</span>` : ""}
        ${current ? `<button type="button" class="ghost-button" data-audition>${phosphorIcon("play")} Kuuntele</button>` : ""}
      </div>
      ${current ? `<table class="voicing-chart" aria-label="Valittu ote paksusta kielestä ohueen">
        <thead><tr><th scope="col">Kieli</th>${state.tuning.map((note,i) => `<th scope="col">${note}<sub>${Math.floor(state.midi[i]/12)-1}</sub></th>`).join("")}</tr></thead>
        <tbody>${shape}</tbody></table>
        <small>Paksusta ohueen · 0 vapaa · × vaimenna</small>
        <small>1 etusormi · 2 keskisormi · 3 nimetön · 4 pikkusormi</small>`
        : `<p>Ote ei mahdu 12 ensimmäiselle nauhalle. Kokeile toista käännöstä tai otetyyppiä.</p>`}
    </div>
    <div class="shape-settings">
      <div class="learning-token-row" role="group" aria-label="Otetyyppi">
        ${Object.entries(FAMILY_NAMES).filter(([key]) => seven || ["power","octave"].includes(key))
          .map(([key,label]) => filter("size",key,label,state.voicingSize === key)).join("")}
      </div>
      ${movable ? `<div class="learning-token-row" role="group" aria-label="Käännös">
        ${Object.entries(INVERSIONS).slice(0,state.voicingSize === "tetrad" ? 4 : 3)
          .map(([key,label]) => filter("inversion",key,label,state.voicingInversion === key)).join("")}
      </div>` : `<p>${family === "power" ? "Perusääni ja puhdas kvintti. Kolmikielisessä otteessa mukana on myös oktaavi." : "Sama sävel kahdessa oktaavissa."}</p>`}
      <div class="voicing-list" role="group" aria-label="Vaihtoehtoiset otteet">
        ${voicings.map((item,index) => `
          <button type="button" class="voicing-token${index === state.selectedVoicingIndex ? " is-active" : ""}" data-voicing-index="${index}" aria-pressed="${index === state.selectedVoicingIndex}">
            <strong>${stringValues(item,"fret").join(" ")}</strong>
            <span>${state.voicingSize === "all" ? t(FAMILY_NAMES[item.type]) + " · " : ""}${item.notes.join(" · ")}</span>
          </button>`).join("")}
      </div>
    </div>`;
  installChoices(els.activeTool.querySelector(".voicing-list"));
}

function shouldMuteMarker({ interval, isScale, isChord, isRiff }) {
  if (state.mode === "Scale") return !isScale;
  if (state.mode === "Chords") return !isChord;
  return false;
}

function markerLabel({ name, interval, isScale, isChord, isRiff }) {
  if (!state.labels) return "";
  if (state.mode === "Intervals") return interval.label;
  if (state.mode === "Scale") return isScale ? interval.degree : "";
  if (state.mode === "Chords") return isChord ? name : "";
  if (state.mode === "Custom") return name;
  return name;
}

function renderLegend() {
  $("#chord-guide").hidden = state.mode !== "Chords";
  if (state.mode === "Chords") els.fretboard.parentElement.before(els.legend);
  else els.activeTool.after(els.legend);
  els.legend.classList.add("learning-strip");
  els.legend.classList.remove("is-notes-strip", "is-intervals-strip", "is-scale-strip", "is-chord-strip", "is-custom-strip");
  els.legend.classList.add(state.mode === "Chords" ? "is-chord-strip" : `is-${state.mode.toLowerCase()}-strip`);

  if (state.mode === "Notes") {
    if (state.practiceNotes.length) {
      els.legend.innerHTML = `
        <div class="learning-copy strip-span-3">
          <span class="learning-kicker">Treenistä</span>
          <strong>Soittopaikat</strong>
          <p>Korostetut otteet soivat oikeassa oktaavissa. Kieli 1 on ohuin.</p>
        </div>
        ${state.practiceNotes.map(midi => {
          const positions = state.midi.map((base,string) => ({string, fret:midi-base}))
            .filter(({fret}) => fret >= 0 && fret <= visibleFrets());
          return `<div class="learning-group strip-span-3">
            <span class="learning-label">${practiceNames[midi % 12]}${Math.floor(midi / 12) - 1}</span>
            <div class="learning-token-row">${positions.map(pos => `<span class="info-token">${formatPosition(pos, state.stringCount)}</span>`).join("") || "Sävel ei mahdu tälle otelaudalle."}</div>
          </div>`;
        }).join("")}
      `;
      return;
    }
    const selected = state.selectedNote;
    const positions = selected ? positionsForNote(selected) : [];
    const anchor = selected && state.selectedPosition && positions.find((position) => matchingPosition(position, state.selectedPosition));
    const nearby = selected ? nearestNotePositions(selected, state.selectedPosition) : [];
    const positionList = selected ? positions.slice(0, 10) : [];

    els.legend.innerHTML = `
      <div class="learning-copy strip-span-4">
        <strong>${selected ? `Valittu sävel · ${selected}` : "Etsi sävel otelaudalta"}</strong>
        <p>${selected
          ? words(`${anchor ? `${formatPosition(anchor, state.stringCount)} on vertailukohta.` : "Kaikki samannimiset sävelet näkyvät korostettuina."} Kieli 1 on ohuin.`,
            `${anchor ? `${t(formatPosition(anchor, state.stringCount))} is your starting point.` : "Every occurrence of this note is highlighted."} String 1 is the thinnest.`)
          : "Näet saman sävelen eri oktaaveissa. Liiku otelaudalla myös nuolinäppäimillä."}</p>
      </div>
      <div class="learning-group strip-span-8">
        <span class="learning-label">Korosta sävel</span>
        <div class="note-choice-group" aria-label="Korostettava sävel">
          <button class="note-choice${selected ? "" : " is-active"}" type="button" data-note-choice="" aria-pressed="${!selected}">Kaikki</button>
          ${NOTE_NAMES.map((note) => `
            <button class="note-choice${note === selected ? " is-active" : ""}" type="button" data-note-choice="${note}" aria-pressed="${note === selected}">${note}</button>
          `).join("")}
        </div>
      </div>
      <div class="learning-group strip-span-6${selected ? "" : " is-disabled"}">
        <span class="learning-label">Sävel eri oktaaveissa</span>
        <div class="learning-token-row">
          ${selected
            ? positionList.map((position) => `<span class="info-token${matchingPosition(position, anchor) ? " is-active" : ""}">${formatPosition(position, state.stringCount)}</span>`).join("")
            : `<span class="info-token">Valitse sävel</span>`}
        </div>
      </div>
      <div class="learning-group strip-span-6${selected ? "" : " is-disabled"}">
        <span class="learning-label">Lähimmät vastineet</span>
        <div class="learning-token-row">
          ${selected
            ? (nearby.length ? nearby : positionList.slice(0, 6)).map((position) => `<span class="info-token">${formatPosition(position, state.stringCount)}</span>`).join("")
            : `<span class="info-token">Valitse sävel</span>`}
        </div>
      </div>
    `;
    return;
  }

  if (state.mode === "Custom") {
    const mapped = customIntervalMap();
    const relationships = getCustomRelationships(state.customPositions);
    const scaleMatches = customScaleMatches();
    const chordMatches = customChordMatches();
    els.legend.innerHTML = `
      <div class="learning-copy strip-span-2">
        <span class="learning-kicker">Oma</span>
        <strong>${mapped.length ? mapped.length + words(mapped.length === 1 ? " valittu paikka" : " valittua paikkaa", mapped.length === 1 ? " position selected" : " positions selected") : "Valitse säveliä otelaudalta"}</strong>
        <p>${mapped.length
          ? "Ensimmäinen sävel on intervallien vertailukohta. Ehdotuksissa painottuvat helpot otteet ja vapaat kielet."
          : "Valitse kaksi tai kolme yhdessä soivaa säveltä ja katso, mihin sointuihin tai asteikoihin ne sopivat."}</p>
      </div>
      <div class="learning-group strip-span-3">
        <span class="learning-label">Valitut sävelet</span>
        <div class="learning-token-row">
          ${mapped.length
            ? mapped.map((position, index) => `<span class="info-token${index === 0 ? " is-active" : ""}">${position.note} · ${position.interval.label} · ${t(formatPosition(position, state.stringCount))}</span>`).join("")
            : `<span class="info-token">Valitse otelaudalta</span>`}
          ${mapped.length ? `<button class="info-token chord-reset" type="button" data-clear-custom>Tyhjennä</button>` : ""}
        </div>
      </div>
      <div class="learning-group strip-span-3">
        <span class="learning-label">Sävelvälit</span>
        <div class="learning-marker-row custom-relationship-list">
          ${relationships.length
            ? relationships.map((relationship) => `<span class="learning-marker">${markerForInterval(relationship.interval, relationship.label, "legend-marker")}<strong>${relationship.from.note} → ${relationship.to.note}</strong>${capitalize(t(INTERVAL_NAMES[relationship.interval.semitone] || relationship.name))}</span>`).join("")
            : `<span class="info-token">${mapped.length ? "Valitse toinen sävel" : "Valitse ensin säveliä"}</span>`}
        </div>
      </div>
      <div class="learning-group strip-span-2">
        <span class="learning-label">Mahdolliset asteikot</span>
        <div class="learning-token-row">
          ${scaleMatches.length
            ? scaleMatches.map((match) => `<span class="info-token progression-token custom-match-token"><strong>${scaleName(match.root,match.scaleName)}</strong>${match.missing.length ? `<span>Puuttuu ${match.missing.join("/")}</span>` : ""}</span>`).join("")
            : `<span class="info-token custom-empty-token">${mapped.length ? "Kaikkia säveliä sisältävää asteikkoa ei löytynyt" : "Valitse ensin säveliä"}</span>`}
        </div>
      </div>
      <div class="learning-group strip-span-2">
        <span class="learning-label">Mahdolliset soinnut</span>
        <div class="learning-token-row">
          ${chordMatches.length
            ? chordMatches.map((match) => `<span class="info-token progression-token custom-match-token"><strong>${chordName(match, match.quality === "power" ? "power" : "triad")}</strong><span>${match.notes.join("/")}</span></span>`).join("")
            : `<span class="info-token custom-empty-token">${mapped.length ? "Ei vastaavaa kolmi- tai kvinttisointua" : "Valitse ensin säveliä"}</span>`}
        </div>
      </div>
    `;
    return;
  }

  if (state.mode === "Intervals") {
    const groups = [
      { title: "Perusta", values: [0, 5, 7], text: "Perusääni, kvartti ja kvintti. Kokeile näistä kvinttisointuja." },
      { title: "Liike", values: [2, 9], text: "Suuri sekunti ja seksti tuovat avaruutta melodiaan." },
      { title: "Jännite", values: [1, 6, 11], text: "Pieni sekunti, tritonus ja suuri septimi lisäävät jännitettä." },
      { title: "Väri", values: [3, 4, 8, 10], text: "Terssi erottaa duurin mollista. Kokeile myös pientä sekstiä ja septimiä." }
    ];

    els.legend.innerHTML = `
      <div class="learning-copy strip-span-2">
        <span class="learning-kicker">Intervallit</span>
        <strong>Perusääni · ${state.root}</strong>
        <p>Intervallit kertovat sävelen etäisyyden perusäänestä.</p>
      </div>
      ${groups.map((group) => `
        <div class="learning-group interval-group strip-span-2">
          <span class="learning-label">${group.title}</span>
          <p>${group.text}</p>
          <div class="learning-marker-row">
            ${group.values.map((semitone) => {
              const interval = intervalFor(semitone);
              return `<span class="learning-marker">${markerForInterval(interval, interval.label, "legend-marker")}${capitalize(t(INTERVAL_NAMES[interval.semitone]))}</span>`;
            }).join("")}
          </div>
        </div>
      `).join("")}
    `;
    return;
  }

  if (state.mode === "Scale") {
    const scale = selectedScaleSorted();
    const steps = scaleStepPattern();
    const definition = scaleDefinition();
    els.legend.innerHTML = `
      <div class="learning-copy strip-span-2">
        <span class="learning-kicker">Asteikko</span>
        <strong>${scaleName()}</strong>
        <p>${t(definition.summary)} ${t(definition.movement)}</p>
      </div>
      <div class="learning-group strip-span-3">
        <span class="learning-label">Askelrakenne</span>
        <div class="learning-token-row step-pattern${steps.length > 7 ? " is-long" : ""}">
          ${steps.map((step) => `<span class="info-token step-token step-${step.label.toLowerCase()}" title="${step.frets} ${step.frets === 1 ? "nauha" : "nauhaa"}"><strong>${step.label}</strong><span class="step-units" aria-hidden="true">${Array.from({ length: step.frets }, () => "<i></i>").join("")}</span></span>`).join("")}
        </div>
        <p>W on kaksi nauhaa, H yksi nauha ja A2 eli ylinouseva sekunti kolme nauhaa.</p>
      </div>
      <div class="learning-group strip-span-3">
        <span class="learning-label">Asteet</span>
        <div class="learning-marker-row degree-list">
          ${scale.map((semitone, index) => {
            const interval = intervalFor(semitone);
            const note = noteName(noteIndex(state.root) + semitone);
            return `<span class="learning-marker">${markerForInterval(interval, interval.label, "legend-marker")}<strong>${scaleDegreeLabel(semitone)}</strong>${note} · ${capitalize(t(INTERVAL_NAMES[interval.semitone]))}</span>`;
          }).join("")}
        </div>
      </div>
      <div class="learning-group strip-span-4">
        <span class="learning-label">Sointukiertoja</span>
        <div class="learning-token-row">
          ${definition.progressions.map((progression) => `<span class="info-token progression-token">${progression}</span>`).join("")}
        </div>
      </div>
    `;
    return;
  }

  const definition = scaleDefinition();
  const triads = scaleTriads();
  const selected = selectedChordFocus();
  const seven = selectedScaleSorted().length === 7;
  els.legend.innerHTML = `
    <div class="chord-map" aria-label="Soinnut">
      ${triads.map((chord,index) => `
        <button type="button" class="chord-token${index === state.selectedChordIndex ? " is-active" : ""}" data-chord-index="${index}" aria-pressed="${index === state.selectedChordIndex}">
          <span>${seven ? `<em>${chord.roman}</em> ` : ""}${chordName(chord)}</span>
          <small>${chordNotes(chord).join(" · ")}</small>
        </button>`).join("")}
      <button type="button" class="chord-token${selected ? "" : " is-active"}" data-clear-chord aria-pressed="${!selected}">
        <span>Koko asteikko</span>
        <small>${scaleName()}</small>
      </button>
    </div>`;
  $("#chord-guide").innerHTML = `
      <strong>${seven ? "Kokeile kiertoa" : "Kvintit ja oktaavit"}</strong>
      ${seven ? definition.progressions.join("　") : "Valitse seitsensävelinen asteikko nähdäksesi myös sen kolmisoinnut."}`;
  installChoices(els.legend.querySelector(".chord-map"));
}

function renderGenreProfile() {
  const profile = currentProfile();
  els.genreTitle.textContent = `${state.style} · ${profile.bpmRange} BPM`;
  els.genreSummary.textContent = t(profile.profile) + " " + t(profile.body);
  els.genreFacts.innerHTML = [
    ["Esikuvat", profile.touchstones],
    ["Asteikko", profile.scale],
    ["Ääniala", registerSummary(profileRegisterStrings())],
    ["Kokeile", profile.trick],
    ["Riffin rakenne", `${scaleName()} · ${t(stringMotionSummary(profile))} · ${profile.dyadChance ? words("ajoittain kaksoisääniä","occasional double stops") : words("yksiääninen","single notes")}. ${words("Riitasointisuus voi tuoda mukaan asteikon ulkopuolisia säveliä.","Dissonance can add notes outside the scale.")}`]
  ].map(([label, value]) => `
    <div>
      <dt>${escapeHtml(label)}</dt>
      <dd>${escapeHtml(value)}</dd>
    </div>
  `).join("");
}

function stringMotionSummary(profile) {
  const summaries = {
    "low-gravity": "paino alakielillä",
    "drag-low": "leveitä hyppyjä alakielillä",
    "high-compact": "pieniä siirtymiä yläkielillä",
    chug: "matala komppi ja hyppyjä",
    "wide-build": "laaja ääniala"
  };
  return summaries[profile.stringMotion] || "tyylin mukainen liike";
}

function renderInsights() {
  const profile = currentProfile();
  // Describe the phrase in front of the player. A style's suggested
  // intervals (e.g. Doom's flat second) need not exist in a custom scale.
  const attacks = state.riff.filter(step => !step.rest);
  const used = [...new Set(attacks.flatMap(stepNotes).map(note => note.interval))];
  const outside = used.filter(semitone => !selectedScale().includes(semitone));
  const names = degrees => degrees.map(n => noteName(noteIndex(state.root) + n)).join(" · ");
  els.explanationTitle.textContent = names(used) || words("Ei soitettavia säveliä", "No playable notes");
  const detail = [
    words(attacks.length + " iskua", attacks.length + " attacks"),
    "PM " + attacks.filter(step => step.palmMuted).length,
    words("kaksi ääntä ", "double stops ") + attacks.filter(step => step.notes?.length > 1).length
  ].join(" · ");
  const warning = outside.length ? t("Asteikon ulkopuolella") + " · " + names(outside)
    : !used.includes(0) ? words("Perusääni puuttuu. Kokeile laajempaa äänialaa.", "No root in this riff. Try a wider register.") : "";
  els.explanationBody.textContent = detail + (warning ? ". " + warning : "");

  const scaleNotes = selectedScaleSorted();
  els.activeNotes.innerHTML = scaleNotes.map((semitone) => {
    const interval = intervalFor(semitone);
    const name = noteName(noteIndex(state.root) + semitone);
    return `
      <div class="active-token">
        ${markerForInterval(interval, interval.label, "active-marker")}
        <span>${name}</span>
      </div>
    `;
  }).join("");

  els.targetList.innerHTML = profile.targets.map((target) => `<li>${phosphorIcon("check")}<span>${target}</span></li>`).join("");
}

function resetPhrase() {
  edits.length = 0;
  cursor = anchor = 0;
  els.generatedTab.scrollLeft = 0;
}

function rememberEdit(kind) {
  edits.push({kind, steps:state.riff, palmMute:state.palmMute});
  if (edits.length > 12) edits.shift();
}

function applyEdit(steps) {
  state.riff = steps;
  els.palmSlider.value = state.palmMute;
  els.palmValue.textContent = state.palmMute + "%";
  renderRiff();
}

function renderRiff() {
  if (previousSteps !== state.riff) {
    previousSteps = state.riff;
    events = riffEvents(state.riff);
  }
  $("#undo-riff").disabled = !edits.length;
  els.makeEasier.disabled = !state.riff.some((step,i) => !step.rest && (step.notes || (i % 4 && !step.accent)));
  els.makeUglier.disabled = edits.at(-1)?.kind === "grit" && state.palmMute === 100;
  renderInsights();
  if (state.view !== "riff-lab") return;
  chart.draw(events, state.tuning);
  chart.cursor(cursor, false);
  updatePan(els.generatedTab);
  renderRiffMeta();
}

function range() {
  return state.loop ? {start:Number(els.loopStart.value)-1, end:Number(els.loopEnd.value)}
    : {start:0, end:events.length};
}

function renderRiffMeta() {
  els.riffLabel.textContent = `${tuningLabel(state.tuning)} · ${scaleName()} · ${state.style} · ${state.tempo} BPM · ${barCount(state.riffBars)}`;
  syncLoopRange(false);
  const {start,end} = range();
  chart.loop(state.loop, start, end);
  $("#loop-bar").setAttribute("aria-pressed",String(state.loop));
  $("#loop-bar").textContent = state.loop ? "Lopeta kierto" : "Kierrä tahtia";
  els.riffNote.textContent = state.loop
    ? words("Kierto · askeleet ", "Loop · steps ") + (start+1) + "–" + end
    : matchMedia("(pointer:coarse), (max-width:550px)").matches
      ? words("Napauta askelta ja kuuntele.", "Tap a step to hear it.")
      : words("Kuuntele askel klikkaamalla. Vaihto + klikkaus rajaa kierron.", "Click a step to hear it. Shift-click to loop a range.");
}

function renderPracticeState() {
  els.metronomeToggle.setAttribute("aria-pressed", String(state.metronomeOn));
  els.metronomeToggle.classList.toggle("is-on", state.metronomeOn);
  els.metronomeToggle.textContent = state.metronomeOn ? "Metronomi päällä" : "Metronomi pois";
  els.loopToggle.classList.toggle("is-on", state.loop);
  els.loopToggle.setAttribute("aria-pressed", state.loop ? "true" : "false");
  els.loopToggle.textContent = state.loop ? "Kierto päällä" : "Kierto pois";
  els.playRiff.classList.toggle("is-playing", state.riffPlaying);
  els.playRiff.setAttribute("aria-pressed", String(state.riffPlaying));
  const icon = els.playRiff.querySelector("[data-icon]");
  icon.dataset.icon = state.riffPlaying ? "pause" : "play";
  icon.innerHTML = phosphorIcon(icon.dataset.icon);
  els.playRiff.lastChild.textContent = state.riffPlaying ? "Tauko" : "Soita riffi";
  els.instrumentSelect.value = state.instrument;
}

function renderSaved() {
  $("#saved-count").textContent = state.saved.length;
  $("#jump-saved").disabled = !state.saved.length;
  els.clearSavedRiffs.disabled = !state.saved.length;
  if (!state.saved.length) {
    els.savedList.innerHTML = `<p class="empty-state">Tallentamasi riffit näkyvät tässä tällä selaimella.</p>`;
    return;
  }

  els.savedList.innerHTML = state.saved.map((riff, index) => `
    <div class="saved-item">
      <button type="button" class="saved-item-main" data-load-riff="${index}">
        <span>${escapeHtml(riff.style)} · ${escapeHtml(riff.root)}</span>
        <small>${escapeHtml(savedRiffMeta(riff))}</small>
      </button>
      <button class="icon-button mini-icon-button" type="button" data-delete-riff="${index}" aria-label="Poista riffi" title="Poista riffi">
        ${phosphorIcon("trash-simple")}
      </button>
    </div>
  `).join("");
}

function savedRiffMeta(riff) {
  const bars = riff.bars || Math.max(1, Math.round((riff.steps || []).length / 16));
  const scale = riff.scale || STYLE_PROFILES[riff.style]?.scale || "scale unknown";
  const savedAt = riff.savedAt ? ` · ${new Date(riff.savedAt).toLocaleDateString(words("fi-FI", "en-GB"))}` : "";
  const voice = [...els.instrumentSelect.options].find(option => option.value === riff.instrument);
  return `${tuningLabel(riff.tuning)} · ${t(scale)} · ${t(voice?.textContent || "Särökitara")} · ${riff.tempo} BPM · ${barCount(bars)} · ${t(riff.register || "Style default")}${savedAt}`;
}

function generateRiff() {
  return buildRiff({
    profile: currentProfile(),
    registerStrings: currentRegisterStrings(),
    difficulty: state.difficulty,
    dissonance: state.dissonance,
    riffBars: state.riffBars,
    drone: state.drone,
    palmMute: state.palmMute,
    scale: selectedScale(),
    scaleSorted: selectedScaleSorted(),
    tuning: state.tuning,
    midi: state.midi,
    root: state.root
  });
}

function translateTab() {
  const source = TUNINGS[els.sourceTuningSelect.value]?.notes || TUNINGS.Standard.notes;
  const target = state.tuning;
  const input = els.tabInput.value;
  $("#input-tuning").textContent = tuningLabel(source);
  $("#output-tuning").textContent = tuningLabel(target);
  els.tabInput.setCustomValidity("");
  const result = translateAsciiTab({ input, source, target, targetMidi: state.midi });

  els.tabInput.style.setProperty("--tab-lines", source.length);
  els.tabOutput.style.setProperty("--tab-lines", target.length);
  els.tabInput.setAttribute("aria-invalid", String(result.empty));
  els.copyTranslatedTab.disabled = result.empty;
  if (result.empty) {
    els.tabOutput.value = "";
    updatePan(els.tabOutput);
    els.translatorNote.textContent = `Liitä tabi, jossa kielet on erotettu pystyviivalla, esimerkiksi E|--0--3--|.`;
    return;
  }

  els.tabOutput.value = result.output;
  updatePan(els.tabOutput);
  els.translatorNote.textContent = `${tuningLabel(source)} → ${tuningLabel(target)} · ` + words(
    `Muunnettu ${result.translated} ${result.translated === 1 ? "sävel" : "säveltä"}. ${result.missed ? `Ilman paikkaa jäi ${result.missed}.` : "Tarkista sormitus soittamalla."}`,
    `${result.translated} ${result.translated === 1 ? "note" : "notes"} converted. ${result.missed ? `Out of range · ${result.missed}.` : "Play through to check the fingering."}`
  );
}

function saveCurrentRiff() {
  const savedRiff = {
    style: state.style,
    root: state.root,
    scale: state.scale,
    tuning: [...state.tuning],
    midi: [...state.midi],
    instrument: state.instrument,
    difficulty: state.difficulty,
    drone: state.drone,
    dissonance: state.dissonance,
    palmMute: state.palmMute,
    tempo: state.tempo,
    register: state.register,
    bars: state.riffBars,
    steps: state.riff,
    savedAt: new Date().toISOString()
  };
  const signature = savedRiffSignature(savedRiff);
  const isNew = !state.saved.some(riff => savedRiffSignature(riff) === signature);
  if (isNew && state.saved.length >= SAVED_RIFF_LIMIT) {
    window.alert(t("Riffilista on täynnä. Poista yksi riffi ennen uuden tallentamista."));
    return;
  }
  state.saved = [
    savedRiff,
    ...state.saved.filter((riff) => savedRiffSignature(riff) !== signature)
  ].slice(0, SAVED_RIFF_LIMIT);
  persistSavedRiffs();
  renderSaved();
  flashButton(els.saveRiff);
}

function deleteSavedRiff(index) {
  if (!Number.isInteger(index) || !state.saved[index]) return;
  if (!window.confirm(t("Poistetaanko tallennettu riffi?"))) return;
  state.saved = state.saved.filter((_, riffIndex) => riffIndex !== index);
  persistSavedRiffs();
  renderSaved();
}

function clearSavedRiffs() {
  if (!state.saved.length) return;
  const confirmed = window.confirm(t("Poistetaanko kaikki tallennetut riffit?"));
  if (!confirmed) return;
  state.saved = [];
  persistSavedRiffs();
  renderSaved();
}

function persistSavedRiffs() {
  try {
    writeSavedRiffs(state.saved, localStorage);
  } catch (error) {
    window.alert(t("Selain ei tallentanut muutosta. Se on käytettävissä vain tässä ikkunassa."));
    console.warn("Could not persist saved riffs", error);
  }
}

function loadSaved() {
  try {
    return loadSavedRiffs(localStorage).slice(0, SAVED_RIFF_LIMIT);
  } catch (error) {
    console.warn("Could not load saved riffs", error);
    return [];
  }
}

function loadTheme() {
  try {
    const theme = localStorage.getItem(STORAGE_KEYS.theme);
    return THEME_OPTIONS.includes(theme) ? theme : "dark";
  } catch {
    return "dark";
  }
}

function persistTheme() {
  try {

    localStorage.setItem(STORAGE_KEYS.theme, state.theme);
  } catch (error) {
    console.warn("Could not persist theme", error);
  }
}

function effectiveTheme() {
  if (state.theme === "light" || state.theme === "dark") return state.theme;
  return systemThemeQuery.matches ? "light" : "dark";
}

function applyTheme() {
  document.documentElement.dataset.theme = effectiveTheme();
  document.documentElement.dataset.themePreference = state.theme;
}

function bindSystemTheme() {
  systemThemeQuery.addEventListener("change", () => {
    if (state.theme !== "system") return;
    applyTheme();
    renderAll();
  });
}

async function copyGeneratedTab() {
  await copyText(asciiTab(state.riff, state.tuning), els.copyTab);
}

async function copyTranslatedTab() {
  await copyText(els.tabOutput.value, els.copyTranslatedTab);
}

async function copyText(text, button) {
  try {
    await navigator.clipboard.writeText(text);
    flashButton(button);
  } catch {
    const range = document.createRange();
    const scratch = document.createElement("pre");
    scratch.textContent = text;
    scratch.style.position = "fixed";
    scratch.style.left = "-9999px";
    document.body.appendChild(scratch);
    range.selectNodeContents(scratch);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    document.execCommand("copy");
    selection.removeAllRanges();
    scratch.remove();
    flashButton(button);
  }
}

function flashButton(button) {
  button.classList.add("copied");
  window.setTimeout(() => button.classList.remove("copied"), 900);
}

function ensureAudio() {
  if (!audioContext) {
    audioContext = new AudioContext();
    riffBus = audioContext.createGain();
    riffBus.gain.value = Number(els.volumeSlider.value) / 100;
    riffBus.connect(audioContext.destination);
  }
  if (audioContext.state === "suspended") audioContext.resume();
  return audioContext;
}

function playTone(frequency, time, duration, volume, muted, voice, event = {}) {
  const handle = sound(ensureAudio(), frequency, time, duration, volume, muted, voice, event);
  activeVoices.add(handle);
  handle.ended.then(() => activeVoices.delete(handle));
}

function startMetronome() {
  const context = ensureAudio();
  stopMetronome();
  // During riff playback the same audio clock drives both the click and notes.
  if (state.riffPlaying) return;
  let next = context.currentTime + .02, step = 0;
  function tick() {
    if (next < context.currentTime) next = context.currentTime + .005;
    while (next < context.currentTime + .09) {
      clickAt(next, step++);
      next += 15 / state.tempo;
    }
  }
  tick();
  metronomeTimer = window.setInterval(tick, 25);
}

function stopMetronome() {
  window.clearInterval(metronomeTimer);
  metronomeTimer = null;
}

function restartMetronomeIfNeeded() {
  if (state.metronomeOn && !state.riffPlaying) startMetronome();
}

function clickAt(time, step) {
  const meter = meterDefinition(state.meter);
  const unit = 4 * meter.beatMultiplier;
  if (step % unit) return;
  const beat = step / unit % meter.beats + 1;
  const context = ensureAudio();
  const osc = context.createOscillator(), gain = context.createGain();
  osc.frequency.value = beat === 1 ? 1180 : meter.secondaryAccents.includes(beat) ? 980 : 840;
  gain.gain.setValueAtTime(0, time);
  gain.gain.linearRampToValueAtTime(beat === 1 ? .14 : .088, time + .002);
  gain.gain.exponentialRampToValueAtTime(.0001, time + .05);
  osc.connect(gain).connect(riffBus);
  const handle = {stop:() => osc.stop()};
  activeVoices.add(handle);
  osc.onended = () => activeVoices.delete(handle);
  osc.start(time);
  osc.stop(time + .055);
}

function setLoop(start, end) {
  els.loopStart.value = start+1;
  els.loopEnd.value = end;
  state.loop = true;
  renderPracticeState();
  renderRiffMeta();
  seekStep(start, false, false);
}

function seekStep(index, extend, audition = true) {
  if (extend) {
    const origin = anchor;
    setLoop(Math.min(origin, index), Math.max(origin,index)+1);
    anchor = origin;
    return;
  }
  const resume = state.riffPlaying;
  stopRiffPlayback(resume);
  if (index < range().start || index >= range().end) {
    state.loop = false;
    renderPracticeState();
    renderRiffMeta();
  }
  anchor = cursor = index;
  chart.cursor(index,true);
  if (resume) playRiff();
  else if (audition) strike(index, ensureAudio().currentTime + .015, range().end, true);
}

function strike(index, time, end, entrance) {
  // A loop may start halfway through a sustained chord. Sound just its remainder.
  let origin = index;
  if (entrance) while (origin > 0 && events[origin].held) origin--;
  const event = events[origin];
  if (!event || event.rest || origin + event.durationSteps <= index) return;
  const notes = event.notes.filter(note => Number.isFinite(state.midi[note.string]));
  const duration = Math.min(end-index, origin+event.durationSteps-index) * (15/state.tempo);
  const count = state.instrument === "click" ? 1 : notes.length;
  notes.slice(0,count).forEach(({string,fret},i) => {
    const delay = i * .005;
    playTone(midiToFrequency(state.midi[string]+fret), time+delay, duration-delay,
      1 / Math.sqrt(count), event.palmMuted, state.instrument,
      {...event, stringCount:state.stringCount, output:riffBus});
  });
}

// Keep only a short lookahead so instrument, tempo and articulation changes
// are audible on the next unscheduled attack. The cursor follows audio time.
function playRiff() {
  if (state.riffPlaying) {
    stopRiffPlayback();
    return;
  }
  if (!events.length) return;
  stopRiffPlayback(true);
  stopMetronome();
  const context = ensureAudio();
  const {start,end} = range();
  let next = context.currentTime + .035, index = cursor, clickStep = cursor, entrance = true;
  const marks = [];
  state.riffPlaying = true;
  renderPracticeState();
  chart.cursor(cursor,true);
  function tick() {
    const now = context.currentTime;
    if (next < now && index < end) next = now + .005;
    while (index < end && next < now + .09) {
      marks.push({index,time:next});
      strike(index, next, end, entrance);
      // Preserve e.g. a 7/8 click across the 4/4 phrase boundary.
      if (state.metronomeOn) clickAt(next, clickStep);
      clickStep++;
      next += 15/state.tempo;
      index++;
      entrance = index === end && state.loop;
      if (entrance) index = start;
    }
    while (marks.length && marks[0].time <= now) {
      cursor = marks.shift().index;
      chart.cursor(cursor, true);
    }
    if (index === end && now >= next) {
      stopRiffPlayback();
      cursor = anchor = start;
      chart.cursor(cursor,true);
      return;
    }
    riffPlaybackTimer = window.setTimeout(tick, 20);
  }
  tick();
}

function stopRiffPlayback(restarting = false) {
  window.clearTimeout(riffPlaybackTimer);
  riffPlaybackTimer = null;
  activeVoices.forEach(voice => voice.stop());
  activeVoices.clear();
  if (!state.riffPlaying) return;
  state.riffPlaying = false;
  if (!restarting) state.metronomeOn = false;
  renderPracticeState();
}

function setPlaybackTempo(value) {
  if (state.tempo === value) return;
  state.tempo = value;
  const select = els.tempoSelect;
  select.querySelector("[data-entered]")?.remove();
  if (![...select.options].some(option => Number(option.value) === value)) {
    const option = new Option(value + " BPM", value);
    option.dataset.entered = "";
    select.add(option, [...select.options].find(item => Number(item.value) > value) || null);
  }
  select.value = String(value);
  renderRiffMeta();
  renderInsights();
  restartMetronomeIfNeeded();
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

// The neck and tabs retain their full width. Controls live outside the playing
// surface so that no note or selection is covered, including in left-handed mode.
const panControls = new WeakMap();
function updatePan(strip) {
  const panel = panControls.get(strip);
  if (!panel || !strip.clientWidth) return;
  const {prev, next, slider, bar} = panel;
  const limit = strip.scrollWidth - strip.clientWidth;
  if (slider) {
    bar.hidden = limit < 2;
    slider.style.setProperty("--visible", Math.round(100 * strip.clientWidth / strip.scrollWidth) + "%");
    slider.value = Math.round(strip.scrollLeft * 100 / Math.max(1, limit));
  }
  prev.disabled = strip.scrollLeft < 1;
  next.disabled = strip.scrollLeft >= limit - 1;
}

function installPan(strip, choices = false) {
  const bar = document.createElement("div");
  bar.className = choices ? "choice-strip" : "pan-tools";
  const arrow = (direction, label) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pan-arrow";
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-controls", strip.id);
    button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>';
    button.addEventListener("click", () => {
      strip.scrollBy({left: direction * Math.floor(strip.clientWidth * .72),
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
    });
    return button;
  };
  const prev = arrow(-1, "Vieritä vasemmalle");
  const next = arrow(1, "Vieritä oikealle");
  let slider;
  if (choices) {
    strip.before(bar);
    bar.append(prev, strip, next);
  } else {
    slider = document.createElement("input");
    slider.type = "range";
    slider.setAttribute("aria-label", "Vaakasijainti");
    slider.setAttribute("aria-controls", strip.id);
    slider.addEventListener("input", () => {
      strip.scrollLeft = Number(slider.value) / 100 * (strip.scrollWidth - strip.clientWidth);
    });
    bar.hidden = true;
    bar.append(prev, slider, next);
    (strip.closest(".tab-box") || strip).after(bar);
  }
  panControls.set(strip, {prev, next, slider, bar});
  strip.addEventListener("scroll", () => updatePan(strip), {passive:true});
  updatePan(strip);
}

function installChoices(strip) {
  if (!strip) return;
  strip.id = strip.classList.contains("chord-map") ? "chord-strip" : "shape-strip";
  strip.dataset.pan = "";
  installPan(strip, true);
  revealChoice(strip);
  // Localization runs after insertion and can change the width of each choice.
  requestAnimationFrame(() => { if (strip.isConnected) revealChoice(strip); });
}

function fitChoices(strip) {
  const {bar} = panControls.get(strip);
  // Check intrinsic content width against the full row before allocating arrows.
  const needed = strip.scrollWidth > bar.clientWidth + 1;
  bar.classList.toggle("has-overflow", needed);
  updatePan(strip);
}

const panResize = new ResizeObserver(entries => {
  for (const {target} of entries) updatePan(target);
});
for (const strip of document.querySelectorAll("[data-pan]")) {
  installPan(strip);
  panResize.observe(strip);
}
els.tabInput.addEventListener("input", () => {
  els.tabInput.removeAttribute("aria-invalid");
  els.tabInput.setCustomValidity("");
  updatePan(els.tabInput);
});

// In one column choose the destination before pressing Convert.
const stackedTabs = matchMedia("(max-width:760px)");
function placeConvertButton() {
  const anchor = stackedTabs.matches ? $("#target-tuning-tools") : els.tabInput.closest(".tab-column").querySelector(".pan-tools");
  anchor.after(els.translateTab);
}
stackedTabs.addEventListener("change", placeConvertButton);
placeConvertButton();

validateScaleDefinitions();
applyVisualConfig();
applyTheme();
populateControls();
bindEvents();
bindSystemTheme();
generateAndRender();

function reportRoute() {
  sendStudio({type:"studio-route", route:{view:state.view, mode:state.mode}});
}

function sendStudio(message) {
  if (window.parent !== window) window.parent.postMessage(message, location.origin);
}

function pauseStudio() {
  stopRiffPlayback();
  stopMetronome();
  state.metronomeOn = false;
  renderPracticeState();
}

$("#clear-practice").addEventListener("click", () => {
  state.practiceNotes = [];
  renderFretboard();
  renderLegend();
});

window.addEventListener("message", event => {
  if (window.parent === window || event.source !== window.parent || event.origin !== location.origin) return;
  const {type, notes} = event.data || {};
  if (type === "studio-hide" || type === "studio-pause") return pauseStudio();
  if (type === "studio-history") {
    const {view, mode} = event.data.route || {};
    if (![...els.viewTabs].some(button => button.dataset.view === view)
      || ![...els.modeTabs.children].some(button => button.dataset.mode === mode)) return;
    if (view !== state.view) pauseStudio();
    const changedView = view !== state.view;
    state.view = view;
    state.mode = mode;
    prepareChords();
    renderAll();
    if (changedView) window.scrollTo(0, 0);
    return;
  }
  if (type === "studio-open-tuning") {
    if (state.view !== "translator" && $(".tuning-summary").offsetWidth) {
      $(".tuning-summary").setAttribute("aria-expanded", "true");
    }
    els.tuningSelect.scrollIntoView({block:"center"});
    els.tuningSelect.focus({preventScroll:true});
    try { els.tuningSelect.showPicker?.(); } catch { /* Focus works without transient activation. */ }
    return;
  }
  if (!Array.isArray(notes) || !notes.every(n => Number.isInteger(n) && n >= 0 && n <= 127)) return;
  if (type === "studio-tuning") {
    if (notes.length < 4 || notes.length > 8 || notes.join() === state.midi.join()) return;
    // Keep an unfinished tuning editable until its owner accepts or changes it.
    if (els.customTuning.value !== tuningLabel(state.tuning)) return;
    const preset = Object.keys(TUNINGS).find(key => baseMidiForTuning(TUNINGS[key].notes).join() === notes.join());
    setTuning(preset || "Custom", notes.map(noteName), notes);
    generateAndRender();
  } else if (type === "studio-notes" && notes.length <= 32) {
    pauseStudio();
    state.practiceNotes = [...new Set(notes)];
    $(".tuning-summary").setAttribute("aria-expanded", "false");
    state.nextTime = Number.isFinite(event.data.nextTime) ? Math.max(0, Math.round(event.data.nextTime * 100) / 100) : null;
    const changed = state.view !== "fretboard" || state.mode !== "Notes";
    state.view = "fretboard";
    state.mode = "Notes";
    state.selectedNote = null;
    state.selectedPosition = null;
    renderAll();
    if (changed) reportRoute();
    window.scrollTo(0, 0);
  }
});

new ResizeObserver(() => {
  revealFrets();
  revealChoice(els.activeTool.querySelector(".voicing-list"));
  revealChoice(els.legend.querySelector(".chord-map"));
}).observe(els.fretboard.parentElement);

window.addEventListener("rs-language", () => {
  renderAll();
  if (els.customTuning.validity.customError) {
    els.customTuning.setCustomValidity(t("Anna 4–8 säveltä paksusta ohueen, esimerkiksi CGCGCE tai E A D G."));
  }
});

sendStudio({type: "studio-ready", workspace: "fretboard"});
