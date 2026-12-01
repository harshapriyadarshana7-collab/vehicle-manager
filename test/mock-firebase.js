/* ============================================================
   DEV/TEST ONLY — a tiny in-browser fake of the Firebase compat
   API (auth + firestore) used when the app is opened with
   ?mockfirebase=1 on localhost. "Cloud" data lives in
   localStorage, and each browser tab has its own signed-in user,
   so two tabs behave like two devices syncing in realtime.
   ============================================================ */
(function () {
  'use strict';
  const FS = 'mockfs', AU = 'mockauth', CUR = 'mockuser';
  const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
  const read = () => JSON.parse(localStorage.getItem(FS) || '{}');
  const write = (s) => localStorage.setItem(FS, JSON.stringify(s));
  const listeners = new Set();
  const notify = () => listeners.forEach((l) => l());
  window.addEventListener('storage', (e) => { if (e.key === FS) notify(); });
  const meta = { hasPendingWrites: false, fromCache: false };

  const docSnap = (path, data) => ({ id: path.split('/').pop(), exists: data !== undefined, data: () => clone(data), metadata: meta });

  function DocRef(path) { this.path = path; this.id = path.split('/').pop(); }
  DocRef.prototype.collection = function (n) { return new ColRef(this.path + '/' + n); };
  DocRef.prototype.get = async function () { return docSnap(this.path, read()[this.path]); };
  DocRef.prototype.set = async function (d) { const s = read(); s[this.path] = clone(d); write(s); notify(); };
  DocRef.prototype.delete = async function () { const s = read(); delete s[this.path]; write(s); notify(); };
  DocRef.prototype.onSnapshot = function (cb) {
    const f = () => cb(docSnap(this.path, read()[this.path]));
    listeners.add(f); setTimeout(f, 0);
    return () => listeners.delete(f);
  };

  function ColRef(path) { this.path = path; }
  ColRef.prototype.doc = function (id) { return new DocRef(this.path + '/' + id); };
  ColRef.prototype._snap = function () {
    const s = read(), pre = this.path + '/';
    const docs = Object.keys(s).filter((k) => k.startsWith(pre) && !k.slice(pre.length).includes('/')).sort().map((k) => docSnap(k, s[k]));
    return { docs, size: docs.length, empty: !docs.length, metadata: meta };
  };
  ColRef.prototype.get = async function () { return this._snap(); };
  ColRef.prototype.onSnapshot = function (cb) {
    const f = () => cb(this._snap());
    listeners.add(f); setTimeout(f, 0);
    return () => listeners.delete(f);
  };

  const db = {
    settings() {},
    async enablePersistence() {},
    collection: (n) => new ColRef(n),
    batch() {
      const ops = [];
      return {
        set(r, d) { ops.push(['s', r.path, d]); },
        delete(r) { ops.push(['d', r.path]); },
        async commit() {
          const s = read();
          ops.forEach(([t, p, d]) => { if (t === 's') s[p] = clone(d); else delete s[p]; });
          write(s); notify();
        },
      };
    },
  };

  /* ---- auth ---- */
  const users = () => JSON.parse(localStorage.getItem(AU) || '{}');
  const saveUsers = (u) => localStorage.setItem(AU, JSON.stringify(u));
  let current = null;
  try { current = JSON.parse(sessionStorage.getItem(CUR)); } catch (e) { current = null; }
  const cbs = new Set();
  const err = (code) => Object.assign(new Error(code), { code });
  function mkUser(u) {
    return {
      uid: u.uid, email: u.email, displayName: u.displayName,
      async updateProfile(p) {
        const all = users(); all[u.email].displayName = p.displayName; saveUsers(all);
        this.displayName = p.displayName;
        if (current && current.uid === u.uid) { current.displayName = p.displayName; sessionStorage.setItem(CUR, JSON.stringify(current)); }
      },
    };
  }
  function setCur(u) {
    current = u;
    if (u) sessionStorage.setItem(CUR, JSON.stringify(u)); else sessionStorage.removeItem(CUR);
    cbs.forEach((cb) => cb(u ? mkUser(u) : null));
  }
  const auth = {
    get currentUser() { return current ? mkUser(current) : null; },
    onAuthStateChanged(cb) { cbs.add(cb); setTimeout(() => cb(current ? mkUser(current) : null), 0); return () => cbs.delete(cb); },
    async createUserWithEmailAndPassword(email, pw) {
      email = email.toLowerCase();
      const all = users();
      if (all[email]) throw err('auth/email-already-in-use');
      if (pw.length < 6) throw err('auth/weak-password');
      const u = { uid: 'mock' + Math.random().toString(36).slice(2, 12), email, pw, displayName: null };
      all[email] = u; saveUsers(all); setCur(u);
      return { user: mkUser(u) };
    },
    async signInWithEmailAndPassword(email, pw) {
      const u = users()[email.toLowerCase()];
      if (!u || u.pw !== pw) throw err('auth/invalid-credential');
      setCur(u);
      return { user: mkUser(u) };
    },
    async signOut() { setCur(null); },
    async sendPasswordResetEmail(email) { if (!users()[email.toLowerCase()]) throw err('auth/user-not-found'); },
  };

  window.firebase = {
    apps: [],
    initializeApp() { this.apps.push({}); return {}; },
    app() { return {}; },
    auth: () => auth,
    firestore: () => db,
  };
})();
