export const SCALES = {
  "Major (Ionian)": {
    intervals: [0, 2, 4, 5, 7, 9, 11],
    summary: "Jooninen asteikko eli duuri on hyvä lähtökohta sävelvälien opetteluun.",
    movement: "Soita selkeä melodia ja päätä se perusääneen.",
    progressions: ["I-IV-V", "I-vi-IV-V", "I-V-vi-IV", "I-IV-vi-V", "vi-IV-I-V", "I-V-IV", "I-ii-IV-V", "I-bVII-IV"]
  },
  Dorian: {
    intervals: [0, 2, 3, 5, 7, 9, 10],
    summary: "Doorisessa asteikossa on molliterssi ja suuri seksti.",
    movement: "Kokeile ensimmäisen asteen mollista neljännen asteen duuriin.",
    progressions: ["i-IV", "i-v-bVII-IV", "i-bVII-IV", "i-IV-bVII-i", "i-bIII-IV-i", "i-v-IV-bVII", "i-IV-i-bVII", "i-bVII-bIII-IV"]
  },
  Phrygian: {
    intervals: [0, 1, 3, 5, 7, 8, 10],
    summary: "Fryygisessä asteikossa pieni sekunti on vain yhden nauhan päässä perusäänestä.",
    movement: "Anna vapaan kielen soida ja hankaa sitä vasten viereistä säveltä.",
    progressions: ["i-bII", "i-bII-bVII", "i-bII-v", "i-bII-i-bVII", "i-bVII-bII-i", "i-bII-bVI-v", "i-bII-bIII-bII", "i-bII-v-i"]
  },
  Lydian: {
    intervals: [0, 2, 4, 6, 7, 9, 11],
    summary: "Lyydinen asteikko on duuri, jonka neljäs sävel on korotettu.",
    movement: "Pidä perusääni paikallaan ja kokeile sen yllä ylinousevaa kvarttia.",
    progressions: ["I-II", "I-V-II", "I-II-V", "I-II-I-V", "I-V-vi-II", "I-II-iii-II", "I-V-II-I", "I-II-V-I"]
  },
  Mixolydian: {
    intervals: [0, 2, 4, 5, 7, 9, 10],
    summary: "Miksolyydinen asteikko on duuri, jonka seitsemäs sävel on alennettu.",
    movement: "Kokeile riffissä kulkua ♭VII–IV.",
    progressions: ["I-bVII-IV", "I-v-bVII", "I-IV-bVII", "I-bVII-IV-I", "I-v-IV-bVII", "I-bVII-vi-IV", "I-IV-v-bVII", "I-bVII-I-IV"]
  },
  "Natural minor": {
    intervals: [0, 2, 3, 5, 7, 8, 10],
    summary: "Luonnollisen mollin tunnistaa pienestä terssistä, sekstistä ja septimistä.",
    movement: "Kokeile ♭6:n ja ♭7:n kautta takaisin perusääneen.",
    progressions: ["i-bVI-bVII", "i-iv-v", "i-bVII-bVI", "i-bVI-bIII-bVII", "i-bVII-iv-i", "i-iv-bVI-v", "i-bIII-bVII-iv", "i-bVI-bVII-i"]
  },
  Locrian: {
    intervals: [0, 1, 3, 5, 6, 8, 10],
    summary: "Lokrisessa asteikossa on pieni sekunti ja vähennetty kvintti.",
    movement: "Kuuntele tritonuksen jännitettä perusääntä vasten.",
    progressions: ["i°-bII", "i°-bII-bVII", "R-b2-b5 riffs", "i°-bII-bV-bII", "i°-bVII-bII-i°", "R-b2-b5-b6", "i°-bII-iv-bII", "R-b5-b2-R"]
  },
  "Harmonic minor": {
    intervals: [0, 2, 3, 5, 7, 8, 11],
    summary: "Harmonisessa mollissa seitsemäs sävel on korotettu.",
    movement: "Liiku kuudennelta asteelta seitsemännelle kolmen nauhan verran ja siitä vielä yksi nauha perusääneen.",
    progressions: ["i-iv-V", "i-bVI-V", "i-V-i", "i-bVI-iv-V", "i-iv-bVI-V", "i-V-bVI-iv", "i-bVII-V-i", "i-iv-V-i"]
  },
  "Phrygian dominant": {
    intervals: [0, 1, 4, 5, 7, 8, 10],
    summary: "Fryygisen dominantin suuri terssi erottaa sen tavallisesta fryygisestä asteikosta.",
    movement: "Nosta pienestä sekunnista kolme nauhaa suureen terssiin.",
    progressions: ["I-bII", "I-bVII-bII", "I-bII-vii", "I-bII-I-bVII", "I-bVII-bVI-bII", "I-bII-vii-I", "I-v-bII-I", "I-bII-bVII-I"]
  },
  "Hungarian minor": {
    intervals: [0, 2, 3, 6, 7, 8, 11],
    summary: "Unkarilaisessa mollissa on ylinouseva kvartti ja suuri septimi.",
    movement: "Asteikossa on kaksi kolmen nauhan hyppyä. Soita ne ensin hitaasti.",
    progressions: ["i-II", "i-V", "i-bVI-V", "i-II-i-V", "i-bVI-V-i", "i-V-bVI-II", "i-iv-V-i", "i-II-V-i"]
  },
  "Double harmonic major": {
    intervals: [0, 1, 4, 5, 7, 8, 11],
    summary: "Kaksoisharmonisessa duurissa ovat pieni sekunti, pieni seksti ja suuri septimi.",
    movement: "Kokeile pienen sekunnin ja suuren terssin välistä hyppyä.",
    progressions: ["I-bII", "I-bVI-V", "I-bII-I", "I-bII-bVI-V", "I-V-bVI-bII", "I-bII-V-I", "I-bVI-bII-I", "I-bII-I-V"]
  },
  "Minor pentatonic": {
    intervals: [0, 3, 5, 7, 10],
    summary: "Pentatoninen molliasteikko sisältää viisi säveltä.",
    movement: "Harjoittele lyhyitä fraaseja. Lisää halutessasi väliin vähennetty kvintti.",
    progressions: ["riffin sävelet", "i-bVII", "i-bIII-bVII", "i-bIII-IV-bVII", "i-bVII-bIII-i", "i-IV-bVII-i"]
  },
  Blues: {
    intervals: [0, 3, 5, 6, 7, 10],
    summary: "Bluesasteikkoon saa sävelet lisäämällä pentatoniseen molliin tritonuksen.",
    movement: "Käytä tritonusta kvartin ja kvintin välisenä kulkusävelenä.",
    progressions: ["riffin sävelet", "i-bIII-IV", "i-bV-IV", "i-bIII-bV-IV", "i-IV-bV-i", "i-bVII-bV-IV"]
  },
  Chromatic: {
    intervals: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    summary: "Kromaattiseen asteikkoon kuuluvat kaikki kaksitoista säveltä.",
    movement: "Harjoittele siirtymistä nauha kerrallaan ylös ja alas.",
    progressions: ["kaikki sävelet", "ei yhtä perussäveltä", "kokeile kulkusäveliä"]
  }
};
