#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { APP_ICON_MANIFEST, DEFAULT_APP_ICON_ID } from './app-icon-manifest.mjs';

const VALID_APP_ID_RE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;
const STOCK_MIPMAP_DIRS = [
  'mipmap-mdpi',
  'mipmap-hdpi',
  'mipmap-xhdpi',
  'mipmap-xxhdpi',
  'mipmap-xxxhdpi',
  'mipmap-anydpi-v26',
];

function resolveConfined(baseDir, relativePath) {
  const base = path.resolve(baseDir);
  const target = path.resolve(base, relativePath);
  if (target !== base && !target.startsWith(base + path.sep)) {
    throw new Error(`Path escapes base directory: ${relativePath}`);
  }
  return target;
}

function buildAdaptiveIconXml(tone, artDrawableName) {
  const bgColor =
    tone === 'black'
      ? 'crownline_icon_bg_black'
      : tone === 'pastel'
        ? 'crownline_icon_bg_pastel'
        : 'crownline_icon_bg_white';
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">',
    `    <background android:drawable="@color/${bgColor}" />`,
    `    <foreground android:drawable="@drawable/${artDrawableName}" />`,
    '</adaptive-icon>',
    '',
  ].join('\n');
}

function buildIconColorsXml() {
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<resources>',
    '    <color name="crownline_icon_bg_white">#D8DCE6</color>',
    '    <color name="crownline_icon_bg_black">#2A2F3B</color>',
    '    <color name="crownline_icon_bg_pastel">#1A162B</color>',
    '</resources>',
    '',
  ].join('\n');
}

export function buildActivityAliasesXml(manifest = APP_ICON_MANIFEST) {
  return manifest
    .map((entry) => {
      const enabled = entry.id === DEFAULT_APP_ICON_ID ? 'true' : 'false';
      return [
        `        <activity-alias`,
        `            android:name="${entry.androidAlias}"`,
        `            android:enabled="${enabled}"`,
        `            android:exported="true"`,
        `            android:icon="@mipmap/${entry.androidResourceName}"`,
        `            android:roundIcon="@mipmap/${entry.androidResourceName}"`,
        `            android:label="@string/app_name"`,
        `            android:targetActivity=".MainActivity">`,
        `            <intent-filter>`,
        `                <action android:name="android.intent.action.MAIN" />`,
        `                <category android:name="android.intent.category.LAUNCHER" />`,
        `            </intent-filter>`,
        `        </activity-alias>`,
      ].join('\n');
    })
    .join('\n\n');
}

export function transformAndroidManifest(manifestXml, manifest = APP_ICON_MANIFEST) {
  const START_MARKER = '<!-- CROWNLINE_APP_ICON_ALIASES_START -->';
  const END_MARKER = '<!-- CROWNLINE_APP_ICON_ALIASES_END -->';

  let updated = manifestXml.replace(
    new RegExp(`\\s*${START_MARKER}[\\s\\S]*?${END_MARKER}\\s*`, 'g'),
    '\n'
  );

  const mainActivityRe = /(<activity\b[^>]*android:name="[^"]*MainActivity"[^>]*>)([\s\S]*?)(<\/activity>)/;
  const match = updated.match(mainActivityRe);
  if (!match) {
    throw new Error('Could not find MainActivity declaration in AndroidManifest.xml');
  }

  const [fullActivityBlock, openTag, innerBody, closeTag] = match;
  const launcherFilterRe =
    /\s*<intent-filter\b[^>]*>[\s\S]*?android\.intent\.action\.MAIN[\s\S]*?android\.intent\.category\.LAUNCHER[\s\S]*?<\/intent-filter>\s*/g;
  const cleanedInnerBody = innerBody.replace(launcherFilterRe, '\n        ');

  const aliasBlock = [
    '',
    `        ${START_MARKER}`,
    buildActivityAliasesXml(manifest),
    `        ${END_MARKER}`,
  ].join('\n');

  const replacement = `${openTag}${cleanedInnerBody}${closeTag}${aliasBlock}`;
  updated = updated.replace(fullActivityBlock, replacement);

  return updated;
}

