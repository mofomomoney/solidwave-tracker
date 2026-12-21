/* SolidWave Dispatch: a group's day. Shared by the Morning board (batch 3), the Inbox (batch 5) and the Schedule (batch 6),
   so all three count and name things the same way (CORE.md: "Build a shared state model so the count, alert, row, history and
   action change together"). Nothing here draws a page or texts anyone.

   A day has two parts:
   1. Its PLAN: who drives each route (a store's truck) that day, who is on standby, who is off.
      Saved by the Schedule in users/{uid}/dispatchDays/{gid}_{YYYY-MM-DD}:
        { gid, day, slots: [{ sid, i, truckId, driverId }], standby: [driverId], off: [driverId],
          closed: [sid] (stores closed that day, set by the Inbox's store closure),
          noRun: [{ sid, i, b, at, by, why, was, told, back, toldBack }] (routes that won't run that day: SW.noRunList), v, mark, by,
          updated }
      There are no drafts and nothing to publish (the owner, Dec 20): every Schedule change is saved straight into these, and counts
      at once. A day saved before that may still carry published, pubBy and a draft: the draft is ignored, and dropped on the day's
      next save.
      With no saved slots, the plan comes from the tracker: each driver on their own route at their store on the days they work
      (SW.worksDay), the rest of the crew on standby (as many as the group's backups a day), people away that day left out.
      Approved time off is a layer over either: a driver away that day comes off their route and off standby until it ends.
   2. What HAPPENED: one record per event, never changed once written (a correction is a new record).
      Saved in users/{uid}/dispatchEvents/{id} (live texting, batch 9, and a person's actions on a live morning):
        { id, gid, day, at (ms), kind, driverId, slotKey ("storeId#n"), step, word, body, dir, auto, status, ref, until, by,
          media: [{ name, type }], data: {}, note, seq (optional: the order among records with the same time; a decision saved
          the same moment as the reply it answers carries seq 1, 2, … so it comes after it) }
      kinds:
        text      a text to a driver. step: a template step (confirm, ready, remind, arrive, finish, standby, offer, accepted,
                  released) or "manual" / "group". status: "queued" | "sent" | "delivered" | "failed". auto: sent by the app.
        status    a later delivery answer for a text: ref = the text's id, status, why.
        reply     a text from a driver. word: the reply word it counts as (YES, OUT, READY, IN, NO, DONE, PICTURE) or "other";
                  body: their words; step: the text it answers, when known; media: pictures.
        offer     a backup offer: driverId = the backup, slotKey, until (ms, when it runs out), ref = its text.
        accept    the offer's YES was matched and the truck reserved: driverId, slotKey, ref = the offer. Only this makes a
                  backup the truck's driver (a YES alone never does).
        decline   NO to an offer: driverId, slotKey, ref = the offer.
        expire    an offer ran out: driverId, slotKey, ref = the offer.
        assign    a person put a cleared driver on an open truck by hand: driverId, slotKey.
        release   a standby driver released for the day: driverId.
        escalate  dispatch or the owner alerted: slotKey, note, status ("queued" | "sent" | "failed"; a later "status" record with
                  ref = its id can answer it), auto.
        call      a call logged: driverId, slotKey, note (what was said), data.outcome: "ready" (coming: counts as READY, by phone) |
                  "none" (no answer) | "out" (can't make it: the truck reopens, like OUT) | "in" (at the store: counts as checked in, by
                  phone; offered only for a driver who can't be texted, since everyone else's arrival comes by text).
        remove    dispatch took a driver off a truck (no answer, or a delivery problem that can't wait): driverId, slotKey, note.
                  The truck reopens (reason "removed"); the driver's later replies are late replies.
        resolve   a late-reply conflict decided: ref = the late reply's id, note.
      An automatic record (a reminder, an offer to the next backup when one runs out, an alert) has auto: true.
      A counter per day (users/{uid}/dispatchLive/{gid}_{day}: { gid, day, n, last }) goes up with every save, so two phones
      acting at once can't both act on the same morning (the second is told to look again).

   Practice keeps the same records in this page's memory only (SW.practice): no texts, no saves, no tracker changes. */
