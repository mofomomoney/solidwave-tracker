/* SolidWave Dispatch v2 (Dec 20, 2026): the Schedule, one page (pictures 20–28). The owner's rules at the top of docs/solidwave/DESIGN.md
   win over the rest of the guide. There are no Day or Time off tabs, no draft and no Publish: every change is saved at once.
   - One fold box per store: its drivers by the week's route days, with a word in every cell (Works, Off, Backup, "Covers Sam", Closed),
     and a route's own row when it needs something (No driver, Waiting, Won't run). Then the backups, the time off and the closed days.
   - Tap a driver's day: Time off or Backup (21). Tap a red day: Find a driver or Won't run (22).
   - Add time off: the days picked on a calendar, never typed (23); then what to do about those days (24): Find a driver (25),
     Won't run · text the contractor (26), or Decide later.
   - Add a closed day (27). Remove time off or a closed day with Undo; if the contractor was told a route won't run, the app reminds to
     tell them it will run (28).
   The data is texting.js and actions.js (v2) and day.js (each day's plan). Nothing here writes the tracker's records. A driver is texted
   only through SW.sendOffers (the texting helper sends it); the contractor is texted from the owner's own phone.

   ROUTES (this file answers them; main.js sends every #/schedule… address to SW.scheduleView)
     #/schedule                          this week, all stores
     #/schedule?day=YYYY-MM-DD           the week of that day; &store=<store id> one store
     #/schedule/day/<d>, /availability, /review, /swap/<d>, /replace/<d>   older addresses: the week of that day

   SHARED (for Morning, Inbox and Drivers; each opens a window over the page that asked)
     SW.sched.daySheet(driverId, day)            picture 21: a driver's day
     SW.sched.routeSheet(gid, slotKey, day)      picture 22: a route's day
     SW.timeOffFor(driverId, { from, to, asked, why })   picture 23, then 24 (SW.timeOffCan(driverId) says whether it can open)
     SW.findDriver(gid, slotKey, days)           picture 25
     SW.wontRunSheet(gid, slotKey, days)         picture 26
     SW.routeDecide(gid, slotKey, days)          picture 24 without time off: Find a driver / Won't run / Decide later
     SW.tellContractor(gid, b, kind)             Tell the contractor and Did you send it? (pictures 06 and 07); kind "off" | "back"
     SW.addClosedDay()                           picture 27
     SW.schedCell(ws, day, driverId)             the word a driver's day has: { word, tone, kind, … }
     SW.storeTitle(store)                        "Joplin · 3403" */
