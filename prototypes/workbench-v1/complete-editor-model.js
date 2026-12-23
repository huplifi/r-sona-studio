/*
 * Layout-independent model for the complete generated KATANA-100 editor.
 *
 * This module turns EditorContractRegistry controls into deterministic rows and
 * exact Workbench edit commands. It owns no Draft, Amp Live, Preview, or UI
 * state. Every mutation still goes through the service-owned Workbench.
 */
(function exposeCompleteEditorModel(root, factory) {
  const api = factory(
    typeof module === "object" && module.exports
      ? require("./editor-contract-registry.js")
      : root?.KatanaEditorContracts
  );
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.KatanaCompleteEditor = api;
})(typeof globalThis === "object" ? globalThis : this, contracts => {
  "use strict";

  if (!contracts) throw new Error("KatanaEditorContracts must load before complete-editor-model.js");

  const EDIT_ORIGIN = "complete-generated-editor";

  class CompleteEditorError extends Error {
    constructor(message, { code = "complete_editor_error", details = null } = {}) {
      super(message);
      this.name = "CompleteEditorError";
      this.code = code;
      this.details = details;
    }
  }

  function requireDocument(document, label) {
    if (!document || typeof document !== "object" || Array.isArray(document)) {
      throw new TypeError(`${label} must be a tone document`);
    }
    return document;
  }

  function normalizedText(value) {
    return String(value ?? "").trim().toLocaleLowerCase();
  }

  function enumOption(control, value) {
    return control.editor.enumValues?.find(option => Object.is(option.value, value)) || null;
  }

  function formatControlValue(control, value) {
    if (value === undefined) return "—";
    const display = control.editor.display || {};
    const option = enumOption(control, value);
    if (option) return option.label;
    if (display.primaryFormat === "text") return String(value).replace(/\s+$/u, "");
    if (display.primaryFormat === "off-or-native" && Object.is(value, display.offValue)) {
      return display.offLabel || "Off";
    }
    if (display.primaryFormat === "scaled-decimal" && typeof value === "number") {
      const scaled = value * Number(display.scale ?? 1);
      const decimals = Number.isInteger(display.decimals) ? display.decimals : 0;
      return `${scaled.toFixed(decimals)}${display.unit ? ` ${display.unit}` : ""}`;
    }
    if (display.primaryFormat === "signed-native" && typeof value === "number") {
      return value > 0 ? `+${value}` : String(value);
    }
    return String(value);
  }

  function parseBoolean(control, input) {
    if (typeof input === "boolean") return input ? 1 : 0;
    if (input === 0 || input === 1) return input;
    const token = normalizedText(input);
    const option = control.editor.enumValues?.find(candidate => (
      normalizedText(candidate.label) === token || normalizedText(candidate.id) === token
    ));
    if (option) return option.value;
    if (["on", "true", "yes", "active", "enabled"].includes(token)) return 1;
    if (["off", "false", "no", "bypassed", "disabled"].includes(token)) return 0;
    throw new CompleteEditorError(`${control.editor.label} requires an On/Off value`, {
      code: "invalid_control_value",
      details: { key: control.key, input }
    });
  }

  function parseSelect(control, input) {
    const options = control.editor.enumValues || [];
    const numeric = typeof input === "number" ? input : Number(input);
    if (Number.isInteger(numeric)) {
      const exact = options.find(option => option.value === numeric);
      if (exact) return exact.value;
    }
    const token = normalizedText(input);
    const option = options.find(candidate => (
      normalizedText(candidate.label) === token || normalizedText(candidate.id) === token
    ));
    if (option) return option.value;
    throw new CompleteEditorError(`${control.editor.label} requires one verified option`, {
      code: "invalid_control_value",
      details: { key: control.key, input, options }
    });
  }

  function parseNumber(control, input) {
    const value = typeof input === "number" ? input : Number(String(input).trim());
    const { minimum, maximum } = control.valueContract;
    if (!Number.isInteger(value) || value < minimum || value > maximum) {
      throw new CompleteEditorError(
        `${control.editor.label} must be an integer from ${minimum} to ${maximum}`,
        { code: "invalid_control_value", details: { key: control.key, input, minimum, maximum } }
      );
    }
    return value;
  }

  function parseText(control, input) {
    if (typeof input !== "string") {
      throw new CompleteEditorError(`${control.editor.label} must be text`, {
        code: "invalid_control_value",
        details: { key: control.key, input }
      });
    }
    const maxCharacters = control.editor.display?.maxCharacters ?? control.wireEvidence?.width ?? 16;
    if (input.length > maxCharacters || !/^[\x20-\x7d]*$/u.test(input)) {
      throw new CompleteEditorError(
        `${control.editor.label} accepts up to ${maxCharacters} printable ASCII characters`,
        { code: "invalid_control_value", details: { key: control.key, input, maxCharacters } }
      );
    }
    return input.padEnd(maxCharacters, " ");
  }

  function parseControlValue(control, input) {
    if (!control || typeof control !== "object") throw new TypeError("control is required");
    if (control.editor.kind === "text") return parseText(control, input);
    if (control.editor.kind === "select") return parseSelect(control, input);
    if (control.editor.kind === "switch") return parseBoolean(control, input);
    if (["range", "number"].includes(control.editor.kind)) return parseNumber(control, input);
    throw new CompleteEditorError(`Unsupported editor kind ${control.editor.kind}`, {
      code: "unsupported_editor_kind",
      details: { key: control.key, kind: control.editor.kind }
    });
  }

  function controlRow(registry, family, control, draft, ampLive) {
    const applicability = registry.applicability(control.key, draft);
    const draftValue = contracts.toneValue(draft, control.key);
    const ampValue = ampLive ? contracts.toneValue(ampLive, control.key) : undefined;
    const editable = control.editor.interaction === "edit"
      && control.policy?.productSupported === true
      && control.policy?.editableDocument === true
      && control.policy?.safetyExcluded !== true;
    return Object.freeze({
      key: control.key,
      block: control.block,
      parameter: control.parameter,
      familyId: family.id,
      familyLabel: family.label,
      parameterGroup: control.parameterGroup,
      label: control.editor.label,
      description: control.editor.description || "Verified parameter; detailed musical description pending.",
      role: control.editor.role,
      kind: control.editor.kind,
      interaction: control.editor.interaction,
      editable,
      applicability: applicability.state,
      missingSelectors: Object.freeze([...applicability.missingSelectors]),
      draftValue,
      ampValue,
      draftDisplay: formatControlValue(control, draftValue),
      ampDisplay: formatControlValue(control, ampValue),
      differs: ampValue !== undefined && !Object.is(draftValue, ampValue),
      minimum: control.valueContract.minimum,
      maximum: control.valueContract.maximum,
      options: Object.freeze((control.editor.enumValues || []).map(option => Object.freeze({ ...option }))),
      display: Object.freeze({ ...(control.editor.display || {}) }),
      dynamicEditor: control.editor.dynamicEditor
        ? Object.freeze({ ...control.editor.dynamicEditor })
        : null,
      wireEvidence: Object.freeze({ ...(control.wireEvidence || {}) })
    });
  }

  class CompleteEditorModel {
    constructor(registry) {
      if (!registry || typeof registry.summary !== "function") {
        throw new TypeError("registry must be an EditorContractRegistry");
      }
      const summary = registry.summary();
      if (summary.controls !== 2292 || summary.editable !== 2287 || summary.inspectOnly !== 5) {
        throw new CompleteEditorError("complete editor registry has unexpected coverage", {
          code: "editor_coverage_mismatch",
          details: summary
        });
      }
      this.registry = registry;
      this.summary = Object.freeze({ ...summary });
      Object.freeze(this);
    }

    families({ draft, ampLive = null, query = "" } = {}) {
      requireDocument(draft, "draft");
      if (ampLive) requireDocument(ampLive, "ampLive");
      const needle = normalizedText(query);
      return this.registry.families.map(family => {
        const rows = family.controls
          .map(control => controlRow(this.registry, family, control, draft, ampLive))
          .filter(row => !needle || normalizedText([
            row.familyLabel, row.label, row.description, row.role, row.key, row.draftDisplay, row.ampDisplay
          ].join(" ")).includes(needle));
        const states = rows.reduce((counts, row) => {
          counts[row.applicability] += 1;
          if (row.editable) counts.editable += 1;
          else counts.inspectOnly += 1;
          if (row.differs) counts.differences += 1;
          return counts;
        }, { active: 0, inactive: 0, unknown: 0, editable: 0, inspectOnly: 0, differences: 0 });
        return Object.freeze({
          id: family.id,
          label: family.label,
          rows: Object.freeze(rows),
          counts: Object.freeze(states)
        });
      }).filter(family => family.rows.length > 0);
    }

    row(key, { draft, ampLive = null } = {}) {
      requireDocument(draft, "draft");
      if (ampLive) requireDocument(ampLive, "ampLive");
      const control = this.registry.control(key);
      if (!control) return null;
      const family = this.registry.families.find(candidate => candidate.controls.includes(control));
      return controlRow(this.registry, family, control, draft, ampLive);
    }

    editCommand({ workbench, key, input, allowInactive = false } = {}) {
      if (!workbench || typeof workbench !== "object" || Array.isArray(workbench)) {
        throw new TypeError("workbench state is required");
      }
      const control = this.registry.control(key);
      if (!control) {
        throw new CompleteEditorError(`Unknown editor control ${key}`, { code: "unknown_control" });
      }
      const row = this.row(key, { draft: workbench.document });
      if (!row.editable) {
        throw new CompleteEditorError(`${row.label} is inspect-only`, {
          code: "inspect_only_control",
          details: { key }
        });
      }
      if (row.applicability === "unknown") {
        throw new CompleteEditorError(`${row.label} applicability is unresolved`, {
          code: "unresolved_control_applicability",
          details: { key, missingSelectors: row.missingSelectors }
        });
      }
      if (row.applicability === "inactive" && allowInactive !== true) {
        throw new CompleteEditorError(`${row.label} belongs to an inactive algorithm`, {
          code: "inactive_control_confirmation_required",
          details: { key }
        });
      }
      if (typeof workbench.draftId !== "string" || !workbench.draftId) {
        throw new CompleteEditorError("Workbench Draft identity is missing", { code: "draft_identity_missing" });
      }
      if (!Number.isInteger(workbench.version) || workbench.version < 0) {
        throw new CompleteEditorError("Workbench Draft version is missing", { code: "draft_identity_missing" });
      }
      return Object.freeze({
        draftId: workbench.draftId,
        expectedVersion: workbench.version,
        block: control.block,
        parameter: control.parameter,
        value: parseControlValue(control, input),
        origin: EDIT_ORIGIN,
        applicability: row.applicability,
        audibleInCurrentAlgorithm: row.applicability === "active"
      });
    }
  }

  return Object.freeze({
    CompleteEditorError,
    CompleteEditorModel,
    EDIT_ORIGIN,
    formatControlValue,
    parseControlValue
  });
});
