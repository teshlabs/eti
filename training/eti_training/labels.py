"""The label sets. The order here must match packages/ml/src/interim.ts, because the app indexes by position."""

# Tables saved by the labelling page before the rework hold these two. All talking is one moment now.
# Offering is no longer a moment (20 Dec 2026): the app reads a saved Offering as Praise, and so does this.
OLD_MOMENTS = {"sermon": "speaking", "announcements": "speaking", "offering": "praise"}

MOMENTS = [
    "speaking",
    "prayer",
    "praise",
    "worship",
    "choir",
    "solo-keys",
    "silence-crowd",
]

INSTRUMENTS = [
    "speech",
    "singing",
    "choir",
    "keys",
    "piano",
    "organ",
    "kit",
    "perc",
    "bass",
    "guitar",
    "violin",
    "horns",
    "talking",
]
