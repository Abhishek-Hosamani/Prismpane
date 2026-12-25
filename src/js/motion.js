/**
 * Motion — smooth scroll, preloader, split text, reveals, pinned sections,
 * section colour transitions and the scroll-reactive marquee.
 * Owner: agent "motion". Contract: initMotion() -> { lenis }
 */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger);

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const DESKTOP = '(min-width: 1024px)';
const DARK_BG = '#07131F';

/* ------------------------------------------------------------------ */
/* Text splitter: words -> .split-line (mask) > .split-word            */
/* Preserves <em> (and any inline element) and <br>.                   */
/* ------------------------------------------------------------------ */
function splitWords(root) {
  const words = [];
  const walk = (node) => {
    Array.from(node.childNodes).forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const parts = child.textContent.split(/(\s+)/);
        const frag = document.createDocumentFragment();
        parts.forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) {
            frag.appendChild(document.createTextNode(' '));
            return;
          }
          const line = document.createElement('span');
          line.className = 'split-line';
          const word = document.createElement('span');
          word.className = 'split-word';
          word.textContent = part;
          line.appendChild(word);
          frag.appendChild(line);
          words.push(word);
        });
        node.replaceChild(frag, child);
      } else if (child.nodeType === Node.ELEMENT_NODE && child.tagName !== 'BR') {
        walk(child);
      }
    });
  };
  const label = root.textContent.replace(/\s+/g, ' ').trim();
  walk(root);
  root.setAttribute('aria-label', label);
  words.forEach((w) => w.parentElement.setAttribute('aria-hidden', 'true'));
  return words;
}

/* ------------------------------------------------------------------ */
/* Smooth scroll                                                       */
/* ------------------------------------------------------------------ */
function setupLenis() {
  const lenis = new Lenis({
    duration: 1.2,
    easing: (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)),
    smoothWheel: true,
    autoRaf: false,
  });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
  return lenis;
}

/* ------------------------------------------------------------------ */
/* Squeegee page transition + anchor navigation                        */
/* ------------------------------------------------------------------ */
function setupNavigator(lenis, reduced) {
  const root = $('#wipe-transition');
  const film = $('.wipe-transition__film', root || document);
  const blade = $('.wipe-transition__blade', root || document);
  const handle = $('.wipe-transition__handle', root || document);
  const navH = () => $('#nav')?.offsetHeight || 76;
  let busy = false;

  const resolve = (x) => {
    if (x && x.nodeType === 1) return x;
    if (typeof x !== 'string') return null;
    if (x === '#top' || x === 'top') return 0;
    return $(x.startsWith('#') ? x : `#${x}`);
  };

  const jump = (target) => {
    if (target === 0) {
      if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
      else window.scrollTo({ top: 0, behavior: 'instant' });
    } else if (lenis) {
      lenis.scrollTo(target, { immediate: true, force: true, offset: -navH() });
    } else {
      const top = target.getBoundingClientRect().top + window.scrollY - navH();
      window.scrollTo({ top, behavior: 'instant' });
    }
    ScrollTrigger.update();
  };

  const setHash = (hash) => {
    if (hash && history.replaceState) history.replaceState(null, '', hash);
  };

  function navigate(x) {
    const target = resolve(x);
    if (target === null || target === undefined) return;
    const hash = typeof x === 'string' ? (x.startsWith('#') ? x : `#${x}`) : target.id ? `#${target.id}` : '';
    if (busy) return;
    if (!root || !film) { jump(target); setHash(hash); return; }
    busy = true;
    lenis?.stop();
    gsap.killTweensOf([film, blade, root]);
    gsap.set(root, { visibility: 'visible', opacity: 1 });

    const done = () => {
      gsap.set(root, { visibility: 'hidden', opacity: 1 });
      gsap.set(film, { clearProps: 'all' });
      if (blade) gsap.set(blade, { clearProps: 'all' });
      lenis?.start();
      busy = false;
    };

    if (reduced) {
      gsap.set(film, { x: 0, clipPath: 'none' });
      gsap.set(blade, { autoAlpha: 0 });
      gsap.timeline({ onComplete: done })
        .fromTo(root, { opacity: 0 }, { opacity: 1, duration: 0.2, ease: 'power1.out' })
        .add(() => { jump(target); setHash(hash); })
        .to(root, { opacity: 0, duration: 0.3, ease: 'power1.in' });
      return;
    }

    const W = window.innerWidth;
    const bladeW = blade.offsetWidth || 24;
    const handleW = handle?.offsetWidth || 0;
    const drawCover = (edge) => {
      gsap.set(film, { x: edge - W, clipPath: 'none' });
      gsap.set(blade, { x: edge - bladeW });
    };
    const drawWipe = (edge) => {
      gsap.set(film, { x: 0, clipPath: `inset(0px 0px 0px ${Math.min(edge, W)}px)` });
      gsap.set(blade, { x: edge - bladeW });
    };
    drawCover(0);
    gsap.set(blade, { autoAlpha: 1 });

    const p = { v: 0 };
    const tl = gsap.timeline({ onComplete: done });
    tl.to(p, {
      v: W, duration: 0.5, ease: 'expo.inOut', onUpdate: () => drawCover(p.v),
    })
      .add(() => { jump(target); setHash(hash); })
      .add(() => { p.v = 0; drawWipe(0); })
      .to(p, {
        v: W + handleW + bladeW, duration: 0.65, ease: 'expo.inOut', delay: 0.05,
        onUpdate: () => drawWipe(p.v),
      });
  }

  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href^="#"]');
    if (!a || a.closest('#mobile-menu')) return;
    const hash = a.getAttribute('href');
    if (!hash || hash === '#') return;
    if (hash !== '#top' && !$(hash)) return;
    e.preventDefault();
    navigate(hash);
  });

  window.__PP = window.__PP || {};
  window.__PP.navigate = navigate;
}

