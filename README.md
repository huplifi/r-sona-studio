# R-Sona Studio

A local guitar workspace with an interactive fretboard, alternate tunings, chord shapes, riff tools and a separate Katana editor. English and Finnish are available. This is the first MIT-licensed source release.

**[Play in your browser](https://hupli.fi/r-sona/play/)** · [Tour and compatibility](https://hupli.fi/r-sona/#compatibility) · [Suomeksi](https://hupli.fi/r-sona/fi/) · [Source downloads](https://github.com/huplifi/r-sona-studio/releases)

The web edition includes Fretboard, Riff Lab and Converter. No installation or amp is required. Download and unpack the source for local use, including the Katana editor and tuner on macOS. There is no packaged desktop installer.

## Play with the fretboard

Use Python 3.11 or newer. From this folder, run `python3 fretboard.py` and open the local address it prints. The port is temporary and changes on restart. The server serves only Studio web assets. It does not open a USB device, read a personal library, or need an account. Press Ctrl+C in the terminal to stop it. Browser preferences belong to that port.

On Windows, try `py -3.11 fretboard.py` with Python 3.11 installed. For a different Python version, adjust the command. Windows device control and USB tuning have not been validated. The USB audio helper currently requires macOS.

Select **Riff Lab** to generate a phrase in your tuning. Tap a tab column to hear it, shift-click a second column to loop the range or select **Loop bar**. Choose a sound, try **Simplify** or **Add grit**, then use **Undo** to compare. **Converter** adapts text tabs to the current tuning. In full Studio, both tools are in **Practice**.

## Set up the full local editor on macOS

This release requires a matching local installation of BOSS Tone Studio for Katana Gen 3 v1.1.0, build 26. The setup command reads local protocol definitions and checks the results before enabling the editor. It does not open a USB device or download files. Keep the resulting `schema/`, `semantics/` and `generated/` directories private. Other versions are unverified and fail the check. Run setup once per fresh source tree.

```sh
python3.11 -m venv .venv
.venv/bin/python tools/build_local_katana.py
.venv/bin/python launch_studio.py
```

Use `.venv/bin/python launch_studio.py --katana` to open the amplifier editor directly. Only run one local Studio installation per port. The editor uses port 3939 and stores your library under `.runtime/`.

For USB MIDI only, install the optional adapter with `.venv/bin/python -m pip install -r requirements-device.txt`. Quit BOSS Tone Studio before connecting. Check volume first. Preview changes the live sound temporarily. Writing a channel replaces its stored sound and requires separate confirmation. Back up your amp before testing. The USB tuner uses the macOS command line tools and the KATANA3 audio input. The release checks run against a simulated amplifier. Live development testing used a KATANA-100 Gen 3 combo on macOS. Other models are unverified and may have different channel layouts. Do not rely on device writes on unverified hardware.

You can work offline after setup. To use an existing BOSS Tone Studio liveset, import a compatible Katana Gen 3 `.tsl` file (revision 0000), select a tone from its first group and edit a local copy. You can export a tone back to a liveset. Importing a file does not establish hardware compatibility.

## License and scope

Copyright © 2026 Samu Hupli. Original source and documentation are available under the [MIT License](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md).

- This edition omits the private album, Songs player, recordings, scores, presets, captures, backups and user library. Names of optional collections and compatibility hooks can still appear in the source.
- No installer or signing material is included. This is an independent project. Official product names identify compatibility targets.
- Inclusive Sans is included with its [SIL Open Font License](studio/fonts/OFL.txt). Its license applies to the font.

## Checks without the amplifier data

Use a recent Node.js with built-in test support.

```sh
node studio/fretboard/scripts/smoke-check.mjs
node studio/fretboard/scripts/chords-check.mjs
node studio/fretboard/scripts/riffs-check.mjs
node --test tests/js/tuner-*.test.js tests/js/workbench-api.test.js
python3 -m unittest discover -s tests -p test_device_session.py
python3 -m unittest discover -s tests -p test_transport.py
```

After local setup, run `.venv/bin/python -m unittest discover -s tests` and `node --test tests/js/*.test.js`. With playwright-core and Chromium available, run `node tests/riff-audio-browser.cjs` and `NO_ALBUM=1 node tests/studio-browser.cjs`. The browser suite uses a simulated amplifier and a temporary library.
