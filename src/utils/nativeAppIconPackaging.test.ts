import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { APP_ICONS } from './appIconCatalog';
import {
  clearActiveAuthSession,
  deriveDisplayNameFromEmail,
  invokeNativeAndroidGooglePicker,
  isNativeAndroidGooglePickerAvailable,
  loadActiveAuthSession,
  loadSavedAuthAccounts,
  removeSavedAuthAccount,
  saveActiveAuthSession,
} from './authSessionStorage';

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
  assert.equal(manifest.length, 18);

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

    assert.equal(result.iconCount, 18);

    for (const entry of manifestMod.APP_ICON_MANIFEST) {
      const artPath = path.join(appMainDir, 'res', 'drawable-nodpi', `${entry.androidResourceName}_art.png`);
      const legacyPath = path.join(appMainDir, 'res', 'mipmap-xxxhdpi', `${entry.androidResourceName}.png`);
      const adaptivePath = path.join(appMainDir, 'res', 'mipmap-anydpi-v26', `${entry.androidResourceName}.xml`);
      assert.ok(fs.existsSync(artPath), `missing ${artPath}`);
      assert.ok(fs.existsSync(legacyPath), `missing ${legacyPath}`);
      assert.ok(fs.existsSync(adaptivePath), `missing ${adaptivePath}`);
      assert.ok(fs.statSync(artPath).size > 1024);
    }

    const defaultAdaptive = fs.readFileSync(
      path.join(appMainDir, 'res', 'mipmap-anydpi-v26', 'ic_launcher.xml'),
      'utf8'
    );
    assert.match(defaultAdaptive, /@drawable\/ic_launcher_white_king_art/);

    const pastelAdaptive = fs.readFileSync(
      path.join(appMainDir, 'res', 'mipmap-anydpi-v26', 'ic_launcher_pastel_knight.xml'),
      'utf8'
    );
    assert.match(pastelAdaptive, /@color\/crownline_icon_bg_pastel/);

    const manifestXml = fs.readFileSync(path.join(appMainDir, 'AndroidManifest.xml'), 'utf8');
    const mainActivityMatch = manifestXml.match(/<activity\b[^>]*android:name="\.MainActivity"[^>]*>([\s\S]*?)<\/activity>/);
    assert.ok(mainActivityMatch, 'MainActivity should remain declared');
    assert.ok(
      !mainActivityMatch[1].includes('android.intent.category.LAUNCHER'),
      'MainActivity must not keep a duplicate LAUNCHER intent-filter'
    );

    const aliasMatches = [...manifestXml.matchAll(/<activity-alias\b[\s\S]*?<\/activity-alias>/g)];
    assert.equal(aliasMatches.length, 18);

    const enabledAliases = aliasMatches.filter((m) => m[0].includes('android:enabled="true"'));
    const disabledAliases = aliasMatches.filter((m) => m[0].includes('android:enabled="false"'));
    assert.equal(enabledAliases.length, 1);
    assert.equal(disabledAliases.length, 17);
    assert.ok(enabledAliases[0][0].includes('android:name=".MainActivityWhiteKing"'));

    const reTransformed = androidMod.transformAndroidManifest(manifestXml);
    assert.equal([...reTransformed.matchAll(/<activity-alias\b/g)].length, 18);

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
    assert.match(mainJava, /OFFICIAL_FIREBASE_AUTH_DOMAIN = "crownlinechess\.firebaseapp\.com"/);
    assert.match(mainJava, /sanitizeWebViewUserAgent/);
    assert.match(mainJava, /path\.startsWith\("\/__\/auth\/"\)/);
    assert.match(mainJava, /onCreateWindow/);
    assert.match(mainJava, /WebViewTransport/);
    assert.match(mainJava, /onCloseWindow/);
    assert.match(mainJava, /com\.google\.android\.gms\.common\.account\.CHOOSE_ACCOUNT_USERTILE/);
    assert.match(mainJava, /com\.google\.android\.gms\.common\.account\.CHOOSE_ACCOUNT/);
    assert.match(mainJava, /AccountManager\.newChooseAccountIntent/);
    assert.match(mainJava, /RC_CHOOSE_GOOGLE_ACCOUNT = 9401/);
    const superOnActivityResultIndex = mainJava.indexOf('super.onActivityResult(requestCode, resultCode, data);');
    const rcChooseCheckIndex = mainJava.indexOf('if (requestCode == RC_CHOOSE_GOOGLE_ACCOUNT)');
    assert.ok(
      superOnActivityResultIndex > 0 && superOnActivityResultIndex < rcChooseCheckIndex,
      'MainActivity.onActivityResult must invoke super.onActivityResult before handling RC_CHOOSE_GOOGLE_ACCOUNT'
    );
    assert.match(mainJava, /cleanupPopupWebView/);
    assert.match(mainJava, /removeView\(popupWebView\)/);
    assert.match(mainJava, /requestNativeGoogleSignIn/);
    assert.match(mainJava, /getPersistedAuthAccount/);
    assert.match(mainJava, /setPersistedAuthAccount/);
    assert.match(mainJava, /clearPersistedAuthAccount/);
    assert.match(mainJava, /CookieManager\.getInstance\(\)\.flush\(\)/);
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

    assert.equal(result.iconCount, 18);

    const pkg = JSON.parse(fs.readFileSync(path.join(shellDir, 'package.json'), 'utf8'));
    assert.ok(pkg.build.files.includes('preload.cjs'));
    assert.ok(pkg.build.files.includes('icon-manager.cjs'));
    assert.equal(pkg.build.win.icon, 'dist/app-icons/white-king.png');
    assert.equal(pkg.devDependencies.electron, '35.0.0');
    assert.equal(pkg.devDependencies['electron-builder'], '26.0.12');

    const pkgLock = JSON.parse(fs.readFileSync(path.join(shellDir, 'package-lock.json'), 'utf8')) as {
      name: string;
      version: string;
      lockfileVersion: number;
      packages: Record<
        string,
        {
          name?: string;
          version?: string;
          resolved?: string;
          integrity?: string;
          dev?: boolean;
          dependencies?: Record<string, string>;
          devDependencies?: Record<string, string>;
        }
      >;
    };
    assert.equal(pkgLock.lockfileVersion, 3);
    assert.equal(pkgLock.name, 'crownline-chess');
    assert.equal(pkgLock.version, '1.2.3');
    assert.equal(pkgLock.packages[''].name, 'crownline-chess');
    assert.equal(pkgLock.packages[''].version, '1.2.3');
    assert.equal(pkgLock.packages[''].devDependencies?.electron, '35.0.0');
    assert.equal(pkgLock.packages[''].devDependencies?.['electron-builder'], '26.0.12');
    assert.equal(pkgLock.packages['node_modules/electron']?.version, '35.0.0');
    assert.equal(pkgLock.packages['node_modules/electron-builder']?.version, '26.0.12');

    // Verify full transitive dependency graph + resolved & sha512 integrity for every package
    const nonRootPackageEntries = Object.entries(pkgLock.packages).filter(([key]) => key !== '');
    assert.ok(
      nonRootPackageEntries.length >= 350,
      `Expected complete transitive dependency graph (>=350 packages), got ${nonRootPackageEntries.length}`
    );
    for (const requiredTransitive of [
      'node_modules/electron',
      'node_modules/electron-builder',
      'node_modules/app-builder-lib',
      'node_modules/builder-util',
      'node_modules/7zip-bin',
      'node_modules/@electron/get',
    ]) {
      const entry = pkgLock.packages[requiredTransitive];
      assert.ok(entry, `Missing required transitive package ${requiredTransitive} in package-lock.json`);
      assert.ok(
        typeof entry.resolved === 'string' && entry.resolved.startsWith('https://registry.npmjs.org/'),
        `Missing resolved URL on ${requiredTransitive}`
      );
      assert.ok(
        typeof entry.integrity === 'string' && entry.integrity.startsWith('sha512-'),
        `Missing SHA-512 integrity hash on ${requiredTransitive}`
      );
    }
    for (const [pkgPath, entry] of nonRootPackageEntries) {
      assert.ok(
        typeof entry.version === 'string' && entry.version.length > 0,
        `Missing version on ${pkgPath}`
      );
      const isRegistryUrl = typeof entry.resolved === 'string' && entry.resolved.startsWith('https://');
      const isGitUrl = typeof entry.resolved === 'string' && entry.resolved.startsWith('git+');
      assert.ok(
        isRegistryUrl || isGitUrl,
        `Missing valid resolved URL on ${pkgPath}`
      );
      if (isRegistryUrl) {
        assert.ok(
          typeof entry.integrity === 'string' && entry.integrity.startsWith('sha512-'),
          `Missing sha512 integrity on ${pkgPath}`
        );
      }
    }

    const buildMeta = JSON.parse(fs.readFileSync(path.join(shellDir, 'build-metadata.json'), 'utf8'));
    assert.equal(buildMeta.version, '1.2.3');
    assert.equal(buildMeta.authDomain, 'crownlinechess.firebaseapp.com');
    assert.equal(buildMeta.electronVersion, '35.0.0');
    assert.equal(buildMeta.electronBuilderVersion, '26.0.12');
    assert.equal(buildMeta.iconCount, 18);

    const mainCjs = fs.readFileSync(path.join(shellDir, 'main.cjs'), 'utf8');
    assert.match(mainCjs, /contextIsolation:\s*true/);
    assert.match(mainCjs, /nodeIntegration:\s*false/);
    assert.match(mainCjs, /sandbox:\s*true/);
    assert.match(mainCjs, /win\.setIcon\(/);
    assert.match(mainCjs, /isTrustedIpcEvent/);
    assert.match(mainCjs, /OFFICIAL_AUTH_DOMAIN = "crownlinechess\.firebaseapp\.com"/);
    assert.match(mainCjs, /allowedOrigin = 'https:\/\/' \+ OFFICIAL_AUTH_DOMAIN/);
    assert.match(mainCjs, /protocol\.handle\('https'/);
    assert.match(mainCjs, /pathname\.startsWith\('\/__\/auth\/'\)/);
    assert.match(mainCjs, /isOAuthPopupUrl/);
    assert.match(mainCjs, /action:\s*'allow'/);

    const preloadCjs = fs.readFileSync(path.join(shellDir, 'preload.cjs'), 'utf8');
    assert.match(preloadCjs, /contextBridge\.exposeInMainWorld/);
    assert.match(preloadCjs, /crownlineElectron/);

    const iconManager = require(path.join(shellDir, 'icon-manager.cjs'));

    assert.equal(iconManager.readPersistedAppIcon(userDataDir), 'white-king');

    const write1 = iconManager.persistAppIcon(userDataDir, 'black-queen');
    assert.deepEqual(write1, { ok: true, iconId: 'black-queen', changed: true });
    assert.equal(
      fs.readFileSync(path.join(userDataDir, 'app-icon.txt'), 'utf8').trim(),
      'black-queen'
    );
    assert.equal(iconManager.readPersistedAppIcon(userDataDir), 'black-queen');

    const write2 = iconManager.persistAppIcon(userDataDir, 'black-queen');
    assert.deepEqual(write2, { ok: true, iconId: 'black-queen', changed: false });

    assert.deepEqual(iconManager.persistAppIcon(userDataDir, '../evil'), {
      ok: false,
      error: 'invalid_icon',
    });
    assert.equal(iconManager.resolveIconAssetPath(path.join(shellDir, 'dist'), '../main.cjs'), null);

    for (const icon of APP_ICONS) {
      const resolved = iconManager.resolveIconAssetPath(path.join(shellDir, 'dist'), icon.id);
      assert.ok(resolved && fs.existsSync(resolved), `missing Windows icon asset for ${icon.id}`);
    }

    fs.writeFileSync(path.join(userDataDir, 'app-icon.txt'), '../../etc/passwd\n', 'utf8');
    assert.equal(iconManager.readPersistedAppIcon(userDataDir), 'white-king');

    // Verify Windows Electron persistent auth session storage (userData/auth-session.json)
    assert.match(mainCjs, /ipcMain\.handle\('auth-session:get'/);
    assert.match(mainCjs, /ipcMain\.handle\('auth-session:set'/);
    assert.match(preloadCjs, /getAuthSession:/);
    assert.match(preloadCjs, /setAuthSession:/);
    assert.equal(iconManager.readPersistedAuthSession(userDataDir), null);
    const sampleSession = {
      uid: 'g_test_1234567890abcdef',
      email: 'test@gmail.com',
      displayName: 'Test Player',
      photoURL: null,
      emailVerified: true,
      providerId: 'google.com',
      lastSignedInAt: 1730000000000,
    };
    const persistedRes = iconManager.persistAuthSession(userDataDir, sampleSession);
    assert.deepEqual(persistedRes, { ok: true });
    assert.deepEqual(iconManager.readPersistedAuthSession(userDataDir), sampleSession);
    const clearedRes = iconManager.persistAuthSession(userDataDir, null);
    assert.deepEqual(clearedRes, { ok: true });
    assert.equal(iconManager.readPersistedAuthSession(userDataDir), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('CI workflows and package.json enforce pinned versions, Node 24 actions runtime, unified scripts, and build metadata retention', () => {
  const pkgJson = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  assert.equal(pkgJson.scripts.typecheck, 'tsc --noEmit');
  assert.ok(pkgJson.scripts.lint.includes('eslint'));
  assert.equal(pkgJson.scripts.test, 'tsx --test "src/**/*.test.ts"');
  assert.equal(pkgJson.scripts.build, 'vite build');

  const buildReleaseYml = fs.readFileSync(
    path.join(REPO_ROOT, '.github/workflows/build-release.yml'),
    'utf8'
  );
  const discordYml = fs.readFileSync(
    path.join(REPO_ROOT, '.github/workflows/discord.yml'),
    'utf8'
  );
  const ciYml = fs.readFileSync(
    path.join(REPO_ROOT, '.github/workflows/ci.yml'),
    'utf8'
  );

  assert.equal(buildReleaseYml.includes('bun-version: latest'), false);
  assert.equal(discordYml.includes('bun-version: latest'), false);
  assert.equal(ciYml.includes('bun-version: latest'), false);
  assert.match(buildReleaseYml, /BUN_VERSION:\s*'1\.4\.2'/);
  assert.match(discordYml, /BUN_VERSION:\s*'1\.4\.2'/);
  assert.match(ciYml, /BUN_VERSION:\s*'1\.4\.2'/);
  assert.match(buildReleaseYml, /FORCE_JAVASCRIPT_ACTIONS_TO_NODE24:\s*'true'/);
  assert.match(discordYml, /FORCE_JAVASCRIPT_ACTIONS_TO_NODE24:\s*'true'/);
  assert.match(ciYml, /FORCE_JAVASCRIPT_ACTIONS_TO_NODE24:\s*'true'/);
  assert.match(buildReleaseYml, /CAPACITOR_VERSION:\s*'8\.0\.0'/);
  assert.match(buildReleaseYml, /ELECTRON_VERSION:\s*'35\.0\.0'/);
  assert.match(buildReleaseYml, /ELECTRON_BUILDER_VERSION:\s*'26\.0\.12'/);
  assert.match(buildReleaseYml, /bun run typecheck/);
  assert.match(buildReleaseYml, /bun run lint/);
  assert.match(buildReleaseYml, /bun run test/);
  assert.match(buildReleaseYml, /bun run build/);
  assert.match(discordYml, /bun run typecheck/);
  assert.match(discordYml, /bun run lint/);
  assert.match(discordYml, /bun run test/);
  assert.match(discordYml, /bun run build/);
  assert.match(ciYml, /bun run typecheck/);
  assert.match(ciYml, /bun run lint/);
  assert.match(ciYml, /bun run test/);
  assert.match(ciYml, /bun run build/);
  assert.match(buildReleaseYml, /build-metadata\.json/);
  assert.match(buildReleaseYml, /package-lock\.json/);
  assert.equal(
    buildReleaseYml.includes('npm install --package-lock-only'),
    false,
    'build-release.yml must run npm ci directly from the complete package-lock.json'
  );

  // P1: Release tag builds must require signing secrets, never fall back to Debug APK,
  // reject *-debug.apk in release job, and verify signature + certificate SHA-256 fingerprint.
  assert.match(
    buildReleaseYml,
    /if \[ "\$GITHUB_REF_TYPE" = "tag" \]; then[\s\S]*?: "\$\{KEYSTORE_BASE64:\?Release requires a signing keystore\}"[\s\S]*?: "\$\{KEYSTORE_PASSWORD:\?Missing keystore password\}"[\s\S]*?: "\$\{KEY_ALIAS:\?Missing signing alias\}"/
  );
  assert.match(buildReleaseYml, /find release -maxdepth 1 -type f -name '\*-debug\.apk'/);
  assert.match(buildReleaseYml, /RELEASE_APK="release\/\$\{APP_SLUG\}-\$\{VERSION\}-Android\.apk"/);
  assert.match(buildReleaseYml, /apksigner" verify --verbose --print-certs/);
  assert.match(buildReleaseYml, /CN=Android Debug/);
  assert.equal(
    buildReleaseYml.includes('Signer #1 certificate SHA-256 digest:'),
    false,
    'build-release.yml must not depend on Signer #1 prefix which fails on V3.0 Signer apksigner output'
  );
  const sha256ParserMatches = buildReleaseYml.match(/tolower\(\$0\) ~ \/certificate sha-256 digest:\//g) ?? [];
  assert.equal(
    sha256ParserMatches.length,
    2,
    'Expected both android and release jobs to use the scheme-agnostic awk SHA-256 digest parser'
  );
  const hexValidationMatches = buildReleaseYml.match(/if \[\[ ! "\$ACTUAL_SHA256" =~ \^\[0-9a-f\]\{64\}\$ \]\]; then/g) ?? [];
  assert.equal(
    hexValidationMatches.length,
    2,
    'Expected both android and release jobs to validate the extracted 64-char hex SHA-256 digest'
  );
});

test('authSessionStorage persists active session, maintains saved Google accounts list, and bridges with Android AccountManager & SharedPreferences', async () => {
  const store = new Map<string, string>();
  const mockStorage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };

  let androidPersistedJson: string | null = null;
  let lastNativeRequested = false;
  const mockWin = {
    CrownlineAndroidIcon: {
      setAppIcon: () => true,
      getAppIcon: () => 'white-king',
      getPersistedAuthAccount: () => androidPersistedJson,
      setPersistedAuthAccount: (json: string) => {
        androidPersistedJson = json;
        return true;
      },
      clearPersistedAuthAccount: () => {
        androidPersistedJson = null;
        return true;
      },
      requestNativeGoogleSignIn: () => {
        lastNativeRequested = true;
        setTimeout(() => {
          mockWin.__crownlineOnNativeGoogleAuth?.({
            ok: true,
            email: 'grandmaster.nguyen@gmail.com',
            displayName: 'Grandmaster Nguyen',
            providerId: 'device-google',
          });
        }, 5);
        return true;
      },
    },
  } as unknown as Window;

  assert.equal(deriveDisplayNameFromEmail('minz.together_99@gmail.com'), 'Minz Together 99');
  assert.equal(isNativeAndroidGooglePickerAvailable(mockWin), true);
  assert.equal(loadActiveAuthSession(mockStorage, mockWin), null);
  assert.deepEqual(loadSavedAuthAccounts(mockStorage), []);

  // 1. Native Android OS Google Account Picker selects a device Google account
  const pickRes = await invokeNativeAndroidGooglePicker(mockWin);
  assert.equal(lastNativeRequested, true);
  assert.equal(pickRes.ok, true);
  assert.equal(pickRes.account?.email, 'grandmaster.nguyen@gmail.com');
  assert.match(pickRes.account?.uid ?? '', /^g_grandmaster_nguyen_[0-9a-f]{16}$/);

  // 2. Save active session -> persists to both localStorage and Android SharedPreferences + saved accounts list
  const saved1 = saveActiveAuthSession(pickRes.account!, mockStorage, mockWin);
  assert.equal(saved1.uid, pickRes.account?.uid);
  assert.ok(String(androidPersistedJson ?? '').includes('grandmaster.nguyen@gmail.com'));
  assert.equal(loadActiveAuthSession(mockStorage, mockWin)?.email, 'grandmaster.nguyen@gmail.com');
  assert.equal(loadSavedAuthAccounts(mockStorage).length, 1);

  // 3. Even if WebView localStorage is cleared on app restart, Android SharedPreferences restores the session
  store.clear();
  const restoredFromAndroid = loadActiveAuthSession(mockStorage, mockWin);
  assert.equal(restoredFromAndroid?.email, 'grandmaster.nguyen@gmail.com');
  assert.equal(loadSavedAuthAccounts(mockStorage).length, 1);

  // 4. Add a second Google account and verify ordering + removal in saved accounts list
  saveActiveAuthSession(
    {
      uid: 'firebase-uid-2',
      email: 'second.account@gmail.com',
      displayName: 'Second Account',
      photoURL: 'https://example.com/avatar.png',
      emailVerified: true,
      providerId: 'google.com',
      lastSignedInAt: Date.now() + 1000,
    },
    mockStorage,
    mockWin
  );
  const allSaved = loadSavedAuthAccounts(mockStorage);
  assert.equal(allSaved.length, 2);
  assert.equal(allSaved[0].email, 'second.account@gmail.com');
  assert.equal(allSaved[1].email, 'grandmaster.nguyen@gmail.com');

  // 5. Explicit Sign Out clears the active session (both localStorage & Android SharedPreferences)
  // while keeping the saved accounts list for 1-tap re-login in GoogleAccountPickerModal
  clearActiveAuthSession(mockStorage, mockWin);
  assert.equal(androidPersistedJson, null);
  assert.equal(loadActiveAuthSession(mockStorage, mockWin), null);
  assert.equal(loadSavedAuthAccounts(mockStorage).length, 2);

  // 6. User can remove an account from the saved accounts list
  const remaining = removeSavedAuthAccount('firebase-uid-2', mockStorage);
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].email, 'grandmaster.nguyen@gmail.com');
});

