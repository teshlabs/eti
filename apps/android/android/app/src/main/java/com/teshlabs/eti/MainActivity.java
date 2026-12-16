package com.teshlabs.eti;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Plugins must be registered before the bridge is built in super.onCreate.
        registerPlugin(EtiCapturePlugin.class);
        registerPlugin(EtiBarsPlugin.class);
        super.onCreate(savedInstanceState);
        // Paint the web view in the last theme's page colour straight away, so the hand-off from the
        // splash to the first painted screen never shows white or an unstyled frame.
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setBackgroundColor(EtiBarsPlugin.savedBase(this));
        }
    }
}
