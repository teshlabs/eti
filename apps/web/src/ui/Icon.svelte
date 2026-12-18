<script module lang="ts">
  export type IconName = "back" | "close" | "check" | "alert" | "chevron" | "plus" | "minus" | "mic" | "eye" | "eye-off" | "live" | "setup" | "learn" | "reports" | "up" | "down" | "dots" | "info" | "caret" | "sun" | "moon" | "level" | "feedback" | "ear" | "tone" | "settings" | "bell";
</script>

<script lang="ts">
  /**
   * The few glyphs the app needs, drawn once on a 24 px grid with a 2 px round stroke. They carry
   * meaning (back, close, check, warning) next to a word, never decoration on their own.
   */
  const PATHS: Record<IconName, string> = {
    back: "M15 5l-7 7 7 7",
    close: "M6 6l12 12M18 6L6 18",
    check: "M5 12.5l4.2 4.2L19 7",
    alert: "M12 8v5M12 16.5v.5M10.3 4.2L2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z",
    chevron: "M9 5l7 7-7 7",
    caret: "M7 10l5 5 5-5",
    plus: "M12 5v14M5 12h14",
    minus: "M5 12h14",
    mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4",
    eye: "M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
    "eye-off": "M3 3l18 18M10.6 6a9.6 9.6 0 0 1 1.4-.1c6.5 0 10 6.1 10 6.1a17 17 0 0 1-3.2 3.9M6.6 7.6A17 17 0 0 0 2 12s3.5 6.5 10 6.5a9.7 9.7 0 0 0 4-.9",
    live: "M3 12h3l3-7 4 14 3-9 2 2h3",
    setup: "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M14 4v4M8 10v4M16 16v4",
    learn: "M4 5h7a3 3 0 0 1 3 3v11a2 2 0 0 0-2-2H4zM20 5h-4a3 3 0 0 0-3 3",
    reports: "M5 20V10M10 20V4M15 20v-7M20 20v-4",
    up: "M12 19V5M6 11l6-6 6 6",
    down: "M12 5v14M6 13l6 6 6-6",
    dots: "M5 12h.01M12 12h.01M19 12h.01",
    info: "M12 11v6M12 7.5v.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
    sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
    moon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z",
    // A speaker with two waves: how loud the room is.
    level: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11",
    // A point with rings either side: a tone feeding back on itself.
    feedback: "M12 12h.01M8.8 8.8a4.5 4.5 0 0 0 0 6.4M15.2 8.8a4.5 4.5 0 0 1 0 6.4M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8",
    ear: "M7 9.5a5 5 0 0 1 10 0c0 3-2.6 3.8-3.2 6.1-.5 1.9-1.6 3.4-3.6 3.4a3 3 0 0 1-3-2.6M10 10a2 2 0 0 1 4 0c0 1.2-1 1.6-1.4 2.4",
    // A response curve: the tone of the room from low to high.
    tone: "M3 15c2.2 0 2.8-6 5.5-6s3.2 8 6 8 3-5 6.5-5",
    // A gear of eight teeth around a hub, drawn for Etí.
    settings:
      "M18.6 10.1L20.8 10.6L20.8 13.4L18.6 13.9L18.1 15L19.4 16.9L16.9 19.4L15 18.1L13.9 18.6L13.4 20.8L10.6 20.8L10.1 18.6L9 18.1L7.1 19.4L4.6 16.9L5.9 15L5.4 13.9L3.2 13.4L3.2 10.6L5.4 10.1L5.9 9L4.6 7.1L7.1 4.6L9 5.9L10.1 5.4L10.6 3.2L13.4 3.2L13.9 5.4L15 5.9L16.9 4.6L19.4 7.1L18.1 9zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
    bell: "M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0",
  };
  let { name, size = 24, label }: { name: IconName; size?: number; label?: string } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : "true"}>
  <path d={PATHS[name]} />
</svg>
