<script lang="ts">
  import { Banner, Button, Dialog, ListGroup, ListRow, SectionHeader, Segmented, TextField, TopBar } from "./ui";
  import Appearance from "./Appearance.svelte";
  import type { Account, Venue } from "./lib/accounts/types";
  import { VENUES, VENUE_LABEL, type VenueType } from "./lib/venue";

  /** Profile: who is using Etí, their venues (switch, add, rename, copy, delete), appearance, sign out, delete account. */
  let {
    account,
    venues,
    currentVenueId,
    storageProblem,
    onSwitchVenue,
    onAddVenue,
    onRenameVenue,
    onCopyVenue,
    onDeleteVenue,
    onSignOut,
    onDeleteAccount,
    onSignIn,
    onAbout,
    setupName = "",
    onEditSetup,
    onBack,
  }: {
    account: Account | null;
    venues: Venue[];
    currentVenueId: string;
    storageProblem: string;
    onSwitchVenue: (id: string) => void;
    onAddVenue: (name: string, kind: VenueType) => void;
    onRenameVenue: (id: string, name: string) => void;
    onCopyVenue: (id: string) => void;
    onDeleteVenue: (id: string) => void;
    onSignOut: () => void;
    onDeleteAccount: () => void;
    onSignIn: () => void;
    onAbout: () => void;
    /** The setup in use; once it is set up, this is where it is changed, since Setup leaves the tab bar. */
    setupName?: string;
    onEditSetup?: (() => void) | undefined;
    onBack: () => void;
  } = $props();

  type Mode = { kind: "none" } | { kind: "add" } | { kind: "rename"; id: string } | { kind: "delete"; id: string } | { kind: "deleteAccount" };
  let mode = $state<Mode>({ kind: "none" });
  let draft = $state("");
  let draftKind = $state<VenueType>("church");
  let sure = $state("");

  const target = $derived.by(() => {
    const m = mode;
    return m.kind === "rename" || m.kind === "delete" ? venues.find((v) => v.id === m.id) : undefined;
  });
  const how = $derived(account ? (account.method === "google" ? "Google" : "Email") : "");

  function begin(next: Mode): void {
    mode = next;
    sure = "";
    draft = next.kind === "rename" ? (venues.find((v) => v.id === next.id)?.name ?? "") : "";
  }
  function submit(e: Event): void {
    e.preventDefault();
    if (draft.trim() === "") return;
    if (mode.kind === "add") onAddVenue(draft, draftKind);
    else if (mode.kind === "rename") onRenameVenue(mode.id, draft);
    mode = { kind: "none" };
  }
</script>

