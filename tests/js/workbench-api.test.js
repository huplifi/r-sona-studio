"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  PATCH_DESTINATIONS,
  previewTarget,
  WorkbenchApiClient,
  WorkbenchApiError,
  acknowledgementConfirmation,
  channelWriteConfirmation,
  patchDestination
} = require("../../prototypes/workbench-v1/workbench-api.js");

function response(status, payload) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => payload === undefined ? "" : JSON.stringify(payload)
  };
}

function recordingFetch(result = response(200, { ok: true })) {
  const calls = [];
  const fetchImpl = async (...args) => {
    calls.push(args);
    return typeof result === "function" ? result(...args) : result;
  };
  return { calls, fetchImpl };
}

test("maps only the eight persistent Katana channel destinations", () => {
  assert.equal(PATCH_DESTINATIONS.length, 8);
  assert.deepEqual(patchDestination(1), { index: 1, bank: "A", channel: 1, label: "A:CH1" });
  assert.deepEqual(patchDestination(8), { index: 8, bank: "B", channel: 4, label: "B:CH4" });
  assert.equal(channelWriteConfirmation(5), "WRITE B:CH1");
  assert.throws(() => patchDestination(0), /Panel is excluded/);
  assert.throws(() => patchDestination(9), /Panel is excluded/);
});

