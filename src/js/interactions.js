/**
 * Interactions — owner: "interactions" agent.
 * Mobile menu, testimonials slider, pricing toggle,
 * multi-step quote form and FAQ accordion.
 */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

let reduced = false;
const dur = (s) => (reduced ? 0 : s);

let refreshTimer = 0;
function refreshScrollTriggers() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => ScrollTrigger.refresh(), 60);
}

export function initInteractions({ lenis = null } = {}) {
  reduced = !!(window.__PP && window.__PP.reducedMotion);

  initMobileMenu(lenis);
  initTestimonials();
  initPricing();
  initQuoteForm();
  initFaq();
}

/* ------------------------------------------------------------------ */
/* Mobile menu                                                         */
/* ------------------------------------------------------------------ */
function initMobileMenu(lenis) {
  const burger = $('#burger');
  const menu = $('#mobile-menu');
  if (!burger || !menu) return;

  const links = $$('.mobile-menu__links a', menu);
  const footerItems = $$('.mobile-menu__footer a', menu);
  const body = document.body;
  const root = document.documentElement;
  let isOpen = false;
  let tl = null;

  menu.hidden = false;
  menu.inert = true;
  gsap.set(menu, { visibility: 'hidden' });

  const origin = () => {
    const r = burger.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
  const radius = (o) =>
    Math.hypot(Math.max(o.x, window.innerWidth - o.x), Math.max(o.y, window.innerHeight - o.y)) + 8;

  const lock = () => {
    if (lenis) lenis.stop();
    else root.style.overflow = 'hidden';
  };
  const unlock = () => {
    if (lenis) lenis.start();
    else root.style.overflow = '';
  };

  function setState(open) {
    isOpen = open;
    body.classList.toggle('menu-open', open);
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    menu.setAttribute('aria-hidden', String(!open));
    menu.inert = !open;
  }

  function open() {
    if (isOpen) return;
    setState(true);
    lock();
    if (tl) tl.kill();
    const o = origin();
    const r = radius(o);
    gsap.set(menu, { visibility: 'visible' });
    gsap.set(links, { yPercent: 110, opacity: 0 });
    gsap.set(footerItems, { y: 20, opacity: 0 });
    tl = gsap.timeline();
    tl.fromTo(
      menu,
      { clipPath: `circle(0px at ${o.x}px ${o.y}px)` },
      { clipPath: `circle(${r}px at ${o.x}px ${o.y}px)`, duration: dur(0.9), ease: 'expo.inOut' },
      0
    )
      .to(links, { yPercent: 0, opacity: 1, duration: dur(0.9), ease: 'expo.out', stagger: dur(0.06) }, dur(0.25))
      .to(footerItems, { y: 0, opacity: 1, duration: dur(0.7), ease: 'expo.out', stagger: dur(0.06) }, dur(0.55));
    links[0] && links[0].focus({ preventScroll: true });
  }

  function close({ immediate = false } = {}) {
    if (!isOpen) return;
    setState(false);
    unlock();
    if (tl) tl.kill();
    const o = origin();
    const r = radius(o);
    const done = () => {
      gsap.set(menu, { visibility: 'hidden', clearProps: 'clipPath' });
    };
    if (immediate || reduced) {
      done();
      return;
    }
    tl = gsap.timeline({ onComplete: done });
    tl.to(links, { opacity: 0, yPercent: -30, duration: 0.3, ease: 'power2.in', stagger: 0.02 }, 0)
      .to(footerItems, { opacity: 0, duration: 0.2 }, 0)
      .fromTo(
        menu,
        { clipPath: `circle(${r}px at ${o.x}px ${o.y}px)` },
        { clipPath: `circle(0px at ${o.x}px ${o.y}px)`, duration: 0.7, ease: 'expo.inOut' },
        0.12
      );
  }

  burger.addEventListener('click', () => (isOpen ? close() : open()));

  // Capture phase so we unlock scrolling before any other anchor handler runs.
  menu.addEventListener(
    'click',
    (e) => {
      const a = e.target.closest('a[href]');
      if (!a) return;
      const href = a.getAttribute('href');
      close();
      if (href && href.startsWith('#') && href.length > 1) {
        const target = document.querySelector(href);
        if (target) {
          e.preventDefault();
          // Prefer the squeegee page transition from motion.js
          if (window.__PP && typeof window.__PP.navigate === 'function') {
            window.__PP.navigate(target);
            return;
          }
          const navH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 76;
          if (lenis) lenis.scrollTo(target, { offset: -navH, immediate: reduced });
          else window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - navH, behavior: reduced ? 'auto' : 'smooth' });
        }
      }
    },
    true
  );

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen) {
      close();
      burger.focus();
    }
  });

  window.matchMedia('(min-width: 900px)').addEventListener('change', (e) => {
    if (e.matches) close({ immediate: true });
  });
}

