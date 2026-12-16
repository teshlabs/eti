<script lang="ts">
  import { INPUT_CATEGORIES, MAX_COUNT, UNSPLIT_DRUMS, nextChipCount, type InputItem } from "./lib/inputs";
  import { countOf, defaultInputs, drumsNeedSplit, inputTotals, withAdded, withConnection, withCount, withExtra, withTypicalBand, type InputsRecord } from "./lib/setup";
  import { cleanName, type Setup } from "./lib/setups";
  import { MAIN_WORDS, VENUES, VENUE_LABEL } from "./lib/venue";
  import { Chip, GlassButton, PrimaryButton, StepDots } from "./ui";

  let { value, onChange, onNext, onBack }: { value: Setup; onChange: (next: Setup) => void; onNext: () => void; onBack: () => void } = $props();

  const totals = $derived(inputTotals(value.inputs));
  let adding = $state(false);
  let extraName = $state("");

  function changeInputs(next: InputsRecord): void {
    onChange({ ...value, inputs: next });
  }

  function addOne(id: string): void {
    const n = countOf(value.inputs, id);
    changeInputs(n === 0 ? withAdded(value.inputs, id) : withCount(value.inputs, id, nextChipCount(n)));
  }
  function removeOne(id: string): void {
    changeInputs(withCount(value.inputs, id, countOf(value.inputs, id) - 1));
  }

  function addExtra(): void {
    changeInputs(withExtra(value.inputs, extraName));
    extraName = "";
    adding = false;
  }

  const showQuickFill = $derived(totals.inputs <= 2);
  const mainVoice = INPUT_CATEGORIES[0]!.items[0]!;
  const moreVoices = INPUT_CATEGORIES[0]!.items.slice(1);
  const otherCategories = INPUT_CATEGORIES.slice(1);
</script>

