#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { APP_ICON_MANIFEST, DEFAULT_APP_ICON_ID } from './app-icon-manifest.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const FIREBASE_CONFIG_PATH = path.resolve(SCRIPT_DIR, '..', '..', 'firebase-applet-config.json');
const CANONICAL_ELECTRON_LOCKFILE_PATH = path.join(
  SCRIPT_DIR,
  'electron-shell-package-lock.json'
);
let cachedCanonicalLockfile = null;

export function resolveOfficialFirebaseAuthDomain() {
  try {
    const raw = JSON.parse(fs.readFileSync(FIREBASE_CONFIG_PATH, 'utf8'));
    if (typeof raw.authDomain === 'string' && raw.authDomain.trim()) {
      return raw.authDomain.trim();
    }
    if (typeof raw.projectId === 'string' && raw.projectId.trim()) {
      return `${raw.projectId.trim()}.firebaseapp.com`;
    }
  } catch {
    // Fall back to canonical Firebase default domain
  }
  return 'crownlinechess.firebaseapp.com';
}

export const DEFAULT_FIREBASE_AUTH_DOMAIN = resolveOfficialFirebaseAuthDomain();

function loadCanonicalElectronLockfile() {
  if (!cachedCanonicalLockfile) {
    const raw = fs.readFileSync(CANONICAL_ELECTRON_LOCKFILE_PATH, 'utf8');
    cachedCanonicalLockfile = JSON.parse(raw);
  }
  return JSON.parse(JSON.stringify(cachedCanonicalLockfile));
}

function resolveConfined(baseDir, relativePath) {
  const base = path.resolve(baseDir);
  const target = path.resolve(base, relativePath);
  if (target !== base && !target.startsWith(base + path.sep)) {
    throw new Error(`Path escapes base directory: ${relativePath}`);
  }
  return target;
}

export function generateServerCjs() {
  return `'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.txt': 'text/plain; charset=utf-8',
};

function startServer(root, preferredPort) {
  const base = path.resolve(root);
  const server = http.createServer(function (req, res) {
    var pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    } catch (e) {
      res.writeHead(400);
      res.end();
      return;
    }
    var file = path.resolve(path.join(base, pathname));
    if (file !== base && !file.startsWith(base + path.sep)) {
      res.writeHead(403);
      res.end();
      return;
    }
    var send = function (target) {
      var type = MIME[path.extname(target).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
      fs.createReadStream(target).pipe(res);
    };
    fs.stat(file, function (err, st) {
      if (!err && st.isDirectory()) {
        file = path.join(file, 'index.html');
        err = fs.existsSync(file) ? null : new Error('missing');
        st = { isFile: function () { return !err; } };
      }
      if (!err && st.isFile()) {
        send(file);
      } else if (!path.extname(pathname)) {
        send(path.join(base, 'index.html'));
      } else {
        res.writeHead(404);
        res.end();
      }
    });
  });
  return new Promise(function (resolve, reject) {
    var attempt = function (port) {
      server.once('error', function (err) {
        if (err.code === 'EADDRINUSE' && port !== 0) attempt(0);
        else reject(err);
      });
      server.listen(port, '127.0.0.1', function () {
        resolve(server.address().port);
      });
    };
    attempt(preferredPort);
  });
}

module.exports = { startServer: startServer };
`;
}

