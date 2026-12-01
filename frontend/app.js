const tabs = [...document.querySelectorAll('[role="tab"]')];
const readings = [
  { name: 'soil_moisture_pct', label: 'Soil moisture (%)', min: 0, max: 100, value: 30 },
  { name: 'air_temperature_c', label: 'Air temperature (°C)', min: 10, max: 45, value: 26 },
  { name: 'hours_since_watering', label: 'Hours since watering', min: 0, max: 120, value: 48 },
];
const example = {
  points: [
    { name: 'Dock', x: 0, y: 0, kind: 'dock' },
    { name: 'A', x: 0, y: 6, kind: 'water' },
    { name: 'B', x: 8, y: 6, kind: 'water' },
    { name: 'C', x: 8, y: 0, kind: 'water' },
    { name: 'D', x: 4, y: 3, kind: 'skip' },
  ],
  order: [0, 1, 2, 3, 0],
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
    const destinations = { ArrowLeft: 1 - index, ArrowRight: 1 - index, Home: 0, End: 1 };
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
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = form.querySelector('.primary');
    submit.disabled = true;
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
      if (!response.ok) {
        throw new Error(typeof result.detail === 'string' ? result.detail : 'Check the submitted values.');
      }
      status.textContent = display(result);
    } catch (error) {
      status.textContent = error.message;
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
  const beds = [...bedTable.rows].map(valuesFrom);
  if (!beds.length) throw new Error('Add at least one plant bed.');
  if (beds.some(({ name }) => !name)) throw new Error('Enter a name for every bed.');
  if (new Set(beds.map(({ name }) => name)).size !== beds.length) throw new Error('Use a unique name for each bed.');
  if (settings.initial_temperature <= 0) throw new Error('Initial temperature must be greater than zero.');
  if (settings.cooling_rate <= 0 || settings.cooling_rate >= 1) {
    throw new Error('Cooling rate must be between zero and one.');
  }
  if (!Number.isSafeInteger(settings.random_seed)) throw new Error('Enter a valid integer seed.');
  return { ...settings, beds };
}, () => 'Route request complete.');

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

function drawExample() {
  plot('route-map',
    { min: -1, max: 10, ticks: [0, 2, 4, 6, 8, 10], label: 'X (m)' },
    { min: -1, max: 8, ticks: [0, 2, 4, 6, 8], label: 'Y (m)' },
    (ctx, x, y, line) => {
      line(example.order.map((index) => [x(example.points[index].x), y(example.points[index].y)]), palette.water, 2);
      ctx.textAlign = 'left';
      for (const point of example.points) {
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

  plot('progress',
    { min: 0, max: 5, ticks: [0, 1, 2, 3, 4, 5], label: 'Iteration' },
    { min: 24, max: 40, ticks: [24, 28, 32, 36, 40], label: 'Distance (m)' },
    (_ctx, x, y, line) => {
      line(example.current.map((distance, index) => [x(index), y(distance)]), palette.current, 2);
      line(example.best.map((distance, index) => [x(index), y(distance)]), palette.water, 2);
    });
}

const initial = example.current[0];
const best = example.best.at(-1);
const saved = initial - best;
for (const [label, value] of [
  ['Starting distance', `${initial} m`],
  ['Best distance', `${best} m`],
  ['Savings', `${saved} m`],
  ['Savings (%)', `${initial ? (saved / initial * 100).toFixed(1) : 0}%`],
]) {
  const metric = document.createElement('div');
  const term = document.createElement('dt');
  const description = document.createElement('dd');
  term.textContent = label;
  description.textContent = value;
  metric.append(term, description);
  document.querySelector('#route-metrics').append(metric);
}
for (const index of example.order) {
  const item = document.createElement('li');
  item.textContent = example.points[index].name;
  document.querySelector('#stops').append(item);
}
new ResizeObserver(drawExample).observe(document.querySelector('#route-map'));
