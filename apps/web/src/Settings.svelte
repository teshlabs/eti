<script lang="ts">
  import Appearance from "./Appearance.svelte";
  import type { Account } from "./lib/accounts/types";
  import type { AlertPrefs, AlertSound } from "./lib/alerts";
  import { Button, Icon, ListGroup, ListRow, SectionHeader, Segmented, Toggle } from "./ui";
  import { tick } from "./lib/haptics";

  /**
   * The Settings tab: everything that is set once and changed now and then, in the order people
   * reach for it. You and your venues, the sound and the room, how Etí looks, how it gets your
   * attention, then the rarer things (updates, sharing numbers, about).
   */
  let {
    account,
    venueName,
    onProfile,
    setupName,
    setupSaved,
    onSetup,
    roomLine,
    onRoomCheck,
    calibrated,
    onCalibrate,
    alertPrefs,
    onAlertPrefs,
    onTryAlert,
    alertNote,
    showNumbers,
    onShowNumbers,
    isNative,
    updateVersion,
    nativeVersion,
    updateChecked,
    updateMessage,
    updateChecking,
    onCheckUpdate,
    usageOn,
    usageCount,
    usageMessage,
    onUsageToggle,
    onUsageShare,
    onUsageDelete,
    wrongCount = 0,
    onWrongShare = () => {},
    onWrongDelete = () => {},
    version,
    onAbout,
  }: {
    account: Account | null;
    venueName: string;
    onProfile: () => void;
    setupName: string;
    setupSaved: boolean;
    onSetup: () => void;
    roomLine: string;
    onRoomCheck: () => void;
    calibrated: boolean;
    onCalibrate: () => void;
    alertPrefs: AlertPrefs;
    onAlertPrefs: (next: AlertPrefs) => void;
    onTryAlert: () => void;
    /** One line under the alert choices: what this phone can do, or why a choice cannot work yet. */
    alertNote: string;
    showNumbers: boolean;
    onShowNumbers: (on: boolean) => void;
    isNative: boolean;
    updateVersion: string;
    nativeVersion: string;
    updateChecked: string;
    updateMessage: string;
    updateChecking: boolean;
    onCheckUpdate: () => void;
    usageOn: boolean;
    usageCount: number;
    usageMessage: string;
    onUsageToggle: (on: boolean) => void;
    onUsageShare: () => void;
    onUsageDelete: () => void;
    wrongCount?: number;
    onWrongShare?: () => void;
    onWrongDelete?: () => void;
    version: string;
    onAbout: () => void;
  } = $props();

  const SOUNDS: { value: AlertSound; label: string }[] = [
    { value: "off", label: "Off" },
    { value: "away", label: "When the phone is away" },
  ];
  const initial = $derived(account ? account.name.trim().charAt(0).toUpperCase() || "E" : "E");
</script>

