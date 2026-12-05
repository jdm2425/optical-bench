import { FIBRE_ROUTE_LIMIT, normalizeFibreBends } from './fibre.js';

const number = (key, label, value, unit, min, max, step = 'any') =>
  ({ key, label, default: value, unit, min, max, step, kind: 'number' });
const diameter = (value) => number('diameter', 'Clear aperture', value, 'mm', 1, 1000);
const transmission = (value = 100) => number('transmission', 'Transmission', value, '%', 0, 100);
const reflectivity = () => number('reflectivity', 'Reflectivity', 100, '%', 0, 100);
const wavelength = (key, label, value) => number(key, label, value, 'nm', 1, 100000);
const signedFocalLength = (value) =>
  ({ ...number('focalLength', 'Focal length', value, 'mm', -10000, 10000), nonzero: true });

export const MAX_WAVELENGTH_OUTPUTS = 8;
export const wavelengthOutputFields = [
  { ...wavelength('inputWavelength', 'Input λ (optional)', null), optional: true, placeholder: 'Any' },
  wavelength('wavelength', 'Output λ', 532),
  number('efficiency', 'Conversion', 25, '%', 0, 100),
];

export const components = {
  laser: {
    name: 'Laser', prefix: 'Laser', category: 'Sources', symbol: 'laser', behavior: 'emit',
    model: 'Parallel ray bundle',
    description: 'Launches evenly spaced rays from the laser face along its axis. Input power is divided equally among the rays.',
    parameters: [
      wavelength('wavelength', 'Wavelength', 633),
      number('power', 'Input power', 10, 'mW', 0, 1000000),
      number('beamWidth', 'Beam width', 9, 'mm', 0, 20),
      number('rayCount', 'Ray count', 3, '', 1, 11, 1),
    ],
  },
  mirror: {
    name: 'Mirror', prefix: 'Mirror', category: 'Steering & shaping', symbol: 'mirror', behavior: 'reflect',
    model: 'Plane reflection',
    description: 'Reflects rays about the surface normal. Rays outside the clear aperture pass by the optic.',
    parameters: [diameter(62), reflectivity()],
  },
  fibre: {
    name: 'Fibre link', prefix: 'Fibre', category: 'Steering & shaping',
    symbol: 'fibre', behavior: 'fibre',
    model: 'Diagram or ideal fibre transmission',
    description: 'Ideal transmission accepts forward rays within the input opening. The output keeps the input wavelengths and emits along its set angle with the specified transmission.',
    parameters: [
      { key: 'bends', kind: 'fibreBends' },
      { key: 'traceFibre', kind: 'flag', default: true },
      number('outputX', 'Output X from input', 140, 'mm', -FIBRE_ROUTE_LIMIT, FIBRE_ROUTE_LIMIT),
      number('outputY', 'Output Y from input', 0, 'mm', -FIBRE_ROUTE_LIMIT, FIBRE_ROUTE_LIMIT),
      number('outputAngle', 'Output angle relative to input', 0, '°', -360, 360),
      number('diameter', 'Input opening', 6, 'mm', 0.001, 1000), transmission(),
    ],
  },
  'roof-retroreflector': {
    name: 'Roof retroreflector', prefix: 'Roof mirror', category: 'Steering & shaping',
    symbol: 'roof-retroreflector', behavior: 'reflect', planarFaces: 'roof',
    model: 'Two perpendicular reflective faces',
    description: 'Aim into the open side, off the ridge. Two reflections return the beam in the opposite direction with an in-plane offset. Adjust the offset by moving the roof across the incident beam.',
    parameters: [number('diameter', 'Opening width', 25.4, 'mm', 1, 1000), reflectivity()],
  },
  'mirror-prism': {
    name: 'Right-angle mirror prism', prefix: 'Mirror prism', category: 'Steering & shaping',
    symbol: 'mirror-prism', behavior: 'reflect', planarFaces: 'prism', defaultAngle: -180,
    model: 'Two externally reflective legs',
    description: 'Aim at either coated leg, off the knife edge. At 45° incidence, that face folds the beam by 90°. The uncoated back terminates rays in this model.',
    parameters: [number('legLength', 'Coated leg length', 25, 'mm', 1, 1000), reflectivity()],
  },
  'curved-mirror': {
    name: 'Curved mirror', prefix: 'Curved mirror', category: 'Steering & shaping',
    symbol: 'curved-mirror', behavior: 'reflect', surface: 'sphere', defaultAngle: 0,
    model: 'Spherical reflection',
    description: 'Reflects from a finite spherical surface. Positive focal lengths are concave, negative are convex. The reflective face points opposite the rotation axis.',
    parameters: [diameter(50), signedFocalLength(125), reflectivity()],
  },
  oap: {
    name: 'OAP mirror', prefix: 'OAP', category: 'Steering & shaping',
    symbol: 'oap', behavior: 'reflect', surface: 'parabola', defaultAngle: 45,
    model: 'Off-axis parabolic reflection',
    description: 'Traces a finite section of the parent parabola. Rotation sets the centre normal. Off-axis angle sets the fold direction. The focal length is measured from mirror centre to focus.',
    parameters: [
      diameter(50), number('focalLength', 'Reflected focal length', 100, 'mm', 1, 10000),
      number('offAxisAngle', 'Off-axis angle', 90, '°', -170, 170), reflectivity(),
    ],
  },
  beamsplitter: {
    name: 'Beamsplitter', prefix: 'BS', category: 'Steering & shaping', symbol: 'beamsplitter', behavior: 'split',
    model: 'Ideal beamsplitter',
    description: 'Creates reflected and straight-through branches. The reflected power fraction sets the split.',
    parameters: [diameter(62), number('reflectivity', 'Reflected power', 50, '%', 0, 100)],
  },
  dichroic: {
    name: 'Dichroic mirror', prefix: 'Dichroic', category: 'Steering & shaping',
    symbol: 'dichroic', behavior: 'dichroic', defaultAngle: 45,
    model: 'Ideal wavelength-selective splitter',
    description: 'Reflects wavelengths inside the selected band according to in-band reflectivity. Other wavelengths use out-of-band reflectivity. Unreflected power transmits straight through.',
    parameters: [
      diameter(62), wavelength('reflectionWavelength', 'Reflection centre', 532),
      number('bandwidth', 'Reflection bandwidth', 20, 'nm', 0, 100000),
      number('inBandReflectivity', 'In-band reflection', 100, '%', 0, 100),
      number('outOfBandReflectivity', 'Out-of-band reflection', 0, '%', 0, 100),
    ],
  },
  lens: {
    name: 'Thin lens', prefix: 'Lens', category: 'Steering & shaping', symbol: 'lens', behavior: 'focus',
    model: 'Paraxial thin lens',
    description: 'Changes the ray slope at the lens plane. Positive focal lengths converge and negative values diverge.',
    parameters: [diameter(72), signedFocalLength(125)],
  },
  filter: {
    name: 'Filter', prefix: 'Filter', category: 'Steering & shaping', symbol: 'filter', behavior: 'transmit',
    model: 'Uniform attenuation',
    description: 'Transmits a fixed percentage of power in the incident direction across its clear aperture.',
    parameters: [diameter(62), transmission(75)],
  },
  aperture: {
    name: 'Aperture', prefix: 'Aperture', category: 'Steering & shaping', symbol: 'aperture', behavior: 'clip',
    model: 'Finite slit stop',
    description: 'Passes rays through the central opening. The surrounding mask absorbs rays that strike it.',
    parameters: [
      number('diameter', 'Mask width', 70, 'mm', 1, 1000),
      number('opening', 'Opening width', 12, 'mm', 0, 1000),
    ],
  },
  crystal: {
    name: 'Crystal', prefix: 'Crystal', category: 'Steering & shaping', symbol: 'crystal', behavior: 'convert',
    model: 'Transmission and nonlinear conversion',
    description: 'Transmits and converts light along the incident direction using your power fractions. Set material, cut and orientation in the lab record.',
    parameters: [diameter(52), transmission(95), { key: 'outputs', kind: 'wavelengthOutputs' }],
    recordFields: [
      { key: 'material', label: 'Material', placeholder: 'e.g. BBO' },
      { key: 'cut', label: 'Cut', placeholder: 'e.g. Type I' },
      { key: 'orientation', label: 'Orientation', placeholder: 'e.g. θ = 29.2°, φ = 0°' },
      { key: 'thickness', label: 'Thickness', placeholder: 'e.g. 1', unit: 'mm' },
    ],
  },
  dump: {
    name: 'Beam dump', prefix: 'Dump', category: 'Readout & termination', symbol: 'dump', behavior: 'stop',
    model: 'Ideal absorber',
    description: 'Terminates rays that strike the active area.',
    parameters: [diameter(64)],
  },
  screen: {
    name: 'Screen', prefix: 'Screen', category: 'Readout & termination', symbol: 'screen', behavior: 'stop',
    model: 'Intercepting screen',
    description: 'Terminates incoming rays and reports their intercepted power and hit count.',
    parameters: [diameter(80)],
  },
  detector: {
    name: 'Detector', prefix: 'Detector', category: 'Readout & termination', symbol: 'detector', behavior: 'stop',
    model: 'Ideal power detector',
    description: 'Terminates intercepted rays and sums their incident power. The reading assumes unity response.',
    parameters: [diameter(62)],
  },
};