test("loads the service-owned Master Tone list without caching", async () => {
  const { calls, fetchImpl } = recordingFetch(response(200, { tones: [], count: 0 }));
  const client = new WorkbenchApiClient({ fetchImpl, baseUrl: "http://127.0.0.1:3939/" });

  const result = await client.listMasterTones();

  assert.deepEqual(result, { tones: [], count: 0 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "http://127.0.0.1:3939/api/v1/master-tones");
  assert.equal(calls[0][1].method, "GET");
  assert.equal(calls[0][1].cache, "no-store");
});

test("loads the first-class Library workspace read model", async () => {
  const payload = {
    format: "katana-gen3-library-workspace",
    tones: [],
    active: null,
    actions: { openMasterTone: true }
  };
  const { calls, fetchImpl } = recordingFetch(response(200, payload));
  const client = new WorkbenchApiClient({ fetchImpl });

  assert.deepEqual(await client.libraryWorkspace(), payload);
  assert.equal(calls[0][0], "/api/v1/library/workspace");
  assert.equal(calls[0][1].method, "GET");
});

test("does not rebind native-style fetch to the client instance", async () => {
  let receiver = "not-called";
  const fetchImpl = function () {
    receiver = this;
    return response(200, { tones: [], count: 0 });
  };
  const client = new WorkbenchApiClient({ fetchImpl });

  await client.listMasterTones();

  assert.equal(receiver, undefined);
});

test("imports and opens Master Tones with exact request shapes", async () => {
  const { calls, fetchImpl } = recordingFetch(response(201, { masterTone: {}, workbench: {} }));
  const client = new WorkbenchApiClient({ fetchImpl });
  const document = { format: "katana-gen3-tone" };

  await client.importMasterTone({ document, masterName: "Doom" });
  await client.inspectMasterTone("tone-1");
  await client.openMasterTone("tone-1");

  assert.deepEqual(JSON.parse(calls[0][1].body), { document, masterName: "Doom" });
  assert.equal(calls[0][0], "/api/v1/master-tones/import");
  assert.deepEqual(JSON.parse(calls[1][1].body), { toneId: "tone-1" });
  assert.equal(calls[1][0], "/api/v1/master-tones/inspect");
  assert.deepEqual(JSON.parse(calls[2][1].body), { toneId: "tone-1" });
  assert.equal(calls[2][0], "/api/v1/master-tones/open");
});

test("saves a revision against the current Draft identity and returns service metadata", async () => {
  const payload = {
    saveDisposition: "existing-sound-new-document",
    sameSoundDifferentDocument: true,
    requiresMetadataDecision: true,
    workbench: { draftId: "draft-1", version: 4 }
  };
  const { calls, fetchImpl } = recordingFetch(response(200, payload));
  const client = new WorkbenchApiClient({ fetchImpl });

  const result = await client.saveRevision({
    draftId: "draft-1",
    expectedVersion: 4,
    name: "Fine tune",
    makeReference: true
  });

  assert.deepEqual(result, payload);
  assert.deepEqual(JSON.parse(calls[0][1].body), {
    draftId: "draft-1",
    expectedVersion: 4,
    makeReference: true,
    name: "Fine tune"
  });
});

test("exports the exact current Draft as tone JSON or Tone Studio TSL", async () => {
  const { calls, fetchImpl } = recordingFetch(response(200, {
    format: "tone-json", fileName: "tone.tone.json", content: "{}"
  }));
  const client = new WorkbenchApiClient({ fetchImpl });

  await client.exportDraft({
    draftId: "draft-1", expectedVersion: 4, format: "tone-json"
  });
  await client.exportDraft({
    draftId: "draft-1", expectedVersion: 4, format: "tone-studio-tsl", livesetName: "Set"
  });

  assert.equal(calls[0][0], "/api/v1/interchange/export");
  assert.deepEqual(JSON.parse(calls[0][1].body), {
    draftId: "draft-1", expectedVersion: 4, format: "tone-json"
  });
  assert.deepEqual(JSON.parse(calls[1][1].body), {
    draftId: "draft-1", expectedVersion: 4, format: "tone-studio-tsl", livesetName: "Set"
  });
  assert.throws(
    () => client.exportDraft({ draftId: "draft-1", expectedVersion: 4, format: "pdf" }),
    /format must be/
  );
});

test("Preview preserves knob readings and excluded amp blocks without altering the Draft", () => {
  const knobs = "PATCH%PATCH_KNOB_READONLY";
  const delay = "PATCH%SOLO_DELAY";
  const extra = "PATCH%PATCH_KNOB_SOLO_DELAY_READONLY";
  const base = { toneName: "Live", parameters: {
    [knobs]: { value: 18 }, amp: { gain: 7 }, [delay]: { level: 2 }, [extra]: { value: 19 }
  }};
  const draft = { toneName: "Mill", parameters: {
    [knobs]: { value: 82 }, amp: { gain: 81 }, [delay]: { level: 55 }, [extra]: { value: 100 }
  }};
  const before = structuredClone([base, draft]);
  const target = previewTarget(base, draft, [delay]);
  assert.deepEqual(Object.keys(target.parameters), Object.keys(base.parameters));
  assert.deepEqual(target, { toneName: "Mill", parameters: { ...base.parameters, amp: { gain: 81 } } });
  assert.deepEqual([base, draft], before);
  assert.deepEqual(previewTarget(target, draft, [delay]), target);
});

test("uses the exact reversible Preview transaction shapes", async () => {
  const { calls, fetchImpl } = recordingFetch(response(200, {
    status: "active",
    transactionId: "transaction-1"
  }));
  const client = new WorkbenchApiClient({ fetchImpl });
  const base = { toneName: "Before" };
  const target = { toneName: "After" };

  await client.preview({ base, target });
  await client.updatePreview({ transactionId: "transaction-1", target });
  await client.keepPreview("transaction-1");
  await client.restorePreview("transaction-1");

  assert.deepEqual(JSON.parse(calls[0][1].body), { base, target });
  assert.deepEqual(JSON.parse(calls[1][1].body), {
    transactionId: "transaction-1",
    target
  });
  assert.deepEqual(JSON.parse(calls[2][1].body), { transactionId: "transaction-1" });
  assert.deepEqual(JSON.parse(calls[3][1].body), { transactionId: "transaction-1" });
});

test("uses explicit temporary A/B audition commands without amp-write routes", async () => {
  const { calls, fetchImpl } = recordingFetch(response(200, { audition: { status: "active" } }));
  const client = new WorkbenchApiClient({ fetchImpl });

  await client.auditionStatus();
  await client.startAudition({ draftId: "draft-1", expectedVersion: 2 });
  await client.selectAudition({ draftId: "draft-1", expectedVersion: 2, slot: "B" });
  await client.replaceAudition({ draftId: "draft-1", expectedVersion: 3, slot: "B", label: "Tight" });
  await client.saveAuditionVariant({ draftId: "draft-1", expectedVersion: 3, name: "Tight" });
  await client.finishAudition({ draftId: "draft-1", expectedVersion: 3, outcome: "keep-draft" });

  assert.deepEqual(calls.map(call => call[0]), [
    "/api/v1/workbench/audition",
    "/api/v1/workbench/audition/start",
    "/api/v1/workbench/audition/select",
    "/api/v1/workbench/audition/replace",
    "/api/v1/workbench/audition/save-variant",
    "/api/v1/workbench/audition/finish"
  ]);
  assert.ok(calls.every(call => !call[0].includes("write-channel")));
  assert.deepEqual(JSON.parse(calls[2][1].body), {
    draftId: "draft-1", expectedVersion: 2, slot: "B"
  });
  assert.throws(
    () => client.selectAudition({ draftId: "draft-1", expectedVersion: 2, slot: "C" }),
    /slot must be A or B/
  );
});

test("refuses Panel, invalid destinations, and incorrect write confirmations locally", async () => {
  const { calls, fetchImpl } = recordingFetch();
  const client = new WorkbenchApiClient({ fetchImpl });

  assert.throws(
    () => client.writeChannel({
      draftId: "draft-1",
      expectedVersion: 2,
      targetIndex: 0,
      confirmation: "WRITE Panel"
    }),
    /Panel is excluded/
  );
  assert.throws(
    () => client.writeChannel({
      draftId: "draft-1",
      expectedVersion: 2,
      targetIndex: 1,
      confirmation: "WRITE A:CH2"
    }),
    error => error instanceof WorkbenchApiError && error.code === "write_confirmation_required"
  );
  assert.equal(calls.length, 0);
});

test("sends one exact guarded channel-write request and never retries it", async () => {
  const payload = {
    destinationLabel: "A:CH1",
    backupStatus: "verified",
    completeReadbackVerified: true
  };
  const { calls, fetchImpl } = recordingFetch(response(200, payload));
  const client = new WorkbenchApiClient({ fetchImpl });

  const result = await client.writeChannel({
    draftId: "draft-1",
    expectedVersion: 2,
    targetIndex: 1,
    confirmation: "WRITE A:CH1"
  });

  assert.deepEqual(result, payload);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "/api/v1/device/write-channel");
  assert.deepEqual(JSON.parse(calls[0][1].body), {
    draftId: "draft-1",
    expectedVersion: 2,
    targetIndex: 1,
    confirmation: "WRITE A:CH1"
  });
});

