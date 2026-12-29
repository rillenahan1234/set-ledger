'use strict';

(() => {
  const { styles, parseRange, nextTarget, feederRamp, sampleRoutine, validRoutine,
    exercisePositions, exportRoutine } = SetLedgerEngine;
  const byId = (id) => document.getElementById(id);

  const tabs = [...document.querySelectorAll('[role="tab"]')];
  function selectTab(current) {
    for (const tab of tabs) {
      const active = tab === current;
      tab.setAttribute('aria-selected', active);
      tab.tabIndex = active ? 0 : -1;
      byId(tab.getAttribute('aria-controls')).hidden = !active;
    }
    if (current.id === 'logbook-tab') logbook.refresh();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', (event) => {
      const next = {
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        ArrowRight: (index + 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      }[event.key];
      if (!Number.isInteger(next)) return;
      event.preventDefault();
      selectTab(tabs[next]);
      tabs[next].focus();
    });
  });

  function populateStyles(select, value) {
    for (const [key, { label }] of Object.entries(styles)) select.add(new Option(label, key));
    select.value = value;
  }

  const styleInput = byId('style');
  const loadInput = byId('load');
  const repsInput = byId('reps');
  const rangeInput = byId('range');
  const targetValue = byId('target-value');
  const targetRule = byId('target-rule');
  const ramp = byId('ramp');
  const unitButtons = [...document.querySelectorAll('[data-unit]')];
  const savedRanges = new Map();
  const styleHelp = {
    straight: 'Add one rep until you reach the top of your range.',
    'rest-pause': 'Log the total reps across all rest-pause efforts.',
    'muscle-round': 'Log total reps across six mini-sets of four.',
    'myo-match': 'Log the opening set. Match its rep target on subsequent sets.',
    stretch: 'Build from 60 to 90 seconds, then add load and return to 60.',
  };
  let unit = 'lb';
  let currentStyle = 'straight';
  let lastReps = '12';
  let lastHold = '60';

  function targetPart(amount, suffix) {
    const part = document.createElement('span');
    const label = document.createElement('small');
    part.className = 'target-side';
    label.textContent = suffix;
    part.append(`${amount} `, label);
    return part;
  }

  function renderCalculator() {
    const isStretch = currentStyle === 'stretch';
    const range = rangeInput.readOnly ? styles[currentStyle].range : parseRange(rangeInput.value);
    const load = loadInput.valueAsNumber;
    const reps = repsInput.valueAsNumber;
    const loadValid = Number.isFinite(load) && load >= 0;
    const repsValid = Number.isSafeInteger(reps) && reps >= 0;
    const target = range ? nextTarget({ style: currentStyle, load, unit, reps, range }) : null;
    const increment = unit === 'lb' ? '5 lb' : '2.5 kg';
    loadInput.setAttribute('aria-invalid', !loadValid);
    repsInput.setAttribute('aria-invalid', !repsValid);
    rangeInput.setAttribute('aria-invalid', !range);
    targetValue.classList.toggle('is-empty', !target);
    ramp.replaceChildren();

    if (!target) {
      targetValue.textContent = 'Check your last set';
      targetRule.textContent = !loadValid ? 'Enter a load of zero or more.'
        : !repsValid ? `Enter ${isStretch ? 'seconds' : 'reps'} as a whole number of zero or more.`
          : !range ? 'Enter a rep range like 8-12, with the smaller number first.'
            : 'Enter a smaller working load.';
      const item = document.createElement('li');
      item.className = 'ramp-empty';
      item.textContent = 'Feeder loads appear when the last set is valid.';
      ramp.append(item);
      return;
    }

    const times = document.createElement('span');
    times.className = 'target-times';
    times.textContent = '×';
    targetValue.replaceChildren(
      targetPart(target.load, unit), times,
      targetPart(target.reps, isStretch ? 'sec' : target.reps === 1 ? 'rep' : 'reps'),
    );
    targetRule.textContent = {
      'build-reps': 'Keep the load and add one rep.',
      'rep-ceiling': `Top of range. Add 10%, rounded to ${increment}.`,
      'stretch-short': 'Keep the load and build to a 60-second hold.',
      'stretch-long': 'Keep the load and build to a 90-second hold.',
      'stretch-load': `90 seconds reached. Add ${increment} and reset the hold.`,
    }[target.rule];

    for (const set of feederRamp(target.load, unit)) {
      const item = document.createElement('li');
      const percent = document.createElement('span');
      const prescription = document.createElement('span');
      percent.className = 'ramp-percent';
      percent.textContent = `${set.percent}%`;
      prescription.className = 'ramp-load';
      prescription.textContent = `${set.load} ${unit} × ${set.reps}`;
      item.append(percent, prescription);
      ramp.append(item);
    }
  }

  function switchStyle() {
    if (currentStyle === 'stretch') lastHold = repsInput.value;
    else lastReps = repsInput.value;
    if (!rangeInput.readOnly) savedRanges.set(currentStyle, rangeInput.value);
    currentStyle = styleInput.value;
    const isStretch = currentStyle === 'stretch';
    repsInput.value = isStretch ? lastHold : lastReps;
    byId('reps-label').textContent = isStretch ? 'Last hold (sec)' : 'Last reps';
    byId('range-label').textContent = isStretch ? 'Hold range' : 'Rep range';
    rangeInput.readOnly = isStretch || currentStyle === 'muscle-round';
    const [min, max] = styles[currentStyle].range;
    rangeInput.value = savedRanges.get(currentStyle) ?? (min === max ? String(min) : `${min}-${max}`);
    byId('style-help').textContent = styleHelp[currentStyle];
    renderCalculator();
  }

  populateStyles(styleInput, currentStyle);
  styleInput.addEventListener('change', switchStyle);
  for (const input of [loadInput, repsInput, rangeInput]) input.addEventListener('input', renderCalculator);
  for (const button of unitButtons) {
    button.addEventListener('click', () => {
      unit = button.dataset.unit;
      for (const option of unitButtons) option.setAttribute('aria-pressed', option === button);
      renderCalculator();
    });
  }
  switchStyle();

  const leadTime = 5000;
  const durationButtons = [...document.querySelectorAll('[data-duration]')];
  const startButton = byId('start-timer');
  const resetButton = byId('reset-timer');
  const timerPhase = byId('timer-phase');
  const timerTime = byId('timer-time');
  const timerProgress = byId('timer-progress');
  const audioStatus = byId('audio-status');
  let duration = 60;
  let phase = 'idle';
  let leadEnd = 0;
  let holdEnd = 0;
  let timerInterval;
  let audioContext;

  async function prepareAudio() {
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      audioContext ??= new Audio();
      if (audioContext.state !== 'running') await audioContext.resume();
      audioStatus.textContent = '';
    } catch {
      audioStatus.textContent = 'Audio is unavailable. Follow the on-screen countdown.';
    }
  }

  function tone(frequency, start, length, volume) {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(start);
    oscillator.stop(start + length);
    oscillator.addEventListener('ended', () => { oscillator.disconnect(); gain.disconnect(); }, { once: true });
  }

  function playCue(kind) {
    try {
      if (audioContext?.state !== 'running') return;
      const start = audioContext.currentTime;
      if (kind === 'start') {
        tone(528, start, 0.28, 0.17);
      } else {
        for (const offset of [0, 0.36]) {
          tone(440, start + offset, 0.85, 0.13);
          tone(660, start + offset, 0.62, 0.07);
        }
      }
    } catch {
      audioStatus.textContent = 'Audio is unavailable. Follow the on-screen countdown.';
    }
  }

  function setPhase(next) {
    phase = next;
    timerTime.parentElement.dataset.phase = next;
    timerPhase.textContent = {
      idle: 'Ready to start', lead: 'Get in position', hold: 'Hold the stretch', done: 'Hold complete',
    }[next];
  }

  function paintTimer(remaining, length) {
    const seconds = Math.ceil(remaining / 1000);
    const value = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    if (timerTime.textContent !== value) timerTime.textContent = value;
    timerProgress.value = 1 - remaining / length;
  }

  function tick() {
    const now = performance.now();
    if (now >= holdEnd) {
      clearInterval(timerInterval);
      setPhase('done');
      paintTimer(0, duration * 1000);
      startButton.disabled = false;
      durationButtons.forEach((button) => { button.disabled = false; });
      playCue('finish');
      return;
    }
    if (now < leadEnd) {
      paintTimer(leadEnd - now, leadTime);
      return;
    }
    if (phase === 'lead') {
      setPhase('hold');
      playCue('start');
    }
    paintTimer(holdEnd - now, duration * 1000);
  }

  function resetTimer() {
    clearInterval(timerInterval);
    setPhase('idle');
    paintTimer(duration * 1000, duration * 1000);
    startButton.disabled = false;
    resetButton.disabled = true;
    durationButtons.forEach((button) => { button.disabled = false; });
  }

  for (const button of durationButtons) {
    button.addEventListener('click', () => {
      duration = Number(button.dataset.duration);
      for (const option of durationButtons) option.setAttribute('aria-pressed', option === button);
      resetTimer();
    });
  }

  startButton.addEventListener('click', () => {
    prepareAudio();
    leadEnd = performance.now() + leadTime;
    holdEnd = leadEnd + duration * 1000;
    setPhase('lead');
    paintTimer(leadTime, leadTime);
    startButton.disabled = true;
    resetButton.disabled = false;
    durationButtons.forEach((button) => { button.disabled = true; });
    resetButton.focus();
    timerInterval = setInterval(tick, 100);
  });
  resetButton.addEventListener('click', () => {
    resetTimer();
    startButton.focus();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && (phase === 'lead' || phase === 'hold')) tick();
  });

  const storageKey = 'set-ledger.routine.v1';
  const routineStatus = byId('routine-status');
  const routineBlocks = byId('routine-blocks');
  const exerciseTemplate = byId('exercise-template');
  const storageMessage = 'Browser storage is unavailable. Export your routine to keep a copy.';
  let routine = sampleRoutine();

  try {
    const saved = localStorage.getItem(storageKey);
    if (saved !== null) {
      const restored = JSON.parse(saved);
      if (!validRoutine(restored)) throw new TypeError('Invalid routine');
      routine = restored;
    }
  } catch (error) {
    routineStatus.textContent = error instanceof SyntaxError || error instanceof TypeError
      ? 'Saved routine could not be read. The sample routine is open.' : storageMessage;
  }

  function saveRoutine() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(routine));
      routineStatus.textContent = '';
    } catch {
      routineStatus.textContent = storageMessage;
    }
    logbook?.markDirty();
  }

  function renderExercises(block, list, addButton) {
    const positions = exercisePositions(block.exercises);
    list.replaceChildren();

    block.exercises.forEach((exercise, index) => {
      const row = exerciseTemplate.content.firstElementChild.cloneNode(true);
      const position = positions[index];
      const name = row.querySelector('.exercise-name');
      const style = row.querySelector('.exercise-style');
      const pair = row.querySelector('[data-action="pair"]');
      const up = row.querySelector('[data-action="up"]');
      const down = row.querySelector('[data-action="down"]');
      const remove = row.querySelector('[data-action="remove"]');
      const context = `${block.name} ${position}`;

      row.querySelector('.exercise-position').textContent = position;
      name.value = exercise.name;
      name.setAttribute('aria-label', `${context} exercise name`);
      populateStyles(style, exercise.style);
      style.setAttribute('aria-label', `${context} set style`);
      pair.setAttribute('aria-label', `Pair ${context} with previous exercise`);
      pair.setAttribute('aria-pressed', exercise.paired);
      pair.title = 'Pair with previous exercise';
      pair.disabled = index === 0;
      up.setAttribute('aria-label', `Move ${context} up`);
      up.disabled = index === 0;
      down.setAttribute('aria-label', `Move ${context} down`);
      down.disabled = index === block.exercises.length - 1;
      remove.setAttribute('aria-label', `Remove ${context}`);
      name.addEventListener('input', () => { exercise.name = name.value; saveRoutine(); });
      style.addEventListener('change', () => { exercise.style = style.value; saveRoutine(); });

      function refresh(focusIndex, selector) {
        saveRoutine();
        renderExercises(block, list, addButton);
        const nextRow = list.children[focusIndex];
        const control = nextRow?.querySelector(selector);
        if (control && !control.disabled) control.focus();
        else if (nextRow) nextRow.querySelector('.exercise-name').focus();
        else addButton.focus();
      }

      function move(to, action) {
        const neighbor = block.exercises[to];
        block.exercises[index] = { ...neighbor, paired: exercise.paired };
        block.exercises[to] = { ...exercise, paired: neighbor.paired };
        refresh(to, `[data-action="${action}"]`);
      }

      pair.addEventListener('click', () => {
        exercise.paired = !exercise.paired;
        refresh(index, '[data-action="pair"]');
      });
      up.addEventListener('click', () => move(index - 1, 'up'));
      down.addEventListener('click', () => move(index + 1, 'down'));
      remove.addEventListener('click', () => {
        block.exercises.splice(index, 1);
        if (!exercise.paired && block.exercises[index]) block.exercises[index].paired = false;
        refresh(Math.min(index, block.exercises.length - 1), '.exercise-name');
      });
      list.append(row);
    });
  }

  for (const block of routine.blocks) {
    const panel = document.createElement('section');
    const header = document.createElement('div');
    const heading = document.createElement('h2');
    const add = document.createElement('button');
    const list = document.createElement('ol');
    panel.className = 'panel';
    header.className = 'block-header';
    list.className = 'exercise-list';
    heading.textContent = block.name;
    add.type = 'button';
    add.textContent = '+ Add exercise';
    add.setAttribute('aria-label', `Add exercise to ${block.name}`);
    add.addEventListener('click', () => {
      block.exercises.push({ name: '', style: 'straight', paired: false });
      saveRoutine();
      renderExercises(block, list, add);
      list.lastElementChild.querySelector('.exercise-name').focus();
    });
    header.append(heading, add);
    panel.append(header, list);
    routineBlocks.append(panel);
    renderExercises(block, list, add);
  }

  function copyUsingSelection(value) {
    const previousFocus = document.activeElement;
    const field = document.createElement('textarea');
    field.value = value;
    field.readOnly = true;
    field.style.cssText = 'position: fixed; top: 0; left: 0; opacity: 0; pointer-events: none';
    document.body.append(field);
    try {
      field.select();
      return document.execCommand('copy');
    } finally {
      field.remove();
      previousFocus?.focus();
    }
  }

  byId('copy-routine').addEventListener('click', async () => {
    const markdown = exportRoutine(routine, 'markdown');
    try {
      await navigator.clipboard.writeText(markdown);
      routineStatus.textContent = 'Markdown copied.';
    } catch {
      try {
        if (!copyUsingSelection(markdown)) throw new Error('Copy failed');
        routineStatus.textContent = 'Markdown copied.';
      } catch {
        routineStatus.textContent = 'Clipboard access is unavailable. Use CSV or JSON to export your routine.';
      }
    }
  });

  function downloadFile(name, text, csv = false) {
    const blob = new Blob([csv ? '\uFEFF' + text : text], {
      type: csv ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const download = document.createElement('a');
    download.href = url;
    download.download = name;
    document.body.append(download);
    download.click();
    download.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  for (const button of document.querySelectorAll('[data-export]')) {
    button.addEventListener('click', () => {
      const format = button.dataset.export;
      downloadFile(`set-ledger-routine.${format}`, exportRoutine(routine, format), format === 'csv');
      routineStatus.textContent = `${format.toUpperCase()} downloaded.`;
    });
  }

  const logbook = createLogbook(() => routine, downloadFile);
})();
