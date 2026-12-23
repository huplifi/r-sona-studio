from __future__ import annotations

import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch
from typing import Any

from service.roland import (
    IDENTITY_REQUEST,
    checksum,
    dt1_message,
    parse_dt1,
    rq1_message,
    wire_to_int,
)
from service.rtmidi_transport import RtMidiTransport


IDENTITY_REPLY = [
    0xF0, 0x7E, 0x10, 0x06, 0x02, 0x41, 0x07, 0x05,
    0x00, 0x00, 0x06, 0x00, 0x00, 0x00, 0xF7,
]


class FakeMidiIn:
    def __init__(self, owner: "FakeRtMidi", **kwargs: Any):
        del kwargs
        self.owner = owner
        self.callback = None
        self.opened = False

    def get_ports(self) -> list[str]:
        return ["Unrelated", "KATANA3"]

    def ignore_types(self, **kwargs: Any) -> None:
        del kwargs

    def set_callback(self, callback: Any) -> None:
        self.callback = callback

    def cancel_callback(self) -> None:
        self.callback = None

    def open_port(self, index: int) -> None:
        self.opened = index == 1

    def close_port(self) -> None:
        self.opened = False


class FakeMidiOut:
    def __init__(self, owner: "FakeRtMidi", **kwargs: Any):
        del kwargs
        self.owner = owner
        self.opened = False

    def get_ports(self) -> list[str]:
        return ["Unrelated", "KATANA3"]

    def open_port(self, index: int) -> None:
        self.opened = index == 1

    def close_port(self) -> None:
        self.opened = False

    def send_message(self, message: list[int]) -> None:
        reply = self.owner.handle(message)
        if reply is not None and self.owner.midi_in.callback is not None:
            self.owner.midi_in.callback((reply, 0.0), None)


class FakeRtMidi:
    def __init__(self):
        self.memory: dict[int, int] = {
            wire_to_int((0x20, 0x00, 0x00, 0x00)): 0x11,
            wire_to_int((0x20, 0x00, 0x00, 0x01)): 0x22,
            wire_to_int((0x10, 0x00, 0x00, 0x00)): 0x33,
        }
        self.midi_in: FakeMidiIn
        self.midi_out: FakeMidiOut
        self.current_patch_selection = [0, 3]
        self.sent_messages: list[list[int]] = []

    def MidiIn(self, **kwargs: Any) -> FakeMidiIn:  # noqa: N802
        self.midi_in = FakeMidiIn(self, **kwargs)
        return self.midi_in

    def MidiOut(self, **kwargs: Any) -> FakeMidiOut:  # noqa: N802
        self.midi_out = FakeMidiOut(self, **kwargs)
        return self.midi_out

    def handle(self, message: list[int]) -> list[int] | None:
        self.sent_messages.append(list(message))
        if message == list(IDENTITY_REQUEST):
            return list(IDENTITY_REPLY)
        if message[6] == 0x11:
            address = tuple(message[7:11])
            size = wire_to_int(message[11:15])
            if address == (0x7F, 0x00, 0x00, 0x00):
                data = [1]
            elif address == (0x00, 0x00, 0x00, 0x00):
                data = list(self.current_patch_selection)
            else:
                base = wire_to_int(address)
                data = [self.memory.get(base + offset, 0) for offset in range(size)]
            return dt1_message(0x10, address, data)
        if message[6] == 0x12:
            address, data = parse_dt1(message, device_id=0x10)
            if address == (0x7F, 0x00, 0x01, 0x00):
                self.current_patch_selection = list(data)
                return None
            if address == (0x7F, 0x00, 0x01, 0x04):
                return dt1_message(0x10, address, data)
            if address == (0x7F, 0x01, 0x01, 0x09):
                return None
            if address == (0x7F, 0x01, 0x01, 0x0A):
                self.current_patch_selection = [0, data[1]]
                return dt1_message(0x10, address, data)
            base = wire_to_int(address)
            for offset, value in enumerate(data):
                self.memory[base + offset] = value
            return None
        raise AssertionError(f"unexpected MIDI message: {message}")


