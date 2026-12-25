# Prism & Pane — Build Prompts

Planning: Opus · Implementation: Sonnet sub-agents (one per subtask, run in parallel).
Brand, people, addresses and prices are **dummy placeholders**. Search for `Prism`, `Pane`, `555`, `prismandpane`, `Clearwater` to replace them.

---

## 0. Shared context (prepended to every prompt)

You are building one part of a premium single-page portfolio site for a glass/window cleaning company, "Prism & Pane", in `/Users/ashiv17/site`.

- **Stack:** Vite + vanilla ES modules + `three` + `gsap` (with ScrollTrigger) + `lenis`. These are already installed, so do **not** add other dependencies. Run `npx vite build` to check your work.
- **Look and feel:** light, airy, "liquid glass". Frosted surfaces, aqua→periwinkle refraction gradients, big tight sans headlines with italic serif accents (`<em>`), generous whitespace, slow expo-out easing. Use the Apple / Awwwards-level polish as the quality bar.
- **Contract files (read-only for you):** `index.html` (all markup, classes and data-attributes), `src/styles/base.css` (tokens: `--bg --ink --accent --accent-grad --radius --blur --ease-out --section-y --nav-h`, etc., plus `.btn`, `.glass-panel`, `.container`, `.section`, `.eyebrow`) and `src/main.js` (module signatures, `window.__PP = { isTouch, reducedMotion }` and the `pp:loaded` event).
- **Only edit the files you own.** If you need a markup change, do not make it. Report it in your final message instead.
- **Responsive:** must look great at 375px, 768px, 1024px, 1440px and 1920px. Touch devices get no hover-only features.
- **Accessibility:** respect `prefers-reduced-motion` and keep keyboard focus visible.
- **Performance:** keep 60fps and use transform/opacity-only animations. Use no layout-thrashing reads in loops and add no unnecessary listeners.
- **Final message:** finish with a short summary of what you built, plus any contract issues you found.

---

## 1. Agent "scene": 3D glass objects
**Owns:** `src/js/scene.js`

Export `initHeroScene(canvas)` and `initQuoteScene(canvas)`, each returning `{ destroy }`.

- **Hero:** a full-bleed transparent WebGL canvas (`#hero-canvas`, which sits behind the hero text). Show a floating cluster of 3–5 refractive glass objects (e.g. a torus knot, a rounded cube/pane and a sphere) using `MeshPhysicalMaterial` (transmission ≈1, roughness ≈0.05, thickness, ior 1.5, iridescence a little, clearcoat). Use a soft environment from `RoomEnvironment` + `PMREMGenerator`, so no external HDR files are needed. Add a subtle aqua/periwinkle rim light.
  - **Motion:** slow idle rotation and bob. Pointer parallax: the group eases toward the cursor (lerp) on desktop; use a gentle auto-drift on touch. Add scroll response: as the hero scrolls out (`window.scrollY` vs hero height), objects drift up, spread apart and rotate.
  - **Layout:** on mobile (<768px), scale the group down and position it above/behind the title so the text stays readable.
  - **Optional:** a few tiny sparkle/droplet points.
- **Quote:** a lighter scene for `#quote-canvas` (the background of the quote section). Use one large slowly rotating glass pane/icosahedron off to the side. Lower cost: render only while the section is in view (IntersectionObserver).
- **Performance:** `renderer.setPixelRatio(Math.min(devicePixelRatio, 2))` (1.5 on mobile), alpha true, antialias. Resize via ResizeObserver on the canvas parent. Pause rendering when the tab is hidden or the canvas is off-screen. On `reducedMotion`, render static frames with no animation loop. Fail gracefully if WebGL is unavailable (hide the canvas).
- **Styling:** the canvas positioning CSS is owned by "sections-ui". Assume the canvas fills its section absolutely (`inset:0`), and size it from `canvas.parentElement`.

## 2. Agent "cursor": custom cursor and magnetic interactions
**Owns:** `src/js/cursor.js`, `src/styles/cursor.css`