/* ------------------------------------------------------------------ */
/* Preloader + hero intro                                              */
/* ------------------------------------------------------------------ */
function finishLoad(lenis, introWords, introItems) {
  document.body.classList.remove('is-loading');
  lenis?.start();
  window.dispatchEvent(new Event('pp:loaded'));
  ScrollTrigger.refresh();

  const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
  if (introWords.length) {
    tl.to(introWords, { yPercent: 0, duration: 1.4, stagger: 0.045 }, 0);
  }
  if (introItems.length) {
    tl.to(
      introItems,
      {
        y: 0, opacity: 1, filter: 'blur(0px)', duration: 1.2, stagger: 0.12,
        onComplete: () => introItems.forEach(clearReveal),
      },
      introWords.length ? 0.55 : 0
    );
  }
  tl.fromTo('.hero__scroll', { opacity: 0 }, { opacity: 1, duration: 1 }, 1.2);
  tl.add(() => shine($$('.hero__title em .split-word'), 0), 1.3);
}

function runPreloader(lenis, introWords, introItems) {
  const pre = $('#preloader');
  const countEl = $('#preloader-count');
  if (!pre) return finishLoad(lenis, introWords, introItems);

  const brand = $('.preloader__brand', pre);
  const inner = $('.preloader__inner', pre);
  const wipe = $('.preloader__wipe', pre);
  const counter = { v: 0 };

  lenis?.stop();
  gsap.set(wipe, { yPercent: 100 });
  gsap.set(pre, { clipPath: 'inset(0% 0% 0% 0%)' });

  const tl = gsap.timeline();
  tl.fromTo(brand, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 1, ease: 'expo.out' }, 0)
    .to(counter, {
      v: 100, duration: 1.6, ease: 'power2.inOut',
      onUpdate: () => { countEl.textContent = Math.round(counter.v); },
    }, 0)
    .to(inner, { opacity: 0, y: -30, duration: 0.5, ease: 'power2.in' }, '>0.1')
    .to(wipe, { yPercent: 0, duration: 0.8, ease: 'expo.inOut' }, '<0.1')
    .to(pre, {
      clipPath: 'inset(0% 0% 100% 0%)', duration: 1, ease: 'expo.inOut',
      onStart: () => finishLoad(lenis, introWords, introItems),
    }, '>-0.05')
    .to(wipe, { yPercent: -40, duration: 1, ease: 'expo.inOut' }, '<')
    .add(() => {
      pre.style.display = 'none';
    });
}

