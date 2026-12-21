/* SolidWave Dispatch, batch 2: groups and stores.
   Screens 21 (Groups), 22 (a group), 23 (store settings), 24 (shared backups), 61 (new group), 63 (choose drivers), and a review
   before every save, drawn the way screen 31 reviews a change.
   A group is the tracker's stores that share one crew. Dispatch keeps each store's start time and trucks, the crew and the backup
   rules. The tracker's own records are only read, never changed, and nothing here texts anyone. */
"use strict";
(function (SW) {
  const esc = SW.esc, I = SW.icon;
  const ws = () => SW.state.ws || {};
  const T = s => String(s == null ? "" : s).trim();
  const same = (a, b) => JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b);
  const TINTS = ["blue", "violet", "sky", "indigo", "pink"];   /* a group's own color, so two groups are told apart (never a warning) */
  const MAX_TRUCKS = 20;
  const REPLY = [2, 3, 5, 10, 15, 20, 30];
  const byName = (a, b) => T(a.name).localeCompare(T(b.name), undefined, { numeric: true, sensitivity: "base" });
  const storeOf = sid => (ws().stores || []).find(s => s.id === sid) || null;
  const storeName = sid => { const s = storeOf(sid); return s ? SW.storeShort(s, ws().stores) : "A store"; };
  const driverOf = id => (ws().drivers || []).find(d => d.id === id) || null;
  const truckOf = id => (ws().trucks || []).find(t => t.id === id) || null;
  const eligible = () => (ws().drivers || []).filter(SW.crewable);
  /* the tracker's hired and active drivers at some stores */
  const atStores = (w, sids) => (w.drivers || []).filter(SW.crewable).filter(d => sids.indexOf(d.storeId) >= 0).map(d => d.id);
  const storesOfGroup = (w, g) => Object.keys(w.dstores || {}).filter(sid => ((w.dstores[sid] || {}).group === g.id) && (w.stores || []).some(s => s.id === sid));
  const union = (a, b) => [...new Set((a || []).concat(b || []))];
  /* drivers the tracker has at a group's stores who aren't in any crew and weren't there when its crew was last set (or were left out) */
  function newAtStores(w, g) {
    const sids = storesOfGroup(w, g), inCrew = new Set([].concat(...SW.groupsOf(w).map(x => x.crew || []))), seen = new Set(Array.isArray(g.seen) ? g.seen : []);
    return (w.drivers || []).filter(SW.crewable).filter(d => sids.indexOf(d.storeId) >= 0 && !inCrew.has(d.id) && !seen.has(d.id));
  }
  const list3 = names => names.length <= 2 ? names.join(" and ") : names.slice(0, 2).join(", ") + " and " + SW.plural(names.length - 2, "more", "more");

  /* ---------- drafts: what's being set up or changed, kept on this phone until it's saved or dropped ---------- */
  const DKEY = () => "sw.dispatch.drafts." + ((SW.state.user || {}).uid || "");
  let drafts = null, draftsFor = "";
  const loadDrafts = () => {
    if (drafts && draftsFor === DKEY()) return drafts;
    draftsFor = DKEY();
    try { drafts = JSON.parse(sessionStorage.getItem(draftsFor) || "{}") || {}; } catch (e) { drafts = {}; }
    return drafts;
  };
  const keep = () => { try { sessionStorage.setItem(DKEY(), JSON.stringify(drafts || {})); } catch (e) {} };
  const draft = (key, make) => { const D = loadDrafts(); if (!D[key] && make) { D[key] = make(); keep(); } return D[key] || null; };
  const drop = key => { const D = loadDrafts(); delete D[key]; keep(); };
  SW.clearDrafts = () => { drafts = {}; try { sessionStorage.removeItem(DKEY()); } catch (e) {} };
  const K = { nw: "new", group: g => "group:" + g, store: (g, s) => "store:" + g + ":" + s, crew: g => "crew:" + g, backups: g => "backups:" + g };
  /* other parts of the app (templates) keep their changes the same way: a draft, a review, one save */
  SW.drafts = { get: (k, make) => draft(k, make), drop: k => drop(k), keep: () => keep() };
  const KINDS = {};
  SW.draftKind = (kind, def) => { KINDS[kind] = def; };

  /* ---------- what each saved copy holds ---------- */
  const gFields = g => ({ name: T(g.name), tz: g.tz || "", tint: g.tint | 0, crew: Array.isArray(g.crew) ? g.crew.slice() : [],
    backups: { perDay: Math.max(0, (g.backups || {}).perDay | 0), reply: (g.backups || {}).reply | 0 || 5 }, created: g.created || 0,
    week: SW.weekOf(g), overrides: SW.overridesOf(g).map(o => ({ id: o.id || SW.newId("o"), from: o.from, to: o.to, tid: o.tid || "" })),
    ...(Array.isArray(g.seen) ? { seen: g.seen.slice() } : {}) });
  SW.gFields = gFields;
  /* (v2) a store's other settings (its morning text time and the contractor's contact, texting.js) stay as they are */
  const sFields = d => Object.assign(d ? (({ id, v, mark, by, updated, ...rest }) => JSON.parse(JSON.stringify(rest)))(d) : {}, { group: (d && d.group) || "", start: (d && d.start) || "", trucks: Math.max(1, (d && d.trucks) | 0 || 1),
    truckIds: d && Array.isArray(d.truckIds) ? d.truckIds.slice() : [] });
  const pFields = p => ({ standby: p && p.standby != null && p.standby !== "" && isFinite(Number(p.standby)) ? Number(p.standby) : null, keep: !p || p.keep !== false });
  const fill = (ids, n) => { const out = (ids || []).slice(0, n); while (out.length < n) out.push(""); return out; };

  /* ---------- starting a change ---------- */
  function makeNew() {
    const w = ws(), free = (w.stores || []).filter(s => !SW.groupOfStore(w, s.id));
    const zones = [...new Set(free.map(s => SW.stateTz(s.state)).filter(Boolean))], dev = SW.deviceTz();
    const tz = zones.length === 1 ? zones[0] : SW.TZS.some(z => z[0] === dev) ? dev : "America/New_York";
    return { kind: "new", gid: SW.newId("g"), mark: SW.newId("m"), name: "", tz, tzSet: false, storeIds: [], starts: {}, base: { starts: {} },
      order: storeOrder([]), crew: null, crewOrder: null, q: "", perDay: null, standby: "", reply: 5, keep: true, err: {},
      tpl: firstTpl(), tplNew: SW.newId("t") };
  }
  /* a new group's template: the one most groups run, or (with none yet) a first one made from the tracker's Driver texts */
  const IMPORT = "@import";
  function firstTpl() {
    const w = ws(), n = {};
    SW.groupsOf(w).forEach(g => { const m = SW.mainTpl(w, g); if (m) n[m.id] = (n[m.id] || 0) + 1; });
    const best = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
    if (best) return best;
    const days = SW.templatesOf(w).filter(t => t.kind !== "dates");
    return days.length ? days[0].id : IMPORT;
  }
  function makeGroupEdit(g) {
    const info = SW.groupInfo(ws(), g), starts = {};
    info.stores.forEach(x => { starts[x.id] = x.start; });
    const ids = info.stores.map(x => x.id);
    return { kind: "group", gid: g.id, mark: SW.newId("m"), name: g.name, tz: g.tz, tzSet: true, storeIds: ids.slice(), starts, week: SW.weekOf(g),
      base: { name: g.name, tz: g.tz, storeIds: ids.slice(), starts: Object.assign({}, starts), week: SW.weekOf(g) }, order: storeOrder(ids), err: {} };
  }
  function makeStore(g, sid) {
    const st = SW.storeStart(ws(), sid);
    return { kind: "store", gid: g.id, sid, mark: SW.newId("m"), start: st.start, trucks: st.trucks, truckIds: fill(st.truckIds, st.trucks),
      base: { start: st.start, trucks: st.trucks, truckIds: fill(st.truckIds, st.trucks) }, err: {} };
  }
  function makeCrew(g) {
    const now = (g.crew || []).filter(id => SW.crewable(driverOf(id)));
    return { kind: "crew", gid: g.id, mark: SW.newId("m"), crew: now, crewOrder: crewOrder(now, SW.groupInfo(ws(), g).stores.map(x => x.id)), q: "", base: { crew: (g.crew || []).slice() }, err: {} };
  }
  function makeBackups(g) {
    const b = gFields(g).backups, p = pFields((ws().pay || {})[g.id]);
    return { kind: "backups", gid: g.id, mark: SW.newId("m"), perDay: b.perDay, reply: b.reply, standby: p.standby == null ? "" : p.standby.toFixed(2), keep: p.keep,
      base: { backups: b, pay: p }, err: {} };
  }
  /* the order a list keeps while it's open, so a row never moves under a finger: stores by start time, the chosen ones first */
  function storeOrder(chosen) {
    const w = ws(), start = s => SW.mins(SW.storeStart(w, s.id).start);
    const mine = new Set(chosen);
    return (w.stores || []).slice().sort((a, b) => (mine.has(b.id) - mine.has(a.id)) || ((SW.groupOfStore(w, a.id) ? 1 : 0) - (SW.groupOfStore(w, b.id) ? 1 : 0))
      || ((start(a) == null ? 1e4 : start(a)) - (start(b) == null ? 1e4 : start(b))) || SW.storeShort(a, w.stores).localeCompare(SW.storeShort(b, w.stores), undefined, { numeric: true })).map(s => s.id);
  }
  function crewOrder(chosen, storeIds, starts) {
    const mine = new Set(chosen);
    return SW.crewSort(ws(), chosen.filter(id => driverOf(id)), storeIds, starts).concat(eligible().filter(d => !mine.has(d.id)).sort(byName).map(d => d.id));
  }
  const withNew = (order, ids) => order.concat(ids.filter(id => order.indexOf(id) < 0));   /* records added since the list opened go at the end */
  /* the driver search: part of a name, or of a phone number */
  const matches = (x, q) => { q = T(q).toLowerCase(); if (!q) return true; const qd = q.replace(/\D/g, ""); return T(x.name).toLowerCase().indexOf(q) >= 0 || (qd.length >= 3 && SW.digits(x.phone).indexOf(qd) >= 0); };

  /* ---------- what a change would do: its rows for the review, and the saved copies it writes ---------- */
  const fmtStart = s => SW.mins(s) == null ? "Not set" : SW.clock(s);
  const truckList = ids => { const t = ids.filter(Boolean).map(id => { const k = truckOf(id); return k ? T(k.unit) || "Truck" : "a truck not in the tracker"; }); return t.length ? t.join(", ") : "None chosen"; };
  const minutes = n => SW.plural(n, "minute");
  const standbyText = v => { const n = SW.amount(v); return n == null ? "Not set" : isNaN(n) ? String(v) : SW.money(n); };
  /* backups a day in words: "None", "1 driver", "2 drivers" */
  const perText = n => !n ? "None" : n === 1 ? "1 driver" : n + " drivers";
  /* a standby amount that can be saved (anything else is left as it was) */
  const goodPay = n => n != null && !isNaN(n) && n <= 10000;

  /* the stores a new group or a changed group ends up with, each with its start time and trucks */
  function storesAfter(d) {
    const w = ws();
    return d.storeIds.filter(storeOf).map(sid => { const st = SW.storeStart(w, sid); return { sid, start: d.starts[sid] != null ? d.starts[sid] : st.start, trucks: st.trucks, truckIds: st.truckIds }; });
  }
  function routesOf(d) {
    const w = ws();
    if (d.kind === "new" || d.kind === "group") return storesAfter(d).reduce((n, x) => n + x.trucks, 0);
    const g = SW.groupById(w, d.gid); return g ? SW.groupInfo(w, g).routes : 0;
  }
  /* backups a crew can cover once every truck has a driver */
  const spare = (crewN, routes) => Math.max(0, crewN - routes);
  const perDayOf = d => d.perDay != null ? d.perDay : spare((d.crew || []).length, routesOf(d));

  function problems(d) {
    if (KINDS[d.kind]) return KINDS[d.kind].problems(d);
    const w = ws(), out = {};
    if (d.kind === "new" || d.kind === "group") {
      const name = T(d.name);
      if (!name) out.name = "Name the group, like the town its stores are in.";
      else if (SW.groupsOf(w).some(g => g.id !== d.gid && T(g.name).toLowerCase() === name.toLowerCase())) out.name = "Another group is called " + name + ". Use a different name.";
      if (!d.storeIds.filter(storeOf).length) out.stores = "Pick at least one store.";
      const taken = d.storeIds.filter(sid => { const og = SW.groupOfStore(w, sid); return og && og !== d.gid; });
      if (taken.length) out.stores = storeName(taken[0]) + " is now in the " + SW.groupById(w, SW.groupOfStore(w, taken[0])).name + " group.";
    }
    if ((d.kind === "new" && d.crew) || d.kind === "crew") { if (!d.crew.filter(id => SW.crewable(driverOf(id))).length) out.crew = "Pick at least one driver."; }
    if (d.kind === "new" && !d.crew) out.crew = "Pick the group’s drivers.";
    if (d.kind === "store") {
      if (SW.mins(d.start) == null) out.start = "Set the time drivers start at this store.";
      if (d.truckIds.slice(0, d.trucks).some(id => id && !truckOf(id))) out.trucks = "A chosen truck is no longer in the tracker. Choose another.";
    }
    if (d.kind === "new" || d.kind === "backups") { const per = d.kind === "new" ? perDayOf(d) : d.perDay, n = SW.amount(d.standby); if (per && n != null && !goodPay(n)) out.standby = "Type the standby pay as an amount, like 50.00."; }
    return out;
  }

  /* the review's rows: what changes, from what to what */
  function changes(d) {
    if (KINDS[d.kind]) return KINDS[d.kind].changes(d);
    const w = ws(), rows = [], g = SW.groupById(w, d.gid);
    const row = (icon, t1, t2, tone) => rows.push({ icon, t1, t2, tone });
    if (d.kind === "store") {
      if (d.start !== d.base.start) row("clock", "Start time", fmtStart(d.base.start) + " → " + fmtStart(d.start));
      if (d.trucks !== d.base.trucks) row("truck", "Trucks needed", d.base.trucks + " → " + d.trucks);
      const a = d.base.truckIds.slice(0, d.base.trucks).filter(Boolean), b = d.truckIds.slice(0, d.trucks).filter(Boolean);
      if (!same(a, b)) row("truck", b.length > 1 || a.length > 1 ? "Default trucks" : "Default truck", truckList(a) + " → " + truckList(b));
    }
    if (d.kind === "crew") {
      const was = new Set(d.base.crew), now = new Set(d.crew);
      const added = d.crew.filter(id => !was.has(id)).map(id => T((driverOf(id) || {}).name)).filter(Boolean);
      const gone = d.base.crew.filter(id => !now.has(id)).map(id => T((driverOf(id) || {}).name) || "A driver no longer in the tracker");
      if (added.length) row("people", SW.plural(added.length, "driver") + " added", list3(added));
      if (gone.length) row("people", SW.plural(gone.length, "driver") + " taken off", list3(gone));
    }
    if (d.kind === "backups") {
      if (d.perDay !== d.base.backups.perDay) row("people", "Backups per day", perText(d.base.backups.perDay) + " → " + perText(d.perDay));
      const s = SW.amount(d.standby);
      if (d.perDay && SW.role() === "owner" && !same(s == null ? null : s, d.base.pay.standby)) row("cash", "Standby each", standbyText(d.base.pay.standby) + " → " + standbyText(d.standby));
      if (d.reply !== d.base.backups.reply) row("clock", "Time to accept", minutes(d.base.backups.reply) + " → " + minutes(d.reply));
    }
    if (d.kind === "group" && g) {
      if (T(d.name) !== T(d.base.name)) row("pencil", "Name", T(d.base.name) + " → " + T(d.name));
      if (d.tz !== d.base.tz) row("clock", "Time zone", SW.tzName(d.base.tz) + " → " + SW.tzName(d.tz) + " time");
      const was = new Set(d.base.storeIds), now = new Set(d.storeIds);
      const added = d.storeIds.filter(id => !was.has(id) && storeOf(id)).map(storeName);
      const gone = d.base.storeIds.filter(id => !now.has(id)).map(id => storeOf(id) ? storeName(id) : "A store no longer in the tracker");
      if (added.length) row("store", SW.plural(added.length, "store") + " added", list3(added));
      if (gone.length) row("store", SW.plural(gone.length, "store") + " taken off", list3(gone) + ". They keep their start times.");
      d.storeIds.filter(id => was.has(id) && d.starts[id] !== d.base.starts[id]).forEach(id => row("clock", storeName(id) + " start", fmtStart(d.base.starts[id]) + " → " + fmtStart(d.starts[id])));
      const wk = d.week || SW.weekOf(g), bw = d.base.week || SW.weekOf(g), moved = [0, 1, 2, 3, 4, 5, 6].filter(i => wk[i] !== bw[i]);
      if (moved.length) row("calendar", moved.length === 1 ? SW.DAYS_LONG[moved[0]] : SW.plural(moved.length, "day") + " changed", moved.map(i => SW.DAYS[i] + ": " + tplName(bw[i]) + " → " + tplName(wk[i])).join(", "));
    }
    return rows;
  }
  const tplName = id => id ? (SW.tplById(ws(), id) || {}).name || "A deleted template" : "Off";
  const hasChanges = d => !!d && (KINDS[d.kind] && KINDS[d.kind].dirty ? KINDS[d.kind].dirty(d) : d.kind === "new" ? !!(T(d.name) || d.storeIds.length) : changes(d).length > 0);
  SW.hasChanges = hasChanges;

  /* the saved copies a change writes, each from the version it was made from. If another phone changed the same thing since,
     nothing is written and it says what; a change to something else (the crew while this was the backups) is kept */
  function plan(d) {
    if (KINDS[d.kind]) return KINDS[d.kind].plan(d);
    const w = ws(), out = [], g = d.gid ? SW.groupById(w, d.gid) : null;
    const curStore = sid => (w.dstores || {})[sid] || null;
    const stale = what => ({ stale: what });
    const putStore = (sid, f) => { const c = curStore(sid); out.push({ coll: "dispatchStores", id: sid, v: c ? c.v | 0 : 0, data: Object.assign(sFields(c), f) }); };
    if (d.kind === "new") {
      if (g) return { done: true };
      const tint = (SW.groupsOf(w).reduce((m, x) => Math.max(m, (x.tint | 0) + 1), 0)) % TINTS.length;
      for (const x of storesAfter(d)) {
        const c = curStore(x.sid);
        if (c && c.group && SW.groupById(w, c.group)) return stale(storeName(x.sid) + " joined the " + SW.groupById(w, c.group).name + " group.");
        if (d.starts[x.sid] != null && c && (c.start || "") !== (d.base.starts[x.sid] || "")) return stale(storeName(x.sid) + "’s start time was changed.");
        putStore(x.sid, { group: d.gid, start: x.start, trucks: x.trucks, truckIds: x.truckIds });
      }
      let tid = d.tpl === IMPORT ? d.tplNew : SW.tplById(w, d.tpl) ? d.tpl : "";
      if (d.tpl === IMPORT) {
        if (SW.templatesOf(w).some(t => t.kind !== "dates")) return stale("A template was made on another phone. Pick it as this group’s template.");
        out.push({ coll: "dispatchTemplates", id: d.tplNew, v: 0, data: { name: "Weekdays", kind: "days", source: w.hasTexting ? "tracker" : "standard", vers: [{ from: "", steps: SW.tplFromTracker(w.textingMsgs) }], created: Date.now() } });
      }
      out.push({ coll: "dispatchGroups", id: d.gid, v: 0, data: { name: T(d.name), tz: d.tz, tint, crew: d.crew.filter(id => SW.crewable(driverOf(id))), seen: atStores(w, d.storeIds),
        backups: { perDay: perDayOf(d), reply: d.reply }, created: Date.now(), week: tid ? [tid, tid, tid, tid, tid, tid, ""] : ["", "", "", "", "", "", ""], overrides: [] } });
      const s = goodPay(SW.amount(d.standby)) ? SW.amount(d.standby) : null;
      out.push({ coll: "dispatchPay", id: d.gid, v: 0, data: { standby: s == null ? null : s, keep: d.keep } });
      return { writes: out };
    }
    if (!g) return stale("This group was deleted.");
    if (d.kind === "store") {
      const c = curStore(d.sid);
      if (!c || c.group !== g.id) return stale(storeName(d.sid) + " is no longer in " + g.name + ".");
      const now = sFields(c);
      if (!same({ start: now.start, trucks: now.trucks, truckIds: fill(now.truckIds, now.trucks) }, d.base)) return stale(storeName(d.sid) + " was changed.");
      putStore(d.sid, { start: d.start, trucks: d.trucks, truckIds: d.truckIds.slice(0, d.trucks) });
      return { writes: out };
    }
    if (d.kind === "crew") {
      if (!same(gFields(g).crew, d.base.crew)) return stale("The crew was changed.");
      out.push({ coll: "dispatchGroups", id: g.id, v: g.v | 0, data: Object.assign(gFields(g), { crew: d.crew.filter(id => SW.crewable(driverOf(id))), seen: union(g.seen, atStores(w, storesOfGroup(w, g))) }) });
      return { writes: out };
    }
    if (d.kind === "backups") {
      const p = (w.pay || {})[g.id] || null;
      if (!same(gFields(g).backups, d.base.backups) || !same(pFields(p), d.base.pay)) return stale("The backup settings were changed.");
      out.push({ coll: "dispatchGroups", id: g.id, v: g.v | 0, data: Object.assign(gFields(g), { backups: { perDay: d.perDay, reply: d.reply } }) });
      /* (standby pay is the owner's: a dispatcher's change saves the backup rules only) */
      if (SW.role() === "owner") { const s = d.perDay ? SW.amount(d.standby) : d.base.pay.standby; out.push({ coll: "dispatchPay", id: g.id, v: p ? p.v | 0 : 0, data: { standby: s == null ? null : s, keep: d.keep } }); }
      return { writes: out };
    }
    if (d.kind === "group") {
      if (T(g.name) !== T(d.base.name) || g.tz !== d.base.tz) return stale("The group’s name or time zone was changed.");
      if (d.week && !same(SW.weekOf(g), d.base.week)) return stale("The group’s days were changed.");
      if (T(d.name) !== T(g.name) || d.tz !== g.tz || (d.week && !same(d.week, SW.weekOf(g)))) out.push({ coll: "dispatchGroups", id: g.id, v: g.v | 0, data: Object.assign(gFields(g), { name: T(d.name), tz: d.tz, week: d.week || SW.weekOf(g) }) });
      const now = new Set(d.storeIds), was = new Set(d.base.storeIds);
      for (const sid of d.storeIds) {
        const c = curStore(sid);
        if (!was.has(sid)) {
          if (c && c.group && c.group !== g.id && SW.groupById(w, c.group)) return stale(storeName(sid) + " joined the " + SW.groupById(w, c.group).name + " group.");
          const st = SW.storeStart(w, sid);
          putStore(sid, { group: g.id, start: d.starts[sid] != null ? d.starts[sid] : st.start, trucks: st.trucks, truckIds: st.truckIds });
        } else if (d.starts[sid] !== d.base.starts[sid]) {
          if (!c || (c.start || "") !== (d.base.starts[sid] || "")) return stale(storeName(sid) + "’s start time was changed.");
          putStore(sid, { start: d.starts[sid] });
        }
      }
      for (const sid of d.base.storeIds) if (!now.has(sid)) { const c = curStore(sid); if (c && c.group === g.id) putStore(sid, { group: "" }); }
      return { writes: out };
    }
    return { writes: [] };
  }
  /* deleting a group: its stores stay with their start times and trucks, free for another group */
  function planDelete(g) {
    const w = ws(), out = [{ coll: "dispatchGroups", id: g.id, v: g.v | 0, data: null }];
    const p = (w.pay || {})[g.id]; if (p) out.push({ coll: "dispatchPay", id: g.id, v: p.v | 0, data: null });
    Object.keys(w.dstores || {}).forEach(sid => { const c = w.dstores[sid]; if (c && c.group === g.id) out.push({ coll: "dispatchStores", id: sid, v: c.v | 0, data: Object.assign(sFields(c), { group: "" }) }); });
    return out;
  }

  /* ---------- saving: one tap, one save; the button waits for the answer, and the change stays if it fails ---------- */
  let saving = false;
  const WHY = { stale: "", "permission-denied": "This account can’t save Dispatch settings.", unavailable: "No connection. Your changes are kept here: try again.",
    "deadline-exceeded": "The connection is slow. Your changes are kept here: try again.", "failed-precondition": "No connection. Your changes are kept here: try again." };
  function save(key, done) {
    if (saving) return;
    const d = draft(key); if (!d) return;
    const errs = problems(d);
    if (Object.keys(errs).length) { d.err = errs; keep(); SW.set({}); return; }
    const p = plan(d);
    if (p.done) { drop(key); done(); return; }
    if (p.stale) { d.saveErr = { stale: p.stale }; keep(); SW.set({}); return; }
    if (!p.writes.length) { drop(key); done(); return; }
    saving = true; d.saveErr = null; SW.set({});
    SW.data.commit(p.writes, d.mark).then(() => {
      saving = false; drop(key); done();
    }, err => {
      saving = false;
      const code = (err && err.code) || "";
      SW.fail("save " + d.kind, err);
      d.saveErr = code === "stale" ? { stale: "It was changed on another phone while you were saving." } : { msg: WHY[code] || "Couldn’t save. Your changes are kept here: try again." };
      keep(); SW.set({});
    });
  }
  SW.isSaving = () => saving;
  SW.saveDraft = save;

  /* ---------- shared pieces ---------- */
  const pill = (tone, text) => `<span class="pill ${tone}">${esc(text)}</span>`;
  const sec = (title, right, style) => `<div class="sec"${style ? ` style="${style}"` : ""}><h2>${esc(title)}</h2>${right || ""}</div>`;
  const av = (d, cls) => `<span class="av t${SW.tone(d.id)}${cls ? " " + cls : ""}" aria-hidden="true">${esc(SW.initials(d.name) || "?")}</span>`;
  const btn = (act, icon, label, o) => `<button class="btn primary${o && o.busy ? " busy" : ""}" type="button" data-g="${act}"${o && o.busy ? ' aria-busy="true"' : ""}>${icon ? I(icon) : ""}<span>${esc(label)}</span></button>`;
  const ferr = (id, msg) => msg ? `<span class="ferr" id="${id}" role="alert">${I("alert")}<span>${esc(msg)}</span></span>` : "";
  const fnote = (msg, tone) => msg ? `<span class="fnote ${tone || ""}">${esc(msg)}</span>` : "";
  const notice = (tone, icon, n1, n2, extra) => `<div class="notice ${tone}"${tone === "red" ? ' role="alert"' : ""}>${I(icon)}<div class="nt"><div class="n1">${esc(n1)}</div>${n2 ? `<div class="n2">${esc(n2)}</div>` : ""}${extra || ""}</div></div>`;
  const strip = cells => `<div class="card strip">${cells.map(c => `<div class="cell"><div class="big ${c.tone || ""}"${c.id ? ` id="${c.id}"` : ""}>${esc(c.v)}</div><div class="lb">${esc(c.l)}</div></div>`).join("")}</div>`;
  /* a choice from a list: the value is drawn in the design's type, and the phone's own picker opens on a tap */
  const select = (id, attr, label, valueText, options, o) => `<span class="ctl sel${o && o.err ? " bad" : ""}"><span class="sv" aria-hidden="true">${esc(valueText)}</span>
    <select class="pick" id="${id}" ${attr} aria-label="${esc(label)}"${o && o.desc ? ` aria-describedby="${o.desc}"` : ""}>${options}</select>${I((o && o.icon) || "down")}</span>`;
  const timeCtl = (id, attr, label, hhmm, o) => `<span class="ctl sel${o && o.err ? " bad" : ""}"><span class="sv${SW.mins(hhmm) == null ? " ph" : ""}" aria-hidden="true">${esc(SW.mins(hhmm) == null ? "Set a time" : SW.clock(hhmm))}</span>
    <input class="pick" type="time" id="${id}" ${attr} value="${esc(SW.mins(hhmm) == null ? "" : hhmm.padStart(5, "0"))}" aria-label="${esc(label)}"${o && o.desc ? ` aria-describedby="${o.desc}"` : ""}>${I("clock")}</span>`;
  const opts = (list, cur) => list.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(cur) ? " selected" : ""}>${esc(t)}</option>`).join("");
  const tzOptions = cur => opts(SW.TZS.concat(SW.TZS.some(z => z[0] === cur) || !cur ? [] : [[cur, SW.tzName(cur)]]).map(([z, n]) => [z, n + " time"]), cur);
  const busyAll = () => saving;

  /* a page whose group or store isn't there (deleted on another phone, or an old link) */
  const gonePage = (what, back) => SW.frame({ active: "groups", top: { title: "Groups", sub: ws().company || "", back: back || "groups" },
    body: `<div class="empty">${I("people", "big")}<h2>${esc(what)}</h2><p>It may have been deleted on another phone.</p><a class="btn second h48" href="#/groups">Go to Groups</a></div>` });
  const loadingPage = (title, back) => SW.frame({ active: "groups", top: { title, sub: ws().company || "", back },
    body: `<div class="empty" aria-busy="true"><div class="spinner" role="status" aria-label="Loading"></div></div>` });
  const failedBlock = () => `<div class="empty"><h2>${ws().dfail === "denied" ? "This account can’t open Dispatch’s settings" : "Groups couldn’t load"}</h2>
    <p>${ws().dfail === "denied" ? "Sign in with the account that owns the tracker." : "Check the internet connection, then try again. Nothing was changed."}</p>
    <button class="btn second h48" type="button" data-act="retry">Try again</button></div>`;

  SW.ui = { pill, sec, av, btn, ferr, fnote, notice, strip, select, timeCtl, opts, gonePage, loadingPage, list3 };
  const ui0 = SW.ui;

  /* ---------- Screen 21: Groups ---------- */
  function issueOf(w, g, info) {
    if (info.gone.length) return pill("amber", SW.plural(info.gone.length, "store") + " left the tracker");
    if (info.needStart) return pill("amber", info.needStart === 1 ? "A start time is needed" : info.needStart + " start times needed");
    if (info.crew.length < info.routes) return pill("amber", "Needs " + SW.plural(info.routes - info.crew.length, "more driver"));
    if (info.left.length) return pill("amber", SW.plural(info.left.length, "driver") + " left the tracker");
    return "";
  }
  /* (in the group's own color, like its tile) */
  const tplPill = (w, g) => { const t = SW.mainTpl(w, g); if (!t) return ""; return pill(TINTS[(g.tint | 0) % TINTS.length], t.name); };
  function groupCard(w, g) {
    const info = SW.groupInfo(w, g);
    const where = [info.place, info.tzName ? info.tzName + " time" : ""].filter(Boolean).join(" · ");
    return `<a class="gcard" href="#/groups/${esc(g.id)}">
  <div class="gh"><span class="gtile ${TINTS[(g.tint | 0) % TINTS.length]}">${I("store")}</span>
    <span class="gx"><span class="gn">${esc(g.name)}</span><span class="gs">${esc(where)}</span></span>${I("right", "go")}</div>
  <div class="counts"><span>${esc(SW.plural(info.stores.length, "store"))}</span><span>${esc(SW.plural(info.crew.length, "driver"))}</span><span>${esc(info.backups ? SW.plural(info.backups, "backup") : "No backups")}</span></div>
  <div class="gfoot">${issueOf(w, g, info) || tplPill(w, g)}<span class="win">${esc(info.window)}</span></div>
