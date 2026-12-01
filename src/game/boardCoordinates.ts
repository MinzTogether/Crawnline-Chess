import type { Color } from 'chess.js';

export const BOARD_FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const BOARD_RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

export interface BoardCoordinateLabels {
  visible: boolean;
  ranks: readonly string[];
  files: readonly string[];
}

export function getBoardCoordinateLabels(
  orientation: Color,
  showCoordinates: boolean
): BoardCoordinateLabels {
  if (!showCoordinates) {
    return {
      visible: false,
      ranks: [],
      files: [],
    };
  }

  return {
    visible: true,
    ranks: orientation === 'w' ? BOARD_RANKS : [...BOARD_RANKS].reverse(),
    files: orientation === 'w' ? BOARD_FILES : [...BOARD_FILES].reverse(),
  };
}
