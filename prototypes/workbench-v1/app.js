const stages = [
  {
    id: "pedal",
    label: "Pedal FX",
    type: "Pedal Wah",
    enabled: false,
    accent: "#a7b0ad",
    summary: "Expression-controlled effects live at a defined place in the chain.",
    role: "Before the Booster. Captured assignments remain part of the tone even when no pedal is connected.",
    switchLabel: "Active",
    options: ["Pedal Wah", "Pedal Bend", "Expression"],
    diff: 0,
    params: [
      parameter("position", "Pedal position", 0, 100, 0, 0, "Control", "Current expression position", "At the beginning of the selected signal-chain pattern.", "PRMID_PATCH_PEDALFX_PEDAL_POSITION")
    ]
  },
  {
    id: "booster",
    label: "Booster",
    type: "Metal Core",
    enabled: true,
    accent: "#f1a870",
    summary: "A deliberate clipping stage before the amplifier—not a generic level knob.",
    role: "Before the amplifier. Drive, Bottom and Tone change what the preamp receives and how it distorts.",
    switchLabel: "Active",
    options: ["Clean Boost", "T-Scream", "Centa OD", "RAT", "Metal Zone", "HM-2", "Metal Core", "Muff Fuzz"],
    diff: 3,
    params: [
      parameter("drive", "Drive", 0, 120, 72, 68, "Clipping", "Booster distortion amount", "Before the amp; increasing it changes both saturation and the spectrum entering the preamp.", "PRMID_PATCH_BOOSTER_DRIVE"),
      parameter("tone", "Tone", -50, 50, 12, 8, "Clipping", "Bipolar high-frequency balance", "A centre-zero voicing control. It is not honestly represented by a 0–100% dial.", "PRMID_PATCH_BOOSTER_TONE", { signed: true, wireOffset: 50 }),
      parameter("bottom", "Bottom", -50, 50, -6, -6, "Clipping", "Bipolar low-frequency balance", "Controls how much low-frequency energy reaches the amplifier after Booster clipping.", "PRMID_PATCH_BOOSTER_BOTTOM", { signed: true, wireOffset: 50 }),
      parameter("effectLevel", "Effect level", 0, 100, 90, 90, "Mix", "Processed Booster level", "Sets the Booster path level before the amplifier.", "PRMID_PATCH_BOOSTER_EFFECT_LEVEL"),
      parameter("directMix", "Direct mix", 0, 100, 0, 0, "Mix", "Unprocessed signal mixed with Booster", "Zero means the amplifier receives only the processed Booster path from this block.", "PRMID_PATCH_BOOSTER_DIRECT_MIX"),
      booleanParameter("solo", "Booster solo", false, false, "Solo", "Independent Booster solo state", "This is a switch, not a rotary control.", "PRMID_PATCH_BOOSTER_SOLO_SW")
    ]
  },
  {
    id: "mod",
    label: "Mod",
    type: "Chorus",
    enabled: false,
    accent: "#c59be9",
    summary: "Pitch and modulation algorithms share one constrained chain stage.",
    role: "Before the amplifier in this chain pattern. Retained inactive-algorithm values remain inspectable.",
    switchLabel: "Active",
    options: ["Chorus", "Phaser", "Flanger", "Harmonist", "Pitch Shifter"],
    diff: 0,
    params: [parameter("rate", "Rate", 0, 100, 42, 42, "Modulation", "Modulation speed", "Only active when the selected algorithm uses Rate.", "PRMID_PATCH_FX_DETAIL_CHORUS_RATE")]
  },
  {
    id: "fx",
    label: "FX",
    type: "Graphic EQ",
    enabled: true,
    accent: "#b2d37c",
    summary: "A general-purpose algorithm stage with exact retained settings.",
    role: "Before EQ1 and the amplifier in this chain pattern.",
    switchLabel: "Active",
    options: ["Graphic EQ", "Parametric EQ", "Compressor", "Limiter", "Octave", "Heavy Octave"],
    diff: 1,
    params: [parameter("level", "Level", -20, 20, 0, 0, "Output", "Algorithm output trim", "Balances the FX block before EQ1.", "PRMID_PATCH_FX_DETAIL_GEQ_LEVEL", { signed: true, unit: "dB", wireOffset: 20 })]
  },
  {
    id: "eq1",
    label: "EQ1",
    type: "Parametric",
    enabled: true,
    accent: "#8fd7a8",
    summary: "The first dedicated tone EQ, placed before the amplifier here.",
    role: "Pre-distortion EQ. Small low-frequency changes can strongly alter how the amplifier clips.",
    switchLabel: "Active",
    options: ["Parametric", "Graphic"],
    diff: 2,
    params: [
      parameter("lowGain", "Low gain", -20, 20, -3, -1, "Bands", "Low-shelf gain", "Before distortion; reducing lows here is not equivalent to reducing Bass after clipping.", "PRMID_PATCH_EQ1_PEQ_LOW_GAIN", { signed: true, unit: "dB", wireOffset: 20 }),
      parameter("midGain", "Mid gain", -20, 20, 2, 2, "Bands", "Parametric mid-band gain", "Shapes the spectrum entering the amplifier.", "PRMID_PATCH_EQ1_PEQ_MID1_GAIN", { signed: true, unit: "dB", wireOffset: 20 }),
      parameter("level", "Level", -20, 20, 0, 0, "Output", "EQ output trim", "Changes the level driving the amplifier.", "PRMID_PATCH_EQ1_PEQ_LEVEL", { signed: true, unit: "dB", wireOffset: 20 })
    ]
  },
  {
    id: "amp",
    label: "Amp",
    type: "Brown",
    enabled: true,
    accent: "#dbc18c",
    summary: "The core gain structure. Changes here reshape every stage that follows.",
    role: "After EQ1 and before EQ2, volume, delay and reverb. More gain changes the character of every downstream stage.",
    switchLabel: "Variation",
    switchValue: false,
    options: ["Acoustic", "Clean", "Pushed", "Crunch", "Lead", "Brown"],
    diff: 3,
    params: [
      parameter("gain", "Gain", 0, 100, 60, 58, "Gain structure", "Preamp drive", "Before EQ2, volume, delay and reverb. More gain changes their input character.", "PRMID_PATCH_AMP_GAIN"),
      parameter("volume", "Volume", 0, 100, 100, 100, "Gain structure", "Tone volume before later stages", "Balances the amp model inside the stored tone; it is not the physical Master control.", "PRMID_PATCH_AMP_VOLUME"),
      parameter("bass", "Bass", 0, 100, 85, 85, "Tone stack", "Amplifier bass control", "Part of the amplifier's tone stack, after the pre-distortion EQ1 position in this chain.", "PRMID_PATCH_AMP_BASS"),
      parameter("middle", "Middle", 0, 100, 70, 68, "Tone stack", "Amplifier middle control", "Interacts with Bass and Treble rather than acting as an isolated percentage.", "PRMID_PATCH_AMP_MIDDLE"),
      parameter("treble", "Treble", 0, 100, 30, 30, "Tone stack", "Amplifier treble control", "Shapes upper-frequency energy before Presence and downstream ambience.", "PRMID_PATCH_AMP_TREBLE"),
      parameter("presence", "Presence", 0, 100, 35, 38, "Power character", "Upper-frequency power-amp character", "Distinct from Treble and from the physical listening environment.", "PRMID_PATCH_AMP_PRESENCE"),
      parameter("resonance", "Resonance", 0, 100, 50, 50, "Power character", "Low-frequency power-amp character", "Changes low-end response independently from Cab Resonance and Bass.", "PRMID_PATCH_AMP_RESONANCE")
    ]
  },
  {
    id: "eq2",
    label: "EQ2",
    type: "Parametric",
    enabled: true,
    accent: "#7fcbb0",
    summary: "The second dedicated EQ, positioned after the amplifier here.",
    role: "Post-distortion correction. This changes the finished spectrum without changing what the amplifier distorted.",
    switchLabel: "Active",
    options: ["Parametric", "Graphic"],
    diff: 0,
    params: [
      parameter("lowGain", "Low gain", -20, 20, -1, -1, "Bands", "Post-amp low-shelf gain", "Shapes the already-distorted signal.", "PRMID_PATCH_EQ2_PEQ_LOW_GAIN", { signed: true, unit: "dB", wireOffset: 20 }),
      parameter("highGain", "High gain", -20, 20, -2, -2, "Bands", "Post-amp high-shelf gain", "Useful for finished fizz control without altering clipping.", "PRMID_PATCH_EQ2_PEQ_HIGH_GAIN", { signed: true, unit: "dB", wireOffset: 20 })
    ]
  },
  {
    id: "fv",
    label: "FV",
    type: "Foot volume",
    enabled: true,
    accent: "#b7c4bf",
    summary: "Stored foot-volume behavior with explicit placement.",
    role: "After EQ2 and before the loop and time-based effects.",
    switchLabel: "Active",
    options: ["Foot volume"],
    diff: 0,
    params: [parameter("level", "Level", 0, 100, 100, 100, "Control", "Current stored foot-volume level", "Controls downstream level without changing amplifier gain.", "PRMID_PATCH_FV_LEVEL")]
  },
  {
    id: "send",
    label: "Loop",
    type: "Series",
    enabled: false,
    accent: "#b7c4bf",
    summary: "The physical send/return loop is a constrained stage, not free routing.",
    role: "After foot volume and before Delay1 in this chain pattern.",
    switchLabel: "Active",
    options: ["Series", "Parallel"],
    diff: 0,
    params: [parameter("returnLevel", "Return level", 0, 100, 100, 100, "Loop", "Effect-return level", "Controls returned external signal before the delay stages.", "PRMID_PATCH_S_R_RETURN_LEVEL")]
  },
  {
    id: "delay1",
    label: "Delay 1",
    type: "SDE-3000",
    enabled: true,
    accent: "#73bce5",
    summary: "The first time-based stage, represented in real time rather than a generic dial position.",
    role: "After the loop and before Delay2 and Reverb.",
    switchLabel: "Active",
    options: ["Digital", "Analog", "Tape Echo", "SDE-3000"],
    diff: 2,
    params: [
      parameter("time", "Time", 1, 2000, 380, 420, "Timing", "Delay time", "Sets the audible repeat spacing. The primary value is milliseconds, not percent.", "PRMID_PATCH_DELAY_TIME", { unit: "ms" }),
      parameter("feedback", "Feedback", 0, 100, 22, 22, "Repeats", "Signal returned into the delay", "Controls repeat persistence and possible buildup.", "PRMID_PATCH_DELAY_FEEDBACK"),
      parameter("effectLevel", "Effect level", 0, 100, 18, 24, "Mix", "Delayed-path level", "Balances repeats before Delay2 and Reverb.", "PRMID_PATCH_DELAY_EFFECT_LEVEL")
    ]
  },
  {
    id: "delay2",
    label: "Delay 2",
    type: "Digital",
    enabled: false,
    accent: "#84aee6",
    summary: "A second independent delay stage retained even when inactive.",
    role: "After Delay1 and before Reverb.",
    switchLabel: "Active",
    options: ["Digital", "Analog", "Tape Echo"],
    diff: 0,
    params: [parameter("time", "Time", 1, 2000, 540, 540, "Timing", "Delay time", "Inactive values remain available for exact preset reproduction.", "PRMID_PATCH_DELAY_TIME", { unit: "ms" })]
  },
  {
    id: "reverb",
    label: "Reverb",
    type: "Plate",
    enabled: true,
    accent: "#a794e8",
    summary: "The final ambience stage before the output system.",
    role: "After both delays. Reverb level changes the final wet balance without altering amplifier clipping.",
    switchLabel: "Active",
    options: ["Room", "Hall 1", "Hall 2", "Plate", "Spring"],
    diff: 1,
    params: [
      parameter("time", "Time", 0.1, 10, 2.8, 2.8, "Space", "Reverb decay time", "Describes audible decay in seconds rather than normalized range position.", "PRMID_PATCH_REVERB_TIME", { unit: "s", step: 0.1 }),
      parameter("effectLevel", "Effect level", 0, 100, 16, 22, "Mix", "Reverberant-path level", "The final stored ambience balance.", "PRMID_PATCH_REVERB_EFFECT_LEVEL")
    ]
  }
];

// Draft and Amp Live bind independently to their service documents.
// Custom display metadata is shared, while transport-facing identity and switch
// state can diverge just like parameter values do.
stages.forEach(stage => {
  stage.ampType = stage.type;
  stage.ampEnabled = stage.enabled;
  stage.liveBound = false;
  if (Object.hasOwn(stage, "switchValue")) stage.ampSwitchValue = stage.switchValue;
});
const ampStage = stages.find(stage => stage.id === "amp");
// This order is the Gen 3 AMP_TYPE enum (editor-manifest.amp.json).
ampStage.algorithmOptions = ampStage.options.map((label, value) => ({label, value}));
ampStage.typeContractKey = "PATCH%AMP/PRMID_PATCH_AMP_TYPE";
ampStage.switchContractKey = "PATCH%AMP/PRMID_PATCH_AMP_PREAMP_VARIATION";

const BOOSTER_MANIFEST_URL = "../../generated/editor-manifest.booster.json";
const MOD_FX_MANIFEST_URL = "../../generated/editor-manifest.mod-fx.json";
const PATCH_EQ_MANIFEST_URLS = {
  controls: "../../generated/editor-manifest.patch-eq-controls.json",
  parametric: "../../generated/editor-manifest.patch-eq-parametric.json",
  graphic: "../../generated/editor-manifest.patch-eq-graphic.json"
};
const RETAINED_TIME_MANIFEST_URLS = {
  delay: "../../generated/editor-manifest.delay.json",
  reverb: "../../generated/editor-manifest.reverb.json"
};
const RETAINED_SLOTS = [
  { value: 0, hardwareSlot: 1, id: "green", label: "Green", compact: "G", color: "#79dca4" },
  { value: 1, hardwareSlot: 2, id: "red", label: "Red", compact: "R", color: "#ef7f78" },
  { value: 2, hardwareSlot: 3, id: "yellow", label: "Yellow", compact: "Y", color: "#e5c866" }
];
const RETAINED_STAGE_CONTRACTS = {
  booster: { selectionParameter: "PRMID_PATCH_COLOR_BOOSTER_COLOR", baseSlot: 1 },
  mod: { selectionParameter: "PRMID_PATCH_COLOR_MOD_COLOR", baseSlot: 1 },
  fx: { selectionParameter: "PRMID_PATCH_COLOR_FX_COLOR", baseSlot: 4 },
  delay1: { selectionParameter: "PRMID_PATCH_COLOR_DELAY_COLOR", baseSlot: 1 },
  delay2: { selectionParameter: "PRMID_PATCH_COLOR_DELAY_COLOR", baseSlot: 4 },
  reverb: { selectionParameter: "PRMID_PATCH_COLOR_REVERB_COLOR", baseSlot: 1 }
};
let boosterContractStatus = "loading";
let boosterContractError = "";
let modFxContractStatus = "loading";
let modFxContractError = "";
let patchEqContractStatus = "loading";
let patchEqContractError = "";
let retainedGenericContractStatus = "loading";
let retainedGenericContractError = "";

const parameterCategories = [
  { id: "all", label: "All", stageIds: null },
  { id: "amplifier", label: "Amplifier", stageIds: ["amp"] },
  { id: "booster", label: "Booster", stageIds: ["booster"] },
  { id: "modulation", label: "Mod & FX", stageIds: ["mod", "fx"] },
  { id: "time", label: "Delay & Reverb", stageIds: ["delay1", "delay2", "reverb"] },
  { id: "eq", label: "EQ", stageIds: ["eq1", "eq2"] },
  { id: "routing", label: "Routing & Control", stageIds: ["pedal", "fv", "send"] }
];

const parameterStageOrder = ["amp", "booster", "mod", "fx", "delay1", "delay2", "reverb", "eq1", "eq2", "pedal", "fv", "send"];

function parameter(id, label, min, max, draft, amp, group, meaning, relationship, stableId, options = {}) {
  const wireOffset = options.wireOffset || 0;
  const encodedMin = min + wireOffset;
  const encodedMax = max + wireOffset;
  const safeSingleByte = options.step === undefined || options.step >= 1;
  return {
    id,
    label,
    min,
    max,
    draft,
    amp,
    group,
    meaning,
    relationship,
    stableId,
    kind: "range",
    unit: options.unit || "",
    signed: Boolean(options.signed),
    step: options.step || 1,
    wireOffset,
    encoding: options.encoding || (safeSingleByte && encodedMin >= 0 && encodedMax <= 127 ? "INTEGER1x7" : "Schema-defined"),
    contractKey: options.contractKey || "",
    semanticRole: options.semanticRole || "",
    displayContract: options.displayContract || null,
    enumValues: options.enumValues || [],
    semanticSourceIds: options.semanticSourceIds || []
  };
}

function booleanParameter(id, label, draft, amp, group, meaning, relationship, stableId, options = {}) {
  return {
    id,
    label,
    min: 0,
    max: 1,
    draft,
    amp,
    group,
    meaning,
    relationship,
    stableId,
    kind: "boolean",
    unit: "",
    signed: false,
    step: 1,
    wireOffset: 0,
    encoding: options.encoding || "INTEGER1x7",
    contractKey: options.contractKey || "",
    semanticRole: options.semanticRole || "",
    displayContract: options.displayContract || null,
    enumValues: options.enumValues || [],
    semanticSourceIds: options.semanticSourceIds || []
  };
}

function retainedSlotDefinition(value) {
  return RETAINED_SLOTS.find(slot => slot.value === Number(value)) || RETAINED_SLOTS[0];
}

function initializeRetainedStage(stage, slots, { selectionParameter, draftSlotValue = 0, ampSlotValue = 0 }) {
  stage.retainedSlots = slots;
  stage.selectionContractKey = `PATCH%COLOR/${selectionParameter}`;
  stage.draftSlotValue = draftSlotValue;
  stage.ampSlotValue = ampSlotValue;
  activateRetainedSlot(stage);
}

function retainedSlot(stage, value) {
  return stage.retainedSlots?.find(slot => slot.color.value === Number(value)) || null;
}

// Effect/algorithm canonical names arrive from the schema in mixed casing (some
// families Title Case, others UPPERCASE extraction artifacts). Present them in a
// consistent, non-shouting display case while preserving acronyms (EQ, DS…) and
// model tokens with digits (GE-10, SDE-3000, HM-2). The exact canonical string
// stays available via data attributes / aria for identity.
const NAME_CASE_PRESERVE = new Set(["EQ", "DS", "OD", "NS", "FV", "HM", "GE", "SDE", "RAT", "GUV", "DST", "FX", "DC", "AC"]);
function displayEffectName(name) {
  if (!name) return name;
  return String(name).replace(/[A-Za-z0-9.'+-]*[A-Za-z][A-Za-z0-9.'+-]*/g, token => {
    const upper = token.toUpperCase();
    if (NAME_CASE_PRESERVE.has(upper)) return upper;
    if (/\d/.test(token)) return token;
    return token.replace(/[A-Za-z]+/g, word => word[0].toUpperCase() + word.slice(1).toLowerCase());
  });
}

function retainedSelectionPeers(stage) {
  if (stage.selectionContractKey === "PATCH%COLOR/PRMID_PATCH_COLOR_DELAY_COLOR") {
    return stages.filter(item => item.selectionContractKey === stage.selectionContractKey);
  }
  return [stage];
}

function setDraftRetainedSlot(stage, value) {
  retainedSelectionPeers(stage).forEach(peer => {
    captureRetainedSlotIdentity(peer);
    peer.draftSlotValue = Number(value);
    activateRetainedSlot(peer);
  });
}

function visibleRetainedSlotValue(stage) {
  return currentView === "amp" ? stage.ampSlotValue : stage.draftSlotValue;
}

function activeRetainedSlot(stage) {
  return retainedSlot(stage, visibleRetainedSlotValue(stage));
}

function captureRetainedSlotIdentity(stage) {
  const slot = stage.activeRetainedSlot;
  if (!slot) return;
  slot.type = stage.type;
  slot.typeValue = stage.typeValue;
  slot.ampType = stage.ampType;
  slot.ampTypeValue = stage.ampTypeValue;
}

function activateRetainedSlot(stage) {
  if (!stage.retainedSlots?.length) return;
  const slot = activeRetainedSlot(stage) || stage.retainedSlots[0];
  stage.activeRetainedSlot = slot;
  stage.algorithmOptions = slot.algorithmOptions;
  stage.options = slot.algorithmOptions.map(option => option.label);
  stage.type = slot.type;
  stage.typeValue = slot.typeValue;
  stage.ampType = slot.ampType;
  stage.ampTypeValue = slot.ampTypeValue;
  stage.typeContractKey = slot.typeContractKey;
  if (slot.kind === "mod-fx") {
    stage.modFxDetailControls = slot.detailControls;
    stage.modFxValues = slot.values;
    stage.modFxSlot = slot.hardwareSlot;
    activateModFxAlgorithm(stage, currentView === "amp" ? "amp" : "draft");
  } else {
    stage.params = slot.params;
  }
  if (!stage.params.some(param => param.id === selectedParameterId)) {
    selectedParameterId = stage.params[0]?.id || "";
  }
}

function boosterSampleValue(slotValue, parameterId, source) {
  const samples = {
    PRMID_PATCH_BOOSTER_DRIVE: { draft: 72, amp: 68 },
    PRMID_PATCH_BOOSTER_BOTTOM: { draft: -6, amp: -6 },
    PRMID_PATCH_BOOSTER_TONE: { draft: 12, amp: 8 },
    PRMID_PATCH_BOOSTER_SOLO_SW: { draft: false, amp: false },
    PRMID_PATCH_BOOSTER_SOLO_LEVEL: { draft: 74, amp: 70 },
    PRMID_PATCH_BOOSTER_EFFECT_LEVEL: { draft: 90, amp: 90 },
    PRMID_PATCH_BOOSTER_DIRECT_MIX: { draft: 0, amp: 0 }
  };
  const slotOffsets = [0, -14, 9];
  const value = samples[parameterId]?.[source];
  if (typeof value !== "number" || parameterId !== "PRMID_PATCH_BOOSTER_DRIVE") return value;
  return clamp(value + slotOffsets[slotValue], 0, 120);
}

function boosterParameterGroup(role) {
  if (["drive", "low-frequency-balance", "tone"].includes(role)) return "Clipping";
  if (role.startsWith("solo")) return "Solo";
  return "Mix";
}

function hydrateBoosterFromManifest(document) {
  if (document?.format !== "katana-gen3-editor-family" || document?.family?.id !== "booster") {
    throw new Error("unexpected Booster editor-family document");
  }
  if (document.controls.length !== 24 || document.family.algorithms !== 23) {
    throw new Error("Booster contract is not complete");
  }
  const booster = stages.find(stage => stage.id === "booster");
  booster.switchContractKey = "PATCH%SW/PRMID_PATCH_SW_BOOSTER_SW";
  booster.semanticCoverage = {
    status: "complete",
    algorithms: document.family.algorithms,
    parameters: document.family.parametersPerSlot,
    schemaSha256: document.schemaSha256,
    sources: document.sources.length
  };
  const preferredAlgorithms = ["metal-core", "t-scream", "muff-fuzz"];
  const slots = RETAINED_SLOTS.map((color, slotIndex) => {
    const hardwareSlot = slotIndex + 1;
    const controls = document.controls.filter(control => control.block === `PATCH%BOOSTER(${hardwareSlot})`);
    const selector = controls.find(control => control.parameter === "PRMID_PATCH_BOOSTER_TYPE");
    if (controls.length !== 8 || !selector || selector.editor.enumCoverage !== "complete" || selector.editor.enumValues.length !== 23) {
      throw new Error(`Booster ${color.label} slot contract is incomplete`);
    }
    const algorithmOptions = selector.editor.enumValues.map(option => ({
      value: option.value,
      id: option.id,
      label: option.label,
      summary: option.summary
    }));
    const currentAlgorithm = algorithmOptions.find(option => option.id === preferredAlgorithms[slotIndex])
      || algorithmOptions.find(option => option.value === selector.valueContract.initial);
    const params = controls.filter(control => control.parameter !== selector.parameter).map(control => {
      const role = control.editor.role || "parameter";
      const draft = boosterSampleValue(color.value, control.parameter, "draft") ?? control.valueContract.initial;
      const amp = boosterSampleValue(color.value, control.parameter, "amp") ?? draft;
      const options = {
        signed: control.editor.display?.primaryFormat === "signed-native",
        wireOffset: control.wireEvidence.valueOffset,
        encoding: control.wireEvidence.encoding,
        contractKey: control.key,
        semanticRole: role,
        displayContract: control.editor.display,
        semanticSourceIds: control.semantics.sourceIds
      };
      const id = role;
      const group = boosterParameterGroup(role);
      const relationship = role === "drive"
        ? "Before the amp; changing it alters both saturation and the spectrum entering the preamp."
        : booster.role;
      if (control.editor.kind === "switch") {
        return booleanParameter(
          id, control.editor.label, Boolean(draft), Boolean(amp), group,
          control.editor.description, relationship, control.parameter, options
        );
      }
      return parameter(
        id,
        control.editor.label,
        control.valueContract.minimum,
        control.valueContract.maximum,
        draft,
        amp,
        group,
        control.editor.description,
        relationship,
        control.parameter,
        options
      );
    });
    return {
      color,
      hardwareSlot,
      kind: "booster",
      algorithmOptions,
      type: currentAlgorithm.label,
      typeValue: currentAlgorithm.value,
      ampType: currentAlgorithm.label,
      ampTypeValue: currentAlgorithm.value,
      typeContractKey: selector.key,
      params
    };
  });
  initializeRetainedStage(booster, slots, {
    selectionParameter: RETAINED_STAGE_CONTRACTS.booster.selectionParameter,
    draftSlotValue: 0,
    ampSlotValue: 1
  });
  booster.summary = activeRetainedSlot(booster)?.algorithmOptions.find(option => option.value === booster.typeValue)?.summary || booster.summary;
  boosterContractStatus = "complete";
  boosterContractError = "";
  app.dataset.boosterContract = "complete";
}