/* ------------------------------------------------------------------ */
/* Reveals                                                             */
/* ------------------------------------------------------------------ */
function clearReveal(el) {
  gsap.set(el, { clearProps: 'transform,filter' });
  el.classList.add('is-revealed');
}

function setupSplitReveals(els) {
  els.forEach((el) => {
    const words = $$('.split-word', el);
    ScrollTrigger.create({
      trigger: el,
      start: 'top 88%',
      once: true,
      onEnter: () => {
        gsap.to(words, { yPercent: 0, duration: 1.2, stagger: 0.04, ease: 'expo.out' });
        shine($$('em .split-word', el), 0.7);
      },
    });
  });
}

/* Gradient highlight that passes once across the given words. */
function shine(words, delay = 0) {
  if (!words.length) return;
  gsap.fromTo(
    words,
    { backgroundPosition: '100% 0' },
    {
      backgroundPosition: '0% 0', duration: 1.5, stagger: 0.14, delay, ease: 'power2.inOut',
      onStart: function () { this.targets().forEach((w) => w.classList.add('is-shining')); },
      onComplete: function () {
        this.targets().forEach((w) => w.classList.remove('is-shining'));
        gsap.set(this.targets(), { clearProps: 'backgroundPosition' });
      },
    }
  );
}

function setupReveals(els) {
  if (!els.length) return;
  gsap.set(els, { y: 40, opacity: 0, filter: 'blur(8px)' });
  ScrollTrigger.batch(els, {
    start: 'top 90%',
    once: true,
    batchMax: 6,
    interval: 0.08,
    onEnter: (batch) =>
      gsap.to(batch, {
        y: 0, opacity: 1, filter: 'blur(0px)', duration: 1.1, ease: 'expo.out', stagger: 0.09,
        overwrite: true,
        onComplete: () => batch.forEach(clearReveal),
      }),
  });
}

function setupCounters() {
  $$('[data-count]').forEach((el) => {
    const end = parseFloat(el.dataset.count);
    const decimals = parseInt(el.dataset.decimals || '0', 10);
    const fmt = (v) =>
      v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    const obj = { v: 0 };
    el.textContent = fmt(0);
    ScrollTrigger.create({
      trigger: el,
      start: 'top 92%',
      once: true,
      onEnter: () =>
        gsap.to(obj, {
          v: end, duration: 2.2, ease: 'expo.out',
          onUpdate: () => { el.textContent = fmt(obj.v); },
          onComplete: () => { el.textContent = fmt(end); },
        }),
    });
  });
}

/* ------------------------------------------------------------------ */
/* Nav                                                                 */
/* ------------------------------------------------------------------ */
function setupNav() {
  const nav = $('#nav');
  if (!nav) return;
  ScrollTrigger.create({
    start: 0,
    end: 'max',
    onUpdate: (self) => {
      const y = self.scroll();
      nav.classList.toggle('is-scrolled', y > 40);
      if (document.body.classList.contains('menu-open') || y < 120) {
        nav.classList.remove('is-hidden');
      } else if (self.direction === 1) {
        nav.classList.add('is-hidden');
      } else if (self.direction === -1) {
        nav.classList.remove('is-hidden');
      }
    },
  });
  nav.classList.toggle('is-scrolled', window.scrollY > 40);
}

