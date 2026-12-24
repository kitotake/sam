"""Refuse les autres sites web et les noms d'hôte détournés (DNS rebinding)."""
from urllib.parse import urlsplit

from starlette.responses import JSONResponse

LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1"}


def refusal(headers):
    host = headers.get(b"host", b"").decode("latin-1").lower()
    try:
        local = urlsplit("//" + host).hostname in LOCAL_HOSTS
    except ValueError:
        local = False
    if not local:
        return "Hôte refusé."
    # Les navigateurs envoient Origin ; un programme local peut ne pas le faire.
    origin = headers.get(b"origin")
    if origin is not None:
        origin = origin.decode("latin-1").lower()
        if origin not in ("http://" + host, "https://" + host):
            return "Origine refusée."
    return None


class LocalOnly:
    """Middleware ASGI : il couvre les requêtes HTTP et les WebSocket."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] in ("http", "websocket"):
            error = refusal(dict(scope["headers"]))
            if error:
                if scope["type"] == "websocket":
                    await send({"type": "websocket.close", "code": 1008})
                else:
                    await JSONResponse({"error": error}, status_code=403)(scope, receive, send)
                return
        await self.app(scope, receive, send)
