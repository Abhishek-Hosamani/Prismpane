/**
 * Pointer effects: magnetic buttons ([data-magnetic]) and 3D tilt cards ([data-tilt]).
 * Native system cursor is used (custom cursor removed). Desktop / fine pointers only.
 */
import gsap from 'gsap';

const MAG_STRENGTH = 0.35;
const MAG_INNER = 1.4; // inner text moves this much further than the element
const MAG_PAD = 0.3; // 30% of element size around its bounds
const TILT_MAX = 8; // degrees


export function initPointerFx() {
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const reduced = !!(window.__PP && window.__PP.reducedMotion);
  if (reduced) return;

  // ---------- state ----------
  const mouse = { x: -100, y: -100 };
  let seen = false; // first move received
  let rafId = 0;
  let rectsDirty = true;

  /* ---------- rAF (one frame per pointer move) ---------- */
  function start() {
    if (!rafId) rafId = requestAnimationFrame(tick);
  }
  function tick() {
    rafId = 0;
    updateMagnetic();
    updateTilt();
  }

  document.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'touch') return;
      mouse.x = tiltPointer.x = e.clientX;
      mouse.y = tiltPointer.y = e.clientY;
      seen = true;
      start();
    },
    { passive: true }
  );
  document.addEventListener(
    'pointerover',
    (e) => {
      if (e.pointerType !== 'touch') handleTiltOver(e.target);
    },
    { passive: true }
  );

  // Cached rects become stale on scroll / resize.
  const markDirty = () => {
    rectsDirty = true;
    tiltRect = null;
  };
  window.addEventListener('scroll', markDirty, { passive: true });
  window.addEventListener('resize', markDirty, { passive: true });

  /* =====================================================
     Magnetic elements
     ===================================================== */
  /** @type {{el:HTMLElement, inner:HTMLElement|null, rect:{l:number,t:number,w:number,h:number}|null}[]} */
  const magnets = [];
  let activeMagnet = null;

  function collectMagnets() {
    document.querySelectorAll('[data-magnetic]').forEach((el) => {
      if (magnets.some((m) => m.el === el)) return;
      let inner = el.querySelector(':scope > .magnetic__inner');
      if (!inner && el.textContent.trim() && !el.querySelector('canvas')) {
        inner = document.createElement('span');
        inner.className = 'magnetic__inner';
        while (el.firstChild) inner.appendChild(el.firstChild);
        el.appendChild(inner);
      }
      magnets.push({ el, inner, rect: null });
    });
  }

  function refreshMagnetRects() {
    for (const m of magnets) {
      if (!m.el.isConnected) {
        m.rect = null;
        continue;
      }
      const r = m.el.getBoundingClientRect();
      // Remove the translation we applied so the zone stays stable.
      const ox = Number(gsap.getProperty(m.el, 'x')) || 0;
      const oy = Number(gsap.getProperty(m.el, 'y')) || 0;
      m.rect = r.width && r.height ? { l: r.left - ox, t: r.top - oy, w: r.width, h: r.height } : null;
    }
    rectsDirty = false;
  }

  function leaveMagnet(m) {
    const inner = m.inner && m.inner.parentNode === m.el ? m.inner : null;
    gsap.killTweensOf(m.el, 'x,y');
    gsap.to(m.el, { x: 0, y: 0, duration: 1.2, ease: 'elastic.out(1,0.4)', overwrite: 'auto' });
    if (inner) {
      gsap.killTweensOf(inner, 'x,y');
      gsap.to(inner, { x: 0, y: 0, duration: 1.2, ease: 'elastic.out(1,0.4)', overwrite: 'auto' });
    }
  }

  function updateMagnetic() {
    if (!magnets.length || !seen) return;
    if (rectsDirty) refreshMagnetRects();

    let hit = null;
    for (const m of magnets) {
      const r = m.rect;
      if (!r) continue;
      const px = r.w * MAG_PAD;
      const py = r.h * MAG_PAD;
      if (mouse.x >= r.l - px && mouse.x <= r.l + r.w + px && mouse.y >= r.t - py && mouse.y <= r.t + r.h + py) {
        hit = m;
        break;
      }
    }

    if (activeMagnet && activeMagnet !== hit) {
      leaveMagnet(activeMagnet);
      activeMagnet = null;
    }
    if (!hit) return;
    activeMagnet = hit;

    const r = hit.rect;
    const dx = (mouse.x - (r.l + r.w / 2)) * MAG_STRENGTH;
    const dy = (mouse.y - (r.t + r.h / 2)) * MAG_STRENGTH;
    gsap.to(hit.el, { x: dx, y: dy, duration: 0.45, ease: 'power3.out', overwrite: 'auto' });
    if (hit.inner && hit.inner.parentNode === hit.el) {
      gsap.to(hit.inner, { x: dx * (MAG_INNER - 1), y: dy * (MAG_INNER - 1), duration: 0.45, ease: 'power3.out', overwrite: 'auto' });
    }
  }

  /* =====================================================
     Tilt cards
     ===================================================== */
  const tiltPointer = { x: 0, y: 0 };
  let tiltEl = null;
  let tiltRect = null;
  const glares = new WeakMap();

  function glareFor(el) {
    let g = glares.get(el);
    if (!g) {
      g = el.querySelector(':scope > .tilt-glare');
      if (!g) {
        g = document.createElement('span');
        g.className = 'tilt-glare';
        g.setAttribute('aria-hidden', 'true');
        el.appendChild(g);
      }
      if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
      glares.set(el, g);
    }
    return g;
  }

  function endTilt(el) {
    gsap.to(el, { rotationX: 0, rotationY: 0, duration: 0.9, ease: 'power3.out', overwrite: 'auto' });
    const g = glares.get(el);
    if (g) g.style.opacity = '0';
  }

  function handleTiltOver(target) {
    const el = target.closest ? target.closest('[data-tilt]') : null;
    if (el === tiltEl) return;
    if (tiltEl) endTilt(tiltEl);
    tiltEl = el;
    tiltRect = null;
    if (el) {
      glareFor(el).style.opacity = '1';
      gsap.set(el, { transformPerspective: 900 });
      start();
    }
  }

  function updateTilt() {
    if (!tiltEl) return;
    if (!tiltRect) {
      // Measured without our own rotation influence as best we can: rotation is tiny.
      tiltRect = tiltEl.getBoundingClientRect();
    }
    const r = tiltRect;
    const nx = Math.min(1, Math.max(0, (tiltPointer.x - r.left) / r.width));
    const ny = Math.min(1, Math.max(0, (tiltPointer.y - r.top) / r.height));
    gsap.to(tiltEl, {
      rotationY: (nx - 0.5) * 2 * TILT_MAX,
      rotationX: (0.5 - ny) * 2 * TILT_MAX,
      duration: 0.6,
      ease: 'power3.out',
      overwrite: 'auto',
    });
    const g = glares.get(tiltEl);
    if (g) {
      g.style.setProperty('--gx', (nx * 100).toFixed(1) + '%');
      g.style.setProperty('--gy', (ny * 100).toFixed(1) + '%');
    }
  }

  // Tilt card left window / pointer left everything
  document.addEventListener('pointerout', (e) => {
    if (!e.relatedTarget && tiltEl) {
      endTilt(tiltEl);
      tiltEl = null;
    }
  });

  /* ---------- init ---------- */
  collectMagnets();
  window.addEventListener('pp:loaded', () => {
    collectMagnets();
    rectsDirty = true;
  });
}
