/* SolidWave Dispatch, batch 5: the Inbox and group texts (phone screens 11–15, 55, 56, 64 and 66; 48 is the computer layout: later).
   11 the group's conversations, 12 one driver's conversation, 13 a route report that came by text, 14 a group text, 15 closing a
   store for one day, 55/56/66 a read-only copy of what the driver's own phone shows, 64 the original driver's conversation after a
   replacement. Everything reads the shared day (day.js), so the words and states agree with Morning and Schedule.
   Texting isn't live yet, so nothing here can text anyone: while a practice morning runs for the group's day, a text written here
   becomes a practice record (kept on this page only, labeled Simulation); otherwise the page says plainly that texts wait for live
   texting. Closing a store is a real Dispatch record (that day's plan), saved through SW.data.commit. The tracker is only read. */
"use strict";
(function (SW) {
  const esc = SW.esc, I = SW.icon;
  const ws = () => SW.state.ws || {};
  const ui = () => SW.ui;
  const T = s => String(s == null ? "" : s).trim();
  const query = () => new URLSearchParams(location.hash.split("?")[1] || "");
  const me = () => (SW.state.user || {}).uid || "";
  SW.addIcons({ pause: "M8 5v14M16 5v14", up: "M12 20V4m-6 6 6-6 6 6", image: "M3 4h18v16H3z M3 17l6-6 5 5 3-3 4 4 M16 8a1.2 1.2 0 1 0 .01 0" });

  /* ---------- people, groups and the day a conversation is read against ---------- */
  const driverOf = id => (ws().drivers || []).find(d => d.id === id) || null;
  const nameOf = id => T((driverOf(id) || {}).name) || "A driver";
  const firstOf = id => SW.first(nameOf(id)) || "the driver";
  const avOf = (id, cls) => ui().av(driverOf(id) || { id, name: "" }, cls);
  const crewOf = (w, g) => SW.groupInfo(w, g).crew;
  /* the group a driver's conversation belongs to: the one on screen if they're in its crew, or another group they're in */
  function groupFor(w, id) {
    const cur = SW.currentGroup();
    if (cur && crewOf(w, cur).some(c => c.id === id)) return cur;
    return SW.groupsOf(w).find(g => crewOf(w, g).some(c => c.id === id)) || null;
  }
  /* the group's today (in its own time zone), or the practice morning's day while one runs for that group */
  function ctxOf(w, g) {
    const tz0 = SW.deviceTz() || "America/New_York";
    if (!g) return { g: null, day: SW.todayIn(tz0), prac: false, now: SW.now(), tz: tz0, ds: null };
    const prac = SW.practiceFor(g.id), day = prac ? SW.practice.day : SW.todayIn(g.tz);
    return { g, day, prac, now: SW.nowFor(g.id, day), tz: g.tz || tz0, ds: SW.dayState(w, g, day) };
  }
  const storeName = (w, s) => SW.storeShort(s.store.s, w.stores);
  const unitOf = s => { if (!s) return ""; const t = s.truck || (ws().trucks || []).find(x => x.id === s.truckId); return (t && T(t.unit)) || ""; };
  /* whether a driver can be texted: only once their phone is in the sign-ups (ws.consent) and not in the opt-outs (ws.stopped).
     Three plain states: signed up (green), not signed up (gray: no sign-up, or no mobile number) and opted out (red: texted STOP).
     The phone is looked up as the texting list (ws.roster) writes it and as the tracker's driver record has it */
  function consentOf(w, d) {
    if (!d) return { k: "none", tone: "amber", label: "Not signed up", why: "No longer in the tracker", box: "No longer in the tracker" };
    const r = ((w.roster && w.roster.drivers) || []).find(x => x && x.id === d.id);
    const phones = [r && r.phone, d.phone, SW.e164(d.phone)].filter(Boolean);
    const has = m => phones.some(p => !!(m || {})[p]);
    if (has(w.stopped)) return { k: "out", tone: "red", label: "Opted out", why: "Opted out: texted STOP", box: "Opted out: texted STOP" };
    if (!SW.e164(d.phone) && !(r && SW.e164(r.phone))) return { k: "nophone", tone: "amber", label: "Not signed up", why: "No mobile number in the tracker", box: "No mobile number in the tracker" };
    if (!has(w.consent)) return { k: "no", tone: "amber", label: "Not signed up", why: "Not signed up for texts", box: "Not signed up for texts: call instead" };
    return { k: "yes", tone: "green", label: "Signed up", why: "", box: "" };
  }
  const cantText = (w, d) => consentOf(w, d).why;
  /* the driver's view: why nothing new reaches their phone */
  const noNewTexts = (cs, first) => cs.k === "out" ? first + " opted out (texted STOP), so no new texts reach them."
    : cs.k === "nophone" ? "There’s no mobile number in the tracker, so no texts reach " + first + "."
    : cs.k === "none" ? "No new texts reach this driver." : first + " hasn’t signed up for texts, so no new texts reach them.";

  /* ---------- times ---------- */
  const clockAt = (ms, tz) => SW.clock(SW.hm(SW.minsAt(ms, tz)));   /* "4:30 AM" */
  const dayShort = day => SW.parseYmd(day).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });   /* "Mon, Dec 21" */
  const dayLong = day => SW.parseYmd(day).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });   /* "Wednesday, Dec 23" */
  const monthDay = day => SW.parseYmd(day).toLocaleDateString("en-US", { month: "short", day: "numeric" });   /* "Dec 22" */
  const between = (a, b) => Math.round((SW.parseYmd(b) - SW.parseYmd(a)) / 864e5);
  /* a row's time: 4:43 today, the weekday for the days before ("Sun 6:12 PM"), the date for older ones */
  function rowTime(ms, cx) {
    const d = SW.dayAt(ms, cx.tz), back = between(d, SW.dayAt(cx.now, cx.tz));
    if (back <= 0) return { t: SW.clockShort(SW.minsAt(ms, cx.tz)), said: clockAt(ms, cx.tz) };
    if (back < 7) return { t: SW.DAYS[SW.dow(d)] + " " + clockAt(ms, cx.tz), said: SW.DAYS_LONG[SW.dow(d)] + " " + clockAt(ms, cx.tz) };
    return { t: monthDay(d), said: dayLong(d) };
  }
  /* a day's divider: "Today · Mon, Dec 21", with the time zone when the account's groups use more than one */
  const zonesOf = w => [...new Set(SW.groupsOf(w).map(g => g.tz).filter(Boolean))];
  function dayDivider(w, day, cx) {
    const back = between(day, SW.dayAt(cx.now, cx.tz));
    return (back === 0 ? "Today · " : back === 1 ? "Yesterday · " : "") + dayShort(day) + (zonesOf(w).length > 1 ? " · " + SW.tzName(cx.tz) + " time" : "");
  }

  /* ---------- a conversation: one driver's texts both ways, across days (SW.threadFor) ---------- */
  const wordOf = e => { const x = String(e.word || "other"); return x.toLowerCase() === "other" ? "other" : x.toUpperCase(); };
  const hasData = e => !!e.data && typeof e.data === "object" && ["miles", "stops", "fuel"].some(k => e.data[k] != null && e.data[k] !== "");
  const hasMedia = e => Array.isArray(e.media) && e.media.some(m => m && (m.name || m.type));
  /* practice saves nothing, so what's been read or answered during one is kept on this page */
  const pracSeen = {}, pracDone = {};
  function threadOf(w, id, cx) {
    const raw = SW.threadFor(w, id, cx.prac ? { practice: true } : null).filter(e => e.at <= cx.now);
    const all = cx.prac ? SW.practice.events : (w.events || []);
    const texts = new Set(raw.filter(e => e.kind === "text").map(e => e.id)), seen = new Set(raw.map(e => e.id));
    const pool = raw.concat(all.filter(e => e && e.kind === "status" && texts.has(e.ref) && !seen.has(e.id) && e.at <= cx.now)).sort(SW.eventOrder);
    const msgs = raw.filter(e => e.kind === "text" || e.kind === "reply");
    const st = {}, why = {};
    msgs.forEach(m => { if (m.kind === "text") st[m.id] = SW.deliveryOf(pool, m.id); });
    pool.forEach(e => { if (e.kind === "status" && e.ref && e.why) why[e.ref] = e.why; });
    const tdoc = cx.prac ? { read: pracSeen[id] || 0, done: pracDone[id] || [] } : ((w.threads || {})[id] || null);
    const late = cx.ds ? cx.ds.late.filter(x => x.driverId === id) : [];
    const report = reportOf(msgs, cx);
    const needs = needsOf(msgs, tdoc, late, report);
    const read = (tdoc && tdoc.read) || 0;
    /* a dot asks for attention: a reply after the last look that needs a person (a question, a late reply) or brings a route report */
    const unread = msgs.filter(e => e.kind === "reply" && e.at > read && (needs.indexOf(e) >= 0 || (report && report.ids.has(e.id))));
    return { id, msgs, st, why, tdoc, late, report, needs, unread, last: msgs[msgs.length - 1] || null };
  }
  /* "Needs reply": a reply that isn't a reply word, with no later text from a person, unless it's marked answered; and a late reply
     until it's resolved. A route report waits for review instead */
  function needsOf(msgs, tdoc, late, report) {
    const done = new Set((tdoc && tdoc.done) || []), lateBy = {};
    late.forEach(x => { lateBy[x.id] = x; });
    return msgs.filter((e, i) => {
      if (e.kind !== "reply" || done.has(e.id) || (report && report.ids.has(e.id))) return false;
      if (lateBy[e.id]) return !lateBy[e.id].resolved;
      if (wordOf(e) !== "other") return false;
      return !msgs.slice(i + 1).some(x => x.kind === "text" && x.auto !== true);
    });
  }
  /* a route report: after the day's DONE (or the app's finish text), the replies that carry miles, stops, fuel or a picture.
     The numbers come in the reply's data, read by the texting helper (batch 9); nothing here reads them out of the words */
  function reportOf(msgs, cx) {
    if (!cx.day) return null;
    const today = msgs.filter(e => e.day === cx.day);
    const i0 = today.findIndex(e => (e.kind === "reply" && wordOf(e) === "DONE") || (e.kind === "text" && e.step === "finish"));
    if (i0 < 0) return null;
    const parts = today.slice(i0).filter(e => e.kind === "reply" && (hasData(e) || hasMedia(e)));
    if (!parts.length) return null;
    const vals = { miles: null, stops: null, fuel: null };
    parts.forEach(e => { if (hasData(e)) Object.keys(vals).forEach(k => { const v = e.data[k]; if (v != null && v !== "" && isFinite(Number(v))) vals[k] = Number(v); }); });
    return { start: today[i0], parts, vals, pics: parts.filter(hasMedia), words: parts.filter(e => T(e.body)), ids: new Set(parts.map(e => e.id)), last: parts[parts.length - 1] };
  }
  /* a driver's route report for one day, by screen 13's rules (the replies after DONE that carry miles, stops, fuel or a picture), for
     Review the day (batch 7): { start, parts, vals: { miles, stops, fuel }, pics, words, ids, last }, or null when none came */
  SW.routeReport = (w, g, driverId, day) => {
    if (!g || !day) return null;
    const prac = !!SW.practiceFor(g.id) && SW.practice.day === day;
    const cx = { g, day, prac, now: SW.nowFor(g.id, day), tz: g.tz || SW.deviceTz() || "America/New_York", ds: SW.dayState(w, g, day) };
    return threadOf(w, driverId, cx).report;
  };
  /* the newest message is the app's own (an automatic text, or a reply word it already acted on) */
  const isAuto = t => { const e = t.last; if (!e) return false; if (e.kind === "text") return e.auto === true; return wordOf(e) !== "other" && !t.late.some(x => x.id === e.id) && !(t.report && t.report.ids.has(e.id)) && !hasMedia(e); };

  /* ---------- where the driver is today (from the day's state) ---------- */
  function placeOf(cx, id) {
    const ds = cx.ds; if (!ds) return { kind: "none" };
    const s = ds.slots.find(x => x.driverId === id); if (s) return { kind: "slot", s };
    const lost = ds.slots.find(x => x.was === id);
    if (lost) return { kind: lost.reason === "away" ? "away" : lost.driverId ? "replaced" : "out", s: lost };
    const b = ds.standby.find(x => x.driverId === id); if (b) return { kind: "standby", b };
    return { kind: (ds.plan.away || []).indexOf(id) >= 0 ? "awayoff" : "off" };
  }
  function roleText(w, cx, id) {
    const p = placeOf(cx, id);
    if (p.kind === "slot") return storeName(w, p.s) + (unitOf(p.s) ? " · Truck " + unitOf(p.s) : "");
    if (p.kind === "replaced") return storeName(w, p.s) + " · Replaced by " + firstOf(p.s.driverId);
    if (p.kind === "out") return storeName(w, p.s) + " · Replied OUT";
    if (p.kind === "standby") return p.b.state === "released" ? "Released from standby" : "Standby";
    if (p.kind === "away" || p.kind === "awayoff") return "Away today";
    return p.kind === "off" ? "Off today" : "";
  }
  const tones = { green: "success", blue: "link", slate: "ink-2", gray: "ink-2", amber: "attention", red: "critical", violet: "standby" };

  /* ---------- small shared pieces ---------- */
  const mediaWord = m => /screen/i.test(T(m && m.type) + " " + T(m && m.name)) ? "Screenshot" : /^image\//i.test(T(m && m.type)) || /photo|picture|image/i.test(T(m && m.type)) ? "Picture" : "File";
  const mediaName = m => T(m && m.name).replace(/\.(png|jpe?g|gif|heic|webp|pdf)$/i, "") || mediaWord(m);
  const mediaUrl = m => { const u = T(m && m.url); return /^(https:|data:image\/|blob:)/i.test(u) ? u : ""; };
  const simBand = () => `<div class="ibx-sim" role="note"><span class="pill violet"><span class="dot" aria-hidden="true"></span>Simulation</span><span class="st">Practice morning · nothing is texted or saved</span></div>`;
  const emptyBlock = (icon, h, p, extra) => `<div class="empty">${I(icon, "big")}<h2>${esc(h)}</h2>${p ? `<p>${esc(p)}</p>` : ""}${extra || ""}</div>`;
  const failBlock = (h, p) => `<div class="empty"><h2>${esc(h)}</h2><p>${esc(p || "Check the internet connection, then try again. Nothing was changed.")}</p><button class="btn second h48" type="button" data-act="retry">Try again</button></div>`;
  const loadingBlock = label => `<div class="empty" aria-busy="true"><div class="spinner" role="status" aria-label="${esc(label)}"></div></div>`;
  const words = n => ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][n] || String(n);
  const WHY = { "permission-denied": "This account can’t save that.", unavailable: "No connection.", "deadline-exceeded": "The connection is slow.", "failed-precondition": "No connection.", "signed-out": "You’re signed out." };
  const frame = (top, body, action) => SW.frame({ active: "inbox", top, body, action });

  /* ---------- Screen 11: the inbox ---------- */
  const VIEWS = [["all", "All texts"], ["reply", "Needs reply"], ["auto", "Automated"]];
  let view = "all", q = "", listGid = "";
  function listModel(w, g) {
    const cx = ctxOf(w, g);
    const rows = crewOf(w, g).map(d => { const t = threadOf(w, d.id, cx); return t.last ? Object.assign(t, { d }) : null; }).filter(Boolean);
    rows.sort((a, b) => b.last.at - a.last.at || SW.eventOrder(b.last, a.last) || T(a.d.name).localeCompare(T(b.d.name)));
    return { cx, rows };
  }
  function excerpt(e) {
    if (e.kind === "reply") {
      const pic = hasMedia(e) ? e.media.filter(Boolean)[0] : null;
      return T(e.body) || (pic ? mediaName(pic) + " · " + mediaWord(pic) : wordOf(e) === "other" ? "A text with no words" : wordOf(e));
    }
    const who = e.auto ? "Auto: " : e.step === "group" ? "Group text: " : e.by && e.by === me() ? "You: " : "Dispatch: ";
    return who + (T(e.body) || "A text");
  }
  function shown(m) {
    const qq = T(q).toLowerCase();
    return m.rows.map(r => {
      let hit = null;
      if (qq && T(r.d.name).toLowerCase().indexOf(qq) < 0) {
        hit = r.msgs.slice().reverse().find(e => T(e.body).toLowerCase().indexOf(qq) >= 0 || (e.media || []).some(x => T(x && x.name).toLowerCase().indexOf(qq) >= 0)) || null;
        if (!hit) return null;
      }
      if (view === "reply" && !r.needs.length) return null;
      if (view === "auto" && !isAuto(r)) return null;
      return { r, hit };
    }).filter(Boolean);
  }
  function rowHtml(m, x) {
    const r = x.r, e = x.hit || r.last, tm = rowTime(e.at, m.cx), unread = r.unread.length > 0;
    const s = m.cx.ds && m.cx.ds.slots.find(z => z.driverId === r.id && z.accepted), cs = consentOf(ws(), r.d);
    const ex = excerpt(e);
    const href = "#/inbox/" + encodeURIComponent(r.id) + (x.hit ? "?at=" + encodeURIComponent(e.id) : "");
    const said = [r.d.name, unread ? "unread" : "", ex, tm.said, s ? "accepted truck " + unitOf(s) : "", cs.k !== "yes" ? cs.why : "", r.needs.length ? "needs a reply" : ""].filter(Boolean).join(", ");
    const flags = (unread ? `<span class="udot" aria-hidden="true"></span>` : "") + (s ? `<span class="ipill green">Accepted</span>` : "") + (cs.k !== "yes" ? `<span class="ipill ${cs.tone}">${esc(cs.label)}</span>` : "");
    return `<a class="ibx-row${unread ? " unread" : ""}" href="${esc(href)}" aria-label="${esc(said)}">${avOf(r.id)}
  <span class="rt"><span class="nm">${esc(r.d.name)}</span><span class="ex">${esc(ex)}</span></span>
  <span class="rs"><span class="tm">${esc(tm.t)}</span>${flags ? `<span class="fl">${flags}</span>` : ""}</span>
</a>`;
  }
  function listBody(m) {
    const list = shown(m);
    if (list.length) return `<div class="card ibx-list" id="ibxList">${list.map(x => rowHtml(m, x)).join("")}</div>`;
    const qq = T(q);
    const msg = !m.rows.length ? (m.cx.prac ? ["No practice texts yet", "Texts from the practice morning show here as it runs."] : ["No texts yet", "Texts with " + m.cx.g.name + "’s crew show here. Texting isn’t live yet: practice mornings show theirs while they run."])
      : qq ? ["Nothing matches “" + qq + "”", "Search finds a driver’s name or words in their texts."]
      : view === "reply" ? ["Nothing needs a reply", "Driver questions show here until someone answers."]
      : ["No automatic texts yet", "Texts the app sent, and replies it already counted, show here."];
    return `<div class="card ibx-list ibx-none" id="ibxList"><h2>${esc(msg[0])}</h2><p>${esc(msg[1])}</p></div>`;
  }
  function pageList() {
    const w = ws(), g = SW.currentGroup();
    const top = (sub, html, tile) => ({ title: "Inbox", sub, subHtml: html, tile });
    if (!g) return frame(top("No groups yet"), emptyBlock("message", "No groups yet", "A group is the stores that share one crew. Its drivers’ texts show here.", `<a class="btn primary h48" href="#/groups/new">${I("plus")}<span>Set up a group</span></a>`));
    if (listGid !== g.id) { listGid = g.id; q = ""; view = "all"; }
    const m = listModel(w, g), n = m.rows.length;
    const count = SW.plural(n, "conversation");
    const body = `${m.cx.prac ? simBand() : ""}
<label class="ibx-search"><span class="sr-only">Search drivers or messages</span>${I("search")}<input class="in" id="ibxq" type="search" value="${esc(q)}" placeholder="Search drivers or messages" autocomplete="off" spellcheck="false" enterkeyhint="search"></label>
<div class="seg ibx-seg" role="tablist" aria-label="Show">${VIEWS.map(([k, l]) => `<button type="button" role="tab" aria-selected="${view === k}" aria-controls="ibxList" data-ib="view" data-v="${k}">${l}</button>`).join("")}</div>
<div id="ibxWrap">${listBody(m)}</div>`;
    const may = canMsg() || m.cx.prac;
    return frame(top(g.name + " / " + count, `<span class="ibx-sub">${SW.groupPick(g, count)}</span>`, may ? { act: "ibx-compose", icon: "pencil", label: "New message to one driver" } : null),
      body, may ? `<a class="btn primary" href="#/inbox/group">${I("people")}<span>Message a group</span></a>` : "");
  }
  /* searching redraws the list only, so the keyboard stays put */
  document.addEventListener("input", e => {
    if (!e.target || e.target.id !== "ibxq") return;
    q = e.target.value;
    const w = ws(), g = SW.currentGroup(), box = document.getElementById("ibxWrap"); if (!g || !box) return;
    box.innerHTML = listBody(listModel(w, g));
  });

  /* ---------- Screen 12 (and 13, 64): one driver's conversation ---------- */
  const drafts = {}, outbox = {}, doneBusy = {}, pauseBusy = {};
  /* how a reply would go: not at all to a driver who can't be texted (not even as practice), as practice, live (once the texting
     service is verified), or not yet */
  /* (batch 8) "noaccess": this person's access doesn't include messaging drivers (practice still works: it saves and texts nothing) */
  const canMsg = () => SW.can("message") && !SW.preview.on;
  const modeOf = (w, cx, id) => (cantText(w, driverOf(id)) ? "cant" : !cx.g ? "nogroup" : cx.prac ? "practice" : !canMsg() ? "noaccess" : SW.textingLive(w) ? "live" : "off");
  const pausedNow = (p, cx) => !!(p && p.at && (!p.until || p.until > cx.now));
  /* the system's own notes between the texts (not texts to the driver, and not counted as texts): someone else took their truck,
     a late reply reviewed */
  function marks(w, cx, id) {
    const out = [], ds = cx.ds; if (!ds) return out;
    ds.slots.forEach(s => {
      if (s.was !== id || !s.driverId || !s.accepted) return;
      const t = clockAt(s.accepted.at, cx.tz), u = unitOf(s) ? "truck " + unitOf(s) : storeName(w, s) + "’s truck";
      out.push({ at: s.accepted.at, tone: "green", text: s.accepted.manual ? firstOf(s.driverId) + " was given " + u + " at " + t : firstOf(s.driverId) + " accepted " + u + " at " + t });
    });
    const mine = new Set(ds.late.filter(x => x.driverId === id).map(x => x.id));
    ds.events.forEach(e => { if (e.kind === "resolve" && mine.has(e.ref)) out.push({ at: e.at, tone: "gray", text: "Late reply reviewed at " + clockAt(e.at, cx.tz) }); });
    return out.sort((a, b) => a.at - b.at);
  }
  function metaOut(e, t, cx) {
    const st = t.st[e.id] || e.status || "sent";
    const who = e.auto ? "Auto" : e.step === "group" ? "Group text" : "Manual";
    const what = st === "queued" ? "Waiting to send" : st === "sent" && !cx.prac ? "Sent, no delivery receipt yet" : st === "failed" ? "Not delivered" + (t.why[e.id] ? ": " + t.why[e.id] : "") : "";
    return { text: [cx.prac ? "Simulation" : "", who, what, clockAt(e.at, cx.tz)].filter(Boolean).join(" · "), bad: st === "failed", said: (e.auto ? "Automatic text" : who) + ", " + (st === "delivered" ? "delivered" : what || "sent") + ", " + clockAt(e.at, cx.tz) };
  }
  function fileTile(e, m, i, cx, side) {
    const label = mediaName(m), kind = mediaWord(m), time = clockAt(e.at, cx.tz);
    return `<button class="card ibx-file ${side}" type="button" data-ib="pic" data-ev="${esc(e.id)}" data-i="${i}" aria-label="${esc("Open " + label + ", " + kind.toLowerCase() + " from " + time)}">
  <span class="itile tint-blue">${I("image")}</span><span class="tx"><span class="t1">${esc(label)}</span><span class="t2">${esc(kind + " · " + time)}</span></span>${I("right", "go")}</button>`;
  }
  function msgHtml(w, e, t, cx, o) {
    const body = T(e.body), pics = (e.media || []).filter(Boolean);
    if (e.kind === "text") {
      const mt = metaOut(e, t, cx);
      return `<li class="ibx-m out${!body ? " fo" : ""}" data-ev="${esc(e.id)}">${body ? `<div class="bub"><span class="t">${esc(e.body)}</span></div>` : ""}${pics.map((m, i) => fileTile(e, m, i, cx, "out")).join("")}
  <p class="meta${mt.bad ? " bad" : ""}"><span class="sr-only">${esc(mt.said)}. </span><span aria-hidden="true">${esc(mt.text)}</span></p></li>`;
    }
    const time = clockAt(e.at, cx.tz), need = o.needs.indexOf(e) >= 0 && !t.late.some(x => x.id === e.id) && (canMsg() || cx.prac);
    const doneBtn = need ? `<button class="ibx-done${doneBusy[e.id] ? " busy" : ""}" type="button" data-ib="done" data-id="${esc(e.id)}"${doneBusy[e.id] ? ' aria-busy="true"' : ""}>No reply needed</button>` : "";
    return `<li class="ibx-m in${o.hl === e.id ? " hl" : ""}${!body ? " fo" : ""}" data-ev="${esc(e.id)}">${body ? `<div class="bub"><span class="sr-only">${esc(nameOf(e.driverId))}: </span><span class="t">${esc(e.body)}</span></div>` : ""}${pics.map((m, i) => fileTile(e, m, i, cx, "in")).join("")}
  ${body || doneBtn ? `<div class="ibx-mrow"><p class="meta">${esc(time)}</p>${doneBtn}</div>` : ""}</li>`;
  }
  function pendingHtml(it) {
    const st = it.state, said = st === "sending" ? (it.prac ? "Adding…" : "Saving…") : st === "saved" ? "Waiting to send" : st === "stale" ? "Another phone changed this morning first. Look again, then send." : "Not sent. " + (it.why || "");
    const tools = st === "failed" || st === "stale" ? `<span class="pt"><button class="link" type="button" data-ib="retry" data-id="${esc(it.ev.id)}">${st === "stale" ? "Send again" : "Retry"}</button><button class="link" type="button" data-ib="discard" data-id="${esc(it.ev.id)}">Remove</button></span>` : "";
    const pic = (it.ev.media || [])[0];
    return `<li class="ibx-m out pend ${st}" data-ev="${esc(it.ev.id)}"><div class="bub"><span class="t">${esc(it.ev.body || (pic ? mediaName(pic) + " · " + mediaWord(pic) : ""))}</span></div>
  <p class="meta${st === "failed" ? " bad" : st === "stale" ? " warn" : ""}"${st === "failed" || st === "stale" ? ' role="alert"' : ""}>${esc([it.prac ? "Simulation" : "", "Manual", said].filter(Boolean).join(" · "))}</p>${tools}</li>`;
  }
  function msgsHtml(w, id, t, cx, o) {
    const out = [], mk = marks(w, cx, id); let day = "", k = 0;
    const divider = at => { const d = SW.dayAt(at, cx.tz); if (d !== day) { day = d; out.push(`<li class="ibx-day">${esc(dayDivider(w, d, cx))}</li>`); } };
    const mark = x => { divider(x.at); out.push(`<li class="ibx-sys ${x.tone}">${esc(x.text)}</li>`); };
    t.msgs.forEach(e => {
      while (k < mk.length && mk[k].at < e.at) mark(mk[k++]);
      divider(e.at); out.push(msgHtml(w, e, t, cx, o));
    });
    while (k < mk.length) mark(mk[k++]);
    const have = new Set(t.msgs.map(e => e.id));
    (outbox[id] || []).filter(it => !have.has(it.ev.id)).forEach(it => { divider(it.ev.at); out.push(pendingHtml(it)); });
    return out.join("");
  }
  /* the line pinned under the header: the authoritative outcome for this driver today */
  function stripOf(w, cx, p, cs) {
    const truck = key => `<a class="link" href="#/morning/truck/${esc(encodeURIComponent(key))}">View truck</a>`;
    /* (a driver who can't be texted never got the texts, so their silence or a failed text isn't news about them) */
    const noTexts = cs && cs.k !== "yes" ? { tone: cs.tone, text: cs.k === "out" ? "Opted out of texts" : cs.k === "nophone" ? "No mobile number" : "Not signed up for texts" } : null;
    if (p.kind === "slot") { const s = p.s, look = s.state === "backup" ? ["green", "Backup accepted"] : noTexts && (s.state === "noreply" || s.state === "delivery" || s.state === "notext") ? [noTexts.tone, noTexts.text] : [s.tone, s.label]; return { tone: look[0], text: look[1], link: truck(s.key) }; }
    if (p.kind === "out") return { tone: "red", text: "Replied OUT · truck still open", link: truck(p.s.key) };
    if (p.kind === "standby") {
      const b = p.b;
      if (b.state === "offered" && b.offer) return { tone: "amber", text: "Offer sent · reply by " + clockAt(b.offer.until, cx.tz), link: truck(b.slotKey) };
      if (b.state === "released") return { tone: "gray", text: "Released from standby", link: "" };
      if (b.state === "out") return { tone: "red", text: "Not available today", link: "" };
      return { tone: "violet", text: b.readyAt ? "On standby · ready" : "On standby", link: "" };
    }
    if (p.kind === "away") return { tone: "gray", text: "Away today", link: truck(p.s.key) };
    return null;
  }
  function callTile(d) {
    const ph = SW.e164(d && d.phone);
    return ph ? { href: "tel:" + ph, icon: "phone", label: "Call " + (SW.first(d.name) || "the driver") } : { act: "ibx-nophone", icon: "phone", label: "No phone number for " + (SW.first(d && d.name) || "this driver") };
  }
  let pendingRead = null;
  function pageThread(id) {
    const w = ws(), d = driverOf(id);
    if (!d) return frame({ title: "Inbox", sub: "Texts", back: "inbox" }, emptyBlock("message", "This driver isn’t here", "They may have been removed in the tracker.", `<a class="btn second h48" href="#/inbox">Go to Inbox</a>`));
    const g = groupFor(w, id);
    if (w.dayfail) return frame({ title: d.name, sub: g ? g.name : "Texts", back: "inbox", tile: callTile(d) }, failBlock("History couldn’t load"));
    const cx = ctxOf(w, g), t = threadOf(w, id, cx), p = placeOf(cx, id), first = SW.first(d.name) || "the driver";
    const late = t.late.find(x => !x.resolved), rep = t.report, mode = modeOf(w, cx, id);
    /* the header: who, where today, one shortcut */
    let sub, tile = callTile(d);
    const store = p.s ? storeName(w, p.s) : "";
    if (rep && p.s) sub = store + " / End of route";
    else if (p.kind === "replaced") sub = store + " / Replaced by " + firstOf(p.s.driverId);
    else if (p.kind === "slot") sub = store + (unitOf(p.s) ? " / Truck " + unitOf(p.s) : " / No truck set");
    else if (p.kind === "out") sub = store + " / Replied OUT";
    else if (p.kind === "away") sub = store + " / Away today";
    else if (p.kind === "standby") sub = (g ? g.name : "") + " / Standby";
    else if (p.kind === "off" || p.kind === "awayoff") sub = (g ? g.name : "") + (p.kind === "off" ? " / Off today" : " / Away today");
    else sub = "Not in a group’s crew";
    if (late && p.s) tile = { href: "#/morning/truck/" + encodeURIComponent(p.s.key), icon: "truck", label: "Open truck " + (unitOf(p.s) || storeName(w, p.s)) };
    else if (rep) tile = { act: "ibx-report", icon: "doc", label: "Open " + first + "’s route report" };
    const cs = consentOf(w, d), strip = !late && !rep ? stripOf(w, cx, p, cs) : null;
    const needs = t.needs, lastNeed = needs[needs.length - 1], lastMsg = t.msgs[t.msgs.length - 1];
    const color = s => `var(--${tones[s.tone] || "ink-2"})`;
    const pin = cx.prac || strip ? `<div class="ibx-pin">${cx.prac ? simBand() : ""}${strip ? `<div class="ibx-strip"><span class="sd" style="color:${color(strip)}" aria-hidden="true"></span><span class="sl" style="color:${color(strip)}">${esc(strip.text)}</span>${strip.link}</div>` : ""}</div>` : "";
    const list = t.msgs.length || (outbox[id] || []).length ? `<ol class="ibx-msgs${pin ? "" : " nopin"}" aria-label="${esc("Texts with " + d.name)}">${msgsHtml(w, id, t, cx, { needs, hl: query().get("at") || "" })}</ol>`
      : `<div class="ibx-none flat"><h2>No texts yet</h2><p>${esc(mode === "off" ? "Texts with " + first + " show here once texting is live, or while a practice morning runs." : "Texts with " + first + " show here.")}</p></div>`;
    const see = t.msgs.length ? `<p class="ibx-see"><a class="link" href="#/inbox/${esc(encodeURIComponent(id))}/phone">See what ${esc(first)} sees</a></p>` : "";
    /* the unanswered question stays by the box: repeated here when later texts pushed it up */
    const ask = lastNeed && lastMsg && lastNeed !== lastMsg && !late && (canMsg() || cx.prac) ? `<div class="card ibx-ask"><div class="ak"><span class="k">${esc("Waiting for an answer · " + clockAt(lastNeed.at, cx.tz))}</span><span class="q">“${esc(T(lastNeed.body) || "A picture")}”</span></div><button class="link" type="button" data-ib="done" data-id="${esc(lastNeed.id)}">No reply needed</button></div>` : "";
    let lateBox = "";
    if (late) {
      const s = cx.ds.slots.find(x => x.key === late.slotKey);
      const line = late.open ? (s ? storeName(w, s) : "The truck") + " still has no driver. Review before responding." : (s && s.driverId ? firstOf(s.driverId) : "Someone else") + " is already assigned. Review before responding.";
      lateBox = `<a class="notice amber ibx-late" href="#/morning/late/${esc(encodeURIComponent(late.id))}">${I("warn")}<div class="nt"><div class="n1">Late reply</div><div class="n2">${esc(line)}</div></div>${I("right", "go")}</a>`;
    }
    let repBox = "";
    if (rep && !late) {
      const v = rep.vals, cell = (val, l, money) => val == null ? `<div class="c unknown"><div class="v">Unknown</div><div class="l">${esc(l)}</div></div>` : `<div class="c"><div class="v">${esc(money ? SW.moneyShort(val) : String(val))}</div><div class="l">${esc(l)}</div></div>`;
      /* (an amount shows only with the money switch; the driver's own words stay in the conversation) */
      const fuelOk = SW.can("money");
      const missing = ["miles", "stops"].concat(fuelOk ? ["fuel"] : []).filter(k => v[k] == null);
      repBox = `${ui().sec("Extracted from texts", `<button class="link" type="button" data-ib="report">Review</button>`, "")}
<div class="card ibx-figs"><div class="row${fuelOk ? "" : " two"}">${cell(v.miles, "Miles")}${cell(v.stops, "Stops")}${fuelOk ? cell(v.fuel, "Fuel", true) : ""}</div>
  <p class="ap">${esc(missing.length ? "Missing " + ui().list3(missing) + " · needs approval before tracker sync" : "Needs approval before tracker sync")}</p></div>
<p class="helper ibx-xs">${esc(rep.pics.length ? "Extra stops are worked out when the day is reviewed." : "No screenshot yet. Extra stops are worked out when the day is reviewed.")}</p>`;
    }
    /* Pause automatic replies: which replies stop, and what keeps going */
    const pz = t.tdoc ? t.tdoc.paused : null, on = pauseBusy[id] ? pauseBusy[id].on : pausedNow(pz, cx);
    const pzSaid = cx.prac ? "Can’t be changed during practice." : on ? first + " gets no automatic answers until midnight. Scheduled check-ins still go out." : "Pausing stops the app’s automatic answers to " + first + "’s texts. Scheduled check-ins still go out.";
    const pause = !late && !rep && cs.k === "yes" && canMsg() ? `<div class="ibx-pause"><span class="pi">${I("pause")}</span><div class="tx"><div class="t1" id="ibxPz">Pause automatic replies</div><div class="t2" aria-hidden="true">${esc(cx.prac ? "Can’t be changed during practice." : on ? "Until midnight. Check-ins still go out." : "Check-ins keep going while paused.")}</div><span class="sr-only" id="ibxPzD">${esc(pzSaid)}</span></div>
  <span class="switch-hit"><button class="switch" type="button" role="switch" aria-checked="${on}" aria-labelledby="ibxPz" aria-describedby="ibxPzD" data-ib="pause" data-id="${esc(id)}"${cx.prac ? " disabled" : ""}${pauseBusy[id] ? ' aria-busy="true"' : ""}></button></span></div>` : "";
    const body = `<div class="ibx-thread${late ? " c-late" : rep ? " c-rep" : " c-compose"}">${pin}${list}${see}${ask}${lateBox}${repBox}${pause}</div>`;
    let action;
    if (late) action = `<a class="btn primary" href="#/morning/late/${esc(encodeURIComponent(late.id))}">${I("shield")}<span>Resolve late reply</span></a>`;
    else if (rep) action = `<button class="btn primary" type="button" data-ib="report">${I("doc")}<span>Review route report</span></button>`;
    else action = composer(id, first, mode);
    const replyAt = Math.max(0, ...t.msgs.filter(e => e.kind === "reply").map(e => e.at));
    pendingRead = replyAt ? { id, at: replyAt, prac: cx.prac } : null;
    return frame({ title: d.name, sub, back: "inbox", tile }, body, action);
  }
  /* the words in the box when a reply can't go yet */
  const whyNot = (w, id, mode) => mode === "nogroup" ? firstOf(id) + " isn’t in a group’s crew" : mode === "cant" ? consentOf(w, driverOf(id)).box : mode === "noaccess" ? "Messaging drivers isn’t part of your access" : "Texting isn’t live yet";
  function composer(id, first, mode) {
    if (mode === "off" || mode === "nogroup" || mode === "cant" || mode === "noaccess") {
      const why = whyNot(ws(), id, mode);
      const tone = mode === "cant" ? " " + consentOf(ws(), driverOf(id)).tone : "";
      return `<button class="ibx-compose off${tone}" type="button" data-ib="notlive" data-id="${esc(id)}" data-mode="${mode}" aria-label="${esc(why + ". What you can do instead")}"><span class="plus">${I("plus")}</span><span class="ph">${esc(why)}</span><span class="send" aria-hidden="true">${I("up")}</span></button>`;
    }
    const busy = (outbox[id] || []).some(x => x.state === "sending");
    const ph = mode === "practice" ? "Write a practice reply" : "Write a reply", pic = pics[id];
    /* Plus adds a picture (practice keeps it on this page; sending pictures live comes with the texting helper, batch 9) */
    const plus = mode === "practice" ? `<button class="plus" type="button" data-ib="plus" data-id="${esc(id)}" aria-label="Add a picture">${I("plus")}</button><input type="file" id="ibxFile" data-id="${esc(id)}" accept="image/*" hidden>` : "";
    return `<div class="ibx-compose${mode === "practice" ? " prac" : ""}">
  ${pic ? `<div class="chip"><img src="${esc(pic.url)}" alt=""><span class="cn">${esc(pic.name)}</span><button class="link" type="button" data-ib="unpic" data-id="${esc(id)}">Remove</button></div>` : ""}
  <div class="cr">${plus}<label class="fw${plus ? "" : " nopl"}"><span class="sr-only">${esc((mode === "practice" ? "Practice reply to " : "Reply to ") + first)}</span><textarea id="ibxText" data-id="${esc(id)}" rows="1" placeholder="${esc(ph)}">${esc(drafts[id] || "")}</textarea></label>
  <button class="send${busy ? " busy" : ""}" type="button" data-ib="send" data-id="${esc(id)}" aria-label="${esc((mode === "practice" ? "Add practice text to " : "Send to ") + first)}"${busy ? ' aria-busy="true"' : ""}>${I("up")}</button></div></div>`;
  }
  const pics = {};
  document.addEventListener("change", e => {
    const el = e.target; if (!el || el.id !== "ibxFile") return;
    const f = el.files && el.files[0], id = el.dataset.id; if (!f || !id) return;
    if (!/^image\//.test(f.type || "")) { SW.toast("Pick a picture."); return; }
    if (pics[id] && pics[id].url) URL.revokeObjectURL(pics[id].url);
    pics[id] = { name: f.name || "Picture", type: f.type, url: URL.createObjectURL(f) };
    SW.set({}); SW.say("Picture added: " + pics[id].name);
  });
  /* the box grows with the text, up to five lines (typed at 16 so a phone doesn't zoom, drawn at the design's 14) */
  function fitBox(ta) {
    if (!ta) return;
    ta.style.height = "auto";
    const h = Math.min(ta.scrollHeight, 5 * 21.714 + 2);
    ta.style.height = h + "px";
    const fw = ta.closest(".fw"); if (fw) fw.style.height = (h * 0.875) + "px";
    const bar = document.querySelector(".actionbar"); if (bar) document.documentElement.style.setProperty("--ibx-bar", bar.offsetHeight + "px");
  }
  document.addEventListener("input", e => { if (!e.target || e.target.id !== "ibxText") return; drafts[e.target.dataset.id] = e.target.value; fitBox(e.target); });
  /* the group message box: three lines at least, then it grows */
  function fitBody(ta) {
    if (!ta) return;
    ta.style.height = "auto";
    const h = Math.max(3 * 22.857, ta.scrollHeight);
    ta.style.height = h + "px";
    const bw = ta.closest(".bw"); if (bw) bw.style.height = (h * 0.875) + "px";
  }
  document.addEventListener("input", e => { if (e.target && e.target.id === "ibxBody") fitBody(e.target); });

  /* ---------- sending: a practice record while practicing, a queued text once texting is live, nothing otherwise ---------- */
  function sendText(id) {
    const w = ws(), g = groupFor(w, id), cx = ctxOf(w, g), mode = modeOf(w, cx, id);
    const ta = document.getElementById("ibxText"); if (ta && ta.dataset.id === id) drafts[id] = ta.value;
    if (mode === "off" || mode === "nogroup" || mode === "cant" || mode === "noaccess") { notLiveSheet(id, mode); return; }
    const body = T(drafts[id]), pic = mode === "practice" ? pics[id] : null;
    if (!body && !pic) { if (ta) ta.focus(); SW.say("Write the text first."); return; }
    const box = outbox[id] = outbox[id] || [];
    if (box.some(x => x.state === "sending")) return;   /* one at a time: a double tap sends once */
    if (!cx.ds.synced) { SW.toast("Still catching up with another phone. Try again in a moment."); return; }
    const p = placeOf(cx, id), f = { kind: "text", driverId: id, step: "manual", auto: false, dir: "out", body };
    if (p.kind === "slot") f.slotKey = p.s.key;
    if (mode === "live") f.status = "queued";
    if (pic) f.media = [{ name: pic.name, type: pic.type, url: pic.url }];
    const it = { ev: SW.newEvent(g.id, cx.day, f), mark: SW.newId("m"), state: "sending", gid: g.id, day: cx.day, prac: mode === "practice" };
    box.push(it); drafts[id] = ""; delete pics[id]; toEnd = true;
    push(id, it);
  }
  /* one try at saving a text: shown as sending first, then saved, or failed in place with Retry for that same text */
  function push(id, it) {
    it.state = "sending"; it.why = ""; SW.set({});
    SW.dayWrite(ws(), it.gid, it.day, [it.ev], it.mark).then(() => {
      it.state = "saved"; SW.set({});
      SW.say(it.prac ? "Practice text added. Nothing was sent." : "Saved. It goes to " + firstOf(id) + " with the next send.");
    }, err => {
      const code = (err && err.code) || "";
      it.state = code === "stale" ? "stale" : "failed"; it.why = WHY[code] || "Couldn’t save the text.";
      SW.fail("save text", err); SW.set({}); SW.say(it.state === "stale" ? "Not sent: another phone changed this morning first." : "Not sent. " + it.why);
    });
  }
  function retry(id, evId) {
    const it = (outbox[id] || []).find(x => x.ev.id === evId); if (!it || it.state === "sending") return;
    if (it.state === "stale") it.mark = SW.newId("m");   /* after looking again: the same text, a new save */
    push(id, it);
  }
  function discard(id, evId) { outbox[id] = (outbox[id] || []).filter(x => x.ev.id !== evId || x.state === "sending"); SW.set({}); SW.say("Removed"); }
  function notLiveSheet(id, mode) {
    const d = driverOf(id), ph = SW.e164(d && d.phone), first = firstOf(id);
    const why = mode === "cant" ? cantText(ws(), d) : "";
    if (mode === "noaccess") { SW.sheet.open({ title: "Messaging isn’t part of your access", desc: SW.blockedWhy("message"),
      actions: `${ph ? `<a class="btn second h48" href="tel:${esc(ph)}" data-first style="flex:1 1 0">${I("phone")}<span>Call ${esc(first)}</span></a>` : ""}<button class="btn primary h48" type="button" data-sheet="close"${ph ? "" : " data-first"} style="flex:1 1 0">Close</button>` }); return; }
    SW.sheet.open({ title: mode === "nogroup" ? first + " isn’t in a crew" : mode === "cant" ? "Can’t text " + first : "Texting isn’t live yet",
      desc: mode === "nogroup" ? "Texts go out for a group’s day. Add " + first + " to a group’s crew to text them."
        : mode === "cant" ? why + (/STOP/.test(why) ? ". Nothing can be texted to " + first + " until they text START to the company’s number. Call instead." : /mobile number/.test(why) ? ". Add it to " + first + "’s driver record in the tracker." : ". Nothing can be texted to " + first + ", not even as practice, until they sign up. Call instead.")
        : "Replies can go out once the company’s texting number is verified. Until then, nothing written here reaches " + first + ". A practice morning lets you try it.",
      actions: `${ph ? `<a class="btn second h48" href="tel:${esc(ph)}" data-first style="flex:1 1 0">${I("phone")}<span>Call ${esc(first)}</span></a>` : `<button class="btn second h48" type="button" data-sheet="close" data-first style="flex:1 1 0">Close</button>`}<a class="btn primary h48" href="${mode === "nogroup" ? "#/groups" : "#/more/texting"}" data-sheet="close" style="flex:1 1 0">${mode === "nogroup" ? "Groups" : "Texting setup"}</a>` });
  }

  /* ---------- conversation settings: read up to, answered without a text, paused (users/{uid}/dispatchThreads) ---------- */
  const tq = {};
  function threadSave(id, patchOf) {
    const run = tries => {
      const w = ws(), patch = patchOf(((w.threads || {})[id]) || null);
      if (!patch) return Promise.resolve("nothing");
      return SW.data.commit([SW.threadWrite(w, id, patch)], SW.newId("m")).then(r => r, err => {
        if (err && err.code === "stale" && tries < 3) return new Promise(r => setTimeout(r, 400)).then(() => run(tries + 1));
        throw err;
      });
    };
    const prev = tq[id] || Promise.resolve();
    return (tq[id] = prev.then(() => run(0), () => run(0)));
  }
  const readTried = {};
  function markRead(id, at) {
    if (!at || readTried[id] >= at || !canMsg()) return;   /* (marking read is a save: it needs "Message scheduled drivers") */
    readTried[id] = at;
    threadSave(id, cur => (((cur && cur.read) || 0) >= at ? null : { read: at })).then(() => {}, err => SW.fail("save read", err));
  }
  function markDone(id, rid) {
    const w = ws(), g = groupFor(w, id), cx = ctxOf(w, g);
    if (!cx.prac && !canMsg()) return;
    if (cx.prac) { pracDone[id] = (pracDone[id] || []).concat([rid]); SW.set({}); SW.say("Marked as answered"); return; }
    if (doneBusy[rid]) return;
    doneBusy[rid] = true; SW.set({});
    threadSave(id, cur => ({ done: ((cur && cur.done) || []).filter(x => x !== rid).concat([rid]).slice(-200) })).then(() => {
      delete doneBusy[rid]; SW.set({}); SW.say("Marked as answered");
    }, err => { delete doneBusy[rid]; SW.fail("save answered", err, "Couldn’t save. Check the connection and try again."); SW.set({}); });
  }
  function togglePause(id) {
    if (pauseBusy[id] || !canMsg()) return;
    const w = ws(), g = groupFor(w, id), cx = ctxOf(w, g); if (cx.prac) return;
    const on = !pausedNow(((w.threads || {})[id] || {}).paused, cx);
    const until = g ? SW.msAt(SW.addDays(SW.todayIn(g.tz), 1), 0, g.tz) : SW.now() + 12 * 3600e3;
    pauseBusy[id] = { on }; SW.set({});
    threadSave(id, () => ({ paused: on ? { at: SW.now(), by: me(), until } : null })).then(() => {
      delete pauseBusy[id]; SW.set({}); SW.say(on ? "Automatic replies paused for " + firstOf(id) + " until midnight" : "Automatic replies are back on for " + firstOf(id));
    }, err => { delete pauseBusy[id]; SW.fail("save pause", err, "Couldn’t save the pause. Check the connection and try again."); SW.set({}); });
  }

  /* ---------- Screen 13: the route report's review (approval comes with Review the day, batch 7: Verify route opens it) ---------- */
  function reportSheet(id) {
    const w = ws(), g = groupFor(w, id), cx = ctxOf(w, g), t = threadOf(w, id, cx), r = t.report; if (!r) return;
    const p = placeOf(cx, id), where = [nameOf(id), p.s && unitOf(p.s) ? "Truck " + unitOf(p.s) : "", p.s ? storeName(w, p.s) : "", dayShort(cx.day)].filter(Boolean).join(" · ");
    /* the trip's own page in Review the day, for people who approve tracker updates (the group comes along, the link makes it current) */
    const canVerify = SW.can("approve") && !!(g && p.s && p.s.key && p.kind === "slot");
    const verifyHref = canVerify ? "#/more/review/trip/" + encodeURIComponent(p.s.key) + "?day=" + cx.day + "&g=" + encodeURIComponent(g.id) : "";
    const note = canVerify ? "Nothing goes to the tracker until the day is reviewed and approved. Verify route checks these values against the screenshot and the truck’s readings."
      : "Nothing goes to the tracker until someone who approves tracker updates reviews the day.";
    const v = r.vals, row = (l, val, money) => money && !SW.can("money") ? "" : `<div class="fv${val == null ? " unknown" : ""}"><span class="fl2">${esc(l)}</span><span class="fn">${esc(val == null ? "Unknown" : money ? SW.moneyShort(val) : String(val))}</span></div>`;
    const quotes = r.words.map(e => `<div class="qt"><span class="qw">“${esc(T(e.body))}”</span><span class="qm">${esc(clockAt(e.at, cx.tz))}</span></div>`).join("") || `<p class="fnote">No words, only a picture.</p>`;
    const pics = r.pics.map(e => (e.media || []).filter(Boolean).map((m, i) => fileTile(e, m, i, cx, "in")).join("")).join("") || `<p class="fnote warn">No screenshot yet.</p>`;
    SW.sheet.open({ title: "Route report", desc: where,
      body: `<div class="ibx-rev"><h3>${esc(firstOf(id) + "’s words")}</h3>${quotes}<h3>Screenshot</h3>${pics}<h3>Read from the texts</h3><div class="card fvs">${row("Miles", v.miles)}${row("Stops", v.stops)}${row("Fuel", v.fuel, true)}</div>
  <div class="notice blue" style="margin-top:14px">${I("doc")}<div class="nt"><div class="n1">Approval comes with Review the day</div><div class="n2">${esc(note)}</div></div></div></div>`,
      actions: `<button class="btn second h48" type="button" data-sheet="close" data-first style="flex:1 1 ${canVerify ? "0" : "auto"}">Close</button>${canVerify ? `<a class="btn primary h48" id="ibxVerify" href="${esc(verifyHref)}" data-sheet="close" style="flex:1 1 0">Verify route</a>` : ""}` });
  }
  /* the original picture, with the driver, truck and time beside it */
  function pictureSheet(evId, i) {
    const w = ws(), e = (w.events || []).concat(SW.practice.events || []).find(x => x.id === evId); if (!e) return;
    const m = ((e.media || []).filter(Boolean))[i | 0]; if (!m) return;
    const g = groupFor(w, e.driverId), cx = ctxOf(w, g), p = placeOf(cx, e.driverId), url = mediaUrl(m);
    const where = [nameOf(e.driverId), p.s && unitOf(p.s) ? "Truck " + unitOf(p.s) : "", dayShort(SW.dayAt(e.at, cx.tz)) + ", " + clockAt(e.at, cx.tz)].filter(Boolean).join(" · ");
    SW.sheet.open({ title: mediaName(m), desc: where,
      body: url ? `<figure class="ibx-pic"><img src="${esc(url)}" alt="${esc(mediaName(m) + " " + mediaWord(m).toLowerCase() + " from " + nameOf(e.driverId))}"></figure>`
        : `<div class="notice gray">${I("image")}<div class="nt"><div class="n1">The picture isn’t on this phone</div><div class="n2">Pictures open here once live texting keeps them. ${esc(firstOf(e.driverId))}’s words are in the conversation.</div></div></div>`,
      actions: `<button class="btn second h48" type="button" data-sheet="close" data-first style="flex:1 1 auto">Close</button>` });
  }

  /* ---------- Screens 55, 56 and 66: what the driver's own phone shows (read only) ---------- */
  function pagePhone(id) {
    const w = ws(), d = driverOf(id);
    if (!d) return frame({ title: "Inbox", sub: "Texts", back: "inbox" }, emptyBlock("message", "This driver isn’t here", "They may have been removed in the tracker.", `<a class="btn second h48" href="#/inbox">Go to Inbox</a>`));
    const first = SW.first(d.name) || "the driver", back = "inbox/" + encodeURIComponent(id);
    if (w.dayfail) return frame({ title: "What " + first + " sees", sub: "Preview / Read only", back }, failBlock("Texts couldn’t load"));
    const g = groupFor(w, id), cx = ctxOf(w, g), t = threadOf(w, id, cx);
    /* only what reached the phone: the app's texts once handed to the carrier, and the driver's own */
    const got = t.msgs.filter(e => e.kind === "reply" || cx.prac || t.st[e.id] === "sent" || t.st[e.id] === "delivered");
    const lost = t.msgs.filter(e => e.kind === "text" && !cx.prac && (t.st[e.id] === "failed" || t.st[e.id] === "queued"));
    const rows = []; let prev = null;
    got.forEach(e => {
      const day = SW.dayAt(e.at, cx.tz), ago = between(day, SW.dayAt(cx.now, cx.tz));
      if (!prev || SW.dayAt(prev.at, cx.tz) !== day) rows.push(`<li class="ph-t">${esc((ago === 0 ? "Today" : ago === 1 ? "Yesterday" : dayShort(day)) + " · " + clockAt(e.at, cx.tz))}</li>`);
      else if (e.at - prev.at >= 15 * 60000) rows.push(`<li class="ph-t">${esc(clockAt(e.at, cx.tz))}</li>`);
      const mine = e.kind === "reply", pics = (e.media || []).filter(Boolean);
      if (T(e.body)) rows.push(`<li class="ph-m ${mine ? "me" : "them"}" data-ev="${esc(e.id)}"><span class="sr-only">${esc(mine ? first + ":" : (w.company || "Dispatch") + ":")} </span><span class="t">${esc(e.body)}</span></li>`);
      pics.forEach(m => rows.push(`<li class="ph-f ${mine ? "me" : "them"}"><span class="itile tint-blue">${I("image")}</span><span class="tx"><span class="t1">${esc(mediaName(m))}</span><span class="t2">${esc(mediaWord(m) + " attached")}</span></span></li>`));
      prev = e;
    });
    const logo = w.own ? SW.wave("ph-wave") : `<span class="ph-in">${esc(SW.initials(w.company) || "D")}</span>`;
    const body = `<figure class="ibx-phone" aria-label="${esc("A read-only copy of " + first + "’s texts with " + (w.company || "the company"))}">
  ${cx.prac ? simBand() : ""}
  <div class="ph-head"><span class="ph-logo" aria-hidden="true">${logo}</span><span class="ph-name">${esc(w.company || "Your company")}</span>${w.textingNumber ? `<span class="ph-num">${esc(SW.phoneText(w.textingNumber))}</span>` : ""}</div>
  ${rows.length ? `<ol class="ph-msgs">${rows.join("")}</ol>` : `<p class="ph-none">No texts have reached ${esc(first)}’s phone yet.</p>`}
  <p class="ph-foot">${esc("Read only: this copy can’t send anything." + (lost.length ? " " + SW.plural(lost.length, "text") + " didn’t reach the phone and " + (lost.length === 1 ? "isn’t" : "aren’t") + " shown." : "") + (consentOf(w, d).k !== "yes" ? " " + noNewTexts(consentOf(w, d), first) : ""))}</p>
</figure>`;
    return frame({ title: "What " + first + " sees", sub: (cx.prac ? "Simulation" : "Preview") + " / Read only", back }, body);
  }

  /* ---------- Screen 14: a group text ---------- */
  const GKEY = gid => "ibxgroup:" + gid;
  const GTPL = [
    { id: "closed", name: "Store closed", store: true, text: (st, dp) => st + " is closed " + dp + ". Please check your updated assignment before heading out." },
    { id: "change", name: "Schedule change", text: (st, dp) => "Your schedule for " + dp.replace(/^on /, "") + " changed. Please check your assignment before heading out." },
    { id: "blank", name: "Write your own", text: () => "" }
  ];
  const dayPhrase = (day, today) => day === today ? "today, " + monthDay(day) : day === SW.addDays(today, 1) ? "tomorrow, " + monthDay(day) : "on " + dayLong(day);
  /* the first day to suggest: today until the group's last store has started, then tomorrow */
  function defaultDay(w, g) {
    const today = SW.todayIn(g.tz), last = Math.max(-1, ...SW.groupInfo(w, g).stores.map(x => SW.mins(x.start)).filter(x => x != null));
    return last >= 0 && SW.nowMinsIn(g.tz) < last ? today : SW.addDays(today, 1);
  }
  const storeLabel = (w, g, sid) => { const x = SW.groupInfo(w, g).stores.find(s => s.id === sid); return x ? SW.storeShort(x.s, w.stores) : g.name; };
  let appliedHash = "";
  function groupDraft(w, g) {
    const info = SW.groupInfo(w, g), today = SW.todayIn(g.tz);
    const d = SW.drafts.get(GKEY(g.id), () => ({ kind: "ibxgroup", gid: g.id, sid: (info.stores[0] || {}).id || "", day: defaultDay(w, g), body: "", tpl: "", edited: false, close: false,
      closeMark: SW.newId("m"), sendMark: SW.newId("m") }));
    const h = location.hash, qy = query();
    if (h !== appliedHash && (qy.get("store") != null || qy.get("day") || qy.get("close"))) {   /* a link that names the store and day (Schedule, Morning) */
      appliedHash = h;
      if (qy.get("store") != null && (qy.get("store") === "" || info.stores.some(x => x.id === qy.get("store")))) d.sid = qy.get("store");
      if (/^\d{4}-\d{2}-\d{2}$/.test(qy.get("day") || "") && qy.get("day") >= today) d.day = qy.get("day");
      if (qy.get("close") === "1" && d.sid) d.close = true;
      if (qy.get("close") === "0") d.close = false;
      d.result = null; d.cErr = null; d.gErr = null;
    }
    if (!d.day || d.day < today) d.day = defaultDay(w, g);
    if (d.sid && !info.stores.some(x => x.id === d.sid)) { d.sid = (info.stores[0] || {}).id || ""; d.close = false; }
    if (!d.sid) d.close = false;
    /* the words start from a template (the store-closed one while closing, unless another was picked) and fill in the store and
       date, until the person types their own */
    if (!d.edited) {
      if (!d.tplSet) d.tpl = d.close ? "closed" : d.tpl === "closed" ? "" : d.tpl;
      if (!d.sid && d.tpl === "closed") { d.tpl = ""; d.tplSet = false; }
      const tp = GTPL.find(x => x.id === d.tpl);
      d.body = tp ? tp.text(storeLabel(w, g, d.sid), dayPhrase(d.day, today)) : d.tplSet ? d.body : "";
    }
    SW.drafts.keep();
    return d;
  }
  /* who gets it: the drivers that day's plan has at the store (or every store), and the day's shared backups. Recounted on every change */
  function audience(w, g, sid, day) {
    const plan = SW.planFor(w, g, day), live = SW.textingLive(w);
    const slots = plan.slots.filter(s => !sid || s.sid === sid), assigned = [];
    slots.forEach(s => { if (s.driverId && assigned.indexOf(s.driverId) < 0) assigned.push(s.driverId); });
    const people = assigned.map(id => ({ id, role: "assigned", slot: slots.find(s => s.driverId === id) }))
      .concat(plan.standby.filter(id => assigned.indexOf(id) < 0).map(id => ({ id, role: "backup" })));
    people.forEach(p => { p.cs = consentOf(w, driverOf(p.id)); p.why = p.cs.why; });   /* (left out unless signed up, practice too) */
    return { plan, slots, people, texts: people.filter(p => !p.why), closed: !!sid && plan.closed.indexOf(sid) >= 0 };
  }
  const outWord = cs => cs.k === "out" ? "opted out" : cs.k === "nophone" ? "no mobile number" : cs.k === "none" ? "not in the tracker" : "not signed up";
  function leftOutLine(a, tail) {
    const out = a.people.filter(p => p.why); if (!out.length) return "";
    return `<p class="ibx-left" role="note">${esc(SW.plural(out.length, "driver") + " left out: ")}${out.map(p => esc(SW.first(nameOf(p.id))) + ` <span class="cs ${p.cs.tone}">(${esc(outWord(p.cs))})</span>`).join(", ")}${esc(tail || ". They can’t be texted.")}</p>`;
  }
  function namesLine(list) {
    const n = list.map(p => SW.first(nameOf(p.id)));
    return n.length <= 3 ? (n.length < 3 ? n.join(" and ") : n[0] + ", " + n[1] + " and " + n[2]) : n.slice(0, 2).join(", ") + " and " + SW.plural(n.length - 2, "more", "more");
  }
  const rolesLine = list => { const a = list.filter(p => p.role === "assigned").length, b = list.length - a; return [a ? a + " assigned" : "", b ? SW.plural(b, "shared backup") : ""].filter(Boolean).join(" · ") || "Nobody that day"; };
  function stackHtml(list) {
    const shown2 = list.length > 4 ? list.slice(0, 3) : list;
    return `<span class="ibx-stack" aria-hidden="true">${shown2.map(p => avOf(p.id)).join("")}${list.length > shown2.length ? `<span class="av more">+${list.length - shown2.length}</span>` : ""}</span>`;
  }
  /* the next day the store works again after a closed day: a day the group runs a template and the store isn't closed */
  function nextOpen(w, g, sid, day) {
    for (let i = 1; i <= 14; i++) {
      const dd = SW.addDays(day, i), tid = SW.tplIdOn(g, dd), doc = SW.dayDoc(w, g.id, dd);
      if (tid && SW.tplById(w, tid) && !(doc && Array.isArray(doc.closed) && doc.closed.indexOf(sid) >= 0)) return dd;
    }
    return "";
  }
  let gBusy = false;
  function pageGroup() {
    const w = ws(), g = SW.currentGroup();
    if (!g) return frame({ title: "Group text", sub: "No groups yet", back: "inbox" }, emptyBlock("people", "No groups yet", "Set up a group first. Its crew can then get group texts.", `<a class="btn primary h48" href="#/groups/new">${I("plus")}<span>Set up a group</span></a>`));
    const info = SW.groupInfo(w, g), d = groupDraft(w, g), today = SW.todayIn(g.tz), a = audience(w, g, d.sid, d.day);
    const off = !SW.tplById(w, SW.tplIdOn(g, d.day));
    const opts = info.stores.map(x => [x.id, SW.storeShort(x.s, w.stores) + " · Scheduled crew"]).concat([["", "All stores · Scheduled crew"]]);
    const label = (opts.find(o => o[0] === d.sid) || opts[opts.length - 1])[1];
    const mode = SW.practiceFor(g.id, d.day) ? "practice" : !canMsg() ? "noaccess" : SW.textingLive(w) ? "live" : "off";
    const nT = a.texts.length, reo = d.sid ? nextOpen(w, g, d.sid, d.day) : "";
    /* (closing a store changes that day's plan: it needs "Edit the weekly schedule") */
    const closeRow = !d.sid || (!SW.can("schedule") && mode !== "practice") || SW.preview.on ? "" : a.closed ? `<div class="ibx-close"><div class="tx"><div class="t1">${esc(storeLabel(w, g, d.sid) + " is closed that day")}</div><div class="t2">${esc(reo ? "Reopens " + dayLong(reo) + "." : "It reopens on its next working day.")}</div></div><button class="link" type="button" data-ib="reopen">Reopen</button></div>`
      : `<div class="ibx-close"><div class="tx"><div class="t1" id="ibxCl">Close this store for the day</div><div class="t2" id="ibxClD">${esc(d.close ? "Review affected shifts before sending." : "Takes " + storeLabel(w, g, d.sid) + " off " + dayShort(d.day) + "’s plan. You review it first.")}</div></div>
  <span class="switch-hit"><button class="switch" type="button" role="switch" aria-checked="${!!d.close}" aria-labelledby="ibxCl" aria-describedby="ibxClD" data-ib="close"></button></span></div>`;
    const who = a.texts.length ? `<div class="card ibx-who">${stackHtml(a.texts)}<span class="tx"><span class="t1">${esc(namesLine(a.texts))}</span><span class="t2">${esc(rolesLine(a.texts))}</span></span></div>`
      : a.people.length ? `<div class="card ibx-who none"><span class="tx"><span class="t1">Nobody here can get a text</span><span class="t2">${esc("Call them instead.")}</span></span></div>`
      : `<div class="card ibx-who none"><span class="tx"><span class="t1">${esc(a.closed ? "Nobody: the store is closed that day" : "Nobody is scheduled that day")}</span><span class="t2">${esc(off ? g.name + " is off " + dayShort(d.day) + "." : "Who gets it comes from the day’s plan.")}</span></span></div>`;
    const blocked = !d.close && (mode === "off" || mode === "noaccess" || !nT || !T(d.body));
    const why = d.close && !a.closed ? "" : mode === "noaccess" ? SW.blockedWhy("message") : mode === "off" ? "Texting isn’t live yet, so group texts can’t go out. A practice morning on that day can try it." : !nT ? "Nobody who can get a text is scheduled." : !T(d.body) ? "Write the message first." : "";
    const err = d.gErr ? `<div style="margin-top:14px">${ui().notice(d.gErr.stale ? "amber" : "red", "alert", d.gErr.stale ? "Changed on another phone" : "Not sent", d.gErr.stale ? "This day changed on another phone first. Look again, then send." : d.gErr.msg)}</div>` : "";
    const body = `${mode === "practice" ? `<div style="margin-top:16px">${simBand()}</div>` : ""}
<label class="fld ibx-f1"><span class="fl">Send to</span>${ui().select("ibxStore", 'data-ib="gstore"', "Send to", label, ui().opts(opts, d.sid))}</label>
<label class="fld ibx-f2"><span class="fl">Service date</span><span class="ctl sel"><span class="sv" aria-hidden="true">${esc(dayShort(d.day))}</span><input class="pick" type="date" id="ibxDay" data-ib="gday" value="${esc(d.day)}" min="${esc(today)}" aria-label="Service date">${I("calendar")}</span></label>
${off ? `<p class="fnote warn">${esc(g.name + " is off " + dayShort(d.day) + ": no template runs that day.")}</p>` : ""}
${ui().sec("Recipients", a.people.length ? `<button class="link" type="button" data-ib="who" aria-haspopup="dialog">${esc(SW.plural(nT, "driver"))}</button>` : "", "")}
${who}${leftOutLine(a)}
${ui().sec("Message", `<button class="link" type="button" data-ib="tpl" aria-haspopup="dialog">Use template</button>`, "")}
<label class="card ibx-body"><span class="sr-only">Message</span><span class="bw"><textarea id="ibxBody" spellcheck="true" placeholder="Write the message">${esc(d.body)}</textarea></span></label>
${closeRow}
${err}`;
    const action = d.close && !a.closed ? `<button class="btn primary" type="button" data-ib="review-close">${I("arrow")}<span>Review closure</span></button>`
      : `${why ? `<p class="ibx-why">${esc(why)}</p>` : ""}<button class="btn primary${gBusy ? " busy" : ""}" type="button" data-ib="gsend"${blocked ? " disabled" : ""}>${I("send")}<span>${esc(mode === "practice" ? "Practice: text " + nT : "Send to " + SW.plural(nT, "driver"))}</span></button>`;
    return frame({ title: "Group text", sub: g.name + " / Send individually", back: "inbox", tile: { href: "#/groups/" + g.id, icon: "people", label: "See " + g.name + "’s crew" } }, body, action);
  }
  function whoSheet() {
    const w = ws(), g = SW.currentGroup(); if (!g) return;
    const d = groupDraft(w, g), a = audience(w, g, d.sid, d.day);
    SW.sheet.open({ title: "Recipients", desc: "Each person gets a private text and can’t see the others’ replies. From " + dayShort(d.day) + "’s plan.",
      body: `<div class="card ibx-wl">${a.people.map(p => `<div class="lrow l64">${avOf(p.id)}<span class="txt"><span class="t1" style="display:block">${esc(nameOf(p.id))}</span><span class="t2" style="display:block">${esc(p.role === "assigned" ? storeName(w, p.slot) + (unitOf(p.slot) ? " · Truck " + unitOf(p.slot) : "") : "Shared backup")}</span>${p.why ? `<span class="t2 ${p.cs.tone}" style="display:block">${esc(p.cs.k === "nophone" || p.cs.k === "none" ? p.why : "Won’t get this text")}</span>` : ""}</span><span class="state" style="color:var(--${({ green: "success", amber: "attention", red: "critical" })[p.cs.tone]})">${esc(p.cs.label)}</span></div>`).join("")}</div>
<a class="textbtn" href="#/groups/${esc(g.id)}" data-sheet="close" style="margin-top:12px">See ${esc(g.name)}’s crew</a>`,
      actions: `<button class="btn second h48" type="button" data-sheet="close" data-first style="flex:1 1 auto">Close</button>` });
  }
  function tplSheet() {
    const w = ws(), g = SW.currentGroup(); if (!g) return;
    const d = groupDraft(w, g), today = SW.todayIn(g.tz), list = GTPL.filter(x => !x.store || d.sid);
    SW.sheet.open({ title: "Start from", desc: "The store and date fill in. You can still change the words.",
      body: `<div class="card radios" role="radiogroup" aria-label="Message to start from">${list.map((x, i) => { const txt = x.text(storeLabel(w, g, d.sid), dayPhrase(d.day, today)); return `<button class="rrow ibx-tp" type="button" role="radio" aria-checked="${d.tpl === x.id}" data-sheet-act="${esc(x.id)}"${i ? "" : " data-first"}><span><span class="tn">${esc(x.name)}</span><span class="rsub">${esc(txt || "An empty message")}</span></span>${d.tpl === x.id ? I("check") : ""}</button>`; }).join("")}</div>`,
      onAct: id => { const x = GTPL.find(y => y.id === id); if (!x) return; d.tpl = id; d.tplSet = true; d.body = x.text(storeLabel(w, g, d.sid), dayPhrase(d.day, today)); d.edited = id === "blank"; SW.drafts.keep(); SW.sheet.close(); SW.set({}); SW.say(x.name + " message added"); } });
  }
  function sendGroup() {
    if (gBusy) return;
    const w = ws(), g = SW.currentGroup(); if (!g) return;
    const d = groupDraft(w, g), a = audience(w, g, d.sid, d.day), prac = SW.practiceFor(g.id, d.day), live = SW.textingLive(w);
    if ((!prac && !live) || (!prac && !canMsg()) || !a.texts.length || !T(d.body)) return;
    if (!SW.dayState(w, g, d.day).synced) { SW.toast("Still catching up with another phone. Try again in a moment."); return; }
    /* the same texts and the same mark for a second tap or a retry, so they save once */
    if (!d.sendEvs || d.sendEvs.length !== a.texts.length || d.sendEvs.some((e, i) => e.driverId !== a.texts[i].id || e.body !== T(d.body) || e.day !== d.day)) {
      d.sendEvs = a.texts.map(p => SW.newEvent(g.id, d.day, Object.assign({ kind: "text", driverId: p.id, step: "group", auto: false, dir: "out", body: T(d.body) }, live && !prac ? { status: "queued" } : {})));
      d.sendMark = SW.newId("m");
    }
    gBusy = true; d.gErr = null; SW.drafts.keep(); SW.set({});
    SW.dayWrite(w, g.id, d.day, d.sendEvs, d.sendMark).then(() => {
      gBusy = false; const n = d.sendEvs.length; SW.drafts.drop(GKEY(g.id));
      const msg = prac ? "Practice: " + SW.plural(n, "text") + " added. Nothing was sent." : SW.plural(n, "text") + " saved to go out.";
      SW.toast(msg); SW.say(msg); SW.backTo("inbox");
    }, err => {
      gBusy = false; SW.fail("save group text", err);
      d.gErr = err && err.code === "stale" ? { stale: true } : { msg: (WHY[(err && err.code) || ""] || "Couldn’t save.") + " Nothing went out. Try again." };
      if (d.gErr.stale) d.sendMark = SW.newId("m");
      SW.drafts.keep(); SW.set({});
    });
  }

  /* ---------- Screen 15: closing a store for one day ---------- */
  let cBusy = false;
  function closePreview(w, g, d) {
    const a = audience(w, g, d.sid, d.day), info = SW.groupInfo(w, g), today = SW.todayIn(g.tz);
    const x = info.stores.find(s => s.id === d.sid), name = storeLabel(w, g, d.sid);
    const routes = a.slots.length, open = new Set(a.plan.slots.map(s => s.sid)).size - (a.plan.slots.some(s => s.sid === d.sid) ? 1 : 0);
    const off = !SW.tplById(w, SW.tplIdOn(g, d.day)), ds = SW.dayState(w, g, d.day);
    const started = d.day === today && x && SW.mins(x.start) != null && SW.nowMinsIn(g.tz) >= SW.mins(x.start);
    const block = !x ? "This store isn’t in " + g.name + " any more." : a.closed ? "" : d.day < today ? "Pick today or a later day." : started ? name + " started at " + SW.clock(x.start) + ". A store can be closed before it starts."
      : off ? g.name + " is off " + dayShort(d.day) + ": nothing runs that day to close." : !routes ? name + " has no trucks that day." : !ds.synced ? "Still catching up with another phone. Try again in a moment." : "";
    return { a, x, name, routes, open, block, prac: SW.practiceFor(g.id, d.day), live: SW.textingLive(w), reopen: nextOpen(w, g, d.sid, d.day), today };
  }
  function pageClose() {
    const w = ws(), g = SW.currentGroup();
    if (!g) return pageGroup();
    const d = groupDraft(w, g);
    if (!d.sid) { setTimeout(() => SW.go("inbox/group", "replace"), 0); return frame({ title: "Close a store", sub: g.name, back: "inbox/group" }, loadingBlock("Loading")); }
    const v = closePreview(w, g, d), nT = v.a.texts.length, today = v.today, res = d.result;
    const top = { title: "Close " + v.name + "?", sub: dayShort(d.day) + " / One day only", back: "inbox/group", tile: { href: "#/schedule/day/" + d.day, icon: "calendar", label: "See " + dayShort(d.day) + " on the schedule" } };
    /* the result, each part said separately: the closure, then the texts */
    if (res) {
      const texts = res.prac ? ui().notice("violet", "play", "Practice only", "Nothing was saved: " + v.name + " would close and " + SW.plural(res.n, "practice text") + " were added. Real texts wait for live texting.")
        : res.texts === "notlive" ? ui().notice("amber", "message", SW.plural(res.n, "text") + " not sent", "Texting isn’t live yet. Let " + (res.names || "them") + " know another way.")
        : res.texts === "sent" ? ui().notice("green", "check", SW.plural(res.n, "text") + " saved to go out", "Each person gets a private text." + (res.outNames ? " " + res.outNames + " can’t be texted: tell them yourself." : ""))
        : res.texts === "sending" ? ui().notice("blue", "send", "Saving the texts…", "")
        : res.texts === "none" ? ui().notice("gray", "message", "No texts", "Nobody who can get a text was scheduled." + (res.names ? " Let " + res.names + " know another way." : ""))
        : ui().notice(res.stale ? "amber" : "red", "alert", "The texts weren’t saved", (res.stale ? "This day changed on another phone first." : res.why || "No connection.") + " The closure is saved.", `<button class="textbtn left" type="button" data-ib="retry-texts">Try the texts again</button>`);
      const closed = res.prac ? "" : res.reopened ? ui().notice("gray", "refresh", v.name + " is open again", dayShort(d.day) + "’s plan has its trucks back.") : ui().notice("green", "okc", v.name + " is closed " + dayShort(d.day), "Morning and Schedule show the day without it." + (v.reopen ? " It reopens " + dayLong(v.reopen) + "." : ""));
      const body = `<div class="stack" style="margin-top:19px">${closed}${res.reopened ? "" : texts}</div>`;
      const act = res.prac || res.reopened ? `<button class="btn primary" type="button" data-ib="done-close">Done</button>`
        : `<div class="btn-row"><button class="btn second h48${cBusy ? " busy" : ""}" type="button" data-ib="reopen">Reopen</button><button class="btn primary h48" type="button" data-ib="done-close">Done</button></div>`;
      return frame(top, body, act);
    }
    if (v.a.closed) return frame(top, `<div style="margin-top:19px">${ui().notice("gray", "check", v.name + " is already closed " + dayShort(d.day), v.reopen ? "It reopens " + dayLong(v.reopen) + "." : "")}</div>`,
      SW.can("schedule") && !SW.preview.on ? `<div class="btn-row"><button class="btn second h48" type="button" data-back="inbox/group">Back</button><button class="btn primary h48${cBusy ? " busy" : ""}" type="button" data-ib="reopen">Reopen ${esc(v.name)}</button></div>` : `<button class="btn second" type="button" data-back="inbox/group">Back</button>`);
    const rows = v.a.people.map(p => {
      const out = p.role === "assigned";
      const line = out ? v.name + " assignment cleared" : v.open ? "Still covers the other " + words(v.open) + " " + (v.open === 1 ? "store" : "stores") : "No other store is open that day";
      return `<div class="lrow l70">${avOf(p.id, "a36")}<span class="txt"><span class="t1" style="display:block">${esc(nameOf(p.id))}</span><span class="t2" style="display:block">${esc(line + (p.why ? " · " + p.why : ""))}</span></span><span class="state" style="color:var(--${out ? "critical" : "standby"})">${out ? "Off" : "Standby"}</span></div>`;
    }).join("");
    const rem = d.day === today ? "Today’s remaining reminders for " + v.name + " will stop." : d.day === SW.addDays(today, 1) ? "Tomorrow’s reminders for " + v.name + " will stop." : SW.DAYS_LONG[SW.dow(d.day)] + "’s reminders for " + v.name + " will stop.";
    const e = d.cErr;
    const errBox = e ? `<div style="margin-top:14px">${e.stale ? ui().notice("amber", "alert", "Changed on another phone", dayShort(d.day) + "’s plan changed on another phone first. Look again before closing.", `<button class="textbtn left" type="button" data-ib="look-again">Look again</button>`) : ui().notice("red", "alert", "Not closed", e.msg)}</div>` : "";
    const helper = v.prac ? "Practice: nothing is saved and the texts are practice only." : v.live ? "Each person gets a private text." : "Texting isn’t live yet, so no texts go out. Tell each person yourself.";
    const body = `${v.prac ? `<div style="margin-top:16px">${simBand()}</div>` : ""}
<div class="ibx-cstrip">${ui().strip([{ v: String(v.routes), l: v.routes === 1 ? "Route removed" : "Routes removed", tone: "red" }, { v: String(nT), l: nT === 1 ? "Text" : "Texts" }, { v: String(Math.max(0, v.open)), l: v.open === 1 ? "Store open" : "Stores open", tone: "green" }])}</div>
${ui().sec("Who changes", "", "")}
${rows ? `<div class="card ibx-wc">${rows}</div>` : `<div class="card pad empty-card ibx-wc"><p>Nobody is scheduled at ${esc(v.name)} that day.</p></div>`}
<div class="notice amber ibx-reo">${I("calendar")}<div class="nt"><div class="n1">${esc(v.reopen ? "Reopens " + dayLong(v.reopen) : "Reopens on its next working day")}</div><div class="n2">${esc(rem + " All other stores keep their schedule.")}</div></div></div>
${v.block ? `<div style="margin-top:14px">${ui().notice("red", "alert", "Can’t close it", v.block)}</div>` : ""}${errBox}
${leftOutLine(v.a, v.live && !v.prac ? ". Tell them yourself." : ".")}
<p class="helper ibx-priv">${esc(helper)}</p>`;
    const label = v.prac ? "Practice: close and text " + nT : v.live && nT ? "Close and text " + nT : "Close " + v.name;
    /* (closing needs "Edit the weekly schedule"; practice saves nothing, so anyone may practice it) */
    if (!v.prac && (!SW.can("schedule") || SW.preview.on)) return frame(top, body + `<div style="margin-top:14px">${SW.viewOnly("schedule")}</div>`, `<button class="btn second" type="button" data-back="inbox/group">Back</button>`);
    return frame(top, body, `<div class="btn-row"><button class="btn second h48" type="button" data-back="inbox/group">Cancel</button><button class="btn danger h48${cBusy ? " busy" : ""}" type="button" data-ib="do-close"${v.block || (e && e.stale) ? " disabled" : ""}${cBusy ? ' aria-busy="true"' : ""}>${esc(label)}</button></div>`);
  }
  function doClose() {
    if (cBusy) return;
    const w = ws(), g = SW.currentGroup(); if (!g) return;
    const d = groupDraft(w, g), v = closePreview(w, g, d);
    if (!v.prac && (!SW.can("schedule") || SW.preview.on)) return;
    if (v.block || v.a.closed || (d.cErr && d.cErr.stale)) return;
    const n = v.a.texts.length, names = namesLine(v.a.people), outNames = namesLine(v.a.people.filter(p => p.why));
    d.closeTexts = v.a.texts.map(p => p.id); d.closeBody = T(d.body) || GTPL[0].text(v.name, dayPhrase(d.day, v.today));
    if (v.prac) {   /* practice: no closure is saved; the texts are practice records */
      cBusy = true; SW.set({});
      SW.dayWrite(w, g.id, d.day, d.closeTexts.map(id => ({ kind: "text", driverId: id, step: "group", auto: false, dir: "out", body: d.closeBody })), d.closeMark).then(() => {
        cBusy = false; d.result = { prac: true, n }; SW.drafts.keep(); SW.set({}); SW.say("Practice only: nothing was saved.");
      }, err => { cBusy = false; SW.fail("practice closure", err, "Couldn’t add the practice texts."); SW.set({}); });
      return;
    }
    cBusy = true; d.cErr = null; SW.drafts.keep(); SW.set({});
    SW.data.commit([SW.closeStoreWrite(w, g.id, d.day, d.sid)], d.closeMark).then(() => {
      cBusy = false;
      d.result = { n, names, outNames: v.a.people.some(p => p.why) ? outNames : "", texts: !n ? "none" : v.live ? "sending" : "notlive" };
      SW.drafts.keep(); SW.set({}); SW.say(v.name + " is closed " + dayShort(d.day) + (v.live || !n ? "." : ". The texts weren’t sent: texting isn’t live yet."));
      if (v.live && n) closeTexts(g, d);
    }, err => {
      cBusy = false; SW.fail("save closure", err);
      d.cErr = err && err.code === "stale" ? { stale: true } : { msg: (WHY[(err && err.code) || ""] || "Couldn’t save.") + " Nothing changed. Try again." };
      SW.drafts.keep(); SW.set({});
    });
  }
  /* the closure's texts (live texting only): saved as their own step, so a failure is told apart from the saved closure */
  function closeTexts(g, d) {
    const w = ws();
    if (!d.closeEvs) d.closeEvs = (d.closeTexts || []).map(id => SW.newEvent(g.id, d.day, { kind: "text", driverId: id, step: "group", auto: false, dir: "out", status: "queued", body: d.closeBody }));
    if (!d.closeSendMark) d.closeSendMark = SW.newId("m");
    d.result = Object.assign({}, d.result, { texts: "sending" }); SW.drafts.keep(); SW.set({});
    SW.dayWrite(w, g.id, d.day, d.closeEvs, d.closeSendMark).then(() => { d.result = Object.assign({}, d.result, { texts: "sent" }); SW.drafts.keep(); SW.set({}); SW.say("The texts are saved to go out."); },
      err => { SW.fail("save closure texts", err); const stale = !!(err && err.code === "stale"); if (stale) d.closeSendMark = SW.newId("m");
        d.result = Object.assign({}, d.result, { texts: "failed", stale, why: WHY[(err && err.code) || ""] || "" }); SW.drafts.keep(); SW.set({}); });
  }
  function reopen() {
    if (cBusy || !SW.can("schedule") || SW.preview.on) return;
    const w = ws(), g = SW.currentGroup(); if (!g) return;
    const d = groupDraft(w, g), name = storeLabel(w, g, d.sid);
    SW.sheet.open({ title: "Reopen " + name + "?", desc: name + "’s trucks go back on " + dayShort(d.day) + "’s plan. Nothing is texted.",
      actions: `<button class="btn second h48" type="button" data-sheet="close" data-first>Keep closed</button><button class="btn primary h48" type="button" data-sheet-act="reopen">Reopen</button>`,
      onAct: act => {
        if (act !== "reopen" || cBusy) return;
        cBusy = true; SW.sheet.close(true); SW.set({});
        SW.data.commit([SW.reopenStoreWrite(ws(), g.id, d.day, d.sid)], SW.newId("m")).then(() => {
          cBusy = false;
          if (SW.route()[2] === "close") d.result = Object.assign({}, d.result || {}, { reopened: true });
          d.close = false; SW.drafts.keep(); SW.set({}); SW.toast(name + " is open again " + dayShort(d.day)); SW.say(name + " is open again");
        }, err => { cBusy = false; SW.fail("save reopen", err, err && err.code === "stale" ? "It changed on another phone. Look again." : "Couldn’t reopen. Check the connection and try again."); SW.set({}); });
      } });
  }

  /* ---------- addresses ---------- */
  const loadingPage = () => frame({ title: "Inbox", sub: "Loading", back: SW.route()[1] ? "inbox" : "" }, loadingBlock("Loading texts"));
  SW.inboxView = r => {
    const w = ws();
    if (w.dfail) return ["inbox/fail", () => frame({ title: "Inbox", sub: w.company || "Texts" }, failBlock(w.dfail === "denied" ? "This account can’t open Dispatch" : "The inbox couldn’t load", w.dfail === "denied" ? "Sign in with the account that owns the tracker." : ""))];
    if (!w.dready || (!w.dayready && !w.dayfail)) return ["inbox/loading", loadingPage];
    const a = r[1], b = r[2];
    if (w.dayfail && (!a || a === "group")) return ["inbox/dayfail", () => frame({ title: a ? "Group text" : "Inbox", sub: (SW.currentGroup() || {}).name || "Texts", back: a ? "inbox" : "" }, failBlock("Texts couldn’t load"))];
    if (!a) return ["inbox", pageList];
    if (a === "group") return b === "close" ? ["inbox/close", pageClose] : ["inbox/group", pageGroup];
    if (b === "phone") return ["inbox/p/" + a, () => pagePhone(a)];
    return ["inbox/t/" + a, () => pageThread(a)];
  };
  const oldTitle = SW.pageTitle;
  SW.pageTitle = key => key === "inbox" || key === "inbox/loading" || key === "inbox/fail" || key === "inbox/dayfail" ? "Inbox" : key === "inbox/group" ? "Group text" : key === "inbox/close" ? "Close a store"
    : key.indexOf("inbox/t/") === 0 ? nameOf(key.slice(8)) : key.indexOf("inbox/p/") === 0 ? "What " + firstOf(key.slice(8)) + " sees" : oldTitle ? oldTitle(key) : "";

  /* ---------- after each drawing: keep the newest text in view, open at a message, mark what was read ---------- */
  let lastKey = "", listY = 0, leftY = 0, focusText = false, pane = null, toEnd = false;
  const said = {};
  /* on a phone the texts scroll in their own pane (on a computer, the page itself) */
  const scroller = () => { const el = document.querySelector(".ibx-thread") || document.querySelector(".ibx-phone .ph-msgs"); return el && getComputedStyle(el).overflowY === "auto" ? el : null; };
  const atEnd = el => (el ? el.scrollHeight - el.scrollTop - el.clientHeight < 40 : innerHeight + scrollY >= document.documentElement.scrollHeight - 40);
  /* whether the reader is staying with the newest text: set by their own scrolling, so a resize or a rotation that moves the
     pane doesn't count as leaving it */
  let stickEnd = true;
  addEventListener("scroll", () => { const r = SW.route(); if (r[0] !== "inbox") return; if (!r[1]) listY = scrollY; else if (!scroller() && document.querySelector(".ibx-thread, .ibx-phone")) stickEnd = atEnd(null); }, { passive: true });
  document.addEventListener("scroll", e => { const sc = scroller(); if (sc && e.target === sc) stickEnd = atEnd(sc); }, { capture: true, passive: true });
  /* before each drawing: where the conversation was scrolled to, so the new drawing keeps the place, or stays with the newest text */
  function beforeDraw() {
    const r = SW.route();
    if (r[0] !== "inbox" || !r[1] || r[1] === "group" || !document.querySelector(".ibx-thread, .ibx-phone")) { pane = null; return; }
    const el = scroller(); pane = { key: lastKey, top: el ? el.scrollTop : scrollY };
  }
  /* a bubble as wide as its longest line (a wrapped text would otherwise take the whole width) */
  function hug() {
    document.querySelectorAll(".ibx-m .bub, .ibx-phone .ph-m").forEach(b => {
      const t = b.querySelector(".t"); if (!t) return;
      b.style.width = "";
      const rs = [...t.getClientRects()].filter(x => x.width > 0); if (rs.length < 2) return;
      const cs = getComputedStyle(b), w = Math.max(...rs.map(x => x.right)) - Math.min(...rs.map(x => x.left));
      b.style.width = (Math.ceil(w) + 5 + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight)) + "px";
    });
  }
  document.addEventListener("input", e => { if (!e.target || e.target.id !== "ibxText") return; const sc = scroller(); if (sc && atEnd(sc)) requestAnimationFrame(() => { sc.scrollTop = sc.scrollHeight; }); });
  function afterDraw() {
    const r = SW.route(), root = document.documentElement;
    if (r[0] !== "inbox") { lastKey = ""; return; }
    const key = r.join("/") + "?" + (location.hash.split("?")[1] || ""), was = lastKey, entered = key !== lastKey; lastKey = key;
    const top = document.querySelector(".app .top"), bar = document.querySelector(".actionbar");
    if (top) root.style.setProperty("--ibx-head", top.offsetHeight + "px");
    root.style.setProperty("--ibx-bar", (bar ? bar.offsetHeight : 0) + "px");
    fitBox(document.getElementById("ibxText")); fitBody(document.getElementById("ibxBody"));
    if (entered && was.indexOf("inbox?") === 0 && r[1]) leftY = listY;
    const convo = document.querySelector(".ibx-thread, .ibx-phone");
    if (convo) {
      hug();
      const el = scroller(), set = y => { if (el) el.scrollTop = y; else scrollTo(0, y); }, end = () => set(el ? el.scrollHeight : root.scrollHeight);
      const at = query().get("at"), msg = at ? [...convo.querySelectorAll("li[data-ev]")].find(x => x.dataset.ev === at) : null;
      if (entered || !pane || pane.key !== key) {
        if (msg) {
          const pin = convo.querySelector(".ibx-pin"), off = (pin ? pin.offsetHeight : 0) + 14;
          set(Math.max(0, el ? msg.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - off : msg.getBoundingClientRect().top + scrollY - (top ? top.offsetHeight : 0) - off));
          msg.classList.add("hl"); stickEnd = false;
        } else { end(); stickEnd = true; }
        const ta = document.getElementById("ibxText"); if (focusText && ta) ta.focus();
        focusText = false;
      } else if (stickEnd || toEnd) { end(); stickEnd = true; }
      else set(pane.top);
      toEnd = false;
      /* opening a conversation marks it read, and so does a new reply while it's open */
      const p = pendingRead; pendingRead = null;
      if (p && p.id === r[1] && r[2] !== "phone" && document.visibilityState !== "hidden") {
        if (p.prac) { if ((pracSeen[p.id] || 0) < p.at) pracSeen[p.id] = p.at; }
        else markRead(p.id, p.at);
      }
      /* a reply that arrives while the conversation is open is read out */
      const last = [...document.querySelectorAll("li.ibx-m.in[data-ev]")].pop();
      if (last && r[1] && said[r[1]] && said[r[1]] !== last.dataset.ev && !entered) SW.say(firstOf(r[1]) + ": " + (last.querySelector(".bub") || last).textContent.replace(/^[^:]*:\s*/, "").trim());
      if (last && r[1]) said[r[1]] = last.dataset.ev;
    } else if (!r[1] && entered && was.indexOf("inbox/") === 0 && was.indexOf("inbox/group") !== 0) scrollTo(0, leftY);
  }
  SW.watch(() => { beforeDraw(); setTimeout(afterDraw, 0); });

  /* ---------- taps ---------- */
  document.addEventListener("click", e => {
    const tile = e.target.closest("[data-g^='ibx-']");
    if (tile && document.getElementById("app").contains(tile)) {
      const a = tile.dataset.g, id = SW.route()[1];
      if (a === "ibx-compose") composeSheet();
      else if (a === "ibx-report") reportSheet(id);
      else if (a === "ibx-nophone") { const d = driverOf(id); SW.sheet.open({ title: "No phone number", desc: (SW.first(d && d.name) || "This driver") + " has no phone number in the tracker. Add it there, then call from here.", actions: `<button class="btn second h48" type="button" data-sheet="close" data-first>Close</button><a class="btn primary h48" href="${esc(SW.TRACKER_URL)}#drivers" target="_blank" rel="noopener" data-sheet="close">Open the tracker</a>` }); }
      return;
    }
    const b = e.target.closest("[data-ib]"); if (!b || !document.getElementById("app").contains(b)) return;
    const act = b.dataset.ib, id = b.dataset.id || SW.route()[1];
    if (act === "view") { view = b.dataset.v; SW.set({}); SW.say(b.textContent + " shown"); return; }
    if (act === "send") { sendText(id); return; }
    if (act === "plus") { const f = document.getElementById("ibxFile"); if (f) f.click(); return; }
    if (act === "unpic") { if (pics[id] && pics[id].url) URL.revokeObjectURL(pics[id].url); delete pics[id]; SW.set({}); SW.say("Picture removed"); return; }
    if (act === "notlive") { notLiveSheet(id, b.dataset.mode); return; }
    if (act === "pause") { if (!b.disabled) togglePause(id); return; }
    if (act === "done") { markDone(SW.route()[1], b.dataset.id); return; }
    if (act === "retry") { retry(SW.route()[1], b.dataset.id); return; }
    if (act === "discard") { discard(SW.route()[1], b.dataset.id); return; }
    if (act === "report") { reportSheet(SW.route()[1]); return; }
    if (act === "pic") { pictureSheet(b.dataset.ev, +b.dataset.i || 0); return; }
    if (act === "who") { whoSheet(); return; }
    if (act === "tpl") { tplSheet(); return; }
    if (act === "close") {   /* a draft only: this tap saves and sends nothing */
      const w = ws(), g = SW.currentGroup(); if (!g) return; const d = groupDraft(w, g);
      d.close = !d.close;
      SW.drafts.keep(); SW.set({}); SW.say(d.close ? "Closing " + storeLabel(w, g, d.sid) + " is drafted. Review it before anything changes." : "Not closing the store"); return;
    }
    if (act === "review-close") { const w = ws(), g = SW.currentGroup(); if (!g) return; const d = groupDraft(w, g); d.result = null; d.cErr = null; d.closeEvs = null; d.closeSendMark = ""; d.closeMark = SW.newId("m"); SW.drafts.keep(); SW.go("inbox/group/close"); return; }
    if (act === "gsend") { if (!b.disabled) sendGroup(); return; }
    if (act === "do-close") { if (!b.disabled) doClose(); return; }
    if (act === "look-again") { const w = ws(), g = SW.currentGroup(); if (!g) return; const d = groupDraft(w, g); d.cErr = null; d.closeMark = SW.newId("m"); SW.drafts.keep(); SW.set({}); SW.say("Showing the latest plan"); return; }
    if (act === "retry-texts") { const g = SW.currentGroup(); if (!g) return; closeTexts(g, groupDraft(ws(), g)); return; }
    if (act === "reopen") { reopen(); return; }
    if (act === "done-close") { const g = SW.currentGroup(); if (g) SW.drafts.drop(GKEY(g.id)); SW.backTo("inbox"); return; }
  });
  document.addEventListener("change", e => {
    const el = e.target; if (!el || !el.dataset || !el.dataset.ib || !document.getElementById("app").contains(el)) return;
    const w = ws(), g = SW.currentGroup(); if (!g) return;
    const d = groupDraft(w, g);
    if (el.dataset.ib === "gstore") { d.sid = el.value; if (!d.sid) d.close = false; d.gErr = null; }
    else if (el.dataset.ib === "gday") { if (/^\d{4}-\d{2}-\d{2}$/.test(el.value) && el.value >= SW.todayIn(g.tz)) d.day = el.value; d.gErr = null; }
    else return;
    SW.drafts.keep(); SW.set({});
    const a = audience(ws(), g, d.sid, d.day); SW.say(SW.plural(a.texts.length, "driver") + (a.people.length ? ": " + namesLine(a.people) : ""));
  });
  document.addEventListener("input", e => {
    if (!e.target || e.target.id !== "ibxBody") return;
    const g = SW.currentGroup(); if (!g) return;
    const w = ws(), d = groupDraft(w, g); d.body = e.target.value; d.edited = true; d.gErr = null; SW.drafts.keep();
    const btn = document.querySelector("[data-ib='gsend']");
    if (btn && !d.close) { const a = audience(w, g, d.sid, d.day), can = SW.practiceFor(g.id, d.day) || (SW.textingLive(w) && canMsg()); btn.disabled = !can || !a.texts.length || !T(d.body); }
  });
  /* a tap on the date opens the phone's own date picker (the box is see-through over the drawn date) */
  document.addEventListener("click", e => { const t = e.target.closest("#ibxDay"); if (t && typeof t.showPicker === "function") { try { t.showPicker(); } catch (err) { SW.fail("date picker", err); } } });

  /* the compose tile: a message to one driver of the group */
  function composeSheet() {
    const w = ws(), g = SW.currentGroup(); if (!g) return;
    const cx = ctxOf(w, g), crew = crewOf(w, g);
    SW.sheet.open({ title: "New message", desc: "To one driver in " + g.name + ". Only they get it.",
      body: crew.length ? `<div class="card radios ibx-pick">${crew.map((d, i) => `<button class="rrow" type="button" data-sheet-act="${esc(d.id)}"${i ? "" : " data-first"}>${avOf(d.id)}<span class="pk"><span class="pn">${esc(d.name)}</span><span class="rsub">${esc(roleText(w, cx, d.id) || "In the crew")}${consentOf(w, d).k !== "yes" ? ` · <span class="cs ${consentOf(w, d).tone}">${esc(consentOf(w, d).label)}</span>` : ""}</span></span>${I("right", "go")}</button>`).join("")}</div>`
        : `<p class="fnote">${esc("Nobody is in " + g.name + "’s crew yet.")}</p><a class="textbtn" href="#/groups/${esc(g.id)}/crew" data-sheet="close">Choose the crew</a>`,
      onAct: id => { SW.sheet.close(true); focusText = true; SW.go("inbox/" + encodeURIComponent(id)); } });
  }
})(window.SW);
