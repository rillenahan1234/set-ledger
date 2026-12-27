'use strict';

const SetLedgerEngine = (() => {
  const styles = {
    straight: { label: 'Straight', range: [8, 12] },
    'rest-pause': { label: 'Rest-Pause', range: [11, 15] },
    'muscle-round': { label: 'Muscle Round 6x4', range: [24, 24] },
    'myo-match': { label: 'Myo-Rep Match', range: [10, 15] },
    stretch: { label: 'DC Stretch', range: [60, 90] },
  };
  const increments = { lb: 5, kg: 2.5 };

  function parseRange(value) {
    const match = value.trim().match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (!match) return null;
    const range = match.slice(1).map(Number);
    return validRange(range) ? range : null;
  }

  function validRange(range) {
    return Array.isArray(range) && range.length === 2 && range.every(Number.isSafeInteger)
      && range[0] > 0 && range[0] <= range[1];
  }

  function roundLoad(load, unit) {
    const increment = increments[unit];
    return Math.round(load / increment) * increment;
  }

  function nextTarget({ style, load, unit, reps, range }) {
    if (!Object.hasOwn(styles, style) || !Object.hasOwn(increments, unit)) return null;
    if (!Number.isFinite(load) || load < 0 || !Number.isSafeInteger(reps) || reps < 0) return null;

    if (style === 'stretch') {
      if (reps >= 90) return { load: load + increments[unit], reps: 60, rule: 'stretch-load' };
      if (reps >= 60) return { load, reps: 90, rule: 'stretch-long' };
      return { load, reps: 60, rule: 'stretch-short' };
    }

    const limits = style === 'muscle-round' ? styles[style].range : range ?? styles[style].range;
    if (!validRange(limits)) return null;
    const [min, max] = limits;
    if (reps < max) return { load, reps: reps + 1, rule: 'build-reps' };

    const nextLoad = roundLoad(load * 1.1, unit);
    return Number.isFinite(nextLoad) ? { load: nextLoad, reps: min, rule: 'rep-ceiling' } : null;
  }

  function feederRamp(load, unit) {
    return [
      { percent: 50, reps: 6 },
      { percent: 70, reps: 3 },
      { percent: 85, reps: 1 },
    ].map((set) => ({ ...set, load: roundLoad(load * set.percent / 100, unit) }));
  }

  function sampleRoutine() {
    return {
      version: 1,
      blocks: [
        {
          name: 'Anterior',
          exercises: [
            { name: 'Leg Press', style: 'straight', paired: false },
            { name: 'Incline Dumbbell Press', style: 'rest-pause', paired: true },
            { name: 'Cable Lateral Raise', style: 'muscle-round', paired: true },
          ],
        },
        {
          name: 'Posterior',
          exercises: [
            { name: 'Seated Leg Curl', style: 'straight', paired: false },
            { name: 'Chest-Supported Row', style: 'rest-pause', paired: true },
            { name: 'Cable Pullover', style: 'muscle-round', paired: true },
          ],
        },
      ],
    };
  }

  function validRoutine(routine) {
    return routine?.version === 1 && Array.isArray(routine.blocks) && routine.blocks.length > 0
      && routine.blocks.every((block) => typeof block?.name === 'string' && Array.isArray(block.exercises)
        && block.exercises.every((exercise, index) => typeof exercise?.name === 'string'
          && Object.hasOwn(styles, exercise.style) && typeof exercise.paired === 'boolean'
          && (index > 0 || !exercise.paired)));
  }

  function groupLetter(index) {
    if (index < 26) return String.fromCharCode(65 + index);
    return groupLetter(Math.floor(index / 26) - 1) + String.fromCharCode(65 + index % 26);
  }

  function exercisePositions(exercises) {
    let group = -1;
    let position = 0;
    return exercises.map((exercise, index) => {
      if (index === 0 || !exercise.paired) {
        group += 1;
        position = 0;
      }
      position += 1;
      return `${groupLetter(group)}${position}`;
    });
  }

  function markdownText(value) {
    return value.replace(/[\r\n]+/g, ' ').replace(/[\\`*_{}\[\]<>~|]/g, '\\$&');
  }

  function csvCell(value) {
    const safe = /^\s*[=+@-]|^[\t\r\n]/u.test(value) ? `'${value}` : value;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  }

  function exportRoutine(routine, format) {
    if (format === 'json') return `${JSON.stringify(routine, null, 2)}\n`;

    const blocks = routine.blocks.map(({ name, exercises }) => {
      const positions = exercisePositions(exercises);
      const rows = exercises.map((exercise, index) => [
        positions[index], exercise.name, styles[exercise.style].label,
      ]);
      return { name, rows };
    });

    if (format === 'markdown') {
      const sections = blocks.map(({ name, rows }) => [
        `## ${markdownText(name)}`,
        ...rows.map(([position, exercise, style]) => `- **${position}** ${markdownText(exercise)} · ${style}`),
      ].join('\n'));
      return `# Fortitude Zig-Zag\n\n${sections.join('\n\n')}\n`;
    }

    if (format === 'csv') {
      const rows = blocks.flatMap(({ name, rows }) => rows.map((row) => [name, ...row]));
      return [['Block', 'Position', 'Exercise', 'Style'], ...rows]
        .map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
    }

    throw new RangeError(`Unknown export format: ${format}`);
  }

  return { styles, parseRange, nextTarget, feederRamp, sampleRoutine, validRoutine, exercisePositions, exportRoutine };
})();

if (typeof module !== 'undefined') module.exports = SetLedgerEngine;
