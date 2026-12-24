import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from backend.app import create_app
from backend.model import OllamaModel

LOCAL = "ws://127.0.0.1:3000/api/chat/ws"
MESSAGE = {"messages": [{"role": "user", "content": "Salut"}]}


@pytest.fixture
def client():
    app = create_app(":memory:", OllamaModel(mode="demo"))
    with TestClient(app, base_url="http://127.0.0.1:3000") as client:
        yield client


@pytest.mark.parametrize("origin", ["https://evil.example", "null", "http://127.0.0.1:9999"])
def test_websocket_rejects_foreign_origin(client, origin):
    with pytest.raises(WebSocketDisconnect) as error:
        with client.websocket_connect(LOCAL, headers={"Origin": origin}) as socket:
            socket.send_json(MESSAGE)
            socket.receive_json()
    assert error.value.code == 1008
    assert client.get("/api/conversations").json()["conversations"] == []


@pytest.mark.parametrize("headers", [{}, {"Origin": "http://127.0.0.1:3000"}])
def test_websocket_accepts_local_clients(client, headers):
    with client.websocket_connect(LOCAL, headers=headers) as socket:
        socket.send_json(MESSAGE)
        assert socket.receive_json()["type"] == "reply"


def test_websocket_rejects_foreign_host(client):
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect(LOCAL, headers={"Host": "evil.example"}):
            pass


@pytest.mark.parametrize("path", ["/api/transfer", "/api/memories", "/api/conversations", "/api/status"])
def test_http_rejects_foreign_host(client, path):
    for host in ("evil.example", "127.0.0.1.evil.example", "[invalide"):
        assert client.get(path, headers={"Host": host}).status_code == 403


def test_http_origin(client):
    body = {"content": "injecté"}
    assert client.post("/api/memories", json=body, headers={"Origin": "https://evil.example"}).status_code == 403
    assert client.get("/api/memories").json() == []
    # Relais Vite : l'hôte et l'origine restent ceux du serveur de développement.
    dev = {"Host": "localhost:5173", "Origin": "http://localhost:5173"}
    assert client.post("/api/memories", json=body, headers=dev).status_code == 201
