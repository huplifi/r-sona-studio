"""Pure Roland/BOSS SysEx framing used by every device transport."""

from __future__ import annotations

from collections.abc import Sequence


MODEL_ID = (0x01, 0x05, 0x07)
IDENTITY_REQUEST = (0xF0, 0x7E, 0x7F, 0x06, 0x01, 0xF7)
RQ1 = 0x11
DT1 = 0x12


class ProtocolError(ValueError):
    """A MIDI message violates the Katana Gen 3 protocol contract."""


def require_7bit(values: Sequence[int], label: str) -> None:
    if any(not isinstance(value, int) or value < 0 or value > 0x7F for value in values):
        raise ProtocolError(f"{label} must contain only 7-bit bytes")


def checksum(values: Sequence[int]) -> int:
    require_7bit(values, "checksum input")
    return (128 - (sum(values) % 128)) & 0x7F


def int_to_wire(value: int) -> tuple[int, int, int, int]:
    if value < 0 or value >= 128**4:
        raise ProtocolError(f"28-bit value is out of range: {value}")
    return (
        (value >> 21) & 0x7F,
        (value >> 14) & 0x7F,
        (value >> 7) & 0x7F,
        value & 0x7F,
    )


def wire_to_int(values: Sequence[int]) -> int:
    if len(values) != 4:
        raise ProtocolError("a Roland address must contain four bytes")
    require_7bit(values, "address")
    result = 0
    for value in values:
        result = (result * 128) + value
    return result


def add_to_address(address: Sequence[int], offset: int) -> tuple[int, int, int, int]:
    return int_to_wire(wire_to_int(address) + offset)


def rq1_message(device_id: int, address: Sequence[int], size: int) -> list[int]:
    require_7bit([device_id], "device ID")
    if size <= 0:
        raise ProtocolError("RQ1 size must be positive")
    address_wire = tuple(address)
    if len(address_wire) != 4:
        raise ProtocolError("RQ1 address must contain four bytes")
    require_7bit(address_wire, "RQ1 address")
    body = [*address_wire, *int_to_wire(size)]
    return [0xF0, 0x41, device_id, *MODEL_ID, RQ1, *body, checksum(body), 0xF7]


def dt1_message(
    device_id: int, address: Sequence[int], data: Sequence[int]
) -> list[int]:
    require_7bit([device_id], "device ID")
    address_wire = tuple(address)
    if len(address_wire) != 4:
        raise ProtocolError("DT1 address must contain four bytes")
    if not data:
        raise ProtocolError("DT1 data must not be empty")
    require_7bit(address_wire, "DT1 address")
    require_7bit(data, "DT1 data")
    body = [*address_wire, *data]
    return [0xF0, 0x41, device_id, *MODEL_ID, DT1, *body, checksum(body), 0xF7]


def parse_dt1(
    message: Sequence[int], *, device_id: int | None = None
) -> tuple[tuple[int, int, int, int], list[int]]:
    values = list(message)
    if len(values) < 13 or values[0] != 0xF0 or values[-1] != 0xF7:
        raise ProtocolError("message is not a complete DT1 SysEx frame")
    if values[1] != 0x41 or tuple(values[3:6]) != MODEL_ID or values[6] != DT1:
        raise ProtocolError("message is not a Katana Gen 3 DT1 frame")
    if device_id is not None and values[2] != device_id:
        raise ProtocolError("DT1 reply belongs to a different device ID")
    require_7bit(values[2:-1], "DT1 payload")
    if values[-2] != checksum(values[7:-2]):
        raise ProtocolError("DT1 checksum mismatch")
    return tuple(values[7:11]), values[11:-2]  # type: ignore[return-value]


def parse_identity_reply(message: Sequence[int]) -> tuple[int, tuple[int, ...]]:
    values = list(message)
    expected = [0xF0, 0x7E]
    if (
        len(values) < 15
        or values[:2] != expected
        or values[3:10] != [0x06, 0x02, 0x41, 0x07, 0x05, 0x00, 0x00]
        or values[-1] != 0xF7
    ):
        raise ProtocolError("identity reply is not from a Katana Gen 3")
    require_7bit(values[2:-1], "identity reply")
    return values[2], tuple(values)


def parse_hex_address(value: str) -> tuple[int, int, int, int]:
    try:
        result = tuple(int(part, 16) for part in value.split())
    except ValueError as exc:
        raise ProtocolError(f"invalid address: {value}") from exc
    if len(result) != 4:
        raise ProtocolError(f"invalid address: {value}")
    require_7bit(result, "address")
    return result  # type: ignore[return-value]