"use strict";
(function (SW) {
  const T = s => String(s == null ? "" : s).trim();
  const clean = o => JSON.parse(JSON.stringify(o));   /* the online store refuses empty (undefined) values */
  const META = ["id", "v", "mark", "by", "updated"];
  const strip = d => { const o = {}; Object.keys(d || {}).forEach(k => { if (META.indexOf(k) < 0) o[k] = d[k]; }); return o; };

  /* ---------- texting is live once the texting helper reports a verified sender (batch 9) ---------- */
  /* live = the texting company approved the number AND the owner turned on Allow outgoing messages (Texting setup) */
  SW.textingLive = ws => { const w = ws || SW.state.ws || {}, s = w.sender; return !!(s && s.verified) && !!(((w.dsettings || {}).texting || {}).live); };
  /* ---------- who can be texted (the owner, Dec 19: "A driver who hasn't consented should never be marked as a no-reply or
     trigger automatic replacement because they never received a text") ----------
     SW.canText(ws, driverId) → { ok, why }: ok when the driver's mobile number signed up by text (it's in ws.consent) and hasn't
     texted STOP (it isn't in ws.stopped). The number is the texting list's (ws.roster.drivers[].phone), else the tracker record's.
     why: "not signed up" | "opted out" | "no mobile number". A driver who can't be texted gets no automatic texts, is never "noreply"
     or "delivery", has no reply window, isn't counted as missing a check-in, and is never offered a truck automatically: they're
     confirmed by phone, and can be put on a truck by hand after a call. Reliability (batch 8) must not count any of it. */
  SW.canText = (ws, driverId) => {
    ws = ws || SW.state.ws || {};
    const r = ((ws.roster || {}).drivers || []).find(x => x && x.id === driverId), d = (ws.drivers || []).find(x => x && x.id === driverId);
    const keys = [r && r.phone, d && SW.e164(d.phone), d && d.phone].filter(Boolean).filter((k, i, a) => a.indexOf(k) === i);
    const consent = ws.consent || {}, stopped = ws.stopped || {};
    if (keys.some(k => stopped[k])) return { ok: false, why: "opted out" };
    if (!keys.length) return { ok: false, why: "no mobile number" };
    if (!keys.some(k => consent[k])) return { ok: false, why: "not signed up" };
    return { ok: true, why: "" };
  };

  /* ---------- practice: a morning on a pretend clock, kept on this page only ---------- */
  SW.practice = { on: false, gid: "", day: "", clock: 0, scen: "", events: [], seq: 0 };
  SW.practiceStart = o => { Object.assign(SW.practice, { on: true, gid: o.gid, day: o.day, clock: o.clock || SW.now(), scen: o.scen || "", events: [], seq: 0 }); SW.set({}); };
  SW.practiceStop = () => { Object.assign(SW.practice, { on: false, gid: "", day: "", clock: 0, scen: "", events: [], seq: 0 }); SW.set({}); };
  SW.practiceFor = (gid, day) => SW.practice.on && SW.practice.gid === gid && (!day || SW.practice.day === day);
  SW.practiceAdd = list => { (Array.isArray(list) ? list : [list]).forEach(e => SW.practice.events.push(Object.assign({ id: SW.newId("p"), at: SW.practice.clock }, e, { practice: true, seq: SW.practice.seq++ }))); SW.set({}); };
  SW.practiceTo = ms => { SW.practice.clock = ms; SW.set({}); };
  /* "now" for a group's day: the practice clock while practice runs on it, otherwise the real one */
  SW.nowFor = (gid, day) => (SW.practiceFor(gid, day) ? SW.practice.clock : SW.now());

  /* ---------- the plan ---------- */
  SW.dayKey = (gid, day) => gid + "_" + day;
  SW.dayDoc = (ws, gid, day) => ((ws || {}).days || {})[SW.dayKey(gid, day)] || null;
  /* people away (Schedule › Availability): users/{uid}/dispatchPeople/{driverId} { away: [{ id, from, to, why, state: "pending" |
     "approved" | "declined", by, at }] }. Only approved time away takes someone off a day; pending shows as a warning */
  const awayList = (ws, state, day) => Object.keys((ws || {}).people || {}).filter(id => (((ws.people[id] || {}).away) || [])
    .some(a => a && a.state === state && a.from <= day && day <= (a.to || a.from)));
  SW.awayOn = (ws, day) => awayList(ws, "approved", day);
  SW.awayPendingOn = (ws, day) => awayList(ws, "pending", day);
  /* a driver's regular week, from the tracker (the owner, Dec 20: every driver is expected to work all 6 days, Monday to Saturday):
     the tracker's days a week on the driver record ("days", counted from Monday, as the tracker counts a route's days); 6 when it
     doesn't say (a dispatcher's copy of the tracker doesn't carry it yet, so 6 there) */
  SW.weekDays = d => { const n = Math.round(Number((d || {}).days)); return n >= 1 && n <= 7 ? n : 6; };
  /* (v2, Dec 20) Dispatch owns each driver's work days (dispatchPeople/{id}.week, Monday = 0): SW.workWeek (texting.js) reads them, and
     the tracker's days a week only until they're set */
  SW.worksDay = (d, day, ws) => (SW.workWeek ? SW.workWeek(ws || SW.state.ws, d && d.id, d).indexOf(SW.dow(day)) >= 0 : SW.dow(day) < SW.weekDays(d));
  /* the group runs that day (a template on that weekday, or a date override that isn't a day off) */
  SW.groupWorks = (ws, g, day) => { const id = SW.tplIdOn(g, day); return !!(id && SW.tplById(ws, id)); };

  /* ---------- trucks aren't planned (the owner, Dec 20: a driver who swaps trucks is asked every morning which truck they're in) ----------
     The tracker can ask a driver each morning (driver record ckAsk "1": the check-in text asks for a picture of the truck number). Their
     route's truck is known at check-in, so the Schedule never ties them to one. A route shows a truck number only when its regular
     driver has a fixed truck in the tracker (not asked, and a truck set). A dispatcher's copy of the tracker (dispatchDirectory) doesn't
     say who is asked yet: there, every truck is known at check-in, unless the copy says it carries the flag (ws.dirAsks) */
  SW.truckKnown = ws => !!ws && (ws.mode !== "member" || !!ws.dirAsks);
  SW.routeTruck = (ws, s, regularId) => {
    if (!SW.truckKnown(ws) || !s || !s.truckId) return null;
    const t = (ws.trucks || []).find(x => x.id === s.truckId) || null; if (!t) return null;
    /* (v2) Ask which truck is Dispatch's setting now (SW.asksTruck, texting.js), the tracker's ckAsk until it's set */
    const asked = d => !!d && (SW.asksTruck ? SW.asksTruck(ws, d.id, d) : d.ckAsk === "1"), reg = regularId ? (ws.drivers || []).find(x => x.id === regularId) : null;
    return asked(reg) || (ws.drivers || []).some(x => x.truckId === s.truckId && asked(x)) ? null : t;
  };
  /* each route's regular driver: the tracker's plan for the group, nobody away ({ "storeId#n": driverId or "" }) */
  SW.regulars = (ws, g) => { const out = {}, n = {}; SW.dayPlan(ws, g).slots.forEach(s => { n[s.store.id] = n[s.store.id] == null ? 0 : n[s.store.id] + 1; out[s.store.id + "#" + n[s.store.id]] = s.driver ? s.driver.id : ""; }); return out; };

  /* ---------- a route that won't run (the owner, Dec 20: "the route doesn't run and I have to tell the contractor ahead of time. The
     sooner the better") ----------
     A route-day nobody can drive can be marked Won't run from the Schedule. It comes off that day's plan: the Morning board doesn't
     count it, and nobody is paid for it (Review the day shows it as not run). The contractor is to be told; until someone says they
     did, the Schedule and the Morning board remind. Each entry of a day's noRun: { sid, i, b (the decision: shared by the days decided
     together), at, by, why ("away" | "dayoff" | "nobody": why it had no driver), was (its regular driver), told: { at, by, how } | null,
     back: { at, by } | null (undone: it runs after all), toldBack: { at, by, how } | null (the contractor was told it runs after all) } */
  SW.noRunList = doc => (doc && Array.isArray(doc.noRun) ? doc.noRun.filter(x => x && x.sid) : []);
  SW.noRunKey = x => x.sid + "#" + (x.i | 0);

  /* a slot: one truck a store needs that day. key "storeId#n" (n from 0, in the store's truck order) */
  const mkSlot = (x, i, truckId, driverId) => ({ key: x.id + "#" + i, sid: x.id, i, store: x, start: x.start, truckId: truckId || "", driverId: driverId || "" });
  /* the day's plan: slots (the routes that run, in start order: what the Morning board, the Inbox and texting go by), all (every store
     truck that day, closed: true for a closed store, noRun: its entry for a route that won't run), noRun (those routes), standby, off,
     away, pending, closed, doc, source ("schedule": saved; "tracker": nothing saved yet) */
  SW.planFor = (ws, g, day, o) => {
    const doc = SW.dayDoc(ws, g.id, day), info = SW.groupInfo(ws, g), tid = SW.tplIdOn(g, day) || "";
    const away = SW.awayOn(ws, day), closed = doc && Array.isArray(doc.closed) ? doc.closed.slice() : [];
    const nr = {}; SW.noRunList(doc).forEach(x => { if (!x.back) nr[SW.noRunKey(x)] = x; });
    /* (a day's old draft is never read: changes count the moment they're saved) */
    const src = doc && Array.isArray(doc.slots) ? doc : null;
    let all, standby, off, source;
    if (src) {
      source = "schedule";
      /* each store's trucks as it has them now: a truck taken off drops out, a truck added comes in open */
      const saved = {}; src.slots.forEach(s => { saved[s.sid + "#" + (s.i | 0)] = s; });
      all = [];
      info.stores.forEach(x => { for (let i = 0; i < x.trucks; i++) { const s = saved[x.id + "#" + i]; all.push(mkSlot(x, i, s ? s.truckId : ((x.truckIds || [])[i] || ""), s ? s.driverId : "")); } });
      standby = (src.standby || []).filter(id => info.crew.some(c => c.id === id) && away.indexOf(id) < 0);
      off = (src.off || []).slice();
    } else {
      source = "tracker";
      const auto = SW.dayPlan(ws, g, day), n = {}, mine = new Set();
      all = auto.slots.map(s => { n[s.store.id] = n[s.store.id] == null ? 0 : n[s.store.id] + 1; const sl = mkSlot(s.store, n[s.store.id], s.truckId, s.driver ? s.driver.id : "");
        if (s.driver) mine.add(s.driver.id); if (s.dayoff) { mine.add(s.dayoff.id); sl.dayoffWas = s.dayoff.id; } return sl; });
      const spare = info.crew.filter(c => !mine.has(c.id) && away.indexOf(c.id) < 0 && SW.worksDay(c, day, ws));
      standby = spare.slice(0, info.backups).map(c => c.id);
      const used = new Set(all.map(s => s.driverId).filter(id => id && away.indexOf(id) < 0));
      off = info.crew.filter(c => !used.has(c.id) && standby.indexOf(c.id) < 0).map(c => c.id);
    }
    /* time off approved for the day: their route opens and they're off standby, until it ends (the saved plan keeps them on it) */
    all.forEach(s => { if (s.driverId && away.indexOf(s.driverId) >= 0) { s.awayWas = s.driverId; s.driverId = ""; } });
    /* (v2) a route offer the driver took by texting TAKE (texting/offers, status "taken": the first TAKE wins) covers that route that
       day, unless the route was given back to its driver and the cover was told (SW.coversOn, texting.js). s.cover says who and why;
       s.coverWas is who the plan had on it. o.real: never practice offers (the texting list is written from real records only) */
    const covers = SW.coversOn ? SW.coversOn(ws, g.id, day, o) : [];
    covers.forEach(c => {
      const s = all.find(x => x.key === c.slotKey) || (c.forId ? all.find(x => x.driverId === c.forId || x.awayWas === c.forId || x.dayoffWas === c.forId) : null);
      if (!s || (s.cover && s.cover.at <= c.at)) return;
      if (s.driverId && s.driverId !== c.takerId) s.coverWas = s.driverId;
      all.forEach(x => { if (x !== s && x.driverId === c.takerId) x.driverId = ""; });
      s.driverId = c.takerId; s.cover = c;
    });
    if (covers.length) { const took = new Set(all.filter(s => s.cover).map(s => s.cover.takerId)); standby = standby.filter(id => !took.has(id)); off = off.filter(id => !took.has(id)); }
    all.forEach(s => { s.closed = closed.indexOf(s.sid) >= 0; s.noRun = !s.closed && nr[s.key] || null; });
    all.sort((a, b) => (SW.mins(a.start) == null ? -1 : SW.mins(a.start)) - (SW.mins(b.start) == null ? -1 : SW.mins(b.start)) || SW.storeShort(a.store.s, ws.stores).localeCompare(SW.storeShort(b.store.s, ws.stores)) || a.i - b.i);
    const slots = all.filter(s => !s.closed && !s.noRun);
    return { gid: g.id, day, tid, info, source, slots, all, noRun: all.filter(s => s.noRun), standby, off, away, pending: SW.awayPendingOn(ws, day), closed, doc, published: (doc && doc.published) || 0 };
  };
  /* a day that has started can't be planned any more: past days, and today once its texts or its first start have begun (the
     Morning board runs it then, so an offer or a reply never loses its truck under it) */
  SW.dayLock = (ws, g, day, all) => {
    const t = SW.todayIn(g.tz);
    if (day < t) return "past";
    if (day > t) return "";
    if (((ws || {}).events || []).some(e => e && e.gid === g.id && e.day === day)) return "running";
    const first = Math.min(...(all || SW.planFor(ws, g, day).all).map(s => SW.mins(s.start)).filter(x => x != null));
    return isFinite(first) && SW.nowMinsIn(g.tz) >= first ? "running" : "";
  };

  /* ---------- what the Schedule asks for: routes nobody drives, and the contractor still to be told ----------
     SW.routeNeeds(ws, g, { from, to }) → {
       open: [{ key, sid, slot, days: [{ day, why: "away" | "dayoff" | "nobody", was (the route's regular driver) }], first, last }]
             each route's runs of days with no driver, from today on and not started yet, earliest first (a day the route doesn't run,
             a closed store or a day off for the group, doesn't break a run; a day it has a driver or won't run does),
       tell: SW.tellItems(ws, g) }
     The days looked at: four weeks from today, or to the last day of anyone's time off when that's later (three months at most). */
  SW.tellItems = (ws, g) => {
    const today = SW.todayIn(g.tz), by = {};
    Object.values((ws || {}).days || {}).forEach(doc => {
      if (!doc || doc.gid !== g.id || !doc.day || doc.day < today) return;
      SW.noRunList(doc).forEach(x => {
        const kind = !x.back && !x.told ? "off" : x.back && x.told && !x.toldBack ? "back" : "";
        if (!kind) return;
        const key = SW.noRunKey(x), b = x.b || key + "|" + doc.day, id = kind + "|" + b;
        const t = by[id] || (by[id] = { b, kind, key, sid: x.sid, i: x.i | 0, days: [], whys: [], was: [] });
        t.days.push(doc.day); t.whys.push(x.why || ""); if (x.was && t.was.indexOf(x.was) < 0) t.was.push(x.was);
      });
    });
    return Object.values(by).map(t => { t.days.sort(); t.first = t.days[0]; t.last = t.days[t.days.length - 1]; t.why = t.whys.every(w => w === t.whys[0]) ? t.whys[0] : ""; return t; })
      .sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : a.kind < b.kind ? 1 : a.kind > b.kind ? -1 : String(a.b).localeCompare(String(b.b))));
  };
  SW.routeNeeds = (ws, g, o) => {
    o = o || {};
    const today = SW.todayIn(g.tz), from = o.from && o.from > today ? o.from : today;
    let to = o.to;
    if (!to) {
      to = SW.addDays(today, 27);
      SW.groupInfo(ws, g).crew.forEach(c => ((((ws.people || {})[c.id]) || {}).away || []).forEach(a => { if (a && a.state === "approved" && (a.to || a.from) > to) to = a.to || a.from; }));
      const cap = SW.addDays(today, 91); if (to > cap) to = cap;
    }
    const reg = SW.regulars(ws, g), runs = {}, open = [], drivers = ws.drivers || [];
    for (let d = from; d <= to; d = SW.addDays(d, 1)) {
      if (!SW.groupWorks(ws, g, d)) continue;
      const p = SW.planFor(ws, g, d);
      if (SW.dayLock(ws, g, d, p.all)) continue;   /* (today once it's running: the Morning board has it) */
      p.slots.forEach(s => {
        if (s.driverId) { delete runs[s.key]; return; }
        const was = s.awayWas || s.dayoffWas || reg[s.key] || "";
        const why = s.awayWas ? "away" : s.dayoffWas || (was && !SW.worksDay(drivers.find(x => x.id === was), d, ws)) ? "dayoff" : "nobody";
        let r = runs[s.key];
        if (!r) { r = runs[s.key] = { key: s.key, sid: s.sid, slot: s, days: [] }; open.push(r); }
        r.days.push({ day: d, why, was });
      });
      p.noRun.forEach(s => { delete runs[s.key]; });
    }
    open.forEach(r => { r.first = r.days[0].day; r.last = r.days[r.days.length - 1].day; });
    open.sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : 0) || (SW.mins(a.slot.start) == null ? -1 : SW.mins(a.slot.start)) - (SW.mins(b.slot.start) == null ? -1 : SW.mins(b.slot.start)) || String(a.key).localeCompare(String(b.key)));
    return { open, tell: SW.tellItems(ws, g), from, to };
  };

  /* ---------- saving (each returns one write for SW.data.commit; the doc's other fields are kept as they are) ---------- */
  const patchWrite = (coll, id, cur, patch, base) => ({ coll, id, v: cur ? cur.v | 0 : 0, data: clean(Object.assign(cur ? strip(cur) : (base || {}), patch)) });
  /* a day's plan, its closed stores or its routes that won't run: SW.dayDocWrite(ws, gid, day, { slots, standby, off }). A draft saved
     before Dec 20 comes off with the day's next save, whatever it is */
  SW.dayDocWrite = (ws, gid, day, patch) => patchWrite("dispatchDays", SW.dayKey(gid, day), SW.dayDoc(ws, gid, day), Object.assign({ draft: undefined }, patch), { gid, day });
  /* a person's time away: SW.personWrite(ws, driverId, { away: [...] }) */
  SW.personWrite = (ws, driverId, patch) => patchWrite("dispatchPeople", driverId, ((ws || {}).people || {})[driverId] || null, patch, {});
  /* a driver's conversation settings (the Inbox): users/{uid}/dispatchThreads/{driverId} { read (ms: read up to), paused: { at, by,
     until } | null, done: [reply ids answered without a text] } */
  SW.threadWrite = (ws, driverId, patch) => patchWrite("dispatchThreads", driverId, ((ws || {}).threads || {})[driverId] || null, patch, {});
  /* closing a store for one day (screen 15): the day's plan loses that store's trucks; the store itself stays as it is */
  SW.closeStoreWrite = (ws, gid, day, sid) => { const d = SW.dayDoc(ws, gid, day), closed = (d && Array.isArray(d.closed) ? d.closed : []).filter(x => x !== sid).concat([sid]); return SW.dayDocWrite(ws, gid, day, { closed }); };
  SW.reopenStoreWrite = (ws, gid, day, sid) => { const d = SW.dayDoc(ws, gid, day); return SW.dayDocWrite(ws, gid, day, { closed: (d && Array.isArray(d.closed) ? d.closed : []).filter(x => x !== sid) }); };
  /* new events for a group's day. Build the list once and keep the same ids and mark if a save is tried again, so a second tap
     or a lost answer saves once. In practice they go to this page's memory instead (nothing is saved or texted) */
  SW.newEvent = (gid, day, f) => clean(Object.assign({ id: SW.newId("e"), gid, day, at: SW.nowFor(gid, day), by: (SW.state.user || {}).uid || "" }, f));
  /* a save tried again with the same mark sends exactly the same writes, so it's recognised as done. After a refusal because
     another phone acted first (code "stale"), look at the morning again and start a new action with a new mark */
  const sent = new Map();
  SW.dayWrite = (ws, gid, day, list, mark) => {
    const evs = (Array.isArray(list) ? list : [list]).map(e => (e && e.id && e.gid ? e : SW.newEvent(gid, day, e)));
    if (!evs.length) return Promise.resolve("nothing");
    if (SW.practiceFor(gid, day)) {
      if (mark && sent.has("p" + mark)) return Promise.resolve("practice");
      if (mark) sent.set("p" + mark, 1);
      SW.practiceAdd(evs); return Promise.resolve("practice");
    }
    mark = mark || SW.newId("m");
    let writes = sent.get(mark);
    if (!writes) {
      const key = SW.dayKey(gid, day), live = ((ws || {}).live || {})[key] || null;
      writes = evs.map(e => ({ coll: "dispatchEvents", id: e.id, v: 0, data: e }))
        .concat([{ coll: "dispatchLive", id: key, v: live ? live.v | 0 : 0, data: { gid, day, n: (live ? live.n | 0 : 0) + evs.length, last: evs[evs.length - 1].id } }]);
      sent.set(mark, writes);
      if (sent.size > 100) sent.delete(sent.keys().next().value);
    }
    return SW.data.commit(writes, mark);
  };

  /* ---------- what happened ---------- */
  /* a day's events in order. While practice runs on that day, only the practice ones (practice never mixes with real records).
     Equal times keep the order they were written in, then the id, so a list never reshuffles */
  const order = (a, b) => a.at - b.at || (a.seq || 0) - (b.seq || 0) || String(a.id).localeCompare(String(b.id));
  SW.eventOrder = order;
  SW.eventsFor = (ws, gid, day) => (SW.practiceFor(gid, day) ? SW.practice.events.slice() : (((ws || {}).events) || []).filter(e => e && e.gid === gid && e.day === day)).sort(order);
  /* one driver's texts both ways, oldest first: o.practice for the practice morning's (they're never shown together) */
  SW.threadFor = (ws, driverId, o) => (o && o.practice ? SW.practice.events : (((ws || {}).events) || []))
    .filter(e => e && e.driverId === driverId && (e.kind === "text" || e.kind === "reply" || e.kind === "status")).sort(order);
  /* a text's delivery: its own status, then any later answer from the texting service */
  SW.deliveryOf = (events, textId) => { let st = ""; events.forEach(e => { if (e.id === textId && e.kind === "text") st = e.status || "sent"; if (e.kind === "status" && e.ref === textId) st = e.status || st; }); return st; };

  /* ---------- the words of a text, filled in for a driver ---------- */
  SW.fillVals = (ws, g, slot, driverId, extra) => {
    const d = (ws.drivers || []).find(x => x.id === driverId) || {}, tk = slot ? (ws.trucks || []).find(x => x.id === slot.truckId) : null;
    return Object.assign({ "{First Name}": SW.first(d.name), "{Store}": slot ? SW.storeShort(slot.store.s, ws.stores) : "", "{Start Time}": slot && SW.mins(slot.start) != null ? SW.clock(slot.start) : "",
      "{Truck}": tk ? T(tk.unit) : "", "{Group}": g ? g.name : "", "{Company}": ws.company || "", "{Store Count}": g ? String(SW.groupInfo(ws, g).stores.length) : "" }, extra || {});
  };
  SW.textFor = (ws, g, day, step, slot, driverId, extra) => {
    const t = SW.tplById(ws, SW.tplIdOn(g, day)), v = t ? SW.tplVer(t, day) : SW.tplDefault();
    return SW.fillText(((v || {})[step] || {}).text || "", SW.fillVals(ws, g, slot, driverId, extra));
  };
  /* what a driver's reply counts as, from the words the text asked for and the template's other words ("NOT WORKING" for OUT) */
  SW.replyWord = (v, step, body, media) => {
    const words = T(body).toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
    if (!words && media && media.length) return "PICTURE";
    const also = (((v || {})[step === "remind" ? "ready" : step] || {}).also) || {}, asks = (SW.STEP[step] || {}).asks || [];
    for (const w of asks.concat(["YES", "OUT", "READY", "IN", "NO", "DONE"])) { if (words === w || (also[w] || []).indexOf(words) >= 0) return w; }
    if (media && media.length && step === "arrive") return "PICTURE";
    return "other";
  };

  /* ---------- the day's state: every count, row, alert and history comes from here ----------
     SW.dayState(ws, g, day, { now }) →
       { gid, day, tz, now, plan, tpl, v (the template's texts for that day), practice, synced (false while this phone is still
         catching up with another's save: wait before acting),
         slots: [{ key, sid, i, store, start, startMs, truckId, truck, planned (the plan's driver), driverId (who has the truck now,
                   "" when open), was (the driver who had it before), backup (true: a standby driver took it), state, label, tone,
                   since (ms of the event behind the state), reason ("out" | "away" | "nobody" | "removed" for an open truck), confirmAt,
                   readyAt, inAt, outAt, readyText { id, at, status }, reminders [{ id, at, status }] (these three are the current
                   driver's: they start over when the truck changes hands), canText (the current driver can be texted: SW.canText),
                   noTexts ("" or why not), readyDue (ms: when the readiness text is due; 0 when the driver can't be texted), closesAt
                   (ms: when its reply window closes; 0 when they can't be texted: no window), missed (start passed without a check-in;
                   never for a driver who can't be texted, since they can't text IN), offer (the open one)
                   { id, to, at, until, status, ref (its text), auto, delivery (its text's delivery) }, offers [every offer, status
                   open | accepted | declined | expired], accepted { by, at, offerId, manual }, calls [{ id, at, driverId, outcome,
                   note }], escalations [{ id, at, status, note, auto }], events [this truck's events] }]   in start order (the
                   board puts problems first)
         standby: [{ driverId, state: "free" | "offered" | "assigned" | "released" | "out", readyAt, checkText, offer, slotKey (the
                     truck offered or taken), declined [slotKeys], expired [slotKeys], releasedAt, canText, noTexts }],
         counts: { slots, covered (trucks with a driver), checkedIn, backupsFree },
         problems: [{ kind: "out" | "offer" | "late" | "delivery" | "noreply" | "missed", slotKey, driverId, at, noBackup (an open
                   truck nobody on standby can take: see SW.candidatesFor) }] most urgent first,
         late: [{ id, driverId, slotKey, at, word, body, open (the truck has no driver now), resolved }],
         others: [{ id, driverId, at, body }]  replies that aren't a reply word (they need a person),
         release: { ready (every truck checked in), driving [standby ids who took a truck], waiting [standby ids still free] },
         events } */
  /* notext: the driver can't be texted (see SW.canText) and hasn't said by phone that they're coming: dispatch confirms by phone
     (an earlier confirmation stays in confirmAt, but today's texts can't reach them) */
  SW.SLOT_LOOK = { in: ["green", "Checked in"], backup: ["violet", "Backup sent"], offer: ["amber", "Awaiting reply"], out: ["red", "No driver"],
    delivery: ["amber", "Delivery issue"], noreply: ["amber", "No reply"], ready: ["blue", "Ready"], confirmed: ["slate", "Confirmed"], notext: ["gray", "Call to confirm"], scheduled: ["gray", "Scheduled"] };
  SW.dayState = (ws, g, day, o) => {
    const tz = g.tz || SW.deviceTz() || "America/New_York", now = o && o.now != null ? o.now : SW.nowFor(g.id, day);
    const plan = SW.planFor(ws, g, day), t = SW.tplById(ws, plan.tid), v = t ? SW.tplVer(t, day) : null, r = (v && v.ready) || {};
    const all = SW.eventsFor(ws, g.id, day), evs = all.filter(e => e.at <= now);
    const slots = plan.slots.map(s => Object.assign({}, s, {
      startMs: SW.mins(s.start) == null ? null : SW.msAt(day, SW.mins(s.start), tz), truck: (ws.trucks || []).find(x => x.id === s.truckId) || null,
      planned: s.driverId, was: "", backup: false, state: "", since: 0, reason: s.driverId ? "" : "nobody",
      confirmAt: 0, readyAt: 0, inAt: 0, outAt: 0, readyText: null, reminders: [], readyDue: 0, closesAt: 0, missed: false,
      offer: null, offers: [], accepted: null, calls: [], escalations: [], events: [] }));
    const byKey = {}; slots.forEach(s => { byKey[s.key] = s; });
    /* a tracker driver away that day leaves their own truck open */
    if (plan.source === "tracker") slots.forEach(s => { if (s.driverId) return; const d = (ws.drivers || []).find(x => x.truckId && x.truckId === s.truckId && plan.away.indexOf(x.id) >= 0); if (d) { s.reason = "away"; s.was = d.id; } });
    /* …and on a saved day, a driver whose time away was approved after it was planned */
    slots.forEach(s => { if (!s.driverId && s.awayWas) { s.reason = "away"; s.was = s.awayWas; } });
    const holding = id => slots.find(s => s.driverId === id) || null;
    const sb = {}; plan.standby.forEach(id => { const c = SW.canText(ws, id); sb[id] = { driverId: id, state: "free", readyAt: 0, checkText: null, offer: null, slotKey: "", declined: [], expired: [], releasedAt: 0, canText: c.ok, noTexts: c.why }; });
    const offers = {}, late = [], others = [], resolved = {};
    /* the truck opens: the driver who had it is kept as "was", and their readiness texts stop counting for the truck (the history
       keeps them in its events) */
    const reopen = (s, e, who) => Object.assign(s, { was: who, driverId: "", backup: false, outAt: e.at, reason: "out", since: e.at, accepted: null, readyAt: 0, inAt: 0,
      confirmAt: 0, readyText: null, reminders: [] });
    const lastTextTo = (id, at) => { let x = null; evs.forEach(e => { if (e.kind === "text" && e.driverId === id && e.at <= at) x = e; }); return x; };
    evs.forEach(e => {
      const s = e.slotKey ? byKey[e.slotKey] : null;
      if (e.kind === "resolve" && e.ref) resolved[e.ref] = e;
      /* a call logged by dispatch: what the driver said on the phone counts the way their text would have */
      if (e.kind === "call") {
        const h = s && s.driverId === e.driverId ? s : holding(e.driverId), at = s || h, out = ((e.data || {}).outcome) || "";
        if (at) { at.calls.push({ id: e.id, at: e.at, driverId: e.driverId, outcome: out, note: e.note || "" }); at.events.push(e); }
        if (h && h.driverId === e.driverId) {
          if (out === "out") { const b = sb[e.driverId]; if (h.backup && b) Object.assign(b, { state: "out", slotKey: "" }); reopen(h, e, e.driverId); }
          else if (out === "ready" && !h.readyAt) h.readyAt = e.at;
          else if (out === "in" && !h.inAt) { h.inAt = e.at; h.since = e.at; }
        }
        return;
      }
      /* dispatch took a driver off a truck */
      if (e.kind === "remove" && s) {
        s.events.push(e);
        if (s.driverId && s.driverId === e.driverId) { const b = sb[e.driverId]; if (s.backup && b) Object.assign(b, { state: "out", slotKey: "" }); reopen(s, e, e.driverId); s.reason = "removed"; }
        return;
      }
      if (e.kind === "escalate" && s) { s.escalations.push({ id: e.id, at: e.at, status: e.status || "sent", note: e.note || "", auto: !!e.auto }); s.events.push(e); return; }
      if (e.kind === "text") {
        const h = s || holding(e.driverId);
        if (h && h.driverId === e.driverId) {
          if (e.step === "ready") h.readyText = { id: e.id, at: e.at };
          else if (e.step === "remind") h.reminders.push({ id: e.id, at: e.at });
          h.events.push(e);
        }
        if (sb[e.driverId] && e.step === "standby") sb[e.driverId].checkText = { id: e.id, at: e.at };
        return;
      }
      if (e.kind === "reply") {
        const w0 = String(e.word || "other"), w = w0.toLowerCase() === "other" ? "other" : w0.toUpperCase(), h = holding(e.driverId), b = sb[e.driverId];
        const step = e.step || ((lastTextTo(e.driverId, e.at) || {}).step) || "";
        if (h) {
          h.events.push(e);
          if (w === "OUT") { if (h.backup && b) Object.assign(b, { state: "out", slotKey: "" }); reopen(h, e, e.driverId); return; }
          if (w === "IN" || w === "PICTURE") { if (!h.inAt) { h.inAt = e.at; h.since = e.at; } return; }
          if (w === "READY") { if (!h.readyAt) h.readyAt = e.at; return; }
          if (w === "YES" && (step === "confirm" || step === "accepted" || step === "offer")) { if (!h.confirmAt) h.confirmAt = e.at; return; }
          if (w === "YES" || w === "DONE" || w === "NO") return;
          others.push({ id: e.id, driverId: e.driverId, at: e.at, body: e.body || "" });
          return;
        }
        if (b) {
          if (w === "READY") { if (!b.readyAt) b.readyAt = e.at; return; }
          if (w === "OUT") { if (b.state === "free") b.state = "out"; return; }
          const open = Object.values(offers).find(x => x.to === e.driverId && x.status === "open");
          if ((w === "YES" || w === "NO") && open) return;   /* the offer's own accept or decline record decides */
          if (w === "YES") { const gone = Object.values(offers).filter(x => x.to === e.driverId && x.status !== "open" && x.status !== "accepted").pop(); if (gone) { late.push({ id: e.id, driverId: e.driverId, slotKey: gone.slotKey, at: e.at, word: w, body: e.body || "", open: !byKey[gone.slotKey].driverId }); return; } }
          if (w === "other") others.push({ id: e.id, driverId: e.driverId, at: e.at, body: e.body || "" });
          return;
        }
        /* someone who no longer has a truck: the driver who said OUT, or one who was replaced */
        const lost = slots.find(x => x.was === e.driverId);
        if (lost && (w === "YES" || w === "READY" || w === "IN" || w === "PICTURE" || w === "other")) {
          lost.events.push(e);
          late.push({ id: e.id, driverId: e.driverId, slotKey: lost.key, at: e.at, word: w, body: e.body || "", open: !lost.driverId });
          return;
        }
        if (w === "other") others.push({ id: e.id, driverId: e.driverId, at: e.at, body: e.body || "" });
        return;
      }
      if (e.kind === "offer" && s) {
        const of = { id: e.id, to: e.driverId, at: e.at, until: e.until || 0, status: "open", slotKey: s.key, ref: e.ref || "", auto: !!e.auto, delivery: "" };
        offers[e.id] = of; s.offers.push(of); s.offer = of; s.events.push(e);
        if (sb[e.driverId]) Object.assign(sb[e.driverId], { state: "offered", offer: of, slotKey: s.key });
        return;
      }
      if ((e.kind === "accept" || e.kind === "decline" || e.kind === "expire") && s) {
        const of = offers[e.ref] || s.offers.find(x => x.to === e.driverId && x.status === "open") || null, b = sb[e.driverId];
        s.events.push(e);
        if (of && of.status !== "open") return;   /* the first answer counts */
        if (of) of.status = e.kind === "accept" ? "accepted" : e.kind === "decline" ? "declined" : "expired";
        if (s.offer && (!of || s.offer.id === of.id)) s.offer = null;
        if (e.kind === "accept") {
          if (s.driverId) return;   /* the truck already has a driver: never two */
          Object.assign(s, { driverId: e.driverId, backup: !!b, accepted: { by: e.driverId, at: e.at, offerId: of ? of.id : e.ref || "" }, since: e.at, readyAt: 0, inAt: 0 });
          if (b) Object.assign(b, { state: "assigned", slotKey: s.key, offer: null });
        } else if (b) {
          b[e.kind === "decline" ? "declined" : "expired"].push(s.key);
          if (b.state === "offered") Object.assign(b, { state: "free", offer: null, slotKey: "" });
        }
        return;
      }
      if (e.kind === "assign" && s) {
        s.events.push(e);
        if (s.driverId) return;
        const b = sb[e.driverId];
        /* (the plan's own driver put back on their truck was confirmed by the person who did it: they count as ready) */
        Object.assign(s, { driverId: e.driverId, backup: !!b, accepted: { by: e.driverId, at: e.at, offerId: "", manual: true }, since: e.at, readyAt: e.driverId === s.planned ? e.at : 0, inAt: 0 });
        if (b) Object.assign(b, { state: "assigned", slotKey: s.key, offer: null });
        return;
      }
      if (e.kind === "release" && sb[e.driverId]) { if (sb[e.driverId].state !== "assigned") Object.assign(sb[e.driverId], { state: "released", releasedAt: e.at }); return; }
      if (s) s.events.push(e);
    });
    /* an offer past its time has run out even before its record arrives */
    Object.values(offers).forEach(of => {
      if (of.status !== "open" || !of.until || now < of.until) return;
      of.status = "expired"; const s = byKey[of.slotKey]; if (s && s.offer && s.offer.id === of.id) s.offer = null;
      const b = sb[of.to]; if (b && b.state === "offered" && b.offer && b.offer.id === of.id) { b.expired.push(of.slotKey); Object.assign(b, { state: "free", offer: null, slotKey: "" }); }
    });
    /* each truck's state, in the guide's order of evidence (CORE.md › Coverage states that must stay distinct) */
    const n = Math.max(0, r.reminders | 0), wait = Math.max(0, r.wait | 0), escal = Math.max(0, r.escalate | 0);
    Object.values(offers).forEach(of => { if (of.ref) of.delivery = SW.deliveryOf(evs, of.ref); });
    slots.forEach(s => s.escalations.forEach(x => { evs.forEach(e => { if (e.kind === "status" && e.ref === x.id && e.status) x.status = e.status; }); }));
    slots.forEach(s => {
      const ct = s.driverId ? SW.canText(ws, s.driverId) : { ok: true, why: "" };
      s.canText = ct.ok; s.noTexts = ct.why;
      if (s.readyText) s.readyText.status = SW.deliveryOf(evs, s.readyText.id);
      s.reminders.forEach(x => { x.status = SW.deliveryOf(evs, x.id); });
      /* (a driver who can't be texted gets no readiness text and has no reply window) */
      s.readyDue = s.startMs != null && v && s.canText ? s.startMs - (r.before | 0) * 60000 : 0;
      s.closesAt = s.readyText && s.canText ? s.readyText.at + (n ? wait * n + escal : wait) * 60000 : 0;
      const failed = !!s.readyText && (s.readyText.status === "failed" || (s.reminders.length > 0 && s.reminders[s.reminders.length - 1].status === "failed"));
      if (s.inAt) s.state = "in";
      else if (!s.driverId) s.state = s.offer ? "offer" : "out";
      /* a standby driver who took the truck, or anyone else put on it in place of the plan's driver */
      else if (s.backup || (s.accepted && s.driverId !== s.planned)) s.state = "backup";
      else if (s.readyAt) s.state = "ready";
      else if (!s.canText) s.state = "notext";   /* never a no-reply or a delivery problem; confirmed by phone today */
      else if (failed) s.state = "delivery";
      else if (s.readyText && now >= s.closesAt) s.state = "noreply";
      else if (s.confirmAt) s.state = "confirmed";
      else s.state = "scheduled";
      if (!s.since) s.since = s.state === "ready" ? s.readyAt : s.state === "confirmed" ? s.confirmAt : s.state === "noreply" ? s.closesAt : s.state === "delivery" ? s.readyText.at : 0;
      s.missed = s.state !== "in" && !!s.driverId && s.canText && s.startMs != null && now >= s.startMs;
      s.tone = SW.SLOT_LOOK[s.state][0]; s.label = SW.SLOT_LOOK[s.state][1];
    });
    /* (whether a late reply's truck has a driver is read at the end, so it says how things stand now) */
    late.forEach(x => { x.resolved = !!resolved[x.id]; x.open = !!byKey[x.slotKey] && !byKey[x.slotKey].driverId; });
    const standby = plan.standby.map(id => sb[id]);
    const counts = { slots: slots.length, covered: slots.filter(s => s.driverId).length, checkedIn: slots.filter(s => s.state === "in").length, backupsFree: standby.filter(b => b.state === "free").length };
    const RANK = { out: 0, offer: 1, late: 2, delivery: 3, noreply: 3, missed: 4 };
    const problems = [];
    const out = { gid: g.id, day, tz, now, plan, tpl: t, v, practice: SW.practiceFor(g.id, day), slots, standby, counts, problems, late, others, events: evs };
    slots.forEach(s => {
      if (s.state === "out" || s.state === "offer" || s.state === "delivery" || s.state === "noreply") problems.push({ kind: s.state, slotKey: s.key, driverId: s.driverId || s.was, at: s.since, noBackup: s.state === "out" && (c => !c.ok.length && !c.phone.length)(SW.candidatesFor(out, s.key)) });
      else if (s.missed) problems.push({ kind: "missed", slotKey: s.key, driverId: s.driverId, at: s.startMs });
    });
    late.filter(x => !x.resolved).forEach(x => problems.push({ kind: "late", slotKey: x.slotKey, driverId: x.driverId, at: x.at }));
    const startOf = k => (byKey[k] && byKey[k].startMs) || 0;
    problems.sort((a, b) => RANK[a.kind] - RANK[b.kind] || startOf(a.slotKey) - startOf(b.slotKey) || a.at - b.at);
    const live = ((ws || {}).live || {})[SW.dayKey(g.id, day)];
    out.synced = SW.practiceFor(g.id, day) || !live || all.length >= (live.n | 0);
    out.release = { ready: slots.length > 0 && slots.every(s => s.state === "in"), driving: standby.filter(b => b.state === "assigned").map(b => b.driverId), waiting: standby.filter(b => b.state === "free" || b.state === "offered").map(b => b.driverId) };
    return out;
  };

  /* ---------- who can take an open truck ----------
     SW.candidatesFor(st, slotKey) → { ok: [{ driverId, readyAt }] the standby drivers who can be offered it by text, those who said
     READY first; phone: [{ driverId, why }] free standby drivers who can't be texted (why: as SW.canText): never offered
     automatically, but dispatch can call them and put them on the truck by hand; out: [{ driverId, why, slotKey, at }] everyone
     else on standby and why not: "covering" (took another truck: slotKey),
     "offered" (an offer for another truck is waiting: slotKey), "offeredHere" (this truck's own open offer), "declined" (said NO to
     this truck), "expired" (didn't answer this truck's offer), "out" (said OUT or was taken off a truck), "released", "silent" (the
     standby check went out and they haven't said READY: the template keeps them off routes until they answer) } */
  SW.candidatesFor = (st, slotKey) => {
    const ok = [], out = [], phone = [], asks = !!(st.v && st.v.standby);
    (st.standby || []).forEach((b, i) => {
      const id = b.driverId;
      if (b.state === "assigned") out.push({ driverId: id, why: "covering", slotKey: b.slotKey });
      else if (b.state === "released") out.push({ driverId: id, why: "released", at: b.releasedAt });
      else if (b.state === "out") out.push({ driverId: id, why: "out" });
      else if (b.state === "offered") out.push({ driverId: id, why: b.slotKey === slotKey ? "offeredHere" : "offered", slotKey: b.slotKey, at: b.offer ? b.offer.at : 0 });
      else if (b.declined.indexOf(slotKey) >= 0) out.push({ driverId: id, why: "declined", slotKey });
      else if (b.expired.indexOf(slotKey) >= 0) out.push({ driverId: id, why: "expired", slotKey });
      else if (b.canText === false) phone.push({ driverId: id, why: b.noTexts });
      else if (asks && b.checkText && !b.readyAt) out.push({ driverId: id, why: "silent", at: b.checkText.at });
      else ok.push({ driverId: id, readyAt: b.readyAt, i });
    });
    ok.sort((a, b) => (a.readyAt || Infinity) - (b.readyAt || Infinity) || a.i - b.i);
    return { ok: ok.map(x => ({ driverId: x.driverId, readyAt: x.readyAt })), phone, out };
  };

  /* ---------- the automatic texts a template sends (practice uses this now; the texting helper will in batch 9) ----------
     SW.dueTexts(ws, g, day, now) → the texts due by `now` that haven't gone out yet: [{ step, driverId, slotKey, at (ms: when it
       was due), n (a reminder's number), key (step|driver|truck|n: the same text always has the same key, so it's sent once), body
       (its words, from SW.textFor) }], oldest first. Covered: the evening confirmation (only the evening before: it says
       "tomorrow"), the readiness check (start minus its "before"), a reminder every "wait" minutes while the driver is silent,
       the standby check (the first start minus its "before") and the at-store check-in at start if they aren't in. A text that's
       no longer needed is left out: the driver already said READY or OUT, is in, was replaced, or the store is closed that day.
       Nothing is ever due for a driver who can't be texted (SW.canText).
     SW.nextTexts(ws, g, day, now) → the same texts still to come after `now` (for "Up next"). */
  const STEP_ORDER = ["confirm", "standby", "ready", "remind", "arrive"];
  function textsBetween(ws, g, day, now, from, to, predict) {
    const st = SW.dayState(ws, g, day, { now }), v = st.v; if (!v) return [];
    const tz = st.tz, r = v.ready || {}, list = [];
    const sentTo = (step, id, key) => st.events.some(e => e.kind === "text" && e.step === step && e.driverId === id && (!key || !e.slotKey || e.slotKey === key));
    const repliedSince = (id, at) => st.events.some(e => e.kind === "reply" && e.driverId === id && e.at >= at);
    const push = (step, id, s, at, k) => { if (at == null || at < from || at > to || !SW.canText(ws, id).ok) return;
      list.push({ step, driverId: id, slotKey: s ? s.key : "", at, n: k || 0, key: [step, id, s ? s.key : "", k || ""].join("|"), body: SW.textFor(ws, g, day, step, s, id) }); };
    const own = s => s.driverId && s.driverId === s.planned && !s.backup && !s.accepted;
    const midnight = SW.msAt(day, 0, tz);   /* the evening confirmation says "tomorrow": it only goes out the evening before */
    st.slots.forEach(s => {
      if (s.startMs == null) return;
      if (v.confirm && own(s) && now < midnight && !s.confirmAt && !s.readyAt && !s.inAt && !s.readyText && !sentTo("confirm", s.driverId, s.key)) {
        push("confirm", s.driverId, s, SW.msAt(day, (SW.mins(v.confirm.clock) == null ? 1080 : SW.mins(v.confirm.clock)) - 1440, tz));
      }
      if (own(s) && !s.readyText && !s.readyAt && !s.inAt && !sentTo("ready", s.driverId, s.key)) push("ready", s.driverId, s, s.readyDue);
      const nr = Math.max(0, r.reminders | 0), wait = Math.max(0, r.wait | 0);
      if (nr && wait && own(s) && !s.readyAt && !s.inAt && s.state !== "delivery" && (s.readyText || predict) && !(s.readyText && repliedSince(s.driverId, s.readyText.at))) {
        const base = s.readyText ? s.readyText.at : s.readyDue;
        for (let k = s.reminders.length + 1; k <= nr; k++) push("remind", s.driverId, s, base + wait * k * 60000, k);
      }
      if (v.arrive && s.driverId && !s.inAt && !sentTo("arrive", s.driverId, s.key)) push("arrive", s.driverId, s, s.startMs);
    });
    if (v.standby) {
      const starts = st.slots.map(s => s.startMs).filter(x => x != null);
      if (starts.length) {
        const at = Math.min(...starts) - (v.standby.before | 0) * 60000;
        st.standby.forEach(b => { if (b.state === "free" && !b.readyAt && !b.checkText && !sentTo("standby", b.driverId)) push("standby", b.driverId, null, at); });
      }
    }
    return list.sort((a, b) => a.at - b.at || STEP_ORDER.indexOf(a.step) - STEP_ORDER.indexOf(b.step) || String(a.key).localeCompare(String(b.key)));
  }
  SW.dueTexts = (ws, g, day, now) => textsBetween(ws, g, day, now, -Infinity, now, false);
  SW.nextTexts = (ws, g, day, now) => textsBetween(ws, g, day, now, now + 1, Infinity, true);
})(window.SW);