Export `initCursor()`. It is only called on non-touch devices; the dot and ring markup exists in `.cursor`.

- **Dot:** follows the pointer exactly.
- **Ring:** follows with lerp (≈0.15) in a single rAF loop, using `transform: translate3d` only. The ring uses `mix-blend-mode: difference` or a frosted glass look, whichever reads better on a light bg.
- **Hover states, via event delegation on `document` (`pointerover`/`pointerout`, `closest()`):**
  - `a, button, [data-cursor="link"]`: the ring grows and the dot hides.
  - `[data-cursor="view"]`: the ring becomes a ~90px filled gradient circle with the label "View".
  - `[data-cursor="drag"]`: the same with "Drag" plus ← → hint.
  - `input, textarea, select`: the ring shrinks to a thin caret-like bar.
- **Magnetic elements `[data-magnetic]`:** within the element's bounds plus about 30% padding, translate the element toward the pointer (strength ≈0.35) and the inner text slightly more. Spring back with GSAP `elastic.out(1,0.4)` on leave. Cache rects on enter, not every move.
- **Tilt `[data-tilt]` cards:** 3D perspective tilt of ±8° following the pointer, plus a moving specular glare highlight (create a `.tilt-glare` child element at init). Reset smoothly on leave.
- **Window edge and click:** hide the cursor when the pointer leaves the window. On mousedown, squash the ring.
- **Native cursor:** add `html.has-custom-cursor` at init, and in that state hide the native cursor (`cursor: none`) on all elements except text inputs.
- **CSS:** `.cursor` is fixed, pointer-events none, z-index 9999, and hidden by default until the first move.
- **Reduced motion:** disable magnetic and tilt movement, but keep the cursor.

## 3. Agent "motion": smooth scroll, preloader, transitions
**Owns:** `src/js/motion.js`, `src/styles/animations.css`

Export `initMotion()`, which returns `{ lenis }`.

- **Lenis:** smooth scroll (duration ~1.2, expo easing), driven by `gsap.ticker`, and kept in sync with `ScrollTrigger.update`. Anchor links `a[href^="#"]` scroll via `lenis.scrollTo(target, { offset: -nav height })`. Skip Lenis when `reducedMotion` is set, and return `lenis: null`.
- **Preloader (`#preloader`):** count from 0 to 100 (`#preloader-count`) over ~1.6s while the brand fades in. Then use a glass "wipe" reveal: `.preloader__wipe` gradient sweeps up and the preloader clip-paths away. Then remove `body.is-loading`, dispatch `window` event `pp:loaded`, and play the hero intro: `[data-split]` lines and chars rise from a mask with a stagger, followed by `[data-reveal]` items in the hero.
- **`[data-split]`:** write a tiny splitter (no paid SplitText). Split it into words wrapped in `.split-line > .split-word` masks while preserving `<em>` and `<br>`. Reveal it on scroll (words translateY 110%→0, stagger 0.04, expo.out).
- **`[data-reveal]`:** fade-up and de-blur (y 40, opacity 0, filter blur 8px → 0) on enter. Batch siblings with `ScrollTrigger.batch` for stagger.
- **`[data-count]`:** count up when in view and respect `data-decimals`.
- **Nav (`#nav`):** add `.is-scrolled` after 40px. Hide on scroll down and show on scroll up (`.is-hidden`). Do not hide while the mobile menu is open (`body.menu-open`).
- **Process section:** on ≥1024px, pin `.process__head` while steps scroll. `.process__progress span` scaleY follows progress, and each `.step` gets `.is-active` as it crosses center.
- **Work section:** on ≥1024px, horizontal scroll. Pin `.work` and translate `.work__track` by (trackWidth - viewport) with scrub. Each `.project__media` gets inner parallax/scale. Below 1024px, the track stays a native horizontal scroll-snap (styled by sections-ui), with no pin.
- **Hero:** on scroll-out, the content fades and moves up slightly (scrub).
- **Section color transitions:** the body background smoothly tweens to `--bg-alt` while `.process` and `.testimonials` are in view, and to dark `#07131F` (with light text, by toggling `body.theme-dark`) for `.footer`.
- **Marquee:** infinite logo `.marquee__track` loop with GSAP. Speed reacts to scroll velocity, and direction flips with scroll direction.
- **Responsive setup:** use `gsap.matchMedia()` for all breakpoint-dependent logic so resize is clean. Call `ScrollTrigger.refresh()` after fonts load (`document.fonts.ready`).
- **CSS:** initial hidden states only when JS is present (`html.js [data-reveal] { opacity:0 }`, and add `html.js` in motion.js immediately). Also style the preloader, split masks, `body.theme-dark` color overrides and the nav hidden/scrolled transitions.

