<script lang="ts">
  import { GROUPS, familiesInGroup, getProfile, type MixerGroup, type OtherAnswers } from "@eti/mixers";
  import { monitorSends } from "@eti/mixers";
  import { profileFor, withFamily, withOther, type MixerRecord, type SubFeed } from "./lib/mixer-setup";
  import { ActionBar, Button, Chip, SectionHeader, Steps, Toggle, TopBar } from "./ui";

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

<div class="page mixer">
  <TopBar onback={onBack}>
    {#snippet right()}<Steps step={2} />{/snippet}
  </TopBar>

  <header class="stack">
    <h1 class="t-title">Which mixer do you use?</h1>
    <p class="t-body dim">So every tip names a knob you actually have. The app never connects to your mixer.</p>
  </header>

  <section class="stack" aria-label="Kind of mixer">
    <SectionHeader title="Kind of mixer" />
    <div class="chips">
      {#each GROUPS as g (g.id)}
        <Chip name={g.label} selected={g.id === openGroup} onclick={() => { group = g.id; asking = false; }} />
      {/each}
    </div>
  </section>

  <section class="stack" aria-label="Which one">
    <SectionHeader title="Which one?" />
    <div class="families">
      {#each families as f (f.id)}
        <button type="button" class="family" aria-pressed={!value.other && f.id === profile.id} onclick={() => pickFamily(f.id)}>
          <span class="t-card">{f.family}</span>
          <span class="t-small dim">{f.models.join(", ")}</span>
        </button>
      {/each}
      {#if openGroup === "others" || openGroup === "analog"}
        <button type="button" class="family" aria-pressed={asking || value.other !== undefined} onclick={() => { asking = true; if (!value.other) onChange(withOther(value, { ...otherAnswers, kind: openGroup === "others" ? "digital" : "analog" })); }}>
          <span class="t-card">Other or not sure</span>
          <span class="t-small dim">Answer four questions instead</span>
        </button>
      {/if}
    </div>
  </section>

  {#if asking || value.other}
    <section class="stack" aria-label="Describe your mixer">
      <SectionHeader title="Does it have knobs, or a phone or tablet app?" />
      <div class="chips">
        <Chip name="Knobs and faders" selected={otherAnswers.kind === "analog"} onclick={() => setOther({ kind: "analog" })} />
        <Chip name="A screen or app" selected={otherAnswers.kind === "digital"} onclick={() => setOther({ kind: "digital" })} />
      </div>
      {#if otherAnswers.kind === "analog"}
        <SectionHeader title="How many tone knobs on a channel?" />
        <div class="chips">
          {#each [2, 3, 4] as n (n)}
            <Chip name={String(n)} selected={otherAnswers.toneKnobs === n} onclick={() => setOther({ toneKnobs: n as 2 | 3 | 4 })} />
          {/each}
        </div>
        {#if otherAnswers.toneKnobs >= 3}
          <SectionHeader title="Does a mid knob change pitch as well as level?" />
          <div class="chips">
            <Chip name="Yes, it has a FREQ knob" selected={otherAnswers.midSweeps} onclick={() => setOther({ midSweeps: true })} />
            <Chip name="No or not sure" selected={!otherAnswers.midSweeps} onclick={() => setOther({ midSweeps: false })} />
          </div>
        {/if}
      {/if}
      <SectionHeader title="Is there a graphic EQ on the main speakers?" />
      <div class="chips">
        <Chip name="Yes" selected={otherAnswers.graphicEq} onclick={() => setOther({ graphicEq: true })} />
        <Chip name="No or not sure" selected={!otherAnswers.graphicEq} onclick={() => setOther({ graphicEq: false })} />
      </div>
    </section>
  {/if}

  <p class="t-small dim">
    {profile.summary}{profile.app ? ` Controlled with ${profile.app}.` : ""}{profile.verified ? "" : " Based on the maker's manual where it could be read, not yet checked on the mixer."}
  </p>

  <section class="stack" aria-label="Around the mixer">
    <SectionHeader title="Around the mixer" />
    <div class="panel toggles">
      {#each GEAR as g (g.id)}
        <Toggle label={g.label} checked={value.gear[g.id]} onchange={(next) => onChange({ ...value, gear: { ...value.gear, [g.id]: next } })} />
      {/each}
    </div>

    {#if value.monitorFeeds.length > 0}
      <SectionHeader title="Which {profile.kind === 'digital' ? 'bus' : 'aux'} feeds each stage monitor?" />
      <div class="panel">
        {#each value.monitorFeeds as feed (feed.monitor)}
          <label class="selrow">
            <span>{feed.monitor}</span>
            <select value={feed.send} onchange={(e) => feedTo(feed.monitor, e.currentTarget.value)}>
              {#each sends as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
            </select>
          </label>
        {/each}
      </div>
    {/if}

    <SectionHeader title="Where does the sub get its sound?" />
    <div class="chips">
      <Chip name="Its own {profile.kind === 'digital' ? 'bus' : 'aux'}" selected={subKind === "bus"} onclick={() => subTo("bus")} />
      <Chip name="The main output" selected={subKind === "main"} onclick={() => subTo("main")} />
      <Chip name="A level knob on the sub itself" selected={subKind === "own-knob"} onclick={() => subTo("own-knob")} />
    </div>
    {#if value.subFeed?.kind === "bus"}
      <label class="selrow panel">
        <span>Which one</span>
        <select value={value.subFeed.send} onchange={(e) => subTo("bus", e.currentTarget.value)}>
          {#each sends as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
        </select>
      </label>
    {/if}
  </section>

  <section class="stack" aria-label="Channels">
    <SectionHeader title="Which channel is which?">
      {#snippet action()}<span class="t-small dim">Tap to change</span>{/snippet}
    </SectionHeader>
    <div class="panel channels">
      {#each value.channels as channel (channel.n)}
        <div class="channel">
          <span class="num dim">Ch {channel.n}</span>
          {#if editing === channel.n}
            <!-- svelte-ignore a11y_autofocus -->
            <input
              class="edit"
              value={channel.name}
              maxlength="30"
              autofocus
              aria-label="Name for channel {channel.n}"
              onchange={(e) => rename(channel.n, e.currentTarget.value.trim() || channel.name)}
              onblur={() => (editing = null)}
              onkeydown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
          {:else}
            <button type="button" class="name" onclick={() => (editing = channel.n)} aria-label="Channel {channel.n}, {channel.name}. Tap to rename">
              <span>{channel.name}</span>
              <span class="dim" aria-hidden="true">&rsaquo;</span>
            </button>
          {/if}
        </div>
      {/each}
      {#if value.channels.length === 0}
        <p class="dim pad">No inputs yet. Go back and add what you have.</p>
      {/if}
    </div>
  </section>
</div>

<ActionBar>
  <Button variant="primary" onclick={onNext}>Next: soundcheck</Button>
</ActionBar>

<style>
  .chips { display: flex; flex-wrap: wrap; gap: var(--s2); }
  .families { display: grid; gap: var(--s2); }
  .family {
    display: grid; gap: 2px; text-align: left; min-height: 56px; padding: var(--s3) var(--s4);
    border-radius: var(--r-md); border: 1px solid var(--line); background: var(--surface); color: var(--text);
  }
  .family[aria-pressed="true"] { border-color: var(--text); box-shadow: inset 0 0 0 1px var(--text); }
  .toggles { padding: 0 var(--s4); }
  .selrow { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); min-height: 48px; padding: var(--s2) var(--s4); }
  select {
    min-height: 44px; border-radius: var(--r-sm); border: 1px solid var(--line); background: var(--raised);
    color: var(--text); padding: 0 var(--s3); font: inherit;
  }
  .channels { padding: 0 var(--s4); }
  .channel { display: flex; align-items: center; gap: var(--s3); min-height: 48px; border-bottom: 1px solid var(--line); }
  .channel:last-child { border-bottom: 0; }
  .channel .num { width: 48px; }
  .name {
    flex: 1; display: flex; justify-content: space-between; align-items: center; min-height: 44px;
    background: transparent; border: 0; color: var(--text); font: inherit; text-align: left;
  }
  .edit {
    flex: 1; min-height: 44px; border-radius: var(--r-sm); border: 1px solid var(--text); background: var(--raised);
    color: var(--text); font: inherit; padding: 0 var(--s3);
  }
  .pad { padding: var(--s4) 0; }
</style>
