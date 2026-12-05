import { BenchCanvas } from './canvas.js';
import { FIBRE_BEND_LIMIT, FIBRE_ROUTE_LIMIT, fibreLocal, fibrePoints, fibreWorld, insertFibreBend } from './fibre.js';
import {
  components, categories, makeComponent, componentId, normalizeAngle, numericParameter,
  makeWavelengthOutput, MAX_WAVELENGTH_OUTPUTS, wavelengthOutputFields,
} from './library.js';
import { traceScene } from './trace.js';
import { contentBounds, escapeText as e, exportSvg, librarySymbol } from './render.js';
import { presets, presetProject } from './presets.js';
import { styles } from './styles.js';
import { icon } from './icons.js';
import { button, inspectorMarkup, simulatedMarkup, spectrumChart, tool } from './inspector.js';
import {
  benchPosition, benchSnapInterval, download, emptyRecord, fileStem, finite, formatBound, imageFromFile, normalizeProject,
  parseBound, parseSpectrum, readAutosave, writeAutosave,
} from './project.js';

const $ = (id) => document.getElementById(id);
const canvas = $('canvas');
const dialog = $('dialog');
const inspector = $('inspector-content');
const past = [];
const future = [];
const HISTORY_LIMIT = 50;
const arrowDirections = new Map([
  ['arrowleft', [-1, 0]], ['arrowright', [1, 0]],
  ['arrowup', [0, -1]], ['arrowdown', [0, 1]],
]);

let project = presetProject('folded');
let selection = { kind: 'optic', id: project.optics[1].id };
let panel = 'selection';
let tab = 'optics';
let trace = traceScene(project.optics);
let showCrop = false;
let activeTool = 'select';
let space = false;
let drag = null;
let pendingFrame = 0;
let toastTimer;
let assetTarget;
let generation = 0;
let ready = false;
let pendingSave;
let saving = false;
let latestRelease;
const currentRelease = document.querySelector('meta[name="optical-bench-release"]')?.content;

const view = new BenchCanvas(canvas, $('rulers'), $('scale'), $('zoom-level'), () => {
  if (ready) draw();
});

const selectedOptic = () => selection?.kind === 'optic' && project.optics.find((optic) => optic.id === selection.id);
const selectedPin = () => selection?.kind === 'pin' && project.pins.find((pin) => pin.id === selection.id);
const getRecord = (id) => project.records[id] ??= emptyRecord();

function toast(message, error = false) {
  const node = $('toast');
  clearTimeout(toastTimer);
  node.hidden = false;
  node.innerHTML = icon(error ? 'info' : 'check', 15) + '<span>' + e(message) + '</span>';
  toastTimer = setTimeout(() => { node.hidden = true; }, 4600);
}

function checkForRelease() {
  if (!currentRelease || document.hidden) return;
  const url = new URL('release.json', location.href);
  url.searchParams.set('check', Date.now());
  fetch(url, { cache: 'no-store' })
    .then((response) => response.ok ? response.json() : null)
    .then((release) => {
      if (typeof release?.version !== 'string' || !/^[a-f0-9]{16}$/.test(release.version)) return;
      latestRelease = release.version;
      $('release-update').hidden = latestRelease === currentRelease;
    })
    .catch(() => { /* An unavailable update check should not interrupt editing. */ });
}

function saveStatus(message, state = '') {
  $('save-status').lastElementChild.textContent = message;
  $('save-status').dataset.state = state;
  $('save-status').title = state === 'error' ? 'Download the project to keep your edits.' : 'Browser-local autosave includes lab records.';
}

async function autosave() {
  pendingSave = structuredClone(project);
  if (saving) return;
  saving = true;
  saveStatus('Saving locally…', 'working');
  while (pendingSave) {
    const snapshot = pendingSave;
    pendingSave = null;
    try {
      await writeAutosave(snapshot);
      if (!pendingSave) saveStatus('Saved locally');
    } catch {
      saveStatus('Autosave unavailable', 'error');
    }
  }
  saving = false;
}

function snapshot() {
  return { project: structuredClone(project), selection, tab };
}

function commit(previous) {
  past.push(previous);
  if (past.length > HISTORY_LIMIT) past.shift();
  future.length = 0;
  autosave();
}

function change(mutate, { full = true, retrace = true } = {}) {
  const previous = snapshot();
  mutate();
  commit(previous);
  refresh({ full, retrace });
}

function restore(from, to) {
  const previous = from.pop();
  if (!previous) return;
  to.push(snapshot());
  ({ project, selection, tab } = previous);
  generation++;
  autosave();
  refresh();
}

