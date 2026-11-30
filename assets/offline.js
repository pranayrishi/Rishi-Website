/* Offline: the snowboarding stage.
   Layers, back to front: photo window, outlined word, filled word (clipped to the window),
   cut-out rider, snow. The photo and the cut-out always share one transform, so the rider
   stays registered with the scene while the window opens and the camera dollies. */
(() => {
  const sec = document.getElementById('offline');
  if (!sec) return;
  const stage = sec.querySelector('.off-stage'), bg = sec.querySelector('.off-bg'), cut = sec.querySelector('.off-cut');
  const ghost = sec.querySelector('.off-w.ghost'), solid = sec.querySelector('.off-w.solid'), cap = sec.querySelector('.off-cap');
  const cv = sec.querySelector('.off-snow'), ctx = cv.getContext('2d');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePtr = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const WORD = 'OFFLINE', N = WORD.length;
  [ghost, solid].forEach((el) => { el.innerHTML = [...WORD].map((c) => `<span>${c}</span>`).join(''); });
  const gl = [...ghost.children], sl = [...solid.children];

  const IW = 900, IH = 1600;                               // photo size in px
  const R = { x0: 150, x1: 720, y0: 360, y1: 1085 };       // the open window, in photo px
  const S = { x0: 432, x1: 470, y0: 745, y1: 790 };        // the window before it opens: hidden behind his chest
  const C = { x: 445, y: 870 };                            // dolly centre, his torso
  const HIPS = 850, HELMET = 598;                          // where the word sits, in photo px (desktop, phone)

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  const band = (p, a, b) => clamp((p - a) / (b - a));

  let W = 0, H = 0, s = 1, baseX = 0, baseY = 0, fs = 100, wordW = 0, wordH = 0, wordX = 0, wordY = 0, dpr = 1, mobile = false;
  const st = { p: reduce ? 1 : 0 };
  const mouse = { x: 0, y: 0, tx: 0, ty: 0, vx: 0 };
  let frame = { X0: 0, Y0: 0, X1: 0, Y1: 0 };

  function layout() {
    W = stage.clientWidth; H = stage.clientHeight; mobile = W < 700;
    const rw = R.x1 - R.x0, rh = R.y1 - R.y0;
    const frameH = Math.min(H * (mobile ? 0.58 : 0.72), W * (mobile ? 0.8 : 0.6) * rh / rw);
    s = frameH / rh;
    const fx = (W - rw * s) / 2 + (mobile ? 0 : W * 0.04);
    const fy = (H - frameH) / 2 + (mobile ? -H * 0.04 : H * 0.03);
    baseX = fx - R.x0 * s; baseY = fy - R.y0 * s;
    [bg, cut].forEach((el) => { el.style.width = IW * s + 'px'; el.style.height = IH * s + 'px'; });
    // fit the word edge to edge
    [ghost, solid].forEach((el) => { el.style.fontSize = '100px'; });
    const w100 = gl.reduce((a, el) => a + el.offsetWidth, 0) || 400;
    fs = 100 * (W * (mobile ? 0.96 : 0.95)) / w100;
    [ghost, solid].forEach((el) => { el.style.fontSize = fs.toFixed(2) + 'px'; });
    wordW = ghost.offsetWidth; wordH = ghost.offsetHeight;
    wordX = (W - wordW) / 2;
    wordY = baseY + (mobile ? HELMET : HIPS) * s - wordH * 0.5;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    seedSnow();
  }

  function render() {
    const p = st.p;
    mouse.x += (mouse.tx - mouse.x) * 0.06; mouse.y += (mouse.ty - mouse.y) * 0.06;
    const open = ease(band(p, 0, 0.42));
    const k = p < 0.5 ? lerp(1.14, 1, ease(p / 0.5)) : lerp(1, 1.035, (p - 0.5) / 0.5);
    const drift = -H * 0.025 * ease(band(p, 0.45, 1));
    const cx = baseX + C.x * s, cy = baseY + C.y * s;
    const tx = baseX * k + cx * (1 - k) - mouse.x * 8, ty = baseY * k + cy * (1 - k) + drift - mouse.y * 5;
    const tf = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${k.toFixed(4)})`;
    bg.style.transform = cut.style.transform = tf;

    // window, in photo px, then in stage px
    const r = { x0: lerp(S.x0, R.x0, open), x1: lerp(S.x1, R.x1, open), y0: lerp(S.y0, R.y0, open), y1: lerp(S.y1, R.y1, open) };
    bg.style.clipPath = `inset(${(r.y0 * s).toFixed(1)}px ${((IW - r.x1) * s).toFixed(1)}px ${((IH - r.y1) * s).toFixed(1)}px ${(r.x0 * s).toFixed(1)}px round ${lerp(30, 6, open).toFixed(1)}px)`;
    frame = { X0: tx + r.x0 * s * k, X1: tx + r.x1 * s * k, Y0: ty + r.y0 * s * k, Y1: ty + r.y1 * s * k };

    // the word: rises letter by letter, tracking closes in, drifts against the photo
    const wx = wordX + mouse.x * 14, wy = wordY + lerp(H * 0.04, -H * 0.035, p) + mouse.y * 8;
    const wt = `translate3d(${wx.toFixed(2)}px, ${wy.toFixed(2)}px, 0)`;
    ghost.style.transform = solid.style.transform = wt;
    for (let i = 0; i < N; i++) {
      const a = 0.08 + i * 0.035, e = ease(band(p, a, a + 0.3));
      const spread = (i - (N - 1) / 2) * fs * 0.09 * (1 - ease(band(p, 0.05, 0.55)));
      const t = `translate3d(${spread.toFixed(2)}px, ${((1 - e) * 62).toFixed(2)}%, 0)`;
      gl[i].style.transform = sl[i].style.transform = t;
      gl[i].style.opacity = sl[i].style.opacity = e.toFixed(3);
    }
    const lx0 = frame.X0 - wx, lx1 = frame.X1 - wx, ly0 = frame.Y0 - wy, ly1 = frame.Y1 - wy;
    const box = `${lx0.toFixed(1)}px ${ly0.toFixed(1)}px, ${lx1.toFixed(1)}px ${ly0.toFixed(1)}px, ${lx1.toFixed(1)}px ${ly1.toFixed(1)}px, ${lx0.toFixed(1)}px ${ly1.toFixed(1)}px`;
    solid.style.clipPath = `polygon(${box})`;
    ghost.style.clipPath = `polygon(evenodd, -4000px -4000px, 9000px -4000px, 9000px 9000px, -4000px 9000px, -4000px -4000px, ${lx0.toFixed(1)}px ${ly0.toFixed(1)}px, ${lx0.toFixed(1)}px ${ly1.toFixed(1)}px, ${lx1.toFixed(1)}px ${ly1.toFixed(1)}px, ${lx1.toFixed(1)}px ${ly0.toFixed(1)}px, ${lx0.toFixed(1)}px ${ly0.toFixed(1)}px)`;

    const c = ease(band(p, 0.55, 0.8));
    cap.style.opacity = c.toFixed(3);
    cap.style.transform = `translate3d(0, ${((1 - c) * 18).toFixed(1)}px, 0)`;
  }

  // snow at two depths: far flakes live inside the photo window, near flakes fall across everything
  let flakes = [];
  function seedSnow() {
    const n = reduce ? 0 : Math.round(clamp(W * H / 9000, 50, 150));
    flakes = Array.from({ length: n }, () => newFlake(true));
  }
  function newFlake(anywhere) {
    const z = Math.random();
    return { x: Math.random() * W, y: anywhere ? Math.random() * H : -10, z, r: 0.7 + z * z * 3.6, ph: Math.random() * 6.28, sw: 6 + Math.random() * 14 };
  }
  let last = 0;
  function snow(t) {
    const dt = Math.min(0.05, (t - last) / 1000 || 0.016); last = t;
    mouse.vx *= 0.94;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    // far: clipped to the window
    ctx.save(); ctx.beginPath(); ctx.rect(frame.X0, frame.Y0, frame.X1 - frame.X0, frame.Y1 - frame.Y0); ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (const f of flakes) if (f.z < 0.55) { step(f, dt); ctx.beginPath(); ctx.arc(f.x + Math.sin(f.ph) * f.sw, f.y, f.r, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    // near: everywhere, with a faint shadow so they read on the light page
    ctx.save(); ctx.shadowColor = 'rgba(29,35,48,.22)'; ctx.shadowBlur = 5;
    for (const f of flakes) if (f.z >= 0.55) {
      step(f, dt);
      ctx.globalAlpha = f.z > 0.93 ? 0.55 : 0.92;
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(f.x + Math.sin(f.ph) * f.sw, f.y, f.z > 0.93 ? f.r * 1.6 : f.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  function step(f, dt) {
    f.y += (16 + f.z * 52) * dt; f.ph += dt * (0.6 + f.z * 0.8); f.x += mouse.vx * (0.3 + f.z) * dt * 60;
    if (f.y > H + 10) Object.assign(f, newFlake(false));
    if (f.x < -20) f.x += W + 40; else if (f.x > W + 20) f.x -= W + 40;
  }

  // run only while the stage is on screen
  let raf = 0, visible = false;
  const loop = (t) => { render(); snow(t); raf = visible ? requestAnimationFrame(loop) : 0; };
  const start = () => { if (!raf && !reduce) raf = requestAnimationFrame(loop); };
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); }, { rootMargin: '120px 0px' }).observe(sec);
  }

  if (finePtr && !reduce) {
    let lastX = null;
    stage.addEventListener('pointermove', (e) => {
      const b = stage.getBoundingClientRect();
      mouse.tx = ((e.clientX - b.left) / b.width - 0.5) * 2; mouse.ty = ((e.clientY - b.top) / b.height - 0.5) * 2;
      if (lastX !== null) mouse.vx = clamp(mouse.vx + (e.clientX - lastX) * 0.02, -3, 3);
      lastX = e.clientX;
    });
    stage.addEventListener('pointerleave', () => { mouse.tx = mouse.ty = 0; lastX = null; });
  }

  const relayout = () => { layout(); render(); };
  relayout();
  window.addEventListener('resize', relayout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);

  if (reduce || !window.gsap || !window.ScrollTrigger) { sec.classList.add('is-static'); st.p = 1; render(); return; }
  gsap.to(st, {
    p: 1, ease: 'none',
    scrollTrigger: { trigger: sec, start: 'top top', end: () => '+=' + Math.round(window.innerHeight * 1.6), pin: true, scrub: 0.8, invalidateOnRefresh: true, onRefresh: relayout },
  });
})();