class ProtocolTests(unittest.TestCase):
    def test_messages_match_live_verified_frames(self) -> None:
        request = rq1_message(0x10, (0x7F, 0, 0, 0), 1)
        self.assertEqual(
            [
                0xF0, 0x41, 0x10, 0x01, 0x05, 0x07, 0x11,
                0x7F, 0, 0, 0, 0, 0, 0, 1, 0, 0xF7,
            ],
            request,
        )
        write = dt1_message(0x10, (0x7F, 0, 0, 1), [1])
        self.assertEqual(checksum(write[7:-2]), write[-2])
        self.assertEqual(((0x7F, 0, 0, 1), [1]), parse_dt1(write, device_id=0x10))

    def test_hotplug_across_short_lived_requests(self) -> None:
        # A fresh adapter per request must still process changes on the original
        # CoreMIDI client thread, including after a failed first connection.
        fake = FakeRtMidi()
        drains = []
        scans = []
        names = []

        def scan():
            scans.append(threading.current_thread())
            self.assertEqual(len(drains), len(scans))
            return list(names)

        def connect():
            adapter = RtMidiTransport(
                {"blocks": []}, rtmidi_module=fake,
                startup_settle_seconds=0, shutdown_settle_seconds=0,
            )
            with ThreadPoolExecutor(1) as request:
                request.submit(adapter.open).result()
            return adapter

        with (
            ThreadPoolExecutor(1) as owner,
            patch("service.rtmidi_transport._MIDI_OWNER", owner),
            patch("service.rtmidi_transport._drain_port_notifications",
                  side_effect=lambda: drains.append(threading.current_thread())),
            patch.object(FakeMidiIn, "get_ports", side_effect=scan),
        ):
            with self.assertRaisesRegex(RuntimeError, "found 0"):
                connect()
            names.extend([None, "KATANA3"])
            adapter = connect()
            try:
                self.assertTrue(fake.midi_in.opened)
                self.assertEqual(adapter.current_patch_selection, (0, 3))
            finally:
                adapter.close()
            names.append("KATANA3")
            before = len(fake.sent_messages)
            with self.assertRaisesRegex(RuntimeError, "found 2"):
                connect()
            self.assertEqual(len(fake.sent_messages), before)
            self.assertEqual(len(scans), 3)
            self.assertEqual(drains, scans)
            self.assertTrue(all(thread is scans[0] for thread in scans))

    def test_cross_platform_transport_contract_with_fake_midi(self) -> None:
        schema = {
            "blocks": [
                {"path": "PATCH%TEST", "address": "20 00 00 00", "size": 2},
                {"path": "SYSTEM%TEST", "address": "10 00 00 00", "size": 1},
            ],
            "preset_block_set": ["PATCH%TEST"],
            "system_block_set": ["SYSTEM%TEST"],
        }
        fake = FakeRtMidi()
        transport = RtMidiTransport(
            schema,
            rtmidi_module=fake,
            timeout_seconds=0.1,
            startup_settle_seconds=0,
            message_pace_seconds=0,
            shutdown_settle_seconds=0,
        )
        transport.open()
        self.assertEqual((0, 3), transport.current_patch_selection)
        self.assertIn("KATANA3", transport.device_identity)
        self.assertEqual({"PATCH%TEST": ["11", "22"]}, transport.read_current_patch())
        self.assertEqual({"SYSTEM%TEST": ["33"]}, transport.read_system_settings())

        transport.write_current_patch({"PATCH%TEST": ["44", "55"]}, ["PATCH%TEST"])
        self.assertEqual({"PATCH%TEST": ["44", "55"]}, transport.read_current_patch())

        transport.schema["preset_block_set"].append("PATCH%TEST_READONLY")
        transport._blocks["PATCH%TEST_READONLY"] = {
            "path": "PATCH%TEST_READONLY",
            "address": "20 00 00 02",
            "size": 1,
        }
        with self.assertRaisesRegex(RuntimeError, "write is not allowed"):
            transport.write_current_patch(
                {"PATCH%TEST_READONLY": ["01"]}, ["PATCH%TEST_READONLY"]
            )
        transport.schema["preset_block_set"].remove("PATCH%TEST_READONLY")
        transport._blocks.pop("PATCH%TEST_READONLY")

        self.assertEqual((0, 4), transport.select_patch_index(4))
        self.assertEqual((0, 4), transport.read_current_patch_selection())

        self.assertEqual((0, 8), transport.write_patch_memory(8))
        self.assertEqual((0, 8), transport.read_current_patch_selection())
        command_addresses = [
            parse_dt1(message, device_id=0x10)[0]
            for message in fake.sent_messages
            if len(message) > 6 and message[6] == 0x12
        ]
        self.assertIn((0x7F, 0x00, 0x01, 0x04), command_addresses)
        self.assertIn((0x7F, 0x01, 0x01, 0x09), command_addresses)
        self.assertIn((0x7F, 0x01, 0x01, 0x0A), command_addresses)
        with self.assertRaisesRegex(RuntimeError, "raw index 1..8"):
            transport.write_patch_memory(0)

        transport.close_editor_session()
        self.assertEqual({"PATCH%TEST": ["44", "55"]}, transport.read_current_patch())
        transport.close()
        self.assertFalse(fake.midi_in.opened)
        self.assertFalse(fake.midi_out.opened)


if __name__ == "__main__":
    unittest.main()
