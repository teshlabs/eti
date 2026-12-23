"""Fetches the Hugging Face parquet files build_banks.py reads, under the names it expects.

    python training/scripts/fetch_hf.py HF_DIR

NSynth (CC BY 4.0) test and validation notes, and LibriSpeech test-clean (CC BY 4.0) speech. The
training shards of NSynth are left out: the test and validation sets already hold every family the
banks use, and they are a small fraction of the size.
"""

import os
import shutil
import sys

from huggingface_hub import HfApi, hf_hub_download

WANT = [
    ("jg583/NSynth", lambda f: "test" in f.lower() and f.endswith(".parquet"), "nsynth_test.parquet"),
    ("jg583/NSynth", lambda f: "valid" in f.lower() and f.endswith(".parquet"), "nsynth_valid.parquet"),
    ("openslr/librispeech_asr", lambda f: "test" in f.lower() and "clean" in f.lower() and f.endswith(".parquet"), "librispeech_test_clean.parquet"),
]


def main():
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    api = HfApi()
    for repo, match, name in WANT:
        dest = os.path.join(out, name)
        if os.path.exists(dest):
            continue
        files = sorted(f for f in api.list_repo_files(repo, repo_type="dataset") if match(f))
        if not files:
            print("nothing matched in", repo, "for", name, flush=True)
            continue
        # One file per name: the first shard is plenty for banks of a few dozen notes per instrument.
        path = hf_hub_download(repo, files[0], repo_type="dataset")
        shutil.copy(path, dest)
        print(name, "<-", repo, files[0], os.path.getsize(dest), flush=True)


if __name__ == "__main__":
    main()
