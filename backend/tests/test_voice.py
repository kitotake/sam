import asyncio
import sys
import threading
from pathlib import Path

import pytest

from backend.voice import SpeechService

ECHO = """import sys, json, time
for line in sys.stdin:
    text = json.loads(line)['text']
    if text == 'bloque':
        time.sleep(60)
    print('notice', flush=True)
    print(json.dumps({'audio': 'b2s='}), flush=True)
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
    assert asyncio.run(speech.synthesize("Salut", "Serena")) == b"ok"


def test_stuck_worker_is_killed_then_restarted(speech):
    speech.timeout = 1
    with pytest.raises(RuntimeError):
        asyncio.run(speech.synthesize("bloque", "Serena"))
    assert asyncio.run(speech.synthesize("Salut", "Serena")) == b"ok"


def test_cancelled_request_never_starts(speech):
    cancelled = threading.Event()
    cancelled.set()
    with pytest.raises(RuntimeError):
        asyncio.run(speech.synthesize("Salut", "Serena", cancelled))
    assert speech._process is None
