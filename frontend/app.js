const tabs = [...document.querySelectorAll('[role="tab"]')];
const readings = [
  { name: 'soil_moisture_pct', label: 'Soil moisture (%)', hint: '0–100%', min: 0, max: 100, value: 30 },
  { name: 'air_temperature_c', label: 'Air temperature (°C)', hint: '10–45°C', min: 10, max: 45, value: 26 },
  { name: 'hours_since_watering', label: 'Hours since watering', hint: '0–120 h', min: 0, max: 120, value: 48 },
];

const presets = {
  dry: [22, 33, 74],
  moist: [68, 19, 10],
};

let routeResult = null;
let playbackIndex = null;
let playbackTimer = null;

const example = {
  points: [
    { name: 'Dock', x: 0, y: 0, kind: 'dock' },
    { name: 'A', x: 6, y: 0, kind: 'water' },
    { name: 'B', x: 6, y: 8, kind: 'water' },
    { name: 'C', x: 0, y: 8, kind: 'water' },
    { name: 'D', x: 4, y: 4, kind: 'skip' },
  ],
  order: [0, 1, 2, 3, 0],
  startingOrder: [0, 1, 3, 2, 0],
  current: [32, 32, 28, 36, 28, 28],
  best: [32, 32, 28, 28, 28, 28],
};

function selectTab(active) {
  for (const tab of tabs) {
    const selected = tab === active;
    tab.setAttribute('aria-selected', selected);
    tab.tabIndex = selected ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
  }
  if (active.id === 'planner-tab') drawExample();
}

for (const [index, tab] of tabs.entries()) {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', (event) => {
    const destinations = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    if (!(event.key in destinations)) return;
    event.preventDefault();
    const target = tabs[destinations[event.key]];
    selectTab(target);
    target.focus();
  });
}

function field({ name, label, value, min, max, type = 'number' }) {
  const input = document.createElement('input');
  input.name = name;
  input.type = type;
  input.value = value;
  input.required = true;
  if (type === 'number') input.step = 'any';
  if (min !== undefined) input.min = min;
  if (max !== undefined) input.max = max;
  input.setAttribute('aria-label', label);
  return input;
}

for (const spec of readings) {
  const label = document.createElement('label');
  const header = document.createElement('span');
  header.className = 'label-row';
  const title = document.createElement('span');
  title.textContent = spec.label;
  const hint = document.createElement('span');
  hint.className = 'field-hint';
  hint.textContent = spec.hint;
  header.append(title, hint);
  label.append(header, field(spec));
  document.querySelector('#prediction-fields').append(label);
}

for (const btn of document.querySelectorAll('[data-preset]')) {
  btn.addEventListener('click', () => {
    const values = presets[btn.dataset.preset];
    const form = document.querySelector('#predict-form');
    readings.forEach((spec, index) => {
      form.elements.namedItem(spec.name).value = values[index];
    });
    const status = form.querySelector('.status');
    status.textContent = '';
    delete status.dataset.tone;
  });
}

const bedTable = document.querySelector('#beds');
let nextBed = 1;

function updateBedCount() {
  const count = bedTable.rows.length;
  document.querySelector('#bed-count').textContent = `${count} ${count === 1 ? 'bed' : 'beds'}`;
}

function makeStatusBadge(kind = 'pending') {
  const pill = document.createElement('span');
  pill.className = 'bed-status';
  pill.dataset.kind = kind;
  pill.textContent = kind === 'water' ? '● Water' : kind === 'skip' ? '○ Skip' : 'Pending';
  return pill;
}

function addBed(name, x = 0, y = 0, values = []) {
  const row = bedTable.insertRow();
  const fields = [
    { name: 'name', label: 'Bed name', value: name, type: 'text' },
    { name: 'x', label: 'X coordinate (m)', value: x },
    { name: 'y', label: 'Y coordinate (m)', value: y },
    ...readings.map((spec, index) => ({ ...spec, value: values[index] ?? spec.value })),
  ];
  for (const spec of fields) {
    row.insertCell().append(field({ ...spec, label: `${name} · ${spec.label}` }));
  }

  row.insertCell().append(makeStatusBadge('pending'));

  const actionCell = row.insertCell();
  actionCell.className = 'col-actions';
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'remove-btn';
  remove.textContent = 'Remove';
  remove.setAttribute('aria-label', `Remove bed ${name}`);
  remove.addEventListener('click', () => {
    row.remove();
    updateBedCount();
    document.querySelector('#add-bed').focus();
  });
  actionCell.append(remove);
  updateBedCount();
  return row;
}

