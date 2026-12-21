/* SolidWave Dispatch: the shared kit (Dec 20, 2026). The owner's rules at the top of docs/solidwave/DESIGN.md (Fold growing lists,
   Motion, Banned, Approved on Dec 20) win over everything else in the guide; the looks are measured from the approved pictures in
   "Mockups - full app (Dec 20)", the motion is copied from "Mockups - new design (Dec 20)/App animations - try them.html".
   Every page builds with these pieces. They draw HTML strings, like the rest of the app, and their taps are answered here once for
   every page. The look is in app/css/kit.css (every class starts with k-).

   PIECES A PAGE DRAWS (each returns HTML)
   - SW.statusBar({ tone, title, line, live, icon, href, id })                                 pictures 01, 03, 04, 10, 33
       The one solid bar under the navy top. tone: "red" something needs you · "amber" waiting for answers · "green" all covered ·
       "grey" nothing wrong (information). title: the one sentence ("2 routes need you"). line: the one line under it
       ("10 of 12 covered"). live: "4:58" adds "· ● Live 4:58"; leave it out when the connection is down and say so in line.
       icon: a SW.icon name (default warn / clock / check / clock by tone). href: the whole bar opens that page.
   - SW.fold({ id, title, count, countTone, open, chips, line, next, body, search, level, cls })   pictures 01, 30–32, 46
       A box that folds like a section in an Apple app: the title, its count, a navy chevron at the right end (› folded, ⌄ open);
       the whole title line taps (58 px). id: unique and steady, like "morning:needs" or "drivers:store:s2" (the box's state is
       remembered under it while the app is open: memory and this tab's session storage). open: how it starts the first time
       (default open). count + countTone "red" (default grey pill). Folded, it still says what's inside: chips [{ tone, text }]
       ("2 waiting", "1 no word"), and/or line (one plain line), and/or next ("Next automatic text: alert to you about Ian, 5:00").
       body: the rows, drawn by the page. search: words a search box matches against the whole box (its title by default).
       Rows inside that carry data-search="words" are filtered one by one by a search box on the page.
   - SW.chip(tone, text) · SW.countPill(n, tone) · SW.nextBubble("Alert to you 5:00")
   - SW.needRow({ tone, problem, name, next, facts, button, search, id })                        picture 01
       One person on a row: the dot and the problem in colored words, the name with the grey next-text bubble (a clock and a time),
       one line of facts, and that person's own button beside them, or under the words when it's wide (over 140 px, or
       button.under: true). button: { label, icon, href, data: { k: "v" } (data-k="v" on the button), aria, main, under }.
       The page answers the button's taps itself (through its data- attributes), as the app's pages already do.
   - SW.searchBox({ id, label, scope, none })                                                  pictures 30, 40
       The search box at the top of a list ("Search drivers"). It filters the fold boxes on the page as it's typed (rows with
       data-search, or the whole box by its words) and opens the boxes it finds; folded boxes come back when it's cleared. The words
       stay while the app is open, so opening a row and coming Back keeps them. none: "No drivers match" (then “what was typed”).
   - SW.kit.button({ label, icon, href, data, aria, cls }) · SW.dotsTile()

   THE FRAME (app/js/shell.js uses these)
   - Bottom tabs: Morning, Schedule, Drivers, Inbox, More (SW.TABS). #/groups… pages sit under the Drivers tab (SW.TAB_OF).
   - SW.top({ title, sub, back, tile, tiles: [...], dots }): one or more square shortcuts at the top right. SW.frame adds the •••
     by itself when the page's body has two or more fold boxes (or top.dots: true / false to say so). The ••• opens a menu with
     Collapse all and Expand all (picture 31); those words appear nowhere else.
   - The texts bubble: SW.frame draws it on every page but Inbox while something is waiting (see below).

   WINDOWS (SW.sheet, in shell.js, upgraded): slide up with a soft spring while the page dims, close faster; every window can be
   swiped down (it follows the finger, the dim fades with it; past a third, or a flick, it goes, otherwise it springs back); Cancel,
   the X, Escape and a tap on the dim close it too. If something was typed, closing that way asks "Discard changes?"
   [Discard] [Keep editing]. Closing from the page's own code (after a save) never asks. Switching apps keeps the window.
   New options: raw (no title row: the page draws its own top), cls, label, onClose({ how }), dirty (true or a function),
   key (typed words come back if the phone reloads the app), shrink (a selector the window shrinks into when swiped down).
   SW.sheet.dirty(true | false | null) · SW.sheet.reopen(prefix, key => {...}) re-opens a keyed window after a reload.

   MOTION
   - Buttons shrink to 95% and darken while pressed, then spring back (CSS). SW.kit.answer(btn, "Texted Ben") turns a button
     green with a tick where it was tapped; SW.kit.answer(btn, "Didn’t go: try again", { tone: "fail" }) keeps it red to retry;
     SW.kit.busy(btn) / SW.kit.busy(btn, false); SW.kit.restore(btn).
   - Opening a page slides it in from the right while the old one slides a little left and dims; Back (and the browser's back on a
     computer) slides it out; a swipe in from the left edge goes back (phones, outside Safari's own swipe). Tabs swap with a quick
     fade and the tapped icon bounces. Reduce Motion: quick fades, no bounce. Back restores the page's scroll.
     main.js calls SW.kit.leave() before it draws a different page, SW.kit.enter(t) after, and SW.kit.drawn() after every draw.

   THE TEXTS BUBBLE AND ITS WINDOW                                                                pictures 37–39
   Items come from SW.actionItems(ws) (built by the Morning batch), one shape shared with the Inbox's Action items:
     { id, driverId, name, kind, tone: "red"|"amber"|"green"|"grey", label, at (ms), store, truck,
       what: { text } or { picture: { fileId, read } }, buttons: [{ label, act, main }], urgent: boolean, done: { at, by, where } or null }
   Optional extras the window also shows: note (a line like “The app answered: …”), buttons[].icon, buttons[].href (a link such as
   tel:), what.picture.url. read may be a string ("$148.20") or { value, line } ("$148.20", "Diesel · 41.2 gallons · 4:50 AM").
   - Order (SW.kit.queue): urgent first, then the longest waiting; done items leave. The bubble's count is that list's length.
   - A button's act is answered by SW.itemActs[act](item, { where: "bubble", btn }) (each batch registers its own). It returns
     (or resolves to) { answer: "OK'd" } for the words the button turns into, or { close: true }; a rejection keeps the button red.
     The done record comes back through SW.actionItems, so an item done anywhere is done everywhere.
   - Urgent items (urgent: true: NOT WORKING, a possible accident, a text that didn't go through) open the window by themselves
     once each, on any page, when no other window is open. Swiping the window down shrinks it back into the bubble.
   - Until SW.actionItems exists the list is empty in the app; the test copy's ?items=demo gives five made-up items.
   - SW.pictureUrl(fileId) (optional, by the batch that keeps pictures) turns a fileId into an address; data:, blob: and https:
     ids are used as they are.

   THE TEST COPY (test/harness.html) keeps its older walk-throughs as they were: no motion unless ?motion=1, no bubble unless
   ?bubble=1 or ?items=demo, no pop-ups unless ?pop=1. ?reduce=1 acts as Reduce Motion. */