</a>`;
  }
  /* (batch 8) the owner sets up groups; a dispatcher sees theirs (with "Change automation rules", their backup rules can change) */
  const owns = () => SW.role() === "owner" && !SW.preview.on;
  SW.pages.groups = () => {
    const w = ws(), list = SW.groupsOf(w), ready = w.dready && !w.dfail, owner = owns();
    const sub = (w.company || "Your company") + " / " + (!ready ? "Groups" : list.length ? SW.plural(list.length, "area") : "No groups yet");
    let body;
    if (w.dfail) body = failedBlock();
    else if (!w.dready) body = `<div class="empty" aria-busy="true"><div class="spinner" role="status" aria-label="Loading groups"></div></div>`;
    else body = (list.length ? `<div class="glist">${list.map(g => groupCard(w, g)).join("")}</div>`
      : `<div class="empty gempty">${I("people", "big")}<h2>No groups yet</h2><p>A group is the tracker’s stores that share one crew and its backups.</p></div>`)
      + (owner ? sec("Linked records", "", "margin-top:" + (list.length ? 24.68 : 8) + "px")
      + `<div class="card" style="margin-top:13.32px">${SW.lrow({ href: SW.TRACKER_URL, ext: true, tint: "tint-blue", icon: "link", t1: "SolidWave Tracker", t2: "Stores, drivers and trucks stay in sync.", cls: "l77" })}</div>` : "");
    return SW.frame({ active: "groups", top: { title: "Groups", sub, tile: ready && owner ? { href: "#/groups/new", icon: "plus", label: "Set up a group" } : null },
      body, action: ready && owner ? `<a class="btn primary" href="#/groups/new">${I("plus")}<span>Set up a group</span></a>` : "" });
  };

  /* ---------- Screen 61: a new group (step 1 of 3), and the same form to change a group ---------- */
  function storeRows(w, d) {
    const order = withNew(d.order, (w.stores || []).map(s => s.id));
    return order.map(sid => {
      const s = storeOf(sid); if (!s) return "";
      const og = SW.groupOfStore(w, sid), other = og && og !== d.gid ? SW.groupById(w, og) : null;
      const on = d.storeIds.indexOf(sid) >= 0, start = d.starts[sid] != null ? d.starts[sid] : SW.storeStart(w, sid).start;
      const nm = SW.storeShort(s, w.stores), id = "st_" + sid.replace(/[^\w-]/g, "_");
      const tz = SW.stateTz(s.state), off = on && tz && tz !== d.tz;
      const why = other ? "In the " + other.name + " group" : off ? "Usually on " + SW.tzName(tz) + " time" : "";
      return `<div class="ckrow${other ? " dis" : ""}">
  <input class="ckin" type="checkbox" id="${id}" data-store="${esc(sid)}"${on ? " checked" : ""}${other ? " disabled" : ""}${why ? ` aria-describedby="${id}_w"` : ""}>
  <label class="ckl" for="${id}"><span class="nm">${esc(nm)}</span>${why ? `<span class="why${off ? " warn" : ""}" id="${id}_w">${esc(why)}</span>` : ""}</label>
  ${other ? `<span class="tm">${esc(SW.clock(start))}</span>`
    : `<span class="tpick${SW.mins(start) == null ? " ph" : ""}"><span class="tv" aria-hidden="true">${esc(SW.mins(start) == null ? "Set start" : SW.clock(start))}</span><input class="tin" type="time" id="${id}_t" data-start="${esc(sid)}" value="${esc(SW.mins(start) == null ? "" : start.padStart(5, "0"))}" aria-label="${esc(nm + " start time")}"></span>`}
  <span class="cbox" aria-hidden="true">${I("check")}</span>