const sampleReadings = [[24, 26, 50], [21, 31, 62], [29, 30, 54], [68, 23, 12]];

function loadExampleBeds() {
  bedTable.replaceChildren();
  nextBed = 1;
  example.points.slice(1).forEach(({ name, x, y }, index) => addBed(name, x, y, sampleReadings[index]));
}

loadExampleBeds();

document.querySelector('#add-bed').addEventListener('click', () => {
  addBed(`Bed ${nextBed++}`).querySelector('input').select();
});

document.querySelector('#reset-beds').addEventListener('click', () => {
  loadExampleBeds();
  markRouteStale();
});

function valuesFrom(container) {
  return Object.fromEntries([...container.querySelectorAll('input, select')].map((field) => [
    field.name,
    field.type === 'number' ? field.valueAsNumber : field.value.trim(),
  ]));
}

function bindSubmit(id, endpoint, prepare, display) {
  const form = document.getElementById(id);
  const status = form.querySelector('.status');
  let revision = 0;
  const invalidate = () => {
    revision += 1;
    status.textContent = '';
    delete status.dataset.tone;
  };
  form.addEventListener('input', invalidate);
  form.addEventListener('change', invalidate);
  form.addEventListener('click', (event) => {
    if (event.target.closest('button[type="button"]')) invalidate();
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = form.querySelector('.primary');
    submit.disabled = true;
    const submittedRevision = revision;
    delete status.dataset.tone;
    status.textContent = 'Working…';
    try {
      const payload = prepare(form);
      let response;
      try {
        response = await fetch(`/api/${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      } catch {
        throw new Error('The Python backend is unreachable.');
      }
      const result = await response.json();
      if (revision !== submittedRevision) return;
      if (!response.ok) {
        throw new Error(typeof result.detail === 'string' ? result.detail : 'Check the submitted values.');
      }
      const message = display(result, payload, status);
      status.textContent = message;
    } catch (error) {
      if (revision === submittedRevision) {
        status.dataset.tone = 'error';
        status.textContent = error.message;
      }
    } finally {
      submit.disabled = false;
    }
  });
}

bindSubmit('train-form', 'train', () => ({}), ({ test_accuracy }, _payload, status) => {
  const pct = `${(test_accuracy * 100).toFixed(1)}%`;
  document.querySelector('#accuracy').textContent = pct;
  document.querySelector('#accuracy-fill').style.width = `${Math.min(100, test_accuracy * 100)}%`;
  const trainBadge = document.querySelector('#train-badge');
  trainBadge.textContent = `Ready · ${pct}`;
  trainBadge.dataset.tone = 'ok';
  const modelPill = document.querySelector('#model-pill');
  modelPill.textContent = `Model ready · ${pct}`;
  modelPill.dataset.ready = 'true';
  status.dataset.tone = 'ok';
  return 'Model trained and evaluated on 200 test rows.';
});

bindSubmit('predict-form', 'predict', valuesFrom, ({ prediction }, _payload, status) => {
  status.dataset.tone = prediction === 'Water' ? 'water' : 'skip';
  return prediction;
});

bindSubmit('route-form', 'route', (form) => {
  const settings = valuesFrom(form.querySelector('.settings'));
  const beds = [...bedTable.rows].map((row) => {
    const { name, x, y, ...bedReadings } = valuesFrom(row);
    return { name, x, y, readings: bedReadings };
  });
  if (!beds.length) throw new Error('Add at least one plant bed.');
  if (beds.some(({ name }) => !name)) throw new Error('Enter a name for every bed.');
  if (new Set(beds.map(({ name }) => name)).size !== beds.length) throw new Error('Use a unique name for each bed.');
  if (settings.initial_temperature <= 0) throw new Error('Initial temperature must be greater than zero.');
  if (settings.cooling_rate <= 0 || settings.cooling_rate >= 1) {
    throw new Error('Cooling rate must be between zero and one.');
  }
  if (!Number.isSafeInteger(settings.random_seed) || settings.random_seed < 0) {
    throw new Error('Enter a valid nonnegative integer seed.');
  }
  return { ...settings, beds };
}, (result, _payload, status) => {
  stopPlayback();
  routeResult = result;
  playbackIndex = null;
  document.querySelector('#route-results').hidden = false;
  const badge = document.querySelector('#result-badge');
  badge.textContent = 'Calculated route';
  badge.dataset.tone = 'ok';
  updateTableStatuses(result.points);
  renderRouteResults();
  status.dataset.tone = 'ok';
  return 'Route calculated.';
});

function updateTableStatuses(points) {
  const byName = new Map(points.slice(1).map((point) => [point.name, point.kind]));
  for (const row of bedTable.rows) {
    const name = row.querySelector('input[name="name"]').value.trim();
    const kind = byName.get(name) ?? 'pending';
    const pill = row.querySelector('.bed-status');
    if (pill) {
      pill.dataset.kind = kind;
      pill.textContent = kind === 'water' ? '● Water' : kind === 'skip' ? '○ Skip' : 'Pending';
    }
  }
}

const palette = {
  ink: '#203329',
  muted: '#5a6b61',
  grid: '#e6ede7',
  axis: '#8fa096',
  water: '#156947',
  skip: '#6c7c73',
  current: '#c25e1a',
};

function niceStep(range, targetTicks = 5) {
  const rough = Math.max(range, 1e-6) / Math.max(1, targetTicks - 1);
  const power = Math.pow(10, Math.floor(Math.log10(rough)));
  const fraction = rough / power;
  let niceFraction;
  if (fraction <= 1) niceFraction = 1;
  else if (fraction <= 2) niceFraction = 2;
  else if (fraction <= 5) niceFraction = 5;
  else niceFraction = 10;
  return niceFraction * power;
}

function axis(values, label, includeZero = false) {
  const list = includeZero ? [...values, 0] : values;
  const rawMin = Math.min(...list);
  const rawMax = Math.max(...list);
  const span = Math.max(rawMax - rawMin, 2);
  const pad = span * 0.14;
  const step = niceStep(span + 2 * pad, 5);
  const min = Math.floor((rawMin - pad) / step) * step;
  const max = Math.ceil((rawMax + pad) / step) * step;
  const ticks = [];
  for (let val = min; val <= max + step * 0.25; val += step) {
    ticks.push(Number(val.toFixed(4)));
  }
  return { min, max, ticks, label };
}

function plot(id, xAxis, yAxis, draw, equalScale = false) {
  const canvas = document.getElementById(id);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  ctx.font = '11.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const left = 54;
  const top = 16;
  let plotWidth = width - left - 22;
  let plotHeight = height - top - 42;
  const xRange = xAxis.max - xAxis.min;
  const yRange = yAxis.max - yAxis.min;
  if (equalScale) {
    const scale = Math.min(plotWidth / xRange, plotHeight / yRange);
    const usedWidth = xRange * scale;
    const usedHeight = yRange * scale;
    plotWidth = usedWidth;
    plotHeight = usedHeight;
  }
  const x = (value) => left + ((value - xAxis.min) / xRange) * plotWidth;
  const y = (value) => top + ((yAxis.max - value) / yRange) * plotHeight;
  const bottom = top + plotHeight;
  const right = left + plotWidth;

  function line(points, color, weight = 1.5, dashed = false) {
    ctx.save();
    ctx.beginPath();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (dashed) ctx.setLineDash([4, 4]);
    points.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.strokeStyle = color;
    ctx.lineWidth = weight;
    ctx.stroke();
    ctx.restore();
    if (points.length === 1) {
      ctx.beginPath();
      ctx.arc(points[0][0], points[0][1], 3.5, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.fill();
    }
  }

  ctx.fillStyle = palette.muted;
  ctx.textAlign = 'center';
  for (const value of xAxis.ticks) {
    const px = x(value);
    line([[px, top], [px, bottom]], value === 0 ? '#d2ddd5' : palette.grid, 1, value !== 0);
    ctx.fillText(value, px, bottom + 16);
  }
  ctx.textAlign = 'right';
  for (const value of yAxis.ticks) {
    const py = y(value);
    line([[left, py], [right, py]], value === 0 ? '#d2ddd5' : palette.grid, 1, value !== 0);
    ctx.fillText(value, left - 8, py + 4);
  }
  line([[left, top], [left, bottom], [right, bottom]], palette.axis, 1.2);
  ctx.fillStyle = palette.ink;
  ctx.font = '600 11.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(xAxis.label, left + plotWidth / 2, bottom + 34);
  ctx.save();
  ctx.translate(15, top + plotHeight / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(yAxis.label, 0, 0);
  ctx.restore();
  draw(ctx, x, y, line, { top, bottom, left, right });
}

function drawRouteDirections(ctx, positions) {
  ctx.save();
  ctx.fillStyle = palette.water;
  for (let index = 1; index < positions.length; index += 1) {
    const [startX, startY] = positions[index - 1];
    const [endX, endY] = positions[index];
    const dx = endX - startX;
    const dy = endY - startY;
    const length = Math.hypot(dx, dy);
    if (length < 18) continue;
    const arrowX = startX + dx * 0.62;
    const arrowY = startY + dy * 0.62;
    const size = Math.min(7.5, length / 5);
    ctx.save();
    ctx.translate(arrowX, arrowY);
    ctx.rotate(Math.atan2(dy, dx));
    ctx.beginPath();
    ctx.moveTo(size, 0);
    ctx.lineTo(-size, -size * 0.65);
    ctx.lineTo(-size, size * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawRouteMap(id, order, activeStop = null) {
  if (!routeResult) return;
  plot(
    id,
    axis(routeResult.points.map((point) => point.x), 'X (m)', true),
    axis(routeResult.points.map((point) => point.y), 'Y (m)', true),
    (ctx, x, y, line) => {
      const stops = order.map((index) => [
        x(routeResult.points[index].x),
        y(routeResult.points[index].y),
      ]);
      const positions = stops.flatMap(([stopX, stopY], index) => {
        const previous = stops[index - 1];
        if (routeResult.distanceMetric === 'manhattan'
            && previous && previous[0] !== stopX && previous[1] !== stopY) {
          return [[stopX, previous[1]], [stopX, stopY]];
        }
        return [[stopX, stopY]];
      });
      if (positions.length > 1) {
        line(positions, 'rgba(21, 105, 71, 0.22)', 6);
        line(positions, palette.water, 2.2);
        drawRouteDirections(ctx, positions);
      }

      const stopNumberByPoint = new Map();
      order.forEach((pointIdx, stepIdx) => {
        if (stepIdx > 0 && stepIdx < order.length - 1 && !stopNumberByPoint.has(pointIdx)) {
          stopNumberByPoint.set(pointIdx, stepIdx);
        }
      });

      routeResult.points.forEach((point, idx) => {
        const px = x(point.x);
        const py = y(point.y);

        if (point.kind === 'dock') {
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = palette.ink;
          ctx.fillRect(-5.5, -5.5, 11, 11);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(-5.5, -5.5, 11, 11);
          ctx.restore();
        } else if (point.kind === 'water') {
          ctx.beginPath();
          ctx.arc(px, py, 6.5, 0, 2 * Math.PI);
          ctx.fillStyle = palette.water;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(px, py, 5.5, 0, 2 * Math.PI);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = palette.skip;
          ctx.stroke();
        }

        const stepNum = stopNumberByPoint.get(idx);
        const tag = stepNum ? `${stepNum}. ${point.name}` : point.name;
        ctx.font = '600 11.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'left';
        const metrics = ctx.measureText(tag);
        const lx = px + 9;
        const ly = py - 8;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
        ctx.fillRect(lx - 2, ly - 10, metrics.width + 4, 13);
        ctx.fillStyle = point.kind === 'skip' ? palette.muted : palette.ink;
        ctx.fillText(tag, lx, ly);
      });

      if (activeStop !== null && order[activeStop] !== undefined) {
        const pt = routeResult.points[order[activeStop]];
        const rx = x(pt.x);
        const ry = y(pt.y);
        ctx.beginPath();
        ctx.arc(rx, ry, 11.5, 0, 2 * Math.PI);
        ctx.fillStyle = 'rgba(194, 94, 26, 0.16)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(rx, ry, 10, 0, 2 * Math.PI);
        ctx.strokeStyle = palette.current;
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
    },
    true,
  );
}

function drawExample() {
  if (!routeResult) return;
  drawRouteMap('route-map', routeResult.order, playbackIndex);
  const last = Math.max(1, routeResult.current.length - 1);
  const mid = Math.round(last / 2);
  document.querySelector('#iteration-note').textContent = `${last} annealing iterations`;

  plot(
    'progress',
    { min: 0, max: last, ticks: [0, mid, last], label: 'Iteration' },
    axis([...routeResult.current, ...routeResult.best], 'Distance (m)'),
    (ctx, x, y, line, bounds) => {
      const bestPts = routeResult.best.map((distance, index) => [x(index), y(distance)]);
      if (bestPts.length > 1) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(bestPts[0][0], bounds.bottom);
        bestPts.forEach(([px, py]) => ctx.lineTo(px, py));
        ctx.lineTo(bestPts.at(-1)[0], bounds.bottom);
        ctx.closePath();
        ctx.fillStyle = 'rgba(21, 105, 71, 0.08)';
        ctx.fill();
        ctx.restore();
      }
      line(routeResult.current.map((distance, index) => [x(index), y(distance)]), 'rgba(194, 94, 26, 0.72)', 1.5);
      line(bestPts, palette.water, 2.4);
    },
  );
}

function renderRouteResults() {
  const { bestRouteDistances, distanceMetric, startingDistance, savings, savingsPercentage } = routeResult;
  const formatDistance = (distance) => distance === null ? 'Unavailable' : `${distance.toFixed(2)} m`;
  const metricName = distanceMetric === 'manhattan' ? 'Manhattan' : 'Euclidean';
  document.querySelector('#results-subtitle').textContent =
    `Both distances measure the same round trip. The search and savings use ${metricName} distance.`;

  document.querySelector('#route-metrics').replaceChildren();
  for (const [label, value, accent] of [
    ['Manhattan distance', formatDistance(bestRouteDistances.manhattan), distanceMetric === 'manhattan'],
    ['Euclidean distance', formatDistance(bestRouteDistances.euclidean), distanceMetric === 'euclidean'],
    ['Starting distance', formatDistance(startingDistance), false],
    ['Savings', formatDistance(savings), false],
    ['Savings (%)', `${savingsPercentage.toFixed(1)}%`, false],
  ]) {
    const metric = document.createElement('div');
    metric.className = accent ? 'metric-tile accent' : 'metric-tile';
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = label;
    description.textContent = value;
    metric.append(term, description);
    document.querySelector('#route-metrics').append(metric);
  }

  renderStopsList();
  updatePlaybackStatus();
  drawExample();
}

function renderStopsList() {
  const stopsEl = document.querySelector('#stops');
  stopsEl.replaceChildren();
  routeResult.order.forEach((index, stepIdx) => {
    const point = routeResult.points[index];
    const item = document.createElement('li');
    item.textContent = point.name;
    if (point.kind === 'dock') item.dataset.dock = 'true';
    if (playbackIndex === stepIdx) item.dataset.active = 'true';
    stopsEl.append(item);
  });
}

function updatePlaybackStatus() {
  const el = document.querySelector('#playback-status');
  if (!routeResult || playbackIndex === null) {
    el.textContent = '';
    return;
  }
  const stop = routeResult.points[routeResult.order[playbackIndex]];
  if (playbackIndex === 0) {
    el.textContent = 'At Dock (0, 0)';
  } else if (playbackIndex === routeResult.order.length - 1) {
    el.textContent = 'Returned to Dock (0, 0)';
  } else {
    el.textContent = `Watering ${stop.name} (${stop.x}, ${stop.y})`;
  }
}

function stopPlayback() {
  if (playbackTimer !== null) {
    clearInterval(playbackTimer);
    playbackTimer = null;
  }
  const btn = document.querySelector('#play-route');
  if (btn) btn.textContent = '▶ Play route';
}

document.querySelector('#play-route').addEventListener('click', () => {
  if (!routeResult) return;
  if (playbackTimer !== null) {
    stopPlayback();
    return;
  }
  const lastStep = routeResult.order.length - 1;
  if (playbackIndex === null || playbackIndex >= lastStep) {
    playbackIndex = 0;
  }
  document.querySelector('#play-route').textContent = '❚❚ Pause';
  renderStopsList();
  updatePlaybackStatus();
  drawRouteMap('route-map', routeResult.order, playbackIndex);

  playbackTimer = setInterval(() => {
    if (playbackIndex >= lastStep) {
      stopPlayback();
      return;
    }
    playbackIndex += 1;
    renderStopsList();
    updatePlaybackStatus();
    drawRouteMap('route-map', routeResult.order, playbackIndex);
    if (playbackIndex >= lastStep) stopPlayback();
  }, 850);
});

document.querySelector('#reset-route').addEventListener('click', () => {
  if (!routeResult) return;
  stopPlayback();
  playbackIndex = null;
  renderStopsList();
  updatePlaybackStatus();
  drawRouteMap('route-map', routeResult.order, null);
});

new ResizeObserver(drawExample).observe(document.querySelector('#route-map'));

function markRouteStale(event) {
  const row = event?.target?.closest?.('tr');
  if (row) {
    const pill = row.querySelector('.bed-status');
    if (pill) {
      pill.dataset.kind = 'pending';
      pill.textContent = 'Pending';
    }
  }
  if (!routeResult) return;
  const badge = document.querySelector('#result-badge');
  badge.textContent = 'Inputs changed · plan again';
  badge.dataset.tone = 'warn';
}

const routeForm = document.querySelector('#route-form');
routeForm.addEventListener('input', markRouteStale);
routeForm.addEventListener('click', (event) => {
  if (event.target.closest('button[type="button"]') && !event.target.closest('#reset-beds')) {
    markRouteStale();
  }
});
