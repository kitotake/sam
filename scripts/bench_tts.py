"""Mesure Qwen3-TTS : .\\.venv-tts\\Scripts\\python.exe scripts\\bench_tts.py [eager|sdpa]"""
import os
import sys
import time
from pathlib import Path

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
os.environ.setdefault("HF_HOME", str(root / "data" / "qwen-tts"))
import torch
from qwen_tts import Qwen3TTSModel
from backend.tts_cache import resolve_model_source

attention = sys.argv[1] if len(sys.argv) > 1 else "eager"
gpu = torch.cuda.is_available()
print("GPU :", torch.cuda.get_device_name(0) if gpu else "AUCUN, calcul sur le processeur")
if gpu:
    free, total = torch.cuda.mem_get_info()
    print(f"Mémoire vidéo libre : {free / 1e9:.1f} sur {total / 1e9:.1f} Go")
start = time.perf_counter()
model = Qwen3TTSModel.from_pretrained(
    resolve_model_source("Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice", os.environ["HF_HOME"]),
    device_map="cuda:0" if gpu else "cpu", dtype=torch.float32, attn_implementation=attention)
print(f"Chargement : {time.perf_counter() - start:.1f} s")
for text in ("Oui.", "Bonjour, je suis SAM.", "Bonjour, je suis SAM."):
    start = time.perf_counter()
    waves, rate = model.generate_custom_voice(text=text, language="French", speaker="Serena")
    spent, audio = time.perf_counter() - start, len(waves[0]) / rate
    print(f"{text} : {spent:.1f} s de calcul pour {audio:.1f} s de son")
