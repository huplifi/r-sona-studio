// Original 24-unit drawings. Retain the application's existing function names.
const paths = {
  fretboard: "M2 5h20v14H2z M2 12h20 M10 5v14 M17 5v14",
  shuffle: "M3 6h3c6 0 6 12 12 12h3m-3-3 3 3-3 3 M3 18h3q2 0 4-3m4-6q2-3 4-3h3m-3-3 3 3-3 3",
  theme: "M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20v20 M15 6v12m3-9v6",
  list: "M4 5h1m4 0h11 M4 12h1m4 0h11 M4 19h1m4 0h11",
  "music-note": "M7 17a3 3 0 1 1-3-3h3V6l13-3v11a3 3 0 1 1-3-3h3",
  swap: "M3 8h18l-5-5 M21 16H3l5 5",
  pause: "M5 4h5v16H5zM14 4h5v16h-5z",
  stop: "M5 5h14v14H5z",
  play: "M6 3l15 9-15 9z",
  copy: "M3 16V3h13 M8 8h13v13H8z",
  check: "M3 12l6 6L21 5",
  plus: "M3 12h18 M12 3v18",
  minus: "M3 12h18",
  trash: "M3 6h18 M9 6V3h6v3 M6 6v15h12V6 M10 10v7m4-7v7",
  x: "M5 5l14 14M5 19 19 5"
};
paths["trash-simple"] = paths.trash;
paths["check-fat"] = paths.check;

export function phosphorIcon(name, className = "") {
  if (!Object.hasOwn(paths, name)) return "";
  return `<svg class="ph-icon ${className}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="${paths[name]}" stroke-width="1.8"/></svg>`;
}

export function renderPhosphorIcons(root = document) {
  for (const element of root.querySelectorAll("[data-icon]")) {
    element.innerHTML = phosphorIcon(element.dataset.icon, element.dataset.iconClass);
  }
}
