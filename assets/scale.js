/* The scale ruler: 10^7 m at the top, atoms near the bottom, and below them, math.
   During the opening descent it is the altimeter. Afterwards it sits at the left edge and
   shows the scale of whatever you are reading; its points jump to the figures at each scale. */
(() => {
  const TOP = 7, BOT = -11.6;
  const STOPS = [
    { id: 'cubesat', z: 7, label: 'Fig. 6, CubeSats in orbit' },
    { id: 'asdrp', z: 2, label: 'Fig. 11, drones over an orchard' },
    { id: 'top', z: 0, label: 'Human scale' },
    { id: 'monoscan', z: -5, label: 'Fig. 9, single-layer flakes' },
    { id: 'reservoir', z: -7, label: 'Fig. 10, spin oscillators' },
    { id: 'biophysics', z: -8, label: 'Fig. 7, a protein’s radical pair' },
    { id: 'magnons', z: -9.3, label: 'Fig. 8, spin waves in a lattice' },
    { id: 'formal', z: -11.6, label: 'Fig. 5, proofs: below atoms, math' },
  ];
  const sup = (n) => String(n).replace(/-/g, '⁻').replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]);
  const zLabel = (z) => (z <= -11 ? 'Math' : `10${sup(Math.round(z))} m`);
  const y = (z) => ((TOP - z) / (TOP - BOT)) * 100;

  const nav = document.createElement('nav');
  nav.className = 'scale'; nav.id = 'scale'; nav.setAttribute('aria-label', 'Scale of the work on this page');
  let ticks = '';
  for (let z = TOP; z >= -10; z--) {
    const major = z === 7 || z === 4 || z === 2 || z === 0 || z === -5 || z === -8 || z === -10;
    ticks += `<span class="sc-tick${major ? ' major' : ''}" style="top:${y(z).toFixed(2)}%">${major ? `<em>10${sup(z)}</em>` : ''}</span>`;
  }
  ticks += `<span class="sc-tick major cap" style="top:100%"><em>Math</em></span>`;
  const stops = STOPS.map((s) => `<a class="sc-stop" href="#${s.id}" style="top:${y(s.z).toFixed(2)}%" data-z="${s.z}"><span>${s.label}</span></a>`).join('');
  nav.innerHTML = `<div class="sc-track" aria-hidden="true">${ticks}</div>${stops}<div class="sc-mark" aria-hidden="true"><i></i><b>10⁰ m</b></div>`;
  document.body.appendChild(nav);
  const mark = nav.querySelector('.sc-mark'), mLabel = mark.querySelector('b');

  let z = 0;
  function setZ(v, text) {
    z = Math.max(BOT, Math.min(TOP, v));
    mark.style.top = y(z).toFixed(3) + '%';
    mLabel.textContent = text || zLabel(z);
  }
  setZ(0);

  // after the intro: follow the section in view
  const SECT = {}; STOPS.forEach((s) => (SECT[s.id] = s.z));
  let introOn = document.documentElement.classList.contains('descent');
  if (introOn) nav.classList.add('is-intro');
  const secs = [...document.querySelectorAll('main section[id], main article[id], section[id], article.chapter[id]')];
  function follow() {
    if (introOn) return;
    const line = window.innerHeight * 0.45; let cur = null;
    for (const s of secs) { const r = s.getBoundingClientRect(); if (r.top <= line && r.bottom > line) cur = s; }
    const v = cur && SECT[cur.id] !== undefined ? SECT[cur.id] : 0;
    if (v !== z) setZ(v);
    nav.querySelectorAll('.sc-stop').forEach((a) => a.classList.toggle('on', cur && a.getAttribute('href') === '#' + cur.id));
  }
  let raf = 0;
  window.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; follow(); }); }, { passive: true });
  window.addEventListener('resize', follow);
  follow();

  window.ScaleNav = {
    setZ,
    intro(on) { introOn = on; nav.classList.toggle('is-intro', on); if (!on) { nav.classList.add('is-settling'); setTimeout(() => nav.classList.remove('is-settling'), 900); follow(); } },
  };
})();
