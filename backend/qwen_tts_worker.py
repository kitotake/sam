import base64
import io
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.tts_cache import resolve_model_source

import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

MODEL_ID = "Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice"
model = None


def get_model():
    global model
    if model is None:
        device = "cuda:0" if torch.cuda.is_available() else "cpu"
        model = Qwen3TTSModel.from_pretrained(
            resolve_model_source(MODEL_ID, os.getenv("HF_HOME")),
            device_map=device,
            # Float32 avoids invalid sampling probabilities on GTX 16 series cards.
            dtype=torch.float32,
            attn_implementation="eager",
        )
    return model


for line in sys.stdin:
    try:
        request = json.loads(line)
        text = request["text"]
        voice = request["voice"]
        if voice not in {"Serena", "Vivian", "Uncle_Fu", "Dylan", "Eric", "Ryan", "Aiden", "Ono_Anna", "Sohee"}:
            raise ValueError("Voix inconnue")
        waves, sample_rate = get_model().generate_custom_voice(
            text=text,
            language="French",
            speaker=voice,
            instruct="Parle en français de France avec une voix chaleureuse, naturelle et clairement articulée.",
        )
        output = io.BytesIO()
        sf.write(output, waves[0], sample_rate, format="WAV", subtype="PCM_16")
        response = {"audio": base64.b64encode(output.getvalue()).decode("ascii")}
    except Exception as error:
        response = {"error": str(error)[:500]}
    print(json.dumps(response, ensure_ascii=False), flush=True)