export function generateIconManagerCjs(manifest = APP_ICON_MANIFEST) {
  const mapEntries = manifest
    .map((entry) => `  '${entry.id}': '${entry.imagePath}',`)
    .join('\n');

  return `'use strict';
const fs = require('fs');
const path = require('path');

const DEFAULT_APP_ICON_ID = '${DEFAULT_APP_ICON_ID}';
const PERSISTED_ICON_FILENAME = 'app-icon.txt';

const APP_ICON_FILES = Object.freeze({
${mapEntries}
});

function isValidAppIconId(iconId) {
  return typeof iconId === 'string' && Object.prototype.hasOwnProperty.call(APP_ICON_FILES, iconId);
}

function resolveAppIconId(raw) {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (isValidAppIconId(trimmed)) {
      return trimmed;
    }
  }
  return DEFAULT_APP_ICON_ID;
}

function resolveConfinedPath(baseDir, relativeTarget) {
  if (typeof baseDir !== 'string' || !baseDir) return null;
  const base = path.resolve(baseDir);
  const target = path.resolve(base, relativeTarget);
  if (target !== base && !target.startsWith(base + path.sep)) {
    return null;
  }
  return target;
}

function resolveIconAssetPath(distDir, iconId) {
  if (!isValidAppIconId(iconId)) return null;
  return resolveConfinedPath(distDir, APP_ICON_FILES[iconId]);
}

function getPersistedIconFilePath(userDataDir) {
  return resolveConfinedPath(userDataDir, PERSISTED_ICON_FILENAME);
}

function readPersistedAppIcon(userDataDir) {
  const filePath = getPersistedIconFilePath(userDataDir);
  if (!filePath) return DEFAULT_APP_ICON_ID;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return resolveAppIconId(raw);
  } catch (e) {
    return DEFAULT_APP_ICON_ID;
  }
}

function persistAppIcon(userDataDir, iconId) {
  if (!isValidAppIconId(iconId)) {
    return { ok: false, error: 'invalid_icon' };
  }
  const filePath = getPersistedIconFilePath(userDataDir);
  if (!filePath) {
    return { ok: false, error: 'invalid_path' };
  }
  try {
    const baseDir = path.dirname(filePath);
    fs.mkdirSync(baseDir, { recursive: true });
    try {
      const existing = fs.readFileSync(filePath, 'utf8').trim();
      if (existing === iconId) {
        return { ok: true, iconId: iconId, changed: false };
      }
    } catch (e) {
    }
    const tmpPath = resolveConfinedPath(baseDir, PERSISTED_ICON_FILENAME + '.tmp');
    if (tmpPath) {
      try {
        fs.writeFileSync(tmpPath, iconId + '\\n', 'utf8');
        fs.renameSync(tmpPath, filePath);
        return { ok: true, iconId: iconId, changed: true };
      } catch (renameErr) {
        try { fs.unlinkSync(tmpPath); } catch (cleanupErr) {}
      }
    }
    fs.writeFileSync(filePath, iconId + '\\n', 'utf8');
    return { ok: true, iconId: iconId, changed: true };
  } catch (e) {
    return { ok: false, error: 'write_failed' };
  }
}

const PERSISTED_AUTH_SESSION_FILENAME = 'auth-session.json';

function getPersistedAuthSessionFilePath(userDataDir) {
  return resolveConfinedPath(userDataDir, PERSISTED_AUTH_SESSION_FILENAME);
}

function readPersistedAuthSession(userDataDir) {
  const filePath = getPersistedAuthSessionFilePath(userDataDir);
  if (!filePath) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && typeof parsed.uid === 'string' && parsed.uid.trim()) {
      return parsed;
    }
    return null;
  } catch (e) {
    return null;
  }
}

function persistAuthSession(userDataDir, sessionObj) {
  const filePath = getPersistedAuthSessionFilePath(userDataDir);
  if (!filePath) return { ok: false, error: 'invalid_path' };
  try {
    if (!sessionObj) {
      try {
        fs.unlinkSync(filePath);
      } catch (e) {}
      return { ok: true };
    }
    if (typeof sessionObj !== 'object' || typeof sessionObj.uid !== 'string' || !sessionObj.uid.trim()) {
      return { ok: false, error: 'invalid_session' };
    }
    const baseDir = path.dirname(filePath);
    fs.mkdirSync(baseDir, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(sessionObj, null, 2) + '\\n', 'utf8');
    return { ok: true };
  } catch (e) {
    return { ok: false, error: 'write_failed' };
  }
}

module.exports = {
  DEFAULT_APP_ICON_ID: DEFAULT_APP_ICON_ID,
  PERSISTED_ICON_FILENAME: PERSISTED_ICON_FILENAME,
  PERSISTED_AUTH_SESSION_FILENAME: PERSISTED_AUTH_SESSION_FILENAME,
  APP_ICON_FILES: APP_ICON_FILES,
  isValidAppIconId: isValidAppIconId,
  resolveAppIconId: resolveAppIconId,
  resolveConfinedPath: resolveConfinedPath,
  resolveIconAssetPath: resolveIconAssetPath,
  getPersistedIconFilePath: getPersistedIconFilePath,
  readPersistedAppIcon: readPersistedAppIcon,
  persistAppIcon: persistAppIcon,
  readPersistedAuthSession: readPersistedAuthSession,
  persistAuthSession: persistAuthSession,
};
`;
}