async function loadBoosterEditorContract() {
  try {
    const response = await fetch(BOOSTER_MANIFEST_URL, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    hydrateBoosterFromManifest(await response.json());
  } catch (error) {
    boosterContractStatus = "error";
    boosterContractError = error instanceof Error ? error.message : String(error);
    app.dataset.boosterContract = "error";
  }
}

function captureModFxValues(stage) {
  if (!stage.modFxValues) stage.modFxValues = new Map();
  stage.params.forEach(param => {
    if (!param.contractKey) return;
    stage.modFxValues.set(param.stableId, { draft: param.draft, amp: param.amp });
  });
}

function modFxParametersForSlot(stage, slot, source = "draft") {
  const algorithmValue = source === "amp" ? slot.ampTypeValue : slot.typeValue;
  const activeControls = slot.detailControls.filter(control =>
    control.semantics.gate.values.includes(algorithmValue)
  );
  return activeControls.map(control => {
    const eqDecibel = /_GEQ_(?:31Hz|62Hz|125Hz|250Hz|500Hz|1kHz|2kHz|4kHz|8kHz|16kHz|LEVEL)$/.test(control.parameter)
      || /_PEQ_(?:LOW_GAIN|LOWMID_GAIN|HIGHMID_GAIN|HIGH_GAIN|LEVEL)$/.test(control.parameter);
    const retained = slot.values.get(control.parameter) || {
      draft: control.valueContract.initial,
      amp: control.valueContract.initial
    };
    return parameter(
      control.parameter,
      control.editor.label,
      control.valueContract.minimum,
      control.valueContract.maximum,
      retained.draft,
      retained.amp,
      source === "amp" ? slot.ampType : slot.type,
      `Verified ${source === "amp" ? slot.ampType : slot.type} parameter. Detailed musical description is still pending.`,
      stage.role,
      control.parameter,
      {
        signed: control.valueContract.minimum < 0 && control.valueContract.maximum > 0,
        unit: eqDecibel ? "dB" : "",
        wireOffset: control.wireEvidence.valueOffset,
        encoding: control.wireEvidence.encoding,
        contractKey: control.key,
        displayContract: control.editor.display,
        enumValues: control.editor.enumValues,
        semanticSourceIds: control.semantics.sourceIds
      }
    );
  });
}

function activateModFxAlgorithm(stage, source = "draft") {
  captureModFxValues(stage);
  stage.params = modFxParametersForSlot(stage, stage.activeRetainedSlot, source);
  if (!stage.params.some(param => param.id === selectedParameterId)) {
    selectedParameterId = stage.params[0]?.id || "";
  }
}

function buildModFxSlot(document, color, hardwareSlot, preferredAlgorithmId) {
  const selectorBlock = `PATCH%FX(${hardwareSlot})`;
  const detailBlock = `PATCH%FX_DETAIL(${hardwareSlot})`;
  const selector = document.controls.find(control =>
    control.block === selectorBlock && control.parameter === "PRMID_PATCH_FX_TYPE"
  );
  const details = document.controls.filter(control => control.block === detailBlock);
  if (!selector || details.length !== 210) {
    throw new Error(`${color.label} retained-slot contract is incomplete`);
  }
  const algorithmOptions = selector.editor.enumValues.map(option => ({
    value: option.value,
    id: option.id,
    label: option.label,
    summary: option.summary || ""
  }));
  const current = algorithmOptions.find(option => option.id === preferredAlgorithmId)
    || algorithmOptions.find(option => option.value === selector.valueContract.initial);
  const values = new Map(details.map(control => [control.parameter, {
    draft: control.valueContract.initial,
    amp: control.valueContract.initial
  }]));
  return {
    color,
    hardwareSlot,
    kind: "mod-fx",
    algorithmOptions,
    type: current.label,
    typeValue: current.value,
    ampType: current.label,
    ampTypeValue: current.value,
    typeContractKey: selector.key,
    detailControls: details,
    values
  };
}

function hydrateModFxFromManifest(document) {
  if (document?.format !== "katana-gen3-editor-family" || document?.family?.id !== "mod-fx") {
    throw new Error("unexpected MOD/FX editor-family document");
  }
  if (document.controls.length !== 1266 || document.family.algorithms !== 31) {
    throw new Error("MOD/FX contract is not complete");
  }
  const configurations = [
    { stageId: "mod", baseSlot: 1, algorithms: ["chorus", "pitch-shifter", "phaser"] },
    { stageId: "fx", baseSlot: 4, algorithms: ["graphic-eq", "parametric-eq", "heavy-octave"] }
  ];
  configurations.forEach(configuration => {
    const stage = stages.find(item => item.id === configuration.stageId);
    const slots = RETAINED_SLOTS.map((color, index) => buildModFxSlot(
      document, color, configuration.baseSlot + index, configuration.algorithms[index]
    ));
    stage.switchContractKey = configuration.stageId === "mod"
      ? "PATCH%SW/PRMID_PATCH_SW_MOD_SW"
      : "PATCH%SW/PRMID_PATCH_SW_FX_SW";
    stage.semanticCoverage = {
      status: "labels-and-gates-complete",
      algorithms: document.family.algorithms,
      parameters: document.family.detailParametersPerSlot,
      schemaSha256: document.schemaSha256,
      sources: document.sources.length
    };
    initializeRetainedStage(stage, slots, {
      selectionParameter: RETAINED_STAGE_CONTRACTS[configuration.stageId].selectionParameter,
      draftSlotValue: 0,
      ampSlotValue: configuration.stageId === "mod" ? 1 : 0
    });
  });
  modFxContractStatus = "complete";
  modFxContractError = "";
  app.dataset.modFxContract = "complete";
}

async function loadModFxEditorContract() {
  try {
    const response = await fetch(MOD_FX_MANIFEST_URL, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    hydrateModFxFromManifest(await response.json());
  } catch (error) {
    modFxContractStatus = "error";
    modFxContractError = error instanceof Error ? error.message : String(error);
    app.dataset.modFxContract = "error";
  }
}

function retainedParameterGroup(parameterId) {
  if (/_TIME|PRE_DELAY|TAP_TIME/.test(parameterId)) return "Timing";
  if (/CUT|LPF|FILTER/.test(parameterId)) return "Filtering";
  if (/MOD_|PHASE|DENSITY|SPRING_COLOR|LAYER_MODE/.test(parameterId)) return "Character";
  if (/LEVEL/.test(parameterId)) return "Mix";
  return "Parameters";
}

function genericRetainedSample(stageId, colorValue, parameterId, source, initial) {
  const samples = {
    "delay1:0:PRMID_PATCH_DELAY_TIME": { draft: 380, amp: 420 },
    "delay1:0:PRMID_PATCH_DELAY_EFFECT_LEVEL": { draft: 18, amp: 24 },
    "delay2:0:PRMID_PATCH_DELAY_TIME": { draft: 540, amp: 540 },
    "reverb:0:PRMID_PATCH_REVERB_EFFECT_LEVEL": { draft: 16, amp: 22 }
  };
  return samples[`${stageId}:${colorValue}:${parameterId}`]?.[source] ?? initial;
}

function genericRetainedParameter(stage, color, control) {
  const draft = genericRetainedSample(stage.id, color.value, control.parameter, "draft", control.valueContract.initial);
  const amp = genericRetainedSample(stage.id, color.value, control.parameter, "amp", draft);
  const options = {
    contractKey: control.key,
    encoding: control.wireEvidence.encoding,
    wireOffset: control.wireEvidence.valueOffset,
    unit: control.editor.display?.unit || "",
    semanticRole: control.editor.role,
    displayContract: control.editor.display,
    enumValues: control.editor.enumValues,
    semanticSourceIds: control.semantics.sourceIds
  };
  if (control.editor.kind === "switch") {
    return booleanParameter(control.parameter, control.editor.label, Boolean(draft), Boolean(amp), retainedParameterGroup(control.parameter), control.editor.description, stage.role, control.parameter, options);
  }
  return parameter(
    control.parameter, control.editor.label, control.valueContract.minimum, control.valueContract.maximum, draft, amp,
    retainedParameterGroup(control.parameter), control.editor.description, stage.role, control.parameter, options
  );
}

function buildGenericRetainedSlot(document, stage, color, hardwareSlot, preferredValue) {
  const path = stage.id === "reverb" ? `PATCH%REVERB(${hardwareSlot})` : `PATCH%DELAY(${hardwareSlot})`;
  const controls = document.controls.filter(control => control.block === path);
  const typeParameter = stage.id === "reverb" ? "PRMID_PATCH_REVERB_TYPE" : "PRMID_PATCH_DELAY_TYPE";
  const selector = controls.find(control => control.parameter === typeParameter);
  if (!selector || controls.length !== document.family.parametersPerSlot) {
    throw new Error(`${stage.label} ${color.label} retained-slot contract is incomplete`);
  }
  const algorithmOptions = selector.editor.enumValues.map(option => ({ ...option, summary: option.summary || `Canonical BOSS ${stage.label} algorithm retained in this hardware slot.` }));
  const current = algorithmOptions.find(option => option.value === preferredValue) || algorithmOptions[selector.valueContract.initial];
  return {
    color,
    hardwareSlot,
    kind: stage.id === "reverb" ? "reverb" : "delay",
    algorithmOptions,
    type: current.label,
    typeValue: current.value,
    ampType: current.label,
    ampTypeValue: current.value,
    typeContractKey: selector.key,
    params: controls.filter(control => control.parameter !== typeParameter).map(control => genericRetainedParameter(stage, color, control))
  };
}

function hydrateGenericRetainedStages(documents) {
  const configurations = [
    { stageId: "delay1", family: "delay", baseSlot: 1, preferred: [7, 4, 0], ampSlotValue: 1, switchParameter: "PRMID_PATCH_SW_DELAY_SW" },
    { stageId: "delay2", family: "delay", baseSlot: 4, preferred: [0, 3, 6], ampSlotValue: 0, switchParameter: "PRMID_PATCH_SW_DELAY2_SW" },
    { stageId: "reverb", family: "reverb", baseSlot: 1, preferred: [0, 1, 3], ampSlotValue: 2, switchParameter: "PRMID_PATCH_SW_REVERB_SW" }
  ];
  configurations.forEach(configuration => {
    const document = documents[configuration.family];
    if (document?.format !== "katana-gen3-editor-family" || document.family?.id !== configuration.family) {
      throw new Error(`unexpected ${configuration.family} editor-family document`);
    }
    const stage = stages.find(item => item.id === configuration.stageId);
    const slots = RETAINED_SLOTS.map((color, index) => buildGenericRetainedSlot(
      document, stage, color, configuration.baseSlot + index, configuration.preferred[index]
    ));
    stage.switchContractKey = `PATCH%SW/${configuration.switchParameter}`;
    stage.semanticCoverage = {
      status: document.family.coverage,
      algorithms: document.family.algorithms,
      parameters: document.family.parametersPerSlot,
      schemaSha256: document.schemaSha256,
      sources: document.sources.length
    };
    initializeRetainedStage(stage, slots, {
      selectionParameter: RETAINED_STAGE_CONTRACTS[configuration.stageId].selectionParameter,
      draftSlotValue: 0,
      ampSlotValue: configuration.ampSlotValue
    });
  });
  retainedGenericContractStatus = "complete";
  retainedGenericContractError = "";
  app.dataset.retainedGenericContract = "complete";
}

async function loadGenericRetainedContracts() {
  try {
    const entries = await Promise.all(Object.entries(RETAINED_TIME_MANIFEST_URLS).map(async ([key, url]) => {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) throw new Error(`${key}: HTTP ${response.status}`);
      return [key, await response.json()];
    }));
    hydrateGenericRetainedStages(Object.fromEntries(entries));
  } catch (error) {
    retainedGenericContractStatus = "error";
    retainedGenericContractError = error instanceof Error ? error.message : String(error);
    app.dataset.retainedGenericContract = "error";
  }
}

function patchEqSampleValue(slot, parameterId, source) {
  const samples = {
    "1:PRMID_PATCH_EQ_EACH_POSITION": { draft: 0, amp: 1 },
    "2:PRMID_PATCH_EQ_EACH_POSITION": { draft: 1, amp: 1 },
    "1:PRMID_PATCH_EQ_PEQ_LOW_GAIN": { draft: -3, amp: -1 },
    "1:PRMID_PATCH_EQ_PEQ_LOWMID_GAIN": { draft: 2, amp: 2 },
    "1:PRMID_PATCH_EQ_PEQ_HIGH_GAIN": { draft: -1, amp: -1 },
    "2:PRMID_PATCH_EQ_PEQ_LOW_GAIN": { draft: -1, amp: -1 },
    "2:PRMID_PATCH_EQ_PEQ_HIGH_GAIN": { draft: -2, amp: -2 },
    "1:PRMID_PATCH_EQ_GE10_250Hz": { draft: -2, amp: -1 },
    "1:PRMID_PATCH_EQ_GE10_1kHz": { draft: 2, amp: 2 },
    "2:PRMID_PATCH_EQ_GE10_8kHz": { draft: -2, amp: -2 }
  };
  return samples[`${slot}:${parameterId}`]?.[source];
}

function capturePatchEqValues(stage) {
  if (!stage.patchEqValues) stage.patchEqValues = new Map();
  stage.params.forEach(param => {
    if (!param.contractKey || param.semanticRole === "routing-position") return;
    stage.patchEqValues.set(param.stableId, { draft: param.draft, amp: param.amp });
  });
}

function patchEqParameter(stage, control) {
  const retained = stage.patchEqValues.get(control.parameter) || {
    draft: control.valueContract.initial,
    amp: control.valueContract.initial
  };
  return parameter(
    control.parameter,
    control.editor.label,
    control.valueContract.minimum,
    control.valueContract.maximum,
    retained.draft,
    retained.amp,
    stage.type,
    `Verified ${stage.type} parameter. Detailed musical description is still pending.`,
    stage.role,
    control.parameter,
    {
      signed: control.valueContract.minimum < 0 && control.valueContract.maximum > 0,
      unit: control.editor.display?.unit || "",
      wireOffset: control.wireEvidence.valueOffset,
      encoding: control.wireEvidence.encoding,
      contractKey: control.key,
      semanticRole: control.editor.role || "parameter",
      displayContract: control.editor.display,
      enumValues: control.editor.enumValues,
      semanticSourceIds: control.semantics.sourceIds
    }
  );
}

function activatePatchEqAlgorithm(stage) {
  capturePatchEqValues(stage);
  const activeControls = stage.patchEqDetailControls.filter(control =>
    control.semantics.gate.values.includes(stage.typeValue)
  );
  stage.params = [
    stage.patchEqPositionParam,
    ...activeControls.map(control => patchEqParameter(stage, control))
  ];
  if (!stage.params.some(param => param.id === selectedParameterId)) {
    selectedParameterId = stage.params[0]?.id || "";
  }
}

function hydratePatchEqStage(documents, stageId, slot) {
  const stage = stages.find(item => item.id === stageId);
  const controlBlock = `PATCH%EQ_EACH(${slot})`;
  const peqBlock = `PATCH%EQ_PEQ(${slot})`;
  const geqBlock = `PATCH%EQ_GE10(${slot})`;
  const controls = documents.controls.controls.filter(control => control.block === controlBlock);
  const peqControls = documents.parametric.controls.filter(control => control.block === peqBlock);
  const geqControls = documents.graphic.controls.filter(control => control.block === geqBlock);
  const selector = controls.find(control => control.parameter === "PRMID_PATCH_EQ_EACH_TYPE");
  const position = controls.find(control => control.parameter === "PRMID_PATCH_EQ_EACH_POSITION");
  const stageSwitchControl = controls.find(control => control.parameter === "PRMID_PATCH_EQ_EACH_SW");
  if (controls.length !== 3 || peqControls.length !== 11 || geqControls.length !== 11 || !selector || !position || !stageSwitchControl) {
    throw new Error(`${stage.label} cross-block contract is incomplete`);
  }

  stage.algorithmOptions = selector.editor.enumValues.map(option => ({
    value: option.value,
    id: option.id,
    label: option.label,
    summary: option.summary || ""
  }));
  const current = stage.algorithmOptions.find(option => option.id === "parametric-eq");
  stage.options = stage.algorithmOptions.map(option => option.label);
  stage.type = current.label;
  stage.typeValue = current.value;
  stage.ampType = current.label;
  stage.ampTypeValue = current.value;
  stage.enabled = true;
  stage.ampEnabled = true;
  stage.switchContractKey = stageSwitchControl.key;
  stage.typeContractKey = selector.key;
  stage.patchEqSlot = slot;
  stage.patchEqDetailControls = [...peqControls, ...geqControls];
  stage.patchEqValues = new Map();
  stage.patchEqDetailControls.forEach(control => {
    const draft = patchEqSampleValue(slot, control.parameter, "draft") ?? control.valueContract.initial;
    const amp = patchEqSampleValue(slot, control.parameter, "amp") ?? draft;
    stage.patchEqValues.set(control.parameter, { draft, amp });
  });
  const positionDraft = patchEqSampleValue(slot, position.parameter, "draft") ?? position.valueContract.initial;
  const positionAmp = patchEqSampleValue(slot, position.parameter, "amp") ?? positionDraft;
  stage.patchEqPositionParam = parameter(
    position.parameter,
    position.editor.label,
    position.valueContract.minimum,
    position.valueContract.maximum,
    positionDraft,
    positionAmp,
    "Routing",
    position.editor.description,
    "Routing state is independent from EQ type and band values.",
    position.parameter,
    {
      encoding: position.wireEvidence.encoding,
      contractKey: position.key,
      semanticRole: position.editor.role,
      displayContract: position.editor.display,
      enumValues: position.editor.enumValues,
      semanticSourceIds: position.semantics.sourceIds
    }
  );
  stage.semanticCoverage = {
    status: "labels-and-gates-complete",
    algorithms: 2,
    parameters: 25,
    schemaSha256: documents.controls.schemaSha256,
    sources: new Set([
      ...documents.controls.sources.map(source => source.id),
      ...documents.parametric.sources.map(source => source.id),
      ...documents.graphic.sources.map(source => source.id)
    ]).size
  };
  activatePatchEqAlgorithm(stage);
}

function hydratePatchEqFromManifests(documents) {
  const expected = {
    controls: ["patch-eq-controls", 6],
    parametric: ["patch-eq-parametric", 22],
    graphic: ["patch-eq-graphic", 22]
  };
  Object.entries(expected).forEach(([key, [family, count]]) => {
    const document = documents[key];
    if (document?.format !== "katana-gen3-editor-family" || document?.family?.id !== family || document.controls.length !== count) {
      throw new Error(`unexpected ${family} editor-family document`);
    }
  });
  hydratePatchEqStage(documents, "eq1", 1);
  hydratePatchEqStage(documents, "eq2", 2);
  patchEqContractStatus = "complete";
  patchEqContractError = "";
  app.dataset.patchEqContract = "complete";
}

async function loadPatchEqEditorContracts() {
  try {
    const entries = await Promise.all(Object.entries(PATCH_EQ_MANIFEST_URLS).map(async ([key, url]) => {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) throw new Error(`${key}: HTTP ${response.status}`);
      return [key, await response.json()];
    }));
    hydratePatchEqFromManifests(Object.fromEntries(entries));
  } catch (error) {
    patchEqContractStatus = "error";
    patchEqContractError = error instanceof Error ? error.message : String(error);
    app.dataset.patchEqContract = "error";
  }
}

const app = document.getElementById("appShell");
const workPage = document.getElementById("workPage");
const libraryPage = document.getElementById("libraryPage");
const effectsPage = document.getElementById("effectsPage");
const chain = document.getElementById("chain");
const parameterGroups = document.getElementById("parameterGroups");
const stageTitle = document.getElementById("stageTitle");
const stagePresentationAlias = document.getElementById("stagePresentationAlias");
const stagePresentationVisual = document.getElementById("stagePresentationVisual");
const stageSummary = document.getElementById("stageSummary");
const stageEyebrow = document.getElementById("stageEyebrow");
const algorithmToggle = document.getElementById("algorithmToggle");
const algorithmTray = document.getElementById("algorithmTray");
const algorithmLabel = document.getElementById("algorithmLabel");
const algorithmMeta = document.getElementById("algorithmMeta");
const viewInEffectsButton = document.getElementById("viewInEffectsButton");
const stageSwitch = document.getElementById("stageSwitch");
const stageSwitchLabel = document.getElementById("stageSwitchLabel");
const retainedSlotControl = document.getElementById("retainedSlotControl");
const retainedSlotSelector = document.getElementById("retainedSlotSelector");
const ampSlotInspect = document.getElementById("ampSlotInspect");
const ampCore = document.getElementById("ampCore");
const ampCoreIdentity = document.getElementById("ampCoreIdentity");
const ampCoreControls = document.getElementById("ampCoreControls");
const ampCoreModel = document.getElementById("ampCoreModel");
const ampCoreVariation = document.getElementById("ampCoreVariation");
const ampCoreState = document.getElementById("ampCoreState");
const toneView = document.getElementById("toneView");
const parametersView = document.getElementById("parametersView");
const parameterTableBody = document.getElementById("parameterTableBody");
const parameterSearch = document.getElementById("parameterSearch");
const parameterCategoriesElement = document.getElementById("parameterCategories");
const historyPanel = document.getElementById("historyPanel");
const historyToggle = document.getElementById("historyToggle");
const transactionTitle = document.getElementById("transactionTitle");
const transactionCopy = document.getElementById("transactionCopy");
const idleActions = document.getElementById("idleActions");
const compareButton = document.getElementById("compareButton");
const previewActions = document.getElementById("previewActions");
const previewSafety = document.getElementById("previewSafety");
const relationNote = document.getElementById("relationNote");
const toast = document.getElementById("toast");
const undoButton = document.getElementById("undoButton");
const redoButton = document.getElementById("redoButton");
const refreshAmpButton = document.getElementById("refreshAmpButton");
const connectionLabel = document.getElementById("connectionLabel");
const deviceModel = document.getElementById("deviceModel");
const deviceDetail = document.getElementById("deviceDetail");
const sourceEyebrow = document.getElementById("sourceEyebrow");
const toneName = document.getElementById("toneName");
const sourceRevision = document.getElementById("sourceRevision");
const sourceSummary = document.getElementById("sourceSummary");
const libraryStatus = document.getElementById("libraryStatus");
const masterToneList = document.getElementById("masterToneList");
const libraryDetail = document.getElementById("libraryDetail");
const librarySearch = document.getElementById("librarySearch");
const libraryRefreshButton = document.getElementById("libraryRefreshButton");

let selectedStageId = "amp";
let selectedParameterId = "gain";
let currentPage = "work";
let currentLens = "tone";
let currentView = "draft";
let compareReturnView = "draft";
let currentParameterCategory = "all";
let algorithmTrayOpen = false;
let currentBank = "A";
let currentChannel = "CH2";
let nextRevisionNumber = 4;
let toastTimer;
let connectionGeneration = 0;
let transportConnected = false;
let priorPreview = false;

function deviceNotice(message = "") {
  const notice = document.getElementById("deviceNotice");
  notice.textContent = message;
  notice.hidden = !message;
}

function restoreDeviceStatus(device) {
  // A service transport is not a verified Amp Live snapshot. Reading hardware
  // still requires a user gesture, including when returning from another tab.
  transportConnected = Boolean(device?.connected);
  const state = device?.transactionState;
  priorPreview = state === "active";
  transactionUncertain = Boolean(state && !["idle", "applied", "recovered", "active"].includes(state));
  const pending = priorPreview || transactionUncertain;
  const action = transportConnected ? "Lue vahvistin" : "Yhdistä vahvistin";
  const label = priorPreview ? "Preview · review" : transactionUncertain ? "Recovery required"
    : transportConnected ? "USB connected" : "Offline";
  setConnectionState(transportConnected ? "connected" : "offline", label,
    transportConnected ? "Refresh amp to read Amp Live" : "Gen 3 · local editing");
  document.getElementById("startConnect").textContent = transportConnected ? "Päivitä vahvistin" : "Yhdistä vahvistin";
  deviceNotice(pending
    ? `Aiempi esikuuntelu on kesken (${state}). Valitse ”${action}” ja selvitä sen tila ennen muokkaamista.`
    : transportConnected ? "USB on yhdistetty. Lue vahvistimen soundi erikseen. Luonnos säilyy tällä Macilla." : "");
  renderAll();
}
let ampLiveSnapshot = null;
let excludedPreviewBlocks = [];
let liveBoundParameterCount = 0;
let workbenchState = null;
let previewTransaction = null;
let serviceEditQueue = Promise.resolve();
let transactionUncertain = false;
let effectCatalogDocument = null;
let effectsPageController = null;
let activeMasterTone = null;
let masterToneIndex = [];
let libraryWorkspaceState = null;
let librarySelectedTone = null;
let auditionState = { status: "idle" };
let channelWriteStatus = null;
let completeEditorRegistry = null;
let completeEditorModel = null;
let completeEditorStatus = "loading";
let completeEditorError = "";
let resolvedDraftChain = null;
let resolvedAmpChain = null;
let chainResolutionGeneration = 0;
const workbenchApi = globalThis.KatanaWorkbench
  ? new globalThis.KatanaWorkbench.WorkbenchApiClient()
  : null;


function selectedStage() {
  return stages.find(stage => stage.id === selectedStageId) || stages[0];
}

function selectedParameter() {
  const stage = selectedStage();
  return stage.params.find(param => param.id === selectedParameterId) || stage.params[0];
}

const EFFECT_FAMILY_BY_STAGE = {
  pedal: "pedal-fx-controls",
  booster: "booster",
  mod: "mod-fx",
  fx: "mod-fx",
  eq1: "patch-eq-controls",
  eq2: "patch-eq-controls",
  delay1: "delay",
  delay2: "delay",
  reverb: "reverb"
};

function normalizedEffectName(value) {
  return String(value || "").toLowerCase().replaceAll(/[^a-z0-9]/g, "");
}

function effectCatalogFamily(stage) {
  const familyId = EFFECT_FAMILY_BY_STAGE[stage?.id];
  return effectCatalogDocument?.families?.find(family => family.id === familyId) || null;
}

function catalogEffectForOption(stage, option) {
  const family = effectCatalogFamily(stage);
  if (!family || !option) return null;
  if (option.catalogIdentity) {
    const exact = family.algorithms.find(effect => effect.identity === option.catalogIdentity);
    if (exact) return exact;
  }
  return family.algorithms.find(effect =>
    (option.id && effect.algorithmId === option.id)
    || (Number.isInteger(option.value) && effect.nativeValue === option.value)
    || normalizedEffectName(effect.canonicalName) === normalizedEffectName(option.label)
  ) || null;
}

function catalogEffectForStage(stage, state = "draft") {
  if (!stage) return null;
  const option = stageAlgorithm(stage, state);
  const direct = catalogEffectForOption(stage, option);
  if (direct) return direct;
  const label = state === "amp" ? stage.ampType : stage.type;
  const value = state === "amp" ? stage.ampTypeValue : stage.typeValue;
  return catalogEffectForOption(stage, { label, value });
}

function annotateEffectOptions(stage, options) {
  if (!Array.isArray(options)) return;
  options.forEach(option => {
    const effect = catalogEffectForOption(stage, option);
    if (!effect) return;
    option.catalogIdentity = effect.identity;
    option.effectPresentation = effect.presentation;
  });
}

function effectPresentationStyle(effect) {
  const accent = effect?.presentation?.accent;
  return accent ? ` style="--effect-custom-accent:${escapeHtml(accent)}"` : "";
}

function effectPresentationVisual(effect, className) {
  return window.KatanaEffectsPage.presentationVisual(effect?.presentation?.visual, className, effect?.presentation?.accent);
}

function bindManagedImageFallback(root) {
  window.KatanaEffectsPage.bindImageFallback(root);
}

function applyEffectCatalog(document) {
  effectCatalogDocument = document;
  stages.forEach(stage => {
    annotateEffectOptions(stage, stage.algorithmOptions);
    stage.retainedSlots?.forEach(slot => annotateEffectOptions(stage, slot.algorithmOptions));
  });
  if (effectsPageController && currentPage === "effects") effectsPageController.setCatalog(document);
}

async function loadEffectPresentationCatalog() {
  const response = await fetch("/api/v1/effects", { cache: "no-store" });
  if (!response.ok) throw new Error(`Effect catalog HTTP ${response.status}`);
  effectCatalogDocument = await response.json();
  return effectCatalogDocument;
}

function ensureEffectsPageController(preferredIdentity = null) {
  if (!effectsPageController) {
    effectsPageController = new window.KatanaEffectsPage(effectsPage, {
      deviceLabel: connectionLabel.textContent,
      onToast: showToast,
      onSelection: rememberNavigation,
      onCatalogChange: document => {
        applyEffectCatalog(document);
        renderAll();
      }
    });
  }
  effectsPageController.deviceLabel = connectionLabel.textContent;
  if (effectCatalogDocument) {
    effectsPageController.setCatalog(effectCatalogDocument, preferredIdentity);
  } else {
    effectsPageController.load().then(document => {
      if (document) applyEffectCatalog(document);
      if (preferredIdentity) effectsPageController.selectEffect(preferredIdentity);
    });
  }
  return effectsPageController;
}

const pages = {work:"Vahvistin", chain:"Efektiketju", library:"Soundikirjasto", device:"Laite", effects:"Efektivalikoima"};
let lastChainStage = "booster";

const panel = id => document.getElementById(id);
app.dataset.solo = String(window === window.parent);

RS.register({
  "Stage stays active":{fi:"Efekti pysyy käytössä"}, "Stage stays bypassed":{fi:"Efekti pysyy ohitettuna"},
  "Variation stays on":{fi:"Variation pysyy päällä"}, "Variation stays off":{fi:"Variation pysyy pois päältä"},
  "Amp model":{fi:"Vahvistinmalli"}, "Scroll to earlier effects":{fi:"Vieritä ketjua alkuun päin"},
  "Scroll to later effects":{fi:"Vieritä ketjua loppuun päin"},
  "Close":{fi:"Sulje"},
  "Language":{fi:"Kieli"}, "Name & icon":{fi:"Nimi ja kuvake"},
  "Slot":{fi:"Paikka"}, "On":{fi:"Päällä"}, "Off":{fi:"Pois"}, "Path":{fi:"Reitti"},
  "Download liveset (.tsl)":{fi:"Lataa kokoelma (.tsl)"},
  "New tone":{fi:"Uusi soundi"}, "New draft":{fi:"Uusi luonnos"},
  "Back to effects":{fi:"Takaisin efekteihin"}, "Technical details":{fi:"Tekniset tiedot"}
});
const languageSelect = panel("soloLanguage");
for (const [code, label] of Object.entries(RS.languages)) languageSelect.add(new Option(label,code));
languageSelect.value = RS.lang;
languageSelect.onchange = () => RS.use(languageSelect.value);
function updateKatanaTitle() {
  document.title = RS.t(pages[currentPage] || pages.work) + " · Katana · R-Sona Studio";
}
window.addEventListener("rs-language", () => {
  languageSelect.value = RS.lang;
  updateKatanaTitle();
});
panel("chainAmp").onclick = () => {
  const expanded = app.dataset.expandAmp !== "true";
  app.dataset.expandAmp = String(expanded);
  panel("chainAmp").setAttribute("aria-expanded",String(expanded));
};

// Keep a single Back stack in the host tab. A separate iframe history
// can accidentally close a different workspace after switching tabs.
// These entries contain view state only, never Draft, channel or USB data.
const inStudio = window.frameElement?.id === "katana";
const navHistory = inStudio ? parent.history : history;
const visibleWorkspace = () => !inStudio || parent.location.hash === "#katana";
let navigationReady = false;
let restoringView = false;
function navigationState() {
  const page = currentPage;
  return {
    page,
    stage: page === "chain" ? selectedStageId : page === "effects" ? lastChainStage : null,
    lens: workPage.hidden ? null : currentLens,
    effect: page === "effects" ? effectsPageController?.selectedIdentity : null,
    picker: !workPage.hidden && algorithmTrayOpen,
    appearance: appearance.open
  };
}
function rememberNavigation(overlay = null) {
  if (!navigationReady || restoringView || !visibleWorkspace()) return;
  const katana = navigationState();
  if (JSON.stringify(navHistory.state?.katana) === JSON.stringify(katana)) return;
  navHistory.pushState({workspace:"katana",katana,overlay},"");
}
function syncNavigation() {
  if (!visibleWorkspace()) return;
  const saved = navHistory.state?.katana;
  if (!saved) navHistory.replaceState({workspace:"katana",katana:navigationState()},"");
  else if (JSON.stringify(saved) !== JSON.stringify(navigationState())) restoreNavigation(saved);
}
function leaveOverlay(key) {
  if (restoringView || !visibleWorkspace()) return;
  // A workspace switch can return directly to an already open editor.
  // Only pop a history entry when it was created by this opening action.
  if (navHistory.state?.overlay === key) navHistory.back();
  else navHistory.replaceState({workspace:"katana",katana:navigationState()},"");
}
function restoreNavigation(route) {
  if (!navigationReady || !route || !Object.hasOwn(pages,route.page)) return;
  restoringView = true;
  try {
    const from = currentPage;
    const wasPicker = algorithmTrayOpen;
    const wasEditing = appearance.open;
    dismissAppearance();
    if (route.page === "chain" && stages.some(item => item.id === route.stage)) {
      lastChainStage = route.stage;
      if (currentPage === "chain" && selectedStageId !== route.stage) {
        selectedStageId = route.stage;
        selectedParameterId = selectedStage().params[0]?.id || "";
      }
    }
    if (currentPage !== route.page || route.page === "effects") setAppPage(route.page,route.effect);
    if (!workPage.hidden) {
      if (currentLens !== route.lens) setLens(route.lens === "parameters" ? "parameters" : "tone");
      algorithmTrayOpen = Boolean(route.picker && !draftEditingLocked());
      renderAll();
      if (currentPage === "chain") revealStage();
      if (route.appearance) openAppearance();
      else if (wasEditing) viewInEffectsButton.focus({preventScroll:true});
      else if (wasPicker || algorithmTrayOpen) algorithmToggle.focus({preventScroll:true});
      else if (from === "effects") panel("catalogButton").focus({preventScroll:true});
      else if (currentPage === "chain" && route.lens === "tone") chain.querySelector(".is-selected")?.focus({preventScroll:true});
      if (algorithmTrayOpen && !appearance.open) revealPicker();
      else if (wasPicker && !algorithmTrayOpen) restorePickerPosition();
    } else if (currentPage === "effects") {
      effectsPage.querySelector(".effects-catalog-item.is-selected")?.focus();
    }
  } finally { restoringView = false; }
}
if (!inStudio) window.addEventListener("popstate", syncNavigation);

