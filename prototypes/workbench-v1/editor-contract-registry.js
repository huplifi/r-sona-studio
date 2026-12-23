/*
 * Complete browser registry for the verified KATANA-100 tone editor manifests.
 *
 * The registry indexes and evaluates contracts; it never owns or mutates tone
 * values. Inactive algorithm-specific controls remain discoverable so the UI
 * can expose complete technical depth without pretending every control applies
 * to the currently selected algorithm.
 */
(function exposeEditorContractRegistry(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.KatanaEditorContracts = api;
})(typeof globalThis === "object" ? globalThis : this, () => {
  "use strict";

  const MANIFEST_FORMAT = "katana-gen3-editor-family";
  const DEFAULT_MANIFEST_NAMES = Object.freeze([
    "editor-manifest.active-effect-colors.json",
    "editor-manifest.amp-expression-function.json",
    "editor-manifest.amp-footswitch-assignments.json",
    "editor-manifest.amp.json",
    "editor-manifest.booster.json",
    "editor-manifest.contour-active.json",
    "editor-manifest.contour.json",
    "editor-manifest.controller-parameter-assignments.json",
    "editor-manifest.delay.json",
    "editor-manifest.gafc-expression-1-function.json",
    "editor-manifest.gafc-expression-2-function.json",
    "editor-manifest.gafc-expression-3-function.json",
    "editor-manifest.gafc-footswitch-assignments.json",
    "editor-manifest.mod-fx.json",
    "editor-manifest.noise-suppressor.json",
    "editor-manifest.panel-knob-mirrors.json",
    "editor-manifest.patch-eq-controls.json",
    "editor-manifest.patch-eq-graphic.json",
    "editor-manifest.patch-eq-parametric.json",
    "editor-manifest.patch-routing-core.json",
    "editor-manifest.pedal-fx-controls.json",
    "editor-manifest.pedal-fx-details.json",
    "editor-manifest.reverb.json",
    "editor-manifest.send-return.json",
    "editor-manifest.shared-effect-switches.json",
    "editor-manifest.solo-eq.json",
    "editor-manifest.solo.json",
    "editor-manifest.tone-identity.json"
  ]);

  class EditorContractError extends Error {
    constructor(message, { code = "invalid_editor_contract", details = null, cause } = {}) {
      super(message, cause ? { cause } : undefined);
      this.name = "EditorContractError";
      this.code = code;
      this.details = details;
    }
  }

  function splitControlKey(key) {
    if (typeof key !== "string") return null;
    const divider = key.lastIndexOf("/");
    if (divider <= 0 || divider === key.length - 1) return null;
    return { block: key.slice(0, divider), parameter: key.slice(divider + 1) };
  }

  function toneValue(document, key) {
    const parts = splitControlKey(key);
    if (!parts) return undefined;
    return document?.parameters?.[parts.block]?.[parts.parameter];
  }

  function evaluateExpression(expression, document, missingSelectors) {
    if (!expression || typeof expression !== "object") return null;
    if (expression.constant === true) return true;
    if (expression.constant === false) return false;
    if (Array.isArray(expression.allOf)) {
      let unknown = false;
      for (const item of expression.allOf) {
        const result = evaluateExpression(item, document, missingSelectors);
        if (result === false) return false;
        if (result === null) unknown = true;
      }
      return unknown ? null : true;
    }
    if (Array.isArray(expression.anyOf)) {
      let unknown = false;
      for (const item of expression.anyOf) {
        const result = evaluateExpression(item, document, missingSelectors);
        if (result === true) return true;
        if (result === null) unknown = true;
      }
      return unknown ? null : false;
    }
    if (typeof expression.selectorKey === "string" && Array.isArray(expression.values)) {
      const value = toneValue(document, expression.selectorKey);
      if (value === undefined) {
        missingSelectors.add(expression.selectorKey);
        return null;
      }
      return expression.values.includes(value);
    }
    return null;
  }

  function controlApplicability(control, family, document) {
    const gate = control?.semantics?.gate;
    const missingSelectors = new Set();
    if (!gate || gate.kind === "always-applicable" || gate.kind === "algorithm-selector") {
      return { state: "active", active: true, missingSelectors: [] };
    }

    let result = null;
    if (gate.kind === "active-for-selector-values") {
      result = evaluateExpression({ selectorKey: gate.selectorKey, values: gate.values }, document, missingSelectors);
    } else if (gate.kind === "condition-expression") {
      const expression = family?.conditionContracts?.[gate.conditionId];
      result = evaluateExpression(expression, document, missingSelectors);
    }

    return {
      state: result === true ? "active" : result === false ? "inactive" : "unknown",
      active: result,
      missingSelectors: [...missingSelectors]
    };
  }

  function validateManifest(manifest, sourceName) {
    if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
      throw new EditorContractError(`${sourceName} is not a manifest document`);
    }
    if (manifest.format !== MANIFEST_FORMAT) {
      throw new EditorContractError(`${sourceName} has unsupported format ${manifest.format || "(missing)"}`);
    }
    if (typeof manifest.schemaSha256 !== "string" || !manifest.schemaSha256) {
      throw new EditorContractError(`${sourceName} has no schema identity`);
    }
    if (typeof manifest.family?.id !== "string" || !manifest.family.id) {
      throw new EditorContractError(`${sourceName} has no family identity`);
    }
    if (!Array.isArray(manifest.controls)) {
      throw new EditorContractError(`${sourceName} has no controls array`);
    }
    for (const control of manifest.controls) {
      if (typeof control?.key !== "string" || !splitControlKey(control.key)) {
        throw new EditorContractError(`${sourceName} contains an invalid control key`);
      }
      if (control.scope !== "tone") {
        throw new EditorContractError(`${control.key} is not a tone control`);
      }
      const interaction = control.editor?.interaction;
      if (!new Set(["edit", "inspect"]).has(interaction)) {
        throw new EditorContractError(`${control.key} has no supported interaction policy`);
      }
    }
    return manifest;
  }

  class EditorContractRegistry {
    constructor(manifests) {
      if (!Array.isArray(manifests) || manifests.length === 0) {
        throw new TypeError("manifests must be a non-empty array");
      }
      this.manifests = [];
      this.families = [];
      this.controls = [];
      this._familiesById = new Map();
      this._controlsByKey = new Map();
      let schemaSha256 = null;

      manifests.forEach((raw, index) => {
        const manifest = validateManifest(raw, `manifest ${index + 1}`);
        if (schemaSha256 && manifest.schemaSha256 !== schemaSha256) {
          throw new EditorContractError("editor manifests do not share one schema identity", {
            code: "editor_schema_mismatch"
          });
        }
        schemaSha256 = manifest.schemaSha256;
        const familyId = manifest.family.id;
        if (this._familiesById.has(familyId)) {
          throw new EditorContractError(`duplicate editor family ${familyId}`);
        }
        const familyEntry = Object.freeze({
          id: familyId,
          label: manifest.family.label,
          manifest,
          controls: Object.freeze([...manifest.controls])
        });
        this.manifests.push(manifest);
        this.families.push(familyEntry);
        this._familiesById.set(familyId, familyEntry);
        for (const control of manifest.controls) {
          if (this._controlsByKey.has(control.key)) {
            throw new EditorContractError(`duplicate editor control ${control.key}`);
          }
          this._controlsByKey.set(control.key, { control, family: manifest.family });
          this.controls.push(control);
        }
      });

      this.schemaSha256 = schemaSha256;
      Object.freeze(this.manifests);
      Object.freeze(this.families);
      Object.freeze(this.controls);
      Object.freeze(this);
    }

    family(id) {
      return this._familiesById.get(id) || null;
    }

    control(key) {
      return this._controlsByKey.get(key)?.control || null;
    }

    controlsForFamily(id, { document } = {}) {
      const entry = this.family(id);
      if (!entry) return [];
      return entry.controls.map(control => ({
        control,
        applicability: controlApplicability(control, entry.manifest.family, document)
      }));
    }

    applicability(key, document) {
      const entry = this._controlsByKey.get(key);
      if (!entry) return null;
      return controlApplicability(entry.control, entry.family, document);
    }

    summary() {
      const editable = this.controls.filter(control => (
        control.policy?.productSupported === true &&
        control.policy?.editableDocument === true &&
        control.editor?.interaction === "edit"
      )).length;
      const inspectOnly = this.controls.filter(control => control.editor?.interaction === "inspect").length;
      return {
        schemaSha256: this.schemaSha256,
        families: this.families.length,
        controls: this.controls.length,
        editable,
        inspectOnly,
        unsupported: this.controls.filter(control => control.policy?.productSupported !== true).length,
        safetyExcluded: this.controls.filter(control => control.policy?.safetyExcluded === true).length
      };
    }
  }

  async function loadEditorContractRegistry({
    fetchImpl = globalThis.fetch,
    baseUrl = "",
    manifestNames = DEFAULT_MANIFEST_NAMES,
    signal
  } = {}) {
    if (typeof fetchImpl !== "function") throw new TypeError("fetchImpl must be a function");
    if (!Array.isArray(manifestNames) || manifestNames.length === 0) {
      throw new TypeError("manifestNames must be a non-empty array");
    }
    const prefix = typeof baseUrl === "string" ? baseUrl.replace(/\/$/, "") : "";
    const manifests = await Promise.all(manifestNames.map(async name => {
      if (typeof name !== "string" || !/^editor-manifest\.[a-z0-9-]+\.json$/.test(name)) {
        throw new EditorContractError(`unsafe editor manifest name: ${name}`);
      }
      let response;
      try {
        response = await fetchImpl(`${prefix}/generated/${name}`, {
          method: "GET",
          headers: { Accept: "application/json" },
          cache: "no-store",
          ...(signal ? { signal } : {})
        });
      } catch (cause) {
        if (cause?.name === "AbortError") throw cause;
        throw new EditorContractError(`could not load ${name}`, {
          code: "editor_manifest_unreachable",
          cause
        });
      }
      if (!response.ok) {
        throw new EditorContractError(`could not load ${name} (${response.status})`, {
          code: "editor_manifest_unavailable",
          details: { name, status: response.status }
        });
      }
      let document;
      try {
        document = JSON.parse(await response.text());
      } catch (cause) {
        throw new EditorContractError(`${name} returned invalid JSON`, {
          code: "invalid_editor_contract",
          cause
        });
      }
      return validateManifest(document, name);
    }));
    return new EditorContractRegistry(manifests);
  }

  return Object.freeze({
    DEFAULT_MANIFEST_NAMES,
    EditorContractError,
    EditorContractRegistry,
    MANIFEST_FORMAT,
    controlApplicability,
    loadEditorContractRegistry,
    splitControlKey,
    toneValue
  });
});
