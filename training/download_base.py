"""Télécharge les fichiers publics du modèle Qwen utilisé par SAM."""
import argparse
from pathlib import Path
import requests
from huggingface_hub import HfApi

REPO = "Qwen/Qwen3-4B-Instruct-2507"
FILES = ["config.json", "generation_config.json", "merges.txt", "vocab.json",
         "tokenizer.json", "tokenizer_config.json", "model.safetensors.index.json",
         "model-00001-of-00003.safetensors", "model-00002-of-00003.safetensors",
         "model-00003-of-00003.safetensors", "LICENSE"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", default="training/output/qwen3-base")
    args = parser.parse_args()
    output = Path(args.output)
    output.mkdir(parents=True, exist_ok=True)
    info = HfApi().model_info(REPO, files_metadata=True)
    sizes = {f.rfilename: f.size for f in info.siblings}
    for name in FILES:
        if name not in sizes:
            raise RuntimeError("Fichier absent du modèle : " + name)
        dest = output / name
        expected = sizes[name]
        if dest.exists() and expected and dest.stat().st_size == expected:
            continue
        partial = output / (name + ".part")
        offset = partial.stat().st_size if partial.exists() else 0
        headers = {"Range": "bytes=" + str(offset) + "-"} if offset else {}
        url = "https://huggingface.co/" + REPO + "/resolve/" + info.sha + "/" + name
        with requests.get(url, headers=headers, stream=True, timeout=(20, 120)) as response:
            response.raise_for_status()
            if offset and response.status_code != 206:
                offset = 0
            size = offset
            next_report = size + 512 * 1024**2
            with partial.open("ab" if offset else "wb") as file:
                for chunk in response.iter_content(1024 * 1024):
                    if not chunk:
                        continue
                    file.write(chunk)
                    size += len(chunk)
                    if size >= next_report:
                        print(name, round(size / 1024**2), "Mio", flush=True)
                        next_report += 512 * 1024**2
        if expected and size != expected:
            raise RuntimeError(name + " incomplet : " + str(size) + "/" + str(expected))
        partial.replace(dest)
        print(name, "terminé", flush=True)
    (output / "revision.txt").write_text(info.sha + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
