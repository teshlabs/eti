<script lang="ts">
  import { SETUP_GROUPS, countOf, setupTotals, withCount, withExtra, type SetupRecord } from "./lib/setup";

  let { value, onChange, onNext, onBack }: { value: SetupRecord; onChange: (next: SetupRecord) => void; onNext: () => void; onBack: () => void } = $props();

  const totals = $derived(setupTotals(value));
  let adding = $state(false);
  let extraName = $state("");

  function addExtra(): void {
    onChange(withExtra(value, extraName));
    extraName = "";
    adding = false;
  }
</script>

<section class="screen">
  <div class="topbar">
    <button class="linkbtn" onclick={onBack}>Back</button>
    <span class="topbar-note">Step 1 of 3</span>
  </div>

  <div class="head">
    <h1 class="title">What do you have?</h1>
    <p class="lede">Count every mic and instrument in your church. The app only listens for what you add here.</p>
  </div>

  <div class="namefield">
    <label class="label" for="church-name">Name of this place</label>
    <input id="church-name" class="field" value={value.churchName} maxlength="40" autocomplete="off" oninput={(e) => onChange({ ...value, churchName: e.currentTarget.value })} />
  </div>

  <div class="panel totals" aria-live="polite">
    <div>
      <span class="label">Inputs</span>
      <span class="big">{totals.inputs}</span>
    </div>
    <div class="right">
      <span class="label">Speakers</span>
      <span class="big">{totals.speakers}</span>
    </div>
  </div>

  {#each SETUP_GROUPS as group (group.title)}
    <section class="section">
      <h2 class="h2 group-title">{group.title}</h2>
      {#each group.items as item (item.id)}
        {@const n = countOf(value, item.id)}
        <div class="item" class:none={n === 0}>
          <span>{item.name}</span>
          <div class="stepper">
            <button class="minus" onclick={() => onChange(withCount(value, item.id, n - 1))} aria-label="One fewer {item.name}">&minus;</button>
            <span class="count" aria-label="{item.name}: {n}">{n}</span>
            <button class="plus" onclick={() => onChange(withCount(value, item.id, n + 1))} aria-label="One more {item.name}">+</button>
          </div>
        </div>
      {/each}
      {#if group.title === "Strings and horns"}
        {#each value.extras as extra (extra.id)}
          <div class="item">
            <span>{extra.name}</span>
            <div class="stepper">
              <button class="minus" onclick={() => onChange(withCount(value, extra.id, extra.count - 1))} aria-label="One fewer {extra.name}">&minus;</button>
              <span class="count" aria-label="{extra.name}: {extra.count}">{extra.count}</span>
              <button class="plus" onclick={() => onChange(withCount(value, extra.id, extra.count + 1))} aria-label="One more {extra.name}">+</button>
            </div>
          </div>
        {/each}
      {/if}
    </section>
  {/each}

  {#if adding}
    <form class="add" onsubmit={(e) => { e.preventDefault(); addExtra(); }}>
      <label class="h3" for="extra">What is it called?</label>
      <input id="extra" class="field" bind:value={extraName} maxlength="30" placeholder="Flute" autocomplete="off" />
      <div class="two">
        <button class="btn light" type="submit">Add</button>
        <button class="btn outline" type="button" onclick={() => { adding = false; extraName = ""; }}>Cancel</button>
      </div>
    </form>
  {:else}
    <button class="btn dashed" onclick={() => (adding = true)}>+ Add something else</button>
  {/if}

  <button class="btn accent next" onclick={onNext}>Next: your mixer</button>
</section>

<style>
  .namefield {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .totals {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
    padding: 14px 16px;
    gap: 12px;
  }
  .totals div {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .right {
    text-align: right;
  }
  .big {
    font-size: 24px;
    font-weight: 600;
  }
  .group-title {
    margin-bottom: 4px;
  }
  .item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 48px;
  }
  .item.none {
    opacity: 0.55;
  }
  .stepper {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .stepper button {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    font: inherit;
    font-size: 22px;
    line-height: 1;
    cursor: pointer;
  }
  .minus {
    border: 1.5px solid var(--border-strong);
    background: none;
    color: var(--text);
  }
  .plus {
    border: 0;
    background: var(--text);
    color: var(--bg);
  }
  .count {
    width: 28px;
    text-align: center;
    font-size: 18px;
    font-weight: 600;
  }
  .add {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .next {
    margin-top: 8px;
  }
</style>
