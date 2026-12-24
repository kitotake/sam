from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from backend.app import create_app


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(tmp_path / "sam.sqlite"), base_url="http://127.0.0.1") as client:
        client.app.state.model.mode = "demo"
        yield client


def test_status_and_chat_history(client):
    assert client.get("/api/status").json()["mode"] == "demo"
    key = str(uuid4())
    body = {"conversationId": key, "messages": [{"role": "user", "content": "Salut"}]}
    response = client.post("/api/chat", json=body)
    assert response.status_code == 200 and response.json()["saved"]
    assert client.put("/api/conversations/" + key, json={"pinned": True}).status_code == 200
    chat = client.get("/api/conversations").json()["conversations"][0]
    assert chat["pinned"] and len(chat["messages"]) == 2
    client.put("/api/history", json={"enabled": False})
    assert not client.post("/api/chat", json=body).json()["saved"]
    assert len(client.get("/api/conversations").json()["conversations"][0]["messages"]) == 2
    assert client.delete("/api/conversations").status_code == 200
    assert client.get("/api/conversations").json()["conversations"] == []


def test_memory_crud_and_conflict(client):
    first = client.post("/api/memories", json={"content": "Bleu", "kind": "preference", "topic": "couleur"})
    assert first.status_code == 201
    key = first.json()["id"]
    conflict = client.post("/api/memories", json={"content": "Vert", "topic": "couleur"})
    assert conflict.status_code == 409 and conflict.json()["conflicts"]
    assert client.post("/api/memories", json={"content": "Vert", "topic": "couleur", "replace": True}).status_code == 201
    assert client.put("/api/memories/" + key, json={"content": "Bleu clair"}).status_code == 200
    assert client.delete("/api/memories/" + key).status_code == 200
    assert len(client.get("/api/memories").json()) == 1


def test_websocket_and_invalid_conversation(client):
    with client.websocket_connect("ws://127.0.0.1/api/chat/ws") as socket:
        socket.send_json({"messages": [{"role": "user", "content": "Bonjour"}]})
        assert socket.receive_json()["type"] == "reply"
        socket.send_json({"messages": []})
        assert socket.receive_json()["type"] == "error"
    assert client.post("/api/chat", json={"messages": []}).status_code == 400


def test_transfer_round_trip(client, tmp_path):
    client.post("/api/memories", json={"content": "Je préfère le français", "topic": "langue"})
    client.post("/api/chat", json={"messages": [{"role": "user", "content": "Salut"}]})
    snapshot = client.get("/api/transfer").json()
    with TestClient(create_app(tmp_path / "other.sqlite"), base_url="http://127.0.0.1") as other:
        for _ in range(2):
            memory = other.post("/api/transfer/memory", json={"item": snapshot["memories"][0]})
            assert memory.json()["result"] in ("added", "unchanged")
            chat = snapshot["conversations"][0]
            response = other.post("/api/transfer/conversation", json={"item": chat, "offset": 0, "messages": chat["messages"]})
            assert response.json()["result"] in ("added", "unchanged")
        assert other.get("/api/transfer").json()["conversations"][0]["messages"] == chat["messages"]
