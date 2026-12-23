// Use each modal's normal cancellation path. Some dialogs own a history entry
// or a live audio stream, so closing the element directly would leak state.
(() => {
  function backdrop(event) {
    const dialog = event.target;
    if (!(dialog instanceof HTMLDialogElement) || !dialog.open) return null;
    const rect = dialog.getBoundingClientRect();
    const outside = event.clientX < rect.left || event.clientX > rect.right
      || event.clientY < rect.top || event.clientY > rect.bottom;
    return outside ? dialog : null;
  }

  let down;
  document.addEventListener('pointerdown', event => {
    down = event.isPrimary && event.button === 0 && backdrop(event) ? event : null;
  }, true);
  document.addEventListener('pointercancel', () => { down = null; }, true);
  document.addEventListener('click', event => {
    const start = down;
    down = null;
    if (!start || Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) > 8) return;
    const dialog = backdrop(event);
    if (!dialog || start.target !== dialog || dialog.inert || dialog.querySelector('form[inert]')) return;
    if (dialog.requestClose) dialog.requestClose('cancel');
    else if (dialog.dispatchEvent(new Event('cancel', {cancelable:true})) && dialog.open) dialog.close('cancel');
  }, true);
})();
