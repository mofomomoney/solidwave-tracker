/* SolidWave Dispatch v2 (Dec 20, 2026): the end of the day. The approved pictures ("Mockups - full app (Dec 20)"): 55 Review today
   (More › Review today: what needs the owner first, the days that worked and didn't folded, one button that names the count) and
   56 a past day on Morning (pick the date, Fix reopens a driver's day, fix the miles, truck and routes, then OK and put in the tracker).
   The windows look like the driver's own (pictures 12 and 18): a check-in by hand is the time, the truck and the routes.
   OK'ing a day is the agreed one: Dispatch writes status "ok", okAt and okBy on textdays/{day}_{driverId} (SW.okDay, texting.js), and
   the tracker puts each OK'd day into its records (its txApply) and marks it applied. Reopening a day the tracker has takes the OK
   off (status "waiting", applied cleared) so the fixed day goes in again when it's OK'd again; Undo puts it back as it was. Nothing
   here texts anyone; in practice every save goes into the page's memory (SW.practiceText) and the tracker never changes.

   ADDRESSES (main.js: the More, Setup and End of day block)
     #/more/today              Review today (55); ?day=YYYY-MM-DD for another day
     #/morning/day/YYYY-MM-DD  that day on Morning, to fix (56). Its navy line is "Sat, Dec 19 · All stores ⌄": the date picks
                               another day, "All stores" picks one store (kept while the app is open).
   FOR THE OTHER PAGES
     SW.pickDay()              the window that picks a day: today goes to #/morning, an earlier day to #/morning/day/<day>. The Morning
                               page's date opens it (DESIGN: "Past day: Morning → date → row → [Fix]").
     SW.reviewDay(ws, day)     { day, rows: [{ driverId, name, first, doc, state "need" | "ready" | "ok" | "in" | "wait", worked,
                               notWorking, needs: [{ kind, line, act, label }], line, routes, unit, miles, fuel, reopened, storeId }],
                               needs, ready, done, … }
     SW.reviewSummary(ws, day) { needs, ready, done, total } (More's "2 need you")
     SW.dayFixWrite(ws, driverId, day, f) one save into a texted day: { miles, unit, routes, fuel (an amount typed for NEED FUEL
                               with no receipt), noFuel, reopen, ok } (merged, version-free: SW.data.change). A day with no texts
                               starts with a check-in by hand (SW.handCheckIn, texting.js).
   A row's name opens that driver's day (SW.am.driverHref, the Morning page's) once that page is there. */
