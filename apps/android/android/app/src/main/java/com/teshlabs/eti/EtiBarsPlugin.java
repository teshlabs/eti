package com.teshlabs.eti;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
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
            window.setNavigationBarColor(parsed);
            WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
            // Light icons on a dark theme, dark icons on a light one.
            controller.setAppearanceLightNavigationBars(!dark);
            if (getBridge().getWebView() != null) getBridge().getWebView().setBackgroundColor(parsed);
        });
        call.resolve();
    }

    /** The page colour saved by the last run, or the default dark base before there is one. */
    static int savedBase(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        return prefs.getInt(KEY_BASE, Color.parseColor("#151412"));
    }
}
