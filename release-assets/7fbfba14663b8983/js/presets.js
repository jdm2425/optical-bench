import { defaultBenchSettings } from './project.js';
import { makeComponent } from './library.js';
import { defaultFigure } from './styles.js';

const optic = (type, x, y, name, angle = 0, params = {}, label = 'default') =>
  ({ type, x, y, name, angle, params, label });

export const presets = {
  folded: {
    name: 'Folded beam path', description: 'Two steering mirrors, a focusing lens and a crystal.',
    bounds: { x: 54, y: 69, width: 719, height: 432 },
    items: [
      optic('laser', 113, 421, 'Laser'),
      optic('mirror', 309, 421, 'Mirror 1', 45),
      optic('mirror', 309, 139, 'Mirror 2', 45, {}, 'above'),
      optic('lens', 471, 139, 'Lens', 0, { focalLength: 125 }),
      optic('crystal', 589, 139, 'Crystal'),
      optic('detector', 711, 139, 'Detector'),
    ],
  },
  michelson: {
    name: 'Michelson interferometer', description: 'A 50:50 splitter with two return arms and an output screen.',
    bounds: { x: 53, y: 56, width: 689, height: 435 },
    items: [
      optic('laser', 121, 262, 'Laser'),
      optic('beamsplitter', 390, 262, 'Beamsplitter', 45, {}, 'right'),
      optic('mirror', 390, 108, 'Mirror A', 90, {}, 'above'),
      optic('mirror', 657, 262, 'Mirror B'),
      optic('screen', 390, 417, 'Output screen', 90),
      optic('dump', 70, 262, 'Return dump', 0, {}, 'above'),
    ],
  },
  conversion: {
    name: 'Frequency doubling and separation',
    description: 'A 1064 nm pump, 532 nm conversion, a dichroic and an OAP focus.',
    bounds: { x: 45, y: 91, width: 730, height: 355 },
    figure: { colourByWavelength: true },
    items: [
      optic('laser', 113, 366, 'Pump laser', 0, { wavelength: 1064 }),
      optic('crystal', 304, 366, 'Nonlinear crystal', 0, {
        transmission: 100, outputs: [{ inputWavelength: 1064, wavelength: 532, efficiency: 25 }],
      }),
      optic('dichroic', 483, 366, 'Dichroic', 45),
      optic('detector', 695, 366, 'Pump detector'),
      optic('oap', 483, 160, 'OAP', -135, { offAxisAngle: -90, focalLength: 150 }, 'above'),
      optic('detector', 633, 160, '532 nm detector'),
    ],
  },
  crystal: {
    name: 'Laser–lens–crystal–detector', description: 'An inline setup for a crystal and a power readout.',
    bounds: { x: 45, y: 148, width: 722, height: 199 },
    items: [
      optic('laser', 115, 244, 'Laser'),
      optic('lens', 318, 244, 'Lens', 0, { focalLength: 185 }),
      optic('crystal', 510, 244, 'Crystal'),
      optic('detector', 710, 244, 'Detector'),
    ],
  },
};

export function presetProject(key) {
  const preset = presets[key] ?? presets.folded;
  return {
    version: 1, name: preset.name,
    optics: preset.items.map(({ type, x, y, ...extra }) => makeComponent(type, x, y, [], extra)),
    records: {}, notes: '', pins: [],
    figure: { ...defaultFigure, ...preset.figure, bounds: { ...preset.bounds } },
    settings: { ...defaultBenchSettings },
  };
}
