/* SolidWave Dispatch v2 (Dec 20, 2026): the records Dispatch owns for texting, and what it hands the texting helper.
   The agreed split: Dispatch owns work days, time off, closed days, covers, backups, Won't run and the text to the contractor, every
   texting setting and the words of every text, each driver's texting (on or off, morning text time, ask which truck), reviewing and
   OK'ing texted days, and writing the texting list the helper reads. The tracker keeps the drivers and their info, the money, and the
   records of what happened. Nothing here draws a page, and nothing here texts anyone: the texting helper (the tracker's
   functions/texts.js) sends every text.

   Where things are kept (all under users/{uid}; "v" ones save through SW.data.commit, version-checked, one tap one save):
     dispatchSettings/texting  v   { live (texting on: the owner's switch), confirmed, terms, number, ownerPhone, eveningAt "HH:MM",
                                     morningAt (the company's usual morning text time), remindMin, alertMin, fuelRemindMin, lateWaitMin,
                                     offerMin, fuelMax, tz, routeDays [0..6], msgs { key: the owner's own words }, copiedAt, copiedFrom }
     dispatchPeople/{driverId} v   { away: [time off, as before], texting: { on, at "HH:MM" or "" (the store's), ask, tz }, week: [0..6] }
     dispatchStores/{storeId}  v   { group, start, trucks, truckIds (as before), textAt "HH:MM" (its morning text), contact { id, name,
                                     phone, email, at, by } (the contractor's contact, picked from the store's contacts in the tracker) }
     dispatchDays/{gid}_{day}  v   closed [storeId] (+ closedNote), noRun [...] and the saved plan, as before (day.js)
     dispatchPay/company       v   { backup (a backup's pay a day), showUpOn, showUp (what a driver gets for coming in and being sent
                                     home) }; each group's dispatchPay/{gid}.standby follows backup (the older pages read it). Money:
                                     only the owner, and dispatchers with the money switch
     dispatchDone/{itemId}     v   { at, by, where, day, kind, driverId, act, note }: an Action item done anywhere is done everywhere
     texting/roster                the texting list the helper reads (SW.rosterFor), written by Dispatch only, whenever it changes
     texting/offers                { offerId: { driverId, forDriverId, routeName, storeName, day, start, expiresAt, status, by, at,
                                     gid, slotKey, storeId, text, where (+ bundle, days for one text on several days) } }: the helper
                                     texts each "new" one with its text and sets status. (Joined, Dec 20) the owner's Keep or Give it
                                     back goes on the taken offer as keep / release { at, by, tell "text" | "call", text }; the helper
                                     texts it and writes doneAt, or failed with why (SW.decisionOf)
     texting/sendNow               { driverId: { at, by, day } }: send that driver's morning text right away (the helper sets doneAt)
     texting/tell                  read only, for older entries: nothing writes it any more (the helper never read it)
     textdays/{day}_{driverId}     the helper's texted day; Dispatch adds okAt/okBy (OK), hand (a check-in entered by hand), back (a
                                     route kept or given back), showUp (show-up pay for that day), fuel/odo fixes, needFuel.seenAt
   texting/* and textdays are saved with SW.data.change: read and saved in one go, so the helper's change a moment before is kept.
   In practice (SW.practice.on) every save here goes into this page's memory instead (SW.practiceData): no texts, nothing saved, the
   tracker never changes. The texting list is always worked out from the real records. */
