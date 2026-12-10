<script lang="ts">
  import { INPUT_CATEGORIES, MAX_COUNT, UNSPLIT_DRUMS, type InputItem } from "./lib/inputs";
  import { countOf, drumsNeedSplit, inputTotals, withAdded, withConnection, withCount, withExtra, withTypicalBand, type InputsRecord } from "./lib/setup";
  import { cleanName, type Setup } from "./lib/setups";
  import { MAIN_WORDS, VENUES, VENUE_LABEL } from "./lib/venue";

  let { value, onChange, onNext, onBack }: { value: Setup; onChange: (next: Setup) => void; onNext: () => void; onBack: () => void } = $props();

  const totals = $derived(inputTotals(value.inputs));
  let adding = $state(false);
  let extraName = $state("");

  function changeInputs(next: InputsRecord): void {
    onChange({ ...value, inputs: next });
  }

  function addExtra(): void {
    changeInputs(withExtra(value.inputs, extraName));
    extraName = "";
    adding = false;
  }

  const added = (items: readonly InputItem[]): InputItem[] => items.filter((i) => countOf(value.inputs, i.id) > 0);
  const notAdded = (items: readonly InputItem[]): InputItem[] => items.filter((i) => countOf(value.inputs, i.id) === 0);
  const showQuickFill = $derived(totals.inputs <= 2);
</script>

