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

  const logHeaders = [
    'Week', 'Date', 'Day', 'Pair', 'Exercise', 'Set Type', 'Rep Range', 'Target Load',
    'Actual Load', 'Reps', 'Volume (Load x Reps)', 'e1RM (Epley)', 'Beat Logbook?',
  ];
  const dayMs = 86400000;
  const blockDays = 12 * 7;

  function validSet(load, reps) {
    return Number.isFinite(load) && load >= 0 && Number.isSafeInteger(reps) && reps > 0;
  }

  function computeEpleyE1RM(load, reps) {
    if (!validSet(load, reps)) return null;
    const estimate = load * (1 + reps / 30);
    return Number.isFinite(estimate) ? estimate : null;
  }

  function computeSetVolume(load, reps) {
    if (!validSet(load, reps)) return null;
    const volume = load * reps;
    return Number.isFinite(volume) ? volume : null;
  }

  function validLogbook(book) {
    if (book?.version !== 1 || !Array.isArray(book.entries)) return false;
    const ids = new Set();
    for (const entry of book.entries) {
      if (!entry || typeof entry.id !== 'string' || !entry.id || ids.has(entry.id)
        || typeof entry.exercise !== 'string' || !entry.exercise.trim()
        || typeof entry.day !== 'string' || typeof entry.pair !== 'string'
        || !Object.hasOwn(styles, entry.style) || !Object.hasOwn(increments, entry.unit)
        || !validSet(entry.load, entry.reps) || entry.load > 1000000 || entry.reps > 86400
        || !(entry.targetLoad === null || (Number.isFinite(entry.targetLoad) && entry.targetLoad >= 0))
        || typeof entry.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date)
        || !Number.isFinite(Date.parse(entry.date))
        || new Date(entry.date).toISOString().slice(0, 10) !== entry.date) return false;
      ids.add(entry.id);
    }
    return true;
  }

  const exerciseKey = (name) => name.trim().toLowerCase();
  const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

  function setScore({ load, reps, style }) {
    if (style === 'stretch') return load;
    return load === 0 ? reps : computeEpleyE1RM(load, reps);
  }

  function summarizeExerciseHistory(entries, { exercise, style, unit, date, load }) {
    const matching = entries.filter((entry) => exerciseKey(entry.exercise) === exerciseKey(exercise)
      && entry.style === style && entry.unit === unit).sort(byDate);
    const throughDate = matching.filter((entry) => entry.date <= date);
    const reference = throughDate.at(-1) ?? matching.at(-1);
    const bodyweight = (load ?? reference?.load) === 0;
    const sessions = new Map();

    for (const entry of matching) {
      if (style !== 'stretch' && (entry.load === 0) !== bodyweight) continue;
      const score = setScore(entry);
      const session = sessions.get(entry.date);
      if (!session) {
        sessions.set(entry.date, { date: entry.date, best: entry, score, topLoad: entry.load, longestHold: entry.reps });
        continue;
      }
      if (score > session.score || (score === session.score && entry.reps >= session.best.reps)) {
        session.best = entry;
        session.score = score;
      }
      session.topLoad = Math.max(session.topLoad, entry.load);
      session.longestHold = Math.max(session.longestHold, entry.reps);
    }

    const series = [...sessions.values()];
    const prior = series.findLast((session) => session.date < date) ?? sessions.get(date);
    const last = prior?.best ?? null;
    let target = last ? nextTarget(last) : null;
    if (target?.rule === 'rep-ceiling' && target.load <= last.load) {
      target = { load: last.load, reps: last.reps + 1, rule: 'build-reps' };
    }
    return { last, target, series, bodyweight };
  }

  function logbookPeriods(entries, unit) {
    if (!entries.length) return [];
    let earliest = entries[0].date;
    for (let i = 1; i < entries.length; i += 1) {
      if (entries[i].date < earliest) earliest = entries[i].date;
    }
    const origin = Date.parse(earliest);
    const starts = new Set();
    for (const entry of entries) {
      if (entry.unit !== unit) continue;
      const block = Math.floor((Date.parse(entry.date) - origin) / (blockDays * dayMs));
      starts.add(origin + block * blockDays * dayMs);
    }
    return [...starts].sort((a, b) => a - b).map((start) => new Date(start).toISOString().split('T')[0]);
  }

  function exportLogbookCsv(entries, unit = entries.at(-1)?.unit, start = logbookPeriods(entries, unit).at(-1)) {
    const startTime = Date.parse(start);
    const rows = [logHeaders];
    const progress = new Map();
    const sets = entries.filter((entry) => entry.unit === unit && entry.date >= start
      && Date.parse(entry.date) < startTime + blockDays * dayMs).sort(byDate);
    const spreadsheetNumber = (value) => Number(value.toPrecision(15));

    for (const entry of sets) {
      const { date, day, pair, exercise, style, load, reps, targetLoad } = entry;
      const week = Math.floor((Date.parse(date) - startTime) / (7 * dayMs)) + 1;
      const [min, max] = styles[style].range;
      const stretch = style === 'stretch';
      let beat = '';

      if (!stretch) {
        const key = JSON.stringify([exerciseKey(exercise), style, load === 0]);
        const score = setScore(entry);
        let session = progress.get(key);
        if (session?.date !== date) {
          session = { date, previous: session?.best, best: score };
          progress.set(key, session);
        }
        beat = session.previous === undefined ? 'Baseline' : score > session.previous ? 'Yes' : 'No';
        session.best = Math.max(score, session.best);
      }

      rows.push([
        week, date, day, pair, exercise, styles[style].label, `${min}-${max}`, targetLoad ?? '', load, reps,
        stretch ? '' : spreadsheetNumber(computeSetVolume(load, reps)),
        stretch ? '' : spreadsheetNumber(computeEpleyE1RM(load, reps)), beat,
      ]);
    }

    return rows.map((row) => row.map((value) => csvCell(String(value))).join(',')).join('\r\n') + '\r\n';
  }

  return { styles, parseRange, nextTarget, feederRamp, sampleRoutine, validRoutine, exercisePositions, exportRoutine,
    validLogbook, computeEpleyE1RM, computeSetVolume, summarizeExerciseHistory, exportLogbookCsv, logbookPeriods };
})();

if (typeof module !== 'undefined') module.exports = SetLedgerEngine;
