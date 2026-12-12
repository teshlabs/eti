<script lang="ts">
  import { themeStore } from "./theme";
  import ThemePreview from "./theme/ThemePreview.svelte";
  import { THEME_KEYS, THEMES, type ThemeChoice } from "./theme/tokens";

  const store = themeStore();
  let choice = $state<ThemeChoice>(store.choice());
  $effect(() => store.subscribe((c) => (choice = c)));

  function pick(next: ThemeChoice, event: MouseEvent): void {
    const el = event.currentTarget as HTMLElement;
    const box = el.getBoundingClientRect();
    // A keyboard press has no pointer position, so the reveal starts from the middle of the choice.
    const keyboard = event.clientX === 0 && event.clientY === 0;
    store.set(next, keyboard ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: event.clientX, y: event.clientY });
  }
</script>

<section class="appearance" aria-labelledby="appearance-h">
  <h2 id="appearance-h">Appearance</h2>
  <div class="options" role="radiogroup" aria-labelledby="appearance-h">
    <button class="g follow" role="radio" aria-checked={choice === "follow"} onclick={(e) => pick("follow", e)}>
      <span class="name">Follow the phone</span>
      <span class="note">Graphite and bone when the phone is dark, Paper and ink when it is light.</span>
    </button>
    <div class="grid">
      {#each THEME_KEYS as key (key)}
        <button class="theme" role="radio" aria-checked={choice === key} onclick={(e) => pick(key, e)}>
          <span class="shot"><ThemePreview theme={key} /></span>
          <span class="name">{THEMES[key].label}</span>
          <span class="note">{THEMES[key].note}</span>
        </button>
      {/each}
    </div>
  </div>
</section>

<style>
  .appearance {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
  }
  .options {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  button {
    font: inherit;
    color: var(--text);
    text-align: left;
    cursor: pointer;
    min-height: 44px;
    transition: transform 0.15s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  button:active {
    transform: scale(0.96);
  }
  .g {
    background: linear-gradient(180deg, var(--g1), var(--g2));
    border: 1px solid var(--gb);
    box-shadow: inset 0 1px 0 var(--gh), 0 6px 18px var(--gs);
  }
  .follow {
    display: flex;
    flex-direction: column;
    gap: 2px;
    border-radius: 24px;
    padding: 13px 16px;
  }
  .theme {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 0;
    background: transparent;
    border: 0;
  }
  .shot {
    display: block;
    border-radius: 26px;
    padding: 2px;
    border: 2px solid transparent;
  }
  .name {
    font-size: 15px;
    font-weight: 600;
  }
  .note {
    font-size: 12px;
    color: var(--dim);
    line-height: 16px;
  }
  /* The chosen one is marked by the accent, the same way every selected thing is. */
  [aria-checked="true"].theme .shot {
    border-color: var(--acc);
  }
  [aria-checked="true"].follow {
    border-color: var(--acc);
  }
</style>
