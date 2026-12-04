// Deferred: theme button, contact buttons, headline words, card glow.
const root = document.documentElement;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

const flip = () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('theme', root.dataset.theme); } catch {}
  dispatchEvent(new Event('themechange'));
};
document.querySelector('.theme-btn')?.addEventListener('click', () => {
  if (document.startViewTransition && !reduce) document.startViewTransition(flip);
  else flip();
});

// Contact: the address only exists after a click, never in the HTML.
const addr = () => ['contact', ['abdessettar', 'xyz'].join('.')].join('@');
document.querySelectorAll<HTMLElement>('[data-mail]').forEach((b) => (b.onclick = () => (location.href = 'mailto:' + addr())));
document.querySelectorAll<HTMLElement>('[data-copy]').forEach((b) => (b.onclick = async () => {
  let ok = true;
  try { await navigator.clipboard.writeText(addr()); } catch { ok = false; }
  const t = b.parentElement?.querySelector<HTMLElement>('.toast');
  if (t) { t.textContent = ok ? 'copied' : addr(); t.style.opacity = '1'; setTimeout(() => (t.style.opacity = '0'), ok ? 1400 : 6000); }
}));

// Essays headline: words rise in.
const h = document.querySelector<HTMLElement>('.headline[data-split]');
if (h && !reduce) {
  let i = 0;
  const split = (node: Node) => [...node.childNodes].forEach((c) => {
    if (c.nodeType === 3) {
      const f = document.createDocumentFragment();
      (c.textContent || '').split(/(\s+)/).forEach((w) => {
        if (!w.trim()) { f.append(w); return; }
        const s = document.createElement('span');
        s.className = 'w'; s.style.setProperty('--i', String(i++)); s.textContent = w; f.append(s);
      });
      c.replaceWith(f);
    } else split(c);
  });
  split(h);
}

// Lab cards: glow follows the pointer.
document.querySelectorAll<HTMLElement>('.card').forEach((a) => a.addEventListener('pointermove', (e) => {
  const r = a.getBoundingClientRect();
  a.style.setProperty('--mx', e.clientX - r.left + 'px');
  a.style.setProperty('--my', e.clientY - r.top + 'px');
}));

// Table of contents: on post pages the inline contents list moves to a side rail (one line per section,
// the current one highlighted) that opens on hover, or on click/tap/Enter. Without JavaScript, and in
// the feeds, it stays where the author put it.
const toc = document.querySelector<HTMLElement>('.prose nav.toc');
if (toc) {
  const side = document.createElement('aside');
  side.className = 'toc-side';
  const tab = document.createElement('button');
  tab.className = 'toc-tab';
  tab.setAttribute('aria-label', 'Contents');
  tab.setAttribute('aria-expanded', 'false');
  tab.setAttribute('aria-controls', 'toc-panel');
  tab.title = 'Contents';
  const panel = document.createElement('div');
  panel.className = 'toc-panel';
  panel.id = 'toc-panel';
  panel.append(toc);
  side.append(tab, panel);
  document.body.append(side);

  const top = [...toc.querySelectorAll(':scope > ul > li')];
  const lines = top.map(() => tab.appendChild(document.createElement('i')));
  const links = [...toc.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')];
  const targets = links.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1))));
  const topOf = (a: Element) => top.findIndex((li) => li.contains(a));

  const setOpen = (on: boolean) => { side.classList.toggle('open', on); tab.setAttribute('aria-expanded', String(on)); };
  const reveal = () => {   // keep the current section in view inside a long list
    const cur = toc.querySelector<HTMLElement>('a[aria-current]');
    if (cur) panel.scrollTop = Math.max(0, cur.offsetTop - panel.clientHeight / 2);
  };
  side.addEventListener('pointerenter', reveal);
  tab.addEventListener('click', reveal);
  tab.addEventListener('click', () => setOpen(!side.classList.contains('open')));
  side.addEventListener('focusout', (e) => { if (!side.contains(e.relatedTarget as Node)) setOpen(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && side.classList.contains('open')) { setOpen(false); tab.focus(); } });
  document.addEventListener('pointerdown', (e) => { if (!side.contains(e.target as Node)) setOpen(false); });
  // after following a link, stay shut until the pointer leaves (otherwise hover keeps it open over the text)
  links.forEach((a) => a.addEventListener('click', () => { setOpen(false); side.classList.add('shut'); (document.activeElement as HTMLElement)?.blur(); }));
  side.addEventListener('pointerleave', () => side.classList.remove('shut'));

  let current = -1, queued = false;
  const spy = () => {
    queued = false;
    let i = -1;
    targets.forEach((t, k) => { if (t && t.getBoundingClientRect().top < 140) i = k; });
    if (i === current) return;
    current = i;
    links.forEach((a, k) => (k === i ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current')));
    const t = i < 0 ? -1 : topOf(links[i]);
    lines.forEach((l, k) => l.classList.toggle('on', k === t));
  };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(spy); } }, { passive: true });
  spy();
}
