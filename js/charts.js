/* ============================================================
   Chart helpers (Chart.js) — themed, auto-destroyed per page
   ============================================================ */
(function () {
  'use strict';
  let instances = [];

  function css(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); }
  const palette = () => [css('--c1'), css('--c2'), css('--c3'), css('--c4'), css('--c5'), css('--c6')];

  function alpha(hex, a) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  function gradient(ctx, color) {
    const g = ctx.createLinearGradient(0, 0, 0, ctx.canvas.clientHeight || 260);
    g.addColorStop(0, alpha(color, 0.35));
    g.addColorStop(1, alpha(color, 0));
    return g;
  }

  function baseOptions(extra) {
    const text = css('--muted'), grid = css('--grid');
    const o = {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      animation: { duration: 700, easing: 'easeOutQuart' },
      plugins: {
        legend: { labels: { color: text, usePointStyle: true, boxWidth: 8, font: { family: 'Inter, system-ui', size: 12 } } },
        tooltip: {
          backgroundColor: css('--tooltip'), titleColor: '#fff', bodyColor: '#e5e7eb', padding: 10, cornerRadius: 10,
          titleFont: { family: 'Inter, system-ui', weight: '600' }, bodyFont: { family: 'Inter, system-ui' },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: text, maxRotation: 0, autoSkipPadding: 14, font: { size: 11 } }, border: { display: false } },
        y: { grid: { color: grid }, ticks: { color: text, font: { size: 11 } }, border: { display: false }, beginAtZero: true },
      },
    };
    return deepMerge(o, extra || {});
  }

  function deepMerge(a, b) {
    for (const k in b) {
      if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') deepMerge(a[k], b[k]);
      else a[k] = b[k];
    }
    return a;
  }

  function make(canvasId, config) {
    const el = document.getElementById(canvasId);
    if (!el || !window.Chart) return null;
    const ch = new Chart(el.getContext('2d'), config);
    instances.push(ch);
    return ch;
  }

  window.Charts = {
    palette, alpha, gradient, baseOptions, make, css,
    destroyAll() { instances.forEach((c) => c.destroy()); instances = []; },
    available() { return !!window.Chart; },
  };
})();
