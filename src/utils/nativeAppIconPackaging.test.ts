import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { APP_ICONS } from './appIconCatalog';

const require = createRequire(import.meta.url);
const REPO_ROOT = process.cwd();

async function loadPackagingModules() {
  const manifestMod = await import(
    pathToFileURL(path.join(REPO_ROOT, '.github/scripts/app-icon-manifest.mjs')).href
  );
  const androidMod = await import(
    pathToFileURL(path.join(REPO_ROOT, '.github/scripts/configure-android-icons.mjs')).href
  );
  const windowsMod = await import(
    pathToFileURL(path.join(REPO_ROOT, '.github/scripts/configure-windows-shell.mjs')).href
  );
  return { manifestMod, androidMod, windowsMod };
}

const SAMPLE_CAPACITOR_MANIFEST = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:supportsRtl="true"
        android:theme="@style/AppTheme">

        <activity
            android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode|navigation|density"
            android:name=".MainActivity"
            android:label="@string/title_activity_main"
            android:theme="@style/AppTheme.NoActionBarLaunch"
            android:launchMode="singleTask"
            android:exported="true">

            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>

        </activity>

        <provider
            android:name="androidx.core.content.FileProvider"
            android:authorities="\${applicationId}.fileprovider"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data
                android:name="android.support.FILE_PROVIDER_PATHS"
                android:resource="@xml/file_paths"></meta-data>
        </provider>
    </application>

    <uses-permission android:name="android.permission.INTERNET" />
