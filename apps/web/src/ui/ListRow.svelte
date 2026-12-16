<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "./Icon.svelte";
  import { tick } from "../lib/haptics";

  /**
   * One row: a title, an optional line under it, a value on the right and a chevron when it opens
   * something. Tappable rows are buttons at least 56 px tall; plain rows are just text. `tone` marks
   * the title for the one destructive row in a list.
   */
  let {
    title,
    detail,
    value,
    chevron = false,
    selected = false,
    tone = "normal",
    disabled = false,
    onclick,
    trailing,
  }: {
    title: string;
    detail?: string | undefined;
    value?: string;
    chevron?: boolean;
    selected?: boolean;
    tone?: "normal" | "danger";
    disabled?: boolean;
    onclick?: () => void;
    trailing?: Snippet;
  } = $props();
</script>

{#snippet inner()}
  <span class="text">
    <span class="title" class:danger={tone === "danger"}>{title}</span>
    {#if detail}<span class="t-small dim">{detail}</span>{/if}
  </span>
  {#if value}<span class="t-small dim value num">{value}</span>{/if}
  {#if trailing}{@render trailing()}{/if}
  {#if selected}<span class="tick"><Icon name="check" size={20} label="Selected" /></span>{/if}
  {#if chevron}<span class="chev dim"><Icon name="chevron" size={20} /></span>{/if}
{/snippet}

{#if onclick}
  <div role="listitem" class="li"><button type="button" class="lr" {disabled} aria-current={selected || undefined} onclick={() => { tick(); onclick(); }}>{@render inner()}</button></div>
{:else}
  <div class="li" role="listitem"><div class="lr static">{@render inner()}</div></div>
{/if}

<style>
  .lr {
    display: flex;
    align-items: center;
    gap: var(--s3);
    width: 100%;
    min-height: 56px;
    padding: var(--s2) var(--s4);
    border: 0;
    background: transparent;
    color: var(--text);
    text-align: left;
    cursor: pointer;
    border-radius: 0;
  }
  .lr:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .static {
    cursor: default;
  }
  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .title {
    font-size: 17px;
    line-height: 24px;
  }
  .title.danger {
    color: var(--danger);
  }
  .tick {
    color: var(--accent);
    display: inline-flex;
  }
  .chev {
    display: inline-flex;
  }
  .value {
    white-space: nowrap;
  }
</style>
