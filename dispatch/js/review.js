/* SolidWave Dispatch, batch 7: Review the day and the tracker handoff (phone screens 34, 35 and 36; the tracker's own pages 37, 38,
   57 and 58 are in the tracker; 52 is the computer layout: later).
   At the end of a group's day the person who approves checks each trip's report, then approves the day for the tracker. Dispatch
   checks; the tracker records: approving writes Dispatch's own handoff (users/{uid}/dispatchHandoffs/{gid}_{day}), and the tracker,
   signed in as the owner, puts it in with its own code and answers in dispatchSynced. Dispatch never writes the tracker's records,
   never pays anyone and never texts anyone from here.
   Where each number comes from:
     - who drove which truck: the day's state (SW.dayState: call-outs, backups, releases). A sent offer isn't a trip.
     - stops and fuel: the driver's route report by text (SW.routeReport, screen 13), or typed here (marked typed). The driver's texts
       are never changed: a correction is kept with the report (old value, new value, who, when, why).
     - miles: the truck's dashboard readings (the owner, Dec 19): a trip's miles are the truck's next reading (normally the next
       morning's at-store check-in) minus that day's. A reading comes from the check-in's mileage picture (read: { odo } on the
       check-in reply, filled in by the texting helper from batch 9), from the tracker's own check-ins, or typed here. The miles a
       driver texts are only a check against the readings. So a day is normally reviewed the next morning.
     - a picture's numbers: read: { stops, fuel } on the reply that carries it (also batch 9). "Matches the screenshot" only shows when
       those exist and agree.
   Saved here: dispatchReports/{gid}_{day}_{slot} (one checked report a trip) and dispatchHandoffs/{gid}_{day} (the approved day: no
   pay or billing amounts). Read only: dispatchSynced/{gid}_{day} (the tracker's answer), the tracker's run, week and check-in records.
   Addresses: #/more/review (?day=YYYY-MM-DD; ?g= from the tracker's link), #/more/review/trip/<slot key>, #/more/review/approve,
   #/more/review/standby, #/more/review/pictures. */
