// Local X is the centre normal, pointing away from the reflective face.
// The clear aperture is measured along local Y, the centre tangent.
const EPSILON = 1e-7;

function roots(a, b, c) {
  if (Math.abs(a) < 1e-14) return Math.abs(b) > 1e-14 ? [-c / b] : [];
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return [];
  const q = -(b + (b >= 0 ? 1 : -1) * Math.sqrt(discriminant)) / 2;
  return q === 0 ? [-b / (2 * a)] : [q / a, c / q].sort((first, second) => first - second);
}

function parabola(params) {
  const halfAngle = params.offAxisAngle * Math.PI / 360;
  return { s: Math.sin(halfAngle), c: Math.cos(halfAngle), f: params.focalLength };
}

export function reflectorProfile(surface, params) {
  const half = params.diameter / 2;
  if (surface === 'sphere') {
    const radius = 2 * params.focalLength;
    const edge = Math.min(half, Math.abs(radius));
    return { min: -edge, max: edge, at: (y) => -y * y /
      (radius + Math.sign(radius) * Math.sqrt(Math.max(0, radius * radius - y * y))) };
  }
  const { s, c, f } = parabola(params);
  // The centre branch of (sX + cY)² + 4fcX = 0.
  return {
    min: s > 0 ? Math.max(-half, -f / s) : -half,
    max: s < 0 ? Math.min(half, -f / s) : half,
    at: (y) => -c * y * y / (s * y + 2 * f + 2 * Math.sqrt(Math.max(0, f * (f + s * y)))),
  };
}

export function intersectReflector(surface, params, origin, direction) {
  let distances;
  let surfaceNormal;
  const { x, y } = origin;
  const { x: dx, y: dy } = direction;
  if (surface === 'sphere') {
    const radius = 2 * params.focalLength;
    const sign = Math.sign(radius);
    distances = roots(dx * dx + dy * dy, 2 * ((x + radius) * dx + y * dy), x * (x + 2 * radius) + y * y);
    surfaceNormal = (px, py) => ({ x: sign * (px + radius), y: sign * py });
  } else {
    const { s, c, f } = parabola(params);
    const transverse = s * x + c * y;
    const transverseVelocity = s * dx + c * dy;
    const coefficient = 4 * f * c;
    distances = roots(transverseVelocity ** 2, 2 * transverse * transverseVelocity + coefficient * dx,
      transverse ** 2 + coefficient * x);
    surfaceNormal = (px, py) => {
      const coordinate = s * px + c * py;
      return { x: 2 * s * coordinate + coefficient, y: 2 * c * coordinate };
    };
  }

  for (const distance of distances) {
    if (distance <= EPSILON) continue;
    const py = y + distance * dy;
    if (Math.abs(py) > params.diameter / 2 + EPSILON) continue;
    const normal = surfaceNormal(x + distance * dx, py);
    if (normal.x < -EPSILON || normal.x * dx + normal.y * dy <= EPSILON) continue;
    const length = Math.hypot(normal.x, normal.y);
    return { distance, normal: { x: normal.x / length, y: normal.y / length } };
  }
  return null;
}


// The optic origin is the ridge. Both parts share a cross-section, with opposite
// active sides of the two legs. A solid prism also has an uncoated back.
export function angledMirrorHalf(kind, params) {
  return kind === 'roof' ? params.diameter / 2 : params.legLength / Math.SQRT2;
}

export function angledMirrorFaces(kind, params) {
  const half = angledMirrorHalf(kind, params);
  const ridge = { x: 0, y: 0 };
  const top = { x: -half, y: -half };
  const bottom = { x: -half, y: half };
  const side = (kind === 'roof' ? -1 : 1) / Math.SQRT2;
  const faces = [
    { from: top, to: ridge, normal: { x: side, y: -side }, reflective: true },
    { from: ridge, to: bottom, normal: { x: side, y: side }, reflective: true },
  ];
  if (kind === 'prism') faces.push({ from: bottom, to: top, normal: { x: -1, y: 0 }, reflective: false });
  return faces;
}