export function generatePreloadCjs() {
  return `'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld(
  'crownlineElectron',
  Object.freeze({
    setAppIcon: function (iconId) {
      if (typeof iconId !== 'string') {
        return Promise.resolve({ ok: false, error: 'invalid_icon' });
      }
      return ipcRenderer.invoke('app-icon:set', iconId);
    },
    getAppIcon: function () {
      return ipcRenderer.invoke('app-icon:get');
    },
    getAuthSession: function () {
      return ipcRenderer.invoke('auth-session:get');
    },
    setAuthSession: function (sessionObj) {
      return ipcRenderer.invoke('auth-session:set', sessionObj || null);
    },
  })
);
`;
}

export function generateMainCjs({
  appId,
  appName,
  authDomain = DEFAULT_FIREBASE_AUTH_DOMAIN,
}) {
  const safeAppId = String(appId || 'com.minztogether.crownlinechess');
  const safeAppName = String(appName || 'Crownline Chess');
  const safeAuthDomain = String(authDomain || DEFAULT_FIREBASE_AUTH_DOMAIN).trim().toLowerCase();

  return `'use strict';
const { app, BrowserWindow, ipcMain, nativeImage, net, session, shell } = require('electron');
const path = require('path');
const { startServer } = require('./server.cjs');
const {
  DEFAULT_APP_ICON_ID,
  isValidAppIconId,
  resolveIconAssetPath,
  readPersistedAppIcon,
  persistAppIcon,
  readPersistedAuthSession,
  persistAuthSession,
} = require('./icon-manager.cjs');

const PORT = 38417;
const DIST_DIR = path.join(__dirname, 'dist');
const ICON_CACHE = new Map();
const OFFICIAL_AUTH_DOMAIN = ${JSON.stringify(safeAuthDomain)};

app.setAppUserModelId(${JSON.stringify(safeAppId)});
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (typeof app.userAgentFallback === 'string') {
  app.userAgentFallback = app.userAgentFallback.replace(/\\s*Electron\\/[^\\s]+/gi, '').trim();
}

function isOAuthPopupUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (trimmed === '' || trimmed === 'about:blank') return true;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch (e) {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname || '/';
  if (
    host === OFFICIAL_AUTH_DOMAIN ||
    host.endsWith('.firebaseapp.com') ||
    host.endsWith('.web.app')
  ) {
    return pathname.startsWith('/__/auth/') || pathname.startsWith('/__/firebase/');
  }
  return (
    host === 'accounts.google.com' ||
    host.endsWith('.google.com') ||
    host.endsWith('.googleapis.com') ||
    host.endsWith('.gstatic.com')
  );
}

function loadWindowIcon(iconId) {
  const safeId = isValidAppIconId(iconId) ? iconId : DEFAULT_APP_ICON_ID;
  if (ICON_CACHE.has(safeId)) {
    return ICON_CACHE.get(safeId);
  }
  const iconPath = resolveIconAssetPath(DIST_DIR, safeId);
  if (!iconPath) return null;
  const rawImage = nativeImage.createFromPath(iconPath);
  if (!rawImage || rawImage.isEmpty()) {
    return null;
  }
  const resized = rawImage.resize({ width: 256, height: 256, quality: 'best' });
  const finalImage = resized && !resized.isEmpty() ? resized : rawImage;
  ICON_CACHE.set(safeId, finalImage);
  return finalImage;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let win = null;
  let allowedOrigin = null;
  let activeWindowIconId = null;

  function isTrustedIpcEvent(event) {
    if (!allowedOrigin || !event || !event.senderFrame || !event.senderFrame.url) {
      return false;
    }
    return event.senderFrame.url.startsWith(allowedOrigin + '/') || event.senderFrame.url === allowedOrigin;
  }

  function applyWindowIcon(iconId, persist) {
    if (!isValidAppIconId(iconId)) {
      return { ok: false, error: 'invalid_icon' };
    }

    const iconImage = loadWindowIcon(iconId);
    if (!iconImage) {
      return { ok: false, error: 'icon_not_found' };
    }

    if (win && !win.isDestroyed() && activeWindowIconId !== iconId) {
      win.setIcon(iconImage);
      activeWindowIconId = iconId;
    }

    if (persist) {
      const writeResult = persistAppIcon(app.getPath('userData'), iconId);
      if (!writeResult.ok) {
        return writeResult;
      }
    }

    return { ok: true, iconId: iconId };
  }

  app.on('second-instance', function () {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  ipcMain.handle('app-icon:get', function (event) {
    if (!isTrustedIpcEvent(event)) {
      return DEFAULT_APP_ICON_ID;
    }
    return readPersistedAppIcon(app.getPath('userData'));
  });

  ipcMain.handle('app-icon:set', function (event, iconId) {
    if (!isTrustedIpcEvent(event)) {
      return { ok: false, error: 'untrusted_origin' };
    }
    return applyWindowIcon(iconId, true);
  });

  ipcMain.handle('auth-session:get', function (event) {
    if (!isTrustedIpcEvent(event)) {
      return null;
    }
    return readPersistedAuthSession(app.getPath('userData'));
  });

  ipcMain.handle('auth-session:set', function (event, sessionObj) {
    if (!isTrustedIpcEvent(event)) {
      return { ok: false, error: 'untrusted_origin' };
    }
    return persistAuthSession(app.getPath('userData'), sessionObj);
  });

  app.whenReady().then(async function () {
    const port = await startServer(DIST_DIR, PORT);
    const localLoopbackOrigin = 'http://127.0.0.1:' + port;
    allowedOrigin = 'https://' + OFFICIAL_AUTH_DOMAIN;

    if (session && session.defaultSession && session.defaultSession.protocol) {
      session.defaultSession.protocol.handle('https', function (request) {
        let parsedUrl;
        try {
          parsedUrl = new URL(request.url);
        } catch (e) {
          return net.fetch(request, { bypassCustomProtocolHandlers: true });
        }
        const host = parsedUrl.hostname.toLowerCase();
        const pathname = parsedUrl.pathname || '/';
        const isFirebaseReservedPath =
          pathname.startsWith('/__/auth/') || pathname.startsWith('/__/firebase/');
        if (host === OFFICIAL_AUTH_DOMAIN && !isFirebaseReservedPath) {
          const localUrl = localLoopbackOrigin + pathname + (parsedUrl.search || '');
          return net.fetch(localUrl, { bypassCustomProtocolHandlers: true });
        }
        return net.fetch(request, { bypassCustomProtocolHandlers: true });
      });
    }

    const initialIconId = readPersistedAppIcon(app.getPath('userData'));
    const initialIconImage = loadWindowIcon(initialIconId);
    activeWindowIconId = initialIconImage ? initialIconId : null;

    win = new BrowserWindow({
      width: 1280,
      height: 820,
      minWidth: 900,
      minHeight: 600,
      backgroundColor: '#181817',
      autoHideMenuBar: true,
      title: ${JSON.stringify(safeAppName)},
      icon: initialIconImage || undefined,
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    if (initialIconImage) {
      win.setIcon(initialIconImage);
    }
    win.setMenuBarVisibility(false);
    win.webContents.setWindowOpenHandler(function (details) {
      if (isOAuthPopupUrl(details.url)) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 520,
            height: 680,
            autoHideMenuBar: true,
            parent: win || undefined,
            modal: false,
            icon: initialIconImage || undefined,
            webPreferences: {
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
            },
          },
        };
      }
      if (/^https?:/i.test(details.url) && !details.url.startsWith(allowedOrigin)) {
        shell.openExternal(details.url);
      }
      return { action: 'deny' };
    });
    win.loadURL(allowedOrigin + '/');
  });

  app.on('window-all-closed', function () {
    app.quit();
  });
}
`;
}

