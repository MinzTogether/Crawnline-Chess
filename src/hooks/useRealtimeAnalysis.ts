import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import type { Chess } from 'chess.js';
import type {
  AppState,
  EngineAnalysis,
  EvalScore,
  MatchVariant,
  MoveRecord,
} from '../types/chess';
import type { StockfishAnalyzer } from '../engine/stockfishService';
import { stabilizeEvaluation, type CachedEvalEntry } from '../engine/evalStabilizer';
import { classifyMove } from '../engine/uciParser';
import { canCastleChess960, type Chess960CastlingRights } from '../game/chess960';
import { isTacticalPieceSacrifice } from '../game/chessLogic';
import { detectOpening } from '../game/openings';

function scoresEqual(a: EvalScore | undefined, b: EvalScore): boolean {
  return Boolean(a && a.type === b.type && a.value === b.value);
}

export interface UseRealtimeAnalysisParams {
  appState: AppState;
  isReviewing: boolean;
  isReviewingRef: MutableRefObject<boolean>;
  isDocumentHidden: boolean;
  matchSessionIdRef: MutableRefObject<number>;
  analyzerRef: MutableRefObject<StockfishAnalyzer | null>;
  ensureAnalyzer: () => StockfishAnalyzer;
  evalCacheRef: MutableRefObject<Map<string, CachedEvalEntry>>;
  viewedFen: string;
  viewedEngineFen: string;
  viewedChess960Rights: Chess960CastlingRights | null;
  viewedBoardChess: Chess;
  viewedLastMoveEval: EvalScore | null;
  viewPly: number;
  isChess960: boolean;
  activeVariant: MatchVariant;
  analysisDepth: number;
  multiPv: number;
  setMoves: Dispatch<SetStateAction<MoveRecord[]>>;
}

