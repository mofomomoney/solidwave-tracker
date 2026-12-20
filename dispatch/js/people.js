/* SolidWave Dispatch, batch 8: People and access (phone). Screens 39 (Crew reliability), 40 (Driver history) and 41 (Team access),
   and what the design leaves to the nearest patterns: the team list, an invite, the join page for the invited person, one shift's
   "What happened" with a documented correction, the exceptions list, and the owner's read-only preview of a dispatcher's view.
   53 is the computer layout: later.
   Reliability reads the real records only (never a practice morning) through the day model (SW.dayState): each readiness check (a
   driver on a truck) or standby check (a driver on standby) the app texted is one shift, measured once: OUT, on time, late or no reply.
   A driver who couldn't be texted that day was never asked, so nothing of theirs counts. Approved time off, a text that didn't go
   through and a corrected shift are listed as exceptions, never counted against anyone. Nothing here changes a shift or a schedule.
   Access: only the owner changes who has access (Team access); everything a dispatcher may do is also enforced by the database's
   rules (the tracker's firestore.rules). */
"use strict";
(function (SW) {
  const esc = SW.esc, I = SW.icon;
  const ws = () => SW.state.ws || {};
  const ui = () => SW.ui;
  const T = s => String(s == null ? "" : s).trim();
  const plural = SW.plural;
  /* the owner's list of people and the invites waiting (owner only: a dispatcher's session never asks for them) */
  SW.EXTRA_COLLS.push(["dispatchTeam", "team", false], ["dispatchInvites", "invites", false]);

  /* ---------- people and words ---------- */
  const drv = id => (ws().drivers || []).find(d => d.id === id) || null;
  const nameOf = id => T((drv(id) || {}).name) || "A driver no longer in the tracker";
  const firstOf = id => SW.first(T((drv(id) || {}).name)) || "This driver";
  const av = (id, cls) => `<span class="av t${SW.tone(id)}${cls ? " " + cls : ""}" aria-hidden="true">${esc(SW.initials(T((drv(id) || {}).name)) || "?")}</span>`;
  const md = day => { const d = SW.parseYmd(day); return d ? d.toLocaleDateString("en-US", { month: "short" }) + " " + d.getDate() : ""; };
  const dLong = day => { const d = SW.parseYmd(day); return d ? d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : ""; };
  const list3 = names => (ui() ? ui().list3(names) : names.join(", "));
  /* every item, "a, b and c" (a list that's never shortened) */
  const listAll = a => (a.length <= 1 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
  const storeName = s => (s && s.store ? SW.storeShort(s.store.s, ws().stores) : "");
  const clockIn = (ms, tz) => SW.clock(SW.hm(SW.minsAt(ms, tz)));
  /* a row in a list card, led by a face or a tile */
  const row = o => `<${o.href ? `a href="${esc(o.href)}"` : "div"} class="lrow ${o.cls || "l64"}">${o.lead}<span class="txt"><span class="t1" style="display:block">${esc(o.t1)}</span><span class="t2" style="display:block">${esc(o.t2)}</span></span>${o.state ? `<span class="state">${esc(o.state)}</span>` : ""}${o.href ? I("right", "go") : ""}</${o.href ? "a" : "div"}>`;
  /* who made a change: the owner, a dispatcher by the name the owner gave them, or this person */
  function whoName(uid) {
    const w = ws(), me = SW.me();
    if (!uid) return "someone";
    if (uid === me.uid) return me.name || "you";
    if (uid === w.owner) return T(w.ownerName) || "the owner";
    const t = (w.team || {})[uid]; if (t && T(t.name)) return T(t.name);
    return w.mode === "member" ? "the owner or a dispatcher" : "a dispatcher";
  }

  /* ---------- the measure: each shift once ---------- */
  const COUNTED = { ontime: 1, out: 1, late: 1, noreply: 1 };
  const wordOf = e => { const x = String(e.word || "other"); return x.toLowerCase() === "other" ? "other" : x.toUpperCase(); };
  const outcomeOf = e => String(((e && e.data) || {}).outcome || "");
  const clampTo = (v, a, b, d) => { const n = Math.round(Number(v)); return isFinite(n) && n > 0 ? Math.max(a, Math.min(b, n)) : d; };
  /* the owner's settings (users/{owner}/dispatchSettings/reliability): how many recent shifts each driver is measured on, and from
     which on-time share a bar is green. The values here are only what an account starts with */
  SW.reliabilitySettings = w => { const doc = (((w || ws()).dsettings) || {}).reliability || null, s = doc || {}; return { shifts: clampTo(s.shifts, 5, 60, 20), good: clampTo(s.good, 50, 100, 95), doc }; };
  const dayCache = new Map();
  /* one group's day: every shift on it and who had approved time off. Always the real records: a practice morning running on the
     same day is left out (SW.dayState would read the practice's) */
  function dayShifts(w, g, day) {
    const key = g.id + "|" + day, c = dayCache.get(key);
    if (c && c.w === w) return c.r;
    const pr = SW.practice.on; let st;
    SW.practice.on = false;
    try { st = SW.dayState(w, g, day, { now: SW.now() }); } finally { SW.practice.on = pr; }
    const r = (st.v && st.v.ready) || {}, n = Math.max(0, r.reminders | 0), win = (n ? (r.wait | 0) * n + (r.escalate | 0) : (r.wait | 0)) * 60000;
    const crew = new Set(SW.groupInfo(w, g).crew.map(d => d.id));
    const people = st.slots.filter(s => s.planned).map(s => ({ id: s.planned, slot: s })).concat(st.plan.standby.map(id => ({ id, slot: null })));
    const shifts = [];
    people.forEach(x => {
      const mine = st.events.filter(e => e.driverId === x.id), step = x.slot ? "ready" : "standby";
      const check = mine.find(e => e.kind === "text" && e.step === step && !e.again) || null;
      const replies = mine.filter(e => e.kind === "reply");
      /* (they were asked by text, or answered by text: either way they could be texted that day) */
      if (!check && !replies.length) return;
      const outEv = mine.find(e => (e.kind === "reply" && wordOf(e) === "OUT") || (e.kind === "call" && outcomeOf(e) === "out")) || null;
      const answer = mine.find(e => (e.kind === "reply" && ["READY", "IN", "PICTURE"].indexOf(wordOf(e)) >= 0) || (e.kind === "call" && (outcomeOf(e) === "ready" || outcomeOf(e) === "in"))) || null;
      const closes = check ? check.at + win : 0;
      const sent = check ? mine.filter(e => e.kind === "text" && (e.step === step || (x.slot && e.step === "remind")) && e.at >= check.at) : [];
      const failed = sent.length > 0 && [sent[0], sent[sent.length - 1]].some(t => SW.deliveryOf(st.events, t.id) === "failed");
      let outcome = "", at = 0;
      if (outEv) { outcome = "out"; at = outEv.at; }
      else if (answer) { outcome = !check || answer.at <= closes ? "ontime" : "late"; at = answer.at; }
      else if (failed) { outcome = "failed"; at = check.at; }
      else if (check && st.now >= closes) { outcome = "noreply"; at = closes; }
      else return;   /* the reply window is still open */
      /* a documented correction is its own record: the latest one decides, and the original stays as it was */
      const cor = mine.filter(e => e.kind === "correct" && (!e.slotKey || !x.slot || e.slotKey === x.slot.key)).pop() || null;
      const fix = cor && (outcomeOf(cor) === "ontime" || outcomeOf(cor) === "skip") ? outcomeOf(cor) : "";
      const final = fix || outcome;
      const now = x.slot ? st.slots.find(s => s.key === x.slot.key) : null;
      shifts.push({ day, gid: g.id, driverId: x.id, role: x.slot ? "route" : "standby", slotKey: x.slot ? x.slot.key : "", slot: x.slot, outcome, final, counted: !!COUNTED[final],
        at, check, closes, answer, outEv, delivery: check ? SW.deliveryOf(st.events, sent[sent.length - 1].id) : "", cover: outcome === "out" && now && now.driverId && now.driverId !== x.id ? now.driverId : "",
        correction: fix ? cor : null, tz: st.tz });
    });
    const res = { shifts, away: (st.plan.away || []).filter(id => crew.has(id)), st };
    dayCache.set(key, { w, r: res });
    return res;
  }
  const newestFirst = (a, b) => (b.day < a.day ? -1 : b.day > a.day ? 1 : 0) || (b.at || 0) - (a.at || 0);
  /* each crew driver's last N measured shifts (newest first), their counts, and the exceptions in the same stretch of days */
  function crewStats(w, g) {
    const cfg = SW.reliabilitySettings(w), today = SW.todayIn(g.tz);
    const days = [...new Set((w.events || []).filter(e => e && e.gid === g.id && typeof e.day === "string" && e.day <= today).map(e => e.day))].sort().reverse();
    const per = {}, away = {};
    days.forEach(day => { const r = dayShifts(w, g, day); r.shifts.forEach(s => (per[s.driverId] = per[s.driverId] || []).push(s)); r.away.forEach(id => (away[id] = away[id] || []).push(day)); });
    Object.keys(per).forEach(id => per[id].sort(newestFirst));
    return { days, rows: SW.groupInfo(w, g).crew.map(d => rowFor(d, per[d.id] || [], away[d.id] || [], cfg)), per, away };
  }
  function rowFor(d, all, awayDays, cfg) {
    const counted = all.filter(s => s.counted), last = counted.slice(0, cfg.shifts), n = { ontime: 0, out: 0, late: 0, noreply: 0 };
    last.forEach(s => { n[s.final]++; });
    const from = last.length >= cfg.shifts ? last[last.length - 1].day : "";
    const inRange = day => !from || day >= from;
    const ex = last.filter(s => s.final !== "ontime" || s.correction)
      .concat(all.filter(s => !s.counted && inRange(s.day)))
      .concat(awayDays.filter(inRange).map(day => ({ day, driverId: d.id, kind: "away", at: 0 })));
    ex.sort(newestFirst);
    const pct = k => (last.length ? Math.round(100 * n[k] / last.length) : null);
    return { d, all, last, n, total: last.length, full: last.length >= cfg.shifts, ex, pct };
  }
  SW.reliability = { dayShifts, crewStats };   /* (the checks read these) */

  /* older days (SW.data.history): eight weeks when the page first opens, then eight more at a time while a driver who has shifts has
     fewer than N, up to half a year, and only while the last stretch brought shifts for this group */
  const WEEKS = 8, MAX_WEEKS = 26;
  const tried = {};
  function historyFor(w, g, rows) {
    const h = w.hist, cfg = SW.reliabilitySettings(w), today = SW.todayIn(g.tz), again = () => SW.set({});
    const floor = SW.addDays(today, -7 * MAX_WEEKS);
    if (!h) { SW.data.history(SW.addDays(today, -7 * WEEKS)).then(again, again); return; }
    if (h.state !== "ready" || !h.from || h.from <= floor) return;
    const k = tried[g.id];
    if ((k && k.done) || (k && k.from === h.from) || !rows.some(r => r.all.length && r.total < cfg.shifts)) return;
    const n = (w.events || []).filter(e => e && e.gid === g.id && e.day < w.since).length;
    if (k && n <= k.n) { tried[g.id] = { from: h.from, n, done: true }; return; }
    tried[g.id] = { from: h.from, n };
    const next = SW.addDays(h.from, -7 * WEEKS);
    SW.data.history(next < floor ? floor : next).then(again, again);
  }
  const loadedLine = (w, g) => {
    const h = w.hist, from = h && h.from ? h.from : w.since, today = SW.todayIn(g.tz);
    return from ? "Shifts from " + md(from) + " to " + md(today) + " are loaded" + (h && h.at && h.state === "ready" ? ", read at " + clockIn(h.at, g.tz) : "") + "." : "";
  };

  /* ---------- what an exception says ---------- */
  const MEAS = [["ontime", "On time"], ["out", "OUT"], ["noreply", "No reply"]];
  let meas = "ontime";
  /* [tint, icon, title] */
  const LOOK = { out: ["red", "x", "OUT"], late: ["amber", "clock", "Late reply"], noreply: ["violet", "message", "No reply"], ontime: ["green", "check", "On time"],
    failed: ["gray", "alert", "Text not delivered"], skip: ["gray", "shield", "Not counted"], fixed: ["green", "shield", "Corrected"], away: ["gray", "calendar", "Time off approved"] };
  const exKind = x => (x.kind === "away" ? "away" : x.final === "skip" ? "skip" : x.outcome === "failed" ? "failed" : x.correction ? "fixed" : x.final);
  const where = s => (s.role === "standby" ? "Standby" : storeName(s.slot) || "A store");
  const exTitle = x => { const k = exKind(x); return k === "away" ? LOOK.away[2] : LOOK[k][2] + " · " + where(x); };
  function exLine(x) {
    const k = exKind(x);
    if (k === "away") return "Not counted: approved time off.";
    if (k === "skip") return "Not counted: corrected by " + whoName(x.correction.by) + ".";
    if (k === "fixed") return "Counted as on time: corrected by " + whoName(x.correction.by) + ".";
    if (k === "failed") return "Not counted: the text didn’t go through.";
    if (k === "out") return x.role === "standby" ? "Not available that day." : x.cover ? SW.first(nameOf(x.cover)) + " covered the route." : "No one covered the route.";
    if (k === "late") { const m = Math.max(1, Math.round((x.answer.at - x.closes) / 60000)); return (wordOf(x.answer) === "IN" ? "Checked in " : "Ready ") + m + " min after the cutoff."; }
    if (k === "noreply") return x.delivery === "delivered" ? "Delivered. No reply by " + clockIn(x.closes, x.tz) + "." : "Check message delivery status.";
    return "";
  }

  /* ---------- Screen 39: the crew ---------- */
  function pageCrew() {
    const w = ws(), g = SW.currentGroup();
    if (!g) return noGroup("Reliability");
    const cfg = SW.reliabilitySettings(w);
    const top = { title: "Reliability", sub: g.name + " / Last " + cfg.shifts + " shifts per driver", back: "more", tile: { act: "rl-filter", icon: "sliders", label: "Who and which shifts are counted" } };
    const frame = body => SW.frame({ active: "more/reliability", tab: "more", top, body });
    if (w.dayfail) return frame(failBox("The shift history couldn’t load"));
    if (!w.dayready) return frame(loadingBox("Getting the shift history"));
    const { rows } = crewStats(w, g);
    historyFor(w, g, rows);
    const h = w.hist, first = !h || (h.state === "loading" && !h.from);
    const val = r => (r.total ? r.pct(meas) : null);
    const sorted = rows.slice().sort((a, b) => (b.total ? 1 : 0) - (a.total ? 1 : 0) || (val(b) || 0) - (val(a) || 0) || T(a.d.name).localeCompare(T(b.d.name)));
    const tone = r => (meas === "ontime" ? (r.pct("ontime") >= cfg.good ? "good" : "fair") : meas);
    const list = sorted.map(r => {
      const p = val(r), say = r.total ? p + "% " + (meas === "ontime" ? "on time" : meas === "out" ? "OUT" : "no reply") + " over " + plural(r.total, "shift") : "no texted shifts yet";
      return `<a class="rl-row" href="#/more/reliability/${esc(encodeURIComponent(r.d.id))}" aria-label="${esc(T(r.d.name) + ", " + say + ". Open " + SW.first(r.d.name) + "’s history")}">${av(r.d.id, "a30")}<span class="rl-nm"><span class="n">${esc(T(r.d.name) || "No name")}</span>${r.total && !r.full ? `<span class="s">${esc(plural(r.total, "shift") + " so far")}</span>` : !r.total ? `<span class="s">No texted shifts yet</span>` : ""}</span>${r.total ? `<span class="rl-bar" aria-hidden="true"><span class="f ${tone(r)}" style="width:${p}%"></span></span><span class="rl-pc">${esc(p + "%")}</span>` : `<span class="rl-bar" aria-hidden="true"></span><span class="rl-pc">–</span>`}${I("right", "go")}</a>`;
    }).join("");
    const extras = rows.some(r => r.ex.some(x => x.kind === "away" || !x.counted || x.correction));
    const body = `<div class="seg rl-seg" role="tablist" aria-label="Measure">${MEAS.map(([k, l]) => `<button type="button" role="tab" aria-selected="${meas === k}" data-rl="meas" data-v="${k}">${esc(l)}</button>`).join("")}</div>
${ui().sec("Reply history", `<a class="link" href="#/schedule/review">Review shifts</a>`, "")}
${first ? `<div class="card rl-list">${loadingBox("Getting the shift history")}</div>` : `<div class="card rl-list">${list || `<p class="emptyrow">${esc("Nobody is in " + g.name + "’s crew yet.")}</p>`}</div>`}
${h && h.state === "failed" ? `<div class="rl-gap">${ui().notice("red", "alert", "Older shifts couldn’t load", "The numbers count only the shifts that did load.", `<button class="textbtn left" type="button" data-rl="retry">Retry</button>`)}</div>` : ""}
<a class="notice blue rl-exc" href="#/more/reliability/exceptions">${I("shield")}<div class="nt"><div class="n1">Check exceptions before scheduling</div><div class="n2">${esc(extras ? "Review approved leave, delivery failures and driver corrections before assigning extra days." : "No approved leave, delivery failures or corrections in these shifts.")}</div></div>${I("right", "go")}</a>`;
    return frame(body);
  }

  /* ---------- Screen 40: one driver ---------- */
  function statsOne(w, g, id) {
    const c = crewStats(w, g), r = c.rows.find(x => x.d.id === id);
    /* (someone no longer in the crew: their shifts here are still theirs) */
    return { r: r || rowFor(drv(id) || { id, name: "" }, c.per[id] || [], c.away[id] || [], SW.reliabilitySettings(w)), rows: c.rows };
  }
  /* a driver's page and shifts are their group's: the one showing when they're in its crew, else the group whose crew they're in */
  const groupOf = id => { const w = ws(), cur = SW.currentGroup(), inCrew = g => SW.groupInfo(w, g).crew.some(d => d.id === id);
    return cur && inCrew(cur) ? cur : SW.groupsOf(w).find(inCrew) || cur; };
  const nextMonday = g => { const t = SW.todayIn(g.tz); return SW.addDays(t, 7 - SW.dow(t)); };
  function pageDriver(id) {
    const w = ws(), g = groupOf(id);
    if (!g) return noGroup("Driver history");
    const cfg = SW.reliabilitySettings(w), d = drv(id), name = d ? T(d.name) : "";
    const top = sub => ({ title: "Driver history", sub, back: "more/reliability", tile: d ? { href: "#/inbox/" + encodeURIComponent(id), icon: "message", label: "Texts with " + (name || "this driver") } : null });
    const frame = (sub, body, action) => SW.frame({ active: "more/reliability", tab: "more", top: top(sub), body, action });
    if (w.dayfail) return frame(g.name, failBox("The shift history couldn’t load"));
    if (!w.dayready) return frame(g.name, loadingBox("Getting the shift history"));
    const { r, rows } = statsOne(w, g, id);
    historyFor(w, g, rows);
    const h = w.hist, first = !h || (h.state === "loading" && !h.from);
    const sub = g.name + " / " + (r.full || !r.total ? "Last " + cfg.shifts + " scheduled shifts" : plural(r.total, "scheduled shift") + " so far");
    if (first) return frame(sub, loadingBox("Getting " + (SW.first(name) || "the driver") + "’s shifts"));
    const pct = r.total ? r.pct("ontime") : null, C = 213.6283;
    const head = `<div class="card rl-head">${av(id, "a55")}<span class="rl-who"><span class="n">${esc(name || "A driver no longer in the tracker")}</span><span class="s">${esc(r.total ? plural(r.n.ontime, "on-time reply", "on-time replies") : "No texted shifts yet")}</span></span><span class="rl-ring" role="img" aria-label="${esc(r.total ? pct + "% on time: " + r.n.ontime + " of " + plural(r.total, "shift") : "No shifts to measure yet")}"><svg viewBox="0 0 75 75" aria-hidden="true"><circle class="rt" cx="37.5" cy="37.5" r="34"/>${pct ? `<circle class="rp" cx="37.5" cy="37.5" r="34" stroke-dasharray="${(pct / 100 * C).toFixed(4)} ${C}" transform="rotate(-90 37.5 37.5)"/>` : ""}</svg><span class="v" aria-hidden="true">${esc(pct == null ? "–" : pct + "%")}</span></span></div>`;
    const cell = (v, l, t) => `<div class="c"><div class="v ${t}">${esc(String(v))}</div><div class="l">${esc(l)}</div></div>`;
    const ex = r.ex.map(x => { const L = LOOK[exKind(x)]; return SW.tlRow({ href: "#/more/reliability/" + encodeURIComponent(id) + "/" + x.day, time: md(x.day), icon: L[1], tint: L[0], t1: exTitle(x), t2: exLine(x) }); }).join("");
    const body = `${head}<div class="card rl-strip">${cell(r.n.out, "OUT", "red")}${cell(r.n.late, "Late reply", "amber")}${cell(r.n.noreply, "No reply", "violet")}</div>
${ui().sec("Exceptions", `<a class="link" href="#/inbox">View inbox</a>`, "")}
${ex ? `<div class="card tl rl-tl">${ex}</div>` : `<div class="card pad empty-card rl-none"><p>${esc(r.total ? "Every one of these shifts was answered on time." : (SW.first(name) || "This driver") + " has no shifts the app texted yet.")}</p></div>`}`;
    return frame(sub, body, `<a class="btn second" href="#/schedule?day=${esc(nextMonday(g))}">${I("calendar")}<span>Review next week</span></a>`);
  }

  /* ---------- one shift: what happened, oldest first, and a documented correction ---------- */
  function shiftOf(w, g, id, day) { const r = dayShifts(w, g, day); return { s: r.shifts.find(x => x.driverId === id) || null, away: r.away.indexOf(id) >= 0, st: r.st }; }
  function eventRows(s, st) {
    const id = s.driverId, tz = st.tz, rows = [];
    const at = ms => { const m = SW.minsAt(ms, tz); return SW.dayAt(ms, tz) === s.day && m < 720 ? SW.clockShort(m) : SW.clockOf(m); };
    const mine = new Set(st.events.filter(e => e.driverId === id && e.kind === "text").map(e => e.id));
    st.events.forEach(e => {
      const f = firstOf(e.driverId), w0 = wordOf(e), add = (icon, tint, t1, t2) => rows.push({ at: e.at, icon, tint, t1, t2 });
      if (e.driverId === id) {
        if (e.kind === "text") {
          const d = SW.deliveryOf(st.events, e.id), how = d === "delivered" ? "Delivered." : d === "failed" ? "Not delivered." : d === "queued" ? "Waiting to send." : "Sent, no delivery receipt.";
          return add(e.step === "remind" ? "refresh" : "message", "blue", ({ confirm: "Confirmation sent", ready: "Readiness text sent", remind: "Reminder sent", standby: "Standby check sent", offer: "Offer sent to " + f,
            accepted: "Truck details sent to " + f, released: "Release text sent", arrive: "Check-in text sent", manual: "Text sent to " + f, group: "Group text sent" })[e.step] || "Text sent", how);
        }
        if (e.kind === "reply") return add(w0 === "OUT" ? "x" : w0 === "other" ? "message" : "check", w0 === "OUT" ? "red" : w0 === "other" ? "violet" : "green", f + (w0 === "other" ? " replied" : " replied " + w0),
          w0 === "other" ? "“" + T(e.body) + "”" : e === s.answer && s.outcome === "late" ? exLine(s) : e === s.answer ? "Within the reply window." : w0 === "OUT" ? "The route reopened." : "");
        if (e.kind === "call") return add("phone", outcomeOf(e) === "out" ? "red" : "amber", "Called " + f, ({ ready: "Coming in.", in: "At the store.", out: "Can’t make it.", none: "No answer." })[outcomeOf(e)] || "");
        if (e.kind === "remove") return add("x", "red", f + " taken off the truck", e.note || "By dispatch.");
        if (e.kind === "correct") return add("shield", "blue", "Corrected by " + whoName(e.by), (outcomeOf(e) === "ontime" ? "Counts as on time. " : outcomeOf(e) === "skip" ? "Not counted. " : "Correction removed. ") + (T(e.note) ? "“" + T(e.note) + "”" : ""));
      }
      if (e.kind === "status" && mine.has(e.ref) && e.status === "failed") return add("x", "red", "Delivery failed", e.why || "No confirmation from carrier.");
      /* who covered the truck this driver left */
      if (s.slotKey && e.slotKey === s.slotKey && e.driverId !== id) {
        if (e.kind === "offer") return add("send", "violet", "Offer sent to " + f, "Reply by " + clockIn(e.until, tz) + ".");
        if (e.kind === "accept") return add("okc", "green", f + " accepted", "Took the truck.");
        if (e.kind === "assign") return add("people", "green", f + " put on the truck", "By dispatch, after a call.");
      }
    });
    if (s.check && (s.outcome === "noreply" || s.outcome === "late")) rows.push({ at: s.closes, icon: "flag", tint: "red", t1: "Reply window closed", t2: plural(Math.round((s.closes - s.check.at) / 60000), "minute") + " after the first text." });
    return rows.sort((a, b) => a.at - b.at).map(x => Object.assign(x, { time: at(x.at) }));
  }
  function pageShift(id, day) {
    const w = ws(), g = groupOf(id);
    if (!g) return noGroup("What happened");
    const d = drv(id), name = d ? T(d.name) : "A driver", back = "more/reliability/" + encodeURIComponent(id);
    const top = { title: "What happened", sub: (SW.first(name) || "Driver") + " / " + dLong(day), back, tile: d ? { href: "#/inbox/" + encodeURIComponent(id), icon: "message", label: "Texts with " + name } : null };
    const frame = (body, action) => SW.frame({ active: "more/reliability", tab: "more", top, body, action });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return frame(`<div class="empty"><h2>This day isn’t here</h2></div>`);
    if (!w.dayready) return frame(w.dayfail ? failBox("What happened couldn’t load") : loadingBox("Loading the day"));
    /* an older day (opened from a link) is loaded first */
    const h = w.hist, have = h && h.from ? h.from : w.since;
    if (have && day < have) {
      if (h && h.state === "failed" && h.asked && h.asked <= day) return frame(`<div class="empty"><h2>That day couldn’t load</h2><p>Check the internet connection, then try again.</p><button class="btn second h48" type="button" data-rl="retry">Try again</button></div>`);
      if (!h || h.state !== "loading") SW.data.history(day).then(() => SW.set({}), () => SW.set({}));
      return frame(loadingBox("Loading " + dLong(day)));
    }
    const { s, away, st } = shiftOf(w, g, id, day), cfg = SW.reliabilitySettings(w);
    if (!s) return frame(`<div class="card rl-shift"><div class="rl-sh">${av(id, "a40")}<span class="tx"><span class="t1">${esc(name)}</span><span class="t2">${esc(away ? "Approved time off" : "No shift the app texted")}</span></span>${away ? ui().pill("gray", "Not counted") : ""}</div></div>
<div class="rl-gap">${ui().notice("gray", away ? "calendar" : "clock", away ? "Not counted" : "Nothing to measure", away ? SW.first(name) + " had approved time off " + dLong(day) + ". Time off never counts against a driver." : "The app didn’t text " + SW.first(name) + " a readiness or standby check that day, so nothing about it counts.")}</div>`);
    const L = LOOK[exKind(s)];
    const said = s.outcome === "out" ? (s.outEv.kind === "call" ? "Said on the phone at " + clockIn(s.outEv.at, s.tz) + " they can’t make it" : "Replied OUT at " + clockIn(s.outEv.at, s.tz))
      : s.outcome === "ontime" || s.outcome === "late" ? (s.answer.kind === "call" ? "Said on the phone at " : "Replied " + wordOf(s.answer) + " at ") + clockIn(s.answer.at, s.tz)
      : s.outcome === "failed" ? "The text didn’t go through" : "No reply by " + clockIn(s.closes, s.tz);
    const truck = s.slot ? [storeName(s.slot), s.slot.truck ? "Truck " + T(s.slot.truck.unit) : "", SW.mins(s.slot.start) != null ? "Start " + SW.clock(s.slot.start) : ""].filter(Boolean).join(" · ") : "Standby · " + g.name;
    const rows = eventRows(s, st);
    const firstText = (st.events.find(e => e.driverId === id && (e.kind === "text" || e.kind === "reply")) || {}).id;
    const thread = "#/inbox/" + encodeURIComponent(id) + (firstText ? "?at=" + encodeURIComponent(firstText) : "");
    const word = { ontime: "on time", out: "OUT", late: "a late reply", noreply: "no reply" }[s.final];
    const counts = s.counted ? (s.correction ? "Counts as " + word + " after the correction. The original record stays above." : "Counts as " + word + " in " + SW.first(name) + "’s last " + plural(cfg.shifts, "shift") + ".")
      : s.final === "skip" ? "Not counted, after the correction. The original record stays above." : "Not counted: a text that didn’t go through is no evidence " + SW.first(name) + " ignored it.";
    const may = SW.can("morning") && !SW.preview.on;
    const body = `<div class="card rl-shift"><div class="rl-sh">${av(id, "a40")}<span class="tx"><span class="t1">${esc(name)}</span><span class="t2${s.outcome === "out" ? " red" : ""}">${esc(said)}</span></span>${ui().pill(L[0], L[2])}</div><div class="rl-sw">${esc(truck)}</div></div>
${ui().sec("What happened", d ? `<a class="link" href="${esc(thread)}">View texts</a>` : "", "")}
<div class="card tl t63 rl-ev">${rows.map(x => SW.tlRow({ time: x.time, icon: x.icon, tint: x.tint, t1: x.t1, t2: x.t2 })).join("")}</div>
<div class="rl-gap">${ui().notice(s.counted ? (s.final === "ontime" ? "green" : "amber") : "gray", s.counted ? "bars" : "shield", s.counted ? "How it counts" : "Not counted", counts)}</div>`;
    return frame(body, may ? `<div class="btn-row"><button class="btn second h48" type="button" data-back="${esc(back)}">Back</button><button class="btn primary h48" type="button" data-rl="correct" data-id="${esc(id)}" data-day="${esc(day)}">${s.correction ? "Change the correction" : "Correct this shift"}</button></div>`
      : `<p class="rl-why">${esc(SW.blockedWhy("morning"))}</p><button class="btn second" type="button" data-back="${esc(back)}">Back</button>`);
  }
  /* a correction: a new record (what, by whom, why); it never changes the original. A second tap saves once */
  let fixJob = null;
  function correctSheet(id, day) {
    const w = ws(), g = groupOf(id); if (!g || !SW.can("morning")) return;
    const { s } = shiftOf(w, g, id, day); if (!s) return;
    const opts = [s.outcome !== "ontime" ? ["ontime", "Count it as on time", "Like a call before the text, or a text the phone company held"] : null,
      ["skip", "Don’t count this shift", "Like a mistake in the plan"], s.correction ? ["clear", "Remove the correction", "Back to what the records say"] : null].filter(Boolean);
    let pick = (opts.find(o => !s.correction || o[0] !== outcomeOf(s.correction)) || opts[0])[0];
    const draw = (msg, note) => `<div class="card radios" role="radiogroup" aria-label="Correction">${opts.map(([k, t1, t2], i) => `<button class="rrow" type="button" role="radio" aria-checked="${pick === k}" data-sheet-act="o:${k}"${i ? "" : " data-first"}><span>${esc(t1)}<span class="rsub">${esc(t2)}</span></span>${pick === k ? I("check") : ""}</button>`).join("")}</div>
<label class="fld" style="margin-top:16px"><span class="fl">Why</span><span class="ctl txt"><input class="in" id="rlWhy" type="text" maxlength="160" value="${esc(note || "")}" placeholder="What really happened" autocomplete="off"></span></label>
<p class="fnote">The original record stays, with this correction beside it, saying who made it.</p>${msg ? `<p class="sherr" role="alert">${esc(msg)}</p>` : ""}`;
    SW.sheet.open({ title: "Correct " + firstOf(id) + "’s shift", desc: dLong(day) + " · " + where(s) + " · " + LOOK[s.outcome === "failed" ? "failed" : s.outcome][2], body: draw(""),
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="save">Save correction</button>`,
      onAct: (act, btn) => {
        const box = () => document.querySelector("#sheet .shb"), noteNow = () => T((document.getElementById("rlWhy") || {}).value);
        if (act.indexOf("o:") === 0) { const v = noteNow(); pick = act.slice(2); const b = box(); if (b) { b.innerHTML = draw("", v); const f = b.querySelector("[aria-checked='true']"); if (f) f.focus(); } return; }
        if (act !== "save" || (fixJob && fixJob.busy)) return;
        const note = noteNow();
        if (!note) { const b = box(); if (b) { b.innerHTML = draw("Say what really happened, so the next person knows why."); const i = document.getElementById("rlWhy"); if (i) i.focus(); } return; }
        const key = id + "|" + day;
        if (!fixJob || fixJob.key !== key || fixJob.pick !== pick || fixJob.note !== note) fixJob = { key, pick, note, mark: SW.newId("m"), ev: [SW.newEvent(g.id, day, { kind: "correct", driverId: id, slotKey: s.slotKey || undefined, data: { outcome: pick, was: s.outcome }, note })] };
        fixJob.busy = true; btn.disabled = true; btn.classList.add("busy");
        SW.dayWrite(ws(), g.id, day, fixJob.ev, fixJob.mark).then(() => {
          fixJob = null; SW.sheet.close(); const m = pick === "clear" ? "Correction removed" : "Correction saved"; SW.toast(m); SW.say(m + ". The original record is kept.");
        }, err => {
          const stale = err && err.code === "stale"; if (fixJob) { fixJob.busy = false; if (stale) fixJob = null; }
          SW.fail("save correction", err); btn.disabled = false; btn.classList.remove("busy");
          const b = box(); if (b) b.innerHTML = draw(stale ? "Another phone saved a change to this day first. Close this and look again." : err && err.code === "permission-denied" ? "This account can’t save corrections." : "Couldn’t save. Check the connection and try again.", note);
        });
      } });
  }

  /* ---------- the crew's exceptions: approved leave, failed texts, corrections (39's notice) ---------- */
  function pageExceptions() {
    const w = ws(), g = SW.currentGroup();
    if (!g) return noGroup("Exceptions");
    const top = { title: "Exceptions", sub: g.name + " / Never counted against anyone", back: "more/reliability" };
    const frame = (body, action) => SW.frame({ active: "more/reliability", tab: "more", top, body, action });
    if (!w.dayready) return frame(w.dayfail ? failBox("The shift history couldn’t load") : loadingBox("Loading"));
    const { rows } = crewStats(w, g); historyFor(w, g, rows);
    const items = [].concat(...rows.map(r => r.ex.filter(x => x.kind === "away" || !x.counted || x.correction))).sort(newestFirst);
    const body = `<p class="helper rl-intro">Approved time off, texts that didn’t go through and corrected shifts don’t count against a driver. Check them before giving anyone more days or fewer.</p>
${items.length ? `<div class="card tl rl-tl">${items.map(x => { const L = LOOK[exKind(x)]; return SW.tlRow({ href: "#/more/reliability/" + encodeURIComponent(x.driverId) + "/" + x.day, time: md(x.day), icon: L[1], tint: L[0], t1: firstOf(x.driverId) + " · " + exTitle(x), t2: exLine(x) }); }).join("")}</div>`
  : `<div class="card pad empty-card"><p>${esc("No approved time off, delivery failures or corrections in " + g.name + "’s recent shifts.")}</p></div>`}
<p class="helper rl-loaded">${esc(loadedLine(w, g))}</p>`;
    return frame(body, `<a class="btn second" href="#/schedule/review">${I("calendar")}<span>Review shifts</span></a>`);
  }

  /* the filter tile: which group, how many shifts, what counts, what's loaded; the owner can change the numbers */
  function filterSheet() {
    const w = ws(), g = SW.currentGroup(); if (!g) return;
    const cfg = SW.reliabilitySettings(w), owner = isOwner(), gs = SW.groupsOf(w);
    const sel = (id, label, cur, list) => `<label class="fld"><span class="fl">${esc(label)}</span>${ui().select(id, 'data-rlset="' + id + '"', label, (list.find(x => String(x[0]) === String(cur)) || ["", String(cur)])[1], ui().opts(list, cur))}</label>`;
    const ro = (label, text) => `<div class="fld"><span class="fl">${esc(label)}</span><span class="ctl ro"><span class="sv">${esc(text)}</span></span></div>`;
    const counts = [10, 15, 20, 25, 30, 40].concat([cfg.shifts]).filter((x, i, a) => a.indexOf(x) === i).sort((a, b) => a - b).map(x => [x, "Last " + x + " shifts"]);
    const goods = [80, 85, 90, 95, 100].concat([cfg.good]).filter((x, i, a) => a.indexOf(x) === i).sort((a, b) => a - b).map(x => [x, x + "% on time or more"]);
    const h = w.hist, more = h && h.state === "ready" && h.from && h.from > SW.addDays(SW.todayIn(g.tz), -7 * MAX_WEEKS);
    SW.sheet.open({ title: "Who and which shifts", desc: g.name + "’s crew · each driver’s last " + plural(cfg.shifts, "shift"),
      body: `${gs.length > 1 ? `<div class="card radios" role="radiogroup" aria-label="Group">${gs.map(x => `<button class="rrow" type="button" role="radio" aria-checked="${x.id === g.id}" data-sheet-act="g:${esc(x.id)}"${x.id === g.id ? " data-first" : ""}><span>${esc(x.name)}<span class="rsub">${esc(plural(SW.groupInfo(w, x).crew.length, "driver"))}</span></span>${x.id === g.id ? I("check") : ""}</button>`).join("")}</div>` : ""}
<div class="stack" style="margin-top:${gs.length > 1 ? 16 : 0}px">${owner ? sel("rlN", "Shifts per driver", cfg.shifts, counts) + sel("rlG", "Green bar from", cfg.good, goods) : ro("Shifts per driver", "Last " + cfg.shifts + " shifts") + ro("Green bar from", cfg.good + "% on time or more")}</div>
<ul class="rulelist rl-rules"><li>A shift is a readiness or standby check the app texted. Its answer counts once: OUT, on time (within the reply window the template sets), late, or no reply.</li>
<li>Never counted: approved time off, a text that didn’t go through, a corrected shift, a practice morning, or a driver who can’t be texted.</li>
<li>${esc(loadedLine(w, g) || "No shifts are loaded yet.")}</li></ul>
${more ? `<button class="textbtn" type="button" data-sheet-act="older" style="margin-top:6px">Load older shifts</button>` : ""}`,
      actions: owner ? `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="save">Save</button>` : `<button class="btn second h48" type="button" data-sheet="close" data-first style="flex:1 1 auto">Close</button>`,
      onAct: (act, btn) => {
        if (act.indexOf("g:") === 0) { SW.sheet.close(true); SW.setGroup(act.slice(2)); SW.say("Showing " + ((SW.groupById(ws(), act.slice(2)) || {}).name || "the group")); return; }
        if (act === "older" && h && h.from) { SW.sheet.close(); SW.data.history(SW.addDays(h.from, -7 * WEEKS)).then(() => SW.set({}), () => SW.set({})); SW.say("Loading older shifts"); return; }
        if (act !== "save" || !owner || btn.disabled) return;
        const n = +(document.getElementById("rlN") || {}).value || cfg.shifts, gd = +(document.getElementById("rlG") || {}).value || cfg.good;
        if (n === cfg.shifts && gd === cfg.good) { SW.sheet.close(); return; }
        const cur = cfg.doc, keep = {};
        Object.keys(cur || {}).forEach(k => { if (["id", "v", "mark", "by", "updated"].indexOf(k) < 0) keep[k] = cur[k]; });
        btn.disabled = true; btn.classList.add("busy");
        SW.data.commit([{ coll: "dispatchSettings", id: "reliability", v: cur ? cur.v | 0 : 0, data: Object.assign(keep, { shifts: n, good: gd }) }], SW.newId("m")).then(() => {
          SW.sheet.close(); SW.toast("Counting each driver’s last " + n + " shifts"); SW.say("Saved");
        }, err => { btn.disabled = false; btn.classList.remove("busy"); SW.fail("reliability settings", err, err && err.code === "stale" ? "It was just changed on another phone. Look again." : "Couldn’t save. Try again."); });
      } });
  }
  /* (a choice in the filter sheet shows its new words at once) */
  document.addEventListener("change", e => { const el = e.target; if (!el || !el.dataset || !el.dataset.rlset) return; const sv = el.closest(".ctl") && el.closest(".ctl").querySelector(".sv"), o = el.options[el.selectedIndex]; if (sv && o) sv.textContent = o.textContent; });

  /* ---------- Team access (the owner only) ---------- */
  const isOwner = () => SW.role() === "owner" && !SW.preview.on;
  const teamOf = w => Object.values(w.team || {}).filter(t => t && t.role === "dispatcher").sort((a, b) => T(a.name || a.email).localeCompare(T(b.name || b.email)));
  const invitesOf = w => Object.values(w.invites || {}).filter(x => x && !x.used).sort((a, b) => (b.created || 0) - (a.created || 0));
  const gname = (w, gid) => (SW.groupById(w, gid) || {}).name || "A deleted group";
  SW.groupsWords = (w, groups) => { const g = (groups || []).filter(Boolean); return g.indexOf("*") >= 0 ? "All groups" : !g.length ? "No group" : g.length === 1 ? gname(w, g[0]) + " only" : listAll(g.map(x => gname(w, x))); };
  const PW = { morning: "mornings", message: "messages", schedule: "the schedule", rules: "rules", approve: "approvals", money: "pay" };
  SW.powersWords = powers => { const p = SW.POWERS.filter(x => (powers || []).indexOf(x) >= 0).map(x => PW[x]); if (!p.length) return "View only"; const s = listAll(p); return s.charAt(0).toUpperCase() + s.slice(1); };
  const pAv = (seed, name) => `<span class="av t${SW.tone(seed)}" aria-hidden="true">${esc(SW.initials(name) || "?")}</span>`;
  const tile = (tint, icon) => `<span class="itile ${tint}">${I(icon)}</span>`;
  const DEF_POWERS = ["morning", "message", "schedule"];   /* screen 41's switches: the operational three on, the rest off */
  const INVITE_DAYS = 7;
  const dayOf = ms => md(SW.dayAt(ms, SW.deviceTz() || "America/Chicago"));
  /* a long random code: the invite link's secret (it works once, for one email, until it runs out) */
  const newCode = () => {
    const c = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789", out = [];
    /* (24 letters and digits, each from an unbiased random byte: a byte of 248 or more is skipped) */
    while (out.length < 24) { const a = new Uint8Array(32); window.crypto.getRandomValues(a); a.forEach(x => { if (x < 248 && out.length < 24) out.push(c[x % 62]); }); }
    return "i" + out.join("");
  };
  /* (the app's own address, without anything after it: SW.JOIN_BASE is the test copy's pretend one) */
  const joinLink = (owner, code) => (SW.JOIN_BASE || location.href.split("#")[0].split("?")[0]) + "#/join/" + encodeURIComponent(owner) + "/" + encodeURIComponent(code);
  function onlyOwner(title) {
    return SW.frame({ active: "more/team", tab: "more", top: { title, sub: (ws().company || "Your company") + " / " + SW.roleWord(), back: "more" },
      body: `<div class="empty">${I("lock", "big")}<h2>Only the owner changes access</h2><p>${esc(SW.preview.on ? "This is a preview of a dispatcher’s view. Exit the preview to change access." : "Ask the owner to change who can use Dispatch, and what they can do.")}</p></div>` });
  }
  function pageTeam() {
    const w = ws();
    if (!isOwner()) return onlyOwner("Team access");
    const team = teamOf(w), inv = invitesOf(w), me = SW.me(), now = SW.now();
    const top = { title: "Team access", sub: (w.company || "Your company") + " / Owner", back: "more", tile: { act: "ta-who", icon: "shield", label: "Who can change access" } };
    if (w.team == null || w.invites == null || !w.dready) return SW.frame({ active: "more/team", tab: "more", top, body: w.xfail.team || w.xfail.invites || w.dfail ? failBox("Team access couldn’t load") : loadingBox("Loading the team") });
    const rows = team.map(t => row({ href: "#/more/team/" + encodeURIComponent(t.id), lead: pAv(t.id, T(t.name) || t.email), t1: T(t.name) || t.email, t2: SW.groupsWords(w, t.groups) + " · " + SW.powersWords(t.powers) }))
      .concat(inv.map(x => row({ href: "#/more/team/link/" + encodeURIComponent(x.id), lead: tile(x.expires > now ? "tint-amber" : "tint-gray", "clock"), t1: T(x.name) || x.email,
        t2: (x.expires > now ? "Invited · the link works until " + dayOf(x.expires) : "The invite ran out · send a new one") + " · " + SW.groupsWords(w, x.groups) })));
    const body = `${ui().sec("Owner", "", "margin-top:21.68px")}
<div class="card ta-list" style="margin-top:12.32px">${row({ lead: pAv(me.uid, me.name || me.email), t1: me.name || me.email || "You", t2: "Every group · every power, including access", state: "You" })}</div>
${ui().sec("Dispatchers", `<span class="count">${esc(String(team.length))}</span>`, "margin-top:24.68px")}
<div class="card ta-list" style="margin-top:12.32px">${rows.join("") || `<div class="lrow l52 none"><span class="txt"><span class="t2" style="display:block">No dispatchers yet. Invite one to run mornings in their own login.</span></span></div>`}</div>
<p class="helper" style="margin-top:22px">Owner approval is required to change access.</p>`;
    return SW.frame({ active: "more/team", tab: "more", top, body, action: `<a class="btn primary" href="#/more/team/invite">${I("plus")}<span>Invite a dispatcher</span></a>` });
  }
  function whoSheet() {
    const me = SW.me();
    SW.sheet.open({ title: "Who can change access", desc: "Only " + (me.name || "you") + ", the owner, invites people, changes what they can do, or takes access away.",
      body: `<ul class="rulelist"><li>A dispatcher signs in with their own login and sees only their groups.</li><li>They never see pay, revenue or costs unless you turn that on for them, and even then they can’t change pay.</li><li>Removing someone ends their access at once, on every phone.</li><li>Preview shows the app as they would see it. It changes nothing.</li></ul>`,
      actions: `<button class="btn second h48" type="button" data-sheet="close" data-first style="flex:1 1 auto">Close</button>` });
  }
  /* the group and the switches, as screen 41 draws them (the Owner view shows the owner's: all on, fixed) */
  function accessForm(w, o) {
    const gs = SW.groupsOf(w), list = gs.map(g => [g.id, g.name + " only"]).concat([["*", "All groups"]]);
    const cur = o.groups.indexOf("*") >= 0 ? "*" : o.groups[0] || "", text = (list.find(x => x[0] === cur) || ["", "Pick a group"])[1];
    const group = o.owner ? `<div class="fld ta-f"><span class="fl">Assigned group</span><span class="ctl ro"><span class="sv">All groups</span></span></div>`
      : `<label class="fld ta-f"><span class="fl">Assigned group</span>${ui().select("taGroup", 'data-ta="group"', "Assigned group", text, (cur ? "" : `<option value="" selected>Pick a group</option>`) + ui().opts(list, cur), { err: o.err && o.err.groups })}</label>${ui().ferr("taGroup_e", o.err && o.err.groups)}`;
    const sw = p => { const on = !!o.owner || o.powers.indexOf(p) >= 0; return `<div class="ta-sw"><span class="t" id="tap_${p}">${esc(SW.POWER_WORDS[p])}</span><span class="switch-hit"><button class="switch" type="button" role="switch" aria-checked="${on}" aria-labelledby="tap_${p}" data-ta-p="${p}"${o.owner ? ' disabled aria-describedby="taNote"' : ""}></button></span></div>`; };
    return `${group}
${ui().sec("Dispatcher permissions", "", "")}
<div class="card ta-sws">${SW.POWERS.map(sw).join("")}</div>
<p class="helper ta-note" id="taNote">${esc(o.owner ? "The owner can do everything. Only the account’s owner has this role." : "Owner approval is required to change access.")}</p>`;
  }
  const seg = (role, uid) => `<div class="seg ta-seg" role="tablist" aria-label="Role being reviewed">${[["owner", "Owner"], ["dispatcher", "Dispatcher"]].map(([k, l]) => `<button type="button" role="tab" aria-selected="${role === k}" data-ta="role" data-v="${k}" data-uid="${esc(uid)}">${l}</button>`).join("")}</div>`;
  /* drafts, the review-then-save of groups.js (SW.draftKind, SW.saveDraft): an invite, and one person's access */
  const DK = { invite: "ta:invite", access: uid => "ta:access:" + uid };
  const INVITE = {
    problems: d => {
      const w = ws(), out = {}, email = T(d.email).toLowerCase(), me = SW.me();
      if (!T(d.name)) out.name = "Type their name, the way they’ll see it.";
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) out.email = "Type the email they’ll sign in with.";
      else if (email === String(me.email || "").toLowerCase()) out.email = "That’s your own email. Invite someone else.";
      else if (teamOf(w).some(t => String(t.email || "").toLowerCase() === email)) out.email = "They’re already on the team. Open them in Team access to change their access.";
      else if (invitesOf(w).some(x => String(x.email || "").toLowerCase() === email && x.expires > SW.now() && x.id !== d.code)) out.email = "They already have an invite waiting. Send that link again, or cancel it first.";
      if (!d.groups.length) out.groups = "Pick the group they’ll work.";
      return out;
    },
    changes: () => [], dirty: d => !!(T(d.name) || T(d.email)), what: () => "this invite", discard: () => "Discard this invite?",
    plan: d => {
      const w = ws(); if ((w.invites || {})[d.code]) return { done: true };
      const t = SW.now();
      return { writes: [{ coll: "dispatchInvites", id: d.code, v: 0, data: { email: T(d.email).toLowerCase(), name: T(d.name), role: "dispatcher", groups: d.groups.slice(), powers: SW.POWERS.filter(p => d.powers.indexOf(p) >= 0),
        company: w.company || "", groupNames: d.groups.map(g => (g === "*" ? "All groups" : gname(w, g))), expires: t + INVITE_DAYS * 864e5, used: false, created: t } }] };
    }
  };
  const ACCESS = {
    problems: d => (d.groups.length ? {} : { groups: "Pick the group they’ll work." }),
    changes: d => {
      const w = ws(), out = [];
      if (JSON.stringify(d.groups) !== JSON.stringify(d.base.groups)) out.push({ icon: "store", t1: "Assigned group", t2: SW.groupsWords(w, d.base.groups) + " → " + SW.groupsWords(w, d.groups) });
      SW.POWERS.forEach(p => { const a = d.base.powers.indexOf(p) >= 0, b = d.powers.indexOf(p) >= 0; if (a !== b) out.push({ icon: b ? "check" : "lock", t1: SW.POWER_WORDS[p], t2: (a ? "On" : "Off") + " → " + (b ? "On" : "Off") }); });
      return out;
    },
    dirty: d => ACCESS.changes(d).length > 0,
    what: d => "your changes to " + (T((((ws().team || {})[d.uid]) || {}).name) || "this person") + "’s access",
    plan: d => {
      const w = ws(), cur = (w.team || {})[d.uid];
      if (!cur) return { stale: "They were removed on another phone." };
      if (JSON.stringify([cur.groups || [], cur.powers || []]) !== JSON.stringify([d.base.groups, d.base.powers])) return { stale: "Their access was changed on another phone." };
      const keep = {}; Object.keys(cur).forEach(k => { if (["id", "v", "mark", "by", "updated"].indexOf(k) < 0) keep[k] = cur[k]; });
      return { writes: [{ coll: "dispatchTeam", id: d.uid, v: cur.v | 0, data: Object.assign(keep, { groups: d.groups.slice(), powers: SW.POWERS.filter(p => d.powers.indexOf(p) >= 0) }) }] };
    }
  };
  SW.draftKind("invite", INVITE); SW.draftKind("access", ACCESS);
  const drafts = () => SW.drafts;
  function pageInvite() {
    const w = ws();
    if (!isOwner()) return onlyOwner("Invite a dispatcher");
    /* (the groups first: the invite starts with the first one picked) */
    if (!w.dready || w.invites == null || w.team == null) return SW.frame({ active: "more/team", tab: "more", top: { title: "Invite a dispatcher", sub: (w.company || "Your company") + " / Owner", back: "more/team" }, body: w.dfail || w.xfail.team || w.xfail.invites ? failBox("Team access couldn’t load") : loadingBox("Loading") });
    const gs = SW.groupsOf(w);
    const d = drafts().get(DK.invite, () => ({ kind: "invite", code: newCode(), mark: SW.newId("m"), name: "", email: "", groups: gs.length ? [gs[0].id] : [], powers: DEF_POWERS.slice(), err: {} })), e = d.err || {};
    const body = `<label class="fld" style="margin-top:21.95px"><span class="fl">Name</span><span class="ctl txt${e.name ? " bad" : ""}"><input class="in" id="taName" type="text" maxlength="60" value="${esc(d.name)}" autocomplete="off" autocapitalize="words" spellcheck="false"${e.name ? ' aria-invalid="true" aria-describedby="taName_e"' : ""}></span>${ui().ferr("taName_e", e.name)}</label>
<label class="fld"><span class="fl">Email they sign in with</span><span class="ctl txt${e.email ? " bad" : ""}"><input class="in" id="taEmail" type="email" inputmode="email" maxlength="120" value="${esc(d.email)}" autocomplete="off" autocapitalize="off" spellcheck="false"${e.email ? ' aria-invalid="true" aria-describedby="taEmail_e"' : ""}></span>${ui().ferr("taEmail_e", e.email)}</label>
<div class="ta-inv">${accessForm(w, { groups: d.groups, powers: d.powers, err: e })}</div>
<p class="helper ta-note2">${esc("The link works once, for this email, for " + INVITE_DAYS + " days.")}</p>`;
    return SW.frame({ active: "more/team", tab: "more", top: { title: "Invite a dispatcher", sub: (w.company || "Your company") + " / Owner", back: "more/team", draft: DK.invite },
      body, action: `<button class="btn primary" type="button" data-ta="review-invite">${I("arrow")}<span>Review invite</span></button>` });
  }
  function reviewRows(w, groups, powers) {
    const on = SW.POWERS.filter(p => powers.indexOf(p) >= 0), off = SW.POWERS.filter(p => powers.indexOf(p) < 0);
    return [{ icon: "store", t1: SW.groupsWords(w, groups), t2: groups.indexOf("*") >= 0 ? "Every group’s stores, drivers and texts" : "Only " + (groups.length > 1 ? "these groups’" : "this group’s") + " stores, drivers and texts" },
      { icon: "check", t1: on.length ? plural(on.length, "power") : "View only", t2: on.map(p => SW.POWER_WORDS[p]).join(" · ") || "Nothing can be changed" },
      off.length ? { icon: "lock", t1: "Not included", t2: off.map(p => SW.POWER_WORDS[p]).join(" · ") } : null].filter(Boolean);
  }
  const lrows = list => list.map(r => SW.lrow({ tint: r.icon === "lock" ? "tint-gray" : "tint-blue", icon: r.icon, t1: r.t1, t2: r.t2, cls: "l66" })).join("");
  function pageInviteReview() {
    const w = ws(); if (!isOwner()) return onlyOwner("Review invite");
    const d = drafts().get(DK.invite);
    if (!d) { setTimeout(() => SW.go("more/team/invite", "replace"), 0); return loadingPage("Review invite", "more/team"); }
    const errs = INVITE.problems(d), list = Object.keys(errs).map(k => errs[k]), se = d.saveErr || null, saving = SW.isSaving();
    const top = se && se.msg ? ui().notice("red", "alert", "Not saved", se.msg) : se && se.stale ? ui().notice("amber", "alert", "Changed on another phone", se.stale) : list.length ? ui().notice("red", "alert", "Fix this first", list[0])
      : ui().notice("green", "okc", "Ready to invite " + T(d.name), "Nothing changes until " + (SW.first(T(d.name)) || "they") + " accepts with " + T(d.email).toLowerCase() + ".");
    const body = `<div style="margin-top:17px">${top}</div>
${ui().sec("What " + (SW.first(T(d.name)) || "they") + " can do", "", "margin-top:24.68px")}
<div class="card" style="margin-top:12.32px">${lrows(reviewRows(w, d.groups, d.powers).concat([{ icon: "clock", t1: "One link, for one email", t2: T(d.email).toLowerCase() + " · works once, for " + INVITE_DAYS + " days" }]))}</div>
<p class="helper" style="margin-top:22px">Owner approval is required to change access.</p>`;
    return SW.frame({ active: "more/team", tab: "more", top: { title: "Review invite", sub: (T(d.name) || "New dispatcher") + " / Dispatcher", back: "more/team/invite" }, body,
      action: `<div class="btn-row"><button class="btn second h48" type="button" data-back="more/team/invite">Edit</button><button class="btn primary h48${saving ? " busy" : ""}" type="button" data-ta="save-invite"${list.length || (se && se.stale) ? " disabled" : ""}${saving ? ' aria-busy="true"' : ""}>Create invite link</button></div>` });
  }
  function pageLink(code) {
    const w = ws(); if (!isOwner()) return onlyOwner("Invite link");
    const x = (w.invites || {})[code];
    const top = { title: "Invite link", sub: (x ? T(x.name) || x.email : "Invite") + " / Dispatcher", back: "more/team" };
    const frame = (body, action) => SW.frame({ active: "more/team", tab: "more", top, body, action });
    if (w.invites == null || !w.dready) return frame(w.xfail.invites || w.dfail ? failBox("The invite couldn’t load") : loadingBox("Loading"));
    if (!x) return frame(`<div class="empty">${I("link", "big")}<h2>This invite isn’t here</h2><p>It may have been cancelled on another phone.</p><a class="btn second h48" href="#/more/team">Back to Team access</a></div>`);
    const link = joinLink(w.owner || SW.me().uid, code), live = !x.used && x.expires > SW.now(), until = dayOf(x.expires);
    const me = SW.first(SW.me().name), msg = "Hi " + (SW.first(x.name) || "there") + (me ? ", it's " + me : "") + ". Join " + (w.company || "our company") + " in SolidWave Dispatch: " + link + " It works once, for " + x.email + ", until " + until + ".";
    const body = `<div style="margin-top:17px">${live ? ui().notice("green", "okc", "Invite link ready", "Send it to " + (SW.first(x.name) || "them") + " yourself. It works once, for " + x.email + ", until " + until + ".") : ui().notice("gray", "clock", x.used ? "Already used" : "This link ran out", x.used ? "It was used to join." : "Cancel it and send a new invite.")}</div>
${ui().sec("The link", "", "margin-top:24.68px")}
<div class="card ta-link" style="margin-top:12.32px"><p class="u" id="taLink">${esc(link)}</p></div>
${live ? `<div class="btn-row ta-send"><a class="btn second h48" href="${esc("sms:?&body=" + encodeURIComponent(msg))}">${I("message")}<span>Text it</span></a><a class="btn second h48" href="${esc("mailto:" + x.email + "?subject=" + encodeURIComponent("Join " + (w.company || "us") + " in SolidWave Dispatch") + "&body=" + encodeURIComponent(msg))}">${I("send")}<span>Email it</span></a></div>` : ""}
<div class="card" style="margin-top:18px">${lrows(reviewRows(w, x.groups || [], x.powers || []))}</div>
<button class="textbtn danger" type="button" data-ta="cancel-invite" data-code="${esc(code)}" style="margin-top:18px">Cancel this invite</button>`;
    return frame(body, `<a class="btn primary" href="#/more/team">${I("check")}<span>Done</span></a>`);
  }
  const roleView = {};
  function pagePerson(uid) {
    const w = ws(); if (!isOwner()) return onlyOwner("Team access");
    const t = (w.team || {})[uid];
    const top = sub => ({ title: "Team access", sub, back: "more/team", tile: { act: "ta-who", icon: "shield", label: "Who can change access" } });
    const frame = (sub, body, action) => SW.frame({ active: "more/team", tab: "more", top: top(sub), body, action });
    if (w.team == null || !w.dready) return frame(w.company || "Team access", w.dfail || w.xfail.team ? failBox("Team access couldn’t load") : loadingBox("Loading"));
    if (!t) return frame(w.company || "Team access", `<div class="empty">${I("people", "big")}<h2>This person isn’t on the team</h2><p>They may have been removed on another phone.</p><a class="btn second h48" href="#/more/team">Back to Team access</a></div>`);
    const key = DK.access(uid), d = drafts().get(key, () => ({ kind: "access", uid, mark: SW.newId("m"), groups: (t.groups || []).slice(), powers: (t.powers || []).slice(), base: { groups: (t.groups || []).slice(), powers: (t.powers || []).slice() }, err: {} }));
    const role = roleView[uid] || "dispatcher", n = ACCESS.changes(d).length, name = T(t.name) || t.email;
    const body = `${seg(role, uid)}${accessForm(w, role === "owner" ? { owner: true, groups: ["*"], powers: SW.POWERS } : { groups: d.groups, powers: d.powers, err: d.err })}
${role === "owner" ? "" : `<button class="textbtn danger ta-rm" type="button" data-ta="remove" data-uid="${esc(uid)}">${esc("Remove " + name + "’s access")}</button>`}`;
    const pv = `data-ta="preview" data-uid="${esc(uid)}"`;
    const action = role === "owner" ? "" : n ? `<div class="btn-row"><button class="btn second h48" type="button" ${pv}>Preview</button><a class="btn primary h48" href="#/more/team/${esc(encodeURIComponent(uid))}/review">${esc("Review " + (n === 1 ? "1 change" : n + " changes"))}</a></div>`
      : `<button class="btn primary" type="button" ${pv}>${I("shield")}<span>Preview dispatcher view</span></button>`;
    return frame(name + " / Dispatcher", body, action);
  }
  function pagePersonReview(uid) {
    const w = ws(); if (!isOwner()) return onlyOwner("Review changes");
    const t = (w.team || {})[uid], d = drafts().get(DK.access(uid)), back = "more/team/" + encodeURIComponent(uid);
    if (!t || !d) { setTimeout(() => SW.go(back, "replace"), 0); return loadingPage("Review changes", "more/team"); }
    const rows = ACCESS.changes(d), errs = ACCESS.problems(d), se = d.saveErr || null, saving = SW.isSaving(), name = T(t.name) || t.email;
    const top = se && se.stale ? ui().notice("amber", "alert", "Changed on another phone", se.stale + " Start over to see the latest.", `<button class="textbtn left" type="button" data-ta="start-over" data-uid="${esc(uid)}">Start over</button>`)
      : se && se.msg ? ui().notice("red", "alert", "Not saved", se.msg) : Object.keys(errs).length ? ui().notice("red", "alert", "Fix this first", errs[Object.keys(errs)[0]])
      : !rows.length ? ui().notice("gray", "check", "Nothing has changed", "Go back to make a change.")
      : ui().notice("green", "okc", "Ready to save", "It takes effect at once, on every phone " + SW.first(name) + " uses.");
    const body = `<div style="margin-top:17px">${top}</div>
${rows.length ? ui().sec("Changes", "", "margin-top:24.68px") + `<div class="card" style="margin-top:12.32px">${lrows(rows)}</div>` : ""}
<p class="helper" style="margin-top:22px">Owner approval is required to change access.</p>`;
    const can = rows.length && !Object.keys(errs).length && !(se && se.stale);
    return SW.frame({ active: "more/team", tab: "more", top: { title: "Review changes", sub: name + " / Dispatcher", back }, body,
      action: `<div class="btn-row"><button class="btn second h48" type="button" data-back="${esc(back)}">Edit</button><button class="btn primary h48${saving ? " busy" : ""}" type="button" data-ta="save-access" data-uid="${esc(uid)}"${can ? "" : " disabled"}${saving ? ' aria-busy="true"' : ""}>Save changes</button></div>` });
  }
  function removeSheet(uid) {
    const w = ws(), t = (w.team || {})[uid]; if (!t || !isOwner()) return;
    const name = T(t.name) || t.email; let busy = false;
    const acts = msg => `<button class="btn second h48" type="button" data-sheet="close" data-first>Keep access</button><button class="btn danger h48" type="button" data-sheet-act="remove">Remove access</button>${msg ? `<p class="sherr" role="alert">${esc(msg)}</p>` : ""}`;
    SW.sheet.open({ title: "Remove " + name + "’s access?", desc: SW.first(name) + " can’t open " + (w.company || "your company") + " in Dispatch any more, on any phone, from the next thing it reads. What " + SW.first(name) + " did stays in the records.", actions: acts(""),
      onAct: (act, btn) => {
        if (act !== "remove" || busy) return;
        busy = true; btn.disabled = true; btn.classList.add("busy");
        const cur = (ws().team || {})[uid];
        SW.data.commit([{ coll: "dispatchTeam", id: uid, v: cur ? cur.v | 0 : 0, data: null }], SW.newId("m")).then(() => {
          SW.sheet.close(true); drafts().drop(DK.access(uid)); SW.toast(name + "’s access removed"); SW.say(name + "’s access removed"); SW.backTo("more/team");
        }, err => { busy = false; SW.fail("remove access", err); const b = document.querySelector("#sheet .sha"); if (b) b.innerHTML = acts(err && err.code === "stale" ? "Their access was changed on another phone. Close this and look again." : "Couldn’t remove. Check the connection and try again."); });
      } });
  }
  function cancelInvite(code) {
    const w = ws(), x = (w.invites || {})[code]; if (!x || !isOwner()) return;
    let busy = false;
    const acts = msg => `<button class="btn second h48" type="button" data-sheet="close" data-first>Keep it</button><button class="btn danger h48" type="button" data-sheet-act="cancel">Cancel invite</button>${msg ? `<p class="sherr" role="alert">${esc(msg)}</p>` : ""}`;
    SW.sheet.open({ title: "Cancel this invite?", desc: "The link stops working. " + (SW.first(x.name) || "They") + " can’t join with it.", actions: acts(""),
      onAct: (act, btn) => {
        if (act !== "cancel" || busy) return;
        busy = true; btn.disabled = true; btn.classList.add("busy");
        SW.data.commit([{ coll: "dispatchInvites", id: code, v: x.v | 0, data: null }], SW.newId("m")).then(() => { SW.sheet.close(true); SW.toast("Invite cancelled"); SW.say("Invite cancelled"); SW.backTo("more/team"); },
          err => { busy = false; SW.fail("cancel invite", err); const b = document.querySelector("#sheet .sha"); if (b) b.innerHTML = acts("Couldn’t cancel. Check the connection and try again."); });
      } });
  }
  /* the owner's preview: the app as this dispatcher would see it (their draft settings, before saving), read only, with a lasting label */
  function startPreview(uid) {
    const w = ws(), t = (w.team || {})[uid]; if (!t || !isOwner()) return;
    const d = drafts().get(DK.access(uid));
    SW.data.preview(true, { uid, name: T(t.name) || t.email, groups: d ? d.groups : t.groups, powers: d ? d.powers : t.powers });
    SW._previewBack = "more/team/" + encodeURIComponent(uid);
    SW.go("morning"); SW.say("Preview of " + (T(t.name) || "the dispatcher") + "’s view. Nothing can be saved.");
  }
  /* screen 59's Dispatcher preview: whose view (with one dispatcher, theirs straight away) */
  SW.previewPicker = () => {
    const w = ws(), team = teamOf(w); if (!team.length || !isOwner()) return;
    if (team.length === 1) { startPreview(team[0].id); return; }
    SW.sheet.open({ title: "Whose view?", desc: "Preview shows the app as they would see it. It changes nothing.",
      body: `<div class="card radios">${team.map((t, i) => `<button class="rrow" type="button" data-sheet-act="${esc(t.id)}"${i ? "" : " data-first"}><span>${esc(T(t.name) || t.email)}<span class="rsub">${esc(SW.groupsWords(w, t.groups) + " · " + SW.powersWords(t.powers))}</span></span>${I("right")}</button>`).join("")}</div>`,
      onAct: uid => { SW.sheet.close(true); startPreview(uid); } });
  };
  SW.previewBand = () => (!SW.preview.on ? "" : `<div class="pvband" role="status"><span class="pill violet"><span class="dot" aria-hidden="true"></span>Preview</span><span class="pvt">${esc((SW.preview.name || "A dispatcher") + "’s view · read only")}</span><button class="link pvx" type="button" data-act="pv-exit">Exit preview</button></div>`);
  function endPreview() {
    if (!SW.preview.on) return;
    const back = SW._previewBack || "more/team"; SW._previewBack = "";
    SW.data.preview(false); SW.go(back); SW.say("Preview ended");
  }

  /* ---------- the join page: an invited person signs in or makes a login, sees what they're joining, and accepts ---------- */
  const J = { key: "", inv: undefined, err: "", busy: false, mode: "signin", sent: false, msg: "" };
  const gate = inner => `<div class="gate on-navy"><div class="inner">
  <div class="brand">${SW.wave()}<div class="name">SolidWave</div><div class="prod">Dispatch</div></div>
  ${inner}
  <p class="foot">One login / Dispatch and Tracker</p>
</div></div>`;
  const note = (bad, msg, id) => (msg ? `<div class="notice ${bad ? "red" : "green"} formerr"${id ? ` id="${id}"` : ""} role="alert">${I(bad ? "alert" : "check")}<div class="nt"><div class="n2" style="margin:0">${esc(msg)}</div></div></div>` : "");
  function pageJoin(owner, code) {
    const s = SW.state, u = s.user, f = SW.form || {}, key = owner + "/" + code;
    if (J.key !== key) Object.assign(J, { key, inv: undefined, err: "", busy: false, mode: "signin", sent: false, msg: "" });
    if (s.auth === "starting") return gate(`<div class="sheet" aria-busy="true"><div class="spinner" role="status" aria-label="Opening"></div></div>`);
    if (!u) {
      const create = J.mode === "create", can = SW.data.canCreate();
      const form = create && can ? `<form class="jform" id="joincreate" novalidate>
  <div class="stack" style="margin-top:22px">
    <label class="field"><span class="lbl">Email the invite went to</span><input class="input" id="jcEm" data-keep type="email" autocomplete="username" inputmode="email" autocapitalize="off" spellcheck="false"${J.err === "email" ? ' aria-invalid="true" aria-describedby="jerr"' : ""}></label>
    <label class="field"><span class="lbl">New password, 12 characters or more</span><input class="input" id="jcPw" type="password" autocomplete="new-password"${J.err === "pass" ? ' aria-invalid="true" aria-describedby="jerr"' : ""}></label>
    <label class="field"><span class="lbl">The same password again</span><input class="input" id="jcPw2" type="password" autocomplete="new-password"></label>
  </div>
  ${note(true, J.msg, "jerr")}
  <button class="btn primary h48${J.busy ? " busy" : ""}" type="submit">Make my login</button>
  <button class="textbtn" type="button" data-jn="signin" style="margin-top:12px">I have a login: sign in</button></form>`
        : create ? `<p class="lead" style="margin-top:18px">Make your login in SolidWave Tracker (one login for both apps) and confirm your email there. Then open this link again and sign in.</p>
  <div class="actions"><a class="btn primary h48" href="${esc(SW.TRACKER_URL)}" target="_blank" rel="noopener">${I("link")}<span>Open SolidWave Tracker</span></a><button class="textbtn" type="button" data-jn="signin">I have a login: sign in</button></div>`
        : `<form id="signin" novalidate>
  <div class="stack" style="margin-top:22px">
    <label class="field"><span class="lbl">Email the invite went to</span><input class="input" id="em" data-keep name="email" type="email" autocomplete="username" inputmode="email" autocapitalize="off" spellcheck="false" value="${esc(f.email || "")}"${f.err === "email" ? ' aria-invalid="true" aria-describedby="err"' : ""}></label>
    <label class="field"><span class="lbl">Password</span><input class="input" id="pw" data-keep name="password" type="password" autocomplete="current-password"${f.err === "pass" ? ' aria-invalid="true" aria-describedby="err"' : ""}></label>
  </div>
  ${note(!f.ok, f.msg, "err")}
  <button class="btn primary h48${f.busy ? " busy" : ""}" type="submit">Sign in</button>
  <button class="textbtn" type="button" data-jn="create" style="margin-top:12px">New here? Make a login</button></form>`;
      return gate(`<div class="sheet"><h1>You’re invited</h1><p class="lead">${esc(create ? "Make your own login with the email the invite went to." : "Sign in with the email the invite went to. One login works for Dispatch and Tracker.")}</p>${form}</div>`);
    }
    const who = u.email || "this login";
    if (!u.verified) {
      return gate(`<div class="sheet"><h1>Confirm your email</h1><p class="lead">${esc(J.sent ? "We sent a link to " + who + ". Open it, then come back and tap I’ve confirmed it." : "The invite opens once " + who + " is confirmed. We’ll send you a link.")}</p>
  ${note(!!J.err, J.msg)}
  <div class="actions">${J.sent ? `<button class="btn primary h48${J.busy ? " busy" : ""}" type="button" data-jn="checked">${I("check")}<span>I’ve confirmed it</span></button><button class="btn second h48" type="button" data-jn="send">Send the link again</button>`
    : `<button class="btn primary h48${J.busy ? " busy" : ""}" type="button" data-jn="send">${I("send")}<span>Send the link</span></button>`}
  <button class="textbtn" type="button" data-act="signout">Use another login</button></div></div>`);
    }
    if (J.inv === undefined) {
      if (!J.busy) {
        J.busy = true;
        SW.data.readInvite(owner, code).then(x => { J.busy = false; J.inv = x; J.err = ""; SW.set({}); },
          err => { J.busy = false; J.inv = null; J.err = err && err.code === "permission-denied" ? "denied" : "network"; SW.fail("read invite", err); SW.set({}); });
      }
      return gate(`<div class="sheet" aria-busy="true"><h1>Opening your invite</h1><div class="spinner" role="status" aria-label="Loading" style="margin-top:26px"></div></div>`);
    }
    const x = J.inv, already = (s.spaces || []).find(sp => sp.owner === owner && sp.team);
    const dead = (h, p, more) => gate(`<div class="sheet"><h1>${esc(h)}</h1><p class="lead">${esc(p)}</p><div class="actions">${more || ""}<button class="textbtn" type="button" data-act="signout">Use another login</button></div></div>`);
    if (already) return dead("You’re already on the team", "You work in " + (already.company || "this company") + " in Dispatch already.", `<button class="btn primary h48" type="button" data-jn="open" data-owner="${esc(owner)}">${I("arrow")}<span>${esc("Open " + (already.company || "it"))}</span></button>`);
    if (!x) return J.err === "network" ? dead("The invite couldn’t open", "Check the internet connection, then try again.", `<button class="btn primary h48" type="button" data-jn="retry">Try again</button>`)
      : dead("This link doesn’t open for " + who, "It may be for another email, or it was cancelled. Sign in with the email the invite went to, or ask the owner for a new link.");
    if (x.used) return dead("This invite was already used", "Each link works once. Ask the owner for a new one if you still need to join.");
    if (!(x.expires > SW.now())) return dead("This invite link has run out", "Ask the owner for a new one.");
    const powers = SW.POWERS.filter(p => (x.powers || []).indexOf(p) >= 0);
    const groups = (x.groupNames || []).length ? x.groupNames.join(", ") : (x.groups || []).indexOf("*") >= 0 ? "All groups" : plural((x.groups || []).length, "group");
    return gate(`<div class="sheet"><h1>${esc("Join " + (x.company || "this company"))}</h1><p class="lead">${esc("As a dispatcher, signed in as " + who + ".")}</p>
  <div class="ws jws"><span class="wsi">${I("store")}</span><span class="txt"><span class="t1" style="display:block">${esc(x.company || "Your company")}</span><span class="t2" style="display:block">${esc("Dispatcher · " + groups)}</span></span>${I("check", "ok")}</div>
  <ul class="jcan" aria-label="What you can do">${powers.map(p => `<li>${I("check")}<span>${esc(SW.POWER_WORDS[p])}</span></li>`).join("") || `<li>${I("lock")}<span>View only</span></li>`}</ul>
  ${note(true, J.msg)}
  <div class="actions"><button class="btn primary h48${J.busy ? " busy" : ""}" type="button" data-jn="accept" data-owner="${esc(owner)}" data-code="${esc(code)}">${I("arrow")}<span>Accept and continue</span></button><button class="textbtn" type="button" data-act="signout">Use another login</button></div></div>`);
  }
  SW.joinView = r => ["join", () => pageJoin(r[1] || "", r[2] || "")];
  const PW_MIN = 12;
  const AUTH_WORDS = { "auth/email-already-in-use": "There’s already a login for that email. Sign in instead.", "auth/invalid-email": "Check the email address.", "auth/weak-password": "Pick a longer password.",
    "auth/network-request-failed": "No internet connection. Check it, then try again.", "auth/too-many-requests": "Too many tries. Wait a few minutes, then try again.", unsupported: "This version of the app can’t make a login yet. Make it in SolidWave Tracker." };
  document.addEventListener("submit", e => {
    if (e.target.id !== "joincreate") return;
    e.preventDefault(); if (J.busy) return;
    const email = T((document.getElementById("jcEm") || {}).value).toLowerCase(), pass = (document.getElementById("jcPw") || {}).value || "", pass2 = (document.getElementById("jcPw2") || {}).value || "";
    const bad = (k, m, id) => { Object.assign(J, { err: k, msg: m }); SW.set({}); setTimeout(() => { const i = document.getElementById(id); if (i) i.focus(); }, 0); };
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return bad("email", "Type the email the invite went to.", "jcEm");
    if (pass.length < PW_MIN) return bad("pass", "Passwords are 12 characters or more.", "jcPw");
    if (pass !== pass2) return bad("pass", "The two passwords aren’t the same.", "jcPw2");
    Object.assign(J, { busy: true, err: "", msg: "" }); SW.set({});
    SW.data.createAccount(email, pass).then(() => SW.data.sendVerify()).then(() => { Object.assign(J, { busy: false, sent: true, msg: "" }); SW.set({}); },
      err => { SW.fail("make a login", err); const used = err && err.code === "auth/email-already-in-use"; Object.assign(J, { busy: false, err: "email", msg: AUTH_WORDS[(err && err.code) || ""] || "Couldn’t make the login. Try again.", mode: used ? "signin" : J.mode }); if (used) SW.form = { email, err: "pass", msg: AUTH_WORDS["auth/email-already-in-use"] }; SW.set({}); });
  });
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-jn]"); if (!b || !document.getElementById("app").contains(b)) return;
    const act = b.dataset.jn;
    if (act === "create" || act === "signin") { J.mode = act; J.msg = ""; J.err = ""; SW.form = {}; SW.set({}); return; }
    if (act === "retry") { J.inv = undefined; J.err = ""; SW.set({}); return; }
    if (act === "open") { SW.data.openSpace(b.dataset.owner); SW.go("morning", "replace"); return; }
    if (J.busy) return;
    if (act === "send") { const again = J.sent; J.busy = true; SW.set({}); SW.data.sendVerify().then(() => { Object.assign(J, { busy: false, sent: true, err: "", msg: again ? "Sent again." : "" }); SW.set({}); }, err => { SW.fail("send the email check", err); Object.assign(J, { busy: false, err: "send", msg: AUTH_WORDS[(err && err.code) || ""] || "Couldn’t send the link. Try again." }); SW.set({}); }); return; }
    if (act === "checked") { J.busy = true; SW.set({}); SW.data.reloadUser().then(u => { J.busy = false; if (!u || !u.verified) Object.assign(J, { err: "verify", msg: "It isn’t confirmed yet. Open the link in the email, then try again." }); else Object.assign(J, { err: "", msg: "" }); SW.set({}); }, err => { SW.fail("check the email", err); Object.assign(J, { busy: false, err: "verify", msg: "Couldn’t check. Try again." }); SW.set({}); }); return; }
    if (act === "accept") {
      const x = J.inv, owner = b.dataset.owner, code = b.dataset.code, u = SW.state.user; if (!x || !u) return;
      J.busy = true; J.msg = ""; SW.set({});
      const team = { uid: u.uid, email: x.email, name: x.name, role: "dispatcher", groups: x.groups, powers: x.powers, invite: code, company: x.company || "" };
      SW.data.accept(owner, code, team, { company: x.company || "" }).then(() => {
        J.busy = false; SW.form = {}; SW.data.openSpace(owner); SW.go("morning", "replace");
        const m = "You joined " + (x.company || "the team"); SW.toast(m); SW.say(m);
      }, err => { SW.fail("accept invite", err); Object.assign(J, { busy: false, msg: err && err.code === "permission-denied" ? "This invite changed, ran out or was already used. Ask the owner for a new link." : "Couldn’t join. Check the connection and try again." }); SW.set({}); });
    }
  });

  /* ---------- More: Reliability for everyone who works a group; Team access for the owner (screen 42's words and icons) ---------- */
  SW.moreRows.reliability = () => SW.lrow({ href: "#/more/reliability", tint: "tint-blue", icon: "bars", t1: "Reliability", t2: "Check driver response history", cls: "r63" });
  SW.moreRows.access = () => (isOwner() ? SW.lrow({ href: "#/more/team", tint: "tint-blue", icon: "people", t1: "Team access", t2: "Owner and dispatcher roles", cls: "r66" }) : "");

  /* ---------- small shared states ---------- */
  const loadingBox = what => `<div class="empty" aria-busy="true"><div class="spinner" role="status" aria-label="${esc(what)}"></div><p>${esc(what)}</p></div>`;
  const failBox = h => `<div class="empty"><h2>${esc(h)}</h2><p>Check the internet connection, then try again. Nothing was changed.</p><button class="btn second h48" type="button" data-act="retry">Try again</button></div>`;
  const loadingPage = (title, back) => SW.frame({ active: "more", top: { title, sub: ws().company || "", back }, body: loadingBox("Loading") });
  const noGroup = title => SW.frame({ active: "more/reliability", tab: "more", top: { title, sub: ws().company || "", back: "more" }, body: `<div class="empty">${I("people", "big")}<h2>No groups yet</h2><p>Reliability shows each group’s crew once a group is set up.</p></div>` });

  /* ---------- addresses ---------- */
  SW.peopleView = r => {
    const [, a, b, c] = r;
    if (a === "reliability") {
      if (b === "exceptions") return ["more/reliability/exceptions", pageExceptions];
      if (b && c) return ["more/reliability/d/day", () => pageShift(b, c)];
      if (b) return ["more/reliability/d", () => pageDriver(b)];
      return ["more/reliability", pageCrew];
    }
    if (b === "invite") return c === "review" ? ["more/team/invite/review", pageInviteReview] : ["more/team/invite", pageInvite];
    if (b === "link" && c) return ["more/team/link", () => pageLink(c)];
    if (b && c === "review") return ["more/team/p/review", () => pagePersonReview(b)];
    if (b) return ["more/team/p", () => pagePerson(b)];
    return ["more/team", pageTeam];
  };
  const oldTitle = SW.pageTitle;
  SW.pageTitle = key => ({ "more/reliability": "Reliability", "more/reliability/d": "Driver history", "more/reliability/d/day": "What happened", "more/reliability/exceptions": "Exceptions",
    "more/team": "Team access", "more/team/invite": "Invite a dispatcher", "more/team/invite/review": "Review invite", "more/team/link": "Invite link", "more/team/p": "Team access", "more/team/p/review": "Review changes", join: "Join", memberwait: "Not ready yet", "groups/owner": "Groups" })[key]
    || (oldTitle ? oldTitle(key) : "");

  /* ---------- taps and typing ---------- */
  document.addEventListener("click", e => {
    const t = e.target.closest("[data-g='rl-filter'], [data-g='ta-who'], [data-rl], [data-ta], [data-ta-p], [data-act='pv-exit']");
    if (!t) return;
    if (t.dataset.act === "pv-exit") { e.preventDefault(); endPreview(); return; }
    if (!document.getElementById("app").contains(t)) return;
    if (t.dataset.g === "rl-filter") { filterSheet(); return; }
    if (t.dataset.g === "ta-who") { whoSheet(); return; }
    const rl = t.dataset.rl;
    if (rl === "meas") { meas = t.dataset.v; SW.set({}); SW.say(t.textContent + " shown"); return; }
    if (rl === "retry") { const g = SW.currentGroup(), h = ws().hist; if (g) SW.data.history(h && h.asked ? h.asked : SW.addDays(SW.todayIn(g.tz), -7 * WEEKS)).then(() => SW.set({}), () => SW.set({})); return; }
    if (rl === "correct") { correctSheet(t.dataset.id, t.dataset.day); return; }
    if (t.dataset.taP) {   /* a switch: the draft changes; nothing is saved until the review */
      const r = SW.route(), key = r[2] === "invite" ? DK.invite : DK.access(r[2]), d = drafts().get(key); if (!d || t.disabled) return;
      const p = t.dataset.taP, i = d.powers.indexOf(p);
      if (i >= 0) d.powers.splice(i, 1); else d.powers.push(p);
      drafts().keep(); SW.set({}); SW.say(SW.POWER_WORDS[p] + (i >= 0 ? " off" : " on") + ". Not saved yet.");
      setTimeout(() => { const s = document.querySelector("[data-ta-p='" + p + "']"); if (s) s.focus({ preventScroll: true }); }, 0);
      return;
    }
    const ta = t.dataset.ta;
    if (ta === "role") { roleView[t.dataset.uid || ""] = t.dataset.v; SW.set({}); SW.say((t.dataset.v === "owner" ? "The owner’s role" : "The dispatcher’s access") + " shown"); return; }
    if (ta === "review-invite") {
      const d = drafts().get(DK.invite); if (!d) return;
      const n = document.getElementById("taName"), m = document.getElementById("taEmail"); if (n) d.name = n.value; if (m) d.email = m.value;
      const errs = INVITE.problems(d); d.err = errs; drafts().keep();
      if (Object.keys(errs).length) { SW.set({}); const f = document.querySelector(errs.name ? "#taName" : errs.email ? "#taEmail" : "#taGroup"); if (f) f.focus(); SW.say(errs[Object.keys(errs)[0]]); return; }
      SW.go("more/team/invite/review"); return;
    }
    if (ta === "save-invite") {
      const d = drafts().get(DK.invite); if (!d || t.disabled || SW.isSaving()) return;
      const code = d.code, name = T(d.name);
      SW.saveDraft(DK.invite, () => { SW.toast("Invite ready for " + name); SW.say("Invite link ready. Send it yourself."); SW.backTo("more/team", "more/team/link/" + code); });
      return;
    }
    if (ta === "save-access") {
      const uid = t.dataset.uid; if (!drafts().get(DK.access(uid)) || t.disabled || SW.isSaving()) return;
      SW.saveDraft(DK.access(uid), () => { SW.toast("Access saved"); SW.say("Access saved"); SW.backTo("more/team/" + encodeURIComponent(uid)); });
      return;
    }
    if (ta === "start-over") { drafts().drop(DK.access(t.dataset.uid)); SW.go("more/team/" + encodeURIComponent(t.dataset.uid), "replace"); return; }
    if (ta === "remove") { removeSheet(t.dataset.uid); return; }
    if (ta === "cancel-invite") { cancelInvite(t.dataset.code); return; }
    if (ta === "preview") { startPreview(t.dataset.uid); return; }
  });
  document.addEventListener("change", e => {
    const el = e.target; if (!el || !el.dataset || el.dataset.ta !== "group") return;
    const r = SW.route(), key = r[2] === "invite" ? DK.invite : DK.access(r[2]), d = drafts().get(key); if (!d) return;
    d.groups = el.value ? [el.value] : []; if (d.err) delete d.err.groups; drafts().keep(); SW.set({});
  });
  document.addEventListener("input", e => {
    const el = e.target; if (!el || (el.id !== "taName" && el.id !== "taEmail")) return;
    const d = drafts().get(DK.invite); if (!d) return;
    if (el.id === "taName") { d.name = el.value; if (d.err) delete d.err.name; } else { d.email = el.value; if (d.err) delete d.err.email; }
    drafts().keep();
  });
})(window.SW);
