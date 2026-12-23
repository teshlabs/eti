"""Simulated church halls: room responses from every sound source on stage to a phone in the seats.

Measured church and hall responses with open licences are few and mostly European stone buildings, while
Etí will be used in shop churches, tents, warehouses, school halls and auditoriums. So halls are built here
from their size, shape, surfaces and crowd, with the PA, the stage sound that skips the PA, and the phone
placed in them, and each scenario keeps what it was built from so results can be reported per kind of hall.

The room acoustics come from pyroomacoustics (MIT): image sources for the early reflections and ray tracing
for the tail, per octave band, so a carpeted hall and a tiled one differ in tone as well as length.
"""

from __future__ import annotations

import dataclasses
import json
from typing import Dict, List, Optional, Tuple

import numpy as np

RATE = 16000

# Surface choices per kind of hall, by name in pyroomacoustics' absorption table. Each entry is a list the
# sampler picks from, so two warehouses are not the same warehouse.
HARD_WALLS = ["rough_concrete", "unpainted_concrete", "brickwork", "smooth_brickwork_10mm_pointing", "rough_lime_wash", "plasterboard"]
STONE_WALLS = ["limestone_wall", "brick_wall_rough", "smooth_brickwork_flush_pointing", "rough_lime_wash"]
LINED_WALLS = ["wooden_lining", "plasterboard", "gypsum_board", "plywood_thin"]
TREATED_WALLS = ["panel_fabric_covered_6pcf", "panel_fabric_covered_8pcf", "acoustical_plaster_25mm", "perforated_veneered_chipboard", "fibre_absorber_1"]
DRAPED_WALLS = ["curtains_cotton_0.5", "curtains_velvet", "curtains_fabric_folded", "studio_curtains"]
HARD_FLOORS = ["concrete_floor", "marble_floor", "ceramic_tiles", "linoleum_on_concrete"]
SOFT_FLOORS = ["carpet_tufted_9.5mm", "carpet_thin", "carpet_soft_10mm", "felt_5mm"]
HARD_CEILINGS = ["ceiling_plasterboard", "ceiling_metal_panel", "plasterboard", "rough_concrete", "wooden_lining"]
SOFT_CEILINGS = ["ceiling_fissured_tile", "ceiling_fibre_absorber", "ceiling_perforated_gypsum_board", "ceiling_melamine_foam"]
CROWDS = ["audience_wooden_chairs_1_m2", "audience_wooden_chairs_2_m2", "audience_0.72_m2", "audience_1_m2", "audience_upholstered_chairs_1"]
EMPTY_SEATS = ["chairs_unoccupied_plastic", "chairs_wooden", "chairs_medium_upholstered"]


@dataclasses.dataclass(frozen=True)
class HallKind:
    """A family of halls: ranges the sampler draws from."""

    name: str
    length: Tuple[float, float]  # along the hall, stage to back wall, metres
    width: Tuple[float, float]
    height: Tuple[float, float]
    walls: List[str]
    floors: List[str]
    ceilings: List[str]
    shapes: List[str]  # "box", "fan" (wider at the back), "wide" (stage on the long wall)
    treated_share: float = 0.0  # chance that one or more walls carry absorbers or curtains
    open_air: bool = False  # walls and roof that let the sound out, as under a canopy or in a courtyard
    # Share of the wall area that lets sound out: open windows, louvres, doors, and for a tent the fabric
    # itself, which bass passes straight through. Many halls in hot countries run with every window open.
    open_share: Tuple[float, float] = (0.0, 0.1)


