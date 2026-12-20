/* SolidWave Dispatch: what a group is, worked out from the tracker's records and Dispatch's own settings.
   Nothing here draws or saves; the pages and the saving code use these. */
"use strict";
(function (SW) {
  /* ---------- time zones and states (the same lists the tracker uses) ---------- */
  SW.TZS = [["America/New_York", "Eastern"], ["America/Chicago", "Central"], ["America/Denver", "Mountain"], ["America/Phoenix", "Arizona"],
    ["America/Los_Angeles", "Pacific"], ["America/Anchorage", "Alaska"], ["Pacific/Honolulu", "Hawaii"]];
  const ST_TZ = {};
  [["America/New_York", "CT DE DC FL GA IN KY ME MD MA MI NH NJ NY NC OH PA RI SC VT VA WV"], ["America/Chicago", "AL AR IL IA KS LA MN MS MO NE ND OK SD TN TX WI"],
    ["America/Denver", "CO ID MT NM UT WY"], ["America/Phoenix", "AZ"], ["America/Los_Angeles", "CA NV OR WA"], ["America/Anchorage", "AK"], ["Pacific/Honolulu", "HI"]]
    .forEach(([z, sts]) => sts.split(" ").forEach(s => { ST_TZ[s] = z; }));
  SW.ST_TZ = ST_TZ;
  SW.STATE_NAME = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware",
    DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas",
    KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi",
    MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
    NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina",
    SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia",
    WI: "Wisconsin", WY: "Wyoming" };
  SW.tzName = tz => { const z = SW.TZS.find(x => x[0] === tz); return z ? z[1] : String(tz || "").replace(/^.*\//, "").replace(/_/g, " "); };
  SW.stateTz = st => ST_TZ[String(st || "").trim().toUpperCase()] || "";
  SW.deviceTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { return ""; } };

  /* ---------- clock times ("05:30", a store's start in its group's time zone) ---------- */
  SW.mins = hhmm => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || "")); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
  const parts = hhmm => { const n = SW.mins(hhmm); if (n == null) return null; const h = Math.floor(n / 60), m = n % 60; return { h12: h % 12 || 12, m: String(m).padStart(2, "0"), ap: h < 12 ? "AM" : "PM" }; };
  SW.clock = hhmm => { const p = parts(hhmm); return p ? p.h12 + ":" + p.m + " " + p.ap : ""; };
  /* earliest to latest: "5:00–6:15 AM", or "5:30 AM–6:30 PM" across noon */
  SW.clockRange = list => {
    const ok = list.filter(t => SW.mins(t) != null).sort((a, b) => SW.mins(a) - SW.mins(b));
    if (!ok.length) return "";
    const a = parts(ok[0]), b = parts(ok[ok.length - 1]);
    if (ok[0] === ok[ok.length - 1]) return SW.clock(ok[0]);
    return a.ap === b.ap ? a.h12 + ":" + a.m + "–" + b.h12 + ":" + b.m + " " + b.ap : SW.clock(ok[0]) + "–" + SW.clock(ok[ok.length - 1]);
  };

  /* ---------- money (owner only) ---------- */
  SW.amount = v => { const s = String(v == null ? "" : v).replace(/[$,\s]/g, ""); if (s === "") return null; const n = Number(s); return isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN; };
  SW.money = n => "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  SW.moneyShort = n => "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });

  /* ---------- the tracker's stores, trucks and drivers, as Dispatch names them ---------- */
  const T = s => String(s == null ? "" : s).trim();
  /* a store's short name: its city, with its number when two stores share a city */
  SW.storeShort = (s, all) => {
    if (!s) return "Store";
    const city = T(s.city), num = T(s.num);
    if (!city) return (T(s.retailer) || "Store") + (num ? " #" + num : "");
    const twin = (all || []).some(x => x !== s && x.id !== s.id && T(x.city).toLowerCase() === city.toLowerCase());
    return twin && num ? city + " #" + num : city;
  };
  /* its full name, as the tracker writes it: "Home Depot #3402 · Carthage, MO" */
  SW.storeLong = s => !s ? "" : [(T(s.retailer) ? T(s.retailer) + " " : "") + (T(s.num) ? "#" + T(s.num) : ""), [T(s.city), T(s.state)].filter(Boolean).join(", ")].filter(x => x.trim()).join(" · ");
  const FC_SHORT = { tractor: "Tractor", "tractor-flatbed": "Tractor + trailer", "tractor-moffett": "Tractor + trailer", "straight-flatbed": "Straight truck",
    "straight-moffett": "Straight truck", box: "Box truck", trailer: "Trailer" };
  /* a truck: its number and what it is ("102 · Day cab"), the way the tracker's Today names it */
  SW.truckWhat = t => { const w = T(t.configNote) + " " + T(t.ymm); return /day\s*cab/i.test(w) ? "Day cab" : /sleeper/i.test(w) ? "Sleeper" : FC_SHORT[t.config] || ""; };
  SW.truckText = t => !t ? "" : [T(t.unit) || "Truck", SW.truckWhat(t)].filter(Boolean).join(" · ");
  /* drivers a crew can have: hired or running routes in the tracker (applicants and people who left aren't drivers yet) */
  SW.crewable = d => !!d && (d.stage === "active" || d.stage === "hired");

  /* the same person keeps the same color everywhere (never a sign of how they're doing) */
  SW.TONES = 7;
  SW.tone = id => { let h = 5381; String(id || "").split("").forEach(c => { h = ((h << 5) + h + c.charCodeAt(0)) | 0; }); return Math.abs(h) % SW.TONES; };

  /* ---------- a group: its stores (each with its own start and trucks), its crew, its backups ---------- */
  SW.groupsOf = ws => (ws && Array.isArray(ws.groups) ? ws.groups.slice().sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true, sensitivity: "base" })) : []);
  SW.groupById = (ws, id) => (ws && Array.isArray(ws.groups) ? ws.groups.find(g => g.id === id) || null : null);
  SW.storeSet = (ws, sid) => (ws && ws.dstores && ws.dstores[sid]) || null;
  /* the trucks a store's tracker drivers are in, the first time it's set up */
  SW.storeTrucksFromTracker = (ws, sid) => {
    const seen = {}, out = [];
    (ws.drivers || []).filter(d => d.storeId === sid && SW.crewable(d)).forEach(d => { if (d.truckId && !seen[d.truckId] && (ws.trucks || []).some(t => t.id === d.truckId)) { seen[d.truckId] = 1; out.push(d.truckId); } });
    return out;
  };
  /* a store's dispatch settings, or what it starts with: no start time yet (only the owner knows it), one truck per tracker truck there */
  SW.storeStart = (ws, sid) => {
    const d = SW.storeSet(ws, sid);
    if (d) return { start: d.start || "", trucks: Math.max(1, d.trucks | 0 || 1), truckIds: Array.isArray(d.truckIds) ? d.truckIds.slice() : [] };
    const tk = SW.storeTrucksFromTracker(ws, sid);
    return { start: "", trucks: Math.max(1, tk.length), truckIds: tk };
  };
  SW.groupOfStore = (ws, sid) => { const d = SW.storeSet(ws, sid); return d && d.group && SW.groupById(ws, d.group) ? d.group : ""; };

  /* a crew in the order a dispatcher reads it: the drivers whose truck is at one of the group's stores, by that store's start,
     then the rest (the backups) by name */
  SW.crewSort = (ws, ids, storeIds, starts) => {
    const at = {};
    (storeIds || []).forEach(sid => { at[sid] = SW.mins(starts && starts[sid] != null ? starts[sid] : SW.storeStart(ws, sid).start); });
    const rank = d => d && d.truckId && Object.prototype.hasOwnProperty.call(at, d.storeId) ? (at[d.storeId] == null ? 5000 : at[d.storeId]) : 1e5;
    const drv = id => (ws.drivers || []).find(x => x.id === id);
    return ids.slice().sort((a, b) => { const x = drv(a), y = drv(b); return rank(x) - rank(y) || T(x && x.name).localeCompare(T(y && y.name), undefined, { sensitivity: "base" }); });
  };

  SW.groupInfo = (ws, g) => {
    const stores = [], gone = [];
    Object.keys(ws.dstores || {}).forEach(sid => {
      const d = ws.dstores[sid]; if (!d || d.group !== g.id) return;
      const s = (ws.stores || []).find(x => x.id === sid);
      if (!s) { gone.push(sid); return; }
      stores.push({ s, id: sid, start: d.start || "", trucks: Math.max(1, d.trucks | 0 || 1), truckIds: Array.isArray(d.truckIds) ? d.truckIds : [] });
    });
    /* earliest start first; a store without a start time comes first, since it needs one */
    stores.sort((a, b) => (SW.mins(a.start) == null ? -1 : SW.mins(a.start)) - (SW.mins(b.start) == null ? -1 : SW.mins(b.start)) || SW.storeShort(a.s, ws.stores).localeCompare(SW.storeShort(b.s, ws.stores)));
    const ids = SW.crewSort(ws, Array.isArray(g.crew) ? g.crew : [], stores.map(x => x.id));
    const crew = [], left = [];
    ids.forEach(id => { const d = (ws.drivers || []).find(x => x.id === id); if (d && SW.crewable(d)) crew.push(d); else left.push(d || { id, name: "" }); });
    const routes = stores.reduce((n, x) => n + x.trucks, 0);
    const b = g.backups || {};
    const states = [...new Set(stores.map(x => T(x.s.state).toUpperCase()).filter(Boolean))].map(k => SW.STATE_NAME[k] || k);
    return {
      stores, gone, crew, left, routes,
      backups: Math.max(0, b.perDay | 0), reply: b.reply | 0 || 0,
      needStart: stores.filter(x => SW.mins(x.start) == null).length,
      window: SW.clockRange(stores.map(x => x.start)),
      place: states.join(", "), tz: g.tz, tzName: SW.tzName(g.tz)
    };
  };

  /* ---------- ids ---------- */
  SW.newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
})(window.SW);
