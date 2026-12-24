import os
from pathlib import Path


def resolve_model_source(model_id: str, hf_home: str | None = None) -> str:
    """Use a complete local Hub snapshot before asking Hugging Face for the model."""
    home = Path(hf_home or os.getenv("HF_HOME", Path.home() / ".cache" / "huggingface"))
    hub_cache = Path(os.getenv("HF_HUB_CACHE", home / "hub"))
    repo_cache = hub_cache / ("models--" + model_id.replace("/", "--"))
    snapshots = repo_cache / "snapshots"

    revisions = []
    ref = repo_cache / "refs" / "main"
    if ref.is_file():
        revisions.append(ref.read_text(encoding="utf-8").strip())
    if snapshots.is_dir():
        revisions.extend(path.name for path in sorted(snapshots.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True))

    required = (
        "config.json",
        "model.safetensors",
        "preprocessor_config.json",
        "tokenizer_config.json",
        "vocab.json",
        "speech_tokenizer/config.json",
        "speech_tokenizer/model.safetensors",
    )
    seen = set()
    for revision in revisions:
        if not revision or revision in seen:
            continue
        seen.add(revision)
        snapshot = snapshots / revision
        if all((snapshot / filename).is_file() for filename in required):
            return str(snapshot)
    return model_id
