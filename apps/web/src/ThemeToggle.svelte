<script lang="ts">
  import { themeStore } from "./theme";
  import { IconButton } from "./ui";
  import type { ThemeKey } from "./theme/tokens";

  /**
   * One tap between Dark and Light, in the top corner of Welcome and Home, because a volunteer who
   * walks from a dim church into daylight should not have to find Profile to see the screen. The full
   * choice, with Match the phone, stays in Profile under Appearance.
   */
  const store = themeStore();
  // The page's own attribute is what is painted, so the glyph always matches what the eye sees.
  const painted = (): ThemeKey => (document.documentElement.dataset["theme"] === "Light" ? "Light" : "Dark");
  let shown = $state<ThemeKey>(painted());
  $effect(() => store.subscribe((_c, t) => (shown = t)));

  function flip(e: MouseEvent): void {
    const next: ThemeKey = shown === "Dark" ? "Light" : "Dark";
    const el = e.currentTarget as HTMLElement | null;
    const box = el?.getBoundingClientRect();
    // The new theme grows from the button; a keyboard press lands in its middle too.
    store.set(next, box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : undefined);
  }
</script>

<!-- The glyph shows where a tap goes: the sun on the dark theme, the moon on the light one. -->
<IconButton icon={shown === "Dark" ? "sun" : "moon"} label={shown === "Dark" ? "Switch to light mode" : "Switch to dark mode"} onclick={flip} />
