// Run with node tests/riff-audio-browser.cjs and playwright-core + Chromium.
// OfflineAudioContext renders the real audio graph without speakers, a
// microphone, the amp, the Studio server or a network connection.
const test = require('node:test');
const assert = require('node:assert/strict');
const {join} = require('node:path');
const {chromium} = require('playwright-core');

test('Riff Lab instruments, tuning and cancellation', {timeout: 30000}, async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route('**/*', route => {
    const {origin, pathname} = new URL(route.request().url());
    if (origin !== 'http://riff.test') return route.abort();
    if (pathname === '/') return route.fulfill({contentType:'text/html', body:'<!doctype html>'});
    return route.fulfill({contentType:'text/javascript', path:join(__dirname, '../studio', pathname)});
  });
  await page.goto('http://riff.test/');
  for (const rate of [44100, 48000, 96000]) {
    const result = await page.evaluate(async rate => {
      const {playTone, midiToFrequency} = await import('/fretboard/src/audio.js');
      await import('/tuner-pitch.js');
      const detect = RSPitch.create(rate);
      const cases = [
        ['guitar', 36], ['guitar', 88], ['clean', 36], ['fuzz', 36],
        ['bass', 23, 5], ['bass', 28, 4], ['bass', 40, 6], ['synth', 69]
      ];
      const offset = cases.length;
      const ctx = new OfflineAudioContext(1, (offset + 5) * rate, rate);
      const handles = cases.map(([voice,midi,stringCount], i) =>
        playTone(ctx, midiToFrequency(midi), i, .8, 1, false, voice, {stringCount}));
      const output = ctx.createGain();
      output.gain.value = 0;
      output.connect(ctx.destination);
      // Check an accented Open C voicing at full slider volume.
      [36,43,48,55,60,64].forEach((midi, i) => handles.push(
        playTone(ctx, midiToFrequency(midi), offset + 1.1 + i * .005, .75, 1 / Math.sqrt(6), false, 'clean', {accent:true})
      ));
      handles.push(
        playTone(ctx, 110, offset, .8, 1, true, 'guitar'),
        playTone(ctx, 110, offset + 1, .8, 1, false, 'click'),
        playTone(ctx, 110, offset + 2, .8, 1, false, 'fuzz', {output}),
        playTone(ctx, 110, offset + 2, .8, 0, false, 'clean'),
        playTone(ctx, 110, offset + 3, .8, 1, false, 'guitar'),
        playTone(ctx, 110, offset + 4, .8, 1, false, 'synth')
      );
      const pause = ctx.suspend(offset + 3.2);
      const rendering = ctx.startRendering();
      await pause;
      handles.at(-2).stop(); // playing
      handles.at(-1).stop(); // scheduled
      await ctx.resume();
      const samples = (await rendering).getChannelData(0);
      await Promise.all(handles.map(h => h.ended));
      const slice = (a,b) => samples.subarray(Math.round(a * rate), Math.round(b * rate));
      const rms = (a,b) => Math.sqrt(slice(offset + a, offset + b).reduce((s,x) => s + x*x, 0) / ((b-a)*rate));
      const pitches = cases.map(([voice,midi,strings], i) => {
        const hz = midiToFrequency(voice === 'bass' && strings === 6 ? midi - 12 : midi);
        const pitch = detect(slice(i + .3, i + .55), hz);
        return {voice, midi, cents: pitch && 1200 * Math.log2(pitch.hz / hz)};
      });
      return {
        pitches, peak: samples.reduce((max,x) => Math.max(max, Math.abs(x)), 0),
        muted: rms(.03,.11), mutedTail: rms(.25,.8), click: rms(1,1.02), clickTail: rms(1.06,1.1),
        quiet: rms(2,3), active: rms(3.05,3.15), stopped: rms(3.22,5)
      };
    }, rate);
    for (const {voice,midi,cents} of result.pitches) {
      assert(cents !== null && Math.abs(cents) < 6, `${rate} Hz ${voice} MIDI ${midi}: ${cents} cents`);
    }
    assert(result.peak > .1 && result.peak < 1);
    assert(result.muted > .01 && result.mutedTail < .00001);
    assert(result.click > .01 && result.clickTail < .00001);
    assert.equal(result.quiet, 0);
    assert(result.active > .01 && result.stopped < .00001);
  }
});
