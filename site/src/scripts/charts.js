// Interactive charts for posts: <figure class="chart" data-chart="kind" data-src="a.json[,b.json]">.
// Hand-rolled SVG (no chart library) to stay light. Each chart loads its data when it nears the viewport,
// redraws on resize and on theme change, has a hover/keyboard tooltip, a table view and download links.
// Colours come from CSS custom properties (see site.css: --m-*, --seq-*), validated for colour-blind safety.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const root = document.documentElement;
  const css = (n) => getComputedStyle(root).getPropertyValue(n).trim();
  const el = (tag, attrs = {}, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]);
    parent?.appendChild(e);
    return e;
  };
  const txt = (parent, x, y, s, attrs = {}) => { const t = el('text', { x, y, ...attrs }, parent); t.textContent = s; return t; };
  const nf = new Intl.NumberFormat('en-GB');
  const fmt = (v) => (v == null ? '–' : Math.abs(v) >= 10000 ? (v / 1000).toFixed(Math.abs(v) >= 100000 ? 0 : 1).replace(/\.0$/, '') + 'K' : nf.format(Math.round(v * 100) / 100));
  const pct = (v, d = 1) => (v * 100).toFixed(d) + '%';
  const MOODS = ['Euphoric', 'Intense', 'Melancholic', 'Chill'];
  const mood = (q) => css('--m-' + q.toLowerCase());
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthLabel = (m) => `${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  // ---------- scales ----------
  function niceStep(span, n) {
    const raw = span / Math.max(1, n), p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  }
  function linear([d0, d1], [r0, r1], { nice = false, n = 5 } = {}) {
    if (nice) { const s = niceStep(d1 - d0, n); d0 = Math.floor(d0 / s) * s; d1 = Math.ceil(d1 / s) * s; }
    const f = (v) => r0 + ((v - d0) / (d1 - d0 || 1)) * (r1 - r0);
    f.domain = [d0, d1];
    f.invert = (p) => d0 + ((p - r0) / (r1 - r0)) * (d1 - d0);
    f.ticks = (k = n) => { const s = niceStep(d1 - d0, k), out = []; for (let v = Math.ceil(d0 / s) * s; v <= d1 + s * 1e-9; v += s) out.push(+v.toFixed(10)); return out; };
    return f;
  }
  // sequential colour: one hue, from near-surface to strong (light and dark themes have their own ends)
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const srgb = (c) => Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
  function seqScale() {
    const stops = ['--seq-0', '--seq-m', '--seq-1'].map((n) => hex(css(n)).map(lin));
    return (t) => {
      t = Math.max(0, Math.min(1, t));
      const [a, b, u] = t < 0.5 ? [stops[0], stops[1], t * 2] : [stops[1], stops[2], t * 2 - 1];
      return `rgb(${a.map((v, i) => srgb(v + (b[i] - v) * u)).join(',')})`;
    };
  }

  // ---------- shared pieces: frame, axes, tooltip, controls, legend ----------
  function frame(ctx, h, m = {}) {
    const M = { t: 16, r: 16, b: 34, l: 52, ...m };
    const W = ctx.stage.clientWidth;
    const svg = el('svg', { viewBox: `0 0 ${W} ${h}`, width: W, height: h, role: 'img', 'aria-label': ctx.fig.dataset.alt || '' });
    ctx.stage.querySelector('svg')?.remove();
    ctx.stage.prepend(svg);
    return { svg, W, H: h, m: M, iw: W - M.l - M.r, ih: h - M.t - M.b, g: el('g', { transform: `translate(${M.l},${M.t})` }, svg) };
  }
  function yAxis(f, y, ticks, format = fmt, label) {
    const g = el('g', { class: 'axis' }, f.g);
    ticks.forEach((v) => { el('line', { x1: 0, x2: f.iw, y1: y(v), y2: y(v), class: 'grid' }, g); txt(g, -8, y(v) + 4, format(v), { 'text-anchor': 'end' }); });
    if (label) txt(g, -f.m.l + 2, -6, label, { class: 'axis-label' });
  }
  function xAxis(f, items, label) { // items: [[x, text]]
    const g = el('g', { class: 'axis' }, f.g);
    el('line', { x1: 0, x2: f.iw, y1: f.ih, y2: f.ih, class: 'base' }, g);
    items.forEach(([x, s]) => txt(g, x, f.ih + 18, s, { 'text-anchor': 'middle' }));
    if (label) txt(g, f.iw, f.ih + 32, label, { 'text-anchor': 'end', class: 'axis-label' });
  }
  function every(n, maxLabels) { return Math.max(1, Math.ceil(n / maxLabels)); }

  function tooltip(ctx, x, y, title, rows) {
    const t = ctx.tip;
    t.replaceChildren();
    const b = document.createElement('b'); b.textContent = title; t.append(b);
    rows.forEach(([label, value, color]) => {
      const r = document.createElement('div'); r.className = 'tr';
      if (color) { const k = document.createElement('i'); k.style.background = color; r.append(k); }
      const v = document.createElement('strong'); v.textContent = value;
      const l = document.createElement('span'); l.textContent = label;
      r.append(v, l); t.append(r);
    });
    t.classList.add('show');
    const sw = ctx.stage.clientWidth, tw = t.offsetWidth, th = t.offsetHeight;
    let left = x + 14; if (left + tw > sw - 4) left = x - tw - 14; left = Math.max(4, left);
    let top = y - th - 12; if (top < 4) top = y + 16;
    t.style.transform = `translate(${left}px,${top}px)`;
  }
  const hideTip = (ctx) => ctx.tip.classList.remove('show');

  function controls(ctx, key, options, initial) {
    if (ctx.state[key] === undefined) ctx.state[key] = initial ?? options[0][0];
    if (ctx.built.has(key)) return ctx.state[key];
    ctx.built.add(key);
    const box = ctx.fig.querySelector('.chart-ctrl');
    const group = document.createElement('span'); group.className = 'seg'; group.setAttribute('role', 'group');
    options.forEach(([value, label]) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
      b.setAttribute('aria-pressed', String(ctx.state[key] === value));
      b.onclick = () => {
        ctx.state[key] = value;
        group.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        draw(ctx);
      };
      group.append(b);
    });
    box.append(group);
    return ctx.state[key];
  }
  function legend(ctx, items, kind = 'rect') { // items: [[label, color]] or a gradient spec
    const box = ctx.fig.querySelector('.chart-legend');
    box.replaceChildren();
    items.forEach(([label, color]) => {
      const s = document.createElement('span');
      const k = document.createElement('i'); k.className = kind; k.style.background = color;
      const l = document.createElement('span'); l.textContent = label;
      s.append(k, l); box.append(s);
    });
  }
  function gradientLegend(ctx, label, lo, hi) {
    const box = ctx.fig.querySelector('.chart-legend');
    box.replaceChildren();
    const s = document.createElement('span'); s.className = 'grad';
    const a = document.createElement('span'); a.textContent = lo;
    const k = document.createElement('i'); const seq = seqScale();
    k.style.background = `linear-gradient(90deg,${[0, 0.25, 0.5, 0.75, 1].map(seq).join(',')})`;
    const b = document.createElement('span'); b.textContent = hi;
    const l = document.createElement('span'); l.textContent = label;
    s.append(l, a, k, b); box.append(s);
  }

  // Hover + keyboard model. Each renderer sets ctx.hits = [{x, y, title, rows, mark?}] and a mode:
  //   'x'  nearest by x (time series: crosshair)   'xy' nearest point within reach   'mark' the hovered mark
  function interact(ctx, f, mode, onFocus) {
    ctx.hitMode = mode; ctx.frame = f; ctx.onFocus = onFocus; ctx.cursor = -1;
  }
  function focusHit(ctx, i, px, py) {
    const h = ctx.hits[i];
    if (!h) return;
    ctx.cursor = i;
    ctx.fig.querySelectorAll('.hl').forEach((e) => e.classList.remove('hl'));
    h.mark?.classList.add('hl');
    ctx.onFocus?.(i);
    const f = ctx.frame;
    tooltip(ctx, px ?? h.x + f.m.l, py ?? h.y + f.m.t, h.title, h.rows);
  }
  function unfocus(ctx) {
    ctx.cursor = -1; hideTip(ctx);
    ctx.fig.querySelectorAll('.hl').forEach((e) => e.classList.remove('hl'));
    ctx.onFocus?.(-1);
  }
  function wirePointer(ctx) {
    const st = ctx.stage;
    const onPointer = (e) => {
      if (!ctx.hits?.length || !ctx.frame) return;
      const r = st.getBoundingClientRect(), f = ctx.frame;
      const px = e.clientX - r.left, py = e.clientY - r.top, x = px - f.m.l, y = py - f.m.t;
      let best = -1;
      if (ctx.hitMode === 'mark') {
        const m = e.target.closest?.('[data-i]');
        best = m ? +m.dataset.i : -1;
      } else {
        let bd = Infinity;
        ctx.hits.forEach((h, i) => {
          const d = ctx.hitMode === 'x' ? Math.abs(h.x - x) : Math.hypot(h.x - x, h.y - y);
          if (d < bd) { bd = d; best = i; }
        });
        if (ctx.hitMode === 'xy' && bd > 32) best = -1;
        if (ctx.hitMode === 'x' && (x < -10 || x > f.iw + 10 || y < -10 || y > f.ih + 10)) best = -1;
      }
      if (best < 0) unfocus(ctx); else focusHit(ctx, best, px, py);
    };
    st.addEventListener('pointermove', onPointer);
    st.addEventListener('pointerdown', onPointer);
    // touch: a tap keeps its tooltip until the next tap elsewhere (touch pointers "leave" on lift)
    st.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') unfocus(ctx); });
    document.addEventListener('pointerdown', (e) => { if (!st.contains(e.target)) unfocus(ctx); });
    st.addEventListener('keydown', (e) => {
      if (!ctx.hits?.length) return;
      const n = ctx.hits.length;
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, PageDown: 10, PageUp: -10 }[e.key];
      if (step) { e.preventDefault(); focusHit(ctx, ctx.cursor < 0 ? 0 : (ctx.cursor + step + n) % n); }
      else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); focusHit(ctx, e.key === 'Home' ? 0 : n - 1); }
      else if (e.key === 'Escape') unfocus(ctx);
    });
    st.addEventListener('blur', () => unfocus(ctx));
  }

  // ---------- generic forms ----------
  // Time series over months: lines, area, stacked area or columns, one y axis.
  function series(ctx, { x, list, mode, yFmt = fmt, yLabel, domain, height = 300, valueFmt = yFmt, endLabels = false }) {
    const f = frame(ctx, height, { r: endLabels ? 74 : 16 });
    const n = x.length;
    const stacked = mode === 'stack';
    const tops = x.map((_, i) => list.reduce((s, sr) => s + (sr.values[i] || 0), 0));
    const vals = list.flatMap((s) => s.values).filter((v) => v != null);
    const max = stacked ? Math.max(...tops) : Math.max(...vals);
    const y = linear(domain ?? [0, max], [f.ih, 0], { nice: !domain, n: 5 });
    const bw = f.iw / n;
    const X = (i) => (mode === 'bars' ? (i + 0.5) * bw : n === 1 ? f.iw / 2 : (i / (n - 1)) * f.iw);
    yAxis(f, y, y.ticks(5), yFmt, yLabel);
    const years = []; x.forEach((m, i) => { if (m.endsWith('-01')) years.push([X(i), m.slice(0, 4)]); });
    if (!x[0].endsWith('-01') && (!years.length || years[0][0] - X(0) > 40)) years.unshift([X(0), x[0].slice(0, 4)]);
    const k = every(years.length, Math.floor(f.iw / 46));
    xAxis(f, years.filter((_, i) => i % k === 0));
    const plot = el('g', {}, f.g);
    if (mode === 'bars') {
      const s = list[0], w = Math.max(1, Math.min(24, bw - 2));
      s.values.forEach((v, i) => {
        const hgt = f.ih - y(v || 0);
        el('path', { d: barPath(X(i) - w / 2, y(v || 0), w, hgt, Math.min(2, w / 2)), fill: s.color, class: 'mark' }, plot);
      });
    } else if (stacked) {
      const acc = x.map(() => 0);
      list.forEach((s) => {
        const lo = acc.slice(); s.values.forEach((v, i) => (acc[i] += v || 0));
        const top = acc.map((v, i) => `${X(i)},${y(v)}`), bot = lo.map((v, i) => `${X(i)},${y(v)}`).reverse();
        el('path', { d: `M${top.join('L')}L${bot.join('L')}Z`, fill: s.color, class: 'area-stack' }, plot);
      });
    } else {
      list.forEach((s) => {
        const segs = []; let cur = [];
        s.values.forEach((v, i) => { if (v == null) { if (cur.length) segs.push(cur); cur = []; } else cur.push([X(i), y(v)]); });
        if (cur.length) segs.push(cur);
        segs.forEach((pts) => {
          if (mode === 'area') el('path', { d: `M${pts.join('L')}L${pts.at(-1)[0]},${f.ih}L${pts[0][0]},${f.ih}Z`, fill: s.color, class: 'area' }, plot);
          el('path', { d: 'M' + pts.join('L'), stroke: s.color, class: 'line' }, plot);
        });
        if (endLabels) {
          const i = s.values.findLastIndex((v) => v != null);
          txt(plot, f.iw + 8, y(s.values[i]) + 4, s.name, { class: 'end-label' });
        }
      });
    }
    // crosshair + focus dots
    const cross = el('line', { y1: 0, y2: f.ih, class: 'crosshair', visibility: 'hidden' }, f.g);
    const dots = list.map((s) => el('circle', { r: 4.5, fill: s.color, class: 'dot', visibility: 'hidden' }, f.g));
    ctx.hits = x.map((m, i) => ({
      x: X(i), y: stacked ? y(tops[i]) : y(Math.max(...list.map((s) => s.values[i] ?? 0))),
      title: monthLabel(m),
      rows: (stacked ? [...list].reverse() : list).map((s) => [s.name, valueFmt(s.values[i]), s.color])
        .concat(stacked && ctx.state.view !== 'share' ? [['total', valueFmt(tops[i])]] : []),
    }));
    interact(ctx, f, 'x', (i) => {
      cross.setAttribute('visibility', i < 0 ? 'hidden' : 'visible');
      if (i < 0) { dots.forEach((d) => d.setAttribute('visibility', 'hidden')); return; }
      cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i));
      let accv = 0;
      list.forEach((s, k) => {
        const v = s.values[i];
        if (mode === 'bars' || v == null) { dots[k].setAttribute('visibility', 'hidden'); return; }
        accv += v;
        dots[k].setAttribute('cx', X(i)); dots[k].setAttribute('cy', y(stacked ? accv : v)); dots[k].setAttribute('visibility', 'visible');
      });
    });
    if (list.length > 1) legend(ctx, list.map((s) => [s.name, s.color]), mode === 'line' ? 'line' : 'rect');
    else ctx.fig.querySelector('.chart-legend').replaceChildren();
  }
  // a bar with a 4px-rounded data end and a square baseline (vertical: grows up)
  function barPath(x, y, w, h, r = 4) {
    if (h <= 0) return '';
    r = Math.min(r, h, w / 2);
    return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
  }
  function hbarPath(x, y, w, h, r = 4) { // grows right
    if (w <= 0) return '';
    r = Math.min(r, w, h / 2);
    return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
  }

  // Horizontal bars: rows [{label, value, color?, tip}], value label at the tip.
  function hbars(ctx, rows, { valueFmt = fmt, axisFmt = fmt, xLabel } = {}) {
    const ctxW = ctx.stage.clientWidth;
    const labelW = Math.min(170, Math.max(...rows.map((r) => r.label.length)) * 7 + 14);
    const rowH = 26, f = frame(ctx, rows.length * rowH + 40, { l: Math.min(labelW, ctxW * 0.42), r: 64, t: 6, b: 30 });
    const max = Math.max(...rows.map((r) => r.value));
    const x = linear([0, max], [0, f.iw], { nice: true, n: 4 });
    const g = el('g', { class: 'axis' }, f.g);
    x.ticks(4).forEach((v) => { el('line', { x1: x(v), x2: x(v), y1: 0, y2: f.ih, class: 'grid' }, g); txt(g, x(v), f.ih + 18, axisFmt(v), { 'text-anchor': 'middle' }); });
    if (xLabel) txt(g, f.iw, f.ih + 32, xLabel, { 'text-anchor': 'end', class: 'axis-label' });
    const acc = css('--accent');
    ctx.hits = rows.map((r, i) => {
      const yy = i * rowH + (rowH - 16) / 2;
      const grp = el('g', { 'data-i': i, class: 'hit' }, f.g);
      el('rect', { x: -f.m.l, y: i * rowH, width: f.iw + f.m.l + f.m.r, height: rowH, class: 'hitbox' }, grp);
      el('path', { d: hbarPath(0, yy, x(r.value), 16), fill: r.color || acc, class: 'mark' }, grp);
      const lab = txt(grp, -8, yy + 12, r.label, { 'text-anchor': 'end', class: 'cat' });
      clipText(lab, f.m.l - 12);
      txt(grp, x(r.value) + 6, yy + 12, valueFmt(r.value), { class: 'val' });
      return { x: x(r.value), y: yy, title: r.label, rows: r.tip || [['', valueFmt(r.value)]], mark: grp };
    });
    interact(ctx, f, 'mark');
  }
  function clipText(t, max) {
    if (t.getComputedTextLength() <= max) return;
    const s = t.textContent; let n = s.length;
    while (n > 1 && t.getComputedTextLength() > max) t.textContent = s.slice(0, --n) + '…';
  }

  // Columns over categories (decades, hours, weekdays)
  function vbars(ctx, rows, { valueFmt = fmt, yLabel, xLabel, labels = false, height = 300, color } = {}) {
    const f = frame(ctx, height, { t: labels ? 22 : 16 });
    const n = rows.length, bw = f.iw / n, w = Math.min(24 * (n < 12 ? 2 : 1), bw - 4);
    const y = linear([0, Math.max(...rows.map((r) => r.value))], [f.ih, 0], { nice: true, n: 5 });
    yAxis(f, y, y.ticks(5), fmt, yLabel);
    const k = every(n, Math.floor(f.iw / 34));
    xAxis(f, rows.map((r, i) => [(i + 0.5) * bw, i % k === 0 ? r.label : '']), xLabel);
    const fill = color || css('--accent');
    ctx.hits = rows.map((r, i) => {
      const cx = (i + 0.5) * bw;
      const grp = el('g', { 'data-i': i, class: 'hit' }, f.g);
      el('rect', { x: i * bw, y: 0, width: bw, height: f.ih, class: 'hitbox' }, grp);
      el('path', { d: barPath(cx - w / 2, y(r.value), w, f.ih - y(r.value)), fill: r.color || fill, class: 'mark' }, grp);
      if (labels) txt(grp, cx, y(r.value) - 6, valueFmt(r.value), { 'text-anchor': 'middle', class: 'val' });
      return { x: cx, y: y(r.value), title: r.title || r.label, rows: r.tip || [['plays', valueFmt(r.value)]], mark: grp };
    });
    interact(ctx, f, 'mark');
  }

  // One whole split in parts: a tall segmented bar (28px), shares printed inside when they fit.
  function segbar(ctx, parts, { unit = 'plays' } = {}) {
    const f = frame(ctx, 76, { t: 18, b: 30, l: 8, r: 8 });
    const total = parts.reduce((s, p) => s + p.value, 0);
    let x0 = 0;
    ctx.hits = parts.map((p, i) => {
      const w = (p.value / total) * f.iw, gap = i < parts.length - 1 ? 2 : 0;
      const grp = el('g', { 'data-i': i, class: 'hit' }, f.g);
      el('rect', { x: x0, y: 0, width: Math.max(0, w - gap), height: 28, rx: 4, fill: p.color, class: 'mark' }, grp);
      const s = pct(p.value / total);
      const t = txt(grp, x0 + 8, 18.5, s, { class: 'inbar', fill: p.ink || '#fff' });
      if (t.getComputedTextLength() + 14 > w) t.remove();
      const hit = { x: x0 + w / 2, y: 0, title: p.label, rows: [['share', s], [unit, nf.format(p.value)]], mark: grp };
      x0 += w;
      return hit;
    });
    txt(f.g, 0, 50, `${nf.format(total)} ${unit} in total`, { class: 'axis-label' });
    legend(ctx, parts.map((p) => [p.label, p.color]));
    interact(ctx, f, 'mark');
  }

  // Grid of cells coloured on the sequential scale.
  function heatmap(ctx, { rows, cols, value, rowLabel, colLabel, title, tipRows, height, square = false, colEvery = 1, max, xLabel, legendLabel = 'plays', valueFmt = fmt }) {
    const labelW = Math.max(...rows.map((r) => rowLabel(r).length)) * 7 + 16;
    const W = ctx.stage.clientWidth;
    const cw0 = (W - labelW - 12) / cols.length;
    const ch = square ? Math.min(cw0, 22) : height ? (height - 44) / rows.length : 22;
    const cw = square ? ch : cw0;
    const f = frame(ctx, rows.length * ch + 44, { l: labelW, r: 12, t: 6, b: 38 });
    const seq = seqScale();
    let mx = max; if (mx == null) { mx = 0; rows.forEach((r) => cols.forEach((c) => { mx = Math.max(mx, value(r, c) || 0); })); }
    const g = el('g', {}, f.g);
    ctx.hits = [];
    rows.forEach((r, ri) => {
      txt(f.g, -8, ri * ch + ch / 2 + 4, rowLabel(r), { 'text-anchor': 'end', class: 'cat' });
      cols.forEach((c, ci) => {
        const v = value(r, c) || 0;
        const i = ctx.hits.length;
        const cell = el('rect', { x: ci * cw + 1, y: ri * ch + 1, width: Math.max(0, cw - 2), height: Math.max(0, ch - 2), rx: 2, fill: seq(v / mx), 'data-i': i, class: 'cell' }, g);
        ctx.hits.push({ x: ci * cw + cw / 2, y: ri * ch, title: title(r, c), rows: tipRows ? tipRows(r, c, v) : [[legendLabel, valueFmt(v)]], mark: cell });
      });
    });
    const ax = el('g', { class: 'axis' }, f.g);
    cols.forEach((c, ci) => { if (ci % colEvery === 0) txt(ax, ci * cw + cw / 2, rows.length * ch + 16, colLabel(c), { 'text-anchor': 'middle' }); });
    if (xLabel) txt(ax, cols.length * cw, rows.length * ch + 32, xLabel, { 'text-anchor': 'end', class: 'axis-label' });
    gradientLegend(ctx, legendLabel, '0', valueFmt(mx));
    interact(ctx, f, 'mark');
  }

  // ---------- the charts ----------
  const R = {};

  R.timeline = (ctx, [d]) => {
    const v = controls(ctx, 'metric', [['plays', 'plays'], ['hours', 'hours'], ['unique_artists', 'artists']]);
    const name = { plays: 'plays', hours: 'hours played', unique_artists: 'distinct artists' }[v];
    series(ctx, { x: d.map((r) => r.month), list: [{ name, color: css('--accent'), values: d.map((r) => r[v]) }], mode: 'area', yLabel: name + ' per month' });
  };

  R.discovery = (ctx, [d]) => {
    const v = controls(ctx, 'view', [['new', 'new per month'], ['cum', 'cumulative']]);
    if (v === 'new') series(ctx, { x: d.map((r) => r.month), list: [{ name: 'new artists', color: css('--accent'), values: d.map((r) => r.new_artists) }], mode: 'bars', yLabel: 'new artists per month' });
    else series(ctx, { x: d.map((r) => r.month), list: [{ name: 'artists heard so far', color: css('--accent'), values: d.map((r) => r.cumulative_artists) }], mode: 'area', yLabel: 'artists heard so far' });
  };

  R.trend = (ctx, [d]) => {
    series(ctx, {
      x: d.map((r) => r.month), mode: 'line', domain: [0, 1], endLabels: true, yFmt: (v) => v.toFixed(1), valueFmt: (v) => (v == null ? '–' : v.toFixed(3)),
      yLabel: 'monthly average (0–1)',
      list: [{ name: 'energy', color: css('--m-intense'), values: d.map((r) => r.avg_energy) }, { name: 'valence', color: css('--m-chill'), values: d.map((r) => r.avg_valence) }],
    });
  };

  R.moodEvolution = (ctx, [d]) => {
    const v = controls(ctx, 'view', [['plays', 'plays'], ['share', 'share']]);
    const months = [...new Set(d.map((r) => r.month))].sort();
    const idx = new Map(d.map((r) => [r.month + r.quadrant, r.plays]));
    const tot = months.map((m) => MOODS.reduce((s, q) => s + (idx.get(m + q) || 0), 0));
    const list = MOODS.map((q) => ({ name: q, color: mood(q), values: months.map((m, i) => { const p = idx.get(m + q) || 0; return v === 'share' ? p / tot[i] : p; }) }));
    series(ctx, { x: months, list, mode: 'stack', domain: v === 'share' ? [0, 1] : undefined, yFmt: v === 'share' ? (x) => pct(x, 0) : fmt, valueFmt: v === 'share' ? (x) => pct(x) : fmt, yLabel: v === 'share' ? 'share of the month\'s plays' : 'plays per month' });
  };

  R.calendar = (ctx, [d]) => {
    const byYear = new Map();
    d.forEach((r) => { const y = r.date.slice(0, 4); if (!byYear.has(y)) byYear.set(y, []); byYear.get(y).push(r); });
    const years = [...byYear.keys()].sort().reverse();
    const W = ctx.stage.clientWidth, labelW = 34;
    const cell = Math.max(5, Math.min(19, (W - labelW - 10) / 54));
    const yearH = cell * 7 + 26;
    const f = frame(ctx, years.length * yearH + 8, { l: labelW, r: 8, t: 18, b: 0 });
    const seq = seqScale(), max = Math.max(...d.map((r) => r.plays));
    const empty = css('--grid');
    ctx.hits = [];
    years.forEach((yr, yi) => {
      const g = el('g', { transform: `translate(0,${yi * yearH})` }, f.g);
      txt(g, -8, cell * 3.5 + 4, yr, { 'text-anchor': 'end', class: 'cat strong' });
      const jan1 = Date.UTC(+yr, 0, 1), off = (new Date(jan1).getUTCDay() + 6) % 7; // Monday = 0
      let lastMonth = -1;
      byYear.get(yr).forEach((r) => {
        const t = Date.parse(r.date + 'T00:00:00Z'), doy = Math.round((t - jan1) / 864e5);
        const wk = Math.floor((doy + off) / 7), wd = (new Date(t).getUTCDay() + 6) % 7;
        const mo = +r.date.slice(5, 7) - 1;
        if (mo !== lastMonth && (yi === 0 || cell >= 11)) txt(g, wk * cell, -5, MONTHS[mo], { class: 'tick-sm' });
        lastMonth = mo;
        const i = ctx.hits.length;
        const c = el('rect', { x: wk * cell, y: wd * cell, width: cell - 1.5, height: cell - 1.5, rx: Math.min(2, cell / 4), fill: r.plays ? seq(Math.sqrt(r.plays / max)) : empty, 'data-i': i, class: 'cell' }, g);
        const date = new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
        ctx.hits.push({ x: wk * cell, y: yi * yearH + wd * cell, title: date, rows: [['plays', nf.format(r.plays)]], mark: c });
      });
    });
    gradientLegend(ctx, 'plays per day', '0', nf.format(max));
    interact(ctx, f, 'mark');
  };

  R.timePatterns = (ctx, [d]) => {
    const v = controls(ctx, 'panel', [['hour_of_day', 'by hour'], ['day_of_week', 'by weekday'], ['hour_x_weekday', 'hour × weekday']]);
    const rows = d.filter((r) => r.panel === v);
    if (v === 'hour_of_day') vbars(ctx, rows.map((r) => ({ label: String(r.hour), title: `${String(r.hour).padStart(2, '0')}:00–${String(r.hour).padStart(2, '0')}:59 UTC`, value: r.plays })), { xLabel: 'hour of day (UTC)', yLabel: 'plays' });
    else if (v === 'day_of_week') vbars(ctx, rows.map((r) => ({ label: r.weekday_name, value: r.plays, title: r.weekday_name })), { yLabel: 'plays', labels: true });
    else {
      const idx = new Map(rows.map((r) => [r.weekday * 100 + r.hour, r.plays]));
      heatmap(ctx, { rows: [1, 2, 3, 4, 5, 6, 7], cols: [...Array(24).keys()], value: (w, h) => idx.get(w * 100 + h), rowLabel: (w) => DAYS[w - 1], colLabel: (h) => String(h), colEvery: ctx.stage.clientWidth < 560 ? 3 : 1, title: (w, h) => `${DAYS[w - 1]}, ${String(h).padStart(2, '0')}:00 UTC`, xLabel: 'hour of day (UTC)' });
    }
  };

  R.clock = (ctx, [d]) => {
    const W = ctx.stage.clientWidth, S = Math.min(W, 460);
    const f = frame(ctx, S, { l: (W - S) / 2, r: (W - S) / 2, t: 0, b: 0 });
    const cx = S / 2, cy = S / 2, R0 = S * 0.1, R1 = S / 2 - 30;
    const max = Math.max(...d.map((r) => r.plays)), seq = seqScale();
    const r = (v) => R0 + (R1 - R0) * Math.sqrt(v / max);
    const g = el('g', { class: 'axis' }, f.g);
    [0.25, 0.5, 0.75, 1].forEach((t) => el('circle', { cx, cy, r: r(max * t), class: 'grid', fill: 'none' }, g));
    const a = (h) => (h / 24) * 2 * Math.PI - Math.PI / 2;
    ctx.hits = d.map((row, i) => {
      const a0 = a(row.hour) + 0.012, a1 = a(row.hour + 1) - 0.012, rr = r(row.plays);
      const p = (ang, rad) => `${cx + rad * Math.cos(ang)},${cy + rad * Math.sin(ang)}`;
      const grp = el('g', { 'data-i': i, class: 'hit' }, f.g);
      el('path', { d: `M${p(a0, R0)}L${p(a0, R1 + 6)}A${R1 + 6},${R1 + 6} 0 0 1 ${p(a1, R1 + 6)}L${p(a1, R0)}Z`, class: 'hitbox' }, grp);
      el('path', { d: `M${p(a0, R0)}L${p(a0, rr)}A${rr},${rr} 0 0 1 ${p(a1, rr)}L${p(a1, R0)}A${R0},${R0} 0 0 0 ${p(a0, R0)}Z`, fill: seq(0.25 + 0.75 * row.plays / max), class: 'mark' }, grp);
      if (row.hour % 3 === 0) { const am = a(row.hour); txt(g, cx + (R1 + 18) * Math.cos(am), cy + (R1 + 18) * Math.sin(am) + 4, String(row.hour).padStart(2, '0') + ':00', { 'text-anchor': 'middle' }); }
      const mid = (a0 + a1) / 2;
      return { x: cx + rr * Math.cos(mid), y: cy + rr * Math.sin(mid), title: `${String(row.hour).padStart(2, '0')}:00–${String(row.hour).padStart(2, '0')}:59 UTC`, rows: [['plays', nf.format(row.plays)], ['of all plays', pct(row.plays / d.reduce((s, x) => s + x.plays, 0))]], mark: grp };
    });
    txt(f.g, cx, cy + 4, 'UTC', { 'text-anchor': 'middle', class: 'axis-label' });
    ctx.fig.querySelector('.chart-legend').replaceChildren();
    interact(ctx, f, 'mark');
  };

  R.topArtists = (ctx, [d]) => {
    const v = controls(ctx, 'metric', [['plays', 'plays'], ['hours', 'hours'], ['skip_rate', 'skip rate']]);
    const rows = [...d].sort((a, b) => b[v] - a[v]).map((r) => ({
      label: r.artist, value: r[v],
      tip: [['plays', nf.format(r.plays)], ['hours', nf.format(Math.round(r.hours))], ['skip rate', pct(r.skip_rate)], ['rank by plays', '#' + r.rank]],
    }));
    const f = v === 'skip_rate' ? (x) => pct(x) : v === 'hours' ? (x) => nf.format(Math.round(x)) : fmt;
    hbars(ctx, rows, { valueFmt: f, axisFmt: v === 'skip_rate' ? (x) => pct(x, 0) : fmt, xLabel: { plays: 'plays', hours: 'hours played', skip_rate: 'share of plays skipped' }[v] });
    ctx.fig.querySelector('.chart-legend').replaceChildren();
  };

  R.genres = (ctx, [d]) => {
    const total = d.reduce((s, r) => s + r.plays, 0);
    hbars(ctx, d.map((r) => ({ label: r.genre, value: r.plays, tip: [['plays', nf.format(r.plays)], ['rank', '#' + r.rank], ['of the top 25', pct(r.plays / total)]] })), { xLabel: 'plays' });
  };

  R.quadrants = (ctx, [d]) => {
    const v = controls(ctx, 'view', [['bars', 'counts'], ['parts', 'parts of a whole']]);
    const rows = MOODS.map((q) => d.find((r) => r.quadrant === q)).filter(Boolean);
    if (v === 'parts') return segbar(ctx, rows.map((r) => ({ label: r.quadrant, value: r.plays, color: mood(r.quadrant), ink: '#fff' })));
    hbars(ctx, rows.map((r) => ({ label: r.quadrant, value: r.plays, color: mood(r.quadrant), tip: [['plays', nf.format(r.plays)], ['share', pct(r.share)]] })), { valueFmt: (x) => `${fmt(x)} · ${pct(x / rows.reduce((s, r) => s + r.plays, 0))}`, xLabel: 'plays' });
    ctx.fig.querySelector('.chart-legend').replaceChildren();
  };

  R.explicit = (ctx, [d]) => {
    segbar(ctx, d.map((r) => ({ label: r.category, value: r.tracks, color: r.category === 'Explicit' ? mood('Intense') : mood('Chill'), ink: '#fff' })), { unit: 'tracks' });
  };

  R.decades = (ctx, [d]) => {
    const total = d.reduce((s, r) => s + r.plays, 0);
    vbars(ctx, d.map((r) => ({ label: r.label, value: r.plays, title: r.decade === 0 ? 'year 0 (missing release year in the catalogue)' : r.label, tip: [['plays', nf.format(r.plays)], ['share', pct(r.plays / total)]] })), { labels: true, yLabel: 'plays', xLabel: 'release decade' });
  };

  R.completion = (ctx, [d]) => {
    const v = controls(ctx, 'panel', [['histogram', 'histogram'], ['buckets', 'buckets']]);
    if (v === 'buckets') {
      const rows = d.filter((r) => r.panel === 'buckets');
      const seq = seqScale();
      return segbar(ctx, rows.map((r, i) => ({ label: r.bin, value: r.count, color: seq(0.3 + 0.7 * (i / (rows.length - 1))), ink: i >= rows.length / 2 ? '#fff' : css('--text') })));
    }
    const rows = d.filter((r) => r.panel === 'histogram');
    const f = frame(ctx, 300);
    const x = linear([0, 1.5], [0, f.iw]);
    const y = linear([0, Math.max(...rows.map((r) => r.count))], [f.ih, 0], { nice: true });
    yAxis(f, y, y.ticks(5), fmt, 'plays');
    xAxis(f, [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5].map((t) => [x(t), pct(t, 0)]), 'share of the track played');
    [[0.3, '30%'], [1, '100%: played to the end']].forEach(([t, s]) => { el('line', { x1: x(t), x2: x(t), y1: 0, y2: f.ih, class: 'ref' }, f.g); txt(f.g, x(t) + 5, 12, s, { class: 'axis-label' }); });
    const acc = css('--accent');
    ctx.hits = rows.map((r, i) => {
      const x0 = x(r.bin_start), w = Math.max(1, x(r.bin_end) - x0 - 1);
      const grp = el('g', { 'data-i': i, class: 'hit' }, f.g);
      el('rect', { x: x0, y: 0, width: x(r.bin_end) - x0, height: f.ih, class: 'hitbox' }, grp);
      el('path', { d: barPath(x0, y(r.count), w, f.ih - y(r.count), 2), fill: acc, class: 'mark' }, grp);
      return { x: x0 + w / 2, y: y(r.count), title: `${pct(r.bin_start)}–${pct(r.bin_end)} played`, rows: [['plays', nf.format(r.count)]], mark: grp };
    });
    ctx.fig.querySelector('.chart-legend').replaceChildren();
    interact(ctx, f, 'mark');
  };

  R.tempo = (ctx, [hist, kde]) => {
    const f = frame(ctx, 310);
    const x = linear([0, 210], [0, f.iw]);
    const y = linear([0, Math.max(...hist.map((r) => r.density), ...kde.map((r) => r.density))], [f.ih, 0], { nice: true });
    const BANDS = [['Ballad', 60, 90], ['Pop', 90, 120], ['EDM', 120, 140], ['D&B', 140, 180]];
    BANDS.forEach(([n, a, b], i) => { el('rect', { x: x(a), y: 0, width: x(b) - x(a), height: f.ih, class: i % 2 ? 'band-b' : 'band-a' }, f.g); txt(f.g, (x(a) + x(b)) / 2, 14, n, { 'text-anchor': 'middle', class: 'axis-label' }); });
    yAxis(f, y, y.ticks(4), (v) => v.toFixed(3), 'density');
    xAxis(f, [0, 30, 60, 90, 120, 150, 180, 210].map((t) => [x(t), String(t)]), 'tempo (BPM)');
    const acc = css('--accent');
    ctx.hits = hist.map((r, i) => {
      const x0 = x(r.bin_start), w = Math.max(1, x(r.bin_end) - x0 - 1);
      const grp = el('g', { 'data-i': i, class: 'hit' }, f.g);
      el('rect', { x: x0, y: 0, width: x(r.bin_end) - x0, height: f.ih, class: 'hitbox' }, grp);
      el('path', { d: barPath(x0, y(r.density), w, f.ih - y(r.density), 2), fill: acc, class: 'mark soft' }, grp);
      return { x: x0, y: y(r.density), title: `${r.bin_start.toFixed(0)}–${r.bin_end.toFixed(0)} BPM`, rows: [['tracks', nf.format(r.tracks)]], mark: grp };
    });
    const pts = kde.filter((r) => r.bpm >= 0 && r.bpm <= 210).map((r) => `${x(r.bpm)},${y(r.density)}`);
    el('path', { d: 'M' + pts.join('L'), stroke: css('--m-intense'), class: 'line' }, f.g);
    const med = 113.13;
    el('line', { x1: x(med), x2: x(med), y1: 22, y2: f.ih, class: 'ref strong' }, f.g);
    txt(f.g, x(med) + 5, 34, 'median 113 BPM', { class: 'axis-label strong' });
    legend(ctx, [['tracks per tempo bin', acc], ['smoothed (KDE)', css('--m-intense')]]);
    interact(ctx, f, 'mark');
  };

  R.moodMap = (ctx, [d]) => {
    const W = ctx.stage.clientWidth, S = Math.min(W, 640);
    const f = frame(ctx, Math.min(S, 560), { l: 46 + (W - S) / 2, r: 16 + (W - S) / 2, t: 12, b: 40 });
    const x = linear([0, 1], [0, f.iw]), y = linear([0, 1], [f.ih, 0]);
    yAxis(f, y, [0, 0.25, 0.5, 0.75, 1], (v) => v.toFixed(2), 'valence →');
    xAxis(f, [0, 0.25, 0.5, 0.75, 1].map((t) => [x(t), t.toFixed(2)]), 'energy →');
    quadrantGuides(f, x, y);
    const seq = seqScale(), maxP = Math.max(...d.map((r) => r.plays));
    const dmin = Math.min(...d.map((r) => r.avg_danceability)), dmax = Math.max(...d.map((r) => r.avg_danceability));
    const rr = (p) => 4 + 22 * Math.sqrt(p / maxP);
    const g = el('g', {}, f.g);
    ctx.hits = [...d].sort((a, b) => b.plays - a.plays).map((r) => {
      const c = el('circle', { cx: x(r.avg_energy), cy: y(r.avg_valence), r: rr(r.plays), fill: seq(0.2 + 0.8 * (r.avg_danceability - dmin) / (dmax - dmin)), class: 'bubble' }, g);
      return { x: x(r.avg_energy), y: y(r.avg_valence), title: r.artist, rows: [['plays', nf.format(r.plays)], ['energy', r.avg_energy.toFixed(2)], ['valence', r.avg_valence.toFixed(2)], ['danceability', r.avg_danceability.toFixed(2)], ['quadrant', r.quadrant]], mark: c };
    });
    gradientLegend(ctx, 'danceability · size = plays', dmin.toFixed(2), dmax.toFixed(2));
    interact(ctx, f, 'xy');
  };
  function quadrantGuides(f, x, y) {
    const g = el('g', { class: 'quad' }, f.g);
    el('line', { x1: x(0.5), x2: x(0.5), y1: 0, y2: f.ih, class: 'ref' }, g);
    el('line', { x1: 0, x2: f.iw, y1: y(0.5), y2: y(0.5), class: 'ref' }, g);
    [['Chill', 0.02, 0.98, 'start'], ['Euphoric', 0.98, 0.98, 'end'], ['Melancholic', 0.02, 0.02, 'start'], ['Intense', 0.98, 0.02, 'end']].forEach(([s, a, b, anchor]) =>
      txt(g, x(a), y(b) + (b > 0.5 ? 12 : -4), s, { 'text-anchor': anchor, class: 'axis-label quad-label' }));
  }

  R.density = (ctx, [bins, kde]) => {
    const v = controls(ctx, 'view', [['kde', 'smoothed'], ['bins', 'binned counts']]);
    const W = ctx.stage.clientWidth, S = Math.min(W, 560);
    const f = frame(ctx, S, { l: 46 + (W - S) / 2, r: 16 + (W - S) / 2, t: 12, b: 40 });
    const x = linear([0, 1], [0, f.iw]), y = linear([0, 1], [f.ih, 0]);
    const seq = seqScale(), g = el('g', {}, f.g);
    ctx.hits = [];
    if (v === 'bins') {
      const max = Math.max(...bins.map((r) => r.plays)), w = x(0.025) - x(0);
      bins.forEach((r) => {
        if (!r.plays) return;
        const i = ctx.hits.length;
        const c = el('rect', { x: x(r.energy_bin), y: y(r.valence_bin + 0.025), width: w + 0.3, height: w + 0.3, fill: seq(Math.sqrt(r.plays / max)), 'data-i': i, class: 'cell flat' }, g);
        ctx.hits.push({ x: x(r.energy_bin + 0.0125), y: y(r.valence_bin + 0.0125), title: `energy ${r.energy_bin.toFixed(3)}–${(r.energy_bin + 0.025).toFixed(3)}, valence ${r.valence_bin.toFixed(3)}–${(r.valence_bin + 0.025).toFixed(3)}`, rows: [['plays', nf.format(r.plays)]], mark: c });
      });
      gradientLegend(ctx, 'plays per cell', '0', nf.format(max));
    } else {
      const LEVELS = [0.08357, 0.60769, 0.96886, 1.23879, 1.49047, 1.73329, 2.02942, 2.37142, 2.65763, 2.96267, 3.49265, 4.86966];
      const es = [...new Set(kde.map((r) => r.energy))].sort((a, b) => a - b), vs = [...new Set(kde.map((r) => r.valence))].sort((a, b) => a - b);
      const de = es[1] - es[0], dv = vs[1] - vs[0];
      kde.forEach((r) => {
        const lvl = LEVELS.filter((l) => r.density >= l).length;
        if (!lvl) return;
        const i = ctx.hits.length;
        const c = el('rect', { x: x(r.energy - de / 2), y: y(r.valence + dv / 2), width: x(de) - x(0) + 0.4, height: x(dv) - x(0) + 0.4, fill: seq(lvl / LEVELS.length), 'data-i': i, class: 'cell flat' }, g);
        ctx.hits.push({ x: x(r.energy), y: y(r.valence), title: `energy ${r.energy.toFixed(2)}, valence ${r.valence.toFixed(2)}`, rows: [['density', r.density.toFixed(2)], ['level', `${lvl} of ${LEVELS.length}`]], mark: c });
      });
      const id = 'blur-' + Math.random().toString(36).slice(2, 8);
      const flt = el('filter', { id, x: '-5%', y: '-5%', width: '110%', height: '110%' }, el('defs', {}, f.svg));
      el('feGaussianBlur', { stdDeviation: (x(de) - x(0)) * 0.6 }, flt);
      g.setAttribute('filter', `url(#${id})`);
      const cid = id + 'c', cp = el('clipPath', { id: cid }, f.svg.querySelector('defs'));
      el('rect', { x: 0, y: 0, width: f.iw, height: f.ih }, cp);
      const outer = el('g', { 'clip-path': `url(#${cid})` }, f.g); f.g.insertBefore(outer, g); outer.append(g);
      gradientLegend(ctx, 'density of plays', 'low', 'high');
    }
    el('rect', { x: 0, y: 0, width: f.iw, height: f.ih, class: 'plot-frame' }, f.g);
    yAxis(f, y, [0, 0.25, 0.5, 0.75, 1], (t) => t.toFixed(2), 'valence →');
    xAxis(f, [0, 0.25, 0.5, 0.75, 1].map((t) => [x(t), t.toFixed(2)]), 'energy →');
    f.g.querySelectorAll('.axis .grid').forEach((l) => l.remove());
    quadrantGuides(f, x, y);
    interact(ctx, f, 'mark');
  };

  R.skips = (ctx, [d]) => {
    const v = controls(ctx, 'feature', [['energy', 'energy'], ['valence', 'valence'], ['danceability', 'danceability']]);
    const pts = d.filter((r) => r[v] != null && r.skip_rate != null);
    const f = frame(ctx, 340, { b: 40, r: 28 });
    const x = linear([0, 1], [0, f.iw]), y = linear([0, 1], [f.ih, 0]);
    yAxis(f, y, [0, 0.25, 0.5, 0.75, 1], (t) => pct(t, 0), 'skip rate');
    xAxis(f, [0, 0.25, 0.5, 0.75, 1].map((t) => [x(t), t.toFixed(2)]), v + ' →');
    const g = el('g', {}, f.g), acc = css('--accent');
    ctx.hits = pts.map((r) => {
      const c = el('circle', { cx: x(r[v]), cy: y(r.skip_rate), r: 4, fill: acc, class: 'pt' }, g);
      return { x: x(r[v]), y: y(r.skip_rate), title: `${r.track} · ${r.artist}`, rows: [['skip rate', pct(r.skip_rate)], [v, r[v].toFixed(2)], ['plays', nf.format(r.plays)]], mark: c };
    });
    // least-squares trend, same as the article's red line
    const n = pts.length, mx = pts.reduce((s, r) => s + r[v], 0) / n, my = pts.reduce((s, r) => s + r.skip_rate, 0) / n;
    const b = pts.reduce((s, r) => s + (r[v] - mx) * (r.skip_rate - my), 0) / pts.reduce((s, r) => s + (r[v] - mx) ** 2, 0), a = my - b * mx;
    const x0 = Math.min(...pts.map((r) => r[v])), x1 = Math.max(...pts.map((r) => r[v]));
    el('line', { x1: x(x0), y1: y(a + b * x0), x2: x(x1), y2: y(a + b * x1), stroke: css('--m-intense'), class: 'line trendline' }, f.g);
    txt(f.g, f.iw, Math.min(y(a + b * x1), y(a + b * x0)) - 12, `trend: +${(b * 10).toFixed(1)} pts per 0.1 ${v}`, { 'text-anchor': 'end', class: 'axis-label strong' });
    legend(ctx, [[`${n} tracks with 10+ plays`, acc], ['least-squares trend', css('--m-intense')]]);
    interact(ctx, f, 'xy');
  };

  R.moodHour = (ctx, [d]) => {
    const v = controls(ctx, 'view', [['plays', 'plays'], ['share', 'share of each mood']]);
    const idx = new Map(d.map((r) => [r.quadrant + r.hour, r.plays]));
    const tot = Object.fromEntries(MOODS.map((q) => [q, d.filter((r) => r.quadrant === q).reduce((s, r) => s + r.plays, 0)]));
    const order = ['Euphoric', 'Chill', 'Intense', 'Melancholic'];
    heatmap(ctx, {
      rows: order, cols: [...Array(24).keys()],
      value: (q, h) => (v === 'share' ? (idx.get(q + h) || 0) / tot[q] : idx.get(q + h)),
      rowLabel: (q) => q, colLabel: (h) => String(h), colEvery: ctx.stage.clientWidth < 560 ? 3 : 1, height: 4 * 34 + 44,
      title: (q, h) => `${q}, ${String(h).padStart(2, '0')}:00 UTC`,
      tipRows: (q, h) => [['plays', nf.format(idx.get(q + h) || 0)], ['of this mood\'s plays', pct((idx.get(q + h) || 0) / tot[q])]],
      legendLabel: v === 'share' ? 'share of the mood\'s plays' : 'plays', valueFmt: v === 'share' ? (x) => pct(x) : fmt, xLabel: 'hour of day (UTC)',
    });
  };

  // ---------- table view (built on demand) ----------
  function table(ctx) {
    const det = ctx.fig.querySelector('details.chart-table');
    if (!det || det.dataset.built) return;
    det.dataset.built = '1';
    const rows = ctx.data[0], cols = Object.keys(rows[0] || {});
    const LIMIT = 120;
    const t = document.createElement('table');
    const thead = t.createTHead().insertRow();
    cols.forEach((c) => { const th = document.createElement('th'); th.textContent = c; thead.append(th); });
    const tb = t.createTBody();
    rows.slice(0, LIMIT).forEach((r) => { const tr = tb.insertRow(); cols.forEach((c) => { tr.insertCell().textContent = r[c] == null ? '' : typeof r[c] === 'number' ? String(r[c]) : r[c]; }); });
    const wrap = document.createElement('div'); wrap.className = 'table-wrap'; wrap.append(t);
    det.append(wrap);
    if (rows.length > LIMIT) { const p = document.createElement('p'); p.textContent = `First ${LIMIT} of ${nf.format(rows.length)} rows. The downloads have them all.`; det.append(p); }
  }

  // ---------- lifecycle ----------
  function draw(ctx) {
    if (!ctx.data) return;
    hideTip(ctx);
    try { R[ctx.kind](ctx, ctx.data); ctx.fig.classList.add('drawn'); }
    catch (err) { console.error('chart', ctx.kind, err); ctx.fig.classList.remove('drawn'); }
  }
  function mount(fig) {
    const kind = fig.dataset.chart;
    if (!R[kind]) return;
    const stage = fig.querySelector('.chart-stage');
    const tip = document.createElement('div'); tip.className = 'chart-tip'; tip.setAttribute('aria-live', 'polite'); stage.append(tip);
    stage.tabIndex = 0;
    const ctx = { fig, kind, stage, tip, state: {}, built: new Set(), data: null, hits: [] };
    wirePointer(ctx);
    fig.querySelector('details.chart-table')?.addEventListener('toggle', () => ctx.data && table(ctx));
    const ob = fig.querySelector('[data-original]');
    ob?.addEventListener('click', () => {
      const on = fig.classList.toggle('show-original');
      ob.setAttribute('aria-pressed', String(on));
      ob.textContent = on ? 'back to the interactive chart' : 'original image';
      unfocus(ctx);
    });
    const load = async () => {
      try {
        ctx.data = await Promise.all(fig.dataset.src.split(',').map((u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); })));
        draw(ctx);
      } catch (err) { console.error(err); fig.classList.add('failed'); }
    };
    new IntersectionObserver((es, io) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); load(); } }, { rootMargin: '600px 0px' }).observe(fig);
    let w = 0;
    new ResizeObserver(() => { const nw = stage.clientWidth; if (Math.abs(nw - w) > 2) { w = nw; draw(ctx); } }).observe(stage);
    addEventListener('themechange', () => requestAnimationFrame(() => draw(ctx)));
  }
  document.querySelectorAll('figure.chart[data-chart]').forEach(mount);
})();
