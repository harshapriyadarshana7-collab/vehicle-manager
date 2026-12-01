/* ============================================================
   Cloud backend — Firebase Auth + Cloud Firestore
   Data layout (one tree per user, protected by firestore.rules):
     users/{uid}                     name, email, settings, alert state
     users/{uid}/vehicles/{id}
     users/{uid}/fuel/{id}
     users/{uid}/services/{id}
     users/{uid}/reminders/{id}
   The app keeps working on an in-memory copy; every Store.save()
   is diffed against the last known cloud state and only changed
   documents are written. Changes from other devices stream in
   through realtime listeners.
   ============================================================ */
(function () {
  'use strict';
  const SDK = '10.12.2';
  const COLLS = ['vehicles', 'fuel', 'services', 'reminders'];

  let auth = null, db = null;
  let uid = null, shadow = null, unsubs = [], inflight = 0;
  let status = 'idle', statusCbs = [];

  const cfg = () => window.FIREBASE_CONFIG || {};
  // Dev-only: ?mockfirebase=1 on localhost uses an in-browser fake Firebase for testing
  const isMock = () => /[?&]mockfirebase=1\b/.test(location.search) && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);

  function configured() {
    const c = cfg();
    return isMock() || !!(c.apiKey && c.projectId);
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(Object.assign(new Error('Could not load ' + src), { code: 'sdk/load-failed' }));
      document.head.appendChild(s);
    });
  }

  async function loadSDK() {
    if (window.firebase && window.firebase.firestore) return;
    if (isMock()) return loadScript('test/mock-firebase.js');
    const base = 'https://www.gstatic.com/firebasejs/' + SDK + '/';
    await loadScript(base + 'firebase-app-compat.js');
    await Promise.all([loadScript(base + 'firebase-auth-compat.js'), loadScript(base + 'firebase-firestore-compat.js')]);
  }

  /* ---------- helpers ---------- */
  function sortKeys(v) {
    if (Array.isArray(v)) return v.map(sortKeys);
    if (v && typeof v === 'object') {
      const o = {};
      Object.keys(v).sort().forEach((k) => { if (v[k] !== undefined) o[k] = sortKeys(v[k]); });
      return o;
    }
    return v;
  }
  const stable = (v) => JSON.stringify(sortKeys(v));
  const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const docsToItems = (snap) => snap.docs.map((d) => Object.assign({}, d.data(), { id: d.id })).sort(byId);
  const metaOf = (m) => ({ name: m.name || '', email: m.email || '', settings: m.settings || {}, notified: m.notified || {}, dismissed: m.dismissed || {} });
  const userDoc = (id) => db.collection('users').doc(id);

  function setStatus(s, detail) {
    status = s;
    statusCbs.forEach((cb) => cb(s, detail));
  }

  /* ---------- lifecycle ---------- */
  async function init() {
    await loadSDK();
    if (!firebase.apps.length) firebase.initializeApp(isMock() ? { apiKey: 'mock', projectId: 'mock' } : cfg());
    auth = firebase.auth();
    db = firebase.firestore();
    try { db.settings({ ignoreUndefinedProperties: true }); } catch (e) { /* already set */ }
    try { await db.enablePersistence({ synchronizeTabs: true }); } catch (e) { /* unsupported or already enabled */ }
    window.addEventListener('online', () => setStatus(inflight ? 'saving' : 'synced'));
    window.addEventListener('offline', () => setStatus('offline'));
    return new Promise((resolve) => {
      let done = false;
      const un = auth.onAuthStateChanged((u) => {
        if (done) return;
        done = true; resolve(u);
        setTimeout(() => un && un(), 0);
      });
    });
  }

  /** Called when the user is signed out elsewhere (other tab, revoked session) */
  function onSignedOut(cb) {
    auth.onAuthStateChanged((u) => { if (!u && uid) cb(); });
  }

  async function register(name, email, password) {
    const cred = await auth.createUserWithEmailAndPassword(email, password);
    await cred.user.updateProfile({ displayName: name });
    return cred.user;
  }

  async function login(email, password) {
    return (await auth.signInWithEmailAndPassword(email, password)).user;
  }

  async function logout() {
    detach();
    await auth.signOut();
  }

  function resetPassword(email) { return auth.sendPasswordResetEmail(email); }

  /* ---------- data ---------- */
  async function load(id) {
    detach();
    uid = id;
    const ref = userDoc(id);
    const [meta, ...colls] = await Promise.all([ref.get(), ...COLLS.map((c) => ref.collection(c).get())]);
    const data = {};
    shadow = { meta: null };
    COLLS.forEach((c, i) => {
      data[c] = docsToItems(colls[i]);
      shadow[c] = Object.fromEntries(data[c].map((x) => [x.id, stable(x)]));
    });
    if (meta.exists) {
      const m = meta.data();
      Object.assign(data, { settings: m.settings, notified: m.notified, dismissed: m.dismissed, profile: { name: m.name, email: m.email } });
      shadow.meta = stable(metaOf(m));
    }
    setStatus(navigator.onLine === false ? 'offline' : 'synced');
    return data;
  }

  /** Realtime listeners: cb(collectionName | 'meta', items | metaObject) */
  function listen(id, cb) {
    const ref = userDoc(id);
    COLLS.forEach((c) => {
      unsubs.push(ref.collection(c).onSnapshot((snap) => {
        if (snap.metadata && snap.metadata.hasPendingWrites) return; // echo of our own write
        const items = docsToItems(snap);
        if (!shadow) return;
        shadow[c] = Object.fromEntries(items.map((x) => [x.id, stable(x)]));
        cb(c, items);
      }, (err) => setStatus('error', err.message)));
    });
    unsubs.push(ref.onSnapshot((snap) => {
      if ((snap.metadata && snap.metadata.hasPendingWrites) || !snap.exists || !shadow) return;
      const m = snap.data();
      shadow.meta = stable(metaOf(m));
      cb('meta', m);
    }, (err) => setStatus('error', err.message)));
  }

  function detach() {
    unsubs.forEach((u) => { try { u(); } catch (e) { /* ignore */ } });
    unsubs = []; uid = null; shadow = null;
  }

  /** Write only what changed since the last known cloud state */
  function push(user, data) {
    if (!uid || !shadow || !db) return;
    const ref = userDoc(uid);
    const ops = [];
    COLLS.forEach((c) => {
      const cur = {};
      (data[c] || []).forEach((x) => { cur[x.id] = stable(x); });
      Object.keys(cur).forEach((id) => { if (shadow[c][id] !== cur[id]) ops.push(['set', ref.collection(c).doc(id), JSON.parse(cur[id])]); });
      Object.keys(shadow[c]).forEach((id) => { if (!(id in cur)) ops.push(['del', ref.collection(c).doc(id)]); });
      shadow[c] = cur;
    });
    const meta = stable(metaOf({ name: user.name, email: user.email, settings: data.settings, notified: data.notified, dismissed: data.dismissed }));
    if (meta !== shadow.meta) { ops.push(['set', ref, JSON.parse(meta)]); shadow.meta = meta; }
    if (!ops.length) return;

    inflight++;
    setStatus(navigator.onLine === false ? 'offline' : 'saving');
    const commits = [];
    for (let i = 0; i < ops.length; i += 450) {
      const b = db.batch();
      ops.slice(i, i + 450).forEach(([t, r, d]) => (t === 'set' ? b.set(r, d) : b.delete(r)));
      commits.push(b.commit());
    }
    Promise.all(commits)
      .then(() => { if (--inflight === 0) setStatus('synced'); })
      .catch((e) => { inflight = Math.max(0, inflight - 1); setStatus('error', e.message); });
  }

  /* ---------- friendly errors ---------- */
  function friendly(err) {
    const code = (err && err.code) || '';
    const map = {
      'auth/email-already-in-use': 'An account with this email already exists. Try signing in.',
      'auth/invalid-email': 'That email address doesn\'t look right.',
      'auth/weak-password': 'Password must be at least 6 characters.',
      'auth/user-not-found': 'No account found for this email.',
      'auth/wrong-password': 'Incorrect password.',
      'auth/invalid-credential': 'Email or password is incorrect.',
      'auth/invalid-login-credentials': 'Email or password is incorrect.',
      'auth/too-many-requests': 'Too many attempts. Please wait a minute and try again.',
      'auth/network-request-failed': 'No internet connection. Check your network and try again.',
      'auth/operation-not-allowed': 'Email/password sign-in is not enabled in your Firebase project (Authentication → Sign-in method).',
      'auth/configuration-not-found': 'Firebase Authentication is not set up yet (Authentication → Get started).',
      'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'The Firebase API key in js/firebase-config.js is not valid.',
      'auth/unauthorized-domain': 'This website address is not authorised in Firebase (Authentication → Settings → Authorised domains).',
      'permission-denied': 'The cloud database refused access — publish firestore.rules in the Firebase console.',
      'sdk/load-failed': 'Could not reach Firebase. Check your internet connection.',
    };
    return map[code] || (err && err.message) || 'Something went wrong.';
  }

  window.Cloud = {
    configured, init, onSignedOut, register, login, logout, resetPassword,
    load, listen, detach, push, friendly, stable,
    onStatus(cb) { statusCbs.push(cb); cb(status); },
    status: () => status,
  };
})();
