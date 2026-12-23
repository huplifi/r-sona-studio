/* Each local workspace owns a catalog. Dynamic nodes keep their original
   message in a WeakMap, so a language change does not recreate controls. */
(() => {
  "use strict";
  const languages = Object.freeze({en:"English", fi:"Suomi"});
  const storageKey = "rs.lang";
  const catalog = new Map(), patterns = [], rendered = new WeakMap();
  const valid = value => Object.hasOwn(languages,value);
  const normalize = value => value.trim().replace(/\s+/gu," ");
  let lang = "en";
  try {
    const saved = localStorage.getItem(storageKey);
    if (valid(saved)) lang = saved;
  } catch { /* Continue without browser storage. */ }
  document.documentElement.lang = lang;
  const attributes = ["title","alt","aria-label","placeholder","aria-valuetext","aria-description"];
  const ignore = 'script,style,pre,code,textarea,[translate="no"],[contenteditable="true"]';

  function t(value, locale=lang) {
    if (!value || typeof value !== "string") return value;
    const key = normalize(value);
    if (!key) return value;
    const exact = catalog.get(key);
    let result = exact?.[locale];
    if (!exact) {
      for (const [pattern,translations] of patterns) {
        pattern.lastIndex = 0;
        if (!pattern.test(key)) continue;
        const replace = translations[locale];
        if (replace!=null) result = key.replace(pattern, replace);
        break;
      }
    }
    return result == null || result === key ? value : value.replace(/\S[\s\S]*\S|\S/u, () => result);
  }

  function apply(node, attribute) {
    const value = attribute ? node.getAttribute(attribute) : node.data;
    let entries = rendered.get(node);
    const previous = entries?.get(attribute);
    const original = previous?.output === value ? previous.original : value;
    if (!original) { entries?.delete(attribute); return; }
    const output = t(original);
    if (original !== output || previous) {
      if (!entries) rendered.set(node, entries = new Map());
      entries.set(attribute, {original,output});
    }
    if (value === output) return;
    if (attribute) node.setAttribute(attribute,output);
    else {
      const parent = node.parentElement;
      // An option without a value otherwise changes its identity with its label.
      if (parent?.tagName === "OPTION" && !parent.hasAttribute("value")) parent.value = parent.value;
      node.data = output;
    }
  }

  function translate(root) {
    if (!root?.isConnected) return;
    const owner = root.nodeType === 3 ? root.parentElement : root;
    if (owner?.closest?.(ignore)) return;
    function visit(node) {
      if (node.nodeType === 3) {
        if (node.data.trim() || rendered.has(node)) apply(node,null);
        return;
      }
      if (node.nodeType !== 1 || node.matches(ignore)) return;
      for (const attr of attributes) if (node.hasAttribute(attr)) apply(node,attr);
      for (let child=node.firstChild; child; child=child.nextSibling) visit(child);
    }
    visit(root);
  }

  const observer = new MutationObserver(changes => {
    const pending = new Set();
    for (const change of changes) {
      if (change.type === "childList") {
        for (const node of change.addedNodes) pending.add(node);
      } else if (change.type === "attributes") {
        if (!change.target.closest(ignore)) apply(change.target,change.attributeName);
      } else pending.add(change.target);
    }
    for (const node of pending) {
      if (!pending.has(node.parentNode)) translate(node);
    }
  });

  function use(code, persist=true) {
    if (!valid(code)) return;
    if (persist) {
      try { localStorage.setItem(storageKey,code); } catch { /* Use same-origin frame messages. */ }
    }
    if (lang !== code) {
      lang = code;
      document.documentElement.lang = code;
      translate(document.documentElement);
      window.dispatchEvent(new CustomEvent("rs-language",{detail:{lang}}));
    }
    if (window === window.parent) {
      document.querySelectorAll("iframe").forEach(frame =>
        frame.contentWindow?.postMessage({type:"rs-language",lang:code},location.origin));
    }
  }
  window.RS = Object.freeze({
    languages, get lang() {return lang;}, t, use, translate,
    register(entries) {
      for (const [key,translations] of Object.entries(entries)) catalog.set(normalize(key),translations);
      if (document.readyState !== "loading") translate(document.documentElement);
    },
    registerPatterns(list) {
      for (const [regex,en,fi] of list) {
        patterns.push([regex,en && typeof en === "object" ? en : {en,fi}]);
      }
      if (document.readyState !== "loading") translate(document.documentElement);
    }
  });
  window.addEventListener("storage",e=>{ if (e.key===storageKey) use(e.newValue||"en",false); });
  window.addEventListener("message",e=>{
    if (window!==parent && e.origin===location.origin && e.source===parent && e.data?.type==="rs-language")
      use(e.data.lang,false);
  });
  document.addEventListener("DOMContentLoaded",()=>{
    translate(document.documentElement);
    observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:attributes});
  },{once:true});
})();
