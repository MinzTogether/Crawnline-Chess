import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  APP_ICONS,
  filterAppIcons,
  getAppIconMeta,
  resolveAppIconId,
} from './appIconCatalog';

test('APP_ICONS contains all 6 chess pieces for both white alabaster and black obsidian sets', () => {
  assert.equal(APP_ICONS.length, 12);

  const expectedPieces = ['k', 'q', 'r', 'b', 'n', 'p'];
  const whiteIcons = filterAppIcons('white');
  const blackIcons = filterAppIcons('black');

  assert.equal(whiteIcons.length, 6);
  assert.equal(blackIcons.length, 6);
  assert.deepEqual(
    whiteIcons.map((i) => i.piece),
    expectedPieces
  );
  assert.deepEqual(
    blackIcons.map((i) => i.piece),
    expectedPieces
  );
});

test('every APP_ICONS entry maps to an existing non-empty image asset in public/', () => {
  const seenPaths = new Set<string>();
  for (const icon of APP_ICONS) {
    assert.ok(icon.imagePath.length > 0, `missing imagePath for ${icon.id}`);
    assert.ok(!seenPaths.has(icon.imagePath), `duplicate imagePath ${icon.imagePath}`);
    seenPaths.add(icon.imagePath);

    const diskPath = path.resolve(process.cwd(), 'public', icon.imagePath);
    assert.ok(fs.existsSync(diskPath), `missing public asset for ${icon.id}: ${diskPath}`);
    const stat = fs.statSync(diskPath);
    assert.ok(stat.size > 1024, `asset too small for ${icon.id}: ${stat.size} bytes`);
  }
});

test('resolveAppIconId preserves valid IDs and migrates legacy icon IDs safely', () => {
  assert.equal(resolveAppIconId('white-bishop'), 'white-bishop');
  assert.equal(resolveAppIconId('black-pawn'), 'black-pawn');
  assert.equal(resolveAppIconId('crown'), 'white-king');
  assert.equal(resolveAppIconId('knight'), 'white-knight');
  assert.equal(resolveAppIconId('rook'), 'white-rook');
  assert.equal(resolveAppIconId('queen'), 'white-queen');
  assert.equal(resolveAppIconId('unknown-legacy'), 'white-king');
  assert.equal(resolveAppIconId(null), 'white-king');
});

test('getAppIconMeta returns matching piece and tone metadata', () => {
  const bk = getAppIconMeta('black-knight');
  assert.equal(bk.piece, 'n');
  assert.equal(bk.tone, 'black');
  assert.equal(bk.imagePath, 'app-icons/black-knight.png');

  const wr = getAppIconMeta('white-rook');
  assert.equal(wr.piece, 'r');
  assert.equal(wr.tone, 'white');
  assert.equal(wr.imagePath, 'app-icons/white-rook.png');
});
