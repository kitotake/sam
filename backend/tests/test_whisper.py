from fastapi.testclient import TestClient

from backend.app import create_app
from backend.model import OllamaModel


class FakeWhisper:
    installed = True

    def transcribe(self, audio):
        assert audio == b"son"
        return "Hey SAM, ça va ?"


def test_transcribe_route():
    app = create_app(":memory:", OllamaModel(mode="demo"))
    with TestClient(app, base_url="http://127.0.0.1") as client:
        app.state.whisper = FakeWhisper()
        audio = {"Content-Type": "audio/webm"}
        assert client.post("/api/transcribe", content=b"son", headers=audio).json() == {"text": "Hey SAM, ça va ?"}
        assert client.post("/api/transcribe", content=b"x", headers={"Content-Type": "text/plain"}).status_code == 415
        assert client.post("/api/transcribe", content=bytes(5_000_001), headers=audio).status_code == 413
        foreign = {**audio, "Origin": "https://evil.example"}
        assert client.post("/api/transcribe", content=b"son", headers=foreign).status_code == 403
