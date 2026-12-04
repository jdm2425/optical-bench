import { components, componentId, labelPositions, componentParameters, normalizeAngle } from './library.js';
import { defaultFigure, styles } from './styles.js';

const DB_NAME = 'optical-bench';
const STORE = 'workspace';
const ACTIVE = 'active';
const TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']);
export const MAX_IMAGE_SIZE = 15 * 1024 * 1024;
export const MAX_CSV_POINTS = 25000;
const validImage = /^data:image\/(png|jpeg|webp|gif|avif);base64,[A-Za-z0-9+/]+={0,2}$/;
const valueText = (value, length = 10000) => typeof value === 'string' ? value.slice(0, length) : '';
const itemList = (value) => Array.isArray(value) ? value : [];
const choice = (value, options, fallback) => options.includes(value) ? value : fallback;

export function finite(value, fallback, min = -100000, max = 100000) {
  const numeric = Number(value);
  return Number.isFinite(numeric) && value !== null && value !== ''
    ? Math.min(max, Math.max(min, numeric)) : fallback;
}

export const INCH_MM = 25.4;

export function formatBound(value, gridMode) {
  return gridMode === 'inch' ? Number((value / INCH_MM).toFixed(6)) : value;
}

export function parseBound(value, fallback, key, gridMode) {
  const inches = gridMode === 'inch';
  const millimetres = inches && value !== '' ? Number(value) * INCH_MM : value;
  return key === 'width' || key === 'height'
    ? finite(millimetres, fallback, 1, 200000)
    : finite(millimetres, fallback);
}

export const inchSnapOptions = [['half', '½ inch (12.7 mm)'], ['quarter', '¼ inch (6.35 mm)']];
export const defaultBenchSettings = {
  grid: true, snap: false, gridMode: 'inch', inchSnap: 'half', gridSize: 10,
};

export function benchSnapInterval(settings) {
  return settings.gridMode === 'inch'
    ? INCH_MM / (settings.inchSnap === 'quarter' ? 4 : 2)
    : settings.gridSize;
}

export function benchPosition(value, settings) {
  const interval = benchSnapInterval(settings);
  const adjusted = settings.snap ? Math.round(value / interval) * interval : value;
  return finite(Math.round(adjusted * 100) / 100, 0);
}

export function emptyRecord() {
  return { notes: '', properties: {}, measurements: [], images: [], spectrum: null };
}

function imageAsset(asset) {
  if (typeof asset?.data !== 'string' || asset.data.length > MAX_IMAGE_SIZE * 1.34 + 200 || !validImage.test(asset.data)) return null;
  return { id: valueText(asset.id, 120) || componentId(), name: valueText(asset.name, 300) || 'Image', data: asset.data };
}

function spectrumAsset(asset) {
  if (asset?.kind === 'image') {
    const image = imageAsset(asset);
    return image && { ...image, kind: 'image' };
  }
  if (asset?.kind !== 'csv') return null;
  const points = itemList(asset.points).slice(0, MAX_CSV_POINTS).filter((point) =>
    Array.isArray(point) && point.length === 2 && point.every(Number.isFinite));
  return points.length >= 2 ? {
    kind: 'csv', name: valueText(asset.name, 300) || 'Spectrum.csv', points,
    xLabel: valueText(asset.xLabel, 80), xUnit: valueText(asset.xUnit, 40),
    yLabel: valueText(asset.yLabel, 80), yUnit: valueText(asset.yUnit, 40),
  } : null;
}

function normalizeRecord(value, type) {
  const allowedProperties = components[type].recordFields ?? [];
  return {
    notes: valueText(value?.notes, 50000),
    properties: Object.fromEntries(allowedProperties.filter(({ key }) => Object.hasOwn(value?.properties ?? {}, key))
      .map(({ key }) => [key, valueText(value.properties[key], 300)])),
    measurements: itemList(value?.measurements).filter(Boolean).map((measurement) => ({
      id: valueText(measurement.id, 120) || componentId(),
      name: valueText(measurement.name, 200), value: valueText(measurement.value, 200),
      unit: valueText(measurement.unit, 80), date: valueText(measurement.date, 20),
    })),
    images: itemList(value?.images).map(imageAsset).filter(Boolean),
    spectrum: spectrumAsset(value?.spectrum),
  };
}

