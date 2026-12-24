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
        self._process = subprocess.Popen(
            [str(self.python), "-u", str(self.worker)], cwd=ROOT, env=env,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            text=True, encoding="utf-8", bufsize=1,
        )
        return self._process

    def _synthesize(self, text, voice):
        if voice not in VOICES:
            raise ValueError("Voix inconnue")
        with self._lock:
            process = self._ensure_worker()
            if process.stdin is None or process.stdout is None:
                raise RuntimeError("Worker vocal indisponible")
            process.stdin.write(json.dumps({"text": text, "voice": voice}, ensure_ascii=False) + "\n")
            process.stdin.flush()
            while True:
                line = process.stdout.readline()
                if not line:
                    code = process.poll()
                    self._process = None
                    raise RuntimeError(f"Worker vocal arrêté ({code})")
                try:
                    result = json.loads(line)
                except json.JSONDecodeError:
                    # Third-party libraries may print startup notices to stdout.
                    continue
                if isinstance(result, dict) and ("audio" in result or "error" in result):
                    break
            if "error" in result:
                raise RuntimeError(result["error"])
            import base64
            return base64.b64decode(result["audio"])

    async def synthesize(self, text, voice):
        return await asyncio.to_thread(self._synthesize, text, voice)

    def close(self):
        with self._lock:
            if self._process is not None and self._process.poll() is None:
                self._process.terminate()
                try:
                    self._process.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    self._process.kill()
            self._process = None
