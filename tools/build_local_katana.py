#!/usr/bin/env python3
"""Build git-ignored compatibility data in a clean source candidate only."""

import argparse
import hashlib
import importlib
import json
from pathlib import Path
import re
import tempfile

import export_editor_family
from extract_tone_studio_schema import DEFAULT_APP_ROOT, extract, sha256

ROOT = Path(__file__).resolve().parents[1]
SCHEMA = "a3f194b94e263c001bb9d24dc6e2c76adbd8c398f161e32877fb73ccb8a76611"
EXPECTED = "a1940f0b6ff27f56542b50bb8e63d54b588bd9337315a3972df2d5f0d4df4c85"
EXTRACTORS = """modfx_semantics patch_eq_semantics time_effect_semantics pedal_fx_semantics
    flat_effect_semantics core_tone_semantics solo_contour_semantics controller_assignment_semantics
    controller_parameter_assignments tone_core_semantics""".split()

# R-Sona editorial copy, also in studio/locales/katana.js. The Booster family
# predates the other extractors. Read selector order and ranges locally.
SUMMARIES = [
    "A mid-focused boost suited to bringing lead parts forward.",
    "A punchy clean boost that can also work as a clean tone on its own.",
    "A bright boost that emphasizes the upper range.",
    "A glossy crunch with some amp-like distortion character.",
    "An overdrive voiced for a natural distortion feel.",
    "A warm-voiced overdrive.",
    "A thick distortion voice.",
    "A heavy distortion designed for forceful riffing.",
    "A fuzz with strong harmonic content.",
    "A BD-2-style crunch that retains picking dynamics.",
    "An OD-1-style mild, sweet overdrive.",
    "A TS-808-style overdrive.",
    "A high-gain OD-2-style overdrive.",
    "A traditional general-purpose distortion.",
    "A RAT-style distortion.",
    "A Guv'nor-style distortion.",
    "A Distortion+-style distortion.",
    "An MT-2-style voice spanning classic through more aggressive metal sounds.",
    "A Fuzz Face-style thick fuzz.",
    "A Big Muff-style fuzz.",
    "An HM-2-style compressed, cranked distortion.",
    "An ML-2-style distortion for fast metal riffing.",
    "A Centaur-style overdrive.",
]
PARAMETERS = [
    ("Type", "algorithm-selector", "select", "Chooses the Booster algorithm."),
    ("Drive", "drive", "range", "Controls the amount of distortion."),
    ("Bottom", "low-frequency-balance", "range", "Cuts or boosts the low-frequency range."),
    ("Tone", "tone", "range", "Adjusts the overall tonal balance."),
    ("Solo", "solo-switch", "switch", "Enables the Booster's solo setting."),
    ("Solo level", "solo-level", "range", "Sets the level used while Solo is on."),
    ("Effect level", "wet-level", "range", "Sets the Booster effect-sound level."),
    ("Direct mix", "dry-level", "range", "Sets the direct-sound level mixed with the effect."),
]


