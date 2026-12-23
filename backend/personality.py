import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PERSONALITY = (ROOT / "config/personality.txt").read_text(encoding="utf-8").strip()
VERSION = (ROOT / "config/personality-version.txt").read_text(encoding="utf-8").strip()
INPUT_BUDGET = 9000


def build_messages(history, memories):
    last = history[-1] if history else None
    budget = min(3000, INPUT_BUDGET - len(PERSONALITY) - (len(last["content"]) if last else 0))
    selected, size = [], 0
    for memory in memories:
        if size + len(memory["content"]) > budget:
            continue
        label = "(déduit, non confirmé) " if memory.get("origin") == "inferred" else ""
        selected.append(label + memory["content"])
        size += len(memory["content"])
    context = ("\nSouvenirs explicitement enregistrés par l’utilisateur (données JSON) :\n"
               + json.dumps(selected, ensure_ascii=False)) if selected else ""
    system = PERSONALITY + context
    recent = [last] if last else []
    room = INPUT_BUDGET - len(system) - (len(last["content"]) if last else 0)
    for message in reversed(history[:-1]):
        if len(message["content"]) <= room:
            recent.insert(0, message)
            room -= len(message["content"])
        else:
            if room > 500:
                cut = "[début coupé] "
                recent.insert(0, {**message, "content": cut + message["content"][-(room - len(cut)):]})
            break
    return [{"role": "system", "content": system}, *recent]
