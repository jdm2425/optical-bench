import { FIBRE_BEND_LIMIT } from './fibre.js';
import { components, labelPositions, MAX_WAVELENGTH_OUTPUTS, wavelengthOutputFields } from './library.js';
import { styles, wavelengthColour } from './styles.js';
import { escapeText as e, librarySymbol } from './render.js';
import { benchSnapInterval, emptyRecord, formatBound, inchSnapOptions } from './project.js';
import { icon } from './icons.js';

const titleCase = (value) => value[0].toUpperCase() + value.slice(1);
const section = (label, contents) => '<section class="inspector-section">' +
  (label ? '<h3 class="section-title">' + label + '</h3>' : '') + contents + '</section>';
const row = (label, action) => '<div class="section-row"><h3 class="section-title">' + label + '</h3>' + action + '</div>';
const group = (contents, extra = '') => '<div class="field-grid ' + extra + '">' + contents + '</div>';
const data = (scope, key, id = '') =>
  'data-edit="' + scope + '" data-key="' + key + '"' + (id ? ' data-id="' + e(id) + '"' : '');

function field(label, value, edit, options = {}) {
  const { type = 'text', unit = '', placeholder = '', extra = '', length = 300 } = options;
  return '<label class="field"><span>' + label + '</span><span class="field-input' + (unit ? ' has-unit' : '') +
    '"><input ' + edit + ' type="' + type + '" value="' + e(value) + '"' +
    (type === 'text' ? ' maxlength="' + length + '"' : '') +
    (placeholder ? ' placeholder="' + e(placeholder) + '"' : '') + ' ' + extra + '>' +
    (unit ? '<span class="unit">' + unit + '</span>' : '') + '</span></label>';
}

const numeric = (label, value, edit, unit, range = {}) =>
  field(label, value, edit, { type: 'number', unit, placeholder: range.placeholder,
    extra: 'step="' + (range.step ?? 'any') + '"' + (range.min !== undefined ? ' min="' + range.min + '"' : '') +
      (range.max !== undefined ? ' max="' + range.max + '"' : '') });
const select = (label, value, edit, options) => '<label class="field"><span>' + label + '</span><select ' + edit + '>' +
  options.map(([key, name]) => '<option value="' + e(key) + '"' + (key === value ? ' selected' : '') +
    '>' + e(name) + '</option>').join('') + '</select></label>';
const check = (label, value, edit) => '<label class="check-row"><input type="checkbox" ' + edit +
  (value ? ' checked' : '') + '><span>' + label + '</span></label>';
const textarea = (label, value, edit, placeholder) => '<label class="field"><span>' + label +
  '</span><textarea maxlength="50000" ' + edit + ' placeholder="' + e(placeholder) + '">' + e(value) + '</textarea></label>';

export function tool(action, label, glyph, extra = '', id = '') {
  return '<button class="tool ' + extra + '" data-action="' + action + '" aria-label="' + label +
    '" title="' + label + '"' + (id ? ' data-id="' + e(id) + '"' : '') + '>' + icon(glyph) + '</button>';
}

export function button(action, label, glyph = '', extra = 'secondary mini-button', id = '') {
  return '<button class="button ' + extra + '" data-action="' + action + '"' +
    (id ? ' data-id="' + e(id) + '"' : '') + '>' + (glyph ? icon(glyph) : '') + label + '</button>';
}

function selectionCard(name, type, tile, css) {
  return '<div class="selection-card"><span class="symbol-tile ' + css + '">' + tile +
    '</span><div><strong>' + e(name) + '</strong><p>' + e(type) + '</p></div></div>';
}

function tabs(active) {
  return ['optics', 'lab'].map((tab) => '<button class="inspector-tab' + (tab === active ? ' active' : '') +
    '" data-action="tab-' + tab + '" aria-pressed="' + (tab === active) + '">' +
    (tab === 'optics' ? 'Optics' : 'Lab record') + '</button>').join('');
}

const simulatedNumber = new Intl.NumberFormat('en-GB', { maximumSignificantDigits: 5 });

function spectralReadout(label, spectrum) {
  if (!spectrum?.size) return '';
  const lines = [...spectrum].sort(([a], [b]) => a - b).map(([wavelength, power]) =>
    '<div><dt><i style="background:' + wavelengthColour(wavelength) + '"></i>' +
    simulatedNumber.format(wavelength) + ' nm</dt><dd>' + simulatedNumber.format(power) + ' mW</dd></div>').join('');
  return '<div class="sim-spectrum"><h4>' + label + '</h4><dl>' + lines + '</dl></div>';
}

