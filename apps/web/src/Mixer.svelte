<script lang="ts">
  import { GROUPS, familiesInGroup, getProfile, type MixerGroup, type OtherAnswers } from "@eti/mixers";
  import { monitorSends } from "@eti/mixers";
  import { profileFor, withFamily, withOther, type MixerRecord, type SubFeed } from "./lib/mixer-setup";
  import { GlassButton, PrimaryButton, StepDots } from "./ui";

  let { value, onChange, onNext, onBack }: { value: MixerRecord; onChange: (next: MixerRecord) => void; onNext: () => void; onBack: () => void } = $props();

  const profile = $derived(profileFor(value));
  // The row opens on the group of the saved family, so a returning volunteer sees their own mixer first.
  let group = $state<MixerGroup | null>(null);
  const openGroup = $derived(group ?? profile.group);
  const families = $derived(familiesInGroup(openGroup));
  let asking = $state(false);
  let editing = $state<number | null>(null);

  const otherAnswers = $derived<OtherAnswers>(value.other ?? { kind: "analog", toneKnobs: 3, midSweeps: false, graphicEq: false });

  const GEAR: Array<{ id: "geq" | "subAux" | "comp"; label: string }> = [
    { id: "geq", label: "Graphic EQ on the main speakers" },
    { id: "subAux", label: "Sub has its own level (aux or amp)" },
    { id: "comp", label: "Outboard compressor" },
  ];

  function pickFamily(id: string): void {
    const next = getProfile(id);
    if (next) onChange(withFamily(value, next));
    asking = false;
  }

  function setOther(patch: Partial<OtherAnswers>): void {
    onChange(withOther(value, { ...otherAnswers, ...patch }));
  }

  const sends = $derived(monitorSends(profile));
  const subKind = $derived(value.subFeed?.kind ?? null);

  function feedTo(monitor: string, send: string): void {
    onChange({ ...value, monitorFeeds: value.monitorFeeds.map((f) => (f.monitor === monitor ? { ...f, send } : f)) });
  }

  function subTo(kind: SubFeed["kind"], send?: string): void {
    const first = sends[sends.length - 1];
    const next: SubFeed = kind === "bus" ? { kind: "bus", send: send ?? (value.subFeed?.kind === "bus" ? value.subFeed.send : (first?.id ?? "")) } : { kind };
    onChange({ ...value, subFeed: next });
  }

  function rename(n: number, name: string): void {
    onChange({ ...value, channels: value.channels.map((c) => (c.n === n ? { ...c, name } : c)) });
  }
</script>

