/* The descent: from low Earth orbit to the page, in one continuous camera move that you steer.
   1. Orbit, 550 km, night over the eastern Pacific. The loading line becomes the horizon. The sun
      breaks over the limb and two 3U CubeSats (Fig. 6) slew their panels toward it; sunlight
      sweeps across the cells as they turn.
   2. Scroll is the throttle. The camera leaves the formation and dives on the Bay Area through
      the re-entry glow. Scrolling back rewinds; left alone, it carries on by itself.
   3. The Bay's city lights lift off like embers and assemble into the name on the page, at its
      exact size and place. Dawn spreads out from the name and the lit letters cool into the heading.
   Imagery: NASA Blue Marble, Black Marble and cloud mosaics (public domain). City lights are
   placed from Black Marble radiance inside Natural Earth urban areas, freeways and coastline.
   The atmosphere is single scattering (Rayleigh and Mie) with a thin airglow layer.
   Optional sound is synthesised in the browser and off unless asked for. */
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
  window.dispatchEvent(new CustomEvent('descent:done', { detail: { formed: false } }));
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
  const sstep = THREE.MathUtils.smoothstep;
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const ll = (lat, lon, r = 1) => { const la = lat * D2R, ph = (lon + 180) * D2R; return V(-Math.cos(ph) * Math.cos(la) * r, Math.sin(la) * r, Math.sin(ph) * Math.cos(la) * r); };
  const local = (p) => { const U = p.clone().normalize(); const N = V(0, 1, 0).sub(U.clone().multiplyScalar(U.y)).normalize(); return { U, N, E: V().crossVectors(N, U) }; };
  const dirAE = (f, az, el) => f.N.clone().multiplyScalar(Math.cos(el) * Math.cos(az)).addScaledVector(f.E, Math.cos(el) * Math.sin(az)).addScaledVector(f.U, Math.sin(el)).normalize();
  const azTo = (f, p, q) => { const d = q.clone().sub(p); d.addScaledVector(f.U, -d.dot(f.U)); return Math.atan2(d.dot(f.E), d.dot(f.N)); };
  const slerpDir = (a, b, w) => { const om = Math.acos(clamp(a.dot(b), -1, 1)); if (om < 1e-6) return a.clone(); const s = Math.sin(om); return a.clone().multiplyScalar(Math.sin((1 - w) * om) / s).addScaledVector(b, Math.sin(w * om) / s); };

  const hud = root.querySelector('.ds-hud');
  const ui = {
    place: root.querySelector('.ds-place'), note: root.querySelector('.ds-note'), alt: root.querySelector('.ds-alt b'),
    bar: root.querySelector('.ds-load-bar i'), pct: root.querySelector('.ds-load-t'), skip: root.querySelector('.ds-skip'),
    sub: root.querySelector('.ds-sub'), name: root.querySelector('.ds-name'),
  };
  const W0 = () => window.innerWidth, H0 = () => window.innerHeight;
  const small = Math.min(W0(), H0()) < 600;
  const portrait = W0() < H0() * 0.9;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const QS = location.search;
  const FREEZE = (() => { const m = /[?&]descent-t=([\d.]+)/.exec(QS); return m ? parseFloat(m[1]) : null; })();   // testing: hold one moment

  const cv = root.querySelector('.ds-gl');
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.25 : 1.5));
  renderer.setSize(W0(), H0(), false);
  renderer.setClearColor(0x000000, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  const PR = renderer.getPixelRatio();

  /* ------------------------------------------------ where everything is, and when */
  const ALT_A = 550 / RKM, ALT_END = 62 / RKM;
  const R_ATM = 1.025;
  const BAY = ll(37.62, -122.2), BAY_LOOK = ll(37.74, -122.22);
  const G0 = ll(30.6, -133.2), G1 = ll(36.62, -122.05);           // ground track: eastern Pacific to just south of the Bay
  const T = { rise0: 0.5, rise1: 3.6, slew0: 1.5, slew1: 3.3, hold: 3.8, dive0: 3.8, pitch1: 6.9, morph0: 7.0, formed: 9.3, dawn0: 9.7, dawn1: 11.0, end: 11.25 };
  const FOV = portrait ? 62 : 46;
  const tanHalf = Math.tan((FOV / 2) * D2R);
  const LIMB = portrait ? 0.42 : 0.34;                                 // where the limb sits in the first shot, in NDC
  root.style.setProperty('--hz', `${(((1 - (LIMB + 0.022)) / 2) * 100).toFixed(2)}%`);   // the loading line sits on it

  const g0 = G0.clone().normalize(), g1 = G1.clone().normalize();
  function camPos(t) {
    const w = 0.12 * (t / T.end) + 0.88 * ss(band(t, T.dive0 - 0.3, T.pitch1 + 0.6));
    const ua = band(t, T.dive0 - 0.2, T.morph0 + 1.4), drop = 1 - Math.pow(1 - ss(ua), 2.2);
    const alt = Math.exp(lerp(Math.log(ALT_A), Math.log(ALT_END), drop));
    return slerpDir(g0, g1, w).multiplyScalar(1 + alt);
  }
  const tmpM = new THREE.Matrix4();
  const look = (eye, target, up) => new THREE.Quaternion().setFromRotationMatrix(tmpM.lookAt(eye, target, up));
  function quatA(p) { // level horizon, looking toward the Bay with the limb in the upper third
    const f = local(p), dip = Math.acos(1 / p.length());
    const fwd = dirAE(f, azTo(f, p, BAY) + (portrait ? 4 : 3) * D2R, -dip - Math.atan(LIMB * tanHalf));
    return look(p, p.clone().add(fwd), f.U);
  }
  function quatB(p) { const f = local(p); return look(p, BAY_LOOK, f.U); }   // looking down at the Bay

  // the sun rises over the limb ahead and to the right (time-lapsed); the moon is high on the left
  const PA = camPos(1.6), FA = local(PA), AZA = azTo(FA, PA, BAY), DIP = Math.acos(1 / PA.length());
  const SUN_AZ = AZA + (portrait ? 13 : 24) * D2R;
  const SUN = V();
  const sunAt = (t) => SUN.copy(dirAE(FA, SUN_AZ, -DIP + lerp(-1.5, 2.6, eio(band(t, T.rise0, T.rise1))) * D2R));
  sunAt(0);
  const MOON = dirAE(FA, AZA - 55 * D2R, 32 * D2R);

  /* ------------------------------------------------ textures and data */
  const loader = new THREE.TextureLoader();
  const need = { day: 'assets/img/earth-day.jpg', lights: 'assets/img/earth-lights.jpg', cal: 'assets/img/cal-lights.jpg', clouds: 'assets/img/earth-clouds.jpg', aux: 'assets/img/earth-aux.jpg' };
  const tex = {}; let got = 0, failed = false; const total = Object.keys(need).length + 1;
  const progress = (p) => { ui.bar.style.transform = `scaleX(${(p * 0.22).toFixed(4)})`; if (ui.pct) ui.pct.textContent = `${Math.round(p * 100)}%`; };
  const tick = () => { got++; progress((got / total) * 0.9); };
  progress(0);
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
        vec3 Hs = normalize(uSun + V);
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
  // plus the green airglow layer, which outlines the night limb in photographs from orbit
  const atmoUniforms = { ...shared, uRa: { value: R_ATM }, uSunI: { value: 13 }, uMoonI: { value: 0.25 }, uGlow: { value: 0.8 } };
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
      float rg = 1. + .0142, w = .0007;                                // airglow, ~90 km: path through three nested shells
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

  // the sun's disc: a camera-facing quad far away, depth-tested so the limb cuts it off as it rises
  const sunDisc = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, uniforms: { uCol: { value: new THREE.Color() } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform vec3 uCol; varying vec2 vUv; void main(){ float r = length(vUv - .5) * 2.; float a = smoothstep(.2, .14, r) * 30. + exp(-r * 7.) * 2.5; gl_FragColor = vec4(uCol * a, 1.); }`,
  }));
  sunDisc.renderOrder = 5; sunDisc.frustumCulled = false; bg.add(sunDisc);

  let stars;
  { // a few thousand stars, brightness skewed so most are faint
    const n = 4600, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), siz = new Float32Array(n), ph = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = V().randomDirection().multiplyScalar(40); pos.set([v.x, v.y, v.z], i * 3);
      const m = Math.pow(Math.random(), 7); siz[i] = 0.7 + m * 2.2; ph[i] = Math.random() * 6.28;
      const k = Math.random(), w = 0.28 + m * 0.9; col.set([w * (0.86 + 0.18 * k), w * 0.93, w * (1.08 - 0.2 * k)], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(siz, 1)); g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
    stars = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, vertexColors: true, uniforms: { uPR: { value: PR }, uVis: { value: 1 }, uTime: { value: 0 } },
      vertexShader: `attribute float aSize, aPh; uniform float uPR, uTime; varying vec3 vC; void main(){ vC = color * (.82 + .18 * sin(uTime * 2.3 + aPh * 7.)); gl_PointSize = aSize * uPR; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform float uVis; varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC, smoothstep(.5, .12, r) * uVis); }`,
    }));
    stars.renderOrder = -1; stars.frustumCulled = false; bg.add(stars);
  }

  /* ------------------------------------------------ city lights, which become the name and the page's points */
  const inkScene = new THREE.Scene();
  let warm = null, ink = null, nPts = 0;
  const fogU = { uFog: { value: 0 }, uFogC: { value: new THREE.Vector2(0.5, 0.5) }, uAspect: { value: W0() / H0() } };
  const FOG_GLSL = `uniform float uFog, uAspect; uniform vec2 uFogC;
    float fogAt(vec2 uv){ vec2 d = (uv - uFogC) * vec2(uAspect, 1.); float r = length(d) / max(1., uAspect * .85), R = .45; return smoothstep(0., 1., (uFog * (1.3 + R) - r) / R); }`;
  const morphU = { uMorph: { value: 0 }, uTime: { value: 0 }, uPR: { value: PR } };
  // roles: 0 = one of the page's points, 1 = part of the name, 2 = fades on the way up
  const morphGLSL = `attribute vec3 aTarget; attribute vec3 aSwirl; attribute float aRand, aRole; uniform float uMorph, uTime;
    vec3 morphed(out float k){
      k = clamp(uMorph * 1.45 - aRand * .45, 0., 1.); k = k * k * k * (k * (k * 6. - 15.) + 10.);
      vec3 s = (modelViewMatrix * vec4(position, 1.)).xyz;
      vec3 q = aTarget;
      if (aRole != 1.) q += aSwirl.z * vec3(sin(uTime * .55 + aRand * 40.), cos(uTime * .47 + aRand * 31.), sin(uTime * .63 + aRand * 17.));
      // an ember's path: lift up and toward the camera, flutter, settle (quadratic Bezier through a raised control point)
      vec3 L = mix(s, q, .35); L.y += (-L.z) * (.16 + .22 * aRand); L.xy += aSwirl.xy * (-L.z) * .22;
      vec3 p = (1. - k) * (1. - k) * s + 2. * (1. - k) * k * L + k * k * q;
      float fl = k * (1. - k);
      p.xy += vec2(sin(uTime * 2.1 + aRand * 50.), cos(uTime * 1.7 + aRand * 23.)) * fl * (-p.z) * .05;
      return p;
    }`;
  function buildLights() {
    const nBay = pts.nBay; nPts = pts.n; const [la0, la1, lo0, lo1] = pts.box, Q = pts.q, K = 1 / 65535;
    const surf = new Float32Array(nPts * 3), uv = new Float32Array(nPts * 2), bri = new Float32Array(nPts), white = new Float32Array(nPts);
    const rnd = new Float32Array(nPts), swirl = new Float32Array(nPts * 3), inkCol = new Float32Array(nPts * 3);
    const PAL = ['#2B3FE0', '#0F7A84', '#6A44D6', '#1D2330', '#3B8EE0', '#7A88A4'].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));
    const INK = [0x1d / 255, 0x23 / 255, 0x30 / 255];
    for (let i = 0; i < nPts; i++) {
      const lat = la0 + Q[i * 4] * K * (la1 - la0), lon = lo0 + Q[i * 4 + 1] * K * (lo1 - lo0);
      const v = ll(lat, lon, 1.00014); surf.set([v.x, v.y, v.z], i * 3);
      uv[i * 2] = (lon + 180) / 360; uv[i * 2 + 1] = (lat + 90) / 180;
      bri[i] = Q[i * 4 + 2] * K; white[i] = Q[i * 4 + 3] * K; rnd[i] = Math.random();
      const a = Math.random() * Math.PI * 2; swirl.set([Math.cos(a), Math.sin(a), 0], i * 3);
      const c = PAL[i % 6]; inkCol.set([0, 1, 2].map((j) => INK[j] + (c[j] - INK[j]) * 0.16), i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(surf, 3));
    g.setAttribute('aTarget', new THREE.BufferAttribute(new Float32Array(nPts * 3), 3));
    g.setAttribute('aRole', new THREE.BufferAttribute(new Float32Array(nPts), 1));
    g.setAttribute('aUv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aBri', new THREE.BufferAttribute(bri, 1)); g.setAttribute('aWhite', new THREE.BufferAttribute(white, 1));
    g.setAttribute('aRand', new THREE.BufferAttribute(rnd, 1));
    g.setAttribute('aSwirl', new THREE.BufferAttribute(swirl, 3)); g.setAttribute('aInk', new THREE.BufferAttribute(inkCol, 3));
    g.boundingSphere = new THREE.Sphere(V(), 2);
    g.userData.nBay = nBay;

    warm = new THREE.Points(g, new THREE.ShaderMaterial({
      // max blending: dense districts glow at the brightness of their brightest lights instead of summing to white
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation,
      uniforms: { ...morphU, uSun: shared.uSun, uClouds: { value: tex.clouds }, uGain: { value: 1.3 }, uNameSize: { value: 3 } },
      vertexShader: `${morphGLSL} attribute vec2 aUv; attribute float aBri, aWhite; uniform vec3 uSun; uniform sampler2D uClouds; uniform float uPR, uGain, uNameSize;
        varying vec3 vC; varying float vS;
        void main(){
          float k; vec3 p = morphed(k);
          gl_Position = projectionMatrix * vec4(p, 1.);
          float dist = length((modelViewMatrix * vec4(position, 1.)).xyz);
          float night = 1. - smoothstep(-.08, .04, dot(normalize(position), uSun));
          float cloud = texture2D(uClouds, aUv).r;
          float near = min(1., pow(.03 / dist, 1.2));
          float b = aBri * night * (1. - .8 * cloud) * near;
          vec3 hue = mix(vec3(1., .5, .19), vec3(1., .88, .72), aWhite);
          float twinkle = .82 + .18 * sin(uTime * 3.1 + aRand * 60.);
          float lifted = aRole == 1. ? 1.05 : (aRole == 2. ? (1. - k) * .8 : .55 + aBri * .45);
          if (aRole == 1.) hue = mix(hue, vec3(1., .78, .5), k);
          vC = hue * uGain * mix(b, lifted * twinkle, k);
          float sz = clamp(.052 / dist, 1., 3.4) * (.7 + .5 * aBri);
          float flight = clamp(.0016 / -p.z, 1., 4.);                     // embers grow as they pass close to the lens
          gl_PointSize = mix(sz, aRole == 1. ? uNameSize : 2.4 * (.7 + aRand * .6), k) * mix(1., flight, k * (1. - k) * 4.) * uPR;
          vS = gl_PointSize;
        }`,
      fragmentShader: `varying vec3 vC; varying float vS;
        void main(){ float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard;
          float a = vS < 2. ? 1. : exp(-r * r * 3.2);
          gl_FragColor = vec4(vC * a, 1.); }`,
    }));
    warm.renderOrder = 4; warm.frustumCulled = false; bg.add(warm);

    ink = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false,
      uniforms: { ...morphU, ...fogU, uSize: { value: 2.4 }, uDepth: { value: 1 }, uNameSize: { value: 3 } },
      vertexShader: `${morphGLSL} ${FOG_GLSL} attribute vec3 aInk; uniform float uSize, uPR, uDepth, uNameSize;
        varying vec3 vC; varying float vA; varying float vName;
        void main(){
          float k; vec3 p = morphed(k);
          gl_Position = projectionMatrix * vec4(p, 1.);
          vec2 uv = gl_Position.xy / gl_Position.w * .5 + .5;
          float f = fogAt(uv);
          vName = aRole == 1. ? 1. : 0.;
          vC = aRole == 1. ? vec3(.1137, .1373, .1882) : aInk;            // the name in the page's graphite
          vA = aRole == 1. ? f * k : (aRole == 0. ? (.5 + .42 * aRand) * f * k * k : 0.);
          gl_PointSize = (aRole == 1. ? uNameSize : uSize * (uDepth / -p.z) * (.7 + aRand * .6)) * uPR;
        }`,
      fragmentShader: `varying vec3 vC; varying float vA; varying float vName;
        void main(){ float r = length(gl_PointCoord - .5); if (r > .5 || vA < .004) discard;
          gl_FragColor = vec4(vC, smoothstep(.5, mix(.34, .42, vName), r) * vA); }`,
    }));
    ink.frustumCulled = false; inkScene.add(ink);
    layoutTargets();
  }

  // Targets, in view space at a fixed depth in front of the camera, so they hold their place on screen:
  // the name, sampled from the page's own heading, and the cloud the page opens with (assets/field.js)
  const D_INK = 0.0045;
  let formedOK = false;
  function sampleName() {
    const el = document.getElementById('name'); if (!el) return null;
    const chars = el.querySelectorAll('.ch'); if (!chars.length) return null;
    const cs = getComputedStyle(el), fs = parseFloat(cs.fontSize);
    const W = W0(), H = H0(), c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; x.fillStyle = '#fff'; x.textBaseline = 'alphabetic';
    let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    el.querySelectorAll('.line').forEach((line) => {
      const probe = document.createElement('span'); probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
      line.appendChild(probe); const by = probe.getBoundingClientRect().top; probe.remove();
      line.querySelectorAll('.ch').forEach((ch) => { const r = ch.getBoundingClientRect(); x.fillText(ch.textContent, r.left, by); minX = Math.min(minX, r.left); maxX = Math.max(maxX, r.right); minY = Math.min(minY, r.top); maxY = Math.max(maxY, r.bottom); });
    });
    const gap = Math.max(2.1, fs / 92), out = [];
    const x0 = Math.max(0, Math.floor(minX - fs * 0.2)), x1 = Math.min(W, Math.ceil(maxX + fs * 0.2)), y0 = Math.max(0, Math.floor(minY - fs * 0.3)), y1 = Math.min(H, Math.ceil(maxY + fs * 0.3));
    if (x1 <= x0 || y1 <= y0) return null;
    const img = x.getImageData(x0, y0, x1 - x0, y1 - y0), w = x1 - x0;
    for (let y = y0 + gap / 2; y < y1; y += gap) for (let xx = x0 + gap / 2; xx < x1; xx += gap) {
      const px = Math.round(xx + (Math.random() - 0.5) * gap * 0.6), py = Math.round(y + (Math.random() - 0.5) * gap * 0.6);
      if (px < x0 || px >= x1 || py < y0 || py >= y1) continue;
      if (img.data[((py - y0) * w + (px - x0)) * 4 + 3] > 140) out.push(px, py);
    }
    return { pts: out, gap, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
  }
  function layoutTargets() {
    if (!ink) return;
    const W = W0(), H = H0(), aspect = W / H, wide = W > 960, narrow = window.matchMedia('(max-width: 720px)').matches;
    const g = ink.geometry, A = g.attributes.aTarget, R = g.attributes.aRole, sw = g.attributes.aSwirl, nBay = g.userData.nBay;
    const toView = (px, py) => V(((px / W) * 2 - 1) * tanHalf * aspect * D_INK, (1 - (py / H) * 2) * tanHalf * D_INK, -D_INK);
    // the name: the Bay's lights take its letters
    const nm = sampleName(); let nName = 0;
    if (nm && nm.pts.length) {
      const n = nm.pts.length / 2, take = Math.min(n, nBay), step = n / take;
      for (let i = 0; i < take; i++) { const j = Math.floor(i * step) * 2, v = toView(nm.pts[j], nm.pts[j + 1]); A.setXYZ(i, v.x, v.y, v.z); R.setX(i, 1); sw.setZ(i, 0); }
      nName = take;
      const sz = nm.gap * 1.75;
      warm.material.uniforms.uNameSize.value = sz; ink.material.uniforms.uNameSize.value = sz;
      fogU.uFogC.value.set(nm.cx / W, 1 - nm.cy / H);
      formedOK = true;
    } else { fogU.uFogC.value.set(0.5, 0.5); formedOK = false; }
    // the cloud: same distribution as the page's, in the same place on screen
    const tanF = Math.tan(17 * D2R), halfH = tanF * 7.6, halfW = halfH * aspect;
    const sc = wide ? 1.08 : Math.max(0.55, Math.min(1, aspect * 1.25));
    const px = wide ? halfW * 0.4 : 0, py = wide ? 0.12 : 1.34;
    const rot = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.32, 0.6, 0, 'XYZ'));
    const gauss = () => { let u = 0, v = 0; while (u === 0) u = Math.random(); while (v === 0) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    const K = 6, centres = [];
    for (let k = 0; k < K; k++) { const y = 1 - (k + 0.5) * (2 / K), r = Math.sqrt(1 - y * y), th = k * 2.39996; centres.push(V(Math.cos(th) * r, y * 0.85, Math.sin(th) * r).multiplyScalar(1.22)); }
    const sxy = (D_INK / 7.6) * (tanHalf / tanF), sz = D_INK / 7.6, v = V();
    const want = narrow ? 4200 : 9000, rest = nPts - nName, keep = Math.min(1, want / Math.max(1, rest));
    for (let i = nName; i < nPts; i++) {
      v.set(gauss() * 0.64, gauss() * 0.5, gauss() * 0.58).addScaledVector(centres[i % K], 0.3);
      const tw = v.length() * 0.9, c = Math.cos(tw), s = Math.sin(tw);
      v.set(v.x * c - v.z * s, v.y, v.x * s + v.z * c).applyMatrix4(rot).multiplyScalar(sc).add(V(px, py, -7.6));
      A.setXYZ(i, v.x * sxy, v.y * sxy, v.z * sz);
      R.setX(i, Math.random() < keep ? 0 : 2);
      sw.setZ(i, 0.022 * sxy);                                        // aSwirl.z: the page's 0.022 drift, at this scale
    }
    A.needsUpdate = true; R.needsUpdate = true; sw.needsUpdate = true;
    ink.material.uniforms.uSize.value = narrow ? 2.6 : 2.4;
    ink.material.uniforms.uDepth.value = 7 * D_INK / 7.6;
  }

  /* ------------------------------------------------ two 3U CubeSats, in metres */
  const fg = new THREE.Scene();
  const camS = new THREE.PerspectiveCamera(FOV, W0() / H0(), 0.01, 300);
  const sunLight = new THREE.DirectionalLight(0xfff3e2, 0); fg.add(sunLight, sunLight.target);
  const moonLight = new THREE.DirectionalLight(0x9db4ff, 0.08); fg.add(moonLight, moonLight.target);
  const fill = new THREE.HemisphereLight(0x0a0d14, 0x1c2a44, 0.4); fg.add(fill);
  function envScene(up) {
    const env = new THREE.Scene();
    env.add(new THREE.Mesh(new THREE.SphereGeometry(10, 64, 32), new THREE.ShaderMaterial({ side: THREE.BackSide,
      uniforms: { uUp: { value: up }, uSinDip: { value: Math.sin(-DIP) }, uMoon: { value: MOON }, uSunAz: { value: dirAE(FA, SUN_AZ, 0) } },
      vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform vec3 uUp, uMoon, uSunAz; uniform float uSinDip; varying vec3 vD;
        void main(){ float e = dot(vD, uUp), h = e - uSinDip;
          vec3 c = vec3(.006, .009, .016) * step(h, 0.) * (1. + 3. * smoothstep(-.4, 0., h));
          float toward = pow(max(dot(normalize(vD - uUp * e), uSunAz), 0.), 4.);
          c += (vec3(.25, .55, 1.) * .08 + vec3(1., .55, .25) * .5 * toward) * exp(-pow(h * 22., 2.));     // the dawn band on the limb
          c += vec3(.3, 1., .45) * .05 * exp(-pow((h - .012) * 140., 2.));
          c += vec3(.8, .86, 1.) * 4. * pow(max(dot(vD, uMoon), 0.), 1800.);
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
    cells: new THREE.MeshPhysicalMaterial({ map: cells, metalness: 0, roughness: 0.62, specularIntensity: 0.35, clearcoat: 0.35, clearcoatRoughness: 0.22 }),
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
    uniforms: { tDiffuse: { value: null }, uExpo: { value: 0 }, uTime: { value: 0 }, uBlur: { value: 0 }, uPlasma: { value: 0 }, uSun: { value: new THREE.Vector2(-9, -9) }, uSunCol: { value: new THREE.Vector3() }, ...fogU },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uExpo, uTime, uBlur, uPlasma; uniform vec2 uSun; uniform vec3 uSunCol; varying vec2 vUv;
      ${FOG_GLSL}
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1., 0.)), f.x), mix(h21(i + vec2(0., 1.)), h21(i + vec2(1.)), f.x), f.y); }
      void main(){
        vec2 c = vUv - .5; float r2 = dot(c, c); vec2 o = c * r2 * .006;
        vec3 col;
        if (uBlur > .01) {                                              // speed: a zoom blur toward the centre
          col = vec3(0.);
          for (int i = 0; i < 8; i++) { vec2 uv = .5 + c * (1. - float(i) * uBlur * .0065);
            col += vec3(texture2D(tDiffuse, uv + o).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - o).b); }
          col /= 8.;
        } else col = vec3(texture2D(tDiffuse, vUv + o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - o).b);
        vec2 a = vec2(uAspect, 1.);
        if (uSunCol.r + uSunCol.g + uSunCol.b > .002) {                  // the lens: glare, an eight-point star, a streak, ghosts
          vec2 d = (vUv - uSun) * a; float dist = length(d), ang = atan(d.y, d.x);
          vec3 s = uSunCol;
          col += s * (exp(-dist * 7.) * .5 + exp(-dist * 30.) * .9);
          col += s * (pow(abs(cos(ang * 4.)), 80.) * exp(-dist * 5.) * .26 + pow(abs(cos(ang * 4. + .785)), 120.) * exp(-dist * 8.) * .12);
          col += s * vec3(.75, .85, 1.) * exp(-abs(d.y) * 190.) * exp(-abs(d.x) * 1.5) * .45;
          vec2 axis = vec2(.5) - uSun;
          for (int i = 1; i < 5; i++) { float fi = float(i); vec2 gp = uSun + axis * (fi * .5); float gd = length((vUv - gp) * a), rad = .012 + fi * .011;
            col += s * mix(vec3(.35, .55, 1.), vec3(1., .62, .32), fract(fi * .37)) * smoothstep(rad, rad * .55, gd) * .045; }
          col += s * vec3(.6, .8, 1.) * exp(-pow((dist - .24) * 30., 2.)) * .045;
        }
        if (uPlasma > .001) {                                           // re-entry: a hot sheath at the edges, streaming outward
          vec2 q = c * a; float rr = length(q), an = atan(q.y, q.x);
          float n = vn(vec2(an * 7., rr * 5. - uTime * 9.)) * vn(vec2(an * 19. + 3., rr * 11. - uTime * 14.));
          float edge = smoothstep(.3, .85, rr) * (.6 + .4 * smoothstep(0., -.5, q.y));
          col += mix(vec3(1., .5, .18), vec3(1., .3, .16), n) * (n * 1.5 + .12) * edge * uPlasma;
        }
        col *= mix(1., .7, smoothstep(.08, .5, r2)) * uExpo;
        float f = fogAt(vUv);
        col += (h21(vUv * 913. + fract(uTime * 7.)) - .5) * .018 * uExpo * (1. - f);
        col = mix(col, vec3(.9098, .9176, .9333), f);                 // #E8EAEE, the page
        gl_FragColor = vec4(col, 1.);
      }`,
  });
  Object.assign(fin.uniforms, fogU);                                  // ShaderPass copies uniforms; share the fog with the points
  composer.addPass(fin);
  const passInk = new RenderPass(inkScene, camE); passInk.clear = false; composer.addPass(passInk);
  composer.addPass(new ShaderPass(CopyShader));

  /* ------------------------------------------------ sound: synthesised here, off unless asked for */
  const Sound = (() => {
    let ac = null, master = null, on = false, n = {}, lastChime = 0;
    let pref = false; try { pref = localStorage.getItem('rn-sound') === '1'; } catch (e) { /* private mode */ }
    function build() {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain(); master.gain.value = 0;
      const comp = ac.createDynamicsCompressor(); master.connect(comp); comp.connect(ac.destination);
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 0.4; lp.connect(master);
      [[55, 0.3, 'sine'], [55.35, 0.22, 'sine'], [82.4, 0.15, 'triangle'], [110.1, 0.035, 'sawtooth']].forEach(([f, g, type]) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; const gn = ac.createGain(); gn.gain.value = g; o.connect(gn); gn.connect(lp); o.start(); });
      const lfo = ac.createOscillator(); lfo.frequency.value = 0.07; const lg = ac.createGain(); lg.gain.value = 160; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
      const len = ac.sampleRate * 3, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.997 * b0 + w * 0.029; b1 = 0.985 * b1 + w * 0.032; b2 = 0.95 * b2 + w * 0.048; d[i] = (b0 + b1 + b2 + w * 0.02) * 0.5; }
      const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 300; bp.Q.value = 0.8;
      const ng = ac.createGain(); ng.gain.value = 0; src.connect(bp); bp.connect(ng); ng.connect(master); src.start();
      const sh = ac.createGain(); sh.gain.value = 0; sh.connect(master);
      [659.3, 987.8, 1318.5, 1975.5].forEach((f, i) => { const o = ac.createOscillator(); o.frequency.value = f; o.detune.value = i % 2 ? 4 : -4; const g = ac.createGain(); g.gain.value = 0.05 / (i + 1); o.connect(g); g.connect(sh); o.start(); });
      n = { bp, ng, sh };
    }
    function set(v) {
      on = v; try { localStorage.setItem('rn-sound', v ? '1' : '0'); } catch (e) { /* ignore */ }
      if (v && !ac) { try { build(); } catch (e) { on = false; return false; } }
      if (!ac) return on;
      if (v) ac.resume();
      master.gain.setTargetAtTime(v ? 0.55 : 0, ac.currentTime, 0.35);
      return on;
    }
    const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];
    function chime(a) {
      const o = ac.createOscillator(), g = ac.createGain(), now = ac.currentTime;
      o.frequency.value = SCALE[Math.floor(Math.random() * SCALE.length)];
      g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(0.03 * a, now + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, now + 1.6);
      let out = g; if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8; g.connect(p); out = p; }
      o.connect(g); out.connect(master); o.start(now); o.stop(now + 1.7);
    }
    function update(ph) {
      if (!ac || !on) return;
      const now = ac.currentTime;
      n.ng.gain.setTargetAtTime(0.05 + ph.rush * 0.55, now, 0.12);
      n.bp.frequency.setTargetAtTime(260 + ph.rush * 1500, now, 0.15);
      n.sh.gain.setTargetAtTime(ph.sun * 0.6, now, 0.4);
      if (ph.embers > 0 && now - lastChime > 0.08 + Math.random() * 0.22) { lastChime = now; chime(ph.embers); }
    }
    function end() { if (!ac) return; master.gain.setTargetAtTime(0, ac.currentTime, 0.6); setTimeout(() => ac.close().catch(() => {}), 3000); }
    return { get on() { return on; }, pref, set, update, end };
  })();

  // controls: skip and sound together at the bottom left; a cue to scroll at the bottom centre
  const ctrl = document.createElement('div'); ctrl.className = 'ds-ctrl';
  ui.skip.parentNode.insertBefore(ctrl, ui.skip); ctrl.appendChild(ui.skip);
  const soundBtn = document.createElement('button'); soundBtn.type = 'button'; soundBtn.className = 'ds-sound';
  const paintSound = () => { soundBtn.textContent = Sound.on ? 'Sound on' : 'Sound off'; soundBtn.setAttribute('aria-pressed', String(Sound.on)); };
  paintSound(); ctrl.appendChild(soundBtn);
  soundBtn.addEventListener('click', () => { Sound.set(!Sound.on); paintSound(); });
  if (Sound.pref) { // a remembered choice can only start on a real gesture
    const wake = () => { if (!Sound.on && !ended) { Sound.set(true); paintSound(); } window.removeEventListener('pointerdown', wake); window.removeEventListener('keydown', wake); };
    window.addEventListener('pointerdown', wake); window.addEventListener('keydown', wake);
  }
  const cue = document.createElement('div'); cue.className = 'ds-cue'; cue.setAttribute('aria-hidden', 'true');
  cue.innerHTML = `<span>${coarse ? 'Swipe up' : 'Scroll'} to descend</span><i></i>`; hud.appendChild(cue);

  /* ------------------------------------------------ choreography */
  const BEATS = [
    { at: 0.4, place: 'Low Earth orbit', note: 'Fig. 6: two CubeSats holding formation without fuel.' },
    { at: 2.0, place: 'Orbital sunrise', note: 'Both CubeSats turn their panels to the sun.' },
    { at: T.dive0 + 0.4, place: 'The Bay Area, before dawn', note: 'Home.' },
    { at: T.morph0 + 1.3, place: 'Human scale', note: 'Hi, I’m Rishi.' },
  ];
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qPar = new THREE.Quaternion(), eP = new THREE.Euler();
  const basis = { r: V(), u: V(), f: V() };
  const at = (x, y, z) => basis.r.clone().multiplyScalar(x).addScaledVector(basis.u, y).addScaledVector(basis.f, z);
  const ptr = { x: 0, y: 0, sx: 0, sy: 0 };
  let amb = 0;                                                         // ambient clock: keeps the world alive while you hold still
  function placeCamera(t, plasma) {
    const p = camPos(t);
    qa.copy(quatA(p)); qb.copy(quatB(p));
    camE.position.copy(p);
    camE.quaternion.copy(qa).slerp(qb, ss(band(t, T.dive0, T.pitch1)));
    const parK = 1 - band(t, T.morph0, T.formed - 0.4);
    const sh = plasma * 0.0028;
    camE.quaternion.multiply(qPar.setFromEuler(eP.set(-ptr.sy * 0.02 * parK + sh * Math.sin(amb * 47.1), -ptr.sx * 0.032 * parK + sh * Math.sin(amb * 61.7 + 1.3), sh * 0.6 * Math.sin(amb * 39.3))));
    camE.updateMatrixWorld();
    // the formation's frame follows the orbit until the camera leaves it
    const m = tmpM.makeRotationFromQuaternion(quatA(camPos(Math.min(t, T.dive0 - 0.2))));
    basis.r.setFromMatrixColumn(m, 0); basis.u.setFromMatrixColumn(m, 1); basis.f.setFromMatrixColumn(m, 2).negate();
    return (p.length() - 1) * RKM * 1000;
  }
  const qSpin = new THREE.Quaternion(), eul = new THREE.Euler();
  const sunCol = V(), sunState = { vis: 0, h: 0 };
  function sunLightAt(P) { // how much of the sun clears the limb, and its colour through the air it grazes
    const b = P.dot(SUN), dmin = b < 0 ? Math.sqrt(Math.max(P.lengthSq() - b * b, 0)) : 9, h = dmin - 1;
    const vis = sstep(h, -0.00025, 0.0011), hh = Math.max(h, 0);
    const tR = 3.4 * Math.exp(-hh / 0.0055), tM = 1.1 * Math.exp(-hh / 0.0018);
    sunCol.set(Math.exp(-(0.17 * tR + tM)), Math.exp(-(0.42 * tR + tM)), Math.exp(-(1.0 * tR + tM)));
    sunState.vis = vis; sunState.h = h;
    return vis;
  }
  function placeSats(t) {
    camS.quaternion.copy(camE.quaternion);
    // leaving: the camera drops toward Earth and the formation slides up and out of frame
    const away = Math.pow(band(t, T.dive0 + 0.05, T.dive0 + 1.3), 2);
    const up = local(camE.position).U;
    camS.position.copy(up).multiplyScalar(-away * 14).addScaledVector(basis.f, away * 4)
      .addScaledVector(basis.r, ptr.sx * 0.06).addScaledVector(basis.u, -ptr.sy * 0.045);      // parallax: the satellites are near, the Earth is not
    // relative motion about the leader: the 2:1 ellipse of Clohessy-Wiltshire, sped up
    const A = 0.03, ph = amb * 0.5 + 0.6;
    follower.position.copy(portrait ? at(-0.2, 0.22, 2.7) : at(-0.46, 0.15, 2.25)).addScaledVector(up, A * Math.cos(ph)).addScaledVector(basis.f, -2 * A * Math.sin(ph));
    leader.position.copy(portrait ? at(0.22, 0.42, 6.2) : at(0.36, 0.27, 5.4));
    // attitude: panels start toward the camera; at sunrise they slew to face the sun. Halfway round, the
    // panel bisects the sun and the lens, and the sun's reflection sweeps across the cells.
    const orient = (obj, s, axHint, wob) => {
      const toCam = camS.position.clone().sub(obj.position).normalize();
      const n = slerpDir(toCam.clone().addScaledVector(up, 0.12).normalize(), SUN, s);
      const ax = axHint.addScaledVector(n, -axHint.dot(n)).normalize();
      obj.quaternion.setFromRotationMatrix(tmpM.makeBasis(V().crossVectors(n, ax), n, ax)).multiply(qSpin.setFromEuler(wob));
    };
    orient(follower, ss(band(t, T.slew0, T.slew1)), basis.r.clone().multiplyScalar(0.8).addScaledVector(basis.f, 0.55).addScaledVector(basis.u, 0.25),
      eul.set(Math.sin(amb * 0.5) * 0.03, Math.sin(amb * 0.33) * 0.05, Math.sin(amb * 0.42 + 0.4) * 0.06));
    orient(leader, ss(band(t, T.slew0 + 0.3, T.slew1 + 0.3)), basis.r.clone().multiplyScalar(-0.6).addScaledVector(basis.f, 0.7),
      eul.set(-0.04, Math.sin(amb * 0.3) * 0.04, Math.sin(amb * 0.37) * 0.06));
    fg.visible = t < T.dive0 + 1.4;
    const vis = sunLightAt(camE.position);
    sunLight.position.copy(SUN).multiplyScalar(5); sunLight.target.position.set(0, 0, 0);
    sunLight.intensity = 2.4 * vis;
    sunLight.color.setRGB(sunCol.x, sunCol.y, sunCol.z);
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

  let skipping = false, skipAt = 0, rate = 0;
  const v3 = V();
  function render(time) {
    sunAt(time);
    const plasma = Math.pow(Math.sin(Math.PI * band(time, 5.2, 7.3)), 1.5) * clamp(0.55 + rate * 0.45, 0.4, 1.6) * 0.55;
    const alt = placeCamera(time, plasma);
    placeSats(time);
    const inside = camE.position.length() < R_ATM * 0.9995;
    atmoOut.visible = !inside; atmoIn.visible = inside;
    // the sun: a disc out past the atmosphere, and the lens's response to it
    sunDisc.position.copy(camE.position).addScaledVector(SUN, 30); sunDisc.quaternion.copy(camE.quaternion);
    sunDisc.scale.setScalar(30 * Math.tan(0.55 * D2R) * 2);
    sunDisc.material.uniforms.uCol.value.setRGB(sunCol.x, sunCol.y, sunCol.z).multiplyScalar(sunState.vis);
    v3.copy(sunDisc.position).project(camE);
    const onScreen = v3.z < 1 ? sstep(1.25 - Math.max(Math.abs(v3.x), Math.abs(v3.y)), 0, 0.3) : 0;
    const flare = sunState.vis * onScreen * (1 - band(time, T.dive0 + 0.2, T.dive0 + 1.4));
    fin.uniforms.uSun.value.set(v3.x * 0.5 + 0.5, v3.y * 0.5 + 0.5);
    fin.uniforms.uSunCol.value.set(sunCol.x, sunCol.y * 0.97, sunCol.z * 0.92).multiplyScalar(flare);
    const close = band(alt, 400e3, 120e3);
    earthMat.uniforms.uLightsGain.value = lerp(1.1, 0.14, close) * (1 - band(time, T.morph0, T.morph0 + 1.2));   // the lights leave the ground
    stars.material.uniforms.uVis.value = (1 - 0.5 * close) * (1 - 0.5 * flare);
    stars.material.uniforms.uTime.value = amb;
    morphU.uMorph.value = band(time, T.morph0, T.formed);
    morphU.uTime.value = amb;
    let fog = eio(band(time, T.dawn0, T.dawn1));
    if (skipping) fog = Math.max(fog, eo(clamp((performance.now() - skipAt) / 380)));
    fogU.uFog.value = fog;
    fin.uniforms.uExpo.value = eo(band(time, 0, 1.6));
    fin.uniforms.uTime.value = amb;
    fin.uniforms.uBlur.value = Math.pow(Math.sin(Math.PI * band(time, 4.4, 7.6)), 2) * clamp(0.4 + rate * 0.6, 0.3, 2.2);
    fin.uniforms.uPlasma.value = plasma;
    bloom.strength = 0.6 * (1 - band(time, T.dawn0, T.dawn0 + 0.8)) + 0.12 * band(time, T.morph0 + 1, T.formed) * (1 - band(time, T.dawn0, T.dawn0 + 0.8));
    composer.render();
    Sound.update({ rush: plasma * 0.8 + fin.uniforms.uBlur.value * 0.3, sun: flare, embers: band(time, T.morph0 + 0.2, T.morph0 + 0.6) * (1 - band(time, T.formed, T.formed + 0.3)) });
    return { alt, fog };
  }

  function resize() {
    const w = W0(), h = H0();
    renderer.setSize(w, h, false); composer.setSize(w, h);
    [camE, camS].forEach((c) => { c.aspect = w / h; c.updateProjectionMatrix(); });
    fogU.uAspect.value = w / h;
    layoutTargets();
  }
  window.addEventListener('resize', resize);

  /* ------------------------------------------------ steering: scroll is the throttle */
  const FROM = (() => { const m = /[?&]descent-from=([\d.]+)/.exec(QS); return m ? parseFloat(m[1]) : 0; })();   // testing: start partway in
  let t = FREEZE !== null ? FREEZE : FROM, target = t, last = 0, raf = 0, beat = -1, ended = false, started = false, held = 0;
  let lastInput = -1e9, heldAt = null, touched = false;
  const IDLE = 2300;
  function nudge(sec) {
    if (ended || !started || FREEZE !== null) return;
    lastInput = performance.now();
    if (!touched) { touched = true; cue.classList.remove('on'); }
    const floor = t >= T.hold - 0.05 ? T.hold : 0;
    target = clamp(Math.max(target, sec > 0 ? t : -Infinity) + sec, Math.min(floor, target), T.end + 0.3);
  }
  const onWheel = (e) => { const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? H0() : 1; nudge(e.deltaY * k * 0.0032); };
  let ty = null;
  const onTouchStart = (e) => { ty = e.touches[0].clientY; };
  const onTouchMove = (e) => { if (ty === null) return; const y = e.touches[0].clientY; nudge((ty - y) * 0.011); ty = y; e.preventDefault(); };
  const onKey = (e) => {
    if (['Escape', 'End'].includes(e.key)) return skip();
    if ((e.target === ui.skip || e.target === soundBtn) && [' ', 'Enter'].includes(e.key)) return;   // those keys press the button
    if (['ArrowDown', ' ', 'PageDown', 'Enter'].includes(e.key)) { e.preventDefault(); nudge(1.4); }
    else if (['ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); nudge(-1.4); }
  };
  const onPointer = (e) => { if (e.pointerType !== 'mouse') return; ptr.x = (e.clientX / W0()) * 2 - 1; ptr.y = (e.clientY / H0()) * 2 - 1; };
  window.addEventListener('wheel', onWheel, { passive: true });
  root.addEventListener('touchstart', onTouchStart, { passive: true });
  root.addEventListener('touchmove', onTouchMove, { passive: false });
  window.addEventListener('keydown', onKey);
  window.addEventListener('pointermove', onPointer, { passive: true });

  function frame(now) {
    const dt = Math.min(1 / 30, Math.max(0, (now - last) / 1000)); last = now;   // a stall slows the film; it never skips ahead
    amb += dt;
    let prev = t;
    if (FREEZE !== null) t = FREEZE;
    else {
      // the opening plays by itself up to the hold; past it, scroll steers, and stillness lets it carry on
      if (t < T.hold - 0.02 && target < T.hold) target = Math.min(T.hold, target + dt);
      else {
        if (heldAt === null) heldAt = now;
        if (now - Math.max(lastInput, heldAt) > IDLE) target = Math.min(T.end + 0.3, target + dt);
        if (!touched && now - heldAt > 350) cue.classList.add('on');
      }
      t += clamp((target - t) * (1 - Math.exp(-dt * 5.5)), -4 * dt, 4 * dt);   // never faster than 4x: a hard fling still reads as a dive
      if (Math.abs(target - t) < 1e-4) t = target;
    }
    rate = lerp(rate, dt > 0 ? Math.abs(t - prev) / dt : 0, 0.15);
    ptr.sx += (ptr.x - ptr.sx) * (1 - Math.exp(-dt * 2.6)); ptr.sy += (ptr.y - ptr.sy) * (1 - Math.exp(-dt * 2.6));
    const { alt, fog } = render(t);
    if (!skipping) {
      const b = BEATS.reduce((k, x, i) => (t >= x.at ? i : k), -1);
      if (b !== beat && b >= 0) { beat = b; decode(ui.place, BEATS[b].place); decode(ui.note, BEATS[b].note, 700); }
      const shown = t < T.morph0 + 0.4 ? alt : Math.exp(lerp(Math.log(alt), Math.log(1.7), eio(band(t, T.morph0 + 0.4, T.formed))));
      ui.alt.textContent = fmtAlt(shown);
      const z = Math.log10(Math.max(shown, 1));
      if (window.ScaleNav) window.ScaleNav.setZ(z, `10${sup(Math.max(0, Math.round(z)))} m`);
      const light = fog > 0.55; root.classList.toggle('light', light);
      const sn = document.getElementById('scale'); if (sn) sn.classList.toggle('light', light);
      if (t > T.hold + 0.6 && cue.classList.contains('on')) cue.classList.remove('on');
      root.classList.toggle('named', t > T.morph0 + 1.4);               // the big name is forming: the small chrome steps back
    }
    if (FREEZE === null && (t >= T.end - 0.002 || (skipping && performance.now() - skipAt > 420))) return finish();
    if (FREEZE !== null && ++held > 2) { window.__dsHeld = true; return; }   // testing: a still needs only a couple of frames
    raf = requestAnimationFrame(frame);
  }

  // Everything heavy happens while the loader is still up: programs compile, textures upload, every pass draws once.
  async function prepare() {
    try { if (document.fonts && document.fonts.ready) await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 2500))]); } catch (e) { /* fonts are optional here */ }
    buildLights();
    const sky = envScene(local(camPos(1)).U);
    fg.environment = pmrem.fromScene(sky, 0.015).texture;
    sky.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    Object.values(tex).forEach((x) => renderer.initTexture(x));
    atmoIn.visible = atmoOut.visible = true; fg.visible = true;
    if (renderer.compileAsync && renderer.extensions.has('KHR_parallel_shader_compile')) { await renderer.compileAsync(bg, camE); await renderer.compileAsync(fg, camS); await renderer.compileAsync(inkScene, camE); }
    else { renderer.compile(bg, camE); renderer.compile(fg, camS); renderer.compile(inkScene, camE); }
    for (const tt of [0, 2.6, 5.8, 8.4, 10.4]) render(tt);
    render(t);
  }
  // The heavy work runs while nothing on screen is animating. Then the loading line stretches across
  // the screen as the page goes dark, and the Earth fades up underneath with its limb on that line.
  function start() {
    if (started || ended) return; started = true;
    setTimeout(() => {
      prepare().then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))).then(() => {   // let the GPU drain first
        if (ended) return;
        progress(1);
        setTimeout(() => {
          if (ended) return;
          root.classList.add('dark');
          setTimeout(() => {
            if (ended) return;
            root.classList.add('ready'); html.classList.add('ds-live');
            decode(ui.name, 'Rishi Nalem', 600); setTimeout(() => decode(ui.sub, 'Research from orbit to atoms', 700), 180);
            last = performance.now(); raf = requestAnimationFrame(frame);
          }, 640);
        }, 240);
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

  function finish() {
    if (ended) return; ended = true;
    cancelAnimationFrame(raf);
    const formed = formedOK && !skipping && t >= T.formed;
    try { if (started) { fogU.uFog.value = 1; composer.render(); } } catch (e) { /* the page takes over regardless */ }
    window.removeEventListener('keydown', onKey); window.removeEventListener('resize', resize); window.removeEventListener('wheel', onWheel);
    window.removeEventListener('pointermove', onPointer);
    Sound.end();
    window.scrollTo(0, 0);
    root.classList.add('ds-end');                                  // the overlay stays up, opaque, while the page wakes underneath
    html.classList.remove('descent', 'ds-live');
    const sn = document.getElementById('scale'); if (sn) sn.classList.remove('light');
    if (window.ScaleNav) window.ScaleNav.intro(false);
    window.dispatchEvent(new CustomEvent('descent:done', { detail: { formed } }));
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