/* ------------------------------------------------------------------ */
/* Section colour transitions                                          */
/* ------------------------------------------------------------------ */
function setupTheme() {
  const body = document.body;
  const cs = getComputedStyle(document.documentElement);
  const bg = cs.getPropertyValue('--bg').trim() || '#F4F7FA';
  const bgAlt = cs.getPropertyValue('--bg-alt').trim() || '#E9EFF5';
  const active = { alt: new Set(), dark: false };
  let current = '';

  const apply = () => {
    const mode = active.dark ? 'dark' : active.alt.size ? 'alt' : 'base';
    if (mode === current) return;
    current = mode;
    body.classList.toggle('theme-dark', mode === 'dark');
    gsap.to(body, {
      backgroundColor: mode === 'dark' ? DARK_BG : mode === 'alt' ? bgAlt : bg,
      duration: 0.9, ease: 'power2.out', overwrite: true,
    });
  };

  const watch = (sel, key, start, end) => {
    const el = $(sel);
    if (!el) return;
    const set = (v) => {
      if (key === 'dark') active.dark = v;
      else v ? active.alt.add(sel) : active.alt.delete(sel);
      apply();
    };
    ScrollTrigger.create({
      trigger: el, start, end,
      onToggle: (self) => set(self.isActive),
    });
  };

  watch('.process', 'alt', 'top 60%', 'bottom 60%');
  watch('.testimonials', 'alt', 'top 60%', 'bottom 60%');
  watch('.footer', 'dark', 'top 65%', 'bottom top');
}

/* ------------------------------------------------------------------ */
/* Marquee                                                             */
/* ------------------------------------------------------------------ */
function setupMarquee() {
  const track = $('.marquee__track');
  if (!track || track.children.length < 2) return;
  let half = 0;
  let x = 0;
  let dir = -1;
  let speed = 0;
  let boost = 0;
  const BASE = 60; // px per second

  const measure = () => {
    const n = track.children.length / 2;
    half = track.children[n].offsetLeft - track.children[0].offsetLeft;
  };
  measure();
  ScrollTrigger.addEventListener('refresh', measure);
  gsap.set(track, { willChange: 'transform' });

  ScrollTrigger.create({
    start: 0,
    end: 'max',
    onUpdate: (self) => {
      if (self.direction) dir = self.direction === 1 ? -1 : 1;
      boost = Math.min(Math.abs(self.getVelocity()) / 250, 10);
    },
  });

  const setX = gsap.quickSetter(track, 'x', 'px');
  gsap.ticker.add((_, deltaMs) => {
    if (!half) return;
    const dt = Math.min(deltaMs, 64) / 1000;
    boost *= 0.94;
    const target = dir * (BASE + boost * BASE * 0.6);
    speed += (target - speed) * Math.min(1, dt * 6);
    x += speed * dt;
    if (x <= -half) x += half;
    else if (x > 0) x -= half;
    setX(x);
  });
}

/* ------------------------------------------------------------------ */
/* Hero, process, work                                                 */
/* ------------------------------------------------------------------ */
function setupHero() {
  const content = $('.hero__content');
  if (!content) return;
  gsap.to(content, {
    yPercent: -12, opacity: 0, ease: 'none',
    scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true },
  });
}

const PROCESS_EDGES = [0, 0.25, 0.5, 0.8, 1];

function setupProcessCommon() {
  const steps = $$('.process .step');
  const bar = $('.process__progress span');
  const list = $('.process__steps');
  const head = $('.process__head');
  if (!list) return;
  const topGap = () => (($('#nav')?.offsetHeight || 76) + 24);
  let last = -1;
  // Scroll progress s (0..1) spans the steps list. Each step owns a quarter; the
  // story progress P maps those quarters onto stage ranges (0-.25-.5-.8-1).
  const onUpdate = (self) => {
    const s = self.progress;
    const i = Math.min(3, Math.floor(s * 4));
    const f = s * 4 - i;
    const P = PROCESS_EDGES[i] + f * (PROCESS_EDGES[i + 1] - PROCESS_EDGES[i]);
    window.__PP_PROCESS = P;
    window.dispatchEvent(new CustomEvent('pp:process', { detail: { progress: P, stage: i } }));
    if (i !== last) {
      last = i;
      steps.forEach((el, k) => el.classList.toggle('is-active', k === i));
    }
    if (bar) bar.style.transform = `scaleY(${s})`;
  };
  const mm = gsap.matchMedia();
  mm.add(DESKTOP, () => {
    ScrollTrigger.create({
      trigger: list,
      start: () => `top top+=${topGap()}`,
      end: () => `bottom top+=${topGap() + (head ? head.offsetHeight : 0)}`,
      invalidateOnRefresh: true,
      onUpdate,
      onRefresh: onUpdate,
    });
  });
  mm.add('(max-width: 1023.98px)', () => {
    ScrollTrigger.create({
      trigger: list,
      start: 'top 78%',
      end: 'bottom 62%',
      invalidateOnRefresh: true,
      onUpdate,
      onRefresh: onUpdate,
    });
  });
}

