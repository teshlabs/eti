<script lang="ts">
  import { ActionBar, Banner, Button, Chip, Dialog, Hearing, Icon, IconButton, LevelMeter, Listening, ListGroup, ListRow, Mark, RoomStrip, SectionHeader, Segmented, State, Stepper, Steps, TabBar, TextField, Toggle, TopBar } from "./index";

  /**
   * The component library on one page: every component in every state it has (rest, pressed, focused,
   * disabled, loading, error). It is the documentation and the thing the contact sheets photograph, so
   * a state that is not here is not a state the app is allowed to use.
   */
  let on = $state(true);
  let seg = $state<"a" | "b" | "c">("a");
  let count = $state(2);
  let text = $state("Sunday service");
  let bad = $state("abc");
  const bars = [-60, -48, -40, -36, -30, -34, -42, -50, -46, -38, -32, -44];
</script>

<div class="page gallery">
  <TopBar title="Components" onback={() => undefined} />

  <section class="stack" data-part="buttons">
    <SectionHeader title="Button" />
    <div class="states">
      <Button variant="primary">Rest</Button>
      <Button variant="primary" show="press">Pressed</Button>
      <Button variant="primary" show="focus">Focused</Button>
      <Button variant="primary" disabled>Disabled</Button>
      <Button variant="primary" loading>Loading</Button>
      <Button variant="secondary">Secondary</Button>
      <Button variant="quiet">Quiet</Button>
      <Button variant="danger">Danger</Button>
      <Button variant="danger-quiet">Danger, quiet</Button>
      <Button variant="secondary" size="sm" full={false}>Small</Button>
    </div>
    <div class="row">
      <IconButton icon="plus" label="Add" />
      <IconButton icon="minus" label="Remove" disabled />
      <Chip name="Keys" selected />
      <Chip name="Drums" selected={false} />
      <Chip name="Main voice" fixed />
      <Chip name="Guitar" count={2} onminus={() => undefined} />
    </div>
  </section>

  <section class="stack" data-part="inputs">
    <SectionHeader title="Fields and controls" />
    <TextField label="Name" bind:value={text} hint="Shown on the Home screen." />
    <TextField label="Password" bind:value={bad} error="Use at least 8 characters." type="password" />
    <Segmented label="Theme" options={[{ value: "a", label: "Dark" }, { value: "b", label: "Light" }, { value: "c", label: "Match the phone" }]} value={seg} onchange={(v) => (seg = v)} />
    <div class="panel pad">
      <Toggle label="Keep service numbers" detail="Stored on this phone only." checked={on} onchange={(v) => (on = v)} />
      <Toggle label="Disabled switch" checked={false} onchange={() => undefined} disabled />
    </div>
    <Stepper label="Keyboards" value={count} onchange={(v) => (count = v)} />
  </section>

  <section class="stack" data-part="lists">
    <SectionHeader title="Lists" />
    <ListGroup label="Setups">
      <ListRow title="Sunday service" detail="Main voice, keyboard" selected chevron onclick={() => undefined} />
      <ListRow title="Youth night" value="Edit" chevron onclick={() => undefined} />
      <ListRow title="Delete this setup" tone="danger" onclick={() => undefined} />
      <ListRow title="Not available yet" disabled />
    </ListGroup>
  </section>

  <section class="stack" data-part="status">
    <SectionHeader title="Status" />
    <Banner tone="info">The room check was skipped.</Banner>
    <Banner tone="good">Saved on this phone.</Banner>
    <Banner tone="warn">The battery is low. Plug in if you can.</Banner>
    <Banner tone="danger">The microphone is blocked. Allow it in Settings.</Banner>
    <State kind="empty" title="No services yet">After your first service, the report appears here.</State>
    <State kind="loading" title="Opening your venue" />
    <State kind="error" title="Could not load this">Check the connection and try again.</State>
  </section>

  <section class="stack" data-part="live">
    <SectionHeader title="Listening and rooms" />
    <div class="panel pad"><Listening bars={bars} /></div>
    <div class="panel pad"><Listening active={false} word="Paused" /></div>
    <div class="panel pad"><LevelMeter level={-34} /></div>
    <div class="panel pad">
      <RoomStrip label="Voice" word="Voice is buried" at={18} off arrow="up" />
      <RoomStrip label="Low end" word="Balanced" at={52} />
    </div>
    <Hearing frame={null} />
  </section>

  <section class="stack" data-part="navigation">
    <SectionHeader title="Navigation" />
    <div class="row"><Steps step={1} /><Steps step={2} /><Steps step={3} /></div>
    <div class="row"><Mark size={32} /><Icon name="mic" /><Icon name="alert" /></div>
    <div class="inline"><TabBar active="live" onselect={() => undefined} /></div>
    <!-- Once the venue is set up, Setup leaves the bar and three tabs share it. -->
    <div class="inline"><TabBar active="live" tabs={["live", "learn", "reports"]} onselect={() => undefined} /></div>
    <Dialog open={false} title="Delete this setup?" onclose={() => undefined}>
      Its mixer and channel names go with it.
      {#snippet actions()}<Button variant="danger">Delete</Button>{/snippet}
    </Dialog>
  </section>
</div>

<ActionBar><Button variant="primary">Action bar</Button></ActionBar>

<style>
  .gallery :global(.row) { flex-wrap: wrap; }
  .states { display: grid; gap: var(--s2); }
  .pad { padding: var(--s4); display: grid; gap: var(--s3); }
  .inline { position: relative; transform: translateZ(0); height: 72px; overflow: hidden; border-radius: var(--r-md); border: 1px solid var(--line); }
  .inline :global(nav) { position: absolute; }
</style>
