# Inventory: every screen, state, control and flow in apps/web

First written for round 3 (design v3). Checked again line by line for round 4, the Quiet room redesign
(docs/design-v4.md). A tick means: it still exists, it is drawn in Quiet room, it appears in the contact
sheets (docs/design/v6/contact-sheets, both themes, 360 and 412 px wide) or is covered by a test, and its
existing behaviour tests pass.

How "nothing removed" was checked in round 4: a script lists every button, link and switch label in
every .svelte file on main and on this branch and prints the differences. The only differences are the
four in "Round 4: changed on purpose" below. The full test suite (503 tests) passes on the branch.

`[x]` done and checked. `moved` says where an item changed place. Nothing was dropped.

## Round 4: changed on purpose
| Item | Old | New | Why |
| --- | --- | --- | --- |
| Look of every screen | design v3 (cool dark, blue-free) | design v4, Quiet room: warm graphite and bone, colour only for state | Daniel's brief: Dolby/Sonos level, easy at a glance in a dim church |
| Calibrate reminder on Live | "Calibrate to see it" on the How loud tile and "Calibrate the phone to see this" on the loudness line, every screen | said once: the How loud tile becomes the button "Calibrate the phone", which opens Calibrate; the loudness line waits until calibrated | brief item 9: no repeated filler |
| Speed test (Developer) | times the measuring engine | Self-test: the same engine timing, plus both recognition models, memory and battery | brief item 2 |
| Soundcheck bar | "Skip the room check" | "Skip check" (same action) | the long label broke into three lines at 360 px |
| Feedback answer tag | "Feedback" above "Feedback. Turn down ..." | "Act now" above the same answer | the word was said twice in a row |
| Delete account on Profile | solid red button | red words, no fill; the solid red button stays in the dialog that asks again | colour only where it is the one thing on the screen |
| Live head with the microphone refused | said Listening | says Mic off | it contradicted the banner; test added |

## Before Home (all new in this round)
| Item | New place | Status |
| --- | --- | --- |
| Welcome: ear mark, one sentence, Google, email, create, guest | Gate.svelte step "welcome" | [x] added |
| Sign in with email, wrong-password message | Gate step "signin" | [x] added |
| Create account, name, email, password with strength hint, show or hide | Gate step "create" | [x] added |
| Forgot password, honest about what is possible now | Gate step "forgot" | [x] added |
| Bring this phone's earlier venues into the account | Gate step "bring" | [x] added |
| Name the first venue, choose its kind | Gate step "venue", then straight into Setup | [x] added |
| Forgot password: email form when the accounts server is set, the old honest text when not | Gate step "forgot" | [x] changed |
| Reset mail sent | Gate step "sent" | [x] added |
| Choose a new password from the reset link | Gate step "reset", opened by the link's address | [x] added |
| Continue with Google in the Android app (native sheet), and "needs the newest app" when the APK lacks it | Gate, google-button.ts | [x] added |
| Profile: name, how signed in, venues, appearance, sign out, delete account | Profile.svelte, reached from the Venue row on Home | [x] added |
| Venue switcher: switch, add, rename, copy, delete with confirmation | Profile.svelte, venue list | [x] added |

## Screens that existed
| Screen | File | What it holds | New place | Status |
| --- | --- | --- | --- | --- |
| Home | Home.svelte | Setup list, in-use mark, change/add/rename/copy/delete setup, soundcheck, listen, resume, finish leftover service, last Sunday's notes, battery warning, room line, About | same, plus a Venue row above the setups (delete setup now hidden when it is the venue's only one) | [x] kept, extended |
| Live: idle, asking for the microphone, failed | Home + App.svelte | Start listening, permission and failure messages | same | [x] kept |
| Live: listening, a fix, feedback, all good, numbers | Live.svelte | answer card, Do this now, I did it, Show me where, I put it back, checking progress, tiles, engineer numbers, bands, moment sheet, End service, notices | same, plus a Hearing strip fed by the instrument contract | [x] kept, extended |
| Setup and its steps | Setup.svelte | name, kind, main-speakers word, typical band, inputs, connections | same; its venue and speaker-word fields now edit the venue | [x] kept |
| Mixer | Mixer.svelte | desk choice, channels, monitor feeds | same | [x] kept |
| Soundcheck and result | Soundcheck.svelte | phone check, sweep, findings | same | [x] kept |
| Calibrate | Calibrate.svelte | phone level offset | same; offset now saved on the venue | [x] kept |
| Learn catalogue and topic | LearnCatalog.svelte, Learn.svelte | topics | same | [x] kept |
| Teach | Teach.svelte | tap to teach | same | [x] kept |
| Mark, Labelling | Mark.svelte, Labelling.svelte | moments, labels | same | [x] kept |
| Recordings | Recordings.svelte | session recordings | same | [x] kept |
| Reports list, a Report | ReportsList.svelte, Report.svelte | past services | same | [x] kept |
| About | About.svelte | version, numbers switch, balance advice, developer mode, usage log, updates, Appearance | same, plus a link back from Profile | [x] kept |
| Appearance | Appearance.svelte | Dark, Light, Match the phone (old four themes map to these) | shown in About and in Profile | [x] kept, changed |
| Design check | DesignCheck.svelte | dev-only; now the component library in both themes (ui/Gallery.svelte) instead of reference pictures | same route, #/design-check | [x] kept, changed |

