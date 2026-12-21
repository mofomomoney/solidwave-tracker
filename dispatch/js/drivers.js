/* SolidWave Dispatch v2 (Dec 20, 2026): the Drivers tab (pictures 30–36). The owner's rules at the top of docs/solidwave/DESIGN.md win
   over the rest of the guide.
   - Every driver, one fold box per store, then the backups; a search box at the top and the ••• menu (Collapse all, Expand all). Each row:
     initials, the name, one dark line, today's state in words (30–32).
   - A driver's page: today's bar, the morning text (Send morning text now), this week (Add time off; Off is amber), their texting (texts on
     or off, the morning text time, ask which truck, texts today "0 of 10"), their history, and "Phone, documents and pay: kept in the
     tracker" (33). Their history by month: days they didn't come and days with no word; a text that didn't go through doesn't count (34).
   - A new driver the tracker has at one of your stores: Add them to your drivers (their check-in time is the store's), then Open Messages
     to ask them to text JOIN, then Signed up (35, 36).
   The tracker keeps each driver's name, phone, documents, hiring, pay rate and fleet truck: nothing here changes those. Dispatch keeps their
   texting and work days (dispatchPeople, texting.js).

   ROUTES (this file answers them; main.js sends #/drivers… here, and the older #/groups to #/drivers)
     #/drivers                     every driver (30–32), new drivers on top (35, 36)
     #/drivers/<id>                one driver (33)
     #/drivers/<id>/history        their history by month (34)
     #/drivers/groups/…            (the older group pages stay at #/groups/…) */