## 4. Agent "sections-ui": layout and visual design for every section
**Owns:** `src/styles/sections.css`

Style every section in `index.html` (except the cursor, preloader, quote-form internals, mobile menu, FAQ accordion internals and testimonial slider mechanics) mobile-first:

- **Nav:** fixed, height `--nav-h`, frosted glass pill on scroll (`.nav.is-scrolled`), and slides away on `.nav.is-hidden`. Links are hidden <900px, where the burger shows. `.nav__logo-mark` is a small gradient glass circle.
- **Hero:** 100svh, content bottom-left. Huge title (`--fs-hero`) and a lead max-width of 34ch. The canvas is absolute `inset:0`, and content sits above it. Add a soft radial aqua/violet blurred blobs background and an animated `.hero__scroll` indicator line.
- **Stats:** 4-col grid on desktop and 2-col on mobile. Big numbers with gradient text. Marquee row with large outlined/serif names, overflow hidden, edge fade mask.
- **Services:** a 3/2/1-column grid of `.service-card` frosted glass cards with an index, title, copy and a price pill. Hover lift with gradient border glow. Must support `transform-style: preserve-3d` for tilt.
- **Process:** two columns on ≥1024px (sticky head left, steps right) and a single column on mobile. Steps are large with a dimmed state, and `.step.is-active` is full opacity with the number in gradient. `.process__progress` is a thin vertical track.
- **Compare:** `.compare__frame` uses aspect-ratio 16/9 (4/5 on mobile) and is rounded. `--before` and `--after` are CSS-only "photos": render a stylised building facade/window grid with CSS gradients. Before is dusty, dull and streaky (desaturated, grime overlay, water-spot radial gradients), and after is crisp, with sky reflections and a glint. `--before` is clipped by `clip-path: inset(0 calc(100% - var(--pos, 50%)) 0 0)`. Style the handle as a vertical line with a round glass knob at `left: var(--pos,50%)`.
- **Work:** `.work__viewport` overflow handling. `.work__track` is a flex row; cards are ~70vw on mobile and ~38vw on desktop, with 4/5 aspect media. `.project__media--1..5` are distinct CSS-gradient "architecture" visuals (glass tower, atrium, house, storefront, solar grid), plus hover zoom. Below 1024px, use native scroll-snap-x with hidden scrollbar.
- **Testimonials:** quote cards as large frosted panels with serif italic quotes. (The track and slide mechanics belong to interactions; you only do the visual card style.)
- **Pricing:** a 3-col grid of `.plan` cards (1-col on mobile, with the featured one first via order). `.plan--featured` has a dark ink background, a gradient badge and a slight scale. Pill toggle styling with a sliding indicator (`.pricing__toggle` buttons, `.is-active`).
- **Quote section:** the canvas is absolute behind the content, in a two-column layout (head left, form right) on ≥1024px.
- **FAQ:** two columns on desktop (head and list).
- **Footer:** large CTA headline and a 4-col grid that collapses to 2 then 1. It must look good on both a light and dark background (`body.theme-dark` will set dark; use `currentColor` / inherit).
- **Mobile:** safe-area insets, tap targets ≥44px, no horizontal overflow anywhere at 375px.

## 5. Agent "interactions": UI components and flows
**Owns:** `src/js/interactions.js`, `src/styles/components.css`

Export `initInteractions({ lenis })`; `lenis` may be null.

