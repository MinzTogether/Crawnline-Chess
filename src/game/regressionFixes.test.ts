import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Chess, type Square } from 'chess.js';
import {
  resolveLowTimeTickTransition,
  type LowTimeTickState,
} from './clock';
import { getUserMatchAccuracy } from './matchSummary';
import {
  applyRuleMove,
  hasThreefoldRepetitionInHistory,
  isLightSquare,
  isTacticalPieceSacrifice,
} from './chessLogic';
import {
  applyChess960Move,
  createChess960Position,
  toShredderFen,
} from './chess960';
import {
  detectOpening,
  ECO_OPENINGS,
  MAX_OPENING_PLIES,
} from './openings';
import { calculateSideAccuracies } from '../engine/uciParser';
import { APP_CREDITS, isSafeExternalHttpUrl } from '../config/credits';
import { APP_ICONS } from '../utils/appIconCatalog';
import {
  DEFAULT_PREFERENCES,
  DEFAULT_PROFILE,
  loadPreferences,
  loadProfile,
  loadSavedMatches,
  MATCHES_STORAGE_KEY,
  PREFERENCES_STORAGE_KEY,
  PROFILE_STORAGE_KEY,
  saveMatches,
  savePreferences,
  saveProfile,
  type SavedMatch,
  type StorageLike,
} from '../types/preferences';
import type { MoveRecord } from '../types/chess';

function readSource(relativePath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relativePath), 'utf8');
}

function createMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
}

function buildMoveRecord(
  ply: number,
  res: NonNullable<ReturnType<typeof applyRuleMove>>
): MoveRecord {
  return {
    ply,
    moveNumber: res.moveNumber,
    color: res.color,
    san: res.san,
    uci: res.uci,
    from: res.from,
    to: res.to,
    piece: res.piece,
    captured: res.captured,
    promotion: res.promotion,
    fenBefore: res.fenBefore,
    fenAfter: res.fenAfter,
  };
}

