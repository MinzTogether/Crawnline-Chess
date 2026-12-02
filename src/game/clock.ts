import type { Color } from 'chess.js';

export interface ClockState {
  w: number;
  b: number;
  activeTurn: Color;
  turnStartedAtMs: number | null;
}

export interface ClockDisplay {
  w: number;
  b: number;
  expiredColor: Color | null;
}

export function createClockState(
  initialSeconds: number,
  activeTurn: Color,
  nowMs: number | null
): ClockState {
  const clamped = Math.max(0, initialSeconds);
  return {
    w: clamped,
    b: clamped,
    activeTurn,
    turnStartedAtMs: nowMs,
  };
}

export function getClockRemaining(state: ClockState, nowMs: number): ClockDisplay {
  if (state.turnStartedAtMs === null) {
    const w = Math.max(0, state.w);
    const b = Math.max(0, state.b);
    return {
      w,
      b,
      expiredColor: w <= 0 ? 'w' : b <= 0 ? 'b' : null,
    };
  }

  const elapsedSec = Math.max(0, (nowMs - state.turnStartedAtMs) / 1000);
  const w = state.activeTurn === 'w' ? Math.max(0, state.w - elapsedSec) : Math.max(0, state.w);
  const b = state.activeTurn === 'b' ? Math.max(0, state.b - elapsedSec) : Math.max(0, state.b);

  let expiredColor: Color | null = null;
  if (state.activeTurn === 'w' && w <= 0) {
    expiredColor = 'w';
  } else if (state.activeTurn === 'b' && b <= 0) {
    expiredColor = 'b';
  }

  return { w, b, expiredColor };
}

export function pauseClockState(state: ClockState, nowMs: number): ClockState {
  const remaining = getClockRemaining(state, nowMs);
  return {
    w: remaining.w,
    b: remaining.b,
    activeTurn: state.activeTurn,
    turnStartedAtMs: null,
  };
}

export function resumeClockState(state: ClockState, activeTurn: Color, nowMs: number): ClockState {
  const base = state.turnStartedAtMs !== null ? pauseClockState(state, nowMs) : state;
  return {
    w: base.w,
    b: base.b,
    activeTurn,
    turnStartedAtMs: nowMs,
  };
}

export interface PreMoveClockCheck {
  allowed: boolean;
  expiredColor: Color | null;
  nextState: ClockState;
}

export function checkClockBeforeMove(
  state: ClockState,
  movingColor: Color,
  nowMs: number
): PreMoveClockCheck {
  const remaining = getClockRemaining(state, nowMs);
  const moverRemaining = movingColor === 'w' ? remaining.w : remaining.b;

  if (moverRemaining <= 0 || remaining.expiredColor === movingColor) {
    return {
      allowed: false,
      expiredColor: movingColor,
      nextState: {
        w: movingColor === 'w' ? 0 : remaining.w,
        b: movingColor === 'b' ? 0 : remaining.b,
        activeTurn: state.activeTurn,
        turnStartedAtMs: null,
      },
    };
  }

  return {
    allowed: true,
    expiredColor: null,
    nextState: state,
  };
}

export function commitMoveClock(
  state: ClockState,
  movedColor: Color,
  nextTurn: Color,
  incrementSec: number,
  nowMs: number,
  gameEnded = false
): { nextState: ClockState; expiredColor: Color | null } {
  const remaining = getClockRemaining(state, nowMs);
  const movedRemaining = movedColor === 'w' ? remaining.w : remaining.b;

  if (movedRemaining <= 0) {
    return {
      nextState: {
        w: movedColor === 'w' ? 0 : remaining.w,
        b: movedColor === 'b' ? 0 : remaining.b,
        activeTurn: movedColor,
        turnStartedAtMs: null,
      },
      expiredColor: movedColor,
    };
  }

  const inc = Math.max(0, incrementSec);
  const nextW = movedColor === 'w' ? remaining.w + inc : remaining.w;
  const nextB = movedColor === 'b' ? remaining.b + inc : remaining.b;

  return {
    nextState: {
      w: nextW,
      b: nextB,
      activeTurn: nextTurn,
      turnStartedAtMs: gameEnded ? null : nowMs,
    },
    expiredColor: null,
  };
}

export function quantizeClockDisplay(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  if (seconds < 10) {
    return Math.round(seconds * 10) / 10;
  }
  return Math.floor(seconds);
}

export interface LowTimeTickState {
  color: Color;
  sec: number;
}

export function resolveLowTimeTickTransition(
  lastTick: LowTimeTickState | null,
  activeTurn: Color,
  activeSec: number,
  isExpired: boolean
): { shouldPlay: boolean; nextLastTick: LowTimeTickState | null } {
  if (!isExpired && Number.isFinite(activeSec) && activeSec > 0 && activeSec <= 10) {
    const wholeSec = Math.ceil(activeSec);
    if (!lastTick || lastTick.color !== activeTurn || lastTick.sec !== wholeSec) {
      return {
        shouldPlay: true,
        nextLastTick: { color: activeTurn, sec: wholeSec },
      };
    }
    return { shouldPlay: false, nextLastTick: lastTick };
  }
  if (Number.isFinite(activeSec) && activeSec > 10 && lastTick?.color === activeTurn) {
    return { shouldPlay: false, nextLastTick: null };
  }
  return { shouldPlay: false, nextLastTick: lastTick };
}
