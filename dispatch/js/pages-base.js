/* SolidWave Dispatch, batch 1: signing in (screen 59), More (42), Texting setup (60) and the places still to come.
   Only what works is shown: rows for later batches appear when those batches are built. */
"use strict";
(function (SW) {
  const esc = SW.esc, I = SW.icon;
  const ws = () => SW.state.ws || {};
  const today = () => SW.dateLong(new Date(SW.now()));
  /* ---------- the group the Morning, Schedule and Inbox pages show: picked once, kept on this phone for this account ---------- */
  const gkey = () => "sw.dispatch.group." + ((SW.state.user || {}).uid || "");
  SW.currentGroup = () => {
    const gs = SW.groupsOf(ws()); let id = SW.state.gid;
    if (id == null) { try { id = localStorage.getItem(gkey()) || ""; } catch (e) { id = ""; } }
    return gs.find(g => g.id === id) || gs[0] || null;
  };
  SW.setGroup = id => { try { localStorage.setItem(gkey(), id); } catch (e) {} SW.set({ gid: id }); };
  /* the group's name in a page's navy subtitle, as a button that opens the list of groups ("Joplin · 5 stores") */
  SW.groupPick = (g, after) => g ? `<button class="gpick" type="button" data-gpick aria-haspopup="dialog" aria-label="${esc("Group: " + g.name + ". Change group")}"><span class="gn">${esc(g.name)}</span>${after ? `<span class="ga">${esc(after)}</span>` : ""}${I("down", "gc")}</button>` : "";
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-gpick]"); if (!b || !document.getElementById("app").contains(b)) return;
    const cur = SW.currentGroup(), gs = SW.groupsOf(ws());
    SW.sheet.open({ title: "Groups", desc: "Morning, Schedule and Inbox show the group you pick.",
      body: `<div class="card radios" role="radiogroup" aria-label="Group">${gs.map((g, i) => { const info = SW.groupInfo(ws(), g); return `<button class="rrow" type="button" role="radio" aria-checked="${cur && g.id === cur.id}" data-sheet-act="${esc(g.id)}"${i ? "" : " data-first"}><span>${esc(g.name)}<span class="rsub">${esc(SW.plural(info.stores.length, "store"))}</span></span>${cur && g.id === cur.id ? I("check") : ""}</button>`; }).join("")}</div>
<a class="textbtn" href="#/groups" data-sheet="close" style="margin-top:14px">Manage groups</a>`,
      onAct: id => { SW.sheet.close(true); SW.setGroup(id); SW.say("Showing " + ((SW.groupById(ws(), id) || {}).name || "the group")); } });
  });
  const groupCount = () => SW.groupsOf(ws()).length;

  /* ---------- the navy sign-in field ---------- */
  const gate = inner => `<div class="gate on-navy"><div class="inner">
  <div class="brand">${SW.wave()}<div class="name">SolidWave</div><div class="prod">Dispatch</div></div>
  ${inner}
  <p class="foot">One login / Dispatch and Tracker</p>
</div></div>`;

  SW.pages = {};
  SW.pages.starting = () => gate(`<div class="sheet" aria-busy="true"><div class="spinner" role="status" aria-label="Opening"></div></div>`);

  SW.pages.broken = () => gate(`<div class="sheet"><h1>Dispatch couldn’t start</h1>
  <p class="lead">Its connection to your account didn’t load. Close this page and open it again.</p></div>`);

  /* signed out: the tracker's own email and password */
  SW.pages.signIn = () => {
    const f = SW.form || {};
    return gate(`<form class="sheet" id="signin" novalidate>
  <h1>Sign in</h1><p class="lead">Use the same login as your tracker.</p>
  <div class="stack" style="margin-top:22px">
    <label class="field"><span class="lbl">Email</span><input class="input" id="em" data-keep name="email" type="email" autocomplete="username" inputmode="email" autocapitalize="off" spellcheck="false" value="${esc(f.email || "")}"${f.err === "email" ? ' aria-invalid="true" aria-describedby="err"' : ""}></label>
    <label class="field"><span class="lbl">Password</span><input class="input" id="pw" data-keep name="password" type="password" autocomplete="current-password"${f.err === "pass" ? ' aria-invalid="true" aria-describedby="err"' : ""}></label>
  </div>
  ${f.msg ? `<div class="notice ${f.ok ? "green" : "red"} formerr" id="err" role="alert">${I(f.ok ? "check" : "alert")}<div class="nt"><div class="n2" style="margin:0">${esc(f.msg)}</div></div></div>` : ""}
  <button class="btn primary h48${f.busy ? " busy" : ""}" type="submit">Sign in</button>
  <button class="textbtn" type="button" data-act="reset" style="margin-top:12px">Forgot your password?</button>
</form>`);
  };

  /* a new account that hasn't confirmed its email yet: the tracker asks for that first */
  SW.pages.confirm = () => gate(`<div class="sheet"><h1>Confirm your email first</h1>
  <p class="lead">Open SolidWave Tracker and confirm your email address. Then come back here.</p>
  <div class="actions"><a class="btn primary h48" href="${esc(SW.TRACKER_URL)}" target="_blank" rel="noopener">${I("link")}<span>Open SolidWave Tracker</span></a>
  <button class="textbtn" type="button" data-act="signout">Switch account</button></div></div>`);

  SW.pages.loading = () => gate(`<div class="sheet" aria-busy="true"><h1>Opening your workspace</h1><p class="lead">Getting your drivers, stores and trucks from the tracker.</p><div class="spinner" role="status" aria-label="Loading" style="margin-top:26px"></div></div>`);

  /* (batch 8) a dispatcher's session that ended or couldn't open says which company, and offers the other workspaces */
  const spaceName = w => (w.member && w.member.company) || ((SW.state.spaces || []).find(s => s.owner === w.owner) || {}).company || "this company";
  SW.pages.failed = () => {
    const w = ws();
    if (w.mode === "member") return gate(`<div class="sheet"><h1>${esc(w.why === "removed" ? "Your access to " + spaceName(w) + " ended" : spaceName(w) + " couldn’t open")}</h1>
  <p class="lead">${esc(w.why === "removed" ? "The owner removed it, or changed what you can open. Nothing you did is lost." : "Check the internet connection, then try again. Nothing was changed.")}</p>
  <div class="actions">${w.why === "removed" ? "" : `<button class="btn primary h48" type="button" data-act="retry">Try again</button>`}<button class="btn ${w.why === "removed" ? "primary" : "second"} h48" type="button" data-act="ws-choose">Choose a workspace</button><button class="textbtn" type="button" data-act="signout">Switch account</button></div></div>`);
    return gate(`<div class="sheet"><h1>${w.why === "denied" ? "This account can’t open these records" : "Your records couldn’t load"}</h1>
  <p class="lead">${w.why === "denied" ? "Sign in with the account that owns the tracker." : "Check the internet connection, then try again. Nothing was changed."}</p>
  <div class="actions"><button class="btn primary h48" type="button" data-act="retry">Try again</button><button class="textbtn" type="button" data-act="signout">Switch account</button></div></div>`);
  };
  /* a dispatcher's workspace that isn't ready for them yet: the tracker hasn't shared its drivers, stores and trucks, or none of their
     groups are set up */
  SW.memberWait = w => (!!w && w.mode === "member" && w.status === "ready" ? (w.dirMissing ? "dir" : w.dready && !w.dfail && !SW.groupsOf(w).length ? "nogroups" : "") : "");
  SW.pages.memberWait = () => {
    const w = ws(), why = SW.memberWait(w), co = w.company || spaceName(w);
    return gate(`<div class="sheet"><h1>${esc(why === "dir" ? "Waiting for " + co + "’s tracker" : "None of your groups are set up")}</h1>
  <p class="lead">${esc(why === "dir" ? "The tracker shares its drivers, stores and trucks with Dispatch after its next save. Ask the owner to open SolidWave Tracker once." : "The group you work may have been deleted or not set up yet. Ask the owner.")}</p>
  <div class="actions"><button class="btn primary h48" type="button" data-act="retry">Try again</button><button class="btn second h48" type="button" data-act="ws-choose">Choose a workspace</button><button class="textbtn" type="button" data-act="signout">Switch account</button></div></div>`);
  };

  /* Screen 59: the companies this login opens (its own, and each one it joined as a dispatcher), the role and groups in each, and
     who is signed in. A person's own empty account isn't offered next to the ones they work in */
  const ownKey = () => "sw.dispatch.ownEmpty." + ((SW.state.user || {}).uid || "");
  SW.workspaces = () => {
    const w = ws(), notes = SW.state.spaces || [], own = w.mode !== "member", out = [];
    let empty;
    if (own) { empty = !(w.drivers || []).length && !(w.stores || []).length && !groupCount(); try { localStorage.setItem(ownKey(), empty ? "1" : "0"); } catch (e) { SW.fail("remember the workspace", e); } }
    else { try { empty = localStorage.getItem(ownKey()) === "1"; } catch (e) { empty = false; } }
    /* (their own empty account is left out only while another workspace still opens for them) */
    if (!empty || !notes.some(x => !x.ended)) { const n = own ? groupCount() : -1; out.push({ key: "own", company: own ? w.company || "Your company" : "Your own account", line: "Owner" + (n < 0 ? "" : " · " + (n ? SW.plural(n, "group") : "No groups yet")), current: own }); }
    notes.forEach(s => {
      const cur = !own && w.owner === s.owner, t = cur ? w.member : s.team;
      const line = s.ended ? "Access ended" : !t ? "Dispatcher" : "Dispatcher · " + (cur && SW.groupsWords ? SW.groupsWords(w, t.groups) : (t.groups || []).indexOf("*") >= 0 ? "All groups" : SW.plural((t.groups || []).length, "group"));
      out.push({ key: s.owner, company: (cur && w.company) || s.company || "A company", line, ended: !!s.ended, current: cur });
    });
    return out;
  };
  const pickOf = list => { const p = SW.state.wsPick; return list.some(x => x.key === p && !x.ended) ? p : (list.find(x => x.current && !x.ended) || list.find(x => !x.ended) || {}).key || ""; };
  SW.pages.workspace = () => {
    /* (before a dispatcher's workspace opens, their name is the one the owner gave them) */
    const w = ws(), u = SW.state.user || {}, me = SW.me(), named = ((SW.state.spaces || []).find(s => s.team && String(s.team.name || "").trim()) || {}).team;
    const who = SW.first(me.name) || (named ? SW.first(String(named.name).trim()) : "") || u.email;
    const list = SW.workspaces(), pick = pickOf(list);
    const tile = x => { const on = x.key === pick;
      return `<div class="ws${on ? "" : " off"}${x.ended ? " ended" : ""}" role="radio" aria-checked="${on}" tabindex="${x.ended ? -1 : 0}"${x.ended ? ' aria-disabled="true"' : ""} data-act="ws-pick" data-v="${esc(x.key)}" aria-label="${esc(x.company + ", " + x.line)}">
    <span class="wsi">${I("store")}</span>
    <span class="txt"><span class="t1" style="display:block">${esc(x.company)}</span><span class="t2" style="display:block">${esc(x.line)}</span></span>
    ${on ? I("check", "ok") : x.ended ? `<button class="link wsx" type="button" data-act="ws-forget" data-v="${esc(x.key)}">Remove</button>` : ""}
  </div>`; };
    const team = w.mode !== "member" && pick === "own" && Object.values(w.team || {}).some(t => t && t.role === "dispatcher");
    return gate(`<div class="sheet">
  <h1>Choose your workspace</h1><p class="lead">Use the same login as your tracker.</p>
  <div role="radiogroup" aria-label="Workspace" class="wslist">${list.map(tile).join("")}</div>
  <div class="actions">
    <button class="btn primary h48" type="button" data-act="continue"${pick ? "" : " disabled"}>${I("arrow")}<span>Continue as ${esc(who)}</span></button>
    ${team ? `<button class="btn second h48" type="button" data-act="ws-preview">${I("shield")}<span>Dispatcher preview</span></button>` : ""}
    <button class="textbtn" type="button" data-act="signout">Switch account</button>
  </div>
</div>`);
  };
  /* Continue: the workspace picked opens (the last one's state is cleared first), then Morning */
  SW.continueSpace = () => {
    const w = ws(), cur = w.mode === "member" ? w.owner : "own", pick = pickOf(SW.workspaces());
    if (!pick) return;
    if (pick !== cur) SW.data.openSpace(pick); else SW.choose(cur === "own" ? true : "m:" + cur);
    SW.state.wsPick = ""; SW.go(SW._after || "morning"); SW._after = "";
  };
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-act^='ws-']"); if (!b || !document.getElementById("app").contains(b)) return;
    const act = b.dataset.act;
    if (act === "ws-forget") { e.stopPropagation(); b.disabled = true; SW.data.forget(b.dataset.v).then(() => SW.say("Removed from your list"), err => { b.disabled = false; SW.fail("remove a workspace", err, "Couldn’t remove it. Try again."); }); return; }
    if (act === "ws-pick") { if (b.getAttribute("aria-disabled") === "true") return; SW.state.wsPick = b.dataset.v; SW.set({}); SW.say(b.getAttribute("aria-label") + " picked"); setTimeout(() => { const t = document.querySelector(".ws[data-v='" + b.dataset.v + "']"); if (t) t.focus(); }, 0); return; }
    if (act === "ws-choose") { SW.data.openSpace("own"); SW.choose(false); SW.go("workspace", "replace"); return; }
    if (act === "ws-preview" && SW.previewPicker) { SW.choose(true); SW.previewPicker(); }
  });
  /* the tiles are a choice: arrow keys and Space or Enter pick one, like a tap */
  document.addEventListener("keydown", e => {
    const t = e.target; if (!t || !t.matches || !t.matches(".ws[data-act='ws-pick']")) return;
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); t.click(); }
  });

  /* ---------- the places whose parts come in later batches ---------- */
  const groupsLine = () => { const g = SW.groupsOf(ws()); return !g.length ? "No groups yet" : g.length === 1 ? g[0].name : SW.plural(g.length, "group"); };
  const emptyPage = (active, title, ic, head, line, action) => SW.frame({ active, top: { title, sub: today() + " / " + groupsLine() },
    body: `<div class="empty">${I(ic, "big")}<h2>${esc(head)}</h2><p>${esc(line)}</p>${action || ""}</div>` });
  SW.pages.morning = () => groupCount()
    ? emptyPage("morning", "Morning", "sunrise", "No check-ins yet", "Each morning, the check-ins for " + groupsLine() + " show here.")
    : emptyPage("morning", "Morning", "sunrise", "No groups yet", "A group is the stores that share one crew. Its morning check-ins show here.",
      `<a class="btn primary h48" href="#/groups/new">${I("plus")}<span>Set up a group</span></a>`);
  SW.pages.schedule = () => emptyPage("schedule", "Schedule", "calendar", "No schedule yet", groupCount() ? "The weekly schedule for " + groupsLine() + " shows here." : "The weekly schedule shows here once a group is set up.");
  SW.pages.inbox = () => emptyPage("inbox", "Inbox", "message", "No texts yet", "Driver texts show here once texting is connected.");

  /* ---------- Screen 42: More ---------- */
  const lrow = (o) => `<${o.href ? `a href="${esc(o.href)}"${o.ext ? ' target="_blank" rel="noopener"' : ""}` : "div"} class="lrow${o.cls ? " " + o.cls : ""}">
  <span class="itile ${o.tint}">${I(o.icon)}</span>
  <span class="txt"><span class="t1" style="display:block">${esc(o.t1)}</span><span class="t2" style="display:block">${esc(o.t2)}</span></span>
  ${o.state ? `<span class="state" style="color:var(--${o.stateTone || "attention"})">${esc(o.state)}</span>` : ""}${o.href ? I("right", "go") : ""}
</${o.href ? "a" : "div"}>`;
  SW.lrow = lrow;

  const textingWords = () => {
    const w = ws(), live = textingLive();
    return (SW.first(w.company) || "Company") + " · " + (live ? "Live" : "Practice mode");
  };
  const textingLive = () => SW.textingLive(ws());

  /* rows the later batches add to More, in the design's order (screen 42): Review the day (batch 7) and Reliability (batch 8)
     under Practice morning; Team access (batch 8) first under Workspace. Each batch sets its own from its
     file, for example SW.moreRows.review = w => SW.lrow({ ... }). A row that returns "" stays out (no row until its page works) */
  SW.moreRows = SW.moreRows || {};
  const moreRow = k => { const f = SW.moreRows[k]; if (!f) return ""; try { return f(ws()) || ""; } catch (e) { SW.fail("more row " + k, e); return ""; } };

  SW.pages.more = () => {
    const w = ws(), me = SW.me(), owner = SW.role() === "owner";
    /* (batch 8) a dispatcher sees only what their access opens: no Templates without "Change automation rules"; no Team access, Texting
       setup or Tracker (the owner's setup and records); instead, one row that says what their access is */
    const m = w.member || {}, mine = owner ? "" : `<button class="lrow r66" type="button" data-act="my-access"><span class="itile tint-blue">${I("shield")}</span><span class="txt"><span class="t1" style="display:block">Dispatcher role</span><span class="t2" style="display:block">${esc((SW.groupsWords ? SW.groupsWords(w, m.groups) : "") + " · " + (SW.powersWords ? SW.powersWords(m.powers) : ""))}</span></span>${I("right", "go")}</button>`;
    const signed = SW.preview.on ? "Preview of " + (SW.preview.name || "a dispatcher") + "’s view" : "Signed in as " + (me.name || me.email);
    return SW.frame({ active: "more", top: { title: "More", sub: "SolidWave Dispatch / " + SW.roleWord(), tile: { href: "#/workspace", icon: "grid", label: "Workspace and account" } },
      body: `<div class="card" style="margin-top:19px">
  ${SW.can("rules") ? lrow({ href: "#/more/templates", tint: "tint-blue", icon: "layers", t1: "Templates", t2: "Texts, timing and reply rules", cls: "r63" }) : ""}
  ${lrow({ href: "#/more/practice", tint: "tint-violet", icon: "play", t1: "Practice morning", t2: "Test without sending a message", cls: "r63" })}
  ${moreRow("review")}${moreRow("reliability")}
</div>
<div class="sec" style="margin-top:20.68px"><h2>Workspace</h2></div>
<div class="card" style="margin-top:11.32px">
  ${moreRow("access")}
  ${owner ? lrow({ href: "#/more/texting", tint: "tint-amber", icon: "phone", t1: "Texting setup", t2: textingWords(), cls: "r66" }) : mine}
  ${owner ? lrow({ href: SW.TRACKER_URL, ext: true, tint: "tint-green", icon: "link", t1: "Open SolidWave Tracker", t2: "Shared records and one sign-in", cls: "r66" }) : ""}
</div>
<p class="helper sm" style="margin-top:23.03px">${esc(signed)}</p>` });
  };
  /* a dispatcher's own access, in words (what each switch allows, and what stays with the owner) */
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-act='my-access']"); if (!b || !document.getElementById("app").contains(b)) return;
    const w = ws(), m = w.member || {}, on = SW.POWERS.filter(p => (m.powers || []).indexOf(p) >= 0), off = SW.POWERS.filter(p => on.indexOf(p) < 0);
    const li = (ic, t) => `<li>${I(ic)}<span>${esc(t)}</span></li>`;
    SW.sheet.open({ title: "Your access", desc: (w.company || "This company") + " · Dispatcher · " + (SW.groupsWords ? SW.groupsWords(w, m.groups) : ""),
      body: `<ul class="jcan mine">${on.map(p => li("check", SW.POWER_WORDS[p])).join("")}${off.map(p => li("lock", "Not included: " + SW.POWER_WORDS[p])).join("")}</ul><p class="fnote" style="margin:12px 7px 0">Only the owner changes access, in Team access.</p>`,
      actions: `<a class="btn second h48" href="#/workspace" data-sheet="close">Switch workspace</a><button class="btn primary h48" type="button" data-sheet="close" data-first>Close</button>` });
  });

  /* ---------- Screen 60: Texting setup ---------- */
  /* the tracker's Settings, opened at Driver texts (where the texting number is typed: Dispatch only reads it) */
  SW.TRACKER_TEXTS = SW.TRACKER_URL + "?open=texts#settings";
  /* every driver the texts would go to, and whether they signed up by text: the tracker's texting list, or its drivers */
  SW.consentList = w => {
    const r = w.roster, src = r && Array.isArray(r.drivers) ? r.drivers.map(d => ({ id: d.id, name: d.name, phone: d.phone || "" }))
      : (w.drivers || []).filter(SW.crewable).map(d => ({ id: d.id, name: d.name, phone: SW.e164(d.phone) }));
    return src.map(d => {
      const c = d.phone && (w.consent || {})[d.phone], stop = d.phone && (w.stopped || {})[d.phone];
      const st = !d.phone ? "nophone" : stop ? "stop" : c ? "yes" : "no";
      const when = c && +c.at > 1e11 ? " · " + new Date(+c.at).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "";
      return Object.assign(d, { st, line: st === "yes" ? "Signed up by text" + when : st === "stop" ? "Texted STOP. No texts until they text START" : st === "nophone" ? "No mobile number in the tracker" : "Not signed up yet" });
    }).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  };
  SW.pages.texting = () => {
    const w = ws(), live = textingLive(), verified = !!(w.sender && w.sender.verified);
    const r = w.roster, drivers = r && Array.isArray(r.drivers) ? r.drivers : null;
    const joined = drivers ? drivers.filter(d => d.phone && w.consent[d.phone] && !w.stopped[d.phone]).length : 0;
    const consentLine = drivers && drivers.length ? joined + " of " + SW.plural(drivers.length, "driver") + " signed up by text" : "Review opt-ins before going live.";
    const number = w.textingNumber ? SW.phoneText(w.textingNumber) : "";
    const owner = SW.role() === "owner" && !SW.preview.on;
    const reason = !owner ? (live ? "Texts go to drivers. " : "Off: practice mode. ") + "Only the owner turns live texting on or off." : live ? "" : !number ? "Add the company’s texting number first." : !verified ? "You can turn this on once the number is approved." : "Off: practice mode. Turn on to text drivers.";
    return SW.frame({ active: "more/texting", tab: "more", top: { title: "Texting setup", sub: (w.company || "Your company") + " / " + SW.roleWord(), back: "more" }, narrow: true,
      body: `${live ? "" : `<a class="notice violet" href="#/more/practice" style="margin-top:19px;min-height:90px">${I("play")}<div class="nt"><div class="n1">Practice mode is on</div><div class="n2">Live sending is off. You can still test every message and driver reply.</div></div>${I("right", "go")}</a>`}
<div class="sec" style="margin-top:${live ? 19.68 : 24.68}px"><h2>Sending identity</h2></div>
<div class="card" style="margin-top:13.32px">
  ${lrow({ href: "#/workspace", tint: "tint-blue", icon: "store", t1: w.company || "Your company", t2: "Company linked to this workspace", cls: "tall" })}
  ${number ? lrow({ tint: "tint-amber", icon: "phone", t1: "Company phone number", t2: number, state: verified ? "Approved" : "Pending", stateTone: verified ? "success" : "attention", cls: "tall" })
    : !owner ? lrow({ tint: "tint-amber", icon: "phone", t1: "Company phone number", t2: verified ? "Approved · the owner keeps it in the tracker" : "The owner sets it up in the tracker", cls: "tall" })
    : lrow({ href: SW.TRACKER_TEXTS, ext: true, tint: "tint-amber", icon: "phone", t1: "Company phone number", t2: "Add it in the tracker: Settings\u00a0›\u00a0Driver\u00a0texts", state: "Add number", stateTone: "link", cls: "tall addnum" })}
  ${lrow({ href: "#/more/texting/drivers", tint: "tint-green", icon: "shield", t1: "Driver consent", t2: consentLine, cls: "tall" })}
</div>
<div class="sec" style="margin-top:26.68px"><h2>Live texting</h2></div>
<div class="card" style="margin-top:13.32px"><div class="srow">
  <div class="txt"><div class="t1" id="lt">Allow outgoing messages</div><div class="t2" id="ltw">${esc(live && owner ? "Texts go to drivers." : reason)}</div></div>
  <span class="switch-hit"><button class="switch" type="button" role="switch" data-tx="live" aria-checked="${live ? "true" : "false"}" aria-labelledby="lt" aria-describedby="ltw"${verified && !liveBusy && owner ? "" : " disabled"}></button></span>
</div></div>`, action: live ? "" : `<a class="btn primary" href="#/more/practice">${I("play")}<span>Open practice morning</span></a>` });
  };

  /* ---------- Live texting: the owner's switch (users/{uid}/dispatchSettings/texting { live, confirmed }). The texting helper (batch 9)
     sends only while it's on. The first time it's turned on, a sheet says plainly that real drivers will get the texts ---------- */
  let liveBusy = false;
  const setting = id => ((ws().dsettings || {})[id]) || null;
  function saveLive(on, first) {
    const cur = setting("texting"), keep = {};
    Object.keys(cur || {}).forEach(k => { if (["id", "v", "mark", "by", "updated"].indexOf(k) < 0) keep[k] = cur[k]; });
    liveBusy = true; SW.set({});
    SW.data.commit([{ coll: "dispatchSettings", id: "texting", v: cur ? cur.v | 0 : 0, data: Object.assign(keep, { live: on }, first ? { confirmed: SW.now() } : {}) }], SW.newId("m")).then(() => {
      liveBusy = false; SW.set({});
      const msg = on ? "Live texting is on" : "Live texting is off. Practice mode is on."; SW.toast(msg); SW.say(msg);
    }, err => { liveBusy = false; SW.set({}); SW.fail("live texting", err, err && err.code === "stale" ? "It was just changed on another phone. Look again." : "Couldn’t change live texting. Try again."); });
  }
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-tx='live']"); if (!b || b.disabled || liveBusy || !document.getElementById("app").contains(b)) return;
    const w = ws();
    if (textingLive()) { saveLive(false); return; }
    if ((setting("texting") || {}).confirmed) { saveLive(true); return; }
    const list = SW.consentList(w), yes = list.filter(x => x.st === "yes").length, number = w.textingNumber ? SW.phoneText(w.textingNumber) : "your texting number";
    const next = nextText(w);
    const kv = (k, v) => `<div class="kv"><span class="k">${esc(k)}</span> <span class="v">${esc(v)}</span></div>`;
    SW.sheet.open({ title: "Turn on live texting?", desc: "Messages will be sent to real drivers.",
      body: `<div class="card kvs">${kv("Sending from", number)}${kv("Eligible drivers", yes + " of " + list.length)}${kv("Next scheduled text", next || "None scheduled")}</div>
<div class="kvn">${SW.ui.notice("amber", "alert", "Practice mode will end", "You can switch back anytime.")}</div>`,
      actions: `<button class="btn second h48" type="button" data-sheet="close" data-first>Cancel</button><button class="btn primary h48" type="button" data-sheet-act="on">Turn on live texting</button>`,
      onAct: act => { if (act === "on") { SW.sheet.close(); saveLive(true, true); } } });
  });

  function nextText(w) {
    const now = SW.now(), groups = SW.groupsOf(w), zones = new Set(groups.map(g => g.tz)); let best = null;
    groups.forEach(g => {
      const tz = g.tz || SW.deviceTz() || "America/New_York", today = SW.dayAt(now, tz), info = SW.groupInfo(w, g);
      const starts = info.stores.map(x => SW.mins(x.start)).filter(m => m != null);
      for (let i = 0; i <= 8; i++) {
        const day = SW.addDays(today, i), t = SW.tplById(w, SW.tplIdOn(g, day)); if (!t || !starts.length) continue;
        const v = SW.tplVer(t, day), ats = [];
        info.stores.forEach(x => SW.tplTimes(v, x.start).forEach(e => { if (e.at != null && !e.cond) ats.push(e.at); }));
        if (v.standby && info.backups) ats.push(Math.min(...starts) - (v.standby.before | 0));
        ats.forEach(m => { const ms = SW.msAt(day, m, tz); if (ms > now && (!best || ms < best.ms)) best = { ms, tz, g }; });
      }
    });
    if (!best) return "";
    const d = SW.dayAt(best.ms, best.tz), t = SW.dayAt(now, best.tz);
    const label = d === t ? "Today" : d === SW.addDays(t, 1) ? "Tomorrow" : SW.parseYmd(d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
    return label + " at " + SW.clock(SW.hm(SW.minsAt(best.ms, best.tz))) + (zones.size > 1 ? " " + SW.tzName(best.tz) : "") + (groups.length > 1 ? " · " + best.g.name : "");
  }
  /* ---------- Send setup: how to sign up, from the owner's own phone ---------- */
  /* "Hey Alex, it's Sam from SolidWave. / Check-in by text is required every shift. / To get automated check-in texts, send JOIN to
     (877) 555-0100. / <the company's terms page>": the owner's words; the names, number and link are the account's own */
  const termsOf = w => String((((w || ws()).dsettings || {}).texting || {}).terms || "").trim();
  SW.setupText = (w, d, terms) => {
    const co = SW.first(w.company) || "your dispatcher", who = SW.first(w.ownerName), link = terms != null ? String(terms).trim() : termsOf(w);
    return ["Hey " + (SW.first(d && d.name) || "there") + ", it's " + (who ? who + " from " + co : co) + ".", "Check-in by text is required every shift.",
      "To get automated check-in texts, send JOIN to " + (w.textingNumber ? SW.phoneText(w.textingNumber) : "our texting number") + "."].concat(link ? [link] : []).join("\n\n");
  };
  const apple = () => /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
  const onPhone = () => { try { return matchMedia("(pointer: coarse)").matches || /iPhone|iPad|iPod|Android/.test(navigator.userAgent); } catch (e) { return false; } };
  function setupHref(w, d) { return "sms:" + d.phone + (apple() ? "&" : "?") + "body=" + encodeURIComponent(SW.setupText(w, d)); }
  /* on a computer the Messages app may not open: show the text to send from a phone, and copy it */
  document.addEventListener("click", e => {
    const a = e.target.closest("[data-setup]"); if (!a || !document.getElementById("app").contains(a)) return;
    if (onPhone()) return;   /* the phone opens its Messages app from the link */
    e.preventDefault();
    const w = ws(), d = SW.consentList(w).find(x => x.id === a.dataset.setup); if (!d) return;
    const text = SW.setupText(w, d);
    SW.sheet.open({ title: "Send setup to " + (SW.first(d.name) || "this driver"), desc: "Send this from your phone to " + SW.phoneText(d.phone) + ".",
      body: `<div class="bubble out setupb">${esc(text)}</div>`,
      actions: `<button class="btn second h48" type="button" data-sheet="close">Close</button><button class="btn primary h48" type="button" data-sheet-act="copy" data-first>Copy text</button>`,
      onAct: act => {
        if (act !== "copy") return;
        const done = () => { SW.sheet.close(); SW.toast("Copied. Paste it in a text to " + (SW.first(d.name) || "the driver") + "."); };
        try { navigator.clipboard.writeText(text).then(done, err => SW.fail("copy setup text", err, "Couldn’t copy. Select the text and copy it.")); }
        catch (err) { SW.fail("copy setup text", err, "Couldn’t copy. Select the text and copy it."); }
      } });
  });
  /* See the setup text: what each driver gets, and the company's terms page link (typed once, kept with the texting settings) */
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-tx='setuptext']"); if (!b || !document.getElementById("app").contains(b)) return;
    const w = ws(), sample = SW.consentList(w).find(x => x.st === "no") || { name: "Alex" };
    const draw = msg => `<div class="bubble out setupb">${esc(SW.setupText(w, sample))}</div>
<label class="fld" style="margin-top:16px"><span class="fl">Terms page link</span><span class="ctl txt"><input class="in" id="stTerms" type="url" inputmode="url" value="${esc(termsOf(w))}" placeholder="yourcompany.com/terms" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="160" data-first></span></label>
<p class="fnote">Added as the last line. Leave it empty to leave it out.</p>${msg ? `<p class="sherr" role="alert">${esc(msg)}</p>` : ""}`;
    let busy = false;
    SW.sheet.open({ title: "Setup text", desc: "Send setup fills this in for each driver.", body: draw(""),
      actions: `<button class="btn second h48" type="button" data-sheet="close">Cancel</button><button class="btn primary h48" type="button" data-sheet-act="save">Save</button>`,
      onAct: (act, btn) => {
        if (act !== "save" || busy) return;
        const v = String((document.getElementById("stTerms") || {}).value || "").trim();
        if (v && !/^(https?:\/\/)?[^\s/]+\.[^\s]+$/i.test(v)) { const body = document.querySelector("#sheet .shb"); if (body) { body.innerHTML = draw("Type the link like yourcompany.com/terms."); const i = document.getElementById("stTerms"); if (i) { i.value = v; i.focus(); } } return; }
        const cur = setting("texting"), keep = {};
        Object.keys(cur || {}).forEach(k => { if (["id", "v", "mark", "by", "updated"].indexOf(k) < 0) keep[k] = cur[k]; });
        busy = true; btn.disabled = true;
        SW.data.commit([{ coll: "dispatchSettings", id: "texting", v: cur ? cur.v | 0 : 0, data: Object.assign(keep, { terms: v }) }], SW.newId("m")).then(() => {
          SW.sheet.close(); SW.toast("Setup text saved"); SW.say("Setup text saved");
        }, err => { busy = false; btn.disabled = false; SW.fail("setup text", err, err && err.code === "stale" ? "It was just changed on another phone. Look again." : "Couldn’t save. Try again."); });
      } });
  });
  /* the setup text's preview follows the link as it's typed */
  document.addEventListener("input", e => { if (e.target.id !== "stTerms") return; const w = ws(), b = document.querySelector("#sheet .setupb"), sample = SW.consentList(w).find(x => x.st === "no") || { name: "Alex" }; if (b) b.textContent = SW.setupText(w, sample, e.target.value); });
  /* ---------- Driver consent: who signed up by text, who hasn't, who opted out ---------- */
  SW.pages.consent = () => {
    const w = ws(), list = SW.consentList(w), number = w.textingNumber ? SW.phoneText(w.textingNumber) : "";
    const yes = list.filter(x => x.st === "yes"), stop = list.filter(x => x.st === "stop"), no = list.filter(x => x.st === "no" || x.st === "nophone");
    const row = x => `<div class="lrow l64"><span class="av t${SW.tone(x.id)}" aria-hidden="true">${esc(SW.initials(x.name) || "?")}</span><span class="txt"><span class="t1" style="display:block">${esc(x.name || "No name")}</span><span class="t2" style="display:block">${esc(x.line)}</span></span>${x.st === "no" && number ? `<a class="btn primary mini" href="${esc(setupHref(w, x))}" data-setup="${esc(x.id)}" aria-label="${esc("Send setup to " + (x.name || "this driver"))}">Send setup</a>` : ""}</div>`;
    /* every group shows, even when nobody is in it, so the three are always the same three */
    const part = (dot, title, xs, none, top) => `<div class="sec" style="margin-top:${top}px"><h2><span class="cdot ${dot}" aria-hidden="true"></span>${esc(title)}</h2><span class="count">${xs.length}</span></div>
<div class="card" style="margin-top:12.32px">${xs.length ? xs.map(row).join("") : `<div class="lrow l52 none"><span class="txt"><span class="t2" style="display:block">${esc(none)}</span></span></div>`}</div>`;
    const body = !list.length ? `<div class="empty">${I("people", "big")}<h2>No drivers yet</h2><p>Drivers you hire in the tracker show here.</p></div>`
      : part("green", "Signed up", yes, "Nobody has signed up yet.", 19.68) + part("amber", "Not signed up", no, "Everyone has signed up.", 24.68) + part("red", "Opted out", stop, "Nobody has opted out.", 24.68)
        + `<p class="helper" style="margin-top:22px">${esc(number ? "Send setup opens your phone’s Messages app with the setup text. It goes from your own phone, so a driver can sign up before the texting number can text them." : "Add your texting number in the tracker first. Then each driver who hasn’t signed up gets a Send setup button here.")}</p>${SW.role() !== "owner" || SW.preview.on ? "" : number ? `<button class="textbtn" type="button" data-tx="setuptext" style="margin-top:6px">See the setup text</button>` : `<a class="textbtn" href="${esc(SW.TRACKER_TEXTS)}" target="_blank" rel="noopener" style="margin-top:6px">Add number</a>`}`;
    return SW.frame({ active: "more/texting", tab: "more", top: { title: "Driver consent", sub: yes.length + " of " + SW.plural(list.length, "driver") + " signed up", back: "more/texting" }, narrow: true, body });
  };
})(window.SW);