- **Mobile menu (`#burger`, `#mobile-menu`):**
  - Behaviour: toggle `body.menu-open`, update aria-expanded/hidden, and stop/start lenis.
  - Animation: full-screen frosted overlay with a circular clip-path reveal from the burger position, large staggered links, and the burger morphs into an ×.
  - Closing: close on link click (then scroll to the anchor), on Escape, and on resize ≥900px.
- **Before/after (`#compare-frame`):** drag with pointer events (with pointer capture, works on touch) and arrow keys on `.compare__handle`. Set the CSS var `--pos` on the frame and update aria-valuenow. On first view, auto-animate a hint sweep (50→30→70→50).
- **Testimonials (`#testimonials-slider`):** a transform-based slider on `.testimonials__track`. Show one card on mobile, 2 on ≥1024px. Support prev/next buttons, generated dots, swipe/drag (pointer events with a threshold), autoplay every 6s that pauses on hover/focus/offscreen, and keyboard arrows when focused.
- **Pricing toggle:** clicking `[data-plan]` switches `.is-active` and tweens each `.plan__amount` between `data-once`/`data-sub` with a count animation. Clicking `[data-plan-select]` pre-selects that plan in the quote form `select[name=plan]`.
- **Quote form (`#quote-form`), a 3-step flow:**
  - Navigation: Continue/Back update the progress bar width, `.js-step-current` and `.is-active` fieldset with a slide/fade transition (outgoing moves left, incoming from the right; reverse for Back).
  - Validation: per-step, with an inline `.field.is-invalid` + message and a shake animation. The range updates `.js-windows-out`. The date min is today.
  - Last step: the button text becomes "Send request". On submit, simulate a 1.2s loading state (spinner in the button), then hide the steps and nav and show `.quote-form__success` with a check animation. Save the payload to `console.info` (no backend).
  - Styling: style the components in components.css — `.chips` (selected chip shows a gradient border) and `.field` (floating clean inputs, custom range thumb, focus glow). Form steps should be stacked in a grid, so the height animates smoothly.
- **FAQ (`details.faq__item`):** smooth height animation on open/close (intercept the summary click, animate `.faq__body` height with the Web Animations API or GSAP), a + icon rotating to ×, and only one open at a time.
- **Testimonial mechanics:** style the slider mechanics, controls and dots (active dot elongates).

---

# Round 2: "Make it about glass cleaning"

Feedback from round 1: the custom cursor looked bad and was removed. The hero's floating shapes were meaningless. The site needs more transitions and more meaningful 3D. The before/after should be a squeegee wipe.

Changes already made by the planner:
- The custom cursor is removed. Magnetic buttons and tilt now live in `src/js/pointer-fx.js` and `src/styles/pointer-fx.css` (do not touch these).
- `index.html` now has `#wipe-transition` (the page-transition overlay) and `.hero__hint`.

The shared context from section 0 still applies. Use `npx vite build --outDir /tmp/<anything>` if the default `dist` is locked by another agent.

## R2-1. Agent "hero-scene": "Wipe the view clean"
**Owns:** `src/js/scene.js`. You may also add a `/* HERO SCENE */` block at the END of `src/styles/sections.css`, used only for `.hero__hint` and the canvas.

Rewrite `initHeroScene(canvas)`, which returns `{ destroy }`, and **delete `initQuoteScene`** (it moves to a new file).

The concept, in one WebGL canvas behind the hero text:
1. **World behind the glass.**
   - A bright, airy scene: a soft sky gradient with a few soft clouds, and a modern **glass skyscraper** on the right half (left-of-centre-top on mobile).
   - The tower is built from instanced curtain-wall panes with thin mullions.
   - The panes use an env-mapped reflective material (`RoomEnvironment` and `PMREMGenerator`) that reflects the sky.
   - A few smaller glass towers sit in the distance, fading into atmospheric haze.