function replaceProject(next, message, selectedIndex = 0) {
  generation++;
  change(() => {
    project = next;
    selection = next.optics[selectedIndex] ? { kind: 'optic', id: next.optics[selectedIndex].id } : null;
    panel = 'selection';
    tab = 'optics';
    showCrop = false;
    setTool('select');
    view.fit(project);
  });
  toast(message);
}

function renderLibrary() {
  const query = $('library-search').value.trim().toLowerCase();
  $('library-items').innerHTML = categories.map((category) => {
    const items = Object.entries(components).filter(([, definition]) => definition.category === category &&
      (definition.name + ' ' + definition.model + ' ' + category).toLowerCase().includes(query));
    return items.length ? '<section class="library-group"><h3>' + e(category) + '</h3>' +
      items.map(([type, definition]) => '<button class="component-item" draggable="true" data-component="' + type +
        '" title="Drag ' + e(definition.name) + ' onto the bench or click to add" aria-label="Add ' +
        e(definition.name) + '"><span class="symbol-tile ' + type + '">' + librarySymbol(type) +
        '</span><span class="item-name">' + e(definition.name) + '</span><span class="item-grip">' +
        icon('grips', 13) + '</span></button>').join('') + '</section>' : '';
  }).join('') || '<p class="help">No matching components.</p>';
}

function syncToolbar() {
  for (const [action, active] of Object.entries({
    grid: project.settings.grid, snap: project.settings.snap, 'figure-settings': panel === 'figure',
    'tool-select': activeTool === 'select', 'tool-multi': activeTool === 'multi', 'tool-pan': activeTool === 'pan', 'tool-pin': activeTool === 'pin',
  })) {
    const control = document.querySelector('[data-action="' + action + '"]');
    control.classList.toggle('active', active);
    control.setAttribute('aria-pressed', active);
  }
  document.querySelector('[data-action="undo"]').disabled = !past.length;
  document.querySelector('[data-action="redo"]').disabled = !future.length;
  const hint = $('canvas-tool-hint');
  hint.hidden = activeTool !== 'pin' && activeTool !== 'multi';
  hint.textContent = activeTool === 'multi' ? 'Click components to add or remove them' : 'Click the bench to place a pin';
  canvas.dataset.tool = space ? 'pan' : activeTool;
}

function renderInspector(full) {
  if (full) {
    const scroll = inspector.scrollTop;
    const markup = inspectorMarkup(project, selection, panel, tab, trace, showCrop);
    $('inspector-actions').innerHTML = markup.actions;
    $('inspector-selection').innerHTML = markup.summary;
    $('inspector-tabs').innerHTML = markup.tabs;
    inspector.innerHTML = markup.content;
    inspector.scrollTop = scroll;
  } else {
    const readout = $('simulated-readout');
    const optic = selectedOptic();
    if (readout && optic) readout.innerHTML = simulatedMarkup(trace.readings[optic.id], optic);
  }
  if (panel === 'figure') {
    const toggle = inspector.querySelector('[data-key="colourByWavelength"]');
    const monochrome = styles[project.figure.style].spectral === false;
    const spectral = !monochrome && project.figure.colourByWavelength;
    toggle.disabled = monochrome;
    toggle.checked = spectral;
    toggle.closest('label').title = monochrome ? 'Available in colour styles' : 'UV and IR use false colour';
    inspector.querySelector('[data-key="rayColor"]').disabled = spectral;
    inspector.querySelector('[data-action="reset-ray"]').disabled = spectral;
  }
}

function draw() {
  view.draw(project, trace, selection, showCrop);
}

function stats() {
  const optics = project.optics.length;
  const segments = trace.segments.length;
  $('scene-stats').textContent = optics + (optics === 1 ? ' component' : ' components') + '  ·  ' +
    segments + (segments === 1 ? ' ray segment' : ' ray segments') + (trace.truncated ? ' · trace limit reached' : '');
  $('canvas-empty').hidden = optics > 0 || project.pins.length > 0;
}

function refresh({ full = true, retrace = true } = {}) {
  if (retrace) trace = traceScene(project.optics);
  syncToolbar();
  draw();
  stats();
  $('project-title').innerHTML = '<span>' + e(project.name) + '</span>' + icon('chevron', 14);
  renderInspector(full);
}

function choose(kind, id, keepTab = false) {
  const same = selection?.id === id && selection?.kind === kind;
  selection = id ? { kind, id } : null;
  panel = 'selection';
  if (!same && !keepTab) tab = 'optics';
  inspector.scrollTop = 0;
  refresh({ retrace: false });
}

function toggleOptic(id) {
  const previous = selection?.kind === 'optic' ? selection.ids ?? [selection.id] : [];
  const ids = previous.includes(id) ? previous.filter((selected) => selected !== id) : [...previous, id];
  selection = ids.length ? { kind: 'optic', id: ids.at(-1), ids } : null;
  tab = 'optics';
  showPanel('selection');
}

