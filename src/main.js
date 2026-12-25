/**
 * Entry point — owner: planner. Module contracts:
 *   initHeroScene(canvas)  -> { destroy() }        src/js/scene.js      (agent: scene)
 *   initQuoteScene(canvas) -> { destroy() }        src/js/quote-scene.js
 *   initCompare()          -> void                 src/js/compare.js
 *   initProcessClean()     -> void                 src/js/process-clean.js
 *   initPointerFx()        -> void                 src/js/pointer-fx.js (magnetic + tilt)
 *   initMotion()           -> { lenis }            src/js/motion.js     (agent: motion)
 *   initInteractions({ lenis }) -> void            src/js/interactions.js (agent: interactions)
 * Global flags available to all modules:
 *   window.__PP = { isTouch, reducedMotion }
 * Custom events:
 *   'pp:loaded' dispatched on window by motion.js when the preloader finishes.
 */
import { initHeroScene } from './js/scene.js';
import { initQuoteScene } from './js/quote-scene.js';
import { initCompare } from './js/compare.js';
import { initProcessClean } from './js/process-clean.js';
import { initPointerFx } from './js/pointer-fx.js';
import { initMotion } from './js/motion.js';
import { initInteractions } from './js/interactions.js';

window.__PP = {
  isTouch: window.matchMedia('(hover: none), (pointer: coarse)').matches,
  reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
};

document.getElementById('year').textContent = new Date().getFullYear();

initHeroScene(document.getElementById('hero-canvas'));
initQuoteScene(document.getElementById('quote-canvas'));
if (!window.__PP.isTouch) initPointerFx();
const { lenis } = initMotion();
initInteractions({ lenis });
initCompare();
initProcessClean();
