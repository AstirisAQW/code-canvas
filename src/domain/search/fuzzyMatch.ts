export interface MatchResult {
  score: number;
  indices: number[];
}

const SEPARATOR_CHARS = new Set(['/', '\\', '.', '-', '_', ' ', ':']);

function isBoundary(target: string, index: number): boolean {
  if (index === 0) return true;
  const prev = target[index - 1];
  const curr = target[index];
  if (SEPARATOR_CHARS.has(prev)) return true;
  return prev >= 'a' && prev <= 'z' && curr >= 'A' && curr <= 'Z';
}

function greedyFuzzyMatch(query: string, target: string): MatchResult | null {
  const qLower = query.toLowerCase();
  const tLower = target.toLowerCase();
  const indices: number[] = [];

  let qIndex = 0;
  let score = 0;

  for (let tIndex = 0; tIndex < tLower.length && qIndex < qLower.length; tIndex++) {
    if (tLower[tIndex] === qLower[qIndex]) {
      const prevMatch = indices.length > 0 ? indices[indices.length - 1] : -1;
      score += 10;
      if (isBoundary(target, tIndex)) score += 35;
      if (prevMatch === tIndex - 1) score += 28;
      if (target[tIndex] === query[qIndex]) score += 4;
      indices.push(tIndex);
      qIndex += 1;
    }
  }

  if (qIndex < qLower.length) return null;
  score -= target.length * 0.5;
  return { score, indices };
}

const MAX_DP_QUERY_LENGTH = 32;
const MAX_DP_TARGET_LENGTH = 256;
const CONTIGUOUS_RUN_BONUS = 30;
const GAP_PENALTY = 2;

function isSubsequence(needle: string, haystack: string): boolean {
  let needleIndex = 0;
  for (let haystackIndex = 0; haystackIndex < haystack.length && needleIndex < needle.length; haystackIndex++) {
    if (haystack[haystackIndex] === needle[needleIndex]) {
      needleIndex += 1;
    }
  }
  return needleIndex === needle.length;
}

export function fuzzyMatch(query: string, target: string): MatchResult | null {
  const trimmed = query.trim();
  if (!trimmed || !target) return null;

  const qLen = trimmed.length;
  const tLen = target.length;
  if (qLen > tLen) return null;

  const qLower = trimmed.toLowerCase();
  const tLower = target.toLowerCase();

  if (!isSubsequence(qLower, tLower)) return null;

  if (qLen > MAX_DP_QUERY_LENGTH || tLen > MAX_DP_TARGET_LENGTH) {
    return greedyFuzzyMatch(trimmed, target);
  }

  const NEG_INF = -1e9;
  const dp: number[][] = Array.from({ length: qLen }, () => new Array<number>(tLen).fill(NEG_INF));
  const parent: number[][] = Array.from({ length: qLen }, () => new Array<number>(tLen).fill(-1));

  for (let t = 0; t < tLen; t++) {
    if (tLower[t] !== qLower[0]) continue;
    let charScore = 10;
    if (t === 0) charScore += 60;
    if (isBoundary(target, t)) charScore += 40;
    if (target[t] === trimmed[0]) charScore += 4;
    charScore -= t * 1.5;
    dp[0][t] = charScore;
  }

  for (let q = 1; q < qLen; q++) {
    let bestPrevScore = NEG_INF;
    let bestPrevIndex = -1;

    for (let t = q; t < tLen; t++) {
      const candidatePrev = dp[q - 1][t - 1];
      const shiftedBest = bestPrevScore - GAP_PENALTY;
      if (candidatePrev !== NEG_INF && candidatePrev > shiftedBest) {
        bestPrevScore = candidatePrev;
        bestPrevIndex = t - 1;
      } else if (bestPrevScore !== NEG_INF) {
        bestPrevScore = shiftedBest;
      }

      if (tLower[t] !== qLower[q]) continue;

      let baseBonus = 10;
      if (isBoundary(target, t)) baseBonus += 40;
      if (target[t] === trimmed[q]) baseBonus += 4;

      let bestScore = NEG_INF;
      let chosenPrev = -1;

      if (dp[q - 1][t - 1] !== NEG_INF) {
        bestScore = dp[q - 1][t - 1] + baseBonus + CONTIGUOUS_RUN_BONUS;
        chosenPrev = t - 1;
      }

      if (bestPrevIndex !== -1 && bestPrevIndex !== t - 1) {
        const jumpScore = bestPrevScore + baseBonus;
        if (jumpScore > bestScore) {
          bestScore = jumpScore;
          chosenPrev = bestPrevIndex;
        }
      }

      dp[q][t] = bestScore;
      parent[q][t] = chosenPrev;
    }
  }

  let endIndex = -1;
  let bestFinalScore = NEG_INF;
  for (let t = qLen - 1; t < tLen; t++) {
    if (dp[qLen - 1][t] > bestFinalScore) {
      bestFinalScore = dp[qLen - 1][t];
      endIndex = t;
    }
  }

  if (endIndex === -1) return null;

  const indices = new Array<number>(qLen);
  let cursor = endIndex;
  for (let q = qLen - 1; q >= 0; q--) {
    indices[q] = cursor;
    cursor = parent[q][cursor];
  }

  let finalScore = bestFinalScore - tLen * 0.5;
  if (tLower === qLower) {
    finalScore += 1000;
    if (target === trimmed) finalScore += 50;
  } else if (tLower.startsWith(qLower)) {
    finalScore += 300;
  }

  return { score: finalScore, indices };
}

export function substringMatch(
  query: string,
  target: string,
  preLoweredQuery?: string,
  preLoweredTarget?: string,
): MatchResult | null {
  const trimmed = preLoweredQuery !== undefined ? query : query.trim();
  if (!trimmed || !target) return null;

  const qLower = preLoweredQuery ?? trimmed.toLowerCase();
  const tLower = preLoweredTarget ?? target.toLowerCase();
  const matchStart = tLower.indexOf(qLower);
  if (matchStart === -1) return null;

  const indices: number[] = [];
  for (let offset = 0; offset < trimmed.length; offset++) {
    indices.push(matchStart + offset);
  }

  let score = 100 - matchStart * 0.5;
  if (isBoundary(target, matchStart)) score += 30;
  if (target.slice(matchStart, matchStart + trimmed.length) === trimmed) score += 10;

  return { score, indices };
}
