/* SolidWave Dispatch v2 (Dec 20, 2026): More and everything under it, and Sign in. The approved pictures ("Mockups - full app (Dec 20)"):
   45 More, 46 Texts (the times and the words), 47 one text's words, 48 Backup pay and show-up pay, 49 Stores, 50 Team, 51 Setup, 52 Sign in.
   The end of the day (55 Review today, 56 a past day on Morning) is app/js/endday.js. The look is app/css/more.css (classes mo-…); the
   fold boxes, the status bar, the search box, the ••• menu, windows and motion are the shared kit's (app/js/kit.js).
   The data is texting.js's (SW.textingSettings, SW.TEXTS, SW.textCheck, SW.payWrites, SW.storeContact…): nothing here texts anyone,
   and the tracker's records are only read.

   ADDRESSES (main.js sends #/more… here first: SW.moreView(r) answers [key, page] or null for the pages that stay elsewhere)
     #/more              More (45)                      #/more/texts         Texts (46)        #/more/texts/<key>  one text (47)
     #/more/pay          Backup pay (48, the owner)     #/more/stores        Stores (49)       #/more/team         Team (50)
     #/more/setup        Setup (51, the owner)          Sign in (52) is SW.pages.signIn, drawn while signed out
     The owner took the template library, its timeline and its editor away (Dec 20): #/more/templates… opens Texts, and the old
     Texting setup (#/more/texting) opens Setup, which now holds the live texting switch. #/more/team/<…> (a person, an invite) stays
     people.js's; #/more/texting/drivers (who signed up by text) stays pages-base.js's; #/more/review (batch 7's Review the day) and
     #/more/reliability stay where they are, no longer listed on More.
   WHO SEES WHAT: the owner sees all seven rows. A dispatcher sees Texts and Stores to read (the database lets only the owner change
   them), their own access, and Sign out; never Backup pay, Team or Setup. Review today shows once the session can read the texted days. */
