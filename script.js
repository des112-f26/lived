/* LIVED — interactive prototype
   Plain JavaScript, no libraries and no build step.
   1. CONFIG: the intro settings that were Tweaks on the design canvas
   2. a tiny template runtime
   3. Component: all of the site's logic and canvas drawing
   4. start-up
*/

// 1. ---------- intro settings (edit these) ----------
const CONFIG = {
  "introWord": "LIVED.",
  "introTagline": "Where did your time go?",
  "wordSize": 100,
  "wordFont": "Serif",
  "wordColor": "#151515",
  "ringSpeed": 100,
  "ringTilt": 30,
  "ringSize": 100,
  "cardSize": 100,
  "orbitLine": true
};

// 2. ---------- template runtime ----------
/* ------------------------------------------------------------------
   Tiny template runtime (no libraries, no build step).
   It reads the <template id="lived-template"> in index.html, fills in
   the {{holes}} from Component.renderVals(), handles <sc-if> and
   <sc-for>, and patches the page in place whenever state changes, so
   inputs keep focus and scrolling areas keep their position.
------------------------------------------------------------------- */
class DCLogic {
  constructor(props) { this.props = props || {}; this.state = {}; }
  setState(patch) { Object.assign(this.state, typeof patch === 'function' ? patch(this.state) : patch); if (this.__render) this.__render(); }
  forceUpdate() { if (this.__render) this.__render(); }
}

(function () {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const lookup = (ctx, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), ctx);
  const fill = (str, ctx) => {
    const whole = str.match(/^\{\{\s*([\w.$]+)\s*\}\}$/);
    if (whole) return lookup(ctx, whole[1]);
    return str.replace(/\{\{\s*([\w.$]+)\s*\}\}/g, (_, p) => { const v = lookup(ctx, p); return v == null ? '' : String(v); });
  };
  const literal = (v) => (v === 'true' ? true : v === 'false' ? false : /^-?\d+(\.\d+)?$/.test(v) ? +v : v);
  const evName = (attr, el) => {
    const n = attr.slice(2).toLowerCase();
    if (n === 'change') { const t = (el.getAttribute && el.getAttribute('type')) || ''; return el.tagName === 'SELECT' || /file|checkbox|radio/.test(t) ? 'change' : 'input'; }
    return n;
  };

  // build a fresh DOM tree from the template for the current values
  function build(node, ctx, out) {
    if (node.nodeType === 3) { const t = document.createTextNode(fill(node.textContent, ctx)); t.__tpl = t.textContent; out.appendChild(t); return; }
    if (node.nodeType !== 1) return;
    const tag = node.localName;
    if (tag === 'sc-if') { const v = fill(node.getAttribute('value') || '', ctx); if (v && v !== 'false') node.childNodes.forEach((c) => build(c, ctx, out)); return; }
    if (tag === 'sc-for') {
      const list = fill(node.getAttribute('list') || '', ctx) || [], as = node.getAttribute('as') || 'item';
      Array.from(list).forEach((it, i) => { const c2 = Object.assign({}, ctx, { [as]: it, $index: i }); node.childNodes.forEach((c) => build(c, c2, out)); });
      return;
    }
    const isSvg = node.namespaceURI === SVG_NS;
    const el = isSvg ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
    el.__tpl = {}; el.__h = {};
    for (const a of node.attributes) {
      if (/^on[a-z]+$/.test(a.name) && a.value.includes('{{')) { const fn = fill(a.value, ctx); if (typeof fn === 'function') el.__h[evName(a.name, node)] = fn; continue; }
      if (a.name.startsWith('hint-')) continue;
      let v = fill(a.value, ctx);
      if (v === false || v === null || v === undefined) continue;
      if (v === true) v = '';
      el.__tpl[a.name] = String(v);
      if (a.name === 'value' && (tag === 'textarea' || tag === 'input' || tag === 'select')) el.value = String(v);
      if (a.name !== 'value' || tag !== 'textarea') el.setAttribute(a.name, String(v));
    }
    bindEvents(el);
    node.childNodes.forEach((c) => build(c, ctx, el));
    if (tag === 'textarea' && el.__tpl.value !== undefined) el.value = el.__tpl.value;
    out.appendChild(el);
  }

  function bindEvents(el) {
    el.__bound = el.__bound || {};
    for (const ev in el.__h) {
      if (el.__bound[ev]) continue;
      el.__bound[ev] = true;
      el.addEventListener(ev, (e) => { const fn = el.__h && el.__h[ev]; if (fn) fn(e); }, ev === 'wheel' || ev.startsWith('touch') ? { passive: false } : undefined);
    }
  }

  // patch the live DOM to match the fresh tree, touching only what changed
  function patch(oldEl, newEl) {
    const prev = oldEl.__tpl || {}, next = newEl.__tpl || {};
    for (const k in next) {
      if (prev[k] === next[k]) continue;
      if (k === 'value' && 'value' in oldEl) { if (oldEl.value !== next[k]) oldEl.value = next[k]; if (oldEl.tagName === 'TEXTAREA') continue; }
      oldEl.setAttribute(k, next[k]);
    }
    for (const k in prev) if (!(k in next)) oldEl.removeAttribute(k);
    oldEl.__tpl = next; oldEl.__h = newEl.__h; bindEvents(oldEl);
    if (oldEl.tagName === 'TEXTAREA') return;
    patchChildren(oldEl, newEl);
  }
  function patchChildren(oldP, newP) {
    const olds = Array.from(oldP.childNodes), news = Array.from(newP.childNodes);
    news.forEach((n, i) => {
      const o = olds[i];
      if (!o) { oldP.appendChild(n); return; }
      if (o.nodeType === 3 && n.nodeType === 3) { if (o.__tpl !== n.__tpl) { o.textContent = n.textContent; o.__tpl = n.__tpl; } return; }
      if (o.nodeType === 1 && n.nodeType === 1 && o.localName === n.localName && o.namespaceURI === n.namespaceURI) { patch(o, n); return; }
      oldP.replaceChild(n, o);
    });
    for (let i = news.length; i < olds.length; i++) oldP.removeChild(olds[i]);
  }

  window.mountComponent = function (Cls, rootEl, templateEl, props) {
    const tpl = templateEl.content.querySelector('x-dc') || templateEl.content;
    const comp = new Cls(props || {});
    let pending = false;
    const render = () => {
      const fresh = document.createElement('div');
      const vals = comp.renderVals();
      tpl.childNodes.forEach((c) => build(c, vals, fresh));
      patchChildren(rootEl, fresh);
    };
    comp.__render = () => { if (pending) return; pending = true; queueMicrotask(() => { pending = false; render(); }); };
    render();
    if (comp.componentDidMount) comp.componentDidMount();
    window.addEventListener('pagehide', () => comp.componentWillUnmount && comp.componentWillUnmount());
    return comp;
  };
})();

// 3. ---------- the LIVED component ----------
class Component extends DCLogic {
  constructor(...args) {
    super(...args);
    this.DAY = 864e5; this.KEY = 'lived-v1'; this.MKEY = 'lived-more-v1';
    this.CATS = [
      { k: 'people', label: 'People', ph: 'with people', c: [196, 108, 74] },
      { k: 'making', label: 'Making', ph: 'making things', c: [212, 160, 64] },
      { k: 'learning', label: 'Learning', ph: 'learning', c: [80, 110, 166] },
      { k: 'work', label: 'Work & school', ph: 'at work and school', c: [104, 108, 118] },
      { k: 'outside', label: 'Outside', ph: 'outside', c: [92, 140, 122] },
      { k: 'rest', label: 'Rest', ph: 'resting', c: [178, 150, 182] },
      { k: 'between', label: 'In between', ph: 'in between things', c: [160, 154, 143] }
    ];
    let mems = null, more = [];
    try { const s = window.localStorage.getItem(this.KEY); if (s) mems = JSON.parse(s); const m2 = window.localStorage.getItem(this.MKEY); if (m2) more = JSON.parse(m2) || []; } catch (e) {}
    if (!mems || !mems.length) { mems = this.samples(); this.saveMems(mems); }
    this.state = { stage: 'sphere', view: 'home', prev: 'home', openId: null, hover: null, lensV: 0, tick: 0, toast: '', toastOn: false, revisit: null, fromSeal: false, mems, more, resetArm: false };
    this.draft = this.newDraft();
    this.mx = -9999; this.my = -9999; this.vx = 0; this.lensS = 0; this.bc = new Map(); this.hits = []; this.disp = {}; this.lastHover = null;
  }

  componentDidMount() {
    this.alive = true; this.last = performance.now();
    const loop = (t) => { if (!this.alive) return; const dt = Math.min(0.05, (t - this.last) / 1000); this.last = t; try { this.frame(t / 1000, dt); } catch (e) { if (!this.errOnce) { this.errOnce = true; console.error(e); } } this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  }
  componentWillUnmount() { this.alive = false; cancelAnimationFrame(this.raf); clearTimeout(this.toastT); }

  rng(seed) { let s = (Math.abs(Math.floor(seed)) * 9301 + 49297) % 233280; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }
  hash(a, b) { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); }
  cat(k) { return this.CATS.find((c) => c.k === k) || this.CATS[6]; }
  rgb(c, a) { return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (a === undefined ? 1 : a) + ')'; }
  mix(a, b, f) { return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; }
  clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  ease(f) { f = this.clamp(f, 0, 1); return f * f * (3 - 2 * f); }

  samples() {
    const now = Date.now(), D = this.DAY;
    const S = [
      [0.3, 'Coffee before anyone woke up', 'rest', 20, 0.3, 0.45, 0.5, 0.15, true, 'The kitchen was blue and completely quiet.'],
      [1.2, 'Studio critique ran long', 'learning', 180, 0.9, 0.35, 0.25, 0.7, true, 'Three hours of other people’s opinions. One sentence stuck.'],
      [2.4, 'Bus stuck on the 101', 'between', 85, 0.95, 0.05, 0.05, 0.5, false, 'Watched the same billboard for forty minutes.'],
      [3.3, 'Late talk with Maya on the roof', 'people', 45, 0.12, 0.96, 0.95, 0.6, false, 'We meant to stay five minutes.'],
      [5.2, 'A full day of classes', 'work', 480, 0.72, 0.18, 0.15, 0.4, true, ''],
      [6.4, 'First screen print that worked', 'making', 120, 0.2, 0.9, 0.85, 0.78, true, 'Ink everywhere. The registration finally lined up.'],
      [9.1, 'Grandma called about the garden', 'people', 18, 0.18, 0.82, 0.8, 0.3, false, 'She described every tomato.'],
      [12.3, 'Scrolling until 2am', 'between', 150, 0.22, 0.03, 0.04, 0.35, false, 'I can’t remember a single thing I saw.'],
      [14.2, 'Run in the fog', 'outside', 40, 0.4, 0.6, 0.55, 0.5, true, ''],
      [17.5, 'Waiting room at the clinic', 'between', 70, 0.93, 0.15, 0.1, 0.45, false, ''],
      [21.2, 'Sketching at the laundromat', 'making', 35, 0.25, 0.7, 0.6, 0.3, false, 'Drew the man folding shirts like origami.'],
      [24.4, 'Group project meeting', 'work', 90, 0.82, 0.2, 0.2, 0.65, true, ''],
      [29.1, 'Dinner with the whole house', 'people', 110, 0.3, 0.85, 0.8, 0.45, true, 'Six of us, one pot, nobody looked at a phone.'],
      [57.3, 'Moving into the new room', 'work', 360, 0.6, 0.72, 0.55, 0.7, true, 'Everything I own fit in a borrowed car.'],
      [61.2, 'Midterm exam', 'learning', 120, 0.86, 0.4, 0.2, 0.95, true, ''],
      [66.4, 'Swim at the reservoir', 'outside', 60, 0.2, 0.8, 0.9, 0.4, false, 'Cold enough to make everyone shout.'],
      [72.3, 'Shift at the café', 'work', 300, 0.76, 0.1, 0.1, 0.4, true, ''],
      [80.2, 'Long drive home with Dad', 'people', 200, 0.35, 0.72, 0.62, 0.3, true, 'We talked about his first job for an hour.'],
      [95.4, 'Library afternoon', 'learning', 210, 0.45, 0.4, 0.35, 0.2, true, ''],
      [110.2, 'Festival — lost my phone', 'outside', 420, 0.3, 0.9, 0.85, 0.9, false, 'Without the phone, I actually watched the bands.'],
      [130.3, 'Train delayed in the rain', 'between', 100, 0.78, 0.3, 0.3, 0.35, false, 'Strangely, I remember this one fondly.'],
      [160.2, 'Finished the zine', 'making', 240, 0.15, 0.86, 0.8, 0.6, true, 'Forty copies, stapled by hand.'],
      [190.4, 'First day in the studio', 'learning', 300, 0.5, 0.75, 0.6, 0.7, true, ''],
      [222.3, 'Nap that went far too long', 'rest', 150, 0.1, 0.1, 0.15, 0.1, false, '']
    ];
    const mems = S.map((r, i) => ({ id: 's' + i, title: r[1], date: now - r[0] * D, cat: r[2], actual: r[3], felt: r[4], sig: r[5], lum: r[6], intensity: r[7], planned: r[8], note: r[9], photo: null, seed: 11 + i * 17, history: [], sealedUntil: null, sealDone: false, sample: true, visits: 0 }));
    const fest = mems[19];
    fest.history = [{ at: fest.date + 2 * D, felt: 0.55, sig: 0.45, lum: 0.3, intensity: 0.95, label: 'The next day' }];
    mems.push({ id: 's90', title: 'A letter to myself before finals', date: now - 42 * D, cat: 'learning', actual: 25, felt: 0.4, sig: 0.7, lum: 0.6, intensity: 0.8, planned: true, note: 'If you are reading this, did it go the way you were afraid it would?', photo: null, seed: 901, history: [], sealedUntil: now - 1 * D, sealDone: false, sample: true, visits: 0 });
    mems.push({ id: 's91', title: 'The night we decided to move', date: now - 58 * D, cat: 'people', actual: 90, felt: 0.3, sig: 0.85, lum: 0.75, intensity: 0.7, planned: false, note: 'Ask me again in a few months if it was the right call.', photo: null, seed: 911, history: [], sealedUntil: now + 150 * D, sealDone: false, sample: true, visits: 0 });
    return mems;
  }