"use strict";
(function (SW) {
  const esc = SW.esc, I = SW.icon;
  const K = SW.kit = SW.kit || {};
  const q = new URLSearchParams(location.search);
  const testCopy = !!SW.fixtureKind;
  K.motionOn = !testCopy || q.get("motion") === "1";
  K.bubbleOn = !testCopy || q.get("bubble") === "1" || q.get("items") === "demo";
  K.popOn = !testCopy || q.get("pop") === "1";
  const forceReduce = testCopy && q.get("reduce") === "1";
  let mq = null; try { mq = matchMedia("(prefers-reduced-motion: reduce)"); } catch (e) { mq = null; }
  K.reduced = () => forceReduce || !!(mq && mq.matches);
  K.moving = () => K.motionOn && !K.reduced();    /* slides, springs and bounces */
  K.fading = () => K.motionOn && K.reduced();     /* Reduce Motion: quick fades only */
  const marks = () => { const h = document.documentElement; h.classList.toggle("k-rm", K.reduced()); h.classList.toggle("k-still", !K.motionOn); };
  marks(); if (mq && mq.addEventListener) mq.addEventListener("change", marks);

  /* the demo's curves and times (ms) */
  const EASE = "cubic-bezier(.2,.9,.25,1)", SPRING = "cubic-bezier(.32,1.25,.5,1)", AWAY = "cubic-bezier(.4,0,1,1)", POP = "cubic-bezier(.34,1.6,.64,1)";
  K.T = { page: 380, open: 420, close: 260, dim: 300, fold: 280, tab: 150, bounce: 380, fade: 120, tick: 360, shrink: 320 };
  K.EASE = { page: EASE, open: SPRING, close: AWAY, pop: POP };
  K.anim = (el, frames, ms, easing, fill) => { if (!el || !el.animate) return null; try { return el.animate(frames, { duration: ms, easing: easing || "ease", fill: fill || "none" }); } catch (e) { SW.fail("motion", e); return null; } };
  const anim = K.anim, ended = a => (a && a.finished ? a.finished.then(() => {}, () => {}) : Promise.resolve());

  SW.addIcons({ dots: "M5 12h.01M12 12h.01M19 12h.01", chevdown: "M6 9l6 6 6-6", chat: "M3 5h18v11H8l-5 4z",
    collapse: "M8 3l4 4 4-4 M5 10.5h14 M5 13.5h14 M8 21l4-4 4 4", expand: "M8 7l4-4 4 4 M5 10.5h14 M5 13.5h14 M8 17l4 4 4-4" });
  const TONES = { red: 1, amber: 1, green: 1, grey: 1 };
  const toneOf = t => (TONES[t] ? t : "grey");
  const inApp = el => { const a = document.getElementById("app"); return !!(a && el && a.contains(el)); };
  const store = { get: k => { try { return JSON.parse(sessionStorage.getItem(k) || "null"); } catch (e) { return null; } },
    set: (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { SW.fail("remember " + k, e); } } };
  const norm = s => String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’'`]/g, "").replace(/\s+/g, " ").trim();
  K.norm = norm;
  /* how wide words draw (to put a wide button under the words) */
  let ctx2 = null;
  K.textWidth = (text, font) => { try { ctx2 = ctx2 || document.createElement("canvas").getContext("2d"); ctx2.font = font || "700 16px Inter, system-ui, sans-serif"; return ctx2.measureText(String(text)).width; } catch (e) { return String(text).length * 9; } };
  K.clock = ms => { if (!(+ms > 0)) return ""; const d = new Date(+ms), tz = SW.kit.tz ? SW.kit.tz() : undefined;
    try { return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz || undefined }).replace(/\s?[AP]M$/, ""); } catch (e) { return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M$/, ""); } };
  /* the time zone the times are read in: the group's, else the phone's */
  K.tz = () => { const g = SW.currentGroup && SW.state.ws ? SW.currentGroup() : null; return (g && g.tz) || (SW.deviceTz ? SW.deviceTz() : "") || undefined; };

  /* ================= small pieces ================= */
  SW.chip = (tone, text) => `<span class="k-chip ${toneOf(tone)}">${esc(text)}</span>`;
  SW.countPill = (n, tone, label) => `<span class="k-count${tone === "red" ? " red" : ""}"${label ? ` aria-label="${esc(label)}"` : ""}>${esc(n)}</span>`;
  SW.nextBubble = text => (text ? `<span class="k-nb">${I("clock")}<span>${esc(text)}</span></span>` : "");
  const dataAttrs = d => Object.keys(d || {}).filter(k => /^[a-z][a-z0-9-]*$/.test(k)).map(k => ` data-${k}="${esc(d[k])}"`).join("");
  K.button = o => {
    const inner = (o.icon ? I(o.icon) : "") + `<span>${esc(o.label)}</span>`, cls = "btn " + (o.cls || "second"), aria = o.aria ? ` aria-label="${esc(o.aria)}"` : "";
    return o.href ? `<a class="${esc(cls)}" href="${esc(o.href)}"${dataAttrs(o.data)}${aria}>${inner}</a>`
      : `<button class="${esc(cls)}" type="button"${dataAttrs(o.data)}${aria}${o.disabled ? " disabled" : ""}>${inner}</button>`;
  };
  SW.dotsTile = cls => `<button class="${cls || "tile"} k-dots" type="button" data-k="dots" aria-label="Collapse all or expand all" aria-haspopup="menu" aria-expanded="false">${I("dots")}</button>`;

  /* ================= the status bar ================= */
  const BAR_ICON = { red: "warn", amber: "clock", green: "check", grey: "clock" };
  SW.statusBar = o => {
    const tone = toneOf(o.tone), tag = o.href ? "a" : "div";
    const line = [o.line ? esc(o.line) : "", o.live ? `<span class="k-live">Live ${esc(o.live)}</span>` : ""].filter(Boolean).join(" · ");
    return `<${tag} class="k-sbar ${tone}"${o.href ? ` href="${esc(o.href)}"` : ""}${o.id ? ` id="${esc(o.id)}"` : ""}><span class="k-si" aria-hidden="true">${I(o.icon || BAR_ICON[tone])}</span><span class="k-stx"><span class="k-st">${esc(o.title)}</span>${line ? `<span class="k-sl">${line}</span>` : ""}</span>${o.href ? I("right", "k-sgo") : ""}</${tag}>`;
  };

  /* ================= boxes that fold ================= */
  const FKEY = "sw.kit.folds", folds = store.get(FKEY) || {};
  K.isOpen = (id, dflt) => (Object.prototype.hasOwnProperty.call(folds, id) ? !!folds[id] : dflt !== false);
  const slug = s => String(s).replace(/[^A-Za-z0-9_-]+/g, "-");
  K.foldSummary = o => {
    const chips = (o.chips || []).filter(c => c && c.text), out = [];
    if (chips.length) out.push(`<div class="k-chips">${chips.map(c => SW.chip(c.tone, c.text)).join("")}</div>`);
    if (o.line) out.push(`<p class="k-fline">${esc(o.line)}</p>`);
    if (o.next) out.push(`<p class="k-fnext">${I("clock")}<span>${esc(o.next)}</span></p>`);
    return out.join("");
  };
  SW.fold = o => {
    const id = String(o.id || o.title || ""), open = K.isOpen(id, o.open), rid = "kf-" + slug(id), lvl = /^[2-4]$/.test(String(o.level)) ? o.level : 2, sum = K.foldSummary(o);
    const has = o.count != null && o.count !== "";
    return `<section class="k-fold${open ? " is-open" : ""}${o.cls ? " " + esc(o.cls) : ""}" data-fold="${esc(id)}" data-open0="${open ? 1 : 0}"${o.search != null ? ` data-search="${esc(o.search)}"` : ""}>
<h${lvl} class="k-fh"><button class="k-fb" type="button" data-k="fold" aria-expanded="${open}" aria-controls="${rid}"><span class="k-ft">${esc(o.title)}</span>${has ? SW.countPill(o.count, o.countTone, o.countLabel) : ""}<span class="k-chev" aria-hidden="true">${I("chevdown")}</span></button></h${lvl}>
${sum ? `<div class="k-fg k-fsum"${open ? " inert" : ""}><div class="k-fin"><div class="k-fc">${sum}</div></div></div>` : ""}<div class="k-fg k-frows" id="${rid}"${open ? "" : " inert"}><div class="k-fin"><div class="k-fc">${o.body || ""}</div></div></div>
</section>`;
  };
  function paint(box, open) {
    box.classList.toggle("is-open", open);
    const b = box.querySelector(":scope > .k-fh > .k-fb"); if (b) b.setAttribute("aria-expanded", String(open));
    const rows = box.querySelector(":scope > .k-frows"), sum = box.querySelector(":scope > .k-fsum");
    if (rows) rows.inert = !open; if (sum) sum.inert = open;
  }
  const boxesOf = id => [...document.querySelectorAll("#app .k-fold[data-fold]")].filter(b => id == null || b.dataset.fold === id);
  K.setOpen = (id, open) => { folds[id] = !!open; store.set(FKEY, folds); boxesOf(id).forEach(b => paint(b, !!open)); };
  K.foldAll = open => { const bs = boxesOf(); bs.forEach(b => { folds[b.dataset.fold] = !!open; paint(b, !!open); }); store.set(FKEY, folds); SW.say(open ? "Every list is open" : "Every list is folded"); };
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-k='fold']"); if (!b || !inApp(b)) return;
    const box = b.closest(".k-fold"); if (box) K.setOpen(box.dataset.fold, !box.classList.contains("is-open"));
  });

  /* ================= search at the top of the list ================= */
  const queries = {};
  SW.searchBox = o => {
    const scope = o.scope || "page", v = queries[scope] || "";
    return `<label class="k-search" for="${esc(o.id)}"><span class="sr-only">${esc(o.label)}</span>${I("search")}<input class="k-sin" id="${esc(o.id)}" type="search" data-k-search="${esc(scope)}"${o.none ? ` data-k-none="${esc(o.none)}"` : ""} placeholder="${esc(o.label)}" value="${esc(v)}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"></label><p class="k-nomatch" role="status" hidden></p>`;
  };
  K.query = scope => queries[scope || "page"] || "";
  let sayT = 0;
  K.applySearch = () => {
    document.querySelectorAll("#app input[data-k-search]").forEach(inp => {
      const scope = inp.dataset.kSearch, raw = inp.value, words = norm(raw).split(" ").filter(Boolean);
      queries[scope] = raw;
      const area = inp.closest(".body") || document.getElementById("app");
      let shown = 0;
      area.querySelectorAll(".k-fold[data-fold]").forEach(box => {
        const rows = [...box.querySelectorAll(":scope > .k-frows [data-search]")];
        if (!words.length) {
          if (box.classList.contains("k-found") || box.hidden) paint(box, K.isOpen(box.dataset.fold, box.dataset.open0 === "1"));
          box.hidden = false; box.classList.remove("k-found"); rows.forEach(r => { r.hidden = false; }); return;
        }
        const own = norm((box.dataset.search || "") + " " + ((box.querySelector(".k-ft") || {}).textContent || ""));
        const boxHit = words.every(w => own.indexOf(w) >= 0);
        let n = 0;
        rows.forEach(r => { const hit = boxHit || words.every(w => (own + " " + norm(r.dataset.search)).indexOf(w) >= 0); r.hidden = !hit; if (hit) n++; });
        const any = n > 0 || (boxHit && !rows.length);
        box.hidden = !any;
        if (any) { box.classList.add("k-found"); paint(box, true); shown += rows.length ? n : 1; }
      });
      const none = inp.closest("label").nextElementSibling;
      if (none && none.classList.contains("k-nomatch")) {
        const empty = words.length && !shown;
        none.hidden = !empty; none.textContent = empty ? (inp.dataset.kNone || "Nothing matches") + " “" + raw.trim() + "”" : "";
      }
      if (document.activeElement === inp && words.length) { clearTimeout(sayT); sayT = setTimeout(() => SW.say(shown ? SW.plural(shown, "result") : "Nothing matches"), 500); }
    });
  };
  document.addEventListener("input", e => { if (e.target && e.target.matches && e.target.matches("#app input[data-k-search]")) K.applySearch(); });

  /* ================= the ••• menu: Collapse all, Expand all ================= */
  let menu = null;
  K.menuOpen = () => !!menu;
  K.menu = tile => {
    closeMenu(true);
    const r = tile.getBoundingClientRect();
    const dim = document.createElement("div"); dim.className = "k-mdim"; dim.dataset.k = "menu-off";
    const m = document.createElement("div"); m.className = "k-menu"; m.id = "kMenu"; m.setAttribute("role", "menu"); m.setAttribute("aria-label", "Lists");
    m.innerHTML = `<button type="button" role="menuitem" data-k="collapse"><span>Collapse all</span>${I("collapse")}</button><button type="button" role="menuitem" data-k="expand"><span>Expand all</span>${I("expand")}</button>`;
    m.style.top = Math.round(r.bottom + 6) + "px"; m.style.right = Math.max(8, Math.round(innerWidth - r.right)) + "px";
    document.body.append(dim, m);
    tile.setAttribute("aria-expanded", "true"); tile.setAttribute("aria-controls", "kMenu");
    menu = { dim, m, tile };
    if (K.moving()) { anim(m, [{ opacity: 0, transform: "scale(.88)" }, { opacity: 1, transform: "scale(1)" }], 260, "cubic-bezier(.34,1.3,.64,1)"); anim(dim, [{ opacity: 0 }, { opacity: 1 }], 200); }
    else if (K.fading()) { anim(m, [{ opacity: 0 }, { opacity: 1 }], K.T.fade); anim(dim, [{ opacity: 0 }, { opacity: 1 }], K.T.fade); }
    setTimeout(() => { const f = m.querySelector("button"); if (f && menu && menu.m === m) f.focus({ preventScroll: true }); }, 0);
  };
  function closeMenu(quick) {
    const x = menu; if (!x) return; menu = null;
    x.tile.setAttribute("aria-expanded", "false"); x.tile.removeAttribute("aria-controls");
    if (!quick && document.contains(x.tile)) x.tile.focus({ preventScroll: true });
    if (!quick && K.motionOn) { x.m.style.pointerEvents = "none"; x.dim.style.pointerEvents = "none"; const a = anim(x.m, [{ opacity: 1 }, { opacity: 0 }], K.T.fade, "ease", "forwards"); anim(x.dim, [{ opacity: 1 }, { opacity: 0 }], K.T.fade, "ease", "forwards"); ended(a).then(() => { x.m.remove(); x.dim.remove(); }); }
    else { x.m.remove(); x.dim.remove(); }
  }
  K.closeMenu = closeMenu;
  document.addEventListener("click", e => {
    const t = e.target.closest("[data-k='dots']"); if (t && inApp(t)) { if (menu && menu.tile === t) closeMenu(); else K.menu(t); return; }
    if (!menu) return;
    if (e.target.closest("[data-k='menu-off']")) { closeMenu(); return; }
    const c = e.target.closest(".k-menu [data-k]"); if (!c) return;
    closeMenu(); K.foldAll(c.dataset.k === "expand");
  });
  document.addEventListener("keydown", e => {
    if (!menu) return;
    const items = [...menu.m.querySelectorAll("button")], i = items.indexOf(document.activeElement);
    if (e.key === "Escape") { e.preventDefault(); closeMenu(); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const n = items.length; items[(i + (e.key === "ArrowDown" ? 1 : n - 1) + (i < 0 ? 1 : 0)) % n].focus(); }
    else if (e.key === "Home" || e.key === "End") { e.preventDefault(); items[e.key === "Home" ? 0 : items.length - 1].focus(); }
    else if (e.key === "Tab") { e.preventDefault(); closeMenu(); }
  });
  addEventListener("resize", () => closeMenu(true));

  /* ================= Needs you: one person on each row ================= */
  SW.needRow = o => {
    const tone = toneOf(o.tone), b = o.button;
    const wide = b ? K.textWidth(b.label, (b.main ? "700 17px" : "700 16px") + " Inter, system-ui, sans-serif") + (b.icon ? 28 : 0) + 34 : 0;
    const under = !!b && (b.under != null ? !!b.under : wide > 140);
    const btn = b ? K.button(Object.assign({}, b, { cls: (b.main ? "primary" : "second") + " k-sm" + (b.cls ? " " + b.cls : "") })) : "";
    return `<div class="k-need ${tone}${under ? " k-under" : ""}"${o.search != null ? ` data-search="${esc(o.search)}"` : ""}${o.id ? ` data-id="${esc(o.id)}"` : ""}>
<span class="k-ndot" aria-hidden="true"></span><div class="k-ntx"><p class="k-np">${esc(o.problem)}</p><p class="k-nn"><span class="k-nname">${esc(o.name)}</span>${SW.nextBubble(o.next)}</p>${o.facts ? `<p class="k-nf">${esc(o.facts)}</p>` : ""}${under ? btn : ""}</div>${under ? "" : btn}
</div>`;
  };

  /* ================= a button answers where it was tapped ================= */
  K.answer = (btn, label, o) => {
    o = o || {}; if (!btn) return;
    if (btn.dataset.kWas == null) btn.dataset.kWas = btn.innerHTML;
    const fail = o.tone === "fail";
    btn.classList.remove("busy", "k-done", "k-fail"); btn.removeAttribute("aria-busy");
    btn.classList.add(fail ? "k-fail" : "k-done");
    btn.innerHTML = `<span class="k-tick">${I(fail ? "alert" : "check")}</span><span>${esc(label)}</span>`;
    if (fail) btn.removeAttribute("aria-disabled"); else btn.setAttribute("aria-disabled", "true");
    SW.say(label);
    if (K.moving()) anim(btn.querySelector(".k-tick"), [{ transform: "scale(.3)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], K.T.tick, POP);
    if (o.ms) setTimeout(() => K.restore(btn), o.ms);
  };
  K.restore = btn => { if (!btn || btn.dataset.kWas == null) return; btn.innerHTML = btn.dataset.kWas; delete btn.dataset.kWas; btn.classList.remove("k-done", "k-fail"); btn.removeAttribute("aria-disabled"); };
  K.busy = (btn, on) => { if (!btn) return; const y = on !== false; btn.classList.toggle("busy", y); if (y) btn.setAttribute("aria-busy", "true"); else btn.removeAttribute("aria-busy"); };
  /* a button that already answered can't be tapped twice */
  document.addEventListener("click", e => { const b = e.target.closest && e.target.closest(".k-done[aria-disabled='true']"); if (b) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

  /* ================= pages sliding in and out ================= */
  let hint = null, hintAt = 0, bounceHref = "", run = null, lastHash = location.hash, swipe = null;
  const stack = [], scrolls = {}, cache = new Map();
  K.hint = h => { hint = h; hintAt = Date.now(); };
  const takeHint = () => { const h = Date.now() - hintAt < 1000 ? hint : null; hint = null; return h; };
  K.holding = () => !!run;
  /* the addresses drawn, in order: going to the one before the last is a step back (the browser's Back, or Back in the app) */
  function track(h) {
    const i = stack.lastIndexOf(h);
    if (stack[stack.length - 1] === h) return;
    if (i >= 0 && i === stack.length - 2) stack.pop(); else if (i >= 0) stack.length = i + 1; else stack.push(h);
    if (stack.length > 60) stack.splice(0, stack.length - 60);
  }
  const parts = h => String(h || "").replace(/^#\/?/, "").split("?")[0].split("/").filter(Boolean);
  const tabRoot = p => p.length === 1 && SW.TABS.some(t => t[0] === p[0]);
  const iosTab = () => { const ua = navigator.userAgent, ios = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1); let sa = false; try { sa = matchMedia("(display-mode: standalone)").matches; } catch (e) { sa = false; } return ios && !navigator.standalone && !sa; };
  /* which way a page change moves: "push" (deeper), "pop" (back up), "tab" (a place at the bottom), "fade" (just swap) */
  K.kindOf = (from, to, h, back) => {
    if (h === "tab") return "tab";
    if (h === "back" || h === "swipe") return "pop";
    const a = parts(from), b = parts(to);
    if (!a.length || !b.length) return "fade";
    if (tabRoot(b) && (SW.TAB_OF[a[0]] || a[0]) !== b[0]) return "tab";
    if (back && iosTab()) return "fade";   /* Safari's own swipe back has already slid it */
    if (back || (b.length < a.length && b.every((s, i) => s === a[i]))) return "pop";
    if (a.join("/") === b.join("/")) return "fade";
    return "push";
  };
  /* the old page slides inside a layer of its own: a shadow root wearing the page's styles, so nothing that looks through the page
     (the app's own code, a screen reader) finds a second copy of anything while it moves */
  let shadowSheets = null;
  const canShadow = () => typeof CSSStyleSheet === "function" && "adoptedStyleSheets" in Document.prototype && !!Element.prototype.attachShadow;
  const sheetsNow = () => {
    if (shadowSheets) return shadowSheets;
    shadowSheets = [];
    [...document.styleSheets].forEach(s => { try { const c = new CSSStyleSheet(); c.replaceSync([...s.cssRules].map(r => r.cssText).join("\n")); shadowSheets.push(c); } catch (e) { SW.fail("motion styles", e); } });
    return shadowSheets;
  };
  K.layer = kind => {
    const host = document.createElement("div"); host.className = "k-layer " + kind; host.setAttribute("aria-hidden", "true"); host.inert = true;
    let room = host;
    if (canShadow()) { try { room = host.attachShadow({ mode: "open" }); room.adoptedStyleSheets = sheetsNow(); } catch (e) { SW.fail("motion layer", e); room = host; } }
    const shade = document.createElement("div"); shade.className = "k-lshade";
    return { host, room, shade };
  };
  const shellStyle = (shell, y) => { shell.style.cssText = "position:absolute;left:0;right:0;top:0;transform:translateY(" + (-y) + "px)"; };
  /* the old page is taken aside so it can slide while the new one is drawn in its place */
  function aside(app, main, kind) {
    const y = scrollY;
    main.querySelectorAll(".actionbar").forEach(ab => { const r = ab.getBoundingClientRect(); Object.assign(ab.style, { position: "absolute", top: (r.top + y) + "px", bottom: "auto" }); });
    const bar = main.querySelector(":scope > .bar"); if (bar && getComputedStyle(bar).position === "sticky") Object.assign(bar.style, { position: "relative", top: y + "px" });
    main.querySelectorAll("[id]").forEach(e => e.removeAttribute("id"));
    main.querySelectorAll("[name]").forEach(e => e.removeAttribute("name"));
    const L = K.layer(kind === "push" ? "k-under" : "k-over");
    const shell = document.createElement("div"); shell.className = app.className; shellStyle(shell, y);
    shell.appendChild(main);
    L.room.append(shell, L.shade);
    document.body.appendChild(L.host);
    return { layer: L.host, shell, shade: L.shade, y };
  }
  /* the new page's own bottom button keeps its place on screen while the page moves */
  function pin(main) {
    const mr = main.getBoundingClientRect(), list = [];
    main.querySelectorAll(":scope > .actionbar").forEach(ab => { const r = ab.getBoundingClientRect(); list.push(ab); Object.assign(ab.style, { position: "absolute", top: (r.top - mr.top) + "px", bottom: "auto" }); });
    return () => list.forEach(ab => { ab.style.position = ""; ab.style.top = ""; ab.style.bottom = ""; });
  }
  function finishRun() {
    const r = run; if (!r) return; run = null;
    r.anims.concat(r.mainAnim ? [r.mainAnim] : []).forEach(a => { try { if (a && a.playState !== "finished") a.finish(); } catch (e) { SW.fail("motion", e); } });
    r.clean();
    setTimeout(K.checkUrgent, 0);
  }
  K.finish = finishRun;
  /* the page was drawn again while it slides (new records came in): the new copy carries on from the same point */
  function follow(r) {
    const nm = document.querySelector("#app > .app > .main"); if (!nm || nm === r.main) return;
    const t = r.mainAnim ? r.mainAnim.currentTime : null;
    if (r.unpin) r.unpin();
    r.cls.forEach(c => nm.classList.add(c));
    r.unpin = r.cls.indexOf("k-sliding") >= 0 ? pin(nm) : null;
    const a = anim(nm, r.frames, r.ms, r.easing);
    if (a && t != null) { try { a.currentTime = t; } catch (e) { SW.fail("motion", e); } }
    r.main = nm; r.mainAnim = a;
    ended(a).then(() => { if (run === r && r.mainAnim === a) finishRun(); });
  }
  function keep(hash, shell) { if (!hash || !shell) return; cache.delete(hash); cache.set(hash, shell); while (cache.size > 5) cache.delete(cache.keys().next().value); }
  /* main.js, before it draws a different page */
  K.leave = () => {
    const from = lastHash, to = location.hash, h = takeHint(), back = stack.length >= 2 && stack[stack.length - 2] === to;
    finishRun();
    if (!K.motionOn || from === to) return null;
    const app = document.querySelector("#app > .app"), main = app && app.querySelector(":scope > .main");
    if (!main) return null;                       /* from a sign-in or loading page: nothing slides */
    scrolls[from] = scrollY;
    let kind = K.kindOf(from, to, h, back);
    const up = kind === "pop" || back;
    if (K.reduced() && kind !== "tab") kind = "fade";
    const t = { kind, from, to, y: up ? scrolls[to] || 0 : 0, sw: h === "swipe" ? swipe : null };
    swipe = null;
    /* a swipe from the edge: the page carries on from where the finger left it */
    if (t.sw) { main.style.transform = ""; main.classList.remove("k-sliding", "k-front"); if (t.sw.unpin) t.sw.unpin(); }
    if (kind === "pop") cache.delete(to);
    if (kind === "push" || kind === "pop") t.side = aside(app, main, kind);
    if (t.sw && t.sw.under) { t.sw.under.remove(); t.sw.under = null; }
    return t;
  };
  /* main.js, after it drew the new page and scrolled it */
  K.enter = t => {
    const main = document.querySelector("#app > .app > .main");
    if (!main) { if (t.side) t.side.layer.remove(); return; }
    const anims = [], r = { t, anims, main, cls: [], unpin: null, frames: null, ms: 0, easing: "ease-out", mainAnim: null };
    const go1 = () => { r.mainAnim = anim(main, r.frames, r.ms, r.easing); };
    if (t.kind === "tab" || t.kind === "fade") {
      r.frames = [{ opacity: 0 }, { opacity: 1 }]; r.ms = t.kind === "tab" && !K.reduced() ? K.T.tab : K.T.fade; go1();
      if (t.kind === "tab" && K.moving()) { const tab = bounceHref && document.querySelector('#app .tabs .tab[href="' + CSS.escape(bounceHref) + '"] .ic'); if (tab) anims.push(anim(tab, [{ transform: "scale(.8)" }, { transform: "scale(1.12)", offset: 0.6 }, { transform: "scale(1)" }], K.T.bounce, POP)); }
      bounceHref = "";
      r.clean = () => {};
    } else {
      bounceHref = "";
      const side = t.side, p = t.sw ? Math.max(0, Math.min(1, t.sw.p)) : 0, dur = Math.max(160, Math.round(K.T.page * (1 - p)));
      r.unpin = pin(main); r.easing = EASE;
      if (t.kind === "push") {
        r.cls = ["k-sliding", "k-front"]; r.frames = [{ transform: "translateX(100%)" }, { transform: "translateX(0)" }]; r.ms = K.T.page;
        anims.push(anim(side.layer, [{ transform: "translateX(0)" }, { transform: "translateX(-28%)" }], K.T.page, EASE, "forwards"));
        anims.push(anim(side.shade, [{ opacity: 0 }, { opacity: 1 }], K.T.page, "ease", "forwards"));
      } else {
        r.cls = ["k-sliding", "k-back"]; r.frames = [{ transform: "translateX(" + (-28 * (1 - p)) + "%)" }, { transform: "translateX(0)" }]; r.ms = dur;
        const shade = document.createElement("div"); shade.className = "k-shade"; shade.setAttribute("aria-hidden", "true"); document.body.appendChild(shade); side.extra = shade;
        anims.push(anim(shade, [{ opacity: 1 - p }, { opacity: 0 }], dur, "ease", "forwards"));
        anims.push(anim(side.layer, [{ transform: "translateX(" + (p * 100) + "%)" }, { transform: "translateX(100%)" }], dur, EASE, "forwards"));
      }
      r.cls.forEach(c => main.classList.add(c)); go1();
      r.clean = () => {
        if (r.main) r.main.classList.remove("k-sliding", "k-front", "k-back"); if (r.unpin) r.unpin();
        if (side.extra) side.extra.remove();
        side.layer.remove();
        if (t.kind === "push") { side.shell.style.transform = "translateY(" + (-side.y) + "px)"; keep(t.from, side.shell); }
      };
    }
    run = r;
    const a = r.mainAnim;
    Promise.all(anims.concat([a]).map(ended)).then(() => { if (run === r && r.mainAnim === a) finishRun(); });
  };
  /* main.js, after every draw */
  K.drawn = () => {
    lastHash = location.hash; track(lastHash);
    if (run && run.main && !run.main.isConnected) follow(run);
    K.applySearch();
    if (menu && !document.contains(menu.tile)) closeMenu(true);
    K.refreshPop();
    if (!run) setTimeout(K.checkUrgent, 0);
    reopenOnce();
  };
  /* taps that say which way the next page moves */
  document.addEventListener("click", e => {
    const a = e.target.closest && e.target.closest("#app .tabs .tab");
    if (a) {
      const href = a.getAttribute("href") || "", here = parts(location.hash);
      /* the tab of the page you're on, at its top level: it scrolls back to the top, as on an iPhone */
      if (here.length === 1 && parts(href).join("/") === (SW.TAB_OF[here[0]] || here[0])) { e.preventDefault(); scrollTo({ top: 0, behavior: K.moving() ? "smooth" : "auto" }); const ic = a.querySelector(".ic"); if (K.moving() && ic) anim(ic, [{ transform: "scale(.8)" }, { transform: "scale(1.12)", offset: 0.6 }, { transform: "scale(1)" }], K.T.bounce, POP); return; }
      K.hint("tab"); bounceHref = href; return;
    }
    /* (a swipe from the edge taps Back itself: its own hint stays) */
    if (e.target.closest && e.target.closest("#app [data-back]") && !(hint === "swipe" && Date.now() - hintAt < 500)) K.hint("back");
  }, true);

  /* a swipe in from the left edge goes back (phones; Safari in a browser tab already does this itself) */
  K.edgeOk = () => K.motionOn && innerWidth < 1024 && !iosTab();
  let edge = null;
  const touchOf = e => (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || null;
  document.addEventListener("touchstart", e => {
    edge = null;
    if (!K.edgeOk() || run || menu || (SW.sheet && SW.sheet.isOpen())) return;
    const t = touchOf(e); if (!t || (e.touches && e.touches.length > 1) || t.clientX > 20) return;
    const back = document.querySelector("#app .top .back[data-back]"), main = document.querySelector("#app > .app > .main");
    if (!back || !main) return;
    edge = { x0: t.clientX, y0: t.clientY, t0: performance.now(), dx: 0, on: false, back, main, W: innerWidth };
  }, { passive: true });
  document.addEventListener("touchmove", e => {
    if (!edge) return;
    const t = touchOf(e); if (!t) return;
    const dx = t.clientX - edge.x0, dy = t.clientY - edge.y0;
    if (!edge.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { edge = null; return; }
      if (dx < 8) return;
      edge.on = true; startEdge(edge);
    }
    if (e.cancelable) e.preventDefault();
    moveEdge(edge, Math.max(0, dx));
  }, { passive: false });
  const endTouch = () => { const g = edge; edge = null; if (g && g.on) endEdge(g); };
  document.addEventListener("touchend", endTouch); document.addEventListener("touchcancel", endTouch);
  function startEdge(g) {
    g.unpin = pin(g.main);
    g.main.classList.add("k-sliding", "k-front");
    const hit = [...cache.keys()].reverse().find(h => parts(h).join("/") === String(g.back.dataset.back).split("?")[0].replace(/^\/+/, ""));
    const shell = hit ? cache.get(hit) : null, L = K.layer("k-under");
    L.shade.style.opacity = "1";
    if (shell) L.room.appendChild(shell);
    L.room.appendChild(L.shade);
    L.host.style.transform = "translateX(-28%)";
    document.body.appendChild(L.host);
    g.under = L.host; g.shade = L.shade; g.hit = hit; g.shell = shell;
  }
  function moveEdge(g, dx) {
    g.dx = dx; const p = Math.min(1, dx / g.W);
    g.main.style.transform = "translateX(" + dx + "px)";
    g.under.style.transform = "translateX(" + (-28 * (1 - p)) + "%)";
    g.shade.style.opacity = String(1 - p);
  }
  function endEdge(g) {
    const speed = g.dx / Math.max(1, performance.now() - g.t0), p = Math.min(1, g.dx / g.W);
    if (p > 0.35 || speed > 0.5) {
      const before = location.hash;
      swipe = { p, under: g.under, unpin: g.unpin }; K.hint("swipe");
      g.back.click();
      /* Back asked first (something unsaved): the page springs back */
      setTimeout(() => { if (location.hash === before && swipe) { swipe = null; hint = null; springEdge(g); } }, 400);
      return;
    }
    springEdge(g);
  }
  /* not far enough: it springs back */
  function springEdge(g) {
    const from = g.main.style.transform || "translateX(0)", a1 = anim(g.main, [{ transform: from }, { transform: "translateX(0)" }], 300, EASE);
    const a2 = anim(g.under, [{ transform: g.under.style.transform || "translateX(0)" }, { transform: "translateX(-28%)" }], 300, EASE, "forwards");
    g.main.style.transform = "";
    Promise.all([ended(a1), ended(a2)]).then(() => { g.main.classList.remove("k-sliding", "k-front"); if (g.unpin) g.unpin(); if (g.hit && g.shell) keep(g.hit, g.shell); g.under.remove(); });
  }

  /* ================= the texts bubble and its window ================= */
  SW.itemActs = SW.itemActs || {};
  /* worked out once each time the app's state changes (the bubble, its window and the urgent check all read it) */
  let itemsNow = null;
  SW.watch(() => { itemsNow = null; });
  K.items = () => {
    if (itemsNow) return itemsNow;
    const w = SW.state.ws;
    /* (Inbox, Dec 20) each item goes through SW.itemDecor when it's there: Call and Text as links, a picture's read value, the app's answer */
    try { itemsNow = ((SW.kitTestItems ? SW.kitTestItems(w) : SW.actionItems && w ? SW.actionItems(w) : null) || []).map(x => (SW.itemDecor ? SW.itemDecor(x) : x)); }
    catch (e) { SW.fail("texts that need you", e); itemsNow = []; }
    return itemsNow;
  };
  /* (Inbox, Dec 20) a possible accident goes on top (picture 05, as SW.actionItems orders them), then the other urgent ones, then oldest */
  const rankOf = x => (x.kind === "accident" ? 0 : x.urgent ? 1 : 2);
  K.queue = list => (list || []).filter(x => x && x.id != null && !x.done).slice()
    .sort((a, b) => rankOf(a) - rankOf(b) || (+a.at || 0) - (+b.at || 0) || String(a.id).localeCompare(String(b.id)));
  K.fab = tab => {
    if (!K.bubbleOn || tab === "inbox") return "";
    const list = K.queue(K.items()), n = list.length; if (!n) return "";
    const hot = list.some(x => x.urgent);
    return `<button class="k-fab${hot ? " hot" : ""}" type="button" data-k="fab" aria-label="${esc(n === 1 ? "1 text needs you" : n + " texts need you")}${hot ? ", one is urgent" : ""}">${I("chat")}<span class="k-badge" aria-hidden="true">${n}</span></button>`;
  };
  K.pictureUrl = p => { const u = String((p && (p.url || p.fileId)) || ""); if (/^(https:|data:image\/|blob:)/i.test(u)) return u; try { return (SW.pictureUrl && SW.pictureUrl(p.fileId, p)) || ""; } catch (e) { SW.fail("picture", e); return ""; } };
  const readOf = r => { if (!r) return null; const o = typeof r === "string" ? { value: r } : { value: r.value || r.text || r.title || "", line: r.line || r.sub || "" }; o.value = String(o.value).replace(/^read from the picture:\s*/i, ""); return o.value ? o : null; };
  const clip = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };
  /* (Inbox, Dec 20) only the label's first letter is lowered, so a name in it keeps its capital ("waiting for Ben’s answer") */
  K.summaryOf = it => { const w = it.what || {}; if (w.text) return "“" + clip(w.text, 48) + "”"; const r = w.picture ? readOf(w.picture.read) : null, l = String(it.label || ""); return (l.charAt(0).toLowerCase() + l.slice(1) + (r ? " " + r.value : "")).trim(); };
  let pop = null;   /* { id, skip: Set (done here), seen: Set (shown here), lock, html } while the window is open */
  const live = list => list.filter(x => !(pop && pop.skip.has(x.id)));
  /* Next: an urgent one not shown yet in this window (it arrived meanwhile), else the one after this, round to the first */
  function nextOf(it, list) {
    if (list.length < 2) return null;
    const i = list.findIndex(x => x.id === it.id), after = list.slice(i + 1).concat(list.slice(0, Math.max(0, i))).filter(x => x.id !== it.id);
    return after.find(x => x.urgent && pop && !pop.seen.has(x.id)) || after[0] || null;
  }
  function whatHtml(it) {
    const w = it.what || {};
    if (w.picture) {
      const url = K.pictureUrl(w.picture), r = readOf(w.picture.read);
      /* (Inbox, Dec 20) while the picture is on its way it says so (SW.picturePending, from the Inbox's picture reader) */
      const coming = !url && SW.picturePending && SW.picturePending(w.picture.fileId);
      return `<div class="k-ppic${url ? "" : " none"}">${url ? `<img src="${esc(url)}" alt="${esc((it.label || "Picture") + " from " + (it.name || "the driver"))}"><button class="k-pzoom" type="button" data-k="pop-zoom" aria-label="Make the picture bigger" aria-pressed="false">${I("search")}</button>` : `<span class="k-ppn">${I("doc")}<span>${coming ? "Loading the picture" : "The picture isn’t on this phone"}</span></span>`}</div>`
        + (r ? `<div class="k-pread">${I("check")}<p class="k-pr1">Read from the picture: ${esc(r.value)}</p>${r.line ? `<p class="k-pr2">${esc(r.line)}</p>` : ""}</div>` : "");
    }
    return w.text != null && w.text !== "" ? `<p class="k-pw">${esc(w.text)}</p>` : "";
  }
  /* (Inbox, Dec 20) a label needs a space after its colon, so a time ("checked in 4:59") is never cut into a label */
  const noteHtml = n => { const m = /^([^:“"]{3,40}):\s+(.*)$/.exec(String(n)); return m ? `<b>${esc(m[1])}:</b> ${esc(m[2])}` : esc(n); };
  function popHtml(it, list) {
    const n = list.length, i = list.findIndex(x => x.id === it.id), nx = nextOf(it, list), tone = toneOf(it.tone);
    const sub = [it.store, it.truck ? "truck " + it.truck : "", K.clock(it.at)].filter(Boolean).join(" · ");
    /* (Inbox, Dec 20) the window has room for a button's long words ("Find a driver for Maya’s route", "Call Maya": picture 39) */
    const btns = (it.buttons || []).filter(b => b && b.label), main = btns.filter(b => b.main), rest = btns.filter(b => !b.main), lab = b => b.long || b.label;
    const mw = main.length ? K.textWidth(lab(main[0]), "700 17px Inter, system-ui, sans-serif") + (main[0].icon ? 26 : 0) + 30 : 0;
    /* (Inbox, Dec 20) the other button's words must fit too ("Give it back to Maya" beside "Keep Alex"), else one under the other */
    const room = Math.min(innerWidth, 640) - 32 - 10, ow = rest.reduce((m, b) => Math.max(m, K.textWidth(lab(b), "700 16px Inter, system-ui, sans-serif") + (b.icon ? 26 : 0) + 26), 0);
    const stack = btns.length > 2 || (rest.length > 0 && (mw > room * 0.59 || ow > room * 0.41));
    const one = b => { const cls = "btn " + (b.main ? "primary" : "second") + " k-pb", inner = (b.icon ? I(b.icon) : "") + `<span>${esc(lab(b))}</span>`;
      return b.href ? `<a class="${cls}" href="${esc(b.href)}" data-k="pop-link" data-id="${esc(it.id)}">${inner}</a>` : `<button class="${cls}" type="button" data-k="pop-act" data-act="${esc(b.act || "")}" data-id="${esc(it.id)}">${inner}</button>`; };
    const order = stack ? main.concat(rest) : rest.concat(main);
    return `<div class="k-pop" data-item="${esc(it.id)}">
<div class="k-ph"><span class="av k-pav" aria-hidden="true">${esc(SW.initials(it.name) || "?")}</span><div class="k-phx"><h2 class="k-pn" id="kpN">${esc(it.name || "")}</h2>${sub ? `<p class="k-ps">${esc(sub)}</p>` : ""}</div><span class="k-pof">${esc((i + 1) + " of " + n)}</span></div>
<p class="k-pk ${tone}">${esc(it.label || "")}</p>
${whatHtml(it)}${it.note ? `<div class="k-pnote">${noteHtml(it.note)}</div>` : ""}
${order.length ? `<div class="k-pbtns${stack ? " k-stack" : ""}">${order.map(one).join("")}</div>` : ""}
${nx ? `<button class="k-pnext" type="button" data-k="pop-next" data-id="${esc(nx.id)}"><span class="k-pnt"><b>Next: ${esc(SW.first(nx.name) || nx.name || "")}</b> · ${esc(K.summaryOf(nx))}</span>${I("right")}</button>` : `<button class="btn second k-pclose" type="button" data-sheet="close">Close</button>`}
</div>`;
  }
  K.popOpen = () => !!(pop && document.querySelector("#sheet .k-pop"));
  K.popItem = () => (pop ? pop.id : null);
  K.openPop = (id, how) => {
    const list = K.queue(K.items()); if (!list.length) return;
    const cur = list.find(x => x.id === id) || list[0];
    pop = { id: cur.id, skip: new Set(), seen: new Set([cur.id]), lock: false, html: "" };
    const html = popHtml(cur, list); pop.html = html;
    SW.sheet.open({ raw: true, cls: "k-popup", labelledby: "kpN", closeLabel: "Shrink back to the texts bubble", body: html, shrink: ".k-fab",
      onClose: () => { pop = null; setTimeout(K.checkUrgent, 60); } });
    if (how === "urgent") SW.say("Urgent: " + (cur.name || "") + ", " + (cur.label || ""));
  };
  K.refreshPop = () => {
    if (!K.popOpen()) return;
    if (pop.lock) { pop.again = true; return; }
    const list = live(K.queue(K.items()));
    if (!list.length) { SW.sheet.close(true); return; }
    let cur = list.find(x => x.id === pop.id); const moved = !cur;
    if (!cur) cur = list.find(x => x.id === pop.after) || list[0];
    const box = document.querySelector("#sheet .shb");
    pop.id = cur.id; pop.seen.add(cur.id);
    const html = popHtml(cur, list);
    if (!box || html === pop.html) return;
    pop.html = html; box.innerHTML = html;
    if (moved) slideIn(box);
  };
  function slideIn(box) {
    const el = box.querySelector(".k-pop"); if (!el) return;
    if (K.moving()) anim(el, [{ opacity: 0, transform: "translateX(28px)" }, { opacity: 1, transform: "translateX(0)" }], 240, EASE);
    else if (K.fading()) anim(el, [{ opacity: 0 }, { opacity: 1 }], K.T.fade);
    const h = el.querySelector(".k-pn"); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  }
  function showItem(id) {
    if (!K.popOpen()) return;
    const list = live(K.queue(K.items())), it = list.find(x => x.id === id); if (!it) { K.refreshPop(); return; }
    const box = document.querySelector("#sheet .shb"); pop.id = it.id; pop.seen.add(it.id); pop.html = popHtml(it, list); box.innerHTML = pop.html; slideIn(box);
  }
  document.addEventListener("click", e => {
    const fab = e.target.closest("[data-k='fab']"); if (fab && inApp(fab)) { K.openPop(); return; }
    if (!K.popOpen()) return;
    const nx = e.target.closest("#sheet [data-k='pop-next']"); if (nx) { if (!pop.lock) showItem(nx.dataset.id); return; }
    const z = e.target.closest("#sheet [data-k='pop-zoom']"); if (z) { const p = z.closest(".k-ppic"), on = !p.classList.contains("k-zoom"); p.classList.toggle("k-zoom", on); z.setAttribute("aria-pressed", String(on)); z.setAttribute("aria-label", on ? "Make the picture smaller" : "Make the picture bigger"); return; }
    const b = e.target.closest("#sheet [data-k='pop-act']"); if (!b || pop.lock) return;
    const it = K.items().find(x => x.id === b.dataset.id), act = b.dataset.act, fn = (SW.itemActs || {})[act];
    if (!it) return;
    if (!fn) { SW.fail("texts window", new Error("nothing answers " + act), "That button isn’t ready yet. Open the driver’s texts in the Inbox."); return; }
    const me = pop, order = live(K.queue(K.items()));   /* (the list as it was when tapped: the one after this one comes next) */
    me.lock = true; K.busy(b);
    Promise.resolve().then(() => fn(it, { where: "bubble", btn: b })).then(r => {
      K.busy(b, false);
      if (pop !== me) return;
      if (r && r.close) { me.lock = false; SW.sheet.close(true); return; }
      K.answer(b, (r && r.answer) || "Done");
      me.after = (nextOf(it, order) || {}).id;
      me.skip.add(it.id);
      setTimeout(() => { if (pop !== me) return; me.lock = false; me.again = false; K.refreshPop(); }, 700);
    }, err => {
      K.busy(b, false); if (pop !== me) return; me.lock = false;
      K.answer(b, (err && err.say) || "Didn’t go: try again", { tone: "fail" }); SW.fail("texts window " + act, err);
    });
  });
  const POPPED = "sw.kit.popped", popped = new Set(store.get(POPPED) || []);
  K.checkUrgent = () => {
    if (!K.popOn || !K.bubbleOn || run || menu || (SW.sheet && SW.sheet.isOpen()) || !document.querySelector("#app > .app")) return;
    const u = K.queue(K.items()).find(x => x.urgent && !popped.has(x.id)); if (!u) return;
    popped.add(u.id); store.set(POPPED, [...popped].slice(-200));
    K.openPop(u.id, "urgent");
  };
  K.forgetPopped = () => { popped.clear(); store.set(POPPED, []); };
  /* an urgent one that came while another window was open shows once that window goes */
  document.addEventListener("sw:sheet-closed", () => setTimeout(K.checkUrgent, 60));

  /* a keyed window the phone dropped (the app reloaded while it was open) comes back with what was typed */
  let reopened = false;
  function reopenOnce() {
    if (reopened || !document.querySelector("#app > .app") || !SW.sheet || !SW.sheet.pending) return;
    reopened = true;
    const d = SW.sheet.pending(); if (!d || SW.sheet.isOpen()) return;
    const r = SW.sheet.reopeners().find(x => String(d.key).indexOf(x[0]) === 0);
    if (r) { try { r[1](d.key); } catch (e) { SW.fail("open the window again", e); } }
  }
})(window.SW);