"use strict";
(function (SW) {
  const esc = SW.esc, I = SW.icon;
  const ws = () => SW.state.ws || {};
  const T = s => String(s == null ? "" : s).trim();
  const enc = encodeURIComponent;
  const isDay = s => { const d = SW.parseYmd(s); return !!d && SW.ymd(d) === s; };
  const and = a => (a.length <= 1 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
  const query = () => new URLSearchParams(location.hash.split("?")[1] || "");
  const plain = x => !!x && typeof x === "object" && !Array.isArray(x);
  /* (batch 8) changing the schedule needs "Edit the weekly schedule"; a preview never changes anything */
  const mayEdit = () => SW.can("schedule") && !SW.preview.on;
  SW.addIcons({ exitbox: "M14 4H5v16h9 M10 12h11 M17 8l4 4-4 4", undo: "M9 14L4 9l5-5 M4 9h11a5 5 0 010 10h-4" });

  /* ---------- people, stores, days ---------- */
  const driverOf = id => (ws().drivers || []).find(d => d && d.id === id) || null;
  const nameOf = id => T((driverOf(id) || {}).name) || "A driver no longer in the tracker";
  const firstOf = id => SW.first(T((driverOf(id) || {}).name)) || "The driver";
  const storeById = sid => (ws().stores || []).find(s => s && s.id === sid) || null;
  /* a store as the pictures name it: "Joplin · 3403" */
  SW.storeTitle = s => (s ? [T(s.city) || T(s.retailer) || "Store", T(s.num)].filter(Boolean).join(" · ") : "A store");
  const storeTitle = sid => SW.storeTitle(storeById(sid));
  /* (for a text: plain characters) "Joplin (3403)" */
  const storeSms = sid => { const s = storeById(sid); if (!s) return "the store"; const c = T(s.city) || T(s.retailer) || "Store"; return T(s.num) ? c + " (" + T(s.num) + ")" : c; };
  const straight = s => String(s || "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const md = d => { const x = SW.parseYmd(d); return x ? MON[x.getMonth()] + " " + x.getDate() : ""; };
  const wd = d => SW.DAYS[SW.dow(d)];
  const dShort = d => wd(d) + ", " + md(d);
  const monOf = d => SW.addDays(d, -SW.dow(d));
  const span = (a, b) => { const out = []; for (let d = a; d <= (b || a) && out.length < 400; d = SW.addDays(d, 1)) out.push(d); return out; };
  /* "Dec 21 – 26", "Dec 28 – Jan 2" */
  const weekText = (a, b) => { const x = SW.parseYmd(a), y = SW.parseYmd(b); return x.getMonth() === y.getMonth() ? md(a) + " – " + y.getDate() : md(a) + " – " + md(b); };
  const tzOf = w => SW.textingSettings(w).tz;
  const todayOf = w => SW.todayIn(tzOf(w));
  /* days in words. Within one week: "Wed, Thu, Sat" and "Tue – Sat" (three or more in a row, by the week's route days); else dates */
  function dayWords(days, cols) {
    days = days.slice().sort();
    if (!days.length) return "";
    const inWeek = cols && days.every(d => cols.indexOf(d) >= 0);
    if (!inWeek) {
      if (days.length > 4) return dShort(days[0]) + " – " + dShort(days[days.length - 1]);
      return and(days.map(dShort));
    }
    const idx = days.map(d => cols.indexOf(d)).sort((a, b) => a - b), runs = [];
    let a = idx[0], b = idx[0];
    for (let k = 1; k <= idx.length; k++) { if (idx[k] === b + 1) { b = idx[k]; continue; } runs.push([a, b]); a = b = idx[k]; }
    return runs.map(([x, y]) => (y - x >= 2 ? wd(cols[x]) + " – " + wd(cols[y]) : y === x ? wd(cols[x]) : wd(cols[x]) + ", " + wd(cols[y]))).join(", ");
  }
  /* "Wed, Thu and Sat" (the days of one stretch), else dates */
  const dayList = days => { days = days.slice().sort(); if (!days.length) return ""; const week = SW.parseYmd(days[days.length - 1]) - SW.parseYmd(days[0]) < 6 * 864e5; return days.length > 4 && !week ? dShort(days[0]) + " – " + dShort(days[days.length - 1]) : and(days.map(week ? wd : dShort)); };
  /* for a text: "Wed, Dec 23, Thu, Dec 24 and Sat, Dec 26" */
  const smsDays = days => { days = days.slice().sort(); return days.length > 4 ? dShort(days[0]) + " - " + dShort(days[days.length - 1]) : and(days.map(dShort)); };
  /* a range of time off: "Wed, Dec 23 – Sat, Dec 26", "Thu, Dec 24" */
  const rangeWords = (a, b) => (!b || a === b ? dShort(a) : dShort(a) + " – " + dShort(b));

  /* ---------- worked out once per copy of the records (and once a minute: the clock moves offers on) ---------- */
  const memo = new WeakMap();
  const cached = (w, key, f) => { if (!w || typeof w !== "object") return f(); let m = memo.get(w); const k = key + "|" + Math.floor(SW.now() / 60000); if (!m) { m = {}; memo.set(w, m); } if (!(k in m)) m[k] = f(); return m[k]; };
  const routesOn = (w, day) => cached(w, "routes|" + day, () => SW.routesOn(w, day));
  const routeAt = (w, gid, day, key) => routesOn(w, day).find(r => r.gid === gid && r.slotKey === key) || null;
  const roleOf = (w, day, id) => (SW.dayRoles(w, day) || {})[id] || null;
  /* each driver's own route: { gid, key, sid } (a driver with none is one of the backups) */
  const homes = w => cached(w, "homes", () => { const out = {}; SW.groupsOf(w).forEach(g => { const reg = SW.regulars(w, g); Object.keys(reg).forEach(k => { if (reg[k] && !out[reg[k]]) out[reg[k]] = { gid: g.id, key: k, sid: k.split("#")[0] }; }); }); return out; });
  const homeOf = (w, id) => homes(w)[id] || null;
  const groupOfDriver = (w, id) => { const h = homeOf(w, id); if (h) return SW.groupById(w, h.gid); return SW.groupsOf(w).find(g => SW.groupInfo(w, g).crew.some(c => c.id === id)) || null; };
  const regularOf = (w, gid, key) => { const g = SW.groupById(w, gid); return g ? SW.regulars(w, g)[key] || "" : ""; };
  const routeName = (w, gid, key) => SW.routeName(w, regularOf(w, gid, key), key.split("#")[0]);
  /* "truck 102": the truck they drive every day, else theirs in the tracker (one asked each morning may change it) */
  const truckWords = (w, id) => { const d = driverOf(id), t = SW.fixedTruck(w, id) || (d && d.truckId ? (w.trucks || []).find(x => x && x.id === d.truckId) : null);
    return t ? "truck " + T(t.unit) : SW.asksTruck(w, id) ? "asked which truck" : "no truck set"; };
  const startOf = (w, sid) => (SW.storeSet(w, sid) || {}).start || "";
  /* a day that has started can't be planned here any more: past days, and today once its first start has come or its morning texts have
     gone out (the Morning page has it then, so an offer or a reply never loses its route under it) */
  const textStarted = (w, g, day) => {
    if (day !== SW.todayIn(g.tz)) return false;
    const crew = SW.groupInfo(w, g).crew;
    if (crew.some(c => { const D = SW.textDayDoc(w, c.id, day, { real: true }); return !!D && (+D.morningAt > 0 || +D.firstAt > 0); })) return true;
    const ts = crew.map(c => SW.mins(SW.driverTexting(w, c.id).time)).filter(x => x != null);
    return SW.textingSettings(w).live && ts.length > 0 && SW.nowMinsIn(g.tz) >= Math.min(...ts);
  };
  const lockOf = (w, g, day) => (g ? SW.dayLock(w, g, day) || (textStarted(w, g, day) ? "running" : "") : "");
  const pending = (w, gid, key, day) => { const reg = regularOf(w, gid, key);
    return SW.offersList(w).filter(o => (o.state === "new" || o.state === "sent") && o.day === day && (!o.gid || o.gid === gid) && (o.slotKey ? o.slotKey === key : o.forDriverId === reg)); };

  /* ---------- the word each day has ---------- */
  const C = (tone, word, kind, extra) => Object.assign({ tone, word, kind }, extra || {});
  function driverCell(w, g, day, id, key) {
    if (!SW.runsOn(w, g, day)) return C("none", "No routes", "noRoutes");
    const r = routeAt(w, g.id, day, key), role = roleOf(w, day, id);
    if (r && r.closed) return C("closed", "Closed", "closed");
    if (r && r.outBy === id) return C("off", "Off", "notWorking");
    if (role && role.works) {
      if (role.gid === g.id && role.slotKey === key) return C("works", "Works", "works");
      return C("works", role.routeOf && role.routeOf !== id ? "Covers " + firstOf(role.routeOf) : "Works", "covers", { gid: role.gid, slotKey: role.slotKey, of: role.routeOf || "" });
    }
    if (role && role.why === "wontRun") return C("none", "Won’t run", "wontRun");
    if (role && role.why === "backup") return C("backup", "Backup", "backup");
    if (role && role.why === "timeOff") return C("off", "Off", "timeOff");
    if (role && role.why === "closed") return C("closed", "Closed", "closed");
    if (role && role.why === "covered") return C("off", "Off", "covered", { by: role.coverBy || (r && r.driverId) || "" });
    if (r && r.driverId && r.driverId !== id) return C("off", "Off", "covered", { by: r.driverId });
    return C("off", "Off", SW.worksDay(driverOf(id), day, w) ? "notPlanned" : "dayOff");
  }
  function routeCell(w, g, day, key) {
    if (!SW.runsOn(w, g, day)) return C("blank", "", "noRoutes");
    const r = routeAt(w, g.id, day, key);
    if (!r) return C("blank", "", "none");
    if (r.closed) return C("closed", "Closed", "closed");
    if (r.noRun) return C("none", "Won’t run", "wontRun", { need: true, told: !!r.noRun.told, entry: r.noRun });
    if (r.state === "waiting") return C("wait", "Waiting", "waiting", { need: true, offer: r.pending });
    if (!r.driverId) return C("bad", "No driver", "noDriver", { need: true, out: r.outBy || "" });
    if (r.regularId && r.driverId !== r.regularId) return C("works", firstOf(r.driverId), "covered", { by: r.driverId, cover: r.cover || null });
    return C("blank", "", "regular");
  }
  function backupCell(w, g, day, id) {
    if (!SW.runsOn(w, g, day)) return C("none", "No routes", "noRoutes");
    const rs = routesOn(w, day).filter(x => x.gid === g.id), role = roleOf(w, day, id);
    if (rs.length && rs.every(x => x.closed)) return C("closed", "Closed", "closed");
    if (rs.some(x => x.outBy === id)) return C("off", "Off", "notWorking");
    if (role && role.works) return C("works", role.routeOf && role.routeOf !== id ? "Covers " + firstOf(role.routeOf) : "Works", "covers", { gid: role.gid, slotKey: role.slotKey, of: role.routeOf || "" });
    if (role && role.why === "backup") return C("backup", "Backup", "backup");
    if (role && role.why === "timeOff") return C("off", "Off", "timeOff");
    if (SW.worksDay(driverOf(id), day, w)) return C("free", "Free", "free");
    return C("off", "Off", "dayOff");
  }
  /* (for the Drivers pages) the word a driver's day has, wherever they are */
  SW.schedCell = (w, day, id) => {
    w = w || ws(); const h = homeOf(w, id), g = groupOfDriver(w, id);
    if (!g) return C("none", "Not in your drivers", "notInCrew");
    return h ? driverCell(w, SW.groupById(w, h.gid), day, id, h.key) : backupCell(w, g, day, id);
  };
  const SAY = { works: "works", covers: "drives another route", backup: "the backup", free: "free, not the backup", off: "off", closed: "the store is closed", none: "", wait: "waiting for an answer", bad: "no driver" };
  const cellSays = c => ({ timeOff: "off, time off", dayOff: "off, not one of their work days", notWorking: "off, texted NOT WORKING", covered: "off, someone else drives the route", notPlanned: "off that day", noRoutes: "no routes that day",
    wontRun: "won’t run", waiting: "waiting for an answer", noDriver: "no driver", regular: "the regular driver drives it" })[c.kind] || (c.word ? c.word.toLowerCase() : SAY[c.tone] || "");

  /* ---------- the week ---------- */
  const groupsCount = w => SW.groupsOf(w).length;
  function weekModel(w, mon, sid) {
    return cached(w, "week|" + mon + "|" + sid, () => {
      const all7 = [0, 1, 2, 3, 4, 5, 6].map(i => SW.addDays(mon, i));
      const groups = SW.groupsOf(w).filter(g => !sid || SW.groupOfStore(w, sid) === g.id);
      let cols = all7.filter(d => groups.some(g => SW.runsOn(w, g, d)));
      if (!cols.length) { const rd = SW.textingSettings(w).routeDays; cols = all7.filter(d => rd.indexOf(SW.dow(d)) >= 0); }
      const boxes = [], backs = [];
      groups.forEach(g => {
        const info = SW.groupInfo(w, g), reg = SW.regulars(w, g), regs = new Set(Object.values(reg).filter(Boolean));
        info.stores.forEach(x => {
          if (sid && x.id !== sid) return;
          const keys = []; for (let i = 0; i < x.trucks; i++) keys.push(x.id + "#" + i);
          const rows = [];
          keys.forEach(key => { const id = reg[key] || ""; if (id) rows.push({ kind: "driver", id, key, cells: cols.map(d => driverCell(w, g, d, id, key)) }); });
          keys.forEach(key => { const id = reg[key] || "", cells = cols.map(d => routeCell(w, g, d, key));
            if (!id || cells.some(c => c.need)) rows.push({ kind: "route", id, key, cells, label: SW.routeName(w, id, x.id) }); });
          boxes.push({ g, sid: x.id, s: x.s, rows, n: keys.filter(k => reg[k]).length, num: T(x.s.num) });
        });
        const spare = info.crew.filter(c => !regs.has(c.id));
        if (spare.length) backs.push({ g, info, rows: spare.map(c => ({ kind: "backup", id: c.id, cells: cols.map(d => backupCell(w, g, d, c.id)) })) });
      });
      /* (picture 20: a box opens by itself for a day with no driver or a route that won't run; one with only an offer waiting stays
         folded, its chips say so) */
      boxes.forEach(b => { b.chips = storeChips(w, b, cols); const rc = b.rows.filter(r => r.kind === "route").map(r => r.cells).flat();
        b.hot = rc.some(c => c.kind === "noDriver" || c.kind === "wontRun"); b.rank = rc.some(c => c.kind === "noDriver") ? 0 : rc.some(c => c.kind === "wontRun") ? 1 : rc.some(c => c.kind === "waiting") ? 2 : 3; });
      /* what needs something comes first, then the store numbers (kept in that order while the page is open: see orderOf) */
      return { mon, cols, groups, boxes, backs };
    });
  }
  function storeChips(w, box, cols) {
    const chips = [], bad = new Set();
    box.rows.filter(r => r.kind === "route").forEach(r => {
      const by = { noDriver: [], waiting: [], wontRun: [] }, who = [];
      r.cells.forEach((c, i) => { if (by[c.kind]) { by[c.kind].push(cols[i]); bad.add(cols[i]); } if (c.kind === "waiting" && c.offer && who.indexOf(c.offer.driverId) < 0) who.push(c.offer.driverId); });
      if (by.noDriver.length) chips.push({ tone: "red", text: dayWords(by.noDriver, cols) + ": " + r.label + " has no driver" });
      if (by.waiting.length) chips.push({ tone: "amber", text: dayWords(by.waiting, cols) + ": waiting for " + and(who.map(firstOf)) });
      if (by.wontRun.length) chips.push({ tone: "grey", text: dayWords(by.wontRun, cols) + ": " + r.label + " won’t run" });
    });
    /* (a closed day counts as covered only inside a stretch of covered days: "Tue – Sat covered" with Friday closed, picture 28) */
    const okAll = cols.filter(d => !bad.has(d)), shut = d => SW.closedOn(w, d, box.sid);
    const near = (i, step) => { for (let j = i + step; j >= 0 && j < cols.length; j += step) { if (bad.has(cols[j])) return false; if (!shut(cols[j])) return true; } return false; };
    const ok = okAll.filter(d => !shut(d) || (near(cols.indexOf(d), -1) && near(cols.indexOf(d), 1)));
    if (okAll.length === cols.length) chips.push({ tone: "green", text: "All days covered" });
    else if (ok.length) chips.push({ tone: "green", text: dayWords(ok, cols) + " covered" });
    return chips;
  }
  function backupChips(w, bk, cols) {
    const chips = [];
    bk.rows.forEach(r => {
      const f = firstOf(r.id), cov = {}, sb = [], free = [];
      r.cells.forEach((c, i) => { if (c.kind === "covers") (cov[c.of || ""] = cov[c.of || ""] || []).push(cols[i]); if (c.kind === "backup") sb.push(cols[i]); if (c.kind === "free") free.push(cols[i]); });
      const ks = Object.keys(cov);
      if (ks.length) chips.push({ tone: "grey", text: f + ": covers " + ks.map(k => (k ? firstOf(k) : "a route") + " " + dayWords(cov[k], cols)).join(", ") });
      else if (sb.length) chips.push({ tone: "green", text: f + ": backup " + (sb.length === cols.length ? "all week" : SW.plural(sb.length, "day")) });
      else if (free.length) chips.push({ tone: "grey", text: f + ": free " + SW.plural(free.length, "day") });
      else chips.push({ tone: "amber", text: f + ": off all week" });
    });
    return chips.length > 5 ? chips.slice(0, 4).concat([{ tone: "grey", text: (chips.length - 4) + " more" }]) : chips;
  }
  /* the order the boxes keep while the page is open (needs first, then store numbers), so nothing moves under a finger */
  let order = { k: "", list: [] };
  /* (worked out again until everything has loaded, the texted days and offers too; kept from then on) */
  const allIn = w => !!w.dayready && SW.textReady(w);
  function orderOf(wk, k, w) {
    const ids = wk.boxes.map(b => b.sid), have = order.k === k && order.ready && ids.every(id => order.list.indexOf(id) >= 0) && order.list.length === ids.length;
    if (!have) order = { k, ready: allIn(w), list: wk.boxes.slice().sort((a, b) => a.rank - b.rank || String(a.num).localeCompare(String(b.num), undefined, { numeric: true }) || SW.storeTitle(a.s).localeCompare(SW.storeTitle(b.s))).map(b => b.sid) };
    return order.list.map(id => wk.boxes.find(b => b.sid === id));
  }
  const opened = new Set();
  addEventListener("hashchange", () => { if (SW.route()[0] !== "schedule") { order = { k: "", list: [] }; opened.clear(); } });
  const openOf = (id, now, w) => { if (now && allIn(w)) opened.add(id); return now || opened.has(id); };

  /* ---------- what needs the owner (the bar at the top): routes with no driver from today on, offers waiting, the contractor to tell ---------- */
  /* the week shown: each route once, with its days (today only until its morning starts) */
  function needsOf(w, groups, sid, cols) {
    const out = { need: [], wait: [], tell: [] }, today = todayOf(w), from = cols[0] > today ? cols[0] : today, to = cols[cols.length - 1];
    groups.forEach(g => {
      const rn = to >= from ? SW.routeNeeds(w, g, { from, to }) : { open: [], tell: SW.tellItems(w, g) }, by = {};
      rn.open.forEach(run => { if (sid && run.sid !== sid) return; run.days.forEach(x => { if (lockOf(w, g, x.day) || cols.indexOf(x.day) < 0) return; const r = by[run.key] = by[run.key] || { key: run.key, sid: run.sid, days: [], why: x.why, was: x.was }; r.days.push(x.day); }); });
      Object.values(by).forEach(run => {
        const days = run.days.sort(), waits = days.filter(d => pending(w, g.id, run.key, d).length), need = days.filter(d => waits.indexOf(d) < 0);
        const base = { g, key: run.key, sid: run.sid, name: routeName(w, g.id, run.key), why: run.why, was: run.was };
        if (need.length) out.need.push(Object.assign({ days: need }, base));
        if (waits.length) { const who = []; waits.forEach(d => pending(w, g.id, run.key, d).forEach(o => { if (who.indexOf(o.driverId) < 0) who.push(o.driverId); })); out.wait.push(Object.assign({ days: waits, who }, base)); }
      });
      rn.tell.forEach(t => { if (!sid || t.sid === sid) out.tell.push(Object.assign({ g }, t)); });
    });
    return out;
  }
  /* (the bar as picture 20 draws it, no arrow; a tap still opens what to do about those days) */
  const barBtn = (tone, icon, title, line, data) => `<button class="k-sbar ${tone} sc-bar" type="button" data-sc="bar"${data || ""}><span class="k-si" aria-hidden="true">${I(icon)}</span><span class="k-stx"><span class="k-st">${esc(title)}</span>${line ? `<span class="k-sl">${esc(line)}</span>` : ""}</span></button>`;
  function topHtml(w, wk, needs) {
    const out = [];
    needs.tell.forEach(t => {
      const name = SW.routeName(w, t.was[0] || regularOf(w, t.g.id, t.key), t.sid), days = dayWords(t.days, wk.cols), act = `data-sc="tell" data-g="${esc(t.g.id)}" data-b="${esc(t.b)}" data-k="${esc(t.kind)}"`;
      out.push(t.kind === "back"
        ? `<div class="sc-tell amber"><span class="sc-ti" aria-hidden="true">${I("warn")}</span><div class="sc-tx"><p class="sc-t1">Contractor told: won’t run</p><p class="sc-t2">${esc(name + " · " + days)}</p></div>${mayEdit() ? `<button class="btn primary sc-tb" type="button" ${act}>${I("chat")}<span>Text the contractor it will run</span></button>` : ""}</div>`
        : `<div class="sc-tell red"><span class="sc-ti" aria-hidden="true">${I("warn")}</span><div class="sc-tx"><p class="sc-t1">${esc(name)} won’t run</p><p class="sc-t2">${esc(days + " · " + storeTitle(t.sid) + " · the contractor isn’t told yet")}</p></div>${mayEdit() ? `<button class="btn primary sc-tb" type="button" ${act}>${I("chat")}<span>Text the contractor</span></button>` : ""}</div>`);
    });
    const n = needs.need, wt = needs.wait;
    if (n.length === 1) out.push(barBtn("red", "warn", n[0].name + " needs a driver", dayWords(n[0].days, wk.cols) + " · " + storeTitle(n[0].sid), ` data-g="${esc(n[0].g.id)}" data-k="${esc(n[0].key)}" data-v="${esc(n[0].days.join(","))}"`));
    else if (n.length) out.push(barBtn("red", "warn", n.length + " routes need a driver", SW.ui.list3(n.map(x => x.name)), ""));
    else if (wt.length === 1) out.push(barBtn("amber", "clock", "Waiting for " + and(wt[0].who.map(firstOf)) + (wt[0].who.length === 1 ? "’s answer" : "’s answers"), wt[0].name + " · " + dayWords(wt[0].days, wk.cols), ` data-g="${esc(wt[0].g.id)}" data-k="${esc(wt[0].key)}" data-v="${esc(wt[0].days.join(","))}" data-w="1"`));
    else if (wt.length) out.push(barBtn("amber", "clock", "Waiting for " + wt.length + " answers", SW.ui.list3(wt.map(x => x.name)), ` data-w="1"`));
    return out.length ? `<div class="sc-top">${out.join("")}</div>` : "";
  }

  /* ---------- the grid ---------- */
  function gridHtml(w, box, cols, today, kind) {
    const ttl = kind === "backups" ? box.title : SW.storeTitle(box.s);
    const head = `<div class="sc-row sc-head" role="row"><span class="sc-nm" role="columnheader"><span class="sr-only">Driver</span></span>${cols.map(d => `<span class="sc-dh${d === today ? " now" : ""}" role="columnheader" aria-label="${esc(SW.DAYS_LONG[SW.dow(d)] + ", " + md(d) + (d === today ? ", today" : ""))}"><span class="sc-dw" aria-hidden="true">${esc(wd(d))}</span><span class="sc-dn" aria-hidden="true">${SW.parseYmd(d).getDate()}</span></span>`).join("")}</div>`;
    const edit = mayEdit();
    const rows = box.rows.map(r => {
      const label = r.kind === "route" ? r.label : firstOf(r.id), bad = r.kind === "route" && r.cells.some(c => c.kind === "noDriver");
      const cells = r.cells.map((c, i) => {
        const d = cols[i], says = (r.kind === "route" ? r.label : nameOf(r.id)) + ", " + SW.DAYS_LONG[SW.dow(d)] + ", " + md(d) + ": " + cellSays(c);
        if (c.tone === "blank") return `<span class="sc-x" role="cell"><span class="sc-c blank" aria-label="${esc(says)}"></span></span>`;
        const data = r.kind === "route" ? `data-sc="rcell" data-g="${esc(box.g.id)}" data-k="${esc(r.key)}" data-d="${d}"` : `data-sc="cell" data-id="${esc(r.id)}" data-d="${d}"`;
        return `<span class="sc-x" role="cell"><button class="sc-c ${c.tone}${c.word.length > 7 ? " two" : ""}" type="button" ${data} aria-label="${esc(says)}"${edit ? "" : ' aria-describedby="scView"'}>${esc(c.word)}</button></span>`;
      }).join("");
      return `<div class="sc-row${r.kind === "route" ? " sc-rt" : ""}" role="row" data-search="${esc(label)}"><span class="sc-nm${bad ? " bad" : ""}" role="rowheader" title="${esc(r.kind === "route" ? r.label : nameOf(r.id))}">${esc(label)}</span>${cells}</div>`;
    }).join("");
    return `<div class="sc-grid n${cols.length}" role="table" aria-label="${esc(ttl + ", " + dShort(cols[0]) + " – " + dShort(cols[cols.length - 1]))}">${head}${rows}</div>`;
  }

  /* ---------- the time off and the closed days, under the boxes ---------- */
  function offEntries(w, ids, today) {
    const out = [];
    ids.forEach(id => SW.timeOffOf(w, id).forEach(a => { if (a.state === "approved" && (a.to || a.from) >= today) out.push(Object.assign({ driverId: id }, a)); }));
    return out.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : nameOf(a.driverId).localeCompare(nameOf(b.driverId))));
  }
  const whenWord = (w, a) => { const ms = +a.asked || +a.at; if (!ms) return ""; return (a.asked ? "asked " : "added ") + md(SW.dayAt(ms, tzOf(w))); };
  /* who drives their route on their time off (only when someone does): "Ben covers", "Ben covers Thu" */
  function coverWords(w, a) {
    const h = homeOf(w, a.driverId); if (!h) return "";
    const g = SW.groupById(w, h.gid); if (!g) return "";
    const by = {}, days = span(a.from, a.to || a.from).filter(d => SW.runsOn(w, g, d)); let open = 0;
    days.forEach(d => { const r = routeAt(w, g.id, d, h.key) || {}; const p = SW.planFor(w, g, d).all.find(s => s.key === h.key) || {};
      const who = r.driverId && r.driverId !== a.driverId ? r.driverId : (!r.driverId && p.driverId && p.driverId !== a.driverId ? p.driverId : "");
      if (who) (by[who] = by[who] || []).push(d); else if (!p.closed && !p.noRun) open++; });
    const ks = Object.keys(by); if (!ks.length) return "";
    return ks.map(k => firstOf(k) + " covers" + (open || ks.length > 1 ? " " + dayList(by[k]) : "")).join(", ");
  }
  function offCard(w, ids, today) {
    const list = offEntries(w, ids, today), edit = mayEdit();
    const rows = list.map(a => { const cov = coverWords(w, a);
      return `<div class="sc-lr"><div class="sc-lt"><p class="sc-l1">${esc(nameOf(a.driverId))}</p><p class="sc-l2">${esc([rangeWords(a.from, a.to), whenWord(w, a), cov].filter(Boolean).join(" · "))}</p></div>${edit ? `<button class="btn second sc-sb" type="button" data-sc="offrm" data-id="${esc(a.driverId)}" data-r="${esc(a.id)}" aria-label="${esc("Remove " + firstOf(a.driverId) + "’s time off, " + rangeWords(a.from, a.to))}">Remove</button>` : ""}</div>`; }).join("");
    return `<section class="card sc-card" aria-labelledby="scOffH"><div class="sc-ch"><h2 id="scOffH">Time off</h2>${edit ? `<button class="btn second sc-sb sc-add" type="button" data-sc="addoff">${I("plus")}<span>Add time off</span></button>` : ""}</div>${rows || `<p class="sc-none">No time off coming up.</p>`}</section>`;
  }
  function closedWords(w, x) {
    const all = [].concat(...SW.groupsOf(w).map(g => SW.groupInfo(w, g).stores.map(s => s.id)));
    if (x.sids.length > 1 && all.every(s => x.sids.indexOf(s) >= 0)) return "All " + x.sids.length + " stores";
    return x.sids.length <= 2 ? and(x.sids.map(storeTitle)) : x.sids.length + " stores";
  }
  function closedCard(w, sid, today) {
    const list = SW.closedDays(w, today).filter(x => !sid || x.sids.indexOf(sid) >= 0), edit = mayEdit();
    const rows = list.map(x => `<div class="sc-lr"><div class="sc-lt"><p class="sc-l1">${esc(dShort(x.day) + (x.note ? " · " + x.note : ""))}</p><p class="sc-l2">${esc(closedWords(w, x) + " · no texts, no routes")}</p></div>${edit ? `<button class="btn second sc-sb" type="button" data-sc="closedrm" data-d="${x.day}" data-s="${esc((sid ? [sid] : x.sids).join(","))}" aria-label="${esc("Remove the closed day " + dShort(x.day))}">Remove</button>` : ""}</div>`).join("");
    return `<section class="card sc-card" aria-labelledby="scClH"><div class="sc-ch"><h2 id="scClH">Closed days</h2>${edit ? `<button class="btn second sc-sb sc-add" type="button" data-sc="addclosed">${I("plus")}<span>Add closed day</span></button>` : ""}</div>${rows || `<p class="sc-none">No closed days coming up.</p>`}</section>`;
  }

  /* ---------- the page ---------- */
  const empty = (icon, h, p, act) => `<div class="empty sc-empty">${I(icon, "big")}<h2>${esc(h)}</h2><p>${esc(p)}</p>${act || ""}</div>`;
  const shell = (sub, body) => SW.frame({ active: "schedule", top: { title: "Schedule", sub }, body });
  function weekPick(w) {
    const q = query(), today = todayOf(w), d = q.get("day");
    return monOf(isDay(d) ? d : today);
  }
  function storePick(w) { const s = query().get("store") || ""; return s && SW.groupOfStore(w, s) ? s : ""; }
  function pageWeek() {
    const w = ws();
    if (w.dfail) return shell("Couldn’t load", empty("calendar", w.dfail === "denied" ? "This account can’t open Dispatch’s settings" : "Your stores couldn’t load", w.dfail === "denied" ? "Sign in with the account that owns the tracker." : "Check the internet connection, then try again. Nothing was changed.", `<button class="btn second h48" type="button" data-act="retry">Try again</button>`));
    if (!w.dready) return shell("Loading", `<div class="empty sc-empty" aria-busy="true"><div class="spinner" role="status" aria-label="Loading the schedule"></div></div>`);
    if (!groupsCount(w)) return shell((w.company || "Your company") + " · no stores yet", empty("store", "No stores in Dispatch yet", "Pick the tracker stores your drivers work at. Their weeks show here.", `<a class="btn primary h48" href="#/groups/new">${I("plus")}<span>Set up your stores</span></a>`));
    if (w.dayfail) return shell("Couldn’t load", empty("calendar", w.dayfail === "denied" ? "This account can’t open the schedule" : "The schedule couldn’t load", w.dayfail === "denied" ? "Sign in with the account that owns the tracker." : "Check the internet connection, then try again. Nothing was changed.", `<button class="btn second h48" type="button" data-act="retry">Try again</button>`));
    if (!w.dayready) return shell("Loading", `<div class="empty sc-empty" aria-busy="true"><div class="spinner" role="status" aria-label="Loading the schedule"></div></div>`);
    const today = todayOf(w), mon = weekPick(w), sid = storePick(w), wk = weekModel(w, mon, sid), cols = wk.cols;
    const weekWord = mon === monOf(today) ? "This week" : mon === SW.addDays(monOf(today), 7) ? "Next week" : mon < monOf(today) ? "Last week" : "Week";
    const range = weekText(cols[0] || mon, cols[cols.length - 1] || SW.addDays(mon, 5)), storeWord = sid ? storeTitle(sid) : "All stores";
    const sub = weekWord + " · " + range + " · " + storeWord;
    const subHtml = `<button class="sc-pick" type="button" data-sc="pick" aria-haspopup="dialog" aria-label="${esc(sub + ". Pick the week or a store")}"><span>${esc(sub)}</span>${I("down", "gc")}</button>`;
    const needs = needsOf(w, wk.groups, sid, cols);
    const boxes = orderOf(wk, mon + "|" + sid, w);
    const anyHot = boxes.some(b => b.hot);
    const boxHtml = boxes.map(b => SW.fold({ id: "sched:store:" + b.sid, title: SW.storeTitle(b.s), count: b.n, countLabel: SW.plural(b.n, "driver"), open: !!sid || openOf("sched:store:" + b.sid, b.hot, w), chips: b.chips, cls: "sc-fold",
      body: b.rows.length ? gridHtml(w, b, cols, today, "store") : `<p class="sc-none">No drivers at ${esc(SW.storeTitle(b.s))} yet.</p>` })).join("");
    const backHtml = wk.backs.map(bk => { const many = groupsCount(w) > 1, title = "Backups · " + (many ? (bk.info.place || bk.g.name) + " stores" : "all stores");
      return SW.fold({ id: "sched:backups:" + bk.g.id, title, count: bk.rows.length, countLabel: SW.plural(bk.rows.length, "backup"), open: !!sid || openOf("sched:backups:" + bk.g.id, anyHot, w), chips: backupChips(w, bk, cols), cls: "sc-fold",
        body: gridHtml(w, Object.assign({ title }, bk), cols, today, "backups") }); }).join("");
    const ids = [].concat(...wk.boxes.map(b => b.rows.filter(r => r.kind === "driver").map(r => r.id)), ...wk.backs.map(bk => bk.rows.map(r => r.id)));
    const body = topHtml(w, wk, needs) + `<div class="sc-boxes">${boxHtml}${backHtml}</div>` + offCard(w, ids, today) + closedCard(w, sid, today)
      + (mayEdit() ? "" : `<div class="sc-view" id="scView">${SW.viewOnly("schedule")}</div>`);
    return SW.frame({ active: "schedule", top: { title: "Schedule", sub, subHtml, dsub: sub }, body });
  }
  SW.scheduleView = r => ["schedule/week", pageWeek];
  const oldTitle = SW.pageTitle;
  SW.pageTitle = key => (key.indexOf("schedule") === 0 ? "Schedule" : oldTitle ? oldTitle(key) : "");
  /* (joined, Dec 20) Morning's Coming up › Find a driver: #/schedule?day=…&find=<gid>:<slotKey> opens Find a driver (picture 25) for the
     days that route has no driver that week from that day on, once the week is drawn; then the address drops the find part */
  let findDone = "";
  function openFind() {
    const r = SW.route(); if (r[0] !== "schedule" || r[1]) return;
    const q = query(), f = q.get("find") || ""; if (!f || f === findDone) return;
    const w = ws(); if (!w || !w.dready || !w.dayready || w.dayfail || !SW.textReady(w)) return;
    findDone = f;
    const i = f.indexOf(":"), gid = i > 0 ? f.slice(0, i) : "", key = i > 0 ? f.slice(i + 1) : "", g = SW.groupById(w, gid);
    const day = isDay(q.get("day") || "") ? q.get("day") : todayOf(w), days = g ? openDaysOf(w, g, key, span(day, SW.addDays(monOf(day), 6))) : [];
    q.delete("find"); SW.go("schedule" + (q.toString() ? "?" + q.toString() : ""), "replace");
    if (!mayEdit()) { SW.toast(SW.blockedWhy("schedule")); return; }
    if (!days.length) { SW.toast("That route has a driver now."); return; }
    setTimeout(() => findSheet(gid, key, days), 0);
  }
  addEventListener("hashchange", () => { findDone = ""; setTimeout(openFind, 0); });
  SW.watch(() => setTimeout(openFind, 0));
  /* an older address (a day, the time off tab, the review, a swap) opens the week of its day */
  addEventListener("hashchange", fixOld); setTimeout(fixOld, 0);
  function fixOld() {
    const r = SW.route(); if (r[0] !== "schedule" || !r[1]) return;
    const d = isDay(r[2]) ? r[2] : query().get("day");
    SW.go("schedule" + (isDay(d) ? "?day=" + d : ""), "replace");
  }

  /* ---------- windows: shared parts ---------- */
  const fact = (tone, icon, t1, t2, extra) => `<div class="sc-fact ${tone}">${I(icon)}<div class="sc-ft"><p class="sc-f1">${esc(t1)}</p>${t2 ? `<p class="sc-f2">${esc(t2)}</p>` : ""}${extra || ""}</div></div>`;
  const opt = o => `<button class="sc-opt${o.main ? " main" : ""}" type="button" data-sheet-act="${esc(o.act)}"${o.first ? " data-first" : ""}${o.disabled ? " disabled" : ""}>${I(o.icon)}<span class="sc-ot"><span class="sc-o1">${esc(o.t1)}</span>${o.t2 ? `<span class="sc-o2">${esc(o.t2)}</span>` : ""}</span>${I("right", "sc-ogo")}</button>`;
  const cancelOnly = (label) => `<button class="btn second h48 sc-wide" type="button" data-sheet="close">${esc(label || "Cancel")}</button>`;
  const pair = (main, label, o) => `<button class="btn second h48" type="button" data-sheet="close">${esc((o && o.cancel) || "Cancel")}</button>${main}`;
  /* the window still open (a late answer never writes into another window, or closes it) */
  function mine() {
    const el = document.getElementById("sheet");
    const S = sel => (el && el.isConnected ? (sel ? el.querySelector(sel) : el) : null);
    S.close = q => { if (el && el.isConnected) SW.sheet.close(q); };
    return S;
  }
  const open = (o) => { SW.sheet.open(Object.assign({ cls: "sc-sh" + (o.cls ? " " + o.cls : "") }, o, { cls: "sc-sh" + (o.cls ? " " + o.cls : "") })); return mine(); };
  /* the phone's own Messages and calls; on a computer the words show with Copy instead (the walk-throughs set SW.isPhone) */
  const onPhone = () => { if (typeof SW.isPhone === "function") return !!SW.isPhone(); try { return matchMedia("(pointer: coarse)").matches || /iPhone|iPad|iPod|Android/.test(navigator.userAgent); } catch (e) { return false; } };
  SW.smsHref = (phone, text) => "sms:" + (SW.e164(phone) || "") + "?&body=" + enc(text || "");
  /* (the checks put a stand-in here, so they never touch the computer's clipboard) */
  SW.copyText = SW.copyText || (t => navigator.clipboard.writeText(t));

  /* ---------- saving: one tap, one save; a retry sends the same save; a failure keeps what was picked and says why ---------- */
  let busy = "";
  const pend = {};
  const WHY = { stale: "It changed on another phone. Look again, then try once more.", "permission-denied": "This account can’t save the schedule.", unavailable: "No connection. Nothing was saved: try again.",
    "deadline-exceeded": "The connection is slow. Nothing was saved: try again.", "failed-precondition": "No connection. Nothing was saved: try again.", "signed-out": "You’re signed out. Sign in, then try again.", blocked: "" };
  const whyOf = err => (err && err.code === "blocked" && err.why) || WHY[(err && err.code) || ""] || "Couldn’t save. Nothing changed: try again.";
  const META = ["id", "v", "mark", "by", "updated"];
  const bare = d => { const o = {}; Object.keys(d || {}).forEach(k => { if (META.indexOf(k) < 0) o[k] = d[k]; }); return o; };
  const curDoc = (w, coll, id) => (coll === "dispatchDays" ? (w.days || {})[id] : coll === "dispatchPeople" ? (w.people || {})[id] : coll === "dispatchStores" ? (w.dstores || {})[id] : null);
  /* what a save changed, put back as it was (a day saved for the first time goes back to an empty plan: nothing is ever deleted) */
  const undoOf = (w, writes) => writes.map(x => { const cur = curDoc(w, x.coll, x.id), was = cur ? bare(cur) : x.coll === "dispatchDays" ? { gid: x.data.gid, day: x.data.day } : x.coll === "dispatchPeople" ? { away: [] } : bare(x.data);
    delete was.draft; return { coll: x.coll, id: x.id, v: (x.v | 0) + 1, data: was }; });
  function save(key, build) {
    if (busy) return Promise.reject(Object.assign(new Error("busy"), { code: "busy" }));
    if (!mayEdit()) return Promise.reject(Object.assign(new Error("view only"), { code: "blocked", why: SW.blockedWhy("schedule") }));
    let job = pend[key];
    if (!job) { const writes = build(); if (!writes || !writes.length) return Promise.reject(Object.assign(new Error("nothing"), { code: "blocked", why: "Nothing to change: it may have changed on another phone." })); job = pend[key] = { writes, mark: SW.newId("m"), undo: undoOf(ws(), writes) }; }
    busy = key; SW.set({});
    return SW.data.commit(job.writes, job.mark).then(r => { busy = ""; delete pend[key]; SW.set({}); return job; },
      err => { busy = ""; if (err && err.code === "stale") delete pend[key]; SW.fail("save " + key.split("|")[0], err); SW.set({}); throw err; });
  }
  SW.scheduleSaving = () => busy;
  function undo(job, what) {
    const w = ws(); if (!job || !job.undo.length) return;
    if (job.undo.some(x => ((curDoc(w, x.coll, x.id) || {}).v | 0) !== x.v)) { SW.toast("It changed on another phone since. Look at it again before changing it back."); return; }
    SW.data.commit(job.undo.map(x => ({ coll: x.coll, id: x.id, v: x.v, data: x.data })), SW.newId("m"))
      .then(() => { SW.toast("Undone"); SW.say("Undone"); }, err => SW.fail("undo " + what, err, err && err.code === "stale" ? "It changed on another phone since. Nothing was undone." : "Couldn’t undo. Check the connection and try again."));
  }
  /* an Undo toast as picture 28 draws it (strong words, the undo arrow); every other toast keeps the app's own look */
  const toast0 = SW.toast;
  SW.toast = (msg, action, o) => {
    toast0(msg, action);
    const t = document.getElementById("toast"); if (!t) return;
    const big = !!(o && o.undo && action); t.classList.toggle("sc-toast", big);
    if (big) { const b = t.querySelector(".ta"); if (b) b.innerHTML = I("undo") + `<span>${esc(action.label)}</span>`; }
  };
  const toastUndo = (msg, job, what, more) => { SW.toast(msg, { label: "Undo", run: () => undo(job, what) }, { undo: true }); SW.say(msg + (more ? ". " + more : "")); };
  /* a button waits for its save, then answers where it was tapped ("Saved"), or turns red to try again */
  const busyBtn = (btn, on) => { if (btn && SW.kit) SW.kit.busy(btn, on); };
  const failBtn = (btn, err) => { if (btn && SW.kit) { SW.kit.busy(btn, false); SW.kit.answer(btn, "Didn’t save: try again", { tone: "fail" }); } SW.say(whyOf(err)); };

  /* ---------- the plan of a day, changed by hand (a backup, a driver back on their own route, a cover with no text) ---------- */
  function planWrite(w, g, day, change) {
    const r = SW.rawPlan(w, g, day); change(r);
    const used = new Set(r.slots.map(s => s.driverId).filter(Boolean).concat(r.standby));
    r.off = SW.groupInfo(w, g).crew.map(c => c.id).filter(id => !used.has(id));
    return SW.dayDocWrite(w, g.id, day, { slots: r.slots, standby: r.standby, off: r.off });
  }
  const putOn = (id, key) => r => { r.slots.forEach(s => { if (s.driverId === id && s.sid + "#" + s.i !== key) s.driverId = ""; }); const s = r.slots.find(x => x.sid + "#" + x.i === key); if (s) s.driverId = id; r.standby = r.standby.filter(x => x !== id); };

  /* ---------- picture 21: a driver's day ---------- */
  function daySheet(id, day) {
    const w = ws(), d = driverOf(id); if (!d) { SW.toast("That driver isn’t in the tracker any more."); return; }
    const g = groupOfDriver(w, id); if (!g) { SW.toast(firstOf(id) + " isn’t in your drivers."); return; }
    const f = firstOf(id), h = homeOf(w, id), c = SW.schedCell(w, day, id), lock = lockOf(w, g, day), when = dShort(day), edit = mayEdit();
    const where = h ? storeTitle(h.sid) + " · " + truckWords(w, id) : "Backup · " + (groupsCount(w) > 1 ? "any " + (SW.groupInfo(w, g).place || g.name) + " store" : "any store");
    const own = f + "’s route", opts = [];
    let top;
    const timeOff = c.kind === "timeOff" ? SW.timeOffOn(w, id, day) : null;
    switch (c.kind) {
      case "works": top = fact("blue", "calendar", f + " works " + when, where);
        opts.push({ act: "off", icon: "calendar", t1: "Time off", t2: f + " is off that day and gets no texts. " + own + " needs a driver.", first: true });
        opts.push({ act: "backup", icon: "people", t1: "Backup", t2: f + " waits as the backup that day. Someone else drives " + own + "." }); break;
      case "covers": top = fact("green", "calendar", f + " covers " + (c.of ? firstOf(c.of) + "’s route" : "a route") + " " + when, c.slotKey ? storeTitle(c.slotKey.split("#")[0]) : where);
        opts.push({ act: "off", icon: "calendar", t1: "Time off", t2: f + " is off that day and gets no texts. " + (c.of ? firstOf(c.of) + "’s route" : "That route") + " needs a driver again.", first: true }); break;
      case "backup": top = fact("blue", "people", f + " is the backup " + when, "Waits in case a route needs a driver");
        opts.push({ act: "off", icon: "calendar", t1: "Time off", t2: f + " is off that day and gets no texts.", first: true });
        if (h) opts.push({ act: "home", icon: "truck", t1: "Drive " + own, t2: f + " drives " + own + " that day, not as the backup." }); break;
      case "free": top = fact("blue", "people", f + " is free " + when, "Not the backup that day, and no route");
        opts.push({ act: "backup", icon: "people", t1: "Backup", t2: f + " waits as the backup that day.", first: true });
        opts.push({ act: "off", icon: "calendar", t1: "Time off", t2: f + " is off that day and gets no texts." }); break;
      case "timeOff": top = fact("amber", "calendar", f + " has time off " + when, timeOff ? [rangeWords(timeOff.from, timeOff.to), whenWord(w, timeOff)].filter(Boolean).join(" · ") : "");
        if (timeOff) opts.push({ act: "rmoff", icon: "calendar", t1: "Remove this time off", t2: f + " works again on " + (timeOff.to && timeOff.to !== timeOff.from ? "those days" : "that day") + ". " + (timeOff.to && timeOff.to !== timeOff.from ? "It comes off for all of " + rangeWords(timeOff.from, timeOff.to) + "." : ""), first: true }); break;
      case "dayOff": case "notPlanned": top = fact("amber", "calendar", c.kind === "dayOff" ? SW.DAYS_LONG[SW.dow(day)] + " isn’t one of " + f + "’s work days" : f + " is off " + when, f + " gets no texts that day");
        if (h) opts.push({ act: "home", icon: "truck", t1: "Drive " + own + " that day", t2: "Just " + when + ". " + f + "’s work days change on " + f + "’s page in Drivers.", first: true });
        opts.push({ act: "backup", icon: "people", t1: "Backup", t2: f + " waits as the backup that day." }); break;
      case "covered": { const by = c.by || "", plan = (SW.planFor(w, g, day).all.find(s => h && s.key === h.key) || {}), offered = !!plan.cover;
        top = fact("amber", "calendar", (by ? firstOf(by) : "Someone else") + " drives " + own + " " + when, offered ? firstOf(by) + " took it by text." : f + " is off that day.");
        if (h && !offered && by) opts.push({ act: "giveback", icon: "truck", t1: "Give " + own + " back", t2: f + " drives it again. " + firstOf(by) + " goes back to being free that day.", first: true });
        break; }
      case "notWorking": top = fact("red", "warn", f + " texted NOT WORKING", "Today · the Morning page has " + own);
        opts.push({ act: "morning", icon: "sunrise", t1: "Open Morning", t2: "Find a driver for " + own + " there.", first: true }); break;
      case "closed": top = fact("grey", "store", storeTitle(h ? h.sid : "") + " is closed " + when, "No texts and no routes that day");
        if (h) opts.push({ act: "reopen", icon: "store", t1: "Open " + storeTitle(h.sid) + " that day", t2: "Its routes run and its drivers get their texts.", first: true }); break;
      case "wontRun": top = fact("grey", "x", own + " won’t run " + when, "");
        opts.push({ act: "route", icon: "truck", t1: "See " + own, t2: "Undo Won’t run, or text the contractor.", first: true }); break;
      default: top = fact("grey", "calendar", f + " · " + when, c.word);
    }
    let note = "";
    if (lock === "past") { note = `<p class="sc-shnote">${esc(when + " is over. Past days can’t be changed.")}</p>`; opts.length = 0; }
    else if (lock === "running") { note = `<p class="sc-shnote">${esc("This morning has started: make today’s changes on the Morning page.")}</p>`; opts.length = 0; opts.push({ act: "morning", icon: "sunrise", t1: "Open Morning", t2: "", first: true }); }
    else if (!edit) { note = `<p class="sc-shnote">${esc(SW.blockedWhy("schedule"))}</p>`; opts.length = 0; }
    const S = open({ title: f + " · " + when, body: top + note + opts.map(opt).join(""), actions: cancelOnly(),
      onAct: (act, el) => {
        if (act === "off") { SW.sheet.close(true); offSheet(id, { from: day, to: day }); return; }
        if (act === "rmoff" && timeOff) { removeTimeOff(id, timeOff.id, el, S); return; }
        if (act === "morning") { SW.sheet.close(true); SW.go("morning"); return; }
        if (act === "route" && h) { SW.sheet.close(true); routeSheet(h.gid, h.key, day); return; }
        if (act === "reopen" && h) { reopenDay(day, [h.sid], el, S); return; }
        if (act === "backup") { saveDay("backup|" + id + "|" + day, w2 => SW.backupWrites(w2, g.id, day, id, true), el, S, f + " is the backup " + when + (h ? ". " + own + " needs a driver." : "")); return; }
        if (act === "home" && h) { saveDay("home|" + id + "|" + day, w2 => [planWrite(w2, g, day, putOn(id, h.key))], el, S, f + " drives " + own + " " + when); return; }
        if (act === "giveback" && h) { saveDay("give|" + id + "|" + day, w2 => [planWrite(w2, g, day, r => { const by = c.by; putOn(id, h.key)(r); if (by) r.standby = r.standby.filter(x => x !== by); })], el, S, own + " is " + f + "’s again " + when); return; }
      } });
  }
  function saveDay(key, build, el, S, msg) {
    if (el.disabled) return;
    busyBtn(el, true);
    save(key, () => build(ws())).then(job => { S.close(); toastUndo(msg, job, key.split("|")[0]); }, err => { if (err && err.code === "busy") { busyBtn(el, false); return; } failBtn(el, err); const n = S(".sc-err"); if (n) n.remove(); const b = S(".shb"); if (b) b.insertAdjacentHTML("beforeend", `<p class="sc-err" role="alert">${esc(whyOf(err))}</p>`); });
  }

  /* ---------- picture 22: a route's day ---------- */
  function routeSheet(gid, key, day) {
    const w = ws(), g = SW.groupById(w, gid); if (!g) return;
    const reg = regularOf(w, gid, key), name = routeName(w, gid, key), when = dShort(day), c = routeCell(w, g, day, key), lock = lockOf(w, g, day), edit = mayEdit(), sid = key.split("#")[0];
    const r = routeAt(w, gid, day, key) || {}, f = reg ? firstOf(reg) : "", opts = [];
    let top = "";
    const run = runAt(w, g, key, day);
    switch (c.kind) {
      case "noDriver": { const why = noDriverWhy(w, g, key, day, reg, r), free = candidates(w, g, key, [day]).some(x => x.ok);
        top = fact("red", "warn", "No driver", why);
        opts.push({ act: "find", icon: "people", t1: "Find a driver", t2: free ? "Text a backup or a driver who’s free that day" : "Nobody else is free that day", main: free, first: free, disabled: !free });
        opts.push({ act: "wont", icon: "chat", t1: "Won’t run · text the contractor", t2: "Tell the contractor before the day", main: !free, first: !free }); break; }
      case "waiting": { const o = c.offer || {}, who = o.driverId || "";
        top = fact("amber", "clock", "Waiting for " + firstOf(who) + "’s answer", [o.sentAt ? "Texted " + SW.tm(+o.sentAt, g.tz) : "Sending the text", +o.expiresAt ? "the offer ends " + dShort(SW.dayAt(+o.expiresAt, g.tz)) + ", " + SW.clockAt(+o.expiresAt, g.tz) : ""].filter(Boolean).join(" · "));
        const ph = SW.e164((driverOf(who) || {}).phone);
        if (ph) top += `<a class="btn second h48 sc-call" href="tel:${esc(ph)}">${I("phone")}<span>Call ${esc(firstOf(who))}</span></a>`;
        opts.push({ act: "find", icon: "people", t1: "Find another driver", t2: "The first one to text TAKE gets it", first: !ph });
        opts.push({ act: "wont", icon: "chat", t1: "Won’t run · text the contractor", t2: "Tell the contractor before the day" }); break; }
      case "wontRun": { const e = c.entry || {}, told = e.told ? "Contractor told " + md(SW.dayAt(+e.told.at, g.tz)) + ", " + SW.clockAt(+e.told.at, g.tz) : "The contractor isn’t told yet";
        top = fact("grey", "x", "Won’t run", told);
        if (!e.told) opts.push({ act: "tell", icon: "chat", t1: "Text the contractor", t2: "From your phone", main: true, first: true });
        opts.push({ act: "unwont", icon: "undo", t1: "Undo Won’t run", t2: (reg ? name : "The route") + " needs a driver again" + (e.told ? ". You tell the contractor it will run." : ".") }); break; }
      case "covered": { const by = c.by, offered = !!(c.cover && c.cover.offerId);
        top = fact("green", "check", firstOf(by) + " drives " + name + " " + when, offered ? firstOf(by) + " took it by text." : "Put on it by you. No text went.");
        if (!offered && reg && (SW.schedCell(w, day, reg).kind !== "timeOff")) opts.push({ act: "giveback", icon: "truck", t1: "Give " + name + " back", t2: f + " drives it again. " + firstOf(by) + " goes back to being free.", first: true }); break; }
      case "closed": top = fact("grey", "store", storeTitle(sid) + " is closed " + when, "No texts and no routes that day");
        opts.push({ act: "reopen", icon: "store", t1: "Open " + storeTitle(sid) + " that day", t2: "Its routes run and its drivers get their texts.", first: true }); break;
      default: { top = fact("green", "check", (reg ? f + " drives " + name : name) + " " + when, ""); }
    }
    let note = "";
    if (lock === "past") { note = `<p class="sc-shnote">${esc(when + " is over. Past days can’t be changed.")}</p>`; opts.length = 0; }
    else if (lock === "running") { note = `<p class="sc-shnote">${esc("This morning has started: make today’s changes on the Morning page.")}</p>`; opts.length = 0; opts.push({ act: "morning", icon: "sunrise", t1: "Open Morning", t2: "", first: true }); }
    else if (!edit) { note = `<p class="sc-shnote">${esc(SW.blockedWhy("schedule"))}</p>`; opts.length = 0; }
    const S = open({ title: name + " · " + when, body: top + note + opts.map(opt).join(""), actions: cancelOnly(),
      onAct: (act, el) => {
        const days = run.length ? run : [day];
        if (act === "find") { SW.sheet.close(true); findSheet(gid, key, days); return; }
        if (act === "wont") { SW.sheet.close(true); wontSheet(gid, key, days); return; }
        if (act === "morning") { SW.sheet.close(true); SW.go("morning"); return; }
        if (act === "tell") { const e = c.entry || {}; SW.sheet.close(true); tellSheet(gid, e.b || key + "|" + day, "off"); return; }
        if (act === "unwont") { const e = c.entry || {}, list = e.b ? daysOfDecision(w, gid, e.b) : [day];
          saveDay("unwont|" + gid + "|" + key + "|" + list.join(","), w2 => SW.wontRunUndoWrites(w2, gid, key, list.filter(d => d >= todayOf(w2) && !lockOf(w2, g, d))), el, S, name + " needs a driver again " + dayList(list) + (e.told ? ". Tell the contractor it will run." : ""));
          return; }
        if (act === "reopen") { reopenDay(day, [sid], el, S); return; }
        if (act === "giveback" && reg) { saveDay("give|" + reg + "|" + day, w2 => [planWrite(w2, g, day, r2 => { const by = c.by; putOn(reg, key)(r2); r2.standby = r2.standby.filter(x => x !== by); })], el, S, name + " is " + f + "’s again " + when); return; }
      } });
  }
  /* the days of one Won't run decision (b) */
  const daysOfDecision = (w, gid, b) => Object.values(w.days || {}).filter(doc => doc && doc.gid === gid && SW.noRunList(doc).some(x => x.b === b && !x.back)).map(doc => doc.day).sort();
  /* the stretch of days with no driver that a day belongs to (the route's open run), from routeNeeds */
  function runAt(w, g, key, day) { const run = SW.routeNeeds(w, g).open.find(x => x.key === key && x.days.some(y => y.day === day)); return run ? run.days.map(x => x.day) : []; }
  function noDriverWhy(w, g, key, day, reg, r) {
    if (!reg) return "No regular driver for this route";
    const f = firstOf(reg), a = SW.timeOffOn(w, reg, day), role = roleOf(w, day, reg);
    if (r && r.outBy === reg) return f + " texted NOT WORKING";
    if (a) return f + " is on time off " + (a.to && a.to !== a.from ? (SW.parseYmd(a.to) - SW.parseYmd(a.from) < 6 * 864e5 ? wd(a.from) + " – " + wd(a.to) : rangeWords(a.from, a.to)) : wd(day));
    if (role && role.why === "backup") return f + " is the backup that day";
    if (!SW.worksDay(driverOf(reg), day, w)) return SW.DAYS_LONG[SW.dow(day)] + " isn’t one of " + f + "’s work days";
    return f + " isn’t on it that day";
  }
  function reopenDay(day, sids, el, S) {
    if (el && el.disabled) return;
    busyBtn(el, true);
    save("reopen|" + day + "|" + sids.join(","), () => SW.reopenDayWrites(ws(), day, sids)).then(job => { if (S) S.close(); toastUndo(and(sids.map(storeTitle)) + " is open " + dShort(day), job, "reopen"); },
      err => { if (err && err.code === "busy") { busyBtn(el, false); return; } if (el) failBtn(el, err); else SW.toast(whyOf(err)); });
  }

  /* ---------- picture 23: Add time off (who, then the days on a calendar) ---------- */
  let off = null;
  function offSheet(id, preset) {
    const w = ws(); preset = preset || {};
    const today = todayOf(w);
    let from = isDay(preset.from) && preset.from >= today ? preset.from : "", to = isDay(preset.to) && preset.to >= (from || today) ? preset.to : from;
    off = { id: id || "", from, to: from ? to || from : "", month: (from || today).slice(0, 7), rid: SW.newId("aw"), asked: +preset.asked || 0, why: T(preset.why), q: "" };
    if (!off.id) return whoSheet();
    drawOff(true);
  }
  /* the drivers to pick from (searchable: a company can have many) */
  function whoSheet() {
    const w = ws(), list = [].concat(...SW.groupsOf(w).map(g => SW.groupInfo(w, g).crew)).filter((d, i, a) => a.findIndex(x => x.id === d.id) === i).sort((a, b) => T(a.name).localeCompare(T(b.name)));
    const row = d => { const h = homeOf(w, d.id); return `<button class="sc-who" type="button" data-sheet-act="who:${esc(d.id)}" data-search="${esc(T(d.name))}"><span class="av t${SW.tone(d.id)}" aria-hidden="true">${esc(SW.initials(d.name) || "?")}</span><span class="sc-wt"><span class="sc-w1">${esc(T(d.name))}</span><span class="sc-w2">${esc(h ? storeTitle(h.sid) : "Backup")}</span></span>${I("right", "sc-ogo")}</button>`; };
    /* (the search words are nothing to lose: closing never asks "Discard changes?") */
    open({ title: "Add time off", dirty: () => false, body: `<label class="k-search sc-wsearch" for="scWho"><span class="sr-only">Search drivers</span>${I("search")}<input class="k-sin" id="scWho" type="search" placeholder="Search drivers" autocomplete="off" autocapitalize="off" spellcheck="false" data-first></label><div class="sc-whos" role="list">${list.map(row).join("") || `<p class="sc-none">No drivers yet.</p>`}</div><p class="sc-none" id="scWhoNone" hidden></p>`,
      actions: cancelOnly(), onAct: act => { if (act.indexOf("who:") === 0) { off.id = act.slice(4); SW.sheet.close(true); drawOff(true); } } });
  }
  document.addEventListener("input", e => {
    if (e.target && e.target.id === "scWho") { const v = SW.kit.norm(e.target.value); let n = 0; document.querySelectorAll("#sheet .sc-who").forEach(b => { const hit = !v || SW.kit.norm(b.dataset.search).indexOf(v) >= 0; b.hidden = !hit; if (hit) n++; }); const none = document.getElementById("scWhoNone"); if (none) { none.hidden = !!n || !v; none.textContent = n ? "" : "No drivers match “" + e.target.value.trim() + "”"; } }
  });
  /* what the days off do, before saving: the days their route needs a driver, the backup days they won't be there */
  function offEffect(w, id, from, to) {
    const out = { route: [], closed: [], backup: [], none: true };
    if (!from) return out;
    span(from, to || from).forEach(d => { const c = SW.schedCell(w, d, id);
      if (c.kind === "works" || c.kind === "covers") out.route.push(d); else if (c.kind === "closed") out.closed.push(d); else if (c.kind === "backup") out.backup.push(d); });
    out.none = !out.route.length && !out.backup.length; return out;
  }
  function effectWords(w, id, e) {
    const f = firstOf(id), list = [], h = homeOf(w, id);
    const words = ds => dayWords(ds, weekDaysAround(ds));
    if (e.route.length) list.push((h ? f + "’s route" : f + "’s routes") + " needs a driver " + words(e.route) + (e.closed.length ? " (" + words(e.closed) + " closed)" : ""));
    if (e.backup.length) list.push(f + " won’t be the backup " + words(e.backup));
    return list.length ? [list.join(". "), f + " gets no texts " + (e.route.length + e.backup.length + e.closed.length > 1 ? "those days." : "that day.")] : [f + " doesn’t work " + (span(off.from, off.to).length > 1 ? "those days" : "that day"), "No route needs a driver."];
  }
  function clashOf(w, id, from, to, rid) { return SW.timeOffOf(w, id).find(a => a.state !== "declined" && a.id !== rid && a.from <= to && (a.to || a.from) >= from) || null; }
  function calHtml(o) {
    const [y, m] = o.month.split("-").map(Number), first = new Date(y, m - 1, 1), n = new Date(y, m, 0).getDate(), lead = first.getDay();
    const cells = [], ymd = (yy, mm, dd) => SW.ymd(new Date(yy, mm - 1, dd));
    /* (this month: from the week before today's, as the pictures draw it; the days before can't be picked anyway) */
    const cut = o.min.slice(0, 7) === o.month ? SW.addDays(o.min, -((SW.dow(o.min) + 1) % 7) - 7) : "";
    const skip = cut > ymd(y, m, 1) ? Math.round((SW.parseYmd(cut) - SW.parseYmd(ymd(y, m, 1))) / 864e5) : 0;
    if (!skip) for (let i = lead; i > 0; i--) { const d = ymd(y, m, 1 - i); cells.push(`<span class="sc-cd other" aria-hidden="true">${SW.parseYmd(d).getDate()}</span>`); }
    for (let k = 1 + skip; k <= n; k++) {
      const d = ymd(y, m, k), past = d < o.min, a = o.from === d, b = o.to === d, inR = o.from && o.to && d >= o.from && d <= o.to, closed = o.closed && o.closed(d);
      const cls = ["sc-cd"]; if (past) cls.push("past"); if (d === o.today) cls.push("now"); if (inR) cls.push("in"); if (a) cls.push("a"); if (b) cls.push("b"); if (closed) cls.push("cl");
      const lab = SW.DAYS_LONG[SW.dow(d)] + ", " + first.toLocaleDateString("en-US", { month: "long" }) + " " + k + (d === o.today ? ", today" : "") + (closed ? ", closed" : "") + (past ? ", past" : "");
      cells.push(`<button class="${cls.join(" ")}" type="button" data-cal="${d}"${past ? " disabled" : ""} aria-pressed="${!!inR}" aria-label="${esc(lab)}"><span class="sc-cn">${k}</span>${closed ? `<span class="sc-cc" aria-hidden="true">Closed</span>` : ""}</button>`);
    }
    const tail = (7 - (cells.length % 7)) % 7; for (let k = 1; k <= tail; k++) cells.push(`<span class="sc-cd other" aria-hidden="true">${k}</span>`);
    const label = first.toLocaleDateString("en-US", { month: "long", year: "numeric" }), minMonth = o.min.slice(0, 7);
    return `<div class="sc-calh"><button class="sc-cnav" type="button" data-cal="prev" aria-label="Previous month"${o.month <= minMonth ? " disabled" : ""}>${I("back")}</button><h3 id="scCalT">${esc(label)}</h3><button class="sc-cnav" type="button" data-cal="next" aria-label="Next month">${I("right")}</button></div>
<div class="sc-cgrid" role="group" aria-labelledby="scCalT">${["S", "M", "T", "W", "T", "F", "S"].map((x, i) => `<span class="sc-cw" aria-hidden="true" title="${SW.DAYS_LONG[(i + 6) % 7]}">${x}</span>`).join("")}${cells.join("")}</div>`;
  }
  const offDays = o => (o.from ? span(o.from, o.to || o.from).length : 0);
  function offBody(w) {
    const o = off, id = o.id, d = driverOf(id), h = homeOf(w, id), today = todayOf(w);
    const who = `<div class="card sc-person"><span class="av t${SW.tone(id)}" aria-hidden="true">${esc(SW.initials((d || {}).name) || "?")}</span><div><p class="sc-p1">${esc(nameOf(id))}</p><p class="sc-p2">${esc(h ? storeTitle(h.sid) + " · " + truckWords(w, id) : "Backup")}</p></div></div>`;
    const cal = calHtml({ month: o.month, from: o.from, to: o.to, min: today, today, closed: dd => !!h && SW.closedOn(w, dd, h.sid) });
    const sum = o.from ? rangeWords(o.from, o.to) + " · " + SW.plural(offDays(o), "day") : "Tap the first day off, then the last";
    const clash = o.from ? clashOf(w, id, o.from, o.to || o.from, o.rid) : null;
    let eff = "";
    if (clash) eff = fact("red", "warn", firstOf(id) + " already has time off " + rangeWords(clash.from, clash.to), "Pick other days, or remove that time off first.");
    else if (o.from) { const e = offEffect(w, id, o.from, o.to), [a, b] = effectWords(w, id, e); eff = fact(e.route.length ? "amber" : "blue", "calendar", a, b); }
    return `${who}<div class="card sc-cal">${cal}<p class="sc-csum" aria-live="polite">${esc(sum)}</p></div><div id="scEff" aria-live="polite">${eff}</div>`;
  }
  const offOk = w => !!off && !!off.from && !clashOf(w, off.id, off.from, off.to || off.from, off.rid);
  const offActs = (w, m) => pair(`<button class="btn primary h48" type="button" data-sheet-act="save"${offOk(w) ? "" : " disabled"}>Save time off</button>`) + (m ? `<p class="sherr" role="alert">${esc(m)}</p>` : "");
  function drawOff(fresh) {
    const w = ws();
    if (fresh) {
      const S = open({ title: "Add time off", body: offBody(w), actions: offActs(w, ""), onAct: (act, el) => { if (act === "save") saveOff(el, S); } });
      offUi = () => { const b = S(".shb"), a = S(".sha"); if (b) { const y = (S(".sh") || {}).scrollTop; b.innerHTML = offBody(ws()); const sh = S(".sh"); if (sh && y) sh.scrollTop = y; } if (a) a.innerHTML = offActs(ws(), ""); };
    }
  }
  let offUi = () => {};
  document.addEventListener("click", e => {
    const t = e.target.closest && e.target.closest("#sheet [data-cal]"); if (!t || t.disabled) return;
    const v = t.dataset.cal, o = calState(); if (!o) return;
    if (v === "prev" || v === "next") { const [y, m] = o.month.split("-").map(Number), d = new Date(y, m - 1 + (v === "next" ? 1 : -1), 1); o.month = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); calRedraw(); const f = document.querySelector("#sheet [data-cal='" + v + "']:not([disabled])") || document.querySelector("#sheet .sc-cnav:not([disabled])"); if (f) f.focus(); return; }
    if (!isDay(v)) return;
    if (o.single) { o.day = v; o.picking = false; calRedraw(); SW.say(dShort(v) + " picked"); return; }
    if (!o.from || (o.to && o.to !== o.from) || v < o.from) { o.from = v; o.to = v; } else o.to = v;
    calRedraw(); SW.say(rangeWords(o.from, o.to) + ", " + SW.plural(offDays(o), "day"));
    const f = document.querySelector("#sheet [data-cal='" + v + "']"); if (f) f.focus({ preventScroll: true });
  });
  /* the calendar answers whichever window is open: Add time off (a range), or a closed day (one day) */
  const calState = () => (document.querySelector("#sheet .sc-closedsh") ? closedForm : document.querySelector("#sheet .sc-cal") ? off : null);
  const calRedraw = () => (document.querySelector("#sheet .sc-closedsh") ? closedUi() : offUi());
  function saveOff(el, S) {
    const w = ws(), o = off; if (!o || !offOk(w) || el.disabled) return;
    const p = SW.timeOffProblems(w, { driverId: o.id, from: o.from, to: o.to }); if (Object.keys(p).length) { const a = S(".sha"); if (a) a.innerHTML = offActs(w, p.from || p.to); return; }
    const e = offEffect(w, o.id, o.from, o.to), id = o.id, from = o.from, to = o.to || o.from;
    busyBtn(el, true);
    save("off|" + o.rid + "|" + from + "|" + to, () => [SW.timeOffAddWrite(ws(), id, { id: o.rid, from, to, why: o.why, asked: o.asked || undefined })]).then(job => {
      if (off === o) off = null;
      const g = groupOfDriver(ws(), id), h = homeOf(ws(), id);
      const need = h && g ? openDaysOf(ws(), g, h.key, e.route) : [];
      if (need.length) { decideSheet(h.gid, h.key, need, { saved: { id, from, to }, job }); return; }
      S.close(); toastUndo("Time off saved: " + firstOf(id) + ", " + rangeWords(from, to), job, "time off");
    }, err => { if (err && err.code === "busy") { busyBtn(el, false); return; } failBtn(el, err); const a = S(".sha"); if (a) a.insertAdjacentHTML("beforeend", `<p class="sherr" role="alert">${esc(whyOf(err))}</p>`); });
  }
  /* the days of a route still open and not started (another phone may have filled one meanwhile) */
  function openDaysOf(w, g, key, days) { return days.filter(d => { if (!SW.runsOn(w, g, d) || lockOf(w, g, d)) return false; const r = routeAt(w, g.id, d, key); return !!r && !r.driverId && !r.closed && !r.noRun; }); }

  /* ---------- picture 24: what to do about the days (after time off is saved, or from a route that needs a driver) ---------- */
  function decideSheet(gid, key, days, o) {
    o = o || {};
    const w = ws(), name = routeName(w, gid, key), g = SW.groupById(w, gid);
    const free = candidates(w, g, key, days).some(x => x.ok || x.some);
    /* (picture 24 as drawn: who and the days; a mistake comes off with Remove in the Time off list, which has its own Undo) */
    const saved = o.saved ? `<div class="sc-fact green">${I("check")}<div class="sc-ft"><p class="sc-f1">Time off saved</p><p class="sc-f2">${esc(firstOf(o.saved.id) + " · " + rangeWords(o.saved.from, o.saved.to))}</p></div></div>` : "";
    const head = `<h3 class="sc-h3">${esc(cap(dayList(days)) + (days.length > 1 ? " have no driver" : " has no driver"))}</h3>`;
    const opts = [{ act: "find", icon: "people", t1: "Find a driver", t2: free ? "Text a backup or a driver who’s free" : "Nobody else is free " + (days.length > 1 ? "those days" : "that day"), main: free, first: free, disabled: !free },
      { act: "wont", icon: "chat", t1: "Won’t run · text the contractor", t2: "Tell the contractor before the " + (days.length > 1 ? "days" : "day"), main: !free, first: !free },
      { act: "later", icon: "clock", t1: "Decide later", t2: "It stays in Coming up on Morning until you decide." }];
    open({ title: name + " needs a driver", body: saved + head + opts.map(opt).join(""), actions: cancelOnly(),
      onAct: act => {
        if (act === "find") { SW.sheet.close(true); findSheet(gid, key, days); return; }
        if (act === "wont") { SW.sheet.close(true); wontSheet(gid, key, days); return; }
        if (act === "later") { SW.sheet.close(); SW.toast(name + " stays in Coming up until you decide"); return; }
      } });
  }
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

  /* ---------- picture 25: Find a driver (one person for all the days, or day by day) ---------- */
  /* (the owner, Dec 20: a cover must already be approved by the contractor, so only your drivers are offered, backups first) */
  function candidates(w, g, key, days) {
    if (!g) return [];
    const reg = regularOf(w, g.id, key), offers = SW.offersList(w).filter(o => o.state === "new" || o.state === "sent");
    return SW.groupInfo(w, g).crew.filter(c => c.id !== reg).map((c, ci) => {
      const per = days.map(d => {
        const role = roleOf(w, d, c.id), cell = SW.schedCell(w, d, c.id);
        if (role && role.works) return { d, free: false, why: role.routeOf === c.id ? "own" : "covers", of: role.routeOf || "" };
        if (role && role.why === "timeOff") return { d, free: false, why: "timeOff" };
        if (offers.some(o => o.driverId === c.id && o.day === d)) return { d, free: false, why: "asked" };
        if (cell.kind === "notWorking") return { d, free: false, why: "notWorking" };
        return { d, free: true, backup: !!(role && role.why === "backup"), dayOff: !SW.worksDay(c, d, w) };
      });
      const free = per.filter(x => x.free).map(x => x.d), sb = per.filter(x => x.free && x.backup).length;
      const h = homeOf(w, c.id), near = !!h && h.sid === key.split("#")[0];
      return { id: c.id, per, free, ok: free.length === days.length, some: free.length > 0, backup: sb > 0, allBackup: sb === days.length, near, ci };
    }).sort((a, b) => (b.ok ? 1 : 0) - (a.ok ? 1 : 0) || (b.backup ? 1 : 0) - (a.backup ? 1 : 0) || (b.near ? 1 : 0) - (a.near ? 1 : 0) || b.free.length - a.free.length || a.ci - b.ci);
  }
  function candLine(x, days) {
    if (x.ok) return (x.allBackup ? "Backup · " : x.per.every(p => p.dayOff) ? "Day off · " : "") + "free " + dayList(days);
    const busy = x.per.filter(p => !p.free);
    if (busy.every(p => p.why === "own")) return "Drives their own route " + (days.length > 1 ? "those days" : "that day");
    const why = p => (p.why === "covers" ? "covers " + (p.of ? firstOf(p.of) : "a route") : p.why === "timeOff" ? "time off" : p.why === "asked" ? "asked about another route" : p.why === "notWorking" ? "texted NOT WORKING" : "drives their own route");
    const groups = {}; busy.forEach(p => { const k = why(p); (groups[k] = groups[k] || []).push(p.d); });
    return (x.backup ? "Backup · " : "") + "not free " + Object.keys(groups).map(k => dayList(groups[k]) + ": " + k).join(" · ");
  }
  let find = null;
  function findSheet(gid, key, days0) {
    const w = ws(), g = SW.groupById(w, gid); if (!g) return;
    const days = openDaysOf(w, g, key, days0);
    if (!days.length) { SW.toast("That route has a driver now. It may have changed on another phone."); return; }
    if (!find || find.gid !== gid || find.key !== key || find.days.join() !== days.join()) find = { gid, key, days, mode: "all", who: "", per: {}, mark: SW.newId("m"), bundle: SW.newId("b") };
    const people = candidates(w, g, key, days);
    if (!find.who) { const first = people.find(x => x.ok); find.who = first ? first.id : ""; }
    days.forEach(d => { if (!find.per[d]) { const x = people.find(p => p.per.some(q => q.d === d && q.free)); if (x) find.per[d] = x.id; } });
    const S = open({ title: "Find a driver", body: findBody(), actions: findActs(""), onAct: (act, el) => {
      if (act === "mode:all" || act === "mode:day") { find.mode = act.slice(5); redraw(); return; }
      if (act.indexOf("who:") === 0) { find.who = act.slice(4); redraw(); return; }
      if (act.indexOf("per:") === 0) { const [, d, id] = act.split(":"); find.per[d] = id; redraw(); return; }
      if (act === "send") { sendFind(el, S, false); return; }
      if (act === "direct") { sendFind(el, S, true); return; }
    } });
    function redraw() { const b = S(".shb"), a = S(".sha"); if (b) { const y = (S(".sh") || {}).scrollTop; b.innerHTML = findBody(); const sh = S(".sh"); if (sh) sh.scrollTop = y; } if (a) a.innerHTML = findActs(""); }
  }
  /* who gets what: [{ day, id }] */
  function picksOf(f, people) {
    if (f.mode === "all") { const x = people.find(p => p.id === f.who && p.ok); return x ? f.days.map(day => ({ day, id: x.id })) : []; }
    return f.days.filter(d => f.per[d] && people.some(p => p.id === f.per[d] && p.per.some(q => q.d === d && q.free))).map(day => ({ day, id: f.per[day] }));
  }
  const byPerson = picks => { const m = {}; picks.forEach(p => (m[p.id] = m[p.id] || []).push(p.day)); return m; };
  /* the offer's words, exactly as the driver gets them (the owner's own words for days-ahead offers, More › Texts) */
  function offerText(w, g, key, id, days) {
    const sid = key.split("#")[0], start = startOf(w, sid), s = storeById(sid);
    return SW.textWords(w, "offerLater", id, { "{Route}": straight(routeName(w, g.id, key)), "{Store}": s ? T(s.city) || storeSms(sid) : "the store", "{Days}": smsDays(days),
      "{Start Time}": start ? SW.clock(start) : "on time", "{Take What}": days.length > 1 ? "all " + days.length + " days" : "it" });
  }
  /* why no text can go to someone now ("" when it can): texting off, not signed up, opted out, no number, their 10 used, or a dispatcher */
  const sendBlock = (w, id, day) => ((ws().mode === "member") ? "Texting drivers from Dispatch is the owner’s for now." : SW.textBlock(w, id, day));
  function findBody() {
    const w = ws(), f = find, g = SW.groupById(w, f.gid), people = candidates(w, g, f.key, f.days), sid = f.key.split("#")[0], start = startOf(w, sid), name = routeName(w, f.gid, f.key);
    const top = fact("blue", "people", name + " · " + dayWords(f.days, f.days.length <= 7 ? weekDaysAround(f.days) : null), storeTitle(sid) + " · " + (start ? "starts " + SW.clock(start) : "no start time set"));
    const radio = (on, act, t1, t2, dis) => `<button class="sc-rad${on ? " on" : ""}${dis ? " dis" : ""}" type="button" role="radio" aria-checked="${on}" data-sheet-act="${esc(act)}"${dis ? ' aria-disabled="true" disabled' : ""}><span class="sc-rb" aria-hidden="true"></span><span class="sc-rt"><span class="sc-r1">${esc(t1)}</span><span class="sc-r2">${esc(t2)}</span></span></button>`;
    const many = f.days.length > 1, picks = picksOf(f, people);
    let list = "";
    /* (picture 25) who can drive it, then the backups who can't (greyed, with why), then one more who can't; the rest are counted */
    const okL = people.filter(x => x.ok), notB = people.filter(x => !x.ok && x.backup), notO = people.filter(x => !x.ok && !x.backup);
    const shown = okL.concat(notB, notO.slice(0, Math.max(1, 3 - okL.length - notB.length))), hidden = people.length - shown.length;
    if (f.mode === "all") {
      list = `<div class="card sc-group" role="radiogroup" aria-labelledby="scAllH"><h3 class="sc-gh" id="scAllH">${esc(many ? "One driver for all " + f.days.length + " days" : "Who drives it")}</h3>${shown.map(x => radio(f.who === x.id && x.ok, "who:" + x.id, nameOf(x.id), candLine(x, f.days), !x.ok)).join("") || `<p class="sc-none">Nobody else is free ${many ? "those days" : "that day"}.</p>`}${hidden > 0 ? `<p class="sc-more">${esc(SW.plural(hidden, "more driver") + " aren’t free " + (many ? "those days" : "that day"))}</p>` : ""}</div>`;
      if (many) list += `<div class="card sc-group">${radio(false, "mode:day", "Day by day instead", "Pick a different driver for each day")}</div>`;
    } else {
      list = `<div class="card sc-group">${radio(false, "mode:all", "One driver for all " + f.days.length + " days", "The same driver every day")}</div>` + f.days.map(d => {
        const free = people.filter(x => x.per.some(q => q.d === d && q.free));
        return `<div class="card sc-group" role="radiogroup" aria-label="${esc("Who drives " + dShort(d))}"><h3 class="sc-gh">${esc(dShort(d))}</h3>${free.map(x => radio(f.per[d] === x.id, "per:" + d + ":" + x.id, nameOf(x.id), x.per.find(q => q.d === d).backup ? "Backup" : "Free")).join("") || `<p class="sc-none">Nobody else is free that day.</p>`}</div>`;
      }).join("");
    }
    const by = byPerson(picks), ids = Object.keys(by);
    const blocked = ids.map(id => sendBlock(w, id, by[id][0])).find(Boolean) || "";
    const prev = ids.map(id => `<div class="sc-prev"><p class="sc-pv1">${esc(firstOf(id) + (blocked ? " would get" : " gets"))}</p><p class="sc-pv2">${esc(offerText(w, g, f.key, id, by[id]))}</p></div>`).join("");
    const note = blocked ? fact("amber", "alert", "No text can go now", blocked + " Put " + and(ids.map(firstOf)) + " on it here, then tell them yourself.") : "";
    return top + list + note + prev;
  }
  function weekDaysAround(days) { const m = monOf(days[0]); return [0, 1, 2, 3, 4, 5, 6].map(i => SW.addDays(m, i)); }
  function findActs(m) {
    const w = ws(), f = find, g = SW.groupById(w, f.gid), people = candidates(w, g, f.key, f.days), picks = picksOf(f, people), by = byPerson(picks), ids = Object.keys(by);
    const blocked = ids.map(id => sendBlock(w, id, by[id][0])).find(Boolean) || "";
    const names = and(ids.map(firstOf)), left = f.days.filter(d => !picks.some(p => p.day === d));
    const main = !ids.length ? `<button class="btn primary h48" type="button" disabled>Pick a driver</button>`
      : blocked ? `<button class="btn primary h48" type="button" data-sheet-act="direct">${esc("Put " + names + " on it")}</button>`
      : `<button class="btn primary h48" type="button" data-sheet-act="send">${esc("Text " + names)}</button>`;
    /* (picture 25: Cancel and the one button that names who gets the text; when no text can go, it puts them on it instead) */
    return pair(main) + (left.length && ids.length ? `<p class="sc-left">${esc(cap(dayList(left)) + (left.length > 1 ? " still need" : " still needs") + " a driver.")}</p>` : "") + (m ? `<p class="sherr" role="alert">${esc(m)}</p>` : "");
  }
  function sendFind(el, S, direct) {
    const w = ws(), f = find; if (!f || el.disabled) return;
    const g = SW.groupById(w, f.gid), days = openDaysOf(w, g, f.key, f.days), people = candidates(w, g, f.key, days), picks = picksOf(Object.assign({}, f, { days }), people);
    if (!picks.length) { const a = S(".sha"); if (a) a.innerHTML = findActs("This changed on another phone. Close this and look again."); return; }
    const by = byPerson(picks), ids = Object.keys(by), names = and(ids.map(firstOf)), name = routeName(w, f.gid, f.key), reg = regularOf(w, f.gid, f.key), sid = f.key.split("#")[0], start = startOf(w, sid);
    const fail = err => { if (err && err.code === "busy") { busyBtn(el, false); return; } failBtn(el, err); const a = S(".sha"); if (a) { const p = a.querySelector(".sherr"); if (p) p.remove(); a.insertAdjacentHTML("beforeend", `<p class="sherr" role="alert">${esc(whyOf(err))}</p>`); } };
    busyBtn(el, true);
    if (direct) {
      save("cover|" + f.mark + "|" + picks.map(p => p.day + "=" + p.id).join(","), () => picks.map(p => planWrite(ws(), g, p.day, putOn(p.id, f.key)))).then(job => {
        if (find === f) find = null;
        S.close(); toastUndo(ids.map(id => firstOf(id) + " covers " + name + " " + dayList(by[id])).join(". ") + ". Nothing was texted: tell " + names + " yourself.", job, "cover");
      }, fail);
      return;
    }
    if (!mayEdit()) { fail(Object.assign(new Error("view"), { code: "blocked", why: SW.blockedWhy("schedule") })); return; }
    const list = [];
    ids.forEach(id => { const ds = by[id], text = offerText(w, g, f.key, id, ds), exp = SW.msAt(ds[0], SW.mins(start) == null ? 23 * 60 + 59 : SW.mins(start), g.tz);
      ds.forEach(day => list.push({ driverId: id, forDriverId: reg, gid: f.gid, slotKey: f.key, storeId: sid, day, start, where: "Schedule", expiresAt: exp, text, bundle: ds.length > 1 ? f.bundle + id : "", days: ds })); });
    SW.sendOffers(w, list, f.mark).then(() => {
      if (find === f) find = null;
      busyBtn(el, false); if (SW.kit) SW.kit.answer(el, "Texted " + names + ", waiting");
      setTimeout(() => S.close(), 700);
      SW.say("Texted " + names + ". " + name + " shows Waiting until " + (ids.length > 1 ? "they answer" : firstOf(ids[0]) + " answers") + " TAKE or NO.");
    }, fail);
  }

  /* ---------- picture 26: Won't run (pick the days, then text the contractor) ---------- */
  let wont = null;
  function wontSheet(gid, key, days0) {
    const w = ws(), g = SW.groupById(w, gid); if (!g) return;
    const today = todayOf(w), mon = monOf(days0[0] || today), rows = [], sid = key.split("#")[0];
    const shown = [...new Set(weekDaysAround([mon]).filter(d => SW.runsOn(w, g, d)).concat(days0))].sort();
    shown.forEach(d => {
      const c = routeCell(w, g, d, key), lock = lockOf(w, g, d), r = routeAt(w, gid, d, key) || {};
      if (d < today || lock === "past") rows.push({ d, ok: false, why: "Past · can’t pick" });
      else if (c.kind === "closed") rows.push({ d, ok: false, why: "Closed · no routes that day" });
      else if (c.kind === "wontRun") rows.push({ d, ok: false, why: "Won’t run already" });
      else if (c.kind === "noDriver" || c.kind === "waiting") rows.push(lock === "running" ? { d, ok: false, why: "Today · on the Morning page" } : { d, ok: true, why: c.kind === "waiting" ? "Waiting for an answer" : "No driver" });
      else rows.push({ d, ok: false, why: (r.driverId ? firstOf(r.driverId) : "Someone") + " drives it" });
    });
    wont = { gid, key, on: days0.filter(d => rows.some(x => x.d === d && x.ok)), saved: null, mark: SW.newId("m") };
    wont.rows = rows;
    const S = open({ title: "Won’t run", body: wontBody(), actions: wontActs(""), onAct: (act, el) => { if (act === "copy") wontGo(el, S, "copy"); } });
    wontUi = () => { const b = S(".shb"), a = S(".sha"); if (b) { const y = (S(".sh") || {}).scrollTop; b.innerHTML = wontBody(); const sh = S(".sh"); if (sh) sh.scrollTop = y; } if (a) a.innerHTML = wontActs(""); };
    wontSave = (el, how) => wontGo(el, S, how);
  }
  let wontUi = () => {}, wontSave = () => {};
  const wontText = (w, gid, key, days) => straight(routeName(w, gid, key)) + " at " + storeSms(key.split("#")[0]) + " won't run " + smsDays(days) + ".";
  function wontBody() {
    const w = ws(), f = wont, name = routeName(w, f.gid, f.key), sid = f.key.split("#")[0];
    const top = fact("red", "warn", "Pick the days " + name + " won’t run", "Then you text the contractor.");
    const rows = f.rows.map(x => `<label class="sc-ck${x.ok ? "" : " dis"}${f.on.indexOf(x.d) >= 0 ? " on" : ""}"><input class="ckin" type="checkbox" data-sw="${x.d}"${f.on.indexOf(x.d) >= 0 ? " checked" : ""}${x.ok ? "" : " disabled"}><span class="sc-cb" aria-hidden="true">${I("check")}</span><span class="sc-ckt"><span class="sc-k1">${esc(dShort(x.d))}</span><span class="sc-k2">${esc(x.why)}</span></span></label>`).join("");
    const c = SW.storeContact(w, sid), to = c ? (c.name || SW.phoneText(c.phone) || c.email) + " · the contractor" : "";
    return top + `<div class="card sc-group" role="group" aria-labelledby="scWrH"><h3 class="sc-gh" id="scWrH">${esc(name + " · " + storeTitle(sid))}</h3>${rows}</div>`
      + `<div class="sc-prev"><p class="sc-pv1">${esc(to ? "To " + to + ", from your phone" : "The contractor gets, from your phone")}</p><p class="sc-pv2">${esc(f.on.length ? wontText(w, f.gid, f.key, f.on) : "Pick the days first.")}</p></div>`;
  }
  function wontActs(m) {
    const w = ws(), f = wont, sid = f.key.split("#")[0], c = SW.storeContact(w, sid), text = f.on.length ? wontText(w, f.gid, f.key, f.on) : "";
    const main = !f.on.length ? `<button class="btn primary h48" type="button" disabled>Text the contractor</button>`
      : onPhone() ? `<a class="btn primary h48" href="${esc(SW.smsHref(c && c.phone, text))}" data-scw="go">Text the contractor</a>`
      : `<button class="btn primary h48" type="button" data-sheet-act="copy">Copy the text</button>`;
    return pair(main) + (m ? `<p class="sherr" role="alert">${esc(m)}</p>` : "");
  }
  /* Text the contractor: the days are saved as Won't run, then Messages opens (or the words are copied on a computer), then "Did you send
     it?" (the app can't see a text go from the owner's own phone) */
  function wontGo(el, S, how) {
    const w = ws(), f = wont; if (!f || !f.on.length) return;
    const g = SW.groupById(w, f.gid), days = f.on.slice().sort(), text = wontText(w, f.gid, f.key, days), reg = regularOf(w, f.gid, f.key);
    const first = routeAt(w, f.gid, days[0], f.key) || {}, plan = SW.planFor(w, g, days[0]).all.find(s => s.key === f.key) || {};
    const why = plan.awayWas ? "away" : plan.dayoffWas ? "dayoff" : "nobody";
    const after = b => { if (wont === f) wont = null; S.close(true); sentSheet({ gid: f.gid, b, kind: "off", key: f.key, sid: f.key.split("#")[0], days, text }); };
    if (how === "copy") Promise.resolve().then(() => SW.copyText(text)).then(() => SW.toast("Copied. Paste it in a text to the contractor."), err => SW.fail("copy the text", err, "Couldn’t copy. Select the words and copy them."));
    if (f.saved) { after(f.saved); return; }
    save("wont|" + f.mark + "|" + days.join(","), () => SW.wontRunWrites(ws(), f.gid, f.key, days.filter(d => openDaysOf(ws(), g, f.key, [d]).length || (routeAt(ws(), f.gid, d, f.key) || {}).state === "waiting"), why, first.regularId || reg)).then(job => {
      const e = ((job.writes[0] || {}).data || {}).noRun || [], mine = e.find(x => SW.noRunKey(x) === f.key && !x.told && !x.back);
      f.saved = mine ? mine.b : ""; after(f.saved);
    }, err => { if (err && err.code === "busy") return; SW.toast("Won’t run wasn’t saved: " + whyOf(err)); const a = S(".sha"); if (a) a.innerHTML = wontActs(whyOf(err)); });
  }
  document.addEventListener("click", e => {
    const a = e.target.closest && e.target.closest("#sheet [data-scw='go']"); if (!a || !wont) return;
    wontSave(a, "text");   /* (the link itself opens Messages) */
  });
  document.addEventListener("change", e => {
    const t = e.target; if (!t || !t.dataset || !t.dataset.sw || !wont) return;
    const d = t.dataset.sw; wont.on = wont.on.filter(x => x !== d).concat(t.checked ? [d] : []).sort(); wont.saved = null; wontUi();
  });

  /* ---------- Tell the contractor (picture 06), then Did you send it? (picture 07) ---------- */
  function tellText(w, t) { const name = straight(SW.routeName(w, t.was && t.was[0] || regularOf(w, t.gid || (t.g && t.g.id), t.key), t.sid));
    return t.kind === "back" ? name + " at " + storeSms(t.sid) + " will run after all on " + smsDays(t.days) + "." : name + " at " + storeSms(t.sid) + " won't run " + smsDays(t.days) + "."; }
  function tellSheet(gid, b, kind) {
    const w = ws(), g = SW.groupById(w, gid); if (!g) return;
    const t = SW.tellItems(w, g).find(x => x.b === b && x.kind === kind); if (!t) { SW.toast("Nothing to tell: it was done already, maybe on another phone."); return; }
    t.gid = gid;
    const name = SW.routeName(w, t.was[0] || regularOf(w, gid, t.key), t.sid), text = tellText(w, t), c = SW.storeContact(w, t.sid), list = SW.storeContacts(w, t.sid);
    const top = kind === "back" ? fact("amber", "warn", name + " will run after all", dayWords(t.days, weekDaysAround(t.days)) + " · " + storeTitle(t.sid)) : fact("red", "warn", name + " won’t run " + dayWords(t.days, weekDaysAround(t.days)), storeTitle(t.sid) + " · nobody can drive it");
    const to = `<p class="sc-lab">To</p><div class="sc-to">${I("people")}<span>${esc(c ? [c.name || SW.phoneText(c.phone) || c.email, "the contractor"].join(" · ") : "Pick who in Messages")}</span>${list.length > 1 && mayEdit() ? `<button class="sc-change" type="button" data-sheet-act="who">Change</button>` : ""}</div>`;
    const body = top + to + `<div class="sc-prev"><p class="sc-pv1">The text</p><p class="sc-pv2">${esc(text)}</p></div>` + `<div class="sc-howcard">${I("exitbox")}<div><p class="sc-f1">${esc(onPhone() ? "This opens Messages on your phone." : "Copy it, then send it from your phone.")}</p><p class="sc-f2">${esc(onPhone() ? "You send it from there. Then come back here." : "Then come back here and say you did.")}</p></div></div>`;
    const first = c ? SW.first(c.name) || "the contractor" : "";
    const main = onPhone() ? `<a class="btn primary h48" href="${esc(SW.smsHref(c && c.phone, text))}" data-sct="go">${I("exitbox")}<span>${esc("Open Messages" + (first ? " · " + first : ""))}</span></a>` : `<button class="btn primary h48" type="button" data-sheet-act="copy">${I("copy")}<span>Copy the text</span></button>`;
    const item = { gid, b, kind, key: t.key, sid: t.sid, days: t.days, text };
    open({ title: "Tell the contractor", body, actions: pair(main), onAct: act => {
      if (act === "copy") { Promise.resolve().then(() => SW.copyText(text)).then(() => { SW.toast("Copied. Paste it in a text to the contractor."); SW.sheet.close(true); sentSheet(item); }, err => SW.fail("copy the text", err, "Couldn’t copy. Select the words and copy them.")); return; }
      if (act === "who") { SW.sheet.close(true); contactSheet(t.sid, () => tellSheet(gid, b, kind)); }
    } });
    tellGo = () => { SW.sheet.close(true); setTimeout(() => sentSheet(item), 60); };
  }
  let tellGo = () => {};
  document.addEventListener("click", e => { const a = e.target.closest && e.target.closest("#sheet [data-sct='go']"); if (a) tellGo(); });
  /* the store's contacts in the tracker: pick the one who gets these (kept on the store, More › Stores shows it too) */
  function contactSheet(sid, back) {
    const w = ws(), list = SW.storeContacts(w, sid), cur = SW.storeContact(w, sid);
    open({ title: "Who gets it", body: `<div class="card radios" role="radiogroup" aria-label="The contractor’s contact">${list.map(c => `<button class="rrow" type="button" role="radio" aria-checked="${!!cur && cur.id === c.id}" data-sheet-act="c:${esc(c.id)}"><span>${esc(c.name || SW.phoneText(c.phone) || c.email)}<span class="rsub">${esc([c.role, SW.phoneText(c.phone)].filter(Boolean).join(" · "))}</span></span>${cur && cur.id === c.id ? I("check") : ""}</button>`).join("")}</div>`,
      actions: cancelOnly(), onAct: (act, el) => {
        if (act.indexOf("c:") !== 0) return; const c = list.find(x => x.id === act.slice(2)); if (!c) return;
        busyBtn(el, true);
        save("contact|" + sid + "|" + c.id, () => [SW.storeContactWrite(ws(), sid, c)]).then(() => { SW.sheet.close(true); back(); }, err => { busyBtn(el, false); SW.toast(whyOf(err)); });
      } });
  }
  function sentSheet(item) {
    const w = ws(), g = SW.groupById(w, item.gid); if (!g) return;
    const c = SW.storeContact(w, item.sid), name = SW.routeName(w, regularOf(w, item.gid, item.key), item.sid);
    const body = `<div class="sc-prev"><p class="sc-pv1">${esc(c ? "To " + (c.name || SW.phoneText(c.phone)) + " · the contractor" : "To the contractor")}</p><p class="sc-pv2">${esc(item.text)}</p></div>`
      + `<div class="sc-howcard plain"><p class="sc-f2"><b>${esc(name + (item.kind === "back" ? " stays amber" : " stays red") + " until you answer.")}</b> ${esc("Not yet keeps it at the top of the Schedule.")}</p></div>`;
    const S = open({ title: "Did you send it?", body, actions: `<button class="btn second h48" type="button" data-sheet-act="notyet">Not yet</button><button class="btn primary h48" type="button" data-sheet-act="yes" data-first>Yes, I told them</button>`,
      onAct: (act, el) => {
        if (act === "notyet") { SW.sheet.close(); SW.toast(name + " stays at the top until you tell the contractor"); return; }
        if (act !== "yes" || el.disabled) return;
        if (!item.b) { SW.sheet.close(); return; }
        busyBtn(el, true);
        save("told|" + item.gid + "|" + item.b + "|" + item.kind, () => SW.wontRunToldWrites(ws(), item.gid, item.b, onPhone() ? "text" : "copy", item.kind === "back")).then(job => {
          S.close(); toastUndo(item.kind === "back" ? "Saved: the contractor knows " + name + " will run" : "Saved: the contractor knows " + name + " won’t run", job, "told");
        }, err => { if (err && err.code === "busy") { busyBtn(el, false); return; } failBtn(el, err); });
      } });
  }

  /* ---------- picture 27: Add a closed day (the date, then the stores) ---------- */
  let closedForm = null;
  function closedSheet() {
    const w = ws(), today = todayOf(w), all = [].concat(...SW.groupsOf(w).map(g => SW.groupInfo(w, g).stores)).sort((a, b) => String(T(a.s.num)).localeCompare(String(T(b.s.num)), undefined, { numeric: true }));
    closedForm = { single: true, day: "", month: today.slice(0, 7), sids: all.map(x => x.id), all: all.map(x => x.id), picking: true, mark: SW.newId("m") };
    const S = open({ title: "Add a closed day", cls: "sc-closedsh", body: closedBody(), actions: closedActs(""), onAct: (act, el) => {
      if (act === "date") { closedForm.picking = !closedForm.picking; closedUi(); return; }
      if (act === "save") saveClosed(el, S);
    } });
    closedUi = () => { const b = S(".shb"), a = S(".sha"); if (b) { const y = (S(".sh") || {}).scrollTop; b.innerHTML = closedBody(); const sh = S(".sh"); if (sh) sh.scrollTop = y; } if (a) a.innerHTML = closedActs(""); };
  }
  let closedUi = () => {};
  function closedBody() {
    const w = ws(), f = closedForm, today = todayOf(w);
    const box = `<p class="sc-lab" id="scDateL">Date</p><button class="sc-datebox" type="button" data-sheet-act="date" aria-labelledby="scDateL" aria-expanded="${f.picking}">${I("calendar")}<span class="${f.day ? "" : "ph"}">${esc(f.day ? dShort(f.day) : "Pick a day")}</span></button>`;
    const cal = f.picking ? `<div class="card sc-cal">${calHtml({ month: f.month, from: f.day, to: f.day, min: today, today, closed: d => f.sids.length > 0 && f.sids.every(s => SW.closedOn(w, d, s)) })}</div>` : "";
    const allOn = f.sids.length === f.all.length;
    const row = (sid, label, on) => `<label class="sc-ck${on ? " on" : ""}"><input class="ckin" type="checkbox" data-scl="${esc(sid)}"${on ? " checked" : ""}><span class="sc-cb" aria-hidden="true">${I("check")}</span><span class="sc-ckt"><span class="sc-k1">${esc(label)}</span></span></label>`;
    const stores = `<div class="card sc-group" role="group" aria-labelledby="scStH"><h3 class="sc-gh" id="scStH">Stores</h3>${f.all.length > 1 ? row("*", "All stores", allOn) : ""}${f.all.map(sid => row(sid, storeTitle(sid), f.sids.indexOf(sid) >= 0)).join("")}</div>`;
    const p = SW.closedDayProblems(w, f.day, f.sids), already = f.day && f.sids.length && f.sids.every(s => SW.closedOn(w, f.day, s));
    const eff = !f.day || !f.sids.length ? "" : already ? fact("grey", "store", "Already closed that day", "Pick another day.") : p.day || p.stores ? fact("red", "warn", p.day || p.stores, "")
      : fact("amber", "calendar", "No texts and no routes that day", (allOn && f.all.length > 1 ? "At all " + f.all.length + " stores" : "At " + (f.sids.length <= 2 ? and(f.sids.map(storeTitle)) : f.sids.length + " stores")) + ", " + dShort(f.day) + ".");
    return box + cal + stores + eff;
  }
  const closedOk = w => { const f = closedForm; if (!f || !f.day || !f.sids.length) return false; const p = SW.closedDayProblems(w, f.day, f.sids); return !p.day && !p.stores && !f.sids.every(s => SW.closedOn(w, f.day, s)); };
  const closedActs = m => pair(`<button class="btn primary h48" type="button" data-sheet-act="save"${closedOk(ws()) ? "" : " disabled"}>Save closed day</button>`) + (m ? `<p class="sherr" role="alert">${esc(m)}</p>` : "");
  document.addEventListener("change", e => {
    const t = e.target; if (!t || !t.dataset || t.dataset.scl == null || !closedForm) return;
    const f = closedForm, s = t.dataset.scl;
    if (s === "*") f.sids = t.checked ? f.all.slice() : [];
    else f.sids = f.sids.filter(x => x !== s).concat(t.checked ? [s] : []);
    closedUi();
  });
  function saveClosed(el, S) {
    const w = ws(), f = closedForm; if (!closedOk(w) || el.disabled) return;
    const day = f.day, sids = f.sids.slice();
    busyBtn(el, true);
    save("closed|" + f.mark + "|" + day + "|" + sids.join(","), () => SW.closedDayWrites(ws(), day, sids)).then(job => {
      if (closedForm === f) closedForm = null; S.close();
      toastUndo("Closed day saved: " + dShort(day) + (sids.length === f.all.length && f.all.length > 1 ? ", all stores" : ", " + (sids.length <= 2 ? and(sids.map(storeTitle)) : sids.length + " stores")), job, "closed day");
    }, err => { if (err && err.code === "busy") { busyBtn(el, false); return; } failBtn(el, err); const a = S(".sha"); if (a) a.insertAdjacentHTML("beforeend", `<p class="sherr" role="alert">${esc(whyOf(err))}</p>`); });
  }

  /* ---------- picture 28: time off removed (with Undo); a route the contractor was told won't run comes back to tell them ---------- */
  function removeTimeOff(id, rid, el, S) {
    const w = ws(), a = SW.timeOffOf(w, id).find(x => x.id === rid); if (!a) { SW.toast("That time off isn’t here any more. It may have changed on another phone."); return; }
    if (el && el.disabled) return;
    const h = homeOf(w, id), g = groupOfDriver(w, id), today = todayOf(w);
    busyBtn(el, true);
    save("rmoff|" + id + "|" + rid, () => {
      const w2 = ws(), writes = [SW.timeOffRemoveWrite(w2, id, rid)];
      if (h && g) {
        /* the days their route won't run because of it run again (one the contractor was told about stays, to tell them it will run) */
        const days = span(a.from > today ? a.from : today, a.to || a.from).filter(d => SW.runsOn(w2, g, d) && !lockOf(w2, g, d) && SW.noRunList(SW.dayDoc(w2, g.id, d)).some(x => SW.noRunKey(x) === h.key && !x.back));
        if (days.length) SW.wontRunUndoWrites(w2, g.id, h.key, days).forEach(x => writes.push(x));
      }
      return writes;
    }).then(job => {
      if (S) S.close();
      const told = SW.tellItems(ws(), g || {}).some(t => t.kind === "back" && h && t.key === h.key);
      toastUndo(firstOf(id) + "’s time off removed", job, "remove time off", told ? "Text the contractor it will run." : "");
    }, err => { if (err && err.code === "busy") { busyBtn(el, false); return; } if (el) failBtn(el, err); SW.toast(whyOf(err)); });
  }

  /* ---------- the week and the store (This week · Dec 21 – 26 · All stores ⌄) ---------- */
  function pickSheet() {
    const w = ws(), today = todayOf(w), mon0 = monOf(today), cur = weekPick(w), sid = storePick(w);
    const weeks = [0, 1, 2, 3].map(i => SW.addDays(mon0, 7 * i));
    const wkLabel = m => (m === mon0 ? "This week" : m === SW.addDays(mon0, 7) ? "Next week" : "Week") + " · " + weekText(m, SW.addDays(m, 5));
    const stores = [].concat(...SW.groupsOf(w).map(g => SW.groupInfo(w, g).stores)).sort((a, b) => String(T(a.s.num)).localeCompare(String(T(b.s.num)), undefined, { numeric: true }));
    const rr = (on, act, t) => `<button class="rrow" type="button" role="radio" aria-checked="${on}" data-sheet-act="${esc(act)}">${esc(t)}${on ? I("check") : ""}</button>`;
    open({ title: "Show", body: `<h3 class="sc-gh sc-pickh" id="scWkH">Week</h3><div class="card radios" role="radiogroup" aria-labelledby="scWkH">${weeks.map(m => rr(m === cur, "w:" + m, wkLabel(m))).join("")}</div>
<h3 class="sc-gh sc-pickh" id="scStH2">Stores</h3><div class="card radios" role="radiogroup" aria-labelledby="scStH2">${rr(!sid, "s:", "All stores")}${stores.map(x => rr(sid === x.id, "s:" + x.id, SW.storeTitle(x.s))).join("")}</div>`,
      actions: cancelOnly("Close"), onAct: act => {
        const q = query(); let day = q.get("day") || "", s = q.get("store") || "";
        if (act.indexOf("w:") === 0) day = act.slice(2); else if (act.indexOf("s:") === 0) s = act.slice(2); else return;
        SW.sheet.close(true);
        SW.go("schedule" + (day || s ? "?" + [day ? "day=" + day : "", s ? "store=" + enc(s) : ""].filter(Boolean).join("&") : ""), "replace");
        SW.say("Showing " + (act.indexOf("w:") === 0 ? wkLabel(day) : s ? storeTitle(s) : "all stores"));
      } });
  }

  /* ---------- taps on the page ---------- */
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("[data-sc]"); if (!b) return;
    const app = document.getElementById("app"); if (!app || !app.contains(b)) return;
    const w = ws(); if (!w.dready || !w.dayready) return;
    const act = b.dataset.sc;
    if (act === "pick") { pickSheet(); return; }
    if (act === "cell") { daySheet(b.dataset.id, b.dataset.d); return; }
    if (act === "rcell") { routeSheet(b.dataset.g, b.dataset.k, b.dataset.d); return; }
    if (act === "addoff") { if (mayEdit()) offSheet("", {}); return; }
    if (act === "addclosed") { if (mayEdit()) closedSheet(); return; }
    if (act === "offrm") { removeTimeOff(b.dataset.id, b.dataset.r, b, null); return; }
    if (act === "closedrm") { reopenDay(b.dataset.d, String(b.dataset.s || "").split(",").filter(Boolean), b, null); return; }
    if (act === "tell") { tellSheet(b.dataset.g, b.dataset.b, b.dataset.k === "back" ? "back" : "off"); return; }
    if (act === "bar") {
      if (b.dataset.g && b.dataset.k) { const days = String(b.dataset.v || "").split(",").filter(isDay); if (b.dataset.w) routeSheet(b.dataset.g, b.dataset.k, days[0]); else routeDecideSheet(b.dataset.g, b.dataset.k, days); return; }
      listSheet(!!b.dataset.w); return;
    }
  });
  /* several routes need something: one window with each, and its own buttons */
  function listSheet(waiting) {
    const w = ws(), wk = weekModel(w, weekPick(w), storePick(w)), n = needsOf(w, wk.groups, storePick(w), wk.cols), list = waiting ? n.wait : n.need;
    open({ title: waiting ? "Waiting for answers" : "Routes that need a driver", body: list.map((x, i) => opt({ act: "r:" + i, icon: waiting ? "clock" : "warn", t1: x.name, t2: dayList(x.days) + " · " + storeTitle(x.sid) + (waiting ? " · waiting for " + and(x.who.map(firstOf)) : ""), first: !i })).join(""),
      actions: cancelOnly(), onAct: act => { const x = list[+act.slice(2)]; if (!x) return; SW.sheet.close(true); if (waiting) routeSheet(x.g.id, x.key, x.days[0]); else routeDecideSheet(x.g.id, x.key, x.days); } });
  }
  function routeDecideSheet(gid, key, days) { const w = ws(), g = SW.groupById(w, gid); if (!g) return; const open1 = openDaysOf(w, g, key, days); if (!open1.length) { SW.toast("That route has a driver now. It may have changed on another phone."); return; } decideSheet(gid, key, open1, {}); }
  /* the reminder to tell the contractor, from the older Morning board too */
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("[data-sb='tell']"); if (!b) return;
    const app = document.getElementById("app"); if (!app || !app.contains(b)) return;
    const g = SW.currentGroup(); if (!g) return;
    tellSheet(g.id, b.dataset.v, b.dataset.k === "back" ? "back" : "off");
  });

  /* ---------- for the other pages ---------- */
  SW.sched = { daySheet, routeSheet, cellOf: SW.schedCell, homeOf: id => homeOf(ws(), id), groupOf: id => groupOfDriver(ws(), id), dayWords, dayList, rangeWords, dShort, md, storeTitle, weekText, monOf, mayEdit, offEntries: (w, ids) => offEntries(w, ids, todayOf(w)), coverWords, whenWord, removeTimeOff };
  SW.findDriver = (gid, key, days) => findSheet(gid, key, (days || []).filter(isDay));
  SW.wontRunSheet = (gid, key, days) => wontSheet(gid, key, (days || []).filter(isDay));
  SW.routeDecide = (gid, key, days) => routeDecideSheet(gid, key, (days || []).filter(isDay));
  SW.tellContractor = (gid, b, kind) => tellSheet(gid, b, kind === "back" ? "back" : "off");
  SW.addClosedDay = () => { if (mayEdit()) closedSheet(); };
  /* (the Inbox) time off for one driver, from their conversation, with the days it read from their text when it could */
  SW.timeOffCan = id => { const w = ws(); return mayEdit() && !!w.dayready && !w.dayfail && !!groupOfDriver(w, id); };
  SW.timeOffFor = (id, preset) => { if (!SW.timeOffCan(id)) return false; offSheet(id, preset || {}); return true; };
  /* (joined, Dec 20) after time off is saved from a driver's text (the Inbox, picture 42): picture 24 for the days it leaves their route
     with no driver. Nothing opens when it leaves none (false) */
  SW.timeOffNext = (id, awayId) => {
    const w = ws(), a = SW.timeOffOf(w, id).find(x => x && x.id === awayId), g = groupOfDriver(w, id), h = homeOf(w, id);
    if (!a || !g || !h || !mayEdit()) return false;
    const need = openDaysOf(w, g, h.key, span(a.from, a.to || a.from));
    if (!need.length) return false;
    decideSheet(h.gid, h.key, need, { saved: { id, from: a.from, to: a.to || a.from } });
    return true;
  };
  /* the dates a driver's text names ("Dec 23–26", "12/23 - 12/26", "the 24th"), or null; the Inbox can fill Add time off with them */
  SW.offDatesIn = (text, today) => {
    const s = String(text || ""), t = today || todayOf(ws()), y0 = +t.slice(0, 4), mon = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
    const mk = (m, d) => { let y = y0; let iso = y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0"); if (!isDay(iso)) return ""; if (iso < t) { iso = (y + 1) + iso.slice(4); } return isDay(iso) ? iso : ""; };
    let m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\s*(?:-|–|to|through|thru)\s*(?:(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+)?(\d{1,2})/i.exec(s);
    if (m) { const a = mk(mon[m[1].toLowerCase()], +m[2]), b = mk(mon[(m[3] || m[1]).toLowerCase()], +m[4]); return a && b && b >= a ? { from: a, to: b } : a ? { from: a, to: a } : null; }
    m = /\b(\d{1,2})\/(\d{1,2})\s*(?:-|–|to|through|thru)\s*(?:(\d{1,2})\/)?(\d{1,2})\b/.exec(s);
    if (m) { const a = mk(+m[1], +m[2]), b = mk(m[3] ? +m[3] : +m[1], +m[4]); return a && b && b >= a ? { from: a, to: b } : a ? { from: a, to: a } : null; }
    m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/i.exec(s);
    if (m) { const a = mk(mon[m[1].toLowerCase()], +m[2]); return a ? { from: a, to: a } : null; }
    m = /\b(\d{1,2})\/(\d{1,2})\b/.exec(s);
    if (m) { const a = mk(+m[1], +m[2]); return a ? { from: a, to: a } : null; }
    return null;
  };

  /* ---------- the older Morning board's lines (until the v2 Morning replaces them): the contractor to tell, today's and tomorrow's routes
     with no driver ---------- */
  SW.scheduleBoard = (w, g, day) => {
    if (!w || !g || !w.dayready || w.dayfail || day !== SW.todayIn(g.tz)) return "";
    const tell = SW.tellItems(w, g), next = SW.addDays(day, 1), open = SW.routeNeeds(w, g, { from: day, to: next }).open, out = [];
    tell.forEach(t => out.push(`<button class="notice red go-r tellr" type="button" data-sb="tell" data-v="${esc(t.b)}" data-k="${t.kind}">${I("alert")}<div class="nt"><div class="n1">Tell the contractor</div><div class="n2">${esc(SW.routeName(w, t.was[0] || "", t.sid) + (t.kind === "back" ? " runs after all · " : " won’t run · ") + dayList(t.days))}</div></div>${I("right", "go")}</button>`));
    open.forEach(r => { const days = r.days.map(x => x.day), when = days.indexOf(day) >= 0 ? (days.indexOf(next) >= 0 ? "Today and tomorrow" : "Today") : "Tomorrow";
      out.push(`<a class="notice amber go-r needr" href="#/schedule?day=${days[0]}">${I("warn")}<div class="nt"><div class="n1">${esc(when + ": " + SW.routeName(w, r.days[0].was || "", r.sid) + " needs a driver")}</div><div class="n2">Find a driver or say it won’t run</div></div>${I("right", "go")}</a>`); });
    const nr = SW.planFor(w, g, day).noRun;
    if (nr.length) out.push(`<p class="helper norunl">${esc(and(nr.map(s => SW.routeName(w, (s.noRun && s.noRun.was) || SW.regulars(w, g)[s.key] || "", s.sid))) + " won’t run today. Nobody is paid for " + (nr.length === 1 ? "it" : "them") + ".")}</p>`);
    return out.length ? `<div class="stack msched">${out.join("")}</div>` : "";
  };
})(window.SW);