</div>`;
    }).join("");
  }
  function tplField(w, d) {
    const days = SW.templatesOf(w).filter(t => t.kind !== "dates");
    const list = days.map(t => [t.id, t.name]).concat(days.length ? [] : [[IMPORT, w.hasTexting ? "Weekdays, from your Driver texts" : "Weekdays, the standard texts"]]).concat([["", "No template for now"]]);
    const cur = list.some(x => x[0] === d.tpl) ? d.tpl : list[0][0], text = (list.find(x => x[0] === cur) || ["", ""])[1];
    return `<label class="fld"><span class="fl">Default template</span>${select("gtpl", 'data-d="tpl"', "Default template", text, opts(list, cur), { desc: "gtpl_n" })}
  <span class="fnote" id="gtpl_n">${esc(cur ? "Runs Monday to Saturday. Pick other days in Edit group later." : "No texts until a template is picked in Edit group.")}</span></label>`;
  }
  function daysBlock(w, d) {
    const days = SW.templatesOf(w).filter(t => t.kind !== "dates"), list = days.map(t => [t.id, t.name]).concat([["", "Off"]]);
    const week = d.week || ["", "", "", "", "", "", ""];
    return sec("Days and templates", `<a class="link" href="#/more/templates">Templates</a>`, "margin-top:26.68px") + `<div class="card dlist" style="margin-top:12.32px">${week.map((id, i) => {
      const t = SW.tplById(w, id);
      return `<div class="drow"><span class="dn" id="dn${i}">${SW.DAYS_LONG[i]}</span>${select("day" + i, 'data-day="' + i + '"', SW.DAYS_LONG[i] + "’s template", t ? t.name : id ? "A deleted template" : "Off", opts(list.concat(id && !t ? [[id, "A deleted template"]] : []), id))}</div>`;
    }).join("")}</div>`;
  }
  function pageGroupForm(gid) {
    const w = ws(), isNew = !gid, g = isNew ? null : SW.groupById(w, gid);
    if (!isNew && !g) return gonePage("This group isn’t here");
    const key = isNew ? K.nw : K.group(gid);
    const d = draft(key, () => isNew ? makeNew() : makeGroupEdit(g)), e = d.err || {};
    const n = d.storeIds.filter(storeOf).length, stores = w.stores || [];
    const zoneOff = d.storeIds.map(storeOf).filter(Boolean).find(s => SW.stateTz(s.state) && SW.stateTz(s.state) !== d.tz);
    const body = `<label class="fld" style="margin-top:27.95px"><span class="fl">Group name</span>
  <span class="ctl txt${e.name ? " bad" : ""}"><input class="in" id="gname" data-d="name" type="text" value="${esc(d.name)}" maxlength="40" autocomplete="off" autocapitalize="words" spellcheck="false"${e.name ? ' aria-invalid="true" aria-describedby="gname_e"' : ""}></span>${ferr("gname_e", e.name)}</label>
