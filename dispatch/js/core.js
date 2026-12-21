/* SolidWave Dispatch: small shared helpers (escaping, icons, the app's state, moving between pages, short messages). */
"use strict";
window.SW = window.SW || {};
/* (Dec 20, the owner's iPhone) what app.css needs to know about the phone, kept on <html>:
   ios-app   opened from an iPhone's home screen: the title stays clear of the phone's own blurred top
   no-ring   a touch screen: no keyboard outline around things the app focuses by itself, until Tab or an arrow key is really pressed */
(function () {
  const html = document.documentElement;
  const touch = () => { try { return matchMedia("(hover: none) and (pointer: coarse)").matches; } catch (e) { return false; } };
  html.classList.toggle("ios-app", navigator.standalone === true);
  html.classList.toggle("no-ring", touch());
  addEventListener("keydown", e => { if (/^(Tab|Arrow(Up|Down|Left|Right))$/.test(e.key)) html.classList.remove("no-ring"); }, true);
  addEventListener("pointerdown", () => { html.classList.toggle("no-ring", touch()); }, true);
})();
(function (SW) {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  SW.esc = esc;

  /* icons on the design's 24-unit grid (taken from docs/solidwave/screens/*.svg) */
  const P = {
    sunrise: "M2 18h20 M5 21h14 M6 15a6 6 0 0112 0 M12 2v4 M3 7l2 2 M21 7l-2 2 M2 14h1 M21 14h1",
    calendar: "M6 5h12q3 0 3 3v11q0 2-2 2H5q-2 0-2-2V7q0-2 3-2 M3 10h18 M8 3v4 M16 3v4 M8 14h2 M14 14h2 M8 17h2",
    people: "M9 4a4 4 0 1 0 .01 0M2 21v-2a6 5 0 016-5h2a6 5 0 016 5v2M16 4a4 4 0 010 8 M18 15q4 1 4 6",
    message: "M6 4h12q3 0 3 3v8q0 3-3 3H9l-5 3v-4q-1-1-1-3V7q0-3 3-3 M8 9h8 M8 13h5",
    grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
    bell: "M5 11a7 7 0 0114 0q0 4 2 6H3q2-2 2-6M9 20q3 4 6 0M12 2v2",
    down: "M5 9l7 7 7-7", right: "M9 5l7 7-7 7", back: "M15 5l-7 7 7 7",
    warn: "M12 3L1.8 21h20.4z M12 9v5 M12 17v.15",
    check: "M4 12l5 5L20 6", x: "M5 5l14 14M5 19L19 5",
    truck: "M2 17V5h12v12H8 M14 9h4l4 5v3h-2 M4 17H2 M14 17h2 M6 15a2.5 2.5 0 100 5 2.5 2.5 0 000-5 M18 15a2.5 2.5 0 100 5 2.5 2.5 0 000-5",
    clock: "M12 2a10 10 0 1 0 .01 0M12 6v6l4 2",
    sliders: "M3 7h4 M11 7h10 M9 5a2 2 0 1 0 .01 0 M3 17h10M17 17h4 M15 15a2 2 0 1 0 .01 0",
    nav: "M3 11L21 3l-8 18-2-8z", send: "M3 4l18 8-18 8 3-8z M6 12h15",
    layers: "M2 7l10-5 10 5-10 5z M2 12l10 5 10-5M2 17l10 5 10-5", play: "M6 4l13 8-13 8z",
    doc: "M5 2h10l5 5v15H5z M14 2v6h6M9 12h7M9 16h5", bars: "M4 20v-7M10 20V6M16 20V9M22 20V3",
    briefcase: "M3 8h18v13H3z M8 8V5q0-2 2-2h4q2 0 2 2v3 M3 13h18M10 12v3h4v-3",
    phone: "M4 3h4l2 5-3 3q2 4 6 6l3-3 5 2v4q-1 3-6 1A22 22 0 013 9Q1 3 4 3z",
    link: "M10 13a5 5 0 007 0l3-3a5 5 0 00-7-7l-2 2 M14 11a5 5 0 00-7 0l-3 3a5 5 0 007 7l2-2",
    shield: "M12 2l8 3v6q0 7-8 11-8-4-8-11V5z M8 12l3 3 5-6",
    store: "M3 10l2-6h14l2 6q0 5-6 2-3 3-6 0-6 3-6-2 M5 14v7h14v-7 M10 21v-5h4v5",
    arrow: "M4 12h16m-6-6 6 6-6 6", lock: "M5 10h14v11H5zM8 10V7a4 4 0 018 0v3 M12 14v3",
    search: "M10 3a7 7 0 1 0 .01 0 M16 16l5 5", alert: "M12 2a10 10 0 1 0 .01 0 M12 7v6 M12 16.5v.15",
    plus: "M5 12h14M12 5v14", pencil: "M4 16L17 3l4 4L8 20l-5 1z M14 6l4 4", pin: "M12 22Q4 14 4 10a8 8 0 0116 0q0 4-8 12z M12 7a3 3 0 1 0 .01 0",
    cash: "M3 5h18v14H3z M12 9a3 3 0 1 0 .01 0M6 12h.1M18 12h.1", okc: "M12 2a10 10 0 1 0 .01 0M7 12l3 3 7-7",
    trash: "M4 7h16 M9 7V4h6v3 M6 7l1 14h10l1-14 M10 11v6 M14 11v6",
    refresh: "M3 11a9 9 0 019-8q6 0 9 6M21 4v5h-5 M21 13a9 9 0 01-9 8q-6 0-9-6M3 20v-5h5", moon: "M20 15A9 9 0 119 3a9 9 0 0011 12z",
    flag: "M5 22V3q3-2 7 0t8 0v10q-4 2-8 0t-7 0", copy: "M7 8h13v14H7zM4 17H3V3h13v1", swap: "M3 7h17l-4-4M21 17H4l4 4", bolt: "M14 2L4 14h7l-1 8 10-12h-7z"
  };
  SW.icon = (name, cls) => `<svg class="ic${cls ? " " + cls : ""}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${P[name]}"/></svg>`;
  /* a page's own icons, added from its own file (same 24-unit grid; a name already taken is kept) */
  SW.addIcons = o => Object.keys(o || {}).forEach(k => { if (!P[k]) P[k] = o[k]; });

  /* the clock everything reads: the real time, or the test copy's pretend time (?today=…&now=…) */
  SW.now = () => (SW.fixtureNow ? SW.fixtureNow() : Date.now());
  /* the SolidWave wave mark, as drawn in the guide's sign-in and desktop rail */
  SW.wave = cls => `<svg class="wave${cls ? " " + cls : ""}" viewBox="0 0 64 26" aria-hidden="true" focusable="false"><path d="M0 20Q19 -7 41 13Q21 1 0 20" fill="#398AFF"/><path d="M0 24Q18 8 33 15Q49 23 64 14Q49 30 30 21Q19 16 0 24" fill="#FFFFFF"/><path d="M5 15Q24 -10 39 10Q21 0 5 15" fill="#27C4FF"/></svg>`;

  /* names and numbers */
  SW.first = name => String(name || "").trim().split(/\s+/)[0] || "";
  SW.initials = name => { const w = String(name || "").trim().split(/\s+/).filter(Boolean); return ((w[0] || "")[0] || "").toUpperCase() + ((w.length > 1 ? w[w.length - 1][0] : "") || "").toUpperCase(); };
  SW.digits = s => String(s || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  SW.e164 = s => { const d = SW.digits(s); return d.length === 10 ? "+1" + d : ""; };
  SW.phoneText = s => { const d = SW.digits(s); return d.length === 10 ? "(" + d.slice(0, 3) + ") " + d.slice(3, 6) + "-" + d.slice(6) : String(s || ""); };
  SW.plural = (n, one, many) => n + " " + (n === 1 ? one : (many || one + "s"));
  SW.dateLong = (d, tz) => d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: tz || undefined });

  /* the app's state: one object, and everything on screen is drawn from it */
  const subs = new Set();
  SW.state = { auth: "starting" };
  SW.set = patch => { Object.assign(SW.state, patch); subs.forEach(f => { try { f(SW.state); } catch (e) { SW.fail("draw", e); } }); };
  SW.watch = f => { subs.add(f); return () => subs.delete(f); };

  /* pages: #/morning, #/more/texting … Back returns to the page above (the one you came from when it's that page).
     The pages visited in this window are remembered, so going back after a save skips the steps that led to it */
  SW.route = () => { const h = (location.hash || "").replace(/^#\/?/, ""); const parts = h.split("?")[0].split("/").filter(Boolean).map(decodeURIComponent); return parts.length ? parts : ["morning"]; };
  const hashOf = path => "#/" + String(path).replace(/^#?\/?/, "");
  const seen = [location.hash || "#/morning"];
  let replacing = false, after = "";
  SW.go = (path, how) => {
    const h = hashOf(path);
    if (location.hash === h) { SW.set({}); return; }
    if (how === "replace") { replacing = true; location.replace(h); } else location.hash = h;
  };
  SW.back = parent => { const h = hashOf(parent); if (seen.length > 1 && seen[seen.length - 2] === h) history.back(); else SW.go(parent, "replace"); };
  /* back to a page further up (say, the group after saving its store), then on to another page if asked */
  SW.backTo = (parent, then) => {
    const h = hashOf(parent), i = seen.lastIndexOf(h);
    if (i >= 0 && i < seen.length - 1) { after = then ? hashOf(then) : ""; history.go(i - (seen.length - 1)); }
    else if (then) { SW.go(parent, "replace"); setTimeout(() => SW.go(then), 0); }
    else SW.go(parent, "replace");
  };
  addEventListener("hashchange", () => {
    const h = location.hash;
    if (replacing) { seen[seen.length - 1] = h; replacing = false; }
    else { const i = seen.lastIndexOf(h); if (i >= 0 && i === seen.length - 2) seen.pop(); else if (i >= 0 && i < seen.length - 2) seen.length = i + 1; else seen.push(h); }
    SW._moved = true;
    if (after && h !== after) { const next = after; after = ""; location.hash = next; return; }
    after = "";
    SW.set({});
  });

  /* a short line at the bottom, and the same words for screen readers */
  let toastTimer = 0;
  SW.toast = (msg, action) => {
    let el = document.getElementById("toast");
    if (!el) { el = document.createElement("div"); el.id = "toast"; el.className = "toast"; el.setAttribute("role", "status"); document.body.appendChild(el); }
    el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button class="ta" type="button">${esc(action.label)}</button>` : ""}`;
    el.hidden = false;
    if (action) el.querySelector(".ta").onclick = () => { el.hidden = true; action.run(); };
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, action ? 8000 : 4500);
  };
  SW.say = msg => { const el = document.getElementById("live"); if (el) { el.textContent = ""; setTimeout(() => { el.textContent = msg; }, 30); } };

  /* who may do what: the powers on screen 41 (Team access). Pages ask before they show an amount or an approval:
       morning  run morning dispatch         message  message scheduled drivers     schedule  edit the weekly schedule
       rules    change automation rules      approve  approve tracker updates       money     see pay, revenue or costs
     The owner may do everything. A dispatcher (batch 8) signs in with their own login and works in the owner's account with the
     powers the owner gave them (SW.state.ws.member, read from users/{owner}/dispatchTeam/{their uid}); the database's rules enforce
     the same powers. The owner's preview (SW.preview) shows the app as one dispatcher would see it: read only, nothing is saved.
     Changing who has access is the owner's alone */
  SW.POWERS = ["morning", "message", "schedule", "rules", "approve", "money"];
  SW.POWER_WORDS = { morning: "Run morning dispatch", message: "Message scheduled drivers", schedule: "Edit the weekly schedule",
    rules: "Change automation rules", approve: "Approve tracker updates", money: "See pay, revenue or costs" };
  SW.preview = { on: false, uid: "", name: "", member: null };
  const memberOf = () => (SW.preview.on ? SW.preview.member : ((SW.state.ws || {}).mode === "member" ? (SW.state.ws || {}).member : null));
  SW.role = () => (memberOf() ? "dispatcher" : "owner");
  SW.can = power => { const m = memberOf(); return !m ? true : (m.powers || []).indexOf(power) >= 0; };
  SW.roleWord = () => (SW.role() === "owner" ? "Owner" : "Dispatcher");
  /* who is signed in, by name: a dispatcher's name as the owner typed it, else the account's own name or email */
  SW.me = () => { const u = SW.state.user || {}, w = SW.state.ws || {}, m = w.mode === "member" && !w.preview ? w.member || {} : null;
    return { uid: u.uid || "", email: u.email || "", name: String((m ? m.name : w.preview ? SW.preview.realName : w.ownerName) || u.name || "").trim() }; };
  /* a page a switch keeps closed: one plain line saying why, never a dead button */
  SW.blockedWhy = power => (SW.preview.on ? "This is a preview: nothing can be changed or saved."
    : "Your access doesn’t include “" + (SW.POWER_WORDS[power] || power) + "”. The owner can change that in Team access.");
  SW.viewOnly = power => `<div class="notice gray ro-note" role="note">${SW.icon("lock")}<div class="nt"><div class="n1">View only</div><div class="n2">${esc(SW.blockedWhy(power))}</div></div></div>`;

  /* nothing fails quietly: every failure is written down and shown */
  SW.errors = [];
  SW.fail = (where, err, shown) => {
    const m = (err && (err.code || err.message)) || String(err);
    SW.errors.push({ where, m, at: Date.now() });
    try { console.error("SolidWave Dispatch: " + where + ": " + m); } catch (e) {}
    if (shown) SW.toast(shown);
  };
})(window.SW);
