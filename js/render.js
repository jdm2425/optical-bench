import { fibrePoints, fibreSegments, fibreWorld } from './fibre.js';
import { components, defaultParameters, opticSpan } from './library.js';
import { styles, wavelengthColour } from './styles.js';
import { angledMirrorHalf, reflectorProfile } from './reflectors.js';
import { LASER_EXIT, opticAxes } from './trace.js';
import { INCH_MM } from './project.js';

export const escapeText = (value) => String(value ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '').replace(/[&<>"']/g,
  (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[character]));
const num = (value) => Number(value.toFixed(3));
const path = (d, attributes = '') => '<path d="' + d + '" ' + attributes + '/>';

function reflectorSymbol(optic, thumbnail) {
  const surface = components[optic.type].surface;
  const params = thumbnail ? { ...optic.params, focalLength: 29 } : optic.params;
  const { min, max, at } = reflectorProfile(surface, params);
  const face = Array.from({ length: 33 }, (_, index) => {
    const y = min + (max - min) * index / 32;
    return { x: at(y), y };
  });
  const thickness = surface === 'sphere' ? 5 : 8;
  const outline = (points, shift = 0) => points.map(({ x, y }) => num(x + shift) + ' ' + num(y)).join('L');
  const front = 'M' + outline(face);
  const back = outline(face.slice().reverse(), thickness);
  const ticks = [6, 11, 16, 21, 26].map((index) => {
    const { x, y } = face[index];
    return 'M' + num(x + thickness) + ' ' + num(y) + 'l4 -3';
  }).join('');
  return path(front + 'L' + back + 'Z') +
    path(front, 'fill="none" stroke-width="' + (thumbnail ? 4 : 2.15) + '"') +
    path(ticks, 'fill="none" opacity=".6"');
}

function fibrePath(params) {
  const point = ({ x, y }) => num(x) + ' ' + num(y);
  return 'M0 0' + fibreSegments(params).map((segment) => 'C' + segment.map(point).join(' ')).join('');
}

function fibreSymbol({ optic, guidedColour }) {
  const { params } = optic;
  const cable = fibrePath(params);
  const connector = '<rect x="-6" y="-3.5" width="12" height="7" rx="2"/>';
  return path(cable, 'fill="none" stroke-width="5"') +
    (guidedColour
      ? path(cable, 'class="fibre-guided-light" fill="none" stroke="' + guidedColour + '" stroke-width="2"')
      : path(cable, 'fill="none" stroke="#fff" stroke-width="1" opacity=".4"')) + connector +
    '<g transform="translate(' + num(params.outputX) + ' ' + num(params.outputY) +
    ') rotate(' + num(params.outputAngle) + ')">' + connector + '</g>';
}

const symbols = {
  fibre: fibreSymbol,
  laser: () =>
    '<rect x="-35" y="-16" width="53" height="32" rx="4"/><path d="M18-10h9v20h-9Z"/>' +
    '<path d="M-30-16v32m6-32v32M-13 0H7m-10-5v10" fill="none" opacity=".75"/>',
  mirror: ({ half }) =>
    '<rect x="-4" y="' + -half + '" width="9" height="' + half * 2 + '" rx="1.7"/>' +
    path('M-4 ' + -half + 'V' + half, 'fill="none" stroke-width="2.2"') +
    Array.from({ length: 5 }, (_, index) => {
      const y = half * (0.72 - index * 0.36);
      return path('M5 ' + y + 'l5 -4', 'fill="none" opacity=".55" stroke-width="1.05"');
    }).join(''),
  'roof-retroreflector': ({ optic }) => {
    const half = optic.params.diameter / 2;
    return path('M' + -half + ' ' + -half + 'L0 0L' + -half + ' ' + half, 'fill="none" stroke-width="2.4"');
  },
  'mirror-prism': ({ optic }) => {
    const half = angledMirrorHalf('prism', optic.params);
    return path('M' + -half + ' ' + -half + 'L0 0L' + -half + ' ' + half + 'Z') +
      path('M' + -half + ' ' + -half + 'L0 0L' + -half + ' ' + half, 'fill="none" stroke-width="2.4"');
  },
  'curved-mirror': ({ optic, thumbnail }) => reflectorSymbol(optic, thumbnail),
  oap: ({ optic, thumbnail }) => reflectorSymbol(optic, thumbnail),
  dichroic: ({ half }) =>
    '<rect x="-5" y="' + -half + '" width="11" height="' + half * 2 + '" rx="1.7"/>' +
    path('M-4 ' + -half + 'V' + half, 'fill="none" stroke-width="2.2"') +
    path('M2 ' + -half * .85 + 'V' + half * .85, 'fill="none" opacity=".55" stroke-dasharray="3 3"'),
  beamsplitter: ({ half }) =>
    '<rect x="-5" y="' + -half + '" width="10" height="' + half * 2 + '" rx="1.7"/>' +
    path('M0 ' + -half + 'V' + half, 'fill="none" stroke-dasharray="3 3"'),
  lens: ({ half, optic }) => {
    const profile = optic.params.focalLength < 0
      ? 'M-10 ' + -half + 'H10Q-1 0 10 ' + half + 'H-10Q1 0 -10 ' + -half + 'Z'
      : 'M0 ' + -half + 'C17 ' + -half * .52 + ' 17 ' + half * .52 + ' 0 ' + half +
        'C-17 ' + half * .52 + ' -17 ' + -half * .52 + ' 0 ' + -half + 'Z';
    return path(profile) + path('M0 ' + -half * .77 + 'V' + half * .77, 'fill="none" opacity=".35" stroke-width=".8"');
  },
  filter: ({ half }) =>
    '<rect x="-5" y="' + -half + '" width="10" height="' + half * 2 + '" rx="2"/>' +
    path('M0 ' + -half * .82 + 'V' + half * .82, 'opacity=".48" stroke-width=".8"'),
  aperture: ({ half, optic }) => {
    const gap = Math.min(half, optic.params.opening / 2);
    if (gap >= half) return path('M-6 ' + -half + 'H6M-6 ' + half + 'H6', 'fill="none"');
    return '<rect x="-5" y="' + -half + '" width="10" height="' + (half - gap) + '" rx="1"/>' +
      '<rect x="-5" y="' + gap + '" width="10" height="' + (half - gap) + '" rx="1"/>';
  },
  crystal: ({ half }) => {
    const bevel = Math.min(5, half * .6);
    return path('M-13 ' + (-half + bevel) + ' -5 ' + -half + 'H14L14 ' + (half - bevel) +
      ' 6 ' + half + 'H-13ZM-5 ' + -half + 'V' + (half - bevel) + 'H14M-13 ' + half + 'l8 ' + -bevel);
  },
  dump: ({ half }) =>
    '<rect x="-6" y="' + -half + '" width="21" height="' + half * 2 + '" rx="3"/>' +
    path('M-2 ' + (-half + 4) + 'V' + (half - 4) + 'm5 ' + (-half * 2 + 8) + 'V' + (half - 4), 'fill="none" opacity=".7"'),
  screen: ({ half }) =>
    '<rect x="-4" y="' + -half + '" width="10" height="' + half * 2 + '" rx="2"/>' +
    path('M6 ' + -half * .58 + 'h5v' + half * 1.16 + 'H6', 'fill="none" opacity=".7"'),
  detector: ({ half }) =>
    '<rect x="-5" y="' + -half + '" width="27" height="' + half * 2 + '" rx="4"/>' +
    path('M1 ' + -half + 'V' + half + 'm4 ' + -half + 'h13m-6-6 6 6-6 6', 'fill="none" opacity=".8"'),
};

function symbolMarkup(optic, style, thumbnail = false, guidedColour) {
  const id = components[optic.type].symbol;
  const half = opticSpan(optic) / 2;
  const [stroke, fill] = style.palette?.[id] ?? [style.ink, '#f6f6f6'];
  const draw = style.symbols?.[id] ?? symbols[id];
  return '<g fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + (thumbnail ? 4 : 1.65) +
    '" stroke-linecap="round" stroke-linejoin="round">' + draw({ half, optic, thumbnail, guidedColour }) + '</g>';
}

export function librarySymbol(type) {
  const params = defaultParameters(type);
  if ('diameter' in params) params.diameter = 56;
  if ('legLength' in params) params.legLength = 38;
  if ('opening' in params) params.opening = 19;
  const optic = { type, params };
  const angle = type === 'mirror-prism' ? 180 : ['mirror', 'curved-mirror', 'oap', 'beamsplitter', 'dichroic'].includes(type) ? 45 : 0;
  const viewBox = type === 'fibre' ? '-10 -14 160 70' : type === 'laser' ? '-40 -39 72 78' : '-34 -38 68 76';
  return '<svg aria-hidden="true" width="26" height="26" viewBox="' + viewBox +
    '"><g transform="rotate(' + angle + ')">' + symbolMarkup(optic, styles.colour, true) + '</g></svg>';
}

function reflectorFrame(optic) {
  const { surface, planarFaces } = components[optic.type];
  if (planarFaces) {
    const half = angledMirrorHalf(planarFaces, optic.params);
    return { left: -half, right: 0, top: -half, bottom: half };
  }
  if (!surface) return null;
  const { min, max, at } = reflectorProfile(surface, optic.params);
  const ends = [at(min), at(max), 0];
  return { left: Math.min(...ends), right: Math.max(...ends) + 12, top: min, bottom: max };
}

function labelGeometry(optic, figure) {
  const position = optic.label === 'default' ? figure.labelPosition : optic.label;
  const isSource = optic.type === 'laser';
  const frame = reflectorFrame(optic);
  const half = frame ? Math.max(-frame.top, frame.bottom) : opticSpan(optic) / 2;
  const across = frame ? Math.max(-frame.left, frame.right) : 0;
  const { normal, tangent } = opticAxes(optic.angle);
  const height = Math.abs(tangent.y) * half + Math.abs(normal.y) * (isSource ? 35 : Math.max(across, 14));
  const width = Math.abs(tangent.x) * half + Math.abs(normal.x) * (isSource ? 35 : Math.max(across, 19));
  const margin = 16;
  if (position === 'above') return { x: optic.x, y: optic.y - height - margin, anchor: 'middle' };
  if (position === 'left') return { x: optic.x - width - 9, y: optic.y, anchor: 'end' };
  if (position === 'right') return { x: optic.x + width + 9, y: optic.y, anchor: 'start' };
  return { x: optic.x, y: optic.y + height + margin, anchor: 'middle' };
}

function componentLabel(optic, figure, style) {
  if (!figure.labels || optic.label === 'hidden') return '';
  const { x, y, anchor } = labelGeometry(optic, figure);
  return '<text x="' + num(x) + '" y="' + num(y) + '" text-anchor="' + anchor +
    '" dominant-baseline="central" fill="' + style.label + '" font-weight="600">' + escapeText(optic.name) + '</text>';
}

function boxEdges(bounds) {
  return { left: bounds.x, right: bounds.x + bounds.width, top: bounds.y, bottom: bounds.y + bounds.height };
}

function clipSegment(segment, bounds) {
  const { left, right, top, bottom } = boxEdges(bounds);
  let enter = 0;
  let exit = segment.to ? Math.hypot(segment.to.x - segment.from.x, segment.to.y - segment.from.y) : Infinity;
  for (const [axis, low, high] of [['x', left, right], ['y', top, bottom]]) {
    const coordinate = segment.from[axis];
    const speed = segment.direction[axis];
    if (Math.abs(speed) < 1e-8) {
      if (coordinate < low || coordinate > high) return null;
      continue;
    }
    const a = (low - coordinate) / speed;
    const b = (high - coordinate) / speed;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (enter >= exit) return null;
  }
  const point = (distance) => ({
    x: segment.from.x + segment.direction.x * distance,
    y: segment.from.y + segment.direction.y * distance,
  });
  return { a: point(enter), b: point(exit), length: exit - enter };
}

function spectralBundles(rays) {
  const bundles = new Map();
  for (const ray of rays) {
    const key = [ray.a.x, ray.a.y, ray.b.x, ray.b.y].map(num).join(' ');
    if (!bundles.has(key)) bundles.set(key, new Map());
    const bundle = bundles.get(key);
    const existing = bundle.get(ray.wavelength);
    if (!existing || (ray.main && !existing.main) || (ray.main === existing.main && ray.relative > existing.relative)) {
      bundle.set(ray.wavelength, ray);
    }
  }
  return bundles;
}

function raysMarkup(segments, figure, style, bounds) {
  const color = figure.rayColor || style.ray;
  const spectral = figure.colourByWavelength && style.spectral !== false;
  const dash = { dashed: '7 5', dotted: '1 5' }[figure.rayPattern];
  const visible = [];
  for (const segment of segments) {
    const clipped = clipSegment(segment, bounds);
    if (clipped) visible.push({ ...segment, ...clipped });
  }
  const rays = spectral ? [...spectralBundles(visible).values()].flatMap((bundle) =>
    [...bundle.values()].sort((a, b) => a.wavelength - b.wavelength).map((ray, index) => ({
      ...ray, lane: index - (bundle.size - 1) / 2, bundled: bundle.size > 1,
    }))) : visible;

  const lines = [];
  const arrows = [];
  for (const ray of rays) {
    const { a, b, length, direction } = ray;
    const opacity = num((ray.main ? .99 : .29) * (.4 + .6 * Math.sqrt(ray.relative)));
    const stroke = figure.rayWidth * (ray.main ? 1 : .75) * (ray.bundled ? .72 : 1);
    const offset = (ray.lane ?? 0) * stroke * 1.22;
    const dx = -direction.y * offset;
    const dy = direction.x * offset;
    const wavelength = ' data-wavelength-nm="' + ray.wavelength + '"';
    const tint = spectral ? wavelengthColour(ray.wavelength) : null;
    lines.push(path('M' + num(a.x + dx) + ' ' + num(a.y + dy) + 'L' + num(b.x + dx) + ' ' + num(b.y + dy),
      'opacity="' + opacity + '" stroke-width="' + num(stroke) + '"' + wavelength +
      (tint ? ' stroke="' + tint + '"' : '')));
    if (!figure.arrows || !ray.main || length < 66) continue;
    const distance = length * .56;
    const x = a.x + dx + direction.x * distance;
    const y = a.y + dy + direction.y * distance;
    const angle = Math.atan2(direction.y, direction.x) * 180 / Math.PI;
    arrows.push(path(ray.bundled ? 'M-3 -1.2 3 0 -3 1.2Z' : 'M-4 -3.8 4 0 -4 3.8Z',
      'transform="translate(' + num(x) + ' ' + num(y) +
      ') rotate(' + num(angle) + ')" opacity="' + opacity + '"' + (tint ? ' fill="' + tint + '"' : '')));
  }
  return '<g id="rays" stroke="' + color + '" fill="none" stroke-linecap="round"' +
    (dash ? ' stroke-dasharray="' + dash + '"' : '') + '>' + lines.join('') + '</g>' +
    '<g id="beam-arrows" fill="' + color + '">' + arrows.join('') + '</g>';
}

function fibreLightColour(reading, figure, style) {
  let strongestWavelength;
  let strongestPower = 0;
  for (const [wavelength, power] of reading?.outputSpectrum ?? []) {
    if (power > strongestPower) {
      strongestWavelength = wavelength;
      strongestPower = power;
    }
  }
  if (!strongestPower) return undefined;
  return figure.colourByWavelength && style.spectral !== false
    ? wavelengthColour(strongestWavelength) : figure.rayColor || style.ray;
}

function opticMarkup(optic, style, editor, guidedColour) {
  const half = opticSpan(optic) / 2;
  const frame = reflectorFrame(optic) ?? { left: -15, right: 25, top: -half, bottom: half };
  const hitbox = optic.type === 'fibre'
    ? path(fibrePath(optic.params), 'fill="none" stroke="transparent" stroke-width="16" vector-effect="non-scaling-stroke"')
    : optic.type === 'laser'
    ? '<rect x="-41" y="-22" width="74" height="44" fill="transparent"/>'
    : '<rect x="' + num(Math.min(-12, frame.left)) + '" y="' + num(frame.top - 6) + '" width="' +
      num(frame.right - Math.min(-12, frame.left)) + '" height="' + num(frame.bottom - frame.top + 12) +
      '" fill="transparent"/>';
  return '<g id="optic-' + escapeText(optic.id) + '" transform="translate(' + num(optic.x) + ' ' +
    num(optic.y) + ') rotate(' + num(optic.angle) + ')"' +
    (editor ? ' data-optic="' + escapeText(optic.id) + '" class="optic-hit"' : '') +
    '><title>' + escapeText(optic.name) + '</title>' + (editor ? hitbox : '') + symbolMarkup(optic, style, false, guidedColour) + '</g>';
}

function noteLines(notes) {
  return notes.split(/\r?\n/).flatMap((line) => line.match(/.{1,48}(?:\s+|$)|.{1,48}/g) ?? ['']);
}

function pinMarkup(pin, style, editor, selected) {
  const note = !editor && pin.notes ? '<text x="13" y="16" fill="' + style.label +
    '" font-size="11">' + noteLines(pin.notes).map((line, index) =>
      '<tspan x="13" dy="' + (index ? 14 : 0) + '">' + escapeText(line.trim()) + '</tspan>').join('') + '</text>' : '';
  return '<g transform="translate(' + num(pin.x) + ' ' + num(pin.y) + ')"' +
    (editor ? ' data-pin="' + escapeText(pin.id) + '" class="pin-hit"' : '') + '>' +
    (editor ? '<circle r="13" fill="transparent"/>' : '') +
    '<path d="M0 4s-7-6-7-11a7 7 0 1 1 14 0c0 5-7 11-7 11Z" fill="' + style.pin +
    '" stroke="' + (selected ? '#c9afff' : '#fff') + '" stroke-width="' + (selected ? '2.5' : '1.4') + '"/>' +
    '<circle cy="-7" r="2.1" fill="white"/><text x="13" y="-2" fill="' + style.pin +
    '" font-weight="600">' + escapeText(pin.title) + '</text>' + note + '</g>';
}

function layers(project, trace, bounds, editor = false, selection = null) {
  const { figure, optics, pins } = project;
  const style = styles[figure.style];
  return raysMarkup(trace.segments, figure, style, bounds) +
    '<g id="optics">' + optics.map((optic) => opticMarkup(optic, style, editor,
      optic.type === 'fibre' ? fibreLightColour(trace.readings?.[optic.id], figure, style) : undefined)).join('') + '</g>' +
    '<g id="component-labels" font-size="13">' + optics.map((optic) => componentLabel(optic, figure, style)).join('') + '</g>' +
    '<g id="annotations" font-size="13">' + pins.filter((pin) => editor || pin.include)
      .map((pin) => pinMarkup(pin, style, editor, selection?.id === pin.id)).join('') + '</g>';
}

function fibreHandles(optic, scale) {
  const points = fibrePoints(optic.params);
  return points.map(({ x, y }, index) => {
    const end = index === 0 || index === points.length - 1;
    const label = index === 0 ? 'Fibre input' : end ? 'Fibre output' : 'Fibre bend ' + index;
    return '<circle class="fibre-handle' + (end ? ' fibre-endpoint' : '') + '" data-fibre-point="' + index +
      '" data-fibre-optic="' + escapeText(optic.id) + '" cx="' + num(x) + '" cy="' + num(y) +
      '" r="' + num(6 / scale) + '"><title>Drag ' + label.toLowerCase() + '</title></circle>';
  }).join('');
}

function selectionMarkup(optic, scale, showHandle) {
  const half = opticSpan(optic) / 2;
  const pad = 7 / scale;
  const isSource = optic.type === 'laser';
  const frame = isSource ? { left: -35, right: 27, top: -16, bottom: 16 }
    : reflectorFrame(optic) ?? { left: -13, right: 17, top: -half, bottom: half };
  const bounds = {
    x: frame.left - pad, y: frame.top - pad,
    w: frame.right - frame.left + pad * 2, h: frame.bottom - frame.top + pad * 2,
  };
  const handle = bounds.y - 20 / scale;
  return '<g transform="translate(' + num(optic.x) + ' ' + num(optic.y) + ') rotate(' + num(optic.angle) + ')">' +
    '<rect class="selection-outline" x="' + num(bounds.x) + '" y="' + num(bounds.y) +
    '" width="' + num(bounds.w) + '" height="' + num(bounds.h) + '" rx="' + num(5 / scale) + '"/>' +
    (showHandle ? '<path class="rotation-stem" d="M0 ' + num(bounds.y) + 'V' + num(handle) + '"/>' +
    '<circle class="rotation-handle" data-rotate="' + escapeText(optic.id) + '" cx="0" cy="' +
    num(handle) + '" r="' + num(5.2 / scale) + '"/>' +
    '<circle class="rotation-hit" data-rotate="' + escapeText(optic.id) + '" cx="0" cy="' +
    num(handle) + '" r="' + num(12 / scale) + '"><title>Rotate in 5° steps. Hold Shift for free rotation.</title></circle>' : '') +
    (showHandle && optic.type === 'fibre' ? fibreHandles(optic, scale) : '') + '</g>';
}

function gridMarkup(scale, { gridMode, gridSize }) {
  if (gridMode === 'inch') {
    const radius = num(Math.min(2.5, 1.55 / scale));
    return '<defs><pattern id="bolt-grid" x="' + -INCH_MM / 2 + '" y="' + -INCH_MM / 2 +
      '" width="' + INCH_MM + '" height="' + INCH_MM + '" patternUnits="userSpaceOnUse">' +
      '<circle cx="' + INCH_MM / 2 + '" cy="' + INCH_MM / 2 + '" r="' + radius +
      '" fill="#cbd2e0"/></pattern></defs>';
  }

  const minor = gridSize * Math.max(1, Math.ceil(14 / (gridSize * scale)));
  const major = minor * 5;
  return '<defs><pattern id="minor-grid" width="' + minor + '" height="' + minor +
    '" patternUnits="userSpaceOnUse"><circle r="' + num(.85 / scale) + '" fill="#d9ddec"/>' +
    '<circle cx="' + minor + '" r="' + num(.85 / scale) + '" fill="#d9ddec"/><circle cy="' + minor +
    '" r="' + num(.85 / scale) + '" fill="#d9ddec"/><circle cx="' + minor + '" cy="' + minor +
    '" r="' + num(.85 / scale) + '" fill="#d9ddec"/></pattern>' +
    '<pattern id="major-grid" width="' + major + '" height="' + major + '" patternUnits="userSpaceOnUse">' +
    '<path d="M' + major + ' 0H0V' + major + '" fill="none" stroke="#e8eaf3" stroke-width="' +
    num(1.45 / scale) + '"/></pattern></defs>';
}

export function editorMarkup(project, trace, bounds, scale, selection, showCrop) {
  const rect = 'x="' + bounds.x + '" y="' + bounds.y + '" width="' + bounds.width + '" height="' + bounds.height + '"';
  const crop = project.figure.bounds;
  const ids = selection?.kind === 'optic' ? selection.ids ?? [selection.id] : [];
  const selected = project.optics.filter(({ id }) => ids.includes(id));
  const gridFill = project.settings.gridMode === 'inch'
    ? '<rect ' + rect + ' fill="url(#bolt-grid)"/>'
    : '<rect ' + rect + ' fill="url(#minor-grid)"/><rect ' + rect + ' fill="url(#major-grid)"/>';
  return (project.settings.grid ? gridMarkup(scale, project.settings) + gridFill : '') +
    (showCrop ? '<rect class="crop-outline" x="' + crop.x + '" y="' + crop.y + '" width="' +
      crop.width + '" height="' + crop.height + '"/><text x="' + (crop.x + 7 / scale) + '" y="' +
      (crop.y - 8 / scale) + '" font-size="' + (10 / scale) + '" fill="#7548e9">Figure bounds</text>' : '') +
    layers(project, trace, bounds, true, selection) +
    selected.map((optic) => selectionMarkup(optic, scale, selected.length === 1)).join('');
}

export function exportSvg(project, trace) {
  const bounds = project.figure.bounds;
  const { x, y, width, height } = bounds;
  const { attribution } = styles[project.figure.style];
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height +
    '" viewBox="' + [x, y, width, height].join(' ') + '" font-family="Arial, Helvetica, sans-serif" overflow="hidden">\n' +
    '<title>' + escapeText(project.name) + '</title>\n' +
    (attribution ? '<desc>' + escapeText(attribution) + '</desc>\n' : '') +
    '<defs><clipPath id="figure-clip"><rect x="' + x + '" y="' + y + '" width="' + width + '" height="' + height + '"/></clipPath></defs>\n' +
    (project.figure.background === 'white' ? '<rect id="background" x="' + x + '" y="' + y +
      '" width="' + width + '" height="' + height + '" fill="#fff"/>\n' : '') +
    '<g clip-path="url(#figure-clip)">' + layers(project, trace, bounds) + '</g>\n</svg>\n';
}

export function contentBounds(project, forFigure = false) {
  const x = [];
  const y = [];
  for (const optic of project.optics) {
    const frame = reflectorFrame(optic);
    const radialReach = frame ? Math.hypot(Math.max(-frame.left, frame.right), Math.max(-frame.top, frame.bottom))
      : opticSpan(optic) / 2;
    const reach = Math.max(LASER_EXIT + 8, radialReach + 10);
    x.push(optic.x - reach, optic.x + reach);
    y.push(optic.y - reach, optic.y + reach);
    if (optic.type === 'fibre') {
      for (const point of fibreSegments(optic.params).flat()) {
        const { x: px, y: py } = fibreWorld(optic, point);
        x.push(px - 8, px + 8);
        y.push(py - 8, py + 8);
      }
    }
    if (project.figure.labels && optic.label !== 'hidden') {
      const label = labelGeometry(optic, project.figure);
      const width = optic.name.length * 8;
      x.push(label.x - (label.anchor === 'middle' ? width / 2 : label.anchor === 'end' ? width : 0));
      x.push(label.x + (label.anchor === 'middle' ? width / 2 : label.anchor === 'start' ? width : 0));
      y.push(label.y - 9, label.y + 9);
    }
  }
  for (const pin of project.pins.filter((pin) => !forFigure || pin.include)) {
    const lines = forFigure && pin.notes ? noteLines(pin.notes) : [];
    x.push(pin.x - 10, pin.x + 13 + Math.max(pin.title.length * 8, ...lines.map((line) => line.length * 6.5)));
    y.push(pin.y - 16, pin.y + (lines.length ? 16 + lines.length * 14 : 12));
  }
  if (!x.length) return { x: 30, y: 50, width: 745, height: 390 };
  const left = Math.floor(Math.min(...x) - 25);
  const top = Math.floor(Math.min(...y) - 25);
  return { x: left, y: top, width: Math.ceil(Math.max(...x) + 25 - left), height: Math.ceil(Math.max(...y) + 25 - top) };
}
