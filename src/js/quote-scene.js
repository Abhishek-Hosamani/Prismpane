/**
 * Quote background: drifting glass water droplets that wobble, merge and respawn.
 *   initQuoteScene(canvas) -> { destroy() }
 */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Mesh, MeshPhysicalMaterial, SphereGeometry,
  PMREMGenerator, Color, Vector2, Vector3, MathUtils, SRGBColorSpace, ACESFilmicToneMapping,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const flags = () => window.__PP || { isTouch: false, reducedMotion: false };
const rand = (a, b) => a + Math.random() * (b - a);
const NOOP = { destroy() {} };

export function initQuoteScene(canvas) {
  if (!canvas || !canvas.parentElement) return NOOP;
  const { isTouch, reducedMotion } = flags();
  const host = canvas.parentElement;

  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    canvas.style.display = 'none';
    return NOOP;
  }
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  pmrem.dispose();

  const camera = new PerspectiveCamera(35, 1, 0.1, 50);
  camera.position.z = 12;
  const uTime = { value: 0 };

  const geo = new SphereGeometry(1, 48, 32);
  const mat = new MeshPhysicalMaterial({
    color: new Color(0xffffff), transmission: 1, thickness: 1.4, ior: 1.33, roughness: 0.04,
    metalness: 0, attenuationColor: new Color(0xbdeff5), attenuationDistance: 3,
    envMapIntensity: 1.3, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = modelMatrix[3].x * 1.7 + modelMatrix[3].y * 0.9;
        float w = sin(position.x * 2.1 + uTime * 0.9 + ph) * sin(position.y * 2.4 + uTime * 1.2 - ph) * sin(position.z * 2.0 + uTime * 0.7);
        transformed += normal * w * 0.16;`);
  };

  const view = { w: 8, h: 6 };
  let narrow = false;
  const N = 8;
  const drops = [];
  const pointer = { x: 0, y: 0, active: false };
  const tmp = new Vector3();

  function spawn(d, initial) {
    const r = rand(0.35, 0.95);
    d.base = r;
    d.target = r;
    d.s = initial ? r : 0.001;
    d.v = 0;
    d.dead = false;
    d.merging = null;
    d.speed = rand(0.12, 0.3) * (1.3 - r * 0.5);
    // Right side on desktop, upper band behind the header on narrow screens.
    const x0 = narrow ? -view.w * 0.45 : view.w * 0.02;
    const x1 = narrow ? view.w * 0.45 : view.w * 0.46;
    const x = rand(x0, x1);
    const y = initial ? rand(-view.h * 0.5, view.h * 0.5) : -view.h * 0.5 - r * 2;
    d.mesh.position.set(x, y, rand(-1.5, 1));
    d.sway = rand(0, 6.28);
    d.vx = 0; d.vy = 0;
  }

  for (let i = 0; i < N; i++) {
    const mesh = new Mesh(geo, mat);
    scene.add(mesh);
    const d = { mesh };
    drops.push(d);
  }

  function resize() {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    const wasNarrow = narrow;
    narrow = w < 768;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, narrow || isTouch ? 1.5 : 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    view.h = 2 * Math.tan(MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
    view.w = view.h * camera.aspect;
    if (wasNarrow !== narrow || !drops[0].ready) {
      drops.forEach((d) => { spawn(d, true); d.ready = true; });
    }
    if (reducedMotion) draw();
  }

  function mergeTick(dt) {
    mergeTimer -= dt;
    if (mergeTimer > 0) return;
    mergeTimer = rand(5, 9);
    let best = null; let bd = Infinity;
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      const a = drops[i], b = drops[j];
      if (a.merging || b.merging || a.base > 1.2) continue;
      const dist = a.mesh.position.distanceTo(b.mesh.position);
      if (dist < bd) { bd = dist; best = [a, b]; }
    }
    if (best) { best[0].merging = { with: best[1], t: 0, main: true }; best[1].merging = { with: best[0], t: 0, main: false }; }
  }
  let mergeTimer = 3;

  function update(dt, t) {
    uTime.value = t;
    mergeTick(dt);
    const lim = view.h * 0.5 + 2;
    for (const d of drops) {
      const p = d.mesh.position;
      // scale spring (elastic pop)
      d.v += (d.target - d.s) * 60 * dt;
      d.v *= Math.pow(0.002, dt);
      d.s = Math.max(0.001, d.s + d.v * dt);
      d.mesh.scale.setScalar(d.s);

      if (d.merging) {
        const m = d.merging;
        m.t += dt / 1.6;
        if (!m.main) {
          const o = m.with.mesh.position;
          const k = Math.min(1, m.t * m.t * 1.2);
          p.lerp(o, k * 0.12 + 0.01);
          d.target = d.base * (1 - Math.min(1, Math.max(0, (m.t - 0.5) * 2)));
          if (m.t >= 1) { spawn(d, false); }
        } else if (m.t >= 1) {
          d.base = Math.min(1.3, Math.cbrt(d.base ** 3 + m.with.base ** 3));
          d.target = d.base;
          d.v += 5; // elastic pop
          d.merging = null;
        }
        if (d.merging && !m.main) { p.y += 0; continue; }
      }

      // drift + sway
      let ax = Math.sin(t * 0.5 + d.sway) * 0.06;
      let ay = d.speed;
      // pointer repel
      if (pointer.active) {
        const dx = p.x - pointer.x, dy = p.y - pointer.y;
        const dist2 = dx * dx + dy * dy;
        const R = 2.6;
        if (dist2 < R * R && dist2 > 1e-4) {
          const dist = Math.sqrt(dist2);
          const f = (1 - dist / R) * 5;
          d.vx += (dx / dist) * f * dt;
          d.vy += (dy / dist) * f * dt;
        }
      }
      d.vx *= Math.pow(0.15, dt); d.vy *= Math.pow(0.15, dt);
      p.x += (ax + d.vx) * dt * (1 + 0);
      p.y += (ay + d.vy) * dt;
      d.mesh.rotation.y = t * 0.2 + d.sway;
      if (p.y > lim) spawn(d, false);
    }
  }

  function draw() { renderer.render(scene, camera); }

  // loop / visibility
  let raf = 0, last = 0, clock = 0, inView = false, destroyed = false;
  function frame(now) {
    raf = 0;
    if (destroyed || !inView || document.hidden) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now; clock += dt;
    update(dt, clock);
    draw();
    raf = requestAnimationFrame(frame);
  }
  function start() {
    if (reducedMotion || raf || destroyed) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }

  const io = new IntersectionObserver(([e]) => {
    inView = e.isIntersecting;
    if (inView) start(); else stop();
  }, { rootMargin: '100px' });
  io.observe(host);
  const onVis = () => (document.hidden ? stop() : (inView && start()));
  document.addEventListener('visibilitychange', onVis);

  const ro = new ResizeObserver(resize);
  ro.observe(host);

  function onMove(e) {
    const r = host.getBoundingClientRect();
    if (e.clientY < r.top - 50 || e.clientY > r.bottom + 50) { pointer.active = false; return; }
    const nx = (e.clientX - r.left) / r.width, ny = (e.clientY - r.top) / r.height;
    pointer.x = (nx - 0.5) * view.w;
    pointer.y = (0.5 - ny) * view.h;
    pointer.active = true;
  }
  const onLeave = () => { pointer.active = false; };
  if (!isTouch && !reducedMotion) {
    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);
  }

  resize();
  if (reducedMotion) { update(0.016, 2); draw(); }

  return {
    destroy() {
      destroyed = true;
      stop();
      io.disconnect(); ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
      geo.dispose(); mat.dispose(); envRT.dispose(); renderer.dispose();
    },
  };
}
