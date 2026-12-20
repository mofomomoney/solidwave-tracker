/* SolidWave Dispatch, batch 4 (part 3): practice. Screen 32 sets up a practice morning (a group, a day and what goes wrong),
   33 replays it on a pretend clock with the same rules a real morning uses, and 68 lists the texts a day would send.
   Practice never texts anyone, never saves anything and never changes the tracker: everything here lives on this page. */
"use strict";
(function (SW) {
  const esc = SW.esc, I = SW.icon;
  const ws = () => SW.state.ws || {};
  const ui = () => SW.ui;
  const query = () => new URLSearchParams(location.hash.split("?")[1] || "");
  const first = SW.first;
  const dayText = day => SW.parseYmd(day).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

  /* the practice being set up (kept on this page only) */
  const P = { gid: "", day: "", scen: "out", step: 0, timer: 0, events: null, key: "" };
  const groupsWithTpl = w => SW.groupsOf(w).filter(g => SW.weekOf(g).some(id => id && SW.tplById(w, id)) || SW.overridesOf(g).length);
  /* the next day a group works, from today, in its own time zone */
  function nextWorkday(w, g, from) {
    const start = from || SW.todayIn(g.tz);
    for (let i = 0; i < 14; i++) { const day = SW.addDays(start, i); const id = SW.tplIdOn(g, day); if (id && SW.tplById(w, id)) return day; }
    return start;
  }
  function setup(w) {
    const q = query(), gs = groupsWithTpl(w);
    if (q.get("g") && SW.groupById(w, q.get("g"))) P.gid = q.get("g");
    if (q.get("tpl")) { const t = q.get("tpl"), g = gs.find(x => SW.weekOf(x).indexOf(t) >= 0 || SW.overridesOf(x).some(o => o.tid === t)); if (g) { P.gid = g.id; const o = SW.overridesOf(g).find(x => x.tid === t && x.to >= SW.todayIn(g.tz)); P.day = o ? (o.from < SW.todayIn(g.tz) ? SW.todayIn(g.tz) : o.from) : nextWorkdayWith(w, g, t); } }
    if (!SW.groupById(w, P.gid)) P.gid = (gs[0] || SW.groupsOf(w)[0] || {}).id || "";
    const g = SW.groupById(w, P.gid);
    if (g && (!P.day || P.day < SW.todayIn(g.tz))) P.day = nextWorkday(w, g);
    if (q.get("day")) P.day = q.get("day");
    return g;
  }
  const nextWorkdayWith = (w, g, t) => { const today = SW.todayIn(g.tz); for (let i = 0; i < 14; i++) { const d = SW.addDays(today, i); if (SW.tplIdOn(g, d) === t) return d; } return nextWorkday(w, g); };

  /* ---------- the people and times a practice morning uses ---------- */
  function cast(w, g, day) {
    const tid = SW.tplIdOn(g, day), t = SW.tplById(w, tid), v = t ? SW.tplVer(t, day) : null, plan = SW.dayPlan(w, g);
    const filled = plan.slots.filter(s => s.driver && SW.mins(s.store.start) != null);
    const pickAt = i => filled[Math.min(i, filled.length - 1)] || null;
    return { t, v, plan, filled, out: pickAt(1), quiet: pickAt(3), b1: plan.standby[0] || null, b2: plan.standby[1] || null, reply: (g.backups || {}).reply || 5 };
  }
  function scenarios(w, g, day) {
    const c = cast(w, g, day), when = s => SW.storeShort(s.store.s, w.stores) + " · " + SW.clock(s.store.start);
    return [
      { id: "out", t1: c.out ? first(c.out.driver.name) + " replies OUT" : "A driver replies OUT", t2: c.out ? when(c.out) : "No driver on a route yet", ok: !!c.out },
      { id: "quiet", t1: c.quiet ? first(c.quiet.driver.name) + " goes quiet" : "A driver goes quiet", t2: c.quiet ? when(c.quiet) : "No driver on a route yet", ok: !!c.quiet },
      { id: "none", t1: c.b2 ? "Both backups unavailable" : c.b1 ? "The backup is unavailable" : "No backup today", t2: "Escalate to dispatcher", ok: !!c.out },
      { id: "late", t1: "A late YES arrives", t2: "Keep the accepted driver", ok: !!(c.out && c.b1) }
    ];
  }
  /* the morning, event by event, on the template's own times; the replies are the scenario's */
  function runEvents(w, g, day, scen) {
    const c = cast(w, g, day); if (!c.v || !c.out) return [];
    const r = c.v.ready || {}, ev = [];
    /* each event links to the rule behind it: the text, its reply rules, or the group's backup rules */
    const rule = k => "#/more/templates/" + c.t.id + "/" + k + "?back=more/practice/run", backs = "#/groups/" + g.id + "/backups";
    const GO = { message: rule("step/ready"), refresh: rule("step/remind"), bell: rule("replies/ready"), send: rule("step/offer"), okc: rule("replies/offer"), pin: rule("step/arrive"), warn: backs, clock: backs, alert: rule("replies/offer") };
    const add = (at, icon, tint, t1, t2, o) => ev.push(Object.assign({ at, icon, tint, t1, t2, go: GO[icon] || "" }, o || {}));
    const truck = s => { const k = (w.trucks || []).find(x => x.id === s.truckId); return k ? "Truck " + k.unit : "The truck"; };
    const store = s => SW.storeShort(s.store.s, w.stores), N = c.plan.info.stores.length;
    const ready = s => SW.mins(s.store.start) - (r.before | 0);
    const offer = (at, who, other) => add(at, "send", "violet", "Offer sent to " + first(who.name), other ? first(other.name) + " stays on standby." : "No other backup is free.");
    if (scen === "quiet") {
      const s = c.quiet, at = ready(s);
      add(at, "message", "blue", first(s.driver.name) + " gets a readiness text", store(s) + " starts at " + SW.clock(s.store.start) + ".");
      let t = at;
      for (let k = 1; k <= (r.reminders | 0); k++) { t = at + (r.wait | 0) * k; add(t, "refresh", "amber", "Reminder sent", "No reply from " + first(s.driver.name) + " yet."); }
      t += (r.reminders ? (r.escalate | 0) : (r.wait | 0));
      add(t, "bell", "amber", "Dispatch alerted", first(s.driver.name) + " hasn’t answered. " + store(s) + " needs a decision.");
      if (c.b1) { offer(t + 2, c.b1, c.b2); add(t + 5, "okc", "green", first(c.b1.name) + " accepts", store(s) + " is covered."); add(SW.mins(s.store.start), "pin", "gray", "Expected check-in", "Next simulated event", { expected: true, done: first(c.b1.name) + " checks in (simulated)" }); }
      else add(t + 1, "warn", "red", "No backup available", store(s) + " stays open until someone acts.");
      return ev;
    }
    const s = c.out, at = ready(s);
    add(at, "message", "blue", first(s.driver.name) + " gets a readiness text", store(s) + " starts at " + SW.clock(s.store.start) + ".");
    add(at + 3, "x", "red", first(s.driver.name) + " replies OUT", truck(s) + " opens.", { go: rule("replies/ready") });
    if (scen === "none") {
      if (c.b1) { offer(at + 5, c.b1, c.b2); add(at + 7, "x", "red", first(c.b1.name) + " replies NO", c.b2 ? "The offer goes to " + first(c.b2.name) + "." : "No other backup is free.", { go: rule("replies/offer") }); }
      if (c.b2) { offer(at + 8, c.b2, null); add(at + 8 + c.reply, "clock", "amber", first(c.b2.name) + " doesn’t answer", "The offer runs out after " + SW.plural(c.reply, "minute") + "."); }
      add(at + 9 + (c.b2 ? c.reply : 0), "warn", "red", "No backup available", "Dispatch is alerted. " + truck(s) + " stays open.");
      return ev;
    }
    if (!c.b1) { add(at + 4, "warn", "red", "No backup available", "Dispatch is alerted. " + truck(s) + " stays open."); return ev; }
    offer(at + 5, c.b1, c.b2);
    add(at + 9, "okc", "green", first(c.b1.name) + " accepts", "All " + SW.plural(N, "store") + " are covered.");
    if (scen === "late") add(at + 18, "alert", "amber", first(s.driver.name) + " texts YES, late", first(c.b1.name) + " keeps " + truck(s).toLowerCase() + ". The reply goes to review.");
    else add(SW.mins(s.store.start), "pin", "gray", "Expected check-in", "Next simulated event", { expected: true, done: first(c.b1.name) + " checks in (simulated)" });
    return ev;
  }

  /* ---------- Screen 32: set up a practice morning ---------- */
  function pageSetup() {
    const w = ws(), g = setup(w);
    if (!g) return SW.frame({ active: "more/practice", tab: "more", top: { title: "Practice morning", sub: "Simulation / No texts will be sent", back: "more" },
      body: `<div class="empty">${I("play", "big")}<h2>Nothing to practice yet</h2><p>Set up a group with a template first.</p><a class="btn primary h48" href="#/groups">${I("people")}<span>Go to Groups</span></a></div>` });
    const gs = groupsWithTpl(w).length ? groupsWithTpl(w) : SW.groupsOf(w);
    const tName = gx => { const t = SW.tplById(w, SW.tplIdOn(gx, gx.id === g.id ? P.day : nextWorkday(w, gx))); return t ? t.name : "Off that day"; };
    const list = gs.map(x => [x.id, x.name + " · " + tName(x)]), scen = scenarios(w, g, P.day);
    if (!scen.some(x => x.id === P.scen && x.ok)) P.scen = (scen.find(x => x.ok) || scen[0]).id;
    const off = !SW.tplById(w, SW.tplIdOn(g, P.day));
    const body = `<label class="fld" style="margin-top:21.95px"><span class="fl">Group</span>${ui().select("pgroup", 'data-p="g"', "Group", g.name + " · " + tName(g), ui().opts(list, g.id))}</label>
<label class="fld" style="margin-top:13.95px"><span class="fl">Practice date</span><span class="ctl sel"><span class="sv" aria-hidden="true">${esc(dayText(P.day))}</span><input class="pick" type="date" id="pday" data-p="day" value="${esc(P.day)}" min="${esc(SW.todayIn(g.tz))}" aria-label="Practice date">${I("calendar")}</span></label>
${off ? `<div style="margin-top:14px">${ui().notice("amber", "alert", g.name + " is off that day", "Pick a day it works to practice its texts.")}</div>` : ""}
${ui().sec("Pick a scenario", "", "margin-top:21.68px")}
<div class="slist" role="radiogroup" aria-label="Scenario" style="margin-top:13.32px">${scen.map(x => `<label class="scard${P.scen === x.id ? " on" : ""}${x.ok ? "" : " dis"}"><input class="ckin" type="radio" name="pscen" value="${x.id}" data-p="scen"${P.scen === x.id ? " checked" : ""}${x.ok ? "" : " disabled"}>
  <span class="radio" aria-hidden="true"></span><span class="tx"><span class="t1">${esc(x.t1)}</span><span class="t2">${esc(x.t2)}</span></span></label>`).join("")}</div>
<p class="helper" style="margin-top:25.99px;font-size:12.4px">Works before the texting number is connected.</p>`;
    return SW.frame({ active: "more/practice", tab: "more", top: { title: "Practice morning", sub: "Simulation / No texts will be sent", back: "more",
      tile: off ? null : { href: "#/more/practice/run", icon: "play", label: "Run practice morning" } },
      body, action: off ? `<button class="btn primary" type="button" disabled>${I("play")}<span>Run practice morning</span></button>` : `<a class="btn primary" href="#/more/practice/run">${I("play")}<span>Run practice morning</span></a>` });
  }

  /* ---------- Screen 33: the replay ---------- */
  function startRun(w, g) {
    const key = P.gid + "|" + P.day + "|" + P.scen;
    if (P.key !== key || !P.events) { P.key = key; P.events = runEvents(w, g, P.day, P.scen); P.step = 0; P.arrived = false; }
    tick();
  }
  const reduced = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } };
  function tick() {
    clearTimeout(P.timer);
    const r = SW.route(); if (r[0] !== "more" || r[1] !== "practice" || r[2] !== "run" || !P.events) return;
    /* the replay waits at an expected check-in, as a real morning would, until Skip */
    const stop = P.events.length - 1 - (P.events[P.events.length - 1].expected ? 1 : 0);
    if (P.step < stop) P.timer = setTimeout(() => { P.step++; SW.set({}); const e = P.events[P.step]; if (e) SW.say(e.t1); tick(); }, reduced() ? 2000 : 1300);
  }
  function pageRun() {
    const w = ws(), g = setup(w);
    if (!g) { setTimeout(() => SW.go("more/practice", "replace"), 0); return ui().loadingPage("Practice replay", "more/practice"); }
    startRun(w, g);
    const ev = P.events, n = ev.length;
    if (!n) return SW.frame({ active: "more/practice", tab: "more", top: { title: "Practice replay", sub: g.name + " / No live messages", back: "more/practice" },
      body: `<div class="empty"><h2>Nothing to replay</h2><p>${esc(g.name)} has no driver on a route that day.</p></div>` });
    const k = Math.min(P.step, n - 1), cur = ev[k], last = k === n - 1;
    const shown = ev.map((e, i) => {
      if (i > k + 1) return "";
      const pending = i === k + 1 || (e.expected && !(last && i === k && e.done && P.arrived));
      const t1 = e.expected && i === k && last && P.arrived ? e.done : e.t1;
      return SW.tlRow({ time: SW.clockShort(e.at), icon: pending && e.expected ? "pin" : e.icon, tint: pending ? "gray" : e.tint, t1: pending && !e.expected ? "Next: " + e.t1 : t1, t2: pending ? "Next simulated event" : e.t2, muted: pending, href: e.go || "" });
    }).join("");
    const pct = n > 1 ? k / (n - 1) : 1;
    const nextExpected = ev.some(e => e.expected);
    const body = `<div class="card sim" style="margin-top:17px">
  <div class="simh"><span class="pill violet"><span class="dot" aria-hidden="true"></span>Simulation</span><span class="clk" aria-live="off">${esc(SW.clockOf(cur.at))}</span></div>
  <div class="track" role="progressbar" aria-valuemin="1" aria-valuemax="${n}" aria-valuenow="${k + 1}" aria-label="${esc((k + 1) + " of " + n + " events")}"><span class="fill" style="width:${(pct * 100).toFixed(2)}%"></span><span class="knob" style="left:${(pct * 100).toFixed(2)}%"></span></div>
  <div class="simf"><span>${esc((k + 1) + " of " + n + " events")}</span>${last ? "" : `<button class="link" type="button" data-p="skip">${nextExpected ? "Skip to check-in" : "Skip to the end"}</button>`}</div>
</div>
<div class="card tl t66" style="margin-top:20px">${shown}</div>
<p class="helper zero" style="margin-top:38.81px">0 texts sent · 0 tracker changes</p>`;
    return SW.frame({ active: "more/practice", tab: "more", top: { title: "Practice replay", sub: g.name + " / No live messages", back: "more/practice",
      tile: { act: "prestart", icon: "refresh", label: "Restart the replay" } },
      body, action: `<div class="btn-row"><button class="btn second h48" type="button" data-p="restart">Restart</button><a class="btn primary h48" href="#/more/practice/tomorrow?g=${esc(g.id)}&day=${esc(P.day)}">See text preview</a></div>` });
  }

  /* ---------- Screen 68: the texts a day would send ---------- */
  function dayTexts(w, g, day) {
    const tid = SW.tplIdOn(g, day), t = SW.tplById(w, tid); if (!t) return { t: null, rows: [] };
    const v = SW.tplVer(t, day), plan = SW.dayPlan(w, g), rows = [], store = s => SW.storeShort(s.store.s, w.stores);
    const drivers = plan.slots.filter(s => s.driver && SW.mins(s.store.start) != null);
    const r = v.ready || {}, prev = SW.parseYmd(SW.addDays(day, -1)).toLocaleDateString("en-US", { weekday: "short" });
    if (v.confirm && drivers.length) rows.push({ at: (SW.mins(v.confirm.clock) || 1080) - 1440, step: "confirm", icon: "calendar", tint: "blue", t1: "Confirm tomorrow", t2: prev + " evening · " + SW.plural(drivers.length, "assigned driver"), who: drivers.map(s => s.driver.id), k: "confirm" });
    drivers.forEach(s => rows.push({ at: SW.mins(s.store.start) - (r.before | 0), icon: "sunrise", tint: "green", t1: store(s) + " · " + first(s.driver.name), t2: "Ready check for " + SW.clock(s.store.start), who: [s.driver.id], store: s.store.id, k: "ready" }));
    const firstStart = Math.min(...plan.slots.map(s => SW.mins(s.store.start)).filter(x => x != null));
    if (v.standby && plan.standby.length && isFinite(firstStart)) rows.push({ at: firstStart - (v.standby.before | 0), icon: "people", tint: "violet", t1: plan.standby.map(x => first(x.name)).join(" and "), t2: plan.standby.length > 1 ? "Standby check for both backups" : "Standby check for the backup", who: plan.standby.map(x => x.id), k: "standby" });
    rows.sort((a, b) => a.at - b.at);
    return { t, v, plan, rows };
  }
  function pageTomorrow() {
    const w = ws(), q = query();
    const g = SW.groupById(w, q.get("g")) || (q.get("tpl") ? groupsWithTpl(w).find(x => SW.weekOf(x).indexOf(q.get("tpl")) >= 0) : null) || groupsWithTpl(w)[0] || SW.groupsOf(w)[0];
    if (!g) return SW.frame({ active: "more/practice", tab: "more", top: { title: "Tomorrow’s texts", sub: "Practice only", back: "more" }, body: `<div class="empty"><h2>No groups yet</h2><p>Set up a group with a template first.</p></div>` });
    const day = q.get("day") || SW.addDays(SW.todayIn(g.tz), 1), view = q.get("view") || "all", only = q.get("store") || "";
    const dt = dayTexts(w, g, day), base = "#/more/practice/tomorrow?g=" + g.id + "&day=" + day;
    const tabs = `<div class="seg" role="tablist" aria-label="Tomorrow’s texts" style="margin-top:16px">${[["all", "All drivers"], ["each", "Per driver"], ["limits", "Limits"]].map(([k, l]) => `<a role="tab" href="${esc(base + (k === "all" ? "" : "&view=" + k))}" aria-selected="${view === k}">${l}</a>`).join("")}</div>`;
    let body = tabs;
    if (!dt.t) body += `<div class="empty"><h2>${esc(g.name)} is off ${esc(dayText(day))}</h2><p>No texts go out that day.</p></div>`;
    else if (view === "all") {
      const rows = dt.rows.filter(x => !only || x.store === only || !x.store);
      body += ui().sec("Scheduled messages", `<a class="link" href="#/more/templates/${esc(dt.t.id)}">Preview rules</a>`, "margin-top:19.68px")
        + `<div class="card tl t55" style="margin-top:12.32px">${rows.map(x => SW.tlRow({ href: "#/more/templates/" + dt.t.id + "/step/" + x.k + (x.store ? "?store=" + x.store : ""), time: x.at < 0 ? SW.clockOf(x.at + 1440).replace(":00", "") : SW.clockShort(x.at), icon: x.icon, tint: x.tint, t1: x.t1, t2: x.t2 })).join("")}</div>`
        + `<p class="helper" style="margin-top:21.68px;font-size:12.6px">Reminders depend on the replies received.</p>`;
    } else if (view === "each") {
      const people = dt.plan.slots.filter(s => s.driver).map(s => s.driver).concat(dt.plan.standby);
      body += ui().sec("Each driver’s texts", "", "margin-top:19.68px") + `<div class="card" style="margin-top:12.32px">${people.map(p => {
        const mine = dt.rows.filter(x => x.who.indexOf(p.id) >= 0);
        return `<div class="lrow l64"><span class="av t${SW.tone(p.id)}" aria-hidden="true">${esc(SW.initials(p.name))}</span><span class="txt"><span class="t1" style="display:block">${esc(p.name)}</span><span class="t2" style="display:block">${esc(mine.map(x => (x.at < 0 ? SW.clockOf(x.at + 1440) : SW.clockOf(x.at)) + " " + (x.k === "confirm" ? "confirm" : x.k === "standby" ? "standby check" : "ready check")).join(" · ") || "No texts")}</span></span></div>`;
      }).join("")}</div><p class="helper" style="margin-top:20px">Reminders, offers and the trip text come only if they’re needed.</p>`;
    } else {
      const lim = SW.textLimit(w), c = SW.tplCounts(dt.v);
      const sum = x => x.sched + x.backup + x.trip + x.extra;
      body += ui().sec("Most texts one driver could get", "", "margin-top:19.68px") + `<div class="card" style="margin-top:12.32px">
  ${SW.lrow({ tint: sum(c.driver) > lim ? "tint-red" : "tint-green", icon: "people", t1: "A driver on a route", t2: SW.plural(sum(c.driver), "text") + " at most · limit " + lim, cls: "l64" })}
  ${SW.lrow({ tint: sum(c.standby) > lim ? "tint-red" : "tint-green", icon: "people", t1: "A backup who gets a route", t2: SW.plural(sum(c.standby), "text") + " at most · limit " + lim, cls: "l64" })}</div>
<p class="helper" style="margin-top:20px">${esc("The limit is the number in the sign-up text drivers agreed to.")}</p>`;
    }
    return SW.frame({ active: "more/practice", tab: "more", top: { title: q.get("day") && q.get("day") !== SW.addDays(SW.todayIn(g.tz), 1) ? "Texts for " + dayText(day) : "Tomorrow’s texts", sub: dayText(day) + " / Practice only", back: "more/practice",
      tile: view === "all" && dt.t ? { act: "filter", icon: "sliders", label: "Show one store" } : null },
      body, action: `<a class="btn primary" href="#/more/practice?g=${esc(g.id)}&day=${esc(day)}">${I("play")}<span>Simulate a callout</span></a>` });
  }

  /* ---------- addresses ---------- */
  SW.practiceView = r => {
    const w = ws();
    if (!w.dready || w.dfail) return ["more/practice", () => ui().loadingPage("Practice morning", "more")];
    if (r[2] === "run") return ["more/practice/run", pageRun];
    if (r[2] === "tomorrow") return ["more/practice/tomorrow", pageTomorrow];
    return ["more/practice", pageSetup];
  };
  const oldTitle = SW.pageTitle;
  SW.pageTitle = key => ({ "more/practice": "Practice morning", "more/practice/run": "Practice replay", "more/practice/tomorrow": "Tomorrow’s texts" })[key] || (oldTitle ? oldTitle(key) : "");

  /* ---------- taps ---------- */
  document.addEventListener("change", e => {
    const el = e.target; if (!el.dataset || !el.dataset.p) return;
    if (el.dataset.p === "g") { P.gid = el.value; P.day = ""; P.key = ""; }
    else if (el.dataset.p === "day") { if (/^\d{4}-\d{2}-\d{2}$/.test(el.value)) P.day = el.value; P.key = ""; }
    else if (el.dataset.p === "scen") { P.scen = el.value; P.key = ""; }
    SW.set({});
  });
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-p], [data-g='filter'], [data-g='prestart']"); if (!b || !document.getElementById("app").contains(b)) return;
    if (b.dataset.p === "skip" && P.events) { P.step = P.events.length - 1; P.arrived = true; clearTimeout(P.timer); SW.set({}); SW.say("Skipped to the end"); return; }
    if (b.dataset.p === "restart" || b.dataset.g === "prestart") { P.step = 0; P.arrived = false; SW.set({}); tick(); SW.say("Replay restarted"); return; }
    if (b.dataset.g === "filter") { filterSheet(); }
  });
  /* the replay's tile restarts it too */
  addEventListener("hashchange", () => { const r = SW.route(); if (r[0] === "more" && r[1] === "practice" && r[2] === "run") setTimeout(tick, 0); else clearTimeout(P.timer); });
  function filterSheet() {
    const w = ws(), q = query(), g = SW.groupById(w, q.get("g")) || groupsWithTpl(w)[0]; if (!g) return;
    const info = SW.groupInfo(w, g), cur = q.get("store") || "";
    const go = sid => { const p = new URLSearchParams(q); if (sid) p.set("store", sid); else p.delete("store"); SW.go("more/practice/tomorrow?" + p.toString(), "replace"); };
    SW.sheet.open({ title: "Show", desc: "Narrow the list to one store. The evening confirmation and the standby check stay listed.",
      body: `<div class="card radios" role="radiogroup">${[["", "All stores"]].concat(info.stores.map(x => [x.id, SW.storeShort(x.s, w.stores)])).map(([id, name], i) => `<button class="rrow" type="button" role="radio" aria-checked="${id === cur}" data-sheet-act="${esc(id || "all")}"${i ? "" : " data-first"}><span>${esc(name)}</span>${id === cur ? I("check") : ""}</button>`).join("")}</div>`,
      onAct: v => { SW.sheet.close(true); go(v === "all" ? "" : v); } });
  }
})(window.SW);