export const categories = ['Sources', 'Steering & shaping', 'Readout & termination'];
export const labelPositions = ['above', 'below', 'left', 'right'];

export function defaultParameters(type) {
  return componentParameters(type);
}

export function numericParameter(field, value) {
  if (value == null || value === '') return field.default;
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || (field.nonzero && Math.abs(numeric) < 0.01)) return field.default;
  const clamped = Math.min(field.max, Math.max(field.min, numeric));
  return field.step === 1 ? Math.round(clamped) : clamped;
}

export function makeWavelengthOutput(values = {}) {
  return Object.fromEntries(wavelengthOutputFields.map((field) => [field.key, numericParameter(field, values[field.key])]));
}

export function componentParameters(type, values = {}) {
  return Object.fromEntries(components[type].parameters.map((field) => {
    const value = values?.[field.key];
    if (field.kind === 'fibreBends') return [field.key, normalizeFibreBends(value)];
    if (field.kind === 'flag') return [field.key, typeof value === 'boolean' ? value : field.default];
    if (field.kind === 'wavelengthOutputs') {
      const outputs = Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : [];
      return [field.key, outputs.slice(0, MAX_WAVELENGTH_OUTPUTS).map(makeWavelengthOutput)];
    }
    return [field.key, numericParameter(field, value)];
  }));
}

export function componentId() {
  return globalThis.crypto?.randomUUID?.() ?? 'optic-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
}

export function makeComponent(type, x, y, existing = [], extra = {}) {
  const definition = components[type];
  let index = 1;
  while (existing.some((optic) => optic.name === definition.prefix + ' ' + index)) index++;
  return {
    id: componentId(), type, name: definition.prefix + ' ' + index,
    x, y, angle: definition.defaultAngle ?? (type === 'mirror' || type === 'beamsplitter' ? 45 : 0),
    label: 'default',
    ...extra,
    params: componentParameters(type, extra.params),
  };
}

export function opticSpan(optic) {
  return optic.params.diameter ?? 34;
}

export function normalizeAngle(angle) {
  const turn = angle % 360;
  if (turn >= 180) return turn - 360;
  if (turn < -180) return turn + 360;
  return turn || 0;
}