/* ------------------------------------------------------------------ */
/* Testimonials slider                                                 */
/* ------------------------------------------------------------------ */
function initTestimonials() {
  const slider = $('#testimonials-slider');
  if (!slider) return;
  const track = $('.testimonials__track', slider);
  const slides = $$('.quote-card', track);
  const dotsWrap = $('.testimonials__dots', slider);
  const prevBtn = $('[data-dir="prev"]', slider);
  const nextBtn = $('[data-dir="next"]', slider);
  if (!track || !slides.length) return;

  const mq = window.matchMedia('(min-width: 1024px)');
  let perView = mq.matches ? 2 : 1;
  let index = 0;
  let maxIndex = 0;
  let step = 0;
  let dots = [];

  slider.setAttribute('tabindex', slider.getAttribute('tabindex') || '0');
  slider.setAttribute('role', 'region');
  slider.setAttribute('aria-roledescription', 'carousel');
  slider.setAttribute('aria-label', 'Testimonials');
  slider.style.setProperty('--per-view', perView);

  function measure() {
    perView = mq.matches ? 2 : 1;
    slider.style.setProperty('--per-view', perView);
    maxIndex = Math.max(0, slides.length - perView);
    const gap = parseFloat(getComputedStyle(track).columnGap || getComputedStyle(track).gap) || 0;
    step = slides[0].offsetWidth + gap;
    index = clamp(index, 0, maxIndex);
  }

  function buildDots() {
    if (!dotsWrap) return;
    dotsWrap.innerHTML = '';
    dots = [];
    for (let i = 0; i <= maxIndex; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'testimonials__dot';
      b.setAttribute('aria-label', `Go to testimonial ${i + 1}`);
      b.addEventListener('click', () => {
        goTo(i);
        restartAutoplay();
      });
      dotsWrap.appendChild(b);
      dots.push(b);
    }
  }

  function updateUI() {
    dots.forEach((d, i) => {
      d.classList.toggle('is-active', i === index);
      if (i === index) d.setAttribute('aria-current', 'true');
      else d.removeAttribute('aria-current');
    });
    slides.forEach((s, i) => {
      const visible = i >= index && i < index + perView;
      s.classList.toggle('is-current', visible);
      s.setAttribute('aria-hidden', String(!visible));
    });
    if (prevBtn) prevBtn.disabled = false;
    if (nextBtn) nextBtn.disabled = false;
  }

  let x = 0;
  function setX(v) {
    x = v;
    gsap.set(track, { x: v });
  }

  function goTo(i, { instant = false } = {}) {
    index = clamp(i, 0, maxIndex);
    updateUI();
    gsap.killTweensOf(track);
    const target = -index * step;
    if (instant || reduced) setX(target);
    else
      gsap.to(track, {
        x: target,
        duration: 0.9,
        ease: 'expo.out',
        onUpdate: () => (x = gsap.getProperty(track, 'x')),
      });
  }
  const next = () => goTo(index >= maxIndex ? 0 : index + 1);
  const prev = () => goTo(index <= 0 ? maxIndex : index - 1);

  /* Autoplay */
  let timer = 0;
  let hovering = false;
  let focused = false;
  let visible = false;
  let dragging = false;
  const canPlay = () => !hovering && !focused && visible && !dragging && !document.hidden && !reduced;
  function restartAutoplay() {
    clearInterval(timer);
    timer = setInterval(() => {
      if (canPlay()) next();
    }, 6000);
  }
  slider.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse') hovering = true;
  });
  slider.addEventListener('pointerleave', () => (hovering = false));
  slider.addEventListener('focusin', () => (focused = true));
  slider.addEventListener('focusout', (e) => {
    if (!slider.contains(e.relatedTarget)) focused = false;
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((en) => (visible = en[0].isIntersecting), { threshold: 0.3 }).observe(slider);
  } else visible = true;

  /* Buttons + keyboard */
  prevBtn && prevBtn.addEventListener('click', () => (prev(), restartAutoplay()));
  nextBtn && nextBtn.addEventListener('click', () => (next(), restartAutoplay()));
  slider.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      prev();
      restartAutoplay();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      next();
      restartAutoplay();
    }
  });

  /* Swipe / drag */
  let startX = 0;
  let startY = 0;
  let startTrackX = 0;
  let lastX = 0;
  let lastT = 0;
  let velocity = 0;
  let pointerId = null;
  let claimed = false;

  track.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointerId = e.pointerId;
    startX = lastX = e.clientX;
    startY = e.clientY;
    lastT = performance.now();
    velocity = 0;
    claimed = false;
    gsap.killTweensOf(track);
    startTrackX = x = gsap.getProperty(track, 'x');
    dragging = true;
  });
  track.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== pointerId) return;
    const dx = e.clientX - startX;
    if (!claimed) {
      if (Math.abs(dx) < 6) return;
      if (Math.abs(e.clientY - startY) > Math.abs(dx) && e.pointerType !== 'mouse') {
        // vertical scroll gesture; let the browser handle it
        dragging = false;
        return;
      }
      claimed = true;
      slider.classList.add('is-dragging');
      try {
        track.setPointerCapture(pointerId);
      } catch (_) {}
    }
    const now = performance.now();
    velocity = (e.clientX - lastX) / Math.max(1, now - lastT);
    lastX = e.clientX;
    lastT = now;
    // rubber-band at edges
    let nx = startTrackX + dx;
    const min = -maxIndex * step;
    if (nx > 0) nx *= 0.35;
    else if (nx < min) nx = min + (nx - min) * 0.35;
    setX(nx);
  });
  const endDrag = (e) => {
    if (e.pointerId !== pointerId) return;
    pointerId = null;
    const wasClaimed = claimed;
    dragging = false;
    claimed = false;
    slider.classList.remove('is-dragging');
    try {
      track.releasePointerCapture(e.pointerId);
    } catch (_) {}
    if (!wasClaimed) return;
    const dx = e.clientX - startX;
    let target = index;
    if (Math.abs(dx) > 50 || Math.abs(velocity) > 0.4) {
      target = dx < 0 ? index + 1 : index - 1;
    }
    goTo(target);
    restartAutoplay();
  };
  track.addEventListener('pointerup', endDrag);
  track.addEventListener('pointercancel', endDrag);
  track.addEventListener('dragstart', (e) => e.preventDefault());

  /* Resize */
  const relayout = () => {
    const prevPer = perView;
    measure();
    if (prevPer !== perView || !dots.length || dots.length !== maxIndex + 1) buildDots();
    goTo(index, { instant: true });
  };
  mq.addEventListener('change', relayout);
  if ('ResizeObserver' in window) {
    let raf = 0;
    new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(relayout);
    }).observe(slider);
  } else window.addEventListener('resize', relayout);

  measure();
  buildDots();
  goTo(0, { instant: true });
  restartAutoplay();
}

