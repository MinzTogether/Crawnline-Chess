import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { Color } from 'chess.js';
import type { AppState, GameMode } from '../types/chess';
import {
  checkClockBeforeMove,
  commitMoveClock,
  createClockState,
  getClockRemaining,
  pauseClockState,
  quantizeClockDisplay,
  resolveLowTimeTickTransition,
  resumeClockState,
  type ClockState,
  type LowTimeTickState,
} from '../game/clock';
import { playChessSound, type SoundPreferencesSnapshot } from '../utils/sound';

export function computeLiveClockSnapshot(
  clockState: ClockState | null,
  nowMs = Date.now()
): { whiteClock: number | null; blackClock: number | null } {
  if (!clockState) {
    return { whiteClock: null, blackClock: null };
  }
  const rem = getClockRemaining(clockState, nowMs);
  return {
    whiteClock: quantizeClockDisplay(rem.w),
    blackClock: quantizeClockDisplay(rem.b),
  };
}

export interface UseMatchClockParams {
  autostart: boolean;
  appState: AppState;
  activeMode: GameMode;
  isGameOver: boolean;
  isExitConfirmOpen: boolean;
  activeTurn: Color;
  soundPrefsRef: MutableRefObject<SoundPreferencesSnapshot>;
  onTimeout: (expiredColor: Color) => void;
}