function nudgeOptics([horizontal, vertical]) {
  if (selection?.kind !== 'optic') return;
  const ids = selection.ids ?? [selection.id];
  const step = project.settings.snap ? benchSnapInterval(project.settings) : 0.01;
  const moves = project.optics.filter(({ id }) => ids.includes(id)).map((optic) => ({
    optic, x: horizontal ? Number((optic.x + horizontal * step).toFixed(9)) : optic.x,
    y: vertical ? Number((optic.y + vertical * step).toFixed(9)) : optic.y,
  }));
  if (!moves.length || moves.some(({ x, y }) => Math.abs(x) > 100000 || Math.abs(y) > 100000)) return;
  change(() => {
    for (const { optic, x, y } of moves) {
      optic.x = x;
      optic.y = y;
    }
  });
  const direction = horizontal ? (horizontal > 0 ? 'right' : 'left') : (vertical > 0 ? 'down' : 'up');
  const status = $('nudge-status') ?? $('coordinate-readout');
  status.textContent = 'Moved ' + moves.length +
    (moves.length === 1 ? ' component ' : ' components ') + step + ' mm ' + direction;
}

function showPanel(next) {
  panel = next;
  inspector.scrollTop = 0;
  refresh({ retrace: false });
  if (window.matchMedia('(max-width: 660px)').matches && next !== 'selection') {
    document.querySelector('.inspector').scrollIntoView({ block: 'start' });
  }
}

function setTool(next) {
  activeTool = next;
  syncToolbar();
}

const rounded = (value) => Math.round(value * 100) / 100;
const position = (value) => benchPosition(value, project.settings);

function addOptic(type, point = null) {
  if (!Object.hasOwn(components, type)) return;
  if (!point) {
    point = { ...view.center };
    const base = { ...point };
    let shift = 0;
    while (shift < 20 && project.optics.some((optic) => Math.hypot(optic.x - point.x, optic.y - point.y) < 43)) {
      shift++;
      point = { x: base.x + (shift % 4) * 48, y: base.y + Math.floor(shift / 4) * 48 };
    }
  }
  change(() => {
    const optic = makeComponent(type, position(point.x), position(point.y), project.optics);
    project.optics.push(optic);
    selection = { kind: 'optic', id: optic.id };
    panel = 'selection';
    tab = 'optics';
    setTool('select');
    inspector.scrollTop = 0;
  });
}

function duplicate() {
  const optic = selectedOptic();
  if (!optic || selection.ids?.length > 1) return;
  change(() => {
    const clone = makeComponent(optic.type, position(optic.x + 34), position(optic.y + 34), project.optics,
      { angle: optic.angle, params: optic.params, label: optic.label });
    project.optics.push(clone);
    if (Object.hasOwn(project.records, optic.id)) project.records[clone.id] = structuredClone(project.records[optic.id]);
    selection = { kind: 'optic', id: clone.id };
    panel = 'selection';
  });
  toast('Component duplicated');
}

function removeSelected() {
  if (!selection || selection.ids?.length > 1) return;
  const { kind, id } = selection;
  change(() => {
    if (kind === 'optic') {
      project.optics = project.optics.filter((optic) => optic.id !== id);
      delete project.records[id];
    } else {
      project.pins = project.pins.filter((pin) => pin.id !== id);
    }
    selection = null;
    panel = 'selection';
  });
  toast(kind === 'optic' ? 'Component deleted' : 'Pin deleted');
}

function placePin(point) {
  change(() => {
    const pin = {
      id: componentId(), x: position(point.x), y: position(point.y),
      title: 'Observation ' + (project.pins.length + 1), notes: '', include: false,
    };
    project.pins.push(pin);
    selection = { kind: 'pin', id: pin.id };
    panel = 'selection';
    setTool('select');
    inspector.scrollTop = 0;
  }, { retrace: false });
}

function openDialog(title, content, wide = false) {
  dialog.classList.toggle('wide', wide);
  dialog.innerHTML = '<div class="dialog-head"><h2 id="dialog-title">' + e(title) + '</h2>' +
    tool('close-dialog', 'Close dialog', 'close') + '</div><div class="dialog-body">' + content + '</div>';
  if (!dialog.open) dialog.showModal();
}

function openPresets() {
  const items = Object.entries(presets).map(([key, preset]) =>
    '<button class="preset-choice" data-action="load-preset" data-id="' + key + '">' + icon('layers') +
    '<div><strong>' + e(preset.name) + '</strong><p>' + e(preset.description) + '</p></div>' + icon('right', 15) + '</button>');
  openDialog('Load preset', '<div class="preset-list">' + items.join('') + '</div>' +
    '<p class="help export-description">Loading a preset replaces the current project. Undo restores it.</p>');
}

