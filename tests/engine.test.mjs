import assert from 'node:assert/strict';
import test from 'node:test';
import engine from '../engine.js';

const { parseRange, nextTarget, feederRamp, sampleRoutine, validRoutine,
  exercisePositions, exportRoutine, validLogbook, computeEpleyE1RM, computeSetVolume,
  summarizeExerciseHistory, exportLogbookCsv, logbookPeriods } = engine;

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

function loggedSet(id, overrides = {}) {
  return { id: String(id), exercise: 'Leg Press', date: '2026-01-05', day: 'Anterior', pair: 'A1',
    style: 'straight', unit: 'lb', load: 190, reps: 11, targetLoad: null, ...overrides };
}

function history(entries, overrides = {}) {
  return summarizeExerciseHistory(entries, {
    exercise: 'Leg Press', style: 'straight', unit: 'lb', date: '2026-01-19', ...overrides,
  });
}

test('Epley e1RM follows the workbook formula and accepts decimal and zero loads', () => {
  assert.ok(Math.abs(computeEpleyE1RM(190, 11) - 259.666666666667) < 1e-10);
  assert.ok(Math.abs(computeEpleyE1RM(42.5, 12) - 59.5) < 1e-10);
  assert.equal(computeEpleyE1RM(0, 12), 0);
});

test('set volume multiplies load by completed reps, including bodyweight', () => {
  assert.equal(computeSetVolume(190, 11), 2090);
  assert.equal(computeSetVolume(42.5, 11), 467.5);
  assert.equal(computeSetVolume(0, 11), 0);
});

test('work metrics reject invalid inputs and arithmetic overflow', () => {
  for (const [load, reps] of [[-1, 8], [Infinity, 1], ['190', 11], [100, 0], [100, 1.5], [Number.MAX_VALUE, 30]]) {
    assert.equal(computeEpleyE1RM(load, reps), null);
    assert.equal(computeSetVolume(load, reps), null);
  }
});

test('history has no reference or chart when the selected lift is new', () => {
  assert.deepEqual(history([loggedSet(1)], { exercise: 'Hack Squat' }), {
    last: null, target: null, series: [], bodyweight: false,
  });
});

test('the prior session uses its strongest set even when a weaker set was logged last', () => {
  const best = loggedSet(1);
  const weaker = loggedSet(2, { reps: 8 });
  const oldRecord = loggedSet(3, { load: 225, date: '2025-12-29' });
  const current = loggedSet(4, { load: 200, date: '2026-01-19' });
  const summary = history([weaker, current, oldRecord, best], { exercise: ' LEG press ' });
  assert.equal(summary.last, best);
  assert.deepEqual(summary.target, { load: 190, reps: 12, rule: 'build-reps' });
  assert.deepEqual(summary.series.map(({ best: set }) => set.id), ['3', '1', '4']);
});

test('same-day history supplies a first-session target and future sets do not affect it', () => {
  const current = loggedSet(1);
  const future = loggedSet(2, { load: 225, date: '2026-01-10' });
  const summary = history([current, future], { date: current.date });
  assert.equal(summary.last, current);
  assert.equal(summary.target.reps, 12);
  assert.equal(history([future], { date: current.date }).target, null);
});

test('history separates set styles and units before computing targets and points', () => {
  const metric = loggedSet(1, { load: 90, unit: 'kg', reps: 12 });
  const otherStyle = loggedSet(2, { style: 'rest-pause', load: 95, unit: 'kg' });
  const summary = history([metric, otherStyle, loggedSet(3)], { unit: 'kg' });
  assert.deepEqual(summary.target, { load: 100, reps: 8, rule: 'rep-ceiling' });
  assert.deepEqual(summary.series.map(({ topLoad }) => topLoad), [90]);
});

test('daily points track the best e1RM and the highest load independently', () => {
  const heavy = loggedSet(1, { load: 200, reps: 6 });
  const peak = loggedSet(2);
  const progress = loggedSet(3, { load: 200, reps: 11, date: '2026-01-12' });
  const entries = [progress, heavy, peak];
  const summary = history(entries);
  assert.equal(summary.series[0].best, peak);
  assert.equal(summary.series[0].topLoad, 200);
  assert.equal(summary.series[0].score, computeEpleyE1RM(190, 11));
  assert.ok(Math.abs(summary.series[1].score - summary.series[0].score - 13.6666666666667) < 1e-10);
  assert.deepEqual(entries.map(({ id }) => id), ['3', '1', '2']);
});

test('unweighted history advances reps through the ceiling and ignores loaded sets', () => {
  const unloaded = loggedSet(2, { load: 0, reps: 14 });
  const summary = history([unloaded, loggedSet(3)], { load: 0 });
  assert.equal(summary.bodyweight, true);
  assert.equal(summary.series[0].score, 14);
  assert.deepEqual(summary.target, { load: 0, reps: 15, rule: 'build-reps' });
});

