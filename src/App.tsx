import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type { Color, PieceSymbol, Square } from 'chess.js';
import {
  AlertTriangle,
  ArrowUpDown,
  Home,
  Pause,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  Shuffle,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  STOCKFISH_LEVELS,
  TIME_CONTROLS,
  type AppState,
  type BoardArrow,
  type ClassicStudy,
  type GameMode,
  type MatchSettings,
  type MatchVariant,
  type MoveRecord,
  type RandomChessStyle,
} from './types/chess';
import type { SavedMatch } from './types/preferences';
import { StockfishAnalyzer, StockfishOpponent } from './engine/stockfishService';
import { buildMatchRatingReport } from './engine/matchRating';
import type { CachedEvalEntry } from './engine/evalStabilizer';
import { calculateSideAccuracies } from './engine/uciParser';
import {
  applyRuleMove,
  buildChessWithHistory,
  buildPgn,
  evaluateGameTermination,
  getMaterialSummary,
  hasThreefoldRepetitionInHistory,
  parsePgnOrFen,
  stripCastlingRights,
} from './game/chessLogic';
import { generateRandomChessFen, generateStandardRandomFen } from './game/customPosition';
import {
  applyChess960Move,
  createChess960Position,
  toShredderFen,
  type Chess960CastlingRights,
} from './game/chess960';
import { detectOpening, MAX_OPENING_PLIES } from './game/openings';
import {
  loadUnlockedOpeningBookMap,
  recordUnlockedOpeningsFromMoves,
  type PersistedOpeningUnlock,
} from './game/openingBook';
import { getGameOverModalDelayMs, type BoardOutcomeInput } from './game/moveAnimation';
import { playChessSound, type ChessSoundType } from './utils/sound';
import { resolveMoveSoundKind } from './utils/soundConfig';
import { usePreferencesController } from './hooks/usePreferencesController';
import { useMatchClock } from './hooks/useMatchClock';
import { useMatchExitGuard } from './hooks/useMatchExitGuard';
import { useMatchReviewController } from './hooks/useMatchReviewController';
import { useRealtimeAnalysis } from './hooks/useRealtimeAnalysis';
import { useBotTurnController } from './hooks/useBotTurnController';
import { AppLogoIcon } from './components/AppIcons';
import { ChessBoard } from './components/ChessBoard';
import { MobileMoveBar } from './components/MobileMoveBar';
import { PlayerBar } from './components/PlayerBar';
import { RightPanel, type RightPanelTab } from './components/RightPanel';
import { LanguageProvider } from './i18n/LanguageContext';
import { translate } from './i18n/translations';
import { MainHub, type HubSection } from './components/MainHub';
import {
  ExitMatchConfirmModal,
  GameOverModal,
  GameSettingsModal,
  NewMatchModal,
  PauseModal,
  ResumeSavedMatchModal,
} from './components/GameModals';
import {
  clearActiveMatch,
  isEligibleForActiveMatchSave,
  loadActiveMatch,
  saveActiveMatch,
  type SavedActiveMatch,
} from './game/activeMatchStorage';
import { FirestoreErrorBoundary } from './firebase/FirestoreErrorBoundary';
import { GoogleAccountPickerModal } from './components/GoogleAccountPickerModal';

const INITIAL_FEN = new Chess().fen();

function resolvePlayerColor(choice: MatchSettings['playerSide']): Color {
  if (choice === 'w' || choice === 'b') return choice;
  return Math.random() < 0.5 ? 'w' : 'b';
}

function getAutostartFlag(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('autostart') === '1';
}