"use strict";
(function (SW) {
  const T = s => String(s == null ? "" : s).trim();
  const clean = o => JSON.parse(JSON.stringify(o));
  const META = ["id", "v", "mark", "by", "updated"];
  const strip = d => { const o = {}; Object.keys(d || {}).forEach(k => { if (META.indexOf(k) < 0) o[k] = d[k]; }); return o; };
  const plain = x => !!x && typeof x === "object" && !Array.isArray(x);
  const WS = ws => ws || SW.state.ws || {};
  const me = () => (SW.state.user || {}).uid || "";
  const hhmm = v => { const n = SW.mins(T(v)); return n == null ? "" : SW.hm(n); };
  const driverOf = (w, id) => (w.drivers || []).find(d => d && d.id === id) || null;
  const storeOf = (w, sid) => (w.stores || []).find(s => s && s.id === sid) || null;
  const uniq = list => [...new Set(list)];
  const straight = s => String(s || "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"');

  /* what Dispatch reads now: the tracker's runs and check-ins (marked days, trucks' last readings and trucks), the helper's texted days,
     its texts both ways (8 days back), and the done marks */
  ["run", "checkin"].forEach(t => { if (SW.RECORD_TYPES.indexOf(t) < 0) SW.RECORD_TYPES.push(t); });
  [["textdays", "textdays", true], ["textlog", "textlog", "at"], ["dispatchDone", "dispatchDone", true]].forEach(x => { if (!SW.EXTRA_COLLS.some(e => e[0] === x[0])) SW.EXTRA_COLLS.push(x); });

  /* a value worked out once for one workspace copy (the copy is new with every change, so nothing goes stale) */
  const memo = new WeakMap();
  const cached = (w, key, f) => { if (!w || typeof w !== "object") return f(); let m = memo.get(w); if (!m) { m = {}; memo.set(w, m); } if (!(key in m)) m[key] = f(); return m[key]; };

  /* ---------- every text and its words (More › Texts): the tracker's texts, as the helper sends them today, then the new ones ----------
     must: what each text has to keep (the owner, Dec 16: "the text messages should always be CLEAR IN WHAT THE DRIVER NEEDS TO RESPOND
     WITH"); a text that needs no answer says "No reply needed". The sign-up texts stay as the texting company approved them */
  SW.TEXTS = [
    { key: "askMiles", name: "Mileage", group: "checkin", must: ["PICTURE", "NOT WORKING"], def: "{Company}: Good morning {First Name}. When you get to work and park, reply with a PICTURE of your mileage.\nNot working today? Text NOT WORKING" },
    { key: "askTruck", name: "Truck", group: "checkin", must: ["{Truck Line}"], def: "Which truck are you in today? Reply {Truck Line}" },
    { key: "askRoutes", name: "Routes", group: "checkin", must: ["SCREENSHOTS", "NUMBER"], def: "Now send SCREENSHOTS of today's routes, then text the NUMBER of routes today, like 1 or 2." },
    { key: "askFuel", name: "Fuel", group: "checkin", must: ["NEED FUEL", "NO"], def: "Do you need fuel today? Reply NEED FUEL and about how much, like NEED FUEL 150. No fuel needed? Reply NO." },
    { key: "remind", name: "Reminder", group: "replies", must: ["{Missing}", "NOT WORKING"], def: "{First Name}, we still need {Missing}.\nNot working today? Text NOT WORKING" },
    { key: "allDone", name: "All done", group: "replies", must: [], def: "You're all checked in, {First Name}. Thanks! Need fuel later? Text NEED FUEL. Not working after all? Text NOT WORKING." },
    { key: "fuel", name: "Receipt", group: "replies", must: ["PICTURE"], def: "Got it, we know you need fuel. After you fill up and park, reply with a PICTURE of the receipt." },
    { key: "notWorking", name: "Not working", group: "replies", must: ["WORKING"], def: "Got it, you're not working today. No reply needed. Mistake? Text WORKING" },
    { key: "working", name: "Working", group: "replies", must: [], def: "Got it, you're working today." },
    { key: "truckUnknown", name: "Wrong truck", group: "replies", must: ["CONFIRM", "TRUCK"], def: "TRUCK {Truck} isn't one of our trucks. If {Truck} is right, reply CONFIRM {Truck}. If not, reply with the right one, like TRUCK {Example Truck}" },
    { key: "accident", name: "Accident", group: "replies", must: [], def: "If anyone is hurt, call 911 now. Then call {Owner Phone}." },
    { key: "passedOn", name: "Passed on", group: "replies", must: [], def: "Got your message and passed it on. No reply needed." },
    /* (joined, Dec 20) the texting helper's answer to "running late" (functions/texts.js MSG.late), so the owner sees and owns its words */
    { key: "late", name: "Running late", group: "replies", must: ["PICTURE"], def: "Got it, {First Name}. When you get there and park, reply with a PICTURE of your mileage." },
    /* (Dec 20) covering a route: the offer, a late TAKE, a driver coming after all, and the route kept or given back */
    /* (joined, Dec 20) the words of picture 02, the same as the texting helper's own (functions/texts.js MSG.offer) */
    { key: "offer", name: "Route offer", group: "covers", must: ["TAKE", "NO"], def: "Can you drive {Route} at {Store} today? Start {Start Time}. Reply TAKE to drive it or NO." },
    /* (Dec 20, the Schedule's Find a driver, picture 25) an offer for days ahead: one text for all its days */
    { key: "offerLater", name: "Route offer, days ahead", group: "covers", must: ["TAKE", "NO"], def: "{Company}: Can you drive {Route} at {Store} on {Days}? Start {Start Time}. Reply TAKE to drive {Take What} or NO." },
    /* (joined, Dec 20) the helper's answers to an offer (MSG.offerTaken, offerTakenLater, offerNo, offerEnded), the owner's words too */
    { key: "offerTaken", name: "Route taken, today", group: "covers", must: ["PICTURE"], def: "Thanks, {First Name}. You're driving {Route} at {Store} today. Start {Start Time}. When you get there and park, reply with a PICTURE of your mileage." },
    { key: "offerTakenLater", name: "Route taken, days ahead", group: "covers", must: ["No reply needed"], def: "Thanks, {First Name}. You're driving {Route} at {Store} {Day}. Start {Start Time}. You'll get the check-in texts that morning. No reply needed." },
    { key: "offerNo", name: "Offer passed", group: "covers", must: ["No reply needed"], def: "Got it, thanks. No reply needed." },
    { key: "offerEnded", name: "Offer ended", group: "covers", must: ["No reply needed"], def: "Thanks, {First Name}. That offer ended at {Ended}. No reply needed." },
    { key: "covered", name: "Already covered", group: "covers", must: ["No reply needed"], def: "Thanks {First Name}. {Route} is covered already, so you're not needed today. No reply needed." },
    { key: "comingBack", name: "Coming after all", group: "covers", must: ["No reply needed"], def: "Got it, {First Name}. You'll hear about your route shortly. No reply needed." },
    { key: "keepCover", name: "Route kept by the cover", group: "covers", must: ["No reply needed"], def: "{Cover} is driving your route today, so you're off. No reply needed." },
    { key: "giveBack", name: "Route given back", group: "covers", must: ["No reply needed"], def: "{Driver} is driving their own route today, so you're off. No reply needed." },
    { key: "join", name: "Signed up", group: "signup", locked: true, must: [], def: "{Company}: You're signed up for driver shift texts. Up to 10 msgs/day. Msg & data rates may apply. Reply HELP for help, STOP to cancel." },
    { key: "joinUnknown", name: "Not a driver's number", group: "signup", locked: true, must: [], def: "This number is for {Company} drivers. Ask us to add your phone number, then text JOIN again." }
  ];
  SW.textDef = key => (SW.TEXTS.find(t => t.key === key) || {}).def || "";
  /* the words in {curly brackets} each text fills in: these three in every text, then each text's own */
  SW.TEXT_FIELDS = { base: ["{First Name}", "{Company}", "{Owner Phone}"], askTruck: ["{Truck Line}"], remind: ["{Missing}"], truckUnknown: ["{Truck}", "{Example Truck}"],
    offer: ["{Route}", "{Store}", "{Start Time}", "{Ends}"], offerLater: ["{Route}", "{Store}", "{Days}", "{Start Time}", "{Take What}"], covered: ["{Route}"], keepCover: ["{Cover}"], giveBack: ["{Driver}"],
    offerTaken: ["{Route}", "{Store}", "{Start Time}"], offerTakenLater: ["{Route}", "{Store}", "{Day}", "{Start Time}"], offerEnded: ["{Ended}"] };
  SW.textFields = key => SW.TEXT_FIELDS.base.concat(SW.TEXT_FIELDS[key] || []);
  /* (joined, Dec 20) the words as the texting helper fills them in (functions/texts.js: its MSG names and {fields}): Dispatch's own
     names stay, and the three it calls otherwise are added under its names. {Start Time} is its {Time}, {Cover} its {Cover Name},
     {Driver} its {For Name} */
  const HELPER_KEY = { covered: "offerCovered", keepCover: "coverKept", giveBack: "coverReleased" };
  const HELPER_FIELD = { "{Start Time}": "{Time}", "{Cover}": "{Cover Name}", "{Driver}": "{For Name}" };
  SW.helperMsgs = msgs => {
    const out = {};
    Object.keys(msgs || {}).forEach(k => { const v = String(msgs[k] == null ? "" : msgs[k]).replace(/\{(?:Start Time|Cover|Driver)\}/g, m => HELPER_FIELD[m]); out[k] = v; if (HELPER_KEY[k]) out[HELPER_KEY[k]] = v; });
    return out;
  };
  /* what's wrong with a text's words, in plain words ([] when it's fine) */
  SW.textCheck = (key, text) => {
    const t = String(text == null ? "" : text), def = SW.TEXTS.find(x => x.key === key), out = [];
    if (!def) return ["This isn’t one of the app’s texts."];
    if (def.locked) return ["The sign-up texts can’t be changed: the texting number was approved with these words."];
    if (!T(t)) return ["Write the text."];
    const ok = SW.textFields(key), bad = (t.match(/\{[^{}]*\}/g) || []).filter(f => ok.indexOf(f) < 0);
    if (bad.length) out.push(bad[0] + " isn’t filled in for this text. Use " + ok.join(", ") + ".");
    if (/[{}]/.test(t.replace(/\{[^{}]*\}/g, ""))) out.push("A { or } is missing its partner.");
    const miss = def.must.filter(w => t.indexOf(w) < 0);
    if (miss.length) out.push("Keep " + miss.map(w => (w[0] === "{" ? w : "“" + w + "”")).join(" and ") + ", so the driver knows what to send back.");
    if (t.length > 480) out.push("Keep it under 480 letters.");
    return out;
  };
  /* a text's words for one driver, as the helper fills them in (straight apostrophes: a curly one makes each text cost more) */
  SW.textWords = (ws, key, driverId, vals) => {
    const w = WS(ws), S = SW.textingSettings(w), d = driverOf(w, driverId) || {};
    const v = Object.assign({ "{First Name}": SW.first(d.name) || "there", "{Company}": T(w.company) || "Driver texts", "{Owner Phone}": S.ownerPhone ? SW.phoneText(S.ownerPhone) : "us" }, vals || {});
    Object.keys(v).forEach(k => { v[k] = straight(v[k]); });
    return SW.fillText(S.msgs[key] || SW.textDef(key), v);
  };

  /* ---------- the company's texting settings (Setup and More › Texts) ---------- */
  /* [lowest, highest, the default] for each number; the defaults are the agreed ones (Dec 20) and each is the owner's to change */
  SW.TEXTING_NUMS = { remindMin: [1, 240, 30], alertMin: [1, 240, 15], fuelRemindMin: [1, 240, 15], lateWaitMin: [1, 240, 30], offerMin: [1, 240, 10] };
  const trackerSetting = (w, id) => ((w.byType || {}).setting || []).find(x => x && x.id === id) || null;
  SW.textingSettings = ws => {
    const w = WS(ws);
    return cached(w, "settings", () => {
      const doc = ((w.dsettings || {}).texting) || null, d = doc || {}, tr = trackerSetting(w, "texting") || {}, trm = plain(tr.msgs) ? tr.msgs : {};
      const own = plain(d.msgs) ? d.msgs : d.copiedAt ? {} : trm;   /* before the one-time copy, the tracker's own words */
      const msgs = {}, changed = {};
      SW.TEXTS.forEach(t => {
        const v = t.locked ? (T(trm[t.key]) ? String(trm[t.key]) : "") : T(own[t.key]) ? String(own[t.key]) : "";
        msgs[t.key] = v || t.def; if (v && v !== t.def && !t.locked) changed[t.key] = v;
      });
      const num = k => { const [lo, hi, def] = SW.TEXTING_NUMS[k], v = d[k], n = Math.round(Number(v)); return v != null && v !== "" && isFinite(n) && n >= lo && n <= hi ? n : def; };
      const gs = SW.groupsOf(w), days = Array.isArray(d.routeDays) ? uniq(d.routeDays.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6)).sort() : null;
      const cl = trackerSetting(w, "cklink") || {};
      return {
        doc, live: d.live === true, copied: +d.copiedAt || 0, setupAt: +d.setupAt || 0,
        number: SW.e164(d.number) || SW.e164(tr.number) || "", ownerPhone: SW.e164(d.ownerPhone) || SW.e164(tr.owner) || "",
        eveningAt: hhmm(d.eveningAt) || hhmm(tr.evening) || "19:00",
        morningAt: hhmm(d.morningAt) || (d.copiedAt ? "" : hhmm(cl.at)),
        fuelMax: +d.fuelMax > 0 ? +d.fuelMax : +tr.fuelMax > 0 ? +tr.fuelMax : null,
        tz: (T(d.tz) && SW.TZS.some(z => z[0] === d.tz) ? d.tz : "") || (gs[0] && gs[0].tz) || SW.deviceTz() || "America/New_York",
        remindMin: num("remindMin"), alertMin: num("alertMin"), fuelRemindMin: num("fuelRemindMin"), lateWaitMin: num("lateWaitMin"), offerMin: num("offerMin"),
        /* the days routes run when a group has no weekday templates (the owner, Dec 20: drivers are expected all 6 days, Monday to Saturday) */
        routeDays: days && days.length ? days : [0, 1, 2, 3, 4, 5],
        limit: SW.textLimit(w), msgs, changed, trackerOn: tr.on === "1"
      };
    });
  };
  /* one save of the company's texting settings (merged into what's there): SW.data.commit([SW.textingSettingsWrite(ws, { remindMin: 20 })]) */
  SW.textingSettingsWrite = (ws, patch) => { const w = WS(ws), cur = (w.dsettings || {}).texting || null; return { coll: "dispatchSettings", id: "texting", v: cur ? cur.v | 0 : 0, data: clean(Object.assign(cur ? strip(cur) : {}, patch)) }; };
  /* what's wrong with a change to the settings ({ field: words }, empty when it's fine) */
  SW.textingSettingsProblems = patch => {
    const out = {};
    Object.keys(SW.TEXTING_NUMS).forEach(k => { if (!(k in patch)) return; const [lo, hi] = SW.TEXTING_NUMS[k], n = Number(patch[k]); if (!Number.isInteger(n) || n < lo || n > hi) out[k] = "Pick " + lo + " to " + hi + " minutes."; });
    ["eveningAt", "morningAt"].forEach(k => { if (k in patch && patch[k] !== "" && !hhmm(patch[k])) out[k] = "Pick a time."; });
    ["number", "ownerPhone"].forEach(k => { if (k in patch && patch[k] !== "" && !SW.e164(patch[k])) out[k] = "Type a 10-digit phone number."; });
    if ("fuelMax" in patch && patch.fuelMax !== null && !(+patch.fuelMax > 0)) out.fuelMax = "Type an amount.";
    return out;
  };
  /* one text's words saved (the original words: taken off the owner's own) */
  SW.textWordsWrite = (ws, key, text) => {
    const w = WS(ws), S = SW.textingSettings(w), own = Object.assign({}, S.changed), def = SW.TEXTS.find(t => t.key === key);
    if (!def || def.locked) return null;
    if (!T(text) || String(text) === def.def) delete own[key]; else own[key] = String(text);
    return SW.textingSettingsWrite(w, { msgs: own });
  };

  /* ---------- stores: the morning text time and the contractor's contact (More › Stores) ---------- */
  SW.storeTextAt = (ws, sid) => hhmm((SW.storeSet(WS(ws), sid) || {}).textAt);
  SW.storePatchWrite = (ws, sid, patch) => {
    const w = WS(ws), cur = SW.storeSet(w, sid);
    return { coll: "dispatchStores", id: sid, v: cur ? cur.v | 0 : 0, data: clean(Object.assign(cur ? strip(cur) : { group: "", start: "", trucks: 1, truckIds: [] }, patch)) };
  };
  SW.storeTextAtWrite = (ws, sid, at) => SW.storePatchWrite(ws, sid, { textAt: hhmm(at) });
  /* the store's contacts in the tracker (Tell the contractor picks from these) */
  SW.storeContacts = (ws, sid) => { const s = storeOf(WS(ws), sid); return (s && Array.isArray(s.contacts) ? s.contacts : []).filter(c => c && (T(c.name) || T(c.phone) || T(c.email)))
    .map((c, i) => ({ id: T(c.id) || "c" + i, name: T(c.name), role: T(c.role), phone: T(c.phone), email: T(c.email) })); };
  /* the contractor's contact for a store: the one picked (Change), else the store's operations manager in the tracker, else its first
     contact; null when it has none. picked: false while it's only the app's pick */
  SW.storeContact = (ws, sid) => {
    const w = WS(ws), d = SW.storeSet(w, sid) || {}, list = SW.storeContacts(w, sid), c = d.contact;
    if (plain(c) && (T(c.name) || T(c.phone) || T(c.email))) { const now = list.find(x => x.id === c.id); return Object.assign({ id: "", name: "", role: "", phone: "", email: "" }, c, now ? { name: now.name || c.name, role: now.role, phone: now.phone || c.phone, email: now.email || c.email } : {}, { picked: true }); }
    const best = list.find(x => /operat|manager|\bops\b|dispatch/i.test(x.role)) || list[0] || null;
    return best ? Object.assign({}, best, { picked: false }) : null;
  };
  SW.storeContactWrite = (ws, sid, c) => SW.storePatchWrite(ws, sid, { contact: c ? { id: T(c.id), name: T(c.name), phone: T(c.phone), email: T(c.email), at: SW.now(), by: me() } : null });

  /* ---------- each driver's texting, work days and time off (a driver's page) ---------- */
  SW.personOf = (ws, id) => ((WS(ws).people) || {})[id] || null;
  const homeStore = (w, d) => (d && d.storeId ? storeOf(w, d.storeId) : null);
  /* Ask which truck: Dispatch's, else the tracker's (ckAsk "1") until it's set */
  SW.asksTruck = (ws, id, d) => { const w = WS(ws), t = (SW.personOf(w, id) || {}).texting; if (t && typeof t.ask === "boolean") return t.ask; d = d || driverOf(w, id); return !!d && d.ckAsk === "1"; };
  /* a driver's time zone: their own, else their store's state's, else their store's group's, else the company's */
  SW.driverTz = (ws, id) => {
    const w = WS(ws), t = (SW.personOf(w, id) || {}).texting;
    if (t && t.tz && SW.TZS.some(z => z[0] === t.tz)) return t.tz;
    const s = homeStore(w, driverOf(w, id)), st = s ? SW.stateTz(s.state) : ""; if (st) return st;
    const g = s ? SW.groupById(w, SW.groupOfStore(w, s.id)) : null;
    return (g && g.tz) || SW.textingSettings(w).tz;
  };
  /* { set (Dispatch has them), on, ask, at (their own time, or ""), storeAt, companyAt, time (the one used: theirs, else their store's,
       else the company's), source "own" | "store" | "company" | "", tz } */
  SW.driverTexting = (ws, id) => {
    const w = WS(ws), t = (SW.personOf(w, id) || {}).texting || null, d = driverOf(w, id), s = homeStore(w, d), S = SW.textingSettings(w);
    const own = t ? hhmm(t.at) : "", storeAt = s ? SW.storeTextAt(w, s.id) : "";
    return { set: !!t, on: !!(t && t.on), ask: SW.asksTruck(w, id, d), at: own, storeAt, companyAt: S.morningAt, time: own || storeAt || S.morningAt || "",
      source: own ? "own" : storeAt ? "store" : S.morningAt ? "company" : "", tz: SW.driverTz(w, id) };
  };
  SW.driverTextingWrite = (ws, id, patch) => {
    const cur = (SW.personOf(ws, id) || {}).texting || {}, next = Object.assign({ on: false, at: "", ask: false, tz: "" }, cur, patch);
    next.at = hhmm(next.at); next.on = !!next.on; next.ask = !!next.ask;
    return SW.personWrite(WS(ws), id, { texting: clean(next) });
  };
  /* the weekdays a driver works (Monday = 0): Dispatch's, else the tracker's days a week counted from Monday (6 when it doesn't say) */
  SW.workWeek = (ws, id, d) => {
    const p = SW.personOf(ws, id);
    if (p && Array.isArray(p.week)) return uniq(p.week.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6)).sort();
    d = d || driverOf(WS(ws), id); const n = SW.weekDays(d || {}), out = []; for (let i = 0; i < n; i++) out.push(i); return out;
  };
  SW.workWeekWrite = (ws, id, week) => SW.personWrite(WS(ws), id, { week: uniq((week || []).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6)).sort() });
  /* a driver's page saved at once (one save writes a document once: { texting: patch, week }) */
  SW.driverWrite = (ws, id, f) => {
    const w = WS(ws), patch = {};
    if (f && f.texting) { const cur = (SW.personOf(w, id) || {}).texting || {}, next = Object.assign({ on: false, at: "", ask: false, tz: "" }, cur, f.texting); next.at = hhmm(next.at); next.on = !!next.on; next.ask = !!next.ask; patch.texting = clean(next); }
    if (f && Array.isArray(f.week)) patch.week = uniq(f.week.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6)).sort();
    return SW.personWrite(w, id, patch);
  };
  /* the truck a driver drives every day (their route's, else their own in the tracker); none for a driver asked each morning */
  SW.fixedTruck = (ws, id) => {
    const w = WS(ws); if (SW.asksTruck(w, id)) return null;
    const d = driverOf(w, id), r = (w.routes || []).find(x => x && x.driverId === id && x.truckId), tid = (r && r.truckId) || (d && d.truckId) || "";
    return tid ? (w.trucks || []).find(t => t && t.id === tid) || null : null;
  };
  /* time off (dispatchPeople away, the shape day.js reads): approved when the owner adds it, with Undo */
  SW.timeOffOf = (ws, id) => (((SW.personOf(ws, id) || {}).away) || []).filter(a => a && a.from && a.state !== "declined").slice().sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  SW.timeOffOn = (ws, id, day) => SW.timeOffOf(ws, id).find(a => a.state === "approved" && a.from <= day && day <= (a.to || a.from)) || null;
  SW.timeOffProblems = (ws, f) => {
    const out = {}, today = SW.todayIn(SW.driverTz(ws, f.driverId)), to = f.to || f.from;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.from || "")) out.from = "Pick the first day.";
    else if (f.from < today) out.from = "Pick a day from today on.";
    if (f.from && to && to < f.from) out.to = "Time off can’t end before it starts.";
    return out;
  };
  SW.timeOffAddWrite = (ws, id, f) => {
    const list = (((SW.personOf(ws, id) || {}).away) || []).filter(Boolean);
    const entry = { id: f.id || SW.newId("aw"), from: f.from, to: f.to || f.from, why: T(f.why), state: "approved", by: me(), at: SW.now() };
    if (f.asked) entry.asked = +f.asked;
    return SW.personWrite(WS(ws), id, { away: list.filter(a => a.id !== entry.id).concat([entry]) });
  };
  SW.timeOffRemoveWrite = (ws, id, rid) => SW.personWrite(WS(ws), id, { away: (((SW.personOf(ws, id) || {}).away) || []).filter(a => a && a.id !== rid) });

  /* ---------- closed days: a date and stores, no texts and no routes there that day (Schedule › Add a closed day) ---------- */
  SW.closedOn = (ws, day, sid) => { const w = WS(ws), gid = SW.groupOfStore(w, sid), d = gid ? SW.dayDoc(w, gid, day) : null; return !!(d && Array.isArray(d.closed) && d.closed.indexOf(sid) >= 0); };
  SW.closedDays = (ws, from, to) => {
    const by = {};
    Object.values(WS(ws).days || {}).forEach(doc => {
      if (!doc || !doc.day || !Array.isArray(doc.closed) || !doc.closed.length || (from && doc.day < from) || (to && doc.day > to)) return;
      const x = by[doc.day] || (by[doc.day] = { day: doc.day, sids: [], gids: [], note: "" });
      doc.closed.forEach(s => { if (x.sids.indexOf(s) < 0) x.sids.push(s); }); if (x.gids.indexOf(doc.gid) < 0) x.gids.push(doc.gid); if (T(doc.closedNote) && !x.note) x.note = T(doc.closedNote);
    });
    return Object.values(by).sort((a, b) => (a.day < b.day ? -1 : 1));
  };
  SW.closedDayProblems = (ws, day, sids) => {
    const out = {}, w = WS(ws);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day || "")) out.day = "Pick the day.";
    else if (day < SW.todayIn(SW.textingSettings(w).tz)) out.day = "Pick a day from today on.";
    if (!(sids || []).length) out.stores = "Pick at least one store.";
    else if (!(sids || []).some(sid => SW.groupOfStore(w, sid))) out.stores = "These stores have no routes in Dispatch yet.";
    return out;
  };
  /* the saves for one closed day (one per group the stores are in) */
  SW.closedDayWrites = (ws, day, sids, note) => {
    const w = WS(ws), per = {};
    (sids || []).forEach(sid => { const gid = SW.groupOfStore(w, sid); if (gid) (per[gid] = per[gid] || []).push(sid); });
    return Object.keys(per).map(gid => { const d = SW.dayDoc(w, gid, day), closed = uniq(((d && d.closed) || []).concat(per[gid]));
      return SW.dayDocWrite(w, gid, day, Object.assign({ closed }, note != null ? { closedNote: T(note) } : {})); });
  };
  SW.reopenDayWrites = (ws, day, sids) => {
    const w = WS(ws), out = [];
    SW.groupsOf(w).forEach(g => { const d = SW.dayDoc(w, g.id, day); if (!d || !Array.isArray(d.closed)) return; const left = d.closed.filter(s => (sids || []).indexOf(s) < 0);
      if (left.length !== d.closed.length) out.push(SW.dayDocWrite(w, g.id, day, { closed: left })); });
    return out;
  };

  /* ---------- Won't run, the contractor told, and Undo (each route-day in dispatchDays noRun: SW.noRunList) ---------- */
  const keyParts = key => { const k = String(key), i = k.lastIndexOf("#"); return [k.slice(0, i), +k.slice(i + 1) | 0]; };
  SW.wontRunOn = (ws, day) => { const w = WS(ws), out = []; SW.groupsOf(w).forEach(g => SW.noRunList(SW.dayDoc(w, g.id, day)).forEach(x => { if (!x.back) out.push({ gid: g.id, key: SW.noRunKey(x), entry: x, told: x.told || null }); })); return out; };
  /* a route that won't run on these days: one decision (b) for all of them, the contractor still to be told */
  SW.wontRunWrites = (ws, gid, key, days, why, was) => {
    const w = WS(ws), [sid, i] = keyParts(key), b = SW.newId("n"), at = SW.now();
    return (days || []).map(day => { const doc = SW.dayDoc(w, gid, day), entry = { sid, i, b, at, by: me(), why: why || "nobody", was: was || "", told: null, back: null, toldBack: null };
      return SW.dayDocWrite(w, gid, day, { noRun: SW.noRunList(doc).filter(x => SW.noRunKey(x) !== key).concat([entry]) }); });
  };
  /* "I told them": the contractor was told it won't run (or, after Undo, that it runs after all: back true) */
  SW.wontRunToldWrites = (ws, gid, b, how, back) => {
    const w = WS(ws), out = [], at = SW.now(), mark = { at, by: me(), how: how || "" };
    Object.values(w.days || {}).forEach(doc => { if (!doc || doc.gid !== gid) return; const list = SW.noRunList(doc); if (!list.some(x => x.b === b)) return;
      out.push(SW.dayDocWrite(w, gid, doc.day, { noRun: list.map(x => (x.b === b ? Object.assign({}, x, back ? { toldBack: mark } : { told: mark }) : x)) })); });
    return out;
  };
  /* Undo: a route not told yet simply runs again; one the contractor was told about keeps the record, marked back, so the app reminds
     to tell them it runs after all */
  SW.wontRunUndoWrites = (ws, gid, key, days) => {
    const w = WS(ws), at = SW.now(), by = me();
    return (days || []).map(day => { const doc = SW.dayDoc(w, gid, day), hit = x => SW.noRunKey(x) === key && !x.back;
      return SW.dayDocWrite(w, gid, day, { noRun: SW.noRunList(doc).filter(x => !(hit(x) && !x.told)).map(x => (hit(x) ? Object.assign({}, x, { back: { at, by } }) : x)) }); });
  };

  /* ---------- backups (Schedule: tap a driver's day › Backup) ---------- */
  /* a day's plan in the shape it's saved in: every store truck, each regular driver kept on their route while away (time off is a layer
     over the plan), the backups, and who's off (the Schedule saves the same shape) */
  SW.rawPlan = (ws, g, day) => {
    const w = WS(ws), p = SW.planFor(w, g, day, { real: true }), crew = new Set(SW.groupInfo(w, g).crew.map(c => c.id));
    const slots = p.all.map(s => ({ sid: s.sid, i: s.i, truckId: s.truckId || "", driverId: (s.cover ? s.coverWas || "" : s.driverId) || s.awayWas || "" }));
    const standby = p.source === "schedule" ? ((p.doc && p.doc.standby) || []).filter(id => crew.has(id)) : p.standby.slice();
    const on = new Set(slots.map(s => s.driverId).filter(Boolean).concat(standby));
    return { slots, standby, off: [...crew].filter(id => !on.has(id)) };
  };
  SW.backupsOn = (ws, day) => { const w = WS(ws), out = []; SW.groupsOf(w).forEach(g => { if (SW.runsOn(w, g, day)) SW.planFor(w, g, day).standby.forEach(id => out.push({ gid: g.id, driverId: id })); }); return out; };
  /* a driver made the backup that day (on), or not (off). A driver on a route that day comes off it: their route needs a driver */
  SW.backupWrites = (ws, gid, day, driverId, on) => {
    const w = WS(ws), g = SW.groupById(w, gid); if (!g) return [];
    const r = SW.rawPlan(w, g, day);
    if (on) { r.slots.forEach(s => { if (s.driverId === driverId) s.driverId = ""; }); if (r.standby.indexOf(driverId) < 0) r.standby.push(driverId); }
    else r.standby = r.standby.filter(x => x !== driverId);
    const used = new Set(r.slots.map(s => s.driverId).filter(Boolean).concat(r.standby));
    r.off = SW.groupInfo(w, g).crew.map(c => c.id).filter(id => !used.has(id));
    return [SW.dayDocWrite(w, gid, day, { slots: r.slots, standby: r.standby, off: r.off })];
  };

  /* ---------- backup pay and show-up pay (More › Backup pay; money: the owner only) ---------- */
  const amt = v => (v != null && v !== "" && isFinite(+v) && +v >= 0 ? Math.round(+v * 100) / 100 : null);
  SW.payDoc = ws => ((WS(ws).pay) || {}).company || null;
  /* a backup's pay a day: the company's, else a group's standby pay from before; null when not set or not this person's to see */
  SW.backupPay = ws => { const w = WS(ws); if (!w.pay) return null; const c = SW.payDoc(w); if (c && amt(c.backup) != null) return amt(c.backup);
    const p = SW.groupsOf(w).map(g => w.pay[g.id]).find(x => x && amt(x.standby) != null); return p ? amt(p.standby) : null; };
  /* show-up pay is off unless set: { on, amount } */
  SW.showUpPay = ws => { const c = SW.payDoc(ws), a = c ? amt(c.showUp) : null; return { on: !!(c && c.showUpOn && a != null && a > 0), amount: a != null && a > 0 ? a : null }; };
  /* the saves for a change ({ backup, showUpOn, showUp }); a new backup pay goes on every group's standby pay too */
  SW.payWrites = (ws, patch) => {
    const w = WS(ws), cur = SW.payDoc(w), p = clean(patch || {});
    const out = [{ coll: "dispatchPay", id: "company", v: cur ? cur.v | 0 : 0, data: clean(Object.assign(cur ? strip(cur) : {}, p)) }];
    if ("backup" in p) SW.groupsOf(w).forEach(g => { const x = (w.pay || {})[g.id]; out.push({ coll: "dispatchPay", id: g.id, v: x ? x.v | 0 : 0, data: clean(Object.assign(x ? strip(x) : { keep: true }, { standby: amt(p.backup) })) }); });
    return out;
  };
  /* the show-up pay for a cover sent home on a day: the setting, or an amount changed just this once; only once they came in */
  SW.showUpFor = (ws, coverId, day, once) => {
    const w = WS(ws), s = SW.showUpPay(w), dd = SW.textDayDoc(w, coverId, day), came = SW.checkInAt(dd);
    const a = once != null && once !== "" ? SW.typedAmount(once) : null, changed = a != null && a !== s.amount;
    if (!came || (!s.on && a == null)) return null;
    return { amount: a != null ? a : s.amount, setting: s.amount, changed, came };
  };

  /* ---------- routes, by their regular driver (the owner's rule: "Maya’s route") ---------- */
  SW.routeName = (ws, driverId, sid) => { const w = WS(ws), d = driverId ? driverOf(w, driverId) : null; if (d && SW.first(d.name)) return SW.first(d.name) + "’s route"; const s = storeOf(w, sid); return (s ? SW.storeShort(s, w.stores) : "The") + " route"; };
  /* the days a group's routes run: its weekday templates while it has them, else the company's route days (Monday to Saturday unless
     set); a closed day or Won't run still takes a route off */
  SW.runsOn = (ws, g, day) => { const w = WS(ws); if (SW.weekOf(g).some(id => id && SW.tplById(w, id)) || SW.overridesOf(g).length) return SW.groupWorks(w, g, day); return SW.textingSettings(w).routeDays.indexOf(SW.dow(day)) >= 0; };

  /* ---------- who does what on a day, across every group: { driverId: { works, why, gid, slotKey, sid, route, start, cover, backup } }
     works: driving a route that runs. why (when not): "off" (not one of their work days) | "timeOff" | "closed" | "wontRun" | "backup" |
     "covered" (someone else has their route) | "noRoutes" (the group doesn't run that day). o.real: never practice offers ---------- */
  SW.dayRoles = (ws, day, o) => {
    const w = WS(ws), real = !!(o && o.real) || !SW.inPractice();
    return cached(w, "roles|" + day + "|" + (real ? "r" : "p" + SW.practiceRev()), () => {
      const out = {}, put = (id, r) => { if (!id) return; const cur = out[id]; if (!cur || (r.works && !cur.works)) out[id] = r; };
      SW.groupsOf(w).forEach(g => {
        const info = SW.groupInfo(w, g);
        if (!SW.runsOn(w, g, day)) { info.crew.forEach(c => put(c.id, { works: false, why: "noRoutes", gid: g.id })); return; }
        const p = SW.planFor(w, g, day, { real }), reg = SW.regulars(w, g);
        p.all.forEach(s => {
          const owner = reg[s.key] || s.awayWas || s.dayoffWas || s.coverWas || (s.cover && s.cover.forId) || "", base = { gid: g.id, slotKey: s.key, sid: s.sid, route: SW.routeName(w, owner, s.sid), routeOf: owner, start: s.start || "" };
          if (s.driverId) put(s.driverId, Object.assign({}, base, { works: !s.closed && !s.noRun, why: s.closed ? "closed" : s.noRun ? "wontRun" : "" }, s.cover ? { cover: s.cover.forId || "", offerId: s.cover.offerId } : {}));
          if (s.awayWas) put(s.awayWas, Object.assign({}, base, { works: false, why: "timeOff" }));
          if (s.dayoffWas) put(s.dayoffWas, Object.assign({}, base, { works: false, why: "off" }));
          if (s.coverWas) put(s.coverWas, Object.assign({}, base, { works: false, why: "covered", coverBy: s.driverId }));
        });
        p.standby.forEach(id => put(id, { works: false, why: "backup", backup: true, gid: g.id }));
        info.crew.forEach(c => put(c.id, { works: false, why: p.away.indexOf(c.id) >= 0 ? "timeOff" : "off", gid: g.id }));
      });
      return out;
    });
  };

  /* ---------- the helper's documents, real or practice ---------- */
  const blank = () => ({ textdays: {}, textlog: {}, offers: {}, sendNow: {}, tell: {}, done: {}, fails: [] });
  let prev = 0;
  SW.practiceData = blank();
  SW.practiceRev = () => prev;
  SW.inPractice = () => !!(SW.practice && SW.practice.on);
  SW.practiceReset = () => { SW.practiceData = blank(); prev++; };
  /* practice starts and ends empty (the morning board's practice, day.js) */
  const start0 = SW.practiceStart, stop0 = SW.practiceStop;
  SW.practiceStart = o => { SW.practiceReset(); start0(o); };
  SW.practiceStop = () => { SW.practiceReset(); stop0(); };
  /* what the texting helper would do, for a practice run: a text from or to a driver, and what it puts on their day. Nothing is texted
     or saved: f = { at (ms), body, dir "in" | "out", kind, pics, patch (fields for their texted day, merged) } */
  SW.practiceText = (driverId, day, f) => {
    f = f || {}; const D = SW.practiceData, at = +f.at || SW.now(), id = day + "_" + driverId;
    if (f.body != null || f.pics) { const lid = "pl" + (++prev) + "_" + at; D.textlog[lid] = { id: lid, at, dir: f.dir || "in", driverId, body: String(f.body || ""), kind: f.kind || "", pics: f.pics | 0, practice: true }; }
    if (f.patch) D.textdays[id] = Object.assign(SW.mergeDeep(D.textdays[id] || { day, driverId }, f.patch), { id, practice: true });
    prev++; SW.set({});
  };
  /* the helper's answer to a practice offer (TAKE, NO, run out): SW.practiceOffer(id, { status: "taken", replyAt }) */
  SW.practiceOffer = (id, patch) => { const o = SW.practiceData.offers[id]; if (!o) return false; Object.assign(o, patch); prev++; SW.set({}); return true; };
  const realSrc = w => ({ textdays: w.textdays || {}, textlog: w.textlog || {}, offers: (w.tdocs || {}).offers || {}, sendNow: (w.tdocs || {}).sendNow || {},
    tell: (w.tdocs || {}).tell || {}, done: w.dispatchDone || {}, fails: w.fails || [] });
  /* the sources every page reads: practice's while practice runs (practice never mixes with real records), else the real ones */
  SW.textSrc = (ws, o) => (!(o && o.real) && SW.inPractice() ? SW.practiceData : realSrc(WS(ws)));
  /* has the helper's side loaded? (textdays and the offers) */
  SW.textReady = ws => { const w = WS(ws); return SW.inPractice() || (w.textdays != null && (w.tdocs || {}).offers != null) || w.mode === "member"; };
  SW.textDayDoc = (ws, driverId, day, o) => { const d = SW.textSrc(ws, o).textdays[day + "_" + driverId]; return d ? Object.assign({ id: day + "_" + driverId }, d) : null; };
  /* when a driver checked in that day: a mileage picture or typed miles, a picture the app couldn't read (the owner looks at it), or a
     check-in entered by hand; never a NOT WORKING (0 when not) */
  SW.checkInAt = D => {
    if (!D || D.notWorking) return 0;
    if (D.hand && +D.hand.time) return +D.hand.time;
    if (D.odo && (+D.odo.v > 0)) return +D.odo.at || +D.firstAt || 0;
    const u = (Array.isArray(D.unread) ? D.unread : []).find(x => x && x.kind !== "receipt"); if (u) return +u.at || +D.firstAt || 0;
    return 0;
  };
  /* the offers: [{ id, ...entry, state }] with state as of now: a "new" or "sent" one past its end has run out */
  SW.offerState = (x, now) => { const st = T(x && x.status) || "new"; if ((st === "new" || st === "sent") && +x.expiresAt && (now == null ? SW.now() : now) >= +x.expiresAt) return "expired"; return st; };
  SW.offersList = (ws, o) => { const src = SW.textSrc(ws, o), now = SW.now(); return Object.keys(src.offers || {}).filter(k => plain(src.offers[k])).map(k => Object.assign({ id: k }, src.offers[k], { state: SW.offerState(src.offers[k], now) }))
    .sort((a, b) => (+a.at || 0) - (+b.at || 0) || String(a.id).localeCompare(String(b.id))); };
  /* (joined, Dec 20) the helper's answer to a Keep or a Give it back: Dispatch puts keep {at, by, tell, text} or release {at, by, tell,
     text} on the taken offer (functions/texts.js reads them there), and the helper writes doneAt, or failed with why ("" when it hasn't
     answered yet). Given back, the offer becomes "released". Returns { done, failed } or null */
  SW.decisionOf = (back, src) => {
    if (!plain(back) || !back.offerId) return null;
    const o = plain(((src || {}).offers || {})[back.offerId]) ? src.offers[back.offerId] : null; if (!o) return null;
    const d = back.decision === "keep" ? o.keep : o.release;
    return { done: (plain(d) && +d.doneAt > 0) || (back.decision === "give" && o.status === "released"), failed: plain(d) && d.failed ? String(d.failed) : "" };
  };
  /* a route given back to its driver counts once the cover was told (texted by the helper, or "I'll call" them) */
  SW.giveBackTold = (back, src) => !!back && back.decision === "give" && (!!(back.told && back.told.at) || !!(SW.decisionOf(back, src) || {}).done
    || !!(back.tellId && plain((src.tell || {})[back.tellId]) && src.tell[back.tellId].status === "sent"));
  /* the covers on a group's day (day.js's plan reads these): the first TAKE for each route wins */
  SW.coversOn = (ws, gid, day, o) => {
    const w = WS(ws), src = SW.textSrc(w, o), byFor = {};
    SW.offersList(w, o).filter(x => x.day === day && x.status === "taken" && (!x.gid || x.gid === gid)).sort((a, b) => (+a.replyAt || +a.at || 0) - (+b.replyAt || +b.at || 0))
      .forEach(x => { const k = x.forDriverId || x.slotKey || x.id; if (!byFor[k]) byFor[k] = x; });
    return Object.values(byFor).filter(x => { const td = src.textdays[day + "_" + x.forDriverId], back = td && td.back; return !(back && (!back.offerId || back.offerId === x.id) && SW.giveBackTold(back, src)); })
      .map(x => ({ takerId: x.driverId, forId: x.forDriverId || "", slotKey: x.slotKey || "", offerId: x.id, at: +x.replyAt || +x.sentAt || +x.at || 0 }));
  };

  /* ---------- saving into the helper's documents (texting/* and textdays) ---------- */
  const inflight = new Map();
  /* the same tap twice while the first save is on its way: one save */
  const once = (key, run) => { if (inflight.has(key)) return inflight.get(key); const p = Promise.resolve().then(run); inflight.set(key, p); const done = () => { inflight.delete(key); }; p.then(done, done); return p; };
  SW.saving = key => inflight.has(key);
  function practiceApply(list) {
    const D = SW.practiceData;
    list.forEach(x => {
      const [coll, id] = x.path;
      if (coll === "textdays") {
        const cur = D.textdays[id] ? clean(D.textdays[id]) : null, out = x.fn(cur); if (!out) return;
        D.textdays[id] = Object.assign(out.merge ? SW.mergeDeep(cur || {}, out.data) : clean(out.data), { practice: true });
      } else if (coll === "texting" && (id === "offers" || id === "sendNow" || id === "tell")) {
        const cur = clean(D[id]), out = x.fn(cur); if (!out) return;
        D[id] = out.merge ? SW.mergeDeep(cur, out.data) : clean(out.data);
      }   /* (the texting list is never written in practice) */
    });
    prev++; SW.set({});
  }
  /* one save (all or nothing); in practice, this page's memory */
  const save = list => (SW.inPractice() ? (practiceApply(list), Promise.resolve("practice")) : SW.data.change(list).then(() => "saved"));
  const tdPath = (day, id) => ["textdays", day + "_" + id];
  const tdBase = (w, day, id) => { const d = driverOf(w, id) || {}; return { day, driverId: id, name: T(d.name), phone: SW.e164(d.phone) }; };
  /* something changed on a day the owner already OK'd: it waits for their OK again (as the helper does) */
  const reopen = (cur, at) => (cur && cur.status === "ok" ? { status: "waiting", reopened: at, applied: null, hist: (Array.isArray(cur.hist) ? cur.hist : []).concat([{ k: "reopen", at, by: "dispatch" }]) } : { status: (cur && cur.status) || "waiting" });
  const blocked = why => Promise.reject(Object.assign(new Error(why), { code: "blocked", why }));
  const keepRecent = (cur, keep) => { const cut = SW.addDays(SW.todayIn(SW.textingSettings().tz), -14), out = {}; Object.keys(cur || {}).forEach(k => { const x = cur[k]; if (plain(x) && (!x.day || x.day >= cut || keep(k))) out[k] = x; }); return out; };

  /* why a driver can't be texted now ("" when they can): texting off, not signed up, opted out, no number, or their 10 a day used */
  SW.textBlock = (ws, driverId, day) => {
    const w = WS(ws), S = SW.textingSettings(w), c = SW.canText(w, driverId), d = driverOf(w, driverId);
    if (!d) return "This driver isn’t in the tracker.";
    if (!SW.inPractice() && !S.live) return "Texting is off. Turn it on in More › Texting.";
    if (!c.ok) return c.why === "opted out" ? SW.first(d.name) + " texted STOP, so no texts go to them." : c.why === "no mobile number" ? SW.first(d.name) + " has no mobile number in the tracker." : SW.first(d.name) + " hasn’t signed up by texting JOIN yet.";
    /* (joined, Dec 20) their own switch (a driver's page › Texting): the helper texts nobody whose texts are off */
    if (!SW.inPractice() && !SW.driverTexting(w, driverId).on) return SW.first(d.name) + "’s texts are off. Turn them on on " + SW.first(d.name) + "’s page in Drivers.";
    const D = SW.textDayDoc(w, driverId, day);
    if (D && (+D.out || 0) >= S.limit) return SW.first(d.name) + " got " + S.limit + " texts today. Call " + SW.first(d.name) + " instead.";
    return "";
  };
  /* route offers: list [{ driverId (who gets it), forDriverId (whose route), gid, slotKey, storeId, day, start, minutes, where }], all in
     one save ("Text Ben and Jordan"). mark: the same for a second tap or a retry, so each offer is saved once */
  SW.offerEntry = (ws, x) => {
    const w = WS(ws), S = SW.textingSettings(w), now = SW.now(), g = SW.groupById(w, x.gid), s = storeOf(w, x.storeId);
    const mins = +x.minutes > 0 ? +x.minutes : g && g.backups && +g.backups.reply > 0 ? +g.backups.reply : S.offerMin;
    const exp = +x.expiresAt || now + mins * 60000, tz = (g && g.tz) || SW.driverTz(w, x.driverId), routeName = SW.routeName(w, x.forDriverId, x.storeId);
    const e = { driverId: x.driverId, forDriverId: x.forDriverId || "", routeName, storeName: s ? SW.storeShort(s, w.stores) : "", day: x.day, start: hhmm(x.start), expiresAt: exp,
      status: "new", by: me(), at: now, gid: x.gid || "", slotKey: x.slotKey || "", storeId: x.storeId || "", where: x.where || "" };
    e.text = SW.textWords(w, "offer", x.driverId, { "{Route}": routeName, "{Store}": e.storeName, "{Start Time}": e.start ? SW.clock(e.start) : "", "{Ends}": SW.clockAt(exp, tz) });
    /* (the Schedule, Dec 20) the exact words the owner saw, for an offer on days ahead; offers sent as one text share a bundle id and
       list all its days (the helper texts a bundle once, and its TAKE takes every day: see PLAN.md) */
    if (T(x.text)) e.text = String(x.text);
    if (T(x.bundle)) e.bundle = T(x.bundle);
    if (Array.isArray(x.days) && x.days.length > 1) e.days = x.days.slice();
    return e;
  };
  SW.sendOffers = (ws, list, mark) => {
    const w = WS(ws); list = (list || []).filter(Boolean); mark = mark || SW.newId("m");
    if (!list.length) return Promise.resolve({ ids: [] });
    for (const x of list) { const why = SW.textBlock(w, x.driverId, x.day); if (why) return blocked(why); if (!x.day || !x.driverId) return blocked("Pick the driver and the route."); }
    const pend = SW.offersList(w).filter(o => o.state === "new" || o.state === "sent");
    for (const x of list) if (pend.some(o => o.driverId === x.driverId && o.day === x.day)) return blocked(SW.first((driverOf(w, x.driverId) || {}).name) + " has an offer waiting already.");
    const ids = list.map((x, i) => "of" + mark + (list.length > 1 ? "_" + i : "")), entries = list.map(x => SW.offerEntry(w, x));
    return once("offers|" + mark, () => save([{ path: ["texting", "offers"], fn: cur => { const next = keepRecent(cur, k => ids.indexOf(k) >= 0); let n = 0; ids.forEach((id, i) => { if (!next[id]) { next[id] = entries[i]; n++; } }); return n ? { data: next } : null; } }]).then(() => ({ ids })));
  };
  /* Send morning text now: the helper sends it right away (counts toward the 10), and it won't go again at its time */
  SW.sendMorningNow = (ws, driverId, day) => {
    const w = WS(ws), why = SW.textBlock(w, driverId, day); if (why) return blocked(why);
    return once("now|" + driverId + "|" + day, () => save([{ path: ["texting", "sendNow"], fn: cur => {
      const c = cur || {}, e = c[driverId];
      if (plain(e) && e.day === day && !e.doneAt && !e.failed && SW.now() - (+e.at || 0) < 120000) return null;
      const next = keepRecent(c, k => k === driverId); next[driverId] = { at: SW.now(), by: me(), day }; return { data: next };
    } }]));
  };
  SW.sendNowOf = (ws, driverId, day, o) => { const e = (SW.textSrc(ws, o).sendNow || {})[driverId]; return plain(e) && e.day === day ? e : null; };
  /* He's here: the check-in entered by hand ({ at: the check-in time (ms), truckId or unit, routes }); texts to them stop for the day */
  SW.handCheckIn = (ws, driverId, day, f) => {
    const w = WS(ws), now = SW.now(), at = +f.at || now, typed = SW.typedUnit(f.unit);
    const tk = f.truckId ? (w.trucks || []).find(t => t && t.id === f.truckId) : typed ? (w.trucks || []).find(t => t && T(t.unit) === typed) || null : null;
    const unit = typed || (tk ? T(tk.unit) : ""), routes = Math.max(1, Math.min(9, Math.round(+f.routes || 1)));
    return once("hand|" + day + "|" + driverId, () => save([{ path: tdPath(day, driverId), fn: cur => ({ merge: true, data: clean(Object.assign(tdBase(w, day, driverId), reopen(cur, now), {
      firstAt: at, by: "hand", hand: { at: now, by: me(), time: at, truckId: tk ? tk.id : "", unit, routes },
      truck: unit ? { unit, known: !!tk || (w.trucks || []).some(t => T(t.unit) === unit), at: now, hand: true } : (cur && cur.truck) || null,
      routes, routesAt: now, routesGuess: false, step: "done", notWorking: null })) }) }]));
  };
  /* He isn't coming (he called instead of texting): their route has no driver, and texts to them stop for the day */
  SW.notComing = (ws, driverId, day) => {
    const w = WS(ws), now = SW.now();
    return once("out|" + day + "|" + driverId, () => save([{ path: tdPath(day, driverId), fn: cur => (cur && cur.notWorking ? null : { merge: true, data: clean(Object.assign(tdBase(w, day, driverId), reopen(cur, now),
      { notWorking: { at: now, by: "hand", who: me() }, firstAt: (cur && +cur.firstAt) || now })) }) }]));
  };
  /* the texted days still waiting for an OK that day */
  SW.okWaiting = (ws, day, o) => { const src = SW.textSrc(ws, o); return Object.keys(src.textdays).map(k => Object.assign({ id: k }, src.textdays[k])).filter(D => D.day === day && D.status !== "ok" && (D.firstAt || D.notWorking)); };
  /* OK: the days go into the tracker (the tracker puts in each OK'd day, as it does today). ids: drivers, or every day waiting */
  SW.okDay = (ws, day, ids) => {
    const w = WS(ws), now = SW.now(), wait = SW.okWaiting(w, day).filter(D => !ids || ids.indexOf(D.driverId) >= 0);
    if (!wait.length) return Promise.resolve("nothing");
    const list = wait.map(D => ({ path: ["textdays", D.id], fn: cur => (cur && cur.status !== "ok" && (cur.firstAt || cur.notWorking)
      ? { merge: true, data: { status: "ok", okAt: now, okBy: "dispatch", okWho: me(), hist: (Array.isArray(cur.hist) ? cur.hist : []).concat([{ k: "ok", by: "dispatch", at: now }]) } } : null) }));
    const parts = []; for (let i = 0; i < list.length; i += 400) parts.push(list.slice(i, i + 400));
    return once("ok|" + day + "|" + (ids || []).join(","), () => parts.reduce((p, part) => p.then(() => save(part)), Promise.resolve()).then(() => "saved"));
  };
  /* Seen on NEED FUEL: no more fuel reminders to the owner (as the owner's SEEN text does) */
  SW.fuelSeen = (ws, driverId, day) => { const now = SW.now(); return save([{ path: tdPath(day, driverId), fn: cur => (cur ? { merge: true, data: { fuelOpen: false, needFuel: { seenAt: now, seenBy: me() } } } : null) }]); };
  /* messy entries are accepted ("$150", "150 dollars", "123,456", "#21208", "truck 21208") */
  SW.typedAmount = v => { const m = String(v == null ? "" : v).replace(/,/g, "").match(/\d+(?:\.\d+)?/); return m ? Math.round(+m[0] * 100) / 100 : null; };
  SW.typedMiles = v => { const m = String(v == null ? "" : v).replace(/[,\s]/g, "").match(/\d+/); return m ? +m[0] : null; };
  SW.typedUnit = v => T(v).replace(/^(?:truck|trk|unit)\b\s*/i, "").replace(/^#\s*/, "").trim();
  /* Fix amount on a receipt (ref: its picture's fid, or its place in the list); an unread receipt picture becomes a receipt */
  SW.fixFuel = (ws, driverId, day, ref, amount) => {
    const a = SW.typedAmount(amount), now = SW.now(); if (a == null || !(a > 0)) return blocked("Type the amount, like 148.20.");
    return save([{ path: tdPath(day, driverId), fn: cur => {
      if (!cur) return null;
      const fuel = Array.isArray(cur.fuel) ? cur.fuel.slice() : [], unread = Array.isArray(cur.unread) ? cur.unread.slice() : [];
      const i = fuel.findIndex((f, k) => (ref != null && f && f.fid && f.fid === ref) || String(k) === String(ref));
      if (i >= 0) fuel[i] = Object.assign({}, fuel[i], { total: a, fixed: { from: fuel[i].total == null ? null : fuel[i].total, at: now, by: me() } });
      else { const u = unread.findIndex(x => x && x.fid && x.fid === ref); if (u < 0) return null; fuel.push({ fid: ref, total: a, gal: null, printed: "", at: +unread[u].at || now, typed: true, fixed: { from: null, at: now, by: me() } }); unread.splice(u, 1); }
      return { merge: true, data: Object.assign({ fuel, unread, fuelOpen: false }, reopen(cur, now)) };
    } }]);
  };
  /* Fix the miles a mileage picture was read as (or the miles of a picture the app couldn't read: ref its fid) */
  SW.fixMiles = (ws, driverId, day, ref, miles) => {
    const v = SW.typedMiles(miles), now = SW.now();
    if (!(v >= 1 && v <= 9999999)) return blocked("Type the miles on the dashboard, like 123456.");
    return save([{ path: tdPath(day, driverId), fn: cur => {
      if (!cur) return null;
      const unread = Array.isArray(cur.unread) ? cur.unread.slice() : [], u = ref ? unread.findIndex(x => x && x.fid === ref) : -1;
      const was = cur.odo || null, odo = Object.assign({}, was || { at: u >= 0 ? +unread[u].at || now : now, fid: ref || "" }, { v, fit: true, fixed: { from: was ? was.v : null, at: now, by: me() } });
      if (u >= 0) unread.splice(u, 1);
      return { merge: true, data: Object.assign({ odo, unread }, cur.firstAt ? {} : { firstAt: odo.at }, reopen(cur, now)) };
    } }]);
  };
  /* the cover of a driver's route that day: { takerId, offerId } or null */
  SW.coverOf = (ws, driverId, day, o) => { const r = SW.dayRoles(ws, day, o); const id = Object.keys(r).find(k => r[k].works && r[k].cover === driverId); return id ? { takerId: id, offerId: r[id].offerId || "" } : null; };
  /* (joined, Dec 20) the owner's decision on the taken offer, as the texting helper reads it (functions/texts.js decide()): keep or
     release { at, by, tell "text" | "call", text (the exact words the owner saw) }. Asked once: again only after it failed */
  const decideOffer = (cur, id, k, v) => {
    const o = plain(cur) && plain(cur[id]) ? cur[id] : null;
    if (!o || o.status !== "taken" || (plain(o[k]) && !o[k].failed)) return null;
    const next = Object.assign({}, cur); next[id] = Object.assign({}, o, { [k]: v }); return { data: next };
  };
  /* Keep Ben (a driver came after all, someone else already took their route): they're told the cover drives it (texted by the helper;
     when they can't get a text, the owner calls them) */
  SW.keepCover = (ws, driverId, day, o) => {
    const w = WS(ws), c = SW.coverOf(w, driverId, day); if (!c) return blocked("Nobody else has this route today.");
    const now = SW.now(), block = SW.textBlock(w, driverId, day), how = block ? "call" : "text", text = SW.textWords(w, "keepCover", driverId, { "{Cover}": SW.first((driverOf(w, c.takerId) || {}).name) });
    const list = [{ path: tdPath(day, driverId), fn: () => ({ merge: true, data: { back: { decision: "keep", at: now, by: me(), coverId: c.takerId, offerId: c.offerId, how } } }) }];
    if (c.offerId) list.push({ path: ["texting", "offers"], fn: cur => decideOffer(cur, c.offerId, "keep", { at: now, by: me(), tell: how, text: how === "text" ? text : "" }) });
    return once("keep|" + day + "|" + driverId, () => save(list));
  };
  /* Give it back: the route is the driver's again once the cover is told (o.how "text": texted from the texting number by the helper;
     "call": the owner calls them). If the cover came in already, their show-up pay that day (the setting, or o.showUp just this once)
     goes on their day */
  SW.giveBack = (ws, driverId, day, o) => {
    o = o || {}; const w = WS(ws), c = SW.coverOf(w, driverId, day); if (!c) return blocked("Nobody else has this route today.");
    const how = o.how === "call" ? "call" : "text";
    if (how === "text") { const why = SW.textBlock(w, c.takerId, day); if (why) return blocked(why); }
    const now = SW.now(), su = SW.showUpFor(w, c.takerId, day, o.showUp), text = SW.textWords(w, "giveBack", c.takerId, { "{Driver}": SW.first((driverOf(w, driverId) || {}).name) });
    const list = [{ path: tdPath(day, driverId), fn: () => ({ merge: true, data: { back: { decision: "give", at: now, by: me(), coverId: c.takerId, offerId: c.offerId, how, told: how === "call" ? { at: now, by: me(), how: "call" } : null } } }) }];
    if (c.offerId) list.push({ path: ["texting", "offers"], fn: cur => decideOffer(cur, c.offerId, "release", { at: now, by: me(), tell: how, text: how === "text" ? text : "" }) });
    if (su) list.push({ path: tdPath(day, c.takerId), fn: cur => ({ merge: true, data: clean(Object.assign(tdBase(w, day, c.takerId), reopen(cur, now), { showUp: { amount: su.amount, at: now, by: me(), came: su.came, changed: su.changed, for: driverId } })) }) });
    return once("give|" + day + "|" + driverId, () => save(list));
  };
  /* done marks (Action items, the pop-up, a conversation): one per item, the first one counts */
  SW.doneOf = (ws, itemId, o) => { const d = (SW.textSrc(ws, o).done || {})[itemId]; return plain(d) ? { at: +d.at || 0, by: d.by || "", where: d.where || "", act: d.act || "", note: d.note || "" } : null; };
  SW.markDone = (ws, item, where, act, note) => {
    const w = WS(ws), id = item.id, data = clean({ at: SW.now(), by: me(), where: where || "Action items", day: item.day || "", kind: item.kind || "", driverId: item.driverId || "", act: act || "", note: note == null ? "" : String(note) });
    if (SW.inPractice()) { if (!SW.practiceData.done[id]) { SW.practiceData.done[id] = data; prev++; SW.set({}); } return Promise.resolve("practice"); }
    if ((w.dispatchDone || {})[id]) return Promise.resolve("done");
    return once("done|" + id, () => SW.data.commit([{ coll: "dispatchDone", id, v: 0, data }], "md" + id).catch(err => { if (err && err.code === "stale") return "done"; throw err; }));
  };

  /* ---------- the texting list (users/{uid}/texting/roster): what the helper reads, worked out from the real records only ----------
     The tracker's fields as the helper reads them today (on, number, ownerPhone, tz, company, msgs, eveningAt, fuelMax, hookUrl, trucks
     [{ id, unit, odo }], drivers [{ id, name, first, phone, tz, at, on, ask, truck { id, unit }, lastTruck, example, days }]), with ckAsk
     ("1" when asked) beside ask, and the new ones: remindMin, alertMin, fuelRemindMin, lateWaitMin, offerMin, limit. A driver's days run
     from yesterday to three weeks ahead: { "YYYY-MM-DD": { works, marked } } (+ why when they don't work: off, timeOff, closed, wontRun,
     backup, covered, noRoutes, notInCrew; + cover: whose route they drive). A driver who isn't working gets no texts. */
  const byT = (w, t) => ((w.byType || {})[t] || []).filter(Boolean);
  const mondayOf = day => SW.addDays(day, -SW.dow(day));
  const lastReadings = w => cached(w, "odo", () => { const best = {}; byT(w, "checkin").forEach(c => { if (c.kind === "fuel" || !c.truckId || !(+c.odo > 0)) return; const b = best[c.truckId]; if (!b || (+c.at || 0) > b.at) best[c.truckId] = { at: +c.at || 0, odo: Math.round(+c.odo) }; }); const o = {}; Object.keys(best).forEach(k => { o[k] = best[k].odo; }); return o; });
  const lastTrucks = w => cached(w, "lastTk", () => { const best = {}, unit = id => T(((w.trucks || []).find(t => t.id === id) || {}).unit);
    byT(w, "checkin").forEach(c => { if (c.kind === "fuel" || !c.driverId || !(c.truckId || c.truckNum)) return; const b = best[c.driverId]; if (!b || (+c.at || 0) > b.at) best[c.driverId] = { at: +c.at || 0, unit: c.truckId ? unit(c.truckId) : T(c.truckNum) }; });
    const o = {}; Object.keys(best).forEach(k => { if (best[k].unit) o[k] = best[k].unit; }); return o; });
  /* the owner marked that route's day in the tracker already (its Today), so the helper doesn't text a driver who hasn't checked in */
  SW.markedOn = (ws, driverId, day, r) => {
    const w = WS(ws), rs = byT(w, "route").filter(x => x.stage !== "closed"), sid = r && r.sid, owner = (r && r.routeOf) || driverId;
    const rt = rs.find(x => x.driverId === owner && (!sid || x.storeId === sid)) || rs.find(x => x.driverId === driverId) || null; if (!rt) return false;
    const run = byT(w, "run").find(x => x.id === mondayOf(day) + "-" + rt.id); return !!(run && run.days && run.days[day] && T(run.days[day].st));
  };
  SW.rosterFor = ws => {
    const w = WS(ws), S = SW.textingSettings(w), today = SW.todayIn(S.tz), days = [];
    for (let i = -1; i <= 20; i++) days.push(SW.addDays(today, i));
    const roles = days.map(day => SW.dayRoles(w, day, { real: true })), unit = t => T(t && t.unit), odo = lastReadings(w), lastTk = lastTrucks(w), hlp = (w.textState || {}).lastTruck || {};
    const fixed = {}; (w.drivers || []).forEach(d => { const t = SW.fixedTruck(w, d.id); if (t) fixed[d.id] = t; });
    const fixedList = Object.keys(fixed).map(k => fixed[k]);
    const drivers = (w.drivers || []).filter(SW.crewable).filter(d => SW.e164(d.phone)).map(d => {
      const t = SW.driverTexting(w, d.id), tk = t.ask ? null : fixed[d.id] || null, ex = fixedList.find(x => !tk || x.id !== tk.id) || (w.trucks || []).find(x => unit(x) && (!tk || x.id !== tk.id)), mine = {};
      days.forEach((day, i) => { const r = roles[i][d.id];
        mine[day] = !r ? { works: false, marked: false, why: "notInCrew" } : Object.assign({ works: !!r.works, marked: r.works ? SW.markedOn(w, d.id, day, r) : false }, r.works ? {} : { why: r.why || "off" }, r.works && r.cover ? { cover: r.cover } : {}); });
      return { id: d.id, name: T(d.name), first: SW.first(d.name), phone: SW.e164(d.phone), on: t.on, at: t.time, tz: t.tz, ask: t.ask, ckAsk: t.ask ? "1" : "",
        truck: tk ? { id: tk.id, unit: unit(tk) } : null, lastTruck: T(hlp[d.id]) || lastTk[d.id] || "", example: ex ? unit(ex) : "", store: T(d.storeId), days: mine };
    });
    return { on: S.live, number: S.number, ownerPhone: S.ownerPhone, tz: S.tz, company: T(w.company), eveningAt: S.eveningAt, fuelMax: S.fuelMax, msgs: SW.helperMsgs(S.msgs),
      remindMin: S.remindMin, alertMin: S.alertMin, fuelRemindMin: S.fuelRemindMin, lateWaitMin: S.lateWaitMin, offerMin: S.offerMin, limit: S.limit,
      drivers, trucks: (w.trucks || []).map(t => ({ id: t.id, unit: unit(t), odo: odo[t.id] || 0 })), hookUrl: "https://us-central1-" + (SW.FIREBASE_PROJECT || "project-tractor") + ".cloudfunctions.net/textIn", by: "dispatch" };
  };
  const rosterCore = R => { if (!plain(R)) return null; const o = Object.assign({}, R); delete o.updatedAt; delete o.at; return o; };
  SW.rosterSame = (a, b) => SW.stableJson(rosterCore(a)) === SW.stableJson(rosterCore(b));

  /* ---------- the one-time copy: the first time Dispatch runs, each driver's texting (on, time, ask which truck, days) and the company's
     texting settings come from the tracker's current texting list, else its driver records; then Dispatch owns them. A setting already
     made in Dispatch is never written over. Returns { writes, settings } or null when it's done already ---------- */
  SW.copyPlan = ws => {
    const w = WS(ws), S0 = ((w.dsettings || {}).texting) || null; if (S0 && S0.copiedAt) return null;
    /* (the tracker's list says each driver's switch and time; a list without them is only names and phones) */
    const R = plain(w.roster) && Array.isArray(w.roster.drivers) && w.roster.by !== "dispatch" && w.roster.drivers.some(x => x && (T(x.at) || typeof x.on === "boolean")) ? w.roster : null;
    const tr = trackerSetting(w, "texting") || {}, cl = trackerSetting(w, "cklink") || {}, rows = [];
    (w.drivers || []).filter(SW.crewable).forEach(d => {
      const p = SW.personOf(w, d.id); if (p && p.texting) return;
      const r = R ? R.drivers.find(x => x && x.id === d.id) : null;
      rows.push({ id: d.id, sid: T(d.storeId), at: hhmm(r && r.at) || hhmm(d.ckAt) || hhmm(cl.at) || "", texting: { on: r && typeof r.on === "boolean" ? r.on : d.ckAuto === "1", ask: r && typeof r.ask === "boolean" ? r.ask : d.ckAsk === "1",
        tz: T(d.ckTz) && SW.TZS.some(z => z[0] === d.ckTz) ? d.ckTz : "" }, week: p && Array.isArray(p.week) ? null : SW.workWeek(w, d.id, d) });
    });
    /* each store's morning text: the time most of its drivers have; a driver keeps their own only when it's different */
    const per = {}; rows.forEach(x => { if (!x.sid || !x.at) return; const m = per[x.sid] = per[x.sid] || {}; m[x.at] = (m[x.at] || 0) + 1; });
    const storeAt = {}; Object.keys(per).forEach(sid => { if (SW.storeTextAt(w, sid)) return; storeAt[sid] = Object.keys(per[sid]).sort((a, b) => per[sid][b] - per[sid][a] || (a < b ? -1 : 1))[0]; });
    const writes = rows.map(x => { const at = x.at && x.at !== (storeAt[x.sid] || SW.storeTextAt(w, x.sid)) ? x.at : "";
      return SW.personWrite(w, x.id, Object.assign({ texting: clean(Object.assign({}, x.texting, { at })) }, x.week ? { week: x.week } : {})); });
    Object.keys(storeAt).forEach(sid => writes.push(SW.storeTextAtWrite(w, sid, storeAt[sid])));
    const trm = plain(tr.msgs) ? tr.msgs : {}, own = {};
    SW.TEXTS.forEach(t => { if (!t.locked && T(trm[t.key]) && String(trm[t.key]) !== t.def) own[t.key] = String(trm[t.key]); });
    const d0 = S0 || {};
    const settings = SW.textingSettingsWrite(w, clean({ copiedAt: SW.now(), copiedFrom: R ? "roster" : "tracker", number: SW.e164(d0.number) || SW.e164(tr.number) || "", ownerPhone: SW.e164(d0.ownerPhone) || SW.e164(tr.owner) || "",
      eveningAt: hhmm(d0.eveningAt) || hhmm(tr.evening) || "", morningAt: hhmm(d0.morningAt) || hhmm(cl.at) || "", fuelMax: +d0.fuelMax > 0 ? +d0.fuelMax : +tr.fuelMax > 0 ? +tr.fuelMax : null,
      msgs: plain(d0.msgs) ? d0.msgs : own, trackerOn: tr.on === "1" }));
    return { writes, settings };
  };
  /* the copy, in saves of 400 at most; the settings (which mark it done) go last, so an interrupted copy runs again */
  SW.copyRun = ws => {
    const plan = SW.copyPlan(ws); if (!plan) return Promise.resolve("nothing");
    const parts = []; for (let i = 0; i < plan.writes.length; i += 400) parts.push(plan.writes.slice(i, i + 400));
    if (!parts.length) parts.push([]); parts[parts.length - 1] = parts[parts.length - 1].concat([plan.settings]);
    const stamp = SW.newId("cp");
    return parts.reduce((p, part, i) => p.then(() => SW.data.commit(part, stamp + "_" + i)), Promise.resolve()).then(() => "copied");
  };

  /* ---------- the automatic parts (the owner's own session only; never a preview, never a dispatcher's): the one-time copy, then the
     texting list written whenever what it says changes, and every 10 minutes (the days move on). SW.dataAuto = false stops them (the
     test copy does, unless ?auto=1) ---------- */
  const ownerSession = w => !!w && w.status === "ready" && w.mode === "owner" && !w.preview && !(SW.preview && SW.preview.on) && !!SW.state.user;
  const loaded = w => ownerSession(w) && w.dready && w.dayready && w.people != null && w.rosterReady !== false;
  let copyAt = 0, copying = false, rosterTimer = 0, rosterLast = "", rosterBusy = false, rosterAgain = false;
  function tryCopy(w) {
    if (copying || ((w.dsettings || {}).texting || {}).copiedAt || Date.now() - copyAt < 60000) return;
    copyAt = Date.now(); copying = true;
    SW.copyRun(w).then(r => { SW.copyResult = r; }, err => { SW.fail("copy the texting settings from the tracker", err); SW.copyResult = "failed"; }).then(() => { copying = false; });
  }
  function rosterTick() {
    const w = SW.state.ws;
    if (SW.dataAuto === false || !loaded(w) || !((w.dsettings || {}).texting || {}).copiedAt) return;
    if (rosterBusy) { rosterAgain = true; return; }
    let R; try { R = SW.rosterFor(w); } catch (e) { SW.fail("work out the texting list", e); return; }
    const j = SW.stableJson(rosterCore(R));
    if (j === rosterLast) return;
    if (w.roster && SW.stableJson(rosterCore(w.roster)) === j) { rosterLast = j; return; }
    rosterBusy = true;
    SW.data.change([{ path: ["texting", "roster"], fn: cur => (cur && SW.stableJson(rosterCore(cur)) === j ? null : { data: Object.assign({}, R, { updatedAt: SW.now() }) }) }])
      .then(() => { rosterLast = j; SW.rosterWrites = (SW.rosterWrites || 0) + 1; }, err => SW.fail("save the texting list", err))
      .then(() => { rosterBusy = false; if (rosterAgain) { rosterAgain = false; rosterTick(); } });
  }
  SW.rosterNow = rosterTick;
  SW.watch(st => {
    if (SW.dataAuto === false) return;
    const w = st.ws; if (!loaded(w)) return;
    tryCopy(w);
    clearTimeout(rosterTimer); rosterTimer = setTimeout(rosterTick, SW.rosterDelay == null ? 1500 : SW.rosterDelay);
  });
  setInterval(() => { rosterLast = ""; rosterTick(); }, 10 * 60000);
})(window.SW);