<section class="screen k-screen">
  <header class="topbar">
    <GlassButton size="icon" label="Back" onclick={onBack}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
    </GlassButton>
    <StepDots step={2} />
    <span class="spacer" aria-hidden="true"></span>
  </header>

  <div class="head">
    <h1 class="title">Your mixer</h1>
    <p class="lede">So every tip names a knob you actually have. The app never connects to your mixer.</p>
  </div>

  <section class="block">
    <h2 class="h3">Kind of mixer</h2>
    <div class="chip-row">
      {#each GROUPS as g (g.id)}
        <button class="choice" aria-pressed={g.id === openGroup} onclick={() => { group = g.id; asking = false; }}>{g.label}</button>
      {/each}
    </div>
  </section>

  <section class="block">
    <h2 class="h3">Which one?</h2>
    <div class="families">
      {#each families as f (f.id)}
        <button class="family" aria-pressed={!value.other && f.id === profile.id} onclick={() => pickFamily(f.id)}>
          <span class="fname">{f.family}</span>
          <span class="fmodels small dim">{f.models.join(", ")}</span>
        </button>
      {/each}
      {#if openGroup === "others" || openGroup === "analog"}
        <button class="family" aria-pressed={asking || value.other !== undefined} onclick={() => { asking = true; if (!value.other) onChange(withOther(value, { ...otherAnswers, kind: openGroup === "others" ? "digital" : "analog" })); }}>
          <span class="fname">Other or not sure</span>
          <span class="fmodels small dim">Answer four questions instead</span>
        </button>
      {/if}
    </div>
  </section>

  {#if asking || value.other}
    <section class="block" aria-label="Describe your mixer">
      <h2 class="h3">Does it have knobs, or a phone or tablet app?</h2>
      <div class="chip-row">
        <button class="choice" aria-pressed={otherAnswers.kind === "analog"} onclick={() => setOther({ kind: "analog" })}>Knobs and faders</button>
        <button class="choice" aria-pressed={otherAnswers.kind === "digital"} onclick={() => setOther({ kind: "digital" })}>A screen or app</button>
      </div>
      {#if otherAnswers.kind === "analog"}
        <h2 class="h3">How many tone knobs on a channel?</h2>
        <div class="chip-row">
          {#each [2, 3, 4] as n (n)}
            <button class="choice" aria-pressed={otherAnswers.toneKnobs === n} onclick={() => setOther({ toneKnobs: n as 2 | 3 | 4 })}>{n}</button>
          {/each}
        </div>
        {#if otherAnswers.toneKnobs >= 3}
          <h2 class="h3">Does a mid knob change pitch as well as level?</h2>
          <div class="chip-row">
            <button class="choice" aria-pressed={otherAnswers.midSweeps} onclick={() => setOther({ midSweeps: true })}>Yes, it has a FREQ knob</button>
            <button class="choice" aria-pressed={!otherAnswers.midSweeps} onclick={() => setOther({ midSweeps: false })}>No or not sure</button>
          </div>
        {/if}
      {/if}
      <h2 class="h3">Is there a graphic EQ on the main speakers?</h2>
      <div class="chip-row">
        <button class="choice" aria-pressed={otherAnswers.graphicEq} onclick={() => setOther({ graphicEq: true })}>Yes</button>
        <button class="choice" aria-pressed={!otherAnswers.graphicEq} onclick={() => setOther({ graphicEq: false })}>No or not sure</button>
      </div>
    </section>
  {/if}

  <p class="small dim summary">
    {profile.summary}{profile.app ? ` Controlled with ${profile.app}.` : ""}{profile.verified ? "" : " Based on the maker's manual where it could be read, not yet checked on the mixer."}
  </p>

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

    {#if value.monitorFeeds.length > 0}
      <h3 class="h3 feed-title">Which {profile.kind === "digital" ? "bus" : "aux"} feeds each stage monitor?</h3>
      {#each value.monitorFeeds as feed (feed.monitor)}
        <label class="gear">
          <span>{feed.monitor}</span>
          <select value={feed.send} onchange={(e) => feedTo(feed.monitor, e.currentTarget.value)}>
            {#each sends as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
          </select>
        </label>
      {/each}
    {/if}

    <h3 class="h3 feed-title">Where does the sub get its sound?</h3>
    <div class="chip-row">
      <button class="choice" aria-pressed={subKind === "bus"} onclick={() => subTo("bus")} disabled={sends.length === 0}>Its own {profile.kind === "digital" ? "bus" : "aux"}</button>
      <button class="choice" aria-pressed={subKind === "main"} onclick={() => subTo("main")}>The main output</button>
      <button class="choice" aria-pressed={subKind === "own-knob"} onclick={() => subTo("own-knob")}>A level knob on the sub itself</button>
    </div>
    {#if value.subFeed?.kind === "bus"}
      <label class="gear">
        <span>Which one</span>
        <select value={value.subFeed.send} onchange={(e) => subTo("bus", e.currentTarget.value)}>
          {#each sends as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
        </select>
      </label>
    {/if}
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

  <PrimaryButton size="fix" onclick={onNext}>Next: soundcheck</PrimaryButton>
</section>

<style>
  .families {
    display: flex;
    flex-direction: column;
  }
  .family {
    min-height: 56px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 2px;
    padding: 8px 0 8px 12px;
    background: transparent;
    border: 0;
    border-left: 3px solid var(--zone);
    border-bottom: 1px solid var(--track);
    color: var(--text);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .family[aria-pressed="true"] {
    border-left-color: var(--acc);
  }
  .fname {
    font-size: 16px;
    line-height: 22px;
  }
  .block {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .summary {
    margin: -8px 0 0;
    font-size: 14px;
  }
  .feed-title {
    margin: 14px 0 6px;
  }
  select {
    min-height: 44px;
    max-width: 55%;
    border-radius: 12px;
    border: 1.5px solid var(--zone);
    background: var(--base);
    color: var(--text);
    font: inherit;
    font-size: 15px;
    padding: 0 10px;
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
    background: var(--track);
  }
  .switch.on::before {
    background: var(--acc);
  }
  .knob {
    position: absolute;
    top: 10px;
    left: 4px;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: var(--base);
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
    border-bottom: 1px solid var(--track);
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
  .spacer {
    width: 44px;
    height: 44px;
  }
</style>
