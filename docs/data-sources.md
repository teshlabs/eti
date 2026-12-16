# Data sources for instrument recognition

Rules: nothing is downloaded from YouTube or any site whose terms forbid it. Shipped weights learn
only from data licensed for commercial use (CC0, CC BY, or Daniel's own recordings with consent).
CC BY-NC data is for evaluation only. No audio is ever committed. The generator refuses a source
whose licence is not one of these (training/eti_training/church.py, `SourceLibrary.add`).

Status: **nothing has been downloaded yet.** The build environment that wrote this could not reach
zenodo.org, freesound.org, commons.wikimedia.org or archive.org (blocked by its network allowlist).
The table lists where each set comes from and the licence to check on the day it is fetched. A line
turns into a record (file or set, URL, licence as read, date fetched) only when someone fetches it.

| Source | Gives | Licence (check on fetch) | May train shipped weights? |
| --- | --- | --- | --- |
| Slakh2100 | multitrack with instrument stems (keys, guitars, bass, drums, strings, brass, reeds) | CC BY 4.0 | yes |
| NSynth | single notes, many instruments | CC BY 4.0 | yes |
| FSD50K | Freesound clips on the AudioSet ontology | per clip: CC0, CC BY, CC BY-NC, CC Sampling+; keep the clip-level licence | only clips that are CC0 or CC BY |
| Freesound API (free key) | shekere, agogo, talking drum, congas, djembe, church organ, choir | per sound | only CC0 or CC BY sounds |
| Wikimedia Commons | organ, choir, bells, hand drums | per file | only CC0, CC BY, CC BY-SA after reading the share-alike term |
| OpenMIC-2018 | real mixes with instrument presence labels | CC BY 4.0 for audio and labels | evaluation of real mixes first |
| Medley-solos-DB | real solo instrument recordings | CC BY 4.0 | yes |
| Drum sets with per-hit labels (for kick, snare, hi-hat, toms, cymbals) | hit labels | check the set | only if CC0 or CC BY |
| Dundun recordings, Max Planck Institute for Empirical Aesthetics (2021 talking-drum studies) | talking drum | check on Zenodo | only if the licence allows; otherwise evaluation or a request to the authors |
| Measured impulse responses of churches and large halls | the room | check each | yes if CC0 or CC BY; the simulated rooms in augment.py cover the rest |
| Daniel's own recordings | everything, in his church | own, with consent | yes, with a consent reference per clip |

SoundStage-style or YouTube-derived material is not used anywhere.

How a fetched source is recorded: one line in this file with the set or file, the URL it came from,
the licence exactly as the page states it, the date, and who fetched it. A source with no line here
does not enter the library.
