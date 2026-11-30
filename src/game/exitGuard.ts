import type { AppState, GameMode } from '../types/chess';

export interface ExitGuardContext {
  appState: AppState;
  activeMode: GameMode;
  isGameOver: boolean;
}

/**
 * Determines whether attempting to exit or navigate back out of the arena
 * should prompt the user for explicit confirmation ("Yes" / "No").
 *
 * Confirmation is required whenever the user is currently inside an active,
 * unfinished match (vs Stockfish or local play, playing or paused), and skipped
 * once the match has ended or in free PGN/board analysis mode.
 */
export function shouldConfirmExitMatch(ctx: ExitGuardContext): boolean {
  if (ctx.appState !== 'playing' && ctx.appState !== 'paused') {
    return false;
  }
  if (ctx.activeMode === 'analysis') {
    return false;
  }
  if (ctx.isGameOver) {
    return false;
  }
  return true;
}
