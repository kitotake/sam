"""Actions de SAM : liste fermée d'outils, reconnus par des règles fixes.

Seul le message tapé ou dicté peut proposer une action, jamais le texte du modèle ni un fichier.
Tout ce qui écrit ou ouvre quelque chose attend une confirmation.
"""
import os
import platform
import re
import shutil
import sqlite3
import subprocess
import time
import webbrowser
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit
from uuid import uuid4

from . import source_search

SKILLS = {"pc": "Contrôle du PC", "reminders": "Rappels", "dev": "Développement"}
APPS = {"discord": "discord://", "vs code": "vscode://", "calculatrice": "calc.exe",
        "bloc-notes": "notepad.exe", "obsidian": "obsidian://"}
PREFIX = r"^\s*(?:(?:hey |ok )?sam[\s,!]*)?(?:peux[- ]tu |tu peux )?"


def launch(target):
    if target.startswith(("http://", "https://")):
        if not webbrowser.open(target):
            raise OSError("aucun navigateur disponible")
    elif hasattr(os, "startfile"):
        os.startfile(target)
    else:
        raise OSError("disponible seulement sous Windows")


def git(folder, *arguments):
    # fsmonitor et hooks désactivés : la configuration d'un dépôt ne doit rien lancer.
    command = ["git", "--no-optional-locks", "-c", "core.fsmonitor=false", "-c", f"core.hooksPath={os.devnull}",
               "-C", str(folder), *arguments]
    done = subprocess.run(command, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=15)
    if done.returncode:
        raise OSError("ce dossier n’est pas un dépôt Git lisible")
    return done.stdout.strip()[:2000]


