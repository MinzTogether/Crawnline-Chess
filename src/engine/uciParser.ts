import type { Color } from 'chess.js';
import type { EngineLine, EvalScore, MoveClassification } from '../types/chess';

export function parseUciInfoLine(line: string, sideToMove: Color): EngineLine | null {
  if (!line.startsWith('info ')) return null;
  if (!line.includes(' score ') || !line.includes(' pv ')) return null;
  if (line.includes(' lowerbound ') || line.includes(' upperbound ')) return null;

  const tokens = line.trim().split(/\s+/);
  let depth = 0;
  let seldepth = 0;
  let multipv = 1;
  let nodes = 0;
  let nps = 0;
  let scoreType: 'cp' | 'mate' | null = null;
  let rawScore = 0;
  let pvIndex = -1;

  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === 'depth' && i + 1 < tokens.length) {
      depth = parseInt(tokens[++i], 10) || 0;
    } else if (tok === 'seldepth' && i + 1 < tokens.length) {
      seldepth = parseInt(tokens[++i], 10) || 0;
    } else if (tok === 'multipv' && i + 1 < tokens.length) {
      multipv = parseInt(tokens[++i], 10) || 1;
    } else if (tok === 'nodes' && i + 1 < tokens.length) {
      nodes = parseInt(tokens[++i], 10) || 0;
    } else if (tok === 'nps' && i + 1 < tokens.length) {
      nps = parseInt(tokens[++i], 10) || 0;
    } else if (tok === 'score' && i + 2 < tokens.length) {
      const kind = tokens[++i];
      if (kind === 'cp' || kind === 'mate') {
        scoreType = kind;
        rawScore = parseInt(tokens[++i], 10) || 0;
      }
    } else if (tok === 'pv') {
      pvIndex = i + 1;
      break;
    }
  }

  if (!scoreType || pvIndex === -1 || pvIndex >= tokens.length) {
    return null;
  }

  const pvUci = tokens.slice(pvIndex).filter((t) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(t));
  if (pvUci.length === 0) return null;

  const perspectiveSign = sideToMove === 'w' ? 1 : -1;
  const normalizedValue = rawScore * perspectiveSign;

  return {
    multipv,
    depth,
    seldepth: seldepth || depth,
    score: {
      type: scoreType,
      value: normalizedValue,
    },
    nodes,
    nps,
    pvUci,
    pvSan: [],
  };
}

export function isValidFenString(fen: string): boolean {
  if (typeof fen !== 'string') return false;
  const trimmed = fen.trim();
  if (!trimmed) return false;
  const fields = trimmed.split(/\s+/);
  if (fields.length < 4 || fields.length > 6) return false;

  const ranks = fields[0].split('/');
  if (ranks.length !== 8) return false;

  for (const rank of ranks) {
    let fileCount = 0;
    for (const ch of rank) {
      if (ch >= '1' && ch <= '8') {
        fileCount += parseInt(ch, 10);
      } else if (/^[prnbqkPRNBQK]$/.test(ch)) {
        fileCount += 1;
      } else {
        return false;
      }
    }
    if (fileCount !== 8) return false;
  }

  if (fields[1] !== 'w' && fields[1] !== 'b') return false;
  if (!/^(-|[KQkqA-Ha-h]{1,4})$/.test(fields[2])) return false;
  if (!/^(-|[a-h][36])$/.test(fields[3])) return false;

  if (fields[4] !== undefined && !/^\d+$/.test(fields[4])) return false;
  if (fields[5] !== undefined && !/^[1-9]\d*$/.test(fields[5])) return false;

  return true;
}

export function getSideToMoveFromFen(fen: string): Color {
  const parts = fen.trim().split(/\s+/);
  return parts[1] === 'b' ? 'b' : 'w';
}

export function buildUciSetOptionCommand(
  name: string,
  value: string | number | boolean
): string {
  const cleanName = name.trim();
  const formattedValue = typeof value === 'boolean' ? (value ? 'true' : 'false') : String(value).trim();
  return `setoption name ${cleanName} value ${formattedValue}`;
}

export function buildUciPositionCommand(
  fen: string,
  moves?: ReadonlyArray<string>
): string {
  const cleanFen = fen.trim();
  const base =
    cleanFen === 'startpos' ? 'position startpos' : `position fen ${cleanFen}`;
  if (!moves || moves.length === 0) {
    return base;
  }
  const validMoves = moves
    .map((m) => m.trim())
    .filter((m) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m));
  if (validMoves.length === 0) {
    return base;
  }
  return `${base} moves ${validMoves.join(' ')}`;
}

export interface UciGoOptions {
  depth?: number;
  moveTimeMs?: number;
  nodes?: number;
  infinite?: boolean;
}

export function buildUciGoCommand(options: UciGoOptions = {}): string {
  if (options.infinite) {
    return 'go infinite';
  }
  const parts: string[] = ['go'];
  if (typeof options.depth === 'number' && Number.isFinite(options.depth) && options.depth > 0) {
    parts.push('depth', String(Math.floor(options.depth)));
  }
  if (
    typeof options.moveTimeMs === 'number' &&
    Number.isFinite(options.moveTimeMs) &&
    options.moveTimeMs > 0
  ) {
    parts.push('movetime', String(Math.floor(options.moveTimeMs)));
  }
  if (typeof options.nodes === 'number' && Number.isFinite(options.nodes) && options.nodes > 0) {
    parts.push('nodes', String(Math.floor(options.nodes)));
  }
  if (parts.length === 1) {
    parts.push('depth', '14');
  }
  return parts.join(' ');
}

