from __future__ import annotations

import json
import unittest
from dataclasses import FrozenInstanceError

from service.device_session import (
    AmpObservation,
    CLASSIFICATIONS,
    DeviceSessionState,
    StaleComparisonError,
    SyncCheckpoint,
    compare_three_way,
    require_fresh_comparison,
)


class DeviceSessionTests(unittest.TestCase):
    SCHEMA_SHA256 = "a" * 64
    COMPATIBILITY_PROFILE = "katana-gen3-tone-studio-1.1"

    @staticmethod
    def tone(**values: int) -> dict[str, object]:
        return {
            "format": "katana-gen3-tone",
            "formatVersion": 1,
            "toneName": "Test",
            "parameters": {"PATCH%TEST": values},
        }

    def observation(
        self, document: dict[str, object], *, observation_id: str = "obs-1"
    ) -> AmpObservation:
        return AmpObservation(
            observation_id=observation_id,
            device_identity="katana-100:test",
            schema_sha256=self.SCHEMA_SHA256,
            compatibility_profile=self.COMPATIBILITY_PROFILE,
            observed_at_utc="2026-07-15T00:00:01Z",
            location="PANEL",
            session_revision=4,
            document=document,
        )

    def checkpoint(self, document: dict[str, object]) -> SyncCheckpoint:
        return SyncCheckpoint(
            checkpoint_id="checkpoint-1",
            device_identity="katana-100:test",
            schema_sha256=self.SCHEMA_SHA256,
            compatibility_profile=self.COMPATIBILITY_PROFILE,
            verified_at_utc="2026-07-15T00:00:00Z",
            draft_id="draft-1",
            draft_version=0,
            reason="detect-exact-match",
            document=document,
        )

    def test_three_way_compare_covers_all_five_classifications(self) -> None:
        checkpoint_tone = self.tone(
            unchanged=0,
            draft_only=0,
            amp_only=0,
            same_change=0,
            conflict=0,
        )
        draft = self.tone(
            unchanged=0,
            draft_only=1,
            amp_only=0,
            same_change=1,
            conflict=1,
        )
        amp = self.tone(
            unchanged=0,
            draft_only=0,
            amp_only=1,
            same_change=1,
            conflict=2,
        )

        result = compare_three_way(
            checkpoint=self.checkpoint(checkpoint_tone),
            draft_document=draft,
            draft_id="draft-1",
            draft_version=1,
            amp_live=self.observation(amp),
        )

        by_parameter = {row.parameter: row.classification for row in result.rows}
        self.assertEqual("unchanged", by_parameter["unchanged"])
        self.assertEqual("draft-only", by_parameter["draft_only"])
        self.assertEqual("amp-only", by_parameter["amp_only"])
        self.assertEqual("same-change", by_parameter["same_change"])
        self.assertEqual("conflict", by_parameter["conflict"])
        # Tone name is a real patch value and is unchanged in this fixture.
        self.assertEqual(2, result.counts["unchanged"])
        self.assertEqual(set(CLASSIFICATIONS), set(result.counts))
        self.assertEqual(3, result.draft_amp_difference_count)
        self.assertEqual(4, result.changed_since_checkpoint_count)
        self.assertTrue(result.merge_defined)
        self.assertEqual("sync-checkpoint", result.basis)

    def test_no_checkpoint_reports_difference_but_refuses_classification(self) -> None:
        draft = self.tone(gain=60, reverb=20)
        amp = self.tone(gain=61, reverb=20)

        result = compare_three_way(
            checkpoint=None,
            draft_document=draft,
            draft_id="draft-1",
            draft_version=2,
            amp_live=self.observation(amp),
        )

        self.assertEqual("none", result.basis)
        self.assertFalse(result.merge_defined)
        self.assertEqual(1, result.draft_amp_difference_count)
        self.assertIsNone(result.changed_since_checkpoint_count)
        self.assertEqual((), result.rows)
        self.assertTrue(all(count == 0 for count in result.counts.values()))

    def test_checkpoint_cannot_be_reused_for_another_or_older_draft(self) -> None:
        checkpoint = self.checkpoint(self.tone(gain=60))
        amp = self.observation(self.tone(gain=60))

        with self.assertRaisesRegex(ValueError, "different Draft"):
            compare_three_way(
                checkpoint=checkpoint,
                draft_document=self.tone(gain=61),
                draft_id="draft-2",
                draft_version=1,
                amp_live=amp,
            )

        newer_checkpoint = SyncCheckpoint(
            checkpoint_id="checkpoint-newer",
            device_identity="katana-100:test",
            schema_sha256=self.SCHEMA_SHA256,
            compatibility_profile=self.COMPATIBILITY_PROFILE,
            verified_at_utc="2026-07-15T00:00:00Z",
            draft_id="draft-1",
            draft_version=2,
            reason="preview-readback",
            document=self.tone(gain=60),
        )
        with self.assertRaisesRegex(ValueError, "newer"):
            compare_three_way(
                checkpoint=newer_checkpoint,
                draft_document=self.tone(gain=61),
                draft_id="draft-1",
                draft_version=1,
                amp_live=amp,
            )

    def test_compare_identity_binds_device_schema_session_and_location(self) -> None:
        draft = self.tone(gain=60)
        first = compare_three_way(
            checkpoint=None,
            draft_document=draft,
            draft_id="draft-1",
            draft_version=0,
            amp_live=self.observation(draft, observation_id="shared-id"),
        )
        other_device = AmpObservation(
            observation_id="shared-id",
            device_identity="katana-100:other",
            schema_sha256="b" * 64,
            compatibility_profile="katana-gen3-other-profile",
            observed_at_utc="2026-07-15T00:00:01Z",
            location="A:CH1",
            session_revision=9,
            document=draft,
        )
        second = compare_three_way(
            checkpoint=None,
            draft_document=draft,
            draft_id="draft-1",
            draft_version=0,
            amp_live=other_device,
        )

        self.assertNotEqual(first.compare_id, second.compare_id)

    def test_session_state_rejects_mixed_devices_and_unlocked_disconnect(self) -> None:
        document = self.tone(gain=60)
        amp = self.observation(document)
        other_checkpoint = SyncCheckpoint(
            checkpoint_id="checkpoint-other",
            device_identity="katana-100:other",
            schema_sha256=self.SCHEMA_SHA256,
            compatibility_profile=self.COMPATIBILITY_PROFILE,
            verified_at_utc="2026-07-15T00:00:00Z",
            draft_id="draft-1",
            draft_version=0,
            reason="detect-exact-match",
            document=document,
        )
        with self.assertRaisesRegex(ValueError, "different device"):
            DeviceSessionState(
                revision=1,
                connection="connected",
                synchronization="in_sync",
                transaction="idle",
                device_identity=None,
                amp_live=amp,
                sync_checkpoint=other_checkpoint,
                writes_locked=False,
            )
        with self.assertRaisesRegex(ValueError, "writes must remain locked"):
            DeviceSessionState(
                revision=1,
                connection="disconnected",
                synchronization="unknown",
                transaction="idle",
                device_identity="katana-100:test",
                writes_locked=False,
            )

    def test_compare_id_is_stable_for_equivalent_mapping_order(self) -> None:
        checkpoint = self.checkpoint(self.tone(gain=60, bass=50))
        amp = self.observation(self.tone(gain=60, bass=50))
        draft_a = self.tone(gain=61, bass=50)
        draft_b = {
            "toneName": "Test",
            "parameters": {"PATCH%TEST": {"bass": 50, "gain": 61}},
            "formatVersion": 1,
            "format": "katana-gen3-tone",
        }

        first = compare_three_way(
            checkpoint=checkpoint,
            draft_document=draft_a,
            draft_id="draft-1",
            draft_version=3,
            amp_live=amp,
        )
        second = compare_three_way(
            checkpoint=checkpoint,
            draft_document=draft_b,
            draft_id="draft-1",
            draft_version=3,
            amp_live=amp,
        )

        self.assertEqual(first.compare_id, second.compare_id)
        self.assertTrue(first.compare_id.startswith("cmp_"))

    def test_freshness_helper_accepts_current_and_rejects_stale_compare_id(self) -> None:
        checkpoint = self.checkpoint(self.tone(gain=60))
        amp = self.observation(self.tone(gain=60))
        original = compare_three_way(
            checkpoint=checkpoint,
            draft_document=self.tone(gain=61),
            draft_id="draft-1",
            draft_version=1,
            amp_live=amp,
        )

        accepted = require_fresh_comparison(
            original.compare_id,
            checkpoint=checkpoint,
            draft_document=self.tone(gain=61),
            draft_id="draft-1",
            draft_version=1,
            amp_live=amp,
        )
        self.assertEqual(original, accepted)

        with self.assertRaises(StaleComparisonError) as context:
            require_fresh_comparison(
                original.compare_id,
                checkpoint=checkpoint,
                draft_document=self.tone(gain=62),
                draft_id="draft-1",
                draft_version=2,
                amp_live=amp,
            )
        self.assertEqual("stale_compare", context.exception.code)
        self.assertEqual(original.compare_id, context.exception.supplied_compare_id)
        self.assertNotEqual(
            original.compare_id, context.exception.current_compare_id
        )

    def test_session_state_serializes_records_without_sharing_mutable_state(self) -> None:
        document = self.tone(gain=60)
        amp = self.observation(document)
        checkpoint = self.checkpoint(document)
        state = DeviceSessionState(
            revision=5,
            connection="connected",
            synchronization="in_sync",
            transaction="idle",
            device_identity="katana-100:test",
            amp_live=amp,
            sync_checkpoint=checkpoint,
            writes_locked=False,
        )

        serialized = state.to_dict()
        self.assertEqual(5, serialized["sessionRevision"])
        self.assertEqual("obs-1", serialized["ampLive"]["observationId"])
        self.assertEqual(
            "checkpoint-1", serialized["syncCheckpoint"]["checkpointId"]
        )
        self.assertFalse(serialized["writesLocked"])
        json.dumps(serialized)

        serialized["ampLive"]["document"]["parameters"]["PATCH%TEST"]["gain"] = 1
        self.assertEqual(
            60, amp.document["parameters"]["PATCH%TEST"]["gain"]
        )
        with self.assertRaises(FrozenInstanceError):
            state.revision = 6  # type: ignore[misc]


if __name__ == "__main__":
    unittest.main()
