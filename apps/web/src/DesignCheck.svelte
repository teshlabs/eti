<script lang="ts">
  import KitSheet from "./ui/KitSheet.svelte";
  import type { ThemeKey } from "./theme/tokens";

  /**
   * Design v2 section 11: "a hidden route, #/design-check, only in preview and debug builds, that
   * shows each screen in each theme next to its reference picture, with a slider to wipe between
   * them. Daniel uses this on his phone to confirm."
   *
   * The reference pictures are never bundled: this route, and so its pictures, must never ship
   * inside the Android build, which packages this same web build's output byte for byte
   * (apps/android/capacitor.config.json). In `vite dev` the picture is read straight off disk
   * through Vite's own dev-only /@fs/ file serving (__DESIGN_REF_ABS__, from vite.config.ts) and
   * never touches the built output. A deployed preview has no such dev server to ask, and the repo
   * is private, so an unauthenticated fetch of its raw content is refused (teaching this route a
   * repo token would put a secret in the shipped app); there a plain message explains that, and
   * points at the per-PR screenshots instead.
   */

  const THEMES: ThemeKey[] = ["Bone", "Paper", "Linen", "Mono"];
  const SCREENS = ["Main", "LiveFix", "LiveFeedback", "Home", "Setup"] as const;
  type ScreenName = (typeof SCREENS)[number];

  let theme = $state<ThemeKey>("Bone");
  let screen = $state<ScreenName>("Main");
  let wipe = $state(50);
  const refSrc = $derived(import.meta.env.DEV ? `/@fs${__DESIGN_REF_ABS__}/${theme}/${screen}.png` : "");
</script>

<div class="check">
  <header>
    <h1>Design check</h1>
    <p>Each screen next to its reference picture. Not part of the app: reached only at <code>#/design-check</code>, in a browser.</p>
  </header>

  <div class="controls">
    <label>
      Screen
      <select bind:value={screen}>
        {#each SCREENS as s (s)}<option value={s}>{s}</option>{/each}
      </select>
    </label>
    <label>
      Theme
      <select bind:value={theme}>
        {#each THEMES as t (t)}<option value={t}>{t}</option>{/each}
      </select>
    </label>
  </div>

  <div class="frame">
    <div class="layer">
      <KitSheet {screen} {theme} />
    </div>
    <div class="layer reference" style="clip-path: inset(0 0 0 {wipe}%)">
      {#if refSrc}
        <img src={refSrc} alt="Reference picture: {screen} in {theme}" width="390" height="844" />
      {:else}
        <p class="unavailable">
          The reference picture only loads from <code>npm run dev</code>: this deployed build has no dev server to read it from, and the repo is private, so it is never fetched here. See the screenshots in this PR, or run the app locally.
        </p>
      {/if}
    </div>
    <div class="handle" style="left: {wipe}%"></div>
  </div>

  <input class="slider" type="range" min="0" max="100" bind:value={wipe} aria-label="Wipe between the built screen and its reference picture" />
  <p class="note">LiveNumbers has no case here: the shipped app keeps "Show numbers" as an additive panel on the resting Live screen, not this picture's full-screen takeover, so there is no built screen to hold against it.</p>
</div>

<style>
  .check {
    min-height: 100dvh;
    background: #151412;
    color: #f3f4f6;
    font-family: Inter, "SF Pro Display", system-ui, sans-serif;
    padding: 20px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
  }
  header {
    max-width: 480px;
    text-align: center;
  }
  header h1 {
    margin: 0 0 4px;
    font-size: 20px;
  }
  header p {
    margin: 0;
    font-size: 13px;
    color: #a6a9b2;
  }
  code {
    font-family: ui-monospace, monospace;
  }
  .controls {
    display: flex;
    gap: 16px;
  }
  .controls label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 13px;
  }
  select {
    min-height: 44px;
    padding: 0 10px;
    border-radius: 10px;
    border: 1px solid #3d3d37;
    background: #0e0e0c;
    color: #f3f4f6;
    font: inherit;
  }
  .frame {
    position: relative;
    width: 390px;
    height: 844px;
    border-radius: 16px;
    overflow: hidden;
    border: 1px solid #2c2c28;
  }
  .layer {
    position: absolute;
    inset: 0;
  }
  .layer.reference img {
    display: block;
    width: 390px;
    height: 844px;
  }
  .layer.reference {
    background: #1a1712;
    display: flex;
    align-items: center;
  }
  .unavailable {
    margin: 0;
    padding: 20px;
    font-size: 13px;
    color: #a6a9b2;
  }
  .unavailable code {
    color: #e8dcc4;
  }
  .handle {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    background: #e8dcc4;
    pointer-events: none;
  }
  .slider {
    width: 390px;
  }
  .note {
    max-width: 390px;
    margin: 0;
    font-size: 12px;
    color: #a6a9b2;
    text-align: center;
  }
</style>
