import { MIDI_TARGETS_BY_STRING_COUNT } from "./domain/tunings.js";
import { mod, noteIndex } from "./domain/theory.js";

export const METER_GROUPS = {
  "5/4": [3, 2],
  "5/8": [3, 2],
  "6/8": [3, 3],
  "7/8": [3, 2, 2],
  "9/8": [3, 3, 3],
  "11/8": [3, 3, 3, 2],
  "12/8": [3, 3, 3, 3]
};

export function meterDefinition(value = "4/4") {
  const [beatsRaw, unitRaw] = String(value || "4/4").split("/").map(Number);
  const beats = Number.isFinite(beatsRaw) && beatsRaw > 0 ? beatsRaw : 4;
  const unit = Number.isFinite(unitRaw) && unitRaw > 0 ? unitRaw : 4;
  const groups = METER_GROUPS[String(value)] || [beats];
  let cursor = 1;
  const secondaryAccents = groups.slice(0, -1).map((group) => {
    cursor += group;
    return cursor;
  });
  return {
    beats,
    unit,
    beatMultiplier: unit === 8 ? 0.5 : 1,
    secondaryAccents
  };
}

export function baseMidiForTuning(tuning) {
  const targets = MIDI_TARGETS_BY_STRING_COUNT[tuning.length] || midiTargetsForCount(tuning.length);
  return tuning.map((note, index) => nearestMidiForNote(note, targets[index]));
}

export function midiTargetsForCount(count) {
  const highTarget = 64;
  return Array.from({ length: count }, (_, index) => highTarget - (count - 1 - index) * 5);
}

export function nearestMidiForNote(note, target) {
  const pc = noteIndex(note);
  let best = pc;
  let bestDistance = Infinity;
  for (let midi = 20; midi <= 76; midi += 1) {
    if (mod(midi, 12) !== pc) continue;
    const distance = Math.abs(midi - target);
    if (distance < bestDistance) {
      best = midi;
      bestDistance = distance;
    }
  }
  return best;
}

export function midiToFrequency(midi) {
  return 440 * 2 ** ((midi - 69) / 12);
}

// A displaced string, observed at two points near the bridge. Recirculating
// that first cycle through a lossy delay lets the overtones die before the
// fundamental. Fractional delay keeps the pitch independent of the sample rate.
function pluckedString(context, hz, duration, bass, muted, event) {
  const rate = context.sampleRate;
  const period = rate / hz;
  const buffer = context.createBuffer(1, Math.ceil(rate * duration), rate);
  const samples = buffer.getChannelData(0);
  // Alternate pick positions on successive subdivisions, repeatably on loop.
  const up = (event.step || 0) % 2;
  const pick = (bass ? 0.22 : 0.125) + up * 0.024 - (event.accent ? 0.018 : 0);
  const pickup = bass ? 0.21 : 0.069;
  const shape = x => x < pick ? x / pick : (1 - x) / (1 - pick);
  // Short wavelengths travel a little faster on a stiff string. A dispersive
  // all-pass filter adds this shimmer without detuning the fundamental.
  const stiffness = Math.min(rate / 9700, period * 0.029);
  const damping = (muted || bass ? 0.45 : 0.26) * Math.min(1, (310 / hz) ** 2);
  const delay = period - damping / (1 - damping);
  const integer = Math.floor(delay - stiffness);
  const halfAngle = Math.PI / period;
  const fractional = Math.tan(halfAngle * (delay - integer)) / Math.tan(halfAngle);
  const a = (1 - fractional) / (1 + fractional);
  const sustain = Math.exp(-1 / (hz * (muted ? 0.089 : bass ? 0.72 : 0.92)));
  let seed = 937 + up * 431;
  let previous = 0;
  let filterMemory = 0;
  let scrape = 0;
  for (let i = 0; i < samples.length; i++) {
    if (i < period) {
      const phase = i / period;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      scrape = 0.64 * scrape + (seed / 4294967296 - 0.5) * (bass ? 0.09 : 0.13);
      samples[i] = shape(phase) - shape((phase + pickup) % 1) + scrape;
    } else {
      const delayed = samples[i - integer];
      const dispersed = a * delayed + filterMemory;
      filterMemory = delayed - a * dispersed;
      samples[i] = sustain * (dispersed + damping * (previous - dispersed));
    }
    previous = samples[i];
  }
  return buffer;
}

