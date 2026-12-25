import threading
import asyncio
import logging
from contextlib import asynccontextmanager
import os
from pathlib import Path
from uuid import uuid4

from fastapi import Body, FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles

from .errors import SamError
from .actions import Actions, SKILLS
from . import project_commands, source_search
from .model import OllamaModel
from .personality import ROOT, build_messages
from .security import LocalOnly
from .store import Store, valid_id
from .voice import SpeechService, VOICES
from .piper_voice import PiperService
from .whisper_stt import WhisperService

logger = logging.getLogger(__name__)


def validate_history(value):
    if not isinstance(value, list) or not 1 <= len(value) <= 20:
        raise SamError(400, "Conversation invalide.")
    history = []
    for message in value:
        if not isinstance(message, dict) or message.get("role") not in ("user", "assistant"):
            raise SamError(400, "Message invalide.")
        content = message.get("content")
        limit = 20000 if message["role"] == "assistant" else 6000
        if not isinstance(content, str) or not content.strip() or len(content) > limit:
            raise SamError(400, "Message invalide.")
        history.append({"role": message["role"], "content": content.strip()})
    if history[-1]["role"] != "user":
        raise SamError(400, "Le dernier message doit venir de vous.")
    return history


def create_app(db_path=None, model=None):
    @asynccontextmanager
    async def lifespan(app):
        database = db_path or os.getenv("SAM_DB", str(ROOT / "data/sam.sqlite"))
        store = Store(database)
        actions_path = ":memory:" if str(database) == ":memory:" else Path(database).with_name("actions.sqlite")
        app.state.actions = Actions(actions_path)
        app.state.store = store
        app.state.model = model or OllamaModel()
        app.state.speech = SpeechService()
        app.state.piper = PiperService()
        app.state.whisper = WhisperService()
        try:
            yield
        finally:
            app.state.actions.close()
            app.state.speech.close()
            store.close()

    app = FastAPI(title="SAM", lifespan=lifespan)
    app.add_middleware(LocalOnly)

    @app.exception_handler(SamError)
    async def sam_error(request, exc):
        return JSONResponse(status_code=exc.status, content={"error": str(exc), **exc.details})

    @app.exception_handler(RequestValidationError)
    async def validation_error(request, exc):
        return JSONResponse(status_code=400, content={"error": "Données invalides."})

    def store(request):
        return request.app.state.store

    async def chat(body, token=""):
        if not isinstance(body, dict):
            raise SamError(400, "Conversation invalide.")
        history = validate_history(body.get("messages"))
        key = body.get("conversationId") or str(uuid4())
        if not valid_id(key):
            raise SamError(400, "Conversation invalide.")
        text = history[-1]["content"]
        command = app.state.actions.handle(text)
        if command is not None:
            db = app.state.store
            saved = db.history_enabled()
            if saved:
                db.save_exchange(key, text, command["reply"])
            return {"reply": command["reply"], "saved": saved,
                    **({"action": command["action"]} if "action" in command else {})}
        if text.startswith("/"):
            reply = await project_commands.run(app.state.model, text, token)
            return {"reply": reply[:19000], "saved": False}
        db = app.state.store
        searched_sources = bool(source_search.ASKS.search(text))
        if searched_sources:
            folder = source_search.selected_folder()
            if folder is None:
                reply = "Aucun dossier choisi. Utilise le menu natif « Dossier de notes » dans SAM."
            else:
                sources = await asyncio.to_thread(source_search.search, text, folder)
                if not sources:
                    reply = "Je n’ai rien trouvé à ce sujet dans le dossier choisi."
                else:
                    messages = build_messages(history, db.relevant(text), sources, True)
                    reply = await app.state.model.reply(messages)
                    citations = " · ".join(f"{item['path']}:{item['line']}" for item in sources)
                    reply += "\n\nSources consultées : " + citations
        else:
            messages = build_messages(history, db.relevant(text))
            reply = await app.state.model.reply(messages)
        saved = db.history_enabled()
        if saved:
            db.save_exchange(key, text, reply)
        return {"reply": reply, "saved": saved}

    @app.get("/api/status")
    async def status():
        return await app.state.model.status()

    @app.get("/api/speech/status")
    async def speech_status(request: Request):
        return {"installed": request.app.state.speech.installed, "voices": sorted(VOICES)}

    @app.get("/api/transcribe/status")
    async def transcribe_status(request: Request):
        return {"installed": request.app.state.whisper.installed}

    @app.post("/api/transcribe")
    async def transcribe(request: Request):
        if not request.headers.get("content-type", "").startswith("audio/"):
            raise SamError(415, "Format audio attendu.")
        audio = bytearray()
        async for chunk in request.stream():
            audio.extend(chunk)
            if len(audio) > 5_000_000:
                raise SamError(413, "Enregistrement trop long.")
        try:
            text = await asyncio.to_thread(request.app.state.whisper.transcribe, bytes(audio))
        except Exception as exc:
            logger.exception("Échec de la transcription")
            raise SamError(503, "Whisper n’a pas pu transcrire. " + str(exc)[:300]) from exc
        return {"text": text}

    @app.post("/api/speech")
    async def speak(request: Request, body: dict = Body(...)):
        text = body.get("text")
        voice = body.get("voice", "Serena")
        if not isinstance(text, str) or not text.strip() or len(text) > 4000:
            raise SamError(400, "Texte de lecture invalide.")
        if voice == "piper":
            try:
                audio = await asyncio.to_thread(request.app.state.piper.synthesize, text.strip())
            except Exception as exc:
                logger.exception("Échec de la synthèse Piper")
                raise SamError(503, "Piper n’a pas pu lire ce texte. " + str(exc)[:300]) from exc
            return Response(audio, media_type="audio/wav", headers={"Cache-Control": "no-store"})
        if voice not in VOICES:
            raise SamError(400, "Voix de lecture invalide.")
        try:
            cancelled = threading.Event()
            task = asyncio.create_task(request.app.state.speech.synthesize(text.strip(), voice, cancelled))
            # Une lecture arrêtée dans le navigateur ne doit plus attendre son tour.
            while not task.done():
                if await request.is_disconnected():
                    cancelled.set()
                await asyncio.wait({task}, timeout=0.2)
            audio = task.result()
        except FileNotFoundError:
            raise SamError(503, "Qwen3-TTS n’est pas installé.")
        except Exception as exc:
            logger.exception("Échec de la synthèse Qwen3-TTS")
            detail = str(exc).strip()[:300]
            message = "Qwen3-TTS n’a pas pu lire ce texte."
            if detail:
                message += " " + detail
            raise SamError(503, message) from exc
        return Response(audio, media_type="audio/wav", headers={"Cache-Control": "no-store"})

    @app.get("/api/memories")
    async def memories(request: Request):
        return store(request).memories()

    @app.post("/api/memories", status_code=201)
    async def add_memory(request: Request, body: dict = Body(...)):
        return store(request).add_memory(body.get("content"), body.get("kind", "fact"),
            body.get("topic", ""), body.get("replace", False))

    @app.put("/api/memories/{key}")
    async def update_memory(key: str, request: Request, body: dict = Body(...)):
        if not store(request).update_memory(key, body.get("content")):
            raise SamError(404, "Souvenir introuvable.")
        return {"ok": True}

    @app.delete("/api/memories/{key}")
    async def delete_memory(key: str, request: Request):
        if not store(request).remove_memory(key):
            raise SamError(404, "Souvenir introuvable.")
        return {"ok": True}

    @app.get("/api/conversations")
    async def conversations(request: Request):
        db = store(request)
        return {"enabled": db.history_enabled(), "conversations": db.conversations()}

    @app.put("/api/conversations/{key}")
    async def pin(key: str, request: Request, body: dict = Body(...)):
        if type(body.get("pinned")) is not bool:
            raise SamError(400, "Épingle invalide.")
        if not store(request).pin(key, body["pinned"]):
            raise SamError(404, "Conversation introuvable.")
        return {"ok": True}

    @app.delete("/api/conversations/{key}")
    async def delete_conversation(key: str, request: Request):
        if not store(request).remove_conversation(key):
            raise SamError(404, "Conversation introuvable.")
        return {"ok": True}

    @app.delete("/api/conversations")
    async def clear_conversations(request: Request):
        store(request).remove_conversation()
        return {"ok": True}

    @app.put("/api/history")
    async def history(request: Request, body: dict = Body(...)):
        if type(body.get("enabled")) is not bool:
            raise SamError(400, "Réglage invalide.")
        store(request).set_history(body["enabled"])
        return {"ok": True}

    @app.get("/api/skills")
    async def skills():
        return {"skills": app.state.actions.skills(), "history": app.state.actions.history()}

    @app.put("/api/skills/{key}")
    async def set_skill(key: str, body: dict = Body(...)):
        if key not in SKILLS or not isinstance(body.get("enabled"), bool):
            raise SamError(400, "Réglage invalide.")
        app.state.actions.set_skill(key, body["enabled"])
        return {"ok": True}

    @app.post("/api/actions/{key}")
    async def confirm_action(key: str, body: dict = Body(...)):
        reply = app.state.actions.confirm(key, body.get("accept") is True)
        if reply is None:
            raise SamError(404, "Cette demande a expiré. Reformulez-la.")
        return {"reply": reply}

    @app.post("/api/reminders/due")
    async def due_reminders():
        return {"reminders": app.state.actions.take_due()}

    @app.get("/api/sources/folder")
    async def source_folder(request: Request):
        folder = source_search.selected_folder()
        return {"path": str(folder) if folder else None, "available": folder is not None}

    @app.post("/api/chat")
    async def chat_http(request: Request, body: dict = Body(...)):
        return await chat(body, request.headers.get("x-sam-token", ""))

    @app.websocket("/api/chat/ws")
    async def chat_socket(socket: WebSocket):
        await socket.accept()
        try:
            while True:
                body = await socket.receive_json()
                try:
                    await socket.send_json({"type": "reply", **await chat(body, "")})
                except SamError as exc:
                    await socket.send_json({"type": "error", "status": exc.status, "error": str(exc)})
        except WebSocketDisconnect:
            pass

    @app.get("/api/transfer")
    async def export(request: Request):
        db = store(request)
        return {"version": 1, "memories": db.memories(), "conversations": db.conversations()}

    @app.post("/api/transfer/memory")
    async def import_memory(request: Request, body: dict = Body(...)):
        return {"result": store(request).import_memory(body.get("item"))}

    @app.post("/api/transfer/conversation")
    async def import_conversation(request: Request, body: dict = Body(...)):
        return {"result": store(request).import_conversation(body.get("item"), body.get("offset"), body.get("messages"))}

    dist = ROOT / "frontend/dist"
    if dist.is_dir():
        app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")
    return app


app = create_app()