function setupProcessPin() {
  const head = $('.process__head');
  const list = $('.process__steps');
  if (!head || !list) return;
  const topGap = () => (($('#nav')?.offsetHeight || 76) + 24);
  ScrollTrigger.create({
    trigger: head,
    start: () => `top top+=${topGap()}`,
    end: () => `+=${Math.max(0, list.offsetHeight - head.offsetHeight)}`,
    pin: true,
    pinSpacing: false,
    invalidateOnRefresh: true,
  });
}

function setupWorkHorizontal() {
  const section = $('.work');
  const track = $('.work__track');
  if (!section || !track) return;
  const dist = () => Math.max(0, track.scrollWidth - window.innerWidth + 1);

  const scrollTween = gsap.to(track, {
    x: () => -dist(), ease: 'none',
    scrollTrigger: {
      trigger: section,
      start: 'top top',
      end: () => `+=${dist()}`,
      pin: true,
      scrub: 1,
      anticipatePin: 1,
      invalidateOnRefresh: true,
    },
  });

  $$('.project__media', track).forEach((media) => {
    gsap.fromTo(media, { scale: 0.9, transformOrigin: '50% 100%' }, {
      scale: 1, ease: 'none',
      scrollTrigger: {
        trigger: media.closest('.project') || media,
        containerAnimation: scrollTween,
        start: 'left 95%',
        end: 'left 40%',
        scrub: true,
      },
    });
  });
  return scrollTween;
}

function setupWorkMobile() {
  const projects = $$('.work .project');
  if (!projects.length) return;
  gsap.set(projects, { opacity: 0, y: 30 });
  ScrollTrigger.batch(projects, {
    start: 'top 92%',
    once: true,
    onEnter: (b) => gsap.to(b, {
      opacity: 1, y: 0, duration: 1, ease: 'expo.out', stagger: 0.1,
      onComplete: () => gsap.set(b, { clearProps: 'all' }),
    }),
  });
}

/* ------------------------------------------------------------------ */
/* Section entrances (owned elements are excluded from generic reveal) */
/* ------------------------------------------------------------------ */
const OWNED = '.service-card, .plan, .quote-form, .faq__item';
const done = (el) => el.classList.add('is-revealed');

/* One-time DOM helpers (idempotent). */
function prepareDecor() {
  $$('.project__media').forEach((m) => {
    if (!$('.wet-line', m)) {
      const w = document.createElement('span');
      w.className = 'wet-line';
      w.setAttribute('aria-hidden', 'true');
      m.appendChild(w);
    }
  });
  $$('.stat').forEach((st) => {
    if ($('.stat__line', st)) return;
    const l = document.createElement('span');
    l.className = 'stat__line';
    l.setAttribute('aria-hidden', 'true');
    const p = $('p', st);
    p ? st.insertBefore(l, p) : st.appendChild(l);
  });
  const feat = $('.plan--featured');
  if (feat && !$('.plan__glint', feat)) {
    const g = document.createElement('span');
    g.className = 'plan__glint';
    g.setAttribute('aria-hidden', 'true');
    feat.appendChild(g);
  }
}

function setupServiceCards(simple) {
  const cards = $$('.service-card');
  if (!cards.length) return;
  if (simple) gsap.set(cards, { opacity: 0, y: 36 });
  else gsap.set(cards, {
    opacity: 0, rotationX: -35, z: -120, y: 30,
    transformPerspective: 900, transformOrigin: '50% 100%',
  });
  ScrollTrigger.batch(cards, {
    start: 'top 90%', once: true, batchMax: 3, interval: 0.1,
    onEnter: (batch) => gsap.to(batch, {
      opacity: 1, rotationX: 0, z: 0, y: 0,
      duration: simple ? 0.9 : 1.3, ease: 'expo.out', stagger: 0.12, overwrite: true,
      onComplete: () => batch.forEach((c) => {
        done(c); // keep opacity:1 via class before dropping inline props
        gsap.set(c, { clearProps: 'transform,opacity,transformPerspective,transformOrigin' });
      }),
    }),
  });
  if (simple) return;
  // Subtle scrubbed parallax via the independent `translate` property,
  // so it never collides with GSAP transforms (entrance / tilt).
  cards.forEach((c, i) => {
    const amp = [26, 0, -26][i % 3];
    if (!amp) return;
    ScrollTrigger.create({
      trigger: c, start: 'top bottom', end: 'bottom top', scrub: true,
      onUpdate: (self) => { c.style.translate = `0 ${((self.progress - 0.5) * amp).toFixed(2)}px`; },
    });
  });
}

