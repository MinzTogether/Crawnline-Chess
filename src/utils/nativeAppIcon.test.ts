import test from 'node:test';
import assert from 'node:assert/strict';
import { applyNativeAppIcon } from './nativeAppIcon';

test('applyNativeAppIcon persists localStorage strictly BEFORE invoking Android and Windows bridges', () => {
  const callOrder: string[] = [];

  const result = applyNativeAppIcon('black-queen', {
    persistBeforeNative: () => {
      callOrder.push('persist');
    },
    syncFavicon: (iconId) => {
      callOrder.push(`favicon:${iconId}`);
    },
    win: {
      CrownlineAndroidIcon: {
        setAppIcon: (iconId) => {
          callOrder.push(`android:${iconId}`);
          return true;
        },
      },
      crownlineElectron: {
        setAppIcon: (iconId) => {
          callOrder.push(`electron:${iconId}`);
          return Promise.resolve({ ok: true, iconId });
        },
      },
    },
  });

  assert.deepEqual(callOrder, [
    'persist',
    'favicon:black-queen',
    'android:black-queen',
    'electron:black-queen',
  ]);
  assert.deepEqual(result, {
    iconId: 'black-queen',
    androidInvoked: true,
    electronInvoked: true,
  });
});

test('applyNativeAppIcon sanitizes legacy and invalid icon IDs before calling native bridges', () => {
  const receivedAndroid: string[] = [];
  const receivedElectron: string[] = [];

  const legacyResult = applyNativeAppIcon('knight', {
    win: {
      CrownlineAndroidIcon: {
        setAppIcon: (id) => {
          receivedAndroid.push(id);
          return true;
        },
      },
      crownlineElectron: {
        setAppIcon: (id) => {
          receivedElectron.push(id);
          return Promise.resolve({ ok: true, iconId: id });
        },
      },
    },
  });

  assert.equal(legacyResult.iconId, 'white-knight');
  assert.deepEqual(receivedAndroid, ['white-knight']);
  assert.deepEqual(receivedElectron, ['white-knight']);

  const maliciousResult = applyNativeAppIcon('../../etc/passwd', {
    win: {
      CrownlineAndroidIcon: {
        setAppIcon: (id) => {
          receivedAndroid.push(id);
          return true;
        },
      },
      crownlineElectron: {
        setAppIcon: (id) => {
          receivedElectron.push(id);
          return Promise.resolve({ ok: true, iconId: id });
        },
      },
    },
  });

  assert.equal(maliciousResult.iconId, 'white-king');
  assert.deepEqual(receivedAndroid, ['white-knight', 'white-king']);
  assert.deepEqual(receivedElectron, ['white-knight', 'white-king']);
});

test('applyNativeAppIcon gracefully no-ops in regular browsers and swallows bridge exceptions', async () => {
  const browserResult = applyNativeAppIcon('white-rook', { win: {} });
  assert.deepEqual(browserResult, {
    iconId: 'white-rook',
    androidInvoked: false,
    electronInvoked: false,
  });

  const faultResult = applyNativeAppIcon('black-pawn', {
    win: {
      CrownlineAndroidIcon: {
        setAppIcon: () => {
          throw new Error('Android IPC error');
        },
      },
      crownlineElectron: {
        setAppIcon: () => Promise.reject(new Error('Electron IPC error')),
      },
    },
  });

  assert.equal(faultResult.iconId, 'black-pawn');
  assert.equal(faultResult.androidInvoked, false);
  assert.equal(faultResult.electronInvoked, true);

  // Allow microtask queue to flush and ensure rejected Promise was handled cleanly
  await new Promise((resolve) => setTimeout(resolve, 10));
});
