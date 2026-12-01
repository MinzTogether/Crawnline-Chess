import test from 'node:test';
import assert from 'node:assert/strict';
import { getBoardCoordinateLabels } from './boardCoordinates';

test('getBoardCoordinateLabels returns standard rank and file order for white orientation when shown', () => {
  const labels = getBoardCoordinateLabels('w', true);
  assert.equal(labels.visible, true);
  assert.deepEqual(labels.ranks, ['8', '7', '6', '5', '4', '3', '2', '1']);
  assert.deepEqual(labels.files, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
});

test('getBoardCoordinateLabels flips rank and file order for black orientation when shown', () => {
  const labels = getBoardCoordinateLabels('b', true);
  assert.equal(labels.visible, true);
  assert.deepEqual(labels.ranks, ['1', '2', '3', '4', '5', '6', '7', '8']);
  assert.deepEqual(labels.files, ['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a']);
});

test('getBoardCoordinateLabels returns empty hidden labels when showCoordinates is false', () => {
  const whiteHidden = getBoardCoordinateLabels('w', false);
  assert.equal(whiteHidden.visible, false);
  assert.deepEqual(whiteHidden.ranks, []);
  assert.deepEqual(whiteHidden.files, []);

  const blackHidden = getBoardCoordinateLabels('b', false);
  assert.equal(blackHidden.visible, false);
  assert.deepEqual(blackHidden.ranks, []);
  assert.deepEqual(blackHidden.files, []);
});
