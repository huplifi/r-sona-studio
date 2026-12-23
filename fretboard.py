"""Loopback-only Fretboard mode. Does not initialize the amplifier service."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote

from service.studio import StudioHTTP


class Fretboard(StudioHTTP, BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.partition("?")[0]
        if path == "/":
            self.send_response(302)
            self.send_header("Location", "/studio/fretboard/")
            self.end_headers()
        elif unquote(path).startswith("/studio/"):
            self._studio_asset(path)
        else:
            self.send_error(404)

    do_HEAD = do_GET


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), Fretboard) as server:
        print(f"http://127.0.0.1:{server.server_port}/studio/fretboard/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