export function simulatedMarkup(reading, optic) {
  let fibreStatus = '';
  if (optic?.type === 'fibre') {
    const output = [...(reading?.outputSpectrum?.values() ?? [])].reduce((total, power) => total + power, 0);
    const message = !optic.params.traceFibre
      ? 'Fibre tracing is off. Enable Trace ideal transmission under Fibre routing.'
      : !reading?.hits
        ? 'No rays reach the input. Aim a beam into the input connector along its rotation direction. Increase Input opening if needed.'
        : output > 0
          ? simulatedNumber.format(output) + ' mW leaves the output connector.'
          : 'Rays reach the input, but no power leaves the output. Check the transmission setting.';
    fibreStatus = '<p class="help fibre-status">' + e(message) + '</p>';
  }
  const power = simulatedNumber.format(reading?.power ?? 0);
  return '<div class="sim-readout"><div class="sim-stat"><span>Incident power</span><strong>' + power +
    ' <small>mW</small></strong></div><div class="sim-stat"><span>Ray hits</span><strong>' + (reading?.hits ?? 0) +
    '</strong></div></div>' + spectralReadout('Incident wavelengths', reading?.spectrum) +
    spectralReadout('Outgoing wavelengths', reading?.outputSpectrum) + fibreStatus;
}

function wavelengthOutputs(outputs) {
  const items = outputs.map((output, index) => {
    const fields = wavelengthOutputFields.map((spec) =>
      numeric(spec.label, output[spec.key], data('wavelength-output', spec.key, String(index)), spec.unit, spec));
    return '<div class="measurement wavelength-output">' + group(fields[0] + fields[1]) +
      '<div class="wavelength-output-footer">' + fields[2] +
      tool('remove-wavelength-output', 'Remove wavelength output', 'trash', 'remove', String(index)) + '</div></div>';
  });
  const add = outputs.length < MAX_WAVELENGTH_OUTPUTS ? button('add-wavelength-output', 'Add output', 'plus') : '';
  const instructions = outputs.length
    ? 'Conversion is a share of transmitted power. A blank input matches any wavelength. Matching totals above 100% are scaled proportionally.'
    : 'Add a wavelength to model collinear nonlinear conversion.';
  return section('', row('Wavelength outputs', add) + '<p class="help">' + instructions + '</p>' + items.join(''));
}

function fibreRouting(params) {
  const bendButton = (action, label, disabled) =>
    '<button class="button secondary mini-button" data-action="' + action + '"' +
    (disabled ? ' disabled' : '') + '>' + label + '</button>';
  return section('Fibre routing',
    '<p class="help">Drag the filled handles to move the endpoints and the white handles to shape the cable. At 0°, aim a beam from the left into the input at X/Y.</p>' +
    '<div class="figure-action-row">' +
    bendButton('add-fibre-bend', 'Add bend', params.bends.length >= FIBRE_BEND_LIMIT) +
    bendButton('remove-fibre-bend', 'Remove last bend', !params.bends.length) + '</div>' +
    check('Trace ideal transmission', params.traceFibre, data('parameter', 'traceFibre')));
}

function opticsContent(optic, definition, trace) {
  const parameters = definition.parameters.filter((spec) => spec.kind === 'number').map((spec) =>
    numeric(spec.label, optic.params[spec.key], data('parameter', spec.key), spec.unit, spec));
  const model = '<div class="model-card"><h3>' + icon('live', 15) + e(definition.model) + '</h3><p>' +
    e(definition.description) + '</p></div>';
  const transform = group(
    numeric('X position', optic.x, data('optic', 'x'), 'mm') +
    numeric('Y position', optic.y, data('optic', 'y'), 'mm')) +
    group(numeric('Rotation', optic.angle, data('optic', 'angle'), '°') +
      select('Label position', optic.label, data('optic', 'label'),
        [['default', 'Figure default'], ...labelPositions.map((value) => [value, titleCase(value)]), ['hidden', 'Hidden']]));
  return section('Component', field('Name', optic.name, data('optic', 'name'), { length: 120 })) +
    section('Position & angle', transform +
      '<p class="help">Drag the rotation handle to snap to 5°. Hold Shift for free rotation.</p>' +
      '<p class="help">Shift-click to select multiple components. Use the arrow keys to move the selection.</p>') +
    (optic.type === 'fibre' ? fibreRouting(optic.params) : '') +
    section('Optical parameters', group(parameters.join(''))) +
    (optic.params.outputs ? wavelengthOutputs(optic.params.outputs) : '') +
    section('Ray model', model) +
    (definition.behavior === 'emit' ? '' : section('Simulated readout',
      '<div id="simulated-readout">' + simulatedMarkup(trace.readings[optic.id], optic) + '</div>'));
}