test('stretch history tracks holds and follows the DC progression rule', () => {
  const shortHold = loggedSet(1, { load: 35, reps: 60, style: 'stretch' });
  const longHold = loggedSet(2, { load: 35, reps: 90, style: 'stretch' });
  const summary = history([longHold, shortHold, loggedSet(3)], { style: 'stretch' });
  assert.equal(summary.last, longHold);
  assert.equal(summary.series[0].longestHold, 90);
  assert.deepEqual(summary.target, { load: 40, reps: 60, rule: 'stretch-load' });
});

test('backup validates all rows, calendar dates, and unique identifiers', () => {
  const book = (entries) => ({ version: 1, entries });
  assert.equal(validLogbook(book([loggedSet(1)])), true);
  assert.equal(validLogbook(book([loggedSet(1, { date: '2028-02-29', targetLoad: 0 })])), true);
  assert.equal(validLogbook({ version: 2, entries: [] }), false);
  assert.equal(validLogbook(book([loggedSet(1), loggedSet(1)])), false);
  for (const overrides of [{ date: '2026-02-29' }, { style: '__proto__' }, { unit: 'stone' },
    { reps: 0 }, { reps: 86401 }, { load: 1000001 }, { exercise: '  ' }, { targetLoad: -1 }]) {
    assert.equal(validLogbook(book([loggedSet(1, overrides)])), false);
  }
});

test('CSV headers match the companion workbook and all 13 cells use its field order', () => {
  const csv = exportLogbookCsv([loggedSet(1, { style: 'muscle-round', load: 60, reps: 24, targetLoad: 55 })]);
  assert.equal(csv, [
    'Week,Date,Day,Pair,Exercise,Set Type,Rep Range,Target Load,Actual Load,Reps,Volume (Load x Reps),e1RM (Epley),Beat Logbook?',
    '1,2026-01-05,Anterior,A1,Leg Press,Muscle Round 6x4,24-24,55,60,24,1440,108,Baseline', '',
  ].join('\r\n'));
  assert.equal(exportLogbookCsv([]), csv.split('\r\n')[0] + '\r\n');
});

test('CSV compares against the best prior-date set of the same style and load category', () => {
  const sets = [
    loggedSet(1, { reps: 12 }),
    loggedSet(2, { reps: 8 }),
    loggedSet(3, { date: '2026-01-06', reps: 11, exercise: 'LEG PRESS' }),
    loggedSet(4, { date: '2026-01-06', reps: 13 }),
    loggedSet(5, { date: '2026-01-06', reps: 12 }),
    loggedSet(6, { date: '2026-01-06', style: 'rest-pause', reps: 15 }),
    loggedSet(7, { date: '2026-01-06', load: 0, reps: 14 }),
    loggedSet(8, { date: '2026-01-12', reps: 12 }),
    loggedSet(9, { date: '2026-01-12', load: 0, reps: 15 }),
  ];
  const statuses = exportLogbookCsv(sets).trimEnd().split('\r\n').slice(1).map((row) => row.split(',').at(-1));
  assert.deepEqual(statuses, ['Baseline', 'Baseline', 'No', 'Yes', 'No', 'Baseline', 'Baseline', 'No', 'Yes']);
});

test('CSV stretch rows keep the hold in Reps and leave work metrics blank', () => {
  const csv = exportLogbookCsv([loggedSet(1, { style: 'stretch', load: 35, reps: 90 })]);
  assert.equal(csv.split('\r\n')[1], '1,2026-01-05,Anterior,A1,Leg Press,DC Stretch,60-90,,35,90,,,');
});

test('CSV preserves literal exercise names and protects formula-like text cells', () => {
  const csv = exportLogbookCsv([loggedSet(1, { exercise: 'Press, "pause"', day: '=1+2', pair: '' })]);
  assert.ok(csv.includes(`,'=1+2,,"Press, ""pause""",Straight,`));
});

test('CSV exports one unit and one rolling 12-week block with sorted dates', () => {
  const entries = [
    loggedSet(3, { date: '2026-03-30' }),
    loggedSet(4, { date: '2026-01-05', load: 90, unit: 'kg' }),
    loggedSet(2, { date: '2026-03-29' }),
    loggedSet(1, { date: '2026-01-06' }),
  ];
  assert.deepEqual(logbookPeriods(entries, 'lb'), ['2026-01-05', '2026-03-30']);
  const rows = exportLogbookCsv(entries, 'lb', '2026-01-05').split('\r\n');
  assert.ok(rows[1].startsWith('1,2026-01-06,'));
  assert.ok(rows[2].startsWith('12,2026-03-29,'));
  assert.equal(rows.length, 4);
  assert.ok(exportLogbookCsv(entries, 'lb').includes('1,2026-03-30,'));
  assert.ok(exportLogbookCsv(entries, 'lb').includes(',Baseline\r\n'));
  assert.ok(exportLogbookCsv(entries, 'kg').includes(',90,11,990,123,Baseline'));
});
