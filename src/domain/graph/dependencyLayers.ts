import type { DependencyEdge, FileNodeData } from '../types';

function selectNextCycleSeed(
  files: FileNodeData[],
  visited: Set<string>,
  inDegree: Map<string, number>,
  layer: Map<string, number>,
): string | null {
  let bestPath: string | null = null;
  let bestInDegree = Infinity;
  let bestLayer = -1;

  for (const file of files) {
    if (visited.has(file.path)) continue;
    const deg = inDegree.get(file.path) ?? 0;
    const currentLayer = layer.get(file.path) ?? 0;
    if (deg < bestInDegree || (deg === bestInDegree && currentLayer > bestLayer)) {
      bestPath = file.path;
      bestInDegree = deg;
      bestLayer = currentLayer;
    }
  }

  return bestPath;
}

export function computeDependencyLayers(
  files: FileNodeData[],
  edges: DependencyEdge[],
): Map<string, number> {
  const layer = new Map<string, number>();
  const adjacency = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const file of files) {
    layer.set(file.path, 0);
    adjacency.set(file.path, []);
    inDegree.set(file.path, 0);
  }

  for (const edge of edges) {
    if (!adjacency.has(edge.source) || !inDegree.has(edge.target)) continue;
    adjacency.get(edge.source)!.push(edge.target);
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
  }

  const queue: string[] = files
    .filter((file) => (inDegree.get(file.path) ?? 0) === 0)
    .map((file) => file.path);
  const visited = new Set<string>();
  let head = 0;

  const drainQueue = () => {
    while (head < queue.length) {
      const current = queue[head++];
      if (visited.has(current)) continue;
      visited.add(current);
      const currentLayer = layer.get(current) ?? 0;

      for (const next of adjacency.get(current) ?? []) {
        if (visited.has(next)) continue;
        layer.set(next, Math.max(layer.get(next) ?? 0, currentLayer + 1));
        const remaining = (inDegree.get(next) ?? 0) - 1;
        inDegree.set(next, remaining);
        if (remaining <= 0) {
          queue.push(next);
        }
      }
    }
  };

  drainQueue();

  while (visited.size < files.length) {
    const seedPath = selectNextCycleSeed(files, visited, inDegree, layer);
    if (!seedPath) break;
    queue.push(seedPath);
    drainQueue();
  }

  return layer;
}
