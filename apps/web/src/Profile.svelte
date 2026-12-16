<script lang="ts">
  import { GlassButton, PrimaryButton } from "./ui";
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

<section class="profile k-screen">
  <div class="bar"><button type="button" class="back" onclick={onBack}>Back</button><h1>Profile</h1></div>
  {#if storageProblem}<p class="warn" role="status">{storageProblem}</p>{/if}

  <section aria-labelledby="who-h">
    <h2 id="who-h" class="label">You</h2>
    {#if account}
      <div class="g cap row"><span class="name">{account.name}</span><span class="dim small">{account.email} · signed in with {how}</span></div>
    {:else}
      <div class="g cap row"><span class="name">Using Etí without an account</span><span class="dim small">Everything is kept on this phone only.</span></div>
      <GlassButton size="fix" onclick={onSignIn}>Sign in or create an account</GlassButton>
    {/if}
  </section>

  <section aria-labelledby="venues-h">
    <h2 id="venues-h" class="label">Your venues</h2>
    {#each venues as v (v.id)}
      <div class="g cap venue" class:on={v.id === currentVenueId}>
        <button type="button" class="pick" aria-current={v.id === currentVenueId ? "true" : undefined} onclick={() => onSwitchVenue(v.id)}>
          <span class="name">{v.name}</span><span class="dim small">{VENUE_LABEL[v.kind]}{v.id === currentVenueId ? " · In use" : ""}</span>
        </button>
        <div class="manage">
          <button type="button" class="textlink" onclick={() => begin({ kind: "rename", id: v.id })}>Rename</button>
          <button type="button" class="textlink" onclick={() => onCopyVenue(v.id)}>Copy</button>
          <button type="button" class="textlink" onclick={() => begin({ kind: "delete", id: v.id })}>Delete</button>
        </div>
      </div>
    {/each}

    {#if mode.kind === "add" || mode.kind === "rename"}
      <form class="confirm" onsubmit={submit}>
        <label for="venue-draft" class="label">{mode.kind === "add" ? "Name of the new venue" : "New name"}</label>
        <input id="venue-draft" class="field" bind:value={draft} maxlength="40" autocomplete="off" />
        {#if mode.kind === "add"}
          <div class="kinds" role="radiogroup" aria-label="What kind of place">
            {#each VENUES as k (k)}<button type="button" role="radio" aria-checked={draftKind === k} class="kind" class:on={draftKind === k} onclick={() => (draftKind = k)}>{VENUE_LABEL[k]}</button>{/each}
          </div>
        {/if}
        <div class="actions"><PrimaryButton size="fix">{mode.kind === "add" ? "Add venue" : "Save name"}</PrimaryButton><GlassButton size="fix" onclick={() => (mode = { kind: "none" })}>Cancel</GlassButton></div>
      </form>
    {:else if mode.kind === "delete" && target}
      <div class="confirm" role="alertdialog" aria-label="Delete {target.name}">
        <h3>Delete {target.name}?</h3>
        <p class="dim">Its room check, phone calibration, every setup in it and their past services will be gone from this phone. This cannot be undone.</p>
        <div class="actions"><PrimaryButton size="fix" onclick={() => { onDeleteVenue(target.id); mode = { kind: "none" }; }}>Delete {target.name}</PrimaryButton><GlassButton size="fix" onclick={() => (mode = { kind: "none" })}>Keep it</GlassButton></div>
      </div>
    {:else}
      <button type="button" class="textlink" onclick={() => begin({ kind: "add" })}>Add a venue</button>
    {/if}
  </section>

  <Appearance />

  <section aria-labelledby="more-h">
    <h2 id="more-h" class="label">More</h2>
    <GlassButton size="fix" onclick={onAbout}>About Etí and settings</GlassButton>
    {#if account}
      <GlassButton size="fix" onclick={onSignOut}>Sign out</GlassButton>
      {#if mode.kind === "deleteAccount"}
        <div class="confirm" role="alertdialog" aria-label="Delete account">
          <h3>Delete your account?</h3>
          <p class="dim">This removes {account.email}, all {venues.length} {venues.length === 1 ? "venue" : "venues"}, their setups and past services from this phone. Setups made without an account stay. This cannot be undone.</p>
          <label for="sure" class="label">Type DELETE to confirm</label>
          <input id="sure" class="field" bind:value={sure} autocomplete="off" autocapitalize="characters" />
          <div class="actions"><PrimaryButton size="fix" disabled={sure.trim().toUpperCase() !== "DELETE"} onclick={onDeleteAccount}>Delete my account</PrimaryButton><GlassButton size="fix" onclick={() => (mode = { kind: "none" })}>Keep it</GlassButton></div>
        </div>
      {:else}
        <button type="button" class="textlink danger" onclick={() => begin({ kind: "deleteAccount" })}>Delete account</button>
      {/if}
    {/if}
  </section>
</section>

<style>
  .profile {
    display: flex;
    flex-direction: column;
    gap: 22px;
    padding: calc(12px + env(safe-area-inset-top)) 16px 32px;
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  h1 {
    margin: 0;
    font-size: 24px;
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .row,
  .venue {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 4px;
    padding: 14px 16px;
    text-align: left;
  }
  .venue.on {
    outline: 1px solid var(--acc);
  }
  .pick {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-height: 44px;
    background: none;
    border: 0;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .name {
    font-weight: 600;
    font-size: 17px;
  }
  .small {
    font-size: 14px;
  }
  .manage,
  .actions {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
  .actions > :global(*) {
    flex: 1;
  }
  .textlink,
  .back {
    min-height: 44px;
    min-width: 44px;
    background: none;
    border: 0;
    color: var(--text);
    font: inherit;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
    text-align: left;
  }
  .back {
    text-decoration: none;
    font-weight: 600;
  }
  .danger {
    color: var(--danger, #ff6b5e);
  }
  .confirm {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .confirm h3 {
    margin: 0;
  }
  .field {
    box-sizing: border-box;
    height: 52px;
    padding: 0 14px;
    font: inherit;
    font-size: 17px;
    color: var(--text);
    background: transparent;
    border: 1px solid var(--line, currentColor);
    border-radius: 14px;
  }
  .kinds {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }
  .kind {
    min-height: 48px;
    border-radius: 14px;
    border: 1px solid var(--line, currentColor);
    background: none;
    color: var(--text);
    font: inherit;
    cursor: pointer;
  }
  .kind.on {
    background: var(--acc);
    color: var(--accText);
    border-color: transparent;
    font-weight: 700;
  }
  .warn {
    margin: 0;
    color: var(--accent, var(--text));
  }
  button:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--acc);
    outline-offset: 2px;
  }
</style>
