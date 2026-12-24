export interface PathPoint {
  x: number;
  y: number;
}

function secant(start: PathPoint, end: PathPoint): number {
  return end.x === start.x ? 0 : (end.y - start.y) / (end.x - start.x);
}

function tangents(points: readonly PathPoint[]): number[] {
  const slopes = points.slice(1).map((end, index) => secant(points[index] ?? end, end));
  return points.map((_, index) => {
    const before = slopes[index - 1] ?? slopes[index] ?? 0;
    const after = slopes[index] ?? before;
    return before * after > 0 ? (2 * before * after) / (before + after) : 0;
  });
}

function hermite(start: number, end: number, lead: number, trail: number, share: number) {
  const square = share * share;
  const cube = square * share;
  return (
    (2 * cube - 3 * square + 1) * start +
    (cube - 2 * square + share) * lead +
    (3 * square - 2 * cube) * end +
    (cube - square) * trail
  );
}

export function morphPath(points: readonly PathPoint[], vertices: number): string {
  if (points.length === 0) return "";
  const total = Math.max(vertices, points.length);
  const last = points.length - 1;
  const anchor = (index: number) => Math.round((index / Math.max(1, last)) * (total - 1));
  const slopes = tangents(points);
  let from = 0;
  const commands = Array.from({ length: total }, (_, vertex) => {
    while (from < last - 1 && vertex > anchor(from + 1)) from += 1;
    const start = points[from] ?? { x: 0, y: 0 };
    const end = points[Math.min(from + 1, last)] ?? start;
    const span = anchor(from + 1) - anchor(from) || 1;
    const share = last === 0 ? 0 : Math.min(1, (vertex - anchor(from)) / span);
    const width = end.x - start.x;
    const x = start.x + width * share;
    const lead = (slopes[from] ?? 0) * width;
    const trail = (slopes[from + 1] ?? 0) * width;
    const y = hermite(start.y, end.y, lead, trail, share);
    return `${vertex ? "L" : "M"} ${x.toFixed(2)} ${y.toFixed(2)}`;
  });
  return commands.join(" ");
}
