"""Cross-platform Katana Gen 3 transport using python-rtmidi.

The module imports python-rtmidi lazily, so the offline service and its tests
remain dependency-free.
"""

from __future__ import annotations

import importlib
import sys
import threading
import time
from collections.abc import Callable, Sequence
from concurrent.futures import ThreadPoolExecutor
from typing import Any

from .roland import (
    IDENTITY_REQUEST,
    ProtocolError,
    add_to_address,
    dt1_message,
    parse_dt1,
    parse_hex_address,
    parse_identity_reply,
    rq1_message,
)
from .transaction import TransactionError


MAX_RQ1_DATA = 128
COMMUNICATION_LEVEL_ADDRESS = (0x7F, 0x00, 0x00, 0x00)
EDITOR_MODE_ADDRESS = (0x7F, 0x00, 0x00, 0x01)
CURRENT_PATCH_ADDRESS = (0x00, 0x00, 0x00, 0x00)
PATCH_SELECT_ADDRESS = (0x7F, 0x00, 0x01, 0x00)
PATCH_WRITE_ADDRESS = (0x7F, 0x00, 0x01, 0x04)
PREVIEW_MUTE_ADDRESS = (0x7F, 0x01, 0x01, 0x09)
EXPORT_ADDRESS = (0x7F, 0x01, 0x01, 0x0A)
KATANA_100_PATCH_INDEX_RANGE = range(9)
KATANA_100_MEMORY_INDEX_RANGE = range(1, 9)


# CoreMIDI sends port-change notifications to the run loop on which the
# first client was created. HTTP request threads exit after each request.
# The executor creates its worker lazily on the first explicit Connect.
_MIDI_OWNER = (
    ThreadPoolExecutor(max_workers=1, thread_name_prefix="Katana-MIDI")
    if sys.platform == "darwin" else None
)


def _drain_port_notifications() -> None:
    """Process pending CoreMIDI endpoint changes before resolving both ports."""
    import ctypes

    cf = ctypes.CDLL("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation")
    run = cf.CFRunLoopRunInMode
    run.argtypes = [ctypes.c_void_p, ctypes.c_double, ctypes.c_bool]
    run.restype = ctypes.c_int32
    run(ctypes.c_void_p.in_dll(cf, "kCFRunLoopDefaultMode"), 0.025, False)


class TransportUnavailable(TransactionError):
    """The MIDI backend or compatible device is unavailable."""