2. **Rope-access cleaning platform.**
   - A small gondola or cradle hangs from two thin cables. It slowly descends the tower face in a loop, moves sideways a bay, and then repeats.
   - Panes above or behind it switch from "dirty" (dull, low envMap intensity, slight brown tint) to "clean" (bright reflection plus a brief glint sparkle) as it passes. Use per-instance attributes or instanceColor.
   - This tells the brand story at a glance.
3. **The fogged window in front.**
   - A full-screen post pass, or a front plane, makes the whole view look like it's seen through a dirty, misted window: blurred, desaturated and milky, with subtle grime noise and dried water spots.
   - The fog is masked by a **wipe-mask texture**: a 2D canvas that becomes a `CanvasTexture`, about 512px, aspect-correct. Where the mask is wiped, the view is crisp.
   - The wiped edge should look wet: a slight refraction offset and a brighter rim.
   - Add a few **water droplets** that bead and run down, leaving clean trails.
4. **Intro.**
   - Listen for `window` event `pp:loaded`.
   - A **3D squeegee** (rubber blade plus handle, low-poly, modelled from primitives) sweeps the glass in a classic S-pattern, top to bottom, in about 2.2s. It paints the mask so most of the view clears, leaving foggy edges and corners.
   - The squeegee then exits off-screen.
5. **Interaction.**
   - **Desktop:** pointer movement over the hero wipes the mask with a soft round brush, interpolated between frames so there are no gaps.
   - **Touch:** use a passive `touchmove` to wipe (never block scrolling), and show occasional auto squeegee passes.
   - Wiped areas slowly re-fog over about 6–8s, by drawing fog back at low alpha each frame, but never fully. Keep the intro-cleared centre at least 60% clear.
   - `.hero__hint` text, "Move to wipe the glass" (on touch, set its text to "Swipe to wipe the glass"), fades in after the intro and fades out after the first wipe. Style it: small, bottom-right, with a pill glass look.
6. **Scroll transition.**
   - As the hero scrolls out (`scrollY` against hero height), the camera dollies back and orbits about 25° around the tower, the fog fully clears, and the tower glints with a vertical light sweep.
   - It should feel like stepping through the clean window.
7. **Layout and text.**
   - The hero text sits bottom-left (desktop) on top of the canvas and must remain readable. Keep the lower-left region light and soft (fog or haze is fine there), with no high-contrast detail.
   - **Mobile** (<768px): the tower is smaller and higher in the frame, with fewer instances.
8. **Performance and fallbacks.**
   - DPR is capped at 2 (1.5 on mobile).
   - Pause when off-screen or the tab is hidden. Handle the `ResizeObserver` and context loss.
   - With `reducedMotion`, render a static clean frame with no fog animation.
   - If WebGL fails, hide the canvas.
   - No external assets.

## R2-2. Agent "quote-scene": water droplets
**Owns:** a new `src/js/quote-scene.js`.

Export `initQuoteScene(canvas)`, which returns `{ destroy }`, for `#quote-canvas`, the absolute background of the quote section, sized from `canvas.parentElement`.
- Show 6–10 **glass water droplets**: transmission `MeshPhysicalMaterial` with ior 1.33, a slight aqua tint and `RoomEnvironment` reflections.
- Make them soft blob shapes: spheres displaced by a gentle noise in `onBeforeCompile`, or a simple vertex wobble.
- They drift slowly upward on the right side (behind and beside the form on desktop, behind the header on mobile), wobble and occasionally **merge** (two scale into one with an elastic pop), then respawn.
- The pointer gently repels nearby droplets on desktop.
- Render only while in view (IntersectionObserver) and pause when the tab is hidden. With `reducedMotion`, render one static frame. Fall back gracefully if WebGL fails.

## R2-3. Agent "squeegee-compare": squeegee before/after
**Owns:** a new `src/js/compare.js` and a new `src/styles/compare.css`.

You must also **delete** the old compare code:
- the compare logic in `src/js/interactions.js` (only that block and its call)
- the compare rules in `src/styles/components.css`
- the compare **handle** rules in `src/styles/sections.css`

**Keep** the CSS "photo" visuals of `.compare__img--before` and `--after` in `sections.css`.

