"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {create} = require("../../studio/tuner-pitch.js");

function tone(rate, hz, {harmonics=[1], decay=0, noise=0, drive=0, offset=0}={}) {
  let seed = 7943;
  const buffer = new Float32Array(16384);
  for (let i = 0; i < buffer.length; i++) {
    const t = (i - buffer.length) / rate;
    const phase = 2 * Math.PI * hz * t;
    let value = 0;
    for (let h = 0; h < harmonics.length; h++) {
      value += harmonics[h] * Math.sin((h + 1) * phase + h * .3 + .5);
    }
    value *= Math.exp(-t * decay);
    seed = seed * 48271 % 2147483647;
    const signal = drive ? Math.tanh(drive * value) : value;
    buffer[i] = offset + .25 * (signal + noise * (seed / 2147483647 - .5));
  }
  return buffer;
}

function check(result, hz, tolerance) {
  assert(result, `missing pitch at ${hz} Hz`);
  assert(result.rms > 0 && result.confidence >= .72 && result.confidence <= 1);
  const cents = 1200 * Math.log2(result.hz / hz);
  assert(Math.abs(cents) < tolerance, `${hz} Hz measured as ${result.hz} Hz (${cents} cents)`);
}

test("tracks fractional cent offsets across bass, Open C, standard guitar and C7", () => {
  for (const rate of [44100, 48000, 96000]) {
    const detect = create(rate);
    for (const midi of [17, 23, 28, 36, 41, 50, 59, 64, 69, 84, 96]) {
      for (const cents of [-12.7, 0, .35]) {
        const hz = 440 * 2 ** ((midi - 69 + cents / 100) / 12);
        check(detect(tone(rate, hz, {offset:.07})), hz, .05);
      }
    }
  }
});

test("covers custom pitch extremes with non-standard concert pitch", () => {
  for (const rate of [44100, 48000]) {
    const detect = create(rate);
    for (const hz of [415 * 2 ** ((17 - 69) / 12), 466 * 2 ** ((110 - 69) / 12)]) {
      check(detect(tone(rate, hz)), hz, .1);
    }
  }
});

test("resolves decaying harmonics even if the fundamental is missing", () => {
  for (const rate of [44100, 48000]) {
    const detect = create(rate);
    for (const hz of [30.8677, 41.2, 65.406, 82.4, 110.1, 329.63, 1174.66, 2093.01]) {
      check(detect(tone(rate, hz, {
        harmonics:[0, 1, .6, .05, .08], decay:4, noise:.05
      })), hz, 1);
      check(detect(tone(rate, hz, {
        harmonics:[1, .55, .3, .2, .1, .05], drive:4, decay:2, noise:.02
      })), hz, 1);
    }
  }
});

test("a string target can disambiguate a weak fundamental without forcing a wrong note", () => {
  const detect = create(48000);
  check(detect(tone(48000, 65.73, {harmonics:[.085, 1]}), 65.41), 65.73, .1);
  check(detect(tone(48000, 130.82), 65.41), 130.82, .1);
  check(detect(tone(48000, 98), 65.41), 98, .1);
});

test("does not hold the last pitch through silence, DC, unpitched noise or missing audio", () => {
  const detect = create(44100);
  const samples = tone(44100, 440);
  check(detect(samples), 440, .1);
  samples.fill(0, -6000);
  assert.equal(detect(samples), null);
  assert.equal(detect(samples.fill(.12)), null);
  assert.equal(detect(tone(44100, 0, {harmonics:[], noise:.4})), null);
  assert.equal(detect(new Float32Array(64)), null);
});
