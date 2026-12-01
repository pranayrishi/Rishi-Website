/* The descent: from low Earth orbit to the page, in one continuous camera move.
   1. Orbit, 550 km, night over the eastern Pacific. Two 3U CubeSats hold formation in front of
      the camera (Fig. 6), lit by a sun that has set for the ground below but not for them.
   2. The camera leaves the formation and dives toward the Bay Area's lights.
   3. The lights lift off the ground and settle into the points the page opens with, as night
      turns into the page.
   Imagery: NASA Blue Marble, Black Marble and cloud mosaics (public domain). City lights are
   placed from Black Marble radiance inside Natural Earth urban areas, freeways and coastline.
   The atmosphere is single scattering (Rayleigh and Mie) with a thin airglow layer; the moon
   lights the clouds and lays a glint on the ocean. Time advances in capped steps, so a dropped
   frame slows the film rather than making it jump. */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';

const html = document.documentElement;
const root = document.getElementById('descent');
if (root && html.classList.contains('descent') && !window.__descentAborted) {
  try { run(); } catch (e) { console.warn('descent', e); bail(); }
}
function bail() {
  if (!html.classList.contains('descent')) return;
  html.classList.remove('descent');
  if (window.ScaleNav) window.ScaleNav.intro(false);
  window.dispatchEvent(new Event('descent:done'));
}

