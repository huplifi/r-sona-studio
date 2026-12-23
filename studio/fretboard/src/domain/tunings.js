export const TUNINGS = {
  "Bass 4 Standard": {
    label: "EADG",
    notes: ["E", "A", "D", "G"],
    summary: "Four strings keeps the map blunt and physical. Useful for bass, baritone thinking, and low-register discipline."
  },
  "Bass 5 Standard": {
    label: "BEADG",
    notes: ["B", "E", "A", "D", "G"],
    summary: "Five-string bass range adds the low B without changing the basic fourths-based map."
  },
  "Open C": {
    label: "CGCGCE",
    notes: ["C", "G", "C", "G", "C", "E"],
    summary: "Open C gives you a built-in C5/C color field. Useful for drones, huge intervals, and controlled ugliness."
  },
  "Open F/C": {
    label: "CFCFAC",
    notes: ["C", "F", "C", "F", "A", "C"],
    summary: "F-duuri, bassossa C. Saat C5:n kolmelta paksuimmalta kieleltä otteella 0 2 0."
  },
  "Csus4(add9)": {
    label: "CFCGCD",
    notes: ["C", "F", "C", "G", "C", "D"],
    summary: "Open C, F, G and D strings give you a suspended C chord with an added ninth."
  },
  "Fmaj7(no3)/C": {
    label: "CFCFCE",
    notes: ["C", "F", "C", "F", "C", "E"],
    summary: "Vapaa E tuo F-pohjaan suuren septimin. Terssi puuttuu."
  },
  "Cadd4": {
    label: "CFCGCE",
    notes: ["C", "F", "C", "G", "C", "E"],
    summary: "C-duuri ja avoin F."
  },
  Standard: {
    label: "EADGBE",
    notes: ["E", "A", "D", "G", "B", "E"],
    summary: "Standard tuning keeps most learning material honest, for better and worse."
  },
  "Drop D": {
    label: "DADGBE",
    notes: ["D", "A", "D", "G", "B", "E"],
    summary: "Drop D is the quick door into low-string power shapes."
  },
  "Drop C": {
    label: "CGCFAD",
    notes: ["C", "G", "C", "F", "A", "D"],
    summary: "Drop C keeps familiar drop shapes but drags the floor down."
  },
  DADGAD: {
    label: "DADGAD",
    notes: ["D", "A", "D", "G", "A", "D"],
    summary: "DADGAD is suspended, modal, and useful when major/minor certainty feels too clean."
  },
  "Open D": {
    label: "DADF#AD",
    notes: ["D", "A", "D", "F#", "A", "D"],
    summary: "Open D gives obvious major color. It can still be ruined tastefully."
  },
  "Standard 7": {
    label: "BEADGBE",
    notes: ["B", "E", "A", "D", "G", "B", "E"],
    summary: "Seven-string standard adds a low B while keeping the familiar guitar map above it."
  },
  "Drop A 7": {
    label: "AEADGBE",
    notes: ["A", "E", "A", "D", "G", "B", "E"],
    summary: "Drop A turns the lowest pair into a heavy anchor while keeping standard guitar logic above it."
  },
  "Standard 8": {
    label: "F#BEADGBE",
    notes: ["F#", "B", "E", "A", "D", "G", "B", "E"],
    summary: "Eight-string standard extends downward into F# and B without pretending the low end is a normal six-string problem."
  }
};

export const DEFAULT_TUNING_BY_STRING_COUNT = {
  4: "Bass 4 Standard",
  5: "Bass 5 Standard",
  6: "Open C",
  7: "Standard 7",
  8: "Standard 8"
};

export const MIDI_TARGETS_BY_STRING_COUNT = {
  4: [28, 33, 38, 43],
  5: [23, 28, 33, 38, 43],
  6: [36, 43, 48, 55, 60, 64],
  7: [35, 40, 45, 50, 55, 59, 64],
  8: [30, 35, 40, 45, 50, 55, 59, 64]
};
