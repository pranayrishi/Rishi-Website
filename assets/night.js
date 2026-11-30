/* Night: the photo sits in the dark and a flashlight follows the cursor (or a tap).
   Only the streetlights shine on their own. A WebGL pass adds moonlight on warm leaves,
   a soft beam with a little haze, a sheen that slides over bright surfaces, and film grain.
   Without WebGL, or with reduced motion, the photo is simply shown lit. */
(() => {
  const sec = document.getElementById('halloween');
  if (!sec) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) return;
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const view = sec.querySelector('.night-view'), cv = sec.querySelector('.night-gl');
  const btn = document.getElementById('night-btn'), hint = document.getElementById('night-hint');
  const gl = cv.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: false });
  if (!gl) return;

  const VS = `attribute vec2 aPos; uniform vec2 uRes; varying vec2 vP;
    void main(){ vP = vec2((aPos.x * .5 + .5) * uRes.x, (.5 - aPos.y * .5) * uRes.y); gl_Position = vec4(aPos, 0., 1.); }`;
  const FS = `precision mediump float;
    varying vec2 vP;
    uniform sampler2D uTex, uGlow;
    uniform vec2 uRes, uOff, uImg, uLight;
    uniform float uR, uPow, uOn, uTime;
    uniform vec3 uBg;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
    void main(){
      vec2 uv = (vP - uOff) / uImg;
      float inside = step(0., uv.x) * step(uv.x, 1.) * step(0., uv.y) * step(uv.y, 1.);
      float edge = smoothstep(0., .05, uv.x) * smoothstep(1., .95, uv.x) * smoothstep(0., .035, uv.y) * smoothstep(1., .965, uv.y);
      vec3 c = texture2D(uTex, uv).rgb * inside;
      vec3 g = texture2D(uGlow, uv).rgb * inside;
      float lum = dot(c, vec3(.299, .587, .114));
      float warm = clamp((c.r - c.b) * 2.5, 0., 1.);
      vec3 amb = c * (vec3(.04, .05, .08) + warm * .1);
      float d = distance(vP, uLight);
      float n = noise(vP / (uR * .35) + vec2(uTime * .15, -uTime * .1));
      float beam = smoothstep(uR, uR * .18, d) * (.86 + .14 * n);
      float core = smoothstep(uR * .5, 0., d);
      float L = mix(uPow * (beam + core * .2), 1., uOn);
      vec3 lit = c * L * vec3(1.05, 1., .93);
      float band = exp(-pow((uv.x * .85 + uv.y * .55 - fract(uTime * .085) * 2.6 + .4) * 9., 2.));
      vec3 spec = vec3(band * smoothstep(.6, .92, lum) * L * .22);
      vec3 haze = vec3(1., .95, .86) * uPow * (1. - uOn) * smoothstep(uR * 1.15, 0., d) * (.022 + .02 * n);
      float tw = .9 + .1 * sin(uTime * 2.3 + uv.x * 30.);
      vec3 col = uBg + (amb + lit + spec) * edge + g * edge * tw + haze;
      col += (hash(vP + fract(uTime) * 100.) - .5) * .03;
      gl_FragColor = vec4(col, 1.);
    }`;
  function sh(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
  let prog;
  try { prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link'); }
  catch (e) { return; }
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'aPos'); gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
  const U = {}; ['uTex', 'uGlow', 'uRes', 'uOff', 'uImg', 'uLight', 'uR', 'uPow', 'uOn', 'uTime', 'uBg'].forEach((n) => (U[n] = gl.getUniformLocation(prog, n)));
  gl.uniform3f(U.uBg, 7 / 255, 8 / 255, 9 / 255);
  gl.uniform1i(U.uTex, 0); gl.uniform1i(U.uGlow, 1);

  function texture(unit, src) {
    return new Promise((res, rej) => {
      const im = new Image(); im.decoding = 'async';
      im.onload = () => {
        const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
        [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((p) => gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE));
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        res(im);
      };
      im.onerror = rej; im.src = src;
    });
  }

  const IW = 1920, IH = 1440;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  let W = 0, H = 0, dpr = 1, s = 1, offX = 0, offY = 0, R = 220;
  const light = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 };
  let power = 0, on = 0, onT = 0, boost = 1, boostT = 1, t0 = performance.now();
  let introAt = -1, userAt = -1;
  const img2px = (u, v) => ({ x: offX + u * IW * s, y: offY + v * IH * s });

  function layout() {
    W = view.clientWidth; H = view.clientHeight; dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    gl.viewport(0, 0, cv.width, cv.height);
    // fit the part that matters: helmet to streetlights, shoulder to shoulder
    s = Math.min(Math.max(W / IW, H / IH), H / (0.85 * IH), W / (0.6 * IW));
    const iw = IW * s, ih = IH * s;
    offX = (W - iw) / 2;
    offY = ih > H ? clamp(H / 2 - 0.525 * ih, H - ih, 0) : (H - ih) / 2;
    R = clamp(Math.min(W, H) * 0.3, 130, 300);
  }
  const helmet = () => img2px(0.5, 0.27);

  // flicker on, then glide to the helmet
  const FLICK = [[0, 0], [90, 1], [150, 0.05], [260, 0.85], [300, 0.1], [430, 1]];
  function powerAt(ms) { let v = 0; for (const [t, p] of FLICK) if (ms >= t) v = p; return v; }

  function frame(now) {
    const t = (now - t0) / 1000, dt = Math.min(0.05, (now - (frame.last || now)) / 1000) || 0.016; frame.last = now;
    if (introAt >= 0) power = powerAt(now - introAt);
    // where the light wants to go
    const idle = userAt < 0 || now - userAt > (fine ? 2200 : 3200);
    if (introAt >= 0 && now - introAt > 700 && idle && !(fine && pointerIn)) {
      const h = helmet(), a = t * 0.45;
      light.tx = h.x + Math.sin(a) * W * 0.08; light.ty = h.y + H * 0.14 + Math.sin(a * 1.7) * H * 0.18;
    }
    // critically damped spring
    const k = 60, c = 2 * Math.sqrt(k);
    light.vx += ((light.tx - light.x) * k - light.vx * c) * dt; light.vy += ((light.ty - light.y) * k - light.vy * c) * dt;
    light.x += light.vx * dt; light.y += light.vy * dt;
    on += (onT - on) * Math.min(1, dt * 5);
    boost += (boostT - boost) * Math.min(1, dt * 12);

    gl.uniform2f(U.uRes, cv.width, cv.height);
    gl.uniform2f(U.uOff, offX * dpr, offY * dpr);
    gl.uniform2f(U.uImg, IW * s * dpr, IH * s * dpr);
    gl.uniform2f(U.uLight, light.x * dpr, light.y * dpr);
    gl.uniform1f(U.uR, R * boost * dpr);
    gl.uniform1f(U.uPow, power); gl.uniform1f(U.uOn, on); gl.uniform1f(U.uTime, t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    raf = visible ? requestAnimationFrame(frame) : 0;
  }

  let raf = 0, visible = false, ready = false, pointerIn = false;
  const wake = () => { if (!raf && ready) { frame.last = 0; raf = requestAnimationFrame(frame); } };
  const local = (e) => { const r = view.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  if (fine) {
    sec.addEventListener('pointermove', (e) => { const p = local(e); light.tx = p.x; light.ty = p.y; pointerIn = true; userAt = performance.now(); });
    sec.addEventListener('pointerleave', () => { pointerIn = false; userAt = performance.now(); const h = helmet(); light.tx = h.x; light.ty = h.y; });
    view.addEventListener('pointerdown', () => { boostT = 1.18; });
    window.addEventListener('pointerup', () => { boostT = 1; });
  } else {
    hint.textContent = 'Tap anywhere on the photo to point the light.';
    view.addEventListener('pointerdown', (e) => { const p = local(e); light.tx = p.x; light.ty = p.y; userAt = performance.now(); });
  }
  btn.addEventListener('click', () => {
    onT = onT ? 0 : 1;
    btn.setAttribute('aria-pressed', String(!!onT));
    btn.textContent = onT ? 'Lights off' : 'Lights on';
    if (introAt < 0) { introAt = performance.now() - 1000; power = 1; }
    wake();
  });

  Promise.all([texture(0, 'assets/img/halloween.jpg'), texture(1, 'assets/img/halloween-glow.jpg')]).then(() => {
    ready = true; sec.classList.add('gl'); if (fine) sec.classList.add('fine');
    layout();
    const st = img2px(0.12, 0.3); light.x = light.tx = st.x; light.y = light.ty = st.y;
    const h = helmet(); light.tx = h.x; light.ty = h.y + H * 0.04;
    if (visible) wake();
  }).catch(() => {});

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) wake(); }, { rootMargin: '60px 0px' }).observe(sec);
    new IntersectionObserver(([e], o) => { if (e.isIntersecting && introAt < 0) { o.disconnect(); introAt = performance.now(); wake(); } }, { threshold: 0.45 }).observe(sec);
  }
  window.addEventListener('resize', () => { if (ready) layout(); });
})();
