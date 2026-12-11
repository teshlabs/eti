"""The label sets. The order here must match packages/ml/src/interim.ts, because the app indexes by position."""

# Tables saved by the labelling page before the rework hold these two. All talking is one moment now.
OLD_MOMENTS = {"sermon": "speaking", "announcements": "speaking"}

MOMENTS = [
    "speaking",
    "prayer",
    "praise",
    "worship",
    "choir",
    "solo-keys",
    "offering",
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