HALL_KINDS: Dict[str, HallKind] = {
    k.name: k
    for k in [
        HallKind("shop church", (8, 20), (5, 10), (2.8, 4.0), HARD_WALLS, HARD_FLOORS, HARD_CEILINGS, ["box"], 0.15, open_share=(0.0, 0.25)),
        HallKind("classroom or small hall", (12, 24), (8, 14), (3.2, 5.0), HARD_WALLS + LINED_WALLS, HARD_FLOORS, HARD_CEILINGS + SOFT_CEILINGS, ["box", "wide"], 0.2, open_share=(0.0, 0.3)),
        HallKind("warehouse", (25, 60), (15, 40), (6, 12), ["rough_concrete", "unpainted_concrete", "brickwork"], ["concrete_floor"], ["ceiling_metal_panel", "rough_concrete"], ["box", "wide"], 0.2, open_share=(0.03, 0.25)),
        HallKind("tent", (15, 50), (10, 30), (4, 8), ["curtains_0.2", "curtains_cotton_0.33", "blinds_open"], ["concrete_floor", "carpet_thin", "linoleum_on_concrete"], ["curtains_0.2", "curtains_cotton_0.33"], ["box", "wide"], 0.0, open_share=(0.3, 0.8)),
        HallKind("stone church", (25, 50), (12, 22), (10, 18), STONE_WALLS, ["marble_floor", "ceramic_tiles", "concrete_floor"], ["wooden_lining", "rough_lime_wash", "limestone_wall"], ["box"], 0.1, open_share=(0.0, 0.08)),
        HallKind("cathedral", (50, 100), (20, 35), (18, 30), STONE_WALLS, ["marble_floor", "ceramic_tiles"], ["limestone_wall", "rough_lime_wash"], ["box"], 0.05, open_share=(0.0, 0.04)),
        HallKind("auditorium", (30, 80), (25, 60), (10, 20), LINED_WALLS + TREATED_WALLS, SOFT_FLOORS + ["linoleum_on_concrete"], SOFT_CEILINGS + ["wooden_lining"], ["fan", "box", "wide"], 0.6, open_share=(0.0, 0.03)),
        HallKind("event hall", (20, 45), (15, 28), (5, 9), ["plasterboard", "gypsum_board", "glass_window", "wooden_lining"], SOFT_FLOORS + HARD_FLOORS, HARD_CEILINGS + SOFT_CEILINGS, ["box", "wide"], 0.3, open_share=(0.0, 0.2)),
        HallKind("open air", (15, 50), (10, 40), (4, 8), ["anechoic"], ["concrete_floor", "audience_floor"], ["anechoic"], ["box", "wide"], 0.0, open_air=True),
    ]
}

PA_LAYOUTS = ["stereo stacks", "stereo flown", "one side only", "centre cluster", "column speakers"]
PARTS = ["voice", "drums", "bass", "keys", "guitar", "other"]


@dataclasses.dataclass
class Scenario:
    """One hall, one stage, one PA and one listening seat, with everything needed to rebuild or report it."""

    seed: int
    kind: str
    shape: str
    size: Tuple[float, float, float]
    walls: str
    floor: str
    ceiling: str
    treatment: Optional[str]
    crowd_share: float  # share of the floor the crowd covers
    open_share: float  # share of the wall area open to the outside
    scattering: float  # how rough the surfaces are: bare flat walls near 0.1, pews, beams and clutter towards 0.6
    pa_layout: str
    stage_depth: float
    stage_height: float
    seat: Tuple[float, float, float]
    seat_zone: str  # front, middle, back, side, near a speaker

    def to_json(self) -> dict:
        return dataclasses.asdict(self)


def _pick(rng: np.random.Generator, items: List[str]) -> str:
    return items[int(rng.integers(len(items)))]


def _u(rng: np.random.Generator, lo_hi: Tuple[float, float]) -> float:
    return float(rng.uniform(*lo_hi))


def sample_scenario(seed: int, kind: Optional[str] = None) -> Scenario:
    rng = np.random.default_rng(seed)
    hk = HALL_KINDS[kind] if kind else HALL_KINDS[_pick(rng, list(HALL_KINDS))]
    shape = _pick(rng, hk.shapes)
    length, width, height = _u(rng, hk.length), _u(rng, hk.width), _u(rng, hk.height)
    if shape == "wide":
        # Stage on the long wall: the hall is shallow and broad from where the band stands.
        length, width = min(length, width), max(length, width)
    treatment = None
    if rng.random() < hk.treated_share:
        treatment = _pick(rng, TREATED_WALLS + DRAPED_WALLS)
    stage_depth = float(np.clip(rng.uniform(0.15, 0.25) * length, 2.0, 10.0))
    stage_height = float(rng.uniform(0.0, 1.2))
    (sx, sy, sz), zone = sample_seat(rng, shape, length, width, stage_depth)
    return Scenario(
        seed=seed,
        kind=hk.name,
        shape=shape,
        size=(round(length, 2), round(width, 2), round(height, 2)),
        walls=_pick(rng, hk.walls),
        floor=_pick(rng, hk.floors),
        ceiling=_pick(rng, hk.ceilings),
        treatment=treatment,
        # From a rehearsal in an empty hall to a full service.
        crowd_share=float(rng.uniform(0.0, 0.9)),
        open_share=round(_u(rng, hk.open_share), 3),
        scattering=round(float(rng.uniform(0.1, 0.6)), 2),
        pa_layout=_pick(rng, PA_LAYOUTS),
        stage_depth=round(stage_depth, 2),
        stage_height=round(stage_height, 2),
        seat=(sx, sy, sz),
        seat_zone=zone,
    )


