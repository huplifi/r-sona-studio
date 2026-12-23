"""Loopback tuner tests with a simulated USB audio pipe. Never access a device."""

import json
import socket
import subprocess
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from service import app, tuner


class TunerTests(unittest.TestCase):
    def setUp(self):
        self.helper = self.enterContext(patch.object(tuner, "_input_helper", return_value="/katana-input"))
        self.capture = self.enterContext(patch.object(tuner, "_capture"))
        # The stream must not block MIDI requests or access any amp state.
        self.service = self.enterContext(patch.object(app, "APP"))

    def tearDown(self):
        self.assertEqual(self.service.mock_calls, [])

    def request(self, body, origin="http://127.0.0.1:3939", cancel=False):
        data = json.dumps(body).encode()
        client, server = socket.socketpair()
        with client, server, patch.object(app.Handler, "log_message"):
            client.sendall((
                "POST /api/v1/tuner/stream HTTP/1.1\r\n"
                "Host: 127.0.0.1:3939\r\n"
                f"Origin: {origin}\r\n"
                "Content-Type: application/json\r\n"
                f"Content-Length: {len(data)}\r\n\r\n"
            ).encode() + data)
            if cancel:
                client.shutdown(socket.SHUT_WR)
            app.Handler(server, ("127.0.0.1", 0), SimpleNamespace(server_port=3939))
            server.close()
            with client.makefile("rb") as reader:
                return reader.read()

    def pipe(self):
        source, sink = socket.socketpair()
        self.addCleanup(source.close)
        self.addCleanup(sink.close)
        process = self.capture.return_value
        process.stdout = sink.makefile("rb", buffering=0)
        self.addCleanup(process.stdout.close)
        sink.close()
        return source, process

    def test_strict_channel_and_origin(self):
        invalid = [{}, {"channel": 1, "input": "default"}]
        invalid.extend({"channel": value} for value in (True, 0, 5, 2.0, None, "1"))
        for body in invalid:
            with self.subTest(body=body):
                self.assertIn(b"400 Bad Request", self.request(body))
        response = self.request({"channel": 3}, origin="https://example.org")
        self.assertIn(b"403 ", response)
        self.capture.assert_not_called()

    def test_pcm_stream_does_not_buffer_or_append_json(self):
        source, process = self.pipe()
        pcm = b"\x00\x80\xff\x7f" * 640
        source.sendall(pcm)
        source.close()
        headers, audio = self.request({"channel": 3}).split(b"\r\n\r\n", 1)
        self.capture.assert_called_once_with("/katana-input", 3)
        self.assertIn(b"200 OK", headers)
        self.assertIn(b"Content-Type: audio/x-pcm", headers)
        self.assertIn(b"Cache-Control: no-store", headers)
        self.assertIn(b"Connection: close", headers)
        self.assertEqual(pcm, audio)
        self.assertTrue(process.stdout.closed)
        process.terminate.assert_called_once()
        process.wait.assert_called_once()

    def test_no_audio_source(self):
        self.helper.return_value = None
        self.assertIn(b"tuner_unsupported", self.request({"channel": 3}))
        self.capture.assert_not_called()
        self.helper.return_value = "/katana-input"
        self.capture.side_effect = OSError("unavailable")
        self.assertIn(b"tuner_unavailable", self.request({"channel": 1}))

    @patch.object(tuner, "_LISTENERS")
    def test_all_inputs_busy(self, listeners):
        listeners.acquire.return_value = False
        self.assertIn(b"tuner_busy", self.request({"channel": 3}))
        self.capture.assert_not_called()
        listeners.release.assert_not_called()

    def test_no_initial_samples(self):
        source, process = self.pipe()
        source.close()
        response = self.request({"channel": 4})
        self.assertIn(b"503 ", response)
        self.assertIn(b"tuner_unavailable", response)
        process.wait.assert_called_once()

    @patch.object(tuner, "_START_TIMEOUT", 0.01)
    def test_stalled_start_returns_error(self):
        _, process = self.pipe()
        self.assertIn(b"tuner_unavailable", self.request({"channel": 1}))
        process.terminate.assert_called_once()
        process.wait.assert_called_once()

    @patch.object(tuner, "_FRAME_TIMEOUT", 0.01)
    def test_stall_after_start_only_ends_pcm(self):
        source, process = self.pipe()
        source.sendall(b"\x34\x12")
        _, pcm = self.request({"channel": 3}).split(b"\r\n\r\n", 1)
        self.assertEqual(pcm, b"\x34\x12")
        process.wait.assert_called_once()

    def test_stalled_capture_reaped_on_client_cancel(self):
        _, process = self.pipe()
        process.wait.side_effect = [subprocess.TimeoutExpired("audio", 0.5), 0]
        self.assertEqual(self.request({"channel": 2}, cancel=True), b"")
        self.assertTrue(process.stdout.closed)
        process.terminate.assert_called_once()
        process.kill.assert_called_once()
        self.assertEqual(process.wait.call_count, 2)


class InputTests(unittest.TestCase):
    @patch.object(tuner.subprocess, "Popen")
    def test_only_named_katana_input_and_one_channel(self, popen):
        for n in range(1, 5):
            tuner._capture("/katana-input", n)
            args = popen.call_args.args[0]
            self.assertEqual(args, ["/katana-input", str(n)])
            self.assertEqual(popen.call_args.kwargs["bufsize"], 0)
