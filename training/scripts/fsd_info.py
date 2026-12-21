"""What Freesound says about each FSD50K clip the band measures use: its title, tags, description and
FSD50K labels. FSD50K's labels are not exhaustive, so a 'woodwind' clip may also hold a piano; when the
app names an instrument on a solo clip, this shows whether the uploader says it is there.

Usage: python3 fsd_info.py IDS.json OUT.json  (IDS are entry/fname.wav as in sources.json)
"""
import csv, io, json, sys, urllib.request

BASE = "https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main"


def get(url):
    with urllib.request.urlopen(url, timeout=300) as r:
        return r.read()


def main():
    ids = json.load(open(sys.argv[1]))
    want = {f.split("/")[1].rsplit(".", 1)[0] for f in ids}
    out = {}
    for split in ("eval", "dev"):
        info = json.loads(get(f"{BASE}/metadata/{split}_clips_info_FSD50K.json"))
        labels = {r["fname"]: r["labels"] for r in csv.DictReader(io.StringIO(get(f"{BASE}/labels/{split}.csv").decode()))}
        for k, v in info.items():
            if k in want:
                out[k] = {"title": v.get("title"), "tags": v.get("tags"), "description": (v.get("description") or "")[:400], "labels": labels.get(k), "license": v.get("license")}
    json.dump(out, open(sys.argv[2], "w"), indent=1)
    print(len(out), "of", len(want))


main()