<div class="page settings">
  <header class="stack">
    <h1 class="t-title">Settings</h1>
  </header>

  <!-- Who is using Etí and where, first: the one thing people check before changing anything else. -->
  <button type="button" class="you panel" onclick={() => { tick(); onProfile(); }}>
    <span class="initial" aria-hidden="true">{initial}</span>
    <span class="who">
      <span class="name">{account ? account.name : "No account"}</span>
      <span class="t-small dim">{account ? account.email : "Kept on this phone only"}{venueName ? ` · ${venueName}` : ""}</span>
    </span>
    <span class="go dim" aria-hidden="true"><Icon name="chevron" size={20} /></span>
    <span class="sr-only">Open your profile and venues</span>
  </button>

  <section class="stack">
    <SectionHeader title="Sound and the room" />
    <ListGroup label="Sound and the room">
      <ListRow title="Band and mixer" detail={setupSaved && setupName ? setupName : "Not set up yet"} chevron onclick={onSetup} />
      <ListRow title="Room check" detail={roomLine} chevron onclick={onRoomCheck} />
      <ListRow title="Calibrate level readings" detail="So the levels match a sound level meter" value={calibrated ? "Done" : "Not done"} chevron onclick={onCalibrate} />
    </ListGroup>
  </section>

  <Appearance />

  <section class="stack">
    <SectionHeader title="Alerts" />
    <ListGroup label="Vibration">
      <Toggle label="Vibration" detail="Taps, and a buzz when something needs you. Stronger for what matters more." checked={alertPrefs.vibration} onchange={(on) => onAlertPrefs({ ...alertPrefs, vibration: on })} />
    </ListGroup>
    <span class="t-label dim sub">Alert sound</span>
    <Segmented label="Alert sound" options={SOUNDS} value={alertPrefs.sound} onchange={(sound) => onAlertPrefs({ ...alertPrefs, sound })} />
    <p class="t-small dim">
      {alertPrefs.sound === "away"
        ? "A soft chime, only for feedback ringing or listening stopping, and only while the phone is in your pocket or the screen is off. While you look at Etí it only vibrates, so it never sounds in the room."
        : "Etí never makes a sound. Feedback ringing or listening stopping still vibrates the phone when it is put away."}
    </p>
    {#if alertNote}<p class="t-small" aria-live="polite">{alertNote}</p>{/if}
    <Button onclick={onTryAlert} disabled={!alertPrefs.vibration && alertPrefs.sound === "off"}>Try the alert</Button>
  </section>

  <section class="stack">
    <SectionHeader title="Live screen" />
    <ListGroup label="Live screen">
      <Toggle label="Show numbers" detail="Levels in dB and the bands, under each card" checked={showNumbers} onchange={onShowNumbers} />
    </ListGroup>
  </section>

  {#if isNative}
    <section class="stack">
      <SectionHeader title="Updates" />
      <ListGroup label="Updates">
        <ListRow title="Etí" value={updateVersion} />
        <ListRow title="App" value={nativeVersion || "Unknown"} />
        <ListRow title="Last checked" value={updateChecked} />
      </ListGroup>
      {#if updateMessage}<p class="t-small dim" aria-live="polite">{updateMessage}</p>{/if}
      <Button onclick={onCheckUpdate} loading={updateChecking} disabled={updateChecking}>{updateChecking ? "Checking" : "Check for updates"}</Button>
    </section>
  {/if}

  <section class="stack">
    <SectionHeader title="Help improve Etí" />
    <ListGroup label="Help improve Etí">
      <Toggle label="Keep service numbers" detail={usageOn ? (usageCount === 0 ? "Nothing kept yet." : `${usageCount} ${usageCount === 1 ? "service" : "services"} kept.`) : "Off. Never sound, names or where you are."} checked={usageOn} onchange={onUsageToggle} />
    </ListGroup>
    <p class="t-small dim">
      When it is on, Etí keeps a few numbers about each service on this phone: the day, how long it ran, how much was in
      the good range, how many rings, how many fixes helped. Nothing is sent; you choose whether to share them.
    </p>
    {#if usageOn && usageCount > 0}
      <Button onclick={onUsageShare}>Share the numbers</Button>
      <Button variant="danger" onclick={onUsageDelete}>Delete the numbers</Button>
    {/if}
    {#if wrongCount > 0}
      <p class="t-small dim">
        You said {wrongCount === 1 ? "one suggestion was" : `${wrongCount} suggestions were`} wrong. Etí kept its own words, your reason
        and the moment on this phone, never the sound. Sharing them is how the advice gets fixed.
      </p>
      <Button onclick={onWrongShare}>Share what was wrong</Button>
      <Button variant="danger-quiet" onclick={onWrongDelete}>Delete what was wrong</Button>
    {/if}
    {#if usageMessage}<p class="t-small" aria-live="polite">{usageMessage}</p>{/if}
  </section>

  <section class="stack">
    <ListGroup label="About">
      <ListRow title="About Etí" value={version} chevron onclick={onAbout} />
    </ListGroup>
  </section>
  <p class="t-small dim center">Etí by Tesh Labs</p>
</div>

<style>
  .you {
    display: flex;
    /* .panel stacks its children; this card is one row: initial, name, chevron. */
    flex-direction: row;
    justify-content: flex-start;
    align-items: center;
    gap: var(--s3);
    width: 100%;
    min-height: 72px;
    padding: var(--s3) var(--s4);
    border: 0;
    text-align: left;
    color: var(--text);
    cursor: pointer;
  }
  .initial {
    flex: none;
    width: 48px;
    height: 48px;
    border-radius: 50%;
    background: var(--text);
    color: var(--base);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 20px;
    font-weight: 700;
  }
  .who {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .who > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .name {
    font-weight: 600;
    font-size: 17px;
  }
  .go {
    display: inline-flex;
  }
  .sub {
    margin-top: var(--s2);
    padding: 0 2px;
  }
  .center {
    text-align: center;
  }
</style>
