export interface PathPoint {
  x: number;
  y: number;
}

export function morphPath(points: readonly PathPoint[], vertices: number): string {
  if (points.length === 0) return "";
  const total = Math.max(vertices, points.length);
  const last = points.length - 1;
  const anchor = (index: number) => Math.round((index / Math.max(1, last)) * (total - 1));
  let from = 0;
  const commands = Array.from({ length: total }, (_, vertex) => {
    while (from < last - 1 && vertex > anchor(from + 1)) from += 1;
    const start = points[from] ?? { x: 0, y: 0 };
    const end = points[Math.min(from + 1, last)] ?? start;
    const span = anchor(from + 1) - anchor(from) || 1;
    const share = last === 0 ? 0 : Math.min(1, (vertex - anchor(from)) / span);
    const x = start.x + (end.x - start.x) * share;
    const y = start.y + (end.y - start.y) * share;
    return `${vertex ? "L" : "M"} ${x.toFixed(2)} ${y.toFixed(2)}`;
  });
  return commands.join(" ");
}
