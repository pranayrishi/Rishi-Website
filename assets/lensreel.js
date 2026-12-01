/* WayFinder AI: three lenses, recorded through Snap Spectacles.
   Plays when in view, blinks between clips, captions follow what's happening on screen,
   tabs show progress. With reduced motion nothing autoplays: a Play button starts it. */
(() => {
  const root = document.getElementById('wayfinder');
  if (!root) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const vid = root.querySelector('.lr-vid'), screen = root.querySelector('.lr-screen');
  const tabs = [...root.querySelectorAll('[role="tab"]')], bars = tabs.map((t) => t.querySelector('.lr-bar i'));
  const lidT = root.querySelector('.lr-lid.top'), lidB = root.querySelector('.lr-lid.bot');
  const nameEl = root.querySelector('.lr-name'), tcEl = root.querySelector('.lr-tc'), cap = root.querySelector('.lr-cap span');
  const playBtn = root.querySelector('.lr-play'), phone = root.querySelector('.lr-pv');

  const LENSES = [
    { name: 'AI Assistant', src: 'assets/vid/lens-assistant.mp4', poster: 'assets/vid/lens-assistant.jpg',
      cues: [[0, 'Look at something'], [1.8, 'Frame it with your fingers'], [3.9, 'The assistant describes the scene']] },
    { name: 'Outdoor Navigation', src: 'assets/vid/lens-navigation.mp4', poster: 'assets/vid/lens-navigation.jpg',
      cues: [[0, 'A compass floats in view'], [3.6, 'Pinch to interact, no controller'], [11.4, 'The map opens in front of you']] },
    { name: 'Path Pioneer', src: 'assets/vid/lens-path.mp4', poster: 'assets/vid/lens-path.jpg',
      cues: [[0, 'A path laid across the table'], [4.6, 'Walk to the start']] },
  ];
  let cur = 0, visible = false, started = false, userPaused = reduce, busy = false, capText = '';

  const ease = (el, from, to, ms, fn) => el.animate([{ transform: `scaleY(${from})` }, { transform: `scaleY(${to})` }], { duration: ms, easing: fn, fill: 'forwards' }).finished;
  async function blink(mid) {
    if (reduce) { await mid(); return; }
    await Promise.all([ease(lidT, 0, 1, 150, 'cubic-bezier(.55,0,1,.45)'), ease(lidB, 0, 1, 150, 'cubic-bezier(.55,0,1,.45)')]);
    await mid();
    await Promise.all([ease(lidT, 1, 0, 260, 'cubic-bezier(.23,1,.32,1)'), ease(lidB, 1, 0, 260, 'cubic-bezier(.23,1,.32,1)')]);
  }
  function setCap(t) {
    if (t === capText) return; capText = t;
    cap.classList.add('out');
    setTimeout(() => { cap.textContent = t; cap.classList.remove('out'); }, reduce ? 0 : 160);
  }
  function load(i) {
    return new Promise((res) => {
      const L = LENSES[i];
      vid.poster = L.poster; vid.src = L.src; vid.setAttribute('aria-label', `${L.name} lens, recorded through the glasses`);
      nameEl.textContent = L.name; capText = ''; setCap(L.cues[0][1]);
      tabs.forEach((t, k) => { const on = k === i; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
      bars.forEach((b, k) => { b.style.transform = `scaleX(${k < i ? 1 : 0})`; });
      const done = () => { vid.removeEventListener('loadeddata', done); res(); };
      vid.addEventListener('loadeddata', done); setTimeout(done, 1500);
      vid.load();
    });
  }
  async function go(i, play = true) {
    if (busy) return; busy = true;
    cur = (i + LENSES.length) % LENSES.length;
    await blink(() => load(cur));
    busy = false;
    if (play && !userPaused && visible) vid.play().catch(() => {});
  }
  function tick() {
    const L = LENSES[cur], t = vid.currentTime || 0, d = vid.duration || 1;
    bars[cur].style.transform = `scaleX(${Math.min(1, t / d).toFixed(4)})`;
    const s = Math.floor(t), cs = Math.floor((t - s) * 10);
    tcEl.textContent = `00:${String(s).padStart(2, '0')}.${cs}`;
    let c = L.cues[0][1]; for (const [at, txt] of L.cues) if (t >= at) c = txt;
    setCap(c);
    if (!vid.paused) requestAnimationFrame(tick);
  }
  vid.addEventListener('play', () => { root.classList.remove('is-paused'); requestAnimationFrame(tick); });
  vid.addEventListener('pause', () => { if (!vid.ended) tick(); });
  vid.addEventListener('ended', () => { bars[cur].style.transform = 'scaleX(1)'; go(cur + 1); });

  tabs.forEach((t, k) => {
    t.addEventListener('click', () => { if (reduce && userPaused) { userPaused = false; } go(k); });
    t.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault(); const n = (k + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + tabs.length) % tabs.length;
      tabs[n].focus(); go(n);
    });
  });
  playBtn.addEventListener('click', () => { userPaused = false; if (!vid.src) load(cur).then(() => vid.play().catch(() => {})); else vid.play().catch(() => {}); });
  screen.addEventListener('click', (e) => {
    if (e.target === playBtn) return;
    if (vid.paused) { userPaused = false; vid.play().catch(() => {}); }
    else { userPaused = true; vid.pause(); root.classList.add('is-paused'); }
  });

  // tilt the screen a little toward the cursor, like turning your head
  if (fine && !reduce) {
    root.querySelector('.lr-view').addEventListener('pointermove', (e) => {
      const r = screen.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      screen.style.transform = `rotateY(${(x * 5).toFixed(2)}deg) rotateX(${(-y * 4).toFixed(2)}deg)`;
    });
    root.querySelector('.lr-view').addEventListener('pointerleave', () => { screen.style.transform = ''; });
  }

  if (reduce) root.classList.add('is-paused');
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) {
      if (!started) { started = true; load(cur).then(() => { if (!userPaused) vid.play().catch(() => root.classList.add('is-paused')); }); if (!reduce) { phone.src = 'assets/vid/glasses-phone.mp4'; phone.play().catch(() => {}); } }
      else { if (!userPaused) vid.play().catch(() => {}); if (!reduce) phone.play().catch(() => {}); }
    } else { vid.pause(); phone.pause(); }
  }, { threshold: 0.35 });
  io.observe(root.querySelector('.lr-view'));
  document.addEventListener('visibilitychange', () => { if (document.hidden) { vid.pause(); phone.pause(); } else if (visible && !userPaused) vid.play().catch(() => {}); });
})();