function setupProjects(scrollTween) {
  $$('.project').forEach((proj) => {
    const media = $('.project__media', proj);
    if (!media) return;
    const wet = $('.wet-line', media);
    gsap.set(media, { clipPath: 'inset(0% 100% 0% 0%)', '--vs': 1.15 });
    gsap.set(wet, { xPercent: -100, opacity: 1 });
    const tl = gsap.timeline({ paused: true, defaults: { duration: 1.2, ease: 'power3.inOut' } });
    tl.to(media, { clipPath: 'inset(0% 0% 0% 0%)' }, 0)
      .to(media, { '--vs': 1, duration: 1.6, ease: 'expo.out' }, 0)
      .to(wet, { xPercent: 0 }, 0)
      .to(wet, { opacity: 0, duration: 0.3, ease: 'none' }, '>-0.15')
      .add(() => gsap.set(media, { clearProps: 'clipPath' }));
    const cfg = scrollTween
      ? { trigger: proj, containerAnimation: scrollTween, start: 'left 88%' }
      : { trigger: proj, start: 'top 90%' };
    ScrollTrigger.create({ ...cfg, once: true, onEnter: () => tl.play() });
  });
}

function setupPricing(simple) {
  const plans = $$('.plan');
  if (!plans.length) return;
  const feat = plans.filter((p) => p.classList.contains('plan--featured'));
  const rest = plans.filter((p) => !p.classList.contains('plan--featured'));
  gsap.set(plans, { y: simple ? 36 : 70, opacity: 0 });
  const glint = $('.plan__glint');
  ScrollTrigger.create({
    trigger: $('.pricing__grid') || plans[0], start: 'top 85%', once: true,
    onEnter: () => {
      const fin = (el) => { done(el); gsap.set(el, { clearProps: 'opacity' }); };
      const tl = gsap.timeline();
      tl.to(rest, { y: 0, opacity: 1, duration: 1.1, ease: 'expo.out', stagger: 0.14, onComplete: () => rest.forEach(fin) }, 0)
        .to(feat, { y: 0, opacity: 1, duration: 1.3, ease: 'expo.out', onComplete: () => feat.forEach(fin) }, 0.1 + rest.length * 0.14);
      if (glint) {
        tl.fromTo(glint, { backgroundPosition: '160% 0', opacity: 1 },
          { backgroundPosition: '-60% 0', duration: 1.3, ease: 'power2.inOut' }, '>-0.6')
          .to(glint, { opacity: 0, duration: 0.3 });
      }
    },
  });
}

function setupStatLines() {
  $$('.stat').forEach((st) => {
    const line = $('.stat__line', st);
    if (!line) return;
    gsap.set(line, { scaleX: 0 });
    ScrollTrigger.create({
      trigger: st, start: 'top 92%', once: true,
      onEnter: () => gsap.to(line, { scaleX: 1, duration: 2.2, ease: 'expo.out', delay: 0.15 }),
    });
  });
}

