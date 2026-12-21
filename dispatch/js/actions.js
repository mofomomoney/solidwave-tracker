/* SolidWave Dispatch v2 (Dec 20, 2026): what each driver's day says, each route's state, and the Action items, read from the texting
   helper's records (textdays, textlog, the offers, the texts that couldn't go) and the schedule. The Morning board, the texts bubble and
   its pop-up, the Inbox and a driver's page all read these, so they count and word things the same way. Nothing here draws a page or
   texts anyone; the saves are texting.js's.

   SW.driverDay(ws, driverId, day)  one driver's day: { state, label, tone, line, works, role, morningAt, inAt, notWorkingAt, lateAt,
                                    comingBackAt, accident, needFuel, fuel, odo, unread, forwarded, failed, out, capped, next, upcoming… }
   SW.routesOn(ws, day)             every route that day across the stores: { key, gid, slotKey, sid, name ("Maya’s route"), driverId (who
                                    drives it now, "" when nobody), regularId, cover, outBy, pending (an offer waiting), state, label, tone }
   SW.actionItems(ws, o)            the Action items, urgent first, then oldest: { id, driverId, name, kind, tone, label, at, store, truck,
                                    what: { text } | { picture: { fileId, read } }, buttons: [{ label, act, main, long }], urgent, done }
                                    (o.all: the done ones too, after; o.day: one day; o.driverId: one driver)
   SW.historyFor(ws, driverId, day) what was done, as a conversation shows it: [{ at, text, tone, kind, where, by }], oldest first
   SW.doAction(ws, item, act, extra) runs a button: Promise of { done: true } once saved, or { open: what the page shows next } */