function saveProject() {
  if (document.activeElement?.matches('[data-edit]')) document.activeElement.blur();
  canvas.focus({ preventScroll: true });
  download(JSON.stringify(project, null, 2), 'application/json', fileStem(project.name) + '.optical-bench.json');
  toast('Project downloaded with lab records');
}

function openExport() {
  const svg = exportSvg(project, trace).replace(/^<\?xml[^>]*>\s*/, '');
  const description = styles[project.figure.style].name + ' · ' + project.figure.background +
    ' background · ' + project.figure.bounds.width + ' × ' + project.figure.bounds.height + ' mm bounds';
  openDialog('Export figure', '<div class="export-preview">' + svg + '</div><p class="help export-description">' +
    e(description) + '</p><div class="dialog-footer">' +
    button('edit-figure-from-export', 'Figure settings', 'sliders', 'secondary') +
    button('download-svg', 'Download SVG', 'download', 'primary') + '</div>', true);
}

function previewAsset(record, id, spectrum = false) {
  const asset = spectrum ? record.spectrum : record.images.find((image) => image.id === id);
  if (!asset) return;
  const preview = asset.kind === 'csv' ? spectrumChart(asset) :
    '<img class="asset-full" src="' + e(asset.data) + '" alt="' + e(asset.name) + '">';
  openDialog(asset.name, preview, true);
}

function openAssetPicker(kind) {
  const optic = selectedOptic();
  if (!optic) return;
  assetTarget = { id: optic.id, generation };
  $(kind + '-file').click();
}

async function attachFiles(input, spectrum) {
  const files = [...input.files];
  input.value = '';
  const target = assetTarget;
  if (!files.length || !target) return;
  try {
    let payload;
    if (spectrum) {
      const file = files[0];
      const isCSV = /\.(csv|tsv)$/i.test(file.name) || ['text/csv', 'text/tab-separated-values'].includes(file.type);
      if (isCSV && file.size > 8 * 1024 * 1024) throw new Error('Choose a spectrum CSV under 8 MB.');
      payload = isCSV ? parseSpectrum(await file.text(), file.name) : { ...await imageFromFile(file), kind: 'image' };
    } else {
      payload = await Promise.all(files.map(imageFromFile));
    }
    if (target.generation !== generation || !project.optics.some((optic) => optic.id === target.id)) {
      toast('The target component is no longer available.', true);
      return;
    }
    change(() => {
      const record = getRecord(target.id);
      if (spectrum) record.spectrum = payload;
      else record.images.push(...payload);
    }, { retrace: false });
    toast(spectrum ? 'Measured spectrum attached' : files.length === 1 ? 'Image attached' : 'Images attached');
  } catch (error) {
    toast(error.message || 'The attachment could not be read.', true);
  }
}