export function generateAppIconManagerJava(appId, manifest = APP_ICON_MANIFEST) {
  if (!VALID_APP_ID_RE.test(appId)) {
    throw new Error(`Invalid Android applicationId: ${appId}`);
  }

  const putLines = manifest
    .map((entry) => `        map.put("${entry.id}", "${entry.androidAlias}");`)
    .join('\n');

  return `package ${appId};

import android.content.ComponentName;
import android.content.Context;
import android.content.pm.PackageManager;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

public final class AppIconManager {

    public static final String DEFAULT_ICON_ID = "${DEFAULT_APP_ICON_ID}";

    private static final Map<String, String> ALIAS_BY_ICON_ID;

    static {
        Map<String, String> map = new LinkedHashMap<>();
${putLines}
        ALIAS_BY_ICON_ID = Collections.unmodifiableMap(map);
    }

    private AppIconManager() {
    }

    private static boolean isEffectivelyEnabled(
        PackageManager pm,
        ComponentName component,
        boolean isDefaultAlias
    ) {
        int state = pm.getComponentEnabledSetting(component);
        if (state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
            return true;
        }
        if (state == PackageManager.COMPONENT_ENABLED_STATE_DISABLED) {
            return false;
        }
        return isDefaultAlias;
    }

    public static String getActiveIconId(Context context) {
        if (context == null) {
            return DEFAULT_ICON_ID;
        }
        Context appContext = context.getApplicationContext();
        PackageManager pm = appContext.getPackageManager();
        String packageName = appContext.getPackageName();

        for (Map.Entry<String, String> entry : ALIAS_BY_ICON_ID.entrySet()) {
            ComponentName cn = new ComponentName(packageName, packageName + entry.getValue());
            boolean isDefault = DEFAULT_ICON_ID.equals(entry.getKey());
            if (isEffectivelyEnabled(pm, cn, isDefault)) {
                return entry.getKey();
            }
        }
        return DEFAULT_ICON_ID;
    }

    public static synchronized boolean applyAppIcon(Context context, String iconId) {
        if (context == null || iconId == null || !ALIAS_BY_ICON_ID.containsKey(iconId)) {
            return false;
        }

        Context appContext = context.getApplicationContext();
        PackageManager pm = appContext.getPackageManager();
        String packageName = appContext.getPackageName();

        String targetSuffix = ALIAS_BY_ICON_ID.get(iconId);
        ComponentName targetComponent = new ComponentName(packageName, packageName + targetSuffix);
        boolean isDefaultTarget = DEFAULT_ICON_ID.equals(iconId);

        boolean alreadyMatches = isEffectivelyEnabled(pm, targetComponent, isDefaultTarget);
        if (alreadyMatches) {
            for (Map.Entry<String, String> entry : ALIAS_BY_ICON_ID.entrySet()) {
                if (entry.getKey().equals(iconId)) {
                    continue;
                }
                ComponentName otherCn = new ComponentName(packageName, packageName + entry.getValue());
                boolean otherDefault = DEFAULT_ICON_ID.equals(entry.getKey());
                if (isEffectivelyEnabled(pm, otherCn, otherDefault)) {
                    alreadyMatches = false;
                    break;
                }
            }
        }

        if (alreadyMatches) {
            return true;
        }

        pm.setComponentEnabledSetting(
            targetComponent,
            PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
            PackageManager.DONT_KILL_APP
        );

        for (Map.Entry<String, String> entry : ALIAS_BY_ICON_ID.entrySet()) {
            String otherId = entry.getKey();
            if (otherId.equals(iconId)) {
                continue;
            }
            ComponentName otherCn = new ComponentName(packageName, packageName + entry.getValue());
            boolean otherDefault = DEFAULT_ICON_ID.equals(otherId);
            if (isEffectivelyEnabled(pm, otherCn, otherDefault)) {
                pm.setComponentEnabledSetting(
                    otherCn,
                    PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                    PackageManager.DONT_KILL_APP
                );
            }
        }

        return true;
    }
}
`;
}

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const FIREBASE_CONFIG_PATH = path.resolve(SCRIPT_DIR, '..', '..', 'firebase-applet-config.json');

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

