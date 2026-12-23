"""Loopback-only Studio shell and seekable, read-only media."""
from pathlib import Path
from urllib.parse import unquote
import mimetypes
import re

ROOT = Path(__file__).resolve().parents[1]
STUDIO = ROOT / "studio"
WEB = {".html", ".js", ".css", ".svg", ".ttf", ".woff2", ".otf", ".json", ".png", ".ico"}
MIME = {".tsl":"application/json", ".js":"text/javascript", ".wav":"audio/wav", ".mid":"audio/midi"}

def asset(path):
    path = unquote(path)
    if path.startswith("/studio/"):
        root = STUDIO
        name = path.removeprefix("/studio/")
        if path.endswith("/"):
            name += "index.html"
        if Path(name).suffix not in WEB:
            return None

    else:
        return None
    if any(p.startswith(".") or not p or "\\" in p or "\x00" in p for p in name.split("/")):
        return None
    file = (root / name).resolve()
    if not file.is_relative_to(root.resolve()) or not file.is_file():
        return None
    return file

def byte_range(header, size):
    if not header:
        return 0, size
    match = re.fullmatch(r"bytes=(\d*)-(\d*)", header.strip())
    if not match or not any(match.groups()):
        raise ValueError
    start, end = match.groups()
    if not start:
        first, stop = max(size-int(end),0), size
    else:
        first, stop = int(start), min(int(end)+1, size) if end else size
    if first >= stop:
        raise ValueError
    return first, stop

class StudioHTTP:
    def parse_request(self):
        if not super().parse_request():
            return False
        # The service controls physical hardware. Trust only our own origin.
        host = self.headers.get("Host", "").lower()
        port = self.server.server_port
        if host not in {f"{h}:{port}" for h in ("localhost","127.0.0.1","[::1]")}:
            self.send_error(403, "Use the local Studio address")
            return False
        if (self.headers.get("Origin") not in (None, "http://" + host)
           or self.headers.get("Sec-Fetch-Site") in ("cross-site","same-site")):
            self.send_error(403, "Open Studio locally")
            return False
        if self.command == "POST" and self.headers.get_content_type() != "application/json":
            self.send_error(415, "JSON required")
            return False
        return True

    def end_headers(self):
        self.send_header("Content-Security-Policy", "frame-ancestors 'self'; object-src 'none'")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Referrer-Policy","same-origin")
        super().end_headers()

    def do_HEAD(self):
        self._studio_asset(self.path.partition("?")[0])

    def _studio_asset(self,path):
        file = asset(path)
        if file is None:
            self.send_error(404)
            return
        size = file.stat().st_size
        chunk = self.headers.get("Range")
        try:
            a,b = byte_range(chunk, size)
        except ValueError:
            self.send_response(416)
            self.send_header("Content-Range",f"bytes */{size}")
            self.send_header("Content-Length","0")
            self.end_headers()
            return
        self.send_response(206 if chunk else 200)
        mime = MIME.get(file.suffix) or mimetypes.guess_type(str(file))[0] or "application/octet-stream"
        self.send_header("Content-Type",mime + ("; charset=utf-8" if mime.startswith("text/") else ""))
        self.send_header("Content-Length",str(b-a))
        self.send_header("Accept-Ranges","bytes")
        self.send_header("Cache-Control","private, no-cache")
        self.send_header("X-Content-Type-Options","nosniff")
        if chunk:
            self.send_header("Content-Range",f"bytes {a}-{b-1}/{size}")
        self.end_headers()
        if self.command == "HEAD":
            return
        try:
            with file.open("rb") as stream:
                stream.seek(a)
                while a < b:
                    data = stream.read(min(128 * 1024,b-a))
                    if not data:
                        break
                    self.wfile.write(data)
                    a += len(data)
        except (BrokenPipeError,ConnectionResetError):
            pass  # Seeking a WAV cancels the preceding transfer.
