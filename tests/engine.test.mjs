import assert from 'node:assert/strict';
import test from 'node:test';
import engine from '../engine.js';

const { parseRange, nextTarget, feederRamp, sampleRoutine, validRoutine,
  exercisePositions, exportRoutine } = engine;

const target = (style, reps, overrides = {}) => nextTarget({
  style, load: 100, unit: 'lb', reps, ...overrides,
});

test('parses ordered positive rep ranges and rejects incomplete or invalid input', () => {
  assert.deepEqual(parseRange(' 8 - 12 '), [8, 12]);
  assert.deepEqual(parseRange('11–15'), [11, 15]);
  assert.deepEqual(parseRange('8-8'), [8, 8]);
  for (const range of ['', '8', '8-', '12-8', '0-8', '8.5-12', '8-12-15']) {
    assert.equal(parseRange(range), null, range);
  }
});

test('Straight sets add one rep below the ceiling and reset at or above it', () => {
  assert.deepEqual(target('straight', 6), { load: 100, reps: 7, rule: 'build-reps' });
  assert.deepEqual(target('straight', 11), { load: 100, reps: 12, rule: 'build-reps' });
  for (const reps of [12, 14]) {
    assert.deepEqual(target('straight', reps), { load: 110, reps: 8, rule: 'rep-ceiling' });
  }
  assert.deepEqual(target('straight', 6, { range: [4, 6] }), { load: 110, reps: 4, rule: 'rep-ceiling' });
});

test('Rest-Pause uses 11-15 total reps by default', () => {
  assert.deepEqual(target('rest-pause', 14), { load: 100, reps: 15, rule: 'build-reps' });
  assert.deepEqual(target('rest-pause', 15), { load: 110, reps: 11, rule: 'rep-ceiling' });
  assert.deepEqual(target('rest-pause', 20, { range: [15, 20] }), { load: 110, reps: 15, rule: 'rep-ceiling' });
});

test('Muscle Round uses a fixed 24-rep target at the load increase', () => {
  assert.deepEqual(target('muscle-round', 23), { load: 100, reps: 24, rule: 'build-reps' });
  assert.deepEqual(target('muscle-round', 24, { range: [8, 12] }), { load: 110, reps: 24, rule: 'rep-ceiling' });
});

test('Myo-Rep Match progresses the opening set in its editable range', () => {
  assert.deepEqual(target('myo-match', 14), { load: 100, reps: 15, rule: 'build-reps' });
  assert.deepEqual(target('myo-match', 15), { load: 110, reps: 10, rule: 'rep-ceiling' });
  assert.deepEqual(target('myo-match', 20, { range: [15, 20] }), { load: 110, reps: 15, rule: 'rep-ceiling' });
});

test('DC Stretch follows the 60 and 90 second boundaries in both units', () => {
  for (const reps of [0, 59]) {
    assert.deepEqual(target('stretch', reps), { load: 100, reps: 60, rule: 'stretch-short' });
  }
  for (const reps of [60, 89]) {
    assert.deepEqual(target('stretch', reps), { load: 100, reps: 90, rule: 'stretch-long' });
  }
  for (const reps of [90, 100]) {
    assert.deepEqual(target('stretch', reps), { load: 105, reps: 60, rule: 'stretch-load' });
  }
  assert.deepEqual(target('stretch', 90, { unit: 'kg', load: 32 }), { load: 34.5, reps: 60, rule: 'stretch-load' });
});

test('load increases round to the nearest plate increment with ties up', () => {
  for (const [load, unit, rounded] of [
    [50, 'lb', 55], [75, 'lb', 85], [105, 'lb', 115], [0, 'lb', 0],
    [42.5, 'kg', 47.5], [12.5, 'kg', 15], [22.5, 'kg', 25],
  ]) {
    assert.equal(target('straight', 12, { load, unit }).load, rounded);
  }
});

test('invalid calculation inputs produce no target', () => {
  for (const overrides of [
    { load: -1 }, { load: NaN }, { load: Infinity }, { load: '100' }, { load: Number.MAX_VALUE },
    { reps: -1 }, { reps: 9.5 }, { reps: Infinity }, { unit: 'stone' }, { style: '__proto__' },
    { range: [12, 8] }, { range: [0, 12] },
  ]) {
    assert.equal(target('straight', 12, overrides), null);
  }
});