"use strict";
(function (SW) {
  const esc = SW.esc, I = SW.icon;
  const ws = () => SW.state.ws || {};
  const T = s => String(s == null ? "" : s).trim();
  const enc = encodeURIComponent;
  const and = a => (a.length <= 1 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
  const S0 = () => SW.sched;
  const driverOf = id => (ws().drivers || []).find(d => d && d.id === id) || null;
  const nameOf = id => T((driverOf(id) || {}).name) || "A driver no longer in the tracker";
  const firstOf = id => SW.first(T((driverOf(id) || {}).name)) || "The driver";
  const storeTitle = sid => SW.storeTitle((ws().stores || []).find(s => s && s.id === sid));
  const tm = (ms, tz) => SW.tm(ms, tz);
  const clock = hhmm => (SW.mins(hhmm) == null ? "" : SW.clock(hhmm));
  const memberSession = () => ws().mode === "member";
  /* the texting saves (a driver's switches) need "Edit the weekly schedule" (the database's rules say the same); a preview saves nothing */
  const mayEdit = () => SW.can("schedule") && !SW.preview.on;
  const toneOk = t => (t === "red" || t === "amber" || t === "green" ? t : "grey");

  /* ---------- today's state in words, the same everywhere on this tab ---------- */
  /* [tone, the word on the row, the one line under the name]; rank: what needs someone first */
  const RANK = { accident: 0, notWorking: 1, failed: 2, optedOut: 3, comingBack: 4, late: 5, noWord: 6, notSignedUp: 7, waiting: 8, signedUp: 8.5, checkedIn: 9 };
  /* when a driver's number signed up by text (texted JOIN): ms, 0 when it hasn't */
  const joinedAt = (w, id) => { const r = ((w.roster || {}).drivers || []).find(x => x && x.id === id), d = driverOf(id), c = w.consent || {};
    return Math.max(0, ...[r && r.phone, d && SW.e164(d.phone), d && d.phone].filter(Boolean).map(k => +((c[k] || {}).at) || 0)); };
  function look(w, id) {
    const dd = SW.driverDay(w, id), f = dd.name, tz = dd.tz, t = dd.texting, s = dd.state;
    const cell = S0() ? SW.schedCell(w, dd.day, id) : null, home = S0() ? S0().homeOf(id) : null;
    const offer = SW.offersList(w).filter(o => o.driverId === id && o.day === dd.day && (o.state === "new" || o.state === "sent")).pop() || null;
    const at = hhmm => (hhmm ? "at " + clock(hhmm) : "");
    let L;
    switch (s) {
      case "accident": L = ["red", "Possible accident", dd.line, s]; break;
      case "notWorking": L = ["red", "Not working", (dd.notWorkingBy === "hand" ? "Marked not coming " : "Texted ") + tm(dd.notWorkingAt, tz) + (dd.coverBy ? " · " + firstOf(dd.coverBy) + " drives" : ""), s]; break;
      case "failed": L = ["red", "Text failed", "Tried at " + tm(dd.failed.at, tz), s]; break;
      case "optedOut": L = ["red", "Texted STOP", "No texts go to " + f, s]; break;
      case "comingBack": L = ["amber", "Coming after all", dd.line, s]; break;
      case "late": L = ["amber", "Running late", dd.line, s]; break;
      case "noWord": L = ["amber", "No word yet", dd.line, s]; break;
      case "notSignedUp": L = ["amber", "Not signed up yet", t.time ? "Check-in text " + at(t.time) : "Ask " + f + " to text JOIN", s]; break;
      case "checkedIn": L = ["green", "Checked in", dd.line, s]; break;
      case "texted": L = ["grey", "Texted", "Texted " + tm(dd.morningAt, tz) + (dd.manual ? ", by you" : ""), s]; break;
      /* (picture 36: "Signed up" on the day they texted JOIN, until their first morning text) */
      case "scheduled": { const j = joinedAt(w, id); L = j && SW.dayAt(j, tz) === dd.day ? ["green", "Signed up", t.time ? "Check-in text " + at(t.time) : "No morning text time set", "signedUp"]
        : ["grey", "Not texted yet", t.time ? "Morning text " + at(t.time) : "No morning text time set", s]; break; }
      case "textsOff": L = ["grey", "Texts off", "Call to check in", s]; break;
      case "noPhone": L = ["grey", "No mobile number", "Add it in the tracker", s]; break;
      case "timeOff": L = ["amber", "Off", "Time off · " + (dd.line === "Today" ? "back after today" : dd.line.replace(/^Back/, "back")), s]; break;
      case "covered": L = ["amber", "Off", dd.line, s]; break;
      case "closed": L = ["grey", "Store closed", dd.line, s]; break;
      case "wontRun": L = ["grey", "Route won’t run", dd.line, s]; break;
      case "noRoutes": L = ["grey", "No routes today", "", s]; break;
      case "notInCrew": L = ["grey", "Not in your drivers", "", s]; break;
      case "backup": case "off": {
        if (s === "backup" || (cell && cell.kind === "free")) {
          /* (picture 30: "Maya’s route · 5:03", the time the offer ends) */
          if (offer) L = ["amber", "Waiting", offer.routeName + (+offer.expiresAt ? " · " + tm(+offer.expiresAt, tz) : ""), "waiting"];
          else if (home) L = ["grey", "Backup", "Waits as the backup today", "backup"];
          else L = ["grey", "Free", SW.groupsOf(w).length > 1 ? "Any " + ((SW.groupInfo(w, S0().groupOf(id) || {}) || {}).place || "") + " store" : "Any store", "free"];
        } else L = ["amber", "Off", "Not one of " + f + "’s work days", "off"];
        break;
      }
      default: L = ["grey", dd.label || "", dd.line || "", s];
    }
    /* still needs someone: a text that didn't go, a possible accident, STOP, or NOT WORKING with the route still open (one waiting for an
       answer, covered or marked Won't run is in hand) */
    const r = s === "notWorking" ? (SW.routesOn(w, dd.day) || []).find(x => x.outBy === id || (x.regularId === id && !x.driverId)) : null;
    const needs = s === "failed" || s === "accident" || s === "optedOut" || (s === "notWorking" && !dd.coverBy && !(r && (r.pending || r.noRun || r.closed)));
    return { tone: L[0], word: L[1], line: L[2], key: L[3], dd, rank: RANK[L[3]] == null ? (L[0] === "green" ? 9 : 20) : RANK[L[3]], offer, needs };
  }
  /* "2 checked in", "1 off today", "1 text at 5:30" (the chips on a folded box) */
  function chipsOf(w, looks) {
    const by = {};
    looks.forEach(x => { (by[x.key] = by[x.key] || []).push(x); });
    const word = (k, list) => {
      const n = list.length, s = (one, many) => n + " " + (n === 1 ? one : many);
      switch (k) {
        case "accident": return s("possible accident", "possible accidents"); case "notWorking": return n + " not working"; case "failed": return s("text failed", "texts failed");
        case "optedOut": return n + " texted STOP"; case "comingBack": return n + " coming after all"; case "late": return n + " running late"; case "noWord": return n + " no word yet";
        case "notSignedUp": return n + " not signed up yet"; case "signedUp": return n + " signed up"; case "waiting": return n + " waiting"; case "checkedIn": return n + " checked in";
        case "timeOff": case "covered": case "off": return null;
        case "texted": return n + " texted"; case "free": return n + " free"; case "backup": return s("backup", "backups");
        case "scheduled": { const ts = [...new Set(list.map(x => x.dd.texting.time))]; return ts.length === 1 && ts[0] ? s("text", "texts") + " at " + SW.clockShort(SW.mins(ts[0])) : n + " not texted yet"; }
        case "textsOff": return n + " with texts off"; case "noPhone": return n + " with no mobile number"; case "closed": return n + " closed today";
        case "wontRun": return s("route won’t run", "routes won’t run"); case "noRoutes": return n + " with no routes today"; default: return n + " " + String(list[0].word).toLowerCase();
      }
    };
    const out = [];
    const offN = looks.filter(x => x.key === "timeOff" || x.key === "covered" || x.key === "off").length;
    Object.keys(by).sort((a, b) => by[a][0].rank - by[b][0].rank).forEach(k => { const t = word(k, by[k]); if (t) out.push({ tone: by[k][0].tone, text: t, rank: by[k][0].rank }); });
    if (offN) out.push({ tone: "amber", text: offN + " off today", rank: 10 });
    return out.sort((a, b) => a.rank - b.rank).map(x => ({ tone: x.tone, text: x.text }));
  }

  /* ---------- who is where: each store's drivers (their own route there), then the backups ---------- */
  function listModel(w) {
    const boxes = [], backs = [], seen = new Set();
    SW.groupsOf(w).forEach(g => {
      const info = SW.groupInfo(w, g), reg = SW.regulars(w, g), regs = new Set(Object.values(reg).filter(Boolean));
      info.stores.forEach(x => { const ids = []; for (let i = 0; i < x.trucks; i++) { const id = reg[x.id + "#" + i]; if (id && !seen.has(id)) { ids.push(id); seen.add(id); } } boxes.push({ g, sid: x.id, s: x.s, ids }); });
      const spare = info.crew.filter(c => !regs.has(c.id) && !seen.has(c.id)).map(c => c.id); spare.forEach(id => seen.add(id));
      if (spare.length) backs.push({ g, info, ids: spare });
    });
    boxes.sort((a, b) => String(T(a.s.num)).localeCompare(String(T(b.s.num)), undefined, { numeric: true }) || SW.storeTitle(a.s).localeCompare(SW.storeTitle(b.s)));
    return { boxes, backs, count: seen.size };
  }
  /* the truck under a driver's name: the one they drive every day, else their truck in the tracker (one asked each morning may change it) */
  const usualTruck = (w, id) => { const t = SW.fixedTruck(w, id); if (t) return t; const d = driverOf(id); return d && d.truckId ? (w.trucks || []).find(x => x && x.id === d.truckId) || null : null; };
  const homeLine = (w, id) => { const h = S0().homeOf(id), t = usualTruck(w, id); return [h ? storeTitle(h.sid) : S0().groupOf(id) ? "Backup" : "Not in your drivers", t ? "truck " + T(t.unit) : h && SW.asksTruck(w, id) ? "asked which truck" : ""].filter(Boolean).join(" · "); };
  function rowHtml(w, id, lk) {
    const d = driverOf(id) || {}, t = SW.fixedTruck(w, id), h = S0().homeOf(id);
    const search = [T(d.name), h ? storeTitle(h.sid) : "backup", t ? T(t.unit) : ""].join(" ");
    /* (picture 36: a long state like "Not signed up yet" sits after the name, so the line under it keeps the row's width) */
    const pill = cls => `<span class="k-chip ${toneOk(lk.tone)} dv-pill${cls || ""}">${esc(lk.word)}</span>`, wide = String(lk.word).length > 12;
    return `<a class="lrow dv-row${wide ? " dv-wide" : ""}" href="#/drivers/${enc(id)}" data-search="${esc(search)}"><span class="av t${SW.tone(id)}" aria-hidden="true">${esc(SW.initials(d.name) || "?")}</span><span class="txt"><span class="t1"><span class="dv-nm">${esc(T(d.name) || "No name")}</span>${wide ? pill(" dv-in") : ""}</span>${lk.line ? `<span class="t2">${esc(lk.line)}</span>` : ""}</span>${wide ? "" : pill("")}${I("right", "go")}</a>`;
  }
  const dateWord = w => SW.dateLong(SW.parseYmd(SW.todayIn(SW.textingSettings(w).tz)));

  /* ---------- pictures 35 and 36: a new driver the tracker has at one of your stores ---------- */
  let added = {};   /* (this phone, while the app is open) the driver just added: the JOIN step shows until they sign up and it's closed */
  const adding = {};
  const apple = () => /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
  const joinHref = (w, d) => "sms:" + SW.e164(d.phone) + (apple() ? "&" : "?") + "body=" + enc(SW.setupText ? SW.setupText(w, d) : "");
  function newCards(w) {
    const list = SW.newDrivers ? SW.newDrivers(w) : [], out = [];
    list.slice(0, 3).forEach(x => {
      const d = driverOf(x.driverId); if (!d) return;
      const f = SW.first(T(d.name)) || "the driver", at = SW.storeTextAt(w, x.sid) || SW.textingSettings(w).morningAt || "";
      const when = +d.created && SW.dayAt(+d.created, SW.textingSettings(w).tz) === SW.todayIn(SW.textingSettings(w).tz) ? "today" : "";
      out.push(`<div class="card dv-new"><div class="dv-nh"><span class="dv-ni" aria-hidden="true">${I("people")}</span><div class="dv-nt"><p class="dv-n1">${esc("New driver at " + storeTitle(x.sid) + ": " + T(d.name))}</p><p class="dv-n2">${esc("Added in the tracker" + (when ? " " + when : "") + ". " + (at ? f + "’s check-in text will go at the store’s " + clock(at) + "." : "Set " + f + "’s check-in time on " + f + "’s page once added."))}</p></div></div>
${mayEdit() && !memberSession() ? `<button class="btn primary dv-nb" type="button" data-dv="add" data-id="${esc(x.driverId)}">${I("plus")}<span>${esc("Add " + f + " to your drivers")}</span></button>` : `<p class="dv-n2 dv-pad">${esc(SW.blockedWhy("schedule"))}</p>`}</div>`);
    });
    if (list.length > 3) out.push(`<p class="dv-more">${esc(SW.plural(list.length - 3, "more new driver") + " after these")}</p>`);
    Object.keys(added).forEach(id => {
      const d = driverOf(id); if (!d) return;
      const f = SW.first(T(d.name)) || "the driver", c = SW.canText(w, id), phone = SW.e164(d.phone);
      if (c.ok) { out.push(`<div class="card dv-new done"><div class="dv-nh"><span class="dv-ni ok" aria-hidden="true">${I("check")}</span><div class="dv-nt"><p class="dv-n1">${esc(f + " signed up")}</p><p class="dv-n2">${esc(f + "’s texts start with the next morning text.")}</p></div></div><button class="textbtn dv-leave" type="button" data-dv="added-ok" data-id="${esc(id)}">Done</button></div>`); return; }
      out.push(`<div class="card dv-new done"><div class="dv-nh"><span class="dv-ni ok" aria-hidden="true">${I("check")}</span><div class="dv-nt"><p class="dv-n1">${esc(f + " is added. Now ask " + f + " to text JOIN.")}</p><p class="dv-n2">${esc(f + "’s row says Signed up once " + f + " does. Until then " + f + " gets no texts.")}</p></div></div>
${phone ? `<div class="dv-prev"><p class="dv-pv1">${esc(f + " gets, from your phone")}</p><p class="dv-pv2">${esc(SW.setupText ? SW.setupText(w, d) : "")}</p></div><a class="btn primary dv-nb" href="${esc(joinHref(w, d))}" data-setup="${esc(id)}">${I("chat")}<span>${esc("Open Messages · " + f)}</span></a><p class="dv-leaves">Leaves the app and opens Messages</p>`
  : `<p class="dv-n2 dv-pad">${esc(f + " has no mobile number in the tracker. Add it there, then ask " + f + " to text JOIN.")}</p>`}</div>`);
    });
    return out.join("");
  }

  /* ---------- pictures 30–32: every driver ---------- */
  /* a box that opened by itself stays open while the tab is open (nothing folds under a finger once its problem is solved) */
  const opened = new Set();
  addEventListener("hashchange", () => { if (SW.route()[0] !== "drivers" && SW.route()[0] !== "groups") opened.clear(); });
  const openOf = (id, now, w) => { if (now && SW.textReady(w)) opened.add(id); return now || opened.has(id); };
  function pageList() {
    const w = ws();
    const shell = (sub, body) => SW.frame({ active: "drivers", top: { title: "Drivers", sub }, body });
    if (w.dfail) return shell("Couldn’t load", `<div class="empty dv-empty">${I("people", "big")}<h2>${esc(w.dfail === "denied" ? "This account can’t open Dispatch’s settings" : "Your drivers couldn’t load")}</h2><p>${esc(w.dfail === "denied" ? "Sign in with the account that owns the tracker." : "Check the internet connection, then try again. Nothing was changed.")}</p><button class="btn second h48" type="button" data-act="retry">Try again</button></div>`);
    if (!w.dready) return shell("Loading", `<div class="empty dv-empty" aria-busy="true"><div class="spinner" role="status" aria-label="Loading your drivers"></div></div>`);
    if (!SW.groupsOf(w).length) return shell((w.company || "Your company") + " · no stores yet", `<div class="empty dv-empty">${I("store", "big")}<h2>No stores in Dispatch yet</h2><p>Pick the tracker stores your drivers work at. Their drivers show here.</p><a class="btn primary h48" href="#/groups/new">${I("plus")}<span>Set up your stores</span></a></div>`);
    const m = listModel(w), today = dateWord(w), many = SW.groupsOf(w).length > 1;
    const boxHtml = m.boxes.map(b => {
      const looks = b.ids.map(id => Object.assign({ id }, look(w, id))).sort((a, c) => a.rank - c.rank || nameOf(a.id).localeCompare(nameOf(c.id)));
      /* (pictures 30–32: a store's box opens by itself while one of its drivers still needs you) */
      return SW.fold({ id: "drivers:store:" + b.sid, title: SW.storeTitle(b.s), count: b.ids.length, countLabel: SW.plural(b.ids.length, "driver"), open: openOf("drivers:store:" + b.sid, looks.some(x => x.needs), w), chips: chipsOf(w, looks), cls: "dv-fold",
        body: looks.length ? looks.map(x => rowHtml(w, x.id, x)).join("") : `<p class="dv-none">No drivers at ${esc(SW.storeTitle(b.s))} yet.</p>`, search: SW.storeTitle(b.s) });
    }).join("");
    const backHtml = m.backs.map(bk => {
      const looks = bk.ids.map(id => Object.assign({ id }, look(w, id))).sort((a, c) => a.rank - c.rank || nameOf(a.id).localeCompare(nameOf(c.id)));
      const title = "Backups · " + (many ? (bk.info.place || bk.g.name) + " stores" : "all stores");
      return SW.fold({ id: "drivers:backups:" + bk.g.id, title, count: bk.ids.length, countLabel: SW.plural(bk.ids.length, "backup"), open: openOf("drivers:backups:" + bk.g.id, looks.some(x => x.tone === "red" || x.key === "waiting"), w), chips: chipsOf(w, looks), cls: "dv-fold",
        body: looks.map(x => rowHtml(w, x.id, x)).join(""), search: "backups" });
    }).join("");
    const sub = "All stores · " + (m.count ? SW.plural(m.count, "driver") : "no drivers yet") + " · " + today;
    const body = newCards(w) + SW.searchBox({ id: "dvq", label: "Search drivers", scope: "drivers", none: "No drivers match" }) + `<div class="dv-boxes">${boxHtml}${backHtml}</div>`
      + (m.count ? "" : `<p class="dv-none dv-solo">Drivers you add to your stores show here.</p>`);
    return SW.frame({ active: "drivers", top: { title: "Drivers", sub }, body });
  }

  /* ---------- picture 33: one driver ---------- */
  const callTile = (id) => { const p = SW.e164((driverOf(id) || {}).phone); return p ? { href: "tel:" + p, icon: "phone", label: "Call " + firstOf(id) } : null; };
  function statusOf(w, id, lk) {
    const dd = lk.dd, f = dd.name, t = dd.texting, tz = dd.tz, S = SW.textingSettings(w), sn = dd.sendNow, sending = sn && !sn.doneAt && !sn.failed;
    const route = dd.role && dd.role.route ? dd.role.route : f + "’s route";
    const go = t.time ? "Morning text goes at " + clock(t.time) : "No morning text time is set";
    switch (lk.key) {
      case "scheduled": case "signedUp": return { tone: "grey", icon: "clock", title: "Works today", line: sending ? "Sending the morning text now" : go };
      case "texted": return { tone: "grey", icon: "clock", title: "Works today", line: "Texted " + tm(dd.morningAt, tz) + (dd.manual ? ", by you" : "") + " · waiting for the mileage picture" };
      case "checkedIn": return { tone: "green", icon: "check", title: "Checked in " + tm(dd.inAt, tz), line: [dd.truckUnit ? "Truck " + dd.truckUnit : "", dd.routes != null ? SW.plural(dd.routes, "route") : ""].filter(Boolean).join(" · ") };
      case "notWorking": return { tone: "red", icon: "warn", title: "Not working today", line: lk.line + (dd.coverBy ? " " + route : " · " + route + " has no driver") };
      case "failed": return { tone: "red", icon: "warn", title: "Text didn’t go through", line: dd.line };
      case "accident": return { tone: "red", icon: "warn", title: "May have had an accident", line: dd.line };
      case "optedOut": return { tone: "red", icon: "warn", title: "Texted STOP", line: "No texts go to " + f + " until " + f + " texts START" };
      case "noWord": return { tone: "amber", icon: "clock", title: "No word yet", line: dd.line };
      case "late": return { tone: "amber", icon: "clock", title: "Running late", line: dd.line };
      case "comingBack": return { tone: "amber", icon: "clock", title: "Coming after all", line: dd.line };
      case "notSignedUp": return { tone: "amber", icon: "clock", title: "Works today", line: "Not signed up for texts yet · ask " + f + " to text JOIN" + (S.number ? " to " + SW.phoneText(S.number) : "") };
      case "textsOff": return { tone: "grey", icon: "clock", title: "Works today", line: (S.live || SW.inPractice() ? f + "’s texts are off" : "Texting is off") + " · call " + f + " to check in" };
      case "noPhone": return { tone: "grey", icon: "clock", title: "Works today", line: "No mobile number in the tracker" };
      case "timeOff": return { tone: "amber", icon: "calendar", title: "Off today · time off", line: dd.line === "Today" ? "Back after today" : dd.line };
      case "covered": return { tone: "amber", icon: "calendar", title: "Off today", line: dd.line };
      case "off": return { tone: "amber", icon: "calendar", title: "Off today", line: "Not one of " + f + "’s work days" };
      case "waiting": return { tone: "amber", icon: "clock", title: "Waiting for " + f + "’s answer", line: lk.line };
      case "backup": return { tone: "grey", icon: "people", title: "Backup today", line: "Waits in case a route needs a driver" };
      case "free": return { tone: "grey", icon: "people", title: "Free today", line: "Not the backup today, and no route" };
      case "closed": return { tone: "grey", icon: "store", title: "Store closed today", line: "No texts and no routes" };
      case "wontRun": return { tone: "grey", icon: "x", title: route + " won’t run today", line: "" };
      case "noRoutes": return { tone: "grey", icon: "calendar", title: "No routes today", line: "" };
      default: return { tone: "grey", icon: "clock", title: lk.word || "Today", line: lk.line };
    }
  }
  function morningCard(w, id, lk) {
    const dd = lk.dd, f = dd.name, t = dd.texting;
    const asks = "Asks for a picture of the mileage, then " + (t.ask ? "the truck number, route screenshots and fuel." : "route screenshots and fuel.");
    const can = dd.works && !dd.inAt && !dd.notWorkingAt && dd.d;
    const why = !dd.works ? "No morning text today: " + (lk.key === "off" || lk.key === "timeOff" || lk.key === "covered" ? f + " is off." : lk.key === "backup" || lk.key === "free" || lk.key === "waiting" ? f + " has no route today." : lk.word.toLowerCase() + ".")
      : dd.inAt ? f + " checked in at " + tm(dd.inAt, dd.tz) + "." : dd.notWorkingAt ? f + " isn’t working today." : "";
    return `<section class="card dv-card" aria-labelledby="dvMtH"><h2 class="dv-h" id="dvMtH">Morning text</h2><p class="dv-p">${esc(asks)}</p>${can && !memberSession() ? `<button class="btn second dv-btn" type="button" data-dv="now" data-id="${esc(id)}">${I("chat")}<span>Send morning text now</span></button>` : why ? `<p class="dv-p dv-why">${esc(why)}</p>` : ""}</section>`;
  }
  function weekCard(w, id) {
    const g = S0().groupOf(id), tz = SW.driverTz(w, id), today = SW.todayIn(tz), mon = S0().monOf(today), all7 = [0, 1, 2, 3, 4, 5, 6].map(i => SW.addDays(mon, i));
    let cols = g ? all7.filter(d => SW.runsOn(w, g, d)) : []; if (!cols.length) cols = all7.slice(0, 6);
    const f = firstOf(id), edit = mayEdit();
    const tiles = cols.map(d => { const c = SW.schedCell(w, d, id), word = c.word || "—";
      return `<button class="dv-day ${c.tone}${d === today ? " now" : ""}${word.length > 7 ? " two" : ""}" type="button" data-dv="day" data-id="${esc(id)}" data-d="${d}" aria-label="${esc(SW.DAYS_LONG[SW.dow(d)] + ", " + S0().md(d) + (d === today ? ", today" : "") + ": " + word)}"><span class="dv-dw" aria-hidden="true">${esc(SW.DAYS[SW.dow(d)])}</span><span class="dv-dn" aria-hidden="true">${SW.parseYmd(d).getDate()}</span><span class="dv-dx" aria-hidden="true">${esc(word)}</span></button>`; }).join("");
    const offs = SW.timeOffOf(w, id).filter(a => a.state === "approved" && a.from <= cols[cols.length - 1] && (a.to || a.from) >= cols[0]);
    const notes = offs.map(a => { const cov = S0().coverWords(w, Object.assign({ driverId: id }, a)), when = S0().whenWord(w, a);
      return `<p class="dv-wn"><b>${esc(S0().rangeWords(a.from, a.to) + ":")}</b> ${esc(["time off", when].filter(Boolean).join(", ") + (cov ? " · " + cov : ""))}</p>`; }).join("");
    return `<section class="card dv-card dv-week" aria-labelledby="dvWkH"><div class="dv-hh"><h2 class="dv-h" id="dvWkH">This week</h2>${edit && g ? `<button class="dv-link" type="button" data-dv="off" data-id="${esc(id)}">Add time off</button>` : ""}</div><div class="dv-days n${cols.length}" role="group" aria-labelledby="dvWkH">${tiles}</div>${notes ? `<div class="dv-wnotes">${notes}</div>` : ""}</section>`;
  }
  /* the texting rows: each change is saved at once and answers where it was tapped */
  let txBusy = {}, txErr = {};
  function textingCard(w, id, lk) {
    const dd = lk.dd, t = dd.texting, f = dd.name, S = SW.textingSettings(w), edit = mayEdit(), d = driverOf(id) || {}, h = S0().homeOf(id), busyOn = k => !!txBusy[id + "|" + k];
    const c = SW.canText(w, id), sub1 = !c.ok ? (c.why === "opted out" ? f + " texted STOP: no texts go" : c.why === "no mobile number" ? "No mobile number in the tracker" : "Not signed up yet: texts start once " + f + " texts JOIN") : "Morning check-in texts";
    const sw = (k, on, label, desc) => `<div class="dv-tr"><div class="dv-tt"><p class="dv-t1" id="dvL_${k}">${esc(label)}</p><p class="dv-t2" id="dvD_${k}">${esc(desc)}</p>${txErr[id + "|" + k] ? `<p class="dv-err" role="alert">${esc(txErr[id + "|" + k])}</p>` : ""}</div><span class="dv-sww" aria-hidden="true">${on ? "On" : "Off"}</span><span class="switch-hit"><button class="switch dv-sw${busyOn(k) ? " busy" : ""}" type="button" role="switch" data-dv="tx" data-k="${k}" data-id="${esc(id)}" aria-checked="${on}" aria-labelledby="dvL_${k}" aria-describedby="dvD_${k}"${edit && !busyOn(k) ? "" : " disabled"}${busyOn(k) ? ' aria-busy="true"' : ""}></button></span></div>`;
    /* (picture 33: just the time when it's the store's; a time of their own says so, with a way back to the store's) */
    const storeAt = t.storeAt || t.companyAt, own = t.source === "own" && t.at !== storeAt;
    const src = own ? f + "’s own time" : !t.time ? "Not set: no morning text goes" : "";
    const timeRow = `<div class="dv-tr dv-time-r"><div class="dv-tt"><p class="dv-t1" id="dvL_at">Morning text time</p>${src ? `<p class="dv-t2" id="dvD_at">${esc(src)}</p>` : ""}${own && storeAt && edit ? `<button class="dv-link dv-sm" type="button" data-dv="tx-store" data-id="${esc(id)}">${esc("Use the " + (t.storeAt ? "store’s" : "usual") + " " + clock(storeAt))}</button>` : ""}${txErr[id + "|at"] ? `<p class="dv-err" role="alert">${esc(txErr[id + "|at"])}</p>` : ""}</div><span class="ctl sel dv-time${busyOn("at") ? " busy" : ""}"><span class="sv${t.time ? "" : " ph"}" aria-hidden="true">${esc(t.time ? clock(t.time) : "Set a time")}</span><input class="pick" type="time" id="dvAt" data-dv="tx-at" data-id="${esc(id)}" value="${esc(t.time || "")}" aria-labelledby="dvL_at"${src ? ' aria-describedby="dvD_at"' : ""}${edit && !busyOn("at") ? "" : " disabled"}></span></div>`;
    const n = Math.max(0, dd.out | 0), lim = S.limit, pct = Math.min(100, Math.round((n / Math.max(1, lim)) * 100));
    const today = `<div class="dv-tr dv-today"><div class="dv-tt"><p class="dv-t1">Texts today</p><span class="dv-bar${n >= lim ? " full" : ""}" role="img" aria-label="${esc(n + " of " + lim + " texts today")}"><span style="width:${pct}%"></span></span></div><span class="dv-n${n >= lim ? " full" : ""}">${esc(n + " of " + lim)}</span></div>`;
    return `<section class="card dv-card dv-tx" aria-labelledby="dvTxH"><h2 class="dv-h dv-txh" id="dvTxH">Texting</h2>${sw("on", t.on, "Texts", sub1)}${timeRow}${sw("ask", t.ask, "Ask which truck", "Every morning, before the routes")}${today}${!edit ? `<p class="dv-p dv-why dv-pad">${esc(SW.blockedWhy("schedule"))}</p>` : ""}</section>`;
  }
  function historyCard(w, id) {
    const hm = histModel(w, id), f = firstOf(id);
    const line = hm.state === "failed" ? "Last 4 weeks: couldn’t load" : hm.state !== "ready" ? "Last " + hm.weeks + " weeks" : summaryWords(hm, f);
    return `<a class="card dv-card dv-hist" href="#/drivers/${enc(id)}/history"><span class="dv-ht"><span class="dv-h">History</span><span class="dv-p">${esc(line)}</span></span>${I("right", "go")}</a>`;
  }
  const summaryWords = (hm, f) => (!hm.out && !hm.noword ? "Last " + hm.weeks + " weeks: came every day" : "Last " + hm.weeks + " weeks: " + [hm.out ? SW.plural(hm.out, "day") + " " + f + " didn’t come" : "", hm.noword ? SW.plural(hm.noword, "day") + " with no word" : ""].filter(Boolean).join(" · "));
  function trackerCard(w) {
    const owner = SW.role() === "owner" && !SW.preview.on;
    return `<section class="card dv-card dv-trk" aria-labelledby="dvTrH"><h2 class="dv-h" id="dvTrH">Phone, documents and pay</h2><div class="dv-trr"><p class="dv-p">Kept in the tracker.</p>${owner ? `<a class="btn second dv-btn dv-open" href="${esc(SW.TRACKER_URL + "#drivers")}" target="_blank" rel="noopener">Open in tracker</a>` : ""}</div></section>`;
  }
  function pageDriver(id) {
    const w = ws(), d = driverOf(id);
    if (!w.dready) return SW.frame({ active: "drivers", top: { title: "Driver", sub: "Loading", back: "drivers" }, body: `<div class="empty dv-empty" aria-busy="true"><div class="spinner" role="status" aria-label="Loading"></div></div>` });
    if (!d) return SW.frame({ active: "drivers", top: { title: "Driver", sub: "Not in the tracker", back: "drivers" }, body: `<div class="empty dv-empty">${I("people", "big")}<h2>This driver isn’t in the tracker</h2><p>They may have been removed there. Nothing here changed.</p><a class="btn second h48" href="#/drivers">Go to Drivers</a></div>` });
    const crew = !!S0().groupOf(id);
    if (crew) loadHistory(id);
    const lk = look(w, id), st = statusOf(w, id, lk), f = firstOf(id);
    const body = SW.statusBar({ tone: st.tone, icon: st.icon, title: st.title, line: st.line, id: "dvBar" })
      + (crew ? morningCard(w, id, lk) + weekCard(w, id) + textingCard(w, id, lk) + historyCard(w, id) : `<div class="card dv-card"><p class="dv-p">${esc(f + " isn’t in your drivers, so " + f + " gets no texts from Dispatch.")}</p><a class="btn second dv-btn" href="#/drivers">Go to Drivers</a></div>`)
      + trackerCard(w);
    return SW.frame({ active: "drivers", top: { title: T(d.name) || "Driver", sub: homeLine(w, id), back: "drivers", tile: callTile(id) }, body });
  }

  /* ---------- picture 34: a driver's history by month ---------- */
  /* the last 4 weeks before today (a setting: dispatchSettings/reliability.weeks, 4 when not set) */
  const weeksOf = w => { const n = Math.round(Number((((w.dsettings || {}).reliability) || {}).weeks)); return n >= 1 && n <= 26 ? n : 4; };
  const hist = {};   /* driverId → { state, days: { day: doc }, from, to, why } (older texted days, read once while the app is open) */
  function loadHistory(id, again) {
    const w = ws(); if (!w.dready || !SW.data.textDays) return;
    const tz = SW.driverTz(w, id), today = SW.todayIn(tz), from = SW.addDays(today, -7 * weeksOf(w)), since = w.since || SW.addDays(today, -8);
    const h = hist[id];
    if (h && (h.state === "loading" || (h.state === "ready" && h.from <= from) || (h.state === "failed" && !again))) return;
    if (memberSession()) { hist[id] = { state: "failed", why: "denied", days: {}, from }; return; }
    const need = []; for (let d = from; d < since && d < today; d = SW.addDays(d, 1)) need.push(d);
    if (!need.length) { hist[id] = { state: "ready", days: {}, from }; return; }
    hist[id] = { state: "loading", days: (h && h.days) || {}, from };
    SW.data.textDays(id, need).then(got => { hist[id] = { state: "ready", days: Object.assign({}, hist[id].days, got), from }; SW.set({}); },
      err => { SW.fail("load " + firstOf(id) + "’s history", err); hist[id] = { state: "failed", why: (err && err.code) || "", days: {}, from }; SW.set({}); });
  }
  SW.driverHistoryReset = () => { Object.keys(hist).forEach(k => delete hist[k]); };
  /* why a morning text didn't count: it didn't go through (the texting helper's notes, or the text log of the last 8 days) */
  function failedOn(w, id, day, D) {
    if (D && (D.morningFail || D.failed)) return true;
    const dd = SW.driverDay(w, id, day, { real: true });
    return !!(dd.failed && (!dd.failed.kind || dd.failed.kind === "morning" || dd.failed.kind === "reminder"));
  }
  /* one day: null when there's nothing to count (time off, they came, they weren't texted) */
  function dayFact(w, id, day, D) {
    if (!D) return null;
    const tz = SW.driverTz(w, id), off = SW.timeOffOn(w, id, day);
    if (off) return null;
    const came = SW.checkInAt(D);
    if (D.notWorking && !came) return { kind: "out", day, text: D.notWorking.by === "hand" ? "Marked not coming at " + tm(+D.notWorking.at, tz) : "Texted NOT WORKING at " + tm(+D.notWorking.at || +D.firstAt, tz) };
    if (came || !(+D.morningAt)) return null;
    if (failedOn(w, id, day, D)) return { kind: "failed", day, text: "Morning text didn’t go through" };
    const times = [+D.morningAt, +D.reminderAt > +D.morningAt ? +D.reminderAt : 0].filter(Boolean).map(ms => tm(ms, tz));
    return { kind: "noword", day, text: "No reply to " + and(times) + (times.length > 1 ? " texts" : " text") };
  }
  function histModel(w, id) {
    const tz = SW.driverTz(w, id), today = SW.todayIn(tz), weeks = weeksOf(w), from = SW.addDays(today, -7 * weeks), h = hist[id] || { state: "loading", days: {} };
    const rd = SW.textingSettings(w).routeDays, list = [];
    let last = SW.addDays(today, -1); for (let i = 0; i < 7 && rd.indexOf(SW.dow(last)) < 0; i++) last = SW.addDays(last, -1);
    for (let d = from; d < today; d = SW.addDays(d, 1)) { const D = SW.textDayDoc(w, id, d, { real: true }) || h.days[d] || null, x = dayFact(w, id, d, D); if (x) list.push(x); }
    list.sort((a, b) => (a.day < b.day ? 1 : -1));
    const ready = h.state === "ready" || (h.state !== "loading" && h.state !== "failed");
    return { state: h.state === "failed" ? "failed" : ready ? "ready" : "loading", list, from, to: last < from ? from : last, weeks, out: list.filter(x => x.kind === "out").length, noword: list.filter(x => x.kind === "noword").length, failed: list.filter(x => x.kind === "failed").length };
  }
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const PILL = { out: ["red", "Didn’t come"], noword: ["amber", "No word"], failed: ["grey", "Not counted"] };
  function pageHistory(id) {
    const w = ws(), d = driverOf(id);
    if (!w.dready || !d) return pageDriver(id);
    loadHistory(id);
    const hm = histModel(w, id), f = firstOf(id), h = S0().homeOf(id);
    const fig = (n, tone, one, many) => `<div class="dv-fig"><p class="dv-fn ${tone}">${n}</p><p class="dv-fl">${esc(n === 1 ? one : many)}</p></div>`;
    const sum = `<section class="card dv-sum" aria-label="${esc(summaryWords(hm, f))}"><div class="dv-figs">${fig(hm.out, "red", "day " + f + " didn’t come", "days " + f + " didn’t come")}${fig(hm.noword, "amber", "day with no word", "days with no word")}</div><p class="dv-range"><b>${esc("Last " + hm.weeks + " weeks:")}</b> ${esc(S0().md(hm.from) + " – " + S0().md(hm.to))}</p></section>`;
    const rule = `<div class="card dv-rule"><span class="dv-ri" aria-hidden="true">${I("shield")}</span><p>${esc("A text that didn’t go through doesn’t count against " + f + ".")}</p></div>`;
    let rest = "";
    if (hm.state === "failed") rest = `<div class="card dv-card"><p class="dv-h">History couldn’t load</p><p class="dv-p">${esc(memberSession() ? "Only the owner’s login can open texted days for now." : "Check the internet connection, then try again. The last 8 days show below.")}</p>${memberSession() ? "" : `<button class="btn second dv-btn" type="button" data-dv="hist-retry" data-id="${esc(id)}">Try again</button>`}</div>`;
    else if (hm.state === "loading") rest = `<div class="card dv-card dv-loading" aria-busy="true"><div class="spinner" role="status" aria-label="${esc("Getting " + f + "’s older days")}"></div><p class="dv-p">${esc("Getting " + f + "’s older days")}</p></div>`;
    const months = {};
    hm.list.forEach(x => { const k = x.day.slice(0, 7); (months[k] = months[k] || []).push(x); });
    const keys = Object.keys(months).sort().reverse();
    rest += keys.map((k, i) => {
      const xs = months[k], m = MONTHS[+k.slice(5, 7) - 1] + (k.slice(0, 4) !== SW.todayIn(SW.driverTz(w, id)).slice(0, 4) ? " " + k.slice(0, 4) : "");
      const n = kind => xs.filter(x => x.kind === kind).length;
      const chips = [n("out") ? { tone: "red", text: SW.plural(n("out"), "day") + " " + f + " didn’t come" } : null, n("noword") ? { tone: "amber", text: SW.plural(n("noword"), "day") + " with no word" } : null, n("failed") ? { tone: "grey", text: n("failed") + " not counted" } : null].filter(Boolean);
      const rows = xs.map(x => `<div class="dv-hr"><div class="dv-hx"><p class="dv-h1">${esc(S0().dShort(x.day))}</p><p class="dv-h2">${esc(x.text)}</p></div><span class="k-chip ${PILL[x.kind][0]} dv-pill">${esc(PILL[x.kind][1])}</span></div>`).join("");
      return SW.fold({ id: "history:" + id + ":" + k, title: m, count: xs.length, countLabel: SW.plural(xs.length, "day"), open: i === 0, chips, cls: "dv-fold", body: rows });
    }).join("");
    if (hm.state === "ready" && !hm.list.length) rest += `<div class="card dv-card"><p class="dv-p">${esc(f + " came every day " + f + " was texted in the last " + hm.weeks + " weeks.")}</p></div>`;
    const tiles = [callTile(id)].filter(Boolean);
    return SW.frame({ active: "drivers", top: { title: T(d.name), sub: (h ? storeTitle(h.sid) : "Backup") + " · history", back: "drivers/" + enc(id), tiles }, body: sum + rule + rest });
  }

  /* ---------- routes ---------- */
  SW.driversView = r => {
    if (r[1] === "groups") return SW.groupsView ? SW.groupsView(r.slice(1)) : ["drivers", pageList];
    if (r[1] && r[2] === "history") return ["drivers/history/" + r[1], () => pageHistory(r[1])];
    if (r[1]) return ["drivers/" + r[1], () => pageDriver(r[1])];
    return ["drivers", pageList];
  };
  const oldTitle = SW.pageTitle;
  SW.pageTitle = key => { if (key === "drivers") return "Drivers"; if (key.indexOf("drivers/history/") === 0) return nameOf(key.slice(16)) + " · history"; if (key.indexOf("drivers/") === 0) return nameOf(key.slice(8)); return oldTitle ? oldTitle(key) : ""; };

  /* ---------- Send morning text now (pictures 13 and 14) ---------- */
  function nowSheet(id) {
    const w = ws(), dd = SW.driverDay(w, id), f = dd.name, day = dd.day, S = SW.textingSettings(w), phone = SW.e164((driverOf(id) || {}).phone);
    const block = memberSession() ? "Texting drivers from Dispatch is the owner’s for now." : SW.textBlock(w, id, day);
    const cancel = `<button class="btn second h48" type="button" data-sheet="close">Cancel</button>`;
    if (block) {
      const capped = dd.capped, call = phone ? `<a class="btn primary h48" href="tel:${esc(phone)}" data-first>${esc("Call " + f)}</a>` : `<button class="btn primary h48" type="button" data-sheet="close" data-first>Close</button>`;
      const other = phone ? `<h3 class="sc-gh dv-oo">Other options</h3><a class="btn second h48 dv-btn" href="${esc("sms:" + phone)}">${I("chat")}<span>Text from my phone</span></a><p class="dv-p dv-onote">${esc("Opens Messages on your phone with " + f + "’s number." + (capped ? " It doesn’t count toward the " + S.limit + "." : ""))}</p>` : "";
      SW.sheet.open({ cls: "sc-sh", title: capped ? f + " got " + S.limit + " texts today" : "No text can go to " + f, body: `<div class="sc-fact amber">${I("warn")}<div class="sc-ft"><p class="sc-f1">${esc(phone ? "Call " + f + " instead?" : "No text can go")}</p><p class="sc-f2">${esc(capped ? "An " + ordinal(S.limit + 1) + " text can’t go from the texting number. It was approved for up to " + S.limit + " a day." : block)}</p></div></div>${other}`, actions: cancel + call });
      return;
    }
    const at = dd.texting.time, now = SW.tm(SW.now(), dd.tz);
    const head = dd.morningAt ? ["It went at " + SW.tm(dd.morningAt, dd.tz) + " already", "This sends it again."] : at ? ["It goes at " + clock(at) + " by itself", "Sent now, it won’t go again at " + SW.clockShort(SW.mins(at)) + "."] : ["No morning text time is set", "It goes only when you send it."];
    const body = `<div class="sc-fact blue">${I("clock")}<div class="sc-ft"><p class="sc-f1">${esc(head[0])}</p><p class="sc-f2">${esc(head[1])}</p></div></div><div class="sc-prev"><p class="sc-pv1">${esc(f + " gets")}</p><p class="sc-pv2">${esc(SW.textWords(w, "askMiles", id))}</p></div><p class="dv-p dv-onote">${esc("Counts as 1 of " + f + "’s " + S.limit + " texts today. Morning will show ")}<b>${esc("Texted " + now + ", by you")}</b>.</p>`;
    const sh = SW.sheet.open({ cls: "sc-sh", title: f + "’s morning text", body, actions: cancel + `<button class="btn primary h48" type="button" data-sheet-act="send" data-first>${esc("Send to " + f)}</button>`,
      onAct: (act, el) => {
        if (act !== "send" || el.disabled || el.getAttribute("aria-disabled") === "true") return;
        SW.kit.busy(el);
        SW.sendMorningNow(ws(), id, day).then(() => { SW.kit.busy(el, false); SW.kit.answer(el, "Sending to " + f); setTimeout(() => { const s = document.getElementById("sheet"); if (s && s.contains(el)) SW.sheet.close(); }, 700); SW.say("Sending " + f + "’s morning text. It counts toward " + f + "’s " + S.limit + "."); },
          err => { SW.kit.busy(el, false); SW.kit.answer(el, (err && err.why) || "Didn’t go: try again", { tone: "fail" }); SW.fail("send the morning text now", err); });
      } });
    return sh;
  }
  const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");

  /* ---------- taps ---------- */
  function saveTexting(id, k, patch, el) {
    const key = id + "|" + k; if (txBusy[key]) return;
    if (!mayEdit()) return;
    txBusy[key] = true; delete txErr[key]; SW.set({});
    SW.data.commit([SW.driverTextingWrite(ws(), id, patch)], SW.newId("m")).then(() => {
      delete txBusy[key]; SW.set({}); SW.say("Saved"); SW.toast("Saved: " + firstOf(id) + (k === "on" ? (patch.on ? "’s texts are on" : "’s texts are off") : k === "ask" ? (patch.ask ? " is asked which truck each morning" : " isn’t asked which truck") : "’s morning text " + (patch.at ? "goes at " + clock(patch.at) : "follows the store’s time")));
    }, err => { delete txBusy[key]; txErr[key] = "Didn’t save: " + (err && err.code === "stale" ? "it changed on another phone. Look again." : "try again."); SW.fail("save " + firstOf(id) + "’s texting", err); SW.set({}); });
  }
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("[data-dv]"); if (!b) return;
    const app = document.getElementById("app"); if (!app || !app.contains(b)) return;
    const w = ws(), id = b.dataset.id, act = b.dataset.dv;
    if (act === "now") { nowSheet(id); return; }
    if (act === "day") { if (w.dayready) S0().daySheet(id, b.dataset.d); return; }
    if (act === "off") { if (SW.timeOffFor) SW.timeOffFor(id, {}); return; }
    if (act === "tx") { if (b.disabled) return; const k = b.dataset.k, t = SW.driverTexting(w, id); saveTexting(id, k, k === "on" ? { on: !t.on } : { ask: !t.ask }, b); return; }
    if (act === "tx-store") { saveTexting(id, "at", { at: "" }, b); return; }
    if (act === "hist-retry") { loadHistory(id, true); SW.set({}); return; }
    if (act === "added-ok") { delete added[id]; SW.set({}); return; }
    if (act === "add") {
      /* (one save for a double tap, even when the page redraws between the taps) */
      if (b.disabled || b.getAttribute("aria-busy") === "true" || adding[id]) return;
      const item = (SW.actionItems(w, { driverId: id }) || []).find(x => x.kind === "newDriver");
      if (!item) { SW.toast("That driver isn’t new any more. It may have changed on another phone."); return; }
      SW.kit.busy(b); adding[id] = true;
      SW.doAction(w, item, "add", { where: "Drivers" }).then(() => {
        delete adding[id]; SW.kit.busy(b, false);
        added[id] = SW.now(); SW.say(firstOf(id) + " is added to your drivers. Now ask " + firstOf(id) + " to text JOIN.");
        SW.set({});
      }, err => { delete adding[id]; SW.kit.busy(b, false); SW.kit.answer(b, "Didn’t save: try again", { tone: "fail" }); SW.fail("add a new driver", err); });
    }
  });
  document.addEventListener("change", e => {
    const t = e.target; if (!t || !t.dataset || t.dataset.dv !== "tx-at") return;
    const v = SW.mins(t.value) == null ? "" : SW.hm(SW.mins(t.value)), id = t.dataset.id, cur = SW.driverTexting(ws(), id);
    if (v === cur.at) return;
    const sv = t.closest(".ctl") && t.closest(".ctl").querySelector(".sv"); if (sv) { sv.textContent = v ? clock(v) : "Set a time"; sv.classList.toggle("ph", !v); }
    saveTexting(id, "at", { at: v }, t);
  });
})(window.SW);
