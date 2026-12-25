"""Seul point d'accès aux dossiers autorisés : lecture seule, secrets exclus."""
import json
import os
import re
import secrets
from pathlib import Path

from .errors import SamError
from .personality import ROOT

SKIP = {".git", ".obsidian", ".ssh", ".aws", ".codex", ".venv", "venv", "env", "node_modules",
        "target", "dist", "build", "data", "__pycache__", ".pytest_cache"}
TEXT_TYPES = {".md", ".markdown", ".txt", ".rst", ".py", ".ps1", ".sh", ".bat", ".cmd", ".js", ".jsx",
              ".ts", ".tsx", ".mjs", ".json", ".toml", ".yaml", ".yml", ".ini", ".cfg", ".html", ".css",
              ".scss", ".sql", ".xml", ".rs"}
SECRET_NAME = re.compile(r"^\.env|\.(pem|key|pfx|p12|sqlite|sqlite3|db)$|^id_(rsa|ed25519)|secret|credential|token|api[_-]?key", re.I)
SECRET_TEXT = re.compile(r"PRIVATE KEY-----|\b(sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16})"
                         r"|\b(?:api[_-]?key|access[_-]?key|password|passwd|secret|token|private[_-]?key)\w*\s*[:=]\s*[^\r\n]{6,}", re.I)


def config_path():
    return Path(os.getenv("SAM_PROJECTS", str(ROOT / "data/projects.json")))


def load():
    try:
        data = json.loads(config_path().read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        raise SamError(404, f"Créez d'abord {config_path()}.")
    except ValueError:
        raise SamError(400, "projects.json est invalide (doublez les \\ des chemins Windows).")
    return data


def token():
    path = config_path().with_name("project_token.txt")
    if not path.is_file():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(secrets.token_urlsafe(24), encoding="utf-8")
    return path.read_text(encoding="utf-8").strip()


def root_of(name):
    folder = load().get("projects", {}).get(name)
    if not folder or not Path(folder).is_dir():
        raise SamError(404, "Projet inconnu ou dossier absent. Tapez /projets.")
    return Path(folder).resolve()


def vault():
    folder = load().get("vault")
    if not folder or not Path(folder).is_dir():
        raise SamError(404, "Vault Obsidian non configuré.")
    return Path(folder).resolve()


def inside(root, path):
    """Chemin réel sous la racine (refuse .., liens symboliques et jonctions sortants)."""
    real = (root / path).resolve()
    if not real.is_relative_to(root):
        raise SamError(403, "Chemin hors du dossier autorisé.")
    return real


def files(root, limit=3000):
    """Donne (chemin relatif, texte) des fichiers lisibles sans secret."""
    count = 0
    bytes_read = 0
    for folder, dirs, names in os.walk(root):
        dirs[:] = sorted(d for d in dirs if d.lower() not in SKIP and not d.startswith(".")
                         and not _outside_or_link(Path(folder) / d, root))
        for name in sorted(names):
            path = Path(folder) / name
            if name.startswith(".") or path.suffix.lower() not in TEXT_TYPES or SECRET_NAME.search(name):
                continue
            try:
                real = inside(root, path)
                info = real.stat()
                if path.is_symlink() or not real.is_file() or info.st_nlink > 1 or info.st_size > 200_000 or bytes_read + info.st_size > 32_000_000:
                    continue
                data = real.read_bytes()
                bytes_read += len(data)
                if b"\0" in data:
                    continue
                text = data.decode("utf-8-sig")
            except (OSError, UnicodeDecodeError, SamError):
                continue
            if "\0" in text or SECRET_TEXT.search(text):
                continue
            yield path.relative_to(root).as_posix(), text
            count += 1
            if count >= limit:
                return


def _outside_or_link(path, root):
    try:
        if path.is_symlink() or (hasattr(path, "is_junction") and path.is_junction()):
            return True
        return not path.resolve(strict=True).is_relative_to(root)
    except (OSError, RuntimeError):
        return True
