const tabs = [...document.querySelectorAll('[role="tab"]')];
const readings = [
  { name: 'soil_moisture_pct', label: 'Soil moisture (%)', min: 0, max: 100, value: 30 },
  { name: 'air_temperature_c', label: 'Air temperature (°C)', min: 10, max: 45, value: 26 },
  { name: 'hours_since_watering', label: 'Hours since watering', min: 0, max: 120, value: 48 },
];
let routeResult = null;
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
  label.append(spec.label, field(spec));
  document.querySelector('#prediction-fields').append(label);
}

const bedTable = document.querySelector('#beds');
let nextBed = 1;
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

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.textContent = 'Remove';
  remove.setAttribute('aria-label', `Remove bed ${name}`);
  remove.addEventListener('click', () => {
    row.remove();
    document.querySelector('#add-bed').focus();
  });
  row.insertCell().append(remove);
  return row;
}
const sampleReadings = [[24, 26, 50], [21, 31, 62], [29, 30, 54], [68, 23, 12]];
example.points.slice(1).forEach(({ name, x, y }, index) => addBed(name, x, y, sampleReadings[index]));
document.querySelector('#add-bed').addEventListener('click', () => {
  addBed(`Bed ${nextBed++}`).querySelector('input').select();
});

function valuesFrom(container) {
  return Object.fromEntries([...container.querySelectorAll('input')].map((input) => [
    input.name,
    input.type === 'number' ? input.valueAsNumber : input.value.trim(),
  ]));
}

function bindSubmit(id, endpoint, prepare, display) {
  const form = document.getElementById(id);
  const status = form.querySelector('.status');
  let revision = 0;
  const invalidate = () => {
    revision += 1;
    status.textContent = '';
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
      status.textContent = display(result, payload);
    } catch (error) {
      if (revision === submittedRevision) status.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });
}

bindSubmit('train-form', 'train', () => ({}), ({ test_accuracy }) => {
  document.querySelector('#accuracy').textContent = `${(test_accuracy * 100).toFixed(1)}%`;
  return 'Training and evaluation complete.';
});
bindSubmit('predict-form', 'predict', valuesFrom, ({ prediction }) => prediction);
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
  if (!Number.isSafeInteger(settings.random_seed)) throw new Error('Enter a valid integer seed.');
  return { ...settings, beds };
}, (result) => {
  routeResult = result;
  document.querySelector('#result-badge').textContent = 'Calculated route';
  renderRouteResults();
  return 'Route calculated. Follow the arrows on the greenhouse map.';
});