"use strict";
(function (SW) {
  const esc = SW.esc, I = SW.icon;
  const T = s => String(s == null ? "" : s).trim();
  const ws = () => SW.state.ws || {};
  const isOwner = () => SW.role() === "owner" && !SW.preview.on;
  /* the texts and their times are automation rules: the owner's, with the power to change them (always theirs today) */
  const mayText = () => isOwner() && SW.can("rules");
  const textsWhy = line => (isOwner() ? SW.blockedWhy("rules") : line);
  const K = () => SW.kit || {};

  /* the pictures' own icons (24-unit grid, 2-unit strokes) */
  SW.addIcons({
    moCheck: "M5 12l5 5 9-10", moChat: "M4 5h16v11H9l-5 4z", moRight: "M9 6l6 6-6 6", moPlus: "M12 5v14M5 12h14", moX: "M6 6l12 12M18 6L6 18",
    moMoney: "M5 6h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z M12 9.5a2.5 2.5 0 1 0 .01 0",
    moStore: "M4 9l1.5-5h13L20 9M4 9h16v11H4zM9 20v-6h6v6",
    moPeople: "M9 4.5a3.5 3.5 0 1 0 .01 0 M2.5 20a6.5 6.5 0 0 1 13 0 M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6",
    moGear: "M12 9a3 3 0 1 0 .01 0 M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1",
    moOut: "M10 4H5v16h5M15 8l4 4-4 4M19 12H9", moLock: "M7 11h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2z M8 11V8a4 4 0 0 1 8 0v3",
    moPhone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
    moClock: "M12 3a9 9 0 1 0 .01 0 M12 7v5l3 2", moTri: "M12 3l9.5 17h-19z M12 10v4M12 17.5v.01",
    moCal: "M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M4 10h16M9 3v4M15 3v4",
    moTruck: "M3 7h11v9H3zM14 10h4l3 3v3h-7z M7 15.7a1.8 1.8 0 1 0 .01 0 M17 15.7a1.8 1.8 0 1 0 .01 0", moUndo: "M9 14L4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3",
    moEye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 .01 0", moEyeOff: "M3 3l18 18 M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9 M6.6 6.6C3.9 8.5 2 12 2 12s4 7 10 7a9.6 9.6 0 0 0 5.4-1.6 M9.9 9.9a3 3 0 0 0 4.2 4.2",
    moDown: "M6 9l6 6 6-6", moAlert: "M12 3a9 9 0 1 0 .01 0 M12 7.5v5.5 M12 16.5v.01"
  });

  /* ================= shared pieces (the pictures' cards, rows, boxes, pills) ================= */
  const card = (inner, cls, attr) => `<div class="mo-card${cls ? " " + cls : ""}"${attr || ""}>${inner}</div>`;
  const head = (title, right, id) => `<div class="mo-head"><h2${id ? ` id="${esc(id)}"` : ""}>${esc(title)}</h2>${right || ""}</div>`;
  const rowText = (t1, t2, o) => `<span class="mo-rt"><span class="mo-t1"${o && o.id1 ? ` id="${esc(o.id1)}"` : ""}>${esc(t1)}</span>${t2 ? `<span class="mo-t2${o && o.clip ? " mo-clip" : ""}"${o && o.id2 ? ` id="${esc(o.id2)}"` : ""}>${esc(t2)}</span>` : ""}</span>`;
  const row = (t1, t2, right, o) => `<div class="mo-row"${o && o.search != null ? ` data-search="${esc(o.search)}"` : ""}>${rowText(t1, t2, o)}${right || ""}</div>`;
  const chev = () => I("moRight", "mo-go");
  const pill = (tone, text) => `<span class="mo-pill ${tone || ""}">${esc(text)}</span>`;
  const fact = (tone, icon, t1, t2, o) => `<div class="mo-fact ${tone}"${o && o.id ? ` id="${esc(o.id)}"` : ""}${o && o.live ? ' role="status"' : ""}>${I(icon)}<span class="mo-ft"><span class="mo-f1">${esc(t1)}</span>${t2 ? `<span class="mo-f2">${esc(t2)}</span>` : ""}</span></div>`;
  const av = (initials, cls) => `<span class="mo-av${cls ? " " + cls : ""}" aria-hidden="true">${esc(initials || "?")}</span>`;
  const ferr = (id, msg) => (msg ? `<span class="mo-err" id="${esc(id)}" role="alert">${I("moAlert")}<span>${esc(msg)}</span></span>` : "");
  const loadingBox = what => `<div class="empty" aria-busy="true"><div class="spinner" role="status" aria-label="${esc(what)}"></div><p>${esc(what)}</p></div>`;
  const failBox = (h, why) => `<div class="mo-card">${`<div class="mo-pad" style="padding-top:14px">${fact("red", "moAlert", h, why || "Check the internet connection, then try again. Nothing was changed.")}<button class="btn second h48" type="button" data-act="retry" style="margin-top:12px">Try again</button></div>`}</div>`;
  /* a page of More: its own navy top, the More tab lit, the page one column wide on a computer */
  const page = o => SW.frame({ active: o.active || "more", tab: o.tab || "more", top: o.top, narrow: true, action: o.action || "", body: `<div class="mo${o.cls ? " " + o.cls : ""}">${o.body}</div>` });
  /* a main button answers where it was tapped ("Saved", "9 days OK'd"): the answer is kept for a moment, so the page drawn again after
     the save (new records arrive) still shows it */
  const answers = {};
  const answered = key => { const a = key && answers[key]; return a && a.until > Date.now() ? a : null; };
  SW.moAnswer = (key, label, ms) => { const t = ms || 2200; answers[key] = { label, until: Date.now() + t }; SW.say(label); SW.set({}); setTimeout(() => SW.set({}), t + 60); };
  SW.moAnswered = answered;
  SW.moAnswerClear = key => { delete answers[key]; };
  const mainBtn = (label, attr, icon, key) => { const a = answered(key);
    return a ? `<button class="btn primary mo-mainb k-done" type="button" aria-disabled="true" ${attr}><span class="k-tick">${I("check")}</span><span>${esc(a.label)}</span></button>`
      : `<button class="btn primary mo-mainb" type="button" ${attr}>${icon ? I(icon) : ""}<span>${esc(label)}</span></button>`; };
  /* a page a dispatcher may read but not change: one box that says so, never a dead button */
  const viewOnly = line => `<div style="margin-top:14px">${fact("grey", "moLock", "View only", SW.preview.on ? "This is a preview of a dispatcher’s view: nothing can be changed." : line)}</div>`;
  SW.moUi = { card, head, row, rowText, chev, pill, fact, av, ferr, loadingBox, failBox, page, mainBtn, viewOnly };

  /* a value in a box that saves when it changes: the phone's own picker opens over it (minutes from a list, a time) */
  const MINS = [5, 10, 15, 20, 25, 30, 40, 45, 60, 90, 120];
  const minOpts = cur => (MINS.indexOf(cur) >= 0 ? MINS : MINS.concat([cur]).sort((a, b) => a - b)).map(m => `<option value="${m}"${m === cur ? " selected" : ""}>${m} min</option>`).join("");
  const boxSelect = (shown, attr, label, options, o) => `<label class="mo-box${o && o.cls ? " " + o.cls : ""}"><span aria-hidden="true">${esc(shown)}</span><select class="mo-pick" ${attr} aria-label="${esc(label)}"${o && o.dis ? " disabled" : ""}>${options}</select></label>`;
  const boxTime = (hhmm, attr, label, o) => `<label class="mo-box${o && o.cls ? " " + o.cls : ""}${SW.mins(hhmm) == null ? " none" : ""}"><span aria-hidden="true">${esc(SW.mins(hhmm) == null ? "Not set" : SW.clock(hhmm))}</span><input class="mo-pick" type="time" ${attr} value="${esc(SW.mins(hhmm) == null ? "" : hhmm.padStart(5, "0"))}" aria-label="${esc(label)}"></label>`;
  /* a value a dispatcher reads but can't change: words, not a box (a box means tap to change) */
  const roBox = shown => `<span class="mo-val ink">${esc(shown)}</span>`;
  SW.moUi.boxSelect = boxSelect; SW.moUi.boxTime = boxTime;

  /* ================= saving: one change, one save; a second change while the first is on its way goes next ================= */
  const busy = {}, flashed = {};
  const flash = k => { flashed[k] = Date.now(); setTimeout(() => SW.set({}), 2700); };
  const isFlash = k => Date.now() - (flashed[k] || 0) < 2500;
  const isBusy = k => !!(busy[k] && busy[k].on);
  const saveWhy = err => (err && err.code === "stale" ? "It was just changed on another phone. Look again." : err && err.code === "permission-denied" ? "Only the owner can change this."
    : err && err.code === "signed-out" ? "You’re signed out. Sign in again." : "Couldn’t save. Check the connection and try again.");
  /* build() makes the writes from what's on screen now, so each save names the latest version */
  function runSave(key, build, ok) {
    const b = busy[key] || (busy[key] = { on: false, again: null });
    if (b.on) { b.again = { build, ok }; return Promise.resolve("queued"); }
    let writes;
    try { writes = (build() || []).filter(Boolean); } catch (e) { SW.fail("save " + key, e, "Couldn’t save. Try again."); return Promise.resolve("failed"); }
    if (!writes.length) return Promise.resolve("nothing");
    b.on = true; SW.set({});
    return SW.data.commit(writes, SW.newId("m")).then(() => {
      b.on = false; flash(key);
      if (ok) { SW.toast(ok); SW.say(ok); }
      const a = b.again; b.again = null;
      if (a) runSave(key, a.build, a.ok); else SW.set({});
      return "saved";
    }, err => {
      b.on = false; b.again = null;
      SW.fail("save " + key, err, err && err.preview ? "" : saveWhy(err));
      SW.set({});
      return "failed";
    });
  }
  SW.moSave = runSave;

  /* the window that asks before typed changes are dropped (the kit's words) */
  function askDiscard(onDiscard) {
    SW.sheet.open({ cls: "mo-sh", title: "Discard changes?", desc: "Nothing is saved yet.",
      actions: `<button class="btn second k-redtx h48" type="button" data-sheet-act="discard">Discard</button><button class="btn primary h48" type="button" data-sheet="close" data-first>Keep editing</button>`,
      onAct: a => { if (a === "discard") { SW.sheet.close(true); onDiscard(); } } });
  }
  SW.moAskDiscard = askDiscard;

  /* ================= 45 More: everything else, one dark line each on what's inside ================= */
  const mrow = (href, icon, t1, t2, extra) => `<a class="mo-mrow" href="${esc(href)}"><span class="mo-tile">${I(icon)}</span>${rowText(t1, t2)}${extra || ""}${chev()}</a>`;
  /* Review today is the owner's for now (dispatchers don't read the texted days yet: docs/firestore-rules-v2.rules); its count shows
     once the day has loaded, so the row never jumps in later */
  const dayLoaded = w => SW.inPractice() || (w.textdays != null && SW.textReady(w) && !!w.dayready);
  function pageMore() {
    const w = ws(), own = isOwner(), me = SW.me();
    const sub = SW.preview.on ? "Preview of " + (SW.preview.name || "a dispatcher") + "’s view" : SW.role() === "owner" ? "Signed in as the owner" : "Signed in as a dispatcher";
    const one = [], two = [], three = [];
    if (own && SW.reviewSummary) {
      let badge = "";
      if (dayLoaded(w)) try { const s = SW.reviewSummary(w); badge = s.needs ? pill("amber", s.needs + (s.needs === 1 ? " needs you" : " need you")) : s.ready ? pill("", s.ready + " ready") : ""; } catch (e) { SW.fail("more review count", e); }
      one.push(mrow("#/more/today", "moCheck", "Review today", "Before today goes to the tracker", badge));
    }
    one.push(mrow("#/more/texts", "moChat", "Texts", "When drivers get texted, and the words"));
    if (own) two.push(mrow("#/more/pay", "moMoney", "Backup pay", "Backup pay and show-up pay"));
    two.push(mrow("#/more/stores", "moStore", "Stores", "Check-in times and the contractor contact"));
    if (own) two.push(mrow("#/more/team", "moPeople", "Team", "Dispatchers who use this app"));
    else {
      const m = w.member || (SW.preview.member ? { groups: SW.preview.member.groups, powers: SW.preview.member.powers } : {}) || {};
      two.push(`<button class="mo-mrow" type="button" data-act="my-access"><span class="mo-tile">${I("moPeople")}</span>${rowText("Your access", [(SW.groupsWords ? SW.groupsWords(w, m.groups) : ""), (SW.powersWords ? SW.powersWords(m.powers) : "")].filter(Boolean).join(" · "))}${chev()}</button>`);
    }
    if (own) three.push(mrow("#/more/setup", "moGear", "Setup", "The texting number, your phone, the evening time"));
    /* (another workspace to open: a person who works for more than one company) */
    let spaces = 1; try { spaces = SW.workspaces ? SW.workspaces().filter(x => !x.ended).length : 1; } catch (e) { SW.fail("more workspaces", e); }
    if (spaces > 1) three.push(mrow("#/workspace", "moStore", "Workspace", (w.company || "Your company") + " · " + SW.roleWord()));
    three.push(`<button class="mo-mrow" type="button" data-mo="signout"><span class="mo-tile">${I("moOut")}</span>${rowText("Sign out", "Signed in as " + (me.email || me.name || "you"))}</button>`);
    return page({ active: "more", top: { title: "More", sub }, body: card(one.join("")) + card(two.join("")) + card(three.join("")) });
  }
  /* Sign out asks first: one tap during dispatch shouldn't sign anyone out */
  function signOutSheet() {
    const me = SW.me(); let gone = false;
    SW.sheet.open({ cls: "mo-sh", title: "Sign out?", desc: "Signed in as " + (me.email || "you") + ". You’ll need your email and password to sign in again.",
      actions: `<button class="btn second h48" type="button" data-sheet="close" data-first>Stay</button><button class="btn primary h48" type="button" data-sheet-act="out">Sign out</button>`,
      onAct: (a, b) => {
        if (a !== "out" || gone) return; gone = true; K().busy && K().busy(b);
        SW.form = {}; if (SW.clearDrafts) SW.clearDrafts(); drafts = {}; keepDrafts(); setup = null;
        SW.data.signOut().then(() => SW.sheet.close(true), err => { gone = false; if (K().busy) K().busy(b, false); SW.fail("sign out", err, "Couldn’t sign out. Try again."); });
      } });
  }

  /* ================= 46 Texts: the times, then each text's words as one folded line ================= */
  const GROUPS = [["checkin", "Morning check-in", true], ["replies", "Replies", false], ["covers", "Covering a route", false]];
  /* what each text is for (the edit page's line under its name) */
  const ABOUT = { askMiles: "the first morning question", askTruck: "which truck, for drivers asked each morning", askRoutes: "the route screenshots and how many",
    askFuel: "the last morning question", remind: "when a question has no answer", allDone: "after the last answer", fuel: "after NEED FUEL",
    notWorking: "after NOT WORKING", working: "after WORKING", truckUnknown: "when a truck number isn’t one of yours", accident: "when a text sounds like an accident",
    passedOn: "when a text is passed on to you", offer: "a route offered to a driver", covered: "a TAKE after the route was covered",
    comingBack: "WORKING after someone took the route", keepCover: "to the driver whose route the cover keeps", giveBack: "to the cover when the route goes back" };
  /* what each text tells the driver to send back (the rule's line: "This one does: …") */
  const BACK = { askMiles: "a PICTURE of the mileage, or NOT WORKING", askTruck: "the truck they’re in", askRoutes: "SCREENSHOTS of the routes, then the NUMBER of routes",
    askFuel: "NEED FUEL and about how much, or NO", remind: "what’s still missing, or NOT WORKING", allDone: "NEED FUEL or NOT WORKING, only if they need to",
    fuel: "a PICTURE of the receipt", notWorking: "WORKING, if it was a mistake", working: "nothing to send back: it says they’re working", truckUnknown: "CONFIRM and the truck, or the right TRUCK",
    accident: "to call 911 if anyone is hurt, then you", passedOn: "No reply needed", offer: "TAKE or NO", covered: "No reply needed", comingBack: "No reply needed",
    keepCover: "No reply needed", giveBack: "No reply needed" };
  const textOf = key => SW.TEXTS.find(t => t.key === key) || null;
  const settingsReady = w => !!w.dsettings || !!w.dfail;
  function pageTexts() {
    const w = ws(), S = SW.textingSettings(w), own = mayText();
    const top = { title: "Texts", sub: "When drivers get texted, and the words", back: "more" };
    if (!settingsReady(w)) return page({ top: Object.assign({}, top, { dots: false }), body: loadingBox("Loading the texts") });
    if (w.dfail) return page({ top: Object.assign({}, top, { dots: false }), body: failBox("The texts couldn’t load") });
    const k = f => "tx:" + f, cls = f => (isFlash(k(f)) ? "saved" : "") + (isBusy(k(f)) ? " busy" : "");
    const mins = (f, label, line) => row(label, line, own ? boxSelect(S[f] + " min", `data-mo-set="${f}"`, label + ", minutes " + line.toLowerCase(), minOpts(S[f]), { cls: cls(f) }) : roBox(S[f] + " min"));
    const times = card(head("Times") + `<div class="mo-rows">`
      + row("Morning text", "Set on each driver’s page", `<span class="mo-val">Each driver</span>`)
      + mins("remindMin", "Reminder", "After a question has no answer")
      + mins("alertMin", "Alert to you", "After the reminder, if no check-in")
      + mins("fuelRemindMin", "Fuel reminder to you", "After a driver needs fuel")
      + mins("lateWaitMin", "Driver running late", "The reminder waits this long after they say so")
      + row("Evening text to you", "The day’s check-ins, for your OK", own ? boxTime(S.eveningAt, 'data-mo-set="eveningAt"', "Evening text to you, the time", { cls: cls("eveningAt") }) : roBox(SW.clock(S.eveningAt)))
      + row("Texts per driver", "Most in one day", `<button class="mo-box locked" type="button" data-mo="limit" aria-label="${esc("Texts per driver: " + S.limit + ", locked. Why")}">${I("moLock")}<span>${esc(S.limit)}</span></button>`)
      + `</div>`);
    const folds = GROUPS.map(([g, title, open]) => {
      const list = SW.TEXTS.filter(t => t.group === g && !t.locked);
      if (!list.length) return "";
      const rows = list.map(t => `<a class="mo-wrow" href="#/more/texts/${esc(t.key)}" data-search="${esc(t.name)}">${rowText(t.name, flat(S.msgs[t.key]), { clip: true })}${chev()}</a>`).join("");
      return SW.fold({ id: "texts:" + g, title, count: list.length, open, line: list.map(t => t.name).join(" · "), body: rows });
    }).join("");
    const signup = card(`<div class="mo-row mo-lockrow">${I("moLock")}${rowText("Sign-up texts", "Approved with the texting number. Can’t be changed.")}</div>`);
    return page({ top, body: (own ? "" : viewOnly(textsWhy("Only the owner changes the texts and their times."))) + times + folds + signup });
  }
  const flat = s => String(s == null ? "" : s).replace(/\s*\n\s*/g, " ");
  /* why the 10 is locked */
  function limitSheet() {
    const S = SW.textingSettings(ws());
    SW.sheet.open({ cls: "mo-sh", title: "Texts per driver: " + S.limit, desc: "Drivers signed up for “Up to " + S.limit + " msgs/day”, and the texting number was approved with those words. So no driver gets more than " + S.limit + " texts in one day. After the " + S.limit + "th, the app asks you to call them instead.",
      actions: `<button class="btn primary h48" type="button" data-sheet="close" data-first style="flex:1 1 auto">Close</button>` });
  }
  function saveTextingSetting(field, value) {
    const w = ws(), S = SW.textingSettings(w);
    if (!mayText()) return;
    const v = field === "eveningAt" ? (SW.mins(value) == null ? "" : SW.hm(SW.mins(value))) : Math.round(Number(value));
    if (field === "eveningAt" && !v) { SW.toast("Pick a time."); SW.set({}); return; }
    const errs = SW.textingSettingsProblems({ [field]: v });
    if (errs[field]) { SW.toast(errs[field]); SW.set({}); return; }
    if (S[field] === v) return;
    const label = { remindMin: "Reminder", alertMin: "Alert to you", fuelRemindMin: "Fuel reminder", lateWaitMin: "Running late", eveningAt: "Evening text" }[field] || "It";
    runSave("tx:" + field, () => [SW.textingSettingsWrite(ws(), { [field]: v })], label + ": " + (field === "eveningAt" ? SW.clock(v) : v + " min") + ". Saved.");
  }

  /* ================= 47 one text: its words, the name parts as chips, the send-back rule, what the driver sees ================= */
  const DKEY = () => "sw.more.drafts." + ((SW.state.user || {}).uid || "");
  let drafts = (() => { try { return JSON.parse(sessionStorage.getItem(DKEY()) || "{}") || {}; } catch (e) { return {}; } })();
  const keepDrafts = () => { try { sessionStorage.setItem(DKEY(), JSON.stringify(drafts || {})); } catch (e) { SW.fail("keep the typed words", e); } };
  const savedWords = key => SW.textingSettings(ws()).msgs[key] || SW.textDef(key);
  const wordsNow = key => (drafts[key] != null ? drafts[key] : savedWords(key));
  const textDirty = key => drafts[key] != null && tidy(drafts[key]) !== tidy(savedWords(key));
  const tidy = s => String(s == null ? "" : s).replace(/\r/g, "").replace(/[ \t ]+\n/g, "\n").replace(/\s+$/, "").replace(/^\s+/, "");
  /* the sample driver the preview fills in: the first one with texts on (else the first driver) */
  function sampleDriver(w) {
    const list = (w.drivers || []).filter(SW.crewable).slice().sort((a, b) => T(a.name).localeCompare(T(b.name)));
    return list.find(d => SW.driverTexting(w, d.id).on && SW.e164(d.phone)) || list[0] || { id: "", name: "Alex Driver" };
  }
  function sampleVals(w, key, d) {
    const S = SW.textingSettings(w), first = SW.first(d.name) || "Alex", trucks = (w.trucks || []).map(t => T(t.unit)).filter(Boolean), ex = trucks[1] || trucks[0] || "1234";
    const other = (w.drivers || []).filter(SW.crewable).find(x => x.id !== d.id) || { name: "Ben" }, sid = d.storeId, s = (w.stores || []).find(x => x.id === sid);
    const start = (SW.storeSet(w, sid) || {}).start || "05:30";
    return { "{First Name}": first, "{Company}": T(w.company) || "Driver texts", "{Owner Phone}": S.ownerPhone ? SW.phoneText(S.ownerPhone) : "us",
      "{Truck Line}": "TRUCK and its number, like TRUCK " + ex, "{Missing}": "a PICTURE of your mileage", "{Truck}": "9" + ex, "{Example Truck}": ex,
      "{Route}": SW.first(other.name) + "’s route", "{Store}": s ? SW.storeShort(s, w.stores) : "the store", "{Start Time}": SW.clock(start) || "5:30 AM",
      "{Ends}": SW.clock(SW.hm(Math.max(0, (SW.mins(start) || 330) - 50))) || "4:40 AM", "{Cover}": SW.first(other.name) || "Ben", "{Driver}": SW.first(other.name) || "Maya" };
  }
  const chipHtml = f => `<span class="mo-ph" contenteditable="false" data-f="${esc(f)}">${esc(f.slice(1, -1))}</span>`;
  const edHtml = text => String(text).split(/(\{[^{}]*\})/).map(p => (/^\{[^{}]*\}$/.test(p) ? chipHtml(p) : esc(p).replace(/\n/g, "<br>"))).join("") + (/\n$/.test(text) ? "<br>" : "");
  /* the words back out of the box: text as typed, a chip as its {Field}, a line break as a new line */
  function edText(el) {
    let out = "";
    const walk = n => n.childNodes.forEach(c => {
      if (c.nodeType === 3) out += c.nodeValue.replace(/ /g, " ").replace(/​/g, "");
      else if (c.nodeType === 1) {
        if (c.classList && c.classList.contains("mo-ph")) out += c.dataset.f || "";
        else if (c.tagName === "BR") out += "\n";
        else if (/^(DIV|P)$/.test(c.tagName)) { if (out && !/\n$/.test(out)) out += "\n"; walk(c); }
        else walk(c);
      }
    });
    walk(el);
    return out.replace(/\n$/, "");
  }
  /* where the caret is, counted in the words' letters (a chip counts as its {Field}), so a redraw can put it back */
  function caretGet(el) {
    const sel = getSelection(); if (!sel.rangeCount) return null;
    const r = sel.getRangeAt(0); if (!el.contains(r.startContainer)) return null;
    const pre = document.createRange(); pre.selectNodeContents(el); pre.setEnd(r.startContainer, r.startOffset);
    const box = document.createElement("div"); box.appendChild(pre.cloneContents());
    return edText(box).length + (/\n$/.test(edTextRaw(box)) ? 1 : 0);
  }
  const edTextRaw = el => { let s = ""; el.childNodes.forEach(c => { s += c.nodeType === 3 ? c.nodeValue : c.tagName === "BR" ? "\n" : c.classList && c.classList.contains("mo-ph") ? c.dataset.f || "" : edTextRaw(c); }); return s; };
  function caretSet(el, n) {
    let left = n == null ? Infinity : n; const sel = getSelection(), r = document.createRange();
    const place = (node, off) => { r.setStart(node, off); r.collapse(true); sel.removeAllRanges(); sel.addRange(r); };
    const kids = [...el.childNodes];
    for (let i = 0; i < kids.length; i++) {
      const c = kids[i], len = c.nodeType === 3 ? c.nodeValue.length : c.tagName === "BR" ? 1 : c.classList && c.classList.contains("mo-ph") ? (c.dataset.f || "").length : c.textContent.length;
      if (left <= len) { if (c.nodeType === 3) place(c, left); else place(el, left === 0 ? i : i + 1); return; }
      left -= len;
    }
    place(el, kids.length);
  }
  let edRange = null, edCaret = null;
  document.addEventListener("selectionchange", () => {
    const el = document.getElementById("moEd"), sel = getSelection(); if (!el || !sel.rangeCount) return;
    const r = sel.getRangeAt(0); if (!el.contains(r.startContainer)) return;
    edRange = r.cloneRange(); edCaret = caretGet(el);
  });
  function insertNode(el, node) {
    const sel = getSelection(); let r = edRange && el.contains(edRange.startContainer) ? edRange.cloneRange() : null;
    if (!r) { r = document.createRange(); r.selectNodeContents(el); r.collapse(false); }
    r.deleteContents(); r.insertNode(node);
    r.setStartAfter(node); r.collapse(true);
    sel.removeAllRanges(); sel.addRange(r); edRange = r.cloneRange();
  }
  const ruleOf = (key, text) => { const p = SW.textCheck(key, text); return p.length ? { ok: false, line: p[0] } : { ok: true, line: "This one does: " + (BACK[key] || "it says what to send back") + "." }; };
  const ruleHtml = (key, text) => { const r = ruleOf(key, text); return fact(r.ok ? "green" : "red", r.ok ? "moCheck" : "moAlert", "Every driver text must say exactly what to send back.", r.line, { id: "moRule" }); };
  /* the rule's box follows the words in place; it's said aloud only when it turns red or green again */
  function paintRule(key, text) {
    const box = document.getElementById("moRule"); if (!box) return;
    const r = ruleOf(key, text), was = box.classList.contains("green");
    if (was !== r.ok) { box.outerHTML = ruleHtml(key, text); SW.say(r.ok ? "The text says what to send back." : r.line); return; }
    const l = box.querySelector(".mo-f2"); if (l && l.textContent !== r.line) l.textContent = r.line;
  }
  function pageText(key) {
    const w = ws(), def = textOf(key), own = mayText();
    if (!def) return page({ top: { title: "Texts", sub: "A text", back: "more/texts" }, body: card(`<div class="mo-pad" style="padding-top:14px">${fact("grey", "moChat", "This text isn’t here", "Go back to Texts and pick one.")}</div>`) });
    const top = { title: def.name, sub: "Texts · " + (ABOUT[key] || "a text"), back: "more/texts" };
    if (!settingsReady(w)) return page({ top, body: loadingBox("Loading the words") });
    if (w.dfail) return page({ top, body: failBox("The words couldn’t load") });
    const S = SW.textingSettings(w), text = wordsNow(key), d = sampleDriver(w), edit = own && !def.locked;
    const adds = edit ? `<div class="mo-adds">${SW.textFields(key).map(f => `<button class="btn second mo-sbtn" type="button" data-mo-add="${esc(f)}" aria-label="${esc("Add " + f.slice(1, -1) + " to the words")}">${I("moPlus")}<span>${esc(f.slice(1, -1))}</span></button>`).join("")}</div>` : "";
    /* the original words can come back (they're saved only with Save text) */
    const back = edit && (!!S.changed[key] || tidy(text) !== tidy(def.def)) ? `<button class="mo-tlink" type="button" data-mo="orig">Put back the original words</button>` : "";
    const words = card(head("The words", "", "moEdL")
      + `<div class="mo-edw"><div class="mo-ed${edit ? "" : " ro"}" id="moEd"${edit ? ' contenteditable="true" role="textbox" aria-multiline="true" spellcheck="true"' : ' role="textbox" aria-readonly="true"'} aria-labelledby="moEdL" aria-describedby="moRule">${edHtml(text)}</div></div>`
      + adds + `<div class="mo-pad">${ruleHtml(key, text)}${textDirty(key) ? `<p class="mo-unsaved" id="moUnsaved">Not saved yet</p>` : ""}${back}</div>`);
    const showTime = key === "askMiles" ? SW.clock(SW.driverTexting(w, d.id).time || S.morningAt) : "";
    const preview = card(head("What " + (SW.first(d.name) || "the driver") + " sees")
      + `<div class="mo-pad mo-prevp"><div class="mo-bubw"><div class="mo-bub" id="moPrev">${esc(SW.fillText(tidy(text), sampleVals(w, key, d)))}</div>${showTime ? `<span class="mo-bt">${esc(showTime)}</span>` : ""}</div></div>`);
    const ro = own ? (def.locked ? `<div style="margin-top:14px">${fact("grey", "moLock", "This text can’t be changed", "The texting number was approved with these words.")}</div>` : "")
      : viewOnly(textsWhy("Only the owner changes the words of the texts."));
    return page({ top, body: ro + words + preview, action: edit ? mainBtn("Save text", 'data-mo="save-text" data-key="' + esc(key) + '"', "", "text:" + key) : "" });
  }
  /* each change in the box: the draft, the rule, the preview, "Not saved yet" (drawn in place: a redraw would move the caret) */
  function onEdit(key) {
    const el = document.getElementById("moEd"); if (!key || !el) return;
    const text = edText(el);
    drafts[key] = text; keepDrafts();
    paintRule(key, text);
    el.classList.remove("bad");
    const w = ws(), prev = document.getElementById("moPrev");
    if (prev) prev.textContent = SW.fillText(tidy(text), sampleVals(w, key, sampleDriver(w)));
    const dirty = textDirty(key), un = document.getElementById("moUnsaved"), rule = document.getElementById("moRule");
    if (dirty && !un && rule) rule.insertAdjacentHTML("afterend", `<p class="mo-unsaved" id="moUnsaved">Not saved yet</p>`);
    if (!dirty && un) un.remove();
  }
  function saveText(key, btn) {
    const el = document.getElementById("moEd"), def = textOf(key); if (!el || !def || def.locked || !mayText()) return;
    if (btn.classList.contains("busy") || btn.getAttribute("aria-disabled") === "true") return;
    const text = tidy(edText(el)), r = ruleOf(key, text);
    if (!r.ok) {
      const box = document.getElementById("moRule"); if (box) box.outerHTML = ruleHtml(key, text);
      el.classList.add("bad"); el.focus(); SW.say("Not saved. " + r.line); return;
    }
    if (text === tidy(savedWords(key))) { delete drafts[key]; keepDrafts(); SW.toast("Nothing changed yet."); return; }
    const wr = SW.textWordsWrite(ws(), key, text); if (!wr) return;
    K().busy && K().busy(btn);
    SW.data.commit([wr], SW.newId("m")).then(() => {
      if (K().busy) K().busy(btn, false);
      delete drafts[key]; keepDrafts();
      SW.moAnswer("text:" + key, "Saved", 1200);
      setTimeout(() => { delete answers["text:" + key]; if (SW.route()[1] === "texts" && SW.route()[2] === key) SW.back("more/texts"); }, 650);
    }, err => {
      if (K().busy) K().busy(btn, false);
      SW.fail("save the words of " + key, err, err && err.preview ? "" : saveWhy(err));
      if (K().answer && !(err && err.preview)) K().answer(btn, "Didn’t save: try again", { tone: "fail" });
    });
  }

  /* ================= 48 Backup pay and show-up pay (the owner only) ================= */
  const moneyBox = (amount, attr, label, cls) => `<button class="mo-box${amount == null ? " none" : ""}${cls ? " " + cls : ""}" type="button" ${attr} aria-label="${esc(label)}">${amount == null ? "<span>Not set</span>" : `<span class="mo-cur">$</span><span>${esc(fmtAmt(amount))}</span>`}</button>`;
  const fmtAmt = n => (Math.round(n * 100) % 100 ? (+n).toFixed(2) : String(Math.round(n)));
  const onlyOwnerPage = (title, sub, line) => page({ top: { title, sub, back: "more" }, body: card(`<div class="mo-pad" style="padding-top:14px">${fact("grey", "moLock", "Only the owner sees this", line)}</div>`) });
  function pagePay() {
    const w = ws(), top = { title: "Backup pay", sub: "And show-up pay · only you see these", back: "more" };
    if (!isOwner()) return onlyOwnerPage("Backup pay", "And show-up pay", SW.preview.on ? "This is a preview of a dispatcher’s view: dispatchers never see pay." : "Pay stays with the owner.");
    if (w.pay == null && !w.dfail) return page({ top, body: loadingBox("Loading pay") });
    if (w.dfail) return page({ top, body: failBox("Pay couldn’t load") });
    const bp = SW.backupPay(w), su = SW.showUpPay(w), k = "pay", cls = isFlash(k) ? "saved" : isBusy(k) ? "busy" : "";
    const body = card(head("Backup pay") + `<div class="mo-rows">` + row("Per day", "For each day a driver is the backup", moneyBox(bp, 'data-mo="pay-backup"', "Backup pay per day: " + (bp == null ? "not set" : "$" + fmtAmt(bp)) + ". Change it", cls)) + `</div>`)
      + card(head("Show-up pay") + `<div class="mo-rows">`
        + `<div class="mo-row">${rowText("Show-up pay", "Off unless you set it", { id1: "moSuT", id2: "moSuW" })}<span class="mo-swl" aria-hidden="true">${su.on ? "On" : "Off"}</span><button class="mo-sw${isBusy("pay:sw") ? " busy" : ""}" type="button" role="switch" aria-checked="${su.on}" aria-labelledby="moSuT" aria-describedby="moSuW" data-mo="showup"></button></div>`
        + row("Amount", "You can change it once, for one driver", moneyBox(su.amount, 'data-mo="pay-showup"', "Show-up pay amount: " + (su.amount == null ? "not set" : "$" + fmtAmt(su.amount)) + ". Change it", cls))
        + `<div class="mo-note2">What a driver gets for coming in and being sent home. The contractor never pays it. It goes into Driver pay when you OK the day.</div>`
        + `</div>`);
    return page({ top, body });
  }
  /* a typed amount in a window ("$150", "150 dollars" are fine) */
  function amountSheet(o) {
    let busyNow = false;
    const draw = msg => `<div class="mo-sb"><label class="mo-fld"><span class="mo-fl">${esc(o.label)}</span><span class="mo-in${msg ? " bad" : ""}"><span class="mo-cur">$</span><input id="moAmt" type="text" inputmode="decimal" autocomplete="off" value="${esc(o.value == null ? "" : fmtAmt(o.value))}" placeholder="0" data-first${msg ? ' aria-invalid="true" aria-describedby="moAmt_e"' : ""}></span>${ferr("moAmt_e", msg)}</label>${o.line ? `<p class="mo-dark">${esc(o.line)}</p>` : ""}</div>`;
    SW.sheet.open({ cls: "mo-sh", title: o.title, body: draw(""),
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="save">${esc(o.button)}</button>`,
      onAct: (a, b) => {
        if (a !== "save" || busyNow) return;
        const raw = (document.getElementById("moAmt") || {}).value || "", n = SW.typedAmount(raw);
        if (n == null || !(n >= 0) || n > 100000) { const box = document.querySelector("#sheet .shb"); if (box) { box.innerHTML = draw("Type the amount, like 50."); const i = document.getElementById("moAmt"); if (i) { i.value = raw; i.focus(); } } return; }
        busyNow = true; if (K().busy) K().busy(b);
        SW.data.commit(o.writes(n), SW.newId("m")).then(() => { SW.sheet.close(true); flash("pay"); SW.toast(o.done(n)); SW.say(o.done(n)); },
          err => { busyNow = false; if (K().busy) K().busy(b, false); SW.fail("save " + o.title, err, err && err.preview ? "" : saveWhy(err)); });
      } });
  }
  function showUpSwitch() {
    const w = ws(), su = SW.showUpPay(w), c = SW.payDoc(w) || {};
    if (!isOwner() || isBusy("pay:sw")) return;
    if (su.on || c.showUpOn) { runSave("pay:sw", () => SW.payWrites(ws(), { showUpOn: false }), "Show-up pay is off"); return; }
    if (su.amount == null) {
      amountSheet({ title: "Show-up pay", label: "Amount for coming in and being sent home", value: null, button: "Turn on show-up pay", line: "The contractor never pays it. It goes into Driver pay when you OK the day.",
        writes: n => SW.payWrites(ws(), { showUpOn: n > 0, showUp: n }), done: n => (n > 0 ? "Show-up pay is on: $" + fmtAmt(n) : "Show-up pay stays off") });
      return;
    }
    runSave("pay:sw", () => SW.payWrites(ws(), { showUpOn: true }), "Show-up pay is on: $" + fmtAmt(su.amount));
  }

  /* ================= 49 Stores: one foldable box per store ================= */
  const num = s => T(s && s.num);
  /* "Carthage · 3401": the city and the store's number, as the pictures name a store */
  const storeName = s => (s ? (T(s.city) || T(s.retailer) || "Store") + (num(s) ? " · " + num(s) : "") : "A store");
  /* (the Schedule's page draws the same words; whichever file loads first keeps its own) */
  if (!SW.storeTitle) SW.storeTitle = storeName;
  const short = hhmm => { const m = SW.mins(hhmm); return m == null ? "" : m < 720 ? SW.clockShort(m) : SW.clock(hhmm); };
  /* the stores Dispatch runs routes at (those in a group), by store number */
  SW.dispatchStores = w => (w.stores || []).filter(s => SW.groupOfStore(w, s.id)).slice().sort((a, b) => num(a).localeCompare(num(b), undefined, { numeric: true }) || T(a.city).localeCompare(T(b.city)));
  function storesSub(w, list) {
    const pays = [...new Set(list.map(s => T(s.payer)).filter(Boolean))];
    return SW.plural(list.length, "store") + (pays.length === 1 ? " · one contractor" : pays.length > 1 ? " · " + pays.length + " contractors" : "");
  }
  function pageStores() {
    const w = ws(), own = isOwner(), top = { title: "Stores", sub: "", back: "more" };
    if (!w.dready && !w.dfail) return page({ top: Object.assign(top, { sub: "Loading", dots: false }), body: loadingBox("Loading the stores") });
    if (w.dfail) return page({ top: Object.assign(top, { sub: "Couldn’t load", dots: false }), body: failBox("The stores couldn’t load") });
    const list = SW.dispatchStores(w);
    top.sub = storesSub(w, list);
    if (!list.length) return page({ top: Object.assign(top, { dots: false }), body: card(`<div class="mo-pad" style="padding-top:14px">${fact("grey", "moStore", "No stores yet", "Stores show here once they run routes in Dispatch.")}</div>`) });
    const boxes = list.map((s, i) => {
      const d = SW.storeSet(w, s.id) || {}, at = SW.storeTextAt(w, s.id), c = SW.storeContact(w, s.id), routes = Math.max(1, d.trucks | 0 || 1);
      const tz = SW.stateTz(s.state) || (SW.groupById(w, SW.groupOfStore(w, s.id)) || {}).tz || "", key = "st:" + s.id, cls = isFlash(key) ? "saved" : isBusy(key) ? "busy" : "";
      const contactLine = c ? [c.name, c.phone ? SW.phoneText(c.phone) : c.email].filter(Boolean).join(" · ") : SW.storeContacts(w, s.id).length ? "None picked yet" : "No contacts for this store in the tracker";
      const rows = row("Morning text", "Each driver’s check-in text", own ? boxTime(at, `data-mo-store="textAt" data-sid="${esc(s.id)}"`, storeName(s, w) + ": morning text time", { cls }) : roBox(at ? SW.clock(at) : "Not set"))
        + row("Routes", "One truck and one driver each", own ? `<button class="mo-box${cls ? " " + cls : ""}" type="button" data-mo="routes" data-sid="${esc(s.id)}" aria-label="${esc(storeName(s, w) + ": " + SW.plural(routes, "route") + ". Change")}">${esc(routes)}</button>` : roBox(String(routes)))
        + row("Contractor contact", contactLine, own ? `<button class="mo-link" type="button" data-mo="contact" data-sid="${esc(s.id)}" aria-label="${esc("Change the contractor contact for " + storeName(s, w))}">${c ? "Change" : "Pick"}</button>` : "")
        + row("Time zone", "From the store’s state", `<span class="mo-val ink">${esc(tz ? SW.tzName(tz) : "Not known")}</span>`);
      const chips = [{ tone: "grey", text: SW.plural(routes, "route") }, at ? { tone: "grey", text: "Texts at " + short(at) } : { tone: "amber", text: "No morning text time" }, c ? { tone: "grey", text: c.name || c.phone } : { tone: "amber", text: "No contractor contact" }];
      return SW.fold({ id: "stores:" + s.id, title: storeName(s, w), open: i === 0, chips, body: `<div class="mo-srows">${rows}</div>`,
        search: [s.city, s.num, s.retailer, s.state, c && c.name].filter(Boolean).join(" ") });
    }).join("");
    return page({ top, body: (own ? "" : viewOnly("Only the owner changes the stores’ times and contacts.")) + SW.searchBox({ id: "moStoreQ", label: "Search stores", scope: "stores", none: "No stores match" }) + boxes });
  }
  function routesSheet(sid) {
    const w = ws(), s = (w.stores || []).find(x => x.id === sid), d = SW.storeSet(w, sid); if (!s || !d || !isOwner()) return;
    const cur = Math.max(1, d.trucks | 0 || 1), max = Math.max(20, cur), opts = []; for (let n = 1; n <= max; n++) opts.push(`<option value="${n}"${n === cur ? " selected" : ""}>${SW.plural(n, "route")}</option>`);
    let busyNow = false;
    SW.sheet.open({ cls: "mo-sh", title: "Routes at " + (T(s.city) || "this store"), body: `<div class="mo-sb"><label class="mo-fld"><span class="mo-fl">Routes</span><span class="mo-in"><select id="moRoutes" data-first aria-label="Routes at ${esc(T(s.city) || "this store")}">${opts.join("")}</select>${I("moDown", "mo-sel-ic")}</span></label><p class="mo-dark">Each route is one truck and one driver. The change counts from today’s routes on.</p></div>`,
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="save">Save routes</button>`,
      onAct: (a, b) => {
        if (a !== "save" || busyNow) return;
        const n = Math.max(1, Math.min(max, +((document.getElementById("moRoutes") || {}).value) || cur));
        if (n === cur) { SW.sheet.close(true); return; }
        busyNow = true; if (K().busy) K().busy(b);
        const now = SW.storeSet(ws(), sid) || d;
        SW.data.commit([SW.storePatchWrite(ws(), sid, { trucks: n, truckIds: (Array.isArray(now.truckIds) ? now.truckIds : []).slice(0, n) })], SW.newId("m")).then(() => {
          SW.sheet.close(true); flash("st:" + sid); const m = (T(s.city) || "The store") + ": " + SW.plural(n, "route") + ". Saved."; SW.toast(m); SW.say(m);
        }, err => { busyNow = false; if (K().busy) K().busy(b, false); SW.fail("save routes", err, err && err.preview ? "" : saveWhy(err)); });
      } });
  }
  function contactSheet(sid) {
    const w = ws(), s = (w.stores || []).find(x => x.id === sid); if (!s || !isOwner()) return;
    const list = SW.storeContacts(w, sid), cur = SW.storeContact(w, sid);
    let pick = cur ? cur.id : (list[0] || {}).id || "", busyNow = false;
    if (!list.length) {
      SW.sheet.open({ cls: "mo-sh", title: "Contractor contact", desc: (T(s.city) || "This store") + " has no contacts in the tracker yet. Add them in the tracker, on the store, then pick one here.",
        actions: `<button class="btn second h48" type="button" data-sheet="close" data-first>Close</button><a class="btn primary h48" href="${esc(SW.TRACKER_URL)}" target="_blank" rel="noopener">Open the tracker</a>` });
      return;
    }
    const opts = () => `<div class="mo-sb"><div class="mo-opts" role="radiogroup" aria-label="Contractor contact">${list.map((c, i) => `<button class="mo-opt" type="button" role="radio" aria-checked="${c.id === pick}" data-sheet-act="pick:${esc(c.id)}"${i ? "" : " data-first"}><span class="mo-radio" aria-hidden="true"></span>${rowText(c.name || "No name", [c.role, c.phone ? SW.phoneText(c.phone) : c.email].filter(Boolean).join(" · "))}</button>`).join("")}</div><p class="mo-dark">Won’t run texts to the contractor go to this person.</p></div>`;
    SW.sheet.open({ cls: "mo-sh", title: "Contractor contact", desc: "For " + storeName(s, w) + ", from the store’s contacts in the tracker.", body: opts(),
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="save">Save contact</button>`,
      onAct: (a, b) => {
        if (a.indexOf("pick:") === 0) { pick = a.slice(5); const box = document.querySelector("#sheet .shb"); if (box) box.innerHTML = opts(); const f = document.querySelector("#sheet .mo-opt[aria-checked='true']"); if (f) f.focus(); return; }
        if (a !== "save" || busyNow) return;
        const c = list.find(x => x.id === pick); if (!c) return;
        if (cur && cur.picked && cur.id === c.id) { SW.sheet.close(true); return; }
        busyNow = true; if (K().busy) K().busy(b);
        SW.data.commit([SW.storeContactWrite(ws(), sid, c)], SW.newId("m")).then(() => { SW.sheet.close(true); flash("st:" + sid); const m = "Contractor contact: " + (c.name || "saved") + ". Saved."; SW.toast(m); SW.say(m); },
          err => { busyNow = false; if (K().busy) K().busy(b, false); SW.fail("save the contractor contact", err, err && err.preview ? "" : saveWhy(err)); });
      } });
  }

  /* ================= 50 Team: who uses the app, one button to invite a dispatcher ================= */
  const teamOf = w => Object.values(w.team || {}).filter(t => t && t.role === "dispatcher").sort((a, b) => T(a.name || a.email).localeCompare(T(b.name || b.email)));
  const invitesOf = w => Object.values(w.invites || {}).filter(x => x && !x.used).sort((a, b) => (b.created || 0) - (a.created || 0));
  const md = ms => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  function pageTeam() {
    const w = ws(), top = { title: "Team", sub: "Who uses SolidWave Dispatch", back: "more" };
    if (!isOwner()) return onlyOwnerPage("Team", "Who uses SolidWave Dispatch", SW.preview.on ? "This is a preview of a dispatcher’s view. Exit the preview to change who can use the app." : "Ask the owner to change who can use Dispatch.");
    if ((w.team == null || w.invites == null) && !(w.xfail && (w.xfail.team || w.xfail.invites))) return page({ top, body: loadingBox("Loading the team") });
    if (w.xfail && (w.xfail.team || w.xfail.invites)) return page({ top, body: failBox("The team couldn’t load") });
    const now = SW.now();
    const person = (o) => `<${o.href ? `a href="${esc(o.href)}"` : "div"} class="mo-row mo-prow">${av(o.ini)}${rowText(o.t1, o.t2)}${o.pill || ""}${o.href ? chev() : ""}</${o.href ? "a" : "div"}>`;
    const rows = [person({ ini: "You", t1: "You", t2: "Sees everything, money too", pill: pill("green", "Owner") })]
      .concat(teamOf(w).map(t => person({ href: "#/more/team/" + encodeURIComponent(t.id), ini: SW.initials(T(t.name) || t.email), t1: T(t.name) || t.email, t2: t.email || "", pill: pill("", "Dispatcher") })))
      .concat(invitesOf(w).map(x => person({ href: "#/more/team/link/" + encodeURIComponent(x.id), ini: SW.initials(T(x.name) || x.email), t1: T(x.name) || x.email,
        t2: x.expires > now ? (x.email ? x.email + " · " : "") + "the link works until " + md(x.expires) : "The link ran out · send a new invite", pill: x.expires > now ? pill("amber", "Invited") : pill("", "Link ran out") })));
    const body = card(head("People") + `<div class="mo-rows">${rows.join("")}<div class="mo-info">${I("moPeople")}<span>Dispatchers see the same Morning, without money.</span></div></div>`);
    return page({ top, body, action: `<a class="btn primary mo-mainb" href="#/more/team/invite">${I("moPlus")}<span>Invite a dispatcher</span></a>` });
  }

  /* ================= 51 Setup: three questions, once, then what's already set ================= */
  let setup = null;   /* what's typed, until it's saved: { number, ownerPhone, eveningAt, err } */
  const setupFrom = S => ({ number: S.number ? SW.phoneText(S.number) : "", ownerPhone: S.ownerPhone ? SW.phoneText(S.ownerPhone) : "", eveningAt: S.eveningAt || "19:00", err: {} });
  const setupDirty = () => { if (!setup) return false; const S = SW.textingSettings(ws()); return SW.e164(setup.number) !== (S.number || "") || SW.e164(setup.ownerPhone) !== (S.ownerPhone || "") || (SW.mins(setup.eveningAt) == null ? "" : SW.hm(SW.mins(setup.eveningAt))) !== S.eveningAt
    || (!SW.e164(setup.number) && T(setup.number) !== "") || (!SW.e164(setup.ownerPhone) && T(setup.ownerPhone) !== ""); };
  const joinLine = n => (SW.e164(n) ? "Then text JOIN from it to " + SW.phoneText(n) + ". Alerts come to you after that." : "Then text JOIN from it to your texting number. Alerts come to you after that.");
  let liveBusy = false;
  function pageSetup() {
    const w = ws(), top = { title: "Setup", sub: "Three questions, once", back: "more" };
    if (!isOwner()) return onlyOwnerPage("Setup", "The texting number, your phone, the evening time", SW.preview.on ? "This is a preview of a dispatcher’s view: Setup is the owner’s." : "Setup is the owner’s.");
    if (!settingsReady(w)) return page({ top, body: loadingBox("Loading setup") });
    if (w.dfail) return page({ top, body: failBox("Setup couldn’t load") });
    const S = SW.textingSettings(w); if (!setup) setup = setupFrom(S);
    const e = setup.err || {}, phoneIn = S.ownerPhone && (w.consent || {})[S.ownerPhone] && SW.e164(setup.ownerPhone) === S.ownerPhone;
    const step = (n, title, id) => `<div class="mo-step"><span class="mo-stepn" aria-hidden="true">${n}</span><h2 class="mo-h" id="${id}">${esc(title)}</h2></div>`;
    const input = (id, icon, type, value, label, attr, err) => `<label class="mo-fld"><span class="mo-in${err ? " bad" : ""}">${I(icon)}<input id="${id}" type="${type}" value="${esc(value)}" ${attr} aria-labelledby="${label}"${err ? ` aria-invalid="true" aria-describedby="${id}_e"` : ""}></span>${ferr(id + "_e", err)}</label>`;
    const q1 = card(step(1, "Your texting number", "moNumL") + `<div class="mo-pad">${input("moNum", "moChat", "tel", setup.number, "moNumL", 'inputmode="tel" autocomplete="off" placeholder="(555) 555-5555"', e.number)}<p class="mo-dark">Drivers get their texts from this number.</p></div>`);
    const q2 = card(step(2, "Your phone", "moPhoneL") + `<div class="mo-pad">${input("moPhone", "moPhone", "tel", setup.ownerPhone, "moPhoneL", 'inputmode="tel" autocomplete="tel" placeholder="(555) 555-5555"', e.ownerPhone)}<p class="mo-dark${phoneIn ? " ok" : ""}" id="moJoin">${esc(phoneIn ? "Signed up. Alerts come to you at this number." : joinLine(setup.number))}</p></div>`);
    const eve = SW.mins(setup.eveningAt) == null ? "" : SW.hm(SW.mins(setup.eveningAt));
    const q3 = card(step(3, "Evening text time", "moEveL") + `<div class="mo-pad"><label class="mo-fld"><span class="mo-in mo-tin${e.eveningAt ? " bad" : ""}">${I("moClock")}<span class="mo-tv${eve ? "" : " none"}" id="moEveV" aria-hidden="true">${esc(eve ? SW.clock(eve) : "Pick a time")}</span><input id="moEve" type="time" value="${esc(eve)}" aria-labelledby="moEveL"${e.eveningAt ? ' aria-invalid="true" aria-describedby="moEve_e"' : ""}></span>${ferr("moEve_e", e.eveningAt)}</label><p class="mo-dark">The day’s check-ins come to you then, for your OK.</p></div>`);
    /* what's already set, each in words: a green tick when it's set, amber when it still needs something */
    const stores = SW.dispatchStores(w), ats = [...new Set(stores.map(s => SW.storeTextAt(w, s.id)).filter(Boolean))], noAt = stores.filter(s => !SW.storeTextAt(w, s.id)).length;
    const noContact = stores.filter(s => !SW.storeContact(w, s.id)).length;
    const done = (ok, t1, t2) => `<div class="mo-done"><span class="mo-ck${ok ? "" : " amber"}" aria-hidden="true">${I(ok ? "moCheck" : "moAlert")}</span>${rowText(t1, t2)}</div>`;
    const set = card(head("Already set") + `<div class="mo-rows">`
      + done(true, "The texts are written", "Change them under Texts")
      + (noAt && stores.length ? done(false, SW.plural(noAt, "store") + " without a morning text time", "Set it under Stores") : done(true, ats.length === 1 ? "Morning text at each store’s " + short(ats[0]) : "Morning text at each store’s own time"))
      + done(true, "Alerts to you after " + SW.plural(S.alertMin, "minute"))
      + done(true, "Time zone from the store’s state")
      + (noContact && stores.length ? done(false, SW.plural(noContact, "store") + " without a contractor contact", "Pick one under Stores") : done(true, "The contractor contact from the store"))
      + `</div>`);
    /* (beyond the picture) texting turns on only by hand: a saved number never starts real texts by itself */
    const verified = !!(w.sender && w.sender.verified), on = !!S.live;
    const lw = on && !verified ? "On, waiting for the number to be approved" : on ? "On · drivers get their texts" : !S.number ? "Turns on once you add the texting number above" : !verified ? "Turns on once the texting number is approved" : "Off · no texts go to drivers";
    const list = SW.consentList(w), yes = list.filter(x => x.st === "yes").length;
    const texting = card(`<div class="mo-row">${rowText("Texting to drivers", lw, { id1: "moLiveT", id2: "moLiveW" })}<span class="mo-swl" aria-hidden="true">${on ? "On" : "Off"}</span><button class="mo-sw${liveBusy ? " busy" : ""}" type="button" role="switch" aria-checked="${on}" aria-labelledby="moLiveT" aria-describedby="moLiveW" data-mo="live"${on || verified ? "" : " disabled"}></button></div>`
      + `<a class="mo-row" href="#/more/texting/drivers">${rowText("Drivers signed up by text", list.length ? yes + " of " + SW.plural(list.length, "driver") : "No drivers yet")}${chev()}</a>`);
    return page({ top, body: q1 + q2 + q3 + set + texting, action: mainBtn("Save setup", 'data-mo="save-setup"', "", "setup") });
  }
  function readSetup() {
    if (!setup) return;
    const v = id => { const el = document.getElementById(id); return el ? el.value : null; };
    if (v("moNum") != null) setup.number = v("moNum");
    if (v("moPhone") != null) setup.ownerPhone = v("moPhone");
    if (v("moEve") != null) setup.eveningAt = v("moEve");
  }
  function saveSetup(btn) {
    if (!isOwner() || !setup || btn.classList.contains("busy") || answered("setup")) return;
    readSetup();
    const patch = { number: SW.e164(setup.number) || (T(setup.number) ? setup.number : ""), ownerPhone: SW.e164(setup.ownerPhone) || (T(setup.ownerPhone) ? setup.ownerPhone : ""), eveningAt: SW.mins(setup.eveningAt) == null ? "" : SW.hm(SW.mins(setup.eveningAt)) };
    const errs = SW.textingSettingsProblems(patch);
    if (!patch.number) errs.number = "Type your texting number.";
    if (!patch.ownerPhone) errs.ownerPhone = "Type your own phone number.";
    else if (patch.ownerPhone && patch.ownerPhone === patch.number) errs.ownerPhone = "Use your own phone, not the texting number.";
    if (!patch.eveningAt) errs.eveningAt = "Pick a time.";
    if (Object.keys(errs).length) { setup.err = errs; SW.set({}); const f = document.querySelector(errs.number ? "#moNum" : errs.ownerPhone ? "#moPhone" : "#moEve"); if (f) f.focus(); SW.say(errs[Object.keys(errs)[0]]); return; }
    setup.err = {};
    if (K().busy) K().busy(btn);
    SW.data.commit([SW.textingSettingsWrite(ws(), Object.assign(patch, { setupAt: SW.now() }))], SW.newId("m")).then(() => {
      if (K().busy) K().busy(btn, false); setup = null;
      SW.moAnswer("setup", "Saved");
    }, err => {
      if (K().busy) K().busy(btn, false);
      SW.fail("save setup", err, err && err.preview ? "" : saveWhy(err));
      if (K().answer && !(err && err.preview)) K().answer(btn, "Didn’t save: try again", { tone: "fail" });
    });
  }
  /* the live switch (dispatchSettings/texting.live): the first time it's turned on, a window says plainly that real drivers will get texts */
  function nextMorningText(w) {
    const now = SW.now(); let best = null;
    (w.drivers || []).filter(SW.crewable).forEach(d => {
      const t = SW.driverTexting(w, d.id); if (!t.on || SW.mins(t.time) == null) return;
      for (let i = 0; i <= 1; i++) { const day = SW.addDays(SW.todayIn(t.tz), i), r = SW.dayRoles(w, day, { real: true })[d.id]; if (!r || !r.works) continue;
        const ms = SW.msAt(day, SW.mins(t.time), t.tz); if (ms > now && (!best || ms < best.ms)) best = { ms, tz: t.tz, day }; break; }
    });
    if (!best) return "";
    const today = SW.todayIn(best.tz);
    return (best.day === today ? "Today" : "Tomorrow") + " at " + SW.clockAt(best.ms, best.tz);
  }
  function saveLive(on, first) {
    liveBusy = true; SW.set({});
    SW.data.commit([SW.textingSettingsWrite(ws(), Object.assign({ live: on }, first ? { confirmed: SW.now() } : {}))], SW.newId("m")).then(() => {
      liveBusy = false; SW.set({}); const m = on ? "Texting to drivers is on" : "Texting to drivers is off. Nothing goes to drivers."; SW.toast(m); SW.say(m);
    }, err => { liveBusy = false; SW.set({}); SW.fail("live texting", err, err && err.preview ? "" : saveWhy(err)); });
  }
  function liveSwitch() {
    const w = ws(), S = SW.textingSettings(w);
    if (!isOwner() || liveBusy) return;
    if (S.live) { saveLive(false); return; }
    if (!(w.sender && w.sender.verified)) return;
    if ((S.doc || {}).confirmed) { saveLive(true); return; }
    const list = SW.consentList(w), yes = list.filter(x => x.st === "yes").length, next = nextMorningText(w);
    const kv = (k, v) => `<div class="mo-kv"><span>${esc(k)}</span> <b>${esc(v)}</b></div>`;
    SW.sheet.open({ cls: "mo-sh", title: "Turn on texting to drivers?", desc: "Texts will go to real drivers.",
      body: `<div class="mo-sb"><div class="mo-kvs">${kv("Sending from", S.number ? SW.phoneText(S.number) : "Your texting number")}${kv("Drivers signed up", yes + " of " + list.length)}${kv("Next morning text", next || "None set")}</div>${fact("amber", "moTri", "Practice ends", "You can turn it off again anytime.")}</div>`,
      actions: `<button class="btn second h48" type="button" data-sheet="close" data-first>Cancel</button><button class="btn primary h48" type="button" data-sheet-act="on">Turn on texting</button>`,
      onAct: a => { if (a === "on") { SW.sheet.close(true); saveLive(true, true); } } });
  }

  /* ================= 52 Sign in: email and password, labels above, no tabs ================= */
  let showPw = false;
  SW.pages.signIn = () => {
    const f = SW.form || {};
    return `<div class="app mo-gate">
  <header class="top on-navy"><div class="heads"><h1 class="title">Sign in</h1><div class="sub">SolidWave Dispatch · your workspace</div></div></header>
  <main class="page no-tabs" id="main" tabindex="-1"><div class="body"><div class="mo">
  <form class="mo-card" id="signin" novalidate><div class="mo-pad">
    <label class="mo-fld"><span class="mo-fl">Email</span><span class="mo-in${f.err === "email" ? " bad" : ""}"><input id="em" data-keep name="email" type="email" autocomplete="username" inputmode="email" autocapitalize="off" spellcheck="false" value="${esc(f.email || "")}"${f.err === "email" ? ' aria-invalid="true" aria-describedby="err"' : ""}></span></label>
    <label class="mo-fld"><span class="mo-fl">Password</span><span class="mo-in${f.err === "pass" ? " bad" : ""}"><input id="pw" data-keep name="password" type="${showPw ? "text" : "password"}" autocomplete="current-password"${f.err === "pass" ? ' aria-invalid="true" aria-describedby="err"' : ""}><button class="mo-eye" type="button" data-mo="eye" aria-pressed="${showPw}" aria-label="${showPw ? "Hide the password" : "Show the password"}">${I(showPw ? "moEyeOff" : "moEye")}</button></span></label>
    ${f.msg ? `<div id="err" role="alert">${fact(f.ok ? "green" : "red", f.ok ? "moCheck" : "moAlert", f.msg, "")}</div>` : ""}
    <button class="btn primary mo-mainb mo-submit${f.busy ? " busy" : ""}" type="submit">Sign in</button>
    <button class="mo-forgot" type="button" data-act="reset">Forgot your password?</button>
  </div></form>
  </div></div></main>
</div>`;
  };

  /* ================= addresses ================= */
  SW.pages.more = pageMore;
  SW.moreView = r => {
    const [, a, b] = r;
    if (!a) return ["more", pageMore];
    if (a === "texts") return b ? ["more/texts/t", () => pageText(b)] : ["more/texts", pageTexts];
    if (a === "pay") return ["more/pay", pagePay];
    if (a === "stores") return ["more/stores", pageStores];
    if (a === "team" && !b) return ["more/team", pageTeam];
    if (a === "setup") return ["more/setup", pageSetup];
    if (a === "today" && SW.endDayView) return SW.endDayView(r);   /* Review today (55): app/js/endday.js */
    /* (the owner, Dec 20) the template library, timeline and editor are gone: the words live on Texts; Texting setup is Setup now */
    if (a === "templates") { setTimeout(() => { if (SW.route()[1] === "templates") SW.go("more/texts", "replace"); }, 0); return ["more/texts", pageTexts]; }
    if (a === "texting" && !b) { setTimeout(() => { if (SW.route()[1] === "texting" && !SW.route()[2]) SW.go("more/setup", "replace"); }, 0); return ["more/setup", pageSetup]; }
    return null;
  };
  const oldTitle = SW.pageTitle;
  SW.pageTitle = key => ({ more: "More", "more/texts": "Texts", "more/texts/t": (textOf(SW.route()[2]) || {}).name || "Text", "more/pay": "Backup pay", "more/stores": "Stores", "more/team": "Team", "more/setup": "Setup" })[key]
    || (oldTitle ? oldTitle(key) : "");

  /* ================= taps and typing ================= */
  const inApp = el => { const a = document.getElementById("app"); return !!(a && el && a.contains(el)); };
  document.addEventListener("click", e => {
    const t = e.target.closest && e.target.closest("[data-mo], [data-mo-add]"); if (!t || !inApp(t)) return;
    if (t.dataset.moAdd) {
      const el = document.getElementById("moEd"), key = SW.route()[2]; if (!el || !key) return;
      e.preventDefault(); insertNode(el, document.createRange().createContextualFragment(chipHtml(t.dataset.moAdd)).firstChild); onEdit(key); el.focus({ preventScroll: true });
      if (edRange) { const sel = getSelection(); sel.removeAllRanges(); sel.addRange(edRange); }
      SW.say(t.dataset.moAdd.slice(1, -1) + " added"); return;
    }
    const a = t.dataset.mo;
    if (a === "signout") signOutSheet();
    else if (a === "limit") limitSheet();
    else if (a === "save-text") saveText(t.dataset.key, t);
    else if (a === "orig") { const key = SW.route()[2], def = textOf(key); if (!def) return; drafts[key] = def.def; keepDrafts(); SW.set({}); SW.say("The original words are back. Save text to keep them."); }
    else if (a === "pay-backup") { if (!isOwner()) return; const bp = SW.backupPay(ws()); amountSheet({ title: "Backup pay", label: "For each day a driver is the backup", value: bp, button: "Save backup pay", writes: n => SW.payWrites(ws(), { backup: n }), done: n => "Backup pay: $" + fmtAmt(n) + " a day. Saved." }); }
    else if (a === "pay-showup") { if (!isOwner()) return; const su = SW.showUpPay(ws()); amountSheet({ title: "Show-up pay", label: "Amount for coming in and being sent home", value: su.amount, button: "Save show-up pay", line: "You can change it once, for one driver, when you give a route back.", writes: n => SW.payWrites(ws(), n > 0 ? { showUp: n } : { showUp: 0, showUpOn: false }), done: n => (n > 0 ? "Show-up pay: $" + fmtAmt(n) + ". Saved." : "Show-up pay is off") }); }
    else if (a === "showup") showUpSwitch();
    else if (a === "routes") routesSheet(t.dataset.sid);
    else if (a === "contact") contactSheet(t.dataset.sid);
    else if (a === "save-setup") saveSetup(t);
    else if (a === "live") liveSwitch();
    else if (a === "eye") { const pw = document.getElementById("pw"), v = pw ? pw.value : ""; showPw = !showPw; SW.set({}); setTimeout(() => { const p = document.getElementById("pw"); if (p) { p.value = v; p.focus(); } }, 0); SW.say(showPw ? "The password shows" : "The password is hidden"); }
  });
  /* the chip buttons keep the caret in the box (a tap would otherwise move it out first) */
  document.addEventListener("pointerdown", e => { const t = e.target.closest && e.target.closest("[data-mo-add]"); if (t && document.getElementById("moEd")) e.preventDefault(); });
  /* the phone's own time picker opens on a tap on the box (a computer needs asking) */
  document.addEventListener("click", e => { const t = e.target.closest && e.target.closest(".mo-box input[type=time], .mo-in input[type=time]"); if (t && typeof t.showPicker === "function") { try { t.showPicker(); } catch (err) { /* (a browser that won't show it: the box can still be typed in) */ } } });
  document.addEventListener("change", e => {
    const t = e.target; if (!t || !t.dataset || !inApp(t)) return;
    if (t.dataset.moSet) { saveTextingSetting(t.dataset.moSet, t.value); return; }
    if (t.dataset.moStore === "textAt" && isOwner()) {
      const sid = t.dataset.sid, v = SW.mins(t.value) == null ? "" : SW.hm(SW.mins(t.value)), s = (ws().stores || []).find(x => x.id === sid);
      if (!v || v === SW.storeTextAt(ws(), sid)) { SW.set({}); return; }
      runSave("st:" + sid, () => [SW.storeTextAtWrite(ws(), sid, v)], (T(s && s.city) || "The store") + ": morning text at " + SW.clock(v) + ". Saved.");
    }
  });
  document.addEventListener("input", e => {
    const t = e.target; if (!t || !inApp(t)) return;
    if (t.id === "moEd") { onEdit(SW.route()[2]); return; }
    if ((t.id === "moNum" || t.id === "moPhone" || t.id === "moEve") && setup) {
      readSetup();
      if (setup.err && setup.err[{ moNum: "number", moPhone: "ownerPhone", moEve: "eveningAt" }[t.id]]) { delete setup.err[{ moNum: "number", moPhone: "ownerPhone", moEve: "eveningAt" }[t.id]]; }
      if (t.id === "moNum") { const j = document.getElementById("moJoin"); if (j && !j.classList.contains("ok")) j.textContent = joinLine(setup.number); }
    }
  });
  /* a time drawn in words with the phone's picker over it (Setup, and the end of the day's windows): the words follow the pick */
  document.addEventListener("input", e => {
    const t = e.target; if (!t || !t.matches || !t.matches(".mo-tin input[type=time]")) return;
    const v = t.parentNode.querySelector(".mo-tv"), m = SW.mins(t.value);
    if (v) { v.textContent = m == null ? "Pick a time" : SW.clock(SW.hm(m)); v.classList.toggle("none", m == null); }
  });
  /* in the words' box: Enter is a new line, a paste comes in as plain words */
  document.addEventListener("keydown", e => {
    const el = e.target; if (!el || el.id !== "moEd" || el.getAttribute("contenteditable") !== "true") return;
    if (e.key === "Enter") {
      e.preventDefault();
      const br = document.createElement("br"); insertNode(el, br);
      if (!br.nextSibling || (br.nextSibling.nodeType === 3 && !br.nextSibling.nodeValue && !br.nextSibling.nextSibling)) { const extra = document.createElement("br"); br.after(extra); const r = document.createRange(); r.setStartAfter(br); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); edRange = r.cloneRange(); }
      onEdit(SW.route()[2]);
    }
  });
  document.addEventListener("paste", e => {
    const el = e.target && e.target.closest && e.target.closest("#moEd"); if (!el || el.getAttribute("contenteditable") !== "true") return;
    e.preventDefault();
    const text = ((e.clipboardData || window.clipboardData) || { getData: () => "" }).getData("text/plain") || "";
    const frag = document.createRange().createContextualFragment(edHtml(text.replace(/\r/g, "")));
    const last = frag.lastChild; insertNode(el, frag); if (last && last.parentNode) { const r = document.createRange(); r.setStartAfter(last); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); edRange = r.cloneRange(); }
    onEdit(SW.route()[2]);
  });
  /* leaving with typed words not saved asks first (Back, and the swipe from the left edge, which taps Back) */
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("#app .top .back[data-back]"); if (!b) return;
    const r = SW.route();
    if (r[0] === "more" && r[1] === "texts" && r[2] && textDirty(r[2])) {
      e.preventDefault(); e.stopImmediatePropagation();
      askDiscard(() => { delete drafts[r[2]]; keepDrafts(); SW.back("more/texts"); });
    } else if (r[0] === "more" && r[1] === "setup" && (readSetup(), setupDirty())) {
      e.preventDefault(); e.stopImmediatePropagation();
      askDiscard(() => { setup = null; SW.back("more"); });
    } else if (r[0] === "more" && r[1] === "setup") setup = null;
  }, true);
  /* a redraw while typing in the words' box puts the caret back where it was */
  SW.watch(() => {
    const el = document.getElementById("moEd");
    if (!el || document.activeElement !== el) return;
    const at = edCaret;
    setTimeout(() => { const now = document.getElementById("moEd"); if (now && now !== el && at != null) { now.focus({ preventScroll: true }); caretSet(now, at); } }, 0);
  });
  /* (the checks read these) */
  SW.moreKit = { edText, edHtml, caretGet, caretSet, drafts: () => drafts, setupDraft: () => setup, BACK, ABOUT };
})(window.SW);