<label class="fld"><span class="fl">Time zone</span>${select("gtz", 'data-d="tz"', "Time zone", SW.tzName(d.tz) + " time", tzOptions(d.tz), { desc: zoneOff ? "gtz_n" : "" })}
  ${zoneOff ? `<span class="fnote warn" id="gtz_n">${esc(SW.storeShort(zoneOff, stores) + " is usually on " + SW.tzName(SW.stateTz(zoneOff.state)) + " time. Start times count in the group’s time zone.")}</span>` : ""}</label>
${isNew ? tplField(w, d) : ""}
${sec("Select tracker stores", `<span class="count${n ? "" : " none"}" aria-live="polite">${esc(n + " selected")}</span>`, "margin-top:21.68px")}
${stores.length ? `<div class="card cklist" id="stores" style="margin-top:12.32px">${storeRows(w, d)}</div>${ferr("stores_e", e.stores)}`
  : `<div class="card pad empty-card" style="margin-top:12.32px"><p>No stores in the tracker yet. Add your stores there, then come back.</p><a class="textbtn" href="${esc(SW.TRACKER_URL)}#routes" target="_blank" rel="noopener">Open Stores in the tracker</a></div>`}
${isNew ? "" : daysBlock(w, d)}
${isNew ? "" : `<button class="textbtn danger" type="button" data-g="delete" style="margin-top:22px">Delete ${esc(g.name)}</button>`}`;
    return SW.frame({ active: "groups", top: { title: isNew ? "New group" : "Edit group", sub: isNew ? (w.company || "Your company") + " / Step 1 of 3" : g.name + " / Name, stores and days",
      back: isNew ? "groups" : "groups/" + gid, draft: key, tile: { href: SW.TRACKER_URL + "#routes", ext: true, icon: "store", label: "Open Stores in SolidWave Tracker" } },
      body, action: isNew ? btn("to-crew", "arrow", "Choose drivers") : btn("review-group", "okc", "Review changes") });
  }

  /* ---------- Screen 63: choose drivers (step 2 of 3), and the crew of a group ---------- */
  function pageCrew(gid) {
    const w = ws(), isNew = !gid, g = isNew ? null : SW.groupById(w, gid);
    if (!isNew && !g) return gonePage("This group isn’t here");
    const key = isNew ? K.nw : K.crew(gid);
    const d = draft(key, () => isNew ? makeNew() : makeCrew(g));
    if (isNew && (!T(d.name) || !d.storeIds.length)) { setTimeout(() => SW.go("groups/new", "replace"), 0); return loadingPage("Choose drivers", "groups/new"); }
    if (isNew && !d.crew) {   /* the first time: the drivers the tracker has at the chosen stores */
      const at = new Set(d.storeIds);
      d.crew = SW.crewSort(w, eligible().filter(x => at.has(x.storeId)).map(x => x.id), d.storeIds, d.starts);
      d.crewOrder = crewOrder(d.crew, d.storeIds, d.starts); keep();
    }
    const e = d.err || {}, all = eligible();
    const order = withNew(d.crewOrder || [], all.map(x => x.id)).filter(id => all.some(x => x.id === id));
    const chosen = d.crew.filter(id => all.some(x => x.id === id));
    const names = {}; all.forEach(x => { const k = T(x.name).toLowerCase(); names[k] = (names[k] || 0) + 1; });
    const inOther = id => SW.groupsOf(w).filter(x => x.id !== d.gid && (x.crew || []).indexOf(id) >= 0).map(x => x.name);
    const q = T(d.q);
    const rows = order.map(id => {
      const x = driverOf(id), hid = !matches(x, q);
      const twin = names[T(x.name).toLowerCase()] > 1, other = inOther(id);
      /* a second line only when it helps: two drivers with one name, someone hired but not running yet, or in another crew too */
      const twinBits = twin ? [storeOf(x.storeId) ? SW.storeShort(storeOf(x.storeId), w.stores) : "", SW.digits(x.phone).length >= 4 ? "phone ends " + SW.digits(x.phone).slice(-4) : ""].filter(Boolean).join(" · ") : "";
      const second = [twinBits, x.stage === "hired" ? "Hired, not running routes yet" : "", other.length ? (chosen.indexOf(id) >= 0 ? "Also in " : "In ") + list3(other) : ""].filter(Boolean).join(" · ");
      const rid = "dr_" + id.replace(/[^\w-]/g, "_");
      return `<div class="prow"${hid ? " hidden" : ""} data-name="${esc(T(x.name).toLowerCase())}" data-phone="${esc(SW.digits(x.phone))}">
  <input class="ckin" type="checkbox" id="${rid}" data-driver="${esc(id)}"${chosen.indexOf(id) >= 0 ? " checked" : ""}>
  <label class="ckl" for="${rid}">${av(x)}<span class="pn"><span class="nm">${esc(T(x.name) || "No name")}</span>${second ? `<span class="why">${esc(second)}</span>` : ""}</span></label>
  <span class="cbox" aria-hidden="true">${I("check")}</span>
</div>`;
    }).join("");
    const routes = routesOf(d), sp = spare(chosen.length, routes);
    const cap = !chosen.length ? "" : chosen.length < routes ? "Not enough for " + SW.plural(routes, "store route") + ": add " + SW.plural(routes - chosen.length, "more driver") + "."
      : sp ? "Enough for " + SW.plural(routes, "store route") + " and " + SW.plural(sp, "backup") + " per day." : "Enough for " + SW.plural(routes, "store route") + ", with no backups.";
    const sub = isNew ? T(d.name) + " / Step 2 of 3" : g.name + " / Crew";
    const body = `<label class="search" style="margin-top:17px"><span class="sr-only">Find a tracker driver</span>${I("search")}<input class="in" id="crewq" type="search" value="${esc(d.q || "")}" placeholder="Find a tracker driver" autocomplete="off" spellcheck="false" enterkeyhint="search"></label>
${sec(SW.plural(chosen.length, "driver") + " selected", chosen.length ? `<button class="link" type="button" data-g="clear-crew">Clear selection</button>` : "", "margin-top:25.68px")}
${all.length ? `<div class="card plist" style="margin-top:12.32px">${rows}<p class="nomatch"${order.some(id => matches(driverOf(id), q)) ? " hidden" : ""}>No driver matches “${esc(d.q || "")}”.</p></div>`
  : `<div class="card pad empty-card" style="margin-top:12.32px"><p>No hired drivers in the tracker yet. Add them there, then come back.</p><a class="textbtn" href="${esc(SW.TRACKER_URL)}#drivers" target="_blank" rel="noopener">Open Drivers in the tracker</a></div>`}
${ferr("crew_e", e.crew)}
${cap ? `<p class="helper cap${chosen.length < routes ? " warn" : ""}" aria-live="polite">${esc(cap)}</p>` : ""}`;
    return SW.frame({ active: "groups", top: { title: "Choose drivers", sub, back: isNew ? "groups/new" : "groups/" + gid, draft: isNew ? "" : key, tile: { act: "find", icon: "search", label: "Find a driver" } },
      body, action: isNew ? btn("to-backups", "people", "Review standby rules") : btn("review-crew", "people", "Review crew changes") });
  }

  /* ---------- Screen 24: shared backups (step 3 of 3), and a group's backup settings ---------- */
  function pageBackups(gid) {
    const w = ws(), isNew = !gid, g = isNew ? null : SW.groupById(w, gid);
    if (!isNew && !g) return gonePage("This group isn’t here");
    const key = isNew ? K.nw : K.backups(gid);
    const d = draft(key, () => isNew ? makeNew() : makeBackups(g));
    if (isNew && (!T(d.name) || !d.storeIds.length || !d.crew)) { setTimeout(() => SW.go("groups/new", "replace"), 0); return loadingPage("Shared backups", "groups/new"); }
    const e = d.err || {};
    const info = isNew ? null : SW.groupInfo(w, g);
    const nStores = isNew ? d.storeIds.filter(storeOf).length : info.stores.length;
    const crewN = isNew ? d.crew.filter(id => SW.crewable(driverOf(id))).length : info.crew.length;
    const routes = routesOf(d), free = spare(crewN, routes), per = isNew ? perDayOf(d) : d.perDay;
    const s = SW.amount(d.standby), cost = !per ? "$0" : s == null || isNaN(s) ? "—" : SW.moneyShort(Math.round(per * s * 100) / 100);
    const most = Math.max(free, per, 0), choices = []; for (let i = 0; i <= Math.min(most, 20); i++) choices.push([i, perText(i)]);
    const name = isNew ? T(d.name) : g.name;
    /* (batch 8) the owner changes everything here; a dispatcher with "Change automation rules" changes the backups and the time to accept;
       standby pay shows only with "See pay, revenue or costs", and only the owner changes it */
    const owner = isNew || owns(), money = owner || SW.can("money"), rules = owner || (SW.can("rules") && !SW.preview.on);
    const roCtl = text => `<span class="ctl ro"><span class="sv">${esc(text)}</span></span>`;
    const body = `${owner ? "" : `<div style="margin-top:17px">${rules ? ui0.notice("blue", "shield", "You can change these rules", money ? "Standby pay is the owner’s to change." : "Pay stays with the owner.") : SW.viewOnly("rules")}</div>`}<div style="margin-top:17px">${strip([{ v: String(nStores), l: nStores === 1 ? "Store" : "Stores" }, { v: String(per), l: per === 1 ? "Backup" : "Backups", tone: "violet" }].concat(money ? [{ v: cost, l: "Daily cost", tone: "green", id: "dcost" }] : []))}</div>
