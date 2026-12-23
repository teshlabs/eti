import { mount } from "svelte";
import { Capacitor } from "@capacitor/core";
import { CapacitorUpdater } from "@capgo/capacitor-updater";
import "./app.css";
import App from "./App.svelte";
import { bootWithRollback } from "./lib/boot-guard";
import { installToggleHaptics } from "./lib/haptics";
import { watchKeyboard } from "./lib/keyboard";
import { setupServiceWorker } from "./lib/service-worker";
import { themeStore } from "./theme";
import { watchVisibility } from "./ui/motion";

// The saved theme is applied before the first screen, so nothing flashes in the wrong colours.
themeStore();
// Every switch in the app answers a press with a light haptic, wired once here.
installToggleHaptics(document);
// A focused field is kept in view when the keyboard opens.
watchKeyboard(document, window.visualViewport);
// Animations pause while the app is hidden.
watchVisibility();

// Design v2 section 11's hidden design-check route: never in the native app, which packages this
// same build's output byte for byte, so the shipped app never carries it either way.
const target = document.getElementById("app") as HTMLElement;
if (location.hash === "#/design-check" && !Capacitor.isNativePlatform()) {
  void import("./DesignCheck.svelte").then(({ default: DesignCheck }) => mount(DesignCheck, { target }));
} else if (location.hash === "#/speed-test" && !Capacitor.isNativePlatform()) {
  // A preview-only page that times candidate splitters on the phone it is opened on.
  void import("./SpeedTest.svelte").then(({ default: SpeedTest }) => mount(SpeedTest, { target }));
} else if (Capacitor.isNativePlatform()) {
  // Confirms this bundle's JavaScript loaded and ran, as early as possible: the native plugin
  // rolls back to the last working bundle on its own if this is never reached in time, and an
  // outright mount failure here rolls back immediately instead of waiting out that timeout.
  void bootWithRollback(() => mount(App, { target }), CapacitorUpdater);
} else {
  mount(App, { target });
}

void setupServiceWorker({
  native: Capacitor.isNativePlatform(),
  production: import.meta.env.PROD,
  host: "serviceWorker" in navigator ? navigator.serviceWorker : undefined,
});
