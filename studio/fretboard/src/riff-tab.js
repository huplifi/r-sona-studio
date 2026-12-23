import { displayStrings } from "./domain/fretboard.js";

// One column per sixteenth, including rests. Roving focus avoids 128 tab stops.
// Numbers, held strings and audio all come from the same events.
export function riffTab(strip, position, seek, words) {
  let columns = [], current = 0, lastScore, lastLanguage;
  const cell = target => target.closest("[data-step]");
  strip.addEventListener("click", event => {
    const button = cell(event.target);
    if (button) seek(Number(button.dataset.step), event.shiftKey);
  });
  strip.addEventListener("keydown", event => {
    const button = cell(event.target);
    if (!button || event.ctrlKey || event.altKey || event.metaKey) return;
    const i = Number(button.dataset.step);
    const next = { ArrowLeft:i-1, ArrowRight:i+1, Home:0, End:columns.length-1,
      PageUp:i-16, PageDown:i+16 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const index = Math.max(0, Math.min(next, columns.length-1));
    columns[index].focus({preventScroll:true});
    seek(index, event.shiftKey);
  });

  function draw(events, tuning) {
    if (lastScore === events && lastLanguage === document.documentElement.lang) return;
    lastScore = events;
    lastLanguage = document.documentElement.lang;
    const strings = displayStrings(tuning);
    const label = words("Riffin tabulatuuri", "Riff tablature");
    strip.setAttribute("aria-label", label);
    const names = document.createElement("div");
    names.className = "score-strings";
    names.setAttribute("aria-hidden", "true");
    for (const {note} of strings) {
      const row = document.createElement("span");
      row.textContent = note.replace("#", "♯");
      names.append(row);
    }
    const heldUntil = new Map();
    columns = events.map((event,i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.tabIndex = -1;
      button.dataset.step = i;
      const count = [event.beat, "e", "&", "a"][i % 4];
      const details = [words("Tahti ", "Bar ") + event.bar, words("askel ", "step ") + (i+1)];
      const marks = [event.accent ? ">" : "", event.palmMuted ? "PM" : ""];
      if (event.held) details.push(words("soi", "sustain"));
      else if (event.rest) details.push(words("tauko", "rest"));
      if (event.accent) details.push(words("aksentti", "accent"));
      if (event.palmMuted) details.push(words("vaimennus", "palm mute"));
      const rows = strings.map(({lowIndex}) => {
        const note = event.notes.find(note => note.string === lowIndex);
        if (note) {
          details.push(words("kieli ", "string ") + (strings.length-lowIndex) + words(" nauha ", " fret ") + note.fret);
          heldUntil.set(lowIndex, i + event.durationSteps);
          return '<span class="score-hit' + (event.durationSteps > 1 ? ' rings' : '') + '"><b>' + note.fret + '</b></span>';
        }
        return i < heldUntil.get(lowIndex) ? '<span class="sustain"></span>' : '<span></span>';
      });
      button.setAttribute("aria-label", details.join(", "));
      button.innerHTML = '<small>' + count + '</small><span class="score-lines">' + rows.join("") +
        '</span><small class="articulation">' + marks.join("") + '</small>';
      return button;
    });
    strip.replaceChildren(names, ...columns);
  }

  function cursor(index, follow) {
    const next = columns[index];
    if (!next) return;
    const previous = columns[current];
    if (previous) {
      previous.tabIndex = -1;
      previous.removeAttribute("aria-current");
    }
    current = index;
    next.tabIndex = 0;
    next.setAttribute("aria-current", "step");
    const bar = Math.floor(index / 16) + 1;
    position.textContent = words("Tahti ", "Bar ") + bar + " / " + Math.ceil(columns.length / 16) +
      words(" · askel ", " · step ") + (index + 1);
    if (follow && strip.clientWidth) {
      const x = next.offsetLeft - strip.scrollLeft;
      const edge = strip.firstChild.offsetWidth;
      if (x < edge || x + next.offsetWidth > strip.clientWidth) {
        strip.scrollLeft = next.offsetLeft - edge - Math.floor((strip.clientWidth-edge)*0.22);
      }
    }
  }

  function loop(enabled, start, end) {
    columns.forEach((column, i) => {
      column.classList.toggle("in-loop", enabled && i >= start && i < end);
      column.classList.toggle("loop-in", enabled && i === start);
      column.classList.toggle("loop-out", enabled && i === end-1);
    });
  }
  return {draw, cursor, loop};
}
