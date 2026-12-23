/*
 * Browser-side client for the service-owned Katana personal-alpha workflow.
 *
 * This file deliberately owns no tone, Draft, device, or transaction state.
 * Callers render the values returned by the local service and replace their
 * local view with each returned Workbench snapshot.
 */
(function exposeWorkbenchApi(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.KatanaWorkbench = api;
})(typeof globalThis === "object" ? globalThis : this, () => {
  "use strict";

  const PATCH_DESTINATIONS = Object.freeze([
    Object.freeze({ index: 1, bank: "A", channel: 1, label: "A:CH1" }),
    Object.freeze({ index: 2, bank: "A", channel: 2, label: "A:CH2" }),
    Object.freeze({ index: 3, bank: "A", channel: 3, label: "A:CH3" }),
    Object.freeze({ index: 4, bank: "A", channel: 4, label: "A:CH4" }),
    Object.freeze({ index: 5, bank: "B", channel: 1, label: "B:CH1" }),
    Object.freeze({ index: 6, bank: "B", channel: 2, label: "B:CH2" }),
    Object.freeze({ index: 7, bank: "B", channel: 3, label: "B:CH3" }),
    Object.freeze({ index: 8, bank: "B", channel: 4, label: "B:CH4" })
  ]);

  // Tone files contain the full model family, including measurements of
  // physical knobs. Keep the connected amp's values for unwriteable blocks.
  // The protocol requires every block in its original schema order.
  function previewTarget(base, draft, excludedBlocks) {
    const parameters = { ...draft.parameters };
    for (const block of Object.keys(parameters)) {
      if ((block.includes("READONLY") || excludedBlocks.includes(block))
          && Object.hasOwn(base.parameters, block)) {
        parameters[block] = base.parameters[block];
      }
    }
    return { ...draft, parameters };
  }

  class WorkbenchApiError extends Error {
    constructor(message, { status = 0, code = "service_error", details = null, cause } = {}) {
      super(message, cause ? { cause } : undefined);
      this.name = "WorkbenchApiError";
      this.status = status;
      this.code = code;
      this.details = details;
    }
  }

  function requireObject(value, label) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new TypeError(`${label} must be an object`);
    }
    return value;
  }

  function requireDraftIdentity(draftId, expectedVersion) {
    if (typeof draftId !== "string" || !draftId) {
      throw new TypeError("draftId must be a non-empty string");
    }
    if (!Number.isInteger(expectedVersion) || expectedVersion < 0) {
      throw new TypeError("expectedVersion must be a non-negative integer");
    }
  }

  function patchDestination(index) {
    if (!Number.isInteger(index)) throw new TypeError("targetIndex must be an integer");
    const destination = PATCH_DESTINATIONS.find(item => item.index === index);
    if (!destination) {
      throw new RangeError("targetIndex must identify A:CH1..B:CH4; Panel is excluded");
    }
    return destination;
  }

  function channelWriteConfirmation(index) {
    return `WRITE ${patchDestination(index).label}`;
  }

  function acknowledgementConfirmation(status) {
    if (typeof status !== "string" || !status || status === "idle" || status === "verified") {
      throw new RangeError("status must identify an unresolved channel write");
    }
    return `ACKNOWLEDGE ${status.toUpperCase()}`;
  }

  // Only list choices here. The service validates and decodes the selected
  // document. Match the first bank and zero-based patchIndex used by tsl_patch.
  function interchangeChoices(document, requestedName) {
    requireObject(document, "document");
    const names = document.format === "katana-gen3-tone" ? [document.toneName]
      : document.device === "KATANA Gen3" && document.formatRev === "0000" && Array.isArray(document.data?.[0])
        ? document.data[0].map(patch => {
          const bytes = patch?.paramSet?.["PATCH%COM"];
          if (!Array.isArray(bytes) || !bytes.length || bytes.some(value => !/^[0-9a-f]{2}$/i.test(value))) return "";
          return bytes.map(value => String.fromCharCode(parseInt(value, 16))).join("").replace(/\x00+$/, "").trim();
        }) : [];
    if (!names.length || names.some(name => typeof name !== "string" || !name.trim())) {
      throw new TypeError("Select a Katana Gen 3 .tsl or .tone.json with named tones.");
    }
    const selected = requestedName === undefined ? 0 : names.indexOf(requestedName);
    if (selected < 0 || (requestedName !== undefined && names.lastIndexOf(requestedName) !== selected)) {
      throw new RangeError("The requested preset does not match exactly one tone in this liveset.");
    }
    return { names, selected };
  }

  class WorkbenchApiClient {
    constructor({ fetchImpl = globalThis.fetch, baseUrl = "" } = {}) {
      if (typeof fetchImpl !== "function") throw new TypeError("fetchImpl must be a function");
      if (typeof baseUrl !== "string") throw new TypeError("baseUrl must be a string");
      // Native browser fetch is sensitive to its receiver in WebKit. Keep the
      // supplied function in a lexical closure so calling the client method
      // never rebinds fetch to the WorkbenchApiClient instance.
      this.fetchImpl = (...args) => fetchImpl(...args);
      this.baseUrl = baseUrl.replace(/\/$/, "");
    }

    async request(path, { method = "GET", body, signal } = {}) {
      if (typeof path !== "string" || !path.startsWith("/")) {
        throw new TypeError("path must start with /");
      }
      const options = {
        method,
        headers: { Accept: "application/json" },
        cache: "no-store"
      };
      if (signal) options.signal = signal;
      if (body !== undefined) {
        options.headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(body);
      }

      let response;
      try {
        response = await this.fetchImpl(`${this.baseUrl}${path}`, options);
      } catch (cause) {
        if (cause?.name === "AbortError") throw cause;
        throw new WorkbenchApiError("The local Katana service could not be reached", {
          code: "service_unreachable",
          cause
        });
      }

      const text = await response.text();
      let payload = null;
      if (text) {
        try {
          payload = JSON.parse(text);
        } catch (cause) {
          throw new WorkbenchApiError("The local Katana service returned invalid JSON", {
            status: response.status,
            code: "invalid_service_response",
            cause
          });
        }
      }

      if (!response.ok) {
        const serviceError = payload?.error;
        throw new WorkbenchApiError(
          serviceError?.message || `Katana service request failed (${response.status})`,
          {
            status: response.status,
            code: serviceError?.code || "service_error",
            details: serviceError || payload
          }
        );
      }
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw new WorkbenchApiError("The local Katana service returned no document", {
          status: response.status,
          code: "invalid_service_response"
        });
      }
      return payload;
    }

    get(path, options = {}) {
      return this.request(path, { ...options, method: "GET" });
    }

    post(path, body, options = {}) {
      return this.request(path, { ...options, method: "POST", body });
    }

    health(options) {
      return this.get("/api/v1/health", options);
    }

    deviceSession(options) {
      return this.get("/api/v1/device/session", options);
    }

    ampLive(options) {
      return this.get("/api/v1/device/amp-live", options);
    }

    workbench(options) {
      return this.get("/api/v1/workbench", options);
    }

    listMasterTones(options) {
      return this.get("/api/v1/master-tones", options);
    }

    libraryWorkspace(options) {
      return this.get("/api/v1/library/workspace", options);
    }

    importMasterTone({ document, masterName } = {}, options) {
      requireObject(document, "document");
      if (masterName !== undefined && typeof masterName !== "string") {
        throw new TypeError("masterName must be a string when provided");
      }
      const body = { document };
      if (masterName !== undefined) body.masterName = masterName;
      return this.post("/api/v1/master-tones/import", body, options);
    }

    importInterchange({ document, patchIndex = 0 } = {}, options) {
      const { names } = interchangeChoices(document);
      if (!Number.isInteger(patchIndex) || patchIndex < 0 || patchIndex >= names.length) {
        throw new RangeError("Select a valid patch in the liveset.");
      }
      return this.post("/api/v1/interchange/import", { document, patchIndex }, options);
    }

    openMasterTone(toneId, options) {
      if (typeof toneId !== "string" || !toneId) {
        throw new TypeError("toneId must be a non-empty string");
      }
      return this.post("/api/v1/master-tones/open", { toneId }, options);
    }

    inspectMasterTone(toneId, options) {
      if (typeof toneId !== "string" || !toneId) {
        throw new TypeError("toneId must be a non-empty string");
      }
      return this.post("/api/v1/master-tones/inspect", { toneId }, options);
    }

    editDraft({ draftId, expectedVersion, block, parameter, value, origin } = {}, options) {
      requireDraftIdentity(draftId, expectedVersion);
      const body = { draftId, expectedVersion, block, parameter, value };
      if (origin !== undefined) body.origin = origin;
      return this.post("/api/v1/workbench/edit", body, options);
    }

    saveRevision({ draftId, expectedVersion, name, makeReference = false } = {}, options) {
      requireDraftIdentity(draftId, expectedVersion);
      if (name !== undefined && typeof name !== "string") {
        throw new TypeError("name must be a string when provided");
      }
      if (typeof makeReference !== "boolean") throw new TypeError("makeReference must be boolean");
      const body = { draftId, expectedVersion, makeReference };
      if (name !== undefined) body.name = name;
      return this.post("/api/v1/workbench/save-revision", body, options);
    }

    exportDraft({ draftId, expectedVersion, format, livesetName } = {}, options) {
      requireDraftIdentity(draftId, expectedVersion);
      if (!new Set(["tone-json", "tone-studio-tsl"]).has(format)) {
        throw new RangeError("format must be tone-json or tone-studio-tsl");
      }
      if (livesetName !== undefined && typeof livesetName !== "string") {
        throw new TypeError("livesetName must be a string when provided");
      }
      const body = { draftId, expectedVersion, format };
      if (livesetName !== undefined) body.livesetName = livesetName;
      return this.post("/api/v1/interchange/export", body, options);
    }

    auditionStatus(options) {
      return this.get("/api/v1/workbench/audition", options);
    }

    startAudition({ draftId, expectedVersion } = {}, options) {
      requireDraftIdentity(draftId, expectedVersion);
      return this.post("/api/v1/workbench/audition/start", { draftId, expectedVersion }, options);
    }

    selectAudition({ draftId, expectedVersion, slot } = {}, options) {
      requireDraftIdentity(draftId, expectedVersion);
      if (!new Set(["A", "B"]).has(slot)) throw new RangeError("slot must be A or B");
      return this.post("/api/v1/workbench/audition/select", {
        draftId, expectedVersion, slot
      }, options);
    }

    replaceAudition({ draftId, expectedVersion, slot, label } = {}, options) {
      requireDraftIdentity(draftId, expectedVersion);
      if (!new Set(["A", "B"]).has(slot)) throw new RangeError("slot must be A or B");
      if (label !== undefined && typeof label !== "string") throw new TypeError("label must be a string");
      const body = { draftId, expectedVersion, slot };
      if (label !== undefined) body.label = label;
      return this.post("/api/v1/workbench/audition/replace", body, options);
    }

    finishAudition({ draftId, expectedVersion, outcome } = {}, options) {
      requireDraftIdentity(draftId, expectedVersion);
      if (!new Set(["keep-draft", "discard-session"]).has(outcome)) {
        throw new RangeError("outcome must be keep-draft or discard-session");
      }
      return this.post("/api/v1/workbench/audition/finish", {
        draftId, expectedVersion, outcome
      }, options);
    }

    saveAuditionVariant({ draftId, expectedVersion, name } = {}, options) {
      requireDraftIdentity(draftId, expectedVersion);
      if (name !== undefined && typeof name !== "string") throw new TypeError("name must be a string");
      const body = { draftId, expectedVersion };
      if (name !== undefined) body.name = name;
      return this.post("/api/v1/workbench/audition/save-variant", body, options);
    }

    preview({ base, target } = {}, options) {
      requireObject(base, "base");
      requireObject(target, "target");
      return this.post("/api/v1/transactions/preview", { base, target }, options);
    }

    updatePreview({ transactionId, target } = {}, options) {
      if (typeof transactionId !== "string" || !transactionId) {
        throw new TypeError("transactionId must be a non-empty string");
      }
      requireObject(target, "target");
      return this.post("/api/v1/transactions/preview/update", { transactionId, target }, options);
    }

    keepPreview(transactionId, options) {
      if (typeof transactionId !== "string" || !transactionId) {
        throw new TypeError("transactionId must be a non-empty string");
      }
      return this.post("/api/v1/transactions/apply", { transactionId }, options);
    }

    restorePreview(transactionId, options) {
      if (typeof transactionId !== "string" || !transactionId) {
        throw new TypeError("transactionId must be a non-empty string");
      }
      return this.post("/api/v1/transactions/cancel", { transactionId }, options);
    }

    channelWriteStatus(options) {
      return this.get("/api/v1/device/channel-write-status", options);
    }

    writeChannel({ draftId, expectedVersion, targetIndex, confirmation } = {}, options) {
      requireDraftIdentity(draftId, expectedVersion);
      const expected = channelWriteConfirmation(targetIndex);
      if (confirmation !== expected) {
        throw new WorkbenchApiError(`Type the exact confirmation: ${expected}`, {
          status: 400,
          code: "write_confirmation_required",
          details: { expectedConfirmation: expected }
        });
      }
      return this.post("/api/v1/device/write-channel", {
        draftId,
        expectedVersion,
        targetIndex,
        confirmation
      }, options);
    }

    acknowledgeChannelWrite({ backupPath, status, confirmation } = {}, options) {
      if (typeof backupPath !== "string" || !backupPath) {
        throw new TypeError("backupPath must be a non-empty string");
      }
      const expected = acknowledgementConfirmation(status);
      if (confirmation !== expected) {
        throw new WorkbenchApiError(`Type the exact confirmation: ${expected}`, {
          status: 400,
          code: "acknowledgement_confirmation_required",
          details: { expectedConfirmation: expected }
        });
      }
      return this.post("/api/v1/device/write-channel/acknowledge", {
        backupPath,
        confirmation
      }, options);
    }
  }

  return Object.freeze({
    PATCH_DESTINATIONS,
    previewTarget,
    WorkbenchApiClient,
    WorkbenchApiError,
    acknowledgementConfirmation,
    interchangeChoices,
    channelWriteConfirmation,
    patchDestination
  });
});
