"""Local USB tuner input, independent of the amplifier control session."""

import os
import select
from pathlib import Path
import tempfile
import subprocess
import sys
import threading

# Allow Studio and the standalone editor to listen concurrently.
_LISTENERS = threading.BoundedSemaphore(2)
_START_TIMEOUT = 8.0
_FRAME_TIMEOUT = 2.0


_BUILD = threading.Lock()


def _input_helper() -> str | None:
    """Build the small input-only HAL client on first use in a source checkout."""
    if sys.platform != "darwin":
        return None
    source = Path(__file__).with_name("katana_input.c")
    folder = source.parent.parent / ".runtime"
    target = folder / "katana-input"
    try:
        with _BUILD:
            if target.is_file() and target.stat().st_mtime_ns >= source.stat().st_mtime_ns:
                return str(target)
            folder.mkdir(mode=0o700, exist_ok=True)
            with tempfile.TemporaryDirectory(dir=folder) as temp:
                binary = Path(temp) / "katana-input"
                subprocess.run([
                    "/usr/bin/clang", "-std=c11", "-O2", "-framework", "CoreAudio",
                    "-framework", "CoreFoundation", str(source), "-o", str(binary),
                ], check=True, timeout=30, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL)
                os.replace(binary, target)
            return str(target)
    except (OSError, subprocess.SubprocessError):
        return None


def _capture(executable, channel):
    return subprocess.Popen(
        [executable, str(channel)],
        stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        bufsize=0,
    )


def _stream(handler, process):
    started = False
    try:
        # Watch the client as well as Core Audio. Closing the tuner must release
        # the input even during startup or after the USB cable is removed.
        while not getattr(handler.server, "studio_closing", False):
            ready, _, _ = select.select(
                [handler.connection, process.stdout], [], [],
                _FRAME_TIMEOUT if started else _START_TIMEOUT,
            )
            if handler.connection in ready:
                return
            if not ready:
                break
            pcm = process.stdout.read(2048)
            if not pcm:
                break
            if not started:
                started = True
                handler.send_response(200)
                handler.send_header("Content-Type", "audio/x-pcm")
                handler.send_header("Cache-Control", "no-store")
                handler.send_header("Connection", "close")
                handler.send_header("X-Content-Type-Options", "nosniff")
                handler.end_headers()
            handler.wfile.write(pcm)
    except OSError:
        # A cancelled fetch or closed socket must not produce a second response.
        return
    if not started:
        _unavailable(handler)


def _unavailable(handler):
    handler._json(503, {"error": {
        "code": "tuner_unavailable", "message": "KATANA3 USB audio input unavailable.",
    }})


def stream_tuner(handler, body):
    channel = body.get("channel")
    if set(body) != {"channel"} or type(channel) is not int or not 1 <= channel <= 4:
        handler._json(400, {"error": {
            "code": "invalid_request", "message": "Select a KATANA3 channel from 1 to 4.",
        }})
        return
    executable = _input_helper()
    if not executable:
        handler._json(503, {"error": {
            "code": "tuner_unsupported", "message": "Katana USB audio requires the macOS Core Audio helper.",
        }})
        return
    if getattr(handler.server, "studio_closing", False):
        _unavailable(handler)
        return
    if not _LISTENERS.acquire(timeout=0.5):
        handler._json(503, {"error": {
            "code": "tuner_busy", "message": "Close another tuner and retry.",
        }})
        return
    try:
        handler.close_connection = True
        handler.connection.settimeout(_FRAME_TIMEOUT)
        try:
            process = _capture(executable, channel)
        except OSError:
            _unavailable(handler)
            return
        try:
            _stream(handler, process)
        finally:
            process.stdout.close()
            process.terminate()
            try:
                process.wait(timeout=0.5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
    finally:
        _LISTENERS.release()
