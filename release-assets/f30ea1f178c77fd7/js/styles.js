import { componentLibrarySymbols } from './component-library-2d.js';

// Style packages supply appearance only. A package may override any SVG symbol.
export const styles = {
  colour: {
    name: 'Colour (default)', ink: '#293650', label: '#293650', ray: '#7447ee', pin: '#7548e9',
    palette: {
      laser: ['#ab5332', '#fce9df'], fibre: ['#b96521', '#fff2df'], mirror: ['#43516e', '#edf1f8'],
      'curved-mirror': ['#43516e', '#edf1f8'], oap: ['#946421', '#fcf0d9'],
      dichroic: ['#397467', '#e0f4ed'], beamsplitter: ['#6d56a5', '#eee8fb'], lens: ['#267a91', '#e0f4fa'],
      filter: ['#42718c', '#e6f3fb'], aperture: ['#555f76', '#edf0f7'],
      crystal: ['#7851b7', '#f0e7ff'], dump: ['#4a5368', '#e4e8ef'],
      screen: ['#29796e', '#e5f6ee'], detector: ['#29796e', '#ddf3eb'],
    },
  },
  componentLibrary2d: {
    name: 'ComponentLibrary 2D', ink: '#293650', label: '#293650', ray: '#7447ee', pin: '#7548e9',
    symbols: componentLibrarySymbols, palette: { fibre: ['#b96521', '#fff2df'] },
    attribution: '2D artwork adapted from ComponentLibrary by Alvise Vianello and gwoptics by Alexander Franzen. ' +
      'https://github.com/amv213/ComponentLibrary · https://creativecommons.org/licenses/by-nc/4.0/ ' +
      '· https://creativecommons.org/licenses/by-nc/3.0/ · Adapted for alignment and scaling.',
  },
  monochrome: {
    name: 'Monochrome', spectral: false, ink: '#171717', label: '#171717', ray: '#252525', pin: '#363636',
    palette: Object.fromEntries(
      ['laser', 'fibre', 'mirror', 'curved-mirror', 'oap', 'beamsplitter', 'dichroic', 'lens', 'filter', 'aperture', 'crystal', 'dump', 'screen', 'detector']
        .map((key) => [key, ['#222222', '#f5f5f5']]),
    ),
  },
};

export const defaultFigure = {
  style: 'colour',
  rayColor: '',
  colourByWavelength: false,
  rayWidth: 1.8,
  rayPattern: 'solid',
  arrows: true,
  labels: true,
  labelPosition: 'below',
  background: 'white',
  bounds: { x: 45, y: 55, width: 725, height: 375 },
};

// Use a high-contrast false colour for UV and IR.
const wavelengthBands = [
  [380, '#8650b1'], [450, '#6045cd'], [493, '#365fd6'], [510, '#007f89'],
  [565, '#15824a'], [589, '#9b7006'], [619, '#b95a24'], [780, '#c13b50'],
  [1150, '#a34089'], [1650, '#8344a4'], [Infinity, '#964d44'],
];

export function wavelengthColour(wavelength) {
  return wavelengthBands.find(([upper]) => wavelength < upper)?.[1] ?? '#964d44';
}
