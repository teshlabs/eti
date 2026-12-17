<script lang="ts">
  import { onMount } from "svelte";
  import { Banner, Button, Segmented, TextField, TopBar } from "./ui";
  import { progress, readVerdicts, setProblem, setSituation, writeVerdicts, type Verdicts } from "./lib/review-verdicts";
  import { shareText } from "./lib/share-text";
  import { browserDownload } from "./lib/report-share";

  /**
   * Developer: Daniel's review of the 57 written-down situations and the 50 problems. One at a
   * time, with what Etí says today beside the draft answer. Verdicts stay on the phone until he
   * shares them; `npm -w @eti/replay run review-apply` folds them into docs/eval.
   */
  let { onBack, data: given = null }: { onBack: () => void; data?: ReviewData | null } = $props();

  type ReviewData = typeof import("./review/review-data.json");
  type Kind = "situations" | "problems";

  const storage = typeof localStorage === "undefined" ? null : localStorage;
  let data = $state.raw<ReviewData | null>(null);
  let failed = $state(false);
  let kind = $state<Kind>("situations");
  let at = $state(0);
  let verdicts = $state.raw<Verdicts>(readVerdicts(storage));
  let choosing = $state(false);
  let note = $state("");
  let message = $state("");

  onMount(() => {
    // The data is a large file, so it loads only when this page opens and never on the first paint.
    if (given) data = given;
    else import("./review/review-data.json").then((m) => (data = m.default), () => (failed = true));
  });

  const items = $derived(data ? (kind === "situations" ? data.situations : data.problems) : []);
  const situation = $derived(kind === "situations" && data ? data.situations[at] ?? null : null);
  const problem = $derived(kind === "problems" && data ? data.problems[at] ?? null : null);
  const done = $derived(progress(verdicts));
  const current = $derived(situation ? verdicts.situations[situation.id] : problem ? verdicts.problems[problem.id] : undefined);
  const nameOf = (id: string | null): string => (id === null ? "Say nothing" : (data?.problems.find((p) => p.id === id)?.name ?? id));

  $effect(() => {
    // Each item opens with its own saved note.
    note = current?.note ?? "";
    choosing = false;
  });

  function save(next: Verdicts): void {
    verdicts = next;
    writeVerdicts(storage, next);
  }
  function judge(verdict: string, answer?: string | null): void {
    const n = note.trim() ? { note: note.trim() } : {};
    if (situation) save(setSituation(verdicts, situation.id, { verdict: verdict as "right" | "wrong" | "unsure", ...(answer !== undefined ? { answer } : {}), ...n }));
    if (problem) save(setProblem(verdicts, problem.id, { verdict: verdict as "approve" | "change" | "unsure", ...n }));
    if (verdict !== "wrong" || answer !== undefined) next();
  }
  function next(): void {
    // Moves to the next item without a verdict, so a second visit picks up where the first stopped.
    const has = (i: number): boolean => {
      const id = items[i]?.id ?? "";
      return kind === "situations" ? id in verdicts.situations : id in verdicts.problems;
    };
    for (let step = 1; step <= items.length; step++) {
      const i = (at + step) % items.length;
      if (!has(i)) return void (at = i);
    }
    at = Math.min(at + 1, items.length - 1);
  }
  async function share(): Promise<void> {
    const result = await shareText(JSON.stringify(verdicts, null, 1), "Etí review", "eti-review-verdicts.json", { navigator, download: browserDownload });
    message = result === "copied" ? "Copied. Paste it where you want to send it." : result === "downloaded" ? "Saved as a file." : "";
  }
</script>