function run() {
  window.__descentStarted = true;
  const D2R = Math.PI / 180, RKM = 6371;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const band = (t, a, b) => clamp((t - a) / (b - a));
  const eio = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const eo = (t) => 1 - Math.pow(1 - t, 3);
  const ss = (t) => t * t * t * (t * (t * 6 - 15) + 10);           // smootherstep
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const ll = (lat, lon, r = 1) => { const la = lat * D2R, ph = (lon + 180) * D2R; return V(-Math.cos(ph) * Math.cos(la) * r, Math.sin(la) * r, Math.sin(ph) * Math.cos(la) * r); };
  const local = (p) => { const U = p.clone().normalize(); const N = V(0, 1, 0).sub(U.clone().multiplyScalar(U.y)).normalize(); return { U, N, E: V().crossVectors(N, U) }; };
  const dirAE = (f, az, el) => f.N.clone().multiplyScalar(Math.cos(el) * Math.cos(az)).addScaledVector(f.E, Math.cos(el) * Math.sin(az)).addScaledVector(f.U, Math.sin(el)).normalize();
  const azTo = (f, p, q) => { const d = q.clone().sub(p); d.addScaledVector(f.U, -d.dot(f.U)); return Math.atan2(d.dot(f.E), d.dot(f.N)); };

  const ui = {
    place: root.querySelector('.ds-place'), note: root.querySelector('.ds-note'), alt: root.querySelector('.ds-alt b'),
    bar: root.querySelector('.ds-load-bar i'), skip: root.querySelector('.ds-skip'), sub: root.querySelector('.ds-sub'), name: root.querySelector('.ds-name'),
  };
  const W0 = () => window.innerWidth, H0 = () => window.innerHeight;
  const small = Math.min(W0(), H0()) < 600;
  const portrait = W0() < H0() * 0.9;

  const cv = root.querySelector('.ds-gl');
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.25 : 1.5));
  renderer.setSize(W0(), H0(), false);
  renderer.setClearColor(0x000000, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  const PR = renderer.getPixelRatio();

  /* ------------------------------------------------ where everything is */
  const ALT_A = 550 / RKM, ALT_END = 92 / RKM;
  const R_ATM = 1.025;
  const BAY = ll(37.62, -122.2), BAY_LOOK = ll(37.74, -122.22);
  const G0 = ll(30.6, -133.2), G1 = ll(36.62, -122.05);           // ground track: eastern Pacific to just south of the Bay
  const T = { a: 3.9, b: 6.7, morph0: 6.2, morph1: 8.7, fog0: 7.0, fog1: 8.5, end: 9.3 };
  const FOV = portrait ? 62 : 46;
  const tanHalf = Math.tan((FOV / 2) * D2R);

  const slerpDir = (a, b, w) => { const om = Math.acos(clamp(a.dot(b), -1, 1)); if (om < 1e-6) return a.clone(); const s = Math.sin(om); return a.clone().multiplyScalar(Math.sin((1 - w) * om) / s).addScaledVector(b, Math.sin(w * om) / s); };
  const g0 = G0.clone().normalize(), g1 = G1.clone().normalize();
  function camPos(t) {
    const w = 0.16 * (t / T.end) + 0.84 * ss(band(t, T.a - 0.7, T.b + 0.9));
    const ua = band(t, T.a - 0.5, T.end), drop = 1 - Math.pow(1 - ss(ua), 2.4);
    const alt = Math.exp(lerp(Math.log(ALT_A), Math.log(ALT_END), drop));
    return slerpDir(g0, g1, w).multiplyScalar(1 + alt);
  }
  const tmpM = new THREE.Matrix4();
  const look = (eye, target, up) => new THREE.Quaternion().setFromRotationMatrix(tmpM.lookAt(eye, target, up));
  // Shot A: level horizon, looking toward the Bay with the limb in the upper third
  function quatA(p) {
    const f = local(p), dip = Math.acos(1 / p.length());
    const above = Math.atan((portrait ? 0.42 : 0.34) * tanHalf);
    const fwd = dirAE(f, azTo(f, p, BAY) + (portrait ? 4 : 3) * D2R, -dip - above);
    return look(p, p.clone().add(fwd), f.U);
  }
  // Shot B: look down at the Bay, north up
  function quatB(p) { const f = local(p); return look(p, BAY_LOOK, f.U); }

  // light: the sun is behind the camera and low (below the ground's horizon, above the orbit's);
  // the moon is ahead and to the left
  const PA = camPos(1.2), FA = local(PA), AZA = azTo(FA, PA, BAY);
  const SUN = dirAE(FA, AZA + 128 * D2R, -11 * D2R);
  const MOON = dirAE(FA, AZA + 28 * D2R, 38 * D2R);

  /* ------------------------------------------------ textures and data */
  const loader = new THREE.TextureLoader();
  const need = { day: 'assets/img/earth-day.jpg', lights: 'assets/img/earth-lights.jpg', cal: 'assets/img/cal-lights.jpg', clouds: 'assets/img/earth-clouds.jpg', aux: 'assets/img/earth-aux.jpg' };
  const tex = {}; let got = 0, failed = false; const total = Object.keys(need).length + 1;
  const tick = () => { got++; ui.bar.style.transform = `scaleX(${((got / total) * 0.85).toFixed(3)})`; };
  Object.entries(need).forEach(([k, url]) => {
    tex[k] = loader.load(url, tick, undefined, () => { failed = true; });
    tex[k].anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    tex[k].colorSpace = k === 'day' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  });
  let pts = null;
  fetch('assets/img/city-lights.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((j) => {
    const bin = atob(j.data), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    pts = { nBay: j.nBay, n: j.n, box: j.box, q: new Uint16Array(u8.buffer) }; tick();
  }).catch(() => { failed = true; });

  /* ------------------------------------------------ the Earth */
  const bg = new THREE.Scene();
  const camE = new THREE.PerspectiveCamera(FOV, W0() / H0(), 1e-4, 60);
  const shared = { uSun: { value: SUN }, uMoon: { value: MOON } };

  const earthMat = new THREE.ShaderMaterial({
    uniforms: { ...shared, uDay: { value: tex.day }, uLights: { value: tex.lights }, uCal: { value: tex.cal }, uClouds: { value: tex.clouds }, uAux: { value: tex.aux }, uLightsGain: { value: 1.1 }, uMoonI: { value: 0.03 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform sampler2D uDay, uLights, uCal, uClouds, uAux; uniform vec3 uSun, uMoon; uniform float uLightsGain, uMoonI;
      varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main(){
        vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
        vec4 aux = texture2D(uAux, vUv); float water = aux.r, h = aux.g;
        // relief from the topography, by screen-space derivatives
        vec3 dpx = dFdx(vW), dpy = dFdy(vW); float dhx = dFdx(h), dhy = dFdy(h);
        vec3 r1 = cross(dpy, N), r2 = cross(N, dpx); float det = dot(dpx, r1);
        vec3 Nb = normalize(abs(det) * N - sign(det) * (dhx * r1 + dhy * r2) * .0045 * (1. - water));
        vec3 albedo = texture2D(uDay, vUv).rgb;
        float cl = texture2D(uClouds, vUv).r;
        float muS = dot(N, uSun), muM = dot(N, uMoon);
        vec3 sunCol = mix(vec3(1., .42, .16), vec3(1.), smoothstep(0., .3, muS));
        vec3 col = albedo * sunCol * max(dot(Nb, uSun), 0.) * smoothstep(-.05, .1, muS) * 2.1 * (1. - cl * .5);
        vec3 moonCol = vec3(.62, .74, 1.);
        col += albedo * moonCol * max(dot(Nb, uMoon), 0.) * uMoonI * 2.6 * (1. - cl * .5);
        vec3 Hs = normalize(uSun + V), Hm = normalize(uMoon + V);
        float fres = .02 + .98 * pow(1. - max(dot(N, V), 0.), 5.);
        col += vec3(1., .92, .8) * pow(max(dot(N, Hs), 0.), 160.) * water * smoothstep(0., .15, muS) * (1.2 + fres * 4.);
        // city lights: the global map, and a sharp regional map for California and Nevada (stored as sqrt)
        float Lg = texture2D(uLights, vUv).r; Lg = pow(max(Lg - .12, 0.) / .88, 2.);
        vec2 cu = (vUv - vec2(.152778, .675)) / vec2(.033333, .061111);
        float edge = smoothstep(0., .04, min(min(cu.x, 1. - cu.x), min(cu.y, 1. - cu.y)));
        float Lc = texture2D(uCal, clamp(cu, 0., 1.)).r; Lc *= Lc;
        float L = mix(Lg, Lc * 1.25, edge);
        float night = 1. - smoothstep(-.08, .04, muS);
        col += vec3(1., .62, .3) * L * night * uLightsGain * (1. - cl * .7);
        col += vec3(.0012, .0018, .0034);
        gl_FragColor = vec4(col, 1.);
      }`,
  });
  earthMat.extensions = { derivatives: true };
  const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 320, 200), earthMat);
  bg.add(earth);

  const cloudMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { ...shared, uClouds: { value: tex.clouds }, uMoonI: earthMat.uniforms.uMoonI },
    vertexShader: `varying vec2 vUv; varying vec3 vN; void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform sampler2D uClouds; uniform vec3 uSun, uMoon; uniform float uMoonI; varying vec2 vUv; varying vec3 vN;
      void main(){ float a = texture2D(uClouds, vUv).r; vec3 N = normalize(vN); float muS = dot(N, uSun), muM = dot(N, uMoon);
        vec3 col = vec3(1.) * smoothstep(-.06, .2, muS) * 1.3 + vec3(1., .4, .12) * exp(-pow(muS * 10., 2.)) * .3;
        col += vec3(.62, .74, 1.) * max(muM, 0.) * uMoonI * 2.4;
        gl_FragColor = vec4(col, a * .92); }`,
  });
  const cloudShell = new THREE.Mesh(new THREE.SphereGeometry(1.0032, 320, 200), cloudMat);
  cloudShell.renderOrder = 2; bg.add(cloudShell);

  // single scattering through a thin shell (after O'Neil, GPU Gems 2 ch. 16), coefficients scaled so the
  // vertical optical depth matches Earth's while the shell is thick enough to read at this distance;
  // plus the green airglow layer, which is what outlines the night limb in photographs from orbit
  const atmoUniforms = { ...shared, uRa: { value: R_ATM }, uSunI: { value: 20 }, uMoonI: { value: 0.25 }, uGlow: { value: 0.8 } };
  const atmoFrag = `uniform vec3 uSun, uMoon; uniform float uRa, uSunI, uMoonI, uGlow; varying vec3 vW;
    vec2 hit(vec3 o, vec3 d, float r){ float b = dot(o, d), c = dot(o, o) - r * r, h = b * b - c; if (h < 0.) return vec2(1e9, -1e9); h = sqrt(h); return vec2(-b - h, -b + h); }
    float seg(vec2 iv, float tmax){ return max(0., min(iv.y, tmax) - max(iv.x, 0.)); }
    const vec3 BR = vec3(5.8e-6, 13.5e-6, 33.1e-6) * 6.371e6 * .2;
    const float BM = 21e-6 * 6.371e6 * .125;
    float phR(float mu){ return .0597 * (1. + mu * mu); }
    float phM(float mu){ float g = .76; return .1194 * ((1. - g * g) * (1. + mu * mu)) / ((2. + g * g) * pow(1. + g * g - 2. * g * mu, 1.5)); }
    void main(){
      vec3 o = cameraPosition, d = normalize(vW - cameraPosition);
      vec2 a = hit(o, d, uRa); if (a.x > a.y || a.y < 0.) discard;
      vec2 p = hit(o, d, 1.);
      float tmax = (p.x > 0. && p.x < p.y) ? p.x : 1e9;
      float t0 = max(a.x, 0.), t1 = min(a.y, tmax);
      float th = uRa - 1., HR = th * .25, HM = th * .08;
      const int N = 12; float ds = (t1 - t0) / float(N);
      vec3 sR = vec3(0.), sM = vec3(0.), mR = vec3(0.), mM = vec3(0.); float odR = 0., odM = 0.;
      for (int i = 0; i < N; i++) {
        vec3 x = o + d * (t0 + (float(i) + .5) * ds); float hg = length(x) - 1.;
        float dR = exp(-hg / HR) * ds, dM = exp(-hg / HM) * ds; odR += dR; odM += dM;
        vec3 av = exp(-(BR * odR + BM * 1.1 * odM));
        mR += dR * av; mM += dM * av;                                  // moonlight, unattenuated toward the moon
        vec2 lp = hit(x, uSun, 1.); if (lp.x > 0. && lp.x < lp.y) continue;  // Earth's shadow
        float ls = hit(x, uSun, uRa).y / 4., lR = 0., lM = 0.;
        for (int j = 0; j < 4; j++) { float hy = length(x + uSun * ((float(j) + .5) * ls)) - 1.; lR += exp(-hy / HR) * ls; lM += exp(-hy / HM) * ls; }
        vec3 att = exp(-(BR * (odR + lR) + BM * 1.1 * (odM + lM)));
        sR += dR * att; sM += dM * att;
      }
      float mu = dot(d, uSun), mm = dot(d, uMoon);
      vec3 col = uSunI * (sR * BR * phR(mu) + sM * BM * phM(mu)) + uMoonI * (mR * BR * phR(mm) + mM * BM * phM(mm));
      // airglow, ~90 km: path length through three nested shells
      float rg = 1. + .0142, w = .0007;
      float g = seg(hit(o, d, rg + w), tmax) - seg(hit(o, d, rg - w), tmax);
      g += seg(hit(o, d, rg + w * .5), tmax) - seg(hit(o, d, rg - w * .5), tmax);
      g += seg(hit(o, d, rg + w * .2), tmax) - seg(hit(o, d, rg - w * .2), tmax);
      col += vec3(.34, 1., .5) * g * uGlow * .45;
      gl_FragColor = vec4(col, 1.);
    }`;
  const atmoVert = `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
  const atmoGeo = new THREE.SphereGeometry(R_ATM, 200, 120);
  const mkAtmo = (side) => new THREE.Mesh(atmoGeo, new THREE.ShaderMaterial({ side, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: atmoUniforms, vertexShader: atmoVert, fragmentShader: atmoFrag }));
  const atmoOut = mkAtmo(THREE.FrontSide), atmoIn = mkAtmo(THREE.BackSide);  // one draws from outside the shell, the other from within
  atmoOut.renderOrder = atmoIn.renderOrder = 3; bg.add(atmoOut, atmoIn);

  let stars;
  { // a few thousand stars, brightness skewed so most are faint
    const n = 4600, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), siz = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = V().randomDirection().multiplyScalar(40); pos.set([v.x, v.y, v.z], i * 3);
      const m = Math.pow(Math.random(), 7); siz[i] = 0.7 + m * 2.2;
      const k = Math.random(), w = 0.28 + m * 0.9; col.set([w * (0.86 + 0.18 * k), w * 0.93, w * (1.08 - 0.2 * k)], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(siz, 1));
    stars = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, vertexColors: true, uniforms: { uPR: { value: PR }, uVis: { value: 1 } },
      vertexShader: `attribute float aSize; uniform float uPR; varying vec3 vC; void main(){ vC = color; gl_PointSize = aSize * uPR; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform float uVis; varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC, smoothstep(.5, .12, r) * uVis); }`,
    }));
    stars.renderOrder = -1; stars.frustumCulled = false; bg.add(stars);
  }

  /* ------------------------------------------------ city lights, which become the page's points */
  const inkScene = new THREE.Scene();
  let warm = null, ink = null, nPts = 0, nBay = 0;
  const morphU = { uMorph: { value: 0 }, uTime: { value: 0 }, uPR: { value: PR } };
  const morphGLSL = `attribute vec3 aTarget; attribute vec3 aSwirl; attribute float aRand; uniform float uMorph, uTime;
    vec3 morphed(out float k){
      k = clamp(uMorph * 1.45 - aRand * .45, 0., 1.); k = k * k * (3. - 2. * k);
      vec3 s = (modelViewMatrix * vec4(position, 1.)).xyz;
      vec3 q = aTarget + aSwirl.z * vec3(sin(uTime * .55 + aRand * 40.), cos(uTime * .47 + aRand * 31.), sin(uTime * .63 + aRand * 17.));
      vec3 p = mix(s, q, k);
      p.xy += aSwirl.xy * sin(k * 3.14159) * .2 * (-p.z);                // an arc on the way up, not a straight line
      return p;
    }`;
  function buildLights() {
    nBay = pts.nBay; nPts = pts.n; const [la0, la1, lo0, lo1] = pts.box, Q = pts.q, K = 1 / 65535;
    const surf = new Float32Array(nPts * 3), uv = new Float32Array(nPts * 2), bri = new Float32Array(nPts), white = new Float32Array(nPts);
    const rnd = new Float32Array(nPts), sel = new Float32Array(nPts), swirl = new Float32Array(nPts * 3), inkCol = new Float32Array(nPts * 3);
    const PAL = ['#2B3FE0', '#0F7A84', '#6A44D6', '#1D2330', '#3B8EE0', '#7A88A4'].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));
    const INK = [0x1d / 255, 0x23 / 255, 0x30 / 255];
    for (let i = 0; i < nPts; i++) {
      const lat = la0 + Q[i * 4] * K * (la1 - la0), lon = lo0 + Q[i * 4 + 1] * K * (lo1 - lo0);
      const v = ll(lat, lon, 1.00014); surf.set([v.x, v.y, v.z], i * 3);
      uv[i * 2] = (lon + 180) / 360; uv[i * 2 + 1] = (lat + 90) / 180;
      bri[i] = Q[i * 4 + 2] * K; white[i] = Q[i * 4 + 3] * K; rnd[i] = Math.random(); sel[i] = Math.random();
      const a = Math.random() * Math.PI * 2; swirl.set([Math.cos(a), Math.sin(a), 0], i * 3);
      const c = PAL[i % 6]; inkCol.set([0, 1, 2].map((j) => INK[j] + (c[j] - INK[j]) * 0.16), i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(surf, 3));
    g.setAttribute('aTarget', new THREE.BufferAttribute(new Float32Array(nPts * 3), 3));
    g.setAttribute('aUv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aBri', new THREE.BufferAttribute(bri, 1)); g.setAttribute('aWhite', new THREE.BufferAttribute(white, 1));
    g.setAttribute('aRand', new THREE.BufferAttribute(rnd, 1)); g.setAttribute('aSel', new THREE.BufferAttribute(sel, 1));
    g.setAttribute('aSwirl', new THREE.BufferAttribute(swirl, 3)); g.setAttribute('aInk', new THREE.BufferAttribute(inkCol, 3));
    g.boundingSphere = new THREE.Sphere(V(), 2);

    warm = new THREE.Points(g, new THREE.ShaderMaterial({
      // max blending: dense districts glow at the brightness of their brightest lights instead of summing to white
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation,
      uniforms: { ...morphU, uSun: shared.uSun, uClouds: { value: tex.clouds }, uGain: { value: 1.9 }, uFade: { value: 1 } },
      vertexShader: `${morphGLSL} attribute vec2 aUv; attribute float aBri, aWhite; uniform vec3 uSun; uniform sampler2D uClouds; uniform float uPR, uGain;
        varying vec3 vC; varying float vS;
        void main(){
          float k; vec3 p = morphed(k);
          gl_Position = projectionMatrix * vec4(p, 1.);
          float dist = length((modelViewMatrix * vec4(position, 1.)).xyz);
          float night = 1. - smoothstep(-.08, .04, dot(normalize(position), uSun));
          float cloud = texture2D(uClouds, aUv).r;
          // keep surface brightness constant with distance: far away, many points share a pixel
          float near = min(1., pow(.03 / dist, 1.2));
          float b = aBri * night * (1. - .8 * cloud) * near;
          vC = mix(vec3(1., .5, .19), vec3(1., .88, .72), aWhite) * uGain * mix(b, .45 + aBri * .4, k);
          float sz = clamp(.052 / dist, 1., 3.4) * (.7 + .5 * aBri);
          gl_PointSize = mix(sz, 2.4 * (.7 + aRand * .6), k) * uPR;
          vS = gl_PointSize;
        }`,
      fragmentShader: `uniform float uFade; varying vec3 vC; varying float vS;
        void main(){ float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard;
          float a = vS < 2. ? 1. : exp(-r * r * 3.2);
          gl_FragColor = vec4(vC * a * uFade, 1.); }`,
    }));
    warm.renderOrder = 4; warm.frustumCulled = false; bg.add(warm);

    ink = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false,
      uniforms: { ...morphU, uInk: { value: 0 }, uSel: { value: 0.3 }, uSize: { value: 2.4 }, uDepth: { value: 1 } },
      vertexShader: `${morphGLSL} attribute vec3 aInk; attribute float aSel; uniform float uInk, uSel, uSize, uPR, uDepth;
        varying vec3 vC; varying float vA;
        void main(){
          float k; vec3 p = morphed(k);
          gl_Position = projectionMatrix * vec4(p, 1.);
          vC = aInk;
          vA = (.5 + .42 * aRand) * uInk * step(aSel, uSel) * k * k;
          gl_PointSize = uSize * uPR * (uDepth / -p.z) * (.7 + aRand * .6);
        }`,
      fragmentShader: `varying vec3 vC; varying float vA; void main(){ float r = length(gl_PointCoord - .5); if (r > .5 || vA < .004) discard; gl_FragColor = vec4(vC, smoothstep(.5, .34, r) * vA); }`,
    }));
    ink.frustumCulled = false; inkScene.add(ink);
    layoutTargets();
  }

  // the cloud of points the page opens with (assets/field.js): same distribution, same place on screen
  const D_INK = 0.0045;
  function layoutTargets() {
    if (!ink) return;
    const W = W0(), H = H0(), aspect = W / H, wide = W > 960, narrow = window.matchMedia('(max-width: 720px)').matches;
    const tanF = Math.tan(17 * D2R), halfH = tanF * 7.6, halfW = halfH * aspect;
    const sc = wide ? 1.08 : Math.max(0.55, Math.min(1, aspect * 1.25));
    const px = wide ? halfW * 0.4 : 0, py = wide ? 0.12 : 1.34;
    const rot = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.32, 0.6, 0, 'XYZ'));
    const gauss = () => { let u = 0, v = 0; while (u === 0) u = Math.random(); while (v === 0) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    const K = 6, centres = [];
    for (let k = 0; k < K; k++) { const y = 1 - (k + 0.5) * (2 / K), r = Math.sqrt(1 - y * y), th = k * 2.39996; centres.push(V(Math.cos(th) * r, y * 0.85, Math.sin(th) * r).multiplyScalar(1.22)); }
    const sxy = (D_INK / 7.6) * (tanHalf / tanF), sz = D_INK / 7.6;
    const a = ink.geometry.attributes.aTarget, sw = ink.geometry.attributes.aSwirl, v = V();
    for (let i = 0; i < nPts; i++) {
      v.set(gauss() * 0.64, gauss() * 0.5, gauss() * 0.58).addScaledVector(centres[i % K], 0.3);
      const tw = v.length() * 0.9, c = Math.cos(tw), s = Math.sin(tw);
      v.set(v.x * c - v.z * s, v.y, v.x * s + v.z * c).applyMatrix4(rot).multiplyScalar(sc).add(V(px, py, -7.6));
      a.setXYZ(i, v.x * sxy, v.y * sxy, v.z * sz);
      sw.setZ(i, 0.022 * sxy);                                        // aSwirl.z: the page's 0.022 drift, at this scale
    }
    a.needsUpdate = true; sw.needsUpdate = true;
    ink.material.uniforms.uSel.value = (narrow ? 4200 : 9000) / nPts;
    ink.material.uniforms.uSize.value = narrow ? 2.6 : 2.4;
    ink.material.uniforms.uDepth.value = 7 * D_INK / 7.6;
  }

  /* ------------------------------------------------ two 3U CubeSats, in metres */
  const fg = new THREE.Scene();
  const camS = new THREE.PerspectiveCamera(FOV, W0() / H0(), 0.01, 300);
  const sunLight = new THREE.DirectionalLight(0xfff3e2, 0); fg.add(sunLight, sunLight.target);
  const moonLight = new THREE.DirectionalLight(0x9db4ff, 0.06); fg.add(moonLight, moonLight.target);
  const fill = new THREE.HemisphereLight(0x0a0d14, 0x1c2a44, 0.4); fg.add(fill);
  function envScene(up) {
    const env = new THREE.Scene();
    env.add(new THREE.Mesh(new THREE.SphereGeometry(10, 64, 32), new THREE.ShaderMaterial({ side: THREE.BackSide,
      uniforms: { uUp: { value: up }, uSinDip: { value: Math.sin(-Math.acos(1 / (1 + ALT_A))) }, uMoon: { value: MOON }, uSun: { value: SUN } },
      vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform vec3 uUp, uMoon, uSun; uniform float uSinDip; varying vec3 vD;
        void main(){ float e = dot(vD, uUp), h = e - uSinDip;
          vec3 c = vec3(.006, .009, .016) * step(h, 0.) * (1. + 3. * smoothstep(-.4, 0., h));
          c += vec3(.25, .55, 1.) * .06 * exp(-pow(h * 26., 2.)) + vec3(.3, 1., .45) * .05 * exp(-pow((h - .012) * 140., 2.));
          c += vec3(.8, .86, 1.) * 4. * pow(max(dot(vD, uMoon), 0.), 1800.);
          c += vec3(1., .8, .55) * .08 * pow(max(dot(vD, uSun), 0.), 6.) * step(0., h + .05);
          gl_FragColor = vec4(c, 1.); }` })));
    return env;
  }
  function solarTex() { // a 1U panel: two columns of four triple-junction cells, corners cropped
    const c = document.createElement('canvas'); c.width = 256; c.height = 852; const x = c.getContext('2d');
    x.fillStyle = '#0b1026'; x.fillRect(0, 0, 256, 852);
    const cw = 128, ch = 213;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) {
      const X = i * cw + 5, Y = j * ch + 5, w = cw - 10, h = ch - 10, k = 14;
      const g = x.createLinearGradient(X, Y, X + w, Y + h); g.addColorStop(0, '#1a2766'); g.addColorStop(0.55, '#121b50'); g.addColorStop(1, '#0d1440');
      x.fillStyle = g; x.beginPath(); x.moveTo(X + k, Y); x.lineTo(X + w - k, Y); x.lineTo(X + w, Y + k); x.lineTo(X + w, Y + h - k); x.lineTo(X + w - k, Y + h); x.lineTo(X + k, Y + h); x.lineTo(X, Y + h - k); x.lineTo(X, Y + k); x.closePath(); x.fill();
      x.strokeStyle = 'rgba(200,206,218,.22)'; x.lineWidth = 0.9; for (let q = 1; q < 14; q++) { x.beginPath(); x.moveTo(X + 3, Y + q * (h / 14)); x.lineTo(X + w - 3, Y + q * (h / 14)); x.stroke(); }
      x.strokeStyle = 'rgba(228,231,238,.9)'; x.lineWidth = 3; [0.3, 0.7].forEach((f) => { x.beginPath(); x.moveTo(X + w * f, Y + 2); x.lineTo(X + w * f, Y + h - 2); x.stroke(); });
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }
  function foilTex() { // crinkled multi-layer insulation, as a roughness/bump source
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
    x.fillStyle = '#808080'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 260; i++) { x.strokeStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${0.05 + Math.random() * 0.12})`; x.lineWidth = 1 + Math.random() * 3; x.beginPath(); const a = Math.random() * 256, b = Math.random() * 256; x.moveTo(a, b); x.lineTo(a + (Math.random() - 0.5) * 90, b + (Math.random() - 0.5) * 90); x.stroke(); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  const cells = solarTex(), foil = foilTex();
  const M = {
    cells: new THREE.MeshPhysicalMaterial({ map: cells, metalness: 0, roughness: 0.55, clearcoat: 1, clearcoatRoughness: 0.07 }),
    back: new THREE.MeshStandardMaterial({ color: 0xd8dbe0, metalness: 0.85, roughness: 0.42 }),
    frame: new THREE.MeshStandardMaterial({ color: 0xc4c8cf, metalness: 1, roughness: 0.3 }),
    foil: new THREE.MeshPhysicalMaterial({ color: 0xd9a441, metalness: 1, roughness: 0.45, bumpMap: foil, bumpScale: 2, roughnessMap: foil, clearcoat: 0.3, clearcoatRoughness: 0.3 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x15171c, metalness: 0.4, roughness: 0.5 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x050608, metalness: 0, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02 }),
  };
  function cubesat() {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.094, 0.094, 0.322), [M.cells, M.cells, M.cells, M.cells, M.foil, M.dark]));   // body-mounted cells on the long faces
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([a, b]) => { const r = new THREE.Mesh(new THREE.BoxGeometry(0.0085, 0.0085, 0.3405), M.frame); r.position.set(a * 0.0478, b * 0.0478, 0); g.add(r); });
    [-0.165, -0.055, 0.055, 0.165].forEach((z) => { const s = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.006), M.frame); s.position.z = z; g.add(s); });
    [1, -1].forEach((side) => { // deployed wings, two panels each, hinged at the top edge
      for (let k = 0; k < 2; k++) {
        const w = new THREE.Group();
        const face = new THREE.Mesh(new THREE.PlaneGeometry(0.098, 0.326), M.cells); face.rotation.x = -Math.PI / 2; face.position.y = 0.0013;
        w.add(face, new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.0024, 0.326), M.back));
        w.position.set(side * (0.056 + 0.05 + k * 0.101), 0.049, 0); g.add(w);
      }
      const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.326, 10), M.frame); hinge.rotation.x = Math.PI / 2; hinge.position.set(side * 0.053, 0.049, 0); g.add(hinge);
    });
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.0011, 0.0011, 0.19, 6), M.frame); ant.rotation.z = Math.PI / 2; ant.position.set(0, -0.049, 0.12); g.add(ant);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.022, 0.024, 32), M.dark); lens.rotation.x = Math.PI / 2; lens.position.z = -0.172; g.add(lens);
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.016, 32), M.glass); glass.position.z = -0.1845; glass.rotation.y = Math.PI; g.add(glass);
    return g;
  }
  const follower = cubesat(), leader = cubesat(); fg.add(follower, leader);
  const pmrem = new THREE.PMREMGenerator(renderer);

  /* ------------------------------------------------ post */
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: renderer.capabilities.isWebGL2 && !small ? 4 : 0 });
  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(PR); composer.setSize(W0(), H0());
  composer.addPass(new RenderPass(bg, camE));
  const passS = new RenderPass(fg, camS); passS.clear = false; passS.clearDepth = true; composer.addPass(passS);
  const bloom = new UnrealBloomPass(new THREE.Vector2(W0(), H0()), 0.6, 0.45, 0.85); composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const fin = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uExpo: { value: 0 }, uFog: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uExpo, uFog, uTime; varying vec2 vUv;
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      void main(){
        vec2 c = vUv - .5; float r2 = dot(c, c); vec2 o = c * r2 * .006;
        vec3 col = vec3(texture2D(tDiffuse, vUv + o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - o).b);
        col *= mix(1., .7, smoothstep(.08, .5, r2)) * uExpo;
        col += (h21(vUv * 913. + fract(uTime * 7.)) - .5) * .018 * uExpo * (1. - uFog);
        col = mix(col, vec3(.9098, .9176, .9333), uFog);        // #E8EAEE, the page
        gl_FragColor = vec4(col, 1.);
      }`,
  });
  composer.addPass(fin);
  const passInk = new RenderPass(inkScene, camE); passInk.clear = false; composer.addPass(passInk);
  composer.addPass(new ShaderPass(CopyShader));

  /* ------------------------------------------------ choreography */
  const BEATS = [
    { at: 0.35, place: 'Low Earth orbit', note: 'Fig. 6: two CubeSats holding formation without fuel.' },
    { at: T.a + 0.1, place: 'The Bay Area, before dawn', note: 'Home.' },
    { at: T.fog0 + 0.1, place: 'Human scale', note: 'Hi, I’m Rishi.' },
  ];
  const restQ = new THREE.Quaternion(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  const basis = { r: V(), u: V(), f: V() };
  const at = (x, y, z) => basis.r.clone().multiplyScalar(x).addScaledVector(basis.u, y).addScaledVector(basis.f, z);
  function placeCamera(t) {
    const p = camPos(t);
    qa.copy(quatA(p)); qb.copy(quatB(p));
    camE.position.copy(p);
    camE.quaternion.copy(qa).slerp(qb, ss(band(t, T.a - 0.35, T.b - 0.1)));
    camE.updateMatrixWorld();
    // the formation's frame follows the orbit until the camera leaves it
    const pr = camPos(Math.min(t, T.a - 0.35)); restQ.copy(quatA(pr));
    const m = tmpM.makeRotationFromQuaternion(restQ);
    basis.r.setFromMatrixColumn(m, 0); basis.u.setFromMatrixColumn(m, 1); basis.f.setFromMatrixColumn(m, 2).negate();
    return (p.length() - 1) * RKM * 1000;
  }
  const ATT = (() => { const o = { n: [0.75, 0.4, 0.5], a: [0, 0.4, -0.8], m: [0.65, 0.5, 0.6], b: [-0.25, 0.45, -0.8] }; const q = /[?&]descent-t=/.test(location.search) && /[?&]att=([-\d.,]+)/.exec(location.search); if (q) { const v = q[1].split(',').map(Number); if (v.length >= 6) { o.n = v.slice(0, 3); o.a = v.slice(3, 6); } if (v.length >= 12) { o.m = v.slice(6, 9); o.b = v.slice(9, 12); } } return o; })();   // attitudes in the formation frame [right, up, back]; overridable in tests
  const qAtt = new THREE.Quaternion(), qSpin = new THREE.Quaternion(), eul = new THREE.Euler();
  function placeSats(t) {
    camS.quaternion.copy(camE.quaternion);
    // leaving: the camera drops toward Earth and the formation slides up and out of frame
    const away = Math.pow(band(t, T.a - 0.5, T.a + 1.2), 2);
    const up = local(camE.position).U;
    camS.position.copy(up).multiplyScalar(-away * 14).addScaledVector(basis.f, away * 4);
    // relative motion about the leader: the 2:1 ellipse of Clohessy-Wiltshire, sped up
    const n = 0.55, A = 0.035, ph = t * n + 0.6;
    follower.position.copy(at(-0.33, -0.19, 1.72)).addScaledVector(up, A * Math.cos(ph)).addScaledVector(basis.f, -2 * A * Math.sin(ph));
    leader.position.copy(at(0.42, 0.02, 5.2));
    // attitude: cells turned toward the sun (behind the camera), long axis across the frame,
    // with a slow residual wobble that sweeps glints across the cells
    // attitude, set in the formation's frame for a three-quarter view: cells up and turned toward the
    // camera, long axis across the frame; a slow residual wobble sweeps sheen across the cells
    const bk = basis.f.clone().negate();
    const orient = (q, nrm, ax, wob) => {
      nrm.normalize(); ax.addScaledVector(nrm, -ax.dot(nrm)).normalize();
      q.setFromRotationMatrix(tmpM.makeBasis(V().crossVectors(nrm, ax), nrm, ax)).multiply(qSpin.setFromEuler(wob));
    };
    const fr = (v) => basis.r.clone().multiplyScalar(v[0]).addScaledVector(basis.u, v[1]).addScaledVector(bk, v[2]);
    orient(follower.quaternion, fr(ATT.n), fr(ATT.a), eul.set(Math.sin(t * 0.5) * 0.05, Math.sin(t * 0.33) * 0.08, Math.sin(t * 0.42 + 0.4) * 0.1));
    orient(leader.quaternion, fr(ATT.m), fr(ATT.b), eul.set(-0.05, Math.sin(t * 0.3) * 0.06, Math.sin(t * 0.37) * 0.1));
    fg.visible = t < T.a + 1.3;
    // the sun as seen from orbit: clear of the Earth, so the satellites are lit while the ground is dark
    const P = camE.position, b = P.dot(SUN), dmin = b < 0 ? Math.sqrt(Math.max(P.lengthSq() - b * b, 0)) : 2;
    const vis = THREE.MathUtils.smoothstep(dmin, 1.0, 1.012);
    sunLight.position.copy(SUN).multiplyScalar(5); sunLight.target.position.set(0, 0, 0);
    sunLight.intensity = 2.6 * vis;
    sunLight.color.setRGB(1, lerp(0.62, 0.95, vis), lerp(0.4, 0.88, vis));
    moonLight.position.copy(MOON).multiplyScalar(5);
    fill.position.copy(up);
  }
  function fmtAlt(m) {
    if (m >= 10000) return Math.round(m / 1000).toLocaleString('en-US') + ' km';
    if (m >= 1000) return (m / 1000).toFixed(1) + ' km';
    if (m >= 10) return Math.round(m) + ' m';
    return m.toFixed(1) + ' m';
  }
  const GLYPHS = 'abcdefghijklmnopqrstuvwxyz0123456789';
  function decode(el, text, ms = 520) {
    const start = performance.now(), n = text.length;
    const step = () => {
      const p = Math.min(1, (performance.now() - start) / ms), k = Math.floor(p * n);
      el.textContent = text.slice(0, k) + text.slice(k).replace(/[^\s.,:’']/g, () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)]).slice(0, Math.max(0, Math.min(n - k, 10)));
      if (p < 1) requestAnimationFrame(step); else el.textContent = text;
    };
    step();
  }
  const sup = (n) => String(n).replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]);

  let skipping = false, skipAt = 0;
  function render(time) {
    const alt = placeCamera(time);
    placeSats(time);
    const inside = camE.position.length() < R_ATM * 0.9995;
    atmoOut.visible = !inside; atmoIn.visible = inside;
    const close = band(alt, 400e3, 120e3);
    earthMat.uniforms.uLightsGain.value = lerp(1.1, 0.14, close) * (1 - band(time, T.morph0, T.morph0 + 1.2));   // the lights leave the ground
    stars.material.uniforms.uVis.value = 1 - 0.5 * close;
    morphU.uMorph.value = band(time, T.morph0, T.morph1);
    morphU.uTime.value = time;
    let fog = eio(band(time, T.fog0, T.fog1));
    if (ink) { ink.material.uniforms.uInk.value = THREE.MathUtils.smoothstep(fog, 0.3, 0.9); warm.material.uniforms.uFade.value = 1 - THREE.MathUtils.smoothstep(fog, 0.15, 0.55); }
    if (skipping) fog = Math.max(fog, eo(clamp((performance.now() - skipAt) / 380)));
    fin.uniforms.uFog.value = fog;
    fin.uniforms.uExpo.value = eo(band(time, 0, 1.4));
    fin.uniforms.uTime.value = time;
    bloom.strength = 0.6 * (1 - band(time, T.fog0, T.fog0 + 0.8));
    composer.render();
    return { alt, fog };
  }

  function resize() {
    const w = W0(), h = H0();
    renderer.setSize(w, h, false); composer.setSize(w, h);
    [camE, camS].forEach((c) => { c.aspect = w / h; c.updateProjectionMatrix(); });
    layoutTargets();
  }
  window.addEventListener('resize', resize);

  const FREEZE = (() => { const m = /[?&]descent-t=([\d.]+)/.exec(location.search); return m ? parseFloat(m[1]) : null; })(); // testing: hold one moment
  let t = (() => { const m = /[?&]descent-from=([\d.]+)/.exec(location.search); return m ? parseFloat(m[1]) : 0; })();   // testing: start partway in
  let last = 0, raf = 0, beat = -1, ended = false, started = false, held = 0;
  function frame(now) {
    const dt = Math.min(1 / 30, Math.max(0, (now - last) / 1000)); last = now;   // a stall slows the film; it never skips ahead
    t = FREEZE !== null ? FREEZE : t + dt;
    const { alt, fog } = render(t);
    if (!skipping) {
      const b = BEATS.reduce((k, x, i) => (t >= x.at ? i : k), -1);
      if (b !== beat && b >= 0) { beat = b; decode(ui.place, BEATS[b].place); decode(ui.note, BEATS[b].note, 700); }
      const shown = t < T.morph0 + 0.3 ? alt : Math.exp(lerp(Math.log(alt), Math.log(1.7), eio(band(t, T.morph0 + 0.3, T.fog1))));
      ui.alt.textContent = fmtAlt(shown);
      const z = Math.log10(Math.max(shown, 1));
      if (window.ScaleNav) window.ScaleNav.setZ(z, `10${sup(Math.max(0, Math.round(z)))} m`);
      const light = fog > 0.55; root.classList.toggle('light', light);
      const sn = document.getElementById('scale'); if (sn) sn.classList.toggle('light', light);
    }
    if (FREEZE === null && (t >= T.end || (skipping && performance.now() - skipAt > 420))) return finish();
    if (FREEZE !== null && ++held > 2) { window.__dsHeld = true; return; }   // testing: a still needs only a couple of frames
    raf = requestAnimationFrame(frame);
  }

  // Everything heavy happens behind black: programs compile, textures upload, every pass draws once.
  async function prepare() {
    buildLights();
    const sky = envScene(local(camPos(1)).U);
    fg.environment = pmrem.fromScene(sky, 0.015).texture;
    sky.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    Object.values(tex).forEach((x) => renderer.initTexture(x));
    atmoIn.visible = atmoOut.visible = true; fg.visible = true;
    if (renderer.compileAsync && renderer.extensions.has('KHR_parallel_shader_compile')) { await renderer.compileAsync(bg, camE); await renderer.compileAsync(fg, camS); await renderer.compileAsync(inkScene, camE); }
    else { renderer.compile(bg, camE); renderer.compile(fg, camS); renderer.compile(inkScene, camE); }
    for (const tt of [0, 3, 5.5, 8.6]) render(tt);
    render(0);
  }
  // Order matters for a clean opening: the heavy work runs while the loader is still up (nothing on
  // screen is animating then), and only afterwards does the page fade to black and the film begin.
  function start() {
    if (started || ended) return; started = true;
    setTimeout(() => {
      prepare().then(() => {
        if (ended) return;
        ui.bar.style.transform = 'scaleX(1)';
        setTimeout(() => {
          if (ended) return;
          root.classList.add('dark');
          setTimeout(() => {
            if (ended) return;
            root.classList.add('ready'); html.classList.add('ds-live');
            decode(ui.name, 'Rishi Nalem', 600); setTimeout(() => decode(ui.sub, 'Research from orbit to atoms', 700), 180);
            last = performance.now(); raf = requestAnimationFrame(frame);
          }, 520);
        }, 220);
      }).catch((e) => { console.warn('descent', e); finish(); });
    }, 60);
  }
  const waitAll = () => {
    if (ended) return;
    if (failed) return finish();
    if (got >= total && Object.values(tex).every((x) => x.image)) start(); else setTimeout(waitAll, 40);
  };
  waitAll();
  setTimeout(() => { if (!started) finish(); }, 15000);                 // a very slow connection gets the page instead

  function skip() { if (ended || skipping) return; skipping = true; skipAt = performance.now(); if (!raf) finish(); }
  ui.skip.addEventListener('click', skip);
  window.addEventListener('wheel', skip, { passive: true, once: true });
  window.addEventListener('touchmove', skip, { passive: true, once: true });
  const onKey = (e) => { if (['Escape', ' ', 'Enter', 'ArrowDown', 'PageDown', 'End'].includes(e.key) && document.activeElement !== ui.skip) skip(); };
  window.addEventListener('keydown', onKey);

  function finish() {
    if (ended) return; ended = true;
    cancelAnimationFrame(raf);
    try { if (started) { fin.uniforms.uFog.value = 1; composer.render(); } } catch (e) { /* the page takes over regardless */ }
    window.removeEventListener('keydown', onKey); window.removeEventListener('resize', resize);
    window.scrollTo(0, 0);
    root.classList.add('ds-end');                                  // the overlay stays up, opaque, while the page wakes underneath
    html.classList.remove('descent', 'ds-live');
    const sn = document.getElementById('scale'); if (sn) sn.classList.remove('light');
    if (window.ScaleNav) window.ScaleNav.intro(false);
    window.dispatchEvent(new Event('descent:done'));
    // give the page a few frames to lay out and draw its first points before the overlay fades
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('ds-out'))));
    setTimeout(() => {
      root.remove();
      composer.dispose(); pmrem.dispose(); rt.dispose();
      [bg, fg, inkScene].forEach((sc) => sc.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); }));
      Object.values(tex).forEach((x) => x.dispose()); cells.dispose(); foil.dispose();
      renderer.dispose(); renderer.forceContextLoss();
    }, 1000);
  }
}
