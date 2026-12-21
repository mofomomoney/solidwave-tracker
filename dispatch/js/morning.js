/* SolidWave Dispatch v2 (Dec 20, 2026): Morning (pictures 01–09) and one driver's morning (pictures 10–19), from the approved pictures
   in "Mockups - full app (Dec 20)" and the owner's rules at the top of docs/solidwave/DESIGN.md (they win over everything else).
   Built with the shared kit (kit.js: SW.statusBar, SW.fold, SW.needRow, SW.sheet, SW.kit.answer) on the data underneath (texting.js
   and actions.js: SW.routesOn, SW.driverDay, SW.sendOffers, SW.handCheckIn, SW.giveBack …), so Morning, the texts bubble and the Inbox
   count and word things the same way. Nothing here texts anyone: the texting helper sends every text, and only after a button that
   names who gets it, with the words shown first. In practice (SW.inPractice) every save stays on this page: no texts, nothing saved.
   Everything is read in the company's own time zone (More › Texting), and each driver's times in theirs.

   Addresses (in the one routes block at the end):
     #/morning                  the board: the status bar, Needs you, Coming up, the evening OK, then the routes by store. ?day=YYYY-MM-DD
                                (the date at the top picks the day, "All stores" picks a store)
     #/morning/driver/<id>      one driver's morning: what happened (oldest first), what the app does next (dashed), one main action and
                                Other options. ?day=YYYY-MM-DD
     #/morning/practice         practice this morning: pretend texts on this page only
     #/morning/truck/<slot key>, #/morning/late/<id>, #/morning/release   the older addresses (other pages still link them): they open
                                the new pages
   For the other pages and the texts bubble (all on SW.am):
     SW.am.driverHref(id, day)  the address of a driver's morning
     SW.am.find(routeKeys)      the Find replacements window for routes with no driver today ("gid:sid#i", SW.routesOn's key; a list
                                or a comma-separated string)
     SW.am.tell(routeKey, { back })   the Won't run window with the text to the contractor (today, or every day of a Won't run made in
                                the Schedule); back: it runs after all. Nothing is saved until "Did you send it? · Yes, I told them"
     SW.am.open(kind, id)       a driver's window: "here" (check-in by hand), "notComing", "now" (morning text now), "again", "retry",
                                "keep", "give", "fix", "cap" (the 10 texts a day)
     SW.am.cameBack()           what the app does on coming back from Messages: asks "Did you send it?"
     SW.itemActs findDriver, wontRun, here, notComing, sendAgain, tryAgain, keep, giveBack open these windows from the texts bubble and
     the Inbox, unless another page registered them first. */
