/* SolidWave Dispatch v2 (Dec 20, 2026): the Inbox, and what the texts bubble's buttons do. Pictures 37–44, 40b and 40c in
   "Mockups - full app (Dec 20)"; the strip's slide is copied from "Mockups - new design (Dec 20)/Inbox sidebar slide - try it.html".
   The owner's rules at the top of docs/solidwave/DESIGN.md (Fold growing lists, Motion, Banned, Approved on Dec 20) win over the rest.

   ON THE PHONE (picture 40b): a strip of drivers always runs down the left (Action items at the top with its count, then each driver's
   initials and first name, a colored dot on anyone with something to do, the picked one tinted with a blue edge) beside the picked
   conversation or the Action items list. A handle on the strip's edge drags it out into the full list over the conversation (40c:
   search, Action items, each driver with their last text and a "1 to do" tag): it follows the finger, finishes past halfway, and folds
   back when dragged back, when the dimmed conversation is tapped, or when a row is picked. On a computer the list stays open beside it.
   - #/inbox                  the Action items list (picture 40): every item with its one button beside the words, done in any order
                              (the same items as the bubble); the words open the conversation at that item (?item=<item id>)
   - #/inbox/<driverId>       their conversation, like iPhone Messages (?at=<textlog id> opens at that text): the driver's texts grey,
                              ours blue, automatic ones labeled "Automatic" (a morning text sent on a tap: "Sent by you"), iPhone
                              reactions ("Liked …") left out; the item still to do right under the text it's about (after the app's own
                              answer to it), with all its buttons; whatever was done shows as a history line (SW.historyFor). Its
                              buttons: Call, Text from my phone, Add time off (picture 42, the dates read from the text when it can),
                              and "<Name> isn't coming today" (not twice when their item already has it)
   - #/inbox/<driverId>/phone the driver's own phone, read only (kept from batch 5)
   Group texts and closing a store from here are gone (the owner, Dec 20): #/inbox/group opens the Inbox.

   SHARED NAMES (for the other pages)
   - SW.itemDecor(item): what the bubble, Action items and a conversation show for an item: Call and Text buttons are links to the
     phone's own apps (none in practice), Looks right gets its tick (in the pop-up), a picture's read value becomes { value, line }
     ("$148.20", "41.2 gallons"), note says what the app answered ("The app answered: “Got it, …”") or, coming after all, who has the
     route and whether they checked in; NOT WORKING today is labeled "Not working today" (labelShort keeps "Not working") and has Find a
     driver and Call (Won't run is inside the Find a driver window). The kit runs every item through it.
   - SW.itemActs: this file fills in every act SW.actionItems uses that no page registered (after all the scripts load, so a page's
     own wins): call, reply, textFromPhone, findDriver, wontRun, seen, looksRight, fixAmount, fixMiles, keep, giveBack, sendAgain,
     tryAgain, here, notComing, add, leaveOut (SW.inboxActs holds them). Done marks say where: "Action items", "the pop-up" or
     "the conversation".
   - Hooks other pages may define: SW.findDriverFor(route, { driverId, day, wontRun, item }) opens the Morning's Find a driver window for
     one route (until it exists, Find a driver and Won't run open the Morning board); SW.timeOffNext(driverId, awayId) runs after time
     off is saved here (the Schedule's "what to do about the days", picture 24).
   - SW.datesFromText(text, today) reads days out of a driver's text: { from, to } ("YYYY-MM-DD"), or null.
   - SW.routeReport(w, g, driverId, day): a route report read from the batch-5 events (Review the day uses it). */
