<script lang="ts">
  import { INPUT_CATEGORIES, MAX_COUNT, UNSPLIT_DRUMS, nextChipCount, type InputItem } from "./lib/inputs";
  import { countOf, defaultInputs, drumsNeedSplit, inputTotals, withAdded, withConnection, withCount, withExtra, withTypicalBand, type InputsRecord } from "./lib/setup";
  import { cleanName, type Setup } from "./lib/setups";
  import { MAIN_WORDS, VENUES, VENUE_LABEL } from "./lib/venue";
  import { ActionBar, Banner, Button, Chip, Segmented, Steps, TextField, TopBar } from "./ui";

  let { value, onChange, onNext, onBack }: { value: Setup; onChange: (next: Setup) => void; onNext: () => void; onBack: () => void } = $props();

  const totals = $derived(inputTotals(value.inputs));
  // svelte-ignore state_referenced_locally
  let nameField = $state(value.name);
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

<section class="page setup">
  <TopBar onback={onBack}>
    {#snippet right()}<Steps step={1} />{/snippet}
  </TopBar>

  <header class="stack">
    <h1 class="t-title">What is on your stage?</h1>
    <p class="t-body dim">Tap what you have. Tap again for more than one.</p>
  </header>

  <TextField label="Name of this setup" id="setup-name" bind:value={nameField} autocomplete="off" oninput={() => onChange({ ...value, name: nameField })} onblur={() => { nameField = cleanName(nameField, value.name); onChange({ ...value, name: nameField }); }} />

  <section class="stack">
    <h2 class="t-card">What kind of place</h2>
    <Segmented label="What kind of place" options={VENUES.map((v) => ({ value: v, label: VENUE_LABEL[v] }))} value={value.venue} onchange={(venue) => onChange({ ...value, venue })} />
  </section>

  <section class="stack">
    <h2 class="t-card">What do you call the main speakers?</h2>
    <div class="chip-row" role="radiogroup" aria-label="What you call the main speakers">
      {#each MAIN_WORDS as word (word)}
        <button class="pillbtn" class:on={value.mainWord === word} role="radio" aria-checked={value.mainWord === word} onclick={() => onChange({ ...value, mainWord: word })}>{word}</button>
      {/each}
    </div>
  </section>

  {#if showQuickFill}
    <Button onclick={() => changeInputs(withTypicalBand(value.inputs))}>Fill in a typical church band</Button>
  {/if}

  <section class="totals" aria-live="polite">
    <span class="t-small dim">On your stage</span>
    <span class="num total">{totals.inputs} inputs</span>
  </section>

  {#if drumsNeedSplit(value.inputs)}
    <Banner tone="warn">Tell Etí which drum mics you have.</Banner>
  {/if}

  <section class="stack">
    <h2 class="t-label dim">Voices</h2>
    <div class="chip-wrap">
      <Chip name={mainVoice.name} detail="pastor and lead" fixed />
    </div>
  </section>

  <section class="stack">
    <h2 class="t-label dim">More voices</h2>
    <div class="chip-wrap">
      {#each moreVoices as item (item.id)}
        {@const n = countOf(value.inputs, item.id)}
        <Chip name={item.name} count={n} label="{item.name}{n > 0 ? `, ${n} added, tap to add another` : ', tap to add'}" onclick={() => addOne(item.id)} onminus={() => removeOne(item.id)} />
      {/each}
    </div>
  </section>

  {#each otherCategories as category (category.id)}
    <section class="stack">
      <h2 class="t-label dim">{category.title}</h2>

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
    <form class="panel" onsubmit={(e) => { e.preventDefault(); addExtra(); }}>
      <TextField label="What is it called?" id="extra" bind:value={extraName} autocomplete="off" hint="For example: Harp" />
      <Button variant="primary" type="submit">Add</Button>
      <Button onclick={() => { adding = false; extraName = ""; }}>Cancel</Button>
    </form>
  {:else}
    <Button onclick={() => (adding = true)}>Add something else</Button>
  {/if}
</section>

<ActionBar>
  <Button variant="quiet" full={false} onclick={() => changeInputs(defaultInputs())}>Start over</Button>
  <Button variant="primary" onclick={onNext}>Next: your mixer</Button>
</ActionBar>

<style>
  .setup {
    padding-bottom: 112px;
  }
  .chip-row,
  .chip-wrap {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }
  .pillbtn {
    min-height: 44px;
    padding: 0 var(--s4);
    border-radius: var(--r-md);
    border: 1px solid var(--faint);
    background: transparent;
    color: var(--text);
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
  }
  .pillbtn.small {
    display: flex;
    align-items: center;
    gap: var(--s1);
  }
  .pillbtn.on {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--onAccent);
  }
  .connect {
    display: flex;
    gap: var(--s2);
  }
  .totals {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    min-height: 48px;
    padding: 0 var(--s4);
  }
  .total {
    font-size: 20px;
    font-weight: 700;
  }
</style>