function measurementMarkup(measurement) {
  const edit = (key) => data('measurement', key, measurement.id);
  return '<div class="measurement"><div class="measurement-head">' +
    field('Name', measurement.name, edit('name'), { placeholder: 'e.g. Input power', length: 200 }) +
    tool('remove-measurement', 'Remove measurement', 'trash', 'remove', measurement.id) + '</div>' +
    group(field('Value', measurement.value, edit('value'), { placeholder: 'e.g. 4.25', length: 200 }) +
      field('Unit', measurement.unit, edit('unit'), { placeholder: 'e.g. mW', length: 80 })) +
    '<div class="spectrum-fields">' + field('Measurement date', measurement.date, edit('date'), { type: 'date' }) + '</div></div>';
}

function assetMeta(asset, remove, label) {
  return '<div class="asset-meta"><span title="' + e(asset.name) + '">' + e(asset.name) + '</span>' +
    tool(remove, label, 'trash', 'remove', asset.id) + '</div>';
}

function imageMarkup(asset, spectrum = false) {
  return '<div class="asset' + (spectrum ? ' spectrum' : '') + '"><button class="asset-preview" data-action="' +
    (spectrum ? 'preview-spectrum' : 'preview-image') + '" data-id="' + e(asset.id) + '" aria-label="Preview ' +
    e(asset.name) + '"><img src="' + e(asset.data) + '" alt="' + e(asset.name) + '"></button>' +
    assetMeta(asset, spectrum ? 'remove-spectrum' : 'remove-image', spectrum ? 'Remove spectrum' : 'Remove image') + '</div>';
}

export function spectrumChart(spectrum) {
  const { points, xLabel, xUnit, yLabel, yUnit } = spectrum;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of points) {
    minX = Math.min(x, minX);
    maxX = Math.max(x, maxX);
    minY = Math.min(y, minY);
    maxY = Math.max(y, maxY);
  }
  const scale = (value, low, high) => low === high ? .5 : (value / 2 - low / 2) / (high / 2 - low / 2);
  const line = points.map(([x, y]) =>
    (67 + 309 * scale(x, minX, maxX)).toFixed(2) + ',' + (157 - 130 * scale(y, minY, maxY)).toFixed(2)).join(' ');
  const tick = (value) => new Intl.NumberFormat('en-GB', {
    maximumSignificantDigits: 4, notation: Math.abs(value) >= 10000 || (value && Math.abs(value) < .001) ? 'scientific' : 'standard',
    useGrouping: false,
  }).format(value);
  const axis = (label, unit) => e(label + (unit ? ' (' + unit + ')' : ''));
  return '<svg class="chart" viewBox="0 0 404 217" role="img" aria-label="Measured spectrum plot" ' +
    'xmlns="http://www.w3.org/2000/svg" font-family="Arial, sans-serif">' +
    '<path d="M67 27H376M67 70H376M67 113H376M67 157H376" fill="none" stroke="#edf0f7"/>' +
    '<path d="M67 27V157H376" fill="none" stroke="#7b869c"/>' +
    '<polyline fill="none" stroke="#7548e9" stroke-width="2" stroke-linejoin="round" points="' + line + '"/>' +
    '<g font-size="11" fill="#526078"><text x="62" y="31" text-anchor="end">' + tick(maxY) +
    '</text><text x="62" y="157" text-anchor="end">' + tick(minY) + '</text><text x="67" y="174" text-anchor="middle">' +
    tick(minX) + '</text><text x="376" y="174" text-anchor="middle">' + tick(maxX) +
    '</text></g><g font-size="13" fill="#34415a" text-anchor="middle"><text x="221" y="199">' +
    axis(xLabel, xUnit) + '</text><text transform="translate(16 92) rotate(-90)">' + axis(yLabel, yUnit) +
    '</text></g></svg>';
}

