import type { EvalScore } from '../types/chess';
import { evalToBarPercent, evalToWhiteWinProbability } from './uciParser';

export interface CachedEvalEntry {
  score: EvalScore;
  depth: number;
}

export interface StabilizerInput {
  fen: string;
  incomingScore: EvalScore | null;
  incomingDepth: number;
  isSearching: boolean;
  storedMoveEval?: EvalScore | null;
  cache: Map<string, CachedEvalEntry>;
  displayed: {
    fen: string | null;
    score: EvalScore | null;
    depth: number;
  };
}

export interface StabilizerOutput {
  score: EvalScore | null;
  depth: number;
  barPercent: number;
  winProb: number;
  isStabilizing: boolean;
  nextDisplayed: {
    fen: string;
    score: EvalScore | null;
    depth: number;
  };
}

export const MIN_STABLE_DEPTH = 6;

export const SAME_FEN_CP_DEADBAND = 14;

export const SAME_FEN_BAR_DEADBAND = 1.0;

export const MAX_EVAL_CACHE_SIZE = 500;

export function writeCachedEval(
  cache: Map<string, CachedEvalEntry>,
  key: string,
  entry: CachedEvalEntry
): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_EVAL_CACHE_SIZE) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, entry);
}

export function positionKeyFromFen(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  if (parts.length >= 5) {
    return `${parts[0]} ${parts[1]} ${parts[2]} ${parts[3]} ${parts[4]}`;
  }
  if (parts.length === 4) {
    return `${parts[0]} ${parts[1]} ${parts[2]} ${parts[3]} 0`;
  }
  return fen.trim();
}

function isForcedMate(score: EvalScore | null | undefined): boolean {
  return Boolean(score && score.type === 'mate');
}

function scoresDifferSignificantly(prev: EvalScore, next: EvalScore, nextDepth: number): boolean {
  if (prev.type !== next.type) return true;
  if (prev.type === 'mate' && next.type === 'mate') {
    return prev.value !== next.value;
  }
  const cpDelta = Math.abs(next.value - prev.value);
  const barDelta = Math.abs(evalToBarPercent(next) - evalToBarPercent(prev));

  if (nextDepth >= 14) {
    return cpDelta >= 6 || barDelta >= 0.4;
  }
  return cpDelta >= SAME_FEN_CP_DEADBAND || barDelta >= SAME_FEN_BAR_DEADBAND;
}

export function stabilizeEvaluation(input: StabilizerInput): StabilizerOutput {
  const { fen, incomingScore, incomingDepth, isSearching, storedMoveEval, cache, displayed } = input;
  const key = positionKeyFromFen(fen);
  const cached = cache.get(key) ?? null;
  if (cached) {
    cache.delete(key);
    cache.set(key, cached);
  }

  let candidateScore: EvalScore | null = null;
  let candidateDepth = 0;

  if (cached) {
    candidateScore = cached.score;
    candidateDepth = cached.depth;
  } else if (storedMoveEval) {
    candidateScore = storedMoveEval;
    candidateDepth = MIN_STABLE_DEPTH;
  }

  if (incomingScore) {
    const isTerminal = !isSearching && incomingDepth === 0;
    const isFinalSearchResult = !isSearching && incomingDepth > 0;
    const isDeepEnough = incomingDepth >= MIN_STABLE_DEPTH || isForcedMate(incomingScore) || isTerminal;
    const improvesDepth = incomingDepth >= candidateDepth || isTerminal;

    if (isTerminal || isFinalSearchResult) {
      candidateScore = incomingScore;
      candidateDepth = incomingDepth;
      if (incomingDepth >= MIN_STABLE_DEPTH || isTerminal) {
        writeCachedEval(cache, key, { score: incomingScore, depth: incomingDepth });
      }
    } else if (isDeepEnough && improvesDepth) {
      candidateScore = incomingScore;
      candidateDepth = incomingDepth;
      writeCachedEval(cache, key, { score: incomingScore, depth: incomingDepth });
    } else if (!candidateScore && incomingDepth >= 4) {
      candidateScore = incomingScore;
      candidateDepth = incomingDepth;
    }
  }

  let finalScore = candidateScore;
  let finalDepth = candidateDepth;

  if (!finalScore) {
    if (displayed.fen === fen && displayed.score) {
      finalScore = displayed.score;
      finalDepth = displayed.depth;
    } else if (displayed.score && isSearching) {
      finalScore = displayed.score;
      finalDepth = 0;
    }
  } else if (
    displayed.fen === fen &&
    displayed.score &&
    isSearching &&
    finalDepth < 16 &&
    !scoresDifferSignificantly(displayed.score, finalScore, finalDepth)
  ) {
    finalScore = displayed.score;
  }

  const barPercent = evalToBarPercent(finalScore);
  const winProb = finalScore ? Math.round(evalToWhiteWinProbability(finalScore)) : 50;
  const isStabilizing = isSearching && finalDepth < MIN_STABLE_DEPTH;

  return {
    score: finalScore,
    depth: finalDepth,
    barPercent,
    winProb,
    isStabilizing,
    nextDisplayed: {
      fen,
      score: finalScore,
      depth: finalDepth,
    },
  };
}
