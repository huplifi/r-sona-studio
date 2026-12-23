/* The device page reads the service snapshot. The editor owns the USB lifecycle. */
(() => {
  "use strict";
  const page = document.getElementById("devicePage");
  const connect = page?.querySelector("#startConnect");
  if (!connect) return;

  page.setAttribute("aria-labelledby", "devicePanelTitle");
  page.insertAdjacentHTML("beforeend", `
    <header class="dp-heading">
      <h1 id="devicePanelTitle">Laite</h1>
      <button type="button" class="button" data-device-settings aria-haspopup="dialog">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 21h8M12 18v3M6 9h12M6 13h7"/></svg>
        Näyttöasetukset
      </button>
    </header>
    <div class="dp-connection">
      <svg class="dp-amp" viewBox="0 0 150 122" aria-hidden="true">
        <path d="M49 15v-4q0-5 5-5h42q5 0 5 5v4M15 111v5h15v-5m90 0v5h15v-5"/>
        <rect x="6" y="15" width="138" height="96" rx="6"/>
        <rect x="13" y="22" width="124" height="15" rx="2"/>
        <path d="M14 44h122v60H14zM22 30h1m8 0h1m8 0h1m8 0h1m8 0h1m8 0h1m8 0h1m8 0h1m8 0h1m8 0h1m8 0h1"/>
        <path class="dp-lamp" d="M125 30h3"/>
        <path class="dp-mesh" d="M20 50h110M20 56h110M20 62h110M20 68h110M20 74h110M20 80h110M20 86h110M20 92h110M20 98h110"/>
      </svg>
      <div class="dp-connection-copy">
        <div class="dp-status" role="status" data-connection>Luetaan yhteystilaa…</div>
        <h2>Katana Gen 3</h2>
        <p data-guidance></p>
      </div>
      <div class="dp-actions">
        <button type="button" class="button" id="deviceDisconnect" disabled hidden>Katkaise yhteys</button>
      </div>
    </div>
    <p class="dp-warning" role="alert" data-problem hidden></p>
    <p class="dp-warning" role="status" data-lock hidden></p>
    <dl class="dp-facts">
      <div><dt>Vahvistimen soundi</dt><dd data-live>—</dd><dd data-observed></dd></div>
      <div><dt>Esikuuntelu</dt><dd data-preview>—</dd><dd data-preview-note></dd></div>
      <div><dt>Kanavamuisti</dt><dd data-memory>—</dd><dd data-memory-note></dd></div>
    </dl>
    <details class="dp-identity" hidden>
      <summary>Laitetunnus ja USB-portit</summary>
      <code data-identity></code>
    </details>
    <section class="dp-backups" aria-labelledby="deviceBackupsTitle">
      <div class="dp-subheading">
        <h2 id="deviceBackupsTitle">Kanavien varmuuskopiot</h2>
        <span data-count></span>
      </div>
      <p data-backup-note></p>
      <div data-current-backup></div>
      <details class="dp-history" hidden>
        <summary>Kaikki varmuuskopiot</summary>
        <div data-history role="status"></div>
      </details>
    </section>
    <footer class="dp-footer">
      <button type="button" class="button" data-check>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 5v6h-6M4 19v-6h6M20 11a8 8 0 0 0-14-4M4 13a8 8 0 0 0 14 4"/></svg>
        Tarkista tila
      </button>
      <span data-checked role="status"></span>
    </footer>
  `);

  const get = selector => page.querySelector(selector);
  const text = (selector, value = "") => { get(selector).textContent = value; };
  const disconnect = get("#deviceDisconnect");
  const history = get(".dp-history");
  const check = get("[data-check]");
  get(".dp-actions").prepend(connect);

  const transactionLabels = {
    idle: "Ei käynnissä", active: "Käynnissä", prepared: "Valmisteltu",
    updating: "Päivittyy", recovery_pending: "Palautus kesken", conflict: "Ristiriita",
    applied: "Otettu käyttöön", recovered: "Palautettu", unknown: "Tila epäselvä"
  };
  const writeLabels = {
    "backup-complete": "Varmuuskopio luotu", "write-pending": "Tallennus kesken",
    "write-acknowledged": "Vahvistin kuittasi tallennuksen", verified: "Tallennus tarkistettu",
    conflict: "Tarkistuksessa ristiriita", unknown: "Tulos epäselvä"
  };

  function tell(selector, message = "") {
    text(selector, message);
    get(selector).hidden = !message;
  }

  function timestamp(value) {
    const date = new Date(value);
    return value && Number.isFinite(date.getTime())
      ? date.toLocaleString("fi-FI", {dateStyle:"short", timeStyle:"short"}) : "";
  }

  async function readDevice(path) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch("/api/v1/device/" + path, {cache:"no-store", signal:controller.signal});
      if (!response.ok) throw new Error("Tietoja ei saatu.");
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  function element(tag, value) {
    const node = document.createElement(tag);
    node.textContent = value;
    return node;
  }

  function backupItem(entry) {
    const row = document.createElement("article");
    row.className = "dp-backup-row";
    const caption = [entry.source?.label, entry.destination?.label].filter(Boolean).join(" → ");
    const status = Object.hasOwn(writeLabels, entry.status) ? writeLabels[entry.status] : "Tarkista tallennuksen tila";
    row.append(element("strong", caption || "Kanavatieto puuttuu"),
      element("span", [timestamp(entry.capturedAtUtc),status,entry.acknowledged && "Käsittely kuitattu"].filter(Boolean).join(" · ")));
    if (entry.deviceIdentity) row.append(element("code", entry.deviceIdentity));
    if (entry.error) row.append(element("p", entry.error));
    if (entry.backupPath) {
      const line = document.createElement("div");
      line.className = "dp-path";
      const code = element("code", entry.backupPath);
      const copy = element("button", "Kopioi polku");
      copy.type = "button";
      copy.className = "button";
      copy.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(code.textContent);
          copy.textContent = "Kopioitu";
          setTimeout(() => { copy.textContent = "Kopioi polku"; }, 2000);
        } catch {
          const range = document.createRange();
          range.selectNodeContents(code);
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          copy.textContent = "Polku valittu";
        }
      });
      line.append(code, copy);
      row.append(line);
    }
    return row;
  }

  let historyRead = 0;
  async function loadHistory() {
    const token = ++historyRead;
    if (!history.open || history.hidden) return;
    text("[data-history]", "Haetaan varmuuskopioita…");
    try {
      const result = await readDevice("channel-write-history");
      if (token !== historyRead) return;
      if (!Array.isArray(result.entries)) throw new Error("Puuttuva historia");
      get("[data-history]").replaceChildren(...result.entries.map(backupItem));
      if (!result.entries.length) text("[data-history]", "Ei varmuuskopioita.");
    } catch {
      if (token === historyRead) text("[data-history]", "Historiatietoja ei saatu. Kokeile tarkistaa tila uudelleen.");
    }
  }

  function backups(write) {
    historyRead++;
    const count = write?.historyCount;
    const valid = Number.isInteger(count) && count >= 0;
    text("[data-count]", valid && count ? count + (count === 1 ? " kopio" : " kopiota") : "");
    history.hidden = !valid || count < 2;
    if (history.hidden) history.open = false;
    get("[data-history]").replaceChildren();
    get("[data-current-backup]").replaceChildren();
    if (!valid) {
      text("[data-backup-note]", "Varmuuskopioiden tilaa ei voitu tarkistaa.");
    } else if (!count) {
      text("[data-backup-note]", "Ei vielä paikallisia varmuuskopioita. Studio ottaa kohdekanavan nykyisen soundin talteen ennen kanavalle tallennusta.");
    } else {
      let description = "Viimeisin varmuuskopio sisältää kohdekanavan soundin ennen tallennusta.";
      if (write.unresolvedCount === 1) description = "Yksi kanavatallennus vaatii tarkistuksen. Alla näkyvät sen tiedot.";
      if (write.unresolvedCount > 1) description = `Tarkistettavia tallennuksia on ${write.unresolvedCount}. Alla näkyy viimeisin niistä.`;
      text("[data-backup-note]", description);
      get("[data-current-backup]").append(backupItem(write));
      if (history.open) loadHistory();
    }
  }

  let request = 0;
  let disconnecting = false;
  function showState(data) {
    const {transport, transaction, persistentWrite:write, session} = data;
    if (typeof transport?.connected !== "boolean" || typeof transaction?.writesLocked !== "boolean"
        || typeof write?.writesLocked !== "boolean") throw new Error("Puutteellinen laitetila");
    const online = transport.connected;
    const preview = transaction.state === "active";
    const locked = transaction.writesLocked || write.writesLocked || preview;
    const live = online && session?.ampLive;
    const sessionTime = timestamp(live?.observedAtUtc);
    page.dataset.usb = online ? "online" : "offline";
    text("[data-connection]", online ? "USB-yhteys avattu" : "Ei yhteyttä vahvistimeen");
    text("[data-guidance]", online
      ? "Päivitä vahvistimen tiedot, jos olet vaihtanut soundia laitteesta."
      : "Kytke Katana USB-kaapelilla ja sulje BOSS Tone Studio ennen yhdistämistä.");
    disconnect.hidden = !online;
    disconnect.disabled = !online || locked || disconnecting;
    const blockers = [];
    if (transaction.writesLocked || preview) blockers.push(preview
      ? "Päätä esikuuntelu Vahvistin-näkymässä ennen yhteyden katkaisua."
      : "Tarkista esikuuntelun palautus Vahvistin-näkymässä.");
    if (write.writesLocked) blockers.push("Tarkista keskeneräinen kanavatallennus ja varmuuskopio ennen uutta tallennusta tai yhteyden katkaisua.");
    tell("[data-lock]", blockers.join(" "));
    text("[data-live]", live ? [live.location,live.document?.toneName].filter(Boolean).join(" · ") || "Luettu" : online ? "Ei vielä luettu" : "Ei yhteyttä");
    text("[data-observed]", live ? (sessionTime ? "Luettu " + sessionTime : "Viimeisin luettu tieto") : "Luonnosta voi muokata paikallisesti.");
    text("[data-preview]", Object.hasOwn(transactionLabels, transaction.state) ? transactionLabels[transaction.state] : "Tila epäselvä");
    text("[data-preview-note]", transaction.writesLocked && !preview
      ? "Tarkistus tarvitaan." : "Esikuuntelu ei tallenna kanavalle.");
    text("[data-memory]", locked ? "Tallennus lukittu" : !online ? "Ei yhteyttä"
      : transport.persistentWritesAvailable ? "Käytettävissä" : "Ei käytettävissä");
    text("[data-memory-note]", write.writesLocked ? "Edellinen tallennus vaatii tarkistuksen."
      : preview ? "Päätä esikuuntelu ensin." : "Kanavalle tallennus vahvistetaan erikseen.");
    get(".dp-identity").hidden = !online || !session?.deviceIdentity;
    text("[data-identity]", online ? session?.deviceIdentity || "" : "");
    backups(write);
    text("[data-checked]", "Tila tarkistettu " + new Date().toLocaleTimeString("fi-FI"));
  }

  async function refreshDevicePanel(message = "") {
    const token = ++request;
    check.disabled = true;
    disconnect.disabled = true;
    tell("[data-problem]", message);
    try {
      const snapshot = await readDevice("session");
      if (token === request) showState(snapshot);
    } catch {
      if (token !== request) return;
      page.dataset.usb = "unknown";
      text("[data-connection]", "Yhteystilaa ei voitu tarkistaa");
      text("[data-guidance]", "Tarkista, että Studion paikallinen palvelu on käynnissä.");
      disconnect.hidden = true;
      get(".dp-identity").hidden = true;
      tell("[data-lock]");
      ["live","preview","memory"].forEach(name => text("[data-" + name + "]", "Ei tietoa"));
      ["observed","preview-note","memory-note","checked","identity"].forEach(name => text("[data-" + name + "]"));
      backups(null);
    } finally {
      if (token === request) check.disabled = false;
    }
  }

  disconnect.addEventListener("click", async () => {
    if (disconnect.disabled || disconnect.hidden || disconnecting) return;
    disconnecting = true;
    disconnect.disabled = true;
    let message = "";
    try {
      await window.disconnectStudioAmp();
    } catch (error) {
      message = "Yhteyden katkaisu epäonnistui. " + (error?.message || "");
    } finally {
      disconnecting = false;
      await refreshDevicePanel(message);
    }
  });
  get("[data-device-settings]").addEventListener("click", () => document.getElementById("settingsButton").click());
  check.addEventListener("click", () => refreshDevicePanel());
  history.addEventListener("toggle", loadHistory);
  window.refreshDevicePanel = refreshDevicePanel;
})();