export function useRealtimeAnalysis({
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
  viewedLastMoveEval,
  viewPly,
  isChess960,
  activeVariant,
  analysisDepth,
  multiPv,
  setMoves,
}: UseRealtimeAnalysisParams) {
  const [engineEnabled, setEngineEnabled] = useState(true);
  const [engineAnalysis, setEngineAnalysis] = useState<EngineAnalysis | null>(null);

  const latestAnalysisRef = useRef<EngineAnalysis | null>(null);
  const displayedEvalRef = useRef<{ fen: string | null; score: EvalScore | null; depth: number }>({
    fen: null,
    score: null,
    depth: 0,
  });

  useEffect(() => {
    latestAnalysisRef.current = engineAnalysis;
  }, [engineAnalysis]);

  const resetDisplayedEval = useCallback(
    (fen: string | null, score: EvalScore | null, depth = 0) => {
      setEngineAnalysis(null);
      displayedEvalRef.current = { fen, score, depth };
    },
    []
  );

  useEffect(() => {
    if (appState === 'title') {
      analyzerRef.current?.terminate();
      return;
    }
    if (isReviewing) {
      // Game Review owns the analyzer worker; do not stop or terminate it here.
      setEngineAnalysis((prev) => (prev && prev.isSearching ? { ...prev, isSearching: false } : prev));
      return;
    }
    if (!engineEnabled) {
      analyzerRef.current?.terminate();
      setEngineAnalysis((prev) => (prev ? { ...prev, isSearching: false } : prev));
      return;
    }
    if (appState === 'paused' || isDocumentHidden) {
      // Suspend realtime Stockfish CPU usage while paused or backgrounded; worker stays warm for instant resume.
      analyzerRef.current?.stop();
      setEngineAnalysis((prev) => (prev && prev.isSearching ? { ...prev, isSearching: false } : prev));
      return;
    }

    let cancelled = false;
    const sessionId = matchSessionIdRef.current;
    const analyzer = ensureAnalyzer();

    const canViewedCastle960 =
      isChess960 &&
      viewedChess960Rights !== null &&
      (canCastleChess960(viewedFen, viewedChess960Rights, 'k').legal ||
        canCastleChess960(viewedFen, viewedChess960Rights, 'q').legal);
    const isViewedPositionOver =
      viewedBoardChess.isGameOver() && !(viewedBoardChess.isStalemate() && canViewedCastle960);

    if (isViewedPositionOver) {
      analyzerRef.current?.stop();
      const mateScore: EvalScore = viewedBoardChess.isCheckmate()
        ? { type: 'mate', value: viewedBoardChess.turn() === 'w' ? -1 : 1 }
        : { type: 'cp', value: 0 };
      setEngineAnalysis({
        fen: viewedFen,
        depth: 0,
        nodes: 0,
        nps: 0,
        bestMoveUci: null,
        ponderUci: null,
        lines: [
          {
            multipv: 1,
            depth: 0,
            seldepth: 0,
            score: mateScore,
            nodes: 0,
            nps: 0,
            pvUci: [],
            pvSan: [],
          },
        ],
        isSearching: false,
      });
      return;
    }

    analyzer
      .analyzePosition(
        viewedFen,
        {
          depth: analysisDepth,
          multiPv,
          chess960: isChess960,
          engineFen: viewedEngineFen,
          chess960Rights: viewedChess960Rights ?? undefined,
        },
        (snapshot) => {
          if (cancelled || isReviewingRef.current || matchSessionIdRef.current !== sessionId) return;
          setEngineAnalysis(snapshot);

          if (snapshot.depth >= 10 && snapshot.lines[0]?.score) {
            const score = snapshot.lines[0].score;
            setMoves((prev) => {
              if (isReviewingRef.current || matchSessionIdRef.current !== sessionId) return prev;
              // Prefer the exact viewed ply so repeated positions update the right move
              let idx = viewPly - 1;
              if (idx < 0 || idx >= prev.length || prev[idx].fenAfter !== snapshot.fen) {
                idx = -1;
                for (let i = prev.length - 1; i >= 0; i--) {
                  if (prev[i].fenAfter === snapshot.fen) {
                    idx = i;
                    break;
                  }
                }
              }
              if (idx === -1) return prev;
              const target = prev[idx];
              const prevEval: EvalScore =
                idx > 0 && prev[idx - 1].evalAfter
                  ? prev[idx - 1].evalAfter!
                  : { type: 'cp', value: 20 };
              const isBook =
                activeVariant === 'standard' &&
                idx < 6 &&
                Boolean(detectOpening(prev.slice(0, idx + 1).map((x) => x.san)));
              const classified = classifyMove({
                evalBefore: prevEval,
                evalAfter: score,
                mover: target.color,
                playedUci: target.uci,
                bestUci: target.bestMoveBefore,
                isBook,
                isSacrifice: isTacticalPieceSacrifice(target),
              });
              // Skip state update when eval and classification are unchanged
              if (
                scoresEqual(target.evalAfter, score) &&
                target.classification === classified.classification &&
                target.accuracy === classified.accuracy
              ) {
                return prev;
              }
              const updated = [...prev];
              updated[idx] = {
                ...target,
                evalAfter: score,
                classification: classified.classification,
                accuracy: classified.accuracy,
              };
              return updated;
            });
          }
        },
        () => {
          if (cancelled || isReviewingRef.current || matchSessionIdRef.current !== sessionId) return;
          // Engine fault: stop spinning indicator without injecting any fake 0.00 evaluation
          setEngineAnalysis((prev) => (prev ? { ...prev, isSearching: false } : prev));
        }
      )
      .catch(() => {
        if (cancelled || isReviewingRef.current || matchSessionIdRef.current !== sessionId) return;
        setEngineAnalysis((prev) => (prev ? { ...prev, isSearching: false } : prev));
      });

    return () => {
      cancelled = true;
    };
  }, [
    appState,
    engineEnabled,
    isReviewing,
    isReviewingRef,
    isDocumentHidden,
    matchSessionIdRef,
    analyzerRef,
    viewedFen,
    viewedEngineFen,
    viewedChess960Rights,
    isChess960,
    viewPly,
    viewedBoardChess,
    activeVariant,
    analysisDepth,
    multiPv,
    ensureAnalyzer,
    setMoves,
  ]);

  const matchingEngineLine =
    engineAnalysis && engineAnalysis.fen === viewedFen ? engineAnalysis.lines[0] ?? null : null;

  const stabilizedEval = useMemo(() => {
    if (appState === 'title') {
      return {
        score: null,
        depth: 0,
        isStabilizing: false,
        nextDisplayed: displayedEvalRef.current,
      };
    }
    return stabilizeEvaluation({
      fen: viewedEngineFen,
      incomingScore: matchingEngineLine?.score ?? null,
      incomingDepth: matchingEngineLine ? engineAnalysis?.depth ?? matchingEngineLine.depth : 0,
      isSearching: Boolean(engineAnalysis && engineAnalysis.fen === viewedFen && engineAnalysis.isSearching),
      storedMoveEval: viewedLastMoveEval,
      cache: evalCacheRef.current,
      displayed: displayedEvalRef.current,
    });
  }, [
    appState,
    viewedFen,
    viewedEngineFen,
    matchingEngineLine,
    engineAnalysis,
    viewedLastMoveEval,
    evalCacheRef,
  ]);

  useEffect(() => {
    displayedEvalRef.current = stabilizedEval.nextDisplayed;
  }, [stabilizedEval.nextDisplayed]);

  return {
    engineEnabled,
    setEngineEnabled,
    engineAnalysis,
    setEngineAnalysis,
    latestAnalysisRef,
    evalCacheRef,
    stabilizedEval,
    resetDisplayedEval,
  };
}
