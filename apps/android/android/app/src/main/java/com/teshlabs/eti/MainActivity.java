package com.teshlabs.eti;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Plugins must be registered before the bridge is built in super.onCreate.
        registerPlugin(EtiCapturePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