function csvMarkup(spectrum) {
  const edit = (key) => data('spectrum', key);
  return '<div class="asset spectrum"><button class="asset-preview" data-action="preview-spectrum" aria-label="Expand measured spectrum">' +
    spectrumChart(spectrum) + '</button>' + assetMeta(spectrum, 'remove-spectrum', 'Remove spectrum') + '</div>' +
    '<div class="spectrum-fields">' +
    group(field('X axis', spectrum.xLabel, edit('xLabel'), { length: 80 }) + field('X unit', spectrum.xUnit, edit('xUnit'), { length: 40 })) +
    group(field('Y axis', spectrum.yLabel, edit('yLabel'), { length: 80 }) + field('Y unit', spectrum.yUnit, edit('yUnit'), { length: 40 })) +
    '</div>';
}

function recordContent(optic, definition, project) {
  const record = project.records[optic.id] ?? emptyRecord();
  return (definition.recordFields ? section(e(definition.name) + ' specifications', definition.recordFields.map((spec) =>
    field(spec.label, record.properties[spec.key] ?? '', data('property', spec.key),
      { placeholder: spec.placeholder, unit: spec.unit })).join('')) : '') +
    section('', textarea('Component notes', record.notes, data('record', 'notes'), 'Record alignment, mounting or other observations…')) +
    section('', row('Measured values', button('add-measurement', 'Add value', 'plus')) +
      (record.measurements.length ? record.measurements.map(measurementMarkup).join('') :
        '<p class="help">Add a measured value with its unit and date.</p>')) +
    section('', row('Measured spectrum', button('add-spectrum', record.spectrum ? 'Replace' : 'Attach', 'chart')) +
      (record.spectrum?.kind === 'image' ? imageMarkup(record.spectrum, true) : record.spectrum?.kind === 'csv' ?
        csvMarkup(record.spectrum) : '<p class="help">Attach an image or a two-column CSV.</p>')) +
    section('', row('Image attachments', button('add-images', 'Attach', 'image')) +
      (record.images.length ? '<div class="asset-grid">' + record.images.map((asset) => imageMarkup(asset)).join('') + '</div>' :
        '<p class="help">Attach photos of the optic or its mount.</p>'));
}

const gridTypeField = (settings) => select('Grid type', settings.gridMode, data('settings', 'gridMode'),
  [['inch', '1-inch bolt holes'], ['metric', 'Metric grid']]);

