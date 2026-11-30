import { useCallback, useEffect, useState, type MutableRefObject } from 'react';
import type { Color, PieceSymbol, Square } from 'chess.js';
import type { AppState, GameMode, StockfishLevel } from '../types/chess';
import type { StockfishOpponent } from '../engine/stockfishService';
import { executeBotTurn, type BotTurnError } from '../game/botTurnController';

export interface UseBotTurnControllerParams {
  appState: AppState;
  activeMode: GameMode;
  isGameOver: boolean;
  isViewingLatest: boolean;
  humanColor: Color;
  latestTurn: Color;
  latestEngineFen: string;
  isChess960: boolean;
  activeLevel: StockfishLevel;
  opponentRef: MutableRefObject<StockfishOpponent | null>;
  ensureOpponent: () => StockfishOpponent;
  applyMove: (from: Square, to: Square, promotion?: PieceSymbol) => boolean;
}

export function useBotTurnController({
  appState,
  activeMode,
  isGameOver,
  isViewingLatest,
  humanColor,
  latestTurn,
  latestEngineFen,
  isChess960,
  activeLevel,
  opponentRef,
  ensureOpponent,
  applyMove,
}: UseBotTurnControllerParams) {
  const [isBotThinking, setIsBotThinking] = useState(false);
  const [botRetrying, setBotRetrying] = useState(false);
  const [botError, setBotError] = useState<BotTurnError | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const clearBotError = useCallback(() => {
    setBotError(null);
    setBotRetrying(false);
  }, []);

  const cancelBotTurn = useCallback(() => {
    opponentRef.current?.cancel();
    setIsBotThinking(false);
    setBotRetrying(false);
    setBotError(null);
  }, [opponentRef]);

  const terminateBot = useCallback(() => {
    opponentRef.current?.terminate();
    setIsBotThinking(false);
    setBotRetrying(false);
    setBotError(null);
  }, [opponentRef]);

  const retryBotTurn = useCallback(() => {
    opponentRef.current?.terminate();
    setBotError(null);
    setBotRetrying(false);
    setRetryNonce((n) => n + 1);
  }, [opponentRef]);

  useEffect(() => {
    if (appState !== 'playing' || activeMode !== 'stockfish' || isGameOver) {
      setIsBotThinking(false);
      setBotRetrying(false);
      setBotError(null);
      return;
    }

    const botColor: Color = humanColor === 'w' ? 'b' : 'w';
    if (!isViewingLatest || latestTurn !== botColor) {
      setBotError(null);
      setBotRetrying(false);
      return;
    }

    let cancelled = false;
    setIsBotThinking(true);
    setBotRetrying(false);
    setBotError(null);

    const opponent = ensureOpponent();

    void executeBotTurn({
      fen: latestEngineFen,
      level: activeLevel,
      chess960: isChess960,
      computeMove: (fen, level, chess960) => opponent.computeMoveDetailed(fen, level, chess960),
      resetOpponent: () => {
        opponent.terminate();
      },
      applyUciMove: applyMove,
      isCancelled: () => cancelled,
      onRetryStateChange: () => {
        if (!cancelled) {
          setBotRetrying(true);
        }
      },
      maxAutoRetries: 2,
      retryDelayMs: 250,
      minMoveDelayMs: 340,
    }).then((outcome) => {
      if (cancelled) return;
      setIsBotThinking(false);
      setBotRetrying(false);
      if (outcome.status === 'failed') {
        setBotError(outcome.error);
      } else {
        setBotError(null);
      }
    }).catch((err: unknown) => {
      if (cancelled) return;
      setIsBotThinking(false);
      setBotRetrying(false);
      setBotError({
        kind: 'runtime',
        message: err instanceof Error ? err.message : 'Stockfish bot encountered an unexpected error.',
        attempts: 1,
      });
    });

    return () => {
      cancelled = true;
      opponent.cancel();
      setIsBotThinking(false);
      setBotRetrying(false);
    };
  }, [
    appState,
    activeMode,
    isGameOver,
    isViewingLatest,
    humanColor,
    latestTurn,
    latestEngineFen,
    isChess960,
    activeLevel,
    retryNonce,
    ensureOpponent,
    applyMove,
  ]);

  return {
    isBotThinking,
    botRetrying,
    botError,
    retryBotTurn,
    clearBotError,
    cancelBotTurn,
    terminateBot,
  };
}