"use strict";
(function (SW) {
  const esc = SW.esc, I = SW.icon;
  const T = s => String(s == null ? "" : s).trim();
  const ws = () => SW.state.ws || {};
  const WS = w => w || SW.state.ws || {};
  const me = () => (SW.state.user || {}).uid || "";
  const plain = x => !!x && typeof x === "object" && !Array.isArray(x);
  const clean = o => JSON.parse(JSON.stringify(o));
  const uniq = list => [...new Set(list)];
  const driverOf = (w, id) => (w.drivers || []).find(d => d && d.id === id) || null;
  const isOwner = () => SW.role() === "owner" && !SW.preview.on;
  const K = () => SW.kit || {};
  const U = () => SW.moUi;
  const miles = n => Math.round(+n || 0).toLocaleString("en-US");
  const tzOf = w => SW.textingSettings(w).tz;
  const dayWords = day => { const d = SW.parseYmd(day); return d ? SW.dateLong(d) : String(day || ""); };
  const memo = new WeakMap();
  const cached = (w, key, f) => { if (!w || typeof w !== "object") return f(); let m = memo.get(w); if (!m) { m = {}; memo.set(w, m); } if (!(key in m)) m[key] = f(); return m[key]; };

  /* ================= the day's review: every driver who worked or texted that day, and what each still needs ================= */
  function needsOf(w, D, dd) {
    const out = [], first = dd.name;
    if (!D) return out;
    const fuel = (Array.isArray(D.fuel) ? D.fuel : []).filter(f => plain(f) && +f.total > 0);
    const nf = plain(D.needFuel) && +D.needFuel.at ? D.needFuel : null;
    if (nf && !nf.none && !fuel.some(f => (+f.at || 0) >= +nf.at || f.typed)) out.push({ kind: "fuel", line: "Needed fuel · no receipt yet", act: "fuel", label: "Enter fuel" });
    (Array.isArray(D.unread) ? D.unread : []).filter(plain).forEach(u => out.push(u.kind === "receipt" ? { kind: "receipt", line: "Receipt picture couldn’t be read", act: "amount", label: "Enter amount", ref: u.fid || "" }
      : { kind: "mileage", line: "Mileage picture couldn’t be read", act: "miles", label: "Enter miles", ref: u.fid || "" }));
    if (plain(D.odo) && +D.odo.v > 0 && D.odo.fit === false) out.push({ kind: "fit", line: "Mileage doesn’t fit · " + miles(D.odo.v), act: "miles", label: "Fix miles", ref: "" });
    if (plain(D.truck) && T(D.truck.unit) && D.truck.known === false && !D.truck.confirmed && !(w.trucks || []).some(t => T(t.unit) === T(D.truck.unit)))
      out.push({ kind: "truck", line: "Truck " + T(D.truck.unit) + " isn’t one of your trucks", act: "truck", label: "Fix truck" });
    if (D.routes == null && !(plain(D.shots) && Array.isArray(D.shots.files) && D.shots.files.length) && !plain(D.hand)) out.push({ kind: "routes", line: SW.first(first) + " didn’t send the number of routes", act: "routes", label: "Enter routes" });
    return out;
  }
  SW.reviewDay = (wsx, day) => {
    const w = WS(wsx); day = day || SW.todayIn(tzOf(w));
    return cached(w, "review|" + day + "|" + (SW.inPractice() ? "p" + SW.practiceRev() : "r"), () => {
      const src = SW.textSrc(w), roles = SW.dayRoles(w, day), money = SW.can("money"), now = SW.now(), S = SW.textingSettings(w), isToday = day === SW.todayIn(S.tz);
      const docs = Object.keys(src.textdays || {}).map(k => src.textdays[k]).filter(D => D && D.day === day && D.driverId), fromDocs = docs.map(D => D.driverId);
      /* did the texts run that day? today: texting is on (or practice); an earlier day: someone was texted. A driver due that day with no
         texts at all counts as "no check-in" only then, and only while on texts (otherwise the tracker gets that day another way) */
      const ran = isToday ? S.live || SW.inPractice() : docs.some(D => +D.morningAt || +D.firstAt || D.notWorking);
      const ids = uniq(Object.keys(roles).filter(id => roles[id].works).concat(fromDocs));
      const routes = SW.routesOn(w, day);
      const rows = [];
      ids.forEach(id => {
        const d = driverOf(w, id); if (!d) return;
        const D = SW.textDayDoc(w, id, day), r = roles[id] || null, inAt = SW.checkInAt(D), nw = !!(D && D.notWorking) && !inAt;
        if (!inAt && !nw && !(r && r.works)) return;   /* (a backup's question, a text on a day off: nothing to put in) */
        if (!D && !(ran && SW.driverTexting(w, id).on)) return;
        const dd = SW.driverDay(w, id, day), base = { driverId: id, name: T(d.name), first: SW.first(d.name), doc: D, day, tz: dd.tz, storeId: dd.storeId, storeName: dd.storeName };
        const status = T(D && D.status), applied = +(D && D.applied) || 0, okAt = +(D && D.okAt) || 0, reopened = D && status !== "ok" && +D.reopened > 0 ? +D.reopened : 0;
        const fuel = D ? (Array.isArray(D.fuel) ? D.fuel : []).filter(f => plain(f) && +f.total > 0) : [];
        const unit = T((D && D.truck && D.truck.unit) || (D && D.odo && D.odo.unit) || (D && D.hand && D.hand.unit) || dd.truckUnit);
        const nRoutes = D && D.routes != null ? +D.routes : null, odo = D && plain(D.odo) && +D.odo.v > 0 ? +D.odo.v : null;
        /* no check-in: it needs the owner once the route's start has passed; before that the Morning board has it */
        const start = SW.mins((r && r.start) || (SW.storeSet(w, dd.storeId) || {}).start), startMs = start == null ? SW.msAt(day, 12 * 60, dd.tz) : SW.msAt(day, start, dd.tz), early = !inAt && !nw && now < startMs;
        let needs = [], state, line;
        const noIn = isToday ? "No check-in today" : "No check-in that day";
        if (!inAt && !nw && !early) { needs = [{ kind: "noCheckin", line: noIn, act: "hand", label: "Enter by hand" }]; }
        else if (inAt) needs = needsOf(w, D, dd);
        if (status === "ok") state = applied ? "in" : "ok";
        else if (early) state = "wait";
        else if (needs.length) state = "need";
        else state = "ready";
        if (nw) {
          const rt = routes.find(x => x.outBy === id || (x.cover && x.cover.forId === id) || (x.noRun && x.regularId === id)), cover = rt && rt.driverId && rt.driverId !== id ? SW.first((driverOf(w, rt.driverId) || {}).name) : "";
          const what = rt && rt.noRun ? "the route didn’t run" : cover ? cover + " drove the route" : r && r.why === "covered" && r.coverBy ? SW.first((driverOf(w, r.coverBy) || {}).name) + " drove the route" : r && r.why === "wontRun" ? "the route didn’t run" : "nobody drove the route";
          line = what;
        } else if (inAt) {
          line = [unit ? "Truck " + unit : "", nRoutes != null ? SW.plural(nRoutes, "route") : "", odo != null ? miles(odo) + " mi" : "No mileage", fuel.length ? (money ? SW.money(fuel.reduce((a, f) => a + +f.total, 0)) + " fuel" : SW.plural(fuel.length, "fuel receipt")) : ""].filter(Boolean).join(" · ");
        } else line = early ? "starts " + SW.tm(startMs, dd.tz) : noIn;
        rows.push(Object.assign(base, { state, needs, worked: !!inAt, notWorking: nw, noCheckin: !inAt && !nw, early, line, routes: nRoutes, unit, miles: odo, fuel, reopened, okAt, applied, inAt, role: r }));
      });
      /* by name; what needs the owner goes no check-in first, then fuel, then the rest (the Needs you box reads them in this order) */
      const RANK = { noCheckin: 0, fuel: 1 }, rank = x => (x.state === "need" ? (RANK[x.needs[0].kind] != null ? RANK[x.needs[0].kind] : 2) : 3);
      rows.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
      return summarize(day, rows);
    });
  };
  /* the counts for a list of the day's rows (all of them, or one store's) */
  function summarize(day, rows) {
    const n = st => rows.filter(x => x.state === st).length;
    return { day, rows, needs: n("need"), ready: n("ready"), done: n("ok") + n("in"), inTracker: n("in"), okd: n("ok"), waiting: n("wait"), total: rows.length, reopened: rows.filter(x => x.reopened).length,
      worked: rows.filter(x => x.worked).length, notWorking: rows.filter(x => x.notWorking).length, routesRun: rows.filter(x => x.worked).reduce((a, x) => a + (x.routes != null ? x.routes : 1), 0),
      receipts: rows.reduce((a, x) => a + x.fuel.length, 0), lastOk: Math.max(0, ...rows.map(x => x.okAt || 0)), lastIn: Math.max(0, ...rows.map(x => x.applied || 0)) };
  }
  SW.reviewSummary = (wsx, day) => { const R = SW.reviewDay(wsx, day); return { needs: R.needs, ready: R.ready, done: R.done, total: R.total }; };

  /* ================= saving into a texted day (one save, merged, the helper's change a moment before kept) ================= */
  const reopenPatch = (cur, at) => (cur && cur.status === "ok" ? { status: "waiting", reopened: at, applied: null, hist: (Array.isArray(cur.hist) ? cur.hist : []).concat([{ k: "reopen", at, by: "dispatch" }]) } : {});
  const inflight = new Map();
  const once = (key, run) => { if (inflight.has(key)) return inflight.get(key); const p = Promise.resolve().then(run); inflight.set(key, p); const off = () => inflight.delete(key); p.then(off, off); return p; };
  SW.endDayBusy = key => inflight.has(key);
  /* practice: into this page's memory, like every other practice save (the tracker never sees it) */
  function save(list) {
    if (SW.inPractice()) {
      list.forEach(x => { const [coll, id] = x.path; if (coll !== "textdays") return; const D = SW.practiceData.textdays[id], cur = D ? clean(D) : null, out = x.fn(cur); if (!out) return; const i = id.indexOf("_"); SW.practiceText(id.slice(i + 1), id.slice(0, i), { patch: out.data }); });
      return Promise.resolve("practice");
    }
    return SW.data.change(list).then(() => "saved");
  }
  /* f: { miles, unit, routes, fuel (an amount), noFuel, reopen, ok } */
  SW.dayFixWrite = (wsx, driverId, day, f) => {
    const w = WS(wsx), now = SW.now(), by = me();
    return { path: ["textdays", day + "_" + driverId], fn: cur => {
      if (!cur) return null;   /* (a day with no texts starts with a check-in by hand: SW.handCheckIn) */
      const c = cur, out = { day, driverId };
      if (f.miles != null) { const v = SW.typedMiles(f.miles); const was = plain(c.odo) ? c.odo : null;
        if (!(v >= 1 && v <= 9999999)) return null;
        out.odo = Object.assign({}, was || { at: +c.firstAt || now, fid: "" }, { v, fit: true, fixed: { from: was ? was.v : null, at: now, by } });
        if (!c.firstAt) out.firstAt = out.odo.at;
        if (Array.isArray(c.unread)) out.unread = c.unread.filter(u => !(plain(u) && u.kind !== "receipt")); }
      if (f.unit != null) { const unit = SW.typedUnit(f.unit), tk = (w.trucks || []).find(t => T(t.unit) === unit), was = plain(c.truck) ? c.truck : null;
        if (unit) out.truck = Object.assign({}, was || {}, { unit, known: !!tk, confirmed: tk ? null : now, at: (was && was.at) || now, fixed: { from: was ? T(was.unit) : "", at: now, by } }); }
      if (f.routes != null) { const n = Math.max(1, Math.min(9, Math.round(+f.routes || 0))); if (n) Object.assign(out, { routes: n, routesAt: now, routesGuess: false }); }
      if (f.fuel != null) { const a = SW.typedAmount(f.fuel); if (!(a > 0)) return null;
        out.fuel = (Array.isArray(c.fuel) ? c.fuel.slice() : []).concat([{ fid: "", total: a, gal: null, printed: "", at: now, typed: true, fixed: { from: null, at: now, by } }]); out.fuelOpen = false; }
      if (f.noFuel) { out.needFuel = Object.assign({}, plain(c.needFuel) ? c.needFuel : {}, { none: { at: now, by } }); out.fuelOpen = false; }
      if (f.ok) Object.assign(out, { status: "ok", okAt: now, okBy: "dispatch", okWho: by, applied: null, hist: (Array.isArray(c.hist) ? c.hist : []).concat(f.reopen && c.status === "ok" ? [{ k: "reopen", at: now, by: "dispatch" }] : []).concat([{ k: "ok", by: "dispatch", at: now }]) });
      else Object.assign(out, f.reopen || f.miles != null || f.unit != null || f.routes != null || f.fuel != null || f.noFuel ? reopenPatch(c, now) : {});
      return { merge: true, data: clean(out) };
    } };
  };
  SW.dayFix = (wsx, driverId, day, f, key) => once(key || ("fix|" + day + "|" + driverId), () => save([SW.dayFixWrite(wsx, driverId, day, f)]));
  /* Fix on a day already OK'd: it's open again, waiting for the OK (the tracker keeps what it put in until then) */
  SW.reopenDay = (wsx, driverId, day) => once("reopen|" + day + "|" + driverId, () => save([{ path: ["textdays", day + "_" + driverId], fn: cur => (cur && cur.status === "ok" ? { merge: true, data: reopenPatch(cur, SW.now()) } : null) }]));
  /* Undo on that: back as it was (OK'd, in the tracker), while nothing else changed it since */
  SW.reopenUndo = (wsx, driverId, day, was) => once("unreopen|" + day + "|" + driverId, () => save([{ path: ["textdays", day + "_" + driverId], fn: cur => {
    if (!cur || cur.status === "ok" || +cur.reopened !== +was.reopened) return null;
    return { merge: true, data: clean({ status: "ok", okAt: was.okAt || null, okBy: was.okBy || "dispatch", applied: was.applied || null, reopened: null, hist: (Array.isArray(cur.hist) ? cur.hist : []).concat([{ k: "reopenUndone", at: SW.now(), by: "dispatch" }]) }) };
  } }]));
  /* OK and put in the tracker: the fixes typed on each reopened day and the OK, all in one save */
  SW.okDays = (wsx, day, list) => {
    const w = WS(wsx); list = (list || []).filter(Boolean); if (!list.length) return Promise.resolve("nothing");
    return once("okdays|" + day + "|" + list.map(x => x.driverId).sort().join(","), () => save(list.map(x => SW.dayFixWrite(w, x.driverId, day, Object.assign({}, x.fix || {}, { ok: true })))));
  };

  /* ================= 55 Review today ================= */
  const qs = () => new URLSearchParams((location.hash.split("?")[1]) || "");
  /* the driver's own day (their texts, the pictures), once the Morning page draws it */
  const dayHref = (id, day) => { try { return SW.am && typeof SW.am.driverHref === "function" ? SW.am.driverHref(id, day) || "" : ""; } catch (e) { SW.fail("a driver's day address", e); return ""; } };
  const fixRow = (x, btn, line) => {
    const href = dayHref(x.driverId, x.day), name = href ? `<a class="mo-t1 mo-nlink" href="${esc(href)}">${esc(x.name)}</a>` : `<span class="mo-t1">${esc(x.name)}</span>`, l = line != null ? line : x.line;
    return `<div class="mo-fix" data-search="${esc(x.name)}" data-driver="${esc(x.driverId)}">${U().av(SW.initials(x.name), "lg")}<span class="mo-rt">${name}${l ? `<span class="mo-t2">${esc(l)}</span>` : ""}</span>${btn || ""}</div>`;
  };
  const actBtn = (x, n) => `<button class="btn second mo-sbtn" type="button" data-ed="${esc(n.act)}" data-id="${esc(x.driverId)}" data-day="${esc(x.day)}"${n.ref ? ` data-ref="${esc(n.ref)}"` : ""} aria-label="${esc(n.label + ": " + x.name + ", " + n.line)}">${esc(n.label)}</button>`;
  /* each state in words: "In the tracker", "OK’d", "Ready", "Needs you", "Not in yet" */
  const STATE_WORDS = { in: "In the tracker", ok: "OK’d", ready: "Ready", need: "Needs you", wait: "Not in yet" };
  const statePill = x => U().pill(x.state === "in" || x.state === "ok" ? "green" : x.state === "need" ? "amber" : "", STATE_WORDS[x.state] || "");
  /* (a row with a button: the state goes first in its line, so the name keeps its room on a phone) */
  const stateLine = x => [STATE_WORDS[x.state], x.line].filter(Boolean).join(" · ");
  const fixBtn = (x, act) => `<button class="btn second mo-sbtn" type="button" data-ed="${act}" data-id="${esc(x.driverId)}" data-day="${esc(x.day)}" aria-label="${esc("Fix " + x.name + "’s day")}">Fix</button>`;
  const clockOf = (ms, w) => SW.tm(ms, tzOf(w));
  /* a long day (more drivers than fit a phone's screen) gets the search box at the top of its lists, like Mail; a short one, as in
     the pictures, doesn't */
  const FIND_FROM = 13;   /* (the checks can lower it: SW.endDayKit.findFrom) */
  const findBox = (n, id) => (n >= ((SW.endDayKit && SW.endDayKit.findFrom) || FIND_FROM) ? SW.searchBox({ id, label: "Search drivers", scope: id, none: "No drivers match" }) : "");
  const needWords = n => n + (n === 1 ? " needs you" : " need you");
  /* the folded Not working box says what happened to each route in its own words (the picture's two lines) */
  const SUM = "@@MO-SUM@@";
  const withSummary = (html, sum) => html.split(`<p class="k-fline">${SUM}</p>`).join(`<div class="mo-note2">${sum}</div>`);
  function notWorkingSummary(rows) {
    const shown = rows.slice(0, 4), more = rows.length - shown.length;
    return shown.map(x => `<span class="mo-nl"><b>${esc(x.first || x.name)}:</b> ${esc(x.line)}</span>`).join("") + (more > 0 ? `<span class="mo-nl">${esc(SW.plural(more, "more", "more"))}</span>` : "");
  }
  function barOf(R, w) {
    if (!R.total) return SW.statusBar({ tone: "grey", icon: "moCal", title: "Nothing to review", line: "Nobody worked or texted on " + dayWords(R.day) });
    if (R.needs) return SW.statusBar({ tone: "amber", icon: "moTri", title: SW.plural(R.needs, "day") + (R.needs === 1 ? " needs you" : " need you"), line: R.ready ? R.ready + " ready to go to the tracker" : R.done ? R.done + " in the tracker" : R.needs === 1 ? "Fix it, then put it in the tracker" : "Fix them, then put them in the tracker" });
    if (R.ready) return SW.statusBar({ tone: "green", icon: "moCheck", title: R.done ? SW.plural(R.ready, "more day") + " look right" : "All " + SW.plural(R.ready, "day") + " look right", line: R.waiting ? "Ready to go to the tracker · " + R.waiting + " not in yet" : "Ready to go to the tracker" });
    if (R.waiting && !R.done) return SW.statusBar({ tone: "grey", icon: "moClock", title: SW.plural(R.waiting, "driver") + " not in yet", line: "Their routes haven’t started" });
    return SW.statusBar({ tone: "green", icon: "moCheck", title: R.okd ? "OK’d" : "In the tracker", line: SW.plural(R.done, "day") + (R.okd ? " · OK’d " + clockOf(R.lastOk, w) + " · the tracker puts them in" : " · in at " + clockOf(R.lastIn || R.lastOk, w)) + (R.waiting ? " · " + R.waiting + " not in yet" : "") });
  }
  function pageReview() {
    const w = ws(), own = isOwner(), S = SW.textingSettings(w), today = SW.todayIn(S.tz), q = qs(), qd = q.get("day");
    const day = /^\d{4}-\d{2}-\d{2}$/.test(qd || "") && qd <= today ? qd : today;
    const top = { title: day === today ? "Review today" : "Review the day", sub: dayWords(day) + " · then the tracker", back: "more" };
    if (!own) return U().page({ top: Object.assign(top, { dots: false }), body: U().card(`<div class="mo-pad" style="padding-top:14px">${U().fact("grey", "moLock", "Only the owner OKs days for now", SW.preview.on ? "This is a preview of a dispatcher’s view." : "The owner puts each day in the tracker.")}</div>`) });
    if (!SW.inPractice() && (w.xfail || {}).textdays) return U().page({ top: Object.assign(top, { dots: false }), body: U().failBox("Today’s texts couldn’t load") });
    if (!SW.textReady(w) || (!SW.inPractice() && w.textdays == null) || !w.dayready) return U().page({ top: Object.assign(top, { dots: false }), body: U().loadingBox("Loading the day") });
    const R = SW.reviewDay(w, day), need = R.rows.filter(x => x.state === "need"), worked = R.rows.filter(x => (x.worked || x.early) && x.state !== "need"), off = R.rows.filter(x => x.notWorking);
    const practice = SW.inPractice() ? `<div style="margin-top:14px">${U().fact("violet", "moCheck", "Practice", "Nothing is saved, and nothing goes to the tracker.")}</div>` : "";
    /* what needs the owner first (left out when nothing does: the bar says so) */
    const needBox = need.length ? SW.fold({ id: "review:needs", title: "Needs you", count: need.length, countTone: "red", open: true,
      chips: [{ tone: "amber", text: SW.plural(need.length, "day") + " to fix" }], body: need.map(x => fixRow(x, actBtn(x, x.needs[0]), x.needs.length > 1 ? x.needs[0].line + " · " + SW.plural(x.needs.length - 1, "more thing", "more things") : x.needs[0].line)).join("") }) : "";
    /* (folded, the box says what's in it: the days that worked and don't need anything) */
    const inBox = worked.filter(x => x.worked), routesIn = inBox.reduce((a, x) => a + (x.routes != null ? x.routes : 1), 0), receiptsIn = inBox.reduce((a, x) => a + x.fuel.length, 0);
    const chips = [{ tone: "green", text: inBox.length + " checked in" }, { tone: "grey", text: SW.plural(routesIn, "route") }, { tone: "grey", text: SW.plural(receiptsIn, "fuel receipt") }].concat(R.waiting ? [{ tone: "amber", text: R.waiting + " not in yet" }] : []);
    const workedBox = SW.fold({ id: "review:worked", title: "Worked", count: inBox.length, open: false, chips,
      body: worked.length ? worked.map(x => fixRow(x, x.early ? "" : fixBtn(x, "fix"), stateLine(x))).join("") : `<div class="mo-note2">Nobody has checked in yet.</div>` });
    const offBox = SW.fold({ id: "review:off", title: "Not working", count: off.length, open: false, line: off.length ? SUM : "Everyone who was due worked",
      body: off.length ? off.map(x => fixRow(x, statePill(x))).join("") : `<div class="mo-note2">Everyone who was due worked.</div>` });
    /* the day before, if it still waits for the OK (it goes into the tracker only with an OK) */
    const y = SW.addDays(day, -1), RY = day === today ? SW.reviewDay(w, y) : null, yBox = RY && (RY.ready || RY.needs)
      ? `<a class="mo-card mo-yday mo-row" href="#/morning/day/${esc(y)}">${U().rowText("Yesterday, " + dayWords(y), [RY.ready ? RY.ready + " waiting for your OK" : "", RY.needs ? needWords(RY.needs) : ""].filter(Boolean).join(" · "))}${U().chev()}</a>` : "";
    const ready = R.rows.filter(x => x.state === "ready");
    const akey = "review:" + day, action = ready.length || SW.moAnswered(akey) ? U().mainBtn("Put " + SW.plural(ready.length, "day") + " in the tracker", `data-ed="ok-all" data-day="${esc(day)}"`, "", akey) : "";
    return U().page({ top, body: practice + barOf(R, w) + yBox + findBox(R.rows.length, "moReviewQ") + needBox + workedBox + withSummary(offBox, notWorkingSummary(off)), action });
  }

  /* ================= 56 a past day on Morning ================= */
  const reopenedRows = rows => rows.filter(x => x.reopened && x.state !== "ok" && x.state !== "in");
  /* the store picked in the navy line (kept while the app is open) */
  const STORE_KEY = "sw.more.dayStore";
  let dayStore = (() => { try { return sessionStorage.getItem(STORE_KEY) || ""; } catch (e) { return ""; } })();
  const storeNow = w => (dayStore && SW.dispatchStores(w).some(s => s.id === dayStore) ? dayStore : "");
  const storeRec = (w, sid) => (w.stores || []).find(s => s && s.id === sid) || null;
  /* the days Dispatch has the texts of: from the first day it loads (data.js) to today */
  const firstDay = (w, today) => (/^\d{4}-\d{2}-\d{2}$/.test(w.since || "") && w.since <= today ? w.since : SW.addDays(today, -8));
  function pastBar(day, rows) {
    const open = new Set(reopenedRows(rows).map(x => x.driverId)), rest = rows.filter(x => !open.has(x.driverId)), n = st => rest.filter(x => x.state === st).length, done = n("ok") + n("in"), parts = [];
    if (!rows.length) parts.push("Nothing texted that day");
    else {
      if (done && done === rest.length) parts.push("In the tracker"); else if (done) parts.push(done + " in the tracker");
      if (n("ready")) parts.push(n("ready") + " waiting for your OK");
      if (n("need")) parts.push(needWords(n("need")));
      if (n("wait")) parts.push(n("wait") + " not in yet");
      if (open.size) parts.push(SW.plural(open.size, "day") + " reopened");
    }
    return SW.statusBar({ tone: "grey", icon: "moCal", title: dayWords(day), line: parts.join(" · ") });
  }
  const fieldIn = (id, label, value, icon, attr, err) => `<label class="mo-fld"><span class="mo-fl">${esc(label)}</span><span class="mo-in${err ? " bad" : ""}">${icon ? I(icon) : ""}<input id="${esc(id)}" type="text" value="${esc(value)}" autocomplete="off" ${attr || ""}${err ? ` aria-invalid="true" aria-describedby="${esc(id)}_e"` : ""}></span>${U().ferr(id + "_e", err)}</label>`;
  const pdErr = {};
  /* a reopened day: the fixes typed here go in with its OK. A day that didn't work has nothing to type: it can become a check-in */
  function dayCard(x, w) {
    const id = x.driverId, e = pdErr[id] || {}, s = storeRec(w, x.storeId);
    const title = [x.name, s ? SW.storeTitle(s) : x.storeName].filter(Boolean).join(" · ");
    const fields = x.worked ? fieldIn("moPdMi_" + id, "Miles at check-in", x.miles != null ? miles(x.miles) : "", "", 'inputmode="numeric" placeholder="Not sent"', e.miles)
      + fieldIn("moPdTk_" + id, "Truck", x.unit || "", "moTruck", 'autocapitalize="characters" placeholder="Truck number"', e.unit)
      + fieldIn("moPdRt_" + id, "Routes", x.routes != null ? String(x.routes) : "", "", 'inputmode="numeric" placeholder="How many"', e.routes)
      : `<p class="mo-dark">${esc(x.notWorking ? "Not working · " + x.line : x.line)}</p><button class="btn second h48 mo-wide" type="button" data-ed="hand" data-id="${esc(id)}" data-day="${esc(x.day)}" style="margin-top:12px">${esc(x.first + " worked: enter the check-in")}</button>`;
    return U().card(U().head(title) + `<div class="mo-pad">${U().fact("amber", "moUndo", "Reopened · fix, then OK again", "It goes back to the tracker when you OK it.")}` + fields + `</div>`, "mo-dcard", ` data-day-card="${esc(id)}"`);
  }
  /* Morning's own navy top: the date picks another day, "All stores" one store; the bell as on Morning */
  function pastTop(w, day) {
    const sid = storeNow(w), s = sid ? storeRec(w, sid) : null, words = s ? SW.storeTitle(s) : "All stores";
    let n = 0; try { n = SW.actionCount && w.status === "ready" ? SW.actionCount(w) : 0; } catch (e) { SW.fail("the bell's count", e); }
    const subHtml = `<button class="mo-dpick" type="button" data-ed="pick-day" aria-haspopup="dialog" aria-label="${esc("Day: " + dayWords(day) + ". Pick another day")}"><span>${esc(dayWords(day))}</span></button>`
      + ` · <button class="mo-dpick" type="button" data-ed="pick-store" aria-haspopup="dialog" aria-label="${esc("Showing " + words + ". Pick a store")}"><span>${esc(words)}</span>${I("moDown", "mo-dc")}</button>`;
    return { title: "Morning", sub: dayWords(day) + " · " + words, subHtml, tile: { href: "#/inbox", icon: "bell", label: n ? "Action items: " + SW.plural(n, "text") + " need you" : "Action items: nothing to do" } };
  }
  function pagePast(day) {
    const w = ws(), S = SW.textingSettings(w), today = SW.todayIn(S.tz), top = pastTop(w, day);
    const frame = (body, action) => SW.frame({ active: "morning", tab: "morning", top, narrow: true, body: `<div class="mo">${body}</div>`, action: action || "" });
    const note = (icon, t1, t2) => U().card(`<div class="mo-pad" style="padding-top:14px">${U().fact("grey", icon, t1, t2)}</div>`);
    if (!isOwner()) return frame(note("moLock", "Only the owner fixes past days for now", SW.preview.on ? "This is a preview of a dispatcher’s view." : "The owner puts each day in the tracker."));
    if (day > today) return frame(note("moCal", "That day hasn’t come yet", "Pick today or a day before it."));
    if (day < firstDay(w, today)) return frame(note("moCal", "Fix older days in the tracker", "Dispatch has the texts from " + dayWords(firstDay(w, today)) + " on."));
    if (!SW.inPractice() && (w.xfail || {}).textdays) return frame(U().failBox("That day’s texts couldn’t load"));
    if (!SW.textReady(w) || (!SW.inPractice() && w.textdays == null) || !w.dayready) return frame(U().loadingBox("Loading the day"));
    const sid = storeNow(w), all = SW.reviewDay(w, day).rows, rows = sid ? all.filter(x => x.storeId === sid) : all;
    const open = reopenedRows(rows), openIds = new Set(open.map(x => x.driverId)), rest = rows.filter(x => !openIds.has(x.driverId));
    const need = rest.filter(x => x.state === "need"), others = rest.filter(x => x.state !== "need");
    const chips = [["in", "green", "in the tracker"], ["ok", "green", "OK’d"], ["ready", "amber", "waiting for your OK"], ["wait", "grey", "not in yet"]].map(([st, tone, words]) => { const n = others.filter(x => x.state === st).length; return n ? { tone, text: n + " " + words } : null; }).filter(Boolean);
    /* each other driver: the state first in the line, and Fix (it reopens the day) on a day that's OK'd or in the tracker */
    const rowOf = x => fixRow(x, x.state === "in" || x.state === "ok" ? fixBtn(x, "reopen") : "", stateLine(x));
    const needBox = need.length ? SW.fold({ id: "past:needs", title: "Needs you", count: need.length, countTone: "red", open: true, body: need.map(x => fixRow(x, actBtn(x, x.needs[0]), x.needs[0].line)).join("") }) : "";
    const otherBox = others.length ? SW.fold({ id: "past:others", title: open.length || need.length ? "Other drivers that day" : "Drivers that day", count: others.length, open: !open.length && !need.length, chips, body: others.map(rowOf).join("") }) : "";
    const ready = rest.filter(x => x.state === "ready"), n = open.length + ready.length;
    const akey = "past:" + day, action = n || SW.moAnswered(akey) ? U().mainBtn(n === 1 ? "OK and put in the tracker" : "OK and put " + SW.plural(n, "day") + " in the tracker", `data-ed="ok-past" data-day="${esc(day)}"`, "", akey) : "";
    const practice = SW.inPractice() ? `<div style="margin-top:14px">${U().fact("violet", "moCheck", "Practice", "Nothing is saved, and nothing goes to the tracker.")}</div>` : "";
    const empty = rows.length ? "" : note("moCal", "Nothing to fix", sid && all.length ? "Nobody at " + SW.storeTitle(storeRec(w, sid)) + " worked or texted that day." : "Nobody worked or texted that day.");
    return frame(practice + pastBar(day, rows) + open.map(x => dayCard(x, w)).join("") + findBox(rest.length, "moPastQ") + needBox + otherBox + empty, action);
  }
  /* pick a day: today (the Morning board) or one before it, back to the first day Dispatch has the texts of */
  SW.pickDay = () => {
    const w = ws(), today = SW.todayIn(tzOf(w)), r = SW.route(), qd = qs().get("day"), list = [], first = firstDay(w, today);
    const cur = r[0] === "morning" && r[1] === "day" && r[2] ? r[2] : r[0] === "morning" && /^\d{4}-\d{2}-\d{2}$/.test(qd || "") ? qd : today;
    for (let d = today; d >= first; d = SW.addDays(d, -1)) list.push(d);
    const sid = storeNow(w);
    const line = d => { if (!w.textdays && !SW.inPractice()) return ""; const all = SW.reviewDay(w, d).rows, R = summarize(d, sid ? all.filter(x => x.storeId === sid) : all);
      return !R.total ? "Nothing texted" : [R.done ? R.done + " in the tracker" : "", R.ready ? R.ready + " waiting for your OK" : "", R.needs ? needWords(R.needs) : "", R.waiting ? R.waiting + " not in yet" : ""].filter(Boolean).join(" · "); };
    SW.sheet.open({ title: "Pick a day", desc: "Fix a day that’s already in the tracker, or OK one that waits.", cls: "mo-sh",
      body: `<div class="mo-sb"><div class="mo-opts" role="radiogroup" aria-label="Day">${list.map(d => `<button class="mo-opt" type="button" role="radio" aria-checked="${d === cur}" data-sheet-act="day:${d}"${d === cur ? " data-first" : ""}><span class="mo-radio" aria-hidden="true"></span>${U().rowText((d === today ? "Today, " : d === SW.addDays(today, -1) ? "Yesterday, " : "") + dayWords(d), line(d))}</button>`).join("")}</div></div>`,
      onAct: a => { if (a.indexOf("day:") !== 0) return; const d = a.slice(4); SW.sheet.close(true); if (K().hint) K().hint("tab"); SW.go(d === today ? "morning" : "morning/day/" + d); SW.say(dayWords(d) + (d === today ? ", today" : "")); } });
  };
  /* pick a store for the past day (All stores, or one) */
  function pickStore(day) {
    const w = ws(), cur = storeNow(w), all = SW.reviewDay(w, day).rows, stores = SW.dispatchStores(w);
    const count = sid => SW.plural((sid ? all.filter(x => x.storeId === sid) : all).length, "driver");
    const opt = (id, t1, i) => `<button class="mo-opt" type="button" role="radio" aria-checked="${cur === id}" data-sheet-act="store:${esc(id || "all")}"${cur === id || (!i && !cur) ? " data-first" : ""}><span class="mo-radio" aria-hidden="true"></span>${U().rowText(t1, count(id))}</button>`;
    SW.sheet.open({ title: "Stores", desc: dayWords(day), cls: "mo-sh", body: `<div class="mo-sb"><div class="mo-opts" role="radiogroup" aria-label="Stores">${opt("", "All stores", 0)}${stores.map((s, i) => opt(s.id, SW.storeTitle(s), i + 1)).join("")}</div></div>`,
      onAct: a => { if (a.indexOf("store:") !== 0) return; const id = a.slice(6); dayStore = id === "all" ? "" : id; try { sessionStorage.setItem(STORE_KEY, dayStore); } catch (e) { SW.fail("remember the store", e); } SW.sheet.close(true); SW.set({}); SW.say("Showing " + (dayStore ? SW.storeTitle(storeRec(w, dayStore)) : "all stores")); } });
  }

  /* ================= the windows: enter by hand (picture 12), fuel, miles, truck, routes, fix (picture 18's) ================= */
  const nameOf = id => T((driverOf(ws(), id) || {}).name) || "This driver", firstOf = id => SW.first(nameOf(id)) || "They";
  const val = id => ((document.getElementById(id) || {}).value || "");
  /* the trucks to pick from: the one on the day, the driver's own, the store's, then the rest (five as buttons, the rest typed) */
  function trucksFor(w, id, storeId, unit) {
    const fixed = SW.fixedTruck ? SW.fixedTruck(w, id) : null, st = storeId ? SW.storeSet(w, storeId) : null, onDay = unit ? (w.trucks || []).find(t => t && T(t.unit) === unit) : null, ids = [];
    [onDay && onDay.id, fixed && fixed.id].concat(st && Array.isArray(st.truckIds) ? st.truckIds : []).concat((w.trucks || []).map(t => t && t.id)).forEach(x => { if (x && ids.indexOf(x) < 0) ids.push(x); });
    return ids.map(x => (w.trucks || []).find(t => t && t.id === x)).filter(t => t && T(t.unit));
  }
  const segBtns = (name, label, opts, cur, lid) => `<p class="mo-fl mo-segl" id="${lid}">${esc(label)}</p><div class="mo-seg" role="radiogroup" aria-labelledby="${lid}">${opts.map(o => `<button type="button" role="radio" class="mo-segb${o.v === cur ? " on" : ""}" aria-checked="${o.v === cur}" data-sheet-act="${name}:${esc(o.v)}">${esc(o.t)}</button>`).join("")}</div>`;
  /* the truck part of a window: up to five buttons, then "Another truck" (typed) */
  function truckPart(F, tks, lid) {
    const five = tks.slice(0, 5), more = tks.length > five.length || !five.length;
    return segBtns("tk", "Truck", five.map(t => ({ v: t.id, t: T(t.unit) })), F.truckId, lid)
      + (F.truckId === "other" ? `<label class="mo-fld"><span class="mo-fl">Truck number</span><span class="mo-in">${I("moTruck")}<input id="moTkU" type="text" autocomplete="off" autocapitalize="characters" value="${esc(F.unit)}" placeholder="Like 102"></span></label>`
        : more ? `<button class="mo-tlink" type="button" data-sheet-act="tk:other">Another truck</button>` : "");
  }
  const errHtml = msg => (msg ? `<div style="margin-top:12px">${U().fact("red", "moAlert", msg, "")}</div>` : "");
  /* the window's body again in place (a button picked, a line said); what was typed is kept in F first */
  const redraw = html => { const box = document.querySelector("#sheet .shb"); if (box) box.innerHTML = html; };
  /* a save answered on its button, then the window goes */
  function saved(b, words, toast) {
    const win = document.getElementById("sheet");
    if (K().answer) K().answer(b, "Saved");
    /* (only this window goes: one opened meanwhile stays) */
    setTimeout(() => { if (win && document.getElementById("sheet") === win) SW.sheet.close(true); if (toast) SW.toast(toast.msg, toast.undo || undefined); }, 650);
    SW.say(words);
  }
  function failed(b, err, what) { if (K().busy) K().busy(b, false); const why = err && err.code === "blocked" ? err.why : err && err.preview ? "" : "Couldn’t save. Check the connection and try again."; SW.fail("end of day " + what, err, why); return why; }

  /* Enter by hand (picture 12): the time, the truck, the routes; or "didn't work" */
  function handWindow(id, day) {
    const w = ws(); if (!isOwner()) return;
    const x = SW.reviewDay(w, day).rows.find(r => r.driverId === id); if (!x) return;
    const first = x.first || firstOf(id), tz = x.tz || tzOf(w), now = SW.now(), today = day === SW.todayIn(tz);
    const tks = trucksFor(w, id, x.storeId, x.unit), start = (x.role && x.role.start) || (SW.storeSet(w, x.storeId) || {}).start || SW.driverTexting(w, id).time || "";
    const F = { time: SW.mins(start) != null ? SW.hm(SW.mins(start)) : "", truckId: tks[0] ? tks[0].id : "other", unit: "", routes: x.routes >= 1 && x.routes <= 3 ? x.routes : 1, err: "" };
    const keep = () => { const t = document.getElementById("moHandAt"), u = document.getElementById("moTkU"); if (t) F.time = t.value; if (u) F.unit = u.value; };
    const body = () => `<div class="mo-sb">${U().fact("blue", "pencil", "You’re entering it by hand", (today ? "Texts to " + first + " stop for today. " : "") + "It goes into the tracker when you OK the day.")}`
      + `<label class="mo-fld"><span class="mo-fl" id="moHandAtL">Check-in time</span><span class="mo-in mo-tin">${I("moClock")}<span class="mo-tv${F.time ? "" : " none"}" aria-hidden="true">${esc(F.time ? SW.clock(F.time) : "Pick a time")}</span><input id="moHandAt" type="time" value="${esc(F.time)}" aria-labelledby="moHandAtL"${today ? ` max="${esc(SW.hm(SW.minsAt(now, tz)))}"` : ""}></span></label>`
      + truckPart(F, tks, "moHandTkL") + segBtns("rt", today ? "Routes today" : "Routes", [1, 2, 3].map(n => ({ v: String(n), t: String(n) })), String(F.routes), "moHandRtL") + errHtml(F.err) + `</div>`;
    SW.sheet.open({ title: first + "’s check-in", desc: x.name + " · " + dayWords(day), cls: "mo-sh", body: body(),
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="save" data-first>Save check-in</button><button class="mo-tlink" type="button" data-sheet-act="notcoming">${esc(first + (today ? " didn’t work today" : " didn’t work that day"))}</button>`,
      onAct: (a, b) => {
        if (a.indexOf("tk:") === 0) { keep(); F.truckId = a.slice(3); F.err = ""; redraw(body()); if (F.truckId === "other") { const u = document.getElementById("moTkU"); if (u) u.focus(); } SW.sheet.dirty(true); return; }
        if (a.indexOf("rt:") === 0) { keep(); F.routes = +a.slice(3) || 1; redraw(body()); SW.sheet.dirty(true); return; }
        if (b.classList.contains("busy") || b.classList.contains("k-done")) return;
        if (a === "notcoming") { if (K().busy) K().busy(b); SW.notComing(ws(), id, day).then(() => saved(b, first + " didn’t work: the day goes in as not working", { msg: first + " didn’t work: the day goes in as not working" }), err => { const why = failed(b, err, "not working"); if (why) { F.err = why; redraw(body()); } }); return; }
        if (a !== "save") return;
        keep();
        const m = SW.mins(F.time), at = m == null ? 0 : SW.msAt(day, m, tz), unit = SW.typedUnit(F.unit);
        F.err = m == null ? "Pick the time " + first + " got there." : at > now + 60000 ? "Pick a time up to now." : F.truckId === "other" && !unit ? "Type the truck number, like 102." : "";
        if (F.err) { redraw(body()); SW.say(F.err); return; }
        if (K().busy) K().busy(b);
        SW.handCheckIn(ws(), id, day, F.truckId === "other" ? { at, unit, routes: F.routes } : { at, truckId: F.truckId, routes: F.routes })
          .then(() => saved(b, first + "’s check-in is in"), err => { const why = failed(b, err, "check-in by hand"); if (why) { F.err = why; redraw(body()); } });
      } });
  }
  /* Fix truck: the buttons, or another truck typed */
  function truckWindow(id, day) {
    const w = ws(); if (!isOwner()) return;
    const x = SW.reviewDay(w, day).rows.find(r => r.driverId === id); if (!x) return;
    const first = x.first || firstOf(id), tks = trucksFor(w, id, x.storeId, ""), known = tks.find(t => T(t.unit) === x.unit);
    const F = { truckId: known ? known.id : "other", unit: known ? "" : x.unit, err: "" };
    const keep = () => { const u = document.getElementById("moTkU"); if (u) F.unit = u.value; };
    const body = () => `<div class="mo-sb">${x.unit && !known ? U().fact("amber", "moTruck", first + " texted truck " + x.unit, "It isn’t one of your trucks. Pick the truck, or add it in the tracker first.") : ""}${truckPart(F, tks, "moTkL")}${errHtml(F.err)}</div>`;
    SW.sheet.open({ title: first + "’s truck", desc: x.name + " · " + dayWords(day), cls: "mo-sh", body: body(),
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="save" data-first>Save truck</button>`,
      onAct: (a, b) => {
        if (a.indexOf("tk:") === 0) { keep(); F.truckId = a.slice(3); F.err = ""; redraw(body()); SW.sheet.dirty(true); return; }
        if (a !== "save" || b.classList.contains("busy") || b.classList.contains("k-done")) return;
        keep();
        const tk = F.truckId !== "other" ? tks.find(t => t.id === F.truckId) : null, unit = tk ? T(tk.unit) : SW.typedUnit(F.unit);
        if (!unit) { F.err = "Type the truck number, like 102."; redraw(body()); SW.say(F.err); return; }
        if (K().busy) K().busy(b);
        SW.dayFix(ws(), id, day, { unit }).then(() => saved(b, "Truck " + unit + " saved"), err => { const why = failed(b, err, "fix truck"); if (why) { F.err = why; redraw(body()); } });
      } });
  }
  /* Enter routes: 1, 2 or 3 */
  function routesWindow(id, day) {
    const w = ws(); if (!isOwner()) return;
    const x = SW.reviewDay(w, day).rows.find(r => r.driverId === id); if (!x) return;
    const first = x.first || firstOf(id), F = { routes: x.routes >= 1 && x.routes <= 3 ? x.routes : 1 };
    const body = () => `<div class="mo-sb">${segBtns("rt", day === SW.todayIn(x.tz || tzOf(w)) ? "Routes today" : "Routes", [1, 2, 3].map(n => ({ v: String(n), t: String(n) })), String(F.routes), "moRtL")}<p class="mo-dark">${esc("More than 3? Type it with Fix.")}</p></div>`;
    SW.sheet.open({ title: first + "’s routes", desc: x.name + " · " + dayWords(day), cls: "mo-sh", body: body(),
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="save" data-first>Save routes</button>`,
      onAct: (a, b) => {
        if (a.indexOf("rt:") === 0) { F.routes = +a.slice(3) || 1; redraw(body()); SW.sheet.dirty(true); return; }
        if (a !== "save" || b.classList.contains("busy") || b.classList.contains("k-done")) return;
        if (K().busy) K().busy(b);
        SW.dayFix(ws(), id, day, { routes: F.routes }).then(() => saved(b, SW.plural(F.routes, "route") + " saved"), err => failed(b, err, "routes"));
      } });
  }
  /* a typed amount or number in a window (fuel, a receipt, the miles) */
  function typedWindow(act, id, day, ref) {
    const w = ws(); if (!isOwner()) return;
    const x = SW.reviewDay(w, day).rows.find(r => r.driverId === id); if (!x) return;
    const D = x.doc || {}, first = x.first || firstOf(id);
    const money = (i, label) => `<label class="mo-fld"><span class="mo-fl">${esc(label)}</span><span class="mo-in"><span class="mo-cur">$</span><input id="${i}" type="text" inputmode="decimal" autocomplete="off" placeholder="0"></span></label>`;
    const F = {
      fuel: { title: first + "’s fuel", button: "Save fuel", body: () => money("moFuelAmt", "What the receipt says") + `<p class="mo-dark">${esc(first + " texted NEED FUEL" + (+(D.needFuel || {}).amount > 0 ? " " + Math.round(+D.needFuel.amount) : "") + " and sent no receipt.")}</p>`,
        extra: `<button class="mo-tlink" type="button" data-sheet-act="nofuel">No fuel was bought</button>`,
        read: () => { const a = SW.typedAmount(val("moFuelAmt")); if (!(a > 0)) return { err: "Type the amount, like 148.20." }; return { run: () => SW.dayFix(ws(), id, day, { fuel: a }), done: "Fuel " + SW.money(a) + " saved" }; } },
      amount: { title: first + "’s receipt", button: "Save amount", body: () => money("moFuelAmt", "What the receipt says"),
        read: () => { const a = SW.typedAmount(val("moFuelAmt")); if (!(a > 0)) return { err: "Type the amount, like 148.20." }; return { run: () => SW.fixFuel(ws(), id, day, ref, a), done: "Receipt " + SW.money(a) + " saved" }; } },
      miles: { title: first + "’s miles", button: "Save miles", body: () => fieldIn("moMi", "Miles at check-in", x.miles != null ? miles(x.miles) : "", "", 'inputmode="numeric" placeholder="Like 123456"') + (D.odo && D.odo.fit === false && +D.odo.last > 0 ? `<p class="mo-dark">${esc("The last reading for this truck was " + miles(D.odo.last) + ".")}</p>` : ""),
        read: () => { const v = SW.typedMiles(val("moMi")); if (!(v >= 1 && v <= 9999999)) return { err: "Type the miles on the dashboard, like 123456." }; return { run: () => (ref ? SW.fixMiles(ws(), id, day, ref, v) : SW.dayFix(ws(), id, day, { miles: v })), done: "Miles saved" }; } }
    }[act];
    if (!F) return;
    let err = "";
    const body = () => `<div class="mo-sb">${F.body()}${errHtml(err)}</div>`;
    SW.sheet.open({ title: F.title, desc: x.name + " · " + dayWords(day), cls: "mo-sh", body: body(),
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="save">${esc(F.button)}</button>${F.extra || ""}`,
      onAct: (a, b) => {
        if (b.classList.contains("busy") || b.classList.contains("k-done")) return;
        let run, done;
        if (a === "nofuel") { run = () => SW.dayFix(ws(), id, day, { noFuel: true }); done = "No fuel for " + first + ": saved"; }
        else if (a === "save") {
          const r = F.read();
          if (r.err) { const keep = {}; document.querySelectorAll("#sheet .shb input").forEach(i => { keep[i.id] = i.value; }); err = r.err; redraw(body()); Object.keys(keep).forEach(k => { const i = document.getElementById(k); if (i) i.value = keep[k]; }); SW.say(r.err); return; }
          run = r.run; done = r.done;
        } else return;
        if (K().busy) K().busy(b);
        Promise.resolve().then(run).then(() => saved(b, done, { msg: done }), e => { const why = failed(b, e, act); if (why) { err = why; redraw(body()); } });
      } });
  }
  /* Fix a day that worked: the miles, the truck and the routes, as on a reopened day (picture 56); Undo puts them back */
  function fixWindow(id, day) {
    const w = ws(); if (!isOwner()) return;
    const x = SW.reviewDay(w, day).rows.find(r => r.driverId === id); if (!x) return;
    const first = x.first || firstOf(id), was = { miles: x.miles, unit: x.unit, routes: x.routes }, E = {};
    const body = () => `<div class="mo-sb">${x.state === "in" || x.state === "ok" ? U().fact("amber", "moUndo", "This day is in the tracker", "Saving opens it again, and it goes back in when you OK it.") : ""}`
      + fieldIn("moMi", "Miles at check-in", x.miles != null ? miles(x.miles) : "", "", 'inputmode="numeric" placeholder="Not sent"', E.miles)
      + fieldIn("moTk", "Truck", x.unit || "", "moTruck", 'autocapitalize="characters" placeholder="Truck number"', E.unit)
      + fieldIn("moRt", "Routes", x.routes != null ? String(x.routes) : "", "", 'inputmode="numeric" placeholder="How many"', E.routes) + `</div>`;
    SW.sheet.open({ title: "Fix " + first + "’s day", desc: x.name + " · " + dayWords(day), cls: "mo-sh", body: body(),
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="save">Save fix</button>`,
      onAct: (a, b) => {
        if (a !== "save" || b.classList.contains("busy") || b.classList.contains("k-done")) return;
        const mi = T(val("moMi")), u = T(val("moTk")), rt = T(val("moRt")), f = {};
        Object.keys(E).forEach(k => delete E[k]);
        if (mi) { const v = SW.typedMiles(mi); if (!(v >= 1 && v <= 9999999)) E.miles = "Type the miles on the dashboard, like 123456."; else if (v !== x.miles) f.miles = v; }
        if (u) { const unit = SW.typedUnit(u); if (!unit) E.unit = "Type the truck number, like 102."; else if (unit !== x.unit) f.unit = unit; }
        if (rt) { const n = Math.round(+rt.replace(/\D/g, "")); if (!(n >= 1 && n <= 9)) E.routes = "Type 1 to 9 routes."; else if (n !== x.routes) f.routes = n; }
        if (Object.keys(E).length) { const keep = { moMi: val("moMi"), moTk: val("moTk"), moRt: val("moRt") }; redraw(body()); Object.keys(keep).forEach(k => { const i = document.getElementById(k); if (i) i.value = keep[k]; }); const k = E.miles ? "moMi" : E.unit ? "moTk" : "moRt", i = document.getElementById(k); if (i) i.focus(); SW.say(E[{ moMi: "miles", moTk: "unit", moRt: "routes" }[k]]); return; }
        if (!Object.keys(f).length) { SW.sheet.close(true); SW.toast("Nothing changed."); return; }
        const undo = {}; if (f.miles != null && was.miles != null) undo.miles = was.miles; if (f.unit && was.unit) undo.unit = was.unit; if (f.routes != null && was.routes != null) undo.routes = was.routes;
        if (K().busy) K().busy(b);
        SW.dayFix(ws(), id, day, f).then(() => saved(b, first + "’s day saved", { msg: "Fixed " + first + "’s day.", undo: Object.keys(undo).length ? { label: "Undo", run: () => SW.dayFix(ws(), id, day, undo, "undo|" + day + "|" + id).then(() => SW.toast("Put back."), e => SW.fail("undo the fix", e, "Couldn’t put it back. Try again.")) } : null }),
          e => failed(b, e, "fix"));
      } });
  }

  /* ================= taps ================= */
  const inApp = el => { const a = document.getElementById("app"); return !!(a && el && a.contains(el)); };
  function okAll(btn, day) {
    const w = ws(), R = SW.reviewDay(w, day), ids = R.rows.filter(x => x.state === "ready").map(x => x.driverId);
    if (!ids.length || btn.classList.contains("busy") || btn.getAttribute("aria-disabled") === "true") return;
    if (K().busy) K().busy(btn);
    SW.okDay(w, day, ids).then(() => { if (K().busy) K().busy(btn, false); const m = SW.plural(ids.length, "day") + " OK’d"; SW.moAnswer("review:" + day, m); SW.say(m + ". The tracker puts them in."); },
      err => { if (K().busy) K().busy(btn, false); SW.fail("OK the day", err, err && err.preview ? "" : "Couldn’t OK the days. Check the connection and try again."); if (K().answer && !(err && err.preview)) K().answer(btn, "Didn’t go: try again", { tone: "fail" }); });
  }
  function okPast(btn, day) {
    const w = ws(), sid = storeNow(w), all = SW.reviewDay(w, day).rows, rows = sid ? all.filter(x => x.storeId === sid) : all;
    const open = reopenedRows(rows), openIds = new Set(open.map(x => x.driverId)), ready = rows.filter(x => x.state === "ready" && !openIds.has(x.driverId));
    if (btn.classList.contains("busy") || btn.getAttribute("aria-disabled") === "true") return;
    const list = [], errs = {};
    open.forEach(x => {
      const id = x.driverId, mi = T(val("moPdMi_" + id)), u = T(val("moPdTk_" + id)), rt = T(val("moPdRt_" + id)), f = {}, e = {};
      if (mi) { const v = SW.typedMiles(mi); if (!(v >= 1 && v <= 9999999)) e.miles = "Type the miles, like 123456."; else if (v !== x.miles) f.miles = v; }
      if (u) { const unit = SW.typedUnit(u); if (!unit) e.unit = "Type the truck number."; else if (unit !== x.unit) f.unit = unit; }
      if (rt) { const n = Math.round(+String(rt).replace(/\D/g, "")); if (!(n >= 1 && n <= 9)) e.routes = "Type 1 to 9 routes."; else if (n !== x.routes) f.routes = n; } else if (x.worked) e.routes = "Type how many routes.";
      if (Object.keys(e).length) errs[id] = e;
      list.push({ driverId: id, fix: Object.assign(f, { reopen: true }) });
    });
    Object.keys(pdErr).forEach(k => delete pdErr[k]); Object.assign(pdErr, errs);
    if (Object.keys(errs).length) {
      /* (what was typed stays in the boxes when the page is drawn again with the red lines) */
      const typed = {}; open.forEach(x => ["moPdMi_", "moPdTk_", "moPdRt_"].forEach(p => { const i = document.getElementById(p + x.driverId); if (i) typed[i.id] = i.value; }));
      SW.set({}); setTimeout(() => { Object.keys(typed).forEach(k => { const i = document.getElementById(k); if (i) i.value = typed[k]; }); const k = Object.keys(errs)[0], f = errs[k].miles ? "moPdMi_" : errs[k].unit ? "moPdTk_" : "moPdRt_", i = document.getElementById(f + k); if (i) i.focus(); }, 0);
      const k = Object.keys(errs)[0]; SW.say(errs[k].miles || errs[k].unit || errs[k].routes); return;
    }
    ready.forEach(x => list.push({ driverId: x.driverId, fix: {} }));
    if (!list.length) return;
    if (K().busy) K().busy(btn);
    SW.okDays(w, day, list).then(() => { if (K().busy) K().busy(btn, false); const m = list.length === 1 ? "OK’d" : SW.plural(list.length, "day") + " OK’d"; SW.moAnswer("past:" + day, m); SW.say(m + ". The tracker puts " + (list.length === 1 ? "it" : "them") + " in."); },
      err => { if (K().busy) K().busy(btn, false); SW.fail("OK a past day", err, err && err.preview ? "" : "Couldn’t OK the day. Check the connection and try again."); if (K().answer && !(err && err.preview)) K().answer(btn, "Didn’t go: try again", { tone: "fail" }); });
  }
  function reopen(btn, id, day) {
    if (!isOwner() || SW.endDayBusy("reopen|" + day + "|" + id)) return;
    const D = SW.textDayDoc(ws(), id, day) || {}, was = { okAt: +D.okAt || 0, okBy: D.okBy || "", applied: +D.applied || 0 };
    if (K().busy) K().busy(btn);
    SW.reopenDay(ws(), id, day).then(() => {
      const now = SW.textDayDoc(ws(), id, day) || {}, f = firstOf(id), m = f + "’s day is open again. Fix it, then OK it.";
      was.reopened = +now.reopened || 0;
      SW.toast(m, was.reopened ? { label: "Undo", run: () => SW.reopenUndo(ws(), id, day, was).then(() => { SW.toast(f + "’s day is back in the tracker."); SW.say(f + "’s day is back in the tracker."); }, e => SW.fail("undo the reopen", e, "Couldn’t put it back. Try again.")) } : undefined); SW.say(m);
    }, err => { if (K().busy) K().busy(btn, false); SW.fail("reopen a day", err, err && err.preview ? "" : "Couldn’t open the day again. Try again."); });
  }
  document.addEventListener("click", e => {
    const t = e.target.closest && e.target.closest("[data-ed]"); if (!t || !inApp(t)) return;
    const a = t.dataset.ed, id = t.dataset.id, day = t.dataset.day;
    if (a === "ok-all") okAll(t, day);
    else if (a === "ok-past") okPast(t, day);
    else if (a === "pick-day") SW.pickDay();
    else if (a === "pick-store") { const r = SW.route(); if (r[0] === "morning" && r[1] === "day" && r[2]) pickStore(r[2]); }
    else if (a === "reopen") reopen(t, id, day);
    else if (a === "hand") handWindow(id, day);
    else if (a === "truck") truckWindow(id, day);
    else if (a === "routes") routesWindow(id, day);
    else if (a === "fix") fixWindow(id, day);
    else if (a === "fuel" || a === "amount" || a === "miles") typedWindow(a, id, day, t.dataset.ref || "");
  });
  /* a typed fix clears its own red line */
  document.addEventListener("input", e => { const t = e.target; if (!t || !t.id || !/^moPd(Mi|Tk|Rt)_/.test(t.id)) return; const id = t.id.slice(7), k = { Mi: "miles", Tk: "unit", Rt: "routes" }[t.id.slice(4, 6)]; if (pdErr[id] && pdErr[id][k]) { delete pdErr[id][k]; } });

  /* ================= addresses (batch 7's Review the day keeps #/more/review) ================= */
  SW.endDayView = () => ["more/today", pageReview];
  SW.pastDayView = r => (/^\d{4}-\d{2}-\d{2}$/.test(r[2] || "") ? ["morning/day", () => pagePast(r[2])] : null);
  const oldTitle = SW.pageTitle;
  SW.pageTitle = key => ({ "more/today": "Review today", "morning/day": "Morning" })[key] || (oldTitle ? oldTitle(key) : "");
  SW.endDayKit = { needsOf, reopenedRows, pdErr, trucksFor };
})(window.SW);
