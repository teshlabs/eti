"""Fetches openly licensed instrument recordings from Wikimedia Commons, with the licence of every file.

Commons has field recordings that no sample library has: talking drum, shekere, djembe, choirs,
congregations singing. Each search result's licence is read from the file page's own metadata
(`extmetadata.LicenseShortName`) before anything is downloaded, and only these are kept:

- CC0 and public domain, CC BY (any version): may train shipped weights.
- CC BY-SA (any version): kept for evaluation only, because a model trained on share-alike material
  could be argued to be an adaptation. The record marks it `eval-only`.

Anything else (GFDL only, non-commercial, unknown) is skipped and listed with the reason.

The API is asked politely: a descriptive User-Agent, one request at a time, a pause between
requests, and the server's retry-after honoured on HTTP 429.

    python training/scripts/fetch_commons.py OUT_DIR [--per-entry 30] [--entries a,b]

OUT_DIR gets the audio (never committed) and commons.json, the per-file record that
docs/data-sources/ keeps.
"""

import argparse
import datetime
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

API = "https://commons.wikimedia.org/w/api.php"
UA = "EtiChurchBench/0.3 (https://github.com/teshlabs/eti; open-licence audio research)"
PAUSE = 1.5

# entry id (packages/ml/src/instruments.ts) -> Commons search phrases. A file is kept for an entry
# only if its title or description names one of the words in KEEP for that entry.
SEARCH = {
    "talking-drum": ["talking drum", "dundun", "gangan drum", "tama drum", "kalangu"],
    "shekere": ["shekere", "sekere", "axatse"],
    "djembe": ["djembe"],
    "congas": ["conga drum", "congas"],
    "bongos": ["bongos", "bongo drum"],
    "cajon": ["cajon"],
    "choir": ["choir", "chorus singing", "choral"],
    "congregation-singing": ["congregation singing", "hymn congregation", "church singing"],
    "agogo-cowbell": ["agogo", "cowbell"],
    "maracas": ["maracas"],
    "flugelhorn": ["flugelhorn", "fluegelhorn"],
    "harmonica": ["harmonica"],
    "organ": ["pipe organ", "church organ", "hammond organ"],
    "trombone": ["trombone"],
    "clarinet": ["clarinet"],
    "flute": ["flute solo", "transverse flute"],
    "saxophone": ["saxophone"],
    "viola": ["viola solo"],
    "gong": ["gong"],
    "preaching": ["sermon", "preaching"],
    # For measuring the balance (tools/replay balance-eval): FSD50K has almost no bass guitar clip long
    # enough to teach from and then play.
    "electric-bass": ["bass guitar solo", "electric bass", "bass guitar", "fretless bass", "slap bass"],
}
KEEP = {
    "talking-drum": ["talking drum", "dundun", "dùndún", "gangan", "tama", "kalangu", "donno"],
    "shekere": ["shekere", "sekere", "ṣẹ̀kẹ̀rẹ̀", "axatse"],
    "djembe": ["djembe", "djembé"],
    "congas": ["conga"],
    "bongos": ["bongo"],
    "cajon": ["cajon", "cajón"],
    "choir": ["choir", "chorus", "choral", "chor"],
    "congregation-singing": ["congregation", "hymn"],
    "agogo-cowbell": ["agogo", "agogô", "cowbell", "gankogui"],
    "maracas": ["maraca"],
    "flugelhorn": ["flugelhorn", "flügelhorn", "fluegelhorn"],
    "harmonica": ["harmonica"],
    "organ": ["organ", "orgel", "orgue"],
    "trombone": ["trombone", "posaune"],
    "clarinet": ["clarinet", "klarinette"],
    "flute": ["flute", "flöte"],
    "saxophone": ["saxophone", "sax"],
    "viola": ["viola"],
    "gong": ["gong"],
    "preaching": ["sermon", "preach"],
    # "bass" alone would also take bass drum, bass clarinet and bass singers.
    "electric-bass": ["bass guitar", "electric bass", "e-bass", "basse électrique", "fretless", "slap bass", "bassgitarre", "bass solo"],
}
AUDIO_EXT = (".ogg", ".oga", ".wav", ".flac", ".opus", ".mp3")
MAX_BYTES = 40_000_000


def classify_licence(short):
    s = (short or "").strip().lower()
    if s in ("cc0", "public domain", "pd") or s.startswith("pd-") or "public domain" in s or s.startswith("cc0"):
        return "CC0", True
    if re.fullmatch(r"cc[ -]by[ -]sa[ -]?[0-9.]*(?: [a-z]+)?", s) or s.startswith("cc by-sa") or s.startswith("cc-by-sa"):
        return "CC-BY-SA", False
    if re.fullmatch(r"cc[ -]by[ -]?[0-9.]*(?: [a-z]+)?", s) or s.startswith("cc by ") or s == "cc by" or s.startswith("cc-by-"):
        if "nc" in s or "nd" in s:
            return None, False
        return "CC-BY", True
    return None, False


