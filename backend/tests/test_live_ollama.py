import os
import pytest
from fastapi.testclient import TestClient

from backend.app import create_app
from backend.model import OllamaModel


@pytest.mark.skipif(os.getenv("SAM_TEST_OLLAMA") != "1", reason="Ollama local requis")
def test_real_ollama_through_fastapi():
    with TestClient(create_app(":memory:", OllamaModel(mode="ollama")), base_url="http://127.0.0.1") as client:
        assert client.get("/api/status").json()["ready"]
        response = client.post("/api/chat", json={"messages": [{"role": "user", "content": "Réponds simplement bonjour."}]})
        assert response.status_code == 200
        assert response.json()["reply"].strip()
        assert response.json()["saved"]