"use strict";
(function (SW) {
  const T = s => String(s == null ? "" : s).trim();
  const WS = ws => ws || SW.state.ws || {};
  const plain = x => !!x && typeof x === "object" && !Array.isArray(x);
  const me = () => (SW.state.user || {}).uid || "";
  const driverOf = (w, id) => (w.drivers || []).find(d => d && d.id === id) || null;
  const storeOf = (w, sid) => (w.stores || []).find(s => s && s.id === sid) || null;
  const firstOf = (w, id) => SW.first((driverOf(w, id) || {}).name) || "The driver";
  const uniq = list => [...new Set(list)];
  /* "4:22" in the morning, "7:05 PM" after noon, on a driver's clock */
  SW.tm = (ms, tz) => { if (!(+ms > 0)) return ""; const m = SW.minsAt(+ms, tz || SW.deviceTz() || "America/New_York"); return m < 720 ? SW.clockShort(m) : SW.clockOf(m); };
  const hm = t => { const n = SW.mins(t); return n == null ? "" : n < 720 ? SW.clockShort(n) : SW.clockOf(n); };
  const miles = n => Math.round(+n || 0).toLocaleString("en-US");
  const memo = new WeakMap();
  const cached = (w, key, f) => { if (!w || typeof w !== "object") return f(); let m = memo.get(w); if (!m) { m = {}; memo.set(w, m); } if (!(key in m)) m[key] = f(); return m[key]; };

  /* every text both ways, by driver, oldest first (the helper's textlog; practice's while it runs) */
  SW.textlogIndex = (ws, o) => {
    const w = WS(ws), prac = !(o && o.real) && SW.inPractice();
    return cached(w, "log|" + (prac ? "p" + SW.practiceRev() : "r"), () => {
      const L = SW.textSrc(w, o).textlog || {}, by = {};
      Object.keys(L).forEach(k => { const e = L[k]; if (!plain(e) || !e.driverId || !(+e.at > 0)) return; (by[e.driverId] = by[e.driverId] || []).push(Object.assign({ id: k }, e)); });
      Object.keys(by).forEach(k => by[k].sort((a, b) => a.at - b.at || String(a.id).localeCompare(String(b.id))));
      return by;
    });
  };
  /* one driver's texts that day */
  SW.textlogFor = (ws, driverId, day, o) => { const w = WS(ws), tz = SW.driverTz(w, driverId); return (SW.textlogIndex(w, o)[driverId] || []).filter(e => !day || SW.dayAt(+e.at, tz) === day); };
  /* their words at a moment (the text that set a flag), else "" */
  const wordsAt = (log, at) => { const e = log.filter(x => x.dir === "in" && T(x.body) && Math.abs(+x.at - at) <= 120000).sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0]; return e ? T(e.body) : ""; };
  const KIND_WORDS = { morning: "Morning text", reminder: "Reminder", reply: "Answer", offer: "Route offer", tell: "Text", covered: "Text", "": "Text" };

  /* the texts to them that day that couldn't go, newest last, and whether a later text got through (then it's not a problem now) */
  function failsOf(w, src, driverId, day, log) {
    const d = driverOf(w, driverId), phone = SW.e164(d && d.phone), tz = SW.driverTz(w, driverId), out = [];
    log.forEach(e => { if (e.dir === "out" && e.kind === "fail") out.push({ at: +e.at, why: T(e.why), code: e.code || "", body: T(e.body), kind: "" }); });
    (src.fails || []).forEach(f => {
      if (!plain(f) || !phone || SW.e164(f.to) !== phone || !(+f.at > 0) || SW.dayAt(+f.at, tz) !== day) return;
      const x = out.find(y => Math.abs(y.at - +f.at) < 10000);
      if (x) { x.kind = x.kind || T(f.kind); x.why = x.why || T(f.why); } else out.push({ at: +f.at, why: T(f.why), code: f.code || "", body: "", kind: T(f.kind) });
    });
    const sn = SW.sendNowOf(w, driverId, day);
    if (sn && sn.failed) out.push({ at: +sn.failedAt || +sn.at || 0, why: SW.failedWhy(sn), code: "", body: "", kind: "morning", manual: true });
    return out.sort((a, b) => a.at - b.at);
  }
  /* why a send-now request didn't go (the helper writes failed: true, its words, or { why }) */
  SW.failedWhy = r => (!r || !r.failed ? "" : typeof r.failed === "string" ? T(r.failed) : T((plain(r.failed) && r.failed.why) || r.why));

  /* ---------- one driver's day ---------- */
  const LOOK = {
    accident: ["red", "May have had an accident"], notWorking: ["red", "Not working"], comingBack: ["amber", "Coming after all"], checkedIn: ["green", "Checked in"],
    covered: ["grey", "Off today"], timeOff: ["amber", "Time off"], off: ["amber", "Off"], noRoutes: ["grey", "No routes today"], closed: ["grey", "Store closed"],
    wontRun: ["grey", "Route won’t run"], backup: ["violet", "Backup"], notInCrew: ["grey", "Not in your drivers"], gone: ["grey", "Not in the tracker"],
    optedOut: ["red", "Texted STOP"], noPhone: ["grey", "No mobile number"], notSignedUp: ["amber", "Not signed up yet"], textsOff: ["grey", "Texts off"],
    failed: ["red", "Text failed"], late: ["amber", "Running late"], noWord: ["amber", "No word yet"], texted: ["grey", "Texted"], scheduled: ["grey", "Not texted yet"]
  };
  SW.DRIVER_LOOK = LOOK;
  SW.driverDay = (ws, driverId, day, o) => {
    o = o || {};
    const w = WS(ws), src = SW.textSrc(w, o), d = driverOf(w, driverId), S = SW.textingSettings(w), tz = SW.driverTz(w, driverId), now = o.now != null ? o.now : SW.now();
    day = day || SW.todayIn(tz);
    const D = src.textdays[day + "_" + driverId] || null, X = D || {}, name = SW.first((d || {}).name) || "The driver";
    const t = SW.driverTexting(w, driverId), ct = SW.canText(w, driverId), role = SW.dayRoles(w, day, o)[driverId] || null;
    const log = SW.textlogFor(w, driverId, day, o), sn = SW.sendNowOf(w, driverId, day, o);
    const morningAt = +X.morningAt || (sn && +sn.doneAt) || ((log.find(e => e.dir === "out" && e.kind === "morning") || {}).at || 0);
    const manual = !!X.manual || !!(sn && +sn.doneAt && (!+X.morningAt || Math.abs(+X.morningAt - +sn.doneAt) < 120000));
    const inAt = SW.checkInAt(X), notWorkingAt = X.notWorking ? +X.notWorking.at || +X.firstAt || 0 : 0;
    const lateAt = plain(X.late) ? +X.late.at || 0 : 0, comingBackAt = plain(X.comingBack) ? +X.comingBack.at || 0 : 0;
    const accident = plain(X.accident) && +X.accident.at ? X.accident : null, needFuel = plain(X.needFuel) && +X.needFuel.at ? X.needFuel : null;
    const fuel = (Array.isArray(X.fuel) ? X.fuel : []).filter(plain), unread = (Array.isArray(X.unread) ? X.unread : []).filter(plain);
    const odo = plain(X.odo) && +X.odo.v > 0 ? X.odo : null, out = +X.out || 0;
    /* (a reminder from before the morning text was sent again by hand doesn't count) */
    const reminderAt = +X.reminderAt > morningAt ? +X.reminderAt : 0, noCheckinAt = +X.noCheckinAt > morningAt ? +X.noCheckinAt : 0, step = T(X.step), stepAt = Math.max(+X.stepAt || 0, morningAt);
    const forwarded = (Array.isArray(X.forwarded) ? X.forwarded : []).filter(f => plain(f) && +f.at && !(lateAt && Math.abs(+f.at - lateAt) < 3000) && !(comingBackAt && Math.abs(+f.at - comingBackAt) < 3000));
    const fixedTk = SW.fixedTruck(w, driverId), truckUnit = T((X.truck && X.truck.unit) || (odo && odo.unit) || (X.hand && X.hand.unit) || (fixedTk && fixedTk.unit));
    const sid = (role && role.sid) || (d && d.storeId) || "", st = storeOf(w, sid);
    /* a later text that went through, a text from them, or a check-in: an earlier failure isn't a problem now */
    const fails = failsOf(w, src, driverId, day, log), lastF = fails[fails.length - 1] || null;
    const failed = lastF && !inAt && !log.some(e => +e.at > lastF.at && ((e.dir === "out" && e.kind !== "fail" && e.kind !== "capped") || e.dir === "in")) && !(sn && +sn.doneAt > lastF.at) ? lastF : null;
    const works = !!(role && role.works), live = S.live || SW.inPractice();
    const silent = !!morningAt && !inAt && !notWorkingAt && !lateAt && (reminderAt > 0 || now >= stepAt + S.remindMin * 60000);
    const back = plain(X.back) ? X.back : null, coverBy = role && role.why === "covered" ? role.coverBy || "" : "";
    /* the state, in order: what needs someone first */
    let state;
    if (!d) state = "gone";
    else if (accident) state = "accident";
    else if (notWorkingAt) state = "notWorking";
    else if (comingBackAt && coverBy && !back) state = "comingBack";
    else if (inAt) state = "checkedIn";
    else if (!role) state = "notInCrew";
    else if (!works) state = role.why === "covered" ? "covered" : LOOK[role.why] ? role.why : "off";
    else if (!ct.ok) state = ct.why === "opted out" ? "optedOut" : ct.why === "no mobile number" ? "noPhone" : "notSignedUp";
    else if (!t.on || !live) state = "textsOff";
    else if (failed) state = "failed";
    else if (lateAt) state = "late";
    else if (silent) state = "noWord";
    else if (morningAt) state = "texted";
    else state = "scheduled";
    const look = LOOK[state], tmz = ms => SW.tm(ms, tz);
    const line = {
      accident: () => "“" + T(accident.text) + "” · " + tmz(accident.at),
      notWorking: () => (X.notWorking.by === "hand" ? "Marked not coming " : "Texted ") + tmz(notWorkingAt) + (coverBy ? " · " + firstOf(w, coverBy) + " drives today" : works ? " · the route has no driver" : ""),
      comingBack: () => "WORKING at " + tmz(comingBackAt) + " · " + firstOf(w, coverBy) + " has the route",
      checkedIn: () => [truckUnit ? "Truck " + truckUnit : "", tmz(inAt)].filter(Boolean).join(" · "),
      covered: () => firstOf(w, coverBy) + " drives " + ((role && role.route) || "the route"),
      timeOff: () => { const a = SW.timeOffOn(w, driverId, day); return a && a.to && a.to !== day ? "Back " + SW.dateLong(SW.parseYmd(SW.addDays(a.to, 1))) : "Today"; },
      off: () => "Not one of the days they work", noRoutes: () => "No routes run today", closed: () => (st ? SW.storeShort(st, w.stores) : "The store") + " is closed today",
      wontRun: () => ((role && role.route) || "The route") + " won’t run today", backup: () => backupLine(w, driverId, day, o, tz), notInCrew: () => "Add them to your drivers to text them", gone: () => "",
      optedOut: () => "No texts go to " + name, noPhone: () => "Call to check in", notSignedUp: () => t.time ? "Check-in text at " + hm(t.time) : "Call to check in",
      textsOff: () => live ? "Call to check in" : "Texting is off",
      failed: () => (KIND_WORDS[failed.kind] || "Text") + " · tried at " + tmz(failed.at),
      late: () => "Said “" + T(X.late.text) + "” at " + tmz(lateAt),
      noWord: () => "Texted " + tmz(morningAt) + (reminderAt ? " · reminder " + tmz(reminderAt) : ""),
      texted: () => manual ? "Texted " + tmz(morningAt) + ", by you" : "Waiting for the mileage picture",
      scheduled: () => t.time ? "Morning text at " + hm(t.time) : "No morning text time set"
    }[state]();
    /* what the app does next on its own (the grey bubble: "Alert to you 5:00", "Tries again 5:05", "Offer ends 5:03") */
    const up = [], atRem = (stepAt || morningAt) + S.remindMin * 60000;
    if (works && ct.ok && t.on && live && !notWorkingAt && !(back && back.decision === "keep")) {
      const go = SW.mins(t.time);
      if (!morningAt && !inAt && go != null && !(+X.firstAt)) up.push({ kind: "morning", at: SW.msAt(day, go, tz), label: "Morning text", line: "Asks for a picture of the mileage" });
      else if (morningAt) {
        const STEP_LINE = { miles: "Asks again for the mileage picture", truck: "Asks again which truck", routes: "Asks again for the route screenshots" };
        if (lateAt && !inAt) {
          const rAt = lateAt + S.lateWaitMin * 60000, did = reminderAt > lateAt;
          if (!did) up.push({ kind: "reminder", at: rAt, label: "One reminder to " + name, line: STEP_LINE.miles });
          if (!noCheckinAt) up.push({ kind: "alert", at: (did ? reminderAt : rAt) + S.alertMin * 60000, label: "Alert to you", line: "If " + name + " still hasn’t checked in" });
        } else {
          const sk = step || "miles";
          if (STEP_LINE[sk] && !((X.reminded || {})[sk]) && !(sk === "miles" && inAt)) up.push({ kind: "reminder", at: atRem, label: failed ? "Tries again" : "Reminder", line: STEP_LINE[sk] });
          if (!inAt && !(+X.firstAt) && !noCheckinAt) up.push({ kind: "alert", at: (reminderAt || atRem) + S.alertMin * 60000, label: "Alert to you", line: "No check-in from " + name + " yet" });
        }
      }
    }
    if (needFuel && !needFuel.seenAt && !(needFuel.again > 0) && X.fuelOpen !== false) up.push({ kind: "fuelReminder", at: +needFuel.at + S.fuelRemindMin * 60000, label: "Fuel reminder to you", line: name + " needs fuel" });
    SW.offersList(w, o).filter(x => x.driverId === driverId && x.day === day && (x.state === "new" || x.state === "sent") && +x.expiresAt).forEach(x => up.push({ kind: "offerEnds", at: +x.expiresAt, label: "Offer ends", line: x.routeName, offerId: x.id }));
    up.sort((a, b) => a.at - b.at);
    return { id: day + "_" + driverId, day, driverId, d, name, fullName: T((d || {}).name), tz, doc: D, practice: !!(D && D.practice), works, role, texting: t, canText: ct.ok, noTexts: ct.why,
      storeId: sid, storeName: st ? SW.storeShort(st, w.stores) : "", truckUnit, morningAt, manual, inAt, notWorkingAt, notWorkingBy: X.notWorking ? X.notWorking.by || "text" : "",
      notWorkingText: notWorkingAt ? wordsAt(log, notWorkingAt) : "", lateAt, lateText: lateAt ? T(X.late.text) : "", comingBackAt, back, coverBy, accident, needFuel, fuel, unread, odo,
      routes: X.routes != null ? +X.routes : null, forwarded, hand: plain(X.hand) ? X.hand : null, out, limit: S.limit, capped: out >= S.limit, reminderAt, noCheckinAt, step, stepAt,
      failed, fails, status: T(X.status), okAt: +X.okAt || 0, okBy: T(X.okBy), applied: +X.applied || 0, showUp: plain(X.showUp) ? X.showUp : null, sendNow: sn, log,
      state, tone: look[0], label: state === "texted" ? "Texted " + tmz(morningAt) : look[1], line, next: up.find(u => u.at >= now) || null, upcoming: up };
  };
  function backupLine(w, driverId, day, o, tz) {
    const x = SW.offersList(w, o).filter(y => y.driverId === driverId && y.day === day).pop();
    if (!x) return "Free today";
    return x.state === "taken" ? "Took " + x.routeName : x.state === "new" || x.state === "sent" ? "Offer sent " + SW.tm(x.at, tz) + " · " + x.routeName : x.state === "declined" ? "Said no to " + x.routeName : x.state === "expired" ? "Didn’t answer the offer" : "Free today";
  }

  /* ---------- every route that day ---------- */
  const ROUTE_LOOK = { closed: ["grey", "Store closed"], wontRun: ["grey", "Won’t run"], waiting: ["amber", "Waiting for an answer"], noDriver: ["red", "No driver"],
    in: ["green", "Checked in"], late: ["amber", "Running late"], failed: ["red", "Text didn’t go through"], noWord: ["amber", "No word yet"], texted: ["grey", "Texted"],
    scheduled: ["grey", "Not texted yet"], call: ["grey", "Call to check in"], comingBack: ["amber", "Coming after all"] };
  SW.ROUTE_LOOK = ROUTE_LOOK;
  SW.routesOn = (ws, day, o) => {
    const w = WS(ws), out = [], offers = SW.offersList(w, o).filter(x => x.day === day);
    SW.groupsOf(w).forEach(g => {
      if (!SW.runsOn(w, g, day)) return;
      const p = SW.planFor(w, g, day, o), reg = SW.regulars(w, g), tz = g.tz || SW.textingSettings(w).tz;
      p.all.forEach(s => {
        const owner = reg[s.key] || s.awayWas || s.dayoffWas || s.coverWas || (s.cover && s.cover.forId) || "";
        const r = { key: g.id + ":" + s.key, gid: g.id, slotKey: s.key, sid: s.sid, i: s.i, store: s.store.s, storeName: SW.storeShort(s.store.s, w.stores), start: s.start || "",
          startMs: SW.mins(s.start) == null ? null : SW.msAt(day, SW.mins(s.start), tz), truckId: s.truckId || "", regularId: owner, name: SW.routeName(w, owner, s.sid),
          plannedId: s.cover ? s.coverWas || s.cover.forId || "" : s.driverId || s.awayWas || s.dayoffWas || "", driverId: s.driverId || "", cover: s.cover || null,
          closed: !!s.closed, noRun: s.noRun || null, outBy: "", why: "", dd: null, offers: [], pending: null, comingBack: null, back: null };
        if (r.driverId) { r.dd = SW.driverDay(w, r.driverId, day, o); if (r.dd.notWorkingAt) { r.outBy = r.driverId; r.driverId = ""; r.why = "notWorking"; } }
        else r.why = s.awayWas ? "timeOff" : s.dayoffWas ? "off" : "nobody";
        const whose = r.outBy || (r.cover ? r.cover.forId : "") || r.plannedId || owner;
        r.offers = offers.filter(x => (!x.gid || x.gid === g.id) && ((x.slotKey && x.slotKey === s.key) || (!x.slotKey && x.forDriverId && x.forDriverId === whose)));
        r.pending = r.offers.filter(x => x.state === "new" || x.state === "sent").pop() || null;
        if (r.cover && r.cover.forId) { const od = SW.textDayDoc(w, r.cover.forId, day, o); if (od && plain(od.comingBack) && !od.back) r.comingBack = { driverId: r.cover.forId, at: +od.comingBack.at || 0 }; if (od && plain(od.back)) r.back = od.back; }
        const ds = r.dd ? r.dd.state : "";
        r.state = r.closed ? "closed" : r.noRun ? "wontRun" : !r.driverId ? (r.pending ? "waiting" : "noDriver") : r.comingBack ? "comingBack"
          : ds === "checkedIn" ? "in" : ds === "late" ? "late" : ds === "failed" ? "failed" : ds === "noWord" ? "noWord" : ds === "texted" ? "texted"
          : ["notSignedUp", "textsOff", "noPhone", "optedOut"].indexOf(ds) >= 0 ? "call" : "scheduled";
        const L = ROUTE_LOOK[r.state];
        r.tone = L[0]; r.label = r.state === "waiting" ? "Waiting for " + firstOf(w, r.pending.driverId) + "’s answer" : r.state === "texted" && r.dd ? r.dd.label : L[1];
        out.push(r);
      });
    });
    return out.sort((a, b) => (a.startMs == null ? -1 : a.startMs) - (b.startMs == null ? -1 : b.startMs) || String(a.storeName).localeCompare(String(b.storeName)) || a.i - b.i);
  };
  /* the day's numbers: routes that run, with a driver, checked in, with no driver, waiting for an answer */
  SW.routesSummary = (ws, day, o) => { const rs = SW.routesOn(ws, day, o).filter(r => !r.closed && !r.noRun);
    return { routes: rs.length, covered: rs.filter(r => r.driverId).length, checkedIn: rs.filter(r => r.state === "in").length, open: rs.filter(r => r.state === "noDriver").length, waiting: rs.filter(r => r.state === "waiting").length }; };

  /* ---------- the Action items ---------- */
  const btn = (label, act, main, long) => Object.assign({ label, act, main: !!main }, long ? { long } : {});
  const idPart = s => String(s == null ? "" : s).replace(/[^A-Za-z0-9-]/g, "").slice(0, 40);
  /* drivers the tracker has at a group's stores who aren't in any crew and weren't left out (Drivers › New driver) */
  SW.newDrivers = ws => {
    const w = WS(ws), inCrew = new Set([].concat(...SW.groupsOf(w).map(g => g.crew || []))), out = [];
    SW.groupsOf(w).forEach(g => { const sids = Object.keys(w.dstores || {}).filter(sid => (w.dstores[sid] || {}).group === g.id), seen = new Set(Array.isArray(g.seen) ? g.seen : []);
      (w.drivers || []).filter(SW.crewable).forEach(d => { if (sids.indexOf(d.storeId) >= 0 && !inCrew.has(d.id) && !seen.has(d.id) && !out.some(x => x.driverId === d.id)) out.push({ driverId: d.id, gid: g.id, sid: d.storeId }); }); });
    return out;
  };
  SW.actionItems = (ws, o) => {
    o = o || {};
    const w = WS(ws); if (!w || w.status !== "ready" || !w.drivers) return [];
    const src = SW.textSrc(w, o), S = SW.textingSettings(w), items = [], routesBy = {};
    const routesFor = day => routesBy[day] || (routesBy[day] = SW.routesOn(w, day, o));
    const ids = uniq((w.drivers || []).filter(SW.crewable).map(d => d.id).concat(Object.keys(src.textdays).map(k => (src.textdays[k] || {}).driverId).filter(Boolean)))
      .filter(id => !o.driverId || id === o.driverId);
    const doneOf = item => SW.doneOf(w, item.id, o);
    ids.forEach(id => {
      const tz = SW.driverTz(w, id), day = o.day || SW.todayIn(tz), dd = SW.driverDay(w, id, day, o); if (!dd.d) return;
      const first = dd.name, tmz = ms => SW.tm(ms, tz), base = { driverId: id, name: dd.fullName, first, day, store: dd.storeName, truck: dd.truckUnit };
      const mk = (kind, sub, f) => { const it = Object.assign({ id: [kind, day, id].concat(sub != null && sub !== "" ? [idPart(sub)] : []).join("_") }, base, { kind, urgent: false, done: null }, f); it.done = it.done || doneOf(it); items.push(it); return it; };
      const routes = routesFor(day);
      if (dd.accident) mk("accident", +dd.accident.at, { tone: "red", label: "Possible accident", at: +dd.accident.at, urgent: true, what: { text: T(dd.accident.text) },
        buttons: [btn("Call", "call", true, "Call " + first), btn("Seen", "seen")] });
      if (dd.notWorkingAt) {
        const r = routes.find(x => x.outBy === id);
        if (r && r.state === "noDriver") mk("notWorking", dd.notWorkingAt, { tone: "red", label: "Not working", at: dd.notWorkingAt, urgent: true,
          what: { text: dd.notWorkingBy === "hand" ? "Marked not coming" : dd.notWorkingText || "NOT WORKING" }, store: r.storeName, route: { gid: r.gid, slotKey: r.slotKey, sid: r.sid, name: r.name, start: r.start },
          buttons: [btn("Find a driver", "findDriver", true, "Find a driver for " + r.name), btn("Call", "call", false, "Call " + first), btn("Won’t run", "wontRun", false, "Won’t run · Text the contractor")] });
      }
      if (dd.failed) {
        const morning = !dd.failed.kind || dd.failed.kind === "morning" || dd.failed.kind === "reminder";
        mk("failedText", dd.failed.at, { tone: "red", label: "Text didn’t go through", at: dd.failed.at, urgent: true, what: { text: dd.failed.body || (KIND_WORDS[dd.failed.kind] || "Text") + " at " + tmz(dd.failed.at) },
          buttons: [btn("Call", "call", true, "Call " + first)].concat(morning ? [btn("Try again", "tryAgain")] : []).concat([btn("Text from my phone", "textFromPhone")]) });
      }
      const cb = routes.find(x => x.comingBack && x.comingBack.driverId === id);
      if (cb) { const cover = firstOf(w, cb.driverId); mk("comingBack", cb.comingBack.at, { tone: "amber", label: "Coming after all", at: cb.comingBack.at, what: { text: wordsAt(dd.log, cb.comingBack.at) || "WORKING" },
        route: { gid: cb.gid, slotKey: cb.slotKey, sid: cb.sid, name: cb.name, start: cb.start }, coverId: cb.driverId,
        buttons: [btn("Keep " + cover, "keep", true, "Keep " + cover), btn("Give it back", "giveBack", false, "Give it back to " + first)] }); }
      if (dd.lateAt && !dd.inAt && !dd.notWorkingAt) mk("late", dd.lateAt, { tone: "amber", label: "Running late", at: dd.lateAt, what: { text: dd.lateText || "Running late" },
        buttons: [btn("Call", "call", true, "Call " + first), btn("Seen", "seen")] });
      if (dd.state === "noWord") mk("noWord", dd.morningAt, { tone: "amber", label: "No word yet", at: dd.reminderAt || (dd.stepAt || dd.morningAt) + S.remindMin * 60000, what: { text: dd.line },
        buttons: [btn("Call", "call", true, "Call " + first), btn("Send the check-in again", "sendAgain"), btn(first + " is here", "here"), btn(first + " isn’t coming", "notComing")] });
      if (dd.needFuel) {
        const got = dd.fuel.some(f => +f.at >= +dd.needFuel.at), seen = +dd.needFuel.seenAt || 0;
        if (!got) { const it = mk("needFuel", +dd.needFuel.at, { tone: "amber", label: "Needs fuel", at: +dd.needFuel.at, what: { text: "NEED FUEL" + (+dd.needFuel.amount > 0 ? " " + Math.round(+dd.needFuel.amount) : "") }, buttons: [btn("Seen", "seen", true)] });
          if (!it.done && seen) it.done = { at: seen, by: T(dd.needFuel.seenBy) || "text", where: dd.needFuel.seenBy ? "" : "your text", act: "seen", note: "" }; }
      }
      dd.fuel.forEach((f, i) => { if (!(+f.total > 0)) return; const over = S.fuelMax != null && +f.total > S.fuelMax;
        mk("receipt", f.fid || "i" + i, { tone: over ? "red" : "amber", label: over ? "Fuel receipt over your limit" : "Fuel receipt", at: +f.at || dd.morningAt, amount: +f.total, ref: f.fid || String(i),
          what: f.fid ? { picture: { fileId: f.fid, read: { total: +f.total, gal: f.gal == null ? null : +f.gal, printed: T(f.printed) } } } : { text: (f.lost ? "LOST " : "TOTAL ") + (+f.total).toFixed(2) },
          buttons: [btn("Looks right", "looksRight", true), btn("Fix amount", "fixAmount")] }); });
      dd.unread.forEach((u, i) => { const rc = u.kind === "receipt";
        mk(rc ? "receipt" : "mileage", u.fid || "u" + i, { tone: "amber", label: rc ? "Receipt couldn’t be read" : "Picture couldn’t be read", at: +u.at || dd.morningAt, ref: u.fid || "",
          what: { picture: { fileId: u.fid || "", read: null } }, buttons: rc ? [btn("Enter amount", "fixAmount", true)] : [btn("Enter miles", "fixMiles", true), btn("Seen", "seen")] }); });
      if (dd.odo) { const fit = dd.odo.fit !== false;
        mk("mileage", dd.odo.fid || "typed", { tone: fit ? "green" : "amber", label: fit ? "Mileage picture" : "Mileage doesn’t fit", at: +dd.odo.at || dd.inAt, miles: +dd.odo.v, ref: "",
          what: dd.odo.fid ? { picture: { fileId: dd.odo.fid, read: { miles: +dd.odo.v, fit, last: dd.odo.last == null ? null : +dd.odo.last } } } : { text: miles(dd.odo.v) + " MILES" },
          buttons: [btn("Looks right", "looksRight", true), btn("Fix miles", "fixMiles")] }); }
      dd.forwarded.forEach(f => mk("question", f.at, { tone: "grey", label: "Question", at: +f.at, what: { text: T(f.text) }, buttons: [btn("Reply", "reply", true, "Reply to " + first), btn("Seen", "seen")] }));
      SW.offersList(w, o).filter(x => x.driverId === id && x.day === day && (x.state === "new" || x.state === "sent")).forEach(x =>
        mk("offerWaiting", x.id, { tone: "amber", label: "Waiting for " + first + "’s answer", at: +x.sentAt || +x.at, offerId: x.id, expiresAt: +x.expiresAt || 0,
          what: { text: "Offered " + x.routeName + (+x.expiresAt ? " · ends " + tmz(+x.expiresAt) : "") }, buttons: [btn("Call", "call", true, "Call " + first)] }));
    });
    SW.newDrivers(w).filter(x => !o.driverId || x.driverId === o.driverId).forEach(x => {
      const d = driverOf(w, x.driverId), s = storeOf(w, x.sid), day = o.day || SW.todayIn(SW.driverTz(w, x.driverId)), first = SW.first(d.name);
      const it = { id: ["newDriver", day, x.driverId].join("_"), driverId: x.driverId, name: T(d.name), first, day, kind: "newDriver", tone: "grey", label: "New driver", at: +d.created || SW.now(),
        store: s ? SW.storeShort(s, w.stores) : "", truck: "", gid: x.gid, what: { text: "New driver at " + (s ? SW.storeLong(s) : "a store") + ": " + T(d.name) },
        buttons: [btn("Add " + first + " to your drivers", "add", true), btn("Leave out", "leaveOut")], urgent: false, done: null };
      it.done = doneOf(it); items.push(it);
    });
    /* urgent first (a possible accident at the very top: picture 05), then oldest */
    const rank = x => (x.kind === "accident" ? 0 : x.urgent ? 1 : 2);
    const order = (a, b) => rank(a) - rank(b) || (a.at || 0) - (b.at || 0) || String(a.id).localeCompare(String(b.id));
    const open = items.filter(x => !x.done).sort(order);
    return o.all ? open.concat(items.filter(x => x.done).sort((a, b) => (b.done.at || 0) - (a.done.at || 0))) : open;
  };
  /* the count for the texts bubble and Action items (what's still to do) */
  SW.actionCount = (ws, o) => SW.actionItems(ws, o).length;

  /* ---------- what was done, as a driver's conversation shows it ---------- */
  const whoName = (w, by) => { if (!by) return "Someone"; if (by === me()) return "You"; if (by === "text") return "By text"; const t = (w.team || {})[by]; if (t && T(t.name)) return SW.first(t.name);
    return by === (w.owner || "") ? (SW.first(w.ownerName) || "The owner") : "A dispatcher"; };
  const from = where => (T(where) ? "from " + T(where) : "");
  const join = parts => parts.filter(Boolean).join(" · ");
  SW.historyFor = (ws, driverId, day, o) => {
    const w = WS(ws), src = SW.textSrc(w, o), tz = SW.driverTz(w, driverId), f = id => firstOf(w, id), tmz = ms => SW.tm(ms, tz), lines = [];
    day = day || SW.todayIn(tz);
    const add = (at, text, tone, kind, extra) => lines.push(Object.assign({ at: +at || 0, text, tone, kind }, extra || {}));
    /* the items done for them that day (Seen, Looks right, Fix amount, Add to your drivers) */
    Object.keys(src.done || {}).forEach(k => {
      const m = src.done[k]; if (!plain(m) || m.driverId !== driverId || (m.day && m.day !== day)) return;
      const who = whoName(w, m.by), note = T(m.note), act = m.act || "", kind = m.kind || "";
      if (["comingBack", "noWord", "failedText"].indexOf(kind) >= 0 && ["keep", "giveBack", "sendAgain", "tryAgain", "here", "notComing"].indexOf(act) >= 0) return;   /* (their own lines below say it) */
      const say = kind === "receipt" && act === "fixAmount" ? [who + " changed the receipt", note ? SW.money(+note) : ""]
        : kind === "receipt" ? [who + " OK’d the receipt", note ? SW.money(+note) : ""]
        : kind === "mileage" && act === "fixMiles" ? [who + " changed the mileage", note ? miles(note) + " mi" : ""]
        : kind === "mileage" && act === "looksRight" ? [who + " OK’d the mileage", note ? miles(note) + " mi" : ""]
        : kind === "mileage" ? [who + " saw the picture"]
        : kind === "needFuel" ? [who + (who === "By text" ? ": seen, needs fuel" : " saw it: needs fuel")]
        : kind === "late" ? [who + " saw it: running late"] : kind === "accident" ? [who + " saw it: possible accident"]
        : kind === "question" ? [who + " saw it" + (note ? ": “" + note.slice(0, 60) + "”" : "")]
        : kind === "newDriver" ? [act === "leaveOut" ? who + " left " + f(driverId) + " out" : who + " added " + f(driverId) + " to your drivers"]
        : [who + " marked it done"];
      add(m.at, join(say.concat([tmz(m.at), from(m.where)])), "green", "done", { where: m.where || "", by: m.by || "", itemId: k });
    });
    /* the needs-fuel SEEN the owner texted (no mark of ours) */
    const X = src.textdays[day + "_" + driverId] || {};
    if (plain(X.needFuel) && +X.needFuel.seenAt && !X.needFuel.seenBy && !Object.keys(src.done || {}).some(k => (src.done[k] || {}).driverId === driverId && (src.done[k] || {}).kind === "needFuel"))
      add(X.needFuel.seenAt, join(["You saw it: needs fuel", tmz(X.needFuel.seenAt), "you replied SEEN"]), "green", "done", { where: "a text", by: "text" });
    /* the offers about their route, and the offers to them */
    SW.offersList(w, o).filter(x => x.day === day && (x.forDriverId === driverId || x.driverId === driverId)).forEach(x => {
      add(x.at, join([whoName(w, x.by) + " offered " + x.routeName + " to " + f(x.driverId), tmz(x.at), from(x.where)]), "amber", "offer", { where: x.where || "", by: x.by || "", offerId: x.id });
      const at = +x.replyAt || +x.at;
      if (x.state === "taken") add(at, join([f(x.driverId) + " took " + x.routeName, tmz(at), "replied TAKE"]), "green", "offer", { offerId: x.id });
      else if (x.state === "declined") add(at, join([f(x.driverId) + " said no to " + x.routeName, tmz(at), "replied NO"]), "grey", "offer", { offerId: x.id });
      else if (x.state === "covered") add(at, join([f(x.driverId) + " answered after it was covered", tmz(at), "told it’s covered"]), "grey", "offer", { offerId: x.id });
      else if (x.state === "failed") add(+x.failedAt || at, join(["The offer to " + f(x.driverId) + " didn’t go through", tmz(+x.failedAt || at)]), "red", "offer", { offerId: x.id });
      else if (x.state === "expired") add(+x.expiresAt || at, join(["No answer from " + f(x.driverId), "the offer for " + x.routeName + " ended " + tmz(+x.expiresAt || at)]), "amber", "offer", { offerId: x.id });
    });
    /* the morning text sent by hand */
    const sn = SW.sendNowOf(w, driverId, day, o);
    if (sn) { const who = whoName(w, sn.by);
      if (sn.failed) add(+sn.failedAt || +sn.at, join(["The morning text didn’t go", SW.failedWhy(sn), tmz(+sn.failedAt || +sn.at)]), "red", "sendNow", { by: sn.by || "" });
      else if (+sn.doneAt) add(sn.doneAt, join([who + " sent the morning text", tmz(sn.doneAt)]), "green", "sendNow", { by: sn.by || "" });
      else add(sn.at, join([who + " asked to send the morning text", tmz(sn.at), "sending"]), "grey", "sendNow", { by: sn.by || "" }); }
    /* the check-in entered by hand; not coming, by hand */
    if (plain(X.hand)) add(+X.hand.at, join([whoName(w, X.hand.by) + " entered the check-in by hand", tmz(+X.hand.time), X.hand.unit ? "truck " + X.hand.unit : "", SW.plural(+X.hand.routes || 1, "route")]), "green", "hand", { by: X.hand.by || "" });
    if (plain(X.notWorking) && X.notWorking.by === "hand") add(+X.notWorking.at, join([whoName(w, X.notWorking.who) + " marked " + f(driverId) + " not coming", tmz(+X.notWorking.at)]), "red", "notComing", { by: X.notWorking.who || "" });
    /* their route kept by the cover, or given back */
    if (plain(X.back)) { const b = X.back, who = whoName(w, b.by), told = SW.giveBackTold(b, src), dec = SW.decisionOf(b, src) || {};
      /* (joined, Dec 20) a text the helper couldn't send says why, in red */
      if (b.decision === "keep") add(b.at, join([who + " kept " + f(b.coverId) + " on " + f(driverId) + "’s route", tmz(b.at), dec.failed ? "couldn’t text " + f(driverId) + ": " + dec.failed : ""]), dec.failed ? "red" : "green", "back", { by: b.by || "" });
      else add(b.at, join([who + " gave " + f(driverId) + "’s route back", tmz(b.at), b.how === "call" ? who + " called " + f(b.coverId) : told ? f(b.coverId) + " was texted" : dec.failed ? "couldn’t text " + f(b.coverId) + ": " + dec.failed : "texting " + f(b.coverId)]), told ? "green" : dec.failed ? "red" : "amber", "back", { by: b.by || "" }); }
    /* show-up pay that day (money: only with the money power) */
    if (plain(X.showUp) && SW.can("money")) add(+X.showUp.at, join(["Show-up pay for " + f(driverId), SW.money(+X.showUp.amount || 0), X.showUp.changed ? "changed just this once" : "", "goes into Driver pay when you OK the day"]), "grey", "showUp");
    /* the day OK'd, and in the tracker */
    if (+X.okAt) add(X.okAt, join([X.okBy === "dispatch" ? whoName(w, X.okWho) + " OK’d the day" : X.okBy === "text" ? "OK’d by text" : "OK’d in the tracker", tmz(X.okAt)]), "green", "ok");
    if (+X.applied) add(X.applied, join(["In the tracker", tmz(X.applied)]), "green", "applied");
    return lines.sort((a, b) => a.at - b.at || String(a.text).localeCompare(String(b.text)));
  };

  /* ---------- a button ---------- */
  const addDriverWrites = (w, item) => {
    const g = SW.groupById(w, item.gid); if (!g) return null;
    const union = (a, b) => uniq((a || []).concat(b || []));
    const fields = SW.gFields ? SW.gFields(g) : (() => { const o = Object.assign({}, g); ["id", "v", "mark", "by", "updated"].forEach(k => delete o[k]); return o; })();
    return { coll: "dispatchGroups", id: g.id, v: g.v | 0, data: JSON.parse(JSON.stringify(Object.assign(fields, item.act === "leaveOut" ? { seen: union(g.seen, [item.driverId]) } : { crew: union(g.crew, [item.driverId]), seen: union(g.seen, [item.driverId]) }))) };
  };
  /* a button tapped twice while its save is on its way: one save (the page's own "busy" look can ask SW.actionBusy) */
  const busy = new Map();
  SW.actionBusy = (item, act) => !!item && busy.has(item.id + "|" + act);
  SW.doAction = (ws, item, act, extra) => {
    if (!item || !item.id) return Promise.reject(Object.assign(new Error("No item"), { code: "unknown" }));
    const key = item.id + "|" + act;
    if (busy.has(key)) return busy.get(key);
    let p; try { p = runAction(ws, item, act, extra || {}); } catch (e) { SW.fail("button " + act, e); p = Promise.reject(e); }
    busy.set(key, p); const off = () => { if (busy.get(key) === p) busy.delete(key); }; p.then(off, off);
    return p;
  };
  function runAction(ws, item, act, extra) {
    const w = WS(ws);
    const where = extra.where || "Action items", d = driverOf(w, item.driverId) || {}, phone = SW.e164(d.phone), first = SW.first(d.name) || "the driver";
    const done = note => SW.markDone(w, item, where, act, note).then(() => ({ done: true, act }));
    const open = x => Promise.resolve(Object.assign({ open: act, driverId: item.driverId, day: item.day }, x));
    switch (act) {
      case "call": return open({ open: "call", tel: phone ? "tel:" + phone : "" });
      case "reply": case "textFromPhone": return open({ sms: phone ? "sms:" + phone : "" });
      case "findDriver": case "wontRun": return open({ route: item.route || null });
      case "seen": return (item.kind === "needFuel" ? SW.fuelSeen(w, item.driverId, item.day) : Promise.resolve()).then(() => done(item.kind === "question" ? (item.what || {}).text : ""));
      case "looksRight": return done(item.kind === "receipt" ? item.amount : item.kind === "mileage" ? item.miles : "");
      case "fixAmount":
        if (extra.amount == null) return open({ amount: item.amount == null ? null : item.amount });
        return SW.fixFuel(w, item.driverId, item.day, item.ref, extra.amount).then(() => done(SW.typedAmount(extra.amount)));
      case "fixMiles":
        if (extra.miles == null) return open({ miles: item.miles == null ? null : item.miles });
        return SW.fixMiles(w, item.driverId, item.day, item.ref, extra.miles).then(() => done(SW.typedMiles(extra.miles)));
      case "keep": return SW.keepCover(w, item.driverId, item.day, extra).then(() => done());
      case "giveBack": {
        const c = SW.coverOf(w, item.driverId, item.day);
        if (!extra.how) return open({ coverId: c ? c.takerId : "", text: c ? SW.textWords(w, "giveBack", c.takerId, { "{Driver}": first }) : "", showUp: c ? SW.showUpFor(w, c.takerId, item.day) : null, block: c ? SW.textBlock(w, c.takerId, item.day) : "Nobody else has this route today." });
        return SW.giveBack(w, item.driverId, item.day, extra).then(() => done());
      }
      case "sendAgain": case "tryAgain":
        if (!extra.confirm) return open({ open: "sendNow", text: SW.textWords(w, "askMiles", item.driverId), block: SW.textBlock(w, item.driverId, item.day) });
        return SW.sendMorningNow(w, item.driverId, item.day).then(() => done());
      case "here":
        if (!extra.confirm) return open({ truck: item.truck || "", trucks: (w.trucks || []).map(t => ({ id: t.id, unit: T(t.unit) })) });
        return SW.handCheckIn(w, item.driverId, item.day, extra).then(() => done());
      case "notComing":
        if (!extra.confirm) return open({});
        return SW.notComing(w, item.driverId, item.day).then(() => done());
      case "add": case "leaveOut": {
        if (SW.inPractice()) return done();   /* (practice never changes the real records) */
        const wr = addDriverWrites(w, Object.assign({}, item, { act })); if (!wr) return Promise.reject(Object.assign(new Error("That store has no group"), { code: "blocked", why: "That store isn’t set up in Dispatch." }));
        const list = [wr].concat(act === "add" ? [SW.driverTextingWrite(w, item.driverId, { on: true, at: "", ask: SW.asksTruck(w, item.driverId) })] : []);
        return SW.data.commit(list, SW.newId("m")).then(() => done());
      }
    }
    return Promise.reject(Object.assign(new Error("Unknown button: " + act), { code: "unknown" }));
  }
})(window.SW);