def api(params, tries=6):
    q = urllib.parse.urlencode({**params, "format": "json"})
    for k in range(tries):
        try:
            req = urllib.request.Request(f"{API}?{q}", headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                time.sleep(PAUSE)
                return json.load(r)
        except urllib.error.HTTPError as e:
            wait = float(e.headers.get("retry-after") or 0) or 5.0 * (k + 1)
            print(f"  commons API HTTP {e.code}, waiting {wait:.0f} s (from the site, not the proxy)", file=sys.stderr)
            time.sleep(wait + 1)
        except Exception as e:  # noqa: BLE001  the network is the unreliable part
            print(f"  commons API error {e!r}, retrying", file=sys.stderr)
            time.sleep(5.0 * (k + 1))
    raise RuntimeError("Commons API did not answer")


def download(url, path, tries=5):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=120) as r, open(path, "wb") as f:
                f.write(r.read())
            time.sleep(PAUSE)
            return True
        except urllib.error.HTTPError as e:
            wait = float(e.headers.get("retry-after") or 0) or 5.0 * (k + 1)
            time.sleep(wait + 1)
        except Exception:  # noqa: BLE001
            time.sleep(5.0 * (k + 1))
    return False


def strip_tags(s):
    return html.unescape(re.sub(r"<[^>]+>", " ", s or "")).strip()


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--per-entry", type=int, default=30)
    ap.add_argument("--entries", default="", help="comma-separated entry ids; all when empty")
    args = ap.parse_args(argv)
    only = {e for e in args.entries.split(",") if e}
    os.makedirs(args.out, exist_ok=True)
    record_path = os.path.join(args.out, "commons.json")
    records = json.load(open(record_path)) if os.path.exists(record_path) else []
    skipped = []
    have = {r["title"] for r in records}
    today = datetime.date.today().isoformat()
    for entry, phrases in SEARCH.items():
        if only and entry not in only:
            continue
        kept = sum(1 for r in records if r["entry"] == entry)
        seen = set()
        for phrase in phrases:
            if kept >= args.per_entry:
                break
            res = api({"action": "query", "list": "search", "srnamespace": 6, "srlimit": 50, "srsearch": f"{phrase} filetype:audio"})
            titles = [h["title"] for h in res.get("query", {}).get("search", []) if h["title"] not in seen and h["title"] not in have]
            seen.update(titles)
            for i in range(0, len(titles), 20):
                batch = [t for t in titles[i : i + 20] if t.lower().endswith(AUDIO_EXT)]
                if not batch:
                    continue
                info = api({"action": "query", "prop": "imageinfo", "titles": "|".join(batch), "iiprop": "url|size|extmetadata|mime"})
                for page in info.get("query", {}).get("pages", {}).values():
                    if kept >= args.per_entry:
                        break
                    ii = (page.get("imageinfo") or [{}])[0]
                    meta = ii.get("extmetadata", {})
                    short = meta.get("LicenseShortName", {}).get("value", "")
                    desc = strip_tags(meta.get("ImageDescription", {}).get("value", ""))
                    text = (page["title"] + " " + desc).lower()
                    if not any(w in text for w in KEEP[entry]):
                        skipped.append({"title": page["title"], "entry": entry, "reason": "does not name the instrument"})
                        continue
                    licence, commercial = classify_licence(short)
                    if licence is None:
                        skipped.append({"title": page["title"], "entry": entry, "reason": f"licence {short!r}"})
                        continue
                    if ii.get("size", 0) > MAX_BYTES:
                        skipped.append({"title": page["title"], "entry": entry, "reason": "too large"})
                        continue
                    name = re.sub(r"[^A-Za-z0-9._-]+", "_", page["title"][5:])[:120]
                    path = os.path.join(args.out, entry, name)
                    os.makedirs(os.path.dirname(path), exist_ok=True)
                    if not os.path.exists(path) and not download(ii["url"], path):
                        skipped.append({"title": page["title"], "entry": entry, "reason": "download failed"})
                        continue
                    records.append({
                        "entry": entry,
                        "title": page["title"],
                        "file": os.path.relpath(path, args.out),
                        "url": ii["url"],
                        "page": ii.get("descriptionurl", ""),
                        "licence": licence,
                        "licence_as_stated": short,
                        "licence_url": meta.get("LicenseUrl", {}).get("value", ""),
                        "artist": strip_tags(meta.get("Artist", {}).get("value", "")),
                        "use": "train-or-eval" if commercial else "eval-only",
                        "fetched": today,
                    })
                    have.add(page["title"])
                    kept += 1
                json.dump(records, open(record_path, "w"), indent=1, ensure_ascii=False)
        print(f"{entry}: {kept} files", file=sys.stderr)
    json.dump(records, open(record_path, "w"), indent=1, ensure_ascii=False)
    json.dump(skipped, open(os.path.join(args.out, "commons-skipped.json"), "w"), indent=1, ensure_ascii=False)


if __name__ == "__main__":
    main()