</manifest>
`;

test('shared native icon manifest stays strictly 1-to-1 synchronized with APP_ICONS catalog', async () => {
  const { manifestMod } = await loadPackagingModules();
  const manifest = manifestMod.APP_ICON_MANIFEST as Array<{
    id: string;
    tone: string;
    imagePath: string;
    androidAlias: string;
    androidResourceName: string;
  }>;

  assert.equal(manifest.length, APP_ICONS.length);
  assert.equal(manifest.length, 12);

  const seenAliases = new Set<string>();
  const seenResources = new Set<string>();
  for (let i = 0; i < APP_ICONS.length; i += 1) {
    const webIcon = APP_ICONS[i];
    const nativeIcon = manifest[i];
    assert.equal(nativeIcon.id, webIcon.id);
    assert.equal(nativeIcon.tone, webIcon.tone);
    assert.equal(nativeIcon.imagePath, webIcon.imagePath);
    assert.match(nativeIcon.androidAlias, /^\.MainActivity[A-Za-z]+$/);
    assert.match(nativeIcon.androidResourceName, /^ic_launcher_[a-z_]+$/);
    assert.ok(!seenAliases.has(nativeIcon.androidAlias), `duplicate alias ${nativeIcon.androidAlias}`);
    assert.ok(!seenResources.has(nativeIcon.androidResourceName), `duplicate res ${nativeIcon.androidResourceName}`);
    seenAliases.add(nativeIcon.androidAlias);
    seenResources.add(nativeIcon.androidResourceName);
  }
});

test('configureAndroidIcons generates all 12 mipmaps, adaptive icons, activity-aliases, and idempotent Java bridge', async () => {
  const { androidMod, manifestMod } = await loadPackagingModules();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crownline-android-test-'));

  try {
    const androidDir = path.join(tmpDir, 'android');
    const appMainDir = path.join(androidDir, 'app', 'src', 'main');
    const stockMipmapDir = path.join(appMainDir, 'res', 'mipmap-anydpi-v26');
    fs.mkdirSync(stockMipmapDir, { recursive: true });
    fs.writeFileSync(path.join(stockMipmapDir, 'ic_launcher.xml'), '<stock/>', 'utf8');
    fs.writeFileSync(path.join(appMainDir, 'AndroidManifest.xml'), SAMPLE_CAPACITOR_MANIFEST, 'utf8');

    const result = androidMod.configureAndroidIcons({
      androidDir,
      distDir: path.join(REPO_ROOT, 'public'),
      appId: 'com.minztogether.crownlinechess',
    });

    assert.equal(result.iconCount, 12);

    // Verify all 12 icon assets (including white-knight!) exist in drawable-nodpi, mipmap-xxxhdpi, mipmap-anydpi-v26
    for (const entry of manifestMod.APP_ICON_MANIFEST) {
      const artPath = path.join(appMainDir, 'res', 'drawable-nodpi', `${entry.androidResourceName}_art.png`);
      const legacyPath = path.join(appMainDir, 'res', 'mipmap-xxxhdpi', `${entry.androidResourceName}.png`);
      const adaptivePath = path.join(appMainDir, 'res', 'mipmap-anydpi-v26', `${entry.androidResourceName}.xml`);
      assert.ok(fs.existsSync(artPath), `missing ${artPath}`);
      assert.ok(fs.existsSync(legacyPath), `missing ${legacyPath}`);
      assert.ok(fs.existsSync(adaptivePath), `missing ${adaptivePath}`);
      assert.ok(fs.statSync(artPath).size > 1024);
    }

    // Verify default launcher icon replaced stock Capacitor icon
    const defaultAdaptive = fs.readFileSync(
      path.join(appMainDir, 'res', 'mipmap-anydpi-v26', 'ic_launcher.xml'),
      'utf8'
    );
    assert.match(defaultAdaptive, /@drawable\/ic_launcher_white_king_art/);

    // Verify AndroidManifest.xml structure:
    // - MainActivity has NO LAUNCHER intent-filter
    // - Exactly 12 <activity-alias> entries: 1 enabled="true" (white-king) and 11 enabled="false"
    const manifestXml = fs.readFileSync(path.join(appMainDir, 'AndroidManifest.xml'), 'utf8');
    const mainActivityMatch = manifestXml.match(/<activity\b[^>]*android:name="\.MainActivity"[^>]*>([\s\S]*?)<\/activity>/);
    assert.ok(mainActivityMatch, 'MainActivity should remain declared');
    assert.ok(
      !mainActivityMatch[1].includes('android.intent.category.LAUNCHER'),
      'MainActivity must not keep a duplicate LAUNCHER intent-filter'
    );

    const aliasMatches = [...manifestXml.matchAll(/<activity-alias\b[\s\S]*?<\/activity-alias>/g)];
    assert.equal(aliasMatches.length, 12);

    const enabledAliases = aliasMatches.filter((m) => m[0].includes('android:enabled="true"'));
    const disabledAliases = aliasMatches.filter((m) => m[0].includes('android:enabled="false"'));
    assert.equal(enabledAliases.length, 1);
    assert.equal(disabledAliases.length, 11);
    assert.ok(enabledAliases[0][0].includes('android:name=".MainActivityWhiteKing"'));

    // Re-running transformAndroidManifest must remain idempotent (still exactly 12 aliases)
    const reTransformed = androidMod.transformAndroidManifest(manifestXml);
    assert.equal([...reTransformed.matchAll(/<activity-alias\b/g)].length, 12);

    // Verify generated Java bridge and AppIconManager idempotency + safe switch ordering
    const javaDir = path.join(appMainDir, 'java', 'com', 'minztogether', 'crownlinechess');
    const managerJava = fs.readFileSync(path.join(javaDir, 'AppIconManager.java'), 'utf8');
    const mainJava = fs.readFileSync(path.join(javaDir, 'MainActivity.java'), 'utf8');

    assert.match(managerJava, /isEffectivelyEnabled/);
    assert.match(managerJava, /if \(alreadyMatches\)\s*\{\s*return true;\s*\}/);
    const enableIndex = managerJava.indexOf('COMPONENT_ENABLED_STATE_ENABLED');
    const disableIndex = managerJava.indexOf('COMPONENT_ENABLED_STATE_DISABLED');
    assert.ok(enableIndex > 0 && disableIndex > enableIndex, 'Target alias must be enabled BEFORE disabling others');
    assert.match(managerJava, /PackageManager\.DONT_KILL_APP/);
    assert.match(mainJava, /CrownlineAndroidIcon/);
    assert.match(mainJava, /@JavascriptInterface/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('configureWindowsShell creates hardened Electron shell and icon-manager.cjs persists userData/app-icon.txt safely', async () => {
  const { windowsMod } = await loadPackagingModules();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crownline-win-test-'));

  try {
    const shellDir = path.join(tmpDir, 'shell');
    const userDataDir = path.join(tmpDir, 'userData');

    const result = windowsMod.configureWindowsShell({
      shellDir,
      distDir: path.join(REPO_ROOT, 'public'),
      appSlug: 'Crownline-Chess',
      appName: 'Crownline Chess',
      appId: 'com.minztogether.crownlinechess',
      version: '1.2.3',
      owner: 'Crownline',
    });

    assert.equal(result.iconCount, 12);

    // Verify Electron package.json and hardened security settings
    const pkg = JSON.parse(fs.readFileSync(path.join(shellDir, 'package.json'), 'utf8'));
    assert.ok(pkg.build.files.includes('preload.cjs'));
    assert.ok(pkg.build.files.includes('icon-manager.cjs'));
    assert.equal(pkg.build.win.icon, 'dist/app-icons/white-king.png');

    const mainCjs = fs.readFileSync(path.join(shellDir, 'main.cjs'), 'utf8');
    assert.match(mainCjs, /contextIsolation:\s*true/);
    assert.match(mainCjs, /nodeIntegration:\s*false/);
    assert.match(mainCjs, /sandbox:\s*true/);
    assert.match(mainCjs, /win\.setIcon\(/);
    assert.match(mainCjs, /isTrustedIpcEvent/);

    const preloadCjs = fs.readFileSync(path.join(shellDir, 'preload.cjs'), 'utf8');
    assert.match(preloadCjs, /contextBridge\.exposeInMainWorld/);
    assert.match(preloadCjs, /crownlineElectron/);

    // Load the generated icon-manager.cjs and exercise real filesystem persistence + path confinement
    const iconManager = require(path.join(shellDir, 'icon-manager.cjs'));

    // Default when userData/app-icon.txt does not exist yet
    assert.equal(iconManager.readPersistedAppIcon(userDataDir), 'white-king');

    // Persisting valid icons writes userData/app-icon.txt and keeps it across restarts
    const write1 = iconManager.persistAppIcon(userDataDir, 'black-queen');
    assert.deepEqual(write1, { ok: true, iconId: 'black-queen', changed: true });
    assert.equal(
      fs.readFileSync(path.join(userDataDir, 'app-icon.txt'), 'utf8').trim(),
      'black-queen'
    );
    assert.equal(iconManager.readPersistedAppIcon(userDataDir), 'black-queen');

    // Idempotent second write reports changed: false
    const write2 = iconManager.persistAppIcon(userDataDir, 'black-queen');
    assert.deepEqual(write2, { ok: true, iconId: 'black-queen', changed: false });

    // Rejects invalid / path-traversal icon IDs strictly
    assert.deepEqual(iconManager.persistAppIcon(userDataDir, '../evil'), {
      ok: false,
      error: 'invalid_icon',
    });
    assert.equal(iconManager.resolveIconAssetPath(path.join(shellDir, 'dist'), '../main.cjs'), null);

    // Resolves all 12 icons (including white-knight) strictly inside shell/dist
    for (const icon of APP_ICONS) {
      const resolved = iconManager.resolveIconAssetPath(path.join(shellDir, 'dist'), icon.id);
      assert.ok(resolved && fs.existsSync(resolved), `missing Windows icon asset for ${icon.id}`);
    }

    // Corrupt app-icon.txt safely falls back to white-king
    fs.writeFileSync(path.join(userDataDir, 'app-icon.txt'), '../../etc/passwd\n', 'utf8');
    assert.equal(iconManager.readPersistedAppIcon(userDataDir), 'white-king');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
