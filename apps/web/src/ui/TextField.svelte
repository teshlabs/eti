<script lang="ts">
  import type { Snippet } from "svelte";
  /**
   * A text field: the label above it (always visible, never a placeholder), a hint under it, and an
   * error that replaces the hint and says what to do. The edge is the 3:1 control colour; an error
   * adds a word and a danger edge, so it is not colour alone.
   */
  let {
    label,
    value = $bindable(""),
    type = "text",
    hint,
    error,
    autocomplete,
    inputmode,
    disabled = false,
    id,
    trailing,
    oninput,
    onblur,
  }: {
    label: string;
    value?: string;
    type?: "text" | "email" | "password" | "search";
    hint?: string;
    error?: string;
    autocomplete?: import("svelte/elements").FullAutoFill | null | undefined;
    inputmode?: "text" | "email" | "numeric" | "search";
    disabled?: boolean;
    id?: string;
    trailing?: Snippet;
    oninput?: () => void;
    onblur?: () => void;
  } = $props();
  const uid = $props.id();
  const fieldId = $derived(id ?? `f-${uid}`);
</script>

<div class="tf">
  <label for={fieldId} class="t-small">{label}</label>
  <div class="box" class:bad={!!error}>
    <input id={fieldId} {type} bind:value {autocomplete} {inputmode} {disabled} aria-invalid={error ? "true" : undefined} aria-describedby={error || hint ? `${fieldId}-d` : undefined} oninput={() => oninput?.()} onblur={() => onblur?.()} />
    {#if trailing}{@render trailing()}{/if}
  </div>
  {#if error}<p id="{fieldId}-d" class="t-small err" role="alert">{error}</p>{:else if hint}<p id="{fieldId}-d" class="t-small dim">{hint}</p>{/if}
</div>

<style>
  .tf {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
  }
  label {
    font-weight: 500;
  }
  .box {
    display: flex;
    align-items: center;
    min-height: 52px;
    border: 1.5px solid color-mix(in srgb, var(--text) 24%, transparent);
    border-radius: var(--r-md);
    background: var(--surface);
    padding-right: 2px;
  }
  .box:focus-within {
    border-color: var(--text);
    outline: 2px solid var(--text);
    outline-offset: 1px;
  }
  .box.bad {
    border-color: var(--danger);
  }
  input {
    flex: 1;
    min-width: 0;
    min-height: 50px;
    border: 0;
    background: transparent;
    padding: 0 var(--s3);
    font-size: 17px;
    outline: none;
  }
  input:disabled {
    opacity: 0.5;
  }
  .err {
    color: var(--danger);
  }
</style>