export function useMatchClock({
  autostart,
  appState,
  activeMode,
  isGameOver,
  isExitConfirmOpen,
  activeTurn,
  soundPrefsRef,
  onTimeout,
}: UseMatchClockParams) {
  const [whiteClock, setWhiteClock] = useState<number | null>(600);
  const [blackClock, setBlackClock] = useState<number | null>(600);
  const lastLowTimeTickRef = useRef<LowTimeTickState | null>(null);

  const clockRef = useRef<ClockState | null>(
    autostart ? createClockState(600, 'w', Date.now()) : null
  );
  const incrementSecRef = useRef<number>(0);
  const clockDisplayRef = useRef<{ w: number | null; b: number | null }>({
    w: whiteClock,
    b: blackClock,
  });
  clockDisplayRef.current = { w: whiteClock, b: blackClock };
  const onTimeoutRef = useRef(onTimeout);
  onTimeoutRef.current = onTimeout;

  const hasTimedClock = whiteClock !== null && blackClock !== null;
  const shouldClockRun =
    appState === 'playing' &&
    activeMode !== 'analysis' &&
    !isGameOver &&
    hasTimedClock &&
    !isExitConfirmOpen;

  useEffect(() => {
    if (!shouldClockRun) {
      if (clockRef.current && clockRef.current.turnStartedAtMs !== null) {
        const paused = pauseClockState(clockRef.current, Date.now());
        clockRef.current = paused;
        setWhiteClock(quantizeClockDisplay(paused.w));
        setBlackClock(quantizeClockDisplay(paused.b));
      }
      return;
    }

    const now = Date.now();
    if (!clockRef.current) {
      clockRef.current = {
        w: clockDisplayRef.current.w ?? 600,
        b: clockDisplayRef.current.b ?? 600,
        activeTurn,
        turnStartedAtMs: now,
      };
    } else if (
      clockRef.current.turnStartedAtMs === null ||
      clockRef.current.activeTurn !== activeTurn
    ) {
      clockRef.current = resumeClockState(clockRef.current, activeTurn, now);
    }

    let timer: number | null = null;
    const syncFromTimestamp = () => {
      const snap = clockRef.current;
      if (!snap) return;
      const tickNow = Date.now();
      const rem = getClockRemaining(snap, tickNow);
      const nextW = quantizeClockDisplay(rem.w);
      const nextB = quantizeClockDisplay(rem.b);
      setWhiteClock((prev) => (prev === nextW ? prev : nextW));
      setBlackClock((prev) => (prev === nextB ? prev : nextB));
      const activeSec = snap.activeTurn === 'w' ? nextW : nextB;
      const tickTransition = resolveLowTimeTickTransition(
        lastLowTimeTickRef.current,
        snap.activeTurn,
        activeSec,
        rem.expiredColor !== null
      );
      lastLowTimeTickRef.current = tickTransition.nextLastTick;
      if (tickTransition.shouldPlay) {
        playChessSound('lowTime', soundPrefsRef.current);
      }
      if (rem.expiredColor) {
        if (timer !== null) {
          window.clearInterval(timer);
          timer = null;
        }
        clockRef.current = pauseClockState(snap, tickNow);
        onTimeoutRef.current(rem.expiredColor);
        playChessSound('timeout', soundPrefsRef.current);
      }
    };

    timer = window.setInterval(syncFromTimestamp, 100);
    return () => {
      if (timer !== null) window.clearInterval(timer);
    };
  }, [shouldClockRun, activeTurn, soundPrefsRef]);

  const initMatchClock = useCallback(
    (initialSeconds: number, incrementSeconds: number, initialTurn: Color, isAnalysis: boolean) => {
      lastLowTimeTickRef.current = null;
      if (isAnalysis || initialSeconds === 0) {
        clockRef.current = null;
        setWhiteClock(null);
        setBlackClock(null);
        incrementSecRef.current = 0;
      } else {
        clockRef.current = createClockState(initialSeconds, initialTurn, Date.now());
        setWhiteClock(initialSeconds);
        setBlackClock(initialSeconds);
        incrementSecRef.current = incrementSeconds;
      }
    },
    []
  );

  const restoreMatchClock = useCallback(
    (
      whiteRemainingSeconds: number | null,
      blackRemainingSeconds: number | null,
      incrementSeconds: number,
      initialTurn: Color
    ) => {
      lastLowTimeTickRef.current = null;
      if (
        whiteRemainingSeconds === null ||
        blackRemainingSeconds === null ||
        whiteRemainingSeconds <= 0 ||
        blackRemainingSeconds <= 0
      ) {
        clockRef.current = null;
        setWhiteClock(null);
        setBlackClock(null);
        incrementSecRef.current = 0;
      } else {
        const wSec = Math.ceil(whiteRemainingSeconds);
        const bSec = Math.ceil(blackRemainingSeconds);
        clockRef.current = {
          w: wSec,
          b: bSec,
          activeTurn: initialTurn,
          turnStartedAtMs: Date.now(),
        };
        setWhiteClock(wSec);
        setBlackClock(bSec);
        incrementSecRef.current = Math.max(0, Math.floor(incrementSeconds));
      }
    },
    []
  );

  const clearMatchClock = useCallback(() => {
    lastLowTimeTickRef.current = null;
    clockRef.current = null;
    setWhiteClock(null);
    setBlackClock(null);
  }, []);

  const checkPreMoveClock = useCallback(
    (movingColor: Color, nowMs: number, isAnalysis: boolean): boolean => {
      if (isAnalysis || clockRef.current === null) return true;
      const preCheck = checkClockBeforeMove(clockRef.current, movingColor, nowMs);
      if (!preCheck.allowed) {
        clockRef.current = preCheck.nextState;
        setWhiteClock(quantizeClockDisplay(preCheck.nextState.w));
        setBlackClock(quantizeClockDisplay(preCheck.nextState.b));
        if (preCheck.expiredColor) {
          onTimeoutRef.current(preCheck.expiredColor);
        }
        playChessSound('timeout', soundPrefsRef.current);
        return false;
      }
      return true;
    },
    [soundPrefsRef]
  );

  const prepareCommitClock = useCallback(
    (
      movedColor: Color,
      nextTurn: Color,
      nowMs: number,
      gameEnded: boolean,
      isAnalysis: boolean
    ): { ok: boolean; committedClock: ClockState | null } => {
      if (isAnalysis || clockRef.current === null) {
        return { ok: true, committedClock: null };
      }
      const { nextState, expiredColor } = commitMoveClock(
        clockRef.current,
        movedColor,
        nextTurn,
        incrementSecRef.current,
        nowMs,
        gameEnded
      );
      if (expiredColor) {
        clockRef.current = nextState;
        setWhiteClock(quantizeClockDisplay(nextState.w));
        setBlackClock(quantizeClockDisplay(nextState.b));
        onTimeoutRef.current(expiredColor);
        playChessSound('timeout', soundPrefsRef.current);
        return { ok: false, committedClock: null };
      }
      return { ok: true, committedClock: nextState };
    },
    [soundPrefsRef]
  );

  const applyCommittedClock = useCallback((committedClock: ClockState | null) => {
    if (committedClock === null) return;
    clockRef.current = committedClock;
    setWhiteClock(quantizeClockDisplay(committedClock.w));
    setBlackClock(quantizeClockDisplay(committedClock.b));
  }, []);

  const resumeClockAfterTakeback = useCallback((nextTurn: Color, isAnalysis: boolean) => {
    lastLowTimeTickRef.current = null;
    if (!clockRef.current || isAnalysis) return;
    clockRef.current = resumeClockState(clockRef.current, nextTurn, Date.now());
    setWhiteClock(quantizeClockDisplay(clockRef.current.w));
    setBlackClock(quantizeClockDisplay(clockRef.current.b));
  }, []);

  const getClockSnapshot = useCallback((nowMs = Date.now()) => {
    return computeLiveClockSnapshot(clockRef.current, nowMs);
  }, []);

  return {
    whiteClock,
    blackClock,
    getClockSnapshot,
    initMatchClock,
    restoreMatchClock,
    clearMatchClock,
    checkPreMoveClock,
    prepareCommitClock,
    applyCommittedClock,
    resumeClockAfterTakeback,
  };
}
