/* Viking Hacks: a winner's badge on a lanyard.
   The strap is a verlet rope drawn on canvas; the card is a DOM element hung from the rope's end.
   It drops in when the section comes into view, sways in a slight breeze, can be dragged and thrown,
   and turns over on a tap, click, Enter or Space. */
(() => {
  const hang = document.getElementById('hs-hang');
  if (!hang) return;
  const cv = hang.querySelector('.hs-strap'), ctx = cv.getContext('2d');
  const badge = document.getElementById('badge'), inner = badge.querySelector('.badge-in');
  const front = badge.querySelector('.bf.front'), back = badge.querySelector('.bf.back');
  const hint = document.getElementById('hs-hint');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (!fine && hint) hint.textContent = 'Drag the badge to swing it. Tap it to turn it over.';

  const wins = new Set([2, 7, 11, 15, 18]);
  badge.querySelector('.b-dots').innerHTML = Array.from({ length: 20 }, (_, i) => `<i class="${wins.has(i) ? 'win' : ''}"></i>`).join('');

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const N = 14, GRAV = 2400, DAMP = 0.993, ITER = 20, CLIP = 12;
  let W = 0, H = 0, dpr = 1, CW = 248, CH = 352, ropeLen = 200, seg = 15, dCard = 188;
  let anchor = { x: 0, y: 0 }, pts = [], C = null;
  let drag = null, target = { x: 0, y: 0 };
  let tiltY = 0, tiltX = 0, flipA = 0, flipV = 0, flipT = 0, t = 0;

  const pt = (x, y) => ({ x, y, px: x, py: y });
  function rest() {
    pts = Array.from({ length: N }, (_, i) => pt(anchor.x, anchor.y + i * seg));
    C = pt(anchor.x, anchor.y + ropeLen + dCard);
  }
  function raise() {
    // bunched up above the rail, pulled to one side, so it falls, snaps taut and swings
    pts = Array.from({ length: N }, (_, i) => pt(anchor.x + 40 + i * 6, anchor.y - 40 - i * 4));
    C = pt(anchor.x + 150, anchor.y - ropeLen * 0.6 - dCard);
  }
  function layout() {
    W = hang.clientWidth; H = hang.clientHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    CW = badge.offsetWidth; CH = badge.offsetHeight;
    ropeLen = clamp(H - CH - 80, 110, 230);
    seg = ropeLen / (N - 1);
    dCard = CLIP + CH * 0.5;
    anchor = { x: W < 620 ? W * 0.5 : W * 0.44, y: 0 };
  }

  function integrate(p, dt, ax) {
    const vx = (p.x - p.px) * DAMP, vy = (p.y - p.py) * DAMP;
    p.px = p.x; p.py = p.y;
    p.x += vx + ax * dt * dt; p.y += vy + GRAV * dt * dt;
  }
  function link(a, b, len, wa, wb, rigid) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-6;
    if (!rigid && d <= len) return;               // a strap goes slack, it never pushes
    const k = (d - len) / d / (wa + wb);
    a.x += dx * k * wa; a.y += dy * k * wa;
    b.x -= dx * k * wb; b.y -= dy * k * wb;
  }
  function step(dt) {
    t += dt;
    const wind = reduce || drag ? 0 : Math.sin(t * 0.7) * 22 + Math.sin(t * 1.9 + 1.3) * 9;
    for (let i = 1; i < N; i++) integrate(pts[i], dt, wind);
    integrate(C, dt, wind * 1.4);
    if (drag) {
      // keep the target within reach of the strap
      const dx = target.x - anchor.x, dy = target.y - anchor.y, d = Math.hypot(dx, dy), reach = ropeLen + dCard - 2;
      const tx = d > reach ? anchor.x + dx / d * reach : target.x, ty = d > reach ? anchor.y + dy / d * reach : target.y;
      C.x = tx; C.y = ty;
    }
    for (let k = 0; k < ITER; k++) {
      pts[0].x = anchor.x; pts[0].y = anchor.y;
      for (let i = 0; i < N - 1; i++) link(pts[i], pts[i + 1], seg, i === 0 ? 0 : 1, 1, false);
      link(pts[N - 1], C, dCard, 1, drag ? 0 : 0.35, true);
    }
    // flip spring
    flipV += ((flipT - flipA) * 170 - flipV * 20) * dt;
    flipA += flipV * dt;
  }

  function strapPath() {
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < N - 1; i++) { const mx = (pts[i].x + pts[i + 1].x) / 2, my = (pts[i].y + pts[i + 1].y) / 2; ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my); }
    ctx.lineTo(pts[N - 1].x, pts[N - 1].y);
  }
  const PRINT = 'VIKING HACKS   ';
  function render() {
    const last = pts[N - 1];
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    // rail hook
    ctx.fillStyle = '#1D2330'; ctx.beginPath(); ctx.arc(anchor.x, 1, 4, 0, Math.PI * 2); ctx.fill();
    // strap: edge, fabric, printed text
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    strapPath(); ctx.strokeStyle = '#1C2C9E'; ctx.lineWidth = 17; ctx.stroke();
    strapPath(); ctx.strokeStyle = '#2B3FE0'; ctx.lineWidth = 14; ctx.stroke();
    ctx.font = '700 8px "Schibsted Grotesk", Arial, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let s = 14, acc = 0, ci = 0;
    for (let i = 0; i < N - 1; i++) {
      const a = pts[i], b = pts[i + 1], L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L < 0.5) { acc += L; continue; }
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      while (s < acc + L && s < ropeLen - 6) {
        const u = (s - acc) / L, ch = PRINT[ci++ % PRINT.length];
        if (ch !== ' ') { ctx.save(); ctx.translate(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u); ctx.rotate(ang); ctx.fillText(ch, 0, 0); ctx.restore(); }
        s += 7.4;
      }
      acc += L;
    }
    // card
    const dx = C.x - last.x, dy = C.y - last.y, rot = -Math.atan2(dx, dy);
    const vx = C.x - C.px;
    tiltY += (clamp(-vx * 2.2, -38, 38) - tiltY) * 0.12;
    tiltX += (clamp((C.y - C.py) * 0.6, -12, 12) - tiltX) * 0.12;
    badge.style.transform = `translate3d(${(last.x - CW / 2).toFixed(2)}px, ${(last.y + CLIP).toFixed(2)}px, 0) rotate(${rot.toFixed(4)}rad)`;
    inner.style.transform = `rotateY(${(tiltY + flipA).toFixed(2)}deg) rotateX(${tiltX.toFixed(2)}deg)`;
    const gx = 50 + tiltY * 1.4 + rot * 60, gy = 16 + tiltX * 2 - Math.abs(rot) * 20;
    badge.style.setProperty('--gx', gx.toFixed(1) + '%'); badge.style.setProperty('--gy', gy.toFixed(1) + '%');
    badge.style.setProperty('--foil', (rot * 260 + tiltY * 5).toFixed(1));
  }

  // loop, only while on screen
  let raf = 0, visible = false, lastT = 0, acc = 0;
  const FIX = 1 / 120;
  function loop(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000 || FIX); lastT = now; acc += dt;
    while (acc >= FIX) { step(FIX); acc -= FIX; }
    render();
    raf = visible ? requestAnimationFrame(loop) : 0;
  }
  const wake = () => { if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(loop); } };

  let dropped = false;
  function drop() {
    if (dropped) return; dropped = true;
    badge.classList.add('is-in');
    if (!reduce) { raise(); wake(); }
  }

  // input
  const local = (e) => { const r = hang.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  function flip() {
    flipT = flipT ? 0 : 180;
    if (reduce) { flipA = flipT; flipV = 0; }
    const isBack = flipT === 180;
    badge.setAttribute('aria-pressed', String(isBack));
    front.setAttribute('aria-hidden', String(isBack)); back.setAttribute('aria-hidden', String(!isBack));
    wake(); if (reduce) render();
  }
  badge.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !C) return;
    const p = local(e);
    drag = { id: e.pointerId, ox: C.x - p.x, oy: C.y - p.y, x0: e.clientX, y0: e.clientY, t0: performance.now(), moved: false };
    target = { x: C.x, y: C.y };
    badge.setPointerCapture(e.pointerId); badge.classList.add('is-drag'); wake();
  });
  badge.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const p = local(e); target.x = p.x + drag.ox; target.y = p.y + drag.oy;
    if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 6) drag.moved = true;
  });
  const end = (e) => {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const tap = !drag.moved && performance.now() - drag.t0 < 450;
    drag = null; badge.classList.remove('is-drag');
    if (tap) flip();
  };
  badge.addEventListener('pointerup', end);
  badge.addEventListener('pointercancel', end);
  badge.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); }
    else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !reduce) { e.preventDefault(); C.px += e.key === 'ArrowLeft' ? 9 : -9; wake(); }
  });

  layout(); rest(); render();
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) wake(); }, { rootMargin: '80px 0px' }).observe(hang);
    new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); drop(); } }, { threshold: 0.35 }).observe(hang);
  } else { visible = true; drop(); }
  if (reduce) { badge.classList.add('is-in'); dropped = true; }
  let rt = 0;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { layout(); rest(); render(); }, 120); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => render());
})();