class RtMidiTransport:
    """Serializes RQ1/DT1 traffic and implements the service transport API."""

    def __init__(
        self,
        schema: dict[str, Any],
        *,
        port_match: str = "KATANA3",
        timeout_seconds: float = 3.0,
        startup_settle_seconds: float = 0.35,
        message_pace_seconds: float = 0.005,
        shutdown_settle_seconds: float = 0.05,
        rtmidi_module: Any | None = None,
    ) -> None:
        self.schema = schema
        self.port_match = port_match
        self.timeout_seconds = timeout_seconds
        self.startup_settle_seconds = startup_settle_seconds
        self.message_pace_seconds = message_pace_seconds
        self.shutdown_settle_seconds = shutdown_settle_seconds
        self._rtmidi = rtmidi_module
        self._midi_in: Any | None = None
        self._midi_out: Any | None = None
        self._condition = threading.Condition()
        self._request_lock = threading.Lock()
        self._operation_lock = threading.RLock()
        self._messages: list[list[int]] = []
        self._device_id: int | None = None
        self._identity_reply: tuple[int, ...] | None = None
        self._editor_enabled = False
        self._input_port_name = ""
        self._output_port_name = ""

        self._blocks = {block["path"]: block for block in schema["blocks"]}

    @property
    def device_identity(self) -> str:
        if self._identity_reply is None:
            raise TransportUnavailable("Katana transport is not open")
        identity = "".join(f"{value:02X}" for value in self._identity_reply[5:-1])
        # RtMidi does not expose a cross-platform USB serial number. Supporting
        # multiple identical Katanas will require a platform-specific endpoint
        # identity extension rather than pretending this value is unique.
        return f"KATANA3:{self._input_port_name}:{self._output_port_name}:{identity}"

    @property
    def current_patch_selection(self) -> tuple[int, int] | None:
        return getattr(self, "_current_patch_selection", None)

    def open(self) -> None:
        if _MIDI_OWNER is None:
            self._open()
        else:
            _MIDI_OWNER.submit(self._open).result()

    def _open(self) -> None:
        if self._midi_in is not None or self._midi_out is not None:
            raise TransportUnavailable("Katana transport is already open")
        if self._rtmidi is None:
            try:
                self._rtmidi = importlib.import_module("rtmidi")
            except ImportError as exc:
                raise TransportUnavailable(
                    "python-rtmidi is required for device mode"
                ) from exc

        try:
            midi_in = self._rtmidi.MidiIn(
                name="Katana Local Service Input", queue_size_limit=1024
            )
            midi_out = self._rtmidi.MidiOut(name="Katana Local Service Output")
            if _MIDI_OWNER is not None:
                _drain_port_notifications()
            input_index, self._input_port_name = self._find_port(midi_in.get_ports())
            output_index, self._output_port_name = self._find_port(midi_out.get_ports())
            midi_in.ignore_types(sysex=False, timing=True, active_sense=True)
            midi_in.set_callback(self._midi_callback)
            midi_in.open_port(input_index)
            midi_out.open_port(output_index)
        except Exception as exc:
            self._close_ports(midi_in=locals().get("midi_in"), midi_out=locals().get("midi_out"))
            raise TransportUnavailable(f"unable to open KATANA3 MIDI ports: {exc}") from exc

        self._midi_in = midi_in
        self._midi_out = midi_out
        try:
            identity_message = self._exchange(
                list(IDENTITY_REQUEST), self._is_identity_reply
            )
            self._device_id, self._identity_reply = parse_identity_reply(identity_message)
            level = self._read_bytes(COMMUNICATION_LEVEL_ADDRESS, 1, editor=False)
            if level != [1]:
                raise TransportUnavailable(
                    f"unsupported editor communication level: {level[0]}"
                )
            self._ensure_editor_session()
            self.read_current_patch_selection()
        except Exception:
            self.close()
            raise

    def read_current_patch(self) -> dict[str, list[str]]:
        with self._operation_lock:
            self._ensure_editor_session()
            return self._read_block_set("preset_block_set")

    def read_system_settings(self) -> dict[str, list[str]]:
        with self._operation_lock:
            self._ensure_editor_session()
            return self._read_block_set("system_block_set")

    def read_current_patch_selection(self) -> tuple[int, int]:
        with self._operation_lock:
            self._ensure_editor_session()
            selection = self._read_bytes(CURRENT_PATCH_ADDRESS, 2, editor=False)
            self._current_patch_selection = (selection[0], selection[1])
            return self._current_patch_selection

    def select_patch_index(self, index: int) -> tuple[int, int]:
        """Recall one KATANA-100 Panel/A/B location without writing memory."""

        if isinstance(index, bool) or index not in KATANA_100_PATCH_INDEX_RANGE:
            raise TransactionError("KATANA-100 patch index must be 0..8")
        with self._operation_lock:
            self._ensure_editor_session()
            self._send(dt1_message(
                self._required_device_id(), PATCH_SELECT_ADDRESS, [0, index]
            ))
            deadline = time.monotonic() + self.timeout_seconds
            while True:
                time.sleep(0.05)
                selection = self.read_current_patch_selection()
                if selection == (0, index):
                    return selection
                if time.monotonic() >= deadline:
                    raise TransactionError(
                        f"patch selection readback did not reach raw index {index}: {selection}"
                    )

    def write_current_patch(
        self, param_set: dict[str, list[str]], changed_blocks: list[str]
    ) -> None:
        with self._operation_lock:
            self._ensure_editor_session()
            for path in changed_blocks:
                if path not in self.schema["preset_block_set"] or "READONLY" in path:
                    raise TransactionError(f"current-patch write is not allowed: {path}")
                block = self._blocks[path]
                raw = param_set.get(path)
                if not isinstance(raw, list) or len(raw) != block["size"]:
                    raise TransactionError(f"invalid block payload: {path}")
                try:
                    data = [int(value, 16) for value in raw]
                except (TypeError, ValueError) as exc:
                    raise TransactionError(f"invalid hexadecimal payload: {path}") from exc
                address = parse_hex_address(block["address"])
                for offset in range(0, len(data), MAX_RQ1_DATA):
                    chunk = data[offset : offset + MAX_RQ1_DATA]
                    self._send(dt1_message(
                        self._required_device_id(), add_to_address(address, offset), chunk
                    ))
                    # Windows Multimedia can lose a final message if the port is
                    # closed immediately; light pacing also avoids USB bursts.
                    time.sleep(self.message_pace_seconds)

    def write_patch_memory(self, index: int) -> tuple[int, int]:
        """Persist the current working tone to one KATANA-100 A/B memory.

        Tone Studio exposes Panel as write target zero.  Workbench deliberately
        excludes it from this operation: persistent writes must name one of the
        eight reviewable A/B channel destinations.
        """

        if isinstance(index, bool) or index not in KATANA_100_MEMORY_INDEX_RANGE:
            raise TransactionError(
                "KATANA-100 persistent write destination must be raw index 1..8"
            )
        with self._operation_lock:
            self._ensure_editor_session()
            self._exchange(
                dt1_message(
                    self._required_device_id(), PATCH_WRITE_ADDRESS, [0, index]
                ),
                lambda candidate: self._is_dt1_at(candidate, PATCH_WRITE_ADDRESS),
            )

            # Match Tone Studio's post-write sequence.  EXPORT acknowledges the
            # completed write, unmutes Preview, and recalls the written target.
            self._send(dt1_message(
                self._required_device_id(), PREVIEW_MUTE_ADDRESS, [1]
            ))
            self._exchange(
                dt1_message(
                    self._required_device_id(), EXPORT_ADDRESS, [0x40, index]
                ),
                lambda candidate: self._is_dt1_at(candidate, EXPORT_ADDRESS),
            )

            deadline = time.monotonic() + self.timeout_seconds
            while True:
                selection = self.read_current_patch_selection()
                if selection == (0, index):
                    return selection
                if time.monotonic() >= deadline:
                    raise TransactionError(
                        "persistent write was acknowledged but destination "
                        f"selection did not reach raw index {index}: {selection}"
                    )
                time.sleep(0.05)

    def close_editor_session(self) -> None:
        with self._operation_lock:
            if not self._editor_enabled or self._midi_out is None or self._device_id is None:
                return
            try:
                self._send(dt1_message(self._device_id, EDITOR_MODE_ADDRESS, [0]))
                time.sleep(self.shutdown_settle_seconds)
            finally:
                self._editor_enabled = False

    def close(self) -> None:
        try:
            self.close_editor_session()
        finally:
            self._close_ports(self._midi_in, self._midi_out)
            self._midi_in = None
            self._midi_out = None
            self._device_id = None
            self._identity_reply = None

    def _read_block_set(self, key: str) -> dict[str, list[str]]:
        result: dict[str, list[str]] = {}
        for path in self.schema[key]:
            block = self._blocks[path]
            data = self._read_bytes(
                parse_hex_address(block["address"]), block["size"], editor=False
            )
            result[path] = [f"{value:02X}" for value in data]
        return result

    def _read_bytes(
        self, address: Sequence[int], size: int, *, editor: bool = True
    ) -> list[int]:
        if editor:
            self._ensure_editor_session()
        result: list[int] = []
        for offset in range(0, size, MAX_RQ1_DATA):
            chunk_size = min(MAX_RQ1_DATA, size - offset)
            chunk_address = add_to_address(address, offset)
            message = rq1_message(
                self._required_device_id(), chunk_address, chunk_size
            )
            reply = self._exchange(
                message,
                lambda candidate, expected=chunk_address: self._is_dt1_at(
                    candidate, expected
                ),
            )
            reply_address, data = parse_dt1(
                reply, device_id=self._required_device_id()
            )
            if reply_address != chunk_address or len(data) != chunk_size:
                raise ProtocolError("DT1 reply has an unexpected address or size")
            result.extend(data)
        return result

    def _ensure_editor_session(self) -> None:
        if self._editor_enabled:
            return
        self._send(dt1_message(
            self._required_device_id(), EDITOR_MODE_ADDRESS, [1]
        ))
        self._editor_enabled = True
        # Tone Studio emits startup traffic after enabling editor mode. Replies
        # are address-correlated, but a short drain keeps the bounded queue tidy.
        time.sleep(self.startup_settle_seconds)
        with self._condition:
            self._messages.clear()

    def _exchange(
        self, request: list[int], predicate: Callable[[list[int]], bool]
    ) -> list[int]:
        with self._request_lock:
            with self._condition:
                self._messages.clear()
            self._send(request)
            deadline = time.monotonic() + self.timeout_seconds
            with self._condition:
                while True:
                    for index, message in enumerate(self._messages):
                        if predicate(message):
                            return self._messages.pop(index)
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        raise TransportUnavailable("timed out waiting for Katana SysEx")
                    self._condition.wait(remaining)

    def _send(self, message: list[int]) -> None:
        if self._midi_out is None:
            raise TransportUnavailable("Katana MIDI output is not open")
        try:
            self._midi_out.send_message(message)
        except Exception as exc:
            raise TransportUnavailable(f"unable to send Katana SysEx: {exc}") from exc

    def _midi_callback(self, event: Any, data: Any = None) -> None:
        del data
        try:
            message, _delta_time = event
            values = list(message)
        except Exception:
            return
        if not values or values[0] != 0xF0 or values[-1] != 0xF7:
            return
        with self._condition:
            self._messages.append(values)
            if len(self._messages) > 256:
                del self._messages[:-256]
            self._condition.notify_all()

    def _is_identity_reply(self, message: list[int]) -> bool:
        try:
            parse_identity_reply(message)
            return True
        except ProtocolError:
            return False

    def _is_dt1_at(self, message: list[int], address: Sequence[int]) -> bool:
        try:
            reply_address, _data = parse_dt1(
                message, device_id=self._required_device_id()
            )
            return reply_address == tuple(address)
        except (ProtocolError, TransportUnavailable):
            return False

    def _required_device_id(self) -> int:
        if self._device_id is None:
            raise TransportUnavailable("Katana identity has not been established")
        return self._device_id

    def _find_port(self, ports: Sequence[str | None]) -> tuple[int, str]:
        # A recently removed endpoint can have no name. Keep the original indices.
        matches = [
            (index, name) for index, name in enumerate(ports)
            if name and self.port_match in name
        ]
        if len(matches) != 1:
            raise TransportUnavailable(
                f"expected one {self.port_match} MIDI port, found {len(matches)}"
            )
        return matches[0]

    @staticmethod
    def _close_ports(midi_in: Any | None, midi_out: Any | None) -> None:
        if midi_in is not None:
            try:
                midi_in.cancel_callback()
            except Exception:
                pass
            try:
                midi_in.close_port()
            except Exception:
                pass
        if midi_out is not None:
            try:
                midi_out.close_port()
            except Exception:
                pass
