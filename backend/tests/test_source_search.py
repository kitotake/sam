from fastapi.testclient import TestClient

from backend import source_search
from backend.app import create_app


class Model:
    def __init__(self):
        self.calls = 0

    async def reply(self, messages):
        self.calls += 1
        assert "4821" in messages[-1]["content"]
        assert "ne-pas-lire" not in str(messages)
        return "Le code est 4821."

    async def status(self):
        return {}


def test_folder_search_rejects_api_paths_and_requires_distinctive_terms(tmp_path, monkeypatch):
    notes = tmp_path / "notes"
    notes.mkdir()
    (notes / "notes.md").write_text("Le code du projet Tournesol est 4821.\n", encoding="utf-8")
    (notes / ".env").write_text("SECRET_TOURNESOL=ne-pas-lire", encoding="utf-8")
    outside = tmp_path / "outside.md"
    outside.write_text("Le code du projet Lune est ne-pas-lire.", encoding="utf-8")
    try:
        (notes / "lien.md").symlink_to(outside)
    except OSError:
        pass

    config = tmp_path / "source-folder.txt"
    monkeypatch.setattr(source_search, "CONFIG", config)
    model = Model()
    with TestClient(create_app(":memory:", model), base_url="http://127.0.0.1") as client:
        def ask(text, **extra):
            body = {"messages": [{"role": "user", "content": text}], **extra}
            return client.post("/api/chat", json=body).json()["reply"]

        assert "Aucun dossier" in ask("Cherche dans mes notes Tournesol", folder=str(notes), path=str(notes))
        config.write_text(str(notes), encoding="utf-8")
        result = ask("Cherche dans mes notes le code du projet Tournesol.")
        assert "4821" in result and "notes.md:1" in result
        lune = ask("Cherche dans mes notes le code du projet Lune.")
        assert "rien trouvé" in lune and "4821" not in lune
        secret = ask("Cherche dans mes notes SECRET_TOURNESOL.")
        assert "ne-pas-lire" not in secret and ".env" not in secret
        assert model.calls == 1