const actions = {
  'apply-release'() {
    if (!latestRelease || latestRelease === currentRelease) return;
    if (saving || $('save-status').dataset.state === 'error') {
      toast(saving ? 'Wait for autosave to finish, then update.' : 'Autosave is unavailable. Download the project before reloading.', true);
      return;
    }
    const url = new URL(location.href);
    url.searchParams.set('release', latestRelease);
    location.replace(url);
  },
  'open-project': () => $('project-file').click(),
  'save-project': saveProject,
  'export-figure': openExport,
  'download-svg'() {
    download(exportSvg(project, trace), 'image/svg+xml', fileStem(project.name) + '.svg');
    dialog.close();
    toast('Vector SVG downloaded');
  },
  'edit-figure-from-export'() { dialog.close(); showCrop = true; showPanel('figure'); },
  'close-dialog': () => dialog.close(),
  'project-notes': () => showPanel(panel === 'project' ? 'selection' : 'project'),
  'close-panel'() { showCrop = false; showPanel('selection'); },
  'figure-settings'() { showCrop = panel !== 'figure'; showPanel(panel === 'figure' ? 'selection' : 'figure'); },
  'tool-select': () => setTool('select'),
  'tool-multi': () => setTool(activeTool === 'multi' ? 'select' : 'multi'),
  nudge(id) {
    const direction = arrowDirections.get(id);
    if (direction) nudgeOptics(direction);
    canvas.focus({ preventScroll: true });
  },
  'tool-pan': () => setTool('pan'),
  'tool-pin': () => setTool('pin'),
  undo: () => restore(past, future),
  redo: () => restore(future, past),
  grid: () => change(() => { project.settings.grid = !project.settings.grid; }, { full: false, retrace: false }),
  snap: () => change(() => { project.settings.snap = !project.settings.snap; },
    { full: panel === 'selection' && selection?.ids?.length > 1, retrace: false }),
  'add-fibre-bend'() {
    const optic = selectedOptic();
    if (optic?.type === 'fibre' && optic.params.bends.length < FIBRE_BEND_LIMIT) {
      change(() => insertFibreBend(optic.params), { retrace: false });
    }
  },
  'remove-fibre-bend'() {
    const optic = selectedOptic();
    if (optic?.type === 'fibre' && optic.params.bends.length) {
      change(() => optic.params.bends.pop(), { retrace: false });
    }
  },
  'zoom-in'() { view.zoom(1.22); draw(); },
  'zoom-out'() { view.zoom(1 / 1.22); draw(); },
  'zoom-reset'() { view.zoom(1 / view.scale); draw(); },
  fit() { view.fit(project); draw(); },
  presets: openPresets,
  'load-preset'(key) {
    if (!Object.hasOwn(presets, key)) return;
    dialog.close();
    replaceProject(presetProject(key), 'Preset loaded', key === 'folded' ? 1 : 0);
  },
  clear() {
    if (!project.optics.length && !project.pins.length) return;
    openDialog('Clear the bench?', '<p class="help">This clears components, their lab records and annotation pins. You can restore them with Undo.</p>' +
      '<div class="dialog-footer">' + button('close-dialog', 'Cancel', '', 'secondary') +
      button('confirm-clear', 'Clear all', 'trash', 'danger') + '</div>');
  },
  'confirm-clear'() {
    dialog.close();
    generation++;
    change(() => {
      project.optics = [];
      project.records = {};
      project.pins = [];
      panel = 'selection';
      selection = null;
    });
    toast('Bench cleared');
  },
  duplicate,
  delete: removeSelected,
  'tab-optics'() { tab = 'optics'; inspector.scrollTop = 0; renderInspector(true); },
  'tab-lab'() { tab = 'lab'; inspector.scrollTop = 0; renderInspector(true); },
  'select-pin': (id) => choose('pin', id),
  'add-wavelength-output'() {
    const optic = selectedOptic();
    const outputs = optic?.params.outputs;
    if (!outputs || outputs.length >= MAX_WAVELENGTH_OUTPUTS) return;
    const input = trace.readings[optic.id].spectrum.keys().next().value;
    change(() => outputs.push(makeWavelengthOutput(input ? { inputWavelength: input, wavelength: input / 2 } : {})));
    inspector.querySelector('[data-edit="wavelength-output"][data-key="wavelength"][data-id="' +
      (outputs.length - 1) + '"]').focus();
  },
  'remove-wavelength-output'(id) {
    const outputs = selectedOptic()?.params.outputs;
    const index = Number(id);
    if (outputs?.[index]) change(() => outputs.splice(index, 1));
  },
  'add-measurement'() {
    const optic = selectedOptic();
    if (!optic) return;
    const id = componentId();
    change(() => getRecord(optic.id).measurements.push({ id, name: '', value: '', unit: '', date: '' }),
      { retrace: false });
    inspector.querySelector('[data-edit="measurement"][data-id="' + id + '"]').focus();
  },
  'remove-measurement'(id) {
    const record = project.records[selectedOptic()?.id];
    if (record) change(() => { record.measurements = record.measurements.filter((item) => item.id !== id); }, { retrace: false });
  },
  'add-images': () => openAssetPicker('attachment'),
  'add-spectrum': () => openAssetPicker('spectrum'),
  'remove-image'(id) {
    const record = project.records[selectedOptic()?.id];
    if (record) change(() => { record.images = record.images.filter((item) => item.id !== id); }, { retrace: false });
  },
  'remove-spectrum'() {
    const record = project.records[selectedOptic()?.id];
    if (record) change(() => { record.spectrum = null; }, { retrace: false });
  },
  'preview-image'(id) {
    const record = project.records[selectedOptic()?.id];
    if (record) previewAsset(record, id);
  },
  'preview-spectrum'() {
    const record = project.records[selectedOptic()?.id];
    if (record) previewAsset(record, null, true);
  },
  'reset-ray': () => change(() => { project.figure.rayColor = ''; }, { retrace: false }),
  'fit-crop': () => change(() => { project.figure.bounds = contentBounds(project, true); showCrop = true; }, { retrace: false }),
};

