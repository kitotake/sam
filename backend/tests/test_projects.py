import json

from fastapi.testclient import TestClient

from backend import project_access as access
from backend.app import create_app
from backend.errors import SamError
from backend.model import OllamaModel


def test_project_commands(tmp_path, monkeypatch):
    root, vault = tmp_path / "demo", tmp_path / "vault"
    root.mkdir(); vault.mkdir()
    (root / "voix.py").write_text("def lecture_vocale():\n    pass\n", encoding="utf-8")
    (root / ".env").write_text("lecture_vocale=1", encoding="utf-8")
    (root / "conf.py").write_text("password = 'tressecret123' # lecture_vocale", encoding="utf-8")
    (tmp_path / "dehors.txt").write_text("dehors", encoding="utf-8")
    (vault / "demo.md").write_text("Le projet demo utilise `absent.py`.", encoding="utf-8")
    config = tmp_path / "projects.json"
    config.write_text(json.dumps({"projects": {"demo": str(root)}, "vault": str(vault)}), encoding="utf-8")
    monkeypatch.setenv("SAM_PROJECTS", str(config))

    assert [p for p, _ in access.files(root)] == ["voix.py"]
    try:
        access.inside(root, "../dehors.txt")
        raise AssertionError("chemin sortant accepté")
    except SamError as error:
        assert error.status == 403

    app = create_app(":memory:", OllamaModel(mode="demo"))
    with TestClient(app, base_url="http://127.0.0.1:3000") as client:
        def send(text, key=None):
            headers = {"X-SAM-Token": access.token() if key is None else key}
            data = client.post("/api/chat", json={"messages": [{"role": "user", "content": text}]}, headers=headers).json()
            return data.get("reply") or data["error"]

        assert "refusé" in send("/projets", "faux")
        assert "demo" in send("/projets")
        assert "voix.py:1-2" in send("/projet demo lecture vocale")
        assert "Inconnu" in send("/projet demo code projet Lune")
        assert "Premier" in send("/etat demo")
        (root / "voix.py").write_text("changé", encoding="utf-8")
        assert "Modifiés : voix.py" in send("/etat demo")
        assert "absent.py" in send("/ecarts demo")
        assert "Proposition" in send("/doc demo")
        assert not (vault / "SAM").exists()
        assert "écrite" in send("/valider demo")
        assert (vault / "SAM/demo.md").is_file()
        assert client.get("/api/conversations").json()["conversations"] == []