function setAppPage(page, preferredEffectIdentity = null) {
  const next = Object.hasOwn(pages, page) ? page : "work";
  if (currentPage === "chain") lastChainStage = selectedStageId;
  if (next !== currentPage) algorithmTrayOpen = false;
  if (currentPage === "effects" && next !== "effects") effectsPage.replaceChildren();
  currentPage = next;
  app.dataset.page = next;
  workPage.hidden = !["work","chain"].includes(next);
  libraryPage.hidden = next !== "library";
  effectsPage.hidden = panel("returnChain").hidden = next !== "effects";
  panel("devicePage").hidden = next !== "device";
  document.querySelectorAll(".rail-button[data-page]").forEach(button => {
    const active = button.dataset.page === (next === "effects" ? "chain" : next);
    button.classList.toggle("is-active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  if (next === "effects") ensureEffectsPageController(preferredEffectIdentity);
  if (next === "device") window.refreshDevicePanel();
  if (next === "library") {
    window.showLibraryCollection("own");
    serviceEditQueue.then(() => loadLibraryWorkspace());
  }
  if (!workPage.hidden) {
    const stageId = next === "work" ? "amp" : lastChainStage;
    if (stageId !== selectedStageId) {
      selectedStageId = stageId;
      selectedParameterId = selectedStage().params[0]?.id || "";
      algorithmTrayOpen = false;
    }
    setLens("tone");
    renderAll();
  }
  updateKatanaTitle();
  window.scrollTo({ top: 0, behavior: "auto" });
  if (next === "chain") revealStage();
  rememberNavigation();
}

function showPreciseControls(enabled) {
  panel("fineTune").setAttribute("aria-expanded", String(enabled));
  app.dataset.fine = String(enabled);
}

function selectAmpModel(option) {
  if (draftEditingLocked() || !ampStage.draftBound || ampStage.typeValue === option.value) return;
  const before = {type:ampStage.type, typeValue:ampStage.typeValue, enabled:true};
  ampStage.type = option.label;
  ampStage.typeValue = option.value;
  commitStageChange({kind:"stageType", stageId:"amp", from:before,
    to:{type:option.label, typeValue:option.value, enabled:true}});
  algorithmTrayOpen = false;
  renderAllAndFocus('[data-model="' + option.value + '"]');
}

function toggleStage(stage, enabled) {
  if (draftEditingLocked() || stageUnbound(stage) || !stage.switchContractKey) return;
  const property = stage.id === "amp" ? "switchValue" : "enabled";
  const before = Boolean(stage[property]);
  stage[property] = enabled;
  commitStageChange({kind:"stageSwitch", stageId:stage.id, property, from:before, to:enabled});
}

function renderFrontPanel() {
  const readOnly = draftEditingLocked();
  const locked = readOnly || !ampStage.draftBound;
  const models = panel("ampModels");
  if (!models.childElementCount) {
    for (const option of stageAlgorithmOptions(ampStage)) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.model = option.value;
      button.textContent = option.label;
      button.onclick = () => selectAmpModel(option);
      models.append(button);
    }
  }
  for (const button of models.children) {
    button.disabled = locked;
    button.setAttribute("aria-pressed", String(Number(button.dataset.model) === stageTypeNativeValue(ampStage)));
  }
  panel("ampVariation").disabled = locked;
  panel("ampVariation").setAttribute("aria-pressed",String(stageSwitchValue(ampStage)));
  panel("copyLive").hidden = !ampLiveSnapshot;
  panel("copyLive").disabled = Boolean(switchBlocker());
  panel("newTone").disabled = Boolean(priorPreview || transactionUncertain || previewTransaction);
  const slots = panel("quickSlots");
  slots.replaceChildren();
  for (const id of ["booster","mod","fx","delay1","delay2","reverb"]) {
    const stage = stages.find(item => item.id === id);
    const bound = !stageUnbound(stage);
    const enabled = bound && stageEnabledValue(stage);
    const effect = bound ? catalogEffectForStage(stage, currentView === "amp" ? "amp" : "draft") : null;
    const title = effect?.presentation?.customName || (bound ? displayEffectName(stageTypeValue(stage)) : "Avaa tiedot");
    const cell = document.createElement("div");
    cell.className = "quick-slot";
    cell.dataset.on = String(enabled);
    cell.style.setProperty("--fx-color", stage.accent);
    cell.innerHTML = '<button type="button" class="quick-edit"><span></span><strong></strong></button>' +
      '<button type="button" class="quick-power"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v9m-5-7a8.6 8.6 0 1 0 10 0"/></svg></button>';
    const [edit,power] = cell.children;
    edit.querySelector("span").textContent = stage.label;
    edit.querySelector("strong").textContent = title;
    if (bound) edit.querySelector("strong").translate = false;
    if (effect?.presentation?.accent) edit.style.setProperty("--effect-custom-accent",effect.presentation.accent);
    edit.querySelector("span").insertAdjacentHTML("afterbegin",effectPresentationVisual(effect,"quick-symbol"));
    bindManagedImageFallback(edit);
    edit.title = "Muokkaa – " + title;
    edit.onclick = () => {
      lastChainStage = id;
      setAppPage("chain");
      revealStage();
      chain.querySelector(".is-selected")?.focus({preventScroll:true});
    };
    power.dataset.quickPower = id;
    power.disabled = readOnly || !bound || !stage.switchContractKey;
    power.setAttribute("aria-pressed",String(enabled));
    power.setAttribute("aria-label",stage.label + " · " + (enabled ? "Ohita" : "Kytke päälle"));
    power.title = power.getAttribute("aria-label");
    power.onclick = () => {
      toggleStage(stage, !enabled);
      renderAllAndFocus('[data-quick-power="' + id + '"]');
    };
    slots.append(cell);
  }
}

panel("fineTune").onclick = () => {
  showPreciseControls(app.dataset.fine !== "true");
  if (app.dataset.fine === "true") panel("editorShell").scrollIntoView({block:"start"});
};
panel("ampVariation").onclick = () => {
  toggleStage(ampStage,!ampStage.switchValue);
  renderAllAndFocus("#ampVariation");
};
panel("catalogButton").onclick = () => setAppPage("effects");
panel("returnChain").onclick = panel("allEffects").onclick = () => setAppPage("chain");

function newToneDocument(document, name) {
  // PATCH%COM allows 16 printable ASCII characters. Preserve the full Unicode
  // name in the local library and use a readable short name on the amplifier.
  const shortName = name.normalize("NFKD").replace(/[\u0300-\u036f]/g,"")
    .replace(/[^\x20-\x7d]/g,"").trim().slice(0,16).trimEnd();
  return {...document,toneName:shortName || document.toneName};
}

async function createSound(live) {
  const blocker = switchBlocker();
  if (blocker) { showToast(blocker); return; }
  const dialog = panel("createDialog");
  const name = panel("createName");
  const snapshot = live ? ampLiveSnapshot : null;
  if (live && !snapshot) return;
  panel("createTitle").textContent = live ? "Kopioi vahvistimen soundi" : "Uusi soundi";
  panel("createHelp").textContent = live
    ? "Kirjastoon luodaan oma muokattava kopio kanavasta " + snapshot.selection.label + ". Vahvistin säilyy ennallaan."
    : "Aloita Clean-mallista ilman efektejä. Uusi soundi tallentuu omaksi kohteekseen kirjastoon.";
  panel("createError").textContent = "";
  name.value = live ? snapshot.tone.toneName : RS.t("New tone");
  dialog.showModal();
  name.select();
  dialog.oncancel = event => { if (changingTone) event.preventDefault(); };
  dialog.querySelector("form").onsubmit = async event => {
    if (event.submitter?.value === "cancel") return;
    event.preventDefault();
    if (!name.value.trim()) {name.focus();return;}
    dialog.querySelector("form").inert = true;
    try {
      const document = live ? snapshot.tone : (await workbenchApi.get("/api/v1/studio/clean")).document;
      if (live && snapshot !== ampLiveSnapshot) throw Error("Vahvistimen tila muuttui. Lue soundi uudelleen.");
      await openStudioTone(null, live ? document : newToneDocument(document,name.value), null, null, name.value.trim());
      dialog.close();
    } catch (error) {
      panel("createError").textContent = error.message;
    } finally {
      dialog.querySelector("form").inert = false;
    }
  };
}
panel("libraryNew").onclick = panel("newTone").onclick = () => createSound(false);
panel("copyLive").onclick = () => createSound(true);
window.disconnectStudioAmp = async () => {
  await serviceEditQueue;
  if (previewTransaction || priorPreview || transactionUncertain) throw Error("Päätä esikuuntelu ensin.");
  await workbenchApi.post("/api/v1/device/disconnect",{});
  leaveAmpLive();
};

function valuePosition(param, value) {
  if (param.max === param.min) return 0;
  return Math.max(0, Math.min(100, ((Number(value) - param.min) / (param.max - param.min)) * 100));
}

function formatValue(param, value) {
  if (param.kind === "boolean") return value ? "On" : "Off";
  const enumValue = param.enumValues?.find(option => option.value === Number(value));
  if (enumValue) return enumValue.label;
  const number = Number(value);
  if (param.displayContract?.primaryFormat === "scaled-decimal") {
    const scaled = number * Number(param.displayContract.scale || 1);
    const decimals = Number(param.displayContract.decimals || 0);
    return `${scaled.toFixed(decimals)}${param.displayContract.unit ? ` ${param.displayContract.unit}` : ""}`;
  }
  const precision = param.step < 1 ? 1 : 0;
  const numeric = number.toFixed(precision);
  const signed = param.signed && number > 0 ? `+${numeric}` : numeric;
  return param.unit ? `${signed} ${param.unit}` : signed;
}

function wireValue(param, value) {
  const encoded = Math.max(0, Math.round(Number(value) + param.wireOffset));
  if (param.encoding !== "INTEGER1x7" || encoded > 127) return "Not mocked";
  return `0x${encoded.toString(16).toUpperCase().padStart(2, "0")}`;
}

function stateValue(param) {
  return currentView === "amp" ? param.amp : param.draft;
}

function stageTypeValue(stage) {
  return currentView === "amp" ? stage.ampType : stage.type;
}

function stageTypeNativeValue(stage) {
  return currentView === "amp" ? stage.ampTypeValue : stage.typeValue;
}

function stageAlgorithmOptions(stage) {
  return stage.algorithmOptions || stage.options.map(label => ({ label, value: null, summary: "" }));
}

function stageAlgorithm(stage, state = "draft") {
  const label = state === "amp" ? stage.ampType : stage.type;
  return stageAlgorithmOptions(stage).find(option => option.label === label);
}

function formatAlgorithmIdentity(stage, state = "draft") {
  const label = state === "amp" ? stage.ampType : stage.type;
  const value = state === "amp" ? stage.ampTypeValue : stage.typeValue;
  return Number.isInteger(value) ? `${label} · ${value}` : label;
}

function toneContractValue(tone, contractKey) {
  if (!contractKey) return undefined;
  const separator = contractKey.lastIndexOf("/");
  if (separator < 1) return undefined;
  const block = contractKey.slice(0, separator);
  const parameterId = contractKey.slice(separator + 1);
  return tone?.parameters?.[block]?.[parameterId];
}

function canonicalLiveValue(param, value) {
  if (value === undefined) return undefined;
  return param.kind === "boolean" ? Boolean(value) : value;
}

function setBaselineParameter(param, value, { bindDraft = true, bindAmp = true } = {}) {
  const canonical = canonicalLiveValue(param, value);
  if (canonical === undefined) return false;
  if (bindAmp) param.amp = canonical;
  if (bindDraft) param.draft = canonical;
  return true;
}

function setBaselineAlgorithm(stage, value, { bindDraft = true, bindAmp = true } = {}) {
  if (!Number.isInteger(value)) return false;
  const option = stageAlgorithmOptions(stage).find(candidate => candidate.value === value)
    || (!stage.algorithmOptions ? { value, label: stage.options[value] } : null);
  if (!option?.label) return false;
  if (bindAmp) {
    stage.ampTypeValue = value;
    stage.ampType = option.label;
  }
  if (bindDraft) {
    stage.typeValue = value;
    stage.type = option.label;
  }
  return true;
}

function hydrateRetainedBaseline(stage, tone, controls, valueMap, { bindDraft = true, bindAmp = true } = {}) {
  let count = 0;
  controls.forEach(control => {
    const value = toneContractValue(tone, control.key);
    if (value === undefined) return;
    const retained = valueMap.get(control.parameter) || {
      draft: bindDraft ? value : undefined,
      amp: bindAmp ? value : undefined
    };
    if (bindAmp) retained.amp = value;
    if (bindDraft) retained.draft = value;
    valueMap.set(control.parameter, retained);
    count += 1;
  });
  return count;
}

function bindRetainedStageBaseline(stage, tone, { bindDraft = true, bindAmp = true } = {}) {
  const selection = toneContractValue(tone, stage.selectionContractKey);
  if (Number.isInteger(selection) && selection >= 0 && selection < RETAINED_SLOTS.length) {
    if (bindAmp) stage.ampSlotValue = selection;
    if (bindDraft) stage.draftSlotValue = selection;
  }
  stage.retainedSlots.forEach(slot => {
    const typeValue = toneContractValue(tone, slot.typeContractKey);
    const option = slot.algorithmOptions.find(candidate => candidate.value === typeValue);
    if (option) {
      if (bindAmp) {
        slot.ampType = option.label;
        slot.ampTypeValue = option.value;
      }
      if (bindDraft) {
        slot.type = option.label;
        slot.typeValue = option.value;
      }
    }
    if (slot.kind === "mod-fx") {
      hydrateRetainedBaseline(stage, tone, slot.detailControls, slot.values, { bindDraft, bindAmp });
    } else {
      slot.params.forEach(param => setBaselineParameter(
        param, toneContractValue(tone, param.contractKey), { bindDraft, bindAmp }
      ));
    }
  });
  activateRetainedSlot(stage);
}

function retainedContractKeys(stage) {
  if (!stage.retainedSlots) return [];
  return [
    stage.selectionContractKey,
    ...stage.retainedSlots.flatMap(slot => [
      slot.typeContractKey,
      ...(slot.kind === "mod-fx"
        ? slot.detailControls.map(control => control.key)
        : slot.params.map(param => param.contractKey))
    ])
  ];
}

function bindStageBaseline(stage, tone, { bindDraft = true, bindAmp = true } = {}) {
  if (stage.retainedSlots) bindRetainedStageBaseline(stage, tone, { bindDraft, bindAmp });
  if (stage.patchEqDetailControls) {
    hydrateRetainedBaseline(
      stage, tone, stage.patchEqDetailControls, stage.patchEqValues, { bindDraft, bindAmp }
    );
  }

  if (stage.typeContractKey && !stage.retainedSlots) {
    const value = toneContractValue(tone, stage.typeContractKey);
    setBaselineAlgorithm(stage, value, { bindDraft, bindAmp });
  }
  if (stage.patchEqDetailControls) activatePatchEqAlgorithm(stage);

  if (stage.switchContractKey) {
    const value = toneContractValue(tone, stage.switchContractKey);
    if (value !== undefined) {
      const enabled = Boolean(value);
      if (stage.id === "amp") {
        if (bindAmp) stage.ampSwitchValue = enabled;
        if (bindDraft) stage.switchValue = enabled;
      } else {
        if (bindAmp) stage.ampEnabled = enabled;
        if (bindDraft) stage.enabled = enabled;
      }
    }
  }

  if (!stage.retainedSlots) stage.params.forEach(param => {
    let contractKey = param.contractKey;
    if (!contractKey && stage.id === "amp") {
      contractKey = `PATCH%AMP/${param.stableId}`;
    }
    if (!contractKey) return;
    setBaselineParameter(param, toneContractValue(tone, contractKey), { bindDraft, bindAmp });
  });

  const contractKeys = new Set([
    ...(stage.retainedSlots ? retainedContractKeys(stage) : [stage.typeContractKey]),
    stage.switchContractKey,
    ...(stage.patchEqDetailControls || []).map(control => control.key),
    ...(!stage.retainedSlots ? stage.params : []).map(param => param.contractKey || (
      stage.id === "amp" ? `PATCH%AMP/${param.stableId}` : ""
    ))
  ].filter(Boolean));
  const exactBound = [...contractKeys].filter(
    contractKey => toneContractValue(tone, contractKey) !== undefined
  ).length;
  if (bindDraft) stage.draftBound = contractKeys.size > 0 && exactBound === contractKeys.size;
  if (bindAmp) {
    stage.liveBound = contractKeys.size > 0 && exactBound === contractKeys.size;
    stage.liveBoundParameters = exactBound;
  }
  return exactBound;
}

async function servicePost(path, body) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json") ? await response.json() : null;
  if (!response.ok) {
    const error = new Error(payload?.error?.message || `HTTP ${response.status}`);
    error.code = payload?.error?.code || "service_error";
    error.status = response.status;
    throw error;
  }
  return payload;
}

const CHAIN_STAGE_IDS = {
  "PEDAL FX": "pedal",
  BOOSTER: "booster",
  MOD: "mod",
  FX: "fx",
  EQ1: "eq1",
  AMP: "amp",
  EQ2: "eq2",
  FV: "fv",
  "SEND/RETURN": "send",
  DELAY1: "delay1",
  DELAY2: "delay2",
  REVERB: "reverb"
};

function validatedResolvedStageIds(result) {
  const ids = result?.blocks?.map(block => CHAIN_STAGE_IDS[block]);
  if (!Array.isArray(ids) || ids.length !== stages.length || ids.some(id => !id)) {
    throw new Error("chain resolver returned an incomplete Katana signal chain");
  }
  if (new Set(ids).size !== stages.length) {
    throw new Error("chain resolver returned duplicate Katana stages");
  }
  return ids;
}

async function resolveToneChain(tone) {
  if (tone?.format !== "katana-gen3-tone") return null;
  return validatedResolvedStageIds(await servicePost("/api/v1/chain", { document: tone }));
}

async function refreshResolvedChains({ render = true } = {}) {
  const generation = ++chainResolutionGeneration;
  const draftTone = workbenchState?.document || null;
  const ampTone = ampLiveSnapshot?.tone || null;
  try {
    const [draft, amp] = await Promise.all([
      draftTone ? resolveToneChain(draftTone) : Promise.resolve(null),
      ampTone ? resolveToneChain(ampTone) : Promise.resolve(null)
    ]);
    if (generation !== chainResolutionGeneration) return false;
    resolvedDraftChain = draft;
    resolvedAmpChain = amp;
    app.dataset.chainContract = "verified";
    if (render) renderAll();
    return true;
  } catch (error) {
    if (generation !== chainResolutionGeneration) return false;
    app.dataset.chainContract = "error";
    const message = error instanceof Error ? error.message : String(error);
    showToast(`Could not resolve the signal chain: ${message}`);
    return false;
  }
}

function displayedChainStages() {
  const resolved = currentView === "amp"
    ? resolvedAmpChain
    : resolvedDraftChain || resolvedAmpChain;
  if (!resolved) return stages;
  return resolved.map(id => stages.find(stage => stage.id === id));
}

function splitContractKey(contractKey) {
  const separator = contractKey?.lastIndexOf("/") ?? -1;
  if (separator < 1) return null;
  return {
    block: contractKey.slice(0, separator),
    parameter: contractKey.slice(separator + 1)
  };
}

function updateDraftIdentity() {
  if (!workbenchState) return;
  app.dataset.dirty = String(workbenchState.dirty);
  document.querySelector(".draft-count").textContent = workbenchState.dirty
    ? `${workbenchState.changedParameters} ${workbenchState.changedParameters === 1 ? "muutos" : "muutosta"}`
    : activeMasterTone ? "Ei muutoksia" : "";
  if (activeMasterTone) {
    renderMasterToneHistory(activeMasterTone);
    return;
  }
  sourceEyebrow.textContent = "WORKING DRAFT";
  toneName.textContent = workbenchState.document.toneName || ampLiveSnapshot?.selection?.label || "Untitled tone";
  sourceRevision.textContent = workbenchState.baseRevisionId || "";
  sourceSummary.textContent = workbenchState.persistence === "sqlite" ? "Paikallinen luonnos"
    : workbenchState.document.provenance?.kind === "studio-clean" ? "Uusi luonnos" : "Temporary · not saved";
  document.querySelector(".family-count").textContent = `Edit v${workbenchState.version}`;
  renderMasterToneHistory(null);
}

function revisionDisplayName(revision) {
  return revision?.name?.trim() || (revision?.ordinal === 1 ? "Ensimmäinen versio" : `Revision ${revision?.ordinal || ""}`.trim());
}

function renderAuditionMarkup() {
  if (!activeMasterTone || !workbenchState || workbenchState.persistence !== "sqlite") return "";
  if (auditionState?.status !== "active") {
    return `<section class="audition-row" aria-label="A/B audition"><div><strong>A/B-vertailu</strong><small>Kokeile kahta vaihtoehtoa ennen tallentamista</small></div><button class="button button-subtle" type="button" data-audition-start>Aloita A/B</button></section>`;
  }
  const selected = auditionState.selected;
  const alternatives = auditionState.alternatives || {};
  const baseRevision = activeMasterTone.revisions?.find(revision => revision.revisionId === workbenchState.baseRevisionId);
  const baseLabel = baseRevision ? `r${String(baseRevision.ordinal).padStart(2, "0")}` : "current base";
  return `<section class="audition-row is-active" aria-label="Active A/B audition">
    <div class="audition-context"><strong>A/B-vertailu</strong><small>Väliaikainen · pohjana ${escapeHtml(baseLabel)}</small></div>
    <div class="audition-options" role="group" aria-label="Audition alternative">
      ${["A", "B"].map(slot => `<button type="button" data-audition-select="${slot}" class="${selected === slot ? "is-selected" : ""}" aria-pressed="${selected === slot}"><strong>${slot}</strong><span>${escapeHtml(alternatives[slot]?.label || slot)}</span></button>`).join("")}
    </div>
    <div class="audition-actions">
      <button type="button" data-audition-replace>Kopioi luonnos vaihtoehtoon ${selected === "A" ? "B" : "A"}</button>
      <button type="button" data-audition-save-variant>Tallenna ${selected} erikseen</button>
      <button type="button" data-audition-finish="keep-draft">Jätä ${selected} luonnokseksi</button>
      <button type="button" data-audition-finish="discard-session">Palauta alkuperäinen luonnos</button>
    </div>
  </section>`;
}

function renderMasterToneHistory(masterTone = activeMasterTone) {
  const variantButton = document.getElementById("variantButton");
  const saveButton = document.getElementById("saveRevisionButton");
  if (!masterTone) {
    nextRevisionNumber = 1;
    masterToneList.dataset.activeToneId = "";
    document.querySelector(".history-heading h2").textContent = workbenchState?.document?.toneName || "New draft";
    document.querySelector(".history-heading .eyebrow").textContent = "UNSAVED DRAFT · NOT IN LIBRARY YET";
    document.querySelector(".history-heading p").textContent = "Save once to create a local Master Tone. Amp channels remain separate destinations.";
    document.getElementById("revisionTimeline").innerHTML = `<button class="revision-node is-draft" type="button" data-revision="draft">
      <span class="revision-dot"></span>
      <strong>LUONNOS</strong>
      <span>${workbenchState?.dirty ? `${workbenchState.changedParameters} ${workbenchState.changedParameters === 1 ? "muutos" : "muutosta"}` : "New draft"}</span>
      <small>Service-owned · edit v${workbenchState?.version ?? 0}</small>
    </button>`;
    variantButton.hidden = true;
    saveButton.textContent = "Save as Master Tone";
    return;
  }
  variantButton.hidden = false;
  variantButton.textContent = auditionState?.status === "active" ? "Tallenna A/B-versio" : "A/B-vertailu";
  saveButton.textContent = "Tallenna versio";
  const revisions = Array.isArray(masterTone.revisions) ? masterTone.revisions : [];
  const referenceId = masterTone.referenceRevisionId;
  nextRevisionNumber = revisions.length + 1;
  document.querySelector(".history-heading h2").textContent = masterTone.name;
  document.querySelector(".history-heading .eyebrow").textContent = `VERSIOHISTORIA · ${revisions.length} ${revisions.length === 1 ? "VERSIO" : "VERSIOTA"}`;
  document.querySelector(".history-heading p").textContent = "Valitse tallennettu versio nähdäksesi sen tiedot. Luonnoksen automaattiset tallennukset eivät luo uusia versioita.";
  const revisionMarkup = revisions.map(revision => {
    const reference = revision.revisionId === referenceId;
    return `<button class="revision-node${reference ? " is-reference" : ""}" type="button" data-revision="${escapeHtml(revision.revisionId)}">
      <span class="revision-dot"></span>
      <strong>r${String(revision.ordinal).padStart(2, "0")}${reference ? " <em>VERTAILU</em>" : ""}</strong>
      <span>${escapeHtml(revisionDisplayName(revision))}</span>
      <small>Tallennettu tällä Macilla</small>
    </button>`;
  }).join("");
  const dirty = Boolean(workbenchState?.dirty);
  masterToneList.dataset.activeToneId = masterTone.toneId;
  document.getElementById("revisionTimeline").innerHTML = `${revisionMarkup}${renderAuditionMarkup()}
    <button class="revision-node is-draft" type="button" data-revision="draft">
      <span class="revision-dot"></span>
      <strong>LUONNOS</strong>
      <span>${dirty ? `${workbenchState.changedParameters} ${workbenchState.changedParameters === 1 ? "muutos" : "muutosta"}` : "Ei muutoksia"}</span>
      <small>Automaattitallennus · v${workbenchState?.version ?? 0}</small>
    </button>`;
  sourceEyebrow.textContent = "MASTER TONE · WORKING DRAFT";
  toneName.textContent = masterTone.name;
  sourceRevision.textContent = workbenchState?.baseRevisionId
    ? `r${String(revisions.find(item => item.revisionId === workbenchState.baseRevisionId)?.ordinal || revisions.length).padStart(2, "0")}`
    : "Draft";
  sourceSummary.textContent = referenceId === workbenchState?.baseRevisionId ? "Vertailuversio" : "Tallennettu versio";
  document.querySelector(".family-count").textContent = `${revisions.length} ${revisions.length === 1 ? "versio" : "versiota"}`;
}

function applyManagedWorkbench(opened) {
  if (!opened?.masterTone || !opened?.workbench) {
    throw new Error("service returned an incomplete Master Tone");
  }
  activeMasterTone = opened.masterTone;
  librarySelectedTone = activeMasterTone;
  workbenchState = opened.workbench;
  stages.forEach(stage => bindStageBaseline(stage, workbenchState.document, {
    bindDraft: true,
    bindAmp: false
  }));
  resolvedDraftChain = null;
  updateHistoryButtons();
  updateDraftIdentity();
  renderMasterToneHistory();
  setView("draft");
  updatePreviewButton();
  updateAmpLocation();
  renderAll();
  void refreshResolvedChains();
  refreshAuditionStatus();
  return opened;
}

async function refreshAuditionStatus({ render = true } = {}) {
  if (!workbenchApi || !workbenchState || workbenchState.persistence !== "sqlite") {
    auditionState = { status: "idle" };
    return auditionState;
  }
  try {
    auditionState = await workbenchApi.auditionStatus();
  } catch (_error) {
    auditionState = { status: "idle" };
  }
  if (render) {
    renderMasterToneHistory();
    if (currentPage === "library") renderLibraryDetail();
  }
  return auditionState;
}

function bindWorkbenchDocument(document) {
  stages.forEach(stage => bindStageBaseline(stage, document, {
    bindDraft: true,
    bindAmp: false
  }));
}

async function startWorkbenchAudition() {
  if (!workbenchApi || !workbenchState || workbenchState.persistence !== "sqlite") {
    showToast("Save this Draft as a Master Tone before starting A/B audition.");
    return null;
  }
  try {
    const result = await workbenchApi.startAudition({
      draftId: workbenchState.draftId,
      expectedVersion: workbenchState.version
    });
    auditionState = result.audition;
    renderMasterToneHistory();
    renderLibraryDetail();
    showToast("A ja B alkavat samasta luonnoksesta.");
    return result;
  } catch (error) {
    showToast(`Could not start A/B: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

async function selectWorkbenchAudition(slot) {
  if (!workbenchApi || auditionState?.status !== "active" || slot === auditionState.selected) return;
  try {
    await serviceEditQueue;
    const result = await workbenchApi.selectAudition({
      draftId: workbenchState.draftId,
      expectedVersion: workbenchState.version,
      slot
    });
    workbenchState = result.workbench;
    auditionState = result.audition;
    bindWorkbenchDocument(workbenchState.document);
    updateDraftIdentity();
    if (previewTransaction && !transactionUncertain) await syncDraftPreview();
    renderAll();
    renderMasterToneHistory();
    showToast(`Audition ${slot} selected. Amp memory remains untouched.`);
  } catch (error) {
    showToast(`Could not switch A/B: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function replaceOtherAudition() {
  if (!workbenchApi || auditionState?.status !== "active") return;
  const slot = auditionState.selected === "A" ? "B" : "A";
  try {
    const result = await workbenchApi.replaceAudition({
      draftId: workbenchState.draftId,
      expectedVersion: workbenchState.version,
      slot
    });
    auditionState = result.audition;
    renderMasterToneHistory();
    showToast(`Copied the current Draft into audition ${slot}. No revision was created.`);
  } catch (error) {
    showToast(`Could not replace audition ${slot}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function finishWorkbenchAudition(outcome) {
  if (!workbenchApi || auditionState?.status !== "active") return;
  try {
    const result = await workbenchApi.finishAudition({
      draftId: workbenchState.draftId,
      expectedVersion: workbenchState.version,
      outcome
    });
    workbenchState = result.workbench;
    bindWorkbenchDocument(workbenchState.document);
    auditionState = { status: "idle" };
    updateDraftIdentity();
    if (previewTransaction && !transactionUncertain) await syncDraftPreview();
    renderAll();
    renderMasterToneHistory();
    renderLibraryDetail();
    showToast(outcome === "keep-draft"
      ? "Selected audition kept as the Working Draft. No revision was created."
      : "Temporary A/B alternatives discarded and the pre-A/B Draft restored.");
    return result;
  } catch (error) {
    showToast(`Could not finish A/B: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

async function saveSelectedAuditionVariant() {
  if (!workbenchApi || auditionState?.status !== "active") return;
  const selected = auditionState.selected;
  try {
    const saved = await workbenchApi.saveAuditionVariant({
      draftId: workbenchState.draftId,
      expectedVersion: workbenchState.version,
      name: `Audition ${selected}`
    });
    if (saved.requiresDistinctCandidate || saved.requiresMetadataDecision) {
      auditionState = saved.audition;
      renderMasterToneHistory();
      showToast(saved.requiresMetadataDecision
        ? "This candidate sounds the same as a saved state but has different metadata. Review before saving it as a variant."
        : "This candidate already matches a saved revision. Change it before saving a variant.");
      return;
    }
    auditionState = { status: "idle" };
    const inspected = await workbenchApi.inspectMasterTone(activeMasterTone.toneId);
    activeMasterTone = inspected.masterTone;
    librarySelectedTone = inspected.masterTone;
    renderMasterToneHistory();
    renderLibraryDetail();
    showToast(`Saved audition ${selected} as a deliberate variant. The Draft base did not move.`);
  } catch (error) {
    showToast(`Could not save A/B variant: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function renderMasterToneList() {
  libraryStatus.classList.remove("is-error", "is-verified");
  if (!masterToneIndex.length) {
    libraryStatus.textContent = "Kirjastossa ei ole vielä soundeja.";
    masterToneList.innerHTML = `<div class="master-tone-empty">Tuo Tone Studio -tiedosto tai valitse soundi levyltä.</div>`;
    return;
  }
  libraryStatus.textContent = `${masterToneIndex.length} ${masterToneIndex.length === 1 ? "soundi" : "soundia"} tällä Macilla`;
  const query = librarySearch.value.trim().toLowerCase();
  const visible = masterToneIndex.filter(tone => !query || tone.name.toLowerCase().includes(query));
  masterToneList.innerHTML = visible.map(tone => `<button class="master-tone-item${tone.toneId === librarySelectedTone?.toneId ? " is-active" : ""}" type="button" data-master-tone-id="${escapeHtml(tone.toneId)}" aria-pressed="${tone.toneId === librarySelectedTone?.toneId}">
    <strong translate="no">${escapeHtml(tone.name)}</strong>
    <small>${tone.revisionCount} ${tone.revisionCount === 1 ? "versio" : "versiota"}</small>
    <span>${tone.toneId === activeMasterTone?.toneId ? "AUKI" : "NÄYTÄ →"}</span>
  </button>`).join("") || `<div class="master-tone-empty">Ei tuloksia haulla “${escapeHtml(librarySearch.value.trim())}”.</div>`;
}

function renderLibraryDetail(tone = librarySelectedTone) {
  if (!tone) {
    libraryDetail.innerHTML = `<div class="master-tone-empty">Valitse soundi nähdäksesi sen luonnoksen ja versiot.</div>`;
    return;
  }
  const revisions = Array.isArray(tone.revisions) ? tone.revisions : [];
  const active = tone.toneId === activeMasterTone?.toneId;
  const draft = tone.draft;
  libraryDetail.innerHTML = `<header class="library-detail-heading">
    <div><span class="eyebrow">SOUNDI · ${active ? "EDITORISSA" : "PAIKALLINEN"}</span><h2 translate="no">${escapeHtml(tone.name)}</h2><p>${revisions.length} ${revisions.length === 1 ? "versio" : "versiota"} · Voit vaihtaa vertailuversiota milloin vain.</p></div>
    <div class="library-detail-actions">
      <button class="button button-primary" type="button" data-library-open="${escapeHtml(tone.toneId)}">${active ? "Palaa editoriin" : "Avaa editorissa"}</button>
      ${active ? '<button class="button button-subtle" type="button" data-library-save-revision>Tallenna versio</button>' : ""}
      ${active ? `<button class="button button-subtle" type="button" data-library-preview${ampLiveSnapshot ? "" : " disabled"}>Esikuuntele vahvistimella</button>
      <button class="button button-subtle" type="button" data-library-export="tone-json">Vie .tone.json</button>
      <button class="button button-subtle" type="button" data-library-export="tone-studio-tsl">Vie .tsl</button>` : ""}
    </div>
  </header>
  ${draft ? `<section class="library-draft-card"><div><span class="eyebrow">LUONNOS</span><strong>${draft.editVersion ? `Edit v${draft.editVersion}` : "Clean"}</strong><p>Luonnos tallentuu automaattisesti tälle Macille.</p></div>${active ? auditionState?.status === "active" ? '<button class="button button-subtle" type="button" data-library-open-audition>Jatka A/B-vertailua</button>' : '<button class="button button-subtle" type="button" data-library-start-audition>Aloita A/B-vertailu</button>' : ""}</section>` : ""}
  <section class="library-revision-list" aria-label="Revisions">${revisions.map(revision => `<div class="library-revision-item"><strong>r${String(revision.ordinal).padStart(2, "0")}${revision.revisionId === tone.referenceRevisionId ? " · VERTAILU" : ""}</strong><span>${escapeHtml(revision.name || (revision.relationKind === "variant" ? `Variant ${revision.variantLabel}` : revision.ordinal === 1 ? "Ensimmäinen versio" : "Tallennettu versio"))}</span><small>${revision.relationKind === "variant" ? `Variant ${escapeHtml(revision.variantLabel)}` : "Revision"}</small></div>`).join("")}</section>
  <p class="transaction-feedback is-verified">Vahvistimen kanavamuisti säilyy ennallaan, kun avaat tai tallennat soundin kirjastossa.</p>`;
}

async function inspectLibraryTone(toneId) {
  const inspected = await workbenchApi.inspectMasterTone(toneId);
  librarySelectedTone = inspected.masterTone;
  renderMasterToneList();
  renderLibraryDetail();
  return inspected;
}

async function loadLibraryWorkspace() {
  if (!workbenchApi) throw new Error("Workbench service client is unavailable");
  libraryStatus.textContent = "Loading local tones…";
  libraryStatus.classList.remove("is-error", "is-verified");
  try {
    const previous = workbenchState;
    const result = await workbenchApi.libraryWorkspace();
    if (previous !== workbenchState) return null;
    libraryWorkspaceState = result;
    masterToneIndex = result.tones;
    auditionState = result.audition;
    renderStartPanel();
    if (result.active?.masterTone) {
      activeMasterTone = result.active.masterTone;
      librarySelectedTone = result.active.masterTone;
      if (result.active.workbench?.draftId && (
        workbenchState?.draftId !== result.active.workbench.draftId
        || workbenchState?.version !== result.active.workbench.version
      )) {
        applyManagedWorkbench(result.active);
      }
    } else if (librarySelectedTone && !masterToneIndex.some(tone => tone.toneId === librarySelectedTone.toneId)) {
      librarySelectedTone = null;
    }
    renderMasterToneList();
    renderLibraryDetail();
    if (!librarySelectedTone && masterToneIndex[0]) await inspectLibraryTone(masterToneIndex[0].toneId);
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    libraryWorkspaceState = null;
    libraryStatus.textContent = `Local service unavailable: ${message}`;
    libraryStatus.classList.add("is-error");
    masterToneList.innerHTML = `<div class="master-tone-empty">Start or reconnect the local Katana service, then refresh. Existing local files are not changed.</div>`;
    libraryDetail.innerHTML = `<div class="master-tone-empty">Library actions are unavailable until the local service responds. This state never falls back to simulated tones.</div>`;
    return null;
  }
}

async function exportActiveDraft(format) {
  await serviceEditQueue;
  if (!workbenchApi || !workbenchState) throw new Error("Open a Draft before exporting.");
  const exported = await workbenchApi.exportDraft({
    draftId: workbenchState.draftId,
    expectedVersion: workbenchState.version,
    format,
    ...(format === "tone-studio-tsl" ? { livesetName: activeMasterTone?.name || "R-Sona Studio" } : {})
  });
  const blob = new Blob([exported.content], { type: exported.contentType || "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = exported.fileName;
  anchor.hidden = true;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  showToast(`Luonnos viety tiedostoon ${exported.fileName}.`);
}

function draftPreviewTarget() {
  if (!ampLiveSnapshot || !workbenchState) return null;
  return KatanaWorkbench.previewTarget(
    ampLiveSnapshot.tone, workbenchState.document, excludedPreviewBlocks
  );
}

function sameToneState(left, right) {
  if (!left || !right) return false;
  return left.toneName === right.toneName
    && JSON.stringify(left.parameters) === JSON.stringify(right.parameters);
}

function updatePreviewButton() {
  const button = document.getElementById("previewButton");
  if (!ampLiveSnapshot) {
    button.disabled = true;
    button.textContent = "Esikuuntele vahvistimella";
    return;
  }
  button.hidden = currentView === "amp";
  const target = draftPreviewTarget();
  const previewNeeded = target && !sameToneState(target, ampLiveSnapshot.tone);
  button.disabled = !previewNeeded || Boolean(previewTransaction) || transactionUncertain;
  button.textContent = transactionUncertain
    ? "Esikuuntelun tila epäselvä"
    : previewNeeded
      ? "Esikuuntele vahvistimella"
      : workbenchState ? "Sama kuin vahvistimessa" : "Muokkaa luodaksesi luonnoksen";
}

function applyAmpLiveSnapshot(snapshot) {
  const tone = snapshot?.tone;
  const label = snapshot?.selection?.label;
  if (tone?.format !== "katana-gen3-tone" || typeof label !== "string") {
    throw new Error("service returned an invalid Amp Live snapshot");
  }
  const bindDraft = workbenchState === null;
  ampLiveSnapshot = snapshot;
  liveBoundParameterCount = stages.reduce(
    (total, stage) => total + bindStageBaseline(stage, tone, { bindDraft }), 0
  );
  app.dataset.connection = "connected";
  app.dataset.liveBoundParameters = String(liveBoundParameterCount);
  app.dataset.ampLiveHash = snapshot.toneHash;
  const transactionState = snapshot.transaction?.state;
  priorPreview = transactionState === "active"
    && (priorPreview || !previewTransaction || previewTransaction.transactionId !== snapshot.transaction.transactionId);
  previewTransaction = transactionState === "active"
    ? {
        transactionId: snapshot.transaction.transactionId,
        status: "active",
        changedBlocks: snapshot.transaction.changedBlocks
      }
    : null;
  transactionUncertain = !["active", "idle", "applied", "recovered"].includes(transactionState);
  transportConnected = true;
  deviceNotice(priorPreview
    ? "Aiempi esikuuntelu on kesken. Jätä soundi soimaan tai palauta aiempi. Nykyinen luonnos on vain tällä Macilla."
    : transactionUncertain ? "Preview status unresolved. Refresh amp and check recovery in Studio before continuing." : "");

  if (label === "Panel") {
    currentChannel = "Panel";
  } else {
    [currentBank, currentChannel] = label.split(":");
  }
  if (workbenchState) {
    updateDraftIdentity();
  } else {
    sourceEyebrow.textContent = "AMP LIVE";
    toneName.textContent = tone.toneName || label;
    sourceRevision.textContent = label;
    sourceSummary.textContent = "Luettu vahvistimesta";
    document.querySelector(".draft-count").textContent = "Ei luonnosta";
    document.querySelector(".family-count").textContent = "Complete tone captured";
  }
  updatePreviewButton();
  updateAmpLocation();
  if (bindDraft) setView("amp");
  else renderAll();
  setPreview(Boolean(previewTransaction));
  void refreshResolvedChains();
}

function setConnectionState(state, label, detail) {
  app.dataset.connection = state;
  deviceModel.textContent = ampLiveSnapshot ? "KATANA-100" : "KATANA GEN 3";
  if (state !== "connecting") {
    const status = state === "error" || transactionUncertain || (priorPreview && !transportConnected) ? "error"
      : previewTransaction || priorPreview ? "preview" : transportConnected ? "connected" : "offline";
    notifyStudio({ type: "studio-device", state: status, name: label });
  }
  refreshAmpButton.classList.toggle("is-connecting", state === "connecting");
  refreshAmpButton.classList.toggle("is-error", state === "error");
  connectionLabel.textContent = state === "offline" && !priorPreview && !transactionUncertain
    ? "Offline · Connect" : label;
  deviceDetail.textContent = detail;
  refreshAmpButton.setAttribute("aria-label", `${label}. Detect or refresh amplifier connection.`);
  const deckConnect = document.getElementById("ampDeckConnect");
  const deckConnectLabel = document.getElementById("ampDeckConnectLabel");
  if (deckConnect) {
    deckConnect.classList.toggle("is-connecting", state === "connecting");
    deckConnect.classList.toggle("is-connected", state === "connected");
    deckConnect.classList.toggle("is-error", state === "error");
    deckConnect.disabled = state === "connecting";
    if (deckConnectLabel) {
      deckConnectLabel.textContent = state === "connecting" ? "Etsitään…"
        : state === "connected" ? "Lue vahvistin"
        : state === "error" ? "Yritä uudelleen"
        : "Yhdistä vahvistin";
    }
  }
}

function leaveAmpLive() {
  ++connectionGeneration;
  ampLiveSnapshot = null;
  transportConnected = false;
  document.getElementById("startConnect").textContent = "Yhdistä vahvistin";
  resolvedAmpChain = null;
  if (!priorPreview && !transactionUncertain && !previewTransaction) deviceNotice();
  else deviceNotice("Reconnect and refresh Amp Live. Resolve the previous Preview before switching Drafts.");
  delete app.dataset.ampLiveHash;
  if (previewTransaction) transactionUncertain = true;
  setView("draft");
  updateAmpLocation();
  setConnectionState("offline", "Offline", "Gen 3 · local editing");
}

async function refreshAmpLive({ connect = false } = {}) {
  const generation = ++connectionGeneration;
  const start = document.getElementById("startConnect");
  start.disabled = refreshAmpButton.disabled = true;
  start.textContent = "Yhdistetään…";
  setConnectionState("connecting", "Reading amplifier…", "Gen 3 · local service");
  try {
    await serviceEditQueue;
    if (generation !== connectionGeneration) return;
    if (connect && !transportConnected) {
      const status = await workbenchApi.post("/api/v1/device/connect", {});
      if (status.transport !== "device") throw new Error("USB connection unavailable.");
    }
    const [body, capabilities] = await Promise.all([
      workbenchApi.ampLive(), workbenchApi.get("/api/v1/capabilities")
    ]);
    if (generation !== connectionGeneration) return;
    excludedPreviewBlocks = capabilities.excluded.blocks;
    applyAmpLiveSnapshot(body);
    if (connect && currentPage === "device") setAppPage("work");
    // Finishing preview refreshes the comparison source without leaving the draft.
    setView(connect ? "amp" : "draft");
    deviceModel.textContent = "KATANA-100";
    setConnectionState("connected", `${previewTransaction ? "Preview" : "Connected"} · ${body.selection.label}`, "Gen 3 · USB");
  } catch (error) {
    if (generation !== connectionGeneration) return;
    leaveAmpLive();
    setConnectionState("error", "Amp unavailable · retry", error.message);
    if (currentPage === "device") window.refreshDevicePanel("Vahvistimen luku epäonnistui. Tarkista USB ja sulje BOSS Tone Studio. " + error.message);
    showToast(`Vahvistimen luku epäonnistui. Tarkista USB ja sulje BOSS Tone Studio. ${error.message}`);
  } finally {
    start.disabled = refreshAmpButton.disabled = false;
    start.textContent = transportConnected ? "Päivitä vahvistin" : "Yhdistä vahvistin";
  }
}

function ampSelectionIndex(bank, channel) {
  if (channel === "Panel") return 0;
  const channelNumber = Number(channel.replace("CH", ""));
  if (!Number.isInteger(channelNumber) || channelNumber < 1 || channelNumber > 4) return null;
  return (bank === "B" ? 4 : 0) + channelNumber;
}

async function selectAmpLocation(index) {
  if (!ampLiveSnapshot || previewTransaction || transactionUncertain) return false;
  const generation = ++connectionGeneration;
  setConnectionState("connecting", "Changing channel…", "Non-persistent amp navigation");
  document.querySelectorAll("button[data-bank], button[data-channel]").forEach(button => {
    button.disabled = true;
  });
  try {
    const response = await fetch("/api/v1/device/select", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ index })
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body?.error?.message || `HTTP ${response.status}`);
    if (generation !== connectionGeneration) return false;
    applyAmpLiveSnapshot(body);
    setConnectionState(
      "connected",
      `Connected · ${body.selection.label}`,
      `${liveBoundParameterCount} visible controls bound · complete tone captured`
    );
    setView("amp");
    showToast(`${body.selection.label} luettu. Kanavamuisti säilyi ennallaan.`);
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (generation !== connectionGeneration) return false;
    leaveAmpLive();
    setConnectionState("error", "Channel change uncertain · refresh", message);
    showToast(`Could not verify channel selection: ${message}`);
    return false;
  } finally {
    document.querySelectorAll("button[data-bank], button[data-channel]").forEach(button => {
      button.disabled = !ampLiveSnapshot || Boolean(previewTransaction) || transactionUncertain;
    });
  }
}

async function ensureServiceDraft() {
  if (workbenchState) return workbenchState;
  if (!ampLiveSnapshot?.tone) throw new Error("Read Amp Live before creating a Draft");
  workbenchState = await servicePost("/api/v1/workbench/open", {
    document: ampLiveSnapshot.tone
  });
  await refreshResolvedChains({ render: false });
  updateDraftIdentity();
  updatePreviewButton();
  updateAmpLocation();
  document.getElementById("draftExport").disabled = false;
  return workbenchState;
}

function bindVerifiedPreviewTarget(result, target) {
  if (!workbenchState || !ampLiveSnapshot) return;
  liveBoundParameterCount = stages.reduce(
    (total, stage) => total + bindStageBaseline(
      stage, target, { bindDraft: false }
    ), 0
  );
  ampLiveSnapshot = {
    ...ampLiveSnapshot,
    tone: target,
    toneHash: result.targetHash,
    transaction: {
      state: result.status,
      writesLocked: result.status === "active",
      transactionId: result.transactionId,
      changedBlocks: result.changedBlocks,
      error: null
    }
  };
  app.dataset.ampLiveHash = result.targetHash;
  resolvedAmpChain = resolvedDraftChain;
}

async function syncDraftPreview({ start = false } = {}) {
  // Draft edits can update a verified, user-started Preview only.
  if (!ampLiveSnapshot || transactionUncertain || priorPreview || (start ? previewTransaction : !previewTransaction)) return null;
  const target = draftPreviewTarget();
  if (!target || (!previewTransaction && sameToneState(target, ampLiveSnapshot.tone))) return null;
  const result = previewTransaction
    ? await workbenchApi.updatePreview({ transactionId: previewTransaction.transactionId, target })
    : await workbenchApi.preview({ base: ampLiveSnapshot.tone, target });

  return acceptPreviewResult(result, target);
}

async function acceptPreviewResult(result, target) {
  transactionUncertain = false;
  if (result.status === "active") {
    previewTransaction = result;
    bindVerifiedPreviewTarget(result, target);
    setPreview(true);
    setConnectionState(
      "connected",
      `Preview · ${ampLiveSnapshot.selection.label}`,
      `${result.changedBlocks.length} changed tone ${result.changedBlocks.length === 1 ? "block" : "blocks"} · memory untouched`
    );
  } else {
    previewTransaction = null;
    setPreview(false);
    // Undoing the last difference restores the original amp sound. The result
    // still describes the former Preview, so read back the restored source.
    applyAmpLiveSnapshot(await workbenchApi.ampLive());
    setConnectionState("connected", `Connected · ${ampLiveSnapshot.selection.label}`, "Gen 3 · USB");
    updateAmpLocation();
  }
  updatePreviewButton();
  renderAll();
  return result;
}

async function inspectTransactionAfterFailure() {
  try {
    const response = await fetch("/api/v1/device/session", { cache: "no-store" });
    const body = await response.json();
    const transaction = body?.transaction;
    if (!response.ok || !transaction?.state) throw new Error("Cannot verify Preview status");
    const uncertainStates = new Set([
      "prepared", "updating", "recovery_pending", "conflict", "unknown"
    ]);
    transactionUncertain = uncertainStates.has(transaction?.state);
    previewTransaction = transaction?.state === "active"
      ? { transactionId: transaction.transactionId, status: "active" }
      : null;
    return transaction;
  } catch (_error) {
    transactionUncertain = true;
    return { state: "unknown" };
  }
}

async function persistDraftMutation(mutation) {
  if (!mutation || transactionUncertain || (!workbenchState && !ampLiveSnapshot)) return;
  try {
    await ensureServiceDraft();
    workbenchState = await servicePost("/api/v1/workbench/edit", {
      draftId: workbenchState.draftId,
      expectedVersion: workbenchState.version,
      block: mutation.block,
      parameter: mutation.parameter,
      value: mutation.value,
      origin: "workbench-ui"
    });
    await refreshResolvedChains({ render: false });
    updateDraftIdentity();
    if (previewTransaction && !transactionUncertain) await syncDraftPreview();
    else {
      // A late acknowledgement must not detach a knob during the next drag.
      if (!ampCoreControls.querySelector("[data-dragging]")) renderAmpCore();
      renderStateSummary();
      updateHistoryButtons();
      updatePreviewButton();
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!previewTransaction) {
      if (workbenchState) bindWorkbenchDocument(workbenchState.document);
      updateDraftIdentity();
      renderAll();
      showToast(`Could not save the Draft edit: ${message}`);
      return;
    }
    await inspectTransactionAfterFailure();
    setConnectionState(
      "error",
      transactionUncertain ? "Preview uncertain · inspect" : "Draft saved · Preview refused",
      message
    );
    updateDraftIdentity();
    updatePreviewButton();
    renderAll();
    showToast(`Could not verify the amp Preview: ${message}`);
  }
}

function queueDraftMutation(mutation) {
  if (!mutation || (!workbenchState && !ampLiveSnapshot)) return;
  serviceEditQueue = serviceEditQueue.then(
    () => persistDraftMutation(mutation),
    () => persistDraftMutation(mutation)
  );
}

function parameterMutation(stageId, parameterId, value) {
  const stage = stages.find(item => item.id === stageId);
  const param = stage?.params.find(item => item.id === parameterId);
  const contractKey = param?.contractKey || (
    stageId === "amp" && param?.stableId
      ? `PATCH%AMP/${param.stableId}`
      : ""
  );
  const target = splitContractKey(contractKey);
  if (!target || !stage?.draftBound) return null;
  return {
    ...target,
    value: param.kind === "boolean" ? (value ? 1 : 0) : value
  };
}

function stageMutation(change) {
  const stage = stages.find(item => item.id === change.stageId);
  if (!stage?.draftBound) return null;
  if (change.kind === "stageType") {
    const target = splitContractKey(stage.typeContractKey);
    return target ? { ...target, value: change.to.typeValue } : null;
  }
  if (change.kind === "stageSwitch") {
    const target = splitContractKey(stage.switchContractKey);
    return target ? { ...target, value: change.to ? 1 : 0 } : null;
  }
  if (change.kind === "retainedSlot") {
    const target = splitContractKey(stage.selectionContractKey);
    return target ? { ...target, value: change.to } : null;
  }
  return null;
}

function stageEnabledValue(stage) {
  return currentView === "amp" ? stage.ampEnabled : stage.enabled;
}

function draftEditingLocked() {
  return currentView === "amp" || transactionUncertain || priorPreview || (!workbenchState && !ampLiveSnapshot);
}

function stageSwitchValue(stage) {
  return currentView === "amp" ? stage.ampSwitchValue : stage.switchValue;
}

function stageUnbound(stage) {
  return currentView === "amp" ? !stage.liveBound : !stage.draftBound;
}

function stageDifferenceCount(stage) {
  if (!ampLiveSnapshot || !stage.liveBound || !stage.draftBound) return 0;
  if (stage.retainedSlots) {
    const retainedDifferences = stage.retainedSlots.reduce((total, slot) => {
      const parameterDifferences = slot.kind === "mod-fx"
        ? [...slot.values.values()].filter(value => !Object.is(value.draft, value.amp)).length
        : slot.params.filter(param => !Object.is(param.draft, param.amp)).length;
      const algorithmDifference = slot.type === slot.ampType && slot.typeValue === slot.ampTypeValue ? 0 : 1;
      return total + parameterDifferences + algorithmDifference;
    }, 0);
    const sharedDelaySelector = stage.selectionContractKey === "PATCH%COLOR/PRMID_PATCH_COLOR_DELAY_COLOR";
    const slotDifference = sharedDelaySelector && stage.id === "delay2"
      ? 0
      : stage.draftSlotValue === stage.ampSlotValue ? 0 : 1;
    const switchDifference = stage.enabled === stage.ampEnabled ? 0 : 1;
    return retainedDifferences + slotDifference + switchDifference;
  }
  const parameterDifferences = stage.params.filter(param => !Object.is(param.draft, param.amp)).length;
  const typeDifference = stage.type === stage.ampType && stage.typeValue === stage.ampTypeValue ? 0 : 1;
  const switchDifference = stage.id === "amp"
    ? (stage.switchValue === stage.ampSwitchValue ? 0 : 1)
    : (stage.enabled === stage.ampEnabled ? 0 : 1);
  return parameterDifferences + typeDifference + switchDifference;
}

function formatDelta(draft, amp) {
  const delta = Number(draft) - Number(amp);
  return delta === 0 ? "Same" : `Draft ${delta > 0 ? "+" : ""}${Number(delta.toFixed(2))}`;
}

function renderCompareSources() {
  const bar = document.getElementById("compareSources");
  if (!bar) return;
  const comparing = currentView === "compare";
  bar.hidden = !comparing;
  if (!comparing) return;
  const target = document.getElementById("compareSourceTarget");
  if (target) target.textContent = `Amp Live · ${ampLocationText()}`;
  const count = document.getElementById("compareDiffCount");
  if (count) {
    const differences = differenceCount();
    count.textContent = differences === 0
      ? "Ei eroja"
      : `${differences} ${differences === 1 ? "difference" : "differences"}`;
  }
}

function renderAll() {
  app.dataset.occupied = String(Boolean(workbenchState || ampLiveSnapshot));
  panel("editorStartup").hidden = Boolean(workbenchState || ampLiveSnapshot);
  app.dataset.pendingReview = String(priorPreview || transactionUncertain);
  document.getElementById("draftSave").disabled = priorPreview || transactionUncertain;
  const isLive = currentView === "amp" && Boolean(ampLiveSnapshot);
  historyToggle.disabled = priorPreview || transactionUncertain || isLive;
  if (isLive) {
    historyPanel.hidden = true;
    historyToggle.setAttribute("aria-expanded", "false");
  }
  if (priorPreview || transactionUncertain) {
    historyPanel.hidden = true;
    historyToggle.setAttribute("aria-expanded", "false");
  }
  app.dataset.online = String(Boolean(ampLiveSnapshot));
  const controlsLocked = !ampLiveSnapshot || Boolean(previewTransaction) || transactionUncertain;
  document.querySelectorAll("button[data-channel], button[data-bank]").forEach(button => { button.disabled = controlsLocked; });
  document.querySelectorAll('button[data-view="amp"],button[data-view="compare"],#compareButton')
    .forEach(button => { button.disabled = !ampLiveSnapshot; });
  document.getElementById("draftSave").textContent = activeMasterTone ? "Tallenna versio" : "Tallenna kirjastoon";
  panel("draftExport").disabled = !workbenchState || isLive;
  panel("draftSave").disabled = isLive || priorPreview || transactionUncertain;
  updatePreviewButton();
  if (!workbenchState && !ampLiveSnapshot) return;
  stages.filter(stage => stage.retainedSlots).forEach(activateRetainedSlot);
  if (currentView === "amp" && ampLiveSnapshot) {
    toneName.textContent = ampLiveSnapshot.tone.toneName || ampLiveSnapshot.selection.label;
    sourceRevision.textContent = ampLiveSnapshot.selection.label;
    sourceSummary.textContent = "Amp Live · vain luku";
    document.querySelector(".draft-count").textContent = "";
  }
  if (ampLiveSnapshot) updateAmpLocation();
  else syncLocationControls();
  renderCompareSources();
  renderChain();
  renderAmpCore();
  renderStage();
  renderFrontPanel();
  if (currentLens === "parameters") {
    renderParameterCategories();
    renderParameterTable();
  }
  renderInspector();
  renderStateSummary();
  updateHistoryButtons();
}

function differenceCount() {
  return stages.reduce((total, stage) => total + stageDifferenceCount(stage), 0);
}

function renderStateSummary() {
  if (app.dataset.preview === "true") return;
  const differences = differenceCount();
  app.dataset.differences = String(differences);
  if (currentView === "amp" && ampLiveSnapshot) {
    relationNote.textContent = "Vahvistin luettu · " + ampLiveSnapshot.selection.label;
    if (app.dataset.preview !== "true") {
      transactionTitle.textContent = `AMP LIVE · ${ampLiveSnapshot.selection.label}`;
      transactionCopy.textContent = "Viimeisin vahvistimesta luettu soundi. Kanavamuisti on ennallaan.";
    }
    return;
  }
  if (ampLiveSnapshot) {
    relationNote.textContent = "Vahvistin luettu · " + ampLiveSnapshot.selection.label;
    if (app.dataset.preview === "true") return;
    if (!workbenchState) {
      transactionTitle.textContent = "Vahvistin luettu";
      transactionCopy.textContent = "Ensimmäinen muutos luo paikallisen luonnoksen.";
      return;
    }
    transactionTitle.textContent = differences === 0 ? "Samat säädöt kuin vahvistimessa" : "Luonnoksen säädöt eroavat vahvistimesta";
    transactionCopy.textContent = differences === 0
      ? "Verratut säätimet täsmäävät. Kanavamuisti on ennallaan."
      : `${differences} ${differences === 1 ? "ero" : "eroa"} verratuissa säädöissä. Kanavamuisti on ennallaan.`;
    return;
  }
  relationNote.textContent = transportConnected ? "USB yhdistetty. Lue vahvistin valitaksesi kanavan." : "Kanavanvaihto vaatii USB-yhteyden.";
  transactionTitle.textContent = workbenchState?.persistence === "sqlite" ? "Paikallinen luonnos" : "Tallentamaton luonnos";
  transactionCopy.textContent = workbenchState?.persistence === "sqlite"
    ? "Muutokset tallentuvat tälle Macille. Vahvistimen soundi säilyy ennallaan."
    : "Tallenna soundi kirjastoon ennen sulkemista.";
}

const activeFilter = document.getElementById("showActive");
const inspectorToggle = document.getElementById("showInspector");
activeFilter.addEventListener("click", () => {
  activeFilter.setAttribute("aria-pressed", String(activeFilter.getAttribute("aria-pressed") !== "true"));
  renderChain();
});
inspectorToggle.addEventListener("click", () => {
  const panel = document.getElementById("inspector");
  panel.hidden = !panel.hidden;
  inspectorToggle.setAttribute("aria-expanded", String(!panel.hidden));
  if (!panel.hidden && window.innerWidth <= 1050) panel.scrollIntoView({block:"start"});
});
const chainRail = panel("chainRail");
const chainPrev = panel("chainPrev");
const chainNext = panel("chainNext");

function updateChainEdges() {
  chainPrev.disabled = chain.scrollLeft <= 1;
  chainNext.disabled = chain.scrollLeft + chain.clientWidth >= chain.scrollWidth - 1;
}

function revealStage(target = chain.querySelector(".is-selected")) {
  const cell = target?.closest(".chain-cell");
  if (!cell || !chain.clientWidth) return;
  const track = chain.getBoundingClientRect();
  const item = cell.getBoundingClientRect();
  const inset = parseFloat(getComputedStyle(chain).paddingLeft);
  if (item.left < track.left + inset - 1) chain.scrollLeft += item.left - track.left - inset;
  else if (item.right > track.right - inset + 1) chain.scrollLeft += item.right - track.right + inset;
  updateChainEdges();
}

// Fit an integral number of stages between the arrows, even at a custom UI scale.
function layoutChain(reveal) {
  if (!chainRail.clientWidth || !chain.childElementCount) return;
  const css = getComputedStyle(chain);
  const gap = parseFloat(css.columnGap);
  const inset = parseFloat(css.paddingLeft) * 2;
  const min = parseFloat(getComputedStyle(chain.firstElementChild).minWidth);
  const capacity = width => Math.max(1, Math.floor((width - inset + gap) / (min + gap)));
  const fits = chain.childElementCount <= capacity(chainRail.clientWidth);
  chainPrev.hidden = chainNext.hidden = fits;
  const count = Math.min(chain.childElementCount, capacity(chain.clientWidth));
  chain.style.setProperty("--cell-width", (chain.clientWidth - inset + gap) / count - gap + "px");
  if (reveal) revealStage();
  updateChainEdges();
}

function pageChain(direction) {
  const step = chain.firstElementChild.offsetWidth + parseFloat(getComputedStyle(chain).columnGap);
  const pageSize = Math.max(1, Math.round(chain.clientWidth / step) - 1);
  const index = Math.round(chain.scrollLeft / step) + direction * pageSize;
  const cell = chain.children[clamp(index,0,chain.children.length-1)];
  chain.scrollLeft = cell.offsetLeft - parseFloat(getComputedStyle(chain).paddingLeft);
  updateChainEdges();
}
chainPrev.onclick = () => pageChain(-1);
chainNext.onclick = () => pageChain(1);
chain.addEventListener("scroll",updateChainEdges,{passive:true});
chain.addEventListener("focusin",event => revealStage(event.target));
chainRail.addEventListener("wheel", event => {
  // Native trackpad swipes, zoom and Shift+wheel stay with the browser.
  if (event.ctrlKey || event.shiftKey || !event.deltaY || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
  const limit = chain.scrollWidth - chain.clientWidth;
  if (limit < 2 || (event.deltaY > 0 ? chain.scrollLeft >= limit-1 : chain.scrollLeft <= 1)) return;
  const unit = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? chain.clientWidth : 1;
  event.preventDefault();
  chain.scrollLeft += event.deltaY * unit;
}, {passive:false});
chain.addEventListener("keydown",event => {
  if (event.altKey || event.metaKey || event.ctrlKey) return;
  const nodes = [...chain.querySelectorAll(".stage-node")];
  const index = nodes.indexOf(event.target);
  if (index < 0) return;
  const dest = {ArrowLeft:index-1, ArrowRight:index+1, Home:0, End:nodes.length-1}[event.key];
  if (!Number.isInteger(dest)) return;
  event.preventDefault();
  nodes[clamp(dest,0,nodes.length-1)].focus({preventScroll:true});
});
new ResizeObserver(() => layoutChain(true)).observe(chainRail);

function renderChain() {
  const activeOnly = activeFilter.getAttribute("aria-pressed") === "true";
  const filterChanged = chain.classList.contains("is-filtered") !== activeOnly;
  chain.classList.toggle("is-filtered", activeOnly);
  // Keep the selected effect accessible after bypass so it can be re-enabled.
  const scroll = chain.scrollLeft;
  const reveal = chain.querySelector(".is-selected")?.dataset.stage !== selectedStageId || filterChanged;
  chain.innerHTML = "";
  // In Compare, the chain shows Draft's resolved order (edits happen on
  // Draft), but if a routing selector differs Amp Live's actual order can be
  // different too — silently showing only one order would hide that fact.
  const positionsDiffer = currentView === "compare" && resolvedDraftChain && resolvedAmpChain
    ? new Set(resolvedDraftChain.filter((id, index) => id !== resolvedAmpChain[index]))
    : null;
  displayedChainStages().forEach(stage => {
    const diffCount = stageDifferenceCount(stage);
    const positionDiffers = Boolean(positionsDiffer?.has(stage.id));
    const liveMappingPending = stageUnbound(stage);
    const displayedType = liveMappingPending
      ? ({ pedal: "Pedal FX", send: "Send / Return", fv: "Foot volume" }[stage.id] || "Parameters")
      : stageTypeValue(stage);
    const displayedEnabled = !liveMappingPending && stageEnabledValue(stage);
    if (activeOnly && !displayedEnabled && stage.id !== selectedStageId) return;
    const slot = liveMappingPending ? null : activeRetainedSlot(stage);
    const catalogEffect = liveMappingPending ? null : catalogEffectForStage(stage, currentView === "amp" ? "amp" : "draft");
    const canonicalTitle = catalogEffect?.canonicalName || displayedType;
    const customName = catalogEffect?.presentation?.customName || "";
    const hasCustomAccent = Boolean(catalogEffect?.presentation?.accent);
    const button = document.createElement("button");
    button.type = "button";
    button.className = `stage-node${stage.id === selectedStageId ? " is-selected" : ""}${displayedEnabled ? "" : " is-off"}`;
    button.style.setProperty("--node-accent", stage.accent);
    if (hasCustomAccent) {
      button.style.setProperty("--effect-custom-accent", catalogEffect.presentation.accent);
    }
    button.dataset.stage = stage.id;
    button.classList.toggle("is-unbound", liveMappingPending);
    button.setAttribute("aria-pressed", stage.id === selectedStageId ? "true" : "false");
    // Power and the hardware slot are independent. The border means selection.
    const stateWord = liveMappingPending ? "reitityspiste" : displayedEnabled ? "käytössä" : "ohitettu";
    const diffSuffix = currentView === "compare" && diffCount
      ? `, ${diffCount} ${diffCount === 1 ? "difference" : "differences"}`
      : "";
    const positionSuffix = positionDiffers ? ", position differs from Amp Live" : "";
    button.classList.toggle("has-position-difference", positionDiffers);
    button.setAttribute("aria-label",
      `${stage.label}, ${stateWord}${liveMappingPending ? "" : `, ${displayEffectName(canonicalTitle)}`}` +
      `${customName ? `, custom name ${customName}` : ""}${slot ? `, ${slot.color.label} slot` : ""}${diffSuffix}${positionSuffix}`);
    const shortName = displayEffectName(canonicalTitle).replace("Parametric EQ", "Param. EQ").replace("Send / Return","Send/Ret.");
    const slotLabel = slot ? '<span class="chain-slot-badge" data-slot="' + slot.color.id + '">' + slot.color.hardwareSlot + '</span>' : "";
    const canSwitch = stage.id !== "amp" && !liveMappingPending && Boolean(stage.switchContractKey);
    const cell = document.createElement("div");
    cell.className = "chain-cell";
    cell.append(button);
    button.innerHTML = `
      <span class="stage-status"><span>${escapeHtml(stage.label)}</span>${slotLabel}</span>
      <strong class="chain-name" translate="no">${effectPresentationVisual(catalogEffect, "chain-symbol")}<span>${escapeHtml(customName || shortName)}</span></strong>
      ${canSwitch ? "" : `<span class="node-state">${liveMappingPending ? "Path" : displayedEnabled ? "On" : "Off"}</span>`}
      ${positionDiffers ? `<span class="chain-position-badge" aria-hidden="true" title="Position differs from Amp Live">⇄</span>` : ""}
      <span class="diff-badge${diffCount ? "" : " is-zero"}" aria-hidden="true">${diffCount}</span>
    `;
    bindManagedImageFallback(button);
    button.addEventListener("click", () => {
      if (selectedStageId === stage.id && algorithmTrayOpen) return closeAlgorithmTray();
      selectedStageId = stage.id;
      selectedParameterId = stage.params[0]?.id || "";
      algorithmTrayOpen = false;
      setLens("tone");
      renderAll();
      // A deferred focus here could steal the next arrow key's destination.
      chain.querySelector(".stage-node.is-selected")?.focus({preventScroll:true});
      rememberNavigation();
    });
    if (!activeOnly && chainStageDraggable(stage)) {
      button.draggable = true;
      button.classList.add("is-placeable");
      button.addEventListener("dragstart", event => {
        event.dataTransfer.setData("text/plain", stage.id);
        event.dataTransfer.effectAllowed = "move";
        button.classList.add("is-dragging");
      });
      button.addEventListener("dragend", () => {
        button.classList.remove("is-dragging");
        chain.querySelectorAll(".is-drop-target").forEach(node => node.classList.remove("is-drop-target"));
      });
    }
    button.title = [stage.label, canonicalTitle, liveMappingPending ? "Reitityspiste" : displayedEnabled ? "Käytössä" : "Ohitettu"].join(" · ");
    if (canSwitch) {
      const power = document.createElement("button");
      power.type = "button";
      power.dataset.chainPower = stage.id;
      power.className = "node-state chain-power";
      const toggleLabel = stage.label + " · " + (displayedEnabled ? "Ohita" : "Kytke päälle");
      power.setAttribute("aria-label", toggleLabel);
      power.title = toggleLabel;
      power.setAttribute("aria-pressed", String(displayedEnabled));
      power.disabled = draftEditingLocked();
      power.textContent = displayedEnabled ? "On" : "Off";
      power.addEventListener("click", () => {
        toggleStage(stage, !displayedEnabled);
        const disappears = activeOnly && displayedEnabled && stage.id !== selectedStageId;
        renderAllAndFocus(disappears ? ".stage-node.is-selected" : `[data-chain-power="${stage.id}"]`);
      });
      cell.append(power);
    }
    chain.appendChild(cell);
  });
  layoutChain(false);
  chain.scrollLeft = scroll;
  if (reveal) revealStage();
  updateChainEdges();
  activeFilter.title = activeOnly ? "Näytä myös ohitetut efektit" : "Näytä käytössä olevat efektit ja valittu vaihe";
}

// The dial is a shortcut to the same draft parameter as the slider. Preview
// the number locally while dragging. Commit one undoable edit on release.
function bindDial(control, param) {
  const dial = control.querySelector(".amp-dial");
  if (draftEditingLocked() || !param || !param.contractKey && !param.stableId) return;
  control.title = "Vedä pystysuunnassa tai avaa säädin napsauttamalla";
  dial.classList.add("is-editable");
  let drag = null;
  let suppressClick = false;
  function paint(value) {
    const position = valuePosition(param, value);
    dial.querySelector(".dial-fill").setAttribute("stroke-dasharray", position + " 100");
    dial.querySelector(".dial-marker").setAttribute("transform", "rotate(" + (position * 2.7 - 135) + " 23 23)");
    control.querySelector(".amp-core-value strong").textContent = formatValue(param, value);
  }
  dial.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0 || draftEditingLocked()) return;
    drag = {y:event.clientY, id:event.pointerId, value:param.draft, base:param.draft};
    suppressClick = false;
    dial.setPointerCapture(event.pointerId);
    dial.dataset.dragging = "true";
  });
  dial.addEventListener("pointermove", event => {
    if (!drag || drag.id !== event.pointerId) return;
    const dy = drag.y - event.clientY;
    if (Math.abs(dy) < 4 && !suppressClick) return;
    suppressClick = true;
    drag.value = clamp(drag.base + Math.round(dy / (event.shiftKey ? 7 : 1.6)) * param.step, param.min, param.max);
    paint(drag.value);
  });
  dial.addEventListener("lostpointercapture", () => {
    delete dial.dataset.dragging;
    if (drag) paint(param.draft);
    drag = null;
  });
  dial.addEventListener("pointerup", event => {
    if (!drag || drag.id !== event.pointerId) return;
    delete dial.dataset.dragging;
    const {value,base} = drag;
    drag = null;
    if (!suppressClick || draftEditingLocked() || !control.isConnected || base !== param.draft || value === base) {
      paint(param.draft);
      return;
    }
    const slider = document.getElementById("range-amp-" + param.id);
    if (selectedStageId === "amp" && slider) {
      updateParameterLive(param, value, document.getElementById("value-amp-" + param.id), slider);
    }
    finalizeParameterChange("amp", param, base, value);
  });
  control.addEventListener("click", event => {
    if (suppressClick && event.detail) event.stopImmediatePropagation();
    suppressClick = false;
  });
}

function renderAmpCore() {
  const amp = stages.find(stage => stage.id === "amp");
  const displayedType = stageTypeValue(amp);
  const displayedVariation = stageSwitchValue(amp);
  const comparing = currentView === "compare";
  const identityDifference = amp.type !== amp.ampType || amp.switchValue !== amp.ampSwitchValue;
  ampCore.classList.toggle("is-selected", selectedStageId === "amp");
  ampCoreIdentity.classList.toggle("has-difference", comparing && identityDifference);
  ampCoreState.textContent = currentView === "amp" ? "Amp Live" : comparing ? "Vertailu" : "Luonnos";
  panel("chainAmp").textContent = displayedType;
  ampCoreModel.textContent = comparing && amp.type !== amp.ampType ? `${amp.type} ↔ ${amp.ampType}` : displayedType;
  ampCoreVariation.textContent = comparing && amp.switchValue !== amp.ampSwitchValue
    ? `Variation ${amp.switchValue ? "on" : "off"} ↔ ${amp.ampSwitchValue ? "on" : "off"}`
    : `Variation ${displayedVariation ? "on" : "off"}`;
  ampCoreIdentity.setAttribute("aria-label", `Open Amp editor. ${displayedType}, Variation ${displayedVariation ? "on" : "off"}.`);

  ampCoreControls.innerHTML = amp.params.map(param => {
    const coreValue = currentView === "amp" ? param.amp : param.draft;
    const differs = !Object.is(param.draft, param.amp);
    const displayedValue = comparing && differs
      ? `<strong>${formatValue(param, param.draft)}</strong><i aria-hidden="true">↔</i><em>${formatValue(param, param.amp)}</em>`
      : `<strong>${formatValue(param, coreValue)}</strong>`;
    const comparisonLabel = comparing && differs
      ? `Draft ${formatValue(param, param.draft)}, Amp Live ${formatValue(param, param.amp)}`
      : `${currentView === "amp" ? "Amp Live" : "Draft"} ${formatValue(param, coreValue)}`;
    return `
      <button type="button" class="amp-core-control${comparing && differs ? " has-difference" : ""}" data-parameter="${param.id}" aria-label="${param.label}: ${comparisonLabel}. Open in Amp editor.">
        <svg class="amp-dial" viewBox="0 0 46 46" aria-hidden="true">
          <path d="M8 38a21.2 21.2 0 1 1 30 0" pathLength="100"/>
          <path class="dial-fill" d="M8 38a21.2 21.2 0 1 1 30 0" pathLength="100" stroke-dasharray="${valuePosition(param,coreValue)} 100"/>
          <circle cx="23" cy="23" r="16"/>
          <path class="dial-marker" transform="rotate(${valuePosition(param,coreValue)*2.7-135} 23 23)" d="M23 9v8"/>
        </svg>
        <span class="dial-name">${param.label}</span>
        <span class="amp-core-value">${displayedValue}</span>
      </button>`;
  }).join("");

  ampCoreControls.querySelectorAll("button[data-parameter]").forEach(control => {
    bindDial(control, amp.params.find(p => p.id === control.dataset.parameter));
    control.addEventListener("click", () => {
      setLens("tone");
      selectedStageId = "amp";
      selectedParameterId = control.dataset.parameter;
      algorithmTrayOpen = false;
      showPreciseControls(true);
      const selector = "#range-amp-" + control.dataset.parameter;
      renderAllAndFocus(selector);
      requestAnimationFrame(() => {
        const input = document.querySelector(selector);
        if (input && input.getBoundingClientRect().bottom > document.getElementById("transactionShelf").getBoundingClientRect().top)
          input.scrollIntoView({block:"center"});
      });
    });
  });
}

function renderRetainedSlotControl(stage) {
  if (!stage.retainedSlots) {
    const retainedContract = RETAINED_STAGE_CONTRACTS[stage.id];
    if (retainedContract) {
      const status = stage.id === "booster"
        ? boosterContractStatus
        : ["mod", "fx"].includes(stage.id)
          ? modFxContractStatus
          : retainedGenericContractStatus;
      retainedSlotControl.hidden = false;
      retainedSlotSelector.innerHTML = RETAINED_SLOTS.map(color => (
        `<button type="button" class="retained-slot" data-slot="${color.id}" aria-label="Slot ${color.hardwareSlot}, ${color.label}; ${status === "loading" ? "loading" : "contract unavailable"}" disabled><i aria-hidden="true"></i></button>`
      )).join("") + `<span class="slot-active-label">${status === "loading" ? "Loading slots…" : "Slots unavailable"}</span>`;
    } else {
      retainedSlotControl.hidden = true;
      retainedSlotSelector.innerHTML = "";
    }
    ampSlotInspect.hidden = true;
    return;
  }
  retainedSlotControl.hidden = false;
  const selectedValue = visibleRetainedSlotValue(stage);
  retainedSlotSelector.innerHTML = RETAINED_SLOTS.map(color => {
    const selected = color.value === selectedValue;
    const ampSelected = currentView === "compare" && color.value === stage.ampSlotValue && !selected;
    return `<button type="button" class="retained-slot${selected ? " is-selected" : ""}${ampSelected ? " is-amp" : ""}" data-retained-slot="${color.value}" data-slot="${color.id}" aria-label="Slot ${color.hardwareSlot}, ${color.label}${selected ? ", selected" : ""}${ampSelected ? " (Amp Live selection)" : ""}" aria-pressed="${selected}" ${draftEditingLocked() ? "disabled" : ""}>
      ${color.hardwareSlot}
    </button>`;
  }).join("");
  retainedSlotSelector.querySelectorAll("button[data-retained-slot]").forEach(button => {
    button.addEventListener("click", () => {
      const next = Number(button.dataset.retainedSlot);
      if (next === stage.draftSlotValue || draftEditingLocked()) return;
      const before = stage.draftSlotValue;
      setDraftRetainedSlot(stage, next);
      if (algorithmTrayOpen) {
        algorithmTrayOpen = false;
        restorePickerPosition();
        leaveOverlay("picker");
      }
      commitStageChange({ kind: "retainedSlot", stageId: stage.id, from: before, to: next });
      renderAllAndFocus(`[data-retained-slot="${next}"]`);

    });
  });
  const ampColor = retainedSlotDefinition(stage.ampSlotValue);
  ampSlotInspect.hidden = currentView !== "compare" || stage.draftSlotValue === stage.ampSlotValue;
  ampSlotInspect.textContent = `Inspect Amp: ${ampColor.label}`;
  ampSlotInspect.setAttribute("aria-label", `Inspect Amp-selected slot ${ampColor.hardwareSlot}, ${ampColor.label}`);
}

function renderStage() {
  const stage = selectedStage();
  const liveMappingPending = stageUnbound(stage);
  const displayedType = stageTypeValue(stage);
  const displayedAlgorithm = stageAlgorithm(stage, currentView === "amp" ? "amp" : "draft");
  const displayedEnabled = stageEnabledValue(stage);
  const displayedSwitch = stage.id === "amp" ? stageSwitchValue(stage) : displayedEnabled;
  document.documentElement.style.setProperty("--stage-accent", stage.accent);
  document.documentElement.style.setProperty("--stage-accent-soft", colorWithAlpha(stage.accent, 0.12));
  stageEyebrow.textContent = stage.label;
  renderRetainedSlotControl(stage);
  if (liveMappingPending) {
    if (!RETAINED_STAGE_CONTRACTS[stage.id]) retainedSlotControl.hidden = true;
    stageTitle.textContent = stage.id === "fv" ? "Foot volume" : stage.label;
    stagePresentationAlias.hidden = true;
    stagePresentationVisual.hidden = true;
    stagePresentationVisual.innerHTML = "";
    viewInEffectsButton.hidden = true;
    stageSummary.textContent = stage.id === "fv"
      ? "Foot volume is shown as a routing point in the signal chain."
      : "Inspect and edit this stage with its verified parameters below.";
    algorithmLabel.textContent = "Mapping required";
    algorithmMeta.textContent = "Focused controls unavailable";
    algorithmMeta.hidden = false;
    algorithmToggle.disabled = true;
    algorithmToggle.setAttribute("aria-label", `Exact mapping pending for ${stage.label}`);
    algorithmToggle.setAttribute("aria-expanded", "false");
    algorithmTray.hidden = true;
    toneView.classList.remove("is-choosing-algorithm");
    stageSwitch.checked = false;
    stageSwitch.disabled = true;
    stageSwitchLabel.textContent = "Unavailable";
    parameterGroups.replaceChildren();
    const placement = renderChainPlacementControl(stage);
    if (placement) parameterGroups.appendChild(placement);
    appendCompleteToneControls(stage);
    const exact = parameterGroups.querySelector(".complete-tone-controls");
    if (exact) exact.open = true;
    return;
  }
  const catalogEffect = catalogEffectForStage(stage, currentView === "amp" ? "amp" : "draft");
  const presentation = catalogEffect?.presentation || {};
  const stageTitleRow = stageTitle.closest(".stage-title-row");
  stageTitle.textContent = displayEffectName(catalogEffect?.canonicalName || displayedType);
  stagePresentationAlias.textContent = presentation.customName ? `Custom name · “${presentation.customName}”` : "";
  stagePresentationAlias.hidden = !presentation.customName;
  stagePresentationVisual.innerHTML = effectPresentationVisual(catalogEffect, "effect-heading-visual-inner");
  stagePresentationVisual.hidden = !stagePresentationVisual.innerHTML;
  bindManagedImageFallback(stagePresentationVisual);
  if (presentation.accent) stageTitleRow.style.setProperty("--effect-custom-accent", presentation.accent);
  else stageTitleRow.style.removeProperty("--effect-custom-accent");
  viewInEffectsButton.hidden = !catalogEffect;
  viewInEffectsButton.dataset.effectIdentity = catalogEffect?.identity || "";
  const summary = displayedAlgorithm?.summary || stage.summary;
  stageSummary.textContent = displayedType === "Muff Fuzz" || summary === "A Big Muff–style fuzz."
    ? "Paksu, pitkään soiva fuzz. Säädä särön määrää Drivella ja alakertaa Bottomilla."
    : stage.id === "amp" ? "Gain säätää säröytymistä ja Volume tämän soundin voimakkuutta." : summary;
  algorithmLabel.textContent = stage.id === "amp" ? "Vaihda vahvistinta" : "Vaihda efekti";
  const typeDifference = currentView === "compare" && (stage.type !== stage.ampType || stage.typeValue !== stage.ampTypeValue);
  const enabledComparison = currentView === "compare" && stage.id !== "amp" && stage.enabled !== stage.ampEnabled
    ? ` · Amp ${stage.ampEnabled ? "active" : "bypassed"}`
    : "";
  algorithmMeta.textContent = typeDifference ? `Amp Live: ${formatAlgorithmIdentity(stage, "amp")}` : "";
  algorithmMeta.hidden = !algorithmMeta.textContent;
  algorithmToggle.disabled = draftEditingLocked();
  algorithmToggle.setAttribute("aria-label", `${stage.id === "amp" ? "Vaihda vahvistinta" : "Vaihda efekti"}; current ${displayedType}`);
  algorithmToggle.setAttribute("aria-expanded", String(algorithmTrayOpen));
  algorithmTray.hidden = !algorithmTrayOpen;
  algorithmTray.classList.toggle("is-compact", Boolean(stage.patchEqDetailControls));
  toneView.classList.toggle("is-choosing-algorithm", algorithmTrayOpen);
  algorithmTray.style.setProperty("--tray-accent", stage.accent);
  const options = stageAlgorithmOptions(stage);
  const parameterCoverage = stage.semanticCoverage
    ? `${stage.semanticCoverage.algorithms} algorithms · ${stage.semanticCoverage.parameters}/${stage.semanticCoverage.parameters} parameter mappings verified`
    : ["amp", "booster"].includes(stage.id)
    ? "Shared control family shown"
    : "Common subset only · schema-specific controls follow";
  const independentState = stage.id === "amp"
    ? `Variation stays ${displayedSwitch ? "on" : "off"}`
    : `Stage stays ${displayedSwitch ? "active" : "bypassed"}`;
  algorithmTray.innerHTML = `
    <div class="algorithm-tray-heading">
      <div><strong>${stage.id === "amp" ? "Amp model" : "Effect picker"}</strong>
        <span translate="no">${escapeHtml(stage.label)} · ${options.length}</span>
        <span title="${escapeHtml(parameterCoverage)}">${independentState}</span>
      </div>
      <button type="button" class="algorithm-cancel" data-algorithm-cancel>Cancel <kbd>Esc</kbd></button>
    </div>
    <div class="algorithm-options">${options.map(option => {
      const optionEffect = catalogEffectForOption(stage, option);
      const optionAlias = optionEffect?.presentation?.customName;
      const canonicalName = displayEffectName(optionEffect?.canonicalName || option.label);
      const isCurrent = option.label === displayedType;
      return `
        <button type="button" class="algorithm-option${isCurrent ? " is-selected" : ""}" data-algorithm="${escapeHtml(option.label)}"${Number.isInteger(option.value) ? ` data-algorithm-value="${option.value}"` : ""} aria-pressed="${isCurrent}" aria-label="${escapeHtml(canonicalName)}${optionAlias ? ` (custom name ${escapeHtml(optionAlias)})` : ""}"${effectPresentationStyle(optionEffect)}>
          ${effectPresentationVisual(optionEffect, "algorithm-option-mark")}
          <span class="option-label" translate="no"><strong>${escapeHtml(canonicalName)}</strong>${optionAlias ? `<small>${escapeHtml(optionAlias)}</small>` : ""}</span>
          ${isCurrent ? '<svg class="option-check" aria-hidden="true" viewBox="0 0 20 20"><path d="m3.5 10 4 4 9-9"/></svg>' : ""}
        </button>`;
    }).join("")}</div>`;
  bindManagedImageFallback(algorithmTray);
  algorithmTray.querySelectorAll("button[data-algorithm]").forEach(button => {
    button.addEventListener("click", () => {
      if (button.dataset.algorithm === stage.type) {
        closeAlgorithmTray();
        return;
      }
      const before = { type: stage.type, typeValue: stage.typeValue, enabled: stage.enabled };
      if (stage.modFxDetailControls) captureModFxValues(stage);
      if (stage.patchEqDetailControls) capturePatchEqValues(stage);
      stage.type = button.dataset.algorithm;
      stage.typeValue = button.dataset.algorithmValue === undefined ? undefined : Number(button.dataset.algorithmValue);
      if (stage.activeRetainedSlot) {
        stage.activeRetainedSlot.type = stage.type;
        stage.activeRetainedSlot.typeValue = stage.typeValue;
      }
      if (stage.modFxDetailControls) activateModFxAlgorithm(stage);
      if (stage.patchEqDetailControls) activatePatchEqAlgorithm(stage);
      commitStageChange({ kind: "stageType", stageId: stage.id, from: before, to: { type: stage.type, typeValue: stage.typeValue, enabled: stage.enabled } });
      closeAlgorithmTray();
    });
  });
  algorithmTray.querySelector("[data-algorithm-cancel]")?.addEventListener("click", closeAlgorithmTray);
  const switchComparison = currentView === "compare" && stage.id === "amp" && stage.switchValue !== stage.ampSwitchValue
    ? ` · Amp ${stage.ampSwitchValue ? "on" : "off"}`
    : "";
  stageSwitchLabel.textContent = stage.id === "amp"
    ? `${stage.switchLabel}${switchComparison}`
    : `${displayedEnabled ? "Käytössä" : "Ohitettu"}${enabledComparison}`;
  stageSwitch.checked = Boolean(displayedSwitch);
  stageSwitch.disabled = draftEditingLocked();

  const groups = groupBy(stage.params, param => param.group);
  parameterGroups.innerHTML = "";
  if (stage.id === "booster" && boosterContractStatus === "error") {
    const coverageNote = document.createElement("p");
    coverageNote.className = "parameter-coverage-note";
    coverageNote.innerHTML = `<strong>Contract unavailable</strong><span>${escapeHtml(boosterContractError)}</span>`;
    parameterGroups.appendChild(coverageNote);
  } else if (["mod", "fx"].includes(stage.id) && modFxContractStatus === "error") {
    const coverageNote = document.createElement("p");
    coverageNote.className = "parameter-coverage-note";
    coverageNote.innerHTML = `<strong>Contract unavailable</strong><span>${escapeHtml(modFxContractError)}</span>`;
    parameterGroups.appendChild(coverageNote);
  } else if (["eq1", "eq2"].includes(stage.id) && patchEqContractStatus === "error") {
    const coverageNote = document.createElement("p");
    coverageNote.className = "parameter-coverage-note";
    coverageNote.innerHTML = `<strong>Contract unavailable</strong><span>${escapeHtml(patchEqContractError)}</span>`;
    parameterGroups.appendChild(coverageNote);
  } else if (!["amp", "booster"].includes(stage.id) && !specializedEqKind(stage) && !stage.semanticCoverage) {
    const coverageNote = document.createElement("p");
    coverageNote.className = "parameter-coverage-note";
    coverageNote.innerHTML = `<strong>Focused controls</strong><span>See Parameters for the full list of verified controls.</span>`;
    parameterGroups.appendChild(coverageNote);
  }
  const specializedEq = renderSpecializedEqEditor(stage);
  if (specializedEq) {
    parameterGroups.appendChild(specializedEq);
    appendCompleteToneControls(stage);
    return;
  }
  const placementControl = renderChainPlacementControl(stage);
  if (placementControl) parameterGroups.appendChild(placementControl);
  Object.entries(groups).forEach(([groupName, params]) => {
    const section = document.createElement("section");
    section.className = "parameter-section";
    const heading = document.createElement("div");
    heading.className = "parameter-section-title";
    heading.textContent = ({"Clipping":"Särö","Mix":"Miksaus","Tone stack":"Taajuuskorjain","Gain structure":"Vahvistus","Power character":"Pääteaste"})[groupName] || groupName;
    const grid = document.createElement("div");
    grid.className = "control-grid";
    params.forEach(param => grid.appendChild(renderControl(stage, param)));
    section.append(heading, grid);
    parameterGroups.appendChild(section);
  });
  appendCompleteToneControls(stage);
}

function specializedEqKind(stage) {
  if (stage.modFxDetailControls) {
    if (stage.typeValue === 5) return "graphic-eq";
    if (stage.typeValue === 6) return "parametric-eq";
  }
  if (stage.patchEqDetailControls) {
    if (stage.typeValue === 1) return "graphic-eq";
    if (stage.typeValue === 0) return "parametric-eq";
  }
  return null;
}

function eqParam(stage, suffix) {
  const suffixes = suffix.includes("_GEQ_")
    ? [suffix, suffix.replace("_GEQ_", "_GE10_")]
    : [suffix];
  return stage.params.find(param => suffixes.some(item => param.stableId.endsWith(item)));
}

function renderSpecializedEqEditor(stage) {
  const kind = specializedEqKind(stage);
  const editor = kind === "graphic-eq"
    ? renderGraphicEqEditor(stage)
    : kind === "parametric-eq"
      ? renderParametricEqEditor(stage)
      : null;
  if (editor && stage.patchEqDetailControls) {
    editor.prepend(renderPatchEqRouting(stage));
  }
  return editor;
}

function renderPatchEqRouting(stage) {
  const position = stage.patchEqPositionParam;
  const routing = document.createElement("aside");
  routing.className = "patch-eq-routing";
  const draft = formatValue(position, position.draft);
  const amp = formatValue(position, position.amp);
  const comparison = currentView === "compare" && position.draft !== position.amp
    ? `Routing difference · Draft ${draft} · Amp Live ${amp}`
    : `${currentView === "amp" ? "Amp Live" : "Draft"} routing · ${formatValue(position, shownEqValue(position))}`;
  routing.innerHTML = `
    <div><span class="eyebrow">Signal position</span><small>${comparison}</small></div>
    ${peqField(position, "Position")}
    <p>Independent from active state and EQ algorithm.</p>`;
  bindEqFields(routing, stage);
  return routing;
}

function shownEqValue(param) {
  return currentView === "amp" ? param.amp : param.draft;
}

// The constrained device-valid slots for the chain stages a person can
// actually move (issue #14's resolver: five real routing selectors, not a
// freeform list order). EQ1/EQ2 position already has its own verified
// hand-built control (renderPatchEqRouting) proven live on hardware — left
// untouched. Pedal FX and Send/Return route through the generated-control
// model instead, since no bespoke control existed for them yet.
const CHAIN_PLACEMENT_KEYS = {
  pedal: "PATCH%PEDALFX_COM/PRMID_PATCH_PEDALFX_COM_POSITION",
  send: "PATCH%SENDRETURN/PRMID_PATCH_SENDRETURN_POSITION"
};

function renderChainPlacementControl(stage) {
  const key = CHAIN_PLACEMENT_KEYS[stage.id];
  if (!key) return null;
  const wrap = document.createElement("aside");
  // Reuses the already-verified .patch-eq-routing layout (label/comparison,
  // select, description) rather than a new component, so this reads as the
  // same "signal position" convention EQ1/EQ2 already established.
  wrap.className = "patch-eq-routing";
  if (completeEditorStatus !== "complete" || !completeEditorModel) {
    wrap.innerHTML = `<div><span class="eyebrow">Signal position</span><small>${completeEditorStatus === "error" ? "Unavailable" : "Loading…"}</small></div>`;
    return wrap;
  }
  // No service Draft exists until the first edit (ensureServiceDraft creates
  // it lazily) — read from Amp Live's tone for display until then, same as
  // the rest of the illustrative UI does before any edit has happened.
  const displayDocument = workbenchState?.document || ampLiveSnapshot?.tone || null;
  if (!displayDocument) {
    wrap.innerHTML = `<div><span class="eyebrow">Signal position</span><small>Not yet connected</small></div>`;
    return wrap;
  }
  const row = completeEditorModel.row(key, {
    draft: displayDocument,
    ampLive: ampLiveSnapshot?.tone || null
  });
  if (!row) return null;
  const shownValue = currentView === "amp" ? row.ampValue : row.draftValue;
  const comparison = currentView === "compare" && row.differs
    ? `Routing difference · Draft ${row.draftDisplay} · Amp Live ${row.ampDisplay}`
    : `${currentView === "amp" ? "Amp Live" : "Draft"} routing · ${row.draftDisplay}`;
  const disabled = currentView === "amp" || draftEditingLocked() ? "disabled" : "";
  wrap.innerHTML = `
    <div><span class="eyebrow">Signal position</span><small>${escapeHtml(comparison)}</small></div>
    <label><span>${escapeHtml(row.label)}</span><select ${disabled} data-placement-key="${escapeHtml(key)}" data-placement-label="${escapeHtml(row.label)}" aria-label="${escapeHtml(row.label)}">${row.options.map(option => `<option value="${option.value}"${Object.is(option.value, shownValue) ? " selected" : ""}>${escapeHtml(option.label)}</option>`).join("")}</select></label>
    <p>Independent from active state and effect settings. Also draggable in the signal chain above.</p>`;
  const select = wrap.querySelector("select[data-placement-key]");
  select.addEventListener("change", () => {
    const value = Number(select.value);
    if (Object.is(value, shownValue)) return;
    queueChainPlacementEdit(key, value, row.label);
  });
  return wrap;
}

function queueChainPlacementEdit(key, value, label) {
  serviceEditQueue = serviceEditQueue.then(
    () => persistGeneratedControlEdit(key, value, { label }),
    () => persistGeneratedControlEdit(key, value, { label })
  );
}

// Only the stages with a real, device-valid routing selector (issue #14's
// resolver) can be moved at all — the rest of the chain's order is fixed by
// the base pattern selector, which this pass does not expose. Dragging one
// of these onto another node maps to the same small enumerated value the
// settings control above offers; there is no freeform reorder.
const CHAIN_DRAGGABLE_IDS = new Set(["pedal", "send", "eq1", "eq2"]);

function chainStageDraggable(stage) {
  return CHAIN_DRAGGABLE_IDS.has(stage.id)
    && currentView !== "amp"
    && !draftEditingLocked()
    && (!stageUnbound(stage) || (CHAIN_PLACEMENT_KEYS[stage.id] && completeEditorStatus === "complete"));
}

function chainPlacementDropValue(stageId, order, targetStageId) {
  const ampIndex = order.indexOf("amp");
  const targetIndex = order.indexOf(targetStageId);
  if (ampIndex === -1 || targetIndex === -1) return null;
  if (stageId === "pedal") return targetIndex <= ampIndex ? 0 : 1;
  if (stageId === "eq1" || stageId === "eq2") return targetIndex <= ampIndex ? 0 : 1;
  if (stageId === "send") {
    const fvIndex = order.indexOf("fv");
    const lastIndex = order.length - 1;
    if (targetIndex >= lastIndex) return 1;
    if (fvIndex !== -1 && targetIndex >= fvIndex) return 0;
    return 2;
  }
  return null;
}

function applyChainDrag(stageId, targetStageId) {
  if (!CHAIN_DRAGGABLE_IDS.has(stageId) || stageId === targetStageId) return;
  if (currentView === "amp" || draftEditingLocked()) return;
  const order = displayedChainStages().map(item => item.id);
  const value = chainPlacementDropValue(stageId, order, targetStageId);
  if (value === null) return;
  if (stageId === "eq1" || stageId === "eq2") {
    const stage = stages.find(item => item.id === stageId);
    const param = stage?.patchEqPositionParam;
    if (!param || Object.is(param.draft, value)) return;
    const from = param.draft;
    param.draft = value;
    commitChange(stageId, param.id, from, value);
    renderAllAndFocus(`.stage-node[data-stage="${stageId}"]`);
    return;
  }
  const key = CHAIN_PLACEMENT_KEYS[stageId];
  const displayDocument = workbenchState?.document || ampLiveSnapshot?.tone || null;
  if (!key || !completeEditorModel || !displayDocument) return;
  const row = completeEditorModel.row(key, { draft: displayDocument });
  if (!row || Object.is(row.draftValue, value)) return;
  queueChainPlacementEdit(key, value, row.label);
}

function bindEqFields(editor, stage) {
  editor.querySelectorAll("[data-eq-param]").forEach(input => {
    const param = stage.params.find(item => item.id === input.dataset.eqParam);
    if (!param) return;
    input.dataset.startValue = String(param.draft);
    const begin = () => {
      input.dataset.startValue = String(param.draft);
      selectedParameterId = param.id;
      renderInspector();
    };
    input.addEventListener("focus", begin);
    input.addEventListener("pointerdown", begin);
    input.addEventListener("input", () => {
      if (draftEditingLocked() || input.value === "") return;
      const value = clamp(Number(input.value), param.min, param.max);
      param.draft = value;
      syncEqFieldValues(editor, param);
      updateEqVisualization(editor, stage);
      selectedParameterId = param.id;
      renderInspector();
    });
    input.addEventListener("change", () => {
      if (draftEditingLocked()) return;
      const from = Number(input.dataset.startValue ?? param.draft);
      const value = input.value === "" ? from : Number(input.value);
      const to = Number.isFinite(value) ? clamp(value, param.min, param.max) : from;
      param.draft = to;
      syncEqFieldValues(editor, param);
      if (from !== to) commitChange(stage.id, param.id, from, to);
      input.dataset.startValue = String(to);
      if (param.semanticRole === "routing-position") {
        renderAllAndFocus(".patch-eq-routing select");
      } else {
        refreshAfterParameterCommit();
      }
    });
  });
}

function syncEqFieldValues(editor, param) {
  editor.querySelectorAll("[data-eq-param]").forEach(input => {
    if (input.dataset.eqParam !== param.id) return;
    input.value = shownEqValue(param);
    input.setAttribute("aria-valuetext", formatValue(param, shownEqValue(param)));
    if (input.matches('input[type="range"]')) {
      input.style.setProperty("--eq-pos", `${valuePosition(param, shownEqValue(param))}%`);
    }
  });
  editor.querySelectorAll("[data-eq-value]").forEach(label => {
    if (label.dataset.eqValue === param.id) label.textContent = formatValue(param, shownEqValue(param));
  });
}

function updateEqVisualization(editor, stage) {
  if (editor.dataset.eqKind === "parametric-eq") updatePeqGraph(editor, stage);
}

function renderGraphicEqEditor(stage) {
  const editor = document.createElement("section");
  editor.className = "specialized-eq graphic-eq-editor";
  editor.dataset.eqKind = "graphic-eq";
  const bands = stage.params.filter(param => /_(?:GEQ|GE10)_(?:31Hz|62Hz|125Hz|250Hz|500Hz|1kHz|2kHz|4kHz|8kHz|16kHz)$/.test(param.stableId));
  const level = eqParam(stage, "_GEQ_LEVEL");
  if (bands.length !== 10 || !level) return null;
  const disabled = draftEditingLocked() ? "disabled" : "";
  editor.innerHTML = `
    <header class="eq-editor-heading">
      <span class="instrument-label">10 fixed bands · −24 to +24 dB</span>
      <p>Direct band shaping with exact native dB values. The blue ticks show Amp Live while comparing.</p>
    </header>
    <div class="geq-scale" aria-hidden="true"><span>+24</span><span>0 dB</span><span>−24</span></div>
    <div class="geq-bands">${bands.map(param => {
      const shown = shownEqValue(param);
      return `
        <label class="geq-band" data-parameter="${param.id}">
          <span class="geq-value" data-eq-value="${param.id}">${formatValue(param, shown)}</span>
          <span class="geq-track" style="--amp-pos:${valuePosition(param, param.amp)}%">
            <input class="geq-range" type="range" min="${param.min}" max="${param.max}" step="1" value="${shown}" ${disabled} data-eq-param="${param.id}" style="--eq-pos:${valuePosition(param, shown)}%" aria-label="${param.label}" aria-valuetext="${formatValue(param, shown)}">
            <i class="geq-zero" aria-hidden="true"></i><b class="geq-amp-marker" aria-hidden="true"></b>
          </span>
          <strong translate="no">${param.label}</strong>
          <span class="eq-exact"><input type="number" min="${param.min}" max="${param.max}" step="1" value="${shown}" ${disabled} data-eq-param="${param.id}" aria-label="${param.label} exact dB value"><small>dB</small></span>
        </label>`;
    }).join("")}</div>
    <div class="eq-output-control"><div><span class="eyebrow">OUTPUT</span><strong>Level</strong></div></div>`;
  editor.querySelector(".eq-output-control").appendChild(renderControl(stage, level));
  bindEqFields(editor, stage);
  return editor;
}

function enumCanonical(param, value) {
  const option = param?.enumValues?.find(item => item.value === Number(value));
  return option?.canonicalValue ?? null;
}

function frequencyPercent(frequency) {
  if (!frequency) return 0;
  const minimum = Math.log10(20);
  const maximum = Math.log10(10000);
  return clamp((Math.log10(frequency) - minimum) / (maximum - minimum), 0, 1) * 100;
}

function frequencyForPercent(percent) {
  return 10 ** (Math.log10(20) + clamp(percent, 0, 1) * (Math.log10(10000) - Math.log10(20)));
}

function nearestFrequencyValue(param, frequency) {
  const values = param.enumValues.filter(item => Number.isFinite(item.canonicalValue));
  return values.reduce((nearest, item) => (
    Math.abs(Math.log(item.canonicalValue / frequency)) < Math.abs(Math.log(nearest.canonicalValue / frequency)) ? item : nearest
  )).value;
}

function peqValue(stage, suffix, source = "draft") {
  const param = eqParam(stage, suffix);
  return source === "amp" ? param.amp : param.draft;
}

function peqResponse(stage, frequency, source) {
  const lowGain = peqValue(stage, "_PEQ_LOW_GAIN", source);
  const lowMidGain = peqValue(stage, "_PEQ_LOWMID_GAIN", source);
  const highMidGain = peqValue(stage, "_PEQ_HIGHMID_GAIN", source);
  const highGain = peqValue(stage, "_PEQ_HIGH_GAIN", source);
  const lowMidFrequency = enumCanonical(eqParam(stage, "_PEQ_LOWMID_FREQ"), peqValue(stage, "_PEQ_LOWMID_FREQ", source));
  const highMidFrequency = enumCanonical(eqParam(stage, "_PEQ_HIGHMID_FREQ"), peqValue(stage, "_PEQ_HIGHMID_FREQ", source));
  const lowMidQ = enumCanonical(eqParam(stage, "_PEQ_LOWMID_Q"), peqValue(stage, "_PEQ_LOWMID_Q", source));
  const highMidQ = enumCanonical(eqParam(stage, "_PEQ_HIGHMID_Q"), peqValue(stage, "_PEQ_HIGHMID_Q", source));
  const lowShelf = lowGain / (1 + (frequency / 180) ** 2);
  const highShelf = highGain / (1 + (2500 / frequency) ** 2);
  const bell = (gain, centre, q) => gain * Math.exp(-0.5 * (Math.log(frequency / centre) / (1.15 / Math.sqrt(q))) ** 2);
  return clamp(lowShelf + bell(lowMidGain, lowMidFrequency, lowMidQ) + bell(highMidGain, highMidFrequency, highMidQ) + highShelf, -24, 24);
}

function peqCurvePath(stage, source) {
  const points = Array.from({ length: 97 }, (_, index) => {
    const x = index / 96;
    const frequency = frequencyForPercent(x);
    const response = peqResponse(stage, frequency, source);
    const y = 150 - response / 24 * 126;
    return `${index ? "L" : "M"}${Math.round(x * 1000)},${Math.round(y)}`;
  });
  return points.join(" ");
}

function peqField(param, label = param.label) {
  const shown = shownEqValue(param);
  const disabled = draftEditingLocked() ? "disabled" : "";
  if (param.enumValues?.length) {
    return `<label><span>${label}</span><select ${disabled} data-eq-param="${param.id}" aria-label="${label}">${param.enumValues.map(option => `<option value="${option.value}"${option.value === Number(shown) ? " selected" : ""}>${option.label}</option>`).join("")}</select></label>`;
  }
  return `<label><span>${label}</span><span class="eq-exact"><input type="number" min="${param.min}" max="${param.max}" step="${param.step}" value="${shown}" ${disabled} data-eq-param="${param.id}" aria-label="${label} exact value"><small>${param.unit || "native"}</small></span></label>`;
}

function renderParametricEqEditor(stage) {
  const editor = document.createElement("section");
  editor.className = "specialized-eq parametric-eq-editor";
  editor.dataset.eqKind = "parametric-eq";
  const params = {
    lowCut: eqParam(stage, "_PEQ_LOW_CUT"),
    lowGain: eqParam(stage, "_PEQ_LOW_GAIN"),
    lowMidFrequency: eqParam(stage, "_PEQ_LOWMID_FREQ"),
    lowMidQ: eqParam(stage, "_PEQ_LOWMID_Q"),
    lowMidGain: eqParam(stage, "_PEQ_LOWMID_GAIN"),
    highMidFrequency: eqParam(stage, "_PEQ_HIGHMID_FREQ"),
    highMidQ: eqParam(stage, "_PEQ_HIGHMID_Q"),
    highMidGain: eqParam(stage, "_PEQ_HIGHMID_GAIN"),
    highGain: eqParam(stage, "_PEQ_HIGH_GAIN"),
    highCut: eqParam(stage, "_PEQ_HIGH_CUT"),
    level: eqParam(stage, "_PEQ_LEVEL")
  };
  if (Object.values(params).some(value => !value)) return null;
  editor.innerHTML = `
    <header class="eq-editor-heading">
      <span class="instrument-label">4 bands · discrete Katana values</span>
      <p>Drag gain nodes; mid bands also snap horizontally to the amp's 28 verified frequencies.</p>
    </header>
    <div class="peq-plot" role="group" aria-label="Parametric EQ response guide">
      <svg viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true">
        <g class="peq-grid"><path d="M0 24H1000 M0 87H1000 M0 150H1000 M0 213H1000 M0 276H1000"></path><path d="M0 0V300 M259 0V300 M519 0V300 M778 0V300 M1000 0V300"></path></g>
        <path class="peq-cut peq-low-cut" data-peq-low-cut></path><path class="peq-cut peq-high-cut" data-peq-high-cut></path>
        <path class="peq-curve peq-amp-curve" data-peq-amp-curve></path><path class="peq-curve" data-peq-curve></path>
        <g class="peq-amp-nodes" data-peq-amp-nodes></g>
      </svg>
      <span class="peq-axis peq-axis-y"><i>+24</i><i>0 dB</i><i>−24</i></span>
      <span class="peq-axis peq-axis-x"><i>20 Hz</i><i>100</i><i>1k</i><i>10k</i></span>
      ${[
        ["low", "Low shelf", params.lowGain, null, 100],
        ["lowmid", "Low-mid", params.lowMidGain, params.lowMidFrequency, null],
        ["highmid", "High-mid", params.highMidGain, params.highMidFrequency, null],
        ["high", "High shelf", params.highGain, null, 6300]
      ].map(([id, label, gain, frequency, fixedFrequency], index) => `<button type="button" class="peq-node" id="peq-node-${stage.id}-${id}" data-peq-node="${id}" data-gain-param="${gain.id}" ${frequency ? `data-frequency-param="${frequency.id}"` : `data-fixed-frequency="${fixedFrequency}"`} ${draftEditingLocked() ? "disabled" : ""} aria-label="${label}"><b>${index + 1}</b><span>${label}</span></button>`).join("")}
      <p class="peq-model-note">Interaction guide from verified discrete parameters · not a measured analyzer · output Level excluded from curve</p>
    </div>
    <div class="peq-band-grid">
      <section><strong>Low cut</strong>${peqField(params.lowCut, "Frequency")}</section>
      <section><strong>Low shelf</strong>${peqField(params.lowGain, "Gain")}</section>
      <section><strong>Low-mid</strong>${peqField(params.lowMidFrequency, "Frequency")}${peqField(params.lowMidGain, "Gain")}${peqField(params.lowMidQ, "Q")}</section>
      <section><strong>High-mid</strong>${peqField(params.highMidFrequency, "Frequency")}${peqField(params.highMidGain, "Gain")}${peqField(params.highMidQ, "Q")}</section>
      <section><strong>High shelf</strong>${peqField(params.highGain, "Gain")}</section>
      <section><strong>High cut</strong>${peqField(params.highCut, "Frequency")}</section>
      <section class="peq-output"><strong>Output</strong>${peqField(params.level, "Level")}</section>
    </div>`;
  bindEqFields(editor, stage);
  bindPeqNodes(editor, stage);
  updatePeqGraph(editor, stage);
  return editor;
}

function peqNodeDefinitions(stage, source = "draft") {
  const value = param => source === "amp" ? param.amp : param.draft;
  return [
    { id: "low", gain: eqParam(stage, "_PEQ_LOW_GAIN"), frequency: 100 },
    { id: "lowmid", gain: eqParam(stage, "_PEQ_LOWMID_GAIN"), frequencyParam: eqParam(stage, "_PEQ_LOWMID_FREQ") },
    { id: "highmid", gain: eqParam(stage, "_PEQ_HIGHMID_GAIN"), frequencyParam: eqParam(stage, "_PEQ_HIGHMID_FREQ") },
    { id: "high", gain: eqParam(stage, "_PEQ_HIGH_GAIN"), frequency: 6300 }
  ].map(item => ({
    ...item,
    gainValue: value(item.gain),
    frequencyValue: item.frequency ?? enumCanonical(item.frequencyParam, value(item.frequencyParam))
  }));
}

function updatePeqGraph(editor, stage) {
  const curve = editor.querySelector("[data-peq-curve]");
  if (!curve) return;
  curve.setAttribute("d", peqCurvePath(stage, currentView === "amp" ? "amp" : "draft"));
  const ampCurve = editor.querySelector("[data-peq-amp-curve]");
  ampCurve.setAttribute("d", peqCurvePath(stage, "amp"));
  ampCurve.hidden = currentView !== "compare";
  const nodes = peqNodeDefinitions(stage, currentView === "amp" ? "amp" : "draft");
  nodes.forEach(item => {
    const node = editor.querySelector(`[data-peq-node="${item.id}"]`);
    node.style.left = `${5 + frequencyPercent(item.frequencyValue) * 0.9}%`;
    node.style.top = `${48 - item.gainValue / 48 * 72}%`;
    node.setAttribute("aria-label", `${node.querySelector("span").textContent}: ${item.frequencyValue} Hz, ${item.gainValue > 0 ? "+" : ""}${item.gainValue} dB`);
  });
  const ampNodes = editor.querySelector("[data-peq-amp-nodes]");
  ampNodes.innerHTML = currentView === "compare" ? peqNodeDefinitions(stage, "amp").map(item => `<circle cx="${frequencyPercent(item.frequencyValue) * 10}" cy="${150 - item.gainValue / 24 * 126}" r="7"></circle>`).join("") : "";
  const lowCut = enumCanonical(eqParam(stage, "_PEQ_LOW_CUT"), peqValue(stage, "_PEQ_LOW_CUT", currentView === "amp" ? "amp" : "draft"));
  const highCut = enumCanonical(eqParam(stage, "_PEQ_HIGH_CUT"), peqValue(stage, "_PEQ_HIGH_CUT", currentView === "amp" ? "amp" : "draft"));
  editor.querySelector("[data-peq-low-cut]").setAttribute("d", lowCut ? `M${frequencyPercent(lowCut) * 10},0V300` : "");
  editor.querySelector("[data-peq-high-cut]").setAttribute("d", highCut ? `M${frequencyPercent(highCut) * 10},0V300` : "");
}

function bindPeqNodes(editor, stage) {
  editor.querySelectorAll("[data-peq-node]").forEach(node => {
    const gain = stage.params.find(param => param.id === node.dataset.gainParam);
    const frequency = stage.params.find(param => param.id === node.dataset.frequencyParam);
    let startGain = gain.draft;
    let startFrequency = frequency?.draft;
    const updateFromPointer = event => {
      const plot = editor.querySelector(".peq-plot");
      const rect = plot.getBoundingClientRect();
      const normalizedY = clamp(((event.clientY - rect.top) / rect.height - 0.12) / 0.72, 0, 1);
      gain.draft = clamp(Math.round((0.5 - normalizedY) * 48), gain.min, gain.max);
      if (frequency) {
        const percent = clamp(((event.clientX - rect.left) / rect.width - 0.05) / 0.9, 0, 1);
        frequency.draft = nearestFrequencyValue(frequency, frequencyForPercent(percent));
      }
      syncEqFieldValues(editor, gain);
      if (frequency) syncEqFieldValues(editor, frequency);
      selectedParameterId = gain.id;
      updatePeqGraph(editor, stage);
      renderInspector();
    };
    node.addEventListener("pointerdown", event => {
      if (draftEditingLocked()) return;
      startGain = gain.draft;
      startFrequency = frequency?.draft;
      node.setPointerCapture(event.pointerId);
      updateFromPointer(event);
    });
    node.addEventListener("pointermove", event => {
      if (node.hasPointerCapture(event.pointerId)) updateFromPointer(event);
    });
    node.addEventListener("pointerup", event => {
      if (!node.hasPointerCapture(event.pointerId)) return;
      node.releasePointerCapture(event.pointerId);
      if (startGain !== gain.draft) commitChange(stage.id, gain.id, startGain, gain.draft);
      if (frequency && startFrequency !== frequency.draft) commitChange(stage.id, frequency.id, startFrequency, frequency.draft, true);
      refreshAfterParameterCommit();
    });
    node.addEventListener("keydown", event => {
      if (draftEditingLocked() || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        const from = gain.draft;
        gain.draft = clamp(from + (event.key === "ArrowUp" ? 1 : -1), gain.min, gain.max);
        if (from !== gain.draft) commitChange(stage.id, gain.id, from, gain.draft);
      } else if (frequency) {
        const from = frequency.draft;
        frequency.draft = clamp(from + (event.key === "ArrowRight" ? 1 : -1), frequency.min, frequency.max);
        if (from !== frequency.draft) commitChange(stage.id, frequency.id, from, frequency.draft);
      }
      selectedParameterId = gain.id;
      renderAllAndFocus(`#${node.id}`);
    });
  });
}

function renderControl(stage, param) {
  const wrapper = document.createElement("div");
  wrapper.className = "parameter-control";
  wrapper.dataset.parameter = param.id;

  if (param.kind === "boolean") {
    wrapper.innerHTML = `
      <label class="boolean-control">
        <span class="boolean-copy"><strong translate="no">${param.label}</strong><span>${param.meaning}</span></span>
        <span class="switch-control">
          <input type="checkbox" ${stateValue(param) ? "checked" : ""} ${draftEditingLocked() ? "disabled" : ""} aria-label="${param.label}">
          <span aria-hidden="true"></span><b>${stateValue(param) ? "On" : "Off"}</b>
        </span>
      </label>`;
    const checkbox = wrapper.querySelector("input");
    checkbox.addEventListener("focus", () => selectInspectorParameter(param.id));
    checkbox.addEventListener("change", () => {
      commitChange(stage.id, param.id, param.draft, checkbox.checked);
      param.draft = checkbox.checked;
      selectedParameterId = param.id;
      renderAllAndFocus(`[data-parameter="${param.id}"] input[type="checkbox"]`);
    });
    return wrapper;
  }

  const shownValue = stateValue(param);
  const draftPosition = valuePosition(param, shownValue);
  const ampPosition = valuePosition(param, param.amp);
  const bipolar = param.signed && param.min < 0 && param.max > 0;
  const zeroPosition = bipolar ? valuePosition(param, 0) : 0;
  const fillStart = bipolar ? Math.min(zeroPosition, draftPosition) : 0;
  const fillEnd = bipolar ? Math.max(zeroPosition, draftPosition) : draftPosition;
  const deltaText = formatDelta(param.draft, param.amp);
  const referenceId = `amp-reference-${stage.id}-${param.id}`;
  const referenceDescription = currentView === "compare" ? ` aria-describedby="${referenceId}"` : "";
  wrapper.classList.toggle("is-bipolar", bipolar);
  wrapper.classList.toggle("is-centered", bipolar && Number(shownValue) === 0);
  wrapper.innerHTML = `
    <div class="control-label-row">
      <label class="control-label" translate="no" for="range-${stage.id}-${param.id}">${param.label}</label>
      <span class="value-editor">
        <input class="value-input" id="value-${stage.id}-${param.id}" type="number" min="${param.min}" max="${param.max}" step="${param.step}" value="${shownValue}" ${draftEditingLocked() ? "disabled" : ""} aria-label="${param.label} exact value"${referenceDescription}>
        <span class="value-unit">${param.unit || ""}</span>
      </span>
    </div>
    <div class="track-wrap" style="--zero-pos:${zeroPosition}%;--fill-start:${fillStart}%;--fill-end:${fillEnd}%">
      <input class="range-input" id="range-${stage.id}-${param.id}" type="range" min="${param.min}" max="${param.max}" step="${param.step}" value="${shownValue}" ${draftEditingLocked() ? "disabled" : ""} style="--draft-pos:${draftPosition}%;--fill-start:${fillStart}%;--fill-end:${fillEnd}%" aria-label="${param.label}" aria-valuetext="${formatValue(param, shownValue)}"${referenceDescription}>
      ${bipolar ? '<span class="zero-tick" aria-hidden="true"></span>' : ""}
    </div>
    <div class="amp-reference" style="--amp-pos:${ampPosition}%">
      <span class="amp-reference-label">Amp Live</span>
      <span class="amp-reference-track" aria-hidden="true"><i></i></span>
      <span class="amp-reference-value" id="${referenceId}">${formatValue(param, param.amp)} · ${deltaText}</span>
    </div>
    <div class="range-anchors${bipolar ? " is-bipolar" : ""}">
      <span>${formatValue(param, param.min)}</span>
      ${bipolar ? `<button class="zero-reset" type="button" ${draftEditingLocked() ? "disabled" : ""} aria-label="Reset ${param.label} to zero">0</button>` : ""}
      <span>${formatValue(param, param.max)}</span>
    </div>
  `;

  const range = wrapper.querySelector(".range-input");
  const number = wrapper.querySelector(".value-input");
  const begin = () => {
    range.dataset.startValue = String(param.draft);
    number.dataset.startValue = String(param.draft);
    selectInspectorParameter(param.id);
  };
  range.addEventListener("pointerdown", begin);
  range.addEventListener("focus", begin);
  number.addEventListener("focus", begin);
  range.addEventListener("input", () => updateParameterLive(param, Number(range.value), number, range));
  number.addEventListener("input", () => {
    if (number.value === "") return;
    const value = clamp(Number(number.value), param.min, param.max);
    updateParameterLive(param, value, number, range);
  });
  range.addEventListener("change", () => {
    const from = Number(range.dataset.startValue ?? param.draft);
    const to = clamp(Number(range.value), param.min, param.max);
    finalizeParameterChange(stage.id, param, from, to);
    range.dataset.startValue = String(to);
    number.dataset.startValue = String(to);
  });
  number.addEventListener("change", () => {
    const from = Number(number.dataset.startValue ?? param.draft);
    const parsed = number.value.trim() === "" ? from : Number(number.value);
    const to = Number.isFinite(parsed) ? clamp(parsed, param.min, param.max) : from;
    number.value = String(to);
    updateParameterLive(param, to, number, range);
    finalizeParameterChange(stage.id, param, from, to);
    range.dataset.startValue = String(to);
    number.dataset.startValue = String(to);
  });
  if (bipolar) {
    const reset = wrapper.querySelector(".zero-reset");
    const resetToZero = () => {
      if (draftEditingLocked() || param.draft === 0) return;
      const from = param.draft;
      param.draft = 0;
      commitChange(stage.id, param.id, from, 0);
      selectedParameterId = param.id;
      renderAllAndFocus(`#range-${stage.id}-${param.id}`);
      showToast(`${param.label} reset to centre`);
    };
    reset.addEventListener("click", resetToZero);
    wrapper.querySelector(".track-wrap").addEventListener("dblclick", resetToZero);
  }
  return wrapper;
}

function updateParameterLive(param, value, numberInput, rangeInput) {
  const clamped = clamp(value, param.min, param.max);
  param.draft = clamped;
  if (selectedStageId === "amp" && rangeInput.id === "range-amp-" + param.id) renderAmpCore();
  numberInput.value = clamped;
  rangeInput.value = clamped;
  rangeInput.style.setProperty("--draft-pos", `${valuePosition(param, clamped)}%`);
  rangeInput.setAttribute("aria-valuetext", formatValue(param, clamped));
  const referenceValue = rangeInput.closest(".parameter-control").querySelector(".amp-reference-value");
  if (referenceValue) referenceValue.textContent = `${formatValue(param, param.amp)} · ${formatDelta(param.draft, param.amp)}`;
  rangeInput.closest(".parameter-control").classList.toggle("is-centered", Number(clamped) === 0);
  if (param.signed && param.min < 0 && param.max > 0) {
    const zeroPosition = valuePosition(param, 0);
    const draftPosition = valuePosition(param, clamped);
    const fillStart = Math.min(zeroPosition, draftPosition);
    const fillEnd = Math.max(zeroPosition, draftPosition);
    rangeInput.style.setProperty("--fill-start", `${fillStart}%`);
    rangeInput.style.setProperty("--fill-end", `${fillEnd}%`);
    const track = rangeInput.closest(".track-wrap");
    track.style.setProperty("--fill-start", `${fillStart}%`);
    track.style.setProperty("--fill-end", `${fillEnd}%`);
  }
  selectedParameterId = param.id;
  renderInspector();
}

function finalizeParameterChange(stageId, param, from, to) {
  const next = clamp(to, param.min, param.max);
  param.draft = next;
  if (from !== next) commitChange(stageId, param.id, from, next);
  refreshAfterParameterCommit();
}

function refreshAfterParameterCommit() {
  renderChain();
  if (currentLens === "parameters") renderParameterTable();
  renderInspector();
  renderStateSummary();
  updateHistoryButtons();
}

function renderAllAndFocus(selector) {
  renderAll();
  requestAnimationFrame(() => document.querySelector(selector)?.focus({ preventScroll: true }));
}

let pickerPosition = 0;
function revealPicker() {
  // On short screens the options would otherwise start behind the footer.
  const bounds = algorithmTray.getBoundingClientRect();
  const end = document.querySelector(".transaction-shelf").getBoundingClientRect().top;
  if (bounds.bottom <= end || bounds.top < 130) return;
  const heading = stageTitle.closest(".stage-heading").getBoundingClientRect();
  const reserve = heading.height > window.innerHeight * .48 ? algorithmToggle.getBoundingClientRect() : heading;
  window.scrollBy(0, Math.min(bounds.bottom - end + 12, Math.max(0, reserve.top - 16)));
}
function restorePickerPosition() {
  window.scrollTo(0,pickerPosition);
}

function closeAlgorithmTray() {
  if (!algorithmTrayOpen) return;
  algorithmTrayOpen = false;
  renderAllAndFocus("#algorithmToggle");
  restorePickerPosition();
  leaveOverlay("picker");
}

function commitChange(stageId, parameterId, from, to, preserveSelection = false) {
  queueDraftMutation(parameterMutation(stageId, parameterId, to));
}

function commitStageChange(change) {
  queueDraftMutation(stageMutation(change));
}

function renderInspector() {
  const stage = selectedStage();
  const param = selectedParameter();
  if (stageUnbound(stage)) {
    document.getElementById("inspectorTitle").textContent = `${stage.label} mapping`;
    document.getElementById("inspectorValue").textContent = "—";
    document.getElementById("inspectorUnit").textContent = "hidden";
    document.getElementById("inspectorMeaning").textContent = "Focused controls unavailable";
    document.getElementById("inspectorRange").textContent = "Available in complete tone capture";
    document.getElementById("inspectorDraft").textContent = "—";
    document.getElementById("inspectorAmp").textContent = "—";
    document.getElementById("inspectorDifference").textContent = "Not compared";
    document.getElementById("inspectorRelationship").textContent = "This stage has no verified focused controls. Use the Parameters view.";
    document.getElementById("protocolId").textContent = "Mapping pending";
    document.getElementById("protocolNative").textContent = "Captured, not bound";
    document.getElementById("protocolEncoding").textContent = "Schema-defined";
    document.getElementById("protocolWire").textContent = "Not displayed";
    document.getElementById("inspectorScaleFill").style.width = "0%";
    document.getElementById("inspectorAmpMarker").style.left = "0%";
    return;
  }
  if (!param) return;
  const displayValue = stateValue(param);
  document.getElementById("inspectorTitle").textContent = param.label;
  document.getElementById("inspectorValue").textContent = formatValue(param, displayValue).replace(` ${param.unit}`, "");
  document.getElementById("inspectorUnit").textContent = param.unit || "";
  document.getElementById("inspectorMeaning").textContent = param.meaning;
  document.getElementById("inspectorRange").textContent = param.kind === "boolean" ? "Off / On" : `${formatValue(param, param.min)}—${formatValue(param, param.max)}`;
  document.getElementById("inspectorDraft").textContent = formatValue(param, param.draft);
  document.getElementById("inspectorAmp").textContent = formatValue(param, param.amp);
  const difference = Number(param.draft) - Number(param.amp);
  document.getElementById("inspectorDifference").textContent = difference === 0 ? "Same" : `${difference > 0 ? "+" : ""}${Number(difference.toFixed(2))}`;
  document.getElementById("inspectorRelationship").textContent = param.relationship || stage.role;
  const inspectorScale = document.querySelector(".inspector-scale");
  const inspectorFill = document.getElementById("inspectorScaleFill");
  const bipolar = param.signed && param.min < 0 && param.max > 0;
  inspectorScale.classList.toggle("is-bipolar", bipolar);
  if (bipolar) {
    const zeroPosition = valuePosition(param, 0);
    const displayPosition = valuePosition(param, displayValue);
    inspectorScale.style.setProperty("--zero-pos", `${zeroPosition}%`);
    inspectorFill.style.left = `${Math.min(zeroPosition, displayPosition)}%`;
    inspectorFill.style.width = `${Math.abs(displayPosition - zeroPosition)}%`;
  } else {
    inspectorFill.style.left = "0";
    inspectorFill.style.width = `${valuePosition(param, displayValue)}%`;
  }
  document.getElementById("inspectorAmpMarker").style.left = `${valuePosition(param, param.amp)}%`;
  document.getElementById("protocolId").textContent = param.stableId;
  document.getElementById("protocolNative").textContent = String(displayValue);
  document.getElementById("protocolEncoding").textContent = param.encoding;
  document.getElementById("protocolWire").textContent = wireValue(param, displayValue);
}

function selectInspectorParameter(parameterId) {
  selectedParameterId = parameterId;
  renderInspector();
}

function stageParameterScopes(stage) {
  if (!stage.retainedSlots) {
    return [{
      slotValue: null,
      slotLabel: "",
      params: stage.params,
      draftType: stage.type,
      draftTypeValue: stage.typeValue,
      ampType: stage.ampType,
      ampTypeValue: stage.ampTypeValue,
      algorithmOptions: stage.algorithmOptions
    }];
  }
  return stage.retainedSlots.map(slot => ({
    slotValue: slot.color.value,
    slotLabel: slot.color.label,
    params: slot.kind === "mod-fx" ? modFxParametersForSlot(stage, slot) : slot.params,
    draftType: slot.type,
    draftTypeValue: slot.typeValue,
    ampType: slot.ampType,
    ampTypeValue: slot.ampTypeValue,
    algorithmOptions: slot.algorithmOptions
  }));
}

function parameterScopeAlgorithm(scope, source) {
  const value = source === "amp" ? scope.ampTypeValue : scope.draftTypeValue;
  return scope.algorithmOptions?.find(option => option.value === value) || null;
}

const COMPLETE_FAMILY_CATEGORIES = Object.freeze({
  amp: "amplifier",
  "contour-active": "amplifier",
  contour: "amplifier",
  solo: "amplifier",
  "solo-eq": "amplifier",
  booster: "booster",
  "mod-fx": "modulation",
  delay: "time",
  reverb: "time",
  "patch-eq-controls": "eq",
  "patch-eq-graphic": "eq",
  "patch-eq-parametric": "eq"
});

function completeEditorDocument() {
  return workbenchState?.document || ampLiveSnapshot?.tone || null;
}

function completeFamilyCategory(familyId) {
  return COMPLETE_FAMILY_CATEGORIES[familyId] || "routing";
}

function completeEditorFamilies(query = "") {
  const draft = completeEditorDocument();
  if (!completeEditorModel || !draft) return null;
  return completeEditorModel.families({
    draft,
    ampLive: ampLiveSnapshot?.tone || null,
    query
  });
}

function completeEditorRange(row) {
  if (row.options.length) return `${row.options.length} verified options`;
  if (row.kind === "text") return `Up to ${row.display.maxCharacters || 16} ASCII characters`;
  return `${row.minimum}—${row.maximum}`;
}

function completeEditorInput(row) {
  const disabled = draftEditingLocked() || !row.editable || row.applicability === "unknown";
  const attributes = `data-complete-key="${escapeHtml(row.key)}" aria-label="${escapeHtml(`${row.label} exact Draft value`)}"${disabled ? " disabled" : ""}`;
  if (row.kind === "select" || row.kind === "switch") {
    const options = row.options.length
      ? row.options
      : [{ value: 0, label: "Off" }, { value: 1, label: "On" }];
    return `<select class="complete-parameter-input" ${attributes}>${options.map(option => (
      `<option value="${escapeHtml(option.value)}"${Object.is(option.value, row.draftValue) ? " selected" : ""}>${escapeHtml(option.label)}</option>`
    )).join("")}</select>`;
  }
  if (row.kind === "text") {
    return `<input class="complete-parameter-input" type="text" maxlength="${row.display.maxCharacters || 16}" value="${escapeHtml(String(row.draftValue ?? "").replace(/\s+$/u, ""))}" ${attributes}>`;
  }
  return `<input class="complete-parameter-input" type="number" min="${row.minimum}" max="${row.maximum}" step="1" value="${escapeHtml(row.draftValue)}" ${attributes}>`;
}

function completeRowStageId(row) {
  const key = row.key.toUpperCase();
  if (key.includes("PEDALFX")) return "pedal";
  if (key.includes("BOOSTER")) return "booster";
  if (key.includes("EQ1")) return "eq1";
  if (key.includes("EQ2")) return "eq2";
  if (key.includes("DELAY2") || key.includes("DLY2")) return "delay2";
  if (key.includes("DELAY") || key.includes("DLY1")) return "delay1";
  if (key.includes("REVERB")) return "reverb";
  if (key.startsWith("PATCH%SENDRETURN/") || key.includes("SEND_RETURN")) return "send";
  if (key.includes("PATCH%FV") || key.includes("FOOT_VOLUME")) return "fv";
  if (key.includes("PATCH%MOD") || key.includes("_MOD_")) return "mod";
  if (key.includes("PATCH%FX") || key.includes("_FX_")) return "fx";
  // Amp is the technical home for patch-wide identity, routing, assignments,
  // contour, solo, noise suppression and panel mirrors without a chain tile.
  return "amp";
}

function appendCompleteToneControls(stage) {
  const families = completeEditorFamilies();
  if (!families || currentView === "amp") return;
  const rows = families.flatMap(family => family.rows).filter(row => completeRowStageId(row) === stage.id);
  if (!rows.length) return;
  const details = document.createElement("details");
  details.className = "complete-tone-controls";
  details.innerHTML = `<summary><span><strong>Complete verified controls</strong><small>${rows.length} exact ${rows.length === 1 ? "parameter" : "parameters"}</small></span><i aria-hidden="true">⌄</i></summary><div class="complete-tone-controls-body"></div>`;
  details.addEventListener("toggle", () => {
    if (!details.open || details.dataset.rendered === "true") return;
    details.dataset.rendered = "true";
    const body = details.querySelector(".complete-tone-controls-body");
    body.innerHTML = rows.map(row => `<label class="complete-tone-control" data-applicability="${row.applicability}">
      <span><strong translate="no">${escapeHtml(row.label)}</strong><small>${escapeHtml(`${row.familyLabel} · ${row.key}`)}</small></span>
      ${completeEditorInput(row)}
      <em>${escapeHtml(row.applicability === "inactive" ? "Inactive · stored" : row.applicability === "unknown" ? "Unresolved" : row.editable ? row.draftDisplay : "Inspect only")}</em>
    </label>`).join("");
    body.querySelectorAll("[data-complete-key]").forEach(control => {
      control.addEventListener("change", () => queueCompleteEditorEdit(control));
    });
  });
  parameterGroups.appendChild(details);
}

function renderCompleteParameterCategories(families) {
  const counts = new Map(parameterCategories.map(category => [category.id, 0]));
  families.forEach(family => {
    counts.set("all", counts.get("all") + family.rows.length);
    const category = completeFamilyCategory(family.id);
    counts.set(category, counts.get(category) + family.rows.length);
  });
  parameterCategoriesElement.innerHTML = parameterCategories.map(category => {
    const selected = category.id === currentParameterCategory;
    return `<button type="button" data-category="${category.id}" class="${selected ? "is-selected" : ""}" aria-pressed="${selected}"><span>${category.label}</span><small>${counts.get(category.id) || 0}</small></button>`;
  }).join("");
  parameterCategoriesElement.querySelectorAll("button[data-category]").forEach(button => {
    button.addEventListener("click", () => {
      currentParameterCategory = button.dataset.category;
      renderParameterCategories();
      renderParameterTable();
    });
  });
}

function renderCompleteParameterTable(families) {
  const rows = families
    .filter(family => currentParameterCategory === "all" || completeFamilyCategory(family.id) === currentParameterCategory)
    .flatMap(family => family.rows);
  parameterTableBody.innerHTML = rows.map(row => {
    const state = row.applicability === "unknown"
      ? "Unresolved"
      : row.applicability === "inactive"
        ? "Inactive · stored"
        : row.differs ? "Different" : "Active";
    const stateClass = row.applicability === "unknown"
      ? "different"
      : row.differs ? "different" : "same";
    return `<tr data-complete-row="${escapeHtml(row.key)}" data-applicability="${row.applicability}">
      <td><span class="parameter-path"><strong translate="no">${escapeHtml(row.label)}</strong><span>${escapeHtml(`${row.familyLabel} / ${row.key}`)}</span></span></td>
      <td>${escapeHtml(row.description)}</td>
      <td>${escapeHtml(completeEditorRange(row))}</td>
      <td>${completeEditorInput(row)}</td>
      <td>${escapeHtml(row.ampDisplay)}</td>
      <td><span class="state-chip ${stateClass}">${escapeHtml(row.editable ? state : "Inspect only")}</span></td>
    </tr>`;
  }).join("") || `<tr><td colspan="6">No matching verified parameters.</td></tr>`;
  parameterTableBody.querySelectorAll("[data-complete-key]").forEach(control => {
    control.addEventListener("change", () => queueCompleteEditorEdit(control));
  });
}

// The chain's constrained routing selectors (Pedal FX / Send-Return position)
// are ordinary generated controls, not a separate placement model — this is
// the same edit path as persistCompleteEditorEdit below, generalized so both
// the compact placement buttons and chain-node drag can call it directly with
// a value instead of reading a DOM <input>.
async function persistGeneratedControlEdit(key, value, { label } = {}) {
  try {
    await ensureServiceDraft();
    const row = completeEditorModel.row(key, { draft: workbenchState.document });
    const command = completeEditorModel.editCommand({ workbench: workbenchState, key, input: value });
    workbenchState = await workbenchApi.editDraft(command);
    stages.forEach(stage => bindStageBaseline(stage, workbenchState.document, {
      bindDraft: true,
      bindAmp: false
    }));
    await refreshResolvedChains({ render: false });
    updateDraftIdentity();
    if (previewTransaction && !transactionUncertain) await syncDraftPreview();
    renderAll();
    const updated = completeEditorModel.row(key, { draft: workbenchState.document });
    showToast(`${label || row.label} set to ${updated.draftDisplay}.`);
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    renderAll();
    showToast(`Could not move ${label || "the effect"}: ${message}`);
    return false;
  }
}

async function persistCompleteEditorEdit(control) {
  const key = control.dataset.completeKey;
  try {
    await ensureServiceDraft();
    const row = completeEditorModel.row(key, { draft: workbenchState.document });
    const allowInactive = row.applicability === "inactive" && globalThis.confirm(RS.t(
      `${row.label} belongs to an inactive algorithm. Store this value anyway? It will not affect the currently heard algorithm.`
    ));
    if (row.applicability === "inactive" && !allowInactive) {
      renderParameterTable();
      return;
    }
    const command = completeEditorModel.editCommand({
      workbench: workbenchState,
      key,
      input: control.value,
      allowInactive
    });
    workbenchState = await workbenchApi.editDraft(command);
    stages.forEach(stage => bindStageBaseline(stage, workbenchState.document, {
      bindDraft: true,
      bindAmp: false
    }));
    await refreshResolvedChains({ render: false });
    updateDraftIdentity();
    if (previewTransaction && !transactionUncertain) await syncDraftPreview();
    renderAll();
    showToast(`${row.label} set to ${completeEditorModel.row(key, { draft: workbenchState.document }).draftDisplay}.`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    renderAll();
    showToast(`Could not edit verified parameter: ${message}`);
  }
}

function queueCompleteEditorEdit(control) {
  serviceEditQueue = serviceEditQueue.then(
    () => persistCompleteEditorEdit(control),
    () => persistCompleteEditorEdit(control)
  );
}

async function loadCompleteEditorModel() {
  if (!globalThis.KatanaEditorContracts || !globalThis.KatanaCompleteEditor) {
    completeEditorStatus = "error";
    completeEditorError = "Complete editor modules are unavailable";
    app.dataset.completeEditor = "error";
    return null;
  }
  try {
    completeEditorRegistry = await globalThis.KatanaEditorContracts.loadEditorContractRegistry();
    completeEditorModel = new globalThis.KatanaCompleteEditor.CompleteEditorModel(completeEditorRegistry);
    completeEditorStatus = "complete";
    completeEditorError = "";
    app.dataset.completeEditor = "complete";
    app.dataset.completeEditorControls = String(completeEditorModel.summary.controls);
    return completeEditorModel;
  } catch (error) {
    completeEditorStatus = "error";
    completeEditorError = error instanceof Error ? error.message : String(error);
    app.dataset.completeEditor = "error";
    return null;
  }
}

function renderParameterCategories() {
  const completeFamilies = completeEditorFamilies();
  if (completeFamilies) {
    renderCompleteParameterCategories(completeFamilies);
    return;
  }
  parameterCategoriesElement.innerHTML = parameterCategories.map(category => {
    const count = stages
      .filter(stage => !category.stageIds || category.stageIds.includes(stage.id))
      .reduce((total, stage) => total + 1 + stageParameterScopes(stage).reduce((scopeTotal, scope) => scopeTotal + scope.params.length + 1, 0), 0);
    const selected = category.id === currentParameterCategory;
    return `<button type="button" data-category="${category.id}" class="${selected ? "is-selected" : ""}" aria-pressed="${selected}"><span>${category.label}</span><small>${count}</small></button>`;
  }).join("");
  parameterCategoriesElement.querySelectorAll("button[data-category]").forEach(button => {
    button.addEventListener("click", () => {
      currentParameterCategory = button.dataset.category;
      renderParameterCategories();
      renderParameterTable();
    });
  });
}

function renderParameterTable() {
  const query = parameterSearch.value.trim().toLowerCase();
  const completeFamilies = completeEditorFamilies(query);
  if (!completeFamilies && (workbenchState || ampLiveSnapshot)) {
    parameterTableBody.innerHTML = '<tr><td colspan="6">Verified controls unavailable. Reload the local editor.</td></tr>';
    return;
  }
  if (completeFamilies) {
    renderCompleteParameterTable(completeFamilies);
    return;
  }
  const category = parameterCategories.find(item => item.id === currentParameterCategory) || parameterCategories[0];
  const rows = [];
  parameterStageOrder
    .map(stageId => stages.find(stage => stage.id === stageId))
    .filter(Boolean)
    .filter(stage => !category.stageIds || category.stageIds.includes(stage.id))
    .forEach(stage => {
    const stageRows = [];
    const firstParameterId = stage.params[0]?.id || "";
    const draftSwitch = stage.id === "amp" ? (stage.switchValue ? "On" : "Off") : (stage.enabled ? "Active" : "Bypassed");
    const ampSwitch = stage.id === "amp" ? (stage.ampSwitchValue ? "On" : "Off") : (stage.ampEnabled ? "Active" : "Bypassed");
    const switchDifference = draftSwitch !== ampSwitch;
    const switchHaystack = `${stage.label} ${draftSwitch} ${ampSwitch} ${stage.id === "amp" ? "variation" : "active bypassed state"}`.toLowerCase();
    if (!query || switchHaystack.includes(query)) {
      stageRows.push(`
        <tr data-stage="${stage.id}" data-parameter="${firstParameterId}">
          <td><button class="parameter-path parameter-open" type="button"><strong>${stage.id === "amp" ? "Variation" : "Stage state"}</strong><span>${stage.label} / state</span></button></td>
          <td>${stage.id === "amp" ? "Katana Variation switch" : "Enabled or bypassed state; not an algorithm choice"}</td>
          <td>${stage.id === "amp" ? "Off / On" : "Bypassed / Active"}</td>
          <td>${draftSwitch}</td>
          <td>${ampSwitch}</td>
          <td><span class="state-chip ${switchDifference ? "different" : "same"}">${switchDifference ? "Different" : "Same"}</span></td>
        </tr>`);
    }
    stageParameterScopes(stage).forEach(scope => {
      const scopeRows = [];
      const firstScopeParameterId = scope.params[0]?.id || firstParameterId;
      const draftAlgorithm = parameterScopeAlgorithm(scope, "draft");
      const ampAlgorithm = parameterScopeAlgorithm(scope, "amp");
      const slotPath = scope.slotLabel ? `${stage.label} / ${scope.slotLabel}` : stage.label;
      const slotAttribute = scope.slotValue === null ? "" : ` data-slot="${scope.slotValue}"`;
      const identityDifference = scope.draftType !== scope.ampType || scope.draftTypeValue !== scope.ampTypeValue;
      const identityHaystack = `${slotPath} ${scope.draftType} ${scope.ampType} ${draftAlgorithm?.summary || ""} ${ampAlgorithm?.summary || ""} algorithm type identity`.toLowerCase();
      if (!query || identityHaystack.includes(query)) {
        scopeRows.push(`
          <tr data-stage="${stage.id}" data-parameter="${firstScopeParameterId}"${slotAttribute}>
            <td><button class="parameter-path parameter-open" type="button"><strong>${stage.id === "amp" ? "Amp type" : "Effect algorithm"}</strong><span>${slotPath} / identity</span></button></td>
            <td>${escapeHtml(draftAlgorithm?.summary || (stage.id === "amp" ? "Canonical Katana amplifier model" : "Canonical BOSS algorithm retained independently from bypass"))}</td>
            <td>${scope.algorithmOptions ? `${scope.algorithmOptions[0].value}—${scope.algorithmOptions.at(-1).value} · enumerated` : "Enumerated"}</td>
            <td>${escapeHtml(displayEffectName(scope.draftType))}</td>
            <td>${escapeHtml(displayEffectName(scope.ampType))}</td>
            <td><span class="state-chip ${identityDifference ? "different" : "same"}">${identityDifference ? "Different" : "Same"}</span></td>
          </tr>`);
      }
      scope.params.forEach(param => {
        const haystack = `${slotPath} ${scope.draftType} ${scope.ampType} ${param.label} ${param.meaning} ${param.stableId}`.toLowerCase();
        if (query && !haystack.includes(query)) return;
        const differs = !Object.is(param.draft, param.amp);
        scopeRows.push(`
          <tr data-stage="${stage.id}" data-parameter="${param.id}"${slotAttribute}>
            <td><button class="parameter-path parameter-open" type="button"><strong translate="no">${param.label}</strong><span>${slotPath} / ${param.stableId}</span></button></td>
            <td>${escapeHtml(param.meaning)}</td>
            <td>${param.kind === "boolean" ? "Off / On" : `${param.min}—${param.max}${param.unit ? ` ${param.unit}` : ""}`}</td>
            <td>${formatValue(param, param.draft)}</td>
            <td>${formatValue(param, param.amp)}</td>
            <td><span class="state-chip ${differs ? "different" : "same"}">${differs ? "Different" : "Same"}</span></td>
          </tr>`);
      });
      // A retained-slot scope (Green/Red/Yellow) gets its own labelled sub-group
      // header so the three parallel definitions read as distinct blocks.
      if (scopeRows.length && scope.slotLabel) {
        stageRows.push(`
          <tr class="param-subgroup-row"${slotAttribute}>
            <td colspan="6"><span class="param-slot-dot" data-slot="${retainedSlotDefinition(scope.slotValue)?.id || ""}"></span>${escapeHtml(scope.slotLabel)} slot · ${escapeHtml(displayEffectName(scope.draftType))}</td>
          </tr>`);
      }
      stageRows.push(...scopeRows);
    });
    // One group header per stage so parameters that belong to the same effect
    // read as a unit instead of one flat list.
    if (stageRows.length) {
      rows.push(`
        <tr class="param-group-row">
          <td colspan="6"><span class="param-group-label">${escapeHtml(stage.id === "amp" ? "Amplifier" : stage.label)}</span></td>
        </tr>`);
      rows.push(...stageRows);
    }
  });
  parameterTableBody.innerHTML = rows.join("") || `<tr><td colspan="6">No matching parameters.</td></tr>`;
  parameterTableBody.querySelectorAll("tr[data-stage]").forEach(row => {
    const open = () => {
      const stage = stages.find(item => item.id === row.dataset.stage);
      const slotValue = row.dataset.slot === undefined ? null : Number(row.dataset.slot);
      if (stage?.retainedSlots && slotValue !== null) {
        const visibleSlot = visibleRetainedSlotValue(stage);
        if (slotValue !== visibleSlot && draftEditingLocked()) {
          showToast(`Valitse Luonnos tai Vertaa to open ${stage.label} ${retainedSlotDefinition(slotValue).label}.`);
          return;
        }
        if (slotValue !== stage.draftSlotValue) {
          const before = stage.draftSlotValue;
          setDraftRetainedSlot(stage, slotValue);
          commitStageChange({ kind: "retainedSlot", stageId: stage.id, from: before, to: slotValue });
        }
      }
      selectedStageId = stage.id;
      if (stage.id !== "amp" && currentPage === "work") {
        lastChainStage = stage.id;
        setAppPage("chain");
      }
      showPreciseControls(true);
      selectedParameterId = row.dataset.parameter;
      setLens("tone");
      renderAll();
    };
    row.querySelector(".parameter-open").addEventListener("click", open);
  });
}

function setLens(lens) {
  currentLens = lens;
  if (lens !== "tone" && algorithmTrayOpen) {
    algorithmTrayOpen = false;
    toneView.classList.remove("is-choosing-algorithm");
    algorithmTray.hidden = true;
    algorithmToggle.setAttribute("aria-expanded", "false");
  }
  app.dataset.lens = lens;
  toneView.hidden = lens !== "tone";
  parametersView.hidden = lens !== "parameters";
  document.querySelectorAll("button[data-lens]").forEach(button => {
    const selected = button.dataset.lens === lens;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  if (lens === "parameters") {
    renderParameterCategories();
    renderParameterTable();
    parameterSearch.focus({ preventScroll: true });
  }
}

function setView(view) {
  if (view !== "draft" && !ampLiveSnapshot) return;
  if (view === "compare" && currentView !== "compare") compareReturnView = currentView;
  currentView = view;
  compareButton.setAttribute("aria-pressed", String(view === "compare"));
  if (view === "compare") compareButton.title = "Palaa editoriin";
  else compareButton.removeAttribute("title");
  if (view !== "amp" && workbenchState) updateDraftIdentity();
  if (view === "amp") algorithmTrayOpen = false;
  app.dataset.view = view;
  document.querySelectorAll("button[data-view]").forEach(button => {
    const selected = button.dataset.view === view;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  renderAll();
}

function setPreview(active) {
  if (active) document.getElementById("writeButton").disabled = true;
  app.dataset.preview = String(active);
  idleActions.hidden = active;
  previewActions.hidden = !active;
  document.querySelectorAll("button[data-bank], button[data-channel]").forEach(button => {
    button.disabled = !ampLiveSnapshot || active || transactionUncertain;
  });
  if (active) {
    transactionTitle.textContent = priorPreview
      ? "Aiempi esikuuntelu on kesken"
      : `Esikuuntelu · ${workbenchState?.document?.toneName || toneName.textContent}`;
    transactionCopy.textContent = `KATANA-100 · ${ampLocationText()} · palautuspiste valmiina`;
    previewSafety.textContent = currentChannel === "Panel" ? "Kanavamuisti ennallaan" : `${currentBank}:${currentChannel} ennallaan`;
  } else {
    renderStateSummary();
  }
}

function updateHistoryButtons() {
  undoButton.disabled = draftEditingLocked() || !workbenchState?.canUndo;
  redoButton.disabled = draftEditingLocked() || !workbenchState?.canRedo;
}

function queueHistoryOperation(operation) {
  serviceEditQueue = serviceEditQueue.then(async () => {
    if (!workbenchState || draftEditingLocked()) return;
    try {
      workbenchState = await servicePost(`/api/v1/workbench/${operation}`, {
        draftId: workbenchState.draftId,
        expectedVersion: workbenchState.version
      });
      bindWorkbenchDocument(workbenchState.document);
      await refreshResolvedChains({ render: false });
      updateDraftIdentity();
      if (previewTransaction) await syncDraftPreview();
      renderAll();
    } catch (error) {
      if (previewTransaction) await inspectTransactionAfterFailure();
      renderAll();
      showToast(`Could not verify ${operation}: ${error.message}`);
    }
  });
}

function showToast(message) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add("is-visible");
  toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2800);
}

function groupBy(items, keyFn) {
  return items.reduce((groups, item) => {
    const key = keyFn(item);
    (groups[key] ||= []).push(item);
    return groups;
  }, {});
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function colorWithAlpha(hex, alpha) {
  const value = hex.replace("#", "");
  const red = parseInt(value.slice(0, 2), 16);
  const green = parseInt(value.slice(2, 4), 16);
  const blue = parseInt(value.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

document.querySelectorAll("button[data-lens]").forEach(button => button.addEventListener("click", () => { setLens(button.dataset.lens); rememberNavigation(); }));
document.querySelectorAll("button[data-view]").forEach(button => button.addEventListener("click", () => setView(button.dataset.view)));
refreshAmpButton.addEventListener("click", () => refreshAmpLive({ connect: true }));
document.getElementById("ampDeckConnect").addEventListener("click", () => refreshAmpLive({ connect: true }));

historyToggle.addEventListener("click", () => {
  const opening = historyPanel.hidden;
  historyPanel.hidden = !opening;
  historyToggle.setAttribute("aria-expanded", String(opening));
});

algorithmToggle.addEventListener("click", () => {
  if (draftEditingLocked()) return;
  if (algorithmTrayOpen) return closeAlgorithmTray();
  pickerPosition = window.scrollY;
  algorithmTrayOpen = true;
  renderAllAndFocus("#algorithmToggle");
  revealPicker();
  rememberNavigation("picker");
});

ampCoreIdentity.addEventListener("click", () => {
  setLens("tone");
  selectedStageId = "amp";
  selectedParameterId = stages.find(stage => stage.id === "amp").params[0].id;
  algorithmTrayOpen = false;
  renderAllAndFocus("#stageSwitch");
});

document.addEventListener("keydown", event => {
  if (event.key !== "Escape" || !algorithmTrayOpen || document.querySelector("dialog[open]")) return;
  event.preventDefault();
  closeAlgorithmTray();
});

stageSwitch.addEventListener("change", () => {
  const stage = selectedStage();
  toggleStage(stage, stageSwitch.checked);
  renderAllAndFocus("#stageSwitch");
});

ampSlotInspect.addEventListener("click", () => setView("amp"));

compareButton.addEventListener("click", () => setView(currentView === "compare" ? compareReturnView : "compare"));
document.getElementById("previewButton").addEventListener("click", () => {
  if (!ampLiveSnapshot || previewTransaction || transactionUncertain) return;
  serviceEditQueue = serviceEditQueue.then(() => syncDraftPreview({ start: true })).catch(async error => {
    await inspectTransactionAfterFailure();
    setConnectionState("error", "Preview failed", error.message);
    setPreview(Boolean(previewTransaction));
    renderAll();
    showToast(error.message);
  });
});
// Both the editor and preset chooser finish exactly the verified Preview.
// A failed request never falls through to a tone switch.
async function finishAmpPreview(keep) {
  const id = previewTransaction?.transactionId;
  if (!ampLiveSnapshot || !id || transactionUncertain) return false;
  try {
    await serviceEditQueue;
    if (previewTransaction?.transactionId !== id || transactionUncertain) return false;
    if (keep) await workbenchApi.keepPreview(id);
    else await workbenchApi.restorePreview(id);
    previewTransaction = null;
    priorPreview = false;
    transactionUncertain = false;
    setPreview(false);
    await refreshAmpLive();
    if (!ampLiveSnapshot || transactionUncertain || previewTransaction) return false;
    showToast(keep ? "Preview kept as the current amp sound. Channel memory was not written."
      : "Edellinen soundi palautettu. Luonnos on edelleen muokattavissa.");
    return true;
  } catch (error) {
    await inspectTransactionAfterFailure();
    setConnectionState("error", keep ? "Keep uncertain · inspect" : "Restore uncertain · inspect", error.message);
    setPreview(Boolean(previewTransaction));
    showToast(error.message);
    return false;
  }
}
document.getElementById("usePreviewButton").addEventListener("click", () => finishAmpPreview(true));
document.getElementById("restorePreviewButton").addEventListener("click", () => finishAmpPreview(false));

undoButton.addEventListener("click", () => queueHistoryOperation("undo"));
redoButton.addEventListener("click", () => queueHistoryOperation("redo"));

parameterSearch.addEventListener("input", renderParameterTable);

let ampLocationText = () => currentChannel === "Panel" ? "Panel" : `${currentBank}:${currentChannel}`;
function syncLocationControls() {
  document.querySelectorAll("button[data-channel]").forEach(button => {
    const selected = button.dataset.channel === currentChannel;
    button.classList.toggle("is-active", selected && Boolean(ampLiveSnapshot));
    button.setAttribute("aria-pressed", String(selected && Boolean(ampLiveSnapshot)));
  });
  document.querySelectorAll("button[data-bank]").forEach(button => {
    const selected = Boolean(ampLiveSnapshot) && currentChannel !== "Panel" && button.dataset.bank === currentBank;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}

function updateAmpLocation() {
  syncLocationControls();
  document.getElementById("ampLocationLabel").textContent = ampLiveSnapshot ? ampLocationText() : "—";
  const writeButton = document.getElementById("writeButton");
  writeButton.textContent = currentChannel === "Panel"
    ? "Valitse tallennuskanava…"
    : !ampLiveSnapshot
      ? "Connect amp to write…"
      : !workbenchState
        ? "Luo ensin luonnos…"
        : `Kirjoita kanavalle ${currentBank}:${currentChannel}…`;
  writeButton.disabled = currentView === "amp" || !ampLiveSnapshot
    || !workbenchState
    || currentChannel === "Panel"
    || Boolean(previewTransaction)
    || transactionUncertain;
  document.querySelector("#writeDialog h2").textContent = currentChannel === "Panel" ? "Choose a channel destination" : `Korvataanko kanavan ${currentBank}:${currentChannel} soundi?`;
  document.querySelector(".destination-card strong:first-of-type").textContent = `${workbenchState?.document?.toneName || toneName.textContent} · Working Draft`;
  const destination = document.querySelector(".destination-card strong:last-child");
  destination.textContent = currentChannel === "Panel" ? "No persistent destination selected" : `KATANA-100 · Bank ${currentBank} · ${currentChannel}`;
  confirmWriteButton.textContent = currentChannel === "Panel" ? "Select destination first" : `Varmuuskopioi ja korvaa ${currentBank}:${currentChannel}`;
  updateWriteConfirmationState();
  if (app.dataset.preview === "true") setPreview(true);
}

document.querySelectorAll("button[data-bank]").forEach(button => button.addEventListener("click", async () => {
  const nextBank = button.dataset.bank;
  const nextChannel = currentChannel === "Panel" ? "CH1" : currentChannel;
  if (ampLiveSnapshot) {
    await selectAmpLocation(ampSelectionIndex(nextBank, nextChannel));
    return;
  }
}));

document.querySelectorAll("button[data-channel]").forEach(button => button.addEventListener("click", async () => {
  if (ampLiveSnapshot) await selectAmpLocation(ampSelectionIndex(currentBank, button.dataset.channel));
}));

const saveRevisionDialog = document.getElementById("saveRevisionDialog");
const writeDialog = document.getElementById("writeDialog");
const writeStatusElement = document.getElementById("writeStatus");
const writeConfirmation = document.getElementById("writeConfirmation");
const writeRecovery = document.getElementById("writeRecovery");
const writeRecoveryDetail = document.getElementById("writeRecoveryDetail");
const writeAcknowledgement = document.getElementById("writeAcknowledgement");
const acknowledgeWriteButton = document.getElementById("acknowledgeWrite");
const confirmWriteButton = document.getElementById("confirmWrite");

document.getElementById("saveRevisionButton").addEventListener("click", async () => {
  try {
    await serviceEditQueue;
    if (!workbenchState) await ensureServiceDraft();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    showToast(`Nothing to save yet: ${message}`);
    return;
  }
  const managed = workbenchState.persistence === "sqlite" && activeMasterTone;
  const revisionCode = `r${String(nextRevisionNumber).padStart(2, "0")}`;
  document.getElementById("saveRevisionEyebrow").textContent = managed
    ? `${activeMasterTone.name.toUpperCase()} · LUONNOS`
    : "UUSI SOUNDI · KIRJASTO";
  saveRevisionDialog.querySelector("h2").textContent = managed
    ? `Tallenna versio ${revisionCode}`
    : "Tallenna kirjastoon";
  document.getElementById("saveRevisionDescription").textContent = managed
    ? "Tähän versioon voi palata myöhemmin. Tallennus ei muuta vahvistimen kanavia."
    : "Soundi ja sen ensimmäinen versio tallennetaan tämän Macin kirjastoon.";
  document.getElementById("saveChangeCount").textContent = workbenchState.dirty
    ? `${workbenchState.changedParameters} ${workbenchState.changedParameters === 1 ? "muutos" : "muutosta"}`
    : "Koko soundi";
  document.getElementById("saveChangeSummary").textContent = managed
    ? "Koko luonnos säilytetään omana versionaan."
    : "Luonnoksesta tehdään ensimmäinen versio.";
  document.getElementById("saveNameLabel").textContent = managed ? "Version nimi" : "Soundin nimi";
  document.getElementById("revisionName").value = managed
    ? ""
    : workbenchState.document.toneName || "Untitled tone";
  document.getElementById("makeReference").closest("label").hidden = !managed;
  document.getElementById("confirmSaveRevision").textContent = managed
    ? `Tallenna ${revisionCode}`
    : "Luo soundi";
  saveRevisionDialog.returnValue = "";
  saveRevisionDialog.showModal();
});
document.getElementById("variantButton").addEventListener("click", () => {
  if (auditionState?.status === "active") saveSelectedAuditionVariant();
  else startWorkbenchAudition();
});

saveRevisionDialog.addEventListener("close", async () => {
  if (saveRevisionDialog.returnValue !== "save") return;
  changingTone = true;
  app.inert = true;
  const name = document.getElementById("revisionName").value.trim();
  const makeReference = document.getElementById("makeReference").checked;
  try {
    await serviceEditQueue;
    if (!workbenchApi || !workbenchState) throw new Error("Workbench service state is unavailable");
    if (workbenchState.persistence !== "sqlite" || !activeMasterTone) {
      const masterName = name || workbenchState.document.toneName || "Untitled tone";
      const opened = workbenchState.document.provenance?.kind === "studio-clean" && !previewTransaction
        ? await workbenchApi.importMasterTone({
            document: name ? newToneDocument(workbenchState.document, name) : workbenchState.document,
            masterName
          })
        : await workbenchApi.post("/api/v1/workbench/save-tone", {
            draftId: workbenchState.draftId, expectedVersion: workbenchState.version, masterName,
            ...(previewTransaction ? { transactionId: previewTransaction.transactionId } : {})
          });
      applyManagedWorkbench(opened);
      showToast(`”${opened.masterTone.name}” tallennettiin kirjastoon. Kanavamuisti säilyi ennallaan.`);
    } else {
      const saved = await workbenchApi.saveRevision({
        draftId: workbenchState.draftId,
        expectedVersion: workbenchState.version,
        name: name || undefined,
        makeReference
      });
      workbenchState = saved.workbench;
      const inspected = await workbenchApi.inspectMasterTone(activeMasterTone.toneId);
      activeMasterTone = inspected.masterTone;
      updateDraftIdentity();
      updateHistoryButtons();
      showToast(saved.requiresMetadataDecision
        ? "The sound already exists; metadata differs and remains in the Draft for review."
        : `Versio r${String(saved.revision.ordinal).padStart(2, "0")} tallennettu${makeReference ? " vertailuversioksi" : ""}.`);
    }
    await loadLibraryWorkspace();
    updateDraftIdentity();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    showToast(`Could not save the tone: ${message}`);
  } finally {
    document.getElementById("makeReference").checked = false;
    changingTone = false;
    app.inert = false;
  }
});

function setWriteFeedback(message, state = "") {
  writeStatusElement.textContent = message;
  writeStatusElement.classList.toggle("is-error", state === "error");
  writeStatusElement.classList.toggle("is-verified", state === "verified");
}

function currentWriteTarget() {
  if (!globalThis.KatanaWorkbench) return null;
  const index = ampSelectionIndex(currentBank, currentChannel);
  if (!Number.isInteger(index) || index < 1 || index > 8) return null;
  return {
    index,
    label: globalThis.KatanaWorkbench.patchDestination(index).label,
    confirmation: globalThis.KatanaWorkbench.channelWriteConfirmation(index)
  };
}

function updateWriteConfirmationState() {
  const target = currentWriteTarget();
  const exact = target && writeConfirmation.value === target.confirmation;
  confirmWriteButton.disabled = !exact
    || !ampLiveSnapshot
    || !workbenchState
    || Boolean(previewTransaction)
    || Boolean(channelWriteStatus?.writesLocked)
    || transactionUncertain;
  const acknowledgement = channelWriteStatus?.writesLocked
    ? globalThis.KatanaWorkbench.acknowledgementConfirmation(channelWriteStatus.status)
    : null;
  acknowledgeWriteButton.disabled = !acknowledgement
    || writeAcknowledgement.value !== acknowledgement;
}

async function refreshChannelWriteStatus() {
  if (!workbenchApi) throw new Error("Workbench service client is unavailable");
  channelWriteStatus = await workbenchApi.channelWriteStatus();
  const locked = Boolean(channelWriteStatus.writesLocked);
  writeRecovery.hidden = !locked;
  if (locked) {
    const acknowledgement = globalThis.KatanaWorkbench.acknowledgementConfirmation(channelWriteStatus.status);
    writeRecoveryDetail.textContent = `${channelWriteStatus.status.toUpperCase()} · inspect backup ${channelWriteStatus.backupPath || "path unavailable"} before unlocking later writes.`;
    writeAcknowledgement.value = "";
    writeAcknowledgement.placeholder = acknowledgement;
    setWriteFeedback("Persistent writes are locked until the previous outcome is reviewed.", "error");
  } else if (channelWriteStatus.status === "verified") {
    setWriteFeedback("Previous persistent write was backed up and completely verified.", "verified");
  } else {
    setWriteFeedback("Ready to create a local backup, write once, and verify complete readback.");
  }
  updateWriteConfirmationState();
  return channelWriteStatus;
}

document.getElementById("writeButton").addEventListener("click", async () => {
  updateAmpLocation();
  const target = currentWriteTarget();
  if (!ampLiveSnapshot || !workbenchState || !target) {
    showToast("Connect the amp, create or open a Draft, and choose A:CH1–B:CH4 before writing.");
    return;
  }
  writeConfirmation.value = "";
  writeConfirmation.placeholder = target.confirmation;
  document.getElementById("writeConfirmationHint").textContent = target.confirmation;
  writeDialog.showModal();
  setWriteFeedback("Checking persistent-write status…");
  try {
    await refreshChannelWriteStatus();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    channelWriteStatus = { writesLocked: true, status: "unknown" };
    setWriteFeedback(`Could not verify write safety: ${message}`, "error");
    updateWriteConfirmationState();
  }
});

writeConfirmation.addEventListener("input", updateWriteConfirmationState);
writeAcknowledgement.addEventListener("input", updateWriteConfirmationState);

// A backdrop click or Escape may cancel a confirmation, never a write in progress.
const writeForm = document.getElementById("writeForm");
writeDialog.addEventListener("cancel", event => {
  if (writeForm.inert) event.preventDefault();
});

confirmWriteButton.addEventListener("click", async () => {
  const target = currentWriteTarget();
  if (!target || !workbenchState || !workbenchApi) return;
  confirmWriteButton.disabled = true;
  writeForm.inert = true;
  setWriteFeedback(`Backing up ${target.label}, writing once, and verifying complete readback…`);
  try {
    await serviceEditQueue;
    const result = await workbenchApi.writeChannel({
      draftId: workbenchState.draftId,
      expectedVersion: workbenchState.version,
      targetIndex: target.index,
      confirmation: writeConfirmation.value
    });
    channelWriteStatus = await workbenchApi.channelWriteStatus();
    setWriteFeedback(`${result.destinationLabel} verified · backup ${result.backupStatus} · complete readback confirmed.`, "verified");
    showToast(`Wrote ${result.destinationLabel} after verified local backup and complete readback.`);
    writeDialog.close("verified");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    try {
      await refreshChannelWriteStatus();
    } catch (_statusError) {
      channelWriteStatus = { writesLocked: true, status: "unknown" };
    }
    // A previous backup status must never replace this attempt's error.
    setWriteFeedback(`Write refused or uncertain: ${message}`, "error");
  } finally {
    writeForm.inert = false;
    updateWriteConfirmationState();
  }
});

acknowledgeWriteButton.addEventListener("click", async () => {
  if (!channelWriteStatus?.writesLocked || !workbenchApi) return;
  acknowledgeWriteButton.disabled = true;
  writeForm.inert = true;
  try {
    channelWriteStatus = await workbenchApi.acknowledgeChannelWrite({
      backupPath: channelWriteStatus.backupPath,
      status: channelWriteStatus.status,
      confirmation: writeAcknowledgement.value
    });
    await refreshChannelWriteStatus();
    showToast("Reviewed outcome acknowledged. The original result remains recorded; later writes are unlocked.");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    setWriteFeedback(`Could not acknowledge the reviewed outcome: ${message}`, "error");
  } finally {
    writeForm.inert = false;
    updateWriteConfirmationState();
  }
});

masterToneList.addEventListener("click", async event => {
  const button = event.target.closest("button[data-master-tone-id]");
  if (!button || !workbenchApi) return;
  button.disabled = true;
  libraryStatus.textContent = "Loading Master Tone details…";
  try {
    await inspectLibraryTone(button.dataset.masterToneId);
    libraryStatus.textContent = `${masterToneIndex.length} ${masterToneIndex.length === 1 ? "soundi" : "soundia"} tällä Macilla`;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    libraryStatus.textContent = `Could not inspect the tone: ${message}`;
    libraryStatus.classList.add("is-error");
    button.disabled = false;
  }
});

libraryDetail.addEventListener("click", async event => {
  if ((priorPreview || transactionUncertain) && !event.target.closest("[data-library-export]")) {
    setAppPage("work");
    showToast("Refresh amp and resolve the previous Preview first.");
    return;
  }
  if (event.target.closest("[data-library-open-audition]")) {
    setAppPage("work");
    if (historyPanel.hidden) historyToggle.click();
    return;
  }
  const open = event.target.closest("[data-library-open]");
  if (open) {
    if (activeMasterTone?.toneId === open.dataset.libraryOpen) {
      setAppPage("work");
      return;
    }
    try {
      await openStudioTone(open.dataset.libraryOpen);
    } catch (error) {
      libraryStatus.textContent = `Could not open the tone: ${error instanceof Error ? error.message : String(error)}`;
      libraryStatus.classList.add("is-error");
    }
    return;
  }
  if (event.target.closest("[data-library-save-revision]")) {
    setAppPage("work");
    document.getElementById("saveRevisionButton").click();
    return;
  }
  if (event.target.closest("[data-library-preview]")) {
    setAppPage("work");
    document.getElementById("previewButton").click();
    return;
  }
  const exportButton = event.target.closest("[data-library-export]");
  if (exportButton) {
    try {
      await exportActiveDraft(exportButton.dataset.libraryExport);
    } catch (error) {
      libraryStatus.textContent = `Could not export the Draft: ${error instanceof Error ? error.message : String(error)}`;
      libraryStatus.classList.add("is-error");
    }
    return;
  }
  if (event.target.closest("[data-library-start-audition]")) {
    await startWorkbenchAudition();
  }
});

librarySearch.addEventListener("input", renderMasterToneList);
libraryRefreshButton.addEventListener("click", loadLibraryWorkspace);

document.querySelectorAll("[data-toast]").forEach(button => button.addEventListener("click", () => showToast(button.dataset.toast)));
document.querySelectorAll(".rail-button[data-page]").forEach(button => {
  button.addEventListener("click", () => setAppPage(button.dataset.page));
});

// Display preferences (interface size + density). Persisted to localStorage as
// view state only — never part of a tone, revision, or amp write.
const PREFS_STORAGE_KEY = "workbench.displayPrefs";
const PREFS_DEFAULTS = { uiScale: 1, density: 1 };
const settingsDialog = document.getElementById("settingsDialog");
const uiScaleControl = document.getElementById("uiScaleControl");
const densityControl = document.getElementById("densityControl");

function readDisplayPrefs() {
  try {
    const stored = JSON.parse(localStorage.getItem(PREFS_STORAGE_KEY) || "{}");
    const uiScale = Number(stored.uiScale);
    const density = Number(stored.density);
    return {
      uiScale: Number.isFinite(uiScale) ? uiScale : PREFS_DEFAULTS.uiScale,
      density: Number.isFinite(density) ? density : PREFS_DEFAULTS.density
    };
  } catch (error) {
    return { ...PREFS_DEFAULTS };
  }
}

function applyDisplayPrefs(prefs) {
  document.documentElement.style.setProperty("--ui-scale", String(prefs.uiScale));
  document.documentElement.style.setProperty("--density", String(prefs.density));
  syncPrefControl(uiScaleControl, "uiScale", prefs.uiScale);
  syncPrefControl(densityControl, "density", prefs.density);
  layoutChain(true);
}

function syncPrefControl(control, attribute, value) {
  if (!control) return;
  control.querySelectorAll(`button[data-${attribute === "uiScale" ? "ui-scale" : "density"}]`).forEach(button => {
    const buttonValue = Number(button.dataset[attribute]);
    const selected = Math.abs(buttonValue - value) < 0.001;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}

function saveDisplayPrefs(prefs) {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch (error) {
    /* localStorage may be unavailable; the applied prefs still hold for the session. */
  }
}

let displayPrefs = readDisplayPrefs();
applyDisplayPrefs(displayPrefs);

if (uiScaleControl) {
  uiScaleControl.addEventListener("click", event => {
    const button = event.target.closest("button[data-ui-scale]");
    if (!button) return;
    displayPrefs = { ...displayPrefs, uiScale: Number(button.dataset.uiScale) };
    applyDisplayPrefs(displayPrefs);
    saveDisplayPrefs(displayPrefs);
  });
}
if (densityControl) {
  densityControl.addEventListener("click", event => {
    const button = event.target.closest("button[data-density]");
    if (!button) return;
    displayPrefs = { ...displayPrefs, density: Number(button.dataset.density) };
    applyDisplayPrefs(displayPrefs);
    saveDisplayPrefs(displayPrefs);
  });
}
chain.addEventListener("dragover", event => {
  const target = event.target.closest(".stage-node");
  if (!target) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
  chain.querySelectorAll(".is-drop-target").forEach(node => {
    if (node !== target) node.classList.remove("is-drop-target");
  });
  target.classList.add("is-drop-target");
});
chain.addEventListener("dragleave", event => {
  const target = event.target.closest(".stage-node");
  if (target && !chain.contains(event.relatedTarget)) target.classList.remove("is-drop-target");
});
chain.addEventListener("drop", event => {
  const target = event.target.closest(".stage-node");
  chain.querySelectorAll(".is-drop-target").forEach(node => node.classList.remove("is-drop-target"));
  if (!target) return;
  event.preventDefault();
  const stageId = event.dataTransfer.getData("text/plain");
  if (stageId) applyChainDrag(stageId, target.dataset.stage);
});
document.getElementById("settingsButton").addEventListener("click", () => settingsDialog.showModal());
document.getElementById("settingsReset").addEventListener("click", () => {
  displayPrefs = { ...PREFS_DEFAULTS };
  applyDisplayPrefs(displayPrefs);
  saveDisplayPrefs(displayPrefs);
});
// This local editor shares the exact catalog and save/reset handlers with
// the full browser. It never navigates away from the selected stage.
const appearance = panel("appearanceDialog");
let localEditor = null;
function openAppearance() {
  const identity = viewInEffectsButton.dataset.effectIdentity;
  if (!identity || viewInEffectsButton.hidden || !effectCatalogDocument || appearance.open) return;
  const root = document.createElement("div");
  panel("appearanceBody").replaceChildren(root);
  const editor = new window.KatanaEffectsPage(root, {
    editorOnly: true,
    onToast: showToast,
    onCatalogChange: catalog => {
      applyEffectCatalog(catalog);
      renderAll();
      if (localEditor === editor) closeAppearance();
    }
  });
  localEditor = editor;
  editor.setCatalog(effectCatalogDocument,identity);
  appearance.showModal();
  root.querySelector("#effectCustomName")?.focus({preventScroll:true});
  appearance.scrollTop = 0;
  rememberNavigation("appearance");
}

function dismissAppearance() {
  if (!appearance.open) return;
  appearance.close();
  panel("appearanceBody").replaceChildren();
  localEditor = null;
  viewInEffectsButton.focus({preventScroll:true});
}
function closeAppearance() {
  dismissAppearance();
  leaveOverlay("appearance");
}
viewInEffectsButton.addEventListener("click",openAppearance);
panel("closeAppearance").onclick = closeAppearance;
appearance.addEventListener("cancel",event => {event.preventDefault();if (!localEditor?.busy) closeAppearance();});
appearance.addEventListener("click",event => {
  if (event.target.closest('[data-effects-action="cancel"]')) closeAppearance();
});
document.getElementById("revisionTimeline").addEventListener("click", event => {
  if (event.target.closest("[data-audition-start]")) {
    startWorkbenchAudition();
    return;
  }
  const auditionChoice = event.target.closest("[data-audition-select]");
  if (auditionChoice) {
    selectWorkbenchAudition(auditionChoice.dataset.auditionSelect);
    return;
  }
  if (event.target.closest("[data-audition-replace]")) {
    replaceOtherAudition();
    return;
  }
  if (event.target.closest("[data-audition-save-variant]")) {
    saveSelectedAuditionVariant();
    return;
  }
  const auditionFinish = event.target.closest("[data-audition-finish]");
  if (auditionFinish) {
    finishWorkbenchAudition(auditionFinish.dataset.auditionFinish);
    return;
  }
  const button = event.target.closest("button[data-revision]");
  if (!button) return;
  if (button.dataset.revision === "draft") {
    historyToggle.click();
    historyToggle.focus();
    return;
  }
  const revision = activeMasterTone?.revisions?.find(item => item.revisionId === button.dataset.revision);
  if (!revision) return;
  const dialog = document.getElementById("revisionCopy");
  const confirm = document.getElementById("makeCopy");
  const error = document.getElementById("copyError");
  const toneId = activeMasterTone.toneId;
  document.getElementById("copyHeading").textContent = activeMasterTone.name + " · r" + String(revision.ordinal).padStart(2, "0");
  document.getElementById("copyInfo").textContent = revisionDisplayName(revision) + " · " + new Date(revision.createdAtUtc).toLocaleString(RS.lang);
  error.textContent = switchBlocker();
  confirm.disabled = Boolean(error.textContent);
  dialog.oncancel = event => { if (changingTone) event.preventDefault(); };
  confirm.onclick = async () => {
    if (changingTone) return;
    dialog.querySelector("form").inert = true;
    try {
      await openStudioTone(null, null, null, {toneId, revisionId: revision.revisionId, locale: RS.lang});
      dialog.close();
      historyToggle.focus();
    } catch (reason) {
      error.textContent = reason.message;
    } finally {
      dialog.querySelector("form").inert = false;
    }
  };
  dialog.showModal();
});

updateAmpLocation();
setAppPage("work");
renderAll();
Promise.all([
  loadCompleteEditorModel(),
  loadBoosterEditorContract(),
  loadModFxEditorContract(),
  loadPatchEqEditorContracts(),
  loadGenericRetainedContracts(),
  loadEffectPresentationCatalog().catch(() => {
    app.dataset.effectsCatalog = "error";
    return null;
  })
]).then(async () => {
  if (selectedStageId === "booster" && !selectedStage().params.some(param => param.id === selectedParameterId)) {
    selectedParameterId = selectedStage().params[0]?.id || "";
  }
  if (effectCatalogDocument) {
    applyEffectCatalog(effectCatalogDocument);
    app.dataset.effectsCatalog = "complete";
  }
  renderAll();
  await startStudio();
}).catch(startupFailure);

function startupFailure(error) {
  panel("startupText").textContent = "Vahvistinta ei voitu avata. " + error.message;
  panel("retryStartup").hidden = false;
  panel("retryStartup").onclick = () => location.reload();
}

// The Studio shell offers a preset. Only a confirmation here may switch a
// Draft. Device actions have no entry point through this message channel.
const albumLiveset = "/album/Mill - Katana Gen 3.tsl";
const presetDialog = document.getElementById("presetDialog");
const presetChoice = document.getElementById("presetChoice");
const importStatus = document.getElementById("importStatus");
const presetConfirm = document.getElementById("presetConfirm");
const presetCancel = document.getElementById("presetCancel");
const presetFile = document.getElementById("presetFile");
let presetOffer = null;
let offerGeneration = 0;
let changingTone = false;

function notifyStudio(message) {
  if (window.parent !== window) window.parent.postMessage(message, location.origin);
}

function switchBlocker() {
  if (priorPreview || transactionUncertain) return "Päivitä vahvistimen tila ja päätä aiempi esikuuntelu ennen soundin vaihtoa.";
  if (previewTransaction) return "Säilytä esikuuntelun soundi tai palauta aiempi soundi ennen vaihtoa.";
  if (auditionState?.status === "active") return "Päätä A/B-vertailu ennen soundin vaihtoa.";
  if (workbenchState?.dirty && workbenchState.persistence !== "sqlite") {
    return "Tallenna nykyinen luonnos kirjastoon ennen soundin vaihtoa.";
  }
  return "";
}

async function guardDraftSwitch() {
  await serviceEditQueue;
  const blocker = switchBlocker();
  if (blocker) throw new Error(blocker);
  // A second tab may have changed the service Draft since this view opened.
  const current = await workbenchApi.libraryWorkspace();
  const active = current.active?.workbench;
  if (current.device?.transactionState && !["idle", "applied", "recovered"].includes(current.device.transactionState)) {
    throw new Error("Päivitä vahvistimen tila ja päätä aiempi esikuuntelu.");
  }
  if (current.actions?.createMasterTone && workbenchState?.persistence !== "memory-only") {
    throw new Error("Avoinna on tallentamaton luonnos. Päivitä näkymä ja tallenna luonnos ennen vaihtoa.");
  }
  if (current.actions?.createMasterTone && workbenchState?.persistence === "memory-only") {
    const actual = await workbenchApi.workbench();
    if (actual.draftId !== workbenchState.draftId || actual.version !== workbenchState.version || actual.dirty)
      throw Error("Luonnos on muuttunut. Tallenna se ennen soundin vaihtoa.");
  }
  if (active && (active.draftId !== workbenchState?.draftId || active.version !== workbenchState.version)) {
    throw new Error("Luonnos on muuttunut. Päivitä kirjasto ennen soundin vaihtoa.");
  }
}

const presetVersion = panel("presetVersion");
const presetDiscard = panel("presetDiscard");
let presetBusy = false;
let presetLibrary = [];
let presetFileImport = false;
let heardPatch = null;

function temporaryEdits() {
  return workbenchState?.persistence === "memory-only" && workbenchState.dirty;
}

function selectedPatchKey() {
  return presetVersion.value || presetChoice.value;
}

function displayImportChoice() {
  const local = presetVersion.value;
  const sound = albumSounds.find(item => item.name === presetChoice.selectedOptions[0]?.dataset.album);
  const preview = Boolean(previewTransaction);
  const live = Boolean(ampLiveSnapshot);
  const review = Boolean(priorPreview || transactionUncertain);
  const discard = temporaryEdits();
  const onAmp = live || transportConnected;
  const heard = heardPatch === selectedPatchKey();
  const canRead = !live && (transportConnected || review);
  const blocker = transactionUncertain || (priorPreview && !live)
    ? "Read the amp to review the previous preview."
    : auditionState?.status === "active" ? "Päätä A/B-vertailu ennen soundin vaihtoa."
    : discard && local && !onAmp ? "Tallenna nykyinen luonnos kirjastoon ennen soundin vaihtoa."
    : "";
  panel("presetDetails").textContent = sound && !local
    ? [sound.setup, sound.tracks && albumTrackLabel(sound)].filter(Boolean).join(" · ") : "";
  panel("presetLive").hidden = !preview || !live;
  panel("presetPlaying").textContent = ampLiveSnapshot?.tone.toneName || "";
  panel("presetDiscardRow").hidden = !discard || Boolean(local && !onAmp);
  panel("presetDiscardName").textContent = workbenchState?.document.toneName || "";
  panel("presetDescription").textContent = local && !onAmp
    ? "Avaat oman luonnoksesi muokkauksineen. Vahvistimen soundi säilyy ennallaan."
    : preview ? "Try another sound and keep the same restore point. Your library and channel memory stay unchanged."
    : "Try it without adding it to your library. Save it from the editor if you like it.";
  const disabled = presetBusy || !presetOffer || !workbenchState || Boolean(blocker) || review ||
    (discard && !presetDiscard.checked);
  panel("presetOffline").hidden = !onAmp || review || preview || heard || Boolean(local && discard);
  panel("presetOffline").textContent = local ? "Avaa oma luonnos" : "Open in editor";
  panel("presetOffline").disabled = disabled;
  panel("presetRead").hidden = !review || (live && !transactionUncertain);
  panel("presetSave").hidden = !presetFileImport || preview || discard || live || canRead;
  panel("presetSave").disabled = disabled;
  presetCancel.textContent = preview || heardPatch !== null ? "Done" : "Peruuta";
  presetConfirm.disabled = disabled || heard || (preview && !live);
  presetConfirm.textContent = local && !onAmp ? "Avaa oma luonnos" : heard ? "Now playing" : preview ? "Switch preview"
    : onAmp ? "Try on amp" : "Try in editor";
  presetChoice.disabled = presetVersion.disabled = !presetOffer || presetBusy;
  presetDiscard.disabled = presetCancel.disabled = panel("presetRead").disabled = presetBusy;
  panel("presetKeep").disabled = panel("presetRestore").disabled = presetBusy || transactionUncertain;
  importStatus.textContent = blocker || (heard && !preview ? "This tone is already on the amp." : "");
}

function choosePresetVersion() {
  // Drafts belong to the library. One liveset row per original patch, even
  // if the user has saved several versions of it under the same name.
  const name = presetChoice.selectedOptions[0]?.dataset.album;
  const matches = name ? presetLibrary.filter(item => item.name === name) : [];
  presetVersion.replaceChildren(new Option(RS.t("Original tone"), ""));
  matches.forEach((tone,index) => {
    const date = new Date(tone.updatedAtUtc).toLocaleString(RS.lang,{dateStyle:"short", timeStyle:"short"});
    const number = matches.length > 1 ? " "+(index+1) : "";
    presetVersion.add(new Option(RS.t("Saved version")+number+" · "+date, tone.toneId));
  });
  panel("presetVersions").hidden = !matches.length;
  presetDiscard.checked = false;
  displayImportChoice();
}

async function offerPreset(file, requestedName) {
  if (changingTone || presetBusy || presetDialog.open || document.querySelector("dialog[open]")) {
    showToast("Viimeistele edellinen toiminto ennen soundin avaamista.");
    return;
  }
  const generation = ++offerGeneration;
  presetOffer = null;
  presetFileImport = Boolean(file);
  presetChoice.replaceChildren();
  presetVersion.replaceChildren();
  presetDiscard.checked = false;
  heardPatch = null;
  presetChoice.disabled = presetConfirm.disabled = true;
  presetCancel.disabled = false;
  for (const id of ["presetLive","presetVersions","presetDiscardRow","presetOffline","presetSave","presetRead"]) {
    panel(id).hidden = true;
  }
  presetConfirm.textContent = "Try in editor";
  if (!file) panel("presetCover").src = "/album/cover.jpg";
  panel("presetCover").hidden = Boolean(file);
  document.getElementById("presetSource").textContent = file ? "Tuo tiedostosta" : "Katana Gen 3";
  document.getElementById("presetDetails").textContent = "";
  document.getElementById("presetDescription").textContent = "";
  document.getElementById("presetHeading").textContent = file?.name || "The Mill Downstream";
  importStatus.textContent = "Luetaan soundeja…";
  if (!presetDialog.open) presetDialog.showModal();
  try {
    let source = file;
    if (!source) {
      // Ignore arbitrary message URLs. This is the only supported album file.
      source = await fetch(albumLiveset, { cache: "no-store", mode: "same-origin", redirect: "error" });
      if (!source.ok) throw new Error("Levyn sounditiedosto ei avaudu. Tuo .tsl-tiedosto omalta koneelta.");
    }
    if (source.size > 5 * 1024 * 1024) throw new Error("Valitse alle 5 Mt:n tiedosto.");
    const sourceDocument = JSON.parse((await source.text()).replace(/^\uFEFF/, ""));
    const { names, selected } = KatanaWorkbench.interchangeChoices(sourceDocument, requestedName);
    await serviceEditQueue;
    const library = await workbenchApi.listMasterTones();
    if (generation !== offerGeneration || !presetDialog.open) return;
    presetLibrary = library.tones;
    names.forEach((name, index) => {
      const option = new Option(name, String(index));
      if (!file) option.dataset.album = name;
      presetChoice.add(option);
    });
    presetChoice.selectedIndex = selected;
    presetOffer = sourceDocument;
    choosePresetVersion();
    presetChoice.focus();
  } catch (error) {
    if (generation !== offerGeneration) return;
    importStatus.textContent = error instanceof RangeError
      ? "Pyydettyä soundia ei löytynyt yksiselitteisesti. Valitse se levyn soundilistasta."
      : error instanceof SyntaxError || error instanceof TypeError
        ? "Valitse Katana Gen 3 -tiedosto (.tsl tai .tone.json)." : error.message;
  }
}

async function openStudioTone(toneId, source, patchIndex, revision = null, masterName = "") {
  if (changingTone) return;
  changingTone = true;
  app.inert = true;
  try {
    await guardDraftSwitch();
    if (!toneId || activeMasterTone?.toneId !== toneId) {
      const opened = masterName
        ? await workbenchApi.importMasterTone({document:source,masterName})
        : revision ? await workbenchApi.post("/api/v1/master-tones/copy-revision", revision)
        : toneId ? await workbenchApi.openMasterTone(toneId)
        : await workbenchApi.importInterchange({ document: source, patchIndex });
      applyManagedWorkbench(opened);
    }
    await loadLibraryWorkspace();
    setAppPage("work");
    setView("draft");
    setLens("tone");
    historyPanel.hidden = true;
    historyToggle.setAttribute("aria-expanded", "false");
    showToast(`Soundi ”${toneName.textContent}” avattiin luonnoksena.`);
  } finally {
    app.inert = false;
    changingTone = false;
  }
}

async function tryPreset(onAmp) {
  await serviceEditQueue;
  if (!workbenchState || transactionUncertain || priorPreview || (previewTransaction && !onAmp))
    throw new Error(RS.t("Check the amp before the next preview."));
  const request = {
    document: presetOffer, patchIndex: Number(presetChoice.value),
    draftId: workbenchState.draftId, expectedVersion: workbenchState.version
  };
  if (presetVersion.value) {
    // Listen to a copy. The managed draft and its revision chain stay untouched.
    const {masterTone} = await workbenchApi.inspectMasterTone(presetVersion.value);
    request.document = masterTone.draft.document;
    request.patchIndex = 0;
  }
  if (previewTransaction) request.transactionId = previewTransaction.transactionId;
  if (temporaryEdits() && presetDiscard.checked) request.discardEdits = true;
  const trial = await workbenchApi.post("/api/v1/interchange/try", request);
  activeMasterTone = null;
  workbenchState = trial.workbench;
  auditionState = {status:"idle"};
  bindWorkbenchDocument(workbenchState.document);
  resolvedDraftChain = null;
  historyPanel.hidden = true;
  historyToggle.setAttribute("aria-expanded","false");
  setAppPage("work");
  setView("draft");
  setLens("tone");
  await refreshResolvedChains({render:false});
  if (trial.preview) {
    // Switching reuses the original transaction and its restore point.
    await acceptPreviewResult(trial.preview, draftPreviewTarget());
  } else if (onAmp) {
    try {
      await syncDraftPreview({start:true});
    } catch (error) {
      await inspectTransactionAfterFailure();
      setPreview(Boolean(previewTransaction));
      renderAll();
      throw new Error(RS.t("Opened in the editor, but the preview did not start.")+" "+error.message);
    }
  }
  renderAll();
}

async function presetAction(action) {
  if (!presetOffer || presetBusy || changingTone) return;
  presetBusy = true;
  displayImportChoice();
  let problem = "";
  try {
    if (action === "read") {
      await refreshAmpLive({connect:!transportConnected});
      if (!ampLiveSnapshot) problem = RS.t("Check the amp before the next preview.");
    } else if (action === "keep" || action === "restore") {
      if (!await finishAmpPreview(action === "keep")) problem = RS.t("Check the amp before the next preview.");
      else heardPatch = null;
    } else {
      if (action === "save" || (presetVersion.value && (action === "offline" || !transportConnected))) {
        await openStudioTone(presetVersion.value, presetOffer, Number(presetChoice.value));
      } else if (action === "try" && (ampLiveSnapshot || transportConnected)) {
        // A connected service may have no live snapshot after reloading the page.
        // Only the explicit amp action reads it. Never fall back to an offline trial.
        if (!ampLiveSnapshot) await refreshAmpLive();
        if (!ampLiveSnapshot || priorPreview || transactionUncertain)
          throw new Error(RS.t("Check the amp before the next preview."));
        await tryPreset(true);
        heardPatch = selectedPatchKey();
        presetDiscard.checked = false;
        return; // Stay in the chooser so the next patch can be heard immediately.
      } else {
        await tryPreset(false);
      }
      presetDialog.close();
      historyToggle.focus();
    }
  } catch (error) {
    if (previewTransaction) {
      const previousId = previewTransaction.transactionId;
      await inspectTransactionAfterFailure();
      if (previewTransaction?.transactionId !== previousId) {
        priorPreview = Boolean(previewTransaction);
        transactionUncertain = true;
      }
      setPreview(Boolean(previewTransaction));
    }
    heardPatch = null;
    problem = error.message;
  } finally {
    presetBusy = false;
    if (presetDialog.open) {
      displayImportChoice();
      if (problem) importStatus.textContent = problem;
      else presetChoice.focus();
    }
  }
}

presetChoice.addEventListener("change", choosePresetVersion);
presetVersion.addEventListener("change", () => {presetDiscard.checked=false; displayImportChoice();});
presetDiscard.addEventListener("change", displayImportChoice);
presetDialog.addEventListener("cancel", event => { if (changingTone || presetBusy) event.preventDefault(); });
presetDialog.addEventListener("close", () => { ++offerGeneration; presetOffer = null; });
presetCancel.addEventListener("click", () => presetDialog.close());
for (const action of ["Keep","Restore","Offline","Save","Read"]) {
  panel("preset"+action).addEventListener("click", () => presetAction(action.toLowerCase()));
}
panel("presetForm").addEventListener("submit", event => {
  event.preventDefault();
  if (!presetConfirm.disabled) presetAction("try");
});

const albumSounds = [];

function albumTrackLabel(sound) {
  if (!sound.tracks) return "Ulkoinen fuzz";
  return (sound.tracks.includes(",") ? "Raidat " : "Raita ") + sound.tracks;
}

function toneDate(tone) {
  const date = new Date(tone.updatedAtUtc);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(RS.lang);
}

function renderStartPanel() {
  const recent = document.getElementById("recentTones");
  const presets = document.getElementById("millPresets");
  const available = Boolean(libraryWorkspaceState);
  const local = [...masterToneIndex].sort((a, b) => Date.parse(b.updatedAtUtc) - Date.parse(a.updatedAtUtc));
  document.getElementById("startStatus").textContent = available
    ? "Voit muokata soundeja ja viedä ne Tone Studioon ilman vahvistinta."
    : "Paikallinen kirjasto ei vastaa. Avaa kirjasto ja päivitä näkymä.";
  document.getElementById("recentHeading").textContent = local.length ? "Viimeksi muokatut" : "Oma kirjasto";
  const arrow = '<svg class="opening-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
  if (!panel("millLibraryTab").hidden && !presets.childElementCount) {
    for (const [index, sound] of albumSounds.entries()) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.preset = sound.name;
      button.setAttribute("aria-haspopup", "dialog");
      button.innerHTML = `<span class="opening-index" aria-hidden="true">${String(index + 1).padStart(2, "0")}</span>
        <strong>${sound.name}</strong><span class="preset-setup">${sound.setup}</span>
        <span class="preset-tracks">${albumTrackLabel(sound)}</span>${arrow}`;
      button.addEventListener("click", () => offerPreset(null, sound.name));
      presets.append(button);
    }
  }
  recent.replaceChildren();
  if (available && !local.length) {
    const empty = document.createElement("p");
    empty.textContent = "Tallenna luonnos vahvistinnäkymästä tai tuo .tsl- tai .tone.json-tiedosto.";
    recent.append(empty);
  }
  for (const tone of local.slice(0, 6)) {
    const button = document.createElement("button");
    button.type = "button";
    button.innerHTML = `<strong translate="no">${escapeHtml(tone.name)}</strong>
      <span>${tone.revisionCount} ${tone.revisionCount === 1 ? "versio" : "versiota"} · ${toneDate(tone)}</span>${arrow}`;
    button.addEventListener("click", () => openStudioTone(tone.toneId).catch(error => showToast(error.message)));
    recent.append(button);
  }
}

async function startStudio() {
  const status = await workbenchApi.get("/api/v1/studio");
  panel("millLibraryTab").hidden = !status.albumAvailable;
  if (status.albumAvailable) document.querySelector(".album-art").src = "/album/cover.jpg";
  if (!status.albumAvailable) window.showLibraryCollection("own");
  const workspace = await loadLibraryWorkspace();
  if (!workspace) throw Error("Paikallinen kirjasto ei vastaa.");
  restoreDeviceStatus(workspace.device);
  if (!workbenchState && !transactionUncertain && (!priorPreview || workspace.actions?.createMasterTone)) {
    try {
      // Only an empty service may start a fresh Draft. A second tab joins it.
      workbenchState = workspace.actions?.createMasterTone
        ? await workbenchApi.workbench()
        : await workbenchApi.post("/api/v1/studio/begin", {});
    } catch (error) {
      if (error.code === "workbench_open") {
        const updated = await loadLibraryWorkspace();
        if (updated?.actions?.createMasterTone) workbenchState = await workbenchApi.workbench();
      } else {
        startupFailure(error);
      }
    }
    if (workbenchState) {
      bindWorkbenchDocument(workbenchState.document);
      updateDraftIdentity();
      await refreshResolvedChains({render:false});
      renderAll();
    }
  } else if (!workbenchState) {
    panel("startupText").textContent = "Avaa Laite ja tarkista aiempi esikuuntelu.";
  }
  renderStartPanel();
  document.querySelectorAll("[data-import], [data-mill], #startConnect").forEach(button => { button.disabled = false; });
  window.addEventListener("message", event => {
    if (event.origin !== location.origin || event.source !== window.parent || window.parent === window) return;
    const message = event.data;
    if (message?.type === "studio-show" || message?.type === "studio-history") { syncNavigation(); return; }
    if (message?.type === "studio-disconnected") {
      leaveAmpLive();
      if (currentPage === "device") window.refreshDevicePanel();
      return;
    }
    if (message?.type === "studio-amp-page") { setAppPage("work"); return; }
    if (message?.type === "studio-device-page") { setAppPage("device"); return; }
    if (message?.type !== "studio-preset" || typeof message.name !== "string" || !message.name) return;
    if (message.url === albumLiveset || message.url === encodeURI(albumLiveset)) offerPreset(null, message.name);
  });
  history.scrollRestoration = "manual";
  navigationReady = true;
  syncNavigation();
  notifyStudio({ type: "studio-ready", workspace: "katana" });

}

document.querySelectorAll("[data-import]").forEach(button => button.addEventListener("click", () => presetFile.click()));
document.querySelectorAll("[data-mill]").forEach(button => button.addEventListener("click", () => offerPreset()));
presetFile.addEventListener("change", () => {
  const file = presetFile.files?.[0];
  presetFile.value = "";
  if (file) offerPreset(file);
});
document.getElementById("startConnect").addEventListener("click", () => refreshAmpLive({ connect: true }));

document.getElementById("draftSave").addEventListener("click", () => document.getElementById("saveRevisionButton").click());
document.getElementById("draftExport").addEventListener("click", () =>
  exportActiveDraft("tone-studio-tsl").catch(error => showToast(error.message)));
