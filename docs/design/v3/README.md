# Etí design v3: proposal for approval

Status: a proposal, nothing is built from it yet. Daniel approves or redirects; only then does any screen
change. The shipped app still follows v2 (docs/design-v2.md) and its reference pictures stay the truth
for design-check until this is approved and the new references replace them on purpose.

Every screen below is pictured in all four themes (Graphite and bone, Paper and ink, Linen and olive,
Studio mono), using the v2 tokens unchanged. Pictures are drawn at 412 x 915 CSS pixels at 2x, close to
the Galaxy S21 FE. The words are the app's own plain ones. They are drawn from `screens.mjs`
(`node docs/design/v3/render.mjs` redraws every picture), so a change you ask for is a small edit.

## What changes, and why

Daniel's note: the current look reads as gradients and gloss on a web page. The move is towards pro
audio gear (Sonos, Dolby, Teenage Engineering): confident type, fewer effects each doing more, obvious at
arm's length in a dark church.

1. Flat surfaces and hairlines replace gradient glass. A card is a solid tint of the page with a 1 px
   line. No blur, no gloss, no blobs behind everything.
2. Colour and glow only where they mean something. Live's answer card is the one place: a soft inner
   glow when all is well, the accent outline when there is a fix, a white outline and strong glow for
   feedback. Everywhere else the accent is only the one action on a screen.
3. Large titles that collapse into a bar on scroll (Reports list, then scrolled; Learn topic and Report
   show the collapsed bar).
4. Grouped lists for everything that is a list or a setting: one rounded group per topic with an
   uppercase label, rows at least 56 px tall, hairline dividers. Replaces the pill-per-row cards.