test("acknowledges an unresolved write without changing its claimed outcome", async () => {
  assert.equal(acknowledgementConfirmation("unknown"), "ACKNOWLEDGE UNKNOWN");
  const payload = { status: "unknown", acknowledged: true, writesLocked: false };
  const { calls, fetchImpl } = recordingFetch(response(200, payload));
  const client = new WorkbenchApiClient({ fetchImpl });

  const result = await client.acknowledgeChannelWrite({
    backupPath: "/backups/write.json",
    status: "unknown",
    confirmation: "ACKNOWLEDGE UNKNOWN"
  });

  assert.equal(result.status, "unknown");
  assert.equal(calls.length, 1);
  assert.deepEqual(JSON.parse(calls[0][1].body), {
    backupPath: "/backups/write.json",
    confirmation: "ACKNOWLEDGE UNKNOWN"
  });
});

test("preserves service error codes for truthful UI recovery", async () => {
  const { fetchImpl } = recordingFetch(response(409, {
    error: { code: "draft_not_on_amp", message: "Preview and keep the Draft first" }
  }));
  const client = new WorkbenchApiClient({ fetchImpl });

  await assert.rejects(
    client.channelWriteStatus(),
    error => (
      error instanceof WorkbenchApiError &&
      error.status === 409 &&
      error.code === "draft_not_on_amp" &&
      error.message === "Preview and keep the Draft first"
    )
  );
});

test("distinguishes unreachable and malformed service responses", async () => {
  const offline = new WorkbenchApiClient({
    fetchImpl: async () => { throw new Error("connection refused"); }
  });
  await assert.rejects(
    offline.health(),
    error => error instanceof WorkbenchApiError && error.code === "service_unreachable"
  );

  const malformed = new WorkbenchApiClient({
    fetchImpl: async () => ({ ok: true, status: 200, text: async () => "not-json" })
  });
  await assert.rejects(
    malformed.health(),
    error => error instanceof WorkbenchApiError && error.code === "invalid_service_response"
  );
});

test("album messages select the exact Gen 3 patch without substituting the first preset", async () => {
  const { interchangeChoices } = require("../../prototypes/workbench-v1/workbench-api.js");
  const patches = ["Millstone", "Mill Thunder", "Mill SF300"].map(name => ({
    paramSet: { "PATCH%COM": [...Buffer.from(name.padEnd(16))].map(byte => byte.toString(16)) }
  }));
  const document = { device: "KATANA Gen3", formatRev: "0000", data: [patches] };
  assert.deepEqual(interchangeChoices(document, "Mill Thunder"), {
    names: ["Millstone", "Mill Thunder", "Mill SF300"], selected: 1
  });
  assert.throws(() => interchangeChoices(document, "Thunder"), /exactly one/);
  assert.throws(() => interchangeChoices({ ...document, data: [[...patches, patches[1]]] }, "Mill Thunder"), /exactly one/);
  assert.throws(() => interchangeChoices({ ...document, device: "Unknown" }), /Gen 3/);
  const { calls, fetchImpl } = recordingFetch();
  const client = new WorkbenchApiClient({ fetchImpl });
  assert.throws(() => client.importInterchange({ document, patchIndex: 3 }), /valid patch/);
  assert.equal(calls.length, 0);
  await client.importInterchange({ document, patchIndex: 1 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "/api/v1/interchange/import");
  assert.deepEqual(JSON.parse(calls[0][1].body), { document, patchIndex: 1 });
  assert.deepEqual(interchangeChoices({ format: "katana-gen3-tone", toneName: "Local" }), {
    names: ["Local"], selected: 0
  });
});