def sample_seat(rng: np.random.Generator, shape: str, length: float, width: float, stage_depth: float) -> Tuple[Tuple[float, float, float], str]:
    """Where the phone is: in the crowd area, never on stage, at seated or standing ear height."""
    zone = _pick(rng, ["front", "middle", "middle", "back", "side", "near a speaker"])
    crowd_len = length - stage_depth - 1.0
    x0 = stage_depth + 1.0
    fx = {"front": (0.0, 0.25), "middle": (0.3, 0.7), "back": (0.75, 0.95), "side": (0.2, 0.9), "near a speaker": (0.02, 0.15)}[zone]
    frac = float(rng.uniform(*fx))
    sx = x0 + crowd_len * frac
    # In a fan-shaped hall the side walls close in towards the stage, so a seat's width depends on depth.
    lo, hi = 0.0, width
    if shape == "fan":
        open_frac = 0.6 + 0.4 * sx / length
        lo, hi = width * (1 - open_frac) / 2, width * (1 + open_frac) / 2
    w = hi - lo
    if zone == "side":
        sy = float(rng.choice([lo + rng.uniform(0.6, 1.5), hi - rng.uniform(0.6, 1.5)]))
    elif zone == "near a speaker":
        sy = float(rng.choice([lo + rng.uniform(1.0, 2.5), hi - rng.uniform(1.0, 2.5)]))
    else:
        sy = lo + float(rng.uniform(0.25, 0.75) * w)
    sz = float(rng.uniform(1.0, 1.7))
    return (round(sx, 2), round(sy, 2), round(sz, 2)), zone


def _corners(sc: Scenario) -> np.ndarray:
    length, width, _ = sc.size
    if sc.shape == "fan":
        # Narrow at the stage end, widest at the back: the usual auditorium plan.
        narrow = 0.6
        return np.array([[0, width * (1 - narrow) / 2], [length, 0], [length, width], [0, width * (1 + narrow) / 2]]).T
    return np.array([[0, 0], [length, 0], [length, width], [0, width]]).T


FREQS = [125, 250, 500, 1000, 2000, 4000]


def _bands(name: str) -> np.ndarray:
    """A material's energy absorption on six octave bands; tables list six or seven."""
    import pyroomacoustics as pra

    m = pra.Material(name)
    if "center_freqs" not in m.energy_absorption:
        return np.full(len(FREQS), float(np.atleast_1d(m.energy_absorption["coeffs"])[0]))
    table = dict(zip(m.energy_absorption["center_freqs"], m.energy_absorption["coeffs"]))
    return np.array([table[f] for f in FREQS], dtype=np.float64)


def _material(a: np.ndarray, scattering: float):
    import pyroomacoustics as pra

    return pra.Material(
        energy_absorption={"coeffs": list(np.clip(a, 0.01, 0.99)), "center_freqs": FREQS},
        scattering={"coeffs": [scattering] * len(FREQS), "center_freqs": FREQS},
    )


def _wall_materials(sc: Scenario, n_walls: int, rng: np.random.Generator):
    walls = []
    for i in range(n_walls):
        name = sc.walls
        # The back wall (index 1 for a box listed stage end first) is where treatment and curtains usually go.
        if sc.treatment and (i == 1 or rng.random() < 0.3):
            name = sc.treatment
        # An opening absorbs everything that reaches it, at every frequency.
        a = (1 - sc.open_share) * _bands(name) + sc.open_share * 1.0
        walls.append(_material(a, sc.scattering))
    return walls


def _floor_material(sc: Scenario):
    base = _bands(sc.floor)
    if sc.kind == "open air":
        return _material(base, sc.scattering)
    crowd = _bands(CROWDS[sc.seed % len(CROWDS)])
    empty = _bands(EMPTY_SEATS[sc.seed % len(EMPTY_SEATS)])
    # The seating floor is part crowd, part empty chairs, part bare floor around and in front of the stage.
    seats = 0.7
    mixed = (1 - seats) * base + seats * (sc.crowd_share * crowd + (1 - sc.crowd_share) * empty)
    return _material(mixed, sc.scattering)


