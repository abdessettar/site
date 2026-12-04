// Projects page hero: sources -> bronze -> silver -> gold -> posts. Hovering a card traces its lineage.
(() => {
  const cv = document.querySelector('.dag-canvas');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cards = [...document.querySelectorAll('.card[data-src]')];
  const posts = cards.map(c => ({ c: c.dataset.c, src: c.dataset.src.split(',').map(Number) }));
  const cols = [["Spotify API", "Listings", "Contracts", "Open data"], ["bronze"], ["silver"], ["gold"], posts.map((_, i) => "post " + (i + 1))];
  let W, H, nodes = [], edges = [], parts = [], focus = -1, narrow = false;

  cards.forEach((c, i) => {
    c.addEventListener('pointerenter', () => focus = i); c.addEventListener('pointerleave', () => focus = -1);
    c.addEventListener('focus', () => focus = i); c.addEventListener('blur', () => focus = -1);
  });

  function layout() {
    const dpr = Math.min(devicePixelRatio || 1, 2), r = cv.getBoundingClientRect();
    W = r.width; H = r.height; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    narrow = W < 560; ctx.font = `11px ${css('--mono')}`;
    const padL = Math.max(...cols[0].map(l => ctx.measureText(l).width)) + 22, padR = narrow ? 26 : ctx.measureText('post 5').width + 26;
    nodes = [];
    cols.forEach((col, ci) => col.forEach((label, ri) => nodes.push({ ci, ri, label, x: padL + ci * (W - padL - padR) / (cols.length - 1), y: H * (ri + 1) / (col.length + 1) })));
    const N = (ci, ri) => nodes.find(n => n.ci === ci && n.ri === ri);
    edges = [];
    cols[0].forEach((_, s) => edges.push({ a: N(0, s), b: N(1, 0), src: s }));
    edges.push({ a: N(1, 0), b: N(2, 0) }, { a: N(2, 0), b: N(3, 0) });
    posts.forEach((_, i) => edges.push({ a: N(3, 0), b: N(4, i), post: i }));
  }
  const bez = (e, t) => { const { x: x1, y: y1 } = e.a, { x: x2, y: y2 } = e.b, m = (x1 + x2) / 2, u = 1 - t;
    return [u*u*u*x1 + 3*u*u*t*m + 3*u*t*t*m + t*t*t*x2, u*u*u*y1 + 3*u*u*t*y1 + 3*u*t*t*y2 + t*t*t*y2]; };
  const active = e => focus < 0 || (e.post !== undefined ? e.post === focus : e.src !== undefined ? posts[focus].src.includes(e.src) : true);
  const spawn = () => parts.push({ e: edges[Math.random() * edges.length | 0], t: 0, v: .004 + Math.random() * .006 });

  function draw() {
    ctx.clearRect(0, 0, W, H);
    const line = css('--line'), muted = css('--muted'), text = css('--text'), panel = css('--panel');
    const pc = i => css(posts[i].c);
    edges.forEach(e => { const on = active(e); ctx.beginPath(); ctx.moveTo(e.a.x, e.a.y); const m = (e.a.x + e.b.x) / 2;
      ctx.bezierCurveTo(m, e.a.y, m, e.b.y, e.b.x, e.b.y); ctx.strokeStyle = on && focus >= 0 ? pc(focus) : line;
      ctx.globalAlpha = on ? 1 : .35; ctx.lineWidth = on && focus >= 0 ? 1.6 : 1.2; ctx.stroke(); ctx.globalAlpha = 1; });
    parts.forEach(p => { const on = active(p.e), [x, y] = bez(p.e, p.t);
      const col = p.e.post !== undefined ? pc(p.e.post) : p.e.src !== undefined ? css('--cyan') : css('--green');
      ctx.beginPath(); ctx.arc(x, y, on ? 2.3 : 1.4, 0, 7); ctx.fillStyle = col; ctx.globalAlpha = on ? 1 : .25;
      ctx.shadowColor = col; ctx.shadowBlur = on ? 10 : 0; ctx.fill(); ctx.shadowBlur = 0; ctx.globalAlpha = 1; });
    ctx.font = `11px ${css('--mono')}`; ctx.textBaseline = 'middle';
    nodes.forEach(n => {
      const layer = n.ci >= 1 && n.ci <= 3, isPost = n.ci === 4, hl = isPost && n.ri === focus;
      const col = layer ? [css('--amber'), text, css('--amber')][n.ci - 1] : isPost ? pc(n.ri) : css('--cyan');
      const fade = focus >= 0 && ((isPost && !hl) || (n.ci === 0 && !posts[focus].src.includes(n.ri)));
      const label = narrow && layer ? n.label[0].toUpperCase() : narrow && isPost ? String(n.ri + 1) : n.label;
      ctx.globalAlpha = fade ? .3 : 1;
      if (layer) { const w = ctx.measureText(label).width + (narrow ? 14 : 20); ctx.fillStyle = panel; ctx.strokeStyle = col; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(n.x - w / 2, n.y - 13, w, 26, 6); ctx.fill(); ctx.stroke(); ctx.fillStyle = text; ctx.textAlign = 'center'; ctx.fillText(label, n.x, n.y); }
      else { ctx.beginPath(); ctx.arc(n.x, n.y, hl ? 6 : 4, 0, 7); ctx.fillStyle = col; ctx.fill(); ctx.fillStyle = hl ? text : muted;
        ctx.textAlign = n.ci === 0 ? 'right' : 'left'; ctx.fillText(label, n.x + (n.ci === 0 ? -10 : 10), n.y); }
      ctx.globalAlpha = 1;
    });
  }
  let visible = true, last = 0;
  const tick = ts => { if (visible && !document.hidden) { if (ts - last > 90 && parts.length < 90) { spawn(); last = ts; }
    parts.forEach(p => p.t += p.v); parts = parts.filter(p => p.t < 1); draw(); } requestAnimationFrame(tick); };
  new IntersectionObserver(([e]) => visible = e.isIntersecting).observe(cv);
  addEventListener('resize', () => { layout(); draw(); });
  addEventListener('themechange', draw);
  layout();
  for (let k = 0; k < 30; k++) { spawn(); parts.at(-1).t = Math.random(); }
  if (reduce) { draw(); document.querySelector('[data-live]')?.replaceChildren('● static'); setInterval(draw, 400); }
  else requestAnimationFrame(tick);
})();
