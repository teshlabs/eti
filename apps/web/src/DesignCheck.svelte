<script lang="ts">
  import Gallery from "./ui/Gallery.svelte";
  import { resolveTheme, type ThemeKey } from "./theme/tokens";

  /**
   * The hidden route #/design-check: the component library, every state, in both themes. It is for
   * Daniel to look at on a phone and for the contact sheets. It is never part of the native app (see
   * main.ts), and it holds no reference pictures: the pictures are the contact sheets in
   * docs/design/v4, made from the same screens by `npm run test:visual`.
   */
  let theme = $state<ThemeKey>(resolveTheme("Dark", false));
  $effect(() => {
    document.documentElement.dataset["theme"] = theme;
  });
</script>

<div class="bar">
  <label>
    Theme
    <select bind:value={theme}>
      <option value="Dark">Dark</option>
      <option value="Light">Light</option>
    </select>
  </label>
</div>
<Gallery />

<style>
  .bar { display: flex; justify-content: center; padding: var(--s3); }
  select { min-height: 44px; padding: 0 var(--s3); border-radius: var(--r-sm); border: 1px solid var(--line); background: var(--surface); color: var(--text); font: inherit; }
  label { display: flex; gap: var(--s2); align-items: center; }
</style>