function setupQuoteFaq(simple) {
  const form = $('.quote-form');
  if (form) {
    gsap.set(form, simple
      ? { opacity: 0, y: 30 }
      : { opacity: 0, scale: 0.96, filter: 'blur(14px)', transformOrigin: '50% 60%' });
    ScrollTrigger.create({
      trigger: form, start: 'top 88%', once: true,
      onEnter: () => gsap.to(form, {
        opacity: 1, scale: 1, y: 0, filter: 'blur(0px)', duration: 1.3, ease: 'expo.out',
        onComplete: () => { done(form); gsap.set(form, { clearProps: 'transform,filter,opacity' }); },
      }),
    });
  }
  const items = $$('.faq__item');
  if (items.length) {
    gsap.set(items, { opacity: 0, y: 28 });
    ScrollTrigger.batch(items, {
      start: 'top 92%', once: true,
      onEnter: (b) => gsap.to(b, {
        opacity: 1, y: 0, duration: 0.9, ease: 'expo.out', stagger: 0.08, overwrite: true,
        onComplete: () => b.forEach((el) => { done(el); gsap.set(el, { clearProps: 'transform,opacity' }); }),
      }),
    });
  }
}

function setupFooter(simple) {
  const h = $('.footer__cta h2');
  if (!h) return;
  gsap.fromTo(h,
    simple ? { opacity: 0.15 } : { opacity: 0.1, letterSpacing: '0.07em' },
    {
      opacity: 1, letterSpacing: '-0.045em', ease: 'none',
      scrollTrigger: { trigger: '.footer__cta', start: 'top 95%', end: 'top 40%', scrub: true },
    });
}

/* ------------------------------------------------------------------ */
/* Public                                                              */
/* ------------------------------------------------------------------ */
export function initMotion() {
  document.documentElement.classList.add('js');
  const reduced = !!window.__PP?.reducedMotion;

  const nav = $('#nav');
  setupNav();

  /* Reduced motion: no smooth scroll, no hidden states, instant load. */
  if (reduced) {
    document.documentElement.classList.add('reduced-motion');
    $$('[data-count]').forEach((el) => {
      const decimals = parseInt(el.dataset.decimals || '0', 10);
      el.textContent = parseFloat(el.dataset.count).toLocaleString('en-US', {
        minimumFractionDigits: decimals, maximumFractionDigits: decimals,
      });
    });
    $('#preloader')?.remove();
    document.body.classList.remove('is-loading');
    setupNavigator(null, true);
    window.dispatchEvent(new Event('pp:loaded'));
    nav?.classList.remove('is-hidden');
    return { lenis: null };
  }

  const lenis = setupLenis();
  setupNavigator(lenis, false);

  // Split text before first paint of the revealed state.
  const splitEls = $$('[data-split]');
  const heroSplit = splitEls.filter((el) => el.closest('.hero'));
  const otherSplit = splitEls.filter((el) => !el.closest('.hero'));
  const introWords = [];
  splitEls.forEach((el) => {
    const words = splitWords(el);
    gsap.set(words, { yPercent: 110 });
    el.classList.add('is-split');
    if (heroSplit.includes(el)) introWords.push(...words);
  });

  const heroItems = $$('.hero [data-reveal]');
  const otherItems = $$('[data-reveal]').filter((el) => !heroItems.includes(el) && !el.matches(OWNED));
  prepareDecor();
  gsap.set(heroItems, { y: 40, opacity: 0, filter: 'blur(8px)' });
  gsap.set('.hero__scroll', { opacity: 0 });

  // Pins first so later triggers measure against pin-spacers.
  const mm = gsap.matchMedia();
  mm.add(DESKTOP, () => {
    setupProcessPin();
    const tween = setupWorkHorizontal();
    setupProjects(tween);
  });
  mm.add('(max-width: 1023.98px)', () => {
    setupWorkMobile();
    setupProjects(null);
  });
  mm.add('(min-width: 768px)', () => {
    setupServiceCards(false); setupPricing(false); setupQuoteFaq(false); setupFooter(false);
  });
  mm.add('(max-width: 767.98px)', () => {
    setupServiceCards(true); setupPricing(true); setupQuoteFaq(true); setupFooter(true);
  });

  setupHero();
  setupProcessCommon();
  setupSplitReveals(otherSplit);
  setupReveals(otherItems);
  setupCounters();
  setupStatLines();
  setupTheme();
  setupMarquee();

  runPreloader(lenis, introWords, heroItems);

  document.fonts?.ready.then(() => ScrollTrigger.refresh());
  window.addEventListener('load', () => ScrollTrigger.refresh(), { once: true });

  return { lenis };
}
