"""Serve this machine's agent model configs to the local browser. Binds to loopback only."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path

HOST = "127.0.0.1"
PORT = 17321
HOME = Path.home()
ORIGINS = {"https://abillion.top", "http://127.0.0.1:5173", "http://localhost:5173"}
FILES = [
    (HOME / ".claude" / "settings.json", "settings.json"),
    (HOME / ".codex" / "config.toml", "config.toml"),
    (HOME / ".gemini" / ".env", "gemini.env"),
    (HOME / ".pi" / "agent" / "settings.json", "pi-settings.json"),
    (HOME / ".pi" / "agent" / "models.json", "pi-models.json"),
    (HOME / ".cline" / "data" / "settings" / "providers.json", "cline-providers.json"),
]


class Handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self) -> None:
        self._send(204, b"")

    def do_GET(self) -> None:
        if self.path.split("?", 1)[0] != "/agent-configs":
            self._send(404, b"")
            return
        files = []
        for path, name in FILES:
            try:
                files.append({"name": name, "text": path.read_text(encoding="utf-8")})
            except OSError:
                continue
        self._send(200, json.dumps({"files": files}).encode())

    def _send(self, status: int, body: bytes) -> None:
        origin = self.headers.get("Origin", "")
        self.send_response(status)
        if origin in ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt: str, *args) -> None:
        return


if __name__ == "__main__":
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
