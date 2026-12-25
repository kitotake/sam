"""Voix Piper facultative : rapide, sur le processeur, sans toucher à la carte graphique."""
import io
import threading
import wave
from pathlib import Path

VOICE = "fr_FR-siwis-medium"
ROOT = Path(__file__).resolve().parents[1]


class PiperService:
    def __init__(self, model=None):
        self.model = Path(model or ROOT / "data" / "piper" / f"{VOICE}.onnx")
        self._voice = None
        self._lock = threading.Lock()

    def _load(self):
        try:
            from piper_tts import PiperVoice
        except ImportError:
            raise RuntimeError("Piper n’est pas installé. Lancez .\\install-piper.ps1.") from None
        if not self.model.is_file():
            raise RuntimeError("Voix Piper absente. Lancez .\\install-piper.ps1.")
        return PiperVoice.load(self.model)

    def synthesize(self, text):
        with self._lock:
            if self._voice is None:
                self._voice = self._load()
            output = io.BytesIO()
            with wave.open(output, "wb") as wav:
                self._voice.synthesize_wav(text, wav)
            return output.getvalue()