<section class="page profile">
  <TopBar onback={onBack} />
  {#if storageProblem}<Banner tone="warn">{storageProblem}</Banner>{/if}

  <!-- Who is signed in is the first thing this page answers, so it is the title, not a row in a list. -->
  <header class="who" aria-label="You">
    {#if account}
      <span class="initial" aria-hidden="true">{account.name.trim().charAt(0).toUpperCase() || "E"}</span>
      <h1 class="t-title">{account.name}</h1>
      <p class="t-small dim">{account.email} · signed in with {how}</p>
    {:else}
      <h1 class="t-title">Using Etí without an account</h1>
      <p class="t-body dim">Everything is kept on this phone only.</p>
      <Button onclick={onSignIn}>Sign in or create an account</Button>
    {/if}
  </header>

  <!-- Light and Dark sit right under the name: it is the setting people come to this page for most. -->
  <Appearance />

  <section class="stack" aria-labelledby="venues-h">
    <SectionHeader title="Your venues" />
    <span id="venues-h" class="sr-only">Your venues</span>
    {#each venues as v (v.id)}
      <div class="venue" class:on={v.id === currentVenueId}>
        <ListGroup label={v.name}>
          <ListRow title={v.name} detail="{VENUE_LABEL[v.kind]}{v.id === currentVenueId ? ' · In use' : ''}" selected={v.id === currentVenueId} onclick={() => onSwitchVenue(v.id)} />
        </ListGroup>
        <div class="manage">
          <Button variant="quiet" size="sm" full={false} onclick={() => begin({ kind: "rename", id: v.id })}>Rename</Button>
          <Button variant="quiet" size="sm" full={false} onclick={() => onCopyVenue(v.id)}>Copy</Button>
          <Button variant="quiet" size="sm" full={false} onclick={() => begin({ kind: "delete", id: v.id })}>Delete</Button>
        </div>
      </div>
    {/each}
    {#if onEditSetup}
      <Button onclick={onEditSetup}>{setupName ? `Change the setup for ${setupName}` : "Change the setup"}</Button>
    {/if}

    {#if mode.kind === "add" || mode.kind === "rename"}
      <form class="panel" onsubmit={submit}>
        <TextField label={mode.kind === "add" ? "Name of the new venue" : "New name"} bind:value={draft} autocomplete="off" />
        {#if mode.kind === "add"}
          <Segmented label="What kind of place" options={VENUES.map((k) => ({ value: k, label: VENUE_LABEL[k] }))} value={draftKind} onchange={(k) => (draftKind = k)} />
        {/if}
        <Button variant="primary" type="submit">{mode.kind === "add" ? "Add venue" : "Save name"}</Button>
        <Button onclick={() => (mode = { kind: "none" })}>Cancel</Button>
      </form>
    {:else}
      <Button onclick={() => begin({ kind: "add" })}>Add a venue</Button>
    {/if}
  </section>

  <section class="stack" aria-labelledby="more-h">
    <SectionHeader title="More" />
    <span id="more-h" class="sr-only">More</span>
    <Button onclick={onAbout}>About Etí and settings</Button>
    {#if account}
      <Button onclick={onSignOut}>Sign out</Button>
      <Button variant="danger-quiet" onclick={() => begin({ kind: "deleteAccount" })}>Delete account</Button>
    {/if}
  </section>
</section>

<Dialog open={mode.kind === "delete" && !!target} title="Delete {target?.name ?? ''}?" onclose={() => (mode = { kind: "none" })}>
  <p class="t-body dim">Its room check, phone calibration, every setup in it and their past services will be gone from this phone. This cannot be undone.</p>
  {#snippet actions()}
    <Button variant="danger" onclick={() => { if (target) onDeleteVenue(target.id); mode = { kind: "none" }; }}>Delete {target?.name ?? ""}</Button>
    <Button onclick={() => (mode = { kind: "none" })}>Keep it</Button>
  {/snippet}
</Dialog>

<Dialog open={mode.kind === "deleteAccount" && !!account} title="Delete your account?" onclose={() => (mode = { kind: "none" })}>
  {#if account}<p class="t-body dim">This removes {account.email}, all {venues.length} {venues.length === 1 ? "venue" : "venues"}, their setups and past services from this phone. Setups made without an account stay. This cannot be undone.</p>{/if}
  <TextField label="Type DELETE to confirm" bind:value={sure} autocomplete="off" />
  {#snippet actions()}
    <Button variant="danger" disabled={sure.trim().toUpperCase() !== "DELETE"} onclick={onDeleteAccount}>Delete my account</Button>
    <Button onclick={() => (mode = { kind: "none" })}>Keep it</Button>
  {/snippet}
</Dialog>

<style>
  .who {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--s2);
    padding-top: var(--s2);
  }
  .who h1,
  .who p {
    margin: 0;
  }
  .initial {
    width: 56px;
    height: 56px;
    border-radius: 50%;
    background: var(--text);
    color: var(--base);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 24px;
    font-weight: 700;
    margin-bottom: var(--s1);
  }
  .venue {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
  }
  .manage {
    display: flex;
    gap: var(--s1);
    padding-left: var(--s2);
  }
</style>
