(function () {
  "use strict";

  const DEFAULT_ACCENT = "#b86dff";

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  async function jsonRequest(path, body) {
    const response = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store"
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(payload?.error?.message || `Effects service returned HTTP ${response.status}`);
      error.code = payload?.error?.code || "effects_service_error";
      throw error;
    }
    return payload;
  }

  function clonePresentation(value) {
    return JSON.parse(JSON.stringify(value || {}));
  }

  function assetUrl(assetId) {
    return `/api/v1/effects/assets/${encodeURIComponent(assetId)}`;
  }

  // One 24-unit drawing per stored key. No icon fonts or theme-specific assets.
  const symbols = {
    none: ["Ei kuvaa", '<circle cx="12" cy="12" r="8.7"/><path d="M5.9 18.1 18.1 5.9"/>'],
    bolt: ["Salama", '<path d="M13.9 2 4.5 13.6h6.6l-1 8.4 9.4-11.6h-6.6Z" fill="currentColor" fill-opacity=".17"/>'],
    echo: ["Kaiku", '<circle cx="4" cy="12" r="1.7" fill="currentColor" stroke="none"/><path d="M8 8.2a5 5 0 0 1 0 7.6m4.2-10.2a8.6 8.6 0 0 1 0 12.8M16.4 3a12.3 12.3 0 0 1 0 18"/>'],
    filter: ["Suodin", '<path d="M3 5.5h8c3.4 0 3 12.8 7 12.8h3M3 18.3h1m3.3 0h1m3.3 0h1"/><circle cx="11" cy="5.5" r="2" fill="currentColor" stroke="none"/>'],
    grid: ["Ruudukko", '<rect x="3" y="3" width="7" height="7" rx="1.8"/><rect x="14" y="3" width="7" height="7" rx="1.8" fill="currentColor" fill-opacity=".35"/><rect x="3" y="14" width="7" height="7" rx="1.8"/><rect x="14" y="14" width="7" height="7" rx="1.8"/>'],
    orbit: ["Kierto", '<path d="M3.3 10a9 9 0 0 1 15.9-3.4L21 9m0-5v5h-5m4.7 5a9 9 0 0 1-15.9 3.4L3 15m5 0H3v5"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/>'],
    space: ["Avaruus", '<circle cx="12" cy="12" r="7.5"/><path d="M4.6 12.3C-6 22 17.4 14.8 21.9 8.3c1.8-2.6-1.6-2.2-4.4-1.5"/><path d="M4 3.5v2.8M2.6 4.9h2.8M20.2 18.8h.1"/>'],
    spark: ["Kipinä", '<path d="M10 3c1.3 6.7 2.5 8.1 8 9.5-5.5 1.4-6.7 2.8-8 9.5-1.3-6.7-2.5-8.1-8-9.5C7.5 11.1 8.7 9.7 10 3Z" fill="currentColor" fill-opacity=".14"/><path d="M18.5 2v5M16 4.5h5m-1.8 13.3v3.4m-1.7-1.7h3.4"/>'],
    wave: ["Aalto", '<path d="M2 12c2.4 0 2.5-7 5-7 4.6 0 5.4 14 10 14 2.5 0 2.6-7 5-7" stroke-width="2.25"/>']
  };

  function drawSymbol(key) {
    const id = Object.hasOwn(symbols, key) ? key : "spark";
    return `<svg class="rs-effect-symbol" data-effect-symbol="${id}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${symbols[id][1]}</svg>`;
  }

  class KatanaEffectsPage {
    static presentationVisual(visual, className, accent) {
      if (!visual) return accent
        ? `<span class="${escapeHtml(className)} effect-presentation-visual color-swatch" aria-hidden="true"></span>`
        : "";
      const asset = visual.kind === "asset" && visual.assetId && visual.available !== false;
      const symbol = drawSymbol(visual.kind === "builtin" ? visual.id : visual.fallback?.id);
      const image = asset ? `<img src="${assetUrl(visual.assetId)}" alt="" data-managed-effect-image>` : "";
      return `<span class="${escapeHtml(className)} effect-presentation-visual${asset ? " effect-managed-image" : ""}" aria-hidden="true">${image}${symbol}</span>`;
    }

    static bindImageFallback(root) {
      root.querySelectorAll("[data-managed-effect-image]").forEach(image => {
        if (image.dataset.fallbackBound) return;
        image.dataset.fallbackBound = "true";
        const fallback = () => {
          image.hidden = true;
          image.parentElement?.classList.add("is-missing");
        };
        if (image.complete && !image.naturalWidth) fallback();
        else image.addEventListener("error", fallback, { once: true });
      });
    }

    constructor(root, options = {}) {
      if (!(root instanceof HTMLElement)) throw new TypeError("Effects page root is required");
      this.root = root;
      this.onCatalogChange = options.onCatalogChange || (() => {});
      this.editorOnly = Boolean(options.editorOnly);
      this.onSelection = options.onSelection || (() => {});
      this.onToast = options.onToast || (() => {});
      this.deviceLabel = options.deviceLabel || "Prototype · simulated";
      this.catalog = null;
      this.selectedFamilyId = null;
      this.selectedIdentity = null;
      this.pendingPresentation = {};
      this.busy = false;
      this.error = "";
    }

    async load() {
      this.busy = true;
      this.error = "";
      this.render();
      try {
        this.setCatalog(await jsonRequest("/api/v1/effects"), this.selectedIdentity, { render: false });
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        this.busy = false;
        this.render();
      }
      return this.catalog;
    }

    setCatalog(catalog, preferredIdentity = null, options = {}) {
      this.catalog = catalog;
      const preferred = this.effect(preferredIdentity);
      const current = this.effect(this.selectedIdentity);
      const firstFamily = this.catalog?.families?.[0];
      const selected = preferred || current || firstFamily?.algorithms?.[0] || null;
      this.selectedFamilyId = selected?.familyId || firstFamily?.id || null;
      this.selectedIdentity = selected?.identity || null;
      this.pendingPresentation = clonePresentation(selected?.presentation);
      if (options.render !== false) this.render();
      return this;
    }

    effect(identity) {
      if (!identity || !this.catalog?.families) return null;
      for (const family of this.catalog.families) {
        const match = family.algorithms.find(effect => effect.identity === identity);
        if (match) return match;
      }
      return null;
    }

    selectedEffect() {
      return this.effect(this.selectedIdentity);
    }

    selectedFamily() {
      return this.catalog?.families?.find(family => family.id === this.selectedFamilyId) || null;
    }

    selectFamily(familyId) {
      const family = this.catalog?.families?.find(candidate => candidate.id === familyId);
      if (!family) return;
      this.selectedFamilyId = family.id;
      if (!family.algorithms.some(effect => effect.identity === this.selectedIdentity)) {
        this.selectEffect(family.algorithms[0]?.identity || null);
        return;
      }
      this.render();
    }

    selectEffect(identity) {
      const effect = this.effect(identity);
      if (!effect) return;
      this.selectedIdentity = effect.identity;
      this.selectedFamilyId = effect.familyId;
      this.pendingPresentation = clonePresentation(effect.presentation);
      this.error = "";
      this.render();
    }

    async save() {
      const effect = this.selectedEffect();
      if (!effect || this.busy) return;
      this.busy = true;
      this.error = "";
      this.render();
      try {
        const updated = await jsonRequest("/api/v1/effects/presentation", {
          identity: effect.identity,
          presentation: this.normalizedPendingPresentation()
        });
        this.replaceEffect(updated);
        this.pendingPresentation = clonePresentation(updated.presentation);
        this.onCatalogChange(this.catalog, updated);
        this.onToast(`${updated.canonicalName} presentation saved locally. Tone and amp state are unchanged.`);
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        this.busy = false;
        this.render();
      }
    }

    async reset() {
      const effect = this.selectedEffect();
      if (!effect || this.busy) return;
      this.busy = true;
      this.error = "";
      this.render();
      try {
        const updated = await jsonRequest("/api/v1/effects/presentation/reset", {
          identity: effect.identity
        });
        this.replaceEffect(updated);
        this.pendingPresentation = {};
        this.onCatalogChange(this.catalog, updated);
        this.onToast(`${updated.canonicalName} restored to canonical presentation.`);
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        this.busy = false;
        this.render();
      }
    }

    async importImage(file) {
      if (!file || this.busy) return;
      this.busy = true;
      this.error = "";
      this.render();
      try {
        const dataBase64 = await this.readBase64(file);
        const asset = await jsonRequest("/api/v1/effects/assets/import", {
          fileName: file.name,
          mimeType: file.type,
          dataBase64
        });
        this.pendingPresentation = {
          ...this.pendingPresentation,
          visual: { kind: "asset", assetId: asset.assetId, available: true }
        };
        this.onToast("Image copied into the managed local Effects library. Save to use it.");
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        this.busy = false;
        this.render();
      }
    }

    readBase64(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("The selected image could not be read"));
        reader.onload = () => {
          const result = String(reader.result || "");
          const separator = result.indexOf(",");
          if (separator === -1) reject(new Error("The selected image has an invalid data URL"));
          else resolve(result.slice(separator + 1));
        };
        reader.readAsDataURL(file);
      });
    }

    normalizedPendingPresentation() {
      const presentation = {};
      const customName = String(this.pendingPresentation.customName || "").trim();
      if (customName) presentation.customName = customName;
      if (this.pendingPresentation.accent) presentation.accent = this.pendingPresentation.accent;
      const visual = this.pendingPresentation.visual;
      if (visual?.kind === "builtin" && visual.id) {
        presentation.visual = { kind: "builtin", id: visual.id };
      } else if (visual?.kind === "asset" && visual.assetId) {
        presentation.visual = { kind: "asset", assetId: visual.assetId };
      }
      return presentation;
    }

    replaceEffect(updated) {
      const current = this.effect(updated.identity);
      if (!current) return;
      Object.keys(current).forEach(key => delete current[key]);
      Object.assign(current, updated);
      this.catalog.summary.customizedAlgorithms = this.catalog.families.reduce(
        (count, family) => count + family.algorithms.filter(effect => effect.customized).length,
        0
      );
    }

    render() {
      if (!this.catalog) {
        this.root.innerHTML = this.renderLoading();
        return;
      }
      const effect = this.selectedEffect();
      if (this.editorOnly) {
        this.root.innerHTML = effect ? this.renderEditor(effect) : "";
        this.bindEvents();
        return;
      }
      const family = this.selectedFamily();
      this.root.innerHTML = `
        <header class="effects-context-bar">
          <div>
            <span class="eyebrow">Katana Gen 3</span>
            <h1>Efektit</h1>
            <p>Anna efekteille omat nimet, värit ja kuvakkeet. Alkuperäinen BOSS-nimi näkyy aina rinnalla.</p>
          </div>
          <div class="effects-device-status" aria-label="Passive device status">
            <span class="connection simulated"><i></i>${escapeHtml(this.deviceLabel)}</span>
            <small>Ulkoasu ei vaikuta soundiin</small>
          </div>
        </header>
        <main class="effects-page-shell workbench">
          ${this.renderFamilyNavigation()}
          <section class="effects-browser" aria-label="Canonical effect browser">
            <header class="section-heading effects-browser-heading">
              <div>
                <span class="eyebrow">${escapeHtml(family?.coverage || "verified")}</span>
                <h2>${escapeHtml(family?.label || "Effects")}</h2>
              </div>
              <span class="effects-count instrument-label">${family?.algorithms?.length || 0} efektiä</span>
            </header>
            ${this.renderCatalogItems(family)}
          </section>
          ${effect ? this.renderEditor(effect) : ""}
        </main>`;
      this.bindEvents();
    }

    renderLoading() {
      return `<div class="effects-loading" role="status">
        <span class="eyebrow">Katana Gen 3</span>
        <strong>${this.busy ? "Ladataan efektejä…" : "Efektejä ei voitu ladata"}</strong>
        ${this.error ? `<p>${escapeHtml(this.error)}</p><button class="button button-subtle" type="button" data-effects-action="reload">Yritä uudelleen</button>` : ""}
      </div>`;
    }

    renderFamilyNavigation() {
      return `<nav class="effects-family-nav" aria-label="Effect families">
        ${this.catalog.families.map(family => `
          <button class="effects-family-button${family.id === this.selectedFamilyId ? " is-selected" : ""}" type="button" data-family-id="${escapeHtml(family.id)}" aria-pressed="${family.id === this.selectedFamilyId}">
            <strong>${escapeHtml(family.label)}</strong>
            <span>${family.algorithms.length}</span>
          </button>`).join("")}
      </nav>`;
    }

    renderCatalogItems(family) {
      if (!family) return "";
      return `<div class="effects-catalog-list" role="group">
        ${family.algorithms.map(effect => {
          const alias = effect.presentation?.customName;
          const visual = effect.presentation?.visual;
          const accent = effect.presentation?.accent;
          return `<button class="effects-catalog-item${effect.identity === this.selectedIdentity ? " is-selected" : ""}" type="button" data-effect-identity="${escapeHtml(effect.identity)}" aria-pressed="${effect.identity === this.selectedIdentity}" ${accent ? `style="--effect-custom-accent:${escapeHtml(accent)}"` : ""}>
            ${this.renderVisual(visual, accent, "effects-item-visual")}
            <span class="effects-item-identity">
              <strong translate="no">${alias ? escapeHtml(alias) : escapeHtml(effect.canonicalName)}</strong>
              ${alias ? `<span>${escapeHtml(effect.canonicalName)}</span>` : ""}
            </span>
          </button>`;
        }).join("")}
      </div>`;
    }

    renderEditor(effect) {
      const presentation = this.pendingPresentation;
      const customName = presentation.customName || "";
      const accent = presentation.accent || "";
      const visual = presentation.visual || null;
      return `<aside class="effects-editor" aria-labelledby="effectsEditorTitle" ${accent ? `style="--effect-custom-accent:${escapeHtml(accent)}"` : ""}>
        ${this.editorOnly ? `<div class="local-identity">
          <span class="local-symbol">${KatanaEffectsPage.presentationVisual(visual, "effect-heading-visual", accent)}</span>
          <strong id="effectsEditorTitle" translate="no">${escapeHtml(effect.canonicalName)}</strong>
          <span>Ulkoasu ei vaikuta soundiin</span>
        </div>` : `<button type="button" class="button back-catalog">Back to effects</button>
        <header class="effects-editor-heading stage-heading">
          <span class="eyebrow">Valittu efekti</span>
          <div class="stage-title-row">
            <div class="stage-name-group">
              <h1 translate="no" id="effectsEditorTitle">${escapeHtml(effect.canonicalName)}</h1>
              ${customName ? `<span class="stage-alias">“${escapeHtml(customName)}”</span>` : ""}
            </div>
          </div>
          <p>${escapeHtml(effect.summary || "Verified Boss algorithm.")}</p>
        </header>
        <details class="effects-canonical-facts"><summary>Technical details</summary>
          <dl>
            <div><dt>Ryhmä</dt><dd>${escapeHtml(effect.familyLabel)}</dd></div>
            <div><dt>Tunniste</dt><dd><code>${escapeHtml(effect.algorithmId)}</code></dd></div>
            <div><dt>Arvo</dt><dd><code>${escapeHtml(effect.nativeValue)}</code></dd></div>
            <div><dt>Käytettävyys</dt><dd>${escapeHtml(effect.availability.coverage)} · slots ${effect.availability.slots.map(escapeHtml).join(", ")}</dd></div>
          </dl>
        </details>`}
        <div class="parameter-groups">
          <section class="effects-editor-section parameter-section">
            <div class="parameter-section-title">Ulkoasu tässä Studiossa</div>
            <div class="control-grid">
              <div class="parameter-control effects-name-field">
                <div class="control-label-row"><label class="control-label" for="effectCustomName">Oma nimi</label><span class="instrument-label">Valinnainen</span></div>
                <input class="text-field" id="effectCustomName" type="text" maxlength="80" value="${escapeHtml(customName)}" placeholder="Alkuperäinen nimi säilyy">
              </div>
              <div class="parameter-control effects-accent-field">
                <div class="control-label-row"><span class="control-label">Korostusväri</span><span class="instrument-label">Kuvake</span></div>
                <label class="check-row">
                  <input id="effectAccentEnabled" type="checkbox" ${accent ? "checked" : ""}>
                  <span><strong>Käytä omaa väriä</strong><small>Laitteen merkkivalot säilyvät ennallaan.</small></span>
                </label>
                <input id="effectAccent" type="color" value="${escapeHtml(accent || DEFAULT_ACCENT)}" aria-label="Custom effect accent color" ${accent ? "" : "disabled"}>
              </div>
              ${this.renderIconOptions(visual)}
              <label class="effects-image-import parameter-control">
                <span class="control-label-row"><span class="control-label">Oma kuva</span><span class="instrument-label">PNG · JPEG · WebP</span></span>
                <input id="effectImageInput" type="file" accept="image/png,image/jpeg,image/webp">
                <small class="parameter-coverage-note">Kuva kopioidaan Studion omaan kansioon tällä Macilla.</small>
              </label>
            </div>
            ${this.error ? `<p class="effects-form-error parameter-coverage-note" role="alert"><strong>Could not save</strong>${escapeHtml(this.error)}</p>` : ""}
          </section>
          <div class="effects-editor-actions">
            ${this.editorOnly ? `<button class="button button-subtle" type="button" data-effects-action="cancel">Cancel</button>` : ""}
            <button class="button button-subtle" type="button" data-effects-action="reset" ${this.busy || !effect.customized ? "disabled" : ""}>Palauta alkuperäinen</button>
            <button class="button button-primary" type="button" data-effects-action="save" ${this.busy ? "disabled" : ""}>${this.busy ? "Tallennetaan…" : "Tallenna ulkoasu"}</button>
          </div>
          ${this.editorOnly ? "" : this.renderSurfacePreviews(effect, presentation)}
        </div>
      </aside>`;
    }

    renderIconOptions(visual) {
      const selectedIcon = visual?.kind === "builtin" ? visual.id : visual ? null : "none";
      const keys = ["none", ...this.catalog.builtInIcons.filter(id => id !== "none" && Object.hasOwn(symbols, id))];
      return `<fieldset class="effects-icon-fieldset parameter-control">
        <legend class="control-label">Kuvake</legend>
        <div class="effects-icon-options">
          ${keys.map(id => `<label>
            <input type="radio" name="effectVisual" value="${id}" ${selectedIcon === id ? "checked" : ""}>
            <span class="rs-icon-choice">${drawSymbol(id)}${symbols[id][0]}</span>
          </label>`).join("")}
        </div>
      </fieldset>`;
    }

    renderSurfacePreviews(effect, presentation) {
      const alias = presentation.customName;
      const accent = presentation.accent;
      const visual = presentation.visual;
      const style = accent ? `style="--effect-custom-accent:${escapeHtml(accent)}"` : "";
      return `<section class="effects-previews parameter-section" ${style}>
        <div class="parameter-section-title">Appearance preview</div>
        <div class="effects-preview-grid">
          <article class="effects-preview-surface effects-preview-chooser">
            <span class="eyebrow">Effect picker</span>
            <div class="algorithm-option is-selected">
              ${this.renderVisual(visual, accent, "algorithm-option-mark")}
              <span class="option-label" translate="no"><strong>${escapeHtml(effect.canonicalName)}</strong>${alias ? `<small>${escapeHtml(alias)}</small>` : ""}</span>
            </div>
          </article>
          <article class="effects-preview-surface effects-preview-chain">
            <span class="eyebrow">Signal chain</span>
            <div class="stage-node effect-preview-stage">
              <span class="stage-status"><span>${escapeHtml(effect.familyLabel)}</span></span>
              <strong class="chain-name" translate="no">${KatanaEffectsPage.presentationVisual(visual, "chain-symbol", accent)}<span>${escapeHtml(alias || effect.canonicalName)}</span></strong>
            </div>
          </article>
          <article class="effects-preview-surface effects-preview-heading">
            <span class="eyebrow">Editor</span>
            <div class="stage-title-row effect-preview-title">
              ${this.renderVisual(visual, accent, "effect-heading-visual")}
              <div class="stage-name-group">
                <h4 translate="no">${escapeHtml(effect.canonicalName)}</h4>
                ${alias ? `<span class="stage-alias" translate="no">${escapeHtml(alias)}</span>` : ""}
              </div>
            </div>
          </article>
        </div>
      </section>`;
    }

    renderVisual(visual, accent, className) {
      if (visual || accent) return KatanaEffectsPage.presentationVisual(visual, className, accent);
      // Keep the text column aligned without assigning an icon to a plain effect.
      return className === "effect-heading-visual" ? "" :
        `<span class="${escapeHtml(className)} rs-effect-empty" aria-hidden="true"></span>`;
    }

    bindEvents() {
      this.root.querySelector(".back-catalog")?.addEventListener("click", () => {
        this.root.querySelector(".effects-catalog-item.is-selected")?.focus();
      });
      this.root.querySelectorAll("[data-family-id]").forEach(button => {
        button.addEventListener("click", () => {
          this.selectFamily(button.dataset.familyId);
          this.onSelection();
          const active = this.root.querySelector(".effects-family-button.is-selected");
          active?.focus({preventScroll:true});
          active?.scrollIntoView({block:"nearest",inline:"nearest"});
        });
      });
      this.root.querySelectorAll("[data-effect-identity]").forEach(button => {
        button.addEventListener("click", () => {
          this.selectEffect(button.dataset.effectIdentity);
          this.onSelection();
          if (window.matchMedia("(max-width: 1180px)").matches) {
            const editor = this.root.querySelector("#effectsEditorTitle");
            editor.tabIndex = -1;
            editor.focus({ preventScroll: true });
            editor.scrollIntoView({block:"start"});
          } else this.root.querySelector(".effects-catalog-item.is-selected")?.focus({preventScroll:true});
        });
      });
      this.root.querySelector('[data-effects-action="save"]')?.addEventListener("click", () => this.save());
      this.root.querySelector('[data-effects-action="reset"]')?.addEventListener("click", () => this.reset());
      this.root.querySelector('[data-effects-action="reload"]')?.addEventListener("click", () => this.load());
      this.root.querySelector("#effectCustomName")?.addEventListener("input", event => {
        this.pendingPresentation.customName = event.target.value;
        this.renderPreviewOnly();
      });
      this.root.querySelector("#effectAccentEnabled")?.addEventListener("change", event => {
        if (event.target.checked) this.pendingPresentation.accent = this.root.querySelector("#effectAccent").value || DEFAULT_ACCENT;
        else delete this.pendingPresentation.accent;
        this.render();
        this.root.querySelector("#effectAccentEnabled")?.focus({preventScroll:true});
      });
      this.root.querySelector("#effectAccent")?.addEventListener("input", event => {
        this.pendingPresentation.accent = event.target.value;
        this.renderPreviewOnly();
      });
      this.root.querySelectorAll('input[name="effectVisual"]').forEach(input => {
        input.addEventListener("change", event => {
          if (!event.target.checked) return;
          if (event.target.value === "none") delete this.pendingPresentation.visual;
          else this.pendingPresentation.visual = { kind: "builtin", id: event.target.value };
          // Keep the native radio group mounted for arrow keys and focus.
          this.renderPreviewOnly();
        });
      });
      this.root.querySelector("#effectImageInput")?.addEventListener("change", event => {
        this.importImage(event.target.files?.[0]);
      });
      KatanaEffectsPage.bindImageFallback(this.root);
    }

    renderPreviewOnly() {
      const preview = this.root.querySelector(".effects-previews");
      const effect = this.selectedEffect();
      if (!effect) return;
      if (this.editorOnly) {
        const sample = this.root.querySelector(".local-symbol");
        if (sample) {
          const {visual,accent} = this.pendingPresentation;
          sample.style.setProperty("--effect-custom-accent",accent || "");
          sample.innerHTML = KatanaEffectsPage.presentationVisual(visual, "effect-heading-visual",accent);
        }
        return;
      }
      if (!preview) return;
      const replacement = document.createElement("div");
      replacement.innerHTML = this.renderSurfacePreviews(effect, this.pendingPresentation);
      preview.replaceWith(replacement.firstElementChild);
      KatanaEffectsPage.bindImageFallback(this.root);
    }
  }

  window.KatanaEffectsPage = KatanaEffectsPage;
})();
