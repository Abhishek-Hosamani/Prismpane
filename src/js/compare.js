/**
 * Squeegee before/after compare — owner: "squeegee-compare" agent.
 * Contract: #compare-frame holds --pos (0% = fully dirty, 100% = fully clean);
 * .compare__handle is role=slider and carries aria-valuenow.
 */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const DRIPS = 12;

export function initCompare() {
  const frame = document.getElementById('compare-frame');
  if (!frame) return;
  const handle = frame.querySelector('.compare__handle');
  if (!handle) return;
  const reduced = !!(window.__PP && window.__PP.reducedMotion);

  // ---- build squeegee ----
  handle.innerHTML = '';
  handle.classList.add('squeegee');
  const mk = (cls, parent) => {
    const el = document.createElement('div');
    el.className = cls;
    parent.appendChild(el);
    return el;
  };
  const sheen = mk('sq__sheen', handle);
  const tool = mk('sq__tool', handle);
  mk('sq__channel', tool);
  mk('sq__rubber', tool);
  mk('sq__shine', tool);
  mk('sq__glint', tool);
  mk('sq__foam', tool);
  const arm = mk('sq__arm', tool);
  mk('sq__neck', arm);
  const grip = mk('sq__grip', arm);
  mk('sq__grip-hl', grip);
  const label = mk('sq__label', arm);
  label.textContent = 'Drag the squeegee';
  label.setAttribute('aria-hidden', 'true');
  const dripLayer = mk('compare__drips', frame);
  dripLayer.setAttribute('aria-hidden', 'true');
  const drips = [];
  for (let i = 0; i < DRIPS; i++) {
    const d = mk('compare__drip', dripLayer);
    d.addEventListener('animationend', () => d.classList.remove('is-run'));
    drips.push(d);
  }

  // ---- state ----
  const state = { pos: 0 };
  let tilt = 0;
  let tiltTarget = 0;
  let lastPos = 0;
  let lastT = performance.now();
  let lastDripPos = 0;
  let dripIdx = 0;
  let tickerOn = false;
  let dragging = false;
  let tl = null;
  let userTouched = false;

  const spawnDrip = () => {
    const d = drips[dripIdx++ % DRIPS];
    d.classList.remove('is-run');
    d.style.left = state.pos + '%';
    d.style.top = 6 + Math.random() * 78 + '%';
    d.style.setProperty('--dx', (Math.random() * 6 - 5).toFixed(1) + 'px');
    d.style.setProperty('--len', (50 + Math.random() * 90).toFixed(0) + 'px');
    d.style.setProperty('--dur', (1 + Math.random()).toFixed(2) + 's');
    void d.offsetWidth; // restart animation
    d.classList.add('is-run');
  };

  const tiltTick = () => {
    tilt += (tiltTarget - tilt) * 0.14;
    tiltTarget *= 0.9;
    handle.style.setProperty('--tilt', tilt.toFixed(2) + 'deg');
    if (Math.abs(tilt) < 0.03 && Math.abs(tiltTarget) < 0.03) {
      tilt = tiltTarget = 0;
      handle.style.setProperty('--tilt', '0deg');
      gsap.ticker.remove(tiltTick);
      tickerOn = false;
    }
  };

  const render = (p) => {
    state.pos = clamp(p, 0, 100);
    frame.style.setProperty('--pos', state.pos + '%');
    frame.style.setProperty('--tag-a', clamp(state.pos / 12, 0, 1).toFixed(3));
    frame.style.setProperty('--tag-b', clamp((100 - state.pos) / 12, 0, 1).toFixed(3));
    handle.classList.toggle('is-flip', state.pos > 72);
    handle.setAttribute('aria-valuenow', String(Math.round(state.pos)));
    handle.setAttribute('aria-valuetext', Math.round(state.pos) + '% clean');
    if (reduced) return;
    const now = performance.now();
    const dt = Math.max(now - lastT, 1);
    const v = ((state.pos - lastPos) / dt) * 1000; // % per second
    lastPos = state.pos;
    lastT = now;
    tiltTarget = clamp(v * 0.09, -9, 9);
    if (!tickerOn) {
      tickerOn = true;
      gsap.ticker.add(tiltTick);
    }
    if (Math.abs(state.pos - lastDripPos) > 5 && state.pos > 1) {
      lastDripPos = state.pos;
      spawnDrip();
    }
  };
  const apply = () => render(state.pos);

  render(reduced ? 50 : 0);
  if (reduced) return setupInput();
  setupInput();

  // ---- auto wipe ----
  function autoWipe() {
    tl = gsap.timeline({ onComplete: () => (tl = null) });
    tl.to(state, { pos: 88, duration: 1.5, ease: 'power2.in', onUpdate: apply })
      .to(state, { pos: 50, duration: 1.1, ease: 'back.out(1.8)', onUpdate: apply }, '+=0.08');
  }
  ScrollTrigger.create({
    trigger: frame,
    start: 'top 70%',
    once: true,
    onEnter: () => {
      if (!dragging && !userTouched) autoWipe();
    },
  });

  function killAuto() {
    userTouched = true;
    if (tl) {
      tl.kill();
      tl = null;
    }
  }

  // ---- user control ----
  function setupInput() {
    const fromEvent = (e) => {
      const r = frame.getBoundingClientRect();
      render(((e.clientX - r.left) / r.width) * 100);
    };
    frame.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      killAuto();
      frame.classList.add('has-dragged');
      dragging = true;
      frame.classList.add('is-dragging');
      try {
        frame.setPointerCapture(e.pointerId);
      } catch (_) {}
      fromEvent(e);
    });
    frame.addEventListener('pointermove', (e) => {
      if (dragging) fromEvent(e);
    });
    const end = (e) => {
      if (!dragging) return;
      dragging = false;
      frame.classList.remove('is-dragging');
      try {
        frame.releasePointerCapture(e.pointerId);
      } catch (_) {}
    };
    frame.addEventListener('pointerup', end);
    frame.addEventListener('pointercancel', end);

    handle.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 10 : 4;
      let next = null;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = state.pos - step;
      else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = state.pos + step;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = 100;
      if (next === null) return;
      e.preventDefault();
      killAuto();
      frame.classList.add('has-dragged');
      render(next);
    });
  }
}
