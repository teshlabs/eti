<script lang="ts">
  import { BRAND_CHOICES, profileFor, type MixerRecord } from "./lib/mixer-setup";
  import { profilesForBrand } from "@eti/mixers";

  let { value, onChange, onNext, onBack }: { value: MixerRecord; onChange: (next: MixerRecord) => void; onNext: () => void; onBack: () => void } = $props();

  const profile = $derived(profileFor(value));
  const models = $derived(value.brand === "Not sure" ? [] : profilesForBrand(value.brand).flatMap((p) => p.models));
  let editing = $state<number | null>(null);

  const GEAR: Array<{ id: "geq" | "subAux" | "comp"; label: string }> = [
    { id: "geq", label: "Graphic EQ on the main speakers" },
    { id: "subAux", label: "Sub has its own level (aux or amp)" },
    { id: "comp", label: "Outboard compressor" },
  ];

  function pickBrand(brand: string): void {
    // A new brand starts on its own first model; the volunteer types the exact one if it differs.
    const first = brand === "Not sure" ? "" : (profilesForBrand(brand)[0]?.models[0] ?? "");
    onChange({ ...value, brand, model: first });
  }

  function rename(n: number, name: string): void {
    onChange({ ...value, channels: value.channels.map((c) => (c.n === n ? { ...c, name } : c)) });
  }
</script>

<section class="screen">
  <div class="topbar">
    <button class="linkbtn" onclick={onBack}>Back</button>
    <span class="topbar-note">Step 2 of 3</span>
  </div>

  <div class="head">
    <h1 class="title">Your mixer</h1>
    <p class="lede">So every tip names a knob you actually have. The app never connects to your mixer.</p>
  </div>

  <section class="block">
    <h2 class="h3">Brand</h2>
    <div class="chip-row">
      {#each BRAND_CHOICES as brand (brand)}
        <button class="choice" aria-pressed={brand === value.brand} onclick={() => pickBrand(brand)}>{brand}</button>
      {/each}
    </div>
  </section>

  {#if value.brand === "Not sure"}
    <section class="block">
      <h2 class="h3">Is it digital?</h2>
      <div class="chip-row">
        <button class="choice" aria-pressed={value.genericKind === "analog"} onclick={() => onChange({ ...value, genericKind: "analog" })}>Knobs and faders only</button>
        <button class="choice" aria-pressed={value.genericKind === "digital"} onclick={() => onChange({ ...value, genericKind: "digital" })}>Has a screen or app</button>
      </div>
    </section>
  {:else}
    <section class="block">
      <label class="h3" for="model">Model</label>
      <input id="model" class="field" list="models" bind:value={() => value.model, (m) => onChange({ ...value, model: m })} autocomplete="off" />
      <datalist id="models">
        {#each models as m (m)}<option value={m}></option>{/each}
      </datalist>
    </section>
  {/if}
  <p class="small dim summary">{profile.summary}{profile.verified ? "" : " Based on the maker's manual, not yet checked on the mixer."}</p>

  <section class="section">
    <h2 class="h3 gear-title">Around the mixer</h2>
    {#each GEAR as g (g.id)}
      <div class="gear">
        <span>{g.label}</span>
        <button
          class="switch"
          class:on={value.gear[g.id]}
          role="switch"
          aria-checked={value.gear[g.id]}
          aria-label={g.label}
          onclick={() => onChange({ ...value, gear: { ...value.gear, [g.id]: !value.gear[g.id] } })}
        ><span class="knob"></span></button>
      </div>
    {/each}
  </section>

  <section class="section">
    <div class="channels-head">
      <h2 class="h3">Which channel is which?</h2>
      <span class="small dim">Tap to change</span>
    </div>
    {#each value.channels as channel (channel.n)}
      <div class="channel">
        <span class="num">Ch {channel.n}</span>
        {#if editing === channel.n}
          <!-- svelte-ignore a11y_autofocus -->
          <input
            class="field edit"
            value={channel.name}
            maxlength="30"
            autofocus
            aria-label="Name for channel {channel.n}"
            onchange={(e) => rename(channel.n, e.currentTarget.value.trim() || channel.name)}
            onblur={() => (editing = null)}
            onkeydown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
        {:else}
          <button class="name" onclick={() => (editing = channel.n)} aria-label="Channel {channel.n}, {channel.name}. Tap to rename">
            <span>{channel.name}</span>
            <span class="chev" aria-hidden="true">&rsaquo;</span>
          </button>
        {/if}
      </div>
    {/each}
    {#if value.channels.length === 0}
      <p class="dim">No inputs yet. Go back and add what you have.</p>
    {/if}
  </section>

  <button class="btn accent next" onclick={onNext}>Next: soundcheck</button>
</section>

<style>
  .block {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .summary {
    margin: -8px 0 0;
    font-size: 14px;
  }
  .gear-title {
    margin-bottom: 6px;
  }
  .gear {
    display: flex;
    justify-content: space-between;
    align-items: center;
    min-height: 52px;
    gap: 12px;
    font-size: 15px;
    line-height: 20px;
  }
  .switch {
    flex: none;
    width: 52px;
    height: 44px;
    border: 0;
    background: transparent;
    position: relative;
    cursor: pointer;
    padding: 0;
  }
  .switch::before {
    content: "";
    position: absolute;
    left: 0;
    top: 6px;
    width: 52px;
    height: 32px;
    border-radius: 999px;
    background: var(--border);
  }
  .switch.on::before {
    background: var(--accent);
  }
  .knob {
    position: absolute;
    top: 10px;
    left: 4px;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: var(--bg);
  }
  .switch.on .knob {
    left: 24px;
  }
  .channels-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    margin-bottom: 6px;
  }
  .channel {
    display: grid;
    grid-template-columns: 44px minmax(0, 1fr);
    align-items: center;
    min-height: 44px;
    border-bottom: 1px solid var(--rule);
  }
  .num {
    font-size: 14px;
    color: var(--dim);
  }
  .name {
    min-height: 44px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: transparent;
    border: 0;
    color: var(--text);
    font: inherit;
    font-size: 15px;
    text-align: left;
    cursor: pointer;
    padding: 0;
  }
  .chev {
    font-size: 18px;
    color: var(--dim);
  }
  .edit {
    min-height: 40px;
    margin: 2px 0;
  }
  .next {
    margin-top: 8px;
  }
</style>
