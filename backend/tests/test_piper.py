import io
import wave

from fastapi.testclient import TestClient

from backend.app import create_app
from backend.model import OllamaModel
from backend.piper_voice import PiperService


class FakeVoice:
    def synthesize_wav(self, text, wav):
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(22050)
        wav.writeframes(bytes(200))


def test_piper_route(tmp_path):
    app = create_app(":memory:", OllamaModel(mode="demo"))
    with TestClient(app, base_url="http://127.0.0.1") as client:
        body = {"text": "Très bien.", "voice": "piper"}
        app.state.piper = PiperService(tmp_path / "absent.onnx")
        missing = client.post("/api/speech", json=body)
        assert missing.status_code == 503 and "install-piper" in missing.json()["error"]
        app.state.piper._voice = FakeVoice()
        audio = client.post("/api/speech", json=body)
        assert audio.status_code == 200
        with wave.open(io.BytesIO(audio.content)) as wav:
            assert wav.getnframes() == 100
