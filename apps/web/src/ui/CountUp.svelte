<script lang="ts">
  import { countUp } from "./motion";

  /** A whole number that counts to its new value when it changes. */
  let { value }: { value: number } = $props();
  let shown = $state(0);
  let first = true;

  $effect(() => {
    const to = value;
    // The first value appears as it is; only later changes count.
    const from = first ? to : shown;
    first = false;
    return countUp(from, to, (v) => (shown = v));
  });
</script>

<span class="num">{shown}</span>
