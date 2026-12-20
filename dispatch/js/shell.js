/* SolidWave Dispatch: the frame around every page. A phone gets the navy top and the five places at the bottom; a computer
   (1024 wide and up) gets the navy rail at the left and the white bar at the top. */
"use strict";
(function (SW) {
  const esc = SW.esc, I = SW.icon;

  /* the five places, in the guide's order (DESIGN.md: Morning, Schedule, Groups, Inbox and More) */
  SW.TABS = [["morning", "Morning", "sunrise"], ["schedule", "Schedule", "calendar"], ["groups", "Groups", "people"], ["inbox", "Inbox", "message"], ["more", "More", "grid"]];

  SW.tabs = active => `<nav class="tabs on-navy" aria-label="Main">${SW.TABS.map(([id, label, ic]) =>
    `<a class="tab" href="#/${id}"${id === active ? ' aria-current="page"' : ""}>${I(ic)}<span class="lb">${label}</span></a>`).join("")}</nav>`;

  /* the navy top of a phone page: title, the line under it (what it's about), and one square shortcut
     (a page in the app, the tracker in its own window, or an action on this page). Back names the page it returns to, and
     the change being made there, so leaving with something unsaved asks first */
  SW.top = o => {
    const t = o.tile;
    const tile = !t ? "" : t.act ? `<button class="tile" type="button" data-g="${esc(t.act)}" aria-label="${esc(t.label)}">${I(t.icon)}</button>`
      : `<a class="tile" href="${esc(t.href)}"${t.ext ? ' target="_blank" rel="noopener"' : ""} aria-label="${esc(t.label)}">${I(t.icon)}</a>`;
    return `<header class="top on-navy">
  ${o.back ? `<button class="back" type="button" data-back="${esc(o.back)}"${o.draft ? ` data-draft="${esc(o.draft)}"` : ""} aria-label="Back">${I("back")}</button>` : ""}
  <div class="heads"><h1 class="title">${esc(o.title)}</h1>${o.sub != null ? `<div class="sub">${o.subHtml || esc(o.sub)}</div>` : ""}</div>
  ${tile}
</header>`;
  };

  /* the computer's rail: Operations, then the company's own settings, then who is signed in */
  SW.rail = active => {
    const u = SW.state.user || {}, me = SW.me ? SW.me() : {}, owner = SW.role() === "owner";
    const item = (id, label, ic, count) => `<a class="ri" href="#/${id}"${id === active || active.indexOf(id + "/") === 0 ? ' aria-current="page"' : ""}>${I(ic)}<span>${label}</span>${count ? `<span class="cnt" aria-label="${count} unread">${count}</span>` : ""}</a>`;
    const name = me.name || u.name || u.email || "", role = SW.roleWord();
    return `<nav class="rail on-navy" aria-label="Main">
  <div class="rb">${SW.wave()}<div class="rbt"><div class="n">SolidWave</div><div class="p">DISPATCH</div></div></div>
  <div class="sect">Operations</div>
  ${item("morning", "Morning", "sunrise")}${item("schedule", "Schedule", "calendar")}${item("inbox", "Inbox", "message")}${item("groups", "Groups", "people")}
  <div class="grow"></div>
  ${owner ? `<div class="low">${item("more/texting", "Texting setup", "phone")}<a class="ri" href="${esc(SW.TRACKER_URL)}" target="_blank" rel="noopener">${I("link")}<span>Open Tracker</span></a></div>` : ""}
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
     The page's one main action sits just above the bottom places (and above the keyboard while typing) */
  SW.frame = o => `<div class="app has-rail">
  ${SW.rail(o.active)}
  <div class="main">
    ${SW.bar()}
    ${SW.top(o.top)}
    <main class="page${o.narrow ? " narrow" : ""}${o.action ? " has-action" : ""}" id="main" tabindex="-1">
      ${SW.previewBand ? SW.previewBand() : ""}
      <div class="dtitle"><div class="heads"><h1>${esc(o.top.title)}</h1>${o.top.sub != null ? `<div class="sub">${esc(o.top.dsub || o.top.sub)}</div>` : ""}</div></div>
      <div class="body">${o.body}</div>
    </main>
    ${o.action ? `<div class="actionbar">${o.action}</div>` : ""}
  </div>
  ${SW.tabs(o.tab || o.active.split("/")[0])}
</div>`;

  /* ---------- a sheet from the bottom: a quick choice or a question, over the page (which stays where it was) ---------- */
  SW.sheet = (() => {
    let opener = null, onAct = null;
    const root = () => document.getElementById("sheet");
    const focusables = el => [...el.querySelectorAll("button:not([disabled]), input:not([disabled]), select, a[href], [tabindex='0']")];
    function open(o) {
      close(true);
      opener = document.activeElement;
      onAct = o.onAct || null;
      const el = document.createElement("div");
      el.id = "sheet"; el.className = "sheet-root";
      el.innerHTML = `<div class="dim" data-sheet="close"></div>
<div class="sh" role="dialog" aria-modal="true" aria-labelledby="shT"${o.desc ? ' aria-describedby="shD"' : ""}>
  <div class="handle" aria-hidden="true"></div>
  <div class="shh"><h2 id="shT">${esc(o.title)}</h2><button class="x" type="button" data-sheet="close" aria-label="Close">${I("x")}</button></div>
  ${o.desc ? `<p class="shd" id="shD">${esc(o.desc)}</p>` : ""}
  ${o.body ? `<div class="shb">${o.body}</div>` : ""}
  ${o.actions ? `<div class="sha btn-row">${o.actions}</div>` : ""}
</div>`;
      document.body.appendChild(el);
      const app = document.getElementById("app"); if (app) app.inert = true;
      document.documentElement.classList.add("sheet-open");
      const f = el.querySelector("[data-first]") || focusables(el.querySelector(".sh"))[1] || el.querySelector(".x");
      setTimeout(() => { if (f) f.focus(); }, 0);
    }
    function close(quiet) {
      const el = root(); if (!el) return;
      el.remove();
      const app = document.getElementById("app"); if (app) app.inert = false;
      document.documentElement.classList.remove("sheet-open");
      if (!quiet && opener && document.contains(opener)) opener.focus();
      opener = null; onAct = null;
    }
    document.addEventListener("click", e => {
      const el = root(); if (!el || !el.contains(e.target)) return;
      if (e.target.closest("[data-sheet='close']")) { close(); return; }
      const b = e.target.closest("[data-sheet-act]");
      if (b && onAct) onAct(b.dataset.sheetAct, b);
    });
    document.addEventListener("keydown", e => {
      const el = root(); if (!el) return;
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      if (e.key === "Tab") {   /* the keyboard stays in the sheet while it's open */
        const f = focusables(el.querySelector(".sh")); if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    });
    return { open, close, isOpen: () => !!root() };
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
