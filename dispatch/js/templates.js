/* SolidWave Dispatch, batch 4 (part 1): text templates.
   Screens 25 (Templates), 62 (a new template), 26 (a template's timeline, replies and backups), 27 (editing a text), 28 (reply rules),
   and the review before a change starts: 30 when one driver could get more texts than they signed up for, 31 otherwise.
   A change starts on the first day that hasn't begun anywhere it's used, so a morning in progress keeps its texts.
   Nothing here texts anyone. */
"use strict";
(function (SW) {
  const esc = SW.esc, I = SW.icon;
  const ws = () => SW.state.ws || {};
  const T = s => String(s == null ? "" : s).trim();
  const same = (a, b) => JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b);
  const copy = o => JSON.parse(JSON.stringify(o));
  const query = () => new URLSearchParams(location.hash.split("?")[1] || "");
  /* a page opened from the review or a practice replay goes back there (only those: a link can't send Back anywhere else) */
  const backTo = def => { const b = query().get("back") || ""; return /^more\/(templates\/[\w-]+\/review|practice(\/run)?)$/.test(b) ? b : def; };
  const D = () => SW.drafts;
  const ui = () => SW.ui;

  /* ---------- a timeline row: a time, a round icon on a thin line, the event and one plain line (screens 02, 23, 26, 33, 68) ---------- */
  SW.tlRow = o => {
    const def = o.step ? SW.STEP[o.step] : {}, icon = o.icon || def.icon, tint = o.tint || def.tint || "blue";
    const tag = o.href ? "a" : o.act ? "button" : "div";
    return `<${tag} class="tlr${o.muted ? " muted" : ""}"${o.href ? ` href="${esc(o.href)}"` : o.act ? ` type="button" data-t="${esc(o.act)}"` : ""}>
  <span class="tt">${esc(o.time)}</span><span class="tc tint-${tint}">${I(icon)}</span>
  <span class="tx"><span class="t1">${esc(o.t1)}</span>${o.t2 ? `<span class="t2${o.warn ? " warn" : ""}">${esc(o.t2)}</span>` : ""}</span>${tag !== "div" ? I("right", "go") : ""}</${tag}>`;
  };

  /* ---------- where a template is used, and the people it reaches ---------- */
  function reach(w, t) {
    const use = SW.tplUse(w, t.id), groups = [...new Set(use.groups.map(x => x.g).concat(use.ranges.map(x => x.g)))];
    let stores = 0, crew = new Set();
    groups.forEach(g => { const info = SW.groupInfo(w, g); stores += info.stores.length; info.crew.forEach(c => crew.add(c.id)); });
    return { use, groups, stores, drivers: crew.size };
  }
  const tplSub = (w, t) => {
    const r = reach(w, t);
    if (!r.groups.length) return "Not used by a group yet";
    return (r.groups.length === 1 ? r.groups[0].name : SW.plural(r.groups.length, "group")) + " / " + SW.plural(r.stores, "store") + " · " + SW.plural(r.drivers, "driver");
  };
  /* the first day this template runs (for previews), in the group's own time zone */
  function nextRun(w, t) {
    const r = reach(w, t);
    for (const g of r.groups) { const today = SW.todayIn(g.tz); for (let i = 0; i < 21; i++) { const day = SW.addDays(today, i); if (SW.tplIdOn(g, day) === t.id) return { g, day }; } }
    return null;
  }
  /* the day a change can start: the first day whose texts haven't begun for any group using it (an evening confirmation starts
     the next day's texts the evening before) */
  function startsOn(w, t) {
    const r = reach(w, t);
    if (!r.groups.length) return { now: true };
    let from = "", zones = new Set();
    r.groups.forEach(g => {
      const today = SW.todayIn(g.tz), v = SW.tplVer(t, SW.addDays(today, 1)), clock = v.confirm ? SW.mins(v.confirm.clock) : null;
      const day = SW.addDays(today, clock != null && SW.nowMinsIn(g.tz) >= clock ? 2 : 1);
      if (day > from) from = day;
      zones.add(g.tz);
    });
    return { from, zones: [...zones] };
  }
  const tzShort = tz => ({ "America/New_York": "ET", "America/Chicago": "CT", "America/Denver": "MT", "America/Phoenix": "MST", "America/Los_Angeles": "PT", "America/Anchorage": "AKT", "Pacific/Honolulu": "HT" })[tz] || SW.tzName(tz);
  const dayText = day => SW.parseYmd(day).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

  /* sample values for a preview: a real driver and store from a group using the template (or made-up ones if none does) */
  function sample(w, t, sid) {
    const run = nextRun(w, t), g = run ? run.g : (SW.groupsOf(w)[0] || null);
    const plan = g ? SW.dayPlan(w, g) : null;
    const slot = plan ? (plan.slots.find(s => s.store.id === sid) || plan.slots.find(s => s.driver) || plan.slots[0]) : null;
    const who = slot && slot.driver ? slot.driver : plan && plan.standby[0] ? plan.standby[0] : null;
    const tk = slot && slot.truckId ? (w.trucks || []).find(k => k.id === slot.truckId) : null;
    const start = slot ? slot.store.start : "06:00";
    const store = slot ? SW.storeShort(slot.store.s, w.stores) : "your store";
    return { g, day: run ? run.day : null, slot, sid: slot ? slot.store.id : "", start,
      vals: { "{First Name}": SW.first(who ? who.name : "") || "Alex", "{Store}": store, "{Start Time}": SW.mins(start) == null ? "6:00 AM" : SW.clock(start), "{Truck}": tk ? T(tk.unit) : "102",
        "{Group}": g ? g.name : "your group", "{Company}": w.company || "Your company", "{Reply By}": SW.mins(start) == null ? "5:40 AM" : SW.clockOf(SW.mins(start) - 50),
        "{Store Count}": plan ? String(plan.info.stores.length) : "5" } };
  }

  /* ---------- the change being made to a template ---------- */
  const KEY = tid => "tpl:" + tid;
  const makeTpl = t => { const st = copy(SW.tplLatest(t)); return { kind: "tpl", tid: t.id, mark: SW.newId("m"), steps: st, base: { steps: copy(st) }, err: {} }; };
  const changedSteps = d => Object.keys(SW.STEP).filter(k => !same(d.steps[k], d.base.steps[k]));
  function stepRows(d) {
    const rows = [];
    const back = "?back=more/templates/" + d.tid + "/review";
    changedSteps(d).forEach(k => {
      const a = d.base.steps[k] || {}, b = d.steps[k] || {}, def = SW.STEP[k];
      const edit = "#/more/templates/" + d.tid + "/step/" + k + back, rules = "#/more/templates/" + d.tid + "/replies/" + (k === "remind" ? "ready" : k) + back;
      if (T(a.text) !== T(b.text)) {
        const added = SW.FIELDS.map(f => f[0]).filter(f => (b.text || "").indexOf(f) >= 0 && (a.text || "").indexOf(f) < 0).map(f => f.slice(1, -1).toLowerCase());
        rows.push({ icon: k === "remind" ? "refresh" : "message", t1: def.name.replace(/ check$/, "") + " message", t2: "New wording" + (added.length ? " with " + ui().list3(added) : ""), href: edit });
      }
      if (k === "confirm" && a.clock !== b.clock) rows.push({ icon: "clock", t1: def.name, t2: "Now " + SW.clockOf(SW.mins(b.clock)) + " the evening before", href: edit });
      if ((k === "ready" || k === "standby") && a.before !== b.before) rows.push({ icon: "clock", t1: def.name, t2: "Now " + b.before + " minutes before " + (k === "ready" ? "store start" : "the first start"), href: edit });
      if (!same(a.also || {}, b.also || {})) { const w2 = Object.keys(Object.assign({}, a.also, b.also)).filter(x => !same((a.also || {})[x] || [], (b.also || {})[x] || [])); rows.push({ icon: "swap", t1: "Reply words", t2: w2.map(x => ((b.also || {})[x] || []).length ? x + " also counts " + b.also[x].join(", ") : x + " counts on its own").join(" · "), href: rules }); }
      if (k === "ready") {
        if (a.reminders !== b.reminders || a.wait !== b.wait) rows.push({ icon: "refresh", t1: !b.reminders ? "No reminder" : b.reminders === 1 ? "One reminder only" : b.reminders + " reminders", t2: b.reminders ? b.wait + " minutes after the first text" + (b.reminders > 1 ? ", then every " + b.wait : "") : "Silence goes straight to dispatch", href: rules });
        if (a.escalate !== b.escalate) rows.push({ icon: "bell", t1: "Dispatch alert", t2: b.escalate + " minutes after the last reminder", href: rules });
      }
    });
    return rows;
  }
  function tplProblems(d) {
    const out = {};
    changedSteps(d).forEach(k => { const p = SW.textProblems(k, (d.steps[k] || {}).text, d.steps[k]); if (p.length && (d.steps[k] || {}).text !== undefined) out[k] = p[0]; });
    return out;
  }
  SW.draftKind("tpl", {
    problems: tplProblems,
    changes: stepRows,
    dirty: d => changedSteps(d).length > 0,
    what: d => "your changes to " + ((SW.tplById(ws(), d.tid) || {}).name || "this template"),
    plan: d => {
      const w = ws(), t = SW.tplById(w, d.tid);
      if (!t) return { stale: "This template was deleted." };
      if (!same(SW.tplLatest(t), d.base.steps)) return { stale: "This template was changed on another phone." };
      const s = startsOn(w, t), from = s.now ? SW.ymd(new Date(SW.now())) : s.from;
      const vers = SW.versOf(t).filter(v => (v.from || "") < from).concat([{ from, steps: copy(d.steps) }]).slice(-20);
      return { writes: [{ coll: "dispatchTemplates", id: t.id, v: t.v | 0, data: Object.assign(tFields(t), { vers }) }] };
    }
  });
  const tFields = t => ({ name: T(t.name), kind: t.kind === "dates" ? "dates" : "days", source: t.source || "", from: t.from || "", vers: SW.versOf(t), created: t.created || 0 });

  /* a new template: copied, imported from the tracker's Driver texts, or blank */
  const makeNew = () => { const w = ws(), main = mainDaysTpl(w); return { kind: "tnew", tid: SW.newId("t"), mark: SW.newId("m"), name: "", type: "days", start: main ? "copy" : w.hasTexting ? "import" : "blank", err: {} }; };
  function mainDaysTpl(w) {
    const n = {}; SW.groupsOf(w).forEach(g => { const m = SW.mainTpl(w, g); if (m) n[m.id] = (n[m.id] || 0) + 1; });
    const best = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
    return best ? SW.tplById(w, best) : SW.templatesOf(w).find(t => t.kind !== "dates") || null;
  }
  const blankSteps = () => { const v = SW.tplDefault(); Object.keys(v).forEach(k => { v[k].text = ""; }); return v; };
  SW.draftKind("tnew", {
    problems: d => {
      const name = T(d.name), out = {};
      if (!name) out.name = "Name the template, like Holiday or Evenings.";
      else if (SW.templatesOf(ws()).some(t => T(t.name).toLowerCase() === name.toLowerCase())) out.name = "Another template is called " + name + ". Use a different name.";
      return out;
    },
    changes: () => [],
    dirty: d => !!T(d.name),
    what: () => "this new template",
    discard: () => "Discard this new template?",
    plan: d => {
      const w = ws(); if (SW.tplById(w, d.tid)) return { done: true };
      const main = mainDaysTpl(w);
      const steps = d.start === "copy" && main ? copy(SW.tplLatest(main)) : d.start === "import" ? SW.tplFromTracker(w.textingMsgs) : blankSteps();
      return { writes: [{ coll: "dispatchTemplates", id: d.tid, v: 0, data: { name: T(d.name), kind: d.type === "dates" ? "dates" : "days",
        source: d.start === "copy" && main ? "copy" : d.start === "import" ? (w.hasTexting ? "tracker" : "standard") : "blank", from: d.start === "copy" && main ? main.name : "",
        vers: [{ from: "", steps }], created: Date.now() } }] };
    }
  });

  /* ---------- Screen 25: Templates ---------- */
  function statusOf(w, t) {
    const r = reach(w, t), today = SW.ymd(new Date(SW.now()));
    if (t.kind === "dates") {
      const next = r.use.ranges.map(x => x.o).filter(o => o.to >= today).sort((a, b) => a.from < b.from ? -1 : 1)[0];
      return next ? { pill: next.from <= today ? ["green", "Active"] : ["amber", "Scheduled"], sub: SW.rangeText(next.from, next.to) + " · Date override" } : { pill: ["gray", "No dates"], sub: "Date override · no dates set" };
    }
    if (!r.use.groups.length) return { pill: ["gray", "Not used"], sub: "Not used by a group yet" };
    const g = r.use.groups[0];
    return { pill: ["green", "Active"], sub: (r.use.groups.length === 1 ? g.g.name : SW.plural(r.use.groups.length, "group")) + " · " + (g.days.length === 1 ? SW.DAYS_LONG[g.days[0]] : SW.dayList(g.days)) };
  }
  SW.pages.templates = () => {
    const w = ws(), list = SW.templatesOf(w);
    const ready = w.dready && !w.dfail;
    const imp = list.find(t => t.source === "tracker");
    let body;
    if (w.dfail) body = `<div class="empty"><h2>Templates couldn’t load</h2><p>Check the internet connection, then try again. Nothing was changed.</p><button class="btn second h48" type="button" data-act="retry">Try again</button></div>`;
    else if (!w.dready) body = `<div class="empty" aria-busy="true"><div class="spinner" role="status" aria-label="Loading templates"></div></div>`;
    else body = ui().sec("Day templates", list.length ? `<a class="link" href="#/more/practice">Practice</a>` : "", "margin-top:21.68px")
      + (list.length ? `<div class="tlist" style="margin-top:12.32px">${list.map(t => {
        const st = statusOf(w, t), look = SW.tplLook(t);
        return `<a class="tcard" href="#/more/templates/${esc(t.id)}"><span class="gtile ${look.tint}">${I(look.icon)}</span>
  <span class="tx"><span class="t1">${esc(t.name)}</span><span class="t2">${esc(st.sub)}</span></span>${ui().pill(st.pill[0], st.pill[1])}${I("right", "go")}</a>`;
      }).join("")}</div>` : `<div class="empty gempty">${I("layers", "big")}<h2>No templates yet</h2><p>A template is a day’s driver texts: when each goes out and what replies do.</p></div>`)
      + (imp ? `<div class="notice blue" style="margin-top:27.14px">${I("link")}<div class="nt"><div class="n1">Imported from Driver texts</div><div class="n2">${esc(imp.name + " started with the tracker’s check-in text. Texts now follow each store’s start time.")}</div></div></div>` : "");
    /* (batch 8) making and changing templates needs "Change automation rules" */
    const may = ready && SW.can("rules") && !SW.preview.on;
    return SW.frame({ active: "more/templates", tab: "more", top: { title: "Templates", sub: (w.company || "Your company") + " / " + (ready ? SW.plural(list.length, "template") : "Templates"), back: "more",
      tile: may ? { href: "#/more/templates/new", icon: "plus", label: "Create a template" } : null },
      body: (ready && !may ? `<div style="margin-top:17px">${SW.viewOnly("rules")}</div>` : "") + body, action: may ? `<a class="btn primary" href="#/more/templates/new">${I("plus")}<span>Create a template</span></a>` : "" });
  };

  /* ---------- Screen 62: a new template ---------- */
  function pageNew() {
    const w = ws(), d = D().get("tnew", makeNew), e = d.err || {}, main = mainDaysTpl(w);
    const opt = (v, icon, t1, t2) => `<label class="rcard${d.start === v ? " on" : ""}"><input class="ckin" type="radio" name="tstart" value="${v}" data-tn="start"${d.start === v ? " checked" : ""}>
  <span class="itile tint-blue">${I(icon)}</span><span class="tx"><span class="t1">${esc(t1)}</span><span class="t2">${esc(t2)}</span></span><span class="radio" aria-hidden="true"></span></label>`;
    const body = `<label class="fld" style="margin-top:30.95px"><span class="fl">Template name</span>
  <span class="ctl txt${e.name ? " bad" : ""}"><input class="in" id="tname" type="text" value="${esc(d.name)}" maxlength="30" autocomplete="off" autocapitalize="words" spellcheck="false"${e.name ? ' aria-invalid="true" aria-describedby="tname_e"' : ""}></span>${ui().ferr("tname_e", e.name)}</label>
<div class="seg two" role="radiogroup" aria-label="Runs on" style="margin-top:14px">
  <button type="button" role="radio" aria-checked="${d.type === "days"}" data-tn="type" data-v="days">Regular days</button>
  <button type="button" role="radio" aria-checked="${d.type === "dates"}" data-tn="type" data-v="dates">Set dates, like a holiday</button>
</div>
${ui().sec("Start with", "", "margin-top:25px")}
<div class="rlist" role="radiogroup" aria-label="Start with" style="margin-top:14.32px">
  ${main ? opt("copy", "copy", "Copy " + main.name, "Keep existing reply and backup rules.") : ""}
  ${opt("import", "link", "Import Driver texts", w.hasTexting ? "Use your tracker settings." : "Your tracker has no Driver texts yet: the standard texts.")}
  ${opt("blank", "plus", "Blank template", "Choose every text and trigger.")}
</div>
${d.start === "import" ? `<p class="fnote" style="margin:10px 2px 0">${esc(SW.IMPORT_NOTES.comes + " " + SW.IMPORT_NOTES.stays)}</p>` : ""}
${d.saveErr ? `<div style="margin-top:14px">${ui().notice("red", "alert", "Not created", d.saveErr.msg || d.saveErr.stale || "Try again.")}</div>` : ""}
<div class="notice blue" style="margin-top:24px">${I("calendar")}<div class="nt"><div class="n1">No stores will change yet</div><div class="n2">Assign the finished template to regular weekdays or a specific date range.</div></div></div>`;
    return SW.frame({ active: "more/templates", tab: "more", top: { title: "New template", sub: (w.company || "Your company") + " / Draft", back: "more/templates", draft: "tnew",
      tile: { href: "#/more/templates", icon: "layers", label: "See the templates" } },
      body, action: `<button class="btn primary${SW.isSaving() ? " busy" : ""}" type="button" data-t="create">${I(d.type === "dates" ? "calendar" : "check")}<span>${d.type === "dates" ? "Set holiday dates" : "Create template"}</span></button>` });
  }

  /* ---------- Screen 26: a template (Timeline, Replies, Backups) ---------- */
  const tabs = (t, on) => `<div class="seg" role="tablist" aria-label="${esc(t.name)}" style="margin-top:15px">${[["", "Timeline"], ["replies", "Replies"], ["backups", "Backups"]].map(([k, l]) =>
    `<a role="tab" href="#/more/templates/${esc(t.id)}${k ? "/" + k : ""}" aria-selected="${on === (k || "timeline")}">${l}</a>`).join("")}</div>`;
  const mainRows = (t, v) => {
    const r = v.ready || {}, out = [];
    const base = "#/more/templates/" + t.id + "/step/";
    const sub = (k, s) => T((v[k] || {}).text) ? s : "No text yet";
    if (v.confirm) out.push(SW.tlRow({ href: base + "confirm", time: SW.clockOf(SW.mins(v.confirm.clock) || 1080).replace(":00", ""), step: "confirm", t1: "Confirm tomorrow", t2: sub("confirm", "Previous day · YES or OUT"), warn: !T(v.confirm.text) }));
    out.push(SW.tlRow({ href: base + "ready", time: "−" + r.before + "m", step: "ready", t1: "Ready to drive?", t2: sub("ready", "READY or OUT · Wait " + r.wait + " min"), warn: !T((v.ready || {}).text) }));
    if (r.reminders) out.push(SW.tlRow({ href: base + "remind", time: "−" + (r.before - r.wait) + "m", step: "remind", t1: r.reminders > 1 ? r.reminders + " reminders" : "Reminder", t2: sub("remind", r.reminders > 1 ? "Only if silent · every " + r.wait + " min" : "Only if the driver is silent"), warn: !T((v.remind || {}).text) }));
    if (v.arrive) out.push(SW.tlRow({ href: base + "arrive", time: "Start", step: "arrive", t1: "At the store", t2: sub("arrive", v.arrive.by === "picture" ? "A mileage picture checks them in." : "Skip if already checked in."), warn: !T(v.arrive.text) }));
    if (v.finish) out.push(SW.tlRow({ href: base + "finish", time: "Finish", step: "finish", t1: "Collect trip details", t2: sub("finish", "Miles, stops, fuel and screenshot"), warn: !T(v.finish.text) }));
    return out.join("");
  };
  function pageTpl(tid, tab, stepKey) {
    const w = ws(), t = SW.tplById(w, tid);
    if (!t) return ui().gonePage("This template isn’t here", "more/templates");
    const d = D().get(KEY(tid)), v = d ? d.steps : SW.tplLatest(t), n = d ? stepRows(d).length : 0;
    const nx = SW.tplNext(t);
    const pending = nx ? `<div class="notice amber" style="margin-top:16px">${I("calendar")}<div class="nt"><div class="n1">${esc("Changes start " + dayText(nx.from))}</div><div class="n2">Until then, mornings use the earlier version.</div></div></div>` : "";
    let body = tabs(t, tab) + pending;
    if (tab === "timeline") {
      body += ui().sec("Driver texts", `<a class="link" href="#/more/practice/tomorrow?tpl=${esc(t.id)}">Preview</a>`, "margin-top:" + (pending ? 24.68 : 21.68) + "px")
        + `<div class="card tl" style="margin-top:12.32px">${mainRows(t, v)}</div>`
        + `<div class="card" style="margin-top:19px">${SW.lrow({ href: "#/more/templates/" + t.id + "/backups", tint: "tint-violet", icon: "bolt", t1: "Exception messages", t2: "Backup offer, acceptance and release", cls: "l77" })}</div>`;
    } else if (tab === "replies") {
      body += replyCards(t, v, stepKey || "ready");
    } else {
      const r = reach(w, t), sb = v.standby || {};
      const row = (k, t2) => SW.lrow({ href: "#/more/templates/" + t.id + "/step/" + k, tint: "tint-" + SW.STEP[k].tint, icon: SW.STEP[k].icon, t1: SW.STEP[k].label, t2: T((v[k] || {}).text) ? t2 : "No text yet", cls: "l64" });
      body += ui().sec("Backup texts", "", "margin-top:21.68px") + `<div class="card" style="margin-top:12.32px">
  ${row("standby", sb.before + " min before the first start · READY")}${row("offer", "When a driver is out · YES or NO")}${row("accepted", "Right after a backup’s YES · IN")}${row("released", "Once every store is covered")}</div>`
        + `<p class="helper" style="margin-top:20px">How many backups, their pay and time to accept are set in each group.</p>`
        + (r.groups.length ? `<div class="card" style="margin-top:14px">${r.groups.map(g => SW.lrow({ href: "#/groups/" + g.id + "/backups", tint: "tint-violet", icon: "people", t1: g.name + " shared backups", t2: SW.plural(SW.groupInfo(w, g).backups, "backup") + " a day", cls: "l64" })).join("")}</div>` : "");
    }
    const action = n ? `<a class="btn primary" href="#/more/templates/${esc(t.id)}/review">${I("check")}<span>${esc("Review " + (n === 1 ? "1 change" : n + " changes"))}</span></a>`
      : tab === "replies" ? `<a class="btn primary" href="#/more/practice?tpl=${esc(t.id)}">${I("play")}<span>Test these rules</span></a>`
      : `<a class="btn primary" href="#/more/practice?tpl=${esc(t.id)}">${I("play")}<span>Practice this morning</span></a>`;
    const title = tab === "replies" ? "Reply rules" : t.name;
    const sub = tab === "replies" ? t.name + " / " + SW.STEP[stepKey || "ready"].name : tplSub(w, t);
    return SW.frame({ active: "more/templates", tab: "more", top: { title, sub, back: backTo(tab === "replies" && stepKey ? "more/templates/" + t.id + "/step/" + stepKey : "more/templates"), draft: n && backTo("") === "" ? KEY(tid) : "",
      tile: { href: "#/more/practice?tpl=" + t.id, icon: "play", label: "Practice " + t.name } }, body, action });
  }

  /* ---------- Screen 28: what each reply does ---------- */
  function replyCards(t, v, k) {
    const r = v.ready || {}, w = ws();
    const reply = (SW.tplUse(w, t.id).groups[0] || { g: { backups: {} } }).g.backups || {};
    const once = n => n === 0 ? "alert dispatch" : n === 1 ? "remind once" : "remind " + n + " times";
    const C = {
      ready: [["green", "READY", "Mark the driver ready", "Cancel any pending reminders."], ["red", "OUT", "Reopen the truck slot", "Show nearby backups. Alert dispatch."],
        ["amber", "No reply", r.reminders ? "Wait " + r.wait + " minutes, then " + once(r.reminders) : "Alert dispatch after " + r.wait + " minutes", r.reminders ? "Escalate " + r.escalate + " minutes later if still silent." : "No reminder is sent.", "noreply"],
        ["violet", "Other reply", "Send to the dispatcher inbox", "Keep the current assignment in place."]],
      remind: null,
      confirm: [["green", "YES", "Mark tomorrow confirmed", "The morning readiness check still goes out."], ["red", "OUT", "Reopen the truck slot", "Alert dispatch tonight."],
        ["amber", "No reply", "Wait for the morning", "The readiness check asks again."], ["violet", "Other reply", "Send to the dispatcher inbox", "Keep the current assignment in place."]],
      arrive: [["green", (v.arrive || {}).by === "picture" ? "Mileage picture" : "IN", "Check the driver in", "Counts the arrival once."], ["amber", "No reply", "Alert dispatch at the start time", "Call the driver from the morning board."],
        ["violet", "Other reply", "Send to the dispatcher inbox", "Keep the current assignment in place."]],
      standby: [["green", "READY", "Count them as available", "They can be offered an open route."], ["amber", "No reply", "Alert dispatch", "They aren’t offered a route until they answer."],
        ["violet", "Other reply", "Send to the dispatcher inbox", "Keep the standby list as it is."]],
      offer: [["green", "YES", "Give them the truck", "The first YES gets it, and the offer closes."], ["red", "NO", "Offer the next backup", "Their standby stays in place."],
        ["amber", "No reply", "Offer the next backup after " + SW.plural(reply.reply || 5, "minute"), "The time to accept is set in each group."], ["violet", "Other reply", "Send to the dispatcher inbox", "The offer stays open until it runs out."]]
    };
    const sk = k === "remind" ? "ready" : C[k] ? k : "ready", cards = C[sk], also = (v[sk] || {}).also || {};
    return cards.map(([tone, word, t1, t2, act]) => {
      const kind = !SW.can("rules") || SW.preview.on ? "rinfo" : act || (word === "Other reply" || word === "No reply" || word === "Mileage picture" ? "rinfo" : "rw");
      const extra = (also[word] || []).length ? " Also counts: " + also[word].join(", ") + "." : "";
      return `<button class="card rrule" type="button" data-t="${kind}" data-w="${esc(word)}" data-s="${sk}" data-d="${esc(t1 + ". " + t2)}">${ui().pill(tone, word)}<span class="t1">${esc(t1)}</span><span class="t2">${esc(t2 + extra)}</span>${I("right", "go")}</button>`;
    }).join("") + `<p class="helper" style="margin-top:${cards.length === 4 ? 34.92 : 28}px;font-size:12.6px">A late reply never replaces an accepted backup.</p>`;
  }
  /* a reply word: what it does, and other words that count the same (capitals don't matter; the text names only the main word) */
  const RESERVED = ["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT", "START", "UNSTOP", "HELP", "INFO", "REVOKE", "OPTOUT"];
  function wordSheet(t, sk, word, what) {
    const d = D().get(KEY(t.id), () => makeTpl(t)), st = d.steps[sk] || {}, cur = ((st.also || {})[word] || []).join(", ");
    const others = (SW.STEP[sk] || {}).asks.filter(x => x !== word);
    const draw = msg => `<label class="fld"><span class="fl">Also counts as</span><span class="ctl txt"><input class="in" id="rwalso" type="text" value="${esc(cur)}" placeholder="Like NOT WORKING, SICK" autocomplete="off" autocapitalize="characters" spellcheck="false" data-first></span></label>
<p class="fnote">Separate words with commas. Capitals don’t matter. The text tells drivers only ${esc(word)}.</p>${msg ? `<p class="sherr" role="alert">${esc(msg)}</p>` : ""}`;
    SW.sheet.open({ title: word, desc: what, body: draw(""),
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="apply">Use these</button>`,
      onAct: act => {
        if (act !== "apply") return;
        const raw = (document.getElementById("rwalso") || {}).value || "";
        const list = [...new Set(raw.split(",").map(x => x.trim().toUpperCase().replace(/\s+/g, " ")).filter(Boolean))];
        const usedElse = others.concat(...others.map(o => ((st.also || {})[o] || [])));
        const bad = list.find(x => !/^[A-Z0-9 ]{1,20}$/.test(x)) ? "Use letters, numbers and spaces only, up to 20 each."
          : list.find(x => x === word) ? word + " already counts."
          : list.find(x => usedElse.indexOf(x) >= 0) ? list.find(x => usedElse.indexOf(x) >= 0) + " already means something else here."
          : list.find(x => RESERVED.indexOf(x) >= 0) ? list.find(x => RESERVED.indexOf(x) >= 0) + " is kept by the texting service for sign-ups and help." : "";
        if (bad) { const b = document.querySelector("#sheet .shb"); if (b) b.innerHTML = draw(bad); const i = document.getElementById("rwalso"); if (i) { i.value = raw; i.focus(); } return; }
        d.steps[sk] = Object.assign({}, st, { also: Object.assign({}, st.also || {}, { [word]: list }) });
        if (!list.length) delete d.steps[sk].also[word];
        if (d.steps[sk].also && !Object.keys(d.steps[sk].also).length) delete d.steps[sk].also;
        D().keep(); SW.sheet.close(); SW.set({}); SW.say(list.length ? word + " also counts " + list.join(", ") : "Only " + word + " counts");
      } });
  }
  /* what happens to other replies, silence or a picture: nothing to set, the rule said in full */
  function infoSheet(word, what) {
    const more = { "Other reply": "A person answers it in the inbox. A question like “which entrance?” never moves anyone off a truck.",
      "Mileage picture": "A picture of the mileage checks the driver in, as it does in the tracker today. IN works too." }[word] || "";
    SW.sheet.open({ title: word, desc: what, body: more ? `<p class="fnote" style="margin:0 7px;font-size:13.5px;line-height:20px">${esc(more)}</p>` : "",
      actions: `<button class="btn second h48" type="button" data-sheet="close" data-first style="flex:1 1 auto">Close</button>` });
  }
  /* when a template change starts, group by group, and why the days before keep the texts they have */
  function startsSheet(t) {
    const w = ws(), s = startsOn(w, t); if (s.now) return;
    const rows = reach(w, t).groups.map(g => {
      const today = SW.todayIn(g.tz), v = SW.tplVer(t, SW.addDays(today, 1)), clock = v.confirm ? SW.mins(v.confirm.clock) : null;
      const sent = clock != null && SW.nowMinsIn(g.tz) >= clock;
      const own = SW.addDays(today, sent ? 2 : 1);
      const why = own < s.from ? "Waits so every group switches on the same day." : sent ? "Tomorrow’s evening confirmation already went out at " + SW.clockOf(clock) + ", so tomorrow keeps the current texts." : "Today keeps the texts it started with.";
      return `<div class="lrow l64"><span class="itile tint-blue">${I("calendar")}</span><span class="txt"><span class="t1" style="display:block">${esc(g.name + " · from " + dayText(s.from))}</span><span class="t2" style="display:block">${esc(why)}</span></span></div>`;
    });
    SW.sheet.open({ title: "When the change starts", desc: dayText(s.from) + " at 12:00 AM" + (s.zones.length === 1 ? " " + tzShort(s.zones[0]) : " in each group’s time zone") + ". A morning that’s already running keeps its texts.",
      body: `<div class="card">${rows.join("")}</div>`, actions: `<button class="btn second h48" type="button" data-sheet="close" data-first style="flex:1 1 auto">Close</button>` });
  }
  /* the No reply rule: how long to wait, how many reminders, when to alert dispatch */
  function noReplySheet(tid) {
    const w = ws(), t = SW.tplById(w, tid); if (!t) return;
    const d = D().get(KEY(tid), () => makeTpl(t)), r = d.steps.ready;
    const sel = (id, label, cur, list) => `<label class="fld"><span class="fl">${esc(label)}</span>${ui().select(id, 'data-nr="' + id + '"', label, (list.find(x => x[0] === cur) || ["", String(cur)])[1], ui().opts(list, cur))}</label>`;
    const mins = a => a.map(n => [n, SW.plural(n, "minute")]);
    SW.sheet.open({ title: "No reply", desc: "What happens when a driver doesn’t answer the readiness check.",
      body: `<div class="stack">${sel("nrwait", "Wait before reminding", r.wait, mins([5, 10, 15, 20, 30]))}${sel("nrcount", "Reminders", r.reminders, [[0, "None: alert dispatch"], [1, "One"], [2, "Two"], [3, "Three"], [4, "Four"]])}${sel("nresc", "Alert dispatch after the last one", r.escalate, mins([5, 10, 15]))}</div>`,
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="apply" data-first>Use these</button>`,
      onAct: act => {
        if (act !== "apply") return;
        const g = id => +document.getElementById(id).value;
        Object.assign(d.steps.ready, { wait: g("nrwait"), reminders: g("nrcount"), escalate: g("nresc") });
        D().keep(); SW.sheet.close(); SW.set({});
      } });
  }

  /* ---------- Screen 27: one text ---------- */
  /* the box grows with the text (lines are about 44 letters wide at the design's size) */
  const rowsFor = text => Math.max(3, String(text || "").split(/\n/).reduce((n, p) => n + Math.max(1, Math.ceil(p.length / 44)), 0));
  const boxStyle = text => { const r = rowsFor(text); return "height:" + (r * 26.286).toFixed(2) + "px;margin-bottom:-" + (r * 3.2857).toFixed(2) + "px"; };
  function sendTimeField(k, s) {
    const sel = (list, cur, label) => ui().select("tstime", 'data-ts="' + k + '"', "Send time", (list.find(x => String(x[0]) === String(cur)) || ["", label])[1], ui().opts(list, cur));
    const ro = text => `<span class="ctl ro"><span class="sv">${esc(text)}</span></span>`;
    if (k === "confirm") { const l = []; for (let m = 15 * 60; m <= 21 * 60; m += 30) l.push([SW.hm(m), SW.clockOf(m) + " the evening before"]); if (!l.some(x => x[0] === s.clock)) l.push([s.clock, SW.clockOf(SW.mins(s.clock)) + " the evening before"]); return sel(l, s.clock); }
    if (k === "ready" || k === "standby") { const l = []; for (let m = 30; m <= 150; m += 5) l.push([m, m + " min before " + (k === "ready" ? "store start" : "the first start")]); return sel(l, s.before); }
    if (k === "remind") { const l = [5, 10, 15, 20, 30].map(m => [m, m + " min after the readiness check"]); return sel(l, s.wait); }
    if (k === "arrive") return ro("At store start, if they haven’t checked in");
    if (k === "finish") return ro("After the route");
    return ro(k === "offer" ? "When a driver is out" : k === "accepted" ? "Right after a backup’s YES" : "Once every store is covered");
  }
  function pageStep(tid, k) {
    const w = ws(), t = SW.tplById(w, tid);
    if (!t) return ui().gonePage("This template isn’t here", "more/templates");
    if (!SW.STEP[k]) return ui().gonePage("This text isn’t here", "more/templates/" + tid);
    const d = D().get(KEY(tid), () => makeTpl(t)), s = d.steps[k] || {};
    const timing = k === "remind" ? d.steps.ready : s;
    const sm = sample(w, t, d.previewStore || query().get("store") || "");
    const v = d.steps, times = SW.tplTimes(v, sm.start), at = (times.find(x => x.step === (k === "remind" ? "remind" : k)) || {}).at;
    const when = sm.day && at != null && ["confirm", "ready", "remind", "arrive"].indexOf(k) >= 0 ? dayText(at < 0 ? SW.addDays(sm.day, -1) : sm.day) + " · " + SW.clockOf(at < 0 ? at + 1440 : at) : "";
    const probs = SW.textProblems(k, s.text, s);
    const asks = SW.STEP[k].asks.length || k === "arrive";
    /* (batch 8) read only without "Change automation rules" */
    const ro = !SW.can("rules") || SW.preview.on;
    const body = `${ro ? `<div style="margin-top:17px">${SW.viewOnly("rules")}</div>` : ""}<label class="fld" style="margin-top:${ro ? 17 : 22.95}px"><span class="fl">Send time</span>${ro ? `<span class="ctl ro"><span class="sv">${esc(roTime(k, timing))}</span></span>` : sendTimeField(k, timing)}</label>
${ui().sec("Text message", ro ? "" : `<button class="link" type="button" data-t="insert">Insert field</button>`, "margin-top:20.68px")}
<label class="card tbox${probs.length && T(s.text) ? " bad" : ""}" style="margin-top:11.32px"><span class="sr-only">Text message</span><textarea id="ttext" spellcheck="true" aria-describedby="ttext_e" style="${boxStyle(s.text)}"${ro ? " readonly" : ""}>${esc(s.text || "")}</textarea><span class="tzn" aria-hidden="true">Store’s local time</span></label>
${probs.length ? `<span class="ferr" id="ttext_e" role="alert">${I("alert")}<span>${esc(probs[0])}</span></span>` : ""}
${ui().sec("Preview for " + sm.vals["{First Name}"], sm.g ? `<button class="link" type="button" data-t="pickstore">${esc(sm.vals["{Store}"])}</button>` : "", "margin-top:" + (probs.length ? 20 : 23.68) + "px")}
<div class="bubble out" id="tprev" style="margin-top:12.32px">${esc(SW.fillText(s.text, sm.vals))}</div>
${when ? `<p class="bmeta">${esc(when)}</p>` : `<p class="bmeta">${esc(sm.g ? "" : "No group uses this template yet: made-up names.")}</p>`}
${asks ? `<div class="card" style="margin-top:${when ? 32.6 : 20}px">${SW.lrow({ href: "#/more/templates/" + t.id + "/replies/" + (k === "remind" ? "ready" : k), tint: "tint-blue", icon: "swap", t1: "Reply rules", t2: k === "ready" || k === "remind" ? "READY, OUT or no reply" : SW.STEP[k].asks.concat(["no reply"]).join(", ").replace(/, ([^,]*)$/, " or $1"), cls: "l73" })}</div>` : ""}`;
    return SW.frame({ active: "more/templates", tab: "more", top: { title: "Edit text", sub: t.name + " / " + SW.STEP[k].name, back: backTo("more/templates/" + t.id),
      tile: { href: "#/more/templates/" + t.id, icon: "clock", label: "See " + t.name + "’s timing" } },
      body, action: ro ? `<a class="btn second" href="#/more/templates/${esc(t.id)}">${esc("Back to " + t.name)}</a>` : `<div class="btn-row"><button class="btn second h48" type="button" data-t="cancelstep" data-k="${esc(k)}">Cancel</button><a class="btn primary h48" href="#/more/templates/${esc(t.id)}/review">Review changes</a></div>` });
  }
  /* a send time in words, for the read-only view */
  function roTime(k, s) {
    if (k === "confirm") return SW.clockOf(SW.mins(s.clock) == null ? 1080 : SW.mins(s.clock)) + " the evening before";
    if (k === "ready" || k === "standby") return (s.before | 0) + " min before " + (k === "ready" ? "store start" : "the first start");
    if (k === "remind") return (s.wait | 0) + " min after the readiness check";
    return ({ arrive: "At store start, if they haven’t checked in", finish: "After the route", offer: "When a driver is out", accepted: "Right after a backup’s YES" })[k] || "Once every store is covered";
  }

  /* ---------- Screens 30 and 31: the review before a template change starts ---------- */
  function pageReview(tid) {
    const w = ws(), t = SW.tplById(w, tid);
    if (!t) return ui().gonePage("This template isn’t here", "more/templates");
    const d = D().get(KEY(tid));
    if (!d || !changedSteps(d).length) return SW.frame({ active: "more/templates", tab: "more", top: { title: "Review changes", sub: t.name, back: "more/templates/" + tid },
      body: `<div style="margin-top:17px">${ui().notice("gray", "check", "Nothing has changed", "Change a text first, then review it here.")}</div>`, action: `<a class="btn second" href="#/more/templates/${esc(tid)}">Back to ${esc(t.name)}</a>` });
    const limit = SW.textLimit(w), c = SW.tplCounts(d.steps), r = reach(w, t), errs = tplProblems(d), errList = Object.keys(errs).map(k => SW.STEP[k].name + ": " + errs[k]);
    const se = d.saveErr || null, saving = SW.isSaving();
    const who = whoGets(w, t, c.worst.role);
    if (c.max > limit) {
      const goal = trimTo(d), cut = (d.steps.ready.reminders | 0) - goal, fixes = SW.tplCounts(Object.assign({}, d.steps, { ready: Object.assign({}, d.steps.ready, { reminders: goal }) })).max <= limit;
      const segs = []; for (let i = 0; i < c.max; i++) segs.push(`<span class="${i < limit ? "" : "over"}"></span>`);
      const x = c.worst.c, rows = [
        ["calendar", "Schedule and readiness", x.extra || x.sched > 2 ? "Includes the original reminder" : "Confirmation and readiness", x.sched, false, "ready"],
        ["swap", "Backup assignment", "Offer and confirmation", x.backup, false, "offer"],
        ["doc", "Store and trip updates", "Arrival and route report", x.trip, false, "arrive"],
        ["refresh", "Additional reminders", x.extra === 1 ? "One new follow-up" : SW.plural(x.extra, "new follow-up").replace(/^2 /, "Two ").replace(/^3 /, "Three "), x.extra, true, "remind"]
      ].filter(row => row[3]);
      const body = `<div class="card lim" style="margin-top:17px"><div class="lh"><span class="gtile red">${I("warn")}</span><span class="tx"><span class="t1">Daily text limit exceeded</span><span class="t2">Worst case for one driver</span></span></div>
  <div class="segs" role="img" aria-label="${esc(c.max + " possible texts, limit " + limit)}">${segs.join("")}</div>
  <div class="lr"><span class="n">${esc(c.max + " possible texts")}</span><span class="l">${esc("Limit " + limit)}</span></div>
  <p class="la">${esc(who)}</p></div>
${ui().sec("Where the texts come from", "", "margin-top:22.68px")}
<div class="card" style="margin-top:11.32px">${rows.map(([icon, t1, t2, n, hot, k]) => `<a class="lrow l62" href="#/more/templates/${esc(tid)}/step/${k}"><span class="itile ${hot ? "tint-red" : "tint-blue"}">${I(icon)}</span><span class="txt"><span class="t1" style="display:block">${esc(t1)}</span><span class="t2" style="display:block">${esc(t2)}</span></span><span class="state${hot ? " hot" : ""}">${n}</span>${I("right", "go")}</a>`).join("")}</div>
<p class="helper" style="margin-top:22.92px">${esc(cut && fixes ? "Remove the " + (cut === 1 ? "extra reminder" : cut === 2 ? "two extra reminders" : cut + " extra reminders") + " to continue." : "Turn off a text or a reminder to continue.")}</p>`;
      return SW.frame({ active: "more/templates", tab: "more", top: { title: "Review changes", sub: t.name + " / Message count", back: "more/templates/" + tid, tile: { href: "#/more/templates/" + tid, icon: "pencil", label: "Edit " + t.name } },
        body, action: cut && fixes ? `<button class="btn primary" type="button" data-t="trim" data-id="${esc(tid)}">${I("refresh")}<span>Remove extras and recheck</span></button>` : `<a class="btn primary" href="#/more/templates/${esc(tid)}">${I("pencil")}<span>Edit ${esc(t.name)}</span></a>` });
    }
    const s = startsOn(w, t);
    const top = se && se.stale ? ui().notice("amber", "alert", "Changed on another phone", se.stale + " Start over to see the latest.", `<button class="textbtn left" type="button" data-t="startover" data-id="${esc(tid)}">Start over</button>`)
      : se && se.msg ? ui().notice("red", "alert", "Not saved", se.msg)
      : errList.length ? ui().notice("red", "alert", "Fix this first", errList[0])
      : s.now ? ui().notice("green", "okc", "Ready to save", "No group uses this template yet, so it changes right away.")
      : ui().notice("green", "okc", "Ready to schedule", "Today’s active morning will keep its current rules.");
    const rows = stepRows(d).concat(s.now ? [] : [{ icon: "calendar", t1: s.from === SW.addDays(SW.todayIn(s.zones[0]), 1) ? "Starts tomorrow" : "Starts " + SW.parseYmd(s.from).toLocaleDateString("en-US", { weekday: "long" }),
      t2: dayText(s.from) + " · " + (s.zones.length === 1 ? "12:00 AM " + tzShort(s.zones[0]) : "in each group’s time zone"), act: "starts" }]);
    const can = !errList.length && !(se && se.stale);
    const body = `<div style="margin-top:17px">${top}</div>
${ui().sec("Who this affects", "", "margin-top:24.68px")}
<div style="margin-top:12.32px">${ui().strip([{ v: String(r.stores), l: r.stores === 1 ? "Store" : "Stores" }, { v: String(r.drivers), l: r.drivers === 1 ? "Driver" : "Drivers" }, { v: c.max + " / " + limit, l: "Max texts", tone: "green" }])}</div>
${ui().sec("Changes", "", "margin-top:22.98px")}
<div class="card" style="margin-top:12.9px">${rows.map(x => x.act ? `<button class="lrow l66" type="button" data-t="${x.act}"><span class="itile tint-blue">${I(x.icon)}</span><span class="txt"><span class="t1" style="display:block">${esc(x.t1)}</span><span class="t2" style="display:block">${esc(x.t2)}</span></span>${I("right", "go")}</button>`
  : SW.lrow({ tint: "tint-blue", icon: x.icon, t1: x.t1, t2: x.t2, cls: "l66", href: x.href })).join("")}</div>
<p class="helper" style="margin-top:30.5px">Previous versions stay in the change history.</p>`;
    return SW.frame({ active: "more/templates", tab: "more", top: { title: "Review changes", sub: (r.groups.length === 1 ? r.groups[0].name + " / " : "") + t.name, back: "more/templates/" + tid,
      tile: { href: "#/more/templates/" + tid, icon: "shield", label: "Back to " + t.name } },
      body, action: `<div class="btn-row"><a class="btn second h48" href="#/more/templates/${esc(tid)}">Edit</a><button class="btn primary h48${saving ? " busy" : ""}" type="button" data-t="schedule" data-id="${esc(tid)}"${can ? "" : " disabled"}>${s.now ? "Save changes" : "Schedule changes"}</button></div>` });
  }
  /* the reminders count the fix goes back to: the one before this change if that was within the limit, else one */
  function trimTo(d) {
    const limit = SW.textLimit(ws()), base = (d.base.steps.ready || {}).reminders | 0, test = n => SW.tplCounts(Object.assign({}, d.steps, { ready: Object.assign({}, d.steps.ready, { reminders: n }) })).max <= limit;
    return base < (d.steps.ready.reminders | 0) && test(base) ? base : Math.min(d.steps.ready.reminders | 0, 1);
  }
  function whoGets(w, t, role) {
    const names = [];
    reach(w, t).groups.forEach(g => { const p = SW.dayPlan(w, g); (role === "standby" ? p.standby : p.slots.map(x => x.driver).filter(Boolean)).forEach(x => { const n = SW.first(x.name); if (names.indexOf(n) < 0) names.push(n); }); });
    if (!names.length) return role === "standby" ? "Applies to the drivers on standby." : "Applies to every driver on a route.";
    return "Applies to " + ui().list3(names) + (role === "standby" ? " on standby." : ".");
  }

  /* ---------- where each template address goes ---------- */
  SW.templatesView = r => {
    const w = ws();
    if (!w.dready || w.dfail) return ["more/templates", SW.pages.templates];
    const [, , a, b, c] = r;
    if (!a) return ["more/templates", SW.pages.templates];
    if (a === "new") return ["more/templates/new", SW.can("rules") && !SW.preview.on ? pageNew : () => SW.frame({ active: "more/templates", tab: "more", top: { title: "New template", sub: (ws().company || "Your company") + " / " + SW.roleWord(), back: "more/templates" }, body: `<div style="margin-top:17px">${SW.viewOnly("rules")}</div>` })];
    if (SW.datesView && b === "dates") return SW.datesView(r);
    if (!b) return ["more/templates/t", () => pageTpl(a, "timeline")];
    if (b === "replies") return ["more/templates/t/replies", () => pageTpl(a, "replies", c)];
    if (b === "backups") return ["more/templates/t/backups", () => pageTpl(a, "backups")];
    if (b === "step" && c) return ["more/templates/t/step/" + c, () => pageStep(a, c)];
    if (b === "review") return ["more/templates/t/review", () => pageReview(a)];
    return ["more/templates", SW.pages.templates];
  };
  const TITLES = { "more/templates": "Templates", "more/templates/new": "New template", "more/templates/t/replies": "Reply rules", "more/templates/t/review": "Review changes" };
  const oldTitle = SW.pageTitle;
  SW.pageTitle = key => TITLES[key] || (key.indexOf("more/templates/t/step") === 0 ? "Edit text" : key.indexOf("more/templates/t") === 0 ? ((SW.tplById(ws(), SW.route()[2]) || {}).name || "Template") : oldTitle ? oldTitle(key) : "");

  /* ---------- taps and typing ---------- */
  let caret = null;
  const here = () => SW.route();
  const tplOfRoute = () => { const r = here(); return r[0] === "more" && r[1] === "templates" && r[2] && r[2] !== "new" ? SW.tplById(ws(), r[2]) : null; };
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-t]"); if (!b || !document.getElementById("app").contains(b)) return;
    const act = b.dataset.t, t = tplOfRoute();
    if (act === "create") { create(); return; }
    if (act === "noreply" && t) { noReplySheet(t.id); return; }
    if (act === "starts" && t) { startsSheet(t); return; }
    if (act === "rw" && t) { wordSheet(t, b.dataset.s, b.dataset.w, b.dataset.d); return; }
    if (act === "rinfo") { infoSheet(b.dataset.w, b.dataset.d); return; }
    if (act === "insert") { insertSheet(); return; }
    if (act === "pickstore" && t) { storeSheet(t); return; }
    if (act === "cancelstep" && t) {
      const d = D().get(KEY(t.id)), k = b.dataset.k;
      if (d) { d.steps[k] = copy(d.base.steps[k]); if (k === "remind" || k === "ready") { d.steps.ready = copy(d.base.steps.ready); d.steps.remind = copy(d.base.steps.remind); } if (!changedSteps(d).length) D().drop(KEY(t.id)); else D().keep(); }
      SW.back("more/templates/" + t.id); return;
    }
    if (act === "trim") {
      const d = D().get(KEY(b.dataset.id)); if (!d) return;
      d.steps.ready.reminders = trimTo(d);
      D().keep(); SW.set({}); SW.say("Rechecked: " + SW.tplCounts(d.steps).max + " texts at most");
      return;
    }
    if (act === "startover") { D().drop(KEY(b.dataset.id)); SW.go("more/templates/" + b.dataset.id, "replace"); return; }
    if (act === "schedule") {
      const id = b.dataset.id, key = KEY(id), d = D().get(key); if (!d || b.disabled || SW.isSaving()) return;
      const tt = SW.tplById(ws(), id), s = startsOn(ws(), tt);
      SW.saveDraft(key, () => {
        const msg = s.now ? tt.name + " saved" : "Changes start " + dayText(s.from);
        SW.toast(msg); SW.say(msg); SW.backTo("more/templates/" + id);
      });
    }
  });
  document.addEventListener("click", e => {   /* the new template's choices */
    const b = e.target.closest("[data-tn='type']"); if (!b) return;
    const d = D().get("tnew"); if (!d) return; d.type = b.dataset.v; D().keep(); SW.set({});
  });
  document.addEventListener("change", e => {
    const el = e.target; if (!document.getElementById("app").contains(el)) return;
    if (el.dataset.tn === "start") { const d = D().get("tnew"); if (d) { d.start = el.value; D().keep(); SW.set({}); } return; }
    const t = tplOfRoute(); if (!t) return;
    if (el.dataset.ts) {
      const k = el.dataset.ts, d = D().get(KEY(t.id), () => makeTpl(t));
      if (k === "confirm") d.steps.confirm.clock = el.value;
      else if (k === "ready" || k === "standby") d.steps[k].before = +el.value;
      else if (k === "remind") d.steps.ready.wait = +el.value;
      D().keep(); SW.set({});
    }
  });
  document.addEventListener("input", e => {
    const el = e.target; if (!document.getElementById("app").contains(el)) return;
    if (el.id === "ttext" && el.readOnly) return;
    if (el.id === "tname") { const d = D().get("tnew"); if (d) { d.name = el.value; if (d.err) delete d.err.name; D().keep(); } return; }
    if (el.id === "ttext") {
      const t = tplOfRoute(), k = here()[4]; if (!t || !k) return;
      const d = D().get(KEY(t.id), () => makeTpl(t));
      d.steps[k] = Object.assign({}, d.steps[k], { text: el.value }); D().keep();
      el.setAttribute("style", boxStyle(el.value));
      const p = document.getElementById("tprev"); if (p) p.textContent = SW.fillText(el.value, sample(ws(), t, d.previewStore || query().get("store") || "").vals);
    }
  });
  /* the text box remembers where the cursor was, for Insert field */
  document.addEventListener("focusout", e => { if (e.target && e.target.id === "ttext") caret = [e.target.selectionStart, e.target.selectionEnd]; });
  document.addEventListener("focusout", e => { if (e.target && e.target.id === "ttext") { const t = tplOfRoute(); if (t) SW.set({}); } });

  function insertSheet() {
    const t = tplOfRoute(); if (!t) return;
    SW.sheet.open({ title: "Insert field", desc: "The app fills these in for each driver and store.",
      body: `<div class="card radios">${SW.FIELDS.map(([f, what], i) => `<button class="rrow" type="button" data-sheet-act="${esc(f)}"${i ? "" : " data-first"}><span>${esc(f)}</span><span class="rw">${esc(what)}</span></button>`).join("")}</div>`,
      onAct: f => {
        const k = here()[4], d = D().get(KEY(t.id), () => makeTpl(t)), text = (d.steps[k] || {}).text || "";
        const [a, b] = caret && caret[0] != null ? caret : [text.length, text.length];
        d.steps[k] = Object.assign({}, d.steps[k], { text: text.slice(0, a) + f + text.slice(b) }); caret = [a + f.length, a + f.length];
        D().keep(); SW.sheet.close(true); SW.set({});
        setTimeout(() => { const ta = document.getElementById("ttext"); if (ta) { ta.focus(); try { ta.setSelectionRange(caret[0], caret[0]); } catch (err) {} } }, 0);
      } });
  }
  function storeSheet(t) {
    const w = ws(), r = reach(w, t), d = D().get(KEY(t.id), () => makeTpl(t));
    const rows = []; r.groups.forEach(g => SW.dayPlan(w, g).slots.forEach(s => { if (rows.some(x => x.sid === s.store.id)) return; rows.push({ sid: s.store.id, name: SW.storeShort(s.store.s, w.stores), who: s.driver ? s.driver.name : "No driver", start: s.store.start }); }));
    SW.sheet.open({ title: "Preview for", desc: "Pick the store whose driver and start time fill in the preview.",
      body: `<div class="card radios">${rows.map(x => `<button class="rrow" type="button" role="radio" aria-checked="${x.sid === sample(w, t, d.previewStore || "").sid}" data-sheet-act="${esc(x.sid)}"><span>${esc(x.name)}</span><span class="rw">${esc(SW.first(x.who) + (SW.mins(x.start) == null ? "" : " · " + SW.clock(x.start)))}</span></button>`).join("")}</div>`,
      onAct: sid => { d.previewStore = sid; D().keep(); SW.sheet.close(); SW.set({}); } });
  }
  function create() {
    if (SW.isSaving()) return;
    const d = D().get("tnew"); if (!d) return;
    const name = T(d.name);
    const msg = !name ? "Name the template, like Holiday or Evenings." : SW.templatesOf(ws()).some(t => T(t.name).toLowerCase() === name.toLowerCase()) ? "Another template is called " + name + ". Use a different name." : "";
    if (msg) { d.err = { name: msg }; D().keep(); SW.set({}); const f = document.getElementById("tname"); if (f) f.focus(); SW.say(msg); return; }
    const tid = d.tid, type = d.type;
    SW.saveDraft("tnew", () => {
      const groups = SW.groupsOf(ws());
      SW.toast(name + " created"); SW.say(name + " created");
      if (type === "dates" && groups.length === 1) SW.go("more/templates/" + tid + "/dates/" + groups[0].id, "replace");
      else if (type === "dates" && groups.length > 1) { SW.go("more/templates/" + tid, "replace"); setTimeout(() => pickGroupSheet(tid), 50); }
      else SW.go("more/templates/" + tid, "replace");
    });
  }
  SW.pickGroupSheet = pickGroupSheet;
  function pickGroupSheet(tid) {
    const w = ws(), groups = SW.groupsOf(w);
    SW.sheet.open({ title: "Which group?", desc: "A date override changes one group’s days.",
      body: `<div class="card radios">${groups.map((g, i) => `<button class="rrow" type="button" data-sheet-act="${esc(g.id)}"${i ? "" : " data-first"}><span>${esc(g.name)}</span><span class="rw">${esc(SW.plural(SW.groupInfo(w, g).stores.length, "store"))}</span></button>`).join("")}</div>`,
      onAct: gid => { SW.sheet.close(true); SW.go("more/templates/" + tid + "/dates/" + gid); } });
  }
})(window.SW);
