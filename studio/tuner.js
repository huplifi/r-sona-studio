import './locales/tuner.js';
import './tuner-pitch.js';
import { presets, pitchName, octave, frequency, label, validStrings, parseStrings, targetFor } from './tuner-model.js';

// Embedded workspaces share one input, one dialog and one Back stack in Studio.
if (window === window.parent) installTuner();

function installTuner() {
  const trigger = document.getElementById('openStrobe');
  const dialog = document.createElement('dialog');
  dialog.id = 'strobe';
  dialog.setAttribute('aria-labelledby', 'strobeTitle');
  const svg = d => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+d+'"/></svg>';
  const pause = svg('M8 5v14m8-14v14'), play = svg('M6 4v16l13-8Z');
  dialog.innerHTML = `
    <div class="st-head">
      <h2 id="strobeTitle">Strobe tuner</h2>
      <label class="st-ref">A4 <input id="stReference" aria-label="Reference pitch" type="number" step="0.1" min="415" max="466" value="440"> Hz</label>
      <button id="stClose" aria-label="Close tuner" title="Close tuner">${svg('M6 6l12 12M6 18 18 6')}</button>
    </div>
    <div class="st-body">
      <div class="st-top">
        <select id="stPreset" aria-label="Tuning preset" translate="no"></select>
        <button id="stEdit" title="Edit tuning" aria-label="Edit tuning">${svg('M4 20l5-1L21 7l-4-4L5 15zM14 6l4 4')}</button>
        <button id="stAdd" title="New tuning" aria-label="New tuning">${svg('M12 5v14M5 12h14')}</button>
      </div>
      <form id="stCustom" hidden>
        <label>Name <input id="stName" required maxlength="36" autocomplete="off"></label>
        <label>Strings, thick to thin <input id="stNotes" required maxlength="90" autocomplete="off" spellcheck="false" placeholder="C2 F2 C3 F3 A3 C4"></label>
        <span id="stValidation" role="status"></span>
        <div><button id="stRemove" type="button">Remove tuning</button><button type="button" id="stCancel">Cancel</button><button type="submit">Save tuning</button></div>
      </form>
      <div id="stInstrument">
        <div class="st-panel">
          <div class="st-readout">
            <div class="st-left"><strong id="stHeard">—</strong><small id="stGoal"></small></div>
            <div class="st-note" translate="no"><span id="stNote">—</span><sub id="stOct"></sub></div>
            <div class="st-right"><strong id="stCents">— ¢</strong><span id="stAdvice" role="status"></span></div>
          </div>
          <div class="st-scale" aria-hidden="true"><span>−50</span><span>−25</span><b>0</b><span>+25</span><span>+50</span></div>
          <div class="st-dial" aria-hidden="true">
            <div class="st-ticks"></div>
            <div class="st-bands"><i></i><i></i><i></i></div>
            <div class="st-needle"></div>
          </div>
        </div>
        <div id="stStrings" role="group" aria-label="Select a string"></div>
      </div>
      <div class="st-input">
        <select id="stChannel" aria-label="USB input" translate="no"></select>
        <div class="st-level" role="meter" aria-label="Input level" aria-valuemin="-72" aria-valuemax="0" aria-valuenow="-72"><i></i></div>
        <button id="stListen"></button>
      </div>
      <p id="stProblem" role="status" hidden></p>
    </div>`;
  document.body.append(dialog);
  const el = id => dialog.querySelector('#st'+id);
  const t = RS.t;
  const preset = el('Preset'), channel = el('Channel'), ref = el('Reference');
  const strings = el('Strings'), custom = el('Custom'), listen = el('Listen');
  const problem = el('Problem'), level = dialog.querySelector('.st-level');
  const bands = dialog.querySelectorAll('.st-bands i');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const key = 'rs.tuner.v1';
  let saved = new Map(), a4 = 440, savedChannel = '3';
  // Studio and standalone Katana may both be open. Read the other window’s
  // saved presets again when the tuner opens.
  function loadPreferences() {
    let prefs;
    try { prefs = JSON.parse(localStorage.getItem(key)); } catch {}
    if (!prefs) return preset.value || 'studio';
    saved = new Map((Array.isArray(prefs.saved) ? prefs.saved : []).filter(item =>
      Array.isArray(item) && typeof item[0] === 'string' && validStrings(item[1])));
    a4 = Number(prefs.a4);
    if (!(a4 >= 415 && a4 <= 466)) a4 = 440;
    ref.value = a4;
    savedChannel = String(prefs.channel);
    return prefs.preset || 'studio';
  }
  let notes = [], lock = null, editing = null, session, frame, lastDetected = 0;
  let phase = 0, speed = 0, state = 'paused';
  const format = (n, decimals) => n.toFixed(decimals).replace('.', RS.lang === 'fi' ? ',' : '.');
  function persist() {
    try {
      localStorage.setItem(key, JSON.stringify({preset:preset.value, saved:[...saved], a4, channel:channel.value}));
    } catch { message('Saved for this tab only.'); }
  }
  function studioNotes() {
    if (typeof window.workspaceTuning === 'function') return window.workspaceTuning();
    try {
      const current = JSON.parse(localStorage.getItem('studio.tuning'));
      if (validStrings(current)) return current;
    } catch {}
    return presets.get('Open C');
  }
  function options(choice) {
    const current = studioNotes();
    const name = [...presets].find(([,arr]) => String(arr) === String(current))?.[0];
    const make = (name,id) => new Option(name,id);
    preset.setAttribute('aria-label',t('Tuning preset'));
    channel.setAttribute('aria-label',t('USB input'));
    preset.replaceChildren(make(t('Studio tuning')+' · '+(name || current.map(pitchName).join(' ')), 'studio'),
      make(t('Chromatic'), 'chromatic'));
    const group = (title, items, prefix) => {
      if (!items.length) return;
      const section = document.createElement('optgroup');
      section.label = t(title);
      for (const [k,pitches] of items) {
        const display = prefix === 'user:' ? k : t(k);
        section.append(make(display+' · '+pitches.map(pitchName).join(' '), prefix+k));
      }
      preset.append(section);
    };
    group('My tunings', [...saved], 'user:');
    const others = ['Mandolin','Ukulele'];
    const list = [...presets];
    group('Guitar',list.filter(([k])=>!k.startsWith('Bass') && !others.includes(k)), 'preset:');
    group('Bass',list.filter(([k])=>k.startsWith('Bass')), 'preset:');
    group('More instruments',list.filter(([k])=>others.includes(k)), 'preset:');
    preset.value = choice;
    if (preset.selectedIndex < 0) preset.value = 'studio';
    const old = savedChannel;
    channel.replaceChildren(...[3,4,1,2].map(n=> make('KATANA3 · '+t(n>2?'Dry':'Amp')+' '+n, n)));
    channel.value = ['1','2','3','4'].includes(old) ? old : '3';
    choose();
  }
  function choose() {
    const id = preset.value;
    notes = id === 'studio' ? studioNotes() : id === 'chromatic' ? [] :
      id.startsWith('user:') ? saved.get(id.slice(5)) : presets.get(id.slice(7));
    el('Edit').hidden = !id.startsWith('user:');
    lock = null;
    strings.hidden = !notes.length;
    strings.replaceChildren();
    function keycap(text, index) {
      const button = document.createElement('button');
      button.textContent = text;
      if (index !== null) {
        const number = document.createElement('small');
        number.textContent = notes.length - index;
        button.prepend(number);
        button.setAttribute('aria-label', t('String')+' '+number.textContent+' · '+text);
      }
      button.onclick = () => {
        lock = lock === index ? null : index;
        resetReadout();
      };
      strings.append(button);
    }
    keycap(t('Auto'),null);
    notes.forEach((m,i)=>keycap(label(m),i));
    strings.style.setProperty('--count',notes.length > 8 ? Math.ceil(notes.length/2) : notes.length);
    strings.classList.toggle('many',notes.length>6);
    resetReadout();
  }
  function markString(index) {
    for (let i=0;i<strings.children.length;i++) {
      const b = strings.children[i];
      const selected = (lock === null ? 0 : lock + 1) === i;
      const pressed = String(selected);
      if (b.getAttribute('aria-pressed') !== pressed) b.setAttribute('aria-pressed',pressed);
      b.classList.toggle('sounding',index !== null && i === index+1);
    }
  }
  function showEditor(name) {
    editing = name;
    el('Name').value = name ?? '';
    el('Notes').value = (notes.length ? notes : studioNotes()).map(label).join(' ');
    el('Validation').textContent = '';
    el('Remove').hidden = name === null;
    el('Remove').textContent = 'Remove tuning';
    delete el('Remove').dataset.confirm;
    custom.hidden = false;
    el('Instrument').hidden = true;
    preset.disabled = el('Add').disabled = el('Edit').disabled = true;
    el('Name').focus();
  }
  function finishEditor() {
    custom.hidden = true;
    el('Instrument').hidden = false;
    preset.disabled = el('Add').disabled = el('Edit').disabled = false;
    preset.focus({preventScroll:true});
  }
  el('Add').onclick = () => showEditor(null);
  el('Edit').onclick = () => showEditor(preset.value.slice(5));
  el('Cancel').onclick = finishEditor;
  el('Remove').onclick = () => {
    if (!el('Remove').dataset.confirm) {
      el('Remove').dataset.confirm = 'true';
      el('Remove').textContent = 'Remove?';
      return;
    }
    saved.delete(editing);
    options('studio');persist();finishEditor();
  };
  custom.onsubmit = event => {
    event.preventDefault();
    const name = el('Name').value.trim(), parsed = parseStrings(el('Notes').value);
    if (!name || (name !== editing && saved.has(name))) {
      el('Validation').textContent = 'Choose another name.';
      el('Name').focus();
    } else if (!parsed) {
      el('Validation').textContent = 'Enter 4–8 notes or 1–12 pitches with octaves.';
      el('Notes').focus();
    } else {
      if (editing !== null) saved.delete(editing);
      saved.set(name,parsed);
      options('user:'+name);persist();finishEditor();
    }
  };
  preset.onchange = () => {choose();persist();};
  ref.onchange = () => {
    if (ref.value && ref.validity.valid) a4 = ref.valueAsNumber;
    ref.value = a4;resetReadout();persist();
  };
  channel.onchange = () => {savedChannel = channel.value;persist();start();};

  const detect = RSPitch.create(44100);
  const buffer = new Float32Array(16384);
  const output = (key, value) => {
    const node = el(key);
    if (node.textContent !== value) node.textContent = value;
  };
  function message(text) {
    output('Problem',t(text));
    problem.hidden = !text;
  }
  function showTarget(midi) {
    output('Note',midi == null ? '—' : pitchName(midi));
    output('Oct',midi == null ? '' : String(octave(midi)));
    output('Goal',midi == null ? '' : t('Target')+' '+format(frequency(midi,a4),2)+' Hz');
  }
  let smoothed = null, pendingJump = null;
  function resetReadout() {
    smoothed = pendingJump = null;
    lastDetected = speed = 0;
    dialog.dataset.reading = 'idle';
    markString(null);
    showTarget(notes[lock]);
    output('Heard','— Hz');
    output('Cents','— ¢');
    output('Advice',t({paused:'Paused', starting:'Opening input…', listening:'Play one string', error:'Retry'}[state]));
  }
  function setState(next) {
    state = next;
    const active = state === 'starting' || state === 'listening';
    listen.innerHTML = active ? pause : play;
    listen.title = t(active ? 'Pause tuner' : state === 'error' ? 'Retry' : 'Resume tuner');
    listen.setAttribute('aria-label',listen.title);
    level.setAttribute('aria-valuenow','-72');
    level.firstChild.style.transform = 'scaleX(0)';
    message('');
    resetReadout();
  }
  function measure(now) {
    let power = 0;
    for (let i=buffer.length-1024;i<buffer.length;i++) power += buffer[i]**2;
    const db = Math.max(-72, Math.round(10*Math.log10(power/1024)));
    level.firstChild.style.transform = 'scaleX('+(db+72)/72+')';
    level.setAttribute('aria-valuenow', db);
    const result = detect(buffer, lock === null ? undefined : frequency(notes[lock],a4));
    if (!result) return;
    const hz = result.hz;
    // A pick attack or a ringing second string can cause a one-frame octave
    // jump. Wait for one more matching measurement before moving the target.
    if (smoothed && Math.abs(1200*Math.log2(hz/smoothed)) > 80 &&
        (!pendingJump || Math.abs(1200*Math.log2(hz/pendingJump)) > 55)) {
      pendingJump = hz;
      return;
    }
    pendingJump = null;
    lastDetected = now;
    // Follow small fluctuations gently, but jump to a new note immediately.
    smoothed = smoothed && Math.abs(1200*Math.log2(hz/smoothed)) < 15 ?
      smoothed + 0.32*(hz-smoothed) : hz;
    const {target,index,cents} = targetFor(smoothed,a4,notes,lock);
    // Match the advice and color to the displayed tenth of a cent.
    const distance = Math.round(Math.abs(cents) * 10) / 10;
    output('Heard',format(smoothed,2)+' Hz');
    if (distance > 600) {
      // Do not invite a large tension change on a possible octave error.
      speed = 0;
      dialog.dataset.reading = 'uncertain';
      markString(null);
      showTarget(target);
      output('Cents',label(Math.round(69 + 12*Math.log2(smoothed/a4))));
      output('Advice',t('Check string'));
      return;
    }
    const reading = distance <= 1 ? 'tuned' : cents < 0 ? 'flat' : 'sharp';
    dialog.dataset.reading = reading;
    markString(index);
    showTarget(target);
    output('Cents',(distance < 0.05 ? '' : cents < 0 ? '−' : '+')+format(distance,1)+' ¢');
    output('Advice', t(reading === 'tuned' ? 'In tune' : reading === 'flat' ? 'Tune up' : 'Tune down'));
    dialog.style.setProperty('--position',Math.min(100,Math.max(0,cents+50))+'%');
    speed = distance < 0.1 ? 0 : Math.sign(cents)*Math.min(4,Math.sqrt(distance)*0.46);
  }

  function stop(next='paused') {
    session?.abort();
    session = null;
    cancelAnimationFrame(frame);
    setState(next);
  }
  async function start() {
    stop('starting');
    const controller = new AbortController();
    session = controller;
    let failure = 'Connect KATANA3 via USB and check audio input permission.';
    try {
      const response = await fetch('/api/v1/tuner/stream', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({channel:Number(channel.value)}), signal:controller.signal
      });
      if (!response.ok) {
        const data = await response.json();
        if (data.error?.code === 'tuner_unsupported') failure = 'The macOS audio helper is missing. Check the Command Line Tools installation.';
        if (data.error?.code === 'tuner_busy') failure = 'Close another tuner and retry.';
        throw new Error(failure);
      }
      if (controller.signal.aborted) return;
      failure = 'Input stopped. Check the USB connection.';
      const reader = response.body.getReader();
      buffer.fill(0);
      setState('listening');
      let lastTime = performance.now(), lastSignal = lastTime, lastCheck = 0;
      let fresh = false, hint = false, low = null;
      function animate(now) {
        if (fresh && now-lastCheck >= 32) {
          fresh = false;
          lastCheck = now;
          measure(now);
          if (level.getAttribute('aria-valuenow') !== '-72') lastSignal = now;
          const silent = now-lastSignal > 6000;
          if (silent !== hint) {
            hint = silent;
            message(hint ? 'No signal. Check the guitar cable, volume and USB input.' : '');
          }
        }
        if (lastDetected && now-lastDetected > 240) resetReadout();
        if (speed && !reduced.matches) {
          phase = (phase + speed*Math.min(now-lastTime,70)/1000) % 1;
          bands.forEach((lane,i) => lane.style.backgroundPositionX = phase*(12 << i)+'px');
        }
        lastTime = now;
        frame = requestAnimationFrame(animate);
      }
      frame = requestAnimationFrame(animate);
      while (!controller.signal.aborted) {
        const {value,done} = await reader.read();
        if (controller.signal.aborted) return;
        if (done) throw new Error(failure);
        // Fetch chunks need not coincide with a PCM sample or packet boundary.
        const count = Math.floor((value.length + (low === null ? 0 : 1))/2);
        buffer.copyWithin(0, count);
        let cursor = buffer.length - count;
        for (const byte of value) {
          if (low === null) low = byte;
          else {
            if (cursor >= 0) buffer[cursor] = ((byte < 128 ? byte : byte - 256) * 256 + low) / 32768;
            cursor++;
            low = null;
          }
        }
        fresh = true;
      }
    } catch {
      if (controller.signal.aborted) return;
      stop('error');
      message(failure);
    }
  }

  function open(live) {
    window.dispatchEvent(new Event('rs-tuner-open'));
    options(loadPreferences());
    dialog.showModal();
    preset.focus({preventScroll:true});
    if (live) start();
    else setState('paused');
  }
  function close() {
    stop();
    if (!custom.hidden) finishEditor();
    dialog.close();
  }
  function dismiss() {
    if (history.state?.strobe) history.back();
    else close();
  }
  listen.onclick = () => session ? stop() : start();
  trigger.onclick = () => {
    history.pushState({...history.state,strobe:true},'');
    open(true);
  };
  el('Close').onclick = dismiss;
  dialog.oncancel = event => {
    event.preventDefault();
    if (custom.hidden) dismiss();
    else finishEditor();
  };
  window.addEventListener('popstate',() => {
    if (!history.state?.strobe && dialog.open) close();
    else if (history.state?.strobe && !dialog.open) open(false);
  });
  window.addEventListener('pagehide',() => stop());
  document.addEventListener('visibilitychange',() => {
    if (document.hidden && session) stop();
  });
  window.addEventListener('rs-language',() => {
    if (dialog.open) options(preset.value);
  });
  trigger.hidden = false;
  if (history.state?.strobe) open(false);
}