function figureContent(project, cropVisible) {
  const figure = project.figure;
  const edit = (key) => data('figure', key);
  const { gridMode } = project.settings;
  const boundsUnit = gridMode === 'inch' ? 'in' : 'mm';
  const boundField = (label, key, range) => numeric(label, formatBound(figure.bounds[key], gridMode),
    data('bounds', key), boundsUnit, range);
  const styleOptions = Object.entries(styles).map(([key, style]) => [key, style.name]);
  return section('Appearance',
    select('Style package', figure.style, edit('style'), styleOptions) +
    '<a href="component-library-credits.html" target="_blank" rel="noopener">ComponentLibrary 2D credits and licence</a>' +
    select('Background', figure.background, edit('background'), [['white', 'White'], ['transparent', 'Transparent']])) +
    section('Rays',
      group(field('Uniform ray colour', figure.rayColor || styles[figure.style].ray, edit('rayColor'), { type: 'color' }) +
        numeric('Stroke width', figure.rayWidth, edit('rayWidth'), '', { min: .25, max: 10 })) +
      select('Line style', figure.rayPattern, edit('rayPattern'), [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']]) +
      check('Colour rays by wavelength', figure.colourByWavelength, edit('colourByWavelength')) +
      check('Show beam arrows', figure.arrows, edit('arrows')) +
      '<div class="figure-action-row">' + button('reset-ray', 'Use style colour') + '</div>') +
    section('Component labels',
      select('Default placement', figure.labelPosition, edit('labelPosition'),
        labelPositions.map((value) => [value, titleCase(value)])) + check('Show labels', figure.labels, edit('labels'))) +
    section('Figure bounds',
      gridTypeField(project.settings) +
      group(boundField('Origin X', 'x') + boundField('Origin Y', 'y')) +
      group(boundField('Width', 'width', { min: formatBound(1, gridMode) }) +
        boundField('Height', 'height', { min: formatBound(1, gridMode) })) +
      check('Show bounds on bench', cropVisible, data('view', 'crop')) +
      '<div class="figure-action-row">' + button('fit-crop', 'Fit to content', 'crop') +
      button('export-figure', 'Preview SVG', 'export') + '</div>');
}

export function inspectorMarkup(project, selection, panel, tab, trace, showCrop) {
  const optic = selection?.kind === 'optic' && project.optics.find((item) => item.id === selection.id);
  const pin = selection?.kind === 'pin' && project.pins.find((item) => item.id === selection.id);
  const projectTool = tool('project-notes', 'Project notes', 'notes');
  if (panel === 'figure') return {
    actions: projectTool + tool('close-panel', 'Close figure settings', 'close'),
    summary: selectionCard('Figure settings', 'Publication SVG', icon('sliders'), 'utility'), tabs: '',
    content: figureContent(project, showCrop),
  };
  if (panel === 'project') return {
    actions: tool('close-panel', 'Close project notes', 'close'),
    summary: selectionCard('Project notes', 'Lab notebook', icon('notes'), 'utility'), tabs: '',
    content: section('', field('Project name', project.name, data('project', 'name'), { length: 120 }) +
      textarea('Notes', project.notes, data('project', 'notes'), 'Record the setup, purpose or alignment procedure…')) +
      section('Bench grid',
        gridTypeField(project.settings) +
        (project.settings.gridMode === 'inch'
          ? select('Snap interval', project.settings.inchSnap, data('settings', 'inchSnap'), inchSnapOptions)
          : numeric('Snap interval', project.settings.gridSize, data('settings', 'gridSize'), 'mm', { min: 1, max: 1000 }))) +
      section('Location notes', project.pins.length ?
        project.pins.map((item) => button('select-pin', e(item.title), 'pin', 'bare', item.id)).join(' ') :
        '<p class="help">Use the pin tool to attach a note to a bench location.</p>'),
  };
  if (selection?.kind === 'optic' && selection.ids?.length > 1) {
    const step = project.settings.snap ? benchSnapInterval(project.settings) : 0.01;
    return {
      actions: projectTool,
      summary: selectionCard(selection.ids.length + ' components selected', 'Group selection', icon('pointer'), 'utility'),
      tabs: '',
      content: section('', '<div class="figure-action-row" aria-label="Move selected components">' +
        [['left', '←'], ['up', '↑'], ['down', '↓'], ['right', '→']].map(([direction, arrow]) =>
          '<button class="button secondary mini-button" data-action="nudge" data-id="arrow' + direction +
          '" aria-label="Move ' + direction + '">' + arrow + '</button>').join('') + '</div>' +
        '<p class="help">Step: ' + step + ' mm. Turn on Snap for larger steps. Shift-click to add or remove a component.</p>' +
        '<output id="nudge-status" class="help" aria-live="polite"></output>'),
    };
  }
  if (pin) return {
    actions: projectTool + tool('delete', 'Delete pin', 'trash', 'remove'),
    summary: selectionCard(pin.title, 'Annotation pin', icon('pin'), 'utility'), tabs: '',
    content: section('', field('Title', pin.title, data('pin', 'title'), { length: 120 }) +
      textarea('Observation', pin.notes, data('pin', 'notes'), 'Write an observation for this location…') +
      check('Include in publication figure', pin.include, data('pin', 'include'))) +
      section('Position', group(numeric('X position', pin.x, data('pin', 'x'), 'mm') +
        numeric('Y position', pin.y, data('pin', 'y'), 'mm'))),
  };
  if (optic) {
    const definition = components[optic.type];
    return {
      actions: projectTool + tool('duplicate', 'Duplicate component', 'copy') +
        tool('delete', 'Delete component', 'trash', 'remove'),
      summary: selectionCard(optic.name, definition.name, librarySymbol(optic.type), optic.type),
      tabs: tabs(tab),
      content: tab === 'lab' ? recordContent(optic, definition, project) : opticsContent(optic, definition, trace),
    };
  }
  return {
    actions: projectTool, summary: selectionCard('No selection', 'Optical workspace', icon('pointer'), 'utility'), tabs: '',
    content: '<div class="empty-inspector"><p class="help">Select a component to edit its optics and lab record.</p>' +
      button('project-notes', 'Project notes', 'notes') + '</div>',
  };
}