export function normalizeProject(value) {
  if (value?.version !== 1 || !Array.isArray(value.optics)) {
    throw new Error('Choose an Optical Bench project saved in version 1 format.');
  }
  const ids = new Set();
  const optics = value.optics.map((optic) => {
    if (!optic || !Object.hasOwn(components, optic.type)) throw new Error('This project contains an unavailable component type.');
    if (typeof optic.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/.test(optic.id) ||
        Object.hasOwn(Object.prototype, optic.id) || ids.has(optic.id)) {
      throw new Error('This project contains an invalid or duplicate component ID.');
    }
    ids.add(optic.id);
    const definition = components[optic.type];
    return {
      id: optic.id, type: optic.type, name: valueText(optic.name, 120) || definition.name,
      x: finite(optic.x, 0), y: finite(optic.y, 0), angle: normalizeAngle(finite(optic.angle, 0)),
      label: choice(optic.label, [...labelPositions, 'default', 'hidden'], 'default'),
      params: componentParameters(optic.type, optic.params),
    };
  });
  const figure = value.figure ?? {};
  const bounds = figure.bounds ?? {};
  const defaults = defaultFigure.bounds;
  const pins = itemList(value.pins).filter(Boolean).map((pin) => ({
    id: valueText(pin.id, 120) || componentId(), x: finite(pin.x, 0), y: finite(pin.y, 0),
    title: valueText(pin.title, 120) || 'Observation', notes: valueText(pin.notes, 50000),
    include: pin.include === true,
  }));
  if (new Set(pins.map((pin) => pin.id)).size !== pins.length) throw new Error('This project contains duplicate pin IDs.');
  return {
    version: 1, name: valueText(value.name, 120) || 'Untitled setup', optics, pins,
    notes: valueText(value.notes, 50000),
    records: Object.fromEntries(optics.filter((optic) => Object.hasOwn(value.records ?? {}, optic.id))
      .map((optic) => [optic.id, normalizeRecord(value.records[optic.id], optic.type)])),
    settings: {
      grid: value.settings?.grid !== false, snap: value.settings?.snap === true,
      gridMode: choice(value.settings?.gridMode, ['inch', 'metric'],
        value.settings?.gridSize === undefined ? defaultBenchSettings.gridMode : 'metric'),
      inchSnap: choice(value.settings?.inchSnap, inchSnapOptions.map(([key]) => key), defaultBenchSettings.inchSnap),
      gridSize: finite(value.settings?.gridSize, defaultBenchSettings.gridSize, 1, 1000),
    },
    figure: {
      style: choice(figure.style, Object.keys(styles), defaultFigure.style),
      colourByWavelength: figure.colourByWavelength === true,
      rayColor: /^#[0-9a-f]{6}$/i.test(figure.rayColor) ? figure.rayColor : '',
      rayWidth: finite(figure.rayWidth, defaultFigure.rayWidth, 0.25, 10),
      rayPattern: choice(figure.rayPattern, ['solid', 'dashed', 'dotted'], defaultFigure.rayPattern),
      arrows: figure.arrows !== false, labels: figure.labels !== false,
      labelPosition: choice(figure.labelPosition, labelPositions, defaultFigure.labelPosition),
      background: choice(figure.background, ['white', 'transparent'], defaultFigure.background),
      bounds: {
        x: finite(bounds.x, defaults.x), y: finite(bounds.y, defaults.y),
        width: finite(bounds.width, defaults.width, 1, 200000),
        height: finite(bounds.height, defaults.height, 1, 200000),
      },
    },
  };
}

let database;
function openDatabase() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return database;
}

export async function readAutosave() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).get(ACTIVE);
    request.onsuccess = () => resolve(request.result ? normalizeProject(request.result) : null);
    request.onerror = () => reject(request.error);
  });
}

export async function writeAutosave(project) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite');
    transaction.objectStore(STORE).put(project, ACTIVE);
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    transaction.onerror = () => reject(transaction.error);
  });
}

export async function imageFromFile(file) {
  if (!TYPES.has(file.type)) throw new Error('Choose a PNG, JPEG, WebP, GIF or AVIF image.');
  if (file.size > MAX_IMAGE_SIZE) throw new Error('Choose an image under 15 MB.');
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  const image = { id: componentId(), name: file.name, data };
  const preview = new Image();
  preview.src = data;
  try { await preview.decode(); } catch { throw new Error('The browser could not read this image.'); }
  return image;
}

export function parseSpectrum(text, name) {
  const rows = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/).filter((row) => row.trim());
  const separator = rows[0]?.includes(',') ? ',' : '\t';
  const cells = (row) => row.split(separator).map((value) => value.trim().replace(/^"(.*)"$/, '$1'));
  const isNumeric = (value) => value !== '' && Number.isFinite(Number(value));
  const first = cells(rows[0] ?? '');
  const header = first.length === 2 && first.every((value) => value && !isNumeric(value));
  const points = rows.slice(header ? 1 : 0).map((row) => {
    const values = cells(row);
    if (values.length !== 2 || !values.every(isNumeric)) throw new Error('Use two numeric columns with an optional header row.');
    return values.map(Number);
  });
  if (points.length < 2 || points.length > MAX_CSV_POINTS) {
    throw new Error('Include 2–25,000 data rows in the spectrum.');
  }
  const axis = (value) => {
    const match = value.match(/^(.*?)\s*[\[(]([^\])]+)[\])]$/);
    return match ? [match[1].trim(), match[2].trim()] : [value, ''];
  };
  const [xLabel, xUnit] = header ? axis(first[0]) : ['Wavelength', ''];
  const [yLabel, yUnit] = header ? axis(first[1]) : ['Intensity', ''];
  return { kind: 'csv', name, points, xLabel, xUnit, yLabel, yUnit };
}

export function download(content, type, filename) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function fileStem(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'optical-bench';
}