function formEdit(input) {
  const { edit, key, id } = input.dataset;
  const optic = selectedOptic();
  const pin = selectedPin();
  const record = optic && project.records[optic.id];
  let value = input.type === 'checkbox' ? input.checked : input.value;
  let target;
  let retrace = false;

  switch (edit) {
    case 'view':
      showCrop = value;
      draw();
      return;
    case 'optic':
      target = optic;
      retrace = ['x', 'y', 'angle'].includes(key);
      if (key === 'angle') value = normalizeAngle(finite(value, optic.angle, -1e9, 1e9));
      if (key === 'x' || key === 'y') value = finite(value, optic[key]);
      if (key === 'name') value = value.trim() || optic.name;
      break;
    case 'parameter': {
      target = optic.params;
      retrace = true;
      const parameter = components[optic.type].parameters.find((item) => item.key === key);
      if (parameter.kind !== 'flag') value = value === '' ? target[key] : numericParameter(parameter, value);
      if (optic.type === 'aperture' && key === 'opening') value = Math.min(value, target.diameter);
      break;
    }
    case 'wavelength-output': {
      target = optic.params.outputs[Number(id)];
      retrace = true;
      const parameter = wavelengthOutputFields.find((item) => item.key === key);
      value = value === '' && !parameter.optional ? target[key] : numericParameter(parameter, value);
      break;
    }
    case 'record': target = record; break;
    case 'property': target = record?.properties; break;
    case 'measurement': target = record?.measurements.find((item) => item.id === id); break;
    case 'spectrum': target = record?.spectrum; break;
    case 'project':
      target = project;
      if (key === 'name') value = value.trim() || project.name;
      break;
    case 'settings':
      target = project.settings;
      if (key === 'gridSize') value = finite(value, target[key], 1, 1000);
      break;
    case 'pin':
      target = pin;
      if (key === 'x' || key === 'y') value = finite(value, pin[key]);
      if (key === 'title') value = value.trim() || pin.title;
      break;
    case 'figure':
      target = project.figure;
      if (key === 'rayWidth') value = finite(value, target[key], .25, 10);
      break;
    case 'bounds':
      target = project.figure.bounds;
      value = parseBound(value, target[key], key, project.settings.gridMode);
      break;
    default: return;
  }

  if (input.type !== 'checkbox') {
    input.value = edit === 'bounds' ? formatBound(value, project.settings.gridMode) : value ?? '';
  }
  if (target?.[key] === value || (!target && value === '')) return;
  change(() => {
    if (!target && edit === 'record') target = getRecord(optic.id);
    if (!target && edit === 'property') target = getRecord(optic.id).properties;
    target[key] = value;
    if (edit === 'parameter' && optic.type === 'aperture' && key === 'diameter' && optic.params.opening > value) {
      optic.params.opening = value;
      inspector.querySelector('[data-key="opening"]').value = value;
    }
    if (edit === 'figure' && key === 'style') {
      project.figure.rayColor = '';
      inspector.querySelector('[data-key="rayColor"]').value = styles[value].ray;
    }
  }, { full: edit === 'settings' && key === 'gridMode', retrace });

  if ((edit === 'optic' && key === 'name') || (edit === 'pin' && key === 'title')) {
    $('inspector-selection').querySelector('strong').textContent = value;
  }
  if (edit === 'spectrum' && target.kind === 'csv') {
    inspector.querySelector('[data-action="preview-spectrum"]').innerHTML = spectrumChart(target);
  }
}

function updateDragFields() {
  const optic = selectedOptic();
  const pin = selectedPin();
  for (const field of inspector.querySelectorAll('[data-edit="optic"], [data-edit="pin"]')) {
    const { edit, key } = field.dataset;
    if (['x', 'y', 'angle'].includes(key)) field.value = (edit === 'optic' ? optic : pin)[key];
  }
  if (optic?.type === 'fibre') {
    for (const key of ['outputX', 'outputY']) {
      const field = inspector.querySelector('[data-edit="parameter"][data-key="' + key + '"]');
      if (field) field.value = optic.params[key];
    }
  }
}

function drawDrag() {
  pendingFrame = 0;
  if (drag?.mode === 'pan') {
    draw();
    return;
  }
  trace = traceScene(project.optics);
  draw();
  stats();
  renderInspector(false);
  updateDragFields();
}

function moveFibreHandle(drag, dx, dy) {
  const { item, initial, fibre } = drag;
  const point = { x: position(fibre.start.x + dx), y: position(fibre.start.y + dy) };
  const offset = fibreLocal(initial, point);
  const coordinate = (value) => finite(rounded(value), 0, -FIBRE_ROUTE_LIMIT, FIBRE_ROUTE_LIMIT);
  const output = { x: fibre.params.outputX, y: fibre.params.outputY };
  if (fibre.index === 0) {
    item.x = point.x;
    item.y = point.y;
    item.params.outputX = coordinate(output.x - offset.x);
    item.params.outputY = coordinate(output.y - offset.y);
    item.params.bends = fibre.params.bends.map(({ x, y }) => ({
      x: coordinate(x - offset.x), y: coordinate(y - offset.y),
    }));
  } else if (fibre.index > fibre.params.bends.length) {
    item.params.outputX = coordinate(offset.x);
    item.params.outputY = coordinate(offset.y);
  } else {
    item.params.bends[fibre.index - 1] = { x: coordinate(offset.x), y: coordinate(offset.y) };
  }
}

