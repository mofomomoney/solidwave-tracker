/* SolidWave Dispatch, batch 3: Morning coverage on the phone. Screens 01, 05 and 08 (one board at different moments), 02 (a truck's
   "What happened", which is also 06 No reply and 65 Delivery issue), 03 (choose a backup), 04 and 54 (an offer waiting for a reply),
   07 (no backup available), 09 (release standby) and 10 (a late reply). 46 is the computer layout: later.
   Everything is read from the shared day model (day.js: SW.dayState), so the counts, the alert, the rows, the history and the action
   change together. Texting isn't live yet (batch 9): until it is, anything that would text runs as practice on this page only, and a
   decision that needs no text (a release, a call, a driver put on a truck by hand) is saved without one.
   Addresses: #/morning (?day=YYYY-MM-DD), #/morning/truck/<slot key>, …/backup (03), …/cover (07), #/morning/release (09),
   #/morning/late/<reply id> (10), #/morning/practice?g=&day=&scen= (starts a practice morning: out | quiet | delivery | late | none). */
"use strict";
(function (SW) {
  const esc = SW.esc, I = SW.icon;
  const W = () => SW.state.ws || {};
  const T = s => String(s == null ? "" : s).trim();
  const query = () => new URLSearchParams(location.hash.split("?")[1] || "");
  SW.addIcons({ pause: "M8 5v14 M16 5v14", skip: "M5 5l10 7-10 7z M19 5v14" });

  /* ---------- people, stores, times ---------- */
  const drv = id => (W().drivers || []).find(d => d.id === id) || null;
  const nameOf = id => T((drv(id) || {}).name) || "A driver";
  const firstOf = id => SW.first(nameOf(id)) || "The driver";
  const shortOf = id => { const w = nameOf(id).split(/\s+/).filter(Boolean); return w.length > 1 ? w[0] + " " + w[w.length - 1][0] + "." : w[0] || "A driver"; };
  const storeOf = s => (s && s.store ? SW.storeShort(s.store.s, W().stores) : "A store");
  const unit = s => (s && s.truck ? T(s.truck.unit) : "");
  const truckWord = s => (unit(s) ? "Truck " + unit(s) : "The truck");
  const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
  const num = n => (n >= 0 && n <= 10 ? NUM[n] : String(n));
  const Num = n => { const x = num(n); return x.charAt(0).toUpperCase() + x.slice(1); };
  const and = a => (a.length <= 1 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
  const dayText = day => SW.parseYmd(day).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  const pl = (n, one, many) => SW.plural(n, one, many);
  const telOf = id => { const e = SW.e164((drv(id) || {}).phone); return e ? "tel:" + e : ""; };
  const phoneText = id => SW.phoneText((drv(id) || {}).phone);
  const avatar = (id, size) => `<span class="av t${SW.tone(id)} a${size}" aria-hidden="true">${esc(SW.initials(nameOf(id)) || "?")}</span>`;
  const pill = (tone, text) => `<span class="pill ${tone}"><span class="dot" aria-hidden="true"></span>${esc(text)}</span>`;
  const lrowHtml = (o) => `<${o.href ? `a href="${esc(o.href)}"` : o.act ? `button type="button" data-m="${esc(o.act)}"${o.key ? ` data-key="${esc(o.key)}"` : ""}` : "div"} class="lrow ${o.cls || "l64"}">${o.lead}<span class="txt"><span class="t1" style="display:block">${esc(o.t1)}</span><span class="t2" style="display:block">${esc(o.t2)}</span></span>${o.state ? `<span class="state ${o.stateTone || ""}">${esc(o.state)}</span>` : ""}${o.href || o.act ? I("right", "go") : ""}</${o.href ? "a" : o.act ? "button" : "div"}>`;
  const tileHtml = (tint, icon) => `<span class="itile tint-${tint}">${I(icon)}</span>`;

  /* the time things happened, on the group's clock: "4:28" on the morning itself, "6:04 PM" otherwise */
  const Z = { tz: "America/Chicago", day: "" };
  const at = ms => SW.clockAt(ms, Z.tz);
  const tl = ms => { const m = SW.minsAt(ms, Z.tz); return SW.dayAt(ms, Z.tz) === Z.day && m < 720 ? SW.clockShort(m) : SW.clockOf(m); };
  const minsTo = (ms, now) => Math.round((ms - now) / 60000);
  const untilText = (ms, now) => { const m = minsTo(ms, now); return m > 0 ? pl(m, "minute") + " to start" : m === 0 ? "Starts now" : "Started " + pl(-m, "minute") + " ago"; };

  /* ---------- which group and day ---------- */
  const todayOf = g => SW.todayIn(g.tz);
  const simFor = g => !!g && SIM.on && SIM.gid === g.id && SW.practiceFor(g.id, SIM.day);
  const dayFor = g => { if (simFor(g)) return SIM.day; const d = query().get("day"); return /^\d{4}-\d{2}-\d{2}$/.test(d || "") ? d : todayOf(g); };
  const dq = (g, day) => (simFor(g) || day === todayOf(g) ? "" : "?day=" + day);
  const truckPath = (g, day, key, sub) => "morning/truck/" + encodeURIComponent(key) + (sub ? "/" + sub : "") + dq(g, day);
  const truckHref = (g, day, key, sub) => "#/" + truckPath(g, day, key, sub);
  const boardPath = (g, day) => "morning" + dq(g, day);
  const boardHref = (g, day) => "#/" + boardPath(g, day);
  const live = () => SW.textingLive(W());
  const ready = () => { const w = W(); return !!w.dayready && !w.dayfail; };
  /* the day as the board shows it. Until texting is live a driver can't text IN, so a start that passed without a check-in is no
     evidence of anything and isn't raised as a problem (practice and a live morning raise it) */
  const viewOf = (w, g, day) => {
    const st = SW.dayState(w, g, day); st.texting = live() || st.practice;
    if (!st.texting) {
      st.problems = st.problems.filter(p => p.kind !== "missed");
      st.slots.forEach(s => { if (s.state === "notext") Object.assign(s, { state: "scheduled", tone: SW.SLOT_LOOK.scheduled[0], label: SW.SLOT_LOOK.scheduled[1] }); });
    }
    return st;
  };
  /* why a driver gets no texts, in words */
  const noTextWords = why => (why === "opted out" ? "opted out of texts" : why === "no mobile number" ? "has no mobile number in the tracker" : "hasn’t signed up for texts");

  /* ---------- practice: a morning on a pretend clock, on this page only (SW.practice keeps its records) ----------
     The clock runs one practice minute a second and stops by itself when something needs a decision; Next jumps to the next thing
     that happens. The scheduled texts come from SW.dueTexts; the drivers answer the way the scenario says; an offer that runs out or
     gets a NO goes to the next backup, and the owner is alerted when nobody is left, the way the texting helper will on a live
     morning. The dispatcher's own buttons are the same as live ones and write practice records. Nothing is texted or saved. */
  /* [id, title, line, can it run (it needs a driver on a route who can be texted)] */
  const NOBODY = "Nobody on a route has signed up for texts";
  const SCEN = [
    ["out", c => (c.out ? firstOf(c.out.planned) + " replies OUT" : "A driver replies OUT"), c => (c.out ? storeOf(c.out) + " · " + SW.clock(c.out.start) : NOBODY), c => !!c.out],
    ["quiet", c => (c.quiet ? firstOf(c.quiet.planned) + " goes quiet" : "A driver goes quiet"), c => (c.quiet ? storeOf(c.quiet) + " · " + SW.clock(c.quiet.start) : NOBODY), c => !!c.quiet],
    ["delivery", c => (c.quiet ? firstOf(c.quiet.planned) + "’s text fails" : "A text fails"), c => (c.quiet ? "The phone company can’t deliver it" : NOBODY), c => !!c.quiet],
    ["late", () => "A late YES arrives", c => (c.out ? "Keep the accepted driver" : NOBODY), c => !!c.out],
    ["none", c => (c.backups.length > 1 ? "Both backups unavailable" : "No backup available"), c => (c.out ? "Escalate to dispatcher" : NOBODY), c => !!c.out]
  ];
  const SIM = { on: false, gid: "", day: "", scen: "", playing: false, queue: [], seen: new Set(), problems: new Set(), silent: new Set(), cast: null, offers: 0, seq: 0 };
  SW.morningSim = SIM;   /* (the checks read it) */
  function castFor(w, g, day) {
    const st = SW.dayState(w, g, day, { now: 0 }), can = id => SW.canText(w, id).ok;
    const filled = st.slots.filter(s => s.planned && s.startMs != null && can(s.planned));
    const pick = i => filled[Math.min(i, filled.length - 1)] || null;
    return { out: pick(1), quiet: pick(3), backups: st.plan.standby.slice(), filled,
      notext: st.slots.filter(s => s.planned && !can(s.planned)).map(s => s.planned).concat(st.plan.standby.filter(id => !can(id))) };
  }
  /* (each record gets its id here, so a later record can point at it) */
  const pAdd = list => { const evs = (Array.isArray(list) ? list : [list]).filter(Boolean).map(e => Object.assign({ id: SW.newId("p"), by: "practice" }, e)); if (evs.length) SW.practiceAdd(evs); return evs; };
  const sq = (t, run) => SIM.queue.push({ at: t, run, n: SIM.seq++ });
  const problemDriver = id => { const c = SIM.cast; if (!c) return false; return (["out", "late", "none"].indexOf(SIM.scen) >= 0 && !!c.out && c.out.planned === id) || (["quiet", "delivery"].indexOf(SIM.scen) >= 0 && !!c.quiet && c.quiet.planned === id); };
  const stAt = (g, t) => SW.dayState(W(), g, SIM.day, { now: t == null ? SW.practice.clock : t });
  function simStart(g, day, scen) {
    const w = W();
    SW.practiceStart({ gid: g.id, day, clock: SW.msAt(day, -361, g.tz), scen });
    Object.assign(SIM, { on: true, gid: g.id, day, scen, playing: false, queue: [], seen: new Set(), problems: new Set(), silent: new Set(), cast: castFor(w, g, day), offers: 0, seq: 0 });
    /* drivers who show up text IN a while before their start */
    SIM.cast.filled.forEach((s, i) => { if (!problemDriver(s.planned)) sq(s.startMs - (i % 3 === 0 ? 30 : 8) * 60000, t => checkIn(g, s.key, s.planned, t)); });
    /* the evening before runs straight away; the clock then waits just before the first morning text */
    const first = SW.nextTexts(w, g, day, SW.msAt(day, 0, g.tz)).filter(x => x.step !== "confirm")[0];
    advance(g, first ? first.at - 60000 : SW.msAt(day, 240, g.tz), true);
    SIM.problems = new Set(problemKeys(g)); SIM.playing = true; SW.set({});
  }
  function simStop() { Object.assign(SIM, { on: false, playing: false, queue: [], cast: null }); SW.practiceStop(); }
  function checkIn(g, key, id, t) {
    const s = stAt(g, t).slots.find(x => x.key === key);
    return !s || s.driverId !== id || s.inAt ? [] : [{ kind: "reply", driverId: id, slotKey: key, word: "IN", body: "IN", dir: "in", step: "arrive", at: t }];
  }
  /* what each new record makes a simulated driver do */
  function react(g) {
    const c = SIM.cast; if (!c) return;
    SW.practice.events.forEach(e => {
      if (SIM.seen.has(e.id)) return; SIM.seen.add(e.id);
      if (e.kind === "text" && e.dir === "out") {
        const id = e.driverId, t = e.at;
        if (e.step === "confirm") { sq(t + (2 + (SIM.seq % 7) * 2) * 60000, tt => [{ kind: "reply", driverId: id, slotKey: e.slotKey, word: "YES", body: "YES", dir: "in", step: "confirm", at: tt }]); return; }
        if (e.step === "ready" || e.step === "remind") {
          if (e.status !== "delivered") return;   /* (a text that didn't arrive gets no answer) */
          if (problemDriver(id) && ["out", "late", "none"].indexOf(SIM.scen) >= 0) { if (e.step === "ready") sq(t + 3 * 60000, tt => [{ kind: "reply", driverId: id, slotKey: e.slotKey, word: "OUT", body: "OUT", dir: "in", step: "ready", at: tt }]); return; }
          if (problemDriver(id) && (SIM.scen === "quiet" || (SIM.scen === "delivery" && !e.again))) return;
          sq(t + (2 + (SIM.seq % 3)) * 60000, tt => { const s = stAt(g, tt).slots.find(x => x.key === e.slotKey); return s && s.driverId === id && !s.readyAt ? [{ kind: "reply", driverId: id, slotKey: e.slotKey, word: "READY", body: "READY", dir: "in", step: "ready", at: tt }] : []; });
          return;
        }
        if (e.step === "standby") sq(t + (3 + Math.max(0, c.backups.indexOf(id)) * 3) * 60000, tt => [{ kind: "reply", driverId: id, word: "READY", body: "READY", dir: "in", step: "standby", at: tt }]);
        return;
      }
      if (e.kind === "offer") {
        SIM.offers++;
        const says = SIM.scen === "none" ? (SIM.offers === 1 ? "NO" : "") : "YES";
        if (says) sq(e.at + (says === "NO" ? 2 : 4) * 60000, tt => answer(g, e, says, tt));   /* (no answer: the offer runs out) */
        return;
      }
      if (e.kind === "accept" || e.kind === "assign") {
        const s = stAt(g, e.at).slots.find(x => x.key === e.slotKey);
        if (s && s.startMs != null && SW.canText(W(), e.driverId).ok) sq(Math.min(e.at + 18 * 60000, s.startMs - 2 * 60000), tt => checkIn(g, e.slotKey, e.driverId, tt));
        if (SIM.scen === "late" && c.out && s && s.planned === c.out.planned && e.driverId !== c.out.planned) sq(e.at + 9 * 60000, tt => [{ kind: "reply", driverId: c.out.planned, word: "other", body: "I can make it now.", dir: "in", at: tt }]);
        return;
      }
      if (e.kind === "call" && (e.data || {}).outcome === "ready") {
        const s = stAt(g, e.at).slots.find(x => x.key === e.slotKey);
        if (s && s.startMs != null && SW.canText(W(), e.driverId).ok) sq(Math.max(e.at + 10 * 60000, s.startMs - 5 * 60000), tt => checkIn(g, e.slotKey, e.driverId, tt));
      }
    });
  }
  /* a simulated YES or NO to an offer that is still open */
  function answer(g, offer, word, t) {
    if (!offer || SIM.silent.has(offer.id)) return [];
    const s = stAt(g, t).slots.find(x => x.key === offer.slotKey);
    if (!s || !s.offer || s.offer.id !== offer.id) return [];
    const reply = { kind: "reply", driverId: offer.driverId, word, body: word, dir: "in", step: "offer", at: t };
    if (word === "NO") return [reply, { kind: "decline", driverId: offer.driverId, slotKey: s.key, ref: offer.id, at: t }];
    return [reply, { kind: "accept", driverId: offer.driverId, slotKey: s.key, ref: offer.id, at: t },
      { kind: "text", step: "accepted", driverId: offer.driverId, slotKey: s.key, dir: "out", auto: true, status: "delivered", at: t, body: SW.textFor(W(), g, SIM.day, "accepted", s, offer.driverId) }];
  }
  /* offers with no answer recorded yet (their own records, so one that ends on this very minute is still seen) */
  const openOffers = () => { const ev = SW.practice.events, done = new Set(ev.filter(e => (e.kind === "accept" || e.kind === "decline" || e.kind === "expire") && e.ref).map(e => e.ref)); return ev.filter(e => e.kind === "offer" && !done.has(e.id)); };
  /* an offer that ended without a YES: the next backup gets it, or the owner is alerted */
  function moveOn(g, key, t) {
    const st = stAt(g, t), s = st.slots.find(x => x.key === key);
    if (!s || s.driverId || s.offer) return [];
    const c = SW.candidatesFor(st, key);
    if (c.ok.length) { const id = c.ok[0].driverId; return offerEvents(g, SIM.day, s, id, t, offerText(W(), g, SIM.day, s, id, t), true); }
    if (c.phone.length || s.escalations.length) return [];   /* (a backup who isn't on texts is called by dispatch) */
    return [{ kind: "escalate", slotKey: key, status: "sent", auto: true, at: t, note: "No backup took " + storeOf(s) + "." }];
  }
  /* the next thing that happens, from `from` to `to` (texts due, a simulated answer, an offer running out) */
  function nextAt(g, from, to) {
    let t = Infinity;
    /* (texts overdue now, and those still to come, both read from how things stand now) */
    SW.dueTexts(W(), g, SIM.day, from).forEach(x => { t = Math.min(t, from); });
    SW.nextTexts(W(), g, SIM.day, from).forEach(x => { if (x.at <= to) t = Math.min(t, x.at); });
    SIM.queue.forEach(x => { if (x.at <= to) t = Math.min(t, Math.max(x.at, from)); });
    openOffers().forEach(e => { if (e.until && e.until <= to) t = Math.min(t, Math.max(e.until, from)); });
    return t === Infinity ? null : t;
  }
  function runAt(g, t) {
    const w = W(), c = SIM.cast;
    SW.dueTexts(w, g, SIM.day, t).forEach(x => {
      const fail = SIM.scen === "delivery" && c.quiet && x.driverId === c.quiet.planned && x.step === "ready" && !SW.practice.events.some(e => e.kind === "text" && e.step === "ready" && e.driverId === x.driverId);
      const [ev] = pAdd({ kind: "text", step: x.step, driverId: x.driverId, slotKey: x.slotKey || undefined, at: x.at, body: x.body, dir: "out", auto: true, status: fail ? "queued" : "delivered" });
      if (fail) sq(x.at + 60000, tt => [{ kind: "status", ref: ev.id, status: "failed", why: "No confirmation from carrier.", at: tt }]);
    });
    SIM.queue.sort((a, b) => a.at - b.at || a.n - b.n);
    while (SIM.queue.length && SIM.queue[0].at <= t) { const x = SIM.queue.shift(); pAdd(x.run(x.at)); }
    openOffers().forEach(e => { if (!e.until || e.until > t) return; pAdd({ kind: "expire", driverId: e.driverId, slotKey: e.slotKey, ref: e.id, at: e.until, auto: true }); pAdd(moveOn(g, e.slotKey, e.until)); });
    /* a NO moves the offer on too */
    SW.practice.events.filter(e => e.kind === "decline" && !SIM.seen.has("mv" + e.id)).forEach(e => { SIM.seen.add("mv" + e.id); pAdd(moveOn(g, e.slotKey, e.at)); });
  }
  function advance(g, to, quiet) {
    if (!SIM.on) return;
    for (let i = 0; i < 400; i++) {
      react(g);
      const t = nextAt(g, SW.practice.clock, to); if (t == null || t > to) break;
      SW.practice.clock = Math.max(SW.practice.clock, t);
      runAt(g, SW.practice.clock);
    }
    SW.practice.clock = Math.max(SW.practice.clock, to); react(g);
    if (!quiet) pauseIfNeeded(g);
    SW.set({});
  }
  const problemKeys = g => { const st = stAt(g); return st.problems.filter(p => p.kind !== "offer").map(p => p.kind + ":" + p.slotKey).concat(st.release.ready && st.release.waiting.length ? ["release"] : []); };
  function pauseIfNeeded(g) {
    const now = problemKeys(g), fresh = now.filter(k => !SIM.problems.has(k));
    SIM.problems = new Set(now);
    if (fresh.length && SIM.playing) { SIM.playing = false; SW.say("Practice paused: " + (fresh[0] === "release" ? "every truck is in" : "something needs you")); }
    if (SIM.playing && nextAt(g, SW.practice.clock, Infinity) == null) { SIM.playing = false; SW.say("Practice morning finished"); }
  }
  /* one practice minute each second while it plays, on Morning's own pages */
  const onMorning = () => SW.route()[0] === "morning";
  let ticker = 0, lastMinute = 0;
  function tick() {
    const g = SIM.on ? SW.groupById(W(), SIM.gid) : null, cur = SW.currentGroup && SW.currentGroup();
    try {
      if (g && SIM.playing && onMorning() && cur && cur.id === g.id && !SW.sheet.isOpen()) advance(g, SW.practice.clock + 60000);
      liveTick();
    } catch (e) { SW.fail("morning clock", e); }
    ticker = setTimeout(tick, 1000);
  }
  /* a live morning moves with the real clock: the countdown each second, the rest each minute */
  function liveTick() {
    const ring = document.getElementById("mring");
    if (ring) {
      const until = +ring.dataset.until, from = +ring.dataset.from, now = SW.nowFor(ring.dataset.g, ring.dataset.day);
      const left = Math.max(0, until - now), frac = until > from ? left / (until - from) : 0;
      const c = document.getElementById("mcount"); if (c) c.textContent = mmss(left);
      const p = ring.querySelector(".rp"); if (p) p.setAttribute("stroke-dasharray", (frac * 376.991).toFixed(3) + " 376.992");
      if (!left && !SIM.playing) { SW.set({}); return; }
    }
    const m = Math.floor(SW.now() / 60000);
    if (m !== lastMinute) { lastMinute = m; if (onMorning() && !SIM.playing) SW.set({}); }
  }
  const mmss = ms => String(Math.floor(ms / 60000)).padStart(2, "0") + ":" + String(Math.floor(ms / 1000) % 60).padStart(2, "0");
  ticker = setTimeout(tick, 1000);

  /* ---------- saving: one tap, one save. The same records (ids and mark) go again on a retry, so a double tap or a lost answer
     saves once; a failure says why and keeps the choice; another phone acting first asks to look again ---------- */
  const WHY = { "permission-denied": "This account can’t save mornings.", unavailable: "No connection. Nothing was saved: try again.",
    "deadline-exceeded": "The connection is slow. Nothing was saved: try again.", "failed-precondition": "No connection. Nothing was saved: try again.",
    "signed-out": "You’re signed out. Sign in again, then try again." };
  const ACT = {};
  const busy = key => !!(ACT[key] && ACT[key].busy);
  function save(key, g, day, build, done) {
    const a = ACT[key] || (ACT[key] = {});
    if (a.busy) return;
    if (!SW.can("morning") && !SW.practiceFor(g.id, day)) { a.err = { msg: SW.blockedWhy("morning") }; SW.set({}); return; }
    if (!a.mark || !a.events) { a.err = null; const evs = build(); if (!evs || !evs.length) { SW.set({}); return; } a.mark = SW.newId("m"); a.events = evs.map(e => (e.id && e.gid ? e : SW.newEvent(g.id, day, e))); }
    a.busy = true; a.err = null; SW.set({});
    const evs = a.events;
    SW.dayWrite(W(), g.id, day, evs, a.mark).then(r => {
      delete ACT[key];
      if (SIM.on && r === "practice") react(g);
      done(r, evs); SW.set({});
    }, err => {
      a.busy = false; SW.fail("morning " + key.split(":")[0], err);
      a.err = err && err.code === "stale" ? { stale: true } : { msg: WHY[(err && err.code) || ""] || "Couldn’t save. Nothing was saved: try again." };
      if (a.err.stale) { a.mark = ""; a.events = null; }
      SW.set({});
    });
  }
  const errOf = key => (ACT[key] && ACT[key].err) || null;
  const errNote = key => { const e = errOf(key); if (!e) return ""; return e.stale ? SW.ui.notice("amber", "alert", "Another phone acted first", "The morning changed. Look again, then decide.", `<button class="textbtn left" type="button" data-m="m-look" data-key="${esc(key)}">Look again</button>`) : SW.ui.notice("red", "alert", "Not saved", e.msg); };
  /* a text: queued for the texting helper on a live morning, delivered by pretend in practice */
  const textEv = (g, day, step, s, id, body, extra) => Object.assign(SW.newEvent(g.id, day, { kind: "text", step, driverId: id, slotKey: s ? s.key : undefined, dir: "out", auto: false, status: SW.practiceFor(g.id, day) ? "delivered" : "queued", body }), extra || {});
  const replyBy = (g, now) => now + ((g.backups || {}).reply || 5) * 60000;
  function offerText(w, g, day, s, id, now) { return SW.textFor(w, g, day, "offer", s, id, { "{Reply By}": SW.clockAt(replyBy(g, now), g.tz) }); }
  function offerEvents(g, day, s, id, now, body, auto) {
    const extra = auto ? { auto: true, at: now, by: "auto" } : { at: now }, txt = textEv(g, day, "offer", s, id, body, extra);
    return [txt, Object.assign(SW.newEvent(g.id, day, { kind: "offer", driverId: id, slotKey: s.key, until: replyBy(g, now), ref: txt.id }), extra)];
  }

  /* ---------- the frame, with the practice strip on every Morning page while practice runs ---------- */
  /* (batch 8) without "Run morning dispatch" the board is a view: one plain reason at the end (where its button would be), and the buttons that would change the
     morning are left out (calls, texts to read and practice still work); the rules refuse those saves too */
  const mayRun = g => SW.can("morning") || simFor(g);
  const CHANGE = /<button\b[^>]*\bdata-m="m-(?:offer|release|retext|resolve|alert|relief|edit)"[^>]*>[\s\S]*?<\/button>|<a\b[^>]*\bhref="[^"]*\/(?:backup|cover)(?:\?[^"]*)?"[^>]*>[\s\S]*?<\/a>/g;   /* (and the links into choosing a backup)*/
  const viewOf2 = html => { const h = String(html || "").replace(CHANGE, ""); return /<(a|button)\b/.test(h) ? h.replace(/<div class="btn-row">\s*(<(?:a|button)\b[^>]*>[\s\S]*?<\/(?:a|button)>)\s*<\/div>/, "$1") : ""; };
  function frame(g, o) {
    const ro = !mayRun(g), body = ro ? String(o.body || "").replace(CHANGE, "") + `<div class="mro">${SW.viewOnly("morning")}</div>` : o.body;
    return SW.frame({ active: "morning", top: o.top, body: `<div class="mp">${body}</div>` + (simFor(g) ? practiceStrip(g) : ""), action: ro ? viewOf2(o.action) : o.action || "" });
  }
  function practiceStrip() {
    const clk = at(SW.practice.clock);
    return `<div class="mprac" role="region" aria-label="Practice morning">
  <button class="mp-lab" type="button" data-m="m-psheet" aria-label="${esc("Simulation at " + clk + ". Practice options")}"><span class="pill violet"><span class="dot" aria-hidden="true"></span>Simulation</span><span class="mp-clk">${esc(clk)}</span></button>
  <button class="mp-ic" type="button" data-m="m-pplay" aria-label="${SIM.playing ? "Pause the practice clock" : "Run the practice clock"}">${I(SIM.playing ? "pause" : "play")}</button>
  <button class="mp-next" type="button" data-m="m-pnext"><span>Next</span>${I("skip")}</button>
</div>`;
  }
  const loadingBody = what => `<div class="empty" aria-busy="true"><div class="spinner" role="status" aria-label="${esc(what)}"></div></div>`;

  /* ---------- problems in words (the alert, the bell's list, the rows' edges) ---------- */
  function causeOf(s) { let e = null; s.events.forEach(x => { if (x.at === s.outAt && (x.kind === "reply" || x.kind === "call" || x.kind === "remove")) e = x; }); return e; }
  function outLine(s) {
    if (s.reason === "away") return firstOf(s.was) + " is away today";
    if (s.reason === "nobody") return "No driver is planned for " + truckWord(s).toLowerCase();
    if (s.reason === "removed") return firstOf(s.was) + " was taken off at " + at(s.outAt);
    const e = causeOf(s);
    return firstOf(s.was) + (e && e.kind === "call" ? " called out at " : " replied OUT at ") + at(s.outAt);
  }
  function problemWords(g, day, st, p) {
    const s = st.slots.find(x => x.key === p.slotKey);
    if (p.kind === "late") { const x = st.late.find(l => l.driverId === p.driverId && l.slotKey === p.slotKey && !l.resolved) || {};
      return { tone: "amber", icon: "message", t1: "Late reply from " + firstOf(p.driverId), t2: (x.open ? storeOf(s) + " is still open" : s && s.driverId ? firstOf(s.driverId) + " keeps " + storeOf(s) : storeOf(s)) + " · " + at(x.at), href: "#/morning/late/" + encodeURIComponent(x.id || "") + dq(g, day) }; }
    if (!s) return { tone: "gray", icon: "alert", t1: "A truck needs a look", t2: "", href: boardHref(g, day) };
    const href = truckHref(g, day, s.key), lastEsc = s.escalations[s.escalations.length - 1];
    if (p.kind === "out") return { tone: "red", icon: "warn", href, t1: storeOf(s) + " needs a driver", t2: p.noBackup ? "No backup is free" + (lastEsc && lastEsc.status !== "failed" ? " · Owner alerted at " + at(lastEsc.at) : "") : outLine(s) };
    if (p.kind === "offer") return { tone: "amber", icon: "clock", href, t1: storeOf(s) + " is waiting for " + firstOf(s.offer.to), t2: "Offer sent at " + at(s.offer.at) + " · Reply by " + at(s.offer.until) };
    if (p.kind === "delivery") return { tone: "red", icon: "warn", href, t1: storeOf(s) + " can’t reach " + firstOf(s.driverId), t2: (s.reminders.length && s.reminders[s.reminders.length - 1].status === "failed" ? "A reminder" : "The readiness text") + " didn’t go through" };
    if (p.kind === "noreply") return { tone: "amber", icon: "clock", href, t1: storeOf(s) + " hasn’t heard from " + firstOf(s.driverId), t2: "Reply window closed at " + at(s.closesAt) };
    if (p.kind === "missed") return { tone: "amber", icon: "pin", href, t1: storeOf(s) + " has no check-in", t2: firstOf(s.driverId) + " hasn’t texted IN · start was " + SW.clock(s.start) };
    return { tone: "gray", icon: "alert", href, t1: storeOf(s), t2: "" };
  }

  /* ---------- Screens 01, 05 and 08: the board ---------- */
  function freeLine(st) {
    const sb = st.standby; if (!sb.length) return "No backups today";
    const names = list => and(list.map(b => firstOf(b.driverId)));
    const driving = sb.filter(b => b.state === "assigned"), waiting = sb.filter(b => b.state === "free" || b.state === "offered"), gone = sb.filter(b => b.state === "released");
    if (st.release.ready) return [driving.length ? pl(driving.length, "backup") + " driving" : "", waiting.length ? waiting.length + " ready for release" : "", gone.length ? names(gone) + " released" : ""].filter(Boolean).join(" · ") || "No backups waiting";
    const free = sb.filter(b => b.state === "free");
    if (driving.length) return free.length ? names(free) + (free.length === 1 ? " is" : " are") + " still on standby" : "No other backup is free";
    if (!free.length) return sb.some(b => b.state === "offered") ? "No other backup is free" : "No backups are free";
    return names(free) + (free.length === 1 ? " is" : " are") + " available";
  }
  function boardAlert(g, day, st) {
    const p = st.problems[0];
    if (p) return problemWords(g, day, st, p);
    if (st.release.ready) {
      const waiting = st.standby.filter(b => b.state === "free" || b.state === "offered"), gone = st.standby.filter(b => b.state === "released");
      return { tone: "green", icon: "check", t1: "All " + st.counts.slots + (st.counts.slots === 1 ? " driver" : " drivers") + " checked in", href: waiting.length ? "#/morning/release" + dq(g, day) : "",
        t2: waiting.length ? and(waiting.map(b => firstOf(b.driverId))) + " can leave standby now." : gone.length ? and(gone.map(b => firstOf(b.driverId))) + (gone.length === 1 ? " was" : " were") + " released from standby." : "Every truck is covered." };
    }
    const calls = st.texting ? st.slots.filter(s => s.state === "notext") : [];
    if (calls.length) return { tone: "gray", icon: "phone", t1: "Call to confirm " + pl(calls.length, "driver"), t2: and(calls.map(s => firstOf(s.driverId))) + (calls.length === 1 ? " isn’t" : " aren’t") + " on texts: confirm by phone.", href: truckHref(g, day, calls[0].key) };
    const acc = st.slots.filter(s => s.state === "backup" && s.accepted).sort((a, b) => b.accepted.at - a.accepted.at)[0];
    if (acc) { const m = acc.startMs == null ? null : minsTo(acc.startMs, st.now);
      const yes = st.events.filter(e => e.kind === "reply" && e.driverId === acc.driverId && String(e.word).toUpperCase() === "YES" && e.at <= acc.accepted.at).pop();
      return { tone: "green", icon: "check", t1: firstOf(acc.driverId) + " accepted " + storeOf(acc), t2: "Accepted at " + at(acc.accepted.at) + (m == null ? "" : m > 0 ? " · " + m + " min to start" : " · start time passed"),
        href: yes ? "#/inbox/" + encodeURIComponent(acc.driverId) + "?at=" + encodeURIComponent(yes.id) : truckHref(g, day, acc.key) }; }
    if (!st.events.length && !st.practice && !live()) return { tone: "violet", icon: "play", t1: "Texting isn’t live yet", t2: "Trucks show as Scheduled until drivers can text. Practice a morning meanwhile.", href: "" };
    const next = st.texting ? SW.nextTexts(W(), g, day, st.now)[0] : null;
    return { tone: "gray", icon: "check", t1: "Nothing needs you right now", t2: next ? "Next: " + ((SW.STEP[next.step] || {}).name || "a text") + " for " + firstOf(next.driverId) + " at " + at(next.at) : "Every truck has a driver.", href: "" };
  }
  function alertCard(a) {
    const inner = `<span class="mic">${I(a.icon)}</span><span class="mtx"><span class="m1">${esc(a.t1)}</span>${a.t2 ? `<span class="m2">${esc(a.t2)}</span>` : ""}</span>${a.href ? I("right", "go") : ""}`;
    return a.href ? `<a class="malert ${a.tone}" href="${esc(a.href)}">${inner}</a>` : `<div class="malert ${a.tone}"${a.tone === "red" ? ' role="alert"' : ""}>${inner}</div>`;
  }
  const hasCover = (st, key) => { const c = SW.candidatesFor(st, key); return c.ok.length + c.phone.length > 0; };
  function boardAction(g, day, st) {
    const p = st.problems[0], slot = k => st.slots.find(x => x.key === k);
    if (p && p.kind === "out") return hasCover(st, p.slotKey) ? { cls: "primary", icon: "people", label: "Choose a backup", href: truckHref(g, day, p.slotKey, "backup") } : { cls: "primary", icon: "alert", label: "Review coverage", href: truckHref(g, day, p.slotKey, "cover") };
    if (p && p.kind === "late") return { cls: "primary", icon: "shield", label: "Review late reply", href: problemWords(g, day, st, p).href };
    if (p && p.kind === "offer") return { cls: "second", icon: "clock", label: "Check " + firstOf(slot(p.slotKey).offer.to) + "’s offer", href: truckHref(g, day, p.slotKey) };
    if (p) return { cls: "primary", icon: "arrow", label: "Review " + storeOf(slot(p.slotKey)), href: truckHref(g, day, p.slotKey) };
    if (st.release.ready && st.release.waiting.length) return { cls: "primary", icon: "check", label: "Review standby release", href: "#/morning/release" + dq(g, day) };
    const acc = st.slots.filter(s => s.state === "backup").sort((a, b) => ((b.accepted || {}).at || 0) - ((a.accepted || {}).at || 0))[0];
    if (acc) return { cls: "second", icon: "people", label: "Check on " + firstOf(acc.driverId), href: truckHref(g, day, acc.key) };
    if (!st.events.length && !st.practice && !live()) return { cls: "primary", icon: "play", label: "Practice this morning", act: "m-practice" };
    return null;
  }
  const actionHtml = a => !a ? "" : a.href ? `<a class="btn ${a.cls} mact" href="${esc(a.href)}">${I(a.icon)}<span>${esc(a.label)}</span></a>`
    : `<button class="btn ${a.cls} mact" type="button" data-m="${esc(a.act)}">${I(a.icon)}<span>${esc(a.label)}</span></button>`;
  const VIEW = { filter: "all", all: false };
  function boardRow(g, day, s, hot, look) {
    const t = SW.mins(s.start), who = s.driverId || s.was;
    const line = (who ? shortOf(who) : "No driver set") + " · " + (unit(s) || "No truck set");
    const tone = hot ? (hot.kind === "out" || hot.kind === "delivery" ? "red" : "amber") : "";
    look = look || SW.SLOT_LOOK[s.state];
    return `<a class="mrow${tone ? " edge " + tone : ""}" href="${esc(truckHref(g, day, s.key))}" aria-label="${esc((t == null ? "No start time" : SW.clock(s.start)) + ", " + storeOf(s) + ", " + line + ", " + look[1])}">
  <span class="mt">${t == null ? `<span class="mh need">Set</span><span class="ma">start</span>` : `<span class="mh">${esc(SW.clockShort(t))}</span><span class="ma">${t < 720 ? "AM" : "PM"}</span>`}</span>
  <span class="ms"><span class="mn">${esc(storeOf(s))}</span><span class="md">${esc(line)}</span></span>${pill(look[0], look[1])}${I("right", "go")}</a>`;
  }
  const strip = (a, b, c) => `<div class="mstrip"><div class="cells"><div class="cell"><div class="big">${esc(a)}</div><div class="lb">Covered</div></div><div class="cell"><div class="big">${esc(b)}</div><div class="lb">Checked in</div></div><div class="cell"><div class="big">${esc(c)}</div><div class="lb">Backups free</div></div></div></div>`;
  function pageBoard(g) {
    const w = W(), day = dayFor(g), info = SW.groupInfo(w, g), tid = SW.tplIdOn(g, day), off = !(tid && SW.tplById(w, tid));
    Z.tz = g.tz; Z.day = day;
    const stores = pl(info.stores.length, "store");
    const top = { title: "Morning", sub: dayText(day) + " / " + g.name + " · " + stores, subHtml: esc(dayText(day)) + " / " + SW.groupPick(g, stores), tile: { act: "m-bell", icon: "bell", label: "Needs attention" } };
    if (off && !simFor(g)) {
      let next = ""; for (let i = 1; i < 14 && !next; i++) { const d = SW.addDays(day, i), x = SW.tplIdOn(g, d); if (x && SW.tplById(w, x)) next = d; }
      top.tile.label = "Needs attention: nothing, " + g.name + " is off";
      return frame(g, { top, body: `<div class="empty">${I("moon", "big")}<h2>${esc(g.name + " is off " + SW.parseYmd(day).toLocaleDateString("en-US", { weekday: "long" }))}</h2><p>${esc("No texts go out and no trucks are planned for " + dayText(day) + ".")}</p>
${next ? `<a class="btn second h48" href="#/morning?day=${esc(next)}">${esc("See " + dayText(next))}</a>` : ""}<a class="textbtn" href="#/groups/${esc(g.id)}/edit" style="margin-top:12px">${esc("Change " + g.name + "’s days")}</a></div>` });
    }
    if (w.dayfail) {
      const plan = SW.planFor(w, g, day);
      top.tile.label = "Needs attention: this morning’s updates didn’t load";
      const rows = plan.slots.map(s => boardRow(g, day, Object.assign({}, s, { truck: (w.trucks || []).find(x => x.id === s.truckId) || null, was: "" }), null, ["gray", "Unknown"])).join("");
      return frame(g, { top, body: strip("– / " + plan.slots.length, "–", "–") + `<div class="mgap">${SW.ui.notice("red", "alert", "This morning’s updates couldn’t load", "The trucks below are the plan. Replies and check-ins are unknown until the updates load.", `<button class="textbtn left" type="button" data-act="retry">Retry</button>`)}</div>
${SW.ui.sec("Store check-ins", "", "margin-top:16.69px")}<div class="mlist" style="margin-top:10.31px">${rows}</div>` });
    }
    if (!w.dayready) return frame(g, { top, body: strip("–", "–", "–") + `<div class="mgap">${SW.ui.notice("gray", "clock", "Getting this morning’s updates", "Replies and check-ins show in a moment.")}</div>` + loadingBody("Loading this morning") });
    const st = viewOf(w, g, day), c = st.counts;
    const n = st.problems.filter(p => p.kind !== "offer").length;
    top.tile.label = n ? "Needs attention: " + pl(n, "problem") : st.problems.length ? "Needs attention: an offer is waiting" : "Needs attention: nothing right now";
    const hotOf = s => st.problems.find(p => p.slotKey === s.key && p.kind !== "late") || null;
    const rows = st.slots.slice().sort((a, b) => (hotOf(a) ? 0 : 1) - (hotOf(b) ? 0 : 1) || (a.startMs == null ? -1 : a.startMs) - (b.startMs == null ? -1 : b.startMs) || st.slots.indexOf(a) - st.slots.indexOf(b));
    const many = rows.length > 8, attn = rows.filter(s => hotOf(s) || st.late.some(l => !l.resolved && l.slotKey === s.key));
    const shown = many && VIEW.filter === "attn" ? attn : rows;
    const open = st.problems.find(p => p.kind === "out");
    const link = open ? `<a class="link" href="${esc(truckHref(g, day, open.slotKey, hasCover(st, open.slotKey) ? "backup" : "cover"))}">Find cover</a>` : `<a class="link" href="#/inbox">View texts</a>`;
    const seg = many ? `<div class="seg mseg" role="radiogroup" aria-label="Show"><button type="button" role="radio" aria-checked="${VIEW.filter === "attn"}" data-m="m-filter" data-v="attn">${esc("Needs attention (" + attn.length + ")")}</button><button type="button" role="radio" aria-checked="${VIEW.filter !== "attn"}" data-m="m-filter" data-v="all">${esc("All (" + rows.length + ")")}</button></div>` : "";
    const list = shown.length ? `<div class="mlist" style="margin-top:${many ? 12 : 10.31}px">${shown.map(s => boardRow(g, day, s, hotOf(s))).join("")}</div>`
      : `<div class="card pad empty-card" style="margin-top:12px"><p>${esc(rows.length ? "Nothing needs attention. Every truck is on track." : "No trucks are planned for this day.")}</p></div>`;
    const body = strip(c.covered + " / " + c.slots, String(c.checkedIn), String(c.backupsFree)) + `<div class="mgap">${alertCard(boardAlert(g, day, st))}</div>
${SW.ui.sec("Store check-ins", link, "margin-top:16.69px")}${seg}${list}
<p class="helper mfree">${esc(freeLine(st))}</p>`;
    return frame(g, { top, body, action: actionHtml(boardAction(g, day, st)) });
  }

  /* ---------- Screen 02 (and the states 06 and 65 below): one truck ---------- */
  function statusLine(s) {
    const who = s.driverId || s.was;
    if (!who) return { t: "Nobody is planned for this truck", tone: "" };
    if (!s.driverId) { const e = causeOf(s); return { t: s.reason === "away" ? "Away today" : s.reason === "removed" ? "Taken off at " + at(s.outAt) : e && e.kind === "call" ? "Called out at " + at(s.outAt) : "Replied OUT at " + at(s.outAt), tone: "red" }; }
    const byPhone = o => s.calls.some(c => c.outcome === o && c.driverId === s.driverId && c.at === (o === "in" ? s.inAt : s.readyAt));
    if (s.state === "in") return { t: (byPhone("in") ? "Checked in by phone at " : "Checked in at ") + at(s.inAt), tone: "green" };
    if (s.state === "backup") return { t: s.accepted && !s.accepted.manual ? "Accepted at " + at(s.accepted.at) : "Put on the truck at " + at((s.accepted || {}).at || s.since), tone: "violet" };
    if (s.state === "ready") return { t: (byPhone("ready") ? "Coming, by phone at " : "Ready since ") + at(s.readyAt), tone: "blue" };
    if (s.state === "confirmed") return { t: "Confirmed at " + at(s.confirmAt), tone: "" };
    if (s.state === "notext") return { t: (s.noTexts === "opted out" ? "Opted out of texts" : s.noTexts === "no mobile number" ? "No mobile number in the tracker" : "Not signed up for texts"), tone: "" };
    return { t: "Hasn’t confirmed yet", tone: "" };
  }
  /* what happened to a truck, in words, oldest first (CORE.md: What happened). o.late: the late-reply review's shorter history */
  function historyRows(g, day, st, s, o) {
    o = o || {};
    const evs = s.events.slice();
    st.late.filter(l => l.slotKey === s.key).forEach(l => { if (!evs.some(e => e.id === l.id)) { const e = st.events.find(x => x.id === l.id); if (e) evs.push(e); } });
    const texts = new Set(evs.filter(e => e.kind === "text").map(e => e.id));
    st.events.forEach(e => { if (e.kind === "status" && texts.has(e.ref) && e.status === "failed") evs.push(e); });
    evs.sort(SW.eventOrder);
    const hasYes = evs.some(e => e.kind === "reply" && String(e.word).toUpperCase() === "YES" && e.step === "confirm");
    const rows = [], add = (e, k, icon, tint, t1, t2, x) => rows.push(Object.assign({ at: e.at, id: e.id, k, icon, tint, t1, t2 }, x || {}));
    const startShort = SW.mins(s.start) == null ? "" : SW.clockShort(SW.mins(s.start)) + " ";
    evs.forEach(e => {
      const f = firstOf(e.driverId), w = String(e.word || "").toUpperCase();
      if (e.kind === "text") {
        if (e.step === "confirm") { if (!hasYes) add(e, "confirm", "calendar", "blue", "Confirmation sent", "No reply to it."); return; }
        if (e.step === "ready") return add(e, "ready", "message", "blue", "Readiness text sent", "“Can you make your " + startShort + "start?”");
        if (e.step === "remind") return add(e, "remind", "refresh", "amber", "Reminder sent", "No reply from " + f + " yet.");
        if (e.step === "arrive") return add(e, "arrive", "pin", "blue", "Check-in text sent", "Text IN at the store.");
        if (e.step === "accepted") return add(e, "details", "message", "green", "Truck details sent to " + f, "Text IN when you arrive.");
        if (e.step === "manual") return add(e, "manual", "message", "blue", "Text sent to " + f, "“" + T(e.body) + "”");
        return;
      }
      if (e.kind === "status") return add(e, "failed", "x", "red", "Delivery failed", e.why || "No confirmation from carrier.");
      if (e.kind === "reply") {
        if (w === "YES" && e.step === "confirm") return add(e, "yes", "check", "green", SW.dayAt(e.at, Z.tz) < day ? "Confirmed last night" : "Confirmed", f + " replied YES.");
        if (w === "OUT") return o.late ? add(e, "out", "x", "red", f + " reported OUT", "The position reopened.") : add(e, "out", "x", "red", f + " replied OUT", "The route reopened immediately.");
        if (w === "READY") return add(e, "readyR", "check", "blue", f + " replied READY", "Arrival is still pending.");
        if (w === "IN" || w === "PICTURE") return add(e, "in", "okc", "green", f + " checked in", w === "PICTURE" ? "Sent the mileage picture." : "Texted IN at the store.");
        const late = st.late.find(l => l.id === e.id);
        if (late) return add(e, "late", "message", "amber", f + " replied again", "“" + T(e.body) + "”", o.late ? {} : { href: "#/morning/late/" + encodeURIComponent(e.id) + dq(g, day) });
        if (w === "OTHER") return add(e, "other", "message", "violet", f + " replied", "“" + T(e.body) + "”");
        return;
      }
      if (e.kind === "offer") return add(e, "offer", "send", "violet", "Offer sent to " + f, (e.auto ? "Automatic · " : "") + "Reply by " + at(e.until) + ".");
      if (e.kind === "accept") return add(e, "accept", o.late ? "okc" : "okc", "green", f + " accepted", truckWord(s) + " assigned to " + f + ".");
      if (e.kind === "decline") return add(e, "decline", "x", "red", f + " said NO", "The offer closed.");
      if (e.kind === "expire") return add(e, "expire", "clock", "amber", f + "’s offer ran out", "No reply in " + pl((g.backups || {}).reply || 5, "minute") + ".");
      if (e.kind === "assign") return add(e, "assign", "people", "green", f + " put on the truck", "By dispatch, after a call.");
      if (e.kind === "remove") return add(e, "remove", "x", "red", f + " taken off the truck", e.note || "By dispatch.");
      if (e.kind === "call") { const out = (e.data || {}).outcome; return add(e, out === "out" ? "callout" : "call", "phone", out === "ready" || out === "in" ? "green" : out === "out" ? "red" : "amber", "Called " + f, out === "ready" ? "Coming in." : out === "in" ? "At the store: checked in by phone." : out === "out" ? "Can’t make it." : "No answer."); }
      if (e.kind === "escalate") return add(e, "escalate", "bell", e.status === "failed" ? "red" : "amber", e.status === "failed" ? "Owner alert didn’t go through" : "Owner alerted", e.note || "");
      if (e.kind === "resolve") return add(e, "resolve", "shield", "blue", "Late reply answered", e.note || "");
    });
    if (o.late) return rows.filter(r => ["out", "callout", "remove", "accept", "assign", "late", "resolve"].indexOf(r.k) >= 0);
    /* how things stand now, at the current time */
    if (s.state === "out") {
      const c = SW.candidatesFor(st, s.key), ready = c.ok.filter(x => x.readyAt), n = c.ok.length + c.phone.length;
      const t2 = [ready.length ? and(ready.map(x => firstOf(x.driverId))) + " said READY" : "", c.phone.length ? and(c.phone.map(x => firstOf(x.driverId))) + (c.phone.length === 1 ? " isn’t" : " aren’t") + " on texts: call to offer" : ""].filter(Boolean).join(". ");
      rows.push(n ? { at: st.now, icon: "people", tint: "blue", t1: Num(n) + (n === 1 ? " backup is eligible" : " backups are eligible"), t2: t2 ? t2 + "." : "Nobody has been offered it yet.", href: truckHref(g, day, s.key, "backup") }
        : { at: st.now, icon: "people", tint: "red", t1: "No backup is free", t2: "See why, and the other options.", href: truckHref(g, day, s.key, "cover") });
    }
    return rows;
  }
  function upNext(g, day, st, s) {
    const id = s.driverId; if (!id || s.state === "in") return null;
    const x = SW.nextTexts(W(), g, day, st.now).find(t => t.slotKey === s.key && t.driverId === id);
    return x ? { at: x.at, icon: "clock", tint: "gray", t1: "Up next: " + ((SW.STEP[x.step] || {}).name || "a text"), t2: "Goes out automatically if still needed.", muted: true } : null;
  }
  function timeline(rows, cls) {
    let shown = rows, hidden = 0;
    if (rows.length > 7 && !VIEW.all) { shown = rows.slice(-6); hidden = rows.length - 6; }
    return `<div class="card tl ${cls}">${hidden ? `<button class="tlmore" type="button" data-m="m-earlier">${esc("Show earlier events (" + hidden + ")")}</button>` : ""}${shown.map(x => SW.tlRow({ time: tl(x.at), icon: x.icon, tint: x.tint, t1: x.t1, t2: x.t2, href: x.href || "", act: x.act || "", muted: x.muted })).join("")}</div>`;
  }
  const historyFailed = () => `<div class="card pad mfail" role="alert"><p class="m1">History couldn’t load</p><p>The truck and driver above are from the plan. What happened is unknown until it loads.</p><button class="btn second h48" type="button" data-act="retry">Retry</button></div>`;
  function pageTruck(g, key, sub) {
    const w = W(), day = dayFor(g); Z.tz = g.tz; Z.day = day;
    if (!w.dayready && !w.dayfail) return frame(g, { top: { title: "Morning", sub: dayText(day) + " / " + g.name, back: boardPath(g, day) }, body: loadingBody("Loading the truck") });
    const st = viewOf(w, g, day), s = st.slots.find(x => x.key === key);
    if (!s) return frame(g, { top: { title: "Morning", sub: dayText(day) + " / " + g.name, back: boardPath(g, day) },
      body: `<div class="empty">${I("truck", "big")}<h2>${esc("This truck isn’t on " + dayText(day) + "’s plan")}</h2><p>Its store may be closed that day, or the plan changed on another phone.</p><a class="btn second h48" href="${esc(boardHref(g, day))}">Back to Morning</a></div>` });
    if (!w.dayfail) {
      if (sub === "backup") return pageBackup(g, day, st, s);
      if (sub === "cover") return pageCover(g, day, st, s);
      if (s.state === "offer") return pageOffer(g, day, st, s);
      if (s.state === "noreply") return pageNoReply(g, day, st, s);
      if (s.state === "delivery") return pageDelivery(g, day, st, s);
    }
    const who = s.driverId || s.was, line = w.dayfail ? { t: "Unknown until the updates load", tone: "" } : statusLine(s), look = w.dayfail ? ["gray", "Unknown"] : SW.SLOT_LOOK[s.state];
    const what = [SW.truckWhat(s.truck || {}), SW.mins(s.start) == null ? "No start time" : "Start " + SW.clock(s.start)].filter(Boolean).join(" · ");
    const thread = who ? "#/inbox/" + encodeURIComponent(who) : "";
    const card = `<div class="card mtruck">
  <div class="mth"><span class="mti">${I("truck")}</span><span class="mtx"><span class="m1">${esc(unit(s) ? "Truck " + unit(s) : "No truck set")}</span><span class="m2">${esc(what)}</span></span>${pill(look[0], look[1])}</div>
  <div class="mtp">${who ? avatar(who, 40) : `<span class="av a40 none" aria-hidden="true">?</span>`}<span class="mtx"><span class="m1">${esc(who ? nameOf(who) : "No driver")}</span><span class="m2${line.tone ? " " + line.tone : ""}">${esc(line.t)}</span></span>${who ? `<a class="mchat" href="${esc(thread)}" tabindex="-1" aria-hidden="true">${I("message")}</a>` : ""}</div>
</div>`;
    let hist;
    if (w.dayfail) hist = historyFailed();
    else {
      const rows = historyRows(g, day, st, s), nx = st.texting ? upNext(g, day, st, s) : null; if (nx) rows.push(nx);
      hist = rows.length ? timeline(rows, "t63") : `<div class="card pad empty-card mnone"><p class="m1">No updates yet</p><p>Texts, replies and check-ins for this truck show here as they happen.</p></div>`;
    }
    /* time left, and the rule that matters now */
    let note = "";
    if (!w.dayfail && s.startMs != null) {
      const left = untilText(s.startMs, st.now), f = firstOf(s.driverId);
      if (s.state === "out") note = SW.ui.notice("amber", "clock", left, "The position stays open until a driver accepts.");
      else if (s.state === "in") note = SW.ui.notice("green", "check", s.inAt <= s.startMs ? "In " + pl(minsTo(s.startMs, s.inAt), "minute") + " before start" : "In " + pl(-minsTo(s.startMs, s.inAt), "minute") + " after start", "The arrival counts once.");
      else if (!st.texting) note = SW.ui.notice("blue", "clock", left, "Readiness checks and check-ins come by text once texting is live.");
      else if (!s.canText && s.driverId) note = s.state === "ready"
        ? SW.ui.notice("blue", "phone", left, f + " said by phone at " + at(s.readyAt) + " they’re coming. " + f + " isn’t on texts: log the arrival with a call.")
        : SW.ui.notice("amber", "phone", "Call to confirm", f + " " + noTextWords(s.noTexts) + ", so no texts go to " + f + ". Confirm by phone: " + left.toLowerCase() + ".");
      else if (s.missed) note = SW.ui.notice("amber", "clock", left, f + " hasn’t texted IN. Call before changing anything.");
      else if (s.state === "backup") note = SW.ui.notice("blue", "clock", left, f + " has the truck. The arrival counts when " + f + " texts IN.");
      else note = SW.ui.notice("blue", "clock", left, s.state === "ready" ? "Ready isn’t arrived: the arrival counts when IN comes." : "The readiness check asks before start.");
    }
    let action = "";
    const backBtn = `<button class="btn second h48" type="button" data-back="${esc(boardPath(g, day))}">Back</button>`;
    if (!w.dayfail) {
      if (st.texting && s.driverId && !s.canText && s.state !== "in") action = `<div class="btn-row">${backBtn}<button class="btn primary h48" type="button" data-m="m-call" data-key="${esc(s.key)}">${esc("Call " + firstOf(s.driverId))}</button></div>`;
      else if (s.state === "out") action = `<div class="btn-row">${backBtn}${hasCover(st, s.key) ? `<a class="btn primary h48" href="${esc(truckHref(g, day, s.key, "backup"))}">Choose a backup</a>` : `<a class="btn primary h48" href="${esc(truckHref(g, day, s.key, "cover"))}">Review coverage</a>`}</div>`;
      else if (s.missed && st.texting) action = `<div class="btn-row">${backBtn}<button class="btn primary h48" type="button" data-m="m-call" data-key="${esc(s.key)}">${esc("Call " + firstOf(s.driverId))}</button></div>`;
      else if (s.state === "backup") action = `<div class="btn-row">${backBtn}<a class="btn primary h48" href="${esc(thread)}">${esc("Open " + firstOf(s.driverId) + "’s texts")}</a></div>`;
    }
    const body = `${card}
${SW.ui.sec("What happened", thread && !w.dayfail ? `<a class="link" href="${esc(thread)}">View texts</a>` : "", "margin-top:23.29px")}
<div style="margin-top:12.31px">${hist}</div>
${note ? `<div class="mnote">${note}</div>` : ""}`;
    return frame(g, { top: { title: storeOf(s), sub: dayText(day) + " / " + g.name, back: boardPath(g, day), tile: who ? { href: thread, icon: "message", label: "Texts with " + nameOf(who) } : null }, body, action });
  }

  /* ---------- Screen 06: no reply from the driver ---------- */
  function pageNoReply(g, day, st, s) {
    const id = s.driverId, f = firstOf(id), r = (st.v && st.v.ready) || {}, nr = Math.max(s.reminders.length, r.reminders | 0);
    const rows = [];
    if (s.readyText) rows.push({ at: s.readyText.at, icon: "message", tint: "blue", t1: s.readyText.status === "delivered" ? "Ready text delivered" : "Ready text sent", t2: "Waiting for READY or OUT." });
    s.reminders.forEach((x, i) => rows.push({ at: x.at, icon: "refresh", tint: "amber", t1: (nr <= 1 ? "One reminder" : "Reminder " + (i + 1) + " of " + nr) + (x.status === "delivered" ? " delivered" : " sent"), t2: pl(i + 1 < nr ? r.wait | 0 : r.escalate | 0, "more minute") + " to reply." }));
    rows.push({ at: s.closesAt, icon: "flag", tint: "red", t1: "Reply window closed", t2: "Dispatcher follow-up required." });
    s.calls.filter(x => x.at >= s.closesAt).forEach(x => rows.push({ at: x.at, icon: "phone", tint: "amber", t1: "Called " + f, t2: x.outcome === "none" ? "No answer." : x.outcome === "ready" ? "Coming in." : "Can’t make it." }));
    const c = SW.candidatesFor(st, s.key), next = c.ok[0] || c.phone[0], tid = SW.tplIdOn(g, day);
    const body = `<div class="card mperson">${avatar(id, 46)}<span class="mtx"><span class="m1">${esc(nameOf(id))}</span><span class="m2">${esc(truckWord(s) + " · " + SW.clock(s.start))}</span></span>${pill("amber", "No reply")}</div>
${SW.ui.sec("Readiness check", tid ? `<a class="link" href="#/more/templates/${esc(tid)}/replies">Edit rule</a>` : "", "margin-top:21.69px")}
<div style="margin-top:12.31px">${timeline(rows, "t74")}</div>
<button class="notice amber mcall" type="button" data-m="m-call" data-key="${esc(s.key)}">${I("phone")}<span class="nt"><span class="n1">${esc("Call before replacing " + f)}</span><span class="n2">A missed reply can be a phone issue. Keep the original assignment until you review it.</span></span></button>
<p class="helper mnxt">${esc(next ? "Next eligible backup · " + nameOf(next.driverId) + (c.ok[0] ? "" : " (by phone)") : "No backup is free for " + storeOf(s))}</p>`;
    return frame(g, { top: { title: "No reply", sub: dayText(day) + " / " + storeOf(s), back: boardPath(g, day), tile: { href: "#/inbox/" + encodeURIComponent(id), icon: "message", label: "Texts with " + nameOf(id) } },
      body, action: `<div class="btn-row"><a class="btn second h48" href="#/inbox/${esc(encodeURIComponent(id))}">Open inbox</a><a class="btn primary h48" href="${esc(truckHref(g, day, s.key, next ? "backup" : "cover"))}">Review coverage</a></div>` });
  }

  /* ---------- Screen 65: a text that didn't go through ---------- */
  function pageDelivery(g, day, st, s) {
    const id = s.driverId, f = firstOf(id), r = (st.v && st.v.ready) || {};
    const texts = s.events.filter(e => e.kind === "text" && (e.step === "ready" || e.step === "remind"));
    const rows = [];
    texts.forEach((e, i) => {
      rows.push({ at: e.at, icon: "send", tint: "blue", t1: e.step === "remind" ? "Reminder " + (e.status === "queued" ? "queued" : "sent") : i ? "Readiness text sent again" : "Readiness text " + (e.status === "queued" ? "queued" : "sent"), t2: e.auto ? "Scheduled " + pl(r.before | 0, "minute") + " before start." : "Sent by dispatch." });
      st.events.filter(x => x.kind === "status" && x.ref === e.id && x.status === "failed").forEach(x => rows.push({ at: x.at, icon: "x", tint: "red", t1: "Delivery failed", t2: x.why || "No confirmation from carrier." }));
    });
    s.calls.forEach(x => rows.push({ at: x.at, icon: "phone", tint: "amber", t1: "Called " + f, t2: x.outcome === "none" ? "No answer." : x.outcome === "ready" ? "Coming in." : "Can’t make it." }));
    if (!s.calls.length) rows.push({ at: st.now, icon: "phone", tint: "amber", t1: "Call " + f + " directly", t2: "Verify the number before resending.", act: "m-call" });
    rows.sort((a, b) => a.at - b.at);
    const offered = s.offers.length > 0;
    const what = s.reminders.length && s.reminders[s.reminders.length - 1].status === "failed" ? "Reminder failed" : "Readiness text failed";
    const body = `<div class="mn10">${SW.ui.notice("red", "warn", what, f + " has no confirmed delivery. Keep this out of " + f + "’s no-reply count.")}</div>
<a class="card mperson sm" href="#/inbox/${esc(encodeURIComponent(id))}">${avatar(id, 36)}<span class="mtx"><span class="m1">${esc(nameOf(id))}</span><span class="m2">${esc(storeOf(s) + " · " + truckWord(s) + " · " + SW.clock(s.start))}</span></span>${I("right", "go")}</a>
${SW.ui.sec("Message history", "", "margin-top:22.69px")}
<div style="margin-top:15.31px">${timeline(rows, "t69")}</div>
<p class="helper mbold">${esc(offered ? "A backup offer has gone out for " + storeOf(s) + "." : "No automatic replacement has been sent.")}</p>`;
    return frame(g, { top: { title: "Delivery issue", sub: dayText(day) + " / " + storeOf(s), back: boardPath(g, day), tile: { act: "m-call", icon: "phone", label: "Call " + nameOf(id) } },
      body, action: `<div class="btn-row"><a class="btn second h48" href="${esc(SW.TRACKER_URL)}#drivers" target="_blank" rel="noopener">View driver</a><button class="btn primary h48" type="button" data-m="m-call" data-key="${esc(s.key)}">Open follow-up</button></div>` });
  }

  /* ---------- Screen 03: choose a backup ---------- */
  const DRAFT = {};
  const draftOf = (g, day, key) => DRAFT[g.id + "|" + day + "|" + key] || (DRAFT[g.id + "|" + day + "|" + key] = { pick: "", text: "" });
  function whyNot(st, x) {
    const s = x.slotKey ? st.slots.find(y => y.key === x.slotKey) : null;
    return { covering: "Covering " + storeOf(s), offered: "Offer waiting for " + storeOf(s), offeredHere: "Has this truck’s offer", declined: "Declined the " + storeOf(s) + " offer",
      expired: "Didn’t answer the " + storeOf(s) + " offer", out: "Not available today", released: "Released" + (x.at ? " at " + at(x.at) : ""), silent: "Hasn’t answered the standby check" }[x.why] || "Not available";
  }
  function pageBackup(g, day, st, s) {
    const w = W(), c = SW.candidatesFor(st, s.key), key = "offer:" + s.key, d = draftOf(g, day, s.key);
    const holder = s.driverId && (s.state === "noreply" || s.state === "delivery") ? s.driverId : "";
    const sub = storeOf(s) + " / " + truckWord(s) + " · " + SW.clock(s.start);
    const top = { title: "Choose a backup", sub, back: truckPath(g, day, s.key), tile: { href: "#/groups/" + g.id + "/backups", icon: "sliders", label: "Standby rules for " + g.name } };
    if (!(s.state === "out" || holder)) {
      const why = s.state === "offer" ? "An offer to " + firstOf(s.offer.to) + " is waiting for a reply." : s.driverId ? firstOf(s.driverId) + " has this truck now." : "This truck doesn’t need cover.";
      return frame(g, { top, body: `<div style="margin-top:19px">${SW.ui.notice("gray", "check", "No backup needed right now", why)}</div>`, action: `<a class="btn second" href="${esc(truckHref(g, day, s.key))}">${esc("See " + storeOf(s))}</a>` });
    }
    const all = c.ok.map(x => Object.assign({ byPhone: false }, x)).concat(c.phone.map(x => Object.assign({ byPhone: true, readyAt: 0 }, x)));
    if (!all.length) { setTimeout(() => SW.go(truckPath(g, day, s.key, "cover"), "replace"), 0); return frame(g, { top, body: loadingBody("Checking the backups") }); }
    if (!all.some(x => x.driverId === d.pick)) { d.pick = all[0].driverId; d.text = ""; }
    const pick = d.pick, picked = all.find(x => x.driverId === pick);
    const cards = all.map((x, i) => {
      const on = x.driverId === pick, us = drv(x.driverId), home = us && us.storeId ? (w.stores || []).find(y => y.id === us.storeId) : null;
      const why = x.byPhone ? (x.why === "opted out" ? "Opted out of texts" : x.why === "no mobile number" ? "No mobile number" : "Not on texts") + " · call to offer"
        : i === 0 ? (x.readyAt ? "Ready first · " + at(x.readyAt) : "First on standby") : (x.readyAt ? "Also eligible · Ready " + at(x.readyAt) : "Also eligible");
      return `<button class="mcand${on ? " on" : ""}" type="button" role="radio" aria-checked="${on}" data-m="m-pick" data-key="${esc(s.key)}" data-id="${esc(x.driverId)}">
  <span class="mch">${avatar(x.driverId, 42)}<span class="mtx"><span class="m1">${esc(nameOf(x.driverId))}</span><span class="m2${x.byPhone ? " warn" : i === 0 ? " blue" : ""}">${esc(why)}</span></span><span class="radio" aria-hidden="true"></span></span>
  <span class="mcf">${I("nav")}<span class="mv">${esc(home ? "Usually at " + SW.storeShort(home, w.stores) : "No usual store")}</span><span class="pill gray">Arrival needs location</span></span></button>`;
    }).join("");
    const outs = c.out.filter(x => x.why !== "offeredHere");
    const excl = outs.length ? SW.ui.sec("Not available", "", "margin-top:22px") + `<div class="card" style="margin-top:12px">${outs.map(x => lrowHtml({ lead: avatar(x.driverId, 36), t1: nameOf(x.driverId), t2: whyNot(st, x) })).join("")}</div>` : "";
    const text = d.text || offerText(w, g, day, s, pick, st.now);
    const others = all.filter(x => x.driverId !== pick).map(x => firstOf(x.driverId));
    const prac = st.practice, isLive = live(), blocked = !isLive && !prac;
    const helper = blocked ? "Texting isn’t live yet, so offers can’t be texted. Tap to call or practice." : !st.synced ? "Catching up with another phone’s change. Wait a moment." : others.length ? and(others) + (others.length === 1 ? " stays" : " stay") + " available for other stores." : "No other backup is free.";
    const body = `${holder ? `<div style="margin-top:19px">${SW.ui.notice("amber", "alert", firstOf(holder) + " still has " + truckWord(s).toLowerCase(), "Offering it takes " + firstOf(holder) + " off the truck. Later replies from " + firstOf(holder) + " go to review.")}</div>` : ""}
${SW.ui.sec(pl(all.length, "available driver"), `<span class="mlab">By READY time</span>`, "margin-top:" + (holder ? 22 : 19.69) + "px")}
<div class="mcands" role="radiogroup" aria-label="${esc("Backups who can take " + storeOf(s))}">${cards}</div>
${excl}
${picked.byPhone ? SW.ui.sec("Offer by phone", "", "margin-top:" + (outs.length ? 22 : 18.69) + "px") + `<div class="card mprev"><span class="mfrom">${esc("No text to " + firstOf(pick))}</span><span class="mbody">${esc(firstOf(pick) + " " + noTextWords(picked.why) + ", so the offer can’t be texted. Call " + firstOf(pick) + ", then put " + firstOf(pick) + " on " + truckWord(s).toLowerCase() + ".")}</span></div>`
  : SW.ui.sec("Offer preview", `<button class="link" type="button" data-m="m-edit" data-key="${esc(s.key)}">Edit text</button>`, "margin-top:" + (outs.length ? 22 : 18.69) + "px") + `
<div class="card mprev"><span class="mfrom">${esc((SW.first(w.company) || "Your company") + " · To " + firstOf(pick))}</span><span class="mbody">${esc(text)}</span>${d.text ? `<span class="medited">Changed for this offer only</span>` : ""}</div>`}
${errNote(key) ? `<div style="margin-top:14px">${errNote(key)}</div>` : ""}
<p class="helper moth${blocked ? " warn" : ""}">${esc(helper)}</p>`;
    return frame(g, { top, body, action: `<button class="btn primary${busy(key) ? " busy" : ""}" type="button" data-m="m-offer" data-key="${esc(s.key)}"${st.synced ? "" : " disabled"}${busy(key) ? ' aria-busy="true"' : ""}>${I(picked.byPhone ? "phone" : "send")}<span>${esc((picked.byPhone ? "Call and assign " : "Offer route to ") + firstOf(pick))}</span></button>` });
  }

  /* ---------- Screens 04 and 54: an offer waiting for a reply ---------- */
  const ordinal = n => ["", "First", "Second", "Third", "Fourth", "Fifth", "Sixth"][n] || "Next";
  function pageOffer(g, day, st, s) {
    const of = s.offer, to = of.to, f = firstOf(to), prev = s.offers.filter(x => x.id !== of.id && x.status !== "open" && x.status !== "accepted");
    const others = SW.candidatesFor(st, s.key).ok.filter(x => x.driverId !== to), reply = (g.backups || {}).reply || 5;
    const thread = "#/inbox/" + encodeURIComponent(to);
    if (prev.length) {
      /* 54: an earlier offer ended without a YES; this is the next one */
      const last = prev[prev.length - 1], lf = firstOf(last.to), txt = st.events.find(e => e.id === of.ref), nxt = others[0];
      const notice = last.status === "declined" ? SW.ui.notice("amber", "clock", lf + " said NO", "The offer moved to " + f + " at " + at(of.at) + ". A later YES from " + lf + " goes to review.")
        : SW.ui.notice("amber", "clock", lf + "’s offer expired", "A late YES from " + lf + " goes to dispatch for review. It cannot assign " + lf + " this truck.");
      const left = s.startMs == null ? null : minsTo(s.startMs, st.now);
      const body = `<div class="mn54">${notice}</div>
${SW.ui.sec("Next eligible driver", "", "margin-top:21.69px")}
<div class="card mc54"><div class="mnh">${avatar(to, 48)}<span class="mtx"><span class="m1">${esc(nameOf(to))}</span><span class="m2">${esc("Standby · " + g.name)}</span></span>${pill("green", "Eligible")}</div>
  <div class="mn3"><span><b>${esc(SW.clockShort(SW.minsAt(of.until, Z.tz)))}</b>Reply by</span><span><b>${esc(SW.mins(s.start) == null ? "—" : SW.clockShort(SW.mins(s.start)))}</b>Start</span><span><b>${esc(left == null ? "—" : left > 0 ? left + " min" : "Now")}</b>To start</span></div></div>
${SW.ui.sec("Offer to " + f, "", "margin-top:26.39px")}
<div class="bubble out mbub">${esc(txt ? txt.body : "")}</div>
<p class="bmeta${of.delivery === "failed" ? " bad" : ""}">${esc((txt && txt.auto ? "Auto" : "Sent by dispatch") + " · " + at(of.at) + (of.delivery === "failed" ? " · Not delivered" : ""))}</p>
<p class="helper m54">${esc(nxt ? "No reply moves the offer to " + firstOf(nxt.driverId) + " at " + at(of.until) + "." : "No reply triggers an owner alert.")}</p>`;
      return frame(g, { top: { title: ordinal(s.offers.indexOf(of) + 1) + " offer", sub: storeOf(s) + " / " + truckWord(s), back: boardPath(g, day), tile: { href: "#/groups/" + g.id + "/backups", icon: "clock", label: "Time to accept: " + pl(reply, "minute") } },
        body, action: `<a class="btn primary" href="${esc(thread)}/phone">${I("phone")}<span>Preview the driver’s text</span></a>` });
    }
    /* 04: the first offer */
    const total = Math.max(1, of.until - of.at), left = Math.max(0, of.until - st.now), nxt = others[0], alertAt = nxt ? of.until + reply * 60000 : of.until;
    const deliv = { delivered: "Delivered", sent: "Sent", queued: "Waiting to send", failed: "Not delivered" }[of.delivery] || "Sent";
    const rows = (nxt ? lrowHtml({ href: "#/groups/" + g.id + "/backups", cls: "r69", lead: avatar(nxt.driverId, 36), t1: "Offer to " + nameOf(nxt.driverId), t2: "At " + at(of.until) + (nxt.readyAt ? " · Ready since " + at(nxt.readyAt) : " · Next on standby") }) : "")
      + lrowHtml({ href: "#/more/templates/" + (SW.tplIdOn(g, day) || "") + "/replies/offer", cls: "r69", lead: tileHtml("amber", "bell"), t1: "Alert dispatcher", t2: "At " + at(alertAt) + (nxt ? " if nobody accepts" : " if " + f + " doesn’t accept") });
    const prac = st.practice;
    const body = `<div class="card mwait"><div class="mring"><svg id="mring" viewBox="0 0 134 134" aria-hidden="true" data-until="${of.until}" data-from="${of.at}" data-g="${esc(g.id)}" data-day="${esc(day)}"><circle class="rt" cx="67" cy="67" r="60"/><circle class="rp" cx="67" cy="67" r="60" stroke-dasharray="${(left / total * 376.991).toFixed(3)} 376.992" transform="rotate(-90 67 67)"/></svg><span class="mcnt" id="mcount" aria-hidden="true">${mmss(left)}</span></div>
  <span class="sr-only">${esc(pl(Math.ceil(left / 60000), "minute") + " left for " + f + " to reply, until " + at(of.until))}</span>
  <h2 class="mw1">${esc("Waiting for " + nameOf(to))}</h2><p class="mw2">${esc("Offer sent at " + at(of.at) + " · " + deliv)}</p>${pill("amber", "Still uncovered")}</div>
${SW.ui.sec("If " + f + " does not reply", "", "margin-top:25.69px")}
<div class="card m2rows" style="margin-top:11.31px">${rows}</div>
<p class="helper m04h">${esc(prac ? "Practice the two possible outcomes" : f + " is held for " + storeOf(s) + " until " + at(of.until) + ".")}</p>`;
    const action = prac ? `<div class="btn-row"><button class="btn second h48" type="button" data-m="m-pno" data-key="${esc(s.key)}">No reply</button><button class="btn primary h48" type="button" data-m="m-pyes" data-key="${esc(s.key)}">${esc(f + " replies YES")}</button></div>`
      : `<a class="btn second" href="${esc(boardHref(g, day))}">${I("sunrise")}<span>Return to Morning</span></a>`;
    return frame(g, { top: { title: "Backup offer", sub: storeOf(s) + " / " + truckWord(s), back: boardPath(g, day), tile: { href: thread, icon: "message", label: "Texts with " + nameOf(to) } }, body, action });
  }

  /* ---------- Screen 07: no backup available ---------- */
  function pageCover(g, day, st, s) {
    const c = SW.candidatesFor(st, s.key), who = s.driverId || s.was;
    if (c.ok.length + c.phone.length && !s.driverId) { setTimeout(() => SW.go(truckPath(g, day, s.key, "backup"), "replace"), 0); return frame(g, { top: { title: "No backup available", sub: storeOf(s), back: boardPath(g, day) }, body: loadingBody("Checking the backups") }); }
    const lastCall = s.calls.filter(x => x.driverId === who).pop();
    const whoLine = !who ? "" : lastCall ? (lastCall.outcome === "none" ? "No reply after call" : lastCall.outcome === "out" ? "Can’t make it" : "Coming in") : s.reason === "away" ? "Away today" : !s.driverId && s.reason === "out" ? "Replied OUT" : s.state === "delivery" ? "Texts aren’t delivered" : "No reply";
    const title = s.driverId ? truckWord(s) + " isn’t confirmed" : truckWord(s) + " is open";
    const backups = st.standby.map(b => {
      const x = c.out.find(o => o.driverId === b.driverId) || { why: "" }, cov = x.why === "covering" ? st.slots.find(y => y.key === x.slotKey) : null, ph = c.phone.find(o => o.driverId === b.driverId);
      if (ph) return lrowHtml({ href: truckHref(g, day, s.key, "backup"), cls: "r67", lead: avatar(b.driverId, 36), t1: nameOf(b.driverId), t2: "Not on texts · call to offer", state: "Call", stateTone: "blue" });
      return cov ? lrowHtml({ href: truckHref(g, day, cov.key), cls: "r67", lead: avatar(b.driverId, 36), t1: nameOf(b.driverId), t2: "Covering " + storeOf(cov), state: "Assigned", stateTone: "violet" })
        : lrowHtml({ cls: "r67", lead: avatar(b.driverId, 36), t1: nameOf(b.driverId), t2: whyNot(st, x), state: "Unavailable", stateTone: "red" });
    }).join("") || `<div class="pad empty-card"><p>${esc("Nobody is on standby for " + g.name + " today.")}</p></div>`;
    const e1 = s.escalations[s.escalations.length - 1], prac = st.practice;
    const owner = e1 ? (e1.status === "failed" ? "The owner alert didn’t go through at " + at(e1.at) + "." : "The owner was alerted at " + at(e1.at) + ".") : live() || prac ? "The owner hasn’t been alerted yet." : "Texting isn’t live yet, so the app can’t alert the owner.";
    const retry = e1 && e1.status === "failed" && (live() || prac) ? `<button class="textbtn" type="button" data-m="m-alert" data-key="${esc(s.key)}">Try the alert again</button>` : "";
    const body = `<div class="card mopen"><div class="mth"><span class="mwarn">${I("warn")}</span><span class="mtx"><span class="m1">${esc(title)}</span><span class="m2">${esc(s.startMs == null ? "No start time" : untilText(s.startMs, st.now).replace("to start", "until start"))}</span></span></div>
  ${who ? `<div class="mow"><span class="n">${esc(nameOf(who))}</span><span class="o">${esc(whoLine)}</span></div>` : ""}</div>
${SW.ui.sec("Shared backups", "", "margin-top:25.09px")}
<div class="card m2rows" style="margin-top:11.31px">${backups}</div>
${SW.ui.sec("Escalation options", "", "margin-top:23.09px")}
<div class="card m2rows" style="margin-top:11.31px">${lrowHtml({ act: "m-relief", key: s.key, cls: "r69", lead: tileHtml("blue", "phone"), t1: "Call the relief list", t2: "Only cleared drivers can be assigned." })}${lrowHtml({ act: "m-lead", key: s.key, cls: "r69", lead: tileHtml("amber", "flag"), t1: "Notify the store lead", t2: "Send an updated arrival estimate." })}</div>
${errNote("alert:" + s.key) ? `<div style="margin-top:12px">${errNote("alert:" + s.key)}</div>` : ""}
<p class="helper m07h">${esc(owner)}</p>${retry}`;
    return frame(g, { top: { title: "No backup available", sub: "Escalation / " + storeOf(s) + " · " + SW.clock(s.start), back: truckPath(g, day, s.key), tile: who ? { act: "m-call", icon: "phone", label: "Call " + nameOf(who) } : null },
      body, action: `<a class="btn second" href="${esc(boardHref(g, day))}">${I("sunrise")}<span>Return to Morning</span></a>` });
  }

  /* ---------- Screen 09: release standby (the owner sees the pay, only from the group's own standby pay) ---------- */
  const payOf = (w, g) => { const p = (w.pay || {})[g.id]; return p && p.standby != null && p.standby !== "" && isFinite(Number(p.standby)) ? { amount: Number(p.standby), keep: p.keep !== false } : null; };
  function pageRelease(g) {
    const w = W(), day = dayFor(g); Z.tz = g.tz; Z.day = day;
    const top = { title: "Release standby", sub: dayText(day) + " / " + g.name, back: boardPath(g, day), tile: { href: "#/groups/" + g.id + "/backups", icon: "people", label: g.name + "’s shared backups" } };
    if (!ready()) return frame(g, { top, body: w.dayfail ? `<div style="margin-top:19px">${SW.ui.notice("red", "alert", "This morning’s updates couldn’t load", "A release waits until every check-in is known.", `<button class="textbtn left" type="button" data-act="retry">Retry</button>`)}</div>` : loadingBody("Loading") });
    const st = SW.dayState(w, g, day), pay = payOf(w, g), key = "release:" + day, n = st.counts.slots, prac = st.practice, isLive = live();
    const driving = st.standby.filter(b => b.state === "assigned"), waiting = st.standby.filter(b => b.state === "free" || b.state === "offered"), gone = st.standby.filter(b => b.state === "released");
    const names = and(waiting.map(b => firstOf(b.driverId)));
    const head = st.release.ready ? `<span class="mbig">${I("check")}</span><h2 class="mr1">${esc("All " + num(n) + (n === 1 ? " driver is in" : " drivers are in"))}</h2>`
      : `<span class="mbig amber">${I("clock")}</span><h2 class="mr1">${esc(st.counts.checkedIn + " of " + n + " drivers are in")}</h2>`;
    const lines = [waiting.length ? names + " can leave once released." : gone.length ? and(gone.map(b => firstOf(b.driverId))) + (gone.length === 1 ? " was" : " were") + " released." : "Nobody is waiting on standby."]
      .concat(driving.map(b => firstOf(b.driverId) + " is still driving for " + storeOf(st.slots.find(x => x.key === b.slotKey)) + "."));
    const rows = st.standby.map(b => {
      const t2 = b.state === "assigned" ? "Activated · " + (pay && !pay.keep ? "Route pay instead" : "Route pay also applies") : b.state === "released" ? "Released at " + at(b.releasedAt) : b.state === "out" ? "Not available today" : "Standby only · " + (st.release.ready ? "Ready to release" : "Waiting for check-ins");
      const amt = pay && !(b.state === "assigned" && !pay.keep) ? SW.moneyShort(pay.amount) : "";
      return lrowHtml({ cls: "r71", lead: avatar(b.driverId, 36), t1: nameOf(b.driverId), t2, state: amt, stateTone: "amt" });
    }).join("") || `<div class="pad empty-card"><p>${esc("Nobody is on standby for " + g.name + " today.")}</p></div>`;
    /* the release text goes only to backups who are on texts; the others are told by phone */
    const onTexts = waiting.filter(b => b.canText), offTexts = waiting.filter(b => !b.canText);
    const first = onTexts[0], text = first ? SW.textFor(w, g, day, "released", null, first.driverId) : "";
    /* the result, read from the records: released, and whether each release text went through */
    let note = errNote(key);
    if (!note && gone.length) {
      const sent = st.events.filter(e => e.kind === "text" && e.step === "released" && gone.some(b => b.driverId === e.driverId));
      const failed = gone.filter(b => { const mine = sent.filter(e => e.driverId === b.driverId); return mine.length && SW.deliveryOf(st.events, mine[mine.length - 1].id) === "failed"; });
      const none = gone.filter(b => !sent.some(e => e.driverId === b.driverId)), who = and(gone.map(b => firstOf(b.driverId)));
      note = failed.length ? SW.ui.notice("amber", "alert", "Release saved, text failed", "The text to " + and(failed.map(b => firstOf(b.driverId))) + " didn’t go through.", isLive || prac ? `<button class="textbtn left" type="button" data-m="m-retext">Send the text again</button>` : "")
        : none.length ? SW.ui.notice("amber", "alert", "Release saved, no text" + (isLive || prac ? "" : " yet"), (isLive || prac ? and(none.map(b => firstOf(b.driverId))) + (none.length === 1 ? " isn’t" : " aren’t") + " on texts. " : "Texting isn’t live yet. ") + "Tell " + and(none.map(b => firstOf(b.driverId))) + " by phone.")
        : SW.ui.notice("green", "check", who + (gone.length === 1 ? " is" : " are") + " released", prac ? "Practice: nothing was texted." : "The release text is on its way.");
    }
    const can = st.release.ready && waiting.length && st.synced;
    const label = !waiting.length ? "Nobody to release" : "Release " + (waiting.length > 2 ? waiting.length + " backups" : names) + ((isLive || prac) && onTexts.length ? " and text" : "");
    const reason = !waiting.length ? "" : !st.release.ready ? "Release opens once every truck is in." : !st.synced ? "Catching up with another phone’s change. Wait a moment."
      : !isLive && !prac ? "Texting isn’t live yet: the release is saved and you tell them by phone."
      : offTexts.length ? and(offTexts.map(b => firstOf(b.driverId))) + (offTexts.length === 1 ? " isn’t" : " aren’t") + " on texts: tell " + and(offTexts.map(b => firstOf(b.driverId))) + " by phone." : "";
    const body = `<div class="card mrel">${head}${lines.map(l => `<p class="mr2">${esc(l)}</p>`).join("")}</div>
${SW.ui.sec("Standby record", pay ? `<button class="link" type="button" data-m="m-pay">Pay preview</button>` : "", "margin-top:22.09px")}
<div class="card m2rows" style="margin-top:11.31px">${rows}</div>
${text ? SW.ui.sec("Release text", "", "margin-top:22.09px") + `<div class="card mtext" style="margin-top:12.31px">${esc(text)}</div>` : ""}
${note ? `<div style="margin-top:14px">${note}</div>` : ""}${reason ? `<p class="helper mwhy">${esc(reason)}</p>` : ""}`;
    const action = !waiting.length && gone.length ? `<a class="btn second" href="${esc(boardHref(g, day))}">${I("sunrise")}<span>Return to Morning</span></a>`
      : `<button class="btn primary${busy(key) ? " busy" : ""}" type="button" data-m="m-release"${can ? "" : " disabled"}${busy(key) ? ' aria-busy="true"' : ""}>${I("send")}<span>${esc(label)}</span></button>`;
    return frame(g, { top, body, action });
  }

  /* ---------- Screen 10: a late reply ----------
     Three cases. The truck has a driver now: the reply can't take it (screen 10). Another backup's offer is waiting: nothing changes
     until it ends. The truck is still open with nothing waiting: the dispatcher may give it to the person who replied, or leave it. */
  function lateCase(st, x, s) {
    if (s.driverId && s.driverId !== x.driverId) return "kept";
    if (!s.driverId && s.offer && s.offer.to !== x.driverId) return "pending";
    if (!s.driverId) return "open";
    return "kept";
  }
  function replyText(x, s, kind) {
    const f = firstOf(x.driverId);
    if (kind === "kept") return "Thanks for checking back, " + f + ". " + firstOf(s.driverId) + " has taken " + storeOf(s) + " today. Please do not report to the store.";
    if (kind === "pending") return "Thanks, " + f + ". Another driver has the offer for " + storeOf(s) + " right now. We’ll text you if it still needs a driver.";
    return "";
  }
  function pageLate(g, id) {
    const w = W(), day = dayFor(g); Z.tz = g.tz; Z.day = day;
    const top0 = { title: "Late reply", sub: dayText(day) + " / " + g.name, back: boardPath(g, day) };
    if (!ready()) return frame(g, { top: top0, body: w.dayfail ? `<div style="margin-top:19px">${historyFailed()}</div>` : loadingBody("Loading") });
    const st = SW.dayState(w, g, day), x = st.late.find(l => l.id === id), s = x ? st.slots.find(y => y.key === x.slotKey) : null;
    if (!x || !s) return frame(g, { top: top0, body: `<div class="empty">${I("message", "big")}<h2>This reply isn’t here</h2><p>It may belong to another day, or the morning changed.</p><a class="btn second h48" href="${esc(boardHref(g, day))}">Back to Morning</a></div>` });
    const key = "late:" + id, f = firstOf(x.driverId), prac = st.practice, texting = live() || prac, kind = lateCase(st, x, s);
    const notice = kind === "kept" ? SW.ui.notice("blue", "shield", truckWord(s) + " stays with " + firstOf(s.driverId), "A late reply cannot replace an accepted backup or create a second assignment.")
      : kind === "pending" ? SW.ui.notice("amber", "clock", truckWord(s) + " is still open", firstOf(s.offer.to) + " has the offer until " + at(s.offer.until) + ". " + f + "’s reply can’t take the truck while it waits.")
      : SW.ui.notice("amber", "alert", truckWord(s) + " is still open", f + " replied after " + (s.was === x.driverId ? "the truck reopened" : "the offer ran out") + ". The reply doesn’t take the truck by itself: give it to " + f + ", or leave it open.");
    const rows = historyRows(g, day, st, s, { late: true });
    let note = errNote(key);
    if (x.resolved && !note) { const r = st.events.find(e => e.kind === "resolve" && e.ref === id); note = SW.ui.notice("green", "check", "Answered at " + at(r ? r.at : st.now), r && r.note ? r.note : s.driverId ? firstOf(s.driverId) + " keeps " + storeOf(s) + "." : "The truck is still open."); }
    const text = kind === "open" ? SW.textFor(w, g, day, "accepted", s, x.driverId) : replyText(x, s, kind);
    const reason = !texting && !x.resolved ? "Texting isn’t live yet: the decision is saved and you tell " + f + " by phone." : "";
    const body = `<div class="mn10">${notice}</div>
${SW.ui.sec("Assignment history", "", "margin-top:22.69px")}
<div style="margin-top:11.31px">${timeline(rows, "t70")}</div>
${x.resolved ? "" : SW.ui.sec((kind === "open" ? "If you give " + f + " the truck" : "Reply to " + f), "", "margin-top:27.29px") + `<div class="card mtext m10" style="margin-top:11.31px">${esc(text)}</div>`}
${note ? `<div style="margin-top:14px">${note}</div>` : ""}${reason ? `<p class="helper mwhy">${esc(reason)}</p>` : ""}`;
    const btn = (mode, cls, icon, label) => `<button class="btn ${cls}${busy(key) ? " busy" : ""}" type="button" data-m="m-resolve" data-mode="${mode}" data-id="${esc(id)}"${st.synced ? "" : " disabled"}${busy(key) ? ' aria-busy="true"' : ""}>${icon ? I(icon) : ""}<span>${esc(label)}</span></button>`;
    const action = x.resolved && !errOf(key) ? `<a class="btn second" href="${esc(boardHref(g, day))}">${I("sunrise")}<span>Return to Morning</span></a>`
      : kind === "kept" ? btn("keep", "primary", "send", texting ? "Send reply and keep " + firstOf(s.driverId) : "Keep " + firstOf(s.driverId) + " on the truck")
      : kind === "pending" ? btn("reply", "primary", "send", texting ? "Send reply" : "Mark as answered")
      : `<div class="btn-row">${btn("leave", "second h48", "", "Not now")}${btn("give", "primary h48", "", "Give " + truckWord(s).toLowerCase() + " to " + f)}</div>`;
    return frame(g, { top: { title: "Late reply", sub: storeOf(s) + " / " + truckWord(s), back: boardPath(g, day), tile: { href: "#/inbox/" + encodeURIComponent(x.driverId) + "?at=" + encodeURIComponent(id), icon: "message", label: "Texts with " + nameOf(x.driverId) } }, body, action });
  }

  /* ---------- a practice morning from an address (screen 32's Run practice morning can open it) ---------- */
  let startedFor = "";
  function pageStartPractice(g) {
    const w = W(), qy = query(), gg = SW.groupById(w, qy.get("g")) || g;
    const day = /^\d{4}-\d{2}-\d{2}$/.test(qy.get("day") || "") ? qy.get("day") : todayOf(gg), scen = SCEN.some(x => x[0] === qy.get("scen")) ? qy.get("scen") : "out";
    if (ready() && startedFor !== location.hash) {
      startedFor = location.hash;
      setTimeout(() => { if (gg.id !== (SW.currentGroup() || {}).id) SW.setGroup(gg.id); simStart(gg, day, scen); SW.go("morning", "replace"); SW.say("Practice started"); }, 0);
    }
    return frame(gg, { top: { title: "Morning", sub: "Starting practice", back: "morning" }, body: loadingBody("Starting practice") });
  }

  /* ---------- sheets ---------- */
  const closeBtn = first => `<button class="btn second h48" type="button" data-sheet="close"${first ? " data-first" : ""} style="flex:1 1 auto">Close</button>`;
  const sheetRows = list => `<div class="card">${list.join("")}</div>`;
  function bellSheet(g) {
    const w = W(), day = dayFor(g);
    if (!ready()) { SW.sheet.open({ title: "Needs attention", desc: w.dayfail ? "This morning’s updates didn’t load, so the problems can’t be listed. Retry from the board." : "Loading this morning’s updates.", actions: closeBtn(true) }); return; }
    const st = viewOf(w, g, day);
    const rows = st.problems.map(p => { const x = problemWords(g, day, st, p); return `<a class="lrow l64" href="${esc(x.href)}" data-sheet="close">${tileHtml(x.tone, x.icon)}<span class="txt"><span class="t1" style="display:block">${esc(x.t1)}</span><span class="t2" style="display:block">${esc(x.t2)}</span></span>${I("right", "go")}</a>`; })
      .concat(st.texting ? st.slots.filter(x => x.state === "notext").map(x => `<a class="lrow l64" href="${esc(truckHref(g, day, x.key))}" data-sheet="close">${tileHtml("gray", "phone")}<span class="txt"><span class="t1" style="display:block">${esc("Call to confirm " + firstOf(x.driverId))}</span><span class="t2" style="display:block">${esc(storeOf(x) + " · " + SW.clock(x.start) + " · not on texts")}</span></span>${I("right", "go")}</a>`) : [])
      .concat(st.others.map(o => `<a class="lrow l64" href="#/inbox/${esc(encodeURIComponent(o.driverId))}?at=${esc(encodeURIComponent(o.id))}" data-sheet="close">${tileHtml("violet", "message")}<span class="txt"><span class="t1" style="display:block">${esc(firstOf(o.driverId) + " needs an answer")}</span><span class="t2" style="display:block">${esc("“" + T(o.body).slice(0, 60) + "” · " + at(o.at))}</span></span>${I("right", "go")}</a>`));
    SW.sheet.open({ title: "Needs attention", desc: g.name + " · " + dayText(day),
      body: rows.length ? sheetRows(rows) : `<p class="fnote mshp">Nothing needs you right now. Problems show here as they happen.</p>`, actions: closeBtn(!rows.length) });
  }
  const P = { scen: "out", day: "" };
  function practiceSheet(g) {
    const w = W();
    if (SIM.on) {
      const gg = SW.groupById(w, SIM.gid) || g, name = (SCEN.find(x => x[0] === SIM.scen) || SCEN[0])[1](SIM.cast || { backups: [] });
      SW.sheet.open({ title: "Practice morning", desc: name + " · " + gg.name + " · " + dayText(SIM.day),
        body: `<p class="fnote mshp">${esc(pl(SW.practice.events.length, "simulated event") + " so far. No texts were sent and nothing was saved. The real morning is unchanged.")}</p>`,
        actions: `<button class="btn second h48" type="button" data-sheet-act="restart">Restart</button><button class="btn primary h48" type="button" data-sheet-act="end" data-first>End practice</button>`,
        onAct: act => {
          if (act === "end") { SW.sheet.close(); simStop(); SW.say("Practice ended. The real morning is back."); }
          if (act === "restart") { const sc = SIM.scen, dy = SIM.day; SW.sheet.close(); simStart(gg, dy, sc); SW.say("Practice restarted"); }
        } });
      return;
    }
    const today = todayOf(g), days = [];
    for (let i = 0; i < 8; i++) { const d = SW.addDays(today, i), id = SW.tplIdOn(g, d); if (id && SW.tplById(w, id)) days.push(d); }
    if (!days.length) { SW.sheet.open({ title: "Practice a morning", desc: g.name + " has no template on the days ahead, so there are no texts to practice.", actions: closeBtn(true) }); return; }
    if (days.indexOf(P.day) < 0) P.day = days.indexOf(dayFor(g)) >= 0 ? dayFor(g) : days[0];
    const draw = () => { const cast = castFor(W(), g, P.day);
      return `<label class="fld"><span class="fl">Day</span>${SW.ui.select("mpday", 'data-mp="day"', "Practice day", (P.day === today ? "Today · " : "") + dayText(P.day), days.map(d => `<option value="${d}"${d === P.day ? " selected" : ""}>${esc((d === today ? "Today · " : "") + dayText(d))}</option>`).join(""))}</label>
<div class="card radios" role="radiogroup" aria-label="What goes wrong" style="margin-top:14px">${SCEN.map(([id, t1, t2, can]) => `<button class="rrow${can(cast) ? "" : " dis"}" type="button" role="radio" aria-checked="${P.scen === id}" data-sheet-act="scen:${id}"${P.scen === id ? " data-first" : ""}${can(cast) ? "" : ' aria-disabled="true"'}><span>${esc(t1(cast))}<span class="rsub">${esc(t2(cast))}</span></span>${P.scen === id ? I("check") : ""}</button>`).join("")}</div>
${cast.notext.length ? `<p class="fnote mshp" style="margin-top:12px">${esc(and(cast.notext.map(firstOf)) + (cast.notext.length === 1 ? " isn’t" : " aren’t") + " on texts: no practice texts go to them, and they show as Call to confirm.")}</p>` : ""}`; };
    SW.sheet.open({ title: "Practice a morning", desc: "A simulation on " + g.name + "’s real plan. No texts go out and nothing is saved.", body: draw(),
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="start">${I("play")}<span>Start practice</span></button>`,
      onAct: act => {
        if (act.indexOf("scen:") === 0) { const sc = SCEN.find(x => x[0] === act.slice(5)); if (!sc || !sc[3](castFor(W(), g, P.day))) { SW.say("That scenario can’t run: " + NOBODY.toLowerCase()); return; } P.scen = act.slice(5); const b = document.querySelector("#sheet .shb"); if (b) { b.innerHTML = draw(); const f = b.querySelector("[aria-checked='true']"); if (f) f.focus(); } return; }
        if (act === "start") { const sel = document.getElementById("mpday"); if (sel && sel.value) P.day = sel.value; const sc = SCEN.find(x => x[0] === P.scen) || SCEN[0];
          if (!sc[3](castFor(W(), g, P.day))) { const b = document.querySelector("#sheet .shb"); if (b && !b.querySelector(".sherr")) b.insertAdjacentHTML("beforeend", `<p class="sherr" role="alert">${esc(NOBODY + ", so there are no texts to practice. Pick another day or sign drivers up first.")}</p>`); return; }
          SW.sheet.close(true); simStart(g, P.day, P.scen); if (SW.route().length > 1) SW.go("morning", "replace"); SW.say("Practice started"); }
      } });
  }
  document.addEventListener("change", e => {
    const el = e.target; if (!el || !el.dataset || el.dataset.mp !== "day") return;
    P.day = el.value; const g = SW.currentGroup(); const b = document.querySelector("#sheet .shb"); if (!g || !b) return;
    const sv = el.closest(".ctl") && el.closest(".ctl").querySelector(".sv"); if (sv) sv.textContent = (P.day === todayOf(g) ? "Today · " : "") + dayText(P.day);
  });
  /* the offer can't be texted (texting isn't live, or the backup isn't on texts): call the backup and put them on the truck by
     hand; before texting is live, practice is offered too */
  function notLiveSheet(g, day, s, id, why) {
    const tel = telOf(id), holder = s.driverId && s.driverId !== id ? s.driverId : "", f = firstOf(id), k = "assign:" + s.key;
    const draw = msg => sheetRows([tel ? `<a class="lrow l64" href="${esc(tel)}">${tileHtml("blue", "phone")}<span class="txt"><span class="t1" style="display:block">${esc("Call " + f)}</span><span class="t2" style="display:block">${esc(phoneText(id))}</span></span>${I("right", "go")}</a>`
      : `<div class="lrow l64">${tileHtml("gray", "phone")}<span class="txt"><span class="t1" style="display:block">${esc("No phone number for " + f)}</span><span class="t2" style="display:block">Add it to the driver in the tracker.</span></span></div>`,
      `<button class="lrow l64" type="button" data-sheet-act="assign"${tel ? "" : " data-first"}>${tileHtml("violet", "people")}<span class="txt"><span class="t1" style="display:block">${esc("Put " + f + " on " + truckWord(s).toLowerCase())}</span><span class="t2" style="display:block">${esc("After " + f + " says yes on the phone" + (holder ? ". Takes " + firstOf(holder) + " off" : ""))}</span></span>${I("right", "go")}</button>`,
      why ? "" : `<button class="lrow l64" type="button" data-sheet-act="practice">${tileHtml("violet", "play")}<span class="txt"><span class="t1" style="display:block">Practice this morning</span><span class="t2" style="display:block">Nothing is sent or saved</span></span>${I("right", "go")}</button>`].filter(Boolean)) + (msg ? `<p class="sherr" role="alert">${esc(msg)}</p>` : "");
    SW.sheet.open({ title: why ? f + " isn’t on texts" : "Texting isn’t live yet", desc: why ? f + " " + noTextWords(why) + ", so the offer can’t be texted. Call " + f + " instead." : "The offer can’t be texted to " + f + " until the company’s texting number is approved.", body: draw(""), actions: closeBtn(false),
      onAct: act => {
        if (act === "practice") { SW.sheet.close(true); practiceSheet(g); return; }
        if (act !== "assign") return;
        save(k, g, day, () => {
          const cur = SW.dayState(W(), g, day), x = cur.slots.find(y => y.key === s.key), now = cur.now;
          const cc = SW.candidatesFor(cur, s.key);
          if (!x || (x.driverId && x.driverId !== holder) || !cc.ok.concat(cc.phone).some(c => c.driverId === id)) { ACT[k].err = { stale: true }; return []; }
          return (holder ? [{ kind: "remove", driverId: holder, slotKey: s.key, note: "Replaced by dispatch.", at: now }] : []).concat([{ kind: "assign", driverId: id, slotKey: s.key, at: now }]);
        }, () => { SW.sheet.close(true); SW.toast(f + " has " + truckWord(s).toLowerCase()); SW.say(f + " put on " + truckWord(s).toLowerCase()); SW.backTo(truckPath(g, day, s.key)); });
        const e = errOf(k); if (e) { const b = document.querySelector("#sheet .shb"); if (b) b.innerHTML = draw(e.stale ? "The morning changed. Close this and look again." : e.msg); }
      } });
  }
  /* a call to the truck's driver, and what they said */
  function callSheet(g, day, key) {
    const st = SW.dayState(W(), g, day), s = st.slots.find(x => x.key === key); if (!s) return;
    const id = s.driverId || s.was; if (!id) return;
    const tel = telOf(id), prac = st.practice, f = firstOf(id), onTexts = SW.canText(W(), id).ok, again = s.state === "delivery" && (live() || prac) && onTexts, here = !onTexts && s.driverId === id && !s.inAt;
    /* (batch 8) a view-only morning still calls the driver; logging what they said needs "Run morning dispatch" */
    const ro = !SW.can("morning") && !prac;
    const draw = msg => ro ? sheetRows([tel ? `<a class="lrow l64" href="${esc(tel)}">${tileHtml("blue", "phone")}<span class="txt"><span class="t1" style="display:block">${esc("Call " + nameOf(id))}</span><span class="t2" style="display:block">${esc(phoneText(id))}</span></span>${I("right", "go")}</a>`
      : `<div class="lrow l64">${tileHtml("gray", "phone")}<span class="txt"><span class="t1" style="display:block">${esc("No phone number for " + f)}</span><span class="t2" style="display:block">It isn’t in the tracker.</span></span></div>`]) + `<p class="fnote mshp" style="margin-top:12px">${esc(SW.blockedWhy("morning"))}</p>` : sheetRows([prac ? `<div class="lrow l64">${tileHtml("gray", "phone")}<span class="txt"><span class="t1" style="display:block">Calls are off in practice</span><span class="t2" style="display:block">${esc("Pick what " + f + " would say")}</span></span></div>`
      : tel ? `<a class="lrow l64" href="${esc(tel)}">${tileHtml("blue", "phone")}<span class="txt"><span class="t1" style="display:block">${esc("Call " + nameOf(id))}</span><span class="t2" style="display:block">${esc(phoneText(id))}</span></span>${I("right", "go")}</a>`
      : `<div class="lrow l64">${tileHtml("gray", "phone")}<span class="txt"><span class="t1" style="display:block">${esc("No phone number for " + f)}</span><span class="t2" style="display:block">Add it to the driver in the tracker.</span></span></div>`])
      + `<p class="fnote mhow">How did it go?</p><div class="card radios">
  <button class="rrow" type="button" data-sheet-act="ready" data-first><span>${esc(f + " is coming")}<span class="rsub">Counts as READY, by phone</span></span></button>
  <button class="rrow" type="button" data-sheet-act="none"><span>No answer<span class="rsub">${esc(f + " keeps the truck for now")}</span></span></button>
  <button class="rrow" type="button" data-sheet-act="out"><span>${esc(f + " can’t make it")}<span class="rsub">The truck opens for a backup</span></span></button>
  ${here ? `<button class="rrow" type="button" data-sheet-act="in"><span>${esc(f + " is at the store")}<span class="rsub">Counts as checked in, by phone</span></span></button>` : ""}
  ${again ? `<button class="rrow" type="button" data-sheet-act="again"><span>Send the readiness text again<span class="rsub">After checking the number</span></span></button>` : ""}</div>${msg ? `<p class="sherr" role="alert">${esc(msg)}</p>` : ""}`;
    SW.sheet.open({ title: (prac ? "Practice: call " : "Call ") + f, desc: storeOf(s) + " · " + truckWord(s) + " · " + SW.clock(s.start), body: draw(""), actions: closeBtn(false),
      onAct: act => {
        if (["ready", "none", "out", "in", "again"].indexOf(act) < 0) return;
        const k = "call:" + key + ":" + act, words = { ready: f + " is coming", none: "Call logged: no answer", out: storeOf(s) + " is open: " + f + " can’t make it", in: f + " checked in by phone", again: "Readiness text sent again" };
        save(k, g, day, () => {
          const cur = SW.dayState(W(), g, day), x = cur.slots.find(y => y.key === key), now = cur.now;
          if (!x || (x.driverId || x.was) !== id) { ACT[k].err = { stale: true }; return []; }
          if (act === "again") return [textEv(g, day, "ready", x, id, SW.textFor(W(), g, day, "ready", x, id), { again: true, at: now })];
          if (act === "in" && (x.driverId !== id || x.inAt)) { ACT[k].err = { stale: true }; return []; }
          return [{ kind: "call", driverId: id, slotKey: key, note: act === "ready" ? "Coming in." : act === "in" ? "At the store." : act === "out" ? "Can’t make it." : "No answer.", data: { outcome: act }, at: now }];
        }, () => { SW.sheet.close(true); SW.toast(words[act]); SW.say(words[act]); });
        const e = errOf(k); if (e) { const b = document.querySelector("#sheet .shb"); if (b) b.innerHTML = draw(e.stale ? "The morning changed. Close this and look again." : e.msg); }
      } });
  }
  /* the crew who are off today: call one, then put them on the truck */
  function reliefSheet(g, day, key) {
    const st = SW.dayState(W(), g, day), s = st.slots.find(x => x.key === key); if (!s) return;
    const prac = st.practice, taken = new Set(st.slots.map(x => x.driverId).filter(Boolean).concat(st.standby.map(b => b.driverId)));
    const ids = st.plan.off.filter(id => !taken.has(id) && SW.crewable(drv(id)) && st.plan.away.indexOf(id) < 0);
    const draw = msg => ids.length ? sheetRows(ids.map((id, i) => `<div class="lrow l64 mrelief">${avatar(id, 36)}<span class="txt"><span class="t1" style="display:block">${esc(nameOf(id))}</span><span class="t2" style="display:block">${esc(prac ? "Off today · calls are off in practice" : telOf(id) ? "Off today · " + phoneText(id) : "Off today · no phone number")}</span></span>
  ${!prac && telOf(id) ? `<a class="mmini" href="${esc(telOf(id))}" aria-label="${esc("Call " + nameOf(id))}">${I("phone")}</a>` : ""}<button class="mmini word" type="button" data-sheet-act="assign:${esc(id)}"${i ? "" : " data-first"} aria-label="${esc("Put " + nameOf(id) + " on " + truckWord(s).toLowerCase())}">Assign</button></div>`)) + (msg ? `<p class="sherr" role="alert">${esc(msg)}</p>` : "")
      : `<p class="fnote mshp">${esc("Everyone in the " + g.name + " crew is already driving or on standby today.")}</p>`;
    SW.sheet.open({ title: "Relief list", desc: "Drivers in the " + g.name + " crew who are off today. Assign one after they agree on the phone.", body: draw(""), actions: closeBtn(!ids.length),
      onAct: act => {
        if (act.indexOf("assign:") !== 0) return;
        const id = act.slice(7), k = "relief:" + key + ":" + id;
        save(k, g, day, () => { const cur = SW.dayState(W(), g, day), x = cur.slots.find(y => y.key === key), now = cur.now; if (!x || x.driverId === id) { ACT[k].err = { stale: true }; return []; }
          return (x.driverId ? [{ kind: "remove", driverId: x.driverId, slotKey: key, note: "Replaced by dispatch.", at: now }] : []).concat([{ kind: "assign", driverId: id, slotKey: key, at: now }]); },
        () => { SW.sheet.close(true); SW.toast(firstOf(id) + " has " + truckWord(s).toLowerCase()); SW.say(firstOf(id) + " put on " + truckWord(s).toLowerCase()); SW.backTo(boardPath(g, day)); });
        const e = errOf(k); if (e) { const b = document.querySelector("#sheet .shb"); if (b) b.innerHTML = draw(e.stale ? "The morning changed. Close this and look again." : e.msg); }
      } });
  }
  /* the store lead: a message to send from the dispatcher's own phone (the app has no store contacts, and texts no store) */
  function leadSheet(g, day, key) {
    const w = W(), st = SW.dayState(w, g, day), s = st.slots.find(x => x.key === key); if (!s) return;
    const prac = st.practice, by = SW.clockAt(Math.ceil((st.now + 20 * 60000) / 300000) * 300000, g.tz);
    const msg = (w.company ? w.company + ": " : "") + truckWord(s) + " for " + storeOf(s) + " (" + SW.clock(s.start) + " start) doesn’t have a driver yet. We’re working on it and will update you by " + by + ".";
    SW.sheet.open({ title: "Notify the store lead", desc: "Telling the store doesn’t cover the truck. This opens your phone’s own messages: you pick the store lead and send it.",
      body: `<div class="card mtext mlead">${esc(msg)}</div>${prac ? `<p class="fnote">Texts are off in practice.</p>` : ""}`,
      actions: `<button class="btn second h48" type="button" data-sheet="close"${prac ? " data-first" : ""}>Close</button>${prac ? `<button class="btn primary h48" type="button" disabled>Text it from your phone</button>` : `<a class="btn primary h48" id="mleadgo" href="${esc("sms:?&body=" + encodeURIComponent(msg))}" data-first>Text it from your phone</a>`}` });
  }
  function editSheet(g, day, key) {
    const w = W(), st = SW.dayState(w, g, day), s = st.slots.find(x => x.key === key); if (!s) return;
    const d = draftOf(g, day, key), id = d.pick || (SW.candidatesFor(st, key).ok[0] || {}).driverId, tid = SW.tplIdOn(g, day), t = SW.tplById(w, tid);
    if (!id) return;
    const usual = offerText(w, g, day, s, id, st.now);
    const draw = (val, msg) => `<label class="card tbox"><span class="sr-only">This offer’s text</span><textarea id="mofftx" rows="4" spellcheck="true" data-first>${esc(val)}</textarea></label>${msg ? `<p class="sherr" role="alert">${esc(msg)}</p>` : `<p class="fnote">Only this offer changes. It must still say YES and NO.</p>`}
${t ? `<a class="textbtn" href="#/more/templates/${esc(tid)}/step/offer" data-sheet="close" style="margin-top:10px">${esc("Edit the " + t.name + " template instead")}</a>` : ""}`;
    SW.sheet.open({ title: "Edit this offer", desc: "To " + nameOf(id) + " · " + storeOf(s), body: draw(d.text || usual, ""),
      actions: `<button class="btn second h48" type="button" data-sheet-act="reset">Usual text</button><button class="btn primary h48" type="button" data-sheet-act="use">Use this text</button>`,
      onAct: act => {
        if (act === "reset") { d.text = ""; SW.sheet.close(); SW.set({}); SW.say("The usual text is back"); return; }
        if (act !== "use") return;
        const v = T((document.getElementById("mofftx") || {}).value), bad = SW.textProblems("offer", v, {});
        if (bad.length) { const b = document.querySelector("#sheet .shb"); if (b) { b.innerHTML = draw(v, bad[0]); const x = document.getElementById("mofftx"); if (x) x.focus(); } return; }
        d.text = v === usual ? "" : v; SW.sheet.close(); SW.set({}); SW.say(d.text ? "This offer’s text changed" : "The usual text is kept");
      } });
  }
  function paySheet(g) {
    const w = W(), day = dayFor(g), pay = payOf(w, g); if (!pay || !ready()) return;
    const st = SW.dayState(w, g, day);
    const rows = st.standby.map(b => { const paid = !(b.state === "assigned" && !pay.keep); return { id: b.driverId, why: b.state === "assigned" ? (pay.keep ? "Standby guarantee, plus route pay in the tracker" : "Route pay instead of standby") : "Standby guarantee", amt: paid ? pay.amount : 0 }; });
    const total = rows.reduce((n, r) => n + r.amt, 0);
    SW.sheet.open({ title: "Pay preview", desc: g.name + " · " + dayText(day) + ". Nothing is paid from here: driver pay is settled in the tracker.",
      body: sheetRows(rows.map(r => lrowHtml({ lead: avatar(r.id, 36), t1: nameOf(r.id), t2: r.why, state: r.amt ? SW.moneyShort(r.amt) : "—", stateTone: "amt" }))
        .concat([lrowHtml({ lead: tileHtml("green", "cash"), t1: "Standby today", t2: SW.moneyShort(pay.amount) + " each, from " + g.name + "’s backup settings", state: SW.moneyShort(total), stateTone: "amt" })])),
      actions: closeBtn(true) });
  }

  /* ---------- addresses ---------- */
  SW.morningView = r => {
    const w = W();
    if (w.dfail) return ["morning/failed", () => SW.frame({ active: "morning", top: { title: "Morning", sub: w.company || "" },
      body: `<div class="empty"><h2>${w.dfail === "denied" ? "This account can’t open Dispatch’s settings" : "Groups couldn’t load"}</h2><p>${w.dfail === "denied" ? "Sign in with the account that owns the tracker." : "Check the internet connection, then try again. Nothing was changed."}</p><button class="btn second h48" type="button" data-act="retry">Try again</button></div>` })];
    if (!w.dready) return ["morning/loading", () => SW.frame({ active: "morning", top: { title: "Morning", sub: w.company || "" }, body: loadingBody("Loading the morning") })];
    const g = SW.currentGroup();
    if (!g) return ["morning", SW.pages.morning];
    const [, a, b, c] = r;
    if (a === "truck" && b) return ["morning/truck/" + b + (c ? "/" + c : ""), () => pageTruck(g, b, c)];
    if (a === "release") return ["morning/release", () => pageRelease(g)];
    if (a === "late" && b) return ["morning/late/" + b, () => pageLate(g, b)];
    if (a === "practice") return ["morning/practice", () => pageStartPractice(g)];
    return ["morning", () => pageBoard(g)];
  };
  const oldTitle = SW.pageTitle;
  SW.pageTitle = key => (key.indexOf("morning/truck/") === 0 ? (/\/backup$/.test(key) ? "Choose a backup" : /\/cover$/.test(key) ? "No backup available" : "Truck") : key === "morning/release" ? "Release standby"
    : key.indexOf("morning/late/") === 0 ? "Late reply" : key.indexOf("morning") === 0 ? "Morning" : oldTitle ? oldTitle(key) : "");

  /* ---------- taps ---------- */
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-m], [data-g^='m-'], [data-t^='m-']"); if (!b || !document.getElementById("app").contains(b)) return;
    const w = W(), g = SW.currentGroup(); if (!g || !w.dready) return;
    const act = b.dataset.m || b.dataset.g || b.dataset.t, day = dayFor(g), r = SW.route();
    const key = b.dataset.key || (r[1] === "truck" ? r[2] : "");
    if (act === "m-bell") { bellSheet(g); return; }
    if (act === "m-practice" || act === "m-psheet") { practiceSheet(g); return; }
    if (act === "m-pplay") { if (!SIM.on) return; SIM.playing = !SIM.playing; SW.set({}); SW.say(SIM.playing ? "Practice clock running" : "Practice clock paused"); return; }
    if (act === "m-pnext") { if (!simFor(g)) return; const t = nextAt(g, SW.practice.clock, Infinity); if (t == null) { SW.toast("Nothing else is scheduled this morning."); return; } advance(g, Math.max(t, SW.practice.clock)); SW.say("Practice clock " + at(SW.practice.clock)); return; }
    if (act === "m-filter") { VIEW.filter = b.dataset.v === "attn" ? "attn" : "all"; SW.set({}); return; }
    if (act === "m-earlier") { VIEW.all = true; SW.set({}); return; }
    if (act === "m-look") { delete ACT[b.dataset.key]; SW.set({}); return; }
    if (act === "m-pick") { const d = draftOf(g, day, key); d.pick = b.dataset.id; d.text = ""; SW.set({}); SW.say(nameOf(b.dataset.id) + " chosen. Nothing is sent yet."); return; }
    if (act === "m-edit") { editSheet(g, day, key); return; }
    if (act === "m-call") { callSheet(g, day, key); return; }
    if (act === "m-relief") { reliefSheet(g, day, key); return; }
    if (act === "m-lead") { leadSheet(g, day, key); return; }
    if (act === "m-pay") { paySheet(g); return; }
    if (act === "m-offer") { sendOffer(g, day, key); return; }
    if (act === "m-pyes" || act === "m-pno") {   /* practice only: the simulated backup answers now, or never */
      if (!simFor(g)) return;
      const s = SW.dayState(w, g, day).slots.find(x => x.key === key), of = s && s.offer ? SW.practice.events.find(x => x.id === s.offer.id) : null; if (!of) return;
      if (act === "m-pyes") { pAdd(answer(g, of, "YES", SW.practice.clock)); react(g); SIM.playing = true; SW.set({}); SW.say("Practice: " + firstOf(of.driverId) + " replied YES"); }
      else { SIM.silent.add(of.id); advance(g, of.until); SW.say("Practice: no reply from " + firstOf(of.driverId)); }
      return;
    }
    if (act === "m-release") { release(g, day); return; }
    if (act === "m-retext") { retext(g, day); return; }
    if (act === "m-resolve") { resolve(g, day, b.dataset.id, b.dataset.mode || "keep"); return; }
    if (act === "m-alert") { save("alert:" + key, g, day, () => [{ kind: "escalate", slotKey: key, status: SW.practiceFor(g.id, day) ? "sent" : "queued", note: "Tried the owner alert again." }], () => { SW.toast("Owner alert sent again"); SW.say("Owner alert sent again"); }); }
  });

  /* ---------- the dispatcher's actions ---------- */
  function sendOffer(g, day, key) {
    const w = W(), st = SW.dayState(w, g, day), s = st.slots.find(x => x.key === key); if (!s) return;
    const c0 = SW.candidatesFor(st, key), d = draftOf(g, day, key), id = d.pick || ((c0.ok[0] || c0.phone[0]) || {}).driverId; if (!id) return;
    const ph = c0.phone.find(x => x.driverId === id);
    if (ph) { notLiveSheet(g, day, s, id, ph.why || "not signed up"); return; }
    if (!live() && !st.practice) { notLiveSheet(g, day, s, id); return; }
    const k = "offer:" + key;
    save(k, g, day, () => {
      /* checked again just before saving: the truck still needs cover, the backup is still free, this phone is up to date */
      const cur = SW.dayState(W(), g, day), x = cur.slots.find(y => y.key === key), now = cur.now;
      if (!cur.synced) { ACT[k].err = { msg: "This phone is still catching up with another phone’s change. Wait a moment, then try again." }; return []; }
      if (!x || !(x.state === "out" || x.state === "noreply" || x.state === "delivery")) { ACT[k].err = { stale: true }; return []; }
      if (!SW.candidatesFor(cur, key).ok.some(c => c.driverId === id)) { ACT[k].err = { msg: firstOf(id) + " can’t take it any more. Pick another backup." }; return []; }
      const off = x.driverId ? [{ kind: "remove", driverId: x.driverId, slotKey: key, note: "Replaced after " + (x.state === "delivery" ? "a delivery problem" : "no reply") + ".", at: now }] : [];
      return off.concat(offerEvents(g, day, x, id, now, d.text || offerText(W(), g, day, x, id, now), false));
    }, () => {
      delete DRAFT[g.id + "|" + day + "|" + key];
      if (SIM.on) SIM.playing = true;
      SW.toast((st.practice ? "Practice: offer sent to " : "Offer sent to ") + firstOf(id)); SW.say("Offer sent to " + firstOf(id));
      SW.backTo(truckPath(g, day, key));
    });
  }
  function release(g, day) {
    const st = SW.dayState(W(), g, day), k = "release:" + day;
    if (!st.release.ready || !st.synced || !st.standby.some(b => b.state === "free" || b.state === "offered")) return;
    const texting = live() || st.practice;
    save(k, g, day, () => {
      const cur = SW.dayState(W(), g, day), now = cur.now; if (!cur.release.ready) return [];
      const ids = cur.standby.filter(b => b.state === "free" || b.state === "offered").map(b => b.driverId);
      return ids.map(id => ({ kind: "release", driverId: id, at: now })).concat(texting ? ids.filter(id => SW.canText(W(), id).ok).map(id => textEv(g, day, "released", null, id, SW.textFor(W(), g, day, "released", null, id), { at: now })) : []);
    }, (res, evs) => { const who = and(evs.filter(e => e.kind === "release").map(e => firstOf(e.driverId))); SW.toast(who + " released"); SW.say(who + " released"); });
  }
  /* the release saved but its text failed: send the text again, and only the text */
  function retext(g, day) {
    const st = SW.dayState(W(), g, day);
    const failed = st.standby.filter(b => b.state === "released" && b.canText).map(b => b.driverId).filter(id => { const mine = st.events.filter(e => e.kind === "text" && e.step === "released" && e.driverId === id); return mine.length && SW.deliveryOf(st.events, mine[mine.length - 1].id) === "failed"; });
    if (!failed.length) return;
    save("retext:" + day, g, day, () => failed.map(id => textEv(g, day, "released", null, id, SW.textFor(W(), g, day, "released", null, id), { at: SW.nowFor(g.id, day) })), () => { SW.toast("Release text sent again"); SW.say("Release text sent again"); });
  }
  function resolve(g, day, id, mode) {
    const st = SW.dayState(W(), g, day), x = st.late.find(l => l.id === id); if (!x || x.resolved || !st.synced) return;
    const texting = (live() || st.practice) && SW.canText(W(), x.driverId).ok, k = "late:" + id;
    save(k, g, day, () => {
      /* checked again just before saving: the same case still holds */
      const cur = SW.dayState(W(), g, day), y = cur.late.find(l => l.id === id); if (!y || y.resolved) return [];
      const now = cur.now;   /* (seq puts the decision after the reply when both carry the same time, so the reply stays a late one) */
      const z = cur.slots.find(q => q.key === y.slotKey), kind = z ? lateCase(cur, y, z) : "";
      if (!z || (mode === "keep" && kind !== "kept") || (mode === "reply" && kind !== "pending") || ((mode === "give" || mode === "leave") && kind !== "open")) { ACT[k].err = { stale: true }; return []; }
      const f = firstOf(y.driverId);
      const note = mode === "keep" ? firstOf(z.driverId) + " keeps the truck." : mode === "give" ? f + " got the truck." : mode === "leave" ? "Left open." : "Another offer was waiting.";
      const out = [{ kind: "resolve", ref: id, slotKey: y.slotKey, driverId: y.driverId, note, at: now, seq: 1 }];
      if (mode === "give") {
        out.push({ kind: "assign", driverId: y.driverId, slotKey: y.slotKey, at: now, seq: 2 });
        if (texting) out.push(textEv(g, day, "accepted", z, y.driverId, SW.textFor(W(), g, day, "accepted", z, y.driverId), { at: now, seq: 3 }));
      } else if ((mode === "keep" || mode === "reply") && texting) out.push(textEv(g, day, "manual", z, y.driverId, replyText(y, z, kind), { at: now, seq: 2 }));
      return out;
    }, () => {
      const f = firstOf(x.driverId), words = mode === "give" ? f + " has the truck" : mode === "leave" ? "Left open" : texting ? "Reply sent to " + f : "Saved. Tell " + f + " by phone.";
      SW.toast(words); SW.say("Late reply answered. " + words);
    });
  }
})(window.SW);
