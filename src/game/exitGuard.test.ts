import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldConfirmExitMatch } from './exitGuard';

test('shouldConfirmExitMatch returns true during active unfinished stockfish and local matches', () => {
  assert.equal(
    shouldConfirmExitMatch({ appState: 'playing', activeMode: 'stockfish', isGameOver: false }),
    true
  );
  assert.equal(
    shouldConfirmExitMatch({ appState: 'paused', activeMode: 'stockfish', isGameOver: false }),
    true
  );
  assert.equal(
    shouldConfirmExitMatch({ appState: 'playing', activeMode: 'local', isGameOver: false }),
    true
  );
  assert.equal(
    shouldConfirmExitMatch({ appState: 'paused', activeMode: 'local', isGameOver: false }),
    true
  );
});

test('shouldConfirmExitMatch returns false on title hub, finished matches, or analysis mode', () => {
  assert.equal(
    shouldConfirmExitMatch({ appState: 'title', activeMode: 'stockfish', isGameOver: false }),
    false
  );
  assert.equal(
    shouldConfirmExitMatch({ appState: 'gameover', activeMode: 'stockfish', isGameOver: true }),
    false
  );
  assert.equal(
    shouldConfirmExitMatch({ appState: 'playing', activeMode: 'stockfish', isGameOver: true }),
    false
  );
  assert.equal(
    shouldConfirmExitMatch({ appState: 'playing', activeMode: 'analysis', isGameOver: false }),
    false
  );
  assert.equal(
    shouldConfirmExitMatch({ appState: 'paused', activeMode: 'analysis', isGameOver: false }),
    false
  );
});
