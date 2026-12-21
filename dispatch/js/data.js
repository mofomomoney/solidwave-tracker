/* SolidWave Dispatch: the link to the online account. One login with SolidWave Tracker (same Firebase project).
   The tracker's records are only read here, never written.
   Two ways in (batch 8):
   - The OWNER opens their own account (users/{uid}/…), as before: the tracker's records and everything Dispatch keeps.
   - A DISPATCHER signs in with their own login and works inside the owner's account, the way the owner set them up in Team access
     (users/{owner}/dispatchTeam/{their uid}: role, groups, powers). They read only their groups' documents, and never the tracker's
     records: the tracker writes a money-free copy of its drivers, stores and trucks for them (users/{owner}/dispatchDirectory/main).
     They never read pay (dispatchPay) unless the owner turned on "See pay, revenue or costs". The database's rules (the tracker's
     firestore.rules) refuse everything else, so each listener here asks only for what the rules allow: a refused listener is an
     error, not an empty list. Every query names the group (gid), so the rules can prove each result is allowed.
   A person finds the accounts they work in from small notes in their own account (users/{uid}/dispatchMember/{owner}), written
   when they joined, so nothing of the owner's is read before their membership is known. */
"use strict";
(function (SW) {
  const FIREBASE_CONFIG = { apiKey: "AIzaSyAvU18_iou84OFNlAnjkJRwn1Ni47uPJzM", authDomain: "project-tractor.firebaseapp.com",
    projectId: "project-tractor", storageBucket: "project-tractor.firebasestorage.app", messagingSenderId: "949162479161", appId: "1:949162479161:web:5c0dac9c6285a7f0b207e8" };
  SW.FIREBASE_PROJECT = FIREBASE_CONFIG.projectId;   /* (v2) the texting list names the helper's address with it, as the tracker did */
  /* the company's own account in the tracker (made before this date) shows its company name when none is typed in, as the tracker does */
  const OWN_SINCE = Date.parse("2026-12-02T15:00:00Z");
  /* the tracker's record kinds Dispatch reads. A later batch that needs another kind (a day's runs, say) adds it from its own file
     before the app starts: SW.RECORD_TYPES.push("run"). Every kind read is in ws.byType (as the tracker saved it, closed ones too) */
  SW.RECORD_TYPES = SW.RECORD_TYPES || ["driver", "store", "truck", "route", "setting"];
  /* Dispatch collections the later batches add, each from its own file before the app starts: [collection, key, byDay].
     byDay ones load from 8 days back (their documents carry "day"); "at" ones (v2: the texting helper's textlog) from 8 days back by
     their "at" (ms). ws[key] is null until it arrives (by id, like ws.days); ws.xfail[key] says why it didn't ("denied" or "network") */
  SW.EXTRA_COLLS = SW.EXTRA_COLLS || [];
  /* (v2, Dec 20) the documents Dispatch and the texting helper both write, under users/{uid}/texting: route offers, send-now requests
     and texts to tell a driver something (each one document holding one entry per offer, driver or text: see texting.js). The owner's
     session listens to them (ws.tdocs[name], null until it arrives; ws.tfail[name] says why it didn't) */
  SW.TEXT_DOCS = ["offers", "sendNow", "tell"];
  /* the later batches' collections a dispatcher may read, and the power each needs (firestore.rules says the same). A collection that
     isn't listed is never asked for in a dispatcher's session: it stays the owner's (ws[key] null, ws.xfail[key] "denied") */
  SW.MEMBER_COLLS = { dispatchReports: "approve", dispatchHandoffs: "approve", dispatchSynced: "approve" };
  /* the days a dispatcher's events are listened to: from 8 days back to 21 ahead, 30 days, the most one query can name */
  const BACK = 8, AHEAD = 21;
  const ymdAt = ms => SW.ymd(new Date(ms));
  const daysFrom = (from, n) => { const out = []; for (let i = 0; i < n; i++) out.push(SW.addDays(from, i)); return out; };
  const chunks = (list, n) => { const out = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out; };

  /* ---------- the live connection ---------- */
  function liveAdapter() {
    let auth = null, db = null;
    const FB = window.FB;
    const userOf = u => (u ? { uid: u.uid, email: u.email || "", name: u.displayName || "", created: Date.parse((u.metadata || {}).creationTime || "") || 0, verified: !!u.emailVerified } : null);
    const docs = snap => { const out = []; snap.forEach(d => out.push(Object.assign({}, d.data() || {}, { id: d.id }))); return out; };
    const missing = what => Promise.reject(Object.assign(new Error(what + " isn’t in this version of the app"), { code: "unsupported" }));
    /* a reading spec: { path: ["users", owner, coll(, id)], doc: true } or a query { path, where: [[field, op, value], …] } */
    const refOf = spec => spec.doc ? FB.doc(db, ...spec.path)
      : spec.where && spec.where.length ? FB.query(FB.collection(db, ...spec.path), ...spec.where.map(w => FB.where(w[0], w[1], w[2]))) : FB.collection(db, ...spec.path);
    const listOf = (spec, s) => (spec.doc ? (s.exists() ? [Object.assign({}, s.data() || {}, { id: s.id })] : []) : docs(s));
    return {
      start() {
        const app = FB.initializeApp(FIREBASE_CONFIG);
        /* the same sign-in store as the tracker's phone app, so one sign-in opens both on the same address */
        auth = FB.initializeAuth(app, { persistence: [FB.indexedDBLocalPersistence, FB.browserLocalPersistence] });
        /* kept in memory: the tracker owns the saved copy in this browser */
        db = FB.initializeFirestore(app, { localCache: FB.memoryLocalCache() });
      },
      onAuth(cb) { return FB.onAuthStateChanged(auth, u => cb(userOf(u))); },
      signIn: (email, pass) => FB.signInWithEmailAndPassword(auth, email, pass),
      reset: email => FB.sendPasswordResetEmail(auth, email),
      signOut: () => FB.signOut(auth),
      /* a new login for an invited person, and confirming its email (these need the packed Firebase to include them) */
      canCreate: () => !!(FB.createUserWithEmailAndPassword && FB.sendEmailVerification && FB.reload),
      createAccount: (email, pass) => (FB.createUserWithEmailAndPassword ? FB.createUserWithEmailAndPassword(auth, email, pass) : missing("Creating a login")),
      sendVerify: () => (FB.sendEmailVerification && auth.currentUser ? FB.sendEmailVerification(auth.currentUser) : missing("Sending the email check")),
      reloadUser: () => (FB.reload && auth.currentUser ? FB.reload(auth.currentUser).then(() => auth.currentUser.getIdToken(true)).then(() => userOf(auth.currentUser)) : missing("Checking the email")),
      /* everything Dispatch needs from the tracker: drivers, stores, trucks, routes and settings; the company; the texting sign-ups */
      watch(uid, on) {
        const un = [];
        const recs = FB.query(FB.collection(db, "users", uid, "records"), FB.where("t", "in", SW.RECORD_TYPES.slice(0, 30)));
        un.push(FB.onSnapshot(recs, snap => {
          const out = [];
          snap.forEach(d => { const r = d.data() || {}; try { out.push({ t: r.t, v: JSON.parse(r.j) }); } catch (e) { SW.fail("record " + d.id, e); } });
          on.records(out);
        }, err => on.failed("records", err)));
        un.push(FB.onSnapshot(FB.doc(db, "users", uid, "meta", "app"), s => on.meta(s.exists() ? s.data() || {} : {}), err => on.failed("meta", err)));
        un.push(FB.onSnapshot(FB.doc(db, "users", uid, "texting", "state"), s => on.texting(s.exists() ? s.data() || {} : {}), err => on.failed("texting", err)));
        un.push(FB.onSnapshot(FB.doc(db, "users", uid, "texting", "roster"), s => on.roster(s.exists() ? s.data() || {} : null), err => on.failed("roster", err)));
        /* Dispatch's own settings: its groups, each store's start time and trucks, and (owner only) the groups' standby pay */
        DISPATCH.forEach(([coll, key]) => un.push(FB.onSnapshot(FB.collection(db, "users", uid, coll), snap => on[key](docs(snap)), err => on.failed(key, err))));
        /* the days (plans, events and their counters) from a week ago on: older history loads when a page asks for it */
        const since = SW.ymd(new Date(SW.now() - BACK * 86400000)), sinceMs = SW.now() - BACK * 86400000;
        const recentQ = (coll, recent) => recent === "at" ? FB.query(FB.collection(db, "users", uid, coll), FB.where("at", ">=", sinceMs))
          : recent ? FB.query(FB.collection(db, "users", uid, coll), FB.where("day", ">=", since)) : FB.collection(db, "users", uid, coll);
        DAY.forEach(([coll, key, recent]) => un.push(FB.onSnapshot(recentQ(coll, recent), snap => on[key](docs(snap)), err => on.failed(key, err))));
        SW.EXTRA_COLLS.forEach(([coll, key, recent]) => un.push(FB.onSnapshot(recentQ(coll, recent), snap => on.extra(key, docs(snap)), err => on.failed("x:" + key, err))));
        /* (v2) the offers, send-now requests and texts to tell, each one document the texting helper writes too */
        SW.TEXT_DOCS.forEach(name => un.push(FB.onSnapshot(FB.doc(db, "users", uid, "texting", name), s => on.tdoc(name, s.exists() ? s.data() || {} : {}), err => on.failed("t:" + name, err))));
        return () => un.forEach(u => { try { u(); } catch (e) { SW.fail("stop listening", e); } });
      },
      /* (v2) documents the texting helper writes too (a texted day, the texting list, the offers): each is read and saved in one go, so a
         change the helper made a moment before is never lost. list: [{ path: [coll, id], fn(current or null) → { data, merge } or null
         (nothing to save) }]. All or nothing; answers [{ path, before, out }] */
      change(owner, list) {
        const refs = list.map(x => FB.doc(db, "users", owner, ...x.path));
        return FB.runTransaction(db, async tx => {
          const now = await Promise.all(refs.map(r => tx.get(r)));
          const before = now.map(s => (s.exists() ? s.data() || {} : null));
          const outs = list.map((x, i) => x.fn(before[i] == null ? null : JSON.parse(JSON.stringify(before[i]))));
          outs.forEach((o, i) => { if (!o) return; if (o.merge) tx.set(refs[i], o.data, { merge: true }); else tx.set(refs[i], o.data); });
          return list.map((x, i) => ({ path: x.path, before: before[i], out: outs[i] || null }));
        });
      },
      /* one listener or one read, by spec (a dispatcher's session is made of these, each one the rules allow) */
      listen(spec, ok, bad) { return FB.onSnapshot(refOf(spec), s => ok(listOf(spec, s)), bad); },
      fetch(spec) { return (spec.doc ? FB.getDoc(refOf(spec)) : FB.getDocs(refOf(spec))).then(s => listOf(spec, s)); },
      /* joining: in one save, the invite is marked used, the person's access is copied from it, and a note in their own account
         says where they work (the rules check that the access is exactly the invite's) */
      accept(owner, code, uid, team, note) {
        const b = FB.writeBatch(db), at = FB.serverTimestamp();
        b.update(FB.doc(db, "users", owner, "dispatchInvites", code), { used: true, usedBy: uid, usedAt: at });
        b.set(FB.doc(db, "users", owner, "dispatchTeam", uid), Object.assign({}, team, { joined: at }));
        b.set(FB.doc(db, "users", uid, "dispatchMember", owner), Object.assign({}, note, { joined: at }));
        return b.commit();
      },
      /* a note about a workspace, in the person's own account (or taking it away once their access has ended) */
      putNote(uid, owner, note) { const ref = FB.doc(db, "users", uid, "dispatchMember", owner); return note ? FB.writeBatch(db).set(ref, note).commit() : FB.writeBatch(db).delete(ref).commit(); },
      /* saves Dispatch's settings in one go, or not at all, in the account being worked in (the owner's). Each change names the version
         it was made from: if the saved copy moved on since (another phone saved first), nothing is saved and it says so. The same save
         sent twice (a lost answer, then a second tap) is recognised by its mark and saved once. `by` is who saved it */
      commit(owner, writes, mark, by) {
        const refs = writes.map(w => FB.doc(db, "users", owner, w.coll, w.id));
        return FB.runTransaction(db, async tx => {
          /* every document the save touches, looked up together (one after another, a group with its stores took a round trip each) */
          const now = await Promise.all(refs.map(r => tx.get(r)));
          const state = checkWrites(writes, now.map(s => (s.exists() ? s.data() || {} : null)), mark);
          if (state === "stale") { const e = new Error("changed elsewhere"); e.code = "stale"; throw e; }
          if (state === "done") return "done";
          writes.forEach((w, i) => { if (w.data === null) tx.delete(refs[i]); else tx.set(refs[i], Object.assign({}, w.data, { v: (w.v | 0) + 1, mark, by: by || owner, updated: FB.serverTimestamp() })); });
          return "saved";
        });
      }
    };
  }
  const DISPATCH = [["dispatchGroups", "groups"], ["dispatchStores", "dstores"], ["dispatchPay", "pay"], ["dispatchTemplates", "templates"], ["dispatchSettings", "dsettings"]];
  /* a group's days (see day.js): plans, what happened, the per-day counters, people's time away, and each driver's conversation */
  const DAY = [["dispatchDays", "days", true], ["dispatchEvents", "events", true], ["dispatchLive", "live", true], ["dispatchPeople", "people", false], ["dispatchThreads", "threads", false]];
  const DAY_KEYS = DAY.map(x => x[1]);
  SW.DAY_COLLS = DAY;
  /* fresh: every saved copy is the version the change was made from. done: this same save already went in. stale: anything else */
  function checkWrites(writes, cur, mark) {
    let fresh = 0, done = 0;
    writes.forEach((w, i) => {
      const c = cur[i], v = c ? c.v | 0 : 0;
      if (v === (w.v | 0)) fresh++;
      else if (c && c.mark === mark && v === (w.v | 0) + 1) done++;
      else if (!c && w.data === null) done++;   /* already deleted */
    });
    return fresh === writes.length ? "fresh" : done === writes.length ? "done" : "stale";
  }
  SW.checkWrites = checkWrites;

  /* ---------- turning the tracker's records into what Dispatch shows ---------- */
  const closed = e => !!e && e.stage === "closed";
  function build(recs, meta, user, o) {
    const by = {}; SW.RECORD_TYPES.forEach(t => { by[t] = []; });
    if (o && o.member) by.checkin = by.checkin || [];   /* (a dispatcher's readings come as check-ins, whichever batch reads them) */
    recs.forEach(r => { if (by[r.t] && r.v && typeof r.v === "object") by[r.t].push(r.v); });
    const setting = id => by.setting.find(x => x && x.id === id) || null;
    /* (a dispatcher's own account age says nothing about the owner's: the company comes from the owner's copy only) */
    const own = !(o && o.member) && !(user.created >= OWN_SINCE);
    const company = String((setting("company") || {}).name || "").trim() || String(meta.company || "").trim() || (own ? "SolidWave Logistics" : "");
    const tx = setting("texting") || {};
    const sig = setting("signature") || {};
    return {
      company, own, byType: by,
      ownerName: String(sig.name || "").trim() || (o && o.member ? "" : user.name || ""),
      drivers: by.driver.filter(d => d && d.id && !closed(d)),
      stores: by.store.filter(s => s && s.id && !closed(s)),
      trucks: by.truck.filter(t => t && t.id && !closed(t)),
      routes: by.route.filter(r => r && r.id && !closed(r)),
      textingNumber: String(tx.number || "").trim(),
      textingMsgs: tx.msgs && typeof tx.msgs === "object" ? tx.msgs : {},   /* the owner's own Driver texts wording (batch 4 imports the check-in text) */
      hasTexting: !!setting("texting"),
      textingOn: tx.on === "1"
    };
  }
  /* the tracker's money-free copy (dispatchDirectory/main: company, drivers, stores, trucks, and the texts a day drivers agreed to),
     in the shape of its records, so every page reads it the same way */
  function dirRecs(d, rd) {
    const out = [];
    const take = (t, list, keys) => (Array.isArray(list) ? list : []).forEach(x => { if (!x || !x.id) return; const v = {}; keys.forEach(k => { if (x[k] != null) v[k] = x[k]; }); out.push({ t, v }); });
    /* (Dec 20: ckAsk and days come through once the tracker's copy carries them; until it says so with asks: true, a dispatcher's
       Schedule treats every truck as known at check-in, see SW.truckKnown) */
    take("driver", d.drivers, ["id", "name", "phone", "stage", "storeId", "truckId", "ckAsk", "days"]);
    take("store", d.stores, ["id", "retailer", "num", "city", "state"]);
    take("truck", d.trucks, ["id", "unit", "config", "configNote"]);
    out.push({ t: "setting", v: { id: "company", name: String(d.company || "") } });
    /* (with the Approve power) the trucks' dashboard readings of the last 8 days, as the tracker's check-ins: no amounts */
    (Array.isArray(rd && rd.readings) ? rd.readings : []).forEach((x, i) => { if (x && x.truckId && +x.odo > 0 && typeof x.day === "string")
      out.push({ t: "checkin", v: { id: "dirodo" + i, kind: "in", truckId: String(x.truckId), day: x.day, odo: Math.round(+x.odo), at: +x.at || 0, driverId: String(x.driverId || ""), via: x.via === "dispatch" ? "dispatch" : "" } }); });
    /* the sign-up text's daily limit, so a template change is checked against what drivers agreed to (SW.textLimit reads it this way) */
    if (+d.textLimit > 0) out.push({ t: "setting", v: { id: "texting", msgs: { join: "Up to " + (+d.textLimit | 0) + " msgs/day" } } });
    return out;
  }

  /* ---------- the app's side ---------- */
  let adapter = null, unwatch = null, unspaces = null;
  const fresh = () => ({ mode: "owner", owner: "", member: null, dir: undefined, dirRd: null, recs: null, meta: null, texting: null, roster: undefined, groups: null, dstores: null, pay: null, templates: null,
    dsettings: null, dfail: "", days: null, events: null, live: null, people: null, threads: null, dayfail: "", extra: {}, xfail: {}, since: "", hist: null, pend: {},
    tdocs: { offers: null, sendNow: null, tell: null }, tfail: {}, tlocal: {} });
  let W = fresh();
  const byId = list => { const o = {}; (list || []).forEach(x => { if (x && x.id) o[x.id] = x; }); return o; };
  /* what this phone just saved, shown at once. A save is checked and made on the server (see the adapter's commit), and the pages are
     drawn from what the server sends back, a moment later: until then a new group wasn't on the Groups page yet (the owner, Dec 20).
     Each saved document stands in until the server sends that version or a newer one, a minute at most */
  const collKey = coll => { const d = DISPATCH.concat(DAY).find(x => x[0] === coll); if (d) return d[1]; const x = SW.EXTRA_COLLS.find(e => e[0] === coll); return x ? "x:" + x[1] : ""; };
  function pend(writes, mark, by) {
    const at = Date.now();
    writes.forEach(w => {
      const k = collKey(w.coll); if (!k || !w.id) return;
      const v = (w.v | 0) + 1;
      (W.pend[k] = W.pend[k] || {})[w.id] = { v, at, data: w.data === null ? null : Object.assign({}, w.data, { v, mark, by }) };
    });
  }
  function withPend(k, list) {
    const P = W.pend[k];
    if (!P || !Array.isArray(list)) return list;
    const out = list.slice(), now = Date.now();
    Object.keys(P).forEach(id => {
      const p = P[id], i = out.findIndex(x => x && x.id === id), cur = i >= 0 ? out[i] : null;
      /* the server has it (that version, a newer one, or the deletion), or it's been a minute: the server's copy is shown */
      if (now - p.at > 60000 || (cur ? (cur.v | 0) >= p.v : p.data === null)) { delete P[id]; return; }
      if (p.data === null) out.splice(i, 1);
      else if (i >= 0) out[i] = Object.assign({}, p.data, { id });
      else out.push(Object.assign({}, p.data, { id }));
    });
    return out;
  }
  const merge = (a, b) => { const seen = new Set(), out = []; (a || []).concat(b || []).forEach(x => { if (x && x.id && !seen.has(x.id)) { seen.add(x.id); out.push(x); } }); return out; };
  /* (v2) what this phone just saved into a document the texting helper writes too (SW.data.change), shown at once: it stands in only
     while the server's copy is still the one it was changed from (any newer copy, the helper's or ours, wins), a minute at most */
  const plainObj = x => !!x && typeof x === "object" && !Array.isArray(x);
  const mergeDeep = (a, b) => { const out = Object.assign({}, plainObj(a) ? a : {}); Object.keys(b || {}).forEach(k => { out[k] = plainObj(b[k]) && plainObj(out[k]) ? mergeDeep(out[k], b[k]) : b[k]; }); return out; };
  SW.mergeDeep = mergeDeep;
  const stable = x => JSON.stringify(x, (k, v) => (plainObj(v) ? Object.keys(v).sort().reduce((o, key) => { o[key] = v[key]; return o; }, {}) : v));
  SW.stableJson = stable;
  const bareDoc = d => { if (!plainObj(d)) return d == null ? null : d; const o = Object.assign({}, d); delete o.id; return o; };
  function localOf(key, server) {
    const L = W.tlocal[key]; if (!L) return server;
    if (Date.now() - L.at > 60000 || stable(bareDoc(server)) !== L.base) { delete W.tlocal[key]; return server; }
    return L.data;
  }
  function withLocal(coll, list) {
    if (!Array.isArray(list)) return list;
    const pre = coll + "/", keys = Object.keys(W.tlocal).filter(k => k.indexOf(pre) === 0 && k.split("/").length === 2);
    if (!keys.length) return list;
    const out = list.slice();
    keys.forEach(k => { const id = k.slice(pre.length), i = out.findIndex(x => x && x.id === id), d = localOf(k, i >= 0 ? out[i] : null); if (d == null) return;
      const v = Object.assign({}, d, { id }); if (i >= 0) out[i] = v; else out.push(v); });
    return out;
  }
  function publish(user) {
    const member = W.mode === "member";
    if (member ? W.dir === undefined || W.texting == null : W.recs == null || W.meta == null) return;
    const recs = member ? dirRecs(W.dir || {}, W.dirRd) : W.recs, meta = member ? {} : W.meta;
    /* older days a page asked for (SW.data.history), next to the ones listened to (a failed read keeps what was loaded before) */
    const H = W.hist || null;
    const days = W.days ? merge(withPend("days", W.days), H ? H.days : []) : null, events = W.events ? merge(withPend("events", W.events), H ? H.events : []) : null;
    const gs = withPend("groups", W.groups), dst = withPend("dstores", W.dstores), py = withPend("pay", W.pay), tp = withPend("templates", W.templates), dse = withPend("dsettings", W.dsettings);
    const ws = Object.assign(build(recs, meta, user, { member }), {
      status: "ready", mode: W.mode, owner: W.owner || user.uid, member: member ? W.member : null, dirMissing: member && !W.dir, dirAsks: member && !!(W.dir && W.dir.asks),
      consent: (W.texting || {}).consent || {}, stopped: (W.texting || {}).stopped || {},
      sender: (W.texting || {}).sender || null,   /* written by the texting helper once the number is verified (batch 9) */
      /* (v2) the texting helper's own notes (texting/state: lastTruck, the last 20 texts that couldn't go, numbers it doesn't know) */
      textState: W.texting || null, fails: Array.isArray((W.texting || {}).fails) ? W.texting.fails.filter(Boolean) : [],
      /* (v2) the texting list is Dispatch's to write now (texting.js); what this phone just wrote shows at once */
      roster: localOf("texting/roster", W.roster || null) || null, rosterReady: W.roster !== undefined,
      tdocs: SW.TEXT_DOCS.reduce((o, n) => { o[n] = W.tdocs[n] == null ? null : localOf("texting/" + n, W.tdocs[n]); return o; }, {}), tfail: Object.assign({}, W.tfail),
      /* Dispatch's own settings: null until they arrive; "dfail" says why they didn't. pay stays null when it isn't this person's to see */
      groups: gs, dstores: dst ? byId(dst) : null, pay: py && py !== "none" ? byId(py) : null, templates: tp,
      dsettings: dse ? byId(dse) : null,   /* the owner's switches: live texting */
      dready: W.groups != null && W.dstores != null && W.pay != null && W.templates != null && W.dsettings != null, dfail: W.dfail,
      /* the days: null until they arrive; "dayfail" says why they didn't (the Groups and Templates pages don't wait for these) */
      days: days ? byId(days) : null, events, live: W.live ? byId(withPend("live", W.live)) : null, people: W.people ? byId(withPend("people", W.people)) : null,
      threads: W.threads ? byId(withPend("threads", W.threads)) : null,
      dayready: DAY_KEYS.every(k => W[k] != null), dayfail: W.dayfail,
      since: W.since, hist: W.hist ? { from: W.hist.got || "", asked: W.hist.from, to: W.hist.to, at: W.hist.at, state: W.hist.state, why: W.hist.why || "" } : null,
      xfail: Object.assign({}, W.xfail)
    });
    SW.EXTRA_COLLS.forEach(([coll, key]) => { ws[key] = W.extra[key] ? byId(withLocal(coll, withPend("x:" + key, W.extra[key]))) : null; });
    /* (v2) the texting number is Dispatch's once it has its own (Setup); until then the tracker's Driver texts number */
    const dtx = (ws.dsettings || {}).texting;
    if (dtx && SW.e164(dtx.number)) ws.textingNumber = SW.e164(dtx.number);
    lastWs = ws;
    SW.set({ ws: SW.preview.on && ws.mode === "owner" ? SW.previewView(ws, SW.preview.member) : ws });
  }
  let lastWs = null;
  const why = err => (err && err.code === "permission-denied" ? "denied" : "network");
  const failedOn = (user, what, err) => {
    SW.fail("load " + what, err);
    /* the texting notes are optional (they exist once the texting helper runs); the records are not.
       Dispatch's own settings failing shows on the pages that use them, with Try again */
    if (what === "records" || what === "meta" || what === "directory") SW.set({ ws: { status: "failed", why: why(err), mode: W.mode, member: W.member } });
    else if (what === "groups" || what === "dstores" || what === "pay" || what === "templates" || what === "dsettings") { W.dfail = why(err); publish(user); }
    else if (DAY_KEYS.indexOf(what) >= 0) { W.dayfail = why(err); publish(user); }
    else if (String(what).indexOf("x:") === 0) { W.xfail[String(what).slice(2)] = why(err); publish(user); }
    else if (String(what).indexOf("t:") === 0) { W.tfail[String(what).slice(2)] = why(err); publish(user); }
    else if (what === "texting" && W.mode === "member") { W.texting = {}; publish(user); }
  };
  function stop() { if (unwatch) { try { unwatch(); } catch (e) { SW.fail("stop listening", e); } unwatch = null; } }
  function watchWorkspace(user) {
    stop();
    W = fresh(); W.since = ymdAt(SW.now() - BACK * 86400000);
    SW.set({ ws: { status: "loading", mode: "owner" } });
    unwatch = adapter.watch(user.uid, {
      records: r => { W.recs = r; publish(user); },
      meta: m => { W.meta = m; publish(user); },
      texting: t => { W.texting = t; publish(user); },
      roster: r => { W.roster = r; publish(user); },
      groups: l => { W.groups = l; publish(user); },
      dstores: l => { W.dstores = l; publish(user); },
      pay: l => { W.pay = l; publish(user); },
      templates: l => { W.templates = l; publish(user); },
      dsettings: l => { W.dsettings = l; publish(user); },
      days: l => { W.days = l; publish(user); },
      events: l => { W.events = l; publish(user); },
      live: l => { W.live = l; publish(user); },
      people: l => { W.people = l; publish(user); },
      threads: l => { W.threads = l; publish(user); },
      extra: (key, l) => { W.extra[key] = l; delete W.xfail[key]; publish(user); },
      tdoc: (name, d) => { W.tdocs[name] = d || {}; delete W.tfail[name]; publish(user); },
      failed: (what, err) => failedOn(user, what, err)
    });
  }

  /* ---------- a dispatcher's session in the owner's account ---------- */
  /* their access first (users/{owner}/dispatchTeam/{uid}: the one document of the owner's they may read before anything else);
     then only what that access allows. A change to it (groups, powers) starts the session over; its removal ends it at once */
  function watchMember(user, owner) {
    stop();
    W = fresh(); W.mode = "member"; W.owner = owner; W.since = ymdAt(SW.now() - BACK * 86400000);
    SW.set({ ws: { status: "loading", mode: "member", owner } });
    let inner = null, key = "", tries = 0, last = 0;
    const end = reason => { if (inner) { inner(); inner = null; } SW.set({ ws: { status: "failed", why: reason, mode: "member", owner, member: W.member } }); };
    /* a read was refused: the access is read again, then the session starts again with it, or says it ended (three refusals in a
       minute with the access unchanged: it says it couldn't open, with Try again) */
    const again = () => adapter.fetch({ path: ["users", owner, "dispatchTeam", user.uid], doc: true }).then(list => {
      const t = list[0] || null;
      if (!t || t.role !== "dispatcher") { W.member = W.member || (t ? clean(t) : null); end("removed"); return; }
      const now = Date.now(); if (now - last > 60000) tries = 0; last = now;
      if (++tries > 3) { end("denied"); return; }
      const mm = clean(t); W.member = mm; key = JSON.stringify([mm.groups, mm.powers]);
      if (inner) inner();
      inner = memberSession(user, owner, mm, again);
    }, err => { SW.fail("load access", err); end(why(err) === "denied" ? "removed" : "network"); });
    const un = adapter.listen({ path: ["users", owner, "dispatchTeam", user.uid], doc: true }, list => {
      const m = list[0] || null;
      if (!m || m.role !== "dispatcher") { W.member = W.member || (m ? clean(m) : null); end("removed"); return; }
      const mm = clean(m), k = JSON.stringify([mm.groups, mm.powers]);
      W.member = mm;
      if (k === key && inner) { publish(user); return; }   /* (a name change only) */
      key = k; if (inner) inner();
      inner = memberSession(user, owner, mm, again);
    }, err => { SW.fail("load access", err); end(why(err) === "denied" ? "removed" : "network"); });
    unwatch = () => { if (inner) inner(); try { un(); } catch (e) { SW.fail("stop listening", e); } };
  }
  const clean = m => ({ uid: m.uid || m.id, name: String(m.name || "").trim(), email: String(m.email || ""), role: "dispatcher", company: String(m.company || ""),
    groups: Array.isArray(m.groups) ? m.groups.filter(g => typeof g === "string") : [], powers: Array.isArray(m.powers) ? m.powers.filter(p => SW.POWERS.indexOf(p) >= 0) : [] });
  /* what a dispatcher's session asks for (each ask is one the rules allow for this access). SW.memberAsks is the same plan, for the checks */
  function memberSession(user, owner, m, again) {
    const base = ["users", owner], all = m.groups.indexOf("*") >= 0, can = p => m.powers.indexOf(p) >= 0;
    const window = daysFrom(W.since, BACK + 1 + AHEAD);
    Object.assign(W, { pend: {}, dir: undefined, dirRd: null, recs: null, meta: null, texting: null, roster: null, groups: null, dstores: null, pay: can("money") ? null : "none", templates: null, dsettings: null,
      dfail: "", days: null, events: null, live: null, people: null, threads: null, dayfail: "", extra: {}, xfail: {},
      /* (v2) the texting helper's documents stay the owner's until the rules give dispatchers theirs (docs/firestore-rules-v2.rules) */
      tdocs: { offers: null, sendNow: null, tell: null }, tfail: { offers: "denied", sendNow: "denied", tell: "denied" }, tlocal: {} });
    /* (everything this session listens to, so it can all stop at once) */
    const subs = [], groupSubs = [], crewSubs = new Map(), crewGot = { people: {}, threads: {} };
    let gids = null, crewAll = false, over = false;
    const halt = u => { try { u(); } catch (e) { SW.fail("stop listening", e); } };
    const stopAll = () => { over = true; subs.splice(0).forEach(halt); groupSubs.splice(0).forEach(halt); crewSubs.forEach(halt); crewSubs.clear(); };
    /* a refusal means the access changed or ended: the session stops, and the access is read again (see watchMember) */
    const failed = what => err => {
      if (over) return;
      if (why(err) === "denied") { SW.fail("load " + what, err); stopAll(); if (again) again(); else SW.set({ ws: { status: "failed", why: "removed", mode: "member", owner, member: W.member } }); }
      else failedOn(user, what, err);
    };
    const live = set => l => { if (!over) set(l); };
    const on = (spec, what, set) => subs.push(adapter.listen(spec, live(set), failed(what)));
    const add = (spec, what, set) => groupSubs.push(adapter.listen(spec, live(set), failed(what)));
    const q = (coll, where) => ({ path: base.concat([coll]), where });
    /* several listeners feeding one list: it arrives once each has answered */
    const gather = (n, set) => { const got = new Array(n).fill(null); if (!n) set([]); return i => list => { got[i] = list; if (got.every(x => x)) set([].concat(...got)); }; };

    /* each group's stores, days, counters, events (from 8 days back to 21 ahead), pay (with the money switch) and the later
       batches' collections the access includes; every query names the group */
    function perGroup(ids) {
      if (all) {
        add(q("dispatchStores"), "dstores", l => { W.dstores = l; publish(user); });
        add(q("dispatchDays"), "days", l => { W.days = l; publish(user); });
        add(q("dispatchLive"), "live", l => { W.live = l; publish(user); });
        add(q("dispatchEvents", [["day", ">=", W.since]]), "events", l => { W.events = l; publish(user); });
        if (can("money")) add(q("dispatchPay"), "pay", l => { W.pay = l; publish(user); });
      } else {
        const st = gather(ids.length, l => { W.dstores = l; publish(user); }), dy = gather(ids.length, l => { W.days = l; publish(user); });
        const lv = gather(ids.length, l => { W.live = l; publish(user); }), ev = gather(ids.length, l => { W.events = l; publish(user); });
        const py = can("money") ? gather(ids.length, l => { W.pay = l; publish(user); }) : null;
        ids.forEach((gid, i) => {
          add(q("dispatchStores", [["group", "==", gid]]), "dstores", st(i));
          add(q("dispatchDays", [["gid", "==", gid]]), "days", dy(i));
          add(q("dispatchLive", [["gid", "==", gid]]), "live", lv(i));
          add(q("dispatchEvents", [["gid", "==", gid], ["day", "in", window]]), "events", ev(i));
          if (py) add({ path: base.concat(["dispatchPay", gid]), doc: true }, "pay", py(i));
        });
      }
      SW.EXTRA_COLLS.forEach(([coll, key, recent]) => {
        const need = SW.MEMBER_COLLS[coll];
        if (!need || !can(need)) { W.extra[key] = null; W.xfail[key] = "denied"; return; }
        const set = l => { W.extra[key] = l; delete W.xfail[key]; publish(user); }, what = "x:" + key;
        const since = recent === "at" ? [["at", ">=", SW.now() - BACK * 86400000]] : recent ? [["day", ">=", W.since]] : [];
        if (all) add(q(coll, since), what, set);
        else { const g = gather(ids.length, set); ids.forEach((gid, i) => add(q(coll, [["gid", "==", gid]].concat(recent === "at" ? since : recent ? [["day", "in", window]] : [])), what, g(i))); }
      });
      publish(user);
    }
    /* time away and conversations, one document per driver: only the drivers in their groups' crews (all of them for every group) */
    function crew(list) {
      if (all) {
        if (crewAll) return; crewAll = true;
        on(q("dispatchPeople"), "people", l => { W.people = l; publish(user); });
        on(q("dispatchThreads"), "threads", l => { W.threads = l; publish(user); });
        return;
      }
      const ids = new Set([].concat(...list.map(g => (Array.isArray(g.crew) ? g.crew : []))).filter(x => typeof x === "string" && x));
      [...crewSubs.keys()].forEach(k => { const id = k.slice(2); if (!ids.has(id)) { halt(crewSubs.get(k)); crewSubs.delete(k); delete crewGot[k[0] === "p" ? "people" : "threads"][id]; } });
      const emit = () => {
        ["people", "threads"].forEach(kind => { const got = crewGot[kind]; if ([...ids].every(id => got[id])) W[kind] = [].concat(...[...ids].map(id => got[id].list)); });
        publish(user);
      };
      ids.forEach(id => [["p", "people", "dispatchPeople"], ["t", "threads", "dispatchThreads"]].forEach(([p, kind, coll]) => {
        const k = p + ":" + id; if (crewSubs.has(k)) return;
        /* (a driver who just left the crew: the group's change arrives too, and their document is dropped then) */
        crewSubs.set(k, adapter.listen({ path: base.concat([coll, id]), doc: true }, live(l => { crewGot[kind][id] = { list: l }; emit(); }),
          err => { if (over) return; if (why(err) === "denied") { crewGot[kind][id] = { list: [] }; emit(); return; } failed(kind)(err); }));
      }));
      emit();
    }
    /* the groups: each of theirs by its id, or all of them for access to every group */
    function groupsIn(list) {
      W.groups = list; publish(user);
      const ids = (all ? list.map(g => g.id) : m.groups).slice().sort();
      if (!gids || JSON.stringify(ids) !== JSON.stringify(gids)) { gids = ids; groupSubs.splice(0).forEach(halt); perGroup(ids); }
      crew(list);
    }

    on({ path: base.concat(["dispatchDirectory", "main"]), doc: true }, "directory", l => { W.dir = l[0] || null; publish(user); });
    if (can("approve")) on({ path: base.concat(["dispatchDirectory", "readings"]), doc: true }, "readings", l => { W.dirRd = l[0] || null; publish(user); });
    on({ path: base.concat(["texting", "state"]), doc: true }, "texting", l => { W.texting = l[0] || {}; publish(user); });
    on(q("dispatchTemplates"), "templates", l => { W.templates = l; publish(user); });
    on(q("dispatchSettings"), "dsettings", l => { W.dsettings = l; publish(user); });
    if (all) on(q("dispatchGroups"), "groups", groupsIn);
    else { const g = gather(m.groups.length, groupsIn); m.groups.forEach((gid, i) => on({ path: base.concat(["dispatchGroups", gid]), doc: true }, "groups", g(i))); }
    return stopAll;
  }
  /* the same plan as a list, for the checks: what one access asks for before its groups are known */
  SW.memberAsks = m => {
    const all = (m.groups || []).indexOf("*") >= 0;
    return ["dispatchDirectory/main", "texting/state", "dispatchTemplates", "dispatchSettings"].concat(all ? ["dispatchGroups"] : (m.groups || []).map(g => "dispatchGroups/" + g));
  };

  /* ---------- the owner's preview: the app as one dispatcher would see it (read only; nothing is saved) ----------
     The same filtering the database's rules do, on the owner's own copy: the dispatcher's groups only, no pay without the money switch,
     the tracker's drivers, stores and trucks as the money-free copy has them, no texting list */
  SW.previewView = (ws, m) => {
    if (!m) return ws;
    const all = (m.groups || []).indexOf("*") >= 0, can = p => (m.powers || []).indexOf(p) >= 0;
    const inG = gid => all || (m.groups || []).indexOf(gid) >= 0;
    const groups = (ws.groups || []).filter(g => inG(g.id));
    const crewIds = new Set([].concat(...groups.map(g => g.crew || [])));
    const pick = (o, keep) => { if (!o) return o; const out = {}; Object.keys(o).forEach(k => { if (keep(o[k], k)) out[k] = o[k]; }); return out; };
    const v = Object.assign({}, ws, {
      mode: "member", preview: true, member: { uid: SW.preview.uid, name: SW.preview.name, role: "dispatcher", groups: (m.groups || []).slice(), powers: (m.powers || []).slice(), company: ws.company },
      ownerName: "", textingNumber: "", hasTexting: false, textingOn: false, roster: null, routes: [],
      /* (v2) the texting helper's offers, send-now requests and texts stay the owner's, as in a dispatcher's own session */
      tdocs: { offers: null, sendNow: null, tell: null }, tfail: { offers: "denied", sendNow: "denied", tell: "denied" },
      textingMsgs: SW.textLimit ? { join: "Up to " + SW.textLimit(ws) + " msgs/day" } : {},
      drivers: (ws.drivers || []).filter(d => d.stage === "active" || d.stage === "hired").map(d => ({ id: d.id, name: d.name, phone: d.phone, stage: d.stage, storeId: d.storeId, truckId: d.truckId })),
      stores: (ws.stores || []).map(s => ({ id: s.id, retailer: s.retailer, num: s.num, city: s.city, state: s.state })),
      trucks: (ws.trucks || []).map(t => ({ id: t.id, unit: t.unit, config: t.config, configNote: t.configNote })),
      groups, dstores: pick(ws.dstores, d => d && inG(d.group)), pay: can("money") ? pick(ws.pay, (p, id) => inG(id)) : null,
      days: pick(ws.days, d => d && inG(d.gid)), live: pick(ws.live, d => d && inG(d.gid)), events: ws.events ? ws.events.filter(e => e && inG(e.gid)) : ws.events,
      people: all ? ws.people : pick(ws.people, (p, id) => crewIds.has(id)), threads: all ? ws.threads : pick(ws.threads, (p, id) => crewIds.has(id)),
      /* (an approver gets the trucks' readings of the last 8 days, without amounts, as the tracker's copy gives them) */
      byType: { driver: [], store: [], truck: [], route: [], setting: [], checkin: !can("approve") ? [] : ((ws.byType || {}).checkin || []).filter(c => c && c.kind !== "fuel" && c.truckId && +c.odo > 0 && String(c.day || "") >= ymdAt(SW.now() - 8 * 86400000))
        .map((c, i) => ({ id: "dirodo" + i, kind: "in", truckId: String(c.truckId), day: c.day, odo: Math.round(+c.odo), at: +c.at || 0, driverId: String(c.driverId || ""), via: c.via === "dispatch" ? "dispatch" : "" })) }, xfail: Object.assign({}, ws.xfail)
    });
    SW.EXTRA_COLLS.forEach(([coll, key]) => { const need = SW.MEMBER_COLLS[coll]; if (!need || !can(need)) { v[key] = null; v.xfail[key] = "denied"; } else v[key] = pick(ws[key], d => d && inG(d.gid)); });
    return v;
  };
  const republish = () => { if (lastWs) SW.set({ ws: SW.preview.on && lastWs.mode === "owner" ? SW.previewView(lastWs, SW.preview.member) : lastWs }); };

  /* ---------- the workspaces a person can open: their own, and each one they joined (from the notes in their own account) ---------- */
  function watchSpaces(user) {
    if (unspaces) { unspaces(); unspaces = null; }
    if (!adapter.listen) return;
    const teams = new Map();
    let notes = [];
    const emit = () => SW.set({ spaces: notes.map(n => { const t = teams.get(n.id); return { owner: n.id, company: String(n.company || ""), team: t ? t.team : undefined, ended: !!(t && t.ended) }; }) });
    const un = adapter.listen({ path: ["users", user.uid, "dispatchMember"] }, list => {
      notes = list.filter(n => n && n.id && n.id !== user.uid);
      const ids = new Set(notes.map(n => n.id));
      [...teams.keys()].forEach(k => { if (!ids.has(k)) { teams.get(k).un(); teams.delete(k); } });
      notes.forEach(n => {
        if (teams.has(n.id)) return;
        const t = { team: undefined, ended: false, un: () => {} };
        teams.set(n.id, t);
        t.un = adapter.listen({ path: ["users", n.id, "dispatchTeam", user.uid], doc: true }, l => { t.team = l[0] ? clean(l[0]) : null; t.ended = !l[0]; emit(); },
          err => { SW.fail("load a workspace", err); t.team = null; t.ended = true; emit(); });
      });
      emit();
    }, err => { SW.fail("load workspaces", err); SW.set({ spaces: [] }); });
    unspaces = () => { un(); teams.forEach(t => t.un()); teams.clear(); };
  }

  /* ---------- older days, when a page asks (Reliability: screens 39 and 40) ----------
     The listeners have the days from 8 days back on. SW.data.history(from) reads the days before that, from `from`: the owner's in one
     range; a dispatcher's per group, 30 days to a read, naming the group so the rules allow it. It says what's loaded (ws.hist:
     from, to, at, state "loading" | "ready" | "failed") and loads only the days it doesn't have yet */
  function history(from) {
    const u = SW.state.user; if (!u || !W.since) return Promise.resolve(null);
    const to = SW.addDays(W.since, -1);
    if (from > to) return Promise.resolve(W.hist);
    if (W.hist && W.hist.state === "loading") return W.hist.promise;
    /* (what an earlier read already brought: `got` is the first day it covers) */
    const have = W.hist && W.hist.got ? W.hist : null;
    if (have && have.got <= from) { if (have.state !== "ready") { Object.assign(have, { state: "ready", why: "" }); publish(u); } return Promise.resolve(have); }
    const end = have ? SW.addDays(have.got, -1) : to, base = ["users", W.owner || u.uid];
    const owner = W.mode !== "member", m = W.member || {}, all = owner || (m.groups || []).indexOf("*") >= 0;
    const asks = [];
    if (all) {
      asks.push({ path: base.concat(["dispatchEvents"]), where: [["day", ">=", from], ["day", "<=", end]], kind: "events" });
      if (owner) asks.push({ path: base.concat(["dispatchDays"]), where: [["day", ">=", from], ["day", "<=", end]], kind: "days" });
    } else {
      const span = []; for (let d = from; d <= end; d = SW.addDays(d, 1)) span.push(d);
      (m.groups || []).forEach(gid => chunks(span, 30).forEach(c => asks.push({ path: base.concat(["dispatchEvents"]), where: [["gid", "==", gid], ["day", "in", c]], kind: "events" })));
    }
    const state = { from, to, got: have ? have.got : "", at: have ? have.at : 0, state: "loading", events: have ? have.events : [], days: have ? have.days : [], why: "" };
    const p = Promise.all(asks.map(a => adapter.fetch(a).then(l => ({ kind: a.kind, l })))).then(res => {
      res.forEach(r => { state[r.kind] = merge(state[r.kind], r.l); });
      Object.assign(state, { state: "ready", got: from, at: SW.now() }); delete state.promise;
      if (W.hist === state) publish(u);
      return state;
    }, err => {
      SW.fail("load history", err);
      Object.assign(state, { state: "failed", why: why(err), from: state.got || from }); delete state.promise;
      if (W.hist === state) publish(u);
      throw err;
    });
    state.promise = p; W.hist = state; publish(u);
    return p;
  }

  /* one save of Dispatch's settings (see the adapter's commit), in the account being worked in. A preview never saves */
  function commit(writes, mark) {
    const u = SW.state.user;
    if (!u) return Promise.reject(Object.assign(new Error("signed out"), { code: "signed-out" }));
    if (SW.preview.on) { SW.toast("Preview: nothing is saved."); return Promise.reject(Object.assign(new Error("preview"), { code: "permission-denied", preview: true })); }
    const W0 = W;
    return adapter.commit(W.owner || u.uid, writes, mark, u.uid).then(r => {
      /* still the same workspace (not signed out or switched while it saved): what was saved shows now */
      if (W === W0 && SW.state.user === u) { pend(writes, mark, u.uid); publish(u); }
      return r;
    });
  }

  /* (v2) one save into documents the texting helper writes too (see the adapter's change), in the owner's account: what was saved
     shows at once. A preview never saves; a dispatcher's session can't (those documents stay the owner's until the rules say so).
     list: [{ path: ["textdays", id] | ["texting", "roster" | "offers" | "sendNow" | "tell"], fn }] */
  function change(list) {
    const u = SW.state.user;
    if (!u) return Promise.reject(Object.assign(new Error("signed out"), { code: "signed-out" }));
    if (SW.preview.on) { SW.toast("Preview: nothing is saved."); return Promise.reject(Object.assign(new Error("preview"), { code: "permission-denied", preview: true })); }
    if (W.mode === "member") return Promise.reject(Object.assign(new Error("owner only"), { code: "permission-denied" }));
    if (!adapter.change) return Promise.reject(Object.assign(new Error("Saving texts isn’t in this version of the app"), { code: "unsupported" }));
    const W0 = W;
    return adapter.change(W.owner || u.uid, list).then(res => {
      if (W === W0 && SW.state.user === u) {
        (res || []).forEach(r => { if (!r || !r.out) return; const key = r.path.join("/");
          W.tlocal[key] = { data: r.out.merge ? mergeDeep(r.before || {}, r.out.data) : r.out.data, base: stable(bareDoc(r.before)), at: Date.now() }; });
        publish(u);
      }
      return res;
    });
  }

  function open(user) {
    const c = chosenRaw();
    if (c.indexOf("m:") === 0 && c.length > 2 && c.slice(2) !== user.uid) watchMember(user, c.slice(2)); else watchWorkspace(user);
  }
  SW.data = {
    start() {
      adapter = SW.fixtureAdapter || liveAdapter();
      try { adapter.start(); }
      catch (e) { SW.fail("start", e); SW.set({ auth: "broken" }); return; }
      adapter.onAuth(user => {
        if (!user) { stop(); if (unspaces) { unspaces(); unspaces = null; } W = fresh(); lastWs = null; SW.preview.on = false; SW.set({ auth: "out", user: null, ws: null, spaces: null }); return; }
        const same = SW.state.user && SW.state.user.uid === user.uid;
        SW.set({ auth: "in", user });
        if (!same) { watchSpaces(user); open(user); }
      });
    },
    retry() { if (SW.state.user) open(SW.state.user); },
    commit,
    change,
    history,
    /* open another workspace ("own", or the owner's uid of one this person joined): the last one's state is cleared first */
    openSpace(which) {
      const u = SW.state.user; if (!u) return;
      SW.preview.on = false;
      if (SW.clearDrafts) SW.clearDrafts();
      SW.set({ gid: null });
      SW.choose(which === "own" ? true : "m:" + which);
      open(u);
    },
    /* the owner's preview of one dispatcher's view (people.js starts and ends it) */
    preview(on, who) {
      Object.assign(SW.preview, on ? { on: true, uid: who.uid || "", name: who.name || "", realName: (lastWs || {}).ownerName || (SW.state.user || {}).name || "", member: { groups: (who.groups || []).slice(), powers: (who.powers || []).slice() } }
        : { on: false, uid: "", name: "", realName: "", member: null });
      republish();
    },
    signIn: (email, pass) => adapter.signIn(email, pass),
    reset: email => adapter.reset(email),
    signOut: () => { try { localStorage.removeItem(chosenKey()); } catch (e) {} SW.preview.on = false; return adapter.signOut(); },
    canCreate: () => !!(adapter.canCreate && adapter.canCreate()),
    createAccount: (email, pass) => adapter.createAccount(email, pass),
    sendVerify: () => adapter.sendVerify(),
    reloadUser: () => adapter.reloadUser().then(u => { if (u) SW.set({ user: Object.assign({}, SW.state.user, u) }); return u; }),
    /* an invite, as the invited person reads it (the rules let only that email, confirmed, read it) */
    readInvite: (owner, code) => adapter.fetch({ path: ["users", owner, "dispatchInvites", code], doc: true }).then(l => l[0] || null),
    accept: (owner, code, team, note) => { const u = SW.state.user; return u ? adapter.accept(owner, code, u.uid, team, note) : Promise.reject(Object.assign(new Error("signed out"), { code: "signed-out" })); },
    forget: owner => { const u = SW.state.user; return u ? adapter.putNote(u.uid, owner, null) : Promise.resolve(); },
    /* (Inbox, Dec 20) a picture a driver texted, as the texting helper keeps it (users/{owner}/ckfiles/{fid}/parts, in pieces, like the
       tracker's check-in photos): one read, put back together into a picture. Read only; the owner's own account */
    picture: fid => {
      const ws = SW.state.ws || {}, owner = ws.owner || (SW.state.user || {}).uid || "";
      if (!owner || !adapter.fetch) return Promise.reject(Object.assign(new Error("no account"), { code: "unavailable" }));
      return adapter.fetch({ path: ["users", owner, "ckfiles", String(fid), "parts"] }).then(list => {
        if (!list.length) throw Object.assign(new Error("missing"), { code: "not-found" });
        list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
        return new Blob(list.map(p => (p.b && typeof p.b.toUint8Array === "function" ? p.b.toUint8Array() : p.b)), { type: "image/jpeg" });
      });
    }
  };

  /* ---------- (v2 Drivers, Dec 20) one driver's older texted days, for their history (picture 34) ----------
     The listeners have the texted days from 8 days back. SW.data.textDays(driverId, days) reads the ones asked for, one document each
     (textdays/{day}_{driverId}: no new database index), in the owner's account only (a dispatcher's rules don't allow textdays yet).
     Answers { "YYYY-MM-DD": the day's document or null }. */
  SW.data.textDays = (driverId, days) => {
    const u = SW.state.user;
    if (!u) return Promise.reject(Object.assign(new Error("signed out"), { code: "signed-out" }));
    if (W.mode === "member" || !adapter.fetch) return Promise.reject(Object.assign(new Error("owner only"), { code: "permission-denied" }));
    const base = ["users", W.owner || u.uid, "textdays"], list = (days || []).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d));
    return Promise.all(list.map(d => adapter.fetch({ path: base.concat([d + "_" + driverId]), doc: true }).then(l => [d, l[0] || null]))).then(pairs => {
      const out = {}; pairs.forEach(([d, doc]) => { out[d] = doc; }); return out;
    });
  };

  /* the workspace picked after signing in, remembered on this device for this account: "1" is their own, "m:<owner>" one they joined */
  const chosenKey = () => "sw.dispatch.ws." + ((SW.state.user || {}).uid || "");
  const chosenRaw = () => { try { return localStorage.getItem(chosenKey()) || ""; } catch (e) { return SW._chosen || ""; } };
  SW.chosen = () => !!chosenRaw();
  SW.chosenSpace = () => { const c = chosenRaw(); return c.indexOf("m:") === 0 ? c.slice(2) : c ? "own" : ""; };
  SW.choose = on => { const v = on === true ? "1" : typeof on === "string" && on ? on : ""; try { if (v) localStorage.setItem(chosenKey(), v); else localStorage.removeItem(chosenKey()); } catch (e) { SW._chosen = v; } };
})(window.SW);