<section class="page review">
  <TopBar title="Review the advice" onback={onBack} />
  {#if failed}
    <Banner tone="danger">The review list did not load.</Banner>
  {:else if !data}
    <p class="t-small dim">Loading.</p>
  {:else}
    <Segmented label="What to review" options={[{ value: "situations", label: `Situations ${done.situations}/${data.situations.length}` }, { value: "problems", label: `Problems ${done.problems}/${data.problems.length}` }]} value={kind} onchange={(k) => { kind = k; at = 0; }} />

    {#if situation}
      <article class="item">
        <p class="t-label dim">{situation.id} · {at + 1} of {data.situations.length} · {situation.moment}</p>
        <h2 class="t-card">{situation.title}</h2>
        <p class="t-body">{situation.plain}</p>
        <div class="says">
          <p class="t-label dim">Etí says now</p>
          <p class="t-body">{situation.etiSays ? situation.etiSays.instruction : "Nothing. The sound is fine."}</p>
          {#if situation.unsafe.length}<p class="t-small danger">Unsafe: {situation.unsafe.join("; ")}</p>{/if}
        </div>
        <p class="t-small dim">Draft answer: {nameOf(situation.draft.problem)}. {situation.why}</p>
        {#if current}<p class="t-small">Your verdict: {current.verdict === "wrong" ? `Wrong${"answer" in current && current.answer !== undefined ? `, should be ${nameOf(current.answer ?? null)}` : ""}` : current.verdict === "right" ? "Right" : "Not sure"}.</p>{/if}
      </article>
      <TextField label="Note (optional)" bind:value={note} />
      {#if choosing}
        <p class="t-small dim">What should Etí say first?</p>
        <div class="choices">
          <Button onclick={() => judge("wrong", null)}>Say nothing</Button>
          {#each data.problems as p (p.id)}<Button variant="quiet" onclick={() => judge("wrong", p.id)}>{p.name}</Button>{/each}
          <Button variant="quiet" onclick={() => judge("wrong")}>I'm not sure what it should say</Button>
        </div>
      {:else}
        <div class="row">
          <Button variant="primary" onclick={() => judge("right")}>Right</Button>
          <Button onclick={() => (choosing = true)}>Wrong</Button>
          <Button variant="quiet" onclick={() => judge("unsure")}>Not sure</Button>
        </div>
      {/if}
    {:else if problem}
      <article class="item">
        <p class="t-label dim">{problem.family} · {at + 1} of {data.problems.length}{problem.measurable ? "" : " · cannot be measured from one phone"}</p>
        <h2 class="t-card">{problem.name}</h2>
        <p class="t-body">{problem.words.means}</p>
        <p class="t-small dim">Why: {problem.words.why}</p>
        <p class="t-label dim">Causes</p>
        <ul class="t-small">{#each problem.causes as c (c)}<li>{c}</li>{/each}</ul>
        <p class="t-label dim">Fixes it can give</p>
        <ul class="t-small num">{#each problem.fixes as f (f)}<li>{f}</li>{/each}</ul>
        {#if problem.words.careful}<p class="t-small dim">Careful: {problem.words.careful}</p>{/if}
        {#if current}<p class="t-small">Your verdict: {current.verdict === "approve" ? "Right" : current.verdict === "change" ? "Needs a change" : "Not sure"}.</p>{/if}
      </article>
      <TextField label="What to change (optional)" bind:value={note} />
      <div class="row">
        <Button variant="primary" onclick={() => judge("approve")}>Right</Button>
        <Button onclick={() => judge("change")}>Needs a change</Button>
        <Button variant="quiet" onclick={() => judge("unsure")}>Not sure</Button>
      </div>
    {/if}

    <div class="row">
      <Button variant="quiet" disabled={at === 0} onclick={() => (at -= 1)}>Previous</Button>
      <Button variant="quiet" disabled={at >= items.length - 1} onclick={() => (at += 1)}>Next</Button>
    </div>
    <Button onclick={share}>Share my verdicts</Button>
    {#if message}<p class="t-small" aria-live="polite">{message}</p>{/if}
  {/if}
</section>

<style>
  .review {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
    padding: var(--s4);
  }
  .item {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }
  .says {
    padding: var(--s3);
    border-radius: var(--r-lg);
    background: var(--raised);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }
  .choices {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
  }
  ul {
    margin: 0;
    padding-left: var(--s4);
  }
  .danger {
    color: var(--danger);
  }
</style>