const palette = { ink: '#30493b', grid: '#dce6d9', water: '#176443', skip: '#52675b', current: '#9d541c' };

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
  ctx.font = '12px system-ui';
  const left = 51;
  const top = 16;
  let plotWidth = width - left - 24;
  let plotHeight = height - top - 44;
  const xRange = xAxis.max - xAxis.min;
  const yRange = yAxis.max - yAxis.min;
  if (equalScale) {
    const scale = Math.min(plotWidth / xRange, plotHeight / yRange);
    plotWidth = xRange * scale;
    plotHeight = yRange * scale;
  }
  const x = (value) => left + (value - xAxis.min) / xRange * plotWidth;
  const y = (value) => top + (yAxis.max - value) / yRange * plotHeight;
  const bottom = top + plotHeight;
  const right = left + plotWidth;

  function line(points, color, weight = 1) {
    ctx.beginPath();
    points.forEach(([px, py], i) => i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py));
    ctx.strokeStyle = color;
    ctx.lineWidth = weight;
    ctx.stroke();
    if (points.length === 1) {
      ctx.beginPath();
      ctx.arc(points[0][0], points[0][1], 3, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.fill();
    }
  }

  ctx.fillStyle = palette.ink;
  ctx.textAlign = 'center';
  for (const value of xAxis.ticks) {
    line([[x(value), top], [x(value), bottom]], palette.grid);
    ctx.fillText(value, x(value), bottom + 17);
  }
  ctx.textAlign = 'right';
  for (const value of yAxis.ticks) {
    line([[left, y(value)], [right, y(value)]], palette.grid);
    ctx.fillText(value, left - 6, y(value) + 4);
  }
  line([[left, top], [left, bottom], [right, bottom]], palette.ink);
  ctx.textAlign = 'center';
  ctx.fillText(xAxis.label, left + plotWidth / 2, bottom + 35);
  ctx.save();
  ctx.translate(15, top + plotHeight / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(yAxis.label, 0, 0);
  ctx.restore();
  draw(ctx, x, y, line);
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
    if (length < 1) continue;
    // Place arrows beyond the midpoint so return arrows remain distinct.
    const arrowX = startX + dx * 0.65;
    const arrowY = startY + dy * 0.65;
    const size = Math.min(8, length / 5);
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

function drawRouteMap(id, order) {
  if (!routeResult) return;
  plot(id,
    axis(routeResult.points.map(point => point.x), 'X (m)'),
    axis(routeResult.points.map(point => point.y), 'Y (m)'),
    (ctx, x, y, line) => {
      const positions = order.map((index) => [
        x(routeResult.points[index].x), y(routeResult.points[index].y),
      ]);
      line(positions, palette.water, 2);
      drawRouteDirections(ctx, positions);
      ctx.textAlign = 'left';
      for (const point of routeResult.points) {
        const px = x(point.x);
        const py = y(point.y);
        ctx.fillStyle = palette[point.kind] ?? palette.ink;
        if (point.kind === 'dock') {
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(Math.PI / 4);
          ctx.fillRect(-4, -4, 8, 8);
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(px, py, 5, 0, 2 * Math.PI);
          ctx.fill();
          if (point.kind === 'skip') {
            ctx.beginPath();
            ctx.arc(px, py, 3, 0, 2 * Math.PI);
            ctx.fillStyle = '#fbfcf9';
            ctx.fill();
          }
        }
        ctx.fillStyle = palette.ink;
        ctx.fillText(point.name, px + 8, py - 7);
      }
    }, true);
}

function axis(values, label) {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const padding = Math.max((high - low) * 0.15, 1);
  const min = low - padding;
  const max = high + padding;
  const ticks = Array.from({ length: 5 }, (_, i) => Number((min + (max - min) * i / 4).toFixed(2)));
  return { min, max, ticks, label };
}

function drawExample() {
  if (!routeResult) return;
  drawRouteMap('route-map', routeResult.order);
  const last = Math.max(1, routeResult.current.length - 1);
  plot('progress',
    { min: 0, max: last, ticks: [0, Math.round(last / 2), last], label: 'Iteration' },
    axis([...routeResult.current, ...routeResult.best], 'Distance (m)'),
    (_ctx, x, y, line) => {
      line(routeResult.current.map((distance, index) => [x(index), y(distance)]), palette.current, 2);
      line(routeResult.best.map((distance, index) => [x(index), y(distance)]), palette.water, 2);
    });
}

function renderRouteResults() {
  const initial = routeResult.current[0];
  const best = routeResult.best.at(-1);
  const saved = initial - best;
  document.querySelector('#route-metrics').replaceChildren();
  for (const [label, value] of [
    ['Starting distance', initial.toFixed(2) + ' m'],
    ['Best distance', best.toFixed(2) + ' m'],
    ['Savings', saved.toFixed(2) + ' m'],
    ['Savings (%)', (initial ? saved / initial * 100 : 0).toFixed(1) + '%'],
  ]) {
    const metric = document.createElement('div');
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = label;
    description.textContent = value;
    metric.append(term, description);
    document.querySelector('#route-metrics').append(metric);
  }
  document.querySelector('#stops').replaceChildren();
  for (const index of routeResult.order) {
    const item = document.createElement('li');
    item.textContent = routeResult.points[index].name;
    document.querySelector('#stops').append(item);
  }
  drawExample();
}

new ResizeObserver(drawExample).observe(document.querySelector('#route-map'));


function markRouteStale() {
  if (!routeResult) return;
  document.querySelector('#result-badge').textContent = 'Inputs changed · plan again';
}
const routeForm = document.querySelector('#route-form');
routeForm.addEventListener('input', markRouteStale);
routeForm.addEventListener('click', (event) => {
  if (event.target.closest('button[type="button"]')) markRouteStale();
});
