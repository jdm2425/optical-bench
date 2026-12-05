import { fibreWorld } from './fibre.js';
import { components, opticSpan } from './library.js';
import { angledMirrorFaces, intersectReflector } from './reflectors.js';

const EPSILON = 0.0001;
const MAX_DEPTH = 30;
const MAX_SEGMENTS = 6000;
export const LASER_EXIT = 27;

const dot = (a, b) => a.x * b.x + a.y * b.y;
const sum = (a, b, scale = 1) => ({ x: a.x + scale * b.x, y: a.y + scale * b.y });
const unit = (vector) => sum({ x: 0, y: 0 }, vector, 1 / Math.hypot(vector.x, vector.y));

export function opticAxes(angle) {
  const radians = angle * Math.PI / 180;
  const normal = { x: Math.cos(radians), y: Math.sin(radians) };
  return { normal, tangent: { x: -normal.y, y: normal.x } };
}

function reflection(direction, normal) {
  return sum(direction, normal, -2 * dot(direction, normal));
}

function splitRay(ray, normal, reflectivity) {
  return [
    { direction: reflection(ray.direction, normal), fraction: reflectivity / 100 },
    { direction: ray.direction, fraction: 1 - reflectivity / 100 },
  ];
}

// Each behavior receives the incident ray, the surface coordinates, and its parameters.
export const behaviors = {
  reflect({ ray, normal, params }) {
    return [{ direction: reflection(ray.direction, normal), fraction: params.reflectivity / 100 }];
  },
  split({ ray, normal, params }) {
    return splitRay(ray, normal, params.reflectivity);
  },
  dichroic({ ray, normal, params }) {
    const inBand = Math.abs(ray.wavelength - params.reflectionWavelength) <= params.bandwidth / 2;
    return splitRay(ray, normal, inBand ? params.inBandReflectivity : params.outOfBandReflectivity);
  },
  focus({ ray, normal, tangent, normalVelocity, offset, params }) {
    const slope = dot(ray.direction, tangent) / Math.abs(normalVelocity);
    const axis = sum({ x: 0, y: 0 }, normal, Math.sign(normalVelocity));
    return [{ direction: unit(sum(axis, tangent, slope - offset / params.focalLength)), fraction: 1 }];
  },
  fibre({ optic, params }) {
    return [{
      origin: fibreWorld(optic, { x: params.outputX, y: params.outputY }),
      direction: opticAxes(optic.angle + params.outputAngle).normal,
      fraction: params.transmission / 100,
    }];
  },
  transmit({ ray, params }) {
    return [{ direction: ray.direction, fraction: params.transmission / 100 }];
  },
  convert({ ray, params }) {
    const outputs = (params.outputs ?? []).filter((output) =>
      output.inputWavelength == null || output.inputWavelength === ray.wavelength);
    const total = outputs.reduce((sum, output) => sum + output.efficiency, 0);
    const transmission = params.transmission / 100;
    const shares = new Map([[ray.wavelength, Math.max(0, 1 - total / 100)]]);
    for (const output of outputs) {
      const share = output.efficiency / Math.max(100, total);
      shares.set(output.wavelength, (shares.get(output.wavelength) ?? 0) + share);
    }
    return [...shares].map(([wavelength, share]) => ({
      wavelength, direction: ray.direction, fraction: share * transmission,
    }));
  },
  clip({ ray, params, offset }) {
    const opening = Math.min(params.diameter, params.opening);
    return Math.abs(offset) <= opening / 2 && opening > 0
      ? [{ direction: ray.direction, fraction: 1 }] : [];
  },
  stop() { return []; },
};

function traceSurfaces(optic) {
  const definition = components[optic.type];
  const { normal, tangent } = opticAxes(optic.angle);
  if (!definition.planarFaces) return [{ optic, normal, tangent, profile: definition.surface }];
  const transform = ({ x, y }) => sum(sum({ x: 0, y: 0 }, normal, x), tangent, y);
  return angledMirrorFaces(definition.planarFaces, optic.params).map((face) => {
    const from = sum(optic, transform(face.from));
    const edge = transform(sum(face.to, face.from, -1));
    return {
      optic, normal: transform(face.normal),
      face: { from, tangent: unit(edge), length: Math.hypot(edge.x, edge.y), reflective: face.reflective },
    };
  });
}

