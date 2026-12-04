export const FIBRE_BEND_LIMIT = 12;
export const FIBRE_ROUTE_LIMIT = 200000;

export function normalizeFibreBends(value) {
  const bends = Array.isArray(value) ? value : [{ x: 40, y: 35 }, { x: 100, y: 35 }];
  const clamp = (coordinate) => Math.max(-FIBRE_ROUTE_LIMIT, Math.min(FIBRE_ROUTE_LIMIT, coordinate));
  return bends.slice(0, FIBRE_BEND_LIMIT).filter((point) =>
    Number.isFinite(point?.x) && Number.isFinite(point?.y))
    .map(({ x, y }) => ({ x: clamp(x), y: clamp(y) }));
}

export function fibrePoints(params) {
  return [{ x: 0, y: 0 }, ...params.bends, { x: params.outputX, y: params.outputY }];
}

function rotate({ x, y }, angle) {
  const radians = angle * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return { x: x * cos - y * sin, y: x * sin + y * cos };
}

export function fibreWorld(optic, point) {
  const offset = rotate(point, optic.angle);
  return { x: optic.x + offset.x, y: optic.y + offset.y };
}

export function fibreLocal(optic, point) {
  return rotate({ x: point.x - optic.x, y: point.y - optic.y }, -optic.angle);
}

export function insertFibreBend(params) {
  const points = fibrePoints(params);
  let longest = -1;
  let index = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const length = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
    if (length > longest) {
      longest = length;
      index = i;
    }
  }
  const from = points[index];
  const to = points[index + 1];
  params.bends.splice(index, 0, { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
}

export function fibreSegments(params) {
  const points = fibrePoints(params);
  return points.slice(1).map((end, index) => {
    const start = points[index];
    const previous = points[index - 1] ?? start;
    const next = points[index + 2] ?? end;
    const distance = Math.hypot(end.x - start.x, end.y - start.y);
    const entry = index === 0 ? { x: distance / 3, y: 0 }
      : { x: (end.x - previous.x) / 6, y: (end.y - previous.y) / 6 };
    const exit = index === points.length - 2 ? rotate({ x: distance / 3, y: 0 }, params.outputAngle)
      : { x: (next.x - start.x) / 6, y: (next.y - start.y) / 6 };
    return [
      { x: start.x + entry.x, y: start.y + entry.y },
      { x: end.x - exit.x, y: end.y - exit.y },
      end,
    ];
  });
}