## States
| State | Where | Status |
| --- | --- | --- |
| Microphone permission denied | Live notices (micPermission) | [x] kept |
| Low battery | Home battery warning, Live notices | [x] kept |
| Offline | Live "offline" notice; Gate says Google needs the internet | [x] kept, extended |
| Engine restart, watchdog | Live notices | [x] kept |
| Screen failure boundary | App.svelte `svelte:boundary` | [x] kept, redrawn |
| Storage unavailable or full | App.svelte: "This phone would not let Etí save" | [x] added |
| Empty venue list, empty setup list | Gate (first venue) | [x] added |
| Update available, checking, failed | About | [x] kept |
| Settings sync: quiet, pulls on open, on return to the app and after a save; a setup changed on two phones is kept twice, "(this phone)" on one | App.svelte, accounts/sync.ts | [x] added |
| Accounts server unreachable: sign in and sign up fall back to this phone | accounts/service.ts | [x] added |

## Settings and flows
| Item | Where | Status |
| --- | --- | --- |
| Show numbers (engineer mode) | About, App | [x] kept |
| Balance advice on or off | About | [x] kept |
| Developer mode, usage log share and delete | About | [x] kept |
| Self-update, native version | About, self-update.ts | [x] kept |
| Setups from before accounts | imported once into a venue each, ids unchanged so past services still match | [x] added |
| Hardware back button | back-stack.ts, navigation.ts ("profile" returns to Home) | [x] kept, extended |
| That's wrong on every suggestion: reason from a short list, kept on the phone, share and delete in About | Live.svelte, About.svelte | [x] added |
| Review page (Developer): the 57 situations and 50 problems one at a time, verdicts shared as a file | Review.svelte, view "review" | [x] added |
| Logo choice: the ear mark black on cream as a second logo | Appearance | [x] added |
| Recognition head switch (round 3 or the real-music head when its file ships) | localStorage eti.recogniser, recognition.ts | [x] added |
| Recordings: record in the Android app too; Share each part (share sheet) instead of Save | Recordings.svelte, recorder.ts, share-file.ts | [x] changed |
| Save PDF, labels table, room tone file, That's wrong and numbers log in the Android app | share sheet through share-file.ts (download links did nothing in the app) | [x] changed |

## Moved or changed on purpose
| Item | Old | New | Why |
| --- | --- | --- | --- |
| Themes | Bone, Paper, Linen, Mono | Dark, Light, Match the phone | design v3; saved choices move to the nearest new theme |
| Design check | reference pictures, wipe slider | component library, every state | the pictures were for the old identity |
| Setup name | typed in the first field of Setup | the same field, saved as it is typed | unchanged behaviour, tested |
| Storage problem message | only in Profile | also at the top of Home | a volunteer never opens Profile to find out |
| Per-screen glass classes (`.panel`, `.btn`, `.choice` and the rest of app.css) | app.css | ui/kit.css and ui/ components | one library |

## Found and fixed while checking
- Edits to a setup were not reaching the phone's database: the reactive copy could not be cloned by
  IndexedDB, so everything typed in Setup, Mixer and Teach was kept for the visit only. Now a plain copy
  is saved (App.svelte `commit`); an end-to-end test reloads after an edit and reads it back.
- The shell's screen panes had `will-change: transform`, which made them the box that fixed elements
  position against, so the moment sheet opened below the visible screen. Removed; a test guards it and
  the Live end-to-end test opens the sheet and ends the service.

## Not done
Only what docs/design-v4.md "Honest gaps" and docs/later.md list.
