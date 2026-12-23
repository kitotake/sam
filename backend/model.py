import os
import httpx
from .errors import SamError

DEFAULT_MODEL = "qwen3:4b-instruct-2507-q4_K_M"


class OllamaModel:
    def __init__(self, mode=None, model=None, base_url=None, transport=None):
        self.mode = mode or os.getenv("SAM_MODE", "ollama")
        self.model = model or os.getenv("SAM_MODEL", DEFAULT_MODEL)
        self.base_url = base_url or os.getenv("SAM_OLLAMA_URL", "http://127.0.0.1:11434")
        self.transport = transport
        if self.mode not in ("demo", "ollama"):
            raise ValueError("Mode SAM inconnu.")

    async def status(self):
        if self.mode == "demo":
            return {"mode": self.mode, "model": self.model, "ready": True, "label": "Démonstration"}
        try:
            async with httpx.AsyncClient(base_url=self.base_url, timeout=3.5, transport=self.transport) as client:
                response = await client.get("/api/tags")
                response.raise_for_status()
                models = response.json().get("models", [])
            expected = self.model if ":" in self.model else self.model + ":latest"
            ready = any(self.model in (m.get("name"), m.get("model")) or expected in (m.get("name"), m.get("model")) for m in models)
            return {"mode": self.mode, "model": self.model, "ready": ready,
                    "label": "Modèle local prêt" if ready else "Modèle absent"}
        except (httpx.HTTPError, ValueError, TypeError, AttributeError):
            return {"mode": self.mode, "model": self.model, "ready": False, "label": "Ollama indisponible"}

    async def reply(self, messages):
        if self.mode == "demo":
            last = messages[-1]["content"].strip().lower() if messages else ""
            if last.strip(" !?.") in ("salut", "bonjour", "coucou", "hello"):
                return "Salut ! Je suis SAM. Que souhaites-tu explorer aujourd’hui ?"
            return "Je fonctionne en mode démonstration. Connecte un modèle Ollama pour une réponse générée."
        try:
            async with httpx.AsyncClient(base_url=self.base_url, timeout=180, transport=self.transport) as client:
                response = await client.post("/api/chat", json={"model": self.model, "messages": messages,
                    "stream": False, "think": False, "options": {"num_ctx": 4096}})
        except httpx.TimeoutException as exc:
            raise SamError(504, "Le modèle local met trop de temps à répondre.") from exc
        except httpx.HTTPError as exc:
            raise SamError(503, "Ollama ne répond pas. Vérifie que le moteur local est démarré.") from exc
        if not response.is_success:
            raise SamError(502, "Le modèle local est indisponible. Vérifie son installation dans Ollama.")
        try:
            content = response.json()["message"]["content"]
            if not isinstance(content, str) or not content.strip():
                raise ValueError()
        except (ValueError, KeyError, TypeError) as exc:
            raise SamError(502, "Le modèle a renvoyé une réponse vide ou illisible.") from exc
        return content.strip()
