/* ============================================================
   Vehicle Manager — storage, auth, utilities & calculations
   All data is kept in the browser (localStorage), per user.
   ============================================================ */
(function () {
  'use strict';

  const USERS_KEY = 'vm:users';
  const SESSION_KEY = 'vm:session';
  const dataKey = (uid) => 'vm:data:' + uid;

  /* ---------------- utils ---------------- */
  const U = {
    uid() {
      return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    },
    esc(s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    },
    pad(n) { return String(n).padStart(2, '0'); },
    toISO(d) { return d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate()); },
    today() { return U.toISO(new Date()); },
    parse(iso) {
      if (!iso) return null;
      const [y, m, d] = iso.split('-').map(Number);
      return new Date(y, m - 1, d);
    },
    addDays(iso, n) { const d = U.parse(iso); d.setDate(d.getDate() + n); return U.toISO(d); },
    addMonths(iso, n) { const d = U.parse(iso); d.setMonth(d.getMonth() + n); return U.toISO(d); },
    daysUntil(iso) {
      if (!iso) return null;
      const t = new Date(); t.setHours(0, 0, 0, 0);
      return Math.round((U.parse(iso) - t) / 86400000);
    },
    fmtDate(iso, opts) {
      if (!iso) return '—';
      return U.parse(iso).toLocaleDateString(undefined, opts || { day: 'numeric', month: 'short', year: 'numeric' });
    },
    shortDate(iso) { return U.fmtDate(iso, { day: 'numeric', month: 'short' }); },
    monthKey(iso) { return iso.slice(0, 7); },
    monthLabel(key) {
      const [y, m] = key.split('-').map(Number);
      return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
    },
    num(n, dp) {
      if (n == null || isNaN(n)) return '—';
      return Number(n).toLocaleString(undefined, { minimumFractionDigits: dp || 0, maximumFractionDigits: dp || 0 });
    },
    money(n, dp) {
      const cur = (Store.data && Store.data.settings.currency) || 'Rs.';
      return cur + ' ' + U.num(n, dp == null ? 0 : dp);
    },
    relDays(n) {
      if (n == null) return '—';
      if (n === 0) return 'today';
      if (n === 1) return 'tomorrow';
      if (n === -1) return 'yesterday';
      return n > 0 ? 'in ' + n + ' days' : Math.abs(n) + ' days ago';
    },
    debounce(fn, ms) {
      let t; return function (...a) { clearTimeout(t); t = setTimeout(() => fn.apply(this, a), ms); };
    },
    sum(arr, f) { return arr.reduce((s, x) => s + (f ? f(x) : x), 0); },
  };

  /* ---------------- password hashing ---------------- */
  async function hashPassword(password, salt) {
    const input = salt + '::' + password;
    if (window.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    // Fallback (non-secure context): simple FNV-1a based hash, repeated
    let h = 0x811c9dc5, out = '';
    for (let r = 0; r < 8; r++) {
      for (let i = 0; i < input.length; i++) { h ^= input.charCodeAt(i) + r; h = Math.imul(h, 16777619) >>> 0; }
      out += h.toString(16).padStart(8, '0');
    }
    return out;
  }

  function defaultData() {
    return {
      vehicles: [],
      fuel: [],
      services: [],
      reminders: [],
      settings: { currency: 'Rs.', sound: true, leadDays: 7, theme: 'light', volume: 0.6 },
      notified: {},   // alertKey -> date sound last played
      dismissed: {},  // alertKey -> date dismissed (hidden for the day)
    };
  }

  /* ---------------- store ---------------- */
  const Store = {
    user: null,
    data: null,
    mode: 'local',          // 'local' (this browser) or 'cloud' (Firebase)
    onRemoteChange: null,   // set by the app: called when another device changed data

    /** Boot: resolves true when a signed-in session was restored */
    async init() {
      if (window.Cloud && Cloud.configured()) {
        Store.mode = 'cloud';
        const u = await Cloud.init();
        if (!u) return false;
        await Store.attachCloud(u);
        return true;
      }
      return Store.restore();
    },

    async attachCloud(u) {
      Store.user = { id: u.uid, name: u.displayName || (u.email || '').split('@')[0], email: u.email };
      const remote = await Cloud.load(u.uid);
      if (remote.profile && remote.profile.name) Store.user.name = remote.profile.name;
      delete remote.profile;
      Store.data = Store.normalize(remote);
      Cloud.listen(u.uid, Store.applyRemote);
    },

    /** Merge a change that arrived from the cloud (another device / tab) */
    applyRemote(kind, payload) {
      if (!Store.data) return;
      if (kind === 'meta') {
        const next = { settings: Object.assign(defaultData().settings, payload.settings || {}), notified: payload.notified || {}, dismissed: payload.dismissed || {} };
        const cur = { settings: Store.data.settings, notified: Store.data.notified, dismissed: Store.data.dismissed };
        if (Cloud.stable(next) === Cloud.stable(cur)) return;
        Object.assign(Store.data, next);
        if (payload.name) Store.user.name = payload.name;
      } else {
        const sorted = Store.data[kind].slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
        if (Cloud.stable(sorted) === Cloud.stable(payload)) return;
        Store.data[kind] = payload;
      }
      if (Store.onRemoteChange) Store.onRemoteChange(kind);
    },

    normalize(d) {
      const def = defaultData();
      d = Object.assign(def, d || {});
      d.settings = Object.assign(defaultData().settings, d.settings || {});
      ['vehicles', 'fuel', 'services', 'reminders'].forEach((k) => { if (!Array.isArray(d[k])) d[k] = []; });
      d.notified = d.notified || {}; d.dismissed = d.dismissed || {};
      return d;
    },

    /** Data saved by the local (pre-cloud) version for an email, if any */
    localDataFor(email) {
      const u = Store.users().find((x) => x.email === String(email || '').toLowerCase());
      if (!u) return null;
      try {
        const d = JSON.parse(localStorage.getItem(dataKey(u.id)));
        return d && Array.isArray(d.vehicles) && d.vehicles.length ? d : null;
      } catch (e) { return null; }
    },

    async resetPassword(email) {
      if (Store.mode !== 'cloud') throw new Error('Password reset needs cloud mode.');
      try { await Cloud.resetPassword(email.trim().toLowerCase()); } catch (e) { throw new Error(Cloud.friendly(e)); }
    },

    users() {
      try { return JSON.parse(localStorage.getItem(USERS_KEY)) || []; } catch (e) { return []; }
    },
    saveUsers(list) { localStorage.setItem(USERS_KEY, JSON.stringify(list)); },

    async register(name, email, password) {
      email = email.trim().toLowerCase();
      if (Store.mode === 'cloud') {
        if (password.length < 6) throw new Error('Password must be at least 6 characters.');
        try {
          const u = await Cloud.register(name.trim(), email, password);
          await Store.attachCloud(Object.assign({}, { uid: u.uid, email: u.email, displayName: name.trim() }));
          Store.user.name = name.trim();
          Store.save(); // creates the profile document
          return Store.user;
        } catch (e) { throw new Error(Cloud.friendly(e)); }
      }
      const users = Store.users();
      if (users.some((u) => u.email === email)) throw new Error('An account with this email already exists.');
      if (password.length < 6) throw new Error('Password must be at least 6 characters.');
      const salt = U.uid() + U.uid();
      const user = { id: U.uid(), name: name.trim(), email, salt, hash: await hashPassword(password, salt), createdAt: U.today() };
      users.push(user);
      Store.saveUsers(users);
      Store.startSession(user);
      return user;
    },

    async login(email, password) {
      email = email.trim().toLowerCase();
      if (Store.mode === 'cloud') {
        try {
          const u = await Cloud.login(email, password);
          await Store.attachCloud(u);
          return Store.user;
        } catch (e) { throw new Error(Cloud.friendly(e)); }
      }
      const user = Store.users().find((u) => u.email === email);
      if (!user) throw new Error('No account found for this email.');
      const h = await hashPassword(password, user.salt);
      if (h !== user.hash) throw new Error('Incorrect password.');
      Store.startSession(user);
      return user;
    },

    startSession(user) {
      localStorage.setItem(SESSION_KEY, user.id);
      Store.user = { id: user.id, name: user.name, email: user.email };
      Store.load();
    },

    restore() {
      const id = localStorage.getItem(SESSION_KEY);
      if (!id) return false;
      const user = Store.users().find((u) => u.id === id);
      if (!user) return false;
      Store.user = { id: user.id, name: user.name, email: user.email };
      Store.load();
      return true;
    },

    async logout() {
      const wasCloud = Store.mode === 'cloud';
      Store.user = null; Store.data = null;
      if (wasCloud) { try { await Cloud.logout(); } catch (e) { /* ignore */ } }
      else localStorage.removeItem(SESSION_KEY);
    },

    load() {
      let d;
      try { d = JSON.parse(localStorage.getItem(dataKey(Store.user.id))); } catch (e) { d = null; }
      Store.data = Store.normalize(d);
    },

    save() {
      if (!Store.user || !Store.data) return;
      // alert bookkeeping only matters for today — keep it small
      const today = U.today();
      ['notified', 'dismissed'].forEach((k) => {
        const o = Store.data[k] || {};
        Object.keys(o).forEach((key) => { if (o[key] !== today) delete o[key]; });
      });
      if (Store.mode === 'cloud') { Cloud.push(Store.user, Store.data); return; }
      try {
        localStorage.setItem(dataKey(Store.user.id), JSON.stringify(Store.data));
      } catch (e) {
        alert('Storage is full. Try using smaller vehicle photos.');
      }
    },

    /* --- CRUD helpers --- */
    vehicle(id) { return Store.data.vehicles.find((v) => v.id === id); },
    upsert(coll, item) {
      const list = Store.data[coll];
      const i = list.findIndex((x) => x.id === item.id);
      let id = item.id;
      if (i >= 0) list[i] = Object.assign(list[i], item);
      else { id = id || U.uid(); list.push(Object.assign({}, item, { id })); }
      Store.save();
      return id;
    },
    remove(coll, id) {
      Store.data[coll] = Store.data[coll].filter((x) => x.id !== id);
      if (coll === 'vehicles') {
        ['fuel', 'services', 'reminders'].forEach((c) => {
          Store.data[c] = Store.data[c].filter((x) => x.vehicleId !== id);
        });
      }
      Store.save();
    },
    fuelFor(vid) {
      return Store.data.fuel.filter((f) => !vid || f.vehicleId === vid)
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.odometer || 0) - (b.odometer || 0)));
    },
    servicesFor(vid) {
      return Store.data.services.filter((s) => !vid || s.vehicleId === vid).sort((a, b) => (a.date < b.date ? 1 : -1));
    },
  };

  /* ---------------- calculations ---------------- */
  const Calc = {
    /** Efficiency between consecutive full-tank fill-ups (km per litre). */
    efficiency(vid) {
      const logs = Store.fuelFor(vid).filter((f) => f.odometer > 0).sort((a, b) => a.odometer - b.odometer);
      const out = [];
      let lastFull = null, litersSince = 0;
      for (const f of logs) {
        if (lastFull) litersSince += Number(f.liters) || 0;
        if (f.fullTank !== false) {
          if (lastFull && litersSince > 0) {
            const dist = f.odometer - lastFull.odometer;
            if (dist > 0) out.push({ date: f.date, kmpl: dist / litersSince, distance: dist, liters: litersSince, id: f.id });
          }
          lastFull = f; litersSince = 0;
        }
      }
      return out;
    },

    avgEfficiency(vid) {
      const e = Calc.efficiency(vid);
      if (!e.length) return null;
      return U.sum(e, (x) => x.distance) / U.sum(e, (x) => x.liters);
    },

    currentOdometer(v) {
      const fuelOdo = Math.max(0, ...Store.fuelFor(v.id).map((f) => Number(f.odometer) || 0));
      const svcOdo = Math.max(0, ...Store.servicesFor(v.id).map((s) => Number(s.odometer) || 0));
      return Math.max(Number(v.odometer) || 0, fuelOdo, svcOdo);
    },

    /** Totals over all time / a period */
    spend(vid, fromISO) {
      const f = Store.fuelFor(vid).filter((x) => !fromISO || x.date >= fromISO);
      const s = Store.servicesFor(vid).filter((x) => !fromISO || x.date >= fromISO);
      const fuel = U.sum(f, (x) => Number(x.total) || 0);
      const service = U.sum(s, (x) => Number(x.cost) || 0);
      return { fuel, service, total: fuel + service, liters: U.sum(f, (x) => Number(x.liters) || 0) };
    },

    /** Daily series for the last `days` days */
    daily(vid, days) {
      const start = U.addDays(U.today(), -(days - 1));
      const map = {};
      for (let i = 0; i < days; i++) map[U.addDays(start, i)] = { liters: 0, cost: 0 };
      Store.fuelFor(vid).forEach((f) => {
        if (map[f.date]) { map[f.date].liters += Number(f.liters) || 0; map[f.date].cost += Number(f.total) || 0; }
      });
      return Object.keys(map).map((d) => ({ date: d, liters: map[d].liters, cost: map[d].cost }));
    },

    /** Monthly series for the last n months */
    monthly(vid, n) {
      const now = new Date();
      const keys = [];
      for (let i = n - 1; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        keys.push(d.getFullYear() + '-' + U.pad(d.getMonth() + 1));
      }
      const res = keys.map((k) => ({ key: k, fuel: 0, service: 0, liters: 0, distance: 0 }));
      const idx = Object.fromEntries(keys.map((k, i) => [k, i]));
      Store.fuelFor(vid).forEach((f) => {
        const i = idx[U.monthKey(f.date)];
        if (i != null) { res[i].fuel += Number(f.total) || 0; res[i].liters += Number(f.liters) || 0; }
      });
      Store.servicesFor(vid).forEach((s) => {
        const i = idx[U.monthKey(s.date)];
        if (i != null) res[i].service += Number(s.cost) || 0;
      });
      Calc.efficiency(vid).forEach((e) => {
        const i = idx[U.monthKey(e.date)];
        if (i != null) res[i].distance += e.distance;
      });
      return res;
    },

    /** Status for a document expiry date */
    docStatus(iso, lead) {
      const n = U.daysUntil(iso);
      if (n == null) return { key: 'none', label: 'Not set', days: null };
      if (n < 0) return { key: 'overdue', label: 'Expired', days: n };
      if (n <= lead) return { key: 'due', label: 'Due soon', days: n };
      if (n <= 30) return { key: 'soon', label: 'Upcoming', days: n };
      return { key: 'ok', label: 'Valid', days: n };
    },

    /** Service due info */
    serviceDue(v) {
      const last = Store.servicesFor(v.id)[0];
      const interval = Number(v.serviceIntervalKm) || 5000;
      const odo = Calc.currentOdometer(v);
      const baseKm = last ? Number(last.odometer) || 0 : Number(v.lastServiceKm) || 0;
      const nextKm = last && last.nextDueKm ? Number(last.nextDueKm) : (baseKm ? baseKm + interval : null);
      const nextDate = last && last.nextDueDate ? last.nextDueDate : null;
      return {
        nextKm, nextDate, odo,
        kmLeft: nextKm ? nextKm - odo : null,
        daysLeft: nextDate ? U.daysUntil(nextDate) : null,
        last,
      };
    },

    /** Vehicle health score 0-100 (documents, service, efficiency trend) */
    health(v) {
      const lead = Store.data.settings.leadDays;
      let score = 100; const notes = [];
      [['insuranceExpiry', 'Insurance', 30], ['licenseExpiry', 'Revenue licence', 30], ['pucExpiry', 'Emission test', 15]].forEach(([k, label, w]) => {
        const s = Calc.docStatus(v[k], lead);
        if (s.key === 'overdue') { score -= w; notes.push(label + ' expired'); }
        else if (s.key === 'due') { score -= w / 2; notes.push(label + ' due ' + U.relDays(s.days)); }
        else if (s.key === 'none') { score -= w / 4; }
      });
      const sd = Calc.serviceDue(v);
      if (sd.kmLeft != null && sd.kmLeft < 0) { score -= 15; notes.push('Service overdue by ' + U.num(-sd.kmLeft) + ' km'); }
      else if (sd.kmLeft != null && sd.kmLeft < 500) { score -= 7; notes.push('Service due in ' + U.num(sd.kmLeft) + ' km'); }
      const eff = Calc.efficiency(v.id);
      if (eff.length >= 4) {
        const half = Math.floor(eff.length / 2);
        const a = U.sum(eff.slice(0, half), (x) => x.kmpl) / half;
        const b = U.sum(eff.slice(half), (x) => x.kmpl) / (eff.length - half);
        if (b < a * 0.9) { score -= 10; notes.push('Fuel efficiency dropping'); }
      }
      return { score: Math.max(0, Math.round(score)), notes };
    },
  };

  /* ---------------- alerts engine ---------------- */
  const Alerts = {
    compute() {
      const d = Store.data; if (!d) return [];
      const lead = Number(d.settings.leadDays) || 7;
      const out = [];
      const push = (a) => {
        a.severity = a.days < 0 ? 'overdue' : a.days <= 2 ? 'urgent' : 'due';
        a.key = a.kind + ':' + a.vehicleId + ':' + (a.refId || '') + ':' + a.due;
        out.push(a);
      };
      d.vehicles.forEach((v) => {
        const docs = [
          ['insurance', 'insuranceExpiry', 'Insurance renewal', '🛡️'],
          ['license', 'licenseExpiry', 'Revenue licence renewal', '📄'],
          ['puc', 'pucExpiry', 'Emission test (PUC)', '🌿'],
        ];
        docs.forEach(([kind, field, title, icon]) => {
          const n = U.daysUntil(v[field]);
          if (n != null && n <= lead) push({ kind, vehicleId: v.id, title, icon, due: v[field], days: n });
        });
        const sd = Calc.serviceDue(v);
        if (sd.daysLeft != null && sd.daysLeft <= lead) {
          push({ kind: 'service', vehicleId: v.id, title: 'Scheduled service', icon: '🔧', due: sd.nextDate, days: sd.daysLeft });
        } else if (sd.kmLeft != null && sd.kmLeft <= 500) {
          push({ kind: 'service', vehicleId: v.id, title: 'Service due — ' + (sd.kmLeft < 0 ? U.num(-sd.kmLeft) + ' km overdue' : U.num(sd.kmLeft) + ' km left'), icon: '🔧', due: 'km' + sd.nextKm, days: sd.kmLeft < 0 ? -1 : 1 });
        }
      });
      d.reminders.filter((r) => !r.done).forEach((r) => {
        const n = U.daysUntil(r.date);
        const lr = r.leadDays != null ? Number(r.leadDays) : lead;
        if (n != null && n <= lr) push({ kind: 'custom', vehicleId: r.vehicleId || '', refId: r.id, title: r.title, icon: '🔔', due: r.date, days: n });
      });
      return out.sort((a, b) => a.days - b.days);
    },
    active() {
      const today = U.today();
      return Alerts.compute().filter((a) => Store.data.dismissed[a.key] !== today);
    },
  };

  window.U = U;
  window.Store = Store;
  window.Calc = Calc;
  window.Alerts = Alerts;
})();