"use strict";
(function (SW) {
  const esc = SW.esc, I = SW.icon;
  const ws = () => SW.state.ws || {};
  const T = s => String(s == null ? "" : s).trim();
  const ui = () => SW.ui;
  const query = () => new URLSearchParams(location.hash.split("?")[1] || "");
  const me = () => (SW.state.user || {}).uid || "";

  /* ---------- what this batch reads and keeps (before the app starts) ---------- */
  ["run", "week", "checkin"].forEach(t => { if (SW.RECORD_TYPES.indexOf(t) < 0) SW.RECORD_TYPES.push(t); });
  SW.EXTRA_COLLS.push(["dispatchReports", "reports", true], ["dispatchHandoffs", "handoffs", true], ["dispatchSynced", "synced", true]);
  SW.addIcons({ image: "M3 4h18v16H3z M3 17l6-6 5 5 3-3 4 4 M16 8a1.2 1.2 0 1 0 .01 0", gauge: "M4 18a9 9 0 1 1 16 0 M12 13l4-4 M8 18h8" });

  /* the driver's texted miles agree with the readings when they're within 5 miles or 5% of them, whichever is more (change it here) */
  SW.REVIEW_MILES_CHECK = SW.REVIEW_MILES_CHECK || { miles: 5, share: 0.05 };
  const milesAgree = (a, b) => Math.abs(a - b) <= Math.max(SW.REVIEW_MILES_CHECK.miles, SW.REVIEW_MILES_CHECK.share * Math.max(a, b));
  /* the tracker's pages for a day (the tracker reads ?ops= and ?day= once its records are in) */
  const trackerAt = (tab, day) => SW.TRACKER_URL + "?ops=" + tab + "&day=" + day + "#ops";

  /* ---------- small pieces ---------- */
  const dayId = (gid, day) => gid + "_" + day;
  const repId = (gid, day, key) => gid + "_" + day + "_" + String(key).replace(/[^\w-]/g, "-");
  const clockAt = (ms, tz) => SW.clock(SW.hm(SW.minsAt(ms, tz)));
  const dayText = day => SW.parseYmd(day).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  const dayLong = day => SW.parseYmd(day).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  const weekday = day => SW.parseYmd(day).toLocaleDateString("en-US", { weekday: "long" });
  const fmtMiles = n => Math.round(n).toLocaleString("en-US");
  const fuelText = n => SW.moneyShort(Math.round(n * 100) / 100);
  const mondayOf = day => SW.addDays(day, -SW.dow(day));
  const driverOf = id => (ws().drivers || []).find(d => d.id === id) || ((ws().byType || {}).driver || []).find(d => d && d.id === id) || null;
  const nameOf = id => T((driverOf(id) || {}).name) || "A driver";
  const firstOf = id => SW.first(nameOf(id)) || "The driver";
  const avOf = (id, cls) => ui().av(driverOf(id) || { id, name: "" }, cls);
  const and = a => (a.length <= 1 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
  const mediaWord = m => /screen/i.test(T(m && m.type) + " " + T(m && m.name)) ? "Screenshot" : /receipt/i.test(T(m && m.name)) ? "Receipt" : "Picture";
  const mediaName = m => T(m && m.name).replace(/\.(png|jpe?g|gif|heic|webp|pdf)$/i, "") || mediaWord(m);
  const mediaUrl = m => { const u = T(m && m.url); return /^(https:|data:image\/|blob:)/i.test(u) ? u : ""; };
  const WHY = { "permission-denied": "This account can’t save that.", unavailable: "No connection.", "deadline-exceeded": "The connection is slow.", "failed-precondition": "No connection.", "signed-out": "You’re signed out." };
  const simBand = () => `<div class="rvsim" role="note"><span class="pill violet"><span class="dot" aria-hidden="true"></span>Simulation</span><span class="st">Practice morning · nothing is saved or sent to the tracker</span></div>`;

  /* one drawing reads the same day several times: worked out once per drawing (a new copy of the records, a practice step or a new
     minute starts over) */
  let MW = null, MM = new Map();
  function memo(k, f) {
    const w = ws(); if (w !== MW) { MW = w; MM = new Map(); }
    const key = k + "|" + (SW.practice.on ? SW.practice.seq + ":" + SW.practice.clock + ":" + PRAC.n : "") + "|" + Math.floor(SW.now() / 60000);
    if (!MM.has(key)) { if (MM.size > 500) MM.clear(); MM.set(key, f()); }
    return MM.get(key);
  }

  /* practice keeps its checked reports and its approval on this page only (nothing is saved) */
  const PRAC = { reports: {}, handoffs: {}, n: 0 };
  const pracOn = (g, day) => !!g && SW.practiceFor(g.id, day);
  const savedReport = (w, g, day, id) => (pracOn(g, day) ? PRAC.reports[id] : (w.reports || {})[id]) || null;
  const handoffOf = (w, g, day) => (pracOn(g, day) ? PRAC.handoffs[dayId(g.id, day)] : (w.handoffs || {})[dayId(g.id, day)]) || null;
  const syncedOf = (w, g, day) => (pracOn(g, day) ? null : (w.synced || {})[dayId(g.id, day)]) || null;
  const allReports = w => Object.values(w.reports || {}).concat(SW.practice.on ? Object.values(PRAC.reports) : []);

  /* ---------- a group's days ---------- */
  const stOf = (w, g, day) => memo("st:" + g.id + ":" + day, () => SW.dayState(w, g, day));
  const planOf = (w, g, day) => memo("plan:" + g.id + ":" + day, () => SW.planFor(w, g, day));
  const runs = (w, g, day) => { const t = SW.tplIdOn(g, day); return !!(t && SW.tplById(w, t)); };
  /* the day the group was set up in Dispatch: days before it were never Dispatch's to review */
  const firstDay = g => (+g.created > 1e11 ? SW.dayAt(+g.created, g.tz || SW.deviceTz() || "America/New_York") : "");
  /* a day with trips to review: the group ran a template that day and a driver had a truck */
  const workDay = (w, g, day) => (!firstDay(g) || day >= firstDay(g)) && runs(w, g, day) && planOf(w, g, day).slots.some(s => s.driverId);
  /* the day Review the day opens on: the most recent day before today that isn't approved yet (a day is normally reviewed the next
     morning, once its trucks' readings are in), else today */
  function defaultDay(w, g) {
    const today = SW.todayIn(g.tz);
    for (let i = 1; i <= 7; i++) { const d = SW.addDays(today, -i); if (workDay(w, g, d) && !handoffOf(w, g, d)) return d; }
    return today;
  }
  /* earlier days still to approve (the last week, before the day shown) */
  const toApprove = (w, g, day) => { const today = SW.todayIn(g.tz), out = []; for (let i = 1; i <= 7; i++) { const d = SW.addDays(today, -i); if (d !== day && workDay(w, g, d) && !handoffOf(w, g, d)) out.push(d); } return out; };

  /* ---------- a truck's dashboard readings ---------- */
  const SRC_RANK = { typed: 3, picture: 2, tracker: 1, echo: 0 };
  const truckOfSlot = (w, gid, day, key) => { const g = SW.groupById(w, gid); if (!g || !day || !key) return ""; const s = planOf(w, g, day).slots.find(x => x.key === key); return s ? s.truckId : ""; };
  /* one reading a day, oldest first: typed here wins (a person's correction), then the check-in picture's, then the tracker's own
     check-in, then a reading the tracker took in from an earlier approval */
  function readingsOf(w, truckId) {
    return memo("odo:" + truckId, () => {
      const by = {};
      const put = r => { if (!r.day || !(r.v > 0)) return; const c = by[r.day]; if (!c || SRC_RANK[r.src] > SRC_RANK[c.src] || (SRC_RANK[r.src] === SRC_RANK[c.src] && r.at > c.at)) by[r.day] = r; };
      (w.events || []).forEach(e => { if (!e || e.kind !== "reply" || !e.read || !(+e.read.odo > 0)) return; if (truckOfSlot(w, e.gid, e.day, e.slotKey) === truckId) put({ v: Math.round(+e.read.odo), day: e.day, at: e.at, driverId: e.driverId, src: "picture", ev: e.id, media: (e.media || [])[0] || null }); });
      ((w.byType || {}).checkin || []).forEach(c => { if (!c || c.kind === "fuel" || c.truckId !== truckId || !(+c.odo > 0)) return; put({ v: Math.round(+c.odo), day: c.day, at: +c.at || 0, driverId: c.driverId || "", src: c.via === "dispatch" ? "echo" : "tracker" }); });
      allReports(w).forEach(r => (r && Array.isArray(r.readings) ? r.readings : []).forEach(x => { if (x && x.truckId === truckId) put({ v: Math.round(+x.v), day: x.day, at: +x.at || 0, driverId: x.driverId || "", src: "typed", by: x.by || "" }); }));
      return Object.keys(by).sort().map(d => by[d]);
    });
  }
  /* a trip's readings: that day's and the next one; typed ones not saved yet (o.typed: { day: value }) count too */
  function odoOf(w, truckId, day, typed) {
    if (!truckId) return { start: null, next: null, prev: null, miles: null, low: false };
    const xs = readingsOf(w, truckId).slice(), ty = typed || {};
    Object.keys(ty).forEach(d => { const v = num(ty[d]); if (v == null) return; const i = xs.findIndex(r => r.day === d), r = { v, day: d, at: SW.now(), src: "typed", draft: true }; if (i >= 0) xs[i] = r; else xs.push(r); });
    xs.sort((a, b) => (a.day < b.day ? -1 : 1));
    const start = xs.find(r => r.day === day) || null, next = xs.find(r => r.day > day) || null, prev = xs.filter(r => r.day < day).pop() || null;
    const low = !!(start && next && next.v < start.v), lowStart = !!(start && prev && start.v < prev.v);
    return { start, next, prev, miles: start && next && !low ? next.v - start.v : null, low, lowStart };
  }
  const num = v => { const s = String(v == null ? "" : v).replace(/[$,\s]/g, ""); if (!/^\d+(\.\d+)?$/.test(s)) return null; return Number(s); };
  /* the next day the truck is on a route (its check-in brings the next reading) */
  function nextRouteDay(w, g, truckId, day) {
    for (let i = 1; i <= 14; i++) { const d = SW.addDays(day, i); if (runs(w, g, d) && planOf(w, g, d).slots.some(s => s.truckId === truckId && s.driverId)) return d; }
    return "";
  }
  /* when a trip's miles come, in plain words; warn when a reading should be here and isn't */
  function milesWait(w, g, t) {
    const today = SW.todayIn(g.tz), unit = t.unit || "?";
    if (!t.truckId) return { t: "No truck set for this trip, so no readings.", warn: true };
    if (!t.odo.start) return { t: dayText(t.day) + "’s reading isn’t in. Type it from the check-in picture.", warn: true, day: t.day };
    const nd = nextRouteDay(w, g, t.truckId, t.day);
    if (!nd) return { t: "Truck " + unit + " has no route in the next two weeks. Type its next reading when it’s read.", warn: false };
    const later = nd !== SW.addDays(t.day, 1);
    if (nd < today) return { t: dayText(nd) + "’s reading isn’t in. Type it from the check-in picture.", warn: true, day: nd };
    if (nd === today) {   /* the check-in was due this morning: once its store's start has passed, the reading is late */
      const s = planOf(w, g, nd).slots.find(x => x.truckId === t.truckId && x.driverId), due = s && SW.mins(s.start) != null ? SW.msAt(nd, SW.mins(s.start), g.tz) : null;
      return due != null && SW.now() > due ? { t: "Today’s reading isn’t in yet. Type it from the check-in picture.", warn: true, day: nd } : { t: "Miles come with today’s check-in.", warn: false, day: nd };
    }
    if (nd === SW.addDays(today, 1)) return { t: "Miles come with tomorrow’s check-in" + (later ? ": truck " + unit + " has no route before then." : "."), warn: false, day: nd };
    return { t: "Miles come with " + dayLong(nd) + "’s check-in: truck " + unit + " has no route before then.", warn: false, day: nd };
  }

  /* ---------- the day's trips ---------- */
  const hasData = e => !!e.data && typeof e.data === "object" && ["miles", "stops", "fuel"].some(k => e.data[k] != null && e.data[k] !== "");
  function tripOf(w, g, day, s) {
    const id = repId(g.id, day, s.key), rep = SW.routeReport(w, g, s.driverId, day), saved0 = savedReport(w, g, day, id), saved = saved0 && saved0.driverId === s.driverId ? saved0 : null;
    const pics = []; (rep ? rep.pics : []).forEach(e => (e.media || []).filter(Boolean).forEach((m, i) => pics.push({ e, m, i })));
    const numbers = rep ? rep.parts.filter(hasData).pop() || null : null;
    const texted = rep ? { miles: rep.vals.miles, stops: rep.vals.stops, fuel: rep.vals.fuel } : { miles: null, stops: null, fuel: null };
    const read = (rep ? rep.pics : []).map(e => e.read).filter(r => r && typeof r === "object" && (r.stops != null || r.fuel != null)).pop() || null;
    const unit = s.truck ? T(s.truck.unit) : "";
    return { id, key: s.key, s, day, gid: g.id, storeId: s.sid, store: SW.storeShort(s.store.s, w.stores), truckId: s.truckId || "", unit, driverId: s.driverId,
      planned: s.planned || "", replaced: s.planned && s.planned !== s.driverId ? s.planned : "", backup: !!s.backup, rep, saved, pics, numbers, texted, read,
      odo: odoOf(w, s.truckId, day), vals: saved ? { stops: saved.stops, fuel: saved.fuel } : { stops: texted.stops, fuel: texted.fuel },
      canText: SW.canText(w, s.driverId).ok, startMs: s.startMs };
  }
  /* everything the three pages show for a group's day */
  function dayModel(w, g, day) {
    return memo("day:" + g.id + ":" + day, () => {
      const st = stOf(w, g, day);
      const trips = st.slots.filter(s => s.driverId).map(s => tripOf(w, g, day, s));
      const open = st.slots.filter(s => !s.driverId);
      const standby = st.standby.map(b => {
        const sl = b.slotKey ? st.slots.find(x => x.key === b.slotKey) : null;
        const state = b.state === "assigned" ? "activated" : b.state === "released" ? "released" : b.state === "out" ? "out" : "standby";
        return { driverId: b.driverId, state, slotKey: state === "activated" ? b.slotKey : "", truckId: state === "activated" && sl ? sl.truckId : "", unit: state === "activated" && sl && sl.truck ? T(sl.truck.unit) : "",
          store: state === "activated" && sl ? SW.storeShort(sl.store.s, w.stores) : "", at: state === "activated" && sl && sl.accepted ? sl.accepted.at : state === "released" ? b.releasedAt : 0 };
      });
      /* (Dec 20) a route the Schedule marked Won't run: not run, nothing to the tracker, nobody paid for it */
      return { g, day, st, trips, open, noRun: (st.plan && st.plan.noRun) || [], standby, prac: !!st.practice };
    });
  }
  /* a trip's report problem, in words, for its row (null: nothing to flag) */
  function problemOf(w, t) {
    if (t.saved) return null;
    if (!t.rep) return t.canText ? { tone: "red", text: "No report yet", k: "none" } : { tone: "gray", text: "Ask " + firstOf(t.driverId) + " for the numbers", k: "ask" };
    const miss = ["stops", "fuel"].filter(k => t.vals[k] == null);
    if (miss.length) return { tone: "amber", text: "Missing " + and(miss), k: "miss" };
    if (!t.pics.length) return { tone: "amber", text: "No screenshot", k: "nopic" };
    if (t.read && ((t.read.stops != null && +t.read.stops !== +t.vals.stops) || (t.read.fuel != null && Math.abs(+t.read.fuel - +t.vals.fuel) > 0.005))) return { tone: "amber", text: "Doesn’t match the screenshot", k: "pic" };
    if (t.texted.miles != null && t.odo.miles != null && !milesAgree(+t.texted.miles, t.odo.miles)) return { tone: "amber", text: "Texted miles differ from the readings", k: "miles" };
    if (t.odo.low || t.odo.lowStart) return { tone: "amber", text: "A reading is lower than the one before", k: "low" };
    if (!t.read) return { tone: "gray", text: "Screenshot not read yet", k: "unread" };
    return null;
  }
  const RANKP = { none: 0, miss: 1, pic: 2, miles: 2, low: 2, nopic: 3, ask: 4, unread: 5 };
  /* how a confirmed report says what changed */
  const corrWords = c => (c.field === "stops" ? "Stops " + c.from + " → " + c.to : c.field === "fuel" ? "Fuel " + fuelText(+c.from) + " → " + fuelText(+c.to) : "Reading " + fmtMiles(+c.from) + " → " + fmtMiles(+c.to));

  /* ---------- what the tracker already has (its own records, only read) ---------- */
  const byT = (w, t) => ((w.byType || {})[t] || []).filter(Boolean);
  const routeFrom = r => T(r.start) || (r.created ? SW.ymd(new Date(r.created)) : "");
  const onDay = (r, day) => (r.stage !== "closed" || /^\d{4}-\d{2}-\d{2}$/.test(T(r.end))) && (!routeFrom(r) || routeFrom(r) <= day) && (!T(r.end) || day <= T(r.end));
  /* the tracker route a trip goes on, the way the tracker picks it: the planned driver's route at the store, else the store's route with
     that truck, else the driver's own route there */
  function routeOf(w, t) {
    const rs = byT(w, "route").filter(r => r.storeId === t.storeId && onDay(r, t.day));
    return (t.planned && rs.find(r => r.driverId === t.planned)) || (t.truckId && rs.find(r => r.truckId === t.truckId)) || rs.find(r => r.driverId === t.driverId) || null;
  }
  const runDayOf = (w, rid, day) => { const x = byT(w, "run").find(r => r.id === mondayOf(day) + "-" + rid); return (x && x.days && x.days[day]) || null; };
  const lockedWeek = (w, day) => !!byT(w, "week").find(x => x.id === "wk" + mondayOf(day) && x.locked);
  const fuelOfDay = rd => { const xs = Array.isArray(rd.fuel) ? rd.fuel : []; return xs.length ? xs.reduce((n, e) => n + (+e.a || 0), 0) : rd.gas != null && rd.gas !== "" ? +rd.gas || 0 : null; };
  /* a day the tracker already has for this trip that didn't come from Dispatch (marked by hand, fuel typed in), or changed since */
  function handMark(w, g, t) {
    const r = routeOf(w, t); if (!r) return null;
    const rd = runDayOf(w, r.id, t.day); if (!rd || !(rd.st || T(rd.stops) || (rd.gas != null && rd.gas !== ""))) return null;
    const tag = rd.dsp || null, fe = tag && Array.isArray(rd.fuel) ? rd.fuel.find(e => e && +e.at === +tag.fa) : null;
    const ours = !!tag && tag.h === dayId(g.id, t.day) && tag.k === t.key && T(rd.st) === T(tag.st) && T(rd.stops) === T(tag.stops) && (!T(tag.fuel) || (fe && Math.abs(+fe.a - +tag.fuel) < 0.005));
    if (ours) return null;
    const stops = T(rd.stops).split(",").map(x => x.trim()).filter(Boolean).map(Number), fuel = fuelOfDay(rd);
    return { st: T(rd.st), stops: stops.length ? stops.reduce((a, b) => a + b, 0) : null, fuel, by: T(rd.by) };
  }
  const markWords = m => [m.st === "miss" ? "Missed" : m.st === "two" ? "Two trips" : m.st === "done" ? "Done" : "Not marked", m.stops != null ? SW.plural(m.stops, "stop") : "", m.fuel != null ? fuelText(m.fuel) + " fuel" : ""].filter(Boolean).join(", ");

  /* ---------- the approval and the tracker's answer ---------- */
  /* the trip as it goes to the tracker (no pay or billing amounts) */
  function tripOut(w, t, keep) {
    const r = t.saved || {}, o = t.odo;
    const rd = x => (x ? { v: x.v, day: x.day, at: x.at || 0, driverId: x.driverId || "", src: x.src === "echo" ? "tracker" : x.src } : null);
    return { key: t.key, storeId: t.storeId, truckId: t.truckId, driverId: t.driverId, planned: t.planned, backup: t.backup, stops: +r.stops, fuel: Math.round(+r.fuel * 100) / 100,
      fuelAt: +r.fuelAt || 0, miles: o.miles, odo: { start: rd(o.start), next: rd(o.next) }, src: { stops: (r.src || {}).stops || "typed", fuel: (r.src || {}).fuel || "typed", miles: o.miles != null ? "readings" : "" },
      pics: (r.pics || []).length, corrected: (r.corrections || []).length, keep: keep || "" };
  }
  const standbyOut = m => m.standby.map(b => Object.assign({ driverId: b.driverId, state: b.state }, b.state === "activated" ? { slotKey: b.slotKey, truckId: b.truckId, at: b.at || 0 } : b.state === "released" ? { at: b.at || 0 } : {}));
  /* what changed since the day was approved: trips and standby compared with the approval */
  function changesSince(w, m, h) {
    if (!h) return [];
    const out = [], had = {}; (h.trips || []).forEach(x => { had[x.key] = x; });
    m.trips.forEach(t => {
      const x = had[t.key], first = firstOf(t.driverId);
      if (!x) { out.push(t.store + "’s trip is new"); return; }
      if (!t.saved) { out.push(first + "’s report needs confirming again"); return; }
      if (x.driverId !== t.driverId) out.push(t.store + "’s driver changed");
      if (+x.stops !== +t.saved.stops) out.push(first + "’s stops " + x.stops + " → " + t.saved.stops);
      if (Math.abs(+x.fuel - +t.saved.fuel) > 0.005) out.push(first + "’s fuel " + fuelText(+x.fuel) + " → " + fuelText(+t.saved.fuel));
      if ((x.miles == null) !== (t.odo.miles == null) || (x.miles != null && t.odo.miles != null && +x.miles !== t.odo.miles)) out.push(x.miles == null ? first + "’s miles came in" : first + "’s miles " + fmtMiles(x.miles) + " → " + (t.odo.miles == null ? "waiting" : fmtMiles(t.odo.miles)));
    });
    (h.trips || []).forEach(x => { if (!m.trips.some(t => t.key === x.key)) out.push("A trip was taken off"); });
    const sb = JSON.stringify(standbyOut(m).map(b => b.driverId + b.state)), hs = JSON.stringify((h.standby || []).map(b => b.driverId + b.state));
    if (sb !== hs) out.push("The standby records changed");
    return out;
  }
  /* where the day stands with the tracker */
  function syncOf(w, m) {
    const h = handoffOf(w, m.g, m.day), sy = syncedOf(w, m.g, m.day); if (!h) return null;
    const tz = m.g.tz, changed = changesSince(w, m, h);
    if (m.prac) return { k: "prac", tone: "violet", icon: "play", n1: "Practice: approved on this page", n2: "Nothing was saved or sent to the tracker.", changed };
    const done = !!sy && (sy.v | 0) >= (h.v | 0);
    if (!done) return { k: "wait", tone: "blue", icon: "clock", n1: "Approved at " + clockAt(h.approvedAt || h.updated || SW.now(), tz), n2: "The tracker adds it the next time it’s open.", changed };
    if (sy.refused === "locked") return { k: "locked", tone: "red", icon: "lock", n1: "The tracker didn’t add this day", n2: "The week of " + dayText(sy.lockedWeek || mondayOf(m.day)) + " is locked in the tracker, so nothing changed there. Unlock it in the tracker, then try again.", changed, retry: true };
    const failed = (sy.failed || []).filter(x => x && x.key), conf = (sy.conflicts || []).filter(x => x && x.key), sbf = ((sy.standby || {}).failed || []).filter(Boolean);
    const who = key => { const t = m.trips.find(x => x.key === key); return t ? firstOf(t.driverId) + "’s route" : "A route"; };
    if (failed.length || sbf.length) {
      const n = (sy.done || []).length + (sy.kept || []).length, of = (h.trips || []).length;
      return { k: "part", tone: "amber", icon: "alert", n1: "Synced " + n + " of " + SW.plural(of, "route"), n2: failed.map(x => who(x.key) + " didn’t go in: " + T(x.why || "the tracker couldn’t put it in") + ".").concat(sbf.map(x => firstOf(x.driverId) + "’s standby didn’t go in: " + T(x.why || "the tracker couldn’t put it in") + ".")).join(" "), changed, retry: true };
    }
    if (conf.length) return { k: "conf", tone: "amber", icon: "alert", n1: SW.plural(conf.length, "route") + " kept as the tracker had " + (conf.length === 1 ? "it" : "them"), n2: and(conf.map(x => who(x.key))) + (conf.length === 1 ? " was" : " were") + " already marked by hand in the tracker. Choose which to keep, then approve again.", changed, choose: true };
    const kept = (sy.kept || []).length, unset = !!(sy.standby || {}).unset && m.standby.some(b => b.state !== "out");
    return { k: "synced", tone: "green", icon: "okc", n1: "Synced to the tracker at " + clockAt(sy.at || SW.now(), tz), n2: [kept ? SW.plural(kept, "route") + " kept as marked in the tracker." : "Today, Week and Driver pay show the day.", unset ? "No standby pay is set for " + m.g.name + ", so none was added." : ""].filter(Boolean).join(" "), changed };
  }
  function syncNotice(s, day) {
    if (!s) return "";
    const acts = [s.retry ? `<button class="textbtn left" type="button" data-rv="retry">Try the rest again</button>` : "", s.choose ? `<a class="textbtn left" href="#/more/review/approve?day=${esc(day)}">Choose which to keep</a>` : ""].filter(Boolean).join("");
    const main = ui().notice(s.tone, s.icon, s.n1, s.n2, acts ? `<div class="nacts">${acts}</div>` : "");
    const ch = s.changed && s.changed.length ? ui().notice("amber", "pencil", "Changed since you approved", s.changed.slice(0, 3).join(". ") + (s.changed.length > 3 ? ". And " + (s.changed.length - 3) + " more." : ".") + " Approve again to update the tracker.") : "";
    return `<div class="stack rvst">${main}${ch}</div>`;
  }

  /* ---------- which group and day a page shows ---------- */
  let redirecting = false;
  function groupNow() {
    const w = ws(), qg = query().get("g"), gq = qg ? SW.groupById(w, qg) : null;
    /* the tracker's link names the group: it becomes the group Morning, Schedule and Inbox show, and comes off the address */
    if (qg && !redirecting) {
      redirecting = true;
      setTimeout(() => { redirecting = false; if (gq && gq.id !== (SW.currentGroup() || {}).id) SW.setGroup(gq.id); const q = query(); q.delete("g"); const h = location.hash.split("?")[0] + (q.toString() ? "?" + q.toString() : ""); SW.go(h.replace(/^#\//, ""), "replace"); }, 0);
    }
    return gq || SW.currentGroup();
  }
  const dayNow = (w, g) => { const d = query().get("day"); return /^\d{4}-\d{2}-\d{2}$/.test(d || "") ? d : defaultDay(w, g); };
  const dq = day => "?day=" + day;
  const frame = (top, body, action) => SW.frame({ active: "more/review", tab: "more", top, body, action });
  const empty = (icon, h, p, extra) => `<div class="empty">${I(icon, "big")}<h2>${esc(h)}</h2>${p ? `<p>${esc(p)}</p>` : ""}${extra || ""}</div>`;
  const loadingBody = label => `<div class="empty" aria-busy="true"><div class="spinner" role="status" aria-label="${esc(label)}"></div></div>`;
  const failBody = (h, p) => `<div class="empty"><h2>${esc(h)}</h2><p>${esc(p || "Check the internet connection, then try again. Nothing was changed.")}</p><button class="btn second h48" type="button" data-act="retry">Try again</button></div>`;
  /* the navy subtitle: the day (a button that picks another day) and the group (the same picker as Morning, Schedule and Inbox) */
  const subHtml = (g, day, tail) => `<button class="gpick rvday" type="button" data-rv="days" aria-haspopup="dialog" aria-label="${esc("Day: " + dayLong(day) + ". Pick another day")}"><span class="gn">${esc(dayText(day))}</span>${I("down", "gc")}</button> / ${tail != null ? esc(tail) : SW.groupPick(g)}`;
  /* the states a page can't be drawn in yet; null when it can */
  function notReady(w, title) {
    const top = { title, sub: w.company || "Review the day", back: "more" };
    if (!SW.can("approve")) return frame(top, empty("lock", "Only people who approve tracker updates can review a day", "Ask the owner for the Approve power in Team access."));
    if (w.dfail) return frame(top, failBody(w.dfail === "denied" ? "This account can’t open Dispatch" : "Dispatch’s settings couldn’t load", w.dfail === "denied" ? "Sign in with the account that owns the tracker." : ""));
    if (!w.dready) return frame(top, loadingBody("Loading"));
    if (!SW.currentGroup() && !query().get("g")) return frame(top, empty("people", "No groups yet", "A group is the stores that share one crew. Its days show here to review.", `<a class="btn primary h48" href="#/groups/new">${I("plus")}<span>Set up a group</span></a>`));
    const xf = ["reports", "handoffs", "synced"].filter(k => (w.xfail || {})[k]);
    if (xf.length) return frame(top, failBody(xf.some(k => w.xfail[k] === "denied") ? "This account can’t open the day’s reports" : "The day’s reports couldn’t load", xf.some(k => w.xfail[k] === "denied") ? "Ask the owner for the Approve power in Team access." : ""));
    if (w.dayfail) return frame(top, failBody("This day’s texts couldn’t load"));
    if (!w.dayready || w.reports == null || w.handoffs == null || w.synced == null) return frame(top, loadingBody("Loading the day"));
    return null;
  }
  /* a day nobody worked, or one that hasn't come (the plan alone would still put drivers on trucks) */
  const closedDay = (w, g, day, m) => day > SW.todayIn(g.tz) || (!runs(w, g, day) && !m.prac) || !m.trips.length;
  function offDay(w, g, day, m) {
    const today = SW.todayIn(g.tz);
    if (day > today) return empty("calendar", dayLong(day) + " hasn’t come yet", "A day can be reviewed once its routes are done.", `<a class="btn second h48" href="#/more/review">Review the latest day</a>`);
    if (!runs(w, g, day)) return empty("moon", g.name + " was off " + weekday(day), "No routes ran, so there’s nothing to review.", `<a class="btn second h48" href="#/more/review">Review the latest day</a>`);
    if (m && m.noRun && m.noRun.length) return empty("truck", "No routes ran on " + dayText(day), and(m.noRun.map(s => SW.storeShort(s.store.s, w.stores))) + (m.noRun.length === 1 ? "’s route" : "’s routes") + " didn’t run: the Schedule says Won’t run. Nothing goes to the tracker, and nobody is paid for it.", `<a class="btn second h48" href="#/more/review">Review the latest day</a>`);
    return empty("truck", "No trips on " + dayText(day), "No driver had a truck at " + g.name + "’s stores that day.", `<a class="btn second h48" href="#/more/review">Review the latest day</a>`);
  }

  /* ---------- Screen 34: Review the day ---------- */
  function pageDay() {
    const w = ws(), nr = notReady(w, "Review the day"); if (nr) return nr;
    const g = groupNow(), day = dayNow(w, g);
    /* the address keeps the day shown, so Back from a trip comes back to the same day */
    if (!query().get("day") && !query().get("g")) setTimeout(() => SW.go("more/review" + dq(day), "replace"), 0);
    const m = dayModel(w, g, day), top = { title: "Review the day", sub: dayText(day) + " / " + g.name, subHtml: subHtml(g, day), back: "more",
      tile: { href: trackerAt("today", day), ext: true, icon: "link", label: "Open " + dayText(day) + " in SolidWave Tracker" } };
    if (closedDay(w, g, day, m)) return frame(top, (m.prac ? simBand() : "") + offDay(w, g, day, m));
    const rows = m.trips.map(t => ({ t, p: problemOf(w, t) })).sort((a, b) => (a.p ? RANKP[a.p.k] : 9) - (b.p ? RANKP[b.p.k] : 9) || (a.t.startMs || 0) - (b.t.startMs || 0) || m.trips.indexOf(a.t) - m.trips.indexOf(b.t));
    const got = m.trips.filter(t => t.saved || t.rep).length, known = m.trips.filter(t => t.odo.miles != null), waiting = m.trips.length - known.length;
    const stopsKnown = m.trips.filter(t => t.vals.stops != null), stopsMiss = m.trips.length - stopsKnown.length;
    const strip = ui().strip([{ v: got + " / " + m.trips.length, l: "Reports", tone: got === m.trips.length ? "green" : "" },
      { v: known.length ? fmtMiles(known.reduce((n, t) => n + t.odo.miles, 0)) : "–", l: waiting ? "Miles · " + waiting + " waiting" : "Miles" },
      { v: stopsKnown.length ? String(stopsKnown.reduce((n, t) => n + +t.vals.stops, 0)) : "–", l: stopsMiss ? "Stops · " + stopsMiss + " missing" : "Stops" }]);
    const npics = m.trips.reduce((n, t) => n + t.pics.length, 0);
    const list = rows.map(({ t, p }) => rowHtml(w, g, t, p)).join("");
    const open = m.open.length || m.noRun.length ? `<div class="card rvopen">${m.open.map(s => `<div class="lrow l64"><span class="itile tint-gray">${I("truck")}</span><span class="txt"><span class="t1" style="display:block">${esc(SW.storeShort(s.store.s, w.stores) + (s.truck ? " · " + T(s.truck.unit) : ""))}</span><span class="t2" style="display:block">No driver in Dispatch, so nothing goes to the tracker for it</span></span></div>`).join("")}${m.noRun.map(s => `<div class="lrow l64 rvnr"><span class="itile tint-gray">${I("x")}</span><span class="txt"><span class="t1" style="display:block">${esc(SW.storeShort(s.store.s, w.stores) + " · Won’t run")}</span><span class="t2" style="display:block">Not run: nothing goes to the tracker, and nobody is paid for it</span></span></div>`).join("")}</div>` : "";
    const sb = m.standby, sbWords = sb.map(b => firstOf(b.driverId) + " " + ({ activated: "activated", released: "released", out: "not available", standby: "on standby" })[b.state]);
    const sbCard = `<div class="card rvsb"><a class="lrow" href="#/more/review/standby${dq(day)}"><span class="itile tint-violet">${I("people")}</span><span class="txt"><span class="t1" style="display:block">${esc(sb.length ? SW.plural(sb.length, "standby record") : "No standby today")}</span><span class="t2" style="display:block">${esc(sb.length ? sbWords.join(" · ") : "Nobody was on standby for " + g.name)}</span></span>${I("right", "go")}</a></div>`;
    const later = toApprove(w, g, day);
    const laterNote = later.length ? `<button class="rvlater" type="button" data-rv="days">${I("calendar")}<span>${esc(later.length === 1 ? dayText(later[0]) + " isn’t approved yet" : SW.plural(later.length, "earlier day") + " aren’t approved yet")}</span>${I("right", "go")}</button>` : "";
    const body = `${m.prac ? simBand() : ""}${syncNotice(syncOf(w, m), day)}${laterNote}
<div class="rvstrip">${strip}</div>
${ui().sec("Driver reports", npics ? `<a class="link" href="#/more/review/pictures${dq(day)}">${esc(SW.plural(npics, "screenshot"))}</a>` : `<span class="count none">No screenshots</span>`, "")}
<div class="card rvlist">${list}</div>${open}${sbCard}`;
    return frame(top, body, `<a class="btn primary" href="#/more/review/approve${dq(day)}">${I("link")}<span>Review tracker update</span></a>`);
  }
  function rowHtml(w, g, t, p) {
    const miles = t.odo.miles != null ? fmtMiles(t.odo.miles) + " mi" : t.odo.low ? "check the readings" : "miles waiting";
    const sub = [t.store, t.unit || "No truck", miles].join(" · ");
    const flag = t.saved ? { tone: "green", text: "Confirmed" + ((t.saved.corrections || []).length ? " · " + corrWords(t.saved.corrections[t.saved.corrections.length - 1]) : "") } : p;
    const said = [nameOf(t.driverId), sub, t.vals.stops != null ? SW.plural(+t.vals.stops, "stop") : "stops unknown", t.vals.fuel != null ? fuelText(+t.vals.fuel) + " fuel" : "fuel unknown", flag ? flag.text : ""].filter(Boolean).join(", ");
    return `<a class="rvrow" href="#/more/review/trip/${esc(encodeURIComponent(t.key))}${dq(t.day)}" aria-label="${esc(said)}">${avOf(t.driverId)}
  <span class="rvm"><span class="rvn">${esc(nameOf(t.driverId))}</span><span class="rvs">${esc(sub)}</span>${flag ? `<span class="rvf ${flag.tone}">${esc(flag.text)}</span>` : ""}</span>
  <span class="rvr"><span class="rvk">${esc(t.vals.stops != null ? SW.plural(+t.vals.stops, "stop") : "– stops")}</span><span class="rvl">${esc(t.vals.fuel != null ? fuelText(+t.vals.fuel) + " fuel" : "– fuel")}</span></span>${I("right", "go")}</a>`;
  }

  /* ---------- Screen 35: Verify a route ---------- */
  const DRAFT = {};
  function draftOf(t) {
    let d = DRAFT[t.id];
    if (!d) {
      const s = t.saved;
      d = DRAFT[t.id] = { stops: s ? String(s.stops) : t.texted.stops != null ? String(t.texted.stops) : "", fuel: s ? (+s.fuel).toFixed(2) : t.texted.fuel != null ? (+t.texted.fuel).toFixed(2) : "",
        why: "", odo: {}, mark: SW.newId("m"), err: {}, saveErr: null, busy: false, pick: {} };
    }
    return d;
  }
  /* where each value comes from: the texts, typed here, or the screenshot's reading when chosen over the text */
  function srcOf(t, d, k) {
    const v = num(d[k]); if (v == null) return "";
    if (d.pick[k] === "picture") return "picture";
    if (t.texted[k] != null && Math.abs(v - +t.texted[k]) < 0.005) return "sms";
    if (t.saved && (t.saved.src || {})[k] && Math.abs(v - +t.saved[k]) < 0.005) return t.saved.src[k];
    return "typed";
  }
  const SRCW = { sms: "From SMS", typed: "Typed", picture: "From the screenshot", readings: "From the readings" };
  function pageTrip(key) {
    const w = ws(), nr = notReady(w, "Verify route"); if (nr) return nr;
    const g = groupNow(), day = dayNow(w, g), m = dayModel(w, g, day), t = m.trips.find(x => x.key === key);
    const back = "more/review" + dq(day);
    if (!t) return frame({ title: "Verify route", sub: dayText(day) + " / " + g.name, back }, empty("truck", "This trip isn’t here", "The truck may have no driver that day, or the day changed.", `<a class="btn second h48" href="#/${esc(back)}">Back to the day</a>`));
    const d = draftOf(t), e = d.err || {}, first = firstOf(t.driverId);
    const atEv = (t.numbers || (t.pics[0] || {}).e || null), threadHref = "#/inbox/" + encodeURIComponent(t.driverId) + (atEv ? "?at=" + encodeURIComponent(atEv.id) : "");
    const top = { title: "Verify route", sub: dayText(day) + " / " + t.store, back, tile: { href: threadHref, icon: "message", label: "Open " + first + "’s texts" } };
    const odo = odoOf(w, t.truckId, day, d.odo), miles = odo.miles;
    /* the driver: who drove, the truck, whom they replaced; it opens the truck's morning (what happened) */
    const role = t.backup ? `<span class="state rvbk">Backup</span>` : "";
    const sub = ["Truck " + (t.unit || "not set"), t.replaced ? "Replaced " + nameOf(t.replaced) : ""].filter(Boolean).join(" · ");
    const driver = `<div class="card rvdrv"><a class="lrow" href="#/morning/truck/${esc(encodeURIComponent(t.key))}${t.day === SW.todayIn(g.tz) ? "" : "?day=" + esc(t.day)}" aria-label="${esc(nameOf(t.driverId) + ", " + sub + (t.backup ? ", backup" : "") + ". Open the truck’s morning")}">${avOf(t.driverId, "a36")}<span class="txt"><span class="t1" style="display:block">${esc(nameOf(t.driverId))}</span><span class="t2" style="display:block">${esc(sub)}</span></span>${role}${I("right", "go")}</a></div>`;
    /* the source attachment: the real picture the driver sent (it opens large in a sheet, so typed values stay) */
    const pic = t.pics[0], url = pic ? mediaUrl(pic.m) : "";
    const att = !pic ? `<div class="card rvatt none">${ui().notice("amber", "image", "No screenshot", t.rep ? first + " didn’t send a screenshot. Confirm only after checking the numbers another way." : t.canText ? "No report from " + first + " yet." : first + " isn’t on texts. Ask " + first + " for the stops and fuel, and type them below.")}</div>`
      : `<button class="card rvatt" type="button" data-rv="pic" data-ev="${esc(pic.e.id)}" data-i="${pic.i}" aria-label="${esc("Open " + mediaName(pic.m) + ", " + mediaWord(pic.m).toLowerCase() + " from " + first + " at " + clockAt(pic.e.at, g.tz))}">${url ? `<span class="rvimg"><img src="${esc(url)}" alt=""></span>` : `<span class="rvimg ph">${I("image")}<span>${esc(mediaName(pic.m) + " · " + clockAt(pic.e.at, g.tz))}</span><span class="rvph2">The picture isn’t on this phone yet</span></span>`}</button>${t.pics.length > 1 ? `<a class="textbtn rvmore" href="#/more/review/pictures${dq(day)}">${esc(SW.plural(t.pics.length - 1, "more picture"))}</a>` : ""}`;
    /* the values to save */
    const P = tripParts(w, g, t, d, odo, threadHref, atEv);
    const box = (k, label, val, mode) => `<label class="fld"><span class="fl">${esc(label)}</span><span class="ctl txt${e[k] ? " bad" : ""}"><input class="in" id="rv_${k}" data-rvf="${k}" type="text" inputmode="${mode}" autocomplete="off" value="${esc(val)}" placeholder="${k === "fuel" ? "$0.00" : "0"}" aria-describedby="rv_${k}_n"${e[k] ? ' aria-invalid="true"' : ""}></span>${P.src[k]}</label>`;
    const fuelShown = document.activeElement && document.activeElement.id === "rv_fuel" ? d.fuel : num(d.fuel) != null ? "$" + (+num(d.fuel)).toFixed(2) : d.fuel;
    const milesBox = `<div class="fld"><span class="fl" id="rv_mi_l">Miles</span><button class="ctl rvmi" type="button" data-rv="odo" aria-labelledby="rv_mi_l rv_mi_v" aria-describedby="rv_odo"><span class="sv" id="rv_mi_v">${esc(miles != null ? fmtMiles(miles) : "–")}</span></button></div>`;
    /* the readings line: where the miles come from, or when they will */
    const srcR = r => (r.src === "picture" ? "at the check-ins" : r.src === "typed" ? "typed" : "from the tracker");
    let odoLine;
    if (miles != null) odoLine = `${esc("Truck " + t.unit + ": " + fmtMiles(odo.start.v) + " → " + fmtMiles(odo.next.v))} <span class="rvsrc">${esc(srcR(odo.start) === srcR(odo.next) ? srcR(odo.start) : "typed and read")}</span>`;
    else if (odo.low) odoLine = `<span class="warn">${esc(dayText(odo.next.day) + "’s reading (" + fmtMiles(odo.next.v) + ") is lower than " + dayText(day) + "’s (" + fmtMiles(odo.start.v) + "). Check both pictures.")}</span>`;
    else { const mw = milesWait(w, g, Object.assign({}, t, { odo })); odoLine = `<span class="${mw.warn ? "warn" : ""}">${esc(mw.t)}</span>`; }
    const texted = t.texted.miles != null && miles != null && !milesAgree(+t.texted.miles, miles) ? `<span class="warn">${esc(" " + first + " texted " + fmtMiles(+t.texted.miles) + " miles: " + fmtMiles(Math.abs(+t.texted.miles - miles)) + (+t.texted.miles > miles ? " more" : " fewer") + " than the readings.")}</span>` : "";
    const lowStart = odo.lowStart ? `<span class="warn">${esc(" " + dayText(day) + "’s reading is lower than " + dayText(odo.prev.day) + "’s (" + fmtMiles(odo.prev.v) + ").")}</span>` : "";
    const odoHtml = `<p class="rvodo" id="rv_odo">${odoLine}${texted}${lowStart} <button class="link" type="button" data-rv="odo" aria-label="${esc((miles != null || odo.start ? "Edit" : "Type") + " truck " + (t.unit || "") + "’s readings")}">${miles != null || odo.start ? "Edit" : "Type readings"}</button></p>`;
    const se = d.saveErr;
    const top2 = se && se.stale ? ui().notice("amber", "alert", "Another phone confirmed this first", "Look again before you change it.", `<button class="textbtn left" type="button" data-rv="look">Look again</button>`)
      : se ? ui().notice("red", "alert", "Not saved", se.msg + " Your numbers are still here: try again.") : t.saved ? ui().notice("green", "check", "Confirmed at " + clockAt(t.saved.confirmedAt || SW.now(), g.tz), "Change a number and confirm again to correct it.") : "";
    const body = `${m.prac ? simBand() : ""}${top2 ? `<div class="rvtop">${top2}</div>` : ""}${driver}
${ui().sec("Source attachment", atEv ? `<a class="link" href="${esc(threadHref)}">View texts</a>` : "", "")}
${att}
${ui().sec("Values to save", P.right, "")}
<div class="rvvals">${milesBox}${box("stops", "Stops", d.stops, "numeric")}${box("fuel", "Fuel", fuelShown, "decimal")}</div>
${Object.keys(e).length ? `<p class="ferr rvferr" role="alert">${I("alert")}<span>${esc(e[Object.keys(e)[0]])}</span></p>` : ""}
${odoHtml}<div id="rvWhyBox">${P.why}</div><div class="rvnote" id="rvNote">${P.note}</div>`;
    const can = !(se && se.stale);
    return frame(top, body, `<div class="btn-row"><button class="btn second h48" type="button" data-back="${esc(back)}">Back</button><button class="btn primary h48${d.busy ? " busy" : ""}" type="button" data-rv="confirm" data-key="${esc(t.key)}"${can ? "" : " disabled"}${d.busy ? ' aria-busy="true"' : ""}>${t.saved ? "Confirm again" : "Confirm report"}</button></div>`);
  }
  /* the parts of 35 that follow what's typed (drawn again in place while typing, so the keyboard and the next tap stay put) */
  function tripParts(w, g, t, d, odo, threadHref, atEv) {
    const srcs = { stops: srcOf(t, d, "stops"), fuel: srcOf(t, d, "fuel") }, same = srcs.stops && srcs.stops === srcs.fuel ? srcs.stops : "";
    const right = same === "sms" && atEv ? `<a class="link" id="rvRight" href="${esc(threadHref)}">From SMS</a>` : same ? `<span class="count none" id="rvRight">${esc(SRCW[same])}</span>` : `<span id="rvRight"></span>`;
    const src = {}; ["stops", "fuel"].forEach(k => { src[k] = !same && srcs[k] ? `<span class="fnote" id="rv_${k}_n">${esc(SRCW[srcs[k]])}</span>` : `<span class="sr-only" id="rv_${k}_n">${esc(SRCW[srcs[k]] || "")}</span>`; });
    /* what the driver texted, changed here: why (kept with the report; the texts stay as they were) */
    const changed = ["stops", "fuel"].some(k => t.texted[k] != null && num(d[k]) != null && Math.abs(num(d[k]) - +t.texted[k]) > 0.005 && d.pick[k] !== "picture");
    const why = changed ? `<label class="fld rvwhy"><span class="fl">Why it changed</span><span class="ctl txt"><input class="in" id="rv_why" data-rvf="why" type="text" maxlength="120" autocomplete="off" value="${esc(d.why)}" placeholder="For example, the screenshot shows 8"></span></label>` : "";
    return { right, src, why, note: checkNotice(w, g, t, d, odo) };
  }
  function patchTrip() {
    const w = ws(), g = groupNow(), day = dayNow(w, g), t = dayModel(w, g, day).trips.find(x => x.key === SW.route()[3]); if (!t) return;
    const d = draftOf(t), atEv = (t.numbers || (t.pics[0] || {}).e || null), href = "#/inbox/" + encodeURIComponent(t.driverId) + (atEv ? "?at=" + encodeURIComponent(atEv.id) : "");
    const P = tripParts(w, g, t, d, odoOf(w, t.truckId, day, d.odo), href, atEv), put = (id, html) => { const el = document.getElementById(id); if (el) el.outerHTML = html; };
    put("rvRight", P.right); put("rv_stops_n", P.src.stops); put("rv_fuel_n", P.src.fuel);
    const wy = document.getElementById("rvWhyBox"); if (wy && !wy.contains(document.activeElement) && (wy.innerHTML ? 1 : 0) !== (P.why ? 1 : 0)) wy.innerHTML = P.why;
    const nt = document.getElementById("rvNote"); if (nt) nt.innerHTML = P.note;
    const fe = document.querySelector(".rvferr"); if (fe && !Object.keys(d.err || {}).length) fe.remove();
    ["stops", "fuel"].forEach(k => { const box = document.getElementById("rv_" + k); if (box && !(d.err || {})[k]) { box.removeAttribute("aria-invalid"); const c = box.closest(".ctl"); if (c) c.classList.remove("bad"); } });
  }
  /* the check under the values: the screenshot's own numbers when they've been read, the extra-stop rule that applies, or what to check */
  function checkNotice(w, g, t, d, odo) {
    const stops = num(d.stops), fuel = num(d.fuel), extra = stopRule(w, t, stops);
    if (!t.pics.length) return "";   /* (the attachment's own notice says there's no screenshot) */
    if (t.read) {
      const off = [];
      if (t.read.stops != null && stops != null && +t.read.stops !== stops) off.push({ k: "stops", a: stops, b: +t.read.stops, w: v => String(v) });
      if (t.read.fuel != null && fuel != null && Math.abs(+t.read.fuel - fuel) > 0.005) off.push({ k: "fuel", a: fuel, b: +t.read.fuel, w: v => fuelText(v) });
      if (off.length) {
        const btns = off.map(o => `<button class="textbtn left" type="button" data-rv="use" data-k="${o.k}" data-v="${esc(String(o.b))}">${esc("Use the screenshot’s " + o.w(o.b))}</button>`).join("");
        return ui().notice("amber", "alert", "Doesn’t match the screenshot", off.map(o => (o.k === "stops" ? "Stops: " : "Fuel: ") + o.w(o.a) + " here, " + o.w(o.b) + " in the screenshot.").join(" "), `<div class="nacts">${btns}</div>`);
      }
      return ui().notice("green", "okc", "Matches the screenshot", [extra, "Keep the original screenshot with the route."].filter(Boolean).join(" "));
    }
    return ui().notice("gray", "image", "Check the screenshot", ["Dispatch doesn’t read pictures yet: compare the numbers with it before you confirm.", extra].filter(Boolean).join(" "));
  }
  /* stops only change money under the tracker's own pricing: a store paid by the stop, a driver paid by the stop, or a driver paid for
     stops over a number on their pay page. Pay terms are money: they show only to someone who may see it */
  function stopRule(w, t, stops) {
    if (stops == null) return "";
    const st = (w.stores || []).find(x => x.id === t.storeId) || {}, d = driverOf(t.driverId) || {}, p = d.pay || {};
    if (+st.stopRate > 0) return t.store + " is paid by the stop: " + SW.plural(stops, "stop") + " count.";
    if (!SW.can("money")) return "";
    if (p.basis === "stop") return firstOf(t.driverId) + " is paid by the stop.";
    const over = Math.round(+p.over || 0);
    if (+p.overAmt > 0 && over >= 0 && stops > over) return SW.plural(stops - over, "extra stop") + " above " + over + ".";
    return "";
  }
  const extraStops = (w, t) => { const d = driverOf(t.driverId) || {}, p = d.pay || {}, over = Math.round(+p.over || 0), s = t.saved ? +t.saved.stops : t.vals.stops; return SW.can("money") && +p.overAmt > 0 && p.basis !== "stop" && s != null && s > over ? s - over : 0; };

  /* confirming a trip's report: one save (a double tap saves once), kept as typed when it fails */
  function validate(d, t) {
    const e = {}, s = num(d.stops), f = num(d.fuel);
    if (s == null || Math.round(s) !== s || s > 300) e.stops = T(d.stops) ? "Type the stops as a whole number, like 9." : "Type the stops " + firstOf(t.driverId) + " completed.";
    if (f == null || f > 5000 || !/^\$?\d+(\.\d{1,2})?$/.test(T(d.fuel).replace(/,/g, ""))) e.fuel = T(d.fuel) ? "Type the fuel as an amount, like 96.00." : "Type the fuel, or 0 if " + firstOf(t.driverId) + " bought none.";
    return e;
  }
  function confirmTrip(key) {
    const w = ws(), g = groupNow(), day = dayNow(w, g), m = dayModel(w, g, day), t = m.trips.find(x => x.key === key); if (!t) return;
    const d = draftOf(t); if (d.busy) return;
    const e = validate(d, t); d.err = e;
    if (Object.keys(e).length) { SW.set({}); const f = document.getElementById("rv_" + Object.keys(e)[0]); if (f) f.focus(); SW.say(e[Object.keys(e)[0]]); return; }
    const odo = odoOf(w, t.truckId, day, d.odo), now = SW.now(), prev = t.saved;
    const stops = Math.round(num(d.stops)), fuel = Math.round(num(d.fuel) * 100) / 100;
    /* corrections: each value changed from what it was (the saved report's, else the driver's text), with who, when and why */
    const corrections = (prev && Array.isArray(prev.corrections) ? prev.corrections.slice() : []);
    [["stops", stops], ["fuel", fuel]].forEach(([k, v]) => { const base = prev ? +prev[k] : t.texted[k]; if (base != null && Math.abs(+base - v) > 0.005) corrections.push({ field: k, from: +base, to: v, by: me(), at: now, why: T(d.why) || (d.pick[k] === "picture" ? "The screenshot shows " + (k === "fuel" ? fuelText(v) : v) : "") }); });
    /* readings typed here: kept with the report (they belong to the truck) */
    const readings = (prev && Array.isArray(prev.readings) ? prev.readings.filter(x => !(x.truckId === t.truckId && d.odo[x.day] != null)) : []);
    Object.keys(d.odo).forEach(day2 => {
      const v = num(d.odo[day2]); if (v == null) return;
      const known = readingsOf(w, t.truckId).find(r => r.day === day2), mine = prev && (prev.readings || []).find(x => x.truckId === t.truckId && x.day === day2);
      if (known && known.v === Math.round(v) && !mine) return;   /* the same as the picture's or the tracker's: nothing to type */
      if (known && known.src !== "typed" && known.v !== Math.round(v)) corrections.push({ field: "reading", day: day2, from: known.v, to: Math.round(v), by: me(), at: now, why: T(d.why) });
      readings.push({ truckId: t.truckId, day: day2, v: Math.round(v), at: mine && mine.v === Math.round(v) ? mine.at : now, by: me(), driverId: day2 === day ? t.driverId : "" });
    });
    const src = { stops: srcOf(t, d, "stops") || "typed", fuel: srcOf(t, d, "fuel") || "typed" };
    const data = { gid: g.id, day, slotKey: t.key, storeId: t.storeId, truckId: t.truckId, driverId: t.driverId, replaced: t.replaced, planned: t.planned,
      stops, fuel, fuelAt: (prev && +prev.fuelAt) || (t.numbers ? t.numbers.at : now), miles: odo.miles, src,
      texted: { stops: t.texted.stops, fuel: t.texted.fuel, miles: t.texted.miles, ev: t.numbers ? t.numbers.id : "" },
      pics: t.pics.map(p => ({ ev: p.e.id, i: p.i, name: T(p.m.name), type: T(p.m.type) })), readings, corrections, confirmedBy: me(), confirmedAt: now };
    const done = () => {
      delete DRAFT[t.id];
      const msg = (m.prac ? "Practice: " : "") + first2(t) + "’s report confirmed" + (m.prac ? ". Nothing was saved." : "");
      SW.toast(msg); SW.say(msg); SW.backTo("more/review" + dq(day));
    };
    if (m.prac) { PRAC.reports[t.id] = Object.assign(data, { id: t.id, v: ((PRAC.reports[t.id] || {}).v | 0) + 1 }); PRAC.n++; done(); return; }
    const cur = (w.reports || {})[t.id] || null;
    d.busy = true; d.saveErr = null; SW.set({});
    SW.data.commit([{ coll: "dispatchReports", id: t.id, v: cur ? cur.v | 0 : 0, data }], d.mark).then(() => { d.busy = false; done(); }, err => {
      d.busy = false; const code = (err && err.code) || "";
      SW.fail("save report", err);
      d.saveErr = code === "stale" ? { stale: true } : { msg: WHY[code] || "Couldn’t save." };
      SW.set({}); SW.say(code === "stale" ? "Another phone confirmed this report first. Look again." : "Not saved. " + (WHY[code] || ""));
    });
  }
  const first2 = t => firstOf(t.driverId);

  /* the readings sheet: the truck's reading that day and the next one, from the check-in pictures, the tracker or typed */
  function odoSheet(key) {
    const w = ws(), g = groupNow(), day = dayNow(w, g), t = dayModel(w, g, day).trips.find(x => x.key === key); if (!t || !t.truckId) return;
    const d = draftOf(t), odo = odoOf(w, t.truckId, day, d.odo), today = SW.todayIn(g.tz);
    const nd = odo.next ? odo.next.day : nextRouteDay(w, g, t.truckId, day);
    const srcW = r => !r ? "" : r.draft ? "Typed here, not saved yet" : r.src === "picture" ? "From the check-in picture" : r.src === "typed" ? "Typed" : "From the tracker’s check-in";
    const fld = (id, d2, r, off) => `<label class="fld"><span class="fl">${esc(dayText(d2) + " reading")}</span><span class="ctl txt"><input class="in" id="${id}" type="text" inputmode="numeric" autocomplete="off" value="${esc(r ? fmtMiles(r.v) : "")}" placeholder="${off ? "After the check-in" : "Odometer"}"${off ? " disabled" : ""}${id === "rvo1" ? " data-first" : ""}></span><span class="fnote">${esc(off ? dayText(d2) + "’s check-in hasn’t come yet." : srcW(r) || "Not read yet: type it from the check-in picture")}</span></label>`;
    const nextOff = !nd || nd > today;
    SW.sheet.open({ title: "Truck " + t.unit + " readings", desc: "Miles are the next reading minus this one. Readings belong to the truck.",
      body: fld("rvo1", day, odo.start, false) + (nd ? fld("rvo2", nd, odo.next, nextOff) : `<p class="fnote">${esc("Truck " + t.unit + " has no route in the next two weeks.")}</p>`) + `<p class="sherr" id="rvoErr" role="alert" hidden></p>`,
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="use">Use these readings</button>`,
      onAct: act => {
        if (act !== "use") return;
        const a = T((document.getElementById("rvo1") || {}).value), b = nd && !nextOff ? T((document.getElementById("rvo2") || {}).value) : "";
        const va = a ? num(a) : null, vb = b ? num(b) : null, er = document.getElementById("rvoErr");
        const bad = msg => { if (er) { er.hidden = false; er.textContent = msg; } };
        if ((a && va == null) || (b && vb == null)) return bad("Type each reading as a whole number of miles, like 48,120.");
        if (va != null && vb != null && vb < va) return bad("The " + dayText(nd) + " reading is lower than " + dayText(day) + "’s. Check both pictures.");
        if (va != null && (!odo.start || odo.start.v !== va)) d.odo[day] = String(Math.round(va)); else delete d.odo[day];
        if (nd && vb != null && (!odo.next || odo.next.v !== vb || odo.next.day !== nd)) d.odo[nd] = String(Math.round(vb)); else if (nd) delete d.odo[nd];
        SW.sheet.close(); SW.set({}); SW.say("Readings changed. Confirm the report to keep them.");
      } });
  }

  /* the original picture, large, with who and when beside it (a sheet over the page, so nothing typed is lost) */
  function picSheet(evId, i) {
    const w = ws(), e = (w.events || []).concat(SW.practice.events || []).find(x => x.id === evId); if (!e) return;
    const m = ((e.media || []).filter(Boolean))[i | 0]; if (!m) return;
    const g = groupNow(), tz = g ? g.tz : SW.deviceTz(), url = mediaUrl(m);
    SW.sheet.open({ title: mediaName(m), desc: [nameOf(e.driverId), dayText(SW.dayAt(e.at, tz)) + ", " + clockAt(e.at, tz)].join(" · "),
      body: url ? `<figure class="rvbig"><img src="${esc(url)}" alt="${esc(mediaName(m) + " " + mediaWord(m).toLowerCase() + " from " + nameOf(e.driverId))}"></figure>`
        : ui().notice("gray", "image", "The picture isn’t on this phone", "Pictures open here once live texting keeps them. " + firstOf(e.driverId) + "’s words are in the conversation."),
      actions: `<button class="btn second h48" type="button" data-sheet="close" data-first style="flex:1 1 auto">Close</button>` });
  }

  /* ---------- Screen 36: Approve tracker sync ---------- */
  const CHECKED = {}, KEEP = {}, ACT = {};
  function approveModel(w, g, day) {
    const m = dayModel(w, g, day), locked = lockedWeek(w, day);
    const marks = m.trips.map(t => ({ t, mk: handMark(w, g, t) })).filter(x => x.mk);
    /* when the duplicate check last ran: again whenever the tracker's records for the day change */
    const sig = JSON.stringify([locked, marks.map(x => [x.t.key, x.mk])]), k = dayId(g.id, day);
    if (!CHECKED[k] || CHECKED[k].sig !== sig) CHECKED[k] = { sig, at: SW.now() };
    const unconfirmed = m.trips.filter(t => !t.saved);
    const keep = KEEP[k] = KEEP[k] || {};
    /* a mark the same as Dispatch's: one copy either way, nothing to choose */
    marks.forEach(x => { const same = x.mk.st === "done" && x.t.saved && x.mk.stops === +x.t.saved.stops && x.mk.fuel != null && Math.abs(x.mk.fuel - +x.t.saved.fuel) < 0.005; x.same = same; if (same) keep[x.t.key] = "dispatch"; });
    const unchosen = marks.filter(x => !keep[x.t.key]);
    return { m, locked, marks, checkedAt: CHECKED[k].at, unconfirmed, keep, unchosen };
  }
  function pageApprove() {
    const w = ws(), nr = notReady(w, "Approve update"); if (nr) return nr;
    const g = groupNow(), day = dayNow(w, g), A = approveModel(w, g, day), m = A.m, back = "more/review" + dq(day);
    const top = { title: "Approve update", sub: dayText(day) + " / " + (SW.role() === "owner" ? "Owner review" : "Review"), subHtml: subHtml(g, day, SW.role() === "owner" ? "Owner review" : "Review"), back, tile: { act: "rv-shield", icon: "shield", label: "Who can approve, and what approving changes" } };
    if (closedDay(w, g, day, m)) return frame(top, (m.prac ? simBand() : "") + offDay(w, g, day, m));
    const n = m.trips.length, miles = m.trips.filter(t => t.odo.miles != null), waiting = n - miles.length;
    const fuel = m.trips.reduce((a, t) => a + (t.vals.fuel != null ? +t.vals.fuel : 0), 0), stops = m.trips.reduce((a, t) => a + (t.vals.stops != null ? +t.vals.stops : 0), 0);
    const pics = m.trips.reduce((a, t) => a + t.pics.length, 0), sbN = standbyPaid(w, m).length, xs = m.trips.reduce((a, t) => a + extraStops(w, t), 0);
    const flow = `<div class="card rvflow"><span class="rvfl"><span class="gtile blue">${I("sunrise")}</span><span class="tx"><span class="t1">Dispatch</span><span class="t2">${esc(SW.plural(n, "report"))}</span></span></span>${I("arrow", "rvar")}<span class="rvfl"><span class="gtile green">${I("grid")}</span><span class="tx"><span class="t1">Tracker</span><span class="t2">3 views</span></span></span></div>`;
    const row = (act, tint, icon, t1, t2) => `<button class="lrow rvch" type="button" data-rv="${act}"><span class="itile tint-${tint}">${I(icon)}</span><span class="txt"><span class="t1" style="display:block">${esc(t1)}</span><span class="t2" style="display:block">${esc(t2)}</span></span>${I("right", "go")}</button>`;
    const milesW = miles.length ? fmtMiles(miles.reduce((a, t) => a + t.odo.miles, 0)) + (waiting ? " miles so far" : " miles") : "miles still to come";
    const list = `<div class="card rvwill">${row("pv-today", "blue", "sunrise", "Today", SW.plural(n, "route") + ", " + milesW + " and " + fuelText(fuel) + " in fuel")}${row("pv-week", "violet", "calendar", "Week", SW.plural(pics, "screenshot") + " and " + SW.plural(stops, "stop"))}${row("pv-pay", "green", "cash", "Driver pay", payLine(n, xs, sbN))}</div>`;
    /* the duplicate check: what the tracker already has for these routes, both shown, and which to keep */
    let dup;
    if (A.locked) dup = ui().notice("red", "lock", "The week of " + dayText(mondayOf(day)) + " is locked in the tracker", "The tracker won’t change a locked week. Unlock it in the tracker first.");
    else if (!byT(w, "route").length) dup = ui().notice("gray", "shield", "The tracker checks for duplicates", "It adds each route once, and a second approval updates the same day. No payouts will be sent.");
    else if (A.marks.length) dup = ui().notice("amber", "alert", A.marks.length === 1 ? "The tracker already has " + firstOf(A.marks[0].t.driverId) + "’s route" : "The tracker already has " + SW.plural(A.marks.length, "of these routes", "of these routes"), "Marked there by hand. Choose which to keep: the tracker keeps one copy.", `<div class="rvdups">${A.marks.map(x => dupRow(w, x, A.keep)).join("")}</div>`);
    else dup = ui().notice("green", "shield", "No duplicate records found", "A second approval will update the same day. No payouts will be sent.");
    const s = syncOf(w, m), changed = s ? s.changed : [];
    const why = A.unconfirmed.length ? "Confirm " + (A.unconfirmed.length > 2 ? A.unconfirmed.length + " reports" : and(A.unconfirmed.map(t => firstOf(t.driverId) + "’s")) + (A.unconfirmed.length === 1 ? " report" : " reports")) + " first."
      : A.locked ? "Unlock the week in the tracker first." : A.unchosen.length ? "Choose which to keep for " + and(A.unchosen.map(x => firstOf(x.t.driverId) + "’s route")) + "." : "";
    const approved = !!handoffOf(w, g, day), again = approved && (changed.length || (s && (s.choose || s.k === "conf")));
    const busy = !!(ACT[dayId(g.id, day)] || {}).busy, err = (ACT[dayId(g.id, day)] || {}).err;
    const errNote = err ? (err.stale ? ui().notice("amber", "alert", "Another phone approved this day first", "Look again before you approve.", `<button class="textbtn left" type="button" data-rv="look-ap">Look again</button>`) : ui().notice("red", "alert", "Not approved", err.msg + " Nothing went to the tracker: try again.")) : "";
    const body = `${m.prac ? simBand() : ""}${syncNotice(s, day)}${errNote ? `<div class="rvtop">${errNote}</div>` : ""}${flow}
${ui().sec("What will change", "", "")}
${list}
<div class="rvdup">${dup}</div>
<p class="helper rvchk">${esc("Last checked at " + clockAt(A.checkedAt, g.tz))}</p>
${why ? `<p class="helper rvwhy" id="rvWhy">${esc(why)}</p>` : waiting && !approved ? `<p class="helper rvwhy">${esc(SW.plural(waiting, "trip") + "’s miles still wait for the next reading: approve again once they’re in.")}</p>` : ""}`;
    let action;
    if (approved && !again && !why) action = `<a class="btn second" href="${esc(trackerAt("today", day))}" target="_blank" rel="noopener">${I("link")}<span>Open the day in the tracker</span></a>`;
    else action = `<button class="btn primary${busy ? " busy" : ""}" type="button" data-rv="approve"${why || busy ? " disabled" : ""}${why ? ' aria-describedby="rvWhy"' : ""}${busy ? ' aria-busy="true"' : ""}>${I("check")}<span>${again ? "Approve again" : "Approve and sync"}</span></button>`;
    return frame(top, body, action);
  }
  const payLine = (n, xs, sb) => [SW.plural(n, "route"), xs ? SW.plural(xs, "extra stop") : "", sb ? SW.plural(sb, "standby", "standbys") : ""].filter(Boolean).reduce((s, x, i, a) => s + (i === 0 ? "" : i === a.length - 1 ? " and " : ", ") + x, "");
  /* the standby records that earn standby pay: everyone who stood by, except who said OUT, and an activated backup only when the
     group's backups keep it (Shared backups); without the money power, everyone who stood by */
  function standbyPaid(w, m) {
    const p = SW.can("money") ? (w.pay || {})[m.g.id] : null, keep = !p || p.keep !== false;
    return m.standby.filter(b => b.state !== "out" && (b.state !== "activated" || keep));
  }
  function dupRow(w, x, keep) {
    const t = x.t, k = keep[t.key] || "", mine = t.saved ? markWords({ st: "done", stops: +t.saved.stops, fuel: +t.saved.fuel }) : "Not confirmed yet";
    if (x.same) return `<div class="rvdupr"><p class="rvdn">${esc(firstOf(t.driverId) + " · " + t.store)}</p><p class="rvdv">${esc("Marked the same way in the tracker: " + markWords(x.mk) + ". Approving keeps one copy.")}</p></div>`;
    const opt = (v, label, words) => `<button class="rvopt" type="button" role="radio" aria-checked="${k === v}" data-rv="keep" data-key="${esc(t.key)}" data-v="${v}"><span class="rvo1">${esc(label)}</span><span class="rvo2">${esc(words)}</span></button>`;
    return `<div class="rvdupr"><p class="rvdn">${esc(firstOf(t.driverId) + " · " + t.store)}</p><div class="rvopts" role="radiogroup" aria-label="${esc("Which to keep for " + firstOf(t.driverId) + "’s route")}">${opt("tracker", "Keep the tracker’s", markWords(x.mk))}${opt("dispatch", "Use Dispatch’s", mine)}</div></div>`;
  }
  function approve() {
    const w = ws(), g = groupNow(), day = dayNow(w, g), A = approveModel(w, g, day), m = A.m, k = dayId(g.id, day);
    const act = ACT[k] = ACT[k] || {};
    if (act.busy || A.unconfirmed.length || A.locked || A.unchosen.length || !m.trips.length) return;
    const trips = m.trips.map(t => tripOut(w, t, (A.marks.some(x => x.t.key === t.key) && A.keep[t.key]) || "")), standby = standbyOut(m);
    const cur = handoffOf(w, g, day), sig = JSON.stringify([trips, standby]);
    if (act.sig !== sig || !act.mark) Object.assign(act, { sig, mark: SW.newId("m"), at: SW.now() });   /* a second tap, or a retry after a failure, saves the same thing once */
    const data = { gid: g.id, day, group: g.name, trips, standby, approvedBy: me(), approvedAt: act.at, retry: cur ? cur.retry | 0 : 0 };
    if (m.prac) { PRAC.handoffs[k] = Object.assign(data, { id: k, v: ((PRAC.handoffs[k] || {}).v | 0) + 1 }); PRAC.n++; SW.set({}); const msg = "Practice: this is what would go to the tracker. Nothing was saved or sent."; SW.toast(msg); SW.say(msg); return; }
    act.busy = true; act.err = null; SW.set({});
    SW.data.commit([{ coll: "dispatchHandoffs", id: k, v: cur ? cur.v | 0 : 0, data }], act.mark).then(() => {
      act.busy = false; act.mark = ""; SW.set({});
      const msg = "Approved. The tracker adds " + dayText(day) + " the next time it’s open."; SW.toast(msg); SW.say(msg);
    }, err => {
      act.busy = false; const code = (err && err.code) || ""; SW.fail("save approval", err);
      act.err = code === "stale" ? { stale: true } : { msg: WHY[code] || "Couldn’t save the approval." }; if (code === "stale") act.mark = "";
      SW.set({}); SW.say(code === "stale" ? "Another phone approved this day first. Look again." : "Not approved. " + (WHY[code] || ""));
    });
  }
  /* Try the rest again: the same approval, with its retry counted up, so the tracker tries what failed or waited */
  let retrying = false;
  function retry() {
    const w = ws(), g = groupNow(), day = dayNow(w, g), cur = handoffOf(w, g, day); if (!cur || retrying) return;
    const keep = {}; Object.keys(cur).forEach(x => { if (["id", "v", "mark", "by", "updated"].indexOf(x) < 0) keep[x] = cur[x]; });
    retrying = true; SW.set({});
    SW.data.commit([{ coll: "dispatchHandoffs", id: dayId(g.id, day), v: cur.v | 0, data: Object.assign(keep, { retry: (cur.retry | 0) + 1 }) }], SW.newId("m")).then(() => {
      retrying = false; SW.set({}); const msg = "The tracker tries the rest the next time it’s open."; SW.toast(msg); SW.say(msg);
    }, err => { retrying = false; SW.set({}); SW.fail("save retry", err, err && err.code === "stale" ? "It changed on another phone. Look again." : "Couldn’t ask the tracker to try again. Check the connection."); });
  }

  /* the three previews: what approving changes in the tracker's Today, Week and Driver pay */
  const sheetRows = rows => `<div class="card rvsheet">${rows.join("")}</div>`;
  const kv = (lead, t1, t2, right) => `<div class="lrow l64">${lead}<span class="txt"><span class="t1" style="display:block">${esc(t1)}</span><span class="t2" style="display:block">${esc(t2)}</span></span>${right ? `<span class="state rvamt">${esc(right)}</span>` : ""}</div>`;
  function previewSheet(which) {
    const w = ws(), g = groupNow(), day = dayNow(w, g), m = dayModel(w, g, day); if (!m.trips.length) return;
    const close = `<button class="btn second h48" type="button" data-sheet="close" data-first style="flex:1 1 auto">Close</button>`;
    if (which === "today") {
      const rows = m.trips.map(t => kv(avOf(t.driverId), nameOf(t.driverId), [t.store, "Truck " + (t.unit || "not set"), t.replaced ? "for " + firstOf(t.replaced) : ""].filter(Boolean).join(" · "),
        [t.odo.miles != null ? fmtMiles(t.odo.miles) + " mi" : "miles waiting", t.vals.fuel != null ? fuelText(+t.vals.fuel) : "– fuel"].join(" · ")));
      const open = m.open.map(s => kv(`<span class="itile tint-gray">${I("truck")}</span>`, SW.storeShort(s.store.s, w.stores), "No driver in Dispatch: nothing goes to the tracker", ""));
      SW.sheet.open({ title: "Today in the tracker", desc: "Each route is marked done on " + dayText(day) + " with its stops and fuel. A backup who drove is marked as covering. The truck’s readings go in its mileage history.", body: sheetRows(rows.concat(open)), actions: close });
    } else if (which === "week") {
      const rows = m.trips.map(t => kv(`<span class="itile tint-violet">${I("calendar")}</span>`, t.store + " · " + SW.plural(t.vals.stops != null ? +t.vals.stops : 0, "stop"), SW.plural(t.pics.length, "screenshot") + " · " + nameOf(t.driverId), ""));
      SW.sheet.open({ title: "The week in the tracker", desc: "The week’s routes and stops count " + dayText(day) + " once. Approving again updates the same day: no second trip is made.", body: sheetRows(rows), actions: close });
    } else {
      const money = SW.can("money"), p = money ? (w.pay || {})[g.id] : null, amt = p && p.standby != null && p.standby !== "" && isFinite(+p.standby) ? +p.standby : null, paid = standbyPaid(w, m);
      const people = [];
      m.trips.forEach(t => { const x = extraStops(w, t), sb = paid.find(b => b.driverId === t.driverId), base = money ? payOf(w, t, x) : null;
        people.push({ id: t.driverId, line: ["Truck " + (t.unit || "not set"), x ? SW.plural(x, "extra stop") : "", sb ? "standby" : ""].filter(Boolean).join(" + "), pay: base == null || (sb && amt == null) ? null : base + (sb ? amt : 0) }); });
      paid.filter(b => !m.trips.some(t => t.driverId === b.driverId)).forEach(b => people.push({ id: b.driverId, line: "Standby only", pay: money && amt != null ? amt : null }));
      const rows = people.map(x => kv(avOf(x.id), nameOf(x.id), x.line, x.pay != null && !isNaN(x.pay) ? SW.moneyShort(x.pay) : money ? "In the tracker" : ""));
      const known = people.every(x => x.pay != null && !isNaN(x.pay)), tot = known ? people.reduce((a, x) => a + x.pay, 0) : null;
      const desc = [SW.plural(people.length, "earner") + " for " + SW.plural(m.trips.length, "route") + ".", money && amt == null && paid.length ? "No standby pay is set for " + g.name + ", so the tracker adds none." : "", money ? (known ? "About " + SW.moneyShort(tot) + ", worked out from the tracker’s pay rates." : "The tracker works out each driver’s pay with its own rates.") : "Pay amounts show only to people who may see money.", "Approving isn’t paying: drivers are marked paid in the tracker."].filter(Boolean).join(" ");
      SW.sheet.open({ title: "Driver pay in the tracker", desc, body: sheetRows(rows), actions: `${money ? `<a class="btn second h48" href="${esc(trackerAt("pay", day))}" target="_blank" rel="noopener" data-sheet="close">Open Driver pay</a>` : ""}${close}` });
    }
  }
  /* a driver's pay for one trip as the tracker counts it, when the pay rule is that simple (per day or per route, plus stops over a
     number); null when the tracker must work it out (per stop, hour, mile, week) */
  function payOf(w, t, extra) {
    const d = driverOf(t.driverId) || {}, p = d.pay || {}, rate = +p.rate || 0, basis = p.basis || "day";
    if (!rate || (basis !== "day" && basis !== "route")) return null;
    return rate + (extra && +p.overAmt > 0 ? extra * +p.overAmt : 0);
  }
  function shieldSheet() {
    const w = ws(), g = groupNow(), day = dayNow(w, g);
    SW.sheet.open({ title: "Approving " + dayText(day), desc: "Who can approve, and what it changes.",
      body: `<ul class="rulelist"><li>${esc("People with the Approve power (Team access) can approve a day. You’re signed in as the " + (SW.role() === "owner" ? "owner" : "approver") + ".")}</li><li>Approving sends the checked reports to the tracker’s Today, Week and Driver pay. The tracker puts them in with its own rates the next time it’s open.</li><li>It doesn’t pay anyone and doesn’t text anyone. A second approval updates the same day: nothing is counted twice.</li></ul>`,
      actions: `<button class="btn second h48" type="button" data-sheet="close" data-first style="flex:1 1 auto">Close</button>` });
  }

  /* ---------- the day's standby records (from 34's card) ---------- */
  function pageStandby() {
    const w = ws(), nr = notReady(w, "Standby records"); if (nr) return nr;
    const g = groupNow(), day = dayNow(w, g), m = dayModel(w, g, day), back = "more/review" + dq(day), tz = g.tz;
    const money = SW.can("money"), p = money ? (w.pay || {})[g.id] : null, amt = p && p.standby != null && p.standby !== "" && isFinite(+p.standby) ? +p.standby : null, keep = !p || p.keep !== false;
    const rows = m.standby.map(b => {
      const line = b.state === "activated" ? "Activated · Truck " + (b.unit || "?") + " at " + b.store + (b.at ? ", accepted " + clockAt(b.at, tz) : "")
        : b.state === "released" ? "Released" + (b.at ? " at " + clockAt(b.at, tz) : "") : b.state === "out" ? "Not available that day" : "On standby all day, not released";
      const pay = !money || amt == null ? "" : b.state === "out" || (b.state === "activated" && !keep) ? "None" : SW.moneyShort(amt);
      return kv(avOf(b.driverId, "a36"), nameOf(b.driverId), line, pay);
    }).join("");
    const words = !money ? "Standby pay goes to the tracker’s Driver pay as its own line when the day is approved."
      : amt == null ? "No standby pay is set for " + g.name + " (Groups › " + g.name + " › Backup settings), so the tracker adds none."
      : SW.moneyShort(amt) + " each, from " + g.name + "’s backup settings" + (keep ? ". A backup who drives keeps it, plus route pay." : ". A backup who drives gets route pay instead.") + " It goes to the tracker’s Driver pay as its own line.";
    const body = `${m.prac ? simBand() : ""}<div class="card rvsbl">${rows || `<div class="pad empty-card"><p>${esc("Nobody was on standby for " + g.name + " that day.")}</p></div>`}</div><p class="helper rvsbw">${esc(words)}</p>`;
    return frame({ title: "Standby records", sub: dayText(day) + " / " + g.name, subHtml: subHtml(g, day), back }, body, `<a class="btn second" href="#/morning${day === SW.todayIn(g.tz) ? "" : "?day=" + esc(day)}">${I("sunrise")}<span>Open Morning</span></a>`);
  }

  /* ---------- the day's pictures (from 34's "5 screenshots") ---------- */
  function pagePictures() {
    const w = ws(), nr = notReady(w, "Screenshots"); if (nr) return nr;
    const g = groupNow(), day = dayNow(w, g), m = dayModel(w, g, day), back = "more/review" + dq(day), tz = g.tz;
    const n = m.trips.reduce((a, t) => a + t.pics.length, 0);
    const blocks = m.trips.map(t => `<section class="rvpics" aria-label="${esc(nameOf(t.driverId) + ", " + t.store)}"><h3 class="rvph">${esc(nameOf(t.driverId))}<span>${esc(" · " + t.store + " · " + (t.unit || "no truck"))}</span></h3>
${t.pics.length ? t.pics.map(p => { const url = mediaUrl(p.m); return `<button class="card rvtile" type="button" data-rv="pic" data-ev="${esc(p.e.id)}" data-i="${p.i}" aria-label="${esc("Open " + mediaName(p.m) + " from " + clockAt(p.e.at, tz))}">${url ? `<span class="rvth"><img src="${esc(url)}" alt=""></span>` : `<span class="rvth ph">${I("image")}</span>`}<span class="tx"><span class="t1">${esc(mediaName(p.m))}</span><span class="t2">${esc(mediaWord(p.m) + " · " + clockAt(p.e.at, tz) + (url ? "" : " · not on this phone yet"))}</span></span>${I("right", "go")}</button>`; }).join("")
  : `<p class="fnote rvnone">${esc(t.rep ? "No screenshot came with the report." : t.canText ? "No report yet." : firstOf(t.driverId) + " isn’t on texts.")}</p>`}</section>`).join("");
    return frame({ title: "Screenshots", sub: dayText(day) + " / " + SW.plural(n, "screenshot"), subHtml: subHtml(g, day, SW.plural(n, "screenshot")), back }, (m.prac ? simBand() : "") + blocks);
  }

  /* ---------- the day's choice: the last week, each with where it stands ---------- */
  function dayWords(w, g, day) {
    const today = SW.todayIn(g.tz);
    if (day === today && !handoffOf(w, g, day)) return runs(w, g, day) ? ["Today", ""] : ["Off", ""];
    if (firstDay(g) && day < firstDay(g)) return ["Before Dispatch", ""];
    if (!runs(w, g, day)) return ["Off", ""];
    if (!workDay(w, g, day)) return ["No trips", ""];
    const s = syncOf(w, dayModel(w, g, day));
    if (!s) return ["Not approved", "amber"];
    return [{ wait: "Approved, waiting for the tracker", synced: "Synced", part: "Partly synced", conf: "Waiting for your choice", locked: "Locked in the tracker", prac: "Practice" }[s.k] || "Approved", { synced: "green", part: "amber", conf: "amber", locked: "red" }[s.k] || ""];
  }
  function daysSheet() {
    const w = ws(), g = groupNow(), cur = dayNow(w, g), today = SW.todayIn(g.tz), rows = [];
    for (let i = 0; i <= 7; i++) { const d = SW.addDays(today, -i), [words, tone] = dayWords(w, g, d);
      rows.push(`<button class="rrow" type="button" role="radio" aria-checked="${d === cur}" data-sheet-act="${d}"${d === cur ? " data-first" : ""}><span>${esc(dayText(d))}<span class="rsub${tone ? " " + tone : ""}">${esc(words)}</span></span>${d === cur ? I("check") : ""}</button>`); }
    SW.sheet.open({ title: "Pick a day", desc: g.name + "’s last week. A day is normally reviewed the next morning, once its trucks’ readings are in.",
      body: `<div class="card radios rvdays" role="radiogroup" aria-label="Day">${rows.join("")}</div>`,
      onAct: d => { SW.sheet.close(true); SW.go("more/review" + location.hash.split("?")[0].replace(/^#\/more\/review/, "").replace(/^\/?$/, "") + dq(d)); SW.say("Showing " + dayLong(d)); } });
  }

  /* ---------- addresses ---------- */
  SW.reviewView = r => {
    const a = r[2], b = r[3];
    if (a === "trip" && b) return ["review/trip/" + b, () => pageTrip(b)];
    if (a === "approve") return ["review/approve", pageApprove];
    if (a === "standby") return ["review/standby", pageStandby];
    if (a === "pictures") return ["review/pictures", pagePictures];
    return ["review", pageDay];
  };
  const oldTitle = SW.pageTitle;
  SW.pageTitle = key => (key === "review" ? "Review the day" : key.indexOf("review/trip/") === 0 ? "Verify route" : key === "review/approve" ? "Approve update" : key === "review/standby" ? "Standby records" : key === "review/pictures" ? "Screenshots" : oldTitle ? oldTitle(key) : "");
  /* More's row (screen 42): for people who approve */
  SW.moreRows = SW.moreRows || {};
  SW.moreRows.review = () => (SW.can("approve") ? SW.lrow({ href: "#/more/review", tint: "tint-green", icon: "doc", t1: "Review the day", t2: "Approve reports for the tracker", cls: "r63" }) : "");

  /* ---------- taps and typing ---------- */
  const inApp = el => !!el && document.getElementById("app").contains(el);
  document.addEventListener("click", e => {
    const tile = e.target.closest("[data-g='rv-shield']"); if (tile && inApp(tile)) { shieldSheet(); return; }
    const b = e.target.closest("[data-rv]"); if (!b || !inApp(b)) return;
    const act = b.dataset.rv, r = SW.route();
    if (act === "days") { daysSheet(); return; }
    if (act === "pic") { picSheet(b.dataset.ev, +b.dataset.i || 0); return; }
    if (act === "odo") { odoSheet(r[3]); return; }
    if (act === "confirm") { if (!b.disabled) confirmTrip(b.dataset.key); return; }
    if (act === "use") {   /* the screenshot's number, chosen over the text */
      const w = ws(), g = groupNow(), day = dayNow(w, g), t = dayModel(w, g, day).trips.find(x => x.key === r[3]); if (!t) return;
      const d = draftOf(t), k = b.dataset.k; d[k] = k === "fuel" ? (+b.dataset.v).toFixed(2) : String(+b.dataset.v); d.pick[k] = "picture"; delete d.err[k]; SW.set({}); SW.say("Using the screenshot’s " + (k === "fuel" ? "fuel" : "stops")); return;
    }
    if (act === "look") { const w = ws(), g = groupNow(), day = dayNow(w, g), t = dayModel(w, g, day).trips.find(x => x.key === r[3]); if (t) delete DRAFT[t.id]; SW.set({}); SW.say("Showing the latest report"); return; }
    if (act === "approve") { if (!b.disabled) approve(); return; }
    if (act === "look-ap") { const w = ws(), g = groupNow(); delete ACT[dayId(g.id, dayNow(w, g))]; SW.set({}); return; }
    if (act === "keep") { const w = ws(), g = groupNow(), k = dayId(g.id, dayNow(w, g)); KEEP[k] = KEEP[k] || {}; KEEP[k][b.dataset.key] = b.dataset.v; SW.set({}); SW.say(b.dataset.v === "tracker" ? "Keeping the tracker’s mark" : "Using Dispatch’s report"); return; }
    if (act === "retry") { retry(); return; }
    if (act.indexOf("pv-") === 0) { previewSheet(act.slice(3)); return; }
  });
  /* typing: kept as it's typed, and only the parts that follow it are drawn again in place (the keyboard stays put) */
  document.addEventListener("input", e => {
    const el = e.target; if (!el || !el.dataset || !el.dataset.rvf || !inApp(el)) return;
    const w = ws(), g = groupNow(), day = dayNow(w, g), t = dayModel(w, g, day).trips.find(x => x.key === SW.route()[3]); if (!t) return;
    const d = draftOf(t), k = el.dataset.rvf; d[k] = el.value;
    if (k !== "why") { delete d.pick[k]; if (d.err) delete d.err[k]; d.mark = SW.newId("m"); patchTrip(); }
  });
  /* the fuel reads back as an amount when its box is left (written into the box itself: drawing the page again here would swallow the
     tap that left the box) */
  document.addEventListener("focusout", e => {
    const el = e.target; if (!el || el.id !== "rv_fuel" || !inApp(el)) return;
    const v = num(el.value); if (v != null) el.value = "$" + v.toFixed(2);
  });
})(window.SW);