export function generateMainActivityJava(appId, authDomain = DEFAULT_FIREBASE_AUTH_DOMAIN) {
  if (!VALID_APP_ID_RE.test(appId)) {
    throw new Error(`Invalid Android applicationId: ${appId}`);
  }
  const safeAuthDomain = String(authDomain || DEFAULT_FIREBASE_AUTH_DOMAIN).trim().toLowerCase();

  return `package ${appId};

import android.accounts.AccountManager;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.os.Message;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private static final String JS_BRIDGE_NAME = "CrownlineAndroidIcon";
    private static final String AUTH_PREFS_NAME = "crownline_native_auth_prefs";
    private static final String AUTH_PREFS_KEY = "persisted_auth_account_json";
    private static final String GMS_PACKAGE_NAME = "com.google.android.gms";
    private static final String ACTION_CHOOSE_ACCOUNT_USERTILE =
        "com.google.android.gms.common.account.CHOOSE_ACCOUNT_USERTILE";
    private static final String ACTION_CHOOSE_ACCOUNT =
        "com.google.android.gms.common.account.CHOOSE_ACCOUNT";
    private static final int RC_CHOOSE_GOOGLE_ACCOUNT = 9401;
    public static final String OFFICIAL_FIREBASE_AUTH_DOMAIN = ${JSON.stringify(safeAuthDomain)};

    private static String sanitizeWebViewUserAgent(String rawUa) {
        if (rawUa == null || rawUa.isEmpty()) {
            return rawUa;
        }
        return rawUa
            .replace("; wv)", ")")
            .replace("; wv;", ";")
            .replaceAll("\\\\s*Version/[0-9.]+", "")
            .trim();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private static void configureWebViewForFirebaseAuth(WebView webView) {
        if (webView == null) {
            return;
        }
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(true);
        String cleanUa = sanitizeWebViewUserAgent(settings.getUserAgentString());
        if (cleanUa != null && !cleanUa.isEmpty()) {
            settings.setUserAgentString(cleanUa);
        }
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);
    }

    private static boolean isPassthroughAuthRequest(Uri uri) {
        if (uri == null) {
            return false;
        }
        String path = uri.getPath();
        if (path != null && (path.startsWith("/__/auth/") || path.startsWith("/__/firebase/"))) {
            return true;
        }
        String host = uri.getHost();
        if (host == null) {
            return false;
        }
        String lowerHost = host.toLowerCase();
        return !lowerHost.equals(OFFICIAL_FIREBASE_AUTH_DOMAIN) && !lowerHost.equals("localhost");
    }

    private static boolean isInAppOAuthNavigation(Uri uri) {
        if (uri == null) {
            return false;
        }
        String host = uri.getHost();
        String path = uri.getPath();
        if (host == null) {
            return false;
        }
        String lowerHost = host.toLowerCase();
        if (lowerHost.equals(OFFICIAL_FIREBASE_AUTH_DOMAIN) || lowerHost.endsWith(".firebaseapp.com") || lowerHost.endsWith(".web.app")) {
            return path != null && (path.startsWith("/__/auth/") || path.startsWith("/__/firebase/"));
        }
        return lowerHost.equals("accounts.google.com")
            || lowerHost.endsWith(".google.com")
            || lowerHost.endsWith(".googleapis.com")
            || lowerHost.endsWith(".gstatic.com");
    }

    private static String formatDisplayNameFromEmail(String email) {
        if (email == null) {
            return "Player";
        }
        String localPart = email.split("@")[0].trim();
        if (localPart.isEmpty()) {
            return "Player";
        }
        String[] tokens = localPart.split("[._+-]+");
        StringBuilder sb = new StringBuilder();
        for (String token : tokens) {
            if (token == null || token.isEmpty()) {
                continue;
            }
            if (sb.length() > 0) {
                sb.append(' ');
            }
            if (token.length() == 1) {
                sb.append(token.toUpperCase());
            } else {
                sb.append(Character.toUpperCase(token.charAt(0)))
                  .append(token.substring(1));
            }
        }
        return sb.length() > 0 ? sb.toString() : localPart;
    }

    private static void applyGmsAccountPickerExtras(Intent intent, String callerPackage) {
        String[] googleTypes = new String[]{"com.google"};
        intent.putExtra(AccountManager.KEY_ACCOUNT_TYPES, googleTypes);
        intent.putExtra("allowableAccountTypes", googleTypes);
        intent.putExtra("alwaysPromptForAccount", true);
        intent.putExtra("setGmsCoreAccount", false);
        intent.putExtra("overrideTheme", 0);
        intent.putExtra("overrideCustomTheme", 0);
        if (callerPackage != null && !callerPackage.isEmpty()) {
            intent.putExtra("realClientPackage", callerPackage);
        }
    }

    private Intent buildGoogleAccountPickerIntent() {
        String callerPkg = getPackageName();
        try {
            Intent userTileIntent = new Intent(ACTION_CHOOSE_ACCOUNT_USERTILE);
            userTileIntent.setPackage(GMS_PACKAGE_NAME);
            applyGmsAccountPickerExtras(userTileIntent, callerPkg);
            if (userTileIntent.resolveActivity(getPackageManager()) != null) {
                return userTileIntent;
            }
        } catch (Exception ignored) {
        }

        try {
            Intent gmsChooseIntent = new Intent(ACTION_CHOOSE_ACCOUNT);
            gmsChooseIntent.setPackage(GMS_PACKAGE_NAME);
            applyGmsAccountPickerExtras(gmsChooseIntent, callerPkg);
            if (gmsChooseIntent.resolveActivity(getPackageManager()) != null) {
                return gmsChooseIntent;
            }
        } catch (Exception ignored) {
        }

        Intent fallbackIntent = AccountManager.newChooseAccountIntent(
            null,
            null,
            new String[]{"com.google"},
            null,
            null,
            null,
            null
        );
        applyGmsAccountPickerExtras(fallbackIntent, callerPkg);
        return fallbackIntent;
    }

    private void dispatchNativeGoogleAuthPayload(final String payloadJson) {
        runOnUiThread(() -> {
            if (isFinishing() || isDestroyed() || getBridge() == null || getBridge().getWebView() == null) {
                return;
            }
            final WebView webView = getBridge().getWebView();
            final String quoted = JSONObject.quote(payloadJson != null ? payloadJson : "{}");
            final String script =
                "if (typeof window.__crownlineOnNativeGoogleAuth === 'function') {" +
                "  window.__crownlineOnNativeGoogleAuth(" + quoted + ");" +
                "}";
            webView.post(() -> {
                if (!isFinishing() && !isDestroyed()) {
                    try {
                        webView.evaluateJavascript(script, null);
                    } catch (Exception ignored) {
                    }
                }
            });
        });
    }

    private boolean launchNativeGoogleAccountPicker() {
        try {
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed()) {
                    return;
                }
                try {
                    Intent intent = buildGoogleAccountPickerIntent();
                    startActivityForResult(intent, RC_CHOOSE_GOOGLE_ACCOUNT);
                } catch (Exception e) {
                    try {
                        JSONObject err = new JSONObject();
                        err.put("ok", false);
                        err.put("error", e.getMessage() != null ? e.getMessage() : "picker_launch_failed");
                        dispatchNativeGoogleAuthPayload(err.toString());
                    } catch (Exception ignored) {
                    }
                }
            });
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == RC_CHOOSE_GOOGLE_ACCOUNT) {
            try {
                if (resultCode == Activity.RESULT_OK && data != null) {
                    String email = data.getStringExtra(AccountManager.KEY_ACCOUNT_NAME);
                    if (email != null && !email.trim().isEmpty()) {
                        String cleanEmail = email.trim();
                        String displayName = formatDisplayNameFromEmail(cleanEmail);
                        JSONObject res = new JSONObject();
                        res.put("ok", true);
                        res.put("email", cleanEmail);
                        res.put("displayName", displayName);
                        res.put("providerId", "device-google");
                        res.put("emailVerified", true);
                        res.put("lastSignedInAt", System.currentTimeMillis());
                        dispatchNativeGoogleAuthPayload(res.toString());
                        return;
                    }
                }
                JSONObject cancelled = new JSONObject();
                cancelled.put("ok", false);
                cancelled.put("cancelled", true);
                dispatchNativeGoogleAuthPayload(cancelled.toString());
            } catch (Exception e) {
                dispatchNativeGoogleAuthPayload("{\\"ok\\":false,\\"error\\":\\"activity_result_error\\"}");
            }
        }
    }

    @Override
    public void onPause() {
        try {
            CookieManager.getInstance().flush();
        } catch (Exception ignored) {
        }
        super.onPause();
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (getBridge() != null && getBridge().getWebView() != null) {
            final WebView mainWebView = getBridge().getWebView();
            configureWebViewForFirebaseAuth(mainWebView);

            mainWebView.addJavascriptInterface(
                new AppIconJsBridge(this),
                JS_BRIDGE_NAME
            );

            getBridge().setWebViewClient(new BridgeWebViewClient(getBridge()) {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    if (request != null && isPassthroughAuthRequest(request.getUrl())) {
                        return null;
                    }
                    return super.shouldInterceptRequest(view, request);
                }

                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    if (request != null && isInAppOAuthNavigation(request.getUrl())) {
                        return false;
                    }
                    try {
                        return super.shouldOverrideUrlLoading(view, request);
                    } catch (Exception e) {
                        return true;
                    }
                }
            });

            mainWebView.setWebChromeClient(new BridgeWebChromeClient(getBridge()) {
                @Override
                public boolean onCreateWindow(
                    WebView view,
                    boolean isDialog,
                    boolean isUserGesture,
                    Message resultMsg
                ) {
                    if (resultMsg == null || !(resultMsg.obj instanceof WebView.WebViewTransport)) {
                        return false;
                    }
                    if (isFinishing() || isDestroyed()) {
                        return false;
                    }
                    final Dialog oauthDialog = new Dialog(
                        MainActivity.this,
                        android.R.style.Theme_DeviceDefault_NoActionBar
                    );
                    final WebView popupWebView = new WebView(MainActivity.this);
                    configureWebViewForFirebaseAuth(popupWebView);
                    popupWebView.getSettings().setSupportMultipleWindows(false);

                    popupWebView.setLayoutParams(
                        new ViewGroup.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT
                        )
                    );

                    final boolean[] popupCleanedUp = new boolean[]{false};
                    final Runnable cleanupPopupWebView = () -> {
                        if (popupCleanedUp[0]) {
                            return;
                        }
                        popupCleanedUp[0] = true;
                        try {
                            if (popupWebView.getParent() instanceof ViewGroup) {
                                ((ViewGroup) popupWebView.getParent()).removeView(popupWebView);
                            }
                        } catch (Exception ignored) {
                        }
                        try {
                            popupWebView.stopLoading();
                            popupWebView.setWebChromeClient(null);
                            popupWebView.setWebViewClient(new WebViewClient());
                        } catch (Exception ignored) {
                        }
                        mainWebView.post(() -> {
                            try {
                                popupWebView.destroy();
                            } catch (Exception ignored) {
                            }
                        });
                    };

                    popupWebView.setWebViewClient(new WebViewClient() {
                        @Override
                        public boolean shouldOverrideUrlLoading(WebView popup, WebResourceRequest request) {
                            return false;
                        }
                    });

                    popupWebView.setWebChromeClient(new WebChromeClient() {
                        @Override
                        public void onCloseWindow(WebView window) {
                            try {
                                CookieManager.getInstance().flush();
                            } catch (Exception ignored) {
                            }
                            try {
                                if (!isFinishing() && !isDestroyed() && oauthDialog.isShowing()) {
                                    oauthDialog.dismiss();
                                }
                            } catch (Exception ignored) {
                            }
                            cleanupPopupWebView.run();
                        }
                    });

                    oauthDialog.setContentView(popupWebView);
                    oauthDialog.setCancelable(true);
                    oauthDialog.setOnDismissListener(d -> cleanupPopupWebView.run());
                    if (!isFinishing() && !isDestroyed()) {
                        oauthDialog.show();
                    }

                    WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                    transport.setWebView(popupWebView);
                    resultMsg.sendToTarget();
                    return true;
                }
            });
        }
    }

    private static final class AppIconJsBridge {
        private final MainActivity activity;
        private final Context appContext;

        AppIconJsBridge(MainActivity activity) {
            this.activity = activity;
            this.appContext = activity.getApplicationContext();
        }

        @JavascriptInterface
        public boolean setAppIcon(String iconId) {
            return AppIconManager.applyAppIcon(appContext, iconId);
        }

        @JavascriptInterface
        public String getActiveAppIcon() {
            return AppIconManager.getActiveIconId(appContext);
        }

        @JavascriptInterface
        public String getPersistedAuthAccount() {
            try {
                SharedPreferences prefs = appContext.getSharedPreferences(AUTH_PREFS_NAME, Context.MODE_PRIVATE);
                return prefs.getString(AUTH_PREFS_KEY, "");
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public boolean setPersistedAuthAccount(String accountJson) {
            if (accountJson == null) {
                return false;
            }
            try {
                SharedPreferences prefs = appContext.getSharedPreferences(AUTH_PREFS_NAME, Context.MODE_PRIVATE);
                return prefs.edit().putString(AUTH_PREFS_KEY, accountJson).commit();
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean clearPersistedAuthAccount() {
            try {
                SharedPreferences prefs = appContext.getSharedPreferences(AUTH_PREFS_NAME, Context.MODE_PRIVATE);
                return prefs.edit().remove(AUTH_PREFS_KEY).commit();
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean requestNativeGoogleSignIn() {
            return activity.launchNativeGoogleAccountPicker();
        }
    }
}
`;
}