"use strict";
(function (SW) {
  const esc = SW.esc, I = SW.icon;
  const K = () => SW.kit || {};
  const ws = () => SW.state.ws || {};
  const T = s => String(s == null ? "" : s).trim();
  const plain = x => !!x && typeof x === "object" && !Array.isArray(x);
  SW.addIcons({ list: "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2",
    image: "M4 5h16q1 0 1 1v12q0 1-1 1H4q-1 0-1-1V6q0-1 1-1z M3 16l5-5 4 4 3-3 6 6 M15.5 8.5a1.5 1.5 0 1 0 .01 0", chat: "M3 5h18v11H8l-5 4z" });

  /* ---------- who and when ---------- */
  const driverOf = id => (ws().drivers || []).find(d => d && d.id === id) || null;
  const nameOf = id => T((driverOf(id) || {}).name) || "A driver";
  const firstOf = id => SW.first(nameOf(id)) || "The driver";
  const tzOf = id => SW.driverTz(ws(), id);
  const todayOf = id => SW.todayIn(tzOf(id));
  const tmz = (ms, id) => SW.tm(ms, tzOf(id));
  const phoneOf = id => SW.e164((driverOf(id) || {}).phone);
  const prac = () => SW.inPractice();
  const shortDay = day => SW.dateLong(SW.parseYmd(day));   /* "Wed, Dec 23" */
  const dayWord = (day, today) => (day === today ? "Today" : day === SW.addDays(today, -1) ? "Yesterday" : shortDay(day));
  const rangeText = (a, b) => (!b || a === b ? shortDay(a) : shortDay(a) + " – " + shortDay(b));
  const toneOf = t => (["red", "amber", "green", "grey"].indexOf(t) >= 0 ? t : t === "violet" ? "grey" : "grey");
  const milesOf = n => Math.round(+n || 0).toLocaleString("en-US");
  const norm = s => (K().norm ? K().norm(s) : String(s || "").toLowerCase());
  const initialsOf = id => esc(SW.initials(nameOf(id)) || "?");
  /* iPhone reactions sent as texts ("Liked “…”", "Loved an image", "Reacted 👍 to “…”") aren't messages: they're left out */
  const REACTION = /^(?:(?:liked|loved|disliked|laughed at|emphasized|questioned)\s+(?:[“"].*[”"]|an? (?:image|photo|picture|movie|video|attachment|audio message|message))|reacted\s+\S{1,12}\s+to\s+(?:[“"].*[”"]|an? \w+(?: \w+)?)|removed an?\s+\S+(?:\s+\S+)?\s+from\s+(?:[“"].*[”"]|an? \w+(?: \w+)?))\s*$/isu;
  SW.isReaction = s => REACTION.test(T(s));
  /* the test copy never opens another app: links are only remembered */
  const openLink = href => { if (SW.fixtureKind) { (SW.inboxLinks = SW.inboxLinks || []).push(href); return; } const a = document.createElement("a"); a.href = href; a.hidden = true; document.body.appendChild(a); a.click(); a.remove(); };

  /* ---------- the pictures drivers texted: read once from the account (SW.data.picture), kept while the app is open ---------- */
  const pics = new Map();
  SW.pictureUrl = fid => {
    const k = T(fid), w = ws();
    if (!k || !/^[A-Za-z0-9_-]{3,80}$/.test(k) || !SW.data || !SW.data.picture || w.mode === "member" || SW.preview.on) return "";
    const p = pics.get(k); if (p) return p.url || "";
    pics.set(k, { state: "loading", url: "" });
    SW.data.picture(k).then(b => { pics.set(k, { state: "ok", url: URL.createObjectURL(b) }); SW.set({}); },
      e => { pics.set(k, { state: "failed", url: "" }); if (!e || e.code !== "not-found") SW.fail("load a picture", e); SW.set({}); });
    return "";
  };
  SW.picturePending = fid => { const p = pics.get(T(fid)); return !!p && p.state === "loading"; };

  /* ---------- the items: the bubble's own list (the kit's, run through SW.itemDecor), so the counts always agree ---------- */
  const items = () => (K().items ? K().items() : []);
  const queue = () => (K().queue ? K().queue(items()) : []);
  function readOf(it) {
    const p = it.what && it.what.picture, r = p ? p.read : null;
    if (!plain(r) || r.value) return r || null;
    if (r.total != null) return Object.assign({}, r, { value: SW.money(+r.total),
      line: [r.gal != null && +r.gal > 0 ? (+r.gal).toLocaleString("en-US", { maximumFractionDigits: 2 }) + " gallons" : "", r.printed && r.printed !== it.day ? "printed " + shortDay(r.printed) : ""].filter(Boolean).join(" · ") });
    if (r.miles != null) { const more = r.last != null ? +r.miles - +r.last : null;
      return Object.assign({}, r, { value: milesOf(r.miles) + " miles", line: r.fit === false ? "Doesn’t fit: the last reading was " + milesOf(r.last) + " miles"
        : [it.truck ? "Truck " + it.truck : "", more != null && more >= 0 ? milesOf(more) + " miles more than last time" : ""].filter(Boolean).join(" · ") }); }
    return r;
  }
  /* what the app texted back right after the text an item is about ("The app answered: …") */
  function answerNote(it) {
    if (["notWorking", "question", "late", "comingBack", "accident"].indexOf(it.kind) < 0 || !(+it.at > 0)) return "";
    const log = SW.textlogIndex(ws())[it.driverId] || [];
    const a = log.find(e => e.dir === "out" && (e.kind === "reply" || e.kind === "comingBack") && T(e.body) && +e.at >= +it.at - 2000 && +e.at <= +it.at + 180000);
    return a ? "The app answered: “" + T(a.body) + "”" : "";
  }
  SW.itemDecor = it => {
    if (!it || it.decor) return it;
    const ph = phoneOf(it.driverId), p = prac(), o = Object.assign({}, it, { decor: true });
    /* (NOT WORKING: Find a driver and Call, picture 39; Won't run is inside the Find a driver window, workflow 1 and the Dec 20 rule
       "Each card … ends with Won't run · Text the contractor") */
    o.buttons = (it.buttons || []).filter(b => !(it.kind === "notWorking" && b && b.act === "wontRun")).map(b0 => {
      const b = Object.assign({}, b0);
      if (b.act === "call") { b.icon = b.icon || "phone"; if (ph && !p) b.href = "tel:" + ph; }
      else if (b.act === "reply" || b.act === "textFromPhone") { if (b.act === "reply") b.icon = b.icon || "chat"; if (ph && !p) b.href = "sms:" + ph; }
      else if (b.act === "looksRight") b.icon = b.icon || "check";
      return b;
    });
    if (it.what && it.what.picture) o.what = { picture: Object.assign({}, it.what.picture, { read: readOf(it) }) };
    /* (no word, a text that didn't go, an offer waiting, a new driver: nothing they sent, so no bubble of their words; the facts are a note) */
    else if (["noWord", "failedText", "offerWaiting", "newDriver"].indexOf(it.kind) >= 0) {
      const f = firstOf(it.driverId), txt = T((it.what || {}).text), low = s => s.charAt(0).toLowerCase() + s.slice(1);
      const dd = it.kind === "failedText" ? SW.driverDay(ws(), it.driverId, it.day || todayOf(it.driverId)) : null;
      if (it.kind === "failedText") { o.facts = [dd && dd.line ? dd.line.replace(" · tried at ", " at ") : "", dd && dd.failed ? plainWhy(dd.failed.code, dd.failed.why) : ""].filter(Boolean).join(" · "); o.note = "Didn’t reach " + f + ": " + low(o.facts); }
      else if (it.kind === "noWord") { o.facts = txt; o.note = "No answer yet: " + low(txt); }
      else if (it.kind === "offerWaiting") { o.facts = txt.replace(/^Offered /, ""); o.note = "Offer sent: " + o.facts; }
      else { o.facts = txt; o.note = txt; }
      o.what = { text: "" };
    }
    /* (coming after all: who has the route now and whether they came in already, workflow 8: "If Ben already checked in, it says so") */
    if (it.kind === "comingBack" && it.coverId) o.note = coverLine(it);
    if (!o.note) { const n = answerNote(it); if (n) o.note = n; }
    /* (the pop-up says "Not working today", picture 39; the Action items list keeps the short "Not working", picture 40) */
    if (it.kind === "notWorking" && it.day && it.day === todayOf(it.driverId)) { o.labelShort = it.label; o.label = "Not working today"; }
    return o;
  };
  function coverLine(it) {
    const cd = SW.driverDay(ws(), it.coverId, it.day || todayOf(it.driverId));
    return firstOf(it.coverId) + " has " + ((it.route || {}).name || "the route") + " · " + (cd.inAt ? "checked in " + tmz(cd.inAt, it.coverId) : "not checked in yet");
  }
  /* why a text didn't go, in plain words (the texting company's own words when it's another reason) */
  const CARRIER = { 30003: "The phone is off or out of reach", 30004: "The number blocks texts", 30005: "The number doesn’t exist", 30006: "Not a mobile number", 30007: "The phone company blocked it", 30008: "The phone company couldn’t deliver it", 21610: "They texted STOP" };
  const plainWhy = (code, why) => CARRIER[+code] || T(why);
  SW.plainFailWhy = plainWhy;

  /* ================= what each button does (SW.itemActs, filled in where no page has its own) ================= */
  const whereOf = cx => (!cx || !cx.where ? "Action items" : cx.where === "bubble" ? "the pop-up" : cx.where);
  const refused = say => Promise.reject(Object.assign(new Error(say), { code: "blocked", say }));
  const linkAct = kind => it => {
    const ph = phoneOf(it.driverId);
    if (prac()) return refused(kind === "tel" ? "Calls are off in practice" : "Texts are off in practice");
    if (!ph) return refused("No mobile number in the tracker");
    openLink(kind + ":" + ph); return Promise.resolve({ close: true });
  };
  const ANSWER = { looksRight: () => "OK’d", seen: () => "Seen", fixAmount: () => "Fixed", fixMiles: () => "Fixed", keep: it => "Kept " + firstOf(it.coverId),
    giveBack: () => "Given back", sendAgain: it => "Texted " + firstOf(it.driverId), tryAgain: it => "Texted " + firstOf(it.driverId), here: () => "Checked in",
    notComing: () => "Saved", add: () => "Added", leaveOut: () => "Left out" };
  const answerOf = (it, act) => (ANSWER[act] ? ANSWER[act](it) : "Done");
  const act1 = (it, act, cx, extra) => SW.doAction(ws(), it, act, Object.assign({ where: whereOf(cx) }, extra || {}));
  const direct = act => (it, cx) => act1(it, act, cx).then(r => (r && r.done ? { answer: answerOf(it, act) } : opened(it, act, r || {}, whereOf(cx))));
  function opened(it, act, r, where) {
    if (act === "fixAmount" || act === "fixMiles") fixSheet(it, act, r, where);
    else if (act === "giveBack") giveBackSheet(it, r, where);
    else if (act === "sendAgain" || act === "tryAgain") sendNowSheet(it, act, r, where);
    else if (act === "here") hereSheet(it, r, where);
    else if (act === "notComing") notComingSheet(it.driverId, it.day, () => act1(it, "notComing", { where }, { confirm: true }));
    else if (act === "findDriver" || act === "wontRun") findDriver(it, act === "wontRun");
    return { close: true };
  }
  /* Find a driver and Won't run belong to the Morning board's window (SW.findDriverFor); until it's there, the board opens */
  function findDriver(it, wontRun) {
    if (typeof SW.findDriverFor === "function") { try { SW.findDriverFor(it.route || null, { driverId: it.driverId, day: it.day, wontRun, item: it }); return; } catch (e) { SW.fail("find a driver", e); } }
    if (SW.sheet.isOpen()) SW.sheet.close(true);
    SW.go("morning");
  }
  const DEFAULT_ACTS = { call: linkAct("tel"), reply: linkAct("sms"), textFromPhone: linkAct("sms"), findDriver: direct("findDriver"), wontRun: direct("wontRun"),
    seen: direct("seen"), looksRight: direct("looksRight"), fixAmount: direct("fixAmount"), fixMiles: direct("fixMiles"), keep: direct("keep"),
    giveBack: direct("giveBack"), sendAgain: direct("sendAgain"), tryAgain: direct("tryAgain"), here: direct("here"), notComing: direct("notComing"),
    add: direct("add"), leaveOut: direct("leaveOut") };
  SW.inboxActs = DEFAULT_ACTS;
  const fillActs = () => { SW.itemActs = SW.itemActs || {}; Object.keys(DEFAULT_ACTS).forEach(a => { if (!SW.itemActs[a]) SW.itemActs[a] = DEFAULT_ACTS[a]; }); };
  addEventListener("DOMContentLoaded", fillActs);

  /* ---------- the small windows the buttons open ---------- */
  const valOf = id => { const e = document.getElementById(id); return e ? e.value : ""; };
  const quote = (label, text) => `<p class="ibx2-ql">${esc(label)}</p><div class="ibx2-quote">${esc(text)}</div>`;
  const noteBox = (tone, icon, n1, n2) => `<div class="notice ${tone} ibx2-note">${I(icon)}<div class="nt"><div class="n1">${esc(n1)}</div>${n2 ? `<div class="n2">${esc(n2)}</div>` : ""}</div></div>`;
  const WHY = { "permission-denied": "This account can’t save that.", unavailable: "No connection. Nothing was saved: try again.", stale: "This changed on another phone. Close this and look again." };
  /* a window with Cancel (or a second choice) and one main button; the main one saves, says why when it can't, and closes once saved */
  function askSheet(o) {
    let busy = false;
    SW.sheet.open({ title: o.title, desc: o.desc, key: o.key, dirty: o.dirty,
      body: (o.body || "") + `<p class="ibx2-serr" id="ibxSerr" role="alert" hidden></p>`,
      actions: (o.second ? `<button class="btn second h48" type="button" data-sheet-act="${esc(o.second.act)}">${esc(o.second.label)}</button>` : `<button class="btn second h48" type="button" data-sheet="close">Cancel</button>`)
        + `<button class="btn primary h48" type="button" data-sheet-act="save"${o.block ? " disabled" : ""}${o.block ? "" : " data-first"}>${esc(o.save)}</button>`,
      onAct: (act, el) => {
        if (busy || el.disabled) return;
        const err = document.getElementById("ibxSerr"); if (err) err.hidden = true;
        busy = true; K().busy(el);
        Promise.resolve().then(() => o.run(act)).then(res => { busy = false; K().busy(el, false); SW.sheet.close(true); if (o.done) o.done(res, act); },
          e => { busy = false; K().busy(el, false); const why = (e && (e.why || e.say)) || WHY[(e && e.code) || ""] || "Didn’t save. Check the connection and try again.";
            if (err) { err.textContent = why; err.hidden = false; } SW.fail("inbox " + o.what, e); });
      } });
  }
  function picBlock(it) {
    const p = it.what && it.what.picture; if (!p) return "";
    const url = K().pictureUrl ? K().pictureUrl(p) : "", r = readOf(it);
    return `<div class="ibx2-spic${url ? "" : " none"}">${url ? `<img src="${esc(url)}" alt="${esc((it.label || "Picture") + " from " + (it.name || "the driver"))}">` : `${I("image")}<span>The picture isn’t on this phone</span>`}</div>`
      + (r && r.value ? `<div class="ibx2-read">${I("check")}<p class="r1">${esc("Read from the picture: " + r.value)}</p>${r.line ? `<p class="r2">${esc(r.line)}</p>` : ""}</div>` : "");
  }
  function fixSheet(it, act, r, where) {
    const money = act === "fixAmount", id = it.driverId, cur = money ? r.amount : r.miles;
    const v = cur == null ? "" : money ? (+cur).toFixed(2) : String(Math.round(+cur));
    askSheet({ what: act, title: money ? "Fix the amount" : "Fix the miles", desc: (money ? firstOf(id) + "’s fuel receipt" : firstOf(id) + "’s mileage picture") + " · " + tmz(it.at, id),
      body: picBlock(it) + `<label class="fld ibx2-fld"><span class="fl">${money ? "Amount on the receipt" : "Miles on the dashboard"}</span><span class="ctl txt"><input class="in" id="ibxFix" type="text" inputmode="${money ? "decimal" : "numeric"}" autocomplete="off" value="${esc(v)}"></span></label>`,
      save: money ? "Save the amount" : "Save the miles",
      run: () => act1(it, act, { where }, money ? { amount: valOf("ibxFix") } : { miles: valOf("ibxFix") }),
      done: () => { const typed = money ? SW.typedAmount(valOf("ibxFix")) : SW.typedMiles(valOf("ibxFix")); SW.toast(money ? "Saved: the receipt is " + SW.money(typed == null ? 0 : typed) : "Saved: " + milesOf(typed) + " miles"); } });
  }
  function sendNowSheet(it, act, r, where) {
    const id = it.driverId, first = firstOf(id), S = SW.textingSettings(ws());
    askSheet({ what: act, title: act === "tryAgain" ? "Try the morning text again" : "Send the check-in again", desc: "To " + nameOf(id) + " · it counts toward the " + S.limit + " texts a day",
      body: quote("The text", r.text || "") + (r.block ? noteBox("red", "alert", "This text can’t go", r.block) : ""),
      block: !!r.block, save: "Text " + first, run: () => act1(it, act, { where }, { confirm: true }), done: () => SW.toast("Texted " + first) });
  }
  function hereSheet(it, r, where) {
    const id = it.driverId, tz = tzOf(id), first = firstOf(id), trucks = (r.trucks || []).filter(t => T(t.unit));
    const fixed = SW.fixedTruck(ws(), id), cur = T(r.truck) || (fixed ? T(fixed.unit) : ""), now = SW.hm(SW.minsAt(SW.now(), tz));
    const opts = [`<option value="">Not known yet</option>`].concat(trucks.map(t => `<option value="${esc(t.id)}"${T(t.unit) === cur ? " selected" : ""}>${esc("Truck " + T(t.unit))}</option>`)).join("");
    askSheet({ what: "here", title: first + " is here", desc: "The check-in, entered by you. Texts to " + first + " stop for today.",
      body: `<label class="fld ibx2-fld"><span class="fl">Checked in at</span><span class="ctl txt"><input class="in" id="ibxHereAt" type="time" value="${esc(now)}"></span></label>
<label class="fld ibx2-fld"><span class="fl">Truck</span><span class="ctl txt"><select class="in" id="ibxHereTk">${opts}</select></span></label>
<label class="fld ibx2-fld"><span class="fl">Routes today</span><span class="ctl txt"><select class="in" id="ibxHereRt">${[1, 2, 3, 4].map(n => `<option value="${n}">${n}</option>`).join("")}</select></span></label>`,
      save: "Save the check-in",
      run: () => { const m = SW.mins(valOf("ibxHereAt")); return act1(it, "here", { where }, { confirm: true, at: m == null ? SW.now() : SW.msAt(it.day || todayOf(id), m, tz), truckId: valOf("ibxHereTk"), routes: +valOf("ibxHereRt") || 1 }); },
      done: () => SW.toast("Saved: " + first + " is checked in") });
  }
  function notComingSheet(id, day, run) {
    const w = ws(), first = firstOf(id), dd = SW.driverDay(w, id, day || todayOf(id)), route = (dd.role && dd.role.route) || SW.routeName(w, id, dd.storeId);
    askSheet({ what: "not coming", title: first + " isn’t coming today", desc: route + " needs a driver. Texts to " + first + " stop for today.",
      save: "Save: " + first + " isn’t coming", run, done: () => SW.toast("Saved: " + first + " isn’t coming today") });
  }
  function giveBackSheet(it, r, where) {
    const id = it.driverId, first = firstOf(id), cover = r.coverId;
    if (!cover) { SW.toast(r.block || "Nobody else has this route today."); return; }
    const cf = firstOf(cover), su = r.showUp, money = SW.can("money");
    askSheet({ what: "give back", title: "Give " + first + " the route back", desc: "Tell " + cf + " first. The route is " + first + "’s again once " + cf + " knows.",
      body: quote("The text to " + cf, r.text || "")
        + (su && money ? `<label class="fld ibx2-fld"><span class="fl">${esc("Show-up pay for " + cf + " (came in)")}</span><span class="ctl txt"><input class="in" id="ibxShow" type="text" inputmode="decimal" autocomplete="off" value="${esc((+su.amount || 0).toFixed(2))}"></span></label>` : "")
        + (r.block ? noteBox("amber", "alert", "The text can’t go", r.block) : ""),
      second: { act: "call", label: "I’ll call " + cf }, save: "Text " + cf, block: !!r.block,
      run: act => act1(it, "giveBack", { where }, Object.assign({ how: act === "call" ? "call" : "text" }, su && money ? { showUp: valOf("ibxShow") } : {})),
      done: (res, act) => SW.toast(act === "call" ? "Saved: you’re calling " + cf : "Saved: " + cf + " gets the text") });
  }

  /* ================= a driver's conversation: their texts both ways (the helper's textlog; practice's while it runs) ================= */
  const memo = new WeakMap();
  const memoKey = () => (prac() ? "p" + SW.practiceRev() + "|" + ((SW.practice && SW.practice.events) || []).length + "|" + ((SW.practice && SW.practice.clock) || 0) : "r");
  const cached = (w, k, f) => { let m = memo.get(w); if (!m || m.key !== memoKey()) { m = { key: memoKey(), v: {} }; memo.set(w, m); } if (!(k in m.v)) m.v[k] = f(); return m.v[k]; };
  /* (the batch-5 practice morning keeps its texts as events: shown here while it runs, as practice) */
  function oldPractice(id) {
    const P = SW.practice; if (!P || !P.on) return [];
    return (P.events || []).filter(e => e && e.driverId === id && (e.kind === "text" || e.kind === "reply") && +e.at <= (+P.clock || SW.now()))
      .map(e => ({ id: "pe_" + e.id, at: +e.at, dir: e.kind === "text" ? "out" : "in", body: T(e.body), kind: e.kind === "text" ? "" : "", pics: (e.media || []).length, old: true, seq: e.seq || 0 }));
  }
  const shown = e => !(e.dir === "in" && REACTION.test(T(e.body))) && !(e.dir === "out" && !T(e.body) && e.kind !== "capped" && e.kind !== "fail") && !(e.dir === "in" && !T(e.body) && !(+e.pics > 0) && !(e.fids || []).length);
  const logOf = (w, id) => cached(w, "log|" + id, () => (SW.textlogIndex(w)[id] || []).filter(shown).concat(oldPractice(id)).sort((a, b) => a.at - b.at || (a.seq || 0) - (b.seq || 0) || String(a.id).localeCompare(String(b.id))));
  /* what a picture was, from their texted day: the mileage, a receipt, one the app couldn't read, the route screenshots */
  function picOf(w, id, e) {
    const n = Math.max(+e.pics || 0, (e.fids || []).length); if (!n) return null;
    const D = SW.textDayDoc(w, id, SW.dayAt(+e.at, tzOf(id))) || {}, near = x => plain(x) && Math.abs((+x.at || 0) - +e.at) <= 15000;
    if (near(D.odo)) return { kind: "mileage", label: "Mileage", fid: T(D.odo.fid), dark: true, read: milesOf(D.odo.v) + " miles" };
    const f = (D.fuel || []).find(near); if (f) return { kind: "receipt", label: "Fuel receipt", fid: T(f.fid), read: +f.total > 0 ? SW.money(+f.total) : "" };
    const u = (D.unread || []).find(near); if (u) return { kind: "unread", label: u.kind === "receipt" ? "Receipt the app couldn’t read" : "Picture the app couldn’t read", fid: T(u.fid) };
    if (plain(D.shots) && (D.shots.files || []).length) return { kind: "shots", label: n === 1 ? "Route screenshot" : n + " route screenshots", fid: "" };
    return { kind: "pic", label: n === 1 ? "Picture" : n + " pictures", fid: T((e.fids || [])[0]) };
  }
  const OUTWORD = { offer: "Route offer", tell: "Route update" };
  function excerpt(w, id, e) {
    if (!e) return "No texts yet";
    if (e.dir === "out") return e.kind === "fail" ? "Text didn’t go through" : e.kind === "capped" ? "Not sent: the most texts for today" : T(e.body);
    const p = picOf(w, id, e);
    return T(e.body) || (p ? "Picture: " + (p.kind === "mileage" ? "mileage" : p.kind === "receipt" ? "fuel receipt" : p.label.toLowerCase()) : "A text");
  }
  /* a row's time: 4:52 today, Yesterday, the weekday this week, then the date */
  function rowTime(ms, id) {
    const tz = tzOf(id), d = SW.dayAt(ms, tz), today = SW.todayIn(tz), back = Math.round((SW.parseYmd(today) - SW.parseYmd(d)) / 864e5);
    return back <= 0 ? SW.tm(ms, tz) : back === 1 ? "Yesterday" : back < 7 ? SW.DAYS[SW.dow(d)] : SW.parseYmd(d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }
  function convo(w, id) {
    const tz = tzOf(id), today = todayOf(id), log = logOf(w, id);
    const days = [...new Set(log.map(e => SW.dayAt(+e.at, tz)).concat([today]))].sort();
    const hist = [].concat(...days.map(day => SW.historyFor(w, id, day))).sort((a, b) => a.at - b.at);
    return { id, tz, today, log, hist, items: queue().filter(it => it.driverId === id) };
  }

  /* ================= the list: Action items, then each driver (people with something to do first, then the newest text) ============== */
  function listModel(w) {
    return cached(w, "list|" + queue().map(x => x.id).join(","), () => {
      const open = queue(), by = {}, rank = { red: 0, amber: 1, grey: 2, green: 3 };
      /* (a driver's dot and tag take the color of their most serious item: red, then amber, grey, green) */
      open.forEach((it, i) => { const t = toneOf(it.tone), b = by[it.driverId] || (by[it.driverId] = { n: 0, i, tone: t, label: it.label }); b.n++; if (rank[t] < rank[b.tone]) { b.tone = t; b.label = it.label; } });
      const idx = SW.textlogIndex(w), ids = new Set(Object.keys(idx).filter(id => (idx[id] || []).some(shown)).concat(Object.keys(by)));
      if (SW.practice && SW.practice.on) (SW.practice.events || []).forEach(e => { if (e && e.driverId && (e.kind === "text" || e.kind === "reply")) ids.add(e.driverId); });
      const rows = [...ids].filter(id => driverOf(id)).map(id => { const L = logOf(w, id); return { id, todo: by[id] || null, last: L[L.length - 1] || null, words: norm(nameOf(id) + " " + L.map(e => T(e.body)).join(" ")).slice(0, 1500) }; });
      rows.sort((a, b) => (a.todo ? 0 : 1) - (b.todo ? 0 : 1) || (a.todo && b.todo ? a.todo.i - b.todo.i : 0) || ((b.last ? +b.last.at : 0) - (a.last ? +a.last.at : 0)) || nameOf(a.id).localeCompare(nameOf(b.id)));
      const quiet = (w.drivers || []).filter(d => d && !ids.has(d.id) && SW.crewable(d)).sort((a, b) => T(a.name).localeCompare(T(b.name))).map(d => ({ id: d.id, todo: null, last: null, quiet: true, words: norm(d.name) }));
      return { rows, quiet, count: open.length };
    });
  }
  function rowHtml(w, r, pick) {
    const id = r.id, picked = pick === id, first = firstOf(id), t = r.todo, last = excerpt(w, id, r.last), time = r.last ? rowTime(+r.last.at, id) : "";
    const said = [nameOf(id), t ? t.n + " to do: " + t.label : "", r.last ? "last text " + time + ", " + last : "no texts yet"].filter(Boolean).join(", ");
    return `<a class="ibx2-row${picked ? " picked" : ""}${r.quiet ? " quiet" : ""}" href="#/inbox/${esc(encodeURIComponent(id))}" data-ibx="row" data-id="${esc(id)}" data-search="${esc(r.words)}" aria-label="${esc(said)}"${picked ? ' aria-current="page"' : ""}${r.quiet ? " hidden" : ""}>
<span class="ibx2-col"><span class="ibx2-av">${initialsOf(id)}${t ? `<span class="ibx2-dot ${t.tone}"></span>` : ""}</span><span class="ibx2-first">${esc(first)}</span></span>
<span class="ibx2-more"><span class="ibx2-l1"><span class="ibx2-name">${esc(nameOf(id))}</span>${time ? `<span class="ibx2-time">${esc(time)}</span>` : ""}</span><span class="ibx2-l2"><span class="ibx2-last">${esc(last)}</span>${t ? `<span class="ibx2-tag ${t.tone}">${esc(t.n + " to do")}</span>` : ""}</span></span>
</a>`;
  }
  let query = "";
  function panelHtml(w, m, pick) {
    const n = m.count, on = pick === "actions";
    return `<nav class="ibx2-panel" id="ibxPanel" aria-label="Conversations">
<div class="ibx2-ph">
  <div class="ibx2-sh"><a class="ibx2-at${on ? " picked" : ""}" href="#/inbox" data-ibx="row" data-id="" aria-label="${esc("Action items, " + (n ? n + " to do" : "nothing to do"))}"${on ? ' aria-current="page"' : ""}><span class="ibx2-ai">${I("list")}${n ? `<span class="ibx2-badge" aria-hidden="true">${n}</span>` : ""}</span><span class="ibx2-al" aria-hidden="true">Action<br>items</span></a></div>
  <div class="ibx2-oh"><label class="ibx2-search" for="ibxq"><span class="sr-only">Search texts</span>${I("search")}<input id="ibxq" type="search" placeholder="Search texts" value="${esc(query)}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"></label>
    <a class="ibx2-ap${on ? " picked" : ""}" href="#/inbox" data-ibx="row" data-id="" aria-label="${esc("Action items, " + (n ? n + " to do" : "nothing to do"))}">${I("list")}<span class="ibx2-apt">Action items</span>${n ? `<span class="ibx2-apn" aria-hidden="true">${n}</span>` : ""}${I("right", "ibx2-apg")}</a></div>
</div>
<div class="ibx2-rows" id="ibxRows">${m.rows.map(r => rowHtml(w, r, pick)).join("")}${m.quiet.map(r => rowHtml(w, r, pick)).join("")}<p class="ibx2-nomatch" role="status" hidden></p></div>
</nav>`;
  }

  /* ================= the pane beside the strip ================= */
  const simBand = () => `<div class="ibx2-sim" role="note"><span class="pill violet">Simulation</span><span>Practice morning · nothing is texted or saved</span></div>`;
  const card = (t1, t2, extra) => `<div class="ibx2-card"><p class="t1">${esc(t1)}</p>${t2 ? `<p class="t2">${esc(t2)}</p>` : ""}${extra || ""}</div>`;
  /* an item's buttons: links to the phone's apps, or a button that runs SW.itemActs[act] (the same as the bubble's) */
  function btnHtml(it, b, where, o) {
    const label = o && o.long && b.long ? b.long : b.label, aria = b.long && b.long !== label ? ` aria-label="${esc(b.long)}"` : "";
    /* (Looks right has its tick only in the pop-up, picture 38; the list and the conversation draw it plain, pictures 40 and 40b) */
    const cls = "btn " + ((o && o.cls) || (b.main ? "primary" : "second")) + " ibx2-btn", inner = (b.icon && b.icon !== "check" && !(o && o.noIcon) ? I(b.icon) : "") + `<span>${esc(label)}</span>`;
    if (b.href) return `<a class="${cls}" href="${esc(b.href)}" data-ibx-link="${esc(b.act)}"${aria}>${inner}</a>`;
    const busy = SW.actionBusy && SW.actionBusy(it, b.act);
    return `<button class="${cls}${busy ? " busy" : ""}" type="button" data-ibx="act" data-act="${esc(b.act)}" data-item="${esc(it.id)}" data-where="${where}"${aria}${busy ? ' aria-busy="true"' : ""}>${inner}</button>`;
  }
  /* (two or fewer side by side, the main one last; more: the main one on its own line, the rest two by two) */
  function btnsHtml(it, where, max) {
    let bs = (it.buttons || []).filter(b => b && b.label);
    if (max) { const main = bs.filter(b => b.main), rest = bs.filter(b => !b.main); bs = main.slice(0, 1).concat(rest).slice(0, max); }
    if (!bs.length) return "";
    const main = bs.filter(b => b.main), rest = bs.filter(b => !b.main), many = bs.length > 2;
    const order = many ? main.concat(rest) : rest.concat(main);
    return `<div class="ibx2-btns${many ? " many" : ""}${bs.length === 1 ? " one" : ""}${rest.length % 2 && many ? " odd" : ""}">${order.map(b => btnHtml(it, b, where)).join("")}</div>`;
  }
  /* an item in the list: who, what they sent (their words, or the picture and what the app read), and its buttons */
  function whatSmall(it) {
    const w0 = it.what || {};
    if (w0.picture) { const url = K().pictureUrl ? K().pictureUrl(w0.picture) : "", r = w0.picture.read;
      return `<p class="ibx2-iwp"><span class="ibx2-thumb">${url ? `<img src="${esc(url)}" alt="">` : I("image")}</span><span class="v">${esc(r && r.value ? r.value.replace(/ miles$/, " mi") : it.label)}</span></p>`; }
    /* (our own text that didn't go, or no word at all, isn't their words: one line says what happened instead of a bubble) */
    if (it.facts != null) return it.facts ? `<p class="ibx2-iwl">${esc(it.facts)}</p>` : "";
    return w0.text ? `<p class="ibx2-iwt">${esc(w0.text)}</p>` : "";
  }
  /* (picture 40: each item has its one button, outlined, beside the words; it goes under them when it doesn't fit. The words open the
     conversation at that item, where all its buttons are) */
  function itemRow(it) {
    const id = it.driverId, bs = (it.buttons || []).filter(b => b && b.label), main = bs.find(b => b.main) || bs[0];
    const who = it.first || SW.first(it.name) || firstOf(id), label = it.labelShort || it.label;
    return `<li class="ibx2-item ${toneOf(it.tone)}" data-item="${esc(it.id)}"><span class="ibx2-iav" aria-hidden="true">${initialsOf(id)}</span><div class="ibx2-ibody">
<a class="ibx2-itx" href="#/inbox/${esc(encodeURIComponent(id))}?item=${esc(encodeURIComponent(it.id))}" data-ibx="row" data-id="${esc(id)}" data-item="${esc(it.id)}" aria-label="${esc(label + ": " + (it.name || who) + ", " + tmz(it.at, id) + ". Open " + who + "’s texts")}">
<p class="ibx2-ik">${esc(label)}</p>
<p class="ibx2-iw"><span class="ibx2-in">${esc(who)}</span><span aria-hidden="true"> · </span><span>${esc(tmz(it.at, id))}</span></p>
${whatSmall(it)}</a>${main ? `<div class="ibx2-ib">${btnHtml(it, main, "list", { cls: "second" })}</div>` : ""}</div></li>`;
  }
  function actionsPane(w) {
    const list = queue(), n = list.length;
    const body = n ? `<ul class="ibx2-items" aria-label="Action items">${list.map(itemRow).join("")}</ul>`
      : card("Nothing needs you right now", "Texts that need something show here.");
    return `<div class="ibx2-head ibx2-ah"><h2 class="ibx2-ht" id="ibxPaneT">Action items</h2>${n ? SW.countPill(n, "red", n + " to do") : ""}</div>
<div class="ibx2-scroll" id="ibxScroll">${prac() ? simBand() : ""}${body}</div>`;
  }
  /* the item still to do, right under the text it's about */
  function cardWords(w, it) {
    const id = it.driverId, f = firstOf(id), r = it.what && it.what.picture ? it.what.picture.read : null, dd = SW.driverDay(w, id, it.day || todayOf(id));
    const next = ["late", "noWord", "needFuel", "failedText", "offerWaiting"].indexOf(it.kind) >= 0 && dd.next ? dd.next.label + " " + tmz(dd.next.at, id) : "";
    const route = it.route || {};
    const W = {
      notWorking: [(route.name || f + "’s route") + " has no driver", [route.start ? "Starts " + SW.clock(route.start) : "", it.store].filter(Boolean).join(" · ")],
      receipt: r && r.value ? ["Read from the picture: " + r.value, r.line] : [it.label, "Type what the receipt says"],
      mileage: r && r.value ? ["Read from the picture: " + r.value, r.line] : [it.label, "Type the miles on the dashboard"],
      late: ["Running late", ""], question: ["Question", ""], needFuel: ["Needs fuel", (it.what && it.what.text) || ""], accident: ["Possible accident", ""],
      failedText: ["Text didn’t go through", dd.failed ? plainWhy(dd.failed.code, dd.failed.why) : ""], noWord: ["No word yet", dd.line],
      comingBack: ["Coming after all", it.coverId ? coverLine(it) : ""], offerWaiting: [it.label, (it.what && it.what.text) || ""],
      newDriver: ["New driver", (it.what && it.what.text) || ""]
    }[it.kind] || [it.label, ""];
    return { t1: W[0], t2: W[1], next };
  }
  function cardHtml(w, it) {
    const c = cardWords(w, it);
    return `<li class="ibx2-todo ${toneOf(it.tone)}" data-item="${esc(it.id)}"><p class="ibx2-tk">To do</p><p class="ibx2-tt">${esc(c.t1)}</p>${c.t2 ? `<p class="ibx2-tl">${esc(c.t2)}</p>` : ""}${c.next ? `<p class="ibx2-tn">${SW.nextBubble(c.next)}</p>` : ""}${btnsHtml(it, "convo")}</li>`;
  }
  const histHtml = h => `<li class="ibx2-h ${toneOf(h.tone)}"><span class="ibx2-hl">${I(h.tone === "red" ? "alert" : "check")}<span>${esc(h.text)}</span></span></li>`;
  function picTile(w, id, p, e) {
    const url = p.fid && K().pictureUrl ? K().pictureUrl({ fileId: p.fid }) : "", time = tmz(+e.at, id);
    return `<button class="ibx2-pic${p.dark ? " dark" : ""}${url ? " has" : ""}" type="button" data-ibx="pic" data-id="${esc(id)}" data-ev="${esc(e.id)}" aria-label="${esc("Open the picture: " + p.label + ", " + time)}">${url ? `<img src="${esc(url)}" alt="">` : `${I("image")}<span>${esc(p.label)}</span>`}</button>`;
  }
  /* whether a morning text went because someone asked for it now: "you", "other" (another login), or "" (the helper's own time) */
  function sentByHand(w, id, e) {
    const day = SW.dayAt(+e.at, tzOf(id)), D = SW.textDayDoc(w, id, day) || {}, sn = SW.sendNowOf(w, id, day), near = t => +t > 0 && Math.abs(+t - +e.at) < 120000;
    if (sn && near(sn.doneAt)) return sn.by && sn.by !== ((SW.state.user || {}).uid || "") ? "other" : "you";
    return D.manual && near(D.morningAt) ? "you" : "";
  }
  function msgHtml(w, id, e) {
    const time = tmz(+e.at, id), first = firstOf(id), S = SW.textingSettings(w);
    if (e.dir === "out") {
      if (e.kind === "capped") return `<li class="ibx2-h red"><span class="ibx2-hl">${I("alert")}<span>${esc("Not sent: " + first + " got " + S.limit + " texts today · " + time)}</span></span></li>`;
      /* (a morning text sent from Send morning text now is no automatic one: "Sent by you", picture 13's "Texted 4:41, by you") */
      const fail = e.kind === "fail", hand = !fail && e.kind === "morning" ? sentByHand(w, id, e) : "";
      const lab = fail ? "Didn’t go through" : hand === "you" ? "Sent by you" : hand ? "Sent by hand" : OUTWORD[e.kind] || "Automatic";
      return `<li class="ibx2-m out${fail ? " fail" : ""}" data-ev="${esc(e.id)}"><p class="ibx2-lab">${esc(lab + " · " + time)}</p><p class="ibx2-b"><span class="sr-only">${esc(fail ? "Didn’t reach " + first + ": " : "To " + first + ": ")}</span>${esc(e.body)}</p>${fail && plainWhy(e.code, e.why) ? `<p class="ibx2-why">${esc(plainWhy(e.code, e.why))}</p>` : ""}</li>`;
    }
    const p = picOf(w, id, e), body = T(e.body);
    return `<li class="ibx2-m in" data-ev="${esc(e.id)}">${p ? picTile(w, id, p, e) : ""}${body ? `<p class="ibx2-b"><span class="sr-only">${esc(first)}: </span>${esc(body)}</p>` : ""}<p class="ibx2-t">${esc(time)}</p></li>`;
  }
  function threadHtml(w, c) {
    const id = c.id;
    if (!c.log.length && !c.hist.length && !c.items.length) return card("No texts yet", "Texts with " + firstOf(id) + " show here.");
    /* each item sits under the text it's about: the last one at or before its time (the driver's own text, or ours for a no-word or a failed text) */
    const ours = { noWord: 1, failedText: 1, offerWaiting: 1 }, theirs = { notWorking: 1, receipt: 1, mileage: 1, late: 1, question: 1, needFuel: 1, accident: 1, comingBack: 1 };
    const cards = {};
    /* (after the app's own answer to that text, if it answered at once: their words, the answer, then the card, as the pop-up has it) */
    const answers = (e, to) => !!e && e.dir === "out" && (e.kind === "reply" || e.kind === "comingBack") && +e.at >= +to.at - 2000 && +e.at <= +to.at + 180000;
    c.items.forEach(it => {
      let k = -1; c.log.forEach((e, i) => { if (+e.at > (+it.at || 0) + 3000) return; if (ours[it.kind] ? e.dir === "out" : !theirs[it.kind] || e.dir === "in") k = i; });
      if (k >= 0 && theirs[it.kind]) { const to = c.log[k]; while (answers(c.log[k + 1], to)) k++; }
      (cards[k] = cards[k] || []).push(it);
    });
    const out = []; let day = "", hi = 0;
    const pill = at => { const d = SW.dayAt(at, c.tz); if (d !== day) { day = d; out.push(`<li class="ibx2-day"><span>${esc(dayWord(d, c.today))}</span></li>`); } };
    const hist = until => { while (hi < c.hist.length && c.hist[hi].at <= until) { const h = c.hist[hi++]; pill(h.at); out.push(histHtml(h)); } };
    c.log.forEach((e, i) => { hist(+e.at); pill(+e.at); out.push(msgHtml(w, id, e)); (cards[i] || []).forEach(it => out.push(cardHtml(w, it))); });
    hist(Infinity);
    (cards[-1] || []).forEach(it => { pill(+it.at || SW.now()); out.push(cardHtml(w, it)); });
    return `<ol class="ibx-msgs ibx2-msgs" aria-label="${esc("Texts with " + nameOf(id))}">${out.join("")}</ol>`;
  }
  /* the conversation's own buttons: Text from my phone, Add time off, and "<Name> isn't coming today" while that can still be said */
  const canNotComing = dd => !!dd.works && !dd.inAt && !dd.notWorkingAt && SW.can("morning") && !SW.preview.on;
  function footHtml(w, id, dd) {
    const ph = phoneOf(id), first = firstOf(id), out = [];
    if (ph) out.push(prac() ? `<button class="btn second ibx2-fb" type="button" data-ibx="nosms">Text from my phone</button>` : `<a class="btn second ibx2-fb" href="sms:${esc(ph)}" data-ibx-link="sms">Text from my phone</a>`);
    if (SW.can("schedule") && !SW.preview.on) out.push(`<button class="btn second ibx2-fb" type="button" data-ibx="timeoff" data-id="${esc(id)}">Add time off</button>`);
    /* (not twice: when an item to do here already has "<Name> isn't coming", the foot leaves its own out) */
    const inCard = queue().some(it => it.driverId === id && (it.buttons || []).some(b => b && b.act === "notComing"));
    if (canNotComing(dd) && !inCard) out.push(`<button class="btn second ibx2-fb ibx2-wide" type="button" data-ibx="notcoming" data-id="${esc(id)}">${esc(first + " isn’t coming today")}</button>`);
    return out.length ? `<div class="ibx2-foot${out.length % 2 ? " odd" : ""}">${out.join("")}</div>` : "";
  }
  function convoPane(w, id) {
    const c = convo(w, id), dd = SW.driverDay(w, id, c.today), ph = phoneOf(id), first = firstOf(id);
    const sub = [dd.storeName, dd.truckUnit ? "truck " + dd.truckUnit : ""].filter(Boolean).join(" · ") || dd.label || "";
    const call = ph && !prac() ? `<a class="ibx2-call" href="tel:${esc(ph)}" data-ibx-link="tel" aria-label="${esc("Call " + first)}">${I("phone")}</a>`
      : `<button class="ibx2-call" type="button" data-ibx="${ph ? "nocall" : "nophone"}" data-id="${esc(id)}" aria-label="${esc((ph ? "Calls are off in practice" : "No phone number for " + first))}">${I("phone")}</button>`;
    return `<div class="ibx2-head ibx2-who"><span class="ibx2-hav" aria-hidden="true">${initialsOf(id)}</span><div class="ibx2-hx"><h2 class="ibx2-hn" id="ibxPaneT">${esc(nameOf(id))}</h2>${sub ? `<p class="ibx2-hs">${esc(sub)}</p>` : ""}</div>${call}</div>
<div class="ibx2-scroll" id="ibxScroll">${prac() ? simBand() : ""}${threadHtml(w, c)}</div>
${footHtml(w, id, dd)}`;
  }
  /* texts that can't be shown: still loading, a failure, or (a dispatcher) not shared */
  function textsState(w) {
    const xf = (w.xfail || {}).textlog || (w.xfail || {}).textdays;
    if (prac()) return "";
    if (xf === "denied" || (w.mode === "member" && w.textlog == null && !w.textdays)) return "denied";
    if (xf) return "failed";
    if (w.textlog == null || w.textdays == null) return "loading";
    return "";
  }
  function statePane(st, pickName) {
    const head = `<div class="ibx2-head ibx2-ah"><h2 class="ibx2-ht" id="ibxPaneT">${esc(pickName || "Action items")}</h2></div>`;
    if (st === "loading") return head + `<div class="ibx2-scroll" id="ibxScroll"><div class="ibx2-wait" aria-busy="true"><div class="spinner" role="status" aria-label="Loading texts"></div></div></div>`;
    if (st === "denied") return head + `<div class="ibx2-scroll" id="ibxScroll">${card("Driver texts aren’t shared with your login yet", "The owner’s texts and their Action items show here once the owner shares them.")}</div>`;
    return head + `<div class="ibx2-scroll" id="ibxScroll">${card("Texts couldn’t load", "Check the internet connection, then try again. Nothing was changed.", `<button class="btn second h48 ibx2-retry" type="button" data-act="retry">Try again</button>`)}</div>`;
  }

  /* ================= the page ================= */
  const pan = { open: false, closing: false };
  let inboxFrom = "", lastHtml = "", held = null;
  function page(pickId) {
    if (held && held.hash === location.hash && Date.now() < held.until && held.html) return held.html;
    held = null;
    const w = ws(), d = pickId ? driverOf(pickId) : null, pick = pickId ? (d ? pickId : "missing") : "actions";
    const tz = SW.textingSettings(w).tz, st = textsState(w), m = st ? { rows: [], quiet: [], count: 0 } : listModel(w);
    let pane;
    if (pick === "missing") pane = `<div class="ibx2-head ibx2-ah"><h2 class="ibx2-ht" id="ibxPaneT">Texts</h2></div><div class="ibx2-scroll" id="ibxScroll">${card("This driver isn’t in the tracker", "They may have been removed there.", `<a class="btn second h48 ibx2-retry" href="#/inbox" data-ibx="row" data-id="">Open Action items</a>`)}</div>`;
    else if (st) pane = statePane(st, d ? nameOf(pickId) : "");
    else pane = pick === "actions" ? actionsPane(w) : convoPane(w, pickId);
    const open = pan.open || pan.closing;
    const body = `<div class="ibx2${open ? " open" : ""}" id="ibx2" data-pick="${esc(pick)}">
<section class="ibx2-pane" id="ibxPane" aria-labelledby="ibxPaneT">${pane}</section>
<div class="ibx2-dim" data-ibx="fold" aria-hidden="true"></div>
${panelHtml(w, m, pick)}
<button class="ibx2-handle" id="ibxHandle" type="button" aria-controls="ibxPanel" aria-expanded="${open}" aria-label="${open ? "Fold the list back to the strip" : "Open the list of conversations"}"><i></i><i></i></button>
</div>`;
    lastHtml = SW.frame({ active: "inbox", top: { title: "Inbox", sub: "Driver texts · " + SW.dateLong(SW.parseYmd(SW.todayIn(tz))), back: inboxFrom || undefined, tile: { act: "ibx-search", icon: "search", label: "Search texts" } }, body });
    return lastHtml;
  }
  /* a button that did something stays green a moment where it was tapped before the list moves on (and red a little longer) */
  function holdPage(ms) { held = { hash: location.hash, html: lastHtml, until: Date.now() + ms }; }
  function release(ms) { if (!held) return; held.until = Date.now() + ms; setTimeout(() => { if (held && Date.now() >= held.until) { held = null; SW.set({}); } }, ms + 20); }

  /* the driver's own phone, read only (kept from batch 5): what reached it, both ways */
  function phonePage(id) {
    const w = ws(), d = driverOf(id), first = firstOf(id), back = "inbox/" + encodeURIComponent(id);
    if (!d) return SW.frame({ active: "inbox", top: { title: "Inbox", sub: "Texts", back: "inbox" }, body: card("This driver isn’t in the tracker", "They may have been removed there.") });
    const rows = [];
    let day = "";
    logOf(w, id).filter(e => e.kind !== "fail" && e.kind !== "capped").forEach(e => {
      const dd = SW.dayAt(+e.at, tzOf(id)); if (dd !== day) { day = dd; rows.push(`<li class="ibx2-day"><span>${esc(dayWord(dd, todayOf(id)) + " · " + tmz(+e.at, id))}</span></li>`); }
      const p = e.dir === "in" ? picOf(w, id, e) : null;
      rows.push(`<li class="ibx2-m ${e.dir === "in" ? "out" : "in"} ph">${p ? `<p class="ibx2-b">${esc(p.label)}</p>` : ""}${T(e.body) ? `<p class="ibx2-b">${esc(e.body)}</p>` : ""}</li>`);
    });
    return SW.frame({ active: "inbox", top: { title: "What " + first + " sees", sub: (prac() ? "Simulation" : "Preview") + " · Read only", back },
      body: `<div class="ibx2-phone">${prac() ? simBand() : ""}<div class="ibx2-card"><p class="t1">${esc(w.company || "Your company")}</p>${w.textingNumber ? `<p class="t2">${esc(SW.phoneText(w.textingNumber))}</p>` : ""}</div>${rows.length ? `<ol class="ibx2-msgs">${rows.join("")}</ol>` : card("No texts have reached " + first + "’s phone yet", "")}</div>` });
  }

  /* ================= ROUTES (the Inbox's addresses; main.js sends #/inbox… here) ================= */
  const loadingPage = () => SW.frame({ active: "inbox", top: { title: "Inbox", sub: "Driver texts" }, body: `<div class="empty" aria-busy="true"><div class="spinner" role="status" aria-label="Loading"></div></div>` });
  const failPage = () => { const w = ws(); return SW.frame({ active: "inbox", top: { title: "Inbox", sub: w.company || "Driver texts" }, body: `<div class="empty"><h2>${esc(w.dfail === "denied" ? "This account can’t open Dispatch" : "The inbox couldn’t load")}</h2><p>${esc(w.dfail === "denied" ? "Sign in with the account that owns the tracker." : "Check the internet connection, then try again. Nothing was changed.")}</p><button class="btn second h48" type="button" data-act="retry">Try again</button></div>` }); };
  SW.inboxView = r => {
    const w = ws();
    if (w.dfail) return ["inbox/fail", failPage];
    if (!w.dready) return ["inbox/loading", loadingPage];
    const a = r[1] || "";
    /* (group texts and closing a store here were taken out by the owner, Dec 20) */
    if (a === "group" || a === "actions") { setTimeout(() => SW.go("inbox", "replace"), 0); return ["inbox", () => page("")]; }
    if (a && r[2] === "phone") return ["inbox/p/" + a, () => phonePage(a)];
    return ["inbox", () => page(a)];
  };
  const oldTitle = SW.pageTitle;
  SW.pageTitle = key => (key === "inbox" || key.indexOf("inbox/") === 0 ? (key.indexOf("inbox/p/") === 0 ? "What " + firstOf(key.slice(8)) + " sees" : "Inbox") : oldTitle ? oldTitle(key) : "");
  /* Back shows when the Inbox was opened from another page (a driver's texts from Morning), not from its tab */
  let prevHash = location.hash, tabAt = 0;
  document.addEventListener("click", e => { if (e.target.closest && e.target.closest("#app .tabs .tab, #app .rail .ri")) tabAt = Date.now(); }, true);
  addEventListener("hashchange", () => {
    const h = location.hash, was = prevHash; prevHash = h;
    if (!/^#\/inbox(\/|\?|$)/.test(h)) { inboxFrom = ""; pan.open = false; return; }
    if (/^#\/inbox(\/|\?|$)/.test(was)) return;
    inboxFrom = Date.now() - tabAt < 1500 || !was ? "" : was.replace(/^#\/?/, "").split("?")[0];
  });

  /* ================= the strip: drag it out into the full list, fold it back (the demo's own numbers) ================= */
  const STRIP = 76, wide = () => { try { return matchMedia("(min-width: 1024px)").matches; } catch (e) { return false; } };
  const parts = () => ({ root: document.getElementById("ibx2"), panel: document.getElementById("ibxPanel"), dim: document.querySelector("#ibx2 > .ibx2-dim"), handle: document.getElementById("ibxHandle") });
  const shutOf = p => Math.max(0, (p.panel ? p.panel.offsetWidth : 335) - STRIP);
  /* p: 0 folded to the strip, 1 open; while dragging it follows the finger (no easing); on release it springs to an end */
  function setP(p, animate) {
    const e = parts(); if (!e.root || !e.panel) return;
    [e.panel, e.dim, e.handle].forEach(x => { if (x) x.classList.toggle("anim", !!animate); });
    if (wide()) { [e.panel, e.dim, e.handle].forEach(x => { if (x) x.removeAttribute("style"); }); e.root.classList.add("open"); return; }
    const shut = shutOf(e);
    e.panel.style.clipPath = "inset(0 " + Math.round(shut * (1 - p)) + "px 0 0)";
    e.panel.style.boxShadow = p > 0.02 ? "8px 0 28px rgba(10,26,51," + (0.3 * p).toFixed(2) + ")" : "none";
    if (e.dim) { e.dim.style.opacity = p.toFixed(2); e.dim.style.pointerEvents = p > 0.5 ? "auto" : "none"; }
    if (e.handle) e.handle.style.transform = "translateX(" + Math.round(shut * p) + "px)";
    e.root.classList.toggle("open", p > 0.5);
    if (animate) { clearTimeout(setP.t); setP.t = setTimeout(() => [e.panel, e.dim, e.handle].forEach(x => { if (x) x.classList.remove("anim"); }), 460); }
  }
  SW.inboxPanel = () => ({ open: pan.open });
  function snap(open, o) {
    pan.open = !!open; pan.closing = false;
    setP(open ? 1 : 0, !!(K().moving && K().moving()));
    const h = document.getElementById("ibxHandle");
    if (h) { h.setAttribute("aria-expanded", String(!!open)); h.setAttribute("aria-label", open ? "Fold the list back to the strip" : "Open the list of conversations"); }
    if (open && o && o.search) setTimeout(() => { const q = document.getElementById("ibxq"); if (q) q.focus({ preventScroll: true }); }, 0);
    if (o && o.say !== false) SW.say(open ? "The list of conversations is open" : "The list is folded back to the strip");
  }
  SW.inboxSnap = snap;
  let drag = null;
  document.addEventListener("pointerdown", e => {
    const h = e.target.closest && e.target.closest("#ibxHandle"); if (!h || wide() || (e.pointerType === "mouse" && e.button !== 0)) return;
    drag = { x0: e.clientX, p0: pan.open ? 1 : 0, moved: false, id: e.pointerId, h };
    try { h.setPointerCapture(e.pointerId); } catch (err) { /* (a pointer the page can't hold still drags) */ }
  });
  document.addEventListener("pointermove", e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x0; if (Math.abs(dx) > 4) drag.moved = true;
    if (!drag.moved) return;
    const shut = shutOf(parts()) || 1;
    setP(Math.max(0, Math.min(1, drag.p0 + dx / shut)), false);
  });
  const letGo = (e, cancel) => {
    const g = drag; if (!g || (e && e.pointerId !== g.id)) return; drag = null;
    if (cancel) { snap(pan.open, { say: false }); return; }
    if (!g.moved) { snap(!pan.open); return; }
    const shut = shutOf(parts()) || 1, p = Math.max(0, Math.min(1, g.p0 + (e.clientX - g.x0) / shut));
    snap(p > 0.5);
  };
  document.addEventListener("pointerup", e => letGo(e, false));
  document.addEventListener("pointercancel", e => letGo(e, true));
  /* (a tap is answered on pointerup; a click with no pointer, from a screen reader or a switch, opens or folds it here) */
  document.addEventListener("click", e => { if (!e.target.closest || !e.target.closest("#ibxHandle")) return; e.preventDefault(); if (e.detail === 0) snap(!pan.open); });
  document.addEventListener("keydown", e => {
    const h = e.target.closest && e.target.closest("#ibxHandle");
    if (h && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); snap(!pan.open); return; }
    if (e.key === "Escape" && pan.open && document.getElementById("ibx2") && !SW.sheet.isOpen()) { e.preventDefault(); snap(false); const hh = document.getElementById("ibxHandle"); if (hh) hh.focus(); }
  });

  /* ---------- searching the list (names and the words of their texts) ---------- */
  function applySearch() {
    const box = document.getElementById("ibxRows"); if (!box) return;
    const words = norm(query).split(" ").filter(Boolean); let n = 0;
    box.querySelectorAll(".ibx2-row[data-search]").forEach(r => { const hit = words.length ? words.every(x => r.dataset.search.indexOf(x) >= 0) : !r.classList.contains("quiet"); r.hidden = !hit; if (hit) n++; });
    const none = box.querySelector(".ibx2-nomatch");
    if (none) { const empty = words.length && !n; none.hidden = !empty; none.textContent = empty ? "No texts match “" + T(query) + "”" : ""; }
  }
  document.addEventListener("input", e => { if (!e.target || e.target.id !== "ibxq") return; query = e.target.value; applySearch(); });

  /* ================= after each drawing: the strip's state, the scroll, the place ================= */
  const scrolls = {}, atEnd = {};
  let shownPick = null, sizes = null;
  const nearEnd = sc => sc.scrollHeight - sc.scrollTop - sc.clientHeight < 40;
  function beforeDraw() {
    const root = document.getElementById("ibx2"); if (!root) return;
    const sc = document.getElementById("ibxScroll"), rows = document.getElementById("ibxRows"), pick = root.dataset.pick;
    if (sc) scrolls[pick] = sc.scrollTop;
    if (rows) scrolls["rows"] = rows.scrollTop;
  }
  /* a conversation stays with its newest text while the reader is there, even as the letters or a picture finish loading */
  document.addEventListener("scroll", e => { const sc = document.getElementById("ibxScroll"), root = document.getElementById("ibx2"); if (sc && root && e.target === sc && root.dataset.pick !== "actions") atEnd[root.dataset.pick] = nearEnd(sc); }, true);
  function keepEnd(sc, pick) {
    if (sizes) sizes.disconnect();
    if (typeof ResizeObserver !== "function" || pick === "actions") return;
    sizes = new ResizeObserver(() => { if (atEnd[pick] && document.getElementById("ibxScroll") === sc) sc.scrollTop = sc.scrollHeight; });
    sizes.observe(sc); [...sc.children].forEach(c => sizes.observe(c));
  }
  function afterDraw() {
    const root = document.getElementById("ibx2");
    if (!root) { shownPick = null; return; }
    const top = document.querySelector("#app .top"), dt = document.querySelector("#app .dtitle");
    const topY = top && top.offsetHeight ? top.getBoundingClientRect().bottom : dt && dt.offsetHeight ? dt.getBoundingClientRect().bottom + 20 : 0;
    document.documentElement.style.setProperty("--ibx-top", Math.max(0, Math.round(topY)) + "px");
    setP(pan.open || pan.closing ? 1 : 0, false);
    if (pan.closing) { pan.closing = false; requestAnimationFrame(() => requestAnimationFrame(() => snap(false, { say: false }))); }
    applySearch();
    const pick = root.dataset.pick, sc = document.getElementById("ibxScroll"), rows = document.getElementById("ibxRows");
    if (rows && scrolls["rows"] != null) rows.scrollTop = scrolls["rows"];
    if (sc) {
      if (pick !== shownPick) {
        const qs = new URLSearchParams(location.hash.split("?")[1] || ""), at = qs.get("at"), msg = at ? [...sc.querySelectorAll("[data-ev]")].find(x => x.dataset.ev === at) : null;
        /* (opened from Action items: the item's card in view, with the text it's about just above it) */
        const iq = qs.get("item"), card = iq && !msg ? [...sc.querySelectorAll(".ibx2-todo[data-item]")].find(x => x.dataset.item === iq) : null;
        if (msg) { sc.scrollTop = Math.max(0, msg.offsetTop - 14); msg.classList.add("hl"); atEnd[pick] = false; }
        else if (card) { const top = (card.previousElementSibling || card).offsetTop - 14, bottom = card.offsetTop + card.offsetHeight + 14; sc.scrollTop = Math.max(0, Math.min(top, bottom - sc.clientHeight)); atEnd[pick] = nearEnd(sc); }
        else { sc.scrollTop = pick === "actions" ? 0 : sc.scrollHeight; atEnd[pick] = pick !== "actions"; }
        if (shownPick != null) SW.say(pick === "actions" ? "Action items" : pick === "missing" ? "This driver isn’t in the tracker" : "Texts with " + nameOf(pick));
      } else if (pick !== "actions" && atEnd[pick]) sc.scrollTop = sc.scrollHeight;
      else if (scrolls[pick] != null) sc.scrollTop = scrolls[pick];
      keepEnd(sc, pick);
    }
    shownPick = pick;
  }
  SW.watch(() => { beforeDraw(); queueMicrotask(afterDraw); });
  addEventListener("resize", () => { if (document.getElementById("ibx2")) queueMicrotask(afterDraw); });

  /* ================= taps ================= */
  document.addEventListener("click", e => {
    const app = document.getElementById("app"); if (!app || !e.target.closest) return;
    /* the navy top's search: the full list opens with the search box ready */
    const tile = e.target.closest("[data-g='ibx-search']");
    if (tile && app.contains(tile)) { if (wide()) { const q = document.getElementById("ibxq"); if (q) q.focus(); } else snap(true, { search: true }); return; }
    const b = e.target.closest("[data-ibx]"); if (!b || !app.contains(b)) return;
    const what = b.dataset.ibx;
    if (what === "row") {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      if (pan.open && !wide()) { pan.open = false; pan.closing = true; }
      /* (an Action item opens the conversation at that item: ?item=) */
      const id = b.dataset.id || "", to = (id ? "inbox/" + encodeURIComponent(id) : "inbox") + (id && b.dataset.item ? "?item=" + encodeURIComponent(b.dataset.item) : "");
      if (location.hash === "#/" + to) { shownPick = null; SW.set({}); } else SW.go(to, /^#\/inbox(\/|\?|$)/.test(location.hash) ? "replace" : undefined);
      return;
    }
    if (what === "fold") { snap(false); return; }
    if (what === "act") { runButton(b); return; }
    if (what === "timeoff") { timeOffSheet(b.dataset.id); return; }
    /* (joined, Dec 20) the same window as the card's and the bubble's: Morning's, when it's there */
    if (what === "notcoming") { const id = b.dataset.id; if (SW.am && typeof SW.am.open === "function") { SW.am.open("notComing", id); return; } notComingSheet(id, todayOf(id), () => SW.notComing(ws(), id, todayOf(id))); return; }
    if (what === "nocall" || what === "nosms") { SW.toast(what === "nocall" ? "Calls are off in practice." : "Texts are off in practice."); return; }
    if (what === "nophone") { SW.toast("There’s no phone number for " + firstOf(b.dataset.id) + " in the tracker."); return; }
    if (what === "pic") { pictureSheet(b.dataset.id, b.dataset.ev); return; }
  });
  /* an item's button in the list or the conversation: the same SW.itemActs the bubble uses */
  const tapping = new Set();
  function runButton(b) {
    if (b.classList.contains("busy") || b.getAttribute("aria-disabled") === "true") return;
    const it = items().find(x => x.id === b.dataset.item), act = b.dataset.act, fn = (SW.itemActs || {})[act];
    if (!it) return;
    if (!fn) { SW.fail("inbox button", new Error("nothing answers " + act), "That button isn’t ready yet."); return; }
    const key = it.id + "|" + act; if (tapping.has(key)) return; tapping.add(key);
    const where = b.dataset.where === "convo" ? "the conversation" : "Action items";
    holdPage(8000); K().busy(b);
    Promise.resolve().then(() => fn(it, { where, btn: b })).then(r => {
      tapping.delete(key); K().busy(b, false);
      if (r && r.answer && !r.close) { K().answer(b, r.answer); release(700); } else { held = null; SW.set({}); }
    }, err => {
      tapping.delete(key); K().busy(b, false);
      K().answer(b, (err && (err.say || err.why)) || "Didn’t go: try again", { tone: "fail" }); SW.fail("inbox " + act, err); release(1600);
    });
  }
  /* a picture, bigger, with what the app read from it */
  function pictureSheet(id, evId) {
    const w = ws(), e = logOf(w, id).find(x => x.id === evId); if (!e) return;
    const p = picOf(w, id, e) || { label: "Picture" }, url = p.fid && K().pictureUrl ? K().pictureUrl({ fileId: p.fid }) : "";
    SW.sheet.open({ title: p.label, desc: nameOf(id) + " · " + dayWord(SW.dayAt(+e.at, tzOf(id)), todayOf(id)) + " " + tmz(+e.at, id),
      body: `<div class="ibx2-spic big${url ? "" : " none"}">${url ? `<img src="${esc(url)}" alt="${esc(p.label + " from " + nameOf(id))}">` : `${I("image")}<span>The picture isn’t on this phone</span>`}</div>${p.read ? `<div class="ibx2-read">${I("check")}<p class="r1">${esc("Read from the picture: " + p.read)}</p></div>` : ""}`,
      actions: `<button class="btn second h48" type="button" data-sheet="close" data-first style="flex:1 1 auto">Close</button>` });
  }

  /* ================= Add time off from a text (picture 42) ================= */
  const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], WDOW = { mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 };
  const DATE_RX = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? ?(\d{1,2})\b|\b(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?\b|\b(next )?(mon|tues?|wed(?:nes)?|weds|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?\b|\b(today|tonight|tomorrow|tmrw|tmr|tomorow|tommorow)\b|(?:\b(?:through|thru|to|until|till|til)\b|-|–) ?(?:the )?(\d{1,2})\b(?! ?(?:am|pm|:|\/|\d))/g;
  /* the days a text names ("Wed through Sat", "Dec 28 - 30", "12/28 and 12/29", "tomorrow", "next Friday"), counted from today */
  SW.datesFromText = (text, today) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(today || ""))) return null;
    const s = String(text || "").toLowerCase().replace(/[’']/g, "").replace(/(\d+)(?:st|nd|rd|th)\b/g, (a, n) => n), ty = +today.slice(0, 4), found = [];
    const mk = (y, mo, d) => { const dt = new Date(y, mo, d); return dt.getDate() === d ? SW.ymd(dt) : ""; };
    const near = (mo, d) => { if (mo < 0 || mo > 11) return ""; const a = mk(ty, mo, d); return a && a < SW.addDays(today, -30) ? mk(ty + 1, mo, d) : a; };
    const nextDow = (from, dow) => { let d = from; for (let i = 0; i < 7; i++) { if (SW.dow(d) === dow) return d; d = SW.addDays(d, 1); } return d; };
    let m, base = today, prev = null;
    DATE_RX.lastIndex = 0;
    while ((m = DATE_RX.exec(s))) {
      let day = "", kind = "date";
      if (m[1]) day = near(MON.indexOf(m[1]), +m[2]);
      else if (m[3]) day = near(+m[3] - 1, +m[4]);
      else if (m[6]) { kind = "weekday"; const from = m[5] ? SW.addDays(today, 7 - SW.dow(today)) : base < today ? today : base; day = nextDow(from, WDOW[m[6].slice(0, 3)]); }
      else if (m[7]) { kind = "rel"; day = /^to(day|night)$/.test(m[7]) ? today : SW.addDays(today, 1); }
      else if (m[8]) { if (!prev || prev.kind !== "date") continue; const p = SW.parseYmd(prev.day); day = mk(p.getFullYear(), p.getMonth(), +m[8]); if (day && day < prev.day) day = mk(p.getFullYear(), p.getMonth() + 1, +m[8]); }
      if (!day) continue;
      prev = { day, kind }; found.push(prev); base = day;
    }
    if (!found.length) return null;
    const days = found.map(x => x.day).sort(), from = days[0], to = days[days.length - 1];
    if (from < today || SW.addDays(from, 62) < to) return null;
    return { from, to };
  };
  /* a text that asks for time off (so a question about a truck "today" isn't read as days off) */
  const OFF_WORDS = /\b(off|vacation|vacay|holiday|pto|leave|sick|appointment|appt|doctor|dentist|funeral|wedding|court|family|cant|cannot|wont|unavailable|not (?:be )?(?:able|available|working|coming|there|in))\b/;
  let toForm = null;
  function timeOffSheet(id) {
    if (!driverOf(id)) return;
    const w = ws(), today = todayOf(id), log = logOf(w, id).filter(e => e.dir === "in" && T(e.body) && !e.old).reverse();
    const asks = log.filter(e => OFF_WORDS.test(norm(e.body))), said = asks.find(e => SW.datesFromText(e.body, today)) || asks[0] || null;
    const guess = said ? SW.datesFromText(T(said.body), today) : null;
    const f = toForm = { id, from: guess ? guess.from : "", to: guess ? guess.to : "", said: said ? T(said.body) : "", asked: said ? +said.at : 0, mark: SW.newId("m"), entry: SW.newId("aw"), touched: false, busy: false };
    SW.sheet.open({ title: "Add time off", cls: "ibx2-to", body: toBody(f, today), dirty: () => !!f.touched,
      /* (with the dates read from the text, Save is what comes next; otherwise the first day to pick) */
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="save" id="ibxToSave"${f.from ? " data-first" : ""}>Save time off</button>`,
      onAct: (act, el) => { if (act === "save") saveTimeOff(f, el); }, onClose: () => { if (toForm === f) toForm = null; } });
  }
  const dateField = (id, label, v, min) => `<label class="fld ibx2-date"><span class="fl">${esc(label)}</span><span class="ctl sel"><span class="ibx2-dic" aria-hidden="true">${I("calendar")}</span><span class="sv${v ? "" : " ph"}" aria-hidden="true">${esc(v ? shortDay(v) : "Pick a day")}</span><input class="pick" type="date" id="${id}" value="${esc(v)}" min="${esc(min)}" aria-label="${esc(label)}" aria-describedby="${id}E"></span><span class="ferr" id="${id}E" hidden></span></label>`;
  function toBody(f, today) {
    return (f.said ? `<div class="ibx2-from"><p class="k">${esc("From " + firstOf(f.id) + "’s text")}</p><p class="q">“${esc(f.said)}”</p></div>` : "")
      + dateField("ibxToFrom", "From", f.from, today) + dateField("ibxToTo", "Through", f.to, f.from || today)
      + `<div id="ibxToN" aria-live="polite">${toNotice(f)}</div><p class="ibx2-serr" id="ibxSerr" role="alert" hidden></p>`;
  }
  /* what the days mean before saving: the route's days with no driver, a closed store, a route that won't run already */
  function toNotice(f) {
    if (!f.from) return "";
    const w = ws(), id = f.id, first = firstOf(id), to = f.to && f.to >= f.from ? f.to : f.from, days = [];
    for (let d = f.from, i = 0; d <= to && i < 63; d = SW.addDays(d, 1), i++) days.push(d);
    const roles = days.map(d => [d, SW.dayRoles(w, d, { real: true })[id] || null]);
    const need = roles.filter(x => x[1] && x[1].works).map(x => x[0]), closed = roles.filter(x => x[1] && x[1].why === "closed").map(x => x[0]);
    const wont = roles.filter(x => x[1] && x[1].why === "wontRun").map(x => x[0]), list = ds => (days.length <= 7 ? ds.map(d => SW.DAYS[SW.dow(d)]).join(", ") : "on " + SW.plural(ds.length, "day"));
    const role = (roles.find(x => x[1] && x[1].route) || [])[1], route = (role && role.route) || SW.routeName(w, id, (driverOf(id) || {}).storeId);
    const lines = closed.map(d => shortDay(d) + " is closed.").concat(wont.length ? [(wont.length === 1 ? shortDay(wont[0]) : list(wont)) + ": the route won’t run already."] : []).concat([first + " gets no texts these days."]);
    return need.length ? noteBox("amber", "calendar", route + " needs a driver " + list(need), lines.join(" ")) : noteBox("gray", "calendar", first + " doesn’t drive these days", lines.join(" "));
  }
  document.addEventListener("change", e => {
    const el = e.target, f = toForm; if (!f || !el || (el.id !== "ibxToFrom" && el.id !== "ibxToTo") || !document.getElementById("sheet")) return;
    f.touched = true;
    if (el.id === "ibxToFrom") { f.from = el.value || ""; if (f.from && (!f.to || f.to < f.from)) f.to = f.from; }
    else f.to = el.value || "";
    const draw = (id, v) => { const i = document.getElementById(id); if (!i) return; i.value = v; const sv = i.parentNode.querySelector(".sv"); if (sv) { sv.textContent = v ? shortDay(v) : "Pick a day"; sv.classList.toggle("ph", !v); } const er = document.getElementById(id + "E"); if (er) er.hidden = true; };
    draw("ibxToFrom", f.from); draw("ibxToTo", f.to);
    const t = document.getElementById("ibxToTo"); if (t) t.min = f.from || todayOf(f.id);
    const n = document.getElementById("ibxToN"); if (n) n.innerHTML = toNotice(f);
  });
  /* a tap on a date opens the phone's own date picker (the box is see-through over the drawn date) */
  document.addEventListener("click", e => { const t = e.target.closest && e.target.closest("#ibxToFrom, #ibxToTo"); if (t && typeof t.showPicker === "function") { try { t.showPicker(); } catch (err) { /* (a picker that can't open from here: the box still takes a typed date) */ } } });
  function saveTimeOff(f, el) {
    if (f.busy) return;
    const w = ws(), to = f.to || f.from, probs = SW.timeOffProblems(w, { driverId: f.id, from: f.from, to });
    const bad = (id, msg) => { const er = document.getElementById(id + "E"); if (er) { er.textContent = msg; er.hidden = !msg; } };
    bad("ibxToFrom", probs.from || ""); bad("ibxToTo", probs.to || "");
    if (probs.from || probs.to) { const x = document.getElementById(probs.from ? "ibxToFrom" : "ibxToTo"); if (x) x.focus(); return; }
    const err = document.getElementById("ibxSerr"), say = m => { if (err) { err.textContent = m; err.hidden = !m; } };
    if (prac()) { SW.sheet.close(true); SW.toast("Practice: nothing is saved"); return; }
    if (!SW.can("schedule") || SW.preview.on) { say(SW.blockedWhy("schedule")); return; }
    f.busy = true; K().busy(el); say("");
    SW.data.commit([SW.timeOffAddWrite(w, f.id, { id: f.entry, from: f.from, to, why: f.said ? "Texted: “" + f.said.slice(0, 140) + "”" : "", asked: f.asked || 0 })], f.mark).then(() => {
      f.busy = false; SW.sheet.close(true);
      const msg = "Saved: " + firstOf(f.id) + "’s time off, " + rangeText(f.from, to);
      SW.toast(msg, { label: "Undo", run: () => undoTimeOff(f) }); SW.say(msg);
      if (typeof SW.timeOffNext === "function") { try { SW.timeOffNext(f.id, f.entry); } catch (e) { SW.fail("after time off", e); } }
    }, e => { f.busy = false; K().busy(el, false); say(WHY[(e && e.code) || ""] || "Didn’t save. Check the connection and try again."); SW.fail("save time off", e); });
  }
  function undoTimeOff(f) {
    SW.data.commit([SW.timeOffRemoveWrite(ws(), f.id, f.entry)], SW.newId("m")).then(() => SW.toast("Time off taken back"), e => SW.fail("undo time off", e, "Couldn’t take it back. Try again from the Schedule."));
  }

  /* ================= SW.routeReport: a route report by text, read from the batch-5 events (Review the day uses it) ================= */
  const wordOf = e => { const x = String(e.word || "other"); return x.toLowerCase() === "other" ? "other" : x.toUpperCase(); };
  const hasData = e => !!e.data && typeof e.data === "object" && ["miles", "stops", "fuel"].some(k => e.data[k] != null && e.data[k] !== "");
  const hasMedia = e => Array.isArray(e.media) && e.media.some(m => m && (m.name || m.type));
  function reportOf(msgs, day) {
    if (!day) return null;
    const today = msgs.filter(e => e.day === day);
    const i0 = today.findIndex(e => (e.kind === "reply" && wordOf(e) === "DONE") || (e.kind === "text" && e.step === "finish"));
    if (i0 < 0) return null;
    const parts2 = today.slice(i0).filter(e => e.kind === "reply" && (hasData(e) || hasMedia(e)));
    if (!parts2.length) return null;
    const vals = { miles: null, stops: null, fuel: null };
    parts2.forEach(e => { if (hasData(e)) Object.keys(vals).forEach(k => { const v = e.data[k]; if (v != null && v !== "" && isFinite(Number(v))) vals[k] = Number(v); }); });
    return { start: today[i0], parts: parts2, vals, pics: parts2.filter(hasMedia), words: parts2.filter(e => T(e.body)), ids: new Set(parts2.map(e => e.id)), last: parts2[parts2.length - 1] };
  }
  SW.routeReport = (w, g, driverId, day) => {
    if (!g || !day) return null;
    const p = !!SW.practiceFor(g.id) && SW.practice.day === day, now = SW.nowFor(g.id, day);
    return reportOf(SW.threadFor(w, driverId, p ? { practice: true } : null).filter(e => e.at <= now && (e.kind === "text" || e.kind === "reply")), day);
  };
})(window.SW);
