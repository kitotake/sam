"""Bounded, read-only search in the folder selected by SAM's native menu."""
import os
import re
import unicodedata
from pathlib import Path

from .personality import ROOT

CONFIG = Path(os.getenv("SAM_HOME", str(ROOT))).expanduser() / "data" / "source-folder.txt"
ASKS = re.compile(r"\b(?:cherche|recherche|trouve)\b.*\b(?:mes notes|mon projet|mes fichiers)\b", re.I | re.S)
TEXT_EXTENSIONS = {
    ".md", ".markdown", ".mdx", ".txt", ".rst", ".py", ".ps1", ".sh", ".bat", ".cmd",
    ".js", ".jsx", ".ts", ".tsx", ".json", ".toml", ".yaml", ".yml", ".ini", ".cfg",
    ".html", ".css", ".scss", ".sql", ".xml", ".rs", ".mjs",
}
SKIP_DIRECTORIES = {
    ".git", ".obsidian", ".ssh", ".aws", ".codex", ".venv", "venv", "env", "node_modules",
    "__pycache__", ".pytest_cache", "dist", "build", "target",
}
SENSITIVE_NAME = re.compile(
    r"(?i)(?:^|[_.-])(?:id_rsa|id_ed25519|credentials?|passwords?|passwd|secrets?|tokens?|keys?|"
    r"api[_-]?keys?|access[_-]?keys?|private[_-]?keys?)(?:[_.-]|$)"
)
SECRET_ASSIGNMENT = re.compile(
    r"(?i)\b[^\s:=]*(?:api[_-]?key|access[_-]?key|client[_-]?secret|secret|password|passwd|token|private[_-]?key)"
    r"[^\s:=]*\s*[:=]\s*[^\r\n]+"
)
SECRET_MATERIAL = re.compile(r"(?i)(?:BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY|AKIA[0-9A-Z]{16}|(?:gh[pousr]|github_pat)_[A-Za-z0-9_]{20,})")
PRIVATE_KEY_END = re.compile(r"(?i)END (?:RSA |EC |OPENSSH )?PRIVATE KEY")
STOP_WORDS = set("""
    a ai au aux avec ce ces dans de des du elle en et eux il je la le les leur lui ma mais me meme mes moi
    mon ne nos notre nous on ou par pas pour qu que qui sa se ses son sur ta te tes ton tu un une vos votre
    vous y comment cherche chercher cherches recherche trouve trouver notes note fichiers fichier documents
    document projet projets dossier readme installer code information informations question sujet propos
    est sont etait quel quelle quels quelles quoi pourquoi quand
""".split())
MAX_FILES = 3000
MAX_FILE_BYTES = 500_000
MAX_SCAN_BYTES = 32_000_000
MAX_RESULTS = 3
MAX_SNIPPET_CHARS = 760


def _words(value: str) -> list[str]:
    normalized = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode("ascii").lower()
    return re.findall(r"[a-z0-9]+", normalized)


def _terms(value: str) -> set[str]:
    # Keep distinctive words and use a short prefix for inflection variants.
    return {word[:6] for word in _words(value) if len(word) >= 4 and word not in STOP_WORDS}


def selected_folder() -> Path | None:
    try:
        value = CONFIG.read_text(encoding="utf-8").strip()
        if not value:
            return None
        folder = Path(value).expanduser().resolve(strict=True)
        if not folder.is_dir() or folder.name.lower() in SKIP_DIRECTORIES or folder.name.lower().startswith(".env"):
            return None
        return folder
    except (OSError, RuntimeError, ValueError):
        return None


def _outside_or_link(path: Path, root: Path) -> bool:
    try:
        if path.is_symlink() or (hasattr(path, "is_junction") and path.is_junction()):
            return True
        return not path.resolve(strict=True).is_relative_to(root)
    except (OSError, RuntimeError):
        return True


def _safe_lines(content: str) -> list[str]:
    lines: list[str] = []
    in_private_key = False
    for line in content.splitlines():
        if re.search(r"(?i)BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY", line):
            in_private_key = True
        if in_private_key or SECRET_MATERIAL.search(line) or SECRET_ASSIGNMENT.search(line):
            lines.append("[contenu sensible masqué]")
            if PRIVATE_KEY_END.search(line):
                in_private_key = False
        else:
            lines.append(line)
    return lines


def _snippet(lines: list[str], start: int, end: int) -> str:
    text = "\n".join(lines[start:end]).strip()
    if len(text) > MAX_SNIPPET_CHARS:
        text = text[:MAX_SNIPPET_CHARS].rsplit(" ", 1)[0] + "…"
    return text


def search(query: str, root: Path | None, limit: int = MAX_RESULTS) -> list[dict[str, str | int]]:
    if root is None:
        return []
    try:
        root = Path(root).resolve(strict=True)
    except (OSError, RuntimeError):
        return []
    if not root.is_dir():
        return []
    wanted = _terms(query)
    if not wanted:
        return []

    matches: list[tuple[int, dict[str, str | int]]] = []
    examined = 0
    bytes_read = 0
    stop = False
    for current, directory_names, file_names in os.walk(root, topdown=True, followlinks=False, onerror=lambda _error: None):
        current_path = Path(current)
        directory_names[:] = sorted(
            name for name in directory_names
            if not name.startswith(".") and name.lower() not in SKIP_DIRECTORIES
            and not SENSITIVE_NAME.search(name) and not _outside_or_link(current_path / name, root)
        )
        for name in sorted(file_names):
            candidate = current_path / name
            if (name.startswith(".") or candidate.suffix.lower() not in TEXT_EXTENSIONS
                    or SENSITIVE_NAME.search(name) or _outside_or_link(candidate, root)):
                continue
            examined += 1
            if examined > MAX_FILES:
                stop = True
                break
            try:
                resolved = candidate.resolve(strict=True)
                if not resolved.is_relative_to(root):
                    continue
                info = resolved.stat()
                if not resolved.is_file() or info.st_nlink > 1 or info.st_size > MAX_FILE_BYTES or bytes_read + info.st_size > MAX_SCAN_BYTES:
                    continue
                data = resolved.read_bytes()
            except (OSError, RuntimeError, ValueError):
                continue
            bytes_read += len(data)
            if b"\x00" in data:
                continue
            try:
                content = data.decode("utf-8-sig")
            except UnicodeDecodeError:
                continue
            if not content.strip():
                continue

            relative = resolved.relative_to(root).as_posix()
            lines = _safe_lines(content)
            for start in range(0, len(lines), 4):
                end = min(len(lines), start + 8)
                excerpt = _snippet(lines, start, end)
                # Generic words such as “code” and “projet” cannot satisfy a distinctive query.
                # Every remaining query term must occur in the same returned passage.
                present = _terms(excerpt)
                if excerpt and wanted <= present:
                    score = sum(1 for word in wanted if word in present)
                    matches.append((score, {"path": relative, "line": start + 1, "excerpt": excerpt}))
                    break
        if stop:
            break

    matches.sort(key=lambda result: (-result[0], str(result[1]["path"])))
    return [result for _score, result in matches[:max(0, min(limit, MAX_RESULTS))]]