function patchCapacitorConfigAuthDomain(configPath, authDomain) {
  if (!fs.existsSync(configPath)) return;
  try {
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    parsed.server = {
      ...(parsed.server && typeof parsed.server === 'object' ? parsed.server : {}),
      hostname: authDomain,
      androidScheme: 'https',
    };
    fs.writeFileSync(configPath, JSON.stringify(parsed, null, 2) + '\n', 'utf8');
  } catch {
    // Ignore malformed optional config files
  }
}

export function configureAndroidIcons({
  androidDir,
  distDir,
  appId,
  authDomain = DEFAULT_FIREBASE_AUTH_DOMAIN,
}) {
  if (!VALID_APP_ID_RE.test(appId)) {
    throw new Error(`Invalid Android applicationId: ${appId}`);
  }
  const safeAuthDomain = String(authDomain || DEFAULT_FIREBASE_AUTH_DOMAIN).trim().toLowerCase();

  const resolvedAndroidDir = path.resolve(androidDir);
  const resolvedDistDir = path.resolve(distDir);
  const appMainDir = resolveConfined(resolvedAndroidDir, path.join('app', 'src', 'main'));
  const resDir = resolveConfined(appMainDir, 'res');
  const drawableNodpiDir = resolveConfined(resDir, 'drawable-nodpi');
  const mipmapXxxhdpiDir = resolveConfined(resDir, 'mipmap-xxxhdpi');
  const mipmapAnydpiDir = resolveConfined(resDir, 'mipmap-anydpi-v26');
  const valuesDir = resolveConfined(resDir, 'values');

  patchCapacitorConfigAuthDomain(
    path.join(path.dirname(resolvedAndroidDir), 'capacitor.config.json'),
    safeAuthDomain
  );
  patchCapacitorConfigAuthDomain(
    resolveConfined(appMainDir, path.join('assets', 'capacitor.config.json')),
    safeAuthDomain
  );

  for (const dirName of STOCK_MIPMAP_DIRS) {
    const dirPath = resolveConfined(resDir, dirName);
    if (!fs.existsSync(dirPath)) continue;
    for (const fileName of fs.readdirSync(dirPath)) {
      if (fileName.startsWith('ic_launcher')) {
        fs.unlinkSync(path.join(dirPath, fileName));
      }
    }
  }

  fs.mkdirSync(drawableNodpiDir, { recursive: true });
  fs.mkdirSync(mipmapXxxhdpiDir, { recursive: true });
  fs.mkdirSync(mipmapAnydpiDir, { recursive: true });
  fs.mkdirSync(valuesDir, { recursive: true });

  fs.writeFileSync(
    resolveConfined(valuesDir, 'crownline_icon_colors.xml'),
    buildIconColorsXml(),
    'utf8'
  );

  for (const entry of APP_ICON_MANIFEST) {
    const sourcePng = resolveConfined(resolvedDistDir, entry.imagePath);
    if (!fs.existsSync(sourcePng)) {
      throw new Error(`Missing source PNG for Android icon "${entry.id}": ${sourcePng}`);
    }

    const artDrawableName = `${entry.androidResourceName}_art`;
    fs.copyFileSync(sourcePng, resolveConfined(drawableNodpiDir, `${artDrawableName}.png`));
    fs.copyFileSync(
      sourcePng,
      resolveConfined(mipmapXxxhdpiDir, `${entry.androidResourceName}.png`)
    );
    fs.writeFileSync(
      resolveConfined(mipmapAnydpiDir, `${entry.androidResourceName}.xml`),
      buildAdaptiveIconXml(entry.tone, artDrawableName),
      'utf8'
    );

    if (entry.id === DEFAULT_APP_ICON_ID) {
      fs.copyFileSync(sourcePng, resolveConfined(mipmapXxxhdpiDir, 'ic_launcher.png'));
      fs.copyFileSync(sourcePng, resolveConfined(mipmapXxxhdpiDir, 'ic_launcher_round.png'));
      const defaultAdaptiveXml = buildAdaptiveIconXml(entry.tone, artDrawableName);
      fs.writeFileSync(resolveConfined(mipmapAnydpiDir, 'ic_launcher.xml'), defaultAdaptiveXml, 'utf8');
      fs.writeFileSync(
        resolveConfined(mipmapAnydpiDir, 'ic_launcher_round.xml'),
        defaultAdaptiveXml,
        'utf8'
      );
    }
  }

  const manifestPath = resolveConfined(appMainDir, 'AndroidManifest.xml');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`AndroidManifest.xml not found at ${manifestPath}`);
  }
  const originalManifest = fs.readFileSync(manifestPath, 'utf8');
  const patchedManifest = transformAndroidManifest(originalManifest, APP_ICON_MANIFEST);
  fs.writeFileSync(manifestPath, patchedManifest, 'utf8');

  const javaPackagePath = path.join('java', ...appId.split('.'));
  const javaDir = resolveConfined(appMainDir, javaPackagePath);
  fs.mkdirSync(javaDir, { recursive: true });

  fs.writeFileSync(
    resolveConfined(javaDir, 'AppIconManager.java'),
    generateAppIconManagerJava(appId, APP_ICON_MANIFEST),
    'utf8'
  );
  fs.writeFileSync(
    resolveConfined(javaDir, 'MainActivity.java'),
    generateMainActivityJava(appId, safeAuthDomain),
    'utf8'
  );

  const proguardPath = resolveConfined(resolvedAndroidDir, path.join('app', 'proguard-rules.pro'));
  const keepRule = [
    '',
    '# Preserve Crownline Chess native App Icon JS bridge',
    `-keepclassmembers class ${appId}.MainActivity$AppIconJsBridge {`,
    '    @android.webkit.JavascriptInterface <methods>;',
    '}',
    '',
  ].join('\n');
  const existingProguard = fs.existsSync(proguardPath) ? fs.readFileSync(proguardPath, 'utf8') : '';
  if (!existingProguard.includes('MainActivity$AppIconJsBridge')) {
    fs.writeFileSync(proguardPath, existingProguard + keepRule, 'utf8');
  }

  return {
    iconCount: APP_ICON_MANIFEST.length,
    manifestPath,
    javaDir,
    authDomain: safeAuthDomain,
  };
}

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === '--android-dir') args.androidDir = argv[++i];
    else if (key === '--dist-dir') args.distDir = argv[++i];
    else if (key === '--app-id') args.appId = argv[++i];
    else if (key === '--auth-domain') args.authDomain = argv[++i];
  }
  return args;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { androidDir, distDir, appId, authDomain } = parseCliArgs(process.argv.slice(2));
  if (!androidDir || !distDir || !appId) {
    console.error(
      'Usage: node configure-android-icons.mjs --android-dir <dir> --dist-dir <dir> --app-id <id> [--auth-domain <domain>]'
    );
    process.exit(1);
  }
  const result = configureAndroidIcons({ androidDir, distDir, appId, authDomain });
  console.log(
    `Configured ${result.iconCount} Android <activity-alias> icons (authDomain=${result.authDomain}) at ${result.manifestPath}`
  );
}