5. A docked tab bar with an accent marker on the active tab, replacing the floating pill. Labels use the
   dim colour so they pass 4.5:1 (v2's faint tab labels did not on Graphite).
6. Choices become bottom sheets, not inline link rows. Home's Change, Add, Rename, Copy and Delete row
   becomes one setup switcher sheet. The sheet has a drag handle and the same spring as the motion system.
7. Swipe actions on list rows (Reports: Share, Delete), with the same actions available in the row's
   detail so nothing depends on a gesture.
8. Designed empty, loading and error states (Reports shows all three) instead of defaults.
9. Live gets larger answer type (36 to 40 px) and a four-strip "room" list with a meter per line.
10. Setup keeps its three steps but uses a thin step bar, steppers on the right of each row and a fixed
    bottom action bar.

What does not change: the four themes and their tokens, Inter, the ear logo, plain words, 44 px touch
targets, every function. Nothing is removed.

## Checks

- Contrast: `node docs/design/v3/contrast.mjs` checks body, secondary, button and accent text against 4.5:1
  in all four themes. All pass (lowest: Linen accent on page, 4.76).
- Touch targets: every row, button and stepper is at least 44 px; list rows 56 px.
- Not checked yet: pictures are static, so motion is described by the motion system (springs, parallax,
  drag-to-dismiss sheet) and is not pictured. Real-device checks wait for the build.

## Screens

| Screen | Contact sheet | Single pictures |
| --- | --- | --- |
| Home | [all four themes](proposal/sheets/Home.png) | [Bone](proposal/Bone/Home.png), [Paper](proposal/Paper/Home.png), [Linen](proposal/Linen/Home.png), [Mono](proposal/Mono/Home.png) |
| Home, setup switcher sheet | [all four themes](proposal/sheets/HomeSwitcher.png) | [Bone](proposal/Bone/HomeSwitcher.png), [Paper](proposal/Paper/HomeSwitcher.png), [Linen](proposal/Linen/HomeSwitcher.png), [Mono](proposal/Mono/HomeSwitcher.png) |
| Live, sounding good | [all four themes](proposal/sheets/LiveGood.png) | [Bone](proposal/Bone/LiveGood.png), [Paper](proposal/Paper/LiveGood.png), [Linen](proposal/Linen/LiveGood.png), [Mono](proposal/Mono/LiveGood.png) |
| Live, a fix | [all four themes](proposal/sheets/LiveFix.png) | [Bone](proposal/Bone/LiveFix.png), [Paper](proposal/Paper/LiveFix.png), [Linen](proposal/Linen/LiveFix.png), [Mono](proposal/Mono/LiveFix.png) |
| Live, feedback | [all four themes](proposal/sheets/LiveFeedback.png) | [Bone](proposal/Bone/LiveFeedback.png), [Paper](proposal/Paper/LiveFeedback.png), [Linen](proposal/Linen/LiveFeedback.png), [Mono](proposal/Mono/LiveFeedback.png) |
| Live, show numbers | [all four themes](proposal/sheets/LiveNumbers.png) | [Bone](proposal/Bone/LiveNumbers.png), [Paper](proposal/Paper/LiveNumbers.png), [Linen](proposal/Linen/LiveNumbers.png), [Mono](proposal/Mono/LiveNumbers.png) |
| Live, microphone blocked | [all four themes](proposal/sheets/Notice.png) | [Bone](proposal/Bone/Notice.png), [Paper](proposal/Paper/Notice.png), [Linen](proposal/Linen/Notice.png), [Mono](proposal/Mono/Notice.png) |
| Setup, inputs | [all four themes](proposal/sheets/Setup.png) | [Bone](proposal/Bone/Setup.png), [Paper](proposal/Paper/Setup.png), [Linen](proposal/Linen/Setup.png), [Mono](proposal/Mono/Setup.png) |
| Setup, mixer | [all four themes](proposal/sheets/SetupMixer.png) | [Bone](proposal/Bone/SetupMixer.png), [Paper](proposal/Paper/SetupMixer.png), [Linen](proposal/Linen/SetupMixer.png), [Mono](proposal/Mono/SetupMixer.png) |
| Soundcheck, listening | [all four themes](proposal/sheets/Soundcheck.png) | [Bone](proposal/Bone/Soundcheck.png), [Paper](proposal/Paper/Soundcheck.png), [Linen](proposal/Linen/Soundcheck.png), [Mono](proposal/Mono/Soundcheck.png) |
| Soundcheck, result | [all four themes](proposal/sheets/SoundcheckResult.png) | [Bone](proposal/Bone/SoundcheckResult.png), [Paper](proposal/Paper/SoundcheckResult.png), [Linen](proposal/Linen/SoundcheckResult.png), [Mono](proposal/Mono/SoundcheckResult.png) |
| Calibrate | [all four themes](proposal/sheets/Calibrate.png) | [Bone](proposal/Bone/Calibrate.png), [Paper](proposal/Paper/Calibrate.png), [Linen](proposal/Linen/Calibrate.png), [Mono](proposal/Mono/Calibrate.png) |
| Mixer | [all four themes](proposal/sheets/Mixer.png) | [Bone](proposal/Bone/Mixer.png), [Paper](proposal/Paper/Mixer.png), [Linen](proposal/Linen/Mixer.png), [Mono](proposal/Mono/Mixer.png) |
| Learn catalogue | [all four themes](proposal/sheets/Learn.png) | [Bone](proposal/Bone/Learn.png), [Paper](proposal/Paper/Learn.png), [Linen](proposal/Linen/Learn.png), [Mono](proposal/Mono/Learn.png) |
| Learn topic | [all four themes](proposal/sheets/LearnTopic.png) | [Bone](proposal/Bone/LearnTopic.png), [Paper](proposal/Paper/LearnTopic.png), [Linen](proposal/Linen/LearnTopic.png), [Mono](proposal/Mono/LearnTopic.png) |
| Teach | [all four themes](proposal/sheets/Teach.png) | [Bone](proposal/Bone/Teach.png), [Paper](proposal/Paper/Teach.png), [Linen](proposal/Linen/Teach.png), [Mono](proposal/Mono/Teach.png) |
| Mark | [all four themes](proposal/sheets/Mark.png) | [Bone](proposal/Bone/Mark.png), [Paper](proposal/Paper/Mark.png), [Linen](proposal/Linen/Mark.png), [Mono](proposal/Mono/Mark.png) |
| Labelling | [all four themes](proposal/sheets/Labelling.png) | [Bone](proposal/Bone/Labelling.png), [Paper](proposal/Paper/Labelling.png), [Linen](proposal/Linen/Labelling.png), [Mono](proposal/Mono/Labelling.png) |
| Recordings | [all four themes](proposal/sheets/Recordings.png) | [Bone](proposal/Bone/Recordings.png), [Paper](proposal/Paper/Recordings.png), [Linen](proposal/Linen/Recordings.png), [Mono](proposal/Mono/Recordings.png) |
| Reports list | [all four themes](proposal/sheets/Reports.png) | [Bone](proposal/Bone/Reports.png), [Paper](proposal/Paper/Reports.png), [Linen](proposal/Linen/Reports.png), [Mono](proposal/Mono/Reports.png) |
| Reports, title collapsed on scroll | [all four themes](proposal/sheets/ReportsScrolled.png) | [Bone](proposal/Bone/ReportsScrolled.png), [Paper](proposal/Paper/ReportsScrolled.png), [Linen](proposal/Linen/ReportsScrolled.png), [Mono](proposal/Mono/ReportsScrolled.png) |
| Reports, swipe actions | [all four themes](proposal/sheets/ReportsSwipe.png) | [Bone](proposal/Bone/ReportsSwipe.png), [Paper](proposal/Paper/ReportsSwipe.png), [Linen](proposal/Linen/ReportsSwipe.png), [Mono](proposal/Mono/ReportsSwipe.png) |
| Reports, empty | [all four themes](proposal/sheets/ReportsEmpty.png) | [Bone](proposal/Bone/ReportsEmpty.png), [Paper](proposal/Paper/ReportsEmpty.png), [Linen](proposal/Linen/ReportsEmpty.png), [Mono](proposal/Mono/ReportsEmpty.png) |
| Reports, loading | [all four themes](proposal/sheets/ReportsLoading.png) | [Bone](proposal/Bone/ReportsLoading.png), [Paper](proposal/Paper/ReportsLoading.png), [Linen](proposal/Linen/ReportsLoading.png), [Mono](proposal/Mono/ReportsLoading.png) |
| Reports, error | [all four themes](proposal/sheets/ReportsError.png) | [Bone](proposal/Bone/ReportsError.png), [Paper](proposal/Paper/ReportsError.png), [Linen](proposal/Linen/ReportsError.png), [Mono](proposal/Mono/ReportsError.png) |
| Report | [all four themes](proposal/sheets/Report.png) | [Bone](proposal/Bone/Report.png), [Paper](proposal/Paper/Report.png), [Linen](proposal/Linen/Report.png), [Mono](proposal/Mono/Report.png) |
| Appearance | [all four themes](proposal/sheets/Appearance.png) | [Bone](proposal/Bone/Appearance.png), [Paper](proposal/Paper/Appearance.png), [Linen](proposal/Linen/Appearance.png), [Mono](proposal/Mono/Appearance.png) |
| About | [all four themes](proposal/sheets/About.png) | [Bone](proposal/Bone/About.png), [Paper](proposal/Paper/About.png), [Linen](proposal/Linen/About.png), [Mono](proposal/Mono/About.png) |

Screens the prompt lists that are covered by a neighbour: Home's switcher covers Change, Add, Rename, Copy
and Delete; Soundcheck is shown listening and with its result; Live has all four states plus the blocked
microphone notice.

## Questions for Daniel

1. Is the docked tab bar right, or do you want the floating pill kept?
2. Is a flat look with one glowing answer card the direction, or should glass stay a little on cards?
3. Large uppercase section labels ("THE ROOM", "SETUP"): welcome, or too much like a spec sheet?
4. Live: should "Show numbers" stay a separate panel (pictured) or sit under the room strips?
5. Which theme should carry the final reference pictures first, in case you want to review one in depth?

## After approval

New reference pictures are captured from the built screens, design-check is pointed at them (replacing
the v2 references on purpose, thresholds unchanged), and each screen is rebuilt in its own small PR.
