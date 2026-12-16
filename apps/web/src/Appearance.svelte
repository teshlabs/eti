<script lang="ts">
  import { themeStore } from "./theme";
  import { Segmented, SectionHeader } from "./ui";
  import { THEMES, type ThemeChoice } from "./theme/tokens";

  const store = themeStore();
  let choice = $state<ThemeChoice>(store.choice());
  $effect(() => store.subscribe((c) => (choice = c)));

  const OPTIONS: { value: ThemeChoice; label: string }[] = [
    { value: "Dark", label: "Dark" },
    { value: "Light", label: "Light" },
    { value: "follow", label: "Match the phone" },
  ];
  const note = $derived(choice === "follow" ? "Dark when the phone is dark, Light when it is light." : THEMES[choice].note);

  function pick(next: ThemeChoice): void {
    // The new theme grows from the middle of the control; a keyboard press has no pointer position.
    const el = document.activeElement as HTMLElement | null;
    const box = el?.getBoundingClientRect();
    store.set(next, box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : undefined);
  }
</script>

<section class="appearance" aria-labelledby="appearance-h">
  <SectionHeader title="Appearance" />
  <span id="appearance-h" class="sr-only">Appearance</span>
  <Segmented label="Appearance" options={OPTIONS} value={choice} onchange={pick} />
  <p class="t-small dim">{note}</p>
</section>

<style>
  .appearance {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }
</style>