export const DEFAULT_ELECTRON_VERSION = '35.0.0';
export const DEFAULT_ELECTRON_BUILDER_VERSION = '26.0.12';

export function buildElectronPackageJson({
  appSlug,
  appName,
  appId,
  version,
  owner,
  electronVersion = DEFAULT_ELECTRON_VERSION,
  electronBuilderVersion = DEFAULT_ELECTRON_BUILDER_VERSION,
}) {
  const defaultEntry = APP_ICON_MANIFEST.find((entry) => entry.id === DEFAULT_APP_ICON_ID);
  const winDefaultIcon = defaultEntry ? `dist/${defaultEntry.imagePath}` : 'dist/app-icons/white-king.png';

  return {
    name: String(appSlug || 'crownline-chess').toLowerCase(),
    productName: appName || 'Crownline Chess',
    version: version || '0.0.0',
    description: appName || 'Crownline Chess',
    author: owner || 'Crownline Chess',
    main: 'main.cjs',
    devDependencies: {
      electron: electronVersion,
      'electron-builder': electronBuilderVersion,
    },
    build: {
      appId: appId || 'com.minztogether.crownlinechess',
      productName: appName || 'Crownline Chess',
      directories: { output: 'release' },
      files: ['main.cjs', 'preload.cjs', 'server.cjs', 'icon-manager.cjs', 'dist/**/*'],
      win: {
        icon: winDefaultIcon,
        target: [
          { target: 'nsis', arch: ['x64'] },
          { target: 'portable', arch: ['x64'] },
        ],
      },
      nsis: {
        oneClick: false,
        allowToChangeInstallationDirectory: true,
        artifactName: `${appSlug || 'Crownline-Chess'}-\${version}-Windows-x64-Setup.\${ext}`,
      },
      portable: {
        artifactName: `${appSlug || 'Crownline-Chess'}-\${version}-Windows-x64-Portable.\${ext}`,
      },
    },
  };
}