"use strict";
(function (SW) {
  const esc = SW.esc, I = SW.icon;
  const W = () => SW.state.ws || {};
  const T = s => String(s == null ? "" : s).trim();
  const K = () => SW.kit || {};
  const A = SW.am = SW.am || {};
  const query = () => new URLSearchParams(location.hash.split("?")[1] || "");
  const inApp = el => { const a = document.getElementById("app"), s = document.getElementById("sheet"); return !!el && ((a && a.contains(el)) || (s && s.contains(el))); };
  SW.addIcons({ undo: "M9 14L4 9l5-5 M4 9h11a5 5 0 010 10h-3", out: "M10 4H5v16h5 M14 8l4 4-4 4 M9 12h10",
    image: "M3 4h18v16H3z M3 17l6-6 5 5 3-3 4 4 M16 8a1.2 1.2 0 1 0 .01 0", chat: "M3 5h18v11H8l-5 4z" });

  /* ---------- people, stores, times ---------- */
  const drv = id => (W().drivers || []).find(d => d && d.id === id) || null;
  const nameOf = id => T((drv(id) || {}).name) || "A driver";
  const firstOf = id => SW.first(nameOf(id)) || "The driver";
  const telOf = id => { const e = SW.e164((drv(id) || {}).phone); return e ? "tel:" + e : ""; };
  const straight = s => String(s || "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
  const smsOf = (phone, body) => { const e = SW.e164(phone); return "sms:" + (e || "") + (body ? "?&body=" + encodeURIComponent(straight(body)) : ""); };
  const storeRec = sid => (W().stores || []).find(s => s && s.id === sid) || null;
  const storeName = sid => { const s = storeRec(sid); return s ? SW.storeShort(s, W().stores) : "A store"; };
  const storeNum = sid => T((storeRec(sid) || {}).num);
  const storeTitle = sid => [storeName(sid), storeNum(sid)].filter(Boolean).join(" · ");
  const pl = (n, one, many) => SW.plural(n, one, many);
  const and = a => (a.length <= 1 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
  const clip = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > (n || 160) ? s.slice(0, (n || 160) - 1).trimEnd() + "…" : s; };
  const tzOf = () => SW.textingSettings(W()).tz;
  const tm = (ms, tz) => SW.tm(ms, tz || tzOf());
  const hmShort = hhmm => { const n = SW.mins(hhmm); return n == null ? "" : n < 720 ? SW.clockShort(n) : SW.clockOf(n); };
  const todayOf = () => SW.todayIn(tzOf());
  const dayOf = () => { const d = query().get("day"); return /^\d{4}-\d{2}-\d{2}$/.test(d || "") ? d : todayOf(); };
  const dq = day => (day === todayOf() ? "" : "?day=" + day);
  const dayWords = day => SW.dateLong(SW.parseYmd(day));
  const wd = day => SW.parseYmd(day).toLocaleDateString("en-US", { weekday: "short" });
  const may = () => SW.can("morning") && !SW.preview.on;
  const mayOk = () => SW.can("approve") && !SW.preview.on;
  /* a dispatcher's account doesn't get the drivers' texted days yet: say so, never guess */
  const noTexts = w => w.mode === "member" && w.textdays == null && !SW.inPractice();
  const noTextsBox = () => `<div class="notice gray ro-note" role="note">${I("lock")}<div class="nt"><div class="n1">Texts don’t show on this account yet</div><div class="n2">Check-ins and replies show on the owner’s account for now. Call a driver to check.</div></div></div>`;
  const money = () => SW.can("money");
  const KIND = { morning: "Morning text", reminder: "Reminder", reply: "Answer", offer: "Route offer", tell: "Text", covered: "Text", "": "Text" };
  A.driverHref = (id, day) => "#/morning/driver/" + encodeURIComponent(id) + (day ? dq(day) : "");
  /* why a text can't go, short enough for one line */
  const shortBlock = why => !why ? "" : /got \d+ texts/.test(why) ? "got " + SW.textingSettings(W()).limit + " texts today" : /STOP/.test(why) ? "texted STOP" : /no mobile/.test(why) ? "no mobile number"
    : /signed up/.test(why) ? "hasn’t signed up for texts" : /Texting is off/.test(why) ? "texting is off" : why;
  const capped = (w, id, day) => /got \d+ texts/.test(SW.textBlock(w, id, day));

  /* ---------- the store picked at the top ("All stores ⌄"), kept while the app is open ---------- */
  const PICK = "sw.am.store";
  let picked = ""; try { picked = sessionStorage.getItem(PICK) || ""; } catch (e) { picked = ""; }
  const storePick = () => (picked && storeRec(picked) && SW.groupOfStore(W(), picked) ? picked : "");
  /* the stores Morning shows: every store with routes in Dispatch, by its number */
  const boardStores = w => Object.keys(w.dstores || {}).filter(sid => SW.groupOfStore(w, sid) && storeRec(sid))
    .sort((a, b) => storeNum(a).localeCompare(storeNum(b), undefined, { numeric: true }) || storeName(a).localeCompare(storeName(b)));

  /* ---------- practice: a Won't run decided while practice runs stays on this page (the day's records never change) ---------- */
  const PRAC = { noRun: {} };
  const pracRoute = r => { const x = SW.inPractice() ? PRAC.noRun[r.key] : null; return x && !r.noRun ? Object.assign({}, r, { noRun: x }) : r; };

  /* ---------- the day's routes as Morning shows them, each with its pill and its line ---------- */
  function routesFor(w, day, all) {
    const rs = SW.routesOn(w, day).map(pracRoute);
    rs.forEach(r => { r.look = lookOf(w, r); });
    const pick = all ? "" : storePick();
    return pick ? rs.filter(r => r.sid === pick) : rs;
  }
  /* why a route has no driver, in words: { who, words } */
  function causeOf(r) {
    const who = r.outBy || r.regularId, last = (r.offers || []).slice().reverse().find(x => x.state === "declined" || x.state === "expired");
    if (last && !r.pending) return { who: last.driverId, words: last.state === "declined" ? "said no" : "didn’t answer the offer" };
    if (r.why === "notWorking") return { who, words: r.dd && r.dd.notWorkingBy === "hand" ? "isn’t coming" : "texted NOT WORKING" };
    if (r.why === "timeOff") return { who, words: "has time off" };
    if (r.why === "off") return { who, words: "is off today" };
    return { who: "", words: "no driver planned" };
  }
  /* why a route won't run, in words */
  const noRunWhy = r => { const x = r.noRun || {}, who = r.outBy || r.regularId || x.was; return (r.why === "timeOff" || x.why === "away") && who ? firstOf(who) + " has time off" : "nobody can drive it"; };
  function lookOf(w, r) {
    const t = ms => tm(ms), dd = r.dd;
    if (r.closed) return { k: "closed", tone: "grey", pill: "Store closed", line: "Closed today" };
    if (r.noRun) { const x = r.noRun; return { k: "wontRun", tone: "grey", pill: "Won’t run", line: x.told && x.told.at ? "Contractor told " + t(x.told.at) : "Contractor not told yet" }; }
    if (!r.driverId) {
      const c = causeOf(r);
      const line = r.pending ? "Offered to " + firstOf(r.pending.driverId) + " · ends " + t(r.pending.expiresAt) : c.who ? firstOf(c.who) + " " + (c.words === "texted NOT WORKING" ? "isn’t coming" : c.words) : "No driver planned";
      return { k: "noDriver", tone: "red", pill: "No driver", line };
    }
    if (r.comingBack) return { k: "comingBack", tone: "amber", pill: "Coming after all", line: firstOf(r.comingBack.driverId) + " texted WORKING · " + firstOf(r.driverId) + " has it" };
    const by = r.cover ? firstOf(r.driverId) + " · " : "", s = dd ? dd.state : "scheduled";
    if (noTexts(w) && s === "scheduled") return { k: "unknown", tone: "grey", pill: "Not known", line: by + firstOf(r.driverId) + " · check-in not shown here" };
    if (s === "accident") return { k: "accident", tone: "red", pill: "Accident", line: by + "Texted “" + clip(dd.accident.text, 40) + "” · " + t(dd.accident.at) };
    if (s === "checkedIn") return { k: "in", tone: "green", pill: "Checked in", line: by + [t(dd.inAt), dd.truckUnit ? "truck " + dd.truckUnit : "", dd.routes ? pl(dd.routes, "route") : ""].filter(Boolean).join(" · ") };
    if (s === "failed") return { k: "failed", tone: "red", pill: "Text failed", line: by + (KIND[dd.failed.kind] || "Text") + " failed " + t(dd.failed.at) };
    if (s === "late") return { k: "late", tone: "amber", pill: "Running late", line: by + "“" + clip(dd.lateText, 40) + "” · " + t(dd.lateAt) };
    if (s === "noWord") return { k: "noWord", tone: "amber", pill: "No word yet", line: by + (dd.noCheckinAt ? "Alert sent to you " + t(dd.noCheckinAt) : dd.line) };
    if (s === "texted") return { k: "texted", tone: "grey", pill: "Texted", line: by + "Texted " + t(dd.morningAt) + (dd.manual ? ", by you" : " · no picture yet") };
    if (s === "scheduled") { const at = dd.texting.time, sn = dd.sendNow && !dd.sendNow.doneAt && !dd.sendNow.failed;
      if (sn) return { k: "scheduled", tone: "grey", pill: "Sending", line: by + "Morning text asked " + t(dd.sendNow.at) };
      return { k: "scheduled", tone: "grey", pill: at ? "Text at " + hmShort(at) : "No text time", line: by + (at ? "Morning text at " + SW.clock(at) : "No morning text time set") }; }
    if (["notSignedUp", "textsOff", "noPhone", "optedOut"].indexOf(s) >= 0) return { k: "call", tone: "grey", pill: "Call to check in", line: by + dd.label };
    return { k: s, tone: dd.tone === "violet" ? "grey" : dd.tone, pill: dd.label, line: by + dd.line };
  }
  const TONE_RANK = { red: 0, amber: 1, green: 2, grey: 3 };
  /* a folded box's chips: how many routes of each kind ("1 no driver", "2 checked in", "1 text at 5:30") */
  function chipsOf(list) {
    const by = {}; list.forEach(x => { const k = x.tone + "|" + x.pill; by[k] = (by[k] || 0) + 1; });
    return Object.keys(by).map(k => { const [tone, pill] = k.split("|"); return { tone, text: by[k] + " " + pill.charAt(0).toLowerCase() + pill.slice(1), n: TONE_RANK[tone] }; })
      .sort((a, b) => a.n - b.n);
  }

  /* ---------- the next thing the app does on its own, for the grey bubble ("Alert to you 5:00") ---------- */
  function nextOf(dd) {
    const n = dd.next, t = ms => tm(ms, dd.tz);
    if (!n) return dd.noCheckinAt && dd.state === "noWord" ? { words: "No more auto texts", at: 0 } : null;
    const f = dd.name;
    if (n.kind === "alert") return { words: "Alert to you " + t(n.at), at: n.at, sum: "alert to you about " + f };
    if (n.kind === "reminder") return dd.state === "failed" ? { words: "Tries again " + t(n.at), at: n.at, sum: "trying " + f + " again" } : dd.lateAt ? { words: "Next text " + t(n.at), at: n.at, sum: "reminder to " + f } : { words: "Reminder " + t(n.at), at: n.at, sum: "reminder to " + f };
    if (n.kind === "fuelReminder") return { words: "Reminder to you " + t(n.at), at: n.at, sum: "fuel reminder to you about " + f };
    if (n.kind === "offerEnds") return { words: "Offer ends " + t(n.at), at: n.at, sum: f + "’s offer ends", notText: true };
    if (n.kind === "morning") return { words: "Morning text " + t(n.at), at: n.at, sum: "morning text to " + f };
    return null;
  }

  /* ---------- Needs you: one person a row (pictures 01, 03, 05, 08) ---------- */
  function callBtn(id, main) { const tel = telOf(id); return tel ? { label: main ? "Call " + firstOf(id) : "Call", icon: "phone", href: tel, aria: "Call " + firstOf(id), main: !!main, under: main ? true : undefined } : null; }
  function needsOf(w, day, routes) {
    const rows = [], t = ms => tm(ms), today = day === todayOf();
    const add = o => { rows.push(o); return o; };
    const onRoute = routes.filter(r => r.driverId && r.dd);
    /* a possible accident goes on top (picture 05) */
    onRoute.filter(r => r.dd.accident).forEach(r => { const dd = r.dd, rep = replyAfter(dd.log, +dd.accident.at);
      add({ kind: "accident", tone: "red", id: dd.driverId, first: dd.name, problem: "May have had an accident", name: dd.name, facts: "Texted “" + clip(dd.accident.text, 60) + "” · " + t(dd.accident.at),
        extra: rep ? `<div class="am-said"><p class="am-sl">The app replied</p><p class="am-st">${esc(rep)}</p></div>` : "", button: callBtn(dd.driverId, true) }); });
    /* routes with no driver and no offer waiting: one row, one button (the owner's rule) */
    const open = routes.filter(r => r.look.k === "noDriver" && !r.pending);
    if (open.length) {
      const causes = open.map(causeOf), same = causes.every(c => c.words === causes[0].words && c.who), n = open.length;
      const facts = n === 1 ? (causes[0].who ? firstOf(causes[0].who) + " " + causes[0].words : "No driver planned") : same ? (n === 2 ? "Both " : "All " + n + " ") + causes[0].words : causes.map(c => (c.who ? firstOf(c.who) + " " : "") + c.words).join(" · ");
      const names = open.map(r => r.name), shown = names.length > 3 ? names.slice(0, 3).join(" · ") + " · " + (names.length - 3) + " more" : names.join(" · ");
      add({ kind: "noDriver", tone: "red", n, problem: "No driver · " + pl(n, "route"), name: shown, facts, keys: open.map(r => r.key),
        button: today && may() ? { label: n === 1 ? "Find a driver for " + open[0].name : "Find replacements for " + n + " routes", data: { am: "find", keys: open.map(r => r.key).join(",") }, under: true } : null });
    }
    /* Won't run today, the contractor not told yet: it stays red until they're told (picture 07) */
    routes.filter(r => r.noRun && !(r.noRun.told && r.noRun.told.at)).forEach(r => add({ kind: "tell", tone: "red", problem: "Tell the contractor", name: r.name + " won’t run", facts: r.storeName + " · " + noRunWhy(r),
      button: today && may() ? { label: "Text the contractor", data: { am: "tell", key: r.key }, under: true } : null }));
    /* taken back after the contractor was told: tell them it runs after all */
    SW.groupsOf(w).forEach(g => SW.tellItems(w, g).filter(x => x.kind === "back" && x.days.indexOf(day) >= 0).forEach(x => {
      const r = routes.find(y => y.gid === g.id && y.slotKey === x.key); if (!r) return;
      add({ kind: "tellBack", tone: "red", problem: "Tell the contractor it runs", name: r.name, facts: r.storeName + " · you took back Won’t run", button: today && may() ? { label: "Text the contractor", data: { am: "tellback", key: r.key }, under: true } : null });
    }));
    onRoute.filter(r => r.dd.state === "failed").forEach(r => { const dd = r.dd, nx = nextOf(dd);
      add({ kind: "failed", tone: "red", id: dd.driverId, first: dd.name, problem: "Text didn’t go through", name: dd.name, next: nx, facts: (KIND[dd.failed.kind] || "Text") + " failed · " + t(dd.failed.at), button: callBtn(dd.driverId) }); });
    routes.filter(r => r.comingBack).forEach(r => { const id = r.comingBack.driverId, cover = firstOf(r.driverId);
      add({ kind: "comingBack", tone: "amber", id, first: firstOf(id), problem: "Coming after all", name: firstOf(id), facts: "WORKING at " + t(r.comingBack.at) + " · " + cover + " has " + r.name, button: today && may() ? { label: "Keep " + cover, data: { am: "keep", id } } : callBtn(id) }); });
    const sids = new Set(routes.map(r => r.sid)), pick = storePick();
    SW.offersList(w).filter(x => x.day === day && (x.state === "new" || x.state === "sent") && (!pick || sids.has(x.storeId))).forEach(x => {
      const dd = SW.driverDay(w, x.driverId, day), nx = nextOf(dd);
      add({ kind: "waiting", tone: "amber", id: x.driverId, first: firstOf(x.driverId), problem: "Waiting for an answer", name: firstOf(x.driverId), next: nx, facts: x.routeName + " · " + (x.storeName || storeName(x.storeId)), button: callBtn(x.driverId) });
    });
    onRoute.filter(r => r.dd.state === "noWord").forEach(r => { const dd = r.dd;
      add({ kind: "noWord", tone: "amber", id: dd.driverId, first: dd.name, problem: "No word yet", name: dd.name, next: nextOf(dd), facts: dd.noCheckinAt ? "Alert sent to you " + t(dd.noCheckinAt) : dd.line, button: callBtn(dd.driverId) }); });
    onRoute.filter(r => r.dd.state === "late").forEach(r => { const dd = r.dd;
      add({ kind: "late", tone: "amber", id: dd.driverId, first: dd.name, problem: "Running late", name: dd.name, next: nextOf(dd), facts: "“" + clip(dd.lateText, 40) + "” · " + t(dd.lateAt), button: callBtn(dd.driverId) }); });
    onRoute.filter(r => r.dd.needFuel && !r.dd.fuel.some(f => +f.at >= +r.dd.needFuel.at)).forEach(r => { const dd = r.dd, nf = dd.needFuel, seen = +nf.seenAt;
      const facts = [+nf.amount > 0 && money() ? "About $" + Math.round(+nf.amount) : "", t(nf.at), dd.truckUnit ? "truck " + dd.truckUnit : "", seen ? "seen " + t(seen) : ""].filter(Boolean).join(" · ");
      add({ kind: "needFuel", tone: "grey", id: dd.driverId, first: dd.name, problem: "Needs fuel", name: dd.name, next: seen ? null : nextOf(dd), facts,
        button: seen || !may() ? callBtn(dd.driverId) : { label: "Seen", data: { am: "seen", id: dd.driverId }, aria: "Seen: " + dd.name + " needs fuel" } }); });
    routes.filter(r => r.noRun && r.noRun.told && r.noRun.told.at).forEach(r => add({ kind: "wontRun", tone: "grey", problem: "Won’t run", name: r.name, facts: "Contractor told " + t(r.noRun.told.at),
      button: today && may() && !SW.inPractice() ? { label: "Undo", icon: "undo", data: { am: "undo", key: r.key }, aria: "Undo: " + r.name + " runs after all" } : null }));
    /* one main button on the page: the top row's, when it's the one to act on first */
    if (rows[0] && rows[0].button && ["accident", "noDriver", "tell", "tellBack"].indexOf(rows[0].kind) >= 0) rows[0].button.main = true;
    return rows;
  }
  /* the app's own answer to a text (the helper logs it right after) */
  function replyAfter(log, at) { const e = (log || []).find(x => x.dir === "out" && x.kind === "reply" && +x.at >= at && +x.at - at < 180000 && T(x.body)); return e ? T(e.body) : ""; }
  const NEED_CHIP = { accident: ["red", "accident"], noDriver: ["red", "no driver"], tell: ["red", "to tell the contractor"], tellBack: ["red", "to tell the contractor"], failed: ["red", "text failed"],
    comingBack: ["amber", "coming after all"], waiting: ["amber", "waiting"], noWord: ["amber", "no word"], late: ["amber", "running late"], needFuel: ["grey", "needs fuel"], wontRun: ["grey", "won’t run"] };
  function needRowHtml(x) {
    const html = SW.needRow({ tone: x.tone, problem: x.problem, name: x.name, next: x.next ? x.next.words : "", facts: x.facts, button: x.button, id: x.id || x.kind, search: [x.problem, x.name].join(" ") });
    /* the person's name opens their morning (the row reads first; the button acts) */
    const linked = x.id ? html.replace(`<span class="k-nname">${esc(x.name)}</span>`, () => `<a class="k-nname am-nlink" href="${esc(A.driverHref(x.id, dayOf()))}">${esc(x.name)}</a>`) : html;
    return x.extra ? linked.replace(/(<p class="k-nf">[\s\S]*?<\/p>)/, m => m + x.extra) : linked;
  }
  function needsFold(rows) {
    if (!rows.length) return "";
    const chips = {}; rows.forEach(x => { const c = NEED_CHIP[x.kind]; if (!c) return; const k = c[0] + "|" + c[1]; chips[k] = (chips[k] || 0) + (x.kind === "noDriver" ? x.n : 1); });
    const nexts = rows.filter(x => x.next && x.next.at).sort((a, b) => a.next.at - b.next.at), nx = nexts[0];
    return SW.fold({ id: "morning:needs", title: "Needs you", count: rows.length, countTone: rows.some(x => x.tone === "red") ? "red" : "", countLabel: pl(rows.length, "thing") + " need you",
      chips: Object.keys(chips).map(k => { const [tone, words] = k.split("|"); return { tone, text: chips[k] + " " + words }; }),
      next: nx ? (nx.next.notText ? "Next: " : "Next automatic text: ") + nx.next.sum + ", " + tm(nx.next.at) : "",
      body: rows.map(needRowHtml).join("") });
  }

  /* ---------- Coming up: the next 7 days' routes with no driver, and Won't run still to tell (pictures 01, 04) ---------- */
  function comingRuns(w, from, to, pick) {
    const runs = {}, out = [];
    SW.groupsOf(w).forEach(g => {
      const reg = SW.regulars(w, g);
      for (let d = from; d <= to; d = SW.addDays(d, 1)) {
        if (!SW.runsOn(w, g, d)) continue;
        const p = SW.planFor(w, g, d);
        p.slots.forEach(s => {
          if (pick && s.sid !== pick) return;
          const k = g.id + ":" + s.key;
          if (s.driverId) { delete runs[k]; return; }
          const was = s.awayWas || s.dayoffWas || reg[s.key] || "";
          let r = runs[k];
          if (!r) { r = runs[k] = { k, gid: g.id, key: s.key, sid: s.sid, was, why: s.awayWas ? "time off" : s.dayoffWas ? "day off" : "no driver planned", days: [] }; out.push(r); }
          r.days.push(d);
        });
        p.noRun.forEach(s => { delete runs[g.id + ":" + s.key]; });
      }
    });
    return out;
  }
  const daysText = days => {
    if (days.length === 1) return wd(days[0]);
    const next = days.every((d, i) => !i || SW.addDays(days[i - 1], 1) === d);
    if (next && days.length <= 7) return wd(days[0]) + " – " + wd(days[days.length - 1]);
    if (days.length <= 4) return days.map(wd).join(", ");
    return dayWords(days[0]) + " – " + dayWords(days[days.length - 1]);
  };
  function comingRows(w, day) {
    const from = SW.addDays(day, 1), to = SW.addDays(day, 7), pick = storePick(), rows = [];
    comingRuns(w, from, to, pick).forEach(r => { const nm = SW.routeName(w, r.was, r.sid);
      rows.push({ tone: "amber", problem: "No driver " + daysText(r.days), name: nm, facts: storeName(r.sid) + " · " + r.why,
        button: may() ? { label: "Find a driver", href: "#/schedule?day=" + r.days[0] + "&find=" + encodeURIComponent(r.gid + ":" + r.key), aria: "Find a driver for " + nm } : null, first: r.days[0] }); });
    SW.groupsOf(w).forEach(g => SW.tellItems(w, g).filter(x => x.first > day && x.first <= to && (!pick || x.sid === pick)).forEach(x => {
      const nm = SW.routeName(w, x.was[0] || "", x.sid);
      rows.push({ tone: "red", problem: (x.kind === "back" ? "Runs after all " : "Won’t run ") + daysText(x.days), name: nm, facts: storeName(x.sid) + " · tell the contractor",
        button: may() ? { label: "Tell the contractor", href: "#/schedule?day=" + x.first, aria: "Tell the contractor about " + nm } : null, first: x.first });
    }));
    return rows.sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : 0));
  }
  function comingFold(rows) {
    if (!rows.length) return "";
    const chips = {}; rows.forEach(x => { const k = x.tone + "|" + (x.tone === "red" ? "to tell the contractor" : "no driver"); chips[k] = (chips[k] || 0) + 1; });
    return SW.fold({ id: "morning:coming", title: "Coming up", count: rows.length, chips: Object.keys(chips).map(k => ({ tone: k.split("|")[0], text: chips[k] + " " + k.split("|")[1] })),
      body: rows.map(x => SW.needRow({ tone: x.tone, problem: x.problem, name: x.name, facts: x.facts, button: x.button, search: x.problem + " " + x.name })).join("") });
  }

  /* ---------- the status bar (the owner's rule: red while something needs you, amber while waiting for answers, green when covered) ---------- */
  let lastWs = null, lastAt = 0;
  SW.watch(st => { if (st.ws && st.ws !== lastWs) { lastWs = st.ws; lastAt = SW.now(); } });
  addEventListener("online", () => SW.set({})); addEventListener("offline", () => SW.set({}));
  const onlineNow = () => navigator.onLine !== false;
  function barOf(w, day, routes, needs, eve) {
    const run = routes.filter(r => !r.closed && !r.noRun), total = run.length, covered = run.filter(r => r.driverId).length;
    const inN = run.filter(r => r.driverId && r.dd && r.dd.state === "checkedIn").length, open = run.filter(r => !r.driverId && !r.pending).length;
    const waiting = SW.offersList(w).filter(x => x.day === day && (x.state === "new" || x.state === "sent") && routes.some(r => r.sid === x.storeId));
    const tell = needs.filter(x => x.kind === "tell" || x.kind === "tellBack").length, wont = routes.filter(r => r.noRun).length, acc = needs.filter(x => x.kind === "accident");
    const cov = covered + " of " + total + " covered", wl = wont ? wont + " won’t run" : "", need = open + tell;
    const needWords = pl(need, "route") + (need === 1 ? " needs you" : " need you"), inLine = [noTexts(w) ? cov : inN + " of " + total + " checked in", wl].filter(Boolean).join(" · ");
    let o;
    if (acc.length) o = { tone: "red", title: acc.length === 1 ? acc[0].first + " may have had an accident" : acc.length + " drivers may have had an accident", line: need ? needWords : cov };
    else if (need) o = { tone: "red", title: needWords, line: [cov, wl].filter(Boolean).join(" · ") };
    else if (waiting.length) o = { tone: "amber", title: waiting.length === 1 ? "Waiting for " + firstOf(waiting[0].driverId) : "Waiting for " + waiting.length + " answers", line: wl || cov };
    else if (!total) o = { tone: "grey", title: wont ? "No routes run today" : "No routes today", line: wl || SW.parseYmd(day).toLocaleDateString("en-US", { weekday: "long" }) };
    else if (eve && eve.okd && !eve.wait.length && !eve.items.length) o = { tone: "green", title: eve.applied ? "Today is in the tracker" : "Today is OK’d", line: inLine };
    else o = { tone: "green", title: eve && !eve.items.length ? (total === 1 ? "The route looks right" : "All " + total + " routes look right") : (total === 1 ? "The route is covered" : "All " + total + " routes covered"), line: inLine };
    if (day === todayOf()) { if (onlineNow()) o.live = tm(SW.now()); else o.line = [o.line, "No connection, showing " + tm(lastAt || SW.now())].filter(Boolean).join(" · "); }
    return SW.statusBar(Object.assign({ id: "amBar" }, o));
  }

  /* ---------- the evening: put today in the tracker (picture 09) ---------- */
  function eveningOf(w, day, routes) {
    const S = SW.textingSettings(w), today = todayOf(), eve = SW.mins(S.eveningAt);
    if (!(day < today || (day === today && eve != null && SW.minsAt(SW.now(), tzOf()) >= eve))) return null;
    const ids = new Set(routes.map(r => r.driverId || r.outBy).filter(Boolean)), pick = storePick(), mine = D => !pick || ids.has(D.driverId);
    const src = SW.textSrc(w), days = Object.keys(src.textdays).map(k => src.textdays[k]).filter(D => D && D.day === day && (D.firstAt || D.notWorking) && mine(D));
    if (!days.length) return null;
    const wait = days.filter(D => D.status !== "ok"), okd = days.filter(D => D.status === "ok");
    const items = SW.actionItems(w, { day }).filter(x => (x.tone === "red" || x.tone === "amber") && (!pick || ids.has(x.driverId)));
    const at = Math.max(0, ...okd.map(D => +D.okAt || 0)), applied = okd.length && okd.every(D => +D.applied) ? Math.max(...okd.map(D => +D.applied)) : 0;
    return { wait, okd: okd.length, items, at, applied, ids: pick ? [...ids] : null, byText: !!(S.ownerPhone && (S.live || SW.inPractice())) };
  }
  function eveningCard(day, e) {
    if (!e) return "";
    if (e.items.length) {
      const kinds = {}; e.items.forEach(x => { const k = String(x.label || "").toLowerCase(); kinds[k] = (kinds[k] || 0) + 1; });
      const words = Object.keys(kinds).map(k => kinds[k] + " " + k).join(", ");
      return `<section class="card am-eve" aria-labelledby="amEveT"><h2 id="amEveT">Look at today first</h2><p class="am-el">${esc(pl(e.items.length, "thing") + " to look at: " + words + ".")}</p>
<a class="btn primary am-eb" href="${esc(typeof SW.moreView === "function" ? "#/more/today?day=" + day : "#/more/review?day=" + day)}">${I("check")}<span>Review today</span></a></section>`;
    }
    if (e.wait.length) return `<section class="card am-eve" aria-labelledby="amEveT"><h2 id="amEveT">Put today in the tracker</h2><p class="am-el">Miles, trucks, routes and fuel all came in by text.</p>
${mayOk() ? `<button class="btn primary am-eb" type="button" data-am="ok">${I("check")}<span>OK today</span></button>${e.byText ? `<p class="am-eo">Or reply OK to the evening text.</p>` : ""}` : `<p class="am-eo">${esc(SW.blockedWhy("approve"))}</p>`}</section>`;
    return `<section class="card am-eve" aria-labelledby="amEveT"><h2 id="amEveT">${e.applied ? "Today is in the tracker" : "Today is OK’d"}</h2><p class="am-el">${esc(e.applied ? "Put in at " + tm(e.applied) + "." : "OK’d at " + tm(e.at) + ". The tracker puts it in the next time it opens.")}</p></section>`;
  }

  /* ---------- the board (pictures 01, 03, 04, 05, 08, 09) ---------- */
  function topOf(w, day, extra) {
    const pick = storePick(), words = pick ? storeTitle(pick) : "All stores", n = SW.actionCount && w.status === "ready" ? SW.actionCount(w) : 0;
    return Object.assign({ title: "Morning", sub: dayWords(day) + " · " + words,
      subHtml: `<button class="sub-btn am-pick am-day" type="button" data-am="day" aria-haspopup="dialog" aria-label="${esc("Showing " + dayWords(day) + ". Pick a day")}"><span>${esc(dayWords(day))}</span></button> · <button class="sub-btn am-pick" type="button" data-am="stores" aria-haspopup="dialog" aria-label="${esc("Showing " + words + ". Pick a store")}"><span>${esc(words)}</span>${I("down")}</button>`,
      tile: { href: "#/inbox", icon: "bell", label: n ? "Action items: " + pl(n, "text") + " need you" : "Action items: nothing to do" } }, extra || {});
  }
  const frame = (top, body, action) => SW.frame({ active: "morning", top, body: practiceBand() + body, action });
  const loadingBody = words => `${SW.statusBar({ id: "amBar", tone: "grey", title: words, line: "This takes a moment" })}<div class="card am-wait" role="status" aria-busy="true"><div class="spinner"></div></div>`;
  const failBody = (title, line) => `${SW.statusBar({ id: "amBar", tone: "grey", title, line: "Nothing was changed", icon: "alert" })}<div class="card am-fail"><p>${esc(line)}</p><button class="btn second h48" type="button" data-act="retry">${I("refresh")}<span>Try again</span></button></div>`;
  function pageBoard() {
    const w = W(), day = dayOf(), top = topOf(w, day);
    if (!SW.groupsOf(w).length) return frame(top, `${SW.statusBar({ id: "amBar", tone: "grey", title: "No stores in Dispatch yet", line: "Set up your stores and drivers first" })}<div class="card am-fail"><p>Morning shows your routes once your stores are set up.</p>${SW.role() === "owner" ? `<a class="btn second h48" href="#/groups/new">Set up your stores</a>` : `<p>The owner sets up the stores.</p>`}</div>`);
    if (w.dayfail) return frame(top, failBody("This morning couldn’t load", "Check the internet connection, then try again."));
    if (!w.dayready || !SW.textReady(w)) {
      const tf = Object.keys(w.tfail || {}).length || (w.xfail || {}).textdays || (w.xfail || {}).textlog;
      return frame(top, tf ? failBody("The texts couldn’t load", "Morning can’t say who checked in until they load.") : loadingBody("Getting this morning’s texts"));
    }
    const routes = routesFor(w, day), needs = needsOf(w, day, routes), coming = day >= todayOf() ? comingRows(w, day) : [], eve = eveningOf(w, day, routes);
    const pick = storePick(), stores = (pick ? [pick] : boardStores(w)).filter(sid => routes.some(r => r.sid === sid));
    let firstOpen = true;
    const storeBoxes = stores.map(sid => {
      const rs = routes.filter(r => r.sid === sid).sort((a, b) => a.i - b.i), hot = rs.some(r => r.look.tone === "red" || r.look.tone === "amber");
      const open = hot && firstOpen; if (open) firstOpen = false;
      return SW.fold({ id: "morning:store:" + sid, title: storeTitle(sid), count: rs.length, countLabel: pl(rs.length, "route"), open: open || !!pick, chips: chipsOf(rs.map(r => r.look)), search: storeTitle(sid),
        body: rs.map(r => routeRow(r, day)).join("") });
    }).join("");
    const empty = !routes.length ? `<div class="card am-fail"><p>${esc(pick ? storeName(pick) + " has no routes " + (day === todayOf() ? "today" : dayWords(day)) + "." : "No routes run " + (day === todayOf() ? "today" : dayWords(day)) + ".")}</p></div>` : "";
    const body = barOf(w, day, routes, needs, eve) + (may() ? "" : SW.viewOnly("morning")) + (noTexts(w) ? noTextsBox() : "") + needsFold(needs) + comingFold(coming) + eveningCard(day, eve)
      + (stores.length ? `<h2 class="am-sec">Routes</h2>${storeBoxes}` : empty);
    return frame(top, body);
  }
  function routeRow(r, day) {
    const x = r.look, id = r.driverId || r.outBy || r.regularId;
    const inner = `<span class="am-rtx"><span class="am-rn">${esc(r.name)}</span><span class="am-rl">${esc(x.line)}</span></span><span class="am-pill ${esc(x.tone)}">${esc(x.pill)}</span>${I("right", "am-go")}`;
    return id ? `<a class="am-route" href="${esc(A.driverHref(id, day))}" data-search="${esc(r.name + " " + nameOf(id))}" aria-label="${esc(r.name + ", " + x.pill + ". " + x.line)}">${inner}</a>`
      : `<div class="am-route" data-search="${esc(r.name)}">${inner}</div>`;
  }

  /* ---------- practice: a band that stays on every Morning page while it runs ---------- */
  function practiceBand() {
    if (!SW.inPractice()) return "";
    const w = W(), day = SW.practice.day || todayOf(), pend = SW.offersList(w).filter(x => x.day === day && (x.state === "new" || x.state === "sent"));
    return `<div class="am-prac" role="note"><p class="am-pt"><b>Practice</b> · Nobody gets a text and nothing is saved.</p>
${pend.map(x => `<div class="am-po"><p>${esc(firstOf(x.driverId) + " was offered " + x.routeName + ".")}</p><div class="am-pbs"><button class="btn second k-sm" type="button" data-am="ptake" data-id="${esc(x.id)}">${esc(firstOf(x.driverId))} texts TAKE</button><button class="btn second k-sm" type="button" data-am="pno" data-id="${esc(x.id)}">${esc(firstOf(x.driverId))} texts NO</button></div></div>`).join("")}
<button class="btn second k-sm am-pend" type="button" data-am="pend">End practice</button></div>`;
  }

  /* ---------- one driver's morning (pictures 10–19) ---------- */
  function routeOf(w, id, day) {
    const rs = SW.routesOn(w, day).map(pracRoute);
    return rs.find(r => r.driverId === id) || rs.find(r => r.outBy === id || (r.cover && r.cover.forId === id) || (!r.driverId && r.regularId === id)) || null;
  }
  function subOf(w, dd, r) {
    const sid = (r && r.sid) || dd.storeId, tk = dd.truckUnit ? "truck " + dd.truckUnit : dd.texting && dd.texting.ask && dd.works ? "truck at check-in" : "";
    return [sid ? storeName(sid) : "", sid ? storeNum(sid) : "", tk].filter(Boolean).join(" · ");
  }
  const NOT_WORKING = /\bNOT\s*WORKING\b|\bOFF\s*TODAY\b|CAN['’]?T\s*MAKE\s*IT|CALLING\s*OUT|\bCALL\s*OUT\b|\bSICK\b/i;
  /* what happened, from the records (oldest first) */
  function eventsOf(w, dd, r, day) {
    const id = dd.driverId, f = dd.name, tz = dd.tz, S = SW.textingSettings(w), src = SW.textSrc(w), out = [];
    const add = (type, at, icon, t1, t2) => out.push({ type, at: +at || 0, icon, t1, t2: t2 || "" });
    const rn = (r && r.name) || (dd.role && dd.role.route) || SW.routeName(w, id, dd.storeId);
    const coverId = r && r.driverId && r.driverId !== id ? r.driverId : (dd.coverBy || "");
    (dd.log || []).forEach(e => {
      const b = T(e.body);
      if (e.dir === "out") {
        if (e.kind === "morning") add("morning", e.at, "chat", dd.manual && dd.sendNow && Math.abs(+dd.sendNow.doneAt - e.at) < 120000 ? "Morning text sent by you" : "Morning text sent", "Asked for a picture of the mileage");
        else if (e.kind === "reminder") add("reminder", e.at, "chat", "Reminder sent", /truck/i.test(b) ? "Asked again which truck" : /SCREENSHOT|NUMBER/.test(b) ? "Asked again for the route screenshots" : "Asked again for the mileage picture");
        else if (e.kind === "fail") add("fail", e.at, "chat", (dd.failed && Math.abs(dd.failed.at - e.at) < 10000 ? (KIND[dd.failed.kind] || "Text") : "A text") + " didn’t go through", "It never reached " + f + "’s phone");
        else if (e.kind === "capped") add("capped", e.at, "chat", "A text couldn’t go", f + " got " + S.limit + " texts today");
        else if (e.kind === "reply" && b) add("reply", e.at, "chat", "The app replied", "“" + clip(b) + "”");
        return;
      }
      if (/^\s*WORKING\s*$/i.test(b)) add("working", e.at, "chat", f + " texted WORKING", coverId ? firstOf(coverId) + " already has " + rn : "Back on " + rn);
      else if (NOT_WORKING.test(b) && (dd.notWorkingAt || dd.comingBackAt || coverId)) add("notWorking", e.at, "chat", f + " texted " + (/NOT\s*WORKING/i.test(b) ? "NOT WORKING" : "“" + clip(b, 60) + "”"), coverId || dd.comingBackAt ? rn + " had no driver" : rn + " has no driver now");
      else if (dd.lateAt && Math.abs(+e.at - dd.lateAt) < 120000) add("late", e.at, "chat", f + ": “" + clip(b, 60) + "”", dd.inAt ? "" : "Reminders wait until " + tm(dd.lateAt + S.lateWaitMin * 60000, tz));
      else if (dd.accident && Math.abs(+e.at - +dd.accident.at) < 120000) add("accident", e.at, "chat", f + ": “" + clip(b, 60) + "”", "Maybe an accident");
    });
    /* the NOT WORKING without its text (marked by hand, or the text isn't here), and texts the app sent you about them */
    if (dd.notWorkingAt && !out.some(x => x.type === "notWorking")) add("notWorking", dd.notWorkingAt, dd.notWorkingBy === "hand" ? "x" : "chat", dd.notWorkingBy === "hand" ? "You marked " + f + " not coming" : f + " texted NOT WORKING", coverId ? rn + " had no driver" : rn + " has no driver now");
    alertsFor(w, dd).forEach(a => add("alert", a.at, "bell", "Alert to you", "“" + clip(a.body) + "”"));
    if (+dd.noCheckinAt) add("alert", dd.noCheckinAt, "bell", "Alert to you", "“No check-in from " + f + " yet. Texted at " + tm(dd.morningAt, tz) + (dd.reminderAt ? " and " + tm(dd.reminderAt, tz) : "") + ".”");
    /* the route offers: about their route (to cover it), and to them */
    SW.offersList(w).filter(x => x.day === day && (x.forDriverId === id || x.driverId === id)).forEach(x => {
      const mine = x.driverId === id, to = firstOf(x.driverId), at = +x.replyAt || +x.at;
      if (x.state === "new" || x.state === "sent") add("offer", x.at, "chat", mine ? "Route offer to " + f : "Offered to " + to, x.routeName + " · ends " + tm(x.expiresAt, tz));
      else if (x.state === "taken") add("take", at, "check", to + " replied TAKE", to + " is driving " + x.routeName);
      else if (x.state === "declined") add("declined", at, "x", to + " said NO", x.routeName + " still needs a driver");
      else if (x.state === "expired") add("expired", +x.expiresAt || at, "clock", "No answer from " + to, "The offer for " + x.routeName + " ended");
      else if (x.state === "covered") add("covered", at, "chat", to + " answered after it was covered", "Told it’s covered already");
    });
    const X = dd.doc || {};
    if (X.hand && +X.hand.at) add("hand", X.hand.at, "pencil", "You entered the check-in by hand", [tm(X.hand.time, tz), X.hand.unit ? "truck " + X.hand.unit : "", pl(+X.hand.routes || 1, "route")].join(" · "));
    if (X.back && +X.back.at) add("back", X.back.at, X.back.decision === "keep" ? "check" : "undo", X.back.decision === "keep" ? "You kept " + firstOf(X.back.coverId) : "You gave " + rn + " back",
      X.back.decision === "keep" ? firstOf(X.back.coverId) + " drives " + rn + " today" + ((SW.decisionOf(X.back, src) || {}).failed ? " · couldn’t text " + firstOf(id) + ": " + SW.decisionOf(X.back, src).failed : "")
        : X.back.how === "call" ? "You call " + firstOf(X.back.coverId) : SW.giveBackTold(X.back, src) ? firstOf(X.back.coverId) + " was texted"
        : (SW.decisionOf(X.back, src) || {}).failed ? "Couldn’t text " + firstOf(X.back.coverId) + ": " + SW.decisionOf(X.back, src).failed + ". Call " + firstOf(X.back.coverId) : "Texting " + firstOf(X.back.coverId));
    if (r && r.noRun) { const x = r.noRun; add("wontRun", x.at, "x", "Won’t run", rn + " comes off today"); if (x.told && x.told.at) add("told", x.told.at, "check", "Contractor told", "You texted them"); }
    const sn = dd.sendNow; if (sn && sn.failed) add("sendNow", +sn.failedAt || +sn.at, "x", "Your morning text didn’t go", SW.failedWhy(sn) || "Try again or call");
    return out.sort((a, b) => a.at - b.at || ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
  }
  const ORDER = ["morning", "notWorking", "accident", "late", "reply", "alert", "offer", "take", "declined", "expired", "covered", "working", "reminder", "fail", "hand", "back", "wontRun", "told", "sendNow", "capped"];
  /* the texts the app sent you about this driver that day (the helper logs them to your phone, starting with their name) */
  function alertsFor(w, dd) {
    const S = SW.textingSettings(w), own = SW.e164(S.ownerPhone), L = SW.textSrc(w).textlog || {}, f = dd.name.toLowerCase(), out = [];
    Object.keys(L).forEach(k => { const e = L[k]; if (!e || e.dir !== "out" || !T(e.body) || SW.dayAt(+e.at, dd.tz) !== dd.day) return;
      const toOwner = (own && SW.e164(e.phone) === own) || /^(owner|notworking|nocheckin|accident|alert)$/.test(e.kind || "");
      if (!toOwner || (e.driverId && e.driverId !== dd.driverId)) return;
      if (!e.driverId && T(e.body).toLowerCase().indexOf(f) !== 0) return;
      if (/^no check-in from/i.test(T(e.body))) return;   /* (said from the day itself) */
      out.push({ at: +e.at, body: T(e.body) }); });
    return out;
  }
  /* "now", and the next things the app does on its own (dashed) */
  function nowAndNext(w, dd, r, day) {
    const S = SW.textingSettings(w), now = SW.now(), f = dd.name, tz = dd.tz, list = [];
    if (day !== todayOf()) return list;
    const NOW = { noWord: "No answer yet", late: "Not checked in yet", failed: "No word yet", texted: "No answer yet", comingBack: "You decide who drives" };
    if (NOW[dd.state]) list.push({ type: "now", at: now, icon: "clock", t1: NOW[dd.state], t2: "Now" });
    (dd.upcoming || []).filter(u => u.at >= now).forEach(u => {
      if (u.kind === "morning") list.push({ type: "next", at: u.at, icon: "chat", t1: "Next: morning text", t2: "Asks for a picture of the mileage" });
      else if (u.kind === "reminder") list.push(dd.state === "failed" ? { type: "next", at: u.at, icon: "chat", t1: "Next: tries again", t2: "The reminder, " + S.remindMin + " minutes after the first text" }
        : dd.lateAt ? { type: "next", at: u.at, icon: "chat", t1: "Next: one reminder to " + f, t2: u.line } : { type: "next", at: u.at, icon: "chat", t1: "Next: reminder to " + f, t2: u.line });
      else if (u.kind === "alert") list.push({ type: "next", at: u.at, icon: "bell", t1: "Next: alert to you", t2: dd.reminderAt && !dd.lateAt && dd.state !== "failed" ? "“No check-in from " + f + " yet. Texted at " + tm(dd.morningAt, tz) + " and " + tm(dd.reminderAt, tz) + ".”" : "If " + f + " still hasn’t checked in" });
      else if (u.kind === "fuelReminder") list.push({ type: "next", at: u.at, icon: "bell", t1: "Next: fuel reminder to you", t2: "Unless you tap Seen" });
      else if (u.kind === "offerEnds") list.push({ type: "next", at: u.at, icon: "clock", t1: "Next: the offer ends", t2: u.line });
    });
    /* their route has no driver yet: its start is the deadline (picture 10) */
    if (r && !r.driverId && !r.noRun && r.startMs && r.startMs > now && (dd.state === "notWorking" || dd.state === "timeOff" || dd.state === "off")) list.push({ type: "next", at: r.startMs, icon: "clock", t1: "Next: " + r.name + " starts", t2: r.pending ? "Waiting for " + firstOf(r.pending.driverId) + "’s answer" : "Find a driver before then" });
    return list.sort((a, b) => a.at - b.at);
  }
  function timelineHtml(w, dd, r, day, types) {
    const past = eventsOf(w, dd, r, day).filter(e => !types || types.indexOf(e.type) >= 0), all = past.concat(nowAndNext(w, dd, r, day));
    const rows = all.map(e => `<li class="am-ev${e.type === "next" ? " next" : e.type === "now" ? " now" : ""}"><span class="am-et">${esc(tm(e.at, dd.tz))}</span><span class="am-ei" aria-hidden="true">${I(e.icon)}</span><div class="am-ex"><p class="am-e1">${esc(e.t1)}</p>${e.t2 ? `<p class="am-e2">${esc(e.t2)}</p>` : ""}</div></li>`).join("");
    return `<section class="card am-card" aria-labelledby="amWh"><div class="am-ch"><h2 id="amWh">What happened</h2><a class="am-link" href="#/inbox/${esc(encodeURIComponent(dd.driverId))}">View texts</a></div>
${rows ? `<ol class="am-tl">${rows}</ol>` : `<p class="am-none">No texts yet today.</p>`}</section>`;
  }
  /* the texts that day, as a conversation (picture 18) */
  function textsHtml(w, dd) {
    const tz = dd.tz, X = dd.doc || {}, shots = (X.shots && X.shots.files) || [];
    let shotN = 0;
    const bubbles = (dd.log || []).filter(e => e.dir === "in" || (e.dir === "out" && e.kind !== "fail" && e.kind !== "capped" && T(e.body))).map(e => {
      if (e.dir === "out") return `<div class="am-msg out"><p class="am-bub">${esc(T(e.body))}</p><p class="am-mt">${esc(tm(e.at, tz) + " · " + (dd.manual && e.kind === "morning" ? "By you" : "Automatic"))}</p></div>`;
      const n = Math.max(0, +e.pics || 0), b = T(e.body);
      const isOdo = n && dd.odo && Math.abs(+dd.odo.at - e.at) < 60000, rc = n && dd.fuel.some(f => Math.abs(+f.at - e.at) < 60000);
      const tiles = []; for (let i = 0; i < n; i++) { const word = isOdo && i === 0 ? "Mileage picture" : rc ? "Receipt" : shots.length ? "Screenshot " + (++shotN) : "Picture"; tiles.push(`<span class="am-pic">${I("image")}<span>${esc(word)}</span></span>`); }
      return `<div class="am-msg in">${tiles.length ? `<div class="am-pics">${tiles.join("")}</div>` : ""}${b ? `<p class="am-bub">${esc(b)}</p>` : ""}<p class="am-mt">${esc(tm(e.at, tz))}</p></div>`;
    }).join("");
    return `<section class="card am-card am-texts" aria-labelledby="amTx"><div class="am-ch"><h2 id="amTx">${esc(dd.name)}’s texts</h2><a class="am-link" href="#/inbox/${esc(encodeURIComponent(dd.driverId))}">View texts</a></div>
${bubbles ? `<div class="am-conv">${bubbles}</div>` : `<p class="am-none">No texts yet today.</p>`}</section>`;
  }
  function todayHtml(w, dd) {
    const X = dd.doc || {}, nf = dd.needFuel, fuel = dd.fuel || [], odo = dd.odo;
    const mileage = odo ? Math.round(+odo.v).toLocaleString("en-US") + (odo.fixed ? " · you changed it " + tm(odo.fixed.at, dd.tz) : odo.typed ? " · typed by " + dd.name : odo.fid ? " · read from the picture" : "") : (dd.unread || []).length ? "Picture couldn’t be read" : "Not sent yet";
    const fuelW = fuel.length ? (money() ? fuel.map(f => SW.money(+f.total || 0)).join(" · ") + " · receipt" : pl(fuel.length, "receipt")) : nf ? "Needs fuel" + (+nf.amount > 0 && money() ? ", about $" + Math.round(+nf.amount) : "") : X.fuelNo ? "Not needed" : "Not asked yet";
    const row = (k, v) => `<div class="am-kv"><span class="am-k">${esc(k)}</span><span class="am-v">${esc(v)}</span></div>`;
    return `<section class="card am-card am-today" aria-labelledby="amTd"><div class="am-ch am-chl"><h2 id="amTd">Today</h2></div>${row("Mileage", mileage)}${row("Truck", dd.truckUnit || (dd.texting.ask ? "Not sent yet" : "Not known"))}${row("Routes", dd.routes != null ? String(dd.routes) : "Not sent yet")}${row("Fuel", fuelW)}</section>`;
  }
  const optBtn = (icon, label, o) => `<${o.href ? `a href="${esc(o.href)}"` : `button type="button"`} class="btn second am-ob"${o.am ? ` data-am="${esc(o.am)}"` : ""}${o.id ? ` data-id="${esc(o.id)}"` : ""}${o.key ? ` data-key="${esc(o.key)}"` : ""}${o.out ? ` data-am-out="${esc(o.out)}"` : ""}${o.dis ? " disabled" : ""}>${I(icon)}<span>${esc(label)}</span></${o.href ? "a" : "button"}>`;
  const optionsCard = list => (list.filter(Boolean).length ? `<section class="card am-card am-opts" aria-labelledby="amOo"><h2 id="amOo" class="am-ct">Other options</h2>${list.filter(Boolean).join("")}</section>` : "");
  const mainBtn = (icon, label, o) => `<div class="am-abar">${o.href ? `<a class="btn primary" href="${esc(o.href)}"${o.out ? ` data-am-out="${esc(o.out)}"` : ""}${o.id ? ` data-id="${esc(o.id)}"` : ""}>` : `<button class="btn primary" type="button" data-am="${esc(o.am)}"${o.id ? ` data-id="${esc(o.id)}"` : ""}${o.key ? ` data-key="${esc(o.key)}"` : ""}${may() ? "" : " disabled"}>`}${icon ? I(icon) : ""}<span>${esc(label)}</span></${o.href ? "a" : "button"}></div>`;
  function pageDriver(id) {
    const w = W(), day = dayOf(), d = drv(id), back = "morning" + dq(day);
    if (!d) return frame({ title: "Driver", sub: "Not in the tracker", back }, SW.statusBar({ tone: "grey", title: "This driver isn’t here", line: "They may have been removed in the tracker" }));
    const base = { title: T(d.name) || "A driver", back, tile: telOf(id) ? { href: telOf(id), icon: "phone", label: "Call " + firstOf(id) } : null };
    if (w.dayfail) return frame(Object.assign({ sub: "" }, base), failBody("This morning couldn’t load", "Check the internet connection, then try again."));
    if (!w.dayready || !SW.textReady(w)) return frame(Object.assign({ sub: "" }, base), loadingBody("Getting " + firstOf(id) + "’s texts"));
    const dd = SW.driverDay(w, id, day), r = routeOf(w, id, day), f = dd.name, t = ms => tm(ms, dd.tz);
    const top = Object.assign({ sub: subOf(w, dd, r) }, base);
    const rn = (r && r.name) || (dd.role && dd.role.route) || SW.routeName(w, id, dd.storeId);
    const tel = telOf(id), today = day === todayOf();
    let bar, main = "";
    const cards = [], opts = [];
    const callMain = () => (tel ? mainBtn("phone", "Call " + f, { href: tel, out: "call", id }) : "");
    const here = () => optBtn("check", f + " is here", { am: "here", id, dis: !may() }), notComing = () => optBtn("x", f + " isn’t coming", { am: "notComing", id, dis: !may() });
    switch (dd.state) {
      case "accident":
        bar = { tone: "red", title: "May have had an accident", line: "Texted “" + clip(dd.accident.text, 50) + "” · " + t(dd.accident.at) };
        cards.push(timelineHtml(w, dd, r, day)); main = callMain(); if (today && r && r.driverId === id) opts.push(notComing()); break;
      case "notWorking": {
        const open = r && !r.driverId && !r.noRun;
        bar = { tone: "red", title: "Not working today", line: (dd.notWorkingBy === "hand" ? "Marked not coming " : "Texted ") + t(dd.notWorkingAt) + (r && r.driverId && r.driverId !== id ? " · " + firstOf(r.driverId) + " drives " + rn : r && r.noRun ? " · " + rn + " won’t run" : r && r.pending ? " · waiting for " + firstOf(r.pending.driverId) + "’s answer" : open ? " · the route has no driver" : "") };
        cards.push(timelineHtml(w, dd, r, day, ["notWorking", "reply", "alert", "offer", "take", "declined", "expired", "wontRun", "told", "morning"]));
        if (open && today && !r.pending) { main = mainBtn("", "Find a driver for " + rn, { am: "find", key: r.key }); opts.push(optBtn("chat", "Won’t run · Text the contractor", { am: "tell", key: r.key, dis: !may() })); }
        else if (open && today && r.pending) { const p = telOf(r.pending.driverId); if (p) main = mainBtn("phone", "Call " + firstOf(r.pending.driverId), { href: p, out: "call", id: r.pending.driverId }); opts.push(optBtn("chat", "Won’t run · Text the contractor", { am: "tell", key: r.key, dis: !may() })); }
        break; }
      case "comingBack": {
        const cover = dd.coverBy, cf = firstOf(cover), cdd = SW.driverDay(w, cover, day), take = SW.offersList(w).filter(x => x.day === day && x.forDriverId === id && x.state === "taken").sort((a, b) => (+a.replyAt || 0) - (+b.replyAt || 0))[0];
        bar = { tone: "amber", title: "Coming after all", line: "WORKING at " + t(dd.comingBackAt) + " · " + cf + " has the route", icon: "warn" };
        cards.push(timelineHtml(w, dd, r, day, ["notWorking", "take", "working", "offer"]));
        cards.push(`<section class="card am-card am-rt" aria-labelledby="amRt"><h2 id="amRt" class="am-ct">${esc(rn)} today</h2><p class="am-rtl"><b>${esc(cf)} is driving it.</b> ${esc(take ? cf + " said yes first, at " + t(+take.replyAt || +take.at) + (cdd.inAt ? ", and checked in at " + t(cdd.inAt) : "") + "." : cdd.inAt ? cf + " checked in at " + t(cdd.inAt) + "." : "")}</p>
${today && may() ? optBtn("undo", "Give it back to " + f, { am: "give", id }) : ""}</section>`);
        if (today && may()) main = mainBtn("", "Keep " + cf, { am: "keep", id }); break; }
      case "checkedIn":
        bar = { tone: "green", title: "Checked in " + t(dd.inAt), line: [dd.truckUnit ? "Truck " + dd.truckUnit : "", dd.routes != null ? pl(dd.routes, "route") : "", dd.hand ? "entered by you" : ""].filter(Boolean).join(" · ") || "Mileage picture in" };
        cards.push(todayHtml(w, dd), textsHtml(w, dd));
        if (dd.status !== "ok" && may()) cards.push(`<section class="card am-card am-note"><p><b>Fix</b> changes the mileage, truck or routes before tonight’s OK. A fix can be undone.</p></section>`);
        main = may() ? `<div class="am-abar btn-row am-two"><button class="btn second" type="button" data-am="fix" data-id="${esc(id)}">${I("pencil")}<span>Fix</span></button><a class="btn primary" href="#/inbox/${esc(encodeURIComponent(id))}">${I("chat")}<span>View texts</span></a></div>`
          : `<div class="am-abar"><a class="btn primary" href="#/inbox/${esc(encodeURIComponent(id))}">${I("chat")}<span>View texts</span></a></div>`;
        break;
      case "failed":
        bar = { tone: "red", title: "Text didn’t go through", line: (KIND[dd.failed.kind] || "Text") + " at " + t(dd.failed.at) };
        cards.push(timelineHtml(w, dd, r, day, ["morning", "fail", "reminder", "sendNow", "hand"])); main = callMain();
        if (today) opts.push(optBtn("chat", "Text from my phone", { href: smsOf(d.phone), out: "sms", id }), optBtn("nav", "Try again", { am: "retry", id, dis: !may() }));
        break;
      case "late":
        bar = { tone: "amber", title: "Running late", line: "Said “" + clip(dd.lateText, 40) + "” at " + t(dd.lateAt) + (r && r.start ? " · route starts " + hmShort(r.start) : "") };
        cards.push(timelineHtml(w, dd, r, day, ["morning", "late", "reminder", "alert"])); main = callMain(); break;
      case "noWord":
        bar = { tone: "amber", title: "No word yet", line: dd.line + (dd.noCheckinAt ? " · alert sent " + t(dd.noCheckinAt) : "") };
        cards.push(timelineHtml(w, dd, r, day, ["morning", "reminder", "alert", "sendNow", "fail"])); main = callMain();
        if (today) opts.push(optBtn("nav", "Send the check-in again", { am: "again", id, dis: !may() }), here(), notComing());
        break;
      case "texted":
        bar = { tone: "grey", title: "Texted " + t(dd.morningAt) + (dd.manual ? ", by you" : ""), line: "Waiting for the mileage picture" };
        cards.push(timelineHtml(w, dd, r, day, ["morning", "reminder", "sendNow"])); if (today) opts.push(here(), notComing()); break;
      case "scheduled": {
        const sn = dd.sendNow && !dd.sendNow.doneAt && !dd.sendNow.failed, at = dd.texting.time;
        bar = sn ? { tone: "grey", title: "Sending the morning text", line: "You asked at " + t(dd.sendNow.at) } : { tone: "grey", title: "Works today", line: at ? "Morning text goes at " + SW.clock(at) : "No morning text time set" };
        cards.push(timelineHtml(w, dd, r, day, ["sendNow"]));
        if (today && !sn) opts.push(optBtn("chat", "Send morning text now", { am: "sendNow", id, dis: !may() }), notComing());
        break; }
      case "covered":
        bar = { tone: "grey", title: "Not driving today", line: firstOf(dd.coverBy) + " drives " + rn };
        cards.push(timelineHtml(w, dd, r, day, ["notWorking", "take", "working", "back", "offer"])); break;
      case "backup": {
        const pend = SW.offersList(w).filter(x => x.driverId === id && x.day === day && (x.state === "new" || x.state === "sent")).pop();
        bar = pend ? { tone: "amber", title: "Waiting for " + f + "’s answer", line: pend.routeName + " · offer ends " + t(pend.expiresAt) } : { tone: "grey", title: "Backup today", line: dd.line };
        cards.push(timelineHtml(w, dd, r, day)); if (pend) main = callMain(); break; }
      default: {
        const L = SW.DRIVER_LOOK[dd.state] || ["grey", dd.label];
        bar = { tone: L[0] === "violet" ? "grey" : L[0], title: dd.label, line: dd.line || "" };
        cards.push(timelineHtml(w, dd, r, day));
        if (["notSignedUp", "textsOff", "noPhone", "optedOut"].indexOf(dd.state) >= 0) { main = callMain(); if (today && dd.works) opts.push(here(), notComing()); }
      }
    }
    /* without "Run morning dispatch" it is a view: calls and texts from your own phone stay, nothing that changes the day (never a dead button) */
    const view = !may(), keep = view ? opts.filter(o => o.indexOf("<a ") === 0) : opts;
    if (view && main && main.indexOf("href=") < 0) main = "";
    return frame(top, SW.statusBar(Object.assign({ id: "amBar" }, bar)) + (view ? SW.viewOnly("morning") : "") + (noTexts(w) ? noTextsBox() : "") + cards.join("") + optionsCard(keep), main);
  }

  /* ---------- windows ---------- */
  const sheetBody = () => document.querySelector("#sheet .shb"), sheetActs = () => document.querySelector("#sheet .sha");
  const refresh = (body, acts) => { const b = sheetBody(), a = sheetActs(); if (b && body != null) b.innerHTML = body; if (a && acts != null) a.innerHTML = acts; };
  const notice = (tone, icon, t1, t2) => `<div class="am-nt ${esc(tone)}" role="note">${I(icon)}<div><p class="am-n1">${esc(t1)}</p>${t2 ? `<p class="am-n2">${esc(t2)}</p>` : ""}</div></div>`;
  const gets = (label, text) => `<div class="am-gets"><p class="am-gl">${esc(label)}</p><p class="am-gt">${esc(text)}</p></div>`;
  const errBox = msg => (msg ? `<div class="am-err" role="alert">${I("alert")}<p>${esc(msg)}</p></div>` : "");
  const WHY = { unavailable: "No connection. Nothing was sent: try again.", "deadline-exceeded": "The connection is slow. Nothing was sent: try again.", "permission-denied": "This account can’t do that.",
    stale: "That changed on another phone. Look again, then try again.", "signed-out": "You’re signed out. Sign in, then try again." };
  const whyOf = err => (err && err.code === "blocked" && err.why) || (err && WHY[err.code]) || "That didn’t go through. Try again.";
  const blockIfNot = () => { if (may()) return false; SW.toast(SW.blockedWhy("morning")); return true; };
  /* a button that does something answers where it was tapped, then the window closes */
  function done(btn, words, then) { K().busy(btn, false); K().answer(btn, words); setTimeout(() => { SW.sheet.close(true); if (then) then(); }, 650); }
  /* (joined, Dec 20) the Action item a driver's window was opened from (the bubble, the Inbox): marked done once that window saves */
  let FROM = null, fromNext = null;
  function markFrom(id, acts) {
    const f = FROM; if (!f || f.item.driverId !== id || acts.indexOf(f.act) < 0) return;
    FROM = null; SW.markDone(W(), f.item, f.where, f.act).catch(err => SW.fail("mark the item done", err));
  }
  function failed(btn, err, where) { K().busy(btn, false); K().answer(btn, "Didn’t go: try again", { tone: "fail" }); SW.fail(where, err); return whyOf(err); }

  /* Find replacements (picture 02): one card per route, the approved drivers who are free today, the backup first */
  let FIND = null;
  function candidates(w, r, day) {
    const g = SW.groupById(w, r.gid), crew = g ? SW.groupInfo(w, g).crew : [], roles = SW.dayRoles(w, day);
    const pend = SW.offersList(w).filter(x => x.day === day && (x.state === "new" || x.state === "sent")), out = [];
    crew.forEach(c => {
      if (c.id === r.outBy || c.id === r.regularId) return;
      const role = roles[c.id], dd = SW.driverDay(w, c.id, day);
      if ((role && role.works) || dd.notWorkingAt || (role && role.why === "timeOff")) return;
      const why = role ? role.why : "off";
      const line = why === "backup" ? "Backup today" : why === "off" || why === "noRoutes" ? "Off today" : why === "covered" ? "Not driving today" : why === "closed" ? "Store closed today" : why === "wontRun" ? "Route won’t run today" : "Free today";
      let block = shortBlock(SW.textBlock(w, c.id, day));
      if (!block && !SW.driverTexting(w, c.id).on && !SW.inPractice()) block = "texts are off";
      if (pend.some(x => x.driverId === c.id)) block = "offer waiting already";
      /* their answers to offers today: a NO stands for the day; an offer that ran out can go again, after the others */
      const said = SW.offersList(w).filter(x => x.day === day && x.driverId === c.id && (x.state === "declined" || x.state === "expired"));
      const no = said.find(x => x.state === "declined"), ran = said.find(x => x.state === "expired");
      if (no && !block) block = "said no " + tm(+no.replyAt || +no.at);
      out.push({ id: c.id, name: nameOf(c.id), line: ran && !no ? line + " · didn’t answer by " + tm(ran.expiresAt) : line, backup: why === "backup", block, ran: !!ran && !no });
    });
    return out.sort((a, b) => (!!a.block - !!b.block) || (a.ran - b.ran) || (b.backup - a.backup) || a.name.localeCompare(b.name));
  }
  const findRoutes = () => { const w = W(), day = todayOf(), rs = SW.routesOn(w, day).map(pracRoute); return FIND ? FIND.keys.map(k => rs.find(r => r.key === k)).filter(Boolean) : []; };
  function autoPick(F, routes) {
    const w = W(), day = todayOf(), used = new Set();
    /* the first free driver; nobody listed at all: Won't run; drivers listed but none can get a text: nothing picked, you choose */
    routes.forEach(r => { const cs = candidates(w, r, day), c = cs.find(x => !x.block && !used.has(x.id)); F.picks[r.key] = c ? c.id : cs.length ? "" : "wontrun"; if (c) used.add(c.id); });
  }
  A.find = keys => {
    if (blockIfNot()) return;
    const w = W(), day = todayOf(), list = (Array.isArray(keys) ? keys : String(keys || "").split(",")).filter(Boolean);
    const routes = SW.routesOn(w, day).map(pracRoute).filter(r => list.indexOf(r.key) >= 0 && !r.driverId && !r.noRun && !r.closed);
    if (!routes.length) { SW.toast(list.length > 1 ? "Those routes have a driver now." : "That route has a driver now."); return; }
    FIND = { keys: routes.map(r => r.key), picks: {}, mark: SW.newId("m"), err: "" };
    autoPick(FIND, routes);
    SW.sheet.open({ title: routes.length > 1 ? "Find replacements" : "Find a driver", cls: "am-sh am-find", body: findBody(), actions: findActs(),
      onClose: () => { FIND = null; }, onAct: (act, b) => { if (act === "send") sendFind(b); } });
  };
  function findBody() {
    const w = W(), day = todayOf(), routes = findRoutes(), n = routes.length, F = FIND, pickedFor = {};
    routes.forEach(r => { const p = F.picks[r.key]; if (p && p !== "wontrun") pickedFor[p] = r; });
    const cards = routes.map(r => {
      const cs = candidates(w, r, day), mine = F.picks[r.key];
      const opt = (val, t1, t2, dis) => `<button class="am-opt${mine === val ? " on" : ""}" type="button" role="radio" aria-checked="${mine === val}" data-am="pick" data-key="${esc(r.key)}" data-id="${esc(val)}"${dis ? ' disabled aria-disabled="true"' : ""}><span class="am-radio" aria-hidden="true"></span><span class="am-otx"><span class="am-o1">${esc(t1)}</span><span class="am-o2">${esc(t2)}</span></span></button>`;
      const opts = cs.map(c => { const other = pickedFor[c.id] && pickedFor[c.id].key !== r.key ? pickedFor[c.id] : null;
        return opt(c.id, c.name, [c.line, c.block, other ? "picked for " + other.storeName : ""].filter(Boolean).join(" · "), !!c.block || !!other); }).join("");
      return `<section class="am-rc" aria-label="${esc(r.storeName + ", " + r.name)}"><div class="am-rch"><h3>${esc(r.storeName + " · " + r.name)}</h3>${r.start ? `<span>starts ${esc(SW.clock(r.start))}</span>` : ""}</div>
<div class="am-ol" role="radiogroup" aria-label="${esc("Who drives " + r.name)}">${opts || `<p class="am-nobody">Nobody else can drive it today.</p>`}${opt("wontrun", "Won’t run", "Text the contractor")}</div></section>`;
    }).join("");
    const picks = routes.filter(r => F.picks[r.key] && F.picks[r.key] !== "wontrun"), first = picks[0];
    let words = "";
    if (first) words = SW.offerEntry(w, { driverId: F.picks[first.key], forDriverId: first.outBy || first.regularId, gid: first.gid, slotKey: first.slotKey, storeId: first.sid, day, start: first.start }).text;
    const off = !SW.inPractice() && !SW.textingSettings(w).live;
    return (off ? notice("amber", "warn", "Texting is off", "Nobody can get an offer by text. Call a driver, or turn texting on in More › Texting.") : "")
      + notice("blue", "shield", pl(n, "route") + (n === 1 ? " needs a driver today" : " need a driver today"), "Only drivers the contractor approved are listed.")
      + cards + (first ? gets(picks.length > 1 ? "Each one gets" : firstOf(F.picks[first.key]) + " gets", words) : "") + errBox(F.err)
      + (SW.inPractice() ? `<p class="am-pnote">Practice: nobody gets these texts.</p>` : "");
  }
  function findActs() {
    const routes = findRoutes(), ids = routes.map(r => FIND.picks[r.key]).filter(p => p && p !== "wontrun"), wont = routes.filter(r => FIND.picks[r.key] === "wontrun");
    const label = ids.length ? "Text " + and(ids.map(firstOf)) : wont.length ? "Text the contractor" : "Text the drivers", none = !ids.length && !wont.length;
    return (none ? `<p class="am-help am-wide" role="note">Pick a driver or Won’t run for each route.</p>` : "") + `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="send"${none ? " disabled" : ""}>${esc(label)}</button>`;
  }
  function sendFind(btn) {
    if (!FIND || btn.classList.contains("busy") || btn.classList.contains("k-done") || blockIfNot()) return;
    const w = W(), day = todayOf(), F = FIND, routes = findRoutes(), offers = [], wont = [];
    const moved = [];   /* (changed on another phone while this was open: a driver, or an offer waiting) */
    F.keys.forEach(k => { const r = SW.routesOn(w, day).map(pracRoute).find(x => x.key === k); if (!r || r.driverId || r.pending || r.noRun) moved.push(r ? r.name + (r.driverId ? " has a driver now" : r.pending ? " has an offer waiting" : " won’t run") : "A route changed"); });
    routes.forEach(r => { if (r.driverId || r.pending) return; const p = F.picks[r.key]; if (p === "wontrun") wont.push(r.key); else if (p) offers.push({ driverId: p, forDriverId: r.outBy || r.regularId, gid: r.gid, slotKey: r.slotKey, storeId: r.sid, day, start: r.start, where: "Morning" }); });
    if (moved.length) SW.toast("That changed on another phone: " + and(moved) + ". Nothing was sent for " + (moved.length === 1 ? "it." : "those."));
    if (!offers.length) { SW.sheet.close(true); if (wont.length) A.tell(wont[0], { queue: wont.slice(1) }); return; }
    const capped0 = offers.find(x => capped(w, x.driverId, day)); if (capped0) { capSheet(capped0.driverId); return; }
    K().busy(btn);
    SW.sendOffers(w, offers, F.mark).then(() => done(btn, "Texted " + and(offers.map(x => firstOf(x.driverId))), () => { if (wont.length) A.tell(wont[0], { queue: wont.slice(1) }); }),
      err => { if (FIND !== F) return; F.err = failed(btn, err, "send the route offers"); refresh(findBody(), null); });
  }

  /* Won't run · the text to the contractor (picture 06), then "Did you send it?" when you come back (picture 07) */
  const TELL = "sw.am.tell", loadedAt = Date.now();
  const getTell = () => { try { const p = JSON.parse(sessionStorage.getItem(TELL) || "null"); return p && Date.now() - (p.t || 0) < 6 * 3600000 ? p : null; } catch (e) { return null; } };
  const putTell = p => { try { if (p) sessionStorage.setItem(TELL, JSON.stringify(p)); else sessionStorage.removeItem(TELL); } catch (e) { SW.fail("remember the text to the contractor", e); } };
  let TELLQ = [], away = 0;
  /* the days one Won't run decision covers (from today on): a route the Schedule said won't run Wed – Sat is told about in one text */
  const decisionDays = (w, gid, b, from) => Object.keys(w.days || {}).map(k => w.days[k]).filter(d => d && d.gid === gid && d.day >= from && SW.noRunList(d).some(x => x.b === b)).map(d => d.day).sort();
  const tellDays = (w, r, day, back) => {
    const x = back ? SW.noRunList(SW.dayDoc(w, r.gid, day)).find(y => SW.noRunKey(y) === r.slotKey && y.back) : r.noRun;
    const days = x && x.b ? decisionDays(w, r.gid, x.b, day) : [];
    return days.length ? days : [day];
  };
  const contractorText = (r, day, back) => {
    const days = tellDays(W(), r, day, back), d1 = s => dayWords(s).replace(",", ""), one = days.length === 1 && days[0] === day;
    const when = one ? "today, " + d1(day) : "on " + and(days.map(d1));
    return r.name + " at " + r.storeName + (storeNum(r.sid) ? " (" + storeNum(r.sid) + ")" : "") + (back ? " will run after all " + when + ". Sorry for the change." : " won’t run " + when + ". No driver.");
  };
  const phoneLike = () => innerWidth < 1024;
  A.tell = (key, o) => {
    if (blockIfNot()) return;
    o = o || {}; TELLQ = (o.queue || []).slice();
    const w = W(), day = todayOf(), r = SW.routesOn(w, day).map(pracRoute).find(x => x.key === key);
    if (!r) { SW.toast("That route isn’t on today’s plan."); return; }
    const back = !!o.back, c = SW.storeContact(w, r.sid), text = contractorText(r, day, back), who = c && c.name ? c.name : "", prac = SW.inPractice();
    const why = noRunWhy(r), nd = tellDays(w, r, day, back).length;
    const head = back ? notice("blue", "undo", r.name + " runs after all", [r.storeName, storeNum(r.sid), "tell the contractor"].filter(Boolean).join(" · "))
      : notice("red", "warn", r.name + (nd > 1 ? " won’t run on " + nd + " days" : " won’t run today"), [r.storeName, storeNum(r.sid), why].filter(Boolean).join(" · "));
    const to = `<p class="am-lbl">To</p><div class="am-to">${I("people")}<span>${esc(who ? who + " · the contractor" : "Pick who in Messages")}</span></div>${who ? "" : `<p class="am-help">No contact is saved for ${esc(r.storeName)}. Pick one in More › Stores.</p>`}`;
    const how = prac ? notice("violet", "play", "Practice", "Nothing opens and nothing is sent.") : phoneLike() ? `<div class="am-how">${I("out")}<p><b>This opens Messages on your phone.</b> You send it from there. Then come back here.</p></div>`
      : `<div class="am-how">${I("copy")}<p><b>Copy the text, then send it from your phone or email.</b> Then come back here.</p></div>`;
    const go = prac ? `<button class="btn primary h48" type="button" data-sheet-act="practice">Save it in practice</button>`
      : phoneLike() ? `<a class="btn primary h48 am-msgs" href="${esc(smsOf(c && c.phone, text))}" data-am-out="tell" data-key="${esc(key)}"${back ? ' data-runs="1"' : ""}>${I("out")}<span>${esc("Open Messages" + (who ? " · " + SW.first(who) : ""))}</span></a>`
        : `<button class="btn primary h48" type="button" data-sheet-act="copy">${I("copy")}<span>Copy the text</span></button>`;
    SW.sheet.open({ title: "Tell the contractor", cls: "am-sh am-tell", body: head + to + gets("The text", text) + how,
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button>${go}`,
      onAct: (act, b) => {
        if (act === "copy") { startTell(r, day, back, text, c); Promise.resolve().then(() => SW.copyText(text)).then(() => { SW.say("Copied"); askSheet(); }, err => SW.fail("copy the text", err, "Couldn’t copy. Select the words and copy them.")); }
        if (act === "practice") { PRAC.noRun[r.key] = { sid: r.sid, i: r.i, b: "p" + r.key, at: SW.now(), told: { at: SW.now(), how: "practice" } }; done(b, "Saved in practice", () => { if (K().setOpen) K().setOpen("morning:store:" + r.sid, true); SW.set({}); }); }
      } });
  };
  SW.copyText = SW.copyText || (t => navigator.clipboard.writeText(t));
  /* nothing is saved yet (picture 07: the route stays red until you answer); the app remembers to ask when you come back */
  function startTell(r, day, back, text, c) {
    const was = getTell();
    const p = was && was.key === r.key && was.day === day && !!was.back === back ? was : { key: r.key, gid: r.gid, slotKey: r.slotKey, sid: r.sid, day, back, mark: SW.newId("m") };
    Object.assign(p, { text, to: c && c.name ? c.name : "", t: Date.now(), why: r.why === "timeOff" ? "away" : "nobody", was: r.outBy || r.regularId || "" });
    putTell(p); away = Date.now();
  }
  /* "Yes, I told them": the route comes off today (Won't run), then told; a route that found a driver meanwhile stays as it is */
  function askSheet() {
    const p = getTell(); if (!p) return;
    const w = W(), r = SW.routesOn(w, p.day).find(x => x.key === p.key), rn = r ? r.name : "The route";
    SW.sheet.open({ title: "Did you send it?", cls: "am-sh am-ask", body: gets(p.to ? "To " + p.to + " · the contractor" : "The text to the contractor", p.text)
      + `<div class="am-how am-plain"><p><b>${esc(rn + (p.back ? " shows as told only once you answer." : " stays red until you answer."))}</b> Not yet keeps it on Needs you.</p></div>`,
      actions: `<button class="btn second h48" type="button" data-sheet-act="not">Not yet</button><button class="btn primary h48" type="button" data-sheet-act="yes">Yes, I told them</button>`,
      onAct: (act, b) => {
        if (act === "not") { putTell(null); SW.sheet.close(true); SW.say("Not told yet. It stays on Needs you."); nextTell(); return; }
        if (act !== "yes" || b.classList.contains("busy") || b.classList.contains("k-done") || blockIfNot()) return;
        const now = SW.routesOn(W(), p.day).find(x => x.key === p.key);
        if (!now) { putTell(null); SW.sheet.close(true); SW.toast("That route isn’t on today’s plan any more. Nothing was saved."); return; }
        if (!p.back && now.driverId) { putTell(null); SW.sheet.close(true); SW.toast(now.name + " has a driver now: " + firstOf(now.driverId) + ". Nothing was saved. Tell the contractor it runs."); return; }
        K().busy(b);
        const off = !p.back && !now.noRun ? SW.data.commit(SW.wontRunWrites(W(), p.gid, p.slotKey, [p.day], p.why, p.was), p.mark) : Promise.resolve();
        off.then(() => {
          const w2 = W(), doc = SW.dayDoc(w2, p.gid, p.day), x = SW.noRunList(doc).find(y => SW.noRunKey(y) === p.slotKey && (p.back ? !!y.back : !y.back));
          if (!x) throw Object.assign(new Error("not marked"), { code: "stale" });
          return SW.data.commit(SW.wontRunToldWrites(w2, p.gid, x.b, "text", p.back), p.mark + "t");
        }).then(() => { putTell(null); done(b, "Saved", () => { if (p.sid && K().setOpen) K().setOpen("morning:store:" + p.sid, true); nextTell(); }); },
          err => SW.toast(failed(b, err, "save that the contractor was told")));
      } });
  }
  const nextTell = () => { const k = TELLQ.shift(); if (k) setTimeout(() => A.tell(k, { queue: TELLQ }), 300); };
  /* coming back from Messages: "Did you send it?" (once) */
  const cameBack = () => { if (!getTell() || SW.sheet.isOpen() || Date.now() - away < 400) return; if (SW.route()[0] !== "morning") return; askSheet(); };
  A.cameBack = () => { away = 0; cameBack(); };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") setTimeout(cameBack, 250); });
  /* (the phone reloaded the app while Messages was in front: ask once the morning is drawn) */
  let askedOnce = false;
  SW.watch(() => { if (askedOnce) return; const p = getTell(), w = W(); if (!p || !(p.t < loadedAt)) return;
    if (w.status === "ready" && w.dayready && SW.route()[0] === "morning") { askedOnce = true; setTimeout(() => { away = 0; cameBack(); }, 600); } });

  /* the store picked at the top */
  /* the day Morning shows: today, a past day (to look again, fix and OK it), or a day ahead */
  function daySheet() {
    const day = dayOf(), today = todayOf(), max = SW.addDays(today, 14);
    const go = d => { SW.sheet.close(true); SW.go("morning" + (d === today ? "" : "?day=" + d)); SW.say("Showing " + dayWords(d)); };
    SW.sheet.open({ title: "Pick a day", cls: "am-sh am-days", body: `<label class="am-lbl" for="amDay">Day</label><input class="input am-in" id="amDay" type="date" value="${esc(day)}" max="${esc(max)}">${errBox("")}`,
      actions: `<button class="btn second h48" type="button" data-sheet-act="today">Today</button><button class="btn primary h48" type="button" data-sheet-act="show">Show this day</button>`,
      onAct: act => { if (act === "today") { go(today); return; } if (act !== "show") return; const v = (document.getElementById("amDay") || {}).value || "";
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) { refresh(`<label class="am-lbl" for="amDay">Day</label><input class="input am-in" id="amDay" type="date" value="${esc(day)}" max="${esc(max)}">` + errBox("Pick a day on the calendar."), null); return; }
        go(v > max ? max : v); } });
  }
  function storesSheet() {
    const w = W(), cur = storePick(), rs = routesFor(w, dayOf(), true);
    const row = (id, t1, t2) => `<button class="rrow am-srow" type="button" role="radio" aria-checked="${cur === id}" data-sheet-act="${esc(id || "all")}"${cur === id ? " data-first" : ""}><span>${esc(t1)}<span class="rsub">${esc(t2)}</span></span>${cur === id ? I("check") : ""}</button>`;
    SW.sheet.open({ title: "Stores", cls: "am-sh am-stores", body: `<div class="card radios" role="radiogroup" aria-label="Stores">${row("", "All stores", pl(rs.length, "route"))}${boardStores(w).map(sid => row(sid, storeTitle(sid), pl(rs.filter(r => r.sid === sid).length, "route"))).join("")}</div>`,
      onAct: id => { picked = id === "all" ? "" : id; try { sessionStorage.setItem(PICK, picked); } catch (e) { SW.fail("remember the store", e); } SW.sheet.close(true); SW.set({}); SW.say("Showing " + (picked ? storeTitle(picked) : "all stores")); } });
  }

  /* a driver's windows: here (12), the morning text now (13), 10 texts (14), keep the cover, give it back (17), not coming, Fix (18) */
  function capSheet(id) {
    const d = drv(id) || {}, f = firstOf(id), S = SW.textingSettings(W()), tel = telOf(id);
    SW.sheet.open({ title: f + " got " + S.limit + " texts today", cls: "am-sh am-cap",
      body: notice("amber", "warn", "Call " + f + " instead?", "An 11th text can’t go from the texting number. It was approved for up to " + S.limit + " a day.")
        + `<p class="am-lbl am-big">Other options</p><a class="btn second am-ob" href="${esc(smsOf(d.phone))}" data-am-out="sms" data-id="${esc(id)}">${I("chat")}<span>Text from my phone</span></a><p class="am-help">Opens Messages on your phone with ${esc(f)}’s number. It doesn’t count toward the ${esc(S.limit)}.</p>`,
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button>${tel ? `<a class="btn primary h48" href="${esc(tel)}" data-am-out="call" data-id="${esc(id)}">Call ${esc(f)}</a>` : `<button class="btn primary h48" type="button" disabled>No phone number</button>`}` });
  }
  function sendSheet(id, kind) {
    const w = W(), day = dayOf(), dd = SW.driverDay(w, id, day), f = dd.name, S = SW.textingSettings(w);
    if (capped(w, id, day)) { capSheet(id); return; }
    const block = SW.textBlock(w, id, day), at = dd.texting.time, text = SW.textWords(w, "askMiles", id);
    const head = kind === "now" ? (at ? notice("blue", "clock", "It goes at " + SW.clock(at) + " by itself", "Sent now, it won’t go again at " + hmShort(at) + ".") : notice("blue", "clock", f + " has no morning text time", "Sent now, it goes once."))
      : kind === "retry" ? notice("blue", "send", "It didn’t reach " + f + (dd.failed ? " at " + tm(dd.failed.at, dd.tz) : ""), "Sent again now, " + f + " gets it once.")
      : notice("blue", "send", f + " got it at " + tm(dd.morningAt, dd.tz) + (dd.reminderAt ? " and " + tm(dd.reminderAt, dd.tz) : ""), "Sent again now, " + f + " gets it once more.");
    const used = +((dd.doc || {}).out || 0);
    const body = err => head + gets(f + " gets", text) + `<p class="am-help">Counts as ${esc(used + 1)} of ${esc(f)}’s ${esc(S.limit)} texts today. Morning will show <b>${esc("Texted " + tm(SW.now(), dd.tz) + ", by you")}</b>.</p>` + errBox(err)
      + (SW.inPractice() ? `<p class="am-pnote">Practice: ${esc(f)} gets nothing.</p>` : "");
    SW.sheet.open({ title: kind === "now" ? f + "’s morning text" : kind === "retry" ? "Try " + f + "’s text again" : "Send " + f + "’s check-in again", cls: "am-sh am-send", body: body(block),
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="send"${block ? " disabled" : ""}>Send to ${esc(f)}</button>`,
      onAct: (act, b) => {
        if (act !== "send" || b.classList.contains("busy") || b.classList.contains("k-done") || blockIfNot()) return;
        K().busy(b);
        SW.sendMorningNow(W(), id, day).then(() => { markFrom(id, ["sendAgain", "tryAgain"]); done(b, "Sent to " + f); }, err => refresh(body(failed(b, err, "send the morning text")), null));
      } });
  }
  function hereSheet(id) {
    const w = W(), day = dayOf(), dd = SW.driverDay(w, id, day), f = dd.name, tz = dd.tz, now = SW.now();
    const own = SW.fixedTruck(w, id), st = dd.storeId ? SW.storeSet(w, dd.storeId) : null, ids = [];
    [own && own.id].concat(st && st.truckIds ? st.truckIds : []).concat((w.trucks || []).map(x => x.id)).forEach(x => { if (x && ids.indexOf(x) < 0) ids.push(x); });
    const tks = ids.map(x => (w.trucks || []).find(y => y.id === x)).filter(Boolean), five = tks.slice(0, 5), more = tks.length > 5;
    const F = { truckId: own ? own.id : five[0] ? five[0].id : "other", unit: "", routes: 1, time: SW.hm(SW.minsAt(now, tz)), err: "" };
    const nowHm = SW.hm(SW.minsAt(now, tz));
    const body = () => notice("blue", "pencil", "You’re entering it by hand", "Texts to " + f + " stop for today once you save.")
      + `<label class="am-lbl" for="amHt">Check-in time</label><span class="am-time">${I("clock")}<input class="am-tin" id="amHt" type="time" value="${esc(F.time)}" max="${esc(nowHm)}"></span>
<p class="am-lbl" id="amHtk">Truck</p><div class="am-seg am-tks" role="radiogroup" aria-labelledby="amHtk">${five.map(x => `<button type="button" role="radio" class="am-sb${F.truckId === x.id ? " on" : ""}" aria-checked="${F.truckId === x.id}" data-sheet-act="tk:${esc(x.id)}">${esc(x.unit)}</button>`).join("")}</div>${(more || !five.length) && F.truckId !== "other" ? `<button class="am-tl2" type="button" data-sheet-act="tk:other">Another truck</button>` : ""}
${F.truckId === "other" ? `<label class="am-lbl" for="amHu">Truck number</label><input class="input am-in" id="amHu" type="text" autocomplete="off" value="${esc(F.unit)}">` : ""}
<p class="am-lbl" id="amHr">Routes today</p><div class="am-seg am-rts" role="radiogroup" aria-labelledby="amHr">${[1, 2, 3].map(n => `<button type="button" role="radio" class="am-sb${F.routes === n ? " on" : ""}" aria-checked="${F.routes === n}" data-sheet-act="rt:${n}">${n}</button>`).join("")}</div>${errBox(F.err)}`;
    const keep = () => { const t = document.getElementById("amHt"), u = document.getElementById("amHu"); if (t) F.time = t.value; if (u) F.unit = u.value; };
    SW.sheet.open({ title: f + "’s check-in", cls: "am-sh am-here", body: body(),
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="save">Save check-in</button>`,
      onAct: (act, b) => {
        if (act.indexOf("tk:") === 0) { keep(); F.truckId = act.slice(3); refresh(body(), null); return; }
        if (act.indexOf("rt:") === 0) { keep(); F.routes = +act.slice(3); refresh(body(), null); return; }
        if (act !== "save" || b.classList.contains("busy") || b.classList.contains("k-done") || blockIfNot()) return;
        keep();
        const m = SW.mins(F.time), at = m == null ? now : SW.msAt(day, m, tz);
        if (m == null) { F.err = "Pick the time " + f + " got there."; refresh(body(), null); return; }
        if (at > now + 60000) { F.err = "Pick a time up to now."; refresh(body(), null); return; }
        if (F.truckId === "other" && !SW.typedUnit(F.unit)) { F.err = "Type the truck number, like 102."; refresh(body(), null); return; }
        K().busy(b);
        SW.handCheckIn(W(), id, day, F.truckId === "other" ? { at, unit: F.unit, routes: F.routes } : { at, truckId: F.truckId, routes: F.routes })
          .then(() => { markFrom(id, ["here"]); done(b, "Saved"); }, err => { F.err = failed(b, err, "save the check-in"); refresh(body(), null); });
      } });
  }
  function notComingSheet(id) {
    const w = W(), day = dayOf(), r = routeOf(w, id, day), f = firstOf(id), rn = r ? r.name : f + "’s route";
    SW.sheet.open({ title: f + " isn’t coming", cls: "am-sh am-not", body: notice("red", "x", rn + " will have no driver", "Texts to " + f + " stop for today. Then find a driver, or say it won’t run."),
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="save">Mark ${esc(f)} not coming</button>`,
      onAct: (act, b) => { if (act !== "save" || b.classList.contains("busy") || b.classList.contains("k-done") || blockIfNot()) return; K().busy(b); SW.notComing(W(), id, day).then(() => { markFrom(id, ["notComing"]); done(b, "Saved"); }, err => SW.toast(failed(b, err, "mark not coming"))); } });
  }
  function keepSheet(id) {
    const w = W(), day = dayOf(), c = SW.coverOf(w, id, day), f = firstOf(id);
    if (!c) { SW.toast("Nobody else has " + f + "’s route today."); return; }
    if (capped(w, id, day)) { capSheet(id); return; }
    const cf = firstOf(c.takerId), block = SW.textBlock(w, id, day), text = SW.textWords(w, "keepCover", id, { "{Cover}": cf }), mark = SW.newId("m"), tel = telOf(id), r = routeOf(w, id, day);
    SW.sheet.open({ title: "Keep " + cf + " on " + (r ? r.name : f + "’s route"), cls: "am-sh am-keepw",
      body: notice("blue", "check", f + " stays off today", cf + " keeps driving " + (r ? r.name : f + "’s route") + ".") + (block ? errBox(f + " can’t get a text: " + shortBlock(block) + ". Call " + f + " to say so.") : gets(f + " gets", text))
        + (block && tel ? `<a class="btn second am-ob" href="${esc(tel)}" data-am-out="call" data-id="${esc(id)}">${I("phone")}<span>Call ${esc(f)}</span></a>` : ""),
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="keep">${esc(block ? "Keep " + cf : "Send to " + f)}</button>`,
      onAct: (act, b) => { if (act !== "keep" || b.classList.contains("busy") || b.classList.contains("k-done") || blockIfNot()) return; K().busy(b); SW.keepCover(W(), id, day, { mark }).then(() => { markFrom(id, ["keep"]); done(b, block ? "Kept " + cf : "Sent to " + f); }, err => SW.toast(failed(b, err, "keep the cover"))); } });
  }
  function giveSheet(id) {
    const w = W(), day = dayOf(), c = SW.coverOf(w, id, day), f = firstOf(id);
    if (!c) { SW.toast("Nobody else has " + f + "’s route today."); return; }
    const cover = c.takerId, cf = firstOf(cover);
    if (capped(w, cover, day)) { capSheet(cover); return; }
    const block = SW.textBlock(w, cover, day), text = SW.textWords(w, "giveBack", cover, { "{Driver}": f }), tel = telOf(cover), F = { once: null, edit: false, mark: SW.newId("m"), err: "" };
    const pay = () => {
      const came = SW.checkInAt(SW.textDayDoc(W(), cover, day)); if (!money() || !came) return "";
      const su = SW.showUpFor(W(), cover, day, F.edit ? F.once : null), set = SW.showUpPay(W()), typed = F.edit ? SW.typedAmount(F.once) : null;
      const amt = su ? su.amount : typed, tag = typed != null && typed !== set.amount ? "just this once" : "your setting";
      return `<section class="am-pay" aria-labelledby="amPay"><p class="am-pt1" id="amPay">Show-up pay for ${esc(cf)}</p><p class="am-pt2">${esc(amt != null ? SW.money(amt).replace(/\.00$/, "") : "None")} · ${esc(tag)}</p>
${F.edit ? `<label class="am-lbl" for="amPu">Amount just this once</label><input class="input am-in" id="amPu" type="text" inputmode="decimal" autocomplete="off" value="${esc(F.once != null ? F.once : amt != null ? amt : "")}">` : `<button class="am-tl2" type="button" data-sheet-act="once">Change just this once</button>`}
<p class="am-pt3">${esc(cf + " came in at " + tm(came) + ". Goes into Driver pay when you OK the day.")}</p></section>`; };
    const body = () => notice("blue", "undo", f + " gets it back once " + cf + " is told", "Until then " + cf + " stays on " + f + "’s route.") + (block ? errBox(cf + " can’t get a text: " + shortBlock(block) + ". Call " + cf + " instead.") : gets(cf + " gets", text)) + pay()
      + `<p class="am-lbl am-big">Other options</p>${tel ? `<a class="btn second am-ob" href="${esc(tel)}" data-am-out="givecall" data-id="${esc(id)}">${I("phone")}<span>I’ll call ${esc(cf)}</span></a>` : `<p class="am-help">${esc(cf)} has no phone number in the tracker.</p>`}` + errBox(F.err);
    const keep = () => { const u = document.getElementById("amPu"); if (u) F.once = u.value; };
    A._give = { id, day, F, keep };
    SW.sheet.open({ title: "Give " + f + "’s route back", cls: "am-sh am-give", body: body(),
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="send"${block ? " disabled" : ""}>Send to ${esc(cf)}</button>`,
      onClose: () => { A._give = null; },
      onAct: (act, b) => {
        if (act === "once") { F.edit = true; refresh(body(), null); const u = document.getElementById("amPu"); if (u) u.focus(); return; }
        if (act !== "send" || b.classList.contains("busy") || b.classList.contains("k-done") || blockIfNot()) return;
        keep();
        if (F.edit && T(F.once) && SW.typedAmount(F.once) == null) { F.err = "Type the amount, like 50."; refresh(body(), null); return; }
        K().busy(b);
        SW.giveBack(W(), id, day, { how: "text", mark: F.mark, showUp: F.edit ? F.once : null }).then(() => { markFrom(id, ["giveBack"]); done(b, "Sent to " + cf); }, err => { F.err = failed(b, err, "give the route back"); refresh(body(), null); });
      } });
  }
  /* Fix (picture 18): the mileage, the truck or the routes, before tonight's OK; Undo puts the old values back */
  function fixSheet(id) {
    const w = W(), day = dayOf(), dd = SW.driverDay(w, id, day), f = dd.name, ref = (dd.odo && dd.odo.fid) || "";
    const was = { miles: dd.odo ? Math.round(+dd.odo.v) : null, unit: dd.truckUnit || "", routes: dd.routes };
    const F = { miles: was.miles != null ? String(was.miles) : "", unit: was.unit, routes: was.routes || 1, err: "" };
    const body = () => `<label class="am-lbl" for="amFm">Mileage</label><input class="input am-in" id="amFm" type="text" inputmode="numeric" autocomplete="off" value="${esc(F.miles)}">
<label class="am-lbl" for="amFt">Truck</label><input class="input am-in" id="amFt" type="text" autocomplete="off" value="${esc(F.unit)}">
<p class="am-lbl" id="amFr">Routes today</p><div class="am-seg am-rts" role="radiogroup" aria-labelledby="amFr">${[1, 2, 3].map(n => `<button type="button" role="radio" class="am-sb${F.routes === n ? " on" : ""}" aria-checked="${F.routes === n}" data-sheet-act="rt:${n}">${n}</button>`).join("")}</div>${errBox(F.err)}`;
    const keep = () => { const m = document.getElementById("amFm"), t = document.getElementById("amFt"); if (m) F.miles = m.value; if (t) F.unit = t.value; };
    SW.sheet.open({ title: "Fix " + f + "’s check-in", cls: "am-sh am-fix", body: body(),
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="save">Save fix</button>`,
      onAct: (act, b) => {
        if (act.indexOf("rt:") === 0) { keep(); F.routes = +act.slice(3); refresh(body(), null); SW.sheet.dirty(true); return; }
        if (act !== "save" || b.classList.contains("busy") || b.classList.contains("k-done") || blockIfNot()) return;
        keep();
        const miles = SW.typedMiles(F.miles), unit = SW.typedUnit(F.unit);
        if (T(F.miles) && !(miles >= 1)) { F.err = "Type the miles on the dashboard, like 123456."; refresh(body(), null); return; }
        const patch = {};
        if (miles != null && miles !== was.miles) patch.miles = miles;
        if (unit && unit !== was.unit) patch.unit = unit;
        if (F.routes !== was.routes) patch.routes = F.routes;
        if (!Object.keys(patch).length) { SW.sheet.close(true); SW.toast("Nothing changed."); return; }
        const undo = { miles: patch.miles != null && was.miles != null ? was.miles : undefined, unit: patch.unit ? was.unit : undefined, routes: patch.routes != null && was.routes != null ? was.routes : undefined };
        K().busy(b);
        fixDay(id, day, patch, ref).then(() => done(b, "Fixed", () => SW.toast("Fixed " + f + "’s check-in.", { label: "Undo", run: () => fixDay(id, day, undo, ref).then(() => SW.toast("Put back."), err => SW.fail("undo the fix", err, "Couldn’t put it back. Try again.")) })),
          err => { F.err = failed(b, err, "fix the check-in"); refresh(body(), null); });
      } });
  }
  /* a fix on the texted day (it waits for the OK again if it was OK'd): the miles through the data layer, the truck and routes here */
  function fixDay(id, day, patch, ref) {
    const steps = [];
    if (patch.miles != null) steps.push(() => SW.fixMiles(W(), id, day, ref, patch.miles));
    if (patch.unit != null || patch.routes != null) steps.push(() => {
      const now = SW.now(), me = (SW.state.user || {}).uid || "";
      const fn = cur => { if (!cur) return null; const data = {};
        if (patch.unit != null) { const unit = SW.typedUnit(patch.unit), known = (W().trucks || []).some(t => T(t.unit) === unit); data.truck = unit ? { unit, known, at: now, fixed: { from: (cur.truck || {}).unit || "", at: now, by: me } } : null; }
        if (patch.routes != null) { data.routes = patch.routes; data.routesGuess = false; data.routesFixed = { from: cur.routes == null ? null : cur.routes, at: now, by: me }; }
        if (cur.status === "ok") Object.assign(data, { status: "waiting", reopened: now, applied: null, hist: (Array.isArray(cur.hist) ? cur.hist : []).concat([{ k: "reopen", at: now, by: "dispatch" }]) });
        return { merge: true, data }; };
      if (SW.inPractice()) { const D = SW.practiceData.textdays, k = day + "_" + id, out = fn(D[k] ? JSON.parse(JSON.stringify(D[k])) : null); if (out) { D[k] = Object.assign(SW.mergeDeep(D[k] || {}, out.data), { practice: true }); SW.set({}); } return Promise.resolve(); }
      return SW.data.change([{ path: ["textdays", day + "_" + id], fn }]);
    });
    return steps.reduce((p, s) => p.then(s), Promise.resolve());
  }
  A.open = (kind, id) => {
    FROM = fromNext; fromNext = null;   /* (joined, Dec 20) opened from an Action item, or straight from a page */
    if (kind === "cap") { capSheet(id); return; }
    if (blockIfNot()) return;
    if (kind === "here") hereSheet(id);
    else if (kind === "notComing") notComingSheet(id);
    else if (kind === "sendNow" || kind === "now") sendSheet(id, "now");
    else if (kind === "again") sendSheet(id, "again");
    else if (kind === "retry") sendSheet(id, "retry");
    else if (kind === "keep") keepSheet(id);
    else if (kind === "give") giveSheet(id);
    else if (kind === "fix") fixSheet(id);
  };
  /* the texts bubble and the Inbox's buttons that open these windows (unless another page answers them) */
  const routeKeyOf = it => (it.route ? it.route.gid + ":" + it.route.slotKey : "");
  SW.itemActs = SW.itemActs || {};
  /* (joined, Dec 20) a window opened from an Action item marks that item done once it's saved, with where it was done ("the pop-up",
     "Action items", "the conversation"), so it's done everywhere at once and its history line says where */
  const WHERE_OF = cx => (!cx || !cx.where ? "Action items" : cx.where === "bubble" ? "the pop-up" : cx.where);
  const DONE_ACTS = ["here", "notComing", "sendAgain", "tryAgain", "keep", "giveBack"];
  /* (joined, Dec 20) the Inbox's Find a driver and Won't run for one route: this page's windows */
  SW.findDriverFor = (route, o) => { const k = route && route.gid && route.slotKey ? route.gid + ":" + route.slotKey : ""; if (!k) { SW.go("morning"); return; } if (o && o.wontRun) A.tell(k); else A.find(k); };
  [["findDriver", it => { const k = routeKeyOf(it); if (k) A.find(k); }], ["wontRun", it => { const k = routeKeyOf(it); if (k) A.tell(k); }], ["here", it => A.open("here", it.driverId)], ["notComing", it => A.open("notComing", it.driverId)],
    ["sendAgain", it => A.open("again", it.driverId)], ["tryAgain", it => A.open("retry", it.driverId)], ["keep", it => A.open("keep", it.driverId)], ["giveBack", it => A.open("give", it.driverId)]]
    .forEach(([act, fn]) => { if (!SW.itemActs[act]) SW.itemActs[act] = (it, cx) => { fromNext = DONE_ACTS.indexOf(act) >= 0 ? { item: it, act, where: WHERE_OF(cx) } : null; fn(it); fromNext = null; return { close: true }; }; });

  /* ---------- taps ---------- */
  document.addEventListener("click", e => {
    /* links that leave the app (Messages, a call): what they save goes first, then the phone opens its app */
    const out = e.target.closest && e.target.closest("[data-am-out]");
    if (out && inApp(out)) {
      const kind = out.dataset.amOut;
      if (kind === "tell") { const w = W(), day = todayOf(), r = SW.routesOn(w, day).find(x => x.key === out.dataset.key); if (r) startTell(r, day, out.dataset.runs === "1", contractorText(r, day, out.dataset.runs === "1"), SW.storeContact(w, r.sid)); setTimeout(() => SW.sheet.close(true), 0); }
      if (kind === "givecall" && A._give && may()) { const g = A._give; g.keep(); SW.giveBack(W(), g.id, g.day, { how: "call", mark: g.F.mark, showUp: g.F.edit ? g.F.once : null }).then(() => { markFrom(g.id, ["giveBack"]); SW.say("Saved: you call them"); }, err => SW.fail("give the route back", err, whyOf(err))); setTimeout(() => SW.sheet.close(true), 0); }
      return;
    }
    const b = e.target.closest && e.target.closest("[data-am]"); if (!b || !inApp(b) || b.disabled) return;
    const act = b.dataset.am, id = b.dataset.id, w = W();
    if (act === "stores") { storesSheet(); return; }
    /* (joined, Dec 20) the date picks a day as on the end of the day's pages: today here, an earlier day on its own page (picture 56) */
    if (act === "day") { if (typeof SW.pickDay === "function") SW.pickDay(); else daySheet(); return; }
    if (act === "find") { A.find(b.dataset.keys || b.dataset.key); return; }
    if (act === "tell") { A.tell(b.dataset.key); return; }
    if (act === "tellback") { A.tell(b.dataset.key, { back: true }); return; }
    if (act === "pick") {
      if (!FIND || b.getAttribute("aria-disabled") === "true") return;
      FIND.picks[b.dataset.key] = id; FIND.err = ""; refresh(findBody(), findActs());
      const x = document.querySelector(`#sheet .am-opt[data-key="${CSS.escape(b.dataset.key)}"][data-id="${CSS.escape(id)}"]`); if (x) x.focus();
      SW.say(id === "wontrun" ? "Won’t run picked. Nothing is sent yet." : nameOf(id) + " picked. Nothing is sent yet."); return;
    }
    if (["here", "notComing", "sendNow", "again", "retry", "keep", "give", "fix"].indexOf(act) >= 0) { A.open(act, id); return; }
    if (act === "seen") {
      if (blockIfNot() || b.classList.contains("busy") || b.classList.contains("k-done")) return;
      const it = SW.actionItems(w).find(x => x.kind === "needFuel" && x.driverId === id);
      K().busy(b);
      (it ? SW.doAction(w, it, "seen", { where: "Morning" }) : SW.fuelSeen(w, id, dayOf())).then(() => { K().busy(b, false); K().answer(b, "Seen"); }, err => SW.toast(failed(b, err, "mark the fuel seen")));
      return;
    }
    if (act === "undo") {
      if (blockIfNot() || b.classList.contains("busy") || b.classList.contains("k-done")) return;
      const r = SW.routesOn(w, dayOf()).find(x => x.key === b.dataset.key); if (!r || !r.noRun) return;
      K().busy(b);
      SW.data.commit(SW.wontRunUndoWrites(w, r.gid, r.slotKey, [dayOf()]), SW.newId("m")).then(() => { K().busy(b, false); SW.toast(r.name + " runs today after all. Tell the contractor."); SW.say(r.name + " runs today after all"); },
        err => SW.toast(failed(b, err, "undo Won’t run")));
      return;
    }
    if (act === "ok") {
      if (b.classList.contains("busy") || b.classList.contains("k-done")) return;
      if (!mayOk()) { SW.toast(SW.blockedWhy("approve")); return; }
      const e2 = eveningOf(w, dayOf(), routesFor(w, dayOf()));
      K().busy(b);
      SW.okDay(w, dayOf(), e2 && e2.ids ? e2.ids : null).then(() => { K().busy(b, false); K().answer(b, "OK’d"); setTimeout(() => SW.set({}), 700); }, err => SW.toast(failed(b, err, "OK the day")));
      return;
    }
    if (act === "pend") { SW.practiceStop(); PRAC.noRun = {}; SW.say("Practice ended"); SW.set({}); return; }
    if (act === "ptake" || act === "pno") { const x = SW.practiceData.offers[id]; if (!x) return; SW.practiceOffer(id, { status: act === "ptake" ? "taken" : "declined", replyAt: SW.now() }); SW.practiceText(x.driverId, x.day, { body: act === "ptake" ? "TAKE" : "NO", at: SW.now() }); SW.say("Practice: " + firstOf(x.driverId) + (act === "ptake" ? " texted TAKE" : " texted NO")); return; }
    if (act === "pstart") { startPractice(); return; }
  });

  /* ---------- practice this morning (nothing texted, nothing saved): the app plays the texting helper on this page ---------- */
  function startPractice() {
    const w = W(), g = SW.groupsOf(w)[0]; if (!g) return;
    const day = todayOf(), now = SW.now(), tz = tzOf();
    SW.practiceStart({ gid: g.id, day, clock: now }); PRAC.noRun = {};
    SW.routesOn(w, day).filter(r => r.driverId && !r.closed && !r.noRun).forEach((r, i) => {
      const id = r.driverId, t = SW.driverTexting(w, id), go = SW.mins(t.time), at = go != null ? SW.msAt(day, go, tz) : now - 40 * 60000;
      if (at > now) return;
      SW.practiceText(id, day, { dir: "out", kind: "morning", body: SW.textWords(w, "askMiles", id), at, patch: { morningAt: at, step: "miles", stepAt: at, out: 1 } });
      const k = i % 4, then = Math.min(now - 60000, at + 6 * 60000);
      if (k === 0) { SW.practiceText(id, day, { body: "NOT WORKING", at: then, patch: { notWorking: { at: then }, firstAt: then } }); SW.practiceText(id, day, { dir: "out", kind: "reply", body: SW.textWords(w, "notWorking", id), at: then }); }
      else if (k === 2 && now - at > 30 * 60000) SW.practiceText(id, day, { dir: "out", kind: "reminder", body: SW.textWords(w, "remind", id, { "{Missing}": "a PICTURE of your mileage" }), at: at + 30 * 60000, patch: { reminderAt: at + 30 * 60000, reminded: { miles: at + 30 * 60000 } } });
      else if (k === 3) SW.practiceText(id, day, { body: "running late, be there in 10", at: then, patch: { late: { at: then, text: "running late, be there in 10" } } });
      else SW.practiceText(id, day, { pics: 1, at: then, patch: { firstAt: then, odo: { v: 100000 + i * 1111, at: then, fit: true, fid: "" }, routes: 1, step: "done" } });
    });
    SW.go("morning", "replace"); SW.say("Practice started. Nobody gets a text.");
  }
  function pagePractice() {
    const on = SW.inPractice();
    return frame({ title: "Practice", sub: "This morning, with pretend texts", back: "morning" }, `${SW.statusBar({ tone: "grey", title: on ? "Practice is running" : "Practice this morning", line: "Nobody gets a text and nothing is saved", icon: "play" })}
<section class="card am-card"><h2 class="am-ct">How it works</h2><p class="am-rtl">The app pretends to text your drivers this morning: one says NOT WORKING, one runs late, one doesn’t answer, the rest check in. Use Morning as you would. You answer for the backups.</p>
${on ? `<button class="btn second am-ob" type="button" data-am="pend">End practice</button>` : `<button class="btn primary am-eb" type="button" data-am="pstart">${I("play")}<span>Start practice</span></button>`}</section>`);
  }

  /* ---------- a minute passing redraws the times ("Live 4:58", the next texts) ---------- */
  let minute = 0;
  setInterval(() => { const m = Math.floor(SW.now() / 60000); if (m !== minute) { minute = m; if (SW.route()[0] === "morning" && !SW.sheet.isOpen()) SW.set({}); } }, 15000);

  /* ======================= ROUTES (Morning v2: #/morning …) ======================= */
  SW.morningView = r => {
    const w = W();
    if (w.dfail) return ["morning/failed", () => frame({ title: "Morning", sub: w.company || "" }, failBody(w.dfail === "denied" ? "This account can’t open Dispatch" : "Morning couldn’t load", w.dfail === "denied" ? "Sign in with the account that owns the tracker." : "Check the internet connection, then try again."))];
    if (!w.dready) return ["morning/loading", () => frame({ title: "Morning", sub: dayWords(dayOf()) }, loadingBody("Getting this morning"))];
    const [, a, b] = r;
    if (a === "driver" && b) return ["morning/driver/" + b, () => pageDriver(b)];
    if (a === "practice") return ["morning/practice", pagePractice];
    /* the older addresses */
    if (a === "truck" && b) {
      const rt = w.dayready ? SW.routesOn(w, dayOf()).find(x => x.slotKey === b || x.key === b) : null, id = rt ? rt.driverId || rt.outBy || rt.regularId : "";
      if (id) { setTimeout(() => SW.go("morning/driver/" + encodeURIComponent(id) + dq(dayOf()), "replace"), 0); return ["morning/driver/" + id, () => pageDriver(id)]; }
      if (w.dayready) setTimeout(() => SW.go("morning", "replace"), 0);
    }
    if (a === "late" || a === "release") setTimeout(() => SW.go("morning", "replace"), 0);
    return ["morning", pageBoard];
  };
  const oldTitle = SW.pageTitle;
  SW.pageTitle = key => (key.indexOf("morning/driver/") === 0 ? nameOf(decodeURIComponent(key.slice(15))) : key === "morning/practice" ? "Practice" : key.indexOf("morning") === 0 ? "Morning" : oldTitle ? oldTitle(key) : "");
  /* ======================= end of the Morning routes ======================= */
})(window.SW);
