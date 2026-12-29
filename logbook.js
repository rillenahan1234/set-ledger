'use strict';

function createLogbook(getRoutine, downloadFile) {
  const { styles, exercisePositions, validLogbook, summarizeExerciseHistory,
    exportLogbookCsv, logbookPeriods } = SetLedgerEngine;
  const storageKey = 'set-ledger.logbook.v1';
  const byId = (id) => document.getElementById(id);
  const panel = byId('logbook');
  const form = byId('log-set');
  const exerciseField = byId('log-exercise');
  const loadField = byId('log-load');
  const unitField = byId('log-unit');
  const repsField = byId('log-reps');
  const styleField = byId('log-style');
  const dateField = byId('log-date');
  const periodField = byId('log-period');
  const status = byId('log-status');
  const fileStatus = byId('log-file-status');
  const csvButton = byId('log-export');
  const backupButton = byId('log-backup');
  const fileField = byId('log-file');
  const list = byId('log-entries');
  const charts = byId('log-charts');
  const emptyBook = () => ({ version: 1, entries: [] });
  const nameKey = (name) => name.trim().toLowerCase();
  const ascending = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
  const change = new Intl.NumberFormat(undefined, { signDisplay: 'exceptZero', maximumFractionDigits: 1 });
  const svgNamespace = 'http://www.w3.org/2000/svg';
  let book = emptyBook();
  let selectedName = '';
  let dirty = true;

  function today() {
    const now = new Date();
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
      .map((part) => String(part).padStart(2, '0')).join('-');
  }

  function readBook(recover = false) {
    const saved = localStorage.getItem(storageKey);
    if (saved === null) return emptyBook();
    try {
      const parsed = JSON.parse(saved);
      if (validLogbook(parsed)) return parsed;
    } catch {
      // A valid backup can recover unreadable storage.
    }
    if (recover) return book;
    throw new Error('Unreadable log');
  }

  async function updateBook(update, recover = false) {
    function write() {
      const entries = update(readBook(recover).entries);
      const next = { version: 1, entries };
      localStorage.setItem(storageKey, JSON.stringify(next));
      book = next;
    }

    if (navigator.locks) await navigator.locks.request(storageKey, write);
    else write();
    if (panel.hidden) dirty = true;
    else refresh(true);
  }

  function routineSlots(name) {
    return getRoutine().blocks.flatMap((block) => {
      const positions = exercisePositions(block.exercises);
      return block.exercises.flatMap((exercise, index) => nameKey(exercise.name) === nameKey(name)
        ? [{ exercise, day: block.name, pair: positions[index] }] : []);
    });
  }

  function selectExercise(name, previous) {
    exerciseField.value = name;
    selectedName = nameKey(name);
    styleField.value = previous?.style ?? routineSlots(name)[0]?.exercise.style ?? 'straight';
    if (previous) unitField.value = previous.unit;
  }

  function latestExercise(name) {
    const target = nameKey(name);
    let latest;
    for (const entry of book.entries) {
      if (nameKey(entry.exercise) === target && (!latest || entry.date >= latest.date)) latest = entry;
    }
    return latest;
  }

  function setText(set, unit, style, more = false) {
    const suffix = style === 'stretch' ? ' sec' : more ? '+' : '';
    return `${number.format(set.load)} ${unit} × ${number.format(set.reps)}${suffix}`;
  }

  function currentSummary() {
    return summarizeExerciseHistory(book.entries, {
      exercise: exerciseField.value,
      style: styleField.value,
      unit: unitField.value,
      date: dateField.value || today(),
      load: Number.isFinite(loadField.valueAsNumber) ? loadField.valueAsNumber : undefined,
    });
  }

  function sparkline(label, points, unit) {
    const values = points.map(({ value }) => value);
    const dates = points.map(({ date }) => Date.parse(date));
    const period = dates.at(-1) - dates[0];
    const low = Math.min(...values);
    const spread = Math.max(...values) - low;
    const positions = values.map((value, index) => ({
      x: period ? 4 + 312 * (dates[index] - dates[0]) / period : 316,
      y: spread ? 42 - 36 * (value - low) / spread : 24,
    }));
    const row = document.createElement('div');
    const caption = document.createElement('div');
    const metric = document.createElement('span');
    const delta = document.createElement('span');
    const svg = document.createElementNS(svgNamespace, 'svg');
    const line = document.createElementNS(svgNamespace, 'polyline');
    const dot = document.createElementNS(svgNamespace, 'circle');
    const last = positions.at(-1);

    caption.className = 'log-chart-caption';
    metric.textContent = label;
    delta.className = 'log-mono';
    delta.textContent = points.length > 1
      ? `${change.format(values.at(-1) - values[0])} ${unit}`
      : `${number.format(values[0])} ${unit}`;
    caption.append(metric, delta);

    svg.setAttribute('viewBox', '0 0 320 48');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `${label}, ${points.length} training ${points.length === 1 ? 'day' : 'days'}. Latest ${number.format(values.at(-1))} ${unit}.`);
    line.setAttribute('points', positions.map(({ x, y }) => `${x},${y}`).join(' '));
    line.setAttribute('vector-effect', 'non-scaling-stroke');
    dot.setAttribute('cx', last.x);
    dot.setAttribute('cy', last.y);
    dot.setAttribute('r', '2');
    svg.append(line, dot);
    row.append(caption, svg);
    return row;
  }

  function renderProgress() {
    const unit = unitField.value;
    const style = styleField.value;
    const { last, target, series, bodyweight } = currentSummary();
    byId('log-reps-label').textContent = style === 'stretch' ? 'Hold (sec)' : 'Reps';
    const targetText = target ? `Target: ${setText(target, unit, style, target.rule === 'rep-ceiling')}`
      : 'No target yet';
    const lastText = last ? `Last: ${setText(last, unit, style)}` : 'Log a set to get your next target.';
    if (byId('log-target').textContent !== targetText) byId('log-target').textContent = targetText;
    if (byId('log-last').textContent !== lastText) byId('log-last').textContent = lastText;

    charts.hidden = !series.length;
    byId('log-trend-empty').hidden = Boolean(series.length);
    charts.replaceChildren();
    if (series.length) {
      const metric = style === 'stretch' ? ['Longest hold', 'longestHold', 'sec']
        : bodyweight ? ['Best reps', 'score', 'reps'] : ['Estimated 1RM', 'score', `${unit} e1RM`];
      const [label, field, displayUnit] = metric;
      const points = (key) => series.map((session) => ({ date: session.date, value: session[key] }));
      charts.append(sparkline(label, points(field), displayUnit));
      if (!bodyweight || style === 'stretch') charts.append(sparkline('Top-set load', points('topLoad'), unit));
    }
  }

  function renderExports() {
    const unit = unitField.value;
    const periods = logbookPeriods(book.entries, unit);
    const prior = periodField.value;
    periodField.replaceChildren(...periods.map((start) => new Option(start, start)));
    periodField.value = periods.includes(prior) ? prior : periods.at(-1) ?? '';
    byId('log-period-field').hidden = periods.length < 2;
    csvButton.disabled = !periods.length;
    backupButton.disabled = !book.entries.length;
    const note = byId('log-export-note');
    note.textContent = periods.length ? `${unit} CSV for the 12 weeks starting ${periodField.value}.`
      : book.entries.length ? `No ${unit} sets to export. Change Unit to export your other sets.` : '';
  }

  function renderEntries() {
    byId('log-history-empty').hidden = Boolean(book.entries.length);
    const fragment = document.createDocumentFragment();
    for (const entry of [...book.entries].sort(ascending).reverse()) {
      const row = document.createElement('li');
      const details = document.createElement('div');
      const pick = document.createElement('button');
      const context = document.createElement('p');
      const set = document.createElement('span');
      const remove = document.createElement('button');

      row.dataset.id = entry.id;
      pick.type = remove.type = 'button';
      pick.className = 'log-pick';
      pick.textContent = entry.exercise;

      context.className = 'field-help';
      context.textContent = [entry.date, styles[entry.style].label, entry.day, entry.pair].filter(Boolean).join(' · ');
      set.className = 'log-mono';
      set.textContent = setText(entry, entry.unit, entry.style);
      remove.className = 'log-delete';
      remove.textContent = 'Delete';
      remove.setAttribute('aria-label', `Delete ${entry.exercise} set from ${entry.date} (${set.textContent})`);

      details.append(pick, context);
      row.append(details, set, remove);
      fragment.append(row);
    }
    list.replaceChildren(fragment);
  }

  list.addEventListener('click', async (event) => {
    const button = event.target.closest('button');
    if (!button || !list.contains(button)) return;
    const row = button.closest('li[data-id]');
    const entry = row && book.entries.find(({ id }) => id === row.dataset.id);
    if (!entry) return;
    if (button.classList.contains('log-pick')) {
      loadField.value = '';
      selectExercise(entry.exercise, entry);
      renderProgress();
      renderExports();
      exerciseField.focus();
    } else if (button.classList.contains('log-delete')) {
      if (!window.confirm(`Delete this ${entry.exercise} set?`)) return;
      try {
        await updateBook((entries) => entries.filter(({ id }) => id !== entry.id));
        fileStatus.textContent = 'Set deleted.';
        byId('log-restore').focus();
      } catch {
        fileStatus.textContent = 'Could not delete the set. Your saved log was preserved.';
      }
    }
  });

  function markDirty() {
    dirty = true;
  }

  function refresh(force = false) {
    if (!force && !dirty) return;
    dirty = false;
    const names = new Map();
    const savedNames = getRoutine().blocks.flatMap(({ exercises }) => exercises.map(({ name }) => name));
    for (const name of [...savedNames, ...book.entries.map(({ exercise }) => exercise)]) {
      if (name.trim() && !names.has(nameKey(name))) names.set(nameKey(name), name.trim());
    }
    byId('log-exercises').replaceChildren(...[...names.values()].map((name) => new Option(name, name)));
    renderProgress();
    renderEntries();
    renderExports();
  }

  for (const [value, { label }] of Object.entries(styles)) {
    styleField.add(new Option(value === 'muscle-round' ? 'Muscle Round' : label, value));
  }
  dateField.value = today();
  try {
    book = readBook();
    const last = [...book.entries].sort(ascending).at(-1);
    if (last) selectExercise(last.exercise, last);
  } catch {
    status.textContent = 'Saved sets could not be read. Restore a JSON backup to recover them.';
  }

  exerciseField.addEventListener('input', () => {
    exerciseField.setCustomValidity('');
    const exercise = exerciseField.value.trim();
    const previousUnit = unitField.value;
    if (nameKey(exercise) !== selectedName) {
      const previous = latestExercise(exercise);
      const slot = routineSlots(exercise)[0];
      if (previous || (exercise && slot)) selectExercise(exerciseField.value, previous);
      else selectedName = nameKey(exercise);
    }
    renderProgress();
    if (unitField.value !== previousUnit) renderExports();
  });

  for (const field of [styleField, unitField, dateField, loadField]) field.addEventListener('input', renderProgress);
  unitField.addEventListener('input', renderExports);
  periodField.addEventListener('change', renderExports);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const exercise = exerciseField.value.trim();
    if (!exercise) {
      exerciseField.setCustomValidity('Enter an exercise name.');
      exerciseField.reportValidity();
      return;
    }
    const style = styleField.value;
    const slots = routineSlots(exercise);
    const matchingSlots = slots.filter((slot) => slot.exercise.style === style);
    const slot = matchingSlots.length === 1 ? matchingSlots[0] : slots.length === 1 ? slots[0] : null;
    const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16).padStart(8, '0')).join('');
    const entry = {
      id, exercise, style, unit: unitField.value, date: dateField.value || today(),
      load: loadField.valueAsNumber, reps: repsField.valueAsNumber,
      day: slot?.day ?? '', pair: slot?.pair ?? '', targetLoad: currentSummary().target?.load ?? null,
    };

    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      await updateBook((entries) => [...entries, entry]);
      status.textContent = `Logged ${exercise} · ${setText(entry, entry.unit, style)}.`;
      repsField.value = '';
      repsField.focus();
    } catch {
      status.textContent = 'Could not save the set. Check browser storage or restore a JSON backup.';
    } finally {
      submit.disabled = false;
    }
  });

  form.addEventListener('reset', () => {
    queueMicrotask(() => {
      exerciseField.setCustomValidity('');
      dateField.value = today();
      selectedName = '';
      status.textContent = '';
      renderProgress();
      renderExports();
      exerciseField.focus();
    });
  });

  csvButton.addEventListener('click', () => {
    const unit = unitField.value;
    const start = periodField.value;
    downloadFile(`set-ledger-log-${start}-${unit}.csv`, exportLogbookCsv(book.entries, unit, start), true);
    fileStatus.textContent = 'Log CSV downloaded.';
  });
  backupButton.addEventListener('click', () => {
    downloadFile(`set-ledger-log-${today()}.json`, `${JSON.stringify(book, null, 2)}\n`);
    fileStatus.textContent = 'Log backup downloaded.';
  });
  byId('log-restore').addEventListener('click', () => fileField.click());
  fileField.addEventListener('change', async () => {
    const file = fileField.files[0];
    fileField.value = '';
    if (!file) return;
    let restored;
    try {
      restored = JSON.parse(await file.text());
      if (!validLogbook(restored)) throw new Error('Invalid log backup');
    } catch {
      fileStatus.textContent = 'Choose a valid Set Ledger log backup. Saved sets were kept.';
      return;
    }

    try {
      let added = 0;
      await updateBook((entries) => {
        const ids = new Set(entries.map(({ id }) => id));
        const missing = restored.entries.filter(({ id }) => !ids.has(id));
        added = missing.length;
        return [...entries, ...missing];
      }, true);
      status.textContent = '';
      fileStatus.textContent = added ? `Restored ${added} ${added === 1 ? 'set' : 'sets'}.` : 'No new sets to restore.';
    } catch {
      fileStatus.textContent = 'Could not restore the backup. Check browser storage and try again.';
    }
  });

  window.addEventListener('storage', (event) => {
    if (event.storageArea !== localStorage || (event.key !== storageKey && event.key !== null)) return;
    try {
      book = readBook();
      if (panel.hidden) dirty = true;
      else refresh(true);
    } catch {
      status.textContent = 'Saved sets could not be read. Restore a JSON backup to recover them.';
    }
  });

  if (!panel.hidden) refresh(true);
  return { refresh, markDirty };
}
