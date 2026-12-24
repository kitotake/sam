import asyncio
import sys
import threading
from pathlib import Path

import pytest

from backend.voice import SpeechService
from backend.tts_cache import resolve_model_source

ECHO = """import sys, json, time
import base64
for line in sys.stdin:
    text = json.loads(line)['text']
    if text == 'bloque':
        time.sleep(60)
    print('notice', flush=True)
    audio = base64.b64encode(text.encode('utf-8')).decode('ascii')
    print(json.dumps({'audio': audio}), flush=True)
"""


@pytest.fixture
def speech(tmp_path):
    service = SpeechService()
    service.worker = tmp_path / "worker.py"
    service.worker.write_text(ECHO, encoding="utf-8")
    service.python = Path(sys.executable)
    yield service
    service.close()


def test_synthesis(speech):
    assert asyncio.run(speech.synthesize("Salut", "Serena")) == b"Salut"


def test_synthesis_preserves_french_accents_and_smart_quotes(speech):
    text = "Écoute la voix “Serena” avec un accent français."
    assert asyncio.run(speech.synthesize(text, "Serena")) == text.encode("utf-8")


def test_stuck_worker_is_killed_then_restarted(speech):
    speech.timeout = 1
    with pytest.raises(RuntimeError):
        asyncio.run(speech.synthesize("bloque", "Serena"))
    assert asyncio.run(speech.synthesize("Salut", "Serena")) == b"Salut"


def test_cancelled_request_never_starts(speech):
    cancelled = threading.Event()
    cancelled.set()
    with pytest.raises(RuntimeError):
        asyncio.run(speech.synthesize("Salut", "Serena", cancelled))
    assert speech._process is None


def test_complete_model_snapshot_is_used_without_hub_lookup(tmp_path):
    model_id = "Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice"
    repo_cache = tmp_path / "hub" / "models--Qwen--Qwen3-TTS-12Hz-0.6B-CustomVoice"
    snapshot = repo_cache / "snapshots" / "local-revision"
    for filename in (
        "config.json", "model.safetensors", "preprocessor_config.json", "tokenizer_config.json",
        "vocab.json", "speech_tokenizer/config.json", "speech_tokenizer/model.safetensors",
    ):
        path = snapshot / filename
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("cached", encoding="utf-8")
    refs = repo_cache / "refs" / "main"
    refs.parent.mkdir(parents=True)
    refs.write_text("local-revision", encoding="utf-8")

    assert resolve_model_source(model_id, str(tmp_path)) == str(snapshot)


def test_incomplete_model_cache_keeps_download_source(tmp_path):
    model_id = "Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice"
    snapshot = tmp_path / "hub" / "models--Qwen--Qwen3-TTS-12Hz-0.6B-CustomVoice" / "snapshots" / "partial"
    snapshot.mkdir(parents=True)
    (snapshot / "config.json").write_text("cached", encoding="utf-8")

    assert resolve_model_source(model_id, str(tmp_path)) == model_id