describe('Regression suite: fixed bugs, optimizations, and dead-code cleanup', () => {
  test('low-time warning ticks once per whole second and resets when recovering above 10s', () => {
    let state: LowTimeTickState | null = null;

    const at10 = resolveLowTimeTickTransition(state, 'w', 10, false);
    assert.equal(at10.shouldPlay, true);
    assert.deepEqual(at10.nextLastTick, { color: 'w', sec: 10 });
    state = at10.nextLastTick;

    const at9Point9 = resolveLowTimeTickTransition(state, 'w', 9.9, false);
    assert.equal(at9Point9.shouldPlay, false);
    state = at9Point9.nextLastTick;

    const at9Point1 = resolveLowTimeTickTransition(state, 'w', 9.1, false);
    assert.equal(at9Point1.shouldPlay, false);
    state = at9Point1.nextLastTick;

    const at9Point0 = resolveLowTimeTickTransition(state, 'w', 9.0, false);
    assert.equal(at9Point0.shouldPlay, true);
    assert.deepEqual(at9Point0.nextLastTick, { color: 'w', sec: 9 });
    state = at9Point0.nextLastTick;

    const recovered = resolveLowTimeTickTransition(state, 'w', 12, false);
    assert.equal(recovered.shouldPlay, false);
    assert.equal(recovered.nextLastTick, null);
    state = recovered.nextLastTick;

    const reEntered10 = resolveLowTimeTickTransition(state, 'w', 10, false);
    assert.equal(reEntered10.shouldPlay, true);
    assert.deepEqual(reEntered10.nextLastTick, { color: 'w', sec: 10 });
    state = reEntered10.nextLastTick;

    const blackTurnAt10 = resolveLowTimeTickTransition(state, 'b', 10, false);
    assert.equal(blackTurnAt10.shouldPlay, true);
    assert.deepEqual(blackTurnAt10.nextLastTick, { color: 'b', sec: 10 });
    state = blackTurnAt10.nextLastTick;

    const expired = resolveLowTimeTickTransition(state, 'b', 0, true);
    assert.equal(expired.shouldPlay, false);

    const blackAbove10DoesNotClearWhileOtherColor = resolveLowTimeTickTransition(
      { color: 'w', sec: 8 },
      'b',
      45,
      false
    );
    assert.equal(blackAbove10DoesNotClearWhileOtherColor.shouldPlay, false);
    assert.deepEqual(blackAbove10DoesNotClearWhileOtherColor.nextLastTick, { color: 'w', sec: 8 });
  });

  test('getUserMatchAccuracy selects the player own accuracy for White, Black, Both, and invalid values', () => {
    assert.equal(
      getUserMatchAccuracy({ userSide: 'b', whiteAccuracy: 91.4, blackAccuracy: 78.2 }),
      78.2
    );
    assert.equal(
      getUserMatchAccuracy({ userSide: 'w', whiteAccuracy: 91.4, blackAccuracy: 78.2 }),
      91.4
    );
    assert.equal(
      getUserMatchAccuracy({ userSide: 'both', whiteAccuracy: 88.5, blackAccuracy: 74.1 }),
      88.5
    );
    assert.equal(
      getUserMatchAccuracy({ userSide: 'b', whiteAccuracy: 91.4, blackAccuracy: null }),
      null
    );
    assert.equal(
      getUserMatchAccuracy({ userSide: 'b', whiteAccuracy: 91.4, blackAccuracy: Number.NaN }),
      null
    );
    assert.equal(
      getUserMatchAccuracy({ userSide: 'w', whiteAccuracy: Number.POSITIVE_INFINITY, blackAccuracy: 80 }),
      null
    );
  });

  test('calculateSideAccuracies computes White and Black averages accurately in a single pass', () => {
    const empty = calculateSideAccuracies([]);
    assert.deepEqual(empty, { whiteAccuracy: null, blackAccuracy: null });

    const mixed = calculateSideAccuracies([
      { color: 'w', accuracy: 95 },
      { color: 'b', accuracy: 80 },
      { color: 'w', accuracy: 85 },
      { color: 'b' },
      { color: 'w', accuracy: 120 },
      { color: 'b', accuracy: -10 },
      { color: 'b', accuracy: Number.NaN },
    ]);
    assert.equal(mixed.whiteAccuracy, 93.3);
    assert.equal(mixed.blackAccuracy, 40);
  });

  test('hasThreefoldRepetitionInHistory and applyRuleMove detect threefold repetition via extraFen without history cloning', () => {
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const sequence: Array<[Square, Square]> = [
      ['g1', 'f3'],
      ['g8', 'f6'],
      ['f3', 'g1'],
      ['f6', 'g8'],
      ['g1', 'f3'],
      ['g8', 'f6'],
      ['f3', 'g1'],
    ];

    const moves: MoveRecord[] = [];
    for (const [from, to] of sequence) {
      const applied = applyRuleMove({ initialFen: startFen, moves, from, to, allowCastling: true });
      assert.ok(applied);
      assert.equal(applied.isDraw, false);
      moves.push(buildMoveRecord(moves.length + 1, applied));
    }

    assert.equal(hasThreefoldRepetitionInHistory(startFen, moves), false);

    const repeatingMove = applyRuleMove({
      initialFen: startFen,
      moves,
      from: 'f6',
      to: 'g8',
      allowCastling: true,
    });
    assert.ok(repeatingMove);
    assert.equal(repeatingMove.isDraw, true);
    assert.equal(hasThreefoldRepetitionInHistory(startFen, moves, repeatingMove.fenAfter), true);

    const pos960 = createChess960Position(518);
    const initShredder = toShredderFen(pos960.fen, pos960.castlingRights);
    let curFen = pos960.fen;
    let curRights = pos960.castlingRights;
    const moves960: MoveRecord[] = [];
    for (const [from, to] of sequence) {
      const m = applyChess960Move(curFen, curRights, from, to);
      assert.ok(m);
      moves960.push({
        ply: moves960.length + 1,
        moveNumber: Math.floor(moves960.length / 2) + 1,
        color: m.color,
        san: m.san,
        uci: m.uci,
        from: m.from,
        to: m.to,
        piece: m.piece,
        captured: m.captured,
        promotion: m.promotion,
        fenBefore: curFen,
        fenAfter: m.fenAfter,
        engineFenAfter: m.shredderFenAfter,
        castlingRights960: m.castlingRightsAfter,
      });
      curFen = m.fenAfter;
      curRights = m.castlingRightsAfter;
    }
    const final960 = applyChess960Move(curFen, curRights, 'f6', 'g8');
    assert.ok(final960);
    assert.equal(hasThreefoldRepetitionInHistory(initShredder, moves960), false);
    assert.equal(hasThreefoldRepetitionInHistory(initShredder, moves960, final960.shredderFenAfter), true);
  });

  test('isTacticalPieceSacrifice fast-path handles genuine sacrifices, pinned attackers, unattacked squares, and equal trades', () => {
    const sacApplied = applyRuleMove({
      initialFen: '4k3/8/3p4/8/8/8/8/4R2K w - - 0 1',
      moves: [],
      from: 'e1',
      to: 'e5',
      allowCastling: true,
    });
    assert.ok(sacApplied);
    assert.equal(isTacticalPieceSacrifice(buildMoveRecord(1, sacApplied)), true);

    const pinnedApplied = applyRuleMove({
      initialFen: '4k3/4r3/8/8/8/1Q6/4R3/6K1 w - - 0 1',
      moves: [],
      from: 'b3',
      to: 'b7',
      allowCastling: true,
    });
    assert.ok(pinnedApplied);
    assert.equal(isTacticalPieceSacrifice(buildMoveRecord(1, pinnedApplied)), false);

    const unattackedApplied = applyRuleMove({
      initialFen: '4k3/4r3/8/8/8/8/4R3/4Q1K1 w - - 0 1',
      moves: [],
      from: 'e1',
      to: 'c3',
      allowCastling: true,
    });
    assert.ok(unattackedApplied);
    assert.equal(isTacticalPieceSacrifice(buildMoveRecord(1, unattackedApplied)), false);

    const equalTradeApplied = applyRuleMove({
      initialFen: '4k3/3p4/4r3/8/8/8/8/4R2K w - - 0 1',
      moves: [],
      from: 'e1',
      to: 'e6',
      allowCastling: true,
    });
    assert.ok(equalTradeApplied);
    assert.equal(isTacticalPieceSacrifice(buildMoveRecord(1, equalTradeApplied)), false);

    const pawnMoveApplied = applyRuleMove({
      initialFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      moves: [],
      from: 'e2',
      to: 'e4',
      allowCastling: true,
    });
    assert.ok(pawnMoveApplied);
    assert.equal(isTacticalPieceSacrifice(buildMoveRecord(1, pawnMoveApplied)), false);
  });

  test('detectOpening pruning and MAX_OPENING_PLIES cap match full-length game history identically', () => {
    const expectedMax = Math.max(...ECO_OPENINGS.map((o) => o.moves.length));
    assert.equal(MAX_OPENING_PLIES, expectedMax);

    for (const opening of ECO_OPENINGS) {
      const longGame = [
        ...opening.moves,
        'a3',
        'h6',
        'h3',
        'a5',
        'Kh2',
        'Kh7',
        'Rg1',
        'Rg8',
      ];
      const fullResult = detectOpening(longGame);
      const slicedResult = detectOpening(longGame.slice(0, MAX_OPENING_PLIES));
      assert.deepEqual(slicedResult, fullResult);
      assert.ok(slicedResult);
      assert.ok(slicedResult.moves.length >= opening.moves.length);
    }

    assert.equal(detectOpening([]), null);
    assert.equal(detectOpening(['h4', 'a5']), null);
  });

  test('isLightSquare matches FIDE and chess.js square colors across all 64 squares', () => {
    const chess = new Chess();
    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
    const ranks = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;

    for (const file of files) {
      for (const rank of ranks) {
        const sq = `${file}${rank}` as Square;
        const expected = chess.squareColor(sq) === 'light';
        assert.equal(isLightSquare(file, rank), expected, `Square color mismatch at ${sq}`);
      }
    }

    assert.equal(isLightSquare('a', '1'), false);
    assert.equal(isLightSquare('h', '1'), true);
    assert.equal(isLightSquare('a', '8'), true);
    assert.equal(isLightSquare('h', '8'), false);
    assert.equal(isLightSquare('d', '1'), true);
    assert.equal(isLightSquare('d', '8'), false);
  });

  test('preferences, profile, and matches storage round-trip directly under exported storage keys', () => {
    const storage = createMemoryStorage();
    const prefsResult = savePreferences(
      { ...DEFAULT_PREFERENCES, showCoordinates: false, language: 'vi' },
      storage
    );
    assert.equal(prefsResult.ok, true);
    assert.equal(storage.store.has(PREFERENCES_STORAGE_KEY), true);
    assert.equal(loadPreferences(storage).showCoordinates, false);
    assert.equal(loadPreferences(storage).language, 'vi');

    const profileResult = saveProfile(
      { ...DEFAULT_PROFILE, displayName: 'Regression Tester' },
      storage
    );
    assert.equal(profileResult.ok, true);
    assert.equal(storage.store.has(PROFILE_STORAGE_KEY), true);
    assert.equal(loadProfile(storage).displayName, 'Regression Tester');

    const sampleMatch: SavedMatch = {
      id: 'reg-match-1',
      date: 'Dec 1',
      whiteName: 'Stockfish',
      blackName: 'Regression Tester',
      result: '0-1',
      reason: 'Checkmate',
      openingName: 'B90 · Sicilian Defense: Najdorf Variation',
      movesCount: 24,
      pgn: '1. e4 c5',
      whiteAccuracy: 71.5,
      blackAccuracy: 94.2,
      whiteGameElo: 1450,
      blackGameElo: 1920,
      userSide: 'b',
    };
    const matchResult = saveMatches([sampleMatch], storage);
    assert.equal(matchResult.ok, true);
    assert.equal(storage.store.has(MATCHES_STORAGE_KEY), true);
    const loadedMatches = loadSavedMatches(storage);
    assert.equal(loadedMatches.length, 1);
    assert.equal(getUserMatchAccuracy(loadedMatches[0]), 94.2);
  });

  test('SettingsSection uses Pastel Sketch and unified Frosted Marble icon sets, sequential stagger indices, hoisted catalogs, 4 logical category groups, and single non-duplicated credits footer on root', () => {
    assert.equal(APP_ICONS.length, 18);
    const src = readSource('src/components/SettingsSection.tsx');
    const staggerMatches = [...src.matchAll(/'--stagger':\s*(\d+)/g)].map((m) => Number(m[1]));
    assert.equal(staggerMatches.length, 8);
    assert.deepEqual(staggerMatches, [0, 1, 2, 3, 4, 5, 6, 7]);
    assert.ok(src.includes('const CHESSCOM_THEMES ='));
    assert.ok(src.includes('const BOARD_CATEGORY_COUNTS:'));
    assert.ok(src.includes('data-testid="icon-set-pastel"'));
    assert.ok(src.includes('data-testid="icon-set-unified"'));
    assert.equal(src.includes('data-testid="icon-set-white"'), false);
    assert.equal(src.includes('data-testid="icon-set-black"'), false);
    assert.equal(src.includes('iconToneFilter'), false);
    assert.ok(src.includes("from '../config/credits'"));
    assert.ok(src.includes('data-testid="settings-credits-footer"'));
    assert.equal(
      src.match(/<SettingsCreditsFooter\s*\/>/g)?.length,
      1,
      'SettingsCreditsFooter must only be rendered once on the Settings root view, not duplicated across sub-pages'
    );
    assert.ok(src.includes('data-testid="settings-group-appearance"'));
    assert.ok(src.includes('data-testid="settings-group-board"'));
    assert.ok(src.includes('data-testid="settings-group-experience"'));
    assert.ok(src.includes('data-testid="settings-group-system"'));
    assert.ok(src.includes('data-testid="settings-subpage-nav"'));
    assert.ok(src.includes('mt-auto w-full border-t'));
    assert.equal(src.includes('sticky bottom-14'), false);
    assert.equal(src.includes("t('creditsHeading')"), false);
    assert.ok(src.includes('href={link.url}'));
    assert.equal(src.match(/link\.url/g)?.length, 1);
    assert.ok(src.includes("t('creditsOpenButton')"));
    assert.ok(src.includes('grid-cols-[minmax(0,1fr)_auto]'));
    assert.equal(src.includes('max-w-[260px]'), false);
    assert.ok(src.includes('settings-credits-inner'));
    assert.ok(src.includes('settings-root-shell'));
  });

  test('APP_CREDITS exposes developer and verified Discord URLs from dedicated credits module', () => {
    assert.equal(APP_CREDITS.developer, 'Minzy');
    assert.equal(APP_CREDITS.discordProfileUrl, 'https://discord.com/users/1159365031629176863');
    assert.equal(APP_CREDITS.discordServerUrl, 'https://discord.gg/vsVQQUH4s');
    assert.equal(APP_CREDITS.links.length, 2);
    for (const link of APP_CREDITS.links) {
      assert.equal(isSafeExternalHttpUrl(link.url), true);
    }
    assert.equal(isSafeExternalHttpUrl('javascript:alert(1)'), false);
  });

  test('hooks, components, and engine retain all leak, memoization, and dead-code fixes', () => {
    const prefsHook = readSource('src/hooks/usePreferencesController.ts');
    assert.equal(prefsHook.includes('mutedRef'), false);
    assert.ok(
      prefsHook.includes('useEffect(() => () => { void flushPendingPreferencesSave(); }, [flushPendingPreferencesSave])')
    );
    assert.ok(prefsHook.includes('await flushPendingPreferencesSave();'));

    const clockHook = readSource('src/hooks/useMatchClock.ts');
    assert.equal(clockHook.includes('setIncrementSec'), false);
    assert.ok(clockHook.includes('resolveLowTimeTickTransition('));
    const takebackIdx = clockHook.indexOf('const resumeClockAfterTakeback');
    assert.ok(takebackIdx !== -1);
    assert.ok(clockHook.slice(takebackIdx, takebackIdx + 200).includes('lastLowTimeTickRef.current = null'));

    const botHook = readSource('src/hooks/useBotTurnController.ts');
    assert.equal(botHook.includes('clearBotError'), false);

    const exitHook = readSource('src/hooks/useMatchExitGuard.ts');
    const exitReturnIdx = exitHook.lastIndexOf('return {');
    assert.equal(exitHook.slice(exitReturnIdx).includes('isExitGuardActive'), false);

    const realtimeHook = readSource('src/hooks/useRealtimeAnalysis.ts');
    const realtimeReturnIdx = realtimeHook.lastIndexOf('return {');
    assert.equal(realtimeHook.slice(realtimeReturnIdx).includes('evalCacheRef'), false);

    const stockfishSrc = readSource('src/engine/stockfishService.ts');
    const stopIdx = stockfishSrc.indexOf('  stop() {');
    const terminateIdx = stockfishSrc.indexOf('  terminate() {', stopIdx);
    assert.ok(stopIdx !== -1 && terminateIdx > stopIdx);
    assert.equal(stockfishSrc.slice(stopIdx, terminateIdx).includes("else if (this.phase === 'syncing')"), false);

    const chessBoardSrc = readSource('src/components/ChessBoard.tsx');
    assert.ok(chessBoardSrc.includes('isLightSquare(file, rank)'));

    const prefsTypeSrc = readSource('src/types/preferences.ts');
    assert.equal(prefsTypeSrc.includes('const PREFS_KEY'), false);
    assert.equal(prefsTypeSrc.includes('const PROFILE_KEY'), false);
    assert.equal(prefsTypeSrc.includes('const MATCHES_KEY'), false);

    const moveBadgeSrc = readSource('src/components/MoveBadge.tsx');
    assert.ok(moveBadgeSrc.includes('React.memo('));

    const appIconsSrc = readSource('src/components/AppIcons.tsx');
    assert.ok(appIconsSrc.includes('export const AppLogoIcon: React.FC<AppLogoIconProps> = React.memo('));

    const appSrc = readSource('src/App.tsx');
    assert.equal(appSrc.includes('muted: preferences.muted'), false);
    const boardOutcomeIdx = appSrc.indexOf('const boardOutcome = useMemo');
    const earlyTitleReturnIdx = appSrc.lastIndexOf("if (appState === 'title')");
    assert.ok(boardOutcomeIdx !== -1 && earlyTitleReturnIdx !== -1);
    assert.ok(boardOutcomeIdx < earlyTitleReturnIdx);
  });

  test('Brilliant move evaluation icon is always shown in MatchRatingPanel and renders crisp badge glyph', () => {
    const moveBadgeSrc = readSource('src/components/MoveBadge.tsx');
    assert.ok(moveBadgeSrc.includes("case 'brilliant':"));
    assert.ok(moveBadgeSrc.includes('data-testid={`move-badge-${classification}`}'));
    assert.ok(moveBadgeSrc.includes('#1BADA6'));

    const matchRatingSrc = readSource('src/components/MatchRatingPanel.tsx');
    assert.ok(matchRatingSrc.includes("'brilliant'"));
    assert.equal(matchRatingSrc.includes("key === 'brilliant' || key === 'great'"), false);
    assert.ok(matchRatingSrc.includes('data-testid={`move-quality-row-${key}`}'));

    const chess = new Chess('4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16');
    const fenBefore = chess.fen();
    const played = chess.move('Qb8+');
    assert.ok(played);
    const sacrificeRecord: MoveRecord = {
      ply: 31,
      moveNumber: 16,
      color: 'w',
      san: played.san,
      uci: `${played.from}${played.to}`,
      from: played.from,
      to: played.to,
      piece: played.piece,
      fenBefore,
      fenAfter: chess.fen(),
    };
    assert.equal(isTacticalPieceSacrifice(sacrificeRecord), true);
  });

  test('RightPanel hides analysis tabs, advantage graph, and move history during live matches and shows them only in analysis mode', () => {
    const rightPanelSrc = readSource('src/components/RightPanel.tsx');
    assert.ok(rightPanelSrc.includes("const isAnalysisMode = mode === 'analysis';"));
    assert.ok(rightPanelSrc.includes('data-panel-mode={isAnalysisMode ? \'analysis\' : \'match\'}'));
    assert.ok(rightPanelSrc.includes('data-testid="match-controls-compact"'));

    const compactIdx = rightPanelSrc.indexOf('data-testid="match-controls-compact"');
    const tablistIdx = rightPanelSrc.indexOf('role="tablist"');
    const evalGraphIdx = rightPanelSrc.indexOf('<EvalGraph');
    const moveHistoryIdx = rightPanelSrc.indexOf('data-testid="move-history"');
    assert.ok(compactIdx !== -1 && tablistIdx > compactIdx);
    assert.ok(evalGraphIdx > tablistIdx);
    assert.ok(moveHistoryIdx > tablistIdx);

    const appSrc = readSource('src/App.tsx');
    assert.ok(appSrc.includes("onJumpToMoveList={activeMode === 'analysis' ? handleJumpToMoveList : undefined}"));
    assert.ok(appSrc.includes('onRunGameReview={handleRunOrEnterGameReview}'));
  });

  test('MainHub renders app icon and name at top of aside and pins user avatar and name at bottom of aside without top header bar', () => {
    const mainHubSrc = readSource('src/components/MainHub.tsx');
    assert.equal(mainHubSrc.includes('data-testid="hub-topbar"'), false);

    const asideIdx = mainHubSrc.indexOf('data-testid="hub-aside"');
    const brandIdx = mainHubSrc.indexOf('data-testid="aside-brand-btn"');
    const navIdx = mainHubSrc.indexOf('aria-label="Primary sections"');
    const userIdx = mainHubSrc.indexOf('data-testid="aside-user-btn"');
    const mainIdx = mainHubSrc.indexOf('<main className="hub-main');

    assert.ok(asideIdx !== -1);
    assert.ok(brandIdx > asideIdx);
    assert.ok(navIdx > brandIdx);
    assert.ok(userIdx > navIdx);
    assert.ok(mainIdx > userIdx);
    assert.ok(mainHubSrc.includes('fixed top-0 left-0 bottom-0 h-[100dvh] z-30 overflow-hidden overscroll-none'));
    assert.ok(mainHubSrc.includes('md:ml-[208px] lg:ml-[244px]'));

    const indexCss = readSource('src/index.css');
    assert.equal(indexCss.includes('overflow-y: auto;'), false);
    assert.ok(indexCss.includes('overflow: hidden !important;'));
  });
});