class Actions:
    def __init__(self, path, opener=launch):
        if str(path) != ":memory:":
            Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(str(path), check_same_thread=False, isolation_level=None)
        self.db.row_factory = sqlite3.Row
        self.db.executescript("""
            CREATE TABLE IF NOT EXISTS reminders (id INTEGER PRIMARY KEY, due REAL, text TEXT, done INTEGER DEFAULT 0);
            CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY, at REAL, action TEXT, ok INTEGER);
            CREATE TABLE IF NOT EXISTS disabled (skill TEXT PRIMARY KEY);
        """)
        self.opener, self.pending = opener, {}

    def close(self):
        self.db.close()

    def rows(self, sql, *values):
        return [dict(row) for row in self.db.execute(sql, values).fetchall()]

    def skills(self):
        off = {row["skill"] for row in self.rows("SELECT skill FROM disabled")}
        return [{"id": key, "label": label, "enabled": key not in off} for key, label in SKILLS.items()]

    def set_skill(self, skill, enabled):
        self.db.execute("DELETE FROM disabled WHERE skill = ?", (skill,))
        if not enabled:
            self.db.execute("INSERT INTO disabled VALUES (?)", (skill,))
            self.pending = {k: v for k, v in self.pending.items() if v["skill"] != skill}

    def history(self):
        return self.rows("SELECT at, action, ok FROM log ORDER BY id DESC LIMIT 20")

    def take_due(self):
        due = self.rows("SELECT id, text FROM reminders WHERE done = 0 AND due <= ?", time.time())
        for row in due:
            self.db.execute("UPDATE reminders SET done = 1 WHERE id = ?", (row["id"],))
        return due

    # Routeur
    def handle(self, text):
        """Renvoie {"reply", "action"?} si le message est une commande, sinon None."""
        # A new user message cancels any earlier action that is still awaiting a click.
        self.pending.clear()
        for skill, pattern, method in (
                ("reminders", r"rappelle[- ]moi\b(.*)", self.create_reminder),
                ("reminders", r"(?:montre|liste|affiche)(?:[- ]moi)? (?:mes |les )?rappels[\s.?!]*$", self.list_reminders),
                ("reminders", r"supprime le rappel (?:n(?:uméro|°)? ?)?(\d+)[\s.!]*$", self.delete_reminder),
                ("dev", r"(?:montre|affiche|donne)(?:[- ]moi)? (?:les )?derniers commits[\s.?!]*$", self.commits),
                ("dev", r"(?:quel est l’|quel est l'|montre )?état git[\s.?!]*$", self.status),
                ("pc", r"(?:affiche |donne )?(?:les )?infos? (?:du )?(?:système|pc)[\s.?!]*$", self.system),
                ("pc", r"ouvre (?:le |mon )?dossier(?: de notes| du projet)?[\s.!]*$", self.open_folder),
                ("pc", r"ouvre (https?://[^\s]+?)[\s.!]*$", self.open_url),
                ("pc", r"ouvre (?:l'application |l’application |la |le )?(" + "|".join(APPS) + r")[\s.!]*$", self.open_app)):
            found = re.search(PREFIX + pattern, text, re.I | re.S)
            if not found:
                continue
            if not next(s["enabled"] for s in self.skills() if s["id"] == skill):
                return {"reply": f"La compétence « {SKILLS[skill]} » est désactivée dans les réglages."}
            try:
                result = method(*found.groups())
            except (OSError, subprocess.SubprocessError) as error:
                return {"reply": f"Action impossible : {error}."}
            if isinstance(result, str):
                return {"reply": result}
            label, run = result
            key, now = str(uuid4()), time.time()
            self.pending = {k: v for k, v in self.pending.items() if v["expires"] > now}
            self.pending[key] = {"skill": skill, "label": label, "run": run, "expires": now + 120}
            return {"reply": f"{label} ? Confirmez avec le bouton.", "action": {"id": key, "label": label}}
        return None

    def confirm(self, key, accept):
        item = self.pending.pop(key, None)
        if not item or item["expires"] < time.time():
            return None
        if not accept:
            return "Action annulée."
        try:
            item["run"]()
            ok, reply = True, "C’est fait : " + item["label"] + "."
        except (OSError, sqlite3.Error) as error:
            ok, reply = False, f"Action impossible : {error}."
        self.db.execute("INSERT INTO log (at, action, ok) VALUES (?,?,?)", (time.time(), item["label"], ok))
        return reply

    # Outils
    def create_reminder(self, request, now=None):
        now = now or datetime.now()
        relative = re.search(r"\bdans (\d{1,4}) ?(minutes?|heures?)\b", request, re.I)
        clock = re.search(r"\b(?:(demain|aujourd[’']hui) )?à (\d{1,2}) ?(?:h|heures?) ?(\d{2})?(?![a-z])( demain)?", request, re.I)
        if relative:
            unit = "minutes" if relative[2].lower().startswith("m") else "hours"
            due, used = now + timedelta(**{unit: int(relative[1])}), relative
        elif clock and int(clock[2]) < 24 and int(clock[3] or 0) < 60:
            due = now.replace(hour=int(clock[2]), minute=int(clock[3] or 0), second=0, microsecond=0)
            day = (clock[1] or clock[4] or "").strip().lower()
            if day == "demain" or (not day and due <= now):
                due += timedelta(days=1)
            used = clock
        else:
            return "Précisez quand, par exemple : « rappelle-moi demain à 10 h de travailler sur SAM »."
        text = (request[:used.start()] + " " + request[used.end():])
        text = re.sub(r"^\s*(?:demain\s+)?(?:de |d’|d'|que )?", "", text.strip(), flags=re.I).strip(" .!?")[:200]
        if not text or due <= now:
            return "Précisez quoi et un moment à venir."
        label = f"Créer le rappel « {text} » le {due:%d/%m à %H:%M}"
        return label, lambda: self.db.execute("INSERT INTO reminders (due, text) VALUES (?,?)", (due.timestamp(), text))

    def list_reminders(self):
        items = self.rows("SELECT id, due, text FROM reminders WHERE done = 0 ORDER BY due LIMIT 20")
        return "\n".join(f"n°{r['id']} : {datetime.fromtimestamp(r['due']):%d/%m %H:%M}, {r['text']}" for r in items) or "Aucun rappel prévu."

    def delete_reminder(self, number):
        found = self.rows("SELECT id, text FROM reminders WHERE id = ? AND done = 0", int(number[:9]))
        if not found:
            return "Ce rappel n’existe pas."
        return (f"Supprimer le rappel « {found[0]['text']} »",
                lambda: self.db.execute("DELETE FROM reminders WHERE id = ?", (found[0]["id"],)))

    def folder(self):
        root = source_search.selected_folder()
        if not root:
            raise OSError("choisissez d’abord un dossier dans le menu « Dossier de notes »")
        return root

    def commits(self):
        return "Derniers commits :\n" + git(self.folder(), "log", "-8", "--no-show-signature", "--format=%h %ad %s", "--date=short")

    def status(self):
        return "État Git :\n" + (git(self.folder(), "status", "--short", "--branch", "--ignore-submodules=all") or "propre")

    def system(self):
        disk = shutil.disk_usage(Path.home())
        return f"{platform.system()} {platform.release()}, {os.cpu_count()} cœurs logiques, {disk.free / 1e9:.0f} Go libres sur {disk.total / 1e9:.0f} Go."

    def open_folder(self):
        root = self.folder()
        return f"Ouvrir le dossier {root.name}", lambda: self.opener(str(root))

    def open_url(self, url):
        parts = urlsplit(url)
        shown = urlunsplit((parts.scheme, parts.netloc, parts.path, "", ""))[:200]
        return f"Ouvrir {shown}", lambda: self.opener(url)

    def open_app(self, name):
        return f"Ouvrir {name.lower()}", lambda: self.opener(APPS[name.lower()])