function saturation(amount) {
  return Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(amount * (i / 512 - 1)));
}

const voices = {
  guitar: { gain: 0.125, drive: saturation(7.5), high: 106, low: 4450 },
  fuzz: { gain: 0.092, drive: saturation(23), high: 77, low: 3570 },
  clean: { gain: 0.49, high: 42, low: 4700 },
  bass: { gain: 0.21, drive: saturation(2.3), high: 24, low: 1650 },
  synth: { gain: 0.19, type: "triangle", low: 2400 },
  click: { gain: 0.18, type: "sine" }
};

function filter(input, type, hz, gain = 0) {
  const node = input.context.createBiquadFilter();
  node.type = type;
  node.frequency.value = hz;
  node.gain.value = gain;
  return input.connect(node);
}

function instrumentOutput(source, voice, muted) {
  let signal = voice.high ? filter(source, "highpass", voice.high) : source;
  if (voice === voices.fuzz || voice === voices.guitar) {
    signal = filter(signal, "highshelf", 530, voice === voices.fuzz ? 9 : 4);
  }
  if (voice.drive) {
    const shaper = source.context.createWaveShaper();
    shaper.curve = voice.drive;
    shaper.oversample = "2x";
    signal = signal.connect(shaper);
  }
  if (voice === voices.guitar || voice === voices.fuzz) {
    signal = filter(signal, "peaking", 115, muted ? 3 : 1);
    signal = filter(signal, "peaking", 820, voice === voices.fuzz ? -6 : -2);
    signal = filter(signal, "peaking", 2300, voice === voices.fuzz ? 5 : 3);
  }
  return voice.low ? filter(signal, "lowpass", voice.low * (muted ? 0.73 : 1)) : signal;
}

// One handle per string. A separate stop gate can fade mid-attack and silence
// future notes without mutating their already scheduled envelopes.
export function playTone(context, frequency, time, duration, volume, muted, voiceName = "guitar", event = {}) {
  const voice = voices[voiceName] || voices.guitar;
  const bass = voice === voices.bass;
  const click = voice === voices.click;
  // Four- and five-string tunings already use bass MIDI targets.
  const hz = bass && (event.stringCount ?? 6) > 5 ? frequency / 2 : frequency;
  const length = click ? 0.045 : muted ? Math.min(duration * 0.93, 0.235) : duration;
  const source = voice.type ? context.createOscillator() : context.createBufferSource();
  if (voice.type) {
    source.type = voice.type;
    source.frequency.value = click ? (event.accent ? 1590 : 1130) : hz;
  } else {
    source.buffer = pluckedString(context, hz, length, bass, muted, event);
    source.detune.setValueAtTime(event.accent ? 10 : 5, time);
    source.detune.setTargetAtTime(0, time, 0.024);
  }

  const envelope = context.createGain();
  const gate = context.createGain();
  const peak = volume * voice.gain * (event.accent ? 1.22 : 1);
  const attack = click ? 0.001 : voice.type ? 0.006 : 0.002;
  const release = click ? attack : length - Math.min(0.055, length * (muted ? 0.32 : 0.25));
  envelope.gain.setValueAtTime(0, time);
  envelope.gain.linearRampToValueAtTime(peak, time + attack);
  if (!click) envelope.gain.linearRampToValueAtTime(peak * (muted ? 0.64 : 0.78), time + release);
  envelope.gain.setTargetAtTime(0, time + release, (length - release) / 5);
  instrumentOutput(source, voice, muted).connect(envelope).connect(gate).connect(event.output || context.destination);
  const ended = new Promise(resolve => {
    source.onended = () => {
      gate.disconnect();
      resolve();
    };
  });
  source.start(time);
  source.stop(time + length);
  return {
    ended,
    stop() {
      const now = context.currentTime;
      if (now <= time) {
        source.stop(now);
        return;
      }
      gate.gain.setTargetAtTime(0, now, 0.0015);
      source.stop(Math.min(time + length, now + 0.009));
    }
  };
}
