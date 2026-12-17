<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "./Icon.svelte";
  /**
   * A notice that stays until it is dealt with: info, good, warning or danger. Each has its own glyph
   * and a spoken word before the text, so the tone never rests on colour alone. Danger announces itself.
   */
  let { tone = "info", children, action }: { tone?: "info" | "good" | "warn" | "danger"; children: Snippet; action?: Snippet } = $props();
  const WORD = { info: "Note", good: "Good", warn: "Warning", danger: "Problem" } as const;
  const GLYPH = { info: "info", good: "check", warn: "alert", danger: "alert" } as const;
</script>

<div class="banner {tone}" role={tone === "danger" ? "alert" : "status"}>
  <span class="glyph"><Icon name={GLYPH[tone]} size={22} /></span>
  <div class="body">
    <p class="t-small"><span class="sr-only">{WORD[tone]}: </span>{@render children()}</p>
    {#if action}<div class="act">{@render action()}</div>{/if}
  </div>
</div>

<style>
  .banner {
    display: flex;
    gap: var(--s3);
    padding: var(--s4);
    border-radius: var(--r-lg);
    border: 1px solid var(--line);
    background: var(--surface);
    box-shadow: var(--lift);
  }
  .glyph {
    display: inline-flex;
    padding-top: 1px;
    color: var(--dim);
  }
  .body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }
  .good {
    background: var(--goodSoft);
    border-color: transparent;
    box-shadow: none;
  }
  .good .glyph {
    color: var(--good);
  }
  .warn {
    background: var(--warnSoft);
    border-color: transparent;
    box-shadow: none;
  }
  .warn .glyph {
    color: var(--warn);
  }
  .danger {
    background: var(--dangerSoft);
    border-color: color-mix(in srgb, var(--danger) 40%, transparent);
    box-shadow: none;
  }
  .danger .glyph {
    color: var(--danger);
  }
</style>
