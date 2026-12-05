import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  APP_ICONS,
  filterAppIcons,
  filterAppIconsByCollection,
  getAppIconMeta,
  resolveAppIconId,
} from './appIconCatalog';

test('APP_ICONS contains all 6 chess pieces across Frosted Marble (12) and Pastel Sketch (6) sets', () => {
  assert.equal(APP_ICONS.length, 18);

  const expectedPieces = ['k', 'q', 'r', 'b', 'n', 'p'];
  const whiteIcons = filterAppIcons('white');
  const blackIcons = filterAppIcons('black');
  const pastelIcons = filterAppIcons('pastel');

  assert.equal(whiteIcons.length, 6);
  assert.equal(blackIcons.length, 6);
  assert.equal(pastelIcons.length, 6);
  assert.equal(filterAppIconsByCollection('marble').length, 12);
  assert.equal(filterAppIconsByCollection('pastel').length, 6);
  assert.deepEqual(
    whiteIcons.map((i) => i.piece),
    expectedPieces
  );
  assert.deepEqual(
    blackIcons.map((i) => i.piece),
    expectedPieces
  );
  assert.deepEqual(
    pastelIcons.map((i) => i.piece),
    expectedPieces
  );
});

test('every APP_ICONS entry maps to an existing valid PNG image asset in public/', () => {
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const seenPaths = new Set<string>();
  for (const icon of APP_ICONS) {
    assert.ok(icon.imagePath.length > 0, `missing imagePath for ${icon.id}`);
    assert.ok(!seenPaths.has(icon.imagePath), `duplicate imagePath ${icon.imagePath}`);
    seenPaths.add(icon.imagePath);

    const diskPath = path.resolve(process.cwd(), 'public', icon.imagePath);
    assert.ok(fs.existsSync(diskPath), `missing public asset for ${icon.id}: ${diskPath}`);
    const stat = fs.statSync(diskPath);
    assert.ok(stat.size > 1024, `asset too small for ${icon.id}: ${stat.size} bytes`);
    const header = Buffer.alloc(8);
    const fd = fs.openSync(diskPath, 'r');
    try {
      fs.readSync(fd, header, 0, 8, 0);
    } finally {
      fs.closeSync(fd);
    }
    assert.ok(header.equals(pngMagic), `asset is not a valid PNG for ${icon.id}: ${diskPath}`);
  }
});

test('resolveAppIconId preserves valid IDs across marble and pastel sets and migrates legacy icon IDs safely', () => {
  assert.equal(resolveAppIconId('white-bishop'), 'white-bishop');
  assert.equal(resolveAppIconId('black-pawn'), 'black-pawn');
  assert.equal(resolveAppIconId('pastel-knight'), 'pastel-knight');
  assert.equal(resolveAppIconId('pastel-king'), 'pastel-king');
  assert.equal(resolveAppIconId('crown'), 'white-king');
  assert.equal(resolveAppIconId('knight'), 'white-knight');
  assert.equal(resolveAppIconId('rook'), 'white-rook');
  assert.equal(resolveAppIconId('queen'), 'white-queen');
  assert.equal(resolveAppIconId('unknown-legacy'), 'white-king');
  assert.equal(resolveAppIconId(null), 'white-king');
});

test('getAppIconMeta returns matching piece, tone, and collection metadata', () => {
  const bk = getAppIconMeta('black-knight');
  assert.equal(bk.piece, 'n');
  assert.equal(bk.tone, 'black');
  assert.equal(bk.collection, 'marble');
  assert.equal(bk.imagePath, 'app-icons/black-knight.png');

  const wr = getAppIconMeta('white-rook');
  assert.equal(wr.piece, 'r');
  assert.equal(wr.tone, 'white');
  assert.equal(wr.collection, 'marble');
  assert.equal(wr.imagePath, 'app-icons/white-rook.png');

  const pk = getAppIconMeta('pastel-knight');
  assert.equal(pk.piece, 'n');
  assert.equal(pk.tone, 'pastel');
  assert.equal(pk.collection, 'pastel');
  assert.equal(pk.imagePath, 'app-icons/pastel-knight.png');
});