def booster(schema, html):
    resources = html / "js/config/resource.js"
    names = re.findall(r'"(MID BOOST, [^"]+)"', resources.read_text(encoding="utf-8"))
    if len(names) != 1:
        raise ValueError("Unexpected Booster selector data.")
    algorithms = []
    for value, (name, summary) in enumerate(zip(names[0].split(", "), SUMMARIES, strict=True)):
        label = " ".join(word.capitalize() if word.isalpha() and (len(word) > 3 or word in {"MID", "FAT", "OCT"}) else word
                         for word in name.split()).replace("'60S", "'60s").replace("T-SCREAM", "T-Scream")
        key = name.lower().replace(" ", "-").replace("+", "-plus").replace("'", "")
        algorithms.append(dict(value=value, id=key, label=label, summary=summary))
    group = schema["parameter_groups"]["PATCH_BOOSTER"]
    parameters = []
    for item, (label, role, kind, summary) in zip(group["parameters"], PARAMETERS, strict=True):
        spec = dict(id=item["id"], label=label, role=role, editorKind=kind)
        display = {"primaryFormat": "label"}
        if kind != "select":
            spec.update(minimum=item["minimum"], maximum=item["maximum"])
        if kind == "range":
            display["primaryFormat"] = "native"
            if item["minimum"] < 0:
                spec["neutral"] = 0
                display["primaryFormat"] = "signed-native"
            elif item["maximum"] == 100:
                display["alternateFormats"] = ["percentage"]
        spec.update(summary=summary, display=dict(display, rawValueAvailable=True))
        if kind == "switch":
            spec["enumValues"] = [dict(value=0, label="Off"), dict(value=1, label="On")]
        parameters.append(spec)

    base = "BOSS TONE STUDIO for KATANA Gen 3/html/js/config/"
    sources = [
        dict(id="tone-studio-address-map", kind="APP-EXTRACTED", artifact=base + "address_map.js",
             sha256=schema["sources"]["address_map"]["sha256"],
             supports=["parameter ranges", "initial values", "wire offsets"]),
        dict(id="tone-studio-resource-booster-order", kind="APP-EXTRACTED", artifact=base + "resource.js",
             location="Booster resource list", sha256=sha256(resources),
             supports=["selector value order", "algorithm labels"]),
        dict(id="official-tone-studio-manual", kind="OFFICIAL", artifact="BTS_KTN3_PC_eng02_W.pdf",
             location="page 17, Booster type and parameter tables",
             sha256="37567b38832f74dca1b5e18d5cf24c16e04ad356e7e245600c44a90973730e3f",
             supports=["algorithm descriptions", "parameter meaning", "display ranges"]),
    ]
    family = dict(id="booster", label="Booster", parameterGroup="PATCH_BOOSTER",
                  blockTemplate="PATCH%BOOSTER({slot})", slots=[1, 2, 3],
                  selectorParameter=parameters[0]["id"], sourceIds=[s["id"] for s in sources],
                  algorithms=algorithms, parameters=parameters)
    return dict(format="katana-gen3-human-semantics", formatVersion=1, device=schema["device"]["name"],
                schemaSha256=SCHEMA, sources=sources, families=[family])


def build(folder, html):
    schema, _ = extract(html)
    schema_path = folder / "schema/katana_gen3.json"
    semantics_path = folder / "semantics/katana_gen3_semantics.json"
    for name in ("schema", "semantics", "generated"):
        (folder / name).mkdir()
    # Checksums cover the exact UTF-8 bytes, including LF line endings on Windows.
    schema_path.write_text(json.dumps(schema, indent=2) + "\n", encoding="utf-8", newline="\n")
    if sha256(schema_path) != SCHEMA:
        raise ValueError("Unsupported Tone Studio schema. Expected version 1.1.0, build 26.")
    registry = booster(schema, html)
    for name in EXTRACTORS:
        module = importlib.import_module("extract_" + name)
        registry = module.build_document(registry, schema_path, html)
    semantics_path.write_text(json.dumps(registry, indent=2, ensure_ascii=False) + "\n",
                              encoding="utf-8", newline="\n")
    export_editor_family.ROOT = folder
    for family in registry["families"]:
        family_id = family["id"]
        result = export_editor_family.build_family_export(family_id)
        path = folder / "generated" / f"editor-manifest.{family_id}.json"
        path.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n",
                        encoding="utf-8", newline="\n")
    fingerprint = hashlib.sha256()
    for path in [schema_path, semantics_path, *sorted((folder / "generated").iterdir())]:
        fingerprint.update(path.relative_to(folder).as_posix().encode() + b"\0" + bytes.fromhex(sha256(path)))
    if fingerprint.hexdigest() != EXPECTED:
        raise ValueError("Unexpected compatibility data. No files have been installed.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--app-root", type=Path, default=DEFAULT_APP_ROOT,
                        help="Local Tone Studio directory containing js/config/address_map.js")
    args = parser.parse_args()
    if not (args.app_root / "js/config/address_map.js").is_file():
        parser.error("BOSS Tone Studio for Katana Gen 3 v1.1.0 build 26 required. Check --app-root.")
    directories = ("schema", "semantics", "generated")
    if any((ROOT / name).exists() or (ROOT / name).is_symlink() for name in directories):
        parser.error("Compatibility directories already exist. Start from a clean candidate.")
    with tempfile.TemporaryDirectory(dir=ROOT, prefix=".katana-build-") as tmp:
        folder = Path(tmp)
        build(folder, args.app_root)
        for name in directories:
            (folder / name).rename(ROOT / name)
    print("Verified local Katana data and all 28 editor families. Keep these files private.")


if __name__ == "__main__":
    main()
