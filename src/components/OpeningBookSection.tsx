import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Compass,
  Lock,
  Search,
} from 'lucide-react';
import { BOARD_FILES, BOARD_RANKS, fenToBoardMap } from '../game/customPosition';
import {
  buildPlayerOpeningBookSummary,
  detectMatchedOpeningBookEntries,
  getBookContinuations,
  loadUnlockedOpeningBookMap,
  OPENING_FAMILIES,
  type OpeningFamilyId,
  type PersistedOpeningUnlock,
  type PlayerOpeningBookItem,
} from '../game/openingBook';
import type { Square } from 'chess.js';
import { useI18n } from '../i18n/LanguageContext';
import { BOARD_THEMES, type BoardThemeId } from '../types/chess';
import type { PieceStyleId, SavedMatch } from '../types/preferences';
import { ChessPiece } from './ChessPieces';

export type OpeningBookFilterTab = 'all' | 'unlocked' | 'locked';

interface OpeningBookSectionProps {
  savedMatches: SavedMatch[];
  activeUid?: string | null;
  persistedUnlocks?: Record<string, PersistedOpeningUnlock>;
  boardTheme?: BoardThemeId;
  pieceStyle?: PieceStyleId;
  onExploreOpening: (pgn: string, title: string) => void;
}

export const OpeningBookSection: React.FC<OpeningBookSectionProps> = ({
  savedMatches,
  activeUid = null,
  persistedUnlocks,
  boardTheme = 'tournament',
  pieceStyle = 'classic',
  onExploreOpening,
}) => {
  const { t } = useI18n();
  const [statusTab, setStatusTab] = useState<OpeningBookFilterTab>('all');
  const [familyFilter, setFamilyFilter] = useState<OpeningFamilyId | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const effectiveUnlocks = useMemo(
    () => persistedUnlocks ?? loadUnlockedOpeningBookMap(undefined, activeUid),
    [persistedUnlocks, activeUid]
  );

  const summary = useMemo(
    () => buildPlayerOpeningBookSummary(savedMatches, effectiveUnlocks),
    [savedMatches, effectiveUnlocks]
  );

  const [selectedId, setSelectedId] = useState<string>(() => {
    return summary.mostPlayed?.entry.id ?? summary.items[0]?.entry.id ?? '';
  });

  const selectedItem = useMemo<PlayerOpeningBookItem | null>(() => {
    const found = summary.items.find((item) => item.entry.id === selectedId);
    return found ?? summary.mostPlayed ?? summary.items[0] ?? null;
  }, [summary, selectedId]);

  const [stepPly, setStepPly] = useState<number | null>(null);

  const activePly = useMemo(() => {
    if (!selectedItem) return 0;
    if (stepPly === null) return selectedItem.entry.plyCount;
    return Math.max(0, Math.min(selectedItem.entry.plyCount, stepPly));
  }, [selectedItem, stepPly]);

  const handleSelectOpening = (item: PlayerOpeningBookItem) => {
    setSelectedId(item.entry.id);
    setStepPly(item.entry.plyCount);
  };

  const activeFen = useMemo(() => {
    if (!selectedItem) return '';
    return (
      selectedItem.entry.stepFens[activePly] ??
      selectedItem.entry.fen
    );
  }, [selectedItem, activePly]);

  const activeBoardMap = useMemo(() => fenToBoardMap(activeFen), [activeFen]);

  const viewedPrefixMoves = useMemo(() => {
    if (!selectedItem) return [];
    return selectedItem.entry.moves.slice(0, activePly);
  }, [selectedItem, activePly]);

  const continuations = useMemo(
    () => getBookContinuations(viewedPrefixMoves),
    [viewedPrefixMoves]
  );

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return summary.items.filter((item) => {
      if (statusTab === 'unlocked' && !item.unlocked) return false;
      if (statusTab === 'locked' && item.unlocked) return false;
      if (familyFilter !== 'all' && item.entry.family !== familyFilter) return false;
      if (!query) return true;
      return (
        item.entry.eco.toLowerCase().includes(query) ||
        item.entry.name.toLowerCase().includes(query) ||
        item.entry.pgn.toLowerCase().includes(query)
      );
    });
  }, [summary.items, statusTab, familyFilter, searchQuery]);

  const themePalette = BOARD_THEMES[boardTheme] ?? BOARD_THEMES.tournament;

  const getFamilyLabel = (family: OpeningFamilyId | 'all'): string => {
    switch (family) {
      case 'all':
        return t('openingBookFamilyAll');
      case 'e4_open':
        return t('openingBookFamilyE4Open');
      case 'sicilian':
        return t('openingBookFamilySicilian');
      case 'e4_semi':
        return t('openingBookFamilyE4Semi');
      case 'd4_closed':
        return t('openingBookFamilyD4Closed');
      case 'indian':
        return t('openingBookFamilyIndian');
      case 'flank':
        return t('openingBookFamilyFlank');
    }
  };

  const handleContinuationClick = (nextMoves: string[]) => {
    // Check if the continuation stays within the current selected opening
    if (selectedItem) {
      const curMoves = selectedItem.entry.moves;
      if (
        nextMoves.length <= curMoves.length &&
        nextMoves.every((m, idx) => curMoves[idx] === m)
      ) {
        setStepPly(nextMoves.length);
        return;
      }
    }
    // Otherwise jump to the deepest matching catalog entry for `nextMoves`
    const matched = detectMatchedOpeningBookEntries(nextMoves);
    if (matched.length > 0) {
      const target = matched[matched.length - 1];
      setSelectedId(target.id);
      setStepPly(target.plyCount);
    }
  };

  return (
    <section
      aria-label={t('openingBookTitle')}
      data-testid="profile-opening-book"
      className="bg-[var(--app-surface)] border border-[var(--app-border)] rounded-xl p-5 flex flex-col gap-5"
    >
      {/* Header & Progress Bar */}
      <div className="flex flex-col gap-3 pb-4 border-b border-[var(--app-border)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--app-accent)]/15 border border-[var(--app-accent)]/35 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5 text-[var(--app-accent)]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-[var(--app-text)] leading-tight">
                {t('openingBookTitle')}
              </h2>
              <p className="text-xs text-[var(--app-text-muted)] mt-0.5 leading-relaxed">
                {t('openingBookSubtitle')}
              </p>
            </div>
          </div>

          <div
            data-testid="opening-book-progress-summary"
            className="flex flex-col sm:items-end gap-1 shrink-0 font-mono tabular-nums"
          >
            <div className="text-xs sm:text-sm font-extrabold text-[var(--app-accent)]">
              {t('openingBookProgressLabel', {
                unlocked: summary.unlockedCount,
                total: summary.totalOpenings,
                pct: summary.completionPct,
              })}
            </div>
            {summary.mostPlayed && (
              <div className="text-[11px] text-[var(--app-text-muted)] font-sans truncate max-w-[260px]">
                {t('openingBookMostPlayedLabel')}:{' '}
                <span className="font-bold text-[var(--app-text)]">
                  {summary.mostPlayed.entry.eco} · {summary.mostPlayed.entry.name}
                </span>
              </div>
            )}
          </div>
        </div>

        <div
          role="progressbar"
          aria-valuenow={summary.unlockedCount}
          aria-valuemin={0}
          aria-valuemax={summary.totalOpenings}
          className="w-full h-2 rounded-full bg-[var(--app-surface-2)] overflow-hidden border border-[var(--app-border)]"
        >
          <div
            className="h-full bg-[var(--app-accent)] transition-all duration-300"
            style={{ width: `${Math.max(2, summary.completionPct)}%` }}
          />
        </div>
      </div>

      {/* Interactive Opening Inspector & Mini-Board */}
      {selectedItem && (
        <div
          data-testid="opening-book-inspector"
          className="rounded-xl bg-[var(--app-surface-2)] border border-[var(--app-border)] p-4 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
        >
          {/* Mini Chessboard Column */}
          <div className="lg:col-span-5 flex flex-col items-center gap-2.5">
            <div
              data-testid="opening-book-miniboard"
              className="w-full max-w-[272px] aspect-square grid grid-cols-8 rounded-lg overflow-hidden border border-[var(--app-border-strong)] shadow-sm select-none"
            >
              {BOARD_RANKS.map((rank, rIdx) =>
                BOARD_FILES.map((file, fIdx) => {
                  const square = `${file}${rank}` as Square;
                  const isLight = (rIdx + fIdx) % 2 === 0;
                  const piece = activeBoardMap[square];
                  return (
                    <div
                      key={square}
                      className="relative aspect-square flex items-center justify-center p-0.5"
                      style={{
                        backgroundColor: isLight ? themePalette.light : themePalette.dark,
                      }}
                    >
                      {piece && (
                        <div className="w-[86%] h-[86%]">
                          <ChessPiece
                            type={piece.type}
                            color={piece.color}
                            pieceStyle={pieceStyle}
                          />
                        </div>
                      )}
                      {fIdx === 0 && (
                        <span
                          className="absolute top-0.5 left-1 text-[8px] font-mono font-bold leading-none opacity-80"
                          style={{
                            color: isLight ? themePalette.coordLight : themePalette.coordDark,
                          }}
                        >
                          {rank}
                        </span>
                      )}
                      {rIdx === 7 && (
                        <span
                          className="absolute bottom-0.5 right-1 text-[8px] font-mono font-bold leading-none opacity-80"
                          style={{
                            color: isLight ? themePalette.coordLight : themePalette.coordDark,
                          }}
                        >
                          {file}
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Ply Stepper Controls */}
            <div className="w-full max-w-[272px] flex items-center justify-between gap-1.5 bg-[var(--app-surface)] border border-[var(--app-border)] rounded-lg px-2 py-1">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="First move"
                  disabled={activePly === 0}
                  onClick={() => setStepPly(0)}
                  className="p-1 rounded hover:bg-[var(--app-surface-hover)] text-[var(--app-text-muted)] hover:text-[var(--app-text)] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronsLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Previous move"
                  data-testid="opening-book-step-prev"
                  disabled={activePly === 0}
                  onClick={() => setStepPly(Math.max(0, activePly - 1))}
                  className="p-1 rounded hover:bg-[var(--app-surface-hover)] text-[var(--app-text-muted)] hover:text-[var(--app-text)] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
              </div>

              <span className="text-[11px] font-mono tabular-nums font-bold text-[var(--app-text-muted)]">
                {t('openingBookStepLabel', {
                  current: activePly,
                  total: selectedItem.entry.plyCount,
                })}
              </span>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Next move"
                  data-testid="opening-book-step-next"
                  disabled={activePly >= selectedItem.entry.plyCount}
                  onClick={() =>
                    setStepPly(Math.min(selectedItem.entry.plyCount, activePly + 1))
                  }
                  className="p-1 rounded hover:bg-[var(--app-surface-hover)] text-[var(--app-text-muted)] hover:text-[var(--app-text)] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Final opening position"
                  disabled={activePly >= selectedItem.entry.plyCount}
                  onClick={() => setStepPly(selectedItem.entry.plyCount)}
                  className="p-1 rounded hover:bg-[var(--app-surface-hover)] text-[var(--app-text-muted)] hover:text-[var(--app-text)] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronsRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Opening Details & Book Continuations Column */}
          <div className="lg:col-span-7 flex flex-col gap-3.5 min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                  <span className="font-extrabold text-[var(--app-accent)]">
                    {selectedItem.entry.eco}
                  </span>
                  <span aria-hidden="true" className="text-[var(--app-text-muted)]">
                    ·
                  </span>
                  <span className="font-sans text-[var(--app-text-muted)]">
                    {getFamilyLabel(selectedItem.entry.family)}
                  </span>
                  <span aria-hidden="true" className="text-[var(--app-text-muted)]">
                    ·
                  </span>
                  {selectedItem.unlocked ? (
                    <span
                      data-testid="opening-inspector-status-unlocked"
                      className="inline-flex items-center gap-1 font-sans font-bold text-[#81B64C]"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{t('openingBookStatusUnlocked')}</span>
                    </span>
                  ) : (
                    <span
                      data-testid="opening-inspector-status-locked"
                      className="inline-flex items-center gap-1 font-sans font-bold text-[var(--app-text-muted)]"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>{t('openingBookStatusLocked')}</span>
                    </span>
                  )}
                </div>

                <h3
                  data-testid="opening-inspector-title"
                  className="text-lg font-extrabold text-[var(--app-text)] mt-1 leading-snug"
                >
                  {selectedItem.entry.name}
                </h3>
              </div>

              <button
                type="button"
                data-testid="opening-book-explore-board-btn"
                onClick={() =>
                  onExploreOpening(
                    selectedItem.entry.pgn,
                    `${selectedItem.entry.eco} · ${selectedItem.entry.name}`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--app-accent)] hover:bg-[var(--app-accent-hover)] text-[var(--app-accent-fg)] text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap shrink-0 anim-interactive"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>{t('openingBookExploreAnalysisBtn')}</span>
              </button>
            </div>

            {/* Interactive Move Sequence Chips */}
            <div className="p-2.5 rounded-lg bg-[var(--app-surface)] border border-[var(--app-border)] flex flex-wrap items-center gap-1.5 font-mono text-xs">
              {selectedItem.entry.moves.map((san, idx) => {
                const ply = idx + 1;
                const moveNum = Math.floor(idx / 2) + 1;
                const isWhite = idx % 2 === 0;
                const isCurrent = activePly === ply;
                return (
                  <React.Fragment key={`${ply}-${san}`}>
                    {isWhite && (
                      <span className="text-[var(--app-text-subtle)] select-none">
                        {moveNum}.
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setStepPly(ply)}
                      className={`px-1.5 py-0.5 rounded font-bold transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-[var(--app-accent)] text-[var(--app-accent-fg)]'
                          : ply <= activePly
                            ? 'text-[var(--app-text)] hover:bg-[var(--app-surface-hover)]'
                            : 'text-[var(--app-text-muted)] hover:bg-[var(--app-surface-hover)]'
                      }`}
                    >
                      {san}
                    </button>
                  </React.Fragment>
                );
              })}
            </div>

            {/* Performance Stats or Unlock Hint */}
            {selectedItem.unlocked ? (
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-[var(--app-text-muted)]">
                <span className="font-sans font-bold text-[var(--app-text)]">
                  {t('openingBookTimesPlayed', { count: selectedItem.timesPlayed })}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <span className="text-[#81B64C] font-bold">{selectedItem.wins}W</span>
                  {' - '}
                  <span className="text-[var(--app-text-muted)] font-bold">
                    {selectedItem.draws}D
                  </span>
                  {' - '}
                  <span className="text-[#E05252] font-bold">{selectedItem.losses}L</span>
                </span>
                {selectedItem.winRatePct !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[var(--app-accent)] font-bold">
                      {selectedItem.winRatePct}% Win
                    </span>
                  </>
                )}
              </div>
            ) : (
              <div className="text-xs text-[var(--app-text-muted)] flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-[var(--app-text-subtle)] shrink-0" />
                <span>
                  {t('openingBookUnlockHowTo')}:{' '}
                  <strong className="font-mono text-[var(--app-text)]">
                    {selectedItem.entry.pgn}
                  </strong>
                </span>
              </div>
            )}

            {/* Chess.com-style Next Book Continuations */}
            <div className="flex flex-col gap-2 pt-2 border-t border-[var(--app-border)]">
              <div className="text-xs font-bold text-[var(--app-text-muted)]">
                {t('openingBookContinuationsHeading')}
              </div>
              {continuations.length === 0 ? (
                <div className="text-xs text-[var(--app-text-subtle)]">
                  {t('openingBookNoContinuations')}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {continuations.slice(0, 6).map((cont) => (
                    <button
                      key={cont.san}
                      type="button"
                      onClick={() => handleContinuationClick(cont.resultingMoves)}
                      className="px-3 py-2 rounded-lg bg-[var(--app-surface)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border)] hover:border-[var(--app-accent)] text-left flex items-center justify-between gap-2 transition-colors cursor-pointer anim-interactive"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-xs font-extrabold text-[var(--app-accent)] shrink-0">
                          {cont.moveNumber}
                          {cont.color === 'w' ? '.' : '...'} {cont.san}
                        </span>
                        <span className="text-xs text-[var(--app-text)] truncate">
                          {cont.primaryName}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-[var(--app-text-muted)] shrink-0">
                        {t('openingBookVariationsCount', { count: cont.variationCount })}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Filter Controls: Unlocked / Locked Tabs, Family Filter, Search Input */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Status Tabs */}
          <div
            role="tablist"
            aria-label="Opening Book status filter"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--app-surface-2)] border border-[var(--app-border)] self-start"
          >
            {(
              [
                {
                  id: 'all' as const,
                  testId: 'opening-book-tab-all',
                  label: t('openingBookAllTab'),
                  count: summary.totalOpenings,
                },
                {
                  id: 'unlocked' as const,
                  testId: 'opening-book-tab-unlocked',
                  label: t('openingBookUnlockedTab'),
                  count: summary.unlockedCount,
                },
                {
                  id: 'locked' as const,
                  testId: 'opening-book-tab-locked',
                  label: t('openingBookLockedTab'),
                  count: summary.lockedCount,
                },
              ]
            ).map((tab) => {
              const active = statusTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={tab.testId}
                  onClick={() => setStatusTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                    active
                      ? 'bg-[var(--app-surface)] text-[var(--app-text)] shadow-sm border border-[var(--app-border)]'
                      : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="font-mono tabular-nums text-[11px] text-[var(--app-accent)]">
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search Input */}
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-[var(--app-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              data-testid="opening-book-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('openingBookSearchPlaceholder')}
              aria-label={t('openingBookSearchPlaceholder')}
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[var(--app-surface-2)] border border-[var(--app-border-strong)] text-xs text-[var(--app-text)] placeholder:text-[var(--app-text-subtle)] focus:outline-none focus:border-[var(--app-accent)]"
            />
          </div>
        </div>

        {/* ECO Family Filter Row */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="opening-book-family-all"
            onClick={() => setFamilyFilter('all')}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              familyFilter === 'all'
                ? 'bg-[var(--app-accent-soft)] border-[var(--app-accent)] text-[var(--app-text)]'
                : 'bg-[var(--app-surface-2)] border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
            }`}
          >
            {getFamilyLabel('all')}
          </button>
          {OPENING_FAMILIES.map((fam) => {
            const active = familyFilter === fam;
            const counts = summary.familyCounts[fam];
            return (
              <button
                key={fam}
                type="button"
                data-testid={`opening-book-family-${fam}`}
                onClick={() => setFamilyFilter(fam)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  active
                    ? 'bg-[var(--app-accent-soft)] border-[var(--app-accent)] text-[var(--app-text)]'
                    : 'bg-[var(--app-surface-2)] border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                }`}
              >
                <span>{getFamilyLabel(fam)}</span>
                <span className="font-mono tabular-nums text-[10px] text-[var(--app-text-subtle)]">
                  {counts.unlocked}/{counts.total}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Opening Catalog Grid */}
      {filteredItems.length === 0 ? (
        <div
          data-testid="opening-book-empty"
          className="py-8 text-center text-xs text-[var(--app-text-muted)]"
        >
          {t('openingBookEmptyFilter')}
        </div>
      ) : (
        <div
          data-testid="opening-book-grid"
          className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[460px] overflow-y-auto pr-1"
        >
          {filteredItems.map((item) => {
            const isSelected = selectedItem?.entry.id === item.entry.id;
            return (
              <div
                key={item.entry.id}
                data-testid={`opening-book-card-${item.entry.id}`}
                data-unlocked={item.unlocked ? 'true' : 'false'}
                onClick={() => handleSelectOpening(item)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleSelectOpening(item);
                  }
                }}
                className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                  isSelected
                    ? 'bg-[var(--app-surface-hover)] border-[var(--app-accent)] shadow-sm'
                    : item.unlocked
                      ? 'bg-[var(--app-surface-2)] border-[var(--app-border-strong)] hover:border-[var(--app-accent)]'
                      : 'bg-[var(--app-surface-2)]/65 border-[var(--app-border)] hover:border-[var(--app-border-strong)] opacity-85 hover:opacity-100'
                }`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums">
                      <span
                        className={`font-extrabold ${
                          item.unlocked
                            ? 'text-[var(--app-accent)]'
                            : 'text-[var(--app-text-muted)]'
                        }`}
                      >
                        {item.entry.eco}
                      </span>
                      <span aria-hidden="true" className="text-[var(--app-text-subtle)]">
                        ·
                      </span>
                      <span className="font-sans text-[var(--app-text-muted)] truncate">
                        {getFamilyLabel(item.entry.family)}
                      </span>
                    </div>
                    <div className="text-sm font-extrabold text-[var(--app-text)] mt-0.5 leading-snug">
                      {item.entry.name}
                    </div>
                  </div>

                  <div className="shrink-0">
                    {item.unlocked ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#81B64C]">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span className="hidden sm:inline">
                          {t('openingBookStatusUnlocked')}
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--app-text-muted)]">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span className="hidden sm:inline">
                          {t('openingBookStatusLocked')}
                        </span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="text-xs font-mono text-[var(--app-text-muted)] truncate">
                  {item.entry.pgn}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--app-border)]/70 text-[11px]">
                  {item.unlocked ? (
                    <div className="flex items-center gap-2 font-mono tabular-nums text-[var(--app-text-muted)]">
                      <span className="font-sans font-semibold text-[var(--app-text)]">
                        {t('openingBookTimesPlayed', { count: item.timesPlayed })}
                      </span>
                      {(item.wins > 0 || item.draws > 0 || item.losses > 0) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            <span className="text-[#81B64C] font-bold">{item.wins}W</span>-
                            <span>{item.draws}D</span>-
                            <span className="text-[#E05252] font-bold">{item.losses}L</span>
                          </span>
                        </>
                      )}
                    </div>
                  ) : (
                    <span className="text-[var(--app-text-subtle)] truncate">
                      {t('openingBookUnlockHowTo')}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onExploreOpening(
                        item.entry.pgn,
                        `${item.entry.eco} · ${item.entry.name}`
                      );
                    }}
                    className="text-xs font-bold text-[var(--app-accent)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {t('openingBookExploreAnalysisBtn')} →
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