export function buildElectronPackageLockJson({
  appSlug,
  version,
  electronVersion = DEFAULT_ELECTRON_VERSION,
  electronBuilderVersion = DEFAULT_ELECTRON_BUILDER_VERSION,
}) {
  const pkgName = String(appSlug || 'crownline-chess').toLowerCase();
  const safeVersion = version || '0.0.0';
  const canonical = loadCanonicalElectronLockfile();
  const canonicalElectronVersion = canonical.packages?.['node_modules/electron']?.version;
  const canonicalBuilderVersion = canonical.packages?.['node_modules/electron-builder']?.version;

  if (
    electronVersion === canonicalElectronVersion &&
    electronBuilderVersion === canonicalBuilderVersion
  ) {
    canonical.name = pkgName;
    canonical.version = safeVersion;
    canonical.packages[''] = {
      name: pkgName,
      version: safeVersion,
      devDependencies: {
        electron: electronVersion,
        'electron-builder': electronBuilderVersion,
      },
    };
    return canonical;
  }

  // When non-default Electron versions are requested, resolve a real lockfile via npm in a clean temp directory
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crownline-electron-lock-'));
  try {
    fs.writeFileSync(
      path.join(tmpDir, 'package.json'),
      JSON.stringify(
        {
          name: pkgName,
          version: safeVersion,
          devDependencies: {
            electron: electronVersion,
            'electron-builder': electronBuilderVersion,
          },
        },
        null,
        2
      ) + '\n',
      'utf8'
    );
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    execFileSync(
      npmCmd,
      ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund'],
      { cwd: tmpDir, stdio: 'pipe' }
    );
    return JSON.parse(fs.readFileSync(path.join(tmpDir, 'package-lock.json'), 'utf8'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export function configureWindowsShell({
  shellDir,
  distDir,
  appSlug = process.env.APP_SLUG || 'Crownline-Chess',
  appName = process.env.APP_NAME || 'Crownline Chess',
  appId = process.env.APP_ID || 'com.minztogether.crownlinechess',
  version = process.env.VERSION || '0.0.0',
  owner = process.env.OWNER || 'Crownline Chess',
  authDomain = process.env.AUTH_DOMAIN || DEFAULT_FIREBASE_AUTH_DOMAIN,
  electronVersion = process.env.ELECTRON_VERSION || DEFAULT_ELECTRON_VERSION,
  electronBuilderVersion = process.env.ELECTRON_BUILDER_VERSION || DEFAULT_ELECTRON_BUILDER_VERSION,
}) {
  const resolvedShellDir = path.resolve(shellDir);
  const resolvedDistDir = path.resolve(distDir);
  const safeAuthDomain = String(authDomain || DEFAULT_FIREBASE_AUTH_DOMAIN).trim().toLowerCase();

  if (!fs.existsSync(resolvedDistDir)) {
    throw new Error(`dist directory not found: ${resolvedDistDir}`);
  }

  for (const entry of APP_ICON_MANIFEST) {
    const assetPath = resolveConfined(resolvedDistDir, entry.imagePath);
    if (!fs.existsSync(assetPath)) {
      throw new Error(`Missing icon asset in dist for "${entry.id}": ${assetPath}`);
    }
  }

  fs.mkdirSync(resolvedShellDir, { recursive: true });
  const targetDistDir = resolveConfined(resolvedShellDir, 'dist');
  if (path.resolve(targetDistDir) !== resolvedDistDir) {
    fs.cpSync(resolvedDistDir, targetDistDir, { recursive: true, force: true });
  }

  fs.writeFileSync(resolveConfined(resolvedShellDir, 'server.cjs'), generateServerCjs(), 'utf8');
  fs.writeFileSync(
    resolveConfined(resolvedShellDir, 'icon-manager.cjs'),
    generateIconManagerCjs(APP_ICON_MANIFEST),
    'utf8'
  );
  fs.writeFileSync(resolveConfined(resolvedShellDir, 'preload.cjs'), generatePreloadCjs(), 'utf8');
  fs.writeFileSync(
    resolveConfined(resolvedShellDir, 'main.cjs'),
    generateMainCjs({ appId, appName, authDomain: safeAuthDomain }),
    'utf8'
  );
  fs.writeFileSync(
    resolveConfined(resolvedShellDir, 'package.json'),
    JSON.stringify(
      buildElectronPackageJson({
        appSlug,
        appName,
        appId,
        version,
        owner,
        electronVersion,
        electronBuilderVersion,
      }),
      null,
      2
    ) + '\n',
    'utf8'
  );
  fs.writeFileSync(
    resolveConfined(resolvedShellDir, 'package-lock.json'),
    JSON.stringify(
      buildElectronPackageLockJson({
        appSlug,
        version,
        electronVersion,
        electronBuilderVersion,
      }),
      null,
      2
    ) + '\n',
    'utf8'
  );
  fs.writeFileSync(
    resolveConfined(resolvedShellDir, 'build-metadata.json'),
    JSON.stringify(
      {
        appSlug,
        appName,
        appId,
        version,
        owner,
        authDomain: safeAuthDomain,
        electronVersion,
        electronBuilderVersion,
        iconCount: APP_ICON_MANIFEST.length,
      },
      null,
      2
    ) + '\n',
    'utf8'
  );

  return {
    shellDir: resolvedShellDir,
    iconCount: APP_ICON_MANIFEST.length,
    authDomain: safeAuthDomain,
  };
}

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === '--shell-dir') args.shellDir = argv[++i];
    else if (key === '--dist-dir') args.distDir = argv[++i];
    else if (key === '--app-slug') args.appSlug = argv[++i];
    else if (key === '--app-name') args.appName = argv[++i];
    else if (key === '--app-id') args.appId = argv[++i];
    else if (key === '--version') args.version = argv[++i];
    else if (key === '--owner') args.owner = argv[++i];
    else if (key === '--auth-domain') args.authDomain = argv[++i];
  }
  return args;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cli = parseCliArgs(process.argv.slice(2));
  if (!cli.shellDir || !cli.distDir) {
    console.error('Usage: node configure-windows-shell.mjs --shell-dir <dir> --dist-dir <dir>');
    process.exit(1);
  }
  const result = configureWindowsShell(cli);
  console.log(
    `Configured Windows Electron shell (${result.iconCount} icons, authDomain=${result.authDomain}) at ${result.shellDir}`
  );
}