<section class="screen k-screen">
  <header class="topbar">
    <GlassButton size="icon" label="Back" onclick={onBack}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
    </GlassButton>
    <StepDots step={1} />
    <span class="spacer" aria-hidden="true"></span>
  </header>

  <section class="head">
    <h1 class="title">What is on your stage?</h1>
    <p class="lede dim">Tap what you have. Tap again for more than one.</p>
  </section>

  <div class="namefield">
    <label class="label" for="setup-name">Name of this setup</label>
    <input id="setup-name" class="field" value={value.name} maxlength="40" autocomplete="off" oninput={(e) => onChange({ ...value, name: e.currentTarget.value })} onblur={(e) => onChange({ ...value, name: cleanName(e.currentTarget.value, value.name) })} />
  </div>

  <section class="section">
    <h2 class="h3">What kind of place</h2>
    <div class="chip-row" role="radiogroup" aria-label="What kind of place">
      {#each VENUES as venue (venue)}
        <button class="pillbtn" class:on={value.venue === venue} role="radio" aria-checked={value.venue === venue} onclick={() => onChange({ ...value, venue })}>{VENUE_LABEL[venue]}</button>
      {/each}
    </div>
  </section>

  <section class="section">
    <h2 class="h3">What do you call the main speakers?</h2>
    <div class="chip-row" role="radiogroup" aria-label="What you call the main speakers">
      {#each MAIN_WORDS as word (word)}
        <button class="pillbtn" class:on={value.mainWord === word} role="radio" aria-checked={value.mainWord === word} onclick={() => onChange({ ...value, mainWord: word })}>{word}</button>
      {/each}
    </div>
  </section>

  {#if showQuickFill}
    <button class="btn outline" onclick={() => changeInputs(withTypicalBand(value.inputs))}>Fill in a typical church band</button>
  {/if}

  <section class="g cap totals" aria-live="polite">
    <span class="dim">On your stage</span>
    <span class="num big">{totals.inputs} inputs</span>
  </section>

  {#if drumsNeedSplit(value.inputs)}
    <p class="notice" role="status">Tell Etí which drum mics you have.</p>
  {/if}

  <section class="section">
    <h2 class="h3 group-title">Voices</h2>
    <div class="chip-wrap">
      <Chip name={mainVoice.name} detail="pastor and lead" fixed />
    </div>
  </section>

  <section class="section">
    <h2 class="h3 group-title">More voices</h2>
    <div class="chip-wrap">
      {#each moreVoices as item (item.id)}
        {@const n = countOf(value.inputs, item.id)}
        <Chip name={item.name} count={n} label="{item.name}{n > 0 ? `, ${n} added, tap to add another` : ', tap to add'}" onclick={() => addOne(item.id)} onminus={() => removeOne(item.id)} />
      {/each}
    </div>
  </section>

  {#each otherCategories as category (category.id)}
    <section class="section">
      <h2 class="h3 group-title">{category.title}</h2>

      {#if category.id === "drums" && drumsNeedSplit(value.inputs)}
        {@const n = countOf(value.inputs, UNSPLIT_DRUMS.id)}
        <div class="chip-wrap">
          <Chip name={UNSPLIT_DRUMS.name} count={n} label="{UNSPLIT_DRUMS.name}: {n}" onminus={() => removeOne(UNSPLIT_DRUMS.id)} />
        </div>
      {/if}

      <div class="chip-wrap">
        {#each category.items as item (item.id)}
          {@const n = countOf(value.inputs, item.id)}
          <Chip name={item.name} count={n} label="{item.name}{n > 0 ? `, ${n} added, tap to add another` : ', tap to add'}" onclick={() => addOne(item.id)} onminus={() => removeOne(item.id)} />
          {#if item.connectable && n > 0}
            <div class="connect" role="radiogroup" aria-label="How {item.name} is connected">
              <button class="pillbtn small" class:on={value.inputs.connections[item.id] === "di"} role="radio" aria-checked={value.inputs.connections[item.id] === "di"} onclick={() => changeInputs(withConnection(value.inputs, item.id, "di"))}>Plugged in <span class="dim">DI</span></button>
              <button class="pillbtn small" class:on={value.inputs.connections[item.id] === "miked"} role="radio" aria-checked={value.inputs.connections[item.id] === "miked"} onclick={() => changeInputs(withConnection(value.inputs, item.id, "miked"))}>Miked</button>
            </div>
          {/if}
        {/each}

        {#if category.id === "strings"}
          {#each value.inputs.extras as extra (extra.id)}
            <Chip name={extra.name} count={extra.count} label="{extra.name}: {extra.count}" onclick={() => changeInputs(withCount(value.inputs, extra.id, Math.min(extra.count + 1, MAX_COUNT)))} onminus={() => changeInputs(withCount(value.inputs, extra.id, extra.count - 1))} />
          {/each}
        {/if}
      </div>
    </section>
  {/each}

  {#if adding}
    <form class="add" onsubmit={(e) => { e.preventDefault(); addExtra(); }}>
      <label class="h3" for="extra">What is it called?</label>
      <input id="extra" class="field" bind:value={extraName} maxlength="30" placeholder="Harp" autocomplete="off" />
      <div class="two">
        <PrimaryButton size="fix">Add</PrimaryButton>
        <GlassButton size="fix" onclick={() => { adding = false; extraName = ""; }}>Cancel</GlassButton>
      </div>
    </form>
  {:else}
    <button class="btn dashed" onclick={() => (adding = true)}>+ Add something else</button>
  {/if}

  <div class="spacer-bottom" aria-hidden="true"></div>
</section>

<div class="bar g cap">
  <GlassButton size="ghost" onclick={() => changeInputs(defaultInputs())}>Start over</GlassButton>
  <PrimaryButton size="bar" onclick={onNext}>Next: your mixer</PrimaryButton>
</div>

<style>
  .screen {
    padding: 0 16px 110px;
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .topbar {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: calc(16px + env(safe-area-inset-top, 0px)) 0 0;
  }
  .spacer {
    width: 44px;
  }
  .head {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: 6px;
  }
  .title {
    margin: 0;
    font-size: 30px;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
  .lede {
    margin: 0;
    font-size: 14px;
  }
  .namefield {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .label {
    font-size: 13px;
    color: var(--dim);
  }
  .field {
    min-height: 48px;
    border-radius: 12px;
    border: 1.5px solid var(--border-strong);
    background: transparent;
    color: var(--text);
    padding: 0 14px;
    font: inherit;
    font-size: 16px;
  }
  .section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .h3 {
    margin: 0;
    font-size: 13px;
    font-weight: 500;
    color: var(--dim);
  }
  .group-title {
    margin-bottom: 2px;
  }
  .chip-row,
  .chip-wrap {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .pillbtn {
    min-height: 44px;
    padding: 0 16px;
    border-radius: 999px;
    border: 1.5px solid var(--border-strong);
    background: none;
    color: var(--text);
    font: inherit;
    cursor: pointer;
  }
  .pillbtn.small {
    min-height: 44px;
    font-size: 14px;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .pillbtn.on {
    background: var(--text);
    color: var(--bg);
    border-color: var(--text);
  }
  .connect {
    display: flex;
    gap: 8px;
  }
  .totals {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
    padding: 10px 18px;
    border-radius: 999px;
  }
  .big {
    font-size: 20px;
    font-weight: 700;
  }
  .notice {
    margin: 0;
    border: 1px solid var(--acc);
    border-radius: 14px;
    padding: 12px 16px;
    color: var(--acc);
  }
  .btn {
    min-height: 48px;
    border-radius: 12px;
    border: 1.5px solid var(--border-strong);
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 15px;
    font-weight: 600;
    cursor: pointer;
  }
  .btn.dashed {
    border-style: dashed;
    align-self: flex-start;
    padding: 0 16px;
  }
  .btn.outline {
    padding: 0 16px;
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
  .spacer-bottom {
    height: 4px;
  }
  .bar {
    position: fixed;
    left: 16px;
    right: 16px;
    bottom: calc(22px + env(safe-area-inset-bottom, 0px));
    max-width: calc(min(520px, 100vw) - 32px);
    margin: 0 auto;
    padding: 6px;
    border-radius: 999px;
    display: flex;
    gap: 6px;
  }
</style>
