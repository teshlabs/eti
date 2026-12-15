import { mount } from "svelte";
import "./app.css";
import App from "./App.svelte";
import { themeStore } from "./theme";
import { watchVisibility } from "./ui/motion";

// The saved theme is applied before the first screen, so nothing flashes in the wrong colours.
themeStore();
// Animations pause while the app is hidden.
watchVisibility();

mount(App, { target: document.getElementById("app") as HTMLElement });

// Dev builds skip the worker so hot reload is never served from cache.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {
    // Offline support is a bonus; the app works without it.
  });
}