Export `initCompare()`.
- The handle becomes a **squeegee**: a vertical rubber blade spanning the frame height, with a handle sticking out of its middle. Build it in JS inside `.compare__handle` with divs or inline SVG. Show a subtle metal channel, a black rubber edge and a highlight.
- **Wet edge:** the clean side, just behind the blade, has a thin wet sheen band. Small **water drips** spawn from the blade edge and run down for 1–2s (CSS-animated elements, pooled to about 12).
- The dirty side keeps the existing grime visual.
- **Auto wipe:** when the frame enters view, the squeegee wipes from the left edge (all dirty, `--pos` 0%) to about 85% in a satisfying, slightly accelerating stroke. It overshoots slightly and settles at 50%, with an "ease-in-out with a tiny bounce" feel. It runs once, and ScrollTrigger may scrub it.
- The blade tilts a few degrees in the direction of travel, based on velocity, like a real squeegee.
- **User control:** pointer drag (pointer capture, works on touch with `touch-action: pan-y` on the frame) and arrow, Home and End keys on the handle. Keep `role=slider`, `aria-valuenow` and the CSS var `--pos` on `#compare-frame` (`.compare__img--before` is clipped by `--pos`).
- Add the import of `initCompare` to `src/main.js` (one line plus a call). Import `compare.css` by adding one line to `src/styles/main.css`.

## R2-4. Agent "motion": richer transitions
**Owns:** `src/js/motion.js` and `src/styles/animations.css`. Keep everything that already works.

1. **Squeegee page transition (`#wipe-transition`).**
   - On clicking any in-page nav anchor (`a[href^="#"]` outside `#mobile-menu`):
     - A frosted glass film sweeps in from the left, covering the screen, with a squeegee blade at its leading edge.
     - Under cover, jump instantly with `lenis.scrollTo(target, { immediate: true, offset })`, or `window.scrollTo` if lenis is null.
     - The squeegee then wipes the film away left to right, revealing the destination. Total time is about 1.1s.
   - Expose `window.__PP.navigate(hashOrEl)` so other modules (the mobile menu) can reuse it.
   - Style the overlay in `animations.css`: fixed, z-index 200, pointer-events none when idle.
   - The **film** is a frosted gradient with a backdrop-filter blur. The **blade** is a vertical bar: a black rubber edge, a metal channel and a short handle.
   - Under reduced motion, use a simple crossfade.
2. **Section heading transitions.** On top of the word rise, the `<em>` accent words get a **shine sweep**: a gradient highlight passes across the text once on reveal (a `background-clip: text` animation).
3. **Service cards.** Animate a 3D entrance, staggered: `rotateX(-35deg)`, z -120 and opacity 0 → flat. On scroll, each card also gets a subtle scrubbed parallax on y. Do not fight the tilt effect: animate a wrapper property or clear props on complete.
4. **Project cards.** Reveal each `.project__media` with a **squeegee-stripe clip-path**, `inset(0 100% 0 0)` → `inset(0 0 0 0)`, with a thin bright wet line along the moving edge (a pseudo-element). Use a scale 1.15 → 1 on the inner visual. In horizontal mode, trigger with `containerAnimation`.
5. **Pricing and plans.** Plans rise with a stagger, and the featured plan arrives last with a glint sweep.
6. **Stats.** As each number counts, a thin gradient underline draws in.
7. **Quote and FAQ section entrances.** The form panel scales from 0.96 with a blur → sharp. FAQ items stagger in.
8. **Footer.** The giant CTA headline does a scrubbed letter-spacing and opacity reveal while the background is going dark.
9. **Responsive and accessibility.** Use `gsap.matchMedia()` for all of this. Everything must stay smooth on mobile; use simpler variants under 768px. Respect reduced motion.

---

# Round 3

## R3-1. Agent "process-clean": "Watch a window get cleaned"
**Owns:**
- `src/js/process-clean.js` (export `initProcessClean()`, already wired in `main.js`)
- `src/styles/process.css` (imported last)
- the two process functions in `src/js/motion.js` (`setupProcessCommon` and `setupProcessPin`, only those)

