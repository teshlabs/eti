import { mount } from "svelte";
import { Capacitor } from "@capacitor/core";
import { CapacitorUpdater } from "@capgo/capacitor-updater";
import "./app.css";
import App from "./App.svelte";
import { bootWithRollback } from "./lib/boot-guard";
import { themeStore } from "./theme";
import { watchVisibility } from "./ui/motion";

// The saved theme is applied before the first screen, so nothing flashes in the wrong colours.
themeStore();
// Animations pause while the app is hidden.
watchVisibility();

// Design v2 section 11's hidden design-check route: never in the native app, which packages this
// same build's output byte for byte, so the shipped app never carries it either way.
const target = document.getElementById("app") as HTMLElement;
if (location.hash === "#/design-check" && !Capacitor.isNativePlatform()) {
  void import("./DesignCheck.svelte").then(({ default: DesignCheck }) => mount(DesignCheck, { target }));
} else if (Capacitor.isNativePlatform()) {
  // Confirms this bundle's JavaScript loaded and ran, as early as possible: the native plugin
  // rolls back to the last working bundle on its own if this is never reached in time, and an
  // outright mount failure here rolls back immediately instead of waiting out that timeout.
  void bootWithRollback(() => mount(App, { target }), CapacitorUpdater);
} else {
  mount(App, { target });
}

// Dev builds skip the worker so hot reload is never served from cache.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {
    // Offline support is a bonus; the app works without it.
  });
}
