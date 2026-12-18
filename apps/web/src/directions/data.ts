/**
 * One service, told the same way to all three directions, so the pictures compare layouts and not content.
 * Every line is something the real app says or measures today.
 */
export const DATA = {
  person: "Grace",
  venue: "Grace Chapel",
  setup: "Sunday service",
  roomChecked: "Room checked today, 9:12",
  ready: [
    { label: "Room checked", done: true, when: "Today, 9:12" },
    { label: "Phone calibrated", done: true, when: "2 Dec" },
    { label: "Band taught", done: false, when: "Takes 3 minutes" },
  ],
  lastService: { when: "Last Sunday", line: "4 fixes, 3 helped. Two rings near 2.5 kHz, both caught." },
  moment: "Worship",
  fix: {
    instruction: "Bring the keyboard down a little.",
    channel: "Channel 7",
    input: "Keyboard",
    control: "fader",
    move: "Down about two finger-widths",
    amount: "-3 dB",
    why: "It is covering the voice.",
    more: "One more after this.",
  },
  feedback: {
    instruction: "Turn down the main voice now.",
    channel: "Channel 1",
    input: "Main voice",
    hz: "2.5 kHz",
    growth: "+12 dB a second",
    slider: "2.5 kHz",
  },
  heard: [
    { name: "Drum kit", sure: 94 },
    { name: "Bass guitar", sure: 90 },
    { name: "Lead vocal", sure: 86 },
    { name: "Keyboard", sure: 71 },
  ],
  room: [
    { name: "How loud", word: "Right", off: false, value: "84 dB(A)" },
    { name: "The voice", word: "Buried", off: true, value: "4.6 dB covered" },
    { name: "The band", word: "Keys too loud", off: true, value: "+5 dB" },
    { name: "The low end", word: "Right", off: false, value: "+2.1 dB" },
  ],
  strips: [
    { n: 1, name: "Voice", level: 0.72, act: false },
    { n: 3, name: "Kit", level: 0.6, act: false },
    { n: 5, name: "Bass", level: 0.55, act: false },
    { n: 7, name: "Keys", level: 0.8, act: true },
    { n: 9, name: "Gtr", level: 0.45, act: false },
  ],
  report: {
    title: "Sunday service",
    date: "Sun 14 Dec",
    time: "9:00 to 11:12",
    verdict: "A steady service. The voice was clear for most of it.",
    stats: [
      { label: "Fixes", value: "4", note: "3 helped" },
      { label: "Rings", value: "2", note: "both caught" },
      { label: "Average", value: "84", note: "dB(A)" },
    ],
    events: [
      { time: "9:24", text: "Keyboard down 3 dB", result: "Helped", good: true },
      { time: "9:51", text: "Ring at 2.5 kHz, main voice down", result: "Stopped in 4 s", good: true },
      { time: "10:16", text: "Bass down 2 dB", result: "Helped", good: true },
      { time: "10:40", text: "Low cut on the pulpit mic", result: "No change", good: false },
    ],
    ears: "42% of a day's safe sound",
    moments: [
      { name: "Worship", share: 0.34 },
      { name: "Speaking", share: 0.38 },
      { name: "Praise", share: 0.18 },
      { name: "Other", share: 0.1 },
    ],
  },
} as const;

export type ScreenId = "welcome" | "home" | "live-fix" | "live-feedback" | "report";
export const SCREENS: ReadonlyArray<{ id: ScreenId; title: string }> = [
  { id: "welcome", title: "Welcome" },
  { id: "home", title: "Home" },
  { id: "live-fix", title: "Live, a fix to do" },
  { id: "live-feedback", title: "Live, feedback" },
  { id: "report", title: "Report" },
];
