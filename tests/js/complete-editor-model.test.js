"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  DEFAULT_MANIFEST_NAMES,
  EditorContractRegistry
} = require("../../prototypes/workbench-v1/editor-contract-registry.js");
const {
  CompleteEditorError,
  CompleteEditorModel,
  EDIT_ORIGIN,
  formatControlValue,
  parseControlValue
} = require("../../prototypes/workbench-v1/complete-editor-model.js");

const ROOT = path.resolve(__dirname, "../..");

function manifests() {
  return DEFAULT_MANIFEST_NAMES.map(name => JSON.parse(
    fs.readFileSync(path.join(ROOT, "generated", name), "utf8")
  ));
}

function model() {
  return new CompleteEditorModel(new EditorContractRegistry(manifests()));
}

function completeInitialTone(editor) {
  const parameters = {};
  for (const control of editor.registry.controls) {
    parameters[control.block] ||= {};
    parameters[control.block][control.parameter] = control.valueContract.initial;
  }
  return { format: "katana-gen3-tone", toneName: "Complete test", parameters };
}

test("materializes every supported control without creating another state owner", () => {
  const editor = model();
  const draft = completeInitialTone(editor);
  const before = JSON.stringify(draft);
  const families = editor.families({ draft });
  const rows = families.flatMap(family => family.rows);

  assert.equal(families.length, 28);
  assert.equal(rows.length, 2292);
  assert.equal(rows.filter(row => row.editable).length, 2287);
  assert.equal(rows.filter(row => !row.editable).length, 5);
  assert.equal(new Set(rows.map(row => row.key)).size, 2292);
  assert.equal(JSON.stringify(draft), before);
  assert.ok(rows.every(row => ["active", "inactive", "unknown"].includes(row.applicability)));
  assert.ok(rows.every(row => Object.hasOwn(row, "draftDisplay")));
});

test("search retains family context and finds canonical keys and descriptions", () => {
  const editor = model();
  const draft = completeInitialTone(editor);
  const results = editor.families({ draft, query: "preamp drive" });
  const rows = results.flatMap(family => family.rows);

  assert.ok(rows.some(row => row.key === "PATCH%AMP/PRMID_PATCH_AMP_GAIN"));
  assert.ok(results.every(family => family.rows.length > 0));
  assert.ok(results.every(family => family.label));
});

test("builds one exact service-ready edit command for an active control", () => {
  const editor = model();
  const document = completeInitialTone(editor);
  const workbench = { draftId: "draft-1", version: 7, document };
  const command = editor.editCommand({
    workbench,
    key: "PATCH%AMP/PRMID_PATCH_AMP_GAIN",
    input: "61"
  });

  assert.deepEqual(command, {
    draftId: "draft-1",
    expectedVersion: 7,
    block: "PATCH%AMP",
    parameter: "PRMID_PATCH_AMP_GAIN",
    value: 61,
    origin: EDIT_ORIGIN,
    applicability: "active",
    audibleInCurrentAlgorithm: true
  });
  assert.equal(document.parameters["PATCH%AMP"].PRMID_PATCH_AMP_GAIN, 50);
});

test("inactive edits require an explicit technical-depth confirmation", () => {
  const editor = model();
  const document = completeInitialTone(editor);
  const control = editor.registry.controls.find(candidate => {
    const gate = candidate.semantics.gate;
    return gate.kind === "active-for-selector-values" && gate.values.length < 5;
  });
  const selector = control.semantics.gate.selectorKey.split("/");
  const outside = Array.from({ length: 128 }, (_, value) => value)
    .find(value => !control.semantics.gate.values.includes(value));
  document.parameters[selector[0]][selector[1]] = outside;
  const workbench = { draftId: "draft-2", version: 0, document };

  assert.throws(
    () => editor.editCommand({ workbench, key: control.key, input: control.valueContract.initial }),
    error => error instanceof CompleteEditorError
      && error.code === "inactive_control_confirmation_required"
  );
  const allowed = editor.editCommand({
    workbench,
    key: control.key,
    input: control.valueContract.initial,
    allowInactive: true
  });
  assert.equal(allowed.applicability, "inactive");
  assert.equal(allowed.audibleInCurrentAlgorithm, false);
});

test("unresolved and inspect-only controls fail closed", () => {
  const editor = model();
  const complete = completeInitialTone(editor);
  const conditional = editor.registry.controls.find(control => (
    control.semantics.gate.kind === "condition-expression"
  ));
  const incomplete = structuredClone(complete);
  for (const key of editor.registry.applicability(conditional.key, {}).missingSelectors) {
    const [block, parameter] = key.split("/");
    delete incomplete.parameters[block][parameter];
  }
  const unresolvedWorkbench = { draftId: "draft-3", version: 0, document: incomplete };
  assert.throws(
    () => editor.editCommand({
      workbench: unresolvedWorkbench,
      key: conditional.key,
      input: conditional.valueContract.initial
    }),
    error => error instanceof CompleteEditorError
      && error.code === "unresolved_control_applicability"
  );

  const inspect = editor.registry.controls.find(control => control.editor.interaction === "inspect");
  assert.throws(
    () => editor.editCommand({
      workbench: { draftId: "draft-4", version: 0, document: complete },
      key: inspect.key,
      input: inspect.valueContract.initial
    }),
    error => error instanceof CompleteEditorError && error.code === "inspect_only_control"
  );
});

test("parses selectors, switches, numeric ranges, and padded tone names exactly", () => {
  const editor = model();
  const selector = editor.registry.control("PATCH%AMP/PRMID_PATCH_AMP_TYPE");
  const variation = editor.registry.control("PATCH%AMP/PRMID_PATCH_AMP_PREAMP_VARIATION");
  const gain = editor.registry.control("PATCH%AMP/PRMID_PATCH_AMP_GAIN");
  const name = editor.registry.control("PATCH%COM/PRMID_PATCH_COM_NAME");

  assert.equal(parseControlValue(selector, "brown"), 5);
  assert.equal(parseControlValue(variation, "on"), 1);
  assert.equal(parseControlValue(gain, "100"), 100);
  assert.equal(parseControlValue(name, "My Tone"), "My Tone         ");
  assert.throws(() => parseControlValue(gain, 101), /must be an integer/);
  assert.throws(() => parseControlValue(name, "ä"), /printable ASCII/);
});

test("formats verified enum, signed, scaled, off, and raw values", () => {
  const editor = model();
  const selector = editor.registry.control("PATCH%AMP/PRMID_PATCH_AMP_TYPE");
  const scaled = editor.registry.controls.find(control => control.editor.display.primaryFormat === "scaled-decimal");
  const signed = editor.registry.controls.find(control => control.editor.display.primaryFormat === "signed-native");
  const off = editor.registry.controls.find(control => control.editor.display.primaryFormat === "off-or-native");

  assert.equal(formatControlValue(selector, 5), "Brown");
  assert.match(formatControlValue(scaled, 30), /3\.0/);
  assert.equal(formatControlValue(signed, 3), "+3");
  assert.equal(formatControlValue(off, off.editor.display.offValue), "Off");
  assert.equal(formatControlValue(selector, undefined), "—");
});

test("the unsupported Solo Delay model-superset remains outside editable manifests", () => {
  const editor = model();
  const keys = editor.registry.controls.map(control => control.key);
  assert.equal(keys.filter(key => /SOLO.*DELAY|DELAY.*SOLO/u.test(key)).length, 0);
  assert.equal(editor.summary.safetyExcluded, 0);
});
