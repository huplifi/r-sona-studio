const assert = require('node:assert/strict');
const test = require('node:test');
const model = import('../../studio/tuner-model.js');

test('common open tunings and alternate instrument registers', async () => {
  const {presets, parseStrings, validStrings} = await model;
  assert.deepEqual(presets.get('Csus4(add9)'),[36,41,48,55,60,62]);
  assert.deepEqual(parseStrings('CFCGCD'),presets.get('Csus4(add9)'));
  assert.deepEqual(presets.get('Open F/C'), [36,41,48,53,57,60]);
  assert.deepEqual(parseStrings('eadgbe'),presets.get('Standard'));
  assert.deepEqual(parseStrings('CFCFAC'),presets.get('Open F/C'));
  assert.deepEqual(parseStrings('C G C G C E'),presets.get('Open C'));
  assert.deepEqual(parseStrings('F♯1 B1 E2 A2 D3 G3 B3 E4'),presets.get('Standard 8'));
  assert.deepEqual(parseStrings('Eb2 Ab2 Db3 Gb3 Bb3 Eb4'),presets.get('E♭ Standard'));
  assert.deepEqual(parseStrings('G4 C4 E4 A4'),presets.get('Ukulele'));
  assert.deepEqual(parseStrings('C2 C3 C2 C3'),[36,48,36,48]);
  for(const pitches of presets.values()) assert(validStrings(pitches));
  for(const invalid of ['','G2,C2,X','C4-5','D9','A B','D2 G B E','A4 '.repeat(13)])
    assert.equal(parseStrings(invalid),null);
});
test('chromatic, automatic string and locked targets at non-default calibration', async () => {
  const {presets, frequency, targetFor} = await model;
  const notes = presets.get('Open C');
  const hz = frequency(48,432)*2**(-7.2/1200);
  const automatic = targetFor(hz,432,notes,null);
  assert.equal(automatic.index,2);
  assert.equal(automatic.target,48);
  assert(Math.abs(automatic.cents + 7.2) < 1e-8);
  assert(Math.abs(targetFor(hz,432,notes,0).cents - 1192.8) < 1e-8);
  assert.equal(targetFor(432,432,[],null).target,69);
});