/* ------------------------------------------------------------------ */
/* Pricing toggle + plan select                                        */
/* ------------------------------------------------------------------ */
function initPricing() {
  const toggles = $$('[data-plan]');
  const amounts = $$('.plan__amount');
  const fmt = (n) => Math.round(n).toLocaleString('en-US');

  if (toggles.length) {
    const group = toggles[0].parentElement;
    toggles.forEach((btn) => btn.setAttribute('aria-pressed', String(btn.classList.contains('is-active'))));

    // sliding indicator support
    const placeIndicator = () => {
      const active = toggles.find((b) => b.classList.contains('is-active'));
      if (!active || !group) return;
      group.style.setProperty('--ind-x', active.offsetLeft + 'px');
      group.style.setProperty('--ind-w', active.offsetWidth + 'px');
    };
    placeIndicator();
    window.addEventListener('resize', placeIndicator);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeIndicator);

    toggles.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.classList.contains('is-active')) return;
        toggles.forEach((b) => {
          const on = b === btn;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-pressed', String(on));
        });
        placeIndicator();
        const mode = btn.dataset.plan === 'sub' ? 'sub' : 'once';
        if (group) group.dataset.mode = mode;
        amounts.forEach((el) => {
          const to = parseFloat(el.dataset[mode]);
          if (Number.isNaN(to)) return;
          const from = parseFloat(el.dataset.current ?? el.textContent.replace(/,/g, '')) || 0;
          gsap.killTweensOf(el);
          const o = { v: from };
          if (reduced) {
            el.textContent = fmt(to);
            el.dataset.current = to;
            return;
          }
          gsap.to(o, {
            v: to,
            duration: 0.9,
            ease: 'expo.out',
            onUpdate: () => {
              el.textContent = fmt(o.v);
              el.dataset.current = o.v;
            },
            onComplete: () => {
              el.textContent = fmt(to);
              el.dataset.current = to;
            },
          });
          gsap.fromTo(el, { y: -6 }, { y: 0, duration: 0.6, ease: 'expo.out' });
        });
      });
    });
  }

  $$('[data-plan-select]').forEach((a) => {
    a.addEventListener('click', () => {
      const select = $('#quote-form select[name="plan"]');
      if (!select) return;
      const wanted = a.dataset.planSelect;
      const opt = Array.from(select.options).find((o) => (o.value || o.text) === wanted);
      if (opt) {
        select.value = opt.value || opt.text;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
  });
}

/* ------------------------------------------------------------------ */
/* Quote form                                                          */
/* ------------------------------------------------------------------ */
function initQuoteForm() {
  const form = $('#quote-form');
  if (!form) return;

  const steps = $$('.quote-form__step', form);
  const total = steps.length;
  const progress = $('.quote-form__progress span', form);
  const progressWrap = $('.quote-form__progress', form);
  const stepLabel = $('.quote-form__step-label', form);
  const currentEl = $('.js-step-current', form);
  const prevBtn = $('.js-prev', form);
  const nextBtn = $('.js-next', form);
  const nav = $('.quote-form__nav', form);
  const success = $('.quote-form__success', form);
  const range = $('input[type="range"]', form);
  const rangeOut = $('.js-windows-out', form);
  const date = $('input[type="date"]', form);

  // Wrap steps so the container height can animate between them.
  const wrapper = document.createElement('div');
  wrapper.className = 'quote-form__steps';
  steps[0].parentNode.insertBefore(wrapper, steps[0]);
  steps.forEach((s) => wrapper.appendChild(s));

  let current = 0;
  let busy = false;
  let submitting = false;

  const nextLabel = nextBtn ? nextBtn.textContent.trim() || 'Continue' : 'Continue';

  /* Date min = today (local) */
  if (date) {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    date.min = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  /* Range */
  const syncRange = () => {
    if (!range) return;
    const min = +range.min || 0;
    const max = +range.max || 100;
    range.style.setProperty('--fill', ((range.value - min) / (max - min)) * 100 + '%');
    if (rangeOut) rangeOut.textContent = range.value;
  };
  range && range.addEventListener('input', syncRange);
  syncRange();

  /* Progress + labels */
  function updateChrome() {
    if (progress) progress.style.transform = `scaleX(${(current + 1) / total})`;
    if (currentEl) currentEl.textContent = String(current + 1);
    if (prevBtn) prevBtn.disabled = current === 0 || submitting;
    if (nextBtn) {
      const last = current === total - 1;
      const label = last ? 'Send request' : nextLabel;
      const lab = $('.btn__label', nextBtn) || $('.magnetic__inner', nextBtn);
      if (lab) lab.textContent = label;
      else nextBtn.textContent = label;
    }
    if (progressWrap) {
      progressWrap.setAttribute('role', 'progressbar');
      progressWrap.setAttribute('aria-valuemin', '1');
      progressWrap.setAttribute('aria-valuemax', String(total));
      progressWrap.setAttribute('aria-valuenow', String(current + 1));
    }
  }

  /* Validation */
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  function setError(host, msg) {
    host.classList.add('is-invalid');
    let err = host.querySelector(':scope > .field__error');
    if (!err) {
      err = document.createElement('small');
      err.className = 'field__error';
      err.setAttribute('role', 'alert');
      host.appendChild(err);
    }
    err.textContent = msg;
  }
  function clearError(host) {
    host.classList.remove('is-invalid');
    const err = host.querySelector(':scope > .field__error');
    if (err) err.remove();
  }
  const hostOf = (input) => input.closest('.field') || input.closest('.chips');

  function validateStep(i) {
    const step = steps[i];
    const bad = [];
    $$('.is-invalid', step).forEach(clearError);

    // Radios
    const radios = $$('input[type="radio"][required]', step);
    if (radios.length) {
      const name = radios[0].name;
      if (!step.querySelector(`input[name="${name}"]:checked`)) {
        const host = $('.chips', step) || radios[0].parentElement;
        setError(host, 'Please choose a service.');
        bad.push({ host, focus: radios[0] });
      }
    }

    $$('input:not([type="radio"]):not([type="range"]), select, textarea', step).forEach((el) => {
      const host = hostOf(el);
      if (!host) return;
      const v = el.value.trim();
      let msg = '';
      if (el.required && !v) {
        msg = el.type === 'date' ? 'Pick a preferred date.' : 'This field is required.';
      } else if (el.type === 'email' && v && !EMAIL.test(v)) {
        msg = 'Enter a valid email address.';
      } else if (el.type === 'date' && v && el.min && v < el.min) {
        msg = 'Please choose today or a later date.';
      } else if (el.type === 'tel' && v && v.replace(/\D/g, '').length < 7) {
        msg = 'Enter a valid phone number.';
      }
      if (msg) {
        setError(host, msg);
        bad.push({ host, focus: el });
      }
    });

    if (bad.length) {
      bad[0].focus.focus({ preventScroll: true });
      if (!reduced) {
        gsap.fromTo(
          bad.map((b) => b.host),
          { x: 0 },
          { keyframes: { x: [-9, 9, -6, 6, -3, 3, 0] }, duration: 0.5, ease: 'power2.out', overwrite: 'auto' }
        );
      }
      return false;
    }
    return true;
  }

  // Clear errors as the user fixes them
  form.addEventListener('input', (e) => {
    const host = e.target.closest && hostOf(e.target);
    if (host && host.classList.contains('is-invalid')) clearError(host);
  });
  form.addEventListener('change', (e) => {
    const host = e.target.closest && hostOf(e.target);
    if (host && host.classList.contains('is-invalid')) clearError(host);
  });

  /* Step transitions */
  function goTo(to) {
    if (busy || to === current || to < 0 || to >= total) return;
    busy = true;
    const dir = to > current ? 1 : -1;
    const out = steps[current];
    const inc = steps[to];

    const h0 = wrapper.offsetHeight;
    out.classList.remove('is-active');
    out.classList.add('is-leaving');
    inc.classList.add('is-active');
    wrapper.classList.add('is-animating');
    const h1 = wrapper.offsetHeight;
    current = to;
    updateChrome();

    const finish = () => {
      out.classList.remove('is-leaving');
      gsap.set([out, inc], { clearProps: 'transform,opacity' });
      gsap.set(wrapper, { clearProps: 'height' });
      wrapper.classList.remove('is-animating');
      busy = false;
      const first = $('input:not([type="radio"]), select, .chip input', inc);
      first && first.focus({ preventScroll: true });
      refreshScrollTriggers();
    };

    if (reduced) {
      finish();
      return;
    }

    const tl = gsap.timeline({ onComplete: finish });
    tl.fromTo(wrapper, { height: h0 }, { height: h1, duration: 0.7, ease: 'expo.inOut' }, 0)
      .to(out, { x: -48 * dir, opacity: 0, duration: 0.45, ease: 'power3.in' }, 0)
      .fromTo(inc, { x: 48 * dir, opacity: 0 }, { x: 0, opacity: 1, duration: 0.7, ease: 'expo.out' }, 0.25);
  }

  prevBtn && prevBtn.addEventListener('click', () => goTo(current - 1));

  function advance() {
    if (busy || submitting) return;
    if (!validateStep(current)) return;
    if (current < total - 1) goTo(current + 1);
    else submit();
  }
  nextBtn && nextBtn.addEventListener('click', advance);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    advance();
  });
  // Enter inside a text field should continue, not submit natively.
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'button') {
      e.preventDefault();
      advance();
    }
  });

  /* Submit (simulated) */
  function submit() {
    submitting = true;
    nextBtn.disabled = true;
    nextBtn.classList.add('is-loading');
    if (!$('.btn__spinner', nextBtn)) {
      const sp = document.createElement('span');
      sp.className = 'btn__spinner';
      sp.setAttribute('aria-hidden', 'true');
      nextBtn.appendChild(sp);
    }
    if (prevBtn) prevBtn.disabled = true;

    setTimeout(() => {
      const data = Object.fromEntries(new FormData(form).entries());
      console.info('[Prism & Pane] quote request (no backend):', data);
      showSuccess();
    }, 1200);
  }

  function showSuccess() {
    const h0 = form.offsetHeight;
    [wrapper, nav, stepLabel, progressWrap].forEach((el) => el && (el.hidden = true));
    if (progress) progress.style.transform = 'scaleX(1)';
    if (!$('.quote-form__check', success)) {
      success.insertAdjacentHTML(
        'afterbegin',
        '<svg class="quote-form__check" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24" fill="none"/><path fill="none" d="M15 27l8 8 15-17"/></svg>'
      );
    }
    success.hidden = false;
    success.classList.add('is-visible');
    const h1 = form.offsetHeight;

    if (reduced) return;
    gsap.fromTo(form, { minHeight: h0 }, { minHeight: h1, duration: 0.6, ease: 'expo.out', clearProps: 'minHeight' });
    gsap.from(success.children, { y: 24, opacity: 0, duration: 0.8, ease: 'expo.out', stagger: 0.1 });
    refreshScrollTriggers();
  }

  updateChrome();
}

