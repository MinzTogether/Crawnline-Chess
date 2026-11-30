import type { AppState, GameMode } from '../types/chess';

export interface ExitGuardContext {
  appState: AppState;
  activeMode: GameMode;
  isGameOver: boolean;
}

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
