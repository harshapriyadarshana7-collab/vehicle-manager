/* ============================================================
   Vehicle photo lookup — searches Wikipedia & Wikimedia Commons
   (free, no API key, CORS enabled) for images that match the
   vehicle name typed in the form.
   ============================================================ */
(function () {
  'use strict';
  const cache = {};

  async function getJSON(url) {
    const r = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  async function wikipedia(q) {
    const url = 'https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*' +
      '&generator=search&gsrnamespace=0&gsrlimit=8&gsrsearch=' + encodeURIComponent(q) +
      '&prop=pageimages&piprop=thumbnail&pithumbsize=1000&pilicense=any';
    const j = await getJSON(url);
    const pages = Object.values((j.query && j.query.pages) || {}).sort((a, b) => a.index - b.index);
    return pages
      .filter((p) => p.thumbnail && !/\.svg/i.test(p.thumbnail.source) && !/logo|emblem|flag/i.test(p.thumbnail.source))
      .map((p) => ({ url: p.thumbnail.source, title: p.title, source: 'Wikipedia' }));
  }

  async function commons(q) {
    const url = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*' +
      '&generator=search&gsrnamespace=6&gsrlimit=12&gsrsearch=' + encodeURIComponent('filetype:bitmap ' + q) +
      '&prop=imageinfo&iiprop=url|size&iiurlwidth=1000';
    const j = await getJSON(url);
    const pages = Object.values((j.query && j.query.pages) || {}).sort((a, b) => a.index - b.index);
    return pages
      .filter((p) => p.imageinfo && p.imageinfo[0] && p.imageinfo[0].thumburl && p.imageinfo[0].width >= 400 &&
        p.imageinfo[0].width >= p.imageinfo[0].height && !/logo|emblem|interior|engine|badge|dashboard/i.test(p.title))
      .map((p) => ({ url: p.imageinfo[0].thumburl, title: p.title.replace(/^File:/, '').replace(/\.[a-z]+$/i, ''), source: 'Wikimedia Commons' }));
  }

  /** Returns a de-duplicated list of candidate photos for a vehicle name */
  async function search(name, type) {
    const q = (name || '').trim();
    if (q.length < 3) return [];
    const key = (q + '|' + (type || '')).toLowerCase();
    if (cache[key]) return cache[key];
    const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
    const relevant = (p) => words.some((w) => p.title.toLowerCase().includes(w));

    const results = await Promise.allSettled([wikipedia(q), commons(q), wikipedia(q + ' ' + (type || 'car'))]);
    const all = [];
    results.forEach((r) => { if (r.status === 'fulfilled') all.push(...r.value); });
    const seen = new Set();
    const list = all.filter((p) => { if (seen.has(p.url)) return false; seen.add(p.url); return true; });
    // relevant matches first
    list.sort((a, b) => Number(relevant(b)) - Number(relevant(a)));
    cache[key] = list.slice(0, 10);
    return cache[key];
  }

  /** Resize an uploaded image file to a compact data URL */
  function fileToDataURL(file, max) {
    max = max || 900;
    return new Promise((resolve, reject) => {
      const img = new Image();
      const fr = new FileReader();
      fr.onload = () => { img.src = fr.result; };
      fr.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = reject;
      fr.readAsDataURL(file);
    });
  }

  window.Photos = { search, fileToDataURL };
})();
