<script lang="ts">
  import { rise, leave } from "./motion";
  import { toastState, dismissToast } from "./toast.svelte";
  import Icon from "./Icon.svelte";
</script>

<div class="host" aria-live="polite" role="status">
  {#if toastState.current}
    {#key toastState.current.id}
      <button type="button" class="toast {toastState.current.tone}" onclick={dismissToast} in:rise out:leave>
        <Icon name={toastState.current.tone === "error" ? "alert" : toastState.current.tone === "good" ? "check" : "info"} size={20} />
        <span>{toastState.current.text}</span>
      </button>
    {/key}
  {/if}
</div>

<style>
  .host {
    position: fixed;
    left: 0;
    right: 0;
    bottom: calc(88px + env(safe-area-inset-bottom, 0px));
    display: flex;
    justify-content: center;
    pointer-events: none;
    z-index: 70;
    padding: 0 var(--margin);
  }
  .toast {
    pointer-events: auto;
    display: flex;
    align-items: center;
    gap: var(--s2);
    max-width: var(--column);
    min-height: 48px;
    padding: var(--s2) var(--s4);
    border-radius: var(--r-pill);
    background: var(--raised);
    border: 1px solid var(--line);
    box-shadow: var(--lift-strong);
    color: var(--text);
    font-size: 14px;
    text-align: left;
    cursor: pointer;
  }
  .good {
    border-color: color-mix(in srgb, var(--good) 50%, transparent);
  }
  .error {
    border-color: color-mix(in srgb, var(--danger) 60%, transparent);
  }
</style>
