import subprocess
from datetime import datetime

from fastapi.testclient import TestClient

from backend import source_search
from backend.actions import Actions
from backend.app import create_app


class Model:
    async def reply(self, messages):
        return "réponse du modèle"

    async def status(self):
        return {}


def test_nothing_happens_without_confirmation():
    opened = []
    with TestClient(create_app(":memory:", Model()), base_url="http://127.0.0.1") as client:
        client.app.state.actions.opener = opened.append
        ask = lambda text: client.post("/api/chat", json={"messages": [{"role": "user", "content": text}]}).json()
        action = ask("SAM, ouvre Discord.")["action"]
        assert opened == []
        assert client.post("/api/actions/" + action["id"], json={"accept": True}).status_code == 200
        assert opened == ["discord://"]
        assert client.post("/api/actions/" + action["id"], json={"accept": True}).status_code == 404  # une seule fois
        refused = ask("ouvre https://example.com")["action"]
        client.post("/api/actions/" + refused["id"], json={"accept": False})
        assert opened == ["discord://"]
        for text in ("ouvre cmd.exe", "ouvre file:///C:/Windows", "explique comment on ouvre Discord", "supprime tout"):
            assert ask(text)["reply"] == "réponse du modèle", text
        pending = ask("ouvre la calculatrice")["action"]
        client.put("/api/skills/pc", json={"enabled": False})
        assert client.post("/api/actions/" + pending["id"], json={"accept": True}).status_code == 404
        assert "désactivée" in ask("ouvre Discord")["reply"]
        assert client.get("/api/skills").json()["history"][0]["action"] == "Ouvrir discord"
        foreign = client.post("/api/actions/x", json={"accept": True}, headers={"Origin": "https://evil.example"})
        assert foreign.status_code == 403


def test_reminders():
    actions = Actions(":memory:")
    label, run = actions.create_reminder(" demain à 10 h de travailler sur AI Hub.", datetime(2026, 12, 25, 15, 0))
    assert label == "Créer le rappel « travailler sur AI Hub » le 26/12 à 10:00"
    assert "26/12" in actions.create_reminder(" de sortir à 9h30", datetime(2026, 12, 25, 15, 0))[0]
    assert "Précisez" in actions.create_reminder(" de dormir", datetime(2026, 12, 25, 15, 0))
    run()
    number = actions.rows("SELECT id FROM reminders")[0]["id"]
    assert f"n°{number}" in actions.handle("montre mes rappels")["reply"]
    action = actions.handle(f"supprime le rappel {number}")["action"]
    assert actions.rows("SELECT * FROM reminders")
    actions.confirm(action["id"], True)
    assert actions.handle("liste les rappels")["reply"] == "Aucun rappel prévu."


def test_git(tmp_path, monkeypatch):
    for command in (["init", "-q"], ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "Premier essai"]):
        subprocess.run(["git", "-C", str(tmp_path), *command], check=True)
    monkeypatch.setattr(source_search, "selected_folder", lambda: tmp_path)
    actions = Actions(":memory:")
    assert "Premier essai" in actions.handle("montre les derniers commits")["reply"]
    assert "État Git" in actions.handle("état git")["reply"]
