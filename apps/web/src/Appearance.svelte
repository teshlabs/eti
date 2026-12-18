<script lang="ts">
  import { Capacitor } from "@capacitor/core";
  import { themeStore } from "./theme";
  import { ListGroup, Segmented, SectionHeader, Toggle } from "./ui";
  import { openingSoundOn, setOpeningSound } from "./lib/opening-sound";
  import { THEMES, type ThemeChoice } from "./theme/tokens";
  import { logo, setLogo, type LogoStyle } from "./lib/logo.svelte";
  import Mark from "./Mark.svelte";

  const LOGOS: { value: LogoStyle; label: string }[] = [
    { value: "original", label: "Original" },
    { value: "cream", label: "Black on cream" },
  ];

  const store = themeStore();
  let choice = $state<ThemeChoice>(store.choice());
  $effect(() => store.subscribe((c) => (choice = c)));

  const OPTIONS: { value: ThemeChoice; label: string }[] = [
    { value: "Dark", label: "Dark" },
    { value: "Light", label: "Light" },
    { value: "follow", label: "Match the phone" },
  ];
  const note = $derived(choice === "follow" ? "Dark when the phone is dark, Light when it is light." : THEMES[choice].note);

  let openingSound = $state(openingSoundOn(localStorage));
  function changeOpeningSound(on: boolean): void {
    openingSound = on;
    setOpeningSound(localStorage, on);
  }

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
  <div class="logo-row">
    <span class="t-label dim">Logo</span>
    <Mark size={28} />
  </div>
  <Segmented label="Logo" options={LOGOS} value={logo.style} onchange={setLogo} />
  <p class="t-small dim">{Capacitor.isNativePlatform() ? "Changes the mark inside Etí. The app icon stays the original." : "Changes the mark inside Etí and in the browser tab. The icon on the home screen stays the original."}</p>
  <div class="sound">
    <ListGroup label="Opening">
      <Toggle label="Opening sound" detail="A short, soft sound as Etí opens. Turn it off if you open Etí during a service." checked={openingSound} onchange={changeOpeningSound} />
    </ListGroup>
  </div>
</section>

<style>
  .logo-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: var(--s3);
  }
  .sound {
    margin-top: var(--s3);
  }
  .appearance {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }
</style>