<section class="screen">
  <div class="topbar">
    <button class="linkbtn" onclick={onBack}>Back</button>
    <span class="topbar-note">Step 1 of 3</span>
  </div>

  <div class="head">
    <h1 class="title">What do you have?</h1>
    <p class="lede">Add only what you have. Etí listens for these and names them in its tips.</p>
  </div>

  <div class="namefield">
    <label class="label" for="setup-name">Name of this setup</label>
    <input id="setup-name" class="field" value={value.name} maxlength="40" autocomplete="off" oninput={(e) => onChange({ ...value, name: e.currentTarget.value })} onblur={(e) => onChange({ ...value, name: cleanName(e.currentTarget.value, value.name) })} />
  </div>

  <section class="section">
    <h2 class="h3">What kind of place</h2>
    <div class="chip-row" role="radiogroup" aria-label="What kind of place">
      {#each VENUES as venue (venue)}
        <button class="chipbtn" class:on={value.venue === venue} role="radio" aria-checked={value.venue === venue} onclick={() => onChange({ ...value, venue })}>{VENUE_LABEL[venue]}</button>
      {/each}
    </div>
  </section>

  <section class="section">
    <h2 class="h3">What do you call the main speakers?</h2>
    <div class="chip-row" role="radiogroup" aria-label="What you call the main speakers">
      {#each MAIN_WORDS as word (word)}
        <button class="chipbtn" class:on={value.mainWord === word} role="radio" aria-checked={value.mainWord === word} onclick={() => onChange({ ...value, mainWord: word })}>{word}</button>
      {/each}
    </div>
  </section>

  {#if showQuickFill}
    <button class="btn outline" onclick={() => changeInputs(withTypicalBand(value.inputs))}>Fill in a typical church band</button>
  {/if}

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

  {#if drumsNeedSplit(value.inputs)}
    <p class="notice" role="status">Tell Etí which drum mics you have.</p>
  {/if}

  {#each INPUT_CATEGORIES as category (category.id)}
    {@const have = added(category.items)}
    {@const rest = notAdded(category.items)}
    <section class="section">
      <h2 class="h2 group-title">{category.title}</h2>

      {#if category.id === "drums" && drumsNeedSplit(value.inputs)}
        {@const n = countOf(value.inputs, UNSPLIT_DRUMS.id)}
        <div class="item">
          <span>{UNSPLIT_DRUMS.name}</span>
          <div class="stepper">
            <button class="minus" onclick={() => changeInputs(withCount(value.inputs, UNSPLIT_DRUMS.id, n - 1))} aria-label="Remove {UNSPLIT_DRUMS.name}">&minus;</button>
            <span class="count" aria-label="{UNSPLIT_DRUMS.name}: {n}">{n}</span>
          </div>
        </div>
      {/if}

      {#each have as item (item.id)}
        {@const n = countOf(value.inputs, item.id)}
        <div class="item">
          <span class="name">
            {item.name}
            {#if item.single}<span class="dim small">The pastor and the lead singer use this one.</span>{/if}
          </span>
          {#if item.single}
            <button class="minus" onclick={() => changeInputs(withCount(value.inputs, item.id, 0))} aria-label="Remove {item.name}">&minus;</button>
          {:else}
            <div class="stepper">
              <button class="minus" onclick={() => changeInputs(withCount(value.inputs, item.id, n - 1))} aria-label="One fewer {item.name}">&minus;</button>
              <span class="count" aria-label="{item.name}: {n}">{n}</span>
              <button class="plus" onclick={() => changeInputs(withCount(value.inputs, item.id, n + 1))} disabled={n >= MAX_COUNT} aria-label="One more {item.name}">+</button>
            </div>
          {/if}
        </div>
        {#if item.connectable}
          <div class="connect" role="radiogroup" aria-label="How {item.name} is connected">
            <button class="chipbtn" class:on={value.inputs.connections[item.id] === "di"} role="radio" aria-checked={value.inputs.connections[item.id] === "di"} onclick={() => changeInputs(withConnection(value.inputs, item.id, "di"))}>Plugged in <span class="small">DI</span></button>
            <button class="chipbtn" class:on={value.inputs.connections[item.id] === "miked"} role="radio" aria-checked={value.inputs.connections[item.id] === "miked"} onclick={() => changeInputs(withConnection(value.inputs, item.id, "miked"))}>Miked</button>
          </div>
        {/if}
      {/each}

      {#if category.id === "strings"}
        {#each value.inputs.extras as extra (extra.id)}
          <div class="item">
            <span>{extra.name}</span>
            <div class="stepper">
              <button class="minus" onclick={() => changeInputs(withCount(value.inputs, extra.id, extra.count - 1))} aria-label="One fewer {extra.name}">&minus;</button>
              <span class="count" aria-label="{extra.name}: {extra.count}">{extra.count}</span>
              <button class="plus" onclick={() => changeInputs(withCount(value.inputs, extra.id, extra.count + 1))} aria-label="One more {extra.name}">+</button>
            </div>
          </div>
        {/each}
      {/if}

      {#if rest.length > 0}
        <div class="adds">
          {#each rest as item (item.id)}
            <button class="addbtn" onclick={() => changeInputs(withAdded(value.inputs, item.id))}>+ {item.name}</button>
          {/each}
        </div>
      {/if}
    </section>
  {/each}

  {#if adding}
    <form class="add" onsubmit={(e) => { e.preventDefault(); addExtra(); }}>
      <label class="h3" for="extra">What is it called?</label>
      <input id="extra" class="field" bind:value={extraName} maxlength="30" placeholder="Harp" autocomplete="off" />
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
    gap: 12px;
  }
  .name {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .small {
    font-size: 13px;
  }
  .stepper {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .stepper button,
  .item > .minus {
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
  .plus:disabled {
    opacity: 0.4;
  }
  .count {
    width: 28px;
    text-align: center;
    font-size: 18px;
    font-weight: 600;
  }
  .connect {
    display: flex;
    gap: 8px;
    padding-bottom: 6px;
  }
  .chipbtn {
    min-height: 44px;
    padding: 0 16px;
    border-radius: 22px;
    border: 1.5px solid var(--border-strong);
    background: none;
    color: var(--text);
    font: inherit;
    cursor: pointer;
  }
  .chipbtn.on {
    background: var(--text);
    color: var(--bg);
    border-color: var(--text);
  }
  .adds {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 6px;
  }
  .addbtn {
    min-height: 44px;
    padding: 0 14px;
    border-radius: 22px;
    border: 1.5px dashed var(--border-strong);
    background: none;
    color: var(--text);
    font: inherit;
    cursor: pointer;
  }
  .notice {
    border: 1px solid var(--accent);
    border-radius: 14px;
    padding: 12px 16px;
    color: var(--accent);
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