export default function App() {
  const autostartFlag = useMemo(() => getAutostartFlag(), []);

  const {
    preferences,
    profile,
    savedMatches,
    setSavedMatches,
    preferencesRef,
    updatePreferences,
    updateProfile,
    flushPendingPreferencesSave,
    authUser,
    isEmailVerified,
    verificationEmailSent,
    pendingGuestMigration,
    acceptGuestMigration,
    declineGuestMigration,
    resendVerificationEmail,
    refreshEmailVerificationStatus,
    authBusy,
    authError,
    cloudSyncStatus,
    cloudSyncError,
    clearCloudSyncError,
    savedGoogleAccounts,
    isGooglePickerOpen,
    hasNativeGooglePicker,
    closeGooglePicker,
    selectSavedGoogleAccount,
    removeSavedGoogleAccount,
    pickNativeDeviceGoogleAccount,
    signInWithAnotherGoogleAccount,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    resetPasswordForEmail,
    clearAuthError,
    signOutAccount,
  } = usePreferencesController();

  const [hubSection, setHubSection] = useState<HubSection>('home');

  const [matchSettings, setMatchSettings] = useState<MatchSettings>({
    mode: 'stockfish',
    playerSide: 'w',
    stockfishLevelId: 'club',
    timeControlId: '10+0',
  });

  const [appState, setAppState] = useState<AppState>(() => (autostartFlag ? 'playing' : 'title'));
  const [gameOverDismissed, setGameOverDismissed] = useState(false);
  const [gameOverModalReady, setGameOverModalReady] = useState(false);
  const [showNewMatchModal, setShowNewMatchModal] = useState(false);
  const [showGameSettingsModal, setShowGameSettingsModal] = useState(false);

  const [initialFen, setInitialFen] = useState<string>(INITIAL_FEN);
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [historyVersion, setHistoryVersion] = useState<number>(0);
  const [viewPly, setViewPly] = useState<number>(0);
  const [isDocumentHidden, setIsDocumentHidden] = useState<boolean>(
    () => typeof document !== 'undefined' && document.visibilityState === 'hidden'
  );
  const [humanColor, setHumanColor] = useState<Color>('w');
  const [orientation, setOrientation] = useState<Color>('w');
  const [activeMode, setActiveMode] = useState<GameMode>('stockfish');
  const [activeVariant, setActiveVariant] = useState<MatchVariant>('standard');
  const [activeRandomStyle, setActiveRandomStyle] = useState<RandomChessStyle>('all');
  const [activeChess960Id, setActiveChess960Id] = useState<number | null>(null);
  const [initialChess960Rights, setInitialChess960Rights] = useState<Chess960CastlingRights | null>(null);
  const [positionLabel, setPositionLabel] = useState<string | null>(null);
  const [activeMatchId, setActiveMatchId] = useState<string | null>(() =>
    autostartFlag ? `match-${Date.now()}` : null
  );

  const activeUid = authUser?.uid ?? null;
  const [savedActiveMatch, setSavedActiveMatch] = useState<SavedActiveMatch | null>(() =>
    autostartFlag ? null : loadActiveMatch(undefined, null)
  );
  const [resumePromptDismissedForId, setResumePromptDismissedForId] = useState<string | null>(null);
  const [persistedOpeningUnlocks, setPersistedOpeningUnlocks] = useState<
    Record<string, PersistedOpeningUnlock>
  >(() => loadUnlockedOpeningBookMap(undefined, null));

  useEffect(() => {
    setPersistedOpeningUnlocks(loadUnlockedOpeningBookMap(undefined, activeUid));
    if (autostartFlag) return;
    const loaded = loadActiveMatch(undefined, activeUid);
    setSavedActiveMatch(loaded);
    setResumePromptDismissedForId(null);
  }, [activeUid, autostartFlag]);

  const [resignedBy, setResignedBy] = useState<Color | null>(null);
  const [timeoutLoser, setTimeoutLoser] = useState<Color | null>(null);
  const [agreedDraw, setAgreedDraw] = useState<boolean>(false);

  const [rightTab, setRightTab] = useState<RightPanelTab>('moves');
  const [showBestArrow, setShowBestArrow] = useState(false);
  const [hintArrow, setHintArrow] = useState<BoardArrow | null>(null);

  const analyzerRef = useRef<StockfishAnalyzer | null>(null);
  const opponentRef = useRef<StockfishOpponent | null>(null);
  const archivedMatchRef = useRef<string | null>(null);
  const matchSessionIdRef = useRef(0);
  const evalCacheRef = useRef<Map<string, CachedEvalEntry>>(new Map());
  const movesRef = useRef<MoveRecord[]>(moves);
  movesRef.current = moves;

  const ensureAnalyzer = useCallback(() => {
    if (!analyzerRef.current) {
      analyzerRef.current = new StockfishAnalyzer();
    }
    return analyzerRef.current;
  }, []);

  const ensureOpponent = useCallback(() => {
    if (!opponentRef.current) {
      opponentRef.current = new StockfishOpponent();
    }
    return opponentRef.current;
  }, []);

  useEffect(() => {
    document.body.dataset.state = appState;
  }, [appState]);

  const activeLevel = useMemo(
    () => STOCKFISH_LEVELS.find((l) => l.id === matchSettings.stockfishLevelId) ?? STOCKFISH_LEVELS[2],
    [matchSettings.stockfishLevelId]
  );

  const allowCastling = activeVariant === 'standard';
  const isChess960 = activeVariant === 'chess960';
  const latestFen = moves.length > 0 ? moves[moves.length - 1].fenAfter : initialFen;
  const viewedFen = viewPly === 0 ? initialFen : moves[viewPly - 1]?.fenAfter ?? latestFen;
  const isViewingLatest = viewPly === moves.length;

  const initialEngineFen = useMemo(
    () => (isChess960 && initialChess960Rights ? toShredderFen(initialFen, initialChess960Rights) : initialFen),
    [isChess960, initialFen, initialChess960Rights]
  );

  const viewedChess960Rights = useMemo<Chess960CastlingRights | null>(() => {
    void historyVersion;
    if (!isChess960 || !initialChess960Rights) return null;
    if (viewPly === 0) return initialChess960Rights;
    return movesRef.current[viewPly - 1]?.castlingRights960 ?? initialChess960Rights;
  }, [isChess960, initialChess960Rights, viewPly, historyVersion]);

  const latestChess960Rights = useMemo<Chess960CastlingRights | null>(() => {
    void historyVersion;
    if (!isChess960 || !initialChess960Rights) return null;
    const currentMoves = movesRef.current;
    if (currentMoves.length === 0) return initialChess960Rights;
    return currentMoves[currentMoves.length - 1]?.castlingRights960 ?? initialChess960Rights;
  }, [isChess960, initialChess960Rights, historyVersion]);

  const viewedEngineFen = useMemo(() => {
    void historyVersion;
    if (!isChess960) return viewedFen;
    if (viewPly === 0) return initialEngineFen;
    return (
      movesRef.current[viewPly - 1]?.engineFenAfter ??
      (viewedChess960Rights ? toShredderFen(viewedFen, viewedChess960Rights) : viewedFen)
    );
  }, [isChess960, viewPly, initialEngineFen, historyVersion, viewedChess960Rights, viewedFen]);

  const latestEngineFen = useMemo(() => {
    void historyVersion;
    if (!isChess960) return latestFen;
    const currentMoves = movesRef.current;
    if (currentMoves.length === 0) return initialEngineFen;
    return (
      currentMoves[currentMoves.length - 1]?.engineFenAfter ??
      (latestChess960Rights ? toShredderFen(latestFen, latestChess960Rights) : latestFen)
    );
  }, [isChess960, historyVersion, initialEngineFen, latestChess960Rights, latestFen]);

  const latestTurn = useMemo<Color>(() => (latestFen.split(' ')[1] === 'b' ? 'b' : 'w'), [latestFen]);
  const viewedTurn = useMemo<Color>(() => (viewedFen.split(' ')[1] === 'b' ? 'b' : 'w'), [viewedFen]);

  const viewedBoardChess = useMemo(() => {
    try {
      return new Chess(allowCastling ? viewedFen : stripCastlingRights(viewedFen, 'both'));
    } catch {
      return new Chess();
    }
  }, [viewedFen, allowCastling]);

  const latestChess = useMemo(() => {
    void historyVersion;
    return buildChessWithHistory(initialFen, movesRef.current, allowCastling);
  }, [initialFen, historyVersion, allowCastling]);

  const termination = useMemo(() => {
    void historyVersion;
    return evaluateGameTermination({
      fen: latestFen,
      initialFen,
      initialEngineFen,
      moves: movesRef.current,
      chess: latestChess,
      allowCastling,
      chess960Rights: latestChess960Rights,
      timeoutLoser,
      resignedBy,
      agreedDraw,
    });
  }, [
    latestFen,
    initialFen,
    initialEngineFen,
    historyVersion,
    latestChess,
    allowCastling,
    latestChess960Rights,
    timeoutLoser,
    resignedBy,
    agreedDraw,
  ]);

  const opening = useMemo(() => {
    void historyVersion;
    if (activeVariant !== 'standard') return null;
    const sanList = movesRef.current
      .slice(0, Math.min(viewPly, MAX_OPENING_PLIES))
      .map((m) => m.san);
    return detectOpening(sanList);
  }, [historyVersion, viewPly, activeVariant]);

  const fullGameOpening = useMemo(() => {
    void historyVersion;
    return activeVariant === 'standard'
      ? detectOpening(movesRef.current.slice(0, MAX_OPENING_PLIES).map((m) => m.san))
      : null;
  }, [historyVersion, activeVariant]);

  useEffect(() => {
    if (
      (activeMode !== 'stockfish' && activeMode !== 'local') ||
      activeVariant !== 'standard' ||
      moves.length === 0
    ) {
      return;
    }
    const sanList = moves.slice(0, MAX_OPENING_PLIES).map((m) => m.san);
    const { map, newlyUnlocked } = recordUnlockedOpeningsFromMoves(sanList, undefined, activeUid);
    if (newlyUnlocked.length > 0) {
      setPersistedOpeningUnlocks(map);
    }
  }, [moves, activeMode, activeVariant, activeUid]);

  const material = useMemo(() => {
    void historyVersion;
    const currentMoves = movesRef.current;
    return getMaterialSummary(viewedFen, {
      initialFen,
      moves: viewPly === currentMoves.length ? currentMoves : currentMoves.slice(0, viewPly),
    });
  }, [viewedFen, initialFen, historyVersion, viewPly]);

  const { whiteAccuracy, blackAccuracy } = useMemo(
    () => calculateSideAccuracies(moves),
    [moves]
  );

  const playerDisplayName = profile.displayName.trim() || 'Player';
  const whiteName =
    activeMode === 'stockfish'
      ? humanColor === 'w'
        ? playerDisplayName
        : `Stockfish (${activeLevel.name})`
      : activeMode === 'analysis'
        ? 'White'
        : humanColor === 'w'
          ? `${playerDisplayName} (W)`
          : 'Player 2 (W)';

  const blackName =
    activeMode === 'stockfish'
      ? humanColor === 'b'
        ? playerDisplayName
        : `Stockfish (${activeLevel.name})`
      : activeMode === 'analysis'
        ? 'Black'
        : humanColor === 'b'
          ? `${playerDisplayName} (B)`
          : 'Player 2 (B)';

  const whiteSubtitle =
    activeMode === 'stockfish'
      ? humanColor === 'w'
        ? 'White'
        : `${activeLevel.elo} Elo`
      : activeMode === 'analysis'
        ? 'Analysis'
        : '';

  const blackSubtitle =
    activeMode === 'stockfish'
      ? humanColor === 'b'
        ? 'Black'
        : `${activeLevel.elo} Elo`
      : activeMode === 'analysis'
        ? 'Analysis'
        : '';

  const pgnText = useMemo(() => {
    void historyVersion;
    return buildPgn({
      initialFen,
      moves: movesRef.current,
      whiteName,
      blackName,
      result: termination.resultString,
      variant: isChess960 ? 'Chess960' : undefined,
      pgnInitialFen: isChess960 ? initialEngineFen : initialFen,
    });
  }, [initialFen, initialEngineFen, isChess960, historyVersion, whiteName, blackName, termination.resultString]);

  const viewedLastMove = viewPly > 0 ? moves[viewPly - 1] : null;

  const {
    isReviewing,
    reviewProgress,
    reviewError,
    isReviewingRef,
    cancelOngoingReview,
    invalidateReviewOnUnmount,
    runMatchRatingPass,
    handleRunGameReview,
  } = useMatchReviewController({
    analyzerRef,
    ensureAnalyzer,
    evalCacheRef,
    activeVariant,
    initialChess960Rights,
    initialFen,
    moves,
    activeMatchId,
    setMoves,
    setSavedMatches,
    setRightTab,
  });

  const {
    engineEnabled,
    setEngineEnabled,
    engineAnalysis,
    setEngineAnalysis,
    latestAnalysisRef,
    stabilizedEval,
    resetDisplayedEval,
  } = useRealtimeAnalysis({
    appState,
    isReviewing,
    isReviewingRef,
    isDocumentHidden,
    matchSessionIdRef,
    analyzerRef,
    ensureAnalyzer,
    evalCacheRef,
    viewedFen,
    viewedEngineFen,
    viewedChess960Rights,
    viewedBoardChess,
    viewedLastMoveEval: viewedLastMove?.evalAfter ?? null,
    viewPly,
    isChess960,
    activeVariant,
    analysisDepth: preferences.analysisDepth,
    multiPv: preferences.multiPv,
    setMoves,
  });

  const returnToHubRef = useRef<(targetSection: HubSection) => void>(() => {});
  const {
    pendingExitTarget,
    requestExitToHub,
    cancelPendingExit,
    clearExitGuard,
  } = useMatchExitGuard({
    appState,
    activeMode,
    isGameOver: termination.isOver,
    onReturnToHub: (targetSection) => returnToHubRef.current(targetSection),
  });

  const {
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
  } = useMatchClock({
    autostart: autostartFlag,
    appState,
    activeMode,
    isGameOver: termination.isOver,
    isExitConfirmOpen: pendingExitTarget !== null,
    activeTurn: latestTurn,
    soundPrefsRef: preferencesRef,
    onTimeout: setTimeoutLoser,
  });

  const buildActiveMatchSnapshot = useCallback((): SavedActiveMatch | null => {
    if (
      (appState !== 'playing' && appState !== 'paused') ||
      !isEligibleForActiveMatchSave({
        activeMode,
        isGameOver: termination.isOver,
        movesCount: moves.length,
      })
    ) {
      return null;
    }
    const tc = TIME_CONTROLS.find((t) => t.id === matchSettings.timeControlId) ?? TIME_CONTROLS[4];
    const liveClock = getClockSnapshot();
    const resolvedWhiteClock = liveClock.whiteClock ?? whiteClock;
    const resolvedBlackClock = liveClock.blackClock ?? blackClock;
    return {
      matchId: activeMatchId ?? `match-${Date.now()}`,
      savedAt: Date.now(),
      mode: activeMode === 'local' ? 'local' : 'stockfish',
      variant: activeVariant,
      randomStyle: activeRandomStyle,
      chess960Id: activeChess960Id,
      initialChess960Rights,
      initialFen,
      positionLabel,
      humanColor,
      orientation,
      matchSettings: {
        ...matchSettings,
        mode: activeMode,
        variant: activeVariant,
        randomStyle: activeRandomStyle,
        chess960Id: activeChess960Id,
      },
      moves,
      whiteClock: resolvedWhiteClock,
      blackClock: resolvedBlackClock,
      incrementSeconds: tc.incrementSeconds,
      whiteName,
      blackName,
    };
  }, [
    appState,
    activeMode,
    termination.isOver,
    moves,
    matchSettings,
    getClockSnapshot,
    activeMatchId,
    activeVariant,
    activeRandomStyle,
    activeChess960Id,
    initialChess960Rights,
    initialFen,
    positionLabel,
    humanColor,
    orientation,
    whiteClock,
    blackClock,
    whiteName,
    blackName,
  ]);

  const buildActiveMatchSnapshotRef = useRef(buildActiveMatchSnapshot);
  buildActiveMatchSnapshotRef.current = buildActiveMatchSnapshot;
  const activeUidRef = useRef(activeUid);
  activeUidRef.current = activeUid;

  // Auto-save whenever moves or state change during an eligible unfinished match
  useEffect(() => {
    const snap = buildActiveMatchSnapshotRef.current();
    if (!snap) return;
    if (saveActiveMatch(snap, undefined, activeUidRef.current)) {
      setSavedActiveMatch(snap);
    }
  }, [
    appState,
    activeMode,
    termination.isOver,
    historyVersion,
    orientation,
    whiteName,
    blackName,
  ]);

  // Periodically persist live remaining clock time every 5 seconds while a timed match is actively running
  useEffect(() => {
    if (
      appState !== 'playing' ||
      isDocumentHidden ||
      whiteClock === null ||
      blackClock === null ||
      !isEligibleForActiveMatchSave({
        activeMode,
        isGameOver: termination.isOver,
        movesCount: moves.length,
      })
    ) {
      return;
    }
    const intervalId = window.setInterval(() => {
      const snap = buildActiveMatchSnapshotRef.current();
      if (snap && saveActiveMatch(snap, undefined, activeUidRef.current)) {
        setSavedActiveMatch(snap);
      }
    }, 5000);
    return () => {
      window.clearInterval(intervalId);
    };
  }, [
    appState,
    activeMode,
    isDocumentHidden,
    termination.isOver,
    moves.length,
    whiteClock !== null && blackClock !== null,
  ]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      const hidden = document.visibilityState === 'hidden';
      setIsDocumentHidden(hidden);
      if (hidden) {
        void flushPendingPreferencesSave();
        const snap = buildActiveMatchSnapshotRef.current();
        if (snap) {
          saveActiveMatch(snap, undefined, activeUidRef.current);
        }
      }
    };
    const handlePageHide = () => {
      void flushPendingPreferencesSave();
      const snap = buildActiveMatchSnapshotRef.current();
      if (snap) {
        saveActiveMatch(snap, undefined, activeUidRef.current);
      }
      analyzerRef.current?.terminate();
      opponentRef.current?.terminate();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      void flushPendingPreferencesSave();
      invalidateReviewOnUnmount();
      matchSessionIdRef.current += 1;
      analyzerRef.current?.terminate();
      opponentRef.current?.terminate();
    };
  }, [flushPendingPreferencesSave, invalidateReviewOnUnmount]);

  const startMatch = useCallback(
    (customSettings?: MatchSettings) => {
      const cfg = customSettings ?? matchSettings;
      if (customSettings) {
        setMatchSettings(customSettings);
      }
      const variant: MatchVariant = cfg.variant ?? 'standard';
      const tc = TIME_CONTROLS.find((t) => t.id === cfg.timeControlId) ?? TIME_CONTROLS[4];
      const chosenSide = cfg.mode === 'analysis' ? 'w' : resolvePlayerColor(cfg.playerSide);
      const newMatchId = `match-${Date.now()}`;

      let resolvedFen = INITIAL_FEN;
      let resolvedLabel: string | null = null;
      let resolvedRandomStyle: RandomChessStyle = cfg.randomStyle ?? 'all';
      let resolved960Id: number | null = null;
      let resolved960Rights: Chess960CastlingRights | null = null;

      if (variant === 'random') {
        resolvedFen =
          resolvedRandomStyle === 'standard' ? generateStandardRandomFen() : generateRandomChessFen();
        const styleName =
          resolvedRandomStyle === 'standard'
            ? translate(preferences.language, 'randomStyleStandardTitle')
            : translate(preferences.language, 'randomStyleAllTitle');
        resolvedLabel = `${translate(preferences.language, 'modeRandomTitle')} · ${styleName}`;
      } else if (variant === 'chess960') {
        const pos960 = createChess960Position(cfg.chess960Id ?? undefined);
        resolvedFen = pos960.fen;
        resolved960Id = pos960.id;
        resolved960Rights = pos960.castlingRights;
        resolvedLabel = `Chess960 #${pos960.id}`;
      } else if (variant === 'custom' && cfg.customFen) {
        try {
          const check = new Chess(stripCastlingRights(cfg.customFen, 'both'));
          resolvedFen = check.fen();
          resolvedLabel = translate(preferences.language, 'modeCustomTitle');
        } catch {
          resolvedFen = stripCastlingRights(INITIAL_FEN, 'both');
        }
      }

      if (variant === 'random' || variant === 'custom') {
        resolvedFen = stripCastlingRights(resolvedFen, 'both');
      }

      matchSessionIdRef.current += 1;
      cancelOngoingReview();
      if (cfg.mode === 'stockfish') {
        opponentRef.current?.cancel();
      } else {
        opponentRef.current?.terminate();
      }
      analyzerRef.current?.stop();

      setActiveMode(cfg.mode);
      setActiveVariant(variant);
      setActiveRandomStyle(resolvedRandomStyle);
      setActiveChess960Id(resolved960Id);
      setInitialChess960Rights(resolved960Rights);
      setHumanColor(chosenSide);
      setOrientation(chosenSide);
      setInitialFen(resolvedFen);
      setPositionLabel(resolvedLabel);
      setActiveMatchId(newMatchId);
      archivedMatchRef.current = null;
      setMoves([]);
      setHistoryVersion((v) => v + 1);
      setViewPly(0);
      setResignedBy(null);
      setTimeoutLoser(null);
      setAgreedDraw(false);
      setGameOverDismissed(false);
      setGameOverModalReady(false);
      setHintArrow(null);
      resetDisplayedEval(
        variant === 'chess960' && resolved960Rights
          ? toShredderFen(resolvedFen, resolved960Rights)
          : resolvedFen,
        { type: 'cp', value: variant === 'standard' ? 20 : 0 },
        0
      );
      setShowNewMatchModal(false);
      setShowGameSettingsModal(false);
      cancelPendingExit();

      if (cfg.mode === 'stockfish' || cfg.mode === 'local') {
        clearActiveMatch(undefined, activeUidRef.current);
        setSavedActiveMatch(null);
        setResumePromptDismissedForId(null);
      }

      const initialTurn: Color = resolvedFen.split(' ')[1] === 'b' ? 'b' : 'w';
      initMatchClock(tc.initialSeconds, tc.incrementSeconds, initialTurn, cfg.mode === 'analysis');

      setShowBestArrow(cfg.mode === 'analysis');
      setRightTab(cfg.mode === 'analysis' ? 'rating' : 'moves');
      setAppState('playing');
      playChessSound('matchStart', preferencesRef.current);

      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    },
    [
      matchSettings,
      preferences.language,
      preferencesRef,
      cancelOngoingReview,
      resetDisplayedEval,
      cancelPendingExit,
      initMatchClock,
    ]
  );

  const handleResumeSavedMatch = useCallback(() => {
    if (!savedActiveMatch) return;
    const saved = savedActiveMatch;

    matchSessionIdRef.current += 1;
    cancelOngoingReview();
    if (saved.mode === 'stockfish') {
      opponentRef.current?.cancel();
    } else {
      opponentRef.current?.terminate();
    }
    analyzerRef.current?.stop();

    setMatchSettings(saved.matchSettings);
    setActiveMode(saved.mode);
    setActiveVariant(saved.variant);
    setActiveRandomStyle(saved.randomStyle);
    setActiveChess960Id(saved.chess960Id);
    setInitialChess960Rights(saved.initialChess960Rights);
    setHumanColor(saved.humanColor);
    setOrientation(saved.orientation);
    setInitialFen(saved.initialFen);
    setPositionLabel(saved.positionLabel);
    setActiveMatchId(saved.matchId);
    archivedMatchRef.current = null;
    setMoves(saved.moves);
    setHistoryVersion((v) => v + 1);
    setViewPly(saved.moves.length);
    setResignedBy(null);
    setTimeoutLoser(null);
    setAgreedDraw(false);
    setGameOverDismissed(false);
    setGameOverModalReady(false);
    setHintArrow(null);

    const lastMove = saved.moves[saved.moves.length - 1];
    const latestSavedFen = lastMove ? lastMove.fenAfter : saved.initialFen;
    const latestSavedRights =
      saved.variant === 'chess960'
        ? lastMove?.castlingRights960 ?? saved.initialChess960Rights
        : null;

    resetDisplayedEval(
      saved.variant === 'chess960' && latestSavedRights
        ? toShredderFen(latestSavedFen, latestSavedRights)
        : latestSavedFen,
      lastMove?.evalAfter ?? { type: 'cp', value: saved.variant === 'standard' ? 20 : 0 },
      0
    );

    setShowNewMatchModal(false);
    setShowGameSettingsModal(false);
    setResumePromptDismissedForId(saved.matchId);
    cancelPendingExit();

    const currentTurn: Color = latestSavedFen.split(' ')[1] === 'b' ? 'b' : 'w';
    const tc = TIME_CONTROLS.find((t) => t.id === saved.matchSettings.timeControlId) ?? TIME_CONTROLS[4];
    if (tc.initialSeconds === 0 || saved.whiteClock === null || saved.blackClock === null) {
      clearMatchClock();
    } else {
      restoreMatchClock(saved.whiteClock, saved.blackClock, saved.incrementSeconds, currentTurn);
    }

    setShowBestArrow(false);
    setRightTab('moves');
    setAppState('playing');
    playChessSound('matchStart', preferencesRef.current);

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [
    savedActiveMatch,
    cancelOngoingReview,
    resetDisplayedEval,
    cancelPendingExit,
    clearMatchClock,
    restoreMatchClock,
    preferencesRef,
  ]);

  const handleDiscardSavedMatch = useCallback(() => {
    clearActiveMatch(undefined, activeUidRef.current);
    setSavedActiveMatch(null);
    setResumePromptDismissedForId(null);
  }, []);

  const moveContextRef = useRef({
    appState,
    activeMode,
    allowCastling,
    isChess960,
    initialChess960Rights,
    initialEngineFen,
    isGameOver: termination.isOver,
    isViewingLatest,
    moves,
    viewPly,
    initialFen,
    isReviewing,
  });
  moveContextRef.current = {
    appState,
    activeMode,
    allowCastling,
    isChess960,
    initialChess960Rights,
    initialEngineFen,
    isGameOver: termination.isOver,
    isViewingLatest,
    moves,
    viewPly,
    initialFen,
    isReviewing,
  };

  const applyMove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol): boolean => {
      const ctx = moveContextRef.current;
      if (ctx.appState !== 'playing' && ctx.activeMode !== 'analysis') return false;
      if (ctx.isGameOver && ctx.activeMode !== 'analysis') return false;

      const baseMoves = ctx.isViewingLatest ? ctx.moves : ctx.moves.slice(0, ctx.viewPly);
      const baseFen = baseMoves.length > 0 ? baseMoves[baseMoves.length - 1].fenAfter : ctx.initialFen;
      const movingColor: Color = baseFen.split(' ')[1] === 'b' ? 'b' : 'w';
      const moveNowMs = Date.now();

      if (!checkPreMoveClock(movingColor, moveNowMs, ctx.activeMode === 'analysis')) {
        return false;
      }

      const prevAnalysis = latestAnalysisRef.current;
      const bestBefore = prevAnalysis && prevAnalysis.fen === baseFen ? prevAnalysis.bestMoveUci ?? undefined : undefined;
      const evalBefore = prevAnalysis && prevAnalysis.fen === baseFen ? prevAnalysis.lines[0]?.score : undefined;

      let newRecord: MoveRecord;
      let movedColor: Color;
      let gameEnded: boolean;
      let soundKind: ChessSoundType;

      if (ctx.isChess960 && ctx.initialChess960Rights) {
        const baseRights =
          baseMoves.length > 0
            ? baseMoves[baseMoves.length - 1].castlingRights960 ?? ctx.initialChess960Rights
            : ctx.initialChess960Rights;
        const moveNumber =
          parseInt(baseFen.split(' ')[5] || '1', 10) || Math.floor(baseMoves.length / 2) + 1;
        const applied960 = applyChess960Move(baseFen, baseRights, from, to, promotion);
        if (!applied960) {
          playChessSound('illegal', preferencesRef.current);
          return false;
        }
        movedColor = applied960.color;
        newRecord = {
          ply: baseMoves.length + 1,
          moveNumber,
          color: applied960.color,
          san: applied960.san,
          uci: applied960.uci,
          from: applied960.from,
          to: applied960.to,
          piece: applied960.piece,
          captured: applied960.captured,
          promotion: applied960.promotion,
          fenBefore: baseFen,
          fenAfter: applied960.fenAfter,
          engineFenAfter: applied960.shredderFenAfter,
          castlingRights960: applied960.castlingRightsAfter,
          bestMoveBefore: bestBefore,
        };
        const isThreefold = hasThreefoldRepetitionInHistory(
          ctx.initialEngineFen,
          baseMoves,
          newRecord.engineFenAfter ?? newRecord.fenAfter
        );
        gameEnded = applied960.isCheckmate || applied960.isDraw || isThreefold;
        soundKind = resolveMoveSoundKind({
          gameEnded,
          isCheckmate: applied960.isCheckmate,
          isCheck: applied960.isCheck,
          isPromotion: applied960.isPromotion,
          isCastle: applied960.isCastle,
          isCapture: applied960.isCapture,
        });
      } else {
        const applied = applyRuleMove({
          initialFen: ctx.initialFen,
          moves: baseMoves,
          from,
          to,
          promotion,
          allowCastling: ctx.allowCastling,
        });

        if (!applied) {
          playChessSound('illegal', preferencesRef.current);
          return false;
        }

        movedColor = applied.color;
        gameEnded = applied.isCheckmate || applied.isDraw;
        newRecord = {
          ply: baseMoves.length + 1,
          moveNumber: applied.moveNumber,
          color: applied.color,
          san: applied.san,
          uci: applied.uci,
          from: applied.from,
          to: applied.to,
          piece: applied.piece,
          captured: applied.captured,
          promotion: applied.promotion,
          fenBefore: applied.fenBefore,
          fenAfter: applied.fenAfter,
          bestMoveBefore: bestBefore,
        };
        soundKind = resolveMoveSoundKind({
          gameEnded,
          isCheckmate: applied.isCheckmate,
          isCheck: applied.isCheck,
          isPromotion: applied.isPromotion,
          isCastle: applied.isCastle,
          isCapture: applied.isCapture,
        });
      }

      const nextTurn: Color = movedColor === 'w' ? 'b' : 'w';
      const clockCommit = prepareCommitClock(
        movedColor,
        nextTurn,
        moveNowMs,
        gameEnded,
        ctx.activeMode === 'analysis'
      );
      if (!clockCommit.ok) {
        return false;
      }

      const nextMoves = [...baseMoves, newRecord];
      if (evalBefore && nextMoves.length >= 2 && !nextMoves[nextMoves.length - 2].evalAfter) {
        nextMoves[nextMoves.length - 2] = {
          ...nextMoves[nextMoves.length - 2],
          evalAfter: evalBefore,
        };
      }

      if (ctx.isReviewing || isReviewingRef.current) {
        cancelOngoingReview();
      }
      applyCommittedClock(clockCommit.committedClock);
      setMoves(nextMoves);
      setHistoryVersion((v) => v + 1);
      setViewPly(nextMoves.length);
      setHintArrow(null);

      playChessSound(soundKind, preferencesRef.current);
      return true;
    },
    [
      cancelOngoingReview,
      checkPreMoveClock,
      prepareCommitClock,
      applyCommittedClock,
      isReviewingRef,
      latestAnalysisRef,
    ]
  );

  const {
    isBotThinking,
    botRetrying,
    botError,
    retryBotTurn,
    cancelBotTurn,
    terminateBot,
  } = useBotTurnController({
    appState,
    activeMode,
    isGameOver: termination.isOver,
    isViewingLatest,
    humanColor,
    latestTurn,
    latestEngineFen,
    isChess960,
    activeLevel,
    opponentRef,
    ensureOpponent,
    applyMove,
  });

  useEffect(() => {
    if (appState === 'playing' && termination.isOver && activeMode !== 'analysis') {
      setAppState('gameover');
      setGameOverDismissed(false);
      terminateBot();
      clearActiveMatch(undefined, activeUidRef.current);
      setSavedActiveMatch(null);
      setResumePromptDismissedForId(null);

      if (moves.length >= 2 && activeMatchId && archivedMatchRef.current !== activeMatchId) {
        archivedMatchRef.current = activeMatchId;
        const report = buildMatchRatingReport(moves, { result: termination.resultString });
        const entry: SavedMatch = {
          id: activeMatchId,
          date: new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
          whiteName,
          blackName,
          result: termination.resultString,
          reason: termination.reason,
          openingName: fullGameOpening
            ? `${fullGameOpening.eco} · ${fullGameOpening.name}`
            : positionLabel ?? 'Standard Game',
          movesCount: Math.ceil(moves.length / 2),
          pgn: pgnText,
          whiteAccuracy: report.white.accuracy,
          blackAccuracy: report.black.accuracy,
          whiteGameElo: report.white.estimatedElo,
          blackGameElo: report.black.estimatedElo,
          userSide: activeMode === 'stockfish' ? humanColor : 'both',
          updatedAtMs: Date.now(),
          revision: 1,
        };
        setSavedMatches((prev) => [entry, ...prev.filter((m) => m.id !== activeMatchId)].slice(0, 25));
      }
    }
  }, [
    appState,
    termination,
    activeMode,
    moves,
    activeMatchId,
    whiteName,
    blackName,
    fullGameOpening,
    positionLabel,
    pgnText,
    humanColor,
    terminateBot,
    setSavedMatches,
  ]);

  useEffect(() => {
    if (appState !== 'gameover') {
      setGameOverModalReady(false);
      return;
    }

    const delayMs = getGameOverModalDelayMs({
      animationLevel: preferences.animationLevel,
      checkmateAnimation: preferences.checkmateAnimation,
      reason: termination.reason,
      isDecisive: termination.winner === 'w' || termination.winner === 'b',
    });

    if (delayMs <= 0) {
      setGameOverModalReady(true);
      return;
    }

    setGameOverModalReady(false);
    const timer = window.setTimeout(() => {
      setGameOverModalReady(true);
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [
    appState,
    termination.reason,
    termination.winner,
    preferences.animationLevel,
    preferences.checkmateAnimation,
  ]);

  const handleRequestHint = useCallback(() => {
    const latestAnalysis = latestAnalysisRef.current;
    const isFreshForViewedBoard = Boolean(latestAnalysis && latestAnalysis.fen === viewedFen);
    const bestUci = isFreshForViewedBoard
      ? latestAnalysis?.bestMoveUci ?? latestAnalysis?.lines[0]?.pvUci[0]
      : undefined;
    if (bestUci && bestUci.length >= 4) {
      setHintArrow({
        from: bestUci.slice(0, 2) as Square,
        to: bestUci.slice(2, 4) as Square,
        color: 'rgba(129, 182, 76, 0.92)',
        kind: 'best',
      });
    } else {
      setEngineEnabled(true);
      setShowBestArrow(true);
    }
    playChessSound('hint', preferencesRef.current);
  }, [viewedFen, latestAnalysisRef, setEngineEnabled, preferencesRef]);

  const handleTakeback = useCallback(() => {
    if (moves.length === 0) return;
    matchSessionIdRef.current += 1;
    cancelOngoingReview();
    cancelBotTurn();
    setResignedBy(null);
    setTimeoutLoser(null);
    setAgreedDraw(false);
    setHintArrow(null);

    const popCount = activeMode === 'stockfish' && latestTurn === humanColor && moves.length >= 2 ? 2 : 1;
    const nextMoves = moves.slice(0, Math.max(0, moves.length - popCount));
    setMoves(nextMoves);
    setHistoryVersion((v) => v + 1);
    setViewPly(nextMoves.length);
    const nextFen = nextMoves.length > 0 ? nextMoves[nextMoves.length - 1].fenAfter : initialFen;
    const nextTurn: Color = nextFen.split(' ')[1] === 'b' ? 'b' : 'w';
    resumeClockAfterTakeback(nextTurn, activeMode === 'analysis');
    if (appState === 'gameover') {
      archivedMatchRef.current = null;
      setGameOverDismissed(false);
      setAppState('playing');
      setGameOverModalReady(false);
    }
    playChessSound('takeback', preferencesRef.current);
  }, [
    moves,
    activeMode,
    latestTurn,
    humanColor,
    appState,
    initialFen,
    cancelOngoingReview,
    cancelBotTurn,
    resumeClockAfterTakeback,
    preferencesRef,
  ]);

  const handleImportPgnOrFen = useCallback(
    (text: string, label?: string, autoRate = false): { ok: boolean; error?: string } => {
      const parsed = parsePgnOrFen(text);
      if (!parsed.ok) return parsed;

      matchSessionIdRef.current += 1;
      cancelOngoingReview();
      terminateBot();
      analyzerRef.current?.stop();

      const importedVariant: MatchVariant =
        parsed.variant === 'Chess960'
          ? 'chess960'
          : parsed.initialFen !== INITIAL_FEN
            ? 'custom'
            : 'standard';
      const imported960Rights =
        importedVariant === 'chess960' ? parsed.initialChess960Rights ?? null : null;

      setActiveMode('analysis');
      setActiveVariant(importedVariant);
      setActiveChess960Id(null);
      setInitialChess960Rights(imported960Rights);
      setInitialFen(parsed.initialFen);
      setPositionLabel(
        label ??
          (importedVariant === 'chess960'
            ? 'Chess960 Match'
            : parsed.initialFen !== INITIAL_FEN
              ? 'Custom FEN Position'
              : 'Imported Match')
      );
      setActiveMatchId(null);
      setMoves(parsed.moves);
      setHistoryVersion((v) => v + 1);
      setViewPly(parsed.moves.length);
      setResignedBy(null);
      setTimeoutLoser(null);
      setAgreedDraw(false);
      clearMatchClock();
      setHintArrow(null);
      setShowBestArrow(true);
      resetDisplayedEval(null, null, 0);
      setAppState('playing');
      setRightTab(autoRate ? 'rating' : 'moves');

      if (autoRate && parsed.moves.length > 0) {
        void runMatchRatingPass(
          parsed.initialFen,
          parsed.moves,
          null,
          importedVariant,
          imported960Rights
        );
      }

      return { ok: true };
    },
    [runMatchRatingPass, cancelOngoingReview, terminateBot, clearMatchClock, resetDisplayedEval]
  );

  const handleOpenMatchRating = useCallback(
    (pgn?: string, title?: string) => {
      if (pgn) {
        handleImportPgnOrFen(pgn, title ?? 'Match Rating Review', true);
      } else {
        startMatch({ ...matchSettings, mode: 'analysis' });
      }
    },
    [handleImportPgnOrFen, startMatch, matchSettings]
  );

  const handleLoadStudy = useCallback(
    (study: ClassicStudy) => {
      const payload = study.pgn ?? study.fen ?? INITIAL_FEN;
      const res = handleImportPgnOrFen(payload, study.title, Boolean(study.pgn));
      if (res.ok && !study.pgn) {
        setRightTab('engine');
      }
    },
    [handleImportPgnOrFen]
  );

  const handlePlayEngineMove = useCallback(
    (uciMove: string) => {
      if (uciMove.length < 4) return;
      const from = uciMove.slice(0, 2) as Square;
      const to = uciMove.slice(2, 4) as Square;
      const promo = uciMove.length === 5 ? (uciMove[4] as PieceSymbol) : undefined;
      applyMove(from, to, promo);
    },
    [applyMove]
  );

  useEffect(() => {
    if (appState === 'title') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }

      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
        if (pendingExitTarget !== null) {
          if (e.key === 'Escape') {
            cancelPendingExit();
          }
          return;
        }
        if (showGameSettingsModal) {
          setShowGameSettingsModal(false);
          return;
        }
        if (showNewMatchModal) {
          setShowNewMatchModal(false);
          return;
        }
        if (e.key === 'Escape' && appState === 'gameover' && !gameOverDismissed) {
          setGameOverDismissed(true);
          return;
        }
        if (appState === 'playing') setAppState('paused');
        else if (appState === 'paused') setAppState('playing');
        return;
      }
      if (appState === 'paused' || pendingExitTarget !== null || showGameSettingsModal) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setViewPly((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setViewPly((p) => Math.min(movesRef.current.length, p + 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setViewPly(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setViewPly(movesRef.current.length);
      } else if (e.key.toLowerCase() === 'f') {
        setOrientation((o) => (o === 'w' ? 'b' : 'w'));
      } else if (e.key.toLowerCase() === 'h') {
        handleRequestHint();
      } else if (e.key.toLowerCase() === 'm') {
        updatePreferences({ muted: !preferencesRef.current.muted });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    appState,
    gameOverDismissed,
    pendingExitTarget,
    showGameSettingsModal,
    showNewMatchModal,
    handleRequestHint,
    updatePreferences,
    cancelPendingExit,
    preferencesRef,
  ]);

  const engineArrows = useMemo<BoardArrow[]>(() => {
    const arrows: BoardArrow[] = [];
    if (hintArrow) {
      arrows.push(hintArrow);
      return arrows;
    }
    if (showBestArrow && engineAnalysis && engineAnalysis.fen === viewedFen) {
      const best = engineAnalysis.bestMoveUci ?? engineAnalysis.lines[0]?.pvUci[0];
      if (best && best.length >= 4) {
        arrows.push({
          from: best.slice(0, 2) as Square,
          to: best.slice(2, 4) as Square,
          color: 'rgba(129, 182, 76, 0.84)',
          kind: 'best',
        });
      }
      const reply = engineAnalysis.lines[0]?.pvUci[1];
      if (activeMode === 'analysis' && reply && reply.length >= 4) {
        arrows.push({
          from: reply.slice(0, 2) as Square,
          to: reply.slice(2, 4) as Square,
          color: 'rgba(92, 156, 230, 0.6)',
          kind: 'threat',
        });
      }
    }
    return arrows;
  }, [hintArrow, showBestArrow, engineAnalysis, viewedFen, activeMode]);

  const showMoveEvaluationBadges = activeMode === 'analysis';

  const viewedLastFrom = viewedLastMove?.from;
  const viewedLastTo = viewedLastMove?.to;
  const viewedLastPiece = viewedLastMove?.piece;
  const viewedLastColor = viewedLastMove?.color;
  const viewedLastCaptured = viewedLastMove?.captured;
  const viewedLastPromotion = viewedLastMove?.promotion;
  const viewedLastSan = viewedLastMove?.san;
  const viewedLastFenBefore = viewedLastMove?.fenBefore;
  const viewedLastClassification = showMoveEvaluationBadges ? viewedLastMove?.classification : undefined;

  const boardLastMove = useMemo(
    () =>
      viewedLastFrom && viewedLastTo
        ? {
            from: viewedLastFrom,
            to: viewedLastTo,
            piece: viewedLastPiece,
            color: viewedLastColor,
            captured: viewedLastCaptured,
            promotion: viewedLastPromotion,
            san: viewedLastSan,
            fenBefore: viewedLastFenBefore,
            classification: viewedLastClassification,
          }
        : null,
    [
      viewedLastFrom,
      viewedLastTo,
      viewedLastPiece,
      viewedLastColor,
      viewedLastCaptured,
      viewedLastPromotion,
      viewedLastSan,
      viewedLastFenBefore,
      viewedLastClassification,
    ]
  );

  const boardOutcome = useMemo<BoardOutcomeInput | null>(() => {
    if (!termination.isOver || !isViewingLatest) return null;
    if (termination.reason === 'Checkmate') {
      return {
        kind: 'checkmate',
        winner: termination.winner === 'w' || termination.winner === 'b' ? termination.winner : null,
        loser: termination.winner === 'w' ? 'b' : termination.winner === 'b' ? 'w' : null,
      };
    }
    if (resignedBy) {
      return { kind: 'resign', loser: resignedBy, winner: resignedBy === 'w' ? 'b' : 'w' };
    }
    if (timeoutLoser) {
      return { kind: 'timeout', loser: timeoutLoser, winner: timeoutLoser === 'w' ? 'b' : 'w' };
    }
    return { kind: 'draw' };
  }, [termination.isOver, termination.reason, termination.winner, isViewingLatest, resignedBy, timeoutLoser]);

  const handleSelectPly = useCallback((ply: number) => {
    setViewPly(ply);
    setHintArrow(null);
  }, []);

  const handleJumpToMoveList = useCallback(() => {
    setRightTab('moves');
    document.getElementById('right-panel-dock')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const handleRunOrEnterGameReview = useCallback(() => {
    if (moves.length === 0 || isReviewing) return;
    if (activeMode !== 'analysis') {
      setGameOverDismissed(true);
      terminateBot();
      clearMatchClock();
      setActiveMode('analysis');
      setAppState('playing');
      setShowBestArrow(true);
    }
    setRightTab('rating');
    handleRunGameReview();
  }, [
    moves.length,
    isReviewing,
    activeMode,
    terminateBot,
    clearMatchClock,
    handleRunGameReview,
  ]);

  const handleFlipBoard = useCallback(() => {
    setOrientation((o) => (o === 'w' ? 'b' : 'w'));
  }, []);

  const handleChangeMultiPv = useCallback(
    (n: number) => {
      updatePreferences({ multiPv: n });
    },
    [updatePreferences]
  );

  const handleToggleBestArrow = useCallback((val: boolean) => {
    setShowBestArrow(val);
    if (!val) setHintArrow(null);
  }, []);

  const handleSelectPieceSound = useCallback(() => {
    playChessSound('select', preferencesRef.current);
  }, [preferencesRef]);

  const handleIllegalDropSound = useCallback(() => {
    playChessSound('illegal', preferencesRef.current);
  }, [preferencesRef]);

  const handleOfferDraw = useCallback(() => {
    if (termination.isOver || appState !== 'playing') return;
    setAgreedDraw(true);
    playChessSound('draw', preferencesRef.current);
  }, [termination.isOver, appState, preferencesRef]);

  const handleResign = useCallback(() => {
    if (termination.isOver || appState !== 'playing') return;
    const resigner: Color = activeMode === 'stockfish' ? humanColor : latestTurn;
    setResignedBy(resigner);
    playChessSound('resign', preferencesRef.current);
  }, [termination.isOver, appState, activeMode, humanColor, latestTurn, preferencesRef]);

  const handleOpenNewMatchModal = useCallback(() => {
    setShowNewMatchModal(true);
  }, []);

  const handleImportPlain = useCallback(
    (txt: string) => handleImportPgnOrFen(txt, undefined, false),
    [handleImportPgnOrFen]
  );

  const handleImportAndRate = useCallback(
    (txt: string) => handleImportPgnOrFen(txt, 'Rated Match Review', true),
    [handleImportPgnOrFen]
  );

  const returnToHub = useCallback(
    (targetSection: HubSection) => {
      const snap = buildActiveMatchSnapshotRef.current();
      if (snap) {
        if (saveActiveMatch(snap, undefined, activeUidRef.current)) {
          setSavedActiveMatch(snap);
          // Dismiss the automatic modal right after explicit exit so the user isn't trapped in a loop,
          // while keeping the hub banner active and re-triggering the modal when they re-enter the app or return to Home.
          setResumePromptDismissedForId(targetSection === 'home' ? snap.matchId : null);
        }
      }
      matchSessionIdRef.current += 1;
      cancelOngoingReview();
      terminateBot();
      analyzerRef.current?.terminate();
      clearMatchClock();
      clearExitGuard();
      setShowGameSettingsModal(false);
      setEngineAnalysis(null);
      setHubSection(targetSection);
      setAppState('title');
    },
    [cancelOngoingReview, terminateBot, clearMatchClock, clearExitGuard, setEngineAnalysis]
  );
  returnToHubRef.current = returnToHub;

  const handleChangeHubSection = useCallback((nextSection: HubSection) => {
    setHubSection((prev) => {
      if (prev !== 'home' && nextSection === 'home') {
        setResumePromptDismissedForId(null);
      }
      return nextSection;
    });
  }, []);

  if (appState === 'title') {
    const showResumeSavedMatchModal =
      hubSection === 'home' &&
      savedActiveMatch !== null &&
      resumePromptDismissedForId !== savedActiveMatch.matchId;

    return (
      <FirestoreErrorBoundary>
        <LanguageProvider lang={preferences.language}>
          <MainHub
            section={hubSection}
            onChangeSection={handleChangeHubSection}
            preferences={preferences}
            onUpdatePreferences={updatePreferences}
            profile={profile}
            onUpdateProfile={updateProfile}
            savedMatches={savedMatches}
            matchSettings={matchSettings}
            onChangeMatchSettings={setMatchSettings}
            onStartMatch={startMatch}
            onOpenMatchRating={handleOpenMatchRating}
            authUser={authUser}
            isEmailVerified={isEmailVerified}
            verificationEmailSent={verificationEmailSent}
            pendingGuestMigration={pendingGuestMigration}
            onAcceptGuestMigration={acceptGuestMigration}
            onDeclineGuestMigration={declineGuestMigration}
            onResendVerificationEmail={resendVerificationEmail}
            onRefreshVerificationStatus={refreshEmailVerificationStatus}
            authBusy={authBusy}
            authError={authError}
            cloudSyncStatus={cloudSyncStatus}
            cloudSyncError={cloudSyncError}
            onClearCloudSyncError={clearCloudSyncError}
            onSignInWithGoogle={signInWithGoogle}
            onSignInWithEmail={signInWithEmail}
            onRegisterWithEmail={registerWithEmail}
            onResetPassword={resetPasswordForEmail}
            onClearAuthError={clearAuthError}
            onSignOutGoogle={signOutAccount}
            savedActiveMatch={savedActiveMatch}
            onResumeSavedMatch={handleResumeSavedMatch}
            onDiscardSavedMatch={handleDiscardSavedMatch}
            persistedOpeningUnlocks={persistedOpeningUnlocks}
          />
          {showResumeSavedMatchModal && savedActiveMatch && (
            <ResumeSavedMatchModal
              savedMatch={savedActiveMatch}
              onResume={handleResumeSavedMatch}
              onDiscard={handleDiscardSavedMatch}
              onDismiss={() => setResumePromptDismissedForId(savedActiveMatch.matchId)}
            />
          )}
          <GoogleAccountPickerModal
            isOpen={isGooglePickerOpen}
            accounts={savedGoogleAccounts}
            hasNativeDevicePicker={hasNativeGooglePicker}
            authBusy={authBusy}
            appIcon={preferences.appIcon}
            onClose={closeGooglePicker}
            onSelectAccount={selectSavedGoogleAccount}
            onRemoveAccount={removeSavedGoogleAccount}
            onPickFromNativeDevice={() => {
              void pickNativeDeviceGoogleAccount();
            }}
            onUseAnotherAccount={() => {
              void signInWithAnotherGoogleAccount();
            }}
          />
        </LanguageProvider>
      </FirestoreErrorBoundary>
    );
  }

  const topColor: Color = orientation === 'w' ? 'b' : 'w';
  const bottomColor: Color = orientation;

  const activeEvalScore = stabilizedEval.score;

  const canInteractWithBoard =
    appState === 'playing' &&
    pendingExitTarget === null &&
    (!termination.isOver || activeMode === 'analysis') &&
    (isViewingLatest || activeMode === 'analysis') &&
    !isBotThinking;

  const allowedBoardTurn: Color | 'both' = activeMode === 'stockfish' ? humanColor : 'both';

  return (
    <FirestoreErrorBoundary>
      <LanguageProvider lang={preferences.language}>
      <div className="arena-shell min-h-screen w-full bg-[var(--app-bg)] text-[var(--app-text)] flex flex-col anim-view-enter">
        <div className="arena-topbar w-full max-w-[1320px] mx-auto px-4 sm:px-6 pt-3 pb-1 flex items-center justify-between gap-4 shrink-0">
          <button
            type="button"
            onClick={() => requestExitToHub('home')}
            className="flex items-center gap-2.5 text-left group cursor-pointer anim-interactive min-w-0"
          >
            <AppLogoIcon iconId={preferences.appIcon} className="w-7 h-7 sm:w-8 sm:h-8 shrink-0" />
            <span className="text-sm sm:text-base font-extrabold tracking-tight text-[var(--app-text)] whitespace-nowrap">
              Crownline Chess
            </span>
            <span className="hidden sm:inline text-xs text-[var(--app-text-muted)] whitespace-nowrap truncate" data-testid="arena-mode-label">
              ·{' '}
              {activeVariant === 'custom'
                ? `${translate(preferences.language, 'modeCustomTitle')} · `
                : activeVariant === 'random'
                  ? `${
                      activeRandomStyle === 'standard'
                        ? translate(preferences.language, 'randomStyleStandardTitle')
                        : translate(preferences.language, 'randomStyleAllTitle')
                    } · `
                  : activeVariant === 'chess960'
                    ? `Chess960${activeChess960Id !== null ? ` #${activeChess960Id}` : ''} · `
                    : ''}
              {activeMode === 'stockfish'
                ? `${translate(preferences.language, 'arenaVsStockfish')} ${activeLevel.elo}`
                : activeMode === 'local'
                  ? translate(preferences.language, 'modeLocalTitle')
                  : translate(preferences.language, 'modeAnalysisTitle')}
            </span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              tabIndex={-1}
              aria-label={translate(preferences.language, 'navHome')}
              title={translate(preferences.language, 'navHome')}
              onClick={(e) => {
                e.currentTarget.blur();
                requestExitToHub('home');
              }}
              className="arena-topbar-btn w-8 h-8 rounded-md bg-[var(--app-surface)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border)] text-[var(--app-text)] flex items-center justify-center transition-colors cursor-pointer anim-interactive"
            >
              <Home className="w-3.5 h-3.5" />
            </button>

            {(activeVariant === 'random' || activeVariant === 'chess960') && activeMode !== 'analysis' && (
              <button
                type="button"
                tabIndex={-1}
                data-testid="arena-reshuffle-btn"
                aria-label={translate(preferences.language, 'arenaReshuffleBtn')}
                title={translate(preferences.language, 'arenaReshuffleBtn')}
                onClick={(e) => {
                  e.currentTarget.blur();
                  if (activeVariant === 'chess960') {
                    startMatch({
                      ...matchSettings,
                      mode: activeMode,
                      variant: 'chess960',
                      chess960Id: null,
                      customFen: undefined,
                    });
                  } else {
                    startMatch({
                      ...matchSettings,
                      mode: activeMode,
                      variant: 'random',
                      randomStyle: activeRandomStyle,
                      customFen: undefined,
                    });
                  }
                }}
                className="arena-topbar-btn h-8 px-2.5 rounded-md bg-[var(--app-surface)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border)] text-xs font-semibold text-[var(--app-text)] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap anim-interactive"
              >
                <Shuffle className="w-3.5 h-3.5 text-[#9C7EE6]" />
                <span className="hidden sm:inline">{translate(preferences.language, 'arenaReshuffleBtn')}</span>
              </button>
            )}

            <button
              type="button"
              tabIndex={-1}
              aria-label={translate(preferences.language, 'newMatchTitle')}
              title={translate(preferences.language, 'newMatchTitle')}
              onClick={(e) => {
                e.currentTarget.blur();
                setShowNewMatchModal(true);
              }}
              className="arena-topbar-btn h-8 px-2.5 rounded-md bg-[var(--app-surface)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border)] text-xs font-semibold text-[var(--app-text)] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap anim-interactive"
            >
              <Plus className="w-3.5 h-3.5 text-[var(--app-accent)]" />
              <span className="hidden sm:inline">{translate(preferences.language, 'arenaNewBtn')}</span>
            </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Flip board"
            title="Flip Board (F)"
            onClick={(e) => {
              e.currentTarget.blur();
              setOrientation((o) => (o === 'w' ? 'b' : 'w'));
            }}
            className="arena-topbar-btn w-8 h-8 rounded-md bg-[var(--app-surface)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border)] text-[var(--app-text)] flex items-center justify-center transition-colors cursor-pointer"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={preferences.muted ? 'Unmute audio' : 'Mute audio'}
            title="Mute / Unmute (M)"
            onClick={(e) => {
              e.currentTarget.blur();
              updatePreferences({ muted: !preferences.muted });
            }}
            className="arena-topbar-btn w-8 h-8 rounded-md bg-[var(--app-surface)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border)] text-[var(--app-text)] flex items-center justify-center transition-colors cursor-pointer"
          >
            {preferences.muted ? (
              <VolumeX className="w-3.5 h-3.5 text-[var(--app-text-muted)]" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="arena-settings-btn"
            aria-label="Open settings"
            title={translate(preferences.language, 'gameSettingsTitle')}
            onClick={(e) => {
              e.currentTarget.blur();
              setShowGameSettingsModal(true);
            }}
            className="arena-topbar-btn w-8 h-8 rounded-md bg-[var(--app-surface)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border)] text-[var(--app-text)] flex items-center justify-center transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            disabled={appState === 'gameover'}
            aria-label="Pause match"
            title="Pause (P / Esc)"
            onClick={(e) => {
              e.currentTarget.blur();
              setAppState((s) => (s === 'paused' ? 'playing' : s === 'playing' ? 'paused' : s));
            }}
            className="arena-topbar-btn w-8 h-8 rounded-md bg-[var(--app-surface)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border)] disabled:opacity-40 disabled:cursor-not-allowed text-[var(--app-text)] flex items-center justify-center transition-colors cursor-pointer"
          >
            <Pause className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <main className="arena-main flex-1 w-full max-w-[1320px] mx-auto px-3 sm:px-6 py-2 sm:py-3 flex flex-col lg:flex-row items-center lg:items-start justify-center gap-4 lg:gap-6">
        <section aria-label="Chessboard arena" className="arena-board-col w-full max-w-[660px] flex flex-col">
          <MobileMoveBar
            moves={moves}
            viewPly={viewPly}
            opening={opening}
            showMoveBadges={showMoveEvaluationBadges}
            onSelectPly={handleSelectPly}
            onJumpToMoveList={activeMode === 'analysis' ? handleJumpToMoveList : undefined}
          />

          <PlayerBar
            name={topColor === 'w' ? whiteName : blackName}
            subtitle={topColor === 'w' ? whiteSubtitle : blackSubtitle}
            color={topColor}
            avatarImage={
              (activeMode === 'stockfish' || activeMode === 'local') && topColor === humanColor
                ? profile.avatarImage
                : null
            }
            isActiveTurn={!termination.isOver && viewedTurn === topColor}
            isEngineThinking={activeMode === 'stockfish' && isBotThinking && topColor !== humanColor}
            capturedPieces={topColor === 'w' ? material.capturedByWhite : material.capturedByBlack}
            materialAdvantage={topColor === 'w' ? material.advantage : -material.advantage}
            showMaterialDifference={preferences.showMaterialDifference}
            clockSeconds={topColor === 'w' ? whiteClock : blackClock}
            accuracy={topColor === 'w' ? whiteAccuracy : blackAccuracy}
          />

          <ChessBoard
            fen={viewedFen}
            orientation={orientation}
            themeId={preferences.boardTheme}
            pieceStyle={preferences.pieceStyle}
            interactive={canInteractWithBoard}
            allowedTurn={allowedBoardTurn}
            lastMove={boardLastMove}
            engineArrows={engineArrows}
            showCoordinates={preferences.showCoordinates}
            showLegalMoves={preferences.showLegalMoves}
            showEvalBar={preferences.showEvalBar}
            evalScore={activeEvalScore}
            evalDepth={stabilizedEval.depth}
            evalStabilizing={stabilizedEval.isStabilizing}
            allowCastling={allowCastling}
            chess960Rights={viewedChess960Rights}
            boardOutcome={boardOutcome}
            onMove={applyMove}
            onSelectPiece={handleSelectPieceSound}
            onIllegalDrop={handleIllegalDropSound}
          />

          <PlayerBar
            name={bottomColor === 'w' ? whiteName : blackName}
            subtitle={bottomColor === 'w' ? whiteSubtitle : blackSubtitle}
            color={bottomColor}
            avatarImage={
              (activeMode === 'stockfish' || activeMode === 'local') && bottomColor === humanColor
                ? profile.avatarImage
                : null
            }
            isActiveTurn={!termination.isOver && viewedTurn === bottomColor}
            isEngineThinking={activeMode === 'stockfish' && isBotThinking && bottomColor !== humanColor}
            capturedPieces={bottomColor === 'w' ? material.capturedByWhite : material.capturedByBlack}
            materialAdvantage={bottomColor === 'w' ? material.advantage : -material.advantage}
            showMaterialDifference={preferences.showMaterialDifference}
            clockSeconds={bottomColor === 'w' ? whiteClock : blackClock}
            accuracy={bottomColor === 'w' ? whiteAccuracy : blackAccuracy}
          />

          {activeMode === 'stockfish' &&
            appState === 'playing' &&
            !termination.isOver &&
            botRetrying &&
            !botError && (
              <div
                data-testid="bot-retrying-banner"
                className="mt-1.5 px-3 py-2 rounded-lg bg-[var(--app-surface)] border border-[var(--app-border-strong)] flex items-center gap-2 text-xs text-[var(--app-text-muted)]"
              >
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[var(--app-accent)] shrink-0" />
                <span>{translate(preferences.language, 'botRetryingLabel')}</span>
              </div>
            )}

          {activeMode === 'stockfish' &&
            appState === 'playing' &&
            !termination.isOver &&
            botError && (
              <div
                role="alert"
                data-testid="bot-error-banner"
                className="mt-1.5 px-3 py-2.5 rounded-lg bg-[#E05252]/12 border border-[#E05252]/40 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-[#E05252] shrink-0" />
                  <span className="font-medium text-[var(--app-text)]">
                    {botError.kind === 'timeout'
                      ? translate(preferences.language, 'botErrorTimeout')
                      : botError.kind === 'no_move' || botError.kind === 'illegal_move'
                        ? translate(preferences.language, 'botErrorNoMove')
                        : translate(preferences.language, 'botErrorRuntime')}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid="bot-retry-btn"
                    onClick={retryBotTurn}
                    className="h-7 px-2.5 rounded-md bg-[var(--app-accent)] hover:bg-[var(--app-accent-hover)] text-white font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{translate(preferences.language, 'botRetryBtn')}</span>
                  </button>
                  {moves.length > 0 && (
                    <button
                      type="button"
                      data-testid="bot-recovery-takeback-btn"
                      onClick={handleTakeback}
                      className="h-7 px-2.5 rounded-md bg-[var(--app-surface)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border)] text-[var(--app-text)] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{translate(preferences.language, 'botRecoveryTakebackBtn')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="bot-new-match-btn"
                    onClick={handleOpenNewMatchModal}
                    className="h-7 px-2.5 rounded-md bg-[var(--app-surface)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border)] text-[var(--app-text)] font-semibold cursor-pointer transition-colors"
                  >
                    {translate(preferences.language, 'actionNewMatch')}
                  </button>
                </div>
              </div>
            )}

          {appState === 'gameover' && gameOverDismissed && (
            <div className="mt-1.5 px-3 py-2 rounded-lg bg-[var(--app-surface)] border border-[var(--app-border-strong)] flex items-center justify-between gap-3 text-xs">
              <span className="font-bold text-[var(--app-text)] truncate">
                {termination.winner === 'draw'
                  ? translate(preferences.language, 'drawResult')
                  : termination.winner === 'w'
                    ? translate(preferences.language, 'whiteWins')
                    : translate(preferences.language, 'blackWins')}{' '}
                · <span className="font-normal text-[var(--app-text-muted)]">{termination.reason}</span>
              </span>
              <button
                type="button"
                data-testid="reopen-gameover-btn"
                onClick={() => {
                  setGameOverModalReady(true);
                  setGameOverDismissed(false);
                }}
                className="font-bold text-[var(--app-accent)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                {translate(preferences.language, 'showResultBanner')}
              </button>
            </div>
          )}

          {!isViewingLatest && activeMode !== 'analysis' && (
            <div className="mt-1 px-3 py-2 rounded-lg bg-[var(--app-surface)] border border-[#E6A832]/40 flex items-center justify-between text-xs">
              <span className="text-[var(--app-text)]">
                {translate(preferences.language, 'viewingMoveStatus', {
                  current: Math.ceil(viewPly / 2),
                  total: Math.ceil(moves.length / 2),
                })}
              </span>
              <button
                type="button"
                onClick={() => setViewPly(moves.length)}
                className="font-semibold text-[var(--app-accent)] hover:underline cursor-pointer"
              >
                {translate(preferences.language, 'returnToLivePosition')}
              </button>
            </div>
          )}
        </section>

        <RightPanel
          activeTab={rightTab}
          onTabChange={setRightTab}
          mode={activeMode}
          showMoveBadges={showMoveEvaluationBadges}
          moves={moves}
          viewPly={viewPly}
          currentFen={viewedFen}
          displayFen={viewedEngineFen}
          opening={opening}
          positionLabel={positionLabel}
          whiteName={whiteName}
          blackName={blackName}
          engineAnalysis={engineAnalysis}
          engineEnabled={engineEnabled}
          onToggleEngine={setEngineEnabled}
          multiPv={preferences.multiPv}
          onChangeMultiPv={handleChangeMultiPv}
          analysisDepth={preferences.analysisDepth}
          showBestArrow={showBestArrow}
          onToggleBestArrow={handleToggleBestArrow}
          isGameOver={termination.isOver}
          resultString={termination.resultString}
          isReviewing={isReviewing}
          reviewProgress={reviewProgress}
          reviewError={reviewError}
          onSelectPly={handleSelectPly}
          onFlipBoard={handleFlipBoard}
          onRequestHint={handleRequestHint}
          onTakeback={handleTakeback}
          onOfferDraw={handleOfferDraw}
          onResign={handleResign}
          onNewMatch={handleOpenNewMatchModal}
          onRunGameReview={handleRunOrEnterGameReview}
          onCancelGameReview={cancelOngoingReview}
          onPlayEngineMove={handlePlayEngineMove}
          onImportPgnOrFen={handleImportPlain}
          onImportAndRatePgn={handleImportAndRate}
          onLoadStudy={handleLoadStudy}
          pgnText={pgnText}
        />
      </main>

      {appState === 'paused' && (
        <PauseModal
          onResume={() => setAppState('playing')}
          onRestart={() => startMatch()}
          onReturnHome={() => requestExitToHub('home')}
        />
      )}

      {pendingExitTarget !== null && (
        <ExitMatchConfirmModal
          onConfirm={() => returnToHub(pendingExitTarget)}
          onCancel={cancelPendingExit}
        />
      )}

      {appState === 'gameover' && gameOverModalReady && !gameOverDismissed && (
        <GameOverModal
          termination={termination}
          whiteName={whiteName}
          blackName={blackName}
          whiteAvatarImage={
            (activeMode === 'stockfish' || activeMode === 'local') && humanColor === 'w'
              ? profile.avatarImage
              : null
          }
          blackAvatarImage={
            (activeMode === 'stockfish' || activeMode === 'local') && humanColor === 'b'
              ? profile.avatarImage
              : null
          }
          moves={moves}
          finalFen={latestFen}
          onAnalysis={() => {
            setGameOverDismissed(true);
            terminateBot();
            clearMatchClock();
            setActiveMode('analysis');
            setAppState('playing');
            setShowBestArrow(true);
            setRightTab('rating');
            if (moves.length > 0) {
              void runMatchRatingPass(initialFen, moves, activeMatchId, activeVariant, initialChess960Rights);
            }
          }}
          onNewMatch={() => {
            setGameOverDismissed(true);
            setShowNewMatchModal(true);
          }}
          onReturnHome={() => returnToHub('home')}
          onDismiss={() => setGameOverDismissed(true)}
        />
      )}

        {showGameSettingsModal && (
          <GameSettingsModal
            preferences={preferences}
            onUpdatePreferences={updatePreferences}
            onOpenAllSettings={() => {
              setShowGameSettingsModal(false);
              requestExitToHub('settings');
            }}
            onClose={() => setShowGameSettingsModal(false)}
          />
        )}

        {showNewMatchModal && (
          <NewMatchModal
            settings={matchSettings}
            onChangeSettings={setMatchSettings}
            onConfirm={() =>
              startMatch({
                ...matchSettings,
                chess960Id: matchSettings.variant === 'chess960' ? null : matchSettings.chess960Id,
              })
            }
            onCancel={() => setShowNewMatchModal(false)}
          />
        )}
        </div>
      </LanguageProvider>
    </FirestoreErrorBoundary>
  );
}