test('feeder sets are 50% × 6, 70% × 3, and 85% × 1 rounded per unit', () => {
  assert.deepEqual(feederRamp(110, 'lb'), [
    { percent: 50, reps: 6, load: 55 },
    { percent: 70, reps: 3, load: 75 },
    { percent: 85, reps: 1, load: 95 },
  ]);
  assert.deepEqual(feederRamp(47.5, 'kg'), [
    { percent: 50, reps: 6, load: 25 },
    { percent: 70, reps: 3, load: 32.5 },
    { percent: 85, reps: 1, load: 40 },
  ]);
  assert.deepEqual(feederRamp(75, 'lb').map((set) => set.load), [40, 55, 65]);
  assert.deepEqual(feederRamp(162.5, 'kg').map((set) => set.load), [82.5, 115, 137.5]);
  assert.deepEqual(feederRamp(0, 'kg').map((set) => set.load), [0, 0, 0]);
});

test('routine data validates and positions follow adjacent pairing', () => {
  const routine = sampleRoutine();
  assert.equal(validRoutine(routine), true);
  assert.equal(validRoutine({ ...routine, version: 2 }), false);
  assert.equal(validRoutine({ version: 1, blocks: [null] }), false);
  const { exercises } = routine.blocks[0];
  assert.deepEqual(exercisePositions(exercises), ['A1', 'A2', 'A3']);
  exercises[2].paired = false;
  exercises.push({ name: 'Calf Raise', style: 'straight', paired: true });
  assert.deepEqual(exercisePositions(exercises), ['A1', 'A2', 'B1', 'B2']);
  assert.equal(exercisePositions(Array.from({ length: 27 }, () => ({ paired: false })))[26], 'AA1');
  exercises[0].paired = true;
  assert.equal(validRoutine(routine), false);
  assert.equal(sampleRoutine().blocks[0].exercises[0].paired, false);
});

test('Markdown and CSV export both blocks in order, and JSON round-trips', () => {
  const routine = sampleRoutine();
  assert.equal(exportRoutine(routine, 'markdown'), [
    '# Fortitude Zig-Zag', '', '## Anterior',
    '- **A1** Leg Press · Straight',
    '- **A2** Incline Dumbbell Press · Rest-Pause',
    '- **A3** Cable Lateral Raise · Muscle Round 6x4', '', '## Posterior',
    '- **A1** Seated Leg Curl · Straight',
    '- **A2** Chest-Supported Row · Rest-Pause',
    '- **A3** Cable Pullover · Muscle Round 6x4', '',
  ].join('\n'));
  assert.equal(exportRoutine(routine, 'csv'), [
    'Block,Position,Exercise,Style',
    'Anterior,A1,Leg Press,Straight',
    'Anterior,A2,Incline Dumbbell Press,Rest-Pause',
    'Anterior,A3,Cable Lateral Raise,Muscle Round 6x4',
    'Posterior,A1,Seated Leg Curl,Straight',
    'Posterior,A2,Chest-Supported Row,Rest-Pause',
    'Posterior,A3,Cable Pullover,Muscle Round 6x4', '',
  ].join('\r\n'));
  assert.deepEqual(JSON.parse(exportRoutine(routine, 'json')), routine);
  assert.throws(() => exportRoutine(routine, 'xml'), RangeError);
});

test('routine export quotes CSV data and escapes Markdown formatting', () => {
  const routine = sampleRoutine();
  const { exercises } = routine.blocks[0];
  exercises[0].name = 'Pull, "slow"\n[extra]';
  exercises[1].name = '=1+2';
  exercises[2].name = '*Squeeze*';
  const csv = exportRoutine(routine, 'csv');
  assert.ok(csv.includes('Anterior,A1,"Pull, ""slow""\n[extra]",Straight\r\n'));
  assert.ok(csv.includes("Anterior,A2,'=1+2,Rest-Pause\r\n"));
  const markdown = exportRoutine(routine, 'markdown');
  assert.ok(markdown.includes('- **A1** Pull, "slow" \\[extra\\] · Straight'));
  assert.ok(markdown.includes('- **A3** \\*Squeeze\\* · Muscle Round 6x4'));
  assert.deepEqual(JSON.parse(exportRoutine(routine, 'json')), routine);
});
