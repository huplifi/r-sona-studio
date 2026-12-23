// Opt in only on horizontally scrollable score, fretboard and tool strips.
(() => {
  'use strict';
  function canPan(strip, delta) {
    return delta < 0 ? strip.scrollLeft > 0 :
      delta > 0 && strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 0.5;
  }
  document.addEventListener('wheel', event => {
    if (event.defaultPrevented || !event.cancelable || event.ctrlKey || event.metaKey ||
        event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
    const strip = event.target.closest('[data-pan]');
    if (!strip || !canPan(strip, event.deltaY)) return;
    for (let node = event.target; node; node = node.parentElement) {
      if (node.scrollHeight > node.clientHeight + 1 &&
          /auto|scroll/.test(getComputedStyle(node).overflowY)) return;
      if (node === strip) break;
    }
    const unit = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? strip.clientWidth : 1;
    strip.scrollLeft += event.deltaY * unit;
    event.preventDefault();
  }, {passive:false});

  document.addEventListener('keydown', event => {
    const strip = event.target;
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        !strip.matches('[data-pan]') || strip.matches('input,textarea,select,[contenteditable]') ||
        strip.clientWidth >= strip.scrollWidth) return;
    const step = Math.max(50, Math.round(strip.clientWidth / 3));
    const delta = {ArrowLeft:-step, ArrowRight:step, Home:-strip.scrollWidth, End:strip.scrollWidth}[event.key];
    if (delta == null) return;
    event.preventDefault();
    strip.scrollLeft += delta;
  });

  // Keep the focused control out from under sticky labels, without moving the page.
  document.addEventListener('focusin', ({target}) => {
    const strip = target.closest('[data-pan]');
    if (!strip || strip === target || strip.clientWidth >= strip.scrollWidth) return;
    const box = strip.getBoundingClientRect(), item = target.getBoundingClientRect();
    const style = getComputedStyle(strip);
    const start = box.left + (parseFloat(style.scrollPaddingLeft) || 0);
    const end = box.right - (parseFloat(style.scrollPaddingRight) || 0);
    if (item.width > end - start) return;
    if (item.left < start) strip.scrollLeft += item.left - start;
    else if (item.right > end) strip.scrollLeft += item.right - end;
  });
})();
