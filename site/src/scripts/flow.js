// <figure class="flow"> component: an animated data-flow diagram described as data.
// Spec (JSON in <script type="application/json">): bands, nodes {id,label,kind,c,r,desc}, edges {from,to,label,reply}, steps {edges:[from>to],text}.
// Horizontal layout on wide screens, vertical (axes swapped) on narrow ones. Reduced motion: no packets, manual stepping.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const KIND = { trigger: ['--amber', '◷'], fn: ['--accent', 'λ'], queue: ['--cyan', '≡'], store: ['--violet', '▤'], external: ['--rose', '⇄'],
    user: ['--muted', '●'], model: ['--amber', '✦'], net: ['--cyan', '⌁'], env: ['--muted', '▣'] };
  const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent?.appendChild(e); return e; };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function mount(fig) {
    const spec = JSON.parse(fig.querySelector('script[type="application/json"]').textContent);
    spec.edges.forEach(e => e.id = e.from + '>' + e.to);
    const stage = fig.querySelector('.flow-stage');
    const cap = fig.querySelector('.flow-caption p'), num = fig.querySelector('.flow-caption .n');
    const dots = fig.querySelector('.flow-dots'), playBtn = fig.querySelector('[data-play]');
    fig.classList.add('js');
    const tip = document.createElement('div'); tip.className = 'flow-tip'; stage.appendChild(tip);

    // text alternative
    const ol = fig.querySelector('details ol');
    if (!ol.children.length) spec.steps.forEach(s => { const li = document.createElement('li'); li.textContent = s.text; ol.appendChild(li); });
    spec.steps.forEach((_, i) => { const d = document.createElement('i'); d.title = 'Step ' + (i + 1); d.onclick = () => { pause(); go(i); }; dots.appendChild(d); });

    let svg, geo, mode, step = -1, playing = !reduce, timer, raf, pkts = [], inView = false;

    function build() {
      const vertical = stage.clientWidth < 620;
      if (mode === (vertical ? 'v' : 'h') && svg) return;
      mode = vertical ? 'v' : 'h';
      svg?.remove();
      const cols = Math.max(...spec.nodes.map(n => n.c)) + 1, rows = Math.max(...spec.nodes.map(n => n.r)) + 1;
      const g = vertical ? { a: 98, b: 108, w: 88, h: 52, pad: 26, font: 10 } : { a: 168, b: 88, w: 140, h: 46, pad: 30, font: 11.5 };
      // position: horizontal x<-c, y<-r ; vertical x<-r, y<-c
      const pos = n => vertical ? [g.pad + n.r * g.a + g.w / 2, g.pad + 18 + n.c * g.b + g.h / 2] : [g.pad + n.c * g.a + g.w / 2, g.pad + 18 + n.r * g.b + g.h / 2];
      const Wd = vertical ? g.pad * 2 + (rows - 1) * g.a + g.w : g.pad * 2 + (cols - 1) * g.a + g.w;
      const Ht = vertical ? g.pad * 2 + 18 + (cols - 1) * g.b + g.h : g.pad * 2 + 18 + (rows - 1) * g.b + g.h;
      svg = el('svg', { viewBox: `0 0 ${Wd} ${Ht}`, role: 'img', 'aria-label': spec.title });
      stage.prepend(svg);
      geo = {};
      // bands
      spec.bands.forEach(b => {
        const [c0, c1] = b.cols, [r0, r1] = b.rows;
        const a = pos({ c: c0, r: r0 }), z = pos({ c: c1, r: r1 });
        const m = vertical ? 4 : 12;
        const x0 = Math.min(a[0], z[0]) - g.w / 2 - m, y0 = Math.min(a[1], z[1]) - g.h / 2 - 26, x1 = Math.max(a[0], z[0]) + g.w / 2 + m, y1 = Math.max(a[1], z[1]) + g.h / 2 + m;
        el('rect', { class: 'band', x: x0, y: y0, width: x1 - x0, height: y1 - y0, rx: 10 }, svg);
        const fits = b.label.length * 6.9 + 20 <= x1 - x0;
        el('text', { class: 'band-label', x: x0 + 10, y: y0 + 16 }, svg).textContent = vertical || !fits ? b.short || b.label : b.label;
      });
      const N = Object.fromEntries(spec.nodes.map(n => [n.id, { ...n, xy: pos(n) }]));
      // edges
      const eg = el('g', {}, svg), lg = el('g', {}, svg);
      spec.edges.forEach(e => {
        const A = N[e.from], B = N[e.to];
        const main = vertical ? 1 : 0, cross = 1 - main;
        const d = Math.sign((vertical ? B.c - A.c : B.c - A.c)) || 0;
        const half = [g.w / 2, g.h / 2];
        const p1 = [...A.xy], p2 = [...B.xy];
        if (d !== 0) { p1[main] += d * half[main]; p2[main] -= d * half[main]; }
        else { const s = Math.sign(B.xy[cross] - A.xy[cross]); p1[cross] += s * half[cross]; p2[cross] -= s * half[cross]; }
        const k = Math.max(26, Math.abs(p2[main] - p1[main]) * .5) * (d || 0);
        const c1 = [...p1], c2 = [...p2];
        if (d !== 0) { c1[main] += k; c2[main] -= k; } else { const k2 = (p2[cross] - p1[cross]) * .5; c1[cross] += k2; c2[cross] -= k2; }
        const path = el('path', { class: 'edge' + (e.dash ? ' dash' : '') + (e.link ? ' link' : ''), d: `M${p1}C${c1} ${c2} ${p2}` }, eg);
        const L = path.getTotalLength(), mid = path.getPointAtLength(L / 2);
        const lab = el('g', { class: 'elabel-g' }, lg);
        if (e.label) {
          const tw = e.label.length * (vertical ? 5.6 : 6.3) + 12;
          el('rect', { class: 'elabel-bg', x: mid.x - tw / 2, y: mid.y - 9, width: tw, height: 18, rx: 9 }, lab);
          const t = el('text', { class: 'elabel', x: mid.x, y: mid.y + 3.5, 'text-anchor': 'middle' }, lab); t.textContent = e.label;
          if (vertical) t.style.fontSize = '9.5px';
        }
        geo[e.id] = { path, L, lab, e };
      });
      // nodes
      spec.nodes.forEach(n => {
        const [x, y] = N[n.id].xy, [kv, glyph] = KIND[n.kind];
        const gN = el('g', { class: 'node' + (n.kind === 'external' || n.kind === 'user' ? ' ext' : '') + (n.kind === 'env' ? ' env' : ''), tabindex: 0, 'data-id': n.id, style: `--k:var(${kv})` }, svg);
        el('rect', { x: x - g.w / 2, y: y - g.h / 2, width: g.w, height: g.h, rx: 8 }, gN);
        const lines = n.label.split('\n');
        el('text', { class: 'glyph', x: x - g.w / 2 + 7, y: y - g.h / 2 + 12 }, gN).textContent = glyph;
        const fs = Math.min(g.font, (g.w - 12) / (Math.max(...lines.map((l) => l.length)) * 0.62));
        lines.forEach((ln, i) => { const t = el('text', { x, y: y + (i - (lines.length - 1) / 2) * (fs + 3) + fs * .35, 'text-anchor': 'middle' }, gN); t.textContent = ln; t.style.fontSize = fs + 'px'; });
        const show = () => { tip.innerHTML = `<b>${n.label.replace('\n', ' ')}</b>${n.desc}`; const r = gN.getBoundingClientRect(), s = stage.getBoundingClientRect();
          let left = r.left - s.left + r.width / 2 - 130; left = Math.max(4, Math.min(left, s.width - 264)); tip.style.left = left + 'px'; tip.style.top = (r.bottom - s.top + 8) + 'px'; tip.classList.add('show'); };
        gN.addEventListener('pointerenter', show); gN.addEventListener('focus', show);
        gN.addEventListener('pointerleave', () => tip.classList.remove('show')); gN.addEventListener('blur', () => tip.classList.remove('show'));
        N[n.id].g = gN;
      });
      svg.appendChild(lg); // edge labels above the boxes
      geo.nodes = N;
      pkts.forEach(p => p.c.remove()); pkts = [];
      paint();
    }

    function paint() {
      fig.classList.toggle('dim', step >= 0);
      Object.values(geo).forEach(o => { if (!o.path) return; o.path.classList.remove('on', 'done'); o.lab.classList.remove('on'); });
      spec.steps.forEach((s, i) => s.edges.forEach(id => { const o = geo[id]; if (!o) return;
        if (i === step) { o.path.classList.add('on'); o.lab.classList.add('on'); } else if (i < step) o.path.classList.add('done'); }));
      [...dots.children].forEach((d, i) => d.classList.toggle('on', i === step));
      num.textContent = step < 0 ? 'ready' : `step ${step + 1}/${spec.steps.length}`;
      cap.textContent = step < 0 ? spec.intro : spec.steps[step].text;
    }

    function hit(id) { const g = geo.nodes[id]?.g; if (!g) return; g.classList.add('hit'); setTimeout(() => g.classList.remove('hit'), 550); }

    function launch() {
      pkts.forEach(p => p.c.remove()); pkts = [];
      if (reduce) return 0;
      let end = 0;
      spec.steps[step].edges.forEach((id, i) => {
        const o = geo[id]; if (!o) return;
        const delay = i * 140, dur = 900;
        pkts.push({ o, t0: performance.now() + delay, dur, dir: 1, c: el('circle', { class: 'pkt', r: 4.2, cx: -20, cy: -20 }, svg), done: () => hit(o.e.to) });
        if (o.e.reply) pkts.push({ o, t0: performance.now() + delay + dur + 120, dur: dur * .8, dir: -1, c: el('circle', { class: 'pkt back', r: 3.6, cx: -20, cy: -20 }, svg), done: () => hit(o.e.from) });
        end = Math.max(end, delay + dur + (o.e.reply ? dur * .8 + 120 : 0));
      });
      cancelAnimationFrame(raf);
      const frame = now => {
        pkts.forEach(p => {
          const t = (now - p.t0) / p.dur;
          if (t < 0 || p.fin) return;
          if (t >= 1) { p.fin = true; p.c.remove(); p.done(); return; }
          const e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          const pt = p.o.path.getPointAtLength((p.dir > 0 ? e : 1 - e) * p.o.L);
          p.c.setAttribute('cx', pt.x); p.c.setAttribute('cy', pt.y);
        });
        if (pkts.some(p => !p.fin)) raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      return end;
    }

    function go(i) {
      clearTimeout(timer);
      step = i; paint();
      const end = launch();
      if (playing && inView) timer = setTimeout(() => step + 1 < spec.steps.length ? go(step + 1) : (timer = setTimeout(() => { step = -1; paint(); timer = setTimeout(() => go(0), 900); }, 2600)), end + 1100);
    }
    function play() { playing = true; playBtn.textContent = '❚❚'; playBtn.setAttribute('aria-label', 'Pause'); go(step + 1 < spec.steps.length ? step + 1 : 0); }
    function pause() { playing = false; clearTimeout(timer); playBtn.textContent = '▶'; playBtn.setAttribute('aria-label', 'Play'); }

    playBtn.onclick = () => playing ? pause() : play();
    fig.querySelector('[data-prev]').onclick = () => { pause(); go(Math.max(0, step - 1)); };
    fig.querySelector('[data-next]').onclick = () => { pause(); go((step + 1) % spec.steps.length); };
    if (reduce) pause();

    new ResizeObserver(() => { const m = mode; build(); if (m && m !== mode && step >= 0) paint(); }).observe(stage);
    new IntersectionObserver(([e]) => {
      const was = inView; inView = e.isIntersecting;
      if (inView && !was && playing) go(Math.max(0, step));
      if (!inView) clearTimeout(timer);
    }, { threshold: .35 }).observe(stage);
    build();
  }
  document.querySelectorAll('figure.flow').forEach(mount);
})();