function nearestHit(ray, surfaces) {
  let nearest;
  for (const surface of surfaces) {
    if (surface === ray.previous) continue;
    const { optic, normal, tangent, profile, face } = surface;
    const localOrigin = sum(ray.origin, optic, -1);
    if (profile) {
      const hit = intersectReflector(profile, optic.params,
        { x: dot(localOrigin, normal), y: dot(localOrigin, tangent) },
        { x: dot(ray.direction, normal), y: dot(ray.direction, tangent) });
      if (hit && (!nearest || hit.distance < nearest.distance)) {
        const hitNormal = sum({ x: normal.x * hit.normal.x, y: normal.y * hit.normal.x }, tangent, hit.normal.y);
        nearest = { ...surface, distance: hit.distance, point: sum(ray.origin, ray.direction, hit.distance), normal: hitNormal, surface };
      }
      continue;
    }
    const normalVelocity = dot(ray.direction, normal);
    if (Math.abs(normalVelocity) < EPSILON || (face && normalVelocity >= 0) ||
      (optic.type === 'fibre' && normalVelocity <= 0)) continue;
    const origin = face ? sum(ray.origin, face.from, -1) : localOrigin;
    const distance = -dot(origin, normal) / normalVelocity;
    if (distance < EPSILON || (nearest && distance >= nearest.distance)) continue;
    const point = sum(ray.origin, ray.direction, distance);
    const offset = face ? dot(sum(point, face.from, -1), face.tangent) : dot(sum(point, optic, -1), tangent);
    if (face ? offset < -EPSILON || offset > face.length + EPSILON
      : Math.abs(offset) > opticSpan(optic) / 2 + EPSILON) continue;
    nearest = { ...surface, distance, point, offset, normalVelocity, surface };
  }
  return nearest;
}

function emit(optic) {
  const { normal, tangent } = opticAxes(optic.angle);
  const { beamWidth, rayCount, power, wavelength } = optic.params;
  const face = sum(optic, normal, LASER_EXIT);
  return Array.from({ length: rayCount }, (_, index) => {
    const fraction = rayCount === 1 ? 0 : index / (rayCount - 1) - 0.5;
    return {
      origin: sum(face, tangent, fraction * beamWidth), direction: normal,
      power: power / rayCount, wavelength, relative: 1, main: index === Math.floor(rayCount / 2),
      previous: null, depth: 0,
    };
  });
}

function addSpectralPower(spectrum, wavelength, power) {
  spectrum.set(wavelength, (spectrum.get(wavelength) ?? 0) + power);
}

export function traceScene(optics) {
  const segments = [];
  const readings = Object.fromEntries(optics.map((optic) => [optic.id, {
    hits: 0, power: 0, spectrum: new Map(), outputSpectrum: new Map(),
  }]));
  const sources = optics.filter((optic) => components[optic.type].behavior === 'emit');
  const surfaces = optics.filter((optic) => components[optic.type].behavior !== 'emit' &&
    (optic.type !== 'fibre' || optic.params.traceFibre))
    .flatMap(traceSurfaces);
  const queue = sources.flatMap(emit);
  let truncated = false;

  for (let index = 0; index < queue.length; index++) {
    if (segments.length >= MAX_SEGMENTS) {
      truncated = true;
      break;
    }
    const ray = queue[index];
    const hit = nearestHit(ray, surfaces);
    segments.push({
      from: ray.origin, to: hit?.point, direction: ray.direction,
      relative: ray.relative, main: ray.main, wavelength: ray.wavelength,
    });
    if (!hit) continue;

    const reading = readings[hit.optic.id];
    if (ray.previous?.optic !== hit.optic) {
      reading.hits++;
      reading.power += ray.power;
      addSpectralPower(reading.spectrum, ray.wavelength, ray.power);
    }
    // The uncoated prism back and the exact ridge have no modeled reflected path.
    if (hit.face && (!hit.face.reflective ||
      Math.hypot(hit.point.x - hit.optic.x, hit.point.y - hit.optic.y) <= EPSILON)) continue;
    const behavior = components[hit.optic.type].behavior;
    const branches = behaviors[behavior]({ ...hit, ray, params: hit.optic.params });
    for (const branch of branches) {
      if (branch.fraction <= 0) continue;
      const wavelength = branch.wavelength ?? ray.wavelength;
      const power = ray.power * branch.fraction;
      if (behavior === 'convert') addSpectralPower(reading.outputSpectrum, wavelength, power);
      if (ray.depth >= MAX_DEPTH) {
        truncated = true;
        continue;
      }
      if (behavior === 'fibre' && power > 0) {
        addSpectralPower(reading.outputSpectrum, wavelength, power);
      }
      queue.push({
        origin: branch.origin ?? hit.point, direction: branch.direction, power, wavelength,
        relative: ray.relative * branch.fraction, main: ray.main, previous: hit.surface, depth: ray.depth + 1,
      });
    }
  }
  return { segments, readings, sourceCount: sources.length, truncated };
}
