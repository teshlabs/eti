# Mixer profiles against the makers' papers

Item 7 of the v1 handoff asks for the 30 profiles in packages/mixers/profiles to be checked
against the makers' manuals and marked verified. This is what was checked on 17 December 2026,
how, and what is still open.

## What "verified" means here

`verified: true` means a person checked the profile on a real desk: knob names, which channels
have which knobs, fixed frequencies and ranges. A data sheet can confirm numbers but not knob
names, strip layout or how a model family differs, so no profile is set to `verified: true` from
paper alone. What paper did confirm is recorded in each profile's `specSource` and `todo`, and
`rangesUnsourced` is removed where a maker's figure now backs the numbers (that flag caps how sure
Etí is about a fix, so removing it lets those desks get full-confidence advice).

## How

Each manual or data sheet was read through a web fetch from the build machine. Many makers' PDF
hosts refused the fetch (Yamaha's file server, Behringer's product pages) and several manuals that
did load give no numbers for EQ or low cut (they describe the controls only). Only figures that a
fetched page states were used; nothing was taken from memory.

## Changed

| Profile | Source | What changed |
| --- | --- | --- |
| soundcraft-epm | Soundcraft EPM data sheet (goknight.com mirror) | LOW 80 to 60 Hz, MID sweep top 3.5 to 3 kHz, `rangesUnsourced` removed. The data sheet gives the MID as 140 Hz to 3 kHz in one place and 150 Hz to 3.5 kHz in another; 150 Hz to 3 kHz is the range both cover. Low cut corner still from a retailer. |
| behringer-xenyx | Xenyx 1204/1204FX manual, page 12 (manualsdir.com) | LOW 80 Hz, MID 2.5 kHz, HIGH 12 kHz, all +/-15 dB now sourced; `rangesUnsourced` removed. The 802, 1002 and 1202 still to confirm. |
| mackie-vlz | 1402VLZ4 data sheet (la-bs.com) | LOW shelving 80 Hz, MID peaking 2.5 kHz, HIGH shelving 12 kHz, +/-15 dB, 75 Hz 18 dB/oct low cut now sourced. Other sizes, and whether the 1604VLZ4 has a swept MID, still to confirm. |
| yamaha-mg | Yamaha MG spec page (europe.yamaha.com) | No number changed: the page confirms the MG10XU's HIGH 10 kHz shelving, MID 2.5 kHz peaking, LOW 100 Hz shelving, +/-15 dB and the 80 Hz 12 dB/oct HPF. MG06 and MG10 rows were cut off in the fetch. |

## Checked, nothing to change, numbers still open

| Profile | What the source gave |
| --- | --- |
| behringer-xr18 | X AIR user manual (adorama.com copy): four channel EQ bands with Freq, Gain and Width, a swept low cut, 31-band graphic EQ at +/-15 dB. No numeric range for the channel EQ, the low cut or the preamp gain. The profile's 20 to 400 Hz low cut and -12 to +60 dB gain stay as they are, unconfirmed by paper. You can read both straight off X AIR Edit on Sunday. |
| behringer-x32 | Brochure and manualslib page: "4-band input, 6-band bus" EQ only. |
| yamaha-tf | TF reference manual: 4-band parametric on channels 1 to 32 and the aux inputs, 2-band on 33 to 40. No ranges. |
| allen-heath-qu | Qu-16 cut sheet: 16 mono and 3 stereo inputs only. |
| allen-heath-zed | Only a ZEDi-10 data sheet was found (a different model) and its EQ figures disagree with themselves, so it was not used. |
| behringer-xenyx (X1204USB) | Spec sheet has no EQ figures. |

## Not reached

The other 21 profiles (Allen and Heath CQ, SQ, Qu 5/6/7; Behringer Wing, FLOW 8, Xenyx QX and
UFX; Mackie ProFX small and large; PreSonus StudioLive; Soundcraft Signature small and large, Si, Ui; Yamaha DM3, LS9, CL, MG
large; the three generic profiles) keep their existing `todo` lines. Each todo names what to
confirm. Item 4's church recordings and Daniel's own desk are the fastest real check for the
XR18 family; for the rest the list in docs/later.md ("Check each mixer profile against the real
desk") still stands.

## Checks

`npx vitest run` in packages/mixers: 50 passed. Root `npm test` (every workspace): all passed.
