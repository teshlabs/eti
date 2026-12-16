# Inventory: every screen, state, control and flow in apps/web

Written before the redesign work, as the prompt requires. Column "Now" is where it lives today and
is what exists in this branch. "New place" says where it lives after the product redesign. "Status"
is `kept` (unchanged and verified by the existing tests), `added` (new in this round) or `open`
(redesign of its look not done in this round; it is unchanged and still works).

Rule: nothing is dropped. Every line below was checked against src/App.svelte views and each
screen's file at the time of writing.

## Before Home (all new in this round)
| Item | New place | Status |
| --- | --- | --- |
| Welcome: ear mark, one sentence, Google, email, create, guest | Gate.svelte step "welcome" | added |
| Sign in with email, wrong-password message | Gate step "signin" | added |
| Create account, name, email, password with strength hint, show or hide | Gate step "create" | added |
| Forgot password, honest about what is possible now | Gate step "forgot" | added |
| Bring this phone's earlier venues into the account | Gate step "bring" | added |
| Name the first venue, choose its kind | Gate step "venue", then straight into Setup | added |
| Profile: name, how signed in, venues, appearance, sign out, delete account | Profile.svelte, reached from the Venue row on Home | added |
| Venue switcher: switch, add, rename, copy, delete with confirmation | Profile.svelte, venue list | added |

## Screens that existed
| Screen | File | What it holds | New place | Status |
| --- | --- | --- | --- | --- |
| Home | Home.svelte | Setup list, in-use mark, change/add/rename/copy/delete setup, soundcheck, listen, resume, finish leftover service, last Sunday's notes, battery warning, room line, About | same, plus a Venue row above the setups (delete setup now hidden when it is the venue's only one) | kept, extended |
| Live: idle, asking for the microphone, failed | Home + App.svelte | Start listening, permission and failure messages | same | kept |
| Live: listening, a fix, feedback, all good, numbers | Live.svelte | answer card, Do this now, I did it, Show me where, I put it back, checking progress, tiles, engineer numbers, bands, moment sheet, End service, notices | same, plus a Hearing strip fed by the instrument contract | kept, extended |
| Setup and its steps | Setup.svelte | name, kind, main-speakers word, typical band, inputs, connections | same; its venue and speaker-word fields now edit the venue | kept |
| Mixer | Mixer.svelte | desk choice, channels, monitor feeds | same | kept |
| Soundcheck and result | Soundcheck.svelte | phone check, sweep, findings | same | kept |
| Calibrate | Calibrate.svelte | phone level offset | same; offset now saved on the venue | kept |
| Learn catalogue and topic | LearnCatalog.svelte, Learn.svelte | topics | same | kept |
| Teach | Teach.svelte | tap to teach | same | kept |
| Mark, Labelling | Mark.svelte, Labelling.svelte | moments, labels | same | kept |
| Recordings | Recordings.svelte | session recordings | same | kept |
| Reports list, a Report | ReportsList.svelte, Report.svelte | past services | same | kept |
| About | About.svelte | version, numbers switch, balance advice, developer mode, usage log, updates, Appearance | same, plus a link back from Profile | kept |
| Appearance | Appearance.svelte | four themes and follow-the-phone | shown in About and in Profile | kept |
| Design check | DesignCheck.svelte | dev-only reference viewer | same | kept |

## States
| State | Where | Status |
| --- | --- | --- |
| Microphone permission denied | Live notices (micPermission) | kept |
| Low battery | Home battery warning, Live notices | kept |
| Offline | Live "offline" notice; Gate says Google needs the internet | kept, extended |
| Engine restart, watchdog | Live notices | kept |
| Screen failure boundary | App.svelte `svelte:boundary` | kept |
| Storage unavailable or full | App.svelte: "This phone would not let Etí save" | added |
| Empty venue list, empty setup list | Gate (first venue) | added |
| Update available, checking, failed | About | kept |

## Settings and flows
| Item | Where | Status |
| --- | --- | --- |
| Show numbers (engineer mode) | About, App | kept |
| Balance advice on or off | About | kept |
| Developer mode, usage log share and delete | About | kept |
| Self-update, native version | About, self-update.ts | kept |
| Setups from before accounts | imported once into a venue each, ids unchanged so past services still match | added |
| Hardware back button | back-stack.ts, navigation.ts ("profile" returns to Home) | kept, extended |

## What was not redesigned in this round
The visual redesign of every existing screen (new type scale, component library under ui/, the
Live screen's new layout, contact sheets for all states in all four themes) was not done. Every
screen above marked `kept` still renders exactly as before and its tests and design-check
references still pass. See docs/design-v3.md for what is decided and what is open.