canvas.addEventListener('pointerdown', (event) => {
  if (!ready || event.button > 1 || drag) return;
  const start = view.fromClient(event.clientX, event.clientY);
  const fibrePoint = event.target.closest('[data-fibre-point]')?.dataset;
  const hitOptic = fibrePoint?.fibreOptic ?? event.target.closest('[data-optic]')?.dataset.optic;
  const hitPin = event.target.closest('[data-pin]')?.dataset.pin;
  const rotation = event.target.closest('[data-rotate]')?.dataset.rotate;
  const pan = event.button === 1 || space || activeTool === 'pan';
  // Commit a focused field before the inspector changes or a drag starts.
  if (document.activeElement?.matches('[data-edit]')) document.activeElement.blur();
  canvas.focus({ preventScroll: true });
  if (!pan && activeTool === 'pin') {
    event.preventDefault();
    placePin(start);
    return;
  }
  if (!pan && !hitOptic && !hitPin && !rotation) {
    choose(null, null);
    return;
  }
  event.preventDefault();
  if (!pan && (event.shiftKey || activeTool === 'multi') && hitOptic && !fibrePoint && !rotation && !hitPin) {
    toggleOptic(hitOptic);
    return;
  }
  if (!pan) choose(hitPin ? 'pin' : 'optic', hitPin || rotation || hitOptic, true);
  const item = selectedOptic() || selectedPin();
  const mode = pan ? 'pan' : fibrePoint ? 'fibre' : rotation ? 'rotate' : hitPin ? 'pin-move' : 'move';
  drag = {
    pointer: event.pointerId, mode, start, before: pan ? null : snapshot(), item,
    initial: pan ? { ...view.center } : { x: item.x, y: item.y, angle: item.angle },
    client: { x: event.clientX, y: event.clientY }, moved: false,
  };
  if (mode === 'fibre') {
    const index = Number(fibrePoint.fibrePoint);
    drag.fibre = { index, params: structuredClone(item.params), start: fibreWorld(item, fibrePoints(item.params)[index]) };
  }
  canvas.dataset.drag = mode;
  canvas.setPointerCapture(event.pointerId);
});

canvas.addEventListener('pointermove', (event) => {
  if (!ready) return;
  const point = view.fromClient(event.clientX, event.clientY);
  $('coordinate-readout').textContent = 'X ' + point.x.toFixed(1) + '  ·  Y ' + point.y.toFixed(1) + ' mm';
  if (!drag || drag.pointer !== event.pointerId) return;
  const { initial, client, start, item, mode } = drag;
  const dx = event.clientX - client.x;
  const dy = event.clientY - client.y;
  if (!drag.moved && Math.hypot(dx, dy) < 2) return;
  drag.moved = true;
  if (mode === 'pan') {
    view.center = { x: initial.x - dx / view.scale, y: initial.y - dy / view.scale };
  } else if (mode === 'fibre') {
    moveFibreHandle(drag, dx / view.scale, dy / view.scale);
  } else if (mode === 'rotate') {
    const angle = Math.atan2(point.y - item.y, point.x - item.x) - Math.atan2(start.y - item.y, start.x - item.x);
    const degrees = initial.angle + angle * 180 / Math.PI;
    item.angle = normalizeAngle(event.shiftKey ? rounded(degrees) : Math.round(degrees / 5) * 5);
  } else {
    item.x = position(initial.x + dx / view.scale);
    item.y = position(initial.y + dy / view.scale);
  }
  if (!pendingFrame) pendingFrame = requestAnimationFrame(drawDrag);
});

function finishDrag(event, cancel = false) {
  if (!drag || drag.pointer !== event.pointerId) return;
  if (pendingFrame) cancelAnimationFrame(pendingFrame);
  pendingFrame = 0;
  const { mode, item, before, initial } = drag;
  const routeChanged = mode === 'fibre' &&
    JSON.stringify(fibrePoints(item.params)) !== JSON.stringify(fibrePoints(drag.fibre.params));
  const modified = mode !== 'pan' &&
    (item.x !== initial.x || item.y !== initial.y || item.angle !== initial.angle || routeChanged);
  drag = null;
  delete canvas.dataset.drag;
  if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  if (cancel && before) project = before.project;
  else if (modified) commit(before);
  refresh({ full: cancel, retrace: mode !== 'pan' });
  if (!cancel && modified) updateDragFields();
}

canvas.addEventListener('pointerup', (event) => finishDrag(event));
canvas.addEventListener('pointercancel', (event) => finishDrag(event, true));
canvas.addEventListener('lostpointercapture', (event) => finishDrag(event, true));
canvas.addEventListener('pointerleave', () => { if (!drag) $('coordinate-readout').textContent = 'mm · °'; });
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  if (!ready || drag) return;
  const unit = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? 100 : 1;
  view.zoom(Math.exp(-Math.max(-200, Math.min(200, event.deltaY * unit)) * .002), view.fromClient(event.clientX, event.clientY));
  draw();
}, { passive: false });

