import {
  useCallback,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import type { MatchVariant, MoveRecord } from '../types/chess';
import type { SavedMatch } from '../types/preferences';
import type { StockfishAnalyzer } from '../engine/stockfishService';
import { buildMatchRatingReport } from '../engine/matchRating';
import {
  positionKeyFromFen,
  writeCachedEval,
  type CachedEvalEntry,
} from '../engine/evalStabilizer';
import { executeMatchReviewPass } from '../game/matchReview';
import { toShredderFen, type Chess960CastlingRights } from '../game/chess960';
import type { RightPanelTab } from '../components/RightPanel';

export interface UseMatchReviewControllerParams {
  analyzerRef: MutableRefObject<StockfishAnalyzer | null>;
  ensureAnalyzer: () => StockfishAnalyzer;
  evalCacheRef: MutableRefObject<Map<string, CachedEvalEntry>>;
  activeVariant: MatchVariant;
  initialChess960Rights: Chess960CastlingRights | null;
  initialFen: string;
  moves: MoveRecord[];
  activeMatchId: string | null;
  setMoves: Dispatch<SetStateAction<MoveRecord[]>>;
  setSavedMatches: Dispatch<SetStateAction<SavedMatch[]>>;
  setRightTab: Dispatch<SetStateAction<RightPanelTab>>;
}

export function useMatchReviewController({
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
}: UseMatchReviewControllerParams) {
  const [isReviewing, setIsReviewing] = useState(false);
  const [reviewProgress, setReviewProgress] = useState(0);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const reviewRunIdRef = useRef(0);
  const isReviewingRef = useRef(false);

  const cancelOngoingReview = useCallback(() => {
    reviewRunIdRef.current += 1;
    isReviewingRef.current = false;
    analyzerRef.current?.stop();
    setIsReviewing(false);
    setReviewProgress(0);
    setReviewError(null);
  }, [analyzerRef]);

  const invalidateReviewOnUnmount = useCallback(() => {
    reviewRunIdRef.current += 1;
    isReviewingRef.current = false;
  }, []);

  const runMatchRatingPass = useCallback(
    async (
      targetInitialFen: string,
      targetMoves: MoveRecord[],
      matchIdToUpdate?: string | null,
      targetVariant: MatchVariant = activeVariant,
      targetInitialRights: Chess960CastlingRights | null = initialChess960Rights
    ) => {
      if (targetMoves.length === 0) return;
      reviewRunIdRef.current += 1;
      const runId = reviewRunIdRef.current;
      isReviewingRef.current = true;

      setIsReviewing(true);
      setReviewProgress(0);
      setReviewError(null);
      setRightTab('rating');

      const targetIsStandard = targetVariant === 'standard';
      const targetIsChess960 = targetVariant === 'chess960';
      const targetInitialEngineFen =
        targetIsChess960 && targetInitialRights
          ? toShredderFen(targetInitialFen, targetInitialRights)
          : targetInitialFen;

      const analyzer = ensureAnalyzer();
      analyzer.stop();

      try {
        const result = await executeMatchReviewPass({
          initialFen: targetInitialFen,
          initialEngineFen: targetInitialEngineFen,
          initialChess960Rights: targetIsChess960 ? targetInitialRights : null,
          moves: targetMoves,
          isStandardVariant: targetIsStandard,
          depth: 10,
          evaluatePosition: (fen, depth, engineFen) =>
            analyzer.evaluateOnce(fen, depth, {
              chess960: targetIsChess960,
              engineFen: engineFen ?? fen,
            }),
          isCancelled: () => reviewRunIdRef.current !== runId,
          onMoveReviewed: ({ reviewedMoves, progressPct, engineFen, score, depth }) => {
            if (reviewRunIdRef.current !== runId) return;
            writeCachedEval(evalCacheRef.current, positionKeyFromFen(engineFen), { score, depth });
            setReviewProgress(progressPct);
            setMoves(reviewedMoves);
          },
        });

        if (reviewRunIdRef.current !== runId) return;

        if (result.error) {
          setReviewError(result.error);
          setReviewProgress(0);
          return;
        }

        if (result.completed && matchIdToUpdate) {
          const reviewedAtMs = Date.now();
          setSavedMatches((prev) =>
            prev.map((item) => {
              if (item.id !== matchIdToUpdate) return item;
              const report = buildMatchRatingReport(result.reviewedMoves, { result: item.result });
              const prevUpdatedAtMs =
                typeof item.updatedAtMs === 'number' &&
                Number.isFinite(item.updatedAtMs) &&
                item.updatedAtMs > 0
                  ? Math.round(item.updatedAtMs)
                  : 0;
              const prevRevision =
                typeof item.revision === 'number' &&
                Number.isFinite(item.revision) &&
                item.revision >= 1
                  ? Math.round(item.revision)
                  : 1;
              return {
                ...item,
                whiteAccuracy: report.white.accuracy,
                blackAccuracy: report.black.accuracy,
                whiteGameElo: report.white.estimatedElo,
                blackGameElo: report.black.estimatedElo,
                updatedAtMs: Math.max(reviewedAtMs, prevUpdatedAtMs + 1),
                revision: prevRevision + 1,
              };
            })
          );
        }
      } catch (err) {
        if (reviewRunIdRef.current === runId) {
          setReviewError(err instanceof Error ? err.message : 'Stockfish engine error');
          setReviewProgress(0);
        }
      } finally {
        if (reviewRunIdRef.current === runId) {
          isReviewingRef.current = false;
          setIsReviewing(false);
        }
      }
    },
    [
      ensureAnalyzer,
      activeVariant,
      initialChess960Rights,
      evalCacheRef,
      setMoves,
      setSavedMatches,
      setRightTab,
    ]
  );

  const handleRunGameReview = useCallback(() => {
    if (moves.length === 0 || isReviewing || isReviewingRef.current) return;
    void runMatchRatingPass(initialFen, moves, activeMatchId, activeVariant, initialChess960Rights);
  }, [
    moves,
    isReviewing,
    runMatchRatingPass,
    initialFen,
    activeMatchId,
    activeVariant,
    initialChess960Rights,
  ]);

  return {
    isReviewing,
    reviewProgress,
    reviewError,
    isReviewingRef,
    cancelOngoingReview,
    invalidateReviewOnUnmount,
    runMatchRatingPass,
    handleRunGameReview,
  };
}
