// Inlined in <head> (blocking, tiny) so the theme is set before first paint and the
// page-reveal listener exists before the first render. Everything else is deferred.
(() => {
  const root = document.documentElement;
  let t = null;
  try { t = localStorage.getItem('theme'); } catch {}
  root.dataset.theme = t || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  root.classList.add('js'); // lets CSS hide what scripts will move (the inline contents list) before first paint

  // Crossing rooms (essays <-> lab): the new room grows out of the clicked link.
  addEventListener('pagereveal', (e) => {
    let vt = null;
    try { vt = JSON.parse(sessionStorage.getItem('vt') || 'null'); sessionStorage.removeItem('vt'); } catch {}
    if (!e.viewTransition || !vt) return;
    if (vt.room !== root.dataset.room) {
      e.viewTransition.types.add('room');
      root.style.setProperty('--vx', vt.x + 'px');
      root.style.setProperty('--vy', vt.y + 'px');
    }
  });
  addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || a.origin !== location.origin) return;
    try { sessionStorage.setItem('vt', JSON.stringify({ x: e.clientX, y: e.clientY, room: root.dataset.room })); } catch {}
  });
})();
