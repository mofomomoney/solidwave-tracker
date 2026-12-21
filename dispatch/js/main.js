/* SolidWave Dispatch: draws the page for where you are, and answers taps. */
"use strict";
(function (SW) {
  const root = () => document.getElementById("app");
  let lastKey = "", lastHtml = "";

  function view() {
    const s = SW.state, r = SW.route();
    if (s.auth === "broken") return ["broken", SW.pages.broken];
    /* an invite link opens signed in or out: the invited person signs in or makes a login there (batch 8, people.js) */
    if (r[0] === "join" && SW.joinView) return SW.joinView(r);
    if (s.auth === "starting") return ["starting", SW.pages.starting];
    if (s.auth === "out") return ["signin", SW.pages.signIn];
    if (s.user && SW.needsConfirm(s.user)) return ["confirm", SW.pages.confirm];
    if (!s.ws || s.ws.status === "loading") return ["loading", SW.pages.loading];
    if (s.ws.status === "failed") return ["failed", SW.pages.failed];
    if (r[0] === "workspace" || !SW.chosen()) return ["workspace", SW.pages.workspace];
    /* a dispatcher whose owner's tracker hasn't shared its drivers yet, or none of whose groups are set up */
    if (SW.memberWait && SW.memberWait(s.ws)) return ["memberwait", SW.pages.memberWait];
    /* (the test copy's own sample pages, test/fixtures-kit.js; the app has none) */
    if (SW.testView) { const v = SW.testView(r); if (v) return v; }
    /* Drivers (Dec 20) is the tab that was Groups: #/drivers is its page (SW.driversView, once it's built; the groups list until
       then), and the old #/groups address opens it too. The #/groups/… pages under it keep working */
    if (r[0] === "drivers") { if (SW.driversView) return SW.driversView(r); if (SW.groupsView) return SW.groupsView(["groups"].concat(r.slice(1))); }
    if (r[0] === "groups" && r.length === 1 && SW.driversView) return SW.driversView(["drivers"]);
    if (r[0] === "groups" && SW.groupsView) return SW.groupsView(r);
    /* ===== v2 (Dec 20): More, Setup and the end of the day (app/js/more.js, app/js/endday.js). SW.moreView answers #/more, Texts,
       Backup pay, Stores, Team, Setup and Review today, and sends the old Templates and Texting setup addresses to Texts and Setup;
       it returns null for the pages that stay elsewhere (a person or an invite in Team, who signed up by text, Practice, Review the
       day, Reliability). #/morning/day/<YYYY-MM-DD> is a past day on Morning, to fix (picture 56). ===== */
    if (r[0] === "more" && SW.moreView) { const v = SW.moreView(r); if (v) return v; }
    if (r[0] === "morning" && r[1] === "day" && SW.pastDayView) { const v = SW.pastDayView(r); if (v) return v; }
    /* ===== end of More, Setup and the end of the day ===== */
    if (r[0] === "more" && r[1] === "templates" && SW.templatesView) return SW.templatesView(r);
    if (r[0] === "more" && r[1] === "practice" && SW.practiceView) return SW.practiceView(r);
    /* built side by side, each from its own file: Review the day (batch 7), Reliability and Team access (batch 8). Local loads
       (batch 10) was stopped by the owner: it doesn't fit how the business works */
    if (r[0] === "more" && r[1] === "review" && SW.reviewView) return SW.reviewView(r);
    if (r[0] === "more" && (r[1] === "reliability" || r[1] === "team") && SW.peopleView) return SW.peopleView(r);
    /* the three places built side by side (batches 3, 5 and 6): each draws its own pages from its own file */
    if (SW.morningView && (r[0] === "morning" || ["groups", "drivers", "inbox", "schedule", "more", "workspace"].indexOf(r[0]) < 0)) return SW.morningView(r[0] === "morning" ? r : ["morning"]);
    if (r[0] === "inbox" && SW.inboxView) return SW.inboxView(r);
    if (r[0] === "schedule" && SW.scheduleView) return SW.scheduleView(r);
    const page = { morning: "morning", schedule: "schedule", groups: "groups", inbox: "inbox", more: r[1] === "texting" ? (r[2] === "drivers" ? "consent" : "texting") : "more" }[r[0]] || "morning";
    return [page, SW.pages[page]];
  }

  function render() {
    const [key, page] = view();
    let html;
    try { html = page(); }
    catch (e) { SW.fail("page " + key, e); html = `<div class="empty"><h2>This page couldn’t be drawn</h2><p>Go back and try again.</p></div>`; }
    const K = SW.kit;
    if (html === lastHtml) { if (K) K.drawn(); return; }
    const moved = key !== lastKey;
    /* keep what's typed in the sign-in boxes when the page is drawn again */
    const typed = {}; root().querySelectorAll("input[data-keep]").forEach(i => { typed[i.id] = i.value; });
    /* drawing the same page again (a box ticked, the records changed) keeps the place: the box being typed in, and the scroll */
    const a = document.activeElement, focusId = !moved && a && a.id && root().contains(a) ? a.id : "";
    const sel = focusId && typeof a.selectionStart === "number" ? [a.selectionStart, a.selectionEnd] : null;
    const y = scrollY;
    /* a different page: the one on screen is taken aside to slide away (the kit says which way, and where Back scrolls to) */
    const tr = moved && K ? K.leave() : null;
    root().innerHTML = html; lastHtml = html; lastKey = key;
    Object.keys(typed).forEach(id => { const i = document.getElementById(id); if (i && i.type !== "password") i.value = typed[id]; else if (i && !moved) i.value = typed[id]; });
    document.title = SW.titleOf(key) + " · SolidWave Dispatch";
    if (moved) { const m = document.getElementById("main"); if (m && SW._moved) m.focus({ preventScroll: true }); scrollTo(0, tr ? tr.y : 0); if (K) { if (tr) K.enter(tr); K.drawn(); } return; }
    if (y) scrollTo(0, y);
    if (focusId) { const f = document.getElementById(focusId); if (f) { f.focus({ preventScroll: true }); if (sel) { try { f.setSelectionRange(sel[0], sel[1]); } catch (e) {} } } }
    if (K) K.drawn();
  }
  SW.titleOf = key => ({ signin: "Sign in", workspace: "Choose your workspace", texting: "Texting setup", consent: "Driver consent" })[key] || (SW.pageTitle && SW.pageTitle(key)) || key.charAt(0).toUpperCase() + key.slice(1);
  SW.watch(render);
  /* a narrower or wider phone fits a different number of faces in a row */
  let rz = 0; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => SW.set({}), 150); });

  /* new accounts confirm their email before the records open, as in the tracker */
  const CONFIRM_SINCE = Date.parse("2026-10-04T00:00:00Z");
  SW.needsConfirm = u => !!u && !u.verified && u.created >= CONFIRM_SINCE;

  /* ---------- taps ---------- */
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-act],[data-back]");
    if (!b) return;
    if (b.dataset.back) { e.preventDefault(); if (b.dataset.draft && SW.leaving) SW.leaving(b.dataset.draft, b.dataset.back); else SW.back(b.dataset.back); return; }
    const act = b.dataset.act;
    if (act === "continue") { if (SW.continueSpace) SW.continueSpace(); else { SW.choose(true); SW.go(SW._after || "morning"); SW._after = ""; } }
    else if (act === "signout") { b.disabled = true; SW.form = {}; if (SW.clearDrafts) SW.clearDrafts(); SW.data.signOut().catch(err => { b.disabled = false; SW.fail("sign out", err, "Couldn’t sign out. Try again."); }); }
    else if (act === "retry") SW.data.retry();
    else if (act === "reset") resetPassword();
  });
  /* the workspace tile is a choice: Enter or Space picks it, like a tap */
  document.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.matches(".ws[role=radio]")) { e.preventDefault(); } });

  /* ---------- signing in ---------- */
  const PW_MIN = 12;   /* the tracker asks for 12 characters or more (1.69) */
  const WORDS = {
    "auth/invalid-credential": "That email and password don’t match.", "auth/wrong-password": "That email and password don’t match.",
    "auth/user-not-found": "That email and password don’t match.", "auth/invalid-email": "Check the email address.",
    "auth/too-many-requests": "Too many tries. Wait a few minutes, then try again.", "auth/network-request-failed": "No internet connection. Check it, then try again.",
    "auth/user-disabled": "This account is turned off."
  };
  document.addEventListener("submit", e => {
    if (e.target.id !== "signin") return;
    e.preventDefault();
    const email = document.getElementById("em").value.trim(), pass = document.getElementById("pw").value;
    if (SW.form && SW.form.busy) return;   /* one sign-in at a time */
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { SW.form = { email, err: "email", msg: "Enter the email you use for the tracker." }; SW.set({}); focus("em"); return; }
    if (!pass) { SW.form = { email, err: "pass", msg: "Enter your password." }; SW.set({}); focus("pw"); return; }
    if (pass.length < PW_MIN) { SW.form = { email, err: "pass", msg: "Tracker passwords are 12 characters or more. If yours is shorter, open SolidWave Tracker first: it asks for a longer one." }; SW.set({}); focus("pw"); return; }
    SW.form = { email, busy: true }; SW.set({});
    SW.data.signIn(email, pass).then(() => { SW.form = {}; SW.choose(false); },
      err => { SW.form = { email, err: "pass", msg: WORDS[err && err.code] || "Couldn’t sign in. Try again." }; SW.fail("sign in", err); SW.set({}); focus("pw"); });
  });
  function resetPassword() {
    const em = document.getElementById("em"), email = em ? em.value.trim() : "";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { SW.form = { email, err: "email", msg: "Enter your email above first, then tap Forgot your password." }; SW.set({}); focus("em"); return; }
    SW.data.reset(email).then(() => { SW.form = { email, ok: true, msg: "A link to choose a new password went to " + email + "." }; SW.set({}); },
      err => { SW.form = { email, err: "email", msg: WORDS[err && err.code] || "The reset link couldn’t be sent. Try again." }; SW.fail("reset", err); SW.set({}); });
  }
  const focus = id => setTimeout(() => { const i = document.getElementById(id); if (i) i.focus(); }, 0);

  /* ---------- start ---------- */
  addEventListener("DOMContentLoaded", () => { render(); SW.data.start(); });
})(window.SW);
