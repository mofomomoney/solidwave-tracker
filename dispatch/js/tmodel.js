/* SolidWave Dispatch: what a text template is (batch 4). A template is a day's routine of driver texts: when each goes out (counted
   from each store's start), what it says, and what each reply does. Groups use templates on chosen weekdays, and a date override
   (a holiday) can swap in another one for a few days. Nothing here draws, saves or texts anyone. */
"use strict";
(function (SW) {
  const T = s => String(s == null ? "" : s).trim();

  /* ---------- the texts a template sends ---------- */
  SW.STEP = {
    confirm: { name: "Evening confirmation", label: "Confirm tomorrow", icon: "calendar", tint: "blue", asks: ["YES", "OUT"] },
    ready: { name: "Readiness check", label: "Ready to drive?", icon: "sunrise", tint: "blue", asks: ["READY", "OUT"] },
    remind: { name: "Reminder", label: "Reminder", icon: "refresh", tint: "amber", asks: ["READY", "OUT"] },
    arrive: { name: "At-store check-in", label: "At the store", icon: "pin", tint: "green", asks: ["IN"] },
    finish: { name: "Trip details", label: "Collect trip details", icon: "doc", tint: "violet", asks: [] },
    standby: { name: "Standby check", label: "Standby check", icon: "people", tint: "violet", asks: ["READY"] },
    offer: { name: "Backup offer", label: "Backup offer", icon: "send", tint: "violet", asks: ["YES", "NO"] },
    accepted: { name: "Offer accepted", label: "Offer accepted", icon: "okc", tint: "green", asks: ["IN"] },
    released: { name: "Released from standby", label: "Release from standby", icon: "check", tint: "gray", asks: [] }
  };
  SW.MAIN_STEPS = ["confirm", "ready", "remind", "arrive", "finish"];
  SW.EXC_STEPS = ["standby", "offer", "accepted", "released"];
  /* the fields a text can fill in (the tracker's {First Name} style) */
  SW.FIELDS = [["{First Name}", "The driver’s first name"], ["{Store}", "The store"], ["{Start Time}", "The store’s start, in its time zone"],
    ["{Truck}", "The truck number"], ["{Group}", "The group’s name"], ["{Company}", "Your company"], ["{Reply By}", "When a backup offer runs out"],
    ["{Store Count}", "How many stores the group has"]];

  /* the standard texts (straight apostrophes: a curly one makes each text cost more) */
  SW.tplDefault = () => ({
    confirm: { text: "Hi {First Name}, you're driving tomorrow: {Store}, {Start Time} start, truck {Truck}. Reply YES to confirm or OUT if you can't make it.", clock: "18:00" },
    ready: { text: "Hi {First Name}, can you make your {Start Time} start at {Store}? Reply READY or OUT.", before: 65, wait: 10, reminders: 1, escalate: 5 },
    remind: { text: "{First Name}, we still need your answer: can you make your {Start Time} start at {Store}? Reply READY or OUT." },
    arrive: { text: "{First Name}, text IN when you're at {Store}.", by: "in" },
    finish: { text: "{First Name}, route done? Send your miles, number of stops, fuel and a SCREENSHOT of your route." },
    standby: { text: "Hi {First Name}, you're on standby for {Group} today. Reply READY when you're available.", before: 60 },
    offer: { text: "{First Name}, can you cover {Store} by {Start Time}? Truck {Truck}. Reply YES by {Reply By} or NO to pass." },
    accepted: { text: "You're confirmed for truck {Truck} at {Store}. Text IN when you arrive." },
    released: { text: "{First Name}, all {Store Count} stores are covered. You're released from standby for today. Thanks for being available." }
  });
  /* the tracker's own morning check-in text (Settings › Driver texts), as the tracker words it before anyone changes it */
  const TRACKER_CHECKIN = "{Company}: Good morning {First Name}. When you get to work and park, reply with a PICTURE of your mileage.\nNot working today? Text NOT WORKING";
  /* the first template, from the tracker's Driver texts: its check-in wording becomes the at-store check-in (a mileage picture checks
     a driver in, as it does today); the rest are the standard texts, since the tracker has nothing like them */
  SW.tplFromTracker = msgs => {
    const v = SW.tplDefault(), m = msgs && typeof msgs === "object" ? msgs : {};
    v.arrive = { text: T(m.askMiles) || TRACKER_CHECKIN, by: "picture" };
    v.ready.also = { OUT: ["NOT WORKING"] };
    return v;
  };
  /* what the import brings, and what stays behind (shown before and after importing) */
  SW.IMPORT_NOTES = {
    comes: "Your morning check-in text, as the at-store check-in (a mileage picture checks a driver in, as it does now). NOT WORKING still counts as OUT.",
    stays: "Your evening summary, the truck, route and fuel questions, and the sign-up texts stay with Driver texts in the tracker.",
    not: "Each driver’s own morning time doesn’t carry over: texts follow each store’s start time."
  };

  /* ---------- versions: a change starts on a set day; the day running now keeps its version ---------- */
  /* a template keeps its versions in date order: [{from: "" (from the start), steps}, {from: "2026-12-22", steps}] */
  SW.versOf = t => (t && Array.isArray(t.vers) && t.vers.length ? t.vers.filter(v => v && v.steps).slice().sort((a, b) => (a.from || "") < (b.from || "") ? -1 : 1) : [{ from: "", steps: SW.tplDefault() }]);
  SW.tplLatest = t => { const v = SW.versOf(t); return v[v.length - 1].steps; };
  SW.tplVer = (t, day) => { let out = null; SW.versOf(t).forEach(v => { if ((v.from || "") <= day) out = v; }); return (out || SW.versOf(t)[0]).steps; };
  SW.tplNext = t => { const v = SW.versOf(t), today = SW.ymd(new Date(SW.now())); return v.length > 1 && (v[v.length - 1].from || "") > today ? v[v.length - 1] : null; };
  /* "Dec 24–26", "Dec 30 – Jan 2", "Dec 24" */
  SW.rangeText = (a, b) => { const x = SW.parseYmd(a), y = SW.parseYmd(b); if (!x || !y) return ""; const m = d => d.toLocaleDateString("en-US", { month: "short" }); if (a === b) return m(x) + " " + x.getDate(); return x.getMonth() === y.getMonth() ? m(x) + " " + x.getDate() + "–" + y.getDate() : m(x) + " " + x.getDate() + " – " + m(y) + " " + y.getDate(); };
  SW.tplById = (ws, id) => (ws && Array.isArray(ws.templates) ? ws.templates.find(t => t.id === id) || null : null);
  SW.templatesOf = ws => (ws && Array.isArray(ws.templates) ? ws.templates.slice().sort((a, b) => (a.created || 0) - (b.created || 0) || T(a.name).localeCompare(T(b.name))) : []);
  /* a template's look: a holiday is a flag, an evening a moon, a Saturday the calendar, anything else the sunrise */
  SW.tplLook = t => t && t.kind === "dates" ? { icon: "flag", tint: "amber" } : /even|night|\bpm\b/i.test(T(t && t.name)) ? { icon: "moon", tint: "gray" }
    : /sat|sun|weekend/i.test(T(t && t.name)) ? { icon: "calendar", tint: "violet" } : { icon: "sunrise", tint: "blue" };

  /* ---------- which template a group runs on a day ---------- */
  SW.DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  SW.DAYS_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  SW.weekOf = g => (g && Array.isArray(g.week) && g.week.length === 7 ? g.week.map(x => x || "") : ["", "", "", "", "", "", ""]);
  SW.overridesOf = g => (g && Array.isArray(g.overrides) ? g.overrides.filter(o => o && o.from && o.to) : []);
  /* dates as "YYYY-MM-DD", and the weekday (0 = Monday) */
  SW.ymd = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  SW.parseYmd = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || "")); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
  SW.addDays = (s, n) => { const d = SW.parseYmd(s); d.setDate(d.getDate() + n); return SW.ymd(d); };
  SW.dow = s => (SW.parseYmd(s).getDay() + 6) % 7;
  /* ---------- clocks in a group's time zone (everything reads SW.now(), so the test copy can set the time) ---------- */
  /* minutes a time zone is ahead of UTC at a moment */
  SW.zoneOffset = (tz, ms) => {
    try {
      const p = new Intl.DateTimeFormat("en-US", { timeZone: tz || undefined, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
        .formatToParts(new Date(ms)).reduce((o, x) => (o[x.type] = x.value, o), {});
      return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, (+p.hour) % 24, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000) / 60000);
    } catch (e) { return -new Date(ms).getTimezoneOffset(); }
  };
  /* the moment a group's clock shows a time on a day (minutes below 0 are the evening before; checked again for the day clocks change) */
  SW.msAt = (day, mins, tz) => {
    const [y, m, d] = String(day).split("-").map(Number), wall = Date.UTC(y, m - 1, d) + mins * 60000;
    const first = wall - SW.zoneOffset(tz, wall) * 60000;
    return wall - SW.zoneOffset(tz, first) * 60000;
  };
  /* the day ("2026-12-21") and the minutes after midnight a group's clock shows at a moment */
  SW.dayAt = (ms, tz) => { const d = new Date(ms + SW.zoneOffset(tz, ms) * 60000); return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0") + "-" + String(d.getUTCDate()).padStart(2, "0"); };
  SW.minsAt = (ms, tz) => { const d = new Date(ms + SW.zoneOffset(tz, ms) * 60000); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
  /* "today" and "now" where the group is */
  SW.todayIn = tz => SW.dayAt(SW.now(), tz || SW.deviceTz() || "America/New_York");
  SW.nowMinsIn = tz => SW.minsAt(SW.now(), tz || SW.deviceTz() || "America/New_York");
  /* "4:28 AM" at a moment on the group's clock */
  SW.clockAt = (ms, tz) => SW.clockOf(SW.minsAt(ms, tz || SW.deviceTz() || "America/New_York"));
  SW.overrideOn = (g, day) => SW.overridesOf(g).find(o => o.from <= day && day <= o.to) || null;
  SW.tplIdOn = (g, day) => { const o = SW.overrideOn(g, day); return o ? (o.tid || "") : SW.weekOf(g)[SW.dow(day)]; };
  /* the group's usual template: the one it runs on the most days */
  SW.mainTpl = (ws, g) => {
    const n = {}; SW.weekOf(g).forEach(id => { if (id && SW.tplById(ws, id)) n[id] = (n[id] || 0) + 1; });
    const best = Object.keys(n).sort((a, b) => n[b] - n[a] || SW.weekOf(g).indexOf(a) - SW.weekOf(g).indexOf(b))[0];
    return best ? SW.tplById(ws, best) : null;
  };
  /* "Mon–Fri", "Sat", "Mon, Wed and Fri" */
  SW.dayList = idx => {
    if (!idx.length) return "";
    const runs = []; let a = idx[0], b = idx[0];
    for (let i = 1; i <= idx.length; i++) { if (idx[i] === b + 1) { b = idx[i]; continue; } runs.push(a === b ? SW.DAYS[a] : b === a + 1 ? SW.DAYS[a] + ", " + SW.DAYS[b] : SW.DAYS[a] + "–" + SW.DAYS[b]); a = b = idx[i]; }
    return runs.length > 1 ? runs.slice(0, -1).join(", ") + " and " + runs[runs.length - 1] : runs[0];
  };
  /* the groups and weekdays that use a template, and its date overrides */
  SW.tplUse = (ws, tid) => {
    const groups = [], ranges = [];
    SW.groupsOf(ws).forEach(g => {
      const days = SW.weekOf(g).map((id, i) => (id === tid ? i : -1)).filter(i => i >= 0);
      if (days.length) groups.push({ g, days });
      SW.overridesOf(g).forEach(o => { if (o.tid === tid) ranges.push({ g, o }); });
    });
    return { groups, ranges };
  };

  /* ---------- when each text goes out ---------- */
  const hm = n => { n = ((n % 1440) + 1440) % 1440; return String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0"); };
  SW.hm = hm;
  /* the main path for one store and start: [{step, at (minutes from the day's midnight; negative = the evening before), when}] */
  SW.tplTimes = (v, start) => {
    const s = SW.mins(start); if (s == null) return [];
    const r = v.ready || {}, out = [];
    if (v.confirm) out.push({ step: "confirm", at: (SW.mins(v.confirm.clock) == null ? 18 * 60 : SW.mins(v.confirm.clock)) - 1440 });
    out.push({ step: "ready", at: s - (r.before | 0) });
    for (let k = 1; k <= (r.reminders | 0); k++) out.push({ step: "remind", at: s - (r.before | 0) + (r.wait | 0) * k, n: k, cond: "silent" });
    out.push({ step: "arrive", at: s, cond: "notIn" });
    out.push({ step: "finish", at: null, cond: "done" });
    return out;
  };
  /* "6 PM", "4:25 AM" */
  SW.clockOf = m => { const h = ((Math.floor(m / 60) % 24) + 24) % 24, mm = ((m % 60) + 60) % 60; return (h % 12 || 12) + (mm ? ":" + String(mm).padStart(2, "0") : "") + " " + (h < 12 ? "AM" : "PM"); };
  SW.clockShort = m => { const h = ((Math.floor(m / 60) % 24) + 24) % 24, mm = ((m % 60) + 60) % 60; return (h % 12 || 12) + ":" + String(mm).padStart(2, "0"); };

  /* ---------- the words ---------- */
  SW.fillText = (text, vals) => String(text || "").replace(/\{([^{}]+)\}/g, (all, k) => { const v = vals["{" + k + "}"]; return v == null || v === "" ? all : v; });
  /* what's wrong with a text: an unknown field, or not saying what to send back */
  SW.textProblems = (step, text, data) => {
    const out = [], t = String(text || "");
    if (!T(t)) return ["Write the text."];
    const known = SW.FIELDS.map(f => f[0]);
    const bad = (t.match(/\{[^{}]*\}/g) || []).filter(f => known.indexOf(f) < 0);
    if (bad.length) out.push(bad[0] + " isn’t a field the app fills in. Use Insert field.");
    if (/[{}]/.test(t.replace(/\{[^{}]*\}/g, ""))) out.push("A { or } is missing its partner.");
    const asks = step === "arrive" ? (data && data.by === "picture" ? ["PICTURE"] : ["IN"]) : (SW.STEP[step] || {}).asks || [];
    const missing = asks.filter(w => !new RegExp("\\b" + w + "\\b").test(t));
    if (missing.length) out.push("Say what to send back: " + asks.join(" or ") + ".");
    if (t.length > 480) out.push("Keep it under 480 letters.");
    return out;
  };

  /* ---------- the most texts one driver could get in a day, against the limit drivers signed up for ---------- */
  /* the limit is the number in the sign-up text drivers agreed to ("Up to 10 msgs/day"), so it can't drift from what they were told */
  SW.textLimit = ws => { const m = /up to (\d+) msgs?\/day/i.exec(T(((ws || {}).textingMsgs || {}).join) || "Up to 10 msgs/day"); return m ? +m[1] : 10; };
  SW.tplCounts = v => {
    const r = v.ready || {}, reminders = Math.max(0, r.reminders | 0);
    const base = Math.min(1, reminders), extra = Math.max(0, reminders - 1);
    const driver = { sched: (v.confirm ? 1 : 0) + 1 + base, backup: 0, trip: (v.arrive ? 1 : 0) + (v.finish ? 1 : 0), extra };
    const standby = { sched: (v.confirm ? 1 : 0) + (v.standby ? 1 : 0) + base, backup: (v.offer ? 1 : 0) + (v.accepted ? 1 : 0), trip: (v.arrive ? 1 : 0) + (v.finish ? 1 : 0), extra };
    const sum = c => c.sched + c.backup + c.trip + c.extra;
    const worst = sum(standby) >= sum(driver) ? { role: "standby", c: standby } : { role: "driver", c: driver };
    return { driver, standby, worst, max: sum(worst.c) };
  };

  /* ---------- a day's assignments from the tracker (what the Schedule starts every day from): each crew driver on their own route at
     their store, by their truck, or on a route there without one (the tracker asks some drivers each morning which truck they're in, so
     their truck may not be set); the rest of the crew are the backups, in crew order. With a day: a driver whose regular week (the
     tracker's days a week, SW.worksDay) doesn't include it is off, and their route has no driver that day (slot.dayoff says who) ---------- */
  SW.dayPlan = (ws, g, day) => {
    const info = SW.groupInfo(ws, g), used = new Set(), slots = [];
    const on = c => !day || !SW.worksDay || SW.worksDay(c, day, ws);
    info.stores.forEach(x => {
      const ids = (x.truckIds || []).slice(0, x.trucks);
      for (let i = 0; i < x.trucks; i++) {
        const tk = ids[i] || "", d = info.crew.find(c => !used.has(c.id) && tk && c.truckId === tk);
        if (d) used.add(d.id);
        slots.push({ store: x, truckId: tk, driver: d || null });
      }
    });
    slots.forEach(s => { if (s.driver) return; const d = info.crew.find(c => !used.has(c.id) && c.storeId === s.store.id); if (d) { used.add(d.id); s.driver = d; } });
    slots.forEach(s => { if (s.driver && !on(s.driver)) { s.dayoff = s.driver; s.driver = null; } });
    const spare = info.crew.filter(c => !used.has(c.id) && on(c));
    return { info, slots, standby: spare.slice(0, info.backups), off: info.crew.filter(c => !slots.some(s => s.driver === c) && spare.slice(0, info.backups).indexOf(c) < 0) };
  };
})(window.SW);