<div class="fgrid${per && money ? "" : " one"}" style="margin-top:20.45px">
  <label class="fld"><span class="fl">Backups per day</span>${rules ? select("bper", 'data-d="perDay"', "Backups per day", perText(per), opts(choices, per), { desc: per > free ? "bper_n" : "" }) : roCtl(perText(per))}</label>
  ${!per || !money ? "" : !owner ? `<div class="fld"><span class="fl">Standby each</span>${roCtl(s == null || isNaN(s) ? "Not set" : SW.money(s))}</div>` : `<label class="fld"><span class="fl">Standby each</span><span class="ctl txt${e.standby ? " bad" : ""}"><input class="in" id="bpay" data-d="standby" type="text" inputmode="decimal" value="${esc(s == null || isNaN(s) || (document.activeElement && document.activeElement.id === "bpay") ? d.standby : "$" + s.toFixed(2))}" placeholder="$0.00" autocomplete="off"${e.standby ? ' aria-invalid="true" aria-describedby="bpay_e"' : ""}>${I("cash")}</span></label>`}
</div>
${per > free ? `<span class="fnote warn" id="bper_n">${esc(SW.plural(crewN, "driver") + " for " + SW.plural(routes, "route") + " leaves " + (free ? free + " free" : "nobody free") + " for backup. Add drivers to the crew first.")}</span>` : ""}${ferr("bpay_e", e.standby)}
${sec("When a driver is out", "", "margin-top:" + (per > free || e.standby ? 22 : 25.41) + "px")}
${!per ? `<div class="card" style="margin-top:12.32px"><div class="lrow l64"><span class="itile tint-amber">${I("alert")}</span><span class="txt"><span class="t1" style="display:block">The truck stays open</span><span class="t2" style="display:block">The Morning board flags it right away.</span></span></div></div>` : `<div class="card" style="margin-top:12.32px">
  <button class="lrow l64" type="button" data-g="rule-rank"><span class="itile tint-blue">${I("nav")}</span><span class="txt"><span class="t1" style="display:block">Closest eligible driver</span><span class="t2" style="display:block">Must reach the store before start.</span></span>${I("right", "go")}</button>
  ${rules ? `<button class="lrow l64" type="button" data-g="reply"><span class="itile tint-blue">${I("clock")}</span><span class="txt"><span class="t1" style="display:block">${esc(minutes(d.reply) + " to accept")}</span><span class="t2" style="display:block">Then offer to the next driver.</span></span>${I("right", "go")}</button>`
    : `<div class="lrow l64"><span class="itile tint-blue">${I("clock")}</span><span class="txt"><span class="t1" style="display:block">${esc(minutes(d.reply) + " to accept")}</span><span class="t2" style="display:block">Then offer to the next driver.</span></span></div>`}
  <button class="lrow l64" type="button" data-g="rule-reserve"><span class="itile tint-green">${I("shield")}</span><span class="txt"><span class="t1" style="display:block">Reserve one slot at a time</span><span class="t2" style="display:block">Never send a driver to two stores.</span></span>${I("right", "go")}</button>
</div>
${!money ? "" : `<div class="notice green" style="margin-top:17px">${I("cash")}<div class="nt"><div class="n1">Keep standby when activated</div><div class="n2">${esc("Pay the " + (s == null || isNaN(s) ? "standby" : SW.moneyShort(s)) + " guarantee plus route pay and eligible extra stops.")}</div></div></div>`}`}`;
    return SW.frame({ active: "groups", top: { title: "Shared backups", sub: name + " / " + (isNew ? "Step 3 of 3" : SW.mainTpl(w, g) ? SW.mainTpl(w, g).name + " template" : "All " + SW.plural(nStores, "store")),
      back: isNew ? "groups/new/crew" : "groups/" + gid, draft: isNew ? "" : key, tile: { href: isNew ? "#/groups/new/crew" : "#/groups/" + gid + "/crew", icon: "people", label: "See the crew" } },
      body, action: rules ? btn(isNew ? "review-new" : "review-backups", "check", "Review settings") : "" });
  }

  /* ---------- Screen 22: a group ---------- */
  /* one row a template: its days (the usual one first), then a date override still to come */
  function tplRows(w, g) {
    const week = SW.weekOf(g), main = SW.mainTpl(w, g), used = [];
    week.forEach((id, i) => { if (!id) return; const t = SW.tplById(w, id); if (!t) return; let u = used.find(x => x.t.id === id); if (!u) used.push(u = { t, days: [] }); u.days.push(i); });
    used.sort((a, b) => (b.t === main) - (a.t === main) || a.days[0] - b.days[0]);
    const off = week.map((id, i) => (!id || !SW.tplById(w, id) ? i : -1)).filter(i => i >= 0);
    const today = SW.todayIn(g.tz);
    const rows = used.map((u, k) => {
      const look = SW.tplLook(u.t), days = u.days.length === 1 ? SW.DAYS_LONG[u.days[0]] + " schedule" : SW.dayList(u.days);
      const t2 = (u.t === main ? "Default template · " : "") + days + (k === used.length - 1 && off.length ? " · " + SW.dayList(off) + " off" : "");
      return SW.lrow({ href: "#/more/templates/" + u.t.id, tint: "tint-" + look.tint, icon: look.icon, t1: u.t.name, t2, cls: "l61" });
    });
    SW.overridesOf(g).filter(o => o.to >= today).sort((a, b) => a.from < b.from ? -1 : 1).forEach(o => {
      const t = SW.tplById(w, o.tid);
      rows.push(SW.lrow({ href: "#/more/templates/" + (o.tid || "off") + "/dates/" + g.id + "/" + o.id, tint: "tint-amber", icon: "flag", t1: t ? t.name : "Off", t2: SW.rangeText(o.from, o.to) + " · Date override", cls: "l61" }));
    });
    if (!rows.length) rows.push(SW.lrow({ href: "#/groups/" + g.id + "/edit", tint: "tint-gray", icon: "layers", t1: "No template yet", t2: "Pick each day’s template in Edit group", cls: "l61" }));
    return rows.join("");
  }
  function newNote(w, g) {
    const fresh = newAtStores(w, g); if (!fresh.length) return "";
    const names = fresh.map(d => T(d.name) || "A driver"), stores = [...new Set(fresh.map(d => SW.storeShort(storeOf(d.storeId), w.stores)))];
    return notice("amber", "people", fresh.length === 1 ? names[0] + " isn’t in the crew" : SW.plural(fresh.length, "driver") + " aren’t in the crew",
      (fresh.length === 1 ? "At " : list3(names) + " are at ") + list3(stores) + " in the tracker.",
      `<div class="nacts"><button class="textbtn left" type="button" data-g="crew-review">Review drivers</button><button class="textbtn left" type="button" data-g="crew-leave"${leaving === g.id ? " disabled" : ""}>Leave out</button></div>`);
  }
  /* the group's doc with some drivers added to the crew, and all of them remembered so they aren't flagged again */
  const seenWrite = (g, add, seen) => ({ coll: "dispatchGroups", id: g.id, v: g.v | 0, data: Object.assign(gFields(g), add.length ? { crew: union(g.crew, add) } : {}, { seen: union(g.seen, seen) }) });
  /* Review drivers: ticked drivers join the crew, the rest are left out. Drivers not running routes yet start unticked */
  function reviewSheet(gid) {
    const w = ws(), g = SW.groupById(w, gid); if (!g) return;
    const fresh = newAtStores(w, g); if (!fresh.length) return;
    let busy = false, last = null;
    const rows = fresh.map(d => { const rid = "nw_" + d.id.replace(/[^\w-]/g, "_"), t = (w.trucks || []).find(x => x.id === d.truckId);
      return `<div class="prow"><input class="ckin" type="checkbox" id="${rid}" data-nw="${esc(d.id)}" data-first="${esc(SW.first(d.name) || "them")}"${d.stage === "hired" ? "" : " checked"}><label class="ckl" for="${rid}">${av(d)}<span class="pn"><span class="nm">${esc(T(d.name) || "No name")}</span><span class="why">${esc([SW.storeShort(storeOf(d.storeId), w.stores), t ? "Truck " + T(t.unit) : "", d.stage === "hired" ? "Hired, not running routes yet" : ""].filter(Boolean).join(" · "))}</span></span></label><span class="cbox" aria-hidden="true">${I("check")}</span></div>`; }).join("");
    SW.sheet.open({ title: "Review drivers", desc: "Ticked drivers join " + g.name + "’s crew. The rest are left out and won’t be flagged again. You can still add them on the Crew page.",
      body: `<div class="card">${rows}</div>`,
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="go" id="nwgo">${esc(labelFor(fresh.filter(d => d.stage !== "hired").map(d => SW.first(d.name) || "them"), fresh.filter(d => d.stage === "hired").map(d => SW.first(d.name) || "them")))}</button>`,
      onAct: (act, btn) => {
        if (act !== "go" || busy) return;
        const boxes = [...document.querySelectorAll("#sheet [data-nw]")], all = boxes.map(x => x.dataset.nw), picked = boxes.filter(x => x.checked).map(x => x.dataset.nw);
        const g2 = SW.groupById(ws(), gid); if (!g2) { SW.sheet.close(); return; }
        if (!last || !same(last.picked, picked)) last = { picked, mark: SW.newId("m"), writes: [seenWrite(g2, picked, all)] };
        busy = true; btn.disabled = true; btn.classList.add("busy"); say("");
        SW.data.commit(last.writes, last.mark).then(() => {
          busy = false; SW.sheet.close();
          const name = id => T((driverOf(id) || {}).name), add = picked.map(name).filter(Boolean), out = all.filter(id => picked.indexOf(id) < 0).map(name).filter(Boolean);
          const msg = [add.length ? list3(add) + (add.length === 1 ? " is" : " are") + " in the crew" : "", out.length ? list3(out) + " left out" : ""].filter(Boolean).join(". ");
          SW.toast(msg); SW.say(msg);
        }, err => {
          busy = false; btn.disabled = false; btn.classList.remove("busy");
          SW.fail("crew from the tracker", err);
          if (err && err.code === "stale") last = null;
          say(err && err.code === "stale" ? "The crew was changed on another phone. Close this and look again." : WHY[(err && err.code) || ""] || "Couldn’t save. Try again.");
        });
        function say(m) { const a = document.querySelector("#sheet .sha"); if (!a) return; let p = a.querySelector(".sherr"); if (!m) { if (p) p.remove(); return; } if (!p) { p = document.createElement("p"); p.className = "sherr"; p.setAttribute("role", "alert"); a.appendChild(p); } p.textContent = m; }
      } });
  }
  /* the button says what will happen: "Add Kim", "Add 1, leave out 1", "Leave out 2" */
  const labelFor = (on, off) => { if (on.length && off.length) return "Add " + on.length + ", leave out " + off.length; const l = on.length ? on : off; return (on.length ? "Add " : "Leave out ") + (l.length === 1 ? l[0] : l.length); };
  function reviewLabel() {
    const boxes = [...document.querySelectorAll("#sheet [data-nw]")];
    return labelFor(boxes.filter(x => x.checked).map(x => x.dataset.first), boxes.filter(x => !x.checked).map(x => x.dataset.first));
  }
  document.addEventListener("change", e => { if (e.target.matches && e.target.matches("#sheet [data-nw]")) { const b = document.getElementById("nwgo"); if (b) b.textContent = reviewLabel(); } });
  /* Leave out: one tap, remembered with the group (on every phone, every day), with Undo */
  let leaving = "";
  function leaveOut(gid) {
    const w = ws(), g = SW.groupById(w, gid); if (!g || leaving) return;
    const fresh = newAtStores(w, g); if (!fresh.length) return;
    const ids = fresh.map(d => d.id), who = list3(fresh.map(d => T(d.name) || "A driver"));
    leaving = gid; SW.set({});
    SW.data.commit([seenWrite(g, [], ids)], SW.newId("m")).then(() => {
      leaving = ""; SW.set({}); SW.say(who + " left out");
      SW.toast(who + " left out", { label: "Undo", run: () => {
        const g2 = SW.groupById(ws(), gid); if (!g2) return;
        SW.data.commit([{ coll: "dispatchGroups", id: g2.id, v: g2.v | 0, data: Object.assign(gFields(g2), { seen: (g2.seen || []).filter(id => ids.indexOf(id) < 0) }) }], SW.newId("m"))
          .then(() => SW.say("Flagged again"), err => SW.fail("undo leave out", err, "Couldn’t undo. Try again."));
      } });
    }, err => { leaving = ""; SW.set({}); SW.fail("leave out", err, err && err.code === "stale" ? "The crew was changed on another phone. Look again." : "Couldn’t save. Try again."); });
  }
  function pageGroup(gid) {
    const w = ws(), g = SW.groupById(w, gid);
    if (!g) return gonePage("This group isn’t here");
    const info = SW.groupInfo(w, g), owner = owns();
    const rows = info.stores.map(x => `<${owner ? `a class="strow" href="#/groups/${esc(g.id)}/store/${esc(x.id)}"` : `div class="strow"`}>
  <span class="nm">${esc(SW.storeShort(x.s, w.stores))}</span><span class="tk">${esc(SW.plural(x.trucks, "truck"))}</span>
  <span class="tm${SW.mins(x.start) == null ? " need" : ""}">${esc(SW.mins(x.start) == null ? (owner ? "Set start" : "No start time") : SW.clock(x.start))}</span>${owner ? I("right", "go") : ""}</${owner ? "a" : "div"}>`).join("");
    /* the faces that fit on this phone, then how many more */
    const room = Math.max(3, Math.floor((Math.min(innerWidth, 600) - 32 - 8 - 17 - 82 - 2) / 34));
    const shown = info.crew.length > room ? info.crew.slice(0, room - 1) : info.crew;
    const short = info.crew.length < info.routes;
    const notes = owner ? [
      info.gone.length ? notice("amber", "alert", SW.plural(info.gone.length, "store") + " left the tracker", "Edit the group to take " + (info.gone.length === 1 ? "it" : "them") + " off.") : "",
      info.left.length ? notice("amber", "alert", list3(info.left.map(x => T(x.name) || "A driver")) + (info.left.length === 1 ? " is" : " are") + " no longer hired in the tracker", "Manage the crew to take them off.") : "",
      newNote(w, g)
    ].filter(Boolean).join("") : "";
    const crewTag = owner ? `a class="card crew" style="margin-top:11.32px" href="#/groups/${esc(g.id)}/crew"` : `div class="card crew" style="margin-top:11.32px" role="group"`;
    const body = `${notes ? `<div class="stack" style="margin-top:19px">${notes}</div>` : ""}
<div class="card" style="margin-top:${notes ? 14 : 19}px">${tplRows(w, g)}</div>
${sec("Stores and start times", owner ? `<a class="link" href="#/groups/${esc(g.id)}/edit">Edit</a>` : "", "margin-top:19.68px")}
<div class="card" style="margin-top:12.32px">${rows || `<div class="pad empty-card"><p>No stores in this group.</p></div>`}</div>
${sec("Shared crew", owner ? `<a class="link" href="#/groups/${esc(g.id)}/crew">Manage</a>` : "", "margin-top:21.68px")}
<${crewTag} aria-label="${esc(SW.plural(info.crew.length, "driver") + ": " + info.crew.map(x => T(x.name)).join(", "))}">
  <span class="avs">${shown.map(x => av(x)).join("")}${info.crew.length > shown.length ? `<span class="av more" aria-hidden="true">+${info.crew.length - shown.length}</span>` : ""}</span>
  <span class="ct"><span class="c1">${esc(SW.plural(info.crew.length, "driver"))}</span><span class="c2${short ? " warn" : ""}">${esc(short ? "Needs " + SW.plural(info.routes - info.crew.length, "more") : info.backups ? SW.plural(info.backups, "backup") : "No backups")}</span></span>
</${owner ? "a" : "div"}>${owner ? "" : `<p class="helper" style="margin-top:18px">Only the owner changes a group’s stores, start times, trucks and crew.</p>`}`;
    return SW.frame({ active: "groups", top: { title: g.name, sub: SW.plural(info.stores.length, "store") + " / " + info.tzName + " time", back: "groups",
      tile: owner ? { href: "#/groups/" + g.id + "/edit", icon: "pencil", label: "Edit " + g.name } : null },
      body, action: `<a class="btn primary" href="#/groups/${esc(g.id)}/backups">${I("people")}<span>Backup settings</span></a>` });
  }

  /* ---------- Screen 23: a store's settings ---------- */
  function timingBlock(w, g, sid, start) {
    const t = SW.mainTpl(w, g); if (!t) return "";
    const v = SW.tplLatest(t), times = SW.tplTimes(v, start), at = k => (times.find(x => x.step === k) || {}).at;
    const ok = SW.mins(start) != null, r = v.ready || {};
    const row = (k, time, t1, t2) => SW.tlRow({ href: "#/more/templates/" + t.id + "/step/" + k + "?store=" + sid, time, step: k, t1, t2 });
    const rows = [
      v.confirm ? row("confirm", SW.clockOf(SW.mins(v.confirm.clock) || 1080).replace(":00", ""), "Confirm tomorrow", "The previous evening") : "",
      row("ready", ok ? SW.clockShort(at("ready")) : "−" + r.before + "m", "Readiness check", r.before + " minutes before start"),
      v.arrive ? row("arrive", ok ? SW.clockShort(at("arrive")) : "Start", "At-store check-in", v.arrive.by === "picture" ? "Only if the mileage picture is missing" : "Only if IN is missing") : ""
    ].filter(Boolean).join("");
    return sec("Text timing", `<a class="link" href="#/more/templates/${esc(t.id)}">${esc(t.name)}</a>`, "margin-top:28.5px") + `<div class="card tl t66" style="margin-top:12.32px">${rows}</div>`;
  }
  function pageStore(gid, sid) {
    const w = ws(), g = SW.groupById(w, gid), s = storeOf(sid), c = (w.dstores || {})[sid];
    if (!g) return gonePage("This group isn’t here");
    if (!s || !c || c.group !== gid) return gonePage("This store isn’t in " + g.name, "groups/" + gid);
    const key = K.store(gid, sid), d = draft(key, () => makeStore(g, sid)), e = d.err || {};
    const nm = SW.storeShort(s, w.stores);
    const counts = []; for (let i = 1; i <= Math.max(MAX_TRUCKS, d.trucks); i++) counts.push([i, SW.plural(i, "truck")]);
    /* a truck already set for another slot or store is flagged (a truck can't be in two places at the same start) */
    const elsewhere = id => {
      const out = [];
      Object.keys(w.dstores || {}).forEach(osid => { const o = w.dstores[osid]; if (osid === sid || !o || !o.group || !SW.groupById(w, o.group)) return; if ((o.truckIds || []).slice(0, o.trucks).indexOf(id) >= 0) out.push(storeName(osid)); });
      return out;
    };
    const trucks = (w.trucks || []).slice().sort((a, b) => T(a.unit).localeCompare(T(b.unit), undefined, { numeric: true }));
    const slots = d.truckIds.slice(0, d.trucks).map((id, i) => {
      const t = truckOf(id), dup = id && d.truckIds.slice(0, d.trucks).indexOf(id) !== i, other = id ? elsewhere(id) : [];
      const note = !id ? "" : !t ? "This truck is no longer in the tracker." : dup ? "Truck " + T(t.unit) + " is set twice here." : other.length ? "Truck " + T(t.unit) + " is also set for " + list3(other) + "." : "";
      const label = d.trucks === 1 ? "Default truck" : "Truck " + (i + 1);
      return `<label class="fld"${i ? "" : ' style="margin-top:22.95px"'}><span class="fl">${esc(d.trucks === 1 ? "Default truck" : "Default truck " + (i + 1) + " of " + d.trucks)}</span>
  ${select("tk" + i, `data-slot="${i}"`, label, t ? SW.truckText(t) : id ? "Not in the tracker" : "Choose a truck", `<option value=""${id ? "" : " selected"}>No truck chosen</option>` + opts(trucks.map(k => [k.id, SW.truckText(k)]), id), { icon: "truck", desc: note ? "tk" + i + "_n" : "" })}
  ${note ? `<span class="fnote warn" id="tk${i}_n">${esc(note)}</span>` : ""}</label>`;
    }).join("");
    const body = `<div class="card" style="margin-top:18px">${SW.lrow({ href: SW.TRACKER_URL + "#routes", ext: true, tint: "tint-blue", icon: "link", t1: SW.storeLong(s) || nm, t2: "Linked to the tracker store record", cls: "l70" })}</div>
<div class="fgrid" style="margin-top:22.95px">
  <label class="fld"><span class="fl">Dispatch time</span>${timeCtl("sstart", 'data-d="start"', "Dispatch time", d.start, { err: e.start, desc: e.start ? "sstart_e" : "" })}</label>
  <label class="fld"><span class="fl">Trucks needed</span>${select("strucks", 'data-d="trucks"', "Trucks needed", SW.plural(d.trucks, "truck"), opts(counts, d.trucks))}</label>
</div>${ferr("sstart_e", e.start)}
${slots}${ferr("trucks_e", e.trucks)}
${timingBlock(w, g, sid, d.start)}
<p class="helper" style="margin-top:${SW.mainTpl(w, g) ? 15.92 : 26}px;font-size:12.2px">${esc("Times use the group’s " + SW.tzName(g.tz) + " time zone.")}</p>`;
    return SW.frame({ active: "groups", top: { title: nm, sub: g.name + " / Store settings", back: "groups/" + gid, draft: key,
      tile: { href: SW.TRACKER_URL + "#routes", ext: true, icon: "store", label: "Open " + nm + " in SolidWave Tracker" } },
      body, action: btn("review-store", "check", "Review store changes") });
  }

  /* ---------- the review before a save (the pattern of screen 31) ---------- */
  function pageReview(gid, kind, sid) {
    const w = ws(), isNew = !gid;
    const key = isNew ? K.nw : kind === "store" ? K.store(gid, sid) : kind === "group" ? K.group(gid) : kind === "crew" ? K.crew(gid) : K.backups(gid);
    const g = isNew ? null : SW.groupById(w, gid), d = draft(key);
    const backTo = isNew ? "groups/new/backups" : kind === "store" ? "groups/" + gid + "/store/" + sid : kind === "group" ? "groups/" + gid + "/edit" : "groups/" + gid + "/" + kind;
    if (!d) { setTimeout(() => SW.go(isNew ? "groups/new" : backTo, "replace"), 0); return loadingPage("Review", isNew ? "groups" : "groups/" + gid); }
    if (!isNew && !g) return gonePage("This group isn’t here");
    if (isNew && (!T(d.name) || !d.storeIds.length || !d.crew)) { setTimeout(() => SW.go("groups/new", "replace"), 0); return loadingPage("Review group", "groups/new"); }
    const errs = problems(d), errList = Object.keys(errs).map(k => errs[k]);
    const rows = isNew ? newRows(d) : changes(d);
    const name = isNew ? T(d.name) : g.name;
    /* who it touches, after the change */
    let nStores, nDrivers, nThird, thirdLabel;
    if (isNew || kind === "group") { const after = storesAfter(d); nStores = after.length; nThird = after.reduce((n, x) => n + x.trucks, 0); thirdLabel = nThird === 1 ? "Truck" : "Trucks"; }
    else { const info = SW.groupInfo(w, g); nStores = info.stores.length; nThird = info.routes; thirdLabel = nThird === 1 ? "Truck" : "Trucks";
      if (kind === "store") { nStores = 1; nThird = d.trucks; thirdLabel = d.trucks === 1 ? "Truck" : "Trucks"; } }
    nDrivers = isNew || kind === "crew" ? d.crew.filter(id => SW.crewable(driverOf(id))).length : SW.groupInfo(w, g).crew.length;
    if (kind === "backups") { nThird = d.perDay; thirdLabel = d.perDay === 1 ? "Backup" : "Backups"; }
    const se = d.saveErr || null, none = !isNew && !rows.length;
    const top = se && se.stale ? notice("amber", "alert", "Changed on another phone", se.stale + " Start over to see the latest.", `<button class="textbtn left" type="button" data-g="start-over">Start over</button>`)
      : se && se.msg ? notice("red", "alert", "Not saved", se.msg)
      : errList.length ? notice("red", "alert", "Fix this first", errList[0])
      : none ? notice("gray", "check", "Nothing has changed", "Go back to make a change.")
      : notice("green", "okc", isNew ? "Ready to create " + name : "Ready to save", "Nothing is texted to drivers, and the tracker isn’t changed.");
    const warn = isNew || kind === "crew" || kind === "backups" ? capWarn(d, nDrivers) : "";
    const body = `<div style="margin-top:17px">${top}</div>
${warn ? `<div style="margin-top:12px">${warn}</div>` : ""}
${sec("Who this affects", "", "margin-top:24.68px")}
<div style="margin-top:12.32px">${strip([{ v: String(nStores), l: nStores === 1 ? "Store" : "Stores" }, { v: String(nDrivers), l: nDrivers === 1 ? "Driver" : "Drivers" }, { v: String(nThird), l: thirdLabel }])}</div>
${rows.length ? sec(isNew ? "What’s set up" : "Changes", "", "margin-top:26.68px") + `<div class="card" style="margin-top:13.32px">${rows.map(r => r.href
      ? SW.lrow({ href: r.href, tint: r.tone ? "tint-amber" : "tint-blue", icon: r.icon, t1: r.t1, t2: r.t2, cls: "l66" })
      : SW.lrow({ tint: "tint-blue", icon: r.icon, t1: r.t1, t2: r.t2, cls: "l66" })).join("")}</div>` : ""}
<p class="helper" style="margin-top:${rows.length ? 30.92 : 24}px">${esc(isNew ? "You can change any of this later from the group’s page." : "Saved changes show on " + name + "’s page right away.")}</p>`;
    const commitLabel = isNew ? "Create group" : "Save changes";
    const can = !errList.length && !none && !(se && se.stale);
    return SW.frame({ active: "groups", top: { title: isNew ? "Review group" : "Review changes", sub: name + " / " + (isNew ? "New group" : kind === "store" ? storeName(sid) : kind === "group" ? "Group details" : kind === "crew" ? "Crew" : "Shared backups"), back: backTo },
      body, action: `<div class="btn-row"><button class="btn second h48" type="button" data-back="${esc(backTo)}">Edit</button><button class="btn primary h48${saving ? " busy" : ""}" type="button" data-g="save" data-key="${esc(key)}"${can ? "" : " disabled"}${saving ? ' aria-busy="true"' : ""}>${esc(commitLabel)}</button></div>` });
  }
  function newRows(d) {
    const after = storesAfter(d), need = after.filter(x => SW.mins(x.start) == null).length;
    const trucks = after.reduce((a, x) => a.concat(x.truckIds.slice(0, x.trucks)), []);
    const crew = d.crew.filter(id => SW.crewable(driverOf(id))), per = perDayOf(d), s = SW.amount(d.standby);
    return [
      { icon: "store", t1: SW.plural(after.length, "store"), t2: need ? (need === after.length ? "No start times yet" : SW.plural(need, "start time") + " still to set") + " · " + SW.tzName(d.tz) + " time"
        : "Start " + SW.clockRange(after.map(x => x.start)) + " · " + SW.tzName(d.tz) + " time", href: "#/groups/new", tone: need ? "amber" : "" },
      { icon: "truck", t1: SW.plural(after.reduce((n, x) => n + x.trucks, 0), "truck") + " a day", t2: trucks.filter(Boolean).length ? "Default trucks " + truckList(trucks) : "Default trucks still to choose", href: "#/groups/new" },
      { icon: "people", t1: SW.plural(crew.length, "driver"), t2: list3(crew.map(id => T(driverOf(id).name))), href: "#/groups/new/crew" },
      { icon: "layers", t1: d.tpl === IMPORT ? "Weekdays template" : SW.tplById(ws(), d.tpl) ? SW.tplById(ws(), d.tpl).name + " template" : "No template yet", t2: d.tpl === IMPORT ? "Made from your Driver texts · Mon–Sat" : SW.tplById(ws(), d.tpl) ? "Mon–Sat · Sun off" : "No texts until a template is picked", href: "#/groups/new", tone: d.tpl ? "" : "amber" },
      { icon: "shield", t1: per ? SW.plural(per, "backup") + " a day" : "No backups", t2: per ? [s == null || isNaN(s) ? "Standby pay not set" : SW.money(s) + " standby each", minutes(d.reply) + " to accept"].join(" · ") : "When a driver is out, the truck stays open.", href: "#/groups/new/backups" }
    ];
  }
  function capWarn(d, crewN) {
    const routes = routesOf(d), per = d.kind === "new" ? perDayOf(d) : d.kind === "backups" ? d.perDay : (SW.groupById(ws(), d.gid) || { backups: {} }).backups.perDay | 0;
    if (crewN < routes) return notice("amber", "alert", "Not enough drivers", SW.plural(crewN, "driver") + " for " + SW.plural(routes, "route") + ". Some trucks would have no driver.");
    if (per > crewN - routes) return notice("amber", "alert", "Not enough for the backups", SW.plural(per, "backup") + " a day, but only " + (crewN - routes ? crewN - routes : "nobody") + " left after the routes.");
    return "";
  }

  /* ---------- where each Groups address goes ---------- */
  /* just saved or deleted, on the way to the page that shows it: the page being left isn't drawn again in the meantime */
  let moving = false;
  addEventListener("hashchange", () => { if (moving) { moving = false; SW.set({}); } });
  const leaveTo = (fn) => { moving = true; fn(); setTimeout(() => { if (moving) { moving = false; SW.set({}); } }, 1500); };
  SW.groupsView = r => {
    const w = ws();
    if (moving) return ["groups/moving", () => loadingPage("Groups", "groups")];
    if (!w.dready || w.dfail) return ["groups", SW.pages.groups];
    const [, a, b, c, d2] = r;
    if (!a) return ["groups", SW.pages.groups];
    /* (batch 8) setting up groups, stores, start times, trucks and crews is the owner's; a dispatcher with "Change automation rules"
       may change a group's backups (and review that change) */
    if (!owns() && (a === "new" || (b && b !== "backups" && !(b === "review" && c === "backups" && SW.can("rules") && !SW.preview.on))))
      return ["groups/owner", () => SW.frame({ active: "groups", top: { title: (SW.groupById(w, a) || {}).name || "Groups", sub: (w.company || "Your company") + " / " + SW.roleWord(), back: SW.groupById(w, a) ? "groups/" + a : "groups" },
        body: `<div class="empty">${I("lock", "big")}<h2>Only the owner changes this</h2><p>${esc("Setting up a group, its stores, start times, trucks and crew is the owner’s.")}</p><a class="btn second h48" href="#/groups${SW.groupById(w, a) ? "/" + esc(a) : ""}">${esc(SW.groupById(w, a) ? "Back to " + SW.groupById(w, a).name : "Go to Groups")}</a></div>` })];
    if (a === "new") {
      if (!b) return ["groups/new", () => pageGroupForm("")];
      if (b === "crew") return ["groups/new/crew", () => pageCrew("")];
      if (b === "backups") return ["groups/new/backups", () => pageBackups("")];
      if (b === "review") return ["groups/new/review", () => pageReview("", "new")];
    }
    if (!b) return ["groups/g", () => pageGroup(a)];
    if (b === "edit") return ["groups/g/edit", () => pageGroupForm(a)];
    if (b === "store" && c) return ["groups/g/store", () => pageStore(a, c)];
    if (b === "crew") return ["groups/g/crew", () => pageCrew(a)];
    if (b === "backups") return ["groups/g/backups", () => pageBackups(a)];
    if (b === "review" && c) return ["groups/g/review/" + c, () => pageReview(a, c, d2)];
    return ["groups", SW.pages.groups];
  };
  SW.pageTitle = key => key.indexOf("groups") === 0 ? (({ "groups/new": "New group", "groups/new/crew": "Choose drivers", "groups/new/backups": "Shared backups",
    "groups/new/review": "Review group", "groups/g/edit": "Edit group", "groups/g/crew": "Crew", "groups/g/backups": "Shared backups", "groups/g/store": "Store settings" })[key]
    || (key.indexOf("groups/g/review") === 0 ? "Review changes" : key === "groups/g" ? ((SW.groupById(ws(), SW.route()[1]) || {}).name || "Group") : "Groups")) : "";

  /* ---------- leaving with something unsaved asks first ---------- */
  const keyName = key => { const p = key.split(":"); return p[0] === "store" ? storeName(p[2]) : p[0] === "new" ? "" : (SW.groupById(ws(), p[1]) || {}).name || ""; };
  /* the two fixed rules for an open truck (CORE.md: eligibility first, never an arrival time from location data the app doesn't have) */
  function ruleSheet(which) {
    const R = {
      rank: ["Closest eligible driver", "Must reach the store before start.", [
        "Only a free backup is offered an open truck: one who isn’t on another truck, isn’t waiting on another offer and hasn’t turned this truck down.",
        "The morning board says why anyone is left out.",
        "Arrival times need the drivers’ locations, which Dispatch doesn’t have yet, so it never guesses a drive time."]],
      reserve: ["Reserve one slot at a time", "Never send a driver to two stores.", [
        "While a backup has an offer waiting, no other truck can offer them a route.",
        "The truck stays open until their YES is matched to the offer. The first YES gets it.",
        "A late YES goes to review. It can’t take a truck someone else accepted."]]
    }[which];
    SW.sheet.open({ title: R[0], desc: R[1], body: `<ul class="rulelist">${R[2].map(x => `<li>${esc(x)}</li>`).join("")}</ul>`,
      actions: `<button class="btn second h48" type="button" data-sheet="close" data-first style="flex:1 1 auto">Close</button>` });
  }
  SW.leaving = (key, parent) => {
    const d = draft(key);
    if (!d || !hasChanges(d)) { drop(key); SW.back(parent); return; }
    const kd = KINDS[d.kind] || {};
    const what = kd.what ? kd.what(d) : key === K.nw ? "this new group" : key.indexOf("store:") === 0 ? "your changes to " + keyName(key) : "your changes";
    SW.sheet.open({ title: kd.discard ? kd.discard(d) : key === K.nw ? "Discard this new group?" : "Discard changes?", desc: "Nothing is saved yet. Discarding drops " + what + ".",
      actions: `<button class="btn second h48" type="button" data-sheet="close" data-first>Keep editing</button><button class="btn danger h48" type="button" data-sheet-act="discard">Discard</button>`,
      onAct: act => { if (act === "discard") { SW.sheet.close(true); drop(key); SW.back(parent); } } });
  };

  /* ---------- taps and typing on these pages ---------- */
  const here = () => SW.route();
  const curKey = () => {
    const [, a, b, c] = here();
    if (a === "new") return K.nw;
    if (b === "edit") return K.group(a);
    if (b === "store") return K.store(a, c);
    if (b === "crew") return K.crew(a);
    if (b === "backups") return K.backups(a);
    return "";
  };
  const go = (path, how) => SW.go(path, how);
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-g]");
    if (!b || !document.getElementById("app").contains(b)) return;
    const act = b.dataset.g, r = here(), gid = r[1] === "new" ? "" : r[1];
    if (act === "find") { const q = document.getElementById("crewq"); if (q) { q.focus(); q.select(); } return; }
    if (act === "to-crew" || act === "review-group") {
      const d = draft(curKey()); if (!d) return;
      const errs = problems(d); delete errs.crew;
      d.err = errs; keep();
      if (Object.keys(errs).length) { SW.set({}); const f = document.querySelector(errs.name ? "#gname" : "#stores input:not([disabled])"); if (f) f.focus(); SW.say(errs.name || errs.stores); return; }
      go(act === "to-crew" ? "groups/new/crew" : "groups/" + gid + "/review/group");
      return;
    }
    if (act === "to-backups" || act === "review-crew") {
      const d = draft(curKey()); if (!d) return;
      const errs = problems(d), only = errs.crew ? { crew: errs.crew } : {};
      d.err = only; keep();
      if (only.crew) { SW.set({}); SW.say(only.crew); return; }
      go(act === "to-backups" ? "groups/new/backups" : "groups/" + gid + "/review/crew");
      return;
    }
    if (act === "review-new" || act === "review-backups" || act === "review-store") {
      const d = draft(curKey()); if (!d) return;
      readMoney(d);
      const errs = problems(d), only = {};
      ["standby", "start", "trucks"].forEach(k => { if (errs[k]) only[k] = errs[k]; });
      d.err = only; keep();
      if (Object.keys(only).length) { SW.set({}); SW.say(only[Object.keys(only)[0]]); return; }
      go(act === "review-new" ? "groups/new/review" : act === "review-store" ? "groups/" + gid + "/review/store/" + r[3] : "groups/" + gid + "/review/backups");
      return;
    }
    if (act === "clear-crew") { const d = draft(curKey()); if (!d) return; d.crew = []; d.crewTouched = true; keep(); SW.set({}); SW.say("No drivers selected"); return; }
    if (act === "reply") { replySheet(); return; }
    if (act === "rule-rank" || act === "rule-reserve") { ruleSheet(act.slice(5)); return; }
    if (act === "crew-review") { reviewSheet(gid); return; }
    if (act === "crew-leave") { leaveOut(gid); return; }
    if (act === "start-over") { const k = b.closest("main") && document.querySelector("[data-g='save']"); const key = k ? k.dataset.key : ""; if (key) { drop(key); SW.set({}); go(reviewParent(key), "replace"); } return; }
    if (act === "save") {
      const key = b.dataset.key, d = draft(key); if (!d || b.disabled || saving) return;
      const gName = d.kind === "new" ? T(d.name) : (SW.groupById(ws(), d.gid) || {}).name || "";
      const gidAfter = d.kind === "new" ? d.gid : d.gid;
      save(key, () => {
        SW.toast(d.kind === "new" ? gName + " group created" : d.kind === "store" ? storeName(d.sid) + " saved" : "Saved");
        SW.say(d.kind === "new" ? gName + " group created" : "Saved");
        if (d.kind === "new") leaveTo(() => SW.backTo("groups", "groups/" + gidAfter));
        else leaveTo(() => SW.backTo("groups/" + gidAfter));
      });
      return;
    }
    if (act === "delete") { deleteSheet(gid); return; }
  });
  const reviewParent = key => { const p = key.split(":"); return p[0] === "new" ? "groups/new" : p[0] === "store" ? "groups/" + p[1] + "/store/" + p[2] : p[0] === "group" ? "groups/" + p[1] + "/edit" : "groups/" + p[1] + "/" + p[0]; };

  /* ticking a store or a driver, picking from a list */
  document.addEventListener("change", e => {
    const t = e.target; if (!document.getElementById("app").contains(t)) return;
    const key = curKey(); if (!key) return;
    const d = draft(key); if (!d) return;
    if (t.dataset.store) {
      const sid = t.dataset.store, i = d.storeIds.indexOf(sid);
      if (t.checked && i < 0) { d.storeIds.push(sid); if (d.base.starts[sid] == null) d.base.starts[sid] = SW.storeStart(ws(), sid).start; }
      if (!t.checked && i >= 0) d.storeIds.splice(i, 1);
      /* a new group's time zone follows its stores until it's picked */
      if (d.kind === "new" && !d.tzSet) { const z = [...new Set(d.storeIds.map(storeOf).filter(Boolean).map(s => SW.stateTz(s.state)).filter(Boolean))]; if (z.length === 1) d.tz = z[0]; }
      if (d.kind === "new" && !d.crewTouched) d.crew = null;
      if (d.err) { delete d.err.stores; }
      keep(); SW.set({}); return;
    }
    if (t.dataset.start) {
      const sid = t.dataset.start, v = SW.mins(t.value) == null ? "" : t.value.slice(0, 5);
      if (d.base.starts[sid] == null) d.base.starts[sid] = SW.storeStart(ws(), sid).start;
      d.starts[sid] = v;
      if (v && d.storeIds.indexOf(sid) < 0) { d.storeIds.push(sid); if (d.kind === "new" && !d.crewTouched) d.crew = null; }   /* setting a store's start picks it */
      keep(); SW.set({}); return;
    }
    if (t.dataset.driver) {
      const id = t.dataset.driver, i = d.crew.indexOf(id);
      if (t.checked && i < 0) d.crew.push(id);
      if (!t.checked && i >= 0) d.crew.splice(i, 1);
      d.crewTouched = true; if (d.err) delete d.err.crew;
      keep(); SW.set({}); return;
    }
    if (t.dataset.slot != null) { d.truckIds[+t.dataset.slot] = t.value; keep(); SW.set({}); return; }
    if (t.dataset.day != null) { if (!d.week) d.week = ["", "", "", "", "", "", ""]; d.week[+t.dataset.day] = t.value; keep(); SW.set({}); return; }
    const f = t.dataset.d;
    if (f === "tz") { d.tz = t.value; d.tzSet = true; }
    else if (f === "tpl") d.tpl = t.value;
    else if (f === "perDay") d.perDay = +t.value;
    else if (f === "trucks") {
      /* more trucks: the new slots get the store's other tracker trucks; fewer: the choices past the count are kept in case it goes back up */
      d.trucks = Math.max(1, +t.value | 0);
      const pool = SW.storeTrucksFromTracker(ws(), d.sid).filter(id => d.truckIds.indexOf(id) < 0);
      for (let i = 0; i < d.trucks; i++) if (d.truckIds[i] == null) d.truckIds[i] = pool.shift() || "";
    }
    else if (f === "start") { d.start = SW.mins(t.value) == null ? "" : t.value.slice(0, 5); if (d.err) delete d.err.start; }
    else if (f === "standby") { readMoney(d); return; }
    else return;
    keep(); SW.set({});
  });
  /* typing: kept as it's typed, without drawing the page again (the keyboard stays put) */
  document.addEventListener("input", e => {
    const t = e.target; if (!document.getElementById("app").contains(t)) return;
    const key = curKey(); if (!key) return;
    const d = draft(key); if (!d) return;
    if (t.id === "gname") { d.name = t.value; if (d.err && d.err.name) { delete d.err.name; } keep(); return; }
    if (t.id === "crewq") {
      d.q = t.value; keep();
      let any = false;
      document.querySelectorAll(".plist .prow").forEach(row => { const hit = matches({ name: row.dataset.name, phone: row.dataset.phone }, t.value); row.hidden = !hit; if (hit) any = true; });
      const nm = document.querySelector(".plist .nomatch"); if (nm) { nm.hidden = any; nm.textContent = "No driver matches “" + t.value + "”."; }
      return;
    }
    if (t.id === "bpay") {
      d.standby = t.value; keep();
      const per = d.kind === "new" ? perDayOf(d) : d.perDay, n = SW.amount(t.value), el = document.getElementById("dcost");
      if (el) el.textContent = n == null || isNaN(n) ? "—" : SW.moneyShort(Math.round(per * n * 100) / 100);
      return;
    }
    if (t.dataset.start) {   /* a store's start, while the picker turns */
      const box = t.closest(".tpick"), tv = box && box.querySelector(".tv");
      if (tv) { const ok = SW.mins(t.value) != null; tv.textContent = ok ? SW.clock(t.value.slice(0, 5)) : "Set start"; box.classList.toggle("ph", !ok); }
    }
  });
  /* the standby pay reads back as an amount when the box is left */
  function readMoney(d) {
    const el = document.getElementById("bpay"); if (el) d.standby = el.value;
    const n = SW.amount(d.standby);
    if (n != null && !isNaN(n)) { d.standby = n.toFixed(2); if (d.err) delete d.err.standby; }
    keep();
  }
  /* (written into the box itself: drawing the page again here would swallow the tap that left the box) */
  document.addEventListener("focusout", e => {
    if (!e.target || e.target.id !== "bpay") return;
    const d = draft(curKey()); if (!d) return;
    readMoney(d); const n = SW.amount(d.standby); if (n != null && !isNaN(n)) e.target.value = "$" + n.toFixed(2);
  });
  /* a tap on a store's start time opens the phone's time picker (the box itself is see-through over the time) */
  document.addEventListener("click", e => { const t = e.target.closest(".tin, .ctl.sel input[type=time]"); if (t && typeof t.showPicker === "function") { try { t.showPicker(); } catch (err) {} } });

  /* ---------- the sheets ---------- */
  function replySheet() {
    const d = draft(curKey()); if (!d) return;
    SW.sheet.open({ title: "Time to accept", desc: "How long a backup has to accept an offer before it goes to the next driver.",
      body: `<div class="card radios" role="radiogroup" aria-label="Time to accept">${REPLY.concat(REPLY.indexOf(d.reply) < 0 ? [d.reply] : []).sort((a, b) => a - b).map((m, i) =>
        `<button class="rrow" type="button" role="radio" aria-checked="${m === d.reply}" data-sheet-act="${m}"${m === d.reply ? " data-first" : ""}><span>${esc(minutes(m))}</span>${m === d.reply ? I("check") : ""}</button>`).join("")}</div>`,
      onAct: v => { const m = +v; if (m > 0) { d.reply = m; keep(); SW.sheet.close(); SW.set({}); SW.say(minutes(m) + " to accept"); } } });
  }
  let deleting = false;
  function deleteSheet(gid) {
    const w = ws(), g = SW.groupById(w, gid); if (!g) return;
    const info = SW.groupInfo(w, g);
    const draw = msg => `<button class="btn second h48" type="button" data-sheet="close" data-first>Cancel</button><button class="btn danger h48${deleting ? " busy" : ""}" type="button" data-sheet-act="delete">Delete group</button>${msg ? `<p class="sherr" role="alert">${esc(msg)}</p>` : ""}`;
    SW.sheet.open({ title: "Delete " + g.name + "?", desc: SW.plural(info.stores.length, "store") + " keep their start times and trucks, free for another group. The drivers and the tracker aren’t changed, and nothing is texted.",
      actions: draw(""),
      onAct: (act, el) => {
        if (act !== "delete" || deleting) return;
        deleting = true; el.classList.add("busy"); el.setAttribute("aria-busy", "true");
        SW.data.commit(planDelete(SW.groupById(ws(), gid) || g), SW.newId("m")).then(() => {
          deleting = false; SW.sheet.close(true); drop(K.group(gid)); drop(K.crew(gid)); drop(K.backups(gid));
          SW.toast(g.name + " deleted"); SW.say(g.name + " deleted"); leaveTo(() => SW.backTo("groups"));
        }, err => {
          deleting = false; SW.fail("delete group", err);
          const box = document.querySelector("#sheet .sha"); if (box) box.innerHTML = draw(err && err.code === "stale" ? "It was changed on another phone. Close this and look again." : "Couldn’t delete. Check the connection and try again.");
        });
      } });
  }
})(window.SW);
