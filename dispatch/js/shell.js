/* SolidWave Dispatch: the frame around every page. A phone gets the navy top and the five places at the bottom; a computer
   (1024 wide and up) gets the navy rail at the left and the white bar at the top. */
"use strict";
(function (SW) {
  const esc = SW.esc, I = SW.icon;

  /* the five places, in the owner's order (Dec 20): Morning, Schedule, Drivers (it was Groups), Inbox and More.
     The older #/groups… pages sit under Drivers; SW.TAB_OF says which tab an older address belongs to */
  SW.TABS = [["morning", "Morning", "sunrise"], ["schedule", "Schedule", "calendar"], ["drivers", "Drivers", "people"], ["inbox", "Inbox", "message"], ["more", "More", "grid"]];
  SW.TAB_OF = { groups: "drivers" };

  SW.tabs = active => { const on = SW.TAB_OF[active] || active;
    return `<nav class="tabs on-navy" aria-label="Main">${SW.TABS.map(([id, label, ic]) =>
      `<a class="tab" href="#/${id}"${id === on ? ' aria-current="page"' : ""}>${I(ic)}<span class="lb">${label}</span></a>`).join("")}</nav>`; };

  /* the navy top of a phone page: title, the line under it (what it's about), and one or more square shortcuts at the right
     (tile: one; tiles: [...] for more; each a page in the app, the tracker in its own window, or an action on this page). With two or
     more fold boxes on the page the ••• comes first (dots: true; SW.frame works that out). Back names the page it returns to, and
     the change being made there, so leaving with something unsaved asks first */
  const tileHtml = t => t.act ? `<button class="tile" type="button" data-g="${esc(t.act)}" aria-label="${esc(t.label)}">${I(t.icon)}</button>`
    : `<a class="tile" href="${esc(t.href)}"${t.ext ? ' target="_blank" rel="noopener"' : ""} aria-label="${esc(t.label)}">${I(t.icon)}</a>`;
  SW.top = o => {
    const tiles = [].concat(o.tiles || [], o.tile ? [o.tile] : []).filter(Boolean);
    return `<header class="top on-navy">
  ${o.back ? `<button class="back" type="button" data-back="${esc(o.back)}"${o.draft ? ` data-draft="${esc(o.draft)}"` : ""} aria-label="Back">${I("back")}</button>` : ""}
  <div class="heads"><h1 class="title">${esc(o.title)}</h1>${o.sub != null ? `<div class="sub">${o.subHtml || esc(o.sub)}</div>` : ""}</div>
  ${o.dots && SW.dotsTile ? SW.dotsTile() : ""}${tiles.map(tileHtml).join("")}
</header>`;
  };

  /* the computer's rail: Operations, then the company's own settings, then who is signed in */
  SW.rail = active => {
    const u = SW.state.user || {}, me = SW.me ? SW.me() : {}, owner = SW.role() === "owner";
    const on = String(active || "").replace(/^groups(?=\/|$)/, "drivers");
    const item = (id, label, ic, count) => `<a class="ri" href="#/${id}"${id === on || on.indexOf(id + "/") === 0 ? ' aria-current="page"' : ""}>${I(ic)}<span>${label}</span>${count ? `<span class="cnt" aria-label="${count} unread">${count}</span>` : ""}</a>`;
    const name = me.name || u.name || u.email || "", role = SW.roleWord();
    return `<nav class="rail on-navy" aria-label="Main">
  <div class="rb">${SW.wave()}<div class="rbt"><div class="n">SolidWave</div><div class="p">DISPATCH</div></div></div>
  <div class="sect">Operations</div>
  ${item("morning", "Morning", "sunrise")}${item("schedule", "Schedule", "calendar")}${item("drivers", "Drivers", "people")}${item("inbox", "Inbox", "message")}${item("more", "More", "grid")}
  <div class="grow"></div>
  ${owner ? `<div class="low"><a class="ri" href="${esc(SW.TRACKER_URL)}" target="_blank" rel="noopener">${I("link")}<span>Open Tracker</span></a></div>` : ""}
  <a class="me" href="#/workspace" aria-label="Workspace and account: ${esc(name)}, ${role}"><span class="av" aria-hidden="true">${esc(SW.initials(me.name || u.name) || (u.email || "?")[0].toUpperCase())}</span><span class="who"><span class="n" style="display:block">${esc(name)}</span><span class="r" style="display:block">${role}</span></span></a>
</nav>`;
  };

  /* the computer's top bar: the group and the company (search and alerts arrive with the parts they look through) */
  SW.bar = () => {
    const ws = SW.state.ws || {}, g = SW.currentGroup && SW.currentGroup();
    return `<div class="bar" role="banner">
  <div class="grp">${I("store")}<span class="gn">${g ? esc(g.name) : "No groups yet"}</span></div>
  <span class="vr" aria-hidden="true"></span><span class="co">${esc(ws.company || "")}</span>
</div>`;
  };

  /* a page: phone top + body + bottom places, or (on a computer) rail + bar + title + body.
     The page's one main action sits just above the bottom places (and above the keyboard while typing).
     A body with two or more fold boxes (SW.fold) gets the ••• at the top right (top.dots: true or false says otherwise), and every
     page but Inbox gets the floating texts bubble while something is waiting (app/js/kit.js) */
  SW.frame = o => {
    const folds = (String(o.body || "").match(/ data-fold="/g) || []).length;
    const top = Object.assign({}, o.top, { dots: o.top.dots != null ? !!o.top.dots : folds >= 2 });
    const tab = o.tab || o.active.split("/")[0];
    return `<div class="app has-rail">
  ${SW.rail(o.active)}
  <div class="main">
    ${SW.bar()}
    ${SW.top(top)}
    <main class="page${o.narrow ? " narrow" : ""}${o.action ? " has-action" : ""}" id="main" tabindex="-1">
      ${SW.previewBand ? SW.previewBand() : ""}
      <div class="dtitle"><div class="heads"><h1>${esc(o.top.title)}</h1>${o.top.sub != null ? `<div class="sub">${esc(o.top.dsub || o.top.sub)}</div>` : ""}</div>${top.dots && SW.dotsTile ? SW.dotsTile("k-ddots") : ""}</div>
      <div class="body">${o.body}</div>
    </main>
    ${o.action ? `<div class="actionbar">${o.action}</div>` : ""}
  </div>
  ${SW.tabs(tab)}
  ${SW.kit && SW.kit.fab ? SW.kit.fab(SW.TAB_OF[tab] || tab) : ""}
</div>`;
  };

  /* ---------- a window from the bottom: a quick choice or a question, over the page (which stays where it was) ----------
     SW.sheet.open({ title, desc, body, actions, onAct }) as before, plus (Dec 20): raw (no title row; the page draws its own top),
     cls, label / labelledby, closeLabel, onClose({ how }), dirty (true or a function), key (what was typed comes back if the phone
     reloads the app), shrink (a selector the window shrinks into when it's swiped down).
     It slides up with a soft spring while the page dims (0.42 s), and goes down quicker (0.26 s). It can be swiped down: it follows
     the finger and the dim fades with it; let go past a third of its height, or flick it, and it goes; otherwise it springs back
     (pulling it up only gives a little). The handle, the X, Cancel ([data-sheet='close']), Escape and a tap on the dim close it too.
     If something was typed, closing that way asks "Discard changes?" [Discard] [Keep editing]. SW.sheet.close() from a page's own
     code (after a save) never asks. Switching apps never closes it. Reduce Motion: it fades. The test copy draws it without motion
     unless ?motion=1 (app/js/kit.js). */
  SW.sheet = (() => {
    let opener = null, onAct = null, onClose = null, opts = {}, manual = null, typed = false, asking = null, drag = null, draggedAt = 0;
    const root = () => document.getElementById("sheet");
    const kit = () => SW.kit || {};
    const moving = () => !!(kit().moving && kit().moving()), fading = () => !!(kit().fading && kit().fading());
    const anim = (el, f, ms, ease, fill) => (kit().anim ? kit().anim(el, f, ms, ease, fill) : null);
    const SPRING = "cubic-bezier(.32,1.25,.5,1)", AWAY = "cubic-bezier(.4,0,1,1)";
    const safe = f => { try { f(); } catch (e) { SW.fail("window", e); } };
    const focusables = el => [...el.querySelectorAll("button:not([disabled]), input:not([disabled]), select, a[href], [tabindex='0']")];
    function open(o) {
      kill();
      opener = document.activeElement;
      onAct = o.onAct || null; onClose = o.onClose || null; opts = o || {}; manual = null; typed = false; asking = null; drag = null;
      const el = document.createElement("div");
      el.id = "sheet"; el.className = "sheet-root";
      const raw = !!o.raw, named = raw ? (o.labelledby ? ` aria-labelledby="${esc(o.labelledby)}"` : ` aria-label="${esc(o.label || o.title || "")}"`) : ' aria-labelledby="shT"';
      el.innerHTML = `<div class="dim" data-sheet="close"></div>
<div class="sh${o.cls ? " " + esc(o.cls) : ""}" role="dialog" aria-modal="true"${named}${o.desc ? ' aria-describedby="shD"' : ""}>
  ${raw ? `<button class="handle k-hbtn" type="button" data-sheet="close" aria-label="${esc(o.closeLabel || "Close")}"></button>` : `<div class="handle" aria-hidden="true"></div>`}
  ${raw ? "" : `<div class="shh"><h2 id="shT">${esc(o.title)}</h2><button class="x" type="button" data-sheet="close" aria-label="Close">${I("x")}</button></div>`}
  ${o.desc ? `<p class="shd" id="shD">${esc(o.desc)}</p>` : ""}
  ${o.body ? `<div class="shb">${o.body}</div>` : ""}
  ${o.actions ? `<div class="sha btn-row">${o.actions}</div>` : ""}
</div>`;
      document.body.appendChild(el);
      const app = document.getElementById("app"); if (app) app.inert = true;
      document.documentElement.classList.add("sheet-open");
      fillDraft(el);
      const sh = el.querySelector(".sh"), dim = el.querySelector(".dim");
      grab(sh);
      if (moving()) { anim(sh, [{ transform: "translateY(105%)" }, { transform: "translateY(0)" }], 420, SPRING); anim(dim, [{ opacity: 0 }, { opacity: 1 }], 300, "ease"); }
      else if (fading()) { anim(sh, [{ opacity: 0 }, { opacity: 1 }], 120); anim(dim, [{ opacity: 0 }, { opacity: 1 }], 120); }
      const fs = focusables(sh), f = el.querySelector("[data-first]") || fs[1] || el.querySelector(".x") || fs[0];
      setTimeout(() => { if (f && document.contains(f)) f.focus(); }, 0);
    }
    const unblock = () => { const app = document.getElementById("app"); if (app) app.inert = false; document.documentElement.classList.remove("sheet-open"); };
    const reset = () => { opener = null; onAct = null; onClose = null; opts = {}; manual = null; typed = false; asking = null; drag = null; };
    /* another window opens: the one on screen goes at once */
    function kill() {
      document.querySelectorAll(".sheet-root.k-ghost").forEach(g => g.remove());
      const el = root(); if (!el) return;
      const cb = onClose;
      el.remove(); unblock(); reset();
      if (cb) safe(() => cb({ how: "replaced" }));
    }
    function close(quiet, how) {
      const el = root(); if (!el) return;
      const cb = onClose, o = opts, op = opener;
      const ghost = moving() || fading() ? makeGhost(el) : null;
      el.remove(); unblock(); reset();
      clearDraft(o.key);
      if (!quiet && op && document.contains(op)) op.focus();
      if (ghost) away(ghost, o, how);
      if (cb) safe(() => cb({ how: how || "code" }));
      safe(() => document.dispatchEvent(new CustomEvent("sw:sheet-closed")));
    }
    /* the window that goes is a copy that only moves: the real one is gone at once, so nothing can be tapped or typed in it */
    function makeGhost(el) {
      const g = el.cloneNode(true);
      const a = el.querySelectorAll("input, textarea, select"), b = g.querySelectorAll("input, textarea, select");
      a.forEach((x, i) => { const y = b[i]; if (!y) return; if (x.type === "checkbox" || x.type === "radio") y.checked = x.checked; else y.value = x.value; });
      g.removeAttribute("id"); g.querySelectorAll("[id]").forEach(x => x.removeAttribute("id")); g.querySelectorAll("[name]").forEach(x => x.removeAttribute("name"));
      g.classList.add("k-ghost"); g.setAttribute("aria-hidden", "true"); g.inert = true;
      const s0 = el.querySelector(".sh"), s1 = g.querySelector(".sh"), d0 = el.querySelector(".dim"), d1 = g.querySelector(".dim");
      const st = getComputedStyle(s0).transform; s1.style.transform = st && st !== "none" ? st : "";
      d1.style.opacity = getComputedStyle(d0).opacity;
      document.body.appendChild(g);
      s1.scrollTop = s0.scrollTop;
      return g;
    }
    function away(g, o, how) {
      const sh = g.querySelector(".sh"), dim = g.querySelector(".dim");
      const from = sh.style.transform || "translateY(0)", d0 = dim.style.opacity === "" ? 1 : +dim.style.opacity;
      const target = o.shrink && how === "swipe" ? document.querySelector(o.shrink) : null;
      let a;
      if (fading()) { a = anim(sh, [{ opacity: 1 }, { opacity: 0 }], 120, "ease", "forwards"); anim(dim, [{ opacity: d0 }, { opacity: 0 }], 120, "ease", "forwards"); }
      else if (target) {
        /* swiped down: it shrinks back into the bubble it came from */
        const r = sh.getBoundingClientRect(), t = target.getBoundingClientRect(), m = new DOMMatrixReadOnly(from === "translateY(0)" ? undefined : getComputedStyle(sh).transform);
        const tx = t.left + t.width / 2 - (r.left + r.width / 2), ty = t.top + t.height / 2 - (r.top - m.f + r.height / 2);
        sh.style.transformOrigin = "50% 50%";
        a = anim(sh, [{ transform: from, opacity: 1 }, { transform: "translate(" + Math.round(tx) + "px," + Math.round(ty) + "px) scale(.08)", opacity: 0.15 }], 320, "cubic-bezier(.4,0,.2,1)", "forwards");
        anim(dim, [{ opacity: d0 }, { opacity: 0 }], 300, "ease", "forwards");
        if (a && a.finished) a.finished.then(() => anim(target, [{ transform: "scale(1)" }, { transform: "scale(1.14)", offset: 0.5 }, { transform: "scale(1)" }], 300, "cubic-bezier(.34,1.6,.64,1)"), () => {});
      } else { a = anim(sh, [{ transform: from }, { transform: "translateY(105%)" }], 260, AWAY, "forwards"); anim(dim, [{ opacity: d0 }, { opacity: 0 }], 260, "ease", "forwards"); }
      const gone = () => { if (g.isConnected) g.remove(); };
      if (a && a.finished) a.finished.then(gone, gone); else gone();
      setTimeout(gone, 800);
    }

    /* closing by hand: the X, Cancel, the handle, a tap on the dim, Escape or a swipe. Typed words ask first */
    const dirty = () => { if (manual != null) return !!manual; if (typeof opts.dirty === "function") { try { return !!opts.dirty(); } catch (e) { SW.fail("window changes", e); return false; } } return opts.dirty === true || typed; };
    function dismiss(how, href) {
      if (asking) return;
      if (dirty()) { ask(href); return; }
      close(false, how);
    }
    const go = href => { if (href.charAt(0) === "#") location.hash = href; else location.href = href; };
    function ask(href) {
      const el = root(); if (!el || asking) return;
      const sh = el.querySelector(".sh"), back = document.activeElement;
      const box = document.createElement("div"); box.className = "k-ask";
      box.innerHTML = `<div class="k-askdim" data-k-ask="keep"></div><div class="k-askc" role="alertdialog" aria-modal="true" aria-labelledby="kAskT"><h3 id="kAskT">Discard changes?</h3><div class="btn-row k-askb"><button class="btn second k-redtx h48" type="button" data-k-ask="discard">Discard</button><button class="btn primary h48" type="button" data-k-ask="keep">Keep editing</button></div></div>`;
      el.appendChild(box); sh.inert = true;
      asking = { box, back, href };
      if (moving()) { anim(box.querySelector(".k-askc"), [{ transform: "translateY(110%)" }, { transform: "translateY(0)" }], 380, SPRING); anim(box.querySelector(".k-askdim"), [{ opacity: 0 }, { opacity: 1 }], 200); }
      else if (fading()) anim(box, [{ opacity: 0 }, { opacity: 1 }], 120);
      setTimeout(() => { const k = box.querySelector(".btn[data-k-ask='keep']"); if (k && asking && asking.box === box) k.focus(); }, 0);
    }
    function answerAsk(discard) {
      const a = asking; if (!a) return;
      asking = null; a.box.remove();
      const el = root(); if (el) el.querySelector(".sh").inert = false;
      if (discard) { close(false, "discard"); if (a.href) go(a.href); }
      else if (a.back && document.contains(a.back)) a.back.focus();
    }
    document.addEventListener("click", e => {
      const el = root(); if (!el || !el.contains(e.target)) return;
      const k = e.target.closest("[data-k-ask]"); if (k) { answerAsk(k.dataset.kAsk === "discard"); return; }
      if (asking) return;
      const c = e.target.closest("[data-sheet='close']");
      if (c) {
        if (Date.now() - draggedAt < 350) { e.preventDefault(); return; }   /* (the end of a drag on the handle is not a tap) */
        const href = c.tagName === "A" ? c.getAttribute("href") : null;
        if (dirty()) { if (href) e.preventDefault(); ask(href); return; }
        close(false, c.classList.contains("dim") ? "dim" : "tap"); return;
      }
      const b = e.target.closest("[data-sheet-act]");
      if (b && onAct) onAct(b.dataset.sheetAct, b);
    });
    document.addEventListener("keydown", e => {
      const el = root(); if (!el) return;
      const trap = box => { const f = focusables(box); if (!f.length) return; if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); } };
      if (asking) { if (e.key === "Escape") { e.preventDefault(); answerAsk(false); } else if (e.key === "Tab") trap(asking.box); return; }
      if (e.key === "Escape") { e.preventDefault(); dismiss("key"); return; }
      if (e.key === "Tab") trap(el.querySelector(".sh"));   /* the keyboard stays in the window while it's open */
    });
    /* something typed (not a pick from a list): closing by hand asks first */
    const TYPED = /^(text|search|email|tel|url|number|password)$/;
    document.addEventListener("input", e => {
      const el = root(), t = e.target; if (!el || !t || !el.contains(t) || (asking && asking.box.contains(t))) return;
      if (t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && TYPED.test(t.type || "text")) || t.isContentEditable) { typed = true; if (t.dataset) t.dataset.kTyped = "1"; saveDraft(); }
    }, true);

    /* the swipe down: a finger anywhere on the window but its controls; a mouse on the handle or the title */
    const NOGRAB = "button, a, input, select, textarea, label, [role='radio'], [role='switch'], [role='slider'], [role='checkbox'], [contenteditable], [data-sheet-act], .k-nograb";
    function grab(sh) {
      sh.addEventListener("touchstart", e => {
        if (asking || e.touches.length > 1) return;
        const t = e.touches[0], g = e.target;
        if (g.closest && g.closest(NOGRAB) && !g.closest(".k-hbtn")) return;
        start(sh, t.clientX, t.clientY, false);
      }, { passive: true });
      sh.addEventListener("touchmove", e => { if (drag && !drag.mouse && e.touches[0]) move(e.touches[0].clientX, e.touches[0].clientY, e); }, { passive: false });
      sh.addEventListener("touchend", () => { if (drag && !drag.mouse) end(); });
      sh.addEventListener("touchcancel", () => { if (drag && !drag.mouse) end(true); });
      sh.addEventListener("pointerdown", e => {
        if (e.pointerType !== "mouse" || e.button !== 0 || asking) return;
        const g = e.target; if (!g.closest || !g.closest(".handle, .shh, .k-ph") || (g.closest(NOGRAB) && !g.closest(".k-hbtn"))) return;
        start(sh, e.clientX, e.clientY, true);
        try { sh.setPointerCapture(e.pointerId); } catch (err) { /* a pointer the page can't hold still drags, just less firmly */ }
      });
      sh.addEventListener("pointermove", e => { if (drag && drag.mouse) move(e.clientX, e.clientY, e); });
      sh.addEventListener("pointerup", () => { if (drag && drag.mouse) end(); });
      sh.addEventListener("pointercancel", () => { if (drag && drag.mouse) end(true); });
    }
    function start(sh, x, y, mouse) {
      const el = root(); if (!el) return;
      drag = { sh, dim: el.querySelector(".dim"), x0: x, y0: y, t0: performance.now(), dy: 0, h: sh.offsetHeight || 1, on: false, mouse, scroll: sh.scrollHeight > sh.clientHeight + 1 };
    }
    function move(x, y, ev) {
      const d = drag; if (!d) return;
      let dy = y - d.y0; const dx = x - d.x0;
      if (!d.on) {
        if (Math.abs(dy) < 4 && Math.abs(dx) < 4) return;
        if (Math.abs(dx) > Math.abs(dy) || (dy > 0 && d.sh.scrollTop > 0) || (dy < 0 && d.scroll)) { drag = null; return; }   /* sideways, or the list scrolls first */
        d.on = true; d.sh.getAnimations().forEach(a => a.cancel()); d.dim.getAnimations().forEach(a => a.cancel());
      }
      if (ev && ev.cancelable) ev.preventDefault();
      if (dy < 0) dy = dy / 5;   /* pulling it up only gives a little */
      d.dy = dy;
      d.sh.style.transform = "translateY(" + dy + "px)";
      d.dim.style.opacity = String(Math.max(0, 1 - Math.max(0, dy) / d.h));
    }
    function end(cancel) {
      const d = drag; drag = null; if (!d || !d.on) return;
      draggedAt = Date.now();
      /* past a third of its height, or a flick (the demo's 0.6 px a millisecond), and it goes */
      const speed = d.dy / Math.max(1, performance.now() - d.t0), away = !cancel && (d.dy > d.h / 3 || speed > 0.6);
      if (away) { if (dirty()) { spring(d); ask(); } else close(false, "swipe"); return; }
      spring(d);
    }
    function spring(d) {
      const from = d.sh.style.transform || "translateY(0)", o = d.dim.style.opacity === "" ? 1 : +d.dim.style.opacity;
      d.sh.style.transform = ""; d.dim.style.opacity = "";
      if (moving()) { anim(d.sh, [{ transform: from }, { transform: "translateY(0)" }], 420, SPRING); anim(d.dim, [{ opacity: o }, { opacity: 1 }], 300); }
    }

    /* switching apps keeps the window; if the phone reloads the app meanwhile, a window opened with a key gets its typed words back */
    const DKEY = "sw.kit.window", reopeners = [];
    const readD = () => { try { const d = JSON.parse(sessionStorage.getItem(DKEY) || "null"); return d && Date.now() - d.at <= 3600000 ? d : null; } catch (e) { return null; } };
    function saveDraft() {
      const el = root(); if (!opts.key || !el) return; const v = {};
      el.querySelectorAll("input[id], textarea[id]").forEach(x => { if (x.dataset.kTyped === "1") v[x.id] = x.value; });
      try { sessionStorage.setItem(DKEY, JSON.stringify({ key: opts.key, at: Date.now(), v })); } catch (e) { SW.fail("keep what was typed", e); }
    }
    function clearDraft(key) { if (!key) return; const d = readD(); if (d && d.key === key) { try { sessionStorage.removeItem(DKEY); } catch (e) { SW.fail("forget what was typed", e); } } }
    function fillDraft(el) {
      const key = opts.key, d = key ? readD() : null; if (!d || d.key !== key) return;
      Object.keys(d.v || {}).forEach(id => { const x = el.querySelector("#" + CSS.escape(id)); if (x) { x.value = d.v[id]; x.dataset.kTyped = "1"; typed = true; } });
    }
    return { open, close: quiet => close(quiet), isOpen: () => !!root(), dirty: v => { manual = v == null ? null : !!v; }, isDirty: () => !!root() && dirty(),
      asking: () => !!asking, reopen: (prefix, fn) => { reopeners.push([String(prefix), fn]); }, reopeners: () => reopeners.slice(), pending: readD };
  })();

  /* typing on a phone: the main action moves up above the keyboard (the bottom places are under it anyway) */
  if (window.visualViewport) {
    const vv = window.visualViewport;
    const fit = () => { const kb = Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)); const on = kb > 80;
      document.documentElement.classList.toggle("kb-open", on); document.documentElement.style.setProperty("--kb", on ? kb + "px" : "0px"); };
    vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit);
  }

  /* the tracker opens in its own window (one sign-in covers both) */
  SW.TRACKER_URL = "https://mofomomoney.github.io/solidwave-tracker/";
})(window.SW);