/* ------------------------------------------------------------------ */
/* FAQ accordion                                                       */
/* ------------------------------------------------------------------ */
function initFaq() {
  const items = $$('details.faq__item');
  if (!items.length) return;

  const anims = new WeakMap();

  function animate(item, opening) {
    const body = $('.faq__body', item);
    if (!body) {
      item.open = opening;
      return;
    }
    const running = anims.get(item);
    let startH = body.offsetHeight;
    if (running) running.cancel();

    if (opening) {
      item.open = true;
      item.classList.add('is-open');
      startH = running ? startH : 0;
    } else {
      item.classList.remove('is-open');
      if (!running) startH = body.offsetHeight;
    }
    const endH = opening ? body.scrollHeight : 0;

    if (reduced) {
      if (!opening) item.open = false;
      body.style.height = '';
      refreshScrollTriggers();
      return;
    }

    body.style.overflow = 'hidden';
    const a = body.animate(
      { height: [startH + 'px', endH + 'px'], opacity: opening ? [startH ? 1 : 0, 1] : [1, 0] },
      { duration: opening ? 600 : 450, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
    );
    anims.set(item, a);
    const done = (cancelled) => {
      if (anims.get(item) !== a) return;
      anims.delete(item);
      body.style.height = '';
      body.style.overflow = '';
      if (!opening) item.open = false;
      if (!cancelled) refreshScrollTriggers();
    };
    a.onfinish = () => done(false);
    a.oncancel = () => {};
  }

  items.forEach((item) => {
    const summary = $('summary', item);
    if (!summary) return;
    item.classList.toggle('is-open', item.open);
    summary.addEventListener('click', (e) => {
      e.preventDefault();
      const willOpen = !item.classList.contains('is-open');
      if (willOpen) {
        items.forEach((other) => {
          if (other !== item && other.classList.contains('is-open')) animate(other, false);
        });
      }
      animate(item, willOpen);
    });
  });
}
