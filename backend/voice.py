import asyncio
import json
import os
import subprocess
import threading

from .personality import ROOT

VOICES = {"Serena", "Vivian", "Uncle_Fu", "Dylan", "Eric", "Ryan", "Aiden", "Ono_Anna", "Sohee"}


class SpeechService:
    def __init__(self):
        self.worker = ROOT / "backend" / "qwen_tts_worker.py"
        self.python = ROOT / ".venv-tts" / "Scripts" / "python.exe"
        self.cache = ROOT / "data" / "qwen-tts"
        self._process = None
        self._lock = threading.Lock()
        # Large, car le premier appel peut télécharger le modèle.
        self.timeout = float(os.getenv("SAM_TTS_TIMEOUT", "900"))

    @property
    def installed(self):
        return self.python.is_file() and self.worker.is_file()

    def _ensure_worker(self):
        if self._process is not None and self._process.poll() is None:
            return self._process
        if not self.installed:
            raise FileNotFoundError("Qwen3-TTS is not installed")
        env = os.environ.copy()
        env["HF_HOME"] = str(self.cache)
        env["HF_HUB_DISABLE_XET"] = "1"
        # Le worker reçoit du JSON UTF-8 même si Windows utilise cp1252 par défaut.
        env["PYTHONUTF8"] = "1"
        self._process = subprocess.Popen(
            [str(self.python), "-u", str(self.worker)], cwd=ROOT, env=env,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            text=True, encoding="utf-8", errors="replace", bufsize=1,
        )
        return self._process

    def _synthesize(self, text, voice, cancelled):
        if voice not in VOICES:
            raise ValueError("Voix inconnue")
        with self._lock:
            if cancelled.is_set():
                raise RuntimeError("Lecture abandonnée")
            process = self._ensure_worker()
            if process.stdin is None or process.stdout is None:
                raise RuntimeError("Worker vocal indisponible")
            # Au-delà du délai, on tue le worker : la lecture de sortie se débloque.
            watchdog = threading.Timer(self.timeout, process.kill)
            watchdog.start()
            diagnostics = []
            try:
                process.stdin.write(json.dumps({"text": text, "voice": voice}, ensure_ascii=False) + "\n")
                process.stdin.flush()
                while True:
                    line = process.stdout.readline()
                    if not line:
                        self._process = None
                        detail = "\n".join(diagnostics[-20:])
                        message = "Worker vocal arrêté ou trop lent"
                        if detail:
                            message += ":\n" + detail
                        raise RuntimeError(message)
                    try:
                        result = json.loads(line)
                    except json.JSONDecodeError:
                        # Garder les derniers diagnostics de Qwen, au lieu de les jeter.
                        message = line.strip()
                        if message:
                            diagnostics.append(message[:1000])
                        continue
                    if isinstance(result, dict) and ("audio" in result or "error" in result):
                        break
            finally:
                watchdog.cancel()
            if "error" in result:
                raise RuntimeError(result["error"])
            import base64
            return base64.b64decode(result["audio"])

    async def synthesize(self, text, voice, cancelled=None):
        return await asyncio.to_thread(self._synthesize, text, voice, cancelled or threading.Event())

    def close(self):
        # Sans attendre le verrou : une génération en cours ne doit pas bloquer la fermeture.
        process, self._process = self._process, None
        if process is not None and process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=3)
            except subprocess.TimeoutExpired:
                process.kill()