The markup is `#process-visual`: a canvas, `.process__stamp` and `.process__caption`, placed inside `.process__head`, which is pinned at ≥1024px.

Build a scroll-scrubbed Canvas2D story of one window pane being cleaned, mapped to the 4 steps. It must be **deterministic from progress (0→1)**, so scrolling back up reverses it.
- **Frame and view.** Draw a window frame (mullions and a sill). Behind the glass is a bright sky and city-skyline view.
- **Stage 1, Request (0–0.25).** The glass fades in dirty: a grime layer, dust noise, dried water spots, streaks, one bird-dropping splat and a cobweb corner. Caption: "Dirty glass".
- **Stage 2, Assessment (0.25–0.5).**
  - A scan line sweeps top to bottom with a cyan glow.
  - Dimension lines with arrowheads and labels draw in ("1.8 m", "1.2 m").
  - The 3–4 dirtiest spots get circled and tagged.
  - Caption: "Inspecting & measuring".
- **Stage 3, Precision clean (0.5–0.8).**
  - Soap foam sprays on as bubbly white blobs, then a squeegee (handle, channel, rubber blade) wipes in 3 S-strokes.
  - Each stroke clears its band of grime and foam (mask), leaving a wet edge and drips.
  - The squeegee position follows progress exactly.
  - Caption: "Squeegee clean".
- **Stage 4, Guarantee (0.8–1).**
  - The glass is crystal clear, with diagonal light glints sweeping across and sparkle stars.
  - `.process__stamp` (a rotated rubber-stamp badge "Spotless ✓" in the brand gradient) pops in with scale and rotate.
  - Caption: "Spotless guaranteed".
- **Caption and step sync.** `.process__caption` is a small pill showing the current stage label, and it crossfades on change. Keep the existing `.step.is-active`, synced to the same stage.
- **Desktop (≥1024px).**
  - The visual sits under the heading in the pinned left column, about 4:3, rounded, with a glass shadow.
  - Make the pin long enough for the story: give the steps generous height, about 70–80vh each, so the scrub feels unhurried.
  - The scrub progress spans the steps list.
  - The progress bar can be removed or kept.
- **Mobile.**
  - The visual is `position: sticky` near the top (under the nav), about 42vh tall, with the steps scrolling beneath. Steps need a background or a fade so text doesn't overlap the visual awkwardly.
  - Alternatively, place it between the heading and the steps and pin it with ScrollTrigger. Choose whichever is robust.
- **Rendering.**
  - DPR is capped at 2. Size the canvas from its box with a `ResizeObserver`.
  - Pre-render the dirt layer to offscreen canvases, and redraw only when progress changes (rAF-coalesced).
  - With reduced motion, show the static clean end state with the stamp visible.

## R3-2. Agent "squeegee-compare" v2
**Owns:** `src/js/compare.js` and `src/styles/compare.css`.
1. **Tag bug.**
   - At 0% (all dirty) the "After" tag must be hidden, and at 100% (all clean) the "Before" tag must be hidden.
   - Currently only one side hides, because the After layer is never clipped.
   - Fade each tag by `--pos`: each tag's opacity ramps to 0 as its side's visible width drops below about 12%. Keep it symmetric.
2. **Make it unmistakably a squeegee.**
   - Use a larger, classic **T-shaped squeegee**: a chunky ergonomic **handle** in the brand gradient with a grip texture, sticking out about 90–120px horizontally (shorter on mobile). Add a brushed-metal channel and a visible black rubber blade along the full height.
   - Add a soft drop shadow on the glass, plus a subtle specular glint on the metal.
   - Add **soap suds and foam** clustered along the blade's leading (dirty) edge, a glossy wet sheet behind it, and the existing drips.
   - Add a small **"Drag the squeegee"** label pill attached to the handle. It fades out after the first user drag.
   - On hover, lift the handle (slight scale and shadow), and on grab, tilt it more.
   - Keep the auto-wipe, accessibility and keyboard support.
