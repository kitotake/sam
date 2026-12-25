"""Transcription locale facultative avec faster-whisper, sur le processeur."""
import io
import os
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class WhisperService:
    def __init__(self, folder=None):
        self.size = os.getenv("SAM_WHISPER_MODEL", "small")
        self.folder = Path(folder or ROOT / "data" / "whisper" / self.size)
        self._model = None
        self._lock = threading.Lock()

    @property
    def installed(self):
        try:
            import faster_whisper  # noqa: F401
        except ImportError:
            return False
        return (self.folder / "model.bin").is_file()

    def transcribe(self, audio):
        with self._lock:
            if self._model is None:
                from faster_whisper import WhisperModel
                self._model = WhisperModel(str(self.folder), device="cpu", compute_type="int8")
            segments, _ = self._model.transcribe(
                io.BytesIO(audio), language="fr", beam_size=1, vad_filter=True,
                condition_on_previous_text=False, hotwords="SAM")
            return " ".join(segment.text.strip() for segment in segments).strip()