def sources(sc: Scenario, rng: np.random.Generator) -> Dict[str, List[Tuple[Tuple[float, float, float], Optional[Tuple[float, float]]]]]:
    """Where each sound comes from: the PA speakers, and the band's own sound on stage that skips the PA.

    Each entry is a position and, for a directional source, the direction it points (azimuth, elevation in
    degrees). The stage sound of each part is listed under that part's name so its leakage can be scaled.
    """
    length, width, height = sc.size
    sd, sh = sc.stage_depth, sc.stage_height
    if sc.shape == "fan":
        lo, hi = width * 0.2, width * 0.8
    else:
        lo, hi = 0.0, width
    w = hi - lo
    edge = sd + 0.3
    pa_h = {"stereo flown": min(height - 0.5, rng.uniform(4.0, 7.0)), "centre cluster": min(height - 0.5, rng.uniform(4.0, 8.0))}.get(sc.pa_layout, rng.uniform(1.6, 2.6))
    pa_h = float(max(1.4, pa_h))
    tilt = -10.0 if pa_h > 3.0 else 0.0
    if sc.pa_layout in ("stereo stacks", "stereo flown", "column speakers"):
        pa = [((edge, lo + 0.12 * w, pa_h), (0.0, tilt)), ((edge, hi - 0.12 * w, pa_h), (0.0, tilt))]
    elif sc.pa_layout == "one side only":
        pa = [((edge, lo + 0.12 * w, pa_h), (10.0, tilt))]
    else:
        pa = [((edge, width / 2, pa_h), (0.0, tilt))]
    mid = width / 2
    z = sh + 1.0
    stage = {
        "drums": [((max(0.8, sd * 0.4), mid + rng.uniform(-0.15, 0.15) * w, sh + 0.8), None)],
        "bass": [((max(0.8, sd * 0.5), mid - 0.25 * w * rng.uniform(0.5, 1.0), sh + 0.5), (0.0, 0.0))],
        "guitar": [((max(0.8, sd * 0.5), mid + 0.25 * w * rng.uniform(0.5, 1.0), sh + 0.5), (0.0, 0.0))],
        # Keys and voice rarely reach the room except through the PA, but the wedges facing the band do.
        "keys": [((max(0.5, sd * 0.8), mid - 0.15 * w, sh + 0.3), (180.0, 30.0))],
        "voice": [((sd - 0.3, mid, sh + 0.3), (180.0, 30.0))],
        "other": [((max(0.5, sd * 0.6), mid + 0.1 * w, z), None)],
    }
    # An omni source mid-stage, used only to measure the hall the way measured sets are recorded
    # (an omni speaker where the preacher stands), so simulated and measured halls compare like for like.
    probe = [((max(1.0, sd * 0.6), mid, sh + 1.5), None)]
    return {"pa": pa, **stage, "probe": probe}


def build_responses(sc: Scenario, max_seconds: Optional[float] = None, extra_seats: int = 0):
    """The room response from every source to the seat, and the hall's measured traits for reporting.

    With extra_seats, more seats in the same hall are computed in the same pass (the image sources and
    rays are shared), and a list of (seat, zone, responses, traits) is returned instead of one pair."""
    import pyroomacoustics as pra
    from pyroomacoustics.directivities import Cardioid, DirectionVector

    rng = np.random.default_rng(sc.seed + 7)
    corners = _corners(sc)
    n_walls = corners.shape[1]
    wall_mats = _wall_materials(sc, n_walls, rng)
    floor = _floor_material(sc)
    ceiling = _material((1 - sc.open_share * 0.3) * _bands(sc.ceiling) + sc.open_share * 0.3, sc.scattering)
    room = pra.Room.from_corners(
        corners,
        fs=RATE,
        materials=wall_mats,
        max_order=3,
        air_absorption=True,
        ray_tracing=True,
        use_rand_ism=True,
    )
    room.extrude(sc.size[2], materials={"floor": floor, "ceiling": ceiling})
    if max_seconds is None:
        # Long enough for the tail to fall well below anything audible over a crowd, so decay fits are whole.
        max_seconds = float(np.clip(1.3 * room.rt60_theory(), 0.6, 8.0))
    room.set_ray_tracing(receiver_radius=0.5, n_rays=4000, energy_thres=1e-6, time_thres=max_seconds)
    src = sources(sc, rng)
    order = []
    for part, items in src.items():
        for pos, aim in items:
            if aim is None:
                room.add_source(list(pos))
            else:
                d = Cardioid(DirectionVector(azimuth=aim[0], colatitude=90.0 - aim[1], degrees=True), gain=1.0)
                room.add_source(list(pos), directivity=d)
            order.append(part)
    seats = [(tuple(sc.seat), sc.seat_zone)]
    srng = np.random.default_rng(sc.seed + 11)
    for _ in range(extra_seats):
        seats.append(sample_seat(srng, sc.shape, sc.size[0], sc.size[1], sc.stage_depth))
    room.add_microphone(np.array([s[0] for s in seats]).T)
    room.compute_rir()
    n_max = int(max_seconds * RATE)
    results = []
    for m, (seat, zone) in enumerate(seats):
        out: Dict[str, List[np.ndarray]] = {}
        for i, part in enumerate(order):
            h = np.asarray(room.rir[m][i], dtype=np.float32)[:n_max]
            out.setdefault(part, []).append(h)
        traits = hall_traits(out.pop("probe")[0], RATE)
        traits["pa"] = hall_traits(np.sum([np.pad(h, (0, n_max - len(h))) for h in out["pa"]], axis=0), RATE)
        traits["volume_m3"] = float(room.get_volume())
        results.append((seat, zone, out, traits))
    if extra_seats == 0:
        return results[0][2], results[0][3]
    return results


