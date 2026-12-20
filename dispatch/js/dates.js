/* SolidWave Dispatch, batch 4 (part 2): date overrides. Screen 29 picks a few days on a calendar and the template a group runs on
   them (a holiday), and screen 67 shows each day before and after, with the usual days around it, before anything is saved.
   One group at a time; the day after shows how the usual week picks up again. Nothing here texts anyone. */
"use strict";
(function (SW) {
  const esc = SW.esc, I = SW.icon;
  const ws = () => SW.state.ws || {};
  const T = s => String(s == null ? "" : s).trim();
  const same = (a, b) => JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b);
  const ui = () => SW.ui;
  const D = () => SW.drafts;
  const KEY = (gid, oid) => "dates:" + gid + ":" + oid;
  const tname = (w, id) => id ? (SW.tplById(w, id) || {}).name || "A deleted template" : "Off";
  const longDay = s => SW.parseYmd(s).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  const shortDay = s => { const d = SW.parseYmd(s); return SW.DAYS[SW.dow(s)] + " " + d.getDate(); };
  const nDays = (a, b) => Math.round((SW.parseYmd(b) - SW.parseYmd(a)) / 864e5) + 1;

  function makeDates(g, tid, oid) {
    const o = SW.overridesOf(g).find(x => x.id === oid) || null, today = SW.todayIn(g.tz);
    return { kind: "dates", gid: g.id, oid: o ? o.id : oid, tid: o ? (o.tid || "") : (tid === "off" ? "" : tid), from: o ? o.from : "", to: o ? o.to : "",
      month: (o ? o.from : today).slice(0, 7), pick: o ? "done" : "", mark: SW.newId("m"), base: { overrides: SW.overridesOf(g) }, err: {} };
  }
  /* the group's other overrides that share a day with this one: they're replaced on those days, never left to whichever saved last */
  const overlaps = (g, d) => SW.overridesOf(g).filter(o => o.id !== d.oid && d.from && o.from <= d.to && o.to >= d.from);
  function newOverrides(g, d) {
    let list = SW.overridesOf(g).filter(o => o.id !== d.oid).map(o => Object.assign({}, o));
    const out = [];
    list.forEach(o => {   /* trim or split an overlapping one around the new days */
      if (o.to < d.from || o.from > d.to) { out.push(o); return; }
      if (o.from < d.from) out.push(Object.assign({}, o, { to: SW.addDays(d.from, -1) }));
      if (o.to > d.to) out.push(Object.assign({}, o, { id: o.from < d.from ? SW.newId("o") : o.id, from: SW.addDays(d.to, 1) }));
    });
    if (!d.remove) out.push({ id: d.oid, from: d.from, to: d.to, tid: d.tid || "" });
    return out.sort((a, b) => a.from < b.from ? -1 : 1);
  }
  SW.draftKind("dates", {
    problems: d => {
      const out = {};
      if (!d.remove && (!d.from || !d.to)) out.days = "Pick the first and last day on the calendar.";
      if (!d.remove && d.from && d.from < SW.todayIn((SW.groupById(ws(), d.gid) || {}).tz)) out.days = "Pick days from today on.";
      if (!d.remove && d.tid && !SW.tplById(ws(), d.tid)) out.tid = "That template was deleted. Pick another.";
      return out;
    },
    changes: d => [],
    dirty: d => !!(d.from || d.remove),
    what: () => "these dates",
    plan: d => {
      const w = ws(), g = SW.groupById(w, d.gid);
      if (!g) return { stale: "This group was deleted." };
      if (!same(SW.overridesOf(g), d.base.overrides)) return { stale: "This group’s dates were changed on another phone." };
      return { writes: [{ coll: "dispatchGroups", id: g.id, v: g.v | 0, data: Object.assign(SW.gFields(g), { overrides: newOverrides(g, d) }) }] };
    }
  });

  /* what the usual week does after the range: an off day, then the first working day and its template */
  function resumes(w, g, d) {
    let day = SW.addDays(d.to, 1), off = [];
    for (let i = 0; i < 8; i++) {
      const id = SW.weekOf(g)[SW.dow(day)], o = SW.overridesOf(g).find(x => x.id !== d.oid && x.from <= day && day <= x.to);
      const tid = o ? o.tid : id;
      if (tid && SW.tplById(w, tid)) return { off, day, tid };
      off.push(day); day = SW.addDays(day, 1);
    }
    return { off, day: "", tid: "" };
  }

  /* ---------- Screen 29: the days and the template ---------- */
  function calendar(w, g, d) {
    const [y, m] = d.month.split("-").map(Number), first = new Date(y, m - 1, 1), days = new Date(y, m, 0).getDate();
    const lead = (first.getDay() + 6) % 7, today = SW.todayIn(g.tz), week = SW.weekOf(g);
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push(`<span class="cd blank" aria-hidden="true"></span>`);
    for (let n = 1; n <= days; n++) {
      const day = d.month + "-" + String(n).padStart(2, "0"), sel = d.from && day >= d.from && day <= (d.to || d.from), past = day < today;
      const off = !week[SW.dow(day)];
      cells.push(`<button type="button" class="cd${sel ? " on" : ""}${off ? " off" : ""}${past ? " past" : ""}" data-day="${day}"${past ? ' disabled aria-disabled="true"' : ""} aria-pressed="${sel ? "true" : "false"}" aria-label="${esc(longDay(day) + (off ? ", usually off" : "") + (sel ? ", picked" : ""))}">${n}</button>`);
    }
    const label = new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
    const thisMonth = today.slice(0, 7);
    return `<div class="card cal" style="margin-top:16px">
  <div class="calh"><h2 id="calT">${esc(label)}</h2>
    <button class="cnav" type="button" data-dm="-1" aria-label="Previous month"${d.month <= thisMonth ? " disabled" : ""}>${I("back")}</button><button class="cnav" type="button" data-dm="1" aria-label="Next month">${I("right")}</button></div>
  <div class="cgrid" role="group" aria-labelledby="calT">${SW.DAYS.map(x => `<span class="cw" aria-hidden="true">${x[0]}</span>`).join("")}${cells.join("")}</div>
</div>`;
  }
  function pageDates(tid, gid, oid) {
    const w = ws(), g = SW.groupById(w, gid);
    if (!g) return ui().gonePage("This group isn’t here", "more/templates");
    const id = oid || "new", key = KEY(gid, id), d = D().get(key, () => makeDates(g, tid, oid || SW.newId("o"))), e = d.err || {};
    const list = SW.templatesOf(w).map(t => [t.id, t.name]).concat([["", "Off: no dispatch"]]);
    const range = d.from ? SW.rangeText(d.from, d.to || d.from) : "";
    const r = d.from && d.to ? resumes(w, g, d) : null;
    const back = r ? (r.off.length ? r.off.map(x => longDay(x)).join(" and ") + (r.off.length === 1 ? " stays off. " : " stay off. ") : "") + (r.tid ? tname(w, r.tid) + " resumes on " + longDay(r.day) + "." : "") : "";
    const over = d.from && d.to ? overlaps(g, d) : [];
    const n = d.from && d.to ? nDays(d.from, d.to) : 0;
    const body = `${calendar(w, g, d)}
${ui().ferr("days_e", e.days)}
<label class="fld" style="margin-top:24.95px"><span class="fl">Temporary template</span>${ui().select("dtpl", 'data-dd="tid"', "Temporary template", tname(w, d.tid) + (range ? " · " + range : ""), ui().opts(list, d.tid))}</label>${ui().ferr("tid_e", e.tid)}
${over.length ? `<div style="margin-top:14px">${ui().notice("amber", "alert", "These days already have dates", over.map(o => tname(w, o.tid) + " " + SW.rangeText(o.from, o.to)).join(", ") + " is replaced on the days that overlap.")}</div>` : ""}
${back ? `<div class="notice blue" style="margin-top:26px">${I("refresh")}<div class="nt"><div class="n1">Returns to the usual schedule</div><div class="n2">${esc(back)}</div></div></div>`
      : `<p class="helper" style="margin-top:22px">${esc(d.from ? "Now tap the last day." : "Tap the first day, then the last.")}</p>`}
${oid ? `<button class="textbtn danger" type="button" data-dd="remove" style="margin-top:18px">Remove these dates</button>` : ""}`;
    return SW.frame({ active: "more/templates", tab: "more", top: { title: "Date override", sub: g.name + " / " + new Date(+d.month.slice(0, 4), +d.month.slice(5) - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" }),
      back: "more/templates/" + (tid === "off" || !SW.tplById(w, tid) ? "" : tid), draft: key, tile: { href: "#/groups/" + g.id, icon: "calendar", label: "See " + g.name + "’s week" } },
      body, action: `<button class="btn primary" type="button" data-dd="review" data-key="${esc(key)}">${I("calendar")}<span>${esc(n ? "Review " + n + "-day change" : "Review the dates")}</span></button>` });
  }

  /* ---------- Screen 67: each day before and after, then apply ---------- */
  function pageImpact(tid, gid, oid) {
    const w = ws(), g = SW.groupById(w, gid), id = oid || "new", key = KEY(gid, id), d = D().get(key);
    if (!g) return ui().gonePage("This group isn’t here", "more/templates");
    const datesPath = "more/templates/" + tid + "/dates/" + gid + (oid ? "/" + oid : "");
    if (!d || (!d.remove && !(d.from && d.to))) { setTimeout(() => SW.go(datesPath, "replace"), 0); return ui().loadingPage("Holiday schedule", datesPath); }
    const info = SW.groupInfo(w, g), today = SW.todayIn(g.tz), se = d.saveErr || null, saving = SW.isSaving();
    /* what each day runs with these dates, and without them (the group's other dates still count) */
    const after = newOverrides(g, d), was = SW.overridesOf(g).filter(o => o.id !== d.oid);
    const run = (list, day) => { const o = list.find(x => x.from <= day && day <= x.to); return o ? (o.tid || "") : SW.weekOf(g)[SW.dow(day)]; };
    const from = d.remove ? (SW.overridesOf(g).find(o => o.id === d.oid) || {}).from : d.from, to = d.remove ? (SW.overridesOf(g).find(o => o.id === d.oid) || {}).to : d.to;
    const r = resumes(w, g, Object.assign({}, d, { from, to }));
    const days = [SW.addDays(from, -1)]; for (let x = from; x <= to; x = SW.addDays(x, 1)) days.push(x);
    r.off.forEach(x => days.push(x)); if (r.day) days.push(r.day);
    const rows = days.map((day, i) => {
      const now = run(after, day), usual = SW.weekOf(g)[SW.dow(day)], before = run(was, day), inside = day >= from && day <= to;
      const note = !inside ? (i === 0 ? "Usual schedule" : !now ? "No dispatch" : day === r.day ? "Usual schedule resumes" : "Usual schedule")
        : d.remove ? (now ? "Back to the usual schedule" : "No dispatch") : now === before ? "No change" : before && before !== usual ? "Replaces " + tname(w, before) + " dates" : !now ? "Day off instead of " + tname(w, usual) : usual ? "Replaces " + tname(w, usual) : "Adds a working day";
      return `<div class="irow"><span class="d">${esc(shortDay(day))}</span><span class="t${inside && !d.remove && now ? " hot" : ""}">${esc(tname(w, now))}</span><span class="n">${esc(note)}</span></div>`;
    }).join("");
    const touchesToday = from <= today && today <= to;
    const top = se && se.stale ? ui().notice("amber", "alert", "Changed on another phone", se.stale + " Start over to see the latest.")
      : se && se.msg ? ui().notice("red", "alert", "Not saved", se.msg)
      : touchesToday ? ui().notice("amber", "alert", "Today changes too", "Texts still to go out today follow the new template.")
      : ui().notice("green", "check", "No change to today", "Existing store start times stay in place.");
    const nd = nDays(from, to), title = d.remove ? "Remove dates" : (d.tid ? tname(w, d.tid) : "Day off") + " schedule";
    const body = `<div style="margin-top:17px">${ui().strip([{ v: String(nd), l: nd === 1 ? "Day" : "Days" }, { v: String(info.stores.length), l: info.stores.length === 1 ? "Store" : "Stores" }, { v: String(info.crew.length), l: info.crew.length === 1 ? "Driver" : "Drivers" }])}</div>
${ui().sec("Template changes", "", "margin-top:27.68px")}
<div class="card ilist" style="margin-top:11.32px">${rows}</div>
<div style="margin-top:20px">${top}</div>`;
    return SW.frame({ active: "more/templates", tab: "more", top: { title, sub: g.name + " / " + SW.rangeText(from, to), back: datesPath, tile: { href: "#/" + datesPath, icon: "calendar", label: "Back to the calendar" } },
      body, action: `<div class="btn-row"><button class="btn second h48" type="button" data-back="${esc(datesPath)}">Back</button><button class="btn ${d.remove ? "danger" : "primary"} h48${saving ? " busy" : ""}" type="button" data-dd="apply" data-key="${esc(key)}"${se && se.stale ? " disabled" : ""}>${d.remove ? "Remove dates" : "Apply holiday dates"}</button></div>` });
  }

  /* ---------- addresses ---------- */
  SW.datesView = r => {
    const [, , tid, , gid, x, y] = r;
    /* (batch 8) a group's holiday dates are automation rules */
    if (!SW.can("rules") || SW.preview.on) return ["more/templates/t/dates", () => SW.frame({ active: "more/templates", tab: "more", top: { title: "Date override", sub: (ws().company || "Your company") + " / " + SW.roleWord(), back: "more/templates/" + (tid === "off" ? "" : tid) }, body: `<div style="margin-top:17px">${SW.viewOnly("rules")}</div>` })];
    const oid = x && x !== "review" ? x : "";
    if (x === "review" || y === "review") return ["more/templates/t/dates/review", () => pageImpact(tid, gid, oid)];
    return ["more/templates/t/dates", () => pageDates(tid, gid, oid)];
  };

  /* ---------- taps ---------- */
  const keyHere = () => { const r = SW.route(); if (r[0] !== "more" || r[3] !== "dates") return ""; const oid = r[5] && r[5] !== "review" ? r[5] : "new"; return KEY(r[4], oid); };
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-day], [data-dm], [data-dd]"); if (!b || !document.getElementById("app").contains(b)) return;
    const key = b.dataset.key || keyHere(), d = D().get(key); if (!d) return;
    if (b.dataset.day && !b.disabled) {
      const day = b.dataset.day;
      if (!d.from || d.pick === "done") { d.from = day; d.to = ""; d.pick = "from"; }
      else if (day < d.from) { d.from = day; }
      else { d.to = day; d.pick = "done"; }
      if (d.err) delete d.err.days; D().keep(); SW.set({});
      SW.say(d.to ? "Picked " + SW.rangeText(d.from, d.to) : "First day " + longDay(d.from) + ". Now tap the last day.");
      return;
    }
    if (b.dataset.dm) { const [y, m] = d.month.split("-").map(Number), n = new Date(y, m - 1 + +b.dataset.dm, 1); d.month = n.getFullYear() + "-" + String(n.getMonth() + 1).padStart(2, "0"); D().keep(); SW.set({}); return; }
    const act = b.dataset.dd, r = SW.route();
    if (act === "review") {
      if (!d.from || !d.to) { d.err = { days: "Pick the first and last day on the calendar." }; D().keep(); SW.set({}); SW.say(d.err.days); return; }
      SW.go(r.slice(0, r[5] && r[5] !== "review" ? 6 : 5).join("/") + "/review"); return;
    }
    if (act === "remove") { d.remove = true; D().keep(); SW.go(r.slice(0, 6).join("/") + "/review"); return; }
    if (act === "apply") {
      if (SW.isSaving()) return;
      const g = SW.groupById(ws(), d.gid), what = d.remove ? "Dates removed" : SW.rangeText(d.from, d.to) + " set for " + (g ? g.name : "the group");
      SW.saveDraft(key, () => { SW.toast(what); SW.say(what); SW.backTo("more/templates/" + (r[2] === "off" ? "" : r[2])); });
    }
  });
  document.addEventListener("change", e => {
    const el = e.target; if (el.dataset.dd !== "tid") return;
    const d = D().get(keyHere()); if (!d) return;
    d.tid = el.value; if (d.err) delete d.err.tid; D().keep(); SW.set({});
  });
})(window.SW);
