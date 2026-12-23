// Collection switching changes the visible panel only. The Workbench owns
// library queries, the current selection, imports and Draft transitions.
(() => {
  "use strict";
  const list = document.querySelector("#libraryPage .library-collections");
  const tabs = Array.from(list.querySelectorAll("[role=tab]"));

  function showLibraryCollection(name) {
    const next = tabs.find(tab => tab.dataset.collection === name && !tab.hidden) || tabs[0];
    const hadPanelFocus = tabs.some(tab =>
      document.getElementById(tab.getAttribute("aria-controls")).contains(document.activeElement));
    for (const tab of tabs) {
      const current = tab === next;
      tab.setAttribute("aria-selected", String(current));
      tab.tabIndex = current ? 0 : -1;
      document.getElementById(tab.getAttribute("aria-controls")).hidden = !current;
    }
    if (hadPanelFocus || list.contains(document.activeElement)) next.focus({ preventScroll: true });
  }

  for (const tab of tabs) {
    tab.addEventListener("click", () => showLibraryCollection(tab.dataset.collection));
    tab.addEventListener("keydown", event => {
      const visible = tabs.filter(button => !button.hidden);
      const index = visible.indexOf(tab);
      const target = {
        ArrowLeft: visible[(index + visible.length - 1) % visible.length],
        ArrowRight: visible[(index + 1) % visible.length],
        Home: visible[0],
        End: visible.at(-1)
      }[event.key];
      if (!target || event.altKey || event.metaKey || event.ctrlKey) return;
      event.preventDefault();
      showLibraryCollection(target.dataset.collection);
    });
  }

  window.showLibraryCollection = showLibraryCollection;
})();