def _schroeder_db(h: np.ndarray) -> np.ndarray:
    e = np.cumsum(h[::-1] ** 2)[::-1]
    return 10 * np.log10(e / max(e[0], 1e-20) + 1e-20)


def _decay_time(edc: np.ndarray, rate: int, top: float, bottom: float) -> float:
    """Time for the decay to fall 60 dB, fitted between two points of the Schroeder curve."""
    try:
        i0 = int(np.argmax(edc <= top))
        i1 = int(np.argmax(edc <= bottom))
    except ValueError:
        return float("nan")
    if i1 <= i0 or edc[i1] > bottom:
        return float("nan")
    t = np.arange(i0, i1) / rate
    slope = np.polyfit(t, edc[i0:i1], 1)[0]
    return float(-60.0 / slope) if slope < 0 else float("nan")


def _octave(h: np.ndarray, rate: int, centre: float) -> np.ndarray:
    import scipy.signal as ss

    lo, hi = centre / np.sqrt(2), min(centre * np.sqrt(2), rate / 2 * 0.95)
    sos = ss.butter(4, [lo, hi], btype="band", fs=rate, output="sos")
    return ss.sosfiltfilt(sos, h)


def hall_traits(h: np.ndarray, rate: int) -> dict:
    """Standard room measures (ISO 3382 style) of one response: reverberation per octave, early decay, clarity."""
    h = np.asarray(h, dtype=np.float64)
    onset = int(np.argmax(np.abs(h) > 0.1 * np.max(np.abs(h))))
    h = h[max(0, onset - int(0.0025 * rate)) :]
    out: dict = {}
    for c in (125, 250, 500, 1000, 2000, 4000):
        edc = _schroeder_db(_octave(h, rate, c))
        out[f"t20_{c}"] = _decay_time(edc, rate, -5.0, -25.0)
    edc = _schroeder_db(h)
    out["edt"] = _decay_time(edc, rate, 0.0, -10.0)
    n50, n80 = int(0.05 * rate), int(0.08 * rate)
    e = h**2
    out["c50"] = float(10 * np.log10(e[:n50].sum() / max(e[n50:].sum(), 1e-20)))
    out["c80"] = float(10 * np.log10(e[:n80].sum() / max(e[n80:].sum(), 1e-20)))
    out["t30_mid"] = float(np.nanmean([out["t20_500"], out["t20_1000"]]))
    return out


def save_bank(path: str, items: List[Tuple[Scenario, Dict[str, List[np.ndarray]], dict]]) -> None:
    arrays = {}
    meta = []
    for k, (sc, resp, traits) in enumerate(items):
        entry = {"scenario": sc.to_json(), "traits": traits, "sources": {}}
        for part, hs in resp.items():
            entry["sources"][part] = len(hs)
            for j, h in enumerate(hs):
                arrays[f"{k}_{part}_{j}"] = h.astype(np.float16)
        meta.append(entry)
    np.savez_compressed(path, meta=np.frombuffer(json.dumps(meta).encode(), dtype=np.uint8), **arrays)


def load_bank(path: str) -> List[Tuple[dict, dict, Dict[str, List[np.ndarray]]]]:
    z = np.load(path)
    meta = json.loads(bytes(z["meta"]).decode())
    out = []
    for k, entry in enumerate(meta):
        resp = {part: [z[f"{k}_{part}_{j}"].astype(np.float32) for j in range(n)] for part, n in entry["sources"].items()}
        out.append((entry["scenario"], entry["traits"], resp))
    return out
