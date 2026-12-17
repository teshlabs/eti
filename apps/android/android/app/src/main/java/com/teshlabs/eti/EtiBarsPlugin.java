package com.teshlabs.eti;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Build;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import android.app.ActivityManager;
import android.os.Debug;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Colours the navigation bar to the theme and remembers the theme's page colour, so the next
 * launch can paint the web view that colour before any page has loaded (no white flash).
 * The status bar is handled by the status-bar plugin; this covers what it does not.
 */
@CapacitorPlugin(name = "EtiBars")
public class EtiBarsPlugin extends Plugin {
    static final String PREFS = "eti_bars";
    static final String KEY_BASE = "base";

    @PluginMethod
    public void set(PluginCall call) {
        final String color = call.getString("color");
        final boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", true));
        if (color == null) {
            call.reject("color is required");
            return;
        }
        final int parsed;
        try {
            parsed = Color.parseColor(color);
        } catch (IllegalArgumentException e) {
            call.reject("color is not a colour");
            return;
        }
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putInt(KEY_BASE, parsed).apply();
        getActivity().runOnUiThread(() -> {
            Window window = getActivity().getWindow();
            // From Android 15 the bar is transparent and the page shows through, themed by its own colour.
            paintBars(window, parsed);
            WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
            // Light icons on a dark theme, dark icons on a light one.
            controller.setAppearanceLightNavigationBars(!dark);
            if (getBridge().getWebView() != null) getBridge().getWebView().setBackgroundColor(parsed);
        });
        call.resolve();
    }

    /**
     * Memory for the developer self-test. pssKb is this app's main process (Android's proportional
     * set size). The web view draws and runs wasm in its own renderer process, which that figure
     * leaves out, so availKb (memory still free on the phone) is returned too: the self-test reads it
     * before and after loading the models and reports the drop, which does include the renderer.
     */
    @PluginMethod
    public void memory(PluginCall call) {
        Debug.MemoryInfo info = new Debug.MemoryInfo();
        Debug.getMemoryInfo(info);
        ActivityManager manager = (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
        ActivityManager.MemoryInfo system = new ActivityManager.MemoryInfo();
        if (manager != null) manager.getMemoryInfo(system);
        JSObject out = new JSObject();
        out.put("pssKb", info.getTotalPss());
        out.put("availKb", manager != null ? system.availMem / 1024 : -1);
        call.resolve(out);
    }

    /**
     * Makes the whole window, bars and cutout area included, the theme's page colour, so the app
     * reads as one surface wrapping the camera cutout instead of a black strip above it. The page
     * itself draws under the bars when the web view passes insets through; when it does not, these
     * colours are what the bars show, and they match the page.
     */
    static void paintBars(Window window, int color) {
        window.getDecorView().setBackgroundColor(color);
        window.setStatusBarColor(color);
        window.setNavigationBarColor(color);
        if (Build.VERSION.SDK_INT >= 29) {
            // Without this the system draws its own translucent scrim behind the gesture bar.
            window.setNavigationBarContrastEnforced(false);
            window.setStatusBarContrastEnforced(false);
        }
        extendIntoCutout(window);
    }

    /** Lets the window run into the camera cutout on every edge, so no black bar is left beside it. */
    static void extendIntoCutout(Window window) {
        if (Build.VERSION.SDK_INT >= 28) {
            android.view.WindowManager.LayoutParams params = window.getAttributes();
            params.layoutInDisplayCutoutMode = android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(params);
        }
    }

    /** The page colour saved by the last run, or the default dark base before there is one. */
    static int savedBase(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        return prefs.getInt(KEY_BASE, Color.parseColor("#121110"));
    }
}
