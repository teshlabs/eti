# Etí design v3: decisions

Status: v3 is the source of truth for decisions made from this round on. The approved v2 reference
pictures in docs/design/v2/ stay the visual truth for every screen that has not been redrawn yet,
which today is every screen except the ones listed under "Built". Anything under "Decided, not yet
built" is a decision, not a picture, and says so.

## Built
- **Welcome and sign-in** (Gate.svelte). The ear mark is used here, on Home and in the listening
  indicator, and not stamped elsewhere. One filled button per screen. Google first when it exists, then
  email, then create, with "Continue without an account" as a quiet text link: a volunteer is never
  blocked.
- **Profile** (Profile.svelte). Plain list of venues, each with its own manage actions, appearance,
  sign out, delete account (typed confirmation, says what is lost).
- **Hearing strip** (ui/Hearing.svelte). Reads the instrument contract (`@eti/ml` `InstrumentFrame`).
  Each chip is at the depth reported, "Not sure" is dashed and quieter so it never looks like a claim,
  and the strip keeps its height so nothing below it moves.
- **Words.** Plain, calm, short. Errors say what to do ("Use at least 8 characters"), never what
  broke. The same message for a wrong password and an unknown email, so the form does not reveal who
  has an account.

## Kept from v2
Four themes (Graphite and bone default, Paper and ink, Linen and olive, Studio mono), Inter, quiet
glass, 44 px touch targets, 4.5:1 text contrast, springs for motion (ui/spring.ts, ui/motion.ts),
reduced motion respected, the Do this now card, room strips, docked tab bar, sheets.

## Decided, not yet built
- Type scale of at most six sizes: 40 (brand), 28 (screen title), 20 (card title), 17 (body and
  controls), 14 (secondary), 12 (numbers' labels). Weights 400, 600, 700. Live numbers use
  tabular figures.
- One accent per theme meaning only "act on this". Good, warning and danger never rely on colour
  alone: each has a word or shape with it.
- 8 px grid; margins 16 on phones; centred column at most 480 px on tablet and desktop.
- A single component library in apps/web/src/ui documenting rest, pressed, focused, disabled,
  loading and error states. Today it holds Aura, Chip, GlassButton, Header, Hearing, Meter, Orb, Pill,
  PrimaryButton, Progress, Sheet, Shell, StepDots, TabBar, Tile and WordSwap; list rows, text fields,
  toggles, steppers, dialogs and toasts are still written per screen.
- Live as the heart of the product: a calm living listening indicator, the answer first, the ask,
  act, check loop with a visible sense of progress, evidence one tap away.

## Honest gaps
Not done this round: redrawing every screen, the full component library, contact sheets in four
themes at two widths, motion-finishing tests, automatic contrast checks for the new screens, a full
Live session end-to-end test through a fix. The end-to-end tests that exist (apps/web/e2e) cover
every flow in the accounts section of the brief.
