"""Preset trials use a temporary library and a simulated amp only."""

import copy
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from service import app
from service.transaction import MockTransport, TransactionError
from service.workbench import WorkbenchError


def identity(draft):
    return {"draftId": draft["draftId"], "expectedVersion": draft["version"]}


class ToneTrialTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        self.amp = MockTransport({})
        self.service = app.Application(
            self.amp, device_identity="simulated", journal_path=root / "preview.json",
            master_library_root=root / "tones", channel_write_backup_root=root / "backups",
            effect_metadata_path=root / "effects.json", effect_asset_root=root / "assets",
        )
        self.draft = self.service.begin_studio()
        self.base = self.draft["document"]
        self.first = dict(self.base, toneName="First")
        self.next = dict(self.base, toneName="Next")
        self.original = app.preset_tool.tone_to_param_set(self.base, self.service.schema)
        self.amp.param_set = copy.deepcopy(self.original)
        self.request = dict(identity(self.draft), document=self.next, patchIndex=0)

    def post(self, path, body):
        handler = app.Handler.__new__(app.Handler)
        handler.path = "/api/v1/" + path
        handler._json = Mock()
        with patch.object(app, "APP", self.service):
            handler._post_json(body)
        status, response = handler._json.call_args.args
        self.assertEqual(status, 200, response.get("error"))
        return response

    def begin(self):
        return self.service.begin_preview(self.base, self.first)["transactionId"]

    def edit(self, draft):
        return self.service.edit_workbench(dict(
            identity(draft), block="PATCH%AMP", parameter="PRMID_PATCH_AMP_GAIN", value=41,
        ))

    def test_try_tsl_and_json_without_adding_tones_or_writing_amp(self):
        saved = self.service.import_master_tone(self.first)
        original = self.edit(saved["workbench"])
        before = self.service.list_master_tones()
        tsl = app.preset_tool.tone_to_tsl(self.first, self.service.schema, None)
        tsl["data"][0] += app.preset_tool.tone_to_tsl(self.next, self.service.schema, None)["data"][0]
        with patch.object(self.amp, "write_current_patch") as write:
            result = self.post("interchange/try", dict(identity(original), document=tsl, patchIndex=1))
            self.assertIsNone(result["preview"])
            draft = result["workbench"]
            self.assertEqual(draft["document"]["toneName"], "Next")
            self.assertEqual(draft["persistence"], "memory-only")
            self.assertIsNone(draft["toneId"])
            second = self.post("interchange/try", {**self.request, **identity(draft)})
            self.assertEqual(second["workbench"]["document"], self.next)
            write.assert_not_called()
        self.assertEqual(before, self.service.list_master_tones())
        reopened = self.service.open_master_tone(original["toneId"])["workbench"]
        self.assertEqual(reopened["document"], original["document"])

    def test_explicit_discard_requires_current_identity_and_valid_tone(self):
        edited = self.edit(self.draft)
        req = {**self.request, **identity(edited)}
        with self.assertRaises(app.ApiError) as err:
            self.service.try_interchange(req)
        self.assertEqual(err.exception.code, "unsaved")
        with self.assertRaises(WorkbenchError):
            self.service.try_interchange(dict(self.request, discardEdits=True))
        for bad in ({"discardEdits": 1}, {"draftId": "foreign"}, {"patchIndex": True},
                    {"document": dict(self.next, parameters={})}, {"masterName": "copy"}):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                self.service.try_interchange({**req, "discardEdits": True, **bad})
        self.assertEqual(self.service.workbench_state()["document"], edited["document"])
        trial = self.service.try_interchange(dict(req, discardEdits=True))
        self.assertEqual(trial["workbench"]["document"], self.next)
        self.assertEqual(self.service.list_master_tones()["count"], 0)

    def test_trial_continues_one_preview_and_restores_original(self):
        tx = self.begin()
        candidate = copy.deepcopy(self.next)
        params = candidate["parameters"]
        params["PATCH%SOLO_DELAY"]["PRMID_PATCH_SOLO_DELAY_EFFECT_LEVEL"] = 31
        params["PATCH%PATCH_KNOB_READONLY"]["PRMID_PATCH_PATCH_KNOB_READONLY_BOOSTER_KNOB"] = 17
        result = self.service.try_interchange(dict(self.request, document=candidate, transactionId=tx))
        self.assertEqual(result["preview"]["transactionId"], tx)
        self.assertEqual(result["preview"]["changedBlocks"], ["PATCH%COM"])
        self.assertEqual(result["workbench"]["document"], candidate)
        self.assertEqual(self.amp.param_set, app.preset_tool.tone_to_param_set(self.next, self.service.schema))
        self.service.cancel_preview(tx)
        self.assertEqual(self.original, self.amp.param_set)
        self.assertEqual(self.service.list_master_tones()["count"], 0)

    def test_trial_matching_base_ends_preview(self):
        tx = self.begin()
        trial = self.service.try_interchange(dict(self.request, transactionId=tx, document=self.base))
        self.assertEqual(trial["preview"]["status"], "recovered")
        self.assertEqual(self.service.transaction_status()["state"], "idle")
        self.assertEqual(self.original, self.amp.param_set)

    def test_reject_foreign_unresolved_or_implicit_preview(self):
        tx = self.begin()
        record = self.service.preview.journal.load()
        before = self.amp.read_current_patch()
        save = dict(identity(self.draft), masterName="Saved")
        for extra, journal in [
            ({}, record), ({"transactionId": "stale"}, record),
            ({"transactionId": tx}, dict(record, status="conflict")),
            ({"transactionId": tx}, dict(record, deviceIdentity="another")),
            ({"transactionId": tx}, dict(record, schemaSha256="another")),
        ]:
            self.service.preview.journal.write(journal)
            with self.assertRaises(app.ApiError):
                self.service.try_interchange({**self.request, **extra})
            with self.assertRaises(app.ApiError):
                self.service.save_workbench_tone({**save, **extra})
        self.assertEqual(self.amp.param_set, before)
        self.assertEqual(self.service.workbench_state(), self.draft)
        self.assertEqual(self.service.list_master_tones()["count"], 0)

    def test_failed_update_keeps_previous_draft(self):
        tx = self.begin()
        old = self.edit(self.draft)
        self.amp.param_set["PATCH%AMP"][0] = "7f"
        with self.assertRaises(TransactionError):
            self.service.try_interchange({**self.request, **identity(old),
                                          "transactionId": tx, "discardEdits": True})
        state = self.service.workbench_state()
        self.assertTrue(state["canUndo"])
        self.assertEqual(state["draftId"], old["draftId"])
        self.assertEqual(state["document"], old["document"])

    def test_pending_memory_write_and_ab_block_trial(self):
        with patch.object(self.service, "channel_write_status", return_value={"writesLocked": True}):
            with self.assertRaises(app.ApiError):
                self.service.try_interchange(self.request)
            with self.assertRaises(app.ApiError):
                self.service.save_workbench_tone(dict(identity(self.draft), masterName="No"))
        current = self.service.import_master_tone(self.first)["workbench"]
        self.service.start_audition(identity(current))
        with self.assertRaises(app.ApiError) as err:
            self.service.try_interchange({**self.request, **identity(current)})
        self.assertEqual(err.exception.code, "audition_active")
        self.assertEqual(self.service.workbench_state(), current)

    def test_save_uses_exact_edited_trial_once_without_ending_preview(self):
        tx = self.begin()
        result = self.service.try_interchange(dict(self.request, transactionId=tx))
        draft = result["workbench"]
        edited = self.edit(draft)
        save = dict(identity(edited), transactionId=tx, masterName="Personal")
        before = self.amp.read_current_patch()
        with self.assertRaises(WorkbenchError):
            self.service.save_workbench_tone({**save, **identity(draft)})
        with self.assertRaises(app.ApiError):
            self.service.save_workbench_tone(dict(save, document=self.first))
        opened = self.post("workbench/save-tone", save)
        self.assertEqual(opened["workbench"]["document"], edited["document"])
        self.assertEqual(opened["masterTone"]["name"], "Personal")
        self.assertEqual(self.service.transaction_status()["transactionId"], tx)
        self.assertEqual(self.amp.param_set, before)
        with self.assertRaises(WorkbenchError):
            self.service.save_workbench_tone(save)
        with self.assertRaises(app.ApiError):
            self.service.save_workbench_tone({**save, **identity(opened["workbench"])})
        self.assertEqual(self.service.list_master_tones()["count"], 1)
        self.service.cancel_preview(tx)
        self.assertEqual(self.amp.param_set, self.original)