  newDraft() {
    const d = new Date(), p = (n) => String(n).padStart(2, '0');
    return { title: '', date: d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()), actual: 30, cat: null, planned: true, note: '', photo: null, seal: 0, marks: [], felt: 0.5, sig: 0.5, lum: 0.4, intensity: 0.3, sunA: -0.6, sunD: 2.0, seed: Math.floor(Math.random() * 900) + 50 };
  }

  saveMems(mems) {
    try { window.localStorage.setItem(this.KEY, JSON.stringify(mems)); return true; }
    catch (e) { this.say('Your browser’s storage is full. This moment is kept only until you close the page.'); return false; }
  }
  say(msg) { clearTimeout(this.toastT); this.setState({ toast: msg, toastOn: true }); this.toastT = setTimeout(() => this.setState({ toastOn: false }), 3600); }

  // ---------- words ----------
  feltWord(f) { return f < 0.15 ? 'it vanished' : f < 0.35 ? 'it went quickly' : f < 0.6 ? 'about as long as it was' : f < 0.82 ? 'it dragged on' : 'it felt endless'; }
  sigWord(s) { return s < 0.2 ? 'barely stayed with you' : s < 0.45 ? 'mattered a little' : s < 0.7 ? 'mattered' : s < 0.88 ? 'meant a lot' : 'meant a great deal'; }
  lumWord(l) { return l < 0.2 ? 'dim' : l < 0.5 ? 'softly lit' : l < 0.8 ? 'bright' : 'luminous'; }
  texWord(x) { return x < 0.2 ? 'smooth and calm' : x < 0.5 ? 'gently textured' : x < 0.8 ? 'rough, intense' : 'jagged, overwhelming'; }
  durWord(m) { if (m < 55) return Math.max(1, Math.round(m / 5) * 5) + ' minutes'; if (m < 75) return 'an hour'; if (m < 600) { const h = Math.round(m / 30) / 2; return (h % 1 ? Math.floor(h) + ' and a half' : h) + ' hours'; } return 'a whole day'; }
  agoWord(ms) {
    const d = (Date.now() - ms) / this.DAY;
    if (d < 0.9) return 'today'; if (d < 1.9) return 'yesterday'; if (d < 7) return Math.round(d) + ' days ago';
    if (d < 30) { const w = Math.round(d / 7); return w === 1 ? 'a week ago' : w + ' weeks ago'; }
    if (d < 365) { const m = Math.round(d / 30); return m === 1 ? 'a month ago' : m + ' months ago'; }
    return 'over a year ago';
  }
  untilWord(ms) {
    const d = (ms - Date.now()) / this.DAY;
    if (d <= 0) return 'now'; if (d < 1.5) return 'tomorrow'; if (d < 14) return 'in ' + Math.round(d) + ' days';
    if (d < 60) return 'in about ' + Math.round(d / 7) + ' weeks'; return 'in about ' + Math.round(d / 30) + ' months';
  }
  dateWords(ms) { const d = new Date(ms); return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }); }
  locked(m) { return m.sealedUntil && m.sealedUntil > Date.now() && !m.openEarly; }
  sealDue(m) { return m.sealedUntil && !m.sealDone && (m.sealedUntil <= Date.now() || m.openEarly); }

  // ---------- visual mapping ----------
  clarity(m) {
    if (this.locked(m)) return 1;
    const touched = Math.max(m.date, m.revisitedAt || 0);
    const d = (Date.now() - touched) / this.DAY;
    return this.clamp(1 - d / 300 * 0.62, 0.38, 1);
  }
  vis(m, mode) {
    const lk = this.locked(m);
    const p = { c: this.cat(m.cat).c, e: 0.55 + 1.6 * m.felt, size: 0.55 + 0.85 * m.sig, lum: m.lum, tex: m.intensity, clar: this.clarity(m), seed: m.seed, sealed: lk };
    if (lk) { p.e = 1.15; p.size = 0.75; p.lum = 0; p.tex = 0.25; }
    return p;
  }
  lensVis(p, k) {
    const q = Object.assign({}, p);
    const m1 = Math.max(0, 1 - Math.abs(k - 1)), m2 = Math.max(0, 1 - Math.abs(k - 2)), m3 = Math.max(0, 1 - Math.abs(k - 3));
    if (k > 0 && !p.sealed) {
      const w = Math.min(1, k);
      q.e = p.e + (1 - p.e) * m1 * w;
      q.lum = p.lum * (1 - 0.85 * m1 * w) * (1 - 0.6 * m2);
      q.tex = p.tex * (1 - 0.8 * m1 * w);
      q.clar = p.clar + (1 - p.clar) * (m1 + m2) * 0.8;
    }
    return q;
  }

  bodyKey(p, res) { return [p.c.join(','), Math.round(p.e * 20), Math.round(p.tex * 12), Math.round(p.lum * 10), Math.round(p.clar * 10), p.seed, p.sealed ? 1 : 0, res].join('|'); }
  body(p, res) {
    const key = this.bodyKey(p, res);
    let b = this.bc.get(key);
    if (b) return b;
    if (this.bc.size > 360) this.bc.clear();
    const R = res, e = Math.round(p.e * 20) / 20, tex = Math.round(p.tex * 12) / 12, lum = Math.round(p.lum * 10) / 10, clar = Math.round(p.clar * 10) / 10;
    const rx = R * Math.sqrt(e), ry = R / Math.sqrt(e);
    const cw = Math.ceil(rx * 2.5 + 8), ch = Math.ceil(ry * 2.5 + 8);
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const x = cv.getContext('2d'), cx = cw / 2, cy = ch / 2, rnd = this.rng(p.seed + 3);
    const ph = [0, 0, 0, 0, 0, 0].map(() => rnd() * 6.283);
    const path = (k, j) => {
      x.beginPath();
      for (let i = 0; i <= 180; i++) {
        const th = i / 180 * 6.2832;
        const r = 1 + 0.07 * Math.sin(2 * th + ph[0]) + 0.05 * Math.sin(3 * th + ph[1]) + 0.025 * Math.sin(5 * th + ph[2]) + tex * (0.035 * Math.sin(9 * th + ph[3] + j) + 0.026 * Math.sin(14 * th + ph[4]) + 0.018 * Math.sin(23 * th + ph[5]));
        const px = cx + Math.cos(th) * rx * r * k; let py = cy + Math.sin(th) * ry * r * k;
        if (py < cy) py = cy - (cy - py) * 0.92;
        if (i) x.lineTo(px, py); else x.moveTo(px, py);
      }
      x.closePath();
    };
    const col = p.sealed ? [52, 48, 43] : p.c;
    const light = this.mix(col, [255, 251, 242], 0.3 + 0.32 * lum), dark = this.mix(col, [18, 18, 18], 0.42);
    x.save(); path(1, 0); x.clip();
    const g = x.createLinearGradient(cx - rx, cy - ry, cx + rx * 0.7, cy + ry);
    g.addColorStop(0, this.rgb(light)); g.addColorStop(0.55, this.rgb(col)); g.addColorStop(1, this.rgb(dark));
    x.fillStyle = g; x.fillRect(0, 0, cw, ch);
    const n = 2 + Math.round(tex * 7);
    x.lineWidth = Math.max(0.6, R * 0.011);
    for (let k = 1; k <= n; k++) { x.strokeStyle = this.rgb(dark, 0.08 + 0.12 * tex); path(1 - k * 0.095, k * 0.7); x.stroke(); }
    const cnt = Math.round((50 + 520 * tex) * Math.min(1.6, R / 90));
    for (let i = 0; i < cnt; i++) {
      const a = rnd() * 6.283, rr = Math.sqrt(rnd());
      const px = cx + Math.cos(a) * rx * rr, py = cy + Math.sin(a) * ry * rr, s = R * (0.005 + 0.015 * rnd());
      x.fillStyle = i % 2 ? 'rgba(255,255,255,' + (0.05 + 0.1 * tex).toFixed(3) + ')' : this.rgb(dark, 0.12 + 0.2 * tex);
      x.fillRect(px, py, s, s);
    }
    if (lum > 0.02) {
      const rg = x.createRadialGradient(cx - rx * 0.1, cy - ry * 0.12, 0, cx, cy, Math.min(rx, ry) * 1.08);
      rg.addColorStop(0, 'rgba(255,250,236,' + (0.8 * lum).toFixed(3) + ')'); rg.addColorStop(0.55, 'rgba(255,246,226,' + (0.28 * lum).toFixed(3) + ')'); rg.addColorStop(1, 'rgba(255,246,226,0)');
      x.fillStyle = rg; x.fillRect(0, 0, cw, ch);
    }
    x.save(); x.translate(cx, cy); x.scale(rx / ry, 1);
    const rim = x.createRadialGradient(0, 0, ry * 0.5, 0, 0, ry * 1.08);
    rim.addColorStop(0, this.rgb(dark, 0)); rim.addColorStop(1, this.rgb(dark, 0.5));
    x.fillStyle = rim; x.fillRect(-ry * 2, -ry * 2, ry * 4, ry * 4); x.restore();
    x.save(); x.translate(cx - rx * 0.36, cy - ry * 0.5); x.rotate(-0.35); x.scale(1, 0.42);
    const sg = x.createRadialGradient(0, 0, 0, 0, 0, rx * 0.34);
    sg.addColorStop(0, 'rgba(255,255,255,' + (0.7 * (1 - 0.5 * tex)).toFixed(3) + ')'); sg.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = sg; x.beginPath(); x.arc(0, 0, rx * 0.34, 0, 6.283); x.fill(); x.restore();
    if (p.sealed) {
      x.strokeStyle = 'rgba(233,230,222,0.8)'; x.lineWidth = Math.max(1.5, R * 0.03);
      x.beginPath(); x.moveTo(cx - rx * 1.2, cy - ry * 0.2); x.lineTo(cx + rx * 1.2, cy + ry * 0.08); x.stroke();
      x.beginPath(); x.moveTo(cx - rx * 0.1, cy - ry * 1.2); x.lineTo(cx + rx * 0.12, cy + ry * 1.2); x.stroke();
      x.fillStyle = '#B4432C'; x.beginPath(); x.arc(cx + rx * 0.0, cy - ry * 0.06, R * 0.12, 0, 6.283); x.fill();
      x.fillStyle = 'rgba(255,255,255,0.25)'; x.beginPath(); x.arc(cx - R * 0.03, cy - ry * 0.06 - R * 0.04, R * 0.04, 0, 6.283); x.fill();
    }
    x.restore();
    path(1, 0); x.strokeStyle = this.rgb(dark, 0.35); x.lineWidth = Math.max(0.8, R * 0.008); x.stroke();
    let out = cv;
    if (clar < 0.96) {
      const c2 = document.createElement('canvas'); c2.width = cw; c2.height = ch;
      const x2 = c2.getContext('2d');
      x2.filter = 'blur(' + ((1 - clar) * R * 0.07).toFixed(2) + 'px)'; x2.drawImage(cv, 0, 0); x2.filter = 'none';
      if (clar < 0.72) {
        x2.globalCompositeOperation = 'destination-out';
        const k = Math.round((0.72 - clar) * 110);
        for (let i = 0; i < k; i++) { const a = rnd() * 6.283, rr = 0.78 + 0.3 * rnd(); x2.beginPath(); x2.arc(cx + Math.cos(a) * rx * rr, cy + Math.sin(a) * ry * rr, R * (0.025 + 0.06 * rnd()), 0, 6.283); x2.fill(); }
        x2.globalCompositeOperation = 'source-over';
      }
      out = c2;
    }
    b = { cv: out, cw, ch, rx, ry };
    this.bc.set(key, b);
    return b;
  }

  drawObj(ctx, p, x, y, Rs, alpha, rot, light) {
    if (Rs < 1.5 || alpha < 0.01) return { rx: 0, ry: 0 };
    const res = Rs > 70 ? 190 : 80, b = this.body(p, res), k = Rs / res, rx = b.rx * k, ry = b.ry * k;
    ctx.save(); ctx.translate(x, y + ry * 1.06); ctx.scale(1, 0.16);
    const sh = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    sh.addColorStop(0, 'rgba(50,42,32,' + (0.18 * alpha).toFixed(3) + ')'); sh.addColorStop(1, 'rgba(50,42,32,0)');
    ctx.fillStyle = sh; ctx.beginPath(); ctx.arc(0, 0, rx, 0, 6.283); ctx.fill(); ctx.restore();
    if (p.lum > 0.3 && !p.sealed) {
      const R2 = Math.max(rx, ry) * 1.75, gl = ctx.createRadialGradient(x, y, Math.min(rx, ry) * 0.5, x, y, R2);
      gl.addColorStop(0, 'rgba(255,248,230,' + (0.6 * (p.lum - 0.3) * alpha).toFixed(3) + ')'); gl.addColorStop(1, 'rgba(255,248,230,0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(x, y, R2, 0, 6.283); ctx.fill();
    }
    ctx.save(); ctx.globalAlpha = this.clamp(alpha * (p.sealed ? 1 : 0.94) * (0.42 + 0.58 * p.clar), 0, 1);
    ctx.translate(x, y); ctx.rotate(rot || 0);
    ctx.drawImage(b.cv, -b.cw * k / 2, -b.ch * k / 2, b.cw * k, b.ch * k); ctx.restore();
    if (light && !p.sealed) {
      const lx = x + light[0] * rx * 0.34, ly = y + light[1] * ry * 0.34, r = Math.min(rx, ry) * 0.42;
      const sp = ctx.createRadialGradient(lx, ly, 0, lx, ly, r);
      sp.addColorStop(0, 'rgba(255,255,255,' + (0.3 * alpha * (1 - 0.5 * p.tex) * p.clar).toFixed(3) + ')'); sp.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sp; ctx.beginPath(); ctx.arc(lx, ly, r, 0, 6.283); ctx.fill();
    }
    return { rx, ry };
  }

  lightDir(x, y) {
    if (this.mx < -999) return [-0.6, -0.8];
    const dx = this.mx - x, dy = this.my - y, L = Math.hypot(dx, dy) || 1;
    return [dx / L, dy / L];
  }

  // ---------- frame ----------
  frame(t, dt) {
    const cv = document.querySelector('[data-lv-cv]'); if (!cv) return;
    if (this.state.view === 'capture' && this.draft) { const en = document.querySelector('[data-lv-entry]'); if (en && document.activeElement !== en && en.value !== (this.draft.note || '')) en.value = this.draft.note || ''; const ti = document.querySelector('[data-lv-title-in]'); if (ti && document.activeElement !== ti && ti.value !== (this.draft.title || '')) ti.value = this.draft.title || ''; }
    const W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    this.W = W; this.H = H;
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, W, H);
    const vg = ctx.createRadialGradient(W * 0.6, H * 0.45, Math.min(W, H) * 0.2, W * 0.5, H * 0.5, Math.max(W, H) * 0.8);
    vg.addColorStop(0, 'rgba(255,255,255,0)'); vg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    this.vx += (0 - this.vx) * 0.08;
    this.hits = [];
    const v = this.state.view;
    const zf = this.zoom ? this.ease((t - this.zoom.t0) / 0.75) : 0;
    ctx.save(); if (this.zoom) ctx.globalAlpha = 1 - zf;
    this.dpr = dpr;
    this.pumpPaint(this.state.view === 'home' ? 3 : 2);
    if (v === 'home') { if (this.state.stage === 'tunnel') this.drawTunnel(ctx, t, dt); else this.drawSphere(ctx, t, dt); }
    else if (v === 'capture') this.drawCapture(ctx, t, dt);
    else if (v === 'archive') this.drawArchive(ctx, t, dt);
    else if (v === 'memory') this.drawMemory(ctx, t);
    else if (v === 'reflect') this.drawReflect(ctx, t);
    ctx.restore();
    if (this.zoom) this.drawZoom(ctx, t, zf);
    if (this.veil > 0) { ctx.fillStyle = 'rgba(255,255,255,' + this.veil.toFixed(3) + ')'; ctx.fillRect(0, 0, W, H); this.veil = Math.max(0, this.veil - dt * 2.2); }
    if (!this.zoom && v !== 'capture') this.updateHover();
    const tl = document.querySelector('[data-lv-title]');
    if (tl) tl.style.transform = 'skewX(' + (-this.vx * 0.5).toFixed(2) + 'deg) translateX(' + (this.vx * 1.4).toFixed(1) + 'px)';
  }

  grain(ctx, W, H) {
    if (!this.gp) {
      const g = document.createElement('canvas'); g.width = 180; g.height = 180;
      const x = g.getContext('2d'), d = x.createImageData(180, 180);
      for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = v; d.data[i + 1] = v; d.data[i + 2] = v; d.data[i + 3] = 22; }
      x.putImageData(d, 0, 0); this.gp = ctx.createPattern(g, 'repeat');
    }
    ctx.fillStyle = this.gp; ctx.fillRect(0, 0, W, H);
  }

  updateHover() {
    let h = null;
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const o = this.hits[i], dx = (this.mx - o.x) / Math.max(8, o.rx), dy = (this.my - o.y) / Math.max(8, o.ry);
      if (o.box ? (Math.abs(dx) < 1 && Math.abs(dy) < 1) : (dx * dx + dy * dy < 1)) { h = o.id; break; }
    }
    const tip = document.querySelector('[data-lv-tip]');
    if (tip && h) tip.style.transform = 'translate(' + Math.min(this.W - 280, this.mx + 18) + 'px,' + Math.min(this.H - 120, this.my + 18) + 'px)';
    if (h !== this.state.hover) this.setState({ hover: h });
  }

  // ---------- paintings ----------
  initNoise() {
    const r = this.rng(7), p = new Uint8Array(512), v = new Float32Array(256);
    for (let i = 0; i < 256; i++) { p[i] = i; v[i] = r(); }
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)), t = p[i]; p[i] = p[j]; p[j] = t; }
    for (let i = 0; i < 256; i++) p[i + 256] = p[i];
    this.perm = p; this.nv = v;
  }
  vn(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, P = this.perm, V = this.nv;
    const u = xf * xf * (3 - 2 * xf), w = yf * yf * (3 - 2 * yf), X = xi & 255, Y = yi & 255;
    const a = V[P[X + P[Y]]], b = V[P[X + 1 + P[Y]]], c = V[P[X + P[Y + 1]]], d = V[P[X + 1 + P[Y + 1]]];
    return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w;
  }
  fbm(x, y) { return 0.5 * this.vn(x, y) + 0.25 * this.vn(x * 2.03 + 5.1, y * 2.03 + 1.7) + 0.125 * this.vn(x * 4.1 + 9.3, y * 4.1 + 3.3) + 0.0625 * this.vn(x * 8.2 + 2.2, y * 8.2 + 7.9); }
  pp(m, over) {
    const lk = this.locked(m), o = over || {};
    return { cat: m.cat, felt: o.felt !== undefined ? o.felt : m.felt, tex: o.intensity !== undefined ? o.intensity : m.intensity, lum: o.lum !== undefined ? o.lum : m.lum, seed: m.seed, sealed: lk, layers: this.clamp(Math.round(1 + Math.log2(Math.max(5, m.actual || 30) / 8)), 2, 6), unplanned: m.planned === false, noteN: m.note ? Math.min(4, Math.ceil(m.note.length / 60)) : 0, marks: o.marks || m.marks || [] };
  }
  paintKey(p) { return [p.hi ? 'H' : p.mid ? 'M' : 'L', p.layers, p.unplanned ? 1 : 0, p.noteN, p.noMarks ? 0 : (p.marks || []).length, p.cat, Math.round(p.felt * 10), Math.round(p.tex * 10), Math.round(p.lum * 5), p.seed, p.sealed ? 1 : 0].join('|'); }
  painting(p, now) {
    this.pc = this.pc || new Map(); this.pq = this.pq || [];
    const k = this.paintKey(p), c = this.pc.get(k);
    if (c) return c;
    if (now) { const out = this.paint(p); this.pc.set(k, out); return out; }
    if (!this.pq.some((q) => q.k === k)) this.pq.push({ k, p });
    return null;
  }
  pumpPaint(n) {
    if (!this.pq || !this.pq.length) return;
    for (let i = 0; i < n && this.pq.length; i++) { const q = this.pq.shift(); if (!this.pc.has(q.k)) this.pc.set(q.k, this.paint(q.p)); }
  }
  paint(p) {
    if (!this.perm) this.initNoise();
    const SC = p.hi ? 2.4 : p.mid ? 1.8 : 1, w = Math.round(150 * SC), h = Math.round(188 * SC), LY = p.layers || 3;
    const PAL = {
      people: [[176, 84, 60], [222, 168, 150], [110, 40, 34], [236, 226, 210], [120, 140, 160]],
      making: [[196, 150, 62], [112, 112, 58], [42, 58, 92], [236, 228, 208], [170, 92, 52]],
      learning: [[34, 50, 92], [96, 124, 160], [228, 230, 226], [168, 98, 64], [150, 152, 156]],
      work: [[62, 62, 64], [140, 140, 138], [198, 194, 186], [236, 234, 228], [170, 150, 110]],
      outside: [[138, 160, 130], [78, 104, 72], [220, 206, 168], [170, 190, 196], [120, 92, 62]],
      rest: [[170, 150, 180], [226, 196, 186], [240, 232, 222], [140, 110, 130], [140, 170, 168]],
      between: [[232, 228, 220], [180, 174, 166], [210, 206, 198], [80, 78, 76], [196, 190, 180]]
    };
    const sealed = p.sealed, pal = sealed ? [[52, 48, 44], [70, 64, 58], [40, 37, 34], [84, 78, 70], [60, 55, 50]] : (PAL[p.cat] || PAL.between);
    const r = this.rng(p.seed * 7 + 3), ox = r() * 40, oy = r() * 40;
    const style = sealed ? 'field' : p.felt > 0.68 ? 'field' : p.tex > 0.62 ? 'knife' : p.lum > 0.62 ? 'full' : (p.seed % 2 ? 'blocks' : 'field');
    const col = document.createElement('canvas'); col.width = w; col.height = h;
    const hgt = document.createElement('canvas'); hgt.width = w; hgt.height = h;
    const c = col.getContext('2d'), g = hgt.getContext('2d');
    const paper = [238, 234, 226];
    c.fillStyle = this.rgb(paper); c.fillRect(0, 0, w, h); g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    const jit = (cc, a) => { const j = 1 + (r() - 0.5) * a; return [cc[0] * j, cc[1] * j, cc[2] * j]; };
    const rgba = (cc, a) => 'rgba(' + Math.min(255, Math.max(0, cc[0] | 0)) + ',' + Math.min(255, Math.max(0, cc[1] | 0)) + ',' + Math.min(255, Math.max(0, cc[2] | 0)) + ',' + a.toFixed(3) + ')';
    // a dry-brush stroke: many fine bristle lines along a straight or curved path
    const brush = (pts, width, cc, alpha, height, edge) => {
      const n = Math.max(4, Math.min(edge ? 46 : 22, Math.round(width / ((edge ? 0.8 : 1.1) * SC))));
      for (let b = 0; b < n; b++) {
        const u = b / (n - 1) - 0.5, off = u * width, a = alpha * (edge ? 0.75 + 0.25 * r() : 0.45 + 0.55 * r());
        let k = jit(cc, 0.1); if (edge) { const e = Math.pow(Math.abs(u) * 2, 2.2); k = this.mix(this.mix(k, edge[1], Math.max(0, 0.55 - Math.abs(u) * 1.6) * 0.8), edge[0], e * 0.85); }
        c.strokeStyle = rgba(k, a); c.lineWidth = Math.max(0.7, width / n * (edge ? 2.4 : 1.6)); c.lineCap = 'round';
        g.strokeStyle = 'rgba(255,255,255,' + (height * (0.4 + 0.6 * r())).toFixed(3) + ')'; g.lineWidth = c.lineWidth;
        const skip0 = r() < 0.3 ? Math.floor(r() * pts.length * 0.3) : 0, skip1 = pts.length - (r() < 0.5 ? Math.floor(r() * pts.length * 0.25) : 0);
        c.beginPath(); g.beginPath();
        for (let q = skip0; q < skip1; q++) {
          const P = pts[q], N = P[2], X = P[0] + N[0] * off, Y = P[1] + N[1] * off;
          if (q === skip0) { c.moveTo(X, Y); g.moveTo(X, Y); } else { c.lineTo(X, Y); g.lineTo(X, Y); }
        }
        c.stroke(); g.stroke();
      }
    };
    const line = (x0, y0, x1, y1, segs, wob) => {
      const pts = [], dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
      for (let q = 0; q <= segs; q++) { const f = q / segs, wv = (this.vn(f * 3 + ox, q * 0.1 + oy) - 0.5) * wob; pts.push([x0 + dx * f + nx * wv, y0 + dy * f + ny * wv, [nx, ny]]); }
      return pts;
    };
    let relief = 0.9;
    if (style === 'field') {
      const nb = Math.max(2, LY - 1 + Math.floor(r() * 2) + (p.felt > 0.8 ? 1 : 0)), m = (sealed ? 0 : 0.06 + 0.05 * r()) * w;
      let y = m * 0.8; const avail = h - m * 1.6, hs = []; let tot = 0;
      for (let k = 0; k < nb; k++) { const v = 0.5 + r() * (1 + p.felt); hs.push(v); tot += v; }
      const order = [0, 1, 2, 3, 4].sort(() => r() - 0.5);
      for (let k = 0; k < nb; k++) {
        const bh = avail * hs[k] / tot, cc = pal[order[k % 5]];
        c.fillStyle = rgba(cc, 0.92); c.fillRect(m, y + 2 * SC, w - 2 * m, bh - 4 * SC);
        const rows = Math.round(bh / (3.5 * SC)) + 4;
        for (let q = 0; q < rows; q++) {
          const yy = y + (q / rows) * bh + (r() - 0.5) * 3 * SC, x0 = m - r() * 4 * SC, x1 = w - m + r() * 4 * SC;
          brush(line(x0, yy, x1, yy + (r() - 0.5) * 3 * SC, 14, 3 * SC), (5 + 6 * r()) * SC, jit(cc, 0.18), 0.35, 0.05);
        }
        if (k < nb - 1 && r() < 0.55) { const dk = this.mix(pal[order[(k + 2) % 5]], [20, 18, 16], 0.5); brush(line(m, y + bh, w - m, y + bh + (r() - 0.5) * 2 * SC, 20, 2 * SC), (1.6 + 2 * r()) * SC, dk, 0.85, 0.12); }
        y += bh;
      }
      relief = 0.6;
    } else if (style === 'full') {
      // full-bleed: layered, loosely painted colour regions in every colour of the palette
      const order = [0, 1, 2, 3, 4].sort(() => r() - 0.5);
      c.fillStyle = rgba(pal[order[0]], 1); c.fillRect(0, 0, w, h);
      const nb = LY + 1 + Math.floor(r() * 2);
      let y = -4 * SC;
      for (let k = 0; k < nb; k++) {
        const cc = pal[order[k % 5]], bh = h / nb * (0.7 + 0.6 * r()), tilt = (r() - 0.5) * 0.18 * h;
        const x0 = r() < 0.4 ? w * (0.1 + 0.3 * r()) : -6 * SC, x1 = r() < 0.4 ? w * (0.6 + 0.3 * r()) : w + 6 * SC;
        const rows = Math.round(bh / (3 * SC)) + 3;
        for (let q = 0; q < rows; q++) {
          const yy = y + (q / rows) * bh, f0 = (x0 - (r() * 8) * SC), f1 = (x1 + r() * 8 * SC);
          brush(line(f0, yy + tilt * (f0 / w - 0.5), f1, yy + tilt * (f1 / w - 0.5) + (r() - 0.5) * 3 * SC, 14, 3 * SC), (6 + 7 * r()) * SC, jit(cc, 0.16), 0.55, 0.12);
        }
        y += bh * (0.75 + 0.2 * r());
      }
      for (let k = 0; k < 7; k++) {
        const cc = this.mix(pal[order[(k + 2) % 5]], [255, 250, 240], r() < 0.3 ? 0.4 : 0), x = r() * w, yy = r() * h, a = (r() - 0.5) * 0.6, L = (20 + 40 * r()) * SC, Wd = (8 + 12 * r()) * SC;
        brush(line(x, yy, x + Math.cos(a) * L, yy + Math.sin(a) * L, 10, 2 * SC), Wd, cc, 0.85, 0.3, [this.mix(cc, [30, 26, 22], 0.15), this.mix(cc, [255, 250, 240], 0.12)]);
      }
      relief = 0.75;
    } else if (style === 'knife') {
      const base = pal[Math.floor(r() * 2)];
      c.fillStyle = rgba(base, 1); c.fillRect(0, 0, w, h);
      const n = Math.round((14 + 6 * LY) * (0.7 + 0.5 * p.tex));
      for (let k = 0; k < n; k++) {
        const cc = jit(pal[k % 3 === 0 ? Math.floor(r() * 5) : Math.floor(r() * 2)], 0.14);
        const x = r() * w * 1.1 - w * 0.05, y = r() * h, a = (this.fbm(x / w * 1.2 + ox, y / h * 1.2 + oy) - 0.5) * 1.6 + 0.35, L = (34 + 46 * r()) * SC, Wd = (16 + 18 * r()) * SC;
        const pts = line(x, y, x + Math.cos(a) * L, y + Math.sin(a) * L, 10, 2 * SC);
        brush(pts, Wd, cc, 0.92, 0.32, [this.mix(cc, [30, 26, 22], 0.18), this.mix(cc, [255, 250, 240], 0.15)]);
      }
      relief = 0.8;
    } else {
      const nb = Math.max(2, Math.min(5, LY - 1 + Math.floor(r() * 2)));
      for (let k = 0; k < nb; k++) {
        const cc = pal[(k + Math.floor(r() * 3)) % 5], bx = w * (0.08 + 0.1 * r()), bw = w * (0.68 + 0.18 * r());
        const by = h * (0.08 + k * (0.84 / nb)) + (r() - 0.3) * 6 * SC, bh = h * (0.84 / nb) * (0.9 + 0.25 * r());
        c.fillStyle = rgba(cc, 0.94); c.beginPath();
        for (let q = 0; q <= 40; q++) { const f = q / 40; c.lineTo(bx + bw * f, by + (this.vn(f * 9 + k, ox) - 0.5) * 4 * SC); }
        for (let q = 0; q <= 40; q++) { const f = q / 40; c.lineTo(bx + bw + (this.vn(f * 9, oy + k) - 0.5) * 4 * SC, by + bh * f); }
        for (let q = 40; q >= 0; q--) { const f = q / 40; c.lineTo(bx + bw * f, by + bh + (this.vn(f * 9 + 4, ox + k) - 0.5) * 4 * SC); }
        c.closePath(); c.fill();
        for (let q = 0; q < Math.round(bw / (4 * SC)); q++) { const xx = bx + q * 4 * SC + r() * 2 * SC; brush(line(xx, by, xx + (r() - 0.5) * 2 * SC, by + bh, 10, 1.5 * SC), (3 + 4 * r()) * SC, jit(cc, 0.16), 0.3, 0.06); }
      }
      const ac = pal[Math.floor(r() * 5)], s = w * (0.07 + 0.05 * r()); c.fillStyle = rgba(this.mix(ac, [20, 20, 20], 0.3), 0.95); c.fillRect(w * (0.3 + 0.4 * r()), h * (0.3 + 0.4 * r()), s, s * (0.8 + 0.5 * r()));
      for (let k = 0; k < 3; k++) { c.strokeStyle = 'rgba(30,26,22,0.35)'; c.lineWidth = 0.6 * SC; c.beginPath(); const x0 = r() * w, y0 = r() * h; c.moveTo(x0, y0); c.lineTo(x0 + (r() - 0.5) * w * 0.4, y0 + (r() - 0.5) * h * 0.3); c.stroke(); }
      relief = 0.7;
    }
    if (!sealed && p.unplanned) { const dk = this.mix(pal[Math.floor(r() * 5)], [20, 18, 16], 0.35); for (let k = 0; k < 40; k++) { const x = w * (0.2 + 0.6 * r()) + (r() - 0.5) * w * 0.5 * r(), y = h * (0.15 + 0.7 * r()), s2 = (0.5 + 3 * Math.pow(r(), 3)) * SC; c.fillStyle = rgba(dk, 0.85); c.beginPath(); c.arc(x, y, s2, 0, 6.283); c.fill(); g.fillStyle = 'rgba(255,255,255,0.4)'; g.beginPath(); g.arc(x, y, s2, 0, 6.283); g.fill(); } }
    if (!sealed && !p.noMarks && p.marks && p.marks.length) for (const mk of p.marks) { const cc = pal[mk[4] % pal.length], L2 = mk[3] * Math.min(w, h), x = mk[0] * w, y = mk[1] * h; brush(line(x - Math.cos(mk[2]) * L2 / 2, y - Math.sin(mk[2]) * L2 / 2, x + Math.cos(mk[2]) * L2 / 2, y + Math.sin(mk[2]) * L2 / 2, 8, 1 * SC), Math.min(w, h) * 0.045, cc, 0.95, 0.5, [this.mix(cc, [30, 26, 22], 0.25), this.mix(cc, [255, 250, 240], 0.3)]); }
    // light the paint, then canvas grain
    const ci = c.getImageData(0, 0, w, h), hd = g.getImageData(0, 0, w, h).data, D = ci.data;
    const H = new Float32Array(w * h); for (let i = 0; i < w * h; i++) H[i] = hd[i * 4] / 255;
    const depth = relief * (1 + 1.2 * p.tex) / SC, lum = 0.95 + 0.12 * p.lum;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, gx = (H[i + 1] - H[i - 1]) * depth, gy = (H[i + w] - H[i - w]) * depth;
      const l = this.clamp(1 - gx * 0.8 - gy, 0.6, 1.35), spec = Math.max(0, -gx * 0.6 - gy * 0.8 - 0.3) * 55;
      const weave = (((x / SC | 0) % 3 === 0) || ((y / SC | 0) % 3 === 0) ? 4 : 0), n = (r() - 0.5) * 7;
      for (let ch = 0; ch < 3; ch++) D[i * 4 + ch] = this.clamp(D[i * 4 + ch] * l * lum + spec - weave + n, 0, 255);
    }
    c.putImageData(ci, 0, 0);
    if (!sealed && p.noteN) { c.strokeStyle = 'rgba(40,36,32,0.45)'; c.lineWidth = 0.7 * SC; for (let k = 0; k < p.noteN; k++) { const yy = h - (10 + k * 6) * SC, x1 = w * (0.35 + 0.4 * r()); c.beginPath(); for (let x = 8 * SC; x < x1; x += 1.5 * SC) c.lineTo(x, yy + Math.sin(x * 0.9 / SC + k) * 1.4 * SC + (r() - 0.5) * 0.6 * SC); c.stroke(); } }
    if (sealed) {
      c.strokeStyle = 'rgba(236,232,224,0.85)'; c.lineWidth = 3 * SC;
      c.beginPath(); c.moveTo(0, h * 0.46); c.lineTo(w, h * 0.54); c.moveTo(w * 0.48, 0); c.lineTo(w * 0.52, h); c.stroke();
      c.fillStyle = '#B4432C'; c.beginPath(); c.arc(w * 0.5, h * 0.5, 13 * SC, 0, 6.283); c.fill();
    }
    return col;
  }

  cardBB(ctx, p, x, y, w, alpha, rot, now) {
    if (w < 2 || alpha < 0.01) return;
    const img = this.painting(p, now), h = w * 1.25, pad = w * 0.065;
    ctx.save(); ctx.globalAlpha = this.clamp(alpha, 0, 1); ctx.translate(x, y); ctx.rotate(rot || 0);
    ctx.shadowColor = 'rgba(40,32,24,0.2)'; ctx.shadowBlur = Math.min(30, w * 0.12); ctx.shadowOffsetY = w * 0.05;
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    if (img) ctx.drawImage(img, -w / 2 + pad, -h / 2 + pad, w - pad * 2, h - pad * 2);
    else { ctx.fillStyle = this.rgb(this.mix(this.cat(p.cat).c, [240, 236, 228], 0.55)); ctx.fillRect(-w / 2 + pad, -h / 2 + pad, w - pad * 2, h - pad * 2); }
    ctx.strokeStyle = 'rgba(21,21,21,0.12)'; ctx.lineWidth = 1; ctx.strokeRect(-w / 2 + 0.5, -h / 2 + 0.5, w - 1, h - 1);
    ctx.restore();
  }

  cardQuad(ctx, p, C, alpha) {
    const dpr = this.dpr || 1, img = this.painting(p);
    const L = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    const Q = (u, v) => L(L(C[0], C[1], u), L(C[3], C[2], u), v);
    ctx.save(); ctx.globalAlpha = this.clamp(alpha, 0, 1);
    ctx.shadowColor = 'rgba(40,32,24,0.18)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); C.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    const pu = 0.065, pv = 0.052;
    if (img) {
      const S = 7, iw = img.width, ih = img.height;
      for (let k = 0; k < S; k++) {
        const u0 = pu + (1 - 2 * pu) * k / S, u1 = pu + (1 - 2 * pu) * (k + 1) / S;
        const TL = Q(u0, pv), TR = Q(Math.min(1 - pu, u1 + 0.004), pv), BL = Q(u0, 1 - pv);
        const sx = iw * k / S, sw = iw / S + 1.5;
        ctx.setTransform(dpr * (TR[0] - TL[0]) / sw, dpr * (TR[1] - TL[1]) / sw, dpr * (BL[0] - TL[0]) / ih, dpr * (BL[1] - TL[1]) / ih, dpr * TL[0], dpr * TL[1]);
        ctx.drawImage(img, sx, 0, Math.min(sw, iw - sx), ih, 0, 0, Math.min(sw, iw - sx), ih);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    } else {
      ctx.fillStyle = this.rgb(this.mix(this.cat(p.cat).c, [240, 236, 228], 0.55));
      const a = Q(pu, pv), b = Q(1 - pu, pv), c = Q(1 - pu, 1 - pv), d = Q(pu, 1 - pv);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  // ---------- intro: sphere of paintings ----------
  drawSphere(ctx, t, dt) {
    // a giant LIVED, with the paintings orbiting it on a tilted ring: back half behind the letters, front half in front
    const W = this.W, H = this.H, ms = this.state.mems, n = ms.length, cx = W * 0.5, cy = H * 0.42;
    let f = 0;
    if (this.flyT) { f = this.clamp((t - this.flyT) / 1.8, 0, 1); if (f >= 1 && !this.flyDone) { this.flyDone = true; this.flyT = null; this.veil = 1; this.setState({ stage: 'tunnel' }); } }
    const fe = f * f * (3 - 2 * f);
    const P = this.props || {}, pn = (k, d) => (P[k] === undefined || P[k] === null || P[k] === '' ? d : +P[k]);
    this.syaw = (this.syaw || 0) + dt * (0.09 * pn('ringSpeed', 100) / 100 + 2.2 * fe);
    const tx = this.mx > -999 ? (this.mx - cx) / W : 0, ty = this.mx > -999 ? (this.my - cy) / H : 0;
    this.stx = (this.stx || 0) + (tx - (this.stx || 0)) * 0.05; this.sty = (this.sty || 0) + (ty - (this.sty || 0)) * 0.05;
    const RR = 1.45 * (1 + 1.6 * fe), D = 5.2, roll = -0.1 + this.stx * 0.1, pit = (pn('ringTilt', 30) * Math.PI / 180 * 0.57 + this.sty * 0.2) * (1 - fe);
    const K = Math.min(W * 0.43, H * 0.8) / 1.45 * (1 + 0.8 * fe) * pn('ringSize', 100) / 100;
    const cr = Math.cos(roll), sr = Math.sin(roll), cp = Math.cos(pit), sp = Math.sin(pit);
    const proj = (x, y, z) => { const y1 = y * cp - z * sp, z1 = y * sp + z * cp; const x2 = x * cr - y1 * sr, y2 = x * sr + y1 * cr; const s = D / (D - z1); return [cx + x2 * s * K, cy - y2 * s * K, z1]; };
    const items = ms.map((m, i) => {
      const a = this.syaw + i / n * 6.283, ca = Math.cos(a), sa = Math.sin(a);
      const hw = 0.1 * pn('cardSize', 100) / 100 * (0.75 + 0.5 * m.sig), hh = hw * 1.25, bob = Math.sin(t * 0.6 + i * 1.3) * 0.03;
      const px = ca * RR, pz = sa * RR, tX = -sa, tZ = ca; // tangent
      const C = [proj(px - tX * hw, hh + bob, pz - tZ * hw), proj(px + tX * hw, hh + bob, pz + tZ * hw), proj(px + tX * hw, -hh + bob, pz + tZ * hw), proj(px - tX * hw, -hh + bob, pz - tZ * hw)];
      const c0 = proj(px, bob, pz);
      return { m, i, C, z: c0[2], X: c0[0], Y: c0[1] };
    }).sort((a, b) => a.z - b.z);
    const drawCard = (o) => {
      const depth = (o.z / RR + 1) / 2, al = (0.55 + 0.45 * depth) * (1 - 0.6 * Math.max(0, fe - 0.6) / 0.4);
      // keep cards upright-facing: flip corner order when we see the back
      const C = o.C, cross = (C[1][0] - C[0][0]) * (C[3][1] - C[0][1]) - (C[1][1] - C[0][1]) * (C[3][0] - C[0][0]);
      const Q = cross < 0 ? [C[1], C[0], C[3], C[2]] : C;
      this.cardQuad(ctx, this.pp(o.m), Q.map((q) => [q[0], q[1]]), al);
      if (!this.flyT && o.z > 0.2) { const w = Math.abs(C[1][0] - C[0][0]); this.hits.push({ id: o.m.id, x: o.X, y: o.Y, rx: Math.max(10, w / 2), ry: Math.abs(C[3][1] - C[0][1]) / 2, R: w / 2 }); }
    };
    // the faint orbit line
    if (P.orbitLine !== false) { ctx.save(); ctx.strokeStyle = 'rgba(21,21,21,' + (0.12 * (1 - fe)).toFixed(3) + ')'; ctx.lineWidth = 1; ctx.beginPath();
    for (let k = 0; k <= 120; k++) { const a = k / 120 * 6.283, q = proj(Math.cos(a) * RR, 0, Math.sin(a) * RR); k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); } ctx.stroke(); ctx.restore(); }
    const back = items.filter((o) => o.z < 0), front = items.filter((o) => o.z >= 0);
    back.forEach(drawCard);
    // the word
    const word = P.introWord === undefined || P.introWord === null ? 'LIVED.' : String(P.introWord), tag = P.introTagline === undefined || P.introTagline === null ? 'Where did your time go?' : String(P.introTagline), wf = P.wordFont || 'Serif';
    const fs = Math.min(W * 0.19, H * 0.29) * pn('wordSize', 100) / 100 * Math.min(1, 6.5 / Math.max(3, word.length)) * (1 + 1.2 * fe), ta = Math.max(0, 1 - fe * 1.6);
    ctx.save(); ctx.globalAlpha = ta; ctx.fillStyle = P.wordColor || '#151515'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = wf === 'Sans' ? '500 ' + Math.round(fs * 0.86) + 'px "Inter Tight", sans-serif' : (wf === 'Serif italic' ? 'italic ' : '') + '400 ' + Math.round(fs) + 'px "Instrument Serif", serif';
    if (ctx.letterSpacing !== undefined) ctx.letterSpacing = (-fs * 0.03) + 'px';
    ctx.translate(cx + this.stx * -14, cy + fs * 0.33 + this.sty * -8); ctx.rotate(-0.0);
    ctx.fillText(word, 0, 0);
    if (ctx.letterSpacing !== undefined) ctx.letterSpacing = '0px';
    ctx.font = 'italic ' + Math.round(Math.max(18, fs * 0.085)) + 'px "Instrument Serif", serif'; ctx.fillStyle = 'rgba(21,21,21,0.72)';
    if (tag) ctx.fillText(tag, 0, fs * 0.2);
    ctx.restore();
    front.forEach(drawCard);
    // name the moment passing closest
    if (!this.flyT && front.length) {
      const o = front[front.length - 1], lx = Math.max(o.C[0][0], o.C[1][0]) + 14, ly = Math.min(o.C[0][1], o.C[1][1]) + 14;
      ctx.font = '400 13px "Inter Tight", sans-serif'; ctx.fillStyle = 'rgba(21,21,21,0.75)';
      ctx.beginPath(); ctx.arc(lx, ly - 4, 2.4, 0, 6.283); ctx.fill();
      ctx.fillText(this.locked(o.m) ? 'Sealed' : o.m.title, lx + 9, ly);
      ctx.font = '400 10px "JetBrains Mono", monospace'; ctx.fillStyle = 'rgba(21,21,21,0.45)'; ctx.fillText(this.agoWord(o.m.date).toUpperCase(), lx + 9, ly + 15);
    }
  }

  // ---------- home: curved band of paintings ----------
  drawTunnel(ctx, t, dt) {
    const W = this.W, H = this.H, ms = this.state.mems, n = ms.length;
    this.tv = (this.tv || 0) * Math.pow(0.08, dt);
    this.toff = (this.toff || 0) + (this.tv + 0.035) * dt;
    const K = Math.min(W * 0.4, H * 0.62), cx = W * 0.5, cy = H * 0.5, F = 1, Rc = 1, cw = 0.2, ch = cw * 1.25, step = cw * 1.12, yb = 0.27;
    const k0 = Math.floor((-1.45 - this.toff) / step), k1 = Math.ceil((1.45 - this.toff) / step);
    const list = [];
    for (let k = k0; k <= k1; k++) {
      const th = k * step + this.toff; if (Math.abs(th) > 1.42) continue;
      const m = ms[((k % n) + n) % n];
      const C = [0, 1, 2, 3].map((q) => {
        const du = q === 0 || q === 3 ? -cw / 2 : cw / 2, dv = q < 2 ? -ch / 2 : ch / 2;
        const X = Math.sin(th) * Rc + Math.cos(th) * du, Z = Math.cos(th) * Rc - Math.sin(th) * du, Y = yb + dv + Math.sin(th * 3 + t * 0.4) * 0.012;
        return [cx + X / Z * F * K, cy + Y / Z * F * K];
      });
      list.push({ m, th, C });
    }
    list.sort((a, b) => Math.abs(a.th) - Math.abs(b.th));
    for (const o of list) {
      const hv = this.state.hover === o.m.id;
      const a = this.clamp((1.42 - Math.abs(o.th)) / 0.25, 0, 1);
      let C = o.C;
      if (hv) { const mx = (C[0][0] + C[2][0]) / 2, my = (C[0][1] + C[2][1]) / 2; C = C.map((q) => [mx + (q[0] - mx) * 1.06, my + (q[1] - my) * 1.06 - 10]); }
      this.cardQuad(ctx, this.pp(o.m), C, a);
      const xs = C.map((q) => q[0]), ys = C.map((q) => q[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      if (a > 0.5) this.hits.push({ id: o.m.id, x: (x0 + x1) / 2, y: (y0 + y1) / 2, rx: (x1 - x0) / 2, ry: (y1 - y0) / 2, R: (x1 - x0) / 2, box: true });
    }
  }

  homeItems() {
    const ms = this.state.mems;
    const key = ms.length + ':' + ms.map((m) => m.id).join(',').length + ':' + this.state.tick;
    if (this.hiKey === key) return this.hi;
    const recent = ms.slice().sort((a, b) => b.date - a.date).slice(0, 9);
    const sig = ms.filter((m) => recent.indexOf(m) < 0).sort((a, b) => b.sig - a.sig).slice(0, 5);
    this.hi = recent.concat(sig); this.hiKey = key;
    return this.hi;
  }

  drawHome(ctx, t) {
    const W = this.W, H = this.H, items = this.homeItems(), md = Math.min(W, H);
    const cx0 = W * 0.72, cy0 = H * 0.53, out = [];
    items.forEach((m, i) => {
      const a = i * 2.39996 + 0.9, rr = md * 0.115 * Math.sqrt(i + 0.6), z = 0.6 + 0.8 * this.hash(i, 4);
      let x = cx0 + Math.cos(a) * rr * 1.25 + Math.sin(t * 0.21 + i) * 12, y = cy0 + Math.sin(a) * rr * 0.86 + Math.cos(t * 0.27 + i * 1.3) * 14;
      if (this.mx > -999) { x += (this.mx - W / 2) * 0.018 * z; y += (this.my - H / 2) * 0.018 * z; }
      const d0 = this.disp[m.id] || [0, 0];
      let tx = 0, ty = 0;
      if (this.mx > -999) { const dx = x - this.mx, dy = y - this.my, d = Math.hypot(dx, dy); if (d < 170 && d > 1) { const f = (170 - d) / 170; tx = dx / d * f * 46; ty = dy / d * f * 46; } }
      d0[0] += (tx - d0[0]) * 0.08; d0[1] += (ty - d0[1]) * 0.08; this.disp[m.id] = d0;
      x += d0[0]; y += d0[1];
      if (x > W - 40 || y < 70 || y > H - 50) { x = this.clamp(x, 60, W - 60); y = this.clamp(y, 90, H - 70); }
      const p = this.vis(m, 0), hv = this.state.hover === m.id;
      const R = md * 0.042 * p.size * z * (1 + 0.025 * Math.sin(t * 1.1 + i * 2)) * (hv ? 1.1 : 1);
      out.push({ m, p, x, y, R, rot: Math.sin(t * 0.18 + i) * 0.14, z });
    });
    out.sort((a, b) => a.z - b.z);
    for (const o of out) {
      const r = this.drawObj(ctx, o.p, o.x, o.y, o.R, 0.55 + 0.45 * o.z, o.rot, this.lightDir(o.x, o.y));
      this.hits.push({ id: o.m.id, x: o.x, y: o.y, rx: r.rx, ry: r.ry, R: o.R });
    }
  }

  // ---------- capture ----------
  sendWash(k) {
    const el = document.querySelector('[data-lv-kind]'), cv = document.querySelector('[data-lv-cv]'), now = performance.now() / 1000;
    let x = 0, y = 0; if (el && cv) { const r = el.getBoundingClientRect(), cr = cv.getBoundingClientRect(); x = r.left + 5 - cr.left; y = r.top + r.height / 2 - cr.top; }
    this.wash = { k, c: this.cat(k).c, x, y, t0: now, applied: false };
  }
  capGeom() {
    const d = this.draft, W = this.W, H = this.H, md = Math.min(W, H);
    const mob = W <= 760, cx = mob ? W * 0.5 : W < 1100 ? W * 0.66 : W * 0.62, cy = mob ? H * 0.28 : H * 0.46;
    let ph = (mob ? Math.min(H * 0.3, W * 0.5) : md * 0.46) * (0.6 + 0.6 * d.sig), pw = ph * (0.55 + 0.9 * d.felt);
    if (mob && pw > W * 0.7) { ph *= W * 0.7 / pw; pw = W * 0.7; }
    return { cx, cy, rx: pw / 2, ry: ph / 2, R: ph / 2, base: md * 0.16, md };
  }
  sunPos(g) { const d = this.draft; return [g.cx + Math.cos(d.sunA) * g.base * d.sunD, g.cy + Math.sin(d.sunA) * g.base * d.sunD]; }
  updateLum(g) { const s = this.sunPos(g), dist = Math.hypot(s[0] - g.cx, s[1] - g.cy); this.draft.lum = this.clamp(1 - (dist - g.R * 0.8) / (g.base * 2.7), 0, 1); }
  draftMem() { const d = this.draft; return { cat: d.cat || 'between', felt: d.felt, intensity: d.intensity, lum: d.lum, seed: d.seed, actual: d.actual, planned: d.planned, note: d.note, marks: d.marks, sealedUntil: null }; }

  palOf(k) { const P = { people: [[176, 84, 60], [222, 168, 150], [110, 40, 34], [236, 226, 210], [120, 140, 160]], making: [[196, 150, 62], [112, 112, 58], [42, 58, 92], [236, 228, 208], [170, 92, 52]], learning: [[34, 50, 92], [96, 124, 160], [228, 230, 226], [168, 98, 64], [150, 152, 156]], work: [[62, 62, 64], [140, 140, 138], [198, 194, 186], [236, 234, 228], [170, 150, 110]], outside: [[138, 160, 130], [78, 104, 72], [220, 206, 168], [170, 190, 196], [120, 92, 62]], rest: [[170, 150, 180], [226, 196, 186], [240, 232, 222], [140, 110, 130], [140, 170, 168]], between: [[232, 228, 220], [180, 174, 166], [210, 206, 198], [80, 78, 76], [196, 190, 180]] }; return P[k] || P.between; }
  drawPaintingRect(ctx, img, x, y, w, h, alpha) {
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.shadowColor = 'rgba(40,32,24,0.25)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 14;
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x - w / 2, y - h / 2, w, h);
    ctx.shadowColor = 'transparent';
    if (img) ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
    ctx.strokeStyle = 'rgba(21,21,21,0.18)'; ctx.lineWidth = 1; ctx.strokeRect(x - w / 2 + 0.5, y - h / 2 + 0.5, w - 1, h - 1);
    ctx.restore();
  }

  drawCapture(ctx, t, dt) {
    const g = this.capGeom(), d = this.draft;
    if (this.fly) {
      const f = this.ease((t - this.fly.t0) / 0.95);
      const x = g.cx + (this.W * 0.92 - g.cx) * f, y = g.cy + (this.H * 0.12 - g.cy) * f * f, k = 1 - 0.88 * f;
      ctx.save(); ctx.translate(x, y); ctx.rotate(f * 0.6); this.drawPaintingRect(ctx, this.fly.img, 0, 0, g.rx * 2 * k, g.ry * 2 * k, 1 - f * 0.5); ctx.restore();
      if (f >= 1) { const fl = this.fly; this.fly = null; fl.done(); }
      return;
    }
    const rev = this.state.revisit ? this.state.mems.find((m) => m.id === this.state.revisit) : null;
    if (rev) {
      ctx.save(); ctx.globalAlpha = 0.55; this.cardBB(ctx, this.pp(Object.assign({}, rev, { sealedUntil: null })), g.cx - g.rx - g.base * 1.5, g.cy + g.base * 0.4, g.base * 0.9, 1, -0.04, true); ctx.restore();
      ctx.font = '500 10px "JetBrains Mono", monospace'; ctx.fillStyle = 'rgba(21,21,21,0.55)'; ctx.textAlign = 'center';
      ctx.fillText(this.state.fromSeal ? 'WHEN YOU SEALED IT' : 'HOW IT WAS', g.cx - g.rx - g.base * 1.5, g.cy + g.base * 1.15); ctx.textAlign = 'left';
    }
    if (this.knead && this.knead.still > 0.25) d.intensity = Math.max(0, d.intensity - dt * 0.3);
    if (this.knead) this.knead.still += dt;
    this.updateLum(g);
    const x0 = g.cx - g.rx, y0 = g.cy - g.ry, w = g.rx * 2, h = g.ry * 2;
    // the painting builds up
    let img = null;
    if (d.cat) img = this.painting(Object.assign(this.pp(this.draftMem()), { mid: true, noMarks: true }), true);
    if (img !== this.lastCapImg) { this.prevCapImg = this.lastCapImg; this.lastCapImg = img; this.capFadeT = t; }
    const cf = this.clamp((t - (this.capFadeT || 0)) / 0.45, 0, 1);
    this.drawPaintingRect(ctx, null, g.cx, g.cy, w, h, 1);
    if (!d.cat) {
      ctx.save(); ctx.strokeStyle = 'rgba(21,21,21,0.08)'; ctx.lineWidth = 1;
      for (let k = 1; k < 8; k++) { ctx.beginPath(); ctx.moveTo(x0 + w * k / 8, y0 + 8); ctx.lineTo(x0 + w * k / 8, y0 + h - 8); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x0 + 8, y0 + h * k / 8); ctx.lineTo(x0 + w - 8, y0 + h * k / 8); ctx.stroke(); }
      ctx.font = 'italic 22px "Instrument Serif", serif'; ctx.fillStyle = 'rgba(21,21,21,0.5)'; ctx.textAlign = 'center';
      ctx.fillText('An empty canvas.', g.cx, g.cy - 6); ctx.font = '400 11px "JetBrains Mono", monospace';
      ctx.fillText('Add a colour beneath your entry to start painting.', g.cx, g.cy + 18); ctx.textAlign = 'left'; ctx.restore();
    } else {
      if (this.prevCapImg && cf < 1) { ctx.save(); ctx.globalAlpha = 1 - cf; ctx.drawImage(this.prevCapImg, x0, y0, w, h); ctx.restore(); }
      ctx.save(); ctx.globalAlpha = cf; ctx.drawImage(img, x0, y0, w, h); ctx.restore();
    }
    // your strokes, laid on top
    if (d.marks.length) {
      const pal = this.palOf(d.cat || 'between');
      ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
      for (const mk of d.marks) this.knifeMark(ctx, x0 + mk[0] * w, y0 + mk[1] * h, mk[2], mk[3] * Math.min(w, h), Math.min(w, h) * 0.045, pal[mk[4] % pal.length]);
      ctx.restore();
    }
    // a single wash of the chosen colour, carried in from the caption
    if (this.wash) {
      const W2 = this.wash, f = t - W2.t0, cc = W2.c;
      if (f < 0.5) { const e = this.ease(f / 0.5), px = W2.x + (x0 + w * 0.02 - W2.x) * e, py = W2.y + (g.cy - W2.y) * e - Math.sin(e * Math.PI) * 80; ctx.fillStyle = this.rgb(cc); ctx.beginPath(); ctx.arc(px, py, 5 + 5 * e, 0, 6.283); ctx.fill(); }
      else {
        if (!W2.applied) { W2.applied = true; d.cat = W2.k; this.dirty = true; this.setState({ tick: this.state.tick + 1 }); }
        const e = this.clamp((f - 0.5) / 1.1, 0, 1), band = w * 0.7, cx2 = x0 - band / 2 + (w + band) * this.ease(e);
        ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
        const gr = ctx.createLinearGradient(cx2 - band / 2, 0, cx2 + band / 2, 0); gr.addColorStop(0, this.rgb(cc, 0)); gr.addColorStop(0.45, this.rgb(cc, 0.55 * (1 - e * 0.6))); gr.addColorStop(1, this.rgb(cc, 0));
        ctx.fillStyle = gr; ctx.fillRect(x0, y0, w, h);
        const tail = ctx.createLinearGradient(x0, 0, cx2, 0); tail.addColorStop(0, this.rgb(cc, 0.12 * (1 - e))); tail.addColorStop(1, this.rgb(cc, 0)); ctx.fillStyle = tail; ctx.fillRect(x0, y0, Math.max(0, cx2 - x0), h);
        ctx.restore();
        if (e >= 1) this.wash = null;
      }
    }
    // light from the sun
    const sun = this.sunPos(g);
    if (d.lum > 0.05) {
      const lx = this.clamp(sun[0], x0, x0 + w), ly = this.clamp(sun[1], y0, y0 + h);
      const gl = ctx.createRadialGradient(lx, ly, 0, lx, ly, Math.max(w, h) * 0.9);
      gl.addColorStop(0, 'rgba(255,244,214,' + (0.45 * d.lum).toFixed(3) + ')'); gl.addColorStop(1, 'rgba(255,244,214,0)');
      ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = gl; ctx.fillRect(x0, y0, w, h); ctx.restore();
    }
    // the photo, taped on
    if (d.photo) {
      if (this.photoSrc !== d.photo) { this.photoSrc = d.photo; this.photoImg = new Image(); this.photoImg.src = d.photo; }
      const im = this.photoImg;
      if (im && im.complete && im.width) {
        const pw = Math.min(w, h) * 0.38, ph2 = pw * im.height / im.width;
        ctx.save(); ctx.translate(x0 + w - pw * 0.35, y0 + ph2 * 0.3); ctx.rotate(0.07);
        ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4;
        ctx.fillStyle = '#fbfaf6'; ctx.fillRect(-pw / 2 - 6, -ph2 / 2 - 6, pw + 12, ph2 + 20); ctx.shadowColor = 'transparent';
        ctx.drawImage(im, -pw / 2, -ph2 / 2, pw, ph2);
        ctx.fillStyle = 'rgba(232,222,196,0.8)'; ctx.rotate(-0.25); ctx.fillRect(-pw * 0.22, -ph2 / 2 - 14, pw * 0.44, 18);
        ctx.restore();
      }
    }
    // a seal, if it's being sealed away
    if (d.seal) {
      const sx = x0 + w - 34, sy = y0 + h - 30;
      ctx.save(); ctx.strokeStyle = 'rgba(160,52,34,0.75)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0, sy - 6); ctx.lineTo(x0 + w, sy + 6); ctx.stroke();
      ctx.fillStyle = '#B4432C'; ctx.beginPath(); for (let k = 0; k <= 24; k++) { const a = k / 24 * 6.283, r = 22 + 2.5 * Math.sin(a * 7); ctx.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r); } ctx.fill();
      ctx.fillStyle = 'rgba(255,230,210,0.85)'; ctx.font = '500 9px "JetBrains Mono", monospace'; ctx.textAlign = 'center'; ctx.fillText(d.seal >= 365 ? '1 YR' : d.seal >= 182 ? '6 MO' : '1 MO', sx, sy + 3); ctx.textAlign = 'left'; ctx.restore();
    }
    // title and note, pencilled underneath like the back of a canvas
    ctx.save(); ctx.fillStyle = 'rgba(21,21,21,0.78)'; ctx.font = 'italic 22px "Instrument Serif", serif'; ctx.textAlign = 'left';
    const ty = y0 + h + 30;
    if (d.title.trim()) ctx.fillText('“' + (d.title.length > 46 ? d.title.slice(0, 45) + '…' : d.title.trim()) + '”', x0, ty);
    ctx.font = '400 10px "JetBrains Mono", monospace'; ctx.fillStyle = 'rgba(21,21,21,0.5)';
    const facts = [d.cat ? this.cat(d.cat).label : null, this.durWord(d.actual), d.planned ? null : 'unplanned', d.note.trim() ? 'with a reflection' : null].filter(Boolean).join('  ·  ').toUpperCase();
    ctx.fillText(facts, x0, ty + 18); ctx.restore();
    // handles and sun
    ctx.setLineDash([2, 5]); ctx.strokeStyle = 'rgba(21,21,21,0.25)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(g.cx, g.cy); ctx.lineTo(sun[0], sun[1]); ctx.stroke(); ctx.setLineDash([]);
    const sg = ctx.createRadialGradient(sun[0], sun[1], 0, sun[0], sun[1], 46);
    sg.addColorStop(0, 'rgba(255,240,200,0.95)'); sg.addColorStop(0.35, 'rgba(250,214,140,0.55)'); sg.addColorStop(1, 'rgba(250,214,140,0)');
    ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sun[0], sun[1], 46, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#FFF6DF'; ctx.strokeStyle = '#151515'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(sun[0], sun[1], 10, 0, 6.283); ctx.fill(); ctx.stroke();
    const hs = [[g.cx - g.rx - 18, g.cy], [g.cx + g.rx + 18, g.cy], [g.cx, g.cy - g.ry - 20]];
    hs.forEach((hh, i) => {
      const on = this.drag && this.drag.k === i;
      ctx.fillStyle = on ? '#151515' : '#FFFFFF'; ctx.strokeStyle = '#151515'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(hh[0], hh[1], 9, 0, 6.283); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = on ? '#FFFFFF' : '#151515'; ctx.beginPath();
      if (i < 2) { ctx.moveTo(hh[0] - 4, hh[1]); ctx.lineTo(hh[0] + 4, hh[1]); } else { ctx.moveTo(hh[0], hh[1] - 4); ctx.lineTo(hh[0], hh[1] + 4); }
      ctx.stroke();
    });
    ctx.font = '500 10px "JetBrains Mono", monospace'; ctx.fillStyle = 'rgba(21,21,21,0.7)'; ctx.textAlign = 'center';
    ctx.fillText('SIGNIFICANCE · ' + this.sigWord(d.sig).toUpperCase(), g.cx, hs[2][1] - 18);
    ctx.fillText('LIGHT · ' + this.lumWord(d.lum).toUpperCase(), sun[0], sun[1] + 30);
    ctx.save(); ctx.translate(hs[1][0] + 22, g.cy); ctx.rotate(Math.PI / 2); ctx.fillText('FELT · ' + this.feltWord(d.felt).toUpperCase(), 0, 0); ctx.restore();
    ctx.textAlign = 'left';
    if (t - (this.lastCapUi || 0) > 0.18 && this.dirty) { this.lastCapUi = t; this.dirty = false; this.setState({ tick: this.state.tick + 1 }); }
  }

  knifeMark(ctx, x, y, a, L, wd, cc) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    const g = ctx.createLinearGradient(0, -wd / 2, 0, wd / 2);
    g.addColorStop(0, this.rgb(this.mix(cc, [255, 250, 240], 0.35))); g.addColorStop(0.25, this.rgb(cc)); g.addColorStop(0.85, this.rgb(this.mix(cc, [20, 18, 16], 0.25))); g.addColorStop(1, this.rgb(this.mix(cc, [20, 18, 16], 0.45)));
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-L / 2, -wd / 2 * 0.7); ctx.quadraticCurveTo(0, -wd / 2 * 1.1, L / 2, -wd / 2); ctx.lineTo(L / 2 + wd * 0.2, wd / 2); ctx.quadraticCurveTo(0, wd / 2 * 1.1, -L / 2, wd / 2 * 0.8); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1; ctx.beginPath(); for (let k = 0; k < 4; k++) { const yy = -wd / 2 + wd * (k + 0.5) / 4; ctx.moveTo(-L / 2 + 3, yy); ctx.lineTo(L / 2 - 3, yy + (k - 2) * 0.6); } ctx.stroke();
    ctx.restore();
  }

  // ---------- archive ----------
  values(m, mode) {
    if (mode === 1) return m.actual;
    if (mode === 2) return m.actual * Math.pow(2, (m.felt - 0.45) * 4);
    if (this.locked(m)) return 6;
    return (Math.pow(m.sig, 1.4) * (0.6 + 0.4 * m.lum) + 0.015) * 400;
  }
  packLayout(mode) {
    const W = this.W, H = this.H, ms = this.state.mems;
    const key = mode + '|' + W + 'x' + H + '|' + ms.length + '|' + this.state.tick;
    this.packCache = this.packCache || {};
    if (this.packCache[mode] && this.packCache[mode].key === key) return this.packCache[mode].pos;
    const vals = ms.map((m) => this.values(m, mode)), sum = vals.reduce((a, b) => a + b, 0) || 1;
    const A = 0.3 * W * H;
    const items = ms.map((m, i) => {
      const r = Math.max(7, Math.sqrt(A * vals[i] / sum / Math.PI));
      const e = mode === 1 ? 1 : 0.55 + 1.6 * m.felt;
      return { id: m.id, r, cr: r * Math.max(Math.sqrt(e), 1 / Math.sqrt(e)) * 0.92 + 4 };
    }).sort((a, b) => b.cr - a.cr);
    const placed = [];
    for (const it of items) {
      let ok = false;
      for (let k = 0; k < 6000 && !ok; k++) {
        const a = k * 0.27, rho = k ? 1.8 * Math.sqrt(k) * 4 : 0;
        const x = Math.cos(a) * rho * 1.5, y = Math.sin(a) * rho * 0.85;
        ok = placed.every((q) => Math.hypot(q.x - x, q.y - y) >= q.cr + it.cr);
        if (ok) { it.x = x; it.y = y; }
      }
      if (!ok) { it.x = 0; it.y = 0; }
      placed.push(it);
    }
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    placed.forEach((q) => { x0 = Math.min(x0, q.x - q.cr); x1 = Math.max(x1, q.x + q.cr); y0 = Math.min(y0, q.y - q.cr); y1 = Math.max(y1, q.y + q.cr); });
    const s = Math.min(1, (W * 0.78) / (x1 - x0), (H * 0.5) / (y1 - y0));
    const ox = W * 0.56 - (x0 + x1) / 2 * s, oy = H * 0.56 - (y0 + y1) / 2 * s;
    const pos = {};
    placed.forEach((q) => { pos[q.id] = { x: ox + q.x * s, y: oy + q.y * s, r: q.r * s }; });
    this.packCache[mode] = { key, pos };
    return pos;
  }

  stackLayout() {
    const ms = this.state.mems, key = ms.length + '|' + this.state.tick + '|' + ms.map((m) => m.id).join(',').length;
    if (this.slKey === key) return this.sl;
    const list = ms.slice().sort((a, b) => b.date - a.date), items = [], marks = [];
    let z = 0, prevMonth = null;
    list.forEach((m, i) => {
      if (i > 0) {
        const gap = (list[i - 1].date - m.date) / this.DAY;
        if (gap > 12) { const extra = Math.min(2.2, 0.5 + gap / 30); marks.push({ z: z + 0.5 + extra / 2, kind: 'gap', label: Math.round(gap) + ' days unrecorded' }); z += 1 + extra; }
        else z += 1;
      }
      const mo = new Date(m.date).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      if (mo !== prevMonth) { marks.push({ z: z - 0.45, kind: 'month', label: mo }); prevMonth = mo; }
      items.push({ m, z });
    });
    this.sl = { items, marks, total: z }; this.slKey = key;
    return this.sl;
  }

  drawArchive(ctx, t, dt) {
    const W = this.W, H = this.H, now = Date.now();
    const sc = document.querySelector('[data-lv-scroll]');
    const prog = sc ? sc.scrollTop / Math.max(1, sc.scrollHeight - sc.clientHeight) : 0;
    this.lensS += (this.state.lensV - this.lensS) * Math.min(1, dt * 5);
    const L = this.lensS, S = this.stackLayout();
    const camT = prog * S.total; this.camZ = this.camZ === undefined ? camT : this.camZ + (camT - this.camZ) * Math.min(1, dt * 7);
    const cam = this.camZ;
    const cap = document.querySelector('[data-lv-cap]'); if (cap) cap.style.opacity = String(L > 0.3 ? 1 : this.clamp(1 - cam * 1.4, 0, 1));
    // the corridor: front card bottom-left, receding to the upper right
    const fx = W * 0.47, fy = H * 0.57, bx = W * 0.86, by = H * 0.2, K = 0.32;
    const base = Math.min(H * 0.4, W * 0.23);
    const place = (z) => {
      if (z >= 0) { const s = 1 / (1 + z * K), u = 1 - s; return { x: fx + (bx - fx) * u, y: fy + (by - fy) * u, s, a: this.clamp(1 - (z - 12) / 4, 0, 1) }; }
      const s = 1 - z * 0.08; return { x: fx + z * W * 0.06, y: fy - z * H * 0.75, s, a: this.clamp(1 + z * 1.4, 0, 1) };
    };
    const spaceA = this.clamp(1 - L, 0, 1);
    // guide line through the corridor
    if (spaceA > 0.01) {
      ctx.save(); ctx.globalAlpha = spaceA;
      const p0 = place(Math.max(0, -cam + 0)), p1 = place(14);
      ctx.strokeStyle = 'rgba(21,21,21,0.18)'; ctx.lineWidth = 1; ctx.setLineDash([2, 5]);
      ctx.beginPath(); ctx.moveTo(fx, fy + base * 0.75); ctx.lineTo(p1.x, p1.y + base * 0.75 * p1.s); ctx.stroke(); ctx.setLineDash([]);
      for (const mk of S.marks) {
        const z = mk.z - cam; if (z < -0.3 || z > 13) continue;
        const p = place(z), a = this.clamp(z + 0.3, 0, 1) * p.a * (mk.kind === 'gap' ? 0.85 : 1);
        const y = p.y + base * 0.75 * p.s;
        ctx.fillStyle = 'rgba(21,21,21,' + (0.75 * a).toFixed(3) + ')'; ctx.strokeStyle = 'rgba(21,21,21,' + (0.4 * a).toFixed(3) + ')';
        if (mk.kind === 'month') {
          ctx.beginPath(); ctx.moveTo(p.x - base * 0.55 * p.s, y); ctx.lineTo(p.x - base * 0.55 * p.s, y + 10 + 8 * p.s); ctx.stroke();
          ctx.font = '500 ' + Math.round(9 + 4 * p.s) + 'px "JetBrains Mono", monospace'; ctx.fillText(mk.label.toUpperCase(), p.x - base * 0.55 * p.s + 6, y + 10 + 8 * p.s);
        } else {
          const w = base * p.s, h = w * 1.25;
          ctx.setLineDash([3, 4]); ctx.strokeRect(p.x - w / 2, p.y - h / 2, w, h); ctx.setLineDash([]);
          ctx.font = '400 ' + Math.round(9 + 3 * p.s) + 'px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
          ctx.fillText(mk.label.toUpperCase(), p.x, p.y + 4); ctx.textAlign = 'left';
        }
      }
      ctx.restore();
    }
    const P1 = L > 0.001 ? [null, this.packLayout(1), this.packLayout(2), this.packLayout(3)] : null;
    const draw = [];
    let focus = null, fd = 1e9;
    for (const it of S.items) {
      const z = it.z - cam, p = place(z);
      let x = p.x, y = p.y, w = base * p.s, a = p.a, depth = z;
      if (z > -0.5 && Math.abs(z) < fd) { fd = Math.abs(z); focus = it.m; }
      if (L > 0.001) {
        const lo = Math.max(1, Math.floor(L)), hi = Math.min(3, lo + 1), f = L <= 1 ? 0 : this.ease(L - lo);
        const qa = P1[lo][it.m.id], qb = P1[hi][it.m.id];
        const px = qa.x + (qb.x - qa.x) * f, py = qa.y + (qb.y - qa.y) * f, pw = (qa.r + (qb.r - qa.r) * f) * 1.22;
        const e = this.ease(Math.min(1, L));
        x += (px - x) * e; y += (py - y) * e; w += (pw - w) * e; a += (1 - a) * e; depth = depth * (1 - e) - e * pw;
      }
      if (a > 0.01 && w > 3) draw.push({ m: it.m, x, y, w, a, depth, z });
    }
    draw.sort((p, q) => q.depth - p.depth);
    for (const o of draw) {
      const hv = this.state.hover === o.m.id, w = o.w * (hv ? 1.05 : 1);
      this.cardBB(ctx, this.pp(o.m), o.x, o.y - (hv ? 6 : 0), w, o.a, L < 0.5 ? -0.025 * this.clamp(o.z, 0, 1) : 0, false);
      if (this.pulse && this.pulse.id === o.m.id && t - this.pulse.t < 4) { const k = ((t - this.pulse.t) % 1.3) / 1.3; ctx.strokeStyle = 'rgba(21,21,21,' + (0.6 * (1 - k)).toFixed(3) + ')'; ctx.lineWidth = 1.2; ctx.strokeRect(o.x - w / 2 - 6 - k * 20, o.y - w * 0.625 - 6 - k * 20, w + 12 + k * 40, w * 1.25 + 12 + k * 40); }
      if (L > 0.6 && o.w > 96) {
        ctx.font = '500 10px "JetBrains Mono", monospace'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(21,21,21,' + this.clamp((L - 0.6) * 2, 0, 0.8).toFixed(3) + ')';
        const tl = o.m.title.length > 24 ? o.m.title.slice(0, 23) + '…' : o.m.title;
        ctx.fillText(this.locked(o.m) ? 'SEALED' : tl.toUpperCase(), o.x, o.y + o.w * 0.625 + 16); ctx.textAlign = 'left';
      }
      if (o.a > 0.3 && (L > 0.5 || (o.z > -0.4 && o.z < 6))) this.hits.push({ id: o.m.id, x: o.x, y: o.y, rx: w / 2, ry: w * 0.625, R: w / 2, box: true });
    }
    // what's in front: label it
    if (spaceA > 0.05 && focus) {
      const lk = this.locked(focus), idx = S.items.findIndex((q) => q.m === focus);
      const a = spaceA * this.clamp(cam * 3, 0, 1) * this.clamp(1 - fd * 0.8, 0.8, 1);
      ctx.save(); ctx.globalAlpha = a;
      const x = 56, y = H * 0.5;
      ctx.fillStyle = 'rgba(21,21,21,0.55)'; ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.fillText(String(idx + 1).padStart(2, '0') + ' / ' + String(S.items.length).padStart(2, '0') + '  ·  ' + this.agoWord(focus.date).toUpperCase(), x, y);
      ctx.fillStyle = '#151515'; ctx.font = '400 40px "Instrument Serif", serif';
      const words = (lk ? 'A sealed moment' : focus.title).split(' '); let line = '', ly = y + 44;
      for (const wd of words) { const tl = line ? line + ' ' + wd : wd; if (ctx.measureText(tl).width > Math.min(360, fx - base / 2 - 90)) { ctx.fillText(line, x, ly); ly += 40; line = wd; } else line = tl; }
      ctx.fillText(line, x, ly);
      ctx.fillStyle = 'rgba(21,21,21,0.6)'; ctx.font = '400 12px "JetBrains Mono", monospace';
      ctx.fillText(lk ? 'opens ' + this.untilWord(focus.sealedUntil) : this.durWord(focus.actual) + '  ·  ' + this.feltWord(focus.felt), x, ly + 28);
      ctx.restore();
    }
    // time rail
    if (spaceA > 0.05) {
      const x = W - 40, y0 = 150, y1 = H - 150;
      ctx.globalAlpha = spaceA;
      ctx.strokeStyle = 'rgba(21,21,21,0.3)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke();
      for (const mk of S.marks) if (mk.kind === 'month') { const yy = y0 + (y1 - y0) * this.clamp(mk.z / S.total, 0, 1); ctx.beginPath(); ctx.moveTo(x - 4, yy); ctx.lineTo(x, yy); ctx.stroke(); }
      const yy = y0 + (y1 - y0) * prog;
      ctx.fillStyle = '#151515'; ctx.beginPath(); ctx.arc(x, yy, 4, 0, 6.283); ctx.fill();
      ctx.font = '500 10px "JetBrains Mono", monospace'; ctx.fillStyle = 'rgba(21,21,21,0.55)'; ctx.textAlign = 'right';
      ctx.fillText('NOW', x + 4, y0 - 12); ctx.fillText('OLDEST', x + 4, y1 + 20);
      ctx.textAlign = 'left'; ctx.globalAlpha = 1;
    }
  }

  // ---------- memory ----------
  memGeom() {
    const W = this.W, H = this.H, m = this.state.mems.find((q) => q.id === this.state.openId);
    return { m, x: W * 0.3, y: H * 0.5, w: Math.min(H * 0.48, W * 0.25) * (m ? 0.85 + 0.25 * m.sig : 1) };
  }
  tiltCard(ctx, p, x, y, w, alpha, yaw, pitch) {
    const h = w * 1.25, Fd = w * 3.2, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
      let X = a * w / 2, Y = b * h / 2, Z = 0;
      const x1 = X * cy + Z * sy, z1 = -X * sy + Z * cy;
      const y2 = Y * cp - z1 * sp, z2 = Y * sp + z1 * cp;
      const s = Fd / (Fd + z2);
      return [x + x1 * s, y + y2 * s];
    });
    this.cardQuad(ctx, p, C, alpha);
  }
  drawMemory(ctx, t) {
    const g = this.memGeom(), m = g.m; if (!m) return;
    const hp = (o) => Object.assign(this.pp(m, o), { hi: true });
    this.painting(hp(), true);
    const ty = this.mx > -999 ? this.clamp((this.mx - g.x) / this.W, -0.5, 0.5) * 0.5 : Math.sin(t * 0.4) * 0.08;
    const tp = this.mx > -999 ? this.clamp((this.my - g.y) / this.H, -0.5, 0.5) * -0.35 : 0;
    this.mty = (this.mty || 0) + (ty - (this.mty || 0)) * 0.06; this.mtp = (this.mtp || 0) + (tp - (this.mtp || 0)) * 0.06;
    const hist = m.history || [];
    if (m.sealDone && hist.length) {
      const h = hist[hist.length - 1], w = Math.min(this.H * 0.34, this.W * 0.16), x0 = this.W * 0.16, x1 = this.W * 0.37;
      this.painting(hp(h), true);
      this.tiltCard(ctx, hp(h), x0, g.y, w, 0.9, this.mty, this.mtp);
      this.tiltCard(ctx, hp(), x1, g.y, w, 1, this.mty, this.mtp);
      ctx.font = '500 10px "JetBrains Mono", monospace'; ctx.fillStyle = 'rgba(21,21,21,0.65)'; ctx.textAlign = 'center';
      ctx.fillText('WHEN YOU SEALED IT', x0, g.y + w * 0.78); ctx.fillText('NOW', x1, g.y + w * 0.78); ctx.textAlign = 'left';
      return;
    }
    this.tiltCard(ctx, hp(), g.x, g.y - (hist.length ? 30 : 0), g.w, 1, this.mty, this.mtp);
    if (hist.length) {
      const y = this.H - 86, n = hist.length + 1, gap = 84, x0 = g.x - (n - 1) * gap / 2;
      ctx.font = '500 10px "JetBrains Mono", monospace'; ctx.fillStyle = 'rgba(21,21,21,0.55)'; ctx.textAlign = 'center';
      ctx.fillText('HOW IT HAS CHANGED', g.x, y - 50);
      hist.concat([null]).forEach((h, i) => {
        const p = h ? this.pp(m, h) : this.pp(m);
        this.cardBB(ctx, p, x0 + i * gap, y, 44, 1, 0, true);
        ctx.fillStyle = 'rgba(21,21,21,0.6)'; ctx.fillText(h ? (h.label || this.agoWord(h.at)).toUpperCase() : 'NOW', x0 + i * gap, y + 46);
      });
      ctx.textAlign = 'left';
    }
  }

  drawZoom(ctx, t, f) {
    const z = this.zoom, m = this.state.mems.find((q) => q.id === z.id);
    if (!m) { this.zoom = null; return; }
    const mg = { x: this.W * 0.3, y: this.H * 0.5 - (m.history && m.history.length && !m.sealDone ? 30 : 0), w: Math.min(this.H * 0.48, this.W * 0.25) * (0.85 + 0.25 * m.sig) };
    const w0 = (z.R || 40) * 2;
    const x = z.x + (mg.x - z.x) * f, y = z.y + (mg.y - z.y) * f, w = w0 + (mg.w - w0) * f;
    this.cardBB(ctx, Object.assign(this.pp(m), { hi: f > 0.4 }), x, y, w, 1, (1 - f) * 0.05, f > 0.4);
    if (f >= 1) { this.zoom = null; this.setState({ view: 'memory', openId: m.id, hover: null }); }
  }

  insTop(o) {
    const ms = this.state.mems.filter((m) => !this.locked(m));
    if (o.mem) return ms.find((m) => m.id === o.mem);
    return ms.filter((m) => m.cat === o.cat).sort((a, b) => b.sig - a.sig)[0];
  }
  insImg(m) {
    this.iic = this.iic || {};
    if (!this.iic[m.id]) { try { this.iic[m.id] = this.painting(this.pp(m), true).toDataURL('image/jpeg', 0.85); } catch (e) { this.iic[m.id] = ''; } }
    return this.iic[m.id];
  }
  stripState(ms, o, f) {
    // returns per-memory {w (share), order key, on (highlight 0..1)} for an insight at progress f
    const e = this.ease(this.clamp((f - 0.3) / 0.7, 0, 1)), N = ms.length;
    const sum = (k) => ms.reduce((a, m) => a + this.values(m, k), 0);
    const s1 = sum(1), s2 = sum(2), s3 = sum(3);
    return ms.map((m, i) => {
      let w = 1 / N, ord = i, on = 1, lift = 0;
      if (o) {
        on = o.mem ? (m.id === o.mem ? 1 : 0) : (m.cat === o.cat ? 1 : 0);
        if (o.mode === 'tm' || o.mode === 'felt') ord = i + on * N * 2 * this.ease(this.clamp(f * 2.5, 0, 1));
        if (o.mode === 'tm') w = this.values(m, 1) / s1 * (1 - e) + this.values(m, 3) / s3 * e;
        else if (o.mode === 'felt') w = this.values(m, 1) / s1 * (1 - e) + this.values(m, 2) / s2 * e;
        else if (o.mode === 'plan') { w = this.values(m, 3) / s3; on = m.planned ? 0 : 1; ord = i + (m.planned ? 0 : N * 2) * e; }
        else if (o.mode === 'hist') { w = this.values(m, 3) / s3 * (m.id === o.mem ? 1 + 3 * e : 1); lift = m.id === o.mem ? e : 0; }
      }
      return { m, w, ord, on, lift };
    });
  }
  drawReflect(ctx, t) {
    const W = this.W, H = this.H, sc = document.querySelector('[data-lv-rscroll]'); if (!sc) return;
    const ins = this.insights(), n = ins.length, vh = sc.clientHeight;
    const story = (n + 1) * 1.4 * vh + 0.6 * vh - vh, pos = sc.scrollTop / Math.max(1, story);
    const fade = this.clamp(1 - (sc.scrollTop - story) / (vh * 0.5), 0, 1);
    const seg = this.clamp(pos, 0, 1) * (n + 0.999), k = Math.floor(seg), f = seg - k;
    const ms = this.state.mems.filter((m) => !this.locked(m)).sort((a, b) => a.date - b.date);
    const cur = k === 0 ? null : ins[k - 1], nxt = ins[k] || null;
    const pf = this.clamp((f - 0.12) / 0.55, 0, 1);
    let st = this.stripState(ms, cur, pf);
    if (f > 0.82 && nxt) { const b = this.ease((f - 0.82) / 0.18), st2 = this.stripState(ms, nxt, 0); st = st.map((q, i) => ({ m: q.m, w: q.w + (st2[i].w - q.w) * b, ord: q.ord + (st2[i].ord - q.ord) * b, on: q.on + (st2[i].on - q.on) * b, lift: q.lift * (1 - b) })); }
    // text blocks
    document.querySelectorAll('[data-ri]').forEach((el) => {
      const i = Number(el.getAttribute('data-ri')) + 1;
      let a = 0, y = 0;
      if (i === k) { a = this.clamp(f / 0.12, 0, 1) * this.clamp((0.9 - f) / 0.12, 0, 1); y = (1 - this.ease(this.clamp(f / 0.2, 0, 1))) * 40 - this.ease(this.clamp((f - 0.78) / 0.2, 0, 1)) * 40; }
      if (i === 0 && k === 0) a = this.clamp((0.9 - f) / 0.2, 0, 1);
      el.style.opacity = (a * fade).toFixed(3); el.style.transform = 'translateY(' + y.toFixed(1) + 'px)';
    });
    document.querySelectorAll('[data-ri-img]').forEach((el) => {
      const i = Number(el.getAttribute('data-ri-img')) + 1, g = i === k ? this.ease(this.clamp((f - 0.08) / 0.3, 0, 1)) : 0;
      el.style.width = (g * 1.9).toFixed(3) + 'em';
    });
    // the strip of paintings
    const x0 = 56, x1 = W - 56, y0 = H * 0.6, hh = H * 0.26, gap = 3;
    const order = st.slice().sort((a, b) => a.ord - b.ord), tot = order.reduce((a, q) => a + q.w, 0) || 1;
    let span = x1 - x0 - gap * (order.length - 1), x = x0;
    ctx.save(); ctx.globalAlpha = fade;
    const hot = [];
    for (const q of order) {
      const w = span * q.w / tot;
      const h = hh * (1 + 0.5 * q.lift), y = y0 + hh - h;
      if (w > 0.6) {
        const img = this.painting(this.pp(q.m));
        ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
        if (img) { const s = Math.max(w / img.width, h / img.height); ctx.drawImage(img, x + w / 2 - img.width * s / 2, y + h / 2 - img.height * s / 2, img.width * s, img.height * s); }
        else { ctx.fillStyle = this.rgb(this.cat(q.m.cat).c); ctx.fillRect(x, y, w, h); }
        const dim = 1 - q.on; if (dim > 0.01) { ctx.fillStyle = 'rgba(255,255,255,' + (0.78 * dim).toFixed(3) + ')'; ctx.fillRect(x, y, w, h); }
        ctx.restore();
        if (q.on > 0.5 && w > 2) hot.push([x, w, y]);
        this.hits.push({ id: q.m.id, x: x + w / 2, y: y + h / 2, rx: w / 2, ry: h / 2, R: w / 2, box: true });
      }
      x += w + gap;
    }
    // bracket over the highlighted tiles + share
    if (cur && hot.length) {
      const hx0 = Math.min(...hot.map((q) => q[0])), hx1 = Math.max(...hot.map((q) => q[0] + q[1])), hy = Math.min(...hot.map((q) => q[2])) - 14;
      const share = hot.reduce((a, q) => a + q[1], 0) / span;
      ctx.strokeStyle = 'rgba(21,21,21,0.7)'; ctx.lineWidth = 1;
      if (cur.mode !== 'plan' || pf > 0.5) { ctx.beginPath(); ctx.moveTo(hx0, hy + 6); ctx.lineTo(hx0, hy); ctx.lineTo(hx1, hy); ctx.lineTo(hx1, hy + 6); ctx.stroke(); }
      ctx.fillStyle = '#151515'; ctx.font = '400 34px "Instrument Serif", serif'; ctx.textAlign = 'left';
      const lx = this.clamp(hx0, x0, x1 - 120);
      ctx.fillText(Math.round(share * 100) + '%', lx, hy - 12);
    }
    const labs = { tm: ['BY THE CLOCK', 'IN MEMORY'], felt: ['HOW LONG IT LASTED', 'HOW LONG IT FELT'], plan: ['ALL YOUR MOMENTS', 'PLANNED  ·  UNPLANNED'], hist: ['THEN', 'NOW'] };
    const L = cur ? labs[cur.mode] : ['EVERY MOMENT YOU KEPT, OLDEST FIRST', 'EVERY MOMENT YOU KEPT, OLDEST FIRST'];
    ctx.font = '500 10px "JetBrains Mono", monospace'; ctx.textAlign = 'left';
    const lp = this.clamp((pf - 0.3) / 0.7, 0, 1);
    ctx.fillStyle = 'rgba(21,21,21,' + (0.65 * Math.abs(lp - 0.5) * 2).toFixed(3) + ')'; ctx.fillText(lp < 0.5 ? L[0] : L[1], x0, y0 + hh + 24);
    // progress ticks
    ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(21,21,21,0.5)'; ctx.fillText('SCROLL ↓', x1, y0 + hh + 24); ctx.textAlign = 'left';
    for (let i = 0; i <= n; i++) { ctx.fillStyle = i === k ? '#151515' : 'rgba(21,21,21,0.25)'; ctx.fillRect(x1 - 140 + i * 14, y0 + hh + 34, 10, 2); }
    ctx.restore();
  }

  // ---------- insights ----------
  insights() {
    const ms = this.state.mems.filter((m) => !this.locked(m));
    if (ms.length < 3) return [];
    const exp = (min) => this.clamp(Math.log10(Math.max(min, 3)) / Math.log10(600), 0, 1) * 0.85 + 0.05;
    const tot1 = ms.reduce((s, m) => s + this.values(m, 1), 0), tot3 = ms.reduce((s, m) => s + this.values(m, 3), 0);
    const st = this.CATS.map((c) => {
      const xs = ms.filter((m) => m.cat === c.k);
      return { c, n: xs.length, s1: xs.reduce((s, m) => s + this.values(m, 1), 0) / tot1, s3: xs.reduce((s, m) => s + this.values(m, 3), 0) / tot3, bias: xs.length ? xs.reduce((s, m) => s + (m.felt - exp(m.actual)), 0) / xs.length : 0, xs };
    }).filter((q) => q.n > 0);
    const pct = (v) => Math.round(v * 100) + '%';
    const rgb = (c) => 'rgb(' + c.join(',') + ')';
    const out = [];
    const dot = (o, c, sa, sb, la, lb, glow) => Object.assign(o, { a: Math.round(14 + 90 * Math.sqrt(sa)), b: Math.round(14 + 90 * Math.sqrt(sb)), colA: this.rgb(this.mix(c.c, [233, 230, 222], 0.45)), colB: rgb(c.c), la, lb, glow: glow ? '0 0 28px rgba(255,235,190,0.9)' : 'none' });
    const under = st.filter((q) => q.s1 < 0.15 && q.s3 > q.s1 * 1.8 && q.n >= 2).sort((a, b) => b.s3 / b.s1 - a.s3 / a.s1)[0];
    if (under) out.push(dot({ mode: 'tm', cat: under.c.k, split: under.c.ph, text: 'You spend relatively little time ' + under.c.ph + ', but those moments are among the ones you remember most.', evidence: under.c.label + ': ' + pct(under.s1) + ' of your recorded time · ' + pct(under.s3) + ' of what you remember (' + under.n + ' moments)' }, under.c, under.s1, under.s3, 'TIME', 'MEMORY', true));
    const over = st.filter((q) => q.s1 > 0.2 && q.s3 < q.s1 * 0.6).sort((a, b) => b.s1 - a.s1)[0];
    if (over) out.push(dot({ mode: 'tm', cat: over.c.k, split: over.c.ph, text: 'Time ' + over.c.ph + ' fills a large part of your days, but leaves much less behind.', evidence: over.c.label + ': ' + pct(over.s1) + ' of your recorded time · ' + pct(over.s3) + ' of what you remember' }, over.c, over.s1, over.s3, 'TIME', 'MEMORY', false));
    const sorted = ms.slice().sort((a, b) => b.sig - a.sig), top = sorted.slice(0, Math.max(3, Math.round(ms.length / 4)));
    const unpl = top.filter((m) => !m.planned);
    if (unpl.length / top.length >= 0.4) {
      const c = this.cat(unpl[0].cat);
      out.push(dot({ mode: 'plan', mem: unpl[0].id, cat: unpl[0].cat, split: 'meaningful', text: 'Some of your most meaningful moments were never planned.', evidence: unpl.length + ' of your ' + top.length + ' most meaningful moments were unplanned, like “' + unpl[0].title + '”.' }, c, (top.length - unpl.length) / top.length, unpl.length / top.length, 'PLANNED', 'UNPLANNED', true));
    }
    const fast = st.filter((q) => q.n >= 2 && q.bias < -0.18).sort((a, b) => a.bias - b.bias)[0];
    if (fast) out.push(dot({ mode: 'felt', cat: fast.c.k, split: fast.c.ph, text: 'Time ' + fast.c.ph + ' tends to feel shorter than it really lasts.', evidence: 'Across ' + fast.n + ' moments ' + fast.c.ph + ', how long they felt sat well below how long they took.' }, fast.c, 0.5, 0.18, 'LASTED', 'FELT', false));
    const slow = st.filter((q) => q.n >= 2 && q.bias > 0.18).sort((a, b) => b.bias - a.bias)[0];
    if (slow) out.push(dot({ mode: 'felt', cat: slow.c.k, split: slow.c.ph, text: 'Time ' + slow.c.ph + ' stretches: it feels far longer than the clock says.', evidence: 'Across ' + slow.n + ' moments ' + slow.c.ph + ', how long they felt sat well above how long they took.' }, slow.c, 0.18, 0.5, 'LASTED', 'FELT', false));
    const changed = ms.filter((m) => m.history && m.history.length);
    if (changed.length) {
      const m = changed[0], h = m.history[0], up = m.sig > h.sig;
      out.push(dot({ mode: 'hist', mem: m.id, cat: m.cat, split: '”', text: '“' + m.title + '” ' + (up ? 'has come to matter more' : 'has come to matter less') + ' than it did at the time.', evidence: 'You revisited it ' + this.agoWord(m.revisitedAt || m.history[m.history.length - 1].at) + '. The first version is kept in its history.' }, this.cat(m.cat), h.sig, m.sig, 'THEN', 'NOW', up));
    }
    return out;
  }

  startFly() { if (this.flyT || this.state.stage === 'tunnel') return; this.flyDone = false; this.flyT = performance.now() / 1000; this.setState({ hover: null }); }

  // ---------- actions ----------
  go(view, extra) {
    if (this.state.view === view && !extra) return;
    this.veil = 0.85; this.zoom = null; this.fly = null;
    this.setState(Object.assign({ view, prev: this.state.view === 'memory' ? this.state.prev : this.state.view, hover: null }, extra || {}));
  }
  openMem(id) {
    const h = this.hits.find((o) => o.id === id), mems = this.state.mems.map((m) => m.id === id ? Object.assign({}, m, { visits: (m.visits || 0) + 1 }) : m);
    this.saveMems(mems);
    const prev = this.state.view === 'memory' ? this.state.prev : this.state.view;
    if (h && (this.state.view === 'home' || this.state.view === 'archive')) { this.zoom = { id, x: h.x, y: h.y, R: h.R || 40, t0: performance.now() / 1000 }; this.setState({ mems, prev, hover: null }); }
    else this.go('memory', { openId: id, mems, prev });
  }
  startCapture(revId, fromSeal) {
    this.draft = this.newDraft();
    if (revId) {
      const m = this.state.mems.find((q) => q.id === revId);
      Object.assign(this.draft, { title: m.title, felt: m.felt, sig: m.sig, lum: m.lum, intensity: m.intensity, cat: m.cat, note: '', seed: m.seed, actual: m.actual, planned: m.planned, marks: [] });
      this.draft.sunD = 0.8 + (1 - m.lum) * 2.7;
    }
    this.go('capture', { revisit: revId || null, fromSeal: !!fromSeal, pick: null });
    setTimeout(() => { const n = document.querySelector('[data-lv-entry]'); if (n) n.value = this.draft.note || ''; const ti = document.querySelector('[data-lv-title-in]'); if (ti) ti.value = this.draft.title || ''; }, 60); this.wash = null;
    setTimeout(() => { const el = document.querySelector('[data-lv-entry]'); if (el) el.focus(); }, 650);
  }
  release() {
    const d = this.draft, now = Date.now();
    let mems = this.state.mems.slice(), id;
    if (this.state.revisit) {
      id = this.state.revisit;
      mems = mems.map((m) => {
        if (m.id !== id) return m;
        const prev = { at: now, felt: m.felt, sig: m.sig, lum: m.lum, intensity: m.intensity, label: this.state.fromSeal ? 'When you sealed it' : 'Before · ' + this.agoWord(m.revisitedAt || m.date) };
        const n = Object.assign({}, m, { marks: (m.marks || []).concat(d.marks).slice(-90), felt: d.felt, sig: d.sig, lum: d.lum, intensity: d.intensity, history: (m.history || []).concat([prev]), revisitedAt: now });
        if (d.note.trim()) n.note = m.note ? m.note + '\n\nLater: ' + d.note.trim() : d.note.trim();
        if (this.state.fromSeal) { n.sealedUntil = null; n.sealDone = true; n.openEarly = false; }
        
        return n;
      });
    } else {
      const parts = d.date.split('-').map(Number), dt = new Date(parts[0], parts[1] - 1, parts[2]);
      const today = new Date(); let date = dt.getTime() + (dt.toDateString() === today.toDateString() ? (today.getHours() * 60 + today.getMinutes()) * 60000 - 60000 : 18 * 3600000);
      if (!isFinite(date)) date = now;
      id = 'm' + now.toString(36);
      mems.unshift({ id, marks: d.marks.slice(), title: d.title.trim() || 'An unnamed moment', date: Math.min(date, now), cat: d.cat || 'between', actual: d.actual, felt: d.felt, sig: d.sig, lum: d.lum, intensity: d.intensity, planned: d.planned, note: d.note.trim(), photo: d.photo, seed: d.seed, history: [], sealedUntil: d.seal ? now + d.seal * this.DAY : null, sealDone: false, sample: false, visits: 0 });
    }
    const ok = this.saveMems(mems);
    const g = this.capGeom();
    this.fly = { t0: performance.now() / 1000, img: this.lastCapImg,
      done: () => {
        if (this.state.revisit) { this.go('memory', { mems, openId: id, revisit: null, fromSeal: false, tick: this.state.tick + 1 }); this.say('Updated. The earlier version is kept in its history.'); }
        else { this.pulse = { id, t: performance.now() / 1000 + 0.3 }; this.go('archive', { mems, lensV: 0, revisit: null, tick: this.state.tick + 1 }); if (ok) this.say(d.seal ? 'Sealed. It will open ' + this.untilWord(now + d.seal * this.DAY) + '.' : 'Released into the archive. It will soften as it ages.'); setTimeout(() => { const sc = document.querySelector('[data-lv-scroll]'); if (sc) sc.scrollTop = 0; }, 30); }
      } };
    this.setState({ mems });
  }
  readPhoto(file) {
    if (!file) return;
    const fr = new FileReader();
    fr.onload = () => {
      const im = new Image();
      im.onload = () => {
        const s = Math.min(1, 760 / Math.max(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        try { this.draft.photo = c.toDataURL('image/jpeg', 0.76); } catch (e) { this.draft.photo = null; }
        this.setState({ tick: this.state.tick + 1 });
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  }

  // ---------- pointer ----------
  isUi(e) { return e.target && e.target.closest && e.target.closest('button,input,textarea,label,summary,details,select,a,section,[aria-label="Ways of seeing your time"]'); }
  pointer(e) { const cv = document.querySelector('[data-lv-cv]'), r = cv ? cv.getBoundingClientRect() : { left: 0, top: 0 }; return [e.clientX - r.left, e.clientY - r.top]; }

  renderVals() {
    const s = this.state, v = s.view, d = this.draft, ms = s.mems;
    const chip = (on) => ({ bg: on ? '#151515' : 'transparent', ink: on ? '#FFFFFF' : '#151515', line: on ? '#151515' : 'rgba(21,21,21,0.25)', on: on ? 'true' : 'false' });
    const hm = s.hover ? ms.find((m) => m.id === s.hover) : null;
    const lockedH = hm && this.locked(hm);
    const open = s.openId ? ms.find((m) => m.id === s.openId) : null;
    const LR = Math.round(s.lensV);
    const lensNames = ['Lived space', 'Measured', 'Experienced', 'Remembered'];
    let lensKicker = 'The archive of passing moments', lensTitle = 'Every moment you kept, in the order it slipped away.', lensLine = 'Newest first. Scroll and each moment steps aside for the one before it. Dashed frames are the days you didn’t record.';
    const vis = ms.filter((m) => !this.locked(m));
    if (LR >= 1 && vis.length) {
      const tot = vis.reduce((a, m) => a + this.values(m, LR), 0), top = vis.slice().sort((a, b) => this.values(b, LR) - this.values(a, LR))[0];
      const share = Math.round(this.values(top, LR) / tot * 100);
      const ratio = vis.slice().sort((a, b) => this.values(b, 3) / this.values(b, 1) - this.values(a, 3) / this.values(a, 1))[0];
      if (LR === 1) { lensKicker = 'Measured time · sized by how long things lasted'; lensTitle = 'Where your time went.'; lensLine = '“' + top.title + '” takes ' + share + '% of the space. By the clock, “' + ratio.title + '” is almost nothing.'; }
      if (LR === 2) { lensKicker = 'Experienced time · sized by how long things felt'; lensTitle = 'How long it felt.'; lensLine = 'Waiting swells and good hours shrink. “' + top.title + '” now fills ' + share + '% of the space.'; }
      if (LR === 3) { lensKicker = 'Remembered time · sized by what it meant'; lensTitle = 'What actually stayed.'; lensLine = '“' + top.title + '” takes ' + share + '% of what you remember, though it lasted ' + this.durWord(top.actual) + '.'; }
    }
    const ins = this.insights();
    const sealedList = ms.filter((m) => m.sealedUntil || m.sealDone);
    const moreMoments = vis.filter((m) => s.more.indexOf(m.cat) >= 0).sort((a, b) => b.sig - a.sig).slice(0, 4);
    const fineDefs = [['Felt duration', 'felt', (x) => this.feltWord(x)], ['Significance', 'sig', (x) => this.sigWord(x)], ['Luminosity', 'lum', (x) => this.lumWord(x)], ['Intensity', 'intensity', (x) => this.texWord(x)]];
    const vals = {
      cursor: v === 'capture' && this.drag ? 'grabbing' : s.hover && (v === 'home' || v === 'archive' || v === 'reflect') ? 'pointer' : 'default',
      isHome: v === 'home', isSphere: v === 'home' && s.stage !== 'tunnel', isTunnel: v === 'home' && s.stage === 'tunnel',
      sphereOp: this.flyT ? 0 : 1, sphereCount: ms.length + ' moments in orbit',
      enter: () => this.startFly(), isCapture: v === 'capture', isArchive: v === 'archive', isMemory: v === 'memory' && !!open, isReflect: v === 'reflect',
      aria: v === 'archive' ? 'A spatial archive of ' + ms.length + ' moments as translucent objects, newest nearest. ' + lensNames[LR] + ' view.' : v === 'capture' ? 'The moment you are painting: ' + this.feltWord(d.felt) + ', ' + this.sigWord(d.sig) + ', ' + this.lumWord(d.lum) + ', ' + this.texWord(d.intensity) + '.' : 'Floating translucent objects, each one a remembered moment.',
      homeStat: ms.length + ' moments kept · the oldest from ' + this.agoWord(Math.min(...ms.map((m) => m.date))),
      nav: [['Today', 'home'], ['Archive', 'archive'], ['Reflect', 'reflect']].map(([label, k]) => ({ label, cur: v === k ? 'page' : 'false', line: v === k ? '#151515' : 'transparent', go: () => this.go(k, k === 'home' ? { stage: 'tunnel' } : null) })),
      capBg: v === 'capture' ? '#151515' : 'transparent', capInk: v === 'capture' ? '#FFFFFF' : '#151515',
      goHome: () => { this.flyT = null; this.flyDone = false; this.go('home', { stage: 'sphere' }); }, goArchive: () => this.go('archive'), goCapture: () => this.startCapture(null),
      tipOp: hm && !this.zoom ? 1 : 0,
      tip: { title: hm ? (lockedH ? 'Sealed' : hm.title) : '', sub: hm ? (lockedH ? 'opens ' + this.untilWord(hm.sealedUntil) : this.agoWord(hm.date) + ' · ' + this.durWord(hm.actual) + ' · ' + this.feltWord(hm.felt)) : '', note: hm && !lockedH && hm.note ? (hm.note.length > 90 ? hm.note.slice(0, 88) + '…' : hm.note) : '' },
      toast: s.toast, toastOp: s.toastOn ? 1 : 0,
      jr: (() => {
        const DUR = [[5, '5 min', '5 minutes'], [15, '15 min', '15 minutes'], [30, '30 min', '30 minutes'], [60, '1 hr', 'an hour'], [120, '2 hr', 'two hours'], [300, '5 hr', 'five hours'], [600, 'All day', 'all day']];
        const pk = s.pick || '', close = () => this.setState({ pick: null }), c = d.cat ? this.cat(d.cat) : null;
        const dd = new Date(d.date + 'T12:00'), dur = DUR.find((q) => q[0] === d.actual);
        const setDate = (v) => { d.date = v; this.setState({ pick: null, tick: s.tick + 1 }); }, iso = (t) => { const x = new Date(t), p2 = (n) => String(n).padStart(2, '0'); return x.getFullYear() + '-' + p2(x.getMonth() + 1) + '-' + p2(x.getDate()); };
        return {
          question: s.revisit ? 'What feels different about it now?' : 'What do you want to remember about today?',
          dateText: dd.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          durShort: dur ? dur[1] : this.durWord(d.actual),
          kindShort: c ? c.label : 'Add color', kindAria: c ? 'Its colour: ' + c.label + '. Change it' : 'Add color: what kind of moment was it?',
          kindDot: c ? 'rgb(' + c.c.join(',') + ')' : 'transparent', kindRing: c ? 'rgb(' + c.c.join(',') + ')' : '#9A5B34',
          kindInk: c ? 'rgba(21,21,21,0.85)' : '#9A5B34', kindLine: c ? 'rgba(21,21,21,0.25)' : 'rgba(154,91,52,0.55)',
          pickOpen: !!pk, dateIsOpen: pk === 'date', durIsOpen: pk === 'dur', kindIsOpen: pk === 'kind',
          dateOpen: pk === 'date' ? 'true' : 'false', durOpen: pk === 'dur' ? 'true' : 'false', kindOpen: pk === 'kind' ? 'true' : 'false',
          openDate: () => this.setState({ pick: pk === 'date' ? null : 'date' }), openDur: () => this.setState({ pick: pk === 'dur' ? null : 'dur' }), openKind: () => this.setState({ pick: pk === 'kind' ? null : 'kind' }), closePick: close,
          today: () => setDate(iso(Date.now())), yesterday: () => setDate(iso(Date.now() - 864e5)), onDate: (e) => { if (e.currentTarget.value) setDate(e.currentTarget.value); },
          durs: DUR.map(([m, sh, long]) => ({ text: long.charAt(0).toUpperCase() + long.slice(1), on: d.actual === m ? 'true' : 'false', bg: d.actual === m ? 'rgba(21,21,21,0.06)' : 'transparent', pick: () => { d.actual = m; this.setState({ pick: null, tick: s.tick + 1 }); } })),
          kinds: this.CATS.map((k) => ({ label: k.label, color: 'rgb(' + k.c.join(',') + ')', on: d.cat === k.k ? 'true' : 'false', bg: d.cat === k.k ? 'rgba(21,21,21,0.06)' : 'transparent', pick: () => { this.setState({ pick: null }); this.sendWash(k.k); } })),
        };
      })(),
      capKicker: s.revisit ? (s.fromSeal ? 'Opened · how does it feel now?' : 'Revisit · how does it feel now?') : 'Capture a moment',
      revisiting: !!s.revisit, notRevisiting: !s.revisit,
      dTitle: d.title, onTitle: (e) => { d.title = e.currentTarget.value; },
      dDate: d.date, onDate: (e) => { d.date = e.currentTarget.value || d.date; },
      durChips: [[5, '5 min'], [15, '15 min'], [30, '30 min'], [60, '1 hour'], [120, '2 hours'], [300, '5 hours'], [600, 'All day']].map(([m, label]) => Object.assign(chip(d.actual === m), { label, pick: () => { d.actual = m; this.setState({ tick: s.tick + 1 }); } })),
      catChips: this.CATS.map((c) => Object.assign(chip(d.cat === c.k), { label: c.label, color: 'rgb(' + c.c.join(',') + ')', pick: () => { d.cat = c.k; this.setState({ tick: s.tick + 1 }); } })),
      planChips: [['Planned', true], ['Unplanned', false]].map(([label, val]) => Object.assign(chip(d.planned === val), { label, pick: () => { d.planned = val; this.setState({ tick: s.tick + 1 }); } })),
      noteLabel: s.revisit ? 'What changed? (optional)' : 'A reflection',
      dNote: d.note, onNote: (e) => { d.note = e.currentTarget.value; },
      photoLabel: d.photo ? 'Change photo' : 'Add a photo', hasPhoto: !!d.photo, dPhoto: d.photo || '',
      onPhoto: (e) => this.readPhoto(e.currentTarget.files && e.currentTarget.files[0]),
      sealChips: [['Not sealed', 0], ['1 month', 30], ['6 months', 182], ['1 year', 365]].map(([label, n]) => Object.assign(chip(d.seal === n), { label, pick: () => { d.seal = n; this.setState({ tick: s.tick + 1 }); } })),
      fine: fineDefs.map(([label, k, w]) => ({ label, word: w(d[k]), v: Math.round(d[k] * 100), set: (e) => { d[k] = Number(e.currentTarget.value) / 100; if (k === 'lum') d.sunD = 0.8 + (1 - d.lum) * 2.7; this.setState({ tick: s.tick + 1 }); } })),
      gestures: [
        { k: 'Stretch', how: 'Drag the side handles. A wider canvas means it felt longer.', word: this.feltWord(d.felt) },
        { k: 'Grow', how: 'Drag the top handle. A bigger canvas means it mattered more.', word: this.sigWord(d.sig) },
        { k: 'Light', how: 'Move the small sun closer and the painting glows.', word: this.lumWord(d.lum) },
        { k: 'Paint', how: 'Scribble on the canvas to lay on thick strokes of paint.', word: this.texWord(d.intensity) }
      ],
      releaseLabel: s.revisit ? 'Save how it feels now' : d.seal ? 'Seal it away' : 'Release into the archive',
      release: () => this.release(),
      cancel: () => { const r = s.revisit; this.go(r ? 'memory' : (s.prev && s.prev !== 'capture' ? s.prev : 'home'), r ? { openId: r, revisit: null } : { revisit: null }); },
      arcH: Math.round(100 + this.stackLayout().total * 32) + 'vh',
      arcOv: s.lensV > 0.02 ? 'hidden' : 'auto',
      lensKicker, lensTitle, lensLine,
      arcHint: s.lensV > 0.02 ? 'Drag the slider to morph between them' : 'Scroll to travel back · hover to preview · click to open',
      lenses: lensNames.map((label, i) => ({ label, on: LR === i ? 'true' : 'false', bg: LR === i ? '#151515' : 'transparent', ink: LR === i ? '#FFFFFF' : '#151515', pick: () => this.setState({ lensV: i }) })),
      lensRaw: Math.round(s.lensV * 100), onLens: (e) => this.setState({ lensV: Number(e.currentTarget.value) / 100 }),
      backLabel: s.prev === 'archive' ? 'Back to the archive' : s.prev === 'reflect' ? 'Back to reflect' : 'Back',
      back: () => this.go(s.prev && s.prev !== 'memory' && s.prev !== 'capture' ? s.prev : 'archive'),
      revisit: () => open && this.startCapture(open.id, false),
      openSeal: () => { if (!open) return; this.startCapture(open.id, true); },
      reflCount: vis.length,
      insights: ins.map((o, i) => { let k = o.text.indexOf(o.split); k = k < 0 ? o.text.length : k + o.split.length; const top = this.insTop(o); return Object.assign({}, o, { i, num: String(i + 1).padStart(2, '0') + ' / ' + String(ins.length).padStart(2, '0'), t0: o.text.slice(0, k), t1: o.text.slice(k), img: top ? this.insImg(top) : '' }); }),
      storyH: ((ins.length + 1) * 140 + 60) + 'vh',
      moreChips: this.CATS.map((c) => Object.assign(chip(s.more.indexOf(c.k) >= 0), { label: c.label, color: 'rgb(' + c.c.join(',') + ')', pick: () => { const mo = s.more.indexOf(c.k) >= 0 ? s.more.filter((x) => x !== c.k) : s.more.concat([c.k]); try { window.localStorage.setItem(this.MKEY, JSON.stringify(mo)); } catch (e) {} this.setState({ more: mo }); } })),
      hasMore: moreMoments.length > 0,
      moreMoments: moreMoments.map((m) => ({ title: m.title, when: this.agoWord(m.date) + ' · ' + this.sigWord(m.sig), open: () => this.go('memory', { openId: m.id, prev: 'reflect' }) })),
      noSealed: sealedList.length === 0,
      sealed: sealedList.map((m) => ({ title: this.locked(m) ? 'A sealed moment from ' + this.agoWord(m.date) : m.title, state: m.sealDone ? 'OPENED · SEE THEN AND NOW' : this.sealDue(m) ? 'READY TO OPEN' : 'OPENS ' + this.untilWord(m.sealedUntil).toUpperCase(), ink: this.sealDue(m) && !m.sealDone ? '#B4432C' : 'rgba(21,21,21,0.55)', open: () => this.go('memory', { openId: m.id, prev: 'reflect' }) })),
      resetLabel: s.resetArm ? 'Click again to erase everything and restore the examples' : 'Reset the archive',
      reset: () => { if (!s.resetArm) { this.setState({ resetArm: true }); setTimeout(() => this.setState({ resetArm: false }), 4000); return; } const mems = this.samples(); this.saveMems(mems); this.setState({ mems, resetArm: false, more: [], tick: s.tick + 1 }); try { window.localStorage.removeItem(this.MKEY); } catch (e) {} this.say('Archive reset to the example moments.'); },
      onMove: (e) => {
        const [x, y] = this.pointer(e);
        if (this.mx > -999) this.vx = this.clamp(this.vx + (x - this.mx) * 0.08, -9, 9);
        this.mx = x; this.my = y;
        if (this.bandDrag && this.state.view === 'home') { const dx = x - this.bandDrag.x; this.toff = (this.toff || 0) + dx * 0.0024; this.tv = dx * 0.06; this.bandDrag.x = x; return; }
        if (this.state.view !== 'capture' || !this.drag || !this.W) return;
        const g = this.capGeom(), dr = this.draft;
        if (this.drag.k === 0 || this.drag.k === 1) { const pw = Math.max(20, (Math.abs(x - g.cx) - 18) * 2); dr.felt = this.clamp((pw / (g.ry * 2) - 0.55) / 0.9, 0, 1); }
        else if (this.drag.k === 2) { const ph = Math.max(20, (g.cy - y - 20) * 2); dr.sig = this.clamp((ph / (g.md * 0.46) - 0.6) / 0.6, 0, 1); }
        else if (this.drag.k === 3) { const dx = x - g.cx, dy = y - g.cy; dr.sunA = Math.atan2(dy, dx); dr.sunD = this.clamp(Math.hypot(dx, dy) / g.base, 0.5, 3.6); }
        else if (this.drag.k === 4) {
          const L = Math.hypot(x - this.drag.x, y - this.drag.y);
          if (L > 2) { dr.intensity = this.clamp(dr.intensity + L / (g.base * 12), 0, 1); this.knead.still = 0; this.knead.acc = (this.knead.acc || 0) + L; if (this.knead.acc > 26 && dr.cat && dr.marks.length < 90) { this.knead.acc = 0; const ang = Math.atan2(y - this.drag.y, x - this.drag.x); dr.marks.push([+((x - g.cx + g.rx) / (g.rx * 2)).toFixed(3), +((y - g.cy + g.ry) / (g.ry * 2)).toFixed(3), +ang.toFixed(2), +(0.12 + 0.12 * Math.random()).toFixed(3), Math.floor(Math.random() * 5)]); } }
          this.drag.x = x; this.drag.y = y;
        }
        this.dirty = true;
      },
      onDown: (e) => {
        if (this.isUi(e)) return;
        const [x, y] = this.pointer(e); this.mx = x; this.my = y; this.downAt = [x, y];
        if (this.state.view === 'home' && this.state.stage === 'tunnel' && y > this.H * 0.5) { this.bandDrag = { x }; return; }
        if (this.state.view !== 'capture' || this.fly || !this.W) return;
        const g = this.capGeom(), sun = this.sunPos(g);
        const hs = [[g.cx - g.rx - 18, g.cy], [g.cx + g.rx + 18, g.cy], [g.cx, g.cy - g.ry - 20]];
        let k = hs.findIndex((h) => Math.hypot(h[0] - x, h[1] - y) < 18);
        if (k < 0 && Math.hypot(sun[0] - x, sun[1] - y) < 24) k = 3;
        if (k < 0) { if (Math.abs(x - g.cx) < g.rx && Math.abs(y - g.cy) < g.ry) { k = 4; this.knead = { still: 0, rip: [] }; } }
        if (k >= 0) { this.drag = { k, x, y }; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (er) {} this.setState({ tick: s.tick + 1 }); }
      },
      onUp: (e) => {
        if (this.bandDrag) { this.bandDrag = null; }
        if (this.drag) { this.drag = null; this.knead = null; this.setState({ tick: this.state.tick + 1 }); return; }
        if (this.isUi(e) || !this.downAt) return;
        const [x, y] = this.pointer(e), moved = Math.hypot(x - this.downAt[0], y - this.downAt[1]) > 6; this.downAt = null;
        if (moved) return;
        const vw = this.state.view;
        if ((vw === 'home' || vw === 'archive' || vw === 'reflect') && this.state.hover && !this.zoom) this.openMem(this.state.hover);
        else if (vw === 'home' && this.state.stage !== 'tunnel') this.startFly();
      },
      onWheel: (e) => {
        if (this.state.view !== 'home') return;
        if (this.state.stage !== 'tunnel') { if (Math.abs(e.deltaY) > 4) this.startFly(); return; }
        this.tv = this.clamp((this.tv || 0) - (e.deltaY + e.deltaX) * 0.004, -3, 3);
      },
      onLeave: () => { if (!this.drag) { this.mx = -9999; this.my = -9999; } }
    };
    if (open) {
      const lk = this.locked(open), due = this.sealDue(open), c = this.cat(open.cat);
      vals.mem = {
        kicker: lk ? 'Sealed · ' + this.agoWord(open.date) : this.dateWords(open.date) + ' · ' + this.agoWord(open.date),
        title: lk ? 'A sealed moment' : open.title,
        locked: lk || (due && !open.sealDone), unlocked: !lk && !(due && !open.sealDone),
        opens: due ? 'today — it’s ready' : this.untilWord(open.sealedUntil),
        openLabel: due ? 'Open it and paint how it feels now' : 'Open it early (prototype preview)',
        hasPhoto: !!open.photo, photo: open.photo || '', photoAlt: 'Photograph for ' + open.title,
        hasNote: !!open.note, note: open.note,
        facts: [
          { k: 'Lasted', v: this.durWord(open.actual) },
          { k: 'Felt', v: this.feltWord(open.felt) },
          { k: 'Meaning', v: this.sigWord(open.sig) + ' · ' + this.lumWord(open.lum) },
          { k: 'Intensity', v: this.texWord(open.intensity) },
          { k: 'Kind', v: c.label + (open.planned ? ' · planned' : ' · unplanned') }
        ],
        ageLine: open.sealDone ? 'Left: how it felt when you sealed it. Right: how it feels now. Both are kept.' : (open.history && open.history.length ? 'You’ve revisited this ' + open.history.length + (open.history.length === 1 ? ' time' : ' times') + '. Every earlier version is kept below it.' : this.clarity(open) < 0.8 ? 'It has started to soften with time. Revisiting it brings it back into focus.' : 'Still sharp. It will soften as time passes, but nothing in it is lost.')
      };
    } else vals.mem = { kicker: '', title: '', locked: false, unlocked: false, opens: '', openLabel: '', hasPhoto: false, photo: '', photoAlt: '', hasNote: false, note: '', facts: [], ageLine: '' };
    return vals;
  }
}

// 4. ---------- start ----------
document.addEventListener('DOMContentLoaded', () => {
  window.lived = mountComponent(Component, document.getElementById('app'), document.getElementById('lived-template'), CONFIG);
});