const DRAG_TYPE = 'application/x-optical-bench-component';
$('library-items').addEventListener('dragstart', (event) => {
  const item = event.target.closest('[data-component]');
  if (!item) return;
  event.dataTransfer.setData(DRAG_TYPE, item.dataset.component);
  event.dataTransfer.effectAllowed = 'copy';
});
$('library-items').addEventListener('dragend', () => $('canvas-wrap').classList.remove('drop-ready'));
$('canvas-wrap').addEventListener('dragover', (event) => {
  if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
  $('canvas-wrap').classList.add('drop-ready');
});
$('canvas-wrap').addEventListener('dragleave', (event) => {
  if (!event.currentTarget.contains(event.relatedTarget)) $('canvas-wrap').classList.remove('drop-ready');
});
$('canvas-wrap').addEventListener('drop', (event) => {
  const type = event.dataTransfer.getData(DRAG_TYPE);
  if (!type) return;
  event.preventDefault();
  $('canvas-wrap').classList.remove('drop-ready');
  if (ready) addOptic(type, view.fromClient(event.clientX, event.clientY));
});

$('library-search').addEventListener('input', renderLibrary);
$('project-file').addEventListener('change', async (event) => {
  const input = event.target;
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  try {
    const next = normalizeProject(JSON.parse(await file.text()));
    replaceProject(next, 'Project opened with lab records');
  } catch (error) {
    toast(error instanceof SyntaxError ? 'This file is not a readable project JSON.' : error.message, true);
  }
});
$('attachment-file').addEventListener('change', (event) => attachFiles(event.target, false));
$('spectrum-file').addEventListener('change', (event) => attachFiles(event.target, true));
inspector.addEventListener('change', (event) => { if (event.target.dataset.edit) formEdit(event.target); });

document.addEventListener('click', (event) => {
  if (!ready || drag) return;
  const component = event.target.closest('[data-component]');
  if (component) {
    addOptic(component.dataset.component);
    return;
  }
  const control = event.target.closest('button[data-action]');
  if (control && !control.disabled) actions[control.dataset.action]?.(control.dataset.id);
});

document.addEventListener('keydown', (event) => {
  if (!ready || drag || dialog.open) return;
  const editing = event.target.matches('input, textarea, select, [contenteditable]');
  const command = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  if (command && key === 's') {
    event.preventDefault();
    saveProject();
    return;
  }
  if (editing) {
    if (event.key === 'Enter' && event.target.matches('input[data-edit]:not([type="checkbox"])')) event.target.blur();
    return;
  }
  if (command && ['z', 'y', 'd'].includes(key)) {
    event.preventDefault();
    if (key === 'd') duplicate();
    else if (key === 'y' || event.shiftKey) actions.redo();
    else actions.undo();
    return;
  }
  if (command || event.altKey) return;
  const direction = arrowDirections.get(key);
  if (direction && selection?.kind === 'optic') {
    event.preventDefault();
    nudgeOptics(direction);
    return;
  }
  if (event.code === 'Space' && !event.target.closest('button')) {
    event.preventDefault();
    space = true;
    syncToolbar();
  }
  if (key === 'delete' || key === 'backspace') { event.preventDefault(); removeSelected(); }
  if (key === 'escape') { setTool('select'); choose(null, null); }
  if (key === 'v') setTool('select');
  if (key === 'h') setTool('pan');
  if (key === 'p') setTool('pin');
  if (key === 'f') actions.fit();
  if (key === '+' || key === '=') actions['zoom-in']();
  if (key === '-') actions['zoom-out']();
});

function releaseSpace() {
  if (!space) return;
  space = false;
  syncToolbar();
}
document.addEventListener('keyup', (event) => { if (event.code === 'Space') releaseSpace(); });
window.addEventListener('blur', releaseSpace);

for (const element of document.querySelectorAll('[data-icon]')) element.innerHTML = icon(element.dataset.icon);
renderLibrary();

try {
  const localProject = await readAutosave();
  if (localProject) {
    project = localProject;
    const first = project.optics.find((optic) => optic.name === 'Mirror 1') ?? project.optics[0];
    selection = first ? { kind: 'optic', id: first.id } : null;
    saveStatus('Saved locally');
  } else {
    autosave();
  }
} catch {
  saveStatus('Autosave unavailable', 'error');
}
ready = true;
view.fit(project);
refresh();

if (currentRelease) {
  checkForRelease();
  document.addEventListener('visibilitychange', checkForRelease);
  window.addEventListener('focus', checkForRelease);
  window.setInterval(checkForRelease, 120000);
}
