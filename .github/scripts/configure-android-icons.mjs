#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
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
  const bgColor = tone === 'black' ? 'crownline_icon_bg_black' : 'crownline_icon_bg_white';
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

/**
 * Removes the MAIN/LAUNCHER intent-filter from .MainActivity and injects
 * the 12 <activity-alias> launcher entries right after </activity>.
 * Idempotent: strips any previously injected Crownline alias block first.
 */
export function transformAndroidManifest(manifestXml, manifest = APP_ICON_MANIFEST) {
  const START_MARKER = '<!-- CROWNLINE_APP_ICON_ALIASES_START -->';
  const END_MARKER = '<!-- CROWNLINE_APP_ICON_ALIASES_END -->';

  let updated = manifestXml.replace(
    new RegExp(`\\s*${START_MARKER}[\\s\\S]*?${END_MARKER}\\s*`, 'g'),
    '\n'
  );

  // Locate the MainActivity block and strip ONLY its MAIN+LAUNCHER intent-filter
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

/**
 * Generates AppIconManager.java with:
 * - Strict 12-icon allowlist (unknown IDs safely rejected)
 * - Accurate idempotency check (handles COMPONENT_ENABLED_STATE_DEFAULT vs ENABLED/DISABLED)
 * - Safe transition order: enable target alias first (DONT_KILL_APP), then disable remaining aliases
 */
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

/**
 * Manages Crownline Chess dynamic Android launcher icons via <activity-alias>.
 *
 * Guarantees:
 * 1. Strict allowlist of the 12 supported icon IDs.
 * 2. Idempotent on app startup: if the target alias is already effectively enabled
 *    and all other aliases are effectively disabled, PackageManager is not mutated
 *    (preventing launcher flicker or process/activity restarts).
 * 3. Safe switch order: enables the target alias FIRST with DONT_KILL_APP, then
 *    disables all other effectively-enabled aliases with DONT_KILL_APP.
 */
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

        // Idempotency check: skip PackageManager writes if state already matches.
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

        // Step 1: Enable the desired alias FIRST so the launcher never sees zero active entries.
        pm.setComponentEnabledSetting(
            targetComponent,
            PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
            PackageManager.DONT_KILL_APP
        );

        // Step 2: Disable all remaining aliases that are currently effectively enabled.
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

export function generateMainActivityJava(appId) {
  if (!VALID_APP_ID_RE.test(appId)) {
    throw new Error(`Invalid Android applicationId: ${appId}`);
  }

  return `package ${appId};

import android.content.Context;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static final String JS_BRIDGE_NAME = "CrownlineAndroidIcon";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().addJavascriptInterface(
                new AppIconJsBridge(getApplicationContext()),
                JS_BRIDGE_NAME
            );
        }
    }

    private static final class AppIconJsBridge {
        private final Context appContext;

        AppIconJsBridge(Context appContext) {
            this.appContext = appContext;
        }

        @JavascriptInterface
        public boolean setAppIcon(String iconId) {
            return AppIconManager.applyAppIcon(appContext, iconId);
        }

        @JavascriptInterface
        public String getActiveAppIcon() {
            return AppIconManager.getActiveIconId(appContext);
        }
    }
}
`;
}

/**
 * Configures a generated Capacitor Android project with all 12 Crownline Chess
 * launcher icons, <activity-alias> declarations, and native JS bridge.
 */
export function configureAndroidIcons({ androidDir, distDir, appId }) {
  if (!VALID_APP_ID_RE.test(appId)) {
    throw new Error(`Invalid Android applicationId: ${appId}`);
  }

  const resolvedAndroidDir = path.resolve(androidDir);
  const resolvedDistDir = path.resolve(distDir);
  const appMainDir = resolveConfined(resolvedAndroidDir, path.join('app', 'src', 'main'));
  const resDir = resolveConfined(appMainDir, 'res');
  const drawableNodpiDir = resolveConfined(resDir, 'drawable-nodpi');
  const mipmapXxxhdpiDir = resolveConfined(resDir, 'mipmap-xxxhdpi');
  const mipmapAnydpiDir = resolveConfined(resDir, 'mipmap-anydpi-v26');
  const valuesDir = resolveConfined(resDir, 'values');

  // 1. Clean Capacitor's stock ic_launcher* files so no placeholder blue icons remain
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

  // 2. Write shared adaptive icon background colors
  fs.writeFileSync(
    resolveConfined(valuesDir, 'crownline_icon_colors.xml'),
    buildIconColorsXml(),
    'utf8'
  );

  // 3. Copy all 12 icon assets and create adaptive icon XMLs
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

  // 4. Patch AndroidManifest.xml with 12 <activity-alias> entries
  const manifestPath = resolveConfined(appMainDir, 'AndroidManifest.xml');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`AndroidManifest.xml not found at ${manifestPath}`);
  }
  const originalManifest = fs.readFileSync(manifestPath, 'utf8');
  const patchedManifest = transformAndroidManifest(originalManifest, APP_ICON_MANIFEST);
  fs.writeFileSync(manifestPath, patchedManifest, 'utf8');

  // 5. Write AppIconManager.java and MainActivity.java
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
    generateMainActivityJava(appId),
    'utf8'
  );

  // 6. Keep @JavascriptInterface methods safe if R8/ProGuard minification is ever enabled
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
  };
}

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === '--android-dir') args.androidDir = argv[++i];
    else if (key === '--dist-dir') args.distDir = argv[++i];
    else if (key === '--app-id') args.appId = argv[++i];
  }
  return args;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { androidDir, distDir, appId } = parseCliArgs(process.argv.slice(2));
  if (!androidDir || !distDir || !appId) {
    console.error(
      'Usage: node configure-android-icons.mjs --android-dir <dir> --dist-dir <dir> --app-id <id>'
    );
    process.exit(1);
  }
  const result = configureAndroidIcons({ androidDir, distDir, appId });
  console.log(
    `Configured ${result.iconCount} Android <activity-alias> icons at ${result.manifestPath}`
  );
}
