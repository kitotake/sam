import asyncio
import httpx
import pytest

from backend.errors import SamError
from backend.model import OllamaModel


def test_ollama_round_trip():
    def respond(request):
        if request.url.path == "/api/tags":
            return httpx.Response(200, json={"models": [{"name": "qwen3:4b"}]})
        return httpx.Response(200, json={"message": {"content": " Bonjour "}})
    model = OllamaModel(mode="ollama", model="qwen3:4b", transport=httpx.MockTransport(respond))
    assert (asyncio.run(model.status()))["ready"]
    assert asyncio.run(model.reply([{"role": "user", "content": "Salut"}])) == "Bonjour"


def test_ollama_unavailable():
    def unavailable(request):
        raise httpx.ConnectError("indisponible", request=request)
    model = OllamaModel(mode="ollama", transport=httpx.MockTransport(unavailable))
    assert not (asyncio.run(model.status()))["ready"]
    with pytest.raises(SamError) as error:
        asyncio.run(model.reply([{"role": "user", "content": "Salut"}]))
    assert error.value.status == 503
