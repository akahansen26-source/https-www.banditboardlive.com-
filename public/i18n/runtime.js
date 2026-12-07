/* BanditBoard Live – sprog.
 * Siden er skrevet på dansk. Vælges et andet sprog, oversætter dette lag teksten på siden
 * (også tekst der kommer til senere) ud fra /i18n/<sprog>.json. Mangler en oversættelse,
 * står den danske tekst bare – intet går i stykker.
 */
(function () {
  "use strict";
  var LANGS = [
    { code: "da", name: "Dansk", flag: "🇩🇰" },
    { code: "en", name: "English", flag: "🇬🇧" },
    { code: "sv", name: "Svenska", flag: "🇸🇪" },
    { code: "nb", name: "Norsk", flag: "🇳🇴" },
    { code: "de", name: "Deutsch", flag: "🇩🇪" },
    { code: "fi", name: "Suomi", flag: "🇫🇮" },
    { code: "nl", name: "Nederlands", flag: "🇳🇱" },
    { code: "pl", name: "Polski", flag: "🇵🇱" },
  ];
  var VERSION = "30";
  var KEY = "bb-lang";
  var codes = LANGS.map(function (l) { return l.code; });

  function readLang() {
    var v = "";
    try { v = new URLSearchParams(location.search).get("lang") || ""; } catch (e) {}
    if (codes.indexOf(v) < 0) { try { v = localStorage.getItem(KEY) || ""; } catch (e) {} }
    if (codes.indexOf(v) < 0) { var m = /(?:^|;\s*)bb-lang=([a-z]+)/.exec(document.cookie); v = m ? m[1] : ""; }
    if (codes.indexOf(v) < 0) {
      var nav = (navigator.languages || [navigator.language || "da"]).map(function (x) { return String(x).toLowerCase(); });
      for (var i = 0; i < nav.length && codes.indexOf(v) < 0; i++) {
        var base = nav[i].split("-")[0];
        if (base === "no" || base === "nn") base = "nb";
        if (codes.indexOf(base) >= 0) v = base;
      }
    }
    return codes.indexOf(v) >= 0 ? v : "en";
  }

  var lang = readLang();
  var api = {
    langs: LANGS,
    lang: lang,
    setLang: function (code) {
      if (codes.indexOf(code) < 0) return;
      try { localStorage.setItem(KEY, code); } catch (e) {}
      document.cookie = "bb-lang=" + code + ";path=/;max-age=31536000;samesite=lax";
      location.reload();
    },
    t: function (s) { return s; },
    start: function () {},
    ready: false,
  };
  window.bbI18n = api;
  try { document.documentElement.lang = lang === "nb" ? "no" : lang; } catch (e) {}
  // Skjul siden et øjeblik, så man ikke ser dansk blinke – højst 2,5 sekunder.
  // Vi oversætter selv. Chromes/Googles sideoversættelse pakker tekst ind i egne elementer,
  // og så går React i stykker ("removeChild … not a child"). Slå den fra, og gør React robust.
  try {
    document.documentElement.setAttribute("translate", "no");
    document.documentElement.classList.add("notranslate");
    if (!document.querySelector('meta[name="google"]')) {
      var gm = document.createElement("meta"); gm.name = "google"; gm.content = "notranslate";
      document.head.appendChild(gm);
    }
  } catch (e) {}
  if (typeof Node === "function" && Node.prototype && !Node.prototype.__bbSafe) {
    Node.prototype.__bbSafe = true;
    var origRemove = Node.prototype.removeChild;
    Node.prototype.removeChild = function (child) {
      if (child && child.parentNode !== this) {
        if (child.parentNode) return origRemove.call(child.parentNode, child);
        return child;
      }
      return origRemove.apply(this, arguments);
    };
    var origInsert = Node.prototype.insertBefore;
    Node.prototype.insertBefore = function (node, ref) {
      if (ref && ref.parentNode !== this) return this.appendChild(node);
      return origInsert.apply(this, arguments);
    };
  }

  var style = document.createElement("style");
  style.textContent = "html.bb-i18n-wait body{visibility:hidden}";
  document.head.appendChild(style);
  // Dansk er sidens eget sprog – der oversættes kun få ting (fx regelkilder), så intet skjules.
  if (lang !== "da") document.documentElement.classList.add("bb-i18n-wait");
  var reveal = function () { document.documentElement.classList.remove("bb-i18n-wait"); };
  setTimeout(reveal, 2500);

  var dict = null, patterns = [], keysByLen = [], cache = new Map(), started = false, wantStart = false;
  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, CODE: 1, PRE: 1, NOSCRIPT: 1, svg: 1 };
  var ATTRS = ["placeholder", "title", "aria-label", "alt"];
  var EDGE = /^([\s·•–—\-:,.()\[\]…!?▶►◀●○★☆✓✔✗✕×+→←↑↓⇄↻↺⟲•|/*"“”'«»#0-9%]*)([\s\S]*?)([\s·•–—\-:,.()\[\]…!?●|/*"“”'«»%0-9]*)$/;

  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function compile(map) {
    var list = [];
    Object.keys(map).forEach(function (k) {
      if (k.indexOf("{0}") < 0) return;
      var parts = k.split(/\{(\d+)\}/), src = "^", order = [];
      for (var i = 0; i < parts.length; i++) {
        if (i % 2 === 0) src += esc(parts[i]);
        else { src += "([\\s\\S]+?)"; order.push(Number(parts[i])); }
      }
      list.push({ re: new RegExp(src + "$"), order: order, out: map[k], fixed: k.replace(/\{\d+\}/g, "").length });
    });
    // Mest specifikke mønstre først.
    list.sort(function (a, b) { return b.fixed - a.fixed; });
    return list;
  }

  function lookup(core) {
    if (!core) return null;
    var hit = dict[core];
    if (hit) return hit;
    for (var i = 0; i < patterns.length; i++) {
      var p = patterns[i], m = p.re.exec(core);
      if (!m) continue;
      var vals = {};
      for (var j = 0; j < p.order.length; j++) {
        var v = m[j + 1];
        vals[p.order[j]] = dict[v] || dict[v.trim()] || v;
      }
      return p.out.replace(/\{(\d+)\}/g, function (_, n) { return vals[n] != null ? vals[n] : ""; });
    }
    return null;
  }

  // Tekst bygget af flere dele ("Kampen er startet på " + navn): oversæt den længste kendte
  // begyndelse eller slutning og resten for sig.
  var BOUND = /[\s·•–—:,.()!?"“”«»]/;
  function partial(core, depth) {
    if (depth > 2 || core.length > 400) return null;
    for (var i = 0; i < keysByLen.length; i++) {
      var k = keysByLen[i];
      if (k.length >= core.length) continue;
      if (core.lastIndexOf(k, 0) === 0 && BOUND.test(core.charAt(k.length)) ) {
        var rest = core.slice(k.length);
        var rt = lookup(rest.trim()) || partial(rest.trim(), depth + 1);
        return dict[k] + (rt != null ? rest.replace(rest.trim(), rt) : rest);
      }
      var at = core.length - k.length;
      if (core.indexOf(k, at) === at && BOUND.test(core.charAt(at - 1))) {
        var head = core.slice(0, at);
        var ht = lookup(head.trim()) || partial(head.trim(), depth + 1);
        return (ht != null ? head.replace(head.trim(), ht) : head) + dict[k];
      }
    }
    return null;
  }

  function tr(text) {
    if (!text || !/[A-Za-zÆØÅæøåÄÖÜäöüé]/.test(text)) return text;
    if (cache.has(text)) return cache.get(text);
    var lead = /^\s*/.exec(text)[0], trail = /\s*$/.exec(text)[0];
    var core = text.trim().replace(/\s+/g, " ");
    var out = lookup(core);
    if (out == null) {
      var m = EDGE.exec(core);
      if (m && m[2] && (m[1] || m[3])) {
        var mid = lookup(m[2]);
        if (mid != null) out = m[1] + mid + m[3];
      }
    }
    if (out == null && /\s/.test(core)) out = partial(core, 0);
    var res = out == null ? text : lead + out + trail;
    if (out == null && api.debug) api.missing.add(core);
    if (cache.size > 20000) cache.clear();
    cache.set(text, res);
    return res;
  }
  api.t = function (s) { return dict ? tr(String(s)) : s; };
  api.missing = new Set();
  api.debug = /[?&]i18n-debug/.test(location.search);

  function skipEl(el) {
    for (var n = el; n && n.nodeType === 1; n = n.parentNode) {
      if (SKIP[n.nodeName] || n.isContentEditable || (n.hasAttribute && n.hasAttribute("data-no-i18n"))) return true;
    }
    return false;
  }
  function doText(node) {
    var v = node.nodeValue;
    if (!v || !node.parentNode || skipEl(node.parentNode)) return;
    var t = tr(v);
    if (t !== v) node.nodeValue = t;
  }
  function doAttrs(el) {
    for (var i = 0; i < ATTRS.length; i++) {
      var a = el.getAttribute(ATTRS[i]);
      if (a) { var t = tr(a); if (t !== a) el.setAttribute(ATTRS[i], t); }
    }
    if (el.nodeName === "INPUT" && /^(button|submit|reset)$/i.test(el.type) && el.value) {
      var tv = tr(el.value); if (tv !== el.value) el.value = tv;
    }
  }
  function walk(root) {
    if (root.nodeType === 3) return doText(root);
    if (root.nodeType !== 1 || skipEl(root)) return;
    doAttrs(root);
    var w = document.createTreeWalker(root, 5 /* element + text */);
    var n;
    while ((n = w.nextNode())) {
      if (n.nodeType === 3) doText(n);
      else if (!SKIP[n.nodeName]) doAttrs(n);
    }
  }

  // Sidetitlen: ret kun teksten i den eksisterende tekstnode. document.title = … udskifter
  // noden, og så fejler React ("removeChild … not a child"), når den senere skifter titel.
  function doTitle() {
    var el = document.querySelector("title");
    if (!el) return;
    for (var c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3 && c.nodeValue) { var t = tr(c.nodeValue); if (t !== c.nodeValue) c.nodeValue = t; }
    }
  }

  var busy = false;
  var obs = new MutationObserver(function (list) {
    if (busy) return;
    busy = true;
    try {
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        if (r.type === "characterData") doText(r.target);
        else if (r.type === "attributes") { if (r.target.nodeType === 1 && !skipEl(r.target)) doAttrs(r.target); }
        else for (var j = 0; j < r.addedNodes.length; j++) walk(r.addedNodes[j]);
      }
      doTitle();
    } finally { busy = false; obs.takeRecords(); }
  });

  function run() {
    if (started || !dict || !wantStart) return;
    started = true;
    walk(document.body);
    doTitle();
    obs.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS.concat(["value"]) });
    api.ready = true;
    reveal();
  }
  // Siden selv bestemmer, hvornår der må oversættes (React først efter hydrering).
  api.start = function () { wantStart = true; run(); };

  // Dialogbokse fra scoreboardet.
  ["alert", "confirm", "prompt"].forEach(function (fn) {
    var orig = window[fn];
    if (typeof orig !== "function") return;
    window[fn] = function (msg) {
      var args = Array.prototype.slice.call(arguments);
      if (dict && typeof msg === "string") args[0] = msg.split("\n").map(tr).join("\n");
      return orig.apply(window, args);
    };
  });

  fetch("/i18n/" + lang + ".json?v=" + VERSION, { cache: "default" })
    .then(function (r) { return r.ok ? r.json() : {}; })
    .catch(function () { return {}; })
    .then(function (map) {
      dict = map || {};
      patterns = compile(dict);
      keysByLen = Object.keys(dict).filter(function (k) { return k.length >= 6 && k.indexOf("{") < 0 && /[A-Za-zÆØÅæøå]{3}/.test(k) && /\s/.test(k); }).sort(function (a, b) { return b.length - a.length; });
      if (!Object.keys(dict).length) { reveal(); return; }
      run();
    });
})();
