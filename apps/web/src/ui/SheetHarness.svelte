<script lang="ts">
  import Sheet from "./Sheet.svelte";
  let { open, onclose }: { open: boolean; onclose: () => void } = $props();
</script>

<Sheet {open} label="Test sheet" {onclose}><p>Hello</p></Sheet>