export function parseBestMoveLine(line: string): { bestMove: string | null; ponder: string | null } | null {
  if (!line.startsWith('bestmove ')) return null;
  const tokens = line.trim().split(/\s+/);
  const best = tokens[1] && tokens[1] !== '(none)' ? tokens[1] : null;
  let ponder: string | null = null;
  const ponderIdx = tokens.indexOf('ponder');
  if (ponderIdx !== -1 && tokens[ponderIdx + 1] && tokens[ponderIdx + 1] !== '(none)') {
    ponder = tokens[ponderIdx + 1];
  }
  return { bestMove: best, ponder };
}

export function evalToWhiteWinProbability(score: EvalScore): number {
  if (!score || typeof score.value !== 'number' || Number.isNaN(score.value)) {
    return 50;
  }
  if (!Number.isFinite(score.value)) {
    return score.value > 0 ? 100 : 0;
  }
  if (score.type === 'mate') {
    if (score.value > 0) return 100;
    if (score.value < 0) return 0;
    return 50;
  }
  const clampedCp = Math.max(-1500, Math.min(1500, score.value));
  const prob = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clampedCp)) - 1);
  return Math.max(0, Math.min(100, prob));
}

export function evalToBarPercent(score: EvalScore | null | undefined): number {
  if (!score) return 50;
  if (score.type === 'mate') {
    if (score.value > 0) return 100;
    if (score.value < 0) return 0;
    return 50;
  }
  const wp = evalToWhiteWinProbability(score);
  return Math.max(4, Math.min(96, wp));
}

export function formatEvalScore(score: EvalScore | null | undefined, precise = false, compact = false): string {
  if (!score) return '0.0';
  if (score.type === 'mate') {
    if (score.value === 0) return '#';
    const prefix = score.value > 0 ? 'M' : '-M';
    return `${prefix}${Math.abs(score.value)}`;
  }
  const pawns = score.value / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  const sign = pawns > 0 ? '+' : '';
  if (precise) {
    return `${sign}${pawns.toFixed(2)}`;
  }
  if (compact && Math.abs(pawns) >= 9.95) {
    return `${sign}${Math.round(pawns)}`;
  }
  const rounded = Math.round(pawns * 10) / 10;
  return `${sign}${rounded.toFixed(1)}`;
}

export function classifyMove(params: {
  evalBefore: EvalScore;
  evalAfter: EvalScore;
  mover: Color;
  playedUci: string;
  bestUci?: string | null;
  isBook?: boolean;
  isSacrifice?: boolean;
}): { classification: MoveClassification; accuracy: number; winProbLoss: number } {
  if (params.isBook) {
    return { classification: 'book', accuracy: 100, winProbLoss: 0 };
  }

  const whiteProbBefore = evalToWhiteWinProbability(params.evalBefore);
  const whiteProbAfter = evalToWhiteWinProbability(params.evalAfter);

  const moverProbBefore = params.mover === 'w' ? whiteProbBefore : 100 - whiteProbBefore;
  const moverProbAfter = params.mover === 'w' ? whiteProbAfter : 100 - whiteProbAfter;

  const winProbLoss = Math.max(0, moverProbBefore - moverProbAfter);
  const rawAccuracy = 103.1668 * Math.exp(-0.04354 * winProbLoss) - 3.1669;
  const accuracy = Math.max(0, Math.min(100, Math.round(rawAccuracy * 10) / 10));

  const isExactBest = Boolean(params.bestUci && params.playedUci === params.bestUci);

  if (isExactBest || winProbLoss <= 1.2) {
    if (
      params.isSacrifice &&
      (isExactBest || winProbLoss <= 0.8) &&
      moverProbAfter >= 48 &&
      moverProbBefore < 95
    ) {
      return { classification: 'brilliant', accuracy: 100, winProbLoss: 0 };
    }
    if (isExactBest && moverProbBefore >= 35 && moverProbBefore <= 68 && moverProbAfter >= moverProbBefore + 8) {
      return { classification: 'great', accuracy: 100, winProbLoss: 0 };
    }
    return { classification: 'best', accuracy: Math.max(accuracy, 98), winProbLoss };
  }

  if (winProbLoss <= 3.5) {
    return { classification: 'excellent', accuracy, winProbLoss };
  }
  if (winProbLoss <= 7.5) {
    return { classification: 'good', accuracy, winProbLoss };
  }
  if (winProbLoss <= 14) {
    return { classification: 'inaccuracy', accuracy, winProbLoss };
  }
  if (winProbLoss <= 24) {
    return { classification: 'mistake', accuracy, winProbLoss };
  }
  return { classification: 'blunder', accuracy, winProbLoss };
}

export function calculateAverageAccuracy(accuracies: number[]): number | null {
  if (!Array.isArray(accuracies) || accuracies.length === 0) return null;
  let sum = 0;
  let count = 0;
  for (const v of accuracies) {
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    sum += Math.max(0, Math.min(100, v));
    count += 1;
  }
  if (count === 0) return null;
  return Math.round((sum / count) * 10) / 10;
}

export function calculateSideAccuracies(
  moves: ReadonlyArray<{ color: Color; accuracy?: number }>
): { whiteAccuracy: number | null; blackAccuracy: number | null } {
  const whiteScores: number[] = [];
  const blackScores: number[] = [];
  for (const m of moves) {
    if (typeof m.accuracy === 'number') {
      if (m.color === 'w') whiteScores.push(m.accuracy);
      else blackScores.push(m.accuracy);
    }
  }
  return {
    whiteAccuracy: calculateAverageAccuracy(whiteScores),
    blackAccuracy: calculateAverageAccuracy(blackScores),
  };
}

export function formatNodes(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(n);
}
