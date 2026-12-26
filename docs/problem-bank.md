# The problem bank

The engine's knowledge. Not the AI.

The engine does not improvise. It carries a hand-written, versioned bank of every audio problem we know, and builds its advice from that bank. The AI reasoner later reviews and explains, but every instruction the volunteer sees can be produced without it.

## 1.1 What one entry holds

Each problem is one file in `packages/knowledge/problems/`, in YAML, checked against a schema in CI.

```yaml
id: lowmid-buildup
name: Muddy low-mids
family: tone
# How the engine recognises it. All conditions are measured values from layer 2-4.
detect:
  all:
    - band_excess: { from_hz: 200, to_hz: 450, over_target_db: 3 }
    - persists_s: 8
  confidence_min: 0.7
# Context changes how serious it is.
severity:
  base: 2            # 1 minor, 2 noticeable, 3 hurts the service, 4 urgent
  raise_if:
    - moment: [speaking, prayer]     # mud covers words
    - speech_clarity_below: 0.5
# Likely causes, ranked. Each points at something the engine can check.
causes:
  - id: keys-lowmid
    when: { instrument_dominant_in_band: keys }
  - id: too-many-open-mics
    when: { open_vocal_mics_over: 4 }
  - id: room-mode
    when: { soundcheck_room_peak_near_hz: 250 }
# Fixes, per cause, in order of preference. Controls are generic;
# the mixer profile turns them into real knobs.
fixes:
  keys-lowmid:
    - control: channel.eq.mid
      channel_of: keys
      action: cut
      freq_hz: 300
      amount_db: 3
  too-many-open-mics:
    - control: channel.mute
      channel_of: unused_vocal_mics
  room-mode:
    - control: main.geq
      action: cut
      freq_hz: 250
      amount_db: 2
# What not to do, so fixes never fight each other.
avoid:
  - boost_eq_below_hz: 500 on any channel while this problem is active
# How the engine proves the fix worked.
verify:
  metric: band_excess
  band: [200, 450]
  expect_drop_db: 1.5
  note: optional, why a quicker metric stands in
# Plain-language pieces for the sentence builder.
words:
  symptom: "The sound is muddy"
  why: "Too much low-middle sound covers the words and blurs the band."
  learn: "Low-mids are the 200 to 450 Hz range: the body of keys, guitars and voices. Too much of it sounds like a blanket over everything."
```

## 1.2 The catalogue to write (version 1)

Grouped by family. Each line becomes one entry. Daniel reviews every entry; his experience is the source of truth.

- Feedback and ringing: active feedback; ring building before feedback; monitor feedback; ringing in the room after notes stop.
- Low end: too much low end (subs, bass guitar and kick judged together, fixes in that order, then low cuts); too little low end; boomy room mode; kick buried; low-end rumble from stage or handling; wind or pop on vocal mics.
- Tone: muddy low-mids; boxy mids; harsh upper-mids; too bright or hissy; dull or lacking air; thin overall; nasal vocal.
- Voices: lead vocal buried; lead vocal too loud; backing vocals overpowering lead; choir unclear; pastor speech unclear; pastor too loud between quiet and shouting; sibilance on a voice; plosives; voice distorting at the source.
- Since the rework the balance problems that need a level for one input (instrument dominating, guitar or violin lost, backing overpowering lead, talking drum too loud or too soft) are measurable, but only once the band has been taught in the line check; before that their metrics are missing and they stay quiet.
- Balance: one instrument dominating; keys covering vocals; drums dominating; talking drum too loud or too soft; guitar or violin lost; organ swamping.
- Dynamics: speech level swinging (needs compression); instrument peaks jumping out; over-compression pumping.
- Level and safety: overall too loud for the moment; too quiet for the moment; ear exposure high; clipping or distortion in the system.
- Room and noise: too much echo for speech; hum or buzz; hiss; open mics adding noise (needs gate or mute); crowd noise covering speech.
- System: one main speaker not working; speakers out of balance left and right; sub not working.

## 1.3 How sentences are built

The sentence builder is deterministic. It takes a chosen problem, cause and fix, plus the mixer profile and channel map, and fills a small grammar:

```
[symptom]. [action phrase] [place phrase] [amount phrase]. [why, optional].
```

- **Action phrases** come from a phrase bank with several variants per action ("Turn down", "Bring down", "Pull back"), so repeated advice doesn't feel robotic.
- **Place phrases** come from the mixer profile: on an XR18, "Channel 7 (Keyboard), EQ, mid band"; on a Yamaha MG, "Channel 7, the MID knob".
- **Amount phrases** turn decibels into what the volunteer actually moves: on a digital desk, "about 3 dB"; on an analog knob, "from 12 o'clock to about 10 o'clock"; on a fader, "a little, about the width of your fingertip".
- The output is checked for length (one line for the instruction, one for the reason) before it's shown.

Example output, built entirely from the bank:

> The sound is muddy. Turn down the mid band on Channel 7 (Keyboard) at about 300 Hz, from 12 o'clock to about 10 o'clock. Too much low-middle sound is covering the words.

## 1.4 Combining problems

Real services have several problems at once. Combination rules live in `packages/knowledge/combinations/` and run before ranking:

- **Cause first:** "lead vocal buried" plus "keys dominating" in the same range becomes "cut keys" before "boost vocal". Boosting the vocal into a crowded mix raises feedback risk.
- **Safety first:** any feedback entry suppresses all boost instructions until it clears.
- **Shared cause:** "muddy" plus "boomy" with the same room-mode cause becomes one graphic EQ instruction, not two.
- **Conflict guard:** a fix that would worsen another active problem is dropped, and the next-best fix is used.
- **Moment change:** when the moment changes (worship to speaking), open problems are re-scored against the new targets.

## 1.5 Where the AI fits now

The bank answers what to do. The AI, when online, only:
- reviews the engine's pick against the full situation and may reorder within the bank's fixes;
- writes richer explanations and the after-service report;
- proposes new entries from patterns it sees, which Daniel reviews before they enter the bank.

It can never invent a control, a channel or an amount outside the bank's limits.
