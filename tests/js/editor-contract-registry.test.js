"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  DEFAULT_MANIFEST_NAMES,
  EditorContractError,
  EditorContractRegistry,
  loadEditorContractRegistry,
  toneValue
} = require("../../prototypes/workbench-v1/editor-contract-registry.js");

const ROOT = path.resolve(__dirname, "../..");

function loadGeneratedManifests() {
  return DEFAULT_MANIFEST_NAMES.map(name => JSON.parse(
    fs.readFileSync(path.join(ROOT, "generated", name), "utf8")
  ));
}

function response(status, payload) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(payload)
  };
}

test("indexes every generated supported tone contract exactly once", () => {
  const registry = new EditorContractRegistry(loadGeneratedManifests());

  assert.deepEqual(registry.summary(), {
    schemaSha256: registry.schemaSha256,
    families: 28,
    controls: 2292,
    editable: 2287,
    inspectOnly: 5,
    unsupported: 0,
    safetyExcluded: 0
  });
  assert.equal(new Set(registry.controls.map(control => control.key)).size, 2292);
  assert.equal(registry.control("SYSTEM%POWERADJUST/PRMID_SYSTEM_POWER_CONTROL"), null);
});

test("retains all family controls while identifying active algorithm-specific values", () => {
  const registry = new EditorContractRegistry(loadGeneratedManifests());
  const family = registry.family("pedal-fx-details");
  const gated = family.controls.find(control => (
    control.semantics.gate.kind === "active-for-selector-values" &&
    control.semantics.gate.values.length === 1
  ));
  const selectorKey = gated.semantics.gate.selectorKey;
  const activeValue = gated.semantics.gate.values[0];
  const [selectorBlock, selectorParameter] = selectorKey.split("/");
  const activeDocument = {
    parameters: { [selectorBlock]: { [selectorParameter]: activeValue } }
  };
  const inactiveDocument = {
    parameters: { [selectorBlock]: { [selectorParameter]: activeValue + 1 } }
  };

  assert.equal(registry.controlsForFamily("pedal-fx-details").length, family.controls.length);
  assert.equal(registry.applicability(gated.key, activeDocument).state, "active");
  assert.equal(registry.applicability(gated.key, inactiveDocument).state, "inactive");
  assert.deepEqual(registry.applicability(gated.key, {}).missingSelectors, [selectorKey]);
});

test("evaluates assignment condition expressions without hiding unresolved controls", () => {
  const registry = new EditorContractRegistry(loadGeneratedManifests());
  const family = registry.family("controller-parameter-assignments");
  const conditional = family.controls.find(control => {
    const id = control.semantics.gate.conditionId;
    const expression = family.manifest.family.conditionContracts?.[id];
    return expression?.allOf || expression?.anyOf;
  });

  const unresolved = registry.applicability(conditional.key, {});
  assert.equal(unresolved.state, "unknown");
  assert.ok(unresolved.missingSelectors.length > 0);
  assert.equal(registry.controlsForFamily(family.id).length, family.controls.length);
});

test("reads canonical tone values without mutating the document", () => {
  const document = { parameters: { "PATCH%AMP": { PRMID_PATCH_AMP_GAIN: 61 } } };
  const before = JSON.stringify(document);
  assert.equal(toneValue(document, "PATCH%AMP/PRMID_PATCH_AMP_GAIN"), 61);
  assert.equal(JSON.stringify(document), before);
});

test("loads the complete registry from safe generated routes", async () => {
  const documents = new Map(DEFAULT_MANIFEST_NAMES.map(name => [
    `/generated/${name}`,
    JSON.parse(fs.readFileSync(path.join(ROOT, "generated", name), "utf8"))
  ]));
  const calls = [];
  const registry = await loadEditorContractRegistry({
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return response(200, documents.get(url));
    }
  });

  assert.equal(registry.summary().controls, 2292);
  assert.equal(calls.length, DEFAULT_MANIFEST_NAMES.length);
  assert.ok(calls.every(call => call.url.startsWith("/generated/editor-manifest.")));
  assert.ok(calls.every(call => call.options.cache === "no-store"));
});

test("rejects duplicate controls and schema drift instead of silently overriding them", () => {
  const manifests = loadGeneratedManifests();
  const duplicateFamily = structuredClone(manifests[0]);
  duplicateFamily.family.id = "duplicate-test-family";
  duplicateFamily.controls = [structuredClone(manifests[1].controls[0])];
  assert.throws(
    () => new EditorContractRegistry([...manifests, duplicateFamily]),
    error => error instanceof EditorContractError && /duplicate editor control/.test(error.message)
  );

  const drifted = structuredClone(manifests[0]);
  drifted.schemaSha256 = "different-schema";
  assert.throws(
    () => new EditorContractRegistry([drifted, manifests[1]]),
    error => error instanceof EditorContractError && error.code === "editor_schema_mismatch"
  );
});
