// Monophonic pitch from a recent window of PCM. No capture, playback or storage.
(() => {
  "use strict";
  const LOW = 20, HIGH = 5100;

  // A normalized correlation compares shape even as a plucked string decays.
  // Removing the two means separately keeps DC offsets out of the result.
  function correlation(samples, end, size) {
    const start = end - size;
    let sum = 0, power = 0;
    for (let i = start; i < end; i++) {
      const x = samples[i];
      sum += x;
      power += x * x;
    }
    const mean = sum / size;
    const variance = Math.max(0, power - mean * sum);
    return {
      rms: Math.sqrt(variance / size),
      at(lag) {
        let product = 0, total = 0, energy = 0;
        for (let i = start; i < end; i++) {
          const y = samples[i - lag];
          product += samples[i] * y;
          total += y;
          energy += y * y;
        }
        const norm = variance * (energy - total * total / size);
        return norm > 0 ? (product - mean * total) / Math.sqrt(norm) : 0;
      },
      peak(target, radius) {
        const nearest = Math.round(target);
        let center = nearest, maximum = 0;
        for (let lag = nearest - radius; lag <= nearest + radius; lag++) {
          const score = this.at(lag);
          if (score > maximum) {
            center = lag;
            maximum = score;
          }
        }
        const left = this.at(center - 1), right = this.at(center + 1);
        if (maximum < .72 || left > maximum || right > maximum) return null;
        const delta = peakOffset(left, maximum, right);
        return {lag: center + delta, strength: maximum + .25 * delta * (right - left)};
      }
    };
  }

  function peakOffset(left, center, right) {
    const curve = 2 * center - left - right;
    return curve > 0 ? (right - left) / (2 * curve) : 0;
  }

  function create(sampleRate) {
    if (!Number.isFinite(sampleRate) || sampleRate < 8000) throw RangeError("Invalid sample rate");
    // Search at roughly 16 kHz. Keep high-frequency peaks in the search
    // to avoid mistaking their multiples for lower notes inside our range.
    const stride = Math.max(1, Math.round(sampleRate / 16000));
    const rate = sampleRate / stride;
    const minLag = 2;
    const maxLag = Math.ceil(rate / LOW) + 1;
    const signal = new Float32Array(Math.ceil(rate * .075) + maxLag);
    const scores = new Float64Array(maxLag + 1);

    return function detect(samples, hintHz) {
      const end = samples.length;
      const count = Math.min(signal.length, Math.floor(end / stride) - 1);
      const limit = Math.min(maxLag, Math.floor(count / 2));
      if (limit <= minLag + 1) return null;
      let p = end - (count + 1) * stride, previous = 0;
      for (let i = -1; i < count; i++) {
        let sum = 0;
        for (let j = 0; j < stride; j++) sum += samples[p++];
        if (i >= 0) signal[i] = (sum + previous) / (2 * stride);
        previous = sum;
      }
      const coarse = correlation(signal, count, count - limit);
      if (!(coarse.rms > .0003)) return null;

      const size = Math.min((count - limit) * stride, end - Math.ceil(sampleRate * .053));
      if (size < 2) return null;
      const fine = correlation(samples, end, size);
      for (let lag = minLag - 1; lag <= limit; lag++) scores[lag] = coarse.at(lag);
      let best = 0, period = 0;
      for (let lag = minLag; lag < limit; lag++) {
        const a = scores[lag - 1], b = scores[lag], c = scores[lag + 1];
        if (b < .6 || b <= a || b < c) continue;
        const offset = peakOffset(a, b, c);
        let strength = b + .25 * offset * (c - a);
        let candidate = (lag + offset) * stride;
        // A short period between two reduced-rate sample positions can
        // otherwise score worse than a perfectly aligned octave below.
        if (lag < 36 && strength > .72 && best < .98) {
          const precise = fine.peak(candidate, stride);
          if (!precise) continue;
          candidate = precise.lag;
          strength = Math.max(strength, precise.strength);
        }
        // Prefer the first strong peak over its multiples. A target can
        // resolve a weak fundamental, but never invent a missing period.
        const hz = sampleRate / candidate;
        const nearHint = hintHz > 0 && Math.abs(hz / hintHz - 1) < .06;
        const margin = nearHint ? .004 : .035;
        if (strength >= .8 && strength > best + margin) {
          best = strength;
          period = candidate;
        }
      }
      if (!period) return null;

      // Fine search across whole cycles: a fractional-sample error is
      // divided across the cycles rather than applied to a single period.
      // At the high end, roundoff over a hundred cycles can slip into the
      // next correlation peak. Refine across eight cycles first.
      if (period < sampleRate * .0007) {
        const intermediate = fine.peak(period * 8, Math.floor(period / 4));
        if (intermediate) period = intermediate.lag / 8;
      }
      const cycles = Math.max(1, Math.round(sampleRate * .034 / period));
      const radius = Math.max(2, Math.min(stride * 3, Math.floor(period / 4)));
      const peak = fine.peak(period * cycles, radius);
      if (!peak) return null;
      const hz = sampleRate * cycles / peak.lag;
      if (!(hz >= LOW && hz <= HIGH)) return null;
      return {hz, rms: fine.rms, confidence: Math.min(1, best, peak.strength)};
    };
  }

  const api = Object.freeze({create});
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else globalThis.RSPitch = api;
})();
