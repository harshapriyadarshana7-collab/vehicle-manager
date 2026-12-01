/* ============================================================
   Vehicle Manager — app (router, views, forms, alerts)
   ============================================================ */
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = U.esc;

  const TYPES = ['Car', 'SUV', 'Van', 'Motorcycle', 'Three-wheeler', 'Truck', 'Bus'];
  const FUELS = ['Petrol', 'Diesel', 'Hybrid', 'Electric', 'CNG/LPG'];
  const SVC_TYPES = ['Full service', 'Oil change', 'Tyres', 'Brakes', 'Battery', 'Repair', 'Wash / Detailing', 'Other'];
  const EMOJI = { Car: '🚗', SUV: '🚙', Van: '🚐', Motorcycle: '🏍️', 'Three-wheeler': '🛺', Truck: '🚚', Bus: '🚌' };
  const KIND_LABEL = { insurance: 'Insurance', license: 'Revenue licence', puc: 'Emission test', service: 'Service', custom: 'Reminder' };

  /* ================= small UI helpers ================= */
  function toast(msg, kind, ms) {
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.innerHTML = msg;
    $('#toasts').appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = '.3s'; setTimeout(() => el.remove(), 300); }, ms || 3200);
  }

  function modal(opts) {
    const root = $('#modalRoot');
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal ${opts.size || ''}" role="dialog" aria-modal="true">
      ${opts.raw ? opts.body : `
      <div class="modal-head"><h2>${opts.title}</h2><button class="icon-btn" data-close aria-label="Close">✕</button></div>
      <div class="modal-body">${opts.body}</div>
      ${opts.foot !== false ? `<div class="modal-foot">${opts.foot || `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-ok>${opts.okText || 'Save'}</button>`}</div>` : ''}`}
    </div>`;
    root.appendChild(back);
    const close = () => { back.remove(); document.removeEventListener('keydown', onKey); if (opts.onClose) opts.onClose(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
    $$('[data-close]', back).forEach((b) => b.addEventListener('click', close));
    const ok = $('[data-ok]', back);
    if (ok && opts.onOk) ok.addEventListener('click', () => { if (opts.onOk(back) !== false) close(); });
    if (opts.onOpen) opts.onOpen(back, close);
    const first = $('input:not([type=hidden]):not([type=checkbox]), select', back);
    if (first && !opts.noFocus) setTimeout(() => first.focus(), 50);
    return { el: back, close };
  }

  function confirmBox(text, onYes, okText) {
    modal({ title: 'Are you sure?', size: 'sm', body: `<p>${text}</p>`, okText: okText || 'Delete',
      onOpen: (el) => $('[data-ok]', el).classList.add('btn-danger'), onOk: () => { onYes(); } });
  }

  function formObj(form) {
    const o = {};
    new FormData(form).forEach((v, k) => { o[k] = typeof v === 'string' ? v.trim() : v; });
    $$('input[type=checkbox]', form).forEach((c) => { o[c.name] = c.checked; });
    return o;
  }

  function vehicleOptions(sel, allowNone) {
    return (allowNone ? `<option value="">${allowNone}</option>` : '') +
      Store.data.vehicles.map((v) => `<option value="${v.id}" ${v.id === sel ? 'selected' : ''}>${esc(v.name)} · ${esc(v.regNo || '')}</option>`).join('');
  }

  function vColor(v, i) {
    if (v.color) return v.color;
    const p = Charts.palette();
    return p[(i == null ? Store.data.vehicles.indexOf(v) : i) % p.length];
  }

  function photoHTML(v, cls) {
    const em = EMOJI[v.type] || '🚗';
    if (v.photo) return `<img class="${cls || ''}" src="${esc(v.photo)}" alt="${esc(v.name)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.outerHTML='<div class=&quot;ph&quot;>${em}</div>'">`;
    return `<div class="ph">${em}</div>`;
  }

  function statusPill(st, short) {
    if (st.key === 'none') return `<span class="pill none">Not set</span>`;
    const txt = st.days < 0 ? `Expired ${Math.abs(st.days)}d ago` : st.days === 0 ? 'Expires today' : short ? `${st.days}d left` : `${st.label} · ${st.days}d`;
    return `<span class="pill ${st.key}">${txt}</span>`;
  }

  function ringHTML(score, lg) {
    const c = score >= 80 ? 'var(--ok)' : score >= 55 ? 'var(--warn)' : 'var(--bad)';
    return `<div class="ring ${lg ? 'lg' : ''}" style="--p:${score};--c:${c}" title="Vehicle health score"><span>${score}</span></div>`;
  }

  function empty(icon, title, text, btn) {
    return `<div class="empty"><div class="big">${icon}</div><h3>${title}</h3><p>${text}</p>${btn || ''}</div>`;
  }

  /* ================= AUTH ================= */
  function showAuth() {
    $('#auth').classList.remove('hidden');
    $('#app').classList.add('hidden');
  }

  function bindAuth() {
    $$('[data-auth-tab]').forEach((t) => t.addEventListener('click', () => {
      $$('[data-auth-tab]').forEach((x) => x.classList.toggle('active', x === t));
      $('#loginForm').classList.toggle('hidden', t.dataset.authTab !== 'login');
      $('#registerForm').classList.toggle('hidden', t.dataset.authTab !== 'register');
    }));
    const showErr = (form, e) => { $('.form-ok', form) && ($('.form-ok', form).hidden = true); const el = $('.form-error', form); el.textContent = e.message; el.hidden = false; };
    const busy = (form, on, text) => {
      const b = $('button[type=submit]', form);
      if (on) { b.dataset.label = b.textContent; b.innerHTML = '<span class="spinner"></span> ' + text; b.disabled = true; $('.form-error', form).hidden = true; }
      else { b.textContent = b.dataset.label || b.textContent; b.disabled = false; }
    };
    $('#loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.target, f = formObj(form);
      busy(form, true, 'Signing in…');
      try { await Store.login(f.email, f.password); form.reset(); enterApp(true); }
      catch (err) { showErr(form, err); }
      finally { busy(form, false); }
    });
    $('#registerForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.target, f = formObj(form);
      busy(form, true, 'Creating account…');
      try {
        await Store.register(f.name, f.email, f.password);
        if (f.demo) Demo.seed();
        form.reset();
        enterApp(true);
        toast('🎉 Welcome, ' + esc(Store.user.name.split(' ')[0]) + '!', 'ok');
      } catch (err) { showErr(form, err); }
      finally { busy(form, false); }
    });
    $('#forgotBtn').addEventListener('click', async () => {
      const form = $('#loginForm');
      const email = form.email.value.trim();
      if (!email) { showErr(form, new Error('Type your email above first, then tap "Forgot password?".')); return; }
      try {
        await Store.resetPassword(email);
        $('.form-error', form).hidden = true;
        const ok = $('.form-ok', form); ok.textContent = '📧 Password reset link sent to ' + email + '. Check your inbox.'; ok.hidden = false;
      } catch (err) { showErr(form, err); }
    });
  }

  function setAuthMode() {
    const cloud = Store.mode === 'cloud';
    $('#forgotBtn').classList.toggle('hidden', !cloud);
    $('#registerSub').textContent = cloud ? 'Takes 10 seconds. Your garage syncs across all your devices.' : 'Takes 10 seconds. Your data stays on this device.';
    $('#modeNote').innerHTML = cloud ? '☁️ Cloud sync on — sign in on any device to see your garage.' : '💾 Local mode — data is saved in this browser only. Add your Firebase config (js/firebase-config.js) to sync across devices.';
  }

  /* ---------- cloud sync UI ---------- */
  const SYNC_LABEL = {
    local: ['💾', 'Saved on this device'], idle: ['☁️', 'Cloud'], synced: ['☁️', 'Synced to cloud'],
    saving: ['⏳', 'Saving…'], offline: ['📴', 'Offline — will sync later'], error: ['⚠️', 'Sync problem'],
  };
  function showSync(state, detail) {
    const chip = $('#syncChip'); if (!chip) return;
    const s = Store.mode === 'cloud' ? state : 'local';
    const [i, t] = SYNC_LABEL[s] || SYNC_LABEL.idle;
    chip.className = 'sync ' + s;
    chip.innerHTML = `<span>${i}</span><span>${t}</span>`;
    chip.title = s === 'local' ? 'Add Firebase config in js/firebase-config.js to sync across devices' : (detail || '');
    if (s === 'error' && detail) toast('⚠️ Cloud sync: ' + esc(Cloud.friendly({ code: /permission/i.test(detail) ? 'permission-denied' : '', message: detail })), 'bad', 6000);
  }

  // re-render when another device changes data (waits while a form is open)
  const onRemote = U.debounce(function again() {
    if (!Store.user) return;
    if ($('.modal-back')) { setTimeout(again, 1000); return; }
    applyTheme(); updateSoundBtn(); rerender(); runAlertCheck(false);
  }, 300);

  function offerLocalImport() {
    if (Store.mode !== 'cloud' || Store.data.vehicles.length) return;
    const local = Store.localDataFor(Store.user.email);
    if (!local) return;
    modal({
      title: '☁️ Move your garage to the cloud?', size: 'sm', okText: 'Upload to cloud',
      body: `<p>We found <b>${local.vehicles.length} vehicle${local.vehicles.length > 1 ? 's' : ''}</b>, ${(local.fuel || []).length} fill-ups and ${(local.services || []).length} service records saved in this browser from before cloud sync.</p>
        <p class="muted small">Upload them to your account so they appear on all your devices. The copy in this browser is left untouched.</p>`,
      onOk() {
        ['vehicles', 'fuel', 'services', 'reminders'].forEach((k) => { Store.data[k] = (local[k] || []).map((x) => Object.assign({}, x)); });
        Store.data.settings = Object.assign({}, Store.data.settings, local.settings || {});
        Store.save(); applyTheme(); rerender();
        toast('☁️ ' + local.vehicles.length + ' vehicle(s) uploaded to the cloud', 'ok');
        runAlertCheck(true);
      },
    });
  }

  /* ================= SHELL ================= */
  let alertTimer = null;

  function enterApp(fromLogin) {
    $('#auth').classList.add('hidden');
    $('#app').classList.remove('hidden');
    applyTheme();
    const u = Store.user;
    $('#meName').textContent = u.name;
    $('#meMail').textContent = u.email;
    $('#avatar').textContent = u.name.split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase();
    updateSoundBtn();
    Store.onRemoteChange = onRemote;
    showSync(Store.mode === 'cloud' ? Cloud.status() : 'local');
    if (!location.hash || location.hash === '#/') location.hash = '#/dashboard'; else route();
    offerLocalImport();
    autoFetchPhotos();
    clearInterval(alertTimer);
    setTimeout(() => runAlertCheck(fromLogin), 600);
    alertTimer = setInterval(() => runAlertCheck(false), 60 * 1000);
  }

  function signOutUI(remote) {
    clearInterval(alertTimer); Charts.destroyAll();
    if (!remote) Store.logout(); else { Store.user = null; Store.data = null; }
    viewFuel.state = null; viewService.state = null;
    $('#alertPanel').classList.add('hidden');
    $$('.modal-back').forEach((m) => m.remove());
    location.hash = ''; showAuth();
    if (remote) toast('You were signed out on this device.', 'warn');
  }

  function applyTheme() {
    const t = (Store.data && Store.data.settings.theme) || 'light';
    document.documentElement.setAttribute('data-theme', t);
    $('#themeBtn').textContent = t === 'dark' ? '☀️' : '🌙';
  }

  function updateSoundBtn() {
    const on = Store.data.settings.sound;
    $('#soundBtn').textContent = on ? '🔊' : '🔇';
    $('#soundBtn').title = on ? 'Alert sounds on' : 'Alert sounds muted';
  }

  function bindShell() {
    $('#logoutBtn').addEventListener('click', () => signOutUI());
    $('#themeBtn').addEventListener('click', () => {
      Store.data.settings.theme = Store.data.settings.theme === 'dark' ? 'light' : 'dark';
      Store.save(); applyTheme(); route();
    });
    $('#soundBtn').addEventListener('click', () => {
      Store.data.settings.sound = !Store.data.settings.sound; Store.save(); updateSoundBtn();
      if (Store.data.settings.sound) Sound.play('success');
      toast(Store.data.settings.sound ? '🔊 Alert sounds on' : '🔇 Alert sounds muted');
    });
    $('#bellBtn').addEventListener('click', (e) => { e.stopPropagation(); toggleAlertPanel(); });
    document.addEventListener('click', (e) => {
      const p = $('#alertPanel');
      if (!p.classList.contains('hidden') && !p.contains(e.target)) p.classList.add('hidden');
    });
    $('#menuBtn').addEventListener('click', () => $('#app').classList.toggle('nav-open'));
    $('#scrim').addEventListener('click', () => $('#app').classList.remove('nav-open'));
    $('#quickAdd').addEventListener('click', quickAdd);
    $('#soundBanner').addEventListener('click', () => { $('#soundBanner').classList.add('hidden'); });
    window.addEventListener('hashchange', route);
  }

  function quickAdd() {
    const m = modal({
      title: 'What would you like to add?', size: 'sm', foot: false,
      body: `<div class="list">
        <a class="li" href="javascript:void 0" data-q="vehicle"><span class="ico ico-blue">🚙</span><div class="li-main"><div class="li-title">Vehicle</div><div class="li-sub">Add a car, bike, van…</div></div></a>
        <a class="li" href="javascript:void 0" data-q="fuel"><span class="ico ico-pink">⛽</span><div class="li-main"><div class="li-title">Fuel fill-up</div><div class="li-sub">Litres, price & odometer</div></div></a>
        <a class="li" href="javascript:void 0" data-q="service"><span class="ico ico-green">🔧</span><div class="li-main"><div class="li-title">Service record</div><div class="li-sub">Maintenance & repairs</div></div></a>
        <a class="li" href="javascript:void 0" data-q="reminder"><span class="ico ico-orange">🔔</span><div class="li-main"><div class="li-title">Reminder</div><div class="li-sub">Anything with a deadline</div></div></a>
      </div>`,
    });
    $$('[data-q]', m.el).forEach((a) => a.addEventListener('click', () => {
      m.close();
      const q = a.dataset.q;
      if (q !== 'vehicle' && q !== 'reminder' && !Store.data.vehicles.length) { toast('Add a vehicle first 🚗', 'warn'); return vehicleForm(); }
      ({ vehicle: vehicleForm, fuel: fuelForm, service: serviceForm, reminder: reminderForm })[q]();
    }));
  }

  /* ================= ROUTER ================= */
  const routes = {
    dashboard: { title: 'Dashboard', render: viewDashboard },
    vehicles: { title: 'Manage Vehicles', render: viewVehicles },
    vehicle: { title: 'Vehicle', render: viewVehicle },
    fuel: { title: 'Fuel Tracking', render: viewFuel },
    service: { title: 'Service Records', render: viewService },
    insurance: { title: 'Insurance & Revenue Licence', render: viewInsurance },
    puc: { title: 'PUC / Emission Test', render: viewPUC },
    reminders: { title: 'Smart Reminders', render: viewReminders },
  };

  function route() {
    if (!Store.user) return;
    const parts = location.hash.replace(/^#\/?/, '').split('/');
    const name = routes[parts[0]] ? parts[0] : 'dashboard';
    $$('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.route === name || (name === 'vehicle' && a.dataset.route === 'vehicles')));
    $('#app').classList.remove('nav-open');
    Charts.destroyAll();
    const view = $('#view');
    view.style.animation = 'none'; void view.offsetWidth; view.style.animation = '';
    $('#crumbs').innerHTML = routes[name].title;
    routes[name].render(view, parts[1]);
    updateBadges(Alerts.active());
    window.scrollTo(0, 0);
  }

  const rerender = () => route();

  /* ================= DASHBOARD ================= */
  function viewDashboard(view) {
    const d = Store.data;
    const name = Store.user.name.split(' ')[0];
    const hr = new Date().getHours();
    const greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';

    if (!d.vehicles.length) {
      view.innerHTML = `<div class="page-head"><div><h1>${greet}, ${esc(name)} 👋</h1><p>Let's get your garage set up.</p></div></div>
        <div class="card">${empty('🚗', 'No vehicles yet', 'Add your first vehicle — we will find a photo of it on the internet automatically.',
          `<div class="row" style="justify-content:center"><button class="btn btn-primary" id="addFirst">＋ Add vehicle</button><button class="btn" id="loadDemo">✨ Load demo garage</button></div>`)}</div>`;
      $('#addFirst').onclick = () => vehicleForm();
      $('#loadDemo').onclick = () => { Demo.seed(); autoFetchPhotos(); rerender(); runAlertCheck(true); };
      return;
    }

    const T = U.today();
    const curStart = U.addDays(T, -29);
    const prevStart = U.addDays(T, -59);
    const thisM = Calc.spend(null, curStart);
    const prevM = (() => {
      const f = d.fuel.filter((x) => x.date >= prevStart && x.date < curStart);
      const s = d.services.filter((x) => x.date >= prevStart && x.date < curStart);
      return U.sum(f, (x) => +x.total || 0) + U.sum(s, (x) => +x.cost || 0);
    })();
    const delta = prevM ? ((thisM.total - prevM) / prevM) * 100 : null;
    const alerts = Alerts.compute();
    const effs = d.vehicles.map((v) => Calc.avgEfficiency(v.id)).filter(Boolean);
    const totalKm = U.sum(d.vehicles, (v) => U.sum(Calc.efficiency(v.id).filter((e) => e.date >= U.addDays(T, -30)), (e) => e.distance));

    view.innerHTML = `
      <div class="page-head">
        <div><h1>${greet}, ${esc(name)} 👋</h1><p>${alerts.length ? `You have <b>${alerts.length}</b> deadline${alerts.length > 1 ? 's' : ''} needing attention.` : 'Everything is on track. Drive safe!'}</p></div>
        <div class="row"><button class="btn" data-go="fuel">⛽ Log fuel</button><button class="btn btn-primary" id="dAddV">＋ Add vehicle</button></div>
      </div>

      <div class="grid g-4">
        ${kpi('ico-blue', '🚙', 'Vehicles', d.vehicles.length, `${U.num(totalKm)} km driven in 30 days`)}
        ${kpi('ico-pink', '💸', 'Spent · 30 days', U.money(thisM.total), delta == null ? 'No data for previous 30 days' : `<span class="${delta > 0 ? 'trend-down' : 'trend-up'}">${delta > 0 ? '▲' : '▼'} ${U.num(Math.abs(delta), 1)}%</span> vs previous 30 days`)}
        ${kpi('ico-green', '⛽', 'Fuel · 30 days', U.num(thisM.liters, 1) + ' L', U.money(thisM.fuel) + ' on fuel')}
        ${kpi('ico-orange', '🔔', 'Active alerts', alerts.length, alerts.length ? `${alerts.filter((a) => a.days < 0).length} overdue` : 'All clear ✅')}
      </div>

      <div class="grid g-21 mt">
        <div class="card fill"><div class="card-head"><h3>Fuel spend · last 30 days</h3><span class="muted small">daily, by vehicle</span></div><div class="chart-box"><canvas id="cDaily"></canvas></div></div>
        <div class="card"><div class="card-head"><h3>Upcoming deadlines</h3><a class="btn btn-sm btn-ghost" href="#/insurance">All →</a></div><div class="list" id="dDeadlines"></div></div>
      </div>

      <div class="grid g-3 mt">
        <div class="card"><div class="card-head"><h3>Monthly running cost</h3></div><div class="chart-box short"><canvas id="cMonthly"></canvas></div></div>
        <div class="card"><div class="card-head"><h3>Efficiency trend (km/L)</h3></div><div class="chart-box short"><canvas id="cEff"></canvas></div></div>
        <div class="card"><div class="card-head"><h3>Cost share · 6 months</h3></div><div class="chart-box short"><canvas id="cShare"></canvas></div></div>
      </div>

      <div class="card-head mt" style="margin-top:28px"><h3 style="font-size:18px">Your garage</h3><a class="btn btn-sm btn-ghost" href="#/vehicles">Manage →</a></div>
      <div class="vgrid">${d.vehicles.map(vehicleCard).join('')}</div>
    `;
    $('#dAddV').onclick = () => vehicleForm();
    bindCommon(view);

    // deadlines list (next 60 days)
    const dl = [];
    d.vehicles.forEach((v) => {
      [['insuranceExpiry', '🛡️', 'Insurance'], ['licenseExpiry', '📄', 'Revenue licence'], ['pucExpiry', '🌿', 'Emission test']].forEach(([k, i, l]) => {
        const n = U.daysUntil(v[k]); if (n != null && n <= 60) dl.push({ v, i, l, n, date: v[k] });
      });
    });
    d.reminders.filter((r) => !r.done).forEach((r) => { const n = U.daysUntil(r.date); if (n != null && n <= 60) dl.push({ v: Store.vehicle(r.vehicleId), i: '🔔', l: r.title, n, date: r.date }); });
    dl.sort((a, b) => a.n - b.n);
    const lead = d.settings.leadDays;
    $('#dDeadlines').innerHTML = dl.length ? dl.slice(0, 7).map((x) => `
      <div class="li"><span class="ico ${x.n < 0 ? 'ico-red' : x.n <= lead ? 'ico-orange' : 'ico-indigo'}">${x.i}</span>
      <div class="li-main"><div class="li-title">${esc(x.l)}</div><div class="li-sub">${x.v ? esc(x.v.name) + ' · ' : ''}${U.fmtDate(x.date)}</div></div>
      ${statusPill(Calc.docStatus(x.date, lead), true)}</div>`).join('') : empty('🎉', 'Nothing due', 'No deadlines in the next 60 days.');

    // charts
    if (!Charts.available()) return chartsMissing();
    const days = Calc.daily(null, 30).map((x) => x.date);
    Charts.make('cDaily', {
      type: 'bar',
      data: {
        labels: days.map(U.shortDate),
        datasets: d.vehicles.map((v, i) => ({
          label: v.name, data: Calc.daily(v.id, 30).map((x) => x.cost), backgroundColor: vColor(v, i), borderRadius: 5, maxBarThickness: 22, stack: 's',
        })),
      },
      options: Charts.baseOptions({ scales: { x: { stacked: true }, y: { stacked: true, ticks: { callback: (v) => U.num(v / 1000) + 'k' } } },
        plugins: { tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${U.money(c.raw)}` } } } }),
    });
    const mon = Calc.monthly(null, 6);
    Charts.make('cMonthly', {
      type: 'bar',
      data: { labels: mon.map((m) => U.monthLabel(m.key)), datasets: [
        { label: 'Fuel', data: mon.map((m) => m.fuel), backgroundColor: Charts.css('--c1'), borderRadius: 6, stack: 'a', maxBarThickness: 28 },
        { label: 'Service', data: mon.map((m) => m.service), backgroundColor: Charts.css('--c3'), borderRadius: 6, stack: 'a', maxBarThickness: 28 },
      ] },
      options: Charts.baseOptions({ scales: { x: { stacked: true }, y: { stacked: true, ticks: { callback: (v) => U.num(v / 1000) + 'k' } } },
        plugins: { tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${U.money(c.raw)}` } } } }),
    });
    Charts.make('cEff', {
      type: 'line',
      data: { datasets: d.vehicles.map((v, i) => ({
        label: v.name, data: Calc.efficiency(v.id).map((e) => ({ x: U.parse(e.date).getTime(), y: +e.kmpl.toFixed(2) })),
        borderColor: vColor(v, i), backgroundColor: vColor(v, i), tension: .35, pointRadius: 0, pointHoverRadius: 5, borderWidth: 2.5,
      })) },
      options: Charts.baseOptions({ scales: { x: timeAxis(), y: { beginAtZero: false } }, plugins: { legend: { display: false }, tooltip: { callbacks: { title: tsTitle, label: (c) => ` ${c.dataset.label}: ${c.raw.y} km/L` } } } }),
    });
    const from6 = U.addMonths(T.slice(0, 8) + '01', -5);
    Charts.make('cShare', {
      type: 'doughnut',
      data: { labels: d.vehicles.map((v) => v.name), datasets: [{ data: d.vehicles.map((v) => Calc.spend(v.id, from6).total), backgroundColor: d.vehicles.map(vColor), borderWidth: 0, hoverOffset: 8 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: '68%', plugins: { legend: { position: 'right', labels: { color: Charts.css('--muted'), usePointStyle: true, boxWidth: 8 } },
        tooltip: { callbacks: { label: (c) => ` ${c.label}: ${U.money(c.raw)}` } } } },
    });
  }

  function chartsMissing() {
    $$('canvas').forEach((c) => { c.parentElement.innerHTML = '<div class="empty small">Charts need an internet connection (Chart.js CDN).</div>'; });
  }

  const timeAxis = () => ({ type: 'linear', bounds: 'data', grid: { display: false }, ticks: { callback: (v) => new Date(v).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), maxTicksLimit: 6 } });
  const tsTitle = (items) => items.length ? new Date(items[0].parsed.x).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';

  function kpi(cls, icon, label, value, sub) {
    return `<div class="card kpi"><span class="ico ${cls}">${icon}</span><div><div class="kpi-label">${label}</div><div class="kpi-value">${value}</div><div class="kpi-sub">${sub}</div></div></div>`;
  }

  function vehicleCard(v) {
    const lead = Store.data.settings.leadDays;
    const h = Calc.health(v);
    const eff = Calc.avgEfficiency(v.id);
    const m = Calc.spend(v.id, U.addDays(U.today(), -29));
    return `<div class="vcard" data-open="${v.id}">
      <div class="vphoto">${photoHTML(v)}<span class="plate">${esc(v.regNo || '—')}</span><span class="score">${ringHTML(h.score)}</span></div>
      <div class="vbody">
        <div><div class="vtitle">${esc(v.name)}</div><div class="vmeta">${esc(v.year || '')} · ${esc(v.type || '')} · ${esc(v.fuelType || '')}</div></div>
        <div class="vdocs">
          <span title="Insurance">🛡️ ${statusPill(Calc.docStatus(v.insuranceExpiry, lead), true)}</span>
          <span title="Revenue licence">📄 ${statusPill(Calc.docStatus(v.licenseExpiry, lead), true)}</span>
        </div>
        <div class="vstats">
          <div><b>${U.num(Calc.currentOdometer(v))}</b><span>km</span></div>
          <div><b>${eff ? U.num(eff, 1) : '—'}</b><span>km/L</span></div>
          <div><b>${U.num(m.total / 1000, 1)}k</b><span>30-day spend</span></div>
        </div>
      </div></div>`;
  }

  function bindCommon(view) {
    $$('[data-open]', view).forEach((el) => el.addEventListener('click', () => { location.hash = '#/vehicle/' + el.dataset.open; }));
    $$('[data-go]', view).forEach((el) => el.addEventListener('click', () => { location.hash = '#/' + el.dataset.go; }));
  }

  /* ================= VEHICLES ================= */
  function viewVehicles(view) {
    const d = Store.data;
    view.innerHTML = `
      <div class="page-head"><div><h1>Manage Vehicles</h1><p>${d.vehicles.length} vehicle${d.vehicles.length === 1 ? '' : 's'} in your garage. Click one for its full dashboard.</p></div>
      <button class="btn btn-primary" id="vAdd">＋ Add vehicle</button></div>
      <div class="vgrid">${d.vehicles.map(vehicleCard).join('')}<button class="add-card" id="vAdd2"><div><span>＋</span>Add a vehicle</div></button></div>`;
    $('#vAdd').onclick = $('#vAdd2').onclick = () => vehicleForm();
    bindCommon(view);
  }

  /* ================= VEHICLE DETAIL ================= */
  function viewVehicle(view, id) {
    const v = Store.vehicle(id);
    if (!v) { view.innerHTML = empty('🤔', 'Vehicle not found', 'It may have been deleted.', '<a class="btn" href="#/vehicles">Back to vehicles</a>'); return; }
    $('#crumbs').innerHTML = `<a href="#/vehicles">Vehicles</a> / ${esc(v.name)}`;
    const lead = Store.data.settings.leadDays;
    const T = U.today();
    const h = Calc.health(v);
    const eff = Calc.efficiency(v.id);
    const avgEff = Calc.avgEfficiency(v.id);
    const odo = Calc.currentOdometer(v);
    const fuel = Store.fuelFor(v.id);
    const all = Calc.spend(v.id);
    const totalDist = U.sum(eff, (e) => e.distance);
    const cpk = totalDist ? U.sum(eff, (e) => e.liters) * avgPrice(fuel) / totalDist : null;
    const sd = Calc.serviceDue(v);
    const dailyKm = avgDailyKm(fuel);
    const month = Calc.spend(v.id, U.addDays(T, -29));
    const recent = eff.filter((e) => e.date >= U.addDays(T, -30));
    const prev = eff.filter((e) => e.date < U.addDays(T, -30) && e.date >= U.addDays(T, -60));
    const effNow = recent.length ? U.sum(recent, (e) => e.distance) / U.sum(recent, (e) => e.liters) : null;
    const effPrev = prev.length ? U.sum(prev, (e) => e.distance) / U.sum(prev, (e) => e.liters) : null;
    const effDelta = effNow && effPrev ? ((effNow - effPrev) / effPrev) * 100 : null;
    const heroImg = v.photo ? String(v.photo).replace(/'/g, '%27').replace(/"/g, '%22') : '';

    view.innerHTML = `
      <div class="hero">
        <div class="hero-bg" style="${heroImg ? `background-image:url('${heroImg}')` : 'background:linear-gradient(135deg,#4f46e5,#ec4899)'}"></div>
        ${heroImg ? '' : `<div style="position:absolute;right:40px;top:30px;font-size:120px;opacity:.35">${EMOJI[v.type] || '🚗'}</div>`}
        <div class="hero-inner">
          <div>
            <div class="plate">${esc(v.regNo || 'NO PLATE')}</div>
            <h1>${esc(v.name)}</h1>
            <div class="hero-chips">
              <span>${EMOJI[v.type] || '🚗'} ${esc(v.type || '')}</span><span>📅 ${esc(v.year || '—')}</span><span>⛽ ${esc(v.fuelType || '')}</span>
              ${v.tankCapacity ? `<span>🛢️ ${esc(v.tankCapacity)} L tank</span>` : ''}<span>🧭 ${U.num(odo)} km</span>
            </div>
          </div>
          <div class="row" style="gap:18px;align-items:center">
            <div style="text-align:center">${ringHTML(h.score, true)}<div class="small" style="margin-top:6px;opacity:.85">Health score</div></div>
            <div class="hero-actions" style="flex-direction:column">
              <button class="btn btn-primary btn-sm" id="hFuel">⛽ Log fuel</button>
              <button class="btn btn-sm" id="hSvc">🔧 Add service</button>
              <button class="btn btn-sm" id="hEdit">✏️ Edit</button>
            </div>
          </div>
        </div>
      </div>

      <div class="grid g-4 mt">
        ${kpi('ico-green', '📈', 'Avg efficiency', avgEff ? U.num(avgEff, 1) + ' km/L' : '—', effDelta == null ? 'Need more full-tank fills' : `<span class="${effDelta >= 0 ? 'trend-up' : 'trend-down'}">${effDelta >= 0 ? '▲' : '▼'} ${U.num(Math.abs(effDelta), 1)}%</span> vs previous 30 days`)}
        ${kpi('ico-pink', '💰', 'Cost per km', cpk ? U.money(cpk, 1) : '—', 'fuel only')}
        ${kpi('ico-indigo', '🗓️', 'Last 30 days', U.money(month.total), `${U.num(month.liters, 1)} L fuel`)}
        ${kpi('ico-cyan', '🛣️', 'Est. range', avgEff && v.tankCapacity ? U.num(avgEff * v.tankCapacity) + ' km' : '—', dailyKm ? `~${U.num(dailyKm)} km/day driven` : 'on a full tank')}
      </div>

      <div class="grid g-4 mt" id="docCards"></div>

      <div class="grid g-21 mt">
        <div class="card fill">
          <div class="card-head"><h3>Fuel consumption over days</h3>
            <div class="seg" id="periodSeg"><button data-p="30">30D</button><button data-p="90" class="active">90D</button><button data-p="180">180D</button></div></div>
          <div class="chart-box tall"><canvas id="cCons"></canvas></div>
        </div>
        <div class="card">
          <div class="card-head"><h3>Smart insights</h3><span class="ico ico-purple">✨</span></div>
          <div class="insights" id="insights"></div>
        </div>
      </div>

      <div class="grid g-3 mt">
        <div class="card"><div class="card-head"><h3>Efficiency trend</h3><span class="muted small">km/L per full tank</span></div><div class="chart-box short"><canvas id="cEff"></canvas></div></div>
        <div class="card"><div class="card-head"><h3>Efficiency meter</h3><span class="muted small">latest vs your best</span></div><div class="chart-box short"><canvas id="cGauge"></canvas><div class="gauge-label" id="gLabel"></div></div></div>
        <div class="card"><div class="card-head"><h3>Monthly spend</h3></div><div class="chart-box short"><canvas id="cMon"></canvas></div></div>
      </div>

      <div class="grid g-3 mt">
        <div class="card"><div class="card-head"><h3>Distance per month</h3></div><div class="chart-box short"><canvas id="cDist"></canvas></div></div>
        <div class="card"><div class="card-head"><h3>Fuel price paid</h3><span class="muted small">${esc(Store.data.settings.currency)}/L</span></div><div class="chart-box short"><canvas id="cPrice"></canvas></div></div>
        <div class="card"><div class="card-head"><h3>Fill-up calendar</h3><span class="muted small">last 16 weeks</span></div><div id="heat"></div></div>
      </div>

      <div class="grid g-12 mt">
        <div class="card"><div class="card-head"><h3>Activity timeline</h3></div><div class="timeline" id="tl"></div></div>
        <div class="card"><div class="card-head"><h3>Service history</h3><button class="btn btn-sm" id="hSvc2">＋ Add</button></div><div id="svcTable"></div></div>
      </div>

      <div class="row mt" style="justify-content:flex-end"><button class="btn btn-danger btn-sm" id="hDel">🗑️ Delete vehicle</button></div>
    `;

    // document cards
    const docs = [
      ['insuranceExpiry', '🛡️', 'ico-purple', 'Insurance', v.insuranceProvider, 365],
      ['licenseExpiry', '📄', 'ico-blue', 'Revenue licence', 'Annual', 365],
      ['pucExpiry', '🌿', 'ico-lime', 'Emission test (PUC)', 'Certificate', 365],
    ];
    let html = docs.map(([k, i, c, l, sub, span]) => {
      const st = Calc.docStatus(v[k], lead);
      const pct = st.days == null ? 0 : Math.max(2, Math.min(100, (st.days / span) * 100));
      return `<div class="card doc ${st.key} ${st.key === 'overdue' ? 'pulse' : ''}">
        <div class="doc-top"><span class="ico ${c}">${i}</span><div class="grow"><b>${l}</b><div class="small muted">${esc(sub || '')}</div></div>${statusPill(st, true)}</div>
        <div class="doc-days">${st.days == null ? '—' : Math.abs(st.days)}<small>${st.days == null ? 'not set' : st.days < 0 ? 'days overdue' : 'days left'}</small></div>
        <div class="bar ${st.key}"><i style="width:${st.days != null && st.days < 0 ? 100 : pct}%"></i></div>
        <div class="row between"><span class="small muted">${v[k] ? 'Expires ' + U.fmtDate(v[k]) : 'Add the expiry date'}</span><button class="btn btn-sm" data-renew="${k}">${v[k] ? 'Renew' : 'Set date'}</button></div>
      </div>`;
    }).join('');
    const svcKey = sd.kmLeft == null ? 'none' : sd.kmLeft < 0 ? 'overdue' : sd.kmLeft <= 500 ? 'due' : sd.kmLeft <= 1500 ? 'soon' : 'ok';
    const interval = +v.serviceIntervalKm || 5000;
    const etaDays = sd.kmLeft != null && dailyKm ? Math.round(sd.kmLeft / dailyKm) : null;
    html += `<div class="card doc ${svcKey}">
      <div class="doc-top"><span class="ico ico-green">🔧</span><div class="grow"><b>Next service</b><div class="small muted">Every ${U.num(interval)} km</div></div>
      <span class="pill ${svcKey}">${sd.kmLeft == null ? 'Not set' : sd.kmLeft < 0 ? 'Overdue' : U.num(sd.kmLeft) + ' km'}</span></div>
      <div class="doc-days">${sd.kmLeft == null ? '—' : U.num(Math.abs(sd.kmLeft))}<small>${sd.kmLeft == null ? 'log a service' : sd.kmLeft < 0 ? 'km overdue' : 'km to go'}</small></div>
      <div class="bar ${svcKey}"><i style="width:${sd.kmLeft == null ? 0 : sd.kmLeft < 0 ? 100 : Math.max(2, Math.min(100, (sd.kmLeft / interval) * 100))}%"></i></div>
      <div class="row between"><span class="small muted">${sd.nextKm ? 'At ' + U.num(sd.nextKm) + ' km' + (etaDays != null && etaDays >= 0 ? ' · ~' + U.fmtDate(U.addDays(T, etaDays), { day: 'numeric', month: 'short' }) : '') : '—'}</span><button class="btn btn-sm" id="svcNow">Log</button></div>
    </div>`;
    $('#docCards').innerHTML = html;
    $$('[data-renew]').forEach((b) => b.addEventListener('click', () => renewForm(v, b.dataset.renew)));
    $('#svcNow').onclick = $('#hSvc').onclick = $('#hSvc2').onclick = () => serviceForm(null, v.id);
    $('#hFuel').onclick = () => fuelForm(null, v.id);
    $('#hEdit').onclick = () => vehicleForm(v);
    $('#hDel').onclick = () => confirmBox(`Delete <b>${esc(v.name)}</b> and all its fuel & service records? This cannot be undone.`, () => {
      Store.remove('vehicles', v.id); toast('Vehicle deleted'); location.hash = '#/vehicles';
    });

    // insights
    const ins = [];
    if (effDelta != null) ins.push([effDelta >= 0 ? '🟢' : '🔴', `Efficiency ${effDelta >= 0 ? 'improved' : 'dropped'} ${U.num(Math.abs(effDelta), 1)}%`, `${U.num(effNow, 1)} km/L in the last 30 days vs ${U.num(effPrev, 1)} km/L before.${effDelta < -5 ? ' Check tyre pressure & air filter.' : ''}`]);
    const last60 = fuel.filter((f) => f.date >= U.addDays(T, -60));
    if (last60.length) ins.push(['📆', `~${U.money(U.sum(last60, (f) => +f.total || 0) / 2)} / month on fuel`, 'Projected from your last 60 days of fill-ups.']);
    if (eff.length) { const best = eff.reduce((a, b) => (b.kmpl > a.kmpl ? b : a)); ins.push(['🏆', `Best tank: ${U.num(best.kmpl, 1)} km/L`, `Recorded on ${U.fmtDate(best.date)} over ${U.num(best.distance)} km.`]); }
    if (fuel.length > 2) { const span = U.daysUntil(fuel[fuel.length - 1].date) - U.daysUntil(fuel[0].date); ins.push(['⛽', `Fill-up every ${U.num(span / (fuel.length - 1), 1)} days`, `${fuel.length} fill-ups · ${U.num(all.liters)} L total · ${U.money(all.fuel)}`]); }
    if (etaDays != null) ins.push(['🔧', etaDays < 0 ? 'Service is overdue' : `Service in ~${etaDays} days`, `Based on ~${U.num(dailyKm)} km of driving per day.`]);
    h.notes.forEach((n) => ins.push(['⚠️', n, 'Affects the health score.']));
    if (!ins.length) ins.push(['💡', 'Log a few full-tank fill-ups', 'Insights and efficiency appear after two full-tank fill-ups with odometer readings.']);
    $('#insights').innerHTML = ins.slice(0, 6).map(([i, t, s]) => `<div class="insight"><span style="font-size:20px">${i}</span><div><b>${t}</b><span class="small muted">${s}</span></div></div>`).join('');

    // heatmap
    renderHeat($('#heat'), fuel);

    // timeline
    const events = [
      ...fuel.map((f) => ({ date: f.date, cls: '', t: `⛽ ${U.num(f.liters, 1)} L · ${U.money(f.total)}`, s: `${U.num(f.odometer)} km${f.station ? ' · ' + esc(f.station) : ''}` })),
      ...Store.servicesFor(v.id).map((s) => ({ date: s.date, cls: 'svc', t: `🔧 ${esc(s.type)} · ${U.money(s.cost)}`, s: `${U.num(s.odometer)} km${s.garage ? ' · ' + esc(s.garage) : ''}` })),
    ].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 8);
    $('#tl').innerHTML = events.length ? events.map((e) => `<div class="tl ${e.cls}"><div class="tl-title">${e.t}</div><div class="tl-sub">${U.fmtDate(e.date)} · ${e.s}</div></div>`).join('') : '<div class="muted">No activity yet.</div>';

    // service table
    const svcs = Store.servicesFor(v.id);
    $('#svcTable').innerHTML = svcs.length ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Type</th><th>Odometer</th><th>Garage</th><th>Cost</th><th></th></tr></thead><tbody>
      ${svcs.map((s) => `<tr><td>${U.fmtDate(s.date)}</td><td><b>${esc(s.type)}</b></td><td>${U.num(s.odometer)} km</td><td>${esc(s.garage || '—')}</td><td>${U.money(s.cost)}</td>
      <td><button class="btn btn-sm btn-ghost" data-esvc="${s.id}">✏️</button></td></tr>`).join('')}</tbody></table></div>` : empty('🔧', 'No services yet', 'Log your first service to track maintenance.');
    $$('[data-esvc]').forEach((b) => b.addEventListener('click', () => serviceForm(Store.data.services.find((s) => s.id === b.dataset.esvc))));

    if (!Charts.available()) return chartsMissing();
    const color = vColor(v);

    // consumption over days chart (with period switch)
    let consChart = null;
    const drawCons = (p) => {
      if (consChart) consChart.destroy();
      const series = Calc.daily(v.id, p);
      let cum = 0;
      consChart = Charts.make('cCons', {
        type: 'bar',
        data: {
          labels: series.map((x) => U.shortDate(x.date)),
          datasets: [
            { type: 'bar', label: 'Litres', data: series.map((x) => +x.liters.toFixed(2)), backgroundColor: color, borderRadius: 4, maxBarThickness: 14, yAxisID: 'y', order: 2 },
            { type: 'line', label: 'Cumulative cost', data: series.map((x) => (cum += x.cost)), borderColor: Charts.css('--c2'),
              backgroundColor: (c) => Charts.gradient(c.chart.ctx, Charts.css('--c2')), fill: true, tension: .3, pointRadius: 0, borderWidth: 2, yAxisID: 'y1', order: 1 },
          ],
        },
        options: Charts.baseOptions({
          scales: { y: { title: { display: true, text: 'Litres', color: Charts.css('--muted') } },
            y1: { position: 'right', grid: { display: false }, beginAtZero: true, border: { display: false }, ticks: { color: Charts.css('--muted'), callback: (x) => U.num(x / 1000) + 'k' } } },
          plugins: { tooltip: { callbacks: { label: (c) => c.dataset.yAxisID === 'y1' ? ` Spent so far: ${U.money(c.raw)}` : ` Fuel: ${c.raw} L` } } },
        }),
      });
    };
    drawCons(90);
    $$('#periodSeg button').forEach((b) => b.addEventListener('click', () => {
      $$('#periodSeg button').forEach((x) => x.classList.toggle('active', x === b)); drawCons(+b.dataset.p);
    }));

    Charts.make('cEff', {
      type: 'line',
      data: { datasets: [
        { label: 'km/L', data: eff.map((e) => ({ x: U.parse(e.date).getTime(), y: +e.kmpl.toFixed(2) })), borderColor: color, backgroundColor: (c) => Charts.gradient(c.chart.ctx, color), fill: true, tension: .35, pointRadius: 2, borderWidth: 2.5 },
        { label: 'Average', data: eff.map((e) => ({ x: U.parse(e.date).getTime(), y: +(avgEff || 0).toFixed(2) })), borderColor: Charts.css('--muted'), borderDash: [5, 5], pointRadius: 0, borderWidth: 1.5 },
      ] },
      options: Charts.baseOptions({ scales: { x: timeAxis(), y: { beginAtZero: false } }, plugins: { legend: { display: false }, tooltip: { callbacks: { title: tsTitle } } } }),
    });

    // gauge — latest efficiency vs best
    const latest = eff.length ? eff[eff.length - 1].kmpl : 0;
    const best = eff.length ? Math.max(...eff.map((e) => e.kmpl)) : 1;
    const pct = Math.round((latest / best) * 100);
    const gColor = pct >= 90 ? Charts.css('--c3') : pct >= 75 ? Charts.css('--c4') : '#ef4444';
    Charts.make('cGauge', {
      type: 'doughnut',
      data: { datasets: [{ data: [pct, 100 - pct], backgroundColor: [gColor, Charts.css('--grid')], borderWidth: 0, borderRadius: 8 }] },
      options: { responsive: true, maintainAspectRatio: false, rotation: -90, circumference: 180, cutout: '78%', plugins: { legend: { display: false }, tooltip: { enabled: false } } },
    });
    $('#gLabel').innerHTML = `<div class="gauge-val">${eff.length ? U.num(latest, 1) : '—'}</div><div class="gauge-sub">km/L latest · ${eff.length ? pct + '% of best (' + U.num(best, 1) + ')' : 'no data'}</div>`;

    const mon = Calc.monthly(v.id, 6);
    Charts.make('cMon', {
      type: 'bar',
      data: { labels: mon.map((m) => U.monthLabel(m.key)), datasets: [
        { label: 'Fuel', data: mon.map((m) => m.fuel), backgroundColor: color, borderRadius: 6, stack: 'a', maxBarThickness: 26 },
        { label: 'Service', data: mon.map((m) => m.service), backgroundColor: Charts.css('--c3'), borderRadius: 6, stack: 'a', maxBarThickness: 26 },
      ] },
      options: Charts.baseOptions({ scales: { x: { stacked: true }, y: { stacked: true, ticks: { callback: (x) => U.num(x / 1000) + 'k' } } }, plugins: { tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${U.money(c.raw)}` } } } }),
    });
    Charts.make('cDist', {
      type: 'bar',
      data: { labels: mon.map((m) => U.monthLabel(m.key)), datasets: [{ label: 'km', data: mon.map((m) => m.distance), backgroundColor: Charts.css('--c5'), borderRadius: 8, maxBarThickness: 30 }] },
      options: Charts.baseOptions({ plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${U.num(c.raw)} km` } } } }),
    });
    Charts.make('cPrice', {
      type: 'line',
      data: { datasets: [{ label: 'Price/L', data: fuel.filter((f) => f.pricePerL).map((f) => ({ x: U.parse(f.date).getTime(), y: +f.pricePerL })), borderColor: Charts.css('--c4'), backgroundColor: (c) => Charts.gradient(c.chart.ctx, Charts.css('--c4')), fill: true, stepped: true, pointRadius: 0, borderWidth: 2 }] },
      options: Charts.baseOptions({ scales: { x: timeAxis(), y: { beginAtZero: false } }, plugins: { legend: { display: false }, tooltip: { callbacks: { title: tsTitle, label: (c) => ` ${U.money(c.raw.y, 2)} / L` } } } }),
    });
  }

  function avgPrice(fuel) {
    const l = U.sum(fuel, (f) => +f.liters || 0);
    return l ? U.sum(fuel, (f) => +f.total || 0) / l : 0;
  }
  function avgDailyKm(fuel) {
    const f = fuel.filter((x) => x.odometer);
    if (f.length < 2) return null;
    const days = U.daysUntil(f[f.length - 1].date) - U.daysUntil(f[0].date);
    return days > 0 ? (f[f.length - 1].odometer - f[0].odometer) / days : null;
  }

  function renderHeat(el, fuel) {
    const weeks = 16;
    const start = new Date(); start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - start.getDay() - (weeks - 1) * 7);
    const byDay = {};
    fuel.forEach((f) => { byDay[f.date] = (byDay[f.date] || 0) + (+f.liters || 0); });
    const max = Math.max(1, ...Object.values(byDay));
    let cells = '';
    const T = U.today();
    for (let i = 0; i < weeks * 7; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const iso = U.toISO(d);
      const val = byDay[iso] || 0;
      const lvl = !val ? '' : val / max > 0.75 ? 'l4' : val / max > 0.5 ? 'l3' : val / max > 0.25 ? 'l2' : 'l1';
      cells += `<i class="${lvl}" style="${iso > T ? 'opacity:.3' : ''}" title="${U.fmtDate(iso)}${val ? ' · ' + U.num(val, 1) + ' L' : ''}"></i>`;
    }
    el.innerHTML = `<div class="heat">${cells}</div>
      <div class="legend-heat">Less <i style="background:var(--surface-2);border:1px solid var(--border)"></i><i style="background:#c7d2fe"></i><i style="background:#818cf8"></i><i style="background:#6366f1"></i><i style="background:#4338ca"></i> More litres</div>`;
  }

  /* ================= FUEL ================= */
  function viewFuel(view) {
    const d = Store.data;
    const st = viewFuel.state || (viewFuel.state = { vid: '', period: 90 });
    view.innerHTML = `
      <div class="page-head"><div><h1>Fuel Tracking</h1><p>Every fill-up, efficiency and cost — over time.</p></div>
        <button class="btn btn-primary" id="fAdd">＋ Log fill-up</button></div>
      <div class="filters" style="margin-bottom:18px">
        <select id="fVeh">${vehicleOptions(st.vid, 'All vehicles')}</select>
        <div class="seg" id="fPer">${[30, 90, 180, 365].map((p) => `<button data-p="${p}" class="${p === st.period ? 'active' : ''}">${p === 365 ? '1Y' : p + 'D'}</button>`).join('')}</div>
      </div>
      <div class="grid g-4" id="fKpis"></div>
      <div class="card mt"><div class="card-head"><h3>Fuel consumption over days</h3><span class="muted small">litres filled per day · km/L per full tank</span></div><div class="chart-box tall"><canvas id="fChart"></canvas></div></div>
      <div class="card mt"><div class="card-head"><h3>Fill-up log</h3><button class="btn btn-sm" id="fCsv">⬇ Export CSV</button></div><div id="fTable"></div></div>`;
    if (!d.vehicles.length) { $('#fKpis').outerHTML = ''; $('#fTable').innerHTML = empty('🚗', 'Add a vehicle first', '', '<a class="btn btn-primary" href="#/vehicles">Go to vehicles</a>'); }
    $('#fAdd').onclick = () => d.vehicles.length ? fuelForm(null, st.vid) : vehicleForm();
    $('#fVeh').onchange = (e) => { st.vid = e.target.value; rerender(); };
    $$('#fPer button').forEach((b) => b.addEventListener('click', () => { st.period = +b.dataset.p; rerender(); }));

    const from = U.addDays(U.today(), -(st.period - 1));
    const logs = Store.fuelFor(st.vid).filter((f) => f.date >= from);
    const effs = (st.vid ? [Store.vehicle(st.vid)] : d.vehicles).filter(Boolean).flatMap((v) => Calc.efficiency(v.id).filter((e) => e.date >= from).map((e) => Object.assign({ v }, e)));
    const liters = U.sum(logs, (f) => +f.liters || 0), cost = U.sum(logs, (f) => +f.total || 0);
    const dist = U.sum(effs, (e) => e.distance), effL = U.sum(effs, (e) => e.liters);
    if ($('#fKpis')) $('#fKpis').innerHTML =
      kpi('ico-pink', '⛽', 'Fuel filled', U.num(liters, 1) + ' L', logs.length + ' fill-ups') +
      kpi('ico-indigo', '💸', 'Fuel cost', U.money(cost), 'avg ' + U.money(liters ? cost / liters : 0, 2) + '/L') +
      kpi('ico-green', '📈', 'Avg efficiency', effL ? U.num(dist / effL, 1) + ' km/L' : '—', U.num(dist) + ' km measured') +
      kpi('ico-orange', '📅', 'Per day', U.money(cost / st.period), U.num(liters / st.period, 2) + ' L / day');

    const rows = logs.slice().reverse();
    const effById = Object.fromEntries(effs.map((e) => [e.id, e.kmpl]));
    $('#fTable').innerHTML = rows.length ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Vehicle</th><th>Odometer</th><th>Litres</th><th>Price/L</th><th>Total</th><th>km/L</th><th>Station</th><th></th></tr></thead><tbody>
      ${rows.map((f) => { const v = Store.vehicle(f.vehicleId) || {}; return `<tr><td>${U.fmtDate(f.date)}</td><td>${esc(v.name || '—')}</td><td>${U.num(f.odometer)}</td><td><b>${U.num(f.liters, 2)}</b>${f.fullTank === false ? ' <span class="pill none">partial</span>' : ''}</td><td>${U.num(f.pricePerL, 2)}</td><td>${U.money(f.total)}</td>
      <td>${effById[f.id] ? `<b>${U.num(effById[f.id], 1)}</b>` : '<span class="muted">—</span>'}</td><td class="muted">${esc(f.station || '')}</td>
      <td><button class="btn btn-sm btn-ghost" data-ef="${f.id}">✏️</button><button class="btn btn-sm btn-ghost" data-df="${f.id}">🗑️</button></td></tr>`; }).join('')}
      </tbody></table></div>` : (d.vehicles.length ? empty('⛽', 'No fill-ups in this period', 'Log a fill-up to start tracking consumption.') : $('#fTable').innerHTML);
    $$('[data-ef]').forEach((b) => b.addEventListener('click', () => fuelForm(d.fuel.find((f) => f.id === b.dataset.ef))));
    $$('[data-df]').forEach((b) => b.addEventListener('click', () => confirmBox('Delete this fill-up?', () => { Store.remove('fuel', b.dataset.df); rerender(); })));
    $('#fCsv').onclick = () => exportCSV(logs);

    if (!Charts.available() || !d.vehicles.length) return Charts.available() ? null : chartsMissing();
    const vs = st.vid ? [Store.vehicle(st.vid)] : d.vehicles;
    const series = Calc.daily(null, st.period);
    const labels = series.map((x) => U.parse(x.date).getTime());
    Charts.make('fChart', {
      type: 'bar',
      data: {
        datasets: [
          ...vs.map((v, i) => ({ type: 'bar', label: v.name + ' (L)', data: Calc.daily(v.id, st.period).map((x, j) => ({ x: labels[j], y: +x.liters.toFixed(2) })), backgroundColor: Charts.alpha(vColor(v, i).startsWith('#') ? vColor(v, i) : '#6366f1', 0.75), borderRadius: 3, barThickness: st.period > 120 ? 3 : 7, stack: 'l', yAxisID: 'y' })),
          ...vs.map((v, i) => ({ type: 'line', label: v.name + ' km/L', data: Calc.efficiency(v.id).filter((e) => e.date >= from).map((e) => ({ x: U.parse(e.date).getTime(), y: +e.kmpl.toFixed(2) })), borderColor: vColor(v, i), backgroundColor: vColor(v, i), tension: .35, pointRadius: 3, borderWidth: 2.5, yAxisID: 'y1' })),
        ],
      },
      options: Charts.baseOptions({
        interaction: { mode: 'nearest', intersect: false },
        scales: { x: Object.assign(timeAxis(), { stacked: true, min: labels[0] - 43200000, max: labels[labels.length - 1] + 43200000 }), y: { stacked: true, title: { display: true, text: 'Litres', color: Charts.css('--muted') } },
          y1: { position: 'right', beginAtZero: false, grid: { display: false }, border: { display: false }, title: { display: true, text: 'km/L', color: Charts.css('--muted') }, ticks: { color: Charts.css('--muted') } } },
        plugins: { tooltip: { callbacks: { title: tsTitle } } },
      }),
    });
  }

  function exportCSV(logs) {
    const head = ['date', 'vehicle', 'regNo', 'odometer', 'liters', 'pricePerL', 'total', 'fullTank', 'station'];
    const lines = [head.join(',')].concat(logs.map((f) => { const v = Store.vehicle(f.vehicleId) || {}; return [f.date, v.name, v.regNo, f.odometer, f.liters, f.pricePerL, f.total, f.fullTank !== false, f.station || ''].map((x) => '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"').join(','); }));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    a.download = 'fuel-log-' + U.today() + '.csv';
    a.click();
  }

  /* ================= SERVICE ================= */
  function viewService(view) {
    const d = Store.data;
    const st = viewService.state || (viewService.state = { vid: '' });
    const svcs = Store.servicesFor(st.vid);
    const total = U.sum(svcs, (s) => +s.cost || 0);
    view.innerHTML = `
      <div class="page-head"><div><h1>Service Records</h1><p>Maintenance history and what's due next.</p></div><button class="btn btn-primary" id="sAdd">＋ Add service</button></div>
      <div class="filters" style="margin-bottom:18px"><select id="sVeh">${vehicleOptions(st.vid, 'All vehicles')}</select></div>
      <div class="grid g-3">
        ${kpi('ico-green', '🔧', 'Services logged', svcs.length, 'all time')}
        ${kpi('ico-pink', '💸', 'Maintenance spend', U.money(total), svcs.length ? 'avg ' + U.money(total / svcs.length) + ' each' : '')}
        ${kpi('ico-orange', '⏭️', 'Due soon', (st.vid ? [Store.vehicle(st.vid)] : d.vehicles).filter(Boolean).filter((v) => { const s = Calc.serviceDue(v); return s.kmLeft != null && s.kmLeft <= 1000; }).length + ' vehicles', 'within 1,000 km')}
      </div>
      <div class="grid g-21 mt">
        <div class="card"><div class="card-head"><h3>History</h3></div><div id="sList"></div></div>
        <div class="card"><div class="card-head"><h3>Spend by type</h3></div><div class="chart-box"><canvas id="sChart"></canvas></div>
          <div class="card-head mt"><h3>Next due</h3></div><div class="list" id="sNext"></div></div>
      </div>`;
    $('#sAdd').onclick = () => d.vehicles.length ? serviceForm(null, st.vid) : vehicleForm();
    $('#sVeh').onchange = (e) => { st.vid = e.target.value; rerender(); };
    $('#sList').innerHTML = svcs.length ? `<div class="list">${svcs.map((s) => { const v = Store.vehicle(s.vehicleId) || {}; return `
      <div class="li"><div class="thumb">${v.photo ? `<img src="${esc(v.photo)}" referrerpolicy="no-referrer" alt="">` : (EMOJI[v.type] || '🔧')}</div>
      <div class="li-main"><div class="li-title">${esc(s.type)} · ${U.money(s.cost)}</div><div class="li-sub">${esc(v.name || '')} · ${U.fmtDate(s.date)} · ${U.num(s.odometer)} km${s.garage ? ' · ' + esc(s.garage) : ''}${s.notes ? '<br>' + esc(s.notes) : ''}</div></div>
      <button class="btn btn-sm btn-ghost" data-es="${s.id}">✏️</button><button class="btn btn-sm btn-ghost" data-ds="${s.id}">🗑️</button></div>`; }).join('')}</div>`
      : empty('🔧', 'No service records', 'Keep track of oil changes, tyres, repairs and more.');
    $$('[data-es]').forEach((b) => b.addEventListener('click', () => serviceForm(d.services.find((s) => s.id === b.dataset.es))));
    $$('[data-ds]').forEach((b) => b.addEventListener('click', () => confirmBox('Delete this service record?', () => { Store.remove('services', b.dataset.ds); rerender(); })));
    $('#sNext').innerHTML = (st.vid ? [Store.vehicle(st.vid)] : d.vehicles).filter(Boolean).map((v) => {
      const s = Calc.serviceDue(v);
      const key = s.kmLeft == null ? 'none' : s.kmLeft < 0 ? 'overdue' : s.kmLeft <= 500 ? 'due' : 'ok';
      return `<div class="li"><span class="ico ico-green">${EMOJI[v.type] || '🚗'}</span><div class="li-main"><div class="li-title">${esc(v.name)}</div><div class="li-sub">${s.nextKm ? 'at ' + U.num(s.nextKm) + ' km' : 'no service logged'}</div></div>
        <span class="pill ${key}">${s.kmLeft == null ? '—' : s.kmLeft < 0 ? U.num(-s.kmLeft) + ' km over' : U.num(s.kmLeft) + ' km'}</span></div>`;
    }).join('') || '<div class="muted">No vehicles.</div>';

    if (!Charts.available()) return chartsMissing();
    const by = {};
    svcs.forEach((s) => { by[s.type] = (by[s.type] || 0) + (+s.cost || 0); });
    const keys = Object.keys(by);
    if (!keys.length) { $('#sChart').parentElement.innerHTML = '<div class="empty small">No data yet</div>'; return; }
    Charts.make('sChart', {
      type: 'doughnut',
      data: { labels: keys, datasets: [{ data: keys.map((k) => by[k]), backgroundColor: keys.map((_, i) => Charts.palette()[i % 6]), borderWidth: 0, hoverOffset: 8 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: '65%', plugins: { legend: { position: 'bottom', labels: { color: Charts.css('--muted'), usePointStyle: true, boxWidth: 8 } }, tooltip: { callbacks: { label: (c) => ` ${c.label}: ${U.money(c.raw)}` } } } },
    });
  }

  /* ================= INSURANCE & LICENCE ================= */
  function docPage(view, cfg) {
    const d = Store.data;
    const lead = d.settings.leadDays;
    const rows = [];
    d.vehicles.forEach((v) => cfg.fields.forEach(([k, label, icon]) => rows.push({ v, k, label, icon, st: Calc.docStatus(v[k], lead) })));
    rows.sort((a, b) => (a.st.days == null ? 9999 : a.st.days) - (b.st.days == null ? 9999 : b.st.days));
    const cnt = (k) => rows.filter((r) => r.st.key === k).length;
    view.innerHTML = `
      <div class="page-head"><div><h1>${cfg.title}</h1><p>${cfg.sub} Reminders with sound start <b>${lead} days</b> before each deadline.</p></div>
        <a class="btn" href="#/reminders">⚙️ Alert settings</a></div>
      <div class="grid g-4">
        ${kpi('ico-red', '⛔', 'Expired', cnt('overdue'), 'renew immediately')}
        ${kpi('ico-orange', '⏰', 'Due in ' + lead + ' days', cnt('due'), 'alerts active 🔔')}
        ${kpi('ico-cyan', '📆', 'Within 30 days', cnt('soon'), 'plan ahead')}
        ${kpi('ico-green', '✅', 'Valid', cnt('ok'), cnt('none') ? cnt('none') + ' not set' : 'all set')}
      </div>
      <div class="card mt">${rows.length ? `<div class="table-wrap"><table><thead><tr><th>Vehicle</th><th>Document</th><th>Expiry date</th><th>Countdown</th><th>Status</th><th></th></tr></thead><tbody>
        ${rows.map((r) => `<tr class="${r.st.key === 'overdue' ? 'pulse' : ''}">
          <td><div class="row"><div class="thumb">${r.v.photo ? `<img src="${esc(r.v.photo)}" referrerpolicy="no-referrer" alt="">` : EMOJI[r.v.type] || '🚗'}</div><div><b>${esc(r.v.name)}</b><div class="small muted">${esc(r.v.regNo || '')}</div></div></div></td>
          <td>${r.icon} ${r.label}${r.k === 'insuranceExpiry' && r.v.insuranceProvider ? `<div class="small muted">${esc(r.v.insuranceProvider)}</div>` : ''}</td>
          <td>${U.fmtDate(r.v[r.k])}</td>
          <td style="min-width:160px"><div class="bar ${r.st.key}"><i style="width:${r.st.days == null ? 0 : r.st.days < 0 ? 100 : Math.max(3, Math.min(100, 100 - (r.st.days / 90) * 100))}%"></i></div><div class="small muted" style="margin-top:4px">${r.st.days == null ? 'not set' : U.relDays(r.st.days)}</div></td>
          <td>${statusPill(r.st)}</td>
          <td><button class="btn btn-sm ${r.st.key === 'overdue' || r.st.key === 'due' ? 'btn-primary' : ''}" data-rv="${r.v.id}" data-rk="${r.k}">${r.v[r.k] ? 'Renew' : 'Set date'}</button></td></tr>`).join('')}
        </tbody></table></div>` : empty(cfg.icon, 'No vehicles yet', 'Add a vehicle with its expiry dates to get reminders.', '<a class="btn btn-primary" href="#/vehicles">Add vehicle</a>')}</div>
      <div class="card mt"><div class="row"><span class="ico ico-purple">💡</span><div><b>How smart alerts work</b><div class="small muted">When a deadline is ${lead} days away (or already passed), you'll hear a chime, see a pop-up and a browser notification — once per day until you renew. Sounds get more urgent as the date gets closer: gentle chime → ding-dong (≤2 days) → alarm (expired).</div></div></div></div>`;
    $$('[data-rv]').forEach((b) => b.addEventListener('click', () => renewForm(Store.vehicle(b.dataset.rv), b.dataset.rk)));
  }

  function viewInsurance(view) {
    docPage(view, { title: 'Insurance & Revenue Licence', sub: 'Never drive uninsured or with an expired revenue licence.', icon: '🛡️',
      fields: [['insuranceExpiry', 'Insurance', '🛡️'], ['licenseExpiry', 'Revenue licence', '📄']] });
  }
  function viewPUC(view) {
    docPage(view, { title: 'PUC / Emission Test', sub: 'Keep your emission (pollution-under-control) certificate valid.', icon: '🌿',
      fields: [['pucExpiry', 'Emission test', '🌿']] });
  }

  /* ================= REMINDERS & SETTINGS ================= */
  function viewReminders(view) {
    const d = Store.data, s = d.settings;
    const alerts = Alerts.compute();
    const rems = d.reminders.slice().sort((a, b) => (a.done - b.done) || (a.date < b.date ? -1 : 1));
    view.innerHTML = `
      <div class="page-head"><div><h1>Smart Reminders</h1><p>Active alerts, your own reminders, and how you want to be notified.</p></div><button class="btn btn-primary" id="rAdd">＋ New reminder</button></div>
      <div class="grid g-21">
        <div>
          <div class="card"><div class="card-head"><h3>🔔 Active alerts</h3><span class="pill ${alerts.length ? 'due' : 'ok'}">${alerts.length}</span></div>
            <div class="list">${alerts.length ? alerts.map(alertRow).join('') : empty('✅', 'All clear', 'Nothing is due within ' + s.leadDays + ' days.')}</div></div>
          <div class="card mt"><div class="card-head"><h3>📝 My reminders</h3></div>
            <div class="list">${rems.length ? rems.map((r) => { const v = Store.vehicle(r.vehicleId); const st = Calc.docStatus(r.date, r.leadDays != null ? +r.leadDays : s.leadDays); return `
              <div class="li" style="${r.done ? 'opacity:.5' : ''}"><input type="checkbox" data-done="${r.id}" ${r.done ? 'checked' : ''} style="width:18px;height:18px" title="Mark done">
              <div class="li-main"><div class="li-title" style="${r.done ? 'text-decoration:line-through' : ''}">${esc(r.title)}</div><div class="li-sub">${U.fmtDate(r.date)}${v ? ' · ' + esc(v.name) : ''}${r.repeat && r.repeat !== 'none' ? ' · 🔁 ' + r.repeat : ''}${r.notes ? ' · ' + esc(r.notes) : ''}</div></div>
              ${r.done ? '<span class="pill ok">Done</span>' : statusPill(st, true)}
              <button class="btn btn-sm btn-ghost" data-er="${r.id}">✏️</button><button class="btn btn-sm btn-ghost" data-dr="${r.id}">🗑️</button></div>`; }).join('') : empty('📝', 'No custom reminders', 'Add things like tyre rotation, car wash, loan payment…')}</div></div>
        </div>
        <div class="card"><div class="card-head"><h3>⚙️ Alert settings</h3></div>
          <form id="setForm" class="form-grid" style="grid-template-columns:1fr">
            <label>Remind me before deadline (days)<input type="number" name="leadDays" min="1" max="60" value="${esc(s.leadDays)}"></label>
            <label class="check"><input type="checkbox" name="sound" ${s.sound ? 'checked' : ''}> Play alert sounds</label>
            <label>Volume<input type="range" name="volume" min="0.1" max="1" step="0.1" value="${esc(s.volume)}"></label>
            <div class="row wrap"><button type="button" class="btn btn-sm" data-test="due">🔔 Gentle</button><button type="button" class="btn btn-sm" data-test="urgent">⏰ Urgent</button><button type="button" class="btn btn-sm" data-test="overdue">🚨 Expired</button></div>
            <label>Currency symbol<input name="currency" value="${esc(s.currency)}" maxlength="5"></label>
            <button type="button" class="btn" id="notifBtn">💻 ${'Notification' in window && Notification.permission === 'granted' ? 'Desktop notifications enabled ✓' : 'Enable desktop notifications'}</button>
            <div class="form-section">Data</div>
            <div class="row wrap"><button type="button" class="btn btn-sm" id="bExport">⬇ Backup (JSON)</button><label class="btn btn-sm" style="flex-direction:row">⬆ Restore<input type="file" id="bImport" accept=".json" hidden></label>${d.vehicles.length ? '' : '<button type="button" class="btn btn-sm" id="bDemo">✨ Demo data</button>'}</div>
          </form></div>
      </div>`;
    $('#rAdd').onclick = () => reminderForm();
    bindAlertRows(view);
    $$('[data-done]').forEach((c) => c.addEventListener('change', () => {
      const r = d.reminders.find((x) => x.id === c.dataset.done);
      if (c.checked && r.repeat && r.repeat !== 'none') {
        r.date = r.repeat === 'monthly' ? U.addMonths(r.date, 1) : r.repeat === 'weekly' ? U.addDays(r.date, 7) : U.addMonths(r.date, 12);
        toast('🔁 Next one scheduled for ' + U.fmtDate(r.date), 'ok');
      } else r.done = c.checked;
      Store.save(); if (c.checked) Sound.play('success'); rerender();
    }));
    $$('[data-er]').forEach((b) => b.addEventListener('click', () => reminderForm(d.reminders.find((r) => r.id === b.dataset.er))));
    $$('[data-dr]').forEach((b) => b.addEventListener('click', () => confirmBox('Delete this reminder?', () => { Store.remove('reminders', b.dataset.dr); rerender(); })));
    const form = $('#setForm');
    form.addEventListener('change', () => {
      const f = formObj(form);
      s.leadDays = Math.max(1, Math.min(60, parseInt(f.leadDays, 10) || 7));
      s.sound = f.sound; s.volume = +f.volume; s.currency = f.currency || 'Rs.';
      Store.save(); updateSoundBtn(); updateBadges(Alerts.active());
      toast('Settings saved ✓', 'ok', 1500);
    });
    $$('[data-test]').forEach((b) => b.addEventListener('click', () => { const was = s.sound; s.sound = true; Sound.play(b.dataset.test); s.sound = was; }));
    $('#notifBtn').onclick = async () => {
      if (!('Notification' in window)) return toast('Notifications are not supported in this browser', 'warn');
      const p = await Notification.requestPermission();
      toast(p === 'granted' ? '✅ Desktop notifications enabled' : 'Notifications were blocked', p === 'granted' ? 'ok' : 'warn');
      rerender();
    };
    $('#bExport').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }));
      a.download = 'vehicle-manager-backup-' + U.today() + '.json'; a.click();
    };
    $('#bImport').onchange = (e) => {
      const file = e.target.files[0]; if (!file) return;
      file.text().then((t) => {
        try { const j = JSON.parse(t); if (!Array.isArray(j.vehicles)) throw new Error(); Store.data = Object.assign(Store.data, j); Store.save(); toast('Backup restored ✓', 'ok'); rerender(); }
        catch (err) { toast('That file is not a valid backup', 'bad'); }
      });
    };
    if ($('#bDemo')) $('#bDemo').onclick = () => { Demo.seed(); autoFetchPhotos(); rerender(); runAlertCheck(true); };
  }

  function alertRow(a) {
    const v = Store.vehicle(a.vehicleId);
    const when = String(a.due).startsWith('km') ? '' : (a.days < 0 ? `Expired ${U.fmtDate(a.due)}` : `Due ${U.fmtDate(a.due)} (${U.relDays(a.days)})`);
    return `<div class="li alert-item"><span class="ico ${a.severity === 'overdue' ? 'ico-red' : 'ico-orange'}">${a.icon}</span>
      <div class="li-main" data-av="${a.vehicleId}" data-akind="${a.kind}"><div class="li-title">${esc(a.title)}</div><div class="li-sub">${v ? esc(v.name) + ' · ' + esc(v.regNo || '') + ' · ' : ''}${when}</div></div>
      <span class="pill ${a.severity}">${a.severity === 'overdue' ? 'Overdue' : a.days === 0 ? 'Today' : a.days + 'd'}</span>
      ${['insurance', 'license', 'puc'].includes(a.kind) ? `<button class="btn btn-sm" data-arenew="${a.vehicleId}" data-akind="${a.kind}">Renew</button>` : ''}</div>`;
  }

  function bindAlertRows(root, after) {
    const fieldOf = { insurance: 'insuranceExpiry', license: 'licenseExpiry', puc: 'pucExpiry' };
    $$('[data-arenew]', root).forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); if (after) after(); renewForm(Store.vehicle(b.dataset.arenew), fieldOf[b.dataset.akind]); }));
    $$('[data-av]', root).forEach((el) => el.addEventListener('click', () => {
      if (after) after();
      if (el.dataset.akind === 'custom' || !el.dataset.av) location.hash = '#/reminders';
      else location.hash = '#/vehicle/' + el.dataset.av;
    }));
  }

  /* ================= FORMS ================= */
  function vehicleForm(v) {
    const isEdit = !!v;
    v = v || { type: 'Car', fuelType: 'Petrol', serviceIntervalKm: 5000 };
    const ph = { url: v.photo || '', credit: v.photoCredit || '', picked: !!v.photo, list: [] };
    const m = modal({
      title: isEdit ? 'Edit vehicle' : 'Add a vehicle', okText: isEdit ? 'Save changes' : 'Add vehicle',
      body: `<form class="form-grid" id="vForm" onsubmit="return false">
        <label class="full">Vehicle name (make & model)<input name="name" required placeholder="e.g. Toyota Aqua, Honda Vezel, Bajaj Pulsar 150" value="${esc(v.name || '')}" autocomplete="off"></label>
        <div class="photo-picker">
          <div><div class="photo-main" id="phMain">${ph.url ? `<img src="${esc(ph.url)}" referrerpolicy="no-referrer" alt="">` : (EMOJI[v.type] || '🚗')}</div></div>
          <div>
            <div class="photo-status" id="phStatus">${ph.url ? '📷 ' + esc(ph.credit || 'Current photo') : '📷 Type the vehicle name — we\'ll find a photo on the internet.'}</div>
            <div class="photo-strip" id="phStrip"></div>
            <div class="row wrap" style="margin-top:10px">
              <button type="button" class="btn btn-sm" id="phSearch">🔎 Search photos</button>
              <label class="btn btn-sm" style="flex-direction:row">⬆ Upload<input type="file" accept="image/*" id="phFile" hidden></label>
              <button type="button" class="btn btn-sm" id="phUrl">🔗 Paste URL</button>
              <button type="button" class="btn btn-sm btn-ghost" id="phClear">✕ Remove</button>
            </div>
          </div>
        </div>
        <label>Registration no.<input name="regNo" placeholder="CAB-1234" value="${esc(v.regNo || '')}" style="text-transform:uppercase"></label>
        <label>Year<input name="year" type="number" min="1950" max="2035" value="${esc(v.year || '')}"></label>
        <label>Type<select name="type">${TYPES.map((t) => `<option ${t === v.type ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>Fuel<select name="fuelType">${FUELS.map((t) => `<option ${t === v.fuelType ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>Current odometer (km)<input name="odometer" type="number" min="0" value="${esc(isEdit ? Calc.currentOdometer(v) : v.odometer || '')}"></label>
        <label>Tank capacity (L)<input name="tankCapacity" type="number" min="0" step="0.1" value="${esc(v.tankCapacity || '')}"></label>
        <div class="form-section">Deadlines · alerts ring ${Store.data.settings.leadDays} days before</div>
        <label>🛡️ Insurance expiry<input name="insuranceExpiry" type="date" value="${esc(v.insuranceExpiry || '')}"></label>
        <label>Insurance provider<input name="insuranceProvider" value="${esc(v.insuranceProvider || '')}" placeholder="optional"></label>
        <label>📄 Revenue licence expiry<input name="licenseExpiry" type="date" value="${esc(v.licenseExpiry || '')}"></label>
        <label>🌿 Emission test (PUC) expiry<input name="pucExpiry" type="date" value="${esc(v.pucExpiry || '')}"></label>
        <label>🔧 Service interval (km)<input name="serviceIntervalKm" type="number" min="500" step="500" value="${esc(v.serviceIntervalKm || 5000)}"></label>
        <label>Last service at (km)<input name="lastServiceKm" type="number" min="0" value="${esc(v.lastServiceKm || '')}" placeholder="optional"></label>
        <div class="form-error full" hidden></div>
      </form>`,
      onOpen(el) {
        const nameIn = $('[name=name]', el), typeIn = $('[name=type]', el);
        const setMain = (url, credit) => {
          ph.url = url; ph.credit = credit || '';
          $('#phMain', el).innerHTML = url ? `<img src="${esc(url)}" referrerpolicy="no-referrer" alt="">` : (EMOJI[typeIn.value] || '🚗');
          $$('#phStrip button', el).forEach((b) => b.classList.toggle('sel', b.dataset.url === url));
        };
        const search = async (force) => {
          const q = nameIn.value.trim();
          if (q.length < 3) return;
          $('#phStatus', el).innerHTML = '<span class="spinner"></span> Searching the internet for “' + esc(q) + '”…';
          if (!ph.url || force) $('#phMain', el).classList.add('shimmer');
          try {
            ph.list = await Photos.search(q, typeIn.value);
          } catch (e) { ph.list = []; }
          $('#phMain', el).classList.remove('shimmer');
          if (nameIn.value.trim() !== q) return; // user kept typing
          if (!ph.list.length) { $('#phStatus', el).textContent = '😕 No photo found online. Try a more specific name, or upload one.'; return; }
          $('#phStrip', el).innerHTML = ph.list.map((p) => `<button type="button" data-url="${esc(p.url)}" data-credit="${esc(p.source + ' · ' + p.title)}" title="${esc(p.title)}"><img src="${esc(p.url)}" referrerpolicy="no-referrer" alt="" loading="lazy" onerror="this.parentElement.remove()"></button>`).join('');
          $$('#phStrip button', el).forEach((b) => b.addEventListener('click', () => { ph.picked = true; setMain(b.dataset.url, b.dataset.credit); Sound.play('click'); }));
          if (!ph.picked || force) setMain(ph.list[0].url, ph.list[0].source + ' · ' + ph.list[0].title);
          $('#phStatus', el).innerHTML = `✅ Found ${ph.list.length} photo${ph.list.length > 1 ? 's' : ''} online — tap one to choose. <span class="muted">(Wikipedia / Wikimedia Commons)</span>`;
        };
        const deb = U.debounce(() => search(false), 700);
        nameIn.addEventListener('input', () => { if (!isEdit || nameIn.value !== v.name) { ph.picked = false; } deb(); });
        typeIn.addEventListener('change', () => { if (!ph.url) setMain(''); });
        $('#phSearch', el).onclick = () => search(true);
        $('#phClear', el).onclick = () => { ph.picked = true; setMain(''); };
        $('#phUrl', el).onclick = () => {
          const u = prompt('Paste an image URL (https://…)');
          if (u && /^https?:\/\//i.test(u.trim())) { ph.picked = true; setMain(u.trim(), 'Custom URL'); }
        };
        $('#phFile', el).onchange = async (e) => {
          const f = e.target.files[0]; if (!f) return;
          try { const data = await Photos.fileToDataURL(f, 800); ph.picked = true; setMain(data, 'Uploaded photo'); } catch (err) { toast('Could not read that image', 'bad'); }
        };
        if (isEdit && v.name && !v.photo) search(false);
      },
      onOk(el) {
        const form = $('#vForm', el);
        const f = formObj(form);
        const err = $('.form-error', el);
        if (!f.name) { err.textContent = 'Please enter the vehicle name.'; err.hidden = false; return false; }
        const item = Object.assign({}, isEdit ? { id: v.id } : { createdAt: U.today(), color: Charts.palette()[Store.data.vehicles.length % 6] }, {
          name: f.name, regNo: (f.regNo || '').toUpperCase(), year: f.year ? +f.year : '', type: f.type, fuelType: f.fuelType,
          odometer: f.odometer ? +f.odometer : 0, tankCapacity: f.tankCapacity ? +f.tankCapacity : '',
          insuranceExpiry: f.insuranceExpiry, insuranceProvider: f.insuranceProvider, licenseExpiry: f.licenseExpiry, pucExpiry: f.pucExpiry,
          serviceIntervalKm: +f.serviceIntervalKm || 5000, lastServiceKm: f.lastServiceKm ? +f.lastServiceKm : '',
          photo: ph.url, photoCredit: ph.credit, photoTried: true,
        });
        if (isEdit && item.odometer < Calc.currentOdometer(v)) item.odometer = v.odometer; // never move backwards
        const newId = Store.upsert('vehicles', item);
        Sound.play('success');
        toast(isEdit ? '✅ Vehicle updated' : '🚗 ' + esc(f.name) + ' added to your garage', 'ok');
        if (!isEdit) setTimeout(() => { location.hash = '#/vehicle/' + newId; }, 50);
        rerender(); runAlertCheck(false);
      },
    });
    return m;
  }

  function fuelForm(f, vid) {
    const isEdit = !!f;
    const d = Store.data;
    vid = (f && f.vehicleId) || vid || (d.vehicles[0] && d.vehicles[0].id);
    const lastPrice = (id) => { const l = Store.fuelFor(id).filter((x) => x.pricePerL); return l.length ? l[l.length - 1].pricePerL : ''; };
    f = f || { date: U.today(), fullTank: true, pricePerL: lastPrice(vid) };
    modal({
      title: isEdit ? 'Edit fill-up' : '⛽ Log a fill-up', okText: isEdit ? 'Save' : 'Add fill-up',
      body: `<form class="form-grid" id="fForm" onsubmit="return false">
        <label class="full">Vehicle<select name="vehicleId">${vehicleOptions(vid)}</select></label>
        <label>Date<input type="date" name="date" value="${esc(f.date)}" max="${U.today()}" required></label>
        <label>Odometer (km)<input type="number" name="odometer" min="0" value="${esc(f.odometer || '')}" placeholder="last: ${U.num(Calc.currentOdometer(Store.vehicle(vid)))}" required></label>
        <label>Litres<input type="number" name="liters" min="0" step="0.01" value="${esc(f.liters || '')}" required></label>
        <label>Price per litre<input type="number" name="pricePerL" min="0" step="0.01" value="${esc(f.pricePerL || '')}"></label>
        <label>Total cost<input type="number" name="total" min="0" step="0.01" value="${esc(f.total || '')}"></label>
        <label>Station<input name="station" value="${esc(f.station || '')}" placeholder="optional"></label>
        <label class="check full"><input type="checkbox" name="fullTank" ${f.fullTank !== false ? 'checked' : ''}> Filled the tank to full (needed for accurate km/L)</label>
        <div class="form-error full" hidden></div>
      </form>`,
      onOpen(el) {
        const L = $('[name=liters]', el), P = $('[name=pricePerL]', el), Tt = $('[name=total]', el), V = $('[name=vehicleId]', el);
        const calcTotal = () => { if (L.value && P.value) Tt.value = Math.round(L.value * P.value * 100) / 100; };
        L.addEventListener('input', calcTotal); P.addEventListener('input', calcTotal);
        Tt.addEventListener('input', () => { if (L.value && Tt.value) P.value = Math.round((Tt.value / L.value) * 100) / 100; });
        V.addEventListener('change', () => { $('[name=odometer]', el).placeholder = 'last: ' + U.num(Calc.currentOdometer(Store.vehicle(V.value))); if (!P.value) P.value = lastPrice(V.value); });
      },
      onOk(el) {
        const x = formObj($('#fForm', el));
        const err = $('.form-error', el);
        if (!x.liters || +x.liters <= 0) { err.textContent = 'Enter the litres filled.'; err.hidden = false; return false; }
        if (!x.odometer) { err.textContent = 'Enter the odometer reading.'; err.hidden = false; return false; }
        const total = x.total ? +x.total : (+x.liters * +x.pricePerL) || 0;
        Store.upsert('fuel', Object.assign(isEdit ? { id: f.id } : {}, {
          vehicleId: x.vehicleId, date: x.date, odometer: +x.odometer, liters: +x.liters,
          pricePerL: x.pricePerL ? +x.pricePerL : (total / +x.liters), total, station: x.station, fullTank: x.fullTank,
        }));
        const e = Calc.efficiency(x.vehicleId);
        const last = e[e.length - 1];
        Sound.play('success');
        toast(last && x.fullTank && last.date === x.date ? `⛽ Saved · <b>${U.num(last.kmpl, 1)} km/L</b> on this tank` : '⛽ Fill-up saved', 'ok');
        rerender(); runAlertCheck(false);
      },
    });
  }

  function serviceForm(s, vid) {
    const isEdit = !!s;
    const d = Store.data;
    vid = (s && s.vehicleId) || vid || (d.vehicles[0] && d.vehicles[0].id);
    const v0 = Store.vehicle(vid);
    const odo = v0 ? Calc.currentOdometer(v0) : 0;
    s = s || { date: U.today(), type: 'Full service', odometer: odo || '', nextDueKm: odo ? odo + (+v0.serviceIntervalKm || 5000) : '' };
    modal({
      title: isEdit ? 'Edit service' : '🔧 Add service record', okText: isEdit ? 'Save' : 'Add record',
      body: `<form class="form-grid" id="sForm" onsubmit="return false">
        <label class="full">Vehicle<select name="vehicleId">${vehicleOptions(vid)}</select></label>
        <label>Date<input type="date" name="date" value="${esc(s.date)}" required></label>
        <label>Service type<select name="type">${SVC_TYPES.map((t) => `<option ${t === s.type ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>Odometer (km)<input type="number" name="odometer" min="0" value="${esc(s.odometer)}"></label>
        <label>Cost<input type="number" name="cost" min="0" step="0.01" value="${esc(s.cost || '')}"></label>
        <label class="full">Garage<input name="garage" value="${esc(s.garage || '')}" placeholder="optional"></label>
        <label class="full">Notes<textarea name="notes" rows="2" placeholder="What was done?">${esc(s.notes || '')}</textarea></label>
        <div class="form-section">Next service</div>
        <label>Next due at (km)<input type="number" name="nextDueKm" min="0" value="${esc(s.nextDueKm || '')}"></label>
        <label>…or by date<input type="date" name="nextDueDate" value="${esc(s.nextDueDate || '')}"></label>
      </form>`,
      onOpen(el) {
        const V = $('[name=vehicleId]', el), O = $('[name=odometer]', el), N = $('[name=nextDueKm]', el);
        const upd = () => { const v = Store.vehicle(V.value); if (O.value && v) N.value = +O.value + (+v.serviceIntervalKm || 5000); };
        O.addEventListener('input', upd);
        V.addEventListener('change', () => { const v = Store.vehicle(V.value); O.value = Calc.currentOdometer(v) || ''; upd(); });
      },
      onOk(el) {
        const x = formObj($('#sForm', el));
        Store.upsert('services', Object.assign(isEdit ? { id: s.id } : {}, {
          vehicleId: x.vehicleId, date: x.date, type: x.type, odometer: +x.odometer || 0, cost: +x.cost || 0, garage: x.garage, notes: x.notes,
          nextDueKm: x.nextDueKm ? +x.nextDueKm : '', nextDueDate: x.nextDueDate,
        }));
        Sound.play('success'); toast('🔧 Service record saved', 'ok');
        rerender(); runAlertCheck(false);
      },
    });
  }

  function reminderForm(r) {
    const isEdit = !!r;
    r = r || { date: U.addDays(U.today(), 7), repeat: 'none' };
    modal({
      title: isEdit ? 'Edit reminder' : '🔔 New reminder', size: 'sm', okText: 'Save',
      body: `<form class="form-grid" id="rForm" onsubmit="return false" style="grid-template-columns:1fr">
        <label>What to remember<input name="title" required value="${esc(r.title || '')}" placeholder="e.g. Tyre rotation, Car wash, Lease payment"></label>
        <label>Vehicle<select name="vehicleId">${vehicleOptions(r.vehicleId, '— none —')}</select></label>
        <label>Date<input type="date" name="date" value="${esc(r.date)}" required></label>
        <label>Repeat<select name="repeat">${['none', 'weekly', 'monthly', 'yearly'].map((x) => `<option ${x === r.repeat ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
        <label>Alert days before<input type="number" name="leadDays" min="0" max="60" value="${esc(r.leadDays != null ? r.leadDays : Store.data.settings.leadDays)}"></label>
        <label>Notes<input name="notes" value="${esc(r.notes || '')}"></label>
      </form>`,
      onOk(el) {
        const x = formObj($('#rForm', el));
        if (!x.title) return false;
        Store.upsert('reminders', Object.assign(isEdit ? { id: r.id } : { done: false }, { title: x.title, vehicleId: x.vehicleId, date: x.date, repeat: x.repeat, notes: x.notes, leadDays: +x.leadDays }));
        toast('🔔 Reminder saved', 'ok'); rerender(); runAlertCheck(false);
      },
    });
  }

  function renewForm(v, field) {
    const labels = { insuranceExpiry: '🛡️ Renew insurance', licenseExpiry: '📄 Renew revenue licence', pucExpiry: '🌿 Renew emission test' };
    const base = v[field] && v[field] > U.today() ? v[field] : U.today();
    const months = field === 'pucExpiry' ? 12 : 12;
    modal({
      title: labels[field], size: 'sm', okText: 'Save new date',
      body: `<form class="form-grid" id="nForm" onsubmit="return false" style="grid-template-columns:1fr">
        <div class="row"><div class="thumb">${v.photo ? `<img src="${esc(v.photo)}" referrerpolicy="no-referrer" alt="">` : EMOJI[v.type] || '🚗'}</div><div><b>${esc(v.name)}</b><div class="small muted">Current expiry: ${U.fmtDate(v[field])}</div></div></div>
        <label>New expiry date<input type="date" name="date" value="${U.addMonths(base, months)}" required></label>
        ${field === 'insuranceExpiry' ? `<label>Insurance provider<input name="provider" value="${esc(v.insuranceProvider || '')}"></label>` : ''}
        <div class="row wrap"><button type="button" class="btn btn-sm" data-m="6">+6 months</button><button type="button" class="btn btn-sm" data-m="12">+1 year</button></div>
      </form>`,
      onOpen(el) { $$('[data-m]', el).forEach((b) => b.addEventListener('click', () => { $('[name=date]', el).value = U.addMonths(base, +b.dataset.m); })); },
      onOk(el) {
        const x = formObj($('#nForm', el));
        const upd = { id: v.id, [field]: x.date };
        if (x.provider != null) upd.insuranceProvider = x.provider;
        Store.upsert('vehicles', upd);
        Sound.play('success'); toast('✅ Renewed until ' + U.fmtDate(x.date), 'ok');
        rerender(); runAlertCheck(false);
      },
    });
  }

  /* ================= ALERT ENGINE (UI) ================= */
  function updateBadges(alerts) {
    const n = alerts.length;
    $('#bellCount').hidden = !n; $('#bellCount').textContent = n;
    $('#navBadge').hidden = !n; $('#navBadge').textContent = n;
    document.title = (n ? '(' + n + ') ' : '') + 'Vehicle Manager';
  }

  function toggleAlertPanel(force) {
    const p = $('#alertPanel');
    const show = force != null ? force : p.classList.contains('hidden');
    if (!show) return p.classList.add('hidden');
    const alerts = Alerts.compute();
    p.innerHTML = `<div class="row between" style="padding:8px 10px"><b>Alerts</b><a class="small" href="#/reminders" style="color:var(--primary)">Settings →</a></div>` +
      (alerts.length ? alerts.map(alertRow).join('') : empty('✅', 'All clear', 'No upcoming deadlines.'));
    p.classList.remove('hidden');
    bindAlertRows(p, () => p.classList.add('hidden'));
  }

  function runAlertCheck(showModal) {
    if (!Store.data) return;
    const alerts = Alerts.active();
    updateBadges(alerts);
    // wait until any open form/dialog closes, so the alert gets the user's full attention
    if ($('.modal-back')) { clearTimeout(runAlertCheck.t); runAlertCheck.t = setTimeout(() => runAlertCheck(showModal), 1200); return; }
    const today = U.today();
    const fresh = alerts.filter((a) => Store.data.notified[a.key] !== today);
    if (!fresh.length) return;
    const sev = fresh.some((a) => a.severity === 'overdue') ? 'overdue' : fresh.some((a) => a.severity === 'urgent') ? 'urgent' : 'due';
    fresh.forEach((a) => { Store.data.notified[a.key] = today; });
    Store.save();
    Sound.play(sev);
    if (Sound.isBlocked() && Store.data.settings.sound) $('#soundBanner').classList.remove('hidden');
    const bell = $('#bellBtn'); bell.classList.remove('ringing'); void bell.offsetWidth; bell.classList.add('ringing');

    // desktop notifications
    if ('Notification' in window && Notification.permission === 'granted') {
      fresh.slice(0, 3).forEach((a) => {
        const v = Store.vehicle(a.vehicleId);
        try { new Notification(a.icon + ' ' + a.title, { body: (v ? v.name + ' (' + (v.regNo || '') + ') — ' : '') + (a.days < 0 ? 'expired ' + Math.abs(a.days) + ' days ago' : 'due ' + U.relDays(a.days)), tag: a.key }); } catch (e) { /* ignore */ }
      });
    }

    void showModal; // fresh alerts always pop up once per day
    {
      if ($('.modal-back')) { fresh.forEach((a) => toast(a.icon + ' ' + esc(a.title) + ' — ' + (a.days < 0 ? 'overdue' : U.relDays(a.days)), a.severity === 'overdue' ? 'bad' : 'warn', 6000)); return; }
      const m = modal({
        raw: true, size: 'sm', noFocus: true,
        body: `<div class="alarm-head"><div class="alarm-icon">${sev === 'overdue' ? '🚨' : '⏰'}</div>
          <h2>${sev === 'overdue' ? 'Action needed!' : 'Upcoming deadline' + (fresh.length > 1 ? 's' : '')}</h2>
          <p class="muted">${fresh.length} item${fresh.length > 1 ? 's' : ''} ${sev === 'overdue' ? 'need attention now' : 'due within ' + Store.data.settings.leadDays + ' days'}.</p></div>
          <div class="modal-body" style="padding-top:0"><div class="list">${fresh.map(alertRow).join('')}</div></div>
          <div class="modal-foot"><button class="btn" id="aSnooze">😴 Hide for today</button><button class="btn btn-primary" data-close>Got it</button></div>`,
      });
      bindAlertRows(m.el, () => m.close());
      $('#aSnooze', m.el).onclick = () => { fresh.forEach((a) => { Store.data.dismissed[a.key] = today; }); Store.save(); updateBadges(Alerts.active()); m.close(); toast('😴 Snoozed until tomorrow'); };
    }
  }

  /* ================= PHOTOS for vehicles without one ================= */
  async function autoFetchPhotos() {
    const list = Store.data.vehicles.filter((v) => !v.photo && !v.photoTried);
    for (const v of list) {
      try {
        const res = await Photos.search(v.name, v.type);
        const cur = Store.vehicle(v.id); if (!cur) continue;
        cur.photoTried = true;
        if (res.length) { cur.photo = res[0].url; cur.photoCredit = res[0].source + ' · ' + res[0].title; }
        Store.save();
        if (res.length && !$('.modal-back')) rerender();
      } catch (e) { /* offline */ }
    }
  }

  /* ================= BOOT ================= */
  bindAuth();
  bindShell();
  const hideSplash = () => $('#splash').classList.add('hidden');
  Store.init()
    .then((signedIn) => {
      setAuthMode();
      if (Store.mode === 'cloud') {
        Cloud.onStatus(showSync);
        Cloud.onSignedOut(() => { if (Store.user) signOutUI(true); });
      }
      hideSplash();
      if (signedIn) enterApp(false); else showAuth();
    })
    .catch((err) => {
      setAuthMode(); hideSplash(); showAuth();
      const el = $('#loginForm .form-error');
      el.textContent = '☁️ ' + (window.Cloud ? Cloud.friendly(err) : err.message); el.hidden = false;
    });
})();

/* Installable app (PWA): offline shell + "Add to home screen" / APK wrapper */
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}
