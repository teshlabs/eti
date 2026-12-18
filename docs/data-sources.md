# Data sources for instrument recognition

Rules: nothing is downloaded from YouTube or any site whose terms forbid it. Shipped weights learn
only from data licensed for commercial use (CC0, CC BY, or Daniel's own recordings with consent).
CC BY-NC data is for evaluation only. No audio is ever committed. The generator refuses a source
whose licence is not one of these (training/eti_training/church.py, `SourceLibrary.add`).

Status: **one set has been fetched** (below). Everything else in the table is still unfetched. The
network this was done from reached archive.org, huggingface.co, storage.googleapis.com and github.com.
It could not use freesound.org (its API needs a key, which Daniel has not issued: HTTP 401), got
HTTP 429 from commons.wikimedia.org and HTTP 403 from zenodo.org. The table lists where each set comes
from and the licence to check on the day it is fetched. A line turns into a record (file or set, URL,
licence as read, date fetched) only when someone fetches it.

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

## Fetched records

### FSD50K clips, 2026-12-16
Set: FSD50K evaluation clips, mirrored on Hugging Face as `Fhrozen/FSD50k`. Each clip's own licence
was read from the set's metadata before it was kept; only CC0 and CC BY were kept (CC BY-NC and
Sampling+ were dropped). At most three clips per uploader per entry, so no single person's
recordings dominate an entry. Fetched by `training/scripts/fetch_sources.py`, which writes the
per-clip record: file, URL, licence, licence URL, uploader, title, date. That record is committed as
`docs/data-sources/fsd50k-fetch-2026-12-16.json` and is also the attribution for the CC BY clips
(uploader and title per clip). The audio itself is not committed (`*.wav` is in .gitignore) and is
re-fetched by running the script.

551 clips: CC-BY 267, CC0 284.

| Entry | Clips | Licences | Uploaders |
| --- | --- | --- | --- |
| accordion | 24 | CC-BY 13, CC0 11 | 15 |
| acoustic-guitar | 24 | CC-BY 8, CC0 16 | 19 |
| acoustic-piano | 24 | CC-BY 12, CC0 12 | 17 |
| agogo-cowbell | 19 | CC-BY 3, CC0 16 | 13 |
| clapping | 24 | CC-BY 14, CC0 10 | 19 |
| crowd | 24 | CC-BY 12, CC0 12 | 20 |
| cymbals | 21 | CC-BY 14, CC0 7 | 15 |
| electric-bass | 24 | CC-BY 12, CC0 12 | 17 |
| electric-guitar | 24 | CC-BY 5, CC0 19 | 20 |
| gong | 24 | CC-BY 11, CC0 13 | 19 |
| hand-drum | 12 | CC-BY 4, CC0 8 | 8 |
| harmonica | 24 | CC-BY 6, CC0 18 | 15 |
| hi-hat | 13 | CC-BY 7, CC0 6 | 11 |
| horns | 15 | CC-BY 7, CC0 8 | 8 |
| keys | 24 | CC-BY 8, CC0 16 | 19 |
| kick | 22 | CC-BY 12, CC0 10 | 13 |
| kit | 24 | CC-BY 13, CC0 11 | 18 |
| lead-vocal | 24 | CC-BY 15, CC0 9 | 14 |
| organ | 24 | CC-BY 13, CC0 11 | 15 |
| shaker | 24 | CC-BY 17, CC0 7 | 20 |
| snare | 21 | CC-BY 11, CC0 10 | 15 |
| speech | 24 | CC-BY 12, CC0 12 | 20 |
| strings | 19 | CC-BY 11, CC0 8 | 13 |
| tambourine | 22 | CC-BY 12, CC0 10 | 17 |
| trumpet | 13 | CC-BY 7, CC0 6 | 9 |
| woodwind | 14 | CC-BY 8, CC0 6 | 7 |

Entries with no test material from this set, because FSD50K has no clip with a matching label:
saxophone, flute, clarinet, cello, violin as a solo, double bass, congas, djembe, talking drum,
shekere, choir, electric piano, electronic kit, maracas. The bench reports them as "no test
material" and never as a score. Fetching them needs the Freesound key or a Commons allowance (see the
list above).

## Sounds the app ships

### Alert chime, 2026-12-18
File: apps/android/android/app/src/main/res/raw/eti_alert.wav, 1.25 s, 44.1 kHz mono, peak -14 dBFS.
Made from sine tones by apps/android/scripts/make-alert-chime.py (Python standard library only); no
recording or outside sample is in it. Own work for Tesh Labs, released as CC0. Played only as the
optional alert sound when the phone is put away, which is off unless the volunteer turns it on.
