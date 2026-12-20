/* SolidWave Dispatch, batch 6: the weekly schedule on a phone. Screens 16 (the week), 17 (a day), 18 (swap two people), 19 (time off
   and what it does to coverage) and 20 (the review before publishing); 47 is the computer layout (later).
   A day's plan is kept the way day.js describes it, in users/{uid}/dispatchDays/{gid}_{day}: the published plan is what drivers and
   the Morning board go by, and a change waits in the day's draft until the week is published, in one save. Time away is kept per
   person (dispatchPeople). The tracker's records are only read. Nothing here texts anyone: texting isn't live yet, so publishing
   saves the schedule and says plainly that the schedule texts are waiting. */
"use strict";
(function (SW) {
  const esc = SW.esc, I = SW.icon;
  const ws = () => SW.state.ws || {};
  const ui = () => SW.ui;
  const T = s => String(s == null ? "" : s).trim();
  const copy = o => JSON.parse(JSON.stringify(o == null ? null : o));
  const query = () => new URLSearchParams(location.hash.split("?")[1] || "");
  const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
  const word = n => (n >= 0 && n <= 10 ? WORDS[n] : String(n));
  const isDay = s => { const d = SW.parseYmd(s); return !!d && SW.ymd(d) === s; };
  const uid = () => (SW.state.user || {}).uid || "";
  /* (batch 8) changing the schedule needs "Edit the weekly schedule"; a preview never changes anything */
  const mayEdit = () => SW.can("schedule") && !SW.preview.on;
  SW.addIcons({ list: "M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01" });

  /* ---------- people, stores, trucks ---------- */
  const driverOf = id => (ws().drivers || []).find(d => d.id === id) || null;
  const nameOf = id => T((driverOf(id) || {}).name) || "A driver no longer in the tracker";
  const firstOf = id => SW.first(T((driverOf(id) || {}).name)) || "This driver";
  const avOf = (id, cls) => ui().av({ id, name: T((driverOf(id) || {}).name) || "?" }, "a36" + (cls ? " " + cls : ""));
  const truckOf = id => (ws().trucks || []).find(t => t.id === id) || null;
  const unitOf = s => { const t = s && s.truckId ? truckOf(s.truckId) : null; return t ? T(t.unit) || "Truck" : ""; };
  const truckText = s => (unitOf(s) ? "Truck " + unitOf(s) : "No truck set");
  const storeOf = s => SW.storeShort(s.store.s, ws().stores);
  const startText = s => (SW.mins(s.start) == null ? "No start time" : SW.clock(s.start));
  const names = ids => ui().list3(ids.map(nameOf));

  /* ---------- days ---------- */
  const monOf = d => SW.addDays(d, -SW.dow(d));
  const week7 = m => [0, 1, 2, 3, 4, 5, 6].map(i => SW.addDays(m, i));
  const md = d => { const x = SW.parseYmd(d); return x.toLocaleDateString("en-US", { month: "short" }) + " " + x.getDate(); };
  const dLong = d => SW.DAYS_LONG[SW.dow(d)] + ", " + md(d);
  const dShort = d => SW.DAYS[SW.dow(d)] + ", " + md(d);
  const wdName = d => SW.DAYS_LONG[SW.dow(d)];
  const LETTER = ["M", "T", "W", "Th", "F", "S", "Su"];
  const works = (w, g, d) => { const id = SW.tplIdOn(g, d); return !!(id && SW.tplById(w, id)); };
  const todayOf = g => SW.todayIn(g.tz);
  /* the app loads the days from a week ago on (data.js); older plans aren't here to show */
  const since = () => SW.ymd(new Date(SW.now() - 8 * 86400000));
  const nextWork = (w, g, from) => { for (let i = 0; i < 28; i++) { const d = SW.addDays(from, i); if (works(w, g, d)) return d; } return from; };
  /* "4:00 PM" at a moment on the group's clock (minutes always shown, as the rest of the schedule shows times) */
  const clockAt = (ms, g) => SW.clock(SW.hm(SW.minsAt(ms, g.tz)));
  const whenText = (ms, g) => (ms ? md(SW.dayAt(ms, g.tz)) + ", " + clockAt(ms, g) : "");
  const spanDays = (a, b) => { const out = []; for (let d = a; d <= (b || a) && out.length < 92; d = SW.addDays(d, 1)) out.push(d); return out; };

  /* the day being looked at: the address says it, else the last one looked at, else the group's next working day. Week, Day and
     Availability keep it when switching */
  let picked = { gid: "", day: "" };
  function dayHere(w, g) {
    const q = query().get("day");
    if (isDay(q)) return q;
    if (picked.gid === g.id && isDay(picked.day)) return picked.day;
    return nextWork(w, g, todayOf(g));
  }
  const pick = (g, d) => { picked = { gid: g.id, day: d }; };

  /* ---------- a day's plan ---------- */
  const byStart = w => (a, b) => (SW.mins(a.start) == null ? -1 : SW.mins(a.start)) - (SW.mins(b.start) == null ? -1 : SW.mins(b.start))
    || SW.storeShort(a.store.s, w.stores).localeCompare(SW.storeShort(b.store.s, w.stores)) || a.i - b.i;
  /* the group's stores as they're set up now: a saved day keeps its people, and a store or truck added since shows as open */
  function fit(w, g, slots, closed) {
    const info = SW.groupInfo(w, g), seen = {}, out = [];
    slots.forEach(s => { const x = info.stores.find(y => y.id === s.sid); if (!x || s.i >= x.trucks || seen[s.key]) return; seen[s.key] = 1; out.push(s); });
    info.stores.forEach(x => {
      if ((closed || []).indexOf(x.id) >= 0) return;
      for (let i = 0; i < x.trucks; i++) { const key = x.id + "#" + i; if (!seen[key]) { seen[key] = 1; out.push({ key, sid: x.id, i, store: x, start: x.start, truckId: (x.truckIds || [])[i] || "", driverId: "" }); } }
    });
    return out.sort(byStart(w));
  }
  function rolesOf(p) {
    const r = {};
    p.slots.forEach(s => { if (s.driverId) (r[s.driverId] = r[s.driverId] || []).push({ kind: "route", slot: s }); });
    p.standby.forEach(id => (r[id] = r[id] || []).push({ kind: "standby" }));
    return r;
  }
  const VERSION = { draft: "Draft", published: "Published", tracker: "From the tracker" };
  /* the plan the schedule shows for a day: its draft when there is one (o.live: only what's published, for a day under way),
     with the published plan beside it to tell what the draft changes */
  function planOf(w, g, day, o) {
    const live = !!(o && o.live), p = SW.planFor(w, g, day, live ? undefined : { draft: true }), doc = p.doc;
    const version = p.source === "draft" ? "draft" : p.source === "schedule" ? "published" : "tracker";
    const slots = fit(w, g, p.slots, p.closed);
    let pub = null;
    if (doc && Array.isArray(doc.slots)) {
      const q = version === "published" ? p : SW.planFor(w, g, day);
      pub = Object.assign({}, q, { slots: version === "published" ? slots : fit(w, g, q.slots, q.closed) });
      pub.R = rolesOf(pub);
    }
    const out = Object.assign({}, p, { slots, version, pub, pubAt: (doc && doc.published) || 0, crewIds: new Set(p.info.crew.map(c => c.id)) });
    out.R = rolesOf(out);
    return out;
  }
  const roleIn = (p, id) => { const l = p.R[id] || []; return l.length ? l[0] : { kind: p.away.indexOf(id) >= 0 ? "away" : "off" }; };
  const roleKey = r => (r.kind === "route" ? "r:" + r.slot.key : r.kind === "standby" ? "sb" : "-");
  const changed = (p, id) => p.version === "draft" && !!p.pub && roleKey(roleIn(p, id)) !== roleKey(roleIn(p.pub, id));
  const has = r => r.kind === "route" || r.kind === "standby";
  const crewIds = (w, g) => SW.groupInfo(w, g).crew.map(c => c.id);
  const inCrew = (w, g, id) => crewIds(w, g).indexOf(id) >= 0;
  /* the people in a schedule: the crew, then anyone a saved day still has on a truck */
  function peopleOf(w, g, plans) {
    const ids = crewIds(w, g);
    plans.forEach(p => p.slots.forEach(s => { if (s.driverId && ids.indexOf(s.driverId) < 0) ids.push(s.driverId); }));
    return ids;
  }

  /* a day that has started can't be changed here: past days, and today once its texts or first start have begun (the Morning board
     runs it then, so an offer or a reply never loses its truck under it) */
  const realEvents = (w, gid, day) => (w.events || []).filter(e => e && e.gid === gid && e.day === day);
  function lockOf(w, g, day, slots) {
    const t = todayOf(g);
    if (day < t) return "past";
    if (day > t) return "";
    if (realEvents(w, g.id, day).length) return "running";
    const first = Math.min(...(slots || []).map(s => SW.mins(s.start)).filter(x => x != null));
    return isFinite(first) && SW.nowMinsIn(g.tz) >= first ? "running" : "";
  }
  function editPlan(w, g, day) { const base = planOf(w, g, day, { live: true }), lock = lockOf(w, g, day, base.slots); return { p: lock ? base : planOf(w, g, day), lock }; }
  const lockNote = (lock, day) => lock === "past" ? ui().notice("gray", "clock", dLong(day) + " is over", "This is the plan it ran on. Past days can’t be changed.")
    : `<a class="notice amber go-r" href="#/morning">${I("sunrise")}<div class="nt"><div class="n1">${esc(wdName(day) + "’s morning has started")}</div><div class="n2">Make today’s changes on the Morning board, so offers and replies stay with their trucks.</div></div>${I("right", "go")}</a>`;

  /* a standby's report time: the standby check, counted from the day's first start; and where they cover */
  function sbWhen(w, g, day, slots) {
    const t = SW.tplById(w, SW.tplIdOn(g, day)), v = t ? SW.tplVer(t, day) : null;
    const starts = slots.map(s => SW.mins(s.start)).filter(x => x != null);
    if (!starts.length) return "";
    return SW.clock(SW.hm(Math.min(...starts) - (v && v.standby ? v.standby.before | 0 : 0)));
  }
  function sbWhere(w, slots) {
    const ids = [...new Set(slots.map(s => s.sid))];
    if (!ids.length) return "No stores open";
    if (ids.length === 1) return SW.storeShort(slots[0].store.s, w.stores);
    return ids.length === 2 ? "Both stores" : "All " + word(ids.length) + " stores";
  }
  /* what a person does on a day, as a row says it */
  function roleText(w, g, day, p, r) {
    if (r.kind === "route") return { t2: storeOf(r.slot) + " · " + startText(r.slot), right: truckText(r.slot), tone: "" };
    if (r.kind === "standby") { const at = sbWhen(w, g, day, p.slots); return { t2: sbWhere(w, p.slots) + (at ? " · " + at : ""), right: "Standby", tone: "violet" }; }
    if (r.kind === "away") return { t2: "Time off approved", right: "Away", tone: "amber" };
    return { t2: "Not scheduled that day", right: "Off", tone: "" };
  }

  /* ---------- the plan in the shape it's saved in (day.js): closed stores keep their trucks, so reopening one brings them back ---------- */
  function rawOf(w, g, day, live) {
    const key = SW.dayKey(g.id, day), doc = SW.dayDoc(w, g.id, day);
    const w2 = doc && Array.isArray(doc.closed) && doc.closed.length ? Object.assign({}, w, { days: Object.assign({}, w.days, { [key]: Object.assign({}, doc, { closed: [] }) }) }) : w;
    const p = SW.planFor(w2, g, day, live ? undefined : { draft: true });
    if (live && p.source !== "schedule") return null;
    return withOff(w, g, { slots: fit(w, g, p.slots, []).map(s => ({ sid: s.sid, i: s.i, truckId: s.truckId || "", driverId: s.driverId || "" })), standby: p.standby.slice() });
  }
  function withOff(w, g, r) {
    const on = new Set(r.slots.map(s => s.driverId).filter(Boolean).concat(r.standby));
    r.off = crewIds(w, g).filter(id => !on.has(id));
    return r;
  }
  const canon = r => !r ? "" : JSON.stringify([r.slots.map(s => s.sid + "#" + s.i + "=" + (s.driverId || "")).sort(), (r.standby || []).slice().sort()]);
  const sameRaw = (a, b) => canon(a) === canon(b);
  const draftOf = (w, g, day) => { const d = SW.dayDoc(w, g.id, day); return d && d.draft && Array.isArray(d.draft.slots) ? copy(d.draft) : null; };
  const docV = (w, g, day) => (SW.dayDoc(w, g.id, day) || {}).v | 0;
  /* a draft equal to what's published is no draft at all */
  const draftWrite = (w, g, day, next) => { const pub = rawOf(w, g, day, true); return SW.dayDocWrite(w, g.id, day, { draft: pub && sameRaw(next, pub) ? null : next }); };
  const swapRaw = (r, a, b) => { const f = id => (id === a ? b : id === b ? a : id), o = copy(r); o.slots.forEach(s => { s.driverId = f(s.driverId); }); o.standby = o.standby.map(f); return o; };
  const dropRaw = (r, id) => { const o = copy(r); o.slots.forEach(s => { if (s.driverId === id) s.driverId = ""; }); o.standby = o.standby.filter(x => x !== id); return o; };
  function coverRaw(r, target, who, q) {
    const o = copy(r);
    if (target.kind === "route") { const s = o.slots.find(x => x.sid === target.slot.sid && x.i === target.slot.i); if (s) s.driverId = q; o.standby = o.standby.filter(id => id !== q); }
    else o.standby = o.standby.map(id => (id === who ? q : id)).filter((id, i, a) => a.indexOf(id) === i);
    return o;
  }

  /* ---------- the week ---------- */
  function weekModel(w, g, day) {
    const mon = monOf(day), days = week7(mon), work = days.filter(d => works(w, g, d));
    const ed = work.map(d => editPlan(w, g, d)), plans = ed.map(x => x.p), locks = ed.map(x => x.lock);
    let routes = 0, gaps = 0, sb = 0; const used = new Set();
    plans.forEach(p => {
      p.slots.forEach(s => { routes++; if (!s.driverId || p.away.indexOf(s.driverId) >= 0) gaps++; if (s.driverId) used.add(s.driverId); });
      sb += p.standby.length; p.standby.forEach(id => used.add(id));
    });
    const v = plans.map(p => p.version);
    const label = !v.length ? "" : v.every(x => x === "published") ? "published" : v.some(x => x === "draft") ? "draft" : v.every(x => x === "tracker") ? "tracker" : "partly";
    return { mon, days, work, plans, locks, ids: peopleOf(w, g, plans), routes, gaps, sb, people: used.size, label,
      range: work.length ? SW.rangeText(work[0], work[work.length - 1]) : SW.rangeText(mon, SW.addDays(mon, 6)) };
  }
  const LABEL = { published: "Published", draft: "Draft", tracker: "From the tracker", partly: "Partly published" };
  const tabs = (on, day) => `<div class="seg" role="tablist" aria-label="Schedule views" style="margin-top:15px">${[["week", "Week", "#/schedule?day=" + day], ["day", "Day", "#/schedule/day/" + day], ["availability", "Availability", "#/schedule/availability?day=" + day]]
    .map(([k, l, h]) => `<a role="tab" href="${h}" aria-selected="${on === k}">${l}</a>`).join("")}</div>`;
  /* "Eli D." in the narrow name column; two people with the same short name get their full names */
  function shortNames(ids) {
    const out = {}, n = {};
    ids.forEach(id => { const p = T((driverOf(id) || {}).name).split(/\s+/).filter(Boolean); const s = !p.length ? "?" : p.length === 1 ? p[0] : p[0] + " " + p[p.length - 1][0].toUpperCase() + "."; out[id] = s; n[s] = (n[s] || 0) + 1; });
    ids.forEach(id => { if (n[out[id]] > 1) out[id] = nameOf(id); });
    return out;
  }
  /* cells narrower than this are hard to tap: a list by day is offered instead */
  function colWidth(n) {
    const avail = innerWidth >= 1024 ? Math.min(innerWidth - 225 - 72, 1144) : innerWidth - 32;
    return Math.min(42.5, (avail - 2 - 21 - 68) / Math.max(1, n));
  }
  let listMode = false;
  function cellParts(p, id) {
    const r = roleIn(p, id), multi = (p.R[id] || []).length > 1, awayOn = has(r) && p.away.indexOf(id) >= 0, gone = has(r) && !p.crewIds.has(id);
    const pend = p.pending.indexOf(id) >= 0 && r.kind !== "away", ch = changed(p, id);
    let cls, text, says;
    if (r.kind === "route") { const u = unitOf(r.slot); cls = awayOn || multi || gone ? "x" : "t"; text = u ? esc(u) : I("truck"); says = (u ? "truck " + u : "a truck") + " at " + storeOf(r.slot) + (SW.mins(r.slot.start) != null ? ", " + SW.clock(r.slot.start) : ""); }
    else if (r.kind === "standby") { cls = awayOn || multi ? "x" : "sb"; text = "SB"; says = "standby"; }
    else if (r.kind === "away") { cls = "aw"; text = "Away"; says = "time off approved"; }
    else { cls = "off"; text = "Off"; says = "off"; }
    if (awayOn) says += ", but has approved time off";
    if (multi) says += ", and booked twice";
    if (gone) says += ", but isn’t in the crew";
    if (pend) says += ", time off pending";
    if (ch) says += ", changed in the draft";
    return { r, cls, text, says, dot: pend ? "pd" : ch ? "ch" : "" };
  }
  const gapsOf = p => p.slots.filter(s => !s.driverId || p.away.indexOf(s.driverId) >= 0);
  /* where a broken booking is fixed: the replacement page for the truck to hand over (someone booked twice keeps their first) */
  const fixHref = (p, d, id, s) => { const l = (p.R[id] || []).filter(x => x.kind === "route"), slot = s || (l.length ? l[l.length - 1].slot : null);
    return "#/schedule/replace/" + d + (slot ? "?slot=" + encodeURIComponent(slot.key) : "?for=" + encodeURIComponent(id)) + "&back=day"; };
  function gridHtml(w, g, wk, sel) {
    const nm = shortNames(wk.ids);
    const head = `<div class="wr wh" role="row"><span class="wn" role="columnheader">Driver</span>${wk.work.map(d => `<span class="wx" role="columnheader"><button class="wd${d === sel ? " on" : ""}" type="button" data-s="pick" data-v="${d}" aria-pressed="${d === sel}" aria-label="${esc(dLong(d))}"><span class="l" aria-hidden="true">${LETTER[SW.dow(d)]}</span><span class="n" aria-hidden="true">${SW.parseYmd(d).getDate()}</span></button></span>`).join("")}</div>`;
    const open = wk.gaps ? `<div class="wr wopen" role="row"><span class="wn" role="rowheader">Open</span>${wk.plans.map((p, k) => {
      const o = gapsOf(p), d = wk.work[k];
      if (!o.length) return `<span class="wx" role="cell"></span>`;
      return `<span class="wx" role="cell"><a class="wc" href="#/schedule/day/${d}" aria-label="${esc(dLong(d) + ": " + SW.plural(o.length, "truck") + " without a driver: " + o.map(s => unitOf(s) || storeOf(s)).join(", "))}"><span class="wp x">${esc(o.length === 1 ? unitOf(o[0]) || "1" : String(o.length))}</span></a></span>`;
    }).join("")}</div>` : "";
    const rows = wk.ids.map(id => `<div class="wr" role="row"><span class="wn" role="rowheader" title="${esc(nameOf(id))}">${esc(nm[id])}</span>${wk.plans.map((p, k) => {
      const c = cellParts(p, id), d = wk.work[k];
      return `<span class="wx" role="cell"><button class="wc" type="button" data-s="cell" data-id="${esc(id)}" data-v="${d}" aria-label="${esc(nameOf(id) + ", " + dLong(d) + ": " + c.says)}"><span class="wp ${c.cls}">${c.text}${c.dot ? `<span class="dot ${c.dot}" aria-hidden="true"></span>` : ""}</span></button></span>`;
    }).join("")}</div>`).join("");
    return `<div class="card wk" role="table" aria-label="${esc("Weekly rotation, " + wk.range)}" style="margin-top:11.32px;--n:${wk.work.length}">${head}${open}${rows}</div>`;
  }
  function listHtml(w, g, wk, sel) {
    return wk.work.map((d, k) => {
      const p = wk.plans[k], ids = peopleOf(w, g, [p]);
      const row = id => { const c = cellParts(p, id); return `<button class="dlr" type="button" data-s="cell" data-id="${esc(id)}" data-v="${d}" aria-label="${esc(nameOf(id) + ", " + dLong(d) + ": " + c.says)}"><span class="nm">${esc(nameOf(id))}</span><span class="wp ${c.cls}">${c.text}${c.dot ? `<span class="dot ${c.dot}" aria-hidden="true"></span>` : ""}</span></button>`; };
      const open = gapsOf(p).filter(s => !s.driverId).map(s => `<a class="dlr" href="#/schedule/day/${d}"><span class="nm" style="color:var(--critical)">${esc("No driver · " + storeOf(s))}</span><span class="wp x">${esc(unitOf(s) || "!")}</span></a>`).join("");
      const order = ids.slice().sort((a, b) => { const ra = roleIn(p, a), rb = roleIn(p, b), rank = r => (r.kind === "route" ? 0 : r.kind === "standby" ? 1 : r.kind === "off" ? 2 : 3);
        return rank(ra) - rank(rb) || (ra.kind === "route" && rb.kind === "route" ? p.slots.indexOf(ra.slot) - p.slots.indexOf(rb.slot) : 0); });
      return `<div class="card dl" style="margin-top:${k ? 12 : 11.32}px"><button class="dlh${d === sel ? " on" : ""}" type="button" data-s="pick" data-v="${d}" aria-pressed="${d === sel}"><span class="dn">${esc(dShort(d))}</span><span class="ds">${esc(SW.plural(p.slots.length, "route") + " · " + p.standby.length + " standby")}</span></button>${open}${order.map(row).join("")}</div>`;
    }).join("");
  }
  function legendHtml(wk, offer, above) {
    const pend = wk.plans.some(p => p.pending.some(id => roleIn(p, id).kind !== "away")), ch = wk.plans.some(p => wk.ids.some(id => changed(p, id)));
    return `<div class="lgd${above ? " above" : ""}"><span class="li"><span class="ld t" aria-hidden="true"></span>Truck number</span><span class="li"><span class="ld sb" aria-hidden="true"></span>SB · Standby</span>${pend ? `<span class="li"><span class="ld pd" aria-hidden="true"></span>Time off asked</span>` : ""}${ch ? `<span class="li"><span class="ld ch" aria-hidden="true"></span>Changed since published</span>` : ""}${offer ? `<button class="lt" type="button" data-s="list" aria-pressed="${listMode}">${I(listMode ? "grid" : "list")}<span>${listMode ? "Show as a grid" : "List by day"}</span></button>` : ""}</div>`;
  }
  const totalHtml = wk => `<p class="tot">${esc([SW.plural(wk.routes, "route"), SW.plural(wk.sb, "standby shift"), SW.plural(wk.people, "driver")].join(" · "))}${wk.gaps ? ` · <span class="bad">${esc(wk.gaps + " open")}</span>` : ""}</p>`;
  const emptyHtml = (icon, h, p, act) => `<div class="empty schempty">${I(icon, "big")}<h2>${esc(h)}</h2><p>${esc(p)}</p>${act || ""}</div>`;
  /* a group that can't have a schedule yet says why, and where to fix it */
  function notReady(w, g) {
    const info = SW.groupInfo(w, g);
    if (!info.stores.length) return emptyHtml("store", g.name + " has no stores yet", "Pick the tracker stores that share this crew.", `<a class="btn second h48" href="#/groups/${esc(g.id)}/edit">Edit ${esc(g.name)}</a>`);
    if (!info.crew.length) return emptyHtml("people", g.name + " has no crew yet", "Pick the drivers who share " + g.name + "’s stores. Then each week’s schedule shows here.", `<a class="btn primary h48" href="#/groups/${esc(g.id)}/crew">${I("people")}<span>Choose drivers</span></a>`);
    return "";
  }

  /* ---------- Screen 16: Crew rotation ---------- */
  function pageWeek(w, g) {
    const sel = dayHere(w, g); pick(g, sel);
    if (!isDay(query().get("day"))) setTimeout(() => { if (SW.route()[0] === "schedule" && !SW.route()[1] && !isDay(query().get("day"))) SW.go("schedule?day=" + sel, "replace"); }, 0);
    const wk = weekModel(w, g, sel), stop = notReady(w, g);
    let body = tabs("week", sel);
    if (stop) body += stop;
    else if (!wk.work.length) body += emptyHtml("calendar", g.name + " doesn’t work " + wk.range, "No routes run this week. Pick the days it works in Edit group.", `<a class="btn second h48" href="#/groups/${esc(g.id)}/edit">Edit days</a>`);
    else {
      const narrow = colWidth(wk.work.length) < 40, asList = listMode && (narrow || listMode);
      body += ui().sec("Weekly rotation", `<button class="link ver ${wk.label}" type="button" data-s="version" aria-haspopup="dialog">${esc(LABEL[wk.label])}</button>`, "margin-top:20.68px")
        + (asList ? legendHtml(wk, true, true) + listHtml(w, g, wk, sel) : gridHtml(w, g, wk, sel) + legendHtml(wk, narrow || listMode)) + totalHtml(wk);
    }
    return SW.frame({ active: "schedule", top: { title: "Schedule", sub: g.name + " / " + wk.range, subHtml: SW.groupPick(g) + esc(" / " + wk.range), tile: { act: "s-cal", icon: "calendar", label: "Pick a week" } },
      body, action: stop || !wk.work.length ? "" : `<a class="btn primary" href="#/schedule/review?day=${sel}">${I("check")}<span>Review schedule</span></a>` });
  }
  /* a person's day in a sheet: the full name and what they do (and from there, the day or a swap) */
  function cellSheet(g, id, day) {
    const w = ws(), { p, lock } = editPlan(w, g, day), r = roleIn(p, id), rt = roleText(w, g, day, p, r);
    const look = { route: ["truck", "tint-blue"], standby: ["people", "tint-violet"], away: ["flag", "tint-amber"], off: ["moon", "tint-gray"] }[r.kind];
    const t1 = r.kind === "route" ? truckText(r.slot) + " · " + storeOf(r.slot) : rt.right;
    const t2 = r.kind === "route" ? (SW.mins(r.slot.start) == null ? "No start time set" : "Starts " + SW.clock(r.slot.start)) : rt.t2;
    const notes = [];
    if (p.pending.indexOf(id) >= 0 && r.kind !== "away") notes.push(["warn", firstOf(id) + " asked for this day off. It’s still pending."]);
    if (has(r) && p.away.indexOf(id) >= 0) notes.push(["warn", firstOf(id) + " has approved time off this day. Pick who takes over."]);
    if (changed(p, id)) { const was = roleIn(p.pub, id), wt = roleText(w, g, day, p.pub, was); notes.push(["", "Changed in the draft. Published: " + (was.kind === "route" ? truckText(was.slot).toLowerCase() + " at " + storeOf(was.slot) : wt.right.toLowerCase()) + "."]); }
    if (!inCrew(w, g, id)) notes.push(["warn", firstOf(id) + " isn’t in " + g.name + "’s crew any more."]);
    if (lock) notes.push(["", lock === "past" ? "This day is over." : "This morning has started: changes go through the Morning board."]);
    SW.sheet.open({ title: nameOf(id), desc: dLong(day) + " · " + VERSION[p.version],
      body: `<div class="card">${SW.lrow({ tint: look[1], icon: look[0], t1, t2, cls: "l64" })}</div>${notes.map(([c, t]) => `<p class="shnote ${c}">${esc(t)}</p>`).join("")}`,
      actions: lock || !mayEdit() ? `<a class="btn primary h48" href="#/schedule/day/${day}" data-sheet="close" data-first style="flex:1 1 auto">Open ${esc(wdName(day))}</a>`
        : `<a class="btn second h48" href="#/schedule/day/${day}" data-sheet="close">Open day</a><a class="btn primary h48" href="#/schedule/swap/${day}?a=${encodeURIComponent(id)}" data-sheet="close" data-first>${esc("Swap " + firstOf(id))}</a>` });
  }
  /* the week's version: which days are drafts, which are published, and a way to drop the draft */
  function versionSheet(g, day) {
    const w = ws(), wk = weekModel(w, g, day);
    const look = { draft: ["pencil", "tint-blue", "link"], published: ["okc", "tint-green", "success"], tracker: ["link", "tint-gray", "ink-2"] };
    const rows = wk.work.map((d, k) => {
      const p = wk.plans[k], L = look[p.version];
      const t2 = p.version === "published" ? "Published " + whenText(p.pubAt, g) : p.version === "draft" ? (p.pub ? "Changed since it was published" : "Not published yet") : "Each driver in their own truck. Nothing saved yet.";
      return SW.lrow({ tint: L[1], icon: L[0], t1: dShort(d), t2, state: VERSION[p.version], stateTone: L[2], cls: "l64" });
    }).join("");
    const drafts = wk.work.filter((d, k) => wk.plans[k].version === "draft" && !wk.locks[k]);
    const DESC = { draft: "Drivers don’t see a draft. Publish it to make it their schedule.", published: "This is the schedule drivers and the Morning board go by.",
      tracker: "Nothing is planned for this week yet: each driver is in their own truck, and the rest of the crew are the backups.", partly: "Some days are published. The others follow the tracker until they’re published." };
    const acts = (msg) => (drafts.length && mayEdit() ? `<button class="btn second h48" type="button" data-sheet-act="discard" style="flex:1 1 0">Discard draft</button>` : `<button class="btn second h48" type="button" data-sheet="close">Close</button>`)
      + `<a class="btn primary h48" href="#/schedule/review?day=${day}" data-sheet="close" data-first>Review schedule</a>${msg ? `<p class="sherr" role="alert">${esc(msg)}</p>` : ""}`;
    SW.sheet.open({ title: LABEL[wk.label] || "Schedule", desc: (DESC[wk.label] || "") + (SW.textingLive(w) ? "" : " Texting isn’t live yet: no schedule texts go out."), body: `<div class="card shrows">${rows}</div>`, actions: acts(""),
      onAct: (act, el) => {
        const box = document.querySelector("#sheet .sha"); if (!box) return;
        if (act === "discard") {
          box.innerHTML = `<p class="shnote" style="flex:1 0 100%;margin:0 7px 14px">${esc("Discard the draft for " + drafts.map(d => SW.DAYS[SW.dow(d)]).join(", ") + "? Those days go back to what was published, or to the tracker’s plan. Nothing is texted.")}</p><button class="btn second h48" type="button" data-sheet="close">Keep it</button><button class="btn danger h48" type="button" data-sheet-act="discard2" data-first>Discard draft</button>`;
          const f = box.querySelector("[data-first]"); if (f) f.focus();
          return;
        }
        if (act === "discard2") {
          const prev = drafts.map(d => ({ day: d, draft: draftOf(ws(), g, d) }));
          const key = ["discard", g.id, drafts.join(","), drafts.map(d => docV(ws(), g, d)).join(",")].join("|");
          el.classList.add("busy"); el.setAttribute("aria-busy", "true");
          save({ what: "discard", key, build: () => ({ writes: drafts.map(d => SW.dayDocWrite(ws(), g.id, d, { draft: null })) }),
            done: () => { SW.sheet.close(); SW.toast("Draft discarded", { label: "Undo", run: () => undoDays(g.id, prev.map(x => ({ day: x.day, prev: x.draft, next: null }))) }); SW.say("Draft discarded"); },
            fail: pr => { const b = document.querySelector("#sheet .sha"); if (b) b.innerHTML = acts(pr.stale ? "The week changed on another phone. Close this and look again." : pr.msg); } });
        }
      } });
  }
  /* the calendar behind the top tile: picking a day opens its week (nothing is published) */
  let calMonth = "";
  function calHtml(w, g, sel) {
    const [y, m] = calMonth.split("-").map(Number), first = new Date(y, m - 1, 1), n = new Date(y, m, 0).getDate(), lead = (first.getDay() + 6) % 7;
    const min = since(), a = monOf(sel), b = SW.addDays(a, 6), t = todayOf(g), cells = [];
    for (let i = 0; i < lead; i++) cells.push(`<span class="cd blank" aria-hidden="true"></span>`);
    for (let k = 1; k <= n; k++) {
      const d = calMonth + "-" + String(k).padStart(2, "0"), old = d < min, off = !works(w, g, d), inWk = d >= a && d <= b;
      cells.push(`<button type="button" class="cd${d === sel ? " on" : inWk ? " wkon" : ""}${off ? " off" : ""}${old ? " past" : ""}${d === t ? " now" : ""}" data-sheet-act="d:${d}"${old ? ' disabled aria-disabled="true"' : ""} aria-pressed="${inWk}" aria-label="${esc(dLong(d) + (d === t ? ", today" : "") + (off ? ", " + g.name + " is off" : "") + (old ? ", not loaded" : ""))}">${k}</button>`);
    }
    const label = first.toLocaleDateString("en-US", { month: "long", year: "numeric" }), lastDay = calMonth + "-" + String(n).padStart(2, "0");
    return `<div class="card cal"><div class="calh"><h2 id="scalT">${esc(label)}</h2><button class="cnav" type="button" data-sheet-act="prev" aria-label="Previous month"${lastDay.slice(0, 7) <= min.slice(0, 7) ? " disabled" : ""}>${I("back")}</button><button class="cnav" type="button" data-sheet-act="next" aria-label="Next month">${I("right")}</button></div>
  <div class="cgrid" role="group" aria-labelledby="scalT">${SW.DAYS.map(x => `<span class="cw" aria-hidden="true">${x[0]}</span>`).join("")}${cells.join("")}</div></div>`;
  }
  function calSheet(g, sel) {
    calMonth = sel.slice(0, 7);
    SW.sheet.open({ title: "Pick a week", desc: "The schedule opens on the week of the day you tap. Nothing is published.", body: calHtml(ws(), g, sel),
      actions: `<button class="btn second h48" type="button" data-sheet-act="this" style="flex:1 1 auto">This week</button>`,
      onAct: act => {
        if (act === "prev" || act === "next") {
          const [y, m] = calMonth.split("-").map(Number), d = new Date(y, m - 1 + (act === "next" ? 1 : -1), 1);
          calMonth = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
          const box = document.querySelector("#sheet .shb"); if (box) box.innerHTML = calHtml(ws(), g, sel);
          const f = document.querySelector("#sheet [data-sheet-act='" + act + "']:not([disabled])") || document.querySelector("#sheet .cnav:not([disabled])"); if (f) f.focus();
          return;
        }
        const d = act === "this" ? nextWork(ws(), g, todayOf(g)) : act.indexOf("d:") === 0 ? act.slice(2) : "";
        if (!isDay(d)) return;
        SW.sheet.close(); pick(g, d); SW.go("schedule?day=" + d); SW.say("Showing the week of " + dLong(monOf(d)));
      } });
  }

  /* ---------- Screen 17: Daily assignments ---------- */
  /* what happened to a truck that day, next to who was planned (so a planned driver is never taken for the one who drove) */
  function happened(g, x, past) {
    if (!x) return null;
    const at = ms => clockAt(ms, g);
    if (x.driverId !== x.planned) {
      if (!x.driverId) return x.offer ? { tone: "amber", t: "Offer sent to " + firstOf(x.offer.to) + " · waiting for a reply" }
        : { tone: "red", t: "No driver" + (x.reason === "out" && x.was ? " · " + firstOf(x.was) + " replied OUT at " + at(x.outAt) : x.reason === "away" ? " · time off" : "") };
      return { tone: "violet", t: nameOf(x.driverId) + (x.inAt ? " drove instead · checked in " + at(x.inAt) : past ? " had the truck instead" : " has the truck now") + (x.backup ? " · backup" : "") };
    }
    if (!x.driverId) return x.offer ? { tone: "amber", t: "Offer sent to " + firstOf(x.offer.to) + " · waiting for a reply" } : null;
    if (x.state === "in") return { tone: "green", t: "Checked in " + at(x.inAt) };
    if (past) return null;
    const L = { ready: ["blue", "Ready"], confirmed: ["slate", "Confirmed"], noreply: ["amber", "No reply"], delivery: ["amber", "Delivery issue"] }[x.state];
    return L ? { tone: L[0], t: L[1] } : null;
  }
  function routeRow(w, g, day, p, s, lock, st) {
    /* (a practice morning runs on the published plan: a draft that differs from it gets no practice line) */
    const x = st ? st.slots.find(y => y.key === s.key) : null, id = s.driverId, h = st && (lock || !x || x.planned === id) ? happened(g, x, lock === "past") : null;
    const href = lock === "running" ? "#/morning/truck/" + encodeURIComponent(s.key) : lock || !mayEdit() ? "" : !id ? "#/schedule/replace/" + day + "?slot=" + encodeURIComponent(s.key) + "&back=day"
      : (p.R[id] || []).length > 1 || !inCrew(w, g, id) || p.away.indexOf(id) >= 0 ? fixHref(p, day, id, s) : "#/schedule/swap/" + day + "?a=" + encodeURIComponent(id);
    const awayOn = id && p.away.indexOf(id) >= 0;
    const inner = (id ? avOf(id) : `<span class="av a36 open" aria-hidden="true">${I("truck")}</span>`)
      + `<span class="tx"><span class="t1${id ? "" : " bad"}">${esc(id ? nameOf(id) : "No driver yet")}</span><span class="t2">${esc(storeOf(s) + " · " + truckText(s))}</span>`
      + (awayOn ? `<span class="t3 st3 red">Has approved time off</span>` : "") + (h ? `<span class="t3 st3 ${h.tone}">${esc(h.t)}</span>` : "") + `</span><span class="tm">${esc(startText(s))}</span>` + (href ? I("right", "go") : "");
    return href ? `<a class="arow" href="${href}">${inner}</a>` : `<div class="arow">${inner}</div>`;
  }
  function pageDay(w, g, day) {
    pick(g, day);
    const back = "schedule?day=" + day, stop = notReady(w, g);
    const top = t => ({ title: dLong(day), sub: g.name + " / " + t, subHtml: SW.groupPick(g) + esc(" / " + t), back, tile: t === "Off" || stop ? { href: "#/schedule?day=" + day, icon: "calendar", label: "See the week" } : null });
    if (stop) return SW.frame({ active: "schedule", top: top("Day"), body: tabs("day", day) + stop });
    if (!works(w, g, day)) {
      const o = SW.overrideOn(g, day);
      return SW.frame({ active: "schedule", top: top("Off"), body: tabs("day", day) + emptyHtml("moon", g.name + " is off " + (o ? dShort(day) : "on " + wdName(day) + "s"),
        o ? "A date override makes it a day off. No routes run and no texts go out." : "No routes run that day and no texts go out. Pick the days it works in Edit group.", `<a class="btn second h48" href="#/groups/${esc(g.id)}/edit">Edit days</a>`) });
    }
    const { p, lock } = editPlan(w, g, day), sim = SW.practiceFor(g.id, day), t = todayOf(g);
    const st = sim || (day <= t && realEvents(w, g.id, day).length) ? SW.dayState(w, g, day) : null;
    const notes = [];
    if (sim) notes.push(`<div class="notice violet">${I("play")}<div class="nt"><div class="n1"><span class="pill violet" style="height:22px;font-size:11.5px"><span class="dot" aria-hidden="true"></span>Simulation</span></div><div class="n2">A practice morning is running on this day. What it shows below is practice only: nothing was texted or saved.</div></div></div>`);
    if (lock) notes.push(lockNote(lock, day));
    p.pending.forEach(id => { const r = roleIn(p, id); if (!has(r) || lock) return;
      notes.push(`<a class="notice amber go-r" href="#/schedule/availability?day=${day}">${I("warn")}<div class="nt"><div class="n1">${esc(firstOf(id) + " asked for " + wdName(day) + " off")}</div><div class="n2">${esc("Pending. If it’s approved, " + (r.kind === "route" ? truckText(r.slot).toLowerCase() + " at " + storeOf(r.slot) + " needs a driver." : "a standby spot opens."))}</div></div>${I("right", "go")}</a>`); });
    Object.keys(p.R).forEach(id => { if (p.R[id].length > 1 && !lock) notes.push(`<a class="notice red go-r" href="${fixHref(p, day, id)}" role="alert">${I("alert")}<div class="nt"><div class="n1">${esc(nameOf(id) + " is booked twice")}</div><div class="n2">${esc(p.R[id].map(x => x.kind === "route" ? truckText(x.slot) + " at " + storeOf(x.slot) : "Standby").join(" and ") + ". Pick who takes the second one.")}</div></div>${I("right", "go")}</a>`); });
    p.slots.forEach(s => { if (s.driverId && !inCrew(w, g, s.driverId) && !lock) notes.push(`<a class="notice red go-r" href="${fixHref(p, day, s.driverId, s)}">${I("alert")}<div class="nt"><div class="n1">${esc(nameOf(s.driverId) + " isn’t in " + g.name + "’s crew")}</div><div class="n2">${esc("They’re still on " + truckText(s).toLowerCase() + " in this plan. Pick who takes it.")}</div></div>${I("right", "go")}</a>`); });
    const rows = p.slots.map(s => routeRow(w, g, day, p, s, lock, st)).join("");
    const sbState = id => { const b = st ? st.standby.find(x => x.driverId === id) : null; if (!b) return ""; const L = { assigned: ["violet", "Took " + (st.slots.find(s => s.key === b.slotKey) ? truckText(st.slots.find(s => s.key === b.slotKey)).toLowerCase() : "a truck")], released: ["slate", "Released"], out: ["red", "Out"], offered: ["amber", "Offer sent"] }[b.state]; return L ? `<span class="st3 ${L[0]}" style="display:block;font-size:12px">${esc(L[1])}</span>` : ""; };
    const sbHtml = p.standby.length ? p.standby.map(id => { const inner = avOf(id) + `<span class="nm">${esc(nameOf(id))}${sbState(id)}</span>`;
      return lock || !mayEdit() ? `<span class="sbm">${inner}</span>` : `<a class="sbm" href="#/schedule/swap/${day}?a=${encodeURIComponent(id)}" aria-label="${esc(nameOf(id) + ", on standby. Swap " + firstOf(id))}">${inner}</a>`; }).join("")
      : `<p class="none">${esc("No one is on standby " + wdName(day) + ".")}</p>`;
    const others = peopleOf(w, g, [p]).filter(id => !has(roleIn(p, id))), off = others.filter(id => p.away.indexOf(id) < 0), away = others.filter(id => p.away.indexOf(id) >= 0);
    const offLine = [off.length ? "Off: " + names(off) : "", away.length ? "Time off: " + names(away) : ""].filter(Boolean).join(" · ");
    const body = tabs("day", day) + (notes.length ? `<div class="stack" style="margin-top:19px">${notes.join("")}</div>` : "")
      + ui().sec(p.slots.length ? SW.plural(p.slots.length, "scheduled route") : "No routes", lock || !mayEdit() ? "" : `<a class="link" href="#/schedule/swap/${day}">Swap drivers</a>`, "margin-top:" + (notes.length ? 22.68 : 19.68) + "px")
      + `<div class="card" style="margin-top:11.32px">${rows || `<p class="emptyrow">${esc(p.closed.length ? "Every store is closed " + wdName(day) + "." : "No trucks are set for this day.")}</p>`}</div>`
      + ui().sec("Shared standby", `<a class="link" href="#/groups/${esc(g.id)}/backups">View rules</a>`, "margin-top:22.68px")
      + `<div class="card sbp" style="margin-top:12.32px">${sbHtml}</div>` + (offLine ? `<p class="helper offl">${esc(offLine)}</p>` : "");
    return SW.frame({ active: "schedule", top: Object.assign(top(VERSION[p.version]), { tile: lock || !mayEdit() ? { href: "#/schedule?day=" + day, icon: "calendar", label: "See the week" } : { href: "#/schedule/swap/" + day, icon: "swap", label: "Swap drivers on " + wdName(day) } }),
      body, action: `<a class="btn primary" href="#/schedule/review?day=${day}">${I("calendar")}<span>Review schedule</span></a>` });
  }

  /* ---------- Screen 18: Swap drivers ---------- */
  /* both people must be in the crew, free that day (approved time off isn't) and booked once; the exact conflict is named */
  function swapCheck(w, g, day, p, a, b, lock) {
    if (lock) return { block: lock === "past" ? dLong(day) + " is over. Past days can’t be changed." : wdName(day) + "’s morning has started. Make today’s changes on the Morning board.", warn: [] };
    if (a === b) return { block: "Pick two different people.", warn: [] };
    const ra = roleIn(p, a), rb = roleIn(p, b);
    if (!has(ra) && !has(rb)) return { block: "Neither " + firstOf(a) + " nor " + firstOf(b) + " works " + wdName(day) + ". Pick someone with a truck or on standby.", warn: [] };
    if (ra.kind === "standby" && rb.kind === "standby") return { block: firstOf(a) + " and " + firstOf(b) + " are both on standby " + wdName(day) + ". Swapping them changes nothing.", warn: [] };
    for (const id of [a, b]) { const l = p.R[id] || []; if (l.length > 1) return { block: nameOf(id) + " is booked twice on " + wdName(day) + ": " + l.map(x => (x.kind === "route" ? truckText(x.slot).toLowerCase() : "standby")).join(" and ") + ". Fill one of those trucks first.", warn: [] }; }
    const takers = [has(rb) ? a : "", has(ra) ? b : ""].filter(Boolean);
    for (const id of takers) {
      if (!inCrew(w, g, id)) return { block: nameOf(id) + " isn’t in " + g.name + "’s crew, so they can’t take " + (id === a ? (rb.kind === "route" ? truckText(rb.slot).toLowerCase() : "the standby spot") : (ra.kind === "route" ? truckText(ra.slot).toLowerCase() : "the standby spot")) + ".", warn: [] };
      if (p.away.indexOf(id) >= 0) return { block: nameOf(id) + " has approved time off on " + dShort(day) + ".", warn: [] };
    }
    const warn = takers.filter(id => p.pending.indexOf(id) >= 0).map(id => nameOf(id) + " asked for " + wdName(day) + " off. It’s still pending.");
    if (realEvents(w, g.id, day).length) warn.push(wdName(day) + "’s texts have started. Tell both drivers about the change.");
    return { block: "", warn };
  }
  function personRow(w, g, day, p, id, r, act, label) {
    const rt = roleText(w, g, day, p, r), inner = avOf(id) + `<span class="tx"><span class="t1">${esc(nameOf(id))}</span><span class="t2">${esc(rt.t2)}</span></span><span class="rt ${rt.tone}">${esc(rt.right)}</span>`;
    return act ? `<button class="arow" type="button" data-s="${act}" aria-label="${esc(nameOf(id) + ", " + rt.right + ", " + rt.t2 + ". " + label)}">${inner}</button>` : `<div class="arow">${inner}</div>`;
  }
  const phRow = (act, t1, t2) => `<button class="arow ph" type="button" data-s="${act}"><span class="av a36 ph" aria-hidden="true">${I("plus")}</span><span class="tx"><span class="t1">${esc(t1)}</span><span class="t2">${esc(t2)}</span></span></button>`;
  const saveNote = () => problem && problem.where === location.hash ? (problem.stale
    ? ui().notice("amber", "alert", "Changed on another phone", "This day was changed while you were saving. Nothing was saved. Look again, then try once more.", `<button class="textbtn left" type="button" data-s="again">Look again</button>`)
    : ui().notice("red", "alert", "Not saved", problem.msg)) : "";
  function pageSwap(w, g, day) {
    const q = query(), a = q.get("a") || "", b = q.get("b") || "", back = "schedule/day/" + day;
    const top = { title: "Swap drivers", sub: "Draft / " + dShort(day), back, tile: { href: "#/schedule?day=" + day, icon: "calendar", label: "See the week" } };
    if (!works(w, g, day)) return SW.frame({ active: "schedule", top, body: emptyHtml("moon", g.name + " is off " + dShort(day), "There’s nothing to swap that day.", `<a class="btn second h48" href="#/schedule?day=${day}">See the week</a>`) });
    const { p, lock } = editPlan(w, g, day);
    const ra = a ? roleIn(p, a) : null, rb = b ? roleIn(p, b) : null;
    const chk = a && b ? swapCheck(w, g, day, p, a, b, lock) : null;
    const now = `<div class="card pair now" style="margin-top:13.32px">${a ? personRow(w, g, day, p, a, ra, "pa", "Change the first person") : phRow("pa", "Choose a person", "A driver or a standby")}<div class="pdiv"><span class="sw" aria-hidden="true">${I("swap")}</span></div>${b ? personRow(w, g, day, p, b, rb, "pb", "Change who to swap with") : phRow("pb", "Choose who to swap with", "A driver, a standby or someone off")}</div>`;
    const after = a && b && !chk.block ? ui().sec("After swap", "", "margin-top:25.52px") + `<div class="card pair after" style="margin-top:10.82px">${personRow(w, g, day, p, b, ra, "", "")}${personRow(w, g, day, p, a, rb, "", "")}</div>` : "";
    const verdict = saveNote() || (!mayEdit() ? SW.viewOnly("schedule") : lock ? lockNote(lock, day) : !chk ? `<p class="helper" style="margin-top:4px">${esc(a ? "Now choose who " + firstOf(a) + " swaps with." : "Choose the two people to swap. Nothing is texted: the swap goes into the draft.")}</p>`
      : chk.block ? ui().notice("red", "alert", "Can’t swap these two", chk.block)
      : chk.warn.length ? `<div class="notice amber tall">${I("warn")}<div class="nt"><div class="n1">Both drivers can swap</div><div class="n2">${esc(chk.warn.join(" "))}</div></div></div>`
      : `<div class="notice green tall">${I("okc")}<div class="nt"><div class="n1">Both drivers are eligible</div><div class="n2">No schedule conflicts. No change to the number of covered stores.</div></div></div>`);
    const can = chk && !chk.block && !lock && mayEdit(), saving = busy === "swap";
    const body = ui().sec("Current assignments", "", "margin-top:22.68px") + now + after + `<div style="margin-top:22px">${verdict}</div>`;
    return SW.frame({ active: "schedule", top, body,
      action: !mayEdit() ? `<button class="btn second" type="button" data-back="${esc(back)}">Back</button>` : `<div class="btn-row"><button class="btn second h48" type="button" data-back="${esc(back)}">Cancel</button><button class="btn primary h48${saving ? " busy" : ""}" type="button" data-s="apply"${can ? "" : " disabled"}${saving ? ' aria-busy="true"' : ""}>Apply to draft</button></div>` });
  }
  function pickSheet(g, day, which) {
    const w = ws(), q = query(), { p } = editPlan(w, g, day), other = which === "pa" ? q.get("b") || "" : q.get("a") || "", cur = which === "pa" ? q.get("a") || "" : q.get("b") || "";
    const ids = peopleOf(w, g, [p]).filter(id => id !== other);
    const rank = id => { const r = roleIn(p, id); return r.kind === "route" ? p.slots.indexOf(r.slot) : r.kind === "standby" ? 1000 : r.kind === "off" ? 2000 : 3000; };
    const rows = ids.sort((x, y) => rank(x) - rank(y)).map((id, i) => {
      const r = roleIn(p, id), rt = roleText(w, g, day, p, r);
      const line = r.kind === "route" ? storeOf(r.slot) + " · " + truckText(r.slot) + " · " + startText(r.slot) : r.kind === "standby" ? "Standby · " + rt.t2 : rt.t2;
      return `<button class="rrow" type="button" role="radio" aria-checked="${id === cur}" data-sheet-act="${esc(id)}"${(cur ? id === cur : i === 0) ? " data-first" : ""}><span>${esc(nameOf(id))}<span class="rsub">${esc(line + (p.pending.indexOf(id) >= 0 ? " · time off pending" : ""))}</span></span>${id === cur ? I("check") : ""}</button>`;
    }).join("");
    SW.sheet.open({ title: which === "pa" ? "Choose a person" : "Swap with", desc: dLong(day) + " · " + g.name, body: `<div class="card radios" role="radiogroup" aria-label="People">${rows}</div>`,
      onAct: id => { SW.sheet.close(); const n = new URLSearchParams(q); n.set(which === "pa" ? "a" : "b", id); problem = null; SW.go("schedule/swap/" + day + "?" + n.toString(), "replace"); SW.say(nameOf(id) + " chosen"); } });
  }
  function applySwap(g, day) {
    const w = ws(), q = query(), a = q.get("a") || "", b = q.get("b") || "";
    const { p, lock } = editPlan(w, g, day), c = a && b ? swapCheck(w, g, day, p, a, b, lock) : null;
    if (!c || c.block) return;
    const key = ["swap", g.id, day, a, b, docV(w, g, day)].join("|");
    save({ what: "swap", key, hold: true, build: () => { const next = withOff(w, g, swapRaw(rawOf(w, g, day), a, b)), wr = draftWrite(w, g, day, next); return { writes: [wr], undo: [{ day, prev: draftOf(w, g, day), next: wr.data.draft }] }; },
      done: (res, job, here) => {
        const msg = "Swapped " + firstOf(a) + " and " + firstOf(b) + " in the draft";
        SW.toast(msg, { label: "Undo", run: () => undoDays(g.id, job.undo) }); SW.say(msg + ". Nothing was texted.");
        if (here) SW.back("schedule/day/" + day);
      } });
  }
  /* undo puts the day's draft back as it was, if nobody changed it since */
  function undoDays(gid, list) {
    const w = ws(), g = SW.groupById(w, gid); if (!g || !list || !list.length) return;
    if (list.some(u => canon(draftOf(w, g, u.day)) !== canon(u.next))) { SW.toast("It changed on another phone since. Look at it again before changing it back."); return; }
    SW.data.commit(list.map(u => SW.dayDocWrite(w, gid, u.day, { draft: u.prev })), SW.newId("m"))
      .then(() => { SW.toast("Undone"); SW.say("Undone"); }, err => SW.fail("undo", err, err && err.code === "stale" ? "It changed on another phone since. Nothing was undone." : "Couldn’t undo. Check the connection and try again."));
  }

  /* ---------- Screen 19: Crew availability ---------- */
  /* each working day if the pending requests were approved: routes filled first, then the backups the group plans for */
  function coverage(w, g, wk) {
    const per = Math.max(0, (g.backups || {}).perDay | 0), crew = crewIds(w, g);
    return wk.work.map((d, k) => {
      const routes = wk.plans[k].slots.length, away = SW.awayOn(w, d).filter(id => crew.indexOf(id) >= 0), pend = SW.awayPendingOn(w, d).filter(id => crew.indexOf(id) >= 0 && away.indexOf(id) < 0);
      const availNow = crew.length - away.length, avail = availNow - pend.length;
      const r = Math.min(routes, avail), b = Math.min(per, Math.max(0, avail - routes));
      return { d, routes, per, need: routes + per, r, b, gap: routes + per - r - b, avail, away, pend, crew: crew.length };
    });
  }
  function shortText(g, c) {
    const n1 = wdName(c.d) + " needs " + (c.gap === 1 ? "one more person" : word(c.gap) + " more people");
    const what = c.avail >= c.routes ? word(c.routes) + " " + (c.routes === 1 ? "driver" : "drivers") + " and " + (c.avail - c.routes ? "only " + word(c.avail - c.routes) + " " + (c.avail - c.routes === 1 ? "backup" : "backups") : "no backup")
      : word(Math.max(0, c.avail)) + " " + (c.avail === 1 ? "driver" : "drivers") + " for " + word(c.routes) + " " + (c.routes === 1 ? "route" : "routes");
    const n2 = c.pend.length ? (c.pend.length === 1 ? "A time-off request" : "Time-off requests") + " would leave " + what + "."
      : c.away.length ? "Time off leaves " + what + "." : g.name + " has " + word(c.crew) + " " + (c.crew === 1 ? "driver" : "drivers") + " for " + word(c.routes) + " routes and " + word(c.per) + " " + (c.per === 1 ? "backup" : "backups") + " a day.";
    return [n1, n2];
  }
  function requestsOf(w, g, mon) {
    const a = mon, b = SW.addDays(mon, 6), out = [];
    crewIds(w, g).forEach(id => (((w.people || {})[id] || {}).away || []).forEach(x => { if (x && x.id && x.from && x.from <= b && (x.to || x.from) >= a) out.push(Object.assign({ driverId: id }, x)); }));
    const rank = { pending: 0, approved: 1, declined: 2 };
    return out.sort((x, y) => (rank[x.state] == null ? 3 : rank[x.state]) - (rank[y.state] == null ? 3 : rank[y.state]) || (x.from < y.from ? -1 : x.from > y.from ? 1 : 0));
  }
  const spanText = x => (x.from === (x.to || x.from) ? dShort(x.from) + " · Full day" : SW.rangeText(x.from, x.to) + " · " + SW.plural(spanDays(x.from, x.to).length, "day"));
  const STATE = { pending: ["amber", "Review"], approved: ["green", "Approved"], declined: ["", "Declined"] };
  function covHtml(w, g, cols) {
    const maxN = Math.max(1, ...cols.map(c => c.need)), prop = maxN > 12, H = prop ? 120 : maxN * 13 - 3;
    const says = cols.map(c => SW.DAYS_LONG[SW.dow(c.d)] + ": " + SW.plural(c.r, "route") + " of " + c.routes + ", " + c.b + " of " + SW.plural(c.per, "backup") + (c.gap ? ", " + c.gap + " short" : "")).join(". ");
    return `<div class="card cov" style="margin-top:12.32px" role="img" aria-label="${esc("Coverage if approved. " + says + ".")}"><div class="cols" style="--n:${cols.length}">${cols.map(c => {
      const seg = (n, cls) => prop ? (n ? `<span class="${cls}" style="height:${(n / maxN * H).toFixed(2)}px"></span>` : "") : `<span class="${cls}"></span>`.repeat(n);
      return `<div class="col"><span class="cstk${prop ? " prop" : ""}" style="--h:${H}px" aria-hidden="true">${seg(c.r, "r")}${seg(c.b, "b")}${seg(c.gap, "")}</span><span class="dlab${c.gap ? " short" : ""}" aria-hidden="true">${SW.DAYS[SW.dow(c.d)]}</span></div>`;
    }).join("")}</div></div>`;
  }
  /* the person and day "Review replacement options" opens: the first short day's pending request, else the first pending request */
  function replTarget(w, g, wk, cols, reqs) {
    const t = todayOf(g);
    for (const c of cols) { if (!c.gap || c.d < t) continue; const k = wk.work.indexOf(c.d), p = wk.plans[k]; if (wk.locks[k]) continue; const id = c.pend.find(x => has(roleIn(p, x))); if (id) return { day: c.d, id }; }
    for (const x of reqs) { if (x.state !== "pending") continue; for (const d of spanDays(x.from, x.to)) { const k = wk.work.indexOf(d); if (k < 0 || wk.locks[k] || d < t) continue; if (has(roleIn(wk.plans[k], x.driverId))) return { day: d, id: x.driverId }; } }
    return null;
  }
  function pageAvail(w, g) {
    const day = dayHere(w, g); pick(g, day);
    if (!isDay(query().get("day"))) setTimeout(() => { if (SW.route()[1] === "availability" && !isDay(query().get("day"))) SW.go("schedule/availability?day=" + day, "replace"); }, 0);
    const wk = weekModel(w, g, day), stop = notReady(w, g), t = todayOf(g);
    const top = { title: "Availability", sub: g.name + " / " + wk.range, subHtml: SW.groupPick(g) + esc(" / " + wk.range), back: "schedule?day=" + day, tile: stop || !mayEdit() ? null : { act: "s-add", icon: "plus", label: "Add time off" } };
    if (stop) return SW.frame({ active: "schedule", top, body: tabs("availability", day) + stop });
    const cols = coverage(w, g, wk), shorts = cols.filter(c => c.gap && c.d >= t), reqs = requestsOf(w, g, wk.mon), pending = reqs.filter(x => x.state === "pending");
    const warn = shorts.map(c => { const [n1, n2] = shortText(g, c); return `<a class="notice amber go-r tall pn" href="#/schedule/day/${c.d}">${I("warn")}<div class="nt"><div class="n1">${esc(n1)}</div><div class="n2">${esc(n2)}</div></div>${I("right", "go")}</a>`; }).join("");
    const rows = reqs.map(x => { const s = STATE[x.state] || ["", x.state || "Unknown"];
      return `<button class="arow r74" type="button" data-s="req" data-id="${esc(x.driverId)}" data-v="${esc(x.id)}" aria-label="${esc(nameOf(x.driverId) + ", " + spanText(x) + ", " + (x.state === "pending" ? "time off pending. Review" : s[1]))}">${avOf(x.driverId)}<span class="tx"><span class="t1">${esc(nameOf(x.driverId))}</span><span class="t2">${esc(spanText(x))}</span></span><span class="rt ${s[0]}">${esc(s[1])}</span>${I("right", "go")}</button>`; }).join("");
    const target = replTarget(w, g, wk, cols, reqs);
    const body = tabs("availability", day) + (warn ? `<div class="stack" style="margin-top:19px">${warn}</div>` : "")
      + ui().sec("Time-off requests", pending.length ? `<span class="count" aria-live="polite">${esc(pending.length + " pending")}</span>` : "", "margin-top:" + (warn ? 23.68 : 19.68) + "px;font-variant-numeric:normal")
      + `<div class="card" style="margin-top:12.32px">${rows || `<p class="emptyrow">${esc("No time off asked for " + wk.range + ".")}</p>`}</div>`
      + (wk.work.length ? ui().sec(pending.length ? "Coverage if approved" : "Coverage this week", "", "margin-top:24.68px") + covHtml(w, g, cols) + `<p class="lg2"><span>Blue · Route</span><span>Purple · Standby</span></p>` : "");
    return SW.frame({ active: "schedule", top, body, action: !mayEdit() ? "" : target ? `<a class="btn primary" href="#/schedule/replace/${target.day}?for=${encodeURIComponent(target.id)}">${I("people")}<span>Review replacement options</span></a>`
      : `<button class="btn primary" type="button" data-g="s-add">${I("plus")}<span>Add time off</span></button>` });
  }
  /* one request: what it changes, and the decision (approving takes the person off the saved plans for those days, in the same save) */
  function reqSheet(g, driverId, rid, msg) {
    const w = ws(), doc = (w.people || {})[driverId] || null, x = doc && Array.isArray(doc.away) ? doc.away.find(a => a && a.id === rid) : null;
    if (!x) { SW.toast("That request isn’t here any more. It may have been removed on another phone."); return; }
    const days = spanDays(x.from, x.to).filter(d => works(w, g, d));
    const rows = days.map(d => {
      const { p, lock } = editPlan(w, g, d), r = roleIn(p, driverId), past = lock === "past";
      const t2 = r.kind === "route" ? truckText(r.slot) + " at " + storeOf(r.slot) + (x.state === "approved" ? ": pick who takes it" : ": opens if approved") : r.kind === "standby" ? "On standby" + (x.state === "approved" ? ": pick who takes the spot" : ": the spot opens if approved") : r.kind === "away" ? "Off: time off approved" : "Not scheduled";
      const href = has(r) && !lock ? "#/schedule/replace/" + d + "?for=" + encodeURIComponent(driverId) : "";
      return SW.lrow(Object.assign({ tint: has(r) ? "tint-amber" : "tint-gray", icon: has(r) ? (r.kind === "route" ? "truck" : "people") : "moon", t1: dShort(d), t2: past ? "Over" : t2, cls: "l64" }, href ? { href } : {})).replace('<a href=', '<a data-sheet="close" href=');
    }).join("");
    const cols = coverage(w, g, { work: days, plans: days.map(d => editPlan(w, g, d).p) }).filter(c => c.gap);
    const capLine = x.state !== "declined" && cols.length ? shortText(g, cols[0])[1] : "";
    const decided = x.state === "pending" ? "Asked " + (x.at ? whenText(x.at, g) : "") : (x.state === "approved" ? "Approved " : "Declined ") + (x.at ? whenText(x.at, g) : "");
    const acts = m => (!mayEdit() ? `<button class="btn second h48" type="button" data-sheet="close" data-first style="flex:1 1 auto">Close</button><p class="sherr" style="color:var(--ink-2)">${esc(SW.blockedWhy("schedule"))}</p>` : x.state === "pending" ? `<button class="btn second h48" type="button" data-sheet-act="declined">Decline</button><button class="btn primary h48" type="button" data-sheet-act="approved" data-first>Approve</button>`
      : x.state === "approved" ? `<button class="btn second h48" type="button" data-sheet="close">Close</button><button class="btn danger h48" type="button" data-sheet-act="declined">Decline instead</button>`
      : `<button class="btn second h48" type="button" data-sheet="close">Close</button><button class="btn primary h48" type="button" data-sheet-act="approved">Approve instead</button>`) + (m ? `<p class="sherr" role="alert">${esc(m)}</p>` : "");
    SW.sheet.open({ title: nameOf(driverId), desc: spanText(x) + " · " + (x.state === "pending" ? "Pending" : x.state === "approved" ? "Approved" : "Declined") + (x.why ? " · " + x.why : ""),
      body: `${rows ? `<div class="card shrows">${rows}</div>` : `<p class="shnote">${esc(g.name + " doesn’t work those days.")}</p>`}${capLine ? `<p class="shnote warn pn">${esc(capLine)}</p>` : ""}<p class="shnote">${esc(decided.trim() + ". " + firstOf(driverId) + " isn’t texted about this: texting isn’t live yet.")}</p>`,
      actions: acts(msg || ""),
      onAct: (state, el) => { if (state !== "approved" && state !== "declined") return; el.classList.add("busy"); el.setAttribute("aria-busy", "true"); decide(g, driverId, rid, state, m => { const b = document.querySelector("#sheet .sha"); if (b) b.innerHTML = acts(m); }); } });
  }
  /* approving: the person record and, for each saved day they work in [from, to], the draft without them (a day still from the
     tracker leaves them out by itself). All in one save */
  function decide(g, driverId, rid, state, onFail) {
    const w = ws(), doc = (w.people || {})[driverId] || null, list = doc && Array.isArray(doc.away) ? doc.away : [], x = list.find(a => a && a.id === rid);
    if (!x) { onFail("That request isn’t here any more."); return; }
    const key = ["away", driverId, rid, state, (doc && doc.v) | 0].join("|");
    save({ what: "away", key, build: () => {
      const next = list.map(a => (a && a.id === rid ? Object.assign({}, a, { state, by: uid(), at: SW.now() }) : a)), writes = [SW.personWrite(w, driverId, { away: next })];
      if (state === "approved") SW.groupsOf(w).forEach(gx => spanDays(x.from, x.to).forEach(d => {
        if (!works(w, gx, d)) return;
        const base = planOf(w, gx, d, { live: true }); if (lockOf(w, gx, d, base.slots)) return;
        const dd = SW.dayDoc(w, gx.id, d); if (!dd || (!Array.isArray(dd.slots) && !(dd.draft && Array.isArray(dd.draft.slots)))) return;
        const r = rawOf(w, gx, d); if (!r.slots.some(s => s.driverId === driverId) && r.standby.indexOf(driverId) < 0) return;
        writes.push(draftWrite(w, gx, d, withOff(w, gx, dropRaw(r, driverId))));
      }));
      return { writes };
    }, done: () => {
      SW.sheet.close();
      const msg = state === "approved" ? "Approved: " + nameOf(driverId) + " is off " + spanText(x).replace(" · Full day", "") + ". Pick who covers in the draft." : "Declined: " + firstOf(driverId) + " stays on the schedule.";
      SW.toast(msg); SW.say(msg);
    }, fail: pr => onFail(pr.stale ? "This changed on another phone. Close this and look again." : pr.msg) });
  }
  /* adding a request: a person, the days and why; it waits as pending until someone decides */
  let addForm = null;
  function addSheet(g) {
    const w = ws(), crew = SW.groupInfo(w, g).crew, t = todayOf(g);
    if (!addForm || addForm.gid !== g.id) addForm = { gid: g.id, id: "", from: "", to: "", why: "", rid: SW.newId("a") };
    const f = addForm;
    const draw = err => `<div class="sform">
  <label class="fld"><span class="fl">Who</span>${ui().select("aw_p", 'data-sa="p" data-first', "Who is taking time off", f.id ? nameOf(f.id) : "Choose a person", `<option value=""${f.id ? "" : " selected"}>Choose a person</option>` + ui().opts(crew.map(c => [c.id, T(c.name)]), f.id), { err: err.p })}</label>
  <div class="fgrid"><label class="fld"><span class="fl">First day</span><span class="ctl sel${err.f ? " bad" : ""}"><span class="sv${f.from ? "" : " ph"}" aria-hidden="true">${esc(f.from ? dShort(f.from) : "Pick a day")}</span><input class="pick" type="date" id="aw_f" data-sa="f" value="${esc(f.from)}" min="${t}" aria-label="First day off">${I("calendar")}</span></label>
  <label class="fld"><span class="fl">Last day</span><span class="ctl sel${err.t ? " bad" : ""}"><span class="sv${f.to ? "" : " ph"}" aria-hidden="true">${esc(f.to ? dShort(f.to) : "Same day")}</span><input class="pick" type="date" id="aw_t" data-sa="t" value="${esc(f.to)}" min="${esc(f.from || t)}" aria-label="Last day off">${I("calendar")}</span></label></div>
  <label class="fld"><span class="fl">Why</span><span class="ctl txt"><input class="in" id="aw_w" data-sa="w" type="text" maxlength="60" value="${esc(f.why)}" placeholder="Like a family event" autocomplete="off"></span></label>
  ${err.msg ? `<span class="ferr" role="alert">${I("alert")}<span>${esc(err.msg)}</span></span>` : `<p class="fnote">It stays pending until it’s approved or declined. Nothing is texted.</p>`}</div>`;
    const acts = `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="add">Add request</button>`;
    SW.sheet.open({ title: "Add time off", desc: g.name + " · " + (crew.length ? SW.plural(crew.length, "driver") : "no drivers yet"), body: draw({}), actions: acts,
      onAct: (act, el) => {
        if (act !== "add") return;
        const wf = document.getElementById("aw_w"); if (wf) f.why = wf.value;
        const to = f.to || f.from, w2 = ws(), list = ((((w2.people || {})[f.id]) || {}).away || []).filter(Boolean);
        const clash = list.find(a => a.state !== "declined" && a.from <= to && (a.to || a.from) >= f.from);
        const err = !f.id ? { p: 1, msg: "Choose who is taking time off." } : !f.from ? { f: 1, msg: "Pick the first day off." } : f.from < t ? { f: 1, msg: "Pick days from today on." }
          : to < f.from ? { t: 1, msg: "The last day can’t be before the first." } : spanDays(f.from, to).length > 62 ? { t: 1, msg: "Keep it to two months or less." }
          : clash ? { f: 1, msg: firstOf(f.id) + " already has time off " + (clash.state === "pending" ? "asked for " : "") + "on " + SW.rangeText(clash.from, clash.to || clash.from) + "." } : null;
        const box = document.querySelector("#sheet .shb");
        if (err) { if (box) box.innerHTML = draw(err); const bad = document.querySelector(err.p ? "#aw_p" : err.t ? "#aw_t" : "#aw_f"); if (bad) bad.focus(); SW.say(err.msg); return; }
        el.classList.add("busy"); el.setAttribute("aria-busy", "true");
        const entry = { id: f.rid, from: f.from, to, why: T(f.why), state: "pending", by: uid(), at: SW.now() };
        save({ what: "add", key: ["add", f.rid, f.id, f.from, to, entry.why].join("|"), build: () => ({ writes: [SW.personWrite(w2, f.id, { away: list.concat([entry]) })] }),
          done: () => { const who = nameOf(f.id), msg = "Time off added for " + who + " · " + SW.rangeText(f.from, to) + " · pending"; addForm = null; SW.sheet.close(); SW.toast(msg); SW.say(msg); },
          fail: pr => { el.classList.remove("busy"); el.removeAttribute("aria-busy"); if (box) box.innerHTML = draw({ msg: pr.stale ? "Their time off changed on another phone. Check it, then add this again." : pr.msg }); } });
      } });
  }

  /* ---------- the replacement options for one person's place (or an open truck) on one day ---------- */
  function pageReplace(w, g, day) {
    const q = query(), forId = q.get("for") || "", slotKey = q.get("slot") || "", withId = q.get("with") || "";
    const back = q.get("back") === "day" ? "schedule/day/" + day : "schedule/availability?day=" + (picked.gid === g.id && isDay(picked.day) && monOf(picked.day) === monOf(day) ? picked.day : day);
    const { p, lock } = editPlan(w, g, day);
    let target = null;
    if (slotKey) { const s = p.slots.find(x => x.key === slotKey); if (s) target = { kind: "route", slot: s }; }
    else if (forId) { const r = roleIn(p, forId); if (has(r)) target = r; }
    const who = slotKey ? (target && target.slot.driverId) || "" : forId;
    const top = { title: "Replacement options", sub: dShort(day) + " / " + (who ? nameOf(who) : target ? truckText(target.slot) : "Draft"), back, tile: { href: "#/schedule/day/" + day, icon: "calendar", label: "See " + wdName(day) } };
    if (!works(w, g, day)) return SW.frame({ active: "schedule", top, body: emptyHtml("moon", g.name + " is off " + dShort(day), "No one needs replacing that day.") });
    if (!target) return SW.frame({ active: "schedule", top, body: emptyHtml("check", who ? firstOf(who) + " isn’t scheduled " + wdName(day) : "That truck isn’t in " + wdName(day) + "’s plan", "Nothing to replace. The schedule may have changed on another phone.", `<a class="btn second h48" href="#/schedule/day/${day}">See ${esc(wdName(day))}</a>`) });
    const per = Math.max(0, (g.backups || {}).perDay | 0);
    const cands = crewIds(w, g).filter(id => id !== who).map(id => {
      const r = roleIn(p, id), pend = p.pending.indexOf(id) >= 0;
      const why = r.kind === "away" ? "Time off approved" : r.kind === "route" ? "Driving " + truckText(r.slot).toLowerCase() : r.kind === "standby" && target.kind === "standby" ? "Already on standby" : "";
      const left = target.kind === "route" && r.kind === "standby" ? p.standby.length - 1 : p.standby.length;
      const line = why || (r.kind === "standby" ? "On standby · " + (left ? word(left) + " " + (left === 1 ? "backup" : "backups") + " left" : "no backup left") : "Off that day") + (pend ? " · time off pending" : "");
      return { id, r, ok: !why, pend, line, left, rank: why ? 9 : r.kind === "off" ? 0 : 1 };
    }).sort((x, y) => x.rank - y.rank);
    const chosen = cands.find(c => c.id === withId && c.ok) || null;
    const nowRow = who ? personRow(w, g, day, p, who, target, "", "") : `<div class="arow"><span class="av a36 open" aria-hidden="true">${I("truck")}</span><span class="tx"><span class="t1 bad">No driver yet</span><span class="t2">${esc(storeOf(target.slot) + " · " + startText(target.slot))}</span></span><span class="rt">${esc(truckText(target.slot))}</span></div>`;
    const list = cands.map(c => `<label class="crow${chosen && chosen.id === c.id ? " on" : ""}${c.ok ? "" : " dis"}"><input class="ckin" type="radio" name="rep" value="${esc(c.id)}" data-s="rep"${chosen && chosen.id === c.id ? " checked" : ""}${c.ok && !lock ? "" : " disabled"}>${avOf(c.id)}<span class="tx"><span class="t1">${esc(nameOf(c.id))}</span><span class="t2${c.pend && c.ok ? " warn" : ""}">${esc(c.line)}</span></span><span class="radio" aria-hidden="true"></span></label>`).join("");
    /* the person replaced, after: their other booking if they had two, else off that day */
    const rest = who ? (p.R[who] || []).filter(x => !(target.kind === "route" && x.kind === "route" && x.slot.key === target.slot.key) && !(target.kind === "standby" && x.kind === "standby")) : [];
    const whoAfter = !who ? "" : rest.length ? personRow(w, g, day, p, who, rest[0], "", "")
      : `<div class="arow">${avOf(who)}<span class="tx"><span class="t1">${esc(nameOf(who))}</span><span class="t2">${esc(p.away.indexOf(who) >= 0 ? "Time off approved" : p.pending.indexOf(who) >= 0 ? "Time off pending" : "Not scheduled that day")}</span></span><span class="rt${p.away.indexOf(who) >= 0 || p.pending.indexOf(who) >= 0 ? " amber" : ""}">${p.away.indexOf(who) >= 0 ? "Away" : "Off"}</span></div>`;
    const after = chosen ? ui().sec("After", "", "margin-top:22.68px") + `<div class="card pair after" style="margin-top:12.32px">${personRow(w, g, day, p, chosen.id, target, "", "")}${whoAfter}</div>` : "";
    const sbAfter = chosen ? chosen.left : 0;
    const verdict = saveNote() || (!mayEdit() ? SW.viewOnly("schedule") : lock ? lockNote(lock, day) : !chosen ? `<p class="helper" style="margin-top:4px">${esc(cands.some(c => c.ok) ? "Pick who fills in. Deciding the time-off request is separate." : "No one else is free " + wdName(day) + ". Approving the request would leave this open.")}</p>`
      : chosen.pend ? ui().notice("amber", "warn", firstOf(chosen.id) + " asked for this day off too", "It’s still pending. Pick someone else, or decide that request first.")
      : target.kind === "route" && chosen.r.kind === "standby" && sbAfter < per ? ui().notice("amber", "warn", wdName(day) + " keeps " + (sbAfter ? word(sbAfter) + " " + (sbAfter === 1 ? "backup" : "backups") : "no backup"), (sbAfter ? names(p.standby.filter(id => id !== chosen.id)) + " stays on standby. " : "") + g.name + " plans for " + word(per) + " a day.")
      : ui().notice("green", "okc", firstOf(chosen.id) + " can fill in", "No schedule conflicts. It goes into the draft; nothing is texted."));
    const saving = busy === "replace", can = !!chosen && !lock && mayEdit();
    const body = ui().sec("Needs a replacement", "", "margin-top:22.68px") + `<div class="card" style="margin-top:12.32px">${nowRow}</div>`
      + ui().sec("Who could fill in", "", "margin-top:22.68px") + `<div class="card cands" role="radiogroup" aria-label="Who could fill in" style="margin-top:12.32px">${list || `<p class="emptyrow">No one else is in the crew.</p>`}</div>`
      + after + `<div style="margin-top:22px">${verdict}</div>`;
    return SW.frame({ active: "schedule", top, body,
      action: !mayEdit() ? `<button class="btn second" type="button" data-back="${esc(back)}">Back</button>` : `<div class="btn-row"><button class="btn second h48" type="button" data-back="${esc(back)}">Cancel</button><button class="btn primary h48${saving ? " busy" : ""}" type="button" data-s="rapply"${can ? "" : " disabled"}${saving ? ' aria-busy="true"' : ""}>Apply to draft</button></div>` });
  }
  function applyReplace(g, day) {
    const w = ws(), q = query(), forId = q.get("for") || "", slotKey = q.get("slot") || "", withId = q.get("with") || "";
    const { p, lock } = editPlan(w, g, day); if (lock || !withId) return;
    let target = null;
    if (slotKey) { const s = p.slots.find(x => x.key === slotKey); if (s) target = { kind: "route", slot: s }; } else if (forId) { const r = roleIn(p, forId); if (has(r)) target = r; }
    if (!target) return;
    const who = slotKey ? target.slot.driverId || "" : forId, r = roleIn(p, withId);
    if (!inCrew(w, g, withId) || r.kind === "away" || r.kind === "route" || (r.kind === "standby" && target.kind === "standby") || withId === who) return;
    const back = q.get("back") === "day" ? "schedule/day/" + day : "schedule/availability?day=" + (picked.gid === g.id && isDay(picked.day) && monOf(picked.day) === monOf(day) ? picked.day : day);
    const key = ["rep", g.id, day, slotKey || forId, withId, docV(w, g, day)].join("|");
    save({ what: "replace", key, hold: true, build: () => { const next = withOff(w, g, coverRaw(rawOf(w, g, day), target, who, withId)), wr = draftWrite(w, g, day, next); return { writes: [wr], undo: [{ day, prev: draftOf(w, g, day), next: wr.data.draft }] }; },
      done: (res, job, here) => {
        const msg = firstOf(withId) + " covers " + (target.kind === "route" ? truckText(target.slot).toLowerCase() : "the standby spot") + " on " + wdName(day) + " in the draft" + (who && p.pending.indexOf(who) >= 0 ? ". " + firstOf(who) + "’s request is still pending" : "");
        SW.toast(msg, { label: "Undo", run: () => undoDays(g.id, job.undo) }); SW.say(msg); if (here) SW.back(back);
      } });
  }

  /* ---------- Screen 20: Schedule review ---------- */
  function reviewModel(w, g, day) {
    const wk = weekModel(w, g, day), idx = wk.work.map((d, k) => k).filter(k => !wk.locks[k]);
    const days = idx.map(k => wk.work[k]), plans = idx.map(k => wk.plans[k]);
    let routes = 0, sb = 0; const open = [], block = [], per = {};
    const add = (id, k) => { (per[id] = per[id] || { r: 0, b: 0 })[k]++; };
    plans.forEach((p, k) => {
      const d = days[k];
      p.slots.forEach(s => { routes++; if (!s.driverId) open.push({ day: d, slot: s }); else { add(s.driverId, "r"); if (p.away.indexOf(s.driverId) >= 0) block.push({ day: d, t: nameOf(s.driverId) + " has approved time off on " + dShort(d) + " but is on " + truckText(s).toLowerCase() + ".", href: "#/schedule/replace/" + d + "?for=" + encodeURIComponent(s.driverId) }); else if (!inCrew(w, g, s.driverId)) block.push({ day: d, t: nameOf(s.driverId) + " isn’t in " + g.name + "’s crew but is on " + truckText(s).toLowerCase() + " on " + dShort(d) + ".", href: fixHref(p, d, s.driverId, s) }); } });
      p.standby.forEach(id => { sb++; add(id, "b"); if (p.away.indexOf(id) >= 0) block.push({ day: d, t: nameOf(id) + " has approved time off on " + dShort(d) + " but is on standby.", href: "#/schedule/replace/" + d + "?for=" + encodeURIComponent(id) }); });
      Object.keys(p.R).forEach(id => { if (p.R[id].length > 1) block.push({ day: d, t: nameOf(id) + " is booked twice on " + dShort(d) + ".", href: fixHref(p, d, id) }); });
    });
    /* who gets a new schedule text: everyone whose day changes from what was published (the first time, everyone on it) */
    const changedIds = new Set();
    plans.forEach(p => { if (p.version === "published") return; new Set(Object.keys(p.R).concat(p.pub ? Object.keys(p.pub.R) : [])).forEach(id => { if (!p.pub || roleKey(roleIn(p, id)) !== roleKey(roleIn(p.pub, id))) changedIds.add(id); }); });
    const ids = wk.ids.filter(id => per[id]);
    const notify = wk.ids.filter(id => changedIds.has(id)).concat([...changedIds].filter(id => wk.ids.indexOf(id) < 0));
    const toWrite = days.filter((d, k) => plans[k].version !== "published");
    const lastPub = Math.max(0, ...plans.map(p => p.pubAt || 0));
    /* (the owner, Dec 19) only drivers who signed up by text can get their schedule by text; the rest are told in person */
    const textable = notify.filter(id => SW.canText(w, id).ok), untextable = notify.filter(id => !SW.canText(w, id).ok);
    return { wk, days, plans, routes, sb, open, block, per, ids, notify, textable, untextable, toWrite, lastPub, range: days.length ? SW.rangeText(days[0], days[days.length - 1]) : wk.range };
  }
  function pageReview(w, g, day) {
    const m = reviewModel(w, g, day), back = "schedule?day=" + day, live = SW.textingLive(w), N = m.textable.length, X = m.untextable.length;
    const top = { title: "Review schedule", sub: (m.toWrite.length ? "Draft" : m.days.length ? "Published" : "Schedule") + " / " + m.range, back, tile: { href: "#/schedule?day=" + day, icon: "calendar", label: "See the week" } };
    const stop = notReady(w, g);
    if (stop) return SW.frame({ active: "schedule", top, body: stop });
    if (!m.days.length) return SW.frame({ active: "schedule", top, body: emptyHtml("calendar", m.wk.work.length ? "Nothing left to publish this week" : g.name + " doesn’t work " + m.wk.range,
      m.wk.work.length ? "Every working day of " + m.wk.range + " has started or is over." : "No routes run this week.", `<a class="btn second h48" href="#/schedule/review?day=${SW.addDays(monOf(day), 7)}">Review next week</a>`) });
    const notes = [];
    const sn = saveNote(); if (sn) notes.push(sn);
    if (m.block.length) notes.push(`<div class="notice red" role="alert">${I("alert")}<div class="nt"><div class="n1">${esc(m.block.length === 1 ? "Fix this before publishing" : "Fix these before publishing")}</div><div class="n2">${m.block.slice(0, 4).map(b => `<a class="blink" href="${b.href}">${esc(b.t)}</a>`).join(" ")}</div></div></div>`);
    if (m.open.length) notes.push(`<div class="notice amber">${I("warn")}<div class="nt"><div class="n1">${esc(m.open.length === 1 ? "1 truck has no driver" : m.open.length + " trucks have no driver")}</div><div class="n2">${m.open.slice(0, 5).map(o => `<a class="blink" href="#/schedule/replace/${o.day}?slot=${encodeURIComponent(o.slot.key)}&back=day">${esc(dShort(o.day) + " · " + storeOf(o.slot) + " · " + truckText(o.slot))}</a>`).join(" ")}${m.open.length > 5 ? esc(" and " + (m.open.length - 5) + " more.") : ""} ${esc("You can publish with it open: the Morning board shows it as open.")}</div></div></div>`);
    if (!m.toWrite.length) notes.push(ui().notice("green", "okc", "Published", m.range + " was published " + whenText(m.lastPub, g) + "." + (live ? "" : " Texting isn’t live yet, so no schedule texts went out.")));
    const maxU = Math.max(1, ...m.ids.map(id => m.per[id].r + m.per[id].b));
    const content = (innerWidth >= 1024 ? Math.min(innerWidth - 225 - 72, 1144) : innerWidth - 32) - 34;
    const bw = Math.max(60, Math.min(maxU <= 6 ? 158 : 158 + 0, content - 48 - 80)), u = Math.max(4, (bw - 4 * (maxU - 1)) / Math.max(6, maxU));
    const dist = m.ids.map(id => { const x = m.per[id]; return `<div class="drow"><span class="dnm">${esc(nameOf(id))}</span><span class="bars" aria-hidden="true">${`<span class="r"></span>`.repeat(x.r)}${`<span class="b"></span>`.repeat(x.b)}</span><span class="split" aria-label="${esc(SW.plural(x.r, "route") + " and " + x.b + " standby")}">${x.r} / ${x.b}</span></div>`; }).join("");
    const pay = w.pay ? (w.pay[g.id] || null) : undefined, rate = pay && pay.standby != null && pay.standby !== "" && isFinite(Number(pay.standby)) ? Number(pay.standby) : null;
    const rows = [SW.lrow({ href: "#/schedule/review/people?day=" + day, tint: "tint-blue", icon: "message", t1: SW.plural(N, "private schedule"), t2: !m.notify.length ? "No one’s schedule changes" : [N ? (N < m.ids.length ? names(m.textable) : "Send once on publication") : "", X ? SW.plural(X, "driver") + " not on texts: tell them yourself" : ""].filter(Boolean).join(" · "), state: live || !N ? "" : "Not live yet", stateTone: "attention", cls: "l655" })];
    if (w.pay) rows.push(SW.lrow({ href: "#/groups/" + g.id + "/backups", tint: "tint-green", icon: "cash", t1: "Standby budget", t2: rate == null ? SW.plural(m.sb, "standby shift") + " · Standby pay not set" : SW.plural(m.sb, "shift") + " at " + SW.moneyShort(rate) + " each",
      state: rate == null ? "" : SW.moneyShort(Math.round(rate * m.sb * 100) / 100), stateTone: "success", cls: "l655" }));
    const body = `<div style="margin-top:17px">${ui().strip([{ v: String(m.routes), l: m.routes === 1 ? "Route" : "Routes" }, { v: String(m.sb), l: m.sb === 1 ? "Standby" : "Standbys", tone: "violet" }, { v: String(m.open.length), l: m.open.length === 1 ? "Open slot" : "Open slots", tone: m.open.length ? "red" : "green" }])}</div>`
      + (notes.length ? `<div class="stack" style="margin-top:14px">${notes.join("")}</div>` : "")
      + ui().sec("Shift distribution", `<span class="count">${esc(SW.plural(m.ids.length, "driver"))}</span>`, "margin-top:23.51px")
      + (m.ids.length ? `<div class="card dist" style="margin-top:12.49px;--bw:${bw.toFixed(2)}px;--u:${u.toFixed(2)}px" role="list" aria-label="Shifts per person: routes, then standby">${dist}</div><p class="helper dlg">Routes in blue · Standby in purple</p>` : `<div class="card" style="margin-top:13.32px"><p class="emptyrow">No one is scheduled.</p></div>`)
      + `<div class="card" style="margin-top:18.17px">${rows.join("")}</div>`;
    const can = m.toWrite.length && !m.block.length, saving = busy === "publish";
    const label = !m.toWrite.length ? "Nothing new to publish" : N ? "Publish and notify " + N : "Publish schedule";
    return SW.frame({ active: "schedule", top, body,
      action: !mayEdit() ? `<p class="rl-why">${esc(SW.blockedWhy("schedule"))}</p>` : `<button class="btn primary${saving ? " busy" : ""}" type="button" data-s="publish"${can ? "" : " disabled"}${saving ? ' aria-busy="true"' : ""}>${I("send")}<span>${esc(label)}</span></button>` });
  }
  /* publishing: each changed day's draft (or the tracker's plan) becomes its published plan, in one save for the whole week */
  function publish(g, day) {
    const w = ws(), m = reviewModel(w, g, day);
    if (!m.toWrite.length || m.block.length) return;
    const key = ["pub", g.id, m.toWrite.join(","), m.toWrite.map(d => docV(w, g, d)).join(",")].join("|"), n = m.textable.length, x = m.untextable.length, range = m.range;
    save({ what: "publish", key, hold: true, build: () => {
      const at = SW.now(), by = uid();
      return { writes: m.toWrite.map(d => { const r = rawOf(w, g, d); return SW.dayDocWrite(w, g.id, d, { slots: r.slots, standby: r.standby, off: r.off, published: at, pubBy: by, draft: null }); }) };
    }, done: (res, job, here) => {
      const msg = "Published " + range + "." + (n ? " " + SW.plural(n, "schedule text") + (n === 1 ? " is" : " are") + " waiting for live texting." : "") + (x ? " Tell " + SW.plural(x, "driver") + " not on texts yourself." : "");
      SW.toast(msg); SW.say(msg); if (here) SW.back("schedule?day=" + day);
    } });
  }
  /* who gets a schedule text, and what their week says */
  function pagePeople(w, g, day) {
    const m = reviewModel(w, g, day), live = SW.textingLive(w), N = m.notify.length;
    const top = { title: "Private schedules", sub: (m.toWrite.length ? "Draft" : "Published") + " / " + m.range, back: "schedule/review?day=" + day };
    const line = id => m.days.map((d, k) => { const r = roleIn(m.plans[k], id); return SW.DAYS[SW.dow(d)] + " " + (r.kind === "route" ? unitOf(r.slot) || storeOf(r.slot) : r.kind === "standby" ? "SB" : r.kind === "away" ? "away" : "off"); }).join(" · ");
    const rows = m.notify.map(id => { const c = SW.canText(w, id); return `<div class="arow">${avOf(id)}<span class="tx"><span class="t1">${esc(nameOf(id))}</span><span class="t2">${esc(line(id) + (c.ok ? "" : " · " + (c.why === "opted out" ? "Opted out of texts" : c.why === "no mobile number" ? "No mobile number" : "Not signed up for texts") + ": tell them yourself"))}</span></span></div>`; }).join("");
    const body = `<div style="margin-top:17px">${live ? ui().notice("blue", "message", "One text each", "Each person gets their own week in one text. No one sees anyone else’s.")
      : ui().notice("amber", "phone", "Texting isn’t live yet", "Publishing saves the schedule. These " + SW.plural(N, "text") + " wait for live texting, so tell drivers yourself until then.")}</div>`
      + ui().sec(N ? SW.plural(N, "person", "people") + " to tell" : "No one to tell", "", "margin-top:22.68px")
      + `<div class="card" style="margin-top:12.32px">${rows || `<p class="emptyrow">No one’s schedule changes from what was published.</p>`}</div>`
      + `<p class="helper" style="margin-top:18px">${esc("Truck numbers, SB for standby, off for a day off.")}</p>`;
    return SW.frame({ active: "schedule", top, body });
  }

  /* ---------- saving: one tap, one save; a second tap or a retry sends the same save; a failure keeps the change and says why ---------- */
  let busy = "", problem = null, held = null, lastHtml = "", heldTimer = 0;
  const pend = {};
  const WHY = { "permission-denied": "This account can’t save the schedule.", unavailable: "No connection. Nothing was saved: try again.",
    "deadline-exceeded": "The connection is slow. Nothing was saved: try again.", "failed-precondition": "No connection. Nothing was saved: try again.", "signed-out": "You’re signed out. Sign in, then try again." };
  function save(o) {
    if (busy) return false;
    if (!mayEdit()) { problem = { what: o.what, where: location.hash, stale: false, msg: SW.blockedWhy("schedule") }; if (o.fail) o.fail(problem); SW.set({}); return false; }
    let job = pend[o.key];
    if (!job) { const b = o.build(); if (!b || !b.writes || !b.writes.length) return false; job = pend[o.key] = Object.assign({ mark: SW.newId("m") }, b); }
    busy = o.what; problem = null; const from = location.hash;
    SW.set({});
    if (o.hold) { held = { hash: location.hash, html: lastHtml }; clearTimeout(heldTimer); heldTimer = setTimeout(() => { held = null; SW.set({}); }, 4000); }
    SW.data.commit(job.writes, job.mark).then(res => {
      busy = ""; delete pend[o.key];
      if (!o.hold) held = null;
      try { o.done(res, job, location.hash === from); } catch (e) { SW.fail("after saving", e); }
      SW.set({});
    }, err => {
      busy = ""; held = null;
      const code = (err && err.code) || "";
      SW.fail("save " + o.what, err);
      if (code === "stale") delete pend[o.key];
      problem = { what: o.what, where: location.hash, stale: code === "stale", msg: WHY[code] || "Couldn’t save. Nothing changed: try again." };
      if (o.fail) o.fail(problem);
      SW.set({});
    });
    return true;
  }
  SW.scheduleSaving = () => busy;
  function hold(fn) { if (held && held.hash === location.hash) return held.html; const h = fn(); lastHtml = h; return h; }
  addEventListener("hashchange", () => { held = null; if (problem && problem.where !== location.hash) problem = null; });

  /* ---------- where each Schedule address goes ---------- */
  const shell = (title, body) => SW.frame({ active: "schedule", top: { title, sub: "Schedule" }, body });
  function draw(r) {
    const w = ws();
    if (w.dfail) return shell("Schedule", `<div class="empty schempty"><h2>${w.dfail === "denied" ? "This account can’t open Dispatch’s settings" : "Groups couldn’t load"}</h2><p>${w.dfail === "denied" ? "Sign in with the account that owns the tracker." : "Check the internet connection, then try again. Nothing was changed."}</p><button class="btn second h48" type="button" data-act="retry">Try again</button></div>`);
    if (!w.dready) return shell("Schedule", `<div class="empty schempty" aria-busy="true"><div class="spinner" role="status" aria-label="Loading the schedule"></div></div>`);
    const g = SW.currentGroup();
    if (!g) return SW.frame({ active: "schedule", top: { title: "Schedule", sub: (w.company || "Your company") + " / No groups yet" }, body: emptyHtml("calendar", "No groups yet", "A group is the tracker’s stores that share one crew. Its weekly schedule shows here.", `<a class="btn primary h48" href="#/groups/new">${I("plus")}<span>Set up a group</span></a>`) });
    if (w.dayfail) return SW.frame({ active: "schedule", top: { title: "Schedule", sub: g.name + " / Couldn’t load" }, body: `<div class="empty schempty"><h2>${w.dayfail === "denied" ? "This account can’t open the schedule" : "The schedule couldn’t load"}</h2><p>${w.dayfail === "denied" ? "Sign in with the account that owns the tracker." : "Check the internet connection, then try again. Nothing was changed."}</p><button class="btn second h48" type="button" data-act="retry">Try again</button></div>` });
    if (!w.dayready) return SW.frame({ active: "schedule", top: { title: "Schedule", sub: g.name + " / Loading" }, body: `<div class="empty schempty" aria-busy="true"><div class="spinner" role="status" aria-label="Loading the schedule"></div></div>` });
    const [, a, b, c] = r;
    if (a === "day" && isDay(b)) return pageDay(w, g, b);
    if (a === "swap" && isDay(b)) return pageSwap(w, g, b);
    if (a === "replace" && isDay(b)) return pageReplace(w, g, b);
    if (a === "availability") return pageAvail(w, g);
    if (a === "review" && b === "people") return pagePeople(w, g, dayHere(w, g));
    if (a === "review") return pageReview(w, g, dayHere(w, g));
    return pageWeek(w, g);
  }
  SW.scheduleView = r => {
    const [, a, b] = r;
    const key = !a ? "schedule/week" : ["day", "swap", "replace"].indexOf(a) >= 0 ? "schedule/" + a + "/" + (b || "") : a === "availability" ? "schedule/availability" : a === "review" ? (b === "people" ? "schedule/review/people" : "schedule/review") : "schedule/week";
    return [key, () => hold(() => draw(r))];
  };
  const oldTitle = SW.pageTitle;
  SW.pageTitle = key => {
    if (key.indexOf("schedule") !== 0) return oldTitle ? oldTitle(key) : "";
    if (key.indexOf("schedule/day/") === 0) { const d = key.slice(13); return isDay(d) ? dLong(d) : "Day"; }
    return ({ "schedule/week": "Schedule", "schedule/availability": "Availability", "schedule/review": "Review schedule", "schedule/review/people": "Private schedules" })[key]
      || (key.indexOf("schedule/swap") === 0 ? "Swap drivers" : key.indexOf("schedule/replace") === 0 ? "Replacement options" : "Schedule");
  };

  /* ---------- taps ---------- */
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-s], [data-g^='s-']"); if (!b) return;
    const app = document.getElementById("app"); if (!app || !app.contains(b)) return;
    const r = SW.route(); if (r[0] !== "schedule") return;
    const w = ws(), g = SW.currentGroup(); if (!g || !w.dready || !w.dayready) return;
    const act = b.dataset.s || b.dataset.g, day = isDay(r[2]) ? r[2] : dayHere(w, g);
    if (act === "rep") return;   /* the replacement choice answers to its change, below */
    if (act === "pick") { const d = b.dataset.v; if (!isDay(d)) return; pick(g, d); SW.go("schedule?day=" + d, "replace"); SW.say(dLong(d) + " chosen"); return; }
    if (act === "cell") { cellSheet(g, b.dataset.id, b.dataset.v); return; }
    if (act === "version") { versionSheet(g, day); return; }
    if (act === "list") { listMode = !listMode; SW.set({}); SW.say(listMode ? "Showing the week as a list" : "Showing the week as a grid"); setTimeout(() => { const t = document.querySelector("[data-s='list']"); if (t) t.focus({ preventScroll: true }); }, 0); return; }
    if (act === "s-cal") { calSheet(g, day); return; }
    if (act === "s-add") { addSheet(g); return; }
    if (act === "pa" || act === "pb") { if (!busy) pickSheet(g, day, act); return; }
    if (act === "apply") { if (!b.disabled) applySwap(g, day); return; }
    if (act === "rapply") { if (!b.disabled) applyReplace(g, day); return; }
    if (act === "again") { problem = null; SW.set({}); SW.say("Showing the latest"); return; }
    if (act === "req") { reqSheet(g, b.dataset.id, b.dataset.v); return; }
    if (act === "publish") { if (!b.disabled) publish(g, day); return; }
  });
  document.addEventListener("change", e => {
    const t = e.target;
    if (t.dataset && t.dataset.s === "rep") { const r = SW.route(); if (r[0] !== "schedule" || r[1] !== "replace") return; const n = query(); n.set("with", t.value); problem = null; SW.go("schedule/replace/" + r[2] + "?" + n.toString(), "replace"); return; }
    if (!t.dataset || !t.dataset.sa || !addForm) return;
    const k = t.dataset.sa, box = t.closest(".ctl"), sv = box && box.querySelector(".sv");
    if (k === "p") { addForm.id = t.value; if (sv) { sv.textContent = t.value ? nameOf(t.value) : "Choose a person"; } return; }
    if (k === "f" || k === "t") {
      const v = isDay(t.value) ? t.value : "";
      if (k === "f") { addForm.from = v; if (addForm.to && v && addForm.to < v) addForm.to = ""; const to = document.getElementById("aw_t"); if (to) { to.min = v || to.min; if (!addForm.to) { to.value = ""; const s2 = to.closest(".ctl").querySelector(".sv"); s2.textContent = "Same day"; s2.classList.add("ph"); } } }
      else addForm.to = v;
      if (sv) { sv.textContent = v ? dShort(v) : k === "f" ? "Pick a day" : "Same day"; sv.classList.toggle("ph", !v); }
    }
  });
  document.addEventListener("input", e => { const t = e.target; if (t && t.id === "aw_w" && addForm) addForm.why = t.value; });
  /* a tap on a date box opens the phone's own date picker */
  document.addEventListener("click", e => { const t = e.target.closest("#sheet .ctl.sel input[type=date]"); if (t && typeof t.showPicker === "function") { try { t.showPicker(); } catch (err) {} } });
})(window.SW);